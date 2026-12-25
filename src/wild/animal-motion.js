import * as T from 'three'
import {clamp,smooth,lerp} from './land.js'

const {sin,cos,min,max,PI,hypot,atan2,acos,abs}=Math
const tau=2*PI
export const fallTime=a=>a.deer?1.14:.76
export const leftFront=6, leftHind=14
export function newPose(){
  return {joints:Array.from({length:22},()=>new T.Matrix4()),world:new T.Matrix4()}
}
// Vertices are in metres, facing local -X. Between adjacent joints the skin
// interpolates the two rest-to-posed transforms. The antlers stay on the skull.
export function weights(deer,x,y,z,part,ar,k){
  let parent=0,child=0,t=0
  if(part===1){child=3;t=deer?smooth(.917,.81,y):smooth(.15,.184,x)}
  else if(part===2||part===3){
    parent=2;child=part+2;t=deer?smooth(1.293,1.341,y):smooth(.24,.268,y)
  }else if(deer?y>1.11&&x<-.51:y>.169&&x<-.077){
    parent=1;child=2;t=deer?max(smooth(1.11,1.22,y),smooth(-.68,-.72,x)):max(smooth(.169,.222,y),smooth(-.14,-.17,x))
  }else if(deer?y>.87&&x<-.29:y>.127&&x<-.03){
    child=1;t=deer?smooth(.87,1.11,y)*smooth(-.29,-.53,x):smooth(.127,.169,y)*smooth(-.03,-.077,x)
  }else{
    const rear=x>0
    const leg=(rear?leftHind:leftFront)+(z>0?0:4)
    if(deer){
      if(y<.138){parent=leg+2;child=leg+3;t=smooth(.138,.039,y)}
      else if(y<(rear?.466:.42)){parent=leg+1;child=leg+2;t=smooth(rear?.466:.42,rear?.34:.293,y)}
      else {
        child=leg+1
        t=smooth(rear?.766:.805,rear?.503:.495,y)*smooth(.129,.298,abs(x))*smooth(.008,.062,abs(z))
      }
    }else if(rear){
      if(part===7){child=leg+2;t=1}
      else {child=leg;t=smooth(.156,.067,y)*smooth(.006,.059,x)*smooth(.016,.054,abs(z))}
    }else{
      if(y<.035){parent=leg+1;child=leg+2;t=smooth(.035,.016,y)}
      else {child=leg+1;t=smooth(.114,.04,y)*smooth(-.033,-.076,x)*max(smooth(.005,.033,abs(z)),smooth(.053,.028,y))}
    }
  }
  ar[k]=parent;ar[k+1]=child;ar[k+2]=t;ar[k+3]=part
}
const e=new T.Euler(),q=new T.Quaternion(),v=new T.Vector3(),w=new T.Vector3()
function turn(out,parent,x,y,z,rx,ry,rz,dx=0,dy=0,dz=0){
  q.setFromEuler(e.set(rx,ry,rz,'YXZ'))
  v.set(-x,-y,-z).applyQuaternion(q)
  out.makeRotationFromQuaternion(q)
  out.setPosition(v.x+x+dx,v.y+y+dy,v.z+z+dz)
  if(parent)out.premultiply(parent)
}
// Move the toe back at ground speed during stance. The free leg overtakes
// it in the air, folding the carpus or hock with a two-link solve.
function deerLeg(j,leg,side,hind,a,move,run,lift,fall){
  const phase=(a.phase+(side>0?0:.5-.387*run)+(hind?.19+.313*run:0))%1
  const stance=.64-.345*run
  const swing=clamp((phase-stance)/(1-stance))
  const reach=(phase<stance?phase/stance-.5:.5-smooth(0,1,swing))*(.71+.29*run)
  const high=sin(PI*swing)**1.3
  const bias=side>0?(hind?.077:.0185):(hind?-.061:-.063)
  const x=hind?.35:-.392,y=hind?.60:.69
  const hx=(hind?.508:-.394)+.48*bias,hy=hind?.397:.36
  const fx=(hind?.43:-.412)+.93*bias,fy=.054
  const angle=hind?(move*(reach*1.26-.17*run)-fall*.44):0
  turn(j[leg],j[0],.43,.81,side*.10,0,0,angle)
  v.set(x,y,0).applyMatrix4(j[leg])
  const endX=fx+move*(reach-bias)+fall*(hind?.144:.219)
  const endY=fy+move*high*(.132+.25*run)+fall*(hind?.197:.23)
  const dx=endX-v.x,dy=v.y-endY
  const r1=hypot(x-hx,y-hy),r2=hypot(fx-hx,fy-hy)
  const d=clamp(hypot(dx,dy),abs(r1-r2)+.01,r1+r2-.00002)
  const axis=atan2(dx,dy)
  // The front carpus flexes towards the muzzle. The hind hock flexes
  // in the opposite direction, with the shank falling forward from it.
  const fold=hind?1:-1
  const upper=axis+fold*acos(clamp((r1*r1+d*d-r2*r2)/(2*r1*d),-1,1))-atan2(hx-x,y-hy)
  const lower=axis-fold*acos(clamp((r2*r2+d*d-r1*r1)/(2*r2*d),-1,1))-atan2(fx-hx,hy-fy)
  const u=lerp(upper-angle-lift,hind?1.14:-.69,fall)
  const l=lerp(lower-upper,hind?-1.22:1.85,fall)
  turn(j[leg+1],j[leg],x,y,side*.1,.16*side*fall,0,u)
  turn(j[leg+2],j[leg+1],hx,hy,side*.106,0,0,l)
  turn(j[leg+3],j[leg+2],fx,.099,side*.106,0,0,lerp(-lower+1.17*high*move,hind?.63:.1,fall))
}

export const hopSpan=a=>lerp(.51,.79,smooth(1.5,4.55,a.speed))
export const hopPhase=a=>clamp((a.phase-.105)/hopSpan(a))
function rabbitLeg(j,leg,side,hind,move,run,flight,fall){
  // One forepaw reaches before the other. The hind paws push off as
  // a pair, with a small difference in ankle extension during flight.
  const kick=sin(PI*flight)
  const push=kick*(1.35+run*.5)*move
  const reach=kick*(2*flight-1)*move
  const lead=side*kick*move
  if(hind){
    // Unfold the haunch on push-off, then sweep the long foot back under the body.
    turn(j[leg],j[0],.105,.106,side*.053,.16*side*fall,0,push*.326-reach*.53+fall*.32,.009*push,.0005*push)
    turn(j[leg+2],j[leg],.141,.024,side*.064,0,-.065*lead,push*1.113-reach*.52+.31*fall-.142*lead)
  }else{
    turn(j[leg+1],j[0],-.079,.092,side*.032,0,0,.076*push-reach*2.13+.75*fall+.183*lead,0,.009*push)
    turn(j[leg+2],j[leg+1],-.108,.028,side*.032,0,0,.30*push-reach*.31-.38*fall)
  }
}
export function poseAnimal(a,land,time,out){
  const {joints:j,world}=out,{deer,x,z,yaw}=a
  const scale=deer?1:.25,side=a.side||1
  const elapsed=a.deadFor/fallTime(a)
  const f=a.alive?0:clamp(elapsed)
  const collapse=smooth(.025,.69,f),roll=smooth(.24,.81,f)
  const settle=sin(PI*smooth(.71,1,f))
  const awake=a.alive?1:1-smooth(0,.26,f)
  const move=smooth(.01,deer?.86:.63,a.speed)*awake
  const run=smooth(1.55,deer?5.6:4.55,a.speed)
  const p=tau*a.phase,beat=time*2.36+a.id*17
  const watch=awake*(1-move),flinch=max(a.hurt||0,sin(PI*clamp(f*3.24)))
  const h=deer?.79:.106
  const flight=deer?0:hopPhase(a)
  const flightHeight=deer?.065*run*max(0,sin(p-.8))**2:sin(PI*flight)*(.064+.132*run)
  const back=deer?(.017*sin(p*2)+run*.047*sin(p+.33)):.265*(flight-.58)*sin(PI*flight)
  const lift=move*back+flinch*.046*side
  const spring=deer?.016*cos(p*2+.71)-.032*run:-.012*sin(PI*clamp(a.phase/.116))
  let dy=move*(flightHeight+spring)+.0042*scale*watch*sin(beat)
  // The front folds first. The chest drops as it tips, rebounds once on
  // the down-slope shoulder, then the head and ears settle independently.
  dy+=sin(PI*clamp(f/.73))*(a.launch||0)-collapse*(deer?.561:.046)+settle*.048*scale
  const angle=side*((deer?1.455:1.42)*roll+.151*settle+.19*flinch)
  turn(j[0],null,0,h,0,angle,0,lift-.139*sin(PI*collapse),0,dy)
  const feed=watch*(a.alert>0?0:smooth(.46,.93,sin(beat*.33)))
  const scan=watch*(.29+.36*sin(beat*.37))*(1-feed)
  const nod=move*(deer?.071*sin(p-.72):-.15*sin(PI*flight))
  const drop=deer?.91:.56
  turn(j[1],j[0],deer?-.39:-.077,deer?.907:.13,0,0,scan*.26,feed*drop+nod+roll*.236-flinch*.14)
  turn(j[2],j[1],deer?-.638:-.117,deer?1.229:.202,0,0,scan*.74-side*roll*.3,
    feed*.55+.038*awake*sin(beat*1.83)+roll*.48+settle*.14)
  turn(j[3],j[0],deer?.58:.16,deer?.907:.073,0,0,watch*.16*sin(beat*.86),
    deer?move*(.51+run*1.36+.13*sin(p)):.18*sin(p)*move)
  for(let k=0;k<2;k++){
    const s=k===0?1:-1
    const flick=.36*smooth(.64,1,sin(beat*1.43+s*4.91))*watch
    turn(j[4+k],j[2],deer?-.641:-.112,deer?1.299:.244,s*(deer?.057:.018),
      -s*(flick+.19*run*move),s*.25*watch*sin(beat+s),-(deer?.29:1.02+s*.085)*move-.72*roll-flick)
    for(let r=0;r<2;r++){
      const leg=leftFront+4*k+r*8
      if(deer)deerLeg(j,leg,s,r,a,move,run,lift,collapse)
      else rabbitLeg(j,leg,s,r,move,run,flight,collapse)
    }
  }
  const l=scale*.4,dx=l*cos(yaw),dz=-l*sin(yaw)
  const slope=clamp((land.height(x+dx,z+dz)-land.height(x-dx,z-dz))/(2*l),-.57,.57)
  const cross=clamp((land.height(x-dz,z+dx)-land.height(x+dz,z-dx))/(2*l),-.54,.54)
  world.makeRotationFromEuler(e.set(-Math.atan(cross),yaw,Math.atan(slope),'YXZ')).setPosition(x,a.y,z)
  // Keep the hooves, haunches and head on the floor even during the roll.
  let low=10
  function touch(bone,X,Y,Z,radius=0){
    w.set(X,Y,Z).applyMatrix4(j[bone]).applyMatrix4(world)
    low=min(low,w.y-land.height(w.x,w.z)-radius)
  }
  for(let k=0;k<4;k++){
    const s=k%2?-1:1,rear=k>=2
    if(deer)touch(9+4*k,rear?s>0?.488:.36:s>0?-.407:-.484,0,s*.105)
    else touch(8+4*k,rear?.081:-.125,.005,s*(rear?.06:.032),.006)
  }
  touch(0,deer?-.32:-.075,deer?.78:.102,0,deer?.177:.057)
  touch(0,deer?.39:.10,deer?.79:.097,0,deer?.17:.082)
  touch(2,deer?-.685:-.143,deer?1.245:.206,0,deer?.08:.046)
  if(f<.7&&low>0)low=max(0,low-flightHeight*move-(a.launch||0)*sin(PI*clamp(f/.73)))
  world.elements[13]-=low
  return out
}

