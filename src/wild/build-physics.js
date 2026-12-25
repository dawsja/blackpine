import {Group} from 'three'
import {hingedDoor} from './urban-doors.js'
import {clamp} from './land.js'
import {key,isRamp,story} from './build-grid.js'
const {abs,hypot,max,min,cos,sin}=Math

export function roofAt(p,x,z){
  const u=(x-p.x)*p.nz-(z-p.z)*p.nx,v=(x-p.x)*p.nx+(z-p.z)*p.nz
  if(isRamp(p))return p.y+story*clamp(.5-v/3)
  const rise=p.kind==='gable'?1-abs(u)/1.5:p.kind==='shed'?.5-v/3:p.kind==='corner'?.5-max(u,v)/3:0
  return p.y+.13+1.4*clamp(rise)
}
export function removePhysics(s,p){
  if(p.solids)for(const o of p.solids)s.space.remove(o)
  p.solids=null
  if(p.door){
    p.door.dispose()
    s.ballistics?.remove?.(p.frame)
    p.frame.removeFromParent()
    for(const child of p.frame.children)if(child!==p.door.group)child.geometry?.dispose()
    p.frame=p.door=null
  }
  if(p.link){
    const a=s.space.passages.built
    a.splice(a.indexOf(p.link),1);p.link=null
  }
}

export function install(s,p,scene){
  const {x,y,z,kind,type,nx,nz,q,h,open}=p
  const surface=p.tier===3?'metal':'wood'
  p.solids=[]
  // Dimensions below are in the same local basis as masonry.place().
  function box(u,b,v,w,height,d,deck=false,slope=false){
    const halfX=(nx?d:w)/2,halfZ=(nx?w:d)/2
    const o={x:x+nz*u+nx*v,z:z-nx*u+nz*v,y:y+b,h:height,halfX,halfZ,r:hypot(halfX,halfZ),
      deck,roofOnly:deck,noRoof:!deck,build:p,surface}
    if(slope)o.roofAt=(a,c)=>roofAt(p,a,c)
    s.space.add(o);p.solids.push(o)
  }
  if(type==='FLOOR'){
    const slab=(u,v,w,d)=>box(u,-.16,v,w,.16,d,true)
    if(kind==='hatch'&&open){
      for(const side of [-1,1])slab(1.045*side,0,.91,3)
      slab(0,-.695,1.18,1.61);slab(0,1.475,1.18,.05)
    }else slab(0,0,3,3)
    if(kind==='foundation')for(const u of [-1.3,1.3])for(const v of [-1.3,1.3]){
      const bottom=s.land.height(x+nz*u+nx*v,z-nx*u+nz*v)-y
      if(bottom<-.2)box(u,bottom,v,.17,-bottom-.16,.17)
    }
  }else if(type==='ROOF'||isRamp(p)){
    box(0,-.16,0,3,p.h+.16,3,true,true)
    if(isRamp(p)){
      // Kept separate from the static harbor graph. Even a large settlement
      // cannot exhaust the bit mask used by the old waterfront routes.
      const map=s.space.passages??={links:[],zoneAt:()=>null}
      const end=(v,b)=>({x:x+nx*v,y:y+b,z:z+nz*v})
      p.link={a:end(1.46,0),b:end(-1.46,story),piece:p}
      ;(map.built??=[]).push(p.link)
    }
  }else if(kind==='door'){
    for(const i of [-1,1])box(i*1.0675,0,0,.865,story,.24)
    box(0,2.28,0,1.27,.52,.22)
    const frame=p.frame=new Group()
    scene?.add(frame)
    const door=p.door=hingedDoor(frame,s.space,s.settlements?.mat,{x,y,z,q,kind:p.tier===3?'dock':'home'})
    Object.assign(door,{build:p,boards:p.boards??0,integrity:p.integrity??60,broken:p.integrity===0})
    door.setOpen(open?p.side||1:0)
    door.barricade(door.boards)
    frame.traverse(o=>{o.userData.build=p})
    s.ballistics?.add?.(frame,surface)
  }else if(kind==='window'&&open){
    for(const i of [-1,1])box(i*1.15,0,0,.7,story,.22)
    box(0,0,0,1.6,1,.22);box(0,2.1,0,1.6,.7,.22)
  }else if(kind==='gate'&&open){
    for(const i of [-1,1])box(i*2.82,0,1.35,.24,h,2.98)
  }else if(kind==='pillar'){
    const b=p.ground?min(0,s.land.height(x,z)-y):0
    box(0,b,0,.28,h-b,.28)
  }else if(kind!=='ladder'){
    box(0,0,0,(nx?p.halfZ:p.halfX)*2,h,(nx?p.halfX:p.halfZ)*2)
  }
}

// The opening faces the inside face of the wall, opposite the ladder normal.
export function landing(p,slots){
  const above=slots.get(key(p.gx,p.gy+4,p.gz,'FLOOR'))
  const outside=slots.get(key(p.gx-p.nx,p.gy+4,p.gz-p.nz,'FLOOR'))
  if(above?.built)return {deck:above,hatch:above.kind==='hatch'&&(above.q+2)%4===p.q,exit:1.91}
  if(outside?.built)return {deck:outside,exit:-.65}
  return {exit:.73}
}
const along=(s,p)=>(s.x-p.x)*p.nx+(s.z-p.z)*p.nz
export function nearLadder(s,p){
  const dist=along(s,p),dy=s.y-p.y-1.68
  return abs((s.x-p.x)*p.nz-(s.z-p.z)*p.nx)<.66&&dist>-.11&&dist<1.32&&dy>-.92&&dy<3.14
}
export function mount(s,p){
  if(!p?.built||p.kind!=='ladder'||s.logs||s.swimming||s.down)return false
  const yaw=Math.atan2(p.nx,p.nz)
  const height=clamp(s.y-1.68-p.y,0,story)
  s.ladder={id:p.id,yaw,height,cycle:height/.3,start:s.time}
  Object.assign(s,{yaw,grounded:false,vy:0,vx:0,vz:0,reload:-1,trigger:false,tap:false,stab:false,
    ads:false,strike:false,aim:0,crouch:0,sprint:0,inspect:0,move:0,lean:0,roll:0})
  s.build.active=false
  s.emit('rung',p)
  return true
}
export function release(s,jump=false){
  const l=s.ladder
  if(!l)return
  s.ladder=null;s.railAfter=s.time+.52;s.grounded=false;s.vy=jump?3.5:0
  if(jump){s.vx=sin(l.yaw)*3.8;s.vz=cos(l.yaw)*3.8}
}
export function climbStep(s,dt){
  const l=s.ladder,p=s.build.pieces.get(l.id)
  if(!p?.built){release(s);return}
  const dir=s.keys.has('KeyW')-s.keys.has('KeyS')
  const {deck,hatch,exit}=landing(p,s.build.slots)
  const blocked=deck&&(!hatch&&exit>0||hatch&&!deck.open)
  let height=l.height
  if(!l.out){
    const limit=blocked?story-1.68-.16-.14:story
    height=clamp(height+dir*dt*2.4,0,limit)
    if(height===limit&&dir>0&&blocked&&s.time>s.messageEnd)s.tell(hatch?'Open hatch to climb through':'Solid floor overhead',1)
    if(dir>0&&height===story)l.out=s.time
    if(dir<0&&height===0){release(s);return}
    if(Math.floor(l.cycle)!==Math.floor(height/.3))s.emit('rung',p)
    l.height=height;l.cycle=height/.3
  }
  const t=l.out?clamp((s.time-l.out)/.39):0
  const v=.48+(exit-.48)*t*t*(3-2*t)
  const follow=1-Math.exp(-dt*23)
  s.x+=(p.x+v*p.nx-s.x)*follow;s.z+=(p.z+v*p.nz-s.z)*follow
  s.y+=(p.y+height+1.68+.092*sin(Math.PI*t)-s.y)*follow
  if(t>=1){
    // Facing the ladder at an interior landing points back into the hole.
    // A held climb command ends at the lip, before walking resumes.
    if(hatch)s.keys.delete('KeyW')
    release(s);s.y=p.y+story+1.68;s.grounded=!!deck
  }
}
