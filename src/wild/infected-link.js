import {advanceGait} from './infected-gait.js'
import {advanceFall} from './infected-fall.js'
import {ROLES,castRole,flinches} from './infected-horde.js'

// The host thinks for every infected. Guests receive small position reports
// and keep the bodies moving between them. Feet, reach and wounds are worked
// out locally from that movement, so nothing slides or stutters.
const {sin,cos,atan2,hypot,exp,min,max,abs,ceil,round,PI}=Math
const stepSize=1/60,size=18,head=4,near=145
// Signed centimetre fractions must also fit the eastern ridge in 16 bits.
const eastScale=56
export const reportKind=2
const turn=a=>atan2(sin(a),cos(a))
const ease=k=>1-exp(-k*stepSize)
const follow=ease(9.5),face=ease(12),catchUp=ease(4)

// What a body is up to, in the two spare bits of its flags.
const moods=[null,'hesitate','searching','ambush']
const moodOf=a=>a.hesitate>0?1:a.searching?2:a.ambush>0?3:0

const xyz=v=>v?[v.x,v.y,v.z]:undefined
export function packHit(hit,amount){
  const a=hit.object
  return {a:a.id,l:a.life,n:amount,p:[hit.x??a.x,hit.y??a.y+1.3,hit.z??a.z],
    d:xyz(hit.normal),r:xyz(hit.rest),v:xyz(hit.direction),w:hit.weapon,c:hit.collision?.speed,t:hit.toss,
    s:hit.stagger>0?hit.stagger:undefined,k:hit.stagger>0?hit.push:undefined}
}
// The shove in a packed hit, checked, for whoever turns it back into one.
export function unpackShove(data){
  if(!(data?.s>0)||!Number.isFinite(data.s))return {}
  const k=Array.isArray(data.k)&&data.k.length===2&&data.k.every(Number.isFinite)?data.k:[0,0]
  const r=max(1,hypot(k[0],k[1])/4)
  return {stagger:min(6,data.s),push:[k[0]/r,k[1]/r]}
}

export function createLink({actors,land,settle,activate,emit,horde,shove,touch}){
  // True on a guest. \`send\` carries hits to the host.
  const link={remote:false,send:()=>{}}
  let order=0,cursor=0,latest=-1,bank=0,clock=0,stamp=0
  const list=[],seen=new Uint32Array(actors.length)
  function reset(){order=cursor=bank=clock=0;latest=-1;for(const a of actors){a.net=null;a.doomed=a.heldUntil=0}}

  // One report for one guest: everything around them, and a few of the rest.
  function report(viewer,crew=[]){
    if(++stamp>=0x7ffffffe){seen.fill(0);stamp=1}
    list.length=0
    const vx=viewer.x,vz=viewer.z,nearSq=near*near
    for(let i=0;i<actors.length;i++){
      const a=actors[i],dx=a.x-vx,dz=a.z-vz
      if(dx*dx+dz*dz<nearSq){list.push(a);seen[a.id]=stamp}
    }
    for(let i=0,sent=0;i<actors.length&&sent<9;i++){
      const a=actors[cursor=(cursor+1)%actors.length]
      if(seen[a.id]!==stamp){list.push(a);seen[a.id]=stamp;sent++}
    }
    const bytes=new Uint8Array(head+size*list.length),v=new DataView(bytes.buffer)
    v.setUint8(0,reportKind);v.setUint16(1,order=(order+1)&65535);v.setUint8(3,list.length)
    for(let i=0;i<list.length;i++){
      const a=list[i],o=head+i*size
      v.setUint8(o,a.id)
      v.setUint8(o+1,(a.alive?1:0)|(a.pursuit?2:0)|(a.attackDoor?4:0)|(a.reaction>.62?8:0)|(a.leading>0?16:0)|(a.fate>0?32:0)|moodOf(a)<<6)
      v.setUint8(o+2,a.life);v.setUint8(o+3,ceil(max(0,min(255,a.health))))
      v.setInt16(o+4,round(a.x*eastScale));v.setInt16(o+6,round(a.y*80));v.setInt16(o+8,round(a.z*80))
      v.setInt16(o+10,round(turn(a.yaw)/PI*32767))
      v.setUint8(o+12,a.alive?min(255,round(max(0,a.speed)*40)):a.fall)
      v.setUint8(o+13,a.attack>0?1+round(min(1,a.attack)*254):0)
      v.setUint8(o+14,min(255,round(a.deadFor*4)))
      v.setUint8(o+15,crew.indexOf(a.prey)&255)
      v.setUint8(o+16,min(255,a.wave))
      v.setUint8(o+17,max(0,ROLES.indexOf(a.role))|(a.stalking?4:0)|(a.stagger>0?8:0)|ceil(min(1,max(0,a.shriek||0))*15)<<4)
    }
    return bytes
  }

  function receive(bytes,crew=[]){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    if(bytes.byteLength<head||v.getUint8(0)!==reportKind)return
    const n=v.getUint8(3),at=v.getUint16(1)
    if(bytes.byteLength!==head+n*size)return
    if(latest>=0&&((at-latest)&65535)>32767)return
    latest=at
    for(let i=0;i<n;i++){
      const o=head+i*size,a=actors[v.getUint8(o)]
      if(!a)continue
      const flags=v.getUint8(o+1),life=v.getUint8(o+2),alive=!!(flags&1)
      const x=v.getInt16(o+4)/eastScale,y=v.getInt16(o+6)/80,z=v.getInt16(o+8)/80
      const deadFor=v.getUint8(o+14)/4,fresh=life!==a.life||!a.net
      if(fresh){
        activate(a,x,z)
        a.life=life;a.y=y;a.doomed=0;a.yaw=v.getInt16(o+10)/32767*PI
        if(!alive){a.alive=false;a.deadFor=deadFor;a.fate=flags&32?1:-1}
      }
      const more=v.getUint8(o+17),role=ROLES[more&3]
      if(a.role!==role||!a.maxHealth)castRole(a,role)
      const net=a.net??={}
      Object.assign(net,{x,y,z,yaw:v.getInt16(o+10)/32767*PI,speed:alive?v.getUint8(o+12)/40:0,at:clock})
      if(!alive){
        a.fall=v.getUint8(o+12);a.fate=flags&32?1:-1;a.yaw=net.yaw
      }
      a.health=min(alive?v.getUint8(o+3):0,a.doomed>clock?0:a.maxHealth)
      a.pursuit=!!(flags&2);a.wave=v.getUint8(o+16)
      a.prey=crew[v.getUint8(o+15)]??null
      if(!alive&&a.alive){
        a.yaw=net.yaw;fell(a,flags&32?1:-1)
        a.deadFor=deadFor
        if(deadFor<1.2)sound('zombieDeath',a)
      }else if(alive&&!a.alive&&a.doomed<=clock){a.alive=true;a.deadFor=0;a.fallPose=null}
      const roused=!a.pursuing&&a.pursuit
      a.pursuing=a.pursuit
      if(!a.alive){a.stalking=a.searching=false;a.stagger=a.shriek=a.hesitate=a.ambush=0;continue}
      behave(a,net,more,moods[flags>>6],roused,fresh)
      const attack=v.getUint8(o+13)
      a.attackDoor=flags&4?(a.attackDoor??{}):null
      if(attack&&!a.attack&&!(a.rest>0)&&!(a.stagger>0)){
        a.attack=max(.001,(attack-1)/254);a.leading=flags&16?1:-1
        a.rest=1.1
        if(!a.attackDoor)sound('zombieLunge',a)
      }
      if(flags&8&&a.reaction<.2&&!fresh){a.reaction=1;a.hurt=.2;sound('zombieHurt',a)}
    }
    touch()
  }
  // The host only says what each body is doing. The cries that go with it
  // are worked out here, once each, from what has changed.
  function behave(a,net,more,mood,roused,fresh){
    const reeling=!!(more&8),shriek=(more>>4)/15,springing=mood==='ambush'&&!(a.ambush>0)
    a.stalking=!!(more&4)
    a.searching=mood==='searching'
    a.hesitate=mood==='hesitate'?max(a.hesitate||0,.4):0
    a.ambush=mood==='ambush'?1:0
    if(springing&&!fresh&&!(a.hissAt>clock)){a.hissAt=clock+7;sound('stalkerHiss',a)}
    if(a.role==='brute'&&roused&&!fresh&&!(a.roarAt>clock)){a.roarAt=clock+12;sound('bruteRoar',a)}
    net.shriek=shriek
    if(!shriek){a.shriek=0;a.howled=false}
    else{
      if(!a.shriek)a.shriek=shriek
      if(shriek>=.38&&!a.howled){a.howled=true;if(!fresh)sound('zombieHowl',a)}
    }
    if(reeling){
      if(!(a.stagger>0)){
        a.stagger=1.5;a.reaction=1;a.hurt=.35;a.attack=0;a.attackDoor=null
        if(!fresh)sound('zombieStagger',a)
      }
      a.stagger=max(a.stagger,.3)
    }else if(!(a.heldUntil>clock))a.stagger=min(a.stagger||0,.3)
  }
  // A shove shows at once. Give the host a moment before believing otherwise.
  const hold=a=>{a.heldUntil=clock+.7}
  function sound(event,a,amount=0,collision){
    emit(event,{x:a.x,y:a.y+1.44*a.scale,z:a.z,actor:a,amount,collision})
  }
  function fell(a,fate){a.alive=false;a.deadFor=0;a.pace=0;a.fate=fate;a.attack=0}

  // Show a hit at once. The host has the last word on whether it was fatal.
  function strike(hit,amount){
    const a=hit.object
    touch()
    if(hit.stagger>0)hold(a)
    if(a.stagger>0){a.reaction=1;a.hurt=max(a.hurt,.2);a.attack=0}
    else if(flinches(a,hit,amount)){a.reaction=1;a.hurt=.2;a.attack=0;a.rest=.49}
    else a.reaction=max(a.reaction,.4)
    const fatal=amount>=a.health
    link.send(packHit(hit,amount))
    if(!fatal){a.health-=amount;sound('zombieHurt',a,amount,hit.collision);return false}
    a.health=0;a.doomed=clock+1.6
    fell(a,a.fate)
    sound('zombieDeath',a,amount,hit.collision)
    return true
  }

  function advance(a,s){
    const dt=stepSize,net=a.net
    if(!a.alive){
      advanceFall(a,dt,emit)
      if(net&&a.deadFor<1.4&&!(a.doomed>clock))settle(a,a.x+(net.x-a.x)*catchUp,a.z+(net.z-a.z)*catchUp)
      return
    }
    a.rest=max(0,a.rest-dt);a.hurt=max(0,a.hurt-dt);a.reaction=max(0,a.reaction-dt*4.7)
    if(a.attack>0&&(a.attack+=dt)>=1)a.attack=0
    a.stagger=max(0,(a.stagger||0)-dt);a.hesitate=max(0,(a.hesitate||0)-dt)
    const low=a.stalking?1:0
    a.crouched=(a.crouched||0)+(low-(a.crouched||0))*.11
    if(abs(low-a.crouched)<.01)a.crouched=low
    if(a.shriek>0&&net)a.shriek+=(net.shriek-a.shriek)*follow
    if(a.pushFor>0)shove?.(a,dt)
    // Its own computer has just seen it pushed. The host will agree shortly.
    if(!net||a.heldUntil>clock&&a.stagger>0){a.speed=0;return}
    const age=min(.42,clock-net.at),lead=net.speed*age*(a.hurt>0?0:1)
    const tx=net.x+sin(net.yaw)*lead,tz=net.z+cos(net.yaw)*lead
    let x=a.x+(tx-a.x)*follow,z=a.z+(tz-a.z)*follow
    if(hypot(tx-a.x,tz-a.z)>5){x=tx;z=tz;a.y=net.y}
    if(abs(net.y-a.y)>1.3)a.y=net.y
    a.yaw+=turn(net.yaw-a.yaw)*face
    const travel=max(0,min(dt*5,(x-a.x)*sin(a.yaw)+(z-a.z)*cos(a.yaw)))
    settle(a,x,z)
    const p=a.prey??s
    a.distance=hypot(p.x-a.x,p.z-a.z)
    const plant=advanceGait(a,travel,dt,p,!!a.attackDoor)
    if(plant&&hypot(s.x-a.x,s.z-a.z)<16)emit('zombieStep',{x:a.x,y:a.y,z:a.z,actor:a,amount:a.speed})
    if(a.pursuit&&a.distance<25&&!(a.callAt>clock)){
      if(a.callAt>=0&&a.called)sound('zombieGrowl',a)
      a.called=true;a.callAt=clock+4.2+Math.random()*6.7
    }
  }
  function step(s,dt,contact){
    bank+=dt
    while(bank+1e-9>=stepSize){
      bank-=stepSize;clock+=stepSize
      let moved=false
      for(let i=0;i<actors.length;i++){
        const a=actors[i]
        if(a.alive&&a.net&&(a.x-s.x)**2+(a.z-s.z)**2>8281){
          // Out of sight. Take fresh reports as they are and skip 60 Hz gait/terrain.
          if(clock-a.net.at<.05){a.x=a.net.x;a.y=a.net.y;a.z=a.net.z;a.yaw=a.net.yaw}
          continue
        }
        moved=true
        if(contact)contact(a)
        advance(a,s)
      }
      if(moved)touch()
    }
  }
  return Object.assign(link,{report,receive,strike,step,reset,hold})
}
