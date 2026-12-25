import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {impactPool} from '../src/wild/impacts.js'
import {kinds} from '../src/wild/particles.js'

// Read the part of the shared atlas selected by a flat, unoccluded hit.
function markShape(mesh,start){
  const uv=mesh.geometry.attributes.uv,{width,height,data}=mesh.material.map.image
  const left=Math.round(uv.getX(start)*width),right=Math.round(uv.getX(start+1)*width)
  const base=Math.round(uv.getY(start)*height),top=Math.round(uv.getY(start+2)*height)
  const bounds=new T.Box2()
  let pale=0,dark=0
  for(let y=base;y<top;y++)for(let x=left;x<right;x++){
    const i=4*(y*width+x)
    if(data[i+3]<128)continue
    bounds.expandByPoint({x,y})
    if(data[i]>155)pale++
    if(data[i]<95)dark++
  }
  const size=bounds.getSize(new T.Vector2())
  return {ratio:size.x/size.y,pale,dark}
}

test('Axe edges split bark across the grain, gunfire keeps its own mark and falling trees clear only their own hits',()=>{
  const scene=new T.Scene(),pieces=[]
  const pool=impactPool(scene,{emit:kind=>pieces.push(kind)})
  const mesh=scene.getObjectByName('Surface impacts'),geo=mesh.geometry
  const tree={treeId:0},other={treeId:1}
  const hit={tree,x:1,y:2,z:3,normal:{x:0,y:0,z:1},surface:'bark'}
  pool.burst(hit,'knife')
  assert.equal(mesh.visible,false)
  pool.burst(hit,'axe')
  assert.ok(pieces.includes(kinds.splinter))
  const stride=geo.drawRange.count
  pool.burst(hit,'hatchet')
  for(const start of [0,stride]){
    const {ratio,pale,dark}=markShape(mesh,start)
    assert.ok(ratio>2&&pale>50&&dark>50)
  }
  pieces.length=0
  pool.burst({...hit,tree:other},'rifle')
  assert.ok(!pieces.includes(kinds.splinter))
  assert.ok(markShape(mesh,2*stride).ratio<1.5)
  tree.felled=true
  pool.clearTree(tree)
  pool.burst(hit,'axe')
  assert.equal(geo.drawRange.count,3*stride)
  const positions=geo.attributes.position.array
  assert.ok(!positions.subarray(0,6*stride).some(Boolean))
  assert.ok(positions.subarray(6*stride).some(Boolean))
  pool.reset()
  assert.ok(!mesh.visible&&!geo.drawRange.count)
})
