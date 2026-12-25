import * as T from 'three'
import {smooth,clamp,lerp} from './land.js'
import {createStride,fitStep} from './survivor-stride.js'
import {floorAt} from './footing.js'
import {placeMagazine} from './reload.js'
import * as places from './seats.js'
import {bones as H,count,digits,fingers,plans,skeleton,createLimbSolver,armLine,foreLine,handBasis,eyeOf} from './survivor-frame.js'
import {gripOf,guns,shapes,barGrip,curl} from './survivor-grips.js'
import {ladderContact,ladderBoot,climbPhase,stile,railDepth,railRadius} from './ladder-grip.js'
import {foldAngles,gripHeight,span} from './paper-motion.js'

// Turns the state of a teammate into a posture. Every situation describes
// where hips, feet, hands and gun belong and how the back is bent; these are
// blended, then arms and legs are bent so that boots stay on the ground and
// gloves stay on the gun.
//
// All of it happens in the frame of the body: origin on the ground below the
// eye, +Z the way the player looks, +X their left, metres.
const {sin,cos,PI,abs,max,min,exp,hypot,sqrt,atan2}=Math
const tau=2*PI
const V=T.Vector3,Q4=T.Quaternion
const wrap=a=>a-tau*Math.round(a/tau)
const ease=(rate,dt)=>1-exp(-rate*dt)
const X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1)
const spineBones=[H.hips,H.spine,H.chest,H.neck,H.head]
const sides=['L','R']
const id=n=>sides.map(s=>H[n+s])
const clav=id('clav'),arm=id('arm'),roll=id('roll'),fore=id('fore'),twist=id('twist'),hand=id('hand'),thigh=id('thigh'),shin=id('shin'),foot=id('foot'),toe=id('toe'),lids=id('lid'),eyes=id('eye')
const elbows=id('elbow'),kneecaps=id('kneecap')
const euler=new T.Euler(),mat=new T.Matrix4()
const v0=new V(),v1=new V(),v2=new V(),v3=new V(),v4=new V(),v5=new V(),v6=new V(),q0=new Q4(),q1=new Q4(),q2=new Q4()
const emptySlots=[]
const pageGrip=curl(33,23,12,{turn:.63,thumb:[6,20,18],fan:.14})
const fingerStart=[hand[0]+1,hand[1]+1],fingerEnd=[hand[0]+16,hand[1]+16]
const turn=(q,yaw,pitch,roll)=>q.setFromEuler(euler.set(pitch,yaw,roll,'YXZ'))
// A rotation that takes the frame (a, b) to the frame (c, d). Second axes only
// need to point roughly the right way.
const fa=new T.Matrix4(),fb=new T.Matrix4(),ax=new V(),ay=new V(),az=new V()
function basis(m,a,b){ax.copy(a).normalize();az.crossVectors(ax,b).normalize();ay.crossVectors(az,ax);return m.makeBasis(ax,ay,az)}
function between(q,a,b,c,d){basis(fa,a,b);basis(fb,c,d);return q.setFromRotationMatrix(fb.multiply(fa.transpose()))}

// Values between rows of [time, ...numbers], eased from row to row.
function track(rows){
  return (t,out)=>{
    let i=1
    while(i<rows.length-1&&rows[i][0]<t)i++
    const a=rows[i-1],b=rows[i],k=smooth(a[0],b[0],t)
    for(let n=1;n<a.length;n++)out[n-1]=lerp(a[n],b[n],k)
    return out
  }
}
// Hand of the knife from the middle of the chest [x y z], the blade [x y z],
// the fingers [x y z], then how far the shoulders turn and lean in.
const guard=[-.19,-.03,.33,.24,.8,.42,.02,-.4,.9,0,0]
// The chopping hand goes up by the shoulder and drives the head into the
// cut at the same point in the stroke as the first-person axe.
const axeGuard=[-.205,-.034,.364,.27,.94,-.18,.22,.22,.9,0,0]
const chop=track([
  [0,...axeGuard],
  [.14,-.283,.189,.28,.09,.88,-.49,.17,.52,.72,-.19,-.056],
  [.204,-.219,.198,.487,.19,.98,.05,.32,.14,.93,.035,.04],
  [.265,-.127,.082,.683,.24,.78,.56,.29,-.36,.94,.23,.172],
  [.318,-.127,.076,.675,.24,.78,.56,.29,-.36,.94,.23,.172],
  [.455,-.137,-.079,.432,.26,.98,.19,.24,-.07,.86,.062,.073],
  [.68,...axeGuard]
])
const slash=track([[0,...guard],[.07,.1,-.14,.31,.75,.3,.25,.1,-.35,.85,.32,.06],[.145,.0,.1,.58,.55,.35,.75,-.45,.2,.8,.02,.16],[.21,-.36,.29,.42,-.35,.75,.5,-.75,.1,.6,-.42,.04],[.32,-.3,.12,.34,.0,.85,.45,-.3,-.2,.85,-.2,0],[.5,...guard]])
const stab=track([[0,...guard],[.095,-.27,-.1,.12,.15,.1,.98,.05,-.95,.1,-.45,-.04],[.196,-.03,.1,.66,.05,.06,.99,.05,-.97,.1,.42,.24],[.262,-.03,.09,.65,.05,.06,.99,.05,-.97,.1,.4,.22],[.46,-.14,.0,.42,.18,.5,.75,.05,-.65,.6,.1,.06],[.72,...guard]])

// One breast stroke: hands from the shoulders [out, ahead, down] and feet from
// the hips [out, behind, down].
const stroke=track([[0,.08,.55,.06],[.2,.3,.47,.12],[.4,.36,.14,.25],[.54,.12,.05,.3],[.74,.05,.32,.2],[1,.08,.55,.06]])
const kick=track([[0,.09,.8,.02],[.42,.1,.79,.03],[.62,.2,.45,.02],[.72,.34,.52,.06],[.86,.2,.78,.05],[1,.09,.8,.02]])
const trio=new Float64Array(3)
const recoil={ak:[.026,.028],mp5:[.013,.014],carbine:[.02,.02],shotgun:[.05,.1],scout:[.05,.09],usp:[.016,.13]}
export const isGun=id=>!!guns[id]&&id!=='knife'
export const isLong=id=>isGun(id)&&id!=='usp'

const newHand=()=>({p:new V(),q:new Q4(),pole:new V(),bend:new Float64Array(16)})
const newFoot=()=>({p:new V(),q:new Q4(),pole:new V(0,0,1),toe:0})
const newFrame=()=>({e:new Float64Array(15),tilt:new Q4(),hips:new V(),feet:[newFoot(),newFoot()],hands:[newHand(),newHand()],
  gun:{p:new V(),q:new Q4()},out:0,hold:[0,0],shrug:0})
const modes=['ground','climb','kneel','down','swim','fall','chute','cabin','seat']

export function createRig(look){
  const move=new Float64Array(guard)
  const plan=plans[look],rest=skeleton(look),K=plan.eye[1]/1.7,cm=plan.hand*100
  const Q=Array.from({length:count},()=>new Q4()),P=Array.from({length:count},()=>new V())
  const eyeRest=new V(...plan.eye),eye=new V()
  const U=plan.upper,F=plan.lower,thighL=rest[shin[0]].distanceTo(rest[thigh[0]]),shinL=rest[foot[0]].distanceTo(rest[shin[0]]),leg=thighL+shinL
  const mirror=v=>v.clone().multiply(v0.set(-1,1,1))
  const arm0=[armLine.clone(),mirror(armLine)],fore0=[foreLine.clone(),mirror(foreLine)],hinge0=arm0.map(a=>new V().crossVectors(a,Z).normalize())
  const [hx,hy]=handBasis(),F0=[hx,mirror(hx)],N0=[hy,mirror(hy)]
  // Axes the fingers bend around, in the frame of the bound pose.
  const [bx,by,bz]=handBasis()
  const spin=(v,s)=>{const q=new V().addScaledVector(bx,v[0]).addScaledVector(by,v[1]).addScaledVector(bz,v[2]);return s?new V(q.x,-q.y,-q.z):q}
  const flex=digits.map(d=>{
    const f=fingers[d],dir=new V(...f.dir).normalize(),out=new V(...(f.out??[0,1,0])).normalize(),a=new V().crossVectors(dir,out.negate()).normalize()
    return [0,1].map(s=>spin(a.toArray(),s))
  }),across=[0,1].map(s=>spin([1,0,0],s))
  const thigh0=new V().subVectors(rest[shin[0]],rest[thigh[0]]),shin0=new V().subVectors(rest[foot[0]],rest[shin[0]])
  const thighD=[thigh0,mirror(thigh0)].map(v=>v.normalize()),shinD=[shin0,mirror(shin0)].map(v=>v.normalize())
  const ankle=rest[foot[0]].y,frames=Object.fromEntries(modes.map(m=>[m,newFrame()])),final=newFrame(),W=new T.Matrix4()
  const weight=Object.fromEntries(modes.map(m=>[m,0]))
  const motion=createStride(K,ankle,plan.toe[2]-plan.foot[2]),steps=motion.feet
  const matrices=new Float32Array(count*16)
  const magazine=new T.Object3D()
  const s={ready:false,time:0,gait:0,out:0,weapon:null,swapped:0,hold:[0,0],rel:0,blink:0,nextBlink:1,gaze:[0,0],gazeTo:[0,0],blinkAt:-9,nextGaze:1,look:null,flinch:0,cabinYaw:0,pack:null}
  const rig={look,plan,rest,steps,Q,P,W,matrices,eye,final,weight,state:s,cm,feet:[new V(),new V()],lift:[0,0],
    timber:{p:new V(),q:new Q4(),weight:0,second:0},
    paper:{p:new V(),q:new Q4(),scale:.66*K,angles:[[0,0,0],[0,0,0]]},
    gun:{p:new V(),q:new Q4(),out:0,id:null},magazine,reset,pose,skin,carry,point}
  function reset(){s.ready=false;for(const m of modes)weight[m]=0}

  // ---- Back, neck, shoulders and hip joints from three angles per bone.
  const from=(out,b,p)=>out.subVectors(rest[b],rest[p]).applyQuaternion(Q[p]).add(P[p])
  function torso(f){
    for(let i=0;i<5;i++)Q[spineBones[i]].copy(f.tilt).multiply(turn(q0,f.e[i*3],f.e[i*3+1],f.e[i*3+2]))
    P[H.hips].copy(f.hips)
    for(let i=1;i<5;i++)from(P[spineBones[i]],spineBones[i],spineBones[i-1])
    for(let i=0;i<2;i++){
      from(P[clav[i]],clav[i],H.chest);Q[clav[i]].copy(Q[H.chest]);from(P[arm[i]],arm[i],clav[i])
      from(P[thigh[i]],thigh[i],H.hips)
    }
    eye.subVectors(eyeRest,rest[H.head]).applyQuaternion(Q[H.head]).add(P[H.head])
  }
  const bend=(f,...a)=>{for(let i=0;i<15;i++)f.e[i]=a[i]??0}
  // A point fixed to the chest or the hips.
  const onChest=(out,x,y,z)=>out.set(x*K,y*K,z*K).applyQuaternion(Q[H.chest]).add(P[H.chest])
  const onHips=(out,x,y,z)=>out.set(x*K,y*K,z*K).applyQuaternion(Q[H.hips]).add(P[H.hips])
  // A free hand: wrist, where the fingers point, where the back of it faces.
  const hf=new V(),hn=new V()
  function reach(h,i,p,fx,fy,fz,nx,ny,nz,shape,px,py,pz){
    h.p.copy(p);between(h.q,F0[i],N0[i],hf.set(fx,fy,fz),hn.set(nx,ny,nz));h.bend.set(shape);h.pole.set(px,py,pz)
  }
  // Swing everything a stance has laid out from an upright to a tilted body.
  function tip(f,pivot){
    for(let i=0;i<2;i++){
      const h=f.hands[i];h.p.sub(pivot).applyQuaternion(f.tilt).add(pivot);h.q.premultiply(f.tilt);h.pole.applyQuaternion(f.tilt)
      const ft=f.feet[i];ft.p.sub(pivot).applyQuaternion(f.tilt).add(pivot);ft.q.premultiply(f.tilt);ft.pole.applyQuaternion(f.tilt)
    }
  }
  // Put the hips where they bring the eye to a height above the ground.
  function hang(f,x,y,z){f.hips.set(0,0,0);torso(f);f.hips.set(x,y,z).sub(eye);torso(f)}
  // Height of the ankle above a sole that rolls over the ball or the heel.
  function sole(ft,x,y,z,yaw,pitch,lift,i){
    const p=pitch>0?.13*K:-.055*K
    v0.set(0,ankle,-p).applyAxisAngle(X,pitch).add(v1.set(0,0,p)).applyAxisAngle(Y,yaw)
    ft.p.set(x+v0.x,y+v0.y+lift,z+v0.z);turn(ft.q,yaw,pitch,0);ft.toe=max(0,min(pitch,.75))*(1-smooth(.02,.12,lift));ft.pole.set(sin(yaw)+(i?-.12:.12),.1,cos(yaw))
  }

  // ---- On foot. The lower spine follows the pelvis. The chest counters
  // its rotation and keeps the barrel and gaze quieter than the footfalls.
  function walk(view,land,dt,time){
    const stride=motion.update(view,land,dt)
    const {drive,weight:balance,busy,jog,fast,dip,sway,yaw}=stride
    s.gait=stride.phase
    const p=clamp(view.pitch??0,-1.45,1.45),c=clamp(view.crouch??0),aim=clamp(view.aim??0)
    const lean=view.lean??0,held=s.out>.3,long=isLong(s.weapon)&&held,knife=s.weapon==='knife'&&held
    const f=frames.ground,breath=sin(time*1.75)*(1+.7*fast),rest=.006*breath*(1-busy)
    const twist=(.078+.042*jog+.038*fast)*drive*(1-.68*aim)
    const shoulder=(long?-.255-.115*aim:knife?-.145:-.055)*(1-.65*fast)
    if(knife&&s.cut)(view.axe?chop:view.secondary?stab:slash)(view.fireAge??9,move)
    const chestYaw=(shoulder+twist*.88+(knife?move[9]*s.cut:0))*(1-.64*s.haul)
    const forward=cos(atan2(view.vx??0,view.vz??0)-view.yaw-PI)
    const stoop=(view.skinTime?.17:0)+.035*busy+(.064*jog+.114*fast)*max(-.2,forward)+.036*aim+(knife?move[10]*s.cut:0)
    const roll=balance*(.046+.013*jog)
    bend(f,
      yaw-twist,.04+stoop*.44+.32*c+.45*dip,roll-.035*lean,
      yaw*.52+chestYaw*.48,.038+stoop+.59*c-.09*p+.66*dip,-.115*lean+.12*roll,
      chestYaw,.03+stoop*1.09+.51*c-.24*p+.012*breath+.65*dip,-.22*lean-.59*roll+.035*aim,
      chestYaw*.39,.135+stoop*.72+.32*c-.6*p+.22*aim,-.15*lean-.28*roll+(long?.24:0)*aim-.12*s.haul,
      chestYaw*.075,-p*.97+.025*aim+.008*stride.bounce,-.055*lean+(long?.29:0)*aim-.11*roll+.004*sin(time*.9)-.1*s.haul)
    const read=smooth(.14,.51,view.mapProgress??0)
    if(read){
      f.e[10]=lerp(f.e[10],f.e[7]+.22,read)
      f.e[13]=lerp(f.e[13],f.e[7]+.47,read)
      f.e[12]=lerp(f.e[12],chestYaw+.053*sin(time*2.1),read)
    }
    f.tilt.identity();f.shrug=(long?.66:.17)*aim+.09*fast
    f.hips.set(sway*cos(yaw)+.037*lean,plan.hips[1]+stride.ground+rest-stride.drop,
      stride.setback-sway*sin(yaw))
    torso(f)
    let low=f.hips.y
    for(let i=0;i<2;i++){
      const foot=steps[i],ft=f.feet[i],a=foot.yaw
      low=min(low,f.hips.y-fitStep(P[thigh[i]],foot,leg))
      ft.p.set(foot.x,foot.y,foot.z);turn(ft.q,a,foot.pitch,0);ft.toe=foot.toe
      // The patella follows the second toe. Keep a little outward clearance
      // from the opposite knee and the equipment on the inner thigh.
      const pole=yaw+.28*wrap(a-yaw)+(i?-1:1)*(.06+.17*c)
      ft.pole.set(sin(pole),.08,cos(pole))
    }
    low=motion.support(low-stride.ground,dt)+stride.ground
    if(low<f.hips.y){f.hips.y=low;torso(f)}

    for(let i=0;i<2;i++){
      const side=i?-1:1,w=-side*drive,h=f.hands[i]
      const height=lerp(-.49,-.262,jog)+.07*fast+.078*w*jog
      const z=.042+.126*jog+w*(.184+.082*jog)+.11*c
      v5.set(side*(.085-.064*jog),height,z).multiplyScalar(K).applyQuaternion(Q[H.chest]).add(P[arm[i]])
      reach(h,i,v5,-side*.18,lerp(-1,.12+.5*w,jog),lerp(.18,1,jog),side,.1,0,
        jog>.5?shapes.fist:shapes.rest,side*.22,-.48,-1)
    }
    f.out=1
  }

  // The shoulder takes the weight. The glove braces the underside of the
  // outermost log, moving out as a second trunk is lifted into place.
  function timber(){
    const load=rig.timber
    load.weight=s.haul*weight.ground*(1-rig.map);load.second=s.stack
    if(load.weight<.01)return
    const {p,q}=load,k=1-load.weight
    p.set(-.285-.17*k,.295*K-.49*k,0).applyQuaternion(Q[H.chest]).add(P[H.chest])
    q.identity().slerp(Q[H.chest],.32)
    v5.set(-.064-.19*s.stack,-.089+.132*s.stack,.305).applyQuaternion(q).add(p)
    reach(handA,1,v5,-.77,.57,.1,-.52,-.8,.12,shapes.press,-.87,-.95,-.16)
    blendHand(final.hands[1],handA,load.weight)
  }

  // Use the same measured grips and diagonal footfalls as the local rig.
  // The wire carries only ladder bearing and level. Recover its centre
  // from the cardinal 3 m socket, so interpolation never slides a grip.
  const boot={},grasp={},climbClock={},closed=barGrip(railRadius*100,cm)
  function climb(view,base){
    const f=frames.climb,h=base-s.railBase,t=(h-.21)/.6,shift=sin(t*tau)
    const phase=climbPhase(climbClock,h,s.time)
    const look=clamp(wrap(view.yaw-s.railYaw),-1.5,1.5),pitch=clamp(view.pitch??0,-.95,.95)
    const nx=sin(s.railYaw),nz=cos(s.railYaw)
    const along=view.x*nx+view.z*nz,across=view.x*nz-view.z*nx
    const offset=along-3*Math.round((along-.48)/3),lateral=across-(3*Math.floor(across/3)+1.5)
    const located=abs(lateral)<.67&&offset>0&&offset<1.35
    const depth=(located?offset:.48)-railDepth,centre=located?lateral:0
    const lip=smooth(2.17,2.8,h)
    bend(f,.036*shift,.1,.036*shift,
      -.04*shift,.14,.045*shift,.085*look-.055*shift,.14+.13*lip,-.045*shift,
      .54*look,.04-.42*pitch,0,.94*look,-.92*pitch,0)
    f.hips.set(.027*shift,plan.hips[1]+.018+.012*cos(2*t*tau),-.158+.074*lip)
    f.tilt.identity();f.shrug=.58;torso(f)
    for(let i=0;i<2;i++){
      const side=i?-1:1,ft=f.feet[i],hand=f.hands[i]
      ladderBoot(boot,h,side,ankle,depth,centre,phase)
      ft.p.set(boot.x,boot.y,boot.z)
      turn(ft.q,boot.yaw,boot.pitch,0);ft.toe=0
      ft.pole.set(side*1.18,.08,1)
      ladderContact(grasp,phase,side,true)
      const away=grasp.release,free=grasp.off,a=.71-.28*away
      const dx=side*sin(a),dz=cos(a),nx=side*dz,nz=-sin(a)
      const touch=railRadius+.019*cm
      // Finger bones coil around a vertical cylinder, thumb opposing
      // the other four. Offset the wrist by the fitted palm thickness.
      v5.set(centre+side*(stile+.023*away)-.063*cm*dx+touch*nx,
        grasp.y-h,depth-.063*cm*dz+touch*nz-.059*away)
      v5.lerp(v4.set(side*.264,1.032*K,.112),free)
      reach(hand,i,v5,dx*(1-free),-.89*free,dz-.55*free,
        nx,.05*free,nz*(1-free),closed,side*.67,-.8,-.45)
      for(let j=0;j<16;j++)hand.bend[j]=lerp(lerp(closed[j],shapes.open[j],away),shapes.rest[j],free)
    }
    settleHips(f)
  }

  // ---- Kneeling beside someone who is down
  function kneel(view,time,g){
    const f=frames.kneel,t=time*2.6,work=sin(t),lean=.02*sin(t*.5)
    bend(f,.05,.2,0,.04,.52+.04*work,0,.0,.66+.05*work,lean,0,.92,0,.12*sin(time*.7),1.0+.05*sin(time*1.1),0)
    f.tilt.identity();f.shrug=0
    f.hips.set(0,g+.5*K,-.16);torso(f)
    sole(f.feet[0],.15*K,g,.22*K,.12,0,0,0)
    sole(f.feet[1],-.13*K,g,-.42*K,-.08,1.12,0,1);f.feet[1].toe=.95;f.feet[1].pole.set(-.1,-.6,1)
    for(let i=0;i<2;i++){
      const side=i?-1:1,a=t+(i?1.4:0)
      v5.set(side*.085*K+.02*sin(a),g+.3*K+.035*sin(a),.5*K+.03*cos(a*.7))
      reach(f.hands[i],i,v5,-side*.45,-.55,.75,side*.35,.75,.5,i?shapes.press:shapes.pinch,side*.7,-.3,-.5)
    }
    f.out=0
  }

  // ---- Wounded on the ground, on the back, one hand on the wound
  function lie(view,time,g){
    const f=frames.down,t=time,pain=sin(t*.9)+.5*sin(t*2.3),breath=sin(t*2.9)
    f.tilt.setFromAxisAngle(X,-1.4).multiply(q1.setFromAxisAngle(Y,.3+.05*sin(t*.5)))
    bend(f,0,-.1,0,.03,.08,.03*pain,.05,.16+.02*breath,.05*pain,.05+.1*sin(t*.4),.42+.05*sin(t*.63),0,.22*sin(t*.43),.62+.12*sin(t*.63),.1*sin(t*.37))
    f.hips.set(.02,g+.125*K,.3);torso(f);f.shrug=.3
    // One knee drawn up and rocking, the other heel slides and pushes.
    const push=.5+.5*sin(t*1.15),hz=f.hips.z
    sole(f.feet[0],.2+.03*pain,g,hz+(.5-.03*push)*K,.25,0,0,0);f.feet[0].pole.set(.3+.12*sin(t*.7),1,.1)
    const far=.8*K-.07*push
    f.feet[1].p.set(-.17,g+.075*K,hz+far);turn(f.feet[1].q,-.5,-1.15,0);f.feet[1].pole.set(-.35,1,0);f.feet[1].toe=0
    // Right hand presses on the left side of the belly.
    onHips(v5,.005,.17,.17);v1.set(.9,.12,-.18).applyQuaternion(Q[H.hips]);v2.set(.1,.05,1).applyQuaternion(Q[H.hips])
    reach(f.hands[1],1,v5,v1.x,v1.y,v1.z,v2.x,v2.y,v2.z,shapes.press,-.9,.1,.2)
    // The left one lies open beside the body and tries to push it up.
    const try_=smooth(.4,1,sin(t*.8))
    v5.set(.5*K,g+.055+.05*try_,hz-.2*K)
    reach(f.hands[0],0,v5,.45,-.12-.3*try_,.85,.05,1,.1,shapes.claw,.6,.05,-.7)
    f.gun.p.set(-.62,g+.045,hz-.1);f.gun.q.copy(aimQ(q1,v1.set(.2,.02,.98),v2.set(-1,.03,.2)))
    f.out=1;f.hold[0]=f.hold[1]=0
  }

  // ---- In the water
  function swim(view,time,high){
    const f=frames.swim,ph=view.swimPhase??0,go=smooth(.08,.7,max(view.swimSpeed??0,view.swimSprint??0)),sp=smooth(.15,.8,view.swimSprint??0),t=time
    const c=((ph/tau)%1+1)%1,wave=sin(ph),prone=lerp(.2,lerp(1.2+.1*wave,1.42,sp),go)
    f.tilt.setFromAxisAngle(X,prone).premultiply(q1.setFromAxisAngle(Z,(view.roll??0)*.4))
    const turn1=.5*sp*go*sin(ph),look1=-prone*.62-(view.pitch??0)*.4
    bend(f,turn1*.3,-.05*go,0,turn1*.6,-.12*go,.03*sin(t*1.3)*(1-go),turn1,-.2*go,0,turn1*.4,look1*.7,0,turn1*.2,look1,0)
    f.shrug=.4*go;hang(f,0,high,0)
    // Laid out as if upright, then tipped forwards with the body.
    const inv=q2.copy(f.tilt).invert(),S=i=>v3.subVectors(P[arm[i]],eye).applyQuaternion(inv).add(eye),Hj=i=>v3.subVectors(P[thigh[i]],eye).applyQuaternion(inv).add(eye)
    for(let i=0;i<2;i++){
      const side=i?-1:1,a=t*2.7+i*1.3,h=f.hands[i],ft=f.feet[i]
      // Treading water: sculling hands, legs turning like an egg beater.
      const hx=.3+.12*sin(a),hy=-.2+.03*cos(a*2),hz=.32+.06*cos(a)
      stroke(c,trio);const bx=trio[0],by=trio[1],bz=trio[2]
      const w=ph+(i?PI:0),cx=.03+.05*max(0,-sin(w)),cy=.54*cos(w)+.03,cz=(sin(w)>0?.4:.24)*sin(w)
      v5.copy(S(i)).add(v4.set(side*lerp(hx-.1,lerp(bx,cx,sp),go),lerp(hy,lerp(by,cy,sp),go),lerp(hz,lerp(bz,cz,sp),go)).multiplyScalar(K))
      const over=sp*go*max(0,-sin(w))
      reach(h,i,v5,side*lerp(-.3,lerp(.15,.0,sp),go),lerp(.1,.9,go),lerp(.9,lerp(.35,.45*max(0,sin(w)),sp),go),side*lerp(.2,.35,go),lerp(1,.25,go),lerp(-.1,-.9,go),shapes.flat,side*1,lerp(-.4,.15,go),lerp(-.3,-.1-.7*over,go))
      kick(c,trio)
      const fl=sin(ph*3+(i?PI:0)),e=t*3.6+i*PI
      v5.copy(Hj(i)).add(v4.set(side*lerp(.13+.08*sin(e),lerp(trio[0],.03,sp),go),-lerp(.6+.07*cos(e),lerp(trio[1],.8,sp),go),lerp(.18+.14*cos(e),lerp(-trio[2],.02+.13*fl,sp),go)).multiplyScalar(K))
      ft.p.copy(v5);turn(ft.q,side*.25,lerp(.55,1.15,go),0);ft.toe=-.2;ft.pole.set(side*lerp(.5,.35,go),0,1)
    }
    tip(f,eye);f.out=0
  }

  // ---- Falling: belly down with the arms out, or head first
  function fall(view,time,high){
    const f=frames.fall,d=smooth(0,1,view.dive??0),t=time,w=sin(t*7.1)*.012+sin(t*3.3)*.02
    const age=smooth(0,.9,view.phaseTime??9)
    f.tilt.setFromAxisAngle(X,lerp(.55,lerp(1.42,2.5,d),age)).premultiply(q1.setFromAxisAngle(Y,-(view.roll??0)*.8)).premultiply(q1.setFromAxisAngle(Z,(view.roll??0)*.9))
    const p=view.pitch??0
    bend(f,0,.1*(1-d),0,0,-.1*(1-d),0,0,-.28*(1-d)-.02,w,0,lerp(-.62,-.5,d)-.12*p,0,.05*sin(t*.8),lerp(-1.05,-.75,d)-.15*p,0)
    f.shrug=.2;hang(f,0,high,0)
    const inv=q2.copy(f.tilt).invert(),rel=b=>v3.subVectors(P[b],eye).applyQuaternion(inv).add(eye)
    for(let i=0;i<2;i++){
      const side=i?-1:1,fl=.018*sin(t*9+i*2)+.02*sin(t*4.1+i)
      v5.copy(rel(arm[i])).add(v4.set(side*lerp(.34,.2,d),lerp(.2,-.47,d)+fl,lerp(-.04,-.12,d)).multiplyScalar(K))
      reach(f.hands[i],i,v5,side*lerp(.12,.25,d),lerp(.95,-.95,d),lerp(.18,.0,d),side*lerp(.1,.7,d),lerp(.15,.1,d),lerp(-1,-.7,d),shapes.open,side*1,lerp(-.8,.1,d),lerp(-.3,-.5,d))
      v5.copy(rel(thigh[i])).add(v4.set(side*lerp(.2,.05,d)+fl*.5,-lerp(.56,.8,d),lerp(-.36,-.1,d)+fl).multiplyScalar(K))
      f.feet[i].p.copy(v5);turn(f.feet[i].q,side*.2,lerp(1.5,1.2,d),0);f.feet[i].toe=-.15;f.feet[i].pole.set(side*.4,-.25,1)
    }
    tip(f,eye);f.out=0
  }

  // ---- Under the canopy with both hands on the brakes
  function glide(view,time,high,wing){
    const f=frames.chute,t=time,swing=.05*sin(t*1.1),bl=view.brakeL??0,br=view.brakeR??0,p=view.pitch??0,flare=min(bl,br)
    f.tilt.setFromAxisAngle(Z,(view.roll??0)*.53).multiply(q1.setFromAxisAngle(X,.03+.05*swing-.2*flare))
    bend(f,0,-.1+.22*flare,0,0,0,0,0,.05-.1*p,0,0,.1-.5*p,0,0,-p*.95,0)
    f.shrug=.55*(1-.7*(bl+br)/2);hang(f,0,high,0)
    for(let i=0;i<2;i++){
      const side=i?-1:1,b=i?br:bl,g=wing?.grips?.[i]
      // The canopy flies towards -Z of its own frame, bodies look along +Z.
      if(g)v5.set(-g.x,g.y,-g.z).applyQuaternion(q1.setFromAxisAngle(Z,(view.roll??0)*.53)).add(v4.set(0,high,0))
      else v5.set(side*(.375+.03*b),high+.3-.34*b,.02+.06*b)
      // The bar of the toggle lies in the fist, the line runs up out of it.
      v4.set(side*.15,-.985,.02).multiplyScalar(0)
      const dy=lerp(.75,.25,b),hf1=v1.set(-side*.2,dy,.55).normalize()
      v5.addScaledVector(hf1,-.066*cm).addScaledVector(v2.set(side*.1,.1,-1),.0)
      reach(f.hands[i],i,v5,hf1.x,hf1.y,hf1.z,side*.5,.1,-.9,barGrip(1.2,cm),side*.75,-.75,-.15)
      const w=swing*(i?1:-1)
      v5.copy(P[thigh[i]]).add(v4.set(side*(.03+.012*sin(t*1.3+i)),-lerp(.78,.7,flare),.14+.05*w+(i?.03:-.03)+.2*flare).multiplyScalar(K))
      f.feet[i].p.copy(v5);turn(f.feet[i].q,side*.16,.42-.3*flare,0);f.feet[i].toe=0;f.feet[i].pole.set(side*.15,0,1)
    }
    f.out=0
  }

  // ---- By the open door of the helicopter
  function stand(view,time,high){
    const f=frames.cabin,t=time,facing=view.yaw+PI,n=(view.id??0)%4,p=clamp(view.pitch??0,-1.2,1.2)
    // Everyone faces the way out and turns with the eyes only so far.
    const way=wrap(PI-facing),hy=clamp(way,-1,1)*.75,buzz=.004*sin(t*31)+.003*sin(t*47),sw=.03*sin(t*.77)
    bend(f,hy,.05,.5*sw,hy*.6,.1-.06*p,-.4*sw,hy*.25,.08-.2*p,-.5*sw,hy*.1,.2-.55*p,0,0,-p*.95,0)
    f.tilt.identity();f.shrug=.1;hang(f,0,high-.05*K+buzz,0)
    const ground=0,cy=cos(hy),sy=sin(hy)
    for(let i=0;i<2;i++){const side=i?-1:1,x=side*.16*K,z=side*.07*K-.02+f.hips.z;sole(f.feet[i],f.hips.x+cy*x+sy*(z-f.hips.z),ground,f.hips.z-sy*x+cy*(z-f.hips.z),hy+side*.18,0,0,i)}
    settleHips(f)
    const hold=places.jumpHolds?.[n],own=places.jumpPlaces?.[n],h=hold&&own?v4.set(hold[0]-own[0],hold[1]-own[1],hold[2]-own[2]):null
    let grab=-1
    if(h){h.applyAxisAngle(Y,-facing);h.y+=high;grab=h.x>0?0:1}
    for(let i=0;i<2;i++){
      const side=i?-1:1
      if(grab===i&&h.distanceTo(P[arm[i]])<(U+F)*1.12){
        const high1=h.y>P[arm[i]].y,q=v5.copy(h)
        const fx=-side*.1,fy=high1?.8:.1,fz=.6
        v1.set(fx,fy,fz).normalize();q.addScaledVector(v1,-.066*cm)
        reach(f.hands[i],i,q,fx,fy,fz,high1?side*.4:side*.2,high1?.3:.9,high1?-.85:-.3,shapes.rail,side*.8,-.7,-.2)
      }else{
        // The free hand rests on the front of the rig.
        onChest(v5,side*.17,-.1,.235);v1.set(-side*.8,.2,.25).applyQuaternion(Q[H.chest]);v2.set(side*.25,.1,1).applyQuaternion(Q[H.chest])
        reach(f.hands[i],i,v5,v1.x,v1.y,v1.z,v2.x,v2.y,v2.z,shapes.rail,side*.9,-.6,-.2)
      }
    }
    f.out=0
  }
  function settleHips(f){
    let low=f.hips.y
    for(let i=0;i<2;i++){const a=f.feet[i].p,j=v4.subVectors(P[thigh[i]],f.hips),h2=(f.hips.x+j.x-a.x)**2+(f.hips.z+j.z-a.z)**2,r=leg*.992;low=min(low,a.y-j.y+sqrt(max(.04,r*r-h2)))}
    if(low<f.hips.y){f.hips.y=low;torso(f)}
  }

  // ---- In a vehicle. The frame is that of the seat, facing the way it drives.
  const rootInverse=new T.Matrix4(),wheelTo=new T.Matrix4()
  function sit(view,time){
    const f=frames.seat,car=view.vehicle,kind=car.kind??car.model?.kind??'jeep',seat=(places.seats[kind]??places.seats.jeep)[view.seat??0]??places.seats.jeep[0]
    const root=car.model.root,t=time,driving=!(view.seat>0),v=car.speed??0,p=clamp(view.pitch??0,-1,1)
    // Vehicles face -Z, a seat may face another way.
    W.multiplyMatrices(root.matrixWorld,mat.makeTranslation(seat.hip[0],0,seat.hip[2])).multiply(mat.makeRotationY(PI+(seat.yaw??0)))
    const yaw=clamp(wrap(view.yaw-(car.yaw??0)-(seat.yaw??0)),-1.9,1.9),shake=.006*sin(t*13)*smooth(1,12,abs(v)),g=clamp((car.steer??0)*v*.02,-.1,.1)
    // A smaller driver sits a little higher and closer.
    const lift=(1-K)*.32
    bend(f,0,-.3,g*.3,yaw*.06,-.2,g*.6,yaw*.2,-.1-.08*p+shake,g,yaw*.55,.04-.5*p,g*.4,yaw,-.95*p+.3*shake,-g*.5)
    f.tilt.identity();f.shrug=driving?.3:.05
    f.hips.set(0,seat.hip[1]+lift*.4+shake*.5,lift*.25);torso(f)
    const gas=driving?max(0,car.throttle??0):0,stop=driving&&car.brake?1:0,ground=seat.floor
    const reachZ=seat.feet-(1-K)*.35
    sole(f.feet[0],.19*K,ground,reachZ,.12,-.08,0,0);f.feet[0].pole.set(.25,1,.35)
    sole(f.feet[1],-.14*K+.08*stop,ground,reachZ+.02-.02*stop,-.12,driving?-.36+.2*max(gas,stop):-.08,0,1);f.feet[1].pole.set(-.25,1,.35)
    f.out=0;f.hold[0]=f.hold[1]=0
    for(let i=0;i<2;i++){
      const side=i?-1:1,h=f.hands[i],at=seat.hands?.[i]
      if(driving&&car.model.wheel){
        // Quarter to three on the rim. They slide back when it turns far.
        const w=car.model.wheel,spin=clamp(car.wheelTurn??0,-1.05,1.05),a=(i?0:PI)+(i?-.12:.12)+spin*(i?1:1)
        w.updateWorldMatrix(true,false)
        wheelTo.multiplyMatrices(rootInverse.copy(W).invert(),w.matrixWorld)
        const own=w.rotation.z,r=.195
        v5.set(cos(a-own)*r,sin(a-own)*r,0).applyMatrix4(wheelTo)
        v1.set(cos(a-own),sin(a-own),0).transformDirection(wheelTo);v2.set(0,0,1).transformDirection(wheelTo);v3.crossVectors(v2,v1)
        // Fingers wrap over the far side of the rim, the palm presses from outside.
        v4.copy(v2).multiplyScalar(-.82).addScaledVector(v1,-.35).normalize()
        const n=v6.copy(v1).addScaledVector(v2,.25).normalize()
        v5.addScaledVector(v4,-.063*cm).addScaledVector(n,.027)
        reach(h,i,v5,v4.x,v4.y,v4.z,n.x,n.y,n.z,barGrip(1.4,cm),side*.75,-1,-.25)
      }else if(at){
        v5.set(-(at[0]-seat.hip[0]),at[1],-(at[2]-seat.hip[2]))
        v1.subVectors(v5,P[arm[i]]).normalize();const fy=v1.y*.5+.05
        v1.set(-side*.08,fy,.9).normalize();v5.addScaledVector(v1,-.065*cm);v5.y+=.026
        reach(h,i,v5,v1.x,v1.y,v1.z,side*.12,1,-.12,shapes.rail,side*.8,-.8,-.2)
      }else{
        // On the thigh, palm down.
        v5.set(side*.15*K,f.hips.y+.135*K,f.hips.z+.27*K+.008*sin(t*.8+i))
        reach(h,i,v5,-side*.18,-.12,1,side*.15,1,.05,shapes.rest,side*.8,-.35,-.6)
      }
    }
    if(!driving&&isLong(s.weapon)){
      // Muzzle down between the knees, stock against the shoulder.
      v5.set(-.04,f.hips.y+.2*K,f.hips.z+.34*K)
      const d=v1.set(.05,-.97,.2).normalize();aimQ(f.gun.q,d,v2.set(0,.2,1))
      const x=(ground+.06-v5.y)/d.y*100
      f.gun.p.copy(v5).addScaledVector(d,-(guns[s.weapon].muzzle*.01-x*.01))
      f.out=1
      if(!seat.hands?.[0]){f.hold[0]=0;const gp=gripOf(s.weapon,cm).right
        v5.set(-7,-3.4,-6.4).multiplyScalar(.01).applyQuaternion(f.gun.q).add(f.gun.p)
        reach(f.hands[0],0,v5,-.75,-.25,.5,.35,.55,.75,shapes.rail,.85,-.4,-.3)}
    }
  }

  // ---- The thing in the hands
  // Orientation of a gun whose muzzle points along `d` with its top towards `u`.
  const gx=new V(),gy=new V(),gz=new V()
  function aimQ(q,d,u){gx.copy(d).normalize();gz.crossVectors(gx,u).normalize();gy.crossVectors(gz,gx);return q.setFromRotationMatrix(mat.makeBasis(gx,gy,gz))}
  // Set a gun so that its point (x, y, z in centimetres) lies at `p`.
  const setAt=(o,x,y,z,p,d,u)=>{aimQ(o.q,d,u);o.p.set(x,y,z).multiplyScalar(-.01).applyQuaternion(o.q).add(p)}
  const mix=(a,b,k)=>{if(k<=0)return;a.p.lerp(b.p,k);a.q.slerp(b.q,k)}
  const gA={p:new V(),q:new Q4()},gB={p:new V(),q:new Q4()},ga=new V(),gd=new V(),gu=new V(),gr=new V()
  function weapon(view,f,time){
    const o=f.gun,id=s.weapon,g=guns[id],aim=clamp(view.aim??0),sprint=clamp(view.sprint??0)*(1-aim),p=clamp(view.pitch??0,-1.3,1.3),c=clamp(view.crouch??0)
    const v=hypot(view.vx,view.vz),busy=smooth(.12,1,v),osc=motion.drive||0,bob=motion.bounce||0,breath=sin(time*1.75),look=smooth(0,1,view.inspect??0),rel=s.rel
    if(!g)return
    const cp=cos(p),sp=sin(p)
    if(g.knife){
      if(!s.cut)move.set(view.axe?axeGuard:guard)
      if(view.skinTime){
        const t=view.skinTime*2*PI/.578
        move.set([-.102+.061*sin(t),-.232-.058*cos(t),.435+.053*cos(t),.59,-.68,.34,0,-.34,-.92,0,0])
      }
      const run=max(sprint,.43*busy+.44*(motion.jog||0))*(1-s.cut)*(1-look)
      onChest(ga,move[0],move[1]+.008*breath+.012*bob,move[2])
      // In the backswing the elbow trails the shoulder, the hand passes
      // outside the belt and the point clears the vest. Work in the body
      // frame so driving the chest forward cannot pull the wrist behind it.
      const arc=osc*osc
      ga.lerp(v5.set(-.046+.064*osc,-.226+.079*arc+.115*osc,.266+.178*osc).multiplyScalar(K).add(P[arm[1]]),run)
      gd.set(move[3],move[4],move[5]).applyAxisAngle(X,-p*.6*s.cut);gu.set(-move[6],-move[7],-move[8]).applyAxisAngle(X,-p*.6*s.cut)
      ga.y+=.35*p*s.cut*max(0,move[2]-.2)
      if(run){gd.lerp(v0.set(.085+.105*osc,.79+.1*osc,.55-.18*osc),run);gu.lerp(v0.set(.05,.55,-.8),run)}
      setAt(o,0,0,0,ga,gd,gu)
      if(look){onChest(ga,-.07,.02,.36);setAt(gA,0,0,0,ga,gd.set(.9,.35,.15).applyAxisAngle(X,.25*sin(time*1.7)),gu.set(.1,.2,-1));mix(o,gA,look)}
      // The free hand guards the chest, or swings when running.
      const h=f.hands[0]
      onChest(v5,.17-.05*s.cut,-.03+.01*breath,.3-.1*s.cut)
      v5.lerp(v1.set(.043+.051*osc,-.278+.079*arc-.108*osc,.187-.185*osc).multiplyScalar(K).add(P[arm[0]]),run)
      reach(h,0,v5,-.35,.62-.64*run,.7,.8,-.1,.5,run>.5?shapes.fist:shapes.claw,.31-.16*run,-.78,-.47-.73*run)
      return
    }
    const eyeR=gr.set(-eyeOf(look2)[0]*2,0,0).applyQuaternion(Q[H.head]).multiplyScalar(.5).add(eye)
    if(g.pistol){
      onChest(ga,-.025+.008*osc,.0+.006*breath+.01*bob-.03*c,.335);gd.set(.05,sin(-.62+p*.55),cos(-.62+p*.55));gu.set(-.05,1,.3)
      setAt(o,-.5,-8,0,ga,gd,gu)
      if(sprint){onChest(ga,-.05+.025*osc,-.02+.02*bob,.27);setAt(gA,-.5,-8,0,ga,gd.set(.35,-.62,.7),gu.set(-.1,.7,.6));mix(o,gA,sprint)}
      if(aim){gd.set(0,sp,cp);gu.set(0,cp,-sp);ga.copy(eyeR).addScaledVector(gd,.5*K);setAt(gA,3,g.sight,0,ga,gd,gu);mix(o,gA,smooth(0,1,aim))}
      if(rel){onChest(ga,-.05,.1,.31);setAt(gA,-.5,-8,0,ga,gd.set(.3,.35+.4*p,.85),gu.set(-.55,.8,-.2));mix(o,gA,rel)}
      if(look){onChest(ga,-.03,.16,.33);setAt(gA,-.5,-8,0,ga,gd.set(.75,.3+.12*sin(time*.9),.5),gu.set(-.25+.3*sin(time*.7),1,.0));mix(o,gA,look)}
    }else{
      // Carry across the chest on the trigger grip. Pivoting a long gun at
      // the butt pulls the forward glove beyond the shorter arm's reach.
      const low=-.23+.34*p-.065*busy
      onChest(ga,-.095+.007*osc,.019+.006*breath+.014*bob,.267)
      gd.set(.70,sin(low),.704*cos(low)).applyQuaternion(Q[H.chest])
      gu.set(.012,1,.16).applyQuaternion(Q[H.chest])
      setAt(o,0,-8,0,ga,gd,gu)
      if(sprint){
        // Carried across the body, rocking with the shoulders.
        onChest(ga,-.13+.03*osc,-.115+.022*bob,.255);setAt(gA,-2.5,-8,0,ga,gd.set(.74,.52+.05*osc,.36),gu.set(-.42,.8,.3));mix(o,gA,sprint)
      }
      if(aim){
        gd.set(0,sp,cp);gu.set(0,cp,-sp)
        onChest(ga,-.125,.19,.115)
        const ahead=v0.subVectors(eyeR,ga).dot(gd)
        // The cheek lies on the stock, not in it.
        eyeR.x-=.012*K
        setAt(gA,clamp(g.butt+ahead*100,g.butt+9,g.butt+19),g.sight,0,eyeR,gd,gu);mix(o,gA,smooth(0,1,aim))
      }
      if(rel){onChest(ga,-.13,.12,.1);setAt(gA,g.butt,g.heel,0,ga,gd.set(.3,.16+.5*p,.94),gu.set(-.52,.85,0));mix(o,gA,rel*(1-.45*aim))}
      if(look){onChest(ga,-.12,.05,.3);setAt(gA,-2.5,-8,0,ga,gd.set(.8,.42+.1*sin(time*.8),.42),gu.set(-.1+.35*sin(time*.6),.9,-.35));mix(o,gA,look)}
    }
    // The kick goes back along the barrel and lifts the muzzle.
    const age=view.fireAge??9,k=recoil[id]
    if(k&&age<.6){
      const hit=min(1,.35+age*45)*exp(-age*15)
      gd.set(1,0,0).applyQuaternion(o.q);gu.set(0,0,1).applyQuaternion(o.q)
      ga.set(g.butt*.01,0,0).applyQuaternion(o.q).add(o.p)
      q0.setFromAxisAngle(gu,k[1]*hit);o.p.sub(ga).applyQuaternion(q0).add(ga);o.q.premultiply(q0);o.p.addScaledVector(gd,-k[0]*hit)
    }
  }
  const look2=look

  // ---- Bending arms and legs
  const {limb2,joint,end,u1,u2,hinge}=createLimbSolver()
  function shoulder(i){
    // The collar bone follows the hand: forwards when it reaches out, up when it reaches high.
    const h=final.hands[i],d=v1.subVectors(rest[arm[i]],rest[clav[i]]).applyQuaternion(Q[H.chest]),len=d.length()
    d.divideScalar(len)
    const to=v2.subVectors(h.p,P[arm[i]]),r=to.length()/(U+F);to.normalize()
    const k=.09+.32*smooth(.86,1.04,r)*smooth(-.85,-.15,to.y),lift=final.shrug*.16+.12*smooth(.2,.9,to.dot(v4.set(0,1,0).applyQuaternion(Q[H.chest])))
    v3.copy(d).addScaledVector(to,k).addScaledVector(v4.set(0,1,0).applyQuaternion(Q[H.chest]),lift+.08).normalize()
    q0.setFromUnitVectors(d,v3);Q[clav[i]].copy(q0).multiply(Q[H.chest])
    P[arm[i]].copy(P[clav[i]]).addScaledVector(v3,len)
  }
  const elbow={right:new V(),offset:0,weight:0},pronation=[null,null]
  function armTo(i,doFingers=true,axe=false){
    const h=final.hands[i],S=P[arm[i]]
    // Measure outwards in the moving chest frame, with a little more
    // room around the vest as each hand comes back beside the waist.
    const side=i?-1:1
    elbow.right.copy(X).applyQuaternion(Q[H.chest])
    const shoulderWidth=side*v0.subVectors(S,P[H.chest]).dot(elbow.right)
    const forward=v0.subVectors(h.p,S).dot(v1.copy(Z).applyQuaternion(Q[H.chest]))
    const clearance=((s.weapon==='knife'?.256:.248)-.018*smooth(.15,.4,forward))*K
    elbow.offset=side*clamp(clearance-shoulderWidth,.024*K,.077*K)
    elbow.weight=rig.ground*(1-s.cut)*(1-.8*s.rel)
    limb2(S,h.p,U,F,h.pole,elbow)
    // The shoulder only swings; the twist of the arm grows towards the elbow.
    v1.copy(arm0[i]).applyQuaternion(Q[clav[i]])
    q0.setFromUnitVectors(v1,u1).multiply(Q[clav[i]])
    between(Q[roll[i]],arm0[i],hinge0[i],u1,hinge);Q[arm[i]].copy(q0).slerp(Q[roll[i]],.3)
    between(Q[fore[i]],fore0[i],hinge0[i],u2,hinge)
    P[roll[i]].copy(S).addScaledVector(u1,U*.5);P[fore[i]].copy(joint);P[twist[i]].copy(joint).addScaledVector(u2,F*.55);P[hand[i]].copy(end)
    P[elbows[i]].copy(joint);Q[elbows[i]].copy(Q[roll[i]]).slerp(Q[fore[i]],.5)
    if(axe){
      // The two body sizes reach their limits at different points in the
      // swing. Pivot the whole grasp about the solved wrist so the haft
      // stays in the fingers even at maximum extension.
      const o=rig.gun,fingers=v1.copy(F0[i]).applyQuaternion(h.q)
      const angle=fingers.angleTo(u2)
      q0.setFromUnitVectors(fingers,u2).slerp(q1.identity(),min(1,.14/max(.001,angle)))
      h.q.premultiply(q0)
      o.p.sub(h.p).applyQuaternion(q0).add(end)
      o.q.premultiply(q0)
    }
    Q[hand[i]].copy(h.q)
    // Turning the palm turns the far half of the forearm with it.
    q1.copy(h.q).multiply(q0.copy(Q[fore[i]]).invert())
    const along=q1.x*u2.x+q1.y*u2.y+q1.z*u2.z,a=2*atan2(along,q1.w)
    // Stay on the same side of the +/- PI boundary as the previous pose.
    // Otherwise aiming down while moving can flip a sleeve by 100 degrees.
    const last=pronation[i],turn=last===null?wrap(a):last+wrap(a-last)
    pronation[i]=clamp(turn,-PI-.35,PI+.35)
    Q[twist[i]].setFromAxisAngle(u2,pronation[i]*.72).multiply(Q[fore[i]])
    // Fingers, joint after joint (skipped for distant figures; skin() binds them rigidly to the hand).
    if(!doFingers)return
    const b=h.bend
    for(let d=0;d<5;d++){
      q0.copy(Q[hand[i]]);if(!d)q0.multiply(q1.setFromAxisAngle(across[i],b[15]))
      for(let j=0;j<3;j++){
        const n=H[digits[d]+j+sides[i]],up=j?n-1:hand[i]
        q0.multiply(q1.setFromAxisAngle(flex[d][i],b[d*3+j]));Q[n].copy(q0)
        P[n].subVectors(rest[n],rest[up]).applyQuaternion(Q[up]).add(P[up])
      }
    }
  }
  function legTo(i){
    const ft=final.feet[i]
    limb2(P[thigh[i]],ft.p,thighL,shinL,ft.pole)
    between(Q[thigh[i]],thighD[i],X,u1,hinge);between(Q[shin[i]],shinD[i],X,u2,hinge)
    P[shin[i]].copy(joint);P[foot[i]].copy(end);Q[foot[i]].copy(ft.q)
    P[kneecaps[i]].copy(joint);Q[kneecaps[i]].copy(Q[thigh[i]]).slerp(Q[shin[i]],.5)
    Q[toe[i]].copy(ft.q).multiply(q0.setFromAxisAngle(X,-ft.toe));from(P[toe[i]],toe[i],foot[i])
  }

  // ---- One frame
  const handA=newHand(),live=[]
  function pose(view,{land,time,wing=null,gaze=null,snap=false,fingers:doFingers=true}){
    let dt=time-s.time
    const jump=hypot(view.x-(s.x??view.x),view.z-(s.z??view.z))>4&&view.phase==='ground'
    if(!s.ready||dt<0||dt>.6||jump)start(view,time)
    dt=clamp(time-s.time,0,.12);s.time=time;s.x=view.x;s.z=view.z
    const c=clamp(view.crouch??0),car=view.phase==='drive'&&view.vehicle?.model?.root?view.vehicle:null
    const seated=!!car,wet=view.swimming?1:0
    const mode=seated?'seat':view.down?'down':view.phase==='cabin'?'cabin':view.phase==='fall'?'fall':view.phase==='chute'?'chute':wet?'swim':view.climbing?'climb':view.reviving?'kneel':'ground'
    // Getting into a car is a cut, everything else a movement.
    if((s.mode==='seat')!==(mode==='seat')||snap||!s.mode)for(const m of modes)weight[m]=m===mode?1:0
    s.mode=mode
    const rate=mode==='climb'?29:mode==='down'||weight.down>.01?6:mode==='kneel'||weight.kneel>.01?7:mode==='swim'?5:mode==='chute'?4.5:9
    let sum=0
    for(const m of modes){weight[m]+=((m===mode?1:0)-weight[m])*ease(rate,dt);if(weight[m]<.004)weight[m]=0;sum+=weight[m]}
    const base=view.y-1.68+.53*c
    if(mode==='climb'){s.railYaw=view.ladderYaw??view.yaw;s.railBase=view.ladderBase??0}
    const facing=mode==='climb'?s.railYaw+PI:view.yaw+PI+wrap((s.railYaw??view.yaw)-view.yaw)*weight.climb

    // What is carried. A new weapon starts from where it hung.
    const busyHands=max(smooth(0,.25,view.mapProgress??0),smooth(0,.25,view.packProgress??0))
    if(view.weapon!==s.weapon){s.weapon=view.weapon;s.out=0;s.swapped=0}
    s.swapped+=dt
    const loaded=mode==='ground'&&view.logs>0
    s.haul+=((loaded?1:0)-s.haul)*ease(13,dt)
    s.stack+=((loaded&&view.logs===2?1:0)-s.stack)*ease(16,dt)
    const armed=(mode==='ground'&&!loaded||mode==='down'||mode==='seat'&&view.seat>0)&&!(busyHands>.5)?1:0
    s.out+=(armed-s.out)*ease(armed?9:11,dt);if(armed&&s.out>.995)s.out=1
    const rl=view.reload??-1
    s.rel+=((rl>=0&&rl<.9?1:0)-s.rel)*ease(rl>=0?11:8,dt);if(s.rel<.004)s.rel=0
    const long=view.axe?.68:view.secondary?.72:.5,cutting=s.weapon==='knife'&&(view.fireAge??9)<long
    s.cut=cutting?min(1,(s.cut??0)+dt*30):max(0,(s.cut??0)-dt*8)

    if(!seated)W.makeRotationY(facing).setPosition(view.x,base,view.z)
    const ground=mode==='down'||mode==='kneel'||weight.down||weight.kneel?floorAt(land,view.x,view.z,base+.05)-base:0
    // The feet are kept up to date, so a stance can always return to them.
    live.length=0
    for(const m of modes){
      if(!weight[m])continue
      if(m==='ground')walk(view,land,dt,time)
      else if(m==='climb')climb(view,base)
      else if(m==='kneel')kneel(view,time,ground)
      else if(m==='down')lie(view,time,ground)
      else if(m==='swim')swim(view,time,1.68-.53*c)
      else if(m==='fall')fall(view,time,1.68)
      else if(m==='chute')glide(view,time,1.68,wing)
      else if(m==='cabin')stand(view,time,1.68)
      else sit(view,time)
      live.push(m)
    }
    if(!weight.ground)motion.reset()
    // Blend the stances.
    final.e.fill(0);final.hips.set(0,0,0);final.shrug=0
    let done=0
    for(const m of live){
      const f=frames[m],w=weight[m]/sum;done+=w;const k=w/done
      for(let i=0;i<15;i++)final.e[i]+=(f.e[i]-final.e[i])*k
      final.hips.lerp(f.hips,k);final.shrug+=(f.shrug-final.shrug)*k
      if(k===1)final.tilt.copy(f.tilt);else final.tilt.slerp(f.tilt,k)
      for(let i=0;i<2;i++){
        const a=final.feet[i],b=f.feet[i],h=final.hands[i],n=f.hands[i]
        if(k===1){a.p.copy(b.p);a.q.copy(b.q);a.pole.copy(b.pole);a.toe=b.toe;h.p.copy(n.p);h.q.copy(n.q);h.pole.copy(n.pole);h.bend.set(n.bend)}
        else{a.p.lerp(b.p,k);a.q.slerp(b.q,k);a.pole.lerp(b.pole,k);a.toe+=(b.toe-a.toe)*k;blendHand(h,n,k)}
      }
    }
    torso(final)
    rig.ground=weight.ground/sum
    hands(view,time,busyHands,mode)
    timber()
    const axe=view.axe&&s.weapon==='knife'&&rig.ground>.96&&s.out>.9&&busyHands<.1&&s.haul<.01
    for(let i=0;i<2;i++){shoulder(i);armTo(i,doFingers,i===1&&axe);legTo(i)}
    face(view,time,dt,rig.map>.72?rig.paper.p:gaze)
    for(let i=0;i<2;i++){rig.feet[i].copy(P[toe[i]]);rig.lift[i]=max(0,P[toe[i]].y-rest[toe[i]].y)}
    rig.mode=mode;rig.long=isLong(s.weapon)
    skin(doFingers)
    return rig
  }
  function blendHand(h,n,k){h.p.lerp(n.p,k);h.q.slerp(n.q,k);h.pole.lerp(n.pole,k);for(let j=0;j<16;j++)h.bend[j]+=(n.bend[j]-h.bend[j])*k}
  function start(view,time){
    climbClock.time=undefined
    s.ready=true;s.time=time-.016;s.mode=null;s.weapon=view.weapon;s.out=1;s.rel=0;s.cut=0;s.gait=((view.bob??0)%tau+tau)%tau
    s.haul=view.logs?1:0;s.stack=view.logs===2?1:0
    if(s.haul||view.climbing)s.out=0
    motion.reset();pronation.fill(null)
  }

  const slot={p:new V(),q:new Q4()}
  // Lay out the sheet first, then solve the elbows from its two edges.
  // The survivor faces +Z, so the left hand belongs on the -X leaf.
  function readPaper(p,time){
    const sheet=rig.paper,rise=smooth(.14,.57,p)
    onChest(sheet.p,-.05*(1-rise),-.25+.34*rise,.32+.13*rise)
    sheet.q.copy(Q[H.chest]).multiply(q0.setFromAxisAngle(X,.64+.24*(1-rise))).multiply(q1.setFromAxisAngle(Y,PI))
    for(let i=0;i<2;i++)foldAngles(sheet.angles[i],p,i?1:-1,time)
  }
  function gripPaper(i,side,p,time){
    const sheet=rig.paper,a=sheet.angles[i]
    v5.set(0,gripHeight(-side,p,time),0)
    for(let j=0;j<3;j++){v5.x-=side*span*cos(a[j]);v5.z+=span*sin(a[j])}
    v5.multiplyScalar(sheet.scale).applyQuaternion(sheet.q).add(sheet.p)
    q0.copy(sheet.q).multiply(q1.setFromAxisAngle(Y,side*a[2]))
    // Thumb toward the reader, the other four pads behind the sheet.
    // Match the glove size of this body rather than the torso height.
    v5.addScaledVector(v3.set(-side*.0446,-.0634,.0272).applyQuaternion(q0),cm)
    v1.set(side*.341,.717,-.608).applyQuaternion(q0)
    v2.set(-side*.872,0,-.49).applyQuaternion(q0)
    reach(handA,i,v5,v1.x,v1.y,v1.z,v2.x,v2.y,v2.z,pageGrip,side*.7,-.9,-.1)
  }
  function hands(view,time,away,mode){
    const w=weight.ground+weight.kneel>0||mode==='ground',o=rig.gun,id=s.weapon,g=guns[id]
    // Map or pack in front of the chest.
    const p=view.mapProgress??0,map=smooth(.02,.25,p),pack=smooth(0,.8,view.packProgress??0)*(1-map)
    if(map>pack&&weight.ground>.01)readPaper(p,time)
    if((map||pack)&&weight.ground>.01)for(let i=0;i<2;i++){
      const side=i?-1:1,a=time*3.1+i*2
      if(map>pack)gripPaper(i,side,p,time)
      else{onChest(v5,side*(.12+.03*sin(a)),-.2+.03*sin(a*1.3),.33+.04*cos(a));v1.set(-side*.3,-.65,.7).applyQuaternion(Q[H.chest]);v2.set(side*.5,.6,.5).applyQuaternion(Q[H.chest]);reach(handA,i,v5,v1.x,v1.y,v1.z,v2.x,v2.y,v2.z,shapes.claw,side*.8,-.6,-.3)}
      blendHand(final.hands[i],handA,max(map,pack)*weight.ground)
    }
    rig.map=map*weight.ground;rig.pack=pack*weight.ground
    // Where the gun is: hanging, on its way, or in the hands.
    o.id=id;o.out=s.out
    if(!g)return
    carry(slot,id,view)
    const lying=weight.down,seated=weight.seat
    if(lying>.5&&frames.down.out){o.p.copy(frames.down.gun.p);o.q.copy(frames.down.gun.q)}
    else if(seated){if(isLong(id)&&view.seat>0){o.p.copy(frames.seat.gun.p);o.q.copy(frames.seat.gun.q)}else{o.p.copy(slot.p);o.q.copy(slot.q);o.out=0}}
    else{
      frames.ground.gun.p.copy(slot.p);frames.ground.gun.q.copy(slot.q)
      weapon(view,{gun:o,hands:[handA,handA]},time)
      if(lying){mix(o,frames.down.gun,smooth(0,.5,lying))}
    }
    const drawn=smooth(.12,.8,s.out)
    if(!seated&&lying<.5&&drawn<1){
      // Around the shoulder or up from the thigh.
      const mid=sin(PI*drawn)
      gA.p.copy(o.p);gA.q.copy(o.q);o.p.copy(slot.p);o.q.copy(slot.q);mix(o,gA,drawn)
      onChest(v5,g.pistol?-.34:-.42,g.pistol||g.knife?-.2:.2,.12);o.p.lerp(v5,mid*.45)
    }
    if(lying||seated)return
    const grip=gripOf(id,cm),hold=smooth(.35,1,s.out)*(1-smooth(0,.6,max(map,pack)))
    if(g.knife&&weight.ground)blendHand(final.hands[0],handA,hold*weight.ground)
    if(hold<=0)return
    // Reach for the gun; if the far hand is too short, it holds closer and
    // the gun comes a little nearer.
    const on=(i,m,k,trigger)=>{
      const mw=m.wrist,mF=m.F,mN=m.N
      handA.p.set(mw[0],mw[1],mw[2]).multiplyScalar(.01).applyQuaternion(o.q).add(o.p)
      v1.set(mF[0],mF[1],mF[2]).applyQuaternion(o.q);v2.set(mN[0],mN[1],mN[2]).applyQuaternion(o.q);between(handA.q,F0[i],N0[i],v1,v2);handA.bend.set(trigger??m.bend)
    }
    const firing=(view.fireAge??9)<.35?1:0,ready=max(smooth(.5,1,view.aim??0),firing)
    on(1,grip.right,hold)
    if(grip.right.rest)for(let j=3;j<6;j++)handA.bend[j]=lerp(grip.right.rest[j],grip.right.bend[j],ready)
    const aim=clamp(view.aim??0)
    handA.pole.set(g.knife?-.18:lerp(-.5,-.85,aim*(g.pistol?.2:1)),g.knife?-.78:-1+.35*aim*(g.pistol?0:1),g.knife?-1.18:-.45)
    blendHand(final.hands[1],handA,hold)
    if(grip.left){
      let slide=0
      for(let n=0;n<5;n++){
        on(0,grip.left)
        handA.p.add(v3.set(grip.gunHold??g.hold??0,0,0).multiplyScalar(.01).addScaledVector(X,-slide*.01).applyQuaternion(o.q))
        if(s.rel>0){hug(view,grip,g,o,slide)}
        // Room left for this arm, with the shoulder brought forward.
        v3.subVectors(handA.p,P[arm[0]]);const over=(v3.length()-(U+F)*.87-.026*K)*100
        if(over<=.02||s.rel>.5||n===4)break
        const room=(g.slide??0)-slide
        if(room>.05)slide+=min(room,over*1.35)
        else{o.p.addScaledVector(v3.normalize(),-over*.0062);final.hands[1].p.addScaledVector(v3,-over*.0062*hold)}
      }
      handA.pole.set(g.pistol?.64:lerp(.38,.65,aim),-1,g.pistol?-.35:-.26)
      blendHand(final.hands[0],handA,hold)
    }
  }
  const magWrist=new V()
  // The left hand leaves the fore-end, takes the magazine out and brings the next.
  function hug(view,grip,g,o,slide){
    const t=clamp(view.reload>=0?view.reload:1),k=smooth(.1,.2,t)*(1-smooth(.74,.86,t)),m=grip.left.mag
    placeMagazine(magazine,s.weapon,t)
    if(k<=0)return
    const mw=m.wrist,mF=m.F,mN=m.N
    magWrist.set(mw[0],mw[1],mw[2]).applyEuler(magazine.rotation).add(magazine.position).multiplyScalar(.01).applyQuaternion(o.q).add(o.p)
    v1.set(mF[0],mF[1],mF[2]).applyEuler(magazine.rotation).applyQuaternion(o.q);v2.set(mN[0],mN[1],mN[2]).applyEuler(magazine.rotation).applyQuaternion(o.q)
    between(q2,F0[0],N0[0],v1,v2)
    handA.p.lerp(magWrist,k);handA.q.slerp(q2,k);for(let j=0;j<16;j++)handA.bend[j]+=(m.bend[j]-handA.bend[j])*k
    // An open palm on the way between the two.
    const loose=sin(PI*smooth(.02,.2,t))*(t<.2?1:0)+sin(PI*smooth(.72,.9,t))*(t>.72?1:0)
    for(let j=0;j<15;j++)handA.bend[j]+=(shapes.claw[j]-handA.bend[j])*.6*loose
  }
  // Where a weapon hangs when it is not in use, in the frame of the body.
  function carry(out,id,view,index=(view.slots??emptySlots).indexOf(id)){
    if(id==='usp'||id==='knife'){
      const pistol=id==='usp',h=rig.sockets?.[pistol?'holster':'sheath']
      const b=thigh[pistol?1:0],Qb=Q[b],r=rest[b]
      if(h){
        const ho=h.o,hd=h.d,hu=h.u,ha=h.at
        out.p.set(ho[0],ho[1],ho[2]).sub(r).applyQuaternion(Qb).add(P[b]);aimQ(out.q,v1.set(hd[0],hd[1],hd[2]).applyQuaternion(Qb),v2.set(hu[0],hu[1],hu[2]).applyQuaternion(Qb))
        out.p.sub(v3.set(ha[0],ha[1],ha[2]).multiplyScalar(.01).applyQuaternion(out.q))
      }
      return out
    }
    const g=guns[id],mid=(g.butt+g.muzzle)/2,first=index!==1,under=first||view.slots?.[0]===s.weapon&&s.out>.5||!view.slots?.[0]
    if(view.worn){
      // Beside the pack, muzzle down.
      onChest(v3,first?-.225:.225,-.02,-.19);v1.set(first?-.05:.05,-1,.05).applyQuaternion(Q[H.chest]);v2.set(first?-.35:.35,.03,-.95).applyQuaternion(Q[H.chest])
    }else{
      // Slung across the back.
      const side=first?1:-1
      onChest(v3,.0,-.0,under?-.168:-.225);v1.set(side*.55,-.83,.06).applyQuaternion(Q[H.chest]);v2.set(-side*.83,-.55,-.02).applyQuaternion(Q[H.chest])
    }
    setAt(out,mid,-3,0,v3,v1,v2)
    return out
  }

  // ---- Eyes and lids
  function face(view,time,dt,gaze){
    if(time>s.nextBlink){s.blinkAt=time;s.nextBlink=time+1.8+3.6*((time*7.31)%1)}
    if(time>s.nextGaze||s.nextGaze-time>4){s.nextGaze=time+.5+1.9*((time*3.77)%1);s.gazeTo[0]=.13*(((time*12.7)%1)-.5);s.gazeTo[1]=.07*(((time*5.3)%1)-.5)}
    for(let i=0;i<2;i++)s.gaze[i]+=(s.gazeTo[i]-s.gaze[i])*ease(28,dt)
    const a=time-s.blinkAt,shut=smooth(0,.07,a)*(1-smooth(.1,.23,a)),weak=weight.down*.45+.12*smooth(60,10,view.health??100)
    let gy=s.gaze[0],gp=s.gaze[1]
    if(gaze){
      // Look at a point, as far as eyes turn.
      v1.copy(gaze).sub(eye).applyQuaternion(q0.copy(Q[H.head]).invert())
      gy=clamp(atan2(v1.x,v1.z),-.42,.42)+gy*.25;gp=clamp(-atan2(v1.y,hypot(v1.x,v1.z)),-.3,.3)+gp*.25
    }
    const droop=clamp(max(shut,weak)+.32*max(0,gp))
    for(let i=0;i<2;i++){
      from(P[lids[i]],lids[i],H.head);Q[lids[i]].copy(Q[H.head]).multiply(q0.setFromAxisAngle(X,.21*droop-.25*max(0,-gp)))
      P[lids[i]].add(v1.set(0,-.0073*droop,.00046*droop).applyQuaternion(Q[H.head]))
      from(P[eyes[i]],eyes[i],H.head);Q[eyes[i]].copy(Q[H.head]).multiply(turn(q0,gy,gp,0))
    }
  }

  function skin(doFingers=true){
    const m=rig.matrices,f0s=fingerStart[0],f0e=fingerEnd[0],f1s=fingerStart[1],f1e=fingerEnd[1]
    for(let b=0,o=0;b<count;b++,o+=16){
      if(!doFingers&&((b>=f0s&&b<f0e)||(b>=f1s&&b<f1e)))continue
      const q=Q[b],p=P[b],r=rest[b],x=q.x,y=q.y,z=q.z,w=q.w
      const xx=x*x*2,yy=y*y*2,zz=z*z*2,xy=x*y*2,xz=x*z*2,yz=y*z*2,wx=w*x*2,wy=w*y*2,wz=w*z*2
      m[o]=1-yy-zz;m[o+1]=xy+wz;m[o+2]=xz-wy;m[o+3]=0;m[o+4]=xy-wz;m[o+5]=1-xx-zz;m[o+6]=yz+wx;m[o+7]=0;m[o+8]=xz+wy;m[o+9]=yz-wx;m[o+10]=1-xx-yy;m[o+11]=0
      m[o+12]=p.x-(m[o]*r.x+m[o+4]*r.y+m[o+8]*r.z);m[o+13]=p.y-(m[o+1]*r.x+m[o+5]*r.y+m[o+9]*r.z);m[o+14]=p.z-(m[o+2]*r.x+m[o+6]*r.y+m[o+10]*r.z);m[o+15]=1
    }
    if(!doFingers){
      for(let s=0;s<2;s++){
        const ho=hand[s]*16,start=fingerStart[s],end=fingerEnd[s]
        for(let b=start;b<end;b++)m.copyWithin(b*16,ho,ho+16)
      }
    }
  }
  // A point of the bound body, carried along by one bone.
  function point(out,b,at){return out.set(at[0],at[1],at[2]).sub(rest[b]).applyQuaternion(Q[b]).add(P[b])}
  return rig
}
