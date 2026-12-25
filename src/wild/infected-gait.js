import * as T from 'three'
import {smooth,clamp,lerp} from './land.js'
import {floorAt} from './footing.js'

const {sin,cos,PI,max,atan2,sqrt,hypot,acos}=Math
const tau=2*PI
// The Howler takes a short step, then a long one. Keep distance linear
// through the whole cycle, even as the shoulders hitch at a heel strike.
const quick=.448
const howlerDistance=p=>p<PI?quick*p/PI:quick+(1-quick)*(p/PI-1)

// One revolution spans two footfalls. A walking civilian has a longer
// support phase than a runner, who briefly has both feet off the ground.
export function advanceGait(a,travel,dt,s,pounding){
  const forward=travel/dt
  a.speed+=(forward-a.speed)*(forward>a.speed?.24:.34)
  a.reach+=((a.pursuit?1:0)-a.reach)*(a.pursuit?.155:.087)
  if(a.hesitate>0)a.shieldRaise=clamp((a.shieldRaise??0)+dt/.19)
  else if(a.shieldRaise)a.shieldRaise=0
  const height=pounding?-.22:clamp((s.y-a.y)/a.scale-1.68,-.61,.39)
  a.reachPitch+=(height*clamp(2.1/max(.1,a.distance)) - a.reachPitch)*.19
  let rate=1.15+1.14*smooth(0,1.5,a.speed)+.27*a.speed
  if(a.role==='brute')rate*=.8
  if(a.role==='stalker')rate*=1.05+.09*smooth(1,3,a.speed)
  if(a.role==='howler')rate*=1.04
  a.cycle=2*a.speed/(rate*a.scale)
  a.footAge+=dt
  const previous=a.phase
  const step=dt*PI*rate*smooth(.015,.23,a.speed)
  if(a.role==='howler'){
    const distance=(howlerDistance(previous)+step/tau)%1
    a.phase=PI*(distance<quick?distance/quick:1+(distance-quick)/(1-quick))
  }else a.phase=(previous+step)%tau
  if(a.speed>.22&&a.footAge>.19&&((previous<PI)!==(a.phase<PI))){
    a.footAge=0
    return true
  }
  return false
}

// All action weights are sampled from the simulation. Rendering twice
// (or picking between frames) cannot advance an animation.
const motion={}
export function actions(a){
  const stagger=a.stagger??0,shriek=a.role==='howler'?clamp(a.shriek??0):0
  motion.reel=smooth(0,.34,stagger)
  motion.guard=a.role==='brute'?0:smooth(0,.25,a.hesitate??0)*smooth(0,1,a.shieldRaise??1)*(1-motion.reel)
  const free=(1-motion.reel)*(1-motion.guard)
  // Shriek is an intensity, held at one through the middle of the call.
  // The simulation latches howled once the voice has actually sounded.
  motion.cry=smooth(0,.44,shriek)*free
  motion.peak=smooth(.23,.7,shriek)*free
  motion.snap=a.howled?smooth(.37,.13,shriek)*smooth(0,.13,shriek)*free:0
  motion.prowl=a.role==='stalker'?clamp(a.crouched??(a.stalking?1:0))*free:0
  return motion
}

// The two boot targets use shared scratch storage, consumed in the same
// pose call. X, Y and Z here are character-local metres, terrain is world.
const feet=[{},{}]
export function bootTargets(a,land,moving,run,fastGround=false,act=actions(a)){
  const {cry,reel,prowl,guard}=act,brute=a.role==='brute'
  const st=sin(a.yaw),ct=cos(a.yaw),duty=.57-.184*run+.07*prowl
  const travel=(a.cycle??0)*(1-cry)*(1-reel)
  const uneven=a.role==='howler',distance=uneven?howlerDistance(a.phase):a.phase/tau
  const size=brute||a.role==='stalker'||uneven?a.scale:1
  for(let i=0;i<2;i++){
    const side=i?1:-1
    const phase=(distance+(i?0:uneven?1-quick:.5))%1
    const start=clamp(phase/duty)
    const swing=clamp((phase-duty)/(1-duty))
    const radius=duty*travel*.5
    // The sole travels back at body speed through stance. The Hermite
    // return continues backwards past toe-off, then to the next strike.
    const arc=phase<=duty?radius-phase*travel:
      radius*(2*smooth(0,1,swing)-1)-travel*(1-duty)*swing*(1-swing)*(1-2*swing)
    const heel=-.139*(1-smooth(0,.22,start))
    const roll=(.29+.39*run)*smooth(.72,1,start)*(1-smooth(.19,.735,swing))
    let pitch=(heel+roll+.295*run*sin(PI*smooth(0,.62,swing))-.139*smooth(.67,1,swing))*moving
    pitch*=1-.65*prowl
    const foot=feet[i]
    foot.x=side*((brute?.166-.021*run:.114-.039*run)+.022*sin(PI*swing)*moving+.048*prowl+.078*cry+.04*guard)
    foot.z=arc+(1-moving)*side*(.078+a.seed*.066)
    let lift=0
    if(reel){
      // Catch the weight on the rear boot, then drag the other foot in.
      const rear=side===a.leading
      const caught=1-clamp(a.reaction??0)
      const step=rear?caught:smooth(.32,.045,a.stagger)
      lift=(rear?.115:.078)*sin(PI*step)
      foot.x+=side*(.065*reel+.31*lift)
      foot.z=lerp(foot.z,rear?-.07-.26*step:.14-.19*step,reel)
      pitch+=lift*(rear?-1.9:2.1)
    }
    let ground=0
    if(!fastGround){
      const x=a.x+ct*foot.x*size+st*foot.z*size,z=a.z-st*foot.x*size+ct*foot.z*size
      ground=clamp((floorAt(land,x,z,a.y)-a.y)/a.scale,-.16,.16)
    }
    const sole=.091*cos(pitch)+max(.194*sin(pitch),-.09*sin(pitch))*(brute?1.1:1)
    const clear=sin(PI*swing)*moving*(.06+run*(.148+.055*cos(PI*swing)))
    foot.pitch=pitch
    foot.y=ground+sole+clear*(1-.68*prowl)+lift
  }
  return feet
}

const point=new T.Vector3(),elbow=new T.Vector3(),pole=new T.Vector3(),axis=new T.Vector3()
const pose=new T.Quaternion(),old=new T.Quaternion(),euler=new T.Euler()
const source=new T.Vector3(),unit=new T.Vector3(1,1,1)
// Blend a goal orientation in model space while keeping the *joint origin*
// attached to its already articulated parent. Works for both mesh LODs
// and the CPU raycast pose.
function orient(m,id,weight){
  if(weight<.9999)pose.slerp(old.setFromRotationMatrix(m[id]),1-weight)
  m[id].compose(point.setFromMatrixPosition(m[id]),pose,unit)
}
export function plantLeg(m,id,foot,side,down,offsets){
  if(down<=0)return
  const hip=point.setFromMatrixPosition(m[id])
  const x=foot.x-hip.x,y=hip.y-foot.y,z=foot.z-hip.z
  const h=hypot(y,x),knee=acos(clamp(hypot(h,z)/.834,.21,.99995))
  const thigh=-atan2(z,h)-knee,lean=atan2(x,y)
  pose.setFromEuler(euler.set(thigh,0,lean,'ZXY'))
  orient(m,id,down)
  pose.setFromEuler(euler.set(thigh+2*knee,0,lean,'ZXY'))
  orient(m,id+1,down)
  m[id+1].setPosition(point.copy(offsets[id+1]).applyMatrix4(m[id]))
  pose.setFromEuler(euler.set(foot.pitch,.094*side,0,'YXZ'))
  orient(m,id+2,down)
  m[id+2].setPosition(point.copy(offsets[id+2]).applyMatrix4(m[id+1]))
}

// Two-bone reach. Solve the wrist first, using an outward and downward
// elbow pole so both hands stay in front even while the torso rocks.
// The leading hand draws back, then both hands converge on contact.
export function grab(m,id,offsets,a,side,time,run,windup,lunge,recover,weight){
  if(weight<=0)return
  const lead=side===a.leading?1:0
  const door=!!a.attackDoor
  const p=a.phase,t=time+a.seed*17
  const pulse=side*sin(p+.37)*run
  const stagger=side*(.041*cos(t*2.3)+.026*sin(t*5.9)+.036*(a.seed-.5))
  const height=a.reachPitch??0
  const shake=.014*sin(t*11+side)+.009*sin(t*18+side*a.seed*3)
  const shoulder=m[id].elements
  const x=side*(.074+.024*pulse+.042*cos(t*3.47+side)+.11*windup
    -lunge*(lead?.164:.091)+recover*.063)-shoulder[12]*.13
  const y=clamp(.032+.065*pulse+stagger+shake+.68*height+.047*run
    +windup*(lead?(door?.27:.163):-.114)+lunge*(lead?.136:.048)-recover*(lead?.19:.088),-.38,.35)
  const u=offsets[id+1].length(),l=offsets[id+2].length()
  const extension=.494+.017*run+.025*pulse+.018*sin(t*4-side)
  const length=clamp(extension*(1-lunge)+(.557-.015*(1-lead))*lunge
    -windup*(lead?.192:.038)-.081*recover-.11*a.reaction,.28,u+l-.002)
  const z=sqrt(max(.036,length*length-x*x-y*y))
  axis.set(x,y,z).normalize()
  pole.set(side*(.67+.21*lead*windup),-.75+.39*windup,-.1)
  // Roll the palms inward as they rake down. Small differences in wrist
  // pitch and pronation keep the fingers clear of each other.
  euler.set(-1.49-.17*pulse-.09*side-.21*windup-.23*lunge+.51*recover-.49*height,
    -side*(.107+.087*sin(t*4.7)-.12*windup+.135*lunge),side*(.61+.13*a.seed+.18*cos(t*4.23+side)+.39*recover-.16*lunge),'YXZ')
  reachArm(m,id,offsets,weight,length,u,l)
}

// The special poses target the wrist in the same model frame as the
// grab. The elbow pole controls which way the joint breaks as it bends.
export function gesture(m,id,offsets,a,side,t,act){
  const {reel,guard,cry,peak,prowl}=act
  const lead=side===a.leading?1:-1
  let weight
  if(reel){
    weight=reel*(1-.66*smooth(.44,1,a.reaction??0))
    const swing=sin(a.stagger*13+side)
    axis.set(side*(.41+.055*swing),-.083+.18*lead+.045*swing,-.185+.12*swing)
    pole.set(side*.53,-.93,-.48)
    euler.set(.28+.56*swing,side*.53,side*(1.08+.42*lead),'YXZ')
  }else if(guard){
    weight=guard
    if(lead>0){
      // Follow the brow even as the actor turns away from the light.
      axis.set(-side*.068,.142+.014*sin(t*8),.172).applyMatrix4(m[2])
      axis.sub(point.setFromMatrixPosition(m[id]))
      pole.set(side,.14,.36)
      euler.set(-.46,side*.42,-side*1.56,'YXZ')
    }else{
      axis.set(side*.22,-.32+.045*sin(t*3.1),.27)
      pole.set(side,-.78,-.1)
      euler.set(-1.2,-side*.23,side*.47,'YXZ')
    }
  }else if(cry){
    weight=cry
    const tremor=peak*(.024*sin(38*t+side)+.011*sin(61*t))
    axis.set(side*(.5+tremor),.077+.076*side+tremor,.06+.055*side-tremor)
    pole.set(side*.3,-.9,-.66)
    euler.set(-.58+tremor*5,side*.28,side*(1.22+3*tremor),'YXZ')
  }else if(prowl){
    weight=prowl
    const swing=side*cos(a.phase+.38)*smooth(.04,.63,a.speed??a.pace??0)
    axis.set(side*(.17+.04*swing),-.409+.056*swing,.247+.127*swing)
    pole.set(side*.81,-.22,-.7)
    euler.set(-.3-.19*swing,-side*.37,side*.27,'YXZ')
  }else if(a.role==='brute'&&a.attack>0){
    // Keep the hands above the crown until the last part of the
    // wind-up, then describe an arc to contact at attack = .428.
    weight=smooth(0,.204,a.attack)*(1-smooth(.5,.84,a.attack))
    const strike=smooth(.265,.428,a.attack),arc=1.24-1.76*strike
    axis.set(-side*(.146+.024*strike),.504*sin(arc),.507*cos(arc))
    pole.set(side,.17,-.41)
    euler.set(-1.49-arc,-side*.17,side*.61,'YXZ')
  }else return
  const u=offsets[id+1].length(),l=offsets[id+2].length()
  const length=clamp(axis.length(),.15,u+l-.002)
  axis.normalize()
  reachArm(m,id,offsets,weight,length,u,l)
}

function reachArm(m,id,offsets,weight,length,u,l){
  const upper=offsets[id+1],lower=offsets[id+2]
  pole.addScaledVector(axis,-pole.dot(axis)).normalize()
  const along=(u*u+length*length-l*l)/(2*length)
  elbow.copy(axis).multiplyScalar(along).addScaledVector(pole,sqrt(max(0,u*u-along*along)))
  pose.setFromUnitVectors(source.copy(upper).normalize(),point.copy(elbow).normalize())
  orient(m,id,weight)
  pose.setFromUnitVectors(source.copy(lower).normalize(),axis.multiplyScalar(length).sub(elbow).normalize())
  orient(m,id+1,weight)
  m[id+1].setPosition(point.copy(upper).applyMatrix4(m[id]))
  pose.setFromEuler(euler)
  orient(m,id+2,weight)
  m[id+2].setPosition(point.copy(lower).applyMatrix4(m[id+1]))
}
