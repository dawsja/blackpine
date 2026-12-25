import assert from 'node:assert/strict'
import test from 'node:test'
import {squad,bleedTime,tendTime} from './helpers/coop-squad.mjs'

test('A wounded player waits for help, and the run ends only when nobody is left standing',()=>{
  const {all:[a,b],run,land,quiet,over}=squad()
  land(a,0,0);land(b,0,-1.4);quiet();run(.5)
  b.s.wound(500);run(.4)
  assert.equal(b.s.phase,'ground');assert.equal(b.s.down,true)
  assert.ok(!a.team.prey().some(p=>p.id===1))
  a.s.press('KeyE');assert.equal(a.s.tending,1)
  const bleed=b.s.bleed;run(tendTime*.6)
  assert.ok(b.s.bleed>bleed-.6,'help stops the bleeding')
  run(tendTime*.6)
  assert.equal(b.s.down,false);assert.equal(b.s.health,35);assert.equal(a.s.tending,null)
  // Nobody comes this time. The gear stays, the player flies in again.
  b.s.slots[0]='ak';b.s.ammo.ak=11;b.s.wound(500);run(bleedTime+1,()=>{a.s.health=100})
  assert.equal(b.s.phase,'lost');assert.ok(a.s.supplies.dropped.some(p=>p.item.id==='ak'&&p.item.count===11))
  run(41,()=>{a.s.health=100})
  assert.equal(b.s.phase,'cabin');assert.equal(b.s.weapon,'knife');assert.equal(over.length,0)
  land(b,3,0);run(.5)
  a.s.wound(500);b.s.wound(500);run(2.5)
  assert.deepEqual(over.map(o=>o[0]).sort(),[0,1])
})
