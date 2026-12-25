import * as T from 'three'
import {canvas} from './mesh.js'
import {brighten,fieldArm} from './arms-rig.js'
import {bend,unbend,curveOf} from './lens.js'
import {createLaptopModel,grit,screen as panel} from './laptop-model.js'
import {screenLight} from './laptop-light.js'
import {createMotion,workGlove} from './laptop-motion.js'
import {keyFor} from './laptop-keys.js'
import {createOs,W,H,bar} from './laptop-os.js'
import {createPainter,drawValley} from './laptop-paint.js'
import {createMirror} from './laptop-mirror.js'

// The field laptop in the player's hands. Every menu of the game is a page on
// its screen. Like the map and the pack it is a small scene of its own, drawn
// over the world, and the player's own gloves work it.
const {min,max,abs,round,tan,atan,PI,exp}=Math
const V=T.Vector3
// Half the height of the view, one metre away. A long lens, as if leaning in.
const reach=.243,narrow=1.36

// Runs the camera of lens.js backwards, so that colours on the screen come out
// as they were picked, whatever the film curve does to the world around them.
const film=(()=>{
  const a=new T.Matrix3().set(.59719,.35458,.04823,.076,.90834,.01566,.0284,.13383,.83777)
  const b=new T.Matrix3().set(1.60475,-.53108,-.07367,-.10208,1.10813,-.00605,-.00327,-.07276,1.07602)
  return {a:a.invert(),b:b.invert()}
})()
const vertexShader='varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
const fragmentShader=`
  varying vec2 vUv;
  uniform sampler2D map,shot,arrow;
  uniform vec4 shotAt,pointAt;uniform float shotOn,wake,veil,peak;uniform mat3 filmA,filmB;
  vec3 encode(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));}
  vec3 decode(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
  vec3 toFilm(vec3 c){
    vec3 s=encode(clamp(c,0.,1.));
    float l=dot(s,vec3(.28,.58,.14));
    s=l+(s-l)/.82;s=(s+vec3(.016,.008,-.007))/vec3(1.028,1.022,1.);
    vec3 y=clamp(filmB*(decode(clamp(s,0.,1.))*peak),vec3(0.),vec3(.96));
    vec3 a=1.-.983729*y,b=.0245786-.432951*y,k=.000090537+.238081*y;
    return max(vec3(0.),filmA*((-b+sqrt(b*b+4.*a*k))/(2.*a)))*.6;
  }
  void main(){
    vec4 ui=texture2D(map,vUv,-.7);
    vec3 c=decode(ui.rgb);
    if(ui.a<.999){
      vec2 q=(vUv-shotAt.xy)/shotAt.zw;
      float down=length((q-vec2(.5,.09))*vec2(1.15,5.));
      vec3 room=mix(vec3(.012,.021,.017),vec3(.035,.055,.044),smoothstep(1.1,.1,length(q-vec2(.5,.62))))+vec3(.03,.04,.032)*smoothstep(1.,.2,down);
      if(shotOn>.5){vec4 f=texture2D(shot,q);vec3 lit=f.rgb*1.05;lit=lit*(1.+lit*.35)/(1.+lit);room=room*(1.-f.a)+lit;}
      c+=room*(1.-ui.a);
    }
    // A new page comes up out of the dark of the old one.
    float under=step(vUv.y,${(1-bar/H).toFixed(4)});
    c*=mix(1.,veil,under);
    vec2 p=(vUv-pointAt.xy)*pointAt.zw;p.y=1.+p.y;
    if(p.x>0.&&p.x<1.&&p.y>0.&&p.y<1.){vec4 a=texture2D(arrow,p);c=c*(1.-a.a)+a.rgb;}
    vec2 m=vUv-.5;
    // Backlight: never quite black, a little weaker towards the corners.
    c=(c+vec3(.0011,.0014,.0015))*(1.-.22*dot(m,m));
    gl_FragColor=vec4(toFilm(c)*wake,1.);
  }`

export function createLaptop({hands,mats},{environment=null,land,app,studio=null,sound=()=>{}}){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(2*atan(reach)*180/PI,1,.02,4)
  scene.environment=environment
  const lamp=screenLight(),model=createLaptopModel(lamp),freeL=workGlove(hands.freeL),motion=createMotion({freeL})
  scene.add(model.root)
  const key=new T.DirectionalLight(0xffecd1,2.1),sky=new T.HemisphereLight(0xe5f1ff,0x8f8165,1)
  key.position.set(-.34,.62,.12);key.target.position.set(0,-.08,-.42);key.castShadow=true
  key.shadow.mapSize.setScalar(1024);key.shadow.radius=2.2;key.shadow.bias=-.0006;key.shadow.normalBias=.0016
  Object.assign(key.shadow.camera,{left:-.34,right:.34,bottom:-.34,top:.34,near:.1,far:1.5})
  scene.add(key,key.target,sky)

  // ---- The screen
  const painter=createPainter(),os=createOs({app,sound,measure:painter.measure})
  os.studio=studio
  let scale=0,wall=null,drawn=-1,ready=false
  const sheet=document.createElement('canvas'),ctx=sheet.getContext('2d')
  painter.use(ctx)
  const map=new T.CanvasTexture(sheet)
  // Browsers hand a canvas to the graphics card at once, but take 17 ms for one
  // marked as sRGB. So it stays plain and the shaders decode it.
  map.colorSpace=T.NoColorSpace;map.anisotropy=16;map.premultiplyAlpha=true;map.minFilter=T.LinearMipmapLinearFilter
  const arrow=canvas(96,96,c=>{
    c.scale(1.5,1.5);c.lineJoin='round';c.beginPath()
    for(const [x,y] of [[5,4],[5,45],[15.5,35.5],[22.5,51],[30,47.6],[23.2,32.6],[37,32]])c.lineTo(x,y)
    c.closePath();c.shadowColor='#0009';c.shadowBlur=5;c.shadowOffsetY=2;c.lineWidth=6;c.strokeStyle='#0b110e';c.stroke();c.shadowColor='#0000';c.fillStyle='#fffaf0';c.fill()
  })
  arrow.premultiplyAlpha=true
  const uniforms={map:{value:map},shot:{value:studio?.texture??arrow},arrow:{value:arrow},shotAt:{value:new T.Vector4(0,0,1,1)},pointAt:{value:new T.Vector4(2,2,W/46,H/46)},
    shotOn:{value:0},wake:{value:0},veil:{value:1},peak:{value:.93},filmA:{value:film.a},filmB:{value:film.b}}
  const face=new T.PlaneGeometry(panel.w,panel.h),glassMat=new T.MeshStandardMaterial({color:0,roughness:.3,transparent:true,blending:T.AdditiveBlending,depthWrite:false,envMapIntensity:.62})
  const display=new T.Mesh(face,new T.ShaderMaterial({uniforms,vertexShader,fragmentShader})),glass=new T.Mesh(face,glassMat)
  // Fingerprints and dust only show in what the glass reflects.
  glassMat.onBeforeCompile=sh=>{
    sh.uniforms.grit={value:grit()}
    sh.vertexShader='varying vec2 vPane;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPane=uv;')
    sh.fragmentShader='uniform sampler2D grit;varying vec2 vPane;\n'+sh.fragmentShader
      .replace('#include <roughnessmap_fragment>',`vec4 g1=texture2D(grit,vPane*vec2(.9,.56)),g2=texture2D(grit,vPane*vec2(3.1,1.9)+.4);
        float smear=smoothstep(.4,.95,g1.a)*(.4+.6*g2.g);
        float roughnessFactor=roughness+.22*smear+g2.b*.1;`)
      .replace('#include <opaque_fragment>','outgoingLight*=.8+smear*.45+g2.b*.25;\n#include <opaque_fragment>')
  }
  for(const [m,z] of [[display,panel.z],[glass,panel.z+.015]]){m.position.set(0,panel.bottom+panel.h/2,z);m.frustumCulled=false;m.updateMatrix();m.matrixAutoUpdate=false;model.lid.add(m)}
  glass.renderOrder=2;glass.receiveShadow=true
  lamp.uniforms.glowMap.value=map;lamp.uniforms.glowSize.value.set(panel.w/100,panel.h/100)

  // ---- Gloves and sleeves
  const cloth=brighten(mats,1.5,null,0)
  for(const [name,m] of Object.entries(cloth))if(m.isMeshStandardMaterial)cloth[name]=lamp.light(m.clone(),null,'cloth')
  const arms=motion.gloves.map(g=>{
    const {side}=g,glove=freeL.clone(),sleeve=fieldArm(cloth,side)
    glove.scale.setScalar(motion.palm);glove.scale.x*=-side;sleeve.group.scale.setScalar(motion.palm)
    for(const part of glove.children){part.material=lamp.light(part.material.clone(),null,'cloth');part.material.color.multiplyScalar(1.8);part.matrixAutoUpdate=false}
    for(const part of [...glove.children,...sleeve.group.children]){part.frustumCulled=false;part.castShadow=part.receiveShadow=true}
    scene.add(glove,sleeve.group)
    return {g,glove,sleeve}
  })

  const mirror=createMirror(os)
  let held=null,booted=false,time=0,curve=0,poll=0,stamp='',studioAge=1,studioShadowAge=99,aspect=16/9,run=null,blink=0
  let shadowAge=99,lastLid=-9,lastP=-1,lastGloveSum=-9,wasBusy=false
  const runData={id:0,survived:0,kills:0,wave:0,base:'',x:0,z:0,yaw:0,health:100,down:false,phase:'',vehicle:false}
  const glowCorners=[[0,0],[1,0],[1,1],[0,1]]
  const at=new T.Vector2(0,0),seen={x:0,y:0,on:false},toScreen=new T.Matrix4(),fromScreen=new T.Matrix4(),place=new T.Matrix4()
  place.makeScale(panel.w,panel.h,100).setPosition(-panel.w/2,panel.bottom,panel.z)
  const a=new V(),b=new V()

  function paint(height){
    // Once it is being put away the screen keeps its last picture. What the
    // game does next, such as clearing the old result, is not for this page.
    if(held&&!motion.want)return held
    // As many pixels as the panel covers, and a few to spare for sharp type.
    const want=min(2,max(.8,round(height*.66*1.3/H*8)/8))
    if(want!==scale){
      scale=want;sheet.width=round(W*scale);sheet.height=round(H*scale);map.dispose();drawn=-1;wall=null
    }
    if(!wall){
      wall=document.createElement('canvas');wall.width=sheet.width;wall.height=sheet.height
      const c=wall.getContext('2d');c.scale(scale,scale);drawValley(c,land)
    }
    if(drawn===os.version)return held=os.layout()
    // Laying a page out may itself settle something, such as the end of a list.
    const page=os.layout();drawn=os.version
    painter.draw(ctx,scale,page,os,wall);map.needsUpdate=true
    return held=page
  }
  // Where the mouse is on the panel, from 0 to 1, y down.
  function aim(){
    const [x,y]=bend(at.x,at.y,curve)
    const high=tan(camera.fov*PI/360)
    a.set(0,0,0).applyMatrix4(toScreen);b.set(x*camera.aspect*high,y*high,-1).applyMatrix4(toScreen).sub(a)
    if(abs(b.z)<1e-6)return
    const t=-a.z/b.z,u=a.x+b.x*t,v=1-(a.y+b.y*t)
    seen.on=t>0&&u>=0&&u<=1&&v>=0&&v<=1
    seen.x=min(1,max(0,u));seen.y=min(1,max(0,v))
    if(seen.moved)motion.point(seen.x,seen.y)
  }
  const usable=()=>motion.want===1&&motion.body.wake>.35
  function track(){
    if(!usable()||!seen.moved)return
    os.move(seen.x*W,seen.y*H,seen.on)
  }
  function frame(){
    model.root.position.copy(motion.position);model.root.quaternion.copy(motion.quaternion)
    model.open(motion.lidAngle);model.root.updateMatrixWorld(true)
    fromScreen.multiplyMatrices(model.lid.matrixWorld,place);toScreen.copy(fromScreen).invert()
  }
  function view(next){
    aspect=next;camera.aspect=aspect;camera.fov=2*atan(reach*max(1,narrow/aspect))*180/PI
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
  }
  // Notice changes nobody told us about, a few times a second.
  function watch(s,dt){
    if(s?.time!==undefined){
      const h=s.infected?.horde
      runData.id=app.session?.me??0;runData.survived=s.survived??0;runData.kills=s.kills??0;runData.wave=h?.wave||0
      runData.base=s.base?.name??'';runData.x=s.x??0;runData.z=s.z??0;runData.yaw=s.yaw??0
      runData.health=s.health??s.vitals?.health??100;runData.down=!!s.down;runData.phase=s.phase;runData.vehicle=!!s.vehicle
      run=runData
    }
    poll-=dt;if(poll>0)return
    poll=.2;os.run=run
    const n=app.session,next=JSON.stringify([app.saved,app.notice,app.clock,app.profile,app.options,app.outcome,n&&[n.state,n.role,n.code,n.error,n.me,n.players?.map(p=>[p.id,p.name,p.look,p.ready,p.away,round((p.ping??0)/10)])],
      app.squad?.map(v=>[v.id,v.phase,v.down,round(v.health),!!v.vehicle]),run&&os.page==='pause'&&[round(run.survived),run.kills,run.wave,run.base,round(run.x),round(run.z)]])
    if(next!==stamp){stamp=next;os.touch()}
  }
  function lamps(dt){
    blink+=dt
    const n=app.session?.state,on=min(1,motion.progress*8),linking=n==='opening'||n==='joining'
    const set=(i,r,g,bl)=>model.lamps[i].setRGB(r*on,g*on,bl*on)
    set(0,.25,2.4,.7);set(4,.25,2.2,.7)
    if(os.battery.charging)set(1,.3,2.2,.7);else if(os.battery.level<.2)set(1,2.6,.4,.1);else set(1,2,1.2,.2)
    if(os.linked)set(2,.3,1.2,2.6);else if(linking&&blink%.5<.28)set(2,.3,1.2,2.6);else set(2,.03,.035,.03)
    if(now()-os.turned<.35&&blink%.11<.06)set(3,2.2,1.3,.3);else set(3,.03,.03,.025)
  }
  const now=()=>os.now
  function render(renderer,lens,s,ratio,dt,fx){
    const p0=motion.progress
    if(!motion.want&&p0<=0){lamp.uniforms.glowGain.value=0;shadowAge=99;return}
    dt=min(.1,max(0,dt||0));time+=dt
    watch(s,dt);view(ratio);curve=curveOf(s,fx)
    motion.step(dt);frame();aim();track()
    // The start-up waits for the lid.
    os.tick(os.booting&&motion.body.wake<.8?0:dt)
    const page=paint(lens.target.height)
    if(motion.want)mirror.sync()
    const wake=motion.body.wake,day=(s?.weather?.day??1)*(s?.phase==='cabin'?.72:1)
    const u=uniforms
    u.wake.value=wake;u.veil.value=os.booting?1:.12+.88*min(1,(os.now-(os.turned??-9))/.15)**.7
    u.peak.value=.8+.13*day
    const size=46
    u.pointAt.value.set((seen.moved?seen.x:.5)-5/W,1-(seen.moved?seen.y:.62)+4/H,W/size,H/size)
    // It hides while typing, like any other pointer.
    if(seen.typing||!seen.moved&&!os.outlined&&os.booting||os.outlined&&!seen.on)u.pointAt.value.x=3
    // The figures, on their own part of the screen.
    studioAge+=dt;studioShadowAge+=dt
    u.shotOn.value=page.shot&&studio?.texture?1:0
    if(page.shot){
      const o=page.shot
      u.shotAt.value.set(o.x/W,1-(o.y+o.h)/H,o.w/W,o.h/H)
      const turning=os.dragging==='turn'
      if(studio?.draw&&wake>.02&&(studioAge>1/30||turning)){
        studioAge=0
        const k=lens.target.height*.7/H,updateShadow=turning||studioShadowAge>=1/10
        if(updateShadow)studioShadowAge=0
        studio.draw(renderer,{width:round(o.w*k),height:round(o.h*k),time,figures:o.figures,updateShadow})
        u.shot.value=studio.texture
      }
    }
    // Light: outdoors by day, by night little more than the screen itself.
    const dark=1-day,glow=wake*(2.6+9*dark)
    lamp.uniforms.glowGain.value=glow;lamp.uniforms.glowInv.value.copy(toScreen)
    const ga=lamp.uniforms.glowAt.value
    for(let i=0;i<4;i++)ga[i].set(glowCorners[i][0],glowCorners[i][1],0).applyMatrix4(fromScreen)
    key.intensity=.16+2.04*day;sky.intensity=.26+.78*day;scene.environmentIntensity=.09+.46*day
    model.backlight.value=min(1,max(0,(dark-.25)*1.8))*min(1,wake*1.2)
    lamps(dt)
    const busy=motion.busy
    if(busy||wasBusy){model.press.set(motion.caps);model.pressed.needsUpdate=true;wasBusy=busy}
    const push=motion.finger.press.x*(1-motion.typing.x)
    model.surface.position.y=-.17-.045*max(0,push)
    for(const {g,glove,sleeve} of arms){
      glove.position.copy(g.position);glove.quaternion.copy(g.quaternion)
      for(const part of glove.children){part.morphTargetInfluences[0]=g.curl;part.morphTargetInfluences[1]=g.pinch;part.morphTargetInfluences[2]=g.flat}
      sleeve.follow(glove,false,null,g.elbow)
    }
    lens.defocus(motion.body.focus)
    shadowAge+=dt
    const g0=arms[0].g,g1=arms[1].g
    const gloveSum=g0.position.x+g0.position.y+g0.position.z+g1.position.x+g1.position.y+g1.position.z+g0.curl+g1.curl
    const active=dt===0||!ready||busy||abs(motion.lidAngle-lastLid)>1e-4||abs(p0-lastP)>1e-4||abs(gloveSum-lastGloveSum)>.003||motion.typing.x>.01||push>.01
    const shadowDue=dt===0||!ready||(active?shadowAge>=1/60:shadowAge>=1/12)
    const shadows=renderer.shadowMap,due=shadows.needsUpdate,wasAuto=shadows.autoUpdate
    shadows.autoUpdate=false;shadows.needsUpdate=shadowDue
    if(shadowDue){shadowAge=0;lastLid=motion.lidAngle;lastP=p0;lastGloveSum=gloveSum}
    renderer.setRenderTarget(lens.target);renderer.clearDepth();renderer.render(scene,camera)
    shadows.autoUpdate=wasAuto;shadows.needsUpdate=due
    ready=true
  }
  function open(page='home',{instant=false}={}){
    const shut=!motion.want
    os.skip();os.open(page)
    if(shut){
      if(motion.progress<.02&&page==='home'&&!booted&&!instant)os.start()
      if(!instant)sound('lidOpen')
    }
    booted=true;motion.want=1;poll=0;shadowAge=99;studioShadowAge=99
    if(instant)motion.snap(1)
    mirror.show(true);mirror.sync(true)
  }
  function close({instant=false}={}){
    if(motion.want&&!instant)sound('lidShut')
    motion.want=0;motion.calm();os.calm();os.skip();mirror.show(false)
    if(instant)motion.snap(0)
  }
  mirror.show(false)
  document.addEventListener('paste',e=>{
    if(motion.want&&os.typing&&os.paste(e.clipboardData?.getData('text')??''))e.preventDefault()
  })
  navigator.getBattery?.().then(cell=>{
    const read=()=>{Object.assign(os.battery,{level:cell.level,charging:cell.charging});os.touch()}
    read();cell.onlevelchange=cell.onchargingchange=read
  }).catch(()=>{})
  return {
    scene,camera,root:mirror.root,open,close,render,os,motion,model,
    get progress(){return motion.progress},
    // Whether it is wanted out. \`up\` is already the mouse button going up.
    get wanted(){return !!motion.want},
    get page(){return os.page},
    touch(){os.touch()},
    // The mouse in display space, -1 to 1, y up.
    pointer(x,y){
      if(!Number.isFinite(x+y))return
      if(at.x!==x||at.y!==y)seen.typing=false
      at.set(x,y);seen.moved=true
      if(ready){aim();track()}
    },
    down(button=0){
      if(!motion.want)return false
      if(os.booting){os.skip();return true}
      if(!usable())return false
      track()
      if(button===0){motion.click(true);sound('tap')}
      return os.down(button)
    },
    up(button=0){
      if(button===0)motion.click(false)
      if(!motion.want)return false
      return os.up(button)
    },
    wheel(d){return !!motion.want&&!!d&&os.wheel(Math.sign(d))},
    key(e){
      if(!motion.want)return false
      const code=e.code,used=os.key(e)
      if(!used)return false
      e.preventDefault?.()
      if(code==='Space')mirror.space()
      if(!e.repeat||typeof used==='string'){
        if(typeof used==='string'){seen.typing=true;if(motion.type(used))sound('key')}
        else if(keyFor(code)){motion.tap(keyFor(code));sound('key')}
      }
      mirror.sync()
      return true
    },
    // Where the middle of a widget is in the picture, -1 to 1, y up.
    project(id){
      const w=os.layout().live.find(o=>o.id===id)
      if(!w)return null
      const x=w.kind==='slide'?w.track.x+w.track.w*(w.value-w.spec.min)/(w.spec.max-w.spec.min):w.x+w.w/2
      a.set(x/W,1-(w.y+w.h/2)/H,0).applyMatrix4(fromScreen).project(camera)
      const [u,v]=unbend(a.x,a.y,curve)
      return {x:u,y:v}
    },
    prepare(renderer){
      model.root.updateMatrixWorld(true)
      return renderer.compileAsync?renderer.compileAsync(scene,camera):Promise.resolve(renderer.compile(scene,camera))
    },
    // Fonts, prints and the survey, before anyone opens it. Give it the renderer
    // and the lens and the shaders are ready as well.
    async build(renderer,lens){
      await Promise.all(['600 40px "Barlow Condensed"','500 24px Barlow','600 24px Barlow'].map(f=>document.fonts?.load?.(f).catch(()=>{})))
      model.reprint();os.touch()
      if(!renderer||!lens)return
      const was={lift:motion.want,page:os.page}
      motion.snap(1);render(renderer,lens,{aim:0,weather:{day:1}},16/9,0,true);motion.snap(was.lift);stamp=''
    },
    reset(){motion.snap(0);motion.calm();os.calm();os.open('home');mirror.show(false)}
  }
}
