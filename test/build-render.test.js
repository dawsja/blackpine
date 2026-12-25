import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {piece,kinds} from '../src/wild/build-grid.js'
import {pattern} from '../src/wild/build-craft.js'
import {createBuildMesh} from '../src/wild/build-mesh.js'
import {install,removePhysics,roofAt} from '../src/wild/build-physics.js'
import {createBallistics} from '../src/wild/ballistics.js'
import {SpatialGrid} from '../src/wild/simulation.js'
import {createRain} from '../src/wild/rain.js'
import {createFires} from '../src/wild/fires.js'

const land={height:(x,z)=>.02*x+.13*z}
function fixture(weather=false,fires=null){
  const scene=new T.Scene(),mat=new T.MeshStandardMaterial({vertexColors:true})
  const space=new SpatialGrid(),build={pieces:new Map()},renderer={shadowMap:{needsUpdate:false}}
  const ballistics=createBallistics(scene,land,space)
  const s={ballistics,space,land,build,settlements:{mat},shelters:{buildings:[]}}
  const rain=weather?createRain(scene,land,s):null
  const view=createBuildMesh(scene,land,mat,rain,fires,renderer)
  function add(p,built=true){
    p.built=built
    if(built){p.hp=p.maxHp;install(s,p,scene)}
    build.pieces.set(p.id,p);view.dirty(p)
    return p
  }
  function drop(p){
    removePhysics(s,p);build.pieces.delete(p.id);view.dirty(p)
  }
  function open(p){
    p.open=!p.open;removePhysics(s,p);install(s,p,scene);view.dirty(p)
  }
  const step=(dt=.02)=>view.update(s,dt)
  const cast=(from,axis=[0,0,-1])=>ballistics(new T.Vector3(...from),new T.Vector3(...axis))
  return {s,mat,rain,renderer,scene,view,build,add,drop,open,step,cast}
}

test('Every authored cut uses finite packed atlas coordinates, indexed normals and a nontrivial silhouette',()=>{
  for(const kind of kinds)for(const tier of [1,2,3]){
    const p=piece(kind,1,4,0,tier,tier)
    p.ground=true
    const {main,moves}=pattern(p,land,1)
    assert.ok(main.index.count>150,kind)
    for(const geo of [main,...moves.map(m=>m.geometry)]){
      const {position,normal,uv,color}=geo.attributes
      assert.ok(position.array.every(Number.isFinite),kind)
      assert.ok(uv.normalized&&normal.normalized&&color.normalized,kind)
      assert.ok(geo.index.array.every(i=>i<position.count),kind)
      assert.equal(position.count,uv.count)
      assert.equal(position.count,normal.count)
      assert.ok(geo.boundingSphere.radius>0)
    }
  }
})

test('Shooting either end of a shared chunk finds the correct owner, tier, and refreshed surface',()=>{
  const {add,drop,view,step,cast,mat,renderer}=fixture()
  const a=add(piece('wall',0,1,0)),b=add(piece('wall',1,1,0,0,3)),c=add(piece('wall',6,1,0))
  step()
  assert.ok(renderer.shadowMap.needsUpdate)
  assert.equal(view.chunks.size,2)
  const chunk=view.chunks.get('0,0'),other=view.chunks.get('1,0').solid
  const old=chunk.solid
  assert.equal(old.material,mat)
  assert.ok(!old.matrixAutoUpdate&&old.castShadow)
  const shot=p=>cast([p.x+.23,p.y+1.19,p.z+2])
  assert.equal(shot(a).build,a)
  assert.equal(shot(b).build,b)
  assert.equal(shot(a).surface,'wood')
  assert.equal(shot(b).surface,'metal')
  renderer.shadowMap.needsUpdate=false
  b.hp-=1;view.dirty(b);step()
  assert.equal(chunk.solid,old,'Minor wear does not rebake the entire chunk')
  assert.equal(renderer.shadowMap.needsUpdate,false)
  b.hp=2;view.dirty(b);step()
  assert.notEqual(chunk.solid,old)
  assert.equal(view.chunks.get('1,0').solid,other)
  drop(b);step()
  assert.equal(shot(b),null)
  assert.equal(shot(c).build,c)
  view.reset()
  assert.equal(shot(a),null)
  assert.equal(view.chunks.size,0)
})

test('The active ghost and deposited plans are non-ballistic until construction completes',()=>{
  const {scene,build,add,cast,step,renderer,view}=fixture()
  const p=piece('wall',0,1,0)
  build.ghost=p;build.active=true;step()
  const preview=scene.getObjectByName('Placement preview')
  const tint=preview.material.uniforms.tint.value
  assert.ok(tint.g>.8)
  p.reason='Blocked';step()
  assert.ok(tint.r>.9&&tint.g<.15)
  build.active=false
  add(p,false);step()
  assert.ok(!preview.parent)
  assert.ok(!renderer.shadowMap.needsUpdate)
  assert.equal(cast([1.5,1.8,5]),null)
  add(p);step()
  assert.equal(cast([1.5,1.8,5]).build,p)
  assert.equal(view.chunks.get('0,0').plan,null)
})

test('A butt joint spanning a chunk boundary is recut on both placement and removal',()=>{
  const {add,drop,step,view}=fixture()
  add(piece('wall',4,1,0))
  function extent(){
    step()
    const g=view.chunks.get('0,0').solid.geometry
    g.computeBoundingBox()
    return g.boundingBox.max.x
  }
  const original=extent()
  assert.ok(original>15.11)
  const adjacent=add(piece('wall',5,1,0,0,3))
  assert.ok(extent()<15.012)
  drop(adjacent)
  assert.equal(extent(),original)
})

test('A rotated gable trims its overhang at an adjoining roof or deck and restores it on removal',()=>{
  const {add,drop,step,cast}=fixture()
  const first=add(piece('gable',4,4,0,1,2))
  step()
  const hit=()=>cast([15.2,9,1.12],[0,-1,0])?.build
  assert.ok(hit()===first)
  for(const kind of ['flat','floor']){
    const adjoining=add(piece(kind,5,4,0,0,2))
    step()
    assert.ok(hit()===adjoining)
    drop(adjoining);step()
    assert.ok(hit()===first)
  }
})

test('A dense multi-story block upgrades its indices without losing the last wall or adding static draws',()=>{
  const {add,step,view,cast}=fixture()
  let last
  for(let level=0;level<2;level++)for(let x=0;x<5;x++)for(let z=0;z<5;z++){
    last=add(piece('wall',x,1+level*4,z))
  }
  step()
  assert.equal(view.chunks.size,1)
  const body=view.chunks.get('0,0').solid
  assert.ok(body.geometry.index.array instanceof Uint32Array)
  assert.equal(cast([last.x+.088,last.y+1.1,last.z+2])?.build,last)
})

test('Open shutters, double gates and trapdoors clear their firing line, with the frame still in the same draw',()=>{
  for(const kind of ['window','gate','hatch'])for(const tier of [1,2,3]){
    const {add,cast,open,step,view}=fixture()
    const p=add(piece(kind,0,4,0,0,tier))
    const fire=()=>kind==='hatch'?cast([p.x+.14,p.y+2,p.z+.71],[0,-1,0]):cast([p.x,p.y+1.418,p.z+5])
    step()
    const body=view.chunks.get('0,0').solid
    assert.equal(fire()?.build,p,kind+' '+tier)
    open(p);step(.8)
    assert.equal(fire(),null,kind+' '+tier)
    assert.equal(view.chunks.get('0,0').solid,body)
    open(p);step(.8)
    assert.equal(fire()?.build,p)
    view.reset()
    assert.equal(fire(),null)
  }
})

test('The surveyed footprint reaches real ground and sloping roof seams match the walking plane',()=>{
  const {add,step,view,drop,cast}=fixture()
  const floor=add(Object.assign(piece('foundation',0,3,0),{ground:true}))
  step()
  const g=view.chunks.get('0,0').solid.geometry
  g.computeBoundingBox()
  assert.ok(g.boundingBox.min.y<=land.height(.2,.2))
  drop(floor)
  for(const kind of ['flat','gable','shed','corner','ramp'])for(let q=0;q<4;q++){
    const p=add(piece(kind,0,2,0,q,2))
    step()
    for(const [x,z] of [[1.061,.231],[.574,1.702],[2.523,2.656]]){
      const hit=cast([x,8,z],[0,-1,0])
      assert.equal(hit?.build,p)
      assert.ok(Math.abs(hit.y-roofAt(p,x,z))<.04,kind+' '+q)
    }
    drop(p)
  }
})

test('Dirty rain texels restore the deck below, the hatch hole and the original road mask',()=>{
  const {rain,open,add,drop,step,view}=fixture(true)
  const tex=rain.cover,{data,width}=tex.image
  const at=(x,z)=>data[width*(1024+Math.floor(z*2))+1024+Math.floor(x*2)]
  const baseline=data.slice()
  tex.onUpdate()
  const floor=add(piece('floor',0,2,0)),hatch=add(piece('hatch',0,6,0)),roof=add(piece('gable',0,10,0))
  step()
  assert.equal(tex.updateRanges.length,6)
  assert.ok(tex.updateRanges.every(row=>row.count===24))
  assert.ok(at(1.25,2.25)>at(.25,2.25))
  drop(roof);step()
  assert.equal(at(1.25,2.25),Math.ceil(hatch.y*2))
  open(hatch);step()
  assert.equal(at(1.25,2.25),Math.ceil(floor.y*2))
  assert.equal(at(.25,2.25),Math.ceil(hatch.y*2))
  drop(hatch);drop(floor);step()
  assert.ok(data.every((n,i)=>n===baseline[i]))
  assert.equal(at(-128,-125),1)
  const street=add(piece('flat',-43,10,-42))
  step()
  assert.ok(at(-128,-125)>14)
  drop(street);step()
  assert.equal(at(-128,-125),1)
  add(piece('flat',174,31,-9));step()
  assert.ok(at(523,-26)>42,'Pine Ridge beyond the original texture')
  view.reset()
  assert.ok(data.every((n,i)=>n===baseline[i]))
  assert.equal(tex.updateRanges.length,0)
})

test('Placed fires share one light and two particle batches with wrecks and detach on demolition',()=>{
  const prior=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}
  })})}
  try{
    const scene=new T.Scene(),fires=createFires(scene,[{x:82,y:0,z:41}])
    const flame=scene.getObjectByName('Engine flames'),light=scene.children.find(o=>o.isPointLight)
    const count=flame.geometry.instanceCount
    const {step,add,drop}=fixture(false,fires)
    const p=add(piece('fire',0,1,0,0,2))
    step()
    const viewer={x:1,y:2,z:1,time:6}
    fires(viewer)
    assert.equal(flame.geometry.instanceCount,2*count)
    assert.ok(light.intensity>0&&viewer.fireDistance<2)
    drop(p);step();fires(viewer)
    assert.equal(flame.geometry.instanceCount,count)
    assert.equal(light.intensity,0)
    assert.equal(scene.children.length,3)
  }finally{
    if(prior===undefined)delete globalThis.document
    else globalThis.document=prior
  }
})
