import assert from 'node:assert/strict'
import test from 'node:test'
import {Jeep} from '../src/wild/driving.js'
import {southFence} from '../src/wild/land.js'
import {SpatialGrid} from '../src/wild/simulation.js'

const flat={height:()=>5}
function drive(car,seconds,...controls){
  const keys=new Set(controls)
  for(let i=0;i<Math.round(240*seconds);i++)car.step(1/240,keys)
  return car
}

test('Jeep launches, shifts, brakes to rest before reversing, and parks',()=>{
  const car=new Jeep(flat,new SpatialGrid(),0,0)
  drive(car,1,'KeyW')
  assert.equal(car.gear,1)
  assert.ok(car.speed>2&&car.speed<5&&car.pitch>0)
  drive(car,1.7,'KeyW')
  assert.equal(car.gear,2)
  drive(car,3,'KeyW')
  assert.equal(car.gear,3)
  drive(car,6,'KeyW')
  assert.equal(car.gear,4)
  assert.ok(car.rpm>2000&&car.rpm<=4200)
  assert.ok(car.speed>15&&car.speed<25)
  assert.ok(Math.abs(car.z+car.distance)<1e-7)
  drive(car,.4,'KeyS')
  assert.ok(car.speed>0&&car.gear>0&&car.pitch<0)
  drive(car,4,'KeyS')
  assert.ok(car.speed<0&&car.speed>=-6.2&&car.gear===-1)
  const before=car.distance
  drive(car,2,'KeyW','Space')
  assert.ok(car.distance<before)
  assert.equal(car.speed,0)
  assert.ok(Math.abs(car.rpm-800)<1)
})

test('Turning matches the -Z forward axis, with reverse steering and bounded steering wheel travel',()=>{
  for(const [key,d] of [['KeyA',1],['KeyD',-1]]){
    const car=new Jeep(flat,new SpatialGrid(),0,0)
    drive(car,1.4,'KeyW',key)
    assert.ok(d*car.yaw>.32&&d*car.x<0&&d*car.roll<0)
    assert.ok(d*car.wheelTurn>0&&d*car.wheelTurn<=1.25)
    drive(car,1,'Space')
    assert.equal(car.steer,0)
    const yaw=car.yaw
    drive(car,1.5,'KeyS',key)
    assert.ok(d*(car.yaw-yaw)<-.3)
  }
})

test('Axle contacts align to a slope and damp back to rest after a bump',()=>{
  const land={height:(x,z)=>8-.15*z+.1*x+.095*Math.exp(-((z+5)**2))}
  const car=new Jeep(land,new SpatialGrid(),0,0)
  assert.ok(Math.abs(car.pitch-Math.atan(.15))<.001)
  assert.ok(Math.abs(car.roll-Math.atan(.1*Math.cos(car.pitch)))<.001)
  drive(car,2,'KeyW')
  assert.ok(car.suspension.some(h=>Math.abs(h)>.003))
  assert.ok(car.suspension.every(h=>Math.abs(h)<=.16))
  drive(car,2,'Space')
  assert.ok(Math.abs(car.y-car.floor)<.001)
  assert.ok(Math.abs(car.pitch-car.grade)<.001&&Math.abs(car.roll-car.bank)<.001)
})

test('A thin trunk across a grid seam stops the bumper, while its own occupancy is ignored',()=>{
  const space=new SpatialGrid(),car=new Jeep(flat,space,7.5,0)
  space.add({x:7.5,z:0,r:2.1,y:5,h:2,vehicle:car})
  space.add({x:8.29,z:-32.2,r:.066,y:5,h:4})
  drive(car,6,'KeyW')
  assert.ok(car.z>=-30.34&&car.z<-30.17)
  assert.equal(car.speed,0)
  drive(car,1.5,'KeyS')
  assert.ok(car.z>-28)
})

test('Oriented hull cannot tunnel through urban walls, even at a diagonal',()=>{
  const space=new SpatialGrid()
  space.add({x:0,z:-50,r:48,halfX:48,halfZ:.08,y:5,h:6})
  const car=new Jeep(flat,space,0,0,.45)
  drive(car,10,'KeyW')
  const edge=car.z-.88*Math.sin(car.yaw)-1.817*Math.cos(car.yaw)
  assert.ok(edge>=-49.92&&edge<-49.8)
  assert.equal(car.speed,0)
  drive(car,1.5,'KeyS')
  assert.ok(car.z>-46)
})

test('Both bumpers stay inside the play area and can back away from deep water',()=>{
  const shore={height:(x,z)=>1+.1*z}
  const car=new Jeep(shore,new SpatialGrid(),0,0)
  drive(car,5,'KeyW')
  assert.ok(car.z>=-9.89&&car.z<-9.8)
  assert.equal(car.speed,0)
  drive(car,1.5,'KeyS')
  assert.ok(car.z>-8)
  const limit=southFence(0),edge=new Jeep(flat,new SpatialGrid(),0,limit-8)
  drive(edge,5,'KeyS')
  assert.ok(edge.z+2.003<=limit&&edge.z>limit-2.55)
  assert.equal(edge.speed,0)
})

test('Civilian wagon leads the pickup on pavement but loses traction off-road',()=>{
  const speed=(kind,x,z)=>{
    const car=new Jeep(flat,new SpatialGrid(),x,z)
    car.kind=kind
    return drive(car,1.55,'KeyW').speed
  }
  assert.ok(speed('wagon',155,-85)>speed('pickup',155,-85))
  assert.ok(speed('wagon',282,-140)<speed('pickup',282,-140))
})
