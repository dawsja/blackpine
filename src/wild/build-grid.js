// Grid coordinates address the north-west corner. Positive Z is south.
// Only this module translates a player's choice of side into a shared socket.
import {boundary,road,trailDistance,asphalt} from './land.js'
const {min,max,abs,hypot,round,ceil,floor}=Math
export const cell=3,step=.7,story=2.8
export const north=[0,-1],directions=[[0,1],[1,0],north,[-1,0]]
export const tiers=['','Rough timber','Framed timber','Corrugated steel']
export const catalog={
  foundation:['Stilt foundation','FLOOR',4,240],
  floor:['Upper floor','FLOOR',3,165],hatch:['Floor hatch','FLOOR',3,145],
  pillar:['Support post','PILLAR',2,185],
  wall:['Wall','WALL',4,180],door:['Hinged doorway','WALL',3,160],
  window:['Firing window','WALL',3,135],half:['Half wall','WALL',2,105],rail:['Railing','WALL',1,60],
  ladder:['Ladder','LADDER',2,90],stairs:['Stairs','CORE',4,160],ramp:['Ramp','CORE',3,150],
  flat:['Flat roof','ROOF',3,135],shed:['Shed roof','ROOF',3,135],
  gable:['Gable roof','ROOF',4,150],corner:['Corner roof','ROOF',3,130],
  spikes:['Spiked palisade','WALL',4,210],gate:['Vehicle gate','WALL',6,275],
  crate:['Footlocker','CORE',2,95],bench:['Rally bench','CORE',3,120],
  fire:['Brazier','CORE',2,95],barrel:['Rain collector','CORE',2,85],
  // Saves and network rows store an index into this list. Only add at the end.
  dryingRack:['Drying rack','CORE',2,85],smoker:['Smokehouse','CORE',4,150],
  workbench:['Workbench','CORE',3,140],cistern:['Water cistern','CORE',3,130],
  garden:['Garden bed','CORE',2,80],generator:['Generator','CORE',2,145],
  floodlight:['Floodlight','CORE',2,90],alarm:['Tin-can alarm','WALL',1,55],
  campfire:['Campfire','CORE',2,80],leanto:['Tarp lean-to','CORE',2,95],
  bunk:['Camp bunk','CORE',3,110]
}
export const kinds=Object.keys(catalog)
// Stations are built from what they are made of, not from a count of boards.
export const stationCost={
  dryingRack:{wood:2,rope:1},smoker:{wood:4,metal:2,hardware:4},workbench:{wood:3,hardware:4},
  cistern:{wood:3,metal:2,tarp:1},garden:{wood:2},generator:{metal:2,parts:2,wire:2},
  floodlight:{metal:1,wire:2,battery:1},alarm:{stick:2,wire:1},campfire:{stick:3,rock:3},
  leanto:{stick:4,tarp:1,rope:1},bunk:{wood:3,cloth:2}
}
export const cost=(kind,tier)=>{
  const n=catalog[kind][2],base=stationCost[kind]
  if(base){
    // The same step up as below: fixings for a better frame, then steel for
    // the boards. Everything else in the bill is what makes it work.
    if(tier===1)return {...base}
    const {wood=0,...rest}=base,hardware=(rest.hardware??0)+(tier===2?ceil(n/2):n)
    return tier===2?{...base,hardware}:{...rest,metal:(rest.metal??0)+ceil((wood||n)*.75),hardware}
  }
  return tier===1?{wood:n}:tier===2?{wood:n,hardware:ceil(n/2)}:{metal:ceil(n*.75),hardware:n}
}
export const isRamp=p=>p.kind==='stairs'||p.kind==='ramp'
export const key=(x,y,z,slot)=>[x,y,z,slot].join('/')
export const maxHealth=(kind,tier)=>round(catalog[kind][3]*[0,1,1.55,2.6][tier])
export function edgeKey(x,y,z,q){
  return key(x+(q===1),y,z+(q===0),q%2?'WALL_W':'WALL_N')
}
// A ladder's normal points towards the climber. It belongs to the cell
// occupied by the climber, even when mounted to the exterior of a tower.
export function piece(kind,gx,gy,gz,q=0,tier=1){
  const [name,type]=catalog[kind],[nx,nz]=directions[q],wall=type==='WALL',ladder=type==='LADDER'
  const point=type==='PILLAR',gate=kind==='gate',side=ladder?-1:wall?1:0
  const x=3*gx+(point?0:1.5*(1+nx*side+(gate?nz:0)))
  const z=3*gz+(point?0:1.5*(1+nz*side-(gate?nx:0)))
  const y=step*gy,slot=(wall||ladder)?type+(nx?'_W':'_N')+(ladder?(q<2?'+':'-'):''):type
  const id=key(gx+(nx*side>0),gy,gz+(nz*side>0),slot)
  const keys=[id]
  if(gate)keys.push(edgeKey(gx+nz,gy,gz-nx,q))
  const [w,h,d]=dimensions(kind,type)
  const halfX=(nx?d:w)/2,halfZ=(nx?w:d)/2
  const p={id,keys,gx,gy,gz,q,tier,kind,type,name,slot,x,y,z,nx,nz,halfX,halfZ,h,
    maxHp:maxHealth(kind,tier),hp:0,paid:{},built:false,ground:false,open:false,water:0,support:0}
  p.sockets=sockets(p)
  return p
}
function dimensions(k,t){
  switch(k){
    case 'pillar':return [.28,story,.28]
    case 'ladder':return [.82,story,.47]
    case 'rail':return [3,1.05,.18]
    case 'half':return [3,1.4,.2]
    case 'spikes':return [3,2.3,.6]
    case 'gate':return [6,2.55,.26]
    case 'crate':return [1.18,.72,.7]
    case 'bench':return [1.7,.95,.78]
    case 'fire':return [.91,1,.91]
    case 'barrel':return [.84,1.1,.84]
    case 'dryingRack':return [2.44,1.96,1.34]
    case 'smoker':return [.92,2.3,.94]
    case 'workbench':return [2.14,1.05,1.14]
    case 'cistern':return [1.4,1.84,1.5]
    case 'garden':return [2.56,.56,1.66]
    case 'generator':return [1.12,.76,.76]
    case 'floodlight':return [1.3,2.4,1.3]
    case 'alarm':return [3,1,.2]
    case 'campfire':return [1.5,.42,1.5]
    case 'leanto':return [2.86,1.8,2.56]
    case 'bunk':return [1.1,.89,2.18]
  }
  return t==='WALL'?[3,story,.22]:[3,t==='FLOOR'?.18:t==='ROOF'?(k==='flat'?.13:1.53):story,3]
}
function sockets(p){
  const {gx:x,gy:y,gz:z,nx,nz,type,kind,q}=p,out=[]
  const corner=(i,j,h)=>out.push(key(i,h,j,'P'))
  const square=(x,z,h)=>{
    for(let j=0;j<4;j++)out.push(edgeKey(x,h,z,j))
    for(let i=0;i<4;i++)corner(x+i%2,z+(i>>1),h)
    out.push(key(x,h,z,'C'))
  }
  if(type==='WALL'){
    for(const id of p.keys){
      const [a,,b]=id.split('/').map(Number)
      for(const level of kind==='half'?[y,y+2]:p.h===story?[y,y+4]:[y]){
        out.push(key(a,level,b,p.slot))
        corner(a,b,level);corner(a+abs(nz),b+abs(nx),level)
      }
    }
  }else if(type==='PILLAR'){corner(x,z,y);corner(x,z,y+4)}
  else if(type==='LADDER')for(const h of [y,y+4])out.push(edgeKey(x,h,z,(q+2)%4))
  else if(type==='CORE'){
    out.push(key(x,y,z,'C'))
    if(isRamp(p))out.push(edgeKey(x,y,z,q),edgeKey(x,y+4,z,(q+2)%4))
  }else square(x,z,y)
  return out
}

// A work queue propagates increases, including stronger routes discovered
// after a short timber path. All costs are positive, so cycles never power
// themselves. Plans have a separate graph and cannot prop up a real deck.
const loadBearing=p=>p.type!=='LADDER'&&(p.type!=='CORE'||isRamp(p))&&!['rail','spikes','gate','alarm'].includes(p.kind)
function transfer(a,b){
  if(!loadBearing(a))return 0
  const bridge=(b.type==='FLOOR'||b.type==='ROOF')&&(a.type==='FLOOR'||a.type==='ROOF')
  if(bridge&&a.gx!==b.gx&&a.gz!==b.gz)return 0
  const loss=bridge?34:a.gy!==b.gy?14:11
  return max(0,a.support-ceil(loss*[0,1,.8,.56][min(a.tier,b.tier)]))
}
export function stability(pieces,plans=false){
  const nodes=new Map(),queue=[]
  for(const p of pieces){
    if(!plans&&!p.built)continue
    p.support=p.ground?100:0
    if(p.support)queue.push(p)
    for(const id of p.sockets){
      let list=nodes.get(id)
      if(!list)nodes.set(id,list=[])
      list.push(p)
    }
  }
  for(let i=0;i<queue.length;i++){
    const a=queue[i]
    for(const id of a.sockets)for(const b of nodes.get(id)){
      if(b.support>=a.support)continue
      const value=transfer(a,b)
      if(value>b.support){b.support=value;queue.push(b)}
    }
  }
  return nodes
}
export function strength(p,nodes){
  if(p.ground)return 100
  let n=0
  for(const id of p.sockets)for(const other of nodes.get(id)??[])if(other!==p)n=max(n,transfer(other,p))
  return n
}
export function terrain(land,p){
  const {x,z,halfX:u,halfZ:v}=p
  let low=Infinity,high=-Infinity
  for(const a of [-u,0,u])for(const b of [-v,0,v]){
    const h=land.height(x+a,z+b)
    low=min(low,h);high=max(high,h)
  }
  return {low,high}
}
const overlap=(p,b,r)=>abs(p.x-b.x)<p.halfX+(b.halfX??b.r??0)+r&&abs(p.z-b.z)<p.halfZ+(b.halfZ??b.r??0)+r
function blocksRoad(land,x,z){
  if(land.road)return land.road(x,z)<1.8
  // road() also includes the whole settlement district. Inside that band
  // use the actual lane and path rasters to leave the town fringe buildable.
  return land.values&&(asphalt(x,z)>.035||road(x,z)<2.2&&trailDistance(x,z)<1.95)
}
export function obstruction(s,p,slots,finishing=false){
  const {x,z,y,halfX:u,halfZ:v,kind,type,gx,gy,gz}=p
  const floor=type==='FLOOR',wall=type==='WALL'
  for(const id of p.keys)if(slots.has(id)&&slots.get(id)!==p)return 'Socket occupied'
  // Prevent stacked solids from intersecting at intermediate terrace heights.
  for(let i=-4;i<=4;i++){
    const h=gy+i
    if(i)for(const id of p.keys){
      const a=id.split('/');a[1]=h
      const b=slots.get(a.join('/'))
      if(b&&abs(i)*step<(i>0?p:b).h-.001)return 'Overlapping levels'
    }
    const mid=slots.get(key(gx,h,gz,'CORE')),deck=slots.get(key(gx,h,gz,'FLOOR'))
    const roof=slots.get(key(gx,h,gz,'ROOF'))
    if(floor&&(mid&&isRamp(mid)&&i<0||roof&&!i)||type==='ROOF'&&(deck&&!i||mid&&isRamp(mid)&&i<=0)
       ||isRamp(p)&&(i>0&&deck||roof&&i>=0))return 'Leave the stairwell clear'
    if(floor&&i&&abs(i)<2&&deck)return 'Floors too close'
  }
  const {low,high}=terrain(s.land,p)
  if(low< -1.8)return 'Deep water'
  const stilt=kind==='foundation'||kind==='pillar'
  if(stilt&&kind==='foundation'&&y-low>3.51)return 'Stilts exceed 3.5 m'
  if(high>y+(stilt?.08:wall?.42:.16))return 'Raise above terrain'
  if(!finishing){
    p.ground=stilt&&y-low<=3.51&&y>=-.01
    if(kind==='pillar'&&p.ground){
      for(const i of [gx-1,gx])for(const j of [gz-1,gz]){
        if(slots.has(key(i,gy,j,'FLOOR')))p.ground=false
      }
    }
    if(!p.ground&&kind==='foundation')return 'Raise above water'
    // A freestanding palisade or utility can sit on solid land. An edge
    // installed on a deck loses its support when that deck disappears.
    if((wall||type==='CORE')&&low>=-.15&&y-low<=.71){
      const beside=wall&&slots.has(key(gx+p.nx,gy,gz+p.nz,'FLOOR'))
      p.ground=!beside&&!slots.has(key(gx,gy,gz,'FLOOR'))
    }
  }
  const m=ceil(u*2),n=ceil(v*2),tested=new Set()
  for(let i=0;i<=m;i++)for(let j=0;j<=n;j++){
    const a=x-u+2*u*i/m,b=z-v+2*v*j/n
    if(boundary(a,b)<.7)return 'Quarantine line'
    if(blocksRoad(s.land,a,b))return 'Road clearance'
    const list=s.space.near(a,b)
    if(!list||tested.has(list))continue
    tested.add(list)
    for(const o of list){
      if(o.build||o.door?.build||o.felled||!overlap(p,o,.14))continue
      if(o.treeId!=null||o.surface==='bark')return 'Fell the tree first'
      if(o.y+o.h>y-.2&&o.y<y+p.h&&(!o.roofOnly||o.deck))return 'Obstacle in the way'
    }
  }
  for(const b of s.shelters?.buildings??[])if(overlap(p,b,.35))return 'Building clearance'
  for(const d of s.doors??[])if(overlap(p,d,1.28))return 'Door clearance'
  for(const o of s.supplies?.items??[])if(overlap(p,o,.36))return 'Supply cache'
  for(const c of s.fleet?.cars??[])if(overlap(p,c,2.4))return 'Vehicle clearance'
  const base=floor?y-.18:y,top=floor?y:y+p.h
  const intersects=(a,feet)=>feet<top-.03&&feet+1.78>base&&overlap(p,a,.32)
  for(const a of s.team?.prey?.()??[s])if(!a.vehicle&&intersects(a,a.y-1.68+.53*(a.crouch||0)))return 'Player in the way'
  for(const a of s.infected?.actors??[])if(a.alive&&intersects(a,a.y))return 'Infected in the way'
  return ''
}

export function aim(s){
  const c=Math.cos(s.pitch)
  return {x:-Math.sin(s.yaw)*c,y:Math.sin(s.pitch),z:-Math.cos(s.yaw)*c}
}
function rayBox(o,d,p,limit){
  let lo=0,hi=limit
  const y=p.type==='FLOOR'?p.y-p.h:p.y
  for(const [a,r,m] of [['x',p.halfX,p.x],['z',p.halfZ,p.z],['y',p.h/2,y+p.h/2]]){
    const n=m-o[a],v=d[a]
    if(abs(v)<1e-7){if(abs(n)>r+.035)return Infinity;continue}
    const t=n/v,b=abs((r+.035)/v)
    lo=max(lo,t-b);hi=min(hi,t+b)
    if(hi<lo)return Infinity
  }
  return lo
}
export function pick(origin,pieces,limit=4.5,axis=aim(origin)){
  let best=limit,hit=null
  for(const p of pieces){
    if(abs(origin.x-p.x)>limit+3||abs(origin.z-p.z)>limit+3)continue
    let distance=rayBox(origin,axis,p,limit)
    if(distance<.015&&isRamp(p))continue
    if(distance>limit)continue
    // Face mounts, closed trapdoors and plans win ties with the frame.
    const rank=distance-(p.built?0:.12)-(p.kind==='ladder'?.15:0)
    if(rank<best){best=rank;hit={p,distance}}
  }
  return hit
}
// Cast through the nearest sockets first. Use the terrain only when the
// reticle misses the structure. Offset is an integer number of .7 m steps.
export function snap(s,pieces,kind,q,tier,offset=0){
  const d=aim(s),hit=pick(s,pieces,6.5,d)
  let t=1.5
  while(t<6.5&&s.y+d.y*t>s.land.height(s.x+d.x*t,s.z+d.z*t))t+=.09
  const socket=hit&&hit.distance<=t+.1?hit.p:null
  if(socket)t=max(1.5,hit.distance)
  t=min(6.5,t)
  const x=s.x+d.x*t,z=s.z+d.z*t,y=s.y+d.y*t
  const type=catalog[kind][1],point=type==='PILLAR',edge=type==='WALL'||type==='LADDER'
  let i=floor(x/3),j=floor(z/3),h
  const [nx,nz]=directions[q]
  if(point){i=round(x/3);j=round(z/3)}
  if(edge){
    const side=type==='WALL'?1:-1
    if(nx)i=round(x/3)-(nx*side>0)
    else j=round(z/3)-(nz*side>0)
  }
  if(socket){
    const b=socket
    h=b.gy
    if((b.type==='WALL'||b.kind==='pillar'||isRamp(b))&&y>b.y+min(b.h*.55,1.5)&&kind!=='ladder'){
      h+=b.kind==='half'?2:4
    }
    if(type==='LADDER'&&b.kind==='hatch')h-=4
    if((type==='ROOF'||type==='FLOOR')&&b.type==='WALL'){
      i=b.gx;j=b.gz
    }
    if(!offset&&(type==='FLOOR'&&b.type==='FLOOR'||type==='ROOF'&&b.type==='ROOF')){
      const a=x-b.x,c=z-b.z
      i=b.gx;j=b.gz
      if(abs(a)>abs(c))i+=Math.sign(a)||1
      else j+=Math.sign(c)||1
    }
  }
  const p=piece(kind,i,0,j,q,tier)
  if(h===undefined){
    const high=terrain(s.land,p).high
    h=kind==='foundation'||point?max(0,ceil((high+.075)/step)):ceil((high-(edge?.36:.08))/step)
  }
  return piece(kind,i,h+offset,j,q,tier)
}
