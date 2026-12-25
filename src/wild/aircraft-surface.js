import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const {PI,sin,cos}=Math
const V=(...p)=>new T.Vector3(...p)
const _col=new T.Color(),_quat=new T.Quaternion(),_euler=new T.Euler()
const _up=new T.Vector3(0,1,0),_va=new T.Vector3(),_vb=new T.Vector3(),_dir=new T.Vector3()
function weldGeometry(geo){
  const posAttr=geo.attributes.position,normAttr=geo.attributes.normal
  const uvAttr=geo.attributes.uv,colAttr=geo.attributes.color
  if(!posAttr||!normAttr||!uvAttr||!colAttr)return geo
  const count=posAttr.count
  if(count<3)return geo
  const pos=posAttr.array,norm=normAttr.array,uv=uvAttr.array,col=colAttr.array
  const pI=new Int32Array(pos.buffer,pos.byteOffset,pos.length)
  const nI=new Int32Array(norm.buffer,norm.byteOffset,norm.length)
  const uI=new Int32Array(uv.buffer,uv.byteOffset,uv.length)
  const cI=new Int32Array(col.buffer,col.byteOffset,col.length)
  let cap=16
  while(cap<count*2)cap<<=1
  const mask=cap-1,table=new Int32Array(cap).fill(-1)
  const outIdx=new Uint32Array(count)
  const uniqueSrc=new Int32Array(count)
  let unique=0
  for(let i=0;i<count;i++){
    const i3=i*3,i2=i*2
    const p0=(pI[i3]&0x7fffffff)===0?0:pI[i3]
    const p1=(pI[i3+1]&0x7fffffff)===0?0:pI[i3+1]
    const p2=(pI[i3+2]&0x7fffffff)===0?0:pI[i3+2]
    const n0=(nI[i3]&0x7fffffff)===0?0:nI[i3]
    const n1=(nI[i3+1]&0x7fffffff)===0?0:nI[i3+1]
    const n2=(nI[i3+2]&0x7fffffff)===0?0:nI[i3+2]
    const u0=(uI[i2]&0x7fffffff)===0?0:uI[i2]
    const u1=(uI[i2+1]&0x7fffffff)===0?0:uI[i2+1]
    const c0=(cI[i3]&0x7fffffff)===0?0:cI[i3]
    const c1=(cI[i3+1]&0x7fffffff)===0?0:cI[i3+1]
    const c2=(cI[i3+2]&0x7fffffff)===0?0:cI[i3+2]
    let h=Math.imul(p0,73856093)^Math.imul(p1,19349663)^Math.imul(p2,83492791)
    h=Math.imul(h^n0,16777619)^n1^Math.imul(n2,2654435761)
    h=Math.imul(h^u0,2246822519)^u1^c0^Math.imul(c1,3266489917)^c2
    let slot=h&mask
    for(;;){
      const id=table[slot]
      if(id===-1){
        table[slot]=unique
        uniqueSrc[unique]=i
        outIdx[i]=unique++
        break
      }
      const s=uniqueSrc[id],s3=s*3,s2=s*2
      if((((pI[s3]&0x7fffffff)===0?0:pI[s3])===p0)&&
         (((pI[s3+1]&0x7fffffff)===0?0:pI[s3+1])===p1)&&
         (((pI[s3+2]&0x7fffffff)===0?0:pI[s3+2])===p2)&&
         (((nI[s3]&0x7fffffff)===0?0:nI[s3])===n0)&&
         (((nI[s3+1]&0x7fffffff)===0?0:nI[s3+1])===n1)&&
         (((nI[s3+2]&0x7fffffff)===0?0:nI[s3+2])===n2)&&
         (((uI[s2]&0x7fffffff)===0?0:uI[s2])===u0)&&
         (((uI[s2+1]&0x7fffffff)===0?0:uI[s2+1])===u1)&&
         (((cI[s3]&0x7fffffff)===0?0:cI[s3])===c0)&&
         (((cI[s3+1]&0x7fffffff)===0?0:cI[s3+1])===c1)&&
         (((cI[s3+2]&0x7fffffff)===0?0:cI[s3+2])===c2)){
        outIdx[i]=id
        break
      }
      slot=(slot+1)&mask
    }
  }
  const nPos=new Float32Array(unique*3),nNorm=new Float32Array(unique*3)
  const nUv=new Float32Array(unique*2),nCol=new Float32Array(unique*3)
  for(let id=0;id<unique;id++){
    const s=uniqueSrc[id],s3=s*3,s2=s*2,d3=id*3,d2=id*2
    nPos[d3]=pos[s3];nPos[d3+1]=pos[s3+1];nPos[d3+2]=pos[s3+2]
    nNorm[d3]=norm[s3];nNorm[d3+1]=norm[s3+1];nNorm[d3+2]=norm[s3+2]
    nUv[d2]=uv[s2];nUv[d2+1]=uv[s2+1]
    nCol[d3]=col[s3];nCol[d3+1]=col[s3+1];nCol[d3+2]=col[s3+2]
  }
  const out=new T.BufferGeometry()
  out.setAttribute('position',new T.BufferAttribute(nPos,3))
  out.setAttribute('normal',new T.BufferAttribute(nNorm,3))
  out.setAttribute('uv',new T.BufferAttribute(nUv,2))
  out.setAttribute('color',new T.BufferAttribute(nCol,3))
  if(unique<=65535){
    const idx16=new Uint16Array(count)
    idx16.set(outIdx)
    out.setIndex(new T.BufferAttribute(idx16,1))
  }else out.setIndex(new T.BufferAttribute(outIdx,1))
  out.computeBoundingSphere()
  geo.dispose()
  return out
}
function canvas(w,h=w){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c.getContext('2d')
}
function texture(ctx){
  const t=new T.CanvasTexture(ctx.canvas)
  t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
  return t
}
const byScene=new WeakMap()
export function airframeMaterials(scene){
  if(byScene.has(scene))return byScene.get(scene)
  let seed=94013
  const r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  function surface(fabric){
    const c=canvas(1024)
    c.fillStyle='#c6c4bf';c.fillRect(0,0,1024,1024)
    for(const n of [8,32,125,512,1024]){
      const ctx=canvas(n),a=ctx.createImageData(n,n)
      for(let i=0;i<a.data.length;i+=4){
        const f=r()*255
        a.data[i]=a.data[i+1]=a.data[i+2]=f;a.data[i+3]=255
      }
      ctx.putImageData(a,0,0)
      c.globalCompositeOperation='overlay'
      c.globalAlpha=n===1024?.54:.23
      c.drawImage(ctx.canvas,0,0,1024,1024)
    }
    c.globalCompositeOperation='source-over';c.globalAlpha=1
    if(fabric){
      for(let i=0;i<1024;i+=4){
        c.fillStyle='#201b1577';c.fillRect(i,0,1,1024);c.fillRect(0,i,1024,1)
        c.fillStyle='#ffffee50';c.fillRect(i+1,0,1,1024)
      }
    }else{
      for(let i=0;i<920;i++){
        const x=r()*1024,y=r()*1024,b=r()**6*102,a=r()*PI*2
        c.strokeStyle=r()<.55?'#fff9e762':'#241d1475'
        c.lineWidth=.3+r()*1.4
        c.beginPath();c.moveTo(x,y);c.lineTo(x+b*cos(a),y+b*sin(a));c.stroke()
      }
      for(let i=0;i<120;i++){
        const x=r()*1024,y=r()*1024
        for(let j=0;j<r()*27;j++){
          c.fillStyle=r()<.64?'#f8edccbb':'#261c1288'
          c.fillRect(x+r()**2*31,y+r()**2*13,r()**4*4+1,r()*2)
        }
      }
    }
    return texture(c)
  }
  const metal=surface(false),weave=surface(true)
  const standard=(map,metalness,roughness,bumpScale)=>new T.MeshStandardMaterial({
    map,vertexColors:true,roughness,metalness,bumpMap:bumpScale?map:null,bumpScale,side:T.DoubleSide
  })
  const signs=canvas(2048,1024),atlas=texture(signs)
  const materials={
    paint:standard(metal,.28,.58,.00075),steel:standard(metal,.69,.34,.00028),
    cloth:standard(weave,0,.91,.00064),glass:standard(null,.67,.155,0),
    rubber:standard(metal,.02,.83,0),
    labels:new T.MeshStandardMaterial({map:atlas,alphaTest:.4,side:T.DoubleSide,vertexColors:true,roughness:.85,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),
    lights:new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
  }
  const atlasSlots=new Map()
  let col=0,row=0
  function lettering(id,lines,bg,fg){
    if(atlasSlots.has(id))return atlasSlots.get(id)
    if(row>=8)throw Error('Aircraft marking atlas is full')
    const x=col*512,y=row*128,s=signs
    s.save();s.translate(x,y);s.beginPath();s.rect(1,1,510,126);s.clip()
    if(bg){
      s.fillStyle=bg;s.fillRect(1,1,510,126)
      s.strokeStyle=fg;s.lineWidth=3;s.strokeRect(8,8,496,112)
    }
    if(id==='hatch'){
      s.fillStyle='#dbad56'
      for(let j=-2;j<9;j++){
        s.beginPath();s.moveTo(j*64,126);s.lineTo(j*64+34,126);s.lineTo(j*64+97,2);s.lineTo(j*64+63,2);s.fill()
      }
    }else{
      s.textBaseline='middle';s.textAlign='center';s.fillStyle=fg
      const h=bg?97:126,d=h/lines.length
      for(let i=0;i<lines.length;i++){
        s.font='bold '+Math.floor(d*.96)+'px Arial'
        s.fillText(lines[i],256,64+d*(i+.5-lines.length)+h*.5,474)
      }
    }
    s.globalCompositeOperation='destination-out';s.fillStyle='#000000bb'
    const hatch=id==='hatch'
    for(let n=0;n<(hatch?9800:2200);n++)s.fillRect(r()*511,r()*127,r()*3,r()*2)
    for(let i=0;i<(hatch?460:40);i++){
      const dx=r()*511,dy=r()*127
      s.fillRect(dx,dy,r()**4*6+.46,r()**7*29+1)
    }
    s.restore()
    atlas.needsUpdate=true
    const uv=[(x+2)/2048,1-(y+126)/1024]
    atlasSlots.set(id,uv)
    if(++col===4){row++;col=0}
    return uv
  }
  const result={materials,lettering}
  if(scene)byScene.set(scene,result)
  return result
}

export function batch({materials,lettering}){
  let groups={}
  function add(geo,col,pos=[0,0,0],rot=[0,0,0],mat='paint',uvScale=1){
    const g=geo.index?geo.toNonIndexed():geo
    if(g!==geo)geo.dispose()
    _col.set(col)
    if(rot.isQuaternion)g.applyQuaternion(rot)
    else if(rot.some(Boolean))g.applyQuaternion(_quat.setFromEuler(_euler.set(rot[0]||0,rot[1]||0,rot[2]||0,rot[3]||'XYZ')))
    if(pos[0]||pos[1]||pos[2])g.translate(pos[0],pos[1],pos[2])
    const p=g.attributes.position,n=g.attributes.normal,uv=g.attributes.uv
    const colors=new Float32Array(p.count*3)
    const custom=mat==='labels'||uvScale===0
    // Choose the dominant projection for the entire triangle. Switching
    // projection inside triangles smears the fabric weave at curved edges.
    const cr=_col.r,cg=_col.g,cb=_col.b
    const k=uvScale*(mat==='cloth'?3.6:1.89)
    let axis=0
    for(let i=0;i<p.count;i++){
      const i3=i*3
      colors[i3]=cr;colors[i3+1]=cg;colors[i3+2]=cb
      if(!custom){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
        if(i%3===0){
          const nx=Math.abs(n.getX(i)+n.getX(i+1)+n.getX(i+2))
          const ny=Math.abs(n.getY(i)+n.getY(i+1)+n.getY(i+2))
          const nz=Math.abs(n.getZ(i)+n.getZ(i+1)+n.getZ(i+2))
          axis=nx>ny&&nx>nz?0:ny>nz?1:2
        }
        uv.setXY(i,(axis===0?z:x)*k,(axis===1?z:y)*k)
      }
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    ;(groups[mat]??=[]).push(g)
  }
  function box(pos,size,c,rad=0,mat='paint',rot=[0,0,0],steps=1){
    add(rad?new RoundedBoxGeometry(...size,steps,rad):new T.BoxGeometry(...size),c,pos,rot,mat)
  }
  function tube(points,r,c,mat='paint',sides=8){
    if(points.length===2){
      _va.set(points[0][0],points[0][1],points[0][2])
      _vb.set(points[1][0],points[1][1],points[1][2])
      _dir.subVectors(_vb,_va)
      const len=_dir.length()
      _dir.divideScalar(len||1)
      _quat.setFromUnitVectors(_up,_dir)
      _va.lerp(_vb,.5)
      add(new T.CylinderGeometry(r,r,len,sides),c,[_va.x,_va.y,_va.z],_quat,mat)
    }else{
      const vs=points.map(p=>V(...p))
      add(new T.TubeGeometry(new T.CatmullRomCurve3(vs),points.length*4,r,sides,false),c,undefined,undefined,mat)
    }
  }
  function marker(lines,pos,w,h,rot=[0,0,0],bg='',fg='#e1dccc'){
    const id=lines==='hatch'?lines:JSON.stringify([lines,bg,fg])
    const [x,y]=lettering(id,Array.isArray(lines)?lines:[lines],bg,fg)
    const g=new T.PlaneGeometry(w,h),uv=g.attributes.uv
    for(let i=0;i<4;i++)uv.setXY(i,x+uv.getX(i)*508/2048,y+uv.getY(i)*124/1024)
    add(g,0xffffff,pos,rot,'labels')
  }
  function surface(rows,color,mat='paint',smooth=true){
    const g=new T.BufferGeometry(),w=rows[0].length,h=rows.length
    const ix=[],uv=[]
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=x+y*w
      uv.push(x/(w-1),y/(h-1))
      if(x&&y)ix.push(i-w-1,i-w,i,i,i-1,i-w-1)
    }
    g.setAttribute('position',new T.Float32BufferAttribute(rows.flat(2),3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(ix);g.computeVertexNormals()
    if(!smooth){const flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();add(flat,color,undefined,undefined,mat)}
    else add(g,color,undefined,undefined,mat)
  }
  function finish(name){
    const group=new T.Group()
    group.name=name
    for(const [mat,list] of Object.entries(groups)){
      const merged=mergeGeometries(list)
      for(let i=0;i<list.length;i++)list[i].dispose()
      const mesh=new T.Mesh(weldGeometry(merged),materials[mat])
      mesh.name=name+' '+mat
      group.add(mesh)
    }
    groups={}
    return group
  }
  return {add,box,tube,marker,surface,finish}
}
