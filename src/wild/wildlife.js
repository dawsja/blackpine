import {rng,clamp,boundary,smooth} from './land.js'
import {navigation} from './infected-nav.js'
import {newPose,poseAnimal,fallTime,hopSpan} from './animal-motion.js'
import {animalView,traceSkin} from './animal-model.js'
import {createBloodSpray} from './blood-spray.js'
import {kbd,key} from './bindings.js'
import {goods} from './inventory.js'
import * as T from 'three'

const {min,max,abs,sin,cos,atan2,hypot,PI,round}=Math
const turn=a=>atan2(sin(a),cos(a))
const quant=x=>round(x*1000)/1000
export const cutTime=a=>a.deer?3.2:1.86
const food=a=>a.deer?'venison':'rabbit'
const portions=a=>a.deer?3:1
const hp=a=>a.deer?90:22
const cadence=a=>a.deer?a.speed/(1.13+2.1*smooth(1.3,7,a.speed)):1.39+1.99*smooth(0,5,a.speed)
const radius=a=>a.deer?.406:.146
const origin=new T.Vector3(),axis=new T.Vector3()
const tmp=newPose()
// The starting glades stay indexed even after the woods have been harvested.
// One animal per territory, plus pairs in a few meadows by the landing zone.
function grounds(land,safe){
  const random=rng(185290)
  const sites=[]
  function place(deer,x,z){
    for(let k=0;k<76;k++){
      const a=random()*2*PI,d=k*.39,X=x+cos(a)*d,Z=z+sin(a)*d
      if(!safe(X,Z,deer?.88:.41)||land.allowTree&&!land.allowTree(X,Z,1.2))continue
      if(sites.some(p=>(p.homeX-X)**2+(p.homeZ-Z)**2<74))continue
      sites.push({deer,homeX:X,homeZ:Z})
      return
    }
  }
  for(const [x,z] of [[-29,30],[51,50],[83,-44],[-86,63],[348,-102],[345,258],[210,-170],[-184,231]])place(true,x,z)
  for(const [x,z] of [[-17,14],[22,22],[-38,-21],[69,44],[-51,71],[331,-94],[396,149]])place(false,x,z)
  for(let j=0;j<6;j++)for(let i=0;i<7;i++){
    const x=-233+i*106+42*random(),z=-256+j*101+63*random()
    if((i+j)%2===0)place(true,x,z)
    place(false,x+22,z+16)
    if((i+j)%3===1)place(false,x-32,z-18)
  }
  return sites
}
export function createWildlife(s,{scene,models,particles,sites}={}){
  const {land,space}=s,nav=navigation(land,space)
  const spray=createBloodSpray(particles,land)
  let random,clock,bank
  function safe(x,z,r,prev){
    const y=land.height(x,z)
    if(y<.37||boundary(x,z)<1.3||prev!=null&&abs(y-prev)>.195||nav.blocked(x,z,y,r,r<.3?.36:1.35,true))return false
    return abs(land.height(x-.48,z)-land.height(x+.48,z))<.49&&abs(land.height(x,z-.48)-land.height(x,z+.48))<.49
  }
  const actors=(sites??grounds(land,safe)).map((p,id)=>({...p,id,wild:true}))
  const view=scene&&animalView(scene,land,actors,models)
  const alone=[s]
  function place(a,x,z,life){
    Object.assign(a,{x,z,y:land.height(x,z),yaw:random()*PI*2,life,health:hp(a),alive:true,
      taken:false,deadFor:0,hurt:0,bleed:0,wound:null,side:1,launch:0,slide:0,
      alert:0,away:0,heading:0,thinking:random()*.22,walk:0,pause:(a.deer?0:2)+random()*5,
      speed:0,phase:random(),target:null})
  }
  function reset(){
    bank=clock=0;random=rng(221761)
    for(const a of actors)place(a,a.homeX,a.homeZ,1)
    s.skinning=null
  }
  function row(a){
    return [a.id,a.life,quant(a.x),quant(a.z),quant(a.yaw),a.health,quant(a.speed),quant(a.phase),
      quant(a.deadFor),+a.taken,a.side,quant(a.slide),quant(a.launch),quant(a.alert),a.wound,
      quant(a.heading),quant(a.walk),quant(a.pause),quant(a.away)]
  }
  function apply(r){
    if(!Array.isArray(r))return
    const [id,life,x,z,yaw,health,speed,phase,deadFor,taken,side,slide,launch,alert,wound,heading,walk,pause,away]=r
    const a=actors[id]
    if(!a||!Number.isInteger(id)||!Number.isInteger(life)||![x,z,yaw,health,speed,phase,deadFor,side,slide,launch,alert,heading,walk,pause,away].every(Number.isFinite))return
    if(abs(x)>576||abs(z)>576||health<0||health>hp(a)||abs(speed)>16)return
    Object.assign(a,{life,x,z,y:land.height(x,z),yaw,health,alive:health>0,speed,phase,deadFor,taken:!!taken,side,slide,launch,alert,
      wound:Array.isArray(wound)&&wound.length===4&&wound.every(Number.isFinite)?wound:null,heading,walk,pause,away,target:null})
    a.bleed=0
    return a
  }
  function load(data){reset();if(Array.isArray(data))for(const r of data)apply(r)}
  function startle(a,x,z,time){
    a.alert=max(a.alert,time)
    a.away=atan2(a.z-z,x-a.x)
    a.walk=0;a.pause=a.deer?1.6:4
  }
  function noise(x,z,range=76){
    for(const a of actors)if(a.alive&&(x-a.x)**2+(z-a.z)**2<range*range)startle(a,x,z,a.deer?4.3:2.5)
  }
  function impact(a,hit,amount){
    a.hurt=1
    if(a.wound&&a.alive){a.bleed=5;a.dropIn=.17}
    spray({...hit,object:a,distance:hypot(hit.x-s.x,hit.z-s.z)},amount)
    s.emit('gameHit',hit)
  }
  function damage(hit,amount,remote=false){
    const a=hit.object
    if(!a?.alive||!(amount>0))return false
    if(s.team&&!s.team.host&&!remote){
      s.team.hunt?.shoot(a,hit)
      return false
    }
    a.health=max(0,a.health-amount)
    if(hit.rest)a.wound=[quant(hit.rest.x),quant(hit.rest.y),quant(hit.rest.z),a.deer?.088:.042]
    impact(a,hit,amount)
    if(a.health){
      startle(a,hit.x+hit.normal.x,hit.z+hit.normal.z,7)
    }else{
      a.alive=false;a.deadFor=0;a.walk=0
      const d=hit.direction??{x:-hit.normal.x,z:-hit.normal.z}
      a.side=d.x*sin(a.yaw)+d.z*cos(a.yaw)<0?-1:1
      a.slide=min(a.speed*(a.deer?.68:.49),3.7)
      a.launch=(hit.collision?.18:.035)+min(.109,a.speed*.017)
    }
    s.team?.hunt?.changed(a,hit,amount)
    return !a.alive
  }
  function trace(from,direction,best){
    if(!models)return null
    let hit=null
    origin.copy(from);axis.copy(direction)
    for(const a of actors){
      if(!a.alive)continue
      const dx=a.x-from.x,dy=a.y+(a.deer?.85:.17)-from.y,dz=a.z-from.z
      const t=dx*axis.x+dy*axis.y+dz*axis.z,r=a.deer?1.48:.484
      if(t< -r||t>best+r||dx*dx+dy*dy+dz*dz-t*t>r*r)continue
      const contact=view?view.trace(a,origin,axis,best,s.time):
        traceSkin(a,models[a.deer?0:1].near,poseAnimal(a,land,s.time,tmp),origin,axis,best)
      if(contact){hit=contact;best=contact.distance}
    }
    return hit
  }
  // nav.clear normally starts at an infected's eyes, 1.46 m above its feet.
  // Players and camera rays already supply eye coordinates.
  function clearFrom(p,x,y,z){
    const eye=p.y??land.height(p.x,p.z)+1.68
    return nav.clear({x:p.x,y:eye-1.46,z:p.z},x,z,y)
  }
  function sweepRabbit(from,direction,reach,stab){
    if(!models)return null
    // Measure reach along the ground. A standing player's eyes are already
    // almost a blade's reach above a rabbit. Still cap the full diagonal.
    let hit=null,best=2.4
    origin.copy(from)
    for(const a of actors){
      if(a.deer||!a.alive||(a.x-from.x)**2+(a.z-from.z)**2>reach*reach)continue
      const pose=poseAnimal(a,land,s.time,tmp)
      axis.set(0,.106,0).applyMatrix4(pose.joints[0]).applyMatrix4(pose.world).sub(origin).normalize()
      if(axis.x*direction.x+axis.z*direction.z<0||axis.dot(direction)<(stab?.945:.91))continue
      const body=traceSkin(a,models[1].near,pose,origin,axis,best)
      if(!body||s.infected?.trace(origin,axis,body.distance))continue
      const blocked=s.ballistics?s.ballistics(origin,axis)?.distance<body.distance:
        !clearFrom(from,body.x,body.y,body.z)
      if(blocked)continue
      hit=body;best=body.distance
    }
    return hit
  }
  function fall(a,dt){
    const was=a.deadFor
    a.deadFor+=dt
    if(was>=fallTime(a))return
    if(a.slide>.01){
      const x=a.x-dt*a.slide*cos(a.yaw),z=a.z+dt*a.slide*sin(a.yaw)
      if(safe(x,z,radius(a),a.y)){a.x=x;a.z=z;a.y=land.height(x,z)}
      else a.slide=0
      a.slide*=Math.exp(-6*dt)
    }
    if(was<fallTime(a)*.67&&a.deadFor>=fallTime(a)*.67){
      s.emit('gameFall',a)
      if(a.wound)drip(a)
    }
  }
  function drip(a){
    const [x,y,z]=a.wound,c=cos(a.yaw),k=sin(a.yaw)
    spray.trail(a,a.x+c*x+k*z,a.y+(a.alive?y:a.deer?.19:.08),a.z-k*x+c*z)
  }
  function contact(a,p){
    const car=p.vehicle
    if(!car||abs(car.speed)<3.3||abs(a.y-car.y)>1.45)return
    const x=a.x-car.x,z=a.z-car.z,c=cos(car.yaw),k=sin(car.yaw)
    if(abs(c*x-k*z)>1.22||abs(k*x+c*z)>2.21)return
    const d=Math.sign(car.speed)
    damage({x:a.x,y:a.y+(a.deer?.77:.15),z:a.z,object:a,normal:{x:k*d,y:.17,z:c*d},
      collision:true,weapon:'vehicle'},abs(car.speed)*29)
  }
  function stride(a,dt){
    if(a.speed<.002)return 0
    const was=a.phase
    const t=was+dt*cadence(a)
    a.phase=t%1
    if(a.deer)return a.speed*dt
    // Coiled, then rapid propulsion, then landing. No sliding between hops.
    const span=hopSpan(a)
    const progress=x=>clamp((x-.071)/(span+.062))
    return (progress(t)-progress(was))*a.speed/cadence(a)
  }
  function footfall(a,prev){
    if(a.speed<=.45)return
    const landing=a.deer?.5:.105+hopSpan(a)
    if(a.deer&&prev-a.phase>.5||prev<landing&&a.phase>=landing&&a.phase-prev<.5)s.emit('gameStep',a)
  }
  function rabbitDetects(a,p,dx,dz,d){
    if(d>19**2)return false
    // Footfalls and moving vehicles can be heard from behind or through cover.
    const low=p.crouch>.7
    let sound=0
    if(p.vehicle)sound=abs(p.vehicle.speed)>.5?18.5:0
    else if(p.sprint>.35)sound=14.5
    else if(p.move>.1)sound=low?1.5:6
    if(d<sound*sound)return true
    // Sense a close approach from any direction. Farther out, check the
    // rabbit's forward and peripheral view from just above the grass.
    const sight=low?5.5:12,close=low?1.1:2.5
    if(d>sight*sight)return false
    if(d>close*close&&dx*cos(a.yaw)-dz*sin(a.yaw)<-.25*Math.sqrt(d))return false
    return clearFrom(p,a.x,a.y+.2,a.z)
  }
  function move(a,dt,prey){
    a.thinking-=dt
    a.alert=max(0,a.alert-dt)
    let nearest=Infinity,threat,threatD2=Infinity
    for(const p of prey){
      const dx=a.x-p.x,dz=a.z-p.z,d=dx*dx+dz*dz
      if(d>176**2)continue
      nearest=min(nearest,d)
      if(d<14&&p.vehicle){contact(a,p);if(!a.alive)return}
      if(a.thinking>0)continue
      if(a.deer){
        const range=19*(p.vehicle?1.85:p.sprint>.35?1.45:p.crouch>.7?.46:1)
        if(d<range*range)startle(a,p.x,p.z,3.4)
      }else if(d<threatD2&&rabbitDetects(a,p,dx,dz,d)){
        threat=p;threatD2=d
      }
    }
    if(nearest===Infinity){
      if(!a.deer)a.alert=a.walk=a.speed=a.phase=0
      return
    }
    if(threat)startle(a,threat.x,threat.z,1.95)
    if(a.thinking<=0)a.thinking=.155+random()*.132
    // Spend the last .85 seconds of an alert watching after the escape.
    const run=a.alert>.85
    if(run)a.heading=a.away+.23*sin(a.id+clock*2.14)
    else if(a.walk>0)a.walk=max(0,a.walk-dt)
    else if((a.deer||nearest<32**2)&&(a.pause-=dt)<=0){
      a.walk=a.deer?1.35+random()*4.5:.65+random()*1.05
      a.pause=a.deer?1.3+random()*5:4+random()*6
      const x=a.x-a.homeX,z=a.z-a.homeZ
      a.heading=x*x+z*z>25**2?atan2(-z,x)+random()-.5:a.yaw+random()*3-1.5
    }
    const fast=a.deer?7.6:4.59,slow=a.deer?1.04:.81
    const want=run?fast:a.walk>0?slow:0
    const delta=turn(a.heading-a.yaw)
    const spin=dt*(run?6.02:2.18)
    if(want>0)a.yaw+=clamp(delta,-spin,spin)
    const goal=want*(1-.88*smooth(.67,2.75,abs(delta)))
    // Finish the current hop, then plant the paws. Letting the phase wrap
    // while braking used to start another hop before speed reached zero.
    if(!a.deer&&!want){
      if(a.speed<.12||a.phase<.071||a.phase>=.105+hopSpan(a)){a.speed=a.phase=0;return}
    }else a.speed+=(goal-a.speed)*(1-Math.exp(-dt*(run?8.2:11)))
    if(a.speed<.024){a.speed=0;if(!a.deer)a.phase=0;return}
    const prev=a.phase,d=stride(a,dt)
    const dx=-cos(a.yaw),dz=sin(a.yaw)
    const r=radius(a),x=a.x+d*dx,z=a.z+d*dz
    const lead=a.deer?.51:.109
    if(!safe(x,z,r,a.y)||!safe(x+lead*dx,z+lead*dz,r)){
      a.away=a.heading=a.yaw+(random()<.5?-1:1)*(1.2+random()*1.24)
      a.yaw+=turn(a.heading-a.yaw)*.14
      a.speed*=.42
      return
    }
    a.x=x;a.z=z;a.y=land.height(x,z)
    footfall(a,prev)
  }
  function remoteStep(a,dt){
    const t=a.target
    if(!t||t.left<=0)return
    const f=min(1,dt/t.left),prev=a.phase
    a.x+=(t.x-a.x)*f;a.z+=(t.z-a.z)*f;a.yaw+=turn(t.yaw-a.yaw)*f
    a.y=land.height(a.x,a.z)
    a.phase=(a.phase+turn((t.phase-a.phase)*PI*2)*f/(PI*2)+1)%1
    a.speed+=(t.speed-a.speed)*f;t.left-=dt
    footfall(a,prev)
  }
  function step(dt,prey=alone){
    bank+=dt
    const guest=s.team&&!s.team.host
    while(bank+1e-8>=1/60){
      const h=1/60
      bank-=h;clock+=h
      for(const a of actors){
        a.hurt=max(0,a.hurt-h*3.52)
        if(a.alive&&a.bleed>0){
          a.bleed-=h
          if((a.dropIn-=h)<=0){drip(a);a.dropIn=.38-.046*a.bleed}
        }
        if(!a.alive){
          fall(a,h)
          if(!guest&&a.deadFor>(a.taken?220:480)&&prey.every(p=>(p.x-a.homeX)**2+(p.z-a.homeZ)**2>175**2&&(p.x-a.x)**2+(p.z-a.z)**2>175**2)
             &&safe(a.homeX,a.homeZ,radius(a))){
            place(a,a.homeX,a.homeZ,a.life+1);s.team?.hunt?.changed(a)
          }
        }else if(guest)remoteStep(a,h)
        else move(a,h,prey)
      }
    }
  }

  function available(a){
    return a&&!a.alive&&!a.taken&&a.deadFor>=fallTime(a)
  }
  function reachable(a,p){
    if(!available(a)||p.phase!=='ground'||p.down||p.swimming||p.vehicle||p.logs||p.ladder||p.climbing)return false
    if((a.x-p.x)**2+(a.z-p.z)**2>(a.deer?2.13:1.89)**2||abs(p.y-1.68-a.y)>1.27)return false
    return clearFrom(p,a.x,a.y+(a.deer?.192:.113),a.z)
  }
  function focus(){
    if(!s.grounded||s.mapOpen||s.mapProgress||s.packOpen||s.packProgress||s.build?.active||s.tending!=null)return
    let best=.853,animal
    const pitch=cos(s.pitch)
    for(const a of actors){
      if(!reachable(a,s))continue
      const x=a.x-s.x,y=a.y+(a.deer?.21:.09)-s.y,z=a.z-s.z
      const aim=(y*sin(s.pitch)-(x*sin(s.yaw)+z*cos(s.yaw))*pitch)/hypot(x,y,z)
      if(aim>best){best=aim;animal=a}
    }
    return animal
  }
  const enough=a=>s.bag.room(food(a))>=portions(a)
  function prompt(){
    const a=s.skinning?.animal??focus()
    if(!a)return ''
    const name=a.deer?'deer':'rabbit'
    if(s.skinning)return kbd('use')+'Skinning '+name+'  ·  '+min(100,Math.floor(s.skinning.time*100/cutTime(a)))+'%'
    if(!enough(a))return 'Make room for '+portions(a)+' × '+goods[food(a)].name
    return kbd('use')+'Hold to skin '+name+'  ·  '+portions(a)+' × '+goods[food(a)].name
  }
  // Only the meat needs room, so a full pack never stops the work. The hide is
  // left beside the carcass when it does not fit, and in a classic run, where
  // there is no cold to keep out. A bone is not worth stopping for.
  function dress(){
    s.learn?.('hide')
    if(!s.hard||s.bag.add('hide',1)){
      s.supplies?.drop(s,{id:'hide',count:1})
      return s.supplies?.drop?'   ·   Hide left on the ground':''
    }
    const bone=!s.bag.add('bone',1)
    if(bone)s.learn?.('bone')
    return ', '+goods.hide.name.toLowerCase()+(bone?' and '+goods.bone.name.toLowerCase():'')
  }
  function reward(id,life){
    const a=actors[id]
    if(!a||a.life!==life)return
    const item=food(a),n=portions(a),left=s.bag.add(item,n)
    if(left)s.supplies?.drop(s,{id:item,count:left})
    const extra=a.deer?dress():''
    s.emit('pickup')
    s.tell('+'+n+' '+goods[item].name+extra+'   ·   ['+key('food')+'] Eat')
  }
  function claim(a,p,life){
    if(!reachable(a,p)||a.life!==life||p.weapon!=='knife'||p.axe)return false
    a.taken=true
    s.team?.hunt?.changed(a)
    return true
  }
  function use(){
    const a=focus()
    if(!a)return false
    if(!enough(a)){s.full();s.keys.delete('KeyE');return true}
    s.equip('knife')
    if(s.axe||s.weapon!=='knife')return false
    s.aim=s.inspect=s.glance=0
    s.reload=-1;s.strike=s.tap=s.stab=s.ads=s.trigger=false
    s.skinning={animal:a,life:a.life,time:0,beat:0,check:0,duration:cutTime(a)}
    s.team?.hunt?.begin(a)
    return true
  }
  function cutDrops(a,beat){
    const offset=(a.deer?.17:.046)*sin(beat)
    spray.cut(a,a.x+offset*cos(a.yaw),a.y+(a.deer?.275:.116),a.z-offset*sin(a.yaw))
  }
  function observeCut(p){
    const beat=p.skinTime>.46?1+Math.floor((p.skinTime-.46)/.578):0
    const changed=beat!==p.was.cut
    p.was.cut=beat
    if(!changed||!beat||hypot(s.x-p.x,s.z-p.z)>36)return false
    let nearest,dist=Infinity
    for(const a of actors){
      if(!reachable(a,p))continue
      const d=hypot(a.x-p.x,a.z-p.z)
      if(d<dist){nearest=a;dist=d}
    }
    if(!nearest)return false
    cutDrops(nearest,beat)
    return true
  }
  function work(dt){
    const k=s.keys,cut=s.skinning
    if(!cut)return
    const a=cut.animal
    cut.check-=dt
    const valid=k.has('KeyE')&&s.phase==='ground'&&!s.down&&!s.mapOpen&&!s.packOpen&&!s.axe&&s.weapon==='knife'&&!s.logs&&
      s.grounded&&!s.ladder&&!s.trigger&&!s.stab&&!s.tap&&!s.ads&&s.hurt<.91&&!s.build?.active&&s.tending==null&&
      !k.has('KeyW')&&!k.has('KeyS')&&!k.has('KeyD')&&!k.has('KeyA')&&available(a)&&a.life===cut.life
    const done=cut.time+dt+1e-9>=cutTime(a)
    if(!valid||(cut.check<=0||done)&&(focus()!==a||!enough(a))){
      s.skinning=null;k.delete('KeyE');s.team?.hunt?.cancel();return
    }
    if(cut.check<=0)cut.check=.08
    cut.time+=dt
    if(cut.time>.46+.578*cut.beat){
      cut.beat++;s.emit('dressGame',a)
      cutDrops(a,cut.beat)
    }
    if(!done)return
    k.delete('KeyE');s.skinning=null
    if(s.team&&!s.team.host)s.team.hunt.finish(a)
    else if(claim(a,s,cut.life))reward(a.id,a.life)
  }
  reset()
  return {actors,view,step,work,observeCut,use,prompt,focus,reset,load,save:()=>actors.map(row),row,apply,damage,impact,trace,sweepRabbit,noise,reachable,claim,reward}
}
