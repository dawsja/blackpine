import * as T from 'three'
import {rng,posts,cabins,clamp,smooth} from './land.js'
import {variants} from './infected-model.js'
import {rig,makeTrace} from './infected-rig.js'
import {beginFall,advanceFall} from './infected-fall.js'
import {infectedFX} from './infected-fx.js'
import {createBloodSpray} from './blood-spray.js'
import {floorAt,passage} from './footing.js'
import {navigation,threshold} from './infected-nav.js'
import {population,castRole,flinches,underground,inMine} from './infected-horde.js'
import {advanceGait} from './infected-gait.js'
import {createLink,packHit} from './infected-link.js'
import {seats} from './seats.js'
import {createEcology,dayPhase,zoneAt} from './ecology.js'

const {sin,cos,hypot,atan2,abs,PI,min,max,sqrt}=Math
const stepSize=1/60
// Stands in for the hunted player while a whole squad is out of reach.
const nobody={x:1e6,y:0,z:1e6,yaw:0,sprint:0,crouch:0,vehicle:null}
const tmpNormal=new T.Vector3()
const turned=a=>atan2(sin(a),cos(a))

// ---- Tactics, in a survival run only ----
// Metres, seconds and radians. `wings` are the places beside the leader of a
// pack, in the order in which they are filled.
const degree=PI/180,wings=[42,-42,65,-65].map(n=>n*degree)
const howlTime=1.35,howlRest=18,rallyRange=78
const sweepTime=4.5,sweepAngle=1.1,shoveTime=.28,shoveSpeed=3.8
const dread=5.5,curiosity=11
// Everything a body is in the middle of. Clean for each life and each mode.
const calm=()=>({stagger:0,pushX:0,pushZ:0,pushFor:0,shriek:0,howl:0,howled:false,howlAt:0,skirtUntil:0,
  stalking:false,crouched:0,stalkFor:0,blindFor:0,watched:false,freeze:0,freezeAt:0,duck:false,ambush:0,prowlAt:0,
  hesitate:0,hesitateAt:0,fearX:0,fearZ:0,searching:false,searchTime:0,searchYaw:0,tracking:false,trackUntil:0,
  sees:false,quarry:null,lastSeenX:0,lastSeenZ:0,flank:0,flankAt:0,detour:false,wayX:0,wayZ:0,wayAt:0,
  roarAt:0,corpses:null})

function locations(nav){
  const rand=rng(321959),points=[]
  function place(zone,x,z){
    for(let i=0;i<80;i++){
      const angle=rand()*PI*2,d=i*.182
      const px=x+sin(angle)*d,pz=z+cos(angle)*d
      if(hypot(px,pz-15)<25||hypot(px,pz)<24||!nav.pass(px,pz,true))continue
      if(points.some(p=>hypot(p.homeX-px,p.homeZ-pz)<3.8))continue
      points.push({zone,homeX:px,homeZ:pz})
      return
    }
  }
  const lanes={
    city:[[-70,-145],[-90,-158],[-89,-201],[-97,-104],[-113,-146],[-129,-178],[-131,-124],
      [-132,-88],[-156,-103],[-185,-146],[-164,-190],[-176,-209],[-175,-80],[-202,-104]],
    town:[[108,-86],[124,-130],[141,-116],[125,-63],[157,-69],[163,-85],[154,-99],[194,-60],[191,-112],[210,-86]],
    village:[[114,208],[129,199],[128,243],[145,177],[156,168],[157,223],[179,233],[184,215],[185,188],[203,181]]
  }
  for(const [zone,row] of Object.entries(lanes))for(const [x,z] of row)place(zone,x,z)
  for(const {x,z} of posts){
    place('camp',x-2,z+7);place('camp',x+7,z-4)
  }
  for(const {x,z,q} of cabins){
    const a=q*PI*.5
    place('forest',x+6*sin(a)+2.75*cos(a),z+6*cos(a)-2.75*sin(a))
  }
  for(const [x,z] of [[399,72],[419,64],[432,45],[446,32],[473,83],[447,109],[460,98],[491,71]]){
    place('ridge',x,z)
  }
  return points
}

// Classic runs keep the arcade senses and the wave timer. In a survival run
// the infected only know what they can see and hear, and an ecology decides
// who comes back and when a pack sets off.
export function createInfected(scene,land,space,emit=()=>{},particles,opts){
  land.decks??=space
  const nav=navigation(land,space)
  const actors=locations(nav).map((p,id)=>({...p,id,startX:p.homeX,startZ:p.homeZ,variant:(id*7+3)%variants}))
  const draw=rig(scene,actors,land),fx=infectedFX(scene,actors,land)
  const spray=createBloodSpray(particles,land)
  const rawTrace=makeTrace(actors,land)
  const trace=(origin,axis,range)=>rawTrace(origin,axis,range,lastStateTime)
  let random,elapsed,nextRoute,bank,clock,active=[],guestCar=null
  const lastShot=new Map(),cars=[],alone=[null]
  let drawDirty=true,hadDrawn=false,lastDrawTime=-1,lastStateTime=0
  let lastCamX=1e9,lastCamY=1e9,lastCamZ=1e9,lastQuality=''
  const eco=createEcology({mode:opts?.mode??'classic',seed:opts?.seed??1,emit})
  const schedule=population(actors,nav,activate,emit,eco,land)
  const {horde}=schedule
  let link=null,me=null
  const tracks=new Map(),fallen=[]
  function guestContact(a){
    if(a.alive&&(a.x-guestCar.x)**2+(a.z-guestCar.z)**2<9.3025)vehicleContact(a,guestCar)
  }
  // `y` is the level to look for a floor from, for those who live below one.
  function activate(a,x,z,y=land.height(x,z)){
    drawDirty=true
    a.wounds=null;a.fall=0;a.fallPose=null;a.drips=0;a.rammed=false
    Object.assign(a,{x,z,homeX:x,homeZ:z,y:floorAt(land,x,z,y),alive:true,yaw:random()*2*PI,
      frame:random(),tilt:random()*2-1,seed:random(),leading:random()<.5?-1:1,
      attack:0,rest:0,pursuit:false,alert:0,deadFor:0,phase:random()*6.28,pace:0,
      speed:0,reach:0,reachPitch:0,footAge:0,cycle:0,
      hurt:0,reaction:0,drawn:false,visible:false,poseTime:-1,poseFrozen:false,perceive:elapsed+random()*.18,routeAt:0,targetX:x,targetZ:z,
      callAt:0,fate:1,drop:0,path:[],walkAt:elapsed+random()*2.6,roam:false,impact:0,throwX:0,throwZ:0,
      huntUntil:0,siege:false,wave:0,migrant:null,noise:null,hustle:1,listenAt:0,gate:null,attackDoor:null,prey:null,life:((a.life??0)+1)&255},calm())
    castRole(a,a.part,eco.classic)
    a.side=a.id&1?1:-1;a.health=a.maxHealth
  }
  function reset(){
    random=rng(76219);elapsed=bank=clock=nextRoute=0;lastShot.clear();active=[]
    drawDirty=true;hadDrawn=true;lastDrawTime=-1;lastStateTime=0
    lastCamX=lastCamY=lastCamZ=1e9;lastQuality=''
    schedule.cast()
    for(const a of actors)activate(a,a.startX,a.startZ,a.startY)
    tracks.clear();me=null
    eco.reset({clock:0})
    schedule.reset()
    fx.reset()
    link?.reset()
  }

  // Steps are climbed over a few frames and a ledge is a short fall. On even
  // ground and slopes the feet stay exactly on the surface.
  function settle(a,x,z){
    a.x=x;a.z=z
    const gap=floorAt(land,x,z,a.y)-a.y
    if(abs(gap)>3){a.y+=gap;a.drop=0}
    else if(gap>-.12){a.y+=gap>.075?max(.075,gap*.26):gap;a.drop=0}
    else{
      a.drop+=12.9*stepSize
      a.y+=max(gap,-a.drop*stepSize-.04)
    }
  }
  function sound(event,a,amount=0,collision,by){
    emit(event,{x:a.x,y:a.y+1.44*a.scale,z:a.z,actor:a,amount,collision,by})
  }
  function impact(hit,amount){
    drawDirty=true
    spray(hit,amount)
    if(!hit.rest)return
    // Keep three recent marks in the original unposed mesh, so they move
    // with the skin through a flinch, a stride and a fall.
    const wounds=hit.object.wounds??=new Float32Array(12)
    wounds.copyWithin(4,0,8)
    wounds[0]=hit.rest.x;wounds[1]=hit.rest.y;wounds[2]=hit.rest.z
    wounds[3]=min(.114,.051+.00088*amount)
    const a=hit.object
    a.bleedBone=hit.joint??(hit.rest.y>1.53?2:hit.rest.y<1?0:1)
    a.drips=amount>32?3:1
    a.dripAt=lastStateTime+.105
  }
  // `by` is the teammate who did it, or nothing for the local player.
  function damage(hit,weapon,by){
    const a=hit?.object
    if(!a?.alive)return false
    let amount=typeof weapon==='number'?weapon:({ak:43,usp:36,knife:62}[weapon]??30)*(hit.head?3.65:1)
    // A shove can come with the hit, or on its own with no damage at all.
    const [px=0,pz=0]=hit.stagger>0&&hit.push||[],force=hypot(px,pz),r=force||1
    if(!(amount>0)){
      if(hit.stagger>0)stagger(a,px/r,pz/r,hit.stagger,force)
      return false
    }
    // Whoever is already reeling is open to a counter.
    if(a.stagger>0&&hit.counter>1)amount*=hit.counter
    const normal=hit.normal??tmpNormal.set(sin(a.yaw),0,cos(a.yaw))
    const contact=hit.normal?hit:{...hit,normal}
    impact(contact,amount)
    if(amount>=a.health)beginFall(a,contact,nav)
    else if(hit.stagger>0)reel(a,px/r,pz/r,min(hit.stagger,6),force)
    if(link.remote)return link.strike(contact,amount)
    if(hit.rest)link.share?.(contact,amount,by)
    const stopped=flinches(a,contact,amount)
    a.health=max(0,a.health-amount)
    if(a.stagger>0){a.reaction=1;a.hurt=max(a.hurt,.2);a.attack=0}
    else if(stopped){a.reaction=1;a.hurt=.2;a.attack=0;a.rest=.49}
    else a.reaction=max(a.reaction,.4)
    a.alert=10;a.pursuit=true;a.perceive=0
    if(!eco.classic){
      const from=by??me
      if(a.health<=0)eco.recordKill(a,from)
      // A shot says where it came from. An arrow only says that it hurt.
      else if(hit.weapon==='bow'){a.alert=3;a.stalking=false}
      else if(from){
        a.targetX=from.x;a.targetZ=from.z;a.routeAt=0
        // Whoever was sneaking has been found out.
        if(a.stalking)pounce(a)
      }
      a.searching=a.tracking=false
    }
    if(a.health>0){
      sound('zombieHurt',a,amount,hit.collision,by)
      return false
    }
    a.alive=false;a.deadFor=0;a.pace=0
    a.stalking=a.searching=a.tracking=a.sees=false
    a.stagger=a.shriek=a.howl=a.hesitate=a.freeze=a.ambush=0
    sound('zombieDeath',a,amount,hit.collision,by)
    return true
  }

  // Knock a body off balance. It gives ground, drops what it was doing and
  // has to find its feet before it can walk or strike again.
  function reel(a,dirX,dirZ,duration,knockback){
    const r=hypot(dirX,dirZ),k=clamp(knockback,0,4)*shoveSpeed/max(1,r)
    drawDirty=true
    a.stagger=max(a.stagger||0,duration)
    a.attack=0;a.attackDoor=null;a.pace=0
    a.hurt=max(a.hurt,.35);a.reaction=1;a.rest=max(a.rest,duration+.35)
    a.pushX=dirX*k;a.pushZ=dirZ*k;a.pushFor=k>0&&r>0?shoveTime:0
    a.stalking=a.searching=a.detour=false
    a.howl=a.shriek=a.hesitate=a.freeze=a.ambush=0
    a.alert=max(a.alert,6.5);a.pursuit=true
    sound('zombieStagger',a)
  }
  // The direction points away from whoever shoves. Works in either mode.
  function stagger(a,dirX,dirZ,duration=1.5,knockback=1.1){
    if(!a?.alive||!(duration>0)||!Number.isFinite(dirX+dirZ+knockback))return false
    duration=min(duration,6)
    reel(a,dirX,dirZ,duration,knockback)
    if(link.remote){
      link.hold(a)
      const k=clamp(knockback,0,4)/max(1,hypot(dirX,dirZ))
      link.send(packHit({object:a,normal:{x:-dirX,y:0,z:-dirZ},stagger:duration,push:[dirX*k,dirZ*k]},0))
    }
    return true
  }
  // Slide back a little less each frame and stop at anything solid.
  function shove(a,dt){
    const x=a.x+a.pushX*dt,z=a.z+a.pushZ*dt
    if(nav.pass(x,z,false,a.y))settle(a,x,z)
    else if(nav.pass(x,a.z,false,a.y)){settle(a,x,a.z);a.pushZ=0}
    else if(nav.pass(a.x,z,false,a.y)){settle(a,a.x,z);a.pushX=0}
    else a.pushX=a.pushZ=0
    const k=max(0,1-dt/a.pushFor)
    a.pushX*=k;a.pushZ*=k
    a.pushFor=k>0?a.pushFor-dt:0
  }

  function vehicleContact(a,car,by){
    const dx=a.x-car.x,dz=a.z-car.z,c=cos(car.yaw),s=sin(car.yaw)
    const u=c*dx-s*dz,v=s*dx+c*dz
    if(abs(u)>1.1||v< -2.06||v>2.19||abs(car.y-a.y)>1.32)return
    const speed=abs(car.speed)
    // A teammate's own computer decides what their car hits.
    if(speed>3.2&&!by&&a.impact<elapsed){
      a.impact=elapsed+.6
      const dir=Math.sign(car.speed)
      const normal=tmpNormal.set(s*dir,.18,c*dir).normalize()
      // Capture contact before the body moves. A glancing wound and a
      // kill use the same damage event that the scorekeeper receives.
      const collision={speed,lateral:u,longitudinal:v,reverse:dir<0}
      // A fast strike carries the body forward along the bumper and
      // deflects it toward the nearer fender. Keep glances short.
      const side=(u<0?-1:1)*min(1.63,.44+.063*speed)
      const forward=dir*min(2.75,speed*.152)*(1-.39*abs(u))
      const toss=[c*side-s*forward,-s*side-c*forward]
      const killed=damage({x:a.x,y:a.y+1.04,z:a.z,normal,object:a,collision,toss},speed*19)
      if(killed)[a.throwX,a.throwZ]=toss
      else a.callAt=elapsed+1.36
    }
    if(a.alive){
      const shift=(u<0?-1:1)*(1.14-abs(u))
      const x=a.x+c*shift,z=a.z-s*shift
      if(nav.pass(x,z,false,a.y)){a.x=x;a.z=z}
    }
  }

  // What gives a player away besides being in plain sight, looked up a few
  // times a second. A guest's lamp arrives with their gear.
  function track(p,s){
    let t=tracks.get(p)
    if(!t)tracks.set(p,t={at:-1,x:p.x,z:p.z,env:{}})
    if(clock>=t.at&&clock-t.at<.2)return t
    const local=p===s,home=(local?s.home?.():s.build?.inside?.(p.x,p.y,p.z)??s.shelters?.inside?.(p))||null
    const dt=clock-t.at,v=t.at<0||dt<=0||dt>1?0:hypot(p.x-t.x,p.z-t.z)/dt,car=p.vehicle
    t.env.indoors=!!home
    t.env.shuttered=!!home&&schedule.sealed(home)
    t.env.stove=!!home&&!!s.stoves?.get(home.id)?.lit
    t.env.fire=!home&&!!s.build?.activeEmitters?.().fires.some(f=>hypot(f.x-p.x,f.z-p.z)<9)
    t.hearth=!!(local?s.hearthGap?.()<2.6||s.cabinStove&&hypot(s.cabinStove.x-p.x,s.cabinStove.z-p.z)<2.6:false)||
      t.env.fire&&s.build.activeEmitters().fires.some(f=>hypot(f.x-p.x,f.z-p.z)<2.6)
    t.env.torch=!!p.torchLit
    t.env.headlamp=local?s.survival?.wornHead==='headlamp'?s.survival.headlampMode:undefined:p.headlamp
    // Boots and engines are heard from where they are now, by whoever is near.
    const make=(kind,scale=1)=>eco.emitNoise(kind,p.x,p.z,{by:p.id??null,weather:s.weather,scale})
    if(car){
      if(!(p.seat>0))make(car.kind==='wagon'?'wagonDrive':car.kind==='pickup'?'pickupDrive':'jeepDrive',abs(car.speed)>.6?1:.5)
    }else if(v>.35&&p.grounded!==false&&!p.swimming)make(p.crouch>.45?'crouchStep':p.sprint>.35?'sprintStep':'walkStep',home?.7:1)
    t.at=clock;t.x=p.x;t.z=p.z
    return t
  }
  function visible(a,p,d,look){
    const toward=(p.x-a.x)*sin(a.yaw)+(p.z-a.z)*cos(a.yaw)
    const range=(a.pursuit?max(look.sightRange,30*look.sightScale):look.sightRange*(toward>0||p.vehicle?1:.55))*
      (a.role==='howler'?1.35:1)
    // Solid rock, whatever the map says about the distance.
    if(a.subterranean&&abs(p.y-1.68-a.y)>4.5)return false
    return p!==nobody&&(d<range&&nav.clear(a,p.x,p.z,p.y)||d<1.7&&abs(p.y-a.y-1.4)<1.2)
  }
  // Survival senses. Returns the player when that is who it is after, or null
  // when it only walks towards a sound, a pack or the last place it looked.
  function notice(a,s,p,d){
    let {env}=track(p,s),look=eco.perceptionProfile(s.weather,p,d,env)
    let sees=visible(a,p,d,look)
    // A nearer teammate hiding in the dark doesn't hide a torch behind them.
    if(!sees&&s.team&&look.phase!=='day')for(const q of s.team.prey()){
      if(q===p||!q.torchLit)continue
      const distance=hypot(q.x-a.x,q.z-a.z)
      if(sees&&distance>=d)continue
      const other=track(q,s).env,profile=eco.perceptionProfile(s.weather,q,distance,other)
      if(!visible(a,q,distance,profile))continue
      p=q;d=distance;env=other;look=profile;sees=true
    }
    let goal=eco.attend(a,p,d,sees,env)
    if(goal?.kind==='player'){
      const found=!a.sees||a.quarry!==p
      if(!a.pursuit||a.hustle<1)a.routeAt=0
      a.prey=p;a.distance=d
      a.alert=6.5;a.hustle=look.speedScale
      a.targetX=p.x;a.targetZ=p.z
      a.sees=true;a.quarry=p;a.lastSeenX=p.x;a.lastSeenZ=p.z
      a.tracking=a.searching=false
      // Here is whoever made that sound. Only a lure is still worth a look.
      if(a.noise&&!a.noise.lure)a.noise=null
      hunt(a,s,p,d,look,env,found)
      return p
    }
    // Rock swallows what goes on in the valley above, and a call for help is
    // no news to a howler or to those who already know where to go.
    if(goal&&(a.subterranean&&!inMine(goal.x,goal.z)||
      a.noise?.kind==='howlerShriek'&&(a.role==='howler'||a.tracking)))a.noise=goal=null
    if(a.sees){
      a.sees=false
      if(goal&&a.noise?.lure)a.stalking=false
      else{
        // Someone taken elsewhere in a blink was last seen where they stood.
        const q=a.quarry??p,gone=hypot(q.x-a.lastSeenX,q.z-a.lastSeenZ)>9
        pickUp(a,gone?{x:a.lastSeenX,z:a.lastSeenZ}:q,elapsed+6.5)
      }
    }
    if(a.stalking){
      if(goal){a.lastSeenX=goal.x;a.lastSeenZ=goal.z}
      a.alert=max(a.alert,1.5);a.hustle=look.speedScale
      a.targetX=a.lastSeenX;a.targetZ=a.lastSeenZ
      creep(a,null)
      return null
    }
    const march=a.migrant==null?null:eco.marchTarget(a.migrant)
    if(march&&!goal){
      // Those at a base go for the doors. The road only needs keeping up.
      const site=march.behavior==='siege'?s.base:null,x=site?.x??march.x,z=site?.z??march.z
      if(hypot(x-a.targetX,z-a.targetZ)>2.5)a.routeAt=min(a.routeAt,elapsed+.2)
      a.targetX=x;a.targetZ=z;a.tracking=a.searching=false
      a.alert=max(a.alert,1);a.hustle=site?look.speedScale:clamp(hypot(x-a.x,z-a.z)*.16,.42,1.35)
    }else if(goal){
      // Spread out around the sound instead of standing on one spot.
      const turn=a.id*2.4,r=.5+a.seed*1.7,x=goal.x+sin(turn)*r,z=goal.z+cos(turn)*r
      if(!a.pursuit||hypot(x-a.targetX,z-a.targetZ)>1.2)a.routeAt=0
      a.targetX=x;a.targetZ=z
      a.alert=max(a.alert,1.2);a.hustle=.74*look.speedScale
      // Fresh footsteps correct the trail, a flare makes them forget it.
      if(a.tracking){
        a.searching=false
        if(a.noise?.lure)a.tracking=false
        else pickUp(a,goal,elapsed+8)
      }
      balk(a,null)
    }else if(a.tracking)follow(a,look)
    else if(!(a.alert>0))mourn(a)
    return null
  }

  // ---- How they hunt in a survival run ----
  // Go and look at a place where somebody was seen or called out.
  function pickUp(a,at,until){
    a.tracking=true;a.searchTime=5
    a.lastSeenX=at.x;a.lastSeenZ=at.z
    a.trackUntil=until+hypot(at.x-a.x,at.z-a.z)/1.3
  }
  function follow(a,look){
    if(elapsed>a.trackUntil&&!a.searching){giveUp(a);return}
    a.alert=max(a.alert,1);a.hustle=.95*look.speedScale
    if(hypot(a.lastSeenX-a.targetX,a.lastSeenZ-a.targetZ)>.5)a.routeAt=0
    a.targetX=a.lastSeenX;a.targetZ=a.lastSeenZ
    if(!a.searching&&hypot(a.lastSeenX-a.x,a.lastSeenZ-a.z)<1.8){
      a.searching=true;a.searchTime=sweepTime;a.searchYaw=a.yaw;a.path.length=0
    }
  }
  // Nobody here. This is as good a place as any to wander about from.
  function giveUp(a){
    a.searching=a.tracking=a.pursuit=a.roam=false
    a.searchTime=a.alert=0;a.walkAt=elapsed+.8+random()*2
    if(!a.subterranean){a.homeX=a.x;a.homeZ=a.z}
  }
  // One of their own, freshly fallen. Worth a look, once.
  function mourn(a){
    if(a.migrant!=null)return
    for(const c of fallen){
      const d=hypot(c.x-a.x,c.z-a.z),key=c.id*256+c.life
      if(d>=curiosity||a.corpses?.includes(key)||!nav.clear(a,c.x,c.z,c.y+.7))continue
      ;(a.corpses??=[]).push(key)
      if(a.corpses.length>12)a.corpses.shift()
      a.alert=max(a.alert,2.2);a.hustle=.6;a.routeAt=0
      a.targetX=c.x;a.targetZ=c.z
      return
    }
  }
  // Which side of the player's view a body is on: 1 straight ahead, -1 behind.
  const facing=(p,a,d)=>d>.01?-((a.x-p.x)*sin(p.yaw??0)+(a.z-p.z)*cos(p.yaw??0))/d:1
  function lightOf(p,env,look){
    if(look.phase==='day'&&!underground(p)||p.torchLit)return true
    if(env.headlamp&&env.headlamp!=='off'&&p.lamp!==false)return true
    return !!(p.lit??(p.lamp===null||p.lamp))
  }
  // The player is in plain sight. Decide how to get to them.
  function hunt(a,s,p,d,look,env,found){
    if(a.role==='brute'&&found&&elapsed>=a.roarAt){
      a.roarAt=elapsed+12
      sound('bruteRoar',a)
    }
    if(a.stagger>0||a.howl>0)return
    if(a.role==='howler'&&d>=12&&d<=34&&elapsed>=a.howlAt){
      a.howl=howlTime;a.howled=false;a.howlAt=elapsed+howlRest;a.path.length=0
      return
    }
    if(a.role==='stalker'){
      const under=a.subterranean||underground(p),dark=under||look.phase!=='day'
      if(!a.stalking&&!(a.ambush>0)&&elapsed>=a.prowlAt&&d>=15&&d<=36&&!p.vehicle&&a.migrant==null&&
        (dark||['forest','ridge','camp'].includes(zoneAt(a.x,a.z)))){
        // Slip off to the side on which it is already further out of view.
        const off=turned(atan2(a.x-p.x,a.z-p.z)-(p.yaw??0)-PI)
        if(abs(off)>.12)a.side=off>0?1:-1
        Object.assign(a,{stalking:true,stalkFor:0,blindFor:0,watched:false,wayAt:0,flank:0})
      }
      if(a.stalking){
        a.blindFor=0
        const view=facing(p,a,d),lit=lightOf(p,env,look)
        if(view>.35)a.watched=true
        if(d<11||p.vehicle){pounce(a);return}
        if(!(a.freeze>0)){
          if(view>.84&&d<28&&lit&&elapsed>=a.freezeAt){
            a.freeze=1.2+random();a.freezeAt=elapsed+a.freeze+1.8
            a.duck=random()<.45;a.wayAt=0
          }else if(view<.35&&(a.watched||a.stalkFor>1.2&&d<24)||
            dark&&(view<.6||!lit)&&a.stalkFor>2.2&&d<22||a.stalkFor>16){pounce(a);return}
        }
        if(d>40)a.stalking=false
        else{
          // Holding still, it keeps its eyes on whoever has the light.
          if(!(a.freeze>0)||a.duck)creep(a,p)
          return
        }
      }
    }
    if(balk(a,p,track(p,s).hearth))return
    // Having called the others, a howler lets them go first.
    if(a.role==='howler'&&elapsed<a.skirtUntil&&d<9&&active.some(o=>o!==a&&o.sees&&o.quarry===p&&o.distance<d))
      orbit(a,p.x,p.z,6.5)
  }
  // Break cover and sprint.
  function pounce(a){
    a.stalking=a.detour=false;a.freeze=a.flank=0;a.ambush=5.5;a.prowlAt=elapsed+14
    a.path.length=0;a.routeAt=0
    sound('stalkerHiss',a)
  }
  // Work round to the side from one bit of cover to the next. Without `p` it
  // is out of sight, and so is the player: carry on round the last place.
  function creep(a,p){
    const cx=a.lastSeenX,cz=a.lastSeenZ,dx=a.x-cx,dz=a.z-cz,d=hypot(dx,dz)
    if(!p&&a.blindFor>4){a.stalking=false;return}
    a.detour=a.flank!==0
    if(elapsed<a.wayAt&&(!a.detour||hypot(a.wayX-a.x,a.wayZ-a.z)>1.2))return
    a.wayAt=elapsed+(a.freeze>0?a.freeze:2.6);a.routeAt=0;a.path.length=0
    const bearing=atan2(dx,dz)
    const o=(55+30*a.seed)*degree,ducking=a.freeze>0&&a.duck
    const r=ducking?d+1.5:max(12.6,d*.84),eye=(p?.y??a.y+1.6)
    let best=null
    for(const [side,angle] of [[a.side,ducking?.16:o],[a.side,ducking?.24:55*degree],[a.side,ducking?.09:85*degree],[-a.side,ducking?.16:o]]){
      const x=cx+sin(bearing+side*angle)*r,z=cz+cos(bearing+side*angle)*r
      // A drift has no room to go round anybody. There it just creeps closer.
      if(!nav.pass(x,z,false,a.y)||a.subterranean&&!nav.clear(a,x,z))continue
      const way={x,z,side,angle,y:floorAt(land,x,z,a.y)}
      best??=way
      if(!nav.clear(way,cx,cz,eye)){best=way;break}
    }
    a.detour=!!best;a.flank=0
    if(!best)return
    a.wayX=best.x;a.wayZ=best.z;a.side=best.side;a.flank=best.side*best.angle
  }
  // Walk round a point at a distance, the other way if this one is blocked.
  function orbit(a,x,z,r){
    const bearing=atan2(a.x-x,a.z-z)
    for(let i=0;i<2;i++){
      const angle=bearing+a.side*.62
      a.wayX=x+sin(angle)*r;a.wayZ=z+cos(angle)*r
      if(nav.clear(a,a.wayX,a.wayZ)){a.detour=true;return}
      a.side=-a.side
    }
    a.wayX=a.x;a.wayZ=a.z;a.detour=true
  }
  // Naked flame gives everyone but a brute a moment's pause. True while it
  // keeps them from coming closer.
  function balk(a,p,hearth){
    if(a.role==='brute')return false
    let best=dread,at=null
    const near=o=>{const r=hypot(o.x-a.x,o.z-a.z);if(r<best){best=r;at=o}}
    if(p&&(p.torchLit||hearth))near(p)
    for(const n of eco.noises)if(n.kind==='flare'&&n.until>clock)near(n)
    if(at&&!(a.hesitate>0)&&best>1.7&&!a.attack&&elapsed>=a.hesitateAt){
      a.hesitate=1.4+random();a.hesitateAt=elapsed+8
      a.path.length=0
    }
    if(!(a.hesitate>0))return false
    if(at){a.fearX=at.x;a.fearZ=at.z}
    orbit(a,a.fearX,a.fearZ,3.6+1.2*a.seed)
    return true
  }
  // Those behind the leader of a pack spread out to either side of them, and
  // so come at the player from all round. Returns the turn still to make.
  function fan(a,p,d){
    if(d<=3.2||d>=22||p.vehicle){a.flank=0;return 0}
    let lead=null,rank=0
    for(const o of active){
      if(!o.alive||!o.sees||o.quarry!==p||o.stalking||o.howl>0)continue
      if(!lead||o.distance<lead.distance)lead=o
      if(o!==a&&(o.distance<a.distance||o.distance===a.distance&&o.id<a.id))rank++
    }
    if(!rank||!lead)a.flank=0
    // Keep a place for a second. Overtaking each other is not a reason to turn.
    else if(!a.flank||elapsed>=a.flankAt){a.flank=wings[(rank-1)%4];a.flankAt=elapsed+1}
    if(!a.flank)return 0
    const spread=turned(atan2(a.x-p.x,a.z-p.z)-atan2(lead.x-p.x,lead.z-p.z))
    if(abs(spread)>=abs(a.flank)&&spread*a.flank>0)return 0
    return clamp(a.flank-spread,-1.2,1.2)
  }
  function scream(a){
    sound('zombieHowl',a)
    eco.emitNoise('howlerShriek',a.x,a.z,{by:null,duration:5})
    const at={x:a.lastSeenX,z:a.lastSeenZ}
    for(const o of actors){
      if(o===a||!o.alive||o.sees||o.migrant!=null||o.stagger>0||o.subterranean!==a.subterranean)continue
      if(hypot(o.x-a.x,o.z-a.z)>=rallyRange)continue
      o.alert=max(o.alert,8);o.pursuit=true;o.roam=o.searching=false
      o.noise=null;o.routeAt=0;o.path.length=0
      o.targetX=at.x;o.targetZ=at.z
      pickUp(o,at,elapsed+8)
      o.perceive=min(o.perceive,elapsed+.05+.4*random())
    }
  }
  const burning=a=>eco.noises.reduce((best,n)=>{
    if(n.kind!=='flare'||n.until<=clock)return best
    const d=hypot(n.x-a.x,n.z-a.z)
    return d<min(n.radius,best?.d??Infinity)?{x:n.x,z:n.z,d}:best
  },null)
  // `s` is the world with its base and doors, `p` the player being hunted.
  function sense(a,s,p,d){
    if(!eco.classic){
      const aside=a.detour
      a.detour=false
      const target=notice(a,s,p,d)
      // A path to the last goal is no use for the next one.
      if(aside!==a.detour){a.path.length=0;a.routeAt=0}
      steer(a,s,a.prey,a.distance,target)
      return
    }
    const car=p.vehicle,noise=car?min(46,19+abs(car.speed)*1.9):p.sprint>.35?33:p.crouch>.45?9:20
    const dx=p.x-a.x,dz=p.z-a.z
    const toward=dx*sin(a.yaw)+dz*cos(a.yaw)
    const range=(a.pursuit?37:noise*(toward>0||car?1:.62))*(1+.27*horde.pressure)
    const clear=d<range&&nav.clear(a,p.x,p.z,p.y)
    const hunting=a.huntUntil>clock&&p!==nobody
    let target=hunting&&a.siege&&s.base&&d>14?s.base:p
    if(hunting||clear||car&&d<noise||p.sprint>.56&&d<13||d<6&&!(p.crouch>.45)){
      a.alert=6.5
      a.targetX=target.x;a.targetZ=target.z
      if(!a.pursuit)a.routeAt=0
    }
    // Even here a burning flare is more interesting than somebody out of sight.
    const lure=eco.noises.length&&!(clear&&d<14)?burning(a):null
    if(lure){
      target=null
      if(!a.pursuit||hypot(lure.x-a.targetX,lure.z-a.targetZ)>1.2)a.routeAt=0
      a.targetX=lure.x;a.targetZ=lure.z;a.alert=max(a.alert,2)
    }
    steer(a,s,p,d,target)
  }
  function steer(a,s,p,d,target){
    a.pursuit=a.alert>0
    if(a.pursuit&&d<25&&a.callAt<elapsed&&!a.stalking&&!(a.howl>0)){
      a.callAt=elapsed+4.2+random()*6.7
      sound('zombieGrowl',a)
    }
    if(!a.pursuit){
      a.gate=null
      if(a.subterranean&&hypot(a.homeX-a.x,a.homeZ-a.z)>3.6){
        // Back through the workings to its own chamber.
        if(elapsed>a.walkAt){
          a.walkAt=elapsed+4
          a.path=nav.route(a,a.homeX,a.homeZ,floorAt(land,a.homeX,a.homeZ,a.startY))
          a.targetX=a.path[0]?.x??a.x;a.targetZ=a.path[0]?.z??a.z;a.roam=a.path.length>0
        }
        return
      }
      a.path.length=0
      if(elapsed>a.walkAt){
        const angle=random()*2*PI,r=a.subterranean?.8+random()*2.6:1.4+random()*4.3
        const x=a.homeX+sin(angle)*r,z=a.homeZ+cos(angle)*r
        a.walkAt=elapsed+3.5+random()*6.5
        if(nav.clear(a,x,z)&&hypot(x,z-15)>22&&hypot(x,z)>20){
          a.targetX=x;a.targetZ=z;a.roam=true
        }else a.roam=false
      }
      return
    }
    a.roam=false
    const tx=a.detour?a.wayX:a.targetX,tz=a.detour?a.wayZ:a.targetZ
    const level=!a.detour&&target===p&&p!==nobody?p.vehicle?.y??p.y-1.68+.53*(p.crouch||0):
      floorAt(land,tx,tz,a.detour||a.subterranean?a.y:undefined)
    const direct=nav.clear(a,tx,tz,0,level)
    const ramp=direct?null:passage(space,a,tx,tz,level)
    const gate=direct?null:threshold(space,a,s,tx,tz,level,ramp)??ramp
    if(gate?.door!==a.gate?.door){a.path.length=0;a.routeAt=0}
    a.gate=gate
    if(!eco.classic&&!gate&&!a.detour&&target===p){
      const turn=fan(a,p,d)
      for(const part of abs(turn)>.06?[1,.5]:[]){
        const angle=atan2(a.x-p.x,a.z-p.z)+turn*part,r=d*(abs(turn*part)>.87?.75:.55)
        const wx=p.x+sin(angle)*r,wz=p.z+cos(angle)*r
        if(!nav.clear(a,wx,wz))continue
        a.detour=true;a.wayX=wx;a.wayZ=wz
        a.path.length=0;a.routeAt=0
        return
      }
    }
    const x=gate?.x??tx,z=gate?.z??tz
    const goal=gate&&!gate.door?gate.y:gate?undefined:level
    if(direct||gate&&nav.clear(a,x,z,0,goal)){
      a.path.length=0;a.routeAt=0
    }else if(elapsed>=a.routeAt&&elapsed>=nextRoute){
      a.path=nav.route(a,x,z,goal)
      a.routeAt=elapsed+.89+.48*random()
      nextRoute=elapsed+.072
    }
  }

  function playerReach(a,s,d){
    if(!s.vehicle)return d<1.43&&abs(s.y-a.y-1.39)<1.07&&nav.clear(a,s.x,s.z,s.y)
    const car=s.vehicle
    if(abs(car.speed)>2.3||d>2.6||abs(a.y-car.y)>1.23)return false
    const [u,,v]=seats[car.kind??'jeep'][s.seat??0].eye
    const x=car.x+u*cos(car.yaw)+v*sin(car.yaw)
    const z=car.z-u*sin(car.yaw)+v*cos(car.yaw)
    return hypot(a.x-x,a.z-z)<1.69&&nav.clear(a,x,z,car.y+1.51)
  }
  // Everything that runs down by itself, and the scream of a howler.
  function unwind(a,d,dt){
    a.stagger=max(0,a.stagger-dt)
    if(eco.classic)return
    a.freeze=max(0,a.freeze-dt);a.ambush=max(0,a.ambush-dt);a.hesitate=max(0,a.hesitate-dt)
    if(!(a.alert>0))a.stalking=false
    if(a.stalking){a.stalkFor+=dt;a.blindFor+=dt}
    // Step up to one that hangs back and it will bite all the same.
    if(d<1.5)a.hesitate=0
    const low=a.stalking?1:0
    a.crouched+=(low-a.crouched)*.11
    if(abs(low-a.crouched)<.01)a.crouched=low
    if(a.howl>0){
      a.howl=max(0,a.howl-dt)
      const t=1-a.howl/howlTime
      a.shriek=smooth(0,.3,t)*(1-smooth(.72,1,t))
      if(!a.howled&&a.shriek>=.38){a.howled=true;scream(a)}
      if(!a.howl){a.shriek=0;a.skirtUntil=elapsed+7}
    }
    if(a.searching){
      a.searchTime=max(0,a.searchTime-dt)
      a.yaw=a.searchYaw+sweepAngle*sin((sweepTime-a.searchTime)*2*PI/3)
      if(!a.searchTime)giveUp(a)
    }
  }
  function tempo(a){
    if(eco.classic)return 1
    if(a.hesitate>0)return .5
    if(a.stalking)return a.freeze>0?a.duck?.36:0:.62
    return (a.role==='brute'?.88:a.role==='howler'&&a.pursuit?.88:1)*(a.ambush>0?1.32:1)
  }
  function act(a,s,p,d,dt){
    a.alert=max(0,a.alert-dt)
    a.rest=max(0,a.rest-dt)
    a.hurt=max(0,a.hurt-dt)
    a.reaction=max(0,a.reaction-dt*4.7)
    const dazed=a.stagger>0
    unwind(a,d,dt)
    if(elapsed>=a.perceive){
      a.perceive=elapsed+.129+.087*random()
      sense(a,s,p,d)
    }
    const door=a.gate?.door
    const pounding=!dazed&&door&&(!door.open||door.kind==='window')&&(eco.classic||schedule.mayBreak(door))&&
      (door.built?hypot(a.x-a.gate.x,a.z-a.gate.z)<.65:hypot(a.x-door.x,a.z-door.z)<1.19)&&
      nav.clear(a,a.gate.x,a.gate.z,a.y+1.4)
    let snag=false
    if(s.build?.size)for(const o of space.near(a.x,a.z)??[]){
      const spike=o.build
      if(spike?.kind!=='spikes'||abs(a.x-o.x)>o.halfX+.48||abs(a.z-o.z)>o.halfZ+.48||abs(a.y-o.y)>1.2)continue
      snag=true
      if(!(a.spikedUntil>elapsed)){
        a.spikedUntil=elapsed+.79
        s.build.damage(spike,3)
        if(damage({object:a,x:a.x,y:a.y+.94,z:a.z},16))return
      }
      break
    }
    if(!a.attack&&a.pursuit&&!a.rest&&!dazed&&!a.howl&&!a.hesitate&&(pounding||playerReach(a,p,d))){
      a.attack=.001;a.rest=1.47+a.seed*.48;a.attackDoor=pounding?door:null
      a.leading=-a.leading
      if(!pounding)sound('zombieLunge',a)
    }
    if(a.attack>0){
      const prev=a.attack
      a.attack+=dt
      if(prev<.428&&a.attack>=.428){
        if(a.attackDoor){
          if(pounding&&a.attackDoor===door&&s.breach?.(door,a.role==='brute'?28:11,a)){
            a.gate=null;a.perceive=0;a.path.length=0
          }
        }else if(playerReach(a,p,d)){
          const blow={x:a.x,y:a.y+1.44*a.scale,z:a.z,actor:a,amount:12+Math.floor(7*a.seed),target:p}
          if(a.role==='brute')Object.assign(blow,{amount:22+Math.floor(8*a.seed),heavy:true,knockback:1})
          emit('zombieAttack',blow)
        }
      }
      if(a.attack>=1)a.attack=0
    }
    let node=a.path.at(-1)
    while(node&&hypot(node.x-a.x,node.z-a.z)<.217){
      a.path.pop();node=a.path.at(-1)
    }
    const goal=pounding?door:node??a.gate
    const dx=(goal?.x??(a.detour?a.wayX:a.targetX))-a.x,dz=(goal?.z??(a.detour?a.wayZ:a.targetZ))-a.z
    const distance=hypot(dx,dz)
    const angle=atan2(dx,dz)-a.yaw
    const delta=atan2(sin(angle),cos(angle))
    if(distance>.03&&!dazed&&!a.searching)a.yaw+=clamp(delta,-dt*5.6,dt*5.6)
    const sy=sin(a.yaw),cy=cos(a.yaw)
    const chase=a.pursuit&&!pounding&&(a.gate||d>(p.vehicle?1.1:1.045))
    const walking=distance>.18&&(chase||a.roam)&&a.hurt<=0&&!dazed&&!a.howl&&!a.searching
    const speed=a.pursuit?(1.61+a.seed*1.31)*(1+.31*horde.pressure)*a.hustle*tempo(a):.29+.27*a.seed
    const target=walking?speed*max(.16,cos(delta))*(a.attack?.27:1)*(snag?.29:1):0
    a.pace+=(target-a.pace)*(target>a.pace?.153:.29)
    const move=dt*a.pace
    let x=a.x+sy*move,z=a.z+cy*move
    for(let i=0;i<active.length;i++){
      const other=active[i]
      if(other===a||!other.alive)continue
      const ox=x-other.x,oz=z-other.z
      if(abs(ox)>.61||abs(oz)>.61)continue
      const r2=ox*ox+oz*oz
      if(r2<.3721&&r2>1e-8){
        const r=sqrt(r2),push=(.61-r)*.39/r
        x+=ox*push;z+=oz*push
      }
    }
    if(!p.vehicle&&d<.83&&d>.001&&abs(p.y-a.y-1.4)<1.1){
      const push=(.83-d)/d
      x+=(a.x-p.x)*push;z+=(a.z-p.z)*push
    }
    let travel=0
    if(x!==a.x||z!==a.z||a.drop>0){
      if(!nav.pass(x,z,false,a.y)){
        if(nav.pass(x,a.z,false,a.y))z=a.z
        else if(nav.pass(a.x,z,false,a.y))x=a.x
        else {x=a.x;z=a.z}
        if(!a.pursuit)a.roam=false
      }
      // Ground travel drives the step phase. Don't play running feet into
      // closed doors or count shoves from another character as footfalls.
      travel=clamp((x-a.x)*sy+(z-a.z)*cy,0,move)
      settle(a,x,z)
    }
    if(a.pushFor>0)shove(a,dt)
    const plant=advanceGait(a,travel,dt,p===nobody?s:p,pounding)
    if(plant&&(p===s?d:hypot(a.x-s.x,a.z-s.z))<16)emit('zombieStep',{x,y:a.y,z,actor:a,amount:a.speed})
  }

  // Out of everyone's sight a pack keeps walking and loud machines still
  // turn heads. The rest of the valley stands still.
  function roused(a){
    if(a.migrant!=null){
      const m=eco.marchTarget(a.migrant)
      if(!m)return a.alert>0
      const dx=m.x-a.x,dz=m.z-a.z,d=hypot(dx,dz)
      if(d>.4){
        const k=min(1,stepSize*max(2.6,d*.4)/d),x=a.x+dx*k,z=a.z+dz*k
        a.x=x;a.z=z;a.y=floorAt(land,x,z,land.height(x,z));a.yaw=atan2(dx,dz);a.path.length=0
      }
      a.targetX=m.x;a.targetZ=m.z;a.alert=1;a.pursuit=true
      return false
    }
    if(a.alert>0)return true
    if(elapsed<a.listenAt)return false
    a.listenAt=elapsed+.9+.3*a.seed
    return !!eco.noises.length&&!!eco.strongestNoiseNear(a.x,a.z,{minPriority:4})
  }
  // A run can change its rules on the way, as a loaded one does.
  function setMode(mode,at=clock){
    if(mode===eco.mode)return
    eco.reset({mode,clock:at})
    const moved=schedule.cast()
    for(const a of actors){
      const left=a.health/a.maxHealth
      Object.assign(a,{migrant:null,noise:null,hustle:1,huntUntil:0,siege:false,wave:0},calm())
      castRole(a,a.part,eco.classic)
      a.health=left*a.maxHealth
    }
    // The mine is only inhabited in a survival run.
    for(const a of moved)if(a.alive)activate(a,a.startX,a.startZ,a.startY)
    tracks.clear()
    schedule.setMode(at)
  }
  function step(s,dt){
    if(link.remote){
      elapsed+=dt;lastStateTime=s.time;me=s
      if(s.survived>=eco.clock)eco.updateNoises(s.survived,s.weather)
      guestCar=s.vehicle&&!(s.seat>0)?s.vehicle:null
      link.step(s,dt,guestCar?guestContact:null)
      return
    }
    bank+=dt
    while(bank+1e-9>=stepSize){
      bank-=stepSize;elapsed+=stepSize
      lastStateTime=s.time??elapsed
      clock=s.survived??elapsed;me=s
      const {classic}=eco
      eco.updateNoises(clock,s.weather)
      // Alone, the player is the only one hunted and the only one watching.
      alone[0]=s
      const prey=s.team?s.team.prey():alone,eyes=s.team?s.team.eyes():alone
      schedule.update(s,clock,prey,eyes)
      cars.length=0
      let shots=null
      for(let i=0;i<prey.length;i++){
        const p=prey[i]
        if(p.weapon!=='knife'&&p.fireAge<(lastShot.get(p)??0)&&p.fireAge<.09)(shots??=[]).push(p)
        lastShot.set(p,p.fireAge)
        if(p.vehicle&&!(p.seat>0))cars.push(p)
        if(!classic)track(p,s)
      }
      if(!classic&&shots){
        for(const q of shots)eco.emitNoise(q.weapon==='usp'?'pistolShot':'rifleShot',q.x,q.z,{by:q.id??null,weather:s.weather})
        shots=null
      }
      active.length=fallen.length=0
      let corpseActive=false
      for(let i=0;i<actors.length;i++){
        const a=actors[i]
        if(!a.alive){
          advanceFall(a,stepSize,emit)
          if(a.deadFor<55.1)corpseActive=true
          if(!classic&&a.deadFor<45)fallen.push(a)
          if((a.throwX||a.throwZ)&&a.deadFor<.53){
            const step=.076*Math.exp(-a.deadFor*4.3)
            const x=a.x+step*a.throwX,z=a.z+step*a.throwZ
            if(nav.pass(x,z,false,a.y))settle(a,x,z)
            else a.throwX=a.throwZ=0
          }
          continue
        }
        // Go for the closest player, but do not waver between two.
        let p=nobody,d2=1e12,best=1e12
        for(let j=0;j<prey.length;j++){
          const q=prey[j],dx=q.x-a.x,dz=q.z-a.z,r=dx*dx+dz*dz,rank=q===a.prey?r*.64:r
          if(rank<best){best=rank;d2=r;p=q}
        }
        let near=d2
        if(s.team)for(let j=0;j<eyes.length;j++)near=min(near,(eyes[j].x-a.x)**2+(eyes[j].z-a.z)**2)
        if(near>8281&&a.huntUntil<=clock&&(classic||!roused(a)))continue
        const d=a.distance=sqrt(d2)
        a.prey=p
        if(shots)for(const q of shots){
          if(hypot(q.x-a.x,q.z-a.z)>=(q.weapon==='usp'?47:69))continue
          a.alert=8;a.targetX=q.x;a.targetZ=q.z;a.perceive=0
        }
        for(let j=0;j<cars.length;j++){
          const q=cars[j],car=q.vehicle
          if(a.alive&&(car.x-a.x)**2+(car.z-a.z)**2<9.31)vehicleContact(a,car,q===s?undefined:q)
        }
        if(a.alive)active.push(a)
      }
      if(active.length||corpseActive)drawDirty=true
      for(let i=0;i<active.length;i++)act(active[i],s,active[i].prey,active[i].distance,stepSize)
    }
  }
  function update(state,camera,quality){
    const time=state.time
    lastStateTime=time
    const cp=camera.position
    const reach=quality==='fast'?83:quality==='ultra'?150:119
    const reachSq=reach*reach
    const camMovedSq=(cp.x-lastCamX)**2+(cp.y-lastCamY)**2+(cp.z-lastCamZ)**2
    const needDraw=drawDirty||quality!==lastQuality||lastDrawTime<0||
      time<lastDrawTime||time-lastDrawTime>=stepSize-1e-6||camMovedSq>.25
    if(needDraw){
      let anyInRange=false
      for(let i=0;i<actors.length;i++){
        const a=actors[i]
        if(a.deadFor>=55)continue
        const dx=a.x-cp.x,dy=a.y-cp.y,dz=a.z-cp.z
        if(dx*dx+dy*dy+dz*dz<reachSq){anyInRange=true;break}
      }
      drawDirty=false;lastDrawTime=time;lastQuality=quality
      lastCamX=cp.x;lastCamY=cp.y;lastCamZ=cp.z
      if(anyInRange||hadDrawn){
        draw(state,camera,quality)
        hadDrawn=anyInRange
        for(const a of actors)if(a.drips&&time>=a.dripAt){
          if(a.visible&&time-a.dripAt<.18)spray.drip(a)
          a.drips--;a.dripAt=time+.155
        }
        fx.updateShadows(state)
      }
    }
  }
  // On a guest's computer the host's infected are followed, not thought up.
  link=createLink({actors,land,settle,activate,emit,horde,shove,touch:()=>{drawDirty=true}})
  reset()
  return {actors,step,update,trace,damage,stagger,impact,reset,horde,link,ecology:eco,setMode}
}
