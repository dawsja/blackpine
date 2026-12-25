// The survival valley played through the simulation itself: keys, clocks and
// the same calls the game makes, on the real terrain.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {Expedition,SpatialGrid,squad,startData,readPlayer,writePlayer} from './helpers/coop-squad.mjs'
import {playerSize} from '../src/wild/coop-wire.js'
import {createBindings,createControls} from '../src/wild/bindings.js'
import {readAnimals} from '../src/wild/animal-model.js'
import {createLand,cabins as sites} from '../src/wild/land.js'
import {createWorldContent,LANDMARKS,milling,readNote} from '../src/wild/world-content.js'
import {dayLength} from '../src/wild/weather.js'
import {snowCover} from '../src/wild/winter.js'
import {fuelCarried} from '../src/wild/inventory.js'
import {survivalGoods} from '../src/wild/survival-catalog.js'
import {SURVIVAL_ITEM_IDS} from '../src/wild/models/survival-items.js'

const {createInfected}=await import('../src/wild/infected.js')
const {createSupplies}=await import('../src/wild/supplies.js')
const {createFleet}=await import('../src/wild/fleet.js')
const {createWildlife,cutTime}=await import('../src/wild/wildlife.js')
const {hingedDoor}=await import('../src/wild/urban-doors.js')
const {restore,snapshot,squadSnapshot}=await import('../src/wild/run-save.js')
const terrain=createLand(),mat=new T.MeshStandardMaterial()
const models=await readAnimals(readFileSync(new URL('../src/wild/models/wildlife.bin',import.meta.url)))
const {hypot,atan2,abs}=Math
const hour=s=>(8.25+s.time*24/dayLength)%24
const json=x=>JSON.parse(JSON.stringify(x))
const near=(a,b,by=1e-6)=>assert.ok(abs(a-b)<=by,a+' is not '+b)
const clear={rain:0,day:1,night:0,cloud:0,wind:.1,flash:0},pouring={rain:.9,day:.4,night:0,cloud:1,wind:.4,flash:0}
const night={rain:0,day:0,night:1,cloud:.4,wind:.5,flash:0}

// One cabin, a street of ten vehicles, thirty loose finds, the infected and
// everything in the containers. Only the meshes are left out.
function wild({mode='survival',seed=7,deer=[]}={}){
  const space=new SpatialGrid(),scene=new T.Scene(),events=[]
  const land=Object.assign(Object.create(terrain),{decks:space})
  const s=new Expedition(land,space,(name,hit)=>{
    events.push([name,hit])
    if(name==='zombieAttack')s.wound(hit.amount)
  },{worldMode:mode})
  const {x,z}=sites[0],y=terrain.height(x,z),door=hingedDoor(scene,space,mat,{x,y:y+.08,z:z+4,width:1.34})
  const cabin={id:0,x,y,z,halfX:4,halfZ:3.36,doors:[door],door,name:'Cabin 01',stash:null,cabin:1}
  s.doors=[door]
  s.shelters={buildings:[cabin],inside:p=>abs(p.x-x)<4&&abs(p.z-z)<4&&abs(p.y-y-1.68)<2?cabin:undefined,
    reset(){cabin.stash=null;door.reset()}}
  const model=(scene,kind)=>{const root=new T.Group(),wheel=new T.Group();root.name=kind??'jeep';root.add(wheel);scene.add(root);return {root,wheel,update(){}}}
  const hand=()=>new T.Group()
  s.fleet=createFleet(scene,land,space,{model,hands:{holdL:hand(),holdR:hand()},mats:{cloth:mat,leather:mat,plastic:mat,rubber:mat,metal:mat}})
  const spots=Array.from({length:30},(_,i)=>({x:i*3-40,y:terrain.height(i*3-40,-60)+.9,z:-60}))
  const porch={x:x+20,z,door:{nx:0,nz:1,height:2,y}}
  s.supplies=createSupplies(scene,land,space,{doors:[door],loot:spots,footprints:[],mat},{houses:[porch],loot:[]})
  s.infected=createInfected(scene,land,space,(...a)=>s.emit(...a),undefined,{mode,seed})
  s.worldContent=createWorldContent(seed,{land,emit:(...a)=>s.emit(...a)})
  if(deer.length)s.wildlife=createWildlife(s,{models,sites:deer})
  s.weather={...clear}
  const world={state:s,restart(loot){s.infected.reset();door.reset();s.supplies.reset(loot);s.reset();s.fleet.reset()}}
  s.setWorldMode(mode)
  world.restart(seed)
  // Everybody else is far away unless a test wants them.
  for(const a of s.infected.actors)Object.assign(a,{x:560,z:-480,homeX:560,homeZ:-480,startX:560,startZ:-480,targetX:560,targetZ:-480})
  const stand=(x,z,yaw=0,pitch=0)=>{
    Object.assign(s,{phase:'ground',x,z,y:terrain.height(x,z)+1.68,vx:0,vy:0,vz:0,grounded:true,altitude:0,draw:1,yaw,pitch,swimming:false,swimBlend:0})
    s.snapRender()
  }
  // In front of something, looking at it from a metre away.
  const face=(p,gap=1.1)=>{
    stand(p.x,p.z+gap)
    if(p.y!==undefined)s.y=p.y+.79
    s.pitch=p.y===undefined?-.5:atan2(p.y-s.y,gap)
    s.snapRender()
  }
  const use=(shift=false)=>{
    if(shift)s.keys.add('ShiftLeft')
    s.press('KeyE');s.keys.delete('KeyE');s.keys.delete('ShiftLeft')
  }
  // Only what is drawn can be hit, so take a frame first.
  const look=()=>{
    const camera=new T.PerspectiveCamera(75,1.6,.1,900)
    camera.position.set(s.x,s.y,s.z);camera.rotation.set(s.pitch,s.yaw,0,'YXZ');camera.updateMatrixWorld()
    s.infected.update(s,camera,'ultra')
  }
  const heard=name=>events.filter(([e])=>e===name).length
  return {s,world,cabin,events,heard,stand,face,use,look}
}
// Keep standing still while a job in the hands is done. Terrain is not level.
function finish(s,limit=12){
  for(let t=0;t<limit&&(s.searchState||s.chore);t+=.1)s.step(.1)
  assert.ok(!s.searchState&&!s.chore,'still busy')
}
function craft(s,id){
  s.press('KeyK')
  for(let i=0;i<12&&s.mapProgress<.96;i++)s.step(.1)
  assert.ok(s.crafting.open,'the crafting page is open')
  s.crafting.select(id)
  assert.equal(s.crafting.status(),'ready',id)
  s.crafting.press('Enter')
  for(let i=0;i<90&&s.crafting.progress!==null;i++)s.step(.1)
  s.paper.close()
  for(let i=0;i<20&&s.mapProgress>0;i++)s.step(.1)
}
// Calm hours are long. Skip the body and the infected and only pass time.
const later=(s,seconds)=>{s.time+=seconds;s.survived+=seconds}

// ---- Pace ----
test('Survival drains hunger and thirst far more slowly, and a classic run is untouched',()=>{
  const rate=mode=>{
    const {s,stand}=wild({mode});stand(66,-64)
    s.step(60)
    return [100-s.hunger,100-s.hydration]
  }
  const [h,w]=rate('survival'),[hunger,thirst]=rate('classic')
  assert.ok(h>0&&w>0)
  assert.ok(h<hunger*.8&&w<thirst*.62,[h,hunger,w,thirst].join())
  const plain=new Expedition({height:()=>2},new SpatialGrid())
  assert.equal(plain.worldMode,'classic');assert.equal(plain.hard,false);assert.equal(plain.survival.survivalMode,false)
  assert.equal(plain.setWorldMode('survival'),'survival');assert.equal(plain.survival.survivalMode,true)
})

test('No waves come in the first day of survival, and the first migration is announced long before it arrives',()=>{
  const {s,events,stand}=wild(),old=wild({mode:'classic'})
  stand(66,-64);old.stand(66,-64)
  old.s.step(70);assert.equal(old.heard('horde'),1)
  s.step(140)
  assert.equal(events.filter(([e])=>e==='horde').length,0);assert.equal(s.infected.horde.wave,0);assert.ok(!s.infected.horde.active)
  const eco=s.ecology,due=eco.nextMigrationAt
  assert.equal(eco,s.infected.ecology)
  assert.ok(due>3*dayLength&&due<5*dayLength,'in '+due/dayLength+' days')
  later(s,due-s.survived-130)
  let warned=null
  for(let i=0;i<400&&eco.activeMigration(s)?.phase!=='transit';i++){
    s.step(1);s.health=s.hunger=s.hydration=100
    if(!warned&&eco.activeMigration(s)?.phase==='warning')warned=s.survived
  }
  s.step(2)
  const pack=eco.activeMigration(s)
  assert.equal(pack?.phase,'transit');assert.ok(warned!==null&&s.survived-warned>60,'a minute at least to get out of the way')
  assert.ok(events.some(([e,m])=>e==='migration'&&m.phase==='warning'))
  assert.ok(s.infected.actors.some(a=>a.migrant!=null),'the pack is made of real infected')
})

test('Shelves stay empty in survival. A classic run still refills them behind your back',()=>{
  for(const mode of ['survival','classic']){
    const {s,stand}=wild({mode}),p=s.supplies.items[3]
    s.supplies.put(p,null,1);assert.equal(p.item,null)
    stand(300,-60);later(s,600);s.supplies.update(s)
    assert.equal(p.item===null,mode==='survival',mode)
  }
  // Taking something from a shelf leaves the same record in either mode.
  const {s,stand,use}=wild(),p=s.supplies.items.find(p=>p.item?.id==='food')
  stand(p.x,p.z+.9);s.pitch=atan2(p.y-s.y,.9)
  use();assert.equal(p.item,null);assert.ok(s.bag.count('food')>0)
  stand(300,-60);later(s,3000);s.supplies.update(s);assert.equal(p.item,null)
})

// ---- Body ----
test('Rain soaks a survivor, an oilskin keeps most of it off and a lit cabin stove dries them again',()=>{
  const soak=coat=>{
    const {s,stand}=wild();stand(66,-64)
    if(coat){s.bag.add('oilskin',1);assert.ok(s.useItem('oilskin'));assert.equal(s.survival.wornOuter,'oilskin')}
    s.weather=pouring;s.step(30)
    return s.survival.wetness
  }
  const wet=soak(false),dry=soak(true)
  assert.ok(wet>.3);assert.ok(dry<wet*.35,dry+' / '+wet)

  const {s,cabin,stand,use,heard}=wild()
  s.weather=pouring;s.survival.wetness=.9;s.bag.add('stick',3)
  const at=s.stoveOf(cabin)
  stand(at.x,at.z+1.2);s.pitch=-.6
  assert.equal(s.home(),cabin);assert.equal(s.cabinStove,null)
  assert.match(s.worldPrompt(),/Light stove with/)
  use()
  assert.equal(heard('fireIgnite'),1);assert.ok(s.cabinStove.lit);assert.equal(s.bag.count('stick'),2)
  assert.ok(s.craftContext().nearFire&&s.craftContext().nearWorkbench)
  s.step(30)
  assert.ok(s.survival.wetness<.05,'dry after half a minute: '+s.survival.wetness)
  // It burns down by itself and has to be fed.
  s.stoves.get(cabin.id).fuel=.5;s.step(1)
  assert.equal(s.cabinStove,null)
})

test('Pine Ridge snow chills to the bone, and a parka holds it off',()=>{
  const {x,z}=LANDMARKS.lookoutTower
  assert.ok(snowCover(x+12,z)>.6)
  const freeze=coat=>{
    const {s,stand}=wild();stand(x+12,z)
    if(coat){s.bag.add('parka',1);s.useItem('parka')}
    s.weather=night;s.step(230)
    return s
  }
  const bare=freeze(false),warm=freeze(true)
  assert.ok(bare.survival.cold>.6,'cold '+bare.survival.cold)
  assert.ok(warm.survival.cold<bare.survival.cold*.65,warm.survival.cold+' / '+bare.survival.cold)
  assert.equal(warm.health,100)
  assert.ok(bare.condition.aimSway>warm.condition.aimSway,'cold hands')
  bare.step(90);assert.ok(bare.health<100,'and in the end it kills');assert.equal(warm.phase,'ground')
  // Dropping the coat takes it off.
  warm.bag.remove('parka',1);warm.step(.5);assert.equal(warm.survival.wornOuter,null)
})

// ---- Food and water ----
test('A stove, a pot and a rope make cooked meat, jerky and safe water. Raw meat makes ill and a poultice settles it',()=>{
  const {s,cabin,stand,use,heard}=wild(),at=s.stoveOf(cabin)
  s.bag=(b=>{b.resize?.(30);return b})(s.bag)
  for(const [id,n] of [['stick',1],['venison',3],['cookpot',1],['rope',1],['dirtyWater',2]])s.bag.add(id,n)
  stand(at.x,at.z+1.2);s.pitch=-.6
  s.step(1.2)
  for(const id of ['cookVenison','boilWater','jerky'])assert.ok(s.survival.discovered.has(id),id+' was sketched')
  s.hunger=s.hydration=40
  assert.equal(s.crafting.status('cookVenison'),'fire')
  use();assert.ok(s.cabinStove)
  craft(s,'cookVenison');craft(s,'jerky');craft(s,'boilWater')
  assert.ok(heard('meatSizzle')&&heard('potBoil'))
  assert.deepEqual(['venison','cookedVenison','jerky','dirtyWater','cleanWater','cookpot','rope'].map(id=>s.bag.count(id)),[1,1,1,1,1,1,1])

  const before=s.hunger
  s.press('Digit6');assert.equal(s.bag.count('cookedVenison'),0);near(s.hunger,Math.min(100,before+survivalGoods.cookedVenison.nutrition),.01)
  assert.ok(s.survival.warmthBuff>0);assert.equal(s.survival.sickness,0)
  s.press('Digit7');assert.equal(s.bag.count('cleanWater'),0);assert.equal(s.bag.count('bottle'),1,'the bottle is kept')
  s.hunger=30
  s.consume('venison');const {sickness}=s.survival;assert.ok(sickness>0);assert.match(s.message,/stay down/)
  s.hydration=30;s.consume('dirtyWater');assert.ok(s.survival.sickness>sickness)
  s.bag.add('poultice',1);assert.ok(s.consume('poultice'));assert.equal(s.survival.sickness,0)
  // Jerky keeps. Raw meat does not.
  s.bag.add('venison',2);s.step(1.1)
  s.time+=dayLength*3;s.step(1.1)
  assert.equal(s.bag.count('venison'),0);assert.equal(s.bag.count('jerky'),1)
})

test('Snow melts over a fire on the ridge, and the creek fills bottles with water to boil',()=>{
  const {s,stand,use}=wild(),{x,z}=LANDMARKS.lookoutTower
  s.build={activeEmitters:()=>({fires:[{x:x+12,y:terrain.height(x+12,z-1),z:z-1}],generators:[],floodlights:[]}),step(){},use:()=>false,press:()=>false,active:false,nearStore:()=>null,reset(){},storage:()=>[]}
  s.bag.add('cookpot',1);stand(x+12,z);s.step(1.2)
  assert.ok(s.survival.discovered.has('meltSnow'))
  s.pitch=-.5;assert.match(s.worldPrompt(),/Melt snow/)
  use();assert.ok(s.chore);finish(s);assert.equal(s.bag.count('cleanWater'),1)

  s.build=undefined
  const [cx,cz]=LANDMARKS.millCreekStream[4];stand(cx,cz);s.pitch=-.6
  s.bag.add('bottle',2)
  assert.match(s.worldPrompt(),/Fill bottles/)
  use();assert.equal(s.bag.count('dirtyWater'),2);assert.equal(s.bag.count('bottle'),0)
})

// ---- Bow and flares ----
function quarry(s,dz){
  const a=s.infected.actors[0]
  Object.assign(a,{alive:true,health:100,x:s.x,z:s.z-dz,yaw:Math.PI,alert:0,pursuit:false,noise:null,migrant:null,routeAt:0,fall:0,speed:0,huntUntil:0})
  a.y=terrain.height(a.x,a.z);a.homeX=a.targetX=a.x;a.homeZ=a.targetZ=a.z
  return a
}
const aim=(s,x,y,z)=>{s.yaw=atan2(s.x-x,s.z-z);s.pitch=atan2(y-s.y,hypot(x-s.x,z-s.z))}

test('An arrow drops an infected without waking the next one, and can be pulled out and used again',()=>{
  const {s,stand,use,look,heard,events}=wild();stand(66,-64)
  s.bag.add('bow',1);s.bag.add('arrow',2)
  assert.ok(s.useItem('bow'));assert.ok(s.bow);s.step(1)
  const a=quarry(s,9),other=s.infected.actors[1]
  a.yaw=0
  Object.assign(other,{alive:true,x:a.x+16,z:a.z-8,yaw:0,alert:0,noise:null});other.y=terrain.height(other.x,other.z)
  aim(s,a.x,a.y+1.05*a.scale,a.z)
  const loud=[],emit=s.ecology.emitNoise
  s.ecology.emitNoise=(...n)=>{loud.push(n);return emit(...n)}
  s.trigger=s.tap=true
  for(let t=0;t<2&&!s.arrows.length;t+=.05){
    s.step(.05);s.tap=false
    aim(s,a.x,a.y+1.05*a.scale,a.z);look()
    if(s.pull===1)s.trigger=false
  }
  assert.equal(heard('bowDraw'),1);assert.equal(heard('bowRelease'),1);assert.equal(s.bag.count('arrow'),1)
  assert.equal(events.filter(([e])=>e==='shot').length,0)
  assert.ok(a.health<=100-68||!a.alive,'hit for '+(100-a.health))
  assert.ok(loud.some(([k])=>k==='bowShot'));assert.ok(!loud.some(([k])=>/Shot$/.test(k)&&k!=='bowShot'))
  const shot=s.ecology.noises.find(n=>n.kind==='bowShot');assert.ok(!shot||shot.radius<=10.5)
  s.ecology.emitNoise=emit
  s.step(1);assert.ok(!(other.alert>0),'nobody else heard it')
  // The arrow lies where it struck.
  const [stuck]=s.supplies.dropped;assert.equal(stuck.item.id,'arrow')
  a.x=a.z=500
  stand(stuck.x,stuck.z+.8);s.pitch=-1.05;use()
  assert.equal(s.bag.count('arrow'),2);assert.equal(s.supplies.dropped.length,0)
})

test('A head shot always kills, and one arrow is enough for a deer',()=>{
  const {s,stand}=wild({deer:[{deer:true,homeX:66,homeZ:-74}]});stand(66,-64)
  s.bag.add('bow',1);s.bag.add('arrow',4);s.readyBow()
  const a=quarry(s,6),hit={object:a,x:a.x,y:a.y+1.7,z:a.z,head:true,distance:6,normal:{x:0,y:0,z:1},direction:{x:0,y:0,z:-1}}
  const {trace}=s.infected
  s.infected.trace=()=>hit;s.loose();s.infected.trace=trace
  assert.equal(a.alive,false)
  const buck=s.wildlife.actors[0];Object.assign(buck,{x:s.x,z:s.z-8,homeX:s.x,homeZ:s.z-8});buck.y=terrain.height(buck.x,buck.z)
  const body={object:buck,x:buck.x,y:buck.y+.8,z:buck.z,distance:8,normal:{x:0,y:0,z:1},direction:{x:0,y:0,z:-1}}
  const look=s.wildlife.trace
  s.wildlife.trace=()=>body;s.loose();s.wildlife.trace=look
  assert.equal(buck.alive,false);assert.equal(s.bag.count('arrow'),2)
})

test('A thrown flare draws the infected away from somebody who keeps still in the dark',()=>{
  const {s,stand,heard}=wild();stand(66,-64)
  s.weather=night;s.crouch=1;s.keys.add('KeyC')
  const a=quarry(s,24);a.yaw=Math.PI
  s.step(2);assert.ok(!(a.alert>0),'it has not noticed anyone')
  s.bag.add('flare',2);s.yaw=-Math.PI/2;s.pitch=.35
  assert.ok(s.useItem('flare'));assert.equal(s.bag.count('flare'),1)
  assert.equal(heard('flareStrike'),1);assert.equal(s.activeFlares.length,1)
  const [f]=s.activeFlares
  const gap=()=>hypot(a.x-f.x,a.z-f.z)
  s.step(3);const from=gap()
  s.step(9)
  assert.ok(hypot(f.x-s.x,f.z-s.z)>8,'thrown clear')
  assert.ok(gap()<from-4,'walks to the flame: '+from+' to '+gap());assert.ok(!a.prey||a.targetX!==s.x)
  assert.ok(hypot(a.targetX-f.x,a.targetZ-f.z)<3)
  assert.equal(s.health,100)
  f.left=.01;s.step(.1);assert.equal(s.activeFlares.length,0)
})

// ---- Containers and notes ----
test('A padlock wants bolt cutters, buried tins want a shovel, and what is taken stays taken',()=>{
  const {s,face,use,heard}=wild(),{containers}=s.worldContent,cage=containers.get('clinic.pharmacy')
  face(cage)
  assert.match(s.worldPrompt(),/Pharmacy|Cabinet|bolt/i)
  use();assert.ok(!s.searchState&&!cage.opened);assert.match(s.message,/bolt cutters/i)
  s.bag.add('boltcutters',1)
  assert.match(s.worldPrompt(),/Cut the padlock/)
  use();assert.ok(s.searchState);assert.match(s.worldPrompt(),/Cutting.*%/)
  // Stepping back gives it up.
  const {x}=s;s.x+=1;s.step(.1);assert.ok(!s.searchState&&!cage.opened);s.x=x;face(cage)
  use();finish(s);assert.ok(cage.opened);assert.equal(heard('cutLock'),1);assert.equal(s.bag.count('boltcutters'),1)
  const had=cage.items.map(i=>({...i}));assert.ok(had.length)
  s.bag.resize?.(30)
  assert.match(s.worldPrompt(),/Take/);use(true)
  assert.equal(cage.items.length,0);for(const {id,count} of had)if(survivalGoods[id])assert.ok(s.bag.count(id)>=count,id)
  later(s,dayLength*2);s.step(1);assert.equal(cage.items.length,0)
  assert.match(s.worldPrompt(),/Empty|^$/)

  const tin=containers.get('buried.1')
  face(tin);assert.doesNotMatch(s.worldPrompt(),/Dig/,'nobody knows of it yet')
  s.worldContent.readNote('buried_stash_1');assert.ok(!tin.hidden)
  assert.match(s.worldPrompt(),/shovel/i);use();assert.ok(!tin.opened)
  s.bag.add('shovel',1);assert.match(s.worldPrompt(),/Dig up/)
  use();finish(s);assert.ok(tin.opened);assert.equal(heard('dig'),1);assert.ok(tin.items.length)
})

test('Something lying on a cabinet does not keep the drawer below it shut',()=>{
  const {s,face}=wild(),drawer=s.worldContent.containers.get('general.drawer')
  s.slots[1]='shotgun'
  const gun=s.supplies.leave({x:drawer.x+.03,y:drawer.y+.27,z:drawer.z},{id:'shotgun',count:3})
  face(drawer);assert.equal(s.worldFocus()?.container,drawer)
  s.pitch=atan2(gun.y-s.y,1.1);assert.equal(s.worldFocus(),null);assert.equal(s.supplies.focus(s),gun)
  s.pitch=0;assert.equal(s.worldFocus(),null,'the gun is nearer to a level gaze')
})

test('A note found in a drawer goes in the journal, is pencilled onto the map and teaches its recipe',()=>{
  const {s,face,use}=wild(),drawer=s.worldContent.containers.get('clinic.drawer'),page=readNote('clinic_slip')
  assert.ok(!s.survival.discovered.has('poultice'))
  face(drawer);use();finish(s)
  assert.ok(drawer.opened);assert.ok(s.survival.notesRead.has('clinic_slip'))
  s.step(1.5)
  assert.ok(s.notePage.open);assert.equal(s.notePage.activeNote.id,'clinic_slip')
  assert.equal(s.survival.mapMarks.length,0)
  s.press('KeyE');s.keys.delete('KeyE')
  assert.deepEqual(s.survival.mapMarks.map(m=>[m.x,m.z]),page.mapMarks.map(m=>[m.x,m.z]))
  s.press('KeyE');s.keys.delete('KeyE');s.step(1.5);assert.ok(!s.notePage.open,'the second press folds it away')
  assert.ok(s.survival.discovered.has('poultice'))
  s.useItem('note');s.step(1.5);assert.ok(s.notePage.open)
})

test('N unfolds the journal at the newest page and folds it away again, only on foot',()=>{
  const {s,stand}=wild(),controls=createControls(createBindings()),tap=code=>controls.tap(s,code)
  stand(66,-64);tap('KeyN')
  assert.equal(s.notePage.activeNote.id,'dropBriefing');assert.ok(s.notePage.open)
  tap('KeyN');s.step(1.2)
  s.shareNotes(['clinic_slip','buried_stash_1'])
  tap('KeyN');s.step(1.2)
  assert.ok(s.notePage.open);assert.equal(s.notePage.activeNote.id,'buried_stash_1')
  // Any key for the next weapon turns a page while the journal is up.
  s.cycle(-1);assert.equal(s.notePage.activeNote.id,'clinic_slip')
  tap('KeyN');s.step(.1);assert.ok(!s.notePage.open&&s.notePage.visible)
  tap('KeyN');assert.ok(s.notePage.open);assert.equal(s.notePage.activeNote.id,'clinic_slip','the page it was folding')
  tap('KeyN');s.step(1.2);assert.ok(!s.notePage.visible&&!s.mapProgress)
  // The crafting guide and the journal trade places in the same hands.
  tap('KeyK');s.step(1.2);assert.ok(s.crafting.open)
  tap('KeyN');s.step(1.6);assert.ok(s.notePage.open&&!s.crafting.visible);assert.equal(s.notePage.activeNote.id,'buried_stash_1')
  // The squad can tell which of the four sheets it is.
  const bytes=writePlayer(s,1,5),seen=readPlayer(bytes)
  assert.equal(bytes.length,playerSize);assert.ok(seen.reading&&seen.mapOpen&&!seen.plans&&!seen.crafting&&!seen.climbing)
  tap('KeyN');s.step(1.2);assert.ok(!readPlayer(writePlayer(s,1,6),seen).reading)
  s.swimming=true;tap('KeyN');assert.ok(!s.mapOpen);s.swimming=false
  const jeep=s.fleet.cars[0];stand(jeep.x-1.7,jeep.z);s.fleet.board(s,jeep,0);tap('KeyN');s.step(.2);assert.ok(!s.mapOpen)
  assert.equal(s.keys.size,0)
})

// ---- Machines ----
test('F sounds the horn from the driver\'s seat alone and is heard ninety-five metres away',()=>{
  const {s,heard,stand}=wild(),controls=createControls(createBindings()),jeep=s.fleet.cars[0]
  stand(jeep.x-1.7,jeep.z);controls.tap(s,'KeyF');assert.equal(heard('carHorn'),0)
  s.fleet.board(s,jeep,0);s.step(.1)
  const {battery}=jeep
  controls.tap(s,'KeyF')
  assert.equal(heard('carHorn'),1);assert.ok(jeep.horn>.9&&jeep.battery<battery)
  const noise=s.ecology.noises.find(n=>n.kind==='carHorn');assert.equal(noise.radius,95);near(noise.x,jeep.x,.1)
  assert.equal(s.vehicle,jeep);assert.ok(!s.keys.has('Horn'))
  s.seat=1;s.press('Horn');assert.equal(heard('carHorn'),1,'a passenger cannot reach it')
  s.seat=0;jeep.battery=0;s.press('Horn');assert.equal(heard('carHorn'),1)
})

test('A workbench mends the worst vehicle beside it with spare parts, and otherwise leaves it to the guide',()=>{
  const {s,stand,heard}=wild(),[a,b]=s.fleet.cars
  s.fleet.rest(a,66,-60,0);s.fleet.rest(b,70,-64,0);stand(66,-64)
  Object.assign(a,{health:.8});Object.assign(b,{health:.3})
  assert.equal(s.repairTools(),false);assert.match(s.message,/30%.*Needs spare parts/)
  s.bag.add('parts',3)
  assert.ok(s.repairTools());near(b.health,.8);assert.equal(s.bag.count('parts'),2);assert.equal(heard('wrenchRepair'),1)
  assert.ok(s.repairTools()&&s.repairTools());assert.deepEqual([a.health,b.health],[1,1]);assert.equal(s.bag.count('parts'),0)
  s.bag.add('parts',1);assert.equal(s.repairTools(),false);assert.equal(s.bag.count('parts'),1)
  a.health=.4;stand(66,-50);assert.equal(s.repairTools(),false,'out of reach')
})

test('Changing the rules of the valley reaches the body, the infected and the vehicles',()=>{
  const {s}=wild({mode:'classic'}),state=()=>[s.survival.survivalMode,s.ecology.mode,s.fleet.worldMode,s.fleet.cars[0].consumeFuel]
  assert.deepEqual(state(),[false,'classic','classic',false])
  s.setWorldMode('survival');assert.deepEqual(state(),[true,'survival','survival',true])
  // Said again it must not empty or fill any tank.
  s.fleet.cars[0].fuel=.77;s.setWorldMode('survival');assert.equal(s.fleet.cars[0].fuel,.77)
  s.setWorldMode('classic');assert.deepEqual(state(),[false,'classic','classic',false])
})

test('Cedar Bend Mill is repaired with parts and fuel, saws a log into four planks and is heard across the valley',()=>{
  const {s,stand,use,heard}=wild(),{cedarMill:m}=s.worldContent.projects
  const here=()=>{stand(m.x,m.z+1.6);s.pitch=-.4}
  here();assert.match(s.worldPrompt(),/Needs/)
  use();assert.ok(!s.chore&&!m.restored)
  s.bag.resize?.(30)
  s.bag.add('parts',1);use();finish(s);assert.equal(m.paid.parts,1);assert.ok(!m.restored,'a part payment is kept')
  s.bag.add('parts',3);s.bag.add('jerrycan',1)
  use();finish(s)
  assert.ok(m.restored);assert.equal(heard('projectRestored'),1);assert.equal(s.bag.count('parts'),2,'no more than it needs')
  near(fuelCarried(s.bag),0);near(m.fuel,20)
  s.logs=1;assert.match(s.worldPrompt(),/Load log/);use();assert.equal(s.logs,0);assert.equal(m.logs,1)
  assert.match(s.worldPrompt(),/Start the saw/);use();assert.ok(m.active);assert.equal(heard('millStart'),1)
  const a=quarry(s,90);Object.assign(a,{x:m.x+80,z:m.z-80});a.y=terrain.height(a.x,a.z);a.targetX=a.homeX=a.x;a.targetZ=a.homeZ=a.z
  const from=hypot(a.x-m.x,a.z-m.z)
  s.step(milling.secondsPerLog+.5)
  assert.equal(m.logs,0);assert.equal(m.planks,4)
  const saw=s.ecology.noises.find(n=>n.kind==='sawmill');assert.ok(saw&&saw.radius>=150)
  s.step(6);assert.ok(a.alert>0,'heard '+from+' m away');assert.ok(hypot(a.x-m.x,a.z-m.z)<from-3)
  here();assert.match(s.worldPrompt(),/Take 4 planks/)
  s.bag.set('wood',0);use();assert.equal(s.bag.count('wood'),4);assert.equal(m.planks,0)
  s.worldAction('mill',0,{on:false},s);assert.ok(!m.active)
  s.step(3);assert.ok(!s.ecology.noises.some(n=>n.kind==='sawmill'&&n.until>s.ecology.clock))
})

test('The Crossroads pump is repaired and fills the Jeep and a can, until its tank is dry',()=>{
  const {s,stand,use}=wild(),{crossroadsPump:p}=s.worldContent.projects,jeep=s.fleet.cars[0]
  assert.ok(jeep.consumeFuel&&jeep.fuel<.5)
  s.bag.resize?.(20);s.bag.add('parts',1);s.bag.add('battery',2)
  stand(p.x,p.z+1.5);s.pitch=-.4;use();finish(s);assert.ok(p.restored)
  const tank=p.tank,had=jeep.fuel
  s.fleet.rest(jeep,p.x+3.4,p.z+1,0)
  assert.match(s.worldPrompt(),/Fill Jeep/i);use()
  near(jeep.fuel,1);near(tank-p.tank,(1-had)*jeep.fuelCap,1e-6)
  s.bag.add('jerrycan',1);s.drawFuel(20);near(s.fuelLitres(),0)
  assert.match(s.worldPrompt(),/Fill fuel can/);use();near(s.fuelLitres(),20);near(s.fuelRoom(),0)
  // Pouring the can back into a car takes only what fits.
  jeep.fuel=.8;stand(jeep.x-1.9,jeep.z);assert.ok(s.useItem('jerrycan'));near(jeep.fuel,1);near(s.fuelLitres(),20-.2*jeep.fuelCap)
  s.setWorldMode('classic');assert.ok(s.fleet.cars.every(c=>!c.consumeFuel&&c.fuel===1))
})

test('A radio hears the repaired relay warn of a migration hours before anyone could see it',()=>{
  const {s,stand,use}=wild(),relay=Object.values(s.worldContent.projects.outpostRelays.relays)[0],eco=s.ecology
  s.bag.resize?.(20);s.bag.add('battery',2);s.bag.add('wire',1);s.bag.add('radio',1)
  stand(relay.x,relay.z+1.4);s.pitch=-.4
  use();finish(s);assert.ok(relay.restored)
  assert.ok(s.useItem('radio'));assert.ok(s.survival.radioOn);assert.match(s.message,/Radio/)
  later(s,eco.nextMigrationAt-s.survived-200)
  for(let i=0;i<300&&eco.activeMigration(s)?.phase!=='warning';i++)s.step(1)
  assert.equal(eco.activeMigration(s)?.phase,'warning')
  assert.ok(eco.radioWarning(s,{radio:true,relays:s.relays}))
  assert.ok(eco.radioWarning(s,{radio:false,relays:s.relays}),'the relay itself is on the air here')
  assert.equal(eco.radioWarning(s,{radio:false,relays:[]}),null)
  s.messageEnd=0;s.toldPack=0;s.step(1.2);assert.match(s.message,/^Radio/)
  assert.match(s.radioReport(),/bearing|group/i)
})

// ---- Rest and travel ----
test('A claimed bed by a lit stove takes the night away, and nobody sleeps through a visit',()=>{
  const {s,cabin,stand,use}=wild(),bed={x:0,z:0}
  // The bed is wherever the prompt finds it from inside the room.
  for(let u=-3.4;u<3.5&&!bed.x;u+=.3)for(let v=-3;v<3&&!bed.x;v+=.3){
    stand(cabin.x+u,cabin.z+v);s.pitch=-.7
    if(s.worldFocus()?.kind==='bed')Object.assign(bed,{x:s.x,z:s.z})
  }
  s.time=(22-8.25)/24*dayLength;s.survived=s.time;s.survival.fatigue=.8
  stand(bed.x,bed.z);s.pitch=-.7
  assert.equal(s.home(),cabin)
  assert.match(s.worldPrompt(),/Claim this room/);s.base=cabin;s.survival.cold=.9;assert.match(s.worldPrompt(),/Too cold/);s.survival.cold=.1
  s.stoves.set(cabin.id,{lit:true,fuel:900})
  assert.match(s.worldPrompt(),/Sleep until 06:30/)
  const {hunger,survived}=s
  use();assert.ok(s.sleeping);s.step(12)
  assert.ok(!s.sleeping);near(hour(s),6.5,.3);assert.ok(s.survival.fatigue<.2);assert.ok(s.hunger<hunger-5&&s.hunger>0)
  near(s.survived-survived,8.5/24*dayLength+12,1);assert.equal(s.health,100)
  assert.ok(s.stoves.get(cabin.id).fuel<900-300,'the fire burned all night')

  s.time+=dayLength*.65;s.survived=s.time;s.survival.fatigue=.9;s.stoves.set(cabin.id,{lit:true,fuel:900})
  use();s.step(1);assert.ok(s.sleeping)
  const a=quarry(s,6);a.alert=9;a.pursuit=true
  s.step(.5);assert.ok(!s.sleeping);assert.match(s.message,/Something is outside/)
})

test('The skiff is repaired and crosses the Sound for fuel, and a climbing rig goes up the cliff',()=>{
  const {s,use,stand}=wild(),{marinaSkiff:k}=s.worldContent.projects,[x,z]=LANDMARKS.skiffLandings.pier7
  s.bag.resize?.(20);s.bag.add('parts',1);s.bag.add('jerrycan',1)
  // The planks of Pier 7, which the waterfront brings in the real valley.
  s.space.add({x,z,halfX:5,halfZ:5,y:.5,h:.4,deck:true})
  stand(x,z+1);s.y=.9+1.68;s.snapRender();s.pitch=-.5;use();finish(s);assert.ok(k.restored)
  const fuel=k.fuel,time=s.time
  assert.match(s.worldPrompt(),/Sail to/);use();assert.equal(s.transit?.kind,'skiff')
  s.step(16);assert.equal(s.transit,null)
  const to=LANDMARKS.skiffLandings[k.at];assert.notEqual(k.at,'pier7');assert.ok(k.fuel<fuel)
  assert.ok(hypot(s.x-to[0],s.z-to[1])<4);assert.ok(s.time-time>16);assert.ok(!s.swimming&&s.health>0)
  s.step(1);assert.ok(!s.swimming)

  const {bottom,top}=LANDMARKS.climbingRoutes.quarryClimb
  stand(bottom[0],bottom[1]+.6);s.pitch=-.5;assert.match(s.worldPrompt(),/Needs a climbing rig/)
  s.bag.add('climbing',1);assert.match(s.worldPrompt(),/Climb/);use();s.step(8)
  assert.ok(hypot(s.x-top[0],s.z-top[1])<1.5);near(s.y,terrain.height(s.x,s.z)+1.68,.4)
})

test('Binoculars pencil a landmark onto the map, and a line in the creek brings up a fish',()=>{
  const {s,stand,use}=wild(),tower=LANDMARKS.lookoutTower
  s.bag.add('binoculars',1);stand(tower.x+70,tower.z);aim(s,tower.x,terrain.height(tower.x,tower.z)+14,tower.z)
  assert.ok(s.useItem('binoculars'));assert.ok(s.binocularsActive)
  s.tap=true;s.step(.02);s.tap=false
  assert.deepEqual(s.survival.mapMarks.map(m=>m.label),[tower.name])
  s.useItem('binoculars');assert.ok(!s.binocularsActive)

  const [x,z]=LANDMARKS.millCreekStream[4];s.bag.add('fishingRod',1)
  for(let k=0;k<24&&!s.waterAhead();k++)stand(x+3,z,k*Math.PI/12)
  assert.match(s.worldPrompt(),/Cast a line/);use()
  if(!s.fishingState)s.cast()
  assert.ok(s.fishingState);s.step(7);assert.equal(s.bag.count('fish'),1)
})

// ---- Saves ----
test('A snapshot brings back the body, containers, machines, vehicles, notes and the ecology',()=>{
  const {s,cabin,stand,face,use}=wild(),w=s.worldContent,json1=()=>json(snapshot(s))
  s.bag.resize?.(20)
  s.bag.add('oilskin',1);s.useItem('oilskin');s.bag.add('headlamp',1);s.useItem('headlamp')
  s.bag.add('jerrycan',1);s.drawFuel(6.5);s.bag.add('canteen',1);s.survival.canteen=3
  const drawer=w.containers.get('clinic.drawer');face(drawer);use();finish(s);s.paper.close();s.step(2)
  Object.assign(s.survival,{wetness:.4,cold:.3,fatigue:.2,sickness:.1})
  s.worldAction('restore','outpostRelays',{relay:Object.keys(w.projects.outpostRelays.relays)[0],stake:{battery:2,wire:1}},{...Object.values(w.projects.outpostRelays.relays)[0]})
  s.stoves.set(cabin.id,{lit:true,fuel:300})
  const wagon=s.fleet.cars.find(c=>c.kind==='wagon'),pickup=s.fleet.cars.find(c=>c.kind==='pickup'),[t]=s.fleet.trailers
  for(const id of ['metal','hardware','wood','rope'])s.bag.add(id,8)
  Object.assign(s.fleet.cars[0],{fuel:.31,battery:.42,health:.53})
  s.fleet.load({cars:Object.assign([],{[pickup.index]:[.5,.5,.5,0,120,t.index],[wagon.index]:[.7,.6,.5,1,40,-1]})})
  assert.equal(pickup.trailer,t);assert.ok(wagon.roofRack)
  wagon.cargo.stash.store.cells[wagon.cargo.stash.store.size-1]={id:'rope',count:2}
  t.cargo.stash.store.add('log',3)
  s.ecology.recordKill?.({x:174,z:-138});s.ecology.recordKill?.({x:174,z:-138})
  later(s,s.ecology.nextMigrationAt-s.survived-100);s.step(1)
  for(let i=0;i<200&&!s.ecology.activeMigration(s);i++)s.step(1)
  const pack=s.ecology.activeMigration(s);assert.ok(pack)
  s.health=77;stand(s.x+3,s.z)
  const data=json1(),{survival}=s
  assert.equal(data.worldMode,'survival');assert.equal(data.fleetState.length,s.fleet.cars.length)
  assert.deepEqual(data.fleetState[0].slice(0,5),[.31,.42,.53,0,null])
  assert.equal(data.fleetState[pickup.index][4][3],1)

  // Into another valley, which was on its way in the other mode.
  const next=wild({mode:'classic',seed:99}),n=next.s
  assert.ok(restore(next.world,data))
  assert.equal(n.worldMode,'survival');assert.equal(n.survival.survivalMode,true);assert.equal(n.health,77)
  for(const k of ['wetness','cold','fatigue','sickness','wornOuter','wornHead','headlampMode','canteen'])near2(n.survival[k],survival[k],k)
  assert.deepEqual([...n.survival.discovered].sort(),[...survival.discovered].sort())
  assert.ok(n.survival.notesRead.has('clinic_slip'));assert.deepEqual(n.notePage.collection.map(p=>p.id),['dropBriefing','clinic_slip'])
  near(fuelCarried(n.bag),13.5)
  const open=n.worldContent.containers.get('clinic.drawer');assert.ok(open.opened);assert.deepEqual(open.items,drawer.items)
  assert.deepEqual(json(n.worldContent.save()),json(w.save()))
  assert.equal(Object.values(n.worldContent.projects.outpostRelays.relays)[0].restored,true)
  assert.deepEqual([...n.stoves],[...s.stoves])
  for(const [i,c] of s.fleet.cars.entries())for(const k of ['fuel','battery','health','roofRack'])assert.deepEqual(n.fleet.cars[i][k],c[k],k)
  const car=n.fleet.cars[wagon.index],box=car.cargo.stash.store
  assert.equal(box.size,wagon.cargo.stash.store.size);assert.deepEqual(box.cells[box.size-1],{id:'rope',count:2})
  assert.equal(n.fleet.cars[pickup.index].trailer?.index,t.index);assert.equal(n.fleet.trailers[t.index].cargo.stash.store.count('log'),3)
  assert.equal(n.ecology.mode,'survival');assert.equal(n.ecology.activeMigration(n)?.corridor,pack.corridor)
  near(n.ecology.nextMigrationAt,s.ecology.nextMigrationAt)
  assert.equal(n.infected.actors.filter(a=>a.migrant!=null).length,s.infected.actors.filter(a=>a.migrant!=null).length)
  n.step(1);assert.ok(n.stoves.get(cabin.id).lit)
  function near2(a,b,k){if(typeof b==='number')near(a,b,1e-6);else assert.equal(a,b,k)}
})

test('A run saved before survival mode loads as a classic one, with a clean slate for all that is new',()=>{
  const {s,stand}=wild({mode:'classic'});stand(66,-64)
  s.survived=700;s.bag.add('food',2);s.step(.5)
  const data=json(snapshot(s))
  for(const k of ['worldMode','survival','flask','ecology','worldContent','stoves','fleetState','trailers'])delete data[k]
  for(const a of data.actors)delete a.migrant
  const next=wild(),n=next.s
  n.survival.cold=.8;n.stoves.set(0,{lit:true,fuel:90});n.survival.canteen=2
  assert.ok(restore(next.world,data))
  assert.equal(n.worldMode,'classic');assert.equal(n.survival.survivalMode,false);assert.equal(n.survival.cold,0);assert.equal(n.survival.canteen,0)
  assert.equal(n.stoves.size,0);assert.ok(n.fleet.cars.every(c=>c.fuel===1&&!c.consumeFuel));assert.equal(n.bag.count('food'),2)
  assert.equal(n.ecology.mode,'classic');near(n.ecology.clock,n.survived,1);n.step(1)
})

test('Every survival item has a model to lie on the ground with, and a part-used can keeps its own fuel',()=>{
  const {s,stand,use}=wild();stand(66,-64)
  for(const id of SURVIVAL_ITEM_IDS){
    let faces=0
    s.supplies.model({id}).traverse(o=>{if(o.isMesh)faces+=o.geometry.attributes.position.count})
    assert.ok(faces>20,id)
  }
  s.bag.add('jerrycan',1);s.drawFuel(12)
  s.supplies.drop(s,{id:'jerrycan',count:1,litres:8});s.supplies.drop(s,{id:'jerrycan',count:1})
  assert.equal(s.supplies.dropped.length,2)
  const [p,full]=s.supplies.dropped;s.supplies.take(full.key)
  stand(p.x,p.z+.8);s.pitch=-1.05;assert.match(s.supplies.prompt(s),/8 L/)
  s.bag.remove('jerrycan',1);use();near(s.fuelLitres(),8)
})

// ---- Together ----
function survivors(n=2){
  const squadron=squad(n,s=>{s.worldContent=createWorldContent(7,{land:{height:()=>2},emit:(...a)=>s.emit(...a)});s.setWorldMode('survival')})
  for(const v of squadron.all)squadron.land(v,0,40)
  squadron.quiet();squadron.run(.6)
  return {...squadron,pair:squadron.all}
}
const at=(v,p,gap=1.1)=>{Object.assign(v.s,{x:p.x,z:p.z+gap,yaw:0,pitch:-.4});v.s.snapRender()}

test('A guest searches, takes, repairs and lights things through the host, and everybody sees the same valley',()=>{
  const {pair:[a,b],run}=survivors(),box=v=>v.s.worldContent.containers.get('clinic.drawer')
  assert.equal(b.s.worldMode,'survival');assert.equal(b.s.worldContent.containers.squadSize,2);assert.equal(a.s.worldContent.containers.squadSize,2)
  assert.deepEqual(box(b).items,box(a).items)
  at(b,box(b));run(.4)
  assert.ok(b.s.act('open','clinic.drawer',{}));assert.ok(!box(b).opened,'not before the host says so')
  run(.4)
  assert.ok(box(a).opened&&box(b).opened)
  // The page is read by one and written into both journals.
  assert.ok(b.s.survival.notesRead.has('clinic_slip')&&a.s.survival.notesRead.has('clinic_slip'))
  b.s.paper.close();a.s.paper.close();run(1)
  // Both grab the same thing. One gets it.
  const [item]=box(a).items,had=v=>v.s.bag.count(item.id)
  at(a,box(a));at(b,box(b));run(.3)
  const take={index:0,item:item.id,count:item.count}
  a.s.act('take','clinic.drawer',take);b.s.act('take','clinic.drawer',take);run(.5)
  assert.equal(had(a)+had(b),item.count);assert.deepEqual(box(a).items,box(b).items)

  const relay=v=>Object.values(v.s.worldContent.projects.outpostRelays.relays)[0]
  b.s.bag.add('battery',3);b.s.bag.add('wire',1);at(b,relay(b));run(.4)
  assert.ok(b.s.act('restore','outpostRelays',{relay:relay(b).id,tools:[]},{battery:3,wire:1}));assert.equal(b.s.bag.count('battery'),0)
  run(.5)
  assert.ok(relay(a).restored&&relay(b).restored);assert.equal(b.s.bag.count('battery'),1,'what was not needed comes back')
  assert.ok(b.told.includes('projectRestored')&&a.told.includes('projectRestored'))

  const [home]=b.s.shelters.buildings;at(b,home,0);b.s.bag.add('stick',1);run(.4)
  b.s.act('stove',home.id,{on:true},{stick:1});run(.4)
  assert.ok(a.s.stoves.get(home.id)?.lit&&b.s.stoves.get(home.id)?.lit)
  // Too far away: refused, and the stick is not lost.
  at(b,{x:300,z:300});b.s.bag.add('stick',1);run(.4)
  const sticks=b.s.bag.count('stick')
  b.s.act('stove',home.id,{on:true},{stick:1});assert.equal(b.s.bag.count('stick'),sticks-1);run(.5);assert.equal(b.s.bag.count('stick'),sticks)
})

test('A squad shares fuel, repairs, trailers, flares, noises and the migration',()=>{
  const {pair:[a,b,c],run}=survivors(3),jeep=v=>v.s.fleet.cars[0],level=k=>[a,b,c].map(v=>v.s.fleet.cars[0][k])
  const same=(list,by=.002)=>assert.ok(Math.max(...list)-Math.min(...list)<=by,list.join())
  same(level('fuel'));assert.ok(jeep(a).fuel<.5)
  // A guest on foot pours a can in. The host and the third player see it.
  b.s.bag.add('jerrycan',1);at(b,{x:jeep(b).x-1.9,z:jeep(b).z},0);run(.4)
  const before=jeep(a).fuel
  assert.ok(b.s.useItem('jerrycan'));run(.5)
  assert.ok(jeep(a).fuel>before+.2);same(level('fuel'));assert.ok(b.s.bag.count('jerrycan')===1&&b.s.fuelLitres()<1e-6)
  // A guest at the wheel uses it up.
  const full=jeep(a).fuel
  b.team.board(jeep(b));run(.5);assert.equal(b.s.vehicle,jeep(b))
  b.s.keys.add('KeyW');run(4);b.s.keys.delete('KeyW');b.s.keys.add('Space');run(3)
  assert.ok(jeep(b).fuel<full);same(level('fuel'),.004)
  b.s.press('Horn');run(.4);assert.ok(a.s.ecology.noises.some(n=>n.kind==='carHorn'));assert.ok(a.heard.includes('carHorn'))
  b.s.keys.clear();b.s.press('KeyE');run(1);assert.equal(b.s.vehicle,null)

  // Coupled by one, coupled for all.
  const i=a.s.fleet.cars.findIndex(c=>c.kind==='pickup'),truck=v=>v.s.fleet.cars[i],trailer=v=>v.s.fleet.trailers[0]
  const row=[];row[i]=[.5,.5,.5,0,0,0]
  at(b,{x:truck(b).x+2,z:truck(b).z},0);run(.4)
  assert.ok(b.team.hitch(truck(b)))
  b.s.fleet.load({cars:row});assert.equal(truck(b).trailer,trailer(b));run(.4)
  for(const v of [a,b,c])assert.equal(truck(v).trailer,trailer(v))
  same([a,b,c].map(v=>trailer(v).x));same([a,b,c].map(v=>trailer(v).z))
  trailer(c).cargo.stash.store.add('log',2);run(.5);assert.equal(trailer(a).cargo.stash.store.count('log'),2)
  assert.ok(b.s.fleet.hitchTrailer(truck(b)));run(.4)
  for(const v of [a,b,c]){assert.equal(truck(v).trailer,null);assert.equal(trailer(v).cargo.stash.store.count('log'),2)}

  b.s.bag.add('flare',1);b.s.useItem('flare');run(.4)
  const [f]=b.s.activeFlares;for(const v of [a,c])assert.equal(v.s.activeFlares[0]?.id,f.id)
  assert.ok(a.s.ecology.noises.some(n=>n.kind==='flare'))
  assert.equal([a,b,c].map(v=>v.told.filter(e=>e==='flareStrike').length).join(),'1,1,1')

  const eco=a.s.ecology,due=eco.nextMigrationAt
  a.s.survived=due-60
  run(4);for(let k=0;k<200&&!eco.activeMigration(a.s);k++)run(.5)
  const pack=eco.activeMigration(a.s);assert.ok(pack);run(1.5)
  for(const v of [b,c]){
    const seen=v.s.ecology.activeMigration(v.s)
    assert.equal(seen?.phase,eco.activeMigration(a.s).phase);assert.equal(seen.corridor,pack.corridor)
    assert.ok(v.told.includes('migration'))
  }
})

test('Lights, horn, roof rack and gauges of a car are the same for the whole squad',()=>{
  const {pair:[a,b,c],run,net}=survivors(3),jeep=v=>v.s.fleet.cars[0],lit=()=>[a,b,c].map(v=>!!jeep(v).lights).join()
  b.s.lamp=false
  at(b,{x:jeep(b).x-1.9,z:jeep(b).z},0);b.team.board(jeep(b));run(.6);assert.equal(b.s.vehicle,jeep(b))
  b.s.lit=true;run(.5);assert.equal(lit(),'true,true,true')
  b.s.lit=false;run(.5);assert.equal(lit(),'false,false,false')
  b.s.lit=true;run(.4)
  b.s.press('Horn');run(.25);for(const v of [a,b,c])assert.ok(jeep(v).horn>0,'pressed')
  run(1);for(const v of [a,b,c])assert.equal(jeep(v).horn,0,'and let go')
  for(const v of [a,c])assert.equal(v.heard.filter(e=>e==='carHorn').length,1)
  b.s.press('KeyE');run(1);assert.equal(b.s.vehicle,null);assert.equal(lit(),'false,false,false')

  const i=a.s.fleet.cars.findIndex(v=>v.kind==='wagon'),wagon=v=>v.s.fleet.cars[i]
  at(b,{x:wagon(b).x-1.9,z:wagon(b).z},0);run(.4)
  b.s.bag.add('metal',3);b.s.bag.add('hardware',6);assert.ok(b.s.fleet.fitRoofRack(b.s,wagon(b)))
  wagon(b).cargo.stash.store.cells[19]={id:'rope',count:2};run(.6)
  for(const v of [a,c]){assert.ok(wagon(v).roofRack);assert.deepEqual(wagon(v).cargo.stash.store.cells[19],{id:'rope',count:2})}
  // Two cans at the same moment. Whatever the host makes of it, all agree.
  at(c,{x:wagon(c).x+1.9,z:wagon(c).z},0);run(.4)
  for(const [v,litres] of [[b,20],[c,6]]){v.s.bag.add('jerrycan',1);v.s.drawFuel(20-litres);assert.ok(v.s.fleet.serviceCar(v.s,wagon(v)))}
  run(.6)
  const tanks=[a,b,c].map(v=>wagon(v).fuel.toFixed(3));assert.equal(new Set(tanks).size,1,tanks.join())
  // The line to a driver breaks. Nobody is left to switch the lamps off.
  c.s.lit=true;at(c,{x:jeep(c).x-1.9,z:jeep(c).z},0);c.team.board(jeep(c));run(.6);assert.equal(lit(),'true,true,true')
  net.list[0].fire('leave',{id:2,name:'Cedar'});run(.6);for(const v of [a,b])assert.ok(!jeep(v).lights&&jeep(v).crew[0]===null)
})

test('Two people cannot couple the same trailer, and everybody ends up seeing the one who did',()=>{
  const {pair:[a,b,c],run}=survivors(3),all=[a,b,c],trailer=(v,i=0)=>v.s.fleet.trailers[i]
  const [p,q]=a.s.fleet.cars.filter(v=>v.kind==='pickup').map(v=>v.index),car=(v,i)=>v.s.fleet.cars[i]
  const couple=(v,i,t)=>{const row=[];row[i]=[,,,,,t];assert.ok(v.team.hitch(car(v,i),trailer(v,t)));v.s.fleet.load({cars:row})}
  const agree=()=>{
    const rows=all.map(v=>v.s.fleet.trailers.map(t=>[t.car?.index??-1,t.x.toFixed(2),t.z.toFixed(2),t.yaw.toFixed(2)].join()).join(' / '))
    assert.equal(new Set(rows).size,1,rows.join('\n'))
  }
  at(b,car(b,p),2);at(c,car(c,q),2);run(.4)
  couple(b,p,0);couple(c,q,0);run(.6)
  agree();assert.equal([p,q].filter(i=>car(a,i).trailer).length,1);assert.ok(trailer(a).car)
  // Now two trailers for one truck.
  const [won]=[p,q].filter(i=>car(a,i).trailer),free=won===p?q:p
  assert.equal(b.team.hitch(car(b,won),trailer(b,1)),false);assert.equal(b.team.hitch(car(b,free),trailer(b,0)),false)
  at(b,car(b,won),2);run(.3);assert.ok(b.s.fleet.hitchTrailer(car(b,won)));run(.5);agree();assert.equal(trailer(a).car,null)
  at(c,car(c,won),2);run(.3)
  couple(b,won,0);couple(c,won,1);run(.6);agree();assert.ok(car(a,won).trailer)
  // From too far off the host says no, and the one who tried hears of it.
  at(c,{x:300,z:300});run(.4)
  assert.ok(c.s.fleet.hitchTrailer(car(c,won)));run(.5);agree();assert.ok(car(c,won).trailer)
  // Nobody uncouples a truck from under its driver.
  a.team.board(car(a,won));run(.4);assert.equal(b.team.hitch(car(b,won)),false);assert.ok(a.team.hitch(car(a,won)))
  // A drive round a bend. The trailer comes to rest at the same angle for all.
  car(a,won).refuel(99);car(a,won).charge(1);car(a,won).repair(1)
  a.s.keys.add('KeyW');run(3);a.s.keys.add('KeyA');run(1);a.s.keys.clear();a.s.keys.add('Space');run(3)
  a.s.keys.clear();a.s.press('KeyE');run(1);assert.equal(a.s.vehicle,null);agree()
})

test('A page of the journal is seen in a teammate\'s hands until it has folded away',()=>{
  const {pair:[a,b],run}=survivors(),view=a.team.views[0]
  b.s.shareNotes(['clinic_slip']);b.s.press('KeyN');run(1.3);assert.ok(view.mapOpen&&view.reading)
  b.s.press('KeyN');run(.3);assert.ok(!view.mapOpen&&view.reading&&view.mapProgress>.05)
  run(1);assert.ok(!view.reading&&!view.mapProgress)
  b.s.press('KeyN');run(1.3);assert.ok(view.reading);b.s.press('KeyM');run(1.8);assert.ok(view.mapOpen&&!view.reading)
})

test('Someone who joins late or comes back finds the valley and their own body as they left them',()=>{
  const {pair:[a,b],run,net}=survivors(),box=v=>v.s.worldContent.containers.get('clinic.drawer')
  at(b,box(b));run(.4);b.s.act('open','clinic.drawer',{});run(.5);b.s.paper.close();a.s.paper.close()
  a.s.stoves.set(0,{lit:true,fuel:200});a.s.fleet.cars[0].fuel=.63
  b.s.bag.add('headlamp',1);b.s.useItem('headlamp');b.s.survival.cold=.4;b.s.survival.canteen=2;run(1)
  assert.equal(a.team.views[0].headlamp,b.s.survival.headlampMode,'the host knows whose lamp is lit')
  run(13)
  const data=json(a.team.start({id:1,name:'Birch',look:'male',late:true},true))
  assert.equal(data.mode,'survival');assert.equal(data.squad,2);assert.ok(data.kit)
  // Everything b knew is gone, as after a reload of the page.
  b.world.restart(data.loot);b.s.setWorldMode('classic')
  assert.ok(!box(b).opened&&!b.s.survival.notesRead.size)
  b.team.enter(data)
  assert.equal(b.s.worldMode,'survival');assert.ok(box(b).opened);assert.deepEqual(box(b).items,box(a).items)
  assert.ok(b.s.survival.notesRead.has('clinic_slip'));near(b.s.fleet.cars[0].fuel,.63,.001);assert.ok(b.s.stoves.get(0).lit)
  assert.equal(b.s.survival.wornHead,'headlamp');assert.equal(b.s.survival.canteen,2);assert.ok(b.s.survival.cold>.05)
  assert.equal(startData(a.s,{id:1}).mode,'survival');assert.ok(net)
  run(1);assert.ok(box(b).opened)
})

test('A late joiner gets every trailer, load, rack, gauge and headlight, and says nothing back about them',()=>{
  const {pair:[a,b],run,net}=survivors(),{fleet}=a.s,truck=fleet.cars.find(c=>c.kind==='pickup'),wagon=fleet.cars.find(c=>c.kind==='wagon')
  const row=[];row[truck.index]=[.31,.42,.53,0,77,1];row[wagon.index]=[.6,.5,.4,1,12];fleet.load({cars:row})
  truck.trailer.cargo.stash.store.add('log',6);fleet.trailers[0].cargo.stash.store.add('wood',3);wagon.cargo.stash.store.cells[18]={id:'tape',count:1}
  fleet.cars[0].lights=true;run(.6)
  const data=json(a.team.start({id:1,name:'Birch',look:'male',late:true},true))
  b.world.restart(data.loot);b.s.setWorldMode('classic');b.team.enter(data)
  const sent=[],{send}=net.list[1]
  net.list[1].send=(kind,...rest)=>{sent.push(kind);send(kind,...rest)}
  const check=()=>{
    const f=b.s.fleet,mine=f.cars[truck.index],other=f.cars[wagon.index]
    for(const k of ['fuel','battery','health'])for(const [i,c] of f.cars.entries())near(c[k],fleet.cars[i][k],.001)
    assert.equal(mine.trailer,f.trailers[1]);assert.equal(f.trailers[1].cargo.stash.store.count('log'),6);assert.equal(f.trailers[0].cargo.stash.store.count('wood'),3)
    assert.ok(other.roofRack);assert.deepEqual(other.cargo.stash.store.cells[18],{id:'tape',count:1});assert.ok(f.cars[0].lights)
    near(mine.odometer,77,.01)
  }
  check();run(2);check()
  assert.deepEqual(sent.filter(k=>['motor','tow'].includes(k)),[])
})

// ---- Out of the pack ----
test('Binoculars raised from the open pack stay up while it folds away, and come down for anything else',()=>{
  const {s,stand}=wild();s.bag.add('binoculars',1);stand(66,-64)
  const raise=()=>{
    s.keys.clear();s.press('Tab');s.step(1);assert.equal(s.packProgress,1)
    assert.ok(s.consume('binoculars',0));s.keys.delete('Tab')
    s.step(.1);assert.ok(s.packProgress>0&&s.packProgress<1);assert.ok(s.binocularsActive,'while the pack folds')
    s.step(1);assert.equal(s.packProgress,0);assert.ok(s.binocularsActive,'once it is away')
  }
  raise();assert.match(s.worldPrompt(),/Mark on map/)
  s.press('Tab');s.step(.02);assert.ok(!s.binocularsActive,'pack')
  raise();s.keys.add('ShiftLeft').add('KeyW');s.step(.05);assert.ok(!s.binocularsActive,'sprint')
  s.keys.clear();s.step(1);raise();s.press('KeyM');s.step(.05);assert.ok(!s.binocularsActive,'map')
  s.press('KeyM');s.step(2);raise();s.ads=true;s.step(.02);assert.ok(!s.binocularsActive,'lowered')
  s.ads=false;raise();s.wound(1);assert.ok(!s.binocularsActive,'hurt')
  s.step(2);raise();s.fleet.board(s,s.fleet.cars[0],0);s.step(.02);assert.ok(!s.binocularsActive,'at the wheel')
})

test('A torch dries and warms whoever carries it, burns for three minutes and goes out in the water',()=>{
  const soaked=lit=>{
    const v=wild(),{s}=v;v.stand(66,-64);s.weather={...night}
    Object.assign(s.survival,{wetness:.8,cold:.5});s.bag.add('torch',2)
    if(lit)assert.ok(s.consume('torch',0))
    s.step(40);return v
  }
  const {s,world,heard}=soaked(true),dark=soaked(false).s
  assert.ok(s.torchLit);assert.equal(heard('fireIgnite'),1);assert.equal(s.bag.count('torch'),1);near(s.torchFuel,140,.1)
  assert.ok(s.survival.wetness<dark.survival.wetness-.2,s.survival.wetness+' / '+dark.survival.wetness)
  assert.ok(s.survival.cold<dark.survival.cold-.1,s.survival.cold+' / '+dark.survival.cold)
  // It is no hearth: nobody cooks or sleeps by it.
  assert.ok(!s.craftContext().nearFire)
  const data=json(snapshot(s)),next=wild();assert.ok(restore(next.world,data))
  assert.ok(next.s.torchLit);near(next.s.torchFuel,s.torchFuel)
  // Put out early, the stub goes back in the pack and is lit again first.
  s.press('KeyL');assert.ok(!s.torchLit);assert.equal(s.bag.count('torch'),2)
  const left=s.torchFuel;s.step(5);assert.equal(s.torchFuel,left)
  assert.ok(s.useItem('torch'));assert.ok(s.torchLit);assert.equal(s.torchFuel,left);assert.equal(s.bag.count('torch'),1)
  s.swimming=true;s.step(.01);assert.ok(!s.torchLit);assert.match(s.message,/water/)
  s.swimming=false;s.swimBlend=0;assert.ok(s.useItem('torch'));s.torchFuel=.5;s.step(1)
  assert.ok(!s.torchLit);assert.equal(s.torchFuel,0);assert.equal(s.bag.count('torch'),1)
  // The last one can be put out from the pack as well as with the light key.
  assert.ok(s.useItem('torch'));near(s.torchFuel,180,.01);assert.equal(s.bag.count('torch'),0)
  assert.ok(s.useItem('torch'));assert.ok(!s.torchLit);assert.equal(s.bag.count('torch'),1)
  // A save from before torches has none burning.
  delete data.player.torchLit;delete data.player.torchFuel;delete data.snares
  assert.ok(restore(world,data));assert.ok(!s.torchLit);assert.equal(s.torchFuel,0);assert.deepEqual(s.snares,[])
})

test('A snare catches a rabbit once nobody is near, survives a save and gives the noose back',()=>{
  const {s,stand,use,heard}=wild(),look=v=>{v.stand(66,-64);v.s.pitch=-1.35}
  s.bag.add('snare',2);stand(66,-64)
  assert.ok(s.consume('snare',0));assert.equal(s.bag.count('snare'),1);assert.equal(heard('build'),1);assert.match(s.message,/Snare set/)
  const [n]=s.snares;near(n.x,66);near(n.y,terrain.height(66,-64),.01);near(n.readyAt,s.survived+120)
  look({s,stand});assert.match(s.worldPrompt(),/Pick up snare/)
  use();assert.equal(s.snares.length,0);assert.equal(s.bag.count('snare'),2);assert.equal(s.bag.count('rabbit'),0)
  assert.ok(s.consume('snare'));stand(66+25,-64);s.step(1);assert.ok(!s.snares[0].caught,'too soon')
  // Standing over it keeps them away however long it takes.
  look({s,stand});later(s,130);s.step(.5);assert.ok(!s.snares[0].caught)
  stand(66+25,-64);s.step(.1);assert.ok(s.snares[0].caught)
  const next=wild();assert.ok(restore(next.world,json(snapshot(s))));assert.deepEqual(json(next.s.snares),json(s.snares))
  look(next);assert.match(next.s.worldPrompt(),/Collect rabbit from snare/)
  next.use();assert.equal(next.s.bag.count('rabbit'),1);assert.equal(next.s.bag.count('snare'),2);assert.equal(next.s.snares.length,0)
  // With no room at all both are left on the ground.
  look({s,stand});s.bag.set('snare',0);s.bag.add('wood',99);use()
  assert.equal(s.snares.length,0);assert.deepEqual(s.supplies.dropped.map(p=>p.item.id).sort(),['rabbit','snare'])
  s.bag.set('wood',0);s.bag.add('snare',1);s.consume('snare');s.reset();assert.equal(s.snares.length,0)
})

test('Nothing is saved in transit, and a click in bed or on the water never becomes a shot',()=>{
  const {s,stand,heard}=wild(),c=createControls();stand(66,-64)
  s.receive({id:'usp',count:7});s.step(1.2);assert.equal(s.weapon,'usp')
  const click=()=>{for(const k of ['Mouse0','Mouse2','WheelDown']){c.press(s,k);assert.ok(!s.tap&&!s.trigger&&!s.ads&&!s.stab,k)}}
  const settle=()=>{for(const k of ['Mouse0','Mouse2','WheelDown'])c.release(s,k);s.step(1)}
  s.survival.fatigue=.9;assert.ok(s.restAt());s.step(1);click()
  // Even one that came by another way is forgotten before the eyes open.
  s.tap=s.trigger=true
  while(s.sleeping)s.step(.1)
  settle();assert.equal(heard('shot'),0);assert.equal(s.ammo.usp,7);assert.equal(s.weapon,'usp')
  assert.ok(snapshot(s))
  s.embark('skiff',[[66,-64],[70,-64]],3,30);s.step(1)
  assert.equal(snapshot(s),null);click();s.tap=true
  while(s.transit)s.step(.1)
  settle();assert.equal(heard('shot'),0);assert.equal(s.ammo.usp,7);assert.ok(snapshot(s))
  c.tap(s,'Mouse0');s.step(.1);assert.equal(heard('shot'),1)

  const {pair:[a]}=survivors();assert.ok(squadSnapshot(a.s))
  a.s.embark('skiff',[[0,40],[5,40]],3,3);assert.equal(squadSnapshot(a.s),null)
})

test('A deer gives its hide and a bone as well as meat, and a full pack leaves the hide beside it',()=>{
  const skin=(mode,fill)=>{
    const v=wild({mode,deer:[{deer:true,homeX:66,homeZ:-64}]}),{s,stand}=v,[a]=s.wildlife.actors
    Object.assign(a,{alive:false,health:0,deadFor:9});stand(a.x,a.z+1.2);s.pitch=-.925;fill?.(s)
    s.press('KeyE');s.step(cutTime(a)+.1);s.keys.clear()
    assert.ok(a.taken);assert.equal(s.bag.count('venison'),3)
    return {s,on:s.supplies.dropped.map(p=>p.item.id)}
  }
  const {s,on}=skin('survival')
  assert.deepEqual([s.bag.count('hide'),s.bag.count('bone')],[1,1]);assert.deepEqual(on,[])
  assert.ok(s.survival.discovered.has('hideWrap'));assert.match(s.message,/3 Venison, deer hide and bone/)
  // Room for the meat and nothing more, then for the hide as well.
  const tight=skin('survival',s=>s.bag.add('wood',36))
  assert.equal(tight.s.bag.count('hide'),0);assert.deepEqual(tight.on,['hide'])
  const snug=skin('survival',s=>s.bag.add('wood',32));assert.deepEqual([snug.s.bag.count('hide'),snug.s.bag.count('bone'),snug.on.length],[1,0,0])
  const classic=skin('classic');assert.equal(classic.s.bag.count('hide'),0);assert.deepEqual(classic.on,['hide'])
})

// ---- Guns in a trailer ----
const guns=t=>json(t.cargo.stash.slots)
test('Guns in a log trailer come back from a save, on the hitch or off it, and older saves still load',()=>{
  const {s,stand}=wild(),pickup=s.fleet.cars.find(c=>c.kind==='pickup'),[t,u]=s.fleet.trailers
  s.fleet.load({cars:Object.assign([],{[pickup.index]:[.5,.5,.5,0,0,t.index]})});assert.equal(pickup.trailer,t)
  t.cargo.stash.slots[0]={id:'ak',count:17};t.cargo.stash.slots[2]={id:'usp',count:9};t.cargo.stash.store.add('log',2)
  u.cargo.stash.slots[1]={id:'scout',count:4};stand(66,-64)
  const data=json(snapshot(s)),next=wild({seed:9});assert.ok(restore(next.world,data))
  const [a,b]=next.s.fleet.trailers
  assert.equal(a.car?.index,pickup.index);assert.deepEqual(guns(a),[{id:'ak',count:17},null,{id:'usp',count:9}]);assert.equal(a.cargo.stash.store.count('log'),2)
  assert.equal(b.car,null);assert.deepEqual(guns(b),[null,{id:'scout',count:4},null])
  // Rows as they were written before: six columns on the hitch, four off it.
  data.fleetState[pickup.index][4].length=6;data.trailers[u.index].length=4
  const old=wild({seed:9});assert.ok(restore(old.world,data));const [c,d]=old.s.fleet.trailers
  assert.deepEqual([guns(c),guns(d)],[[null,null,null],[null,null,null]]);assert.equal(c.cargo.stash.store.count('log'),2)
})

test('Hitching a trailer in a squad keeps the guns in it for everybody, and for whoever joins late',()=>{
  const {pair:[a,b],run}=survivors(),pickup=a.s.fleet.cars.findIndex(c=>c.kind==='pickup'),t=v=>v.s.fleet.trailers[0]
  t(a).cargo.stash.slots[0]={id:'ak',count:17};t(a).cargo.stash.store.add('log',2);run(.6)
  const same=()=>{for(const v of [a,b]){assert.deepEqual(guns(t(v)),[{id:'ak',count:17},null,null]);assert.equal(t(v).cargo.stash.store.count('log'),2)}}
  same()
  // The guest pulls it across the valley to their own truck. The host follows.
  at(b,b.s.fleet.cars[pickup],2);run(.4)
  const row=[],from=t(a).x;row[pickup]=[,,,,,0];assert.ok(b.team.hitch(b.s.fleet.cars[pickup],t(b)));b.s.fleet.load({cars:row});run(.6)
  assert.equal(t(a).car?.index,pickup);assert.ok(abs(t(a).x-from)>5);same()
  assert.ok(b.s.fleet.hitchTrailer(b.s.fleet.cars[pickup]));run(.6);assert.equal(t(a).car,null);same()
  const data=json(a.team.start({id:1,name:'Birch',look:'male',late:true},true))
  b.world.restart(data.loot);b.team.enter(data);assert.deepEqual(guns(t(b)),guns(t(a)));run(1);same()
})
