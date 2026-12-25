// Cedar Bend grew up around the mill. The outer lots remain working
// yards, with the lodge, repair shop and stores inside the street loop.
import {log} from './models/timber.js'
import {finishId as mat} from './urban-batch.js'
import {gantry} from './models/commons.js'
import {bench,sign,solid,wood,iron,cream,pavedPad} from './models/quayside.js'
const {min}=Math
const zinc=0x78796e,edge=0x515651
function logs(b,f,x,z,n,space,y,side){
  b.place(x,z,side);f.place(x,z,side)
  const length=8.13,r=.245
  for(let i=0;i<3;i++)for(let j=0;j<n-i;j++){
    const a=(j-(n-i-1)*.5)*.484,h=.417+.392*i
    const d=length+.17*Math.sin(j*1.64+i),t=d/2
    const offset=.083*Math.cos(13*j+i)
    log(b,[a,h,-t+offset],[a+.024*Math.sin(i+j),h+.021*Math.cos(j),t+offset],r,i*31+j,false,false,10)
  }
  for(const s of [-1,1]){
    b.box(0,.112,s*3.41,n*.51,.162,.191,edge)
    f.box(0,1.434,s*3.41,(n-2)*.493,.045,.109,0xae804e,mat.rust)
    for(const a of [-1,1]){
      f.pipe([a*n*.247,.19,s*3.41],[a*(n-2)*.244,1.452,s*3.41],.053,edge,4)
      f.box(a*n*.254,.136,s*3.41,.147,.792,.166,0xaa8356,mat.pine)
    }
  }
  const a=side*Math.PI*.5,c=Math.cos(a),s=Math.sin(a)
  for(let i=-4;i<=4;i++){
    const u=.93*i
    solid(space,x+s*u,y,z+c*u,2*(Math.abs(c)*n*r+Math.abs(s)*.47),1.45,2*(Math.abs(s)*n*r+Math.abs(c)*.47))
  }
}
function kiln(b,f,x,z,space,y){
  b.place(x,z);f.place(x,z)
  b.box(0,.08,0,6.91,5.62,6.8,0x7c6b5f,0)
  b.box(0,5.67,0,7.21,.39,7.12,zinc)
  b.wall(0,.16,3.438,4.33,3.94,26)
  for(const s of [-1,1]){
    f.box(s*2.226,.14,3.469,.178,4.137,.213,edge,mat.rust)
    f.pipe([s*2.941,.127,3.587],[s*2.941,5.677,3.587],.102,zinc,9)
    f.pipe([s*2.943,4.523,3.589],[s*2.943,4.714,3.589],.136,edge,9)
  }
  f.box(0,4.119,3.518,4.697,.236,.318,zinc,mat.rust)
  f.wall(0,4.488,3.421,2.149,.512,mat.warning)
  b.pipe([0,5.99,0],[0,21.89,0],1.47,0x755044,14,.84)
  for(let i=0;i<9;i++){
    const high=6.47+i*1.89,r=1.53-i*.071
    b.pipe([0,high,0],[0,high+.138,0],r,edge,14)
  }
  b.pipe([0,21.94,0],[0,22.24,0],1.06,0x49352d,14)
  b.pipe([0,22.22,0],[0,22.28,0],.79,0x1b1d1d,14)
  for(const s of [-1,1])f.pipe([s*.283,6.05,1.51],[s*.283,22.68,1.26],.045,zinc)
  for(let i=0;i<40;i++)f.box(0,6.054+i*.409,1.499-i*.006,.641,.051,.057,zinc)
  space.add({x,y,z,halfX:3.46,halfZ:3.41,h:6.06,r:4.88,surface:'concrete'})
  space.add({x,y:y+6,z,h:16.24,r:1.49,surface:'concrete'})
}
export function lumberLot(b,f,site){
  const {ix,iz,x,z,w,d,left,right,top,bottom,building,tree,space,y}=site
  const innerX=ix===1||ix===2,innerZ=iz===1||iz===2
  if(ix===0&&iz===0){
    logs(b,f,110,171,8,space,y,.55)
    logs(b,f,120,160,7,space,y,.48)
    b.place(115,165,.55)
    for(const s of [-1,1])b.flat(s*6.81,.048,0,5.67,10,2,0x989486)
  }else if(ix===3&&iz===1){
    gantry(b,space,197,191,y,17.8,9.02)
    logs(b,f,206,185,8,space,y,.55)
    logs(b,f,192,197,7,space,y,.46)
    hopper(b,f,space,y)
  }else if(ix===0&&iz===1){
    scales(b,f,space,y,building)
  }else if(iz===3){
    const east=ix===2
    building(b,f,east?172:141,east?247:249,12.8,13.7,east?2.148:1.862,'home',east?2:1)
    bench(f,space,east?169:145,238,0,.025,y,true)
    tree(east?178:134,east?257:256,11.46,1)
    tree(east?165:149,256,8.18)
    f.place(east?169:145,238)
    for(const s of [-1,1]){
      f.box(s*3.72,0,0,.178,3.77,.17,wood,mat.pine)
      solid(space,(east?169:145)+s*3.72,y,238,.17,3.78,.17)
    }
    f.pipe([-3.72,3.76,0],[3.72,3.76,0],.041,iron)
    for(let j=0;j<7;j++)f.grid(5,3,mat.cloth,j%2?0x917057:0x536865,(u,v)=>[j-3.4+u*.83,3.75-v*(j%2?.79:1.12),v*.24+.085*Math.sin(u*9+j)])
  }else if(innerX&&innerZ){
    b.box(x,.035,z,w,.078,d,0xc7c5b4,3)
    pavedPad(space,x,z,w,d,y+.113)
    const q=iz===1?0:2
    const style=ix===1&&iz===2?'lodge':ix===2&&iz===1?'dock':ix===2?'brick':'lodge'
    const seed=ix===1?iz===1?15:9:iz===1?12:10
    const mill=style==='dock'
    building(b,f,x,z,w-(mill?3.8:6.79),d-(mill?5.6:7.49),q,style,style==='lodge'?2:1,seed,{sawtooth:mill})
    if(mill){
      b.place(x,z)
      sign(b,0,4.43,(d-5.6)*.5+.56,9.67,1.16,mat.mill)
    }
  }else if(ix===3&&iz===0){
    b.flat(x,.085,z,w,d,2,0xbcbab2)
    pavedPad(space,x,z,w,d,y+.085)
    kiln(b,f,x-2.47,z-2.37,space,y)
    logs(b,f,right-4.33,z,6,space,y,0)
  }else{
    const q=ix===0?1:ix===3?3:iz===0?0:2
    const home=ix===0
    const ww=min(w-8.5,home?12.59:18),dd=min(d-9.4,home?11.88:18.7)
    if(!home){
      b.flat(x,.086,z,w-.16,d-.12,2,0xc6c2b8)
      pavedPad(space,x,z,w-.16,d-.12,y+.086)
    }
    building(b,f,x+(iz===0?1:-1.4),z+(ix===3?1.37:0),ww,dd,q+(ix===3?.09:ix===0?-.143:.062),home?'home':'dock',1)
    if(home){
      const path=q===1?[(right+x)*.5,z,right-x,2.48]:[x,(top+z)*.5,2.48,z-top]
      b.flat(path[0],.081,path[1],path[2],path[3],3,0xc6bdad)
      pavedPad(space,...path,y+.081)
    }
    tree(left+1.95,top+2.06,10.68,2)
    tree(right-2.35,bottom-2.41,8.47,3)
  }
}

function hopper(b,f,space,y){
  const x=190,z=173,c=0xa77842
  b.place(x,z);f.place(x,z)
  for(const s of [-1,1])for(const a of [-1,1]){
    const u=s*1.99,v=a*1.99
    b.box(u,0,v,.271,7.36,.273,iron,mat.rust)
    b.pipe([u,.42,v],[-u,5.64,v],.08,c)
    b.pipe([u,.42,v],[u,5.64,-v],.08,c)
    solid(space,x+u,y,z+v,.29,7.41,.29,'metal')
  }
  b.pipe([0,2.61,0],[0,6.94,0],.63,c,14,3.26,mat.rust)
  b.pipe([0,6.94,0],[0,12.36,0],3.26,0xa2987b,14,3.26,6)
  for(let i=0;i<5;i++)b.pipe([0,6.98+i*1.29,0],[0,7.11+i*1.29,0],3.32,iron,14)
  b.pipe([0,12.34,0],[0,13.47,0],3.47,c,14,.714,mat.rust)
  b.pipe([0,13.31,0],[0,14.01,0],.427,iron,10)
  sign(f,0,7.96,3.36,3.12,.69,mat.warning)
  // A covered chain conveyor bridges the service lane to the mill hall.
  const at=(i,s,h)=>[-15+i*1.25,7+i*.451+h,18-i*1.5+s*1.13]
  for(let i=0;i<12;i++){
    b.panel(at(i,1,.08),at(i+1,1,.08),at(i+1,-1,.08),at(i,-1,.08),6,0x847663)
    for(const s of [-1,1]){
      for(const h of [0,1.21])b.pipe(at(i,s,h),at(i+1,s,h),.089,c,5,.086,mat.rust)
      b.pipe(at(i,s,i%2*1.21),at(i+1,s,(i+1)%2*1.21),.058,iron)
    }
    f.pipe(at(i,-1,.14),at(i,1,.14),.116,iron)
  }
}
function scales(b,f,space,y,building){
  building(b,f,111,192,9.63,13.98,1,'lodge',1,9,{label:mat.scales,wing:1.76})
  b.place(122,192)
  b.box(0,.02,0,5.91,.14,18.93,0x948d82,1)
  pavedPad(space,122,192,4.64,17.24,y+.245)
  for(let i=-7;i<=7;i++)b.box(0,.148,i*1.15,4.56,.097,1.116,0x6b6960,6)
  for(const s of [-1,1]){
    b.box(s*2.62,.148,0,.43,.27,16.94,0xc69a55,mat.rust)
    solid(space,122+s*2.62,y,192,.43,.433,16.94,'stone')
    for(let i=-6;i<=6;i++)f.box(122+s*2.62,.41,192+1.24*i,.44,.024,.43,iron)
    f.place(118,192)
    f.box(0,.12,s*3.6,.178,3.08,.18,cream,mat.pine)
    solid(space,118,y,192+s*3.6,.19,3.18,.19)
    f.place(0,0)
  }
  b.box(-5,2.98,0,3.76,.179,8.41,iron,6)
}
