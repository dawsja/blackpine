import * as T from 'three'
import {place} from './infected-atlas.js'

// Collects every surface of a figure into one skinned mesh.
// Regions choose the material in the shader.
export const skin=0,cloth=1,web=2,leather=3,strand=4,eye=5,plain=6,knit=7,metal=8,badge=9,glove=10,balaclava=11,helmetPaint=12
const {hypot}=Math

export function workshop(){
  const pos=[],nor=[],col=[],lay=[],uv=[],cell=[],bone=[],weight=[],index=[]
  const flat=place('flat',.5,.5)
  // `b` is a bone or up to four pairs of bone and weight.
  function vertex(p,n,b,c,region,ao=1,fray=1,gloss=0,u=0,v=0,at=flat){
    pos.push(p[0],p[1],p[2]);nor.push(n[0],n[1],n[2])
    if(typeof c==='number')col.push(c,c,c);else col.push(c[0],c[1],c[2])
    lay.push(region,ao,fray,gloss);uv.push(u,v);cell.push(at[0],at[1])
    if(typeof b==='number'){bone.push(b,0,0,0);weight.push(1,0,0,0)}
    else{
      let sum=0
      for(let i=1;i<b.length;i+=2)sum+=b[i]
      for(let i=0;i<4;i++){bone.push(b[i*2]??0);weight.push((b[i*2+1]??0)/sum)}
    }
    return pos.length/3-1
  }
  const face=(a,b,c)=>index.push(a,b,c)
  // Points in rows. `look(p,n,i,j)` returns the arguments of vertex after the
  // normal. `skip` leaves out cells that another sheet covers.
  function grid(points,normals,look,{flip=false,skip}={}){
    const start=pos.length/3,nv=points.length,nu=points[0].length
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++)vertex(points[j][i],normals[j][i],...look(points[j][i],normals[j][i],i,j))
    for(let j=0;j<nv-1;j++)for(let i=0;i<nu-1;i++){
      if(skip?.(i,j))continue
      const a=start+j*nu+i,b=a+1,c=a+nu,d=c+1
      if(flip)index.push(a,c,b,b,c,d);else index.push(a,b,c,b,d,c)
    }
    return start
  }
  // Copy everything sewn since `from` to the other side of the body.
  function mirror(from,fromIndex,swap){
    const n=pos.length/3
    for(let i=from;i<n;i++){
      pos.push(-pos[i*3],pos[i*3+1],pos[i*3+2]);nor.push(-nor[i*3],nor[i*3+1],nor[i*3+2])
      col.push(col[i*3],col[i*3+1],col[i*3+2])
      for(let k=0;k<4;k++){lay.push(lay[i*4+k]);bone.push(swap[bone[i*4+k]]);weight.push(weight[i*4+k])}
      uv.push(-uv[i*2],uv[i*2+1]);cell.push(lay[i*4]===strand?-cell[i*2]:cell[i*2],cell[i*2+1])
    }
    const m=index.length
    for(let i=fromIndex;i<m;i+=3)index.push(index[i]-from+n,index[i+2]-from+n,index[i+1]-from+n)
  }
  function finish(){
    const g=new T.BufferGeometry(),f=(a,k)=>new T.Float32BufferAttribute(a,k)
    g.setAttribute('position',f(pos,3));g.setAttribute('normal',f(nor,3));g.setAttribute('color',f(col,3))
    g.setAttribute('layer',f(lay,4));g.setAttribute('uv',f(uv,2));g.setAttribute('cell',f(cell,2))
    g.setAttribute('skinIndex',new T.Uint8BufferAttribute(bone,4))
    g.setAttribute('skinWeight',f(weight,4))
    g.setIndex(index)
    return g
  }
  return {vertex,face,grid,mirror,finish,index,mark:()=>[pos.length/3,index.length],count:()=>pos.length/3,pos,nor}
}
// Which way a hair runs, folded onto a square. Hair has no picture in the
// atlas, so it takes the place of the cell there.
export function lying([x,y,z]){
  const l=Math.abs(x)+Math.abs(y)+Math.abs(z)||1
  x/=l;y/=l
  return z<0?[(1-Math.abs(y))*(x<0?-1:1),(1-Math.abs(x))*(y<0?-1:1)]:[x,y]
}
// Normals of a grid of points, from its own shape.
export function gridNormals(points,{wrap=false,flip=false}={}){
  const nv=points.length,nu=points[0].length
  return points.map((row,j)=>row.map((_,i)=>{
    const a=row[i?i-1:wrap?nu-2:0],b=row[i<nu-1?i+1:wrap?1:nu-1],c=points[j?j-1:0][i],d=points[j<nv-1?j+1:nv-1][i]
    const x1=b[0]-a[0],y1=b[1]-a[1],z1=b[2]-a[2],x2=d[0]-c[0],y2=d[1]-c[1],z2=d[2]-c[2]
    let x=y1*z2-z1*y2,y=z1*x2-x1*z2,z=x1*y2-y1*x2
    const l=(hypot(x,y,z)||1)*(flip?-1:1)
    return [x/l,y/l,z/l]
  }))
}
