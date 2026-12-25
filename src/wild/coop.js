import {guns,returnTime} from './simulation.js'
import {backpacks,createStash,fuelHeld,goods} from './inventory.js'
import {baseAt,carried,fillValley,outfit,resumeLadder,valley} from './run-save.js'
import {createView} from './coop-views.js'
import {createStorageLocks,createWork} from './coop-work.js'
import {playerKind,shotKind,writePlayer,makePlayerScratch,writeShot,readShot} from './coop-wire.js'
import {createHunt,herdKind} from './animal-link.js'
import {packHit,reportKind,unpackShove} from './infected-link.js'
import {colours,maxPlayers} from './squad.js'

// Keeps up to four valleys in step. The host decides about the infected, the
// clock and who sits where. Everyone moves their own survivor, and whoever
// touches a door, a box or a shelf tells the others what it looks like now.
const {hypot,sqrt,sin,cos,min,max,abs,round,PI}=Math
const stateRate=1/30,infectedRate=1/12,syncRate=.1,INFECTED_TICK=1/60
const num=(x,lo,hi,other=0)=>Number.isFinite(x)?min(hi,max(lo,x)):other
const whole=(x,lo,hi,other=0)=>round(num(x,lo,hi,other))
const standing=p=>p.phase!=='lost'&&!p.down
// What happens to the valley is news for the whole squad. What one player
// does with their hands is only heard by the others.
const valleyNews=new Set(['migration','projectRestored','millStart','millStop','flotsam','supplyDrop'])
const overheard=new Set(['carHorn','cutLock','dig','bowRelease','chainsawRev','wrenchRepair','fuelSiphon','fireIgnite',
  'meleeParry','meleeBlock','meleeShove','logSnap','wallChop'])
function cellsSig(cells){
  if(!cells)return ''
  let out=''
  for(let i=0;i<cells.length;i++){
    const c=cells[i]
    out+=c?c.id+':'+(c.count??1)+(c.litres===undefined?'':'/'+c.litres)+';':';'
  }
  return out
}
// How much is in a cell, in one number that also tells a full can from a
// part-used one.
const amount=c=>c?c.litres===undefined?c.count:c.count+(c.litres+1)/4096:-1
const doorKey=d=>(d.open?1:0)|((d.boards||0)<<1)|(round((d.integrity??60)*16)<<3)

// Things described by another computer, reduced to what can exist here.
export function cleanItem(item){
  const id=item?.id
  if(typeof id!=='string')return null
  if(Object.hasOwn(guns,id))return id==='knife'?null:{id,count:whole(item.count,0,guns[id].cap)}
  if(Object.hasOwn(goods,id)){
    const count=whole(item.count,1,9999,1)
    return Object.hasOwn(fuelHeld,id)&&Number.isFinite(item.litres)?{id,count,litres:num(item.litres,0,fuelHeld[id]*count)}:{id,count}
  }
  if(Object.hasOwn(backpacks,id))
    return {id,cells:(Array.isArray(item.cells)?item.cells:[]).slice(0,60).map(cleanItem).filter(c=>c&&goods[c.id])}
  return null
}
function cleanStash(data){
  return {slots:[0,1,2].map(i=>{const gun=cleanItem(data?.slots?.[i]);return gun&&guns[gun.id]?gun:null}),
    cells:(Array.isArray(data?.cells)?data.cells:[]).slice(0,400).map(c=>{const x=cleanItem(c);return x&&goods[x.id]?x:null})}
}
function readSnares(list){
  const snares=[]
  for(const n of Array.isArray(list)?list:[]){
    if(!Number.isSafeInteger(n?.id)||n.id<1||![n.x,n.y,n.z,n.readyAt].every(Number.isFinite))continue
    snares.push({id:n.id,x:n.x,y:n.y,z:n.z,readyAt:n.readyAt,caught:!!n.caught})
  }
  return snares
}

// What a guest needs to know to stand in the same valley as the host.
export function startData(s,player,kit){
  const running=!!player?.late||s.time>2
  return {weather:s.weatherSeed,loot:s.supplies.seed,time:s.time,survived:s.survived,
    mode:s.worldMode,squad:s.worldContent?.containers.squadSize,snares:readSnares(s.snares),
    valley:running?valley(s):null,crews:running?s.fleet.cars.map(c=>c.crew):null,
    lights:running?s.fleet.cars.map(c=>+!!c.lights):null,kit:kit??null}
}

export function createTeam({world,session,sound=()=>{},over=()=>{},resume}){
  const s=world.state,me=session.me,host=session.role==='host'
  const views=[],crew=[null,null,null,null],prey=[],eyes=[],kits=new Map(),tally=new Map(),later=[],offs=[]
  const playerScratch=makePlayerScratch(),rayDir={x:0,y:0,z:0}
  // Resume above every saved noose, even if all are lifted before the next placement.
  let lastSnare=s.snares.reduce((top,n)=>max(top,n.id),0)
  let now=0,frameAt=0,sentAt=-1,reportAt=0,syncAt=0,clockAt=0,checkAt=0,kitAt=0,drift=0,running=false,ended=false,emptyFor=0,watch=0
  let timersReady=false,hasFlush=false,lastFlush=-1,infectedBank=0,kitCode=''
  let craft={hover:true,x:0,z:174,left:0}
  crew[me]=s
  if(resume&&s.vehicle)s.vehicle.crew[0]=me
  const hunt=createHunt(s,session,crew)
  const work=createWork(s,session,sound,hit=>world.mark?.(hit),()=>publish())
  // New lobbies assign seats in join order. Match returning operators by
  // call sign and appearance, and never distribute the same kit twice.
  const savedMembers=new Map(resume?.members??[])
  const operator=p=>p.name+' / '+p.look
  if(resume){running=true;s.toldBriefing=true}
  // Car trunks and log trailers have numbers from 1000 up.
  const boxAt=id=>Number.isInteger(id)&&id>=1000?s.fleet.box?.(id)??s.fleet.cars[id-1000]?.cargo:baseAt(s,id)
  const locks=createStorageLocks(s,session,crew,boxAt,commitBox)

  // Kits carry the inventory. Use the latest pose for movement between
  // inventory changes. Seats are reassigned when a new lobby opens.
  function checkpointKit(data,pose){
    if(!pose||pose.down||pose.health<=0)return data
    const car=pose.phase==='drive'&&s.fleet.cars[pose.car]
    if(car)return {...data,ladder:undefined,player:{...data.player,...s.fleet.exitPoint(car,pose.seat,true),
      vy:0,crouch:0,grounded:true,swimming:false}}
    if(pose.phase!=='ground'||!!data.ladder!==pose.climbing)return data
    const {x,y,z,yaw,pitch,crouch,grounded,swimming,vy,health,kills}=pose
    return {...data,player:{...data.player,x,y,z,yaw,pitch,crouch,grounded,swimming,vy,health,kills}}
  }

  // ---- Who is here ----
  function admit(player){
    if(player.id===me||views.some(v=>v.id===player.id))return
    const v=createView(player)
    v.colour=colours[player.id];v.heard=now;v.was={down:false,phase:'cabin',reload:-1}
    views.push(v);views.sort((a,b)=>a.id-b.id)
    crew[v.id]=v
  }
  function dismiss(id){
    const i=views.findIndex(v=>v.id===id)
    if(i<0)return
    const kit=kits.get(id)
    if(kit)kit.data=checkpointKit(kit.data,views[i].latest)
    views.splice(i,1);crew[id]=null
    locks.leave(id);hunt?.leave(id)
    if(host)for(const car of s.fleet.cars)if(car.crew.includes(id))release(car,id)
  }
  function roll(){
    for(const p of session.players){
      admit(p)
      const v=crew[p.id]
      if(v&&v!==s)Object.assign(v,{name:p.name,look:p.look,away:!!p.away,ping:p.ping})
    }
  }
  // Those who can be hunted, and those who might notice something odd.
  function muster(){
    prey.length=eyes.length=0
    for(const p of crew){
      if(!p||p!==s&&!p.latest)continue
      if(p.phase!=='cabin'&&p.phase!=='lost')eyes.push(p)
      if((p.phase==='ground'||p.phase==='drive')&&!p.down&&!p.away&&p.health>0)prey.push(p)
    }
  }

  // ---- Things that lie around ----
  // What the others already know. A difference is sent once and then known.
  const known={cars:[],tows:[],lights:[],horns:[],fires:new Map(),flares:new Set(),eco:'',ecoAt:0,doors:[],itemRef:[],itemId:[],itemCount:[],itemCells:[],drops:new Map(),base:null,stashes:new Map()}
  const touched=new Map(),wanted=new Map(),present=new Set()
  function recordItem(i,item){
    known.itemRef[i]=item??null
    known.itemId[i]=item?item.id:''
    known.itemCount[i]=item?(item.count??1):-1
    known.itemCells[i]=item?.cells?cellsSig(item.cells):''
  }
  function itemChanged(i,item){
    if(!item)return known.itemCount[i]!==-1
    const c=item.count??1
    if(item===known.itemRef[i]&&item.id===known.itemId[i]&&c===known.itemCount[i]&&!item.cells&&!known.itemCells[i])return false
    const cs=item.cells?cellsSig(item.cells):''
    if(item.id===known.itemId[i]&&c===known.itemCount[i]&&cs===known.itemCells[i]){
      known.itemRef[i]=item
      return false
    }
    known.itemRef[i]=item;known.itemId[i]=item.id;known.itemCount[i]=c;known.itemCells[i]=cs
    return true
  }
  function recordDrop(key,item){
    const c=item?(item.count??1):-1,cs=item?.cells?cellsSig(item.cells):''
    const e=known.drops.get(key)
    if(e){e.ref=item??null;e.id=item?item.id:'';e.count=c;e.cells=cs}
    else known.drops.set(key,{ref:item??null,id:item?item.id:'',count:c,cells:cs})
  }
  function dropChanged(key,item){
    const e=known.drops.get(key)
    const c=item?(item.count??1):-1
    if(e&&item&&item===e.ref&&item.id===e.id&&c===e.count&&!item.cells&&!e.cells)return false
    const cs=item?.cells?cellsSig(item.cells):''
    if(e&&(item?item.id:'')===e.id&&c===e.count&&cs===e.cells){
      e.ref=item??null
      return false
    }
    if(e){e.ref=item??null;e.id=item?item.id:'';e.count=c;e.cells=cs}
    else known.drops.set(key,{ref:item??null,id:item?item.id:'',count:c,cells:cs})
    return true
  }
  function recordStash(b){
    const st=b.stash
    if(!st){known.stashes.delete(b.id);return}
    if(!st.store){known.stashes.set(b.id,JSON.stringify(st));return}
    const slots=st.slots,cells=st.store.cells
    let snap=known.stashes.get(b.id)
    if(!snap||typeof snap==='string')snap={len:0,slots:new Array(6),cells:[]}
    snap.len=cells.length
    for(let i=0;i<3;i++){const g=slots[i];snap.slots[i*2]=g?g.id:null;snap.slots[i*2+1]=g?g.count:-1}
    snap.cells.length=cells.length*2
    for(let i=0;i<cells.length;i++){const c=cells[i];snap.cells[i*2]=c?c.id:null;snap.cells[i*2+1]=amount(c)}
    known.stashes.set(b.id,snap)
  }
  function stashChanged(b){
    const st=b.stash,snap=known.stashes.get(b.id)
    if(!st.store){
      const mark=JSON.stringify(st)
      if(snap===mark)return false
      known.stashes.set(b.id,mark);return true
    }
    const slots=st.slots,cells=st.store.cells
    // Construction creates the same empty chest everywhere. Echoing a newly
    // received empty chest could overwrite its first deposit in flight.
    if(!snap&&locks.shared(b.id)&&!slots.some(Boolean)&&!cells.some(Boolean)){
      recordStash(b)
      return false
    }
    if(snap&&typeof snap!=='string'&&snap.len===cells.length){
      const ss=snap.slots,sc=snap.cells
      let same=true
      for(let i=0;i<3;i++){
        const g=slots[i]
        if((g?g.id:null)!==ss[i*2]||(g?g.count:-1)!==ss[i*2+1]){same=false;break}
      }
      if(same){
        for(let i=0;i<cells.length;i++){
          const c=cells[i]
          if((c?c.id:null)!==sc[i*2]||amount(c)!==sc[i*2+1]){same=false;break}
        }
      }
      if(same)return false
    }
    recordStash(b)
    return true
  }
  // A deposit can happen without opening a menu, e.g. putting a shoulder
  // log directly in a pickup. Track every live store, not just s.home().
  function* storage(){
    for(const b of s.shelters.buildings)if(b.stash)yield b
    for(const c of s.fleet.cars)if(c.cargo?.stash)yield c.cargo
    for(const t of s.fleet.trailers??[])if(t.cargo?.stash)yield t.cargo
    if(s.build)yield* s.build.storage()
  }
  function commitBox(b){
    if(b?.stash&&stashChanged(b))session.send('world',{stash:[[b.id,b.stash]]})
  }
  function learn(){
    const doors=s.doors
    known.doors.length=doors.length
    for(let i=0;i<doors.length;i++)known.doors[i]=doorKey(doors[i])
    const items=s.supplies.items
    known.itemRef.length=known.itemId.length=known.itemCount.length=known.itemCells.length=items.length
    for(let i=0;i<items.length;i++)recordItem(i,items[i].item)
    known.drops.clear()
    const dropped=s.supplies.dropped
    for(let i=0;i<dropped.length;i++)recordDrop(dropped[i].key,dropped[i].item)
    known.base=s.base?.id??null
    known.stashes.clear()
    for(const b of storage())recordStash(b)
    for(const car of s.fleet.cars){recordCar(car);known.tows[car.index]=towed(car)}
    if(host){s.worldContent?.delta();known.flares.clear();known.fires.clear();for(const [id,fire] of s.stoves)known.fires.set(id,burnt(fire))}
  }
  function doorState(i){
    const d=s.doors[i]
    return {i,open:!!d.open,side:d.side??1,boards:d.boards||0,hp:d.integrity??60,broken:!!d.broken,hit:s.time-(d.lastHit??-9)<.6}
  }
  function changes(){
    let out=null
    const doors=s.doors,kd=known.doors,hasWanted=wanted.size>0
    for(let i=0;i<doors.length;i++){
      if(hasWanted&&wanted.has(i))continue
      const k=doorKey(doors[i])
      if(kd[i]!==k){
        kd[i]=k
        out??={}
        ;(out.doors??=[]).push(doorState(i))
        if(host)touched.set('d'+i,{from:me,at:now})
      }
    }
    const items=s.supplies.items
    for(let i=0;i<items.length;i++){
      const p=items[i]
      if(itemChanged(i,p.item)){
        if(!p.item)recordItem(i,null)
        out??={}
        ;(out.items??=[]).push([i,p.item,p.restock||0])
        if(host)touched.set('i'+i,{from:me,at:now})
      }
    }
    const dropped=s.supplies.dropped
    if(dropped.length||known.drops.size){
      present.clear()
      for(let i=0;i<dropped.length;i++){
        const p=dropped[i]
        present.add(p.key)
        if(dropChanged(p.key,p.item)){
          out??={}
          ;(out.drops??=[]).push([p.key,p.x,p.y,p.z,p.angle,p.item])
          if(host)touched.set('p'+p.key,{from:me,at:now})
        }
      }
      if(known.drops.size!==present.size){
        for(const key of known.drops.keys()){
          if(!present.has(key)){
            known.drops.delete(key)
            out??={}
            ;(out.gone??=[]).push(key)
            if(host)touched.set('p'+key,{from:me,at:now})
          }
        }
      }
    }
    const base=s.base?.id??null
    if(base!==known.base){
      known.base=base
      out??={}
      ;(out.base??=[]).push(base)
      if(host)touched.set('base',{from:me,at:now})
    }
    for(const b of storage()){
      if(!b.stash)continue
      if(locks.shared(b.id)){
        const owner=locks.owner(b.id)
        if(owner!=null&&owner!==me)continue
      }else if(using(b))continue
      if(!stashChanged(b))continue
      out??={}
      ;(out.stash??=[]).push([b.id,b.stash])
      if(host)touched.set('s'+b.id,{from:me,at:now})
    }
    // Demolished locker addresses may be reused in a later build.
    for(const id of known.stashes.keys())if(typeof id==='string'&&!boxAt(id))known.stashes.delete(id)
    return out
  }
  function swing(i,c){
    // A stand-in on the right side makes the leaf open the same way here.
    const d=s.doors[i]
    if(!!d.open===c.open){wanted.delete(i);return true}
    if(!d.toggle({x:d.x+c.side*(d.nx??0)*9,y:-99,z:d.z+c.side*(d.nz??1)*9})){wanted.set(i,c);return false}
    wanted.delete(i)
    s.shadowAt=s.time+.44
    if(!c.hit)hear('door',d,d)
    return true
  }
  function accept(data,from){
    const contested=[]
    const claim=mark=>{
      if(!host)return
      const last=touched.get(mark)
      if(last&&last.from!==from&&now-last.at<1.5)contested.push(mark)
      touched.set(mark,{from,at:now})
    }
    const list=x=>Array.isArray(x)?x:[]
    for(const raw of list(data?.doors)){
      const i=whole(raw?.i,0,s.doors.length-1,-1),d=s.doors[i]
      if(!d)continue
      const c={open:!!raw.open,side:raw.side<0?-1:1,boards:whole(raw.boards,0,3),hp:num(raw.hp,0,270,60),broken:!!raw.broken,hit:!!raw.hit}
      claim('d'+i)
      if(c.boards!==(d.boards||0)){
        hear(c.boards>(d.boards||0)||!c.hit?'build':'break',d,d)
        d.boards=c.boards;d.barricade?.(c.boards);s.shadowAt=s.time+.04
      }else if(c.hit&&c.hp<(d.integrity??60))hear(c.broken?'break':'pound',d,d)
      if(c.broken&&!d.broken&&s.base?.doors?.includes(d))s.tell('Base breached',3)
      d.integrity=c.hp;d.broken=c.broken
      swing(i,c)
      known.doors[i]=(c.open?1:0)|(c.boards<<1)|(round(c.hp*16)<<3)
    }
    for(const raw of list(data?.items)){
      const i=whole(raw?.[0],0,s.supplies.items.length-1,-1),p=s.supplies.items[i]
      if(!p)continue
      claim('i'+i)
      s.supplies.put(p,cleanItem(raw[1]),num(raw[2],0,1e7))
      recordItem(i,p.item)
    }
    for(const raw of list(data?.drops)){
      const [key,x,y,z,angle]=Array.isArray(raw)?raw:[],item=cleanItem(raw?.[5])
      if(typeof key!=='string'||key.length>24||!item||s.supplies.dropped.length>900)continue
      claim('p'+key)
      const old=s.supplies.dropped.find(p=>p.key===key)
      if(old)s.supplies.put(old,item)
      else s.supplies.leave({x:num(x,-500,576),y:num(y,-50,300),z:num(z,-500,500)},item,num(angle,-99,99),s.time,key)
      recordDrop(key,item)
    }
    for(const key of list(data?.gone))if(typeof key==='string'){claim('p'+key);s.supplies.take(key);known.drops.delete(key)}
    if(Array.isArray(data?.base)){
      const id=data.base.at(-1),b=baseAt(s,id)
      claim('base')
      if(id===null)s.base=null
      if(b&&b!==s.base){
        s.base=b;b.stash??=createStash();s.confirmMove=null
        s.tell((crew[from]?.name??'Your squad')+' made '+b.name+' the base',4)
      }
      known.base=s.base?.id??null
    }
    for(const raw of list(data?.stash)){
      const b=boxAt(raw?.[0])
      if(!b)continue
      claim('s'+b.id)
      const capacity=Number.isInteger(b.id)&&b.id>=1000?b.stash.store.size:undefined
      b.stash=createStash(cleanStash(raw[1]),capacity)
      recordStash(b)
    }
    // Two people changed the same thing at once. Repeat how it ended up.
    for(const mark of contested){
      const kind=mark[0],id=mark.slice(1)
      if(mark==='base')known.base=NaN
      else if(kind==='d')known.doors[Number(id)]=-1
      else if(kind==='i')known.itemCount[Number(id)]=-2
      else if(kind==='s')known.stashes.delete(Number.isNaN(Number(id))?id:Number(id))
      else if(kind==='p'){const e=known.drops.get(id);if(e)e.count=-2}
    }
  }
  // ---- The valley itself ----
  // Containers, machines, stoves, flares and migrations have one owner, the
  // host. A lit stove is described by when it will go out, which only
  // changes when somebody feeds it.
  const burnt=fire=>({lit:!!fire.lit,end:fire.lit?s.time+fire.fuel:fire.fuel})
  function firesChanged(){
    let news=known.fires.size!==s.stoves.size
    for(const [id,fire] of s.stoves){
      const was=known.fires.get(id),is=burnt(fire)
      if(!was||was.lit!==is.lit||abs(was.end-is.end)>4)news=true
    }
    if(!news)return false
    known.fires.clear()
    for(const [id,fire] of s.stoves)known.fires.set(id,burnt(fire))
    return true
  }
  function migration(){
    const eco=s.ecology
    if(!eco?.save||eco.classic)return null
    const data=eco.save(),{pack}=data,mark=[pack?.phase,pack?.corridor,data.index,data.nextAt].join()
    if(mark===known.eco&&now-known.ecoAt<(pack?1:10))return null
    known.eco=mark;known.ecoAt=now
    // Guests have no use for what the infected are listening to.
    return {...data,noises:[]}
  }
  function publish(){
    if(!host)return
    motors()
    const out={},content=s.worldContent?.delta()
    if(content)out.content=content
    if(firesChanged())out.fires=[...s.stoves]
    const moving=migration()
    if(moving)out.eco=moving
    for(const f of s.activeFlares)if(!known.flares.has(f.id)){
      known.flares.add(f.id)
      ;(out.flares??=[]).push([f.id,f.x,f.y,f.z,f.vx,f.vy,f.vz,f.left])
    }
    if(Object.keys(out).length)session.send('valley',out)
  }
  // More hands need more supplies. The size of the squad only ever grows, and
  // everyone fills the unopened containers from the same seed.
  function company(n){
    const w=s.worldContent
    if(!host||!w||n<=w.containers.squadSize)return
    publish()
    w.setSquad(n);session.send('valley',{squad:w.containers.squadSize})
  }
  // Whoever drives uses up the fuel and reports it once a second. Anything
  // else is done standing beside a car, and settled at once.
  const carMark=car=>[car.fuel,car.battery,car.health,car.roofRack?1:0,car.lights?1:0].map(n=>round(n*1e3)).join()
  let carsAt=0
  function recordCar(car){known.cars[car.index]=carMark(car);known.lights[car.index]=!!car.lights}
  // [car, [fuel, battery, health, rack, odometer, trailer], [lights, horn]]
  function sendCar(car,to,row=s.fleet.carState?.(car),horn=false){
    if(row)session.send('motor',[car.index,row,[+!!car.lights,+horn]],to)
  }
  function reportCar(car,row,horn=false){
    if(!horn&&known.cars[car.index]===carMark(car))return
    recordCar(car)
    if(host)touched.set('m'+car.index,{from:me,at:now})
    sendCar(car,undefined,row,horn)
  }
  function motors(){
    const due=now-carsAt>=1
    if(due)carsAt=now
    for(const car of s.fleet.cars){
      // The switch and the horn are news at once, the gauges can wait.
      const i=car.index,mine=car.crew[0]===me,horn=mine&&car.horn>(known.horns[i]??0)
      known.horns[i]=car.horn
      if(mine?due||horn||!!car.lights!==known.lights[i]:host)reportCar(car,undefined,horn)
    }
    tows()
  }
  // ---- Trailers ----
  // Whoever pulls the pin sees it at once and tells the host. The host
  // answers with how things stand, which settles it when two people wanted
  // the same trailer.
  const towed=car=>car.trailer?.index??-1
  function sendTow(t,car,to){
    session.send('tow',{i:(t.car??car).index,t:t.index,on:!!t.car,at:[t.x,t.z,t.yaw]},to)
  }
  function tows(){
    for(const car of s.fleet.cars){
      const on=towed(car),was=known.tows[car.index]??-1
      if(on===was)continue
      known.tows[car.index]=on
      for(const i of [was,on])if(i>=0)sendTow(s.fleet.trailers[i],car)
    }
  }
  // Put a trailer behind that car, or by itself where somebody left it.
  function couple(t,car,at){
    const {fleet}=s,drop=c=>{
      const {speed}=c
      c.speed=0;fleet.hitchTrailer(c);c.speed=speed
    }
    if(t.car&&t.car!==car)drop(t.car)
    if(car?.trailer&&car.trailer!==t)drop(car)
    // On the road it follows its own car. Standing still, take their word.
    if(!(t.car&&t.car.active)&&Array.isArray(at)&&at.every(Number.isFinite)){
      const [x,z,yaw]=[num(at[0],-500,576),num(at[1],-500,500),at[2]]
      if(hypot(x-t.x,z-t.z)>.01||abs(yaw-t.yaw)>.005){
        const trailers=[]
        trailers[t.index]=[x,z,yaw,t.cargo.stash.store.save(),t.cargo.stash.slots]
        fleet.load({cars:[],trailers})
      }
    }
    if(car&&!t.car){
      const cars=[]
      cars[car.index]=[,,,,,t.index]
      fleet.load({cars})
    }
    for(const c of fleet.cars)known.tows[c.index]=towed(c)
  }
  // The host passes on what one guest did to the rest.
  function relay(kind,data,from){
    if(!host)return
    if(session.relaySend)session.relaySend(kind,data,from)
    else for(const v of views)if(v.id!==from)session.send(kind,data,v.id)
  }
  const handy=(from,car)=>{const v=crew[from];return !host||car.crew.includes(from)||!!v&&hypot(v.x-car.x,v.z-car.z)<9}

  function using(b){
    if(locks.shared(b.id))return locks.using(b)
    for(const v of views){
      const p=v.latest
      if(p?.storing&&p.room===b.id&&!v.away&&(v.id<me||!s.storing))return v
    }
    return null
  }

  // ---- Cars ----
  const nameSeat=(car,seat)=>seat?'Riding in '+car.name:'Driving '+car.name
  function tellCrew(car,park,rig=park){
    const data={i:car.index,crew:car.crew}
    if(park)data.park=[car.x,car.z,car.yaw]
    session.send('crew',data)
    if(rig&&car.trailer)sendTow(car.trailer,car)
  }
  function assign(id,i,wish){
    const car=s.fleet.cars[i]
    if(!car)return
    const old=car.crew.indexOf(id)
    const order=[0,1,2,3].map(n=>(n+(old>=0?old+1:wish??0))%4)
    const seat=order.find(n=>car.crew[n]===null)
    if(seat===undefined||old===0&&abs(car.speed)>1){
      if(old<0)refuse(id)
      return
    }
    for(const c of s.fleet.cars)if(c!==car&&c.crew.includes(id))release(c,id)
    if(old>=0)car.crew[old]=null
    car.crew[seat]=id
    tellCrew(car,old===0)
    settle(car,old===0)
  }
  const refuse=id=>{if(id===me)s.tell('No free seat');else session.send('full',{},id)}
  function release(car,id){
    const at=car.crew.indexOf(id)
    if(at<0)return
    car.crew[at]=null
    if(at===0&&id!==me){s.fleet.rest(car);car.lights=false}
    tellCrew(car,at===0)
  }
  // Act on the seating plan: get in, move over, or leave the car standing.
  function settle(car,parked){
    const mine=car.crew.indexOf(me)
    if(parked&&car.crew[0]!==me&&!(s.vehicle===car&&!s.seat))s.fleet.rest(car)
    if(mine>=0&&(s.vehicle!==car||s.seat!==mine)){
      const able=s.vehicle===car||s.phase==='ground'&&!s.down&&!s.swimming
      if(!able){leave(car,false);return}
      if(s.vehicle===car&&!s.seat)s.fleet.rest(car)
      s.fleet.board(s,car,mine)
      s.tell(nameSeat(car,mine),1.6)
    }else if(mine<0&&s.vehicle===car)s.fleet.exit(s,car,true)
  }
  function leave(car,driving){
    if(driving)reportCar(car)
    const at=car.crew.indexOf(me)
    if(at>=0)car.crew[at]=null
    if(host)tellCrew(car,driving)
    else{
      session.send('alight',{i:car.index,park:driving?[car.x,car.z,car.yaw]:null})
      if(driving&&car.trailer)sendTow(car.trailer,car)
    }
  }
  function parkAt(car,at){
    if(!Array.isArray(at)||!at.every(Number.isFinite))return false
    s.fleet.rest(car,num(at[0],-420,576),num(at[1],-420,420),at[2])
    return true
  }

  // ---- Sounds and marks made by the others ----
  const hear=(name,from,hit)=>sound(name,from,hit)
  function impact(shot){
    const v=crew[shot.id]
    if(!v||v===s||!v.latest)return
    if(shot.weapon==='knife'){hear('slash',{x:shot.origin.x,y:shot.origin.y,z:shot.origin.z,secondary:shot.heavy},null);return}
    hear('shot',{x:shot.origin.x,y:shot.origin.y,z:shot.origin.z,weapon:shot.weapon,yaw:v.yaw},null)
    if(host)s.wildlife?.noise(shot.origin.x,shot.origin.z)
    const {origin,axis}=shot,pellets=shot.weapon==='shotgun'?4:1
    for(let i=0;i<pellets;i++){
      const spread=i?.068:0
      const rx=axis.x+(spread?(Math.random()-.5)*spread:0)
      const ry=axis.y+(spread?(Math.random()-.5)*spread:0)
      const rz=axis.z+(spread?(Math.random()-.5)*spread:0)
      const inv=1/hypot(rx,ry,rz)
      rayDir.x=rx*inv;rayDir.y=ry*inv;rayDir.z=rz*inv
      const solid=s.ballistics?.(origin,rayDir)
      if(solid&&!s.infected.trace(origin,rayDir,solid.distance)&&!s.wildlife?.trace(origin,rayDir,solid.distance))world.mark?.(solid,shot.weapon)
    }
  }
  function notice(v){
    const {was}=v
    if(v.down&&!was.down)s.tell(v.name+' is down. Get to them in time',4)
    if(!v.down&&was.down&&v.phase==='ground')s.tell(v.name+' is back on their feet',3)
    if(v.phase==='lost'&&was.phase!=='lost')s.tell(v.name+' did not make it. Another helicopter is on its way',4)
    if(v.phase==='chute'&&was.phase==='fall')hear('chute',v)
    if(v.phase==='ground'&&was.phase==='chute')hear('ground',v)
    if(v.reload>=0&&was.reload<0)hear('reload',v)
    const rung=v.climbing?Math.floor((v.y-1.68-v.ladderBase)/.3):null
    if(v.climbing&&rung!==was.rung)hear('rung',v,{tier:v.steelRail?3:1})
    was.rung=rung
    if(s.wildlife?.observeCut(v))hear('dressGame',v)
    if(v.stepped&&v.grounded&&v.phase==='ground'&&!v.swimming&&!v.down)hear('step',v)
    was.down=v.down;was.phase=v.phase;was.reload=v.reload
  }

  // ---- Messages ----
  const finite=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)
  const rows=x=>Array.isArray(x)?x:[]
  const inbox={
    valley(data){
      if(host||!data)return
      if(data.squad)s.worldContent?.setSquad(whole(data.squad,1,maxPlayers,1))
      if(data.content){
        s.worldContent?.apply(data.content)
        if(s.openContainer)s.refreshContainer()
        s.shareNotes(rows(data.content.n))
      }
      if(Array.isArray(data.snares))s.snares=readSnares(data.snares)
      if(Array.isArray(data.fires)){
        s.stoves.clear()
        for(const [id,fire] of data.fires)s.stoves.set(id,{lit:!!fire?.lit,fuel:num(fire?.fuel,0,1e5)})
      }
      if(data.eco)s.ecology?.load(data.eco,s.survived)
      for(const f of rows(data.flares)){
        if(typeof f?.[0]!=='string'||!f.slice(1).every(Number.isFinite))continue
        const [id,x,y,z,vx,vy,vz,left]=f
        s.launch({id,x,y,z,vx,vy,vz,left:num(left,0,300)})
      }
    },
    news(data){
      if(host||!valleyNews.has(data?.name))return
      s.emit(data.name,data.hit??undefined)
    },
    overheard(data,from){
      const {name,x,y,z}=data??{},at={x,y,z}
      if(!overheard.has(name)||![x,y,z].every(Number.isFinite))return
      hear(name,at,at)
      relay('overheard',{name,x,y,z},from)
    },
    motor(data,from){
      const car=s.fleet.cars[data?.[0]]
      if(!car)return
      if(!handy(from,car)){sendCar(car,from);return}
      if(!s.fleet.setCarState?.(car,data[1]))return
      const [lights,horn]=rows(data[2])
      if(lights!==undefined)car.lights=!!lights
      if(horn)known.horns[car.index]=car.horn=1
      recordCar(car)
      if(!host)return
      // Two cans poured in at once. Everyone gets the level that stands.
      const mark='m'+car.index,last=touched.get(mark)
      touched.set(mark,{from,at:now})
      if(last&&last.from!==from&&now-last.at<1.5)sendCar(car,undefined,undefined,!!horn)
      else relay('motor',[car.index,s.fleet.carState(car),[+!!car.lights,+!!horn]],from)
    },
    tow(data,from){
      const car=s.fleet.cars[data?.i],t=s.fleet.trailers?.[data?.t],on=!!data?.on
      if(!car||!t)return
      // Say what was done here first, so that the host's answer covers it.
      tows()
      if(!host){couple(t,on?car:null,data.at);return}
      const free=(!t.car||t.car===car)&&(!on||car.kind==='pickup'&&(!car.trailer||car.trailer===t))
      if(free&&handy(from,car)){couple(t,on?car:null,data.at);sendTow(t,car)}
      else sendTow(t,car,from)
    },
    ...work.inbox,...locks.inbox,...hunt?.inbox,
    world(data,from){
      if(host&&Array.isArray(data?.stash))data.stash=data.stash.filter(row=>{
        const id=row?.[0],owner=locks.owner(id)
        return owner==null||owner===from
      })
      accept(data,from)
      if(host){
        if(session.relaySend)session.relaySend('world',data,from)
        else for(let i=0;i<views.length;i++)if(views[i].id!==from)session.send('world',data,views[i].id)
      }
    },
    // Only the host applies damage. Observers see the confirmed contact
    // even when the victim has moved since the shot was fired.
    hit(data,from){
      const a=s.infected.actors[data?.a],by=crew[from]
      if(!a||data.l!==a.life||!by||!finite(data.p)||!finite(data.d))return
      const normal={x:data.d[0],y:data.d[1],z:data.d[2]}
      const rest=finite(data.r)?{x:data.r[0],y:data.r[1],z:data.r[2]}:null
      const direction=finite(data.v)?{x:data.v[0],y:data.v[1],z:data.v[2]}:null
      const hit={object:a,x:data.p[0],y:data.p[1],z:data.p[2],normal,rest,direction,
        weapon:Object.hasOwn(guns,data.w)||data.w==='bow'?data.w:by.weapon}
      const amount=num(data.n,0,620)
      if(!host){
        if(from===0&&amount>0)s.infected.impact(hit,amount)
        return
      }
      if(!a.alive)return
      // A parry, a shove or a heavy blow, from somebody close enough for it.
      const at=by.latest??by
      if(hypot(a.x-at.x,a.z-at.z)<4.5)Object.assign(hit,unpackShove(data))
      const fatal=s.infected.damage(hit,amount,by)
      if(fatal&&Array.isArray(data.t)){a.throwX=num(data.t[0],-4,4);a.throwZ=num(data.t[1],-4,4)}
      if(fatal)s.recount()
    },
    bite(data){
      const actor=s.infected.actors[data?.a]
      if(host||!actor)return
      const hit={x:actor.x,y:actor.y+1.44*actor.scale,z:actor.z,actor,amount:num(data.n,0,60),target:crew[data.to]??null}
      // Only the heavy ones say so, and how far they throw whoever they hit.
      if(data.h)hit.heavy=true
      if(data.k)hit.knockback=num(+data.k,0,2)
      s.emit('zombieAttack',hit)
    },
    kills(data){if(!host)s.kills=whole(data?.n,0,1e6)},
    horde(data){
      if(host||!data)return
      const hit={wave:whole(data.wave,0,9999),count:whole(data.count,0,99),x:num(data.x,-500,576),y:num(data.y,-50,300),z:num(data.z,-500,500)}
      Object.assign(s.infected.horde,{wave:hit.wave,count:hit.count,active:true})
      later.push({at:now+.4,run:()=>s.emit('horde',hit)})
    },
    clock(data){
      if(host||!data)return
      const lag=min(.4,(session.players.find(p=>p.you)?.ping??60)/2000)
      const gap=num(data.t,0,1e7)+lag-s.time
      if(abs(gap)>1.2){s.time+=gap;drift=0}else drift=gap
      running=!!data.run
      s.survived=num(data.s,0,1e7)+(running?lag:0)
      const [wave,nextAt,count,active,pressure]=data.h??[]
      Object.assign(s.infected.horde,{wave:whole(wave,0,9999),nextAt:num(nextAt,0,1e7),count:whole(count,0,99),active:!!active,pressure:num(pressure,0,1)})
    },
    board(data,from){if(host)assign(from,whole(data?.i,0,s.fleet.cars.length-1,-1))},
    alight(data,from){
      const car=s.fleet.cars[data?.i]
      if(!host||!car)return
      const at=car.crew.indexOf(from)
      if(at<0)return
      car.crew[at]=null
      if(at===0&&!parkAt(car,data.park))s.fleet.rest(car)
      // Whoever was driving says for themselves how the trailer stands.
      tellCrew(car,at===0,false)
    },
    crew(data){
      const car=s.fleet.cars[data?.i]
      if(host||!car||!Array.isArray(data.crew))return
      car.crew=[0,1,2,3].map(i=>Number.isInteger(data.crew[i])&&data.crew[i]<maxPlayers?data.crew[i]:null)
      if(data.park&&!(s.vehicle===car&&!s.seat)&&car.active)parkAt(car,data.park)
      settle(car,false)
    },
    full(){s.tell('No free seat')},
    lift(data,from){
      const to=whole(data?.to,0,3,-1)
      if(to===me){
        if(!s.down)return
        s.revive();s.tell((crew[from]?.name??'A teammate')+' got you back up',3)
      }else if(host&&crew[to])session.send('lift',{to},to)
    },
    kit(data,from){
      const p=crew[from]
      if(!host||!data?.player||!p)return
      kits.set(from,{data,at:now,who:operator(p)})
      // The infected see a white headlamp from far off, and a red one hardly.
      const {wornHead,headlampMode}=data.survival??{}
      p.headlamp=wornHead==='headlamp'?headlampMode:undefined
    },
    over(data){if(!host)finish(data)}
  }
  offs.push(session.on('message',(kind,data,from)=>{
    if(!Object.hasOwn(inbox,kind))return
    try{inbox[kind](data,from)}catch(e){console.warn('Ignored a damaged '+kind+' message.',e)}
  }))
  offs.push(session.on('cast',(bytes,from)=>{
    const kind=bytes[0]
    if(kind===herdKind){if(!host&&from===0)hunt?.receive(bytes);return}
    if(kind===reportKind){if(!host&&from===0)s.infected.link.receive(bytes,crew);return}
    if(kind!==playerKind&&kind!==shotKind)return
    const id=bytes[1]
    if(host){
      if(id!==from)return
      if(session.relayCast)session.relayCast(bytes,from)
      else for(let i=0;i<views.length;i++)if(views[i].id!==from)session.cast(bytes,views[i].id)
    }
    const v=crew[id]
    if(!v||v===s)return
    if(kind===playerKind){if(v.receive(bytes,now=clockNow()))v.heard=now}
    else{
      const shot=readShot(bytes)
      if(shot&&later.length<200)later.push({at:v.when(shot.stamp),run:()=>impact(shot)})
    }
  }))
  offs.push(session.on('join',p=>{admit(p);company(session.players.length);known.flares.clear();s.tell(p.name+(p.returning?' is back':' joined the squad'),3)}))
  offs.push(session.on('leave',p=>{dismiss(p.id);s.tell(p.name+' left the squad',3)}))
  offs.push(session.on('change',roll))
  const clockNow=()=>performance.now()/1000

  function finish(data){
    if(ended)return
    ended=true
    over({survived:num(data?.survived,0,1e7,s.survived),wave:whole(data?.wave,0,9999),
      players:session.players.map(p=>({id:p.id,name:p.name,kills:p.id===me?s.kills:whole(data?.kills?.[p.id],0,1e6,crew[p.id]?.kills??0)}))})
  }

  function reportKit(){
    const {wornOuter,wornHead,headlampMode}=s.survival
    // The slots count as well. A full pack leaves a stripped gun's parts on
    // the floor, and then nothing in the bag has changed.
    const code=[s.logs||0,s.axe,s.slots,s.ladder?.id,wornOuter,wornHead,headlampMode,cellsSig(s.bag.cells)].join('/')
    if(code!==kitCode||now-kitAt>12){
      const kit=carried(s)
      delete kit.snares
      kitAt=now;kitCode=code;session.send('kit',kit)
    }
  }
  const team={
    me,host,views,crew,colours,hunt,
    build(op,id,arg){
      // The host has to know which axe is in hand before the first cut.
      if(!host&&op==='notch')reportKit()
      return work.build(op,id,arg)
    },
    harvest(op,id,value){
      // Update the host's ordered inventory channel before a first swing.
      if(!host&&(op==='chop'||op==='split'))reportKit()
      return work.harvest(op,id,value)
    },
    // Ask the host to do something to the valley. False when it cannot be sent.
    world(action,id,order){
      // The host's next checkpoint must see the snare or container deposit
      // gone from the returning operator's pockets.
      if(!host&&(action==='setSnare'||order?.give))reportKit()
      return work.world(action,id,order)
    },
    nextSnareId(){return ++lastSnare},
    shareSnares(){if(host)session.send('valley',{snares:s.snares})},
    // Somebody here has looked after a car, or stepped out of it. The row is
    // the fleet's own. Lights and horn are read off the car.
    carState(car,row){reportCar(car,row)},
    // Whether this player may work the coupling. What they do with it goes to
    // the host with the next update, and comes back as the host sees it.
    hitch(car,t=car?.trailer){
      if(!car||car.crew[0]!==null&&car.crew[0]!==me||abs(car.speed)>.3)return false
      return !t||(!t.car||t.car===car)&&(!car.trailer||car.trailer===t)
    },
    axeOf(id){
      const kit=kits.get(id)?.data,player=kit?.player
      if(player?.weapon!=='knife'||!player.axe||!Array.isArray(kit.bag))return null
      return kit.bag.some(c=>c?.id===player.axe&&c.count>0)?player.axe:null
    },
    get name(){return session.players.find(p=>p.you)?.name??''},
    prey:()=>prey,eyes:()=>eyes,using,
    get watching(){return crew[watch]&&crew[watch]!==s&&standing(crew[watch])?crew[watch]:views.find(standing)??views[0]??null},
    next(){
      for(let i=1;i<=maxPlayers;i++){
        const v=crew[(watch+i)%maxPlayers]
        if(v&&v!==s&&standing(v)){watch=v.id;return}
      }
    },
    // Runs with the simulation, whatever this player is doing meanwhile.
    tick(dt){
      if(drift){const step=max(-dt*.06,min(dt*.06,drift));s.time+=step;drift-=step}
      if(running)s.survived+=dt
      infectedBank+=dt
      if(infectedBank+1e-9>=INFECTED_TICK){
        const step=infectedBank
        infectedBank=0
        muster()
        if(host&&!running&&prey.length)running=true
        // The valley keeps running even when the host is down or on the next flight.
        if(host&&s.snares.length)s.checkSnares()
        s.infected.step(s,step)
        s.wildlife?.step(step,prey)
      }
    },
    // Once per frame, or a few times a second while the page is hidden.
    frame(){
      now=clockNow()
      s.id=me
      const dt=min(.1,max(0,now-frameAt))
      frameAt=now
      // Only the car under this driver runs down its own horn.
      for(const car of s.fleet.cars)if(car.horn>0&&(car!==s.vehicle||s.seat>0))car.horn=max(0,car.horn-dt/.8)
      for(let i=0;i<later.length;i++)if(later[i].at<=now){const job=later.splice(i--,1)[0];job.run()}
      let aboard=s.phase==='cabin'
      for(let i=0;i<views.length;i++){
        const v=views[i]
        v.update(now,s.time)
        const car=v.phase==='drive'?s.fleet.cars[v.car]??null:null
        v.vehicle=car
        if(!v.latest)continue
        // The figure is drawn a moment in the past. Keep the page in its hands
        // until it has folded away there too.
        v.reading=v.mapOpen?v.latest.reading:!!v.reading&&v.mapProgress>.01
        aboard||=v.phase==='cabin'
        if(car&&v.drive&&car.crew[0]===v.id){
          s.fleet.follow(car,v.drive)
          if(now-v.heard>1.2)car.speed=0
        }
        notice(v)
      }
      if(aboard)craft.hover=true
      else if(craft.hover)craft={hover:false,left:s.time,x:sin(s.time*.071)*9,z:174+sin(s.time*.17)*2}
      const b=s.packOpen?(s.storage?s.storage():s.home()):null
      locks.update(b)
      s.storing=!!b?.stash&&!using(b)
      if(!hasFlush||now-lastFlush>.08)sendOutbound()
    },
    // Optional post-step hook for main.js so outbound packets carry the freshly stepped pose.
    flush(){
      hasFlush=true
      now=clockNow();lastFlush=now
      sendOutbound()
    },
    // The world reports what happened here, the others may need to know.
    event(name,hit){
      if(overheard.has(name)){
        const {x,y,z}=hit??s
        session.send('overheard',{name,x,y:y??s.y,z})
      }
      if(!host)return
      // A saw that runs dry stops by itself on every computer.
      if(valleyNews.has(name)&&!hit?.dry)session.send('news',{name,hit})
      if(name==='zombieAttack')session.send('bite',{a:hit.actor.id,to:crew.indexOf(hit.target),n:hit.amount,
        ...hit.heavy&&{h:1},...hit.knockback&&{k:hit.knockback}})
      else if(name==='horde')session.send('horde',hit)
      else if(name==='zombieDeath'&&hit.by){
        const n=(tally.get(hit.by.id)??0)+1
        tally.set(hit.by.id,n);session.send('kills',{n},hit.by.id)
      }
    },
    fired(origin,axis){session.cast(writeShot(me,clockNow()*1000,s.weapon,s.secondary||s.heavySwing,origin,axis))},
    board(car){if(host)assign(me,car.index);else session.send('board',{i:car.index})},
    swap(){if(s.vehicle)team.board(s.vehicle)},
    alight(car,driving){leave(car,driving)},
    // The wounded teammate within arm's reach, if any.
    reach(p){
      let best=null,range=2.1
      const sy=sin(p.yaw),cy=cos(p.yaw)
      for(let i=0;i<views.length;i++){
        const v=views[i]
        if(!v.down||v.phase!=='ground')continue
        const dx=v.x-p.x,dz=v.z-p.z
        if(abs(dx)>=range||abs(dz)>=range||abs(v.y-p.y)>1.6)continue
        const d2=dx*dx+dz*dz
        if(d2>=range*range)continue
        const d=sqrt(d2)
        if(d>1&&-(dx*sy+dz*cy)<d*.35)continue
        range=d;best=v
      }
      return best
    },
    near(p,id){const v=crew[id];if(!v?.down)return false;const dx=v.x-p.x,dz=v.z-p.z;return dx*dx+dz*dz<6.25},
    lift(id){session.send('lift',{to:id},host?id:undefined)},
    helped(){
      for(let i=0;i<views.length;i++){
        const v=views[i]
        if(v.tending!==me)continue
        const dx=v.x-s.x,dz=v.z-s.z
        if(dx*dx+dz*dz<10.24)return v
      }
      return null
    },
    // Teammates are solid, but give way.
    shoulder(p){
      for(let i=0;i<views.length;i++){
        const v=views[i]
        if(v.phase!=='ground'||v.down||abs(v.y-p.y)>1.4)continue
        const dx=p.x-v.x,dz=p.z-v.z
        if(abs(dx)>=.52||abs(dz)>=.52)continue
        const d2=dx*dx+dz*dz
        if(d2<.2704&&d2>1e-6){const d=sqrt(d2),k=(.52-d)*.12/d;p.x+=dx*k;p.z+=dz*k}
      }
    },
    // Lost players look over a teammate's shoulder until the next flight.
    spectate(p,dt){
      const v=team.watching
      if(v){
        const far=hypot(v.x-p.x,v.z-p.z)>14,k=far?1:1-Math.exp(-dt*14)
        p.x+=(v.x-p.x)*k;p.y+=(v.y-p.y)*k;p.z+=(v.z-p.z)*k
        p.altitude=max(0,p.y-1.68-s.land.height(p.x,p.z))
      }
      if(!ended&&p.time>=p.returnAt&&views.some(standing))p.respawn()
    },
    // Hovers while anyone is on board, then flies off.
    craft:()=>craft,
    members(){
      const records=new Map(savedMembers)
      for(const [id,kit] of kits){
        const p=crew[id]
        if(!kit.who||p&&(p.phase==='lost'||p.down))continue
        if(session.players.filter(m=>operator(m)===kit.who).length>1)continue
        records.set(kit.who,checkpointKit(kit.data,p?.latest))
      }
      return [...records]
    },
    start(player,returning){
      const who=operator(player)
      let kit=returning?kits.get(player.id)?.data:null
      if(!player.host&&!kit&&savedMembers.has(who)&&session.players.filter(p=>operator(p)===who).length===1){
        kit=savedMembers.get(who);savedMembers.delete(who)
        kits.set(player.id,{data:kit,at:now,who});tally.set(player.id,kit.player.kills??0)
      }
      const data=startData(s,resume?{...player,late:true}:player,kit)
      data.locks=locks.snapshot()
      return data
    },
    // Take over the host's valley.
    enter(data){
      s.weatherSeed=whole(data.weather,0,2**32)
      s.time=num(data.time,0,1e7);s.survived=num(data.survived,0,1e7);running=s.survived>0
      // The shelves follow the host's mode too, before its items arrive.
      if(data.mode){s.setWorldMode(data.mode);s.supplies.setWorldMode?.(data.mode)}
      if(data.squad)s.worldContent?.setSquad(whole(data.squad,1,maxPlayers,1))
      if(data.valley){
        fillValley(s,data.valley)
        locks.receive(data.locks)
        data.crews?.forEach((list,i)=>{if(s.fleet.cars[i]&&Array.isArray(list))s.fleet.cars[i].crew=[0,1,2,3].map(n=>list[n]===me?null:list[n]??null)})
        for(const car of s.fleet.cars)car.lights=!!data.lights?.[car.index]
      }
      if(data.kit?.player?.health>0){
        const {time,survived,...player}=outfit(s,data.kit)
        Object.assign(s,player,{phase:'ground',altitude:0,flashInfo:2,draw:0,vehicle:null,toldBriefing:true})
        resumeLadder(s,data.kit)
      }
      // An older personal kit may still contain the snares its owner once saw.
      s.snares=readSnares(data.snares)
      s.shareNotes([...s.worldContent?.notesRead??[]])
      learn()
    },
    close(){
      for(const off of offs)off()
      s.team=null
      s.infected.link.remote=false;s.infected.link.send=()=>{};s.infected.link.share=null
      s.supplies.tag=''
      views.length=0
    }
  }
  function sendOutbound(){
    if(!timersReady){
      timersReady=true
      sentAt=now-stateRate
      reportAt=now-infectedRate+.017
      syncAt=now-syncRate+.033
      clockAt=now-1+.05
      checkAt=now-.25+.067
      kitAt=now-12+.083
    }
    if(now-sentAt>=stateRate){
      sentAt=now-sentAt>stateRate*2?now:sentAt+stateRate
      session.cast(writePlayer(s,me,now*1000,s.vehicle?.index??-1,playerScratch))
    }
    if(host&&now-reportAt>=infectedRate){
      reportAt=now-reportAt>infectedRate*2?now:reportAt+infectedRate
      for(let i=0;i<views.length;i++){
        const v=views[i]
        if(v.latest){
          session.cast(s.infected.link.report(v,crew),v.id)
          const animals=hunt?.report(v)
          if(animals)session.cast(animals,v.id)
        }
      }
    }
    if(now-syncAt>=syncRate){
      syncAt=now-syncAt>syncRate*2?now:syncAt+syncRate
      for(const [i,c] of wanted)swing(i,c)
      work.flush()
      // A roof rack has to be fitted before anything can be put on it.
      if(host)publish()
      else motors()
      const news=changes()
      if(news)session.send('world',news)
      // Also refresh a returning guest's kit on material expenditure,
      // shoulder transfers and ladder changes. The regular heartbeat covers
      // position and health when the inventory hasn't changed.
      if(!host&&(s.phase==='ground'||s.phase==='drive')&&!s.down)reportKit()
    }
    if(host&&now-clockAt>=1){
      clockAt=now-clockAt>2?now:clockAt+1
      const h=s.infected.horde
      session.send('clock',{t:s.time,s:s.survived,run:running,h:[h.wave,h.nextAt,h.count,h.active,h.pressure]})
      // A seat whose owner has plainly walked away is free again.
      const cars=s.fleet.cars
      for(let ci=0;ci<cars.length;ci++){
        const car=cars[ci],c=car.crew
        for(let si=0;si<c.length;si++){
          const id=c[si],v=crew[id]
          if(id===null||v===s)continue
          if(!v){release(car,id);continue}
          v.strayed=v.latest&&v.latest.phase!=='drive'?(v.strayed??0)+1:0
          if(v.strayed>3){v.strayed=0;release(car,id)}
        }
      }
    }
    if(host&&!ended&&now-checkAt>=.25){
      let gone=!standing(s)
      if(gone)for(let i=0;i<views.length;i++)if(standing(views[i])||views[i].away){gone=false;break}
      const elapsed=now-checkAt
      emptyFor=gone?emptyFor+elapsed:0
      checkAt=now
      if(emptyFor>1.6){
        const kills={[me]:s.kills}
        for(let i=0;i<views.length;i++)kills[views[i].id]=tally.get(views[i].id)??0
        const data={survived:s.survived,wave:s.infected.horde.wave,kills}
        session.send('over',data);finish(data)
      }
    }
  }
  s.team=team
  s.supplies.tag=me+':'
  s.infected.link.remote=!host
  s.infected.link.send=hit=>session.send('hit',hit)
  // The shooter saw this locally already. Skip them and distant viewers.
  if(host)s.infected.link.share=(hit,amount,by)=>{
    for(const v of views)if(v!==by&&v.latest&&(v.x-hit.x)**2+(v.z-hit.z)**2<150*150)
      session.send('hit',packHit(hit,amount),v.id)
  }
  roll();learn();company(session.players.length);muster()
  return team
}
export {returnTime}
