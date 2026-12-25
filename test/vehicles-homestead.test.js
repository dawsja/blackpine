import test from 'node:test'
import assert from 'node:assert/strict'
import {clearing} from './helpers/construction.mjs'
import {squad,valley,Expedition,SpatialGrid} from './helpers/coop-squad.mjs'
import {backpacks,cargoSize,carriedAxe,carriedChopper,createStash,createStore,drawFuel,fuelCarried,fuelRoom,goods,isAxe,kinds as goodsKinds,
  planksForAxe,planksPerLog,plankStatus,pourFuel,send,shift,splitLog} from '../src/wild/inventory.js'
import {recipeCategories,recipes,starterRecipes,survivalGoods} from '../src/wild/survival-catalog.js'
import {categoryTabs,craftButton,discoveredRecipes,nextButton,prevButton,recipeNeeds,recipeSlots} from '../src/wild/crafting.js'
import {catalog,cost,kinds,piece,stationCost} from '../src/wild/build-grid.js'
import {chapters,materialName,planAreas} from '../src/wild/build-plans.js'
import {cisternLitres,createBuilding,generatorLitres,isStation,materials} from '../src/wild/building.js'
import {createHarvest,foragedWith,hasResin,wreckLitres} from '../src/wild/harvest.js'
import {Jeep,tankSize} from '../src/wild/driving.js'
import {rackCost} from '../src/wild/fleet.js'
import {createEcology} from '../src/wild/ecology.js'
import {createSurvivalState} from '../src/wild/survival-state.js'
import {dayLength} from '../src/wild/weather.js'

const json=x=>JSON.parse(JSON.stringify(x))
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,a+' is not '+b)
const stations=['dryingRack','smoker','workbench','cistern','garden','generator','floodlight','alarm','campfire','leanto','bunk']
const dry={rain:0,day:1,cloud:0},pouring={rain:.8,day:.5,cloud:1}

// ---- Inventory ----
test('Every survival item is a real good, and sorting a full ruck loses none of them',()=>{
  assert.deepEqual(Object.keys(goods).filter(id=>!goodsKinds.includes(id)),[])
  for(const id of Object.keys(survivalGoods))assert.equal(goods[id],survivalGoods[id])
  // The old goods keep their places and stacks, and so do old saves.
  assert.deepEqual(goodsKinds.slice(0,14),['med','food','water','ammo','wood','metal','hardware','hatchet','stick','rock','axe','venison','rabbit','log'])
  assert.deepEqual([goods.med.stack,goods.ammo.stack,goods.wood.stack,goods.hardware.stack],[3,60,4,20])
  const bag=createStore(goodsKinds.length+4)
  for(const id of [...goodsKinds].reverse())assert.equal(bag.add(id,1),0)
  bag.sort()
  for(const id of goodsKinds)assert.equal(bag.count(id),1,id)
  assert.deepEqual(cargoSize,{jeep:10,wagon:15,pickup:25,trailer:20})
})

test('Four tools fell a tree. Three of them split logs, and only the modern axe gets three planks',()=>{
  for(const id of ['axe','hatchet','modernAxe','chainsaw'])assert.ok(isAxe(id))
  assert.ok(!isAxe('shovel'))
  assert.equal(planksPerLog,2)
  assert.deepEqual(['axe','hatchet','modernAxe'].map(planksForAxe),[2,2,3])
  const bag=createStore(12)
  assert.equal(carriedAxe(bag),null);assert.equal(carriedChopper(bag),null)
  bag.add('chainsaw',1)
  assert.equal(carriedAxe(bag),null);assert.equal(carriedChopper(bag),'chainsaw')
  const s={bag,logs:1}
  assert.equal(plankStatus(s),'tool');assert.equal(splitLog(s),false);assert.equal(s.logs,1)
  for(const [id,n] of [['axe',2],['hatchet',2],['modernAxe',3]]){
    bag.add(id,1);s.logs=1
    assert.equal(carriedAxe(bag),id)
    const before=bag.count('wood')
    assert.ok(splitLog(s));assert.equal(bag.count('wood')-before,n);assert.equal(s.logs,0)
  }
  // Room for two boards is not room for three.
  const tight=createStore(2);tight.add('modernAxe',1);tight.add('wood',2)
  assert.equal(plankStatus({bag:tight,logs:1}),'full')
})

test('Fuel stays in the can it was poured into through moves, sorting, trunks and saves',()=>{
  const bag=createStore(8)
  bag.add('jerrycan',1)
  // A can is found full, and its cell looks like any other.
  assert.deepEqual(bag.cells[0],{id:'jerrycan',count:1})
  assert.equal(fuelCarried(bag),20)
  assert.equal(drawFuel(bag,13),13)
  near(fuelCarried(bag),7);near(fuelRoom(bag),13)
  bag.add('bottle',2);near(fuelRoom(bag),15)
  bag.sort();near(fuelCarried(bag),7)
  assert.ok(shift(bag,bag.cells.findIndex(c=>c?.id==='jerrycan'),bag,6))
  assert.equal(bag.cells[6].litres,7)
  const trunk=createStash(null,10)
  assert.equal(send(bag,6,trunk.store),1)
  near(fuelCarried(trunk.store),7);assert.equal(fuelCarried(bag),0)
  const kept=createStash(json({slots:trunk.slots,cells:trunk.cells}),10)
  near(fuelCarried(kept.store),7)
  assert.equal(pourFuel(bag,5),2);assert.equal(bag.cells.find(c=>c?.id==='bottle').litres,2)
  assert.equal(drawFuel(bag),2)
  assert.deepEqual(bag.cells.find(Boolean),{id:'bottle',count:2})
})

// ---- Crafting ----
function kitchen(items={},known=[]){
  const c=clearing(),{s}=c
  s.survival=createSurvivalState()
  s.survival.discover(known)
  s.worn='ruck';s.bag.resize(10+backpacks.ruck.cells)
  for(const [id,n] of Object.entries(items))s.bag.add(id,n)
  const at={nearFire:false,nearWorkbench:false,snowCover:0}
  s.craftContext=()=>at
  const page=s.crafting
  const open=()=>{s.press('KeyK');c.tick(.84);assert.ok(page.open)}
  const click=a=>{page.point(a.x+a.w/2,a.y+a.h/2);assert.equal(page.hover(),a);page.press('Fire')}
  const craft=id=>{
    page.centre(id);page.select(id);assert.equal(page.recipe,id)
    page.press('Enter');c.tick(page.duration+.05)
  }
  return {...c,at,page,open,click,craft}
}

test('A new survivor sees two drawings. Every material they pick up adds the recipes it teaches',()=>{
  const {s,page,open,click}=kitchen()
  assert.deepEqual(recipeSlots.map(a=>a.recipe),['axe','wood',undefined,undefined])
  assert.deepEqual(categoryTabs.map(t=>t.category),recipeCategories.map(c=>c.id))
  open()
  assert.deepEqual(page.slots.map(a=>a.recipe),['axe','wood',undefined,undefined])
  assert.deepEqual(discoveredRecipes(s),starterRecipes)
  click(page.areas.find(a=>a.category==='food'))
  assert.equal(page.category,'food');assert.ok(page.slots.every(a=>!a.recipe))
  page.press('Enter');assert.equal(page.recipe,null)
  assert.match(page.words(),/Nothing here yet/)
  // The page notices while it is open.
  s.survival.discover(['dirtyWater','cookpot']);page.step(.01)
  assert.deepEqual(page.slots.map(a=>a.recipe).filter(Boolean),['filterWater','boilWater','meltSnow','stew'])
  assert.equal(page.leaves,1);assert.ok(!page.areas.includes(nextButton))
  s.survival.discover(['venison','fish']);page.step(.01)
  assert.equal(page.leaves,2)
  click(nextButton);assert.equal(page.leaf,1);assert.ok(page.slots[0].recipe)
  click(prevButton);assert.equal(page.leaf,0)
  click(page.slots[1]);assert.equal(page.recipe,'boilWater')
  // Without any survival record there are only the two starters.
  assert.deepEqual(discoveredRecipes({}),starterRecipes)
})

test('The wheel reaches every discovered recipe in every tab, and hit areas never overlap',()=>{
  const {s,page,open}=kitchen()
  for(const r of recipes)s.survival.discovered.add(r.id)
  open()
  const seen=new Set()
  for(let i=0;i<recipes.length;i++){
    seen.add(page.choice)
    assert.ok(page.slots.some(a=>a.recipe===page.choice))
    for(const a of page.areas)for(const b of page.areas)if(a!==b)
      assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y,JSON.stringify([a,b]))
    page.cycle(1)
  }
  assert.equal(seen.size,recipes.length);assert.equal(page.choice,'axe')
  for(const r of recipes){
    page.centre(r.id);page.select(r.id)
    assert.ok(page.words().length>10&&!/undefined/.test(page.words()),page.words())
    assert.ok(recipeNeeds(s,r.id).every(n=>n.name&&n.need>0))
  }
})

test('Bow, arrows, torch and cloak are made from the pack, and the bow teaches the arrows',()=>{
  const {s,page,open,craft,events}=kitchen({stick:6,rope:3,cloth:2,resin:1,hide:2},['rope','resin','hide'])
  open()
  assert.ok(!discoveredRecipes(s).includes('arrow'))
  craft('bow');assert.equal(s.bag.count('bow'),1);assert.equal(s.bag.count('stick'),4);assert.equal(s.bag.count('rope'),2)
  assert.equal(page.made,1);assert.equal(page.status(),'owned')
  assert.match(s.message,/bow/i)
  assert.ok(discoveredRecipes(s).includes('arrow'))
  s.bag.add('feather',1);s.bag.add('rock',1)
  craft('arrow');assert.equal(s.bag.count('arrow'),4);assert.equal(s.bag.count('feather'),0)
  craft('torch');assert.equal(s.bag.count('torch'),1);assert.equal(s.bag.count('resin'),0)
  craft('hideWrap');assert.equal(s.bag.count('hideWrap'),1);assert.equal(s.bag.count('hide'),0)
  assert.ok(events.some(([e])=>e==='build')&&events.some(([e])=>e==='clothRip'))
  // Nothing left to make another one with.
  const before=s.bag.save()
  craft('torch');assert.deepEqual(s.bag.save(),before)
})

test('Cooking wants a fire, a pot or snow, and stops when the fire does',()=>{
  const {s,at,page,open,craft,events,tick}=kitchen(
    {cookpot:1,dirtyWater:2,venison:1,herbs:1},['cookpot','dirtyWater','herbs','venison'])
  open()
  craft('boilWater')
  assert.equal(page.status(),'fire');assert.equal(s.bag.count('cleanWater'),0);assert.match(page.words(),/fire/)
  at.nearFire=true
  craft('boilWater');assert.equal(s.bag.count('cleanWater'),1);assert.equal(s.bag.count('dirtyWater'),1)
  assert.ok(events.some(([e])=>e==='potBoil'))
  craft('meltSnow');assert.equal(page.status(),'snow')
  at.snowCover=.8
  craft('meltSnow');assert.equal(s.bag.count('cleanWater'),2)
  // The fire dies halfway through.
  page.centre('stew');page.select('stew');page.press('Enter');tick(2);at.nearFire=false;tick(6)
  assert.equal(s.bag.count('stew'),0);assert.equal(s.bag.count('venison'),1);assert.equal(page.progress,null)
  at.nearFire=true
  craft('stew');assert.equal(s.bag.count('stew'),1)
  assert.deepEqual([s.bag.count('venison'),s.bag.count('herbs'),s.bag.count('cleanWater'),s.bag.count('cookpot')],[0,0,1,1])
})

test('A modern axe splits three planks on the sheet, and a saw in hand still leaves an axe to be made',()=>{
  const {s,page,open,craft}=kitchen({modernAxe:1})
  s.logs=1;open()
  assert.equal(page.choice,'wood');assert.match(page.words(),/planks/i)
  craft('wood');assert.equal(s.bag.count('wood'),3);assert.equal(page.made,3)
  const other=kitchen({chainsaw:1,stick:2,rock:1})
  other.s.axe='chainsaw';other.open();other.page.select('axe')
  assert.equal(other.page.status(),'ready')
})

// ---- Homestead ----
function yard(){
  const c=clearing(),{s,b}=c
  s.weather={...dry};s.survival??=createSurvivalState();s.worldMode='survival'
  s.bag.resize(60)
  s.supplies.drop=(who,item)=>c.drops.push({item})
  const noises=[],quiet=[]
  s.ecology={emitNoise:(kind,x,z,o)=>noises.push({kind,x,z,...o}),silence:key=>quiet.push(key),reset(){}}
  // Stand in front of a station and look at the middle of it.
  function face(p,d=2.1){
    Object.assign(s,{x:p.x+p.nx*d,z:p.z+p.nz*d,y:p.y+1.68,yaw:Math.atan2(p.nx,p.nz)})
    s.pitch=Math.atan2(p.y+Math.min(p.h*.5,.9)-s.y,d)
    assert.equal(b.focus(),p,'facing the '+p.kind)
  }
  // Only the building clock, a second at a time.
  function wait(seconds){for(let i=0;i<seconds;i++){s.time++;b.step(1)}}
  const use=(p,shift)=>{
    face(p)
    if(shift)s.keys.add('ShiftLeft')
    c.tap('KeyE');s.keys.clear()
  }
  // Four posts and a flat roof over one cell.
  function roof(i,j=0){
    for(const [a,b] of [[0,0],[1,0],[0,1],[1,1]])if(!c.b.slots.has([i+a,3,j+b,'PILLAR'].join('/')))make('pillar',i+a,3,j+b)
    return make('flat',i,7,j)
  }
  // Nobody can build across the yard, so walk over there first.
  function make(kind,i=0,h=3,j=0,q=0,t=1){
    const p=piece(kind,i,h,j,q,t)
    Object.assign(s,{x:p.x,z:p.z+4,y:3.68})
    return c.make(kind,i,h,j,q,t)
  }
  s.bag.load([])
  const has=(id,n=1)=>s.bag.set(id,n)
  return {...c,make,face,wait,use,roof,has,noises,quiet}
}

test('Eleven stations follow the original pieces, each with its own bill, hull and page in the plans',()=>{
  assert.deepEqual(kinds.slice(0,22),['foundation','floor','hatch','pillar','wall','door','window','half','rail','ladder','stairs','ramp',
    'flat','shed','gable','corner','spikes','gate','crate','bench','fire','barrel'])
  assert.deepEqual(kinds.slice(22),stations)
  assert.deepEqual(cost('wall',1),{wood:4});assert.deepEqual(cost('wall',2),{wood:4,hardware:2});assert.deepEqual(cost('wall',3),{metal:3,hardware:4})
  assert.deepEqual(cost('dryingRack',1),{wood:2,rope:1});assert.deepEqual(cost('alarm',1),{stick:2,wire:1})
  for(const kind of stations){
    assert.deepEqual(cost(kind,1),stationCost[kind])
    for(const tier of [1,2,3])for(const [id,n] of Object.entries(cost(kind,tier))){
      assert.ok(Number.isInteger(n)&&n>0);assert.ok(materials.includes(id),id);assert.ok(goods[id],id);assert.ok(materialName(id))
    }
    const p=piece(kind,0,0,0)
    assert.ok(p.halfX>0&&p.halfZ>0&&p.h>0&&p.h<=2.8);assert.ok(isStation(p));assert.equal(p.name,catalog[kind][0])
  }
  // The bill of one station is not a shared object that can be spent.
  cost('bunk',1).wood=0;assert.equal(cost('bunk',1).wood,3)
  const page=chapters.findIndex(([name])=>name==='Homestead')
  assert.deepEqual([...chapters[page][1]].sort(),[...stations].sort())
  for(const [i] of chapters.entries()){
    const areas=planAreas(i)
    for(const a of areas)for(const b of areas)if(a!==b)
      assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y)
    assert.ok(areas.every(a=>a.x>=36&&a.x+a.w<=2268&&a.y+a.h<=1500))
  }
})

test('Stations are paid for piece by piece, and what they hold survives a save',()=>{
  const {s,b,make}=yard(),made=stations.map((k,i)=>make(k,2*i-8,3,k==='alarm'?-4:0))
  for(const p of made){assert.ok(p.built);assert.deepEqual(p.paid,{...cost(p.kind,1)},p.kind)}
  const at=k=>made[stations.indexOf(k)]
  at('dryingRack').drying.push({id:'fish',t:.4,ruined:false},{id:'rabbit',t:.1,ruined:true})
  Object.assign(at('smoker'),{fuel:88,smoking:true,lit:true});at('cistern').water=4.25
  Object.assign(at('garden'),{planted:true,growth:.62});Object.assign(at('generator'),{fuel:7.5,running:true})
  Object.assign(at('campfire'),{fuel:210,lit:true});at('alarm').tripped=true;at('floodlight').charge=.3
  const saved=json(b.save()),state=json(b.save())
  b.load(saved)
  assert.deepEqual(json(b.save()),state)
  const again=k=>[...b.pieces.values()].find(p=>p.kind===k)
  assert.deepEqual(again('dryingRack').drying,[{id:'fish',t:.4,ruined:false},{id:'rabbit',t:.1,ruined:true}])
  assert.equal(again('cistern').water,4.25);assert.equal(again('garden').growth,.62)
  assert.ok(again('generator').running&&again('campfire').lit&&again('alarm').tripped)
  assert.equal(again('smoker').paid.metal,2);assert.equal(again('leanto').paid.tarp,1)
  // A row without the new columns still loads, with a cold and empty station.
  b.load(saved.map(r=>r.slice(0,18)))
  assert.equal(b.size,11);assert.deepEqual(again('dryingRack').drying,[]);assert.equal(again('generator').running,false)
  // The original pieces are written exactly as before.
  const wall=make('wall',0,3,6);assert.equal(b.save().find(r=>r[0]===wall.id).length,18)
  s.bag.load([]);b.action('demolish',again('campfire').id)
})

test('Meat dries on a rack under a roof, and the first rain ruins it without one',()=>{
  const {s,b,make,use,wait,has,roof}=yard(),rack=make('dryingRack',0)
  has('venison');has('fish',2);has('rabbit')
  assert.match(b.prompt(rack),/Hang venison.*No roof/)
  use(rack);use(rack);use(rack)
  assert.equal(rack.drying.length,3);assert.equal(s.bag.count('venison')+s.bag.count('rabbit'),0)
  use(rack);assert.equal(rack.drying.length,3)
  wait(100)
  assert.match(b.prompt(rack),/Drying.*5\d%/)
  assert.ok(rack.drying.every(a=>a.t>.5&&a.t<.6))
  s.weather={...pouring};wait(2)
  assert.ok(rack.drying.every(a=>a.ruined));assert.match(s.message,/roof/)
  use(rack);assert.deepEqual(rack.drying,[]);assert.equal(s.bag.count('jerky'),0)
  // The same rain on the same rack, now under a roof.
  roof(0);assert.ok(b.covered(rack))
  use(rack);assert.equal(rack.drying[0].id,'fish')
  wait(181);assert.equal(rack.drying[0].t,1)
  use(rack);assert.equal(s.bag.count('jerky'),1);assert.deepEqual(rack.drying,[])
})

test('A smokehouse burns wood or charcoal and is done in little more than a minute, rain or not',()=>{
  const {s,b,make,use,wait,has}=yard(),smoker=make('smoker',0)
  s.weather={...pouring};has('fish');has('venison')
  use(smoker);assert.equal(smoker.drying.length,0);assert.match(s.message,/charcoal/)
  has('charcoal')
  use(smoker);use(smoker)
  assert.equal(smoker.drying.length,2);assert.equal(s.bag.count('charcoal'),0)
  assert.ok(smoker.smoking&&smoker.lit)
  wait(76);assert.ok(!smoker.smoking)
  use(smoker)
  assert.deepEqual([s.bag.count('jerky'),s.bag.count('saltedFish')],[1,1])
  // What is left in the firebox is kept for the next batch.
  assert.ok(smoker.fuel>60&&smoker.fuel<80)
  assert.ok(!b.activeEmitters().fires.includes(smoker))
})

test('A workbench opens the manual unless something needs mending, and is felt from four metres',()=>{
  const {s,b,make,use,face}=yard(),bench=make('workbench',0)
  assert.ok(b.nearWorkbench(bench.x+4.4,bench.y,bench.z));assert.ok(!b.nearWorkbench(bench.x+4.6,bench.y,bench.z))
  assert.ok(!b.nearWorkbench(bench.x,bench.y+3.2,bench.z),'not from the storey above')
  let mended=0
  s.repairTools=p=>{assert.equal(p,bench);return !mended++}
  use(bench);assert.ok(!s.crafting.open);assert.equal(mended,1)
  use(bench);assert.ok(s.crafting.open)
  s.paper.close();s.paper.reset();s.mapProgress=0;face(bench);assert.ok(b.nearWorkbench())
})

test('A cistern collects rain, six litres of it, for drinking, bottles and the canteen',()=>{
  const {s,b,make,use,wait,has,roof}=yard(),tank=make('cistern',0)
  s.hydration=40;use(tank);assert.equal(s.hydration,40);assert.match(s.message,/Waiting for rain/)
  wait(60);const slow=tank.water
  s.weather={...pouring};wait(60)
  assert.ok(tank.water>slow*20&&tank.water<cisternLitres)
  wait(200);assert.equal(tank.water,cisternLitres)
  use(tank);assert.equal(s.hydration,85);assert.equal(tank.water,5.5)
  has('bottle',2);assert.match(b.prompt(tank),/Fill 2 bottles/)
  use(tank);assert.equal(s.bag.count('cleanWater'),2);assert.equal(s.bag.count('bottle'),0);assert.equal(tank.water,3.5)
  has('canteen');s.survival.canteen=0
  use(tank);assert.equal(s.survival.canteen,4);assert.equal(tank.water,1.5);assert.equal(s.bag.count('canteen'),1)
  // Rain has to be able to reach it.
  s.weather={...pouring};wait(5);const open=tank.water;assert.ok(open>1.5)
  roof(0);assert.ok(b.covered(tank));wait(60);assert.equal(tank.water,open)
})

test('Seeds go in with a shovel or slowly by hand, and rain brings the harvest forward',()=>{
  const {s,b,make,use,wait,has,events}=yard(),[a,c]=[make('garden',0),make('garden',2)]
  use(a);assert.ok(!a.planted&&!b.job)
  has('seeds',3);has('shovel')
  use(a);assert.equal(b.job.p,a);assert.ok(events.some(([e,p])=>e==='dig'&&p===a),'the name the sound goes by')
  b.step(1);assert.ok(!a.planted);b.step(.5);assert.ok(a.planted&&!b.job);assert.equal(s.bag.count('seeds'),2)
  has('shovel',0)
  use(c);b.step(1.5);assert.ok(!c.planted);b.step(2);b.step(1.1);assert.ok(c.planted)
  wait(100);near(a.growth,(100+3.1)/(1.5*dayLength),.004)
  // Under rain it takes less than half as long.
  s.weather={...pouring};let n=0
  while(a.growth<1&&n<3000){wait(10);n+=10}
  assert.ok(n<1.5*dayLength*.55,n+' s')
  use(a);assert.deepEqual([s.bag.count('herbs'),s.bag.count('food')],[3,2]);assert.ok(!a.planted)
  // Walking off in the middle of the job leaves the seeds in the pack.
  has('shovel',0);use(a);s.x+=9;b.step(6);assert.ok(!a.planted&&!b.job);assert.equal(s.bag.count('seeds'),1)
})

test('A generator burns fuel from the can, lights floodlights in reach and is heard until it stops',()=>{
  const {s,b,make,use,wait,has,noises,quiet}=yard()
  const gen=make('generator',0),lamp=make('floodlight',4),far=make('floodlight',12)
  use(gen);assert.ok(!gen.running);assert.match(s.message,/fuel can/)
  has('jerrycan')
  use(gen);near(gen.fuel,generatorLitres);near(fuelCarried(s.bag),20-generatorLitres)
  use(gen);assert.ok(gen.running)
  assert.ok(lamp.powered);assert.ok(!far.powered,'36 m away')
  assert.deepEqual(b.activeEmitters().generators,[gen]);assert.deepEqual(b.activeEmitters().floodlights,[lamp])
  assert.ok(noises.some(n=>n.kind==='generator'&&n.key===gen.id))
  wait(240);near(gen.fuel,generatorLitres-1,.02)
  use(gen);assert.ok(!gen.running&&!lamp.powered);assert.ok(quiet.includes(gen.id))
  // It also stops by itself.
  has('jerrycan',0);use(gen);assert.ok(gen.running&&lamp.powered)
  gen.fuel=.01;wait(4);assert.ok(!gen.running&&!lamp.powered);assert.match(s.message,/dry/)
  // A lamp of its own runs off the battery it was built with, then another.
  use(far);assert.ok(far.on&&far.powered)
  wait(430);assert.ok(!far.powered&&far.charge===0)
  use(far);assert.match(s.message,/battery/)
  has('battery');use(far);assert.ok(far.powered);assert.equal(s.bag.count('battery'),0)
  use(far);assert.ok(!far.powered)
})

test('Tin cans ring once for an infected, stay down until the wire is reset and stop nobody',()=>{
  const {s,b,make,use,wait,noises,events,space}=yard(),wire=make('alarm',0,3,-1,0)
  const actor={x:wire.x,y:2,z:wire.z+6,alive:true}
  s.infected={actors:[actor],horde:{},step(){}}
  wait(2);assert.ok(!wire.tripped);assert.match(b.prompt(wire),/Alarm set/)
  actor.z=wire.z+2.1;wait(1)
  assert.ok(wire.tripped);assert.equal(s.message,'Perimeter alarm tripped!')
  assert.equal(events.filter(([e])=>e==='tinAlarm').length,1);assert.equal(noises.filter(n=>n.kind==='tinAlarm').length,1)
  wait(3);assert.equal(events.filter(([e])=>e==='tinAlarm').length,1)
  actor.alive=false
  use(wire);assert.ok(!wire.tripped);wait(2);assert.ok(!wire.tripped)
  // No collider, and not a wall that a horde would have to break.
  assert.ok(!(space.near(wire.x,wire.z)??[]).some(o=>o.build===wire));assert.notEqual(wire.type,'WALL')
})

test('A campfire is lit with sticks, warms within reach, burns down faster in rain and opens the cooking pages',()=>{
  const {s,b,make,use,wait,has}=yard(),fire=make('campfire',0),brazier=make('fire',5)
  assert.ok(!b.nearFire(fire.x,fire.y,fire.z));assert.ok(b.nearFire(brazier.x,brazier.y,brazier.z))
  use(fire);assert.ok(!fire.lit)
  has('stick',2);use(fire);assert.ok(fire.lit);assert.equal(s.bag.count('stick'),1);assert.equal(fire.fuel,60)
  assert.ok(b.nearFire());assert.ok(b.nearFire(fire.x+4.4,fire.y,fire.z));assert.ok(!b.nearFire(fire.x-4.6,fire.y,fire.z))
  assert.deepEqual(b.activeEmitters().fires.map(p=>p.id).sort(),[brazier.id,fire.id].sort())
  use(fire);assert.equal(fire.fuel,120);wait(20);near(fire.fuel,100)
  s.weather={rain:.5};wait(20);near(fire.fuel,60)
  s.weather={...dry};s.survival.discover(['venison'])
  use(fire);assert.ok(s.crafting.open)
  s.paper.reset();s.mapProgress=0
  wait(61);assert.ok(!fire.lit&&!b.nearFire(fire.x,fire.y,fire.z))
  has('stick');s.weather={...pouring};use(fire);assert.ok(!fire.lit);assert.match(s.message,/wet/)
})

test('A lean-to and a bunk are for resting, and only the tarp keeps the rain off',()=>{
  const {s,b,make,use}=yard(),[tarp,bunk]=[make('leanto',0),make('bunk',4)],rests=[]
  s.restAt=p=>rests.push(p.kind)
  use(tarp);use(bunk);assert.deepEqual(rests,['leanto','bunk'])
  assert.ok(b.nearShelter(tarp.x+2.4,tarp.y,tarp.z));assert.ok(!b.nearShelter(tarp.x+2.6,tarp.y,tarp.z))
  assert.ok(!b.nearShelter(bunk.x,bunk.y,bunk.z))
  // The open side can be walked into.
  const p={x:tarp.x,z:tarp.z+.3};s.space.slide(p,tarp.y);near(p.x,tarp.x,.02);near(p.z,tarp.z+.3,.02)
})

test('In a squad the host keeps the stations, and two people cannot take the same strip',()=>{
  const {all,run,land,quiet}=squad(2),[host,guest]=all.map(v=>v.s)
  for(const v of all){
    v.s.space.wrecks=[];v.s.forest={trunks:[]}
    v.s.harvest=createHarvest(v.s);v.s.build=createBuilding(v.s)
  }
  all.forEach((v,i)=>land(v,28.6,31.6+i));quiet();run(.5)
  const plan=piece('dryingRack',9,3,9)
  assert.ok(host.build.place(plan),host.message)
  for(const [id,n] of Object.entries(cost('dryingRack',1))){host.bag.add(id,n);for(let i=0;i<n;i++)assert.ok(host.build.feed(host.build.pieces.get(plan.id)))}
  run(.5)
  const [a,b]=[host,guest].map(s=>s.build.pieces.get(plan.id))
  assert.ok(a.built&&b.built);assert.equal(b.paid.rope,1);assert.equal(b.paid.wood,2)
  guest.bag.add('venison',1)
  assert.equal(guest.build.covered(b),false)
  const hang=s=>{Object.assign(s,{yaw:Math.atan2(s.x-plan.x,s.z-plan.z)});const d=Math.hypot(s.x-plan.x,s.z-plan.z);s.pitch=Math.atan2(plan.y+1-s.y,d);s.build.use()}
  hang(guest);run(.5)
  assert.equal(a.drying.length,1,guest.message);assert.equal(b.drying.length,1);assert.equal(guest.bag.count('venison'),0)
  a.drying[0].t=1;b.drying[0].t=1
  hang(guest);hang(host);run(.6)
  assert.equal(host.bag.count('jerky')+guest.bag.count('jerky'),1)
  assert.equal(a.drying.length+b.drying.length,0)
})

// ---- Engines ----
const flat={height:()=>5}
const parked=(more={})=>Object.assign(new Jeep(flat,new SpatialGrid(),0,0),more)
function drive(car,seconds,...controls){
  const keys=new Set(controls)
  for(let i=0;i<Math.round(240*seconds);i++)car.step(1/240,keys)
  return car
}

test('A plain Jeep never runs dry. A survival one burns a tank in about twenty-five minutes',()=>{
  const plain=parked()
  assert.deepEqual([plain.fuel,plain.battery,plain.health,plain.consumeFuel],[1,1,1,false])
  drive(plain,5,'KeyW');assert.deepEqual([plain.fuel,plain.battery,plain.health],[1,1,1])
  // The same pedals give the same road while there is fuel in it.
  const car=drive(parked({consumeFuel:true}),5,'KeyW')
  assert.equal(car.speed,plain.speed);assert.equal(car.z,plain.z)
  const idle=parked({consumeFuel:true});idle.start();drive(idle,20)
  const slow=1-idle.fuel
  const fast=parked({consumeFuel:true});drive(fast,20,'KeyW')
  assert.ok(1-fast.fuel>slow*4)
  const minutes=20/(1-fast.fuel)/60
  assert.ok(minutes>16&&minutes<28,minutes+' min flat out')
})

test('An empty tank, a flat battery or a wrecked engine will not start, and says so',()=>{
  for(const [state,fault] of [[{fuel:0},'fuel'],[{battery:.02},'battery'],[{battery:.05},'battery'],[{health:.1},'engine']]){
    const heard=[],car=parked({consumeFuel:true,emit:n=>heard.push(n),...state})
    drive(car,1,'KeyW')
    assert.equal(car.speed,0);assert.equal(car.fault,fault);assert.ok(car.crankFail>0);assert.deepEqual(heard,['engineCrankFail'])
    drive(car,2,'KeyW');assert.ok(heard.length>1,'tries again')
    if(fault==='fuel')assert.equal(car.refuel(9),9)
    if(fault==='battery')car.charge(.5)
    if(fault==='engine')car.repair(.4)
    drive(car,4,'KeyW');assert.ok(car.speed>3&&car.running&&!car.fault,fault)
  }
  // It stalls on the road and coasts, still braking and steering.
  const car=drive(parked({consumeFuel:true}),5,'KeyW');car.fuel=0
  const v=car.speed;drive(car,.5,'KeyW');assert.ok(!car.running&&car.speed<v&&car.speed>0)
  drive(car,2,'Space');assert.equal(car.speed,0);assert.ok(car.rpm<5)
})

test('Driving charges the battery, headlights on a stopped car drain it and the horn sounds from it',()=>{
  const car=parked({consumeFuel:true,battery:.5})
  drive(car,20,'KeyW');assert.ok(car.battery>.48)
  const before=car.battery;drive(car,20,'KeyW');assert.ok(car.battery>before)
  const dark=parked({consumeFuel:true,battery:.5,lights:true})
  drive(dark,30);assert.ok(dark.battery<.49)
  const heard=[];dark.emit=n=>heard.push(n)
  assert.ok(dark.honk());assert.equal(dark.horn,1);assert.deepEqual(heard,['carHorn'])
  drive(dark,1);assert.equal(dark.horn,0)
  dark.battery=.01;assert.equal(dark.honk(),false)
})

test('A hard crash costs condition, a crippled car limps and runs hot, and parts put it right',()=>{
  const space=new SpatialGrid(),car=new Jeep(flat,space,0,0)
  car.consumeFuel=true
  space.add({x:0,z:-60,halfX:6,halfZ:1,y:5,h:4})
  drive(car,8,'KeyW');const dent=1-car.health
  assert.ok(dent>.1&&dent<.6,dent+'')
  // Nudging the same wall does nothing more.
  drive(car,1,'KeyS');const health=car.health;drive(car,.9,'KeyW');drive(car,3,'KeyW');assert.equal(car.health,health)
  const lame=drive(parked({consumeFuel:true,health:.3}),20,'KeyW'),sound=drive(parked({consumeFuel:true}),20,'KeyW')
  assert.ok(lame.speed<sound.speed*.65&&lame.speed>5)
  drive(lame,150);assert.ok(lame.coolant>104&&lame.coolant<=112)
  near(lame.repair(.4),.4);near(lame.health,.7);near(lame.repair(9),.3)
  assert.deepEqual([tankSize.jeep,tankSize.wagon,tankSize.pickup],[45,55,75])
})

// ---- Fleet ----
function garage(mode='survival'){
  const {s,told}=valley(),{fleet}=s
  fleet.setupSurvivalFleet(mode)
  s.build=null;s.wildlife=null
  s.bag.resize(40)
  Object.assign(s,{phase:'ground',grounded:true})
  const beside=(car,d=-1.7)=>Object.assign(s,{x:car.x+d*Math.cos(car.yaw),z:car.z-d*Math.sin(car.yaw),y:3.68,yaw:0,pitch:-.1,phase:'ground',grounded:true})
  const go=(seconds,...keys)=>{for(const k of keys)s.keys.add(k);for(let i=0;i<seconds*240;i++)fleet.step(s,1/240);s.keys.clear()}
  return {s,told,fleet,beside,go}
}

test('A survival fleet has two cars that start and nine to bring back. Classic cars are all sound',()=>{
  const {fleet}=garage(),state=i=>{const {fuel,battery,health}=fleet.cars[i];return [fuel,battery,health]}
  assert.deepEqual(state(0),[.24,.78,.92]);assert.deepEqual(state(7),[.32,.45,.85])
  assert.equal(fleet.cars[7].kind,'wagon');assert.equal(fleet.cars.length,11)
  for(const [i,car] of fleet.cars.entries()){
    assert.equal(car.consumeFuel,true);assert.equal(car.fuelCap,tankSize[car.kind])
    if(i===0||i===7){assert.equal(car.fault,'');assert.ok(car.health>.35);continue}
    assert.ok(car.fault||car.health<.35,'car '+i+' needs work')
    // Nothing is beyond repair.
    car.refuel(20);car.charge(.5);car.repair(.5);assert.equal(car.fault,'')
  }
  fleet.reset();assert.deepEqual(state(0),[.24,.78,.92]);assert.equal(fleet.worldMode,'survival')
  fleet.setupSurvivalFleet('classic')
  for(const i of fleet.cars.keys()){assert.deepEqual(state(i),[1,1,1]);assert.equal(fleet.cars[i].consumeFuel,false)}
  assert.equal(valley().s.fleet.worldMode,'classic')
})

test('The first Jeep starts and drives, and stops for good when its tank is empty',()=>{
  const {s,told,fleet,beside,go}=garage(),car=fleet.cars[0]
  beside(car);assert.match(fleet.prompt(s),/Drive/)
  assert.ok(fleet.enter(s));assert.equal(s.vehicle,car);assert.ok(car.running)
  go(4,'KeyW');assert.ok(car.speed>4&&car.fuel<.24)
  car.fuel=0;go(8,'Space')
  assert.match(s.message,/fuel/i)
  go(1,'KeyW');assert.ok(told.includes('engineCrankFail'));assert.equal(car.speed,0)
  // The horn carries, and attracts.
  s.worldMode='survival'
  const noises=[];s.ecology={emitNoise:(k,x,z)=>noises.push([k,x,z]),reset(){}}
  assert.ok(fleet.honk(s));assert.deepEqual(noises,[['carHorn',car.x,car.z]]);assert.equal(told.filter(e=>e==='carHorn').length,1)
  fleet.exit(s,car);assert.equal(s.phase,'ground');assert.ok(!car.running)
})

test('A can, a battery and spare parts bring a dead car back, worst fault first',()=>{
  const {s,fleet,beside}=garage(),car=fleet.cars[10]
  beside(car)
  assert.equal(fleet.serviceCar(s,car),false);assert.match(s.message,/fuel.*battery.*parts/)
  s.bag.add('jerrycan',1);s.bag.add('battery',2);s.bag.add('parts',1);s.bag.add('metal',1)
  assert.match(fleet.prompt(s),/Refuel/)
  // Shift and E is the same job from the keyboard.
  s.keys.add('ShiftLeft');assert.ok(fleet.enter(s));s.keys.clear()
  assert.equal(s.vehicle,null);near(car.fuel,20/75,1e-3);assert.equal(fuelCarried(s.bag),0)
  assert.ok(fleet.serviceCar(s,car));near(car.battery,.5,1e-6);assert.equal(s.bag.count('battery'),1)
  assert.ok(fleet.serviceCar(s,car));assert.ok(car.battery>.6)
  assert.ok(fleet.serviceCar(s,car));assert.equal(car.health,1);assert.equal(s.bag.count('parts'),0)
  assert.equal(car.fault,'')
  // Only what fits leaves the can.
  car.fuel=.9;pourFuel(s.bag,20);assert.ok(fleet.serviceCar(s,car));near(fuelCarried(s.bag),12.5,1e-3)
})

test('A roof rack adds five places to a wagon and nothing else',()=>{
  const {s,fleet,beside}=garage(),wagon=fleet.cars[7]
  wagon.cargo.stash.store.add('wood',5)
  assert.equal(fleet.fitRoofRack(s,wagon),false)
  for(const [id,n] of Object.entries(rackCost))s.bag.add(id,n)
  assert.equal(fleet.fitRoofRack(s,fleet.cars[0]),false);assert.equal(fleet.fitRoofRack(s,fleet.cars[4]),false)
  beside(wagon);assert.ok(fleet.fitRoofRack(s,wagon))
  assert.ok(wagon.roofRack);assert.equal(wagon.cargo.stash.store.size,20);assert.equal(wagon.cargo.stash.store.count('wood'),5)
  assert.equal(s.bag.count('metal'),0);assert.equal(fleet.fitRoofRack(s,wagon),false)
})

// Back a Fjord up to a trailer without the drive over there.
function coupled(g=garage()){
  const {fleet}=g,car=fleet.cars[4],trailer=fleet.trailers[0]
  car.repair(1);car.charge(1);car.refuel(99)
  fleet.rest(car,trailer.x-Math.sin(trailer.yaw)*3.7,trailer.z-Math.cos(trailer.yaw)*3.7,trailer.yaw)
  return {...g,car,trailer}
}

test('Two log trailers wait at the scale house and the garage. Only a Fjord backed up to one can take it',()=>{
  const {s,fleet,car,trailer,beside}=coupled()
  assert.deepEqual(fleet.trailers.map(t=>[t.x,t.z]),[[122,196],[78,120]])
  assert.equal(fleet.hitchTrailer(fleet.cars[0]),false);assert.equal(fleet.hitchTrailer(fleet.cars[6]),false)
  assert.ok(fleet.hitchTrailer(car));assert.equal(car.trailer,trailer);assert.equal(trailer.car,car)
  assert.equal(trailer.cargo.stash.store.size,20)
  // The socket sits on the ball.
  near(trailer.x-1.632*Math.sin(trailer.yaw),car.x+2.15*Math.sin(car.yaw),1e-6)
  near(trailer.z-1.632*Math.cos(trailer.yaw),car.z+2.15*Math.cos(car.yaw),1e-6)
  assert.ok(fleet.hitchTrailer(car));assert.equal(car.trailer,null);assert.equal(trailer.car,null)
  // From the ground, by the coupling, with E.
  beside(car);Object.assign(s,{x:trailer.x+.9,z:trailer.z-1.632,pitch:-.8})
  assert.match(fleet.prompt(s),/Hitch trailer/);assert.ok(fleet.enter(s));assert.equal(car.trailer,trailer);assert.equal(s.vehicle,null)
  assert.match(fleet.prompt(s),/Unhitch/)
  assert.equal(fleet.box(trailer.cargo.id),trailer.cargo);assert.equal(fleet.box(1004),car.cargo)
})

test('A standing trailer is solid, stands on whatever deck is under it and can be backed into to couple',()=>{
  const {s,fleet,car,trailer,beside,go}=coupled()
  // Reverse from ten metres off and never lift.
  fleet.rest(car,trailer.x,trailer.z-10,0);beside(car);assert.ok(fleet.enter(s))
  go(8,'KeyS')
  assert.equal(car.speed,0);assert.ok(car.z<trailer.z-2.6&&car.z>trailer.z-4,'stopped at '+(trailer.z-car.z))
  fleet.exit(s,car);assert.ok(fleet.hitchTrailer(car))
  for(const b of trailer.bounds)assert.ok(b.y<trailer.y+.1&&b.y+b.h>trailer.y+1)
  // A weighbridge a hand's width high.
  const other=garage(),t=other.fleet.trailers[0],deck={x:t.x,z:t.z,y:2,h:.25,halfX:2.3,halfZ:8,deck:true}
  assert.equal(t.y,2)
  other.s.land.decks=other.s.space;other.s.space.add(deck);other.fleet.reset()
  near(t.y,2.25);assert.ok(t.bounds.every(b=>b.y>2.1))
})

test('A trailer follows the pickup round a bend, folds when backed up and slows it down',()=>{
  const {s,fleet,car,trailer,beside,go}=coupled()
  for(let i=0;i<20;i++)assert.equal(trailer.cargo.stash.store.add('log',1),0)
  assert.equal(trailer.cargo.stash.store.add('log',1),1)
  assert.ok(fleet.hitchTrailer(car));beside(car);fleet.enter(s);assert.equal(s.vehicle,car)
  // Room to swing: this valley is empty out here.
  const start=[trailer.x,trailer.z]
  go(5,'KeyW')
  assert.ok(Math.hypot(trailer.x-start[0],trailer.z-start[1])>15)
  near(trailer.yaw,car.yaw,1e-6)
  const loaded=car.speed,solo=drive(Object.assign(new Jeep(flat,new SpatialGrid(),0,0),{kind:'pickup'}),5,'KeyW')
  assert.ok(loaded<solo.speed*.9)
  const lag=()=>Math.atan2(Math.sin(car.yaw-trailer.yaw),Math.cos(car.yaw-trailer.yaw))
  go(1.2,'KeyW','KeyA');assert.ok(lag()>.05&&lag()<1.09,'cuts the corner '+lag())
  near(Math.hypot(trailer.x-1.632*Math.sin(trailer.yaw)-car.x-2.15*Math.sin(car.yaw),
    trailer.z-1.632*Math.cos(trailer.yaw)-car.z-2.15*Math.cos(car.yaw)),0,1e-6)
  go(4,'KeyW');assert.ok(Math.abs(lag())<.03,'straightens out')
  go(4,'Space');go(5,'KeyS','KeyA');assert.ok(Math.abs(lag())>.3&&Math.abs(lag())<=1.081,'jackknifes '+lag())
  go(2,'Space');fleet.exit(s,car);assert.equal(s.phase,'ground')
  assert.equal(trailer.bounds.length,3)
})

test('A tree stops the trailer as well as the truck, and there is always a way back out',()=>{
  const {s,fleet,car,trailer,beside,go}=coupled()
  fleet.hitchTrailer(car);beside(car);fleet.enter(s)
  go(3,'KeyW');go(3,'Space')
  const [x,z]=[trailer.x+3.2*Math.sin(trailer.yaw),trailer.z+3.2*Math.cos(trailer.yaw)]
  s.space.add({x,z,r:.3,y:2,h:9,treeId:1,surface:'bark'})
  go(6,'KeyS')
  assert.ok(Math.hypot(trailer.x-x,trailer.z-z)>1.9,'did not back through it')
  const held=[car.x,car.z];go(1,'Space');go(3,'KeyW')
  assert.ok(Math.hypot(car.x-held[0],car.z-held[1])>2)
})

test('Tanks, racks, trailers and their loads come back from a save. A run from before them starts fresh',()=>{
  const {fleet,car,trailer}=coupled()
  fleet.hitchTrailer(car);trailer.cargo.stash.store.add('log',7)
  Object.assign(fleet.cars[0],{fuel:.11,battery:.6,health:.4});fleet.setCarState(fleet.cars[5],[.5,.5,.5,1,40])
  const parked=json(fleet.cars.map(c=>[c.x,c.z,c.yaw])),saved=json(fleet.save())
  const other=garage().fleet
  other.reset(parked);assert.ok(other.load(saved))
  assert.deepEqual([other.cars[0].fuel,other.cars[0].battery,other.cars[0].health],[.11,.6,.4])
  assert.equal(other.cars[5].cargo.stash.store.size,20);assert.ok(other.cars[5].roofRack)
  assert.equal(other.cars[4].trailer,other.trailers[0]);assert.equal(other.trailers[0].cargo.stash.store.count('log'),7)
  assert.deepEqual(json(other.save()),saved)
  assert.equal(other.load(undefined),false);assert.equal(other.load({cars:'?'}),false)
  other.reset();assert.equal(other.cars[4].trailer,null);assert.equal(other.trailers[0].cargo.stash.store.count('log'),0)
})

// ---- Woods and wrecks ----
function woods(){
  const {s,told}=valley()
  s.build=null
  const trees=Array.from({length:12},(_,treeId)=>({x:40+treeId*6,y:2,z:-20,r:.28,h:16,treeId,surface:'bark'}))
  const wrecks=[0,1,2].map(wreckId=>({x:-40-10*wreckId,y:2,z:-20,h:1.1,halfX:1,halfZ:2,wreckId,yield:2}))
  for(const o of [...trees,...wrecks])s.space.add(o)
  s.space.wrecks=wrecks;s.forest={trunks:trees}
  s.harvest=createHarvest(s)
  s.bag.resize(40)
  Object.assign(s,{phase:'ground',grounded:true})
  const at=(x,z)=>Object.assign(s,{phase:'ground',grounded:true,x,z,y:3.68,yaw:0,pitch:-.3})
  const chop=t=>{at(t.x,t.z+1.3);return s.harvest.strike({surface:'bark',object:t})}
  return {s,told,trees,wrecks,at,chop}
}

test('A saw fells in one cut, for a sip of fuel and a noise the whole valley hears',()=>{
  const {s,told,trees,chop}=woods(),noises=[]
  s.worldMode='survival'
  s.ecology={emitNoise:(kind,x,z)=>noises.push([kind,x]),reset(){}}
  s.bag.add('modernAxe',1);s.readyAxe('modernAxe')
  chop(trees[0]);assert.equal(s.harvest.chops.get(0),2);chop(trees[0]);assert.ok(trees[0].felled)
  s.bag.add('chainsaw',1);assert.ok(s.readyAxe('chainsaw'))
  assert.equal(chop(trees[1]),false);assert.ok(!trees[1].felled);assert.match(s.message,/fuel/)
  s.bag.add('jerrycan',1)
  chop(trees[1]);assert.ok(trees[1].felled);near(fuelCarried(s.bag),19.75)
  assert.ok(told.includes('chainsawRev'));assert.deepEqual(noises.at(-1),['chainsaw',trees[1].x])
  assert.equal(noises.filter(([k])=>k==='chopAxe').length,2)
  // The real ecology knows both sounds.
  const eco=createEcology({mode:'survival'})
  assert.ok(eco.emitNoise('chainsaw',0,0).radius>eco.emitNoise('chopAxe',0,0).radius*2)
})

test('About half of all trees give resin, the same ones for everybody',()=>{
  const {s,trees,chop}=woods()
  s.bag.add('hatchet',1);s.readyAxe('hatchet')
  for(const t of trees){chop(t);chop(t);assert.ok(t.felled)}
  assert.equal(s.bag.count('resin'),trees.filter(t=>hasResin(t.treeId)).length)
  const share=Array.from({length:4000},(_,i)=>+hasResin(i)).reduce((a,b)=>a+b)/4000
  assert.ok(share>.46&&share<.54,share+'')
  const finds={}
  for(let i=0;i<4000;i++)for(const kind of ['stick','rock']){const id=foragedWith(i,kind);finds[id]=(finds[id]??0)+1}
  assert.ok(finds.fiber>300&&finds.herbs>300&&finds.feather>200&&finds.null>4000)
  for(const id of Object.keys(finds))assert.ok(id==='null'||goods[id])
})

test('A wreck gives up a few litres once, into a can or bottles, and its steel as before',()=>{
  const {s,told,wrecks,at}=woods(),[w]=wrecks,total=wreckLitres(0)
  for(let i=0;i<31;i++)assert.ok(wreckLitres(i)>=2&&wreckLitres(i)<=5)
  at(w.x,w.z+3.2)
  const siphon=()=>{s.keys.add('ShiftLeft');assert.ok(s.harvest.use());s.keys.clear()}
  siphon();assert.match(s.message,/can or a bottle/);assert.equal(s.harvest.fuelLeft(w),total)
  assert.match(s.harvest.prompt(),/Salvage steel/)
  s.bag.add('bottle',1);siphon()
  assert.equal(fuelCarried(s.bag),1);near(s.harvest.fuelLeft(w),total-1);assert.ok(told.includes('fuelSiphon'))
  s.bag.add('jerrycan',1);drawFuel(s.bag,99)
  assert.match(s.harvest.prompt(),/Siphon fuel/)
  assert.ok(s.fleet.siphonWreck(s,w));near(fuelCarried(s.bag),total-1);assert.equal(s.harvest.fuelLeft(w),0)
  siphon();assert.match(s.message,/dry/)
  // Steel is a separate count.
  s.harvest.use();s.harvest.use();assert.equal(s.bag.count('metal'),2);assert.equal(s.harvest.salvaged.get(0),2)
  const saved=json(s.harvest.save()),other=woods().s
  other.harvest.load(saved);assert.equal(other.harvest.fuelLeft(0),0);assert.equal(other.harvest.fuelLeft(1),wreckLitres(1))
  other.harvest.apply([['g',1,99],['g',1,-1],['g',1,'x'],['g',77,1]]);assert.equal(other.harvest.fuelLeft(1),wreckLitres(1))
})

test('Logs go into the trailer from behind it, or past a full bed',()=>{
  const {s,fleet,car,trailer}=coupled()
  s.forest={trunks:[]};s.space.wrecks=[];s.harvest=createHarvest(s)
  fleet.hitchTrailer(car)
  const behind=(o,d)=>Object.assign(s,{x:o.x+d*Math.sin(o.yaw),z:o.z+d*Math.cos(o.yaw),y:3.68,yaw:o.yaw,pitch:-.2,phase:'ground',grounded:true})
  behind(trailer,2.6);assert.equal(s.harvest.cargo(),trailer.cargo)
  s.logs=2;s.harvest.use();assert.equal(s.logs,1);assert.equal(trailer.cargo.stash.store.count('log'),1)
  // Beside the drawbar, at the tailgate.
  Object.assign(s,{x:car.x+1.1*Math.cos(car.yaw)+2.2*Math.sin(car.yaw),z:car.z-1.1*Math.sin(car.yaw)+2.2*Math.cos(car.yaw),yaw:car.yaw+.7})
  assert.equal(s.harvest.cargo(),car.cargo)
  s.harvest.use();assert.equal(car.cargo.stash.store.count('log'),1)
  car.cargo.stash.store.add('metal',400);s.logs=1
  assert.match(s.harvest.prompt(),/Load log.*Log trailer/)
  s.harvest.use();assert.equal(s.logs,0);assert.equal(trailer.cargo.stash.store.count('log'),2)
  trailer.cargo.stash.store.add('metal',400);s.logs=1;s.harvest.use();assert.equal(s.logs,1);assert.match(s.message,/full/)
})

// ---- Stations while nobody is watching ----
test('A rest in bed moves the drying rack, garden, cistern, generator and campfire on by just as long',()=>{
  const {s,make}=yard(),at=Object.fromEntries(['dryingRack','garden','cistern','generator','campfire'].map((k,i)=>[k,make(k,3*i-6)]))
  at.dryingRack.drying.push({id:'fish',t:0,ruined:false});at.garden.planted=true
  Object.assign(at.generator,{fuel:9,running:true});Object.assign(at.campfire,{fuel:800,lit:true})
  const water=at.cistern.water,{time}=s
  s.survival.fatigue=.8;assert.ok(s.restAt());s.step(7);assert.ok(!s.sleeping)
  const passed=s.time-time;assert.ok(passed>130,passed+' s')
  near(at.dryingRack.drying[0].t,passed/180,.02);near(at.garden.growth,passed/(1.5*dayLength),.002)
  near(at.cistern.water-water,passed*.0015,.01);near(at.generator.fuel,9-passed/240,.02);near(at.campfire.fuel,800-passed,2)
  // A whole night finishes the batch, burns the fire down and stops there.
  s.time=(22-8.25)/24*dayLength;s.survival.fatigue=.9;assert.ok(s.restAt());s.step(7);assert.ok(!s.sleeping)
  assert.equal(at.dryingRack.drying[0].t,1);assert.ok(at.garden.growth>.3&&at.generator.fuel<7.5&&at.campfire.fuel<300)
})

test('The homestead of a squad goes on while its host waits for the next helicopter',()=>{
  const {all,run,land,quiet}=squad(2),[host,guest]=all.map(v=>v.s)
  for(const v of all){
    v.s.space.wrecks=[];v.s.forest={trunks:[]}
    v.s.harvest=createHarvest(v.s);v.s.build=createBuilding(v.s)
  }
  all.forEach((v,i)=>land(v,28.6,31.6+i));quiet();run(.5)
  const plan=piece('dryingRack',9,3,9);assert.ok(host.build.place(plan),host.message)
  for(const [id,n] of Object.entries(cost('dryingRack',1))){host.bag.add(id,n);for(let i=0;i<n;i++)assert.ok(host.build.feed(host.build.pieces.get(plan.id)))}
  const rack=host.build.pieces.get(plan.id);rack.drying.push({id:'fish',t:0,ruined:false})
  host.stoves.set(0,{lit:true,fuel:100});run(.5)
  host.perish();assert.equal(host.phase,'lost');const {t}=rack.drying[0]
  run(20);assert.equal(host.phase,'lost')
  near(rack.drying[0].t-t,20/180,.01);near(host.stoves.get(0).fuel,79.5,1)
  assert.ok(guest.build.pieces.get(plan.id).drying[0].t>.05,'and the guest is told')
})

test('An engine counts as running only while it runs, for the driver and for those who watch',()=>{
  for(const mode of ['survival','classic']){
    const {s,fleet,beside,go}=garage(mode),car=fleet.cars[0]
    assert.ok(!car.running);beside(car);fleet.enter(s);assert.ok(car.running,mode)
    go(1,'KeyW');assert.ok(car.running&&car.speed>0)
    fleet.exit(s,car);assert.ok(!car.running)
  }
  for(const [k,v] of [['fuel',0],['battery',.02],['health',.1]]){
    const {s,told,fleet,beside,go}=garage(),car=fleet.cars[0]
    beside(car);fleet.enter(s);car[k]=v;go(.05);assert.equal(car.running,false,k);assert.equal(told.filter(e=>e==='stall').length,0)
    assert.match(s.message,/fuel|flat|wrecked/i);go(1,'KeyW');assert.equal(car.running,false,k);assert.ok(car.rpm<50)
    fleet.exit(s,car);beside(car);fleet.enter(s);assert.equal(car.running,false,k)
  }
  const {fleet}=garage(),car=fleet.cars[0],report=more=>({...Object.fromEntries('x y z yaw pitch roll speed steer wheelTurn distance odometer rpm gear throttle brake impact'.split(' ').map(k=>[k,car[k]])),suspension:[0,0,0,0],...more})
  fleet.follow(car,report({rpm:820}));assert.ok(car.running)
  fleet.follow(car,report({rpm:12}));assert.ok(!car.running)
  fleet.follow(car,report({rpm:900}));fleet.setCarState(car,[0,.5,.5]);assert.ok(!car.running)
  fleet.follow(car,report({rpm:900}));assert.ok(!car.running);car.refuel(9);fleet.follow(car,report({rpm:900}));assert.ok(car.running)
  fleet.rest(car);assert.ok(!car.running)
  const calm=garage('classic').fleet,jeep=calm.cars[0];calm.follow(jeep,report({rpm:800}));assert.ok(jeep.running)
})
