// Loss-tolerant movement and an ordered channel for wounds, carcasses,
// regrowth and the one-time food receipt. Poses never resurrect a carcass.
import {guns} from './simulation.js'
import {cutTime} from './wildlife.js'
const {hypot,round,atan2,cos,sin,PI}=Math
export const herdKind=4
const header=3,stride=11
const triple=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
const array=v=>[v.x,v.y,v.z]
const vector=p=>({x:p[0],y:p[1],z:p[2]})
const wrap=yaw=>atan2(sin(yaw),cos(yaw))
export function createHunt(s,session,crew){
  const host=session.role==='host',herd=s.wildlife,attempts=new Map(),shots=new Map()
  if(!herd)return null
  let serial=0,last=null,waiting=null
  function report(p){
    const data=new Uint8Array(header+stride*herd.actors.length),v=new DataView(data.buffer)
    let k=header
    v.setUint8(0,herdKind);v.setUint16(1,++serial)
    for(const a of herd.actors){
      if(!a.alive||(a.x-p.x)**2+(a.z-p.z)**2>(a.deer?197:118)**2)continue
      v.setUint8(k,a.id);v.setUint8(k+1,a.life)
      v.setInt16(k+2,round(a.x*56));v.setInt16(k+4,round(a.z*56))
      v.setInt16(k+6,round(wrap(a.yaw)*32767/PI))
      v.setUint8(k+8,round(a.phase*255));v.setUint8(k+9,round(a.speed*28))
      v.setUint8(k+10,+(a.alert>0));k+=stride
    }
    return k===header?null:data.subarray(0,k)
  }
  function receive(bytes){
    if(host||bytes.length<header||(bytes.length-header)%stride)return
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length),stamp=v.getUint16(1)
    if(last!=null&&((stamp-last-1)&65535)>=32767)return
    last=stamp
    for(let k=header;k<bytes.length;k+=stride){
      const a=herd.actors[bytes[k]]
      if(!a?.alive||bytes[k+1]!==a.life%256)continue
      const x=v.getInt16(k+2)/56,z=v.getInt16(k+4)/56,yaw=v.getInt16(k+6)*PI/32767
      const speed=bytes[k+9]/28,phase=bytes[k+8]/255
      a.alert=bytes[k+10]?1:0
      if((x-a.x)**2+(z-a.z)**2>6.25)Object.assign(a,{x,z,y:s.land.height(x,z),yaw,speed,phase})
      a.target={x,z,yaw,speed,phase,left:1/12}
    }
  }
  function changed(a,hit,amount){
    if(!host)return
    session.send('wildState',[herd.row(a),hit?[hit.x,hit.y,hit.z,array(hit.normal),hit.direction&&array(hit.direction),hit.weapon,amount]:null])
  }
  function wildState(data,from){
    if(host||from!==0||!Array.isArray(data))return
    const a=herd.apply(data[0]),h=data[1]
    if(!a||!Array.isArray(h)||!triple(h[3])||!h.slice(0,3).every(Number.isFinite)||!Number.isFinite(h[6]))return
    herd.impact(a,{x:h[0],y:h[1],z:h[2],normal:vector(h[3]),direction:triple(h[4])?vector(h[4]):null,
      object:a,weapon:h[5],collision:h[5]==='vehicle'},h[6])
  }
  function shoot(a,hit){
    session.send('wildHit',[a.id,a.life,hit.weapon,array(hit),array(hit.normal),array(hit.direction),array(hit.rest),!!s.secondary])
  }
  function wildHit(data,from){
    if(!host||!Array.isArray(data))return
    const [id,life,weapon,point,n,d,rest,heavy]=data,a=herd.actors[id],v=crew[from],p=v?.latest??v
    if(!Number.isInteger(id)||!a?.alive||life!==a.life||!p||p.phase!=='ground'||p.down||p.swimming||
       !Object.hasOwn(guns,weapon)||!triple(point)||!triple(n)||!triple(d)||!triple(rest))return
    const blade=weapon==='knife'
    if(weapon!==p.weapon&&weapon!==v.weapon)return
    const [x,y,z]=point,dist=hypot(p.x-x,p.y-y,p.z-z)
    if(dist>(blade?2.47:346)||hypot(a.x-x,a.z-z)>(a.deer?1.24:.47)+a.speed*.44||Math.abs(y-a.y)>(a.deer?2.03:.74))return
    // Validate from the shooter's last reported eye. The hit on the skin
    // may lag a running animal, so allow travel but never shoot through cover.
    const axis={x:(x-p.x)/dist,y:(y-p.y)/dist,z:(z-p.z)/dist}
    if(dist<.02||s.ballistics?.(p,axis)?.distance<dist-.12)return
    const g=guns[weapon],last=shots.get(from)
    if(last&&s.time-last.time<g.interval*.56){
      if(weapon!=='shotgun'||last.weapon!==weapon||last.n>=7)return
      last.n++
    }else shots.set(from,{time:s.time,weapon,n:1})
    const head=a.deer?rest[1]>1.125&&rest[1]<1.354&&rest[0]<-.632:rest[1]>.16&&rest[1]<.266&&rest[0]<-.1
    const amount=(blade&&heavy?103:g.damage)*(head?3.65:1)
    herd.damage({object:a,weapon,x,y,z,normal:vector(n),direction:vector(d),rest:vector(rest),head},amount,true)
  }
  function wildCut(data,from){
    if(!host||!Array.isArray(data))return
    const [op,id,life]=data,p=crew[from]?.latest??crew[from],a=herd.actors[id]
    const prev=attempts.get(from)
    attempts.delete(from)
    if(!p||op==='cancel'||!Number.isInteger(id)||!a||a.life!==life)return
    if(op==='begin'){
      if(herd.reachable(a,p))attempts.set(from,{a,life,at:s.time})
    }else if(op==='finish'){
      const age=s.time-(prev?.at??-Infinity)
      const ok=prev?.a===a&&prev.life===life&&age>=cutTime(a)-.27&&age<cutTime(a)+3&&herd.claim(a,p,life)
      session.send('wildFood',[id,life,!!ok],from)
    }
  }
  function wildFood(data,from){
    if(host||from!==0||!waiting||!Array.isArray(data)||waiting[0]!==data[0]||waiting[1]!==data[1])return
    waiting=null
    if(data[2])herd.reward(data[0],data[1])
    else s.tell('Unable to skin that animal')
  }
  return {inbox:{wildHit,wildState,wildCut,wildFood},report,receive,changed,shoot,
    leave(id){attempts.delete(id);shots.delete(id)},
    begin(a){if(!host)session.send('wildCut',['begin',a.id,a.life])},
    cancel(){if(!host)session.send('wildCut',['cancel'])},
    finish(a){waiting=[a.id,a.life];session.send('wildCut',['finish',...waiting])}}
}
