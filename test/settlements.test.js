import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {rng} from '../src/wild/land.js'
import {masonry} from '../src/wild/urban-batch.js'
import {architecture} from '../src/wild/urban-architecture.js'
import {contacts} from '../src/wild/urban-interiors.js'
import {wrecks} from '../src/wild/urban-wrecks.js'
import {districts,settlementRoadOffset} from '../src/wild/urban-roads.js'

function site(){
  const solids=new Set()
  return {
    scene:new T.Scene(),area:new T.Group(),mat:new T.MeshStandardMaterial(),
    space:{add:o=>solids.add(o),remove:o=>solids.delete(o)},solids,
    glass:masonry(),dirt:masonry(),shade:contacts(),worn:rng(71),
    doors:[],footprints:[],loot:[],rooms:[],fires:[],pavement:.129,y:5
  }
}

test('Each building exposes both doors and reversible barricades on both faces',()=>{
  const s=site()
  for(const [n,kind] of ['dock','lodge','home','office','brick'].entries()){
    const cfg={site:s,x:26*n,z:0,q:n%4,w:12,d:14,levels:2,kind}
    architecture(masonry(),masonry(),cfg,rng(115+n))
    const building=s.footprints[n]
    assert.equal(building.y,s.y)
    assert.equal(building.doors.length,2)
    for(const door of building.doors){
      assert.ok(s.doors.includes(door))
      const before=s.solids.size
      const boards=()=>door.group.children.filter(m=>m.visible)
      for(const level of [0,1,2,3,2,0,3]){
        door.barricade(level)
        assert.equal(boards().length,level)
        assert.equal(s.solids.size,before)
        for(const m of boards()){
          m.geometry.computeBoundingBox()
          const box=m.geometry.boundingBox
          assert.ok(box.min.x<0&&box.max.x>door.width)
          assert.ok(box.min.z<-.17&&box.max.z>.17)
        }
      }
      door.reset()
      assert.equal(boards().length,0)
      assert.ok(door.toggle())
      door.update(1)
      assert.ok(door.open)
      assert.equal(before,s.solids.size)
    }
  }
})

test('Wrecks stay off the main lane and clear of working cars and jeeps',()=>{
  const parked=[[-155,-148.1],[-128,-125],[141,-83],[157,-101],[144,205],[160,220],[-130,-71],[155,-39]]
  for(const [i,grid] of districts.entries()){
    const s=site()
    s.y=grid.y
    wrecks(s,i,grid)
    assert.ok(s.fires.length>=2)
    for(const o of s.solids){
      assert.ok(settlementRoadOffset(o.x,o.z)>0)
      assert.ok(Math.abs(o.x-grid.xs[2])-o.halfX>1)
      assert.ok(Math.abs(o.z-grid.zs[2])-o.halfZ>1)
      for(const [x,z] of parked)assert.ok(Math.hypot(o.x-x,o.z-z)>6)
    }
    for(const f of s.fires)assert.ok([...s.solids].some(o=>
      Math.abs(f.x-o.x)<o.halfX&&Math.abs(f.z-o.z)<o.halfZ&&f.y>grid.y&&f.y<grid.y+o.h))
  }
})
