import assert from 'node:assert/strict'
import test from 'node:test'
import {squad} from './helpers/coop-squad.mjs'

test('Two valleys agree on doors, boards, loot, dropped gear, the base and its storage',()=>{
  const {all:[a,b],run,land,quiet}=squad()
  land(a,-8,57.5);land(b,0,57.5);quiet();run(.5)
  // A door opened by the guest swings the same way for the host.
  b.s.doors[1].toggle({x:0,y:3.6,z:58});run(.8)
  assert.equal(a.s.doors[1].open,true)
  assert.ok(Math.abs(a.s.doors[1].group.rotation.y-b.s.doors[1].group.rotation.y)<1e-6)
  assert.ok(a.heard.includes('door'))
  a.s.doors[0].boards=2;a.s.doors[0].integrity=200;a.s.doors[0].barricade(2);run(.4)
  assert.equal(b.s.doors[0].boards,2);assert.equal(b.s.doors[0].integrity,200)
  // Loot disappears for both.
  const site=a.s.supplies.items.findIndex(p=>p.item?.id==='med')
  a.s.supplies.put(a.s.supplies.items[site],null,500);run(.4)
  assert.equal(b.s.supplies.items[site].item,null)
  b.s.bag.add('food',3);b.s.discard(b.s.bag.cells.findIndex(c=>c?.id==='food'));run(.4)
  assert.equal(a.s.supplies.dropped.length,1)
  assert.deepEqual(a.s.supplies.dropped[0].item,{id:'food',count:3})
  a.s.supplies.take(a.s.supplies.dropped[0].key);run(.4)
  assert.equal(b.s.supplies.dropped.length,0)
  // The base belongs to everyone, the footlocker to one pair of hands.
  b.s.claim();run(.4)
  assert.equal(a.s.base?.id,1)
  b.s.keys.add('Tab');b.s.bag.add('ammo',40);run(.3)
  b.s.home().stash.store.add('ammo',40);run(.5)
  assert.equal(a.s.base.stash.reserve,40)
  a.s.x=0;a.s.z=56;run(.4)
  assert.ok(b.s.locker());assert.equal(a.s.locker(),null)
  b.s.keys.delete('Tab');run(.5)
  assert.ok(a.s.locker())
})

test('When two people change the same thing at once, everybody ends up with the same result',()=>{
  const {all,run,land,quiet}=squad(3),[a,b,c]=all
  all.forEach((v,i)=>land(v,i*8-8,57.5));quiet();run(.5)
  const put=(v,item)=>v.s.supplies.put(v.s.supplies.items[5],item)
  put(b,{id:'med',count:1});put(c,{id:'water',count:1});run(1)
  const got=all.map(v=>v.s.supplies.items[5].item?.id)
  assert.equal(new Set(got).size,1,got.join())
})
