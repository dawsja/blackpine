// Persist one living expedition per browser origin. Save mutable simulation
// data only. Meshes, live door colliders and nav paths are rebuilt on load.
import {createStash,createStore,pockets,backpacks} from './inventory.js'
import {torchTime} from './simulation.js'
const slot='blackpine.survivor.1'
const sharedSlot='blackpine.squad.1'
const take=(obj,fields)=>Object.fromEntries(fields.split(' ').map(k=>[k,obj[k]]))

// Old packs and stashes held one long gun, then a pistol. Insert a free
// secondary slot and pool only loose rounds. Loaded magazines stay intact.
function inventory(kit){
  if(!kit||typeof kit.reserve==='number')return kit
  const [primary,pistol,...rest]=kit.slots
  const reserve=Object.values(kit.reserve).reduce((total,n)=>total+n,0)
  return {...kit,reserve,slots:[primary,null,pistol,...rest]}
}
// What one player carries, how they are doing, and where they are. The flask
// holds the safe and the untreated drinks in the canteen, and loose fuel.
export const carried=s=>({bag:s.bag.save(),worn:s.worn,ladder:s.ladder?.id,
  worldMode:s.worldMode,survival:s.survival?.save(),
  flask:s.survival&&[s.survival.canteen||0,s.survival.poured||0,s.survival.fuelReserve||0],
  snares:s.snares?.length?s.snares.map(n=>[n.id,n.x,n.y,n.z,n.readyAt,+n.caught]):undefined,
  player:take(s,'time survived weatherSeed lamp kills health hunger hydration pack reserve slots weapon axe ammo x y z yaw pitch crouch grounded swimming vy exitTime jumpX jumpZ logs torchLit torchFuel')})

// Static homes keep their original indices. A player-built home's address is
// its stable grid key, independent of the order in which pieces were built.
export function baseAt(s,id){
  if(typeof id==='string')return s.build?.home(id)??null
  return Number.isInteger(id)?s.shelters.buildings[id]??null:null
}
export function resumeLadder(s,data){
  // Mount reconstructs the grip from the saved height. Keep the player's
  // free-look angle rather than snapping their gaze back to the wall.
  const yaw=s.yaw
  if(typeof data.ladder==='string'&&s.phase==='ground'&&s.build?.climb(data.ladder))s.yaw=yaw
}
// Empty trunks cost no save space. Capacity is a property of the vehicle,
// not the saved contents. Strip trailing empty cells but keep slot positions.
function cargo(s){
  const rows=[]
  for(const car of s.fleet.cars){
    const stash=car.cargo?.stash
    if(!stash)continue
    const cells=stash.store.save()
    while(cells.length&&!cells.at(-1))cells.pop()
    if(cells.length||stash.slots.some(Boolean))rows.push([car.index,stash.slots,cells])
  }
  return rows.length?rows:undefined
}
// Fuel, battery and wear, then the roof rack and whatever is on the hitch.
// The last number is the odometer. A trailer ends with the guns inside it.
function fleetState(s){
  return s.fleet.cars.map(c=>{
    const t=c.trailer
    return [c.fuel,c.battery,c.health,c.roofRack?1:0,
      t?[t.x,t.z,t.yaw,1,(t.cargo??t).stash?.store?.save(),t.index,(t.cargo??t).stash?.slots]:null,c.odometer||0]
  })
}
// Trailers nobody is pulling. The others go with their car.
function loose(s){
  const all=s.fleet.save?.().trailers
  return all?.map((t,i)=>s.fleet.trailers[i].car?null:t)
}
function loadFleet(s,data){
  const rows=data.fleetState
  if(!Array.isArray(rows)||!s.fleet.load)return
  const trailers=(data.trailers??[]).slice()
  const cars=rows.map(row=>{
    const [fuel,battery,health,rack,t,odometer]=row??[],at=t?.[5]??-1
    if(at>=0)trailers[at]=[t[0],t[1],t[2],t[4],t[6]]
    return [fuel,battery,health,rack,odometer,at]
  })
  s.fleet.load({cars,trailers})
}
// Everything the whole squad shares. Also sent to those who join late.
export function valley(s){
  return {
    ecology:s.ecology?.save(),worldContent:s.worldContent?.save(),
    stoves:s.stoves&&[...s.stoves.entries()],fleetState:fleetState(s),trailers:loose(s),
    wildlife:s.wildlife?.save(),build:s.build?.save(),harvest:s.harvest?.save(),cargo:cargo(s),
    dropped:s.supplies.dropped.map(p=>[p.x,p.y,p.z,p.angle,p.item,p.key]),
    base:s.base?.id??null,stashes:s.shelters.buildings.map(b=>b.stash),
    doors:s.doors.map(d=>[d.open,d.integrity,d.boards,d.group.rotation.y]),
    parked:s.fleet.cars.map(c=>[c.x,c.z,c.yaw]),driving:s.fleet.cars.indexOf(s.vehicle),
    lootSeed:s.supplies.seed,items:s.supplies.items.map(p=>[p.item,p.restock||0]),
    actors:s.infected.actors.map(a=>take(a,'x y z homeX homeZ yaw alive health deadFor alert pursuit huntUntil siege wave targetX targetZ fate fall life migrant')),
    horde:take(s.infected.horde,'wave nextAt count active pressure')
  }
}
// Nothing is saved halfway across the Sound or up a rope. There is no ground
// there to come back to.
export function snapshot(s){
  if(s.team||s.transit||!['ground','drive'].includes(s.phase)||s.health<=0)return null
  return {...carried(s),...valley(s)}
}
// The host has a separate slot. A returning operator's kit comes from
// the same instant as the shared supplies and locker snapshot.
export function squadSnapshot(s){
  if(!s.team?.host||s.transit||!['ground','drive'].includes(s.phase)||s.down||s.health<=0)return null
  return {...carried(s),...valley(s),members:s.team.members()}
}
export function readSquad(){
  try{return JSON.parse(localStorage.getItem(sharedSlot)||'null')}catch{return null}
}
export function forgetSquad(){try{localStorage.removeItem(sharedSlot)}catch{}}
function fits(s,data){
  if(!data||data.items.length>s.supplies.items.length)return false
  const actors=data.actors.length,cars=data.parked.length,doors=data.doors.length,homes=data.stashes.length
  if(actors===s.infected.actors.length&&cars===s.fleet.cars.length&&doors===s.doors.length&&homes===s.shelters.buildings.length)return true
  // Pre-ridge saves end at the original valley. Restart has already
  // populated the extra sites, patrols and vehicle with their defaults.
  return actors===69&&cars===10&&doors===107&&homes===68&&
    actors<s.infected.actors.length&&cars<s.fleet.cars.length&&doors<s.doors.length&&homes<s.shelters.buildings.length
}
export function outfit(s,data){
  // Older runs only recorded totals. Those are laid out from scratch.
  s.worn=backpacks[data.worn]?data.worn:null
  s.bag=createStore(pockets+(backpacks[s.worn]?.cells??0))
  const {pack,reserve,...player}=inventory(data.player)
  if(data.bag)s.bag.load(data.bag)
  else Object.assign(s,{pack,reserve})
  if(s.survival){
    // A run from before all this starts dry and rested, with an empty canteen.
    s.survival.load(data.survival)
    s.survival.survivalMode=s.worldMode==='survival'
    const [canteen,poured,fuel]=(Array.isArray(data.flask)?data.flask:[]).map(n=>Number.isFinite(n)?Math.max(0,n):0)
    Object.assign(s.survival,{canteen:Math.min(4,canteen??0),poured:Math.min(4,poured??0),fuelReserve:fuel??0})
    s.collectNotes?.()
  }
  player.logs=player.logs===2?2:player.logs===1?1:0
  player.torchFuel=Number.isFinite(player.torchFuel)?Math.min(torchTime,Math.max(0,player.torchFuel)):0
  player.torchLit=!!player.torchLit&&player.torchFuel>0
  s.snares=(Array.isArray(data.snares)?data.snares:[]).filter(n=>Array.isArray(n)&&n.slice(0,5).every(Number.isFinite)&&n.length>4)
    .map(([id,x,y,z,readyAt,caught])=>({id,x,y,z,readyAt,caught:!!caught}))
  return player
}
export function restore(world,data){
  const s=world.state
  if(!fits(s,data)||!data.player.health)return false
  // Runs from before there was a choice were all classic ones. This also
  // picks the stock of the shelves, before the saved items go back on them.
  s.setWorldMode?.(data.worldMode)
  // Rebuild restock sources before restoring picked-up items and exchanges.
  // A missing seed belongs to a run with the original fixed supplies.
  world.restart(data.lootSeed??null)
  Object.assign(s,outfit(s,data),{phase:'ground',altitude:0,flashInfo:2,draw:0})
  fillValley(s,data)
  if(data.driving>=0){
    s.grounded=true;s.swimming=false
    s.fleet.enter(s)
  }else resumeLadder(s,data)
  return true
}
export function fillValley(s,data){
  if(!fits(s,data))return false
  s.fleet.reset(data.parked)
  // A roof rack has to be on before its places can be filled.
  loadFleet(s,data)
  for(const [i,slots,cells] of data.cargo??[]){
    const box=s.fleet.cars[i]?.cargo
    if(box)box.stash=createStash({slots,cells},box.stash.store.size)
  }
  // Remove felled-tree colliders before rebuilding their former sites.
  if(data.harvest)s.harvest?.load(data.harvest)
  if(data.build)s.build?.load(data.build)
  if(data.wildlife)s.wildlife?.load(data.wildlife)
  s.base=baseAt(s,data.base)
  s.shelters.buildings.forEach((b,i)=>{const kept=inventory(data.stashes[i]);b.stash=kept?createStash(kept):null})
  s.doors.forEach((d,i)=>{
    if(!data.doors[i])return
    const [open,hp,n,angle]=data.doors[i]
    if(open){
      const sign=Math.sign(Math.sin(angle-Math.atan2(d.nx,d.nz)))||1
      d.toggle({x:d.x+sign*d.nx,z:d.z+sign*d.nz})
      d.update(1)
    }
    d.boards=n;d.barricade(n);d.integrity=hp;d.broken=hp<=0
  })
  s.supplies.items.forEach((p,i)=>{
    // Places added since the run was saved start with their usual contents.
    if(!data.items[i])return
    const [item,restock]=data.items[i]
    p.item=item?.id==='ammo'?{id:'ammo',count:item.count}:item
    p.restock=restock
  })
  for(const [x,y,z,angle,item,key] of data.dropped??[])if(item)s.supplies.leave({x,y,z},item,angle,undefined,key)
  data.actors.forEach((a,i)=>Object.assign(s.infected.actors[i],a))
  Object.assign(s.infected.horde,data.horde)
  // The clock of the ecology is the survival clock of the run. Without a
  // record the next migration is planned from here.
  s.ecology?.load(data.ecology,data.player?.survived??s.survived)
  if(data.worldContent)s.worldContent?.load(data.worldContent)
  if(s.stoves){
    s.stoves.clear()
    for(const [id,fire] of data.stoves??[])
      if(Number.isFinite(fire?.fuel)&&fire.fuel>=0)s.stoves.set(id,{lit:!!fire.lit&&fire.fuel>0,fuel:fire.fuel})
  }
  s.recount()
  return true
}
export function checkpoint(s){
  try{
    const data=s.team?squadSnapshot(s):snapshot(s)
    if(!data)return false
    localStorage.setItem(s.team?sharedSlot:slot,JSON.stringify(data))
    return true
  }catch{return false}
}
export function forget(){try{localStorage.removeItem(slot)}catch{}}
export function readRun(){
  try{return JSON.parse(localStorage.getItem(slot)||'null')}catch{return null}
}
