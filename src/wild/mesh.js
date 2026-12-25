import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Authoring space is centimeters, +X points down the barrel, -Z is the exposed side.
const pi=Math.PI
const _mat=new T.Matrix4(),_euler=new T.Euler(0,0,0,'ZYX'),_color=new T.Color()
export function canvas(w,h,paint){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  paint(c.getContext('2d'),w,h)
  const t=new T.CanvasTexture(c)
  t.colorSpace=T.SRGBColorSpace
  t.anisotropy=8
  return t
}
const axis={s:[0,0,-pi/2],x:[pi/2,0,0],y:[0,0,0]}
export class Kit {
  constructor(mats){this.mats=mats;this.parts={}}
  add(input,c,pos,rot=axis.y,type='metal'){
    const g=input.index?input.toNonIndexed():input
    if(g!==input)input.dispose()
    const rx=rot[0],ry=rot[1],rz=rot[2],px=pos[0],py=pos[1],pz=pos[2]
    if(rx||ry||rz){
      _mat.makeRotationFromEuler(_euler.set(rx,ry,rz,'ZYX'))
      const e=_mat.elements
      e[12]=px;e[13]=py;e[14]=pz
      g.applyMatrix4(_mat)
    }else if(px||py||pz){
      g.translate(px,py,pz)
    }
    const count=g.attributes.position.count
    _color.set(c)
    const cr=_color.r,cg=_color.g,cb=_color.b
    const arr=new Float32Array(count*3),nArr=g.attributes.normal.array
    for(let i=0,k=0;i<count;i++,k+=3){
      const ny=nArr[k+1]
      const lum=ny<0?1+ny*.23:1
      arr[k]=cr*lum
      arr[k+1]=cg*lum
      arr[k+2]=cb*lum
    }
    g.setAttribute('color',new T.BufferAttribute(arr,3))
    ;(this.parts[type]??=[]).push(g)
  }
  // XY machined profile with bevelled cheeks centered on x.
  plate(c,depth,points,x=0,bevel=.09,type='metal'){
    const shape=new T.Shape(points.map(p=>new T.Vector2(...p)))
    const g=new T.ExtrudeGeometry(shape,{depth:depth,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1,steps:1})
    this.add(g,c,[0,0,x-depth/2],axis.y,type)
  }
  block(c,s,y,x,l,h,w,b=.085,type='metal',rotation=0){
    if(!b){this.add(new T.BoxGeometry(l,h,w),c,[s,y,x],[0,0,rotation],type);return}
    b=Math.min(b,l*.23,h*.23,w*.38)
    const d=l*.5-b,t=h*.5-b
    const shape=new T.Shape([[-d,-t],[d,-t],[d,t],[-d,t]].map(v=>new T.Vector2(...v)))
    const g=new T.ExtrudeGeometry(shape,{depth:w-2*b,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelSegments:1})
    g.translate(0,0,b-w/2)
    this.add(g,c,[s,y,x],[0,0,rotation],type)
  }
  tube(c,s,y,x,r,l,dir='s',segments=22,r2=r,type='metal'){
    this.add(new T.CylinderGeometry(r2,r,l,segments),c,[s,y,x],axis[dir],type)
  }
  bake(){
    const out=new T.Group()
    for(const [key,parts] of Object.entries(this.parts)){
      const g=mergeGeometries(parts,false)
      parts.forEach(p=>p.dispose())
      out.add(new T.Mesh(g,this.mats[key]))
    }
    this.parts={}
    return out
  }
}
export function shell(k,c,sections,power=.47,mat='metal',segments=24) {
  const nSec=sections.length,vCount=nSec*segments
  const vertices=new Float32Array(vCount*3),uv=new Float32Array(vCount*2)
  const iCount=((nSec-1)*segments+Math.max(0,segments-2))*6
  const index=vCount>65535?new Uint32Array(iCount):new Uint16Array(iCount)
  const fc=new Float32Array(segments),fs=new Float32Array(segments)
  const f=v=>Math.sign(v)*Math.pow(Math.abs(v),power)
  for(let j=0;j<segments;j++){
    const a=2*pi*j/segments
    fc[j]=f(Math.cos(a));fs[j]=f(Math.sin(a))
  }
  let vp=0,up=0,ip=0
  for(let i=0;i<nSec;i++){
    const sec=sections[i],s=sec[0],y=sec[1],h=sec[2],w=sec[3],x=sec[4]??0
    const vi=i/nSec,off=i*segments
    for(let j=0;j<segments;j++){
      vertices[vp++]=s;vertices[vp++]=y+fc[j]*h;vertices[vp++]=x+fs[j]*w
      uv[up++]=j/segments;uv[up++]=vi
      if(i){
        const b=off+j,u=off+(j+1)%segments
        index[ip++]=b-segments;index[ip++]=u-segments;index[ip++]=b
        index[ip++]=b;index[ip++]=u-segments;index[ip++]=u
      }
    }
  }
  const end=(nSec-1)*segments
  for(let j=1;j<segments-1;j++){
    index[ip++]=0;index[ip++]=j+1;index[ip++]=j
    index[ip++]=end;index[ip++]=end+j;index[ip++]=end+j+1
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(vertices,3))
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  g.setIndex(new T.BufferAttribute(index,1))
  g.computeVertexNormals()
  k.add(g,c,[0,0,0],[0,0,0],mat)
}
