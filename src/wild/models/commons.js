import {finishId as m} from '../urban-batch.js'
import {bench,stall,sign,pavilion,festoon,iron,cream,wood,red,sea,solid,floorPad,pavedPad,turnedPad,ring,fence} from './quayside.js'
const {sin,cos,PI}=Math
const brass=0xb68546,stone=0xafa99b

// The radial paving is cut sector by sector so the joints meet the steps.
function terrace(k,x,z,y,r,space,base,tint){
  k.place(x,z,0,y)
  const p=(j,d,h=0)=>[d*cos((j+.5)*PI/4),h,d*sin((j+.5)*PI/4)]
  for(let j=0;j<8;j++){
    const a=p(j,r),b=p(j+1,r)
    k.panel(a,b,p(j+1,r,-.185),p(j,r,-.185),1,0x918c86)
    k.panel(a,p(j,r-.37),p(j+1,r-.37),b,1,cream)
    k.grid(4,4,3,tint,(u,v)=>[(a[0]*u+b[0]*(1-u))*v*.961,0,(a[2]*u+b[2]*(1-u))*v*.961],true)
  }
  const w=r*cos(PI/8)
  pavedPad(space,x,z,w*2,w*2,base+y,(a,b)=>(Math.abs(a-x)+Math.abs(b-z))*.7071>w?-Infinity:base+y)
}
function planter(k,site,x,z){
  k.place(x,z)
  k.pipe([0,.04,0],[0,.57,0],1.12,stone,12,1.36,1)
  k.pipe([0,.56,0],[0,.71,0],1.41,cream,12,1.42,1)
  k.pipe([0,.71,0],[0,.719,0],1.28,0x493924,12,1.28,m.bark)
  site.space.add({x,z,y:site.y,r:1.36,h:.72,surface:'stone'})
  for(let i=0;i<49;i++){
    const a=i*2.4,d=.48+.74*(i%8)/7,u=cos(a)*d,v=sin(a)*d
    k.grid(6,3,m.bark,i%2?0x687448:0x8c9255,(t,h)=>[u+.43*cos(2*t*PI)*(1-h*h),.66+h*(.72-d*.31),v+.43*sin(2*t*PI)*(1-h*h),.53+h*.72],true)
  }
}
export function commons(b,f,site,x,z,tree,port){
  const {space,y}=site,r=port?14.84:10.98
  if(port){
    // Across Cannery Road the promenade holds the vista open to the Sound.
    b.box(-223,.012,-166,9.82,.108,56,0xaba69b,3)
    b.box(-228,.016,-166,.437,.316,56,stone,1)
    pavedPad(space,-223,-166,9.82,56,y+.12)
    fence(space,-228,-194,-228,-138,y)
    for(let j=0;j<=20;j++){
      const v=-194+j*2.8
      b.box(-228,.28,v,.177,1.12,.178,iron,m.rust)
      b.pipe([-228,1.39,v],[-228,1.51,v],.135,brass,7,.035)
      if(j<20)for(const h of [.64,1.22])b.pipe([-228,h,v],[-228,h,v+2.8],.046,iron)
      if(j%4===1)bench(f,space,-224,v,3,.12,y)
      if(j%4===3)planter(f,site,-221,v)
    }
    b.box(x,.014,z,33.66,.101,36.7,0xafa99a,3)
  }
  for(let i=0;i<3;i++)terrace(b,x,z,.14*(i+1),r-i*1.17,space,y,i===2?port?0xbeb9b0:0xafa988:0x928c7e)
  if(port){
    const cx=x+4.21
    pavilion(b,space,x-6.35,z,.42,4.89,y)
    // Cast anchor on a stepped plinth. Flukes point back up at the stock.
    b.place(cx,z,0,.42)
    for(let i=0;i<3;i++)b.box(0,i*.174,0,4-i*.49,.174,3.31-i*.49,stone,1)
    b.box(0,.52,0,2.61,1.01,1.86,0x646862,7)
    sign(b,0,.77,1,2.34,.49,m.memorial)
    const bronze=0x497267
    b.pipe([0,1.56,0],[0,5.41,0],.224,bronze,9,.138,m.rust)
    b.pipe([-1.46,4.61,0],[1.46,4.61,0],.157,bronze,9,.156,m.rust)
    ring(b,0,5.68,0,.31,true)
    for(const s of [-1,1]){
      const point=t=>[s*t*1.98,1.64+1.47*t*t,0]
      for(let i=0;i<7;i++)b.pipe(point(i/7),point((i+1)/7),.152,bronze,8,.144,m.rust)
      for(const reverse of [true,false])b.face([[s*1.35,2.93,0,0,0],[s*2.16,2.54,0,1,0],[s*2.24,3.82,0,.7,1]],m.rust,bronze,reverse)
    }
    solid(space,cx,y,z,3.71,2.2,3.04,'stone')
  }else{
    pavilion(b,space,x,z-2,.42,4.44,y,0x735544)
    for(const a of [-1,1])for(let i=-2;i<=2;i++){
      const u=x+i*3.49,v=z+a*(10.12+1.48*cos(i*.76))
      if(!i)continue
      f.place(u,v)
      for(let j=0;j<44;j++){
        const c=sin(j*172.3)*1.62,t=cos(j*3.8)*.66
        const h=.23+.23*sin(j*.84)**2
        for(const reverse of [false,true])f.face([[c-.049,0,t,0,0,.48],[c+.049,0,t,1,0,.48],[c+.13,h,t+.19,.5,1]],m.pine,j%2?0x737443:0x929058,reverse)
      }
    }
    // Raised timber stage, backed by the old town clock.
    b.place(x,z-2)
    b.pipe([0,.41,0],[0,.636,0],4.49,wood,8,4.49,m.deck)
    floorPad(space,x,z-2,7.91,7.91,y+.636)
    b.octagon(0,3.78,4.81,.69,30,iron)
    b.octagon(0,3.78,4.85,.587,30,cream)
    for(let i=0;i<12;i++){
      const a=i*PI/6
      b.pipe([.448*sin(a),3.78+.448*cos(a),4.88],[.54*sin(a),3.78+.54*cos(a),4.88],.019,iron)
    }
    b.pipe([0,3.78,4.89],[-.33,4.01,4.89],.027,iron)
    b.pipe([0,3.78,4.89],[.065,4.244,4.89],.019,iron)
  }
  for(const s of [-1,1]){
    for(const a of [-1,1]){
      const u=x+s*(port?12.7:9.19),v=z+a*(port?12.5:9.11)
      planter(f,site,u,v);tree(u,v,port?9.81:7.36)
      bench(f,space,x+s*(port?4.35:3.92),z+a*(port?9.3:6.26),a>0?2:0,.42,y)
    }
  }
}
export function gantry(k,space,x,z,y,width,h,q=0){
  const beam=0xcb8740,r=width/2
  k.place(x,z,q)
  for(const a of [-1,1]){
    const u=r*a
    k.box(u,0,0,.82,.67,3.12,stone,1)
    solid(space,x+(q?0:u),y,z-(q?u:0),q?3.12:.83,h,q?.83:3.12,'metal')
    for(const s of [-1,1]){
      k.pipe([u,.48,s*1.34],[u,h,s*.43],.161,beam,7,.139,m.rust)
      k.pipe([u,h*.68,s*.66],[u*.66,h,s*.48],.118,beam,6,.119,m.rust)
      k.box(0,h+(s>0?1.23:0),a*.51,width+1.81,.184,.17,beam,m.rust)
      for(let i=0;i<9;i++)k.pipe([u,.6+(h-.6)*i/9,s*(1.34-i*.1)],[u,.6+(h-.6)*(i+1)/9,-s*(1.23-i*.1)],.047,iron)
    }
    for(let j=0;j<16;j++){
      const p=i=>[width*(i/16-.5),h+.08+i%2*1.24,.51*a]
      k.pipe(p(j),p(j+1),.083,beam,5,.073,m.rust)
    }
  }
  k.box(1.16,h-.62,0,2.13,.71,1.58,beam,6)
  k.wall(1.16,h-.48,.804,1.51,.392,m.warning)
  for(const s of [-1,1])k.pipe([1.16+s*.43,h,0],[1.16+s*.11,h-2.83,0],.031,iron)
  k.pipe([1.16,h-2.68,0],[1.16,h-3.04,0],.193,beam,8,.123,m.rust)
  const hook=i=>[1.16-.241*sin(i*.52),h-3.25+.241*cos(i*.52),0]
  for(let i=0;i<9;i++)k.pipe(hook(i),hook(i+1),.058,iron,6)
}
export function wharf(b,f,site,building,container){
  const {space,y}=site
  b.box(-195,.01,-210,33.91,.119,33.9,0x948f87,2)
  building(b,f,-202.5,-210,14.8,27,1,'dock',1)
  gantry(b,space,-187,-210,y,11.6,8.82)
  for(const s of [-1,1]){
    container(b,f,-181.67,-210+s*9.06,s>0?2:0,space,y)
    f.place(-195.21,-210+s*9.11,1)
    f.box(0,.14,1.11,6.21,.94,2.87,0x888981,1)
    f.box(0,1.08,1.11,6.44,.09,3.03,iron,6)
    solid(space,-194.1,y,-210+s*9.11,2.91,1.16,6.4,'stone')
    for(let j=-3;j<=3;j++)f.box(j*.81,.43,2.57,.34,.54,.057,brass,m.rust)
    f.box(0,4.48,1.95,6.62,.18,4.02,iron,6)
    for(const a of [-1,1])f.pipe([a*2.68,5.3,0],[a*2.68,4.54,3.91],.067,iron)
  }
}
export function terraces(b,f,site,building){
  const {space,y}=site
  b.box(-195,.018,-124.8,33.92,.115,34.85,0xbeb5a6,3)
  for(let i=0;i<2;i++){
    const x=-191+i*3,z=-133+i*16.8
    building(b,f,x,z,14,12.15,3,'brick',i+2,2+i,{wing:3.6,label:i?m.tackle:m.chowder})
    for(let j=0;j<2;j++){
      const u=x-12-j*.73,h=.217-j*.048
      b.box(u,.09,z,7.86+j*1.46,h-.09,12.77+j*.88,wood,m.deck)
      floorPad(space,u,z,7.86+j*1.46,12.77+j*.88,y+h)
    }
    bench(f,space,x-14,z-4.31,3,.217,y)
    planter(f,site,-209,z+3.01)
    for(const s of [-1,1]){
      const v=z+6.78*s
      f.place(x-14,v)
      f.box(0,.13,0,.17,3.91,.175,wood,m.pine)
      solid(space,x-14,y,v,.18,4.07,.18)
    }
    f.place(0,0);festoon(f,[x-14,3.91,z-6.78],[x-14,3.91,z+6.78])
  }
}
export function creekLot(b,f,site,key,building,tree){
  const {space,y}=site
  if(key===11)commons(b,f,site,139.5,-101.5,tree,false)
  else if(key===1){
    for(const [x,z,q,c] of [[104,-96,.84,sea],[110,-103,.29,red],[117,-105,-.16,brass]]){
      stall(b,space,x,z,q,.04,x===104?m.chowder:x===110?m.market:m.general,c,y)
      f.place(x,z,q)
      for(const s of [-1,1]){
        f.box(1+s*.28,1.09,1,.033,.26,.53,wood,m.pine)
        for(let i=0;i<3;i++)f.box(1,1.09+.095*i,1+s*.269,.61,.067,.033,wood,m.pine)
      }
      for(let j=0;j<4;j++)for(let i=0;i<4;i++){
        const u=.807+j*.127,v=.81+i*.127,h=1.29+.093*sin(i*1.01)*sin(j*1.14)
        f.pipe([u,h,v],[u,h+.141,v],.071,x===117?0xc6963f:red,6,.05)
      }
    }
    bench(f,space,114,-94,0,.03,y,true)
    tree(119,-92,8.63)
    tree(116,-111,10.24,2)
  }else if(key===20){
    building(b,f,173,-133,20.11,11.93,.045,'lodge',2,10,{label:m.clinic})
    b.flat(174,.083,-123,22.3,6.1,3,0xbab5a4)
    pavedPad(space,174,-123,22.3,6.1,y+.083)
    planter(f,site,164,-123)
    planter(f,site,182,-124)
    bench(f,space,178,-122,2,.086,y)
    f.place(166,-122)
    for(const s of [-1,1])f.box(s*1.16,.07,0,.138,2.16,.141,wood,m.pine)
    sign(f,0,1.24,0,2.73,.83,m.ranger)
    solid(space,166,y,-122,2.46,2.26,.23)
  }else if(key===21||key===12||key===22){
    const diner=key===21,motel=key===12
    const x=motel?139.3:174,z=diner?-105:-65,q=diner?-.124:motel?2.085:1.913
    const label=diner?m.diner:motel?m.motel:m.general
    b.place(x,z,q)
    b.box(0,.017,2,motel?20.4:24.12,.11,19.81,0xa7a69b,3)
    turnedPad(space,x,z,q,motel?20.4:24.12,19.81,y+.127,0,2)
    building(b,f,x,z,motel?16.61:19.6,12,q,diner?'brick':'lodge',diner?1:2,diner?9:motel?13:14,{label,wing:diner?3.7:2.74})
    const a=x+(motel?-7.76:9.92),v=diner?-94:-77
    f.place(a,v,diner?0:2)
    f.pipe([0,.03,0],[0,5.58,0],.118,iron,8,.093,m.rust)
    sign(f,0,4.11,.153,4.82,1.16,label)
    for(let i=-6;i<=6;i++)f.pipe([i*.36,4.063,.21],[i*.36,4.063,.289],.061,cream)
    space.add({x:a,z:v,y,r:.14,h:5.61,surface:'metal'})
    bench(f,space,x+(motel?-5.1:5.3),diner?-92:-78,0,.129,y,diner)
    tree(x+(motel?9:12),diner?-111:-61,9.57)
    if(diner){
      planter(f,site,162,-92)
      planter(f,site,186,-100)
    }
  }else if(key===23){
    for(const [x,z,h] of [[162,-42,11],[166,-48,9],[174,-50,12]])tree(x,z,h,2)
    bench(f,space,161,-49,1,.02,y,true)
  }else return false
  return true
}
