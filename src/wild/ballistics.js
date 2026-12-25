import * as T from 'three'
import {asphalt} from './land.js'

const RANGE=345

// Faces in a merged post, building, terrain tile or trunk are already
// clustered by part. Bound contiguous spans without reordering the index
// buffer so the returned face index still identifies the rendered triangle.
function indexGeometry(geometry){
  const {index,attributes:{position}}=geometry
  const point=new T.Vector3()
  function split(first,end){
    const box=new T.Box3()
    if(end-first<=3*32){
      for(let i=first;i<end;i++){
        box.expandByPoint(point.fromBufferAttribute(position,index?index.getX(i):i))
      }
      return {box,first,end}
    }
    const mid=first+3*Math.floor((end-first)/6)
    const left=split(first,mid),right=split(mid,end)
    return {box:box.copy(left.box).union(right.box),left,right}
  }
  // Ignore LOD skirts along tile seams. They extend below the ground.
  const faces=geometry.userData.surfaceFaces
  return split(0,faces===undefined?(index||position).count:3*faces)
}

function visible(mesh){
  for(let o=mesh;o;o=o.parent)if(!o.visible)return false
  return true
}

export function createBallistics(scene,land,space,forest){
  // The walking grid contains cylinders for sliding past obstacles. Only
  // actual surface geometry is eligible for impacts, never those cylinders.
  const targets=[],stands=[],trees=[],indices=new WeakMap(),masks=new WeakMap(),geoBound=new WeakMap()
  function register(o,surface,dynamic=false){
    surface=o.userData.shotSurface??surface
    if(o.isMesh){
      if(o.userData.shotStand)stands.push(o)
      if(o.userData.shotType!==undefined)trees[o.userData.shotType]=o
      if(surface){
        let stat=!dynamic&&!o.isInstancedMesh
        for(let p=o;p&&stat;p=p.parent)if(p.matrixAutoUpdate||p.userData.vehicle)stat=false
        targets.push({mesh:o,surface,stat,sphere:null})
      }
    }
    for(const child of o.children)register(child,surface,dynamic)
  }
  register(scene)
  function boundOf(geo){
    let b=geoBound.get(geo)
    if(b===undefined){
      if(!geo.boundingSphere)geo.computeBoundingSphere()
      const s=geo.boundingSphere
      b=s.radius+Math.hypot(s.center.x,s.center.y,s.center.z)
      geoBound.set(geo,b)
    }
    return b
  }
  function isPureTranslation(e){
    return e[0]===1&&e[5]===1&&e[10]===1&&e[1]===0&&e[2]===0&&e[4]===0&&e[6]===0&&e[8]===0&&e[9]===0
  }
  const ray=new T.Ray(),local=new T.Ray(),bounds=new T.Sphere()
  const inverse=new T.Matrix4(),matrix=new T.Matrix4(),normalMatrix=new T.Matrix3()
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),contact=new T.Vector3()
  const point=new T.Vector3(),weights=new T.Vector3(),uv=new T.Vector2()
  let best,hit

  // Canvas cutouts on camouflage netting and painted signs must not turn
  // their transparent areas into floating rectangular targets.
  function opaque(material,geometry,i,j,k){
    const {map,alphaTest}=material
    if(!alphaTest||!map?.image?.getContext||!geometry.attributes.uv)return true
    const {width,height}=map.image
    let mask=masks.get(map)
    if(!mask){
      const rgba=map.image.getContext('2d').getImageData(0,0,width,height).data
      mask=new Uint8Array(width*height)
      for(let p=0;p<mask.length;p++)mask[p]=rgba[p*4+3]
      masks.set(map,mask)
    }
    T.Triangle.getBarycoord(contact,a,b,c,weights)
    T.Triangle.getInterpolatedAttribute(geometry.attributes.uv,i,j,k,weights,uv)
    if(map.matrixAutoUpdate)map.updateMatrix()
    map.transformUv(uv)
    const x=Math.min(width-1,Math.floor(uv.x*width)),y=Math.min(height-1,Math.floor(uv.y*height))
    return mask[y*width+x]*material.opacity>=alphaTest*255
  }

  function visit(node,mesh,surface,world,id,distant){
    if(!local.intersectsBox(node.box))return
    if(node.left){
      visit(node.left,mesh,surface,world,id,distant)
      visit(node.right,mesh,surface,world,id,distant)
      return
    }
    const {geometry,material}=mesh
    const {index,attributes:{position},drawRange}=geometry
    const start=Math.max(node.first,drawRange.start)
    const end=Math.min(node.end,drawRange.start+drawRange.count)
    for(let f=start;f<end;f+=3){
      const i=index?index.getX(f):f,j=index?index.getX(f+1):f+1,k=index?index.getX(f+2):f+2
      a.fromBufferAttribute(position,i)
      b.fromBufferAttribute(position,j)
      c.fromBufferAttribute(position,k)
      const back=material.side===T.BackSide
      if(!local.intersectTriangle(back?c:a,b,back?a:c,material.side!==T.DoubleSide,contact))continue
      point.copy(contact).applyMatrix4(world)
      const distance=point.distanceTo(ray.origin)
      if(distance<.001||distance>=best||!opaque(material,geometry,i,j,k))continue
      const normal=T.Triangle.getNormal(a,b,c,new T.Vector3()).applyNormalMatrix(normalMatrix.getNormalMatrix(world))
      if(normal.dot(ray.direction)>0)normal.negate()
      // A remote stand is drawn as cutouts. Return a stable copy of the
      // underlying bark transform, so a mark still fits after walking closer.
      let target=mesh
      if(distant){
        target=new T.Mesh(geometry,material)
        target.matrixWorld.copy(world)
      }
      best=distance
      hit={x:point.x,y:point.y,z:point.z,normal,distance,surface,object:target,mesh:target,instanceId:id,faceIndex:f/3}
    }
  }

  function reachableSphere(s){
    return s.radius>0&&ray.origin.distanceToSquared(s.center)<(best+s.radius)**2&&ray.intersectsSphere(s)
  }
  function reachable(sphere,world){
    bounds.copy(sphere).applyMatrix4(world)
    return reachableSphere(bounds)
  }

  function traceMesh(mesh,surface,world,id,distant=false,cachedSphere=null){
    const geo=mesh.geometry
    if(cachedSphere){
      if(!reachableSphere(cachedSphere))return
    }else{
      if(!geo.boundingSphere)geo.computeBoundingSphere()
      if(!reachable(geo.boundingSphere,world))return
    }
    local.copy(ray).applyMatrix4(inverse.copy(world).invert())
    if(!geo.boundingBox)geo.computeBoundingBox()
    if(!local.intersectsBox(geo.boundingBox))return
    if(!indices.has(geo))indices.set(geo,indexGeometry(geo))
    visit(indices.get(geo),mesh,surface,world,id,distant)
  }

  function trace(origin,axis){
    best=RANGE;hit=null
    ray.origin.copy(origin);ray.direction.copy(axis).normalize()
    if(ray.direction.lengthSq()===0)return null
    const ox=ray.origin.x,oy=ray.origin.y,oz=ray.origin.z
    const rx=ray.direction.x,ry=ray.direction.y,rz=ray.direction.z
    for(const entry of targets){
      const {mesh,surface}=entry
      if(!visible(mesh)||!mesh.material.visible)continue
      if(surface==='water'){
        const distance=-origin.y/ray.direction.y
        if(distance>.001&&distance<best){
          ray.at(distance,point)
          best=distance
          hit={x:point.x,y:0,z:point.z,normal:new T.Vector3(0,Math.sign(origin.y),0),surface,distance,object:mesh,mesh}
        }
        continue
      }
      if(entry.stat){
        if(!entry.sphere||mesh.matrixWorldNeedsUpdate){
          mesh.updateWorldMatrix(true,false)
          if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere()
          entry.sphere=(entry.sphere??new T.Sphere()).copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld)
        }
        traceMesh(mesh,surface,mesh.matrixWorld,undefined,false,entry.sphere)
        continue
      }
      mesh.updateWorldMatrix(true,false)
      if(!mesh.isInstancedMesh)traceMesh(mesh,surface,mesh.matrixWorld)
      else{
        const arr=mesh.instanceMatrix.array,sm=mesh.matrixWorld.elements,fast=isPureTranslation(sm)
        const baseR=fast?boundOf(mesh.geometry):0,sx=sm[12],sy=sm[13],sz=sm[14]
        for(let i=0,off=0;i<mesh.count;i++,off+=16){
          if(fast){
            const s=Math.max(Math.abs(arr[off])+Math.abs(arr[off+1])+Math.abs(arr[off+2]),
              Math.abs(arr[off+4])+Math.abs(arr[off+5])+Math.abs(arr[off+6]),
              Math.abs(arr[off+8])+Math.abs(arr[off+9])+Math.abs(arr[off+10]))
            if(s===0)continue
            const r=baseR*s,dx=arr[off+12]+sx-ox,dy=arr[off+13]+sy-oy,dz=arr[off+14]+sz-oz
            const proj=dx*rx+dy*ry+dz*rz
            if(proj<-r||proj>best+r)continue
            const d2=dx*dx+dy*dy+dz*dz
            if(d2>(best+r)*(best+r)||d2-proj*proj>r*r)continue
          }
          mesh.getMatrixAt(i,matrix)
          traceMesh(mesh,surface,matrix.premultiply(mesh.matrixWorld),i)
        }
      }
    }
    // Reject whole 224 m forest blocks before visiting any stand. Zero
    // scale instances have been swapped out for foreground models above.
    for(const stand of stands){
      if(!visible(stand))continue
      stand.updateWorldMatrix(true,false)
      if(!stand.boundingSphere)stand.computeBoundingSphere()
      if(!reachable(stand.boundingSphere,stand.matrixWorld))continue
      const kind=stand.geometry.attributes.kind,arr=stand.instanceMatrix.array
      const sm=stand.matrixWorld.elements,fast=isPureTranslation(sm),sx=sm[12],sy=sm[13],sz=sm[14]
      const fixedType=stand.userData.standType
      for(let i=0,off=0;i<stand.count;i++,off+=16){
        const my=arr[off+5]
        if(my===0)continue
        const trunk=trees[fixedType??kind.getX(i)]
        if(!trunk)continue
        if(fast){
          const s=Math.max(Math.abs(arr[off])+Math.abs(arr[off+1])+Math.abs(arr[off+2]),
            Math.abs(arr[off+4])+Math.abs(my)+Math.abs(arr[off+6]),
            Math.abs(arr[off+8])+Math.abs(arr[off+9])+Math.abs(arr[off+10]))
          const r=boundOf(trunk.geometry)*s,dx=arr[off+12]+sx-ox,dy=arr[off+13]+sy-oy,dz=arr[off+14]+sz-oz
          const proj=dx*rx+dy*ry+dz*rz
          if(proj<-r||proj>best+r)continue
          const d2=dx*dx+dy*dy+dz*dz
          if(d2>(best+r)*(best+r)||d2-proj*proj>r*r)continue
        }
        stand.getMatrixAt(i,matrix)
        traceMesh(trunk,'bark',matrix.premultiply(stand.matrixWorld),undefined,true)
      }
    }
    if(hit?.surface==='soil'&&asphalt(hit.x,hit.z)>.5)hit.surface='stone'
    if(hit?.mesh){
      const meta=hit.mesh.userData
      // The near forest reuses instance slots as the player walks.
      if(meta.treeIds)hit.tree=forest?.trunks[meta.treeIds[hit.instanceId]]
      hit.build=meta.buildAt?.(hit.faceIndex)??meta.build
      if(hit.build)hit.surface=hit.build.tier===3?'metal':'wood'
    }
    for(let o=hit?.mesh;o;o=o.parent)if(o.userData.vehicle){hit.vehicle=true;break}
    return hit
  }
  trace.add=(mesh,surface)=>register(mesh,surface,true)
  trace.remove=root=>{
    const removed=new Set()
    root.traverse(o=>removed.add(o))
    for(let i=targets.length-1;i>=0;i--)if(removed.has(targets[i].mesh)){
      targets[i]=targets[targets.length-1];targets.pop()
    }
  }
  return trace
}
