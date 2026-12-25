import * as T from 'three'
import {span,side} from './land.js'
import {snowCover} from './winter.js'
import {snowSampler} from './snow-shader.js'
import {treeGeometry,floorGeometry,random} from './forest-mesh.js'
import {maps,materials} from './forest-materials.js'
import standsUrl from './trees/stands.webp?inline'

const {sin,cos,floor,PI,sqrt}=Math
const tau=PI*2,noop=()=>{}
const matrix=new T.Matrix4()
const absent=new T.Matrix4().makeScale(0,0,0)
const set=({x,y,z,ca,sa,h})=>matrix.set(ca,0,sa,x, 0,h,0,y, -sa,0,ca,z, 0,0,0,1)

// Distant tree projections are baked from the same five meshes as the
// foreground. The overhead view fills the inside of each crown during flight.
function standGeometry(type){
  const p=[],uv=[],idx=[]
  function slice(corners,row){
    const i=p.length/3
    const top=1-(row*832+1)/2112,bottom=top-((row===2?448:832)-2)/2112
    const u=type*.2+.0004,v=u+.1992
    p.push(...corners)
    uv.push(u,bottom,v,bottom,v,top,u,top)
    idx.push(i,i+1,i+2,i,i+2,i+3)
  }
  slice([-6,-1,0, 6,-1,0, 6,22,0, -6,22,0],0)
  slice([0,-1,6, 0,-1,-6, 0,22,-6, 0,22,6],1)
  const h=[9,12,8,14,12][type]
  slice([-6,h,6, 6,h,6, 6,h,-6, -6,h,-6],2)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx)
  return g
}

function batch(scene,geometry,material,capacity,shadow=true,receive=true,dynamic=true){
  const mesh=new T.InstancedMesh(geometry,material,capacity)
  mesh.castShadow=shadow;mesh.receiveShadow=receive
  mesh.frustumCulled=false
  mesh.count=0
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  if(dynamic)mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  mesh.matrixAutoUpdate=false
  mesh.updateMatrix()
  mesh.updateMatrixWorld(true)
  mesh.updateMatrixWorld=noop
  scene.add(mesh)
  return mesh
}

function boundedBatch(scene,geometry,material,capacity,pad,shadow=true,receive=true){
  const mesh=batch(scene,geometry,material,capacity,shadow,receive,true)
  mesh.boundingSphere=new T.Sphere()
  mesh.frustumCulled=true
  return {mesh,capacity,pad,minX:0,maxX:0,minY:0,maxY:0,minZ:0,maxZ:0}
}

function resetBatch(b){
  b.mesh.count=0
  b.minX=b.minY=b.minZ=Infinity
  b.maxX=b.maxY=b.maxZ=-Infinity
}

function pushItem(b,item,heightSpan=0){
  const mesh=b.mesh,idx=mesh.count
  if(idx>=b.capacity)return
  mesh.count=idx+1
  const m=mesh.instanceMatrix.array,o=idx*16
  m[o]=item.ca;m[o+1]=0;m[o+2]=-item.sa;m[o+3]=0
  m[o+4]=0;m[o+5]=item.h;m[o+6]=0;m[o+7]=0
  m[o+8]=item.sa;m[o+9]=0;m[o+10]=item.ca;m[o+11]=0
  m[o+12]=item.x;m[o+13]=item.y;m[o+14]=item.z;m[o+15]=1
  const col=mesh.instanceColor.array,c=idx*3
  col[c]=item.r;col[c+1]=item.g;col[c+2]=item.b
  const x=item.x,y=item.y,z=item.z
  if(x<b.minX)b.minX=x
  if(x>b.maxX)b.maxX=x
  if(y<b.minY)b.minY=y
  const top=y+heightSpan
  if(top>b.maxY)b.maxY=top
  if(z<b.minZ)b.minZ=z
  if(z>b.maxZ)b.maxZ=z
}

function flushBounded(b){
  const mesh=b.mesh,count=mesh.count
  mesh.visible=count>0
  if(count===0)return
  const cx=(b.minX+b.maxX)*.5,cy=(b.minY+b.maxY)*.5,cz=(b.minZ+b.maxZ)*.5
  const dx=b.maxX-cx,dy=b.maxY-cy,dz=b.maxZ-cz
  mesh.boundingSphere.center.set(cx,cy,cz)
  mesh.boundingSphere.radius=sqrt(dx*dx+dy*dy+dz*dz)+b.pad
  const im=mesh.instanceMatrix
  im.clearUpdateRanges()
  im.addUpdateRange(0,16*count)
  im.needsUpdate=true
  const ic=mesh.instanceColor
  ic.clearUpdateRanges()
  ic.addUpdateRange(0,3*count)
  ic.needsUpdate=true
}

// Sparse 32 m buckets keep swaps local, even while crossing the whole map.
const key=(x,z)=>(x+128)*256+z
const key16=(i,j)=>((i+256)<<9)|(j+256)
const key8=(i,j)=>((i+512)<<10)|(j+512)
function registerTree(trunks,items,grid,group,tree,a,color,dry){
  const {x,y,z,h,type,width:w}=tree
  tree.treeId??=trunks.length
  tree.felled=false
  trunks[tree.treeId]=tree
  const item={x,y,z,h:h*.05,w,a,ca:cos(a)*w,sa:sin(a)*w,type,id:group.length,treeId:tree.treeId,
    r:color*(.87+dry*.32),g:color,b:color*(1.14-dry*.23)}
  items[tree.treeId]=item
  group.push(item)
  const k=key(floor(x/32),floor(z/32))
  let cell=grid.get(k)
  if(!cell){cell=[];grid.set(k,cell)}
  cell.push(item)
}
// The original birch stands determine trunk radius, which changes rejection
// sampling and every saved tree ID after it. Keep the stand survey fixed
// while letting either species accumulate snow in the current climate.
function birchStand(x,z){
  const d=Math.min(x-316-10*sin(z*.041)-4*sin(z*.114),z+248+10*sin(x*.065),309-z+11*sin(x*.051))
  const t=Math.max(0,Math.min(1,d/68))
  return t*t*(3-2*t)<.35
}
function siteTrees(land){
  const rng=random(163816),trunks=[],items=[],groups=new Map(),grid=new Map()
  const survey=land.treeSurvey??land,vacant=[],displaced=[]
  for(let i=-92;i<=92;i++)for(let j=-92;j<=92;j++){
    const x=(i+rng()*.97)*6.2,z=(j+rng()*.97)*6.2
    if(rng()>(land.treeDensity?.(x,z)??.73)){
      if(land.treeSurvey)vacant.push({x,z})
      continue
    }
    const y=survey.height(x,z)
    const deciduous=rng()<(y<10?.42:.11+.1*sin(x*.027)*sin(z*.033))
    const birch=deciduous&&birchStand(x,z)
    const type=deciduous?(birch?4:2):floor(rng()*4)
    const young=rng()<.24
    const h=young?3.8+rng()*8.7:13.2+rng()*14+2*cos(x*.023+z*.031)
    const w=h*.05*(.73+rng()*.49)*(young?1.43:1)
    const r=w*(birch?.19:.28)
    if(!survey.allowTree(x,z,r))continue
    const a=tau*rng(),color=.78+rng()*.39,dry=rng()
    // Keep the crown envelope clear along the unsteered final approach.
    // Sample all tree properties first so the rest of the valley stays put.
    const approach=Math.hypot(Math.max(0,Math.abs(x)-9.6),Math.max(-38-z,z-72,0))
    if(approach<1.5+w*4.8&&y+h>17+Math.max(0,z)*.46)continue
    if(land.treeSurvey&&!land.allowTree(x,z,r)){
      displaced.push({treeId:trunks.length++,x,z,h,w,r,birch,type,a,color,dry})
    }else add(x,land.height(x,z),z,h,w,r,birch,type,a,color,dry)
  }
  // Saves, bullets and harvest progress all index a dense trunk array.
  // Move only the displaced IDs to the nearest unused planting cells,
  // without rerolling any species, consuming RNG, or leaving ghost colliders.
  for(const tree of displaced){
    let best=Infinity,slot=-1
    for(let j=0;j<vacant.length;j++){
      const p=vacant[j],d=(tree.x-p.x)**2+(tree.z-p.z)**2
      if(d<best&&land.allowTree(p.x,p.z,tree.r)){best=d;slot=j}
    }
    const {x,z}=vacant[slot]
    vacant[slot]=vacant.at(-1);vacant.pop()
    add(x,land.height(x,z),z,tree.h,tree.w,tree.r,tree.birch,tree.type,tree.a,tree.color,tree.dry,tree.treeId)
  }
  // Leave room for porches, sidewalks and parked cars. These planted
  // spruces use the forest meshes, collision and seasonal materials.
  for(const [x,z,h] of [[409,35,15],[403,38,8],[412,28,10],[481,111,8],[484,108,13],[490,106,7],
    [394,51,12],[396,62,9],[411,80,7],[396,94,13],[497,80,11],[494,94,8],[498,50,14],[494,63,10],
    [425,21,11],[438,23,8],[467,20,13],[426,123,9],[454,122,7],[468,120,12]]){
    const w=h*.057
    add(x,land.height(x,z),z,h,w,w*.28,false,floor(rng()*4),tau*rng(),.82+.32*rng(),rng())
  }
  function add(x,y,z,h,w,r,birch,type,a,color,dry,treeId=trunks.length){
    const chunk=key(floor(x/224),floor(z/224))
    let group=groups.get(chunk)
    if(!group){group=[];groups.set(chunk,group)}
    registerTree(trunks,items,grid,group,{x,y,z,h,r,birch,type,width:w,treeId},a,color,dry)
  }
  return {trunks,items,groups,grid}
}

const emptyTile={all:[],grass:[],fern:[],sticks:[],shrub:[]}
function floorTile(land,i,j){
  const vals=land.values
  if(vals){
    const cells=side-1
    const sx0=Math.max(0,Math.min(cells,floor((i*16+span)*.5)))
    const sx1=Math.max(0,Math.min(cells,Math.ceil(((i+1)*16+span)*.5)+1))
    const sz0=Math.max(0,Math.min(cells,floor((j*16+span)*.5)))
    const sz1=Math.max(0,Math.min(cells,Math.ceil(((j+1)*16+span)*.5)+1))
    let aboveWater=false
    for(let sz=sz0;sz<=sz1&&!aboveWater;sz++){
      const row=sz*side
      for(let sx=sx0;sx<=sx1;sx++){
        if(vals[row+sx]>=1.3){aboveWater=true;break}
      }
    }
    if(!aboveWater)return emptyTile
  }
  const rng=random(173011^Math.imul(i,73856093)^Math.imul(j,19349663))
  const all=[],grass=[],fern=[],sticks=[],shrub=[]
  const lists={grass,fern,sticks,shrub}
  const grassY=land.grassY
  for(const [id,count] of [['grass',1190],['fern',37],['sticks',11],['shrub',10]]){
    const bucket=lists[id]
    for(let k=0;k<count;k++){
      const x=(i+rng())*16,z=(j+rng())*16
      const patch=.68+.22*cos(x*1.37+z*.5)+.31*sin(z*.34-x*.26)+.26*cos(z*.89+x*1.48)
      if(rng()>patch)continue
      let y
      if(grassY){
        y=grassY(x,z)
        if(Number.isNaN(y))continue
      }else{
        if(!land.allowGrass(x,z))continue
        y=land.height(x,z)
      }
      const cold=snowCover(x,z)
      if(cold>0&&rng()<cold*(id==='sticks'?.52:id==='shrub'?.73:.996))continue
      y-=cold*.09
      const a=tau*rng(),bright=.62+rng()*.52,gold=rng()
      const size=id==='shrub'?.55+1.18*rng():id==='sticks'?.41+rng():.47+.84*rng()
      const item={x,y,z,w:size,h:size*(.72+rng()*.5)*(1-.35*cold),a,ca:cos(a)*size,sa:sin(a)*size,id,
        r:bright*(.94+gold*.47),g:bright,b:bright*(1.06-gold*.47)}
      all.push(item)
      bucket.push(item)
    }
  }
  return all.length?{all,grass,fern,sticks,shrub}:emptyTile
}

export async function createForest(scene,land){
  const textures=maps()
  const farMap=new T.TextureLoader().loadAsync(standsUrl)
  const {trunks,items,groups,grid}=siteTrees(land)
  const clock={value:0},far=await farMap
  far.colorSpace=T.SRGBColorSpace
  const extent={value:33}
  const wind={value:0},transmission={value:.09}
  const {wood,foliage,undergrowth,blades}=materials(await textures,clock,extent,wind,transmission)
  const distant=new T.MeshBasicMaterial({map:far,alphaTest:.31,alphaToCoverage:true,side:T.DoubleSide})
  const depth=new T.MeshDepthMaterial({map:far,alphaTest:.31,side:T.DoubleSide,depthPacking:T.RGBADepthPacking})
  for(const mat of [depth,distant])mat.onBeforeCompile=s=>{
    s.vertexShader='attribute float kind;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv.x+=kind*.2;')
    if(mat===depth)return
    // Retire each edge-on view before it turns into a dark vertical line.
    // This also brings the overhead crowns in gradually during the descent.
    const link='varying float axisCoverage,iceLoad;\n'
    s.vertexShader=link+snowSampler(s.uniforms)+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      iceLoad=snowAt(instanceMatrix[3].xz)*smoothstep(.7,7.,position.y);
      int axis=gl_VertexID/4;
      vec3 toEye=normalize(cameraPosition-instanceMatrix[3].xyz);
      vec3 normalAxis=axis==0?instanceMatrix[2].xyz:
                     axis==1?instanceMatrix[0].xyz:instanceMatrix[1].xyz;
      float angle=dot(normalize(normalAxis),toEye);
      axisCoverage=axis==2?smoothstep(.18,.61,angle):smoothstep(.09,.46,abs(angle));
      if(axisCoverage<.01)transformed=vec3(0.);
    `)
    s.fragmentShader=link+s.fragmentShader.replace('#include <alphatest_fragment>',`
      float edge=1.-axisCoverage*.69;
      diffuseColor.a=smoothstep(edge,edge+max(.02,fwidth(diffuseColor.a)),diffuseColor.a);
      if(diffuseColor.a<=0.)discard;
      float needles=smoothstep(.008,.103,diffuseColor.g);
      diffuseColor.rgb+=diffuse*vec3(.27,.32,.38)*iceLoad*(.22+.78*needles);
    `)
  }
  const stands=[]
  function makeStand(group){
    const len=group.length
    const geo=standGeometry(0)
    const kinds=new Float32Array(len)
    for(let i=0;i<len;i++)kinds[i]=group[i].type
    geo.setAttribute('kind',new T.InstancedBufferAttribute(kinds,1))
    const stand=batch(scene,geo,distant,len,true,false,false)
    stand.userData.shotStand=true
    const mArr=stand.instanceMatrix.array,cArr=stand.instanceColor.array
    for(let i=0;i<len;i++){
      const item=group[i]
      item.stand=stand
      const o=i*16
      mArr[o]=item.ca;mArr[o+1]=0;mArr[o+2]=-item.sa;mArr[o+3]=0
      mArr[o+4]=0;mArr[o+5]=item.h;mArr[o+6]=0;mArr[o+7]=0
      mArr[o+8]=item.sa;mArr[o+9]=0;mArr[o+10]=item.ca;mArr[o+11]=0
      mArr[o+12]=item.x;mArr[o+13]=item.y;mArr[o+14]=item.z;mArr[o+15]=1
      const c=i*3
      cArr[c]=item.r;cArr[c+1]=item.g;cArr[c+2]=item.b
    }
    stand.count=len
    stand.instanceMatrix.needsUpdate=true
    stand.instanceColor.needsUpdate=true
    stand.computeBoundingSphere()
    stand.frustumCulled=true
    stand.customDepthMaterial=depth
    stand.renderOrder=4
    stands.push(stand)
  }
  for(const group of groups.values())makeStand(group)
  // Town trees are authored after terrain baking. Append to the same LOD
  // and cutting system without consuming any of the planting RNG stream.
  function plantStreet(trees){
    if(!trees.length)return
    const group=[]
    for(const t of trees){
      t.type=t.kind;t.width=t.h*.05;t.birch=t.kind===4;t.surface='bark'
      registerTree(trunks,items,grid,group,t,group.length*2.474,.96,.51)
    }
    makeStand(group)
    q=null
  }
  const ring=Array.from({length:5},(_,type)=>{
    const g=treeGeometry(type)
    const trunk=boundedBatch(scene,g.wood,wood,260,8)
    trunk.mesh.userData.shotSurface='bark'
    trunk.mesh.userData.shotType=type
    trunk.mesh.userData.treeIds=new Uint32Array(trunk.capacity)
    const crown=boundedBatch(scene,g.leaves,foliage,260,8)
    trunk.mesh.renderOrder=1
    crown.mesh.renderOrder=3
    return {trunk,crown}
  })
  const shapes=floorGeometry()
  const reflectHide=(scene.userData.reflectHide??=[])
  const mirrorHide=(scene.userData.mirrorHide??=[])
  // Spatial LRU pools for dense floor foliage: tight per-chunk bounding spheres
  // frustum-cull ~65-75% of offscreen grass/blades AND eliminate full-buffer GPU
  // rebuilds on every 4-8 m step. Both shaders already distance-fade per instance.
  function chunkPool(geometry,material,slots,capacity,pad,hideReflect){
    const pool=[],byKey=new Map(),needed=new Set()
    let stamp=0
    for(let i=0;i<slots;i++){
      const b=boundedBatch(scene,geometry,material,capacity,pad,false,true)
      b.mesh.renderOrder=2
      b.mesh.visible=false
      b.key=null;b.used=0
      mirrorHide.push(b.mesh)
      if(hideReflect)reflectHide.push(b.mesh)
      pool.push(b)
    }
    function hideAll(){
      for(let i=0;i<pool.length;i++)pool[i].mesh.visible=false
    }
    function acquire(k,fill){
      let b=byKey.get(k)
      if(b){
        b.used=++stamp
        b.mesh.visible=b.mesh.count>0
        return b
      }
      // Pick the oldest slot not needed this frame.
      let victim=null,oldest=Infinity
      for(let i=0;i<pool.length;i++){
        const c=pool[i]
        if(c.key!==null&&needed.has(c.key))continue
        if(c.used<oldest){oldest=c.used;victim=c}
      }
      if(!victim)return null
      if(victim.key!==null)byKey.delete(victim.key)
      resetBatch(victim)
      fill(victim)
      flushBounded(victim)
      victim.key=k;victim.used=++stamp
      byKey.set(k,victim)
      return victim
    }
    function endFrame(){
      for(let i=0;i<pool.length;i++){
        const c=pool[i]
        if(c.key===null||!needed.has(c.key))c.mesh.visible=false
      }
      needed.clear()
    }
    function invalidate(k){
      const old=byKey.get(k)
      if(!old)return
      old.mesh.visible=false
      old.key=null
      old.used=0
      byKey.delete(k)
    }
    return {needed,acquire,endFrame,hideAll,invalidate}
  }
  const grassPool=chunkPool(shapes.grass,undergrowth,48,1200,2,true)
  const bladesPool=chunkPool(shapes.blades,blades,28,400,1.5,true)
  const fernBatch=boundedBatch(scene,shapes.fern,undergrowth,1200,2,false,true)
  const shrubBatch=boundedBatch(scene,shapes.shrub,undergrowth,550,2.8,true,true)
  const sticksBatch=boundedBatch(scene,shapes.sticks,wood,800,2,false,true)
  sticksBatch.mesh.userData.shotSurface='wood'
  const mainFloorBatches=[fernBatch,shrubBatch,sticksBatch]
  for(const b of mainFloorBatches)b.mesh.renderOrder=2
  reflectHide.push(fernBatch.mesh,sticksBatch.mesh)
  mirrorHide.push(fernBatch.mesh,shrubBatch.mesh,sticksBatch.mesh)

  let q=null,cx,cz,cy,bx,bz,by,near=new Set(),nextNear=new Set()
  const dirtyStands=new Map()
  const tileCache=new Map(),activeTiles=new Map(),coverMap=new Map()
  let coverVersion=0
  const MAX_CACHE=160
  // A deck clears the plants that would poke through its planks. Keep
  // the original samples to restore exactly the same plants on demolition.
  // The mask is evaluated once per dirty 16 m tile, never per frame.
  function cover(p,active){
    const radius=3.6
    for(let i=floor((p.x-radius)/16);i<=floor((p.x+radius)/16);i++)
    for(let j=floor((p.z-radius)/16);j<=floor((p.z+radius)/16);j++){
      const k=key(i,j)
      let list=coverMap.get(k)
      if(active){
        if(list?.has(p.id))continue
        if(!list)coverMap.set(k,list=new Map())
        list.set(p.id,p)
      }else{
        if(!list?.delete(p.id))continue
        if(!list.size)coverMap.delete(k)
      }
      coverVersion++
      const cached=tileCache.get(k)
      if(cached)cached.tile=null
      if(activeTiles.delete(k))q=null
      grassPool.invalidate(key16(i,j))
      for(let a=0;a<2;a++)for(let b=0;b<2;b++)bladesPool.invalidate(key8(i*2+a,j*2+b))
    }
  }
  function covered(x,y,z,pad){
    const mask=coverMap.get(key(floor(x/16),floor(z/16)))
    if(mask)for(const p of mask.values()){
      if(p.y>=y-.28&&p.y<y+2.25&&Math.abs(x-p.x)<1.5+pad&&Math.abs(z-p.z)<1.5+pad)return true
    }
    return false
  }
  function beneath(raw){
    const out={all:[],grass:[],fern:[],shrub:[],sticks:[]}
    for(const o of raw.all){
      const pad=o.w*(o.id==='shrub'?1.08:o.id==='sticks'?.81:o.id==='fern'?.75:.47)
      if(covered(o.x,o.y,o.z,pad))continue
      out.all.push(o);out[o.id].push(o)
    }
    return out
  }
  function getTile(k,i,j){
    let entry=tileCache.get(k)
    if(entry)tileCache.delete(k)
    else entry={raw:floorTile(land,i,j)}
    tileCache.set(k,entry)
    if(tileCache.size>MAX_CACHE)tileCache.delete(tileCache.keys().next().value)
    return entry.tile??=coverMap.has(k)?beneath(entry.raw):entry.raw
  }
  function markStand(stand,id){
    const span=dirtyStands.get(stand)
    if(!span)dirtyStands.set(stand,[id,id])
    else{
      if(id<span[0])span[0]=id
      if(id>span[1])span[1]=id
    }
  }
  // The close LOD is repacked as the camera moves. The distant LOD keeps
  // its original slots. Invalidate both, including edits outside the ring.
  const falling=new Map(),pivot=new T.Vector3(),bend=new T.Matrix4()
  function setFelled(tree,felled,yaw){
    const item=items[tree.treeId],stand=item.stand
    tree.felled=felled
    stand.setMatrixAt(item.id,felled||near.has(item)?absent:set(item))
    markStand(stand,item.id)
    if(felled&&near.has(item)&&Number.isFinite(yaw))falling.set(item,{start:clock.value,yaw})
    else falling.delete(item)
    q=null
  }
  // Reuse both close-range instance buffers for the short fall. Timber
  // pitches away from the cut, rotating around the top of the stump.
  function fall(time){
    for(const [item,f] of falling){
      const t=(time-f.start)/1.16
      if(t>=1||t<0){falling.delete(item);continue}
      const pair=ring[item.type],u=Math.min(1,t/.86)
      const angle=1.56*(.16*u+.84*u*u)
      const sink=Math.max(0,t-.8)**2*86
      pivot.set(-cos(f.yaw),0,sin(f.yaw))
      bend.makeRotationAxis(pivot,angle)
      set(item).setPosition(0,-.32,0).premultiply(bend)
      const p=matrix.elements
      p[12]+=item.x;p[13]+=item.y+.32-sink;p[14]+=item.z
      for(const batch of [pair.trunk,pair.crown]){
        const id=batch.mesh.count
        if(id>=batch.capacity)continue
        pushItem(batch,item,item.h*20)
        batch.mesh.setMatrixAt(id,matrix)
        if(batch===pair.trunk)batch.mesh.userData.treeIds[id]=item.treeId
        const reach=item.h*20*sin(angle)
        batch.minX=Math.min(batch.minX,item.x-reach*sin(f.yaw))
        batch.maxX=Math.max(batch.maxX,item.x-reach*sin(f.yaw))
        batch.minZ=Math.min(batch.minZ,item.z-reach*cos(f.yaw))
        batch.maxZ=Math.max(batch.maxZ,item.z-reach*cos(f.yaw))
      }
    }
  }
  function updateGrass(x,z,y,quality){
    const range=quality==='ultra'?46:quality==='fast'?22:33
    if(y-land.height(x,z)>=range+14){
      grassPool.hideAll()
      return
    }
    // 2 m snap keeps max eye offset <= 1.414 m, so effR = (range - 3.9) + 1.45
    // covers the undergrowth shader cutoff tightly using 16 m tiles (1:1 with tileCache).
    const r=range-2.45,r2=r*r
    const i0=floor((x-r)/16),i1=floor((x+r)/16)
    const j0=floor((z-r)/16),j1=floor((z+r)/16)
    for(let i=i0;i<=i1;i++)
    for(let j=j0;j<=j1;j++){
      const minX=i*16,maxX=minX+16,minZ=j*16,maxZ=minZ+16
      const dx=x<minX?minX-x:x>maxX?x-maxX:0
      const dz=z<minZ?minZ-z:z>maxZ?z-maxZ:0
      if(dx*dx+dz*dz>=r2)continue
      const tk=key(i,j),tile=activeTiles.get(tk)??getTile(tk,i,j)
      if(!tile.grass.length)continue
      grassPool.needed.add(key16(i,j))
    }
    for(const gk of grassPool.needed){
      const ti=(gk>>9)-256,tj=(gk&511)-256
      grassPool.acquire(gk,slot=>{
        const tk=key(ti,tj),tile=activeTiles.get(tk)??getTile(tk,ti,tj)
        const gList=tile.grass
        for(let n=0;n<gList.length;n++)pushItem(slot,gList[n],1)
      })
    }
    grassPool.endFrame()
  }
  function updateBlades(x,z,y,quality){
    if(quality==='fast'||y-land.height(x,z)>=29){
      bladesPool.hideAll()
      return
    }
    // 2 m snap keeps max eye offset <= 1.414 m, so r = 12.05 + 1.45 = 13.5 m
    // covers the 12.05 m blades shader cutoff tightly using 8 m sub-tiles.
    const r=13.5,r2Max=r*r
    const i0=floor((x-r)/8),i1=floor((x+r)/8)
    const j0=floor((z-r)/8),j1=floor((z+r)/8)
    for(let i=i0;i<=i1;i++)
    for(let j=j0;j<=j1;j++){
      const minX=i*8,maxX=minX+8,minZ=j*8,maxZ=minZ+8
      const dx=x<minX?minX-x:x>maxX?x-maxX:0
      const dz=z<minZ?minZ-z:z>maxZ?z-maxZ:0
      if(dx*dx+dz*dz>=r2Max)continue
      const ti=i>>1,tj=j>>1,tk=key(ti,tj)
      const tile=activeTiles.get(tk)??getTile(tk,ti,tj)
      if(!tile.grass.length)continue
      bladesPool.needed.add(key8(i,j))
    }
    for(const bk of bladesPool.needed){
      const bi=(bk>>10)-512,bj=(bk&1023)-512
      bladesPool.acquire(bk,slot=>{
        const ti=bi>>1,tj=bj>>1,tk=key(ti,tj)
        const tile=activeTiles.get(tk)??getTile(tk,ti,tj)
        const gList=tile.grass
        const minX=bi*8,maxX=minX+8,minZ=bj*8,maxZ=minZ+8
        for(let n=0;n<gList.length;n++){
          const item=gList[n]
          if(item.x>=minX&&item.x<maxX&&item.z>=minZ&&item.z<maxZ)pushItem(slot,item,.6)
        }
      })
    }
    bladesPool.endFrame()
  }
  function update(camera,time,quality='high'){
    clock.value=time
    const px=camera.position.x,py=camera.position.y,pz=camera.position.z
    const x=Math.round(px/8)*8,z=Math.round(pz/8)*8,y=Math.round(py/8)*8
    const nx=Math.round(px/2)*2,nz=Math.round(pz/2)*2,ny=Math.round(py/2)*2
    const coarseMoved=x!==cx||z!==cz||quality!==q||y!==cy
    if(!coarseMoved&&!falling.size){
      if(nx!==bx||nz!==bz||ny!==by){
        bx=nx;bz=nz;by=ny
        updateGrass(nx,nz,ny,quality)
        updateBlades(nx,nz,ny,quality)
      }
      return
    }
    q=quality;cx=x;cz=z;cy=y;bx=nx;bz=nz;by=ny
    const radius=q==='ultra'?57:q==='fast'?26:39,r2Max=radius*radius
    nextNear.clear()
    for(let t=0;t<5;t++){resetBatch(ring[t].trunk);resetBatch(ring[t].crown)}
    for(let i=floor((x-radius)/32);i<=floor((x+radius)/32);i++)
    for(let j=floor((z-radius)/32);j<=floor((z+radius)/32);j++){
      const cell=grid.get(key(i,j))
      if(!cell)continue
      for(let idx=0;idx<cell.length;idx++){
        const item=cell[idx]
        if(trunks[item.treeId].felled)continue
        const dy=Math.max(0,y-item.y-15)
        const dx=x-item.x,dz=z-item.z
        if(dx*dx+dz*dz+dy*dy>r2Max)continue
        const pair=ring[item.type],stand=item.stand
        nextNear.add(item)
        if(!near.has(item)){
          stand.setMatrixAt(item.id,absent)
          markStand(stand,item.id)
        }
        const treeH=item.h*20
        pair.trunk.mesh.userData.treeIds[pair.trunk.mesh.count]=item.treeId
        pushItem(pair.trunk,item,treeH)
        pushItem(pair.crown,item,treeH)
      }
    }
    for(const item of near){
      if(nextNear.has(item)||trunks[item.treeId].felled)continue
      const stand=item.stand
      stand.setMatrixAt(item.id,set(item))
      markStand(stand,item.id)
    }
    for(const [stand,bounds] of dirtyStands){
      const im=stand.instanceMatrix
      im.clearUpdateRanges()
      im.addUpdateRange(bounds[0]*16,(bounds[1]-bounds[0]+1)*16)
      im.needsUpdate=true
    }
    dirtyStands.clear()
    const swap=near;near=nextNear;nextNear=swap
    if(falling.size)fall(time)
    for(let t=0;t<5;t++){
      flushBounded(ring[t].trunk);flushBounded(ring[t].crown)
    }
    if(!coarseMoved)return
    const height=py-land.height(x,z)
    const drawCount=height>24?18:12
    for(let i=0;i<stands.length;i++){
      const stand=stands[i],bs=stand.boundingSphere
      const dx=x-bs.center.x,dz=z-bs.center.z,lim=bs.radius+1150
      stand.visible=dx*dx+dz*dz<lim*lim
      // The horizontal slice is only useful when seen from the air.
      stand.geometry.setDrawRange(0,drawCount)
    }
    activeTiles.clear()
    for(let i=0;i<mainFloorBatches.length;i++)resetBatch(mainFloorBatches[i])
    const range=q==='ultra'?46:q==='fast'?22:33,range2=range*range
    extent.value=range
    if(y-land.height(x,z)<range+14){
      const i0=floor((x-range)/16),i1=floor((x+range)/16)
      const j0=floor((z-range)/16),j1=floor((z+range)/16)
      for(let i=i0;i<=i1;i++)
      for(let j=j0;j<=j1;j++){
        const k=key(i,j)
        const tile=getTile(k,i,j)
        activeTiles.set(k,tile)
        const fList=tile.fern
        for(let n=0;n<fList.length;n++){
          const item=fList[n],dx=item.x-x,dz=item.z-z
          if(dx*dx+dz*dz>range2)continue
          pushItem(fernBatch,item,.8)
        }
        const sList=tile.shrub
        for(let n=0;n<sList.length;n++){
          const item=sList[n],dx=item.x-x,dz=item.z-z
          if(dx*dx+dz*dz>range2)continue
          pushItem(shrubBatch,item,1.2)
        }
        const tList=tile.sticks
        for(let n=0;n<tList.length;n++){
          const item=tList[n],dx=item.x-x,dz=item.z-z
          if(dx*dx+dz*dz>range2)continue
          pushItem(sticksBatch,item,.3)
        }
      }
    }
    for(let i=0;i<mainFloorBatches.length;i++)flushBounded(mainFloorBatches[i])
    updateGrass(nx,nz,ny,quality)
    updateBlades(nx,nz,ny,quality)
  }
  // Share the resident foliage with vehicle audio. Querying a silent or
  // distant tile should never allocate new geometry or advance the seed.
  const groundAt=(x,z)=>activeTiles.get(key(floor(x/16),floor(z/16)))?.all
  return {update,trunks,setFelled,plantStreet,cover,covered,get coverVersion(){return coverVersion},
    crowns:far.image,groundAt,distant,wind,transmission}
}
