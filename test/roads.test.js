import test from 'node:test'
import assert from 'node:assert/strict'
import {asphalt,highways,junctions,resolution,roadRaster,roadSpan,ruralRoads,trailDistance} from '../src/wild/road-network.js'
import {roads} from '../src/wild/urban-roads.js'
import {boundary,createLand} from '../src/wild/land.js'

const route=id=>ruralRoads.find(p=>p.id===id).points

function samples(points,visit){
  for(let i=1;i<points.length;i++){
    const [x,z]=points[i-1],[u,v]=points[i]
    const n=Math.ceil(Math.hypot(u-x,v-z))
    for(let j=0;j<=n;j++)visit(x+(u-x)*j/n,z+(v-z)*j/n)
  }
}

test('Cedar Bend curves onto Main Street without a second track or a capped road',()=>{
  const bend=route('bend')
  assert.deepEqual(bend.at(-1),[103,207])
  samples(bend,(x,z)=>{
    assert.equal(asphalt(x,z),1)
    if(z>126)assert.ok(trailDistance(x,z)>8)
  })
  assert.ok(highways(70,207)>4)
  assert.deepEqual(route('logging')[0],[158,233])
  assert.ok(trailDistance(158,245)<.5)
  assert.equal(asphalt(158,245),0)
})

test('The same road mask covers each route on the map and the full width of connecting lanes',()=>{
  for(const r of ruralRoads)samples(r.points,(x,z)=>{
    if(r.dirt)assert.ok(trailDistance(x,z)<.5)
    else assert.equal(asphalt(x,z),1)
  })
  for(const r of roads)samples([[r.x1,r.z1],[r.x2,r.z2]],(x,z)=>{
    for(const d of [0,-1,1]){
      const side=d*(r.width*.5-.5)
      assert.equal(asphalt(r.horizontal?x:x+side,r.horizontal?z+side:z),1)
    }
  })
})

test('Paint stops before all rural turns and gravel crossings',()=>{
  const pixels=roadRaster(),scale=resolution/(roadSpan*2)
  const at=v=>Math.floor((v+roadSpan)*scale)
  for(const [x,z] of junctions){
    for(let dx=-5;dx<=5;dx++)for(let dz=-5;dz<=5;dz++){
      const b=(at(z+dz)*resolution+at(x+dx))*4
      if(pixels[b]<120)assert.equal(pixels[b+2],0)
    }
  }
})

test('Paved approaches stay level through junctions and clear of trees and crater dips',()=>{
  const land=createLand()
  for(const r of ruralRoads){
    if(r.dirt)continue
    let prev
    samples(r.points,(x,z)=>{
      const h=land.height(x,z)
      if(boundary(x,z)>0&&h>3){
        assert.equal(land.allowTree(x,z),false)
        if(prev)assert.ok(Math.abs(prev.h-h)<=.21*Math.hypot(prev.x-x,prev.z-z)+1e-4,r.id+' grade at '+x+', '+z)
      }
      prev={x,z,h}
    })
  }
})
