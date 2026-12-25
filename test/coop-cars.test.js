import assert from 'node:assert/strict'
import test from 'node:test'
import {squad} from './helpers/coop-squad.mjs'

test('Four people share a car, the driver steers, and passengers can move over',()=>{
  const {all,run,land,quiet}=squad(4),car=v=>v.s.fleet.cars[0]
  const {x,z}=car(all[0])
  all.forEach((v,i)=>land(v,x+[-1.7,1.7,-1.8,1.8][i],z+[0,0,1,1][i]));quiet();run(.5)
  for(const v of all.slice().reverse()){v.s.fleet.enter(v.s);run(.4)}
  for(const v of all)assert.deepEqual(car(v).crew,[3,2,1,0])
  assert.deepEqual(all.map(v=>v.s.seat),[3,2,1,0])
  const driver=all[3]
  driver.s.keys.add('KeyW');run(3);driver.s.keys.delete('KeyW')
  assert.ok(Math.abs(car(driver).distance)>5)
  for(const v of all)assert.ok(Math.hypot(v.s.x-driver.s.x,v.s.z-driver.s.z)<3.5,'seat '+v.s.seat)
  driver.s.keys.add('Space');run(3);driver.s.keys.delete('Space');run(.5)
  for(const v of all)assert.ok(Math.hypot(car(v).x-car(driver).x,car(v).z-car(driver).z)<.02)
  driver.s.exitPending=true;run(.6)
  assert.equal(driver.s.phase,'ground')
  for(const v of all)assert.deepEqual(car(v).crew,[null,2,1,0])
  all[2].s.press('Seat');run(.5)
  for(const v of all)assert.deepEqual(car(v).crew.filter(n=>n===2).length,1)
  assert.equal(new Set(car(all[0]).crew.filter(n=>n!==null)).size,3)
})
