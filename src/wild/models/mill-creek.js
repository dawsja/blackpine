import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {clamp,creekLevel,lerp,noise,rng,smooth} from '../land.js'
import {floorGeometry} from '../forest-mesh.js'
import {tiles} from '../water-fields.js'
import {masonry,finishId} from '../urban-batch.js'

const {abs,ceil,cos,hypot,max,min,PI,sin}=Math
const tau=2*PI

// The landmark clock is a repeating texture offset. Unwrap the short step
// between frames so ripples of different wavelengths can travel continuously.
function current(flow){
  const map=new T.Texture()
  let phase=0
  Object.defineProperty(map.offset,'y',{
    get(){return phase},
    set(y){
      const delta=phase-y
      flow.value+=(delta-Math.round(delta))/.198
      phase=y
    }
  })
  return map
}

const surfaceVertex=`
  attribute vec4 channel;
  attribute vec3 motion;
  uniform sampler2D broad;
  uniform float flow;
  varying vec3 P,run;
  varying vec2 metres;
  varying vec4 stream;
  void main(){
    P=position;
    metres=uv;
    stream=channel;
    run=motion;
    float ripple=textureLod(broad,(uv-vec2(.03,.47)*flow)/${(tiles[0].size*.37).toFixed(2)},0.).z;
    P.y+=clamp(ripple*.16,-.017,.017)*smoothstep(.024,.19,channel.x);
    gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
  }
`

const surfaceFragment=`
  varying vec3 P,run;
  varying vec2 metres;
  varying vec4 stream;
  uniform sampler2D fine,broad,foamMap,sky,sceneColor,sceneDepth;
  uniform vec3 bounce,beam,keyDir,solar,skyHaze,fogColor;
  uniform float skyClock,skyDay,skyDusk,cover,shower,flow,fogDensity,screenMix;
  uniform mat4 projectionMatrix;
  const mat2 turn=mat2(.606,-.795,.795,.606);

  // Use the same latitude, clock and twilight colours as North Sound.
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

  vec3 slopes(vec4 wave,float weight){
    return vec3(wave.xy*weight,max(0.,wave.w-dot(wave.xy,wave.xy))*weight*weight);
  }
  vec3 projectRay(vec4 p){
    vec2 q=.5+.5*p.xy/max(.001,p.w);
    vec2 rim=abs(q-.5);
    return vec3(q,screenMix*(1.-smoothstep(.408,.498,max(rim.x,rim.y)))*step(.01,p.w));
  }
  float viewDepth(vec2 uv){
    float z=textureLod(sceneDepth,uv,0.).x*2.-1.;
    return projectionMatrix[3].z/(z+projectionMatrix[2].z);
  }
  // March in metres and refine the first crossing. A ray that leaves
  // the image sees the same sky as the coast, without clamped edge streaks.
  vec4 bankReflection(vec4 origin,vec3 ray){
    vec4 stepClip=projectionMatrix*viewMatrix*vec4(ray,0.);
    float low=0.,high=.24;
    for(int i=0;i<9;i++){
      vec4 p=origin+stepClip*high;
      vec3 q=projectRay(p);
      if(q.z<=0.)break;
      if(p.w>viewDepth(q.xy)){
        for(int j=0;j<4;j++){
          float mid=(low+high)*.5;
          vec4 test=origin+stepClip*mid;
          if(test.w>viewDepth(projectRay(test).xy))high=mid;
          else low=mid;
        }
        p=origin+stepClip*high;
        q=projectRay(p);
        float hit=1.-smoothstep(.15,.72,(p.w-viewDepth(q.xy))/(1.+high*.26));
        vec2 px=.69/vec2(textureSize(sceneColor,0));
        vec3 colour=textureLod(sceneColor,q.xy+px,0.).rgb+textureLod(sceneColor,q.xy-px,0.).rgb+
          textureLod(sceneColor,q.xy+vec2(px.x,-px.y),0.).rgb+textureLod(sceneColor,q.xy+vec2(-px.x,px.y),0.).rgb;
        return vec4(colour*.25,hit*q.z);
      }
      low=high;high=high*1.78+.054;
    }
    return vec4(0.);
  }

  void main(){
    vec3 eye=cameraPosition-P;
    float d=length(eye);
    vec3 v=eye/d;
    vec2 downstream=normalize(run.xy);
    mat2 frame=mat2(-downstream.y,downstream.x,downstream);
    float grade=run.z;
    float depth=max(0.,stream.x),edge=stream.y,wake=stream.z;
    float pool=1.-step(-.5,stream.w),riffle=max(0.,stream.w);
    float mid=1.-smoothstep(.25,1.,edge);
    float agitation=clamp(riffle+wake*.84,0.,1.);
    float speed=mix((.34+grade*3.9+.46*riffle)*(.39+.61*mid),.044,pool);

    // Two staggered excursions keep the velocity gradient from stretching
    // the spectrum further and further apart at the bank. Each resets dark.
    vec2 phase=fract(flow*.38+vec2(0.,.5))-.5;
    float blend=smoothstep(0.,.5,abs(phase.x));
    vec2 shift=phase*speed/.38;
    vec2 a=metres-vec2(0.,shift.x),b=metres-vec2(0.,shift.y);
    vec4 roll=texture2D(broad,(metres-vec2(.03,.47)*flow)/${(tiles[0].size*.37).toFixed(2)});
    vec2 curl=roll.xy*(.31+.44*agitation);
    vec4 cap=texture2D(fine,(a+curl)/${(tiles[1].size*.68).toFixed(2)});
    vec4 chop=texture2D(fine,turn*(b+curl)/${(tiles[1].size*.83).toFixed(2)}+.413);
    chop.xy=chop.xy*turn;
    float strength=(.49+.67*agitation+.26*shower)*(1.-.49*pool);
    vec3 slope=slopes(roll,(.41+.25*agitation)*(1.-.59*pool));
    slope+=slopes(cap,strength*(1.-blend))+slopes(chop,strength*blend);
    if(pool>.5){
      // Outward ripples from a small upwelling, damped before the rim.
      vec2 source=metres-vec2(.26,-.24)+.043*roll.xy;
      float radius=length(source);
      float pulse=.7+.3*cos(4.1*radius-3.27*flow);
      slope.xy+=source/max(.07,radius)*cos(32.*radius-19.6*flow)*exp(-radius*1.9)*pulse*.093;
    }
    slope.xy=frame*(slope.xy-vec2(0.,grade*.79));
    slope.z+=.0007+.009*shower+.003*agitation;
    vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
    float facing=dot(v,n);
    if(facing<.035){n=normalize(n+v*(.035-facing));facing=.035;}
    float rough=sqrt(slope.z);
    float fresnel=.02+.98*pow(1.-facing,5.*exp(-2.69*rough))/(1.+22.7*pow(rough,1.5));
    vec3 reflected=reflect(-v,n);
    reflected.y=abs(reflected.y)+rough*.38;
    reflected=normalize(reflected);
    vec3 reflection=skyAt(reflected,min(5.,rough*13.+d*.004));

    // In a narrow, sloping channel the sea's horizontal mirror is below
    // ground. Project the reflected ray to the near bank and tree line.
    float path=depth/sqrt(1.-(1.-facing*facing)*.5625);
    float clear=exp(-path*(1.46+.91*shower+.52*riffle+2.57*pool));
    vec3 body=mix(vec3(.025,.18,.148),vec3(.005,.081,.083),smoothstep(.07,.43,depth));
    body=mix(body,vec3(.009,.145,.157),pool);
    body*=bounce*1.05+beam*.3*max(.15,keyDir.y);
    vec3 transmitted=body*(1.-clear);
    float opacity=1.-clear;
    if(screenMix>0.&&d<54.){
      vec4 origin=projectionMatrix*viewMatrix*vec4(P,1.);
      if(fresnel>.023){
        vec4 q=bankReflection(origin,reflected);
        reflection=mix(reflection,q.rgb,q.a*(1.-smoothstep(29.,54.,d)));
      }
      // Bend the actual gravel, shadows and submerged stones with the
      // normals, without displacing the dry shore across the waterline.
      vec3 bent=refract(-v,n,.75);
      vec3 still=refract(-v,vec3(0.,1.,0.),.75);
      vec3 uv=projectRay(origin+projectionMatrix*viewMatrix*vec4((bent-still)*path*.91,0.));
      float weight=uv.z*(1.-smoothstep(13.,38.,d))*smoothstep(.004,.052,depth);
      weight*=smoothstep(0.,.03,viewDepth(uv.xy)-origin.w);
      transmitted+=texture2D(sceneColor,uv.xy).rgb*clear*weight;
      opacity+=clear*weight;
    }

    // As at the pier, the unresolved part of the slope variance broadens
    // the specular path as the individual facets get smaller than a pixel.
    vec3 facet=normalize(keyDir+v);
    vec2 zeta=-facet.xz/max(.05,facet.y)-slope.xy;
    float variance=slope.z*.5+.0016;
    float spark=exp(-dot(zeta,zeta)/(2.*variance))/(6.2832*variance);
    float hf=.02+.98*pow(max(0.,1.-dot(facet,v)),5.);
    float glint=min(26.,spark*hf/(4.*pow(max(.05,facet.y),4.)*max(.12,facing)));
    vec3 c=mix(transmitted,reflection,fresnel)+beam*glint*(1.-cover*.8);
    float alpha=mix(opacity,1.,fresnel);

    float coverage=.71*wake+riffle*(.18+.61*smoothstep(-.03,.14,roll.x+cap.y*.55));
    coverage+=smoothstep(.61,.95,edge)*(.14+.23*riffle)*(1.-pool);
    if(coverage>.04){
      vec2 fp=metres+curl*.63-vec2(.019,.54)*flow;
      vec4 film=texture2D(foamMap,fp*vec2(.39,.24));
      vec4 spray=texture2D(foamMap,turn*(fp+roll.xy*.23)/1.12);
      float pattern=film.r*.54+spray.r*.46+(film.b-.5)*.47;
      float density=min(1.1,coverage*(.65+.71*film.b));
      float dense=smoothstep(.9-density*.79,1.35-density*.79,pattern);
      float bubbles=texture2D(foamMap,fp/.67+.33).g;
      float foam=clamp(dense*(.57+bubbles*.81),0.,1.)*min(1.,density*2.4);
      vec3 froth=vec3(.79,.84,.84)*(bounce*.92+beam*.36*max(.12,dot(n,keyDir)))*(.8+.31*bubbles);
      c=mix(c,froth,foam);alpha=mix(alpha,1.,foam);
    }
    float skin=smoothstep(0.,mix(.08,.043,pool),depth)*smoothstep(0.,.36,P.y);
    float haze=1.-exp(-d*d*fogDensity*fogDensity-d*(.00036+.0026*shower));
    gl_FragColor=vec4(mix(c,fogColor*alpha,haze),alpha)*skin;
  }
`

function waterMaterial(world,flow,path,springs){
  const {scene,maps,land}=world
  if(!maps?.water){
    const map=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1)
    map.needsUpdate=true
    world.current=map
    return new T.MeshStandardMaterial({map,color:0x568e88,roughness:.24,transparent:true,opacity:.56,depthWrite:false})
  }
  world.current=current(flow)
  const fields=maps.water,sea=scene.getObjectByName('Coastal water')
  const waves=fields.uniforms??{fine:{value:fields.fine},broad:{value:fields.broad},foamMap:{value:fields.foam}}
  const screenMix={value:0},sceneColor={value:null},sceneDepth={value:null}
  const material=new T.ShaderMaterial({
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...maps.air,...waves,
      flow,screenMix,sceneColor,sceneDepth,sky:{value:maps.clouds}},
    vertexShader:surfaceVertex,fragmentShader:surfaceFragment,fog:true,
    transparent:true,depthWrite:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor
  })
  material.map=world.current
  // All reaches reuse one linear-colour snapshot, taken after the bed and
  // before the first transparent surface. Skip the copy away from the creek.
  let frame=-1,snapshot
  material.onBeforeRender=(renderer,scene,camera)=>{
    if(frame===renderer.info.render.frame)return
    const {x,y,z}=camera.position,rt=renderer.getRenderTarget()
    if(!sea?.visible&&!(y<14&&land.height(x,z)<2.4)){
      fields.update?.(renderer,maps.air.skyClock.value,x,z,false,y)
    }
    frame=renderer.info.render.frame
    screenMix.value=0
    if(!rt?.depthBuffer||rt.stencilBuffer)return
    let distance=Infinity
    for(let i=1;i<path.length;i++){
      const [a,b]=path[i-1],dx=path[i][0]-a,dz=path[i][1]-b
      const t=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz))
      distance=min(distance,hypot(x-a-t*dx,z-b-t*dz,y-creekLevel(i-1,t)))
    }
    for(const p of springs)distance=min(distance,hypot(x-p.x,z-p.z,y-land.height(p.x,p.z)))
    if(distance>43)return
    const {width,height}=rt
    if(!snapshot||snapshot.width!==width||snapshot.height!==height||snapshot.texture.type!==rt.texture.type){
      snapshot?.dispose()
      snapshot=new T.WebGLRenderTarget(width,height,{type:rt.texture.type,depthTexture:new T.DepthTexture(width,height)})
      sceneColor.value=snapshot.texture
      sceneDepth.value=snapshot.depthTexture
    }
    // High and ultra render into MSAA buffers. Resolve both attachments
    // directly on the GPU and return the renderer to its original target.
    const gl=renderer.getContext(),source=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)
    renderer.setRenderTarget(snapshot)
    try{
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,source)
      gl.blitFramebuffer(0,0,width,height,0,0,width,height,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
    }finally{renderer.setRenderTarget(rt)}
    screenMix.value=1-smooth(28,43,distance)
  }
  material.addEventListener('dispose',()=>snapshot?.dispose())
  return material
}

// Light the river bottom with the valley's normal lighting and shadows.
// The refracted sun pattern belongs on the bed and the submerged faces of
// the stones, so it stays below the reflected sky even at a grazing angle.
const submerged=`
  uniform sampler2D fine,lichen,pores,green;
  uniform vec3 beam,keyDir;
  uniform float cover,wet,flow;
  varying vec3 point;
  varying vec4 bank;
  vec3 underwater(vec3 base,float depth){
    if(depth<=0.)return base;
    float d=distance(cameraPosition,point);
    vec3 colour=base*exp(-depth*vec3(2.27,.62,.69));
    if(d<46.){
      vec2 p=point.xz+keyDir.xz*depth*.73;
      float light=smoothstep(.03,.47,dot(beam,vec3(.33)))*(1.-cover*.89);
      float net=texture2D(fine,p/3.62+flow*vec2(.024,.035)).z*.62
              +texture2D(fine,p.yx/2.23-flow*vec2(.062,.018)).z*.38;
      colour*=1.+(net-1.11)*vec3(.87,.79,.64)*light*smoothstep(0.,.15,depth)*(1.-smoothstep(18.,46.,d));
    }
    return colour;
  }
`

function bankMaterial(maps,flow,rock){
  const mat=new T.MeshStandardMaterial({roughness:.87,transparent:!rock})
  if(!maps?.water){mat.color.set(rock?0x787873:0x877767);return mat}
  mat.customProgramCacheKey=()=>rock?'creek-granite':'creek-alluvium'
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,maps.air,{
      flow,fine:maps.water.uniforms?.fine??{value:maps.water.fine},lichen:{value:maps.scree},pores:{value:maps.screeN},
      green:{value:maps.green},grit:{value:maps.trail},gritN:{value:maps.trailN},duff:{value:maps.duff}
    })
    shader.vertexShader='attribute vec4 shore; varying vec4 bank; varying vec3 point;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        bank=shore;
        #ifdef USE_INSTANCING
          vec3 local=mat3(instanceMatrix)*position;
          point=local+instanceMatrix[3].xyz;
          bank.x+=dot(local.xz,shore.yz)-point.y;
          bank.y=smoothstep(-.7,.33,position.y);
          bank.z=1.-smoothstep(.07,.29,length(instanceMatrix[0].xyz));
        #else
          point=position;
        #endif
      `)
    const mineral=`
      vec3 axis=inverseTransformDirection(normalize(vNormal),viewMatrix);
      vec3 w=pow(abs(axis),vec3(5.));
      w/=max(.001,w.x+w.y+w.z);
      vec3 stone=point*.535;
      vec3 grain=texture2D(lichen,stone.zy).rgb*w.x+
        texture2D(lichen,stone.xz).rgb*w.y+texture2D(lichen,stone.xy).rgb*w.z;
      vec3 moss=texture2D(green,point.xz*.94+point.y*.39).rgb;
      float cap=smoothstep(.48,1.03,axis.y+grain.r*1.5+moss.g*1.35+bank.w-.88)*smoothstep(.01,.21,-bank.x);
      float damp=1.-smoothstep(-.19,-.006,bank.x+(grain.g-.19)*.1);
      vec3 base=mix(grain*vec3(.94,.96,.98),moss*vec3(.91,1.21,.69),cap);
      vec3 mineral=mix(vec3(.04,.053,.059),vec3(.265,.226,.166),bank.w);
      base+=bank.z*mineral*.62;
      base*=mix(.32,1.,bank.y)*mix(1.,.63,damp);
      diffuseColor.rgb*=underwater(base,bank.x);
    `
    const gravel=`
      vec2 p=point.xz;
      vec2 pebble=vec2(.8*p.x-.6*p.y,.6*p.x+.8*p.y)/1.84;
      vec3 road=texture2D(grit,pebble).rgb;
      vec3 peb=texture2D(lichen,p/2.56).rgb;
      vec3 moss=texture2D(green,p/4.2).rgb;
      vec3 soil=texture2D(duff,p/3.47).rgb;
      float patchiness=texture2D(green,p/9.6).g;
      float shore=bank.y+(moss.g-.13)*.85+(peb.g-.16)*.55;
      float mixRock=smoothstep(.04,.33,patchiness+road.g*.28)*.68;
      vec3 base=mix(road*vec3(1.48,1.42,1.29),peb*vec3(.89,.93,.96),mixRock);
      float grass=smoothstep(.43,1.64,shore+patchiness*1.71);
      base=mix(base,mix(soil,moss*vec3(.94,1.15,.85),smoothstep(.09,.29,patchiness)),grass);
      float damp=1.-smoothstep(.035,.38,-bank.x+(road.r-.1)*.24+.19*max(0.,shore));
      base*=mix(vec3(1.),vec3(.48,.56,.62),damp)*bank.w;
      diffuseColor.rgb*=underwater(base,bank.x);
      diffuseColor.a*=smoothstep(0.,1.,bank.z+(moss.g-.12)*.77*bank.z*(1.-bank.z));
    `
    const pores=`
      vec2 a=texture2D(pores,stone.zy).xy-.5;
      vec2 b=texture2D(pores,stone.xz).xy-.5;
      vec2 c=texture2D(pores,stone.xy).xy-.5;
      vec3 relief=w.x*vec3(0.,a.y,a.x)+w.y*vec3(b.x,0.,b.y)+w.z*vec3(c,0.);
    `
    const grit=`
      vec2 a=texture2D(gritN,pebble).xy-.5;
      vec2 b=texture2D(pores,p/2.56).xy-.5;
      vec2 bump=mix(vec2(.8*a.x+.6*a.y,.8*a.y-.6*a.x),b,mixRock);
      vec3 relief=vec3(bump.x,0.,bump.y);
    `
    shader.fragmentShader=submerged+'uniform sampler2D grit,gritN,duff;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',rock?mineral:gravel)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.35,max(damp,.67*wet)*(1.-smoothstep(.0,.048,bank.x)));
      `)
      .replace('#include <normal_fragment_maps>',`
        if(distance(cameraPosition,point)<54.){
          ${rock?pores:grit}
          normal=normalize(normal+mat3(viewMatrix)*relief*2.1);
        }
      `)
  }
  return mat
}

// The planes clip a different shoulder on each piece. Weld the vertices
// after cutting, for rounded, water-worn arrises along the fracture lines.
function granite(detail,seed){
  const base=new T.IcosahedronGeometry(1,detail)
  base.deleteAttribute('normal');base.deleteAttribute('uv')
  const geo=mergeVertices(base),p=geo.attributes.position
  const bevel=v=>Math.sign(v)*abs(v)**.78
  for(let i=0;i<p.count;i++){
    let x=bevel(p.getX(i)),y=bevel(p.getY(i)),z=bevel(p.getZ(i))
    const grain=noise(3.9*x+seed+2.7*z,4.3*y+seed)+noise(1.6*x+4*y,seed*.83+z*3)
    const r=.97+.096*grain
    x*=r;y*=r;z*=r
    y=min(y,.82-.21*z+.17*x+.05*grain,.93+.45*z-.32*x+.04*grain)
    x=min(x,.84-.29*y-.34*z+.047*grain)
    z=max(z,-.85+.37*x-.14*y+.03*grain)
    p.setXYZ(i,x,y,z)
  }
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

// The river follows the surveyed chain of stations. Only turn the section
// normal near a bend, where the two reaches need the same mitre.
function channel(land,path,i,along){
  const [x,z,w]=path[i],[u,v,width]=path[i+1],length=hypot(u-x,v-z)
  const dx=(u-x)/length,dz=(v-z)/length
  function tangent(j){
    const [a,b]=path[max(0,j-1)],[c,d]=path[min(path.length-1,j+1)]
    const l=hypot(c-a,d-b)
    return [(c-a)/l,(d-b)/l]
  }
  const start=tangent(i),end=tangent(i+1)
  function section(t){
    const s=t*length,X=lerp(x,u,t),Z=lerp(z,v,t),level=creekLevel(i,t)
    const blend=smooth(6,0,min(s,length-s)),turn=t<.5?start:end
    let fx=lerp(dx,turn[0],blend),fz=lerp(dz,turn[1],blend)
    const norm=hypot(fx,fz)
    fx/=norm;fz/=norm
    const lo=max(0,t-.001),hi=min(1,t+.001)
    const grade=(creekLevel(i,lo)-creekLevel(i,hi))/((hi-lo)*length)
    const distance=along+s,half=lerp(w,width,t)*.5
    const bar=noise(distance*.089,2.18),bend=noise(distance*.097,12.3)
    const rapid=smooth(.016,.183,grade)*(.51+.49*noise(distance*.32,4.69))
    const shore=side=>{
      const swell=.94+.102*noise(distance*.264,side*7.3)+.046*noise(distance*.86,side*2.2)
      let r=half*min(1.075,swell+side*bend*.207-.141*max(0,side*bar))
      // At the outlet the last terrain triangle can already be high and
      // dry. Pull that edge in, preserving a completely level water surface.
      while(level-land.height(X-side*fz*r,Z+side*fx*r)<.042&&r>.1)r*=.97
      return r
    }
    const left=shore(-1),right=shore(1)
    return lateral=>{
      const radius=lateral<0?left:right
      // Within the channel use a fraction of the radius, beyond it use metres.
      const across=abs(lateral)<=1?lateral*radius:Math.sign(lateral)*(radius+abs(lateral)-1)
      const margin=abs(across)-radius
      const a=X-fz*across,b=Z+fx*across,ground=land.height(a,b)
      const grain=noise(a*1.68,b*1.68),patch=noise(a*.53,b*.53)
      const shoal=smooth(.05,.7,bar*lateral+.23*patch)
      const cut=.35-.14*rapid-.19*shoal+.042*patch+.022*grain
      const depth=cut*smooth(0,1.09+.3*bar*lateral,-margin)
      const rise=(.114+.063*patch+.03*grain)*smooth(0,.68,margin)
      const bed=max(ground+.023,lerp(level-depth+rise,ground+.031,smooth(.57,2.17+.33*patch,margin)))
      const alpha=1-smooth(.89,2.76+patch*.52,margin)
      return {x:a,z:b,level,bed,margin,alpha,fx,fz,grade,across,distance,
        edge:abs(lateral),riffle:clamp(rapid*(1.14+.79*patch)+.28*shoal)}
    }
  }
  return {length,section,x:(x+u)/2,z:(z+v)/2,range:length/2}
}

function pool(land,{x,z,r,radius}){
  const size=r??radius??1.45
  function section(t){
    const a=t*tau,dx=sin(a),dz=cos(a)
    const rim=size*(1+.091*sin(3*a)+.053*cos(7*a)+.049*noise(dx*4,dz*4))
    return lateral=>{
      const X=x+dx*rim*lateral,Z=z+dz*rim*lateral,ground=land.height(X,Z)
      const margin=rim*(lateral-1),patch=noise(X*2.4,Z*2.4)
      const level=ground+.056
      const bed=level-(.049-.004*patch)*smooth(0,.35,-margin)+(.067+.041*patch)*smooth(0,.31,margin)
        -.096*smooth(.42,1.15,margin)
      return {x:X,z:Z,level,bed,margin,alpha:1-smooth(.42,1.42+.21*patch,margin),
        fx:0,fz:1,grade:0,across:x-X,distance:Z-z,edge:lateral,riffle:-1}
    }
  }
  return {x,z,section,range:size,length:size*tau,spring:true}
}

// A few decimetres of ground contact around each large rock, then a pair
// of diverging shear lines downstream. Bake both into the channel grid.
function disturbance(p,stones,spring){
  let wake=0,shade=1
  for(const rock of stones){
    const dx=p.x-rock.x,dz=p.z-rock.z,r=rock.r
    if(abs(dx)>r*5||abs(dz)>r*5)continue
    const dist=Math.sqrt(dx*dx+dz*dz)
    shade=min(shade,.38+.62*smooth(r*.62,r*1.58,dist))
    if(spring||rock.y+rock.h<rock.level-.08||rock.margin>r+.1)continue
    const back=(dx*p.fx+dz*p.fz)/r,side=abs(dz*p.fx-dx*p.fz)/r
    const collar=smooth(r*1.55+.12,r*.81,dist)
    const arms=smooth(.59,0,abs(side-.68-back*.29))*smooth(.02,.9,back)*smooth(4.9,.78,back)
    wake=max(wake,collar*.92,arms*.78)
  }
  return [wake,shade]
}

// Share columns across the bed and the surface. The outer columns are
// gravel and duff only. A spring is a polar fan, with a single centre.
function sheets(reach,stones){
  const {spring,length,section}=reach
  const rows=spring?64:ceil(length/.241),half=spring?11:7,outer=spring?9:12
  const bed=[],shore=[],water=[],uv=[],channel=[],motion=[],floorIndex=[],topIndex=[]
  function connect(index,k,stride,row,column){
    if(!row||!column)return
    if(spring&&column===1){
      index.push(0,k-stride,k)
    }else index.push(k-stride-1,k-stride,k,k-stride-1,k,k-1)
  }
  for(let row=0;row<=rows;row++){
    const at=section(row/rows),side=half+outer
    for(let j=spring?0:-side;j<=side;j++){
      if(spring&&j===0&&row)continue
      const u=abs(j)<=half?j/half:Math.sign(j)*(1+(abs(j)-half)*(spring?.203:.283))
      const p=at(u),[wake,shade]=disturbance(p,stones,spring)
      const depth=p.level-p.bed
      const head=spring?1:smooth(0,1.27,p.distance)
      const fade=spring?1:smooth(0,1.9,p.distance)*smooth(.04,1.36,p.level)
      connect(floorIndex,bed.length/3,spring?side:side*2+1,row,spring?j:j+side)
      bed.push(p.x,p.bed,p.z)
      shore.push(depth,p.margin,p.alpha*fade,shade)
      if(abs(j)>half)continue
      connect(topIndex,water.length/3,spring?half:half*2+1,row,spring?j:j+half)
      water.push(p.x,p.level,p.z)
      uv.push(p.across,p.distance)
      channel.push(max(0,depth)*head,p.edge,wake,p.riffle)
      motion.push(p.fx,p.fz,p.grade)
    }
  }
  function geometry(positions,index,attrs){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    for(const [key,array,n] of attrs)g.setAttribute(key,new T.Float32BufferAttribute(array,n))
    g.setIndex(index)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
  return {
    bed:geometry(bed,floorIndex,[['shore',shore,4]]),
    water:geometry(water,topIndex,[['uv',uv,2],['channel',channel,4],['motion',motion,3]])
  }
}

function flora(maps,flow){
  const {blades,fern}=floorGeometry()
  let atlas
  if(maps?.water&&typeof document!=='undefined'&&document.createElementNS){
    atlas=new T.TextureLoader().load(new URL('../trees/flora.webp',import.meta.url).href)
    atlas.colorSpace=T.SRGBColorSpace
    atlas.anisotropy=4
  }
  function leaves(map){
    const mat=new T.MeshLambertMaterial({map:map??null,vertexColors:true,side:T.DoubleSide,alphaTest:map ? .36 : 0})
    mat.onBeforeCompile=shader=>{
      shader.uniforms.flow=flow
      shader.vertexShader='uniform float flow;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 root=instanceMatrix[3].xyz;
        float sway=sin(flow*1.81+root.x*.68+root.z*.24);
        transformed.x+=sway*position.y*position.y*.107;
        transformed.y-=smoothstep(37.,53.,distance(cameraPosition,root))*(max(position.y,0.)+.36);
      `)
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        normal*=faceDirection;
      `)
    }
    return mat
  }
  return {sedge:[blades,leaves()],ferns:[fern,leaves(atlas)]}
}

function scatter(reach,sides,random){
  const {length,section,spring}=reach
  const stones=[],pebbles=[],sedge=[],ferns=[]
  const at=(s,u)=>section(spring?s/length:clamp(s/length))(u)
  function rock(p,r){
    const large=r>.17,h=r*(large?.56+.49*random():.34+.38*random())
    const y=p.bed-h*(.12+.2*random())+min(.1,max(0,p.level-p.bed)*.31)*smooth(.19,.46,r)
    const list=large?stones:pebbles
    list.push({...p,r,h,y})
  }
  function tuft(p,size){
    if(p.margin<-.043)return
    const fern=random()<.21&&p.margin>.27
    ;(fern?ferns:sedge).push({...p,y:p.bed,r:size,h:size*(.71+.58*random())})
  }
  for(const sign of spring?[1]:sides){
    // Overlapping bars and pockets of scree. Leave the outside of some
    // bends open, with a few strays carried away from each larger cluster.
    for(let s=random();s<length;s+=spring?.71+random()*.63:1.29+random()*4.7){
      const u=sign*(.83+.48*random()),spot=at(s,u)
      const size=(spring?.23:.17)+random()**1.5*(spring?.39:.53)
      rock(spot,size)
      const count=2+random()*6
      for(let k=0;k<count;k++){
        const offset=(random()-.5)*(spring?1.3:2.7)
        rock(at(s+offset,u+(random()-.5)*.49),size*(.14+random()**2*.65))
      }
    }
    for(let s=random()*.4;s<length;s+=.18+random()*.74){
      const u=sign*(.17+random()*1.16)
      const count=2+random()*6
      for(let k=0;k<count;k++){
        const p=at(s+random()*.83,u+.32*(random()-.5))
        const r=.026+random()**2*(spring?.063:.129)
        if(!spring||p.edge>.65||r<.047)rock(p,r)
      }
    }
    for(let s=random();s<length;s+=.49+random()**2*2.9){
      const u=sign*(1.045+random()*.85)
      const count=3+random()*8
      for(let k=0;k<count;k++){
        tuft(at(s+random()*1.4,u+(random()-.5)*.5),.56+random()**1.33*1.03)
      }
    }
  }
  if(!spring){
    for(let s=2+random()*6;s<length-1;s+=6+random()*12){
      const u=(random()-.5)*1.4,spot=at(s,u)
      rock(spot,.34+random()*.32)
      for(let j=0;j<2+spot.riffle*6;j++){
        rock(at(s+random()*1.7-.42,u+(random()-.5)*.88),.095+.28*random())
      }
    }
  }
  return {stones,pebbles,sedge,ferns}
}

// The finest shingle collects in lobes along the shallow margin. Keep
// these last in the instance buffer so a distant reach can omit them.
function gravelBars({length,section,spring,x,z},sides){
  const random=rng(27139+x*7919+z*917),fine=[]
  for(const side of spring?[1]:sides){
    for(let s=random()*2;s<length;s+=spring?2.18:2.8+random()*4.3){
      const u=.87+.34*random(),count=24+random()*43
      for(let j=0;j<count;j++){
        const ds=(random()+random()-1)*(spring?.81:1.47)
        const offset=(random()+random()-1)*.34+ds*.073
        const p=section(spring?(s+ds)/length:clamp((s+ds)/length))(side*(u+offset))
        const r=.019+.069*random()**1.5,h=r*(.29+.37*random())
        fine.push({...p,r,h,y:p.bed-h*.17})
      }
    }
  }
  return fine
}

function instances(list,geometry,mat,random,rock,fine=[]){
  const geo=rock?geometry.clone():geometry
  const total=list.length+fine.length
  const mesh=new T.InstancedMesh(geo,mat,total),dummy=new T.Object3D()
  const shore=rock?new Float32Array(total*4):null
  for(let i=0;i<total;i++){
    if(i===list.length)random=rng(719+total)
    const p=list[i]??fine[i-list.length]
    dummy.position.set(p.x,p.y,p.z)
    dummy.rotation.set(rock?(random()-.5)*.56:0,tau*random(),rock?(random()-.5)*.52:0)
    dummy.scale.set(p.r,p.h,p.r*(.57+random()*.51))
    dummy.updateMatrix()
    mesh.setMatrixAt(i,dummy.matrix)
    if(rock)shore.set([p.level,-p.grade*p.fx,-p.grade*p.fz,random()],4*i)
    const light=.58+random()*.74
    mesh.setColorAt(i,new T.Color(light*(.76+random()*.38),light,light*(.74+random()*.37)))
  }
  if(rock)geo.setAttribute('shore',new T.InstancedBufferAttribute(shore,4))
  mesh.computeBoundingSphere()
  if(fine.length||!rock){
    const {center,radius}=mesh.boundingSphere,count=list.length
    mesh.onBeforeRender=(renderer,scene,camera)=>{
      const d=center.distanceTo(camera.position)-radius
      mesh.count=d>55?0:d>26?count:total
    }
  }
  return mesh
}

function strandedWood({maps,settlements}){
  if(!maps?.green)return settlements.mat
  const {map,bumpMap}=settlements.mat
  const mat=new T.MeshStandardMaterial({map,bumpMap,bumpScale:.78,vertexColors:true,roughness:.82})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.moss={value:maps.green}
    shader.vertexShader='varying vec3 bark;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      bark=position;
    `)
    shader.fragmentShader='varying vec3 bark; uniform sampler2D moss;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float up=inverseTransformDirection(normalize(vNormal),viewMatrix).y;
        vec3 growth=texture2D(moss,bark.xz*.79+bark.y*.44).rgb;
        float cover=smoothstep(1.05,1.53,up+growth.g*1.61);
        diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.91,.99,1.11),growth*vec3(.58,.82,.43),cover*.75);
      `)
  }
  return mat
}

// Broken spruce with a root fan and a few torn branch stubs. Keep the
// heavy end embedded in gravel and let the tip dip into the current.
function driftwood(banks,material,reach,random){
  const batch=masonry()
  for(let s=4+random()*13;s<reach.length-4;s+=17+random()*23){
    const sign=random()<.5?-1:1,r=.094+.119*random()
    const a=reach.section(s/reach.length)(sign*(1.1+random()*.58))
    const b=reach.section((s+1.52+random()*2.55)/reach.length)(sign*(.74+random()*.56))
    const start=[a.x,a.bed+r*.35,a.z],end=[b.x,b.bed+r*.41,b.z]
    const axis=new T.Vector3().fromArray(end).sub(new T.Vector3().fromArray(start))
    const length=axis.length()
    axis.normalize()
    const side=new T.Vector3(axis.z,0,-axis.x).normalize()
    const up=axis.clone().cross(side),butt=[],tip=[]
    // Flared root collar, tapering bole and an oblique, splintered break.
    batch.grid(14,5,finishId.bark,0x94806b,(u,t,i,j)=>{
      const c=cos(tau*u),d=sin(tau*u),grain=noise(s+4*c,5*d)
      const radius=r*(1.04-.37*t+.21*(1-t)**6+.124*grain)
      const offset=length*t+r*(.64*c+.83*grain)*(j===5?1:j===0?.33:0)
      const p=new T.Vector3().fromArray(start).addScaledVector(axis,offset)
        .addScaledVector(side,c*radius+r*.38*sin(t*PI)).addScaledVector(up,d*radius)
      if(i<14&&(j===0||j===5))(j===0?butt:tip).push([p.x,p.y,p.z,.5+.46*c,.5+.46*d,.7+.24*grain])
      return [p.x,p.y,p.z,.85+.16*d+.13*grain,t,u]
    })
    batch.face(butt,finishId.rings,0x685442,true)
    batch.face(tip,finishId.pine,0xb09977)
    for(let j=0;j<9;j++){
      const t=j<6?0:.09+random()*.8,angle=random()*tau
      const base=start.map((v,i)=>lerp(v,end[i],t))
      const d=r*(1.21+random()*1.73)
      const elbow=[base[0]+d*(cos(angle)-a.fx*.61),base[1]+d*(random()-.18),base[2]+d*(sin(angle)-a.fz*.61)]
      const tip=[elbow[0]-d*a.fx,elbow[1]+d*(random()-.6),elbow[2]-d*a.fz]
      batch.pipe(base,elbow,r*.42,0x635644,7,r*.24,finishId.bark)
      batch.pipe(elbow,tip,r*.25,0x857155,6,r*.091,finishId.bark)
    }
  }
  return batch.finish(banks,material,'Stranded spruce and roots')
}

// The channel already has a planting exclusion in the land survey. The
// four small seeps need their own mask before forest floor tiles stream in.
const cleared=new WeakSet()
function clearSprings(land,springs){
  if(!land.grassY||cleared.has(land))return
  const sample=land.grassY
  land.grassY=(x,z)=>{
    for(const p of springs){
      const r=(p.r??p.radius??1.45)+.49
      if(abs(x-p.x)<r&&(x-p.x)**2+(z-p.z)**2<r*r)return NaN
    }
    return sample(x,z)
  }
  cleared.add(land)
}

export function buildMillCreek(world,path,springs,{hide,group,sides}){
  const {scene,land,maps,root}=world,random=rng(6303)
  clearSprings(land,springs)
  const area=group(root,'Mill Creek stream'),flow={value:0}
  area.userData.landmark='millCreekStream'
  const water=waterMaterial(world,flow,path,springs)
  const floor=bankMaterial(maps,flow,false),rock=bankMaterial(maps,flow,true)
  const bark=strandedWood(world)
  const {sedge,ferns}=flora(maps,flow)
  const stone=granite(2,94),pebble=granite(0,19)
  function add(part,name){
    const {spring,x,z,range}=part,reach=group(area,name)
    const banks=group(reach,spring?'Spring basin':'Mill Creek banks')
    const pieces=scatter(part,sides,random)
    const sheetsHere=sheets(part,pieces.stones)
    function mount(parent,mesh,name,surface,cast=false){
      mesh.name=name
      mesh.userData.shotSurface=surface
      mesh.receiveShadow=true
      mesh.castShadow=cast
      parent.add(mesh)
      hide(scene,mesh)
      return mesh
    }
    const top=mount(reach,new T.Mesh(sheetsHere.water,water),spring?'Spring pool':'Flowing freshwater',false)
    top.renderOrder=-18
    const gravel=mount(banks,new T.Mesh(sheetsHere.bed,floor),'Wet gravel and moss','soil')
    gravel.renderOrder=-24
    function pile(list,geometry,mat,name,solid=false,cast=false,fine){
      if(list.length)mount(banks,instances(list,geometry,mat,random,solid,fine),name,cast?'stone':false,cast)
    }
    pile(pieces.stones,stone,rock,'Split glacial granite',true,true)
    pile(pieces.pebbles,pebble,rock,'River cobbles',true,false,gravelBars(part,sides))
    pile(pieces.sedge,...sedge,'Bank sedges')
    pile(pieces.ferns,...ferns,'Sword ferns')
    if(!spring){
      const wood=driftwood(banks,bark,part,random)
      if(wood){
        wood.geometry.computeBoundingSphere()
        wood.userData.shotSurface='wood'
        hide(scene,wood)
      }
    }
    hide(scene,banks)
    world.reaches.push({reach,banks,x,z,range})
  }
  let along=0
  for(let i=0;i<path.length-1;i++){
    const part=channel(land,path,i,along)
    add(part,'Mill Creek reach '+(i+1))
    along+=part.length
  }
  for(const spring of springs)add(pool(land,spring),spring.name||'Natural spring')
}
