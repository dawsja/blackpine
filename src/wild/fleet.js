import {floorAt} from './footing.js'
import * as T from 'three'
import {Jeep,tankSize} from './driving.js'
import {createJeepModel} from './jeep-model.js'
import {canvas} from './mesh.js'
import {fieldArm} from './arms-rig.js'
import {boundary,clamp} from './land.js'
import {seats} from './seats.js'
import {cargoSize,createStash,drawFuel,fuelCarried,goods,pourFuel} from './inventory.js'
import {createLogTrailerModel} from './models/homestead-stations.js'
import {kbd} from './bindings.js'

const {sin,cos,hypot,abs,exp,PI,min,max,atan2,asin,atan}=Math
const wrapAngle=d=>{d%=2*PI;return d>PI?d-2*PI:d<-PI?d+2*PI:d}
const V=T.Vector3
const TICK=1/240,E44=1-exp(-44*TICK)
const headStep=(current,target,ease,lim)=>current+clamp((target-current)*ease,-lim,lim)
const parkingBrake=new Set(['Space'])
// Centre on the road shoulder with the driver's door opening into the lane.
const garages=[
  [10,-5,.596],[-130,-71,0],[155,-39,0],[41,115,Math.PI/2],
  [-155,-148.1,Math.PI/2,'pickup',0xa94432],[-128,-125,0,'wagon',0xd8ceb4],
  [141,-83,-Math.PI/2,'pickup',0x668990],[157,-101,0,'wagon',0x496851],
  [144,205,Math.PI/2,'pickup',0xca9249],[160,220,0,'wagon',0x733744],
  [448.25,92,0,'pickup',0x9d3927]
]
// [fuel, battery, health] of each car above in a survival run. Two of them
// start. The rest want a can, a battery or a few parts, and some want two.
const condition=[
  [.24,.78,.92],[0,.62,.8],[.18,.05,.74],[.31,.44,.25],
  [0,.71,.66],[.12,.05,.83],[.27,.52,.25],[.32,.45,.85],
  [.22,.05,.58],[0,.36,.9],[0,.05,.7]
]
// ---- Log trailers ----
// In the space of a pickup and of a trailer. Both face local -Z.
const ball={y:.456,z:2.15},tongue={y:.456,z:-1.632},axleZ=.564,drawbar=axleZ-tongue.z,jackknife=1.08
const yards=[
  {x:122,z:196,yaw:0,near:'Cedar Bend Scale House'},
  {x:78,z:120,yaw:-PI/2,near:'Crossroads Garage'}
]
export const rackCost={metal:3,hardware:6},rackSlots=5
// What one of each puts right.
const mends={parts:.4,metal:.16,tape:.12},cell=.45
const faults={fuel:'Out of fuel',battery:'Battery flat',engine:'Engine wrecked. It needs parts.'}
const sep=' &nbsp; · &nbsp; ',percent=n=>Math.round(n*100)+'%'

// The rim, gloves, and cuff points all share the same moving reference.
// Only the elbows are body-relative. Never interpolate a hand through the wheel.
function makeDriver({hands,mats}){
  const exterior=Object.fromEntries(Object.entries(mats).map(([k,m])=>[k,m.clone()]))
  const inverse=new T.Matrix4()
  const grips=[-1,1].map(side=>{
    const glove=(side===1?hands.holdR:hands.holdL).clone()
    const sleeve=fieldArm(exterior,side)
    glove.traverse(o=>{
      if(o.isMesh)o.material=o.material===mats.cloth?exterior.cloth:exterior.plastic
    })
    for(const group of [glove,sleeve.group])group.traverse(o=>{
      o.castShadow=false;o.receiveShadow=true
    })
    const a=.215
    glove.quaternion.setFromAxisAngle(new V(1,1,0).normalize(),Math.PI)
    glove.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new V(0,1,0),-side*.62))
    glove.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new V(0,0,1),side*a))
    const grip=new V(side*.195*cos(a),.195*sin(a),0)
    glove.position.copy(grip)
    return {side,glove,sleeve,grip,elbow:new V()}
  })
  function attach(model){
    for(const {glove,sleeve} of grips){
      glove.removeFromParent()
      sleeve.group.removeFromParent()
      if(model){
        model.wheel.add(glove)
        model.root.add(sleeve.group)
      }
    }
  }
  function extend(model,angle){
    model.root.updateWorldMatrix(true,false)
    inverse.copy(model.root.matrixWorld).invert()
    for(const {side,glove,sleeve,elbow} of grips){
      const raise=side*sin(angle)
      elbow.set(-.39+side*(.34-.041*angle*angle),.92+.11*raise,.47-.078*raise)
      sleeve.follow(glove,false,null,elbow,inverse)
    }
  }
  return {attach,extend,grips}
}

// A parked chassis blocks diffuse light even when the entire street is in
// shade. Sample the ground below it so the contact patch follows the road.
function contactPatches(scene){
  const map=canvas(192,320,(c,w,h)=>{
    c.translate(w/2,h/2);c.scale(60,60)
    function patch(x,z,a,b,strength){
      c.save();c.translate(x,z);c.scale(a,b)
      const gradient=c.createRadialGradient(0,0,0,0,0,1)
      gradient.addColorStop(0,'rgba(0,0,0,'+strength+')')
      gradient.addColorStop(1,'rgba(0,0,0,0)')
      c.fillStyle=gradient;c.fillRect(-1,-1,2,2);c.restore()
    }
    for(const z of [-1.08,1.08]){
      for(const x of [-.71,.71])patch(x,z,.49,.62,.88)
      patch(0,z,1.39,1.55,.59)
    }
    patch(0,0,1.43,2.49,.61)
  })
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,
    polygonOffsetFactor:-2,polygonOffsetUnits:-3})
  return ()=>{
    const geo=new T.PlaneGeometry(3.2,5.33,12,20).rotateX(-Math.PI/2)
    const patch=new T.Mesh(geo,mat)
    patch.matrixAutoUpdate=false
    scene.add(patch)
    patch.name='Underbody shade'
    ;(scene.userData.reflectHide??=[]).push(patch)
    ;(scene.userData.mirrorHide??=[]).push(patch)
    return patch
  }
}
function movePatch(car,land){
  const {patch,x,z,yaw}=car,s=sin(yaw),c=cos(yaw)
  const geo=patch.geometry,p=geo.attributes.position
  patch.position.set(x,0,z);patch.rotation.y=yaw
  patch.updateMatrix();patch.updateMatrixWorld(true)
  for(let i=0;i<p.count;i++){
    const a=x+c*p.getX(i)+s*p.getZ(i),b=z-s*p.getX(i)+c*p.getZ(i)
    p.setY(i,floorAt(land,a,b,car.y)+.012)
  }
  p.needsUpdate=true
  geo.computeBoundingSphere()
}

export function createFleet(scene,land,space,assets){
  const driver=makeDriver(assets)
  const head=new T.Euler(0,0,0,'YXZ'),facing=new T.Quaternion()
  const patch=contactPatches(scene)
  const cars=garages.map(([,,,kind,color])=>{
    const model=(assets.model??createJeepModel)(scene,kind,color),casters=[]
    model.root.traverse(o=>{if(o.castShadow)casters.push(o)})
    model.casters=casters
    return {model,bounds:[],patch:patch()}
  })
  let worldMode='classic'
  // The same as `cars`, for the two trailers. Their models are only built
  // once somebody can see one.
  const trailers=yards.map((yard,i)=>({id:garages.length+1000+i,index:i,name:'Log trailer',car:null,bounds:[],model:null,
    x:yard.x,z:yard.z,yaw:yard.yaw,y:0,pitch:0,roll:0,spin:0,cargo:null}))
  function trailerModel(t){
    if(t.model)return t.model
    const root=assets.trailer?assets.trailer(scene):assets.model?new T.Group():createLogTrailerModel(assets.masonry)
    scene.add(root)
    const wheels=root.getObjectByName('Fjord · axle')
    return t.model={root,wheels,load:-1}
  }
  function sync(car,active=false,alpha=1){
    const {root,update}=car.model
    if(alpha<1&&car.prevX!==undefined){
      root.position.set(
        car.prevX+(car.x-car.prevX)*alpha,
        car.prevY+(car.y-car.prevY)*alpha,
        car.prevZ+(car.z-car.prevZ)*alpha
      )
      root.rotation.set(
        car.prevPitch+(car.pitch-car.prevPitch)*alpha,
        car.prevYaw+wrapAngle(car.yaw-car.prevYaw)*alpha,
        car.prevRoll+(car.roll-car.prevRoll)*alpha,
        'YXZ'
      )
    }else{
      root.position.set(car.x,car.y,car.z)
      root.rotation.set(car.pitch,car.yaw,car.roll,'YXZ')
    }
    update(car.speed,car.steer,car.wheelTurn,car.distance,active?car.rpm:0,active?car.gear:0,car.suspension,car)
  }
  function unregister(car){
    for(const b of car.bounds)space.remove(b)
    car.bounds.length=0
  }
  function register(car){
    unregister(car)
    for(const v of [-.99,.09,1.17]){
      const bound={vehicle:car,x:car.x+v*sin(car.yaw),z:car.z+v*cos(car.yaw),r:.864,y:car.y-.22,h:2.11,surface:'metal'}
      space.add(bound)
      car.bounds.push(bound)
    }
  }
  // Moving cars leave the baked shadow map until they are parked again.
  function awake(car,on){
    const casters=car.model.casters
    for(let i=0;i<casters.length;i++)casters[i].castShadow=!on
    car.active=on
  }
  function park(car){
    register(car)
    if(car.trailer){tow(car);moor(car.trailer)}
    const casters=car.model.casters
    for(let i=0;i<casters.length;i++)casters[i].castShadow=true
    car.active=false
    car.snapPrev?.()
    sync(car)
    movePatch(car,land)
  }
  // Places on the ground, in the frame of whatever is at (x,z,yaw).
  const behind=(o,d)=>[o.x+d*sin(o.yaw),o.z+d*cos(o.yaw)]
  const hitchOf=car=>behind(car,ball.z),tongueOf=t=>behind(t,tongue.z)
  function clearTrailer(t){
    for(const b of t.bounds)space.remove(b)
    t.bounds.length=0
  }
  // A standing trailer is an obstacle to everything but the car it is on.
  function moor(t){
    clearTrailer(t);settleTrailer(t)
    for(const d of [-.25,.55,1.3]){
      const [x,z]=behind(t,d),bound={vehicle:t.car??t,trailer:t,x,z,r:.72,y:t.y-.1,h:1.35,surface:'metal'}
      space.add(bound);t.bounds.push(bound)
    }
    t.prevYaw=t.yaw;t.prevX=t.x;t.prevY=t.y;t.prevZ=t.z
  }
  // Rest the wheels on the ground, and the drawbar on the hitch or its jack.
  function settleTrailer(t){
    const [x,z]=behind(t,axleZ),c=cos(t.yaw),k=sin(t.yaw),{car}=t,from=t.y??land.height(x,z)
    const left=floorAt(land,x-.62*c,z+.62*k,from,.6),right=floorAt(land,x+.62*c,z-.62*k,from,.6)
    const ground=(left+right)/2
    let nose
    if(car)nose=car.y+ball.y*cos(car.pitch)-ball.z*sin(car.pitch)
    else{
      const [a,b]=tongueOf(t)
      nose=floorAt(land,a,b,from,.6)+tongue.y
    }
    t.pitch=asin(clamp((nose-ground-tongue.y)/drawbar,-.45,.45))
    t.roll=atan(clamp((right-left)/1.24,-.6,.6))
    t.y=ground+axleZ*sin(t.pitch)
  }
  // The drawbar follows the hitch and the wheels cannot slide sideways, so
  // the axle is always one drawbar behind the ball. Backing up folds it.
  function tow(car){
    const t=car.trailer,[hx,hz]=hitchOf(car),[ax,az]=behind(t,axleZ)
    Object.assign(t,{prevX:t.x,prevY:t.y,prevZ:t.z,prevYaw:t.yaw})
    const heading=atan2(ax-hx,az-hz),bend=clamp(wrapAngle(heading-car.yaw),-jackknife,jackknife)
    t.yaw=car.yaw+bend
    t.x=hx-tongue.z*sin(t.yaw);t.z=hz-tongue.z*cos(t.yaw)
    const [bx,bz]=behind(t,axleZ)
    t.spin+=(ax-bx)*sin(t.yaw)+(az-bz)*cos(t.yaw)
    settleTrailer(t)
  }
  // How far the box is inside a tree, a wall or another car.
  function snagged(t){
    let depth=0
    for(const d of [-.1,1.2]){
      const [x,z]=behind(t,d),list=space.near(x,z)
      if(list)for(const o of list){
        if(o.deck||o.roofOnly||o.vehicle===t.car||o.y+o.h<t.y+.35||o.y>t.y+1.2)continue
        const dx=x-o.x,dz=z-o.z
        depth=max(depth,o.halfX===undefined?.7+o.r-hypot(dx,dz):
          .7-hypot(max(0,abs(dx)-o.halfX),max(0,abs(dz)-o.halfZ)))
      }
    }
    return depth
  }
  function haul(car){
    const t=car.trailer,before=snagged(t),was=[t.x,t.y,t.z,t.yaw,t.pitch,t.roll,t.spin]
    tow(car)
    const after=snagged(t)
    if(after<=.04||after<=before+1e-5)return
    // Something is in the way of the trailer. Take back this step.
    [t.x,t.y,t.z,t.yaw,t.pitch,t.roll,t.spin]=was
    car.x=car.prevX;car.z=car.prevZ;car.yaw=car.prevYaw
    car.stop()
  }
  function syncTrailer(t,alpha=1){
    const {root,wheels}=trailerModel(t),k=t.prevX===undefined?1:alpha
    root.position.set(t.prevX+(t.x-t.prevX)*k,t.prevY+(t.y-t.prevY)*k,t.prevZ+(t.z-t.prevZ)*k)
    root.rotation.set(t.pitch,t.prevYaw+wrapAngle(t.yaw-t.prevYaw)*k,t.roll,'YXZ')
    if(wheels)wheels.rotation.x=-t.spin/.332
    const load=t.cargo.stash.store.count('log')
    if(load!==t.model.load){t.model.load=load;root.setLoad?.(load)}
  }
  function resetTrailers(){
    for(const [i,t] of trailers.entries()){
      const {x,z,yaw}=yards[i]
      Object.assign(t,{x,z,yaw,y:null,spin:0,car:null,
        cargo:{id:t.id,name:t.name,stash:createStash(null,cargoSize.trailer)}})
      moor(t)
      if(t.model)syncTrailer(t)
    }
  }
  function attach(car,t){
    clearTrailer(t)
    t.car=car;car.trailer=t
    car.tow=.6
    tow(car);moor(t)
  }
  // Couple the nearest trailer that has been backed up to, or drop the one
  // that is on. Only a Fjord has the hitch for it.
  function hitchTrailer(car){
    if(!car||car.kind!=='pickup'||abs(car.speed)>.3)return false
    if(car.trailer){
      const t=car.trailer
      clearTrailer(t)
      car.trailer=t.car=null;car.tow=0
      moor(t)
      return true
    }
    const [x,z]=hitchOf(car)
    const t=trailers.find(t=>{
      const [a,b]=tongueOf(t)
      return !t.car&&hypot(a-x,b-z)<1.5&&abs(wrapAngle(t.yaw-car.yaw))<jackknife
    })
    if(!t)return false
    attach(car,t)
    return true
  }
  // Every car starts full and sound in a classic run. Remembers the mode, so
  // a later reset of the same valley comes back the same way.
  function setupSurvivalFleet(mode=worldMode){
    worldMode=mode==='survival'?'survival':'classic'
    const hard=worldMode==='survival'
    cars.forEach((car,i)=>{
      const [fuel,battery,health]=hard?condition[i]:[1,1,1]
      Object.assign(car,{consumeFuel:hard,fuel,battery,health,running:false})
    })
  }
  function reset(parked=null,mode=worldMode){
    driver.attach(null)
    for(const car of cars)car.trailer=null
    cars.forEach((info,i)=>{
      unregister(info)
      const [x,z,yaw]=parked?.[i]??garages[i]
      const kind=garages[i][3]??'jeep'
      const cargo={id:1000+i,name:kind==='pickup'?'Fjord bed':kind==='wagon'?'Wagon trunk':'Jeep trunk',
        stash:createStash(null,cargoSize[kind])}
      const car=cars[i]=Object.assign(new Jeep(land,space,x,z,yaw),{
        model:info.model,name:info.model.root.name,kind,bounds:[],patch:info.patch,cargo,
        crew:[null,null,null,null],index:i,active:false,fuelCap:tankSize[kind],roofRack:false,trailer:null
      })
      park(car)
    })
    setupSurvivalFleet(mode)
    resetTrailers()
  }
  // ---- Saving ----
  // `parked` in a run has room for three numbers. Everything else a car
  // remembers is here. Load it straight after reset, before any cargo, or a
  // roof rack's extra places are not there to be filled.
  const round=n=>Math.round(n*1e4)/1e4
  const carState=car=>[round(car.fuel),round(car.battery),round(car.health),+car.roofRack,round(car.odometer),car.trailer?.index??-1]
  function setCarState(car,row){
    if(!car||!Array.isArray(row))return false
    const share=(n,old)=>Number.isFinite(n)?clamp(n):old
    car.fuel=share(row[0],car.fuel);car.battery=share(row[1],car.battery);car.health=share(row[2],car.health)
    if(row[3]&&car.kind==='wagon'&&!car.roofRack)addRack(car)
    if(Number.isFinite(row[4]))car.odometer=max(0,row[4])
    // The car under this driver stalls by itself, and says so.
    if(!car.emit&&car.fault)car.running=false
    return true
  }
  const save=()=>({cars:cars.map(carState),trailers:trailers.map(t=>{
    const cells=t.cargo.stash.store.save()
    while(cells.length&&!cells.at(-1))cells.pop()
    return [round(t.x),round(t.z),round(t.yaw),cells,t.cargo.stash.slots]
  })})
  function load(data){
    if(!data||!Array.isArray(data.cars))return false
    data.cars.forEach((row,i)=>setCarState(cars[i],row))
    trailers.forEach((t,i)=>{
      // Runs from before guns were kept have no fifth column.
      const [x,z,yaw,cells,slots]=data.trailers?.[i]??[]
      if(![x,z,yaw].every(Number.isFinite))return
      clearTrailer(t)
      Object.assign(t,{x,z,yaw,y:null})
      t.cargo.stash=createStash({slots,cells:Array.isArray(cells)?cells:[]},cargoSize.trailer)
      moor(t)
    })
    data.cars.forEach((row,i)=>{
      const t=trailers[row?.[5]]
      if(t&&!t.car&&cars[i]?.kind==='pickup')attach(cars[i],t)
    })
    return true
  }
  // The box a storage id stands for, on a car or on a trailer.
  const box=id=>(cars[id-1000]??trailers.find(t=>t.id===id))?.cargo
  function nearest(s,radius=3.45){
    if(s.phase!=='ground'||!s.grounded||s.swimming)return
    let best
    for(let i=0;i<cars.length;i++){
      const car=cars[i],dx=s.x-car.x,dz=s.z-car.z
      if(abs(car.speed)>2.5||!car.crew.includes(null))continue
      if(abs(dx)>=radius||abs(dz)>=radius)continue
      const r=hypot(dx,dz,(s.y-car.y-1.4)*1.4)
      if(r<radius){radius=r;best=car}
    }
    return best
  }
  // ---- Looking after a car on foot ----
  // Survival keeps its own account of the can in the player's hands.
  const fuelOnHand=s=>s.fuelLitres?.()??fuelCarried(s.bag)
  const takeFuel=(s,n)=>s.drawFuel?s.drawFuel(n):drawFuel(s.bag,n)
  const returnFuel=(s,n)=>s.storeFuel?s.storeFuel(n):pourFuel(s.bag,n)
  const shifted=s=>s.keys.has('ShiftLeft')||s.keys.has('ShiftRight')
  const changed=(s,car)=>s.team?.carState?.(car,carState(car))
  function addRack(car){
    car.roofRack=true
    car.cargo.stash.store.resize(cargoSize.wagon+rackSlots)
  }
  function fitRoofRack(s,car){
    if(car?.kind!=='wagon'||car.roofRack)return false
    const parts=Object.entries(rackCost)
    if(!parts.every(([id,n])=>s.bag.count(id)>=n))return false
    for(const [id,n] of parts)s.bag.remove(id,n)
    addRack(car);changed(s,car)
    s.emit('wrenchRepair',car)
    s.tell('Roof rack fitted  ·  '+car.cargo.stash.store.size+' slots',2.4)
    return true
  }
  // The most pressing job there is something in the pack for. The prompt and
  // the key both read it.
  function job(s,car){
    const mend=['parts','metal','tape'].find(id=>s.bag.count(id))
    const jobs=[
      car.fuel<.97&&fuelOnHand(s)>.05&&{need:car.fuel,text:'Refuel  ·  '+percent(car.fuel),run(){
        const litres=takeFuel(s,(1-car.fuel)*car.fuelCap),n=car.refuel(litres)
        if(litres-n>1e-6)returnFuel(s,litres-n)
        s.emit('fuelSiphon',car);s.tell(car.name+'  ·  '+n.toFixed(1)+' L  ·  Tank '+percent(car.fuel),2.4)
      }},
      car.battery<.6&&s.bag.count('battery')&&{need:car.battery,text:'Charge battery  ·  '+percent(car.battery),run(){
        s.bag.remove('battery',1);car.charge(cell)
        s.emit('wrenchRepair',car);s.tell(car.name+'  ·  Battery '+percent(car.battery),2.4)
      }},
      car.health<.95&&mend&&{need:car.health-.1,text:'Repair with '+goods[mend].name.toLowerCase()+'  ·  '+percent(car.health),run(){
        s.bag.remove(mend,1);car.repair(mends[mend])
        s.emit('wrenchRepair',car);s.tell(car.name+'  ·  Condition '+percent(car.health),2.4)
      }}
    ].filter(Boolean).sort((a,b)=>a.need-b.need)
    if(jobs[0])return jobs[0]
    if(car.kind==='wagon'&&!car.roofRack&&Object.entries(rackCost).every(([id,n])=>s.bag.count(id)>=n))
      return {text:'Fit roof rack',run:()=>fitRoofRack(s,car)}
    return null
  }
  function serviceCar(s,car=nearest(s)){
    if(!car||abs(car.speed)>.3)return false
    const next=job(s,car)
    if(!next){
      const wants=[car.fuel<.97&&'fuel',car.battery<.6&&'a battery',car.health<.95&&'parts, scrap or tape'].filter(Boolean)
      s.tell(wants.length?car.name+' needs '+wants.join(' and '):car.name+' is in good order',2.4)
      return false
    }
    next.run();changed(s,car)
    return true
  }
  const siphonWreck=(s,wreck)=>s.harvest?.siphon?.(wreck)??false
  function honk(s,car=s.vehicle){
    if(!car||s.seat>0&&car===s.vehicle||!car.honk())return false
    // The driver's own car reports through `emit` below.
    if(!car.emit)s.emit('carHorn',car)
    s.noise('carHorn',car.x,car.z)
    return true
  }
  // The coupling is worked from beside it, with both hands free.
  function coupling(s,radius=1.35){
    if(s.phase!=='ground'||!s.grounded||s.swimming)return
    return trailers.find(t=>{
      const [x,z]=tongueOf(t)
      return hypot(s.x-x,s.z-z)<radius&&abs(s.y-1.68-t.y)<1.2
    })
  }
  const reach=t=>t.car??cars.find(car=>{
    if(car.kind!=='pickup'||car.trailer||car.active)return false
    const [x,z]=hitchOf(car),[a,b]=tongueOf(t)
    return hypot(a-x,b-z)<1.5&&abs(wrapAngle(t.yaw-car.yaw))<jackknife
  })
  function couple(s,t){
    const car=reach(t),on=!!t.car
    if(!car)s.tell('Back a Fjord up to the coupling',2)
    // Nobody else would see it move. The squad has to be told first.
    else if(s.team&&!s.team.hitch?.(car,t))s.tell(car.active||car.crew?.some(Boolean)?'The Fjord has to stand still':'Trailer unavailable right now',2)
    else if(car.active||!hitchTrailer(car))s.tell('The Fjord has to stand still',2)
    else{s.emit('metalTrunk',t);s.tell(on?'Trailer unhitched':'Trailer hitched',2)}
    return true
  }
  function prompt(s){
    const t=coupling(s)
    if(t)return reach(t)?kbd('use')+(t.car?'Unhitch trailer':'Hitch trailer'):'Log trailer'+sep+'Back a Fjord up to the coupling'
    const car=nearest(s)
    if(!car)return ''
    const next=job(s,car),fault=car.fault&&faults[car.fault]
    return kbd('use')+'Drive '+car.name+(next?sep+kbd('sprint','use')+next.text:'')+(fault?sep+fault:'')
  }
  function enter(s){
    const t=coupling(s)
    if(t)return couple(s,t)
    const car=nearest(s)
    if(!car)return false
    if(shifted(s)){serviceCar(s,car);return true}
    // In a squad the host hands out the seats, so two people never share one.
    if(s.team)s.team.board(car)
    else board(s,car,0)
    return true
  }
  function board(s,car,seat){
    if(!seat){
      unregister(car)
      if(car.trailer)clearTrailer(car.trailer)
      awake(car,true)
      driver.attach(car.model)
      car.emit=(name)=>{
        if(name==='engineCrankFail'||name==='stall')s.tell(faults[car.fault]??'Engine stalled',2)
        if(name!=='stall')s.emit(name,car)
      }
      // A classic car has no engine to start, and it runs all the same.
      car.running=car.start()
    }else if(s.vehicle===car&&!(s.seat>0))driver.attach(null)
    s.clear()
    Object.assign(s,{vehicle:car,seat,exitPending:false,tending:null,tend:0,yaw:car.yaw,pitch:-.125,roll:0,
      x:car.x,y:car.y+1.515,z:car.z,vx:0,vz:0,vy:0,lean:0,move:0,sprint:0,crouch:0,
      aim:0,strike:false,fireAge:9,reload:-1,recoil:0,sideKick:0,inspect:0,headYaw:0,headPitch:-.125,edge:false,flashInfo:0})
    s.phaseTo('drive')
  }
  // Another computer drives this car. Its reports arrive already smoothed.
  function follow(car,d){
    const moved=(d.x-car.x)**2+(d.z-car.z)**2>.012||abs(d.yaw-car.yaw)>.03
    if(!car.active)awake(car,true)
    car.x=d.x;car.y=d.y;car.z=d.z;car.yaw=d.yaw;car.pitch=d.pitch;car.roll=d.roll
    car.speed=d.speed;car.steer=d.steer;car.wheelTurn=d.wheelTurn;car.distance=d.distance
    car.odometer=d.odometer;car.rpm=d.rpm;car.gear=d.gear;car.throttle=d.throttle
    car.brake=d.brake;car.impact=d.impact
    if(d.yawRate!==undefined)car.yawRate=d.yawRate
    if(d.heave!==undefined)car.heave=d.heave
    for(const id of ['fuel','battery','health'])if(Number.isFinite(d[id]))car[id]=clamp(d[id])
    // An engine idles at 800 and winds down to nothing once it has died.
    car.running=d.rpm>600
    if(car.fault)car.running=false
    car.snapPrev?.()
    const suspension=d.suspension
    for(let i=0;i<4;i++)car.suspension[i]=suspension[i]
    if(moved||!car.bounds.length)register(car)
    if(car.trailer){if(moved){tow(car);moor(car.trailer)}syncTrailer(car.trailer)}
    sync(car,true)
  }
  // Left standing by a teammate, or by one whose connection was lost.
  function rest(car,x=car.x,z=car.z,yaw=car.yaw){
    Object.assign(car,{x,z,yaw,speed:0,steer:0,wheelTurn:0,throttle:0,brake:0,yawRate:0,gear:1,rpm:800,running:false,emit:null})
    car.sampleRoad();car.y=car.floor;car.pitch=car.grade;car.roll=car.bank;car.setWheels()
    car.snapPrev?.()
    unregister(car);park(car)
  }
  // `force` drops a wounded player beside the car wherever there is room.
  function exitPoint(car,seat,force=false){
    const c=cos(car.yaw),k=sin(car.yaw)
    const beside=[seats[car.kind][seat??0].out,[-1.59,.27],[1.59,.27],[-1.9,-1.21],[1.9,-1.21],[0,2.85],[0,-2.72]]
    for(const [i,[u,v]] of (force?[...beside,[-1.59,.27]]:beside).entries()){
      const last=force&&i===beside.length
      const x=car.x+u*c+v*k,z=car.z-u*k+v*c
      if(boundary(x,z)<.5&&!last)continue
      const y=floorAt(land,x,z,car.y),p={x,z}
      if(!last){
        if(y<-.65||abs(y-car.y)>1.35)continue
        space.slide(p,y)
        if(hypot(p.x-x,p.z-z)>.04)continue
      }
      return {x,y:y+1.68,z}
    }
  }
  function exit(s,car,force=false){
    const at=exitPoint(car,s.seat,force),driving=!(s.seat>0)
    if(at){
      if(driving){
        driver.attach(null)
        car.speed=car.steer=car.wheelTurn=car.throttle=car.yawRate=0
        car.gear=1;car.rpm=800
        car.running=car.lights=false;car.emit=null
        park(car);changed(s,car)
      }
      s.team?.alight(car,driving)
      s.clear()
      Object.assign(s,at,{vehicle:null,seat:0,draw:0,grounded:true,
        landAge:9,altitude:0,pitch:-.12,phase:'ground',phaseTime:0,exitPending:false})
      s.emit('exit')
      return
    }
    s.exitPending=false
  }
  function step(s,dt){
    const car=s.vehicle,offset=s.yaw-car.yaw,driving=!(s.seat>0)
    if(driving){
      car.lights=!!s.lit
      if(car.trailer)car.tow=.6+.02*min(20,car.trailer.cargo.stash.store.count('log'))
      car.step(dt,s.exitPending||s.mapProgress?parkingBrake:s.keys)
      if(car.trailer&&(car.speed||car.x!==car.prevX||car.z!==car.prevZ))haul(car)
    }
    const ease=dt===TICK?E44:1-exp(-dt*44),lim=6*dt
    s.yaw=car.yaw+headStep(offset,s.headYaw,ease,lim)
    s.pitch=headStep(s.pitch,s.headPitch,ease,lim)
    s.x=car.x;s.y=car.y+1.515;s.z=car.z
    // Passengers can step out while the car is still rolling to a stop.
    if(s.exitPending&&abs(car.speed)<(driving?.12:1.3))exit(s,car)
  }
  function update(s,camera,motion){
    const sx=s.x,sz=s.z,veh=s.vehicle
    for(let i=0;i<cars.length;i++){
      const car=cars[i],dx=car.x-sx,dz=car.z-sz,d2=dx*dx+dz*dz
      const show=car===veh||d2<182*182
      car.model.root.visible=show
      if(show)car.model.setDetail?.(car===veh||d2<26*26)
      car.patch.visible=!car.active&&d2<88*88
    }
    for(const t of trailers){
      const dx=t.x-sx,dz=t.z-sz,show=t.car&&t.car===veh||dx*dx+dz*dz<182*182
      if(!show&&!t.model)continue
      if(show)syncTrailer(t,t.car&&t.car===veh&&!(s.seat>0)?s.renderAlpha??1:1)
      t.model.root.visible=show
    }
    if(!veh)return
    const car=veh
    const {root}=car.model
    const driving=!(s.seat>0)
    const alpha=driving&&s.renderAlpha!==undefined?s.renderAlpha:1
    if(driving){
      sync(car,true,alpha)
      driver.extend(car.model,car.wheelTurn)
      for(const {glove,sleeve} of driver.grips)glove.visible=sleeve.group.visible=Math.max(s.mapProgress,s.desk||0)<.15
    }
    const [ex,ey,ez]=seats[car.kind][s.seat??0].eye
    const shake=motion*(.0011*sin(s.time*car.rpm*.00135)+.002*sin(s.time*1.9))
    camera.position.set(ex,ey+shake,ez)
      .applyQuaternion(root.quaternion).add(root.position)
    const carRoll=alpha<1&&car.prevRoll!==undefined?car.prevRoll+(car.roll-car.prevRoll)*alpha:car.roll
    head.set(s.pitch,s.yaw-car.yaw,-carRoll*.34*motion)
    camera.quaternion.copy(root.quaternion).multiply(facing.setFromEuler(head))
  }
  reset()
  return {cars,trailers,driver,nearest,enter,board,exit,exitPoint,follow,rest,reset,step,update,prompt,
    get worldMode(){return worldMode},setupSurvivalFleet,hitchTrailer,coupling,fitRoofRack,
    serviceCar,siphonWreck,honk,save,load,carState,setCarState,box}
}
