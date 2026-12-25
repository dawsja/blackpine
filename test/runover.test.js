import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {SpatialGrid} from '../src/wild/simulation.js'
import {createInfected} from '../src/wild/infected.js'

function encounter(speed,lateral=0,longitudinal=-2,yaw=0){
  const space=new SpatialGrid(),events=[]
  const car={x:0,y:2,z:0,yaw,speed}
  const s={...car,vehicle:car,phase:'drive',weapon:'knife',time:0,fireAge:5}
  const infected=createInfected(new Scene(),{height:()=>2},space,(name,hit)=>{
    if(hit.actor===actor)events.push({name,...hit})
  })
  const actor=infected.actors[0]
  const c=Math.cos(yaw),sine=Math.sin(yaw)
  Object.assign(actor,{x:c*lateral+sine*longitudinal,z:c*longitudinal-sine*lateral})
  function tick(n=1){
    for(let i=0;i<n;i++){
      s.time+=1/60
      infected.step(s,1/60)
    }
  }
  return {actor,events,car,tick,space,infected}
}

test('Low-speed vehicle contact cannot trigger the lethal cue',()=>{
  const {actor,events,tick}=encounter(4,.4)
  tick(8)
  assert.ok(actor.alive)
  assert.deepEqual(events.map(e=>e.name),['zombieHurt'])
  assert.equal(events[0].collision.speed,4)
  assert.equal(events[0].collision.lateral,.4)
  assert.equal(events[0].collision.longitudinal,-2)
  // The actor has moved since impact but its sound retains the original side.
  assert.ok(actor.x>1)
  const slow=encounter(2)
  slow.tick()
  assert.equal(slow.events.filter(e=>e.collision).length,0)
})

test('A lethal ram generates a single kill event with the correct bumper and side',()=>{
  for(const speed of [14,-8]){
    const z=speed>0?-1.97:2.1
    const {actor,events,tick}=encounter(speed,-.64,z,Math.PI/2)
    tick(80)
    assert.ok(!actor.alive)
    assert.deepEqual(events.map(e=>e.name),['zombieDeath'])
    const {collision}=events[0]
    assert.ok(Math.abs(collision.lateral+.64)<1e-6)
    assert.equal(collision.reverse,speed<0)
    assert.equal(collision.speed,Math.abs(speed))
    assert.ok(speed>0?actor.x<z:actor.x>z)
  }
})

test('The hit reaction follows the vehicle and stops at obstacles',()=>{
  const {actor,tick,space}=encounter(20,.1)
  space.add({x:0,y:2,z:-3,h:3,halfX:10,halfZ:.1})
  tick(60)
  assert.ok(actor.z<-2.1&&actor.z>-2.61)
  const ordinary=encounter(0)
  ordinary.infected.damage({object:ordinary.actor},140)
  assert.equal(ordinary.events[0].name,'zombieDeath')
  assert.equal(ordinary.events[0].collision,undefined)
})
