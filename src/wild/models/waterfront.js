import {rng} from '../land.js'
import {masonry,finishId as m} from '../urban-batch.js'
import {log} from './timber.js'
import {iron,tar,wood,cream,sea,red,solid,floorPad,pavedPad,sign,ring,light,bench,stall,pavilion,festoon} from './quayside.js'
import {ferris} from './ferris.js'
import {moorings} from './harbor-boats.js'

const {sin,cos,PI,ceil,hypot,abs,min,max}=Math
const walk=4.64,pontoon=.72,silver=0xa7aaa1,pine=0x82705d
const tau=2*PI
const tideWood=[0xb1a799,0xb2a394,0xb5a18f,0xb4ad9d]
function planking(k,w,d,dy=0){
  const nx=ceil(w/3.98),nz=ceil(d/1.81)
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const point=(a,b)=>[w*(a/nx-.5),dy*(b/nz-.5),d*(b/nz-.5)]
    const a=point(i,j+1),b=point(i+1,j+1),c=point(i+1,j),e=point(i,j)
    const tint=tideWood[Math.floor(2+1.99*sin(i*25+j*7.34))]
    if(sin(i+j*1.44)>0)k.panel(a,b,c,e,m.deck,tint)
    else k.panel(c,e,a,b,m.deck,tint)
  }
}
function piling(k,x,z,top,random){
  k.place(x,z)
  k.pipe([0,-9,0],[.029,top,0],.258,0x6a5e50,9,.206,m.bark)
  k.pipe([0,-1,0],[.011,.93,0],.263,0x586053,9,.254,m.bark)
  k.pipe([.029,top-.22,0],[.029,top-.096,0],.222,iron,9,.224,m.rust)
  k.pipe([.029,top,0],[.029,top+.032,0],.207,pine,9,.202,m.rings)
  k.nearby(()=>{
    for(let i=0;i<24;i++){
      const a=random()*tau,h=random()**2*.93+.068,r=.036+.049*random()
      const p=d=>[d*cos(a),h+d*.17,d*sin(a)]
      k.pipe(p(.223),p(.29+r*.6),r,i%2?0x928b75:0x626558,5,r*.52,m.bark)
    }
  })
}
function lamp(k,x,z,h){
  k.place(x,z,0,h)
  k.pipe([0,0,0],[0,.64,0],.157,iron,8,.12,m.rust)
  k.pipe([0,.63,0],[0,4.36,0],.094,iron,8,.062,m.rust)
  for(const y of [.09,.59,3.69,4.14])k.pipe([0,y,0],[0,y+.085,0],.134,wood,8,.141,m.rust)
  k.pipe([0,4.19,0],[0,4.35,0],.091,iron,8,.24)
  k.pipe([0,4.34,0],[0,4.81,0],.173,light,8,.235)
  for(let i=0;i<6;i++){
    const a=PI*i/3
    k.pipe([.185*cos(a),4.34,.185*sin(a)],[.25*cos(a),4.83,.25*sin(a)],.021,iron,4)
  }
  k.pipe([0,4.8,0],[0,5.06,0],.353,iron,8,.069,m.rust)
  k.pipe([0,5.06,0],[0,5.19,0],.057,wood,6,.024)
}
function binoculars(k,space,x,y,z,q){
  k.place(x,z,q,y)
  space.add({x,y,z,h:1.68,r:.198,surface:'metal'})
  for(const [h,t,r,s] of [[0,.12,.33,.27],[.12,.28,.21,.128],[.28,1.22,.112,.079],[1.22,1.34,.134,.146]])
    k.pipe([0,h,0],[0,t,0],r,iron,12,s,m.rust)
  k.box(0,.79,-.087,.183,.303,.16,silver,m.rust)
  k.box(0,.98,-.172,.083,.018,.015,tar)
  for(const s of [-1,1]){
    k.pipe([s*.084,1.23,0],[s*.234,1.48,0],.044,iron)
    k.pipe([s*.235,1.49,0],[s*.275,1.49,0],.074,silver,9)
    k.pipe([s*.096,1.49,-.192],[s*.106,1.51,.19],.093,silver,10,.129,m.rust)
    k.pipe([s*.11,1.51,.19],[s*.11,1.51,.27],.113,iron,10)
    k.pipe([s*.11,1.51,.271],[s*.11,1.51,.276],.087,0x27383d,10)
    k.pipe([s*.052,1.48,-.17],[s*.052,1.48,-.27],.046,tar,8)
    k.pipe([s*.16,1.41,-.012],[s*.26,1.26,-.13],.022,iron,6)
  }
}
function strand(k,land,space,random){
  for(let j=0;j<117;j++){
    const x=-231.6-random()*2.35,z=94+random()*97
    if([128,142,178].some(a=>abs(z-a)<4.1))continue
    const y=land.height(x,z),size=.36+random()*.72
    k.place(x,z,random()*4,y)
    // Fractured slate with tilted, differently weathered strata.
    const skew=random()-.5,edge=Array.from({length:8},(_,i)=>{
      const a=i*PI/4,r=size*(.74+random()*.41)
      return [cos(a)*r,sin(a)*r]
    })
    const p=(i,h)=>{
      const [a,b]=edge[i%8],s=h===0?.87:h===1?1:h===2?.73:0
      return [a*s+skew*h*.23,size*[-.5,.22,.61,.713][h]+a*skew*.23,b*s*.77]
    }
    for(let i=0;i<8;i++)for(let h=0;h<3;h++)k.panel(p(i+1,h),p(i,h),p(i,h+1),p(i+1,h+1),1,[0x777b74,0x5d6461,0x939286][j%3],.4+h*.19,.63+h*.17)
    if(size>.73)space.add({x,y,z,r:size*.64,h:size*.55,surface:'stone'})
    k.nearby(()=>{
      for(let i=0;i<29;i++){
        const u=random()*.8-.4,v=random()*.76+.65,h=.28+random()*.66
        const a=[u-.031,-.1,v],b=[u+.031,-.1,v],c=[u+random()*.41-.16,h,v+.33*random()]
        const color=i%2?0x929057:0xb6a567
        for(const reverse of [true,false])k.face([[...a,0,0,.45],[...b,1,0,.45],[...c,.5,1,1.2]],m.pine,color,reverse)
      }
    })
  }
  for(let i=0;i<34;i++){
    const z=99+random()*92,x=-238-random()*12
    if(abs(z-142)<6||abs(z-128)<3||abs(z-178)<3)continue
    const y=land.height(x,z)
    k.place(x,z,random()*4,y)
    const len=.41+random()*1.82
    log(k,[0,.06,-len],[.13,.11,len],.077+random()*.13,i)
    log(k,[0,.12,.05],[.7,.3,.56],.062,i+41,false,false,6)
  }
  for(const [x,z,q] of [[-244,104,3.26],[-240,112,2.88],[-246,119,3.06],[-242,170,3.2],[-245,186,2.73]]){
    const h=land.height(x,z)
    k.place(x,z,q,h)
    space.add({x,y:h,z,r:.074,h:2.34,surface:'wood'})
    k.pipe([0,-.36,0],[0,2.49,0],.046,wood,7,.034,m.pine)
    for(let j=0;j<10;j++){
      const canopy=(u,v)=>{
        const a=(u+j)*tau/10,r=v*1.71
        return [r*cos(a),2.46-.58*v**1.6-.084*sin(u*PI)*v,r*sin(a)]
      }
      for(const rev of [true,false])k.grid(4,4,m.cloth,j%2?cream:z%2?red:sea,canopy,rev)
      k.pipe([0,2.38,0],canopy(0,1),.014,railTint,4)
    }
    for(const a of [-1,1]){
      const t=a*1.09
      space.add({x:x+t*cos(q*PI/2),z:z-t*sin(q*PI/2),y:h,r:.39,h:.8,surface:'wood'})
      for(const s of [-1,1]){
        const d=t+s*.317
        k.pipe([d,-.11,-.52],[d,.48,.47],.034,wood,5)
        k.pipe([d,-.09,.46],[d,1.16,-.69],.033,wood,5)
      }
      for(let j=0;j<6;j++)for(const rev of [false,true])k.grid(1,9,m.cloth,j%2?cream:sea,(u,v)=>[t+(j+u-3)*.104,.49-.19*sin(v*PI)+.66*v**4,.47-1.16*v],rev)
    }
  }
  const x=-240,z=157,y=land.height(x,z)
  k.place(x,z,3,y)
  for(const s of [-1,1])for(const a of [-1,1]){
    k.pipe([s*1.64,-.56,a*1.33],[s*1.14,2.92,a*.94],.123,cream,7,.094,m.pine)
    k.pipe([s*1.51,.33,a*1.23],[-s*1.19,2.72,a],.049,wood,5)
    space.add({x:x-a*1.22,z:z+s*1.43,y,r:.179,h:3,surface:'wood'})
  }
  k.box(0,2.71,0,3.47,.22,2.94,wood,m.pine)
  k.box(0,2.93,-.37,2.69,1.02,1.79,cream,5)
  for(const s of [-1,1]){
    k.box(s*1.31,3.89,-.37,.079,1.16,1.81,sea,m.glass)
    for(const a of [-1,1])k.box(s*1.31,3.89,-.37+a*.88,.11,1.19,.107,red,m.pine)
    k.box(0,3.96,-.37+s*.88,2.58,1.04,.071,0x577477,m.glass)
  }
  k.box(0,5.02,-.36,3.43,.181,2.46,red,6)
  sign(k,0,3.26,.59,2.21,.464,m.guard)
  ring(k,-1.27,3.37,.91,.314)
  for(const a of [-1,1])k.pipe([a*.43,-.11,-2.76],[a*.43,3,-1.39],.055,cream)
  for(let i=0;i<10;i++)k.box(0,.15+i*.29,-2.65+.128*i,.96,.062,.188,wood,m.pine)
  solid(space,x+.37,y+2.71,z,1.86,2.45,2.71)
  floorPad(space,x,z,2.94,3.47,y+2.93)
}
const railTint=0xb6ada3
export function waterfront(scene,land,space,mat,loot){
  const random=rng(31883),batches=[],map=[],levels=[],links=[]
  let k=masonry()
  function flush(name,range=310,animate,hideMirror=false){
    const mesh=k.finish(scene,mat,name)
    mesh.userData.shotSurface='wood'
    if(hideMirror)(scene.userData.mirrorHide??=[]).push(mesh)
    const sphere=mesh.geometry.boundingSphere
    batches.push({mesh,range,sphere,cx:sphere.center.x,cy:sphere.center.y,cz:sphere.center.z,
      r:sphere.radius,farLim:(range+sphere.radius)**2,detailLim:(57+sphere.radius)**2,
      far:false,animate})
    k=masonry()
  }
  function deck(x,z,w,d,y,rotate=false,zone='walk'){
    floorPad(space,x,z,w,d,y)
    levels.push({x,z,u:w/2,v:d/2,top:()=>y,zone})
    map.push({x,z,w,d})
    k.place(x,z,rotate?1:0,y)
    const u=rotate?d:w,v=rotate?w:d
    k.box(0,-.329,0,u,.298,v,0x615144,5)
    // The district batch omits the buried face of foundations. These
    // timbers are above the water and visible from swimming height.
    k.plane([-u/2,-.329,-v/2],[u,0,0],[0,0,v],u,v,5,0x655847)
    if(y>1){
      const count=ceil(u/1.53)
      for(let i=0;i<count;i++){
        const a=((i+.5)/count-.5)*u
        k.box(a,-.551,0,.202,.23,v,0x695340,m.pine)
        k.plane([a-.101,-.551,-v/2],[.202,0,0],[0,0,v],.202,v,5,0x584639)
      }
    }
    planking(k,u,v)
    for(const a of [-1,1])k.box(a*(u/2-.095),-.42,0,.206,.415,v+.05,wood,m.pine)
  }
  function rail(x,z,u,v,y,endY=y){
    const dist=hypot(u-x,v-z),n=ceil(dist/2.68)
    const p=(t,h)=>[x+t*(u-x),y+t*(endY-y)+h,z+t*(v-z)]
    k.place(0,0)
    for(let i=0;i<=n;i++){
      const [a,b,c]=p(i/n,0)
      k.box(a,b-.26,c,.15,1.48,.15,wood,m.pine)
      k.box(a,b+1.18,c,.183,.071,.183,iron,m.rust)
      if(i===n)break
      for(const h of [.3,.69,1.09])k.pipe(p(i/n,h),p((i+1)/n,h),h>1?.074:.034,h>1?wood:iron,5,undefined,h>1?m.pine:m.rust)
      const [dx,dy,dz]=p((i+.5)/n,0)
      solid(space,dx,dy-.33,dz,abs(x-u)/n+.13,1.56,abs(z-v)/n+.13)
    }
  }
  // Local +Z follows the slope. Use the very same interpolation for feet
  // and visible planks, including the treads of the two beach staircases.
  function ramp(x,z,q,w,d,y,to,steps,from,into){
    const dx=[0,1,0,-1][q],dz=[1,0,-1,0][q],dy=to-y
    const rise=t=>y+dy*(steps?Math.floor(min(.999999,max(0,t))*steps)/(steps-1):t)
    const cx=x+dx*d/2,cz=z+dz*d/2
    const ww=dx?d:w,dd=dx?w:d
    const top=(a,b)=>rise(((a-x)*dx+(b-z)*dz)/d)
    floorPad(space,cx,cz,ww,dd,y,top)
    // The two landings, one pace beyond either end of the slope.
    const link={a:{x:x-dx*.7,z:z-dz*.7,y,zone:from},b:{x:x+dx*(d+.7),z:z+dz*(d+.7),y:to,zone:into}}
    links.push(link)
    levels.unshift({x:cx,z:cz,u:ww/2,v:dd/2,top,zone:link})
    map.push({x:cx,z:cz,w:ww,d:dd})
    k.place(cx,cz,q,y+dy/2)
    k.plane([-w/2,-dy/2-.167,-d/2],[w,0,0],[0,dy,d],w,d,5,0x746252)
    if(!steps)planking(k,w,d,dy)
    else for(let i=0;i<steps;i++)k.box(0,rise(i/steps+.0001)-y-dy/2-.18,d*((i+.5)/steps-.5),w,.18,d/steps,wood,m.pine)
    for(const a of [-1,1]){
      k.place(cx,cz,q,y+dy/2)
      const r=a*(w/2-.092)
      k.pipe([r,-dy/2-.14,-d/2],[r,dy/2-.14,d/2],.164,iron,5,.164,m.rust)
      rail(x+r*dz,z-r*dx,x+r*dz+dx*d,z-r*dx+dz*d,y,to)
    }
  }
  // Parking apron. Leave a clear turning circle and central
  // pedestrian throat, with raised wheel stops only at parked noses.
  k.place(-213,142,0,4.5)
  k.box(0,-.11,0,18,.193,24,0x908e88,2)
  pavedPad(space,-213,142,18,24,4.583)
  map.push({x:-213,z:142,w:18,d:24})
  // Concrete sidewalks and faded circulating arrows.
  for(const s of [-1,1]){
    pavedPad(space,-213.72,142+s*11.59,16.47,.82,4.714)
    k.box(-.72,.073,s*11.59,16.47,.141,.82,0xb1aa9f,3)
    k.box(-.72,.081,s*11.11,16.47,.181,.155,0xe0d5b9,1)
    for(let j=0;j<8;j++)k.flat(-7.21+j*2,.219,s*11.59,.026,.808,30,tar)
    for(let j=0;j<11;j++){
      const arc=t=>[5.28*cos(t),.09,4.81*sin(t)]
      const a=arc(j*.171+(s>0?1:4.14)),b=arc(j*.171+(s>0?1.16:4.3))
      const offset=p=>[p[0]*1.043,p[1],p[2]*1.043]
      k.panel(a,b,offset(b),offset(a),1,0xcfc5a4)
    }
    k.face([[s*5.99,.092,s*1.57,0,0],[s*4.82,.092,s*1.36,1,0],[s*5.44,.092,-s*.39,1,1]],1,cream,true)
  }
  for(const z of [111,166]){
    k.place(-220,z,0,4.5)
    k.box(0,-.11,0,4,.117,z===111?36:24,0xada699,3)
    k.box(2.04,-.02,0,.13,.135,z===111?36:24,wood,m.pine)
  }
  for(const a of [-1,1])for(let j=0;j<5;j++){
    const x=-220+j*3
    k.place(x,142+a*10.53,0,4.583)
    k.flat(1.47,.006,-a*1.16,.094,5.09,30,cream)
    k.box(0,0,0,2.06,.132,.28,0xc6c2b5,1)
    k.box(0,.129,0,1.91,.071,.212,0xdad0b8,1)
    for(const s of [-1,1]){
      k.box(s*.74,.055,0,.212,.078,.293,0xd3aa50,m.rust)
      k.pipe([s*.52,.193,0],[s*.52,.212,0],.031,iron,6)
    }
    solid(space,x,4.57,142+a*10.53,2.06,.214,.28,'stone')
  }
  for(let i=-5;i<=5;i++){
    if(i===0)continue
    const z=142+i*(abs(i)===1?1.04:2.13)
    k.place(-221.27,z,0,4.5)
    k.pipe([0,0,0],[0,1.01,0],.157,wood,8,.144,m.bark)
    for(const h of [.21,.79,.9])k.pipe([0,h,0],[0,h+.078,0],.16,h===.79?cream:iron,8,.16,m.rust)
    space.add({x:-221.27,z,y:4.5,h:1.02,r:.161,surface:'wood'})
  }
  const turn=ferris(scene,space,mat,k,-214,4.5,112)
  for(const [z,id,c] of [[98,m.arcade,sea],[112,m.tickets,red],[121,m.ring,0xc28a38],[158,m.chowder,red],[164,m.tackle,sea],[170,m.arcade,0xb77a36]]){
    stall(k,space,-220,z,3,4.51,id,c)
    // On the outer lip, in front of the shutters and ticket grille.
    loot.push({x:-221.2,y:5.555,z:z+.24,angle:PI/2})
  }
  k.place(-215,183,0,4.5)
  k.pipe([0,-.06,0],[0,.13,0],6.34,wood,8,6.33,m.deck)
  floorPad(space,-215,183,10.96,10.96,4.63)
  pavilion(k,space,-215,183,4.63,4.81,0,red)
  for(const x of [-213,-208])for(const z of [159,166,172]){
    bench(k,space,x,z,1,4.51,0,true)
    loot.push({x,y:5.33,z,angle:PI/2})
  }
  flush('Midway • rides, tickets, concessions and pavilion',340,turn)
  strand(k,land,space,random)
  flush('Strand • revetment, dune sedge and rescue station',188,undefined,true)
  deck(-226.5,142,9,96,walk)
  for(let z=94;z<190;z+=4){
    k.place(-222.1,z+2,0,walk)
    k.box(0,-2.59,0,.62,2.48,3.99,0x928e84,1)
    k.box(-.05,-.27,0,.73,.24,3.98,0xbdb5ab,1)
    k.box(-4.36,-.67,0,8.86,.29,.311,pine,m.pine)
    piling(k,-230.69,z,walk-.1,random)
  }
  for(const [a,b] of [[94,126.3],[129.7,138.4],[145.6,176.3],[179.7,190]])rail(-230.87,a,-230.87,b,walk)
  for(const z of [94,190])rail(-231,z,-223,z,walk)
  for(const z of [128,178])ramp(-231,z,3,3.4,9,walk,land.height(-240,z)+.04,18,'walk','beach')
  for(const z of [102,116,134,150,161,171,185])bench(k,space,-229.63,z,1,walk)
  for(const x of [-230.51,-222.47]){
    let last
    for(const z of [94,106,118,124,136,148,160,172,182,190]){
      lamp(k,x,z,walk)
      space.add({x,z,y:walk,h:5,r:.14,surface:'metal'})
      if(last){k.place(0,0);festoon(k,[x,walk+4.13,last],[x,walk+4.13,z],.65)}
      last=z
    }
  }
  // Entrance arch, inland and seaward lettering.
  k.place(-226.5,142,3,walk)
  for(const a of [-1,1]){
    k.box(a*3.32,0,0,.27,4.8,.29,wood,m.pine)
    space.add({x:-226.5,y:walk,z:142+a*3.32,r:.19,h:4.8,surface:'wood'})
    k.pipe([a*3.32,2.69,0],[a*2.04,3.81,0],.094,wood,6)
  }
  for(const q of [1,3]){k.place(-226.5,142,q,walk);sign(k,0,3.69,.092,6.94,1.09,m.pier)}
  flush('Esplanade • stairs, seawall and festoons')
  deck(-271,142,80,7.2,walk,true)
  deck(-317,142,12,17,walk,true)
  for(let i=0;i<=10;i++){
    const x=-231-8*i
    k.place(x,142,0,walk)
    k.box(0,-.72,0,.378,.33,7.56,pine,m.pine)
    for(const s of [-1,1]){
      k.pipe([0,-4.81,s*3.11],[0,-.53,-s*3.11],.135,wood,6,.132,m.bark)
      if(i<10)k.pipe([0,-.59,s*3.13],[-8,-4.57,s*3.13],.11,pine,6,.112,m.bark)
      if(i>0){
        piling(k,x,142+3.15*s,walk-.16,random)
        space.add({x,z:142+3.15*s,y:-9,r:.245,h:walk+8.8,surface:'wood'})
      }
      k.place(x,142,0,walk)
    }
  }
  for(const [a,b,z] of [[-311,-231,138.52],[-311,-287.59,145.48],[-284.41,-231,145.48]])rail(a,z,b,z,walk)
  for(const s of [-1,1]){
    const z=142+s*3.38
    for(let i=0;i<=6;i++){
      const x=-235-i*12
      lamp(k,x,z,walk)
      if(i){k.place(0,0);festoon(k,[x,walk+4.08,z],[x+12,walk+4.08,z],.71)}
      if(i%2===0){
        k.place(x,z,s>0?2:0,walk)
        k.box(0,.04,.143,.97,1.46,.086,sea,5)
        ring(k,0,.89,.271)
        k.wall(0,1.31,.201,.783,.163,m.guard)
      }
    }
  }
  for(const x of [-241,-263,-277,-295,-302])bench(k,space,x,139.49,0,walk)
  // A pair of raised wings on the hammerhead, open to the centre.
  rail(-322.9,133.5,-322.9,150.5,walk)
  for(const s of [-1,1]){
    const z=142+s*8.5,h=walk+1.34
    const wing=s>0?'south':'north'
    ramp(-317,z,s>0?0:2,4,5.5,walk,h,0,'walk',wing)
    deck(-317,z+s*9.5,10,8,h,false,wing)
    rail(-322,z+s*13.39,-312,z+s*13.39,h)
    for(const t of [0,6.28,12.74]){
      const v=z+s*t,cap=t?h:walk
      k.place(-317,v)
      k.box(0,cap-.79,0,9.86,.27,.319,wood,m.pine)
      for(const side of [-1,1]){
        k.pipe([side*4.46,.34,0],[-side*4.46,cap-.65,0],.115,pine,6,.113,m.bark)
        space.add({x:-317+side*4.46,z:v,y:-9,r:.25,h:cap+8.8,surface:'wood'})
      }
    }
    for(const a of [-1,1]){
      rail(-317+a*5,z+s*5.56,-317+a*5,z+s*13.39,h)
      rail(-317+a*5,z+s*5.56,-317+a*2,z+s*5.56,h)
      rail(-317+a*6,z,-317+a*2,z,walk)
      rail(-311.09,142+s*3.6,-311.09,z,walk)
      for(const t of [0,6.28,12.74])piling(k,-317+a*4.46,z+s*t,t?h-.17:walk-.17,random)
      binoculars(k,space,-317+a*2.71,h,z+s*12.37,s>0?0:2)
    }
    bench(k,space,-313.19,z+s*9.02,3,h)
  }
  binoculars(k,space,-321.91,walk,142,3)
  flush('Pier 7 • bracing, lamps and observation decks')
  ramp(-286,145.6,0,3.18,18.4,walk,pontoon,0,'walk','float')
  deck(-294,166,48,4,pontoon,true,'float')
  for(const x of [-315,-301,-287,-273]){
    deck(x,177,2.34,18,pontoon,false,'float')
    k.place(x,177)
    for(let j=-2;j<=2;j++){
      k.box(0,-.19,3.56*j,2.13,.61,3.34,0x33393a,6)
      for(const a of [-1,1])k.box(0,.057,3.56*j+a*1.26,2.21,.384,.138,iron,m.rust)
    }
    for(const z of [168.68,177,185.57]){
      piling(k,x+.92,z,1.98,random)
      space.add({x:x+.92,z,y:-4,r:.238,h:6,surface:'wood'})
    }
    for(const a of [-1,1])for(let j=0;j<6;j++){
      const z=169+j*3.04
      k.place(x+a*1.16,z,a,0)
      k.box(0,.72,-.16,.298,.065,.117,iron,m.rust)
      for(const s of [-1,1])k.pipe([s*.069,.76,-.16],[s*.096,.882,-.16],.027,iron)
      k.pipe([-.21,.89,-.16],[.21,.89,-.16],.031,silver)
      k.nearby(()=>ring(k,0,.447,.097,.25,true))
      k.pipe([0,.47,.139],[0,.8,-.11],.024,tar)
    }
  }
  for(let i=0;i<6;i++){
    const x=-314+8*i
    k.place(x,166,0,.01)
    k.box(0,0,0,7.68,.398,3.66,tar,6)
    for(const a of [-1,1])k.box(a*2.73,.04,0,.118,.46,3.79,iron,m.rust)
  }
  // Give the bait house its own float so anglers can pass the counter
  // on their way to the outside berths.
  deck(-306,161,8,6,pontoon,false,'float')
  k.place(-306,161,0,pontoon)
  k.box(0,-.91,0,7.76,.64,5.77,tar,6)
  k.box(0,0,-.97,5.61,2.79,2.68,sea,5)
  solid(space,-306,pontoon,160.03,5.61,2.79,2.68)
  for(const a of [-1,1]){
    const l=a<0?-3.17:0,h=a<0?2.68:4.03
    k.plane([l,h,.96],[3.17,-a*1.35,0],[0,0,-3.79],3.4,3.79,6,0x8c5944)
    k.face([[-2.81*a,2.74,-.97+1.34*a,0,0],[2.81*a,2.74,-.97+1.34*a,1,0],[0,4.03,-.97+1.34*a,.5,1]],5,sea)
    k.pipe([a*3.17,2.68,.96],[0,4.03,.96],.106,cream,6,.106,m.pine)
    k.box(a*2.76,0,.431,.16,2.86,.149,cream,m.pine)
    k.box(a*1.27,.89,.415,2.29,1.57,.068,iron)
    k.wall(a*1.27,.96,.464,2.16,1.42,m.glass)
    for(let j=-2;j<=2;j++)k.box(a*1.27+j*.43,.92,.493,.052,1.5,.057,cream)
    k.box(a*1.27,1.64,.5,2.31,.064,.081,cream)
  }
  k.box(0,.89,.649,5.29,.118,.66,wood,m.pine)
  sign(k,0,2.53,1.01,3.92,.727,m.bait)
  ring(k,2.13,1.74,.65)
  loot.push({x:-307,y:pontoon+1.018,z:161.68,angle:0})
  const bob=moorings(scene,space,mat,k)
  flush('Marina • gangway, floating fingers and bait house',290,bob)
  // Which connected level a pair of feet is on. Past either end of the
  // boardwalk the dunes rise to meet the town, so no stairs are needed.
  space.passages={links,zoneAt(x,z,y){
    if(x< -324||x> -196||z<92||z>192)return null
    for(const p of levels)if(abs(x-p.x)<=p.u&&abs(z-p.z)<=p.v&&abs(p.top(x,z)-y)<.75)return p.zone
    return x> -222.2?'walk':'beach'
  }}
  let lastX=Infinity,lastY=Infinity,lastZ=Infinity
  return {map,update(t,eye){
    const moved=eye&&(eye.x-lastX)**2+(eye.y-lastY)**2+(eye.z-lastZ)**2>=1
    if(moved){lastX=eye.x;lastY=eye.y;lastZ=eye.z}
    for(let i=0;i<batches.length;i++){
      const b=batches[i]
      if(moved){
        const dx=b.cx-eye.x,dy=b.cy-eye.y,dz=b.cz-eye.z,d2=dx*dx+dy*dy+dz*dz
        const show=d2<b.farLim
        b.mesh.visible=show
        if(show){
          const isFar=d2>=b.detailLim
          if(isFar!==b.far){
            b.far=isFar
            b.mesh.geometry.setDrawRange(0,isFar?b.mesh.geometry.userData.farCount:Infinity)
          }
        }
      }
      b.animate?.(t,b.mesh.visible)
    }
  }}
}
