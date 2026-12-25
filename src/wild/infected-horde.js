import {rng,clamp,road} from './land.js'
import {floorAt} from './footing.js'
import {mineDepthAt} from './world-content.js'

const {hypot,sin,cos,abs,min,max,floor,sqrt,round,imul}=Math

// ---- Variants ----
// Their order is part of the co-op packet. New ones go at the end.
export const ROLES=Object.freeze(['standard','stalker','brute','howler'])
const bodies={standard:[100,.96,.1],stalker:[90,.94,.06],brute:[240,1.18,.08],howler:[80,.93,.06]}
// Size comes from a body's own draws, so a role can change without a new one.
export function castRole(a,role,classic=false){
  const [health,least,span]=bodies[role]??bodies.standard
  a.role=bodies[role]?role:'standard';a.maxHealth=health
  a.scale=classic?.952+.102*(a.frame??.5):least+span*((role==='brute'?a.seed:a.frame)??.5)
}
// A brute shrugs off anything light. Whether a hit stops it has to come out
// the same for the host and for the guest who fired.
export const flinches=(a,hit,amount)=>a.role!=='brute'||amount>=65||amount>=a.health||a.stagger>0||
  !!(hit.head||hit.heavy||hit.counter||hit.stagger||hit.collision)||hit.weapon==='shotgun'||hit.weapon==='scout'

// Who lives where. Brutes keep to the towns and checkpoints, howlers to the
// verges and stalkers to the trees.
const settled={city:3,town:3,village:3,camp:4,ridge:1.2,forest:.25}
const shares=[
  ['brute',.1,a=>settled[a.zone]??1],
  ['howler',.08,a=>{const edge=road(a.valleyX,a.valleyZ);return edge>-20&&edge<6?a.zone==='forest'?1.6:4:.5}],
  ['stalker',.14,a=>a.zone==='forest'||a.zone==='ridge'||a.zone==='camp'?3:.7]
]
// The deep end of the Drift Mine, by the level of each floor.
const dens=[
  {role:'stalker',x:292.5,z:-288.5,y:1.4},{role:'stalker',x:283,z:-299,y:.65},
  {role:'stalker',x:286.5,z:-310,y:1.4},{role:'stalker',x:293,z:-316,y:1.4},
  {role:'brute',x:288.5,z:-322.5,y:1.4}
]
export const inMine=(x,z)=>x>276.5&&x<299.5&&z<-267&&z>-334.5
export const underground=p=>(p.mineDepth??mineDepthAt(p.x,p.y,p.z))>.25

// Schedule pressure in survival time. Every actor retains its original slot
// in the animation palette. Only recycle live actors beyond all draw ranges.
export function population(actors,nav,activate,emit,eco,land){
  const horde={}
  let random,clock,checkAt,nextRoamer,regroup,eyes=[],site=null,siteDoors=null,raidable=true
  function reset(){
    random=rng(1577819);clock=checkAt=regroup=0;nextRoamer=29
    site=siteDoors=null;raidable=true
    Object.assign(horde,{wave:0,nextAt:eco&&!eco.classic?eco.nextMigrationAt:60,active:false,count:0,pressure:0})
  }
  // Hand out the parts. The same valley always gets the same cast, and a
  // classic one is made up of ordinary residents only.
  function chance(id,salt){
    let v=(imul(id+1,0x9e3779b1)^imul(salt+31,0x5bd1e995))>>>0
    v=imul(v^(v>>>15),0x85ebca6b);v=imul(v^(v>>>13),0xc2b2ae35)
    return (((v^(v>>>16))>>>0)+.5)/4294967296
  }
  // Somewhere to stand at the level of that floor, or null if it isn't there.
  function burrow(den){
    for(let i=0;i<24;i++){
      const r=i*.11,x=den.x+sin(i*2.4)*r,z=den.z+cos(i*2.4)*r,y=floorAt(land,x,z,den.y)
      if(abs(y-den.y)<.6&&nav.pass(x,z,false,y))return {x,z,y}
    }
    return null
  }
  // Returns those who have moved house, for the caller to put there.
  function cast(){
    const smart=!!eco&&!eco.classic,moved=[]
    const deep=smart&&!!land&&floorAt(land,dens[0].x,dens[0].z,1.8)>.2
    const cabins=actors.filter(a=>a.zone==='forest')
    for(const a of actors){
      a.valleyX??=a.startX;a.valleyZ??=a.startZ
      a.subterranean??=false;a.part='standard'
    }
    for(const [i,den] of dens.entries()){
      // Thin out the lone cabins evenly instead of emptying one district.
      const a=cabins[floor((i+.5)*cabins.length/dens.length)]
      if(!a)continue
      const at=deep?burrow(den):null
      if(at){
        Object.assign(a,{startX:at.x,startZ:at.z,startY:at.y,subterranean:true,part:den.role})
        moved.push(a)
      }else if(a.subterranean){
        Object.assign(a,{startX:a.valleyX,startZ:a.valleyZ,startY:undefined,subterranean:false})
        moved.push(a)
      }
    }
    if(!smart)return moved
    // The first two residents stay ordinary. Scripted scenes borrow them.
    const free=actors.filter(a=>!a.subterranean&&a.id>1),n=actors.reduce((k,a)=>k+!a.subterranean,0)
    shares.forEach(([role,share,weight],salt)=>{
      free.filter(a=>a.part==='standard').map(a=>({a,rank:chance(a.id,salt)**(1/weight(a))}))
        .sort((p,q)=>q.rank-p.rank).slice(0,round(n*share)).forEach(({a})=>{a.part=role})
    })
    return moved
  }
  const settle=a=>activate(a,a.startX,a.startZ,a.startY)
  // Below ground there is nowhere to look away to, so keep a good distance.
  const alone=(x,z)=>eyes.every(e=>(e.x-x)**2+(e.z-z)**2>3600)
  function setMode(time){
    clock=checkAt=regroup=time;nextRoamer=time+29
    site=siteDoors=null;raidable=true
    Object.assign(horde,{wave:0,nextAt:eco.classic?eco.nextWaveAt(time):eco.nextMigrationAt,active:false,count:0,pressure:0})
  }

  // Nobody in the squad may see a body appear or vanish.
  function hidden(x,z){
    for(let i=0;i<eyes.length;i++)if(!unseen(eyes[i],x,z))return false
    return true
  }
  function remote(x,z){
    for(let i=0;i<eyes.length;i++){
      const dx=x-eyes[i].x,dz=z-eyes[i].z
      if(dx*dx+dz*dz<=27225)return false
    }
    return true
  }
  function unseen(s,x,z){
    const dx=x-s.x,dz=z-s.z,d2=dx*dx+dz*dz
    if(d2>27225)return true
    if(d2<324)return false
    const d=sqrt(d2)
    // Stay behind the player even at ultra-wide FOV. Avoid the rear-facing
    // image as well when a driver can see the wing mirrors.
    const yaw=s.yaw??0
    const front=-(dx*sin(yaw)+dz*cos(yaw))/d
    if(front>=-.17)return false
    if(!s.vehicle)return true
    const rear=(dx*sin(s.vehicle.yaw)+dz*cos(s.vehicle.yaw))/d
    return rear<.55
  }
  function place(x,z,spread=4){
    for(let i=0;i<22;i++){
      const a=random()*Math.PI*2,r=random()*spread
      const px=x+r*sin(a),pz=z+r*cos(a)
      if(!hidden(px,pz)||!nav.pass(px,pz,true))continue
      let crowded=false
      for(let j=0;j<actors.length;j++){
        const o=actors[j]
        if(!o.alive)continue
        const ox=o.x-px,oz=o.z-pz
        if(ox*ox+oz*oz<1.23){crowded=true;break}
      }
      if(crowded)continue
      return {x:px,z:pz}
    }
  }
  function center(s,target){
    const back=(s.yaw??0)+(s.vehicle?(random()<.5?1:-1)*1.25:random()*1.8-.9)
    for(let i=0;i<18;i++){
      const a=back+(i?random()*6.28:0),d=28+random()*14
      const p=place(target.x+sin(a)*d,target.z+cos(a)*d,i?8:4)
      if(p)return p
    }
    // At a cliff or water border there may be no land behind the player.
    // Approach from beyond the farthest visible distance instead.
    for(let i=0;i<12;i++){
      const a=target===s?random()*6.28:Math.atan2(target.x-s.x,target.z-s.z)+(random()-.5)*.81
      const p=place(s,s.x+sin(a)*181,s.z+cos(a)*181,10)
      if(p)return p
    }
  }
  function gather(s,target,count,wave,base){
    const hub=center(s,target)
    if(!hub)return 0
    let size=0
    const first=floor(random()*actors.length)
    for(let i=0;i<actors.length&&size<count;i++){
      const a=actors[(i+first)%actors.length]
      if(!a.alive||a.huntUntil>clock||a.drawn)continue
      if(!remote(a.x,a.z))continue
      const p=size?place(hub.x,hub.z,3+count*.64):hub
      if(!p)continue
      activate(a,p.x,p.z)
      a.huntUntil=clock+(wave?99:44)
      a.wave=wave;a.siege=base
      a.pursuit=true;a.alert=9;a.perceive=0
      a.targetX=target.x;a.targetZ=target.z
      a.yaw=Math.atan2(target.x-p.x,target.z-p.z)
      size++
    }
    // When the player holds out in a densely occupied area, add local
    // wanderers to the pursuit in place. Never move a visible actor.
    if(!base&&wave&&size<count)for(let i=0;i<actors.length;i++){
      const a=actors[i]
      if(!a.alive||a.huntUntil>clock)continue
      const dx=a.x-s.x,dz=a.z-s.z
      if(dx*dx+dz*dz>27225)continue
      a.wave=wave;a.siege=false;a.huntUntil=clock+99
      a.pursuit=true;a.alert=9;a.perceive=0
      if(++size===count)break
    }
    return size
  }

  // ---- Migrations ----
  // Shut, whole and boarded all round. No light gets out of such a room.
  const sealed=b=>b.shuttered??(!!b.doors?.length&&b.doors.every(d=>!d.open&&!d.broken&&d.boards>0))
  // The squad's base as a passing pack finds it.
  function survey(s){
    const b=s.base,lit=s.build?.activeEmitters?.(),near=p=>hypot(p.x-b.x,p.z-b.z)<18
    if(!b){site=siteDoors=null;return []}
    siteDoors=b.doors
    site={id:b.id??null,x:b.x,z:b.z,halfX:b.halfX,halfZ:b.halfZ,shuttered:sealed(b),stove:!!s.stoves?.get(b.id)?.lit,
      generator:!!lit?.generators.some(near),exteriorFire:!!lit?.fires.some(near)}
    return [site]
  }
  // Nobody loses a base they are not at, unless it gives itself away.
  const mayBreak=door=>raidable||!siteDoors?.includes(door)
  function enlist(pack,members){
    const taken=new Set(members.map(a=>a.migrant)),first=floor(random()*actors.length)
    let left=min(4,pack.strength-members.length)
    for(let i=0;i<pack.size&&left>0;i++){
      const m=!taken.has(i)&&eco.marchTarget(i)
      if(!m)continue
      // From the far side of the valley, never out of anybody's sight.
      let a=null
      for(let k=0;k<actors.length&&!a;k++){
        const o=actors[(first+k)%actors.length]
        if(o.alive&&o.migrant==null&&!o.subterranean&&!(o.alert>0)&&!o.drawn&&remote(o.x,o.z))a=o
      }
      const p=a&&place(m.x,m.z,3)
      if(!p)return
      activate(a,p.x,p.z)
      a.migrant=i;a.yaw=Math.atan2(m.x-p.x,m.z-p.z)
      a.targetX=m.x;a.targetZ=m.z;a.alert=1;a.pursuit=true
      members.push(a);left--
    }
  }
  function migrate(s,prey){
    const bases=survey(s),relays=s.worldContent?.projects.outpostRelays.relays
    const pack=eco.update(clock,{weather:s.weather,players:prey,bases,...relays&&{relays:Object.values(relays)}})
    raidable=!site||eco.canRaid(site)
    let returned=false
    const members=[]
    for(let i=0;i<actors.length;i++){
      const a=actors[i]
      if(!a.alive){
        // The fallen stay down until their district has had its quiet days.
        if(a.deadFor<55||!eco.canRespawnAt(a.startX,a.startZ)||!hidden(a.x,a.z))continue
        if(a.subterranean){
          if(!alone(a.startX,a.startZ))continue
          settle(a);eco.recordReturn(a.startX,a.startZ);returned=true
          continue
        }
        const p=place(a.startX,a.startZ,6)
        if(!p)continue
        activate(a,p.x,p.z);eco.recordReturn(a.startX,a.startZ)
        returned=true
      }else if(a.migrant!=null){
        if(eco.marchTarget(a.migrant))members.push(a)
        else{a.migrant=null;a.homeX=a.x;a.homeZ=a.z}
      }else if(a.subterranean){
        if(!(a.alert>0)&&!a.drawn&&(a.x-a.startX)**2+(a.z-a.startZ)**2>64&&alone(a.x,a.z)&&alone(a.startX,a.startZ))settle(a)
      }else if(!(a.alert>0)&&!a.drawn&&(a.x-a.startX)**2+(a.z-a.startZ)**2>3600&&remote(a.x,a.z)){
        // Lured a long way off, or left behind by a pack. Walk home unseen.
        const p=place(a.startX,a.startZ,6)
        if(p)activate(a,p.x,p.z)
      }
    }
    if(returned)s.recount?.()
    if(pack?.phase==='transit'&&members.length<pack.strength)enlist(pack,members)
    horde.wave=pack?.number??horde.wave
    horde.nextAt=eco.nextMigrationAt
    horde.count=members.length
    horde.active=pack?.phase==='transit'
    horde.pressure=0
  }

  // `prey` are the players who can be hunted, `watching` everyone who might
  // notice a body being moved. Alone, both are just the player.
  function update(s,time,prey=[s],watching=prey){
    clock=time
    if(eco&&!eco.classic){
      if(clock<checkAt&&checkAt-clock<1)return
      checkAt=clock+.2;eyes=watching
      migrate(s,prey)
      return
    }
    if(clock<checkAt||!prey.length)return
    checkAt=clock+.2
    eyes=watching
    const pick=()=>prey.length>1?prey[floor(random()*prey.length)]:prey[0]
    const pressure=horde.pressure=clamp(clock/630)
    let returned=false
    for(let i=0;i<actors.length;i++){
      const a=actors[i]
      if(!a.alive){
        // Keep a fallen body in sight instead of making it vanish when a
        // reinforcement arrives. The fading period caps corpse lifetime.
        const wait=30-12*pressure+10*a.seed
        if(a.deadFor<wait||a.deadFor<55&&!hidden(a.x,a.z))continue
        let spawn=place(a.startX,a.startZ,6)
        for(let j=0;!spawn&&j<6;j++){
          const another=actors[floor(random()*actors.length)]
          spawn=place(another.startX,another.startZ,7)
        }
        if(!spawn)continue
        activate(a,spawn.x,spawn.z)
        returned=true
      }else if(a.huntUntil>clock&&!a.siege&&clock>=regroup&&!a.drawn&&remote(a.x,a.z)){
        const lead=prey.includes(a.prey)?a.prey:pick()
        if(!lead.vehicle||abs(lead.vehicle.speed)<6){
          // A long drive can leave the pursuing group well outside the world
          // being drawn. Regroup stragglers individually while out of sight.
          const p=center(lead,lead)
          if(p){
            const {wave,huntUntil,health}=a
            activate(a,p.x,p.z)
            a.wave=wave;a.huntUntil=huntUntil;a.health=health
            a.pursuit=true;a.alert=9;a.perceive=0
            regroup=clock+1.81
          }
        }
      }
    }
    if(returned)s.recount?.()
    if(clock>=horde.nextAt){
      const wave=horde.wave+1
      // A squad draws a bigger crowd, which splits up between its members.
      const n=min(14,4+floor((wave-1)*.88))+(prey.length-1)*(2+min(2,floor(wave/3)))
      const away=s.base&&prey.every(p=>(s.base.x-p.x)**2+(s.base.z-p.z)**2>576)
      const assault=away?max(1,floor(n*.28)):0,lead=pick()
      let nearby=0,left=n-assault
      prey.forEach((_,i)=>{
        const p=prey[(prey.indexOf(lead)+i)%prey.length],share=Math.ceil(left/(prey.length-i))
        const count=gather(p,p,share,wave,false)
        nearby+=count;left-=count
      })
      const besieging=assault?gather(lead,s.base,assault,wave,true):0
      if(nearby+besieging>0){
        horde.wave=wave;horde.nextAt=clock+max(38,85-47*pressure)
        emit('horde',{wave,count:nearby+besieging,x:lead.x,y:lead.y,z:lead.z})
      }else horde.nextAt=clock+2
    }else if(clock>=nextRoamer&&horde.nextAt-clock>12){
      const p=pick()
      gather(p,p,1+floor(random()*(1+2*pressure)),0,false)
      nextRoamer=clock+28-16*pressure+random()*4
    }
    let count=0
    for(let i=0;i<actors.length;i++){
      const a=actors[i]
      if(a.alive&&a.wave>0&&a.huntUntil>clock)count++
    }
    horde.count=count
    horde.active=count>0
  }
  return {horde,update,reset,setMode,sealed,mayBreak,cast}
}
