// Browser side of laptop-scenes.mjs: the laptop over a photograph of the valley,
// seen through the real lens, with a made-up game behind its menus.
import '/src/wild/style.css'
import * as T from 'three'
import {createLand} from '/src/wild/land.js'
import {makeLens} from '/src/wild/lens.js'
import {gloves} from '/src/wild/arms-rig.js'
import {finishes} from '/src/wild/arms-finish.js'
import {createLaptop} from '/src/wild/laptop-view.js'
import {colours} from '/src/wild/squad.js'

export function mannequins(){
  const target=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:4}),scene=new T.Scene(),camera=new T.PerspectiveCamera(24,1,.1,30)
  const cloth=new T.MeshStandardMaterial({color:0x56604a,roughness:.85}),skin=new T.MeshStandardMaterial({color:0x9a7a60,roughness:.7}),pack=new T.MeshStandardMaterial({color:0x33372c,roughness:.8})
  const sun=new T.DirectionalLight(0xffecd1,3);sun.position.set(-1.5,3,3);scene.add(sun,new T.HemisphereLight(0xcfe0ff,0x54503c,1.4))
  const put=(root,g,m,x,y,z,rx=0,rz=0)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.rotation.set(rx,0,rz);root.add(o);return o}
  const people=Array.from({length:4},()=>{
    const root=new T.Group(),band=new T.MeshStandardMaterial({roughness:.8})
    put(root,new T.CapsuleGeometry(.105,.14,6,18),skin,0,1.66,0);put(root,new T.CylinderGeometry(.12,.125,.1,18),pack,0,1.76,0)
    put(root,new T.CapsuleGeometry(.17,.34,8,20).scale(1.12,1,.72),cloth,0,1.27,0);put(root,new T.CapsuleGeometry(.15,.1,8,20).scale(1.05,1,.75),pack,0,.98,0)
    for(const s of [-1,1]){
      put(root,new T.CapsuleGeometry(.078,.62,6,14),cloth,s*.1,.5,0,0,s*.03);put(root,new T.BoxGeometry(.11,.09,.27),pack,s*.115,.045,.05)
      put(root,new T.CapsuleGeometry(.052,.24,6,12),cloth,s*.265,1.26,0,0,s*.2);put(root,new T.CapsuleGeometry(.045,.24,6,12),cloth,s*.25,1.04,.13,-1.1,-s*.35);put(root,new T.SphereGeometry(.05,12,10),pack,s*.17,1.0,.27)
    }
    put(root,new T.CylinderGeometry(.06,.062,.07,16),band,.285,1.3,0,0,.2);put(root,new T.BoxGeometry(.7,.06,.04),pack,0,1.02,.3,0,.18)
    scene.add(root);return {root,band}
  })
  return {texture:target.texture,draw(renderer,{width,height,time,figures}){
    target.setSize(width,height);camera.aspect=width/height
    const n=figures.length,wide=n*.95+.3,far=Math.max(2.15,wide/camera.aspect)/(2*Math.tan(12*Math.PI/180))
    camera.position.set(0,1.05,far+.3);camera.lookAt(0,.88,0);camera.updateProjectionMatrix()
    people.forEach((p,i)=>{const f=figures[i];p.root.visible=!!f;if(!f)return;p.root.position.x=f.x*.95;p.root.rotation.y=f.yaw+Math.sin(time*.8+i)*.02;p.root.scale.setScalar(f.look==='female'?.95:1);p.band.color.set(f.colour)})
    const old=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
    renderer.setRenderTarget(target);renderer.setClearColor(0,0);renderer.clear();renderer.render(scene,camera);renderer.setClearColor(old,alpha);renderer.setRenderTarget(null)
  }}
}
export const people=[
  {id:0,name:'Alder',look:'male',ready:true,host:true,you:true,ping:0,away:false},{id:1,name:'Wren',look:'female',ready:true,host:false,you:false,ping:34,away:false},
  {id:2,name:'Rook',look:'male',ready:false,host:false,you:false,ping:112,away:false},{id:3,name:'Marlow',look:'female',ready:true,host:false,you:false,ping:61,away:false}]
export function pretend(){
  const calls=[],log=(name,...args)=>{calls.push([name,...args])}
  const session={state:'idle',role:null,code:'',error:'',me:null,players:[]}
  const app={calls,options:{sensitivity:1,volume:.5,quality:'high',scale:100,fov:69,limit:240,motion:.84,lens:true,fps:false,fullscreen:true,hints:true,instruments:true,invert:false,toggleAim:false,toggleCrouch:false},
    setOption(n,v){log('setOption',n,v);app.options[n]=v},saved:{survived:4364},notice:'',playing:false,clock:'08:15',squad:null,outcome:null,
    credits:'# Sound\n\nField recordings by Freesound contributors, edited and mixed for this game.\n\n- **Wind in pines**, [Freesound 382736](https://freesound.org/s/382736/), CC0\n- **Boots on gravel**, [Freesound 198044](https://freesound.org/s/198044/), CC0\n\n# Ground and sky\n\nGround and sky photographs from Poly Haven, CC0.\n\n'+Array.from({length:40},(_,i)=>'- Recording '+(i+1)+', a field recording used for footsteps, doors and weather, https://freesound.org/people/someone/sounds/'+(400000+i*317)+'/').join('\n'),
    profile:{name:'Alder',look:'male'},setProfile(p){log('setProfile',p);app.profile={...p};const me=session.players.find(q=>q.you);if(me)Object.assign(me,p)},session,
    act:{}}
  for(const n of ['solo','continue','resume','restart','menu','again','start','kick','ready','leave'])app.act[n]=(...a)=>log(n,...a)
  app.act.ready=v=>{log('ready',v);session.players.find(q=>q.you).ready=v}
  app.act.leave=()=>{log('leave');Object.assign(session,{state:'idle',role:null,error:'',players:[],me:null})}
  app.act.copy=t=>{log('copy',t);return Promise.resolve(true)}
  app.act.host=()=>{log('host');Object.assign(session,{state:'opening',role:'host',error:'',me:0});app.later=()=>Object.assign(session,{state:'lobby',code:'K7M4QX',players:structuredClone(people.slice(0,1))})}
  app.act.join=c=>{log('join',c);Object.assign(session,{state:'joining',role:'guest',error:''});app.later=()=>Object.assign(session,{state:'lobby',code:c,me:2,players:structuredClone(people).map((p,i)=>({...p,you:i===2}))})}
  return app
}
export async function bench(options={}){
  await Promise.all(['600 40px "Barlow Condensed"','500 24px Barlow','600 24px Barlow'].map(f=>document.fonts.load(f)))
  const cv=document.createElement('canvas');Object.assign(cv.style,{position:'fixed',inset:0,width:'100vw',height:'100vh',cursor:'none'});cv.id='game';document.body.append(cv)
  const renderer=new T.WebGLRenderer({canvas:cv,powerPreference:'high-performance',alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true})
  renderer.autoClear=false;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=T.PCFShadowMap
  const lens=makeLens(renderer),load=u=>new T.TextureLoader().loadAsync(u)
  const pictures={day:await load('/qa/weather-morning.jpg'),night:await load('/qa/weather-night.jpg'),forest:await load('/qa/hud-forest.jpg')}
  for(const t of Object.values(pictures))t.colorSpace=T.SRGBColorSpace
  const env=document.createElement('canvas');env.width=512;env.height=256
  const cloud=await load('/src/wild/land/gamrig.jpg');env.getContext('2d').drawImage(cloud.image,0,0,512,256)
  const environment=new T.CanvasTexture(env);environment.colorSpace=T.SRGBColorSpace;environment.mapping=T.EquirectangularReflectionMapping
  const back=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{map:{value:pictures.day},gain:{value:1}},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'varying vec2 u;uniform sampler2D map;uniform float gain;void main(){vec3 c=min(texture2D(map,u).rgb,vec3(.9));gl_FragColor=vec4(gain*c*.95/(1.02-c),1.);}'})
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);quad.frustumCulled=false;back.add(quad)
  const mats=finishes(),hands=gloves(mats),app=pretend(),sounds=[]
  let studio=null
  if(options.studio!==null)studio=mannequins()
  const t0=performance.now(),land=createLand(),t1=performance.now()
  const laptop=createLaptop({hands,mats},{environment,land,app,studio,sound:n=>sounds.push(n)}),t2=performance.now()
  document.body.append(laptop.root)
  const s={time:20,aim:0,weather:{day:1,cloud:0},phase:'ground',survived:4364,kills:37,infected:{horde:{wave:5}},base:null,x:62,z:51,yaw:.7,landAge:9,mapProgress:0,packProgress:0,health:76}
  const lab={T,laptop,app,s,lens,renderer,sounds,mats,colours,people,pictures,mat,fx:true,quality:'high',
    size(w=innerWidth,h=innerHeight){renderer.setSize(w,h,false);lens.resize(w,h,lab.quality);lab.aspect=w/h},
    night(on){s.weather.day=on?0:1;mat.uniforms.map.value=on?pictures.night:pictures.day;mat.uniforms.gain.value=on?.4:1},
    draw(dt=1/60){
      s.time+=dt;renderer.setRenderTarget(lens.target);renderer.clear();renderer.render(back,flat)
      laptop.render(renderer,lens,s,lab.aspect,dt,lab.fx);lens.show(s,0,lab.fx)
    },
    run(seconds,rate=60){for(let i=0;i<Math.round(seconds*rate);i++)lab.draw(1/rate)},
    live(){let last=performance.now();const f=t=>{lab.raf=requestAnimationFrame(f);lab.draw(Math.min(.09,(t-last)/1000));last=t};lab.raf=requestAnimationFrame(f)},
    still(){cancelAnimationFrame(lab.raf)}}
  lab.size()
  await laptop.build(renderer,lens)
  lab.times={land:t1-t0,create:t2-t1,build:performance.now()-t2}
  // The way main.js is meant to pass input on.
  const nd=e=>[e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2]
  addEventListener('mousemove',e=>laptop.pointer(...nd(e)));addEventListener('mousedown',e=>{laptop.pointer(...nd(e));laptop.down(e.button)});addEventListener('mouseup',e=>laptop.up(e.button))
  addEventListener('wheel',e=>laptop.wheel(Math.sign(e.deltaY)));addEventListener('keydown',e=>{lab.used=laptop.key(e)})
  addEventListener('resize',()=>lab.size())
  return lab
}
