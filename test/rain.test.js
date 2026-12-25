import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera} from 'three'
import {createRain} from '../src/wild/rain.js'
import {side} from '../src/wild/land.js'

test('Rain scales with intensity and masks the occupied cabin, nearby buildings and high-altitude splashes',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera()
  camera.position.set(0,1.68,0)
  const land={height:()=>0,values:new Float32Array(side*side)}
  const shed={x:12,z:13,y:3,halfX:5,halfZ:3}
  const state={phase:'ground',shelters:{buildings:[shed]},
    weather:{day:1,cloud:.92,wind:.5,rain:0},
    space:{near:()=>[{...shed,roofOnly:true,roofAt:x=>9-Math.abs(12-x)*.5}]}}
  const update=createRain(scene,land,state)
  const [drops,rings]=scene.children
  update(camera,0,'high')
  assert.equal(drops.geometry.instanceCount,0)
  update(camera,.01,'high')
  assert.ok(!drops.visible&&!rings.visible)
  state.weather.rain=.45
  update(camera,.02,'high')
  assert.ok(drops.visible&&rings.visible)
  const count=drops.geometry.instanceCount
  assert.ok(count>0)
  state.weather.rain=1
  update(camera,.03,'high')
  assert.ok(drops.geometry.instanceCount>count*2)
  const u=drops.material.uniforms
  const mask=u.cover.value.image
  const heightAt=(x,z)=>mask.data[mask.width*(1024+2*z)+1024+2*x]*.5
  assert.ok(heightAt(12,13)>heightAt(16,13))
  assert.equal(heightAt(22,13),0)
  const vehicle={x:11,z:0,y:3,speed:14,yaw:Math.PI/2}
  state.vehicle=vehicle
  state.fleet={cars:[{...vehicle,x:6},{...vehicle,x:7},{...vehicle,x:9},vehicle]}
  update(camera,.04,'high')
  assert.equal(u.cars.value[0].x,11)
  assert.equal(u.travel.value.x,-14)
  state.vehicle=null;state.phase='cabin'
  camera.position.y=205
  update(camera,.05,'high')
  assert.ok(drops.visible&&!rings.visible&&u.cabin.value)
})
