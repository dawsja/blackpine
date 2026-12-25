import * as T from 'three'
import {smooth,clamp,lerp} from './land.js'
import {atlas,place} from './infected-atlas.js'

// Bodies are sewn from sheets over simple ring tables. The infected and the
// player share the skeleton, the trousers, the boots and the relief atlas.
const {sin,cos,PI,abs,exp,max,min,sign,hypot}=Math
const tau=PI*2
// Regions pick a material in the shared shader and a dye from the wardrobe.
export const skin=0,shirt=1,pants=2,leather=3,hair=4,wet=6,ivory=7,trim=8,outer=9
// Bind pose in metres facing +Z. Palm and finger flexion share the same
// skeletal palette as the rest of the body, including hit testing.
export const pivots=[
 [0,.927,0],[0,1.063,0],[0,1.526,.018],[0,1.613,.034],
 ...[-1,1].flatMap(s=>[[s*.207,1.405,0],[s*.266,1.115,0],[s*.271,.85,0],
   [s*.101,.927,0],[s*.101,.51,0],[s*.101,.093,0]]),
 ...[-1,1].flatMap(s=>[[s*.274,.755,.01],[s*.274,.713,.01]])
]
export const joint=(bone,y,w)=>p=>[bone,bone+1,1-smooth(y-w,y+w,p[1])]

export function builder(fine){
  const p=[],normals=[],color=[],bones=[],types=[],uv=[],at=[],index=[]
  function vertex(point,normal,bone,type,tint,fray,metric,cell){
    p.push(point[0],point[1],point[2])
    if(normal)normals.push(normal[0],normal[1],normal[2]);else normals.push(NaN,0,0)
    if(typeof tint==='number')color.push(tint,tint,tint);else color.push(tint[0],tint[1],tint[2])
    const b=typeof bone==='function'?bone(point):bone
    if(typeof b==='number')bones.push(b,b,0);else bones.push(b[0],b[1],b[2])
    types.push(type,fray);uv.push(metric[0]*3.6,metric[1]*3.6);at.push(cell[0],cell[1])
  }
  // A grid over a smooth base shape. Lighting comes from the base normal and
  // the baked relief, the outline from the same relief as displacement.
  function sheet({nu,nv,shape,bone,type,tint=1,tile='flat',map=(u,v)=>[u,v],depth=1,wrap=true,fray=()=>1,us,vs,bulge,smoothed=false}){
    const {lift}=atlas(),start=p.length/3,grid=[]
    us??=Array.from({length:nu+1},(_,i)=>i/nu)
    vs??=Array.from({length:nv+1},(_,i)=>i/nv)
    nu=us.length-1;nv=vs.length-1
    for(const v of vs)grid.push(us.map(u=>shape(u,v)))
    let along=0
    for(let j=0;j<=nv;j++){
      let round=0
      if(j){const a=grid[j][nu>>1],b=grid[j-1][nu>>1];along+=hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])}
      for(let i=0;i<=nu;i++){
        const a=grid[j][i],l=grid[j][i?i-1:wrap?nu-1:0],r=grid[j][i<nu?i+1:wrap?1:nu]
        const d=grid[max(0,j-1)][i],t=grid[min(nv,j+1)][i]
        const x1=r[0]-l[0],y1=r[1]-l[1],z1=r[2]-l[2],x2=t[0]-d[0],y2=t[1]-d[1],z2=t[2]-d[2]
        let n=[y1*z2-z1*y2,z1*x2-x1*z2,x1*y2-y1*x2]
        const size=hypot(n[0],n[1],n[2])
        // A ring that has closed to a point keeps the axis of the sheet.
        n=size>1e-9?n.map(k=>k/size):[0,j>nv/2?1:-1,0]
        if(i)round+=hypot(a[0]-grid[j][i-1][0],a[1]-grid[j][i-1][1],a[2]-grid[j][i-1][2])
        const u=us[i],v=vs[j],[mu,mv]=map(u,v)
        let h=tile==='flat'?0:lift(tile,mu,mv,.3/nu,.3/nv)*(typeof depth==='function'?depth(v):depth)
        if(bulge)h+=bulge(a,u,v,i,j)
        const q=[a[0]+n[0]*h,a[1]+n[1]*h,a[2]+n[2]*h]
        vertex(q,smoothed?null:n,bone,type,typeof tint==='function'?tint(q,u,v,h):tint,fray(u,v,a),[round,along],
          tile==='flat'?place('flat',.5,.5):place(tile,mu,mv))
      }
    }
    const n=nu+1
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
      const a=start+j*n+i,b=a+1
      index.push(a,b,a+n,b,b+n,a+n)
    }
    if(smoothed&&wrap)for(let j=0;j<=nv;j++)seams.push(start+j*n,start+j*n+nu)
  }
  const seams=[]
  // Rings from a table of [y, x, z, half width, front depth, back depth].
  function rings(table){
    const out=[]
    return (a,t,box=1)=>{
      const k=t*(table.length-1),i=min(table.length-2,Math.floor(k)),f=k-i
      const z=table[max(0,i-1)],b=table[i],c=table[i+1],e=table[min(table.length-1,i+2)]
      for(let q=0;q<6;q++){
        const m0=(c[q]-z[q])/2,m1=(e[q]-b[q])/2,f2=f*f,f3=f2*f
        out[q]=(2*f3-3*f2+1)*b[q]+(f3-2*f2+f)*m0+(3*f2-2*f3)*c[q]+(f3-f2)*m1
      }
      const s=sin(a),c1=cos(a)
      return [out[1]+sign(s)*abs(s)**box*out[3],out[0],out[2]+sign(c1)*abs(c1)**box*(c1>0?out[4]:out[5])]
    }
  }
  function tube(path,n,bone,type,tint=1){
    const start=p.length/3
    let ux=1,uy=0,uz=0
    n=fine?n:max(3,n-2)
    path.forEach(([x,y,z,r,flat=1,t=tint],i)=>{
      const a=path[max(0,i-1)],b=path[min(path.length-1,i+1)]
      let dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],l=hypot(dx,dy,dz)||1
      dx/=l;dy/=l;dz/=l
      if(!i&&abs(dx)>.8){ux=0;uy=0;uz=1}
      const k=ux*dx+uy*dy+uz*dz
      ux-=k*dx;uy-=k*dy;uz-=k*dz;l=hypot(ux,uy,uz)||1;ux/=l;uy/=l;uz/=l
      const vx=uy*dz-uz*dy,vy=uz*dx-ux*dz,vz=ux*dy-uy*dx
      for(let j=0;j<n;j++){
        const c=cos(-j*tau/n)*r,s=sin(-j*tau/n)*r*flat
        vertex([x+ux*c+vx*s,y+uy*c+vy*s,z+uz*c+vz*s],null,bone,type,t,1,[j/n*r*6,y],place('flat',.5,.5))
      }
    })
    for(let i=1;i<path.length;i++)for(let j=0;j<n;j++){
      const a=start+(i-1)*n+j,b=start+(i-1)*n+(j+1)%n
      index.push(a,a+n,b,b,a+n,b+n)
    }
  }
  function ball(x,y,z,w,h,d,bone,type,tint=1,n=10){
    n=fine?n:max(4,n>>1)
    sheet({nu:n,nv:max(3,n>>1),bone,type,tint,shape:(u,v)=>{
      const a=u*tau,t=PI*(v-.5)
      return [x+sin(a)*cos(t)*w,y+sin(t)*h,z+cos(a)*cos(t)*d]
    }})
  }
  function finish(){
    const g=new T.BufferGeometry()
    for(const [name,data,size] of [['position',p,3],['color',color,3],['joints',bones,3],['region',types,2],['uv',uv,2],['cell',at,2]])
      g.setAttribute(name,new T.Float32BufferAttribute(data,size))
    g.setIndex(index);g.computeVertexNormals()
    const n=g.attributes.normal
    for(let i=0;i<seams.length;i+=2){
      const a=seams[i],b=seams[i+1],x=n.getX(a)+n.getX(b),y=n.getY(a)+n.getY(b),z=n.getZ(a)+n.getZ(b),l=hypot(x,y,z)||1
      n.setXYZ(a,x/l,y/l,z/l);n.setXYZ(b,x/l,y/l,z/l)
    }
    for(let i=0;i<n.count;i++)if(!Number.isNaN(normals[i*3]))n.setXYZ(i,normals[i*3],normals[i*3+1],normals[i*3+2])
    return g
  }
  return {vertex,sheet,rings,tube,ball,finish,index,count:()=>p.length/3}
}

// Lines of the mesh are closest where a face changes fastest.
export function spread(n,density){
  const m=400,sum=[0]
  for(let i=0;i<m;i++)sum.push(sum[i]+density((i+.5)/m))
  const out=[]
  for(let i=0,k=0;i<=n;i++){
    const goal=sum[m]*i/n
    while(k<m-1&&sum[k+1]<goal)k++
    out.push(clamp((k+(goal-sum[k])/(sum[k+1]-sum[k]))/m))
  }
  return out
}

// Height of a ring table at a share of its length, matching rings().
export function bodyY(table,t){
  const k=clamp(t)*(table.length-1),i=min(table.length-2,Math.floor(k)),f=k-i
  return lerp(table[i][0],table[i+1][0],f)
}

// One trouser leg from waist to cuff. The inner edge converges into the centre
// seam. Above the crotch both strips form a single continuous waistband.
export function trouserLeg({sheet,rings},s,{tile,wide=.95,fine,cuff=true}){
  const rot=0,leg=s<0?7:13,l=s*.101,knee=joint(leg,.51,.081)
  const legRows=[[.082,l,-.006,.057,.068,.066],[.13,l,-.007,.06,.064,.066],[.2,l,-.007,.058,.058,.066],[.28,l,-.01,.06,.059,.071],
    [.36,l,-.011,.063,.063,.074],[.43,l,-.006,.065,.067,.071],[.49,l,.003,.068,.073,.069],[.54,l,.005,.07,.076,.071],[.6,l,.004,.074,.078,.077],
    [.67,l,.002,.08,.083,.086],[.74,l,-.001,.086,.09,.099],[.8,l,-.004,.092,.096,.111],[.86,l,-.006,.092,.1,.116],[.92,l,-.006,.088,.1,.111],[.975,l,-.006,.081,.096,.102]]
  const trouser=rings(legRows)
  sheet({nu:fine?22:9,vs:fine?Array.from({length:30},(_,i)=>i/29):[0,.08,.2,.34,.46,.56,.68,.8,.9,1],type:pants,tile,
    bone:p=>p[1]>.702?[leg,rot,smooth(.702,.872,p[1])]:knee(p),
    shape:(u,v)=>{
      const a=(u-.5)*tau,q=trouser(a,v,.96),t=smooth(.775,.862,q[1]),w=.176-.016*smooth(.86,.96,q[1]),k=sin(a)*s
      q[0]=l+(q[0]-l)*wide
      q[0]=q[0]*(1-t)+s*max(0,k)*w*t
      q[2]*=1+.08*t*abs(k)
      return q
    },
    map:(u,v)=>[s>0?u:1-u,clamp((bodyY(legRows,v)-.07)/.92)],fray:(u,v)=>cuff?.02+v:1,
    tint:(p,u,v)=>(1-.3*smooth(.84,.79,p[1])*smooth(.05,.0,abs(p[0])))*(v<.01?.6:1)})
  return l
}
// Sole, vamp and shaft in one sheet around the ankle. The outline narrows at
// the arch and the toe drops towards the ground.
export function boot({sheet,tube},l,s,bone,kind,fine){
  const shaft=kind?.135:.198
  const outline=(a,y)=>{
    const c=cos(a),n=sin(a),toe=max(0,c)
    const rise=smooth(.036,.105,y),up=smooth(.03,.052,y)
    const long=lerp(.176,.052,rise**.72)-.014*smooth(.02,.07,y),back=lerp(.072,.062,rise)
    let w=lerp(.047,.045,rise)*(1-.12*(1-rise)*toe**6)
    w*=1-.1*(1-rise)*exp(-(((c-.1)/.35)**2))*(n*s<0?1:.2)
    const z=c>0?long*c**.86:back*c
    return [l+sign(n)*abs(n)**.82*w*(1-.035*up)+s*.006*toe*(1-rise),z*(1-.02*up)+.002]
  }
  const ys=fine?[.004,.004,.018,.03,.034,.05,.066,.082,.098,.115,.134,.155,.176,.198]:[.004,.004,.034,.066,.1,.15,.198]
  const vs=ys.map((_,i)=>i/(ys.length-1))
  sheet({nu:fine?20:9,vs,type:leather,tile:'boot',bone,
    shape:(u,v)=>{
      const j=Math.round(v*(ys.length-1)),y=min(shaft,ys[j]),a=(u-.5)*tau,[x,z]=outline(a,y),k=j===0?.05:1
      const toe=max(0,cos(a))**5*smooth(.05,0,y)*.008
      return [l+(x-l)*k,y+toe+(ys[j]>shaft?0:0),z*k]
    },
    map:(u,v)=>[u,clamp(min(shaft,ys[Math.round(v*(ys.length-1))])/.2)],
    tint:(p,u,v)=>{const y=ys[Math.round(v*(ys.length-1))];return y<.031?(kind?1.5:.34):kind&&y>shaft-.012?.7:1}})
  if(!fine)return
  for(let i=0;i<(kind?4:6);i++){
    const y=.081+i*.0165,[,z]=outline(0,y),w=.021
    tube([[l-w,y-.003,z-.011,.0022],[l-w*.4,y+.002,z+.0015,.0024],[l+w*.4,y+.002,z+.0015,.0024],[l+w,y-.003,z-.011,.0022]],4,bone,trim,kind?[.2,.19,.17]:[.1,.08,.055])
  }
}
