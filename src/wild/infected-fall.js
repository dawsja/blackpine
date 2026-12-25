import * as T from 'three'
import {clamp,smooth,lerp} from './land.js'
import {floorAt} from './footing.js'
import {pivots} from './figure.js'

const {PI,sin,cos,atan2,asin,acos,hypot,min,max,abs}=Math
const half=PI*.5
const left=1,head=2,low=4,roll=8

// After a kill the speed byte in a position report is free. Use it to keep
// the shoulder, hit height and timing of a fall the same for the whole squad.
export function beginFall(a,hit,nav){
  a.rammed=!!hit.collision
  const d=hit.direction,n=hit.normal
  const dx=d?.x??-n.x,dz=d?.z??-n.z,s=sin(a.yaw),c=cos(a.yaw)
  const along=dx*s+dz*c,across=dx*c-dz*s
  const y=hit.rest?.y??((hit.y??a.y+1.25)-a.y)/a.scale
  const high=hit.head||y>1.53,knee=y<.88
  const variant=(a.id*7+a.life*13+Math.floor(a.phase*5))&15
  const offset=hit.rest?.x??0
  const side=Math.sign(across+2.9*offset+.29*a.tilt)||a.leading
  const twist=abs(across)>.53||abs(offset)>.146||variant%4===1
  a.fall=variant*16|(side>0?left:0)|(high?head:0)|(knee?low:0)|(twist?roll:0)
  // Momentum can carry a runner through a hit. A low hit takes the
  // supporting knee out first. A high one more often rocks the head back.
  const forward=along+.65*min(2.6,a.speed)+(knee?1.34:0)-(high?.54:0)+.22*a.tilt>0
  a.fate=forward?-1:1
  const dir=-a.fate
  const turn=dir*(.52*across+side*(twist?.28:.076))
  // Keep the long axis of the body clear of walls and closed doors.
  const distance=forward?1.46:1.12
  for(const delta of [turn,0,.63,-.63,1.16,-1.16,half,-half]){
    const yaw=a.yaw+delta,x=dir*sin(yaw)*a.scale,z=dir*cos(yaw)*a.scale
    if(!nav.pass(a.x+x*.64,a.z+z*.64,false,a.y)||
       !nav.pass(a.x+x*distance,a.z+z*distance,false,a.y)||
       !nav.pass(a.x-x*.72,a.z-z*.72,false,a.y))continue
    a.yaw=yaw
    break
  }
}

export const fallDuration=style=>.98+(style>>4)*.014-(style&head?.143:0)-(style&low?.085:0)
export const settledAt=1.34

// Drive contact sounds from simulation time. They play once even if a
// frame is skipped or the camera turns away during the collapse.
export function advanceFall(a,dt,emit){
  const before=a.deadFor
  a.deadFor+=dt
  a.reaction=max(0,a.reaction-dt*4.8)
  // The driver's vehicle strike already includes the second impact.
  if(before>1||a.rammed)return
  const length=fallDuration(a.fall),first=(a.fate<0?.44:.535)*length,last=.782*length
  const body=before<last&&a.deadFor>=last
  if(body||before<first&&a.deadFor>=first){
    emit('zombieFall',{actor:a,x:a.x,y:a.y,z:a.z,body})
  }
}

const q=new T.Quaternion(),twistQ=q.clone(),euler=new T.Euler()
const origin=new T.Vector3(),unit=new T.Vector3(1,1,1),up=new T.Vector3(0,1,0)
const down=new T.Vector3(0,-1,0)
const correct=pivots.map((p,i)=>{
  if(![4,5,6,10,11,12].includes(i))return null
  const end=pivots[i===6?16:i===12?18:i+1]
  return new T.Quaternion().setFromUnitVectors(new T.Vector3().fromArray(end).sub(origin.fromArray(p)).normalize(),down)
})

// The saved matrices are the same ones used for the last shot's ray test.
// Retain rotations, never interpolate two skin matrices (that shortens bones).
function capture(a){
  const joint=id=>new T.Vector3(...pivots[id]).applyMatrix4(a.joints[id])
  const w=a.world.elements,yaw=atan2(w[8],w[10])-a.yaw
  return {turn:atan2(sin(yaw),cos(yaw)),pelvis:joint(0),boots:[joint(9),joint(15)],
    rotation:a.joints.map(m=>new T.Quaternion().setFromRotationMatrix(m))}
}

// A ballistic descent into contact, followed by one damped rebound.
// The rebound stops exactly, even when the pose is sampled at a low rate.
function descent(start,end,t){return clamp((t-start)/(end-start))**2}
function recoil(t,at,length){
  const u=clamp((t-at)/length)
  return 4*u*(1-u)
}
function orient(pitch,yaw=0,roll=0){
  q.setFromEuler(euler.set(pitch,yaw,0,'YXZ'))
  if(roll)q.multiply(twistQ.setFromAxisAngle(up,roll))
}

// Build the pose in metres in a frame aligned with the ground. Each segment
// rotates independently, about its actual parent socket in the skinned rig.
export function poseFall(a,land,parent,offsets){
  const m=a.joints,style=a.fall||0
  const start=a.fallPose??=capture(a)
  const t=a.deadFor/fallDuration(style),front=a.fate<0,dir=front?1:-1
  const side=style&left?1:-1,high=style&head,knee=style&low,twisted=style&roll
  const r=(style>>4)/15
  const drop=descent(.074,front?.44:.535,t)
  const tip=descent(.35,.782,t)
  const turn=a.yaw+start.turn*(1-smooth(.065,.78,t))
  const s=sin(turn),c=cos(turn),size=a.scale
  function floor(x,z){
    const h=floorAt(land,a.x+(x*c+z*s)*size,a.z+(z*c-x*s)*size,a.y)
    return clamp((h-a.y)/size,-.56,.56)
  }
  const align=smooth(.035,.415,t)
  const length=front?1.26:1
  const base=floor(0,0),dz=(floor(0,dir*length)-floor(0,-dir*.7))*dir/(length+.7)
  const dx=(floor(.42,dir*.25)-floor(-.42,dir*.25))/.84
  q.setFromEuler(euler.set(-Math.atan(dz)*align,turn,Math.atan(dx)*align,'YXZ'))
  a.world.compose(origin.set(a.x,a.y+base*align*size,a.z),q,unit.setScalar(size))
  unit.setScalar(1)
  function attach(id,weight=1){
    if(weight<1)q.slerp(start.rotation[id],1-weight)
    if(id)origin.copy(offsets[id]).applyMatrix4(m[parent[id]])
    m[id].compose(origin,q,unit)
  }
  const kick=recoil(t,0,.253),limp=smooth(.075,.34,t)
  const load=smooth(.08,.54,t)
  const lean=side*(twisted?.36+.25*r:.082+.14*r)
  const fold=front?smooth(.441,.798,t):0
  const bend=1.435*fold
  const seated=front?.079+.417*cos(bend):.134
  const hipBounce=(front?.021:.044)*recoil(t,front?.44:.535,.154)
  const y=lerp(start.pelvis.y,seated,drop)+hipBounce+.018*recoil(t,.8,.135)
  const z=lerp(start.pelvis.z,front?.115+.402*sin(bend):-.137-.105*r,load)
  const x=lerp(start.pelvis.x,side*(twisted?.156:.071),load)
  const hipPitch=front?.24*load+1.31*fold:-1.49*smooth(.13,.654,t)
  orient(hipPitch,0,-dir*lean*.61*load)
  origin.set(x,y,z)
  attach(0,smooth(0,.25,t))

  // The pelvis stops first. The shoulders continue through the fall,
  // rolling on to one side as the ribs meet the surface.
  const shoulder=recoil(t,.782,.148)
  const swing=side*(twisted?.37:.16)*recoil(t,.02,.65)
  const twist=-dir*lean*(smooth(.24,.71,t)+.32*shoulder)
  const arch=(front?.25+.59*load:-.56*load+.086)*(1-tip)
  const pitch=arch+dir*(1.581-.095*abs(lean))*tip-.37*kick-dir*.136*shoulder
  orient(pitch,swing,twist)
  attach(1,smooth(0,.131,t))
  // The head trails the shoulders, then turns and settles on one cheek.
  const neck=descent(.442,.838,t)
  const whip=(high?.72:.35)*recoil(t,.018,.234)
  const curl=(front?.68:-.11)*load+.24*recoil(t,.27,.72)
  const rest=front?1.78:-1.81
  orient(lerp(curl,rest,neck)-whip-dir*.185*recoil(t,.838,.157),
    -.16*swing,side*lerp(.32*kick,front?1.22+.18*r:.38+.58*r,smooth(.36,1.07,t)))
  attach(2,smooth(.008,.112,t))
  q.setFromRotationMatrix(m[2]).multiply(twistQ.setFromAxisAngle(origin.set(1,0,0),.115+.16*recoil(t,.18,.85)))
  attach(3,smooth(.02,.23,t))

  for(let i=0;i<2;i++){
    const sign=i?1:-1,arm=i?10:4,leg=arm+3
    const heavy=side===sign
    const delay=heavy?0:.093+.048*r
    const foot=start.boots[i],hip=origin.copy(offsets[leg]).applyMatrix4(m[0])
    const h=hip.y,hz=hip.z
    // Plant the loaded boot. Solve the two equal leg lengths until the
    // knee hits, then pivot over the knee or let the heel skid forwards.
    const spread=sign*(.045+(.19+.18*r)*(heavy?.59:1)*smooth(.16,.93,t))
    const reach=.417*cos(spread)
    let thigh,shin,ankle,rollOut
    if(front){
      const plant=smooth(.148,.44,t)
      const lift=(heavy?.105:.183)*recoil(t,.564+delay,.452)
      rollOut=sign*(.08+1.29*smooth(.436+delay,1.13+delay,t))
      ankle=lerp(.065,1.38,plant)+.63*fold
      const heel=lerp(foot.y,.193,plant)+lift-.098*smooth(.56+delay,1.14+delay,t)
      const span=lerp(foot.z,-.274+(heavy?.01:-.056),plant)-hz
      const angle=-atan2(span,h-heel)
      const flex=acos(clamp(hypot(span,h-heel)/(2*reach),.001,.9999))
      const over=smooth(.326,.454,t)
      thigh=lerp(angle-flex,acos(clamp((h-.075)/reach,-.45,1)),over)
      const kneeHeight=h-reach*cos(thigh)
      shin=lerp(angle+flex,acos(clamp((kneeHeight-heel)/reach,-.84,1)),over)
    }else{
      const slide=smooth((knee?.12:.193)+delay*.48,(heavy?.743:.98)+.07*r,t)
      const skid=heavy?.827:.687+.117*r
      const span=max(.39*smooth(.27,.568,t),lerp(foot.z-hz,skid*cos(spread),slide))
      const lift=(heavy?.034:.096)*recoil(t,.535+delay,.338)
      const heel=lerp(foot.y,.099,limp)+lift
      const angle=-atan2(span,h-heel)
      const flex=acos(clamp(hypot(span,h-heel)/(2*reach),.001,.9999))
      thigh=angle-flex;shin=angle+flex
      ankle=-1.36*slide+.12*recoil(t,.79+delay,.22)
      rollOut=sign*(.13+(.52+.69*r)*smooth(.42+delay,1.17+delay,t))
    }
    const legWeight=smooth(.018,.194+delay*.47,t)
    q.setFromEuler(euler.set(thigh,0,spread,'XYZ'));attach(leg,legWeight)
    q.setFromEuler(euler.set(shin,0,spread,'XYZ'));attach(leg+1,legWeight)
    orient(ankle,0,rollOut);attach(leg+2,legWeight)

    // Give each arm a separate arc. Limit the downward angle of each
    // segment using the height of its socket, so elbows and hands stop
    // at the floor while the shoulder keeps descending.
    function limb(id,bearing,dip,clearance,len,weight,spin){
      const h=origin.copy(offsets[id]).applyMatrix4(m[parent[id]]).y
      const elevation=asin(clamp((h-clearance)/len,-.98,.999))
      orient(min(dip,elevation)-half,sign*bearing,sign*spin)
      q.multiply(correct[id])
      attach(id,weight)
    }
    const release=smooth(.065+delay,.446+delay,t)
    const sag=smooth(.158+delay,.71+delay,t)
    const reachOut=front&&!heavy
    const flail=recoil(t,.03+delay,.47)
    const elbow=front?(heavy?2.35+.33*r:.88+.52*r):(heavy?.44+.35*r:1.19+.41*r)
    const palm=front?(heavy?.9:-.24):(heavy?1.27+.41*r:2.19+.48*r)
    const slack=front?.97:.81
    const brace=(front?.7:1.16)*sag
    const slap=recoil(t,.765+delay,.134)
    limb(arm,lerp(.42,elbow,release),.18-.23*flail+slack*sag,
      .065+.038*slap,.296,smooth(.008,.21+delay,t),.34+.4*release)
    limb(arm+1,lerp(.093,palm,smooth(.245+delay,.824+delay,t)),brace-.25*flail,
      .039+.052*slap,.265,smooth(.035,.274+delay,t),(front?-.38:.37)+(front?-.58:.62)*release)
    limb(arm+2,palm+(reachOut?.29:-.21),.64*sag+.19*flail,
      .034+.033*slap,.142,smooth(.078,.407+delay,t),front?-1.24:1.27)
    const knuckle=i?18:16
    for(let k=knuckle;k<=knuckle+1;k++){
      q.setFromRotationMatrix(m[k===knuckle?arm+2:knuckle])
      q.multiply(twistQ.setFromAxisAngle(origin.set(0,0,1),-sign*(.12+.19*(1-sag))))
      attach(k,smooth(.074,.415,t))
    }
  }
}
