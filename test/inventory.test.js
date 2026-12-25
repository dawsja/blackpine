import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene} from 'three'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'
import {createSupplies} from '../src/wild/supplies.js'
import {snapshot,restore} from '../src/wild/run-save.js'
import {backpacks,createStash,createStore,goods,pockets,send,shift} from '../src/wild/inventory.js'

function camp(){
  const land={height:()=>0},space=new SpatialGrid()
  const s=new Expedition(land,space),hut={name:'Cabin',id:0,doors:[]}
  let inside=true
  s.shelters={inside:()=>inside?hut:null,buildings:[hut],reset(){hut.stash=null}}
  s.infected={actors:[],horde:{},step(){}}
  s.fleet={cars:[],reset(){}}
  s.doors=[]
  s.supplies=createSupplies(new Scene(),land,space,{doors:s.doors,loot:[]},{loot:[]})
  Object.assign(s,{phase:'ground',grounded:true,x:60,z:60,y:1.68,pitch:-.54})
  return {state:s,hut,leave(){inside=false},restart(seed){s.reset();s.supplies.reset(seed)}}
}
const total=(s,id)=>s.bag.count(id)+s.supplies.dropped.reduce((n,p)=>n+(p.item.id===id?p.item.count:0)+
  (p.item.cells??[]).reduce((m,c)=>m+(c.id===id?c.count:0),0),0)

test('Stacks fill up before new places are used, and the rest is refused',()=>{
  const bag=createStore(2)
  assert.equal(bag.add('med',2),0)
  assert.equal(bag.add('med',3),0)
  assert.deepEqual(bag.cells,[{id:'med',count:3},{id:'med',count:2}])
  assert.equal(bag.room('med'),1)
  assert.equal(bag.room('ammo'),0)
  assert.equal(bag.add('med',4),3)
  assert.equal(bag.add('ammo',9),9)
})

test('Moving merges the same kind, swaps different ones and splits into empty places',()=>{
  const bag=createStore(4)
  bag.add('ammo',90);bag.add('med',1)
  assert.ok(shift(bag,0,bag,3,20))
  assert.deepEqual(bag.cells.map(c=>c&&c.count),[40,30,1,20])
  assert.ok(shift(bag,3,bag,1))
  assert.deepEqual(bag.cells[1],{id:'ammo',count:50})
  assert.equal(bag.cells[3],null)
  assert.ok(shift(bag,2,bag,0))
  assert.equal(bag.cells[0].id,'med');assert.equal(bag.cells[2].count,40)
  // Half a stack cannot be put on top of something else.
  assert.equal(shift(bag,1,bag,0,5),false)
  assert.equal(shift(bag,3,bag,0),false)
  assert.equal(shift(bag,0,bag,99),false)
  // Overflow stays where it came from.
  assert.ok(shift(bag,2,bag,1))
  assert.deepEqual([bag.cells[1].count,bag.cells[2].count],[60,30])
})

test('Sorting merges stacks and keeps every item',()=>{
  const bag=createStore(10)
  bag.load([{id:'wood',count:1},null,{id:'ammo',count:7},{id:'med',count:1},{id:'wood',count:2},null,{id:'ammo',count:58},{id:'med',count:1}])
  bag.sort()
  assert.deepEqual(bag.cells.filter(Boolean),[{id:'med',count:2},{id:'ammo',count:60},{id:'ammo',count:5},{id:'wood',count:3}])
  assert.equal(bag.cells.length,10)
})

test('A backpack adds places, and a smaller one never destroys what it cannot hold',()=>{
  const {state:s}=camp()
  for(let i=0;i<pockets;i++)s.receive({id:'wood',count:goods.wood.stack})
  assert.equal(s.receive({id:'med',count:1}),false)
  assert.match(s.message,/Pockets full/)
  assert.equal(s.receive({id:'ruck'}),null)
  assert.equal(s.bag.size,pockets+backpacks.ruck.cells)
  for(let i=0;i<25;i++)s.receive({id:'food',count:3})
  const left=s.receive({id:'daypack'})
  assert.equal(left.id,'ruck')
  assert.equal(s.worn,'daypack')
  assert.equal(s.bag.count('food')+left.cells.reduce((n,c)=>n+c.count,0),75)
  assert.equal(s.bag.count('wood'),40)
  assert.equal(s.bag.cells.length,20)
})

test('A partly filled bag takes what fits and leaves the rest where it was',()=>{
  const {state:s}=camp()
  for(let i=0;i<pockets-1;i++)s.receive({id:'wood',count:4})
  assert.deepEqual(s.receive({id:'ammo',count:75}),{id:'ammo',count:15})
  assert.equal(s.reserve,60)
})

test('Dropped items lie in front of the player, pile up and can be taken back',()=>{
  const {state:s}=camp()
  s.receive({id:'food',count:3})
  assert.ok(s.discard(0,1));assert.ok(s.discard(0,1))
  assert.equal(s.pack.food,1)
  assert.equal(s.supplies.dropped.length,1)
  assert.deepEqual(s.supplies.dropped[0].item,{id:'food',count:2})
  const p=s.supplies.dropped[0]
  assert.ok(Math.hypot(p.x-s.x,p.z-s.z)<1.3)
  assert.equal(s.supplies.focus(s),p)
  s.press('KeyE')
  assert.equal(s.pack.food,3);assert.equal(s.supplies.dropped.length,0)
  s.swimming=true
  assert.equal(s.discard(0),false);assert.equal(s.pack.food,3)
})

test('A backpack put down keeps its contents until it is picked up again',()=>{
  const {state:s}=camp()
  s.receive({id:'daypack'})
  for(let i=0;i<12;i++)s.receive({id:'water',count:3})
  s.discard('worn')
  assert.equal(s.worn,null);assert.equal(s.bag.size,pockets)
  assert.equal(s.pack.water,30);assert.equal(total(s,'water'),36)
  assert.match(s.supplies.prompt(s),/Daypack.*2 stacks inside/)
  s.press('KeyE')
  assert.equal(s.pack.water,36);assert.equal(s.worn,'daypack')
})

test('Eating a chosen stack uses that stack and nothing is eaten when full',()=>{
  const {state:s}=camp()
  s.bag.load([{id:'food',count:2},{id:'food',count:3}])
  s.hunger=100;s.consume('food',0)
  assert.equal(s.pack.food,5)
  s.hunger=10;s.consume('food',0)
  assert.deepEqual(s.bag.cells.slice(0,2).map(c=>c.count),[1,3])
  s.hunger=10;s.consume('food',0)
  assert.equal(s.bag.cells[0],null)
  assert.equal(s.hunger,65)
})

test('Guns can be unloaded, dropped and racked without losing a round',()=>{
  const {state:s,hut}=camp()
  s.receive({id:'ak',count:22});s.receive({id:'usp',count:8})
  assert.ok(s.unload(0))
  assert.equal(s.ammo.ak,0);assert.equal(s.reserve,22)
  s.claim()
  assert.equal(s.rack({gun:2},{rack:0}),false)
  assert.ok(s.rack({gun:2},{rack:2}))
  assert.deepEqual(hut.stash.slots[2],{id:'usp',count:8})
  assert.equal(s.weapon,'knife')
  // A second USP cannot be carried next to the first.
  s.receive({id:'usp',count:3})
  assert.ok(s.rack({rack:2},{gun:2}))
  assert.equal(s.ammo.usp,8);assert.deepEqual(hut.stash.slots[2],{id:'usp',count:3})
  assert.ok(s.rack({gun:0},{gun:1}))
  assert.deepEqual(s.slots.slice(0,2),[null,'ak'])
  s.equip('ak');s.discard({gun:1})
  assert.equal(s.slots[1],null);assert.equal(s.weapon,'knife')
  assert.equal(s.supplies.dropped[0].item.id,'ak')
  assert.equal(s.discard({gun:3}),false)
})

test('Storage only works inside the building that holds it',()=>{
  const c=camp(),{state:s,hut}=c
  s.receive({id:'med',count:2});s.claim()
  assert.ok(s.transfer('bag',0,1))
  assert.deepEqual([s.pack.med,hut.stash.pack.med],[1,1])
  assert.ok(s.transfer('stash',0))
  assert.equal(s.pack.med,2)
  c.leave()
  assert.equal(s.transfer('bag',0),false)
  assert.equal(s.arrange('bag',0,'stash',0),false)
  assert.equal(s.pack.med,2)
})

test('Storage grows instead of filling up',()=>{
  const box=createStash(),bag=createStore(40)
  for(let i=0;i<40;i++)bag.cells[i]={id:'wood',count:4}
  for(let i=0;i<40;i++)assert.equal(send(bag,i,box.store),4)
  assert.equal(box.pack.wood,160)
})

test('Backpack, layout and dropped items survive saving and loading',()=>{
  const world=camp(),{state:s}=world
  s.receive({id:'assault'});s.receive({id:'med',count:2})
  s.arrange('bag',0,'bag',17);s.receive({id:'ammo',count:44})
  s.receive({id:'wood',count:3});s.discard(s.bag.cells.findIndex(c=>c?.id==='wood'),2)
  const saved=JSON.parse(JSON.stringify(snapshot(s)))
  assert.ok(restore(world,saved))
  assert.equal(s.worn,'assault');assert.equal(s.bag.size,25)
  assert.deepEqual(s.bag.cells[17],{id:'med',count:2})
  assert.equal(s.reserve,44);assert.equal(s.pack.wood,1)
  assert.deepEqual(s.supplies.dropped.map(p=>p.item),[{id:'wood',count:2}])
  s.supplies.reset();s.reset()
  assert.equal(s.worn,null);assert.equal(s.bag.size,pockets);assert.equal(s.supplies.dropped.length,0)
})
