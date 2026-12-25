import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera} from 'three'
import {asphalt,createLand,cabins,boundary,eastFence} from '../src/wild/land.js'
import {ruralRoads,trailDistance} from '../src/wild/road-network.js'
import {districts} from '../src/wild/urban-roads.js'
import {snowCover,snowRaster,ridgeSite} from '../src/wild/winter.js'
import {snowSampler} from '../src/wild/snow-shader.js'
import {snowTracks} from '../src/wild/snow-tracks.js'
import {Jeep} from '../src/wild/driving.js'
import {SpatialGrid} from '../src/wild/simulation.js'
import {createLink} from '../src/wild/infected-link.js'
import {createRain} from '../src/wild/rain.js'

const land=createLand()
const ridge=districts.find(d=>d.alpine)
const path=id=>ruralRoads.find(r=>r.id===id).points

test('Snow reaches down the wooded spurs and recedes into the valleys between them',()=>{
  assert.ok(snowCover(285,-74)>.85,'northern spur below the pass')
  assert.ok(snowCover(310,0)<.1,'thaw below the cabin')
  assert.ok(snowCover(350,190)<.15,'sheltered basin above the outpost')
  assert.ok(snowCover(304,252)>.45,'south spur extends west of the basin')
  assert.ok(snowCover(363,291)>.8,'snow continues up the southern slope')
  assert.ok(snowCover(373,-236)>.45&&snowCover(408,-210)<.3,'coastal bluff and hollow')
  for(let z=16;z<=128;z+=2)for(let x=390;x<=502;x+=2){
    assert.ok(snowCover(x,z)>.97,'snowy town at '+[x,z])
  }
})

test('Weather and the shared landscape texture agree through the thaw without seams or sudden changes',()=>{
  const trees={},rocks={}
  snowSampler(trees);snowSampler(rocks)
  const texture=trees.snowField.value
  const {data,width,height,step,west,north}=snowRaster()
  assert.equal(texture,rocks.snowField.value)
  assert.equal(texture.image.data,data)
  assert.equal(texture.image.width,width)
  assert.equal(texture.image.height,height)
  let steepest=0
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const k=j*width+i,x=west+i*step,z=north+j*step
    assert.equal(snowCover(x,z),data[k]/255)
    if(!i||!j||j===height-1||land.height(x,z)<4)assert.equal(data[k],0)
    if(i)steepest=Math.max(steepest,Math.abs(data[k]-data[k-1]))
    if(j)steepest=Math.max(steepest,Math.abs(data[k]-data[k-width]))
    if(data[k]&&data[k]<255&&i+1<width){
      const middle=(data[k]+data[k+1]+data[k+width]+data[k+width+1])/(4*255)
      assert.equal(snowCover(x+step/2,z+step/2),middle)
    }
  }
  assert.ok(steepest/(255*step)<.075,'even the steepest drift has a gradual transition')
})

test('A continuous highway and a winding cabin loop enter the new district at grade',()=>{
  const legacy=z=>374+10*Math.sin(z*.018)+5*Math.cos(z*.044)
  for(const z of [-390,-264,351,374])assert.equal(eastFence(z),legacy(z))
  assert.equal(eastFence(72)-legacy(72),164)
  assert.deepEqual(path('coast').at(-1),[390,72])
  assert.deepEqual(path('pass').at(-1),[446,16])
  assert.deepEqual(path('spur')[0],[446,128])
  for(const [x,z] of [...path('pass'),...path('spur')]){
    assert.ok(boundary(x,z)>15)
    assert.ok(asphalt(x,z)===1||trailDistance(x,z)<.5)
    assert.ok(snowCover(x,z)>.5,'more snow than rain along the pass')
  }
  for(const r of ridge.segments)for(let i=0;i<=32;i++){
    const x=r.x1+(r.x2-r.x1)*i/32,z=r.z1+(r.z2-r.z1)*i/32
    assert.ok(Math.abs(land.height(x,z)-ridge.y)<.025,'grade at '+[x,z])
    assert.ok(!land.allowTree(x,z))
  }
})

test('Ranger cabins stand on snow and have level, tree-free foundations',()=>{
  const houses=cabins.filter(ridgeSite)
  assert.equal(houses.length,8)
  for(const c of houses){
    assert.ok(snowCover(c.x,c.z)>.94)
    assert.ok(boundary(c.x,c.z)>16)
    for(const dx of [-4,0,4])for(const dz of [-3,0,3]){
      assert.equal(land.allowTree(c.x+dx,c.z+dz),false)
      assert.ok(Math.abs(land.height(c.x+dx,c.z+dz)-land.height(c.x,c.z))<.01)
    }
  }
  for(const [x,z] of [[-133,-144],[0,0],[160,-86],[158,207],[274,86]])assert.equal(snowCover(x,z),0)
})

test('A valley rainstorm turns to snow on the pass, with dry cabins and cars',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera()
  const house={x:386,z:-34,halfX:4,halfZ:4,y:45}
  const state={phase:'ground',shelters:{buildings:[house]},weather:{rain:1,wind:1,day:.85,cloud:1}}
  const update=createRain(scene,land,state),[drops,rings,flakes]=scene.children
  camera.position.set(158,21,207)
  update(camera,0,'high');update(camera,.2,'high')
  assert.ok(drops.visible&&rings.visible&&!flakes.visible)
  camera.position.set(348,35,72);update(camera,.4,'high')
  assert.ok(drops.visible&&flakes.visible)
  state.vehicle={x:446,z:72,y:35,yaw:1,speed:0}
  camera.position.set(446,36,72);update(camera,.6,'high')
  assert.ok(!drops.visible&&!rings.visible&&flakes.visible)
  const count=flakes.geometry.instanceCount,u=flakes.material.uniforms
  assert.equal(u.cars.value[0].x,446)
  const mask=u.cover.value.image
  assert.equal(mask.data[(1024+house.z*2)*mask.width+1024+house.x*2],98)
  state.weather.rain=state.weather.cloud=0
  update(camera,.8,'high')
  assert.ok(flakes.geometry.instanceCount>0&&flakes.geometry.instanceCount<count/8)
})

test('Boot prints stay on the ground as the camera moves and snow fills them in',()=>{
  const floor={height:()=>35},field=snowTracks(floor)
  const s={x:411,z:-62,y:36.68,time:81,yaw:0,weather:{rain:1}}
  const data=field.texture.image.data
  const at=(x,z)=>data[(512+Math.round((z-field.center.y)*32))*1024+512+Math.round((x-field.center.x)*32)]
  field.update(s);field.step(s)
  const fresh=at(410.9,-62.08)
  assert.ok(fresh>80)
  s.x+=7;s.z-=8;field.update(s)
  assert.equal(at(410.9,-62.08),fresh)
  s.time+=6;field.update(s)
  assert.ok(at(410.9,-62.08)<fresh)
  field.reset()
  floor.decks={near:()=>[{deck:true,...s,y:35,h:0,halfX:5,halfZ:4}]}
  field.step(s)
  assert.ok(data.every(n=>n===0))
  s.vehicle={x:446,y:35,z:70,yaw:0}
  field.update(s);s.vehicle.z-=2;field.update(s)
  assert.ok(at(445.29,70)>0&&at(446.71,70)>0&&!at(446,70))
})

test('Snow increases stopping distance on a level street',()=>{
  function stop(x,z){
    const car=new Jeep({height:()=>35},new SpatialGrid(),x,z,-Math.PI/2)
    const keys=new Set(['Space'])
    car.speed=12
    for(let i=0;i<1200&&car.speed;i++)car.step(1/240,keys)
    assert.equal(car.speed,0)
    return car.x-x
  }
  const dry=stop(151,207),cold=stop(440,72)
  assert.ok(cold>dry*1.2&&cold<dry*1.6)
})

test('A squad guest receives the eastmost patrol on the correct side of the map',()=>{
  const actor={id:0,x:eastFence(72)-2,z:72,y:37,life:1,alive:true,yaw:0,health:90}
  const host=createLink({actors:[actor]}),copy={}
  const guest=createLink({actors:[copy],activate:()=>{},touch:()=>{}})
  guest.receive(host.report(actor))
  assert.ok(Math.abs(copy.net.x-actor.x)<.01)
  assert.equal(copy.net.z,actor.z)
})
