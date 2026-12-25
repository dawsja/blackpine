import * as T from 'three'
import {clamp,noise,posts,rng,road,smooth} from './land.js'
import {snowSampler} from './snow-shader.js'

const {cos,sin,abs,PI,hypot,floor,max,min}=Math
const noop=()=>{}
const up=new T.Vector3(0,1,0),v=new T.Vector3(),n=new T.Vector3(),m=new T.Matrix4()
const tmp=new T.Quaternion(),turn=new T.Quaternion(),scale=new T.Vector3()
const key=(i,j)=>(i+256)*512+j
const blocked=(x,z,r)=>posts.some(p=>abs(p.x-x)<10+r&&abs(p.z-z)<9+r)

// Flattened, split glacial stones. Cutting planes give fractured faces;
// an averaged normal along each edge keeps eroded corners from looking sharp.
function rock(detail,seed){
  const g=new T.IcosahedronGeometry(1,detail),p=g.attributes.position
  const colors=new Float32Array(p.count*3),smoothNormals=[],map=new Map()
  const bevel=x=>Math.sign(x)*Math.pow(abs(x),.773)
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i)
    let {x,y,z}=v
    const grain=noise(3.9*x+seed+2.7*z,4.3*y+seed)+noise(1.6*x+4*y,seed*.83+z*3)
    const r=.983+.087*grain
    x=bevel(x)*r;y=bevel(y)*r;z=bevel(z)*r
    y=min(y,.891-.23*z+.178*x+.056*grain)
    y=min(y,.963+.411*z-.384*x+.032*grain)
    x=min(x,.846-.274*y-.347*z+.044*grain)
    z=max(z,-.867+.381*x-.144*y+.026*grain)
    const k=[x,y,z].map(t=>Math.round(t*1000)).join('/')
    if(!map.has(k))map.set(k,new T.Vector3())
    smoothNormals.push(map.get(k))
    p.setXYZ(i,x,y,z)
    const occlusion=(.26+.7*smooth(-.055,.62,y))*(1+grain*.085)
    colors.set([occlusion*.997,occlusion,occlusion*.937],3*i)
  }
  g.computeVertexNormals()
  const normal=g.attributes.normal
  for(let i=0;i<p.count;i++)smoothNormals[i].add(n.fromBufferAttribute(normal,i))
  for(let i=0;i<p.count;i++){
    n.fromBufferAttribute(normal,i).lerp(smoothNormals[i].normalize(),.47).normalize()
    normal.setXYZ(i,n.x,n.y,n.z)
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3))
  return g
}

// Lichen is projected in metres, so neighbouring pieces have continuous
// mineral grain. The small fragments only need the diffuse projection.
function granite(maps,fine,dust=false){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.89})
  mat.customProgramCacheKey=()=>fine?'scree-relief':dust?'gravel':'scree-small'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.lichen={value:maps.scree}
    shader.uniforms.pores={value:maps.screeN}
    const vary='varying vec3 stonePoint,stoneAxis; varying float ridgeWeight;\n'
    shader.vertexShader=vary+snowSampler(shader.uniforms)+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      ridgeWeight=snowAt(instanceMatrix[3].xz);
      stonePoint=(instanceMatrix*vec4(position,1.)).xyz;
      stoneAxis=inverseTransformDirection(transformedNormal,viewMatrix);
    `)
    shader.fragmentShader=vary+'uniform sampler2D lichen,pores;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec3 mineral=stonePoint*.535;
        vec3 w=pow(abs(stoneAxis),vec3(5.));
        w/=max(.001,w.x+w.y+w.z);
        vec3 base=texture2D(lichen,mineral.zy).rgb*w.x+
          texture2D(lichen,mineral.xz).rgb*w.y+texture2D(lichen,mineral.xy).rgb*w.z;
        float exposure=smoothstep(-.02,.55,stonePoint.y);
        ${dust?'base+=vec3(.143,.115,.078);':''}
        diffuseColor.rgb*=base*mix(vec3(.392,.479,.51),vec3(.91,.918,.934),exposure);
        float dusting=smoothstep(.23,.66,stoneAxis.y+.82*base.r)*ridgeWeight;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.53,.61)+base*.68,dusting);
      `)
      .replace('#include <normal_fragment_maps>',fine?`
        if(distance(cameraPosition,stonePoint)<44.){
          vec2 a=texture2D(pores,mineral.zy).xy-.5;
          vec2 b=texture2D(pores,mineral.xz).xy-.5;
          vec2 c=texture2D(pores,mineral.xy).xy-.5;
          vec3 bump=w.x*vec3(0.,a.y,a.x)+w.y*vec3(b.x,0.,b.y)+w.z*vec3(c,0.);
          normal=normalize(normal+mat3(viewMatrix)*bump*1.72*(1.-dusting*.65));
        }
      `:'')
  }
  return mat
}

// Ground-conforming occlusion survives the low-frequency sun shadow cache.
// One streamed mesh carries all visible footings, including tiny fragments.
function contacts(scene,land){
  const geo=new T.BufferGeometry()
  const points=new T.BufferAttribute(new Float32Array(25000*3),3)
  const tex=new T.BufferAttribute(new Float32Array(25000*2),2)
  const indices=new T.BufferAttribute(new Uint16Array(100000),1)
  geo.setAttribute('position',points);geo.setAttribute('uv',tex);geo.setIndex(indices)
  const image=document.createElement('canvas')
  image.width=image.height=64
  const c=image.getContext('2d'),shade=c.createRadialGradient(32,32,1,32,32,32)
  shade.addColorStop(0,'#000000d8');shade.addColorStop(.48,'#0000009c');shade.addColorStop(1,'#00000000')
  c.fillStyle=shade;c.fillRect(0,0,64,64)
  // Black only darkens. A tinted decal glows against the ground at night.
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({map:new T.CanvasTexture(image),
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
  mesh.name='Rock ground contact'
  geo.boundingSphere=new T.Sphere()
  mesh.frustumCulled=true
  mesh.matrixAutoUpdate=false
  mesh.updateMatrix();mesh.updateMatrixWorld(true);mesh.updateMatrixWorld=noop
  scene.add(mesh)
  ;(scene.userData.reflectHide??=[]).push(mesh)
  ;(scene.userData.mirrorHide??=[]).push(mesh)
  let count=0,index=0,minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,minZ=Infinity,maxZ=-Infinity
  function add(x,z,r,w,angle){
    const n=r>.8?8:r>.27?4:1
    if(count+(n+1)**2>points.count||index+6*n*n>indices.count)return
    const c=cos(angle)*r*1.43,s=sin(angle)*r*1.43
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
      const u=2*i/n-1,v=(2*j/n-1)*w,px=x+u*c+v*s,pz=z+v*c-u*s
      const py=land.height(px,pz)+(n>1?.013:.003)
      points.setXYZ(count,px,py,pz)
      if(px<minX)minX=px;if(px>maxX)maxX=px
      if(py<minY)minY=py;if(py>maxY)maxY=py
      if(pz<minZ)minZ=pz;if(pz>maxZ)maxZ=pz
      tex.setXY(count,i/n,j/n)
      if(i&&j){
        const a=count-n-2
        indices.setXYZ(index,a,count-1,count)
        indices.setXYZ(index+3,a,count,a+1)
        index+=6
      }
      count++
    }
  }
  function finish(){
    mesh.visible=index>0
    geo.setDrawRange(0,index)
    if(index){
      const cx=(minX+maxX)*.5,cy=(minY+maxY)*.5,cz=(minZ+maxZ)*.5
      geo.boundingSphere.center.set(cx,cy,cz)
      geo.boundingSphere.radius=Math.hypot(maxX-cx,maxY-cy,maxZ-cz)+.5
      for(const attr of [points,tex,indices]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,attr===indices?index:attr.itemSize*count);attr.needsUpdate=true
      }
    }
    count=index=0
    minX=minY=minZ=Infinity;maxX=maxY=maxZ=-Infinity
  }
  return {add,finish}
}

function buildMatrix(x,y,z,r,h,width,a,dx,dz){
  n.set(-dx,1,-dz).normalize()
  tmp.setFromUnitVectors(up,n)
  tmp.multiply(turn.setFromAxisAngle(up,a))
  m.compose(v.set(x,y,z),tmp,scale.set(r,h,r*width))
  return Float32Array.from(m.elements)
}
function pile(scene,geo,material,size,castShadow,pad=2.5){
  const mesh=new T.InstancedMesh(geo,material,size)
  mesh.name='Glacial scree'
  mesh.userData.shotSurface='stone'
  mesh.boundingSphere=new T.Sphere()
  mesh.frustumCulled=true
  mesh.castShadow=castShadow;mesh.receiveShadow=true
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(size*3),3)
  mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  mesh.count=0
  mesh.matrixAutoUpdate=false
  mesh.updateMatrix();mesh.updateMatrixWorld(true);mesh.updateMatrixWorld=noop
  scene.add(mesh)
  return {mesh,size,pad,minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity,minZ:Infinity,maxZ:-Infinity}
}
function resetPile(b){
  b.mesh.count=0
  b.minX=b.minY=b.minZ=Infinity
  b.maxX=b.maxY=b.maxZ=-Infinity
}
function putRaw(b,mat,x,y,z,cr,cg,cb){
  const mesh=b.mesh,idx=mesh.count
  if(idx>=b.size)return
  mesh.count=idx+1
  mesh.instanceMatrix.array.set(mat,idx*16)
  const col=mesh.instanceColor.array,c=idx*3
  col[c]=cr;col[c+1]=cg;col[c+2]=cb
  if(x<b.minX)b.minX=x;if(x>b.maxX)b.maxX=x
  if(y<b.minY)b.minY=y;if(y>b.maxY)b.maxY=y
  if(z<b.minZ)b.minZ=z;if(z>b.maxZ)b.maxZ=z
}
function flush(b){
  const mesh=b.mesh,count=mesh.count
  mesh.visible=count>0
  if(!count)return
  const cx=(b.minX+b.maxX)*.5,cy=(b.minY+b.maxY)*.5,cz=(b.minZ+b.maxZ)*.5
  mesh.boundingSphere.center.set(cx,cy,cz)
  mesh.boundingSphere.radius=Math.hypot(b.maxX-cx,b.maxY-cy,b.maxZ-cz)+b.pad
  const im=mesh.instanceMatrix
  im.clearUpdateRanges();im.addUpdateRange(0,16*count);im.needsUpdate=true
  const ic=mesh.instanceColor
  ic.clearUpdateRanges();ic.addUpdateRange(0,3*count);ic.needsUpdate=true
}
export function createStones(scene,land,maps,space){
  const nearMaterial=granite(maps,true),distant=granite(maps,false)
  const close=[pile(scene,rock(3,22),nearMaterial,260,true,2.8),pile(scene,rock(3,94),nearMaterial,260,true,2.8)]
  const far=pile(scene,rock(1,22),distant,850,false,2.8)
  const gravel=pile(scene,rock(0,19),granite(maps,false,true),2900,false,.4)
  ;(scene.userData.reflectHide??=[]).push(gravel.mesh)
  ;(scene.userData.mirrorHide??=[]).push(close[0].mesh,close[1].mesh,far.mesh,gravel.mesh)
  const shadows=contacts(scene,land)
  const cells=new Map(),random=rng(73453)
  const gravelCache=new Map(),MAX_GRAVEL_CACHE=160
  function getGravelCell(i,j){
    const k=key(i,j)
    let list=gravelCache.get(k)
    if(list!==undefined){
      gravelCache.delete(k);gravelCache.set(k,list)
      return list
    }
    list=[]
    const f=rng(858027^Math.imul(i,7710891)^Math.imul(j,19349663))
    for(let t=0;t<130;t++){
      const a=(i+f())*8,b=(j+f())*8,kind=f(),size=f(),angle=f()*PI*2,shade=f()
      const h=land.height(a,b),trail=road(a,b)
      if(h<-.26||trail<=0)continue
      const chance=h<2.67?.91:trail<1.66?.18:trail<3.29?.832:.184+.135*noise(a*.56,b*.56)
      if(kind>chance)continue
      const r=.018+size**3*(trail<1.66?.041:h<2.67?.231:.119)
      const light=.67+shade*.92,w=.58+size*.21
      const mat=buildMatrix(a,h,b,r,r*(.338+shade*.323),w,angle,
        (land.height(a+.1,b)-h)*10,(land.height(a,b+.1)-h)*10)
      list.push({x:a,y:h,z:b,r,w,a:angle,cr:light*1.027,cg:light,cb:light*.887,mat})
    }
    gravelCache.set(k,list)
    if(gravelCache.size>MAX_GRAVEL_CACHE)gravelCache.delete(gravelCache.keys().next().value)
    return list
  }
  function place(x,z,r,small=false){
    const y=land.height(x,z),margin=r+1
    if(y<-.58||road(x,z)<2.69+r||blocked(x,z,r)||
      (abs(x)<10+margin&&z>=-14-margin&&z<=5+margin))return
    const list=space.near?.(x,z)
    if(list?.some(t=>hypot(t.x-x,t.z-z)<t.r+r*.78))return
    const shore=y<3.45
    const h=r*(.374+random()*.625),width=.561+random()*.489
    const a=2*PI*random(),brightness=.67+random()*.53
    const dx=(land.height(x+r,z)-land.height(x-r,z))*.4/r
    const dz=(land.height(x,z+r)-land.height(x,z-r))*.4/r
    const py=y-h*.116
    const item={x,y:py,z,r,rLim2:(r*188)**2,width,a,cr:brightness,cg:brightness,
      cb:brightness*(.897+.139*width),variant:random()<.5?1:0,
      mat:buildMatrix(x,py,z,r,h,width,a,dx,dz)}
    const k=key(floor(x/32),floor(z/32))
    if(!cells.has(k))cells.set(k,[])
    cells.get(k).push(item)
    if(h>.409)space.add({x,z,r:r*(.493+.342*width),y:y-.21,h:.21+h*.851,surface:'stone'})
    if(!small){
      const count=shore?7:3
      for(let j=0;j<count;j++){
        const d=r*(1+random()*1.37),b=a+random()*PI*2
        place(x+d*cos(b),z+d*sin(b),r*(.13+random()*.31),true)
      }
    }
  }
  // Concentrate larger groups on exposed rock and around the waterline.
  for(let i=-51;i<=51;i++)for(let j=-51;j<=51;j++){
    const x=(i+random())*11,z=(j+random())*11,y=land.height(x,z)
    const slope=abs(land.height(x+1,z)-y)+abs(land.height(x,z+1)-y)
    const chance=.064+smooth(.19,.72,slope)*.36+(y<4?.46:0)+.083*noise(x*.029,z*.029)
    if(random()<chance)place(x,z,.473+random()**2*1.682)
  }
  for(const [x,z,r] of [[-7,-17,1.13],[6,-19,.818],[16,-12,1.272],[-17,3,1.118],[8,14,.944]])place(x,z,r)
  let lastX=Infinity,lastZ=Infinity,lastY=Infinity,prev=''
  const allBatches=[close[0],close[1],far,gravel]
  function update(camera,time,quality){
    const {x,z,y}=camera.position
    const high=y-land.height(x,z)>43
    const id=quality+high
    const thresh=high?256:16
    if(id===prev&&(x-lastX)**2+(z-lastZ)**2+(y-lastY)**2<thresh)return
    lastX=x;lastZ=z;lastY=y;prev=id
    const reach=quality==='fast'?91:quality==='ultra'?178:131,reach2=reach*reach
    const near2=(quality==='fast'?28:48)**2
    for(let i=0;i<allBatches.length;i++)resetPile(allBatches[i])
    for(let i=floor((x-reach)/32);i<=floor((x+reach)/32);i++)
      for(let j=floor((z-reach)/32);j<=floor((z+reach)/32);j++){
        const items=cells.get(key(i,j))
        if(!items)continue
        for(let n=0;n<items.length;n++){
          const p=items[n]
          const d=(p.x-x)**2+(p.z-z)**2+(p.y-y)**2
          if(d>reach2||d>p.rLim2)continue
          const near=d<near2
          if(near)shadows.add(p.x,p.z,p.r,p.width,p.a)
          putRaw(near?close[p.variant]:far,p.mat,p.x,p.y,p.z,p.cr,p.cg,p.cb)
        }
      }
    if(!high){
      const limit=quality==='fast'?13:quality==='ultra'?24:18,lim2=limit*limit
      for(let i=floor((x-limit)/8);i<=floor((x+limit)/8);i++)
        for(let j=floor((z-limit)/8);j<=floor((z+limit)/8);j++){
          const list=getGravelCell(i,j)
          for(let t=0;t<list.length;t++){
            const p=list[t],d=(p.x-x)**2+(p.z-z)**2
            if(d>lim2)continue
            if(p.r>.024&&d<145)shadows.add(p.x,p.z,p.r,p.w,p.a)
            putRaw(gravel,p.mat,p.x,p.y,p.z,p.cr,p.cg,p.cb)
          }
        }
    }
    shadows.finish()
    for(let i=0;i<allBatches.length;i++)flush(allBatches[i])
  }
  return {update}
}
