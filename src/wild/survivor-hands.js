import * as T from 'three'
import {solid,egg,limb,slope,march,hollow,smooth,clamp,lerp} from './survivor-sculpt.js'
import {gridNormals,glove,plain} from './survivor-sew.js'
import {plans,bones as B,fingers,digits,handBasis,foreLine,armLine} from './survivor-frame.js'
import {swap} from './survivor-head.js'

// Padded gloves in the cut and colours of the first-person pair: knitted
// khaki back, suede palm, a moulded guard over the knuckles.
const {sin,cos,abs,max,min,PI,hypot,sign}=Math
const tau=2*PI
const cm=(x,y,z)=>[x*.01,y*.01,z*.01]
const khaki=[.2,.165,.105],suede=[.12,.086,.05],guard=[.034,.034,.031]
const unit=a=>{const l=hypot(...a)||1;return a.map(k=>k/l)}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k]

// Axis a finger bends around, in the frame of the left hand.
export const flexAxis=d=>{const f=fingers[d];return unit(cross(unit(f.dir),(f.out??[0,1,0]).map(k=>-k)))}

export function hands(shop,look,fine){
  const p=plans[look],k=p.hand/.01,mark=shop.mark()
  const wrist=new T.Vector3(...p.arm).addScaledVector(armLine,p.upper).addScaledVector(foreLine,p.lower),[hx,hy,hz]=handBasis()
  const spin=q=>[hx.x*q[0]+hy.x*q[1]+hz.x*q[2],hx.y*q[0]+hy.y*q[1]+hz.y*q[2],hx.z*q[0]+hy.z*q[1]+hz.z*q[2]]
  const place=q=>{const s=spin(q);return [wrist.x+s[0]*k,wrist.y+s[1]*k,wrist.z+s[2]*k]}
  const steps=[['add',limb([-.03,0,0,.026],[.004,0,0,.0265]),.001]]
  const chain={}
  for(const d of digits){
    const f=fingers[d],dir=unit(f.dir),at=[cm(...f.at)]
    for(const l of f.long)at.push(add(at.at(-1),dir,l*.01))
    chain[d]={at,dir,r:f.thick.map(t=>t*.0089),long:f.long.map(l=>l*.01),out:unit(f.out??[0,1,0])}
    if(d!=='thumb'){
      // Bones of the palm fan out from the wrist to the knuckles.
      const [x,y,z]=at[0];steps.push(['add',limb([.008,.0005,z*.45,.0165],[x*.6,y+.002,z*.82,.0135],[x,y,z,chain[d].r[0]*1.12]),.012])
      steps.push(['push',[x-.001,y+.0105,z],[.007,.006,.006],.0016])
    }
  }
  steps.push(['add',egg(cm(3.2,-.95,2.05),cm(3.1,1.45,1.55),[0,.35,0]),.013],['add',egg(cm(3.9,-.85,-2.35),cm(3.7,1.35,1.2),[0,-.05,0]),.012],
    ['push',cm(5.6,-1.9,-.3),cm(1.6,1,1.5),-.0022])
  const tip=d=>{const c=chain[d],r=c.r,e=c.at
    // Pads between the joints, slightly thicker knuckles.
    return limb([...e[0],r[0]*1.02],[...add(e[0],c.dir,c.long[0]*.5),r[0]*.95],[...e[1],r[1]*1.03],[...add(e[1],c.dir,c.long[1]*.5),r[1]*.94],[...e[2],r[2]*1.02],[...add(e[2],c.dir,c.long[2]*.55),r[2]*.98],[...add(e[3],c.dir,-r[2]*.92),r[2]*.9])}
  const own=Object.fromEntries(digits.map(d=>[d,tip(d)]))
  const all=solid([...steps,...digits.map(d=>['add',own[d],d==='thumb'?.012:.005])],false)
  const palm=solid([...steps,['add',limb([...chain.thumb.at[0],chain.thumb.r[0]*1.05],[...add(chain.thumb.at[0],chain.thumb.dir,.012),chain.thumb.r[0]]),.014]],false)
  const N=n=>fine?n:max(4,Math.round(n*.45))
  const colour=(q,n,tipward=0)=>{
    // Suede wraps from the palm round the sides of the fingers.
    const s=smooth(-.05,-.3,n[1]+.25*tipward*0)
    return [s>.5?suede:khaki,s>.5?0:1]
  }
  function sew(points,bone,{wrap=true,normals,tint,field=all,ao=1}={}){
    const base=gridNormals(points,{wrap})
    let vote=0
    points.forEach((r,j)=>r.forEach((q,i)=>{vote+=dot(base[j][i],slope(field,q))}))
    const flip=vote<0
    if(flip)for(const r of base)for(const n of r){n[0]*=-1;n[1]*=-1;n[2]*=-1}
    const no=normals?points.map((r,j)=>r.map((q,i)=>normals(q,i,j)??base[j][i])):base
    let along=0
    const len=points.map((r,j)=>{if(j)along+=hypot(...add(r[0],points[j-1][0],-1));return along})
    shop.grid(points.map(r=>r.map(place)),no.map(r=>r.map(spin)),(_,__,i,j)=>{
      const q=points[j][i],n=no[j][i],[c,cloth]=tint?.(q,n,i,j)??colour(q,n)
      return [bone(q,i,j),c,cloth===2?plain:glove,ao*hollow(all,add(q,n,.0004),n,.8),cloth===2?1:cloth,cloth===2?.5:0,i/(points[0].length-1)*.07,len[j]]
    },{flip})
  }
  const hand=B.handL
  // Palm and back, as rings from the cuff to the roots of the fingers.
  {
    const nv=N(20),nu=N(30),points=[]
    for(let j=0;j<=nv;j++){
      const x=lerp(-.02,.0915,j/nv),row=[],end=smooth(.082,.0915,x)
      for(let i=0;i<=nu;i++){
        const a=i/nu*tau,o=[x-.012*0,lerp(0,.001,j/nv),lerp(0,-.001,j/nv)],s=[0,cos(a)*.62,sin(a)],l=hypot(...s),e=march(palm,o,s.map(v=>v/l),.07)
        // Knuckles lie on an arc, so the last rings bow forwards.
        const bow=.0+.01*smooth(.055,.09,x)*(1-((e[2]-.008)/.036)**2)-.006*smooth(.05,.09,x)
        const m=end?[lerp(e[0],o[0],end*.92),lerp(e[1],o[1],end*.92),e[2]*(1-.0*end)]:e
        m[0]+=bow;row.push(m)
      }
      points.push(row)
    }
    sew(points,q=>{const w=smooth(.085,.1,q[0])*.35;return w>.01?[hand,1-w,B[q[2]>.017?'index0L':q[2]>-.003?'middle0L':q[2]>-.021?'ring0L':'little0L'],w]:hand},{normals:(q,i,j)=>j>nv-3?null:slope(palm,q)})
  }
  for(const d of digits){
    const c=chain[d],f=own[d],nv=N(24),nu=N(14),total=c.long[0]+c.long[1]+c.long[2],points=[],side=unit(cross(c.dir,c.out)),up=cross(side,c.dir),start=d==='thumb'?-.004:-.007
    const len=[]
    for(let j=0;j<=nv;j++){
      const t=j/nv,round=c.r[2]*.9,l=t<.8?lerp(start,total-round,t/.8):total-round,cap=t<.8?0:(t-.8)/.2*PI/2
      const o=add(c.at[0],c.dir,l),row=[]
      for(let i=0;i<=nu;i++){
        const a=i/nu*tau,s=unit(add(add(up.map(e=>e*cos(a)*cos(cap)),side,sin(a)*cos(cap)),c.dir,sin(cap)+(j===nv?1e-3:0)))
        const q=march(f,o,s,.03)
        // Fingertips are flatter underneath, with a seam at the side.
        row.push(q)
      }
      points.push(row);len.push(l)
    }
    const ids=[0,1,2].map(i=>B[d+i+'L']),a1=c.long[0],a2=a1+c.long[1],w=.0065
    sew(points,(q,i,j)=>{
      const l=dot(add(q,c.at[0],-1),c.dir),h=smooth(.004,-.009,l)*(d==='thumb'?.8:1),m=smooth(a1-w,a1+w,l),e=smooth(a2-w,a2+w,l)
      return [ids[0],(1-m)*(1-h),ids[1],m*(1-e),ids[2],m*e,hand,h]
    },{field:f,normals:(q,i,j)=>{const l=len[j];const n=slope(all,q,[0,0,0],3e-4),g=slope(f,q,[0,0,0],3e-4),b=smooth(.022,.006,l);return unit([lerp(g[0],n[0],b),lerp(g[1],n[1],b),lerp(g[2],n[2],b)])},
      tint:(q,n)=>{const l=dot(add(q,c.at[0],-1),c.dir),b=dot(n,c.out),pad=b>.35&&(abs(l-a1*.52)<.0085||abs(l-a1-c.long[1]*.52)<.0055)
        return pad?[guard,0]:b<.1||l>a2+.004?[suede,0]:[khaki,1]}})
  }
  // Guard over the four knuckles, with a ridge on each.
  {
    const nu=N(26),nv=N(8),points=[]
    for(let j=0;j<=nv;j++){
      const row=[],v=j/nv
      for(let i=0;i<=nu;i++){
        const u=i/nu,z=lerp(.0365,-.037,u),x=.088-.32*Math.abs(z-.006)**1.35*2.2+(v-.5)*.031,o=[x,.0,z]
        const q=march(all,o,[0,1,0],.04),e=min(u,1-u)*2.4,g=min(v,1-v)*2.2,k=smooth(0,.35,min(e,g)),ridge=max(...['index','middle','ring','little'].map(d=>Math.exp(-(((z-chain[d].at[0][2])/.0062)**2))))
        row.push([q[0],q[1]+(-.001+.0042*k+.003*k*ridge),q[2]])
      }
      points.push(row)
    }
    sew(points,(q)=>{const w=smooth(.084,.1,q[0])*.5,z=q[2];return [hand,1-w,B[z>.0175?'index0L':z>-.002?'middle0L':z>-.021?'ring0L':'little0L'],w]},{wrap:false,tint:()=>[guard,2]})
  }
  // Cuff with its strap, wide enough to swallow the end of the sleeve.
  {
    const nu=N(28),r=[[-.034,.93],[-.034,1.02],[-.03,1.05],[-.016,1.04],[-.004,1.01],[.004,1.0],[.008,.96]],points=r.map(([x,g])=>Array.from({length:nu+1},(_,i)=>{const a=i/nu*tau;return [x,cos(a)*.0305*g,sin(a)*.0345*g]}))
    sew(points,q=>[hand,smooth(-.045,-.012,q[0]),B.twistL,1-smooth(-.045,-.012,q[0])],{tint:(q,n,i,j)=>[khaki.map(e=>e*(j<2||j>5?.45:.95)),1]})
    const band=[[-.024,1.03],[-.023,1.1],[-.008,1.09],[-.007,1.0]].map(([x,g])=>Array.from({length:nu+1},(_,i)=>{const a=i/nu*tau;return [x,cos(a)*.0305*g,sin(a)*.0345*g]}))
    sew(band,q=>[hand,smooth(-.045,-.012,q[0]),B.twistL,1-smooth(-.045,-.012,q[0])],{tint:()=>[guard,0]})
  }
  shop.mirror(...mark,swap)
}
