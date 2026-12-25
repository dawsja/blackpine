import * as T from 'three'
import {kinds} from './particles.js'
import {snowCover} from './winter.js'
import {isAxe} from './inventory.js'

const {cos,sin,abs,min,max,hypot,atan2,PI}=Math
const clamp=x=>min(1,max(0,x))
const profiles={
  bark:{size:.104,rgb:[160,111,68],fiber:1},
  wood:{size:.088,rgb:[192,148,99],fiber:.68},
  metal:{size:.072,rgb:[172,175,178]},
  stone:{size:.109,rgb:[165,161,154]},
  soil:{size:.126,rgb:[96,73,48]},
  snow:{size:.149,rgb:[155,180,196]},
  chop:{size:.246,rgb:[238,183,115]}
}
const surfaces=Object.keys(profiles),variants=4

// A shared, seeded atlas. The same relief generates both the broken rim's
// colour and its tangent-space normal, so chips react to the world lights.
function damageMaterial(){
  const n=96,w=n*variants,h=n*surfaces.length
  const albedo=new Uint8Array(w*h*4),normal=new Uint8Array(w*h*4),finish=new Uint8Array(w*h*4)
  const relief=new Float32Array(n*n)
  let seed=6921
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const field=Float32Array.from({length:64*64},()=>random()-.5)
  function noise(x,y){
    const i=Math.floor(x),j=Math.floor(y),s=x-i,t=y-j
    const a=(j&63)*64,b=(j+1&63)*64,l=i&63,r=i+1&63
    return (field[a+l]*(1-s)+field[a+r]*s)*(1-t)+(field[b+l]*(1-s)+field[b+r]*s)*t
  }
  for(const [row,key] of surfaces.entries())for(let col=0;col<variants;col++){
    const {rgb,fiber}=profiles[key],metal=key==='metal',soil=key==='soil'||key==='snow',stone=key==='stone'
    const start=4*n*(col+row*w),phase=2*PI*random()
    const core=metal?.224:soil?.203:.173
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=start+4*(j*w+i),x=(2*i+1)/n-1,y=(2*j+1)/n-1
      if(key==='chop'){
        // A long blade crease with two bevels. The cut tapers across the
        // trunk while individual fibres tear along the grain above and below.
        const along=abs(x),taper=clamp(1-(along/.84)**1.65)
        const split=.037*sin(x*6+phase)+.06*noise(x*9,phase)+.03*noise(x*23,phase)
        const dy=y-split,d=abs(dy),grain=noise((x+.12*y)*43+phase,y*2.5)
        const tear=noise(x*14+phase,y*3),tip=max(0,grain-.19)*.72
        const lip=(dy>0?.125:.194)+.17*tear+.14*grain+tip
        const width=max(.014,taper*lip),crease=.009+.013*taper
        const face=clamp((d-crease)*39),edge=clamp((width-d)*41)
        const crack=clamp(1-abs(dy-(along-.42)*.24)*55)*clamp((along-.42)*8)*clamp((.85-along)*8)
        const alpha=max(edge,crack,clamp((crease-d)*55))*clamp((.963-along)*13)
        const bevel=clamp(d/width)
        const light=(dy>0?.54:.7)+.24*bevel+.61*grain+.34*tear+.19*(random()-.5)
        for(let c=0;c<3;c++){
          const shade=rgb[c]*(.31+.18*grain)
          albedo[k+c]=min(255,shade+(rgb[c]*light-shade)*face*(1-crack))
        }
        albedo[k+3]=255*alpha
        finish[k+1]=245;finish[k+3]=255
        relief[j*n+i]=alpha*(-2.9*(1-bevel)+.94*grain+.53*edge-.57*(1-face)-crack)
        continue
      }
      const r=hypot(x,y),a=atan2(y,x)+phase
      const grit=random()-.5,grain=noise(x*27+phase,y*27)
      const chips=noise(x*9+phase,y*9)+grain*.42+grit*.12
      const edge=.08*sin(5*a+phase)+.046*sin(11*a)+.033*sin(19*a)
      const radius=r*(1+edge)+chips*(metal?.043:.096)
      const cut=clamp((radius-core)*120)
      const wall=clamp((radius-core+.075)*13)
      const pit=4+wall*(12+16*grit)
      let d=radius+chips*(metal?.15:.33)
      if(fiber){
        const strip=noise(x*60+phase,y*3)
        d=hypot(x*(1+fiber*.26),y*(1-fiber*.39))+chips*.18+strip*.31
      }
      const rim=clamp(1-abs(radius-core-.064)/(metal?.076:.103))
      const shell=clamp(((soil?.51:metal?.35:.416)-d)*38)
      const flake=clamp((chips+.21-r*.97)*12)
      // Angular, intermittent fracture lines on mineral surfaces.
      const fissure=stone?clamp(1-abs(sin(3*a+chips*.77+sin(13*r)*.31))*r*15)*clamp((.85-r)*4):0
      const damage=max(shell,flake,rim)
      const soot=clamp(1-r*1.54)*.72
      const alpha=max(1-cut,damage,soot,fissure)*clamp((.966-r)*8)
      const light=(.78+grit*.37+grain*.35+chips*.36+rim*.23)*(1-.83*fissure)
      for(let c=0;c<3;c++){
        const color=24*(1-damage)+rgb[c]*damage*light
        albedo[k+c]=min(255,max(0,pit+(color-pit)*cut))
      }
      albedo[k+3]=255*alpha
      const raw=metal?cut*damage:0
      finish[k+1]=245-140*raw
      finish[k+2]=213*raw
      finish[k+3]=255
      relief[j*n+i]=(wall-1)*4.8+rim*(metal?1.75:.86)+damage*chips*(metal?.51:1.34)-fissure*.57
    }
    for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
      const i=y*n+x,k=start+4*(y*w+x)
      const a=relief[i-1]-relief[i+1],b=relief[i-n]-relief[i+n],s=127/hypot(a,b,1.33)
      normal[k]=128+s*a;normal[k+1]=128+s*b;normal[k+2]=128+s*1.33;normal[k+3]=255
    }
  }
  function texture(bytes){
    const map=new T.DataTexture(bytes,w,h)
    map.generateMipmaps=true
    map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter
    map.anisotropy=4;map.needsUpdate=true
    return map
  }
  const map=texture(albedo),roughnessMap=texture(finish)
  map.colorSpace=T.SRGBColorSpace
  return new T.MeshStandardMaterial({
    map,normalMap:texture(normal),roughnessMap,metalnessMap:roughnessMap,metalness:1,
    transparent:true,depthWrite:false,alphaTest:.038,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  })
}

const _transform=new T.Matrix4(),_invTransform=new T.Matrix4(),_instMat=new T.Matrix4()
const _ext=new T.Vector3(),_negExt=new T.Vector3(),_bounds=new T.Box3()
const _ptsA=Array.from({length:10},()=>new T.Vector3()),_ptsB=Array.from({length:10},()=>new T.Vector3())
const _edge=new T.Vector3(),_other=new T.Vector3(),_limits=[0,0,0]
const _pos=new T.Vector3(),_n=new T.Vector3(),_right=new T.Vector3(),_up=new T.Vector3(),_pose=new T.Matrix4()
const _point=new T.Vector3(),_face=new T.Vector3(),_sEdge=new T.Vector3()
const _qa=new T.Vector3(),_qb=new T.Vector3(),_qc=new T.Vector3(),_qd=new T.Vector3()

// Clip only triangles that overlap a shallow box around the impact. The
// result is baked in world space before the forest reuses its instance IDs.
function project(hit,pose,radius,depth,emit){
  const {mesh,instanceId,faceIndex}=hit
  if(!mesh?.geometry)return
  const {index,attributes:{position}}=mesh.geometry
  _transform.copy(pose).invert().multiply(mesh.matrixWorld)
  if(mesh.isInstancedMesh){
    if(instanceId==null)return
    mesh.getMatrixAt(instanceId,_instMat)
    _transform.multiply(_instMat)
  }
  _limits[0]=radius;_limits[1]=radius;_limits[2]=depth
  _ext.set(radius,radius,depth);_negExt.set(-radius,-radius,-depth)
  _invTransform.copy(_transform).invert()
  _bounds.set(_negExt,_ext).applyMatrix4(_invTransform)
  const lox=_bounds.min.x,loy=_bounds.min.y,loz=_bounds.min.z
  const hix=_bounds.max.x,hiy=_bounds.max.y,hiz=_bounds.max.z
  let points=_ptsA,scratch=_ptsB,winding=0,firstArea=0
  const indices=index?.array,posArr=position.array,te=_transform.elements
  const m0=te[0],m1=te[1],m2=te[2],m4=te[4],m5=te[5],m6=te[6],m8=te[8],m9=te[9],m10=te[10],m12=te[12],m13=te[13],m14=te[14]
  function clip(i,measure){
    const ia=(indices?indices[i]:i)*3,ib=(indices?indices[i+1]:i+1)*3,ic=(indices?indices[i+2]:i+2)*3
    const ax=posArr[ia],ay=posArr[ia+1],az=posArr[ia+2]
    const bx=posArr[ib],by=posArr[ib+1],bz=posArr[ib+2]
    const cx=posArr[ic],cy=posArr[ic+1],cz=posArr[ic+2]
    if((ax>hix&&bx>hix&&cx>hix)||(ax<lox&&bx<lox&&cx<lox)||
       (ay>hiy&&by>hiy&&cy>hiy)||(ay<loy&&by<loy&&cy<loy)||
       (az>hiz&&bz>hiz&&cz>hiz)||(az<loz&&bz<loz&&cz<loz))return false
    const a=points[0].set(m0*ax+m4*ay+m8*az+m12,m1*ax+m5*ay+m9*az+m13,m2*ax+m6*ay+m10*az+m14)
    const b=points[1].set(m0*bx+m4*by+m8*bz+m12,m1*bx+m5*by+m9*bz+m13,m2*bx+m6*by+m10*bz+m14)
    const c=points[2].set(m0*cx+m4*cy+m8*cz+m12,m1*cx+m5*cy+m9*cz+m13,m2*cx+m6*cy+m10*cz+m14)
    _edge.subVectors(b,a).cross(_other.subVectors(c,a)).normalize()
    if(abs(_edge.z)<.32)return false
    if(!winding)winding=Math.sign(_edge.z)
    if(winding*_edge.z<0)return false
    let count=3
    for(let axis=0;axis<3;axis++)for(let sign=-1;sign<=1;sign+=2){
      let n=0,prev=points[count-1],lim=_limits[axis]
      let s=lim-sign*(axis===0?prev.x:axis===1?prev.y:prev.z)
      for(let j=0;j<count;j++){
        const curr=points[j],t=lim-sign*(axis===0?curr.x:axis===1?curr.y:curr.z)
        if((t<0)!==(s<0))scratch[n++].lerpVectors(prev,curr,s/(s-t))
        if(t>=0)scratch[n++].copy(curr)
        prev=curr;s=t
      }
      if(n<3)return false
      const swap=points;points=scratch;scratch=swap
      count=n
    }
    const p0=points[0]
    for(let j=2;j<count;j++){
      const p1=points[winding>0?j-1:j],p2=points[winding>0?j:j-1]
      if(measure)firstArea+=.5*abs((p1.x-p0.x)*(p2.y-p0.y)-(p1.y-p0.y)*(p2.x-p0.x))
      if(emit(p0,p1,p2))return true
    }
    return false
  }
  const size=(index??position).count
  const first=Number.isInteger(faceIndex)?faceIndex*3:-1
  if(first>=0&&first<size){
    if(clip(first,true)||firstArea>=3.96*radius*radius)return
  }
  for(let i=0;i<size;i+=3)if(i!==first&&clip(i,false))break
}

function damagePool(scene){
  const capacity=144,stride=3*40
  const bark=new Array(capacity)
  const geometry=new T.BufferGeometry()
  function attribute(key,n){
    const buffer=new T.BufferAttribute(new Float32Array(capacity*stride*n),n)
    geometry.setAttribute(key,buffer.setUsage(T.DynamicDrawUsage))
    return buffer
  }
  const positions=attribute('position',3),normals=attribute('normal',3),uv=attribute('uv',2)
  const mesh=new T.Mesh(geometry,damageMaterial())
  mesh.name='Surface impacts'
  mesh.frustumCulled=false;mesh.visible=false;mesh.receiveShadow=true
  mesh.matrixAutoUpdate=false;mesh.updateMatrix();mesh.updateMatrixWorld(true);mesh.updateMatrixWorld=()=>{}
  ;(scene.userData.reflectHide??=[]).push(mesh)
  ;(scene.userData.mirrorHide??=[]).push(mesh)
  scene.add(mesh)
  let count=0,cursor=0,end=0,curCol=0,curRow=0,curInvDiam=1
  function vertex(p){
    _point.copy(p).applyMatrix4(_pose).addScaledVector(_face,.00055)
    positions.setXYZ(cursor,_point.x,_point.y,_point.z)
    normals.setXYZ(cursor,_face.x,_face.y,_face.z)
    uv.setXY(cursor,(curCol+.5+p.x*curInvDiam)/variants,(curRow+.5+p.y*curInvDiam)/surfaces.length)
    cursor++
  }
  function emit(a,b,c){
    _face.subVectors(b,a).cross(_sEdge.subVectors(c,a))
    if(_face.lengthSq()<1e-18)return false
    _face.transformDirection(_pose)
    vertex(a);vertex(b);vertex(c)
    return cursor>=end
  }
  function stamp(hit,overrideSurface){
    const key=overrideSurface??hit.surface??hit.object?.surface??'soil'
    if(key==='water'||hit.vehicle||hit.tree?.felled)return
    const row=surfaces.indexOf(profiles[key]?key:'soil'),profile=profiles[surfaces[row]]
    const pSrc=hit.position??hit
    _pos.set(pSrc.x,pSrc.y,pSrc.z)
    if(hit.normal)_n.set(hit.normal.x,hit.normal.y,hit.normal.z).normalize()
    else _n.set(0,1,0)
    if(_n.lengthSq()<.9)return
    const chop=key==='chop',again=chop&&hit.tree&&bark.some(b=>b?.tree===hit.tree&&b.chop)
    const angle=chop?(again?-.06:.19)+(Math.random()-.5)*.09:
      profile.fiber?(Math.random()-.5)*.23:Math.random()*2*PI
    if(abs(_n.y)>.97)_right.set(0,0,1)
    else _right.set(0,1,0)
    _right.cross(_n).normalize().applyAxisAngle(_n,angle)
    _up.crossVectors(_n,_right)
    if(again)_pos.addScaledVector(_up,-.016)
    _pose.makeBasis(_right,_up,_n).setPosition(_pos)
    const radius=profile.size*(.439+.115*Math.random())*(again?1.16:1)
    curCol=Math.floor(variants*Math.random());curRow=row;curInvDiam=1/(radius*2)
    const slot=count%capacity,start=slot*stride
    bark[slot]=hit.tree?{tree:hit.tree,chop}:null
    end=start+stride;cursor=start
    project(hit,_pose,radius,radius*(chop?.55:.23),emit)
    if(cursor===start){
      const r=radius
      _qa.set(-r,-r,0);_qb.set(r,-r,0);_qc.set(r,r,0);_qd.set(-r,r,0)
      emit(_qa,_qb,_qc);emit(_qa,_qc,_qd)
    }
    // Recycle oldest slot. Unused triangles collapse to a single point.
    if(count>=capacity)positions.array.fill(0,cursor*3,end*3)
    for(const attr of [positions,normals,uv]){
      attr.addUpdateRange(start*attr.itemSize,stride*attr.itemSize)
      attr.needsUpdate=true
    }
    geometry.setDrawRange(0,min(++count,capacity)*stride)
    mesh.visible=true
  }
  // World-space marks must disappear when the trunk starts to tip over.
  function clearTree(tree){
    for(let i=0;i<capacity;i++)if(bark[i]?.tree===tree){
      bark[i]=null
      positions.array.fill(0,i*stride*3,(i+1)*stride*3)
      positions.addUpdateRange(i*stride*3,stride*3)
      positions.needsUpdate=true
    }
  }
  function reset(){
    count=0
    bark.fill(null)
    mesh.visible=false
    geometry.setDrawRange(0,0)
    positions.array.fill(0)
    for(const attr of [positions,normals,uv])attr.clearUpdateRanges()
  }
  return {stamp,clearTree,reset}
}

// Debris takes its shape from the struck material: splinters from timber,
// sparks from steel, grit and a hanging puff from masonry, clods from earth.
// The world ray and the first-person sights use the same camera axis.
const palette=Object.fromEntries(Object.entries({
  bark:0x6d4c33,wood:0xb08a5c,sapwood:0xeac086,metal:0xffc26a,stone:0xb4b0a6,soil:0x5d4a35,snow:0xddedfc,snowDust:0xe0edfc,
  barkDust:0x8a7660,woodDust:0xb9a487,metalDust:0x8b8d8e,stoneDust:0xc3bfb4,soilDust:0x8d7657
}).map(([key,hex])=>[key,new T.Color(hex)]))
export function impactPool(scene,particles){
  const marks=damagePool(scene)
  const n=new T.Vector3(),side=new T.Vector3(),lift=new T.Vector3()
  const r=Math.random
  function burst(hit,weapon){
    if(!hit)return
    const pos=hit.position??hit
    const surf=hit.surface==='soil'&&snowCover(pos.x,pos.z)>.4?'snow':hit.surface
    const timber=surf==='bark'||surf==='wood',chop=timber&&isAxe(weapon)
    // Static decals would remain floating in space when a wall collapses
    // or a hinged leaf swings away. Keep the transient splinters and sparks.
    if(!hit.build&&!(timber&&weapon==='knife'))marks.stamp(hit,chop?'chop':surf)
    if(hit.distance>135||surf==='water')return
    const key=palette[surf]?surf:'soil'
    const metal=key==='metal',soil=key==='soil'||key==='snow',stone=key==='stone'
    if(hit.normal)n.set(hit.normal.x,hit.normal.y,hit.normal.z).normalize()
    else n.set(0,1,0)
    side.set(-n.z,0,n.x)
    if(side.lengthSq()<.01)side.set(1,0,0)
    side.normalize();lift.crossVectors(n,side)
    const x=pos.x+n.x*.02,y=pos.y+n.y*.02,z=pos.z+n.z*.02
    const nx=n.x,ny=n.y,nz=n.z,sx=side.x,sy=side.y,sz=side.z,lx=lift.x,ly=lift.y,lz=lift.z
    if(metal||stone&&r()<.45)for(let i=0,cnt=metal?13:4;i<cnt;i++){
      const a=r()*2*PI,w=3.9*Math.sqrt(r()),sc=cos(a)*w,ts=sin(a)*w,o=4.6*(.35+r())
      particles.emit(kinds.spark,x,y,z,nx*o+sx*sc+lx*ts,ny*o+sy*sc+ly*ts+.7,nz*o+sz*sc+lz*ts,.09+r()*.3,.011+r()*.012,palette.metal,1.1,9.8,5.5)
    }
    if(!metal)for(let i=0,cnt=soil?11:9,out=soil?1.5:2.3,wide=soil?1.1:1.7,up=soil?2.1:.7,col=palette[key];i<cnt;i++){
      const a=r()*2*PI,w=wide*Math.sqrt(r()),sc=cos(a)*w,ts=sin(a)*w,o=out*(.35+r())
      const sliver=chop&&i%3!==0
      const size=sliver?.035+r()*.065:.012+r()**2*(soil?.045:.032)
      particles.emit(sliver?kinds.splinter:kinds.chip,x,y,z,nx*o+sx*sc+lx*ts,ny*o+sy*sc+ly*ts+up,nz*o+sz*sc+lz*ts,.35+r()*.45,size,sliver?palette.sapwood:col,.4,9.8,.55+r()*.7)
    }
    for(let i=0,cnt=soil||stone?6:3,out=soil?.7:1.05,up=soil?.75:.2,col=palette[key+'Dust'];i<cnt;i++){
      const a=r()*2*PI,w=.5*Math.sqrt(r()),sc=cos(a)*w,ts=sin(a)*w,o=out*(.35+r())
      particles.emit(kinds.dust,x,y,z,nx*o+sx*sc+lx*ts,ny*o+sy*sc+ly*ts+up,nz*o+sz*sc+lz*ts,.5+r()*(stone?.9:.6),(metal?.1:.16)+r()*.2,col,2.4,-.12,.9)
    }
  }
  return {burst,reset:marks.reset,clearTree:marks.clearTree}
}
