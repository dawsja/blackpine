import assert from 'node:assert/strict'
import test from 'node:test'
import {Box3,Matrix4,MeshBasicMaterial,Vector3} from 'three'
import {loadArsenal} from '../src/wild/arms-models.js'
import {placeMagazine,seatTime} from '../src/wild/reload.js'
import {guns} from '../src/wild/simulation.js'

// The only DOM dependency in the view models is painting the decals.
function models(){
  const blank=new MeshBasicMaterial()
  const ctx=new Proxy({},{get:(obj,key)=>obj[key]??(()=>{})})
  const saved=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{return loadArsenal({metal:blank,wood:blank,plastic:blank,rubber:blank,glow:blank})}
  finally{
    if(saved===undefined)delete globalThis.document
    else globalThis.document=saved
  }
}

function triangles(group,volume){
  group.updateMatrixWorld(true)
  const faces=[]
  group.traverse(mesh=>{
    if(!mesh.isMesh||mesh.material.transparent)return
    const {index,attributes:{position}}=mesh.geometry
    for(let i=0;i<(index??position).count;i+=3){
      const vertices=[0,1,2].map(j=>new Vector3()
        .fromBufferAttribute(position,index?index.getX(i+j):i+j).applyMatrix4(mesh.matrixWorld))
      const bounds=new Box3().setFromPoints(vertices)
      if(!volume||volume.intersectsBox(bounds))faces.push({vertices,bounds})
    }
  })
  assert.ok(faces.length,'No geometry found in reload path')
  return faces
}

// Discard whole regions of the static frame before testing individual faces.
function tree(faces){
  const bounds=new Box3()
  for(const f of faces)bounds.union(f.bounds)
  if(faces.length<=8)return {bounds,faces}
  const {x,y,z}=bounds.getSize(new Vector3())
  const axis=x>y&&x>z?'x':y>z?'y':'z'
  const center=f=>f.bounds.min[axis]+f.bounds.max[axis]
  faces.sort((a,b)=>center(a)-center(b))
  const mid=faces.length>>1
  return {bounds,left:tree(faces.slice(0,mid)),right:tree(faces.slice(mid))}
}

// Separating axes for a pair of triangles are the two face normals and
// the nine edge cross products. Allow flush contact and float32 noise.
const u=new Vector3(),v=new Vector3(),axis=new Vector3()
function crosses(a,b){
  function separate(){
    axis.normalize()
    const x=axis.dot(a[0]),y=axis.dot(a[1]),z=axis.dot(a[2])
    const i=axis.dot(b[0]),j=axis.dot(b[1]),k=axis.dot(b[2])
    return Math.min(x,y,z)>=Math.max(i,j,k)-1e-5||Math.max(x,y,z)<=Math.min(i,j,k)+1e-5
  }
  for(const f of [a,b]){
    u.subVectors(f[1],f[0]);v.subVectors(f[2],f[0])
    axis.crossVectors(u,v)
    if(axis.lengthSq()<1e-16||separate())return false
  }
  for(let i=0;i<3;i++)for(let j=0;j<3;j++){
    u.subVectors(a[(i+1)%3],a[i]);v.subVectors(b[(j+1)%3],b[j])
    if(axis.crossVectors(u,v).lengthSq()>1e-16&&separate())return false
  }
  return true
}

function collision(node,vertices,bounds){
  if(!bounds.intersectsBox(node.bounds))return
  if(!node.faces)return collision(node.left,vertices,bounds)??collision(node.right,vertices,bounds)
  return node.faces.find(f=>bounds.intersectsBox(f.bounds)&&crosses(f.vertices,vertices))
}

for(const [id,{main,mag,bolt}] of Object.entries(models())){
  test(guns[id].name+' magazine clears the frame throughout the reload at 240 Hz',()=>{
    // The bolt and slide move separately after the magazine is seated.
    main.remove(mag,bolt)
    const magazine=triangles(mag)
    const seated=new Box3().setFromObject(mag)
    const frame=new Box3().setFromObject(main)
    const steps=Math.ceil(240*guns[id].reload)
    const poses=[],sweep=new Box3(),identity=new Matrix4()
    const times=Array.from({length:steps+1},(_,i)=>i/steps)
    times.push(seatTime[id])
    times.sort((a,b)=>a-b)
    let cleared=false
    for(const t of times){
      placeMagazine(mag,id,t)
      mag.updateMatrix()
      const pose=mag.matrix.clone()
      assert.ok(pose.elements.every(Number.isFinite))
      if(t===0||t>=seatTime[id])assert.ok(pose.equals(identity),'Magazine must seat flush at t='+t)
      if(poses.at(-1)?.pose.equals(pose))continue
      const bounds=seated.clone().applyMatrix4(pose)
      if(bounds.max.y<frame.min.y)cleared=true
      sweep.union(bounds)
      if(bounds.intersectsBox(frame))poses.push({pose,t})
    }
    assert.ok(cleared,'Magazine must completely clear the frame')
    assert.ok(poses.length>2,'Expected motion through the receiver')
    const receiver=tree(triangles(main,sweep))
    const moving=[new Vector3(),new Vector3(),new Vector3()],bounds=new Box3()
    for(const {pose,t} of poses)for(const f of magazine){
      for(let j=0;j<3;j++)moving[j].copy(f.vertices[j]).applyMatrix4(pose)
      bounds.setFromPoints(moving)
      const hit=collision(receiver,moving,bounds)
      if(hit)assert.fail('Frame intersection at t='+t+' between '+JSON.stringify(moving)+' and '+JSON.stringify(hit.vertices))
    }
  })
}
