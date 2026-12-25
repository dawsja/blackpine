import {backpacks} from './inventory.js'
import {firearms} from './simulation.js'
import {maxPlayers} from './squad.js'

// Small binary reports about one player, sent many times a second. Every
// number is clamped on the way in, so a damaged or hostile packet can at
// worst put a figure in an odd place.
const {round,min,max,floor,ceil,hypot,PI,sin,cos,atan2}=Math
const tau=2*PI
export const playerKind=1,shotKind=3
export const phases=['cabin','fall','chute','ground','drive','lost']
const weapons=['knife',...firearms],packs=[null,...Object.keys(backpacks)]
const phaseId=Object.create(null)
for(let i=0;i<phases.length;i++)phaseId[phases[i]]=i
const weaponId=Object.create(null)
for(let i=0;i<weapons.length;i++)weaponId[weapons[i]]=i
const packId=Object.create(null)
for(let i=1;i<packs.length;i++)packId[packs[i]]=i
export const playerSize=82,carSize=48
const wrap=a=>atan2(sin(a),cos(a))
const byte=x=>round(255*min(1,max(0,x||0)))
const short=(x,k)=>round(min(32767,max(-32767,(x||0)*k)))
const word=(x,k=1)=>round(min(65535,max(0,(x||0)*k)))
const clampF32=(x,limit)=>Number.isFinite(x)?min(limit,max(-limit,x)):0
const inv255=1/255,inv256=1/256,inv512=1/512,inv12000=1/12000,inv30000=1/30000,inv60000=1/60000,piOver32767=PI/32767

export function writePlayer(s,id,stamp,car=-1,scratch=null){
  const driving=car>=0&&s.vehicle&&!(s.seat>0)
  let bytes,v
  if(scratch){
    bytes=driving?scratch.b130:scratch.b82
    v=driving?scratch.v130:scratch.v82
  }else{
    bytes=new Uint8Array(playerSize+(driving?carSize:0))
    v=new DataView(bytes.buffer)
  }
  v.setUint8(0,playerKind)
  v.setUint8(1,id)
  v.setUint32(2,stamp>>>0)
  v.setFloat32(6,Number.isFinite(s.x)?s.x:0)
  v.setFloat32(10,Number.isFinite(s.y)?s.y:0)
  v.setFloat32(14,Number.isFinite(s.z)?s.z:0)
  v.setFloat32(18,Number.isFinite(s.bob)?s.bob:0)
  v.setInt16(22,short(wrap(s.yaw)/PI,32767))
  v.setInt16(24,short(s.pitch,12000))
  v.setInt16(26,short(s.vx,256))
  v.setInt16(28,short(s.vy,256))
  v.setInt16(30,short(s.vz,256))
  v.setInt16(32,short(s.roll,12000))
  v.setInt16(34,short(s.lean,30000))
  v.setUint16(36,word(s.phaseTime,100))
  v.setUint16(38,word(min(s.skinning?.time??s.fireAge,60),1000))
  v.setUint16(40,word(s.landAge,1000))
  v.setUint16(42,word(s.waterDepth,1000))
  // Swimming and climbing are exclusive. Reuse the stroke phase for rail
  // progress so a viewer can recover the exact 0.7 m grid datum.
  v.setUint8(44,byte(s.ladder?s.ladder.height/2.8:((s.swimPhase||0)%tau)/tau))
  v.setUint8(45,phaseId[s.phase]??0)
  const tool=s.axe
  v.setUint8(46,(weaponId[s.weapon]??0)|(tool==='axe'?64:tool==='hatchet'?128:0))
  const slots=s.slots
  v.setUint8(47,weaponId[slots[0]]??0)
  v.setUint8(48,weaponId[slots[1]]??0)
  v.setUint8(49,weaponId[slots[2]]??0)
  // The high bit of the pack index carries the flame independently of the lamp.
  v.setUint8(50,((s.worn&&packId[s.worn])||0)|(s.torchLit?128:0))
  v.setUint8(51,s.reload>=0?1+floor(min(.999,s.reload)*254):0)
  v.setUint8(52,ceil(min(100,max(0,s.health))))
  v.setUint8(53,s.vehicle?car+1:0)
  // Seat, logs and rail or paper state share one byte. Ladders have a
  // cardinal facing even when the player's head is turned away.
  const logs=s.logs===2?2:s.logs===1?1:0
  const climb=s.ladder?16|((round((s.ladder.yaw??s.yaw)*2/PI)&3)<<5):0
  const steel=climb&&s.build?.pieces?.get(s.ladder.id)?.tier===3?128:0
  // A reader can't climb. Reuse rail finish and facing bits to select a print.
  const plans=!climb&&s.build?.book?.visible?128:0
  const crafting=!climb&&s.crafting?.visible?64:0
  const reading=!climb&&s.notePage?.visible?32:0
  v.setUint8(54,(s.seat&3)|(logs<<2)|climb|steel|plans|crafting|reading)
  // A field cut and a revive are mutually exclusive. 254 repurposes the
  // fire clock for the knife stroke without extending the player packet.
  v.setUint8(55,s.skinning?254:s.tending==null?255:s.tending)
  v.setUint8(56,byte((s.bleed||0)/60))
  v.setUint8(57,
    (s.down?1:0)|(s.grounded?2:0)|(s.swimming?4:0)|(s.secondary?8:0)|
    (s.lit?16:0)|(s.mapOpen?32:0)|(s.packOpen?64:0)|(s.storing?128:0))
  v.setUint16(58,word(s.kills))
  v.setFloat32(60,Number.isFinite(s.survived)?s.survived:0)
  v.setUint8(64,byte(s.crouch))
  v.setUint8(65,byte(s.sprint))
  v.setUint8(66,byte(s.aim))
  v.setUint8(67,byte(s.move))
  v.setUint8(68,byte(s.inspect))
  v.setUint8(69,byte(s.draw))
  v.setUint8(70,byte(s.mapProgress))
  v.setUint8(71,byte(s.packProgress))
  v.setUint8(72,byte(s.swimBlend))
  v.setUint8(73,byte(s.swimSprint))
  v.setUint8(74,byte(s.swimSpeed))
  v.setUint8(75,byte(s.open))
  v.setUint8(76,byte(s.brakeL))
  v.setUint8(77,byte(s.brakeR))
  v.setUint8(78,byte(s.dive))
  v.setUint8(79,byte(s.tend))
  // Custom locker IDs are strings and travel on the reliable lock channel.
  const room=s.storing&&s.storage?s.storage():s.home?.()
  v.setUint16(80,Number.isInteger(room?.id)?room.id:65535)
  if(driving){
    const c=s.vehicle
    v.setFloat32(82,Number.isFinite(c.x)?c.x:0)
    v.setFloat32(86,Number.isFinite(c.y)?c.y:0)
    v.setFloat32(90,Number.isFinite(c.z)?c.z:0)
    const dist=c.distance%1e5,odo=c.odometer%1e6
    v.setFloat32(94,Number.isFinite(dist)?dist:0)
    v.setFloat32(98,Number.isFinite(odo)?odo:0)
    v.setInt16(102,short(wrap(c.yaw)/PI,32767))
    v.setInt16(104,short(c.speed,512))
    v.setUint16(106,word(c.rpm))
    v.setInt16(108,short(c.steer,12000))
    v.setInt16(110,short(c.wheelTurn,12000))
    v.setInt16(112,short(c.throttle,12000))
    v.setInt16(114,short(c.brake,12000))
    v.setInt16(116,short(c.pitch,12000))
    v.setInt16(118,short(c.roll,12000))
    const susp=c.suspension
    v.setInt16(120,short(susp[0],60000))
    v.setInt16(122,short(susp[1],60000))
    v.setInt16(124,short(susp[2],60000))
    v.setInt16(126,short(susp[3],60000))
    v.setUint8(128,c.gear+8)
    v.setUint8(129,byte(c.impact/30))
  }
  return bytes
}
export function makePlayerScratch(){
  const b82=new Uint8Array(playerSize),b130=new Uint8Array(playerSize+carSize)
  return {b82,v82:new DataView(b82.buffer),b130,v130:new DataView(b130.buffer)}
}
export function readPlayer(bytes,out=null){
  const len=bytes.byteLength
  if(len!==playerSize&&len!==playerSize+carSize)return null
  const v=new DataView(bytes.buffer,bytes.byteOffset,len)
  if(v.getUint8(0)!==playerKind)return null
  const id=v.getUint8(1)
  if(id>=maxPlayers)return null
  const p=out??{
    id:0,stamp:0,t:0,x:0,y:0,z:0,bob:0,yaw:0,pitch:0,vx:0,vy:0,vz:0,roll:0,lean:0,
    phaseTime:0,fireAge:0,landAge:0,waterDepth:0,swimPhase:0,phase:'ground',weapon:'knife',
    slots:[null,null,null,'knife'],worn:null,reload:-1,health:100,car:-1,seat:0,logs:0,climbing:false,steelRail:false,ladderYaw:0,ladderBase:0,tending:null,bleed:0,
    plans:false,crafting:false,reading:false,down:false,grounded:false,swimming:false,secondary:false,lit:false,torchLit:false,mapOpen:false,packOpen:false,storing:false,
    kills:0,survived:0,crouch:0,sprint:0,aim:0,move:0,inspect:0,draw:0,mapProgress:0,packProgress:0,
    swimBlend:0,swimSprint:0,swimSpeed:0,open:0,brakeL:0,brakeR:0,dive:0,tend:0,room:-1,drive:null
  }
  p.id=id
  p.stamp=v.getUint32(2)
  p.x=clampF32(v.getFloat32(6),2000)
  p.y=clampF32(v.getFloat32(10),2000)
  p.z=clampF32(v.getFloat32(14),2000)
  p.bob=clampF32(v.getFloat32(18),1e6)
  p.yaw=v.getInt16(22)*piOver32767
  p.pitch=v.getInt16(24)*inv12000
  p.vx=v.getInt16(26)*inv256
  p.vy=v.getInt16(28)*inv256
  p.vz=v.getInt16(30)*inv256
  p.roll=v.getInt16(32)*inv12000
  p.lean=v.getInt16(34)*inv30000
  p.phaseTime=v.getUint16(36)*.01
  p.fireAge=v.getUint16(38)*.001
  p.landAge=v.getUint16(40)*.001
  p.waterDepth=v.getUint16(42)*.001
  p.swimPhase=v.getUint8(44)*inv255*tau
  p.phase=phases[v.getUint8(45)]??'ground'
  const hand=v.getUint8(46)
  p.weapon=weapons[hand&63]??'knife'
  p.axe=hand===64?'axe':hand===128?'hatchet':null
  const slots=p.slots,s0=v.getUint8(47),s1=v.getUint8(48),s2=v.getUint8(49)
  slots[0]=s0?weapons[s0]??null:null
  slots[1]=s1?weapons[s1]??null:null
  slots[2]=s2?weapons[s2]??null:null
  slots[3]='knife'
  const pack=v.getUint8(50)
  p.worn=packs[pack&127]??null
  p.torchLit=!!(pack&128)
  const reload=v.getUint8(51)
  p.reload=reload?(reload-1)/254:-1
  p.health=min(100,v.getUint8(52))
  p.car=v.getUint8(53)-1
  const seat=v.getUint8(54)
  p.seat=seat&3
  p.logs=min(2,(seat>>2)&3)
  p.climbing=!!(seat&16)
  p.ladderYaw=p.climbing?((seat>>5)&3)*PI/2:0
  p.steelRail=p.climbing&&!!(seat&128)
  p.plans=!p.climbing&&!!(seat&128)
  p.crafting=!p.climbing&&!!(seat&64)
  p.reading=!p.climbing&&!!(seat&32)
  p.ladderBase=p.climbing?round((p.y-1.68-v.getUint8(44)*inv255*2.8)/.7)*.7:0
  if(p.climbing)p.swimPhase=0
  const tending=v.getUint8(55)
  p.tending=tending<maxPlayers?tending:null
  p.skinTime=tending===254?p.fireAge:0
  if(tending===254)p.fireAge=9
  p.bleed=v.getUint8(56)*inv255*60
  const bits=v.getUint8(57)
  p.down=!!(bits&1);p.grounded=!!(bits&2);p.swimming=!!(bits&4);p.secondary=!!(bits&8)
  p.lit=!!(bits&16);p.mapOpen=!!(bits&32);p.packOpen=!!(bits&64);p.storing=!!(bits&128)
  p.kills=v.getUint16(58)
  p.survived=max(0,clampF32(v.getFloat32(60),1e6))
  p.crouch=v.getUint8(64)*inv255
  p.sprint=v.getUint8(65)*inv255
  p.aim=v.getUint8(66)*inv255
  p.move=v.getUint8(67)*inv255
  p.inspect=v.getUint8(68)*inv255
  p.draw=v.getUint8(69)*inv255
  p.mapProgress=v.getUint8(70)*inv255
  p.packProgress=v.getUint8(71)*inv255
  p.swimBlend=v.getUint8(72)*inv255
  p.swimSprint=v.getUint8(73)*inv255
  p.swimSpeed=v.getUint8(74)*inv255
  p.open=v.getUint8(75)*inv255
  p.brakeL=v.getUint8(76)*inv255
  p.brakeR=v.getUint8(77)*inv255
  p.dive=v.getUint8(78)*inv255
  p.tend=v.getUint8(79)*inv255
  const home=v.getUint16(80)
  p.room=home===65535?-1:home
  if(len===playerSize+carSize){
    const c=p._drive??(p._drive={x:0,y:0,z:0,distance:0,odometer:0,yaw:0,speed:0,rpm:0,
      steer:0,wheelTurn:0,throttle:0,brake:0,pitch:0,roll:0,suspension:[0,0,0,0],gear:1,impact:0})
    p.drive=c
    c.x=clampF32(v.getFloat32(82),2000)
    c.y=clampF32(v.getFloat32(86),2000)
    c.z=clampF32(v.getFloat32(90),2000)
    c.distance=clampF32(v.getFloat32(94),1e6)
    c.odometer=clampF32(v.getFloat32(98),1e6)
    c.yaw=v.getInt16(102)*piOver32767
    c.speed=v.getInt16(104)*inv512
    c.rpm=v.getUint16(106)
    c.steer=v.getInt16(108)*inv12000
    c.wheelTurn=v.getInt16(110)*inv12000
    c.throttle=v.getInt16(112)*inv12000
    c.brake=v.getInt16(114)*inv12000
    c.pitch=v.getInt16(116)*inv12000
    c.roll=v.getInt16(118)*inv12000
    const susp=c.suspension
    susp[0]=v.getInt16(120)*inv60000
    susp[1]=v.getInt16(122)*inv60000
    susp[2]=v.getInt16(124)*inv60000
    susp[3]=v.getInt16(126)*inv60000
    c.gear=min(4,max(-1,v.getUint8(128)-8))
    c.impact=v.getUint8(129)*inv255*30
  }else p.drive=null
  return p
}

// A single shot or slash, for the sound, the flash and the mark it leaves.
export const shotSize=26
export function writeShot(id,stamp,weapon,heavy,origin,axis){
  const bytes=new Uint8Array(shotSize),v=new DataView(bytes.buffer)
  v.setUint8(0,shotKind);v.setUint8(1,id);v.setUint32(2,stamp>>>0)
  v.setUint8(6,weaponId[weapon]??0);v.setUint8(7,heavy?1:0)
  v.setFloat32(8,origin.x);v.setFloat32(12,origin.y);v.setFloat32(16,origin.z)
  v.setInt16(20,short(axis.x,32767));v.setInt16(22,short(axis.y,32767));v.setInt16(24,short(axis.z,32767))
  return bytes
}
export function readShot(bytes){
  if(bytes.byteLength!==shotSize)return null
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(v.getUint8(0)!==shotKind||v.getUint8(1)>=maxPlayers)return null
  const ox=v.getFloat32(8),oy=v.getFloat32(12),oz=v.getFloat32(16)
  const dx=v.getInt16(20)/32767,dy=v.getInt16(22)/32767,dz=v.getInt16(24)/32767
  const len=hypot(dx,dy,dz)
  if(!(Math.abs(ox)<2000&&Math.abs(oy)<2000&&Math.abs(oz)<2000)||len<.5)return null
  const inv=1/len
  return {id:v.getUint8(1),stamp:v.getUint32(2),weapon:weapons[v.getUint8(6)]??'knife',heavy:!!v.getUint8(7),
    origin:{x:ox,y:oy,z:oz},axis:{x:dx*inv,y:dy*inv,z:dz*inv}}
}
