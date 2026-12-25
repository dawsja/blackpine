import {kbd,key} from './bindings.js'
import {floorAt} from './footing.js'
import {createTimberView} from './log-model.js'
import {createForage} from './forage.js'
import {axeProgress,axeRecipe,carriedChopper,drawFuel,fuelCarried,fuelHeld,fuelRoom,goods,isAxe,pourFuel} from './inventory.js'

const {abs,hypot,sin,cos,max,min,floor,PI}=Math
const cuts=3
// How much of a trunk one swing goes through, out of `cuts`.
const chopPower=id=>id==='axe'?1:id==='hatchet'?2:goods[id]?.chopPower??1
const sawLitres=.25
// A felled log splits in two swings of a stone axe, or one of anything better.
const splits=2,splitPlanks=2
// Chance belongs to the place, not to the moment. Squadmates and a reloaded
// run then agree on it, and nobody can try the same tree twice.
function luck(id,salt){
  let h=Math.imul(id+1,2654435761)^Math.imul(salt,1597334677)
  h=Math.imul(h^h>>>15,2246822519);h=Math.imul(h^h>>>13,3266489917)
  return ((h^h>>>16)>>>0)/4294967296
}
export const hasResin=id=>luck(id,3)<.5
// What else grows or lies where a stick or a rock was picked up. More than
// half of the sticks bring something for twine, fletching or a dressing.
export function foragedWith(id,kind){
  const n=luck(id,7)
  return kind==='stick'?n<.28?'fiber':n<.46?'feather':n<.58?'herbs':null:n<.08?'fiber':n<.2?'herbs':n<.3?'feather':null
}
// The last litres in a dead car's tank, 2 to 5.
export const wreckLitres=id=>2+floor(luck(id,11)*7)/2
const clamp=(x,a,b)=>max(a,min(b,x))
const feet=p=>p.y-1.68+.53*(p.crouch||0)
const nearby=(a,b,r)=>hypot(a.x-b.x,a.z-b.z)<r&&abs(feet(a)-b.y)<2.35
const cell=(i,j)=>i*4096+j
const position=p=>[p.x,p.y,p.z,p.yaw]
const validPosition=p=>Array.isArray(p)&&p.length===4&&p.every(x=>Number.isFinite(x)&&abs(x)<2048)
const sep=' &nbsp; · &nbsp; ',round=n=>Math.round(n*1000)/1000

// Only changed trees, shells and loose logs occupy save space. The forest
// indices come from its deterministic planting pass, never an LOD slot.
export function createHarvest(s,scene,onFell){
  const {space,land,forest}=s,trees=forest.trunks,wrecks=space.wrecks??[]
  const logs=new Map(),buckets=new Map(),chops=new Map(),logChops=new Map(),felled=new Set(),salvaged=new Map(),siphoned=new Map()
  const changed=new Map(),view=scene?createTimberView(s,scene):null
  const forage=createForage(s,scene),gathered=new Set()
  let serial=0,revision=0
  s.logs??=0
  function mark(kind,id,value,motion){
    // The extra field is transient. A save or late join sees resting timber.
    changed.set(kind+id,motion==null?[kind,id,value]:[kind,id,value,motion])
  }
  function addLog(id,[x,y,z,yaw],launch){
    const key=cell(floor(x/8),floor(z/8))
    if(logs.has(id))removeLog(id)
    const p={id,x,y,z,yaw,key,launch}
    logs.set(id,p)
    if(!buckets.has(key))buckets.set(key,new Set())
    buckets.get(key).add(p)
    serial=max(serial,floor(id/4))
    revision++
  }
  function removeLog(id){
    const p=logs.get(id)
    if(!p)return false
    const bucket=buckets.get(p.key)
    bucket.delete(p)
    if(!bucket.size)buckets.delete(p.key)
    logs.delete(id);logChops.delete(id)
    revision++
    return true
  }
  function spawn(x,y,z,yaw,launch){
    const id=(++serial)*4+(s.team?.me??0)
    const pos=[x,floorAt(land,x,z,y),z,yaw]
    addLog(id,pos,{...launch,at:s.time})
    mark('l',id,pos,[launch.x,launch.y,launch.z,launch.duration,launch.tilt])
    s.shadowAt=s.time+1.26
  }
  function fell(tree,yaw){
    if(felled.has(tree))return
    space.remove(tree)
    forest.setFelled?.(tree,true,yaw)
    tree.felled=true
    felled.add(tree)
    onFell?.(tree)
    s.shadowAt=s.time+1.26
    revision++
  }
  function reset(){
    for(const tree of felled){
      forest.setFelled?.(tree,false)
      tree.felled=false
      space.add(tree)
    }
    if(felled.size)s.shadowAt=s.time+.05
    for(const set of [felled,logs,buckets,chops,logChops,salvaged,siphoned,changed,gathered])set.clear()
    forage.reset()
    serial=0
    revision++
  }
  function save(){
    if(!chops.size&&!salvaged.size&&!siphoned.size&&!logs.size&&!gathered.size)return
    const rows=[]
    for(const id of gathered)rows.push(['f',id,1])
    for(const [id,n] of chops)rows.push(['t',id,n])
    for(const [id,n] of salvaged)rows.push(['w',id,n])
    for(const [id,n] of siphoned)rows.push(['g',id,n])
    for(const p of logs.values())rows.push(['l',p.id,position(p)])
    return rows
  }
  function apply(rows,relay=false){
    if(!Array.isArray(rows))return
    for(const row of rows){
      if(!Array.isArray(row))continue
      const [kind,id,value,motion]=row
      if(!Number.isSafeInteger(id)||id<0||id>0x7fffffff)continue
      if(kind==='f'){
        if(value!==1||!forage.get(id))continue
        gathered.add(id)
      }else if(kind==='t'){
        if(!trees[id]||!Number.isInteger(value)||value<1||value>cuts||value<chops.get(id))continue
        chops.set(id,value)
        if(value===cuts)fell(trees[id],Number.isFinite(motion)?motion:undefined)
      }else if(kind==='w'){
        if(!wrecks[id]||!Number.isInteger(value)||value<1||value>wrecks[id].yield||value<salvaged.get(id))continue
        salvaged.set(id,value)
      }else if(kind==='g'){
        if(!wrecks[id]||!(value>0&&value<=wreckLitres(id))||value<siphoned.get(id))continue
        siphoned.set(id,value)
      }else if(kind==='l'){
        if(value===null)removeLog(id)
        else if(validPosition(value)){
          let launch
          if(Array.isArray(motion)&&motion.length===5&&motion.every(Number.isFinite)){
            const [x,y,z,duration,tilt]=motion
            if(hypot(x-value[0],z-value[2])<6&&abs(y-value[1])<50&&duration>.1&&duration<2&&abs(tilt)<2)
              launch={x,y,z,duration,tilt,at:s.time}
          }
          addLog(id,value,launch)
        }
        else continue
        s.shadowAt=s.time+(motion?1.26:.06)
      }else continue
      if(relay)mark(kind,id,value,motion)
    }
  }
  function load(rows){reset();apply(rows)}
  function drain(){
    if(!changed.size)return
    const rows=Array.from(changed.values())
    changed.clear()
    return rows
  }

  // Do not pick things through walls or throw a bundle into the other room.
  function obstructed(x,y,z,ignore){
    const n=Math.ceil(hypot(x-s.x,z-s.z)*10)
    for(let j=1;j<n;j++){
      const t=j/n,u=s.x+(x-s.x)*t,v=s.z+(z-s.z)*t,h=s.y+(y-s.y)*t
      const list=space.near(u,v)
      if(!list)continue
      for(const o of list){
        if(o===ignore||(ignore&&(o.vehicle===ignore||o.trailer===ignore))||(o.roofOnly&&!o.deck)||h<o.y||h>o.y+o.h)continue
        if(o.halfX?abs(u-o.x)<o.halfX&&abs(v-o.z)<o.halfZ:(u-o.x)**2+(v-o.z)**2<o.r*o.r)return true
      }
    }
    return false
  }
  // The back of a stationary chassis offers its trunk. Side doors stay
  // available for boarding, including both folding seats in the Fjord.
  function cargo(){
    if(s.phase!=='ground'||!s.grounded||s.swimming||s.ladder||s.down)return
    // Looking down at a trailer coupling is for working it.
    if(!s.packOpen&&!s.logs&&s.pitch<-.5&&s.fleet?.coupling?.(s))return
    for(const t of s.fleet?.trailers??[]){
      if(!t.cargo||abs(t.car?.speed??0)>.2)continue
      const dx=s.x-t.x,dz=s.z-t.z
      if(abs(dx)>4.2||abs(dz)>4.2||abs(feet(s)-t.y)>1.25)continue
      const a=sin(t.yaw),b=cos(t.yaw),along=dx*a+dz*b,side=dx*b-dz*a
      if(along<1.45||abs(side)>1.5||hypot(along-2.1,side)>1.6)continue
      const x=t.x+a*1.4,z=t.z+b*1.4
      if(!s.packOpen&&!s.logs&&(s.x-x)*sin(s.yaw)+(s.z-z)*cos(s.yaw)<.13)continue
      if(!obstructed(x,t.y+.9,z,t))return t.cargo
    }
    for(const car of s.fleet?.cars??[]){
      if(!car.cargo||abs(car.speed)>.2)continue
      const dx=s.x-car.x,dz=s.z-car.z
      if(abs(dx)>4||abs(dz)>4||abs(feet(s)-car.y)>1.25)continue
      const a=sin(car.yaw),b=cos(car.yaw),along=dx*a+dz*b,side=dx*b-dz*a
      if(along<1.27||abs(side)>1.7||hypot(along-1.86,side)>1.88)continue
      const x=car.x+a*1.43,z=car.z+b*1.43
      if(!s.packOpen&&!s.logs&&(s.x-x)*sin(s.yaw)+(s.z-z)*cos(s.yaw)<.13)continue
      if(!obstructed(x,car.y+1.09,z,car))return car.cargo
    }
  }
  // Lifting is forgiving, and takes a log at the player's feet unseen. A blade
  // has to be pointed at one: `aim` is the least cosine that will do.
  function findLog(reach=3.17,aim=0){
    if(!logs.size)return
    let best,score=Infinity
    const fx=-sin(s.yaw),fz=-cos(s.yaw),cp=cos(s.pitch),sp=sin(s.pitch)
    for(let i=floor((s.x-4)/8);i<=floor((s.x+4)/8);i++)
    for(let j=floor((s.z-4)/8);j<=floor((s.z+4)/8);j++){
      const group=buckets.get(cell(i,j))
      if(!group)continue
      for(const p of group){
        // Aiming at either end of a long log is as useful as its middle.
        const a=sin(p.yaw),b=cos(p.yaw),y=max(floorAt(land,p.x,p.z,p.y)+.13,-.05)
        for(let k=-1;k<=1;k++){
          const x=p.x+a*k*.79,z=p.z+b*k*.79,dx=x-s.x,dz=z-s.z
          const d=hypot(dx,dz,y-s.y),along=dx*fx+dz*fz
          if(d>reach||abs(feet(s)-y)>1.45||along<-.26)continue
          const dot=(along*cp+(y-s.y)*sp)/(d||1)
          if(dot<aim||dot<.35&&hypot(dx,dz)>.88)continue
          const rank=d+4.8*(1-dot)
          if(rank<score&&!obstructed(x,y,z)){score=rank;best=p}
        }
      }
    }
    return best
  }
  const splittable=()=>s.axe&&!s.logs?findLog(2.6,.62):undefined
  function findWreck(){
    for(const o of wrecks){
      const dx=s.x-o.x,dz=s.z-o.z
      if(abs(dx)>4.2||abs(dz)>4.2||abs(feet(s)-o.y)>1.2)continue
      const x=o.x+clamp(dx,-o.halfX+.2,o.halfX-.2),z=o.z+clamp(dz,-o.halfZ+.2,o.halfZ-.2)
      const d=hypot(s.x-x,s.z-z)
      if(d>1.89||((s.x-x)*sin(s.yaw)+(s.z-z)*cos(s.yaw))<.42*d)continue
      if(!obstructed(x,o.y+.93,z,o))return o
    }
  }
  function trunk(){
    if(s.phase!=='ground'||s.swimming||s.ladder||s.logs||s.build?.active||s.mapOpen||s.packOpen)return
    const x=-sin(s.yaw),z=-cos(s.yaw)
    const list=space.near(s.x+x*1.16,s.z+z*1.16)
    if(!list)return
    for(const t of list){
      if(t.treeId==null||t.felled)continue
      const a=t.x-s.x,b=t.z-s.z,d=a*x+b*z
      if(d<0||d>t.r+1.89||abs(a*z-b*x)>t.r+.126||abs(feet(s)-t.y)>1.6)continue
      if(s.y+d*Math.tan(s.pitch)>t.y&&!obstructed(t.x,max(t.y+.08,s.y),t.z,t))return t
    }
  }
  function findForage(){
    // Looking across a vehicle's door must still board it. Look down at
    // the ground to deliberately pick something up beside a wheel.
    if(s.pitch>-.48&&s.fleet?.nearest?.(s)||s.pitch>-.18&&(s.logs||s.axe||s.aim>.1))return
    const fx=-sin(s.yaw),fz=-cos(s.yaw),cp=cos(s.pitch),sp=sin(s.pitch)
    let best,score=Infinity
    for(const p of forage.nearby(s.x,s.z,2.55)){
      if(gathered.has(p.id))continue
      const x=p.x-s.x,z=p.z-s.z,y=p.y+.07-s.y,d=hypot(x,y,z)
      if(d>3.04||abs(feet(s)-p.y)>1.1)continue
      const fwd=x*fx+z*fz,dot=(fwd*cp+y*sp)/(d||1)
      if(dot<.46||dot<.75&&fwd<hypot(x,z)*.8)continue
      const rank=d+6*(1-dot)
      if(rank<score&&!obstructed(p.x,p.y+.08,p.z)){best=p;score=rank}
    }
    return best
  }
  // Storage ids start at 1000, the cars first and then the trailers.
  const carrier=id=>s.fleet?.cars[id]??s.fleet?.trailers?.find(t=>t.id===1000+id)
  // A full bed passes logs on to the trailer behind it.
  function loadable(box){
    if(box.stash.store.room('log'))return box
    const next=s.fleet?.cars[box.id-1000]?.trailer?.cargo
    return next?.stash.store.room('log')&&!s.team?.using?.(next)?next:null
  }
  const hasAxe=()=>carriedChopper(s.bag)
  const ready=()=>s.bag.count('stick')>=axeRecipe.stick&&s.bag.count('rock')>=axeRecipe.rock
  function recipe(){
    if(hasAxe())return kbd('pack')+'Right-click axe to equip'
    return kbd('axe')+'Crafting'+sep+(ready()?'Stone axe ready':axeProgress(s.bag))
  }
  // Only one-handed tools share the knife wrist. The saw and bow have
  // their own two-hand poses in the arms scene.
  function tool(knife){
    const id=s.axe==='chainsaw'||s.bow?null:s.axe
    if(!id&&!knife.hatchet?.visible)return
    if(id&&knife.axeId!==id){
      if(knife.hatchet)knife.main.remove(knife.hatchet)
      knife.axeId=id
      const axe=knife.hatchet=id==='axe'&&knife.axeModel?knife.axeModel:s.supplies.model({id})
      axe.scale.setScalar(74)
      // Seat the wrapped section in the fist. Its centreline curves
      // toward the poll, so tilt the entire haft into the finger channel.
      axe.rotation.set(PI/2,0,-.21,'ZXY')
      axe.position.set(.17,-.03,-.03).multiplyScalar(74).applyQuaternion(axe.quaternion)
      knife.main.add(axe)
    }
    for(const part of knife.main.children)part.visible=part===knife.hatchet?!!id:!id
  }
  function focus(){
    if(s.phase!=='ground'||!s.grounded||s.swimming||s.down||s.ladder||s.mapOpen||s.packOpen)return
    const rear=cargo()
    if(rear)return rear
    const p=findLog()
    if(p)return p
    const w=findWreck()||findForage()
    if(w&&!s.supplies?.focus?.(s))return w
  }

  // The host decides depletion, log ownership and cargo deposits in the
  // reliable work queue. Only the sender updates their private inventory.
  function action(kind,id,payload,from){
    if(!Number.isSafeInteger(id)||id<0)return false
    const peer=from==null?s:s.team?.crew?.[from],actor=peer?.latest??peer
    if(!actor||actor.phase!=='ground'||actor.down||actor.swimming)return false
    if(kind==='gather'){
      const p=forage.get(id)
      if(!p||p.kind!==payload||gathered.has(id)||!nearby(actor,p,3))return false
      gathered.add(id);mark('f',id,1)
      return p.kind
    }
    if(kind==='chop'){
      // Only an equipped axe can cut. Never trust a hit strength sent
      // by the guest or the numeric payload of an old knife attack.
      const axe=from==null?s.axe:s.team?.axeOf?.(from)
      if(!isAxe(axe)||payload!==axe||actor.logs||actor.climbing||actor.ladder)return false
      const t=trees[id]
      if(!t||t.felled||!nearby(actor,t,3.3))return false
      const n=min(cuts,(chops.get(id)??0)+chopPower(axe))
      chops.set(id,n)
      const by=from??s
      if(axe==='chainsaw')s.noise('chainsaw',t.x,t.z,{by,key:'saw'+(from??''),duration:4})
      else s.noise('chopAxe',t.x,t.z,{by})
      if(n===cuts){
        const yaw=Math.atan2(actor.x-t.x,actor.z-t.z),num=t.h<11?2:t.h<21?3:4
        mark('t',id,n,yaw)
        fell(t,yaw)
        for(let i=0;i<num;i++){
          // The outside billets roll farther from the axis of the fall.
          const side=(i-(num-1)/2)*.558+.045*cos(i*2.75+id)
          const d=1.67+(t.planter||0)+.33*sin(i*4.1+id*7.3)+.1*cos(i*5.2+id)
          const angle=yaw-side*.31+.046*sin(id+i*4.65)
          spawn(t.x-d*sin(yaw)+side*cos(yaw),t.y,t.z-d*cos(yaw)-side*sin(yaw),angle,
            {x:t.x,y:t.y+1.26+i*.55,z:t.z,duration:.86+.051*i,tilt:1.36})
        }
      }else mark('t',id,n)
      return n
    }
    if(kind==='split'){
      const axe=from==null?s.axe:s.team?.axeOf?.(from),p=logs.get(id)
      if(!p||!isAxe(axe)||payload!==axe||actor.logs||actor.climbing||actor.ladder||!nearby(actor,p,3.6))return false
      const n=min(splits,(logChops.get(id)??0)+chopPower(axe)),at=[p.x,p.y,p.z,p.yaw]
      const by=from??s
      if(axe==='chainsaw')s.noise('chainsaw',p.x,p.z,{by,key:'saw'+(from??''),duration:4})
      else s.noise('chopAxe',p.x,p.z,{by})
      if(n<splits)logChops.set(id,n)
      else{
        removeLog(id);mark('l',id,null)
        s.shadowAt=s.time+.05
      }
      // The log is gone by the time a guest hears back, so say where it lay.
      return {n,at}
    }
    if(kind==='take'){
      const p=logs.get(id)
      if(!p||!nearby(actor,p,4.42))return false
      removeLog(id);mark('l',id,null)
      s.shadowAt=s.time+.05
      return 1
    }
    if(kind==='salvage'){
      const w=wrecks[id],n=salvaged.get(id)??0
      if(!w||!nearby(actor,w,5)||n>=w.yield)return false
      salvaged.set(id,n+1);mark('w',id,n+1)
      return n+1
    }
    if(kind==='siphon'){
      const w=wrecks[id],taken=siphoned.get(id)??0
      if(!w||!(payload>0)||!nearby(actor,w,5))return false
      const n=round(min(payload,wreckLitres(id)-taken))
      if(!(n>0))return false
      siphoned.set(id,round(taken+n));mark('g',id,round(taken+n))
      return n
    }
    if(kind==='load'){
      const car=carrier(id),box=car?.cargo,speed=(car?.id>=1000?car.car:car)?.speed??0
      // The bed can be full while its trailer, a car's length back, is not.
      if(!box||!nearby(actor,car,car.id>=1000&&car.car?7.6:4.9)||abs(speed)>.28||s.team?.using?.(box))return false
      return box.stash.store.add('log',1)?false:1
    }
    return false
  }
  // Survival keeps its own account of the can in the player's hands.
  const fuelOnHand=()=>s.fuelLitres?.()??fuelCarried(s.bag)
  const vesselRoom=()=>s.fuelRoom?.()??fuelRoom(s.bag)
  const takeFuel=n=>s.drawFuel?s.drawFuel(n):drawFuel(s.bag,n)
  const storeFuel=n=>s.storeFuel?s.storeFuel(n):pourFuel(s.bag,n)
  const hasVessel=()=>Object.keys(fuelHeld).some(id=>s.bag.count(id))
  function fuelLeft(w){
    const id=w?.wreckId??w
    return wrecks[id]?round(wreckLitres(id)-(siphoned.get(id)??0)):0
  }
  // A small find on top of the thing itself is never worth a dropped stack.
  function bonus(id){
    if(!id||!s.bag.room(id))return ''
    s.bag.add(id,1);s.learn?.(id)
    return '   ·   '+goods[id].name+' +1'
  }
  function give(id){
    // A reply may arrive while the pack is being rearranged.
    if(s.bag.add(id,1))s.supplies.drop(s,{id,count:1})
    else s.emit('pickup')
    s.learn?.(id)
  }
  function lift(){
    if(s.logs>=2||s.phase!=='ground'||s.swimming||s.down||s.ladder||s.vehicle)return false
    s.logs++
    s.reload=-1;s.aim=0;s.trigger=s.ads=s.tap=s.strike=s.stab=false
    s.emit('pickup')
    return true
  }
  function shoulder(area,i){
    const store=s.storeOf(area),item=store?.cells[i]
    if(item?.id!=='log'||!lift())return false
    if(--item.count===0)store.cells[i]=null
    store.trim()
    return true
  }
  function result(kind,id,payload,reward){
    if(!reward){
      if(kind==='load'){if(!lift())give('log');s.tell('Cargo unavailable')}
      else if(kind==='take'||kind==='split')s.tell('Log already taken')
      else if(kind==='gather')s.tell('Already gathered',1)
      else if(kind==='siphon')s.tell('The tank is dry',1)
      return
    }
    if(kind==='gather'){
      if(reward!==payload||!['stick','rock'].includes(reward))return
      give(reward)
      s.tell(goods[reward].name+' +1'+bonus(foragedWith(id,reward))+(hasAxe()?'':ready()?'   ·   ['+key('axe')+'] Open crafting':'   ·   Stone axe   ·   '+axeProgress(s.bag)),2.6)
    }else if(kind==='take'){
      if(payload||!lift())give('log')
    }else if(kind==='load'){
      s.tell('Loaded pine log   ·   '+carrier(id).cargo.name,1)
      s.emit('arrange')
    }else if(kind==='salvage'){
      give('metal')
      const left=wrecks[id].yield-reward
      s.tell('Scrap steel +1   ·   '+(left?left+' left':'Wreck stripped'),1.4)
    }else if(kind==='siphon'){
      storeFuel(reward)
      const left=fuelLeft(id)
      s.emit('fuelSiphon',wrecks[id])
      s.tell('Fuel +'+reward+' L   ·   '+(left?left+' L left':'Tank dry'),1.8)
    }else if(kind==='split'){
      const {n,at:[x,y,z,yaw]}=reward,done=n>=splits,at={x,y,z,surface:'wood'}
      if(payload==='chainsaw')takeFuel(sawLitres*.5)
      s.build?.splinters?.({x,y:y+.2,z},done?4:2)
      s.emit(done?'logSnap':'chopAxe',at)
      if(!done){s.tell('Splitting log · '+n+' / '+splits,1.1);return}
      const left=s.bag.add('wood',splitPlanks)
      // What the pack has no room for stays where the log was.
      if(left)s.supplies.leave({x,y,z},{id:'wood',count:left},yaw,s.time)
      s.learn?.('wood')
      s.tell(goods.wood.name+' +'+splitPlanks+(left?'   ·   '+left+' left on the ground':''),1.6)
    }else if(kind==='chop'){
      const per=chopPower(payload)
      if(payload==='chainsaw')takeFuel(sawLitres)
      s.tell(reward===cuts?'Timber down'+bonus(hasResin(id)&&'resin'):goods[payload].name+'   ·   '+Math.ceil(reward/per)+' / '+Math.ceil(cuts/per),1.1)
      if(reward===cuts)s.emit('build')
    }
  }
  function request(kind,id,payload){
    if(!s.team?.harvest?.(kind,id,payload))result(kind,id,payload,action(kind,id,payload))
    return true
  }
  // A saw needs something in the can before it cuts anything.
  function rev(at,litres=sawLitres){
    if(s.axe!=='chainsaw')return true
    if(fuelOnHand()<litres){s.tell('The saw is dry. Carry a fuel can.');s.emit('empty');return false}
    s.emit('chainsawRev',at)
    return true
  }
  // Swing the axe at a log on the ground. True when there was one to hit.
  function chopLog(){
    const p=splittable()
    if(!p)return false
    if(rev(p,sawLitres*.5))request('split',p.id,s.axe)
    return true
  }
  // Timber that was turned away at a building site comes back.
  function reclaim(){if(!lift())give('log')}
  function salvage(w){
    if((salvaged.get(w.wreckId)??0)>=w.yield)s.tell('Wreck stripped')
    else if(!s.bag.room('metal'))s.full()
    else return request('salvage',w.wreckId,1)
    return true
  }
  function siphon(w){
    const left=fuelLeft(w),room=vesselRoom()
    if(!left)s.tell('The tank is dry')
    else if(!hasVessel())s.tell('Needs a fuel can or a bottle')
    else if(!(room>0))s.tell('No empty can to fill')
    else return request('siphon',w.wreckId,min(left,room))
    return true
  }
  function strike(hit){
    if(hit.surface==='bark'){
      const id=hit.tree?.treeId??hit.object?.treeId
      if(id!=null){
        if(!s.axe){
          s.tell(hasAxe()?'['+key('pack')+'] Right-click axe to equip':'Axe required   ·   ['+key('axe')+']   '+axeProgress(s.bag))
          return false
        }
        return rev(trees[id])&&request('chop',id,s.axe)
      }
    }
    if(hit.surface==='metal'&&!hit.vehicle){
      for(const o of space.near(hit.x,hit.z)??[])if(o.wreckId!=null&&
        abs(hit.x-o.x)<o.halfX+.08&&abs(hit.z-o.z)<o.halfZ+.08)return salvage(o)
    }
    return false
  }
  function use(){
    const p=focus(),bundle=s.keys.has('ShiftLeft')||s.keys.has('ShiftRight')
    if(p?.stash){
      if(s.team?.using?.(p))s.tell('A teammate is using the cargo')
      else if(!s.logs){if(s.openPack)s.openPack();else s.press('Tab')}
      else{
        const box=loadable(p)
        if(box){
          s.logs--
          return request('load',box.id-1000,1)
        }
        s.tell('Cargo full')
      }
      return true
    }
    if(p?.wreckId!=null){
      const stripped=(salvaged.get(p.wreckId)??0)>=p.yield
      return bundle||stripped&&hasVessel()&&fuelLeft(p)?siphon(p):salvage(p)
    }
    if(p?.kind==='stick'||p?.kind==='rock'){
      if(!s.bag.room(p.kind)){s.full();return true}
      return request('gather',p.id,p.kind)
    }
    if(p){
      if(bundle&&!s.bag.room('log'))s.full()
      else if(!bundle&&s.logs>=2)s.tell('Carrying two logs')
      else return request('take',p.id,bundle?1:0)
      return true
    }
    if(bundle&&s.logs){
      if(!s.bag.room('log'))s.full()
      else{s.logs--;give('log')}
      return true
    }
    return false
  }
  // A packed log put back on the ground uses the same pickup, physics
  // and squad ownership as one released from the shoulder.
  function placeLog(drop=true,side=0){
    const yaw=s.yaw
    const fx=-sin(yaw),fz=-cos(yaw),ground=feet(s)
    let d=drop?.81:clamp(2.69+sin(s.pitch)*1.64,1.21,4)
    while(d>.19&&obstructed(s.x+d*fx,ground+.4,s.z+d*fz))d-=.18
    spawn(s.x+d*fx-side*fz,ground,s.z+d*fz+side*fx,yaw+PI/2,
      {x:s.x,y:s.y-.18,z:s.z,duration:drop?.45:.64,tilt:.16})
  }
  function toss(drop=false){
    if(!s.logs)return false
    placeLog(drop,drop?(s.logs===2?.24:-.24):0)
    s.logs--
    s.emit('arrange')
    return true
  }
  function dropAll(){while(s.logs>0)toss(true)}
  function prompt(){
    if(s.mapOpen||s.mapProgress>0)return ''
    const p=focus()
    const lift=()=>kbd('use')+'Lift log',bundle=()=>kbd('sprint','use')+'Pack log'
    const carrying=()=>s.logs+' / 2 logs'+sep+kbd('toss')+'Toss'+sep+kbd('sprint','toss')+'Drop'
    if(p?.stash){
      const box=s.logs&&loadable(p)||p
      return kbd('use')+(s.logs?'Load log':'Open')+'   ·   '+box.name+sep+box.stash.store.size+' slots'+
        (!s.logs&&s.fleet?.coupling?.(s)?sep+'Look down for the coupling':'')
    }
    if(p?.wreckId!=null){
      const n=p.yield-(salvaged.get(p.wreckId)??0),litres=hasVessel()?fuelLeft(p):0
      const siphons=litres?'Siphon fuel   ·   '+litres+' L':''
      if(!n)return siphons?kbd('use')+siphons:'Wreck stripped'
      return kbd('use')+'Salvage steel   ·   '+n+' left'+(siphons?sep+kbd('sprint','use')+siphons:'')
    }
    if(p?.kind==='stick'||p?.kind==='rock')
      return kbd('use')+'Take '+p.kind+(!s.bag.room(p.kind)?sep+'No room':hasAxe()?'':sep+recipe())
    if(p)return (s.logs<2?lift()+sep:'')+bundle()+(s.logs?sep+carrying():splittable()===p?sep+kbd('fire')+'Split into planks':'')
    if(s.logs&&!s.supplies?.focus?.(s))return carrying()+sep+bundle()+sep+kbd('axe')+'Craft planks'
    const t=trunk()
    if(t&&!s.supplies?.focus?.(s)){
      if(!s.axe)return recipe()
      const per=chopPower(s.axe)
      return kbd('fire')+'Chop with '+goods[s.axe].name.toLowerCase()+sep+Math.ceil((chops.get(t.treeId)??0)/per)+' / '+Math.ceil(cuts/per)
    }
    return ''
  }
  function update(dt,camera){view?.update(dt,camera,logs,felled,revision);forage.update(camera,gathered)}
  return {logs,felled,chops,logChops,salvaged,siphoned,chopLog,reclaim,fuelLeft,siphon,forage,gathered,action,result,use,prompt,strike,shoulder,placeLog,toss,dropAll,cargo,tool,update,reset,save,load,drain,apply}
}
