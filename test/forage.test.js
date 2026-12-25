import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {SpatialGrid} from './helpers/coop-squad.mjs'
import {createLand,road,boundary,asphalt} from '../src/wild/land.js'
import {createStones} from '../src/wild/stones.js'
import {forageModel,createForage} from '../src/wild/forage.js'

test('A forked branch, veined flint and lashed axe each use one indexed mesh',()=>{
  const mat=new T.MeshStandardMaterial({vertexColors:true})
  const models=['stick','rock','axe'].map(id=>forageModel(id,mat))
  for(const group of models){
    assert.ok(group.isGroup)
    assert.equal(group.children.length,1)
    const {geometry:g,material}=group.children[0]
    assert.equal(material,mat)
    assert.ok(g.index.count>300)
    for(const k of ['position','normal','color','uv']){
      const attr=g.attributes[k]
      assert.equal(attr.count,g.attributes.position.count)
      assert.ok(attr.array.every(Number.isFinite))
    }
    assert.ok(new Set(g.attributes.color.array).size>10)
    assert.ok(g.attributes.uv.normalized)
    g.computeBoundingBox()
  }
  const [stick,rock,axe]=models.map(g=>g.children[0].geometry.boundingBox)
  assert.ok(stick.max.x-stick.min.x>.75&&stick.max.y>.12)
  assert.ok(rock.max.x-rock.min.x>.28&&rock.max.y>.14)
  assert.ok(axe.min.x<-.24&&axe.max.x>.238&&axe.min.z<-.12&&axe.max.z>.077)
  // Check the grip along the actual first-person fist axis, and both
  // cheeks near the cutting edge where backface culling exposes holes.
  const cast=(x,z,sign)=>new T.Raycaster(new T.Vector3(x,sign,z),
    new T.Vector3(0,-sign,0)).intersectObject(models[2])[0].point.y
  for(const side of [-1,1]){
    assert.ok(Math.abs(cast(-.16,.028,side)-(.03+side*.024))<.007)
    assert.ok((cast(.183,-.111,side)-.03)*side>.003)
  }
  const width=z=>cast(.183,z,1)-cast(.183,z,-1)
  assert.ok(width(-.13)<.01&&width(-.13)<width(-.111)&&width(-.111)<width(-.06))
  const {normal,uv}=models[2].children[0].geometry.attributes,p=new T.Vector3()
  for(let j=0;j<normal.count;j++){
    assert.ok(Math.abs(p.fromBufferAttribute(normal,j).lengthSq()-1)<.001)
    assert.ok(uv.getX(j)>0&&uv.getX(j)<1&&uv.getY(j)>0&&uv.getY(j)<1)
  }
})

test('Stable site IDs survive changes to visits, cars, trees, decks and cache eviction',()=>{
  const space=new SpatialGrid(),land={height:()=>2,road:x=>Math.abs(x-8)}
  const trunks=[{x:2,z:1,r:1.3,treeId:0},{x:-6,z:-5,r:.42,treeId:1}]
  const car={x:1,z:0,r:5,vehicle:{}},door={x:3,z:4,r:1,door:{}}
  const stone={x:-2,z:3,r:.97,surface:'stone'}
  const house={x:-3,z:-4,halfX:1.9,halfZ:2}
  const s={land,space,forest:{trunks},shelters:{buildings:[house]}}
  for(const p of [car,door,stone,...trunks])space.add(p)
  const sites=createForage(s),original=sites.nearby(0,0,13)
  assert.ok(original.length>15)
  assert.equal(new Set(original.map(p=>p.id)).size,original.length)
  for(const p of original){
    assert.equal(sites.get(p.id),p)
    assert.ok(Number.isInteger(p.id)&&p.id>=0&&p.id<65536)
    assert.ok(land.road(p.x,p.z)>1)
    assert.ok(Math.abs(p.x-house.x)>house.halfX||Math.abs(p.z-house.z)>house.halfZ)
    for(const q of [...trunks,stone])assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>q.r+.55)
  }
  for(const id of [-1,65536,NaN,Infinity,1.5,'0',null])assert.equal(sites.get(id),undefined)
  for(const p of [car,door,...trunks])space.remove(p)
  for(const t of trunks)t.felled=true
  space.add({x:4,z:2,r:4,build:{}})
  sites.nearby(130,-152,94)
  assert.deepEqual(sites.nearby(0,0,13),original)
  sites.reset()
  assert.deepEqual(sites.nearby(0,0,13),original)
  const joining=createForage(s)
  for(const p of original.toReversed())assert.deepEqual(joining.get(p.id),p)
  s.forest.covered=x=>x===original[0].x
  assert.deepEqual(sites.nearby(0,0,13),original.slice(1))
  assert.deepEqual(sites.get(original[0].id),original[0])
})

test('Only nearby undepleted sites render, using two prop draws and a shared contact batch',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const s={land:{height:(x,z)=>3+x*.11-z*.03},forest:{trunks:[],coverVersion:0}}
  const sites=createForage(s,scene),removed=new Set()
  camera.position.set(0,90,0)
  sites.update(camera,removed)
  assert.equal(scene.children.length,0)
  camera.position.y=4.68
  sites.update(camera,removed)
  const [wood,stone,contacts]=scene.children
  assert.equal(scene.children.length,3)
  assert.ok(wood.count>10&&stone.count>5&&contacts.count===wood.count+stone.count)
  for(const mesh of scene.children)assert.ok(mesh.isInstancedMesh&&!mesh.matrixAutoUpdate)
  const initial=contacts.count,revision=wood.instanceMatrix.version
  sites.update(camera,removed)
  assert.equal(wood.instanceMatrix.version,revision)
  for(const p of sites.nearby(0,0,5))removed.add(p.id)
  sites.update(camera,removed)
  assert.equal(contacts.count,initial-removed.size)
  s.forest.covered=()=>true
  s.forest.coverVersion++
  sites.update(camera,removed)
  assert.ok(scene.children.every(mesh=>!mesh.visible))
  s.forest.covered=()=>false
  removed.clear();sites.reset();sites.update(camera,removed)
  assert.equal(contacts.count,initial)
  assert.equal(scene.children.length,3)
})

test('Axe ingredients are reachable across beach, forest and ridge terrain with real trunk and stone collisions',async t=>{
  const hook=registerHooks({load(url,ctx,next){
    if(/\.(webp|jpg)(\?inline)?$/.test(url))return {format:'module',shortCircuit:true,source:'export default ""'}
    return next(url,ctx)
  }})
  t.after(()=>hook.deregister())
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const {createForest}=await import('../src/wild/forest.js')
  const land=createLand(),space=new SpatialGrid(),scene=new T.Scene()
  const forest=await createForest(scene,land)
  for(const t of forest.trunks)space.add(t)
  createStones(scene,land,{},space)
  const sites=createForage({land,space,forest})
  let shore=0,high=0,samples=0,total=0
  for(let x=-380;x<=520;x+=20)for(let z=-380;z<=360;z+=20){
    const y=land.height(x,z)
    if(y<.42||road(x,z)<2||boundary(x,z)<2)continue
    if(Math.hypot(land.height(x+.5,z)-land.height(x-.5,z),land.height(x,z+.5)-land.height(x,z-.5))>.48)continue
    const dist=p=>Math.hypot(x-p.x,z-p.z)
    const found=sites.nearby(x,z,12).sort((a,b)=>dist(a)-dist(b))
    for(const p of found){
      assert.ok(road(p.x,p.z)>1&&asphalt(p.x,p.z)<.04)
      assert.equal(land.height(p.x,p.z),p.y)
      assert.ok(p.y>.3&&boundary(p.x,p.z)>1)
      const body={x:p.x,z:p.z}
      space.slide(body,p.y)
      assert.equal(body.x,p.x)
      assert.equal(body.z,p.z)
    }
    const stick=found.filter(p=>p.kind==='stick')[1],rock=found.find(p=>p.kind==='rock')
    assert.ok(stick&&rock,`Missing recipe materials near ${x}, ${z}`)
    total+=Math.max(dist(stick),dist(rock));samples++
    if(y<3.5)shore++
    if(y>29)high++
  }
  assert.ok(samples>800&&shore>10&&high>200)
  assert.ok(total/samples<5)
})
