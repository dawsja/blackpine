import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {squad} from './helpers/coop-squad.mjs'

test('Host and observers see one confirmed mark and the shooting guest gets no duplicate',()=>{
  const {all,run,land,quiet}=squad(3)
  for(const [i,v] of all.entries())land(v,i*2,0)
  quiet();run(.7)
  const [host,guest]=all.map(v=>v.s.infected)
  Object.assign(host.actors[0],{x:2,z:-8,y:2,homeX:2,homeZ:-8,alive:true,health:100})
  run(.65)
  const first=new T.Vector3(.01,1.35,.12),second=new T.Vector3(.02,1.26,.138)
  const shot=(infected,rest)=>infected.damage({object:infected.actors[0],x:2,y:3.34,z:-8,weapon:'mp5',rest,
    normal:new T.Vector3(0,0,1),direction:new T.Vector3(0,0,-1)},29)
  shot(guest,first)
  run(.4)
  shot(host,second)
  run(.4)
  for(const v of all){
    const a=v.s.infected.actors[0],p=new T.Vector3()
    assert.equal(a.health,42)
    assert.ok(p.fromArray(a.wounds,0).distanceTo(second)<.0001)
    assert.ok(p.fromArray(a.wounds,4).distanceTo(first)<.0001)
    assert.equal(a.wounds[11],0)
  }
})

test('The host hunts every player, guests see the same bodies and their hits count',()=>{
  const {all:[a,b],run,land,quiet}=squad()
  land(a,0,0);land(b,40,0);quiet();run(.6)
  const z=a.s.infected.actors[0]
  Object.assign(z,{x:40,z:-7,homeX:40,homeZ:-7,alive:true,health:100,yaw:0});run(.6)
  assert.equal(z.prey?.id,1)
  const copy=b.s.infected.actors[0]
  assert.ok(Math.hypot(copy.x-z.x,copy.z-z.z)<.6,'apart '+Math.hypot(copy.x-z.x,copy.z-z.z))
  const before=b.s.health
  run(6)
  assert.ok(b.s.health<before,'the guest is attacked');assert.equal(a.s.health,100)
  assert.ok(Math.hypot(copy.x-z.x,copy.z-z.z)<.6)
  const hit=n=>b.s.infected.damage({object:copy,x:copy.x,y:copy.y+1.3,z:copy.z,normal:new T.Vector3(0,0,1)},n)
  assert.equal(hit(30),false);run(.3)
  assert.ok(Math.abs(z.health-70)<1.01,'health '+z.health)
  assert.equal(hit(90),true);assert.equal(copy.alive,false);run(.4)
  assert.equal(z.alive,false);assert.equal(copy.alive,false)
  assert.equal(copy.fall,z.fall)
  assert.equal(copy.fate,z.fate)
  assert.ok(Math.abs(Math.sin(z.yaw-copy.yaw))<.001)
  assert.equal(b.s.kills,1);assert.equal(a.s.kills,0)
})
