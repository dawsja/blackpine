import {boundary} from './land.js'
import {levelIn,floorBetween,deckTop} from './footing.js'
const {abs,hypot,sqrt,floor,min,max}=Math

const inPlay=(x,z)=>(x>-389&&x<358&&z>-389&&z<355)||boundary(x,z)>1

function blockedList(near,x,z,y,r,h,spawn){
  if(!near)return false
  const yTop=y+h,yBot=y+.13
  for(let k=0;k<near.length;k++){
    const o=near[k]
    if((o.roofOnly&&!spawn)||o.y>yTop||o.y+o.h<yBot)continue
    const dx=abs(x-o.x),dz=abs(z-o.z)
    if(o.halfX!==undefined){
      if(dx<o.halfX+r&&dz<o.halfZ+r)return true
    }else{
      const rr=o.r+r
      if(dx*dx+dz*dz<rr*rr)return true
    }
  }
  return false
}

// Walk a local cost grid only when the direct route is obstructed. Test
// the live grid each time so a door opening or closing invalidates the route.
export function navigation(land,space){
  const grid=space._grid
  function blocked(x,z,y,r=.292,h=1.53,spawn=false){
    return blockedList(space.near(x,z),x,z,y,r,h,spawn)
  }
  // The level a body coming from `from` would stand on, NaN if it cannot.
  function stand(x,z,from,spawn=false){
    const near=space.near(x,z),ground=land.height(x,z)
    const y=near&&!spawn?levelIn(near,ground,x,z,from):ground
    return y>-.42&&inPlay(x,z)&&!blockedList(near,x,z,y,spawn?.62:.292,1.57,spawn)?y:NaN
  }
  const pass=(x,z,spawn=false,from)=>stand(x,z,from,spawn)>-1
  // Exact segment-vs-obstacles test inside one 8 m grid cell for line of sight.
  function cellBlocksSight(near,ax,ay,az,dx,dy,dz,invDx,invDz,len2,tLo,tHi){
    if(!near)return false
    for(let k=0;k<near.length;k++){
      const o=near[k]
      if(o.deck){
        let t0=tLo,t1=tHi
        if(abs(dx)<1e-9){if(abs(ax-o.x)>o.halfX)continue}
        else{
          const a=(o.x-o.halfX-ax)*invDx,b=(o.x+o.halfX-ax)*invDx
          t0=max(t0,a<b?a:b);t1=min(t1,a<b?b:a)
          if(t0>t1)continue
        }
        if(abs(dz)<1e-9){if(abs(az-o.z)>o.halfZ)continue}
        else{
          const a=(o.z-o.halfZ-az)*invDz,b=(o.z+o.halfZ-az)*invDz
          t0=max(t0,a<b?a:b);t1=min(t1,a<b?b:a)
          if(t0>t1)continue
        }
        const y0=ay+dy*t0,y1=ay+dy*t1,lo=y0<y1?y0:y1,hi=y0<y1?y1:y0
        const tm=.5*(t0+t1),top=deckTop(o,ax+dx*tm,az+dz*tm)
        if(lo<=top&&hi>=top-.16)return true
      }
      if(o.roofOnly)continue
      if(o.halfX!==undefined){
        const hx=o.halfX+.045,hz=o.halfZ+.045
        let t0=tLo,t1=tHi
        if(abs(dx)<1e-9){if(abs(ax-o.x)>=hx)continue}
        else{
          const a=(o.x-hx-ax)*invDx,b=(o.x+hx-ax)*invDx
          t0=max(t0,a<b?a:b);t1=min(t1,a<b?b:a)
          if(t0>t1)continue
        }
        if(abs(dz)<1e-9){if(abs(az-o.z)>=hz)continue}
        else{
          const a=(o.z-hz-az)*invDz,b=(o.z+hz-az)*invDz
          t0=max(t0,a<b?a:b);t1=min(t1,a<b?b:a)
          if(t0>t1)continue
        }
        const y0=ay+dy*t0,y1=ay+dy*t1,lo=y0<y1?y0:y1,hi=y0<y1?y1:y0
        // Matches blockedList(y-.16, .045, .21): yTop = y+.05 >= o.y && yBot = y-.03 <= o.y+o.h
        if(hi+.05>=o.y&&lo-.03<=o.y+o.h)return true
      }else{
        const rr=o.r+.045
        const fx=ax-o.x,fz=az-o.z
        const b=fx*dx+fz*dz,c=fx*fx+fz*fz-rr*rr
        const disc=b*b-len2*c
        if(disc<=0)continue
        const sq=sqrt(disc)
        const t0=max(tLo,(-b-sq)/len2),t1=min(tHi,(-b+sq)/len2)
        if(t0>t1)continue
        const y0=ay+dy*t0,y1=ay+dy*t1,lo=y0<y1?y0:y1,hi=y0<y1?y1:y0
        if(hi+.05>=o.y&&lo-.03<=o.y+o.h)return true
      }
    }
    return false
  }
  // With `eye` this is a line of sight, without it a straight walk. A walk
  // can also be asked to end on the right level, not merely below it.
  function clear(a,x,z,eye=0,level){
    const ax=a.x,az=a.z,dx=x-ax,dz=z-az
    const len2=dx*dx+dz*dz
    if(len2<1e-12)return true
    const dist=sqrt(len2)
    if(eye){
      const ay=a.y+1.46,dy=eye-ay
      if(grid){
        // Traverse only the 8 m spatial-grid cells touched by the segment (DDA).
        const invDx=abs(dx)>1e-9?1/dx:0,invDz=abs(dz)>1e-9?1/dz:0
        let ci=floor(ax*.125),cj=floor(az*.125)
        const endCi=floor(x*.125),endCj=floor(z*.125)
        const stepI=dx>0?1:dx<0?-1:0,stepJ=dz>0?1:dz<0?-1:0
        const tDeltaX=stepI?abs(8*invDx):1e9,tDeltaZ=stepJ?abs(8*invDz):1e9
        let tMaxX=stepI?(((ci+(stepI>0?1:0))*8-ax)*invDx):1e9
        let tMaxZ=stepJ?(((cj+(stepJ>0?1:0))*8-az)*invDz):1e9
        let tCur=0
        for(let iter=0;iter<256;iter++){
          const tNext=min(1,tMaxX<tMaxZ?tMaxX:tMaxZ)
          const near=ci>=-128&&ci<=127&&cj>=-128&&cj<=127?grid[((ci+128)<<8)|(cj+128)]:space.near(ax+dx*.5*(tCur+tNext),az+dz*.5*(tCur+tNext))
          if(near&&cellBlocksSight(near,ax,ay,az,dx,dy,dz,invDx,invDz,len2,tCur,tNext))return false
          if((ci===endCi&&cj===endCj)||tNext>=1)break
          tCur=tNext
          if(tMaxX<tMaxZ){ci+=stepI;tMaxX+=tDeltaX}
          else{cj+=stepJ;tMaxZ+=tDeltaZ}
        }
        // Smooth terrain height check (~0.75 m spacing instead of 0.125 m).
        const nt=Math.ceil(dist/.75),invNt=1/nt
        for(let i=1;i<=nt;i++){
          const t=i*invNt
          if(land.height(ax+t*dx,az+t*dz)>ay+t*dy)return false
        }
        return true
      }
      const n=Math.ceil(dist/.125),invN=1/n
      let last=ay
      for(let i=1;i<=n;i++){
        const t=i*invN,px=ax+t*dx,pz=az+t*dz,y=ay+t*dy
        if(land.height(px,pz)>y)return false
        const near=space.near(px,pz)
        if(near&&(floorBetween(near,px,pz,last,y)||blockedList(near,px,pz,y-.16,.045,.21,false)))return false
        last=y
      }
      return true
    }
    const n=Math.ceil(dist/.32)
    if(n<=0)return true
    const invN=1/n
    const safeInterior=ax>-389&&ax<358&&az>-389&&az<355&&x>-389&&x<358&&z>-389&&z<355
    let lastCi=1e9,lastCj=1e9,near,last=a.y
    for(let i=1;i<=n;i++){
      const t=i*invN,px=ax+t*dx,pz=az+t*dz
      if(!safeInterior&&!inPlay(px,pz))return false
      if(grid){
        const ci=floor(px*.125),cj=floor(pz*.125)
        if(ci!==lastCi||cj!==lastCj){
          lastCi=ci;lastCj=cj
          near=ci>=-128&&ci<=127&&cj>=-128&&cj<=127?grid[((ci+128)<<8)|(cj+128)]:space.near(px,pz)
        }
      }else near=space.near(px,pz)
      const ground=land.height(px,pz),y=near?levelIn(near,ground,px,pz,last):ground
      if(!(y>-.42)||i>1&&last-y>1.5)return false
      if(near&&blockedList(near,px,pz,y,.292,1.57,false))return false
      last=y
    }
    return level===undefined||abs(last-level)<1.2
  }

  const width=69,size=width*width,half=34,cell=.56
  const costs=new Float32Array(size),prev=new Int32Array(size),priority=new Float32Array(size)
  const closedStamp=new Uint32Array(size),openStamp=new Uint32Array(size),passStamp=new Uint32Array(size)
  const levels=new Float32Array(size),failed=new Float32Array(size)
  const heap=new Int32Array(size),heapPos=new Int32Array(size)
  const dirOff=[-1,1,width,-width,-width-1,-width+1,width+1,width-1]
  const dirX=[-1,1,0,0,-1,1,1,-1]
  const dirZ=[0,0,1,-1,-1,-1,1,1]
  const dirCost=[1,1,1,1,1.414,1.414,1.414,1.414]
  let stamp=0

  function route(a,x,z,level){
    const ox=a.x-half*cell,oz=a.z-half*cell
    const gx=(x-ox)/cell,gz=(z-oz)/cell
    const start=half*width+half
    if(++stamp>=0x3ffffffe){
      closedStamp.fill(0);openStamp.fill(0);passStamp.fill(0);stamp=1
    }
    const st=stamp,passOk=st*2,passNo=passOk+1
    let heapLen=1
    heap[0]=start;heapPos[start]=0
    openStamp[start]=st;costs[start]=0;priority[start]=0;levels[start]=a.y
    // Standing right below the target is not the same as reaching it.
    const apart=i=>level===undefined?0:1.8*Math.max(0,abs(levels[i]-level)-1)
    let best=start,bestH=sqrt((gx-half)*(gx-half)+(gz-half)*(gz-half))+apart(start)

    const siftUp=pos=>{
      const node=heap[pos],p=priority[node]
      while(pos>0){
        const par=(pos-1)>>1,parNode=heap[par]
        if(priority[parNode]<=p)break
        heap[pos]=parNode;heapPos[parNode]=pos;pos=par
      }
      heap[pos]=node;heapPos[node]=pos
    }
    const popMin=()=>{
      const top=heap[0],last=heap[--heapLen]
      if(heapLen>0){
        const p=priority[last]
        let pos=0
        while(true){
          let child=(pos<<1)+1
          if(child>=heapLen)break
          const right=child+1
          if(right<heapLen&&priority[heap[right]]<priority[heap[child]])child=right
          const cNode=heap[child]
          if(p<=priority[cNode])break
          heap[pos]=cNode;heapPos[cNode]=pos;pos=child
        }
        heap[pos]=last;heapPos[last]=pos
      }
      return top
    }

    for(let it=0;it<570&&heapLen>0;it++){
      const current=popMin()
      closedStamp[current]=st
      const ix=current%width,iz=(current-ix)/width
      const hCur=sqrt((gx-ix)*(gx-ix)+(gz-iz)*(gz-iz))+apart(current)
      if(hCur<bestH){best=current;bestH=hCur}
      if(bestH<.83)break
      if(ix<=0||ix>=width-1||iz<=0||iz>=width-1)continue
      const from=levels[current],curG=costs[current],cx=ox+cell*ix,cz=oz+cell*iz
      for(let d=0;d<8;d++){
        const i=current+dirOff[d]
        if(closedStamp[i]===st)continue
        const g=curG+dirCost[d]
        const wasOpen=openStamp[i]===st
        if(wasOpen&&costs[i]<=g)continue
        const nix=ix+dirX[d],niz=iz+dirZ[d]
        const px=ox+cell*nix,pz=oz+cell*niz
        // A cell can be shut from below and open from the deck beside it, so
        // a failure only counts for the level it was tried from.
        const ps=passStamp[i]
        if(ps===passNo&&abs(failed[i]-from)<.3)continue
        if(ps!==passOk||abs(levels[i]-from)>.3){
          const y=stand(px,pz,from)
          if(!(y>-1)||from-y>1.5){passStamp[i]=passNo;failed[i]=from;continue}
          passStamp[i]=passOk;levels[i]=y
        }
        if(d>=4&&!pass((px+cx)*.5,(pz+cz)*.5,false,from))continue
        costs[i]=g
        const hx=gx-nix,hz=gz-niz
        priority[i]=g+1.24*sqrt(hx*hx+hz*hz)
        prev[i]=current
        if(wasOpen){
          siftUp(heapPos[i])
        }else{
          openStamp[i]=st
          heap[heapLen]=i;heapPos[i]=heapLen
          siftUp(heapLen++)
        }
      }
    }
    const path=[]
    for(let i=best;i!==start;i=prev[i]){
      const ix=i%width,iz=(i-ix)/width
      path.push({x:ox+ix*cell,z:oz+iz*cell})
    }
    return path
  }
  return {blocked,pass,clear,route}
}

const buildingIndex=new WeakMap(),doorIndex=new WeakMap()
function getBuildingGrid(buildings){
  let entry=buildingIndex.get(buildings)
  if(entry&&entry.len===buildings.length)return entry.cells
  const cells=new Map()
  for(let k=0;k<buildings.length;k++){
    const o=buildings[k]
    const i0=floor((o.x-o.halfX)/16),i1=floor((o.x+o.halfX)/16)
    const j0=floor((o.z-o.halfZ)/16),j1=floor((o.z+o.halfZ)/16)
    for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
      const key=i*4096+j
      let list=cells.get(key)
      if(!list){list=[];cells.set(key,list)}
      list.push(o)
    }
  }
  buildingIndex.set(buildings,{len:buildings.length,cells})
  return cells
}
function getDoorGrid(doors){
  let entry=doorIndex.get(doors)
  if(entry&&entry.len===doors.length)return entry.cells
  const cells=new Map()
  for(let k=0;k<doors.length;k++){
    const d=doors[k]
    const i0=floor((d.x-5)/16),i1=floor((d.x+5)/16)
    const j0=floor((d.z-5)/16),j1=floor((d.z+5)/16)
    for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
      const key=i*4096+j
      let list=cells.get(key)
      if(!list){list=[];cells.set(key,list)}
      list.push(d)
    }
  }
  doorIndex.set(doors,{len:doors.length,cells})
  return cells
}

function roomAt(space,s,px,pz){
  if(s.base&&!s.base.built&&abs(px-s.base.x)<=s.base.halfX&&abs(pz-s.base.z)<=s.base.halfZ)return s.base
  // Overhanging roofs cover porches. The building footprint is the
  // authoritative room boundary whenever shelters have been loaded.
  const buildings=s.shelters?.buildings
  if(buildings){
    const list=buildings.length>8?getBuildingGrid(buildings).get(floor(px/16)*4096+floor(pz/16)):buildings
    if(!list)return undefined
    for(let i=0;i<list.length;i++){
      const o=list[i]
      if(abs(px-o.x)<=o.halfX&&abs(pz-o.z)<=o.halfZ)return o
    }
    return undefined
  }
  const near=space.near(px,pz)
  if(!near)return undefined
  for(let i=0;i<near.length;i++){
    const o=near[i]
    if(o.roofOnly&&!o.deck&&abs(px-o.x)<=o.halfX&&abs(pz-o.z)<=o.halfZ)return o
  }
  return undefined
}

// Closed entries are approached from the near side of their threshold.
// Select the room boundary that actually separates pursuer and target,
// leaving doors on unrelated buildings untouched.
export function threshold(space,a,s,x,z,level=s.y-1.68,ramp=null){
  if(s.build?.size){
    const target=breachTarget(a,s.build.pieces,x,z,level,ramp)
    if(target)return target
  }
  const from=roomAt(space,s,a.x,a.z),to=roomAt(space,s,x,z)
  if(from&&from===to)return null
  const base=s.base
  const atBase=base&&(to===base||!base.halfX&&hypot(x-base.x,z-base.z)<7)
  const room=from??to
  const entry=!from&&atBase?base:room
  const allDoors=entry?.doors??(entry?.door?[entry.door]:s.doors??s.settlements?.doors)
  if(!allDoors?.length)return null
  const doors=(!room&&!atBase&&allDoors.length>8)
    ?getDoorGrid(allDoors).get(floor(a.x/16)*4096+floor(a.z/16))
    :allDoors
  if(!doors?.length)return null
  let best=null,score=Infinity
  const u=x-a.x,v=z-a.z,uvLen2=u*u+v*v||1
  for(let k=0;k<doors.length;k++){
    const door=doors[k]
    if(room&&!entry?.doors&&!entry?.door){
      if(abs(door.x-room.x)>room.halfX+1||abs(door.z-room.z)>room.halfZ+1)continue
    }
    const dx=door.x-a.x,dz=door.z-a.z
    if(!room&&!atBase){
      // A freestanding closed gate can also interrupt an otherwise direct
      // route. Only engage it if it lies on the segment to the player.
      if(door.open||abs(dx)>5||abs(dz)>5||dx*dx+dz*dz>25)continue
      const t=(dx*u+dz*v)/uvLen2
      if(t<=0||t>=1)continue
      const ex=dx-t*u,ez=dz-t*v,hw=(door.width??1.4)*.5
      if(ex*ex+ez*ez>hw*hw)continue
    }
    const d=sqrt(dx*dx+dz*dz)
    const priority=d+(door.open?0:2.4)
    if(priority>=score)continue
    const nx=door.nx??0,nz=door.nz??1
    // Facade normals point outside. An occupant trapped by a door closed
    // behind the player must first reach the inside of the jamb, even when
    // the player has already run around to the back of the building.
    const sign=from?-1:to?1:Math.sign((door.x-x)*nx+(door.z-z)*nz)||Math.sign(-dx*nx-dz*nz)||1
    // Once centered, commit through the opening. Testing distance to
    // only the approach point sends the character back halfway through.
    const lateral=abs(dx*nz-dz*nx)
    const aligned=(dx*nx+dz*nz)*sign>=-1.13&&lateral<(door.width??1.3)*.5-.324
    const distance=door.open&&aligned?-.77:.82
    best={door,x:door.x+sign*nx*distance,z:door.z+sign*nz*distance}
    score=priority
  }
  return best
}

// Attack the barrier separating the two points. For a sealed perimeter
// prefer the entry on this side to the adjacent wall. If the only way up
// is a ladder, break a load path to the target's platform.
export function breachTarget(a,pieces,x,z,level,ramp){
  let edge=null,entry=null,post=null,best=Infinity,doorCost=Infinity,loadCost=Infinity
  const elevated=level>a.y+1.62&&!ramp
  for(const p of pieces.values()){
    if(!p.built||abs(x-p.x)>18||abs(z-p.z)>18)continue
    const dx=a.x-p.x,dz=a.z-p.z
    if(elevated&&p.ground&&(p.kind==='pillar'||p.kind==='foundation')&&p.y<level+.1){
      const offset=hypot(x-p.x,z-p.z),value=offset*2+hypot(dx,dz)
      if(offset<=5&&value<loadCost){
        loadCost=value
        const r=hypot(dx,dz)||1
        post={door:p,x:p.x+.77*dx/r,z:p.z+.77*dz/r}
      }
    }
    if(p.type!=='WALL'||a.y>p.y+p.h-.1||a.y<p.y-1.1)continue
    const from=dx*p.nx+dz*p.nz,to=(x-p.x)*p.nx+(z-p.z)*p.nz
    if(from*to>0||abs(from-to)<.01)continue
    const t=from/(from-to)
    const u=(dx+(x-a.x)*t)*p.nz-(dz+(z-a.z)*t)*p.nx
    const sign=from<0?-1:1,w=p.kind==='gate'?3:1.5
    const dist=hypot(dx,dz)
    const isEntry=p.kind==='door'||p.kind==='gate'
    if(isEntry&&abs(u)<w+2.98&&dist<doorCost){
      const d=p.kind==='door'?p.door:p
      const pass=d.open&&dist<1.16?-.8:.81
      entry={door:d,x:p.x+sign*p.nx*pass,z:p.z+sign*p.nz*pass}
      doorCost=dist
    }
    if(abs(u)>w+.25||dist>=best||isEntry&&p.open)continue
    const v=max(-w+.36,min(w-.36,u))
    const r=p.kind==='spikes'?.68:.74
    best=dist
    edge={door:p.kind==='door'?p.door:p,x:p.x+sign*p.nx*r+p.nz*v,z:p.z+sign*p.nz*r-p.nx*v}
  }
  if(entry&&doorCost<=best+3.5)return entry
  return edge??post
}


