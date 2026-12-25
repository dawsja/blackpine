import * as T from 'three'
import {side,span} from './land.js'
import {waterReflection} from './reflections.js'
import {swellGLSL,surfGLSL,waveHeight} from './waves.js'
import {createWaterFields,tiles,rippleSize} from './water-fields.js'

export {waveHeight}
const worldSize=span*2+2,flat=n=>n.toFixed(1)

// Half floats keep the seabed smooth. Eight bits put a step every 7 cm, and
// the foam marched up the beach along those contours.
function seabed(values){
  const depth=new Uint16Array(values.length),half=T.DataUtils.toHalfFloat
  for(let i=0;i<values.length;i++)depth[i]=half(Math.max(-6,Math.min(40,-values[i])))
  const texture=new T.DataTexture(depth,side,side,T.RedFormat,T.HalfFloatType)
  texture.minFilter=texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}

// Rings of triangles centred under the viewer, a few centimetres apart at the
// feet and hundreds of metres apart at the horizon. The previous grid spent
// the same 4 m cells everywhere and could not carry a breaking crest.
function surfaceMesh(){
  const spokes=216,rings=170,inner=2,far=4720
  const growth=Math.log(far/inner+1)/rings
  const position=new Float32Array((rings*spokes+1)*3)
  const index=new Uint32Array(spokes*3+(rings-1)*spokes*6)
  let v=3,i=0
  for(let r=1;r<=rings;r++){
    const radius=inner*(Math.exp(growth*r)-1)
    for(let s=0;s<spokes;s++){
      const a=(s+(r&1)*.5)/spokes*Math.PI*2
      position[v++]=Math.cos(a)*radius;position[v++]=radius;position[v++]=Math.sin(a)*radius
    }
  }
  const at=(r,s)=>1+(r-1)*spokes+(s+spokes)%spokes
  for(let s=0;s<spokes;s++){index[i++]=0;index[i++]=at(1,s+1);index[i++]=at(1,s)}
  for(let r=1;r<rings;r++)for(let s=0;s<spokes;s++){
    // Alternate the diagonal so the half step between rings stays even.
    const a=at(r,s),b=at(r,s+1),c=at(r+1,s),d=at(r+1,s+1)
    if(r&1){index[i++]=a;index[i++]=d;index[i++]=c;index[i++]=a;index[i++]=b;index[i++]=d}
    else{index[i++]=a;index[i++]=b;index[i++]=c;index[i++]=b;index[i++]=d;index[i++]=c}
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(position,3))
  geometry.setIndex(new T.BufferAttribute(index,1))
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),1e5)
  return geometry
}

// Boxes around the parts of the map that are actually wet, so inland views
// skip the sea, its reflection and the animated wave tiles altogether.
function wetBoxes(values){
  const boxes=[],block=24
  for(let j=0;j<side-1;j+=block){
    let run=null
    for(let i=0;i<side-1;i+=block){
      let wet=false
      for(let z=j;z<=Math.min(side-1,j+block)&&!wet;z+=2)for(let x=i;x<=Math.min(side-1,i+block);x+=2)
        if(values[z*side+x]<.7){wet=true;break}
      if(!wet){run=null;continue}
      const x=i*2-span,z=j*2-span
      if(run)run.max.x=x+block*2
      else boxes.push(run=new T.Box3(new T.Vector3(x,-.6,z),new T.Vector3(x+block*2,.8,z+block*2)))
    }
  }
  const box=(...n)=>boxes.push(new T.Box3(new T.Vector3(n[0],-.6,n[1]),new T.Vector3(n[2],.8,n[3])))
  box(-4700,-4700,-span,4700);box(-span,-4700,4700,-span)
  return boxes
}

const vertexShader=`
  varying vec3 P;
  varying vec2 still;
  uniform float time,dry;
  uniform sampler2D bathymetry,broad,ripples;
  uniform vec4 rippleWindow;
  ${swellGLSL}
  ${surfGLSL}
  void main(){
    vec2 p=cameraPosition.xz+position.xz;
    float r=position.y,h=textureLod(bathymetry,p/${flat(worldSize)}+.5,0.).r;
    float y=0.;
    if(r<720.)y=seaLevel(p,h,time)*(1.-smoothstep(320.,720.,r));
    if(r<70.)y+=.8*textureLod(broad,p/${flat(tiles[0].size)},0.).b*smoothstep(.1,1.4,h)*(1.-smoothstep(26.,70.,r));
    vec2 local=(p-rippleWindow.xy)/${flat(rippleSize)};
    if(rippleWindow.w>.5&&max(abs(local.x),abs(local.y))<.5){
      vec2 ring=textureLod(ripples,local+.5,0.).rg;
      y+=ring.r-ring.g*rippleWindow.z;
    }
    // A swimmer rides over the chop. Without this a small crest could pass over
    // the eyes and show the seabed from below for a few frames.
    float over=y-(cameraPosition.y-.15+r*.24);
    y-=dry*(over+sqrt(over*over+.0016))*.5;
    still=vec2(h,r);
    P=vec3(p.x,y,p.y);
    gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
  }
`

const fragmentShader=`
  varying vec3 P;
  varying vec2 still;
  uniform float time,strength,rich;
  uniform sampler2D broad,fine,foamMap,ripples,sky,reflected,bathymetry;
  uniform vec4 rippleWindow;
  uniform vec3 mist,bounce,beam,keyDir,solar,skyHaze;
  uniform float cover,shower,skyDay,skyDusk,skyClock,breeze;
  uniform mat4 mirrorMatrix;
  ${swellGLSL}
  ${surfGLSL}

  // The same sky as the dome, without stars, sun disk or fine cloud detail.
  vec3 skyAt(vec3 r,float blur){
    float y=max(0.,r.y),haze=exp(-y*3.4);
    vec2 uv=vec2(.704+atan(r.x,-r.z)/6.283185+skyClock*.000063,min(.995,.719+asin(min(1.,y))*.176));
    vec3 photo=textureLod(sky,uv,blur).rgb;
    vec3 c=mix(mix(vec3(.0014,.0036,.0104),vec3(.0126,.031,.068),haze),photo*1.125,skyDay);
    if(skyDusk>.001){
      float light=max(0.,dot(r,solar));
      vec3 dusk=mix(vec3(.066,.09,.196),vec3(.94,.32,.16),haze)*(.51+.87*light)+vec3(1.28,.316,.061)*pow(light,5.)*.9;
      c=mix(c,dusk+photo*vec3(.26,.14,.11),skyDusk*.89);
    }
    vec3 grey=mix(vec3(.011,.02,.039),vec3(.48,.553,.64),skyDay)*(.86+haze*.22-.259*shower);
    c=mix(c,grey,cover*cover*.82);
    return mix(skyHaze,c,smoothstep(-.026,.146,y*1.19));
  }
  // Slope in xy, unresolved variance in z.
  vec3 tile(sampler2D map,vec2 uv,float weight){
    vec4 s=texture2D(map,uv);
    return vec3(s.xy*weight,max(0.,s.a-dot(s.xy,s.xy))*weight*weight);
  }
  void main(){
    vec2 p=P.xz;
    vec3 toEye=cameraPosition-P;
    float d=length(toEye);
    vec3 v=toEye/d;
    bool under=!gl_FrontFacing;
    float h=still.y<420.?texture2D(bathymetry,p/${flat(worldSize)}+.5).r:still.x;
    float shallow=smoothstep(.03,1.3,h);

    // Resolved waves: long swell, breakers, then two sizes of wind chop. The
    // second reading of each tile is turned and scaled so it never lines up.
    vec3 s=vec3(0.);
    vec3 roll=(d<700.&&h>.05)?swell(p,time):vec3(0.);
    s.xy+=roll.yz*smoothstep(.12,1.9,h)*(1.-smoothstep(320.,700.,d));
    float gust=.62+.62*breeze;
    float calm=.36+.64*shallow;
    const mat2 turn=mat2(.809,.588,-.588,.809);
    vec3 a=tile(broad,p/${flat(tiles[0].size)},gust*calm);
    vec3 b=tile(broad,turn*p/${flat(tiles[0].size*2.62)}+.37,gust*calm*.82);
    s+=a;s.xy+=b.xy*turn;s.z+=b.z;
    float near=1.-smoothstep(45.,160.,d);
    vec3 f=tile(fine,p/${flat(tiles[1].size)}+roll.yz*.09,gust*calm*1.02);
    s+=f;
    if(rich>.5&&near>0.){
      vec3 g=tile(fine,turn*p/${flat(tiles[1].size*3.4)}+.61,gust*calm*.74*near);
      s.xy+=g.xy*turn;s.z+=g.z;
    }
    vec2 wave=vec2(99.,0.),edge=wave;
    float surf=0.,crest=0.;
    if(h<3.64&&still.y<720.){
      float shore=alongshore(p);
      wave=surfPhaseAt(shore,h,time);
      edge=surfPhaseAt(shore,0.,time);
      surf=smoothstep(2.05,.95,h);
      if(h>-.02){
        // Slope of the breaking face, from the change in height toward shore.
        const float e=.22;
        vec2 up=vec2(texture2D(bathymetry,(p+vec2(1.6,0.))/${flat(worldSize)}+.5).r-texture2D(bathymetry,(p-vec2(1.6,0.))/${flat(worldSize)}+.5).r,
          texture2D(bathymetry,(p+vec2(0.,1.6))/${flat(worldSize)}+.5).r-texture2D(bathymetry,(p-vec2(0.,1.6))/${flat(worldSize)}+.5).r)/3.2;
        float low=max(0.,h-e*.16),high=h+e*.16;
        float rise=surfHeight(surfPhaseAt(shore,high,time),high)-surfHeight(surfPhaseAt(shore,low,time),low);
        s.xy+=clamp(rise/max(.01,high-low),-3.4,3.4)*up;
        crest=surfHeight(wave,h);
      }
    }
    float swimFoam=0.;
    vec2 local=(p-rippleWindow.xy)/${flat(rippleSize)};
    if(rippleWindow.w>.5&&max(abs(local.x),abs(local.y))<.492){
      const vec2 px=vec2(1./256.,0.);
      vec2 at=local+.5;
      vec4 q=texture2D(ripples,at);
      s.x+=(texture2D(ripples,at+px).r-texture2D(ripples,at-px).r)*${flat(256/rippleSize/2)};
      s.y+=(texture2D(ripples,at+px.yx).r-texture2D(ripples,at-px.yx).r)*${flat(256/rippleSize/2)};
      swimFoam=q.b;
    }
    s.z+=.0011+.012*shower;

    vec3 n=normalize(vec3(-s.x,1.,-s.y));
    if(under)n=-n;
    float facing=dot(v,n);
    // At a grazing angle a wave cannot show a face that points away from us.
    if(facing<.035){n=normalize(n+v*(.035-facing));facing=.035;}
    float rough=sqrt(s.z);

    if(under){
      // From below: a bright window overhead, a mirror of the deep around it.
      vec3 bent=refract(-v,n,1.333);
      vec3 deep=vec3(.012,.115,.125)*bounce;
      float open=dot(bent,bent)>.1?smoothstep(.0,.34,bent.y):0.;
      vec3 c=mix(deep,skyAt(normalize(bent+vec3(0.,1e-4,0.)),2.)*vec3(.62,.9,.88),open*.85);
      gl_FragColor=vec4(mix(c,deep,1.-exp(-d*.2)),1.);
      return;
    }

    // Unresolved ripples flatten the falloff toward the horizon.
    float fresnel=.02+.98*pow(1.-facing,5.*exp(-2.69*rough))/(1.+22.7*pow(rough,1.5));
    vec3 r=reflect(-v,n);
    r.y=abs(r.y)+rough*.38;
    r=normalize(r);
    float refMix=0.;
    vec2 refUv=vec2(0.);
    if(strength>.001&&h>-.4){
      // Follow the bent ray a little way instead of shifting the picture. A
      // capture that is a few milliseconds old still lands where it should.
      vec4 q=mirrorMatrix*vec4(P+r*mix(5.,34.,smoothstep(3.,70.,d)),1.);
      refUv=q.xy/max(.001,q.w)*.5+.5;
      vec2 rim=abs(refUv-.5);
      refMix=strength*(1.-smoothstep(.455,.5,max(rim.x,rim.y)))*step(.001,q.w);
    }
    vec3 reflection;
    if(refMix>=.999)reflection=textureLod(reflected,refUv,min(4.,rough*9.)).rgb;
    else{
      reflection=skyAt(r,min(5.,rough*13.+d*.004));
      if(refMix>0.)reflection=mix(reflection,textureLod(reflected,refUv,min(4.,rough*9.)).rgb,refMix);
    }

    // Depth of water along the bent line of sight decides how much of the
    // seabed shows. The sand itself is tinted and lit in the terrain shader.
    float thickness=max(0.,h+P.y);
    float path=thickness/sqrt(1.-(1.-facing*facing)*.5625);
    float clear=exp(-path*(.62+.5*surf+.7*shower));
    float light=dot(beam,vec3(.33));
    vec3 body=mix(vec3(.0045,.046,.066),vec3(.021,.165,.158),exp(-max(0.,h)*.21));
    body*=bounce*1.05+beam*.3*max(.15,keyDir.y);
    // Sun through the back of a thin crest.
    float through=pow(max(0.,dot(normalize(v.xz+1e-4),-normalize(keyDir.xz+1e-4))),3.)*(1.-facing*.6);
    float lift=max(0.,roll.x*3.6+crest*3.4+(s.x*keyDir.x+s.y*keyDir.z)*-.9);
    body+=vec3(.012,.19,.145)*beam*through*min(1.,lift)*.72;

    // Sun glitter from the slope statistics rather than a fixed exponent. It
    // spreads into a path on the horizon and never crawls or aliases.
    vec3 facet=normalize(keyDir+v);
    vec2 zeta=-facet.xz/max(.05,facet.y)-s.xy;
    float var=s.z*.5+.0016;
    float spark=exp(-dot(zeta,zeta)/(2.*var))/(6.2832*var);
    float hf=.02+.98*pow(1.-max(0.,dot(facet,v)),5.);
    float sunGlint=min(26.,spark*hf/(4.*pow(max(.05,facet.y),4.)*max(.12,facing)));

    // Foam. One coverage value from every source, broken up by the bubbles.
    vec2 drift=time*vec2(.031,.019)+roll.yz*.55;
    float coverage=swimFoam*1.05;
    if(surf>0.||h<.9){
      float size=surfSize(wave.y);
      float ahead=smoothstep(surfPeriod-.42,surfPeriod,wave.x)*surfSize(wave.y+1.);
      float broken=max(exp(-wave.x*1.7)*size,ahead)*1.25+exp(-wave.x*.36)*size*.62;
      coverage+=broken*surf*smoothstep(-.02,.2,thickness);
      float sheet=smoothstep(.62,.0,h);
      float lip=1.-smoothstep(.012,.1,thickness);
      coverage+=sheet*(lip*.62*exp(-edge.x*.2)+exp(-edge.x*.52)*.5);
    }
    // Whitecaps only once the weather picks up.
    float cap=smoothstep(.05,.17,a.x*.82+a.y*.55+roll.x*.35)*smoothstep(.5,.95,breeze)*shallow;
    coverage+=cap*.62;
    float foam=0.;
    vec3 froth=vec3(0.);
    if(coverage>.012){
      vec2 fp=p-drift;
      vec4 one=texture2D(foamMap,fp/5.9),two=texture2D(foamMap,turn*fp/2.1+.43);
      float bubbles=texture2D(foamMap,fp/.83+.2).g;
      float pattern=one.r*.56+two.r*.44+(one.b-.5)*.34;
      coverage=min(1.15,coverage*(.7+.62*one.b));
      // Dense in the middle of a patch and only scattered bubbles at its rim.
      float dense=smoothstep(.92-coverage*.86,1.36-coverage*.86,pattern);
      float close=1.-smoothstep(6.,26.,d);
      float film=dense*mix(1.,.42+.95*bubbles,close*(1.-dense*.75));
      foam=clamp(film*1.5,0.,1.)*min(1.,coverage*2.6);
      foam*=mix(.7,.97,smoothstep(.2,.85,coverage));
      froth=vec3(.79,.84,.84)*(bounce*.92+beam*.36*max(.12,dot(n,keyDir)))*mix(1.,.8+.32*bubbles,close)*(.84+.22*dense);
    }

    // Premultiplied: reflection and glitter sit on top of whatever is below.
    float solid=1.-clear;
    vec3 c=body*solid*(1.-fresnel)+reflection*fresnel;
    c+=beam*sunGlint*(1.-cover*.8);
    float alpha=1.-clear*(1.-fresnel);
    c=mix(c,froth,foam);
    alpha=mix(alpha,1.,foam);
    // The sheet thins to nothing at its tip, so there is no hard waterline.
    float skin=smoothstep(.0,.035,thickness);
    c*=skin;alpha*=skin;
    float haze=1.-exp(-d*(.00036+.0026*shower)-d*d*.00000027);
    gl_FragColor=vec4(mix(c,mist*alpha,haze),alpha);
  }
`

export function ocean(scene,maps,land){
  const fields=maps.water??=createWaterFields()
  const depth=seabed(land.values)
  fields.bindDepth(depth,worldSize)
  const material=new T.ShaderMaterial({
    uniforms:{...maps.air,...fields.uniforms,time:{value:0},dry:{value:1},rich:{value:1},breeze:{value:.3},sky:{value:maps.clouds},
      mist:{value:scene.fog.color},bathymetry:{value:depth}},
    vertexShader,fragmentShader,side:T.DoubleSide,forceSinglePass:true,
    transparent:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor
  })
  const water=new T.Mesh(surfaceMesh(),material)
  water.name='Coastal water'
  water.userData.shotSurface='water'
  // First of the blended surfaces. It still writes depth, so glass, smoke and
  // rain drawn later sort against it correctly.
  water.renderOrder=-20
  water.frustumCulled=false
  water.matrixAutoUpdate=false
  water.updateMatrix()
  water.updateMatrixWorld(true)
  water.updateMatrixWorld=()=>{}
  scene.add(water)
  const boxes=wetBoxes(land.values),capture=waterReflection(scene,water,boxes)
  const frustum=new T.Frustum(),projection=new T.Matrix4()
  function inView(camera){
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(let i=0;i<boxes.length;i++)if(frustum.intersectsBox(boxes[i]))return true
    return false
  }
  // Wing mirrors may look back over a sea the driver cannot see directly.
  // Toggle water visibility and update wave fields only on mirror captures that
  // are actually within range of coastal water and see it in the mirror frustum.
  scene.userData.waterForMirror=(mirrorCam,renderer,t)=>{
    const wasVisible=water.visible
    const p=mirrorCam.position,farSq=mirrorCam.far*mirrorCam.far
    let nearWater=false
    for(let i=0;i<boxes.length;i++){
      const b=boxes[i],lo=b.min,hi=b.max
      const dx=p.x<lo.x?lo.x-p.x:p.x>hi.x?p.x-hi.x:0
      const dz=p.z<lo.z?lo.z-p.z:p.z>hi.z?p.z-hi.z:0
      if(dx*dx+dz*dz<=farSq){nearWater=true;break}
    }
    const mirrorSeen=nearWater&&inView(mirrorCam)
    water.visible=mirrorSeen
    if(mirrorSeen&&!wasVisible){
      fields.update(renderer,t,p.x,p.z,p.y<14&&land.height(p.x,p.z)<2.4,p.y)
    }
    return ()=>{water.visible=wasVisible}
  }
  function reflect(renderer,camera,t,quality,state,shadowDue=false){
    const {x,y,z}=camera.position
    const seen=inView(camera)
    water.visible=seen
    const beside=y<14&&land.height(x,z)<2.4
    if(seen||beside)fields.update(renderer,t,x,z,beside,y)
    if(!seen){material.uniforms.strength.value=0;return false}
    return capture(renderer,camera,t,quality,shadowDue)
  }
  return {reflect,splash:fields.disturb,reset:fields.reset,update(camera,t,quality,breeze=.3){
    material.uniforms.time.value=t
    const {x,y,z}=camera.position
    material.uniforms.dry.value=y>waveHeight(x,z,t,Math.max(0,-land.height(x,z)))?1:0
    material.uniforms.rich.value=quality==='fast'?0:1
    material.uniforms.breeze.value=breeze
  }}
}
