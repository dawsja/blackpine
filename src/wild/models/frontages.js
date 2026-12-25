import {finishId as m} from '../urban-batch.js'
import {iron,wood,cream,tar,pavedPad} from './quayside.js'
const {ceil,min,max,abs}=Math

export function setback(b,f,cfg,room,h,count,step,tile,color){
  const {w,d,kind,site,sign}=cfg
  const office=kind==='office'
  const u=w*(sign%2?.679:.781),v=d*(sign%3?.719:.81)
  const a=count?(sign%2?-.102:.076)*w:0,c=count?-.079*d:0
  const {x,z}=room.world(a,c),rise=count*step
  if(count){
    pavedPad(site.space,x,z,cfg.q%2?v:u,cfg.q%2?u:v,site.y+h+rise)
    // Recessed ribbon windows on the tower. Structural mullions extend
    // out past the parapet, with an off-centre vertical service riser.
    for(let j=0;j<4;j++){
      const len=j%2?v:u,t=(j%2?u:v)*.5,n=ceil(len/(office?2.97:3.21))
      b.place(x,z,cfg.q+j)
      for(let l=0;l<count;l++){
        const y=h+l*step
        b.wall(0,y,t,len,step,tile,color,.71,1)
        b.box(0,y+step-.19,t,len+.17,.196,.321,office?iron:0xa8a49c)
        for(let i=0;i<n;i++){
          const p=len*((i+.5)/n-.5)
          b.wall(p,y+.51,t+.012,len/n*(office?.93:.726),step-.98,(office?12:8)+(i+l*3)%2,0xcaccc9,.66,.98)
        }
      }
      for(let i=0;i<=n;i++){
        const p=len*(i/n-.5)
        b.box(p,h,t+.083,.21,rise+.315,.27,office?0x58636a:0xb6aea4)
      }
      b.box(0,h+rise,t,len,.416,.2,color,tile)
      b.box(0,h+rise+.402,t,len+.29,.092,.35,iron)
    }
    b.place(cfg.x,cfg.z,cfg.q)
    b.flat(a,h+rise,c,u,v,2,0x9e9e99)
    if(office){
      b.box(a-u*.316,h,c+v*.49,u*.131,rise+1.14,1.23,0x899597,6)
      b.box(a-u*.316,h+rise+1.14,c+v*.49,u*.134,.19,1.36,iron)
    }
  }
  const top=h+rise
  if(sign%3===1&&w>=11){
    const tx=a-.134*w,tz=c-.14*d,r=min(1.55,w*.087)
    const base=top+(office?4.63:3.16)
    for(const s of [-1,1])for(const t of [-1,1]){
      const p=[tx+s*r*.66,base-1.03,tz+t*r*.66]
      b.pipe(p,[p[0],base,p[2]],.076,iron)
      b.pipe(p,[tx-s*r*.66,base,p[2]],.046,iron)
    }
    b.pipe([tx,base, tz],[tx,base+r*1.96,tz],r,wood,18,r,5)
    for(let j=0;j<5;j++)b.pipe([tx,base+j*.44*r+.08,tz],[tx,base+j*.44*r+.16,tz],r+.041,iron,18)
    b.pipe([tx,base+1.96*r,tz],[tx,base+2.6*r,tz],r*1.12,iron,18,.17,6)
  }else{
    const px=a-w*.164,pz=c+d*.184
    for(const s of [-1,1]){
      const start=[px+(s<0?-1.08:0),top+(s<0?.07:.79),pz+1.36]
      b.plane(start,[1.08,-s*.72,0],[0,0,-2.72],1.08,2.72,m.glass,0x9aa8ac)
      for(let j=0;j<=4;j++)f.pipe([px,top+.79,pz-1.36+j*.68],[px+s*1.08,top+.07,pz-1.36+j*.68],.052,iron)
      b.face([[px-s*1.08,top,pz+s*1.36,0,0],[px+s*1.08,top,pz+s*1.36,1,0],[px,top+.79,pz+s*1.36,.5,1]],6,iron)
    }
  }
  return {x,z,rise,w:u,d:v}
}

// A clipped bay or a full return wing flanks the recessed entry. The
// outline is shared with the field map and the wall contacts follow it.
export function annex(b,f,cfg,room,tile,color,trim){
  const {w,d,site,wing=1.81,sign}=cfg
  const left=-w/2+.13,right=-max(1.56,w*.116),t=d/2
  const height=wing>3&&cfg.levels>1?6.98:3.24
  const cut=min((right-left)*.37,wing*.43,1.67)
  const outline=[[left,t],[left,t+wing-cut],[left+cut,t+wing],[right,t+wing],[right,t]]
  room.footprint.outline.splice(3,0,...outline.slice().reverse().map(([u,v])=>room.world(u,v)))
  const roof=outline.map(([u,v])=>[u,height,v,(u-left)/(right-left),(v-t)/wing])
  b.face(roof,2,0x85857d)
  // No contact box fills the clipped corner.
  const mid=(left+right)/2
  room.solid(mid,t+(wing-cut)*.5,right-left,wing-cut,height)
  room.solid(mid+cut/2,t+wing-cut/2,right-left-cut,cut,height)
  for(let j=0;j<4;j++)room.solid(left+cut*(.875-j*.25),t+wing-cut+cut*(j+.5)*.25,cut*.25,cut*.25,height)
  const p=room.world(mid,t+wing*.5)
  const along=Math.round(cfg.q)%2
  if(Number.isInteger(cfg.q))pavedPad(site.space,p.x,p.z,along?wing:right-left,along?right-left:wing,site.y+height)
  for(let j=1;j<outline.length;j++){
    const [ax,az]=outline[j-1],[bx,bz]=outline[j],len=Math.hypot(bx-ax,bz-az)
    const dx=(bx-ax)/len,dz=(bz-az)/len
    const at=(u,y,e=0)=>[ax+u*dx-dz*e,y,az+u*dz+dx*e]
    b.plane(at(0,.09),[bx-ax,0,bz-az],[0,height-.09,0],len,height,tile,color,.6,.95)
    b.pipe(at(0,height),at(len,height),.14,trim,6)
    f.pipe(at(0,.15,.018),at(0,height,.018),.076,iron,6)
    const n=ceil(len/2.72)
    for(let i=0;i<n;i++)for(let l=0;l<(height>5?2:1);l++){
      const a=i*len/n+.085,c=(i+1)*len/n-.085,y=.66+l*3.36
      b.panel(at(a,y,.028),at(c,y,.028),at(c,y+1.76,.028),at(a,y+1.76,.028),l?8+sign%4:20,0xd6d3c6,.64,.98)
      for(const h of [y-.03,y+1.78])f.pipe(at(a,h,.082),at(c,h,.082),.073,trim,5)
      for(const s of [a,c,(a+c)/2])f.pipe(at(s,y,.056),at(s,y+1.76,.056),.04,iron,5)
    }
  }
  if(wing>3){
    // Suspended steel canopy over the inner elbow.
    b.box(right+2.68,2.81,t+wing*.52,5.41,.162,wing,0x75817c,6)
    for(const x of [right+.2,right+5.19])f.pipe([x,3.93,t],[x,2.93,t+wing],.037,iron)
    b.box(right+2.68,2.74,t+wing,5.51,.25,.172,trim)
  }
}
export function porch(b,f,cfg,room,tint){
  const {w,d}=cfg,t=d/2,left=-w/2-1.39,right=w*.32
  const n=ceil((right-left)/2.39)
  b.box((left+right)/2,.03,t+.873,right-left+.21,.124,1.756,wood,m.deck)
  b.box(left+.646,.03,t-d*.29,1.5,.124,d*.58,wood,m.deck)
  b.box(left+.646,2.51,t-d*.29,1.68,.151,d*.58,tint,6)
  b.box((left+right)/2,2.51,t+.86,right-left+.44,.151,1.985,tint,6)
  for(let i=0;i<=n+3;i++){
    const u=i<=n?left+(right-left)*i/n:left,v=i<=n?t+1.56:t-d*.184*(i-n)
    if(abs(u)<1.09)continue
    b.box(u,.14,v,.152,2.44,.146,tint,m.pine)
    f.box(u,.14,v,.219,.361,.221,iron,m.rust)
    f.pipe([u,2.01,v],[u+.447,2.54,v],.062,tint,5)
    room.solid(u,v,.154,.146,2.52,'wood')
    if(i>n){
      const to=i===n+1?t+1.56:v+d*.184
      f.box(u,.97,(to+v)/2,.115,.096,to-v,tint,m.pine)
      room.solid(u,(to+v)/2,.117,to-v,1,'wood')
      for(let j=1;j<=8;j++)f.box(u,.144,v+(to-v)*j/9,.042,.843,.046,tint,m.pine)
    }
  }
  b.box(0,.018,t+1.839,2.11,.084,.37,0x918e83,1)
}
export function escapeStair(f,w,d,y,levels,step){
  const z=-d/2-.646,x=w*.154
  for(let i=1;i<levels;i++){
    const h=y+(i-1)*step
    f.box(x,h,z,4.68,.126,1.28,iron,6)
    for(const t of [.52,1.08])f.pipe([x-2.33,h+t,z-.58],[x+2.33,h+t,z-.58],.031,tar)
    for(let j=-6;j<=6;j++)f.pipe([x+j*.383,h,z-.58],[x+j*.383,h+1.1,z-.58],.021,tar,4)
    for(const s of [-1,1]){
      f.pipe([x+s*2.19,h-.81,z+.56],[x+s*2.19,h,z-.54],.048,iron)
      if(i===1)continue
      const a=z+s*.4
      f.pipe([x-1.71,h-step,a],[x+1.71,h,a],.074,iron)
      f.pipe([x-1.71,h-step+.83,a],[x+1.71,h+.83,a],.032,tar)
    }
    if(i>1)for(let j=0;j<15;j++)f.box(x-1.71+j*.228,h-step+j*step/15,z,.226,.059,.83,iron,m.rust)
  }
}
export function sawRoof(b,f,w,d,h){
  const v=d*.5+.38,rise=2.31,pitch=w/3
  for(let i=0;i<3;i++){
    const a=i*pitch-w/2,t=a+pitch
    b.plane([a,h,v],[pitch,rise,0],[0,0,-2*v],pitch,2*v,6,0x8b918c)
    b.plane([t,h,v],[0,0,-2*v],[0,rise,0],2*v,rise,m.glass,0x708991)
    for(let z=-v;z<=v;z+=1.42)f.box(t,h,z,.116,rise,.106,iron)
    for(const s of [-1,1]){
      b.face([[a,h,v*s,0,0],[t,h,v*s,1,0],[t,h+rise,v*s,1,1]],6,0xb19b79,s<0)
      f.pipe([a,h,v*s],[t,h+rise,v*s],.108,cream)
    }
    b.box(t,h+rise-.07,0,.263,.172,v*2+.19,iron,m.rust)
  }
}
