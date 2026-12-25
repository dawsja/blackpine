// What is left in the valley, who left it, and what can be put back to work.
// Everything here is plain state in the shared survey frame (metres, north is
// -Z). Meshes, sounds and prompts read it. Nothing in this module draws.
import {boundary,cabins,clamp,createLand,lerp,posts,rng,smooth} from './land.js'
import {portDistance,creekDistance,millDistance,ridgeDistance} from './urban-roads.js'
import {snowCover} from './winter.js'
import {dayLength,weatherAt} from './weather.js'
import {caliberAmmoIds,gunAmmo} from './survival-catalog.js'

const {abs,atan2,ceil,floor,hypot,imul,max,min,round,sqrt,PI}=Math

// ---------------------------------------------------------------- places

// The pins are shared with the 3D builder. Two of them, the drift mine and
// the boathouse, lie below the tide line and carry their own raised floors.
export const LANDMARKS={
  crossroadsGarage:{x:74,z:112,q:0,name:'Tidewater Fuel & Garage'},
  lookoutTower:{x:416,z:-158,q:2,name:'Pine Ridge Fire Lookout'},
  relayBunker:{x:516,z:42,q:3,name:'Site 07-East Relay Bunker'},
  driftMine:{x:288,z:-268,q:0,name:'Blackpine Drift Mine'},
  boathouse:{x:196,z:-312,q:2,name:'North Headland Boathouse'},
  checkpointBaker:{x:156,z:342,q:2,name:'Checkpoint Baker'},
  chalk2Crash:{x:-172,z:244,q:1,name:'Chalk-2 Crash Site'},
  // [x, z, width] from the eastern hills down to North Sound.
  millCreekStream:[[310,-42,3.2],[272,-62,3.4],[234,-85,3.8],[228,-142,4.2],[196,-210,4.6],[168,-285,5.2],[156,-320,6]],
  // Fixed lines up two cliffs. Both ends are [x, z] on open ground.
  climbingRoutes:{
    northRidgeClimb:{name:'North Ridge fixed line',bottom:[342,-247],top:[350,-239],requires:'climbing'},
    quarryClimb:{name:'Cedar Bend quarry line',bottom:[230,218],top:[241,218],requires:'climbing'}
  },
  skiffLandings:{pier7:[-275,174],portWharf:[-226,-210],northHeadland:[196,-320]}
}
// Each sits in a hollow of the surveyed ground, clear of roads and houses.
export const SPRINGS=[
  {id:'centralWoods',x:-94,z:22,r:1.7,name:'Central woods spring'},
  {id:'cedarHillside',x:136,z:128,r:1.9,name:'Cedar hillside spring'},
  {id:'southWoods',x:-70,z:222,r:1.8,name:'South woods spring'},
  {id:'northRidge',x:346,z:-194,r:1.3,name:'North ridge seep'}
]
// The workings behind the drift mine's adit, in metres from its pin. `y` is
// each room's floor in the valley. Doors, ramps and squeezes join them in
// this order: east through the cross-cut, north past the turntable, then
// west down to the sump or on through the stope to the magazine.
export const DEEP_MINE_BOUNDS={
  minX:-11.5,maxX:11.5,minZ:-66.5,maxZ:1,minY:-1,maxY:11.5,
  chambers:{
    crossCut:{x:4.6,y:1.4,z:-8.8,halfX:2.5,halfZ:1.45},
    turntable:{x:5.3,y:1.4,z:-21.9,halfX:3.1,halfZ:6.9},
    sump:{x:-5.1,y:.65,z:-30.5,halfX:4.3,halfZ:8},
    stope:{x:1.25,y:1.4,z:-46,halfX:7.25,halfZ:10},
    magazine:{x:.2,y:1.4,z:-60.75,halfX:4,halfZ:3.25}
  }
}
// How far underground an eye at (x, y, z) is: 0 in the open, .42 at the end
// of the entry adit's twilight and 1 where no daylight reaches at all.
// Light, weather, sound and shelter all read this one number.
export function mineDepthAt(x,y,z){
  const b=DEEP_MINE_BOUNDS,lx=x-LANDMARKS.driftMine.x,lz=z-LANDMARKS.driftMine.z
  if(!(lx>=b.minX&&lx<=b.maxX&&lz>=b.minZ&&lz<=b.maxZ&&y>=b.minY&&y<=b.maxY))return 0
  // People can walk on top of the bluff. Only the stope reaches up into it,
  // the other roofs hang low enough to tell the two apart.
  if(y>(lz<=-33&&lz>=-57?9.9:4.8))return 0
  const twilight=.42*smooth(.2,-13,lz),throat=lz<=-6.8&&lz>=-11
  if(lz>=-14.2&&lx<=(throat?2.1:2.3)){
    if(lx<-2.3)return 0
    return throat?lerp(twilight,.42,smooth(1.7,2.1,lx)):twilight
  }
  // Solid rock lies between the adit's east wall and the cross-cut.
  if(lz>-6.8)return 0
  // The turn east and the headings north darken over the same few metres, so
  // no doorway between two rooms is a step in the light.
  return max(.42+.58*smooth(2.1,6,lx),smooth(-13.2,-16.5,lz))
}
export const DISTRICTS=['port','pier','creek','mill','ridge','crossroads','outpost','headland','woods']
const districtNames={port:'Port Blackpine',pier:'Pier 7',creek:'Mill Creek',mill:'Cedar Bend',ridge:'Pine Ridge',
  crossroads:'The Crossroads',outpost:'Outpost',headland:'North Headland',woods:'Blackpine woods'}

// The paper map's squares: A to J eastward, 1 to 8 southward.
export function gridSquare(x,z){
  const i=floor((x+400)/100),j=floor((z+400)/100)
  return i>=0&&i<10&&j>=0&&j<8?'ABCDEFGHIJ'[i]+(j+1):null
}
// Compass degrees, matching the instruments. North is 0 and east is 90.
export const bearingTo=(from,to)=>(atan2(to.x-from.x,from.z-to.z)*180/PI+360)%360

const within=(p,x,z,r)=>(x-p.x)**2+(z-p.z)**2<r*r
export function districtAt(x,z){
  if(within(LANDMARKS.crossroadsGarage,x,z,34))return 'crossroads'
  if(posts.some(p=>within(p,x,z,22))||within(LANDMARKS.checkpointBaker,x,z,24)||within(LANDMARKS.chalk2Crash,x,z,20))return 'outpost'
  if(x>-326&&x<-196&&z>84&&z<200)return 'pier'
  if(portDistance(x,z)<14)return 'port'
  if(creekDistance(x,z)<14)return 'creek'
  if(millDistance(x,z)<12)return 'mill'
  if(ridgeDistance(x,z)<16||x>372&&z>-200&&z<260)return 'ridge'
  return x>90&&z<-240?'headland':'woods'
}

function streamGap(x,z){
  const line=LANDMARKS.millCreekStream
  let best=Infinity
  for(let i=1;i<line.length;i++){
    const [ax,az,aw]=line[i-1],[bx,bz,bw]=line[i],dx=bx-ax,dz=bz-az
    const t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz))
    best=min(best,hypot(x-ax-t*dx,z-az-t*dz)-(aw+(bw-aw)*t)/2)
  }
  return best
}
// How far past the water's edge a crouching player can dip a bottle.
const dip=1.4
export const WATER={
  salt:{name:'Sea water',drinkable:false},
  creek:{name:'Creek water',item:'dirtyWater',unlimited:true,treat:['boilWater','filterWater']},
  snow:{name:'Clean snow',item:'cleanWater',needs:['cookpot','fire'],treat:['meltSnow']}
}
export function waterSourceAt(land,x,z){
  // The Sound is the only ground this low. Inland hollows stay above 5 m.
  if(land.height(x,z)<.15&&(x<-190||z<-230))return 'salt'
  if(streamGap(x,z)<=dip||SPRINGS.some(p=>within(p,x,z,p.r+dip)))return 'creek'
  return snowCover(x,z)>.28?'snow':null
}

// ------------------------------------------------------------------ loot

function hash(text,seed){
  let h=(seed^0x811c9dc5)>>>0
  for(let i=0;i<text.length;i++)h=imul(h^text.charCodeAt(i),0x01000193)
  h=imul(h^(h>>>16),0x85ebca6b);h=imul(h^(h>>>13),0xc2b2ae35)
  return (h^(h>>>16))>>>0
}
// A private random stream per name. Adding a container never reshuffles the
// contents of the others, and every peer in a squad computes the same stock.
const stream=(seed,name)=>rng(hash(name,seed))
const between=(random,[lo,hi])=>lo+floor(random()*(hi-lo+1))

// What people kept in each part of the valley. `pack` stands for a model
// drawn from the list below. Rounds are marked by caliber, a few at a time,
// and follow what was carried there: hunting guns in the hills, pistols in
// town, service rifles at the outposts. A whole firearm is never a lucky
// find in an open drawer. See ARMS.
export const LOOT={
  pier:{rope:4,fishingRod:2,oilskin:1.5,tarp:3,flare:2,jerrycan:1,salt:4,bottle:4},
  crossroads:{jerrycan:2,parts:3,battery:3,tape:4,wire:3,metal:3,flare:2,cloth:3,
    brass:.9,gunpowder:.45,gunParts:.15},
  creek:{food:5,cookpot:1,cleanWater:3,med:3,purifyTab:2,hardware:2,modernAxe:.4,rope:2,seeds:2,cloth:4,bottle:3,
    ammo12g:.3,ammo308:.2,ammo45:.35,brass:.7},
  mill:{hardware:5,metal:4,wire:3,rope:2,tarp:2,modernAxe:.6,parts:2,jerrycan:1.5,
    brass:.9,gunpowder:.6,gunParts:.2},
  port:{food:4,battery:3,parts:2,salt:3,tarp:3,med:2,ammo45:.9,ammo9:.8,ammo12g:.5,brass:1.5,gunpowder:.8,gunParts:.2},
  ridge:{parka:1.3,med:3,cookpot:1,rope:2,wood:2,charcoal:4,ammo308:.7,ammo12g:.6,ammo762:.5,brass:1.4},
  outpost:{med:3,battery:3,flare:3,pack:1.2,ammo556:1,ammo762:.9,ammo9:.8,ammo308:.5,ammo45:.7,
    gunParts:.4,gunpowder:.7,brass:1.2},
  headland:{metal:3,wire:3,flare:2,rope:3,oilskin:1,charcoal:4,battery:3,brass:.9,gunpowder:.6,gunParts:.25},
  woods:{cloth:5,torch:1.5,food:3,bottle:3,canteen:.8,hide:2,snare:2.5,cookpot:1,wood:2.5,
    ammo12g:.45,ammo308:.3,ammo45:.35,brass:1.4}
}
const regions=Object.keys(LOOT)
// One find in five belonged to somebody passing through.
export const surpriseChance=.2
const gunMix={usp:3,shotgun:2,mp5:1.5,scout:1.5,ak:1,carbine:1}
const magazines={usp:12,shotgun:6,mp5:25,scout:5,ak:30,carbine:30}
const packMix={daypack:3,assault:2,ruck:1}
// Every place that can hold a whole firearm, by container id or by type. All
// of them are locked, buried or dropped from the air. The magazine holds a
// number of `rounds`, or a `share` of what fits. Rounds of the same caliber
// always lie beside it.
export const ARMS={
  'baker.armory':{chance:1,mix:gunMix,share:[.25,.5]},
  'vault.armoryCage':{chance:1,mix:{scout:1.5,ak:1,carbine:1},share:[.25,.5]},
  shippingContainer:{chance:.35,mix:{usp:3,shotgun:2},rounds:[2,4]},
  buriedCache:{chance:.25,mix:{usp:3,shotgun:2,scout:1.5},rounds:[2,4]},
  pod:{chance:.4,mix:gunMix,share:[.25,.5]}
}
const armsIn=box=>ARMS[box.id]??ARMS[box.id.startsWith('pod:')?'pod':box.type]
// Consumables grow with the squad. Anything missing here is a single item.
const amounts={food:[1,2],cleanWater:[1,1],med:[1,1],purifyTab:[2,4],battery:[1,2],parts:[1,1],
  ammo45:[2,5],ammo9:[3,7],ammo12g:[1,3],ammo762:[2,6],ammo556:[2,6],ammo308:[1,3],gunParts:[1,1],gunpowder:[1,2],brass:[2,5],
  hardware:[4,9],metal:[1,2],wire:[1,2],tape:[1,1],cloth:[1,3],rope:[1,1],wood:[2,4],charcoal:[1,3],salt:[1,3],
  seeds:[1,2],bottle:[1,2],flare:[1,2],tarp:[1,1],hide:[1,1],snare:[1,2],torch:[1,1]}
export const squadScale=n=>1+.7*(clamp(floor(n)||1,1,4)-1)/3

function draw(table,random){
  const ids=Object.keys(table)
  let left=random()*ids.reduce((n,id)=>n+table[id],0)
  for(const id of ids)if((left-=table[id])<0)return id
  return ids.at(-1)
}
const fitting=(table,only)=>{
  const fits=Object.entries(table).filter(([id])=>!only||only.includes(id))
  return fits.length?Object.fromEntries(fits):null
}

// `time` is the seconds of rummaging and `noise` how far it carries. `h` is
// the height of the handle above the floor. `only` limits what fits inside.
// In `always`, `rounds` is a box for the firearm in there, or else for one
// that is common in that part of the valley.
const loading=[...caliberAmmoIds,'brass','gunpowder']
export const TYPES={
  drawer:{name:'Drawer',time:1.1,noise:4,h:.55,rolls:[1,2],
    only:['cloth','tape','battery','seeds','salt','purifyTab',...loading,'med','flare','hardware','wire','snare','food','bottle']},
  cabinet:{name:'Cabinet',time:1.2,noise:5,h:.5,rolls:[1,2],
    only:['food','cookpot','cleanWater','bottle','salt','cloth','med','purifyTab','seeds','charcoal','hardware','tape','battery',...caliberAmmoIds,'brass','canteen']},
  fridge:{name:'Refrigerator',time:1.1,noise:5,h:.9,rolls:[1,2],only:['food','cleanWater','bottle','salt']},
  medCabinet:{name:'Medicine cabinet',time:1,noise:4,h:1.35,rolls:[1,2],only:['med','purifyTab','cloth']},
  toolbox:{name:'Toolbox',time:1.3,noise:7,h:.45,rolls:[1,3],
    only:['hardware','metal','wire','tape','parts','battery','modernAxe','rope','flare','gunParts','gunpowder','brass']},
  shelf:{name:'Shelves',time:1.3,noise:5,h:.95,rolls:[1,3]},
  wreckTrunk:{name:'Trunk',time:1.5,noise:8,h:.95,rolls:[1,3]},
  glovebox:{name:'Glovebox',time:1,noise:4,h:.95,rolls:[0,2],only:['battery','tape','flare','cloth',...caliberAmmoIds,'brass','med']},
  locker:{name:'Locker',time:1.3,noise:7,h:.9,rolls:[1,3],
    only:['parka','oilskin','rope',...loading,'gunParts','med','flare','cloth','pack','hide','battery','tarp','canteen','cookpot','snare','torch','fishingRod','wire']},
  crate:{name:'Crate',time:1.5,noise:7,h:.65,rolls:[1,3]},
  shippingContainer:{name:'Shipping container',time:1.8,noise:9,h:1.1,rolls:[5,7],bulk:1.6,always:['food','parts','rounds','gunParts'],
    only:['food',...loading,'gunParts','parts','battery','salt','tarp','med']},
  armoryCage:{name:'Armory cage',time:1.7,noise:8,h:1,rolls:[4,6],bulk:1.6,always:['rounds','med','gunParts'],
    only:[...loading,'gunParts','pack','battery','flare']},
  baitLocker:{name:'Bait locker',time:1.2,noise:5,h:.5,rolls:[2,3],only:['fishingRod','salt','rope','oilskin','bottle']},
  supplyPod:{name:'Supply pod',time:1.8,noise:8,h:.6,rolls:[3,5],bulk:1.4,always:['med','rounds'],
    only:['med',...loading,'gunParts','battery','flare','pack']},
  supplyDrum:{name:'Sealed drum',time:1.6,noise:8,h:.5,rolls:[2,3],always:['food'],only:['rope','oilskin','flare','battery','charcoal']},
  buriedCache:{name:'Buried cache',time:1.8,noise:6,h:.05,rolls:[2,4],bulk:1.4,always:['rounds','med','gunpowder'],
    only:['food',...caliberAmmoIds,'brass','canteen','hide','cookpot','cloth','torch']}
}
export const LOCKS={
  padlock:{tool:'boltcutters',event:'cutLock',noise:18,message:'Chained shut. Needs bolt cutters'},
  // The powder magazine. A lock of its own, because the landmark builder
  // takes every padlocked armory cage for the gate at Checkpoint Baker.
  chain:{tool:'boltcutters',event:'cutLock',noise:18,message:'Chained shut. Needs bolt cutters'},
  snowdrift:{tool:'shovel',event:'dig',noise:10,message:'Drifted in. Needs a shovel'},
  buried:{tool:'shovel',event:'dig',noise:10,message:'Turned earth. Needs a shovel'}
}

// Tools that open the rest of the valley. Placed by hand, one or two each,
// never behind a lock and never multiplied for a larger squad.
const cases=['drawer','cabinet','toolbox','shelf','crate','locker','baitLocker','wreckTrunk']
export const SCARCE=[
  {id:'boltcutters',homes:['port','outpost'],types:['toolbox','crate','locker','shelf']},
  {id:'chainsaw',homes:['mill'],types:['shelf','crate','toolbox']},
  {id:'shovel',homes:['creek','woods'],types:['shelf','cabinet','crate','locker']},
  {id:'climbing',homes:['ridge','headland'],types:['shelf','locker','crate']},
  {id:'radio',homes:['outpost','ridge'],types:['drawer','crate','locker','shelf']},
  {id:'headlamp',homes:['outpost','headland'],types:['drawer','crate','locker','toolbox']},
  {id:'binoculars',homes:['pier'],types:cases}
]
const flotsamMix={rope:3,bottle:4,tarp:2,wood:4}
export const LOOT_IDS=new Set([...regions.flatMap(r=>Object.keys(LOOT[r])),...SCARCE.map(t=>t.id),
  ...Object.keys(gunMix),...Object.keys(packMix)].filter(id=>id!=='pack'))
// Unmarked rounds are never stocked, but older runs left some behind.
const holds=id=>LOOT_IDS.has(id)||id==='ammo'

function put(items,id,random,grow){
  const size=random(),spare=random()
  if(id==='pack')id=draw(packMix,random)
  else random()
  const range=amounts[id],had=items.find(i=>i.id===id)
  if(!range){if(!had)items.push({id,count:1});return}
  // Carry the fraction as a chance of one more, so single dressings and
  // whole boxes of rounds both grow by the same share on average.
  const count=floor((range[0]+floor(size*(range[1]-range[0]+1)))*grow+spare)
  if(had)had.count+=count
  else items.push({id,count})
}
function firearm({chance,mix,rounds,share},random){
  if(random()>=chance)return null
  const id=draw(mix,random),cap=magazines[id]
  return {id,count:min(cap,between(random,rounds??[ceil(cap*share[0]),floor(cap*share[1])]))}
}
function stock(box,seed,squad,tools=[]){
  const kind=TYPES[box.type],only=box.only??kind.only,random=stream(seed,box.id)
  const grow=squadScale(squad)*(kind.bulk??1),items=tools.map(id=>({id,count:1}))
  const home=fitting(LOOT[box.loot],only)??LOOT[box.loot],others=regions.filter(r=>r!==box.loot)
  const arms=armsIn(box),gun=arms?firearm(arms,random):null
  if(gun)items.push(gun)
  for(const id of box.always??kind.always??[]){
    const rounds=id==='rounds'&&(gunAmmo[gun?.id]??draw(fitting(LOOT[box.loot],caliberAmmoIds)??fitting(LOOT.outpost,caliberAmmoIds),random))
    put(items,rounds||id,random,grow)
  }
  for(let n=between(random,box.rolls??kind.rolls);n>0;n--){
    const passing=random()<surpriseChance,from=LOOT[others[floor(random()*others.length)]]
    put(items,draw(passing&&fitting(from,only)||home,random),random,grow)
  }
  return items
}

// ------------------------------------------------------------- containers

// Ground floors as furnished: [key, name, quarter turn, [[type, x, z], …]].
// Positions are the actual desks, counters, shelving and crates in each room.
const town={
  port:{floor:5.16,home:'Port storefront',rooms:[
    ['wharf','Port Wharf warehouse',1,[['drawer',-199,-216.9],['shelf',-206.1,-222.8],['shelf',-198.9,-197.2],['crate',-207.8,-221]]],
    ['chowder','Quayside chowder house',3,[['drawer',-194.3,-136.1],['shelf',-193.4,-138.4],['cabinet',-186.1,-135.9]]],
    ['tackle','Harbor tackle shop',3,[['drawer',-191.3,-113.1],['shelf',-190.4,-121.6],['shelf',-185.3,-110.8]]],
    ['port3','',0,[['drawer',-165.7,-202.9],['shelf',-154.9,-204.6],['crate',-156.1,-217.3]]],
    ['port4','',0,[['drawer',-139.8,-205.2],['shelf',-150.5,-215.5],['crate',-149.4,-219.1]]],
    ['port5','',1,[['drawer',-147.9,-161.3],['shelf',-160.3,-181.2],['shelf',-149.9,-155.2],['crate',-164.6,-180.1]]],
    ['port6','',2,[['drawer',-159.9,-128.8],['shelf',-166.2,-127.1],['shelf',-139.2,-117.8],['crate',-140.4,-114]]],
    ['port7','',2,[['drawer',-158,-91.7],['shelf',-168.7,-90.2],['crate',-167.6,-78.8]]],
    ['port8','',2,[['drawer',-147.5,-89.1],['shelf',-136.7,-79.2],['crate',-137.9,-75.8]]],
    ['port9','',0,[['drawer',-120.6,-202.7],['shelf',-123.3,-213],['crate',-112.1,-216.6]]],
    ['port10','',0,[['drawer',-97,-204.9],['shelf',-94.3,-206.5],['crate',-105.4,-218.2]]],
    ['port11','',0,[['drawer',-115.2,-163.7],['shelf',-120.8,-175.6],['shelf',-96.8,-165.5],['crate',-97.9,-179.7]]],
    ['port12','',3,[['drawer',-112.8,-118.3],['shelf',-111.1,-136.8],['shelf',-101.8,-112.8],['crate',-98,-135.6]]],
    ['port13','',2,[['drawer',-113.7,-91],['shelf',-123.3,-89.4],['crate',-122.1,-76.7]]],
    ['port14','',2,[['drawer',-103.9,-88.8],['shelf',-94.3,-78.4],['crate',-95.4,-74.8]]],
    ['port15','',0,[['drawer',-80.4,-160.2],['shelf',-81.7,-172.2],['crate',-75.7,-176.4]]],
    ['port16','',0,[['drawer',-64.2,-162.2],['shelf',-70.1,-173.5],['crate',-69,-177.5]]],
    ['port17','',2,[['drawer',-75.8,-132.7],['shelf',-81.7,-122.2],['crate',-80.4,-132.3]]],
    ['port18','',2,[['drawer',-68.8,-129.5],['shelf',-70.1,-117.7],['crate',-64.2,-129.1]]]
  ]},
  creek:{floor:19.16,home:'Mill Creek house',rooms:[
    ['creek1','',2,[['drawer',115.3,-72.7],['cabinet',116.9,-64.1],['fridge',115,-64.1]]],
    ['creek2','',0,[['drawer',140.9,-128.1],['cabinet',142.1,-136.4],['fridge',140.3,-136.4]]],
    ['motel','Mill Creek Motel',2,[['drawer',143.1,-68.3],['cabinet',142.7,-61.3]]],
    ['creek4','',2,[['drawer',134.8,-42.5],['cabinet',133.2,-33.2],['fridge',135,-33.2]]],
    ['clinic','Mill Creek Clinic',0,[['drawer',168.1,-129.8],['cabinet',169.8,-136.9]]],
    ['diner','Mill Creek Diner',0,[['drawer',178.4,-101.3],['cabinet',177.6,-108.5]]],
    ['general','Mill Creek General Store',2,[['drawer',179.3,-67.1],['cabinet',176.3,-60.5]]],
    ['creek8','',0,[['drawer',206.2,-128.5],['shelf',208.4,-132.8],['cabinet',207.5,-138],['fridge',205.8,-138]]],
    ['creek9','',0,[['drawer',202,-97],['shelf',199.8,-100.6],['cabinet',200.7,-104.6],['fridge',202.4,-104.6]]]
  ]},
  mill:{floor:19.16,home:'Cedar Bend house',rooms:[
    ['scales','Cedar Bend Scale House',1,[['drawer',113.2,188.4],['shelf',109.2,185.7],['shelf',112.6,198.3]]],
    ['mill2','',1,[['drawer',115.9,223.8],['cabinet',107.4,222.9]]],
    ['joinery','Cedar Bend joinery',0,[['drawer',147.9,168.1],['crate',140.6,168.5]]],
    ['mill4','Cedar Bend bunkhouse',0,[['drawer',138.9,195.9],['shelf',135.6,189.7],['shelf',150.4,194.9]]],
    ['mill5','Cedar Bend lodge',2,[['drawer',138.9,217.6],['shelf',135.6,222.9],['shelf',150.4,218.4]]],
    ['mill6','',2,[['drawer',144.9,246.6],['cabinet',144.5,256]]],
    ['repair','Cedar Bend repair shed',0,[['drawer',175.7,168.2],['crate',169.9,168.4]]],
    ['sawmill','Cedar Bend Lumber Mill',0,[['drawer',167.4,196.3],['shelf',164.2,188.5],['shelf',178.9,196.5],['crate',166,186.7]]],
    ['stores','Cedar Bend company store',2,[['drawer',168.2,217.6],['shelf',165.6,222.9],['shelf',177.4,218.4]]],
    ['mill10','',2,[['drawer',174.4,243.1],['cabinet',178.2,251.8]]],
    ['kiln','Cedar Bend kiln shed',3,[['drawer',194.3,225.1],['crate',194.1,219.8]]]
  ]},
  ridge:{floor:35.16,home:'Pine Ridge house',rooms:[
    ['ridge1','',1,[['drawer',406.3,60.9],['shelf',402.1,63.5],['cabinet',397,62.7]]],
    ['ridge2','',1,[['drawer',406.2,83],['cabinet',397.1,81.2]]],
    ['ridgemotel','Pine Ridge Motel',0,[['drawer',428.2,31.9],['shelf',425.7,26.7],['shelf',437.2,31.1]]],
    ['ridgegeneral','Pine Ridge General Store',0,[['drawer',435.5,59.9],['shelf',424.4,54.4],['shelf',438.6,59]]],
    ['ridgediner','Pine Ridge Diner',2,[['drawer',435.5,84.1],['shelf',424.4,89.6],['shelf',438.6,85]]],
    ['ridge6','',2,[['drawer',428.1,111.7],['cabinet',426.3,121.1]]],
    ['ridge7','',0,[['drawer',457.1,32],['shelf',454.5,28.1],['cabinet',455.3,23.6]]],
    ['ridgemarket','Pine Ridge Market',0,[['drawer',464.5,59.9],['shelf',453.4,54.4],['shelf',467.6,59]]],
    ['ridgeclinic','Pine Ridge Clinic',2,[['drawer',464.5,84.1],['shelf',467.6,85]]],
    ['ridge10','',2,[['drawer',457.1,111.8],['shelf',454.5,115.9],['cabinet',455.3,120.8]]],
    ['ridge11','',3,[['drawer',485.9,54],['cabinet',494.6,52.2]]],
    ['ridgelodge','Pine Ridge lodge',3,[['drawer',485.8,89.6],['shelf',486.7,81.1],['shelf',491.5,91.9]]]
  ]}
}
// The 31 curbside wrecks: [x, z, quarter turn, burned].
export const WRECKS=[
  [-132.44,-118,0,1],[-110,-148.44,3,1],[-127.56,-171,2,1],[-192,-143.56,1],[-140,-106.01,1],[-158,-187.97,3],
  [-90.03,-84,2],[-72,-143.56,1],[-172.98,-169,0],[-112,-106.02,1],[-132.46,-94,0],
  [152.56,-70,0,1],[171,-87.44,3,1],[153,-129,2],[110,-87.46,1],[171,-55.43,1],[136,-115.55,3],[190.57,-72,2],
  [155.56,192,2,1],[170,209.44,1,1],[160.44,166,0],[130.43,193,0],[185.43,219,2],[169,180.43,3],[143,231.57,1],
  [443.56,55,0,1],[460,74.44,1,1],[419.43,86,2],[459,42.57,3],[472.57,58,0],[432,101.43,1]
]
// Mounds do not show until a clipping gives them away.
const buried=[
  ['buried.1',22,-166],['buried.2',-66,148],['buried.3',226,132],['buried.4',354,-234]
]
const turn=(p,u,v)=>{
  // The local frame of cabins, camps and landmarks: +v faces the front door.
  const a=[1,0,-1,0][p.q],b=[0,1,0,-1][p.q]
  return [p.x+a*u+b*v,p.z+a*v-b*u]
}

let addresses
function survey(){
  if(addresses)return addresses
  const list=[],ids=new Set()
  function add(key,type,x,z,place,more={}){
    let id=key+'.'+type
    for(let n=2;ids.has(id);n++)id=key+'.'+type+'.'+n
    if(more.id)id=more.id
    ids.add(id)
    const district=districtAt(x,z)
    list.push({id,type,x:round(x*100)/100,z:round(z*100)/100,q:0,place:place||districtNames[district],district,loot:district,...more})
  }
  for(const [loot,{floor:y,home,rooms}] of Object.entries(town))for(const [key,name,q,spots] of rooms){
    for(const [type,x,z] of spots)add(key,type,x,z,name||home,{q,y,loot,prop:type==='fridge'})
  }
  // The caged pharmacies are the reason to carry bolt cutters inland.
  const cage={id:null,lock:'padlock',prop:true,name:'Pharmacy cage',rolls:[3,4],always:['med','med','purifyTab']}
  add('clinic','medCabinet',177.1,-138.4,'Mill Creek Clinic',{...cage,id:'clinic.pharmacy',y:19.16})
  add('ridgeclinic','medCabinet',457,92.9,'Pine Ridge Clinic',{...cage,id:'ridgeclinic.pharmacy',y:35.16,q:2})
  add('wharf','toolbox',-200.8,-213.4,'Port Wharf warehouse',{y:5.16,q:1,prop:true})
  // The gap between the two boxes, under the wharf gantry.
  add('wharf','shippingContainer',-181.67,-214.1,'Port Wharf',{id:'wharf.03',name:'Container 03',y:5.12,lock:'padlock'})
  add('wharf','shippingContainer',-181.67,-205.9,'Port Wharf',{id:'wharf.04',name:'Container 04',y:5.12,q:2,lock:'padlock'})

  add('pier','baitLocker',-304.4,161.7,'Pier 7 Bait House',{id:'bait.locker',y:.72,prop:true})
  add('pier','cabinet',-307,161.7,'Pier 7 Bait House',{id:'bait.counter',y:.72,only:['salt','bottle']})
  add('arcade','shelf',-220.95,97.2,'Pier 7 arcade',{y:4.51,q:3})
  add('tickets','drawer',-220.95,111.2,'Pier 7 ticket booth',{y:4.51,q:3})
  add('rings','crate',-220.95,120.2,'Pier 7 ring toss',{y:4.51,q:3})
  add('stand','cabinet',-220.95,157.2,'Pier 7 chowder stand',{y:4.51,q:3,only:['salt','bottle']})
  add('hire','baitLocker',-220.95,163.2,'Pier 7 tackle hire',{y:4.51,q:3})
  // On the platform of the rescue station, above the sand.
  add('rescue','locker',-240.9,157,'Pier 7 rescue station',{up:2.93,q:3,prop:true})

  for(const [i,[x,z,q,burned]] of WRECKS.entries()){
    const p={x,z,q},at=districtAt(x,z)
    const y={port:5,creek:19,mill:19,ridge:35}[at],[tx,tz]=turn(p,0,-1.7),[gx,gz]=turn(p,-.45,.55)
    const name=burned?'Burned-out wreck':'Abandoned car'
    add('wreck'+i,'wreckTrunk',tx,tz,name,{y,q,loot:'crossroads',...burned&&{rolls:[0,1],only:['metal','wire','parts']}})
    if(!burned)add('wreck'+i,'glovebox',gx,gz,name,{y,q,loot:'crossroads'})
  }
  for(const c of cabins){
    const side=c.id%3===2?4.6:4,ridge=c.x>350,key='cabin'+c.id,name='Ranger cabin '+(c.id+1)
    const more={q:c.q,base:[c.x,c.z],up:.09,loot:ridge?'ridge':'woods'}
    add(key,'drawer',...turn(c,0,-2.3),name,more)
    add(key,'cabinet',...turn(c,-side+1.1,.92),name,more)
    if(c.id%3===1)add(key,'locker',...turn(c,side-1,-.25),name,{...more,prop:true})
    // Lean-to on the far side of the cabin from the firewood.
    if(ridge&&c.id%2)add(key,'crate',...turn(c,-side-.95,.9),name,{q:c.q,lock:'snowdrift',prop:true,name:'Snowed-in shed',rolls:[2,4]})
  }
  for(const [key,x,z] of [['ridge7',468.2,27.2],['ridge1',402.8,65.3],['ridgelodge',488.6,93.7]]){
    add(key,'crate',x,z,'Pine Ridge shed',{id:key+'.shed',lock:'snowdrift',prop:true,name:'Snowed-in shed',rolls:[2,4]})
  }
  for(const [i,p] of posts.entries()){
    const post={...p,q:[0,1,3][i]},id=['E4','C7','H6'][i],name='Outpost '+id
    const more={q:post.q,base:[p.x,p.z],loot:'outpost'}
    add(id,'drawer',...turn(post,.9,-2.2),name,more)
    add(id,'crate',...turn(post,-1.65,-2.717),name,more)
    add(id,'locker',...turn(post,2.731,-.09),name,more)
  }

  const {crossroadsGarage:g,lookoutTower:t,relayBunker:r,driftMine:m,boathouse:b,checkpointBaker:k}=LANDMARKS
  const site=(key,p,type,u,v,more)=>add(key,type,...turn(p,u,v),p.name,{q:p.q,prop:true,...more})
  site('garage',g,'drawer',5,-9,{y:20.68,prop:false})
  site('garage',g,'toolbox',-6,-8,{y:20.68})
  // The mill and the skiff both start on a full can. One is always here.
  site('garage',g,'shelf',-3.6,-9.6,{y:20.68,prop:false,always:['jerrycan']})
  site('garage',g,'locker',1.3,-7,{y:20.68})
  const cab={base:[t.x,t.z],up:10.5,loot:'ridge'}
  site('lookout',t,'drawer',0,-.1,{...cab,prop:false})
  site('lookout',t,'locker',1.45,1.45,cab)
  site('lookout',t,'crate',-3.2,-1.2,cab)
  site('lookout',t,'crate',3.4,-3.7,{id:'lookout.shed',loot:'ridge',lock:'snowdrift',name:'Snowed-in woodbox',rolls:[2,4]})
  // Behind the blast door. The floor climbs into the rock.
  const vault={base:[r.x,r.z],loot:'outpost',seal:'site07Bunker',place:'Site 07-East vault'}
  site('vault',r,'locker',-.9,-1.6,{...vault,up:.83,rolls:[3,4],loot:'ridge',always:['parka','med']})
  site('vault',r,'crate',.9,-1.6,{...vault,up:.83,rolls:[3,4],only:[...loading,'battery','flare','med']})
  site('vault',r,'supplyPod',-.7,-3.2,{...vault,up:1.39})
  site('vault',r,'armoryCage',.7,-3.2,{...vault,up:1.39,always:['rounds','med','gunParts','gunpowder']})
  site('mine',m,'locker',-1.4,-2.6,{y:1.4})
  // Blasting stores, and the bench where somebody mended the crew's guns.
  site('mine',m,'toolbox',1.4,-6.2,{y:1.4,always:['gunpowder']})
  site('mine',m,'crate',-1.3,-11.4,{y:1.4,always:['gunParts']})
  // Behind the cross-cut. Marked `deep` so that no tool the valley has only
  // one of is ever drawn down here, and older runs keep theirs where it was.
  const deep={deep:true,prop:true}
  site('mine',m,'drawer',7.8,-16.5,{...deep,id:'mine.foremanDesk',y:1.4,always:['flare','gunpowder'],name:"Foreman's blasting desk"})
  site('mine',m,'crate',-7.4,-31.5,{...deep,id:'mine.sumpChest',y:.65,loot:'outpost',always:['battery','gunParts','med'],name:'Sump pump chest'})
  site('mine',m,'crate',6.4,-46,{...deep,id:'mine.stopeCache',y:4.2,loot:'outpost',only:TYPES.toolbox.only,always:['brass','flare','rounds'],name:'Stope mezzanine box'})
  site('mine',m,'armoryCage',0,-60.5,{...deep,id:'mine.magazine',y:1.4,lock:'chain',loot:'outpost',rolls:[4,5],
    always:['gunpowder','gunpowder','brass','gunParts','rounds','flare'],name:'Blasting magazine'})
  site('boathouse',b,'drawer',-1.75,-2.6,{y:1.5,prop:false})
  site('boathouse',b,'baitLocker',2.4,-1.5,{y:1.5})
  site('boathouse',b,'locker',2.4,1.9,{y:1.5})
  const tent={base:[k.x,k.z],up:.72}
  site('baker',k,'drawer',1.3,.4,{...tent,prop:false})
  site('baker',k,'locker',-2.2,-3.1,tent)
  site('baker',k,'crate',-2.1,.9,tent)
  add('baker','armoryCage',150,339,k.name,{id:'baker.armory',q:2,lock:'padlock',prop:true})
  // Ranger cabin 29 stands on the crash pin. The debris lies north of it.
  const crash='Chalk-2 Crash Site'
  add('chalk2','supplyPod',-167.1,238.8,crash,{q:1,prop:true})
  add('chalk2','medCabinet',-168.2,237.1,crash,{q:1,prop:true,up:-.7,name:'Aid bag'})
  add('chalk2','locker',-166.3,240.7,crash,{q:1,prop:true})
  for(const [id,x,z] of buried)add('buried','buriedCache',x,z,'Buried cache',{id,loot:'woods',lock:'buried',hidden:true,prop:true})
  return addresses=list
}

const no=(reason,message,needs)=>({ok:false,reason,message,...needs&&{needs}})
const hasTool=(player,id)=>(player?.bag?.count(id)??0)>0
function barred(box,player){
  if(box.hidden)return no('hidden','Nothing here')
  if(box.sealed)return no('sealed','The blast door is shut')
  const lock=!box.opened&&LOCKS[box.lock]
  return lock&&!hasTool(player,lock.tool)?no(box.lock,lock.message,lock.tool):null
}
const report=(player,name,box,radius)=>player?.emit?.(name,{id:box.id,type:box.type,x:box.x,y:box.y,z:box.z,radius})

// Begin rummaging. The caller holds the pose for `duration` seconds and then
// opens the container. A second look at something already open is immediate.
export function startSearch(container,player){
  const bar=barred(container,player)
  if(bar)return bar
  const {time,noise}=TYPES[container.type],duration=container.opened?0:time
  if(duration)report(player,'rummage',container,noise)
  return {ok:true,container,duration,noise:duration?noise:0,startedAt:player?.time??0}
}
export function openContainer(container,player){
  const bar=barred(container,player)
  if(bar)return bar
  const first=!container.opened,lock=first&&LOCKS[container.lock]
  if(lock)report(player,lock.event,container,lock.noise)
  if(first){container.opened=true;container.dirty=true}
  return {ok:true,first,items:container.items,note:readNote(container.note??container.page)}
}
// Nothing refills. Whatever a full pack leaves behind can go back in.
export function takeItem(container,index,count=Infinity){
  const item=container.opened?container.items[index]:null
  if(!item||!(count>=1))return null
  // A firearm's count is its loaded rounds, so it always leaves whole.
  const n=magazines[item.id]?item.count:min(item.count,floor(count))
  if(n===item.count)container.items.splice(index,1)
  else item.count-=n
  container.dirty=true
  return {id:item.id,count:n}
}
export function returnItem(container,{id,count=1}){
  if(!container.opened||!holds(id)||!(count>=(magazines[id]?0:1)))return false
  const had=!magazines[id]&&container.items.find(i=>i.id===id)
  if(had)had.count+=floor(count)
  else container.items.push({id,count:floor(count)})
  container.dirty=true
  return true
}
export const isDepleted=box=>box.opened&&!box.items.length

const whole=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi
const amount=(v,lo,hi,other=lo)=>Number.isFinite(v)?clamp(v,lo,hi):other
const packed=items=>items.map(i=>[i.id,i.count])
// Saves and packets alike may be damaged. Keep only what could be real.
const unpacked=list=>(Array.isArray(list)?list:[]).slice(0,24)
  .filter(row=>Array.isArray(row)&&holds(row[0])&&whole(row[1],magazines[row[0]]?0:1,999)).map(([id,count])=>({id,count}))
const bits=box=>(box.opened?1:0)|(box.hidden?2:0)|(box.sealed?4:0)
function setBits(box,n,items){
  box.opened=!!(n&1);box.hidden=!!(n&2);box.sealed=!!(n&4)
  if(box.opened)box.items=unpacked(items)
}

function allot(seed){
  const tools=new Map()
  for(const {id,homes,types} of SCARCE){
    const random=stream(seed,'tool:'+id)
    for(const loot of homes){
      const open=survey().filter(b=>b.loot===loot&&types.includes(b.type)&&!b.lock&&!b.hidden&&!b.seal&&!b.only&&!b.deep)
      const {id:at}=open[floor(random()*open.length)]
      tools.set(at,[...tools.get(at)??[],id])
    }
  }
  return tools
}

export function createContainers(seed=1,context={}){
  const land=context.land??createLand(),grid=new Map()
  const cell=(x,z)=>floor(x/16)*4096+floor(z/16)
  const pinned=new Map(NOTES.map(n=>[n.at,n.id])),pages=new Map(MINE_NOTES.map(n=>[n.at,n.id]))
  const list=survey().map((spec,index)=>{
    const {base,up=0,y,seal,hidden=false,...rest}=spec,[bx,bz]=base??[spec.x,spec.z]
    const box={name:TYPES[spec.type].name,lock:null,prop:false,...rest,index,
      y:(y??land.height(bx,bz)+up)+TYPES[spec.type].h,tool:LOCKS[spec.lock]?.tool??null,
      note:pinned.get(spec.id)??null,page:pages.get(spec.id)??null,seal:seal??null,hidden,sealed:!!seal,opened:false,items:[],dirty:false}
    const k=cell(box.x,box.z)
    if(!grid.has(k))grid.set(k,[])
    grid.get(k).push(box)
    return box
  })
  const byId=new Map(list.map(b=>[b.id,b]))
  const store={
    list,seed,squadSize:1,
    get:id=>byId.get(id)??null,
    // A new flight, or another seed. Everything is shut and full again.
    reset(next=store.seed,squad=store.squadSize){
      store.seed=next
      for(const [i,b] of list.entries()){
        b.opened=b.dirty=false;b.hidden=!!survey()[i].hidden;b.sealed=!!b.seal
      }
      store.resize(squad)
    },
    // Somebody joined or left. Containers already opened keep their contents.
    resize(squad){
      store.squadSize=clamp(floor(squad)||1,1,4)
      const tools=allot(store.seed)
      for(const b of list)if(!b.opened)b.items=stock(b,store.seed,store.squadSize,tools.get(b.id))
    },
    // The closest visible container in reach. `y` is the player's eye level.
    near(x,z,reach=2.2,y){
      let best=null,score=reach*reach
      for(let i=floor((x-reach)/16);i<=floor((x+reach)/16);i++)for(let j=floor((z-reach)/16);j<=floor((z+reach)/16);j++){
        for(const b of grid.get(i*4096+j)??[]){
          if(b.hidden||y!==undefined&&abs(b.y-y+.9)>1.6)continue
          const d=(b.x-x)**2+(b.z-z)**2
          if(d<score){score=d;best=b}
        }
      }
      return best
    },
    reveal(id){
      const b=byId.get(id)
      if(!b?.hidden)return false
      b.hidden=false;b.dirty=true
      return true
    },
    unseal(seal){for(const b of list)if(b.seal===seal&&b.sealed){b.sealed=false;b.dirty=true}},
    startSearch,openContainer,takeItem,returnItem,
    save(){
      const boxes={}
      for(const [i,b] of list.entries()){
        const before=(survey()[i].hidden?2:0)|(b.seal?4:0)
        if(b.opened)boxes[b.id]=[bits(b),packed(b.items)]
        else if(bits(b)!==before)boxes[b.id]=[bits(b)]
      }
      return {seed:store.seed,squad:store.squadSize,boxes}
    },
    load(data){
      if(!data||!Number.isFinite(data.seed))return false
      store.reset(data.seed,data.squad)
      // Containers added since the run was saved start with their usual stock.
      for(const [id,row] of Object.entries(data.boxes??{})){
        const b=byId.get(id)
        if(b&&Array.isArray(row)&&whole(row[0],0,7))setBits(b,row[0],row[1])
      }
      return true
    },
    // Whole container states, so a repeated or reordered packet does no harm.
    delta(){
      const rows=[]
      for(const b of list)if(b.dirty){b.dirty=false;rows.push(b.opened?[b.index,bits(b),packed(b.items)]:[b.index,bits(b)])}
      return rows.length?rows:null
    },
    apply(rows){
      for(const row of Array.isArray(rows)?rows:[]){
        const b=Array.isArray(row)&&whole(row[0],0,list.length-1)?list[row[0]]:null
        if(b&&whole(row[1],0,7))setBits(b,row[1],row[2])
      }
    }
  }
  store.reset(seed,context.squadSize)
  return store
}

// ----------------------------------------------------------------- notes

const {crossroadsGarage,relayBunker,driftMine,boathouse,checkpointBaker,chalk2Crash,climbingRoutes,skiffLandings}=LANDMARKS
const outposts=[['E4',posts[0]],['C7',posts[1]],['H6',posts[2]]]
const mark=(id,x,z,label,kind)=>({id,x,z,label,kind})
// One entry per place. Two notes about the same spot leave a single pencil
// mark, and the marks for buried caches carry the container's own id.
const marks=Object.fromEntries([
  mark('garage',crossroadsGarage.x,crossroadsGarage.z,'Tidewater Garage','project'),
  mark('wharf04',-181.67,-205.9,'Container 04','container'),
  mark('fjord',144,205,'Fjord pickup','vehicle'),
  mark('skiff',...skiffLandings.pier7,'Pier 7 skiff','project'),
  mark('wharfLanding',...skiffLandings.portWharf,'Wharf landing','landing'),
  mark('headlandLanding',...skiffLandings.northHeadland,'Headland landing','landing'),
  ...outposts.map(([id,p],i)=>mark('relay'+id,p.x,p.z,'Outpost '+['E4','SW','SE'][i],'relay')),
  mark('boathouse',boathouse.x,boathouse.z,'Headland boathouse','landmark'),
  mark('ridgeClinic',460.5,87.1,'Pine Ridge Clinic','container'),
  mark('baker',checkpointBaker.x,checkpointBaker.z,'Checkpoint Baker','landmark'),
  mark('bunker',relayBunker.x,relayBunker.z,'Site 07-East','project'),
  mark('mineSump',driftMine.x-5,driftMine.z-30.5,'Drift No. 2, sump','landmark'),
  mark('mineMagazine',driftMine.x,driftMine.z-60.5,'Drift No. 2, magazine','container'),
  mark('northClimb',...climbingRoutes.northRidgeClimb.bottom,'North face line','climb'),
  mark('shedSpruce',468.2,27.2,'Shed, east side','container'),
  mark('shedLoop',402.8,65.3,'Shed, west loop','container'),
  ...buried.map(([id,x,z],i)=>mark(id,x,z,['Buried tin','Buried drum','Buried case','Powder box'][i],'buried')),
  ...SPRINGS.map(s=>mark('spring.'+s.id,s.x,s.z,s.name,'spring'))
].map(m=>[m.id,m]))
const note=(id,at,style,title,author,date,lines,places,unlocksRecipes)=>
  ({id,at,title,date,author,style,lines,mapMarks:places.map(p=>marks[p]),...unlocksRecipes&&{unlocksRecipes}})

// `at` is the container each page is pinned inside. Recipe ids are those of
// the survival catalog.
export const NOTES=[
  note('halvorsen_order','scales.drawer','workorder','NO. 2 HEAD SAW DOWN','E. Halvorsen','Oct 3',[
    'Drive belt gone, fuel pump split.','Two sets spare parts and one full can to restart.',
    'Tidewater keeps belts. The rest is in Container 04.','Runs 4 planks to the log. Loud. Post a lookout.'],
    ['garage','wharf04'],['repairKit']),
  note('tow_sheet','garage.drawer','handwritten','Tow sheet','Ray, Tidewater','Oct 5',[
    'Fjord pickup, Cedar Bend. Runs fine. Left it there.','Skiff at Pier 7: fuel line. One set of parts, one can.',
    'Our own pump: same parts, plus 2 batteries.','Lift still works if the pump does.'],['fjord','skiff']),
  note('e4_relay_codes','E4.drawer','typewriter','RELAY CHECK, NIGHT 9','Sgt. Okafor, E4','Oct 11',[
    'C7 and H6 silent since 0210.','Each set takes 2 batteries and 1 coil of wire.',
    'Chalk-2 beacon heard once, bearing 213 from E4.','Need a second mast for a fix. Do not walk it blind.'],['relayC7','relayH6']),
  note('harbormaster_log','bait.locker','handwritten','Harbor log','D. Pryce, Pier 7','Oct 6',[
    'Container 04 still chained on the wharf.','Nobody will say who has the bolt cutters.',
    'Good rope and slickers moved to the Headland.','Salted the last trout. Pack every fold.'],['wharf04','boathouse'],['saltedFish']),
  note('clinic_slip','clinic.drawer','handwritten','Transfer slip','Dr. Voss, Mill Creek','Oct 8',[
    'Dressings sent up to Pine Ridge. Theirs is caged too.','What was left went south with the Army, to Baker.',
    'For fever: yarrow, clean cloth, warm resin.'],['ridgeClinic','baker'],['poultice']),
  note('ranger_weather_log','lookout.drawer','handwritten','Lookout log','T. Lindqvist','Oct 14',[
    'Wind NW 30. Sheds in town drifted shut again.','0300: lights on the east rim, then nothing.',
    'Steel door in the rock past the last street.','Out of water. Melting snow, a splash in first.'],['bunker'],['meltSnow']),
  note('miner_tag','mine.locker','handwritten','Brass tag 118','J. Kovac, Drift No. 2','Oct 9',[
    'Moved the powder box out of the wet.','Up the north face by the fixed line.',
    'Twelve paces on from the top anchor. Dig.'],['northClimb','buried.4'],['torch']),
  note('buried_stash_1','cabin15.drawer','clipping','What we could not carry','M.','Oct 7',[
    'Tin box, two feet down.','Northeast of here, short of the next cabin.','Take what you need. Fill it in after.'],['buried.1'],['bandage']),
  note('buried_stash_2','cabin2.drawer','clipping','For Annie','Dad','Oct 4',[
    'Under the roots, due south of this desk.','You know which shovel.','Snare wire is on top. Fist-wide loops.'],['buried.2'],['snare']),
  note('buried_stash_3','cabin6.drawer','clipping','Season cache','W. Teague','Sep 28',[
    'South over the highway, north of the saws.','Hides are worth more than the rifle now.','Hair side in.'],['buried.3'],['hideWrap']),
  note('spring_survey','general.drawer','clipping','County water survey','Mill Creek Public Works','Sep 12',[
    'Four springs flowing. None tested.','Boil, or strain through charcoal and cloth.'],
    SPRINGS.map(s=>'spring.'+s.id),['filterWater']),
  note('chalk2_manifest','chalk2.locker','typewriter','CHALK-2 LOAD LIST','Loadmaster, Chalk-2','Oct 10',[
    'Rifles and dressings for Checkpoint Baker, caged.','Winter issue for Site 07-East, vault.',
    'Vault opens on 3 batteries and spare parts.','Or cut the chain. Nobody left to object.'],['baker','bunker']),
  note('snowed_sheds','ridgegeneral.drawer','handwritten','To whoever has a shovel','Pine Ridge General','Oct 13',[
    'Winter stock is in the sheds, not the shop.','Both doors are under four feet of drift.',
    'Leave the charcoal for the clinic.'],['shedSpruce','shedLoop']),
  note('tide_card','boathouse.drawer','clipping','Skiff tide card','North Headland Boat Club','Sep 20',[
    'Three landings good at any tide.','Keep well off the Port. Stand out past the shoals.','A crossing costs four litres, near enough.'],
    ['skiff','wharfLanding','headlandLanding'])
]
// Three more lie deep in the drift mine. They are kept apart because the
// pages above can all be reached without a tool, and the last of these is
// behind a padlock. A container holds one of them as `page`.
export const MINE_NOTES=[
  note('mine_collapse','mine.foremanDesk','handwritten','LEVEL 2, ALL SHIFTS','R. Maddox, foreman','Oct 8',[
    'Cross-cut is dropping rock. Nobody works past the turntable.','Something prowls the dark when the lamps go out.',
    'Headlamp or flares for every man, no exceptions.','North Magazine stays padlocked. Bolt cutters or nothing.'],['mineMagazine']),
  note('sump_warning','mine.sumpChest','handwritten','Pump log, 2B','I. Sorley, pumps','Oct 9',[
    'Main pump quit at 0340. West gallery is flooding.','There is a pale one in the water. It crawls.',
    'It will not cross a lantern beam. Keep yours on it.','Spare battery and dressings under this lid.'],['mineSump']),
  note('magazine_manifest','mine.magazine','typewriter','MAGAZINE No. 2, STOCK SHEET','Blackpine Drift Co.','Oct 9',[
    'Blasting powder, sealed tins. Brass casings, one case.','Crew rifles, broken down. Loose rounds. Flares.',
    'All counted and locked away before the evacuation.','No key was handed in.'],['mineMagazine'])
]
const noteById=new Map([...NOTES,...MINE_NOTES].map(n=>[n.id,n]))
// A fresh copy, in the form the field journal shows and collects.
export function readNote(id){
  const n=noteById.get(id)
  if(!n)return null
  const {at,...page}=n
  return {...page,lines:[...n.lines],mapMarks:n.mapMarks.map(m=>({...m})),...n.unlocksRecipes&&{unlocksRecipes:[...n.unlocksRecipes]}}
}

// -------------------------------------------------------------- projects

const canLitres=20,planksPerLog=4
export const milling={litresPerMinute:1.2,secondsPerLog:5,planksPerLog,noise:155,tank:40,bed:24}
export const relayReach=300
export const skiffRate={litresPer100m:.6,speed:8,tank:40}
const {x:gx,z:gz}=crossroadsGarage
export const PROJECTS={
  // Clear of the aisle and the stacked crates on the mill floor.
  cedarMill:{name:'Cedar Bend Lumber Mill',x:174.3,z:191.5,needs:{parts:2},litres:canLitres},
  crossroadsPump:{name:'Crossroads Service Station',x:gx-3,z:gz-3,needs:{parts:1,battery:2}},
  outpostRelays:{name:'Outpost Relays',relays:Object.fromEntries(outposts.map(([id,p],i)=>{
    const [x,z]=turn({...p,q:[0,1,3][i]},2.19,-2.2)
    return [id,{name:'Relay '+id,x:round(x*100)/100,z:round(z*100)/100,needs:{battery:2,wire:1}}]
  }))},
  site07Bunker:{name:relayBunker.name,x:relayBunker.x,z:relayBunker.z,needs:{battery:3,parts:1},force:'boltcutters'},
  marinaSkiff:{name:'Pier 7 Outboard Skiff',x:skiffLandings.pier7[0],z:skiffLandings.pier7[1],needs:{parts:1},litres:canLitres}
}
// Where the hull floats. The wharf landing is up on the quay, so the boat
// grounds out on the shingle below it.
export const skiffBerths={pier7:[-275,174],portWharf:[-262,-210],northHeadland:[196,-324]}
const lanes={
  'pier7 portWharf':[[-275,196],[-338,196],[-338,-200]],
  'portWharf northHeadland':[[-300,-250],[-300,-345],[-240,-376],[120,-376],[196,-340]],
  'pier7 northHeadland':[[-275,196],[-338,196],[-338,-200],[-300,-345],[-240,-376],[120,-376],[196,-340]]
}
export function skiffRoute(from,to){
  const there=lanes[from+' '+to],lane=there??lanes[to+' '+from]?.slice().reverse()
  if(!lane)return null
  const points=[skiffBerths[from],...lane,skiffBerths[to]].map(p=>[...p])
  let distance=0
  for(let i=1;i<points.length;i++)distance+=hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1])
  return {points,distance,seconds:distance/skiffRate.speed,litres:distance*skiffRate.litresPer100m/100}
}

function spend(player,id,n){
  const had=min(n,player?.bag?.count(id)??0)
  return had>0?had-player.bag.remove(id,had):0
}
// Survival tracks how full a can is through `drawFuel`. Without it a can in
// the pack counts as full, and only goes in where all of it fits.
function pour(player,room){
  if(!(room>0))return 0
  if(player?.drawFuel)return amount(player.drawFuel(room),0,room)
  return canLitres*spend(player,'jerrycan',floor(room/canLitres+1e-9))
}

export function createProjects(context={}){
  const make=({relays,...p})=>({...p,grid:gridSquare(p.x,p.z),paid:{},restored:false})
  const state={
    cedarMill:{id:'cedarMill',...make(PROJECTS.cedarMill),active:false,fuel:0,logs:0,planks:0,progress:0},
    crossroadsPump:{id:'crossroadsPump',...make(PROJECTS.crossroadsPump),tank:120},
    outpostRelays:{id:'outpostRelays',name:PROJECTS.outpostRelays.name,
      relays:Object.fromEntries(Object.entries(PROJECTS.outpostRelays.relays).map(([id,p])=>[id,{id,...make(p)}])),
      get restored(){return Object.values(this.relays).every(r=>r.restored)}},
    site07Bunker:{id:'site07Bunker',...make(PROJECTS.site07Bunker)},
    marinaSkiff:{id:'marinaSkiff',...make(PROJECTS.marinaSkiff),fuel:0,at:'pier7'}
  }
  const {cedarMill:mill,crossroadsPump:pump,outpostRelays:{relays},site07Bunker:bunker,marinaSkiff:skiff}=state
  const jobs=[mill,pump,...Object.values(relays),bunker,skiff],sky={}
  const find=(id,relay)=>id==='outpostRelays'?Object.hasOwn(relays,relay)&&relays[relay]:Object.hasOwn(state,id)&&state[id]
  const emit=(name,at,more)=>context.emit?.(name,{id:at.id,x:at.x,z:at.z,...more})
  let dirty=false
  const changed=()=>{dirty=true}
  function missing(job,generator){
    const left={}
    if(job.restored)return left
    for(const [id,n] of Object.entries(job.needs)){
      if(id==='battery'&&generator&&job===pump)continue
      const short=n-(job.paid[id]??0)
      if(short>0)left[id]=short
    }
    if(job.litres>job.fuel)left.fuel=job.litres-job.fuel
    return left
  }
  const saved={cedarMill:['active','fuel','logs','planks','progress'],crossroadsPump:['tank'],marinaSkiff:['fuel','at']}

  const projects={
    ...state,
    list:Object.values(state),
    // What is still wanted, as {parts, battery, wire, fuel}. Empty when done.
    missing(id,{relay,generator}={}){
      const job=find(id,relay)
      return job?missing(job,generator):null
    },
    // Hand over whatever helps. Deposits stay, so a squad can share a job.
    restore(id,player,{relay,generator=false}={}){
      const job=find(id,relay),spent={}
      if(!job)return no('unknown','Nothing to repair')
      if(job.restored)return no('done','Already running')
      const forced=!!job.force&&hasTool(player,job.force)
      if(!forced)for(const [item,n] of Object.entries(missing(job,generator))){
        const got=item==='fuel'?pour(player,n):spend(player,item,n)
        if(!(got>0))continue
        spent[item]=got
        if(item==='fuel')job.fuel+=got
        else job.paid[item]=(job.paid[item]??0)+got
      }
      const left=forced?{}:missing(job,generator),restored=!Object.keys(left).length
      if(!restored&&!Object.keys(spent).length)return {...no('missing','Needs more to run'),restored,spent,missing:left}
      changed()
      if(restored){
        job.restored=true
        emit('projectRestored',job,{project:id})
        context.onRestore?.(id,job)
      }
      return {ok:true,restored,forced,spent,missing:left}
    },

    toggleMill(on=!mill.active){
      if(!mill.restored)return no('broken','The saw will not turn')
      if(on&&!(mill.fuel>0))return no('fuel','Out of fuel')
      if(mill.active!==!!on){mill.active=!!on;changed();emit(on?'millStart':'millStop',mill)}
      return {ok:true,active:mill.active}
    },
    refuel(id,player){
      const job=find(id),tank={cedarMill:milling.tank,marinaSkiff:skiffRate.tank}[id]
      if(!tank||!job.restored)return 0
      const litres=pour(player,tank-job.fuel)
      job.fuel+=litres
      if(litres)changed()
      return litres
    },
    // Off the shoulder first, then out of the pack.
    loadLogs(player,count=Infinity){
      if(!mill.restored)return 0
      const want=max(0,min(count,milling.bed-mill.logs)),carried=min(want,player.logs||0)
      if(carried)player.logs-=carried
      const n=carried+spend(player,'log',want-carried)
      mill.logs+=n
      if(n)changed()
      return n
    },
    takePlanks(player,count=Infinity){
      const n=min(count,mill.planks)
      if(!(n>0))return 0
      const taken=n-player.bag.add('wood',n)
      mill.planks-=taken
      if(taken)changed()
      return taken
    },
    // The saw keeps drinking whether or not there is a log on the bed.
    step(dt){
      if(!mill.active||!(dt>0))return
      const burn=milling.litresPerMinute/60,run=min(dt,mill.fuel/burn),dry=run<dt||mill.fuel<=run*burn
      mill.fuel=dry?0:mill.fuel-run*burn
      if(mill.logs){
        const cut=min(mill.logs,floor((mill.progress+run)/milling.secondsPerLog+1e-9))
        mill.progress=max(0,mill.progress+run-cut*milling.secondsPerLog)
        mill.logs-=cut;mill.planks+=cut*milling.planksPerLog
        if(!mill.logs)mill.progress=0
        if(cut)changed()
      }
      if(dry){mill.active=false;changed();emit('millStop',mill,{dry:true})}
    },
    // Standing sources of noise, for the infected to walk towards.
    noises:()=>mill.active?[{id:'sawmill',x:mill.x,z:mill.z,radius:milling.noise}]:[],

    pumpFuel(litres){
      if(!pump.restored||!(litres>0))return 0
      const n=min(litres,pump.tank)
      pump.tank-=n
      if(n)changed()
      return n
    },
    get repairBay(){return pump.restored},
    get canHitch(){return pump.restored},
    repairCost:n=>pump.restored?ceil(n/2):n,

    // What a handheld set picks up here. Each mast adds its own circle and
    // two to four minutes of warning. Site 07 covers the whole valley.
    radioAt(x,z){
      const up=Object.values(relays).filter(r=>r.restored),heard=up.filter(r=>within(r,x,z,relayReach))
      const telemetry=bunker.restored,inRange=telemetry||heard.length>0
      return {inRange,relays:heard.map(r=>r.id),stormLead:telemetry?240:heard.length?60+60*up.length:0,migration:inRange,telemetry}
    },
    // Seconds until the next front reaches the valley, or null if none is due
    // within the warning this set gives.
    stormWarning(time,weatherSeed,x,z){
      const {stormLead}=projects.radioAt(x,z)
      if(!stormLead||weatherAt(time,weatherSeed,sky).rain>.1)return null
      for(let t=5;t<=stormLead;t+=5)if(weatherAt(time+t,weatherSeed,sky).rain>.1)return t
      return null
    },
    // One mast gives a line, two a rough crossing and three a good one.
    beaconFix(){
      const bearings=Object.values(relays).filter(r=>r.restored)
        .map(r=>({relay:r.id,x:r.x,z:r.z,bearing:round(bearingTo(r,chalk2Crash))}))
      const error=[0,0,50,10][bearings.length],snap=v=>round(v/error)*error
      return {bearings,fix:error?{x:snap(chalk2Crash.x),z:snap(chalk2Crash.z),error}:null}
    },
    get vaultOpen(){return bunker.restored},

    sail(to){
      if(!skiff.restored)return no('broken','The motor will not catch')
      const route=skiffRoute(skiff.at,to)
      if(!route)return no('landing','No such landing')
      if(skiff.fuel<route.litres)return {...no('fuel','Not enough fuel for the crossing'),litres:route.litres}
      const from=skiff.at,[x,z]=skiffLandings[to]
      skiff.fuel-=route.litres;skiff.at=to;changed()
      return {ok:true,from,to,arrive:{x,z},...route}
    },

    save(){
      const job=(p,keys=[])=>({restored:p.restored,paid:{...p.paid},...Object.fromEntries(keys.map(k=>[k,p[k]]))})
      return {
        cedarMill:job(mill,saved.cedarMill),crossroadsPump:job(pump,saved.crossroadsPump),
        outpostRelays:Object.fromEntries(Object.values(relays).map(r=>[r.id,job(r)])),
        site07Bunker:job(bunker),marinaSkiff:job(skiff,saved.marinaSkiff)
      }
    },
    load(data={}){
      const fill=(p,d)=>{
        p.restored=!!d?.restored
        p.paid={}
        for(const [id,n] of Object.entries(p.needs))if(whole(d?.paid?.[id],1,n))p.paid[id]=d.paid[id]
      }
      const {cedarMill:m,crossroadsPump:c,outpostRelays:o,site07Bunker:b,marinaSkiff:k}=data??{}
      fill(mill,m);fill(pump,c);fill(bunker,b);fill(skiff,k)
      for(const r of Object.values(relays))fill(r,o?.[r.id])
      mill.fuel=amount(m?.fuel,0,milling.tank)
      mill.logs=floor(amount(m?.logs,0,milling.bed));mill.planks=floor(amount(m?.planks,0,9999))
      mill.progress=amount(m?.progress,0,milling.secondsPerLog)
      mill.active=!!m?.active&&mill.restored&&mill.fuel>0
      pump.tank=amount(c?.tank,0,120,120)
      skiff.fuel=amount(k?.fuel,0,skiffRate.tank)
      skiff.at=Object.hasOwn(skiffLandings,k?.at)?k.at:'pier7'
      dirty=false
      for(const job of jobs)if(job.restored)context.onRestore?.(job.id in relays?'outpostRelays':job.id,job)
    },
    // Everything about the projects is a few hundred bytes. Send it whole on
    // a change. Guests run the same `step`, so fuel does not need a stream.
    delta(){
      if(!dirty)return null
      dirty=false
      return projects.save()
    }
  }
  return projects
}

// --------------------------------------------------------- replenishment

const week=7*dayLength
// Umbrellas, the rescue station and the two beach stairs along the strand.
const strand=[[-244,104],[-240,112],[-246,119],[-242,170],[-245,186],[-240,157],[-239,128],[-239,178]]
export function createReplenish(seed=1){
  return {seed,storm:false,storms:0,drops:0,nextDrop:week*(.93+.14*stream(seed,'drop:0')()),flotsam:[],pods:[],changed:false}
}
function tideLine(land,random,north){
  for(let i=0;i<60;i++){
    const x=north?164+98*random():-248+10*random()
    let z=north?-336:100+86*random()
    if(north){
      // Leave the boathouse trestle clear, then walk in from the water.
      if(abs(x-LANDMARKS.boathouse.x)<6)continue
      while(z<-255&&land.height(x,z)<.5)z++
      if(land.height(x,z)>1.6)continue
    }else if(strand.some(([a,b])=>hypot(x-a,z-b)<2.3))continue
    return {x,z}
  }
  return null
}
function loose(seed,id,type,loot,x,z,q,land,squad){
  const box={id,index:-1,type,name:TYPES[type].name,place:districtNames[districtAt(x,z)],district:districtAt(x,z),loot,x,z,q,
    y:land.height(x,z)+TYPES[type].h,lock:null,tool:null,seal:null,note:null,prop:true,hidden:false,sealed:false,opened:false,dirty:false}
  box.items=stock(box,seed,squad)
  return box
}
const beacon=(x,z,n)=>({code:'DRIFT '+n,grid:gridSquare(x,z),x:round(x/10)*10,z:round(z/10)*10})

// Run by the host alone. Returns what appeared during this step.
// `clear(x,z)` may veto a landing spot, for trees and player-built walls.
export function stepWorldReplenish(state,{time=0,rain=0,prevRain=0,land,squadSize=1,players=[],clear}={}){
  const fresh={flotsam:[],pods:[]}
  // Rain fades over half a minute, so no single step sees it stop. Remember
  // that a storm was on until the sky has actually cleared.
  if(rain>.45||prevRain>.45){if(!state.storm)state.changed=true;state.storm=true}
  if(state.storm&&rain<.1){
    land??=createLand()
    state.storm=false
    const storm=++state.storms,random=stream(state.seed,'storm:'+storm),count=between(random,[3,6])
    // The next high water takes back whatever has lain here for two storms.
    state.flotsam=state.flotsam.filter(f=>f.storm>storm-2&&!isDepleted(f))
    for(let i=0;i<count;i++){
      // Always at least one piece on each shore.
      const at=tideLine(land,random,i===1||i>1&&random()<.35),q=4*random()
      if(!at)continue
      const id='flotsam:'+storm+':'+i,x=round(at.x*100)/100,z=round(at.z*100)/100
      if(random()<.07)fresh.flotsam.push({...loose(state.seed,id,'supplyDrum','headland',x,z,q,land,squadSize),storm})
      else{
        const item={id:draw(flotsamMix,random),count:1}
        if(item.id==='wood')item.count=between(random,[1,3])
        fresh.flotsam.push({id,type:'pickup',x,y:land.height(x,z),z,q,item,storm})
      }
    }
    state.flotsam.push(...fresh.flotsam)
    state.changed=true
  }
  while(time>=state.nextDrop){
    land??=createLand()
    const drop=++state.drops,random=stream(state.seed,'drop:'+drop)
    state.nextDrop+=week*(.93+.14*random())
    let best=null,cover=Infinity
    for(let i=0,found=0;i<500&&found<3;i++){
      const x=round(-160+500*random()),z=round(-215+545*random())
      if(districtAt(x,z)!=='woods'||boundary(x,z)<30||!land.allowTree(x,z,2)||streamGap(x,z)<5)continue
      if(hypot(land.height(x+2,z)-land.height(x-2,z),land.height(x,z+2)-land.height(x,z-2))>1.1)continue
      if(players.some(p=>within(p,x,z,70))||clear&&!clear(x,z))continue
      found++
      const d=land.treeDensity(x,z)
      if(d<cover){cover=d;best=[x,z]}
    }
    if(!best)continue
    const pod={...loose(state.seed,'pod:'+drop,'supplyPod','outpost',...best,4*random(),land,squadSize),beacon:beacon(...best,drop)}
    // Empty pods go quiet, and only the last few beacons still have power.
    state.pods=[...state.pods.filter(p=>!isDepleted(p)),pod].slice(-4)
    fresh.pods.push(pod)
    state.changed=true
  }
  return fresh
}
export function takeFlotsam(state,id){
  const i=state.flotsam.findIndex(f=>f.id===id&&f.item)
  if(i<0)return null
  state.changed=true
  return state.flotsam.splice(i,1)[0].item
}
const place2=v=>round(v*100)/100
export function saveReplenish(s){
  return {seed:s.seed,storm:s.storm,storms:s.storms,drops:s.drops,nextDrop:s.nextDrop,
    flotsam:s.flotsam.map(f=>[f.id,f.x,f.z,place2(f.q),f.storm,f.item?packed([f.item]):null,...f.item?[]:[bits(f),packed(f.items)]]),
    pods:s.pods.map(p=>[p.id,p.x,p.z,place2(p.q),bits(p),packed(p.items)])}
}
export function loadReplenish(data,land){
  const s=createReplenish(Number.isFinite(data?.seed)?data.seed:1)
  s.storm=!!data?.storm
  s.storms=floor(amount(data?.storms,0,1e6));s.drops=floor(amount(data?.drops,0,1e6))
  s.nextDrop=amount(data?.nextDrop,0,1e9,s.nextDrop)
  const sound=row=>Array.isArray(row)&&typeof row[0]==='string'&&row[0].length<32&&row.slice(1,4).every(Number.isFinite)&&abs(row[1])<576&&abs(row[2])<576
  const rows=list=>(Array.isArray(list)?list:[]).filter(sound).slice(0,24)
  if(!rows(data?.flotsam).length&&!rows(data?.pods).length)return s
  land??=createLand()
  function reopen(type,loot,[id,x,z,q],flags,items){
    const box=loose(s.seed,id,type,loot,x,z,q,land,1)
    box.opened=!!(flags&1);box.items=unpacked(items)
    return box
  }
  for(const row of rows(data.flotsam)){
    const [id,x,z,q,storm,item,flags,items]=row,age=floor(amount(storm,0,1e6))
    if(!item)s.flotsam.push({...reopen('supplyDrum','headland',row,flags,items),storm:age})
    else if(unpacked(item).length)s.flotsam.push({id,type:'pickup',x,y:land.height(x,z),z,q,item:unpacked(item)[0],storm:age})
  }
  for(const row of rows(data.pods)){
    const n=Number(row[0].split(':')[1])||0
    s.pods.push({...reopen('supplyPod','outpost',row,row[4],row[5]),beacon:beacon(row[1],row[2],n)})
  }
  return s
}

// ------------------------------------------------------------- the valley

// Everything above as one piece of saved state. The host steps it, sends the
// deltas and settles who got there first. Guests apply them.
export function createWorldContent(seed=1,context={}){
  const land=context.land??createLand()
  const containers=createContainers(seed,{...context,land})
  const projects=createProjects({...context,onRestore(id,job){
    if(id==='site07Bunker')containers.unseal(id)
    context.onRestore?.(id,job)
  }})
  const read=new Set()
  let replenish=createReplenish(seed),unsent=[]
  function learn(id){
    const n=readNote(id)
    if(!n)return null
    if(!read.has(id)){read.add(id);unsent.push(id)}
    for(const m of n.mapMarks)if(m.kind==='buried')containers.reveal(m.id)
    return n
  }
  const world={
    land,containers,projects,notesRead:read,
    get replenish(){return replenish},
    readNote:learn,
    // Found in a container, washed ashore or dropped from the air. Flotsam
    // with an `item` is a loose pickup and needs no search.
    near(x,z,reach=2.2,y){
      let best=containers.near(x,z,reach,y),score=best?hypot(best.x-x,best.z-z):reach
      for(const f of [...replenish.flotsam,...replenish.pods]){
        const d=hypot(f.x-x,f.z-z)
        if(d<score&&(y===undefined||abs(f.y-y+.9)<1.6)){score=d;best=f}
      }
      return best
    },
    pickUp:id=>takeFlotsam(replenish,id),
    open(container,player){
      const result=openContainer(container,player)
      if(result.note)learn(result.note.id)
      return result
    },
    step(dt,{time=0,rain=0,players,clear}={}){
      projects.step(dt)
      const fresh=stepWorldReplenish(replenish,{time,rain,land,squadSize:containers.squadSize,players,clear})
      if(fresh.flotsam.length)context.emit?.('flotsam',{count:fresh.flotsam.length})
      for(const p of fresh.pods)context.emit?.('supplyDrop',p.beacon)
      return fresh
    },
    setSquad:n=>containers.resize(n),
    reset(next=containers.seed,squad=containers.squadSize){
      containers.reset(next,squad);projects.load();read.clear();unsent=[]
      replenish=createReplenish(next)
    },
    save:()=>({v:1,containers:containers.save(),notes:[...read],projects:projects.save(),replenish:saveReplenish(replenish)}),
    load(data){
      if(data?.v!==1||!containers.load(data.containers))return false
      read.clear()
      for(const id of Array.isArray(data.notes)?data.notes:[])if(noteById.has(id))read.add(id)
      projects.load(data.projects)
      replenish=loadReplenish(data.replenish,land)
      world.delta()
      return true
    },
    // Only what changed since the last call, or null. Safe to apply twice.
    delta(){
      const out={},boxes=containers.delta(),work=projects.delta()
      if(boxes)out.c=boxes
      if(work)out.p=work
      if(unsent.length)out.n=unsent
      if(replenish.changed||[...replenish.flotsam,...replenish.pods].some(b=>b.dirty)){
        out.r=saveReplenish(replenish)
        replenish.changed=false
        for(const b of [...replenish.flotsam,...replenish.pods])b.dirty=false
      }
      unsent=[]
      return Object.keys(out).length?out:null
    },
    apply(d){
      if(!d||typeof d!=='object')return
      if(d.p)projects.load(d.p)
      for(const id of Array.isArray(d.n)?d.n:[])if(noteById.has(id))read.add(id)
      if(d.c)containers.apply(d.c)
      if(d.r)replenish=loadReplenish(d.r,land)
    }
  }
  return world
}
