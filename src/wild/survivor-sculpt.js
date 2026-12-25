import {smooth,clamp,lerp} from './land.js'

// Solid shapes as distance fields. Heads, hands and jackets are modelled by
// melting simple volumes together, then a grid is shrink-wrapped onto the
// result. Normals and shade come from the field itself, so two sheets that
// overlap on the same body meet without a seam.
const {abs,min,max,sqrt,hypot,exp,sin,cos,PI}=Math

// Smooth union and cut over a blend width of k.
export const melt=(a,b,k)=>{const h=max(k-abs(a-b),0)/k;return min(a,b)-h*h*k*.25}
export const carve=(a,b,k)=>{const h=max(k-abs(a+b),0)/k;return max(a,-b)+h*h*k*.25}

const turn=([x=0,y=0,z=0]=[])=>{
  const a=cos(x),b=sin(x),c=cos(y),d=sin(y),e=cos(z),f=sin(z)
  // Rows of Rz Ry Rx transposed, so a point goes into the frame of the shape.
  return [c*e,c*f,-d, b*d*e-a*f,b*d*f+a*e,b*c, a*d*e+b*f,a*d*f-b*e,a*c]
}
export function egg([x,y,z],[a,b,c],r){
  const m=r&&turn(r),reach=max(a,b,c)
  const f=(px,py,pz)=>{
    let u=px-x,v=py-y,w=pz-z
    if(m){const p=u,q=v,s=w;u=m[0]*p+m[1]*q+m[2]*s;v=m[3]*p+m[4]*q+m[5]*s;w=m[6]*p+m[7]*q+m[8]*s}
    u/=a;v/=b;w/=c
    const k=sqrt(u*u+v*v+w*w)
    u/=a;v/=b;w/=c
    return k*(k-1)/(sqrt(u*u+v*v+w*w)+1e-9)
  }
  return Object.assign(f,{x,y,z,reach})
}
// A limb through points of [x,y,z,radius].
export function limb(...points){
  let x=0,y=0,z=0,reach=0
  for(const p of points){x+=p[0];y+=p[1];z+=p[2]}
  x/=points.length;y/=points.length;z/=points.length
  for(const p of points)reach=max(reach,hypot(p[0]-x,p[1]-y,p[2]-z)+p[3])
  const s=[]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
    s.push([a[0],a[1],a[2],a[3],dx,dy,dz,b[3]-a[3],1/(dx*dx+dy*dy+dz*dz+1e-12)])
  }
  const f=(px,py,pz)=>{
    let d=1e9
    for(let i=0;i<s.length;i++){
      const q=s[i],u=px-q[0],v=py-q[1],w=pz-q[2]
      let t=(u*q[4]+v*q[5]+w*q[6])*q[8]
      t=t<0?0:t>1?1:t
      const a=u-q[4]*t,b=v-q[5]*t,c=w-q[6]*t,e=sqrt(a*a+b*b+c*c)-q[3]-q[7]*t
      if(e<d)d=e
    }
    return d
  }
  return Object.assign(f,{x,y,z,reach})
}
export function slab([x,y,z],[a,b,c],round,r){
  const m=r&&turn(r),reach=hypot(a,b,c)
  a-=round;b-=round;c-=round
  const f=(px,py,pz)=>{
    let u=px-x,v=py-y,w=pz-z
    if(m){const p=u,q=v,s=w;u=m[0]*p+m[1]*q+m[2]*s;v=m[3]*p+m[4]*q+m[5]*s;w=m[6]*p+m[7]*q+m[8]*s}
    u=abs(u)-a;v=abs(v)-b;w=abs(w)-c
    const i=max(u,0),j=max(v,0),k=max(w,0)
    return sqrt(i*i+j*j+k*k)+min(max(u,v,w),0)-round
  }
  return Object.assign(f,{x,y,z,reach})
}

// Steps of [kind, shape or centre, blend or size, amount]:
//   add / cut melt a shape in or out, push raises the skin around a point.
// A mirrored solid is described by its left half (x>0) only.
export function solid(steps,mirror=true){
  const n=steps.length,kind=new Uint8Array(n),fn=[],k=new Float64Array(n),amt=new Float64Array(n)
  const cx=new Float64Array(n),cy=cx.slice(),cz=cx.slice(),reach=cx.slice(),sx=cx.slice(),sy=cx.slice(),sz=cx.slice()
  steps.forEach(([type,shape,size,amount],i)=>{
    kind[i]=['add','cut','push'].indexOf(type)
    if(type==='push'){
      [cx[i],cy[i],cz[i]]=shape
      const [a,b=a,c=a]=Array.isArray(size)?size:[size]
      sx[i]=1/a;sy[i]=1/b;sz[i]=1/c;amt[i]=amount;fn.push(null)
    }else{cx[i]=shape.x;cy[i]=shape.y;cz[i]=shape.z;reach[i]=shape.reach;k[i]=size;fn.push(shape)}
  })
  return (x,y,z)=>{
    // The fold of the mirror is rounded, or the midline would be a ridge.
    if(mirror)x=sqrt(x*x+1.2e-6)
    let d=1e3
    for(let i=0;i<n;i++){
      const u=x-cx[i],v=y-cy[i],w=z-cz[i]
      if(kind[i]===2){
        const q=u*sx[i],r=v*sy[i],s=w*sz[i],e=q*q+r*r+s*s
        if(e<7)d-=amt[i]*exp(-e)
        continue
      }
      const far=sqrt(u*u+v*v+w*w)-reach[i]
      if(kind[i]?far>k[i]-d:far>d+k[i])continue
      d=kind[i]?carve(d,fn[i](x,y,z),k[i]):melt(d,fn[i](x,y,z),k[i])
    }
    return d
  }
}

const E=4e-4
export function slope(f,p,out=[0,0,0],e=E){
  const [x,y,z]=p,a=f(x+e,y-e,z-e),b=f(x-e,y-e,z+e),c=f(x-e,y+e,z-e),d=f(x+e,y+e,z+e)
  const u=a-b-c+d,v=c-a-b+d,w=b-a-c+d,l=hypot(u,v,w)||1
  out[0]=u/l;out[1]=v/l;out[2]=w/l
  return out
}
// Move a point onto the skin, along the field or a given direction.
export function settle(f,p,steps=4,limit=.02){
  const n=[0,0,0]
  for(let i=0;i<steps;i++){
    const d=f(p[0],p[1],p[2])
    if(abs(d)<2e-5)break
    slope(f,p,n)
    const m=clamp(d,-limit,limit)
    p[0]-=n[0]*m;p[1]-=n[1]*m;p[2]-=n[2]*m
  }
  return p
}
// Where the skin is on the line from `o` along `d`, looking in from outside
// at a distance of `far`. Hidden pockets between the volumes do not matter.
export function march(f,o,d,far=.05){
  let t=far
  for(let i=0;i<20&&f(o[0]+d[0]*t,o[1]+d[1]*t,o[2]+d[2]*t)<.0004;i++)t+=.0025
  for(let i=0;i<60&&t>0;i++){
    const e=f(o[0]+d[0]*t,o[1]+d[1]*t,o[2]+d[2]*t)
    if(e<1.5e-5)break
    t-=max(e*.8,2e-5)
  }
  return [o[0]+d[0]*t,o[1]+d[1]*t,o[2]+d[2]*t]
}
// Shade in hollows: how much of the way out is blocked by the body itself.
const taps=[.0016,.0045,.0095,.018,.03]
export function hollow(f,p,n,scale=1){
  let s=0,w=1,sum=0
  for(const t of taps){
    const h=t*scale,d=f(p[0]+n[0]*h,p[1]+n[1]*h,p[2]+n[2]*h)
    s+=w*clamp((h-d)/h);sum+=w;w*=.78
  }
  return 1-s/sum
}

// Even out a wrapped grid. `pull` says how close the lines should lie: springs
// are stiffer where it is higher. Edge rows stay, wrapped columns are joined.
export function relax(f,grid,{wrap=true,rounds=6,pull=()=>1,hold}={}){
  const nv=grid.length-1,nu=grid[0].length-1
  const w=grid.map((r,j)=>r.map((_,i)=>pull(i/nu,j/nv)))
  let next=grid.map(r=>r.map(p=>p.slice()))
  for(let k=0;k<rounds;k++){
    for(let j=1;j<nv;j++)for(let i=0;i<=nu;i++){
      if(!wrap&&(i===0||i===nu)||hold?.(i,j))continue
      const l=wrap&&i===0?nu-1:i-1,r=wrap&&i===nu?1:i+1
      const a=grid[j][l],b=grid[j][r],c=grid[j-1][i],d=grid[j+1][i],o=grid[j][i]
      const p=(w[j][l]+w[j][i])*.5,q=(w[j][r]+w[j][i])*.5,s=(w[j-1][i]+w[j][i])*.5,t=(w[j+1][i]+w[j][i])*.5,g=1/(p+q+s+t)
      const m=next[j][i]
      for(let e=0;e<3;e++)m[e]=lerp(o[e],(a[e]*p+b[e]*q+c[e]*s+d[e]*t)*g,.8)
      // One step back to the skin along the normal of the grid.
      const x1=b[0]-a[0],y1=b[1]-a[1],z1=b[2]-a[2],x2=d[0]-c[0],y2=d[1]-c[1],z2=d[2]-c[2]
      let nx=y1*z2-z1*y2,ny=z1*x2-x1*z2,nz=x1*y2-y1*x2
      const len=hypot(nx,ny,nz)
      if(len<1e-12)continue
      const e=clamp(f(m[0],m[1],m[2]),-.004,.004)/len
      m[0]-=nx*e;m[1]-=ny*e;m[2]-=nz*e
    }
    [grid,next]=[next,grid]
    for(let j=1;j<nv;j++)for(let i=0;i<=nu;i++)if(!wrap&&(i===0||i===nu)||hold?.(i,j))for(let e=0;e<3;e++)grid[j][i][e]=next[j][i][e]
  }
  return grid
}
export {smooth,clamp,lerp}
