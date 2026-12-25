import * as T from 'three'
import {asphalt,clamp,creekLevel,creekProfile,noise,rng} from './land.js'
import {LANDMARKS,SPRINGS,PROJECTS,TYPES} from './world-content.js'
import {masonry,finishId as m} from './urban-batch.js'
import {hingedDoor} from './urban-doors.js'
import {contacts} from './urban-interiors.js'
import {canvas} from './mesh.js'
import {drum,jerry} from './models/containers.js'
import {cushion,desk,lantern,lathe,radio} from './models/fittings.js'
import {floorPad,pavedPad,ring,cream,red,iron,sea,tar,wood} from './models/quayside.js'
import {log} from './models/timber.js'
import {buildTidewaterStation} from './models/tidewater-station.js'
import {buildDriftMine} from './models/drift-mine.js'
import {buildChalk2Crash} from './models/chalk2-wreck.js'
import {buildMillCreek} from './models/mill-creek.js'

const {PI,sin,cos,hypot,abs,max,min,ceil}=Math
const tau=2*PI,noop=()=>{},sides=[-1,1]
const rust=0x874932,zinc=0x92958b,oak=0x765a43,olive=0x5c6042,black=0x272927,brass=0xb18a51
const stone=0x9f9f93,cement=0xb5b4a8

function freeze(root){
  // masonry() leaves local matrices frozen, including translated pivots.
  root.traverse(o=>{if(!o.matrixAutoUpdate)o.updateMatrix()})
  root.updateMatrixWorld(true)
  root.traverse(o=>{
    o.matrixAutoUpdate=false
    o.updateMatrixWorld=noop
  })
}
// Moving pieces have a fixed parent. Recompose just the part that moved,
// including when the world's static pass has frozen every ancestor.
function pose(o){
  o.updateMatrix()
  T.Object3D.prototype.updateMatrixWorld.call(o,true)
}
function hide(scene,o){
  if(!o)return
  ;(scene.userData.reflectHide??=[]).push(o)
  ;(scene.userData.mirrorHide??=[]).push(o)
}
function group(parent,name,x=0,y=0,z=0,q=0){
  const node=new T.Group()
  node.name=name
  node.position.set(x,y,z)
  node.rotation.y=q*PI/2
  parent.add(node)
  return node
}

// One sheet of faded enamel for the valley. UV gutters keep the rust
// streaks on each sign from bleeding into the lettering below it.
const plates=[
  ['TIDEWATER FUEL • SERVICE','#204e50'],['GARAGE   /   LUBRICATION','#852f24'],
  ['PINE RIDGE   •   FIRE LOOKOUT','#3e503f'],['SITE 07-EAST • CIVIL DEFENSE RELAY','#853729'],
  ['BLACKPINE DRIFT    •    No. 2','#483f33'],['NORTH HEADLAND    /    BOAT HOUSE','#2e514f'],
  ['CHECKPOINT BAKER    •    DECON','#505339'],['ARMORY    /    AUTHORIZED ONLY','#833c2c']
]
function signMaterial(){
  if(typeof document==='undefined')return new T.MeshStandardMaterial({color:sea})
  const rand=rng(9074)
  const map=canvas(1024,1024,g=>{
    for(let i=0;i<plates.length;i++){
      const [letters,color]=plates[i],y=i*128
      g.fillStyle=color
      g.fillRect(0,y,1024,128)
      g.fillStyle=g.strokeStyle='#ecdfbd'
      g.lineWidth=3
      g.strokeRect(12,y+11,1000,106)
      g.font='900 72px "Barlow Condensed", Arial, sans-serif'
      g.textAlign='center'
      g.fillText(letters,512,y+90,935)
      for(let n=0;n<1330;n++){
        g.fillStyle=n%4?'#17181144':'#d7b07663'
        g.fillRect(1024*rand(),y+rand()*124,1+rand()**5*15,rand()*3)
      }
      for(const x of [28,996])for(const v of [27,99]){
        g.fillStyle='#782e1b99'
        g.fillRect(x-4,y+v,6,rand()*19+7)
        g.fillStyle='#30261d'
        g.beginPath();g.arc(x,y+v,6,0,tau);g.fill()
        g.fillStyle='#a49c84';g.fillRect(x-3,y+v-4,6,5)
      }
    }
  })
  return new T.MeshStandardMaterial({map,roughness:.64,metalness:.19})
}

function lot(world,id,p,y){
  const {scene,root,space,land,settlements,doors,footprints,labels}=world
  const {x,z,q,name}=p,a=cos(q*PI/2),b=sin(q*PI/2),odd=q%2
  const area=group(root,name,x,y,z,q)
  area.userData.landmark=id
  const shell=masonry(),detail=masonry(),glass=masonry(),dirt=masonry(),shade=contacts()
  const point=(u,h,v)=>({x:x+a*u+b*v,y:y+h,z:z+a*v-b*u})
  const depth=(X,Z)=>b*(X-x)+a*(Z-z)
  const ground=(u,v)=>land.height(x+a*u+b*v,z+a*v-b*u)-y
  const size=(w,d)=>({halfX:(odd?d:w)*.5,halfZ:(odd?w:d)*.5})
  const solid=(u,h,v,w,t,d,surface='wood',extra)=>{
    const o={...point(u,h,v),...size(w,d),h:t,noRoof:true,surface,...extra}
    space.add(o)
    return o
  }
  function pad(u,h,v,w,d,concrete=false,roofAt){
    const c=point(u,h,v)
    ;(concrete?pavedPad:floorPad)(space,c.x,c.z,odd?d:w,odd?w:d,c.y,roofAt)
  }
  const local=(u,v)=>({x:u,z:v})
  let hasShade=false
  function shadow(u,h,v,w,d,spread=.21,dark=.51){
    shade.rect(local,u,v,w,d,spread,dark,h+.009)
    hasShade=true
  }
  function slab(u,h,v,w,d,c=cement){
    let base=h-.23
    for(const i of [-.5,0,.5])for(const j of [-.5,0,.5])base=min(base,ground(u+w*i,v+d*j)-.41)
    shell.box(u,base,v,w,h-base,d,c,1,3)
    pad(u,h,v,w,d,true)
  }
  function wall(u,h,v,w,t,d,c=wood,tile=5,surface='wood'){
    shell.box(u,h,v,w,t,d,c,tile)
    solid(u,h,v,w,t,d,surface)
  }
  function door(u,h,v,side=0,kind='dock',color=sea){
    const d=hingedDoor(root,space,settlements.mat,{...point(u,h,v),q:q+side,kind,color,frameBatch:world.frames})
    doors.push(d)
    return d
  }
  function room(u,h,v,w,d,entries){
    const outline=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>point(u+w*.5*i,h,v+d*.5*j))
    footprints.push({...point(u,h,v),...size(w,d),outline,doors:entries,name,landmark:id})
  }
  function sign(tile,u,h,v,w,t){
    shell.box(u,h-.038,v,w+.08,t+.076,.081,iron,m.rust)
    const geom=new T.PlaneGeometry(w,t),uv=geom.attributes.uv
    for(let j=0;j<uv.count;j++)uv.setY(j,1-(tile+.985-.97*uv.getY(j))/8)
    const mesh=new T.Mesh(geom,labels)
    mesh.position.set(u,h+t*.5,v+.043)
    mesh.name=plates[tile][0]
    mesh.receiveShadow=true
    mesh.userData.shotSurface='metal'
    area.add(mesh)
    hide(scene,mesh)
  }
  function finish(surface){
    const main=shell.finish(area,settlements.mat,name+' structure')
    main.userData.shotSurface=surface
    const trim=detail.finish(area,settlements.mat,name+' fittings')
    const panes=glass.finish(area,settlements.glazing||settlements.mat,name+' windows',false)
    const grime=settlements.scar?dirt.finish(area,settlements.scar,name+' weathering',false):null
    const contact=hasShade?shade.finish(area):null
    if(trim)trim.userData.shotSurface=surface
    if(panes)panes.userData.shotSurface=false
    if(grime)grime.userData.shotSurface=false
    hide(scene,trim);hide(scene,panes);hide(scene,grime);hide(scene,contact)
    world.lots.push({area,x,y,z,trim,panes,grime,contact})
  }
  return {x,y,z,q,area,shell,detail,glass,dirt,point,ground,depth,pad,solid,slab,wall,shadow,sign,door,room,finish}
}

// A continuous contact plane follows each ramp, including between the
// individual boards. The edge stringers carry the ends of every tread.
function ramp(s,u,v0,v1,w,h0,h1,concrete=false){
  const k=s.shell,run=v1-v0,n=ceil(run/(concrete?1.6:.198))
  const at=t=>h0+(h1-h0)*t
  for(let i=0;i<n;i++){
    const p=i/n,q=(i+1)/n,a=v0+run*p,b=v0+run*q-(concrete?0:.006)
    k.panel([u-w/2,at(q),b],[u+w/2,at(q),b],[u+w/2,at(p),a],[u-w/2,at(p),a],
      concrete?3:m.pine,concrete?cement:i%3?wood:0xa38e72)
  }
  for(const sign of sides){
    const x=u+sign*(w/2-.064)
    if(concrete){
      const base=min(h0,h1,s.ground(x,v0),s.ground(x,v1))-.46
      const a=[x,base,v1],b=[x,base,v0],c=[x,h1,v1],d=[x,h0,v0]
      if(sign>0)k.panel(a,b,d,c,1,stone)
      else k.panel(b,a,c,d,1,stone)
    }else k.pipe([x,h0-.112,v0],[x,h1-.112,v1],.145,oak,4,.145,m.pine)
  }
  s.pad(u,max(h0,h1),(v0+v1)/2,w,run,concrete,(x,z)=>s.y+at(clamp((s.depth(x,z)-v0)/run)))
}

function pitched(s,w,d,eave,rise,tint,clad){
  const k=s.shell,r=w+.41,t=d+.44,peak=eave+rise
  for(const sign of sides){
    k.face([[-sign*w,eave,sign*d,0,0],[sign*w,eave,sign*d,1,0],[0,peak,sign*d,.5,1]],5,clad)
    k.panel([sign*r,eave,sign*t],[0,peak,sign*t],[0,peak,-sign*t],[sign*r,eave,-sign*t],5,oak)
    k.plane([sign*r,eave,sign*t],[0,0,-sign*t*2],[-sign*r,rise,0],t*2,r,6,tint)
    k.box(sign*r,eave-.14,0,.113,.17,t*2,oak,m.pine)
    for(const a of sides)k.pipe([sign*r,eave, a*t],[0,peak,a*t],.092,oak,5,.092,m.pine)
    for(let j=-t+.12;j<t;j+=.47)s.detail.pipe([sign*r,eave,j],[0,peak,j],.019,zinc,5)
  }
  k.box(0,peak-.067,0,.195,.129,t*2+.11,iron,m.rust)
  s.solid(0,eave-.12,0,r*2,rise+.14,t*2,'metal',{
    noRoof:false,roofOnly:true,roofAt:(x,z)=>s.y+peak-abs(x-s.x)*rise/r
  })
}

function stairs(s){
  const k=s.shell,f=s.detail
  const low=s.ground(-2.56,5.72)+.074,rise=(10.5-low)/4
  const rail=(x,y,z,a,b,c)=>{
    for(const h of [.492,1.009])k.pipe([x,y+h,z],[a,b+h,c],.033,iron)
    for(let i=0;i<=4;i++){
      const t=i*.25,u=x+(a-x)*t,v=z+(c-z)*t,h=y+(b-y)*t
      f.pipe([u,h-.056,v],[u,h+1.013,v],.024,zinc)
    }
  }
  for(let j=0;j<4;j++){
    const dir=j%2?-1:1,z=j%2?4.23:5.72,h=low+j*rise,top=h+rise
    for(let i=0;i<16;i++){
      const x=dir*((i+.5)*.32-2.56)
      k.box(x,h+rise*(i+1)/16-.068,z,.318,.068,1.394,wood,m.pine)
    }
    s.pad(0,top,z,5.12,1.406,false,x=>s.y+h+rise*clamp(.5+dir*(s.x-x)/5.12))
    const landing=3.328*dir
    k.box(landing,top-.165,4.943,1.536,.165,3.098,wood,m.deck)
    s.pad(landing,top,4.943,1.538,3.11)
    rail(4.06*dir,top,3.435,4.06*dir,top,6.451)
    rail(2.577*dir,top,6.451,4.06*dir,top,6.451)
    if(j!==3)rail(2.577*dir,top,3.435,4.06*dir,top,3.435)
    for(const a of sides){
      const v=z+a*.672
      k.pipe([-2.56*dir,h-.075,v],[2.56*dir,top-.075,v],.123,oak,4,.123,m.pine)
      rail(-2.56*dir,h,v,2.56*dir,top,v)
      for(let i=0;i<6;i++)s.solid(dir*((i+.5)*5.12/6-2.56),h+i*rise/6,v,.853,1.42,.063,'metal')
    }
    s.solid(4.06*dir,top,4.943,.063,1.07,3.012,'metal')
    s.solid(landing,top,6.451,1.49,1.07,.063,'metal')
    if(j!==3)s.solid(landing,top,3.435,1.49,1.07,.063,'metal')
  }
  for(const x of [-3.95,3.95])for(const z of [3.56,6.34]){
    const bottom=s.ground(x,z)-.4
    k.box(x,bottom,z,.182,10.5-bottom-(x>0?rise:0),.182,oak,m.pine)
    s.solid(x,bottom,z,.19,10.5-bottom-(x>0?rise:0),.19)
  }
  k.box(-3.301,10.34,3.219,1.501,.16,.53,wood,m.deck)
  s.pad(-3.301,10.5,3.219,1.5,.56)
}

function lookout(world,p){
  const s=lot(world,'lookoutTower',p,world.land.height(p.x,p.z))
  const {shell:k,detail:f,glass}=s,h=10.5
  for(const a of sides)for(const b of sides){
    const x=a*2.306,z=b*2.306,bottom=s.ground(x,z)-.56
    k.box(x,bottom,z,.781,.91,.781,stone,1)
    k.box(x,bottom+.86,z,.409,9.51-bottom,.409,oak,m.pine)
    s.solid(x,bottom,z,.45,h-bottom-.19,.45)
    s.shadow(x,bottom+.91,z,.41,.41,.137)
    for(let i=0;i<3;i++){
      const y=1.02+i*3.042
      k.pipe([x,y,z],[x,y+3.042,-z],.132,wood,4,.132,m.pine)
      k.pipe([x,y,z],[-x,y+3.042,z],.132,wood,4,.132,m.pine)
      f.box(x,y-.073,z,.465,.187,.465,iron,m.rust)
      for(const d of [-.101,.101])f.pipe([x+d,y,z],[x+d,y,z+b*.274],.034,zinc,7)
    }
  }
  for(const a of sides){
    k.box(a*2.31,10.056,0,.331,.282,6.41,oak,m.pine)
    k.box(0,10.176,a*2.31,7.781,.163,.285,oak,m.pine)
  }
  k.box(0,h-.162,0,8.182,.162,6.342,wood,m.deck)
  s.pad(0,h,0,8.18,6.34)
  stairs(s)
  for(let i=0;i<4;i++){
    k.place(0,0,i,h);f.place(0,0,i,h);glass.place(0,0,i,h)
    const edge=i%2?4.029:3.131,start=i===0?-2.517:i%2?-3.122:-4.023,end=i%2?3.122:4.023
    for(const height of [.131,.572,1.04])k.box((start+end)/2,height,edge,end-start,.081,.085,wood,m.pine)
    for(let j=0;j<=6;j++)k.box(start+(end-start)*j/6,0,edge,.091,1.116,.091,oak,m.pine)
    if(i%2)s.solid(i===1?edge:-edge,h,0,.097,1.1,end-start)
    else s.solid((start+end)/2,h,i===0?edge:-edge,end-start,1.1,.097)
    for(const a of sides){
      const lip=i===0?.635:0,x=a*(1.986+lip)/2,w=1.986-lip
      k.box(x,0,1.986,w,.867,.144,0x9c8e6b,5)
      k.box(x,.846,1.986,w,.077,.247,oak,m.pine)
      glass.wall(x,.897,1.986,w,1.439,m.glass,0xacc4c8)
      for(let j=0;j<3;j++)k.box(a*(lip+w*j/2),.9,1.986,.058,1.445,.098,cream,m.pine)
      if(i%2)s.solid(i===1?1.986:-1.986,h,x,.144,2.37,w)
      else s.solid(x,h,i===0?1.986:-1.986,w,2.37,.144)
    }
    k.box(0,2.31,1.986,4.16,.227,.167,oak,m.pine)
    k.box(1.99,0,1.99,.146,2.49,.147,oak,m.pine)
  }
  for(const batch of [k,f,glass])batch.place(0,0)
  s.door(0,h,1.986,0,'lodge',0x76553e)
  pitched(s,2,2,h+2.528,.831,0x606e6a,oak)
  world.settlements.snow?.roof(p.x,s.y+h+2.528,p.z,p.q,4.87,4.94,.831,.244)
  s.sign(2,0,h-.561,3.197,4.243,.431)
  desk(f,0,h,-.64,1.82,1.142,.859,false)
  s.solid(0,h,-.64,1.82,.86,1.142)
  s.shadow(0,h,-.64,1.84,1.156)
  f.flat(0,h+.862,-.64,1.217,.784,m.print,cream)
  for(const x of [-.64,.64])f.pipe([x,h+.906,-1.14],[x,h+.906,-.143],.046,cream,9)
  lantern(f,.78,h+.859,-.947)
  const u=3.237,v=-1.618
  lathe(f,u,h,v,[[0,.3],[.064,.29],[.138,.11],[1.229,.074],[1.36,.157],[1.39,.004]],iron,m.rust)
  s.solid(u,h,v,.42,1.57,.42,'metal')
  s.shadow(u,h,v,.5,.5)
  for(const a of sides){
    f.pipe([u,h+1.276,v],[u+a*.167,h+1.536,v],.047,iron)
    const x=u+a*.108
    f.pipe([x,h+1.536,v-.188],[x,h+1.559,v+.206],.071,zinc,10,.102,m.rust)
    f.pipe([x,h+1.559,v+.206],[x,h+1.566,v+.275],.103,black,10)
    f.pipe([x,h+1.536,v-.188],[x,h+1.534,v-.257],.048,tar,9)
  }
  s.finish('wood')
}

function boathouse(world,p){
  const s=lot(world,'boathouse',p,max(1.5,world.land.height(p.x,p.z)+.2))
  const {shell:k,detail:f,glass}=s
  k.box(0,-.208,0,8.704,.208,10.71,wood,m.deck)
  k.panel([-4.351,-.209,-5.352],[4.351,-.209,-5.352],[4.351,-.209,5.352],[-4.351,-.209,5.352],m.deck,oak)
  s.pad(0,0,0,8.704,10.71)
  // Landward trestle to dry ground and a lower, wet launching way
  // facing the sound. Neither ramp extends a level collider over water.
  ramp(s,0,-18.5,-5.355,2.332,s.ground(0,-18.5)+.163,0)
  ramp(s,0,5.355,9.743,3.124,0,.091-s.y)
  for(const a of sides){
    for(const v of [-16.8,-13.1,-9.4,-5.089,-1.801,1.73,5.089,8.03]){
      const x=a*(v>6?1.437:v< -6?1.077:4.102),high=v>6?-.388:v< -6?.876:.457
      const base=s.ground(x,v)-.73
      k.pipe([x,base,v],[x,high,v],.196,oak,9,.158,m.bark)
      f.pipe([x,high-.174,v],[x,high-.095,v],.17,iron,9,.17,m.rust)
      f.pipe([x,high,v],[x,high+.015,v],.164,wood,9,.164,m.rings)
      s.solid(x,base,v,.331,high-base,.331)
    }
    for(const h of [.39,.797])k.pipe([a*1.071,h,-17.41],[a*1.071,h,-5.38],.039,wood,6,.039,m.pine)
    s.solid(a*1.071,0,-11.372,.095,.831,12.05)
    k.box(a*3.44,-.484,0,.217,.311,10.69,oak,m.pine)
    s.wall(a*3.058,0,0,.172,3.017,7.742,0x828477)
    for(let i=-7;i<=7;i++){
      const v=i*.503
      f.box(a*3.156,.05,v,.068,2.973,.059,i%3?0x797164:0x907f69,m.pine)
    }
    for(const b of sides){
      const v=a*3.78
      s.wall(b*1.862,0,v,2.454,.911,.213,0x818678)
      s.wall(b*1.862,2.237,v,2.454,.779,.213,0x818678)
      for(const x of [1.004,2.709])s.wall(x*b,.91,v,.738,1.337,.211,0x818678)
      glass.wall(1.863*b,.916,v,.986,1.358,m.glass,0xbccccd)
      f.box(1.863*b,1.543,v,1.126,.062,.157,cream,m.pine)
      f.box(1.863*b,.911,v,.047,1.37,.162,cream,m.pine)
      for(const t of [.89,2.231])f.box(1.863*b,t,v,1.19,.076,.302,oak,m.pine)
      k.box(b*3.056,0,v,.227,3.06,.286,oak,m.pine)
      k.pipe([b*3.02,2.313,v],[b*2.308,2.93,v],.085,wood,4,.085,m.pine)
    }
    k.box(0,2.28,a*3.78,1.282,.736,.212,oak,5)
    const x=a*2.317,z=4.854
    lathe(f,x,0,z,[[0,.212],[.092,.206],[.127,.116],[.459,.116],[.472,.183],[.546,.169],[.555,.001]],iron,m.rust)
    for(let j=0;j<5;j++){
      const r=.154+j*.027
      f.grid(18,5,m.cloth,0xb59b71,(u,v)=>{
        const a=u*tau,d=r+.018*cos(v*tau)
        return [x+d*sin(a),.072+.017*sin(v*tau)+.012*cos(2*a+j),z+d*cos(a)]
      },true)
    }
    s.shadow(x,0,z,.451,.422)
  }
  const entry=s.door(0,0,-3.78,2,'lodge',sea),slip=s.door(0,0,3.78,0,'lodge',0x724633)
  s.room(0,0,0,6.111,7.56,[entry,slip])
  pitched(s,3.08,3.78,3.014,1.121,0x78847f,0x898777)
  s.sign(5,0,2.651,3.975,4.26,.417)
  ring(f,-2.502,1.303,4.084,.329)
  desk(f,-2.336,0,-2.861,1.071,.891,.843,false)
  lantern(f,-2.477,.843,-2.922)
  s.solid(-2.336,0,-2.861,1.07,.843,.892)
  s.shadow(-2.336,0,-2.861,1.08,.9)
  for(const a of sides){
    for(let i=0;i<3;i++)f.box(a*2.943,1.11+i*.421,0,.176,.059,3.45,oak,m.pine)
    for(let i=0;i<2;i++){
      const x=a*2.839,h=1.218+i*.432
      f.pipe([x,h,-2.05],[x,h,1.369],.032,wood,7,.051,m.pine)
      f.box(x,h-.019,1.56,.159,.041,.615,wood,m.pine)
    }
  }
  s.finish('wood')
}

function checkpoint(world,p){
  const s=lot(world,'checkpointBaker',p,world.land.height(p.x,p.z)+.72)
  const {shell:k,detail:f}=s,c=0x6b7050
  s.slab(0,0,0,6.14,8.64,0x838474)
  ramp(s,0,4.32,5.731,3.918,0,s.ground(0,5.731)+.093,true)
  for(let j=-2;j<=2;j++){
    const v=j*2.016
    for(const a of sides){
      k.pipe([a*2.72,0,v],[a*2.72,2.13,v],.054,zinc)
      k.pipe([a*2.72,2.13,v],[0,3.3,v],.052,zinc)
      f.pipe([a*2.72,1.558,v],[a*2.29,2.316,v],.027,iron)
      f.pipe([a*2.692,1.897,v],[a*2.692,2.131,v],.074,iron)
    }
  }
  k.pipe([0,3.282,-4.18],[0,3.282,4.178],.061,zinc)
  for(const a of sides){
    for(const rev of [false,true]){
      k.grid(12,40,m.cloth,c,(u,v)=>{
        const sag=abs(sin(PI*v*4))*.103,wave=.029*sin(46*u+7*v)
        return [a*u*2.808,3.378-1.19*u-sag+wave,-4.123+8.246*v,.986-sag+.057*cos(46*u+7*v)]
      },rev)
      k.grid(40,8,m.cloth,olive,(u,v)=>[a*(2.812+.035*cos(64*u+v)+.044*sin(5*v)),
        2.172*v,-4.112+8.224*u,.61+.32*v+.071*sin(25*u)],rev)
      k.grid(9,8,m.cloth,c,(u,v)=>[a*(.964+1.868*u-.224*(1-v)),
        v*(2.957-.781*u),4.131+.053*cos(41*u+v*3),.74+.19*v],rev)
      k.grid(6,4,m.cloth,c,(u,v)=>[a*2.814*u,v*(3.328-1.176*u),-4.117],rev)
    }
    s.solid(a*2.81,0,0,.1,2.35,8.21,'soil')
    s.solid(a*1.796,0,4.116,2.014,2.286,.099,'soil')
    k.pipe([a*2.794,2.117,2.128],[a*3.694,s.ground(a*3.694,3.12),3.12],.012,cream,4)
    k.pipe([a*2.743,2.092,4.119],[a*.782,2.458,4.119],.044,zinc)
  }
  s.solid(0,0,-4.112,5.63,2.286,.111,'soil')
  s.solid(0,2.14,0,5.628,1.19,8.25,'soil',{noRoof:false,roofOnly:true,
    roofAt:x=>s.y+3.328-abs(x-s.x)*.417})
  s.sign(6,0,2.493,4.235,3.633,.402)
  s.shadow(0,0,-.31,4.19,6.36,.56,.19)
  const x=1.894
  k.box(x,.813,0,.954,.085,2.222,zinc,6)
  for(const a of sides)for(const b of sides)f.pipe([x+.389*a,0,b*.903],[x-.389*a,.811,b*.903],.032,iron)
  f.box(x,.904,0,.81,.041,2.068,0xbcb899,m.cloth)
  f.box(x,.946,-.648,.538,.209,.377,0xa4987e,m.cloth)
  f.box(x,.946,.477,.548,.013,.391,cream,m.print)
  f.pipe([2.388,0,-1],[2.388,2.098,-1],.021,zinc)
  f.box(2.337,1.75,-1,.115,.231,.058,0xd4d2b5,m.glass)
  s.solid(x,0,0,.954,.94,2.226,'metal')
  s.shadow(x,0,0,.95,2.226)
  const bx=-5.457,bz=1.44,bh=s.ground(bx,bz)+.461
  s.slab(bx,bh,bz,3.526,3.282)
  for(const a of sides)for(const b of sides){
    const u=bx+1.481*a,v=bz+1.384*b
    k.box(u,bh,v,.139,2.414,.147,oak,m.pine)
    s.solid(u,bh,v,.14,2.41,.15)
  }
  k.box(bx,bh+2.383,bz,3.578,.129,3.39,zinc,6)
  k.box(bx,bh,bz-1.4,2.97,2.401,.099,olive,5)
  s.solid(bx,bh,bz-1.4,2.97,2.401,.1)
  for(let row=0;row<5;row++)for(let j=0;j<4;j++){
    const u=bx+(j-1.54)*.756+(row%2?.101:0),v=bz+1.29+.018*sin(2*j+row)
    lathe(k,u,bh+.171*row,v,[[0,.34,.187],[.073,.4,.232],[.134,.381,.214],[.178,.327,.16],[.199,.001,.001]],
      [0x8d815c,0x877853,0x746748][(row+j)%3],m.cloth,8,.58)
    f.box(u,bh+.171*row+.074,v+.223,.574,.009,.009,0x654f3d)
  }
  s.solid(bx,bh,bz+1.29,3.052,.901,.409,'soil')
  s.shadow(bx,bh,bz+1.29,3,.452)
  radio(f,bx,bh+.934,bz+1.279)
  const u=-3.937,v=4.792,t=s.ground(u,v)
  for(let j=0;j<3;j++){
    const a=j*tau/3,X=u+.591*cos(a),Z=v+.591*sin(a)
    k.pipe([X,s.ground(X,Z)-.042,Z],[u,t+1.39,v],.028,iron)
  }
  k.pipe([u,t+.789,v],[u,t+3.309,v],.045,zinc)
  k.box(u,t+3.256,v,1.484,.092,.122,iron)
  for(const a of sides){
    const x=u+.449*a
    k.box(x,t+3.327,v,.619,.477,.252,iron,m.rust)
    f.box(x,t+3.359,v+.131,.548,.397,.036,0xddd2ab,m.glass)
    for(let j=0;j<5;j++)f.box(x+.107*(j-2),t+3.36,v+.159,.013,.397,.028,iron)
  }
  s.solid(u,t,v,.38,3.33,.38,'metal')
  armory(s,world)
  s.finish('metal')
}

function bunker(world,p){
  const s=lot(world,'relayBunker',p,world.land.height(p.x,p.z)+.28)
  const {shell:k,detail:f}=s
  s.slab(0,0,1.016,6.3,2.132)
  ramp(s,0,2.082,5.35,4.92,0,s.ground(0,5.35)+.073,true)
  ramp(s,0,-3.826,-.05,4.8,1.334,0,true)
  s.wall(0,-.4,-5.74,12.44,4.874,4.01,stone,1,'concrete')
  for(const side of sides){
    const x=side*3.87
    s.wall(x,-.847,-1.219,5.283,5.19,5.39,stone,1,'concrete')
    k.box(x,3.846,1.414,5.32,.316,.31,0x82877c,1)
    k.box(side*1.34,0,.032,.411,3.271,.45,iron,m.rust)
    for(let j=0;j<4;j++){
      const u=side*(6.55+j*.47),v=1.447+j*.71
      s.wall(u,-1.71,v,.69,5.91-j*.739,1.11,stone,1,'concrete')
      k.box(u,4.149-j*.739,v,.785,.16,1.18,0x737970,1)
    }
    for(let j=0;j<4;j++){
      const u=side*(1.82+1.24*j)
      f.box(u,-.14,1.49,.023,3.98,.046,0x5c625b)
      for(let i=0;i<5;i++)f.pipe([u+.143,.48+i*.74,1.47],[u+.143,.48+i*.74,1.515],.037,iron,7)
    }
    const u=side*1.183
    f.box(u,.027,1.507,.26,3.09,.066,black)
    for(let i=0;i<8;i++){
      const a=.043+i*.373
      f.panel([u-.127,a,1.542],[u+.127,a+.153,1.542],[u+.127,a+.33,1.542],[u-.127,a+.179,1.542],30,0xe2af48)
    }
    const v=-3.69
    lathe(k,x,4.541,v,[[0,.548],[.14,.549],[.18,.359],[1.22,.359],[1.27,.407],[1.28,.001]],zinc,m.rust)
    k.pipe([x,5.618,v],[x,5.618,v+.82],.39,iron,12,.458,m.rust)
    k.pipe([x,5.618,v+.821],[x,5.618,v+.834],.382,black,12)
    for(let i=-2;i<=2;i++)f.box(x,5.594+i*.116,v+.849,.537,.041,.085,zinc)
  }
  k.box(0,3.161,.08,2.81,1.236,2.82,stone,1)
  k.box(0,4.298,-3.178,13.127,.331,9.68,0xa8a899,1)
  s.solid(0,4.298,-3.178,13.127,.331,9.68,'concrete',{noRoof:false,roofOnly:true})
  const roof=s.point(0,4.629,-3.178)
  world.settlements.snow?.roof(roof.x,roof.y,roof.z,s.q,13.166,9.704,0,.252)
  s.sign(3,0,3.352,1.605,6.773,.557)
  const door=masonry()
  door.box(0,.021,0,2.438,3.166,.284,0x535b4e,m.rust)
  for(const x of [-1.09,1.09]){
    door.box(x,.089,.151,.134,3.041,.11,iron)
    for(let j=0;j<9;j++)door.pipe([x,.283+j*.31,.193],[x,.283+j*.31,.232],.042,zinc,6)
  }
  for(const h of [.394,1.519,2.65])door.box(0,h,.165,2.187,.139,.105,iron,m.rust)
  door.pipe([0,1.59,.18],[0,1.59,.466],.107,zinc,9)
  const rim=i=>[.367*cos(i*PI/9),1.59+.367*sin(i*PI/9),.471]
  for(let i=0;i<18;i++){
    door.pipe(rim(i),rim(i+1),.031,red,7)
    if(i%3===0)door.pipe([0,1.59,.468],rim(i),.029,rust)
  }
  door.wall(.54,2.113,.15,.478,.151,m.warning)
  const leaf=door.finish(s.area,world.settlements.mat,'Relay vault blast door')
  const stop=s.solid(0,0,0,2.43,3.16,.287,'metal')
  world.blast={leaf,stop,progress:0,blocking:true}
  // Triangulated antenna with a Yagi array and a slack feeder.
  const mast=(j,h)=>[.417*cos(j*tau/3),4.537+h,-5.587+.417*sin(j*tau/3)]
  for(let j=0;j<3;j++){
    k.pipe(mast(j,0),mast(j,10.89),.054,zinc)
    for(let i=0;i<10;i++){
      k.pipe(mast(j,i),mast(j+1,i+1),.028,i>7?rust:iron,5)
      f.pipe(mast(j+1,i),mast(j,i+1),.019,zinc,4)
    }
  }
  k.pipe(mast(0,10.75),mast(0,13.28),.04,zinc)
  k.pipe([-1.3,15.508,-5.587],[1.32,15.508,-5.587],.044,iron)
  for(let i=-4;i<=4;i++)k.pipe([i*.31,15.507,-6.341+i*.065],[i*.31,15.507,-4.833-i*.065],.018,zinc)
  f.pipe(mast(1,8.46),[-1.3,6.44,-4.386],.026,tar)
  f.pipe([-1.3,6.44,-4.386],[-2.1,4.55,-3.317],.026,tar)
  s.finish('concrete')
}

function lamp(parent,name,x,y,z,color,r){
  const mat=new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:0,roughness:.31})
  const lens=new T.Mesh(new T.SphereGeometry(r,10,6),mat)
  lens.name=name
  lens.position.set(x,y,z)
  lens.userData.shotSurface=false
  parent.add(lens)
  return lens
}

// Short diamond runs of galvanized wire clipped against a real, hollow
// gate frame. All strands share the same batch as the frame.
function chain(k,x,y,z,w,h){
  for(const a of sides){
    k.box(x+a*w/2,y,z,.058,h,.071,iron,m.rust)
    k.box(x,y+(a>0?h-.058:0),z,w,.058,.071,iron)
    for(let n=.126;n<w+h;n+=.136){
      const l=max(0,n-h),r=min(w,n)
      k.pipe([x+a*(l-w/2),y+n-l,z],[x+a*(r-w/2),y+n-r,z],.006,zinc,3)
    }
  }
}

function armory(s,world){
  const {shell:k,detail:f}=s,u=6,v=3,h=.001,w=2.816,d=2.411
  s.slab(u,h,v-d/2,w+.31,d+.38)
  ramp(s,u,v+.19,v+1.36,1.686,h,s.ground(u,v+1.36)+.026,true)
  for(const sign of sides){
    const x=u+sign*w/2
    s.solid(x,h,v-d/2,.079,2.374,d,'metal')
    f.place(x,v-d/2,1,h)
    chain(f,0,0,0,d,2.37)
    f.place(0,0)
    chain(f,u+sign*1.067,h,v,.682,2.37)
    s.solid(u+sign*1.067,h,v,.682,2.37,.08,'metal')
    for(const z of [v-d,v])k.box(x,h,z,.106,2.394,.106,iron,m.rust)
  }
  chain(f,u,h,v-d,w,2.37)
  s.solid(u,h,v-d,w,2.374,.08,'metal')
  k.box(u,h+2.337,v-d/2,w+.14,.122,d+.14,zinc,6)
  s.sign(7,u,h+2.132,v+.098,2.49,.276)
  for(let i=0;i<3;i++){
    const z=v-d+.441
    k.box(u-1+i,h,z,.841,.569,.694,olive,m.rust)
    for(const a of sides)f.box(u-1+i+a*.29,h,z,.064,.601,.717,tar)
  }
  s.shadow(u,h,v-d+.461,2.78,.742)
  const door=masonry()
  chain(door,.706,.02,0,1.412,2.091)
  door.box(1.321,.978,0,.193,.19,.131,zinc,m.rust)
  for(const t of [.207,1.794])door.pipe([0,t,0],[0,t+.185,0],.049,zinc)
  const leaf=door.finish(s.area,world.settlements.mat,'Armory cage gate')
  leaf.position.set(u-.708,h,v)
  const lock=padlock().finish(s.area,world.settlements.mat,'Baker armory padlock')
  lock.position.set(u+.638,h+1.013,v+.116)
  hide(world.scene,lock)
  const stop=s.solid(u,h,v,1.425,2.14,.103,'metal')
  const pos=s.point(u,h+1.014,v)
  world.gate={leaf,lock,stop,progress:0,blocking:true,...pos}
}

function padlock(){
  const k=masonry()
  k.box(0,0,0,.103,.091,.061,brass,m.rust)
  k.box(0,.012,.033,.095,.012,.01,0xb99868)
  k.box(0,.031,.033,.013,.026,.01,tar)
  for(const i of sides)k.pipe([i*.033,.082,0],[i*.033,.136,0],.01,zinc)
  const at=t=>[.033*cos(t),.136+.033*sin(t),0]
  for(let j=0;j<7;j++)k.pipe(at(j*PI/7),at((j+1)*PI/7),.011,zinc)
  return k
}

// The lock pulls the chain down between the hinge stile and the hasp.
// Turn every other link through the one beside it, back into the grille
// at either end. The shackle catches the lowest link.
function magazineChain(){
  const k=padlock()
  for(let i=-8;i<=8;i++){
    const x=i*.061,angle=Math.atan(.98*x),twist=(i%2?1.35:-.22)+.16*sin(i*4)
    const y=.134+.49*x*x,z=-.012-.065*(i/8)**4
    k.grid(14,6,m.rust,i%3?0x9b7658:0x79746a,(u,v)=>{
      const r=.009*cos(v*tau),w=.009*sin(v*tau)
      const a=(.044+r)*cos(u*tau),b=(.022+r)*sin(u*tau)
      const h=b*cos(twist)-w*sin(twist)
      return [x+a*cos(angle)-h*sin(angle),y+a*sin(angle)+h*cos(angle),
        z+b*sin(twist)+w*cos(twist),.85+.15*sin(u*tau)]
    })
  }
  return k
}

function obstruction(snow,dug=false){
  const k=masonry(),r=snow?1.177:dug?.942:.754,h=snow?1.379:dug?.285:.297
  k.grid(22,8,snow?3:2,snow?0xd6e0e5:dug?0x75533c:0x806446,(u,v)=>{
    const a=u*tau,t=1-v
    const d=t*r*(1+.113*sin(5*a)+.047*cos(7*a))
    const profile=dug?sin(t*PI)**3:1-t*t
    const y=h*(profile+.04*sin(a*6)*t)-.116*t**8
    return [d*sin(a),y,d*.746*cos(a),dug?.16+.78*profile:.66+.32*v+.064*sin(5*a)]
  })
  if(dug){
    k.box(0,.012,0,.537,.052,.354,0x373b33,m.rust)
    for(const a of sides)k.box(a*.177,.063,0,.036,.023,.361,iron)
  }
  return k
}

function chest(type){
  const toolbox=type==='toolbox',trunk=type==='wreckTrunk',pod=type==='supplyPod'
  const w=trunk?1.442:toolbox?.617:pod?1.198:.911,d=trunk?.866:toolbox?.291:.628
  const h=trunk?.052:toolbox?.216:pod?.751:.482
  const c=trunk?0x655e53:toolbox?0xa5432f:pod?olive:wood,tile=pod||trunk||toolbox?m.rust:m.pine
  const body=masonry(),lid=masonry()
  body.box(0,.006,0,w,.038,d,0x38362c,tile)
  for(const a of sides){
    body.box(a*(w*.5-.023),0,0,.046,h,d,c,tile)
    body.box(0,0,a*(d*.5-.021),w-.091,h,.043,c,tile)
  }
  lid.box(0,0,d*.5,w+.021,toolbox?.067:.053,d+.018,c,tile)
  // The batch omits undersides on low boxes. This face is exposed when lifted.
  lid.panel([-w/2,-.003,0],[w/2,-.003,0],[w/2,-.003,d],[-w/2,-.003,d],tile,c,.49,.68)
  if(trunk){
    lid.box(0,-.149,d-.027,w,.174,.062,c,m.rust)
    lid.box(0,-.118,d+.009,.34,.097,.024,zinc)
    lid.wall(0,-.113,d+.022,.321,.083,m.plate)
  }else{
    for(const a of sides){
      body.box(0,h-.034,a*d/2,w+.011,.037,.034,iron)
      body.box(a*w/2,h-.034,0,.034,.037,d+.009,iron)
    }
    body.flat(0,.046,0,w-.062,d-.062,30,black)
    for(const a of sides){
      const x=a*w*.339
      body.box(x,h-.087,d/2,.064,.084,.033,zinc,m.rust)
      lid.box(x,.003,d+.013,.044,.058,.027,zinc)
      if(!toolbox){
        body.box(x,0,0,.061,h-.041,d+.037,pod?tar:oak,tile)
        lid.box(x,.045,d/2,.064,.041,d+.046,pod?tar:oak,tile)
        for(let i=0;i<3;i++)body.box(a*w*.484,.086+i*.137,0,.039,.011,d,oak,m.pine)
      }
      lid.pipe([a*.108,.043,d*.51],[a*.108,.119,d*.51],.013,iron)
    }
    lid.pipe([-.112,.118,d*.51],[.112,.118,d*.51],.022,tar,8)
    body.wall(0,h*.249,d*.5+.003,w*.326,h*.34,pod?m.warning:toolbox?m.plate:m.print)
  }
  return {body,lid,pivot:[0,h,-d/2],angle:-1.826,lockAt:[0,h-.073,d/2+.054]}
}

function cupboard(type){
  const med=type==='medCabinet',small=type==='drawer'||type==='glovebox'
  const locker=type==='locker'||type==='baitLocker',fridge=type==='fridge'
  const w=small?.574:locker?.56:med?.655:fridge?.762:.529,d=med?.254:small?.321:fridge?.593:.409
  const h=small?.169:med?.684:locker||fridge?1.731:.626
  const c=fridge||med?0xc7c2ac:locker?0x586355:small?0x8b785c:0x819086
  const tile=type==='drawer'||type==='cabinet'?m.pine:m.rust
  const body=masonry(),lid=masonry()
  body.box(0,0,-d/2+.016,w,h,.032,tar)
  for(const a of sides){
    body.box(a*(w*.5-.019),0,0,.037,h,d,c,tile)
    body.box(0,a<0?0:h-.031,0,w,.031,d,c,tile)
  }
  if(!small)for(let j=1;j<=3;j++)body.box(0,h*j/4,0,w-.073,.026,d-.039,iron)
  if(med)for(const a of sides){
    body.box(a*.259,-1.064,-.097,.045,1.196,.053,iron)
    body.box(a*.259,-1.064,0,.084,.042,.377,zinc)
  }
  lid.box(w/2,.015,0,w-.019,h-.026,.045,c,tile)
  for(const a of sides)lid.box(w/2,a<0?.026:h-.043,.024,w-.045,.014,.022,iron)
  if(small){
    lid.box(w/2,.073,.056,.209,.027,.057,iron)
    lid.box(w/2,.024,-d*.49,w-.081,.024,d*.92,tar,m.pine)
    for(const a of sides)lid.box(w/2+a*(w/2-.057),.024,-d*.49,.027,.099,d*.927,c,tile)
  }else{
    lid.box(w-.082,h*.42,.061,.032,.154,.068,iron)
    for(const t of [.12,.783])lid.pipe([.017,h*t,.019],[.017,h*t+.071,.019],.015,zinc)
    if(locker)for(let i=0;i<5;i++)lid.box(w/2,h-.286+i*.034,.027,w*.56,.019,.023,iron)
    if(fridge)lid.box(w/2,h*.731,.027,w-.034,.017,.008,iron)
    if(med){
      chain(lid,w/2,.016,.048,w-.024,h-.029)
      lid.box(w/2,h*.352,.062,.214,.214,.027,cream)
      lid.box(w/2,h*.473,.083,.17,.053,.012,red)
      lid.box(w/2,h*.391,.091,.051,.161,.01,red)
    }
  }
  return {body,lid,pivot:[-w/2,0,d/2],angle:small?0:-1.791,travel:small?.242:0,lockAt:[w/2-.089,h*.406,d/2+.119]}
}

function freightDoor(){
  // Mount the opening leaf and hasp on the existing wharf container.
  const body=masonry(),lid=masonry()
  body.box(0,.083,0,1.164,2.342,.047,0x242724,6)
  lid.box(.576,.085,0,1.15,2.344,.076,0x6d7269,6)
  for(const x of [.221,.882]){
    lid.pipe([x,.137,.091],[x,2.37,.091],.034,zinc)
    for(const h of [.217,1.111,2.184])lid.box(x,h,.074,.132,.074,.099,iron,m.rust)
    lid.box(x+.088,1.045,.119,.247,.035,.062,zinc)
  }
  lid.wall(.595,1.717,.047,.44,.143,m.warning)
  return {body,lid,pivot:[-.576,0,.067],angle:-1.681,lockAt:[.427,1.011,.239]}
}

function flotsam(type){
  const body=masonry()
  if(type==='supplyDrum'){
    drum(body,0,0,0,0x795e49)
    const lid=masonry()
    lid.pipe([0,.006,.295],[0,.039,.295],.291,iron,16,.291,m.rust)
    lid.pipe([0,.006,.295],[0,.003,.295],.277,rust,16)
    return {body,lid,pivot:[0,.898,-.295],angle:-1.927}
  }
  log(body,[-.841,.046,-.109],[.762,.073,.141],.136,85)
  log(body,[-.101,.073,.031],[.236,.138,.393],.057,87)
  if(type==='tarp'){
    body.box(.274,.157,-.082,.344,.158,.319,0x777655,m.cloth)
    for(const a of sides)body.box(.274+a*.108,.059,-.079,.032,.271,.337,tar)
  }else if(type==='bottle'){
    lathe(body,.168,0,-.181,[[0,.046],[.201,.053],[.249,.025],[.306,.02],[.314,.001]],0x739182,m.glass)
  }else if(type==='rope'){
    for(let j=0;j<5;j++)body.grid(14,5,m.cloth,0xb99d68,(u,v)=>{
      const r=.122+.019*cos(tau*v)
      return [.183+r*cos(u*tau),.139+r*sin(u*tau),.033+.032*j+.019*sin(tau*v)]
    })
  }
  return {body}
}

function shed(){
  const body=masonry(),lid=masonry()
  for(const a of sides){
    body.box(a*.647,-.28,0,.101,1.951,1.219,0x887158,5)
    body.box(a*.581,-.24,.578,.119,1.937,.112,wood,m.pine)
  }
  body.box(0,-.29,-.59,1.31,2.022,.114,oak,5)
  body.box(0,1.643,0,1.67,.119,1.526,iron,6)
  body.box(0,1.743,0,1.708,.139,1.568,0xd8e3e8,3)
  body.box(0,0,.074,.978,.568,.749,oak,m.pine)
  body.box(0,.563,.074,1.016,.071,.771,wood,m.pine)
  for(let j=0;j<7;j++)lid.box((j+.5)*.149,.024,0,.145,1.607,.069,wood,m.pine)
  for(const h of [.215,1.367])lid.box(.47,h,.051,.91,.086,.042,iron,m.rust)
  lid.box(.937,.848,.074,.062,.152,.076,iron)
  return {body,lid,pivot:[-.521,0,.601],angle:-1.74}
}

function gunRack(){
  const body=masonry(),lid=masonry()
  body.box(0,0,-.243,1.09,1.793,.085,olive,m.rust)
  for(const a of sides)body.box(.509*a,0,0,.068,1.792,.46,iron)
  for(const h of [0,.88,1.736])body.box(0,h,0,1.076,.052,.47,iron)
  for(let j=0;j<3;j++)body.box((j-1)*.316,.053,0,.274,.281,.385,olive,m.rust)
  chain(lid,.479,.051,0,.958,1.703)
  lid.box(.872,.82,.047,.073,.277,.085,zinc)
  return {body,lid,pivot:[-.48,0,.248],angle:-1.735,lockAt:[0,.831,.365]}
}

function stock(type){
  if(type==='buriedCache')return {body:obstruction(false),dug:obstruction(false,true)}
  if(type==='shippingContainer')return freightDoor()
  if(type==='snowdrift')return shed()
  if(type==='armoryCage')return gunRack()
  if(type==='crateTop'){
    const {lid}=chest('crate'),body=masonry()
    body.box(0,-.027,0,.944,.039,.67,tar)
    return {body,lid,pivot:[0,.012,-.322],angle:-1.643}
  }
  if(type==='aidBag'){
    const body=masonry()
    cushion(body,0,0,0,.467,.377,.533,0x898061)
    body.box(0,.127,.264,.176,.053,.021,red)
    body.box(0,.076,.271,.051,.166,.021,red)
    return {body}
  }
  if(['wood','rope','tarp','bottle','supplyDrum'].includes(type))return flotsam(type)
  if(['drawer','glovebox','cabinet','medCabinet','fridge','locker','baitLocker'].includes(type))return cupboard(type)
  if(type==='shelf')return chest('toolbox')
  return chest(type)
}

const neutral=new T.Color(1,1,1),focusTint=new T.Color(1.54,1.367,1.143)
function animate(value,open,step){
  return open?min(1,value+step):max(0,value-step)
}
const ease=t=>t*t*(3-2*t)
const empty=[]
// Only new freestanding cases need their own hull. Surveyed desks, shelving,
// wrecks and freight boxes already participate in the settlement grid.
const cases={
  locker:[.56,1.731,.409],baitLocker:[.56,1.731,.409],fridge:[.762,1.731,.593],
  crate:[.911,.535,.628],supplyPod:[1.198,.804,.628],supplyDrum:[.601,.905,.601],
  armoryCage:[1.09,1.79,.493],medCabinet:[.655,1.748,.254]
}

// Content coordinates point to the handle. Existing furnishings already
// have legs, counters and carcasses, so fit their moving fronts in place.
function fitting(item,land,space,settlements){
  const {x,z,type,id}=item
  const height=TYPES[type]?.h??0,y=item.y??land.height(x,z)+height
  let floor=y-height,v=0,u=0,q=item.q??0,kind=type
  if(type==='pickup')kind=item.item.id
  else if(type==='medCabinet'){
    if(id==='chalk2.medCabinet'){kind='aidBag';floor=land.height(x,z)}
    else floor+=1.064
  }else if(type==='wreckTrunk'){q+=2;floor+=.908}
  else if(type==='glovebox'){q+=2;floor+=.881}
  else if(type==='shippingContainer'){v=-.273;u=-.541}
  else if(type==='drawer'){
    // The runners sit immediately below each top's underside. Baker's
    // triage table runs at right angles to the other desks.
    floor+=.581
    v=.359
    if(id.startsWith('cabin'))v=.023
    else if(id==='lookout.drawer'){v=-.104;floor+=.048}
    else if(id==='garage.drawer')v=-.383
    else if(id==='boathouse.drawer'){u=-.558;v=.056;floor+=.033}
    else if(id==='baker.drawer'){q--;v=-.241;floor+=.068}
    else if(item.place?.startsWith('Outpost ')){v=-.063;floor+=.07}
  }else if(type==='cabinet'){
    floor+=.089
    if(id.startsWith('cabin')){q++;v=-.113}
    else v=.319
  }else if(type==='shelf'){
    floor+=.629
    if(id==='garage.shelf')floor+=.293
    else{
      // Place the parts case on the aisle side of the surveyed shelving.
      const room=settlements.footprints?.find(b=>abs(x-b.x)<b.halfX&&abs(z-b.z)<b.halfZ)
      if(room){
        if(q%2)q=z<room.z?0:2
        else q=x<room.x?1:3
        v=.206
      }
    }
  }else if(item.lock==='snowdrift')kind='snowdrift'
  else if(item.prop===false&&(type==='crate'||type==='locker')){
    kind='crateTop'
    const nearby=space.near?.(x,z)?.find(o=>o.noRoof&&o.halfX&&abs(o.x-x)<.21&&abs(o.z-z)<.21)
    floor=nearby?nearby.y+nearby.h:floor+.628
  }
  const a=q*PI/2
  const matrix=new T.Matrix4().makeRotationY(a)
  matrix.setPosition(x+cos(a)*u+sin(a)*v,floor,z+cos(a)*v-sin(a)*u)
  const o={id,x,y,z,type,kind,container:item,matrix,progress:0,blocked:false}
  if(item.prop&&cases[kind]&&id!=='baker.armory'){
    const [w,h,d]=cases[kind],sx=abs(cos(a)),sz=abs(sin(a))
    const halfX=(sx*w+sz*d)*.5,halfZ=(sx*d+sz*w)*.5
    const paved=sides.some(i=>sides.some(j=>asphalt(x+i*halfX,z+j*halfZ)))
    if(!paved){
      o.hull={x,y:y-height,z,halfX,halfZ,h,noRoof:true,surface:kind==='crate'?'wood':'metal'}
      space.add(o.hull)
    }
  }
  return o
}

// Shared bodies, lids and hardware. The visible prefix of each instance
// buffer holds only props near the observer. No material clone per drawer,
// and no matrix traversals through the rest of the valley when a lid moves.
export function createContainerView(scene,land,space,settlements,options={}){
  const root=group(options.root||scene,'Searchable containers')
  const types=new Map(),batches=[],interactions=[],scratch=new T.Group()
  const motion=new T.Matrix4(),placed=new T.Matrix4()
  const content=options.content??options
  let lastTime=0,source,count,gate=null,tideline,drops,dirty=true
  function batch(k,name){
    if(!k)return
    const sample=k.finish(scratch,settlements.mat,name)
    const mesh=new T.InstancedMesh(sample.geometry,settlements.mat,16)
    mesh.name=name
    mesh.receiveShadow=mesh.castShadow=true
    mesh.userData.shotSurface=false
    mesh.userData.containers=[]
    mesh.matrixAutoUpdate=false
    mesh.updateMatrixWorld=noop
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0,neutral)
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    mesh.count=0
    root.add(mesh)
    hide(scene,mesh)
    batches.push(mesh)
    return mesh
  }
  function draw(mesh,matrix,tint,item){
    const n=mesh.count
    if(n===mesh.instanceMatrix.count){
      const expand=attr=>{
        const next=new T.InstancedBufferAttribute(new Float32Array(attr.array.length*2),attr.itemSize)
        next.array.set(attr.array)
        return next.setUsage(T.DynamicDrawUsage)
      }
      mesh.instanceMatrix=expand(mesh.instanceMatrix)
      mesh.instanceColor=expand(mesh.instanceColor)
    }
    mesh.setMatrixAt(n,matrix)
    mesh.setColorAt(n,tint)
    mesh.userData.containers[n]=item
    mesh.count++
  }
  const lock=batch(padlock(),'Cuttable padlocks'),drift=batch(obstruction(true),'Doorway snowdrifts')
  const chained=batch(magazineChain(),'Cuttable chain locks')
  function attach(item){
    const o=fitting(item,land,space,settlements),{kind,x,z}=o
    interactions.push(o)
    if(item.type==='armoryCage'&&item.lock==='padlock'){
      gate=item
      return
    }
    let model=types.get(kind)
    if(!model){
      const parts=stock(kind)
      model={...parts,body:batch(parts.body,kind+' bodies'),lid:batch(parts.lid,kind+' lids'),
        dug:batch(parts.dug,'Dug cache pits')}
      types.set(kind,model)
    }
    o.model=model
    if(item.lock==='snowdrift'&&!asphalt(x,z)){
      const q=item.q??0
      const width=q%2?.56:.85,depth=q%2?.85:.56
      o.stop={x:x+.53*sin(q*PI/2),y:o.matrix.elements[13],z:z+.53*cos(q*PI/2),
        h:1.19,halfX:width,halfZ:depth,noRoof:true,surface:'soil'}
    }
  }
  function detach(first){
    for(let i=first;i<interactions.length;i++){
      const o=interactions[i]
      if(o.blocked)space.remove(o.stop)
      if(o.hull)space.remove(o.hull)
    }
    interactions.length=first
  }
  function load(list){
    detach(0)
    gate=null
    source=list
    count=list.length
    tideline=drops=null
    for(let i=0;i<count;i++)attach(list[i])
  }
  function update(t,camera,contentState=content){
    const p=camera?.position??camera
    const boxes=contentState.containers??content.containers
    const list=boxes?.list??boxes??empty
    if(list!==source||list.length!==count)load(list)
    const events=contentState.replenish??content.replenish
    const floats=events?.flotsam??empty,pods=events?.pods??empty
    if(tideline!==floats||drops!==pods||interactions.length!==count+floats.length+pods.length){
      dirty=true
      detach(count)
      tideline=floats;drops=pods
      for(let i=0;i<floats.length;i++)attach(floats[i])
      for(let i=0;i<pods.length;i++)attach(pods[i])
    }
    const focus=contentState.focus??contentState.focusId
    const step=clamp((t-lastTime)/.42)
    lastTime=t
    for(let i=0;i<interactions.length;i++){
      const o=interactions[i],c=o.container
      if(!o.model)continue
      const locked=!!c.lock&&!c.opened&&!c.hidden&&!c.sealed
      if(o.stop&&o.blocked!==locked){
        o.blocked=locked
        if(locked)space.add(o.stop)
        else space.remove(o.stop)
      }
      const visible=!c.hidden&&!c.sealed&&(!p||(o.x-p.x)**2+(o.z-p.z)**2+(o.y-p.y)**2<49**2)
      const selected=focus===c||focus===o.id||focus?.id===o.id
      const progress=animate(o.progress,c.opened,step)
      if(visible!==o.visible||visible&&(selected!==o.selected||progress!==o.progress||locked!==o.locked))dirty=true
      o.visible=visible;o.selected=selected;o.progress=progress;o.locked=locked
    }
    // A stationary player pays no uploads once the last hinge has settled.
    if(!dirty)return
    dirty=false
    for(let i=0;i<batches.length;i++)batches[i].count=0
    for(let i=0;i<interactions.length;i++){
      const o=interactions[i]
      if(!o.visible)continue
      const c=o.container,m=o.model,locked=o.locked,tint=o.selected?focusTint:neutral
      const base=o.matrix
      if(locked&&c.lock==='snowdrift')draw(drift,placed.multiplyMatrices(base,motion.makeTranslation(0,0,.716)),neutral,c)
      if(m.dug){
        draw(locked?m.body:m.dug,base,tint,c)
        continue
      }
      draw(m.body,base,tint,c)
      if(m.lid){
        const [u,h,v]=m.pivot,a=ease(o.progress)
        if(m.travel)motion.makeTranslation(u,h,v+m.travel*a)
        else{
          if(m.angle&&u)motion.makeRotationY(m.angle*a)
          else motion.makeRotationX(m.angle*a)
          motion.setPosition(u,h,v)
        }
        draw(m.lid,placed.multiplyMatrices(base,motion),tint,c)
      }
      if(locked&&(c.lock==='padlock'||c.lock==='chain')&&m.lockAt){
        const [u,h,v]=m.lockAt
        draw(c.lock==='chain'?chained:lock,placed.multiplyMatrices(base,motion.makeTranslation(u,h,v)),tint,c)
      }
    }
    for(let i=0;i<batches.length;i++){
      const o=batches[i]
      o.visible=o.count>0
      o.userData.containers.length=o.count
      if(o.visible){
        o.instanceMatrix.needsUpdate=o.instanceColor.needsUpdate=true
        o.computeBoundingSphere()
      }
    }
  }
  function reset(){
    lastTime=0;dirty=true
    for(const o of interactions)o.progress=0
    update(0)
  }
  update(0)
  freeze(root)
  return {root,interactions,update,reset,get gate(){return gate}}
}

function machinery(world){
  const {root,settlements,land,space,scene}=world
  const {x,z}=PROJECTS.cedarMill
  const floor=land.height(x,z)
  const y=space.roof?.(x,z,floor+1.68,floor+.16)??floor+.16
  const area=group(root,'Cedar Bend mill breaker',x,y,z)
  const k=masonry()
  for(const a of sides){
    k.box(a*.283,-.121,0,.065,1.989,.065,iron,m.rust)
    k.box(a*.281,.005,0,.195,.063,.297,zinc)
    k.pipe([a*.168,.098,.024],[a*.168,.838,.024],.026,black)
  }
  k.box(0,.761,0,.706,1.124,.307,0x6b7269,m.rust)
  k.box(0,.824,.158,.613,.933,.047,iron)
  k.box(0,.841,.186,.583,.895,.031,0x878978,m.rust)
  k.wall(0,1.403,.204,.425,.134,m.warning)
  k.box(-.115,.989,.217,.132,.299,.058,black)
  k.pipe([-.115,1.133,.239],[-.115,1.039,.358],.033,iron)
  k.pipe([-.214,1.039,.358],[-.015,1.039,.358],.04,red,8)
  k.pipe([.142,1.187,.201],[.142,1.187,.249],.063,tar,9)
  const indicator=lamp(area,'Mill run indicator',.142,1.187,.256,0x52b563,.043)
  k.box(1.168,.046,0,1.359,.316,.679,olive,m.rust)
  k.box(1.166,.281,-.181,1.285,.944,.251,0x484943,6)
  k.pipe([1.393,.746,-.21],[1.393,.746,.212],.365,iron,20)
  k.pipe([.764,.746,-.211],[.764,.746,.205],.171,zinc,14)
  const rubber=masonry()
  for(const a of sides)rubber.pipe([.731,.746+.172*a,.176],[1.378,.746+.361*a,.179],.041,tar,6)
  const belt=rubber.finish(area,settlements.mat,'Sawmill drive belt')
  const wheel=masonry()
  wheel.pipe([0,0,-.022],[0,0,.043],.096,zinc,10)
  for(let j=0;j<5;j++){
    const a=j*tau/5
    wheel.pipe([0,0,0],[.328*cos(a),.328*sin(a),0],.039,0x997352,5)
  }
  const pulley=wheel.finish(area,settlements.mat,'Sawmill drive pulley')
  pulley.position.set(1.393,.746,.253)
  const housing=k.finish(area,settlements.mat,'Mill switchgear and motor')
  housing.userData.shotSurface='metal'
  space.add({x:x+.73,y,z,halfX:1.097,halfZ:.344,h:1.628,noRoof:true,surface:'metal'})
  hide(scene,area)
  const relays=[]
  for(const [id,{x,z}] of Object.entries(PROJECTS.outpostRelays.relays)){
    const q=[0,1,3][relays.length]
    // Tuck the battery under the existing field radio desk. The feeder
    // disappears behind the set, clear of the operator's papers.
    const groupNode=group(root,'Outpost relay '+id,x,land.height(x,z),z,q),k=masonry()
    k.box(0,-.083,0,.879,.177,.623,oak,m.pine)
    k.box(0,.081,0,.852,.534,.542,olive,m.rust)
    k.box(0,.578,0,.899,.082,.584,iron)
    for(const a of sides){
      k.box(a*.276,.062,0,.055,.614,.59,tar)
      k.pipe([a*.221,.636,0],[a*.221,.724,0],.051,a>0?red:zinc,7)
      k.pipe([a*.221,.706,0],[a*.221,.388,-.322],.021,a>0?rust:tar)
      k.pipe([a*.221,.388,-.322],[.397,.817,-.705],.019,black)
    }
    k.box(0,.276,.276,.431,.184,.068,black)
    k.wall(-.053,.311,.314,.247,.109,m.plate)
    k.finish(groupNode,settlements.mat,'HF radio battery cabinet')
    const led=lamp(groupNode,'Relay LED',.14,.366,.314,0x45c35d,.021)
    space.add({x,y:groupNode.position.y,z,halfX:q?.296:.435,halfZ:q?.435:.296,h:.67,noRoof:true,surface:'metal'})
    relays.push({x,z,id,root:groupNode,led})
    hide(scene,groupNode)
  }
  return {area,indicator,pulley,belt,relays}
}

function barriers(world,o,opened,step,gate=false){
  const progress=animate(o.progress,opened,step)
  if(o.lock)o.lock.visible=!opened
  if(o.progress!==progress){
    o.progress=progress
    if(gate)o.leaf.rotation.y=-1.746*ease(progress)
    else o.leaf.position.x=-2.52*ease(progress)
    pose(o.leaf)
  }
  const blocking=progress<.77
  if(o.blocking!==blocking){
    if(blocking)world.space.add(o.stop)
    else world.space.remove(o.stop)
    o.blocking=blocking
  }
}

// Build after the cabins, before snow.finish(). The caller appends doors
// and footprints once to the settlement lists used by shelter/save logic.
// Pass createWorldContent's result directly or as options.content.
export function createLandmarks(scene,land,space,settlements,options={}){
  const root=group(scene,'Blackpine Valley landmarks')
  const doors=[],footprints=[],lots=[],reaches=[]
  const world={scene,land,space,settlements,maps:options.maps,root,doors,footprints,lots,reaches,labels:signMaterial(),frames:masonry()}
  const helpers={lot,ramp,lamp,hide,group,sides}
  buildTidewaterStation(world,LANDMARKS.crossroadsGarage,helpers)
  lookout(world,LANDMARKS.lookoutTower)
  bunker(world,LANDMARKS.relayBunker)
  buildDriftMine(world,LANDMARKS.driftMine,helpers)
  boathouse(world,LANDMARKS.boathouse)
  checkpoint(world,LANDMARKS.checkpointBaker)
  buildChalk2Crash(world,LANDMARKS.chalk2Crash,helpers)
  world.frames.finish(root,settlements.mat,'Landmark door frames')
  buildMillCreek(world,creekProfile,SPRINGS,helpers)
  const plant=machinery(world)
  const content=options.content??options
  const view=createContainerView(scene,land,space,settlements,{content,root})
  const {interactions}=view
  freeze(root)
  let previous=0
  function update(t,camera,contentState=content){
    const p=camera?.position??camera,step=clamp((t-previous)/.61)
    previous=t
    if(p){
      for(let i=0;i<lots.length;i++){
        const {area,x,y,z,trim,panes,grime,contact}=lots[i]
        const d=(x-p.x)**2+(y-p.y)**2+(z-p.z)**2
        area.visible=d<890**2
        if(trim){
          trim.visible=d<116**2
          trim.geometry.setDrawRange(0,d<48**2?Infinity:trim.geometry.userData.farCount)
        }
        if(panes)panes.visible=d<242**2
        if(grime)grime.visible=d<165**2
        if(contact)contact.visible=d<61**2
      }
      for(let i=0;i<reaches.length;i++){
        const {reach,banks,x,z,range}=reaches[i],d=(x-p.x)**2+(z-p.z)**2
        reach.visible=d<(328+range)**2
        banks.visible=d<(108+range)**2
      }
      for(let i=0;i<doors.length;i++){
        const d=doors[i],leaf=d.group,r=(p.x-d.x)**2+(p.z-d.z)**2
        leaf.visible=r<158**2
        leaf.geometry=r<38**2?leaf.userData.levels.near:leaf.userData.levels.far
      }
      plant.area.visible=(p.x-plant.area.position.x)**2+(p.z-plant.area.position.z)**2<103**2
    }
    for(let i=0;i<doors.length;i++)if(doors[i].moving)doors[i].update(t)
    world.elt.material.emissiveIntensity=.23+3.18*max(0,cos(t*5.63))**12
    world.current.offset.y=-(t*.198%1)
    view.update(t,camera,contentState)
    const projects=contentState.projects??content.projects
    const active=!!projects?.cedarMill?.active
    plant.indicator.material.emissiveIntensity=active?2.72+.104*sin(t*46):0
    if(active&&plant.area.visible){
      plant.pulley.rotation.z=-t*9.3
      pose(plant.pulley)
    }
    if(plant.area.visible&&(active||plant.belt.position.y)){
      plant.belt.position.y=active ? .007*sin(t*59) : 0
      pose(plant.belt)
    }
    for(let i=0;i<plant.relays.length;i++){
      const r=plant.relays[i]
      r.root.visible=!p||(r.x-p.x)**2+(r.z-p.z)**2<76**2
      const powered=projects?.outpostRelays?.relays?.[r.id]?.restored
      r.led.material.emissiveIntensity=powered ? .42+2.21*max(0,cos(t*4+i))**6 : 0
    }
    world.gate.leaf.userData.container=world.gate.lock.userData.container=view.gate
    barriers(world,world.gate,!!view.gate?.opened,step,true)
    barriers(world,world.blast,!!projects?.site07Bunker?.restored,step)
  }
  function reset(){
    previous=0
    for(const door of doors)door.reset()
    world.current.offset.y=0
    world.elt.material.emissiveIntensity=.23
    plant.indicator.material.emissiveIntensity=plant.pulley.rotation.z=plant.belt.position.y=0
    pose(plant.pulley);pose(plant.belt)
    for(const r of plant.relays)r.led.material.emissiveIntensity=0
    barriers(world,world.gate,false,1,true)
    barriers(world,world.blast,false,1)
    view.reset()
  }
  return {root,doors,footprints,interactions,update,reset}
}
