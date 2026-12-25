import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createLand,branch,asphalt} from '../src/wild/land.js'
import {ruralRoads} from '../src/wild/road-network.js'
import {districts,settlementRoadOffset} from '../src/wild/urban-roads.js'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'
import {createSupplies} from '../src/wild/supplies.js'
import {waterfront} from '../src/wild/models/waterfront.js'

const scene=new T.Scene(),land=createLand(),space=new SpatialGrid(),loot=[]
const harbor=waterfront(scene,land,space,new T.MeshStandardMaterial(),loot)

test('Both coast approaches reach the same dry parking court and leave the sand unpaved',()=>{
  const coast=ruralRoads.find(r=>r.id==='coast'),bluff=ruralRoads.find(r=>r.id==='bluff')
  assert.deepEqual(coast.points[0],[-212,branch(-212)])
  assert.deepEqual(bluff.points.at(-1),[-205,branch(-205)])
  for(const [x,z] of [coast.points[0],bluff.points.at(-1)]){
    assert.ok(land.height(x,z)>4.1)
    assert.equal(land.allowTree(x,z),false)
    assert.ok(harbor.map.some(p=>Math.abs(x-p.x)<=p.w/2&&Math.abs(z-p.z)<=p.d/2))
  }
  for(let x=-222;x>=-320;x--)assert.equal(asphalt(x,branch(x)),0)
  assert.ok(loot.length>=10)
})

test('Diagonal streets have paved shoulders and the same driving offsets as town streets',()=>{
  for(const town of districts){
    const turns=town.segments.filter(r=>r.diagonal)
    assert.ok(turns.length>=2&&town.omit.length>=2)
    for(const {x1,x2,z1,z2,width} of turns){
      const dx=x2-x1,dz=z2-z1,d=Math.hypot(dx,dz)
      for(let i=1;i<d;i++)for(const s of [-1,1]){
        const r=s*(width/2-.46),x=x1+(dx*i-dz*r)/d,z=z1+(dz*i+dx*r)/d
        assert.equal(asphalt(x,z),1)
        assert.ok(settlementRoadOffset(x,z)>0)
      }
    }
  }
})

// Exercise the actual fixed-step controller, including the eye-height gate
// on roof contacts and the order of sliding, gravity and swimming transitions.
function walk([x,z,h],[a,b,target]){
  const s=new Expedition(land,space)
  Object.assign(s,{phase:'ground',grounded:true,x,z,y:h+1.68,yaw:Math.atan2(x-a,z-b)})
  s.keys.add('KeyW')
  let ticks=0
  while(Math.hypot(s.x-a,s.z-b)>.045&&ticks++<4000){
    s.step(1/120)
    assert.ok(s.grounded&&!s.swimming,'lost deck at '+s.x+', '+s.z)
  }
  assert.ok(ticks<4000,'blocked at '+s.x+', '+s.z)
  assert.ok(Math.abs(s.y-1.68-target)<.18,'floor at '+a+', '+b+' was '+(s.y-1.68))
}
test('Walk from parking to both overlooks, down the gangway, along floats and back up from the beach',()=>{
  const paths=[
    [[-208,142,4.583],[-320,142,4.64]],
    [[-225,95,4.64],[-225,189,4.64]],
    [[-317,122,5.98],[-317,162,5.98]],
    [[-286,142,4.64],[-286,166,.72]],
    [[-271,166,.72],[-317,166,.72]],
    [[-301,166,.72],[-301,184,.72]]
  ]
  for(const z of [128,178])paths.push([[-226,z,4.64],[-241,z,land.height(-241,z)]])
  for(const [a,b] of paths){walk(a,b);walk(b,a)}
})

test('Rails stop pedestrians while deck floors leave swimmers below the pier',()=>{
  const p={x:-265,z:145.27}
  space.slide(p,4.68)
  assert.ok(p.z<145.2)
  const h=land.height(-265,142)
  assert.ok(h< -1.16)
  assert.equal(space.roof(-265,142,.47,h),h)
  assert.equal(space.roof(-265,142,6.32,h),4.64)
  const ray=new T.Raycaster(new T.Vector3(-278,.47,142),new T.Vector3(0,1,0))
  const hit=ray.intersectObject(scene.children.find(o=>o.name.startsWith('Pier 7')),false)[0]
  assert.ok(hit&&hit.point.y>4&&hit.point.y<4.64)
})

test('Frozen world transforms still animate the wheel, level gondolas and all moorings in twelve batches',()=>{
  scene.updateMatrixWorld(true)
  for(const o of scene.children){o.matrixAutoUpdate=false;o.updateMatrixWorld=()=>{}}
  harbor.update(0)
  const matrices=scene.children.map(o=>o.matrixWorld.clone())
  const cars=scene.children.find(o=>o.isInstancedMesh)
  const before=new T.Matrix4(),after=new T.Matrix4()
  cars.getMatrixAt(0,before)
  harbor.update(6)
  cars.getMatrixAt(0,after)
  assert.equal(cars.count,16)
  assert.notDeepEqual(after.elements,before.elements)
  assert.deepEqual(after.elements.slice(0,12),before.elements.slice(0,12))
  assert.equal(scene.children.filter((o,i)=>!matrices[i].equals(o.matrixWorld)).length,6)
  assert.ok(scene.children.length<=12)
  for(const mesh of scene.children)assert.ok(Number.isFinite(mesh.geometry.boundingSphere.radius))
})

test('Every exposed hull has solid outward-facing sides, keel and stern',()=>{
  const ray=new T.Raycaster()
  const boats=scene.children.filter(o=>o.name.startsWith('Moored '))
  assert.equal(boats.length,5)
  for(const boat of boats){
    const [length,beam,h]=boat.name.endsWith('trawler')?[13.6,4.64,1.26]:
      boat.name.endsWith('sloop')?[9.8,3.18,.89]:[4.84,1.77,.54]
    const check=(x,y,z,dx,dy,dz,limit)=>{
      ray.set(new T.Vector3(x,y,z).applyMatrix4(boat.matrixWorld),new T.Vector3(dx,dy,dz).transformDirection(boat.matrixWorld))
      const hit=ray.intersectObject(boat,false)[0]
      assert.ok(hit&&hit.distance<limit,boat.name+' gap at '+[x,y,z])
    }
    for(const s of [-1,1])for(const u of [.23,.48,.81]){
      check(beam*.183*s,u*h,-length*.5-1,0,0,1,1.03)
      for(let j=-9;j<=9;j++)check(beam*s,u*h,j*.05*length,-s,0,0,beam)
    }
    check(0,-2,0,0,1,0,2)
  }
})

test('Counter, picnic table and marina supplies are focusable and collected with E',()=>{
  const s=new Expedition(land,space)
  const sites={mat:new T.MeshStandardMaterial(),doors:[],loot}
  s.supplies=createSupplies(new T.Scene(),land,space,sites,{loot:[]})
  Object.assign(s,{phase:'ground',grounded:true})
  for(const p of s.supplies.items.slice(0,loot.length)){
    const bait=p.x< -270
    const x=p.x-(bait?0:1.65),z=p.z+(bait?1.49:0)
    const y=space.roof(x,z,9,land.height(x,z))+1.68
    Object.assign(s,{x,y,z,yaw:Math.atan2(x-p.x,z-p.z),pitch:Math.atan2(p.y-y,Math.hypot(x-p.x,z-p.z))})
    space.slide(s,y-1.62)
    assert.equal(s.supplies.focus(s),p)
    const original=p.item
    s.press('KeyE')
    assert.notEqual(p.item,original)
  }
})
