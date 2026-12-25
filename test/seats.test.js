import assert from 'node:assert/strict'
import test from 'node:test'
import {seats,seatNames,jumpPlaces,jumpHolds} from '../src/wild/seats.js'
import {squad} from './helpers/coop-squad.mjs'

const {hypot,abs}=Math
const apart=(a,b)=>hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const pairs=list=>list.flatMap((a,i)=>list.slice(i+1).map((b,j)=>[a,b,`${i} and ${i+1+j}`]))
const numbers=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite)
// Shoulders, and half the opening of the helicopter door with its outer face.
const shoulder=.25,opening=.77,sill=-.996

test('Every vehicle has four complete seats',()=>{
  assert.deepEqual(Object.keys(seats).sort(),['jeep','pickup','wagon'])
  assert.equal(seatNames.length,4)
  for(const [kind,list] of Object.entries(seats)){
    assert.equal(list.length,4,kind)
    for(const [i,s] of list.entries()){
      const at=kind+' '+seatNames[i]
      assert.deepEqual(Object.keys(s),['eye','hip','floor','feet','yaw','out','hands'],at)
      assert.ok(numbers(s.eye,3)&&numbers(s.hip,3)&&numbers(s.out,2),at)
      assert.ok([s.floor,s.feet,s.yaw].every(Number.isFinite),at)
      assert.ok(s.hands===null||s.hands.length===2&&s.hands.every(h=>h===null||numbers(h,3)),at)
    }
    // Only the driver has the wheel, everyone else gets something to hold.
    assert.equal(list[0].hands,null)
    for(const s of list.slice(1))assert.ok(s.hands.some(Boolean),kind)
  }
})

test('The view of the driver is the same in all three',()=>{
  for(const list of Object.values(seats))assert.deepEqual(list[0].eye,[-.39,1.515,.505])
})

test('Everyone sits inside the hull, on their own side, with room for legs and elbows',()=>{
  for(const [kind,list] of Object.entries(seats)){
    for(const [i,{eye,hip,floor,feet,hands,out}] of list.entries()){
      const at=kind+' '+seatNames[i],side=i%2?1:-1
      // Half the width of the pelvis and of the head have to fit as well.
      assert.ok(abs(hip[0])+.18<.88&&abs(eye[0])+.1<.88,at)
      for(const z of [eye[2],hip[2],hip[2]-feet])assert.ok(abs(z-.093)<1.91,at)
      assert.ok(hip[0]*side>0&&eye[0]*side>0&&out[0]*side>0,at)
      const torso=eye[1]-hip[1],shin=hip[1]-floor
      assert.ok(torso>.5&&torso<.8,at+' torso '+torso)
      assert.ok(shin>.2&&shin<.65,at+' knees '+shin)
      // Within reach of a shoulder that sits below and behind the eye.
      for(const [j,h] of (hands??[]).entries())if(h)
        assert.ok(apart(h,[eye[0]+(j?.19:-.19),eye[1]-.24,eye[2]+.1])<.64,at+' reach')
      // Getting out puts the feet clear of the bodywork.
      assert.ok(abs(out[0])>.88+.3,at)
    }
    for(const [a,b,who] of pairs(list))assert.ok(apart(a.eye,b.eye)>=.5,kind+' '+who)
    // The boots in the back stay behind the hips in front.
    for(const i of [0,1])assert.ok(list[i+2].hip[2]-list[i+2].feet>list[i].hip[2]+.1,kind)
  }
})

test('Four stand in the helicopter without touching each other or the walls',()=>{
  assert.deepEqual(jumpPlaces[0],[0,0,0])
  assert.equal(jumpPlaces.length,4)
  assert.equal(jumpHolds.length,4)
  for(const [i,p] of jumpPlaces.entries()){
    assert.ok(numbers(p,3)&&numbers(jumpHolds[i],3))
    // Everyone stands on the same deck.
    assert.equal(p[1],0)
    assert.ok(abs(p[0])+shoulder<2.29&&p[2]-shoulder> -.86&&p[2]+shoulder<1.25,'place '+i)
    assert.ok(apart(jumpHolds[i],[p[0],p[1]-.24,p[2]])<.8,'reach '+i)
  }
  for(const [a,b,who] of pairs(jumpPlaces))assert.ok(apart(a,b)>=.55,who)
})

test('From every place the jump goes through the open door',()=>{
  const {all}=squad(4)
  for(const [i,{s}] of all.entries()){
    s.step(1/60)
    assert.equal(s.phase,'cabin')
    s.press('Space')
    assert.equal(s.phase,'fall')
    const x0=s.jumpX,z0=s.jumpZ;let inside=0
    assert.ok(hypot(s.x-x0-jumpPlaces[i][0],s.z-z0-jumpPlaces[i][2])<.01)
    for(let n=0;n<90&&s.z-z0>sill-shoulder;n++){
      s.step(1/240)
      const z=s.z-z0
      // Between the inner and the outer face of the door frame.
      if(z<-.837+shoulder){inside++;assert.ok(abs(s.x-x0)+shoulder<opening,`place ${i} is ${(s.x-x0).toFixed(2)} off the middle`)}
    }
    assert.ok(inside>1&&s.z-z0<=sill-shoulder,'place '+i)
  }
})
