import {clamp,smooth,lerp} from './land.js'
import {floorAt} from './footing.js'

const {sin,cos,PI,exp,abs,min,max,hypot,atan2}=Math,tau=2*PI
const wrap=a=>a-tau*Math.round(a/tau)

// One step, in metres. The simulation, sound cues and both player rigs all
// use the same clock. The normal 4.29 m/s pace is already a jog.
export function stepLength(v,crouch=0){
  return min(1.9,.31+.24*min(v,1.7)+.222*max(0,v-1.7))*(1-.18*crouch)
}

// Hermite interpolation through the swing, in the moving pelvis frame.
// At both ends the ankle is moving backwards at road speed (fixed in the
// world). In between, the heel folds under the thigh and the shin swings out.
function swing(u,back,front,rate,run){
  const peak=lerp(.862,.805,run)
  const through=lerp(.48,.545,run)
  const rear=back-lerp(.012,.066,run),lead=front+lerp(.025,.148,run)
  if(u<.14)return cubic(u/.14,back,rear,-rate*.14,0)
  if(u<through)return cubic((u-.14)/(through-.14),rear,0,0,1.92*(through-.14))
  if(u<peak)return cubic((u-through)/(peak-through),0,lead,1.92*(peak-through),0)
  // Start retracting the shin before contact. Match ground speed at
  // touchdown without overshooting the forward reach of the leg.
  const t=(u-peak)/(1-peak),power=rate*(1-peak)/(lead-front)
  return lead+(front-lead)*t**max(1.7,power)
}
function cubic(t,a,b,v,w){return a+(b-a)*t*t*(3-2*t)+t*(1-t)*((1-t)*v-t*w)}
function arch(t,peak){
  return t<peak?smooth(0,peak,t):smooth(1,peak,t)
}

// Reach limit for an individual leg. While the foot is airborne, bring the
// heel up a little earlier rather than driving the hips down to reach it.
// The rounded limit keeps the knee flexing through full extension.
export function fitStep(hip,foot,length){
  const reach=Math.sqrt(max(.08,(length*.995)**2-(hip.x-foot.x)**2-(hip.z-foot.z)**2))
  const d=hip.y-foot.y-reach
  const excess=d<-.038?0:d>.038?d:(d+.038)**2/.152
  const lift=min(.115,excess*smooth(0,.012,foot.lift))
  foot.y+=lift
  return excess-lift
}

// Each figure owns two world-space contact points. During stance the boot
// rolls from heel to ball about that anchor. Turns and stops replant one foot
// at a time. A missed network frame cannot leave an anchor metres behind.
export function createStride(scale=1,ankle=.09,ball=.122){
  const feet=[1,-1].map(side=>({side,contact:false,x:0,y:0,z:0,pitch:0,yaw:0,lift:0,toe:0}))
  const motion={feet,update,reset,support,phase:0}
  let ready=false,yaw=0,phase=0,previous=0,fall=0,landAge=2
  let lastHip=Infinity
  function reset(){ready=false;lastHip=Infinity}
  // When a trailing boot finally leaves the ground after braking, let the
  // knees extend over several frames. A terrain height change is separate.
  function support(height,dt){
    lastHip=min(height,lastHip+dt*1.18)
    return lastHip
  }
  function update(view,land,dt,origin=view){
    const {x,z}=origin,{vx=0,vz=0}=view,v=hypot(vx,vz),c=clamp(view.crouch??0),aim=view.aim??0
    const facing=view.yaw+PI,grounded=view.grounded!==false,base=view.y-1.68+.53*c
    const travel=v>.12?atan2(vx,vz):facing,dir=travel-facing
    const busy=smooth(.12,.95,v),jog=smooth(1.68,3.45,v)*(1-c),fast=smooth(4,7.35,v)*(1-c)
    const strafe=abs(sin(dir)),move=v>.15
    const goal=facing+busy*.77*Math.asin(sin(dir))-(1-busy)*(.22+.12*aim)
    if(!ready){yaw=goal;landAge=2;fall=0;phase=view.bob??0}
    const lag=wrap(goal-yaw)
    if(move||abs(lag)>.22)yaw+=lag*(1-exp(-dt*12))
    yaw=facing+clamp(wrap(yaw-facing),-1.08,1.08)
    const length=stepLength(v,c)
    if(ready&&move&&grounded){
      const step=v*dt*PI/length
      // Reconcile interpolated network samples without winding the cycle
      // backward during packet gaps. Local steps follow the clock exactly.
      const diff=(view.bob??0)-previous
      const actual=diff>0&&diff<PI?diff:step
      phase+=actual
      if(Number.isFinite(view.bob)&&diff>0)phase+=clamp(wrap(view.bob-phase),-.22*actual,.22*actual)
    }
    previous=view.bob??0
    phase=(phase%tau+tau)%tau
    if(grounded){landAge+=dt;if(landAge>.5)fall=0}
    else{landAge=0;fall=min(fall,view.vy??0)}
    const dip=.14*smooth(1.5,6,-fall)*arch(landAge/.41,.19)
    const sideStep=smooth(.2,.94,strafe),backStep=smooth(-.1,-.88,cos(dir))
    const duty=min(lerp(.588+.027*c,.285-.091*fast,jog),(.42-.14*sideStep-.127*backStep)/length)*scale
    const ground=grounded?floorAt(land,x,z,base+.05):base
    const sy=sin(yaw),cy=cos(yaw),sf=sin(facing),cf=cos(facing)
    const dx=sin(travel),dz=cos(travel),forward=cos(travel-yaw)
    const weight=cos(phase-PI*duty)*busy
    const drive=cos(phase-.1)*busy*(1-2*smooth(-.1,-.57,cos(dir)))
    const beat=(phase/PI)%1
    const compression=cos(tau*(beat-lerp(.044,duty*.70,jog)))
    const drop=lerp(.033+.018*compression,.064+.034*compression+.006*fast,jog)
    motion.phase=phase;motion.drive=drive;motion.weight=weight;motion.speed=v
    motion.busy=busy;motion.jog=jog;motion.fast=fast;motion.yaw=wrap(yaw-facing)
    motion.drop=(.014*(1-busy)+drop*busy+.386*c+.026*aim)*scale+dip
    motion.dip=dip;motion.bounce=-compression*busy;motion.ground=ground-base
    motion.sway=weight*lerp(.031,.014,jog)*scale
    motion.setback=(-.012-.078*c-(.04*jog+.025*fast)*(1-1.7*backStep))*scale
    for(let i=0;i<2;i++){
      const st=feet[i],side=st.side,other=feet[1-i]
      const ph=(phase/tau+.5*i)%1,contact=ph<duty,u=clamp((ph-duty)/(1-duty))
      const stance=2*length*duty,lead=stance*lerp(lerp(.413,.324,jog),.52,backStep+.38*sideStep),trail=lead-stance
      const width=(.113-.042*busy-.018*jog+.036*c+.026*strafe*busy)*scale
      const stagger=side*(.105+.064*aim+.11*c)*(1-busy)*scale
      const lateral=side*width
      const homeX=x+cy*lateral+sy*stagger,homeZ=z-sy*lateral+cy*stagger
      const toeYaw=yaw+side*lerp(i?.235:.095,.06,busy)
      const oldX=st.gx,oldZ=st.gz,oldAngle=st.angle
      let lift=0,pitch=0,roll=0
      if(!ready){
        st.gx=homeX;st.gz=homeZ;st.angle=toeYaw;st.contact=false
        st.settle=0;st.stepping=false;st.height=ground;st.dx=st.dz=0;st.start=toeYaw
      }
      if(!grounded){
        const high=side>0?.14:-.18
        st.gx=homeX+sy*high;st.gz=homeZ+cy*high;st.angle=toeYaw
        st.contact=false;st.stepping=false;st.dx=st.dz=0;st.start=toeYaw
        lift=.055+(i?.09:.22)*smooth(-7,1,view.vy??0);pitch=i?.68:.22
      }else if(move){
        st.stepping=false
        const along=(contact?lead-ph*2*length:swing(u,trail,lead,2*length*(1-duty),jog))*busy
        let tx=homeX+dx*along,tz=homeZ+dz*along
        // The trailing leg passes outside its partner on a lateral step.
        const across=side*((tx-x)*cy-(tz-z)*sy)
        const open=max(0,.045*scale-across)
        tx+=cy*side*open;tz-=sy*side*open
        const heel=-.24+.164*jog,push=.78+.14*jog
        if(contact){
          const offset=hypot(st.gx-tx,st.gz-tz)
          if(!st.contact||offset>.22+.064*strafe){
            st.gx=tx;st.gz=tz;st.angle=toeYaw
          }
          const k=ph/duty,t=clamp((k-.615)/.385)
          pitch=lerp(heel*(1-smooth(0,.22,k))+push*t*t*(2-t),
            .27*(1-smooth(0,.35,k))-.18*smooth(.74,1,k),backStep)
          roll=max(0,pitch)
        }else{
          if(st.contact){
            st.dx=clamp(st.gx-st.targetX,-.095,.095);st.dz=clamp(st.gz-st.targetZ,-.095,.095);st.start=st.angle
          }
          const fade=smooth(.5,0,u)
          st.gx=tx+st.dx*fade;st.gz=tz+st.dz*fade
          st.angle=toeYaw+wrap((st.start??toeYaw)-toeYaw)*fade
          // Toe clearance is lowest as the boots pass in a walk. Sprinting
          // instead recovers with a high heel, then drives the knee forward.
          const walk=.054*arch(u,.22)+.023*arch(clamp((u-.48)/.52),.55)
          const flight=(.184+.126*fast)*arch(u,.37)+.066*arch(u,.76)
            +.056*arch(clamp((u-.63)/.37),.69)
          lift=lerp(walk,flight,jog)*(1-.46*backStep)*scale*(1-.3*c)*busy
          pitch=lerp(push*(1-smooth(.155,.655,u))+(.055+.21*jog)*arch(clamp(u/.6),.4)+heel*smooth(.57,.88,u),
            -.18+.45*smooth(.3,.83,u),backStep)
          roll=max(0,pitch)*smooth(.31,0,u)
        }
        st.targetX=tx;st.targetZ=tz;st.contact=contact
        const amount=(.24+.76*abs(forward))*busy*(1-.28*sideStep)
        pitch*=amount;roll*=amount
      }else{
        const err=hypot(homeX-st.gx,homeZ-st.gz),turn=wrap(toeYaw-st.angle)
        if(!st.stepping&&!other.stepping&&(err>.06||abs(turn)>.32)){
          st.stepping=true;st.settle=0;st.fromX=st.gx;st.fromZ=st.gz;st.start=st.angle
        }
        if(st.stepping){
          st.settle=min(1,st.settle+dt/.235)
          const t=smooth(0,1,st.settle)
          st.gx=lerp(st.fromX,homeX,t);st.gz=lerp(st.fromZ,homeZ,t)
          st.angle=st.start+wrap(toeYaw-st.start)*t
          lift=.053*sin(PI*st.settle);st.stepping=t<1
        }
        if(i)pitch=roll=.63*smooth(.4,1,c)
        st.contact=!st.stepping;st.dx=st.dz=0;st.targetX=st.gx;st.targetZ=st.gz
      }
      // If a stop, jump or reversal changes the target partway through a
      // stride, finish the transfer over several frames. Leave an ordinary
      // planted heel and a fresh network pose exactly where they belong.
      if(ready){
        const distance=hypot(st.gx-oldX,st.gz-oldZ),limit=(3.25+v*1.93)*dt
        if(distance>limit&&distance<1.1){
          st.gx=lerp(oldX,st.gx,limit/distance);st.gz=lerp(oldZ,st.gz,limit/distance)
          st.contact=false;lift=max(lift,.045*smooth(.035,.18,distance-limit))
        }
        st.angle=oldAngle+clamp(wrap(st.angle-oldAngle),-dt*12,dt*12)
        lift=st.lift+clamp(lift-st.lift,-dt*4,dt*4)
        pitch=st.pitch+clamp(pitch-st.pitch,-dt*23,dt*23)
        roll=st.toe+clamp(roll-st.toe,-dt*23,dt*23)
      }
      const h=grounded?ground+clamp(floorAt(land,st.gx,st.gz,ground+.06)-ground,-.32,.32):base
      st.height+=clamp(h-st.height,-dt*3,dt*3)
      if(!ready||!grounded||abs(h-st.height)>.38)st.height=h
      const angle=wrap(st.angle-facing),a=st.gx-x,b=st.gz-z
      // Roll about the sole, then peel the toes off at the end of push-off.
      const pivot=pitch<0?-.071*scale:ball
      const rise=ankle*cos(pitch)+pivot*sin(pitch),travelZ=ankle*sin(pitch)+pivot*(1-cos(pitch))
      st.x=a*cf-b*sf+sin(angle)*travelZ;st.z=a*sf+b*cf+cos(angle)*travelZ
      st.y=st.height-base+rise+lift
      st.pitch=pitch;st.yaw=angle;st.lift=lift;st.toe=roll;st.progress=ph
    }
    ready=true
    return motion
  }
  return motion
}
