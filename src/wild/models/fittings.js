import {finishId as mat} from '../urban-batch.js'
const {sin,cos,PI,abs,pow,max}=Math
const tau=PI*2,wood=mat.pine,iron=0x43443f,brass=0xbb965d,oak=0xb38355
const signed=(x,n)=>Math.sign(x)*pow(abs(x),n)

// Radius profile is bottom to top, with optional elliptical sections and
// a squared cross-section for pressed metal and padded upholstery.
export function lathe(k,x,y,z,profile,c,m=30,n=12,power=1){
  k.grid(n,profile.length-1,m,c,(u,v,i,j)=>{
    const [h,r,d=r,l=1]=profile[j]
    return [x+r*signed(sin(tau*u),power),y+h,z+d*signed(cos(tau*u),power),l]
  })
}
export function cushion(k,x,y,z,w,h,d,c,phase=0,tilt=0){
  k.grid(w<.36?10:18,w<.36?4:8,mat.cloth,c,(u,v)=>{
    const a=u*tau,t=(v-.5)*PI,r=v===0||v===1?0:pow(max(0,cos(t)),.56)
    const X=signed(sin(a),.32),Z=signed(cos(a),.32)
    const crease=sin(a*11+phase+v)*sin(a*4-phase)
    const seam=abs(v-.5)<.01
    const push=r*(1+.014*crease+(seam?.022:0))
    return [x+X*w*.5*push,y+h*(.5+.5*signed(sin(t),.73)+.064*crease*r+.035*sin(5*a)*r)-Z*tilt*r,
      z+Z*d*.5*push,.63+.42*v+(seam?.21:0)+crease*.061,u,v]
  })
}
function cover(k,x,y,z,w,d,c,seed){
  // Index the long folds continuously through the side drop and foot.
  // A rolled return along the head edge casts a shadow over the top.
  const rows=[[1.08,-.175],[1.065,-.06],[1.035,-.013],[1,.022],[.94,.035],
    [.83,.025],[.72,.033],[.63,.026],[.54,.024],[.42,.021],[.3,.033],[.185,.031],
    [.14,.023],[.13,.056],[.105,.068],[.045,.083],[0,.066],[-.008,.023],[.02,.002]]
  const edges=[-1.125,-1.1,-1.07,-1.02,-.95,-.84,-.72,-.56,-.4,-.25,-.13,0,
    .11,.24,.38,.55,.71,.85,.95,1.02,1.07,1.1,1.125]
  k.grid(edges.length-1,rows.length-1,mat.plaid,c,(u,v,i,j)=>{
    const [t,h]=rows[j],a=edges[i],side=max(0,(abs(a)-.95)/.175)
    const wave=sin(a*17+sin(t*9+seed)*1.75+seed)*.012+sin(a*9+t*16)*.011
    const drop=side**2*(.226+.065*sin(t*9+a*3))
    const hem=j===12||j===16||j===0||abs(a)>1.12
    const foot=max(0,(t-.817)/.263)
    const edge=side*(1-foot)*(.057+.01*sin(34*t+a))
    const depth=t-.123*foot
    return [x+a*(w*.5+edge-.064*foot)+t*.008,y+h-drop+wave+.012*sin(t*23+a*6),
      z+(depth-.5)*d+.026*sin(6*a+seed)+.014*sin(15*a+t),(.97-drop*1.55+wave*4)*(hem?1.46:j===11?.69:1),u,.01+.93*(1-t/1.1)]
  })
}
export function bed(k,x,y,z,w,d,top,blanket,variant){
  const steel=variant%3===1,tint=steel?0x555c57:variant%2?0x905e3d:0x81553a
  const level=y+top-.328
  for(const s of [-1,1]){
    const u=x+s*(w*.5-.06),v=z+s*(d*.5-.06),height=s<0?1.02:.654
    k.box(u,level-.11,z,.091,.155,d-.165,tint,steel?30:wood)
    k.box(x,level-.091,v,w-.12,.126,.08,tint,steel?30:wood)
    for(const a of [-1,1]){
      const p=x+a*(w*.5-.057)
      if(steel)k.pipe([p,y,v],[p,y+height,v],.036,tint,9)
      else k.box(p,y,v,.105,height,.105,tint,wood)
      lathe(k,p,y+height-.023,v,[[0,.052],[.035,.056],[.042,.029],[.074,.043],[.1,.029],[.112,.001]],steel?brass:tint,30,8)
      for(const h of [level-.048,level+.014])k.pipe([p,h,v+.044],[p,h,v+.069],.014,brass)
    }
    for(let j=-4;j<=4;j++){
      const a=j/4,p=x+a*(w*.5-.19),h=y+height-.093+(1-a*a)*.082
      if(steel)k.pipe([p,level,v],[p,h,v],.014,tint)
      else k.box(p,level,v,(w-.29)/10,h-level,.049,tint,wood)
    }
    k.grid(10,4,steel?30:wood,tint,(u,vv)=>{
      const a=2*u-1,t=vv*tau
      return [x+a*(w*.5-.05),y+height-.093+.082*(1-a*a)+.057*sin(t),v+.058*cos(t),.85+.2*sin(t)]
    })
  }
  for(let j=-5;j<=5;j++)k.box(x,level,z+j*(d-.28)/11,w-.13,.038,.105,oak,wood)
  const mw=w-.156,md=d-.226
  lathe(k,x,level+.035,z,[[0,mw*.45,md*.46,.54],[.025,mw*.49,md*.49,.79],[.043,mw*.5,md*.5],
    [.051,mw*.495,md*.495,.8],[.177,mw*.494,md*.496],[.188,mw*.5,md*.5],
    [.211,mw*.478,md*.48],[.219,.001,.001]],0xe1d4b5,mat.cloth,24,.16)
  for(const a of [-1,1])cushion(k,x+a*mw*.237,level+.245,z-md*.36,mw*.477,.172,.454,0xf5ecd7,variant+a,.042)
  cover(k,x,y+top-.047,z+md*.141,mw,md*.69,blanket,variant)
}

export function desk(k,x,y,z,w,d,top,chair=true){
  const height=y+top
  for(let j=0;j<5;j++)k.box(x,height-.066,z+(j-2)*d/5,w,.066,d/5-.003,j%3?0xb68c65:0xc4986d,wood)
  for(const a of [-1,1]){
    k.box(x,height-.187,z+a*(d*.5-.09),w-.19,.122,.041,0x7b543d,wood)
    const p=x+a*(w*.5-.098)
    k.box(p,y+.175,z,.058,.072,d-.14,oak,wood)
    for(const s of [-1,1]){
      const v=z+s*(d*.5-.096)
      lathe(k,p,y,v,[[0,.032],[.043,.043],[.091,.032],[top-.282,.052],[top-.254,.061],
        [top-.23,.051],[top-.21,.055],[top-.063,.054]],0x91643e,wood,8,.51)
    }
  }
  for(const a of [-1,1]){
    const p=x+a*w*.276
    k.box(p,height-.178,z+d*.5-.061,w*.286,.107,.035,oak,wood)
    k.pipe([p,height-.124,z+d*.5-.064],[p,height-.124,z+d*.5+.003],.022,brass,8,.03)
  }
  if(!chair)return
  // Half tucked under the desk.
  const a=x-w*.083,b=z+d*.5+.024
  for(const s of [-1,1]){
    const p=a+s*.205
    for(const j of [-1,1])k.pipe([p+s*.023,y,b+j*.206],[p,y+.444,b+j*.185],.023,0x624735,7,.034)
    k.pipe([p,y+.406,b+.189],[p,y+.927,b+.27],.029,0x79523a)
    k.pipe([p,y+.195,b-.19],[p,y+.195,b+.2],.016,oak)
  }
  k.box(a,y+.403,b,.487,.058,.478,oak,wood)
  for(let j=-2;j<=2;j++)k.pipe([a+.072*j,y+.448,b+.191],[a+.072*j,y+.89,b+.284-.006*j*j],.013,oak)
  k.box(a,y+.829,b+.265,.487,.099,.049,0xa67446,wood)
}
export function lantern(k,x,y,z){
  lathe(k,x,y,z,[[0,.068],[.02,.088],[.052,.082],[.071,.057],[.082,.071]],0x505843,mat.rust)
  lathe(k,x,y,z,[[.079,.055],[.117,.071],[.153,.068],[.228,.043]],0xffdb96,mat.glass)
  lathe(k,x,y,z,[[.22,.075],[.239,.073],[.259,.05],[.28,.054],[.292,.001]],iron)
  for(const s of [-1,1]){
    k.pipe([x+s*.068,y+.043,z],[x+s*.088,y+.215,z],.01,iron)
    k.pipe([x+s*.088,y+.215,z],[x+s*.035,y+.26,z],.01,iron)
    k.pipe([x+s*.084,y+.223,z],[x+s*.064,y+.35,z],.004,iron,4)
    k.pipe([x+s*.064,y+.35,z],[x,y+.377,z],.004,iron,4)
    k.pipe([x+s*.044,y+.089,z+.048],[x-s*.04,y+.222,z+.051],.003,iron,4)
  }
}
export function stove(k,x,y,z){
  const shell=0x464743,rim=0x777467
  for(const a of [-1,1])for(const s of [-1,1])k.pipe([x+a*.314,y,z+s*.284],[x+a*.258,y+.204,z+s*.219],.039,iron,6,.062)
  for(const h of [.152,.651])k.box(x,y+h,z,.785,.06,.749,rim,mat.rust)
  lathe(k,x,y,z,[[.195,.371,.338,.51],[.234,.37,.34],[.643,.37,.34],[.667,.392,.36]],shell,30,16,.16)
  for(const h of [.711,1.32,1.99,2.69])lathe(k,x,y+h,z-.105,[[0,.132],[.051,.132],[.062,.114]],rim)
  k.pipe([x,y+.705,z-.105],[x,2.935,z-.105],.111,iron,14)
  for(const s of [-1,1])lathe(k,x+s*.208,y+.711,z+.113,[[0,.115],[.013,.116],[.013,.001]],iron)
  k.box(x,y+.248,z+.334,.536,.346,.042,rim)
  k.box(x,y+.264,z+.361,.491,.316,.034,0x242321)
  k.wall(x,y+.328,z+.382,.411,.218,mat.rust,0x4d3729)
  for(let j=-3;j<=3;j++)k.box(x+j*.057,y+.316,z+.392,.016,.24,.015,shell)
  for(const h of [.291,.502])k.pipe([x-.264,y+h,z+.381],[x-.264,y+h+.071,z+.381],.024,iron)
  k.pipe([x+.242,y+.418,z+.361],[x+.242,y+.418,z+.446],.018,rim)
  k.pipe([x+.242,y+.418,z+.446],[x+.357,y+.404,z+.446],.023,oak)
  k.box(x,y+.202,z+.372,.615,.034,.134,iron)
}
export function radio(k,x,y,z){
  k.box(x,y,z,.421,.235,.169,0x855f42,wood)
  k.box(x,y+.015,z+.079,.399,.202,.019,0x373931)
  for(let j=0;j<9;j++)k.box(x-.082,y+.033+j*.019,z+.095,.187,.008,.014,0xa18d70)
  k.wall(x+.111,y+.129,z+.103,.133,.055,30,0xe3c387)
  for(let j=0;j<8;j++)k.wall(x+.061+j*.014,y+.153,z+.104,.004,.028,30,iron)
  for(const u of [.074,.144])k.pipe([x+u,y+.069,z+.092],[x+u,y+.069,z+.129],.026,brass,9)
  k.pipe([x+.14,y+.226,z],[x+.242,y+.612,z-.03],.005,iron,5)
}
