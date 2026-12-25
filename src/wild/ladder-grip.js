import * as T from 'three'
import {smooth,clamp,lerp} from './land.js'

// The stile and rung sizes here are shared by the carpenter, both boot
// rigs and the gloves. Dimensions are in metres in the ladder's frame.
export const stile=.257,railDepth=.18,railRadius=.0265
export const rungBase=.21,rungSpacing=.30,rungRadius=.031
const {sin,cos,max,PI}=Math
const catchAt=.193
const localSteps=new WeakMap()
export function localPhase(s,h){
  let clock=localSteps.get(s.ladder)
  if(!clock)localSteps.set(s.ladder,clock={})
  return climbPhase(clock,h,s.time)
}

// Pause between steps, never with a loose hand floating in the air.
// Hold the nearest complete catch once motion stops. On reversal take
// the slack back up over a few frames instead of popping to a new grip.
export function climbPhase(clock,h,time){
  const dt=time-clock.time
  if(!(dt>=0&&dt<.4)||Math.abs(h-clock.last)>.45){
    clock.phase=h;clock.moved=time
  }else{
    if(Math.abs(h-clock.last)>.0009)clock.moved=time
    const plant=catchAt+Math.round((h-catchAt)/rungSpacing)*rungSpacing
    const target=lerp(h,plant,smooth(.058,.184,time-clock.moved))
    clock.phase+=clamp(target-clock.phase,-dt*4.5,dt*4.5)
  }
  clock.time=time;clock.last=h
  return clock.phase
}

// A two-rung stride, with a short double-support interval at each catch.
// Height is the only clock. The arm opposite the stepping foot moves
// first and unloads its fingers before translating to the next grip.
// 'side' is +1 for the player's left and -1 for the right.
export function ladderContact(out,h,side,hand=false){
  const offset=(hand?side>0:side<0)?.5:0
  const phase=(h-catchAt)/(2*rungSpacing)+offset
  const n=Math.floor(phase),u=phase-n
  const swing=smooth(hand?.56:.51,hand?.95:.99,u)
  const start=(hand?1.89:rungBase+rungSpacing+rungRadius)+(n-offset)*2*rungSpacing
  const limit=hand?2.726:2.8,from=clamp(start,0,limit),to=clamp(start+2*rungSpacing,0,limit)
  const moving=from!==to
  out.release=moving?smooth(.5,.632,u)*(1-smooth(.865,.997,u)):0
  out.swing=moving?sin(PI*swing):0
  out.y=lerp(from,to,swing)
  out.off=hand?smooth(side>0?1.55:1.69,side>0?1.97:2.11,h):smooth(2.46,2.8,h)
  return out
}

// Put the boot's ball over the rung. Clear the next tread toe first.
// Near the lip, the leading foot steps up and the second one follows.
export function ladderBoot(out,h,side,ankle,depth,across=0,phase=h){
  ladderContact(out,phase,side)
  const landing=out.off,up=out.swing,step=side>0?smooth(2.36,2.65,h):smooth(2.53,2.8,h)
  out.x=side*.115+across*(1-landing)
  out.y=lerp(out.y,2.8,step)-h+ankle+.048*up+.05*sin(step*PI)
  out.z=lerp(depth-.123,.03*side,step)-up*.141
  out.pitch=.19*up-.12*sin(step*PI)
  out.yaw=side*.062
  return out
}

// Fit the stitched riser glove to the larger diameter of a ladder stile.
// In this glove's frame X follows the pole and Y and Z wrap around it.
// Copy the buffers once, on demand. Chute grips keep their original fit.
function fittedGlove(source){
  const glove=source.clone()
  glove.userData.wrist=source.userData.wrist.clone()
  glove.userData.wrist.z-=1.02
  for(const mesh of glove.children){
    const g=mesh.geometry=mesh.geometry.clone(),{digits,thumb}=g.userData.grip
    const vertex=g.attributes.position,closed=vertex.clone()
    for(let i=0;i<vertex.count;i++){
      const x=vertex.getX(i),y=vertex.getY(i),z=vertex.getZ(i)
      const r=Math.hypot(y,z),angle=Math.atan2(z,y)
      const ring=r+(railRadius*100-1.69)*smooth(0,1.27,r)
      closed.setXYZ(i,x,ring*cos(angle),ring*sin(angle))
      if(i>=thumb){
        const unfold=smooth(-4.8,3,x)
        vertex.setXYZ(i,x+.66*unfold,ring*cos(angle)-.64*unfold,ring*sin(angle)-2.09*unfold)
      }else if(i>=digits){
        const a=angle< -1.56?angle+PI*2:angle,bend=max(0,a-.56)
        // Straighten from the knuckle. The fingertip follows a longer
        // radius as the finger unwraps, keeping the web of the hand still.
        const d=ring+1.27*bend,t=a-.61*bend
        vertex.setXYZ(i,x*(1+.055*bend),d*cos(t),d*sin(t))
      }else vertex.setXYZ(i,closed.getX(i),closed.getY(i),closed.getZ(i))
    }
    g.computeVertexNormals()
    g.morphAttributes.position=[vertex];g.morphAttributes.normal=[g.attributes.normal]
    g.setAttribute('position',closed)
    g.deleteAttribute('normal');g.computeVertexNormals()
    mesh.updateMorphTargets()
    mesh.castShadow=mesh.receiveShadow=true
  }
  return glove
}

// Project the *world* stile centres through the actual eye matrix. This
// includes the interpolated camera, stride bob, head roll and free look.
// The arm pass also keeps the world's depth so the fingers can disappear
// *behind* the pole, unlike a weapon rendered on top of the scenery.
export function createRailArms(scene,source,left,right){
  const root=new T.Group(),glove=fittedGlove(source),other=glove.clone()
  root.name='Ladder grips';glove.name='Left ladder grip';other.name='Right ladder grip'
  other.userData.wrist=glove.userData.wrist.clone()
  glove.scale.set(.01,-.01,.01);other.scale.setScalar(.01)
  root.add(glove,other);root.matrixAutoUpdate=false;scene.add(root)
  const up=new T.Vector3(0,1,0),dorsal=new T.Vector3(),forward=new T.Vector3()
  const elbow=new T.Vector3(),basis=new T.Matrix4(),frame=new T.Matrix4(),contact={}
  function place(hand,arm,side,h,phase,enter){
    ladderContact(contact,phase,side,true)
    const rest=contact.off,open=max(contact.release,enter,rest)
    const angle=.71-.28*open
    dorsal.set(cos(angle),0,-side*sin(angle))
    forward.set(-side*sin(angle),0,-cos(angle))
    hand.quaternion.setFromRotationMatrix(basis.makeBasis(up,dorsal,forward))
    hand.rotateZ(.18*contact.swing-.55*rest)
    const x=stile+.023*open
    // Withdraw past the shoulders before removing the sleeves, even
    // when the climber is looking down through the hatch.
    const z=railDepth+.046*open+.013*contact.swing+.095*enter+.56*rest*rest
    const y=lerp(contact.y-.39*enter,h+1.24,rest)
    hand.position.set(-side*x,y,z)
    for(const part of hand.children)part.morphTargetInfluences[0]=open*(1-.37*rest)
    hand.visible=arm.group.visible=rest<1
    if(!hand.visible)return
    elbow.set(-side*(.323+.035*open),y-.234+.13*rest,z+.342).applyMatrix4(root.matrix)
    arm.follow(hand,false,null,elbow,null,side*.35)
  }
  function update(state,eye,p,stow){
    root.visible=true
    frame.makeRotationY(state.ladder.yaw).setPosition(p.x,p.y,p.z)
    root.matrix.multiplyMatrices(eye.matrixWorldInverse,frame)
    root.matrixWorldNeedsUpdate=true
    const h=state.y-1.68-p.y
    const phase=localPhase(state,h)
    place(glove,left,1,h,phase,1-smooth(.71,.94,stow))
    place(other,right,-1,h,phase,1-smooth(.77,.972,stow))
  }
  return {root,update}
}
