import * as T from 'three'
import {Factory,finishes,fieldDome} from './arms-finish.js'
import {loadArsenal} from './arms-models.js'
import {gloves,fieldArm} from './arms-rig.js'
import {canvas} from './mesh.js'
import {applyWear} from './weapon-wear.js'
import {fieldLighting} from './weapon-light.js'
import {placeMagazine,seatTime} from './reload.js'
import {survivalKnife,moveKnife} from './knife-model.js'
import {fieldScope} from './weapon-scope.js'
import {createRailArms} from './ladder-grip.js'
import {stoneAxe} from './stone-axe.js'
import {survivalItemModel} from './models/survival-items.js'
import {huntingBow} from './models/bow-model.js'
import axeMap from './textures/axe.webp?inline'
import axeRelief from './textures/axe-relief.webp?inline'

const {PI,exp,sin,cos}=Math
const {smoothstep,lerp,damp}=T.MathUtils
const band=(t,a,b,c,d)=>smoothstep(t,a,b)*(1-smoothstep(t,c,d))
const TAU=PI*2
const SWIM_SWAP=.42

// Closed periodic Catmull-Rom evaluation over [xMag, y, z, yawOut, pitch, inRoll, curl].
function evalCycle(keys,u,out){
  const n=keys.length
  const s=((u%1)+1)%1*n
  const i=Math.floor(s),t=s-i,t2=t*t,t3=t2*t
  const k0=keys[(i-1+n)%n],k1=keys[i%n],k2=keys[(i+1)%n],k3=keys[(i+2)%n]
  for(let j=0;j<7;j++){
    const a=k0[j],b=k1[j],c=k2[j],d=k3[j]
    out[j]=.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t2+(3*b-a-3*c+d)*t3)
  }
}

// Forward breaststroke: sleek hydrodynamic forward glide -> decisive palm-out catch ->
// wide heart-shaped power pull (gloves clearly visible sweeping water!) -> smooth inward scoop -> shoot.
// Tuple: [xMag(cm), y(cm), z(cm), yawOut(rad), pitch(rad), inRoll(rad), curl(0..1)]
const BREAST_KEYS=[
  [12.0,-12.5,-44.0,-.38,-.06, .52,.26],
  [11.5,-11.0,-47.5,-.34,-.12, .38,.28],
  [19.5,-13.0,-43.0,-.14,-.14,-.68,.38],
  [27.5,-15.5,-36.5, .02,-.18,-.78,.46],
  [23.5,-18.0,-33.5,-.16,-.10, .44,.36],
  [15.0,-16.5,-37.5,-.40, .02, .64,.28]
]

// Sprint front-crawl (alternating arms 180 deg apart): lateral over-water recovery arc ->
// clean knife-edge spear entry ahead -> deep cupped catch -> forceful underwater sweep -> side exit.
const CRAWL_KEYS=[
  [29.5,-10.0,-31.5,-.12,-.02,-.36,.26],
  [19.5, -5.0,-42.5,-.32,-.14,-.46,.28],
  [13.0,-10.5,-47.5,-.38,-.26,-.38,.36],
  [18.5,-18.0,-40.5,-.22,-.32, .16,.48],
  [26.5,-22.0,-32.0,-.06,-.18, .12,.38],
  [31.0,-16.5,-27.5,-.02,-.04,-.22,.28]
]

function combustion(sparks=true){
  const map=canvas(256,256,c=>{
    const g=c.createRadialGradient(128,128,2,128,128,126)
    for(const [n,v] of [[0,'#fffce6'],[.14,'#ffe885fb'],[.29,'#ffae45c4'],[.53,'#fe670445'],[1,'#ef430100']])g.addColorStop(n,v)
    c.fillStyle=g;c.fillRect(0,0,256,256)
    if(!sparks)return
    c.translate(128,128)
    for(let i=0;i<61;i++){
      c.rotate(PI*.329)
      c.fillStyle='#ffb55031';c.beginPath();c.moveTo(-9,0);c.lineTo(0,45+sin(i*11.3)*74);c.lineTo(5,0);c.fill()
    }
  })
  const flash=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  return flash
}

// Capture each case's launch transform at ejection. Its trajectory then
// continues independently of recoil, sway and the reciprocating action.
function ejection(scene,mats){
  const k=new Factory(mats),origin=new T.Vector3()
  k.tube(0xc79246,0,0,0,.5,2.55)
  k.tube(0x82592b,-1.31,0,0,.44,.16)
  k.tube(0xb58949,-1.48,0,0,.56,.19)
  k.tube(0x25190e,1.29,0,0,.41,.035)
  const source=k.bake(),cases=[]
  k.tube(0x972a1f,.16,0,0,.963,5.81,'s',18,.941,'plastic')
  k.tube(0xbf924a,-2.367,0,0,.973,1.404)
  k.tube(0x97682d,-3.101,0,0,1.052,.224)
  k.tube(0x1c140f,3.091,0,0,.867,.055)
  const shell=k.bake()
  for(let i=0;i<4;i++){
    const mesh=new T.Group()
    mesh.add(source.clone(),shell.clone())
    mesh.visible=false
    scene.add(mesh)
    cases.push({mesh,v:new T.Vector3()})
  }
  let index=0,last=0,previous=''
  return function(dt,age,bore,id,time,scoped=false){
    const delay=id==='shotgun'?.298:id==='scout'?.391:0
    const fired=delay?previous===id&&last<delay&&age>=delay&&age<delay+.125:age<last&&age<.08
    if(fired&&id!=='knife'&&!scoped){
      const c=cases[index++%cases.length]
      const heavy=id==='shotgun',small=id==='usp'||id==='mp5'
      origin.set(id==='ak'?10:id==='scout'?2.8:6,1.42,1.62)
      c.mesh.position.copy(bore.localToWorld(origin))
      c.mesh.children[0].visible=!heavy;c.mesh.children[1].visible=heavy
      c.mesh.scale.set(heavy?.01:small?.009:id==='scout'?.017:.014,.01,.01)
      c.mesh.visible=true
      c.v.set(2.15+.38*sin(46*time),2.61+.68*cos(27*time),.07+.54*sin(18*time))
      c.age=0
    }
    last=age;previous=id
    for(const c of cases){
      if(!c.mesh.visible)continue
      if(scoped){c.mesh.visible=false;continue}
      c.age+=dt
      c.v.y-=dt*9.81
      c.mesh.position.addScaledVector(c.v,dt)
      c.mesh.rotation.set(5*c.age,24*c.age+1.4,36*c.age)
      c.mesh.visible=c.age<.32&&c.mesh.position.x<.81
    }
  }
}

// Tool coordinates are metres. The stitched fist wraps its local X axis
// with the thumb toward +X. Mirror the back of the glove for a left hand.
function toolGrip(source,name,left=false){
  const hand=source.clone()
  hand.name=name
  hand.userData.wrist=source.userData.wrist.clone()
  hand.scale.set(.01,.01,left?-.01:.01)
  hand.quaternion.set(.5,.5,.5,.5)
  for(const part of hand.children)part.name=name+' glove'
  return hand
}
function chainsaw(model,fist){
  const root=new T.Group(),left=toolGrip(fist,'Front wrap grip',true),right=toolGrip(fist,'Rear throttle grip')
  root.name='Two-handed chainsaw'
  // The wrap runs across Z, the trigger slopes up toward the motor.
  // Pivot around the front bar so pressure on the cut lifts the nose.
  model.position.set(.085,-.271,0)
  left.position.set(0,0,-.043)
  left.rotation.set(0,-PI/2,PI/2,'ZXY')
  left.rotateX(.15)
  right.position.set(-.231,-.145,0)
  right.rotation.set(.24,0,.64,'ZXY')
  root.add(model,left,right)
  root.scale.setScalar(.84)
  function update(s,m){
    const press=band(s.fireAge??1,0,.19,.35,.61),buzz=press*sin(m.time*137)
    root.position.set(-.009+.038*press+.002*buzz,-.056+m.bob+.017*press,-.569-.114*press)
    root.rotation.set(-.54+.012*buzz,PI/2+1.019-.439*press,.39+.11*press+.006*buzz,'YZX')
  }
  return {root,left,right,update}
}
function resinTorch(model,fist,ember){
  const root=new T.Group(),left=toolGrip(fist,'Torch grip',true)
  root.name='Lit resin torch'
  model.rotation.z=PI/2
  model.position.set(.045,.065,0)
  const fire=new T.Group(),glow=combustion(false)
  fire.name='Resin flame'
  fire.position.y=.328
  glow.scale.setScalar(.36)
  glow.position.y=.065
  const flame=new T.LatheGeometry([[0,0],[.028,.022],[.032,.052],[.023,.082],[.014,.111],[.009,.135],[.005,.16],[0,.18]]
    .map(([r,y])=>new T.Vector2(r,y)),10)
  const colors=[],p=flame.attributes.position
  for(let i=0;i<p.count;i++){
    const h=p.getY(i)/.18
    colors.push(1,.86-.76*h,.36*(1-h)**3)
  }
  flame.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const rest=p.array.slice()
  p.setUsage(T.DynamicDrawUsage)
  const tongues=[0xffb578,0xffdf9e,0xfffce6].map((color,i)=>{
    const mesh=new T.Mesh(flame,new T.MeshBasicMaterial({color,toneMapped:false,vertexColors:true,
      transparent:true,opacity:.78,depthWrite:false,blending:T.AdditiveBlending}))
    mesh.position.set((i-1)*.017,0,.013*i)
    fire.add(mesh)
    return mesh
  })
  fire.add(glow)
  root.add(model,left,fire)
  function update(s,m,brace){
    const t=m.time,flicker=1+.085*sin(22*t)+.055*sin(39*t+.4)
    root.position.set(-.254*m.width,-.191+m.bob,-.519)
    root.rotation.set(-.26,.11,.149+.034*sin(2*t))
    if(brace){
      // Follow the balancing hand but keep the burning end clear of
      // the return stroke. Extend the wrapped grip on a shove.
      root.position.x+=brace[0]*m.width*(brace[0]<0?1.28:.42)
      root.position.y+=brace[1]*.77
      root.position.z+=brace[2]*.82
      root.rotation.z+=brace[6]*.36+Math.max(0,-brace[0])*2.5
      root.rotation.x-=brace[3]*.5
    }
    fire.quaternion.copy(root.quaternion).invert()
    // A wave travels up the flame from the wrap. Both lower rings
    // stay planted even as the tip breaks to one side.
    for(let i=0;i<p.count;i++){
      const h=p.getY(i)/.18
      p.setX(i,rest[3*i]+h*h*(.026*sin(16*t-6*h)+.015*sin(33*t-9*h)))
    }
    p.needsUpdate=true
    for(let i=0;i<tongues.length;i++){
      const tongue=tongues[i],r=.96-i*.16
      tongue.scale.set(r,(i===1?1:.65)*flicker+.14*sin(t*17+i*2),r)
      tongue.rotation.set(.105*sin(t*13+i),0,.115*sin(t*9+i)+.06*(1-i))
    }
    glow.material.opacity=.46*flicker
    ember.color.setHex(0xff8b36)
    ember.distance=1.24;ember.decay=2
    ember.intensity=.66*flicker
  }
  return {root,left,update}
}

export async function createArms(rig,world){
  const loader=new T.TextureLoader()
  const axeMaps=Promise.all([axeMap,axeRelief].map(url=>loader.loadAsync(url)))
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(61,16/9,.014,3.4)
  scene.environment=fieldDome()
  const fill=new T.HemisphereLight(0xe6f0ff,0xa0957e,1.56)
  const key=new T.DirectionalLight(0xffe4bd,3.1)
  const rim=new T.DirectionalLight(0xe5eaff,.79)
  rim.position.set(-.38,.27,.74)
  rim.intensity=1.08
  const light=new T.PointLight(0xffaa4c,0,.82)
  // Keep this light in the hand scene even when its prop is hidden.
  const ember=new T.PointLight(0xff8b36,0,.92)
  key.target.position.set(0,-.103,-.425)
  key.castShadow=true
  key.shadow.mapSize.setScalar(768)
  key.shadow.normalBias=.00056
  key.shadow.bias=-.00009
  key.shadow.radius=1.18
  Object.assign(key.shadow.camera,{left:-.55,right:.55,bottom:-.55,top:.55,near:.04,far:3.1})
  key.shadow.camera.updateProjectionMatrix()
  scene.add(key,key.target,fill,rim,ember,light)
  const mats=finishes(),arsenal=loadArsenal(mats),hands=gloves(mats)
  const knife=survivalKnife(mats,hands)
  arsenal.knife=knife
  // The world, pack and hand cameras share the two sheets. Only the
  // material on the player's hand projects the field shadow atlas.
  const [map,relief]=await axeMaps
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=relief.anisotropy=8
  const axeFinish=new T.MeshStandardMaterial({map,vertexColors:true,bumpMap:relief,
    roughnessMap:relief,bumpScale:1.22,roughness:1,metalness:0,envMapIntensity:.36})
  const axe=stoneAxe(axeFinish),heldAxe=axe.clone()
  heldAxe.material=mats.axe=axeFinish.clone()
  knife.axeModel=new T.Group().add(heldAxe)
  // Keep a clean local pose for loot. All clones share the source texture
  // and geometry buffers, without following the first-person shadow camera.
  const pickupModels=new Map(),pickupMaterials=new Map()
  pickupModels.set('axe',new T.Group().add(axe))
  for(const [key,weapon] of Object.entries(arsenal)){
    const model=weapon.main.clone()
    model.traverse(node=>{
      if(!node.isMesh)return
      if(!pickupMaterials.has(node.material))pickupMaterials.set(node.material,node.material.clone())
      node.material=pickupMaterials.get(node.material)
      node.receiveShadow=true
    })
    const center=new T.Box3().setFromObject(model).getCenter(new T.Vector3())
    model.position.copy(center).negate()
    const object=new T.Group()
    object.add(model);object.scale.setScalar(.01)
    object.name=key+' pickup'
    pickupModels.set(key,object)
  }
  const pickup=id=>pickupModels.get(id)?.clone()
  const eject=ejection(scene,mats),lighting=fieldLighting(scene,mats,world)
  applyWear(arsenal,mats)
  const left=fieldArm(mats,-1),right=fieldArm(mats,1)
  const tools={},motion={},elbowL=new T.Vector3(),elbowR=new T.Vector3()
  let heldTool
  function handTool(id,state,build){
    if(!tools[id]){
      const model=state.supplies?.model?.({id})??survivalItemModel(id)
      tools[id]=build(model,knife.right,ember)
      tools[id].root.visible=false
      scene.add(tools[id].root)
    }
    return tools[id]
  }
  function carryTool(id,state,build,brace){
    const tool=heldTool=handTool(id,state,build)
    tool.root.visible=true
    tool.update(state,motion,brace)
    tool.root.position.x+=motion.sway
    tool.root.updateMatrixWorld()
    elbowL.set(id==='chainsaw'?-.412:-.34,-.4,-.13)
    if(id==='torch'){
      ember.position.set(0,.387,.019).applyMatrix4(tool.root.matrixWorld)
      if(brace){elbowL.x+=brace[0]*.45;elbowL.y+=brace[1];elbowL.z+=brace[2]*.65}
    }
    left.follow(tool.left,false,null,elbowL,null,.52,true)
    if(tool.right)right.follow(tool.right,false,null,elbowR.set(.36,-.32,-.055),null,-.52,true)
  }
  let railArms
  const origin=new T.Group(),bore=new T.Group(),free=new T.Group(),chute=new T.Group()
  const flash=combustion()
  const scope=fieldScope(scene)
  scene.add(left.group,right.group,origin,free,chute)
  origin.add(bore)
  bore.scale.setScalar(.01);free.scale.setScalar(.01)
  bore.rotation.y=PI*.5
  bore.add(flash)
  chute.add(rig.root)
  free.add(hands.freeL,hands.freeR)
  rig.attach(hands.holdL,hands.holdR)
  const shadow=object=>object.traverse(child=>{
    if(child.isMesh&&!child.material.transparent)child.castShadow=child.receiveShadow=true
  })
  const bow=huntingBow(mats)
  shadow(bow.root)
  bow.root.visible=false
  scene.add(bow.root)
  const freezeChildren=root=>{
    for(const child of root.children){
      if(child.isMesh){child.updateMatrix();child.matrixAutoUpdate=false}
    }
  }
  for(const o of [left.group,right.group,free,chute,knife.main,knife.right,knife.left]){shadow(o);freezeChildren(o)}
  for(const g of [hands.freeL,hands.freeR,hands.holdL,hands.holdR])freezeChildren(g)
  for(const weapon of Object.values(arsenal)){
    if(weapon===knife)continue
    shadow(weapon.main)
    freezeChildren(weapon.main)
    if(weapon.mag)freezeChildren(weapon.mag)
    if(weapon.bolt)freezeChildren(weapon.bolt)
  }
  for(const g of [hands.ak,hands.usp,hands.mp5]){
    for(const part of [g.left,g.right,g.reloadSupport]){shadow(part);freezeChildren(part)}
  }
  for(const o of [key,key.target,fill,rim,scope.mesh].filter(Boolean)){o.updateMatrix()}
  const palmTarget=new T.Vector3(),wristOffset=new T.Vector3()
  const swimWrist=new T.Vector3(),swimShoulder=new T.Vector3(),swimBack=new T.Vector3(),swimElbow=new T.Vector3()
  const poseB=new Float32Array(7),poseC=new Float32Array(7)
  const lastKeyPos=new T.Vector3(1e9,1e9,1e9)
  let lastAge=9,sideways=0,twist=0,climb=0
  let active,grip,id,aspect=16/9,walk=0,swayH=0,swayV=0
  let armsHidden=false,armsPhase='',armsTime=0,armsBusy=true,lastShadowTime=-1,lastShadowQuality='',lastLower=0,shadowForce=true
  function resize(a){camera.aspect=aspect=a;camera.updateProjectionMatrix()}
  function switchTo(next){
    if(next===id)return
    shadowForce=true
    if(active===knife){
      bore.remove(knife.main,knife.right);scene.remove(knife.left)
    }else if(active)bore.remove(active.main,grip.left,grip.right,grip.reloadSupport)
    id=next
    active=arsenal[id]
    if(active===knife){
      bore.add(knife.main,knife.right);scene.add(knife.left)
      flash.visible=false;light.intensity=0
      return
    }
    grip=hands[id]??hands.ak
    grip.reloadSupport.visible=false
    bore.add(active.main,grip.left,grip.right,grip.reloadSupport)
    flash.position.set(active.length+3,0,0)
  }
  function update(dt,state,flare){
    if(heldTool)heldTool.root.visible=false
    light.intensity=ember.intensity=0
    knife.main.visible=true
    const {phase='ground',weapon='ak',time=0,phaseTime=1,inspect=0,landAge=10,aim=0,fireAge=1,reload=-1,draw=1,move=0,sprint=0,swayX=0,swayY=0,pitch=0,fov=69}=state
    const swimBlend=phase==='ground'?T.MathUtils.clamp(state.swimBlend??(state.swimming?1:0),0,1):0
    const swimHands=phase==='ground'&&swimBlend>=SWIM_SWAP
    const released=phase==='fall'&&!!state.cutaway
    const exiting=phase==='fall'&&!released&&phaseTime<.21
    const folding=released&&phaseTime<.175&&state.releaseOpen>.03
    const cabin=phase==='cabin'||exiting,tethered=phase==='chute'||folding,flying=phase==='fall'&&!exiting&&!folding
    const field=tethered||state.ladder?fov:61-aim*5
    if(camera.fov!==field||railArms?.root.visible&&!state.ladder){camera.fov=field;camera.updateProjectionMatrix()}
    if(railArms)railArms.root.visible=false
    lighting.update(state,key,fill,rim)
    // Sun and fill already follow the valley. The hand camera owns
    // its own panorama and rim, so shade those under rock as well.
    const dark=phase==='ground'?smoothstep(state.mineDepth||0,.18,.92):0
    if(dark){
      scene.environmentIntensity*=1-dark*(state.lit?.79:.985)
      rim.intensity*=1-dark*(state.lit?.43:.98)
      if(flare?.intensity&&world?.camera){
        ember.position.copy(flare.position).applyMatrix4(world.camera.matrixWorldInverse)
        ember.color.copy(flare.color)
        ember.distance=flare.distance;ember.decay=flare.decay
        ember.intensity=flare.intensity*dark
      }
    }
    hands.freeL.visible=hands.freeR.visible=true
    free.visible=flying||swimHands
    chute.visible=tethered
    origin.visible=!tethered&&!flying&&!swimHands
    knife.left.visible=origin.visible
    left.group.visible=right.group.visible=true
    if(phase!==armsPhase){armsPhase=phase;shadowForce=true}
    armsTime=time
    armsBusy=flying||swimHands||tethered||fireAge<.6||reload>=0||inspect>.001||draw<.99||move>.05||Math.abs(swayX)>.02||Math.abs(swayY)>.02
    armsBusy||=weapon==='knife'&&(fireAge<.94||state.blocking||state.blockBlend>.001||state.charging||
      state.charge>0||state.parryFlash>0||state.shoveAge<.44)
    const throughGlass=scope(weapon==='scout'&&phase==='ground'&&!swimHands?aim:0,aspect)
    armsHidden=throughGlass
    if(flying){
      const dive=state.dive||0
      hands.flex(.13+.07*cos(time*5.91)+.51*dive)
      const lift=released?1-smoothstep(phaseTime,.165,.42):1-smoothstep(phaseTime,.05,.54)
      for(const [g,sign] of [[hands.freeL,-1],[hands.freeR,1]]){
        const flutter=sin(time*6.2+sign*1.7)+.38*sin(time*15.43)
        g.position.set(sign*(28.2-8.8*dive+1.62*flutter)*Math.min(1,aspect/1.62),-14.5-lift*20+1.34*flutter-4.6*dive,-33.48-6.3*dive+1.87*cos(time*4.11+sign))
        g.rotation.set(.24+.05*flutter-.42*dive,PI*.5+sign*(.38-.55*dive),.22+flutter*.09+.38*dive,'YXZ')
      }
      left.follow(hands.freeL,true);right.follow(hands.freeR,true)
      return
    }
    if(swimHands){
      flash.visible=false;light.intensity=0
      swayH=damp(swayH,swayX,10,dt);swayV=damp(swayV,swayY,10,dt)
      const width=Math.min(1,aspect/1.61)
      const raise=smoothstep(swimBlend,SWIM_SWAP,1)
      const enterDrop=(1-raise)*28,enterBack=(1-raise)*8
      const swimPhase=state.swimPhase??time*5
      const swimSpeed=T.MathUtils.clamp(state.swimSpeed??0,0,1)
      const swimSprint=T.MathUtils.clamp(state.swimSprint??0,0,1)
      const swimFwd=T.MathUtils.clamp(state.swimForward??0,-1,1)
      const swimStrafe=T.MathUtils.clamp(state.swimStrafe??0,-1,1)
      const swimTurn=T.MathUtils.clamp(state.swimTurn??0,-1,1)
      const backWeight=T.MathUtils.clamp(-swimFwd,0,1)*(1-swimSprint)
      const moveWeight=Math.max(swimSpeed,swimSprint)
      const uBase=((swimPhase/TAU)%1+1)%1
      let curlL=.22,curlR=.22
      for(let sIdx=0;sIdx<2;sIdx++){
        const sign=sIdx===0?-1:1
        const g=sign<0?hands.freeL:hands.freeR
        const arm=sign<0?left:right
        // 1. Calm buoyant figure-8 sculling when treading water (palms angled downward-sideways sculling water).
        const ta=swimPhase+(sign<0?0:.85)
        const tx=23.5+4.2*sin(ta)
        const ty=-15.5+1.8*cos(ta*2)-1.2*sin(ta)
        const tz=-37.5-2.8*cos(ta)
        const tYaw=-.28+.15*sin(ta)
        const tPitch=-.06+.09*cos(ta)
        const tInRoll=.06-.46*cos(ta)
        const tCurl=.30+.10*(.5+.5*cos(ta))
        // 2. Forward breaststroke (sleek glide -> wide outward catch -> heart sweep -> chest scoop).
        const uB=backWeight>.01?((1-uBase)+.5)%1:uBase
        evalCycle(BREAST_KEYS,uB+(sign<0?0:.014),poseB)
        // Backward push-away adaptation: wider stance, palms angled forward pushing water away.
        if(backWeight>.001){
          poseB[0]=lerp(poseB[0],poseB[0]*1.04+3.5,backWeight)
          poseB[1]=lerp(poseB[1],poseB[1]-1.2,backWeight)
          poseB[2]=lerp(poseB[2],poseB[2]+2.5,backWeight)
          poseB[4]=lerp(poseB[4],poseB[4]+.22,backWeight)
          poseB[5]=lerp(poseB[5],-poseB[5]*.55,backWeight)
        }
        // 3. Sprint front-crawl (alternating over-water spear reach & deep underwater sweep).
        evalCycle(CRAWL_KEYS,uBase+(sign<0?0:.5),poseC)
        // Smooth blend: tread -> breaststroke -> sprint front-crawl.
        const sx=lerp(lerp(tx,poseB[0],moveWeight),poseC[0],swimSprint)
        const sy=lerp(lerp(ty,poseB[1],moveWeight),poseC[1],swimSprint)
        const sz=lerp(lerp(tz,poseB[2],moveWeight),poseC[2],swimSprint)
        const sYaw=lerp(lerp(tYaw,poseB[3],moveWeight),poseC[3],swimSprint)
        const sPitch=lerp(lerp(tPitch,poseB[4],moveWeight),poseC[4],swimSprint)
        const sInRoll=lerp(lerp(tInRoll,poseB[5],moveWeight),poseC[5],swimSprint)
        const sCurl=lerp(lerp(tCurl,poseB[6],moveWeight),poseC[6],swimSprint)
        // Strafe & turning water resistance bias + subtle view-sway drag.
        const leadStrafe=swimStrafe*sign
        const xCm=(sign*sx-swimTurn*2.8-swayH*1.8+leadStrafe*2.2*sign)*width
        const yCm=sy-enterDrop-swayV*1.2-swimTurn*sign*1.4+sin(time*2.1+sign*.5)*.45
        const zCm=sz+enterBack-leadStrafe*1.8
        g.position.set(xCm,yCm,zCm)
        // Local +X points fingers forward (-Z after yaw = PI/2), +Y is dorsal.
        // 'YZX' applies yaw -> pitch -> axial forearm pronation roll cleanly with zero wrist kink.
        const handYaw=PI*.5-sign*(sYaw+leadStrafe*.10)-swimTurn*.08
        const handPitch=sPitch-(1-raise)*.24-swayV*.04
        const handRoll=sign*sInRoll-swimTurn*.14
        g.rotation.set(handRoll,handYaw,handPitch,'YZX')
        if(sign<0)curlL=sCurl;else curlR=sCurl
        // Wide outboard anatomical elbows (matching Blackpine's sleek freefall sleeve geometry):
        // forearms exit cleanly toward bottom-outer viewport edges, with automatic wrist-bend cap!
        g.updateWorldMatrix(true,false)
        swimWrist.copy(g.userData.wrist).applyMatrix4(g.matrixWorld)
        swimBack.set(-1,0,0).transformDirection(g.matrixWorld).normalize()
        swimShoulder.set(
          sign*Math.max(.46,Math.abs(swimWrist.x)+.22),
          Math.min(-.38,swimWrist.y-.22),
          Math.max(-.12,swimWrist.z+.22)
        ).sub(swimWrist).normalize()
        const bend=swimShoulder.angleTo(swimBack)
        const align=bend>.38?Math.min(.88,(bend-.32)/bend):0
        swimElbow.copy(swimShoulder).lerp(swimBack,Math.max(.28,align)).normalize().multiplyScalar(.34).add(swimWrist)
        arm.follow(g,false,null,swimElbow,null,-handRoll)
      }
      hands.flexEach(curlL,curlR)
      eject(dt,10,bore,id||'knife',time)
      return
    }
    if(tethered){
      chute.matrixAutoUpdate=false
      if(state.chutePose)chute.matrix.copy(state.chutePose)
      else chute.matrix.makeRotationX(-pitch)
      chute.matrixWorldNeedsUpdate=true
      if(folding)rig.update({...state,open:state.releaseOpen*(1-smoothstep(phaseTime,0,.175))},aspect,field)
      else rig.update(state,aspect,field)
      left.follow(hands.holdL,true,rig.root);right.follow(hands.holdR,true,rig.root)
      return
    }
    switchTo(weapon??'knife')
    const {mag,bolt,grip:holdAt,slot,eye}=active
    const pistol=id==='usp'
    const stow=Math.max(state.stow||0,swimBlend>0?smoothstep(swimBlend,0,SWIM_SWAP):0)
    const rail=state.ladder&&stow>.71&&state.build?.pieces.get(state.ladder.id)
    if(rail){
      origin.visible=knife.left.visible=flash.visible=false;light.intensity=0
      armsBusy=true
      railArms??=createRailArms(scene,hands.holdR,left,right)
      railArms.update(state,world.camera,rail,stow)
      camera.projectionMatrix.copy(world.camera.projectionMatrix)
      camera.projectionMatrixInverse.copy(world.camera.projectionMatrixInverse)
      return
    }
    if(state.stow>.95){
      origin.visible=knife.left.visible=left.group.visible=right.group.visible=flash.visible=false
      light.intensity=0
      return
    }
    const dip=exiting?smoothstep(phaseTime,0,.21):Math.max(1-draw,stow)
    const hip=1-aim
    const kick=exp(-fireAge*20)*cos(fireAge*24)
    // No two shots push alike, and a burst walks the gun back into the shoulder.
    if(fireAge<lastAge-.001&&fireAge<.05&&weapon!=='knife'){sideways=Math.random()*2-1;twist=Math.random()*2-1;climb=Math.min(1,climb+(1-climb)*.24)}
    lastAge=fireAge;climb*=exp(-dt*(fireAge>.16?7:2.2))
    const shake=exp(-fireAge*13)*sin(fireAge*58)
    const settle=band(reload,0,.236,.752,1)
    const release=band(reload,.025,.166,.761,.939)
    // Lift and cant the gun, then let the whole assembly settle on contact.
    const sinceSeat=reload-seatTime[id]
    const tap=sinceSeat<0?0:exp(-sinceSeat*32)*sin(sinceSeat*94)
    const rack=state.ammo?.[id]===0?band(reload,.772,.847,.862,.93):0
    const sway=hip
    // Follow the planted feet. Isolated weapon previews have no player clock.
    walk=state.bob??(walk+dt*move*(10.27+sprint*3.01))
    swayH=damp(swayH,swayX,16,dt);swayV=damp(swayV,swayY,16,dt)
    const stride=-move*cos(walk-.22),step=move*cos(walk*2-1.38)
    const width=Math.min(1,aspect/1.61)
    const impact=exp(-landAge*7)*sin(landAge*21)
    const torch=state.torchLit&&phase==='ground'&&aim<.05&&reload<0&&!state.skinning&&!state.ladder
    if(state.bow||state.axe==='chainsaw'||torch){
      motion.time=time;motion.width=width
      motion.bob=.003*sin(1.7*time)-.009*step-.008*swayV-.064*impact-.46*dip-.042*sprint
      motion.sway=.009*(stride+swayH)
    }
    if(active===knife){
      if(state.bow||state.axe==='chainsaw'){
        origin.visible=knife.main.visible=knife.left.visible=false
        if(state.bow){
          heldTool=bow
          armsBusy||=state.pull>0
          bow.root.visible=true
          bow.update(state,motion)
          bow.root.position.x+=motion.sway
          bow.root.updateMatrixWorld()
          bow.follow(left,right)
        }else carryTool('chainsaw',state,chainsaw)
        eject(dt,10,bore,id,time)
        return
      }
      state.harvest?.tool?.(knife)
      const brace=moveKnife(knife,origin,state,{width,step,stride,dip:dip+stow*.42,cabin,swayH,swayV,impact,torch},left,right)
      if(torch){
        knife.left.visible=false
        carryTool('torch',state,resinTorch,brace)
      }
      eject(dt,10,bore,id,time)
      return
    }
    if(throughGlass)left.group.visible=right.group.visible=origin.visible=false
    const pump=id==='shotgun',boltAction=id==='scout'
    const punch=pump?1.69:boltAction?1.34:id==='mp5'?.61:id==='carbine'?.76:1
    origin.position.set(
      (hip*(pistol?10.15:15.34)*width+sway*(stride*1.25+swayH*1.06+sin(time*1.81)*.17)-settle*(pistol?4.82:5.54)+dip*4-sprint*1.76+kick*sideways*.3*(.35+.65*hip))*.01,
      (lerp((pistol?-11.43:-14.44)-(cabin?2.3:0),-eye,aim)+sway*(.22*sin(time*2.03)-step*.83-swayV*.77)+settle*(pistol?9.3:9.1)+tap*.91+kick*.55+shake*.12*punch-climb*.22*hip-dip*32-stow*14-sprint*2.1-impact*8)*.01,
      ((pistol?-39:boltAction?-33:-29.45)+aim*(pistol?4.1:boltAction?10.4:2.8)+kick*2.92*punch+climb*(1.25*hip+.5)-settle*(pistol?6.6:8.4)+dip*3.77+sprint*2.3)*.01)
    origin.rotation.set(
      hip*((cabin?-.139:.025)+swayV*.026+step*.012)+kick*(pistol?.124:.058)*punch-dip*.69+settle*(pistol?.142:.211)+tap*.019-sprint*.16-impact*.18+climb*.012*hip,
      hip*((cabin?.34:pistol?.181:.212)-swayH*.043-stride*.018)+settle*(pistol?.725:.61)+sprint*.57+kick*sideways*.011*(.3+.7*hip),
      hip*(.033+stride*.018-swayH*.019+(cabin?.117:0))-settle*(pistol?.34:.39)+dip*.67+kick*(.028+twist*.034*(.4+.6*hip))+shake*twist*.012-sprint*.43,'YXZ')
    if(inspect>.0001){
      // Ease the receiver across the light while keeping both hands on it.
      const f=smoothstep(inspect,0,1),rock=sin(time*1.8)*.07
      origin.position.x=lerp(origin.position.x,pistol?.054:.108,f)
      origin.position.y=lerp(origin.position.y,pistol?-.021:-.042,f)
      origin.position.z=lerp(origin.position.z,(pistol?-.26:-.428)/Math.max(.68,width),f)
      origin.rotation.set(lerp(origin.rotation.x,.17+rock*.34,f),
        lerp(origin.rotation.y,1.14+rock,f),lerp(origin.rotation.z,-.13+rock*1.91,f),'YXZ')
    }
    const emptySlide=pistol&&state.ammo?.usp===0
    const cycle=pump?band(fireAge,.131,.343,.397,.621):boltAction?band(fireAge,.286,.474,.56,.756):
      emptySlide?smoothstep(fireAge,0,.026)*(1-smoothstep(reload,.86,.93)):band(fireAge,0,.026,.033,.079)
    const pull=Math.max(cycle,rack)
    bolt.position.x=-(pistol?3.24:boltAction?8.14:pump?6.21:id==='mp5'?3.85:7.25)*pull
    if(boltAction)bolt.rotation.x=-1.11*Math.max(rack,band(fireAge,.179,.289,.745,.829))
    // Clear the cheek weld for the return stroke, exposing the port as
    // the case leaves. Keep the eye on the sight if the player holds aim.
    const action=hip*(1-inspect)*(1-settle)*(boltAction?band(fireAge,.061,.346,.62,.993):pump?.49*cycle:0)
    origin.position.x-=action*.079
    origin.position.y+=action*.037
    origin.position.z-=action*.061
    origin.rotation.z+=action*.294
    origin.rotation.x-=action*.083
    origin.rotation.y-=action*.09
    // Each magazine and the glove gripping it share the extraction transform.
    placeMagazine(mag,id,reload)
    const l=grip.left,m=grip.reloadSupport
    const atMagazine=reload>.148&&reload<.807
    m.visible=atMagazine;l.visible=!atMagazine
    // Leave the fore-end below and to the outside. The fingers close around
    // the magazine while the wrist passes under the receiver.
    l.position.set(lerp(holdAt+(pump?bolt.position.x:0),pistol?-1:active.holdX??slot+1.5,release),-(pistol?13:12)*release,
      (pistol?1.07:1)-5.8*release-3.5*sin(PI*release))
    const reach=band(reload,.065,.148,.807,.919)
    if(!pistol)for(const part of l.children){
      part.morphTargetInfluences[0]=reach
      part.morphTargetInfluences[1]=4*reach*(1-reach)
    }
    const turn=pistol?release:release*(1-reach)
    l.rotation.set(-.18*turn,.065*turn,(pistol?-.08:.41)*turn)
    if(release>0){
      const touch=band(reload,.148,.211,.73,.807)
      m.position.set(active.holdX??slot+(pistol?-1.24:1.5),active.holdY??(pistol?-18.45:-14),0)
      m.position.applyQuaternion(mag.quaternion).add(mag.position)
      m.position.z-=(pistol?2.24:5.68)*(1-touch)
      m.position.y-=(pistol?5:1.35)*(1-touch)
      m.rotation.copy(mag.rotation)
      // Keep one continuous wrist path when the fingers change pose.
      palmTarget.copy(m.userData.wrist).applyQuaternion(m.quaternion).add(m.position)
      wristOffset.copy(l.userData.wrist).applyQuaternion(l.quaternion)
      l.position.lerp(palmTarget.sub(wristOffset),reach)
    }
    // Rise to the bolt handle, lift and pull it back, then track it home.
    // It is the wrist that drives the sleeve, including during extraction.
    const lift=boltAction?Math.max(band(fireAge,.094,.218,.817,.974),state.ammo?.scout===0?band(reload,.73,.798,.899,.97):0):0
    grip.right.rotation.set(.157*lift,-.156*lift,.139*lift)
    grip.right.position.set(0,0,0)
    if(lift>0){
      const knob=palmTarget.set(-7.012,-2.29,4.971).applyQuaternion(bolt.quaternion).add(bolt.position)
      const pinch=wristOffset.set(2.11,-4.923,-1.81).applyQuaternion(grip.right.quaternion)
      grip.right.position.copy(knob).sub(pinch).multiplyScalar(lift)
    }
    const index=lerp(reload<0?Math.max(aim,1-smoothstep(fireAge,.21,.39)):0,.82,lift)
    grip.right.flex(index)
    origin.updateMatrixWorld()
    left.follow(atMagazine?m:l,false,null,null,null,undefined,true)
    right.follow(grip.right,false,null,null,null,undefined,true)
    if(torch){
      l.visible=false
      carryTool('torch',state,resinTorch)
    }
    eject(dt,fireAge,bore,id,time,throughGlass)
    if(throughGlass){flash.visible=false;light.intensity=0;return}
    flash.visible=fireAge<.041
    // Keep the light in the shader so the first shot has no compile hitch.
    light.intensity=0
    if(fireAge<.068){
      const power=exp(-fireAge*48)
      light.position.set(active.length+6,4,-3.6).applyMatrix4(bore.matrixWorld)
      light.intensity=(pistol?1.17:2.05)*power
      flash.scale.setScalar((pistol?17:pump?43:id==='mp5'?18:26)*Math.sqrt(power))
      flash.material.rotation=time*172
    }
  }
  update(0,{})
  function render(renderer,quality,lower=0){
    camera.position.y=.48*lower
    lighting.bind()
    const wantShadow=quality!=='fast'&&!armsHidden
    key.castShadow=wantShadow
    if(wantShadow){
      const keyMoved=key.position.distanceToSquared(lastKeyPos)>9e-4
      const lowerChanged=Math.abs(lower-lastLower)>.015
      const dtSince=armsTime-lastShadowTime
      // Cap high-FPS arms self-shadow passes to ~60 Hz while moving (30 Hz still);
      // always update immediately on weapon/phase/quality switch, time reset, or big turn.
      const interval=armsBusy||keyMoved?1/60:1/30
      if(shadowForce||quality!==lastShadowQuality||lowerChanged||lastShadowTime<0||dtSince<=0||dtSince>=interval){
        renderer.shadowMap.needsUpdate=true
        lastShadowTime=armsTime;lastShadowQuality=quality;lastLower=lower;shadowForce=false
        lastKeyPos.copy(key.position)
      }
    }
    if(!railArms?.root.visible)renderer.clearDepth()
    renderer.render(scene,camera)
  }
  function prepare(renderer,state={}){
    // Temporarily mount every weapon, grip and knife part so compileAsync
    // compiles all first-person shader variants in one parallel batch.
    const wasOrigin=origin.visible,wasShadow=key.castShadow,wasBow=bow.root.visible
    origin.visible=true;key.castShadow=true;bow.root.visible=true
    const addedBore=[],addedScene=[]
    handTool('torch',state,resinTorch)
    if(state.supplies)for(const id of ['hatchet','modernAxe']){
      const tool=state.supplies.model({id})
      bore.add(tool);addedBore.push(tool)
    }
    for(const w of Object.values(arsenal)){
      if(w.main&&!w.main.parent){bore.add(w.main);addedBore.push(w.main)}
    }
    if(!knife.right.parent){bore.add(knife.right);addedBore.push(knife.right)}
    if(!knife.axeModel.parent){bore.add(knife.axeModel);addedBore.push(knife.axeModel)}
    if(!knife.left.parent){scene.add(knife.left);addedScene.push(knife.left)}
    for(const g of [hands.ak,hands.usp,hands.mp5]){
      for(const part of [g.left,g.right,g.reloadSupport]){
        if(part&&!part.parent){bore.add(part);addedBore.push(part)}
      }
    }
    const job=renderer.compileAsync?renderer.compileAsync(scene,camera):Promise.resolve(renderer.compile(scene,camera))
    for(const o of addedBore)bore.remove(o)
    for(const o of addedScene)scene.remove(o)
    origin.visible=wasOrigin;key.castShadow=wasShadow;bow.root.visible=wasBow
    return job
  }
  return {scene,camera,resize,update,render,prepare,pickup,driver:{hands,mats}}
}
