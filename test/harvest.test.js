import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {Expedition,SpatialGrid,valley} from './helpers/coop-squad.mjs'
import {createHarvest} from '../src/wild/harvest.js'
import {cargoSize,createStore,createStash} from '../src/wild/inventory.js'
import {arrangeLeaves} from '../src/wild/gear.js'
import {createBallistics} from '../src/wild/ballistics.js'
import {createSupplies} from '../src/wild/supplies.js'
import {wrecks} from '../src/wild/urban-wrecks.js'
import {masonry} from '../src/wild/urban-batch.js'
import {createLand,rng} from '../src/wild/land.js'
import {piece} from '../src/wild/build-grid.js'

// Run the actual near/far forest swaps, replacing only image decoding.
registerHooks({
  load(url,ctx,next){
    if(/\.(jpg|webp)(\?inline)?$/.test(url))
      return {format:'module',shortCircuit:true,source:'export default ""'}
    return next(url,ctx)
  }
})
const {createForest}=await import('../src/wild/forest.js')
const ground=(s,x=0,z=1.3,yaw=0)=>Object.assign(s,{phase:'ground',x,y:3.68,z,yaw,pitch:-.49,grounded:true})
function grove(){
  const space=new SpatialGrid(),s=ground(new Expedition({height:()=>2,decks:space},space))
  const trees=[0,1].map(treeId=>({x:treeId*5,y:2,z:0,r:.28,h:16,treeId}))
  for(const t of trees)space.add(t)
  s.forest={trunks:trees}
  s.harvest=createHarvest(s)
  return s
}

test('Cutting a rendered trunk retires its collider, both LODs and its crown until restart',async t=>{
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(69,16/9,.065,500)
  const land={height:()=>2,allowTree:()=>false,treeDensity:()=>0,allowGrass:()=>false}
  const forest=await createForest(scene,land),space=new SpatialGrid(),tree=forest.trunks[0]
  for(const t of forest.trunks)space.add(t)
  const s=ground(new Expedition(land,space),tree.x,tree.z+1.31)
  s.pitch=-.08
  s.forest=forest
  s.ballistics=createBallistics(scene,land,space,forest)
  s.harvest=createHarvest(s,scene)
  camera.position.set(s.x,s.y,s.z)
  const stand=scene.children.find(o=>o.userData.shotStand)
  const hasStand=()=>scene.children.filter(o=>o.userData.shotStand).some(o=>{
    for(let i=0;i<o.count;i++){
      const a=o.instanceMatrix.array
      if(a[i*16+12]===tree.x&&a[i*16+14]===tree.z&&a[i*16+5])return true
    }
    return false
  })
  assert.ok(stand&&hasStand())
  forest.update(camera,0,'fast')
  const near=scene.children.find(o=>o.userData.shotType===tree.type)
  const n=near.count
  assert.ok(n>0)
  assert.equal(hasStand(),false)
  for(let i=1;i<=4;i++)s.attack()
  assert.equal(s.harvest.chops.size,0)
  assert.equal(s.harvest.logs.size,0)
  s.bag.add('stick',2);s.bag.add('rock',1);s.press('KeyK')
  s.step(.8);s.press('Enter');s.press('Enter');s.step(2.6)
  assert.equal(s.axe,'axe')
  for(let i=1;i<=3;i++){s.attack();assert.equal(s.harvest.chops.get(0),i)}
  assert.ok(tree.felled)
  assert.ok(!space.near(s.x,s.z)?.includes(tree))
  forest.update(camera,.56,'fast')
  assert.equal(near.count,n)
  forest.update(camera,1.25,'fast')
  assert.equal(near.count,n-1)
  s.time=2
  s.harvest.update(.1,camera)
  assert.equal(scene.getObjectByName('Felled pine · stump').count,1)
  assert.equal(scene.children.find(o=>o.name==='Windthrow · sawn pine').count,3)
  camera.position.set(0,2,0)
  forest.update(camera,2,'fast')
  assert.equal(hasStand(),false)
  s.harvest.reset()
  forest.update(camera,3,'fast')
  assert.ok(hasStand())
  assert.equal(space.near(tree.x,tree.z).filter(t=>t===tree).length,1)
})

test('Deck masks remove grass, blades and shrubs across a tile boundary without rerolling the plants',async t=>{
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const forest=await createForest(scene,{height:()=>2,treeDensity:()=>0,allowTree:()=>false,allowGrass:()=>true})
  camera.position.set(16,3,16)
  forest.update(camera,1)
  const p=piece('foundation',5,3,5)
  const plants=()=>[15,17].flatMap(x=>[15,17].flatMap(z=>forest.groundAt(x,z)??[]))
    .filter(o=>Math.abs(o.x-p.x)<1.5&&Math.abs(o.z-p.z)<1.5)
  const original=plants()
  assert.ok(original.length>8)
  forest.cover(p,true);forest.update(camera,2)
  assert.deepEqual(plants(),[])
  const revision=forest.coverVersion
  forest.cover(p,true)
  assert.equal(forest.coverVersion,revision)
  forest.cover(p,false);forest.update(camera,3)
  assert.deepEqual(plants(),original)
  forest.cover(piece('floor',5,7,5),true);forest.update(camera,4)
  assert.deepEqual(plants(),original)
})

test('Progress belongs to the hit tree. A hatchet accelerates cutting and E lifts at most two logs',()=>{
  const s=grove(),h=s.harvest,[a,b]=s.forest.trunks
  const chop=t=>h.strike({surface:'bark',object:t})
  s.bag.add('axe',1);s.readyAxe()
  chop(a);ground(s,5);chop(b)
  assert.deepEqual([...h.chops],[[0,1],[1,1]])
  s.receive({id:'hatchet'})
  s.readyAxe('hatchet')
  assert.match(h.prompt(),/hatchet/)
  chop(b);chop(b)
  assert.equal(h.logs.size,3)
  assert.equal(h.felled.size,1)
  assert.ok(!a.felled)
  assert.match(h.prompt(),/Lift log/)
  s.press('KeyE');s.press('KeyE');s.press('KeyE')
  assert.equal(s.logs,2);assert.equal(h.logs.size,1)
  s.press('ShiftLeft');s.press('KeyE');s.keys.clear()
  assert.equal(s.logs,2);assert.equal(s.pack.log,1);assert.equal(s.pack.wood,0)
  assert.equal(h.logs.size,0)
  h.toss()
  assert.equal(s.logs,1);assert.equal(h.logs.size,1)
  h.dropAll()
  assert.equal(s.logs,0);assert.equal(h.logs.size,2)
  const other=grove(),delta=h.drain()
  other.harvest.apply(delta)
  assert.deepEqual(other.harvest.save(),h.save())
  assert.ok(!h.drain())
  const saved=JSON.parse(JSON.stringify(h.save()))
  h.load(saved);h.load(saved)
  assert.deepEqual(h.save(),saved)
  assert.ok(!s.space.near(b.x,b.z)?.includes(b))
})

test('Two sticks and one rock yield one wielded axe. A full bag can recycle empty stacks, or keep the original items',()=>{
  const s=grove(),h=s.harvest,cell=s.bag
  const hit={surface:'bark',object:s.forest.trunks[0]}
  const craft=()=>{s.press('Enter');s.step(2.6)}
  cell.add('stick',2);s.press('KeyK');s.step(.8);s.press('Enter');craft()
  assert.equal(cell.count('stick'),2);assert.equal(s.axe,null)
  cell.add('stick',1);cell.add('rock',2);cell.add('wood',32)
  const before=cell.save();craft()
  assert.deepEqual(cell.save(),before);assert.equal(s.axe,null)
  cell.remove('rock',1);craft()
  assert.equal(cell.count('rock'),0);assert.equal(cell.count('stick'),1)
  assert.equal(cell.count('axe'),1);assert.equal(s.axe,'axe')
  h.strike(hit);assert.equal(h.chops.get(0),1)
  s.press('Digit4');assert.equal(s.axe,null)
  h.strike(hit);assert.equal(h.chops.get(0),1)
  s.readyAxe();assert.equal(s.axe,'axe');assert.equal(cell.count('axe'),1)
  cell.remove('axe',1)
  assert.equal(s.axe,null);h.strike(hit);assert.equal(h.chops.get(0),1)
  assert.equal(h.logs.size,0)
})

test('Ground pickups cannot be spent through a wall or with full pockets. Reset restores the site',()=>{
  const s=grove(),h=s.harvest
  const item=h.forage.nearby(-12,14,5).find(p=>p.kind==='rock')
  ground(s,item.x,item.z+1.1);s.pitch=-.95
  assert.match(h.prompt(),/Take rock/)
  s.fleet={cars:[],nearest:()=>true}
  s.pitch=-.05
  assert.doesNotMatch(h.prompt(),/Take rock/)
  s.pitch=-.95;assert.match(h.prompt(),/Take rock/)
  s.fleet=null
  const wall={x:item.x,y:2,z:item.z+.4,h:2.8,halfX:2,halfZ:.08}
  s.space.add(wall);assert.doesNotMatch(h.prompt(),/Take rock/);s.space.remove(wall)
  s.bag.add('wood',40);s.press('KeyE')
  assert.ok(!h.gathered.has(item.id))
  s.bag.remove('wood',4);s.press('KeyE')
  assert.equal(s.pack.rock,1);assert.ok(h.gathered.has(item.id))
  assert.equal(h.action('gather',item.id,'rock'),false)
  const data=h.save()
  h.reset();assert.match(h.prompt(),/Take rock/)
  h.load(data);assert.ok(h.gathered.has(item.id))
})

test('Logs land on a deck, stay behind walls and cannot be pulled through one',()=>{
  const s=grove(),h=s.harvest
  ground(s,21,4)
  s.space.add({x:21,y:2.1,z:2.8,h:.2,halfX:3,halfZ:2,deck:true,roofOnly:true})
  const wall={x:21,y:2.3,z:3,h:3,halfX:2,halfZ:.126}
  s.space.add(wall)
  s.y+=.3;s.logs=1
  h.toss()
  const p=[...h.logs.values()][0]
  assert.ok(p.z>3)
  assert.ok(Math.abs(p.y-2.3)<1e-5)
  s.z=1.89;s.yaw=Math.PI
  assert.equal(h.use(),false)
  s.space.remove(wall)
  assert.equal(h.use(),true)
  assert.equal(s.logs,1)
})

test('Real civilian wrecks yield finite steel. Full pockets never spend the last panel',()=>{
  const s=grove(),space=s.space
  wrecks({area:new T.Group(),mat:new T.MeshStandardMaterial(),dirt:masonry(),worn:rng(1),
    space,y:2,fires:[],shade:{rect(){}}},0,{segments:[]})
  assert.equal(space.wrecks.length,11)
  s.harvest=createHarvest(s)
  const w=space.wrecks[0],h=s.harvest
  ground(s,w.x+1.82,w.z,Math.PI/2)
  assert.match(h.prompt(),/Salvage steel/)
  s.bag.add('wood',40)
  s.press('KeyE')
  assert.equal(h.salvaged.size,0)
  s.bag.remove('wood',4)
  for(let i=0;i<w.yield+2;i++)s.press('KeyE')
  assert.equal(s.pack.metal,w.yield)
  assert.match(h.prompt(),/stripped/)
  h.load(h.save())
  s.press('KeyE')
  assert.equal(s.pack.metal,w.yield)
})

test('Construction loot is three-dimensional, sorts losslessly and respects 4 / 20 stack sizes',()=>{
  const s=grove(),mat=new T.MeshStandardMaterial({vertexColors:true})
  const supplies=createSupplies(new T.Scene(),s.land,s.space,{doors:[],loot:[],mat},{loot:[]})
  const bag=createStore(7)
  for(const [id,count] of [['hatchet',1],['hardware',41],['metal',9]]){
    const group=supplies.model({id})
    assert.equal(group.children.length,1)
    const mesh=group.children[0]
    assert.equal(mesh.material,mat)
    assert.ok(mesh.geometry.attributes.position.count>100)
    assert.ok(mesh.geometry.attributes.uv)
    assert.equal(bag.add(id,count),0)
  }
  bag.sort()
  assert.deepEqual(bag.cells.map(c=>c.count),[4,4,1,20,20,1,1])
  const saved=createStash({cells:bag.save()},10)
  assert.equal(saved.store.count('hardware'),41)
  assert.equal(saved.store.add('wood',13),1)
  assert.equal(saved.store.size,10)
})

test('Authored town trees can be cut and every construction cache is within reach on foot',async t=>{
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const {createSettlements}=await import('../src/wild/settlements.js')
  const {createCabins}=await import('../src/wild/cabins.js')
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),space=new SpatialGrid()
  const land=createLand(),s=ground(new Expedition(land,space))
  land.decks=space
  const forest=s.forest=await createForest(scene,land)
  for(const t of forest.trunks)space.add(t)
  const start=forest.trunks.length
  const town=await createSettlements(scene,land,space,undefined,forest)
  const cabins=createCabins(scene,land,space,town)
  s.supplies=createSupplies(scene,land,space,town,cabins)
  s.supplies.reset(0)
  s.harvest=createHarvest(s)
  s.ballistics=createBallistics(scene,land,space,forest)
  function approach(p,radii,y,interact){
    for(const r of radii)for(let i=0;i<20;i++){
      const yaw=i*Math.PI/10,x=p.x+Math.sin(yaw)*r,z=p.z+Math.cos(yaw)*r
      const pos={x,z}
      space.slide(pos,y)
      if(Math.hypot(pos.x-x,pos.z-z)>.03)continue
      Object.assign(s,{x,y:y+1.68,z,yaw,pitch:Math.atan2(p.y-y-1.68,r)})
      if(interact())return true
    }
    return false
  }
  const tools=s.supplies.items.filter(o=>['hardware','hatchet','metal'].includes(o.item.id))
  assert.ok(!tools.some(o=>o.item.id==='hatchet'))
  assert.ok(tools.length>100)
  for(const p of tools){
    assert.ok(approach(p,[1.5,1.28,1.06,.84,.66],land.height(p.x,p.z),
      ()=>s.supplies.focus(s)===p),`Blocked ${p.item.id} at ${p.x}, ${p.z}`)
  }
  const street=forest.trunks.slice(start)
  s.bag.add('axe',1);s.readyAxe()
  assert.ok(street.length>=50&&street.some(t=>t.planter))
  for(const tree of street){
    assert.equal(space.near(tree.x,tree.z).filter(o=>o===tree).length,1)
    const y=tree.y-(tree.planter?.72:0)
    assert.ok(approach(tree,[1.35,.97,1.68,1.84],y,()=>{
      s.pitch=-.12
      camera.position.copy(s)
      camera.rotation.set(s.pitch,s.yaw,0,'YXZ')
      forest.update(camera,0,'fast')
      s.secondary=true
      s.attack()
      return s.harvest.chops.get(tree.treeId)===1
    }),`Unreachable trunk at ${tree.x}, ${tree.z}`)
  }
})

test('Each raw log needs its own vehicle slot. A full pack can still unload directly to the shoulder',()=>{
  const {s}=valley()
  s.forest={trunks:[]};s.harvest=createHarvest(s)
  s.bag.set('wood',s.bag.size*4)
  for(const car of s.fleet.cars){
    const {x,z,yaw,cargo}=car,{store}=cargo.stash
    ground(s,x+2.75*Math.sin(yaw),z+2.75*Math.cos(yaw),yaw)
    s.logs=1
    store.add('wood',store.size*4-1)
    s.harvest.use()
    assert.equal(s.logs,1);assert.equal(store.count('log'),0)
    assert.equal(store.count('wood'),store.size*4-1)
    store.remove('wood',3)
    s.harvest.use()
    assert.equal(s.logs,0);assert.equal(store.count('log'),1)
    assert.equal(store.count('wood'),(store.size-1)*4)
    s.harvest.use()
    assert.equal(s.transfer('stash',store.size-1),false)
    assert.ok(s.harvest.shoulder('stash',store.size-1))
    assert.equal(s.logs,1);assert.equal(store.count('log'),0)
    assert.equal(s.pack.wood,s.bag.size*4)
    s.clear()
  }
})

test('Every fleet trunk opens from behind. The Fjord takes physical logs and scrolls to its last cell',()=>{
  const {s}=valley()
  s.forest={trunks:[]}
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(69,16/9,.065,500)
  s.harvest=createHarvest(s,scene)
  for(const car of s.fleet.cars){
    const {x,z,yaw,cargo}=car,size=cargoSize[car.kind]
    ground(s,x+2.75*Math.sin(yaw),z+2.75*Math.cos(yaw),yaw)
    assert.equal(s.harvest.cargo(),cargo)
    assert.equal(cargo.stash.store.size,size)
    s.press('KeyE')
    assert.ok(s.packOpen)
    const places=arrangeLeaves(s,size===25?1:0).places.filter(p=>p.area==='stash')
    assert.equal(places.at(-1).i,size-1)
    assert.equal(places.length,Math.min(20,size))
    s.clear()
    ground(s,x-1.61*Math.cos(yaw),z+1.61*Math.sin(yaw),yaw)
    assert.equal(s.harvest.cargo(),undefined)
  }
  const truck=s.fleet.cars.find(c=>c.kind==='pickup')
  ground(s,truck.x+2.75*Math.sin(truck.yaw),truck.z+2.75*Math.cos(truck.yaw),truck.yaw)
  s.logs=2;s.stow=1
  camera.position.set(s.x,s.y,s.z)
  s.harvest.update(.4,camera)
  const carried=scene.getObjectByName('Carried timber')
  assert.ok(carried.visible&&carried.children.every(c=>c.visible))
  s.press('KeyE');s.press('KeyE')
  assert.equal(s.logs,0)
  assert.equal(truck.cargo.stash.store.count('log'),2)
  assert.equal(truck.cargo.stash.store.count('wood'),0)
  s.harvest.update(.35,camera)
  assert.ok(!carried.visible)
  assert.ok(truck.model.timber.visible&&truck.model.timber.children[1].visible)
  s.press('KeyE')
  assert.equal(s.locker(),truck.cargo.stash)
  s.transfer('stash',0)
  assert.equal(s.pack.log,1);assert.equal(s.pack.wood,0)
  assert.ok(s.harvest.shoulder('stash',1))
  assert.equal(s.logs,1)
  assert.equal(truck.cargo.stash.store.count('log'),0)
  truck.cargo.stash.store.add('wood',3)
  s.harvest.update(.12,camera)
  assert.equal(truck.model.timber.visible,false)
})
