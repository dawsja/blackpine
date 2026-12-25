import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {asphalt,createLand,highways} from '../src/wild/land.js'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'
import {createLandmarks,createContainerView} from '../src/wild/landmarks.js'
import {createWorldContent,LANDMARKS,PROJECTS,SPRINGS,takeFlotsam,waterSourceAt} from '../src/wild/world-content.js'

const land=createLand()
const pins=[
  ['crossroadsGarage',74,112,0],['lookoutTower',416,-158,2],['relayBunker',516,42,3],
  ['driftMine',288,-268,0],['boathouse',196,-312,2],['checkpointBaker',156,342,2],
  ['chalk2Crash',-172,244,1]
]
function build(options){
  const scene=new T.Scene(),space=new SpatialGrid(),solids=new Set(),snow=[]
  const add=space.add.bind(space),remove=space.remove.bind(space)
  space.add=o=>{solids.add(o);add(o)}
  space.remove=o=>{solids.delete(o);remove(o)}
  const settlements={mat:new T.MeshStandardMaterial({vertexColors:true}),glazing:new T.MeshStandardMaterial(),
    snow:{roof:(...args)=>snow.push(args)}}
  const result=createLandmarks(scene,land,space,settlements,options)
  return {...result,scene,space,solids,snow,find:name=>result.root.getObjectByName(name)}
}
const camera=new T.PerspectiveCamera()
const equipped={bag:{count:()=>10,remove:()=>0}}

test('Seven surveyed landmarks and Mill Creek build headlessly with finite, frozen geometry',()=>{
  const {root,scene,snow,find}=build()
  const ids=[...pins.map(p=>p[0]),'millCreekStream']
  const areas=root.children.filter(o=>o.userData.landmark)
  assert.deepEqual(areas.map(o=>o.userData.landmark),ids)
  for(const area of areas){
    const pin=pins.find(p=>p[0]===area.userData.landmark)
    if(pin)assert.deepEqual([area.position.x,area.position.z,area.rotation.y],[pin[1],pin[2],pin[3]*Math.PI/2])
    let triangles=0
    area.traverse(o=>{
      if(o.isMesh)triangles+=o.geometry.index.count/3
    })
    assert.ok(triangles>1000,area.name)
  }
  root.traverse(o=>{
    assert.equal(o.matrixAutoUpdate,false,o.name)
    assert.ok(o.matrixWorld.elements.every(Number.isFinite),o.name)
    if(!o.geometry)return
    const g=o.geometry
    assert.ok(g.attributes.position.count>0,o.name)
    for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite),o.name)
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count),o.name)
    g.computeBoundingSphere()
    assert.ok(Number.isFinite(g.boundingSphere.radius)&&g.boundingSphere.radius>0,o.name)
  })
  assert.equal(snow.length,2)
  assert.ok(snow.some(([x,y,z,q,w,d,rise])=>x===416&&z===-158&&q===2&&rise>.75&&y>land.height(x,z)+12))
  assert.ok(snow.some(([x,y,z,q,w,d,rise])=>q===3&&w>12&&d>9&&rise===0))
  const river=find('Mill Creek stream')
  assert.equal(river.children.length,10)
  assert.deepEqual(LANDMARKS.millCreekStream,[[310,-42,3.2],[272,-62,3.4],[234,-85,3.8],
    [228,-142,4.2],[196,-210,4.6],[168,-285,5.2],[156,-320,6]])
  for(const {x,z,name} of SPRINGS){
    assert.ok(find(name))
    assert.equal(waterSourceAt(land,x,z),'creek')
  }
  let pools=0
  river.traverse(o=>{
    if(o.name==='Spring pool')pools++
    if(o.name!=='Flowing freshwater'&&o.name!=='Spring pool')return
    assert.ok(o.material.transparent&&!o.material.depthWrite)
    const pos=o.geometry.attributes.position
    for(let i=0;i<pos.count;i++){
      const dy=pos.getY(i)-land.height(pos.getX(i),pos.getZ(i))
      const depthLimit=o.name==='Spring pool'?.063:.5
      assert.ok(dy>.035&&dy<depthLimit,o.name+' bed clearance '+dy)
    }
  })
  assert.equal(pools,4)
  for(const list of [scene.userData.reflectHide,scene.userData.mirrorHide]){
    assert.ok(list.includes(find('Flowing freshwater')))
    assert.ok(list.includes(find('Tidewater Fuel & Garage fittings')))
  }
})

test('The creek drops through level, joined sections to an open sea-level outlet',()=>{
  const {find}=build(),path=LANDMARKS.millCreekStream
  const reaches=find('Mill Creek stream').children.slice(0,path.length-1)
  let last=Infinity,edge
  for(const [i,reach] of reaches.entries()){
    const p=reach.getObjectByName('Flowing freshwater').geometry.attributes.position
    const at=j=>new T.Vector3().fromBufferAttribute(p,j)
    const cross=15
    assert.equal(p.count%cross,0)
    for(let j=0;j<p.count;j+=cross){
      const center=at(j+7),t=j/(p.count-cross)
      const [x,z]=path[i],[u,v]=path[i+1]
      assert.ok(Math.hypot(center.x-x-t*(u-x),center.z-z-t*(v-z))<.0001)
      if(!j&&edge){
        for(let k=0;k<cross;k++)assert.ok(at(k).distanceTo(edge[k])<.0001,'seam at '+i)
      }else assert.ok(center.y<last,'uphill or flat at '+center.x+', '+center.z)
      last=center.y
      for(let k=0;k<cross;k++)assert.ok(Math.abs(p.getY(j+k)-last)<=.05)
    }
    edge=Array.from({length:cross},(_,k)=>at(p.count-cross+k))
  }
  assert.ok(Math.abs(last)<=.1)
  for(let d=0;d<=20;d++)assert.ok(land.height(156-d*12/35,-320-d)<0,'sandbar at '+d)
  assert.equal(land.height(155,-85),19)
})

test('Landmark lots and Mill Creek exclude actual trunks, colliders and ground cover without shifting forest IDs',async t=>{
  const hook=registerHooks({load(url,ctx,next){
    if(/\.(webp|jpg)(\?inline)?$/.test(url))return {format:'module',shortCircuit:true,source:'export default ""'}
    return next(url,ctx)
  }})
  t.after(()=>hook.deregister())
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const {createForest}=await import('../src/wild/forest.js')
  const {trunks}=await createForest(new T.Scene(),land),{root}=build()
  assert.equal(trunks.length,13369)
  for(const [id,x,z] of [[4999,97.774238,25.301107],[7130,237.087093,257.014599],[12001,502.542991,-189.116337]]){
    assert.ok(Math.hypot(trunks[id].x-x,trunks[id].z-z)<.00001,'saved tree '+id)
  }
  const lots=pins.map(([id,x,z])=>{
    const box=new T.Box3().setFromObject(root.children.find(o=>o.userData.landmark===id))
    assert.ok(!land.allowTree(x,z)&&!land.allowGrass(x,z))
    for(let u=box.min.x;u<box.max.x;u++)for(let v=box.min.z;v<box.max.z;v++)assert.ok(Number.isNaN(land.grassY(u,v)),id)
    return box
  })
  const path=LANDMARKS.millCreekStream
  for(const [id,tree] of trunks.entries()){
    const {x,z,r}=tree
    assert.equal(tree.treeId,id)
    for(const {min,max} of lots)assert.ok(x+r<min.x||x-r>max.x||z+r<min.z||z-r>max.z,'lot tree '+id)
    for(let i=1;i<path.length;i++){
      const [a,b,w]=path[i-1],[c,d,h]=path[i],u=c-a,v=d-b
      const t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/(u*u+v*v)))
      assert.ok(Math.hypot(x-a-t*u,z-b-t*v)>r+(w+t*(h-w))/2,'creek tree '+id)
    }
  }
  root.traverse(o=>{
    if(o.name!=='Flowing freshwater')return
    const p=o.geometry.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i)
      assert.ok(!land.allowTree(x,z)&&Number.isNaN(land.grassY(x,z)))
    }
  })
})

test('The drift has continuous side, roof and end coverage between timber sets',()=>{
  const mine=build().find('Blackpine Drift Mine structure'),ray=new T.Raycaster()
  for(const z of [-268.4,-269.28,-273.6,-279.3,-281.2]){
    ray.ray.origin.set(288,3.08,z)
    for(let j=0;j<=96;j++){
      const a=j*Math.PI/96
      ray.ray.direction.set(Math.cos(a),Math.sin(a),-.2).normalize()
      assert.ok(ray.intersectObject(mine,false)[0]?.distance<3,'open tunnel at '+z+' angle '+j)
    }
  }
})

test('Real structure contacts, including the station apron, are set back from paved roads',()=>{
  const {solids,doors,footprints,root}=build(createWorldContent(17,{land}))
  for(const [id,x,z] of pins){
    assert.equal(asphalt(x,z),0,id)
    // The station pin marks the turn-in, 4.27 m off the highway centerline.
    // Check the physical lot and every contact below, including the apron.
    if(id!=='crossroadsGarage'&&id!=='checkpointBaker')assert.ok(highways(x,z)>4.5,id)
    const site=root.children.find(o=>o.userData.landmark===id)
    const bounds=new T.Box3().setFromObject(site),center=bounds.getCenter(new T.Vector3())
    for(const u of [bounds.min.x,center.x,bounds.max.x])for(const v of [bounds.min.z,center.z,bounds.max.z]){
      assert.ok(highways(u,v)>4.5,site.name+' perimeter at '+u+', '+v)
    }
  }
  assert.ok(solids.size>150)
  for(const o of [...solids,...footprints]){
    for(const a of [-1,0,1])for(const b of [-1,0,1]){
      const x=o.x+a*o.halfX,z=o.z+b*o.halfZ
      assert.equal(asphalt(x,z),0)
      assert.ok(highways(x,z)>4.5,'shoulder clearance at '+x+', '+z)
    }
  }
  assert.deepEqual(footprints.map(o=>o.landmark),['crossroadsGarage','boathouse'])
  for(const room of footprints){
    assert.ok(room.y>0&&room.doors.length)
    assert.ok(room.doors.every(d=>doors.includes(d)))
  }
})

function walk(space,[x,z,h],[a,b,target]){
  const s=new Expedition(land,space)
  Object.assign(s,{phase:'ground',grounded:true,x,z,y:h+1.68,yaw:Math.atan2(x-a,z-b)})
  s.keys.add('KeyW')
  let ticks=0
  while(Math.hypot(s.x-a,s.z-b)>.045&&ticks++<900){
    s.step(1/120)
    assert.ok(s.grounded&&!s.swimming,'lost deck at '+s.x+', '+s.z)
  }
  assert.ok(ticks<900,'blocked at '+s.x+', '+s.z)
  assert.ok(Math.abs(s.y-1.68-target)<.18,'unexpected floor height at '+a+', '+b)
}

test('Walk up all four flights, enter the station and mine, and cross the boathouse from dry land',()=>{
  const {space,doors,find}=build(createWorldContent(13,{land}))
  for(const door of doors)door.setOpen(1)
  const deck=land.height(416,-158)+10.5,low=land.height(418.56,-163.72)+.074
  const tower=[[419.6,-163.72,low]]
  for(let j=0;j<4;j++){
    const x=j%2?419.25:412.75,y=low+(deck-low)*(j+1)/4
    tower.push([x,j%2?-162.23:-163.72,y],[x,j===3?-160.66:j%2?-163.72:-162.23,y])
  }
  tower.push([416,-160.66,deck],[416,-159.1,deck])
  const routes=[tower,
    [[196,-293.5,land.height(196,-293.5)+.163],[196,-307,1.5],[196,-313,1.5],[196,-317,1.5],[196,-321.64,.124]],
    [[288,-256.84,land.height(288,-256.84)+.09],[288,-268,1.4],[289.21,-270,1.4],[289.21,-280,1.4]],
    [[78.38,111.63,19],[78.38,109,19.48],[78.38,105.1,20.68]]]
  for(const route of routes)for(let i=1;i<route.length;i++){
    walk(space,route[i-1],route[i])
    walk(space,route[i],route[i-1])
  }
  for(const x of [286.84,288,289.16]){
    const ray=new T.Raycaster(new T.Vector3(x,3.08,-265),new T.Vector3(0,0,-1))
    const [back]=ray.intersectObject(find('Blackpine Drift Mine'))
    assert.ok(back&&back.point.z< -281.7&&back.point.z> -282,'clear line to back of the drift')
  }
})

test('Frozen hardware still moves, gate collisions clear, and the ELT and mill respond to time and power',()=>{
  const state=createWorldContent(11,{land})
  const box=state.containers.get('garage.toolbox'),cage=state.containers.get('baker.armory')
  const {update,reset,find,solids,root,interactions}=build({content:state})
  assert.equal(interactions.length,state.containers.list.length)
  const millSite=PROJECTS.cedarMill
  assert.equal(find('Cedar Bend mill breaker').position.x,millSite.x)
  assert.equal(find('Cedar Bend mill breaker').position.z,millSite.z)
  const elt=find('Chalk-2 ELT beacon'),lock=find('Baker armory padlock'),gate=find('Armory cage gate')
  const blast=find('Relay vault blast door'),mill=find('Mill run indicator'),wheel=find('Sawmill drive pulley')
  const river=find('Flowing freshwater'),lid=find('toolbox lids')
  const closed=new T.Matrix4(),part=new T.Matrix4(),opened=new T.Matrix4()
  camera.position.set(69,22,104)
  update(0,camera,state)
  lid.getMatrixAt(0,closed)
  const light=elt.material.emissiveIntensity,n=solids.size
  const start=gate.matrixWorld.clone(),drive=wheel.matrixWorld.clone()
  assert.equal(mill.material.emissiveIntensity,0)
  assert.equal(state.open(cage,{}).ok,false)
  assert.ok(state.open(box,equipped).ok&&state.open(cage,equipped).ok)
  assert.equal(state.projects.restore('site07Bunker',equipped).restored,true)
  state.focus=box
  update(.21,camera,state)
  lid.getMatrixAt(0,part)
  assert.ok(!closed.equals(part))
  assert.ok(lid.instanceColor.getX(0)>1)
  assert.equal(lock.visible,false)
  assert.ok(!gate.matrixWorld.equals(start))
  assert.ok(elt.material.emissiveIntensity<light)
  assert.ok(river.material.map.offset.y<0)
  update(.85,camera,state)
  lid.getMatrixAt(0,opened)
  assert.ok(!part.equals(opened))
  assert.equal(solids.size,n-2)
  assert.ok(blast.position.x< -2)
  assert.equal(gate.matrixWorld.equals(start),false)
  assert.equal(state.projects.restore('cedarMill',equipped).restored,true)
  assert.equal(state.projects.toggleMill(true).active,true)
  assert.ok(state.projects.restore('outpostRelays',equipped,{relay:'E4'}).restored)
  camera.position.set(millSite.x,21,millSite.z)
  update(1,camera,state)
  assert.ok(mill.material.emissiveIntensity>2)
  assert.ok(!drive.equals(wheel.matrixWorld))
  assert.notEqual(find('Sawmill drive belt').matrixWorld.elements[13],wheel.parent.position.y)
  assert.ok(find('Relay LED').material.emissiveIntensity>0)
  assert.equal(lid.visible,false)
  camera.position.set(1600,20,1300)
  update(2,camera,state)
  assert.equal(root.children.find(o=>o.userData.landmark==='lookoutTower').visible,false)
  state.reset()
  reset()
  assert.equal(solids.size,n)
  assert.ok(lock.visible&&gate.matrixWorld.equals(start))
  assert.equal(mill.material.emissiveIntensity,0)
  assert.ok(wheel.matrixWorld.equals(drive))
})

test('Container view removes padlocks, replaces buried dirt, and clears snow collision with the drift',()=>{
  const scene=new T.Scene(),space=new SpatialGrid(),mat=new T.MeshStandardMaterial()
  const containers=[
    {id:'ore',x:420,z:-162,type:'buriedCache',lock:'buried'},
    {id:'door',x:426,z:-156,type:'locker',lock:'snowdrift'},
    {id:'freight',x:425,z:-155,type:'shippingContainer',lock:'padlock'}
  ]
  const view=createContainerView(scene,land,space,{mat},{containers})
  const mesh=name=>view.root.getObjectByName(name)
  camera.position.set(416,47,-158)
  view.update(0,camera)
  assert.equal(mesh('Cuttable padlocks').count,1)
  assert.equal(mesh('Doorway snowdrifts').count,1)
  assert.equal(mesh('Dug cache pits').count,0)
  assert.ok(space.near(426,-156)?.length)
  for(const c of containers)c.opened=true
  view.update(.5,camera)
  assert.equal(mesh('Cuttable padlocks').count,0)
  assert.equal(mesh('Doorway snowdrifts').count,0)
  assert.equal(mesh('Dug cache pits').count,1)
  assert.ok(!space.near(426,-156)?.length)
  assert.ok(view.interactions.every(o=>o.progress===1))
})

test('Revealed caches and storm debris follow live world state, pickups, and save restoration',()=>{
  const state=createWorldContent(11,{land})
  const {find,interactions,update}=build(state)
  const cache=state.containers.get('buried.1')
  camera.position.set(cache.x,cache.y,cache.z)
  update(0,camera)
  const mounds=find('buriedCache bodies')
  assert.equal(mounds.count,0)
  state.containers.reveal(cache.id)
  update(.2,camera)
  assert.equal(mounds.userData.containers[0],cache)
  state.open(cache,equipped)
  update(1,camera)
  assert.equal(mounds.count,0)
  assert.equal(find('Dug cache pits').count,1)
  const n=interactions.length
  state.step(1,{rain:.7})
  const {flotsam}=state.step(1,{rain:0})
  const wood=flotsam.find(f=>f.item?.id==='wood')
  assert.ok(wood&&flotsam.some(f=>f.type==='supplyDrum'))
  camera.position.set(wood.x,wood.y+1.6,wood.z)
  update(2,camera)
  assert.equal(interactions.length,n+flotsam.length)
  assert.ok(find('wood bodies').userData.containers.includes(wood))
  assert.equal(find('supplyDrum bodies').count,1)
  const saved=state.save()
  takeFlotsam(state.replenish,wood.id)
  update(3,camera)
  assert.equal(interactions.length,n+flotsam.length-1)
  assert.ok(!find('wood bodies').userData.containers.includes(wood))
  assert.ok(state.load(saved))
  update(4,camera)
  assert.equal(interactions.length,n+flotsam.length)
  assert.ok(find('wood bodies').userData.containers.some(c=>c.id===wood.id))
})

test('A ray hit resolves to the searchable lid, with no uploads once it settles',()=>{
  const state=createWorldContent(17,{land}),{update,find}=build(state)
  camera.position.set(68,22.28,104.64)
  update(0,camera)
  const lids=find('toolbox lids')
  const ray=new T.Raycaster(camera.position,new T.Vector3(0,-1.3,-.64).normalize())
  const [hit]=ray.intersectObject(lids)
  assert.ok(hit)
  const item=hit.object.userData.containers[hit.instanceId]
  assert.equal(item,state.containers.get('garage.toolbox'))
  state.open(item,equipped)
  update(.75,camera)
  const matrix=lids.instanceMatrix.version,tint=lids.instanceColor.version
  for(let i=0;i<60;i++)update(1+i/60,camera)
  assert.equal(lids.instanceMatrix.version,matrix)
  assert.equal(lids.instanceColor.version,tint)
  camera.position.set(289,2.98,-274)
  update(3,camera)
  assert.equal(lids.count,1)
  assert.equal(lids.userData.containers[0],state.containers.get('mine.toolbox'))
})

test('The canopy and bunker use the same procedural painted sign sheet',()=>{
  const previous=globalThis.document,letters=[]
  const noop=()=>{}
  const ctx={fillText:t=>letters.push(t),fillRect:noop,strokeRect:noop,arc:noop,beginPath:noop,fill:noop}
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{
    const {find}=build()
    const station='TIDEWATER FUEL • SERVICE',relay='SITE 07-EAST • CIVIL DEFENSE RELAY'
    assert.ok(letters.includes(station)&&letters.includes(relay))
    assert.ok(find(station).material.map.isCanvasTexture)
    assert.equal(find(station).material,find(relay).material)
  }finally{
    if(previous===undefined)delete globalThis.document
    else globalThis.document=previous
  }
})
