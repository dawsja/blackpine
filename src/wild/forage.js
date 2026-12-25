import * as T from 'three'
import {asphalt,boundary,road,rng} from './land.js'
import {masonry,finishId as wood} from './urban-batch.js'
import {stoneAxe} from './stone-axe.js'

const {abs,cos,sin,PI,min,max,floor,ceil}=Math
const turn=2*PI

// Sweep an irregular branch along X. Grain travels along the branch and
// the broken ends expose a separate end-grain chart.
function branch(k,path,finish,color,n=9){
  function ring(i,a){
    const [x,y,z,r]=path[i],s=r*(1+.046*sin(3*a+i*.61))
    return [x,y+s*cos(a),z+s*sin(a)*1.1]
  }
  k.grid(n,path.length-1,finish,color,(u,v,i,j)=>{
    const a=u*turn
    return [...ring(j,a),.83+.14*cos(a)+.08*sin(4*a),v,u*.61]
  })
  for(const j of [0,path.length-1]){
    const face=Array.from({length:n},(_,i)=>{
      const a=i*turn/n
      return [...ring(j,a),.46+.44*cos(a),.49+.46*sin(a)]
    })
    k.face(face,wood.rings,0xf3c988,j===0)
  }
}

function stick(k){
  branch(k,[[-.41,.046,-.039,.044],[-.346,.048,-.036,.04],[-.17,.061,-.031,.038],
    [.01,.071,.025,.035],[.122,.063,.041,.038],[.204,.051,.031,.028],
    [.366,.032,.059,.022],[.434,.031,.061,.016]],wood.bark,0xd49a62)
  branch(k,[[.108,.06,.04,.021],[.19,.11,-.039,.022],[.29,.142,-.105,.016],
    [.362,.155,-.189,.012]],wood.bark,0xb0794a,7)
  branch(k,[[-.187,.059,-.035,.022],[-.13,.101,-.078,.017],
    [-.082,.147,-.109,.009]],wood.bark,0xc3915b,7)
  // Strips of exposed sapwood, torn fork and splinters on the butt.
  k.face([[-.408,.085,-.053,0,0],[-.322,.087,-.037,.41,.55],
    [-.182,.099,-.022,1,.76],[-.351,.09,-.022,.26,1]],wood.pine,0xffdf9c,true)
  for(let i=0;i<4;i++){
    const a=i*1.8
    k.pipe([-.406,.046+.026*cos(a),-.039+.026*sin(a)],
      [-.423-.02*abs(sin(i)),.041+.034*cos(a),-.031+.032*sin(a)],.008,0xf3ca8e,5,.001,wood.pine)
  }
  k.pipe([.342,.153,-.175],[.366,.16,-.195],.013,0xffda9c,7,.007,wood.pine)
}

// Angular flint with a light quartz vein crossing two fracture planes.
function rock(k){
  const n=10,rings=[[.004,.6],[.05,1],[.096,.97],[.104,.957],[.149,.8],[.18,.51]]
  const bands=rings.map(([h,w],j)=>Array.from({length:n},(_,i)=>{
    const a=i*turn/n+.073*sin(i*13.6+j*.51)
    const d=w*(1+.104*sin(i*2.7+1.4)+.058*cos(i*4.2+j))
    const x=.173*d*cos(a)+.023*j/5,z=.125*d*sin(a)
    const y=h+(j===0?0:.014*sin(i*1.94)+.12*x+.06*z)
    return [x,y,z,.34+x+.5*y,.64+z-y,.44+.56*min(1,h*8)]
  }))
  for(let j=1;j<bands.length;j++){
    const prev=bands[j-1],next=bands[j]
    for(let i=0;i<n;i++){
      const o=(i+1)%n
      const c=j===3?0xfff2cd:[0xa1bacc,0x8495a4,0x8b9da8,0xb3c4cd][(j*13+i)%4]
      k.face([prev[i],next[i],next[o]],3,c)
      k.face([prev[i],next[o],prev[o]],3,c)
    }
  }
  k.face(bands[0],3,0x515764)
  k.face(bands.at(-1),3,0xc7d2d8,true)
}

export function forageModel(id,mat){
  const root=new T.Group()
  if(id==='axe')return root.add(stoneAxe(mat))
  const k=masonry()
  if(id==='rock')rock(k)
  else if(id==='stick')stick(k)
  else throw new Error('Unknown forage item '+id)
  k.finish(root,mat,{stick:'Dry forked stick',rock:'Veined flint'}[id])
  return root
}

// Three fixed addresses per 6.25 m square. The entire valley fits in a
// 16-bit ID without building all the sites during the opening flight.
const size=6.25,columns=160,rows=128,origin=-400
const cell=x=>floor((x-origin)/size)
const reach=17
function scatter(s){
  const {land,space}=s,cache=new Map()
  const buildings=s.shelters?.buildings??s.settlements?.footprints??[]
  // Felled trunks exit the collision grid. Keep their original footprint
  // occupied even if a new peer first visits this square after the cut.
  const trunks=s.forest?.trunks??[],first=new Uint32Array(columns*rows),next=new Uint32Array(trunks.length)
  for(let i=0;i<trunks.length;i++){
    const x=cell(trunks[i].x),z=cell(trunks[i].z)
    if(x<0||x>=columns||z<0||z>=rows)continue
    const k=x+z*columns
    next[i]=first[k];first[k]=i+1
  }
  function occupied(x,z,blockers){
    for(let a=cell(x)-1;a<=cell(x)+1;a++)for(let b=cell(z)-1;b<=cell(z)+1;b++){
      for(let i=first[a+b*columns];i;i=next[i-1]){
        const t=trunks[i-1]
        if((x-t.x)**2+(z-t.z)**2<(t.r+.83)**2)return true
      }
    }
    for(const b of blockers){
      if(b.halfX!=null){
        if(abs(x-b.x)<b.halfX+.77&&abs(z-b.z)<b.halfZ+.77)return true
      }else if((x-b.x)**2+(z-b.z)**2<(b.r+.83)**2)return true
    }
    return false
  }
  function patch(key){
    const saved=cache.get(key)
    if(saved)return saved
    const u=origin+(key%columns)*size,v=origin+floor(key/columns)*size
    const random=rng(Math.imul(key+321,0x9e3779b9)),list=[],blockers=new Set()
    // Four samples cover the square including its margin in an 8 m grid.
    for(const x of [u-.8,u+size+.8])for(const z of [v-.8,v+size+.8]){
      const items=space?.near?.(x,z)
      if(items)for(const o of items){
        if(!o.vehicle&&!o.build&&!o.door&&(!o.roofOnly||o.deck))blockers.add(o)
      }
    }
    for(const b of buildings){
      if(abs(u+size/2-b.x)<b.halfX+4&&abs(v+size/2-b.z)<b.halfZ+4)blockers.add(b)
    }
    for(let index=0;index<3;index++){
      let best,cover=Infinity
      for(let attempt=0;attempt<5;attempt++){
        const x=u+.5+(size-1)*random(),z=v+.5+(size-1)*random()
        const y=land.height(x,z)
        if(!(y>.32)||boundary(x,z)<1.17)continue
        if(land.road?land.road(x,z)<1.36:land.values&&(road(x,z)<1.36||asphalt(x,z)>.035))continue
        if(occupied(x,z,blockers)||list.some(p=>(x-p.x)**2+(z-p.z)**2<1.7))continue
        const dx=land.height(x+.39,z)-land.height(x-.39,z)
        const dz=land.height(x,z+.39)-land.height(x,z-.39)
        if(dx*dx+dz*dz>.25)continue
        // Prefer breaks in the same undergrowth pattern used by forest.js.
        const density=.68+.22*cos(x*1.37+z*.5)+.31*sin(z*.34-x*.26)+.26*cos(z*.89+x*1.48)
        if(density<cover){
          best={id:3*key+index,kind:index===1?'rock':'stick',x,y,z}
          cover=density
          if(cover<.35)break
        }
      }
      if(best)list.push({...best,yaw:random()*turn,scale:.88+.31*random(),light:.82+.26*random()})
    }
    if(cache.size>=512)cache.delete(cache.keys().next().value)
    cache.set(key,list)
    return list
  }
  function get(id){
    if(Number.isInteger(id)&&id>=0&&id<3*columns*rows)
      return patch(floor(id/3)).find(p=>p.id===id)
  }
  function nearby(x,z,r){
    const list=[]
    for(let j=max(0,cell(z-r));j<=min(rows-1,cell(z+r));j++)
    for(let i=max(0,cell(x-r));i<=min(columns-1,cell(x+r));i++){
      for(const p of patch(i+j*columns)){
        if((x-p.x)**2+(z-p.z)**2<=r*r&&!s.forest?.covered?.(p.x,p.y,p.z,p.kind==='rock'?.2:.44))list.push(p)
      }
    }
    return list
  }
  return {get,nearby,reset:()=>cache.clear()}
}

function contact(){
  const data=new Uint8Array(32*32*4)
  for(let i=0;i<1024;i++){
    const r=((i%32-15.5)/16)**2+((floor(i/32)-15.5)/16)**2
    data[i*4+3]=166*max(0,1-r)**1.4
  }
  const map=new T.DataTexture(data,32,32)
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return new T.Mesh(new T.PlaneGeometry(1,1).rotateX(-PI/2),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
}

// Terrain-aligned batches are camera local. Neither turning in place nor
// opening the pack requires rebuilding buffers or rescanning the valley.
export function createForage(s,scene){
  const sites=scatter(s)
  if(!scene)return {...sites,update(){}}
  const {land}=s,pose=new T.Object3D(),tint=new T.Color()
  let batches,lastX=Infinity,lastZ=Infinity,lastY=Infinity,lastRemoved,count,cover
  function createBatches(){
    const mat=s.settlements?.mat??new T.MeshStandardMaterial({vertexColors:true,roughness:.85})
    const capacity=(ceil(2*reach/size)+1)**2
    function instances(template,n){
      const mesh=new T.InstancedMesh(template.geometry,template.material,capacity*n)
      mesh.name=template.name||'Forage contacts'
      mesh.count=0;mesh.receiveShadow=!template.material.transparent
      mesh.matrixAutoUpdate=false;mesh.frustumCulled=false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(mesh)
      ;(scene.userData.reflectHide??=[]).push(mesh)
      ;(scene.userData.mirrorHide??=[]).push(mesh)
      return mesh
    }
    return {stick:instances(forageModel('stick',mat).children[0],2),
      rock:instances(forageModel('rock',mat).children[0],1),shade:instances(contact(),3)}
  }
  function update(camera,removed){
    const {x,y,z}=camera.position
    if((x-lastX)**2+(z-lastZ)**2<1.21&&abs(y-lastY)<1.5&&removed===lastRemoved&&
      count===removed?.size&&cover===s.forest?.coverVersion)return
    lastX=x;lastY=y;lastZ=z;lastRemoved=removed;count=removed?.size;cover=s.forest?.coverVersion
    const list=y-land.height(x,z)>reach+8?[]:sites.nearby(x,z,reach)
    if(!batches&&!list.length)return
    batches??=createBatches()
    const {shade}=batches
    for(const batch of Object.values(batches))batch.count=0
    for(const p of list){
      if(removed?.has(p.id)||(p.x-x)**2+(p.y-y)**2+(p.z-z)**2>reach*reach)continue
      const batch=batches[p.kind],stick=p.kind==='stick',r=(stick?.38:.14)*p.scale
      const a=cos(p.yaw),b=sin(p.yaw)
      const across=t=>land.height(p.x+a*t,p.z-b*t)
      const along=t=>land.height(p.x+b*t,p.z+a*t)
      const hi=across(r),lo=across(-r)
      const h=max(p.y,(hi+lo)*.5)
      pose.position.set(p.x,h,p.z)
      pose.rotation.set(Math.atan2(along(-.14)-along(.14),.28),p.yaw,Math.atan2(hi-lo,2*r),'YXZ')
      pose.scale.setScalar(p.scale)
      pose.updateMatrix()
      batch.setColorAt(batch.count,tint.setScalar(p.light))
      batch.setMatrixAt(batch.count++,pose.matrix)
      pose.position.y=p.y+.008
      pose.scale.set(stick?1.12:.47,1,stick?.211:.38).multiplyScalar(p.scale)
      pose.updateMatrix()
      shade.setMatrixAt(shade.count++,pose.matrix)
    }
    for(const batch of Object.values(batches)){
      batch.visible=batch.count>0
      if(!batch.visible)continue
      batch.instanceMatrix.needsUpdate=true
      if(batch.instanceColor)batch.instanceColor.needsUpdate=true
    }
  }
  function reset(){
    sites.reset()
    lastX=Infinity
    if(batches)for(const batch of Object.values(batches)){batch.visible=false;batch.count=0}
  }
  return {...sites,update,reset}
}
