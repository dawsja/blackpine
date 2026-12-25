import {piece,kinds,key,cost,stability,strength,obstruction,pick,snap,maxHealth} from './build-grid.js'
import {createStash,drawFuel,fuelCarried,goods,isAxe,pourFuel} from './inventory.js'
import {buildRooms} from './shelters.js'
import {install,removePhysics,mount,nearLadder,release,landing} from './build-physics.js'
import {floorAt} from './footing.js'
import {createBuildShade} from './build-shade.js'
import {materialName,planBook,planOrder} from './build-plans.js'
import {survivalGoods} from './survival-catalog.js'
import {dayLength} from './weather.js'
import {kbd} from './bindings.js'

const {abs,hypot,min,max,round,ceil,floor}=Math
// The first three have columns of their own in a row. The rest came later
// and are only written for the pieces that use them.
const legacy=['wood','metal','hardware'],extras=['rope','stick','rock','tarp','wire','parts','battery','cloth']
export const materials=[...legacy,...extras]
const bill=(first,more)=>{
  const paid={}
  legacy.forEach((id,i)=>{paid[id]=first[i]||0})
  if(Array.isArray(more))extras.forEach((id,i)=>{if(more[i]>0)paid[id]=more[i]})
  return paid
}
// ---- Homestead stations ----
// Rates are per second. Everything below runs once a second on the host.
export const racks={
  dryingRack:{strips:3,time:180,make:()=>'jerky'},
  smoker:{strips:4,time:75,make:id=>id==='fish'?'saltedFish':'jerky'}
}
const raw=['venison','rabbit','fish']
export const cisternLitres=6,generatorLitres=12,floodRange=24,alarmRange=2.2
const tank=n=>round(n*1000)/1000
const growTime=1.5*dayLength,fireLimit=900,batteryTime=420
const crop={herbs:3,food:2}
// Seconds on a fire. A plank is worth three sticks, a whole log twice that.
const burn={stick:60,wood:180,log:360,charcoal:survivalGoods.charcoal.fuel,resin:survivalGoods.resin.fuel}
const stationKinds=new Set(['dryingRack','smoker','workbench','cistern','garden','generator','floodlight','alarm','campfire','leanto','bunk'])
export const isStation=p=>stationKinds.has(p?.kind)
const blank={
  dryingRack:()=>({drying:[]}),smoker:()=>({drying:[],fuel:0,smoking:false,lit:false}),
  cistern:()=>({waterCap:cisternLitres}),garden:()=>({planted:false,growth:0}),
  generator:()=>({fuel:0,running:false}),floodlight:()=>({on:false,charge:1,powered:false}),
  alarm:()=>({tripped:false}),campfire:()=>({fuel:0,lit:false})
}
const flags=['lit','running','smoking','powered','on','planted','tripped']
const pack=p=>[flags.reduce((n,id,i)=>n|(p[id]?1<<i:0),0),tank(p.fuel??0),tank(p.growth??p.charge??0),
  ...(p.drying?.length?[p.drying.map(a=>[a.id,tank(a.t),+a.ruined])]:[])]
function unpack(p,state){
  Object.assign(p,blank[p.kind]?.())
  if(!Array.isArray(state))return
  const [bits,fuel,part,strips]=state
  flags.forEach((id,i)=>{if(id in p)p[id]=!!(bits&1<<i)})
  if('fuel' in p)p.fuel=max(0,Number(fuel)||0)
  for(const id of ['growth','charge'])if(id in p)p[id]=min(1,max(0,Number(part)||0))
  if(p.drying)p.drying=(Array.isArray(strips)?strips:[]).filter(a=>Array.isArray(a)&&raw.includes(a[0]))
    .slice(0,racks[p.kind].strips).map(([id,t,ruined])=>({id,t:min(1,max(0,Number(t)||0)),ruined:!!ruined}))
}
const ready=a=>a.t>=1&&!a.ruined
// Local boxes [across, up, forward, width, height, depth]. A wire on two
// stakes stops nobody, and a lean-to is open at the front.
const hulls={alarm:[],
  leanto:[[0,0,-1.12,2.7,.62,.22],[-1.36,0,1.12,.12,1.75,.12],[1.36,0,1.12,.12,1.75,.12]],
  floodlight:[[0,0,0,.5,2.3,.5]],
  dryingRack:[[-1.03,0,0,.16,1.9,1.2],[1.03,0,0,.16,1.9,1.2],[0,1.72,0,2.4,.16,.14]]}
const sum=(a,b)=>{for(const [id,n] of Object.entries(b))a[id]=(a[id]||0)+n;return a}
const enough=(paid,price)=>Object.entries(price).every(([id,n])=>paid[id]>=n)
export const recipeText=price=>Object.entries(price).filter(([,n])=>n).map(([id,n])=>n+' '+(id==='wood'&&n===1?'plank':materialName(id))).join(' · ')
export function missing(p){
  const price=cost(p.kind,p.tier)
  for(const id in price)price[id]-=p.paid[id]||0
  return price
}
// What one pine log off the shoulder is worth in a plan, and how many cuts
// open a window in a plank wall. The saw and the hatchet bite twice as deep.
const planksPerLog=2,windowCuts=3,carveFuel=.25
const carving=id=>id==='hatchet'||id==='chainsaw'?2:1
const isStore=p=>p.kind==='bench'||p.kind==='crate'
const toggleable=p=>['door','gate','hatch','window'].includes(p.kind)
function encode(p,full){
  const row=[p.id,kinds.indexOf(p.kind),p.gx,p.gy,p.gz,p.q,p.tier,p.hp,
    +p.ground|(+p.built<<1)|(+p.open<<2),...legacy.map(id=>p.paid[id]||0),
    Math.floor(p.at*100)/100,round(p.water*1000),p.door?.integrity,p.door?.boards,p.door?.side,full?p.stash:undefined]
  // Rows of the original pieces are the same as they always were.
  if(extras.some(id=>p.paid[id]))row[18]=extras.map(id=>p.paid[id]||0)
  if(p.built&&blank[p.kind]){row[18]??=null;row[19]=pack(p)}
  if(p.notches>0){row[18]??=null;row[19]??=null;row[20]=p.notches}
  return row
}
const args=p=>[p.kind,p.gx,p.gy,p.gz,p.q,p.tier]
const valid=a=>Array.isArray(a)&&a.length===6&&kinds.includes(a[0])&&a.slice(1).every(Number.isInteger)
  &&abs(a[1])<190&&abs(a[3])<190&&abs(a[2])<500&&a[4]>=0&&a[4]<4&&a[5]>0&&a[5]<=3

export function createBuilding(s,{scene,mesh,burst}={}){
  const shade=scene&&createBuildShade(scene,s.land)
  const pieces=new Map(),slots=new Map(),dirty=new Map(),stores=new Map(),ladders=new Set(),barrels=new Set(),doors=new Set(),stations=new Set()
  const emitters={generators:[],fires:[],floodlights:[]}
  let nodes=new Map(),proposed=nodes,inside=null,repeat=0,checkAt=0,fillTime=0,listenAt=0
  const api={pieces,slots,active:false,index:0,q:0,tier:1,offset:0,ghost:null,feeding:null,
    get kind(){return kinds[api.index]},get size(){return pieces.size},
    home:id=>stores.get(id),storage:()=>stores.values(),inside:(x,y,z)=>inside?.(x,y,z),
    reset,preview,place,feed,action,reject,accept,save,load,changes,apply,damage,refresh,
    use,press,cycle,step,tick,focus,nearStore,below,climb:id=>mount(s,pieces.get(id)),hit,breach,board,
    notch,splinters,prompt,covered,nearFire,nearWorkbench,nearShelter,activeEmitters,job:null}
  api.book=planBook(s,api)
  function refresh(){
    inside=pieces.size?buildRooms(pieces,slots):null
    s._homeSh=null
  }
  function recalc(){
    nodes=stability(pieces.values())
    proposed=nodes
    // Copy support values, never let a free ghost become load-bearing.
    for(const p of pieces.values())if(!p.built){
      proposed=stability(Array.from(pieces.values(),b=>({...b})),true)
      break
    }
    refresh()
  }
  function mark(p,visual=true){
    if(p.type==='FLOOR')s.forest?.cover?.(p,pieces.has(p.id)&&p.built)
    if(!s.team||s.team.host)dirty.set(p.id,pieces.has(p.id)?p:null)
    if(visual)mesh?.dirty(p)
  }
  function solidify(p){
    install(s,p,scene)
    const boxes=hulls[p.kind]
    if(!boxes)return
    for(const o of p.solids)s.space.remove(o)
    p.solids=boxes.map(([u,b,v,w,h,d])=>{
      const halfX=(p.nx?d:w)/2,halfZ=(p.nx?w:d)/2
      const o={x:p.x+p.nz*u+p.nx*v,z:p.z-p.nx*u+p.nz*v,y:p.y+b,h,halfX,halfZ,r:hypot(halfX,halfZ),
        deck:false,roofOnly:false,noRoof:true,build:p,surface:p.tier===3?'metal':'wood'}
      s.space.add(o)
      return o
    })
  }
  function init(p,saved){
    if(p.built){
      if(isStation(p)||p.kind==='fire'){
        for(const [id,v] of Object.entries(blank[p.kind]?.()??{}))p[id]??=v
        stations.add(p)
      }
      // A wire is mounted like a wall but nobody has to break through it.
      if(p.kind==='alarm')p.type='WIRE'
      if(isStore(p)){
        p.stash??=createStash(saved)
        p.sign={x:p.x+p.nx*.18,y:p.y+.31,z:p.z+p.nz*.18,nx:p.nx,nz:p.nz,height:.65}
        p.door=p.sign;p.doors=[];p.outline=[[p.x,p.z]]
        stores.set(p.id,p)
      }
      if(p.kind==='ladder')ladders.add(p)
      if(p.kind==='barrel')barrels.add(p)
      if(p.kind==='door')doors.add(p)
      solidify(p)
      shade?.topology(p,true)
    }
    pieces.set(p.id,p)
    for(const id of p.keys)slots.set(id,p)
    mark(p)
  }
  function unmount(p){
    if(p.built)shade?.topology(p,false)
    if(isStore(p))p.door=null
    removePhysics(s,p)
    ladders.delete(p);barrels.delete(p);doors.delete(p);stores.delete(p.id);stations.delete(p)
    if(p.running)s.ecology?.silence?.(p.id)
    if(api.job?.p===p)api.job=null
  }
  function erase(p){
    unmount(p)
    for(const id of p.keys)slots.delete(id)
    pieces.delete(p.id);mark(p)
    if(s.base===p)s.base=null
    if(s.ladder?.id===p.id)release(s)
  }
  function reset(){
    if(api.book.visible||api.book.switching)s.paper.reset()
    for(const p of pieces.values())erase(p)
    mesh?.reset();shade?.reset();dirty.clear();recalc()
    Object.assign(api,{active:false,ghost:null,feeding:null,job:null,index:0,q:0,tier:1,offset:0})
    repeat=checkAt=fillTime=listenAt=0
  }
  function save(){return Array.from(pieces.values(),p=>encode(p,true))}
  function changes(){
    const rows=Array.from(dirty,([id,p])=>p?encode(p,false):[id])
    dirty.clear()
    return rows
  }
  function load(rows){reset();apply(rows);dirty.clear()}
  function apply(rows){
    let topology=false,rooms=false
    for(const row of rows??[]){
      const [id,k,gx,gy,gz,q,tier,hp,flags,wood,metal,hardware,at,water,integrity,boards,side,stash,more,state,cuts]=row
      const notches=kinds[k]==='wall'&&tier===1&&Number.isInteger(cuts)&&cuts>0&&cuts<windowCuts?cuts:0
      const paid=bill([wood,metal,hardware],more)
      const old=pieces.get(id)
      if(row.length===1){if(old){erase(old);topology=true}continue}
      const vals=[kinds[k],gx,gy,gz,q,tier]
      if(!valid(vals))continue
      const p=piece(...vals)
      if(p.id!==id)continue
      const same=old&&old.kind===p.kind&&old.q===q
      if(same&&old.tier===tier&&old.built===!!(flags&2)&&!stash){
        const open=!!(flags&4)
        const visual=old.hp!==hp||old.open!==open||(old.notches||0)!==notches
        if(notches||old.notches)old.notches=notches
        Object.assign(old,{hp,water:water/1000,at,paid})
        if(old.built&&blank[old.kind]){
          const quiet=old.tripped
          unpack(old,state)
          if(old.tripped&&!quiet)clatter(old)
        }
        if(old.kind==='door'&&old.door){
          const d=old.door
          if(d.open!==open){
            const point=open?{x:d.x+side*d.nx,z:d.z+side*d.nz}:null
            if(!d.toggle(point))d.setOpen(open?side:0)
          }
          if(d.boards!==boards)d.barricade(boards)
          Object.assign(d,{boards,integrity,broken:integrity===0})
        }
        if(old.open!==open){
          rooms=true
          old.open=open
          if(old.kind!=='door'){removePhysics(s,old);install(s,old,scene)}
        }
        if(visual)mark(old)
        continue
      }
      topology=true
      const ref=same?old:p
      if(old){
        if(!same)erase(old)
        else unmount(old)
      }
      Object.assign(ref,{tier,maxHp:p.maxHp,hp,built:!!(flags&2),ground:!!(flags&1),open:!!(flags&4),
        paid,at,water:water/1000,integrity,boards,side})
      if(notches||ref.notches)ref.notches=notches
      if(ref.built&&blank[ref.kind])unpack(ref,state)
      init(ref,stash)
    }
    if(topology)recalc()
    else if(rooms)refresh()
  }
  function preview(){
    const p=snap(s,pieces.values(),api.kind,api.q,api.tier,api.offset)
    p.reason=obstruction(s,p,slots)
    p.support=strength(p,proposed)
    if(!p.reason&&!p.support)p.reason='Needs structural support'
    return api.ghost=p
  }
  function place(p=preview()){
    if(p.reason){s.tell(p.reason,1);return false}
    return request('place',p.id,args(p))
  }
  function focus(distance=4.3){
    if(!pieces.size)return null
    return pick(s,pieces.values(),distance)?.p
  }
  function nearStore(){
    if(!stores.size)return
    const p=focus(2.6)
    if(p?.stash)return p
    for(const b of stores.values())if(hypot(b.x-s.x,b.z-s.z)<1.85&&abs(s.y-1.68-b.y)<1.05)return b
  }
  function below(p){
    if(p?.kind!=='hatch'||!p.open||s.y<p.y+.95||hypot(s.x-p.x,s.z-p.z)>2.15)return
    for(const rail of ladders)if(rail.gx===p.gx&&rail.gz===p.gz&&rail.gy+4===p.gy&&(rail.q+2)%4===p.q)return rail
  }
  function refund(mats){
    for(const [id,n] of Object.entries(mats)){
      if(!(n>0)||!goods[id])continue
      const count=s.bag.add(id,n)
      s.learn?.(id)
      if(count)s.supplies?.drop?.(s,{id,count})
    }
  }
  // Survival keeps its own account of the can in the player's hands.
  const fuelOnHand=()=>s.fuelLitres?.()??fuelCarried(s.bag)
  const takeFuel=n=>s.drawFuel?s.drawFuel(n):drawFuel(s.bag,n)
  const returnFuel=n=>s.storeFuel?s.storeFuel(n):pourFuel(s.bag,n)
  function accept(action,id,arg,reward){
    if(reward.mats)refund(reward.mats)
    if(reward.drink){s.hydration=min(100,s.hydration+45);s.emit('consume')}
    if(reward.litres>0)returnFuel(reward.litres)
    if(reward.canteen&&s.survival)s.survival.canteen=min(4,(s.survival.canteen||0)+reward.canteen)
    if(reward.tell)s.tell(reward.tell,2.4)
    if(reward.sound)s.emit(reward.sound,pieces.get(id))
    if(arg?.log)splinters(pieces.get(id))
    if(action==='notch'){
      if(arg.axe==='chainsaw')takeFuel(carveFuel)
      splinters(pieces.get(id),reward.mats?4:2)
    }
  }
  // Chips and sawdust off a piece, for the one who is working on it.
  function splinters(p,n=2){
    if(p&&burst)for(let i=0;i<n;i++)burst({build:p,surface:'wood',
      x:p.x+(Math.random()-.5)*(.2+abs(p.nz??0)),y:p.y+(p.h??0)*(.45+.25*Math.random()),z:p.z+(Math.random()-.5)*(.2+abs(p.nx??0))})
  }
  function reject(action,id,arg){
    // The planks were still a log when they left the shoulder.
    if(arg?.log)s.harvest.reclaim()
    else if(arg?.paid)refund(arg.paid)
    if(arg?.litres>0)returnFuel(arg.litres)
    if(action==='station')s.tell('Somebody got there first',1.35)
    else if(action!=='hit')s.tell('Site changed · Check clearance and support',1.35)
  }
  function request(op,id,arg){
    if(s.team?.build?.(op,id,arg))return true
    const result=action(op,id,arg)
    if(!result){reject(op,id,arg);return false}
    if(typeof result==='object')accept(op,id,arg,result)
    return true
  }
  function pay(p,op,paid){
    for(const [id,n] of Object.entries(paid))if(s.bag.count(id)<n){
      s.tell('Requires '+recipeText(paid),1.4);return false
    }
    for(const [id,n] of Object.entries(paid))s.bag.remove(id,n)
    if(!request(op,p.id,{paid,tier:p.tier}))return false
    s.emit('build',p)
    return true
  }
  function feed(p){
    if(!p||p.built)return false
    if(!strength(p,nodes)){s.tell('Construct the support first',1);return false}
    const needs=missing(p),wood=shoulderWood(p)
    if(wood){
      s.logs--
      return request('feed',p.id,{paid:{wood},log:true,tier:p.tier})
    }
    const id=materials.find(id=>needs[id]&&s.bag.count(id))
    if(!id){s.tell('Needs '+recipeText(needs),1);return false}
    return pay(p,'feed',{[id]:1})
  }
  // Planks this plan would take from the log on the player's shoulder. The
  // timber system looks after logs, so without one there is nothing to give.
  function shoulderWood(p){
    return !p.built&&s.harvest&&s.logs>0?min(planksPerLog,max(0,missing(p).wood||0)):0
  }
  // One swing of an axe at a plank wall. Three open a window in it.
  function notch(p,axe){
    if(!p?.built||p.kind!=='wall'||p.tier!==1||!isAxe(axe))return false
    if(axe==='chainsaw'&&fuelOnHand()<carveFuel){
      s.tell('The saw is dry. Carry a fuel can.');s.emit('empty');return false
    }
    return request('notch',p.id,{axe})
  }
  // The same boards with a hole in them, so the piece keeps its place, its
  // age and the wood in it, less the plank that was cut out.
  function openWindow(p){
    const {hp,support,ground}=p,frame=piece('window',p.gx,p.gy,p.gz,p.q,p.tier)
    unmount(p)
    Object.assign(p,frame,{name:'Window',notches:0,hp:min(hp,frame.maxHp),built:true,support,ground,at:p.at,
      paid:{...p.paid,wood:max(0,(p.paid.wood||0)-1)}})
    init(p);recalc()
    s.shadowAt=s.time+.05
  }
  function scatter(p,ratio){
    const place={x:p.x,y:floorAt(s.land,p.x,p.z,p.y),z:p.z}
    const leave=item=>s.supplies?.leave?.({...place,x:p.x+(Math.random()-.5)*.95,z:p.z+(Math.random()-.5)*.95},item,Math.random()*3,s.time)
    for(const [id,n] of Object.entries(p.paid)){
      const count=round(n*ratio)
      if(count)leave({id,count})
    }
    if(p.stash)for(const item of [...p.stash.cells,...p.stash.slots])if(item)leave(item)
    if(p.built&&p.drying)for(const a of p.drying)if(!a.ruined)leave({id:ready(a)?racks[p.kind].make(a.id):a.id,count:1})
    if(p.built){
      if(hypot(p.x-s.x,p.z-s.z)<32){
        s.emit('break',p)
        for(let j=0;j<4;j++)burst?.({build:p,x:p.x+Math.random()-.5,y:p.y+p.h*Math.random(),z:p.z+Math.random()-.5,surface:p.tier===3?'metal':'wood'})
      }
    }
  }
  function destroy(p,demo=false){
    erase(p);recalc()
    const fallen=[]
    for(const b of pieces.values())if(b.built&&!b.support)fallen.push(b)
    for(const b of fallen)erase(b)
    if(fallen.length)recalc()
    for(const b of fallen)scatter(b,.35)
    scatter(p,demo?0:.35)
    if(!demo)return true
    const mats={}
    for(const [id,n] of Object.entries(p.paid))mats[id]=s.time-p.at<=60?n:round(n*.5)
    return {mats}
  }
  function damage(p,amount){
    if(!p?.built||!pieces.has(p.id))return false
    p.hp=max(0,p.hp-amount)
    if(!p.hp)return destroy(p)
    mark(p)
    return false
  }
  function hit(p,amount,leaf=false){
    return request('hit',p.id,{amount,leaf})
  }
  function breach(target,amount,actor){
    if(target.build){
      const d=target
      if(d.open)return true
      s.breachDoor(d,amount,actor)
      d.build.open=d.open
      mark(d.build)
      if(d.open)refresh()
      return d.open
    }
    if(s.time-(target.lastHit??-1)>.35){target.lastHit=s.time;s.emit('pound',target)}
    return damage(target,amount)
  }
  function board(p){
    if(!p?.door||p.kind!=='door')return false
    if(p.open)s.tell('Close the door first')
    else if(p.door.boards>=3)s.tell('Fully reinforced')
    else pay(p,'board',{wood:1})
    return true
  }
  function action(op,id,arg,from){
    const peer=from==null?s:s.team?.crew?.[from]
    const actor=peer?.latest??peer
    if(!actor)return false
    if(op==='place'){
      if(!valid(arg))return false
      const b=piece(...arg)
      if(b.id!==id||hypot(actor.x-b.x,actor.z-b.z)>10||abs(actor.y-b.y)>10||obstruction(s,b,slots)||!strength(b,proposed))return false
      b.at=s.time
      init(b);recalc()
      return true
    }
    const p=pieces.get(id)
    if(!p)return false
    if(op!=='hit'&&(hypot(actor.x-p.x,actor.z-p.z)>8||abs(actor.y-p.y)>8))return false
    if(op==='demolish')return destroy(p,true)
    const paid=arg?.paid,d=p.kind==='door'?p.door:null
    if(op==='feed'){
      if(!paid||p.built||arg.tier!==p.tier||!strength(p,nodes))return false
      let given
      if(arg.log){
        const {wood}=paid
        if(arg.log!==true||!Number.isInteger(wood)||wood<1||wood>planksPerLog||!(wood<=missing(p).wood))return false
        given={wood}
      }else{
        const material=materials.find(id=>paid[id]===1&&missing(p)[id]>0)
        if(!material)return false
        given={[material]:1}
      }
      const next=sum({...p.paid},given)
      if(enough(next,cost(p.kind,p.tier))){
        if(obstruction(s,p,slots,true))return false
        p.hp=p.maxHp;p.built=true;p.at=s.time
        init(p);recalc()
      }
      p.paid=next;mark(p,p.built)
      return arg.log?{sound:'logSnap'}:true
    }
    if(!p.built)return false
    switch(op){
      case 'hit':
        if(!(arg.amount>0&&arg.amount<=120))return false
        if(arg.leaf&&d&&!d.open)breach(d,arg.amount,actor)
        else damage(p,arg.amount)
        return true
      case 'upgrade':{
        if(p.tier>=3||p.tier!==arg.tier||!enough(paid,cost(p.kind,p.tier+1)))return false
        sum(p.paid,cost(p.kind,++p.tier))
        p.hp=p.maxHp=maxHealth(p.kind,p.tier)
        if(p.notches)p.notches=0
        if(d)Object.assign(p,{boards:d.boards,integrity:d.integrity,side:d.side})
        unmount(p);init(p);recalc()
        break
      }
      case 'repair':
        if(p.hp===p.maxHp&&!p.notches&&(!d||d.integrity>=60+70*d.boards)||!paid[p.tier===3?'metal':'wood'])return false
        p.hp=min(p.maxHp,p.hp+ceil(p.maxHp*.5))
        if(p.notches)p.notches=0
        if(d){d.integrity=60+70*d.boards;d.broken=false}
        break
      case 'board':
        if(!d||d.open||d.boards>=3||paid.wood!==1)return false
        d.barricade(++d.boards);d.integrity=max(60,d.integrity)+70;d.broken=false
        break
      case 'toggle':
        if(!toggleable(p)||p.open!==arg.open)return false
        if(d){
          if(d.boards){
            d.barricade(--d.boards);d.integrity=min(d.integrity,60+d.boards*70);mark(p)
            return {mats:{wood:1}}
          }
          if(d.broken||!d.toggle(actor))return false
          p.open=d.open
        }else{
          if(p.open&&(p.kind==='hatch'||p.kind==='gate')){
            const caught=a=>{
              const u=(a.x-p.x)*p.nz-(a.z-p.z)*p.nx,v=(a.x-p.x)*p.nx+(a.z-p.z)*p.nz
              if(p.kind==='hatch')return abs(u)<.79&&abs(v-.78)<.84&&a.y>p.y-.1&&a.y<p.y+1.79
              return abs(u)<3.26&&v>-.41&&v<3.06&&a.y>p.y-.1&&a.y<p.y+p.h+1.6
            }
            if((s.team?.prey?.()??[s]).some(caught)||p.kind==='gate'&&s.fleet?.cars.some(a=>hypot(a.x-p.x,a.z-p.z)<4))return false
          }
          p.open=!p.open
          removePhysics(s,p);install(s,p,scene)
        }
        refresh();s.emit('door',p);s.shadowAt=s.time+.61
        break
      case 'drink':
        if(p.kind==='cistern'){
          if(p.water<.5)return false
          p.water=tank(p.water-.5);mark(p,false);return {drink:true}
        }
        if(p.kind!=='barrel'||p.water<.25)return false
        p.water-=.25;mark(p);return {drink:true}
      case 'station':return operate(p,arg??{})
      case 'notch':{
        // As with a tree, only the axe the host knows to be in hand counts.
        const axe=arg?.axe
        if(p.kind!=='wall'||p.tier!==1||!isAxe(axe)||from!=null&&s.team?.axeOf?.(from)!==axe||
          hypot(actor.x-p.x,actor.z-p.z)>4.5)return false
        p.notches=min(windowCuts,(p.notches||0)+carving(axe))
        if(p.notches<windowCuts){
          mark(p)
          return {sound:'wallChop',tell:'Carving window · '+p.notches+' / '+windowCuts}
        }
        openWindow(p)
        return {mats:{wood:1},sound:'wallChop',tell:'Window carved · Plank +1'}
      }
      default:return false
    }
    mark(p)
    return true
  }
  function cycle(delta){
    const i=planOrder.indexOf(api.kind)
    api.index=kinds.indexOf(planOrder[(i+delta+kinds.length)%kinds.length]);api.offset=0
    if(api.book.open)api.book.centre()
    s.emit('card')
  }
  function press(k){
    if(s.ladder){
      if(k==='Space')release(s,true)
      if(k==='KeyE'){
        const p=pieces.get(s.ladder.id)
        const above=p&&landing(p,slots)
        if(above?.hatch&&!above.deck.open)request('toggle',above.deck.id,{open:false})
        else release(s)
      }
      return true
    }
    if(api.book.open){api.book.press(k);return true}
    if(k==='KeyV'){s.paper.toggle(api.book);return true}
    if(k==='KeyT'&&s.logs){s.harvest?.toss(s.keys.has('ShiftLeft')||s.keys.has('ShiftRight'));return true}
    if(!api.active)return false
    if(k==='Fire'){
      if(place()){
        s.tell(api.ghost.name+'  ·  Plan placed',1.2)
        if(!s.keys.has('ShiftLeft')&&!s.keys.has('ShiftRight')){
          api.active=false;api.ghost=null
        }
      }
    }else if(k==='Aim'){api.active=false;api.ghost=null}
    else if(k==='KeyR')api.q=(api.q+1)%4
    else if(k==='KeyY')api.tier=api.tier%3+1
    else if(k==='BracketLeft'||k==='BracketRight')api.offset=max(-8,min(8,api.offset+(k==='BracketLeft'?-1:1)))
    else if(['KeyU','KeyJ','KeyX'].includes(k)){
      const b=focus()
      if(!b)s.tell('Aim at a structure')
      else if(k==='KeyX'){
        if(api.confirm===b&&s.time<api.by){request('demolish',b.id);api.confirm=null}
        else{api.confirm=b;api.by=s.time+2.5;s.tell('Repeat to remove '+b.name,2.5)}
      }else if(b.built){
        if(k==='KeyU'){
          if(b.tier===3)s.tell('Already corrugated steel')
          else pay(b,'upgrade',cost(b.kind,b.tier+1))
        }else if(b.hp===b.maxHp&&!b.notches&&!(b.kind==='door'&&b.door.integrity<60+70*b.door.boards))s.tell('No repairs needed')
        else pay(b,'repair',{[b.tier===3?'metal':'wood']:1})
      }
    }else return false
    return true
  }
  function use(){
    const p=focus()
    if(!p)return false
    if(!p.built){
      api.feeding=p;repeat=s.time+.38;feed(p)
      return true
    }
    const rail=p.kind==='ladder'?p:((s.keys.has('ShiftLeft')||s.keys.has('ShiftRight'))&&below(p))
    if(rail){
      if(s.logs)s.tell('Put the logs down first')
      else if(rail!==p||nearLadder(s,p))mount(s,rail)
      else s.tell('Stand closer to the rungs',1)
    }else if(p.stash){s.openPack?.()}
    else if(p.kind==='barrel'){
      if(p.water<.25)s.tell('Waiting for rain')
      else if(s.hydration>=99.5)s.tell('Already hydrated')
      else request('drink',p.id)
    }else if(toggleable(p)){
      if(p.kind==='door'&&p.door.broken)s.tell('Repair the latch in Build mode')
      else request('toggle',p.id,{open:p.open})
    }else if(isStation(p)){
      const job=chore(p)
      if(!job.run)s.tell(job.text,1.8)
      else job.run()
    }else return false
    return true
  }

  // ---- Stations ----
  const near=(p,x,y,z,r)=>hypot(p.x-x,p.z-z)<=r&&y-p.y>-.9&&y-p.y<2.5
  // Feet or eye level both work for `y`. Leave everything out to ask about
  // the local player.
  const any=(test,r)=>(x=s.x,y=s.y-1.68,z=s.z)=>{
    for(const p of stations)if(test(p)&&near(p,x,y,z,r))return true
    return false
  }
  const burning=p=>p.kind==='fire'||p.kind==='campfire'&&p.lit
  const beside=any(burning,4.5)
  function nearFire(...at){return beside(...at)}
  const atBench=any(p=>p.kind==='workbench',4.5)
  function nearWorkbench(...at){return atBench(...at)}
  const underTarp=any(p=>p.kind==='leanto',2.5)
  function nearShelter(...at){return underTarp(...at)}
  // Is there anything between this piece and the rain?
  function covered(p){
    if(inside?.(p.x,p.y+1,p.z))return true
    return !!s.space.nearDecks?.(p.x,p.z)?.some(o=>o.y>p.y+.9&&abs(o.x-p.x)<o.halfX&&abs(o.z-p.z)<o.halfZ)
  }
  const wired=p=>{
    for(const g of stations)if(g.running&&hypot(g.x-p.x,g.z-p.z)<=floodRange)return true
    return false
  }
  // The pieces themselves, in lists that are reused from one call to the next.
  function activeEmitters(){
    const {generators,fires,floodlights}=emitters
    generators.length=fires.length=floodlights.length=0
    for(const p of stations){
      if(p.running)generators.push(p)
      else if(burning(p))fires.push(p)
      else if(p.powered)floodlights.push(p)
    }
    return emitters
  }
  function power(){
    for(const p of stations)if(p.kind==='floodlight'){
      const on=wired(p)||p.on&&p.charge>0
      if(p.powered!==on){p.powered=on;mark(p,false)}
    }
  }
  // Squadmates hear and see their own copy when the row arrives.
  function clatter(p){
    if(hypot(p.x-s.x,p.z-s.z)>160)return
    s.emit('tinAlarm',p);s.tell('Perimeter alarm tripped!',3)
  }
  function listen(){
    const actors=s.infected?.actors
    if(!actors?.length)return
    for(const p of stations){
      if(p.kind!=='alarm'||p.tripped)continue
      if(!actors.some(a=>a.alive&&abs(a.y-p.y)<1.7&&hypot(a.x-p.x,a.z-p.z)<alarmRange))continue
      p.tripped=true;mark(p,false);clatter(p)
      s.noise('tinAlarm',p.x,p.z,{key:p.id,by:null})
    }
  }
  const close=(p,r=14)=>hypot(p.x-s.x,p.z-s.z)<r
  // Squadmates only need a new row about every twentieth of the way.
  const passed=(a,b,part)=>floor(a/part)!==floor(b/part)
  function advance(p,dt,wet){
    let news=false
    for(const a of p.drying){
      if(a.ruined||a.t>=1)continue
      if(wet){a.ruined=news=true;continue}
      const was=a.t
      a.t+=dt/racks[p.kind].time
      if(a.t>1-1e-9)a.t=1
      if(passed(was,a.t,.05))news=true
    }
    return news
  }
  function tend(dt){
    const rain=s.weather?.rain??0
    for(const p of stations){
      let news=false
      switch(p.kind){
        case 'dryingRack':{
          if(!p.drying.length)break
          const wet=rain>.25&&!covered(p),lost=wet&&p.drying.some(a=>!a.ruined&&a.t<1)
          news=advance(p,dt,wet)
          if(lost&&close(p))s.tell('Rain spoiled the meat on the rack. It needs a roof.',3)
          break
        }
        case 'smoker':{
          const was=p.smoking,fuel=p.fuel
          p.smoking=p.lit=p.fuel>0&&p.drying.some(a=>a.t<1)
          if(p.smoking){
            news=advance(p,min(dt,p.fuel),false)
            p.fuel=max(0,p.fuel-dt)
            p.smoking=p.lit=p.fuel>0&&p.drying.some(a=>a.t<1)
          }
          news||=was!==p.smoking||passed(fuel,p.fuel,30)
          break
        }
        case 'cistern':{
          if(p.water>=cisternLitres||covered(p))break
          // Mist and dew fill it too, only very slowly.
          const was=p.water
          p.water=min(cisternLitres,p.water+dt*(.0015+.06*rain))
          news=passed(was,p.water,.1)||p.water===cisternLitres
          break
        }
        case 'garden':{
          if(!p.planted||p.growth>=1)break
          const was=p.growth
          p.growth=min(1,p.growth+dt/growTime*(1+1.5*(covered(p)?0:rain)))
          news=passed(was,p.growth,.05)
          break
        }
        case 'generator':{
          if(!p.running)break
          const was=p.fuel
          p.fuel=max(0,p.fuel-dt/240)
          if(!p.fuel){
            p.running=false;news=true;s.ecology?.silence?.(p.id)
            if(close(p,40))s.tell('The generator ran dry',2.6)
          }else{
            news=passed(was,p.fuel,.25)
            s.noise('generator',p.x,p.z,
              {key:p.id,by:null,duration:max(2,dt+1),scale:inside?.(p.x,p.y+1,p.z)?.6:1})
          }
          break
        }
        case 'floodlight':{
          if(!p.on||wired(p))break
          const was=p.charge
          p.charge=max(0,p.charge-dt/batteryTime)
          if(!p.charge)p.on=false
          news=!p.on||passed(was,p.charge,.05)
          break
        }
        case 'campfire':{
          if(!p.lit)break
          const was=p.fuel
          p.fuel=max(0,p.fuel-dt*(rain&&!covered(p)?1+2*rain:1))
          if(!p.fuel)p.lit=false
          news=!p.lit||passed(was,p.fuel,60)
        }
      }
      if(news)mark(p,false)
    }
    power()
  }

  // What E does at a station right now. The prompt and the key both read it,
  // so they can never disagree. Without `run` there is only something to say.
  const percent=n=>floor(n*100+1e-6)+'%',minutes=t=>max(1,round(t/60))+' min'
  const carried=ids=>ids.find(id=>s.bag.count(id)>0)
  const name=id=>goods[id].name.toLowerCase()
  function spend(p,arg){
    for(const [id,n] of Object.entries(arg.paid??{}))if(s.bag.count(id)<n)return false
    for(const [id,n] of Object.entries(arg.paid??{}))s.bag.remove(id,n)
    return request('station',p.id,arg)
  }
  function guide(tab){
    s.press('KeyK')
    if(!tab||!s.crafting?.open)return
    s.crafting.browse(tab)
    if(!s.crafting.slots[0].recipe)s.crafting.centre()
  }
  function chore(p,shift=s.keys.has('ShiftLeft')||s.keys.has('ShiftRight')){
    const does=(text,arg)=>({text,run:()=>spend(p,arg)}),say=text=>({text})
    switch(p.kind){
      case 'dryingRack':case 'smoker':{
        const {strips,time}=racks[p.kind],smoking=p.kind==='smoker'
        const done=p.drying.filter(ready).length,bad=p.drying.some(a=>a.ruined)
        if(done||bad)return does(done?'Take '+done+(done===1?' strip':' strips'):'Clear spoiled meat',{do:'take'})
        const id=carried(raw),open=p.drying.length<strips
        const fuel=smoking&&p.fuel<time&&carried(['charcoal','wood','log'])
        if(id&&open&&(!smoking||fuel||p.fuel>=time)){
          const paid={[id]:1}
          if(fuel)paid[fuel]=1
          return does((smoking?'Smoke ':'Hang ')+name(id)+(fuel?' with '+name(fuel):'')+'  ·  '+p.drying.length+' / '+strips+
            (smoking||covered(p)?'':'  ·  No roof over it'),{do:'hang',paid})
        }
        if(p.drying.length){
          const part=percent(min(...p.drying.map(a=>a.t)))
          if(!smoking)return say('Drying  ·  '+part+(covered(p)?'':'  ·  Rain will spoil it'))
          if(p.fuel>0)return say('Smoking  ·  '+part)
          return fuel?does('Add '+name(fuel)+'  ·  '+part,{do:'stoke',paid:{[fuel]:1}}):say('Gone cold  ·  Needs charcoal or a plank')
        }
        return say(id?'Needs charcoal or a plank':'Bring raw meat or fish')
      }
      case 'workbench':
        // Whoever keeps track of worn tools answers true once it has mended one.
        return {text:'Use workbench',run(){if(!s.repairTools?.(p))guide('tools')}}
      case 'cistern':{
        const litres=floor(p.water*10)/10+' / '+cisternLitres+' L',bottles=min(s.bag.count('bottle'),floor(p.water))
        const flask=s.bag.count('canteen')&&s.survival?.canteen<4?min(4-s.survival.canteen,floor(p.water*2)):0
        const drink=p.water>=.5&&s.hydration<99.5
        if((flask||bottles)&&(shift||!drink||s.hydration>75))
          return flask?does('Fill canteen  ·  '+litres,{do:'draw',canteen:flask}):
            does('Fill '+(bottles===1?'bottle':bottles+' bottles')+'  ·  '+litres,{do:'draw',paid:{bottle:bottles}})
        if(drink)return {text:'Drink  ·  '+litres,run:()=>request('drink',p.id)}
        return say(p.water<.5?'Waiting for rain  ·  '+litres:'Already hydrated  ·  '+litres)
      }
      case 'garden':{
        if(p.planted)return p.growth>=1?does('Harvest',{do:'reap'}):say('Growing  ·  '+percent(p.growth))
        if(!s.bag.count('seeds'))return say('Needs seeds')
        const spade=s.bag.count('shovel')>0
        return {text:'Plant seeds'+(spade?'':' by hand'),run(){
          if(api.job)return
          api.job={p,time:spade?1.4:4.5,progress:0,text:'Turning the soil',run:()=>spend(p,{do:'plant',paid:{seeds:1}})}
          s.emit('dig',p)
        }}
      }
      case 'generator':{
        const room=generatorLitres-p.fuel,held=fuelOnHand(),left=p.fuel.toFixed(1)+' L'
        if(held>.05&&(shift?room>.05:!p.running&&room>=1))return {text:'Refuel  ·  '+left,run(){
          const litres=takeFuel(room)
          return litres>0&&request('station',p.id,{do:'refuel',litres})
        }}
        if(p.running)return does('Stop generator  ·  '+left,{do:'switch',on:false})
        return p.fuel>0?does('Start generator  ·  '+left,{do:'switch',on:true}):say('Tank empty  ·  Needs a fuel can')
      }
      case 'floodlight':
        if(wired(p))return say('Powered by the generator')
        if(p.on)return does('Switch off  ·  Battery '+percent(p.charge),{do:'lamp',on:false})
        if(p.charge>0)return does('Switch on  ·  Battery '+percent(p.charge),{do:'lamp',on:true})
        return s.bag.count('battery')?does('Fit a battery',{do:'cell',paid:{battery:1}}):
          say('Needs a battery, or a generator within '+floodRange+' m')
      case 'alarm':return p.tripped?does('Reset the wire',{do:'rearm'}):say('Alarm set')
      case 'campfire':{
        const id=carried(['stick','wood','charcoal','resin','log'])
        if(!p.lit){
          if(s.weather?.rain>.6&&!covered(p))return say('Too wet to light')
          return p.fuel>0?does('Light campfire',{do:'light'}):id?does('Light with '+name(id),{do:'light',paid:{[id]:1}}):
            say('Needs sticks or a plank')
        }
        if(id&&p.fuel<fireLimit-burn[id]&&!(shift&&p.fuel>30))
          return does('Add '+name(id)+'  ·  '+minutes(p.fuel)+' left',{do:'light',paid:{[id]:1}})
        return {text:'Cook  ·  '+minutes(p.fuel)+' left',run:()=>guide('food')}
      }
    }
    return {text:'Rest',run(){
      if(s.restAt)s.restAt(p)
      else s.tell('A dry place to rest')
    }}
  }
  // The host's side of the same list. It trusts nothing the player saw.
  function operate(p,{do:task,paid={},...arg}){
    const given=ids=>ids.find(id=>paid[id]===1)
    switch(task){
      case 'hang':{
        const rack=racks[p.kind],id=given(raw),fuel=given(['charcoal','wood','log'])
        if(!rack||!id||p.drying.length>=rack.strips)return false
        if(p.kind==='smoker'){
          if(!fuel&&!(p.fuel>0))return false
          if(fuel)p.fuel+=burn[fuel]
          p.smoking=p.lit=true
        }
        p.drying.push({id,t:0,ruined:false})
        mark(p,false)
        return {sound:fuel?'fireIgnite':'clothRip'}
      }
      case 'stoke':{
        const fuel=given(['charcoal','wood','log'])
        if(p.kind!=='smoker'||!fuel)return false
        p.fuel+=burn[fuel];p.smoking=p.lit=p.drying.some(a=>a.t<1)
        mark(p,false)
        return {sound:'fireIgnite'}
      }
      case 'take':{
        if(!p.drying?.some(a=>a.ruined||a.t>=1))return false
        const mats={}
        for(const a of p.drying)if(ready(a))sum(mats,{[racks[p.kind].make(a.id)]:1})
        p.drying=p.drying.filter(a=>!a.ruined&&a.t<1)
        mark(p,false)
        const list=Object.entries(mats).map(([id,n])=>goods[id].name+' × '+n).join('  ·  ')
        return {mats,tell:list||'Threw away the spoiled meat',sound:'pickup'}
      }
      case 'draw':{
        const bottles=paid.bottle??0,flask=arg.canteen??0,litres=bottles+flask/2
        if(p.kind!=='cistern'||!Number.isInteger(bottles)||!Number.isInteger(flask)||bottles<0||flask<0||flask>4||
          !litres||litres>p.water+1e-6)return false
        p.water=tank(p.water-litres);mark(p,false)
        return {mats:bottles?{cleanWater:bottles}:undefined,canteen:flask,sound:'waterPour',
          tell:flask?'Canteen filled':goods.cleanWater.name+' × '+bottles}
      }
      case 'plant':
        if(p.kind!=='garden'||p.planted||!given(['seeds']))return false
        p.planted=true;p.growth=0;mark(p,false)
        return {tell:'Seeds planted. Rain brings them on faster.'}
      case 'reap':
        if(p.kind!=='garden'||!p.planted||p.growth<1)return false
        p.planted=false;p.growth=0;mark(p,false)
        return {mats:{...crop},tell:Object.entries(crop).map(([id,n])=>goods[id].name+' × '+n).join('  ·  '),sound:'pickup'}
      case 'refuel':{
        const {litres}=arg
        if(p.kind!=='generator'||!(litres>0&&litres<=60))return false
        const n=min(litres,generatorLitres-p.fuel)
        p.fuel=tank(p.fuel+n);mark(p,false)
        return {litres:tank(litres-n),sound:'fuelSiphon',tell:'Generator  ·  '+p.fuel.toFixed(1)+' L'}
      }
      case 'switch':
        if(p.kind!=='generator'||p.running===!!arg.on||arg.on&&!(p.fuel>0))return false
        p.running=!!arg.on
        if(p.running)s.noise('generator',p.x,p.z,{key:p.id,by:null})
        else s.ecology?.silence?.(p.id)
        power();mark(p,false)
        return {tell:p.running?'Generator running. It can be heard.':'Generator stopped'}
      case 'lamp':case 'cell':
        if(p.kind!=='floodlight')return false
        if(task==='cell'){
          if(!given(['battery'])||p.charge>0)return false
          p.charge=1
        }else if(arg.on&&!(p.charge>0))return false
        p.on=task==='cell'||!!arg.on
        power();mark(p,false)
        return true
      case 'rearm':
        if(p.kind!=='alarm'||!p.tripped)return false
        p.tripped=false;mark(p,false)
        return {tell:'Alarm reset'}
      case 'light':{
        const id=given(Object.keys(burn)),fresh=!p.lit
        if(p.kind!=='campfire'||!id&&!(p.fuel>0&&fresh))return false
        p.fuel=min(fireLimit,p.fuel+(burn[id]??0));p.lit=true
        mark(p,false)
        return fresh?{sound:'fireIgnite',tell:'Fire lit'}:true
      }
      default:return false
    }
  }
  function prompt(p=focus()){
    if(p&&!p.built&&!api.active&&!s.mapOpen&&!(s.mapProgress>0)&&!s.packOpen){
      const wood=shoulderWood(p)
      if(!wood)return ''
      const left=missing(p)
      left.wood-=wood
      const rest=recipeText(left)
      return kbd('use')+'Place pine log (+'+wood+' wood)'+(rest?' &nbsp; · &nbsp; Still needed  '+rest:'')
    }
    if(!p?.built||!isStation(p)||api.active||s.mapOpen||s.mapProgress>0||s.packOpen)return ''
    if(api.job?.p===p)return api.job.text+'  ·  '+percent(api.job.progress)
    const {text,run}=chore(p)
    return (run?kbd('use'):'')+text+' &nbsp; · &nbsp; '+p.name
  }
  // Per-render work. Selection uses the same geometry as interaction.
  function tick(){
    shade?.update(slots)
    if(api.active&&!s.mapOpen&&!s.mapProgress&&!s.packOpen&&!s.vehicle&&s.phase==='ground'&&!s.down)preview()
    else api.ghost=null
    for(const p of doors)if(p.door.moving)p.door.update(s.time)
  }
  function step(dt){
    if((barrels.size||stations.size)&&(!s.team||s.team.host)){
      fillTime+=dt
      if(fillTime>=1){
        for(const p of barrels)if(p.water<1&&s.weather?.rain>0&&!covered(p)){
          p.water=min(1,p.water+s.weather.rain*fillTime/100)
          mark(p,false)
        }
        if(stations.size)tend(fillTime)
        fillTime=0
      }
      if(stations.size&&s.time>=listenAt){listenAt=s.time+.2;listen()}
    }
    if(s.phase!=='ground'||s.down||s.swimming||s.vehicle){
      api.active=false;api.feeding=api.job=null;return
    }
    const {job}=api
    if(job){
      if(!pieces.has(job.p.id)||hypot(job.p.x-s.x,job.p.z-s.z)>4.6||s.packOpen||s.mapOpen){
        api.job=null
      }else if((job.progress=min(1,job.progress+dt/job.time))>=1){api.job=null;job.run()}
    }
    if(api.feeding){
      if(!s.keys.has('KeyE')||api.feeding.built||s.packOpen||s.mapOpen){api.feeding=null;s.keys.delete('KeyE')}
      else if(s.time>=repeat){
        if(focus()!==api.feeding||!feed(api.feeding))api.feeding=null
        repeat=s.time+.38
      }
    }
    if(ladders.size&&!s.ladder&&!s.logs&&!api.active&&s.keys.has('KeyW')&&!s.packOpen&&!s.mapOpen&&s.time>checkAt&&s.time>(s.railAfter||0)){
      checkAt=s.time+.06
      for(const p of ladders)if(nearLadder(s,p)&&s.y-1.68<p.y+1.1&&hypot(s.x-p.x,s.z-p.z)<.77&&
        p.nz*Math.cos(s.yaw)+p.nx*Math.sin(s.yaw)>.72){mount(s,p);break}
    }
  }
  return api
}
