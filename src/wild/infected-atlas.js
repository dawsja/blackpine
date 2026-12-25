import * as T from 'three'
import {rng,smooth,clamp} from './land.js'
import {angleAt,uAt,vAt,headPoint,sculpt,mouthDepth,across} from './infected-head.js'

// One atlas for all civilians. The first map holds the relief of skin, folds
// and seams as a tangent normal with a cavity term, the second holds blood,
// grime and wounds. The mesh is displaced by the same heights.
const {sin,cos,abs,exp,min,max,PI,sqrt,hypot,floor,ceil}=Math
const width=2048,height=1024
// x, y, w, h in texels, then the size of the cloth in metres.
export const tiles={
  face:[0,0,512,512,.62,.27],old:[512,0,512,512,.62,.27],
  tee:[1024,0,512,512,1,.62],coat:[1536,0,512,512,1,.62],
  hood:[0,512,512,512,1,.62],jeans:[512,512,384,512,.44,.92],cargo:[896,512,384,512,.44,.92],
  sleeve:[1280,512,256,512,.34,.66],arm:[1536,512,192,512,.26,.48],
  hair:[1728,512,192,512,.12,.2],boot:[1920,512,128,256,.42,.2],flat:[1920,768,128,256,1,1]
}
export function place(name,u,v){
  const [x,y,w,h]=tiles[name],inset=3
  return [(x+inset+clamp(u)*(w-2*inset))/width,(y+inset+clamp(v)*(h-2*inset))/height]
}

function sheet(name){
  const [x,y,w,h,W,H]=tiles[name],n=w*h
  return {name,x,y,w,h,W,H,h0:new Float32Array(n),
    marks:[0,1,2,3].map(()=>new Float32Array(n)),
    at:(px,py)=>[px/W*w,py/H*h]}
}

// A fold or groove along a line of points in metres. Cloth folds are steeper
// on one side, which is what `lean` is for.
let near=new Float32Array(1),which=new Float32Array(1)
function crease(t,target,points,wide,amount,lean=0,ends=.5){
  const p=points.map(([x,y])=>t.at(x,y))
  const sx=t.W/t.w,sy=t.H/t.h,far=wide*2.2,mx=far/sx,my=far/sy
  const lengths=[0]
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9
  for(let i=0;i<p.length;i++){
    x0=min(x0,p[i][0]);x1=max(x1,p[i][0]);y0=min(y0,p[i][1]);y1=max(y1,p[i][1])
    if(i)lengths[i]=lengths[i-1]+hypot((p[i][0]-p[i-1][0])*sx,(p[i][1]-p[i-1][1])*sy)
  }
  const total=lengths.at(-1)||1e-6
  y0=max(0,floor(y0-my));y1=min(t.h-1,ceil(y1+my));x0=floor(x0-mx);x1=ceil(x1+mx)
  const w=x1-x0+1,h=y1-y0+1
  if(h<=0)return
  if(near.length<w*h){near=new Float32Array(w*h);which=new Float32Array(w*h)}
  near.fill(1e9,0,w*h)
  // Each segment only visits its own surroundings. The nearest one wins, and
  // `which` keeps the place along the line with the side in its sign.
  for(let i=1;i<p.length;i++){
    const ax=p[i-1][0],ay=p[i-1][1],bx=p[i][0],by=p[i][1]
    const ex=(bx-ax)*sx,ey=(by-ay)*sy,l=ex*ex+ey*ey+1e-12
    const xa=max(x0,floor(min(ax,bx)-mx)),xb=min(x1,ceil(max(ax,bx)+mx))
    const ya=max(y0,floor(min(ay,by)-my)),yb=min(y1,ceil(max(ay,by)+my))
    for(let y=ya;y<=yb;y++)for(let x=xa,o=(y-y0)*w+xa-x0;x<=xb;x++,o++){
      const qx=(x-ax)*sx,qy=(y-ay)*sy
      let k=(qx*ex+qy*ey)/l
      k=k<0?0:k>1?1:k
      const dx=qx-ex*k,dy=qy-ey*k,d=dx*dx+dy*dy
      if(d>=near[o])continue
      near[o]=d
      const along=(lengths[i-1]+(lengths[i]-lengths[i-1])*k)/total+1
      which[o]=ex*qy-ey*qx<0?-along:along
    }
  }
  for(let y=0,o=0;y<h;y++)for(let x=0;x<w;x++,o++){
    if(near[o]>=far*far)continue
    const side=which[o]<0?-1:1,along=which[o]*side-1,d=sqrt(near[o])/wide*(1+lean*side)
    const taper=ends?smooth(0,ends,along)*smooth(0,ends,1-along):1
    if(taper)target[(y+y0)*t.w+((x+x0)%t.w+t.w)%t.w]+=amount*taper*exp(-d*d)
  }
}
function dab(t,target,cx,cy,rx,ry,amount){
  const [px,py]=t.at(cx,cy),ax=rx/t.W*t.w,ay=ry/t.H*t.h
  for(let y=max(0,floor(py-ay*2));y<=min(t.h-1,py+ay*2);y++)for(let x=floor(px-ax*2);x<=px+ax*2;x++){
    const d=((x-px)/ax)**2+((y-py)/ay)**2
    if(d>4)continue
    const i=y*t.w+((x%t.w)+t.w)%t.w
    target[i]=max(target[i],amount*(1-smooth(0,4,d)))
  }
}
// Runs thin out on the way down and end in a heavier drop.
function drip(t,target,r,x,y,length,wide){
  const points=[[x,y]],n=7
  for(let i=1;i<=n;i++){x+=(r()-.5)*wide*1.5;points.push([x,y-length*i/n])}
  crease(t,target,points,wide,.95,0,.02)
  dab(t,target,x,y-length,wide*1.25,wide*2,1)
}
function spray(t,target,r,cx,cy,spread,n,size){
  for(let i=0;i<n;i++){
    const a=r()*2*PI,d=spread*r()**.6,s=size*(.3+r()**3)
    dab(t,target,cx+cos(a)*d,cy+sin(a)*d*1.2,s,s*(1+r()*.9),.6+.45*r())
  }
}
const arc=(x0,y0,x1,y1,x2,y2,n=7)=>Array.from({length:n+1},(_,i)=>{
  const k=i/n,j=1-k
  return [j*j*x0+2*j*k*x1+k*k*x2,j*j*y0+2*j*k*y1+k*k*y2]
})
// Slow undulation, so cloth never lies perfectly even between its folds.
function swell(t,r,cell,amount){
  const gw=max(2,Math.round(t.W/cell)),gh=Math.round(t.H/cell)+2
  const g=Array.from({length:gw*gh},()=>r()*2-1)
  for(let y=0;y<t.h;y++)for(let x=0;x<t.w;x++){
    const u=x/t.w*gw,v=y/t.h*(gh-2),i=floor(u),j=floor(v)
    const a=smooth(0,1,u-i),b=smooth(0,1,v-j),k=(i+1)%gw
    t.h0[y*t.w+x]+=amount*((g[j*gw+i]*(1-a)+g[j*gw+k]*a)*(1-b)+(g[(j+1)*gw+i]*(1-a)+g[(j+1)*gw+k]*a)*b)
  }
}
function creases(t,r,n,y0,y1,length,wide,amount,slope=.4){
  for(let i=0;i<n;i++){
    const x=r()*t.W,y=y0+(y1-y0)*r(),a=(r()-.5)*2*slope+(r()<.5?PI:0),l=length*(.5+r()),bend=(r()-.5)*l*.5
    crease(t,t.h0,arc(x,y,x+cos(a)*l*.5,y+sin(a)*l*.5+bend,x+cos(a)*l,y+sin(a)*l,5),wide*(.6+.8*r()),amount*(.5+.7*r()),.38)
  }
}
function vein(t,r,x,y,a,length,wide,amount,out){
  const points=[[x,y]]
  for(let i=0;i<8;i++){
    a+=(r()-.5)*.9
    x+=cos(a)*length/8;y+=sin(a)*length/8
    points.push([x,y])
    if(wide>.0008&&r()<.36)vein(t,r,x,y,a+(r()<.5?-1:1)*(.5+r()*.5),length*.5,wide*.68,amount*.6,out)
  }
  crease(t,t.h0,points,wide*1.4,amount,0,.2)
  crease(t,out,points,wide*1.15,.9,0,.2)
}

function face(name){
  const t=sheet(name),old=name==='old',r=rng(old?8841:5527),grid=64,side=grid+1
  const {h0,w,h,marks:[red,late,veins,sore]}=t
  // Sheet positions vary slowly, so they are interpolated from a coarse grid.
  const base=new Float32Array(side*side*3),p=[]
  for(let j=0;j<side;j++)for(let i=0;i<side;i++)base.set(headPoint(angleAt(i/grid),j/grid,p),(j*side+i)*3)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/(w-1)*grid,v=y/(h-1)*grid,i=min(grid-1,floor(u)),j=min(grid-1,floor(v)),a=u-i,b=v-j
    const o=(j*side+i)*3,q=o+side*3
    for(let k=0;k<3;k++)p[k]=(base[o+k]*(1-a)+base[o+3+k]*a)*(1-b)+(base[q+k]*(1-a)+base[q+3+k]*a)*b
    if(p[2]>-.02)h0[y*w+x]=sculpt(p[0],p[1],p[2],old)
    if(p[2]>.05&&mouthDepth(p[0],p[1],old)>.02)sore[y*w+x]=-1
  }
  // Fine lines are placed in face coordinates. Angles count as 10 cm of radius.
  t.at=(x,y)=>{const a=x/.1;return [uAt(a)*(w-1),vAt(a,y)*(h-1)]}
  t.W=.34;t.H=.29
  const X=x=>.1*across(x)
  const line=(points,wide,amount,ends=.5,to=h0)=>{for(const s of [-1,1])
    crease(t,to,points.map(([x,y])=>[s*X(x),y]),wide,amount*(.8+.4*r()),0,ends)}
  line(arc(.0138,1.6135,.0265,1.602,.0335,1.572),.0022,old?-.0034:-.0023)
  line(arc(.018,1.6095,.031,1.601,.0375,1.576),.0032,.0011)
  line(arc(.0145,1.651,.026,1.634,.047,1.6395),.0017,old?-.0026:-.0017)
  line(arc(.0175,1.646,.028,1.6305,.045,1.634),.0015,old?-.0016:-.0007)
  line(arc(.0175,1.6605,.032,1.6715,.049,1.6595),.0013,-.0022)
  line(arc(.0185,1.6555,.032,1.6658,.0468,1.6555),.0011,.0013)
  line(arc(.0185,1.6535,.033,1.6462,.0468,1.6545),.0012,.0015)
  line(arc(.0285,1.568,.033,1.558,.0325,1.547),.0016,-.0016)
  line([[.0065,1.667],[.0075,1.677],[.0062,1.688]],.0015,old?-.0024:-.0013)
  for(let i=0;i<(old?5:3);i++){
    const y=1.6915+i*(old?.0075:.0105)
    crease(t,h0,Array.from({length:9},(_,k)=>[X(-.042+k*.0105),y+.0022*sin(k*1.4+i*2)+.004*(1-((k-4)/4)**2)]),.0014,old?-.0015:-.0008,0,.35)
  }
  for(const s of [-1,1])for(let i=0;i<4;i++)crease(t,h0,arc(s*.069,1.656+(i-1)*.0035,s*.078,1.657+(i-1)*.007,s*.09,1.655+(i-1.4)*.01),.0011,old?-.0014:-.0007)
  for(let i=0;i<26;i++){
    const x=-.022+i*.0018,top=i&1
    crease(t,h0,[[X(x),top?1.578:1.5615],[X(x+.0005),top?1.5845:1.567]],.0006,-.0008*r(),0,.4)
  }
  // Slack, dried skin along the hollows of the cheek.
  for(let i=0;i<34;i++){
    const s=r()<.5?-1:1,x=.048+r()*.05,y=1.565+r()*.06
    crease(t,h0,arc(s*x,y,s*(x+.008),y+.012,s*(x+.006+r()*.006),y+.026),.0011+r()*.0008,-.0005-.0007*r())
  }
  for(let i=0;i<(old?22:15);i++){
    const s=i&1?1:-1,a=s>0?PI*(.3+r()*.5):PI*(.2+r()*.5)
    vein(t,r,s*(.07+r()*.06),1.64+r()*.075,a,.05+r()*.03,.0013,.0006,veins)
  }
  for(let i=0;i<9;i++)vein(t,r,(r()-.5)*.09,1.735+r()*.025,r()*6.3,.05,.0011,.0004,veins)
  // Torn flesh: a gash over the brow, or a cheek that has been bitten open.
  const tear=(x,y,rx,ry)=>{
    dab(t,sore,x,y,rx,ry,1)
    for(let i=0;i<26;i++){
      const a=i/26*2*PI,k=.75+.45*r()
      crease(t,h0,[[x+cos(a)*rx*k*.9,y+sin(a)*ry*k*.9],[x+cos(a+.28)*rx*k*1.05,y+sin(a+.28)*ry*k*1.05]],.0016,.0014,0,.2)
      crease(t,h0,[[x,y],[x+cos(a)*rx*k*.8,y+sin(a)*ry*k*.8]],.0014,(r()-.62)*.003,0,.3)
    }
  }
  if(old){tear(-.063,1.5975,.0125,.0105);tear(.05,1.735,.009,.013)}
  else{tear(.034,1.7,.005,.0135);tear(.091,1.612,.006,.009)}
  const chin=(to,strong)=>{
    dab(t,to,0,1.563,.036*strong,.017,.9);dab(t,to,.012,1.549,.024,.015,.85*strong)
    for(let i=0;i<9;i++)drip(t,to,r,(r()-.5)*.062,1.562-r()*.01,.012+r()*.024,.0012+r()*.0016)
    dab(t,to,0,1.585,.027,.007,.62*strong)
  }
  chin(red,1);chin(late,.7)
  for(const s of [-1,1])drip(t,red,r,s*X(.0065),1.604,.016+r()*.01,.0017)
  drip(t,late,r,X(.03),1.647,.055,.0019);drip(t,late,r,X(.036),1.646,.035,.0014);drip(t,late,r,X(-.029),1.647,.03,.0013)
  const wound=old?[-.063,1.592]:[.034,1.693]
  for(const to of [red,late])for(let i=0;i<4;i++)drip(t,to,r,wound[0]+(r()-.5)*.012,wound[1],.02+r()*.035,.0014+r()*.0014)
  spray(t,red,r,.03,1.6,.06,46,.0017);spray(t,late,r,-.05,1.66,.06,34,.0015)
  for(let i=0;i<h0.length;i++)h0[i]+=(r()-.5)*.00016
  t.span=(x,y)=>{
    const o=min(grid-1,floor(y/h*grid))*side+min(grid-1,floor(x/w*grid)),a=o*3,b=a+3,c=a+side*3
    return [hypot(base[b]-base[a],base[b+1]-base[a+1],base[b+2]-base[a+2])*grid/w,
      hypot(base[c]-base[a],base[c+1]-base[a+1],base[c+2]-base[a+2])*grid/h]
  }
  return t
}

// Shirts start at the hem, 88 cm above the soles. The centre front is halfway
// across the sheet and the centre back is its edge.
const hem=.88
function torso(name){
  const t=sheet(name),r=rng({tee:311,coat:977,hood:2203}[name]),{h0,marks:[red,late,grime,hole]}=t
  const heavy=name==='tee'?.72:name==='coat'?.95:1.12,Y=y=>y-hem
  swell(t,r,.11,.0035*heavy);swell(t,r,.05,.0014*heavy)
  for(const s of [-1,1]){
    // Drag lines hang from the armpits and the points of the shoulders.
    for(let i=0;i<6;i++){
      const y=1.37-i*.026
      crease(t,h0,arc(.5+s*(.205-i*.006),Y(y),.5+s*(.13-.012*i),Y(y-.05-.02*i),.5+s*(.03+.02*r()),Y(y-.1-.05*r()-.024*i)),.0095,(.0055-.0004*i)*heavy,.42*s)
      crease(t,h0,arc(.5+s*(.29+i*.004),Y(y),.5+s*(.36+.01*i),Y(y-.06-.02*i),.5+s*(.44+.02*r()),Y(y-.1-.05*r()-.03*i)),.0095,(.005-.0003*i)*heavy,-.42*s)
    }
    for(let i=0;i<4;i++)crease(t,h0,arc(.5+s*(.17-.03*i),Y(1.465-.004*i),.5+s*(.12-.018*i),Y(1.41-.02*i),.5+s*(.075-.012*i),Y(1.33-.02*i)),.009,.0034*heavy,.4*s)
    // Cloth gathers over the hips and in the small of the back.
    for(let i=0;i<8;i++){
      const y=.955+i*.024+.012*r(),x=.5+s*(.25+(r()-.5)*.06),l=.1+.08*r()
      crease(t,h0,arc(x-l,Y(y+.024*r()),x,Y(y-.014),x+l,Y(y+.03*r())),.0085,(.0052+.003*r())*heavy,.45)
    }
    for(let i=0;i<5;i++){
      const y=1.02+i*.028
      crease(t,h0,arc(.5+s*.32,Y(y+.03),.5+s*.42,Y(y-.012),.5+s*.52,Y(y+.008*r())),.0095,.0056*heavy,.45)
    }
    crease(t,h0,[[.5+s*.252,Y(.88)],[.5+s*.25,Y(1.12)],[.5+s*.247,Y(1.36)]],.0022,.0016,0,0)
  }
  creases(t,r,46,.02,.54,.075,.0052,.0019*heavy)
  creases(t,r,60,.02,.56,.035,.003,.0009*heavy,.9)
  if(name==='coat'){
    // Button placket, chest pockets with flaps, a yoke across the shoulders.
    for(const x of [.4835,.5165])crease(t,h0,[[x,0],[x,.58]],.0016,.0017,0,0)
    for(let i=0;i<7;i++)dab(t,h0,.5,.045+i*.079,.0045,.0045,.0032)
    for(const s of [-1,1]){
      const x=.5+s*.098,box=[[-.047,1.27],[-.044,1.262],[.044,1.262],[.047,1.27],[.047,1.375],[-.047,1.375],[-.047,1.27]]
      crease(t,h0,box.map(([a,b])=>[x+a,Y(b)]),.0021,.0024,0,0)
      crease(t,h0,[[x-.05,Y(1.352)],[x,Y(1.336)],[x+.05,Y(1.352)]],.0026,.0032,.5,0)
      dab(t,h0,x,Y(1.348),.005,.005,.003)
    }
    crease(t,h0,Array.from({length:11},(_,i)=>[(i-5)*.045,Y(1.392)]),.0018,.0022,0,.05)
    for(const s of [-1,1])crease(t,h0,[[.5+s*.05,Y(1.425)],[.5+s*.2,Y(1.41)]],.0018,.0022,0,.05)
  }
  if(name==='hood'){
    crease(t,h0,[[.5,0],[.5,.56]],.0032,.0035,0,0);crease(t,h0,[[.4915,0],[.4915,.56]],.0014,-.0018,0,0);crease(t,h0,[[.5085,0],[.5085,.56]],.0014,-.0018,0,0)
    for(const s of [-1,1])crease(t,h0,[[.5+s*.16,Y(.965)],[.5+s*.158,Y(1.035)],[.5+s*.095,Y(1.125)],[.5+s*.012,Y(1.13)]],.0028,.0042,.4*s,0)
    for(let i=0;i<150;i++)crease(t,h0,[[i/150,0],[i/150,.043]],.0017,.0021,0,0)
    crease(t,h0,[[0,.047],[.5,.047],[.999,.047]],.0022,-.003,0,0)
  }else crease(t,h0,[[0,.022],[.5,.022],[.999,.022]],.0014,-.0012,0,0)

  // Down the front from the mouth, or soaked through from one side.
  const runs=(to,x,y,n,wide,long)=>{for(let i=0;i<n;i++)drip(t,to,r,x+(r()-.5)*wide,Y(y)-r()*.02,long*(.25+r()),.0018+r()*.0034)}
  dab(t,red,.507,Y(1.435),.04,.04,1);dab(t,red,.485,Y(1.375),.026,.045,.8);runs(red,.5,1.4,14,.1,.17)
  spray(t,red,r,.5,Y(1.33),.17,110,.0038)
  dab(t,late,.6,Y(1.17),.062,.055,1.05);dab(t,late,.635,Y(1.11),.044,.06,.95);runs(late,.61,1.13,13,.13,.18)
  dab(t,late,.02,Y(1.31),.05,.045,.8);runs(late,.02,1.3,8,.09,.16);spray(t,late,r,.57,Y(1.2),.2,80,.004)
  // A hand dragged across the ribs.
  for(let i=0;i<4;i++)crease(t,i&1?red:late,arc(.36+i*.004,Y(1.2-i*.017),.41,Y(1.17-i*.018),.45+.01*r(),Y(1.12-i*.02)),.0052,.75,0,.45)
  for(let i=0;i<34;i++)dab(t,grime,r(),r()*.6,.03+r()*.06,.02+r()*.05,.35+.5*r())
  for(const x of [.27,.73])dab(t,grime,x,Y(1.33),.05,.07,.9)
  dab(t,grime,.5,Y(1.4),.07,.06,.7);dab(t,grime,.5,.01,.6,.035,.8)
  const rip=(x,y,rx,ry)=>{
    dab(t,hole,x,Y(y),rx,ry,1);dab(t,red,x,Y(y),rx*2.2,ry*2,.95);dab(t,late,x,Y(y),rx*2,ry*1.8,.9)
    for(let i=0;i<18;i++){const a=i/18*2*PI;crease(t,h0,[[x+cos(a)*rx,Y(y)+sin(a)*ry],[x+cos(a)*rx*1.7,Y(y)+sin(a)*ry*1.7]],.002,.002*r(),0,.4)}
  }
  if(name==='tee'){rip(.415,1.19,.011,.026);rip(.88,1.3,.014,.02)}
  if(name==='coat')rip(.61,1.165,.013,.019)
  if(name==='hood'){rip(.4,1.24,.009,.022);rip(.13,1.17,.016,.013)}
  return t
}

// One trouser leg, seen from outside: the sheet's centre is the front crease,
// a quarter is the outer seam for the left leg and is mirrored for the right.
function trousers(name){
  const t=sheet(name),cargo=name==='cargo',r=rng(cargo?4413:719),{h0,W,marks:[red,late,grime,hole]}=t
  const Y=y=>y-.07,mid=W/2
  swell(t,r,.09,.0036);swell(t,r,.04,.0013)
  // Whiskers fan out from the crotch, smiles hang under the seat.
  for(let i=0;i<6;i++){
    crease(t,h0,arc(mid-.1+.012*i,Y(.80-.014*i),mid-.03,Y(.835-.012*i),mid+.07+.008*i,Y(.885-.022*i)),.008,.0045-.0004*i,.42)
    crease(t,h0,arc(.015,Y(.79-.022*i),.05,Y(.775-.026*i),.105,Y(.80-.02*i)),.008,.004,.42)
  }
  // The knee pulls the cloth from the shin, and it bunches behind the joint.
  for(let i=0;i<8;i++){
    const y=.565-i*.017
    crease(t,h0,arc(-.085,Y(y+.028*r()),0,Y(y-.014),.085,Y(y+.028*r())),.0072,.0068,.45)
  }
  for(const s of [-1,1])for(let i=0;i<5;i++)crease(t,h0,arc(mid+s*.115,Y(.56-.026*i),mid+s*.07,Y(.54-.02*i),mid+s*.02,Y(.565-.03*i)),.0078,.0042,.42*s)
  for(let i=0;i<7;i++){
    const x=r()*W,y=.44-i*.032
    crease(t,h0,arc(x,Y(y),x+.07,Y(y-.05),x+.17,Y(y-.045-.03*r())),.009,.0045,.42)
  }
  // Stacks of cloth above the boot.
  for(let i=0;i<7;i++){
    const x=r()*W,y=.105+i*.0185
    crease(t,h0,arc(x,Y(y),x+.11,Y(y+.016*(r()-.5)),x+.25,Y(y+.008)),.0072,.0078-.0005*i,.45,.3)
  }
  creases(t,r,44,.02,.86,.055,.0048,.0017);creases(t,r,60,.02,.88,.028,.0028,.0009,1)
  for(const x of [W*.25,W*.75])for(const d of [-.0045,.0045])crease(t,h0,[[x+d,0],[x+d*.8,.45],[x+d,.9]],.0016,.0013,0,0)
  crease(t,h0,[[0,.018],[W/2,.018],[W-.001,.018]],.0018,-.0016,0,0)
  if(cargo){
    const x=W*.75,box=[[-.052,.56],[.052,.56],[.052,.715],[-.052,.715],[-.052,.56]]
    crease(t,h0,box.map(([a,b])=>[x+a,Y(b)]),.0036,.0058,0,0)
    crease(t,h0,[[x-.056,Y(.69)],[x+.056,Y(.69)]],.0044,.0062,.5,0)
    for(const k of [-.032,.032])dab(t,h0,x+k,Y(.7),.0045,.0045,.003)
  }
  // Slant pocket at the front, patch pocket at the back.
  crease(t,h0,[[mid+.035,Y(.945)],[mid+.095,Y(.84)]],.0024,.0032,.4,0)
  crease(t,h0,[[.022,Y(.905)],[.1,Y(.905)],[.1,Y(.80)],[.061,Y(.785)],[.022,Y(.80)],[.022,Y(.905)]],.0021,.0024,0,0)
  dab(t,red,mid+.03,Y(.79),.034,.05,.75);spray(t,red,r,mid,Y(.7),.15,70,.0036)
  for(let i=0;i<7;i++)drip(t,red,r,mid+(r()-.5)*.13,Y(.8),.06+r()*.12,.0018+r()*.0026)
  dab(t,late,mid-.01,Y(.5),.045,.04,.9);spray(t,late,r,mid,Y(.46),.16,60,.0036)
  for(let i=0;i<9;i++)drip(t,late,r,mid+(r()-.5)*.1,Y(.49),.05+r()*.16,.0018+r()*.0028)
  dab(t,grime,mid,Y(.5),.075,.07,.95);dab(t,grime,mid,0,.5,.11,1);dab(t,grime,.06,Y(.85),.07,.05,.6)
  for(let i=0;i<22;i++)dab(t,grime,r()*W,r()*.9,.02+r()*.04,.02+r()*.05,.3+.5*r())
  const rip=(x,y,rx,ry)=>{
    dab(t,hole,x,Y(y),rx,ry,1);dab(t,late,x,Y(y),rx*1.8,ry*2.2,.85);dab(t,red,x,Y(y),rx*1.5,ry*1.7,.75)
    for(let i=0;i<9;i++){const k=(i/8-.5)*1.5;crease(t,h0,[[x+rx*k,Y(y)-ry*.75],[x+rx*k*1.05,Y(y)+ry*.75]],.0011,.0026*r(),0,.2)}
  }
  if(cargo)rip(mid+.03,.34,.02,.013);else{rip(mid-.004,.515,.031,.0125);rip(mid+.045,.655,.014,.009)}
  return t
}
function sleeve(){
  const t=sheet('sleeve'),r=rng(6121),{h0,W,marks:[red,late,grime,hole]}=t,Y=y=>y-.83,mid=W/2
  swell(t,r,.08,.0032);swell(t,r,.035,.0011)
  // The front of the elbow folds flat, its point is stretched smooth.
  for(let i=0;i<8;i++){
    const y=1.165-i*.0145
    crease(t,h0,arc(mid-.075,Y(y+(i-4)*.006+.012),mid,Y(y-.004),mid+.075,Y(y+(i-4)*.006+.012*r())),.0062,.0066,.45)
  }
  for(let i=0;i<7;i++){
    const x=r()*W,y=1.37-i*.027
    crease(t,h0,arc(x,Y(y),x+.05,Y(y-.045),x+.12,Y(y-.05-.02*r())),.0078,.0046,.42)
    crease(t,h0,arc(r()*W,Y(.9+i*.02),r()*W,Y(.905+i*.02),r()*W,Y(.9+i*.022)),.0066,.0044,.42)
  }
  for(let i=0;i<5;i++)crease(t,h0,arc(mid+.12,Y(1.35-.03*i),mid+.17,Y(1.29-.03*i),mid+.23,Y(1.27-.034*i)),.0078,.0044,.42)
  creases(t,r,30,.03,.6,.045,.0042,.0015);creases(t,r,40,.03,.6,.025,.0026,.0008,1)
  crease(t,h0,[[.004,0],[.004,.6]],.0016,.0015,0,0)
  crease(t,h0,[[0,Y(.905)],[W/2,Y(.905)],[W-.001,Y(.905)]],.0022,-.0022,0,0)
  dab(t,red,mid,Y(.88),.2,.035,.85);spray(t,red,r,mid,Y(.96),.13,60,.0034)
  for(let i=0;i<5;i++)drip(t,red,r,r()*W,Y(1),.05+r()*.06,.002+r()*.002)
  dab(t,late,mid+.06,Y(1.28),.04,.045,.95);spray(t,late,r,mid,Y(1.1),.15,50,.0034)
  for(let i=0;i<8;i++)drip(t,late,r,mid+.06+(r()-.5)*.07,Y(1.27),.05+r()*.12,.0018+r()*.0022)
  dab(t,grime,.02,Y(1.1),.05,.05,.9);dab(t,grime,mid,Y(.86),.3,.03,.9);dab(t,grime,mid,Y(1.4),.2,.04,.4)
  dab(t,hole,mid+.05,Y(1.285),.009,.02,1)
  return t
}
function arm(){
  const t=sheet('arm'),r=rng(3391),{h0,W,marks:[red,late,veins,sore]}=t,Y=y=>y-.73,mid=W/2
  swell(t,r,.05,.0008)
  // Muscle along the forearm, tendons at the wrist, the ends of both bones.
  for(const x of [-.05,.012,.055])crease(t,h0,arc(mid+x,Y(1.09),mid+x*1.3,Y(1.02),mid+x*.4,Y(.9)),.012,.0036,0,.5)
  for(const x of [-.014,-.004,.009])crease(t,h0,[[mid+x*1.5,Y(.96)],[mid+x,Y(.86)],[mid+x*1.8,Y(.77)]],.0022,.0017,0,.4)
  for(const x of [W*.25,W*.75])dab(t,h0,x,Y(.868),.009,.011,.0036)
  dab(t,h0,.006,Y(1.115),.014,.018,.0045)
  for(let i=0;i<16;i++)vein(t,r,r()*W,Y(.8+r()*.28),(r()<.5?1:-1)*PI/2+(r()-.5)*.5,.1+r()*.06,.0016,.0012,veins)
  for(let i=0;i<10;i++)crease(t,h0,[[0,Y(.852+i*.004)],[W/2,Y(.85+i*.004)],[W-.001,Y(.852+i*.004)]],.001,-.0005,0,0)
  const cut=(x,y,rx,ry)=>{
    dab(t,sore,x,Y(y),rx,ry,1);dab(t,h0,x,Y(y),rx,ry,-.0035)
    for(const to of [red,late]){dab(t,to,x,Y(y),rx*1.9,ry*1.6,.85);for(let i=0;i<4;i++)drip(t,to,r,x+(r()-.5)*rx*2,Y(y)-ry*.5,.04+r()*.07,.0014+r()*.0014)}
  }
  cut(mid+.02,1.005,.008,.024);cut(W*.2,.93,.006,.014)
  for(let i=0;i<3;i++)crease(t,sore,arc(mid-.05+i*.009,Y(.99),mid-.042+i*.009,Y(.96),mid-.04+i*.009,Y(.925)),.0013,.8,0,.3)
  dab(t,red,mid,Y(.77),.3,.055,.9);spray(t,red,r,mid,Y(.87),.12,70,.0026)
  dab(t,late,mid,Y(.745),.3,.035,.8);spray(t,late,r,mid,Y(.95),.13,50,.0026)
  for(let i=0;i<8;i++)drip(t,red,r,r()*W,Y(.9),.04+r()*.05,.0014+r()*.0016)
  for(let i=0;i<h0.length;i++)h0[i]+=(r()-.5)*.00018
  return t
}
function boots(){
  const t=sheet('boot'),r=rng(911),{h0,W,H,marks:[red,late,grime]}=t,mid=W/2
  swell(t,r,.05,.0008)
  for(let i=0;i<30;i++)crease(t,h0,[[i/30*W,0],[i/30*W,.022]],.0022,-.0024,0,0)
  crease(t,h0,[[0,.029],[mid,.029],[W-.001,.029]],.0022,-.0036,0,0)
  crease(t,h0,[[0,.036],[mid,.036],[W-.001,.036]],.0018,.0018,0,0)
  crease(t,h0,arc(mid-.075,.038,mid,.09,mid+.075,.038),.0018,.0018,0,0)
  for(let i=0;i<4;i++)crease(t,h0,arc(mid-.075,.062+i*.009,mid,.073+i*.01,mid+.075,.062+i*.009),.0026,-.0024,0,.4)
  for(let i=0;i<4;i++)crease(t,h0,arc(0,.13+i*.014,.07,.124+i*.014,.13,.134+i*.014),.004,-.0028,0,.4)
  creases(t,r,26,.04,H,.03,.0022,-.0009,1)
  dab(t,grime,mid,0,.6,.05,1);for(let i=0;i<12;i++)dab(t,grime,r()*W,r()*H,.02+r()*.03,.01+r()*.02,.5)
  spray(t,red,r,mid,.07,.1,40,.0026);spray(t,late,r,mid,.05,.1,24,.0026)
  return t
}
// Three locks side by side: full, thinning and a few loose strands.
function locks(){
  const t=sheet('hair'),r=rng(1177),{h0,w,h,marks:[,,shade,cover]}=t,third=w/3
  for(let k=0;k<3;k++){
    const n=[44,28,13][k]
    for(let i=0;i<n;i++){
      const x0=(k+.08+.84*r())*third,bend=(r()-.5)*third*.34,wave=r()*6,thick=(1.1+1.2*r())*(k===2?.8:1)
      const end=h*(k===2?.02+.4*r():.02+.6*r()**1.6),tone=.25+.75*r()
      for(let y=ceil(end);y<h;y++){
        const v=1-y/h,x=clamp(x0+bend*v*v+sin(v*5+wave)*1.6*v,k*third+2,(k+1)*third-2)
        const wide=thick*smooth(end,end+h*.3,y)+.35
        for(let q=floor(x-wide-1);q<=x+wide+1;q++){
          const c=clamp(wide+.5-abs(q-x)),o=y*w+q
          if(c<=cover[o]*.6)continue
          cover[o]=max(cover[o],c);shade[o]=tone;h0[o]=.0009*tone+.0006*(1-((q-x)/(wide+1))**2)
        }
      }
    }
  }
  return t
}

// Plain numbers, so a worker can do this while the valley loads.
export function bakeAtlas(){
  const relief=new Uint8Array(width*height*4),marks=new Uint8Array(width*height*4),heights={}
  const r=rng(88123)
  // A little noise under the last bit hides the steps of eight-bit slopes.
  const noise=Float32Array.from({length:8191},r)
  let turn=0
  const byte=x=>{const k=x*255+noise[turn=(turn+1)%8191];return k<0?0:k>255?255:k}
  const plain=sheet('flat')
  for(const t of [face('face'),face('old'),torso('tee'),torso('coat'),torso('hood'),trousers('jeans'),trousers('cargo'),
    sleeve(),arm(),boots(),locks(),plain]){
    const {w,h,h0,marks:m}=t,skull=t.span
    // Cavities are where the surface lies below its own blurred average.
    const soft=Float32Array.from(h0),line=new Float32Array(max(w,h)+1),reach=skull?9:6
    if(t!==plain)for(const [n,m1,step,jump] of [[w,h,1,w],[h,w,w,1]])for(let j=0;j<m1;j++){
      const o=j*jump
      line[0]=0
      for(let i=0,k=o;i<n;i++,k+=step)line[i+1]=line[i]+soft[k]
      for(let i=0,k=o;i<n;i++,k+=step){const a=i>reach?i-reach:0,b=i+reach+1<n?i+reach+1:n;soft[k]=(line[b]-line[a])/(b-a)}
    }
    const gain=skull?210:t.name==='hair'?0:150,[m0,m1,m2,m3]=m
    let sx=t.W/w,sy=t.H/h
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
      const o=((y+t.y)*width+x+t.x)*4,row=y*w
      if(skull&&x%8===0)[sx,sy]=skull(x,y)
      const gx=(h0[row+min(w-1,x+1)]-h0[row+max(0,x-1)])/(2*sx)
      const gy=(h0[min(h-1,y+1)*w+x]-h0[max(0,y-1)*w+x])/(2*sy)
      const n=.5/sqrt(1+gx*gx+gy*gy)
      relief[o]=byte(.5-gx*n);relief[o+1]=byte(.5-gy*n)
      relief[o+2]=byte(.5+(h0[i]-soft[i])*gain)
      relief[o+3]=skull&&m3[i]>=0?0:255
      marks[o]=byte(m0[i]*.996);marks[o+1]=byte(m1[i]*.996);marks[o+2]=byte(m2[i]*.996);marks[o+3]=byte(m3[i]*.996)
    }
    heights[t.name]={w,h,data:h0}
  }
  return {relief,marks,heights}
}

let maps,ready
export const keepAtlas=data=>{ready=data}
export function atlas(){
  if(maps)return maps
  const {relief,marks,heights}=ready??bakeAtlas()
  ready=null
  const texture=data=>{
    const map=new T.DataTexture(data,width,height,T.RGBAFormat)
    map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
    map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true
    return map
  }
  // Heights for the mesh, averaged over the area one vertex stands for.
  function lift(name,u,v,du=.01,dv=.01){
    const {w,h,data}=heights[name]
    let sum=0
    for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){
      const x=Math.round(clamp(u+i*du)*(w-1)),y=Math.round(clamp(v+j*dv)*(h-1))
      sum+=data[y*w+x]*(i||j?1:2)
    }
    return sum/10
  }
  maps={relief:texture(relief),marks:texture(marks),lift}
  return maps
}
