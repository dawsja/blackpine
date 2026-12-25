import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {clamp,lerp,noise,rng,smooth} from '../land.js'
import {floorGeometry} from '../forest-mesh.js'
import {masonry,finishId as m} from '../urban-batch.js'
import {iron,tar} from './quayside.js'
import {log} from './timber.js'
import {buildDeepMine} from './drift-mine-deep.js'

// The climate, shelter and audio systems share the surveyed mine pin.
export {mineDepthAt} from '../world-content.js'

const {PI,abs,cos,sin,min,max,floor,hypot}=Math
const tau=2*PI,rust=0x9e6344,steel=0x88867b,oak=0x93775a,tie=0x695646
const gauge=.438,cartZ=-4.36,landing=3.375,beach=11.22
const lamps=[[-1.54,2.07,.81],[1.47,2.04,-3.1],[-1.47,2.04,-7.72],[1.47,2.04,-12.38],[4.2,2.25,-8.8]]

// Scale only the directional source, before Three accumulates its BRDF.
// A flare, torch or headlamp retains the same energy at every depth.
const sunlight='getDirectionalLightInfo( directionalLight, directLight );'
const driftLights=T.ShaderChunk.lights_fragment_begin.replace(sunlight,sunlight+`
  directLight.color *= mix(1.,.025,underground);
`)
const flicker=`
  uniform float driftClock;
  float warningLamp(){
    float t=driftClock;
    float arc=sin(t*21.)*.48+sin(t*46.7)*.31+sin(t*7.2)*.21;
    return (.87+.13*arc)*(1.-.86*smoothstep(.72,.9,arc));
  }
`

// Keep the district's relief and weather response. Only these local batches
// lose skylight down the heading and catch the five fixed lamp pools. Adding
// point lights to the scene would charge the entire valley for them.
function driftLight(mat,maps){
  mat.customProgramCacheKey=()=>maps?.scree?'drift-patina':'drift-lamps'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.driftLamps={value:lamps.map(p=>new T.Vector3(...p))}
    shader.uniforms.driftClock=maps?.air?.skyClock??{value:0}
    shader.vertexShader='varying vec3 drift;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      drift=position;
    `)
    // Use the local relief as a broken mask for damp, salt and oxide.
    // Runoff follows gravity on the uprights, and pools across the deck.
    if(maps?.scree){
      shader.uniforms.salt={value:maps.scree}
      shader.fragmentShader='uniform sampler2D salt;\n'+shader.fragmentShader
        .replace('#include <normal_fragment_begin>',`
          #include <normal_fragment_begin>
          vec3 axis=inverseTransformDirection(normal,viewMatrix);
          vec2 plane=mix(vec2(drift.x+drift.z*.91,drift.y),drift.xz,abs(axis.y));
          vec3 mineral=texture2D(salt,plane*.73).rgb;
          float streak=texture2D(salt,plane*vec2(1.83,.21)).g;
          float film=smoothstep(.04,.29,.65*mineral.g+.55*streak);
          float foot=1.-smoothstep(.14,.72+streak,drift.y);
          float damp=clamp((.38+foot*.59)*film+.24*foot,0.,1.);
          diffuseColor.rgb*=mix(vec3(1.08,1.045,1.04),vec3(.46,.54,.52),damp);
          diffuseColor.rgb+=vec3(.024,.022,.016)*smoothstep(.15,.37,mineral.r)*(.42+film);
          roughnessFactor=mix(roughnessFactor,.34,damp*.76);
        `)
    }
    shader.fragmentShader=flicker+'varying vec3 drift; uniform vec3 driftLamps[5];\n'+shader.fragmentShader
      .replace('#include <lights_fragment_begin>',`
        float underground=max(smoothstep(14.,15.5,-drift.z),
          smoothstep(2.2,3.9,drift.x)*smoothstep(6.8,7.35,-drift.z));
        ${driftLights}
      `)
      .replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        float shade=mix(1.-.71*smoothstep(-.25,6.9,-drift.z),.025,underground);
        reflectedLight.indirectDiffuse*=shade;
        reflectedLight.indirectSpecular*=shade;
        if(drift.y<.026 && abs(drift.x)<1. && drift.z> -13.55 && drift.z<8.46){
          float tieDist=abs(fract((drift.z-8.1)/.61+.5)-.5)*.61;
          float occlusion=(1.-smoothstep(.071,.208,tieDist))*(1.-smoothstep(.76,.98,abs(drift.x)));
          diffuseColor.rgb*=1.-occlusion*.63;
          reflectedLight.indirectDiffuse*=1.-occlusion*.8;
        }
        if(drift.z<2.8 && drift.z> -16. && drift.x<7.8){
          vec3 warm=vec3(1.,.478,.164);
          for(int i=0;i<5;++i){
            vec3 d=driftLamps[i]-drift;
            float d2=dot(d,d);
            if(d2>13.)continue;
            vec3 l=normalize(mat3(viewMatrix)*d);
            float falloff=(1.-smoothstep(3.5,13.,d2))/(d2+.23);
            if(i==4)falloff*=warningLamp()*.65;
            float facing=max(0.,dot(l,normal));
            float gloss=pow(max(dot(normal,normalize(l+geometryViewDir)),0.),32.);
            reflectedLight.directDiffuse+=warm*diffuseColor.rgb*(.39+1.72*facing)*falloff;
            reflectedLight.directSpecular+=warm*mix(.27,.041,roughnessFactor)*gloss*falloff;
          }
        }
      `)
  }
  return mat
}

function granite(maps){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.91})
  if(!maps?.scree)return mat
  mat.customProgramCacheKey=()=>'drift-lichen'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.lichen={value:maps.scree}
    shader.uniforms.pores={value:maps.screeN}
    const vary='varying vec3 stonePoint,stoneAxis;\n'
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      stonePoint=(modelMatrix*vec4(position,1.)).xyz;
      stoneAxis=inverseTransformDirection(transformedNormal,viewMatrix);
    `)
    shader.fragmentShader=vary+'uniform sampler2D lichen,pores;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec3 mineral=stonePoint*.535;
        vec3 band=textureLod(lichen,vec2(stonePoint.x+stonePoint.z*.87,stonePoint.y)*.117,3.).rgb;
        // Break up the repeat over the long, dipping faces at sea level.
        mineral+=band*.18+.147*sin(stonePoint.yzx*.93+stonePoint.zxy*.37);
        mineral.y+=.19*mineral.z-.13*mineral.x;
        vec3 w=pow(abs(stoneAxis),vec3(5.));
        w/=max(.001,w.x+w.y+w.z);
        vec3 base=texture2D(lichen,mineral.zy).rgb*w.x+
          texture2D(lichen,mineral.xz).rgb*w.y+texture2D(lichen,mineral.xy).rgb*w.z;
        float exposure=smoothstep(-.02,.55,stonePoint.y);
        float spray=smoothstep(.18,.44,stonePoint.y)*(1.-smoothstep(.44,.88,stonePoint.y));
        float moss=smoothstep(.34,.94,stoneAxis.y+.8*base.g)*exposure;
        base=mix(base,vec3(dot(base,vec3(.29,.58,.13))),.39);
        diffuseColor.rgb*=base*mix(vec3(.392,.479,.51),vec3(.91,.918,.934),exposure);
        diffuseColor.rgb*=mix(vec3(.91,.93,.92),vec3(1.27,1.31,1.24),smoothstep(.035,.22,band.g));
        diffuseColor.rgb*=mix(vec3(1.),vec3(1.08,1.16,.78),moss);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.81,.98,.65),spray);
        diffuseColor.rgb+=vec3(.037,.04,.036)*spray*smoothstep(.13,.25,base.g);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor*=.55+.45*exposure;
      `)
      .replace('#include <normal_fragment_maps>',`
        vec3 facet=normalize(cross(dFdx(stonePoint),dFdy(stonePoint)));
        normal=normalize(mix(normal,mat3(viewMatrix)*facet,.26));
        if(distance(cameraPosition,stonePoint)<44.){
          vec2 a=texture2D(pores,mineral.zy).xy-.5;
          vec2 b=texture2D(pores,mineral.xz).xy-.5;
          vec2 c=texture2D(pores,mineral.xy).xy-.5;
          vec3 bump=w.x*vec3(0.,a.y,a.x)+w.y*vec3(b.x,0.,b.y)+w.z*vec3(c,0.);
          normal=normalize(normal+mat3(viewMatrix)*bump*1.72);
        }
      `)
  }
  return mat
}

// Weld the subdivision seams once per resolution. Each stone deforms the
// template before normals are accumulated, so cleaved faces share a bevel.
function stoneBatch(coastal=false){
  const positions=[],colors=[],uv=[],indices=[],forms=[]
  function vertex(x,y,z,ao=1,moss=0){
    if(coastal){
      x=clamp(x,-11.36,11.36)
      z=max(z,-66.48)
    }
    positions.push(x,y,z)
    colors.push(ao*(1-.11*moss),ao*(1+.05*moss),ao*(1-.32*moss))
    uv.push(x*.535,z*.535)
  }
  function grid(nx,ny,at){
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const k=positions.length/3
      vertex(...at(i,j/ny))
      if(i&&j){
        const a=k-nx-2
        indices.push(a,a+1,k,a,k,k-1)
      }
    }
  }
  function rock(x,y,z,w,h,d,seed,turn,tint=1,detail=1,outer=false){
    if(!forms[detail]){
      const ico=new T.IcosahedronGeometry(1,detail)
      ico.deleteAttribute('uv');ico.deleteAttribute('normal')
      forms[detail]=mergeVertices(ico)
    }
    const g=forms[detail],p=g.attributes.position,k=positions.length/3
    const c=cos(turn),s=sin(turn),bevel=v=>Math.sign(v)*abs(v)**.759
    const lean=.176*sin(seed*2.6),split=.33*cos(seed*5.84)
    for(let i=0;i<p.count;i++){
      let a=p.getX(i),b=p.getY(i),e=p.getZ(i)
      const grain=noise(3.9*a+seed+2.7*e,4.3*b+seed)+noise(1.6*a+4*b,seed*.83+e*3)
      const r=.987+.085*grain
      a=bevel(a)*r;b=bevel(b)*r;e=bevel(e)*r
      b=min(b,.838-.24*e+split*a+.053*grain,.917+.41*e-.38*a+.032*grain)
      a=min(a,.846-.274*b-.347*e+.044*grain)
      e=max(e,-.867+.381*a-.144*b+.026*grain)
      const u=w*(a+b*lean),v=d*e
      const light=tint*(.35+.64*smooth(-.62,.57,b))*(1+.11*grain)
      let X=x+c*u+s*v,Y=y+h*(b+a*lean)
      const Z=z+c*v-s*u
      // The loose outer talus must stay behind the excavated walls.
      if(coastal&&Z< -5.95&&z> -64){
        if(outer||y<1.4){
          const stoping=x<0?3.06*smooth(39,42,-Z):.63*smooth(25,32,-Z)
          const apron=x<0?4.02*(1-smooth(15,22,-Z)):0
          const width=lerp(9.74-stoping-apron,4.78,smooth(56.4,62,-Z))
          X=Math.sign(x)*max(abs(X),width)
        }else Y=max(Y,4.14)
      }
      vertex(X,Y,Z,light,smooth(.46,1.1,b+grain*.35))
    }
    for(const i of g.index.array)indices.push(k+i)
  }
  function finish(parent,material,name,cast=true){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(indices)
    g.computeVertexNormals()
    return addMesh(parent,g,material,name,cast)
  }
  return {grid,rock,finish}
}

function addMesh(parent,g,material,name,cast){
  const mesh=new T.Mesh(g,material)
  g.computeBoundingSphere()
  mesh.name=name
  mesh.userData.shotSurface='stone'
  mesh.receiveShadow=true
  mesh.castShadow=cast
  mesh.matrixAutoUpdate=false
  parent?.add(mesh)
  return mesh
}

// The drift was driven into two sets of dipping joints. Sample one rim for
// the cap and all three sections of the cut face, right down to the seabed.
function headland(s,mat,sides){
  const rand=rng(7051),near=stoneBatch(true),far=stoneBatch(true)
  function rock(x,y,z,w,h,d,seed,turn,tint,detail=1,outer=false){
    near.rock(x,y,z,w,h,d,seed,turn,tint,detail,outer)
    if(w>1&&z<4.5)far.rock(x,y,z,w,h,d,seed,turn,tint,detail>2?1:0,outer)
  }
  function widthAt(a,z){
    const d=-z
    const inlet=a<0?2.54*smooth(0,6,d)*(1-smooth(13,22,d))+1.69*smooth(39,45,d):
      1.56*smooth(24,28,d)*(1-smooth(28,33,d))
    const joint=.43*noise(.32*z,a*4)+.2*sin(.62*z+a)
    return lerp(10.88-inlet,5.96+.39*a,smooth(55.2,65,d))+joint*smooth(0,7,d)
  }
  function crown(x,z){
    const joint=x+.22*z
    const ledge=1.19*noise(.27*joint,.32*z)+.41*noise(.66*x,z*.78)+.154*noise(2*x,1.79*z)
    const slope=max(0,abs(x+.36)-4.23+.64*noise(z*.47,x*.3))*2.12
    const top=6.07-.22*x+ledge-slope
    const cap=6.17-.206*x+.32*noise(.47*x+2,z*.35)
    const lip=max(abs(x)<3?3.78:-7.5,top-.83*max(0,top-cap))
    const vault=smooth(25,34,-z)*(1-smooth(56,62,-z))
    const ridge=5.23+4.42*vault+.51*sin(.44*z+.18*x)+.68*noise(.19*x,z*.14)+ledge
    const shoulder=widthAt(Math.sign(x),z)-abs(x)
    const cliff=(1-smooth(-.48,2.52,shoulder))*(1.16+1.62*vault+.71*noise(z*.39,x*.35))
    const shell=max(4.27+4.76*vault,ridge)-cliff
    const aboveExcavation=4.54+4.54*vault
    const shoulderFall=smooth(1.3,-.3,shoulder)*(1.3+.82*vault)
    return lerp(lip,max(aboveExcavation-shoulderFall,shell),smooth(1.9,6.71,-z))
  }
  function front(x,y){
    const shoulder=smooth(2.24,4.93,abs(x)),joint=x+y*.34
    const spur=.79*noise(.56*joint,.28*y)+.31*noise(1.4*joint,1.13*y)+.126*noise(2.5*x,2.7*y)
    return .088+shoulder*(1.72-y*.29)+(.3+.7*shoulder)*spur*smooth(3.22,4.75,y+shoulder*5)
  }
  function sample(x,h,z){
    const band=noise(x*.64+h*.27,z*.78-h*.67)
    const moss=smooth(.07,.9,band+.26*noise(h*2,x-z))
    return [x,h,z,(.74+.44*smooth(-1.42,4.96,h))*(.91+.26*band),moss]
  }
  // Use the same two break points at both resolutions. The distant
  // silhouette keeps the opening and shoulders but loses the loose scree.
  for(const [stone,wing,span,depth] of [[near,27,14,152],[far,9,6,36]]){
    function xAt(i){
      if(i<wing)return -10.88+8.64*i/wing
      if(i>wing+span)return 2.24+8.64*(i-wing-span)/wing
      return (i-wing)*4.48/span-2.24
    }
    const width=2*wing+span
    function ridge(i,v){
      const u=xAt(i),z=-65.37*v,x=u*widthAt(Math.sign(u),z)/10.88
      return sample(x,crown(x,z),z+front(x,crown(x,0))*(1-smooth(0,3.4,-z))+
        smooth(62,65,-z)*(.38*noise(.62*x,7)+.13*x/4))
    }
    stone.grid(width,depth,ridge)
    function face(i,v,low){
      const x=xAt(i),y=lerp(low,crown(x,0),v)
      return sample(x,y,front(x,y))
    }
    stone.grid(span,span/2,(i,v)=>face(i+wing,v,3.16))
    for(const offset of [0,wing+span])stone.grid(wing,wing,(i,v)=>face(i+offset,v,-8))
    // Each cliff shares the exact cap samples at the rim. Taper the
    // fractures at the corners so neighbouring faces share the same seam.
    function cliff(i,n,v,edge,a){
      const [x,high,z]=edge,t=i/n,h=lerp(-13,high,v)
      const seam=smooth(0,.075,min(t,1-t))*(1-smooth(.76,1,v))
      const fault=.91*noise((a?z:x)*.42+h*.16,h*.139)+.32*noise(x+z,h*.88)
      const cut=max(a?-.68:-.49,fault-.04+.36*sin(h*.97+z*.39))*seam
      const lip=a&&(a>0?i===0:i===n)?front(x,h):z
      return sample(x+a*cut,h,lip-(a?0:cut))
    }
    for(const a of sides)stone.grid(depth,wing,(i,v)=>
      cliff(i,depth,v,ridge(a<0?0:width,a>0?i/depth:1-i/depth),a))
    stone.grid(width,wing,(i,v)=>cliff(i,width,v,ridge(width-i,1),0))
  }
  for(const a of sides){
    s.solid(a*4.16,-5.27,-7.28,3.77,4.88,14.87,'stone')
    s.solid(a*5.98,-6,-.54,7.42,8.52,1.08,'stone')
    for(let i=0;i<16;i++){
      const z=-2.02-i*4.04,u=widthAt(a,z+2.02),v=widthAt(a,z-2.02)
      s.solid(a*((u+v)/2-.29),-12,z,.51+abs(u-v),14.56,4.06,'stone')
    }
  }
  s.solid(0,-12,-64.97,13.44,15,.72,'stone')
  for(let i=0;i<4;i++)s.solid(0,-12,-8.125-i*16.25,21.76,24,16.25,'stone',{noRoof:false,roofOnly:true,
    roofAt:(x,z)=>abs(x-s.x)>widthAt(Math.sign(x-s.x),z-s.z)?-Infinity:s.y+crown(x-s.x,z-s.z)})

  // Broad sheared ledges above the cut, broken spurs either side, then
  // smaller, rounder erratics at the toe. Avoid a symmetrical rock arch.
  for(const [x,y,z,w,h,d,turn] of [
    [-3.82,4.6,-.42,1.61,2.04,1.53,-.43],[-2.69,5.28,-.53,2.16,1.29,1.28,.13],
    [-.58,4.98,-.64,2.42,1.01,1.46,-.12],[1.77,4.51,-.39,1.56,.98,1.09,.17],
    [3.66,3.48,-.48,1.18,2.28,1.74,.26],[4.87,2.84,-.08,1.8,2.11,1.36,-.34],
    [-5.61,2.92,.54,1.63,2.43,1.82,.39],[-5.25,.31,1.72,1.38,2.29,1.56,-.3],
    [-3.89,.43,1.19,.94,1.74,1.26,.26],[-6.78,.37,1.54,1.68,2.33,1.48,.11],
    [-7.8,-.34,.2,1.89,1.46,2.81,.51],[4.16,-.18,1.76,1.11,1.66,1.39,-.34],
    [5.96,-.19,1.62,1.92,2.02,1.57,.17],[7.68,-.32,-.86,1.67,1.82,2.15,-.29],
    [3.94,-.87,3.44,1.13,1.33,1.57,-.39],[-4.7,-.74,4.17,1.62,1.19,1.49,.28]
  ])rock(x,y,z,w,h,d,rand()*97,turn,.82+rand()*.67,4)
  for(const a of sides){
    for(let i=0;i<15;i++){
      const x=a*(6.47+rand()*2.61),z=-.29-i*1.22
      rock(x,max(-2.51,crown(x,z)-(z< -4 ? .34 : 1.27)),z,1.26+rand()*.72,1.26+rand()*1.24,
        1.46+rand()*.69,rand()*53,rand()*.83-.4,.96,2)
    }
    for(let i=0;i<48;i++){
      const z=1.12+rand()*10,x=a*(2.86+rand()*(z<6?6.91:3.82))
      const w=(.22+rand()**2*1.14)*(1-.56*smooth(5,11,z))
      const r=min(w,(abs(x)-2.46)*.8)
      rock(x,s.ground(x,z)+r*.16,z,r,r*(.53+rand()*.66),r*.91,rand()*71,rand()*tau,.73+rand()*.59,r>.78?2:1)
    }
  }
  // Long, steeply dipping joint faces stand between the surf and the
  // weathered cap. Break the outline with short steps and fallen slabs.
  for(const a of sides){
    for(let z=-6.4;z> -63.6;z-=1.28+rand()*1.46){
      const x=a*(widthAt(a,z)-.54+.43*rand()),t=crown(x,z)
      const w=.88+rand()*.48,h=1.44+max(0,t)*(.38+.23*rand())
      const turn=rand()*.63-.31
      rock(x,h-1.96,z,w,h+.46,1.08+rand()*1.36,rand()*91,turn,.82+rand()*.39,2,true)
      if(rand()<.63)rock(x-a*.41,t-.81,z,w,1.07+rand()*1.54,1.31+rand()*1.27,rand()*91,turn,.91,2,true)
      rock(x+a*.29,-1.21+rand()*.47,z,1.16,.78+rand()*1.53,1.47+rand(),rand()*91,.19,.82,1,true)
    }
  }
  for(let j=0;j<11;j++){
    const x=-6.39+j*1.31
    rock(x,.05+rand()*.94,-65.46,1.71,1.93+rand()*2.26,.83,rand()*88,.31,.86+rand()*.33,2)
  }
  // Scour leaves a collar of smaller, flatter blocks between the larger
  // erratics. Sink the second row beneath the low-water mark.
  for(const a of sides){
    for(let j=0;j<14;j++){
      const x=a*(3.44+rand()*4.91),z=2.38+rand()*1.84,r=.53+rand()*.66
      rock(x,-1.59+rand()*.36,z,r,r*(.53+rand()*.48),r*.93,rand()*89,rand()*tau,.64+rand()*.68)
    }
    for(let j=0;j<17;j++){
      const x=a*(7.4+rand()*1.86),z=1.36-j*1.21
      rock(x,-2.09+rand()*.69,z,1.22+rand()*.52,1.12+rand()*.94,1.411,rand()*29,rand()*.66,.85)
    }
  }
  const lod=new T.LOD()
  lod.name='Drift mine bluff'
  const bluff=near.finish(null,mat,'Lichen granite headland')
  const distant=far.finish(null,mat,'Distant granite headland')
  distant.visible=false
  lod.addLevel(bluff,0).addLevel(distant,102,.09)
  s.area.add(lod)
  return bluff
}

// A shallow crown of crushed stone, darker along both drainage margins.
// The sleeper tops, not a second platform, emerge from the fines.
function ballast(s,maps,chips){
  const g=new T.PlaneGeometry(4.58,14.67,24,68).rotateX(-PI/2).translate(0,0,-6.91)
  const {position:p,uv}=g.attributes,rgb=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),grain=noise(x*6,z*5)
    const edge=smooth(1.29,2.2,abs(x)),shade=(1-.66*edge)*(.88+.22*grain)
    p.setY(i,-.009+grain*.012-edge*.017)
    uv.setXY(i,x*.68,z*.68)
    rgb.push(shade*.29,shade*.47,shade*.64)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.computeVertexNormals()
  const mat=new T.MeshStandardMaterial({map:maps?.trail??null,normalMap:maps?.trailN??null,
    color:maps?.trail?0xffffff:0x655344,vertexColors:true,roughness:.69})
  addMesh(s.area,g,driftLight(mat,maps),'Damp slate track bed',false)
  const rand=rng(8941)
  for(let i=0;i<275;i++){
    const a=rand()<.5?-1:1,z=.39-rand()*14
    const x=a*(i%3===0?1.77+rand()*.31:rand()*.97)
    const r=.013+rand()**3*.051
    chips.rock(x,-.009,z,r,r*.62,r*.81,i,rand()*tau,.25+rand()*.44,0)
  }
}

// Root the valley's own bent grass blades on upturned ledges. Take the
// final displaced vertices so the clumps follow the fractures exactly.
function shoreGrass(bluff){
  const {position:p,normal:n}=bluff.geometry.attributes
  const {blades}=floorGeometry(),rand=rng(2183)
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const grass=new T.InstancedMesh(blades,mat,68)
  const transform=new T.Matrix4(),tone=new T.Color()
  let count=0
  for(let j=0;j<1600&&count<68;j++){
    const i=floor(rand()*p.count),x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    if(n.getY(i)<.68||y<-.39||abs(x)>10.5||z< -64||abs(x)<2.92&&y<4.2)continue
    const size=.57+.77*rand()
    transform.makeRotationY(rand()*tau)
    transform.scale(new T.Vector3(size,size*(.59+.48*rand()),size))
    transform.setPosition(x,y-.038,z)
    grass.setMatrixAt(count,transform)
    grass.setColorAt(count++,tone.setRGB(.69+rand()*.36,.67+rand()*.37,.56))
  }
  grass.name='Salt grass in granite seams'
  grass.userData.shotSurface=false
  grass.count=count
  grass.computeBoundingSphere()
  grass.receiveShadow=true
  grass.matrixAutoUpdate=false
  bluff.add(grass)
  return grass
}

function driftwood(s){
  let seed=74
  for(const [x,z,u,v] of [[-5.78,6.98,-3.6,8.14],[3.19,9.35,5.43,8.83],[-3.42,10.44,-5.3,10.78]]){
    log(s.detail,[x,s.ground(x,z)+.038,z],[u,s.ground(u,v)+.046,v],.104,seed++,true)
  }
}

// Parallel to the rails. Keep the same interpolation for feet, curb
// timbers, planking, fasteners and running surfaces on the beach grade.
function trestle(s,sides){
  const {shell:k,detail:f,dirt}=s,rand=rng(1464),drop=s.ground(0,beach)+.083
  const at=z=>drop*clamp((z-landing)/(beach-landing))
  s.pad(0,0,-5.41,5.03,17.57)
  s.pad(0,max(0,drop),(landing+beach)/2,4.714,beach-landing,false,(x,z)=>s.y+at(s.depth(x,z)))
  function timber(x,a,b,w,y,h,color,chart=m.pine){
    const p=(u,z,v)=>[x+u*w*.5,at(z)+y+v*h,z]
    k.panel(p(-1,b,0),p(1,b,0),p(1,b,1),p(-1,b,1),chart,color,.51,.88)
    k.panel(p(1,a,0),p(-1,a,0),p(-1,a,1),p(1,a,1),chart,color,.51,.88)
    k.panel(p(-1,a,0),p(1,a,0),p(1,b,0),p(-1,b,0),chart,color,.34,.34)
    k.panel(p(-1,b,1),p(1,b,1),p(1,a,1),p(-1,a,1),chart,color)
    for(const t of sides)k.panel(p(t,t>0?b:a,0),p(t,t>0?a:b,0),p(t,t>0?a:b,1),p(t,t>0?b:a,1),chart,color,.53,.92)
  }
  const stops=[.42,landing,5.96,8.62,beach]
  for(let i=1;i<stops.length;i++){
    const a=stops[i-1],b=stops[i],w=i===1?2.515:2.357
    for(const t of sides){
      timber(t*(w-.174),a,b,.249,-.444,.328,0x605041)
      timber(t*.55,a,b,.222,-.403,.29,0x514338)
      timber(t*(w-.096),a+.008,b-.008,.176,0,.168,i%2?0x85735e:0x988a72)
    }
    const n=Math.round((b-a)/.24)
    for(let j=0;j<n;j++){
      const z=lerp(a,b,j/n),end=lerp(a,b,(j+1)/n)-.007
      const l=-w-rand()*.047,r=w+rand()*.039,strip=floor(rand()*8)
      const tint=[0xa99c88,0x918a7b,0xb5ab98,0x8a8271,0xa6927a][floor(rand()*5)]
      const lift=rand()*.009-.004,reverse=rand()<.5
      // The atlas photograph spans eight courses. Map one course onto
      // each solid board and let its end grain project past the stringer.
      k.grid(8,1,m.deck,tint,(u,v)=>{
        const x=lerp(l,r,u),d=lerp(end,z,v)
        const wear=.96-.38*smooth(1.76,2.44,abs(x))-.27*smooth(1.13,.52,abs(x))
        return [x,at(d)+lift,d,wear*(.84+rand()*.26),reverse?1-u:u,(strip+.024+v*.952)/8]
      })
      for(const t of sides){
        const x=t<0?l:r,u=t<0?z:end,v=t<0?end:z
        k.panel([x,at(u)-.123,u],[x,at(v)-.123,v],[x,at(v)+lift,v],[x,at(u)+lift,u],m.rings,0x76624b,.48,.81)
        const b=t<0?z:end
        const near=t<0?r:l,far=t<0?l:r
        k.panel([near,at(b)-.123,b],[far,at(b)-.123,b],[far,at(b)+lift,b],[near,at(b)+lift,b],m.pine,0x5c4d3e,.39,.61)
        const px=t*(w-.314),pz=(z+end)/2
        f.pipe([px,at(pz)-.003,pz],[px,at(pz)+lift+.009,pz],.021,iron,6)
      }
    }
    k.panel([-w,at(a)-.122,a],[w,at(a)-.122,a],[w,at(b)-.122,b],[-w,at(b)-.122,b],m.deck,0x4b4236)
    for(const t of sides){
      const x=t*(w-.096)
      for(const z of [a+.177,b-.177]){
        f.box(x,at(z)+.164,z,.167,.016,.136,iron,m.rust)
        f.pipe([x,at(z)+.173,z],[x,at(z)+.215,z],.038,steel,6,.031,m.rust)
      }
      const center=t*(1.38+.28*sin(i+t)),r=.45+.19*sin(i*7+t*3)
      dirt.panel([center-r,at(b)+.009,b],[center+r,at(b)+.009,b],
        [center+r,at(a)+.009,a],[center-r,at(a)+.009,a],67,0x93754d)
    }
  }

  // Carry the beach sill and piles below low water, including where
  // distant terrain tiles span the narrow lip of the bank.
  for(let j=0;j<7;j++)k.box(0,drop-.365-j*.246,beach-.194,4.71,.241,.32,j<2?tie:0x4c483d,m.pine)
  for(const [i,z] of [.69,landing,5.96,8.62,10.87].entries()){
    const h=at(z)
    k.box(0,h-.68,z,5.37,.266,.29,0x635342,m.pine)
    for(const t of sides){
      const x=t*2.513,base=min(-s.y-.74,s.ground(x,z)-.46),top=h+.42+rand()*.26
      const wet=min(top-.24,.61-s.y+.1*rand())
      k.pipe([x,base,z],[x,top,z],.226,0x705d4b,11,.184,m.bark)
      if(base<wet)k.pipe([x,base,z],[x,wet,z],.238,0x41493c,11,.223,m.bark)
      k.pipe([x,top-.163,z],[x,top-.067,z],.197,iron,11,.196,m.rust)
      k.pipe([x,top,z],[x,top+.027,z],.186,0x9d8970,11,.181,m.rings)
      s.solid(x,base,z,.363,top-base,.363)
      if(i<3){
        k.pipe([x,h-.51,z+t*.12],[-x,h-1.89,z+t*.12],.117,0x55493c,5,.111,m.bark)
        for(const v of sides){
          const u=x+t*v*.105,end=stops[i+1]
          k.pipe([u,h-(v<0?.51:1.75),z],[u,at(end)-(v<0?1.58:.51),end],.096,0x645542,5,.094,m.pine)
        }
        f.nearby(()=>{
          for(let j=0;j<27;j++){
            const a=rand()*tau,y=-s.y+.04+rand()**2*.47,r=.017+rand()*.038
            const p=d=>[x+d*cos(a),y+d*.1,z+d*sin(a)]
            f.pipe(p(.206),p(.231+r*.73),r,j%3?0x988e78:0x6b7056,5,r*.47,m.bark)
          }
        })
      }
      f.pipe([x+t*.163,h-.51,z],[x+t*.241,h-.51,z],.064,steel,6,.06,m.rust)
      if(i>0&&i<4){
        const v=stops[i+1],end=at(v)+.318
        const cable=u=>[x,lerp(h+.318,end,u)-.57*u*(1-u),lerp(z,v,u)]
        for(let j=0;j<8;j++)f.pipe(cable(j/8),cable((j+1)/8),.016,0x54493f,5)
        for(let j=0;j<3;j++)f.pipe([x,h+.27+j*.035,z],[x,h+.302+j*.035,z],.213,0x79674e,11)
      }
    }
  }
  return {at,timber}
}

// An octagonal adze cut. The grain follows the axis even on the knees,
// with a separate end-grain chart on both exposed cross cuts.
function hewn(k,a,b,w,d,c,cut=.105){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=hypot(dx,dy)
  const u=dx/length,v=dy/length,r=.5-cut
  const rim=[[-r,-.5],[r,-.5],[.5,-r],[.5,r],[r,.5],[-r,.5],[-.5,r],[-.5,-r]]
  const at=([x,z],t)=>[a[0]+t*dx+x*w*v,a[1]+t*dy-x*w*u,a[2]+z*d]
  for(let j=0;j<8;j++){
    const e=rim[j],f=rim[(j+1)%8]
    const lo=(abs(dy)>.17?.39:.81)+.11*sin(j+a[0])
    k.grid(3,1,m.pine,c,(t,i)=>[...at(i?f:e,t),lerp(lo,1,smooth(0,.7,t))*(j%2?.84:.96),
      .012+.974*t,.29+.26*sin(j+a[1]*7+a[0]*.5+a[2]*3)+(j%2?.057:.34)*i])
  }
  for(const t of [0,1])k.face(rim.map(p=>[...at(p,t),p[0]+.5,p[1]+.5,.81]),m.rings,c,!!t)
}

function bolt(k,x,y,z,r=.035){
  k.nearby(()=>{
    k.pipe([x,y,z-.009],[x,y,z+.014],r*1.63,iron,9,r*1.63,m.rust)
    k.pipe([x,y,z+.012],[x,y,z+.051],r,steel,6,r,m.rust)
    k.face(Array.from({length:6},(_,i)=>[x+r*sin(i*PI/3),y-r*cos(i*PI/3),z+.051]),m.rust,0xaca58d)
  })
}

function tunnel(s,sides){
  const {shell:k,detail:f,dirt}=s,rand=rng(2208),lining=0x2d2a22
  // Full backing independent of the relief, with lapped edges below
  // ballast, above the wall plates and behind the blind end.
  k.box(0,-.37,-6.97,4.86,.317,14.83,0x46423c,1)
  k.box(0,3.013,-7.09,5.21,.42,14.62,lining,1)
  k.box(0,-.31,-14.14,5.19,3.73,.51,lining,1)
  s.solid(0,3.013,-7.202,4.72,.379,14.472,'stone',{noRoof:false,roofOnly:true})
  s.solid(0,-.27,-14.14,4.94,3.58,.51,'stone')
  for(let i=0;i<14;i++){
    k.box(0,i*.223-.053,-13.85,4.48,.214,.112,i%2?0x675544:0x5a4a3d,m.pine)
    k.box(0,2.981,-.448-i*1.004,4.49,.091,.982,0x483a2e,m.pine)
  }
  for(const a of sides){
    const spans=a<0?[[.2,-14.2]]:[[.2,-7.35],[-10.25,-14.2]]
    for(const [end,start] of spans){
      const back=start===-14.2?-14.42:start,front=end===.2?.374:end
      k.box(2.47*a,-.328,(front+back)/2,.548,3.76,front-back,lining,1)
      s.solid(2.157*a,-.33,(start+end)/2,.531,3.65,end-start)
      k.box(a*2.033,-.017,(front+back)/2,.183,.225,front-back,tie,m.pine)
    }
    if(a>0)k.box(2.47,2.65,-8.8,.548,.78,2.9,lining,1)
    for(let j=0;j<14;j++){
      const y=j*.224-.055
      let end=.374
      while(end> -13.84){
        const z=max(-13.87,end-2.68-rand()*2.93)
        const hue=[0x705d48,0x887259,0x685442,0x806851][floor(rand()*4)]
        const x=a*(2.149+rand()*.023),h=.205+rand()*.014
        for(const [lo,hi] of a<0||y>2.65?[[z,end]]:[[z,min(end,-10.25)],[max(z,-7.35),end]]){
          if(hi-lo>.015)k.box(x,y,(lo+hi)/2,.148,h,hi-lo-.011,hue,m.pine)
        }
        end=z
      }
    }
    for(let j=0;j<8;j++){
      const v=-j*1.705
      const h=.5+.92*rand()
      if(a>0&&v< -5.8&&v> -10.25)continue
      dirt.panel([a*2.064,.02,v],[a*2.064,.02,v-1.55],[a*2.064,h,v-1.55],[a*2.064,h,v],j%3?74:67,0x735f49)
      dirt.flat(a*1.83,.012,v-.67,.68,1.65,67,0x6d6853)
    }
  }
  for(let j=0;j<=8;j++){
    const z=j===0?.295:-1.68*j,depth=j?.31:.55,width=j?.295:.433,top=j?2.721:2.78
    const color=j?[0x926e4f,0x826649,0x866d57][j%3]:0x987755
    hewn(k,[-2.31,top+.161,z],[2.31,top+.161,z],.338,depth,color)
    for(const a of sides){
      if(a>0&&(j===5||j===6))continue
      const x=a*(j?1.914:1.979),face=z+depth/2
      hewn(k,[x,-.092,z],[x,top+.024,z],width,depth,color)
      hewn(k,[x-.05*a,1.94,z],[x-a*.911,top+.007,z],j?.213:.302,depth*.83,oak,.145)
      k.box(x,1.864,z,width+.039,.122,depth+.022,iron,m.rust)
      k.box(x,.018,z,width+.033,.195,depth+.021,0x55483c,m.rust)
      const plate=[[1.84,2.469],[2.062,2.469],[2.062,2.993],[1.463,2.993],[1.463,2.77]]
      f.face(plate.map(([u,h])=>[u*a,h,face+.008,(u-1.46)*1.62,(h-2.46)*1.8]),m.rust,0x6a6051,a<0)
      for(const [u,h] of [[1.94,2.56],[1.94,2.87],[1.58,2.87],[1.907,1.93]])bolt(f,a*u,h,face+.016,j?.026:.039)
      if(!j||j%3===1){
        dirt.wall(x,.02,face+.013,width*.83,.74+rand()*.65,74,0x78664a)
        const u=x+.071*sin(a+j),v=face+.015,low=.87+rand()*.54
        dirt.panel([u-.071,1.872,v],[u+.057,1.872,v],[u+.084,low,v],[u-.037,low,v],74,0x98542b)
      }
      if(j%2===0){
        f.pipe([a*1.55,2.63,z-.24],[a*1.55,2.63,z+.251],.025,steel,7)
        f.pipe([a*1.55,2.63,z+.184],[a*1.55,2.63,z+.207],.067,iron,9)
      }
    }
  }
  dirt.wall(-1.07,.18,-13.785,1.85,1.81,67)
  dirt.wall(.66,.02,-13.78,2.26,2.14,74)
}

function collar(s,rock,sides){
  const {shell:k,detail:f,dirt}=s,rand=rng(853)
  for(const a of sides){
    const x=a*2.91
    k.box(x,-2.75,.18,1.33,4.73,1.11,0x423c31,1)
    s.solid(x,-2.75,.39,1.42,4.91,1.55)
    for(let j=0;j<9;j++){
      const h=j*.239,c=j%3?0x826951:0x6a5742
      if(j%2){
        for(const t of sides){
          const u=x+t*.476,v=1.15+rand()*.111
          k.box(u,h,.526,.244,.237,(v-.526)*2,c,m.pine)
          f.wall(u,h+.005,v+.002,.241,.222,m.rings,j%3?0x82735e:0x6f624e)
          bolt(f,u,h+.119,v+.008,.025)
        }
        k.box(x,h,.88,.72,.234,.282,0x483f32,m.bark)
        for(let b=-1;b<=1;b++){
          const u=x+.225*b
          rock(u,h+.11,1.037,.168+rand()*.064,.183,.12,rand()*120,rand()*.53,.82,0)
        }
      }else{
        k.box(x,h,1.02,1.55+rand()*.14,.231,.292,c,m.pine)
        dirt.wall(x,h,1.17,1.48,.231,j%4?74:67,0xaa916a)
      }
    }
    k.box(x,2.14,.67,1.64,.184,1.29,0x75644e,m.pine)
    k.box(x,2.305,.86,1.735,.081,1.06,0x584a36,m.pine)
    const u=a*2.351
    hewn(k,[u,-.12,.13],[u,3.456,.13],.326,.61,tie)
    k.place(u,.419,-1)
    hewn(k,[0,2.36,0],[.966,3.592,0],.184,.177,oak)
    k.place(0,0)
    f.box(u,2.305,.46,.256,.311,.039,iron,m.rust)
    for(const h of [.31,2.299,2.589,3.251])bolt(f,u,h,.451)
    dirt.wall(u,.52,.442,.291,1.79,74)
    for(const x of [a*2.433,a*3.39]){
      f.pipe([x,2.367,1],[x,2.531,1],.024,steel,8)
      f.pipe([x,2.396,1],[x,2.456,1],.054,iron,6)
      f.box(x,2.384,1,.152,.016,.149,steel,m.rust)
      f.nearby(()=>{
        for(let i=0;i<6;i++)f.pipe([x,2.466+i*.01,1],[x,2.472+i*.01,1],.028,iron,7)
      })
    }
    const strap=a*2.602
    f.box(strap,.036,1.178,.075,2.266,.022,0x73533a,m.rust)
    for(let j=0;j<5;j++)bolt(f,strap,.115+.478*j,1.199,.024)
  }
  k.box(0,3.062,.217,5.14,.478,.661,0x795f47,m.pine)
  k.box(0,3.526,.165,5.025,.298,.413,0x554638,m.pine)
  s.sign(4,0,3.093,.591,3.914,.394)
  // Corrugations run down the pitch. Crimp the rusty lip and lap the
  // end bays over the cheeks of the excavation.
  for(let j=0;j<7;j++){
    const z=1.483+rand()*.068,tint=[0xb68460,0x8f775f,0x927360,0xa17759][j%4]
    function sheet(u,v){
      const x=(j+u-3.5)*.796,y=4.06-.412*v+.028*cos(12*PI*u)+.024*sin(x*2.93)*v
      return [x,y,lerp(-.46,z,v),1-.34*v]
    }
    k.grid(36,1,m.rust,tint,sheet,true)
    k.grid(36,1,m.rust,0x635042,sheet)
    k.grid(36,1,m.rust,rust,(u,v)=>{
      const [x,y,w]=sheet(u,1)
      return [x,y-.067+.067*v,w+.011*v]
    })
    f.pipe(sheet(0,0),sheet(0,1),.021,0x81523a,6)
  }
  for(const z of [.63,1.36])k.box(0,3.58+(1.36-z)*.212,z,5.42,.117,.113,tie,m.pine)
  for(const x of [-2.36,-1.17,0,1.17,2.36])f.pipe([x,3.588,1.459],[x,3.943,-.28],.069,tie,5,.069,m.pine)
  dirt.wall(-1.48,2.813,.58,.766,.255,67)
  dirt.wall(.49,2.81,.58,1.03,.253,74,0x754e2c)
  // A sealed knife switch feeds the pair of porcelain lines. Bend the
  // conduit back under the knee instead of running it through the door.
  f.box(1.998,1.141,.62,.273,.408,.151,0x56584b,m.rust)
  f.box(1.998,1.174,.704,.253,.361,.025,0x75816c,m.rust)
  f.box(1.998,1.407,.721,.141,.065,.014,0xd1b67b,m.rust)
  f.pipe([1.956,1.27,.738],[2.047,1.27,.738],.034,iron,7)
  f.pipe([2,1.27,.742],[2,1.39,.806],.023,0x8f3822,7)
  const conduit=[[2,1.548,.639],[2,1.806,.639],[2.072,1.852,.639],
    [2.072,1.852,-.315],[1.655,1.852,-.315],[1.655,2.045,-.315]]
  for(let i=1;i<conduit.length;i++)f.pipe(conduit[i-1],conduit[i],.021,0x857f71,7)
  for(const h of [1.195,1.503])bolt(f,1.905,h,.722,.013)
  dirt.wall(1.977,.614,.589,.183,.522,74,0xa56131)
}

function services(s,sides,maps){
  const {shell:k,detail:f}=s,glass=masonry()
  // Riveted duct, suspended just below the caps. A recessed screen
  // keeps the eye from reading a solid metal disc at the intake.
  const x=-.794,y=2.415
  k.pipe([x,y,.687],[x,y,-13.92],.179,0xa08467,16,.179,m.rust)
  f.grid(16,1,m.rust,0x917359,(u,v)=>{
    const r=.16+.042*v
    return [x+r*cos(tau*u),y+r*sin(tau*u),.713]
  },true)
  f.grid(16,1,30,0x25251e,(u,v)=>[x+.16*cos(tau*u),y+.16*sin(tau*u),.713-.22*v])
  f.face(Array.from({length:16},(_,i)=>[x+.171*cos(i*PI/8),y+.171*sin(i*PI/8),.503]),30,0x1e1b17)
  for(let i=-3;i<=3;i++){
    const u=i*.042,r=Math.sqrt(.16**2-u*u)
    f.pipe([x+u,y-r,.637],[x+u,y+r,.637],.008,steel,5)
  }
  for(let i=0;i<9;i++){
    const z=.675-i*1.68
    const mount=i?-i*1.68:.295
    f.pipe([x,y,z+.037],[x,y,z-.037],.202,0x775a43,16,.202,m.rust)
    for(const a of sides)f.box(x+a*.177,2.225,mount,.026,.624,.056,iron,m.rust)
    f.box(x,2.225,mount,.37,.033,.06,iron,m.rust)
    for(let j=0;j<8;j++){
      const b=j*PI/4,u=x+cos(b)*.18,h=y+sin(b)*.18
      f.pipe([u,h,z+.03],[u,h,z+.057],.014,steel,5)
    }
    const u=1.703,d=-1.68*i-.315,height=j=>j>=4&&j<=6?2.67:2.067
    f.pipe([u+.409,height(i),d],[u-.132,height(i),d],.021,iron,6)
    for(const r of [0,.077])f.pipe([u-.02-r,height(i),d],[u-.058-r,height(i),d],.061,0xcac0a1,8)
    if(i===8)continue
    for(const r of [0,.086]){
      const wire=t=>[u-.065-r,lerp(height(i),height(i+1),t)-.19*t*(1-t),d-1.68*t]
      for(let j=0;j<4;j++)f.pipe(wire(j*.25),wire((j+1)*.25),.014,tar,5)
    }
  }
  for(const [x,y,z] of lamps){
    const a=Math.sign(x)
    if(x>3)f.pipe([x,3,z],[x,y+.324,z],.031,iron,7)
    else f.pipe([a*2.112,y+.324,z],[x,y+.324,z],.031,iron,7)
    if(z>0)f.pipe([a*2.046,y+.324,z],[a*2.046,y+.324,.44],.032,iron)
    const p=h=>[x,y+h,z]
    f.pipe(p(.207),p(.331),.026,iron)
    f.pipe(p(.133),p(.245),.163,0xa7743e,12,.056,m.rust)
    f.pipe(p(.119),p(.142),.181,iron,12)
    f.pipe(p(-.179),p(-.133),.075,0x956b3d,10,.106,m.rust)
    glass.grid(12,7,30,new T.Color(6.6,2.48,.514),(u,v)=>{
      const r=.082*sin((.024+.952*v)*PI)**.36
      return [x+r*cos(tau*u),y-.154+.292*v,z+r*sin(tau*u),.62+.38*sin(v*PI)]
    },true)
    for(let j=0;j<7;j++){
      const u=x+.102*cos(j*tau/7),v=z+.102*sin(j*tau/7)
      f.pipe([u,y-.139,v],[u,y+.131,v],.009,iron,4)
    }
    for(const h of [-.113,.009,.109])f.pipe(p(h),p(h+.013),.107,0x8b6a43,12)
  }
  const lens=new T.MeshBasicMaterial({vertexColors:true})
  lens.onBeforeCompile=shader=>{
    shader.uniforms.driftClock=maps?.air?.skyClock??{value:0}
    shader.vertexShader=flicker+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      if(position.x>3.)vColor.rgb*=warningLamp();
    `)
  }
  const mesh=glass.finish(s.area,lens,'Caged drift lamps',false)
  mesh.userData.shotSurface=false
  return mesh
}

function rails(s,sides,{at,timber}){
  const {shell:k,detail:f,dirt}=s,rand=rng(808)
  for(let j=0;j<36;j++){
    const v=8.1-j*.61,h=at(v),w=1.51+rand()*.18
    const c=[0x72563e,0x574937,0x6e5a46,0x81674d][j%4]
    k.box(rand()*.065-.033,h-.029,v,w,.094,.188+rand()*.031,c,m.pine)
    for(const a of sides){
      const x=a*gauge
      f.nearby(()=>{
        f.box(x,h+.064,v,.222,.017,.171,0x694938,m.rust)
        for(const t of sides){
          const u=x+t*.081,z=v+a*t*.039
          f.box(u,h+.08,z,.022,.039,.029,iron,m.rust)
          f.box(u-t*.008,h+.11,z,.046,.015,.033,0x8e7460,m.rust)
        }
      })
    }
    if(j%4===1)dirt.flat(.23,h+.067,v,1.16,.181,67)
  }
  for(const a of sides){
    const x=gauge*a
    for(const [u,v] of [[-13.611,-8.83],[-8.823,-2.79],[-2.783,landing],[landing+.006,8.245]]){
      timber(x,u,v,.129,.079,.023,0x704533,m.rust)
      timber(x,u,v,.033,.101,.072,rust,m.rust)
      timber(x,u,v,.073,.169,.034,0x76665a,m.rust)
      k.panel([x-.022,at(v)+.204,v],[x+.022,at(v)+.204,v],[x+.022,at(u)+.204,u],[x-.022,at(u)+.204,u],m.rust,0xacaaa1)
      if(u< -13)continue
      for(const t of sides){
        const e=x+t*.03
        f.box(e,at(u)+.105,u,.027,.06,.45,0x795039,m.rust)
        for(const j of [-.178,-.068,.068,.178])f.pipe([e,.136+at(u),u+j],[e+.033*t,.136+at(u),u+j],.021,steel,6)
      }
    }
    for(const z of [-13.18,7.953]){
      const h=at(z),d=Math.sign(z)
      k.box(x,h+.199,z,.174,.106,.391,oak,m.pine)
      f.pipe([x,h+.22,z-d*.334],[x,h+.32,z-d*.115],.061,iron,5,.061,m.rust)
    }
  }
  for(const z of [-13.237,8.011]){
    k.box(0,at(z)+.299,z,1.389,.147,.177,0x7e6042,m.pine)
    for(const a of sides){
      f.box(a*gauge,at(z)+.301,z,.133,.157,.197,iron,m.rust)
      bolt(f,a*gauge,at(z)+.379,z+.101)
    }
  }
}

function carBody(f,dirt,sides){
  // The tread bears at .204. The wider inboard lip sits below the rail
  // head. Each wheel has a hollow rim, six spokes and an outboard journal.
  for(const a of sides){
    const z=cartZ+a*.525
    f.pipe([-.59,.373,z],[.59,.373,z],.044,iron,10)
    f.box(0,.49,z,1.197,.109,.152,0x56483b,m.rust)
    for(const t of sides){
      const x=t*gauge
      function rim(inner,outer,start,end,c){
        const edges=[[inner,start],[outer,start],[outer,end],[inner,end]]
        for(let i=0;i<4;i++)f.grid(16,1,m.rust,c,(u,v)=>{
          const [r,d]=edges[(i+v)%4]
          return [x+t*d,.373+r*cos(tau*u),z+r*sin(tau*u)]
        },t<0)
      }
      rim(.123,.169,-.041,.047,0x665b4c)
      rim(.129,.193,-.059,-.041,iron)
      f.pipe([x-t*.061,.373,z],[x+t*.094,.373,z],.063,steel,9,.061,m.rust)
      for(let j=0;j<6;j++){
        const b=j*PI/3
        f.pipe([x,.373,z],[x,.373+.144*cos(b),z+.144*sin(b)],.021,iron,5)
      }
      f.box(t*.554,.321,z,.108,.188,.129,0x735338,m.rust)
      f.pipe([t*.59,.383,z],[t*.641,.383,z],.043,iron,6)
      f.face(Array.from({length:6},(_,i)=>[t*.641,.383+.043*cos(i*PI/3),z+.043*sin(i*PI/3)]),m.rust,steel,t<0)
    }
  }
  for(const a of sides){
    f.box(a*.302,.456,cartZ,.119,.141,1.758,iron,m.rust)
    f.box(0,.471,cartZ+a*.853,1.053,.128,.093,0x71513f,m.rust)
    f.pipe([0,.533,cartZ+a*.86],[0,.533,cartZ+a*1.035],.06,iron,7)
    f.pipe([0,.533,cartZ+a*1.008],[0,.533,cartZ+a*1.072],.127,0x625042,10,.127,m.rust)
  }
  // Tapered welded tub with rolled lips, lapped corner angles and rivets.
  const at=(u,v,h)=>[u*(.264+.371*h),.608+.737*h,cartZ+v*(.678+.155*h)]
  for(const a of sides){
    for(const end of [true,false]){
      const p=(u,h)=>end?at(a*u,a,h):at(a,-a*u,h)
      const [b,c,d,e]=[p(-1,0),p(1,0),p(1,1),p(-1,1)]
      f.panel(b,c,d,e,m.rust,0xc17c4b,.5,1)
      f.panel(e,d,c,b,m.rust,0x573927)
      dirt?.panel(b,c,d,e,74,0x954823)
      f.pipe(b,c,.044,iron,5,.042,m.rust)
      f.pipe(e,d,.045,0x905c36,7,.045,m.rust)
      f.pipe(c,d,.035,0x75452b,5,.037,m.rust)
      f.box(d[0],d[1]-.046,d[2],.088,.088,.088,0x694933,m.rust)
      for(const h of [.096,.91]){
        f.pipe(p(-1,h),p(1,h),.025,0x784731,5,.024,m.rust)
        f.nearby(()=>{
          for(let j=-4;j<=4;j++){
            const [x,y,z]=p(j*.225,h)
            const head=(u,v)=>{
              const r=.024-v*.011,b=tau*u,k=.018+.023*v
              return end?[x+r*cos(b),y+r*sin(b)-.009,z+a*k]:[x+a*k,y+r*cos(b)-.009,z+r*sin(b)]
            }
            f.grid(6,1,m.rust,steel,head,a<0)
            f.face(Array.from({length:6},(_,i)=>head(i/6,1)),m.rust,0xb0997e,a<0)
          }
        })
      }
    }
    f.pipe([0,.753,cartZ+a*.677],[0,.753,cartZ+a*.895],.091,iron,9,.085,m.rust)
    f.box(0,.534,cartZ+a*.832,.152,.261,.077,0x65523f,m.rust)
    for(const t of sides)f.pipe([0,.746,cartZ+a*.832],[t*.281,.533,cartZ+a*.832],.029,iron,5)
  }
  const z=cartZ+.921
  f.pipe([0,.76,z],[.39,.915,z],.026,steel,6)
  f.pipe([.39,.915,z],[.51,1.146,z],.034,0x663923,7)
  bolt(f,0,.756,z,.048)
}

function oreCar(s,ore,sides){
  const {detail:f,dirt}=s,rand=rng(7028)
  carBody(f,dirt,sides)
  f.flat(0,1.27,cartZ,1.143,1.618,1,0x352f27)
  for(let j=0;j<62;j++){
    const x=rand()*.895-.447,v=rand()*1.23-.615,r=.091+rand()*.108
    ore.rock(x,1.448-.128*hypot(x*2,v*1.5),cartZ+v,r,r*.68,r*.81,j,rand()*tau,.19+rand()*.57,0)
  }
  s.solid(0,0,cartZ,1.33,1.53,1.82,'metal')
}

function stores(s,sides){
  const {detail:f}=s
  for(let i=0;i<3;i++)for(const a of sides){
    f.box(-1.873+a*.135,.017+i*.147,2.193+.068*sin(i*7+a),.243,.142,1.71+i*.057,i===1?tie:oak,m.pine)
  }
  for(const z of [1.669,2.68])f.box(-1.873,.454,z,.527,.016,.06,iron,m.rust)
  s.solid(-1.873,0,2.19,.52,.46,1.96)
  // A spare wire-rope drum chocked against the other guard timber.
  const x=1.877,y=.462,z=2.269
  for(const a of sides){
    const t=z+a*.253
    f.pipe([x,y,t-a*.037],[x,y,t+a*.037],.454,oak,20,.454,m.rings)
    f.face(Array.from({length:20},(_,i)=>[x+.454*cos(tau*i/20),y+.454*sin(tau*i/20),t-a*.037]),m.pine,tie,a>0)
    f.pipe([x,y,t+a*.037],[x,y,t+a*.072],.172,iron,12,.172,m.rust)
    f.pipe([x,y,t+a*.071],[x,y,t+a*.09],.076,tar,10,.076,m.rust)
    f.box(x+a*.366,0,z,.103,.107,.781,tie,m.pine)
    if(a>0)for(let j=0;j<6;j++)bolt(f,x+.125*cos(PI*j/3),y+.125*sin(PI*j/3),t+.076,.014)
  }
  for(let i=-8;i<=8;i++){
    const v=z+i*.026
    f.pipe([x,y,v-.013],[x,y,v+.013],.334,i%2?0x6c5a47:0x4a453e,16,.332,m.rust)
  }
  s.solid(x,0,z,.872,.92,.622,'metal')
}

function contacts(s,sides){
  s.shadow(0,0,cartZ,1.26,1.68,.46,.76)
  s.shadow(-1.4,0,-2.6,.55,.42,.29,.66)
  s.shadow(1.4,0,-6.2,.59,.31,.19,.59)
  s.shadow(-1.3,0,-11.4,.92,.64,.28,.71)
  s.shadow(-1.87,0,2.19,.52,1.94,.24,.72)
  s.shadow(1.88,0,2.27,.8,.68,.23,.69)
  for(const a of sides){
    s.shadow(1.97*a,0,-6.92,.17,13.73,.4,.78)
    s.shadow(2.04*a,0,.192,.39,.43,.32,.76)
  }
}

export function buildDriftMine(world,p,{lot,ramp,hide,group,sides}){
  const y=max(1.4,world.land.height(p.x,p.z)+.12)
  const settlements={...world.settlements,mat:driftLight(world.settlements.mat.clone(),world.maps)}
  if(settlements.scar){
    settlements.scar=settlements.scar.clone()
    settlements.scar.opacity=.57
  }
  const s=lot({...world,settlements},'driftMine',p,y)
  const mat=granite(world.maps),chips=stoneBatch()
  const bluff=headland(s,mat,sides)
  s.detail.nearby(()=>driftwood(s))
  ballast(s,world.maps,chips)
  const deck=trestle(s,sides)
  tunnel(s,sides)
  collar(s,chips.rock,sides)
  rails(s,sides,deck)
  stores(s,sides)
  oreCar(s,chips,sides)
  hide(world.scene,services(s,sides,world.maps))
  const ore=buildDeepMine(world,s,{ramp,hide,hewn,bolt,stoneBatch,driftLight,carBody,cartZ,mat:settlements.mat})
  contacts(s,sides)
  s.finish('wood')
  // Share the fittings' distance and reflection culling for loose ballast.
  const {trim,contact}=world.lots.at(-1)
  chips.finish(trim,ore,'Track ballast and galena',false)
  hide(world.scene,shoreGrass(bluff))
  // The shared contact batch supplies only position and RGBA.
  const g=contact.geometry
  g.computeVertexNormals()
  const p0=g.attributes.position,uv=[]
  for(let i=0;i<p0.count;i++)uv.push(p0.getX(i),p0.getZ(i))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
}
