import {finishId as mat} from '../urban-batch.js'
import {rng} from '../land.js'
const {PI,cos,sin,hypot}=Math
const tau=2*PI

// Cut in local polar coordinates so annual rings line up with the bark,
// including on half-rounds. The two sawn ends are independently chipped.
export function log(k,start,end,r,seed,split=false,charred=false,n=10){
  const random=rng(seed*7387+815)
  let [a,b,c]=end.map((v,i)=>v-start[i])
  const len=hypot(a,b,c)
  a/=len;b/=len;c/=len
  const h=hypot(a,c),u=h?[c/h,0,-a/h]:[1,0,0]
  const v=[b*u[2],c*u[0]-a*u[2],-b*u[0]],angle=random()*tau
  const count=split?Math.floor(n/2)+1:n,edge=[],cut=[],rind=[]
  const twist=seed*2.49
  const shade=charred?0x483d36:[0x97745c,0x725843,0xa1836b,0x735d51][seed%4]
  const sap=charred?0x473c31:[0xe7b976,0xe3c294,0xeed19f][seed%3]
  for(let i=0;i<count;i++){
    const t=angle+i*tau/n,x=cos(t),y=sin(t),rr=r*(.927+random()*.131)
    const l=.81+.32*random()
    function point(p,w){
      const s=random()*.061*r
      return [p[0]+rr*w*(u[0]*x+v[0]*y)+a*s,p[1]+rr*w*(u[1]*x+v[1]*y)+b*s,
        p[2]+rr*w*(u[2]*x+v[2]*y)+c*s,.5+.485*cos(t+twist),.5+.485*sin(t+twist),l]
    }
    edge.push(point(start,1));cut.push(point(end,.954))
    rind.push(point(end,.852+.049*random()))
  }
  const off=random()*.265
  for(let i=0;i<count;i++){
    const j=(i+1)%count,flat=split&&j===0
    const p=edge[i],q=edge[j],s=cut[i],t=cut[j]
    const y=off+.69*i/count,z=off+.69*(i+1)/count
    k.face([[...p.slice(0,3),.01,y,.69],[...q.slice(0,3),.01,z,.81],
      [...t.slice(0,3),.99,z,1],[...s.slice(0,3),.99,y,.94]],flat?mat.pine:mat.bark,flat?sap:shade)
    k.face([s,t,rind[j],rind[i]],mat.rings,shade)
  }
  k.face(edge,mat.rings,sap,true);k.face(rind,mat.rings,sap)
}
export function firewood(k,x,z,seed){
  const random=rng(seed*177+613)
  for(const a of [-1,1]){
    k.box(x+a*.39,.017,z,.136,.104,1.707,0x8c6643,mat.pine)
    for(const s of [-1,1]){
      k.box(x+a*.39,.09,z+s*.793,.069,.987,.074,0x926844,mat.pine)
      k.box(x+a*.39,.915,z+s*.793,.077,.086,.086,0x514c42,mat.rust)
    }
  }
  for(let j=0;j<4;j++)for(let i=0;i<5;i++){
    const t=z+(i-2)*.289+(j%2-.5)*.122,h=.258+.239*j
    const r=.136+.017*random(),b=x+.485+.187*random()
    log(k,[x-.625+.1*random(),h,t],[b,h+.049*(random()-.5),t+.047*(random()-.5)],r,seed*40+j*5+i,(i+j)%3===0,false,14)
  }
  // Loose, hemmed cover. Folds follow the log ends and the two rail tops.
  const tarp=(u,v)=>{
    const a=2*u-1,b=2*v-1,wave=sin(b*18+a*4)
    return [x+a*.566+.019*wave,1.196+.013*wave+.014*cos(14*a+b)-.118*b**12-.034*a**6,
      z-b*.877,.89+.096*wave]
  }
  for(const flip of [false,true])k.grid(10,16,mat.cloth,seed%2?0x51675c:0x70674d,tarp,flip)
  for(const s of [-1,1])k.grid(10,3,mat.cloth,0x666147,(u,v)=>{
    const [a,b,c]=tarp(u,s>0?0:1)
    return [a,b-(1-v)*(.221+.057*cos(18*u)),c+s*(1-v)*(.039+.024*sin(25*u)),.63+.32*v]
  },s<0)
}
export function block(k,x,y,z){
  log(k,[x,y-.043,z],[x,y+.408,z],.251,154,false,false,14)
  // The hatchet is fixed into the round, part of the chopping station.
  const p=x+.017
  k.pipe([p,y+.485,z],[x+.052,y+.841,z+.412],.029,0xbb8b51,8,.022)
  k.pipe([x+.049,y+.819,z+.389],[x+.055,y+.86,z+.438],.031,0x805132,8,.001)
  const profile=[[-.074,.389],[-.02,.461],[-.012,.53],[.082,.578],[.123,.531],[.07,.479],[.071,.393]]
  const rim=s=>profile.map(([a,b])=>[x+a*.11+s*(b<.402?.005:.034),y+b,z+a,a*4+.39,(b-.385)*5])
  const a=rim(-1),b=rim(1)
  k.face(a,mat.rust,0x9d9991,true);k.face(b,mat.rust,0x9d9991)
  for(let i=0;i<a.length;i++){
    const j=(i+1)%a.length
    k.face([a[i],a[j],b[j],b[i]],30,0x68655c)
  }
  for(let i=0;i<12;i++){
    const u=x+sin(i*7)*.37,v=z+cos(i*3)*.38
    k.face([[u,y+.01,v],[u+.036,y+.021,v+.064],[u+.084,y+.013,v-.021]],mat.pine,0xd4b681)
  }
}
export function firepit(k,x,y,z){
  const random=rng(33371)
  for(let i=0;i<13;i++){
    const t=tau*i/13,r=.514+.051*random(),h=.135+.096*random()
    const p=x+r*cos(t),q=z+r*sin(t)
    k.grid(9,5,7,[0xb2a991,0xaaa69a,0x817971][i%3],(u,v,a,j)=>{
      const d=[.123,.149,.146,.131,.084,.003][j]*(1+.137*sin(7*a+13*j+t))
      return [p+sin(tau*u)*d,y+h*[0,.34,.56,.83,.94,1][j]-.037+.021*sin(t+u*tau),q+cos(tau*u)*d,.59+v*.59,u*.164,v*.084]
    })
  }
  const ash=Array.from({length:14},(_,i)=>[x+.512*sin(tau*i/14),y+.014,z+.512*cos(tau*i/14)])
  k.face(ash,mat.rust,0x302a27)
  for(let j=0;j<5;j++){
    const t=j*1.73,a=.37*sin(t),b=.37*cos(t)
    log(k,[x-a,y+.093,z-b],[x+a*.63,y+.135+j*.047,z+b*.63],.076,j,j%2,true,8)
  }
  for(let i=0;i<28;i++){
    const u=x+random()*.57-.29,v=z+random()*.57-.29,h=y+.027+random()*.074
    k.face([[u,h,v],[u+.024,h+.012,v+.043],[u+.061,h-.007,v]],30,i%4?0xa34724:0xff9d45)
  }
}

// Shaped exterior courses. Keep the same structural walls and apertures
// behind them. Alternating corner tails expose the ends of the side logs.
export function courses(k,half,front){
  const tint=[0x966b4d,0x8a6247,0x91674c,0x7d573d]
  const pitch=.235
  for(let side=0;side<4;side++){
    k.place(0,0,side)
    const end=side%2?front:half,z=(side%2?half:front)+.111
    for(let j=0;j<12;j++){
      const y=.085+j*pitch,shade=tint[(j*7+side)%4]
      const span=end+(j%2===side%2?.163:-.096)
      const sill=j>=4&&j<=9,door=side===0&&j<10
      const inside=door?.638:0
      const outer=half*.56+.84,inner=half*.56-.84
      function length(a,b){
        const base=(j*.257)%.74
        k.grid(1,4,mat.pine,shade,(u,v,i,r)=>[a+(b-a)*u,y+v*pitch,z+[0,.041,.057,.043,0][r],
          [.46,.79,1,1.06,.65][r],u,base+.251*v])
      }
      if(side%2||!sill&&!door)length(-span,span)
      else for(const s of [-1,1]){
        if(sill){
          length(s>0?outer:-span,s>0?span:-outer)
          length(s>0?inside:-inner,s>0?inner:-inside)
        }else length(s>0?inside:-span,s>0?span:-inside)
      }
      if(j%2!==side%2)for(const s of [-1,1]){
        const u=s*end
        log(k,[u,y+.116,z-.271],[u,y+.116,z+.176],.127,21+j*4+side,false,false,10)
      }
    }
  }
  k.place(0,0)
}
