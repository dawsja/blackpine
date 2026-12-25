import test from 'node:test'
import assert from 'node:assert/strict'
import {infectedGeometry,pivots,variants} from '../src/wild/infected-model.js'
import {atlas,place,tiles} from '../src/wild/infected-atlas.js'
import {headPoint,angleAt,uAt,vAt,jawWeight} from '../src/wild/infected-head.js'

test('Every civilian is finite, stands on the ground and stays within its budget',()=>{
  for(let v=0;v<variants;v++)for(const [fine,most] of [[true,19000],[false,2600]]){
    const g=infectedGeometry(v,fine),{position,normal,joints,cell}=g.attributes
    assert.ok(g.index.count/3<most,`variant ${v} has ${g.index.count/3} triangles`)
    for(const {array} of [position,normal,joints,cell])assert.ok(array.every(Number.isFinite))
    assert.ok(Math.max(...g.index.array)<position.count)
    g.computeBoundingBox()
    const {min,max}=g.boundingBox
    assert.ok(min.y>-.02&&min.y<.02&&max.y>1.77&&max.y<1.84,`${min.y} ${max.y}`)
    assert.ok(max.x-min.x<.75&&max.z-min.z<.6)
    for(let i=0;i<joints.count;i++){
      assert.ok(joints.getX(i)<pivots.length&&joints.getY(i)<pivots.length)
      assert.ok(joints.getZ(i)>=0&&joints.getZ(i)<=1)
      const l=Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))
      assert.ok(Math.abs(l-1)<.01)
    }
  }
})
test('Heads can be hit: skull, jaw and hair follow the head and jaw joints',()=>{
  const {position,joints}=infectedGeometry(3,true).attributes
  for(let i=0;i<position.count;i++)if(position.getY(i)>1.65)assert.equal(joints.getX(i),2)
  // The lips part cleanly, the cheeks stretch.
  assert.ok(jawWeight(0,1.569,.11)>.95&&jawWeight(0,1.578,.11)<.05)
  const cheek=jawWeight(.055,1.59,.08)
  assert.ok(cheek>.2&&cheek<.8)
})
test('Face coordinates run both ways and tiles stay inside the atlas',()=>{
  for(const a of [-2.8,-1,0,.4,2.2])assert.ok(Math.abs(angleAt(uAt(a))-a)<1e-3)
  const p=headPoint(.4,vAt(.4,1.656))
  assert.ok(Math.abs(p[1]-1.656)<1e-3)
  for(const name in tiles)for(const [u,v] of [[0,0],[1,1],[2,-1]]){
    const [x,y]=place(name,u,v),[ox,oy,w,h]=tiles[name]
    assert.ok(x*2048>ox&&x*2048<ox+w&&y*1024>oy&&y*1024<oy+h)
  }
  assert.equal(atlas(),atlas())
})
