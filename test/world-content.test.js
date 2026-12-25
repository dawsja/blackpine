import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {boundary,cabins,createLand,posts} from '../src/wild/land.js'
import {goods,backpacks} from '../src/wild/inventory.js'
import {guns,firearms,SpatialGrid} from '../src/wild/simulation.js'
import {gunAmmo,isCaliberAmmo,recipeById,survivalGoods} from '../src/wild/survival-catalog.js'
import {dayLength,weatherAt} from '../src/wild/weather.js'
import {snowCover} from '../src/wild/winter.js'
import {DISTRICTS,LANDMARKS,LOCKS,LOOT,LOOT_IDS,NOTES,PROJECTS,SCARCE,SPRINGS,TYPES,WATER,WRECKS,bearingTo,
  createContainers,createProjects,createReplenish,createWorldContent,districtAt,gridSquare,isDepleted,loadReplenish,milling,
  openContainer,readNote,returnItem,saveReplenish,skiffBerths,skiffRoute,squadScale,startSearch,stepWorldReplenish,
  takeFlotsam,takeItem,waterSourceAt} from '../src/wild/world-content.js'

const land=createLand()
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const close=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,a+' is not '+b)

// A survivor with a pack of `space` units and a record of what they were heard doing.
function survivor(items={},space=Infinity){
  const held=new Map(Object.entries(items)),heard=[]
  const used=()=>[...held.values()].reduce((n,v)=>n+v,0)
  const bag={
    count:id=>held.get(id)??0,
    add(id,n){const fits=Math.min(n,space-used());held.set(id,bag.count(id)+fits);return n-fits},
    remove(id,n){const got=Math.min(n,bag.count(id));held.set(id,bag.count(id)-got);return n-got}
  }
  return {bag,logs:0,time:12,heard,emit:(name,hit)=>heard.push([name,hit])}
}
const total=(store,id,pick=()=>true)=>store.list.filter(pick)
  .reduce((n,b)=>n+b.items.reduce((m,i)=>m+(i.id===id?i.count:0),0),0)
const snapshot=store=>store.list.map(b=>[b.id,b.items])

// ---------------------------------------------------------------- places

test('Canonical landmarks keep the coordinates shared with the 3D builder',()=>{
  const pins={
    crossroadsGarage:[74,112,0,'Tidewater Fuel & Garage','E6'],lookoutTower:[416,-158,2,'Pine Ridge Fire Lookout','I3'],
    relayBunker:[516,42,3,'Site 07-East Relay Bunker','J5'],driftMine:[288,-268,0,'Blackpine Drift Mine','G2'],
    boathouse:[196,-312,2,'North Headland Boathouse','F1'],checkpointBaker:[156,342,2,'Checkpoint Baker','F8'],
    chalk2Crash:[-172,244,1,'Chalk-2 Crash Site','C7']
  }
  for(const [id,[x,z,q,name,square]] of Object.entries(pins)){
    assert.deepEqual(LANDMARKS[id],{x,z,q,name})
    assert.equal(gridSquare(x,z),square)
  }
  const route=LANDMARKS.millCreekStream.map(([x,z])=>[x,z].join())
  for(const p of [[310,-42],[234,-85],[228,-142],[196,-210],[168,-285],[156,-320]])assert.ok(route.includes(p.join()))
  assert.ok(LANDMARKS.millCreekStream.every(p=>p.length===3&&p[2]>0))
  assert.deepEqual(LANDMARKS.skiffLandings,{pier7:[-275,174],portWharf:[-226,-210],northHeadland:[196,-320]})
  assert.deepEqual(Object.keys(LANDMARKS.climbingRoutes),['northRidgeClimb','quarryClimb'])
  for(const {bottom,top,requires} of Object.values(LANDMARKS.climbingRoutes)){
    assert.equal(requires,'climbing')
    const rise=land.height(...top)-land.height(...bottom),run=Math.hypot(top[0]-bottom[0],top[1]-bottom[1])
    assert.ok(rise>8&&rise/run>.8,'A climb should be a cliff, not a walk: '+rise+' over '+run)
  }
})

test('Grid squares and bearings agree with the paper map',()=>{
  assert.equal(gridSquare(-400,-400),'A1')
  assert.equal(gridSquare(599,399),'J8')
  assert.equal(gridSquare(-401,0),null)
  assert.equal(gridSquare(0,400),null)
  assert.deepEqual(posts.map(p=>gridSquare(p.x,p.z)),['E4','C7','H6'])
  assert.equal(bearingTo({x:0,z:0},{x:0,z:-9}),0)
  assert.equal(bearingTo({x:0,z:0},{x:9,z:0}),90)
  assert.equal(Math.round(bearingTo(posts[0],LANDMARKS.chalk2Crash)),213)
})

test('Districts match the valley as built',()=>{
  const places=[
    [-150,-150,'port'],[-202.5,-210,'port'],[-275,174,'pier'],[-304,161,'pier'],[-243,140,'pier'],
    [150,-100,'creek'],[175,-135,'creek'],[150,210,'mill'],[113,190,'mill'],[450,70,'ridge'],[416,-158,'ridge'],[516,42,'ridge'],
    [74,112,'crossroads'],[79,103,'crossroads'],[26,-61,'outpost'],[-114,221,'outpost'],[303,185,'outpost'],
    [156,342,'outpost'],[-168,239,'outpost'],[288,-268,'headland'],[196,-312,'headland'],[0,0,'woods'],[-66,148,'woods']
  ]
  for(const [x,z,name] of places)assert.equal(districtAt(x,z),name,x+', '+z)
  assert.deepEqual(new Set(places.map(p=>p[2])),new Set(DISTRICTS))
  for(let x=-398;x<570;x+=23)for(let z=-398;z<400;z+=23)assert.ok(DISTRICTS.includes(districtAt(x,z)))
})

test('Water is salt on the Sound, fresh in the creek and springs, and frozen on the ridge',()=>{
  const at=(x,z)=>waterSourceAt(land,x,z)
  for(const [x,z] of [[-260,150],[-275,174],[-300,-200],[100,-370],[196,-326]])assert.equal(at(x,z),'salt',x+', '+z)
  const line=LANDMARKS.millCreekStream
  for(let i=1;i<line.length;i++)for(const t of [0,.31,.5,.83]){
    const x=line[i-1][0]+(line[i][0]-line[i-1][0])*t,z=line[i-1][1]+(line[i][1]-line[i-1][1])*t
    assert.equal(at(x,z),'creek','Mill Creek at '+x+', '+z)
  }
  assert.equal(SPRINGS.length,4)
  for(const s of SPRINGS){
    assert.equal(at(s.x,s.z),'creek',s.name)
    assert.notEqual(at(s.x+s.r+4,s.z),'creek',s.name+' has a shore')
  }
  assert.ok(snowCover(450,70)>.28)
  assert.equal(at(450,70),'snow')
  assert.equal(at(0,0),null)
  assert.equal(at(150,210),null)
  // Hollows inland are not the sea, whatever the shape of the ground.
  for(let x=-150;x<560;x+=13)for(let z=-220;z<395;z+=13)assert.notEqual(at(x,z),'salt',x+', '+z)

  assert.equal(WATER.salt.drinkable,false)
  assert.ok(WATER.creek.unlimited)
  for(const {item,treat=[]} of Object.values(WATER)){
    if(item)assert.ok(survivalGoods[item],item)
    for(const id of treat)assert.ok(recipeById.has(id),id)
  }
  assert.deepEqual(WATER.snow.needs,['cookpot','fire'])
})

// ------------------------------------------------------------- containers

test('Every district and container type is represented by sound, unique records',()=>{
  const {list,get}=createContainers(41,{land})
  assert.equal(new Set(list.map(b=>b.id)).size,list.length)
  assert.deepEqual(new Set(list.map(b=>b.district)),new Set(DISTRICTS))
  const types='drawer cabinet fridge medCabinet toolbox shelf wreckTrunk glovebox locker crate shippingContainer armoryCage baitLocker supplyPod'
  for(const type of types.split(' '))assert.ok(list.some(b=>b.type===type),type)
  for(const [i,b] of list.entries()){
    assert.equal(b.index,i)
    assert.equal(get(b.id),b)
    assert.ok([b.x,b.y,b.z].every(Number.isFinite),b.id)
    assert.ok([0,1,2,3].includes(b.q),b.id)
    assert.equal(b.district,districtAt(b.x,b.z),b.id)
    assert.ok(TYPES[b.type]&&LOOT[b.loot]&&b.name&&b.place,b.id)
    assert.equal(b.opened,false)
    assert.equal(b.tool,b.lock?LOCKS[b.lock].tool:null)
    // Nothing is buried out of sight or left hanging. The lookout and the
    // landmarks over water stand well clear of the ground.
    const lift=b.y-land.height(b.x,b.z)
    assert.ok(lift>-.6&&lift<13,b.id+' is '+lift+' above ground')
    for(const {id,count} of b.items){
      assert.ok(LOOT_IDS.has(id),id)
      assert.ok(Number.isInteger(count)&&count>0,b.id+' '+id)
    }
    assert.equal(new Set(b.items.map(i=>i.id)).size,b.items.length,b.id+' lists an item twice')
  }
  for(const {time} of Object.values(TYPES))assert.ok(time>=1&&time<=1.8)
  for(const c of cabins)assert.ok(get('cabin'+c.id+'.drawer')&&get('cabin'+c.id+'.cabinet'))
})

test('Loot tables only name things the game can hold',()=>{
  const known=id=>survivalGoods[id]||goods[id]||backpacks[id]||firearms.includes(id)
  for(const id of LOOT_IDS)assert.ok(known(id),id)
  const store=createContainers(1,{land})
  for(let seed=1;seed<60;seed++){
    store.reset(seed,1)
    for(const b of store.list)for(const {id,count} of b.items)if(firearms.includes(id))assert.ok(count<=guns[id].cap,id)
  }
})

test('Contents follow the seed alone and stay true to the place',()=>{
  const a=createContainers(77,{land}),b=createContainers(77,{land}),c=createContainers(78,{land})
  assert.deepEqual(snapshot(a),snapshot(b))
  assert.notDeepEqual(snapshot(a),snapshot(c))
  // Restarting gives the same valley back, whatever happened in between.
  const before=structuredClone(snapshot(a)),who=survivor()
  const drawer=a.get('scales.drawer')
  openContainer(drawer,who)
  while(takeItem(drawer,0));
  a.reset()
  assert.deepEqual(snapshot(a),before)

  // About four finds in five belong to the district.
  const placed=new Set([...SCARCE.map(t=>t.id),...firearms,...Object.keys(backpacks)])
  let home=0,all=0
  for(let seed=1;seed<50;seed++){
    a.reset(seed,1)
    for(const box of a.list){
      if(box.always||TYPES[box.type].always)continue
      for(const {id} of box.items)if(!placed.has(id)){all++;if(id in LOOT[box.loot])home++}
    }
  }
  assert.ok(home/all>.78&&home/all<.92,'Local share '+home/all)
})

test('Signature tools stay scarce, reachable and independent of squad size',()=>{
  const store=createContainers(1,{land})
  for(let seed=1;seed<120;seed++){
    store.reset(seed,1)
    const first={}
    for(const {id,homes} of SCARCE){
      const at=store.list.filter(b=>b.items.some(i=>i.id===id))
      assert.ok(at.length>=1&&at.length<=2,id+' × '+at.length)
      // A tool must never be locked behind the door it opens.
      for(const b of at)assert.ok(!b.lock&&!b.hidden&&!b.sealed&&homes.includes(b.loot),id+' in '+b.id)
      first[id]=at.map(b=>b.id)
    }
    store.resize(4)
    for(const {id} of SCARCE){
      assert.deepEqual(store.list.filter(b=>b.items.some(i=>i.id===id)).map(b=>b.id),first[id])
      assert.equal(total(store,id),first[id].length)
    }
    // Enough spares in the open to restore everything.
    const open=b=>!b.lock&&!b.hidden&&!b.sealed
    store.resize(1)
    for(const [id,n] of [['jerrycan',1],['parts',5],['battery',11],['wire',3]])assert.ok(total(store,id,open)>=n,seed+' '+id)
  }
  assert.ok(createContainers(9,{land}).list.some(b=>b.loot==='mill'&&b.items.some(i=>i.id==='chainsaw')))
})

test('Consumables grow from 1.0 to about 1.7 times for a squad of four',()=>{
  assert.deepEqual([1,2,3,4,9].map(n=>Math.round(squadScale(n)*100)/100),[1,1.23,1.47,1.7,1.7])
  const store=createContainers(3,{land}),rounds=Object.values(gunAmmo),stock=['food','med',...rounds,'cloth','hardware','battery']
  const sum=[0,0,0,0]
  for(let seed=1;seed<25;seed++)for(let n=1;n<=4;n++){
    store.reset(seed,n)
    for(const id of stock)sum[n-1]+=total(store,id)/(rounds.includes(id)?4:1)
  }
  assert.ok(sum[0]<sum[1]&&sum[1]<sum[2]&&sum[2]<sum[3])
  close(sum[3]/sum[0],1.7,.08)
  // The same finds in the same places, only more of them.
  store.reset(5,1)
  const solo=store.list.map(b=>b.items.map(i=>i.id))
  const opened=store.get('scales.drawer')
  openContainer(opened,survivor())
  const kept=structuredClone(opened.items)
  store.resize(4)
  assert.deepEqual(store.list.map(b=>b.items.map(i=>i.id)),solo)
  assert.deepEqual(opened.items,kept,'An opened drawer does not refill when a friend joins')
})

test('Searching takes a moment, makes a little noise and empties a container for good',()=>{
  const store=createContainers(12,{land}),who=survivor(),box=store.get('garage.shelf')
  assert.ok(box.items.some(i=>i.id==='jerrycan'))
  assert.equal(takeItem(box,0),null,'Nothing leaves a closed container')
  const search=startSearch(box,who)
  assert.ok(search.ok&&search.duration>=1&&search.duration<=1.8)
  assert.equal(search.startedAt,12)
  assert.equal(who.heard.length,1)
  const [event,at]=who.heard[0]
  assert.equal(event,'rummage')
  assert.deepEqual([at.id,at.x,at.z],[box.id,box.x,box.z])
  assert.ok(at.radius>0&&at.radius<=10)

  const found=openContainer(box,who)
  assert.ok(found.ok&&found.first)
  assert.equal(found.items,box.items)
  const expected=structuredClone(box.items),got=[]
  assert.equal(isDepleted(box),false)
  while(box.items.length)got.push(takeItem(box,0))
  assert.deepEqual(got,expected)
  assert.ok(isDepleted(box))
  assert.equal(takeItem(box,0),null)
  assert.deepEqual(openContainer(box,who),{ok:true,first:false,items:[],note:null})
  assert.equal(startSearch(box,who).duration,0)
  assert.equal(who.heard.length,1,'Looking again is silent')
  store.resize(4)
  assert.ok(isDepleted(box),'No restock')
})

test('A full pack can take part of a stack and leave the rest',()=>{
  const store=createContainers(12,{land}),box=store.list.find(b=>!b.lock&&!b.hidden&&!b.sealed)
  openContainer(box,survivor())
  box.items=[{id:'ammo45',count:20},{id:'usp',count:7}]
  assert.deepEqual(takeItem(box,0,6),{id:'ammo45',count:6})
  assert.equal(box.items[0].count,14)
  assert.deepEqual(takeItem(box,1,1),{id:'usp',count:7},'A pistol is never split into rounds')
  assert.ok(returnItem(box,{id:'ammo45',count:2}))
  assert.equal(box.items[0].count,16)
  assert.ok(returnItem(box,{id:'usp',count:0}),'An empty pistol can go back')
  assert.equal(returnItem(box,{id:'unobtainium',count:1}),false)
  assert.equal(takeItem(box,5),null)
  assert.equal(takeItem(box,0,0),null)
})

test('Padlocks need bolt cutters and drifts need a shovel',()=>{
  const store=createContainers(8,{land})
  const locked=lock=>store.list.filter(b=>b.lock===lock)
  assert.deepEqual(locked('padlock').map(b=>b.id).sort(),
    ['baker.armory','clinic.pharmacy','ridgeclinic.pharmacy','wharf.03','wharf.04'])
  assert.deepEqual([store.get('baker.armory').x,store.get('baker.armory').z],[150,339])
  assert.equal(store.get('baker.armory').type,'armoryCage')
  assert.ok(store.get('wharf.04').type==='shippingContainer'&&store.get('wharf.04').district==='port')
  assert.ok(locked('snowdrift').length>=4)
  for(const b of locked('snowdrift'))assert.ok(b.district==='ridge'&&snowCover(b.x,b.z)>.28,b.id)

  for(const [lock,tool,event] of [['padlock','boltcutters','cutLock'],['snowdrift','shovel','dig']])for(const box of locked(lock)){
    const bare=survivor(),wrong=survivor({[tool==='shovel'?'boltcutters':'shovel']:1}),ready=survivor({[tool]:1})
    for(const who of [bare,wrong])for(const attempt of [startSearch,openContainer]){
      const result=attempt(box,who)
      assert.equal(result.ok,false)
      assert.deepEqual([result.reason,result.needs],[lock,tool])
      assert.ok(result.message)
      assert.equal(who.heard.length,0)
      assert.equal(box.opened,false)
    }
    assert.ok(startSearch(box,ready).ok)
    assert.ok(openContainer(box,ready).ok)
    assert.ok(ready.heard.some(e=>e[0]===event))
    assert.equal(ready.bag.count(tool),1,'Tools are not used up')
    assert.ok(box.items.length)
    assert.ok(openContainer(box,bare).ok,'Once open it stays open for everyone')
  }
})

test('Buried caches stay hidden until a clipping marks them, then need a shovel',()=>{
  const world=createWorldContent(21,{land}),{containers}=world,digger=survivor({shovel:1})
  const mounds=containers.list.filter(b=>b.type==='buriedCache')
  assert.equal(mounds.length,4)
  for(const [i,id] of ['buried_stash_1','buried_stash_2','buried_stash_3','miner_tag'].entries()){
    const box=containers.get('buried.'+(i+1))
    assert.deepEqual([box.lock,box.tool,box.hidden],['buried','shovel',true])
    assert.equal(startSearch(box,digger).reason,'hidden')
    assert.equal(containers.near(box.x,box.z),null)
    const page=NOTES.find(n=>n.id===id),host=containers.get(page.at)
    const found=world.open(host,digger)
    assert.equal(found.note.id,id)
    assert.ok(world.notesRead.has(id))
    const dig=found.note.mapMarks.find(m=>m.kind==='buried')
    assert.deepEqual([dig.id,dig.x,dig.z],[box.id,box.x,box.z])
    assert.equal(box.hidden,false)
    assert.equal(containers.near(box.x,box.z),box)
    assert.equal(openContainer(box,survivor()).needs,'shovel')
    assert.ok(openContainer(box,digger).ok)
    assert.ok(box.items.some(i=>isCaliberAmmo(i.id))&&box.items.some(i=>i.id==='med'))
    // Real ground: dry, off the road and clear of the cabins.
    assert.ok(land.height(box.x,box.z)>1&&cabins.every(c=>gap(c,box)>9),box.id)
  }
  assert.equal(new Set(mounds.map(b=>gridSquare(b.x,b.z))).size,4)
})

test('The nearest container is found by reach and by storey',()=>{
  const store=createContainers(4,{land}),box=store.get('lookout.drawer')
  assert.equal(store.near(box.x,box.z+.3,2.2,box.y+.9),box)
  assert.equal(store.near(box.x,box.z,2.2,land.height(box.x,box.z)+1.7),null,'Not through ten metres of tower')
  assert.equal(store.near(0,0),null)
  for(const b of store.list)if(!b.hidden)assert.equal(gap(store.near(b.x,b.z,.6),b),0,b.id)
})

test('Containers sit on the furniture and wrecks of the town as built',async t=>{
  // Textures and scans are irrelevant here. Build the real rooms without them.
  const hooks=registerHooks({
    resolve:(name,context,next)=>/\.(webp|bin|json|png|jpg)(\?.*)?$/.test(name)?{url:'stub:'+name,shortCircuit:true}:next(name,context),
    load:(url,context,next)=>url.startsWith('stub:')?{format:'module',source:'export default "stub"',shortCircuit:true}:next(url,context)
  })
  const load=T.TextureLoader.prototype.loadAsync,page=globalThis.document
  const pixels=(w,h)=>({data:new Uint8ClampedArray(4*w*h)})
  const paint=new Proxy({},{set:(o,k,v)=>(o[k]=v,true),get:(o,k)=>k in o?o[k]:
    /Gradient$/.test(k)?()=>({addColorStop(){}}):k==='getImageData'?(x,y,w,h)=>pixels(w,h):
    k==='createImageData'?pixels:k==='measureText'?()=>({width:10}):()=>{}})
  T.TextureLoader.prototype.loadAsync=async()=>new T.Texture()
  globalThis.document={createElement:()=>({width:1,height:1,style:{},getContext:()=>paint})}
  t.after(()=>{hooks.deregister();T.TextureLoader.prototype.loadAsync=load;globalThis.document=page})

  const [{createSettlements},{createCabins}]=await Promise.all([import('../src/wild/settlements.js'),import('../src/wild/cabins.js')])
  const space=new SpatialGrid(),scene=new T.Scene()
  const settlements=await createSettlements(scene,land,space,null,null)
  createCabins(scene,land,space,settlements)
  assert.deepEqual(WRECKS.map(([x,z,q,burned])=>[x,z,q,!!burned]),
    space.wrecks.map(w=>[Math.round(w.x*100)/100,Math.round(w.z*100)/100,Math.round(w.yaw/(Math.PI/2)),w.yield===2]))

  const solids=new Set([...space._grid,...space.cells.values()].flatMap(l=>l??[]))
  const reach=(o,b)=>o.halfX?Math.hypot(Math.max(0,Math.abs(o.x-b.x)-o.halfX),Math.max(0,Math.abs(o.z-b.z)-o.halfZ)):gap(o,b)-o.r
  let hosted=0,standing=0
  for(const b of createContainers(1,{land}).list){
    // The landmarks and outposts are furnished by their own builders.
    if(['wreckTrunk','glovebox','buriedCache','shippingContainer'].includes(b.type))continue
    if(['outpost','crossroads','headland','pier'].includes(b.loot)||/^(vault|lookout)/.test(b.id))continue
    const floor=b.y-TYPES[b.type].h
    const near=[...solids].filter(o=>!o.roofOnly&&!o.door&&(o.y??0)<floor+2&&(o.y??0)+(o.h??0)>floor+.1&&reach(o,b)<.35)
    if(b.prop){
      standing++
      assert.ok(near.every(o=>reach(o,b)>.05),b.id+' stands inside something')
    }else{
      hosted++
      assert.ok(near.some(o=>o.halfX&&Math.min(o.halfX,o.halfZ)>.2&&Math.max(o.halfX,o.halfZ)<3),b.id+' has no furniture')
    }
  }
  assert.ok(hosted>190&&standing>15,hosted+' hosted, '+standing+' standing')
})

// ----------------------------------------------------------------- notes

test('Fourteen original notes are pinned in real containers and mark real places',()=>{
  assert.equal(NOTES.length,14)
  assert.equal(new Set(NOTES.map(n=>n.id)).size,14)
  for(const id of ['halvorsen_order','tow_sheet','e4_relay_codes','harbormaster_log','clinic_slip','ranger_weather_log',
    'miner_tag','buried_stash_1','buried_stash_2','buried_stash_3'])assert.ok(readNote(id),id)
  const {list,get}=createContainers(2,{land}),marks=new Map()
  assert.equal(list.filter(b=>b.note).length,14)
  for(const n of NOTES){
    const box=get(n.at),page=readNote(n.id)
    assert.equal(box?.note,n.id)
    assert.ok(!box.lock&&!box.hidden&&!box.sealed,n.id+' can be found without a tool')
    assert.deepEqual(Object.keys(page).filter(k=>k!=='unlocksRecipes').sort(),['author','date','id','lines','mapMarks','style','title'])
    assert.ok(['handwritten','workorder','typewriter','clipping'].includes(page.style))
    assert.ok(page.title&&page.date&&page.author)
    assert.ok(page.lines.length>=2&&page.lines.length<=5)
    for(const line of page.lines)assert.ok(line.length>3&&line.length<=64,line)
    assert.ok(page.mapMarks.length)
    for(const m of page.mapMarks){
      assert.deepEqual(Object.keys(m).sort(),['id','kind','label','x','z'])
      assert.ok(m.label&&m.kind&&gridSquare(m.x,m.z),m.id)
      if(marks.has(m.id))assert.deepEqual(m,marks.get(m.id),'One place, one pencil mark')
      marks.set(m.id,m)
    }
    for(const id of page.unlocksRecipes??[])assert.ok(recipeById.has(id),id)
  }
  assert.ok(NOTES.filter(n=>n.unlocksRecipes).length>=6)
  // Reading hands out a copy, so a page in one journal cannot edit another.
  readNote('tow_sheet').lines.push('scribble')
  assert.ok(!readNote('tow_sheet').lines.includes('scribble'))
  assert.equal(readNote('missing'),null)
})

test('Notes lead where they say they do',()=>{
  const where=(id,mark)=>{
    const m=readNote(id).mapMarks.find(m=>m.id===mark)
    assert.ok(m,id+' marks '+mark)
    return [m.x,m.z]
  }
  const pin=p=>[p.x,p.z],store=createContainers(2,{land})
  assert.deepEqual(where('halvorsen_order','garage'),pin(LANDMARKS.crossroadsGarage))
  assert.deepEqual(where('halvorsen_order','wharf04'),pin(store.get('wharf.04')))
  assert.deepEqual(where('tow_sheet','fjord'),[144,205])
  assert.deepEqual(where('tow_sheet','skiff'),LANDMARKS.skiffLandings.pier7)
  assert.deepEqual(where('e4_relay_codes','relayC7'),pin(posts[1]))
  assert.deepEqual(where('e4_relay_codes','relayH6'),pin(posts[2]))
  assert.ok(readNote('e4_relay_codes').lines.some(l=>l.includes('213')))
  assert.deepEqual(where('harbormaster_log','boathouse'),pin(LANDMARKS.boathouse))
  assert.deepEqual(where('harbormaster_log','wharf04'),pin(store.get('wharf.04')))
  assert.ok(gap({x:where('clinic_slip','ridgeClinic')[0],z:where('clinic_slip','ridgeClinic')[1]},store.get('ridgeclinic.pharmacy'))<9)
  assert.deepEqual(where('clinic_slip','baker'),pin(LANDMARKS.checkpointBaker))
  assert.deepEqual(where('ranger_weather_log','bunker'),pin(LANDMARKS.relayBunker))
  assert.deepEqual(where('miner_tag','northClimb'),LANDMARKS.climbingRoutes.northRidgeClimb.bottom)
  // Twelve paces from the top anchor.
  const [ax,az]=LANDMARKS.climbingRoutes.northRidgeClimb.top
  assert.ok(gap({x:ax,z:az},store.get('buried.4'))<13)
  assert.deepEqual(readNote('spring_survey').mapMarks.map(m=>[m.x,m.z]),SPRINGS.map(pin))
  // One page per district for the ones named in the brief.
  const at=id=>store.get(NOTES.find(n=>n.id===id).at)
  assert.equal(at('halvorsen_order').district,'mill')
  assert.equal(at('tow_sheet').district,'crossroads')
  assert.equal(at('harbormaster_log').district,'pier')
  assert.equal(at('clinic_slip').district,'creek')
  assert.ok(gap(at('e4_relay_codes'),posts[0])<5)
  // The clippings give directions in words, so the words have to be right.
  for(const [n,word,bearing] of [[1,'Northeast',45],[2,'due south',180],[3,'South over',180]]){
    const desk=at('buried_stash_'+n),way=bearingTo(desk,store.get('buried.'+n))
    assert.ok(readNote('buried_stash_'+n).lines.some(l=>l.includes(word)))
    assert.ok(Math.abs(way-bearing)<22.5,'Stash '+n+' bears '+way)
  }
  for(const n of [1,2,3])assert.match(NOTES.find(p=>p.id==='buried_stash_'+n).at,/^cabin\d+\.drawer$/)
})

// -------------------------------------------------------------- projects

test('Projects stand where the valley puts them',()=>{
  assert.deepEqual(Object.keys(PROJECTS),['cedarMill','crossroadsPump','outpostRelays','site07Bunker','marinaSkiff'])
  const p=createProjects()
  assert.equal(p.list.length,5)
  assert.equal(districtAt(p.cedarMill.x,p.cedarMill.z),'mill')
  assert.equal(districtAt(p.crossroadsPump.x,p.crossroadsPump.z),'crossroads')
  assert.deepEqual([p.site07Bunker.x,p.site07Bunker.z,p.site07Bunker.grid],[516,42,'J5'])
  assert.deepEqual([p.marinaSkiff.x,p.marinaSkiff.z],[-275,174])
  for(const [i,id] of ['E4','C7','H6'].entries()){
    const r=p.outpostRelays.relays[id]
    assert.equal(r.grid,id)
    assert.ok(gap(r,posts[i])<4)
  }
})

test('Cedar Bend mill: two sets of parts and a full can bring the saw back',()=>{
  const p=createProjects(),empty=survivor()
  assert.deepEqual(p.missing('cedarMill'),{parts:2,fuel:20})
  assert.equal(p.restore('cedarMill',empty).ok,false)
  assert.equal(p.toggleMill(true).reason,'broken')
  assert.equal(p.loadLogs({...empty,logs:2}),0)
  // Two people can bring half each.
  const a=survivor({parts:1}),b=survivor({parts:4,jerrycan:2})
  assert.deepEqual(p.restore('cedarMill',a),{ok:true,restored:false,forced:false,spent:{parts:1},missing:{parts:1,fuel:20}})
  assert.deepEqual(p.restore('cedarMill',b).spent,{parts:1,fuel:20})
  assert.ok(p.cedarMill.restored)
  assert.deepEqual([b.bag.count('parts'),b.bag.count('jerrycan'),p.cedarMill.fuel],[3,1,20])
  assert.equal(p.restore('cedarMill',b).reason,'done')
})

test('Cedar Bend mill: one log makes four planks, burning fuel and carrying 155 m',()=>{
  const heard=[],p=createProjects({emit:(name,at)=>heard.push([name,at])})
  p.restore('cedarMill',survivor({parts:2,jerrycan:1}))
  assert.deepEqual(p.noises(),[])
  const logger=survivor({log:3});logger.logs=2
  assert.equal(p.loadLogs(logger),5)
  assert.deepEqual([logger.logs,logger.bag.count('log'),p.cedarMill.logs],[0,0,5])
  p.step(60)
  assert.equal(p.cedarMill.planks,0,'Nothing is cut while the saw is off')
  assert.equal(p.cedarMill.fuel,20)
  assert.ok(p.toggleMill(true).active)
  assert.deepEqual(p.noises(),[{id:'sawmill',x:p.cedarMill.x,z:p.cedarMill.z,radius:155}])
  assert.equal(milling.planksPerLog,4)
  for(let t=0;t<milling.secondsPerLog-.01;t+=.1)p.step(.1)
  p.step(.2)
  assert.deepEqual([p.cedarMill.logs,p.cedarMill.planks],[4,4])
  for(let i=0;i<600;i++)p.step(.1)
  assert.deepEqual([p.cedarMill.logs,p.cedarMill.planks],[0,20])
  close(p.cedarMill.fuel,20-1.2*(65.2/60),.01)
  // Planks come away as the pack allows.
  const small=survivor({},7)
  assert.equal(p.takePlanks(small),7)
  assert.deepEqual([small.bag.count('wood'),p.cedarMill.planks],[7,13])
  assert.equal(p.toggleMill().active,false)
  assert.deepEqual(p.noises(),[])
  const fuel=p.cedarMill.fuel
  p.step(300)
  assert.equal(p.cedarMill.fuel,fuel)
  assert.deepEqual(heard.map(e=>e[0]),['projectRestored','millStart','millStop'])
})

test('The saw runs dry, stops by itself and takes another can',()=>{
  const p=createProjects()
  p.restore('cedarMill',survivor({parts:2,jerrycan:1}))
  p.toggleMill(true)
  p.cedarMill.logs=2
  // One enormous step must behave like many small ones.
  p.step(1e5)
  assert.deepEqual([p.cedarMill.fuel,p.cedarMill.active,p.cedarMill.logs,p.cedarMill.planks],[0,false,0,8])
  assert.equal(p.toggleMill(true).reason,'fuel')
  const can=survivor({jerrycan:3})
  assert.equal(p.refuel('cedarMill',can),40)
  assert.equal(can.bag.count('jerrycan'),1)
  assert.equal(p.refuel('cedarMill',can),0,'No room, so the can is kept')
  assert.ok(p.toggleMill(true).ok)
  // A part-full can, once somebody keeps track of the litres.
  const q=createProjects(),litres=[8,20]
  const who={...survivor({parts:2}),drawFuel:n=>Math.min(n,litres.shift())}
  assert.deepEqual(q.restore('cedarMill',who).missing,{fuel:12})
  assert.ok(q.restore('cedarMill',who).restored)
  assert.equal(q.cedarMill.fuel,20)
})

test('Crossroads station: 120 litres, half-price repairs and the hitch',()=>{
  const p=createProjects()
  assert.deepEqual(p.missing('crossroadsPump'),{parts:1,battery:2})
  assert.deepEqual(p.missing('crossroadsPump',{generator:true}),{parts:1})
  assert.equal(p.pumpFuel(10),0)
  assert.equal(p.repairCost(4),4)
  assert.equal(p.canHitch,false)
  assert.equal(p.restore('crossroadsPump',survivor({parts:1})).restored,false)
  const who=survivor({battery:3})
  assert.ok(p.restore('crossroadsPump',who).restored)
  assert.equal(who.bag.count('battery'),1)
  assert.ok(p.repairBay&&p.canHitch)
  assert.deepEqual([1,2,3,8].map(p.repairCost),[1,1,2,4])
  assert.equal(p.pumpFuel(20),20)
  assert.equal(p.pumpFuel(500),100,'The tank is finite')
  assert.equal(p.pumpFuel(1),0)
  // A generator running next door does instead of batteries.
  const wired=createProjects(),spare=survivor({parts:1,battery:2})
  assert.ok(wired.restore('crossroadsPump',spare,{generator:true}).restored)
  assert.equal(spare.bag.count('battery'),2)
})

test('Outpost relays widen radio coverage and close in on Chalk-2',()=>{
  const p=createProjects(),crash=LANDMARKS.chalk2Crash,relay=id=>({relay:id})
  assert.equal(p.restore('outpostRelays',survivor({battery:9,wire:9})).reason,'unknown')
  assert.equal(p.restore('outpostRelays',survivor(),relay('constructor')).reason,'unknown')
  assert.equal(p.radioAt(26,-61).inRange,false)
  assert.deepEqual(p.beaconFix(),{bearings:[],fix:null})
  const who=survivor({battery:6,wire:3})
  assert.deepEqual(p.missing('outpostRelays',relay('E4')),{battery:2,wire:1})

  assert.ok(p.restore('outpostRelays',who,relay('E4')).restored)
  assert.deepEqual([who.bag.count('battery'),who.bag.count('wire')],[4,2])
  assert.deepEqual(p.radioAt(26,-61),{inRange:true,relays:['E4'],stormLead:120,migration:true,telemetry:false})
  assert.equal(p.radioAt(450,200).inRange,false)
  let fix=p.beaconFix()
  assert.equal(fix.fix,null)
  assert.equal(fix.bearings[0].bearing,213)
  assert.equal(p.outpostRelays.restored,false)

  p.restore('outpostRelays',who,relay('C7'))
  assert.equal(p.radioAt(0,60).stormLead,180)
  fix=p.beaconFix().fix
  assert.ok(gap(fix,crash)<=fix.error)
  p.restore('outpostRelays',who,relay('H6'))
  assert.equal(p.radioAt(0,60).stormLead,240)
  assert.ok(p.beaconFix().fix.error<fix.error&&gap(p.beaconFix().fix,crash)<=10)
  assert.ok(p.outpostRelays.restored)
  assert.equal(p.beaconFix().bearings.length,3)
})

test('A storm warning comes from the real forecast, two to four minutes out',()=>{
  const p=createProjects(),sky={},seed=5
  let onset=0
  for(let t=200;t<dayLength*4;t++)if(weatherAt(t-1,seed,sky).rain<=.1&&weatherAt(t,seed,sky).rain>.1){onset=t;break}
  assert.ok(onset)
  assert.equal(p.stormWarning(onset-60,seed,26,-61),null,'No radio, no warning')
  p.restore('outpostRelays',survivor({battery:2,wire:1}),{relay:'E4'})
  close(p.stormWarning(onset-60,seed,26,-61),60,5)
  assert.equal(p.stormWarning(onset-60,seed,500,300),null,'Out of range')
  assert.equal(p.stormWarning(onset+5,seed,26,-61),null,'Already raining')
  let dry=true
  for(let t=onset-200;t<onset;t++)dry&&=weatherAt(t,seed,sky).rain<=.1
  if(dry)assert.equal(p.stormWarning(onset-190,seed,26,-61),null,'Too early for one mast')
})

test('Site 07-East opens to cutters or power and unseals the winter vault',()=>{
  const world=createWorldContent(31,{land}),{projects:p,containers}=world
  const vault=containers.list.filter(b=>b.seal==='site07Bunker')
  assert.equal(vault.length,4)
  for(const b of vault){
    assert.ok(gap(b,LANDMARKS.relayBunker)<5)
    assert.equal(openContainer(b,survivor({boltcutters:1,shovel:1})).reason,'sealed')
  }
  assert.deepEqual(p.missing('site07Bunker'),{battery:3,parts:1})
  assert.equal(p.vaultOpen,false)
  const cutter=survivor({boltcutters:1,battery:3,parts:1})
  const result=p.restore('site07Bunker',cutter)
  assert.ok(result.restored&&result.forced)
  assert.deepEqual(result.spent,{},'Cutters save the batteries')
  assert.ok(p.vaultOpen&&vault.every(b=>!b.sealed))
  assert.ok(openContainer(vault[0],survivor()).ok)
  assert.ok(vault.some(b=>b.items.some(i=>i.id==='parka')))
  for(const [x,z] of [[-380,-380],[0,0],[560,390]])assert.deepEqual(p.radioAt(x,z),{inRange:true,relays:[],stormLead:240,migration:true,telemetry:true})

  const wired=createProjects(),who=survivor({battery:3,parts:1})
  assert.ok(wired.restore('site07Bunker',who).restored)
  assert.deepEqual([who.bag.count('battery'),who.bag.count('parts')],[0,0])
})

test('The skiff crosses between three landings on open water',()=>{
  const p=createProjects()
  assert.deepEqual(p.missing('marinaSkiff'),{parts:1,fuel:20})
  assert.equal(p.sail('portWharf').reason,'broken')
  p.restore('marinaSkiff',survivor({parts:1,jerrycan:1}))
  assert.ok(p.marinaSkiff.restored)
  assert.equal(p.marinaSkiff.at,'pier7')
  assert.equal(p.sail('pier7').reason,'landing')
  assert.equal(p.sail('atlantis').reason,'landing')
  const trip=p.sail('portWharf')
  assert.ok(trip.ok)
  assert.deepEqual(trip.arrive,{x:-226,z:-210})
  assert.ok(trip.seconds>30&&trip.seconds<180)
  close(p.marinaSkiff.fuel,20-trip.litres)
  assert.deepEqual(p.sail('northHeadland').arrive,{x:196,z:-320})
  p.marinaSkiff.fuel=1
  const stuck=p.sail('pier7')
  assert.equal(stuck.reason,'fuel')
  assert.deepEqual([p.marinaSkiff.at,p.marinaSkiff.fuel],['northHeadland',1])
  assert.equal(p.refuel('marinaSkiff',survivor({jerrycan:1})),20)
  assert.ok(p.sail('pier7').ok)

  const stops=Object.keys(LANDMARKS.skiffLandings)
  for(const from of stops)for(const to of stops)if(from!==to){
    const {points,distance}=skiffRoute(from,to)
    assert.deepEqual([points[0],points.at(-1)],[skiffBerths[from],skiffBerths[to]])
    close(distance,skiffRoute(to,from).distance)
    for(let i=1;i<points.length;i++)for(let t=0;t<=1;t+=.02){
      const x=points[i-1][0]+(points[i][0]-points[i-1][0])*t,z=points[i-1][1]+(points[i][1]-points[i-1][1])*t
      assert.ok(land.height(x,z)<-1,from+' to '+to+' runs aground at '+x+', '+z)
    }
  }
})

// --------------------------------------------------------- replenishment

test('Flotsam washes up once after each storm, on both shores',()=>{
  const seen=new Set()
  let drums=0
  for(let seed=1;seed<40;seed++){
    const s=createReplenish(seed),step=rain=>stepWorldReplenish(s,{rain,land}).flotsam
    // Rain swells and fades by degrees, as the sky really does it.
    for(let r=0;r<=.9;r+=.02)assert.equal(step(r).length,0)
    for(let r=.9;r>=.1;r-=.02)assert.equal(step(r).length,0)
    const fresh=step(.09)
    assert.ok(fresh.length>=3&&fresh.length<=6,fresh.length+' pieces')
    assert.equal(step(.02).length,0,'Only once')
    let pier=0,north=0
    for(const f of fresh){
      const y=land.height(f.x,f.z)
      assert.ok(y>.3&&y<2.6,f.x+', '+f.z+' at '+y)
      if(f.x<0){pier++;assert.ok(f.x>=-248&&f.x<=-238&&f.z>=100&&f.z<=186)}
      else{north++;assert.ok(f.x>160&&f.x<265&&f.z<-250)}
      if(f.item)seen.add(f.item.id)
      else{drums++;assert.equal(f.type,'supplyDrum');assert.ok(openContainer(f,survivor()).items.length)}
    }
    assert.ok(pier&&north)
  }
  assert.deepEqual([...seen].sort(),['bottle','rope','tarp','wood'])
  assert.ok(drums>0&&drums<30,drums+' drums')
  // A drizzle is not a storm.
  const s=createReplenish(1)
  for(const rain of [0,.3,.44,.2,0])assert.equal(stepWorldReplenish(s,{rain,land}).flotsam.length,0)
  // The caller may also remember the last sky itself.
  assert.ok(stepWorldReplenish(s,{prevRain:.5,rain:.05,land}).flotsam.length>=3)
})

test('Flotsam can be picked up once and goes out again on a later tide',()=>{
  const s=createReplenish(6),storm=()=>stepWorldReplenish(s,{prevRain:.8,rain:0,land}).flotsam
  const first=storm(),piece=first.find(f=>f.item)
  assert.equal(takeFlotsam(s,piece.id),piece.item)
  assert.equal(takeFlotsam(s,piece.id),null)
  for(let i=0;i<30;i++)storm()
  assert.ok(s.flotsam.length<=12)
  assert.ok(!s.flotsam.some(f=>first.includes(f)))
  assert.equal(new Set(s.flotsam.map(f=>f.id)).size,s.flotsam.length)
})

test('An unmanned pod drifts down about once a week, into a wild clearing',()=>{
  const days=[],squares=new Set()
  for(let seed=1;seed<25;seed++){
    const s=createReplenish(seed)
    let last=0
    for(let day=.25;day<=36;day+=.25)for(const pod of stepWorldReplenish(s,{time:day*dayLength,land}).pods){
      days.push(day-last);last=day
      assert.equal(pod.type,'supplyPod')
      assert.equal(districtAt(pod.x,pod.z),'woods')
      assert.ok(boundary(pod.x,pod.z)>=30&&cabins.every(c=>gap(c,pod)>8)&&land.height(pod.x,pod.z)>1)
      assert.ok(land.allowTree(pod.x,pod.z,2))
      assert.equal(pod.beacon.grid,gridSquare(pod.x,pod.z))
      assert.ok(gap(pod.beacon,pod)<8,'The beacon is close, not exact')
      assert.ok(pod.items.some(i=>i.id==='med')&&pod.items.some(i=>isCaliberAmmo(i.id)))
      squares.add(pod.beacon.grid)
    }
    assert.ok(s.drops===5||s.drops===4,s.drops+' in 36 days')
    assert.ok(s.pods.length<=4)
  }
  for(const d of days)assert.ok(d>=6.25&&d<=7.75,d+' days apart')
  assert.ok(squares.size>12)
  // Never on a player's head, nor where the caller says it is built up.
  const s=createReplenish(3),crowd=[{x:0,z:0},{x:100,z:250}]
  const [pod]=stepWorldReplenish(s,{time:8*dayLength,land,players:crowd,clear:x=>x>0}).pods
  assert.ok(pod.x>0&&crowd.every(p=>gap(p,pod)>=70))
})

// ------------------------------------------------------- saving and co-op

function lived(seed=61){
  const world=createWorldContent(seed,{land,squadSize:2}),who=survivor({boltcutters:1,shovel:1,parts:5,battery:8,wire:3,jerrycan:3})
  const {containers,projects}=world
  for(const id of ['scales.drawer','cabin15.drawer','buried.1','wharf.04','garage.drawer'])assert.ok(world.open(containers.get(id),who).ok,id)
  takeItem(containers.get('wharf.04'),0)
  takeItem(containers.get('wharf.04'),0,1)
  while(takeItem(containers.get('scales.drawer'),0));
  projects.restore('cedarMill',who)
  projects.cedarMill.logs=6
  projects.toggleMill(true)
  projects.restore('crossroadsPump',survivor({parts:1}))
  projects.restore('outpostRelays',who,{relay:'C7'})
  projects.restore('site07Bunker',who)
  projects.restore('marinaSkiff',who)
  projects.sail('portWharf')
  world.step(7,{time:10,rain:.8})
  world.step(1,{time:7.7*dayLength,rain:0})
  assert.ok(world.replenish.flotsam.length&&world.replenish.pods.length)
  openContainer(world.replenish.pods[0],who)
  takeItem(world.replenish.pods[0],0)
  return {world,who}
}

test('A whole run survives a trip through JSON',()=>{
  const {world}=lived(),saved=JSON.parse(JSON.stringify(world.save()))
  const next=createWorldContent(1,{land})
  assert.ok(next.load(saved))
  assert.deepEqual(next.save(),world.save())
  assert.deepEqual(snapshot(next.containers),snapshot(world.containers))
  for(const b of world.containers.list){
    const c=next.containers.get(b.id)
    assert.deepEqual([c.opened,c.hidden,c.sealed],[b.opened,b.hidden,b.sealed],b.id)
  }
  assert.deepEqual([...next.notesRead],['halvorsen_order','buried_stash_1','tow_sheet'])
  assert.ok(isDepleted(next.containers.get('scales.drawer')))
  assert.ok(next.containers.list.filter(b=>b.seal).every(b=>!b.sealed))
  const {projects:a}=next,{projects:b}=world
  assert.deepEqual([a.cedarMill.planks,a.cedarMill.logs,a.cedarMill.fuel,a.cedarMill.active],
    [b.cedarMill.planks,b.cedarMill.logs,b.cedarMill.fuel,true])
  assert.deepEqual(a.missing('crossroadsPump'),{battery:2})
  assert.ok(a.outpostRelays.relays.C7.restored&&!a.outpostRelays.relays.E4.restored)
  assert.equal(a.marinaSkiff.at,'portWharf')
  assert.deepEqual(next.replenish.pods[0].items,world.replenish.pods[0].items)
  assert.deepEqual(next.replenish.pods[0].beacon,world.replenish.pods[0].beacon)
  assert.equal(next.delta(),null,'Loading is not news')
  // The future is the same too.
  const step=w=>w.step(1,{time:15*dayLength,rain:0}).pods.map(p=>[p.id,p.x,p.z,p.items])
  assert.deepEqual(step(next),step(world))
  assert.ok(JSON.stringify(saved).length<8000)
  next.reset()
  assert.ok(next.containers.list.every(b=>!b.opened&&b.sealed===!!b.seal))
  assert.equal(next.notesRead.size,0)
  assert.equal(next.projects.cedarMill.restored,false)
})

test('Damaged saves load as something playable',()=>{
  const world=createWorldContent(3,{land})
  for(const bad of [null,undefined,{},{v:2},{v:1},{v:1,containers:{seed:'x'}}])assert.equal(world.load(bad),false)
  assert.ok(world.load({v:1,notes:['nope','tow_sheet',7],
    containers:{seed:3,squad:99,boxes:{nowhere:[1,[]],'scales.drawer':[1,[['ammo',1e9],['bogus',2],['food',-1],['food',2],null]],'wharf.04':'x'}},
    projects:{cedarMill:{restored:true,active:true,fuel:1e9,logs:-4,planks:'lots',progress:NaN,paid:{parts:99}},crossroadsPump:{tank:-3},marinaSkiff:{at:'__proto__'}},
    replenish:{seed:3,storms:-1,nextDrop:NaN,flotsam:[null,['f',1],['flotsam:1:0',9999,0,0,1,[['rope',1]]]],pods:'none'}}))
  assert.deepEqual([...world.notesRead],['tow_sheet'])
  assert.equal(world.containers.squadSize,4)
  assert.deepEqual(world.containers.get('scales.drawer').items,[{id:'food',count:2}])
  assert.equal(world.containers.get('wharf.04').opened,false)
  const {cedarMill,crossroadsPump,marinaSkiff}=world.projects
  assert.deepEqual([cedarMill.fuel,cedarMill.logs,cedarMill.planks,cedarMill.progress],[milling.tank,0,0,0])
  assert.deepEqual([crossroadsPump.tank,marinaSkiff.at],[0,'pier7'])
  assert.deepEqual(world.replenish.flotsam,[])
  assert.ok(world.replenish.nextDrop>6*dayLength)
  world.step(1,{time:5,rain:0})
  for(const junk of [null,7,{c:7,p:7,n:7,r:7},{c:[[0],[-1,1,[]],['x',1],[9e9,1,[]]],r:{pods:[[1]]}}])world.apply(junk)
  assert.ok(world.containers.list.every(b=>Array.isArray(b.items)))
})

test('Guests follow the host through small deltas, repeated or not',()=>{
  const host=createWorldContent(61,{land,squadSize:2}),guest=createWorldContent(61,{land,squadSize:2})
  assert.equal(host.delta(),null)
  const send=()=>{
    const packet=host.delta()
    if(packet){
      const wire=JSON.stringify(packet)
      guest.apply(JSON.parse(wire));guest.apply(JSON.parse(wire))
      assert.deepEqual(guest.save(),host.save())
      return wire.length
    }
    return 0
  }
  const who=survivor({boltcutters:1,shovel:1,parts:5,jerrycan:2})
  host.open(host.containers.get('cabin15.drawer'),who)
  assert.ok(send()<240)
  assert.equal(guest.containers.get('buried.1').hidden,false,'One reader is enough')
  assert.equal(send(),0)
  host.open(host.containers.get('buried.1'),who)
  takeItem(host.containers.get('buried.1'),0)
  assert.ok(send()<240)
  host.projects.restore('site07Bunker',who)
  send()
  assert.ok(guest.projects.vaultOpen&&guest.containers.get('vault.crate').sealed===false)
  host.projects.restore('cedarMill',who)
  host.projects.toggleMill(true)
  assert.ok(send()<900)
  assert.equal(guest.projects.noises()[0].radius,155)
  // Guests run the same saw between packets.
  host.step(9,{});guest.projects.step(9)
  close(guest.projects.cedarMill.fuel,host.projects.cedarMill.fuel)
  host.step(1,{time:1,rain:.9});host.step(1,{time:8*dayLength,rain:0})
  guest.projects.step(1);guest.projects.step(1)
  send()
  assert.ok(guest.replenish.pods.length&&guest.replenish.flotsam.length)
  const pod=host.replenish.pods[0]
  assert.equal(host.near(pod.x,pod.z),pod)
  host.open(pod,who);takeItem(pod,0)
  assert.ok(send()>0,'A pod opened by one player is open for all')
  const loose=host.replenish.flotsam.find(f=>f.item)
  assert.ok(host.pickUp(loose.id))
  send()
  assert.ok(!guest.replenish.flotsam.some(f=>f.id===loose.id))
})

test('Replenishment state round-trips by itself',()=>{
  const s=createReplenish(14)
  for(let i=0;i<9;i++)stepWorldReplenish(s,{time:i*4*dayLength,prevRain:.6,rain:0,land,squadSize:3})
  const packed=JSON.parse(JSON.stringify(saveReplenish(s)))
  assert.deepEqual(saveReplenish(loadReplenish(packed,land)),saveReplenish(s))
  assert.deepEqual(loadReplenish(undefined),createReplenish(1))
})
