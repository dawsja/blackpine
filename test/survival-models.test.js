import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {survivalGoods} from '../src/wild/survival-catalog.js'
import {SURVIVAL_ITEM_IDS,survivalItemModel,survivalPose,survivalStacks} from '../src/wild/models/survival-items.js'
import {STATION_KINDS,stationPattern,createLogTrailerModel,setTrailerLogs,createSkiffModel} from '../src/wild/models/homestead-stations.js'

const mat=new T.MeshStandardMaterial({vertexColors:true})
function geometry(g,name){
  assert.ok(g.isBufferGeometry&&g.index?.count>0,name)
  assert.equal(g.index.count%3,0,name)
  const {position}=g.attributes
  for(const [key,size] of Object.entries({position:3,normal:3,color:3,uv:2})){
    const a=g.attributes[key]
    assert.equal(a.itemSize,size,name+' '+key)
    assert.equal(a.count,position.count,name+' '+key)
    assert.ok(a.array.every(Number.isFinite),name+' '+key)
    if(key!=='position')assert.ok(a.normalized,name+' '+key)
  }
  assert.ok(g.index.array.every(i=>i>=0&&i<position.count),name)
  assert.ok(g.boundingSphere.radius>0&&Number.isFinite(g.boundingSphere.radius),name)
}
function bounds(root){
  const box=new T.Box3().setFromObject(root)
  const size=box.getSize(new T.Vector3())
  assert.ok([...box.min,...box.max].every(Number.isFinite),root.name)
  assert.ok(size.toArray().every(d=>d>0),root.name)
  return {box,size}
}

test('Survival pickups cover the catalog and note, with grounded geometry and usable pouch poses',()=>{
  assert.equal(SURVIVAL_ITEM_IDS.length,60)
  assert.deepEqual(new Set(SURVIVAL_ITEM_IDS),new Set([...Object.keys(survivalGoods),'note']))
  for(const id of SURVIVAL_ITEM_IDS){
    const group=survivalItemModel(id,mat)
    assert.ok(group instanceof T.Group,id)
    assert.ok(group.children.length>0&&group.children.length<=2,id)
    assert.ok(group.children.some(m=>m.material===mat),id)
    for(const mesh of group.children)geometry(mesh.geometry,id)
    const {box,size}=bounds(group),length=Math.max(...size)
    assert.ok(Math.abs(box.min.y)<1e-6,id+' floats or clips the table')
    assert.ok(length>=.04&&length<=1.8,id+' longest axis '+length)
    const pose=survivalPose[id]
    assert.ok([3,4].includes(pose.length)&&pose.slice(0,3).every(Number.isFinite),id)
    if(pose[3])assert.ok(['XYZ','XZY','YXZ','YZX','ZXY','ZYX'].includes(pose[3]),id)
    const pocket=group.clone()
    pocket.rotation.set(...pose)
    const projected=new T.Box3().setFromObject(pocket,true).getSize(new T.Vector3())
    assert.ok(Math.max(projected.x,projected.y)>.55*length,id+' points out of the pocket')
  }
})

test('Backpack stack layouts provide one through three distinct normalized placements',()=>{
  for(const [id,good] of Object.entries(survivalGoods))if(good.stack>1)assert.ok(survivalStacks[id],id)
  for(const [id,layouts] of Object.entries(survivalStacks)){
    assert.ok(SURVIVAL_ITEM_IDS.includes(id),id)
    assert.deepEqual(layouts[0],[[0,0,0]])
    assert.equal(layouts.length,3,id)
    layouts.forEach((spots,index)=>{
      assert.equal(spots.length,index+1,id)
      assert.equal(new Set(spots.map(String)).size,spots.length,id)
      for(const xyz of spots)assert.ok(xyz.length===3&&xyz.every(Number.isFinite),id)
    })
  }
})

test('Station patterns use packed indexed atlas buffers and fit a 3 m cell at all three tiers',()=>{
  assert.deepEqual(STATION_KINDS,['dryingRack','smoker','workbench','cistern','garden','generator',
    'floodlight','alarm','campfire','leanto','bunk'])
  for(const kind of STATION_KINDS)for(const tier of [1,2,3]){
    const name=kind+' tier '+tier,{main,moves}=stationPattern(kind,tier,tier%4)
    geometry(main,name)
    main.computeBoundingBox()
    const {min,max}=main.boundingBox
    assert.ok(Math.abs(min.y)<1e-6&&max.y>.1,name)
    assert.ok(min.x>=-1.5&&max.x<=1.5&&min.z>=-1.5&&max.z<=1.5,name)
    assert.ok(Array.isArray(moves),name)
    for(const move of moves){
      geometry(move.geometry,name+' moving part')
      assert.ok([move.x,move.y,move.z].every(Number.isFinite),name)
      assert.ok(move.axis==='level'||(['y','z'].includes(move.axis)&&Number.isFinite(move.angle)),name)
    }
  }
  assert.equal(stationPattern('smoker').moves[0].axis,'y')
  assert.equal(stationPattern('cistern').moves[0].axis,'level')
})

test('The trailer has a forward hitch and carries zero to twenty logs without rebuilding geometry',()=>{
  const trailer=createLogTrailerModel(mat)
  assert.ok(trailer.isGroup)
  const {box,size}=bounds(trailer)
  assert.ok(Math.abs(size.z-3.4)<.15&&Math.abs(size.x-1.8)<.15)
  assert.ok(Math.abs(box.min.y)<.001)
  const hitch=trailer.userData.hitch
  assert.ok(hitch.z<box.min.z+.16&&hitch.y>.3&&hitch.y<.7)
  for(const part of trailer.children){
    geometry(part.geometry,part.name)
    assert.equal(part.material,mat)
  }
  const logs=trailer.children.find(m=>m.isInstancedMesh),g=logs.geometry
  assert.equal(logs.count,0)
  const matrix=new T.Matrix4(),point=new T.Vector3(),p=g.attributes.position
  for(let i=1;i<=20;i++){
    trailer.setLoad(i)
    assert.equal(logs.geometry,g)
    assert.equal(logs.count,i)
    assert.ok(logs.visible&&logs.boundingSphere.radius>0)
    // A rotated bounding box overestimates a round log's width. Check
    // the actual bark against the stanchions and supports.
    logs.getMatrixAt(i-1,matrix)
    for(let j=0;j<p.count;j++){
      point.fromBufferAttribute(p,j).applyMatrix4(matrix)
      assert.ok(Math.abs(point.x)<.61&&point.y>.62&&point.y<1.65)
      assert.ok(point.z>-.54&&point.z<1.6)
    }
    bounds(trailer)
  }
  assert.equal(setTrailerLogs(trailer,42),20)
  assert.equal(setTrailerLogs(trailer,-1),0)
  assert.equal(logs.visible,false)
  bounds(trailer)
})

test('The outboard skiff is a single indexed hull with draft below the waterline',()=>{
  const skiff=createSkiffModel(mat)
  assert.equal(skiff.children.length,1)
  geometry(skiff.children[0].geometry,skiff.name)
  const {box,size}=bounds(skiff)
  assert.ok(box.min.y<0&&box.max.y>.5&&size.z>4&&size.x>1.5)
})
