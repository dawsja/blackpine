import {fingers,digits,handBasis} from './survivor-frame.js'

// How the gloves close around things. A hand is placed by a point of its palm,
// then every finger bends joint by joint until it touches.
const {sin,cos,abs,max,min,hypot,sqrt,PI}=Math
const unit=a=>{const l=hypot(...a)||1;return a.map(k=>k/l)}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k]
function about(v,n,t){const c=cos(t),s=sin(t),d=dot(v,n)*(1-c),q=cross(n,v);return [v[0]*c+q[0]*s+n[0]*d,v[1]*c+q[1]*s+n[1]*d,v[2]*c+q[2]*s+n[2]*d]}
const deg=PI/180

const chains=digits.map(d=>{
  const f=fingers[d],dir=unit(f.dir),out=unit(f.out??[0,1,0])
  return {d,at:f.at,dir,axis:unit(cross(dir,out.map(k=>-k))),long:f.long,r:f.thick.map(t=>t*.89)}
})
// Joints and tip of one finger in the frame of the left glove, centimetres.
// `bend` holds the three angles, `turn` swings the thumb across the palm.
export function finger(i,bend,turn=0){
  const c=chains[i],x=[1,0,0]
  let dir=c.dir,axis=c.axis,p=c.at
  if(i===0&&turn){dir=about(dir,x,turn);axis=about(axis,x,turn)}
  const out=[p]
  let sum=0
  for(let j=0;j<3;j++){sum+=bend[j];const d=about(dir,axis,sum);p=add(p,d,c.long[j]);out.push(p)}
  return out
}
// Close all fingers on a solid given in the frame of the glove.
export function close(solid,{turn=.8,most=[78,104,74],least=[4,8,5],thumb=[34,46,52],fixed={}}={}){
  const pose=new Float64Array(16)
  pose[15]=turn
  for(let i=0;i<5;i++){
    if(fixed[i]){fixed[i].forEach((a,j)=>{pose[i*3+j]=a*deg});continue}
    const c=chains[i],limit=i?most:thumb,bend=(i?least:[0,0,0]).map(a=>a*deg),free=[1,1,1]
    const deep=()=>{
      // Which segment goes into the solid first, or -1.
      const p=finger(i,bend,turn)
      for(let j=0;j<3;j++)for(let k=1;k<=4;k++){
        const t=j===2?k/4.6:k/4,q=[0,1,2].map(e=>p[j][e]+(p[j+1][e]-p[j][e])*t)
        if(solid(q)<c.r[j]*.86)return j
      }
      return -1
    }
    for(let n=0;n<70&&(free[0]||free[1]||free[2]);n++)for(let j=0;j<3;j++){
      if(!free[j])continue
      const step=[1.35,1.75,1.2][j]*deg
      bend[j]+=step
      const hit=deep()
      if(hit>=j||bend[j]>limit[j]*deg){bend[j]-=step;for(let k=0;k<=j;k++)free[k]=0}
    }
    bend.forEach((a,j)=>{pose[i*3+j]=a})
  }
  return pose
}
export const curl=(m,p,d,{turn=.35,thumb=[8,16,14],fan=0}={})=>{
  const o=new Float64Array(16);o[15]=turn
  for(let i=0;i<5;i++){const k=1+fan*(i-1);o[i*3]=(i?m*k:thumb[0])*deg;o[i*3+1]=(i?p*k:thumb[1])*deg;o[i*3+2]=(i?d*k:thumb[2])*deg}
  return o
}
export const shapes={
  rest:curl(20,28,16,{fan:.12}),open:curl(4,9,6,{turn:.1,thumb:[0,6,4]}),flat:curl(9,14,9,{turn:.25,fan:.06}),
  claw:curl(24,46,30,{turn:.55,thumb:[10,24,22]}),fist:curl(74,96,58,{turn:1.05,thumb:[22,42,40]}),
  rail:curl(52,72,36,{turn:.95,thumb:[18,34,30]}),press:curl(26,30,18,{turn:.5,thumb:[4,16,10]}),pinch:curl(44,38,22,{turn:1.05,thumb:[14,24,22]})
}

const box=(c,h,r,m)=>p=>{
  let q=[p[0]-c[0],p[1]-c[1],p[2]-c[2]]
  if(m)q=[dot(q,m[0]),dot(q,m[1]),dot(q,m[2])]
  const x=abs(q[0])-h[0]+r,y=abs(q[1])-h[1]+r,z=abs(q[2])-h[2]+r
  return hypot(max(x,0),max(y,0),max(z,0))+min(max(x,y,z),0)-r
}
const bar=(a,b,r)=>p=>{const d=add(b,a,-1),q=add(p,a,-1),t=max(0,min(1,dot(q,d)/dot(d,d)));return hypot(...add(q,d,-t))-r}
const union=(...f)=>p=>min(...f.map(g=>g(p)))

// Where hands go on every gun, in centimetres of the gun: muzzle +X, top +Y,
// its right side +Z. `slide` is how far the support hand may come back.
export const guns={
  ak:{hold:25.5,slide:3,under:-2.75,wide:2.45,butt:-36.6,heel:-4.4,sight:5.33,muzzle:54.8,bore:0,mag:[13.8,-15,0]},
  mp5:{hold:23,slide:1.5,under:-2.7,wide:2.4,butt:-30.4,heel:-3,sight:4.62,muzzle:34.9,bore:.6,mag:[11.8,-14,0]},
  carbine:{hold:26.5,slide:3.5,under:-2.7,wide:2.4,butt:-34.3,heel:-4.4,sight:5.97,muzzle:51.9,bore:.8,mag:[12.8,-13.5,0]},
  shotgun:{hold:31,slide:3,under:-2.75,wide:2.45,butt:-34.3,heel:-4.4,sight:4.17,muzzle:63.9,bore:.5,mag:[12.1,-12,0]},
  scout:{hold:26,slide:4,under:-2.7,wide:2.4,butt:-39.2,heel:-3.6,sight:6.08,muzzle:68.7,bore:.4,mag:[11.4,-8.6,0]},
  usp:{pistol:true,butt:0,heel:0,sight:2.31,muzzle:16.2,bore:1,mag:[-1.1,-9.5,0]},
  knife:{knife:true,butt:0,heel:0,sight:0,muzzle:25.4,bore:0}
}
function frameOf(f,n,side){
  const F=unit(f),N=unit(add(n,F,-dot(n,F))),T=cross(F,N)
  return {F,N,T:side>0?T:T.map(k=>-k)}
}
// `at` is the point of the thing that touches the palm at `palm` in the glove.
function lay(side,f,n,at,palm,scale,solid,options){
  const m=frameOf(f,n,side)
  const from=q=>add(add(add([0,0,0],m.F,q[0]*scale),m.N,q[1]*scale),m.T,q[2]*scale)
  const wrist=add(at,from(palm),-1)
  const bend=solid?close(q=>solid(add(wrist,from(q)))/scale,options):null
  return {wrist,F:m.F,N:m.N,T:m.T,bend,scale}
}
const kept=new Map()
export function gripOf(id,scale){
  const key=id+scale
  if(kept.has(key))return kept.get(key)
  const g=guns[id]
  let right,left
  if(g.knife){
    // A closed fist, the blade leaves it on the side of the thumb.
    const handle=bar([-6,0,0],[6,0,0],1.55)
    right=lay(-1,[0,-1,.12],[0,.1,1],[-.9,.25,1.5],[6.1,-1.9,.3],scale,handle,{turn:1.05,thumb:[26,44,40]})
    left=null
  }else{
    const x=y=>g.pistol?.5+.17*(y+4):-.6+.31*(y+4)
    const a=[x(-3.6),-3.6,0],b=[x(-14.6),-14.6,0],up=unit(add(a,b,-1)),fwd=cross(up,[0,0,1])
    const handle=box([(a[0]+b[0])/2,-9.1,0],[g.pistol?2.75:2.35,5.6,1.75],1.2,[fwd,up,[0,0,1]])
    const f=[.97,.05,-.17],trigger=g.pistol?[31,36,22]:[27,40,24]
    right=lay(-1,f,[.17,.0,.98],[x(-7.4)-1.2,-7.3,1.55],[5.3,-1.95,0],scale,handle,{turn:1.12,thumb:[20,34,30],fixed:{1:trigger}})
    // Off the trigger the first finger lies along the frame.
    right.rest=right.bend.slice();[5,14,8].forEach((d,j)=>{right.rest[3+j]=d*deg})
    if(g.pistol){
      const m=right,s=scale,knuckles=[1,2,3,4].map(i=>{const p=finger(i,right.bend.subarray(i*3,i*3+3)).map(q=>add(add(add(m.wrist,m.F,q[0]*s),m.N,q[1]*s),m.T,q[2]*s));return union(bar(p[0],p[1],.95),bar(p[1],p[2],.9),bar(p[2],p[3],.85))})
      left=lay(1,[.86,-.12,.5],[-.42,-.1,-.9],[1.2,-8.9,-2.9],[6.2,-1.9,.2],scale,union(handle,...knuckles),{turn:.35,thumb:[10,14,10],most:[74,96,60],fixed:{0:[6,12,8]}})
    }else{
      const fore=p=>box([0,(g.under+3)/2,0],[14,(3-g.under)/2,g.wide],.9)([p[0]*.0,p[1],p[2]])
      left=lay(1,[.62,.2,.76],[.12,-.985,.16],[0,g.under,-.35],[7,-1.75,.1],scale,fore,{turn:.12,thumb:[14,20,14]})
      // Fingers of the hand on the magazine close around its front.
      const magazine=box(g.mag,[2.9,7,1.6],.7)
      left.mag=lay(1,[.94,.1,.33],[-.32,-.02,-.95],[g.mag[0]-.6,g.mag[1]-2,-1.6],[5.6,-1.9,0],scale,magazine,{turn:.8})
    }
    if(g.pistol)left.mag=lay(1,[.9,.35,.2],[0,-.98,-.1],[g.mag[0],-14.4,-.2],[6,-1.9,0],scale,box([g.mag[0],-12,0],[2.6,2.4,1.6],.6),{turn:.6})
  }
  const out={right,left,gun:g}
  kept.set(key,out)
  return out
}
// Other things to hold: the rim of a wheel, a rail, a brake toggle. The palm
// touches at the origin, the bar runs along the thumb.
export function barGrip(radius,scale){
  const key='bar'+radius+scale
  if(!kept.has(key))kept.set(key,close(q=>hypot((q[0]-6.3),(q[1]+1.9+radius/scale))-radius/scale,{turn:1.05,thumb:[22,42,36]}))
  return kept.get(key)
}
export {handBasis}
