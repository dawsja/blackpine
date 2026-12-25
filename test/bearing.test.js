import assert from 'node:assert/strict'
import test from 'node:test'
import {compassBearing} from '../src/wild/bearing.js'
import {Expedition} from '../src/wild/simulation.js'

test('Compass bearings run clockwise from the field map’s north',()=>{
  for(const [x,z,degrees] of [[0,-1,0],[1,-1,45],[1,0,90],[0,1,180],[-1,0,270],[-1,-1,315]]){
    const yaw=Math.atan2(-x,-z)
    assert.equal(compassBearing({yaw}),degrees)
  }
})

test('Repeated turns preserve fractional headings on both sides of north',()=>{
  for(const turns of [-20,-1,0,1,20]){
    for(const degrees of [.125,93.625,359.875]){
      const angle=compassBearing({yaw:turns*2*Math.PI-degrees*Math.PI/180})
      assert.ok(angle>=0&&angle<360)
      assert.ok(Math.abs(angle-degrees)<1e-10)
    }
  }
  for(const yaw of [0,-0,2*Math.PI,-2*Math.PI,Number.EPSILON])assert.equal(compassBearing({yaw}),0)
})

test('Looking right increases the bearing in flight and on foot, independent of vertical aim',()=>{
  const s=new Expedition({height:()=>0})
  for(const phase of ['cabin','fall','chute','ground']){
    s.phaseTo(phase)
    const start=compassBearing(s)
    s.look(100,0,1)
    const after=compassBearing(s)
    assert.ok(after>start)
    s.look(0,200,1)
    assert.equal(compassBearing(s),after)
  }
})

test('Driving follows the current view, even mid-turn between the chassis and target head angle',()=>{
  const state={phase:'drive',vehicle:{yaw:-Math.PI/2},headYaw:-Math.PI/2,yaw:-3*Math.PI/4}
  assert.equal(compassBearing(state),135)
})
