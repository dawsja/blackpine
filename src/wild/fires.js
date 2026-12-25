import * as T from 'three'
import {canvas} from './mesh.js'
import {noise,rng} from './land.js'

// One transparent batch for all smoke, one additive batch for flame and
// embers. The shape is advected in the shader, not rebuilt every frame.
export function createFires(scene,sources=[]){
  const time={value:0},daylight={value:1}
  // Keep one forward light even when a squad builds a ring of braziers.
  const flame=new T.PointLight(0xff812e,0,12,1.5)
  scene.add(flame)
  const texture=canvas(256,256,(g,w,h)=>{
    const im=g.createImageData(w,h)
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++){
      let value=0
      for(let n=1;n<64;n*=2)value+=noise(x*n*.025,y*n*.025)/Math.pow(n,.84)
      const radius=Math.hypot(x-128,y-128)/128
      const edge=Math.min(1,Math.max(0,1-radius))
      im.data[i++]=im.data[i++]=im.data[i++]=Math.min(255,167+78*value)
      im.data[i++]=Math.max(0,(.7+.55*value)*Math.min(1,edge*4)*edge**.53)*255
    }
    g.putImageData(im,0,0)
  })
  // Wrecks and camp hearths come first, with stable seeds. Editing a
  // player hearth only changes the tail of these same two GPU batches.
  const hearths=scene.children.map(o=>o.userData.hearth).filter(Boolean)
  let built=[]
  function geometry(smoke){
    const rnd=rng(smoke?7309:41659)
    const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1)),vent=[],seed=[]
    const n=smoke?31:24
    const fixed=sources.length+hearths.length
    for(const [index,{x,y,z,size=1}] of [...sources,...hearths,...built].entries()){
      // A basket of embers gives off a thin wisp, well below an engine fire.
      const plume=index>=fixed?.58+.22*rnd():1.4+2.15*rnd()
      for(let i=0;i<n;i++){
        vent.push(x,y,z,size)
        seed.push((i+rnd())/n,rnd()-.5,rnd()-.5,plume)
      }
    }
    geo.setAttribute('vent',new T.InstancedBufferAttribute(new Float32Array(vent),4))
    geo.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seed),4))
    geo.instanceCount=vent.length/4
    return geo
  }
  function batch(smoke){
    const mat=new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:smoke?T.NormalBlending:T.AdditiveBlending,
      uniforms:{t:time,daylight,puff:{value:texture}},defines:smoke?{SMOKE:1}:{},
      vertexShader:`
        attribute vec4 vent;
        attribute vec4 seed;
        varying vec2 tc;
        varying float age,d,alpha;
        uniform float t;
        void main(){
          float b=seed.y,c=seed.z;
          float hearthDistance=0.;
          if(vent.w<.8){
            hearthDistance=distance(cameraPosition,vent.xyz);
            if(hearthDistance>76.){
              gl_Position=vec4(2.,2.,2.,1.);
              return;
            }
          }
          vec3 p=vent.xyz;
          vec2 size;
          #ifdef SMOKE
            age=fract(seed.x+t*(.08+.027*b));
            float a=age*age;
            p.y+=age*seed.w*9.;
            p.x+=a*11.+sin(7.*age+t*.59)*age*2.+b*(1.+age*4.);
            p.z+=a*5.+c*(1.+age*4.);
            size=vec2(1.65+age*seed.w*4.)*(1.+.48*b);
            alpha=smoothstep(0.,.085,age)*(1.-smoothstep(.39,1.,age))*.83;
            if(seed.w<1.){size*=.64;alpha*=.145;}
          #else
            age=fract(seed.x+t*(1.5+b));
            p.y+=age*(.93+c*.75);
            p.x+=b*1.19+.16*age*sin(t*12.+c*4.);
            p.z+=c*.89;
            size=vec2(.42,.89)*(1.-age*.72)*(.93+c);
            alpha=(1.-age)*1.89;
            if(c<-.19){p.y+=age*2.6;size=vec2(.022,.064);alpha=1.-age;}
          #endif
          p=vent.xyz+(p-vent.xyz)*vent.w;
          size*=vent.w;
          if(vent.w<.8)alpha*=1.-smoothstep(51.,76.,hearthDistance);
          vec4 center=viewMatrix*vec4(p,1.);
          d=length(center.xyz);
          #ifdef SMOKE
            float r=b*28.+age*2.;
            center.xy+=mat2(cos(r),sin(r),-sin(r),cos(r))*position.xy*size;
          #else
            if(d>252.){gl_Position=vec4(2.,2.,2.,1.);return;}
            center.xy+=position.xy*size;
          #endif
          gl_Position=projectionMatrix*center;tc=uv;
        }`,
      fragmentShader:`
        varying vec2 tc;
        varying float age,d,alpha;
        uniform sampler2D puff;
        uniform float daylight;
        void main(){
          vec4 t=texture2D(puff,tc);
          #ifdef SMOKE
            vec3 color=mix(vec3(.017,.014,.012),vec3(.205,.196,.184),age)*(.48+t.r);
            color=mix(color,vec3(.31,.36,.41),smoothstep(185.,1050.,d));
            color*=daylight;
            color+=vec3(.086,.019,.003)*(1.-smoothstep(.035,.21,age));
            gl_FragColor=vec4(color,t.a*alpha);
          #else
            gl_FragColor=vec4(vec3(3.5,.12+.74*(1.-age),.018)*t.r,alpha*t.a*(1.-smoothstep(116.,251.,d)));
          #endif
        }`
    })
    const mesh=new T.Mesh(geometry(smoke),mat)
    mesh.frustumCulled=false;mesh.renderOrder=smoke?32:33
    mesh.name=smoke?'Drifting smoke':'Engine flames';scene.add(mesh)
    return mesh
  }
  const smoke=batch(true),flames=batch(false)
  let lastBest=null
  function update(s){
    time.value=s.time
    daylight.value=.036+.964*(s.weather?.day??1)
    let heat=Infinity,best=null
    for(let i=0;i<sources.length+built.length;i++){
      const p=i<sources.length?sources[i]:built[i-sources.length]
      const dx=s.x-p.x,dz=s.z-p.z,dy=s.y-p.y,d=dx*dx+dz*dz+dy*dy
      if(d<heat){heat=d;best=p}
    }
    s.fireDistance=Math.sqrt(heat)
    const falloff=1-T.MathUtils.smoothstep(s.fireDistance,19,42)
    if(falloff>0){
      const scale=best.size??1
      if(best!==lastBest){lastBest=best;flame.position.set(best.x,best.y+1.12*scale,best.z)}
      const flicker=.9+.08*Math.sin(s.time*13)+.047*Math.sin(s.time*33)
      flame.intensity=13*scale*flicker*falloff
    }else if(flame.intensity!==0){
      flame.intensity=0
    }
  }
  update.setBuilt=sites=>{
    if(!built.length&&!sites.length)return
    built=sites
    for(const mesh of [smoke,flames]){
      mesh.geometry.dispose()
      mesh.geometry=geometry(mesh===smoke)
    }
  }
  return update
}
