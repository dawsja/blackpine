import * as T from 'three'
import {finishId as m} from '../urban-batch.js'
const {PI,sin,cos,hypot,ceil}=Math
export const iron=0x424949,cream=0xe4d6b4,red=0x99392b,sea=0x356462,wood=0x998370,tar=0x383735
const brass=0xb59862
export const light=new T.Color(4.2,2.8,1.22)
export function solid(space,x,y,z,w,h,d,surface='wood'){
  space.add({x,y,z,halfX:w/2,halfZ:d/2,h,noRoof:true,surface})
}
// Thin diagonal rails get a chain of short contacts instead of an AABB
// filling the entire accessible triangle on either side.
export function fence(space,x,z,u,v,y,h=1.12){
  const n=x===u||z===v?1:ceil(hypot(u-x,v-z)/.45)
  for(let i=0;i<n;i++){
    const t=(i+.5)/n
    solid(space,x+(u-x)*t,y,z+(v-z)*t,.1+Math.abs(u-x)/n,h,.1+Math.abs(v-z)/n)
  }
}
export function floorPad(space,x,z,w,d,y,roofAt,surface='wood'){
  space.add({x,z,halfX:w/2,halfZ:d/2,y:y-.16,h:.16,roofOnly:true,deck:true,roofAt,surface})
}
export function pavedPad(space,x,z,w,d,y,roofAt){
  floorPad(space,x,z,w,d,y,roofAt,'concrete')
}
// The same for a slab turned to match an angled lot. `u` and `v` offset it
// in the building's own frame.
export function turnedPad(space,x,z,q,w,d,y,u=0,v=0){
  const c=cos(q*PI*.5),s=-sin(q*PI*.5),cx=x+c*u-s*v,cz=z+s*u+c*v
  pavedPad(space,cx,cz,Math.abs(c)*w+Math.abs(s)*d,Math.abs(s)*w+Math.abs(c)*d,y,(a,b)=>
    Math.abs((a-cx)*c+(b-cz)*s)>w/2||Math.abs((b-cz)*c-(a-cx)*s)>d/2?-Infinity:y)
}
export function sign(k,x,y,z,w,h,tile){
  k.box(x,y-.055,z,w+.12,h+.11,.13,tar,m.pine)
  k.wall(x,y,z+.071,w,h,tile)
  k.box(x,y+h+.04,z+.045,w+.19,.064,.23,iron,m.rust)
  for(const a of [-1,1])k.box(x+a*w*.433,y-.14,z-.07,.087,h+.28,.085,wood,m.pine)
}
export function ring(k,x,y,z,r=.36,tire=false){
  for(let j=0;j<16;j++){
    const a=j*PI/8
    k.grid(1,6,m.cloth,tire?0x282828:j%4===0?cream:0xdb4924,(u,v)=>{
      const b=a+u*PI/8,t=v*PI*2,s=r*(1+.27*cos(t))
      return [x+s*cos(b),y+s*sin(b),z+.27*r*sin(t),.78+.2*cos(t)]
    })
    if(!tire){
      const p=t=>[x+1.36*r*cos(t),y+1.36*r*sin(t),z]
      k.pipe(p(a),p(a+PI/8),.011,cream,4)
    }
  }
}
export function festoon(k,a,b,sag=.58){
  const n=ceil(hypot(a[0]-b[0],a[2]-b[2])/.81)
  const p=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-4*t*(1-t)*sag,a[2]+(b[2]-a[2])*t]
  for(let j=0;j<n;j++){
    const [x,y,z]=p(j/n)
    k.pipe([x,y,z],p((j+1)/n),.014,tar,3)
    k.pipe([x,y,z],[x,y-.094,z],.028,iron,5)
    k.pipe([x,y-.087,z],[x,y-.16,z],.037,light,6,.065)
    k.pipe([x,y-.159,z],[x,y-.213,z],.065,light,6,.018)
  }
}
export function bench(k,space,x,z,q,y,base=0,picnic=false){
  k.place(x,z,q,y)
  const length=picnic?2.56:2.07,depth=picnic?1.8:.65
  solid(space,x,y+base,z,q%2?depth:length,picnic?.81:1,q%2?length:depth)
  for(const a of [-1,1]){
    const u=a*length*.38
    for(const s of [-1,1]){
      k.pipe([u,0,s*depth*.42],[u,picnic?.79:.5,-s*.17],.059,iron,6)
      k.box(u,0,s*depth*.42,.19,.045,.17,iron,m.rust)
    }
    k.box(u,.39,0,.097,.083,depth,iron)
    if(picnic){
      k.pipe([u,.4,0],[0,.749,0],.055,wood,5)
      k.box(u,.68,0,.084,.069,.85,wood,m.pine)
    }else{
      k.pipe([u,.42,-.19],[u,1.04,-.37],.046,iron)
      k.pipe([u,.45,.2],[u,.7,.15],.036,iron)
      k.pipe([u,.7,.15],[u,.73,-.27],.037,iron)
    }
  }
  for(let j=0;j<5;j++){
    const c=[0xba9168,0x987451,0xb38c64][j%3]
    k.box(0,picnic?.75:.47,(j-2)*(picnic?.17:.11),length,.062,picnic?.161:.103,c,m.pine)
    if(picnic){
      if(j<2)for(const s of [-1,1])k.box(0,.47,s*(.68+.15*j),length,.062,.143,c,m.pine)
    }else if(j<4)k.box(0,.58+j*.122,-.19-j*.039,length,.111,.058,c,m.pine)
  }
}
// Striped duck canvas stretched over the ridge, torn/scalloped at the
// hem. Metal edging, joinery and stock all share the enclosing block.
export function stall(k,space,x,z,q,y,tile,tint,base=0){
  k.place(x,z,q,y)
  const dx=cos(q*PI/2),dz=sin(q*PI/2)
  // Pickup sightlines pass above the wooden counter. The rear wall
  // and uprights remain solid at head height even on diagonal stalls.
  const contact=(u,v,w,h,d)=>solid(space,x+u*dx+v*dz,base+y,z-u*dz+v*dx,
    Math.abs(dx)*w+Math.abs(dz)*d,h,Math.abs(dz)*w+Math.abs(dx)*d)
  const sections=Number.isInteger(q)?1:8
  for(let j=0;j<sections;j++){
    const u=4.46*((j+.5)/sections-.5)
    contact(u,1.02,4.46/sections,1.035,.61)
    contact(u,-1.09,4.46/sections,2.61,.29)
  }
  for(const a of [-1,1]){
    contact(a*2.15,0,.16,.95,2.24)
    contact(a*2.15,1.12,.16,2.57,.16)
  }
  k.box(0,0,-1.13,4.37,2.61,.12,0x887766,5)
  k.box(0,0,1.01,4.37,.94,.36,tint,5)
  for(let i=-5;i<=5;i++)k.box(i*.4,.04,1.202,.06,.9,.049,cream,m.pine)
  for(const s of [-1,1]){
    k.box(s*2.13,.01,0,.121,.92,2.19,tint,5)
    for(const t of [-1,1]){
      k.box(s*2.17,0,t*1.13,.159,2.61,.154,cream,m.pine)
      k.box(s*2.17,.02,t*1.13,.2,.24,.196,iron,m.rust)
      k.pipe([s*2.17,1.91,t*1.13],[s*1.58,2.49,t*1.13],.056,wood,5)
    }
    k.box(0,2.45,s*1.13,4.56,.136,.134,wood,m.pine)
    k.pipe([s*2.18,2.54,-1.41],[s*2.18,3.24,0],.073,wood,5)
    k.pipe([s*2.18,2.54,1.41],[s*2.18,3.24,0],.073,wood,5)
  }
  for(let j=0;j<14;j++){
    const c=j%2?cream:tint
    for(const s of [-1,1]){
      const fabric=(u,v)=>[4.98*((j+u)/14-.5),3.28-.76*v-.054*sin(v*PI)+.026*sin(PI*u),s*v*1.6,.86+.14*sin(PI*u)]
      const skirt=(u,v)=>[4.98*((j+u)/14-.5),2.52-(.15+.096*sin(PI*u))*v,s*(1.6+.036*sin(v*3+j)),.82]
      for(const flip of [false,true]){
        k.grid(3,3,m.cloth,c,fabric,flip)
        k.grid(4,1,m.cloth,c,skirt,flip)
      }
    }
  }
  k.box(0,.927,1,4.63,.109,.72,0xbf986f,m.pine)
  sign(k,0,2.67,1.34,3.41,.66,tile)
  for(let row=0;row<3;row++){
    const h=.79+.522*row
    k.box(0,h,-.835,4.24,.063,.49,wood,m.pine)
    k.nearby(()=>{for(let j=-5;j<=5;j++){
      const u=.344*j,c=[red,brass,sea,cream,0x485559][(j+row+5)%5]
      if(tile===m.arcade){
        k.octagon(u,h+.27,-.78,.14,30,c)
        k.octagon(u,h+.27,-.751,.075,30,cream)
        k.octagon(u,h+.27,-.722,.035,30,red)
      }else if(tile===m.tickets){
        if(row===0)k.box(u,h+.067,-.78,.226,.18,.27,c,m.cloth)
      }else{
        const a=h+.066
        k.pipe([u,a,-.72],[u,a+.227,-.72],.088,c,7)
        k.pipe([u,a+.227,-.72],[u,a+.293,-.72],.089,c,7,.037)
        k.pipe([u,a+.288,-.72],[u,a+.36,-.72],.039,iron,7)
        k.wall(u,a+.04,-.629,.124,.139,m.print)
      }
    }})
  }
  if(tile===m.tickets){
    for(let i=-12;i<=12;i++)k.pipe([i*.16,Math.abs(i)<3?1.39:1.02,1],[i*.16,2.49,1],.018,brass,5)
    k.box(0,1.39,1,1,.05,.074,brass)
    k.wall(0,1.37,-1.05,2.62,.61,m.pier)
  }else{
    k.box(-1.51,1.037,.93,.52,.25,.38,iron,m.rust)
    k.wall(-1.51,1.098,1.13,.423,.14,m.plate)
    for(let j=0;j<5;j++)k.box(-1.65+j*.075,1.27,1.04,.04,.06,.067,cream)
  }
  // Back-of-house shutter and diagonal stays facing the parking court.
  k.place(x,z,q+2,y)
  for(const s of [-1,1]){
    k.box(0,1.11+s*.98,1.228,4.25,.128,.078,wood,m.pine)
    k.pipe([s*2.06,.29,1.254],[s*.36,1.93,1.254],.058,wood,5,.058,m.pine)
  }
  sign(k,0,1.17,1.31,2.77,.599,tile)
  k.wall(-1.43,.37,1.32,.61,.55,m.print)
}
export function pavilion(k,space,x,z,y,r,base=0,tint=sea){
  k.place(x,z,0,y)
  const point=(i,h,d=r)=>[d*cos((i+.5)*PI/4),h,d*sin((i+.5)*PI/4)]
  const column=3.16
  for(let i=0;i<8;i++){
    const a=point(i,0),b=point(i+1,0)
    const [u,,v]=a
    space.add({x:x+u,y:y+base,z:z+v,r:.155,h:column,surface:'wood'})
    k.pipe(a,point(i,column),.128,cream,8,.106,m.pine)
    for(const h of [.04,.32,2.67,3.01])k.pipe(point(i,h),point(i,h+.13),.181,tint,8,.159,m.pine)
    for(const s of [-1,1])k.pipe(point(i,2.38),point(i+.23*s,column,r*.94),.067,cream,6)
    k.pipe(point(i,column),point(i+1,column),.126,wood,6)
    if(i%2===0){
      fence(space,x+u,z+v,x+b[0],z+b[2],base+y)
      for(const h of [.18,1.02])k.pipe(point(i,h),point(i+1,h),.065,tint,6)
      for(let j=1;j<13;j++){
        const px=u+(b[0]-u)*j/13,pz=v+(b[2]-v)*j/13
        k.pipe([px,.15,pz],[px,1,pz],.032,cream,5)
      }
    }
    const left=point(i,3.22,r+.68),right=point(i+1,3.22,r+.68)
    const peak=4.28+r*.32
    const p=point(i,peak,.48),q=point(i+1,peak,.48)
    k.panel(right,left,p,q,4,tint)
    k.panel(left,right,q,p,5,wood,.43,.71)
    k.pipe(left,p,.056,iron,5)
    const hem=(u,v)=>[left[0]+(right[0]-left[0])*u,3.22-v*(.19+.116*Math.abs(sin(u*7*PI))),left[2]+(right[2]-left[2])*u]
    k.grid(28,1,m.pine,cream,hem)
    k.pipe(left,right,.061,cream,6)
    k.pipe(p,q,.058,cream,6)
  }
  const h=4.28+r*.32
  k.pipe([0,h-.09,0],[0,h+.43,0],.72,iron,8,.133)
  k.pipe([0,h+.41,0],[0,h+1.35,0],.053,brass,8,.029)
  for(const flip of [false,true])k.grid(7,2,m.cloth,red,(u,v)=>[u*1.11,h+1.27-.38*v-.19*u,.144*sin(u*6)],flip)
}
