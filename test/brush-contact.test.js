import test from 'node:test'
import assert from 'node:assert/strict'
import {createBrushProbe} from '../src/wild/brush-contact.js'

function path({trees=[],floor=[],yaw=0,speed=9}={}){
  const probe=createBrushProbe(),hits=[]
  const car={x:0,y:5,z:0,yaw,speed,kind:'jeep',impact:0}
  const scene={vehicle:car,space:{near:()=>trees},forest:{groundAt:()=>floor}}
  let clock=0
  function tick(){
    const result=probe(scene,clock,(kind,p,power)=>hits.push({kind,p,power}))
    car.x-=Math.sin(yaw)*speed/36
    car.z-=Math.cos(yaw)*speed/36
    clock+=1/36
    return {...result}
  }
  return {car,hits,scene,tick,advance(n){for(let i=0;i<n;i++)tick()}}
}
const spruce={x:1.7,y:5,z:-5,r:.21,width:.75,h:16,birch:false,type:2}

test('Low limbs sweep the window once per pass, higher crowns and distant trunks stay quiet',()=>{
  const trees=[spruce,{...spruce,type:3,z:-11},{...spruce,x:7,z:-16}]
  const drive=path({trees})
  drive.advance(91)
  assert.equal(drive.hits.length,1)
  assert.equal(drive.hits[0].kind,'branch')
  assert.equal(drive.hits[0].p,spruce)
})

test('Plant contacts use actual wheel positions, in reverse as well as forward',()=>{
  const near={id:'sticks',x:.73,z:5,w:.71,h:.68}
  const miss={...near,x:1.89}
  const bed={id:'grass',x:-.7,z:4,h:1}
  const bush={id:'shrub',x:1.33,z:10,w:1.5,h:1.5}
  const drive=path({floor:[near,miss,bed,bush],speed:-5})
  drive.advance(28)
  const level=drive.tick()
  assert.ok(level.left>0&&level.right===0)
  drive.advance(100)
  assert.deepEqual(drive.hits.map(h=>h.p),[near,bush])
})

test('A physical impact on a trunk gives one delayed wood response, an unrelated impact stays quiet',()=>{
  const run=path({trees:[{...spruce,x:-2.18,z:0}],yaw:Math.PI/2,speed:0})
  run.car.impact=9
  run.advance(63)
  assert.deepEqual(run.hits.map(h=>h.kind),['trunk'])
  const parked=path({trees:[spruce],speed:0})
  parked.car.impact=8
  parked.advance(50)
  assert.equal(parked.hits.length,0)
})

test('Windshield strikes scale with speed and stop on exit',()=>{
  const slow=path({trees:[spruce],speed:1.6}),fast=path({trees:[spruce],speed:16})
  slow.advance(175);fast.advance(45)
  assert.ok(fast.hits[0].power>slow.hits[0].power*2)
  fast.scene.vehicle=null
  fast.advance(5)
  assert.equal(fast.hits.length,1)
})
