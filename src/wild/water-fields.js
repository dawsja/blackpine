import * as T from 'three'
import {rng} from './land.js'

const {sin,cos,sqrt,log,exp,round,hypot,floor,min,max,PI}=Math
const tau=2*PI,count=34

// Two seamless tiles of sea, 34 m and 5.3 m across. Every component has a
// whole number of cycles per tile and travels at the deep water speed for its
// own length. The surface therefore evolves instead of sliding as one picture.
export const tiles=[
  {size:34,longest:17,shortest:1.7,slope:.093,spread:.62,seed:4021},
  {size:5.3,longest:2.1,shortest:.17,slope:.118,spread:1.05,seed:91733}
]
const heading=.55
function spectrum({size,longest,shortest,slope,spread,seed}){
  const random=rng(seed),waves=[],used=new Set()
  while(waves.length<count){
    const at=(waves.length+random())/count
    const length=longest*exp(at*log(shortest/longest))
    // Sum of uniforms is close to normal. A few waves oppose the wind.
    const angle=heading+spread*(random()+random()+random()-1.5)*2.1
    const x=round(size/length*cos(angle)),z=round(size/length*sin(angle)),key=x+','+z
    if(!x&&!z||used.has(key))continue
    used.add(key)
    const k=tau*hypot(x,z)/size
    waves.push({x,z,k,steep:.55+.9*random(),omega:sqrt(9.81*k+7.4e-5*k*k*k),phase:tau*random()})
  }
  const energy=waves.reduce((n,w)=>n+w.steep*w.steep,0)
  for(const w of waves)w.steep*=slope*sqrt(2/energy)
  return waves
}

const quad=`
  varying vec2 vUv;
  void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
`
const spectrumShader=`
  layout(location=1) out highp vec4 fine;
  varying vec2 vUv;
  uniform vec4 broadWaves[${count}],fineWaves[${count}];
  uniform vec2 invSizes;
  void main(){
    vec2 uvTau=vUv*6.2831853;
    vec3 a=vec3(0.);
    vec2 b=vec2(0.);
    vec3 bend=vec3(0.);
    for(int i=0;i<${count};i++){
      vec4 wb=broadWaves[i];
      float ab=dot(uvTau,wb.xy)+wb.w,sb=sin(ab),cb=cos(ab);
      float eb=wb.z*exp2(sb*1.15415603);
      a+=vec3((wb.xy*invSizes.x)*cb*eb,eb*1.25*sb);
      vec4 wf=fineWaves[i];
      vec2 kf=wf.xy*invSizes.y;
      float af=dot(uvTau,wf.xy)+wf.w,sf=sin(af),cf=cos(af);
      float ef=wf.z*exp2(sf*1.15415603);
      b+=kf*(cf*ef);
      bend+=vec3(kf.x*kf.x,kf.y*kf.y,kf.x*kf.y)*(ef*(.8*cf*cf-sf));
    }
    // Slope, height and squared slope. Mip levels average the last one, which
    // tells the shader how rough the water inside a distant pixel really is.
    gl_FragColor=vec4(a,dot(a.xy,a.xy));
    // Light refracted by the ripples converges where the surface bends down.
    vec3 lens=bend*.34;
    float focus=1./max(.16,abs((1.+lens.x)*(1.+lens.y)-lens.z*lens.z));
    fine=vec4(b,min(focus,5.),dot(b,b));
  }
`

// Tileable bubbles: a web of thin films in red, packed froth in green, slow
// variation in blue and grain in alpha.
const foamShader=`
  varying vec2 vUv;
  vec2 cell(vec2 p,float n){
    p=mod(p,n);
    return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)))+n)*43758.5453);
  }
  vec2 voronoi(vec2 uv,float n){
    vec2 p=uv*n,i=floor(p),f=fract(p);
    float a=9.,b=9.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec2 o=vec2(x,y),r=o+.12+.76*cell(i+o,n)-f;
      float d=dot(r,r);
      if(d<a){b=a;a=d;}else b=min(b,d);
    }
    return sqrt(vec2(a,b));
  }
  float value(vec2 uv,float n){
    vec2 p=uv*n,i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(cell(i,n).x,cell(i+vec2(1,0),n).x,f.x),mix(cell(i+vec2(0,1),n).x,cell(i+1.,n).x,f.x),f.y);
  }
  float cloud(vec2 uv,float n){
    return value(uv,n)*.5+value(uv+.37,n*2.)*.26+value(uv+.71,n*4.)*.15+value(uv+.13,n*8.)*.09;
  }
  // Highest where cells meet, falling evenly to their middles. A threshold
  // that rises over time opens round holes, the way real foam breaks up.
  float web(vec2 uv,float n){
    vec2 v=voronoi(uv,n);
    return clamp(v.x*.95+.42-(v.y-v.x)*.95,0.,1.);
  }
  void main(){
    vec2 wide=vec2(cloud(vUv,5.),cloud(vUv+.5,5.))-.5;
    vec2 curl=vec2(cloud(vUv+.21,23.),cloud(vUv+.77,23.))-.5;
    vec2 uv=vUv+wide*.1+curl*.02;
    float slow=cloud(vUv+wide*.05,4.);
    float lace=web(uv,9.)*.5+web(uv+.31,21.)*.3+web(uv+.67,47.)*.2;
    lace=clamp((lace-.2)*1.55,0.,1.);
    // Bubbles are bright rims around darker domes.
    vec2 small=voronoi(vUv+curl*.012,58.),tiny=voronoi(vUv+.4,121.);
    float froth=.62*(1.-smoothstep(.0,.42,small.y-small.x))+.5*(1.-smoothstep(.0,.5,tiny.y-tiny.x))+.24*cloud(uv,31.);
    gl_FragColor=vec4(lace,min(1.,froth),slow,value(vUv,190.));
  }
`

// A small wave equation around the player. Heights live in red, their change
// per step in green and froth in blue. Swell keeps its own analytic motion.
const dropLimit=12
export const rippleSize=20.48
const rippleShader=`
  varying vec2 vUv;
  uniform sampler2D prior,bathymetry;
  uniform vec2 shift,centre;
  uniform vec4 drops[${dropLimit}];
  uniform float froth[${dropLimit}],extent;
  uniform int live;
  const vec2 px=vec2(1./256.);
  void main(){
    vec2 uv=vUv+shift;
    vec4 c=texture2D(prior,uv);
    vec2 n=texture2D(prior,uv+vec2(0.,px.y)).rb,s=texture2D(prior,uv-vec2(0.,px.y)).rb;
    vec2 e=texture2D(prior,uv+vec2(px.x,0.)).rb,w=texture2D(prior,uv-vec2(px.x,0.)).rb;
    float ne=texture2D(prior,uv+px).r,sw=texture2D(prior,uv-px).r;
    float nw=texture2D(prior,uv+vec2(-px.x,px.y)).r,se=texture2D(prior,uv+vec2(px.x,-px.y)).r;
    float bend=(n.x+s.x+e.x+w.x)*.2+(ne+nw+se+sw)*.05-c.r;
    float v=(c.g+bend*.43)*.986;
    float h=(c.r+v)*.9985;
    float f=max(0.,mix(c.b,(n.y+s.y+e.y+w.y)*.25,.16)*.9915-.0009);
    vec2 world=centre+(vUv-.5)*extent;
    for(int i=0;i<${dropLimit};i++){
      if(i>=live)break;
      float r=length(world-drops[i].xy)/drops[i].z;
      if(r>=1.)continue;
      float bump=.5+.5*cos(3.1415927*r);
      h+=drops[i].w*bump;
      f=min(1.,f+froth[i]*bump);
    }
    // Waves reflect from the shelving sand and leave through the open sides.
    float depth=texture2D(bathymetry,world/bottomSize+.5).r;
    vec2 edge=min(vUv,1.-vUv);
    float calm=smoothstep(0.,.11,min(edge.x,edge.y))*smoothstep(-.28,.06,depth);
    vec2 inside=step(vec2(0.),uv)*step(uv,vec2(1.));
    calm*=inside.x*inside.y;
    gl_FragColor=vec4(clamp(h,-.4,.4)*calm,clamp(v,-.2,.2)*calm,f*calm,1.);
  }
`

function field(type,options={}){
  return {type,depthBuffer:false,stencilBuffer:false,format:T.RGBAFormat,
    wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,magFilter:T.LinearFilter,...options}
}

export function createWaterFields(){
  const mipmapped={minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true}
  const sea=new T.WebGLRenderTarget(256,256,field(T.HalfFloatType,{count:2,...mipmapped}))
  const foam=new T.WebGLRenderTarget(1024,1024,field(T.UnsignedByteType,mipmapped))
  for(const texture of [...sea.textures,foam.texture])texture.anisotropy=8
  const clampEdge={wrapS:T.ClampToEdgeWrapping,wrapT:T.ClampToEdgeWrapping,minFilter:T.LinearFilter}
  let front=new T.WebGLRenderTarget(256,256,field(T.HalfFloatType,clampEdge)),back=front.clone()
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const plateGeo=new T.BufferGeometry()
  plateGeo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  plateGeo.setAttribute('uv',new T.Float32BufferAttribute([0,0,2,0,0,2],2))
  const plate=new T.Mesh(plateGeo);plate.frustumCulled=false
  plate.matrixAutoUpdate=false;plate.updateMatrix();plate.updateMatrixWorld(true)
  camera.matrixAutoUpdate=false;camera.updateMatrix();camera.updateMatrixWorld(true)
  scene.matrixWorldAutoUpdate=false;scene.add(plate)
  const pass=(fragmentShader,uniforms,extra={})=>new T.ShaderMaterial({
    vertexShader:quad,fragmentShader,uniforms,depthTest:false,depthWrite:false,blending:T.NoBlending,toneMapped:false,...extra})
  const ampScale=1.32*exp(-.44)
  const spectra=tiles.map(spectrum)
  const lists=spectra.map(waves=>waves.map(w=>new T.Vector4(w.x,w.z,w.steep/w.k*ampScale,0)))
  const motion=pass(spectrumShader,{
    broadWaves:{value:lists[0]},fineWaves:{value:lists[1]},invSizes:{value:new T.Vector2(tau/tiles[0].size,tau/tiles[1].size)}
  })
  const drops=Array.from({length:dropLimit},()=>new T.Vector4()),froth=new Float32Array(dropLimit)
  const ripple={prior:{value:null},bathymetry:{value:null},shift:{value:new T.Vector2()},centre:{value:new T.Vector2()},
    drops:{value:drops},froth:{value:froth},extent:{value:rippleSize},live:{value:0}}
  let rippleMaterial
  // Shared with the sea and the wet sand: window centre, phase of the current
  // step, and whether any ripple is still alive.
  const uniforms={
    broad:{value:sea.textures[0]},fine:{value:sea.textures[1]},foamMap:{value:foam.texture},
    ripples:{value:front.texture},rippleWindow:{value:new T.Vector4(0,0,0,0)}
  }
  const queue=[]
  let baked=false,clock=-1,seaClock=-1,bank=0,quiet=99,cleared=true,phase=0

  function draw(renderer,material,target){
    plate.material=material
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
  }
  // Ask for a disturbance at a world position. Height is in metres.
  function disturb(x,z,radius,height,foamAmount=0){
    if(queue.length<240)queue.push(x,z,radius,height,foamAmount)
  }
  function bindDepth(texture,size){
    ripple.bathymetry.value=texture
    rippleMaterial=pass(rippleShader,ripple,{defines:{bottomSize:size.toFixed(1)}})
  }
  const cell=rippleSize/256
  function step(renderer){
    const n=min(dropLimit,floor(queue.length/5))
    for(let i=0;i<n;i++){
      const k=i*5
      drops[i].set(queue[k],queue[k+1],max(cell*1.6,queue[k+2]),queue[k+3]);froth[i]=queue[k+4]
    }
    queue.splice(0,n*5)
    if(n){quiet=0;cleared=false}
    ripple.live.value=n
    ripple.prior.value=front.texture
    draw(renderer,rippleMaterial,back)
    const swap=front;front=back;back=swap
    ripple.shift.value.set(0,0)
  }
  function clear(renderer){
    for(const target of [front,back]){renderer.setRenderTarget(target);renderer.clear()}
    queue.length=0;cleared=true;quiet=99;bank=0
  }
  function update(renderer,time,x,z,near,y=0){
    const prior=renderer.getRenderTarget(),shadows=renderer.shadowMap.needsUpdate
    renderer.shadowMap.needsUpdate=false
    if(!baked){
      baked=true
      draw(renderer,pass(foamShader,{}),foam)
      clear(renderer)
    }
    const seaStep=near?1/90:y>25?1/35:1/60
    if(seaClock<0||time<seaClock||time-seaClock>=seaStep){
      for(let i=0;i<2;i++)for(let j=0;j<count;j++){
        const w=spectra[i][j]
        // Wrapping here keeps full precision after hours of survival.
        lists[i][j].w=(w.phase-w.omega*time)%tau
      }
      draw(renderer,motion,sea)
      seaClock=time
    }
    const dt=time-clock,window=uniforms.rippleWindow.value
    if(!near||dt<0||dt>1){
      if(!cleared)clear(renderer)
      queue.length=0
    }else if(rippleMaterial&&(queue.length||quiet<9)){
      bank=min(bank+dt*60,3)
      const steps=floor(bank)
      if(steps){
        // Slide the window by whole cells on the step that reads it, so
        // ripples stay put in the world and the speed never depends on FPS.
        const cx=round(x/cell)*cell,cz=round(z/cell)*cell,centre=ripple.centre.value
        ripple.shift.value.set((cx-centre.x)/rippleSize,(cz-centre.y)/rippleSize)
        centre.set(cx,cz)
        for(let i=0;i<steps;i++)step(renderer)
      }
      bank=max(0,bank-steps)
      phase=bank
      quiet+=dt
      if(quiet>=9)clear(renderer)
    }
    clock=time
    uniforms.ripples.value=front.texture
    window.set(ripple.centre.value.x,ripple.centre.value.y,1-phase,cleared?0:1)
    renderer.shadowMap.needsUpdate=shadows
    renderer.setRenderTarget(prior)
  }
  return {uniforms,update,disturb,bindDepth,reset(){queue.length=0;quiet=99;bank=0;clock=-1;seaClock=-1}}
}
