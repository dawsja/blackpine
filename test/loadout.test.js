import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene} from 'three'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'
import {createSupplies} from '../src/wild/supplies.js'
import {snapshot,restore} from '../src/wild/run-save.js'

function camp(){
  const land={height:()=>0},space=new SpatialGrid()
  const s=new Expedition(land,space),hut={name:'Cabin',id:0}
  s.shelters={inside:()=>hut,buildings:[hut],reset(){hut.stash=null}}
  s.infected={actors:[],horde:{},step(){}}
  s.fleet={cars:[],reset(){}}
  s.doors=[]
  s.supplies=createSupplies(new Scene(),land,space,{doors:s.doors,loot:[]},{loot:[]})
  Object.assign(s,{phase:'ground',grounded:true,x:4,z:-5.6,y:1.68,pitch:-.54})
  return {state:s,restart(seed){s.reset();s.supplies.reset(seed)}}
}

test('A single ammo box reloads several weapons, even after an interrupted reload',()=>{
  const s=camp().state
  s.receive({id:'ammo',count:18})
  s.receive({id:'ak',count:25})
  s.receive({id:'mp5',count:21})
  s.receive({id:'usp',count:1})
  s.press('KeyR');s.step(1.3)
  s.press('Digit1');s.step(.9)
  assert.equal(s.ammo.usp,1)
  assert.equal(s.reserve,18)
  for(const [slot,remaining] of [[1,13],[2,9],[3,0]]){
    s.press('Digit'+slot);s.press('KeyR');s.step(3)
    assert.equal(s.reserve,remaining)
  }
  assert.deepEqual([s.ammo.ak,s.ammo.mp5,s.ammo.usp],[30,25,10])
  s.receive({id:'mp5',count:6})
  assert.equal(s.reserve,6)
  assert.equal(s.weapon,'usp')
  assert.equal(s.ammo.mp5,25)
  assert.equal(s.receive({id:'usp',count:0}),false)
})

test('Loot descriptions identify the actual gun replaced and keep its remaining rounds',()=>{
  const s=camp().state
  assert.ok(s.supplies.items.filter(p=>p.item.id==='ammo').every(p=>!('for' in p.item)))
  s.x=s.supplies.items.find(p=>p.z===-7&&p.item.id==='ammo').x
  const focus=s.supplies.focus(s)
  assert.deepEqual(focus.item,{id:'ammo',count:12})
  assert.match(s.supplies.prompt(s),/12 ammo/)
  s.press('KeyE')
  assert.equal(s.reserve,12)
  s.receive({id:'ak',count:11})
  focus.item={id:'mp5',count:7}
  assert.match(s.supplies.prompt(s),/Take MP5A3.*Slot 2/)
  s.press('KeyE')
  assert.equal(focus.item,null)
  focus.item={id:'scout',count:3}
  assert.match(s.supplies.prompt(s),/Swap MP5A3 for M700 Scout/)
  s.press('Digit1')
  assert.match(s.supplies.prompt(s),/Swap AK-47 for M700 Scout/)
  s.press('KeyE')
  assert.deepEqual(focus.item,{id:'ak',count:11})
  assert.equal(focus.restock,0)
  assert.equal(s.ammo.scout,3)
  assert.equal(s.reserve,12)
})

test('Stash exchanges and save restoration preserve all three magazines and the shared reserve',()=>{
  const world=camp(),s=world.state
  s.claim()
  s.receive({id:'ak',count:7});s.receive({id:'mp5',count:12});s.receive({id:'usp',count:5})
  s.receive({id:'ammo',count:25});s.press('KeyR')
  s.press('Tab');s.press('KeyR')
  assert.equal(s.reload,-1)
  for(const n of [1,2,3,4])s.press('Digit'+n)
  assert.deepEqual(s.slots,[null,null,null,'knife'])
  assert.equal(s.weapon,'knife')
  assert.equal(s.reserve,0)
  s.receive({id:'scout',count:3})
  s.receive({id:'ammo',count:8})
  s.weatherSeed=1729
  const saved=JSON.parse(JSON.stringify(snapshot(s)))
  s.weatherSeed=985
  assert.ok(restore(world,saved))
  assert.equal(s.weatherSeed,1729)
  assert.equal(s.reserve,8)
  assert.equal(s.base.stash.reserve,25)
  s.press('Tab')
  for(const n of [1,2,3])s.press('Digit'+n)
  assert.deepEqual(s.slots,['ak','mp5','usp','knife'])
  assert.deepEqual([s.ammo.ak,s.ammo.mp5,s.ammo.usp],[7,12,5])
  assert.deepEqual(s.base.stash.slots,[{id:'scout',count:3},null,null])
  s.press('ShiftLeft');s.press('KeyR')
  assert.equal(s.reserve,33)
  assert.equal(s.base.stash.reserve,0)
})

test('Old saves pool loose ammunition and move pistols while preserving loaded magazines',()=>{
  const world=camp(),s=world.state
  s.claim()
  const old=JSON.parse(JSON.stringify(snapshot(s)))
  // Runs from before the grid existed carry totals only.
  delete old.bag;delete old.worn;delete old.dropped;delete old.stashes[0].cells
  old.player.slots=['ak','usp','knife']
  old.player.weapon='usp'
  old.player.ammo.ak=13
  old.player.ammo.usp=4
  old.player.reserve={ak:8,mp5:11,usp:2}
  old.stashes[0].slots=[{id:'scout',count:3},{id:'usp',count:6}]
  old.stashes[0].reserve={carbine:15,usp:3}
  old.items[0]=[{id:'ammo',for:'mp5',count:9},0]
  assert.ok(restore(world,old))
  assert.deepEqual(s.slots,['ak',null,'usp','knife'])
  assert.equal(s.reserve,21)
  assert.equal(s.weapon,'usp')
  assert.deepEqual([s.ammo.ak,s.ammo.usp],[13,4])
  assert.deepEqual(s.base.stash.slots,[{id:'scout',count:3},null,{id:'usp',count:6}])
  assert.equal(s.base.stash.reserve,18)
  assert.deepEqual(s.supplies.items[0].item,{id:'ammo',count:9})
  const saved=JSON.parse(JSON.stringify(snapshot(s)))
  assert.ok(restore(world,saved))
  assert.equal(s.slots.length,4)
  assert.equal(s.reserve,21)
})

test('The knife has its own key and healing, eating and drinking are now on 5–7',()=>{
  const s=camp().state
  s.receive({id:'usp',count:5})
  Object.assign(s,{health:5,hunger:5,hydration:5})
  for(const id of ['med','food','water'])s.receive({id})
  s.press('Digit4')
  assert.equal(s.weapon,'knife')
  assert.equal(s.health,5)
  for(const n of [5,6,7])s.press('Digit'+n)
  assert.deepEqual([s.health,s.hunger,s.hydration],[50,60,60])
  assert.deepEqual(s.pack,{med:0,food:0,water:0,wood:0})
})
