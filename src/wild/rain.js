import * as T from 'three'
import {rng,span,side} from './land.js'
import {districts,settlementRoadOffset} from './urban-roads.js'
import {swellGLSL,surfGLSL} from './waves.js'
import {jumpPlaces} from './seats.js'
import {snowCover} from './winter.js'

// Half-metre roof mask. A roof stores its absolute height in half metres.
// The three lowest values are reserved for ground, street and sidewalk.
// Carry the extra 64 m of Pine Ridge east of the original valley map.
const rowWidth=1024+span*2
function coverMap(state,land){
  const size=rowWidth,bytes=new Uint8Array(size*2048)
  function paint(x,z,w,d,fn){
    const loX=Math.floor((x-w)*2),hiX=Math.ceil((x+w)*2)
    const loZ=Math.floor((z-d)*2),hiZ=Math.ceil((z+d)*2)
    for(let j=loZ;j<hiZ;j++){
      const row=(j+1024)*size+1024,pz=j*.5+.25
      for(let i=loX;i<hiX;i++){
        const k=row+i,v=fn(i*.5+.25,pz)
        if(v>bytes[k])bytes[k]=v
      }
    }
  }
  function fillRect(loX,hiX,loZ,hiZ,val){
    if(loX>=hiX||loZ>=hiZ)return
    const x0=loX+1024,x1=hiX+1024
    for(let j=loZ;j<hiZ;j++){
      const row=(j+1024)*size
      bytes.fill(val,row+x0,row+x1)
    }
  }
  const offset=land.roadOffset
  if(!offset||offset===settlementRoadOffset){
    for(const d of districts){
      const {xs,zs}=d
      const loX=Math.floor(xs[0]*2),hiX=Math.ceil(xs[4]*2)
      const loZ=Math.floor(zs[0]*2),hiZ=Math.ceil(zs[4]*2)
      if(!offset||d.y!==5){
        fillRect(loX,hiX,loZ,hiZ,1)
        continue
      }
      // District y===5 returns .129 (> .05 -> 2) off-road and .005 (<= .05 -> 1) on road segments.
      fillRect(loX,hiX,loZ,hiZ,2)
      for(const s of d.segments){
        const r=s.width*.5
        const aMin=s.start-r,aMax=s.end+r,cMin=s.offset-r,cMax=s.offset+r
        if(s.horizontal){
          let i0=Math.max(loX,Math.floor((aMin-.25)*2)),i1=Math.min(hiX,Math.ceil((aMax-.25)*2)+1)
          while(i0<i1&&i0*.5+.25<aMin)i0++
          while(i1>i0&&(i1-1)*.5+.25>aMax)i1--
          let j0=Math.max(loZ,Math.floor((cMin-.25)*2)),j1=Math.min(hiZ,Math.ceil((cMax-.25)*2)+1)
          while(j0<j1&&Math.abs(j0*.5+.25-s.offset)>=r)j0++
          while(j1>j0&&Math.abs((j1-1)*.5+.25-s.offset)>=r)j1--
          fillRect(i0,i1,j0,j1,1)
        }else{
          let i0=Math.max(loX,Math.floor((cMin-.25)*2)),i1=Math.min(hiX,Math.ceil((cMax-.25)*2)+1)
          while(i0<i1&&Math.abs(i0*.5+.25-s.offset)>=r)i0++
          while(i1>i0&&Math.abs((i1-1)*.5+.25-s.offset)>=r)i1--
          let j0=Math.max(loZ,Math.floor((aMin-.25)*2)),j1=Math.min(hiZ,Math.ceil((aMax-.25)*2)+1)
          while(j0<j1&&j0*.5+.25<aMin)j0++
          while(j1>j0&&(j1-1)*.5+.25>aMax)j1--
          fillRect(i0,i1,j0,j1,1)
        }
      }
    }
  }else{
    for(const {xs,zs} of districts){
      paint((xs[0]+xs[4])*.5,(zs[0]+zs[4])*.5,(xs[4]-xs[0])*.5,(zs[4]-zs[0])*.5,
        (x,z)=>offset(x,z)>.05?2:1)
    }
  }
  for(const b of state.shelters.buildings){
    const roof=state.space?.near(b.x,b.z)?.find(p=>p.roofOnly&&!p.deck&&p.x===b.x&&p.z===b.z)??b
    paint(b.x,b.z,roof.halfX+.11,roof.halfZ+.11,(x,z)=>{
      const y=roof.roofAt?.(x,z)??roof.y+(roof.h??4)
      return Math.ceil(y*2)
    })
  }
  const map=new T.DataTexture(bytes,size,2048,T.RedFormat)
  // Save the unmodified streets and rooftops lazily. A six-by-six tile
  // can have several decks and an opening hatch. Resample only those
  // texels, taking the highest remaining deck above the baseline.
  let baseline,uploaded=false
  map.onUpdate=()=>{uploaded=true}
  map.repaint=(x,z)=>{
    baseline??=bytes.slice()
    const x0=Math.max(-1024,Math.floor((x-1.5)*2)),x1=Math.min(size-1024,Math.ceil((x+1.5)*2))
    const z0=Math.max(-1024,Math.floor((z-1.5)*2)),z1=Math.min(1024,Math.ceil((z+1.5)*2))
    let changed=false
    const grid=state.space
    for(let j=z0;j<z1;j++){
      const row=(j+1024)*size+1024,pz=j*.5+.25
      let dirty=false
      for(let i=x0;i<x1;i++){
        const px=i*.5+.25,k=row+i
        let value=baseline[k]
        const decks=grid.nearDecks?grid.nearDecks(px,pz):grid.near(px,pz)
        if(decks)for(const d of decks){
          if(!d.build||!d.deck||Math.abs(px-d.x)>d.halfX||Math.abs(pz-d.z)>d.halfZ)continue
          const y=d.roofAt?.(px,pz)??d.y+d.h
          value=Math.max(value,Math.min(255,Math.ceil(y*2)))
        }
        if(bytes[k]!==value){bytes[k]=value;dirty=true}
      }
      if(!dirty)continue
      changed=true
      // Three r187 addresses WebGL texture ranges in RGBA units even
      // for RedFormat. Its unpack row length and offsets are in pixels.
      if(uploaded)map.addUpdateRange(4*(row+x0),4*(x1-x0))
      // A dry spell or a late join can enqueue hundreds of ranges before
      // a shader reads the mask. Bound that queue to a single full pass.
      if(map.updateRanges.length>768){map.clearUpdateRanges();uploaded=false}
    }
    if(changed)map.needsUpdate=true
  }
  map.reset=()=>{
    if(!baseline)return
    bytes.set(baseline)
    // A subsequent restore may edit the grid before the next rain pass.
    // Keep a full upload pending until that pass has actually happened.
    uploaded=false
    map.clearUpdateRanges()
    map.needsUpdate=true
  }
  map.needsUpdate=true
  return map
}

const common=`
  uniform float time,light,amount;
  uniform sampler2D cover;
  uniform vec3 eye;
  uniform vec4 cars[3];
  uniform vec3 carTop;
  attribute vec4 seed;
  varying float opacity;
  varying vec2 local;
  float surface(vec2 p){
    return texture2D(cover,(p*2.+1024.)/vec2(${rowWidth.toFixed(1)},2048.)).r*255.;
  }
  bool insideCar(vec3 p){
    for(int i=0;i<3;i++){
      vec4 a=cars[i];
      vec2 d=p.xz-a.xy;
      if(p.y<carTop[i]&&abs(dot(d,vec2(a.z,-a.w)))<1.03&&abs(dot(d,a.wz))<2.42)return true;
    }
    return false;
  }
`

const rainVertex=common+`
  uniform vec2 drift,wind;
  uniform vec3 travel;
  uniform bool cabin;
  uniform vec2 berth;
  void main(){
    // Wrap a moving rain field around the viewer. Keeping the positions in
    // world space allows parallax, strafing and looking past falling drops.
    float speed=floor(7.1*32.+seed.w*116.)/32.;
    vec3 velocity=vec3(wind.x,-speed,wind.y);
    vec3 dimensions=vec3(32.,24.,32.);
    vec3 p=seed.xyz*dimensions+vec3(drift.x,-mod(time,768.)*speed,drift.y);
    vec3 rel=mod(p-eye+dimensions*.5,dimensions)-dimensions*.5;
    p=eye+rel;
    float d2=dot(rel,rel);
    vec4 view=viewMatrix*vec4(p,1.);
    if(view.z>-.42||d2>252.81||abs(rel.y)>11.95||abs(view.x)>-view.z*2.6+.8||abs(view.y)>-view.z*1.6+.8
      ||p.y<surface(p.xz)*.5||insideCar(p)
      ||(cabin&&rel.z+berth.y> -1.12&&abs(rel.x+berth.x)<3.5&&rel.z+berth.y<2.)){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    float d=sqrt(d2);
    vec3 motion=mat3(viewMatrix)*(velocity-travel);
    // Perspective-correct streaks. During freefall the player outruns
    // the drops, while at road speed they rake across the windscreen.
    vec2 screen=motion.xy-motion.z*view.xy/view.z;
    float n=length(screen);
    vec2 crossDir=vec2(-screen.y,screen.x)/max(.001,n);
    float width=.007+.0026*d;
    float shutter=(.011+.011*seed.w)*min(1.,.098*d+.46);
    local=position.xy*2.;
    view.xyz+=motion*shutter*position.y;
    view.xy+=crossDir*width*position.x;
    float fade=smoothstep(.67,2.72,d)*(1.-smoothstep(9.2,15.9,d))*(1.-smoothstep(8.,11.95,abs(rel.y)));
    opacity=fade*(.11+.218*seed.w)*(.73+.27*amount)*(.58+.42*smoothstep(.4,5.,n));
    gl_Position=projectionMatrix*view;
  }
`
const rainFragment=`
  varying float opacity;
  varying vec2 local;
  uniform float light;
  void main(){
    float edge=1.-smoothstep(.02,1.,abs(local.x));
    float tail=smoothstep(-1.,-.14,local.y)*(1.-smoothstep(.58,1.,local.y));
    gl_FragColor=vec4(vec3(.66,.78,.94)*light,opacity*edge*tail);
  }
`

// Different terminal velocities, flutter and drift in a fixed world volume.
// Reuse the rain occluders so the view through a window still has flakes.
const snowVertex=common+`
  uniform vec2 drift;
  uniform vec3 travel;
  void main(){
    vec3 box=vec3(32.,24.,32.);
    float speed=.54+seed.w*.98;
    float phase=seed.x*141.+time*(1.31+seed.z*1.54);
    vec3 p=seed.xyz*box+vec3(drift.x+.36*sin(phase),-speed*time,drift.y+.42*cos(phase*.81));
    vec3 rel=mod(p-eye+box*.5,box)-box*.5;
    p=eye+rel;
    float d2=dot(rel,rel);
    vec4 view=viewMatrix*vec4(p,1.);
    if(view.z>-.27||d2>251.2225||abs(rel.y)>11.94||abs(view.x)>-view.z*2.6+.8||abs(view.y)>-view.z*1.6+.8
      ||p.y<surface(p.xz)*.5||insideCar(p)){
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    float d=sqrt(d2);
    float size=(.012+.026*seed.z+.0026*d)*(.83+.17*cos(phase*2.6));
    local=position.xy*2.;
    vec3 motion=mat3(viewMatrix)*(vec3(.6,-speed,-.2)-travel);
    vec2 streak=motion.xy-motion.z*view.xy/view.z;
    vec2 along=streak/max(.0001,length(streak));
    view.xy+=size*position.x*vec2(along.y,-along.x)+position.y*(size*along+streak*.004);
    float fade=smoothstep(.36,1.35,d)*(1.-smoothstep(9.,15.8,d))*(1.-smoothstep(8.,11.9,abs(rel.y)));
    opacity=fade*(.46+.41*seed.w)*(1.-.47*smoothstep(5.,18.,length(streak)));
    gl_Position=projectionMatrix*view;
  }
`
const snowFragment=`
  varying float opacity;
  varying vec2 local;
  uniform float light;
  void main(){
    float edge=1.-smoothstep(.09,1.,dot(local,local));
    gl_FragColor=vec4(vec3(.91,.96,1.)*(light*1.36+.05),opacity*edge);
  }
`

const splashVertex=common+swellGLSL+surfGLSL+`
  uniform sampler2D heightMap;
  varying float phase;
  float elevation(ivec2 p){return texelFetch(heightMap,p,0).r;}
  void main(){
    float cycle=seed.z+time*(.95+seed.w*.93);
    float age=fract(cycle);
    if(age>.353){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec2 scatter=fract(seed.xy+floor(cycle)*vec2(.61803,.41512));
    vec2 p=eye.xz+mod(scatter*20.-eye.xz+10.,20.)-10.;
    float zone=surface(p);
    if(zone>2.1){gl_Position=vec4(2.,2.,2.,1.);return;}
    // Interpolate the same terrain triangle as the renderer, including
    // its slope so a ripple lies flush against a steep forest track.
    vec2 cell=(p+${span.toFixed(1)})*.5;
    ivec2 ij=ivec2(floor(cell));
    vec2 f=fract(cell);
    float a=elevation(ij),b=elevation(ij+ivec2(1,0)),c=elevation(ij+ivec2(0,1)),d=elevation(ij+1);
    vec2 slope=f.x+f.y<1.?vec2(b-a,c-a):vec2(d-c,d-b);
    float y=f.x+f.y<1.?a+dot(f,slope):d+dot(f-1.,slope);
    if(y<.5){
      float sea=seaLevel(p,-y,time);
      if(sea>y){y=sea;slope=vec2(0.);}
    }
    y+=zone>1.5?.145:.016;
    vec3 hit=vec3(p.x,y,p.y);
    if(insideCar(hit)){gl_Position=vec4(2.,2.,2.,1.);return;}
    phase=min(1.,age*2.84);
    float near=1.-smoothstep(4.9,9.7,distance(eye,hit));
    opacity=near*(1.-phase)*(.125+.19*seed.w)*(.47+.53*amount);
    local=position.xy*2.;
    vec2 offset=local*(.044+seed.w*.064);
    hit.xz+=offset;
    hit.y+=dot(slope*.5,offset);
    gl_Position=projectionMatrix*viewMatrix*vec4(hit,1.);
  }
`
const splashFragment=`
  varying float opacity,phase;
  varying vec2 local;
  uniform float light;
  void main(){
    float d=length(local);
    float r=.085+.78*sqrt(phase)+.013*sin(local.x*12.+phase)*cos(local.y*19.);
    float ring=1.-smoothstep(.015,.118,abs(d-r));
    float bead=(1.-smoothstep(.03,.35,d))*(1.-smoothstep(.0,.34,phase));
    float sparkle=.71+.29*sin(local.x*10.+local.y*3.+phase*4.);
    gl_FragColor=vec4(vec3(.73,.82,.95)*light,opacity*(ring*sparkle+.61*bead));
  }
`

export function createRain(scene,land,state){
  const random=rng(61730)
  const heightMap=new T.DataTexture(land.values,side,side,T.RedFormat,T.FloatType)
  heightMap.needsUpdate=true
  const cars=Array.from({length:3},()=>new T.Vector4())
  const top=new T.Vector3()
  const uniforms={
    cover:{value:coverMap(state,land)},heightMap:{value:heightMap},
    time:{value:0},amount:{value:0},light:{value:1},eye:{value:new T.Vector3()},
    drift:{value:new T.Vector2()},wind:{value:new T.Vector2()},travel:{value:new T.Vector3()},
    cars:{value:cars},carTop:{value:top},cabin:{value:false},berth:{value:new T.Vector2()}
  }
  function layer(name,count,vertexShader,fragmentShader){
    const g=new T.InstancedBufferGeometry()
    g.setIndex([0,1,2,0,2,3])
    g.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3))
    const seeds=new Float32Array(count*4)
    for(let i=0;i<seeds.length;i++)seeds[i]=random()
    g.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4))
    const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
      depthTest:true,depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true})
    const mesh=new T.Mesh(g,material)
    mesh.frustumCulled=false;mesh.name=name;mesh.renderOrder=7;mesh.visible=false
    mesh.matrixAutoUpdate=false;mesh.updateMatrix();mesh.updateMatrixWorld(true)
    mesh.updateMatrixWorld=()=>{}
    mesh.raycast=()=>{}
    scene.add(mesh)
    return mesh
  }
  const drops=layer('Rain over the valley',13000,rainVertex,rainFragment)
  const rings=layer('Raindrop impacts',1180,splashVertex,splashFragment)
  const flakes=layer('Snowfall over Pine Ridge',15500,snowVertex,snowFragment)
  ;(scene.userData.reflectHide??=[]).push(drops,rings,flakes)
  ;(scene.userData.mirrorHide??=[]).push(rings)
  function maskCar(index,v){
    cars[index].set(v.x,v.z,Math.cos(v.yaw),Math.sin(v.yaw))
    top.setComponent(index,v.y+2.08)
  }
  let last=-1
  const noCars=[]
  function update(camera,t,quality){
    const u=uniforms,w=state.weather
    const cold=snowCover(camera.position.x,camera.position.z)
    const rain=(w?.rain??0)*(1-cold)
    const snow=cold*(.065+.25*(w?.cloud??0)+.685*(w?.rain??0))
    const first=last<0,dt=first?0:Math.min(.16,Math.max(0,t-last))
    last=t
    // Upload the mask and compile both programs during the game's first
    // warm-up frame, even when the flight begins under clear skies.
    drops.visible=first||rain>.008
    rings.visible=first||(drops.visible&&camera.position.y-land.height(camera.position.x,camera.position.z)<10)
    flakes.visible=first||snow>.004
    if(!drops.visible&&!flakes.visible)return
    const low=quality==='fast',ultra=quality==='ultra'
    drops.geometry.instanceCount=rain>.008?Math.ceil((low?4800:ultra?13000:9200)*rain):0
    rings.geometry.instanceCount=rain>.008?Math.ceil((low?420:ultra?1180:820)*rain):0
    flakes.geometry.instanceCount=Math.ceil((low?6100:ultra?15500:11400)*snow)
    if(!rain&&!snow)return
    u.amount.value=rain;u.time.value=t
    u.light.value=.065+(.73-.19*w.cloud)*w.day
    u.eye.value.copy(camera.position)
    u.wind.value.set(.4+w.wind*2.9+.31*Math.sin(t*.53),-.52-w.wind*1.26+.32*Math.sin(t*.91))
    u.drift.value.addScaledVector(u.wind.value,dt)
    u.drift.value.x%=32;u.drift.value.y%=32
    const car=state.vehicle
    u.cabin.value=state.phase==='cabin'
    if(u.cabin.value){const [x,,z]=jumpPlaces[state.team?.me??0];u.berth.value.set(x,z)}
    if(car)u.travel.value.set(-Math.sin(car.yaw)*car.speed,0,-Math.cos(car.yaw)*car.speed)
    else u.travel.value.set(state.vx||0,state.vy||0,state.vz||0)
    top.setScalar(-1000)
    let index=0
    if(car)maskCar(index++,car)
    for(const v of state.fleet?.cars??noCars){
      if(v===car||Math.abs(v.x-camera.position.x)>19||Math.abs(v.z-camera.position.z)>19)continue
      maskCar(index++,v)
      if(index===3)break
    }
  }
  update.cover=uniforms.cover.value
  return update
}
