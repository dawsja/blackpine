import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {createInfected} from '../src/wild/infected.js'
import {SpatialGrid,Expedition} from '../src/wild/simulation.js'
import {hingedDoor} from '../src/wild/urban-doors.js'
import {kinds} from '../src/wild/particles.js'

function fixture(particles){
  const land={height:()=>2},space=new SpatialGrid(),scene=new T.Scene(),events=[]
  const s=new Expedition(land,space,(type,p)=>events.push({type,p,time:s.survived}))
  Object.assign(s,{phase:'ground',x:0,z:0,y:3.68,yaw:0,doors:[]})
  const infected=s.infected=createInfected(scene,land,space,s.emit,particles)
  const {actors}=infected
  function run(seconds){
    for(let i=0;i<Math.round(seconds*60);i++){
      s.time+=1/60;s.survived+=1/60;s.fireAge+=1/60
      infected.step(s,1/60)
      for(const d of s.doors)d.update(s.time)
    }
  }
  function put(x,z){
    const a=actors[0]
    return Object.assign(a,{x,z,yaw:0,scale:1,homeX:x,homeZ:z,targetX:x,targetZ:z})
  }
  function cabin(boards){
    const door=hingedDoor(scene,space,new T.MeshStandardMaterial(),{x:0,y:2.08,z:3,width:1.34})
    Object.assign(door,{integrity:60+boards*70,boards})
    door.barricade(boards)
    s.doors=[door]
    s.base={x:0,y:2,z:0,halfX:3,halfZ:3,door,doors:[door]}
    s.shelters={buildings:[s.base]}
    // A canopy projects beyond the threshold. The porch remains outside.
    space.add({x:0,y:2,z:0,h:4,halfX:3.48,halfZ:4.76,roofOnly:true})
    for(const i of [-1,1]){
      space.add({x:i*1.835,y:2,z:3,h:4,halfX:1.165,halfZ:.1})
      space.add({x:i*2.94,y:2,z:0,h:4,halfX:.1,halfZ:3})
    }
    space.add({x:0,y:2,z:-3,h:4,halfX:3,halfZ:.1})
    return door
  }
  return {s,space,infected,run,put,cabin,actors,events}
}

test('A real shot emits at its triangle and leaves a mark in the animated mesh',()=>{
  const particles=[]
  const {s,infected,put}=fixture({emit:(...v)=>particles.push(v)})
  const a=put(0,-4),camera=new T.PerspectiveCamera()
  camera.position.set(s.x,s.y,s.z)
  s.time=78;s.weapon='ak'
  infected.update(s,camera,'high')
  const axis=new T.Vector3(0,1.36,.05).applyMatrix4(a.joints[1]).applyMatrix4(a.world).sub(camera.position).normalize()
  const contact=infected.trace(camera.position,axis)
  assert.ok(contact.rest&&contact.direction.dot(axis)>.99)
  s.sightline=()=>({origin:camera.position,axis})
  s.ballistics=()=>({distance:1,surface:'concrete'})
  s.attack()
  assert.equal(particles.length,0,'solid cover blocks the shot')
  s.ballistics=()=>null
  s.attack()
  assert.equal(a.health,54)
  assert.ok(particles.some(([k])=>k===kinds.mist))
  const drops=particles.filter(([k])=>k===kinds.blood)
  assert.ok(drops.length>20)
  for(const [,x,y,z] of drops)assert.ok(Math.hypot(x-contact.x,y-contact.y,z-contact.z)<.03)
  assert.ok(new T.Vector3().fromArray(a.wounds).distanceTo(contact.rest)<.0001)
  const before=a.wounds.slice()
  a.yaw+=.72;s.time+=.3
  infected.update(s,camera,'high')
  assert.deepEqual(a.wounds,before)
  infected.reset()
  assert.equal(a.wounds,null)
})

test('Shots follow the actual deformed head and body. Visible corpses remain until they fade, then return off-screen',()=>{
  const {s,infected,events,run,put}=fixture()
  const a=put(0,-4)
  const camera=new T.PerspectiveCamera()
  camera.position.set(s.x,s.y,s.z)
  infected.update(s,camera,'ultra')
  const aim=(joint,y)=>new T.Vector3(0,y,.05).applyMatrix4(a.joints[joint])
    .applyMatrix4(a.world).sub(camera.position).normalize()
  const head=infected.trace(camera.position,aim(2,1.66))
  const body=infected.trace(camera.position,aim(1,1.36))
  assert.equal(head.head,true)
  assert.equal(body.head,false)
  assert.equal(body.surface,'flesh')
  assert.equal(infected.trace(camera.position,aim(2,1.66),1.5),null)
  assert.equal(infected.damage(body,33),false)
  assert.equal(infected.damage(head,120),true)
  assert.equal(infected.damage(head,18),false)
  assert.equal(events.filter(e=>e.type==='zombieDeath').length,1)
  run(49)
  assert.ok(!a.alive&&a.deadFor>48)
  run(7)
  assert.ok(a.alive&&a.health===100)
  assert.ok(Math.hypot(a.x,a.z)>165||a.z>0)
})

test('Hordes approach from behind, grow in size and frequency, and reset with the expedition',()=>{
  const {s,infected,actors,events,run,put}=fixture()
  const watching=put(0,-30)
  const camera=new T.PerspectiveCamera()
  camera.position.set(0,s.y,0)
  infected.update(s,camera,'ultra')
  s.survived=59.9
  run(.4)
  const pack=actors.filter(a=>a.wave===1)
  assert.equal(pack.length,4)
  assert.ok(pack.every(a=>a.z>17&&a.pursuit))
  assert.equal(watching.wave,0)
  assert.ok(watching.z< -29)
  assert.ok(infected.horde.active)
  const firstInterval=infected.horde.nextAt-s.survived
  run(27)
  assert.ok(events.some(e=>e.type==='zombieAttack'&&pack.includes(e.p.actor)))
  for(let i=0;i<2;i++){s.survived=infected.horde.nextAt;run(.4)}
  assert.equal(infected.horde.wave,3)
  assert.ok(events.filter(e=>e.type==='horde').at(-1).p.count>pack.length)
  assert.ok(infected.horde.nextAt-s.survived<firstInterval)
  infected.reset()
  assert.equal(infected.horde.wave,0)
  assert.equal(infected.horde.nextAt,60)
  assert.ok(actors.every(a=>a.alive&&!a.pursuit&&a.x===a.startX&&a.z===a.startZ))
})

test('A pursuer must break an actual hinged door before entering and cannot damage through walls',()=>{
  for(const level of [0,3]){
    const {s,cabin,put,events,run,actors}=fixture()
    const door=cabin(level)
    const a=put(0,-5)
    a.huntUntil=100
    // Isolate a single pursuer from the roaming population.
    for(const other of actors.slice(1))other.drawn=true
    run(level?36:9)
    assert.ok(!door.open&&!events.some(e=>e.type==='zombieAttack'))
    run(22)
    assert.ok(door.broken&&door.open&&door.integrity===0&&door.boards===0)
    const attack=events.find(e=>e.type==='zombieAttack')
    assert.ok(attack&&attack.p.actor===a)
    assert.ok(attack.time>events.find(e=>e.type==='break').time)
    assert.equal(s.base.door,door)
  }
})

test('A pursuer locked inside can breach the door from the interior and come around the building',()=>{
  const {s,cabin,run,put,events}=fixture()
  const door=cabin(0)
  s.z=-6
  const a=put(0,0)
  a.huntUntil=100
  run(9)
  assert.ok(!door.open&&!events.some(e=>e.type==='zombieAttack'))
  run(17)
  assert.ok(door.broken&&a.z< -4)
  assert.ok(events.some(e=>e.type==='zombieAttack'&&e.p.actor===a))
})

test('A horde pursues the player and assaults a remote safe house simultaneously',()=>{
  const {s,cabin,run,actors,events}=fixture()
  const door=cabin(0)
  s.x=260;s.survived=59.9
  run(.4)
  const raider=actors.find(a=>a.wave&&a.siege)
  assert.ok(raider&&Math.hypot(raider.x,raider.z)<60)
  run(41)
  assert.ok(door.broken&&Math.hypot(raider.x,raider.z)<3)
  assert.ok(events.some(e=>e.type==='zombieAttack'&&!e.p.actor.siege))
})

test('The driver can be attacked at a standstill, while ramming deals lethal damage at speed',()=>{
  const {s,put,run,events}=fixture()
  const a=put(-1.16,.5)
  s.phase='drive'
  s.vehicle={x:0,y:2,z:0,yaw:0,speed:0}
  run(2)
  assert.ok(events.some(e=>e.type==='zombieAttack'))
  Object.assign(a,{x:0,z:-1})
  s.vehicle.speed=13
  run(.1)
  assert.ok(!a.alive)
  assert.equal(events.filter(e=>e.type==='zombieDeath').length,1)
})

test('Gunfire alerts distant infected who detour around tree trunks',()=>{
  const {s,space,put,run,events}=fixture()
  const a=put(0,-44)
  space.add({x:0,y:2,z:-41,r:.64,h:3})
  s.weapon='ak'
  run(.3)
  assert.ok(!a.pursuit)
  s.fireAge=0
  run(5)
  assert.ok(a.pursuit&&a.z> -40)
  run(24)
  assert.ok(events.some(e=>e.type==='zombieAttack'&&e.p.actor===a))
})
