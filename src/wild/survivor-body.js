import {solid,egg,limb,slab,melt,slope,march,hollow,smooth,clamp,lerp} from './survivor-sculpt.js'
import {gridNormals,cloth,web,leather,plain,metal,badge} from './survivor-sew.js'
import {plans,bones as B,armLine,foreLine} from './survivor-frame.js'
import {place} from './infected-atlas.js'
import {rng} from './land.js'

// Jacket, trousers, boots and everything strapped on. Solids give the build of
// each person, sheets are laid on them and creased where cloth bunches up.
const {sin,cos,abs,exp,max,min,PI,hypot,sign,atan2}=Math
const tau=2*PI
const arm=armLine.toArray(),fore=foreLine.toArray()
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const unit=a=>{const l=hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l]}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]

// Measures of the clothed bodies in metres.
export const cuts={
  male:{hem:.872,top:1.512,neck:1.522,axis:1.4,belt:.985,cage:[[.872,.187,.125,.14],[1,.175,.122,.122],[1.09,.166,.12,.11],[1.2,.18,.128,.118],[1.31,.196,.135,.13],[1.4,.19,.12,.13],[1.46,.13,.075,.11],[1.492,.078,.055,.088]],
    trunk:[
      ['add',egg([0,.92,-.007],[.177,.23,.129]),.001],
      ['add',egg([0,1.09,-.002],[.153,.19,.11]),.05],
      ['add',egg([0,1.275,-.012],[.186,.225,.134]),.05],
      ['add',egg([.074,1.352,.05],[.096,.084,.072]),.05],
      ['add',egg([.088,1.33,-.082],[.092,.14,.058]),.05],
      ['add',egg([.075,.93,-.085],[.09,.095,.062]),.05],
      ['add',limb([0,1.47,-.032,.056],[.1,1.47,-.03,.054],[.176,1.453,-.018,.064]),.05],
      ['add',limb([.028,1.546,-.05,.034],[.112,1.494,-.042,.04]),.05]],
    sleeve:[.069,.0655,.0605,.054,.056,.0525,.043,.0405],
    legs:[['add',egg([0,.945,-.006],[.166,.2,.12]),.001],['add',egg([.075,.92,-.085],[.086,.095,.055]),.05]],
    leg:[[.95,.092,-.004,.09],[.86,.095,-.004,.095],[.74,.098,.002,.089],[.62,.1,.006,.077],[.51,.1,.01,.0695],[.42,.102,-.006,.069],[.33,.104,-.014,.066],[.235,.106,-.012,.064],[.172,.106,-.012,.0565]],
    crotch:.845,boot:[.106,-.014,1]},
  female:{hem:.835,top:1.424,neck:1.433,axis:1.32,belt:.945,cage:[[.835,.178,.12,.138],[.945,.163,.112,.118],[1.025,.147,.107,.1],[1.12,.155,.115,.106],[1.22,.168,.13,.116],[1.31,.163,.112,.116],[1.375,.11,.066,.096],[1.405,.07,.05,.078]],
    trunk:[
      ['add',egg([0,.865,-.007],[.174,.2,.126]),.001],
      ['add',egg([0,1.035,-.002],[.128,.17,.096]),.055],
      ['add',egg([0,1.195,-.012],[.15,.19,.114]),.05],
      // The rig lies flat over a loose jacket, so only the build shows.
      ['add',egg([.066,1.222,.054],[.082,.082,.074]),.05],
      ['add',egg([.074,1.245,-.072],[.078,.125,.05]),.05],
      ['add',egg([.074,.872,-.082],[.092,.095,.066]),.05],
      ['add',limb([0,1.384,-.03,.05],[.085,1.384,-.028,.047],[.147,1.373,-.016,.056]),.045],
      ['add',limb([.024,1.448,-.046,.028],[.094,1.405,-.04,.032]),.045]],
    sleeve:[.0605,.0575,.053,.048,.05,.047,.0385,.0365],
    legs:[['add',egg([0,.895,-.006],[.161,.185,.114]),.001],['add',egg([.074,.866,-.083],[.088,.094,.058]),.05]],
    leg:[[.9,.09,-.004,.089],[.815,.092,-.004,.094],[.7,.092,.002,.0865],[.585,.09,.006,.073],[.482,.089,.009,.0645],[.4,.09,-.006,.0655],[.315,.092,-.014,.062],[.222,.093,-.012,.059],[.16,.093,-.012,.052]],
    crotch:.8,boot:[.093,-.012,.91]}
}

// Weights depend only on the place, so sheets that lie on each other stay
// together when the body bends.
export function weigher(look){
  const p=plans[look],J=p.arm,U=p.upper,F=p.lower,E=add(J,arm,U),wide=J[0]/.188,pairs=[]
  const [hy,sy,cy]=[p.hips[1],p.spine[1],p.chest[1]],ky=p.shin[1],ay=p.foot[1]
  const four=()=>{
    pairs.sort((a,b)=>b[1]-a[1]);pairs.length=min(4,pairs.length)
    return pairs.flat()
  }
  const along=q=>{const s=q[0]<0?-1:1,d=[abs(q[0])-J[0],q[1]-J[1],q[2]-J[2]],e=[abs(q[0])-E[0],q[1]-E[1],q[2]-E[2]];return [s>0?'L':'R',dot(d,arm),dot(e,fore),d]}
  function limbs(q,k,out,s,t,t2){
    const roll=smooth(.12*U,.72*U,t),low=smooth(-.05,.05,t2),tw=smooth(.12*F,.86*F,t2),hand=smooth(F-.022,F+.014,t2)
    const tip=smooth(.064,.006,abs(t2))*smooth(.035,-.046,q[2]-E[2])*.92
    if(tip>0){out.push([B['elbow'+s],k*tip]);k*=1-tip}
    out.push([B['arm'+s],k*(1-roll)*(1-low)],[B['roll'+s],k*roll*(1-low)],[B['fore'+s],k*low*(1-tw)*(1-hand)],[B['twist'+s],k*low*tw*(1-hand)],[B['hand'+s],k*hand])
  }
  return {
    trunk(q,loose=.5){
      pairs.length=0
      const [s,t,t2,d]=along(q),x=abs(q[0]),y=q[1]
      const far=hypot(d[0]-arm[0]*t,d[1]-arm[1]*t,d[2]-arm[2]*t)
      const k=smooth(-.05,.055,t)*smooth(.115,.066,far)*smooth(.1*wide,.165*wide,x)
      const c=.85*smooth(.03,.13*wide,x)*smooth(J[1]-.15,J[1]-.02,y)*(1-k)
      const hs=smooth(sy-.075,sy+.065,y),sc=smooth(cy-.07,cy+.09,y),r=(1-k)*(1-c)
      const th=loose*smooth(hy+.0,hy-.11,y)*(1-hs),l=smooth(-.05,.05,q[0])
      pairs.push([B.hips,r*(1-hs)*(1-th)],[B.spine,r*hs*(1-sc)],[B.chest,r*sc+(1-k)*c*.0],[B['clav'+s],(1-k)*c],[B.thighL,r*(1-hs)*th*l],[B.thighR,r*(1-hs)*th*(1-l)])
      if(k>.001)limbs(q,k,pairs,s,t,t2)
      return four()
    },
    sleeve(q){pairs.length=0;const [s,t,t2]=along(q);limbs(q,1,pairs,s,t,t2);return four()},
    leg(q){
      pairs.length=0
      const s=q[0]<0?'R':'L',y=q[1],x=abs(q[0]),k=smooth(hy+.01+.05*smooth(.05,.16,x),hy-.13,y)*smooth(-.02,.045,x+.3*max(0,hy-.1-y)),low=smooth(ky+.065,ky-.055,y),foot=smooth(ay+.09,ay+.02,y)
      const front=smooth(.087,.008,abs(ky-y))*smooth(-.045,.05,q[2])*.88
      pairs.push([B.hips,1-k],[B['thigh'+s],k*(1-low)*(1-front)],[B['shin'+s],k*low*(1-foot)*(1-front)],[B['foot'+s],k*low*foot],[B['kneecap'+s],k*front])
      return four()
    },
    boot(q){
      pairs.length=0
      const s=q[0]<0?'R':'L',up=smooth(ay+.03,ay+.12,q[1]),t=smooth(p.toe[2]-.03,p.toe[2]+.03,q[2])*(1-up)
      pairs.push([B['shin'+s],up],[B['foot'+s],(1-up)*(1-t)],[B['toe'+s],(1-up)*t])
      return four()
    }
  }
}

// Creases as short lines on a sheet of `W` by `H` metres. One flank of a fold
// is steeper than the other.
function creaser(W,H,list,round=true){
  const c=list.map(([x0,y0,x1,y1,w,h,bow=0])=>({x0,y0,dx:x1-x0,dy:y1-y0,l:(x1-x0)**2+(y1-y0)**2,w,h,bow}))
  return (u,v)=>{
    let sum=0
    for(const e of c){
      let x=u*W-e.x0,y=v*H-e.y0
      if(round){const m=e.dx/2;x-=W*Math.round((x-m)/W)}
      const k=(x*e.dx+y*e.dy)/e.l
      if(k<-.05||k>1.05)continue
      const L=Math.sqrt(e.l),d=(x*e.dy-y*e.dx)/L+e.bow*4*k*(1-k),q=d/e.w*(d>0?1.25:.8)
      if(abs(q)<2.6)sum+=e.h*exp(-q*q)*smooth(-.05,.25,k)*smooth(1.05,.75,k)
    }
    return sum
  }
}

export function body(shop,look,fine){
  const cut=cuts[look],plan=plans[look],man=look==='male',W=weigher(look),size=man?1:.92
  const D=n=>fine?n:max(3,Math.round(n*.42))
  const trunk=solid(cut.trunk),J=plan.arm,elbow=add(J,arm,plan.upper),wrist=add(elbow,fore,plan.lower)
  const R=cut.sleeve,at=(a,d,l,r)=>[...add(a,d,l),r]
  const sleeve=limb(at(J,arm,-.01,R[0]),at(J,arm,plan.upper*.35,R[1]),at(J,arm,plan.upper*.7,R[2]),at(elbow,arm,0,R[3]),at(elbow,fore,plan.lower*.3,R[4]),at(elbow,fore,plan.lower*.62,R[5]),at(elbow,fore,plan.lower*.93,R[6]),at(elbow,fore,plan.lower,R[7]))
  const jacket=(x,y,z)=>{const s=hypot(x,.0011);return melt(trunk(x,y,z),sleeve(s,y,z),.035)}
  const legs=solid([...cut.legs,['add',limb(...cut.leg.map(([y,x,z,r])=>[x,y,z,r])),.03]])
  const wear=(x,y,z)=>min(jacket(x,y,z),legs(x,y,z))
  // Things strapped on shade the cloth around them.
  const packed=[]
  let shade=wear
  const seal=()=>{shade=(x,y,z)=>{let d=wear(x,y,z);for(const s of packed){const e=hypot(x-s.x,y-s.y,z-s.z)-s.reach;if(e<d)d=min(d,s(x,y,z))}return d}}

  // A sheet of cloth over a grid of points. The arc length along both ways
  // places the print, the tile of the atlas adds seams and fine folds.
  function sheet({nu,nv,shape,bone,region=cloth,tint=1,tile,map=(u,v)=>[u,v],wrap=true,fray=()=>1,gloss=0,ao,us,vs,fold,out,smoothEnds,scale=3.6,flip:known}){
    us??=Array.from({length:nu+1},(_,i)=>i/nu);vs??=Array.from({length:nv+1},(_,i)=>i/nv)
    nu=us.length-1;nv=vs.length-1
    let points=vs.map((v,j)=>us.map((u,i)=>shape(u,v,i,j)))
    const mid=points[nv>>1]
    // Which way is out: away from the solid, or as told.
    let vote=0
    const base=gridNormals(points,{wrap})
    if(known===undefined){
      for(let j=0;j<=nv;j+=max(1,nv>>2))for(let i=0;i<nu;i+=max(1,nu>>3)){
        const p=points[j][i],n=base[j][i];vote+=dot(n,out?out(p,us[i],vs[j]):slope(wear,p))
      }
    }
    const flip=known??vote<0,s=flip?-1:1
    let normal=base
    if(flip)for(const r of base)for(const n of r){n[0]*=-1;n[1]*=-1;n[2]*=-1}
    if(fold){
      points=points.map((r,j)=>r.map((p,i)=>{const h=fold(us[i],vs[j],p);return add(p,base[j][i],h)}))
      normal=gridNormals(points,{wrap,flip})
    }
    let along=0
    const len=points.map((r,j)=>{if(j){const a=r[nu>>1],b=points[j-1][nu>>1];along+=hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])}return along})
    const round=points.map(r=>{let q=0;return r.map((p,i)=>{if(i){const b=r[i-1];q+=hypot(p[0]-b[0],p[1]-b[1],p[2]-b[2])}return q})})
    return shop.grid(points,normal,(p,n,i,j)=>{
      const u=us[i],v=vs[j]
      return [typeof bone==='function'?bone(p,u,v):bone,typeof tint==='function'?tint(p,u,v):tint,region,(ao?.(p,u,v)??1)*(ao===null?1:hollow(shade,add(p,n,.001),n,2.2)),fray(u,v,p),typeof gloss==='function'?gloss(u,v,p):gloss,(round[j][i]-round[j][nu>>1])*scale,len[j]*scale,tile?place(tile,...map(u,v,p)):undefined]
    },{flip})
  }
  // The outside of the jacket at an angle around the body and a height.
  const axisZ=-.008
  function skinAt(a,y,out=0,f=trunk){
    const top=min(y,cut.axis),t=clamp((y-top)/(cut.top-cut.axis)),o=[0,top,axisZ]
    // From the armpits up the rays turn towards the ring of the neck.
    const n=unit([sin(a)*.074,cut.neck-cut.axis,cos(a)*.064+axisZ-.012*0]),d=unit([lerp(sin(a),n[0],t),n[1]*t,lerp(cos(a),n[2],t)])
    const p=march(f,o,d,.24)
    return out?add(p,slope(f,p),out):p
  }

  // ---- things on the belt and chest, laid out first for their shade
  const c=(a,y,out)=>skinAt(a,y,out)
  const frame=(a,y,out,lean=0)=>{
    const p=c(a,y),n=slope(trunk,p),flat=unit([n[0],n[1]*.55,n[2]]),x=unit(cross([0,1,0],flat)),yy=cross(flat,x)
    return {o:add(p,flat,out),x,y:yy,z:flat}
  }
  const pouches=[]
  const pocket=(a,y,w,h,d,o={})=>{
    const f=o.frame??frame(a,y,(o.lift??.011)+d/2)
    pouches.push({...o,f,w:w*(o.keep?1:size),h:h*(o.keep?1:size),d})
    const e=slab([0,0,0],[w/2*size,h/2*size,d/2],.006),g=(X,Y,Z)=>{const q=[X-f.o[0],Y-f.o[1],Z-f.o[2]];return e(dot(q,f.x),dot(q,f.y),dot(q,f.z))}
    packed.push(Object.assign(g,{x:f.o[0],y:f.o[1],z:f.o[2],reach:hypot(w,h,d)/2}))
  }
  const rigY=man?1.165:1.098,rigTop=man?1.325:1.242,rigLow=man?1.075:1.012
  const khaki=[.215,.18,.115],coyote=[.165,.125,.075],black=[.02,.02,.021],olive=[.085,.088,.052]
  for(const a of [-.66,-.22,.22,.66])pocket(a,rigY,.064,.15,.036,{flap:true,tint:khaki,bone:'spine'})
  pocket(-1.13,rigY-.004,.078,.125,.045,{flap:true,tint:khaki,bone:'spine'})
  pocket(1.13,rigY-.004,.09,.115,.05,{zip:true,tint:khaki,bone:'spine',mark:true})
  pocket(1.95,cut.belt-.03,.1,.125,.06,{flap:true,tint:coyote,bone:'hips',lift:.012})
  pocket(-2.25,cut.belt-.025,.13,.1,.055,{zip:true,tint:coyote,bone:'hips',lift:.012})
  pocket(1.25,cut.belt-.028,.05,.085,.03,{flap:true,tint:coyote,bone:'hips',lift:.012})
  seal()

  const chestBone=p=>W.trunk(p,0)
  jacketBody();sleeves();collar();trousers();boots();belt();rig();straps();knees();holster();for(const p of pouches)pouch(p)

  function jacketBody(){
    const r=rng(man?611:977),L=1.12*size,H=cut.top-cut.hem,list=[],waist=cut.belt-cut.hem
    // Cloth gathers over the belt, drags from the armpits and hangs in long
    // folds down the back.
    for(let i=0;i<26;i++){const x=r()*L,y=waist+.02+r()*.05,l=.05+.09*r();list.push([x,y,x+l*(r()-.5)*1.2,y+l*(.4+.5*r()),.009+.006*r(),.0035+.003*r(),(r()-.5)*.02])}
    for(let i=0;i<14;i++){const x=r()*L,l=.05+.05*r();list.push([x,.0+r()*.02,x+(r()-.5)*.03,l,.012,.004+.002*r()])}
    for(const s of [-1,1])for(let i=0;i<6;i++){const x=L*(.5+s*(.235+.012*i)),y=H*.74-.012*i;list.push([x,y,x-s*(.07+.05*r()),y-.05-.05*i*r(),.01+.004*r(),.0045,.01*s])
      const bx=L*(.5+s*(.27+.01*i));list.push([bx,y,bx+s*(.06+.06*r()),y-.03-.06*r(),.011,.0045,-.01*s])}
    for(let i=0;i<9;i++){const x=L*(i/9+.03*r())+L*.5,y=H*(.35+.3*r());list.push([x,y,x+(r()-.5)*.09,y+.1+.09*r(),.015,.0035,(r()-.5)*.03])}
    const fold=creaser(L,H,list),beltV=(cut.belt-cut.hem)/H
    sheet({nu:D(68),nv:D(46),bone:p=>W.trunk(p),tile:'coat',
      shape:(u,v)=>{
        const a=(u-.5)*tau,y=lerp(cut.hem,cut.top,v)
        const p=skinAt(a,y)
        // Settle onto the common surface of trunk and sleeve near the armhole.
        const d=jacket(...p)
        return d<0&&d>-.02?add(p,slope(jacket,p),-d):p
      },
      map:(u,v)=>[u,clamp(v*.95+.01)],
      fold:(u,v,p)=>{
        const y=lerp(cut.hem,cut.top,v),in_=exp(-(((y-cut.belt)/.021)**2)),puff=exp(-(((y-cut.belt-.055)/.03)**2))+.7*exp(-(((y-cut.belt+.05)/.03)**2))
        return fold(u,v)*(1-in_)*smooth(1,.93,v)-.007*in_+.006*puff+(v<.02?-.002:0)
      },
      ao:(p,u,v)=>v<.01?.6:1,tint:(p,u,v)=>v<.012?.7:1})
    // Lining behind the hem, so nothing is hollow from below.
    sheet({nu:D(40),nv:2,bone:p=>W.trunk(p),ao:null,tint:.25,flip:false,shape:(u,v)=>{const a=(u-.5)*tau,p=skinAt(a,cut.hem+.001,-.001),k=1-.32*v;return [p[0]*k,p[1]+.03*v,p[2]*k]}})
  }
  function sleeves(){
    const total=plan.upper+plan.lower,girth=.36*size,r=rng(man?18:44),list=[]
    // Rings of folds in the bend of the elbow and above the cuff.
    const bend=plan.upper
    for(let i=0;i<9;i++){const y=bend-.055+.0135*i,x=girth*(.78+.05*(r()-.5)),w=.1+.05*r();list.push([x-w/2,y+(r()-.5)*.02,x+w/2,y+(r()-.5)*.02,.0062,.0052+.002*r(),.016*(i<4?1:-1)])}
    for(let i=0;i<8;i++){const y=total-.115+.014*i,x=r()*girth,w=.12+.1*r();list.push([x,y,x+w,y+(r()-.5)*.03,.0065,.0036+.002*r(),(r()-.5)*.02])}
    for(let i=0;i<9;i++){const x=r()*girth,y=.03+.03*r();list.push([x,y,x+(r()-.5)*.06,y+.06+.07*r(),.01,.0045,(r()-.5)*.02])}
    for(let i=0;i<8;i++){const x=r()*girth,y=.1+r()*(total-.2),a=r()*tau,l=.05+.05*r();list.push([x,y,x+cos(a)*l,y+abs(sin(a))*l*.7,.009,.003,(r()-.5)*.02])}
    const fold=creaser(girth,total,list)
    const mark=shop.mark(),nv=D(46)
    const side=unit(cross(arm,[0,0,1])),ring=(l)=>{
      const low=l>plan.upper,o=low?add(elbow,fore,l-plan.upper):add(J,arm,l),k=smooth(plan.upper-.05,plan.upper+.05,l),d=unit(add(arm.map(e=>e*(1-k)),fore,k))
      // The first rings lie in the plane of the armhole.
      const t=smooth(.1,-.02,l),n=unit([lerp(d[0],.97,t),lerp(d[1],-.25,t),lerp(d[2],0,t)])
      const x=unit(cross([0,0,1],n)),z=cross(n,x)
      return {o,x,z}
    }
    const row=v=>-.014+(total+.004)*v
    sheet({nu:D(30),nv,bone:p=>p[0]>J[0]+.08?W.sleeve(p):W.trunk(p),tile:'sleeve',
      shape:(u,v)=>{
        const a=u*tau,{o,x,z}=ring(row(v)),s=add(x.map(e=>e*sin(a)),z,cos(a))
        let p=march(sleeve,o,s,.1)
        const d=jacket(...p)
        if(d<0&&d>-.03)p=add(p,slope(jacket,p),-d)
        // Sewn on: the first ring dips into the seam. The cuff is turned in.
        return add(p,slope(jacket,p),v<.012?-.004:v>.99?-.004:.0012)
      },
      map:(u,v)=>[u,clamp(1-v)],
      fold:(u,v)=>{const l=row(v),cuff=smooth(total-.052,total-.046,l);return fold(u,(l+.014)/total)*(1-cuff)*(1-.85*exp(-(((l-plan.upper*.42)/.045)**4)))*smooth(0,.05,v)-.0018*exp(-(((l-total+.05)/.005)**2))+.0012*cuff},
      tint:(p,u,v)=>v>.99?.5:1})
    // Inside of the cuff, closed around the glove.
    sheet({nu:D(20),nv:2,bone:p=>W.sleeve(p),ao:null,tint:.16,shape:(u,v)=>{const {o,x,z}=ring(total-.006-.02*v),a=u*tau,q=lerp(R[7]-.002,.02,v);return add(add(o,x,sin(a)*q),z,cos(a)*q)},out:()=>fore})
    shop.mirror(...mark,swapSides)
    // Colours of the squad on the left upper arm.
    const T0=plan.upper*.42,w=.062*size
    sheet({nu:D(28),nv:D(8),region:badge,bone:p=>W.sleeve(p),shape:(u,v)=>{
      const a=u*tau,{o,x,z}=ring(T0+w*(v-.5)),s=add(x.map(e=>e*sin(a)),z,cos(a)),p=march(sleeve,o,s,.1),e=smooth(0,.12,v)*smooth(1,.88,v)
      return add(p,s,.003+.0052*e+.0012*sin(a*5+v*3))
    },fray:(u,v)=>min(v,1-v)*w})
  }

  function collar(){
    // A stand collar, open in front, over a dark undershirt.
    const n=plan.neck,k=man?1:.88,o=[0,cut.top-.026,n[2]+.012]
    const rows=[[-.007,.0035],[.004,.0062],[.02,.0058],[.034,.005],[.0405,.0025],[.036,-.0015],[.008,-.003]],gap=.36
    sheet({nu:D(44),nv:rows.length-1,wrap:false,bone:p=>[B.chest,.82,B.neck,.18],tile:'coat',map:(u,v)=>[u*.6+.2,.93],
      shape:(u,v)=>{
        const j=Math.round(v*(rows.length-1)),a=lerp(gap,tau-gap,u),[h,r]=rows[j],b=skinAt(a,cut.top-.006),e=min(u,1-u),f=smooth(.09,0,e)
        // The points of the collar fall open.
        return [b[0]+sin(a)*(r+.009*f*(j/6)+.001*sin(a*7)),b[1]+h*k*(1-.3*f),b[2]+cos(a)*(r+.012*f*(j/6))]
      },out:(p,u,v)=>v<.6?[p[0],0,p[2]-o[2]]:[-p[0],0,o[2]-p[2]],tint:(p,u,v)=>v>.62?.5:1})
    for(const g of [0,1]){
      const w=[[-.03,.083],[-.01,.0775],[.016,.0705],[.027,.0675],[.029,.0635],[.012,.06]].map(([h,r])=>[h,r-.004*g])
      if(!g)sheet({nu:D(32),nv:w.length-1,region:plain,bone:p=>[B.chest,.65,B.neck,.35],tint:[.028,.03,.024],
        shape:(u,v)=>{const a=(u-.5)*tau,[h,r]=w[Math.round(v*(w.length-1))],f=(1+cos(a))/2;return [sin(a)*r*k*.97,o[1]+h*k-.012*f,o[2]+cos(a)*r*k*(cos(a)>0?.98:.8)]},out:(p,u,v)=>v<.8?[p[0],0,p[2]-o[2]]:[-p[0],0,o[2]-p[2]]})
    }
  }

  function trousers(){
    const r=rng(man?302:517),top=cut.leg[0][0]+.05,low=cut.leg.at(-1)[0]+.004,H=top-low,girth=.5*size,list=[],ky=plan.shin[1],K=y=>y-low
    for(let i=0;i<9;i++){const y=K(ky)+.05-.0165*i,x=girth*(0+.03*(r()-.5)),w=.13+.06*r();list.push([x-w/2,y,x+w/2,y+(r()-.5)*.03,.0075,.0055+.002*r(),.02*(i<4?1:-1)])}
    for(let i=0;i<11;i++){const y=.03+.011*i,x=r()*girth,w=.16+.14*r();list.push([x,y,x+w,y+(r()-.5)*.045,.0085,.0055+.002*r(),(r()-.5)*.03])}
    for(let i=0;i<7;i++){const x=girth*(.62+.05*i*r()),y=K(cut.crotch)-.01-.02*i;list.push([x,y,x-.09-.06*r(),y-.05-.05*r(),.011,.005,.012]);list.push([girth*(.82+.04*r()),y+.02,girth*(.9+.08*r()),y-.05-.06*r(),.012,.005,-.012])}
    for(let i=0;i<12;i++){const x=r()*girth,y=K(ky)+.1+.24*r(),l=.07+.07*r();list.push([x,y,x+(r()-.5)*.08,y+l,.012,.0036,(r()-.5)*.02])}
    for(let i=0;i<7;i++){const x=r()*girth,y=K(ky)-.23+.14*r(),l=.06+.05*r();list.push([x,y,x+(r()-.5)*.05,y+l,.011,.0034,(r()-.5)*.02])}
    const fold=creaser(girth,H,list),mark=shop.mark()
    const axis=y=>{const t=cut.leg;let i=0;while(i<t.length-2&&t[i+1][0]>y)i++;const k=clamp((t[i][0]-y)/(t[i][0]-t[i+1][0]));return [lerp(t[i][1],t[i+1][1],k),y,lerp(t[i][2],t[i+1][2],k)]}
    const one=limb(...cut.leg.map(([y,x,z,q])=>[x,y,z,q]))
    sheet({nu:D(36),nv:D(58),bone:p=>W.leg(p),tile:'cargo',
      shape:(u,v)=>{
        const y=lerp(low,top,v),a=(u-.5)*tau,o=axis(y),t=smooth(cut.crotch-.03,cut.crotch+.035,y),d=[sin(a),0,cos(a)]
        let p=march(legs,o,d,.15)
        if(p[0]<.0015||one(...p)>.03&&sin(a)<0)p=march(one,o,d,.15)
        p[0]=max(.0015,p[0])
        if(t>0){
          // Above the crotch the outer half goes round the hips, the inner
          // half lies folded in the middle.
          const front=march(legs,[0,y,0],[0,0,1],.2)[2],back=march(legs,[0,y,0],[0,0,-1],.22)[2]
          const e=a>=0?march(legs,[0,y,-.008],[sin(a),0,cos(a)],.24):[0,y,lerp(front,back,smooth(0,1,-a/PI))]
          p=[lerp(p[0],e[0],t),y,lerp(p[2],e[2],t)]
        }
        // Bloused over the boot.
        const cuff=smooth(low+.03,low,y)
        if(cuff){const k=1-.13*cuff;p[0]=o[0]+(p[0]-o[0])*k;p[2]=o[2]+(p[2]-o[2])*k}
        return p
      },
      map:(u,v)=>[u,clamp((lerp(low,top,v)/size-.07)/.92)],
      fold:(u,v,p)=>p[0]<.003?0:fold(u,v)*smooth(0,.03,v)*(1-.8*smooth(cut.crotch-.02,cut.crotch+.03,p[1])),
      out:p=>{const o=axis(p[1]);return [p[0]-o[0],0,p[2]-o[2]]},tint:(p,u,v)=>(v<.02?.55:1)*(1-.35*smooth(cut.crotch-.05,cut.crotch-.01,p[1])*smooth(.03,0,p[0]))})
    // Cargo pocket on the thigh with its flap.
    const y=lerp(ky,cut.crotch,.44),f=(()=>{const o=axis(y),p=march(one,o,[.97,0,-.1],.15),n=slope(one,p),x=unit(cross([0,1,0],n));return {o:add(p,n,.007),x,y:cross(n,x),z:n}})()
    box({f,w:.15*size,h:.185*size,d:.02,bone:p=>W.leg(p),region:cloth,tint:1,round:.35,curve:.085,tile:'cargo'})
    box({f:{...f,o:add(add(f.o,f.y,.07*size),f.z,.006)},w:.158*size,h:.062*size,d:.013,bone:p=>W.leg(p),region:cloth,tint:.95,round:.35,curve:.085,tile:'cargo'})
    shop.mirror(...mark,swapSides)
  }

  // A soft box in a frame: rings of a rounded rectangle, closed at both ends.
  function box({f,w,h,d,bone,region=web,tint=1,round=.42,curve=0,tile,gloss=0,ao=true,taper=0,nu=26}){
    const rows=[[-.5,.03],[-.5,.84],[-.482,.97],[-.44,1],[-.2,1.02],[.05,1.03],[.3,1.01],[.44,1],[.482,.97],[.5,.84],[.5,.03]]
    sheet({nu:D(nu),nv:rows.length-1,region,bone,tint,tile,gloss,scale:region===cloth?3.6:1,
      map:tile?(u,v)=>[.2+.3*u,.3+.2*v]:undefined,out:p=>add(p,f.o,-1),ao:ao?undefined:null,
      shape:(u,v)=>{
        const j=Math.round(v*(rows.length-1)),[t,k]=rows[j],a=u*tau,c=cos(a),s=sin(a),q=1+taper*t
        const X=sign(c)*abs(c)**round*w/2*k*q,Z=sign(s)*abs(s)**round*d/2*k,back=curve?X*X/(2*curve):0
        return add(add(add(f.o,f.x,X),f.y,t*h),f.z,Z-back)
      }})
  }
  function strip(points,wide,tint,bone,{thick=.0022,region=web,gloss=0,nv}={}){
    // Flat webbing along points of [position, across, out].
    nv??=points.length-1
    const rows=points
    sheet({nu:6,nv:rows.length-1,wrap:true,region,bone,tint,gloss,scale:1,shape:(u,v,i,j)=>{
      const [p,x,z]=rows[j],e=[[-.5,0],[-.46,1],[.46,1],[.5,0],[.46,-.6],[-.46,-.6],[-.5,0]][i]
      return add(add(p,x,e[0]*wide),z,e[1]*thick)
    },out:(p,u,v)=>{const [q,,z]=rows[Math.round(v*(rows.length-1))];return u>.1&&u<.4?z:z.map(e=>e*.01)},fray:(u)=>u<.03||u>.97||abs(u-.5)<.03?.0005:.02})
  }
  function buckle(o,x,y,z,w,h,bone,tint=black,region=plain){
    // A ladder buckle: a bar frame.
    const ring=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5],[-.5,-.5]],m=.0024
    for(let i=0;i<4;i++){
      const a=add(add(o,x,ring[i][0]*w),y,ring[i][1]*h),b=add(add(o,x,ring[i+1][0]*w),y,ring[i+1][1]*h)
      tube([a,b],m,bone,tint,region)
    }
    tube([add(o,x,-w/2),add(o,x,w/2)],m*.9,bone,tint,region)
  }
  function tube(path,r,bone,tint=black,region=plain,n=6,gloss=.4){
    const last=path.length-1,dir=i=>unit(add(path[min(last,i+1)],path[max(0,i-1)],-1))
    let x=unit(cross(dir(0),abs(dir(0)[1])>.8?[1,0,0]:[0,1,0]))
    const pts=path.map((p,i)=>{const d=dir(i);x=unit(add(x,d,-dot(x,d)));const z=cross(d,x),q=typeof r==='function'?r(i/last):r;return Array.from({length:n+1},(_,k)=>add(add(p,x,cos(k/n*tau)*q),z,sin(k/n*tau)*q))})
    const no=gridNormals(pts,{wrap:true}),s=dot(no[0][1],add(pts[0][1],path[0],-1))<0
    if(s)for(const r of no)for(const q of r){q[0]*=-1;q[1]*=-1;q[2]*=-1}
    shop.grid(pts,no,(p,q)=>[typeof bone==='function'?bone(p):bone,tint,region,.95,1,gloss,0,0],{flip:s})
  }

  function belt(){
    const w=.05*size,y=cut.belt
    sheet({nu:D(60),nv:6,region:web,tint:coyote,scale:1,gloss:1,bone:p=>W.trunk([p[0],p[1],p[2]],0),
      shape:(u,v)=>{const a=(u-.5)*tau,e=min(v,1-v)<.01?-.004:.0035,p=skinAt(a,y+w*(v-.5)*1.02,e);return p},fray:(u,v)=>min(v,1-v)*w})
    const f=frame(0,y,.0075)
    box({f,w:.062*size,h:.054*size,d:.011,bone:B.hips,region:plain,tint:black,round:.3,gloss:.35})
    box({f:{...f,o:add(f.o,f.z,.005)},w:.04*size,h:.03*size,d:.007,bone:B.hips,region:plain,tint:[.035,.035,.036],round:.3,gloss:.35})
  }
  function rig(){
    // Panel with rows of webbing, bound at its edge.
    const wide=1.42
    sheet({nu:D(46),nv:D(18),wrap:false,region:web,tint:khaki,scale:1,gloss:1,bone:chestBone,
      shape:(u,v)=>{
        const a=(u-.5)*2*wide,e=min(u,1-u,v,1-v),cut2=.05*smooth(.75,1,abs(u-.5)*2)
        return skinAt(a,lerp(rigLow+cut2,rigTop-cut2*1.4,v),e<.001?.001:.0085)
      },fray:(u,v)=>min(min(u,1-u)*2*wide*.17,min(v,1-v)*(rigTop-rigLow))})
    // Straps around the back.
    for(const y of [rigLow+.05,rigTop-.075]){
      const n=D(26),pts=[]
      for(let i=0;i<=n;i++){const a=lerp(wide-.03,tau-wide+.03,i/n),p=skinAt(a,y,.0065),q=slope(trunk,p);pts.push([p,[0,1,0],q])}
      strip(pts,.03*size,khaki.map(e=>e*.85),chestBone,{gloss:0})
    }
    // Yoke between the shoulder blades.
    sheet({nu:D(14),nv:D(12),wrap:false,region:web,tint:khaki.map(e=>e*.92),scale:1,gloss:1,bone:chestBone,
      shape:(u,v)=>{const e=min(u,1-u,v,1-v),y=lerp(rigTop-.09,rigTop+.055,v),a=PI+(u-.5)*(1.0-.25*v);return skinAt(a,y,e<.001?.001:.008)},fray:(u,v)=>min(min(u,1-u)*.15,min(v,1-v)*.145)})
  }
  // Straps run from the panel over the shoulders to the yoke.
  function overPoint(s,t,out){
    const g=lerp(-.12,PI+.22,t),x=s*size*lerp(lerp(.082,.108,sin(min(PI,max(0,g)))),.06,smooth(.75,1,t)),o=[x,cut.axis-.035,-.015]
    const p=march(trunk,o,[0,sin(g),cos(g)],.26),n=slope(trunk,p)
    return [add(p,n,out),n]
  }
  function straps(){
    const n=D(26)
    for(const s of [-1,1]){
      const pts=[]
      for(let i=0;i<=n;i++){
        const [p,q]=overPoint(s,i/n,.006),a=overPoint(s,max(0,i/n-.02),.006)[0],b=overPoint(s,min(1,i/n+.02),.006)[0]
        pts.push([p,unit(cross(unit(add(b,a,-1)),q)),q])
      }
      strip(pts,.046*size,khaki,chestBone,{gloss:1,thick:.005})
      for(const t of [.1,.17]){const [p,q]=overPoint(s,t,.012),x=unit(cross([0,1,0],q));if(t===.1)buckle(p,x,cross(q,x),q,.05*size,.026,chestBone(p))}
    }
    // Radio on the left strap with its whip, torch on the right one.
    {
      const [p,q]=overPoint(1,.215,.02),z=unit([q[0],q[1]*.2,q[2]]),x=unit(cross([0,1,0],z)),y=cross(z,x),f={o:p,x,y,z},b=chestBone(p)
      box({f,w:.052*size,h:.098*size,d:.03,bone:b,region:plain,tint:[.026,.027,.027],round:.34,gloss:.45})
      box({f:{...f,o:add(add(p,y,.018),z,.0155)},w:.034*size,h:.032*size,d:.004,bone:b,region:plain,tint:[.012,.012,.013],round:.3,gloss:.2})
      tube([add(add(p,y,.045),x,.016),add(add(p,y,.075),x,.017)],.0055,b,[.02,.02,.02],plain,8)
      tube([add(add(p,y,.075),x,.017),add(add(add(p,y,.13),x,.022),z,-.012),add(add(add(p,y,.19),x,.034),z,-.03)],t=>lerp(.0036,.0024,t),b,[.016,.016,.016],plain,6)
      tube([add(add(p,y,-.048),x,-.01),add(add(add(p,y,-.075),x,-.03),z,.006),add(add(add(p,y,-.05),x,-.055),z,-.004)],.0026,b,[.016,.016,.016],plain,6)
    }
    {
      const [p,q]=overPoint(-1,.2,.021),z=unit([q[0]*.3,0,1]),x=unit(cross([0,1,0],z)),y=cross(z,x),b=chestBone(p)
      box({f:{o:p,x,y,z},w:.03*size,h:.085*size,d:.026,bone:b,region:plain,tint:olive,round:.5,gloss:.5,taper:.1})
      const head=add(p,y,.034)
      tube([add(head,z,-.004),add(head,z,.022),add(head,z,.024),add(head,z,.0245),add(head,z,.0225)],t=>t<.4?.0155:t<.7?.0165:t<.9?.0135:.0002,b,olive,plain,14,.5)
      lamp.at=add(head,z,.026);lamp.dir=z
    }
  }
  function pouch({f,w,h,d,flap,zip,tint,bone,mark}){
    const b=bone==='hips'?B.hips:chestBone(f.o)
    box({f,w,h,d,bone:b,tint,round:.36,taper:.04,nu:30})
    const front=d/2,E=(x,y,z)=>add(add(add(f.o,f.x,x),f.y,y),f.z,z)
    if(flap){
      // The flap goes over the top and down the front, held by a tab.
      const line=[[-front*.9,h*.49],[-front*.3,h*.525],[front*.5,h*.525],[front+.003,h*.49],[front+.0052,h*.36],[front+.0056,h*.2],[front+.0045,h*.08]],wide=w*1.05
      sheet({nu:D(10),nv:line.length-1,wrap:false,region:web,bone:b,tint:tint.map(e=>e*1.04),scale:1,shape:(u,v)=>{const [z,y]=line[Math.round(v*(line.length-1))],x=(u-.5)*wide;return E(x*(v>.95?.94:1),y,z-.0025*(abs(u-.5)*2)**4)},out:(p,u,v)=>add(p,E(0,0,-.02),-1),fray:(u,v)=>min(min(u,1-u)*wide,(1-v)*h*.45)})
      const pts=[[h*.3,.0075],[h*.12,.0085],[-h*.02,.0068],[-h*.12,.005],[-h*.3,.003]].map(([y,z])=>[E(0,y,front+z),f.x,f.z])
      strip(pts,.021*size,tint.map(e=>e*.72),b,{thick:.0016})
      box({f:{...f,o:E(0,-h*.03,front+.0085)},w:.028*size,h:.017,d:.006,bone:b,region:plain,tint:black,round:.35,gloss:.4,nu:14})
    }
    if(zip){
      const rim=[[-w*.47,-h*.1],[-w*.47,h*.36],[-w*.4,h*.45],[w*.4,h*.45],[w*.47,h*.36],[w*.47,-h*.1]]
      tube(rim.map(([x,y])=>E(x,y,front*.45)),.0032,b,black,plain,5)
      strip([[-h*.32,.0025],[-h*.1,.0035],[h*.1,.0035],[h*.3,.0025]].map(([y,z])=>[E(0,y,front+z),f.x,f.z]),w*.7,tint.map(e=>e*.88),b,{thick:.0015,gloss:1})
      if(mark){
        // Cross of a first-aid pouch, muted red on a pale patch.
        for(const [ww,hh,c,z] of [[.036,.036,[.33,.31,.25],.0062],[.026,.008,[.28,.035,.025],.0072],[.008,.026,[.28,.035,.025],.0072]])
          box({f:{...f,o:E(0,h*.08,front+z)},w:ww*size,h:hh*size,d:.0016,bone:b,region:plain,tint:c,round:.2,gloss:.9,nu:12,ao:false})
      }
    }
  }

  function boots(){
    const [x0,z0,k]=cut.boot,mark=shop.mark(),q=k,tan=[.205,.15,.092],sole=[.035,.03,.026]
    // Heel at -z, toe at +z, in metres of a size 44 for him.
    const v=(x,y,z)=>[x0+x*q,y*q,z0+z*q],e=(c,r,t)=>egg(v(...c),r.map(a=>a*q),t),l=(...p)=>limb(...p.map(a=>[...v(a[0],a[1],a[2]),a[3]*q]))
    const f=solid([
      ['add',l([0,.262,-.006,.052],[0,.2,-.004,.0505],[0,.13,-.002,.0475],[0,.095,.002,.0475]),.001],
      ['add',e([0,.052,-.03],[.039,.05,.048]),.03],
      ['add',l([.0,.088,.03,.043],[.003,.062,.08,.0405],[.006,.05,.125,.0365]),.03],
      ['add',e([.008,.044,.15],[.0445,.036,.054]),.025],
      ['add',e([.0,.03,.05],[.041,.028,.1]),.02],
      // Padding round the ankle and the hollow over the heel.
      ['push',v(.045,.105,-.008),[.02*q,.024*q,.024*q],.004*q],['push',v(-.045,.105,-.008),[.02*q,.024*q,.024*q],.004*q],
      ['push',v(0,.16,-.06),[.04*q,.03*q,.02*q],-.003*q],
      ['push',v(0,.145,.055),[.05*q,.02*q,.03*q],-.004*q]
    ],false)
    const n=D(40),ys=[.02,.03,.042,.056,.07,.085,.1,.115,.13,.145,.16,.176,.193,.21,.228,.246,.256,.258,.25]
    const centre=y=>v(0,y,lerp(.045,.0,smooth(.05,.125,y)))
    sheet({nu:n,vs:ys.map((_,i)=>i/(ys.length-1)),region:leather,tint:(p,u,vv)=>vv>.96?[.05,.04,.03]:tan,bone:p=>W.boot(p),tile:'boot',scale:1,
      map:(u,vv)=>[u,clamp(ys[Math.round(vv*(ys.length-1))]/.26)],out:p=>slope(f,p),gloss:.5,
      shape:(u,vv)=>{
        const j=Math.round(vv*(ys.length-1)),y=ys[j],a=(u-.5)*tau,o=centre(y)
        // Rays lean forward, so the toe cap gets its share of lines.
        const d=unit([sin(a)*lerp(.5,1,smooth(.04,.13,y)),0,cos(a)]),p=march(f,o,d,.22),g=y<.13&&y>.03?.0011*sin(j*2.1)*smooth(.0,.6,-cos(a))*0:0
        return add(p,slope(f,p),(j>=ys.length-2?-.006*(j-ys.length+3):0)+g)
      }})
    // The top of the foot between the rows needs its own cover: tongue and laces.
    const rows=[[.022,1.0],[.02,1.055],[.012,1.06],[.004,1.05],[.0,1.02],[.0,.02]],edge=a=>{
      const s=sin(a),c=cos(a),toe=max(0,c),z=c>0?.152*c**.9+.045:.045+.118*c
      const w=lerp(.0385,.047,smooth(-.03,.13,z))*(1-.1*exp(-(((z-.045)/.04)**2)))
      return [sign(s)*abs(s)**.78*w+.006*toe,z]
    }
    sheet({nu:n,nv:rows.length-1,region:leather,tint:sole,bone:p=>W.boot(p),gloss:.75,scale:1,ao:(p,u,vv)=>vv>.8?.4:1,out:(p,u,vv)=>vv<.7?[p[0]-x0,0,p[2]-z0-.05]:[0,-1,0],
      shape:(u,vv)=>{const [y,kk]=rows[Math.round(vv*(rows.length-1))],a=(u-.5)*tau,[x,z]=edge(a),spring=.012*smooth(.12,.2,z)
        const lug=vv>.3&&vv<.7&&fine?.0012*sign(sin(a*26)):0
        return v(x*(kk+lug/.045),y+spring*(vv<.9?1:.6),.045+(z-.045)*(kk+lug/.1))}})
    // Lower half of the vamp meets the welt.
    const lace=[]
    for(let i=0;i<8;i++){const y=lerp(.092,.235,(i/7)**.9);lace.push(y)}
    for(const [i,y] of lace.entries()){
      const o=centre(y),hit=(x)=>{const p=march(f,v(x,y+.004,o[2]-z0>0?.02:0),[0,.55*smooth(.14,.09,y),.84],.18);return add(p,slope(f,p),.0022)}
      const w=.018+.004*(i<2?0:1)
      if(fine){
        tube([-1,-.5,0,.5,1].map(t=>hit(t*w)),.0021,p=>W.boot(p),[.06,.045,.03],plain,5,.8)
        for(const s of [-1,1]){const p=hit(s*(w+.003));tube([p,add(p,slope(f,p),.003)],.0036,W.boot(p),[.07,.06,.04],metal,6,.4)}
      }
    }
    shop.mirror(...mark,swapSides)
  }
  function knees(){
    const mark=shop.mark(),y=plan.shin[1]+.012,o=[cut.leg[4][1],y,cut.leg[4][2]],one=limb(...cut.leg.map(([y,x,z,q])=>[x,y,z,q]))
    const h=(a,yy,out)=>{const p=march(one,[o[0],yy,o[2]-.004],[sin(a),0,cos(a)],.12);return add(p,slope(one,p),out)}
    const bone=p=>W.leg(p)
    const S=.075*size
    // Padded base, hard cap with a grooved face, two elastic straps.
    sheet({nu:D(18),nv:D(12),wrap:false,region:web,tint:[.1,.092,.062],scale:1,bone,shape:(u,v)=>{const e=min(u,1-u,v,1-v);return h((u-.5)*2.5*(1-.18*abs(v-.5)*2),y+(v-.5)*2.25*S,.002+.0095*smooth(0,.12,e))},fray:(u,v)=>min(min(u,1-u)*.17,min(v,1-v)*.17)})
    sheet({nu:D(22),nv:D(18),wrap:false,region:leather,tint:[.04,.041,.038],scale:1,gloss:.45,bone:B.kneecapL,
      shape:(u,v)=>{
        const X=(u-.5)*2,Y=(v-.5)*2,e=1-max(abs(X)**2.6+abs(Y)**2.6,0),k=smooth(0,.35,e)
        const groove=fine?.0018*smooth(.35,.6,e)*(abs(Y*3.1%1)<.16?1:0):0
        return h(X*.92*(1-.08*Y*Y),y+Y*.98*S,.009+.0125*k-groove+.004*k*(1-Y*Y))
      }})
    for(const yy of [y+.045*size,y-.05*size]){const pts=[];const n=D(20);for(let i=0;i<=n;i++){const a=lerp(1.05,tau-1.05,i/n),p=h(a,yy,.003);pts.push([p,[0,1,0],slope(one,p)])}strip(pts,.026*size,[.045,.043,.034],bone,{gloss:0})}
    shop.mirror(...mark,swapSides)
  }
  function holster(){
    // On the right thigh, hung from the belt by one strap.
    const top=lerp(plan.shin[1],cut.crotch,.86),one=limb(...cut.leg.map(([y,x,z,q])=>[-x,y,z,q])),bone=[B.thighR,1],mid=[-cut.leg[2][1],top,.004]
    const h=(a,yy,out)=>{const p=march(one,[mid[0],yy,.002],[-sin(a),0,cos(a)],.14);return add(p,slope(one,p),out)}
    for(const y of [top-.055,top-.125]){const n=D(26),pts=[];for(let i=0;i<=n;i++){const p=h(i/n*tau,y,.0035);pts.push([p,[0,1,0],slope(one,p)])}strip(pts,.03*size,coyote,p=>W.leg(p),{gloss:0})}
    const a0=1.52,p=h(a0,top-.07,.012),n=slope(one,p),z=unit([n[0],0,n[2]]),x=unit(cross([0,1,0],z)),y=cross(z,x)
    box({f:{o:p,x,y,z},w:.11*size,h:.17*size,d:.012,bone,region:web,tint:coyote,round:.3,gloss:1})
    // Shell with an open mouth; the sidearm itself is a separate model.
    const o=add(p,z,.021)
    sheet({nu:D(24),nv:9,region:leather,tint:(q,u,v)=>v>.9?[.02,.02,.018]:[.052,.05,.042],gloss:.55,bone,scale:1,out:(q,u,v)=>v>.8?[0,1,0]:add(q,o,-1),
      shape:(u,v)=>{
        const j=Math.round(v*9),t=[-.108,-.108,-.1,-.05,0,.03,.052,.054,.05,.0][j],k=[.05,.86,1,1,1,1,1,.93,.84,.8][j],a=u*tau
        const wide=lerp(.024,.034,smooth(-.1,.03,t)),q=add(add(o,x,sign(cos(a))*abs(cos(a))**.45*wide*k+.004),z,sign(sin(a))*abs(sin(a))**.5*.0175*k)
        return add(q,y,t+(cos(a)<0?-.014*smooth(.0,.05,t):0)*1)
      }})
    const s1=[],n1=8
    for(let i=0;i<=n1;i++){const t=i/n1,yy=lerp(cut.belt-.01,top+.0,t),q=t<.45?skinAt(-PI/2,yy,.012):h(PI/2,yy,.013);s1.push([q,[0,0,1],[-1,0,0]])}
    strip(s1,.042*size,coyote,p=>W.trunk(p,.8),{gloss:1})
    gun.o=o;gun.x=x;gun.y=y;gun.z=z
  }
}
// Where the torch shines from and how the holster lies, for the props.
export const lamp={at:null,dir:null},gun={o:null,x:null,y:null,z:null}
const swapSides=[]
for(const n of Object.keys(B)){const m=n.endsWith('L')?n.slice(0,-1)+'R':n.endsWith('R')?n.slice(0,-1)+'L':n;swapSides[B[n]]=B[m]??B[n]}
