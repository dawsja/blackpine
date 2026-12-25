import * as T from 'three'
import {takeEdge} from './arms-rig.js'
import {axle} from './laptop-model.js'
import {keys,keyFor,pad,deckHalf} from './laptop-keys.js'

// How the laptop and the two hands move. Nothing here draws, so every bit of it
// can be stepped and measured in a test. One number, `lift`, says how far the
// laptop is out, 0 to 1. It never jumps, not even in how fast it speeds up, and
// everything else is a smooth function of it. Turning round halfway is then
// nothing special: the number just heads the other way from where it is.
const {PI,sin,cos,exp,min,max,abs,sqrt,hypot}=Math
const V=T.Vector3,Q=T.Quaternion
export const pace={open:7.2,shut:10.6}
export const opened=104.3*PI/180
export const wakes=[56,80].map(a=>a*PI/180)
const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x
// Starts and ends without a kink in speed or acceleration.
export const ease=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*t*(t*(t*6-15)+10)}
const swell=(a,b,x)=>{const t=clamp((x-a)/(b-a));return 64*(t*(1-t))**3}

// Exact steps of damped springs, so the frame rate makes no difference.
// Third order: position, speed and acceleration all stay continuous.
export function glide(s,to,w,dt){
  const e=s.x-to,c=s.v+w*e,d=(s.a+2*w*s.v+w*w*e)/2,k=exp(-w*dt)
  const q=e+c*dt+d*dt*dt,r=c+2*d*dt
  s.x=to+q*k;s.v=(r-w*q)*k;s.a=(2*d-2*w*r+w*w*q)*k
  return s.x
}
// Second order, for things that follow the player's own hand.
export function chase(s,to,w,dt){
  const e=s.x-to,c=s.v+w*e,k=exp(-w*dt)
  s.x=to+(e+c*dt)*k;s.v=(c-w*(e+c*dt))*k
  return s.x
}
// A stiff thing that rings a little when knocked.
export function wobble(s,to,w,z,dt){
  const e=s.x-to,f=w*sqrt(1-z*z),k=exp(-z*w*dt),b=(s.v+z*w*e)/f,c=cos(f*dt),n=sin(f*dt)
  s.x=to+k*(e*c+b*n);s.v=k*((b*f-z*w*e)*c-(e*f+z*w*b)*n)
  return s.x
}

// Where the hinge is and how the deck is tipped, for any `lift`. Metres.
export const rest={x:0,y:-.0842,z:-.56,pitch:5.3*PI/180}
export function stance(p,out={}){
  // Up along an arc: the lid shows its back first, then the deck levels out.
  const rise=1-(1-min(1,p/.86))**3,level=ease(.06,.86,p),near=1-level
  out.x=rest.x+.07*(1-rise)
  out.y=rest.y-.09*(1-rise)+.016*swell(.1,.8,p)-.012*near
  out.z=rest.z+.055*near-.05*(1-rise)
  out.pitch=rest.pitch+.86*near;out.yaw=-.2*(1-rise)-.05*near;out.roll=-.2*(1-rise)
  // The lid leaves its catch softly, carries on a touch too far and comes back.
  const u=clamp((p-.26)/.74)
  out.lid=opened*u*u*u*(4-3*u)+.05*swell(.74,1,p)
  out.wake=ease(wakes[0],wakes[1],out.lid)
  out.focus=ease(0,.6,p)
  return out
}

const palm=.0083
// The free glove with one more shape, 2: a hand resting at a trackpad, its
// fingers long and their tips level. The shape
// is made from the ones the glove already has, finger by finger.
export function workGlove(glove){
  const out=glove.clone(),roots=[3.36,1.17,-1.02,-3.05],splay=[.053,-.014,-.072,-.14],straight=[.72,.88,.98,1]
  for(const mesh of out.children){
    const g=mesh.geometry,geo=new T.BufferGeometry(),{position:p,normal:n}=g.attributes,shapes=g.morphAttributes
    geo.index=g.index
    for(const [name,a] of Object.entries(g.attributes))geo.setAttribute(name,a)
    const flat={position:new Float32Array(p.count*3),normal:new Float32Array(p.count*3)}
    for(let j=0;j<p.count;j++){
      const x=p.getX(j),z=p.getZ(j)
      let finger=0,near=9
      roots.forEach((r,i)=>{const d=abs(z-r-splay[i]*max(0,x-9));if(d<near){near=d;finger=i}})
      const thumb=z>4.9||x<8.6&&p.getY(j)<-.9&&z>3.6,k=thumb?0:ease(5.5,10,x)
      const curl=thumb?.55*ease(4,6,z):0,open=k*straight[finger]
      for(const [name,base] of [['position',p],['normal',n]])for(let c=0;c<3;c++){
        const b=base.array[j*3+c]
        flat[name][j*3+c]=b+curl*(shapes[name][0].array[j*3+c]-b)+open*(shapes[name][1].array[j*3+c]-b)
      }
    }
    geo.morphAttributes={position:[...shapes.position,new T.BufferAttribute(flat.position,3)],normal:[...shapes.normal,new T.BufferAttribute(flat.normal,3)]}
    mesh.geometry=geo;mesh.updateMorphTargets()
  }
  return out
}
// Fingertips measured on the glove itself. The index touches with its pad.
function measure(glove){
  const parts=glove.children.map(m=>({p:m.geometry.attributes.position,m:m.geometry.morphAttributes.position}))
  const at=(part,j,c,f,out)=>{
    const {p,m}=part,get=a=>[a.getX(j),a.getY(j),a.getZ(j)],b=get(p),curl=get(m[0]),flat=get(m[2])
    return out.fromArray(b.map((v,i)=>v+c*(curl[i]-v)+f*(flat[i]-v)))
  }
  let best=null
  const v=new V()
  for(const part of parts)for(let j=0;j<part.p.count;j++)if(part.p.getX(j)>14.4&&part.p.getZ(j)>2.3){
    at(part,j,.1,.8,v);const low=v.y-.16*v.x
    if(!best||low<best.low)best={low,part,j}
  }
  return {tip:(c,f,out)=>at(best.part,best.j,c,f,out)}
}

export function createMotion({freeL}){
  const {tip}=measure(freeL)
  const lift={x:0,v:0,a:0},body=stance(0),frame=new T.Matrix4(),lidFrame=new T.Matrix4(),spin=new T.Euler(0,0,0,'YXZ'),unit=new V(1,1,1)
  const position=new V(),quaternion=new Q(),hinge=new V(),turn=new Q()
  const fingers=['KeyF','KeyJ'].map(code=>{const k=keyFor(code);return {home:k,x:{x:k.x,v:0},z:{x:k.z,v:0},up:{x:1,v:0},press:{x:0,v:0}}})
  // The right index finger is the one on the trackpad.
  const finger=fingers[1],typing={x:0,v:0},shake={x:0,v:0},bend={x:0,v:0}
  const caps=new Float32Array(keys.length),springs=keys.map(()=>({x:0,v:0,hold:0})),live=new Set(),queue=[]
  const mouse={x:0,z:pad.z,down:false,moved:0}
  let want=0,time=0,now=null,since=9,knock=0
  const gloves=[-1,1].map(side=>({side,position:new V(),quaternion:new Q(),curl:0,pinch:1,flat:0,elbow:new V()}))

  const x=new V(),y=new V(),z=new V(),basis=new T.Matrix4(),t=new V(),n=new V(),o=new V(),web=new T.Object3D()
  web.scale.setScalar(palm)
  const pose=()=>({p:new V(),q:new Q(),curl:0,pinch:0,flat:0})
  const A=pose(),B=pose(),C=pose(),D=pose(),E=pose()
  // Hand with its index fingertip on a point. `head` turns the fingers towards
  // the middle, `dip` lowers the tips below the wrist, `tilt` the thumb side.
  function touch(out,side,at,m,head,dip,tilt,curl,flat){
    x.set(-side*sin(head)*cos(dip),-sin(dip),-cos(head)*cos(dip))
    y.set(0,1,0).addScaledVector(x,-x.y).normalize();z.set(-side*cos(head),0,side*sin(head)*side)
    z.addScaledVector(x,-z.dot(x)).normalize();y.crossVectors(x,z).multiplyScalar(side).normalize()
    y.multiplyScalar(cos(tilt)).addScaledVector(z,sin(tilt)).normalize()
    if(side>0)x.negate()
    z.crossVectors(x,y)
    out.q.setFromRotationMatrix(basis.makeBasis(x,y,z)).premultiply(turn.setFromRotationMatrix(m))
    tip(curl,flat,t).multiplyScalar(palm);t.x*=-side
    out.p.copy(at).applyMatrix4(m).sub(t.applyQuaternion(out.q));out.curl=curl;out.pinch=0;out.flat=flat
    return out
  }
  // Carrying the case by its side: fingers under it, thumb along the edge.
  function hold(out,side,along){
    const m=frame
    o.set(side*.1797,-.0285,along*.01).applyMatrix4(m)
    x.set(-side*.7145,.005,-.6997).transformDirection(m);n.set(-side*.5124,.8587,0).transformDirection(m)
    web.scale.set(-side*palm,palm,palm);takeEdge(web,side,o,x,n,.027)
    out.p.copy(web.position);out.q.copy(web.quaternion);out.curl=.179;out.pinch=.547;out.flat=0
    return out
  }
  function mix(out,a,b,k,bow){
    out.p.lerpVectors(a.p,b.p,k);if(bow)out.p.addScaledVector(bow,sin(PI*k)**2)
    out.q.slerpQuaternions(a.q,b.q,k);out.curl=a.curl+(b.curl-a.curl)*k;out.pinch=a.pinch+(b.pinch-a.pinch)*k;out.flat=a.flat+(b.flat-a.flat)*k
    return out
  }
  const bow1=new V(.035,-.015,.05),bow2=new V(.02,.0,.03),raise=new V()
  function hands(){
    const p=lift.x,k=typing.x
    const [left,right]=gloves
    // Right: carries the edge, flips the lid up with its fingertips, then works.
    hold(A,1,6.5)
    const lean=body.lid*.62
    o.set(.052,(21.45+.12)*.01,.0042)
    touch(B,1,o,lidFrame,0,0,0,.12,.5)
    // The fingers turn only part of the way with the lid.
    x.set(-.16,sin(lean+.12),-cos(lean+.12)).normalize();y.set(0,cos(lean+.12),sin(lean+.12)).addScaledVector(x,-0).normalize()
    y.addScaledVector(x,-x.dot(y)).normalize();x.negate();z.crossVectors(x,y)
    B.q.setFromRotationMatrix(basis.makeBasis(x,y,z));tip(.12,.5,t).multiplyScalar(palm);t.x*=-1
    B.p.copy(o).applyMatrix4(lidFrame).sub(t.applyQuaternion(B.q))
    const f=finger,h=max(0,f.up.x)
    o.set(f.x.x*.01,(h-.07*f.press.x)*.01,f.z.x*.01)
    // On the keys the hand points straighter ahead. One that reaches for the
    // far rows stretches out and lifts its elbow.
    const far=s=>clamp((8.4-s.z.x)/5.3),farR=far(f),farL=far(fingers[0]),head=x=>.06+.16*clamp((x+10)/20)
    touch(C,1,o,frame,.62*(1-k)+head(f.x.x)*k,.18*(1-k)+.2*k+.05*f.press.x,0,.2*(1-k)+.3*(1-farR)*k+.04*f.press.x,1-k+(.7+.3*farR)*k)
    mix(D,A,B,ease(.08,.38,p),bow1);mix(E,D,C,ease(.56,.96,p),bow2)
    right.position.copy(E.p);right.quaternion.copy(E.q);right.curl=E.curl;right.pinch=E.pinch;right.flat=E.flat
    // Left: carries the side, then rests by the keys, and joins in on them.
    hold(A,-1,6.5)
    o.set(-.126,(.02+.05*sin(time*.6)**2)*.01,.13)
    touch(B,-1,o,frame,.3,.17,0,.2,1)
    // Round the edge of the case, not through it.
    o.set(-.165,.05,.12);touch(C,-1,o,frame,.5,.12,-.1,.2,.8)
    mix(E,A,C,ease(.42,.76,p),raise.set(-.08,0,0));mix(D,E,B,ease(.6,.97,p),raise.set(0,.01,0))
    if(k>0){
      const l=fingers[0]
      o.set(l.x.x*.01,(max(0,l.up.x)-.07*l.press.x)*.01,l.z.x*.01)
      touch(C,-1,o,frame,head(-l.x.x),.2+.05*l.press.x,0,.3*(1-farL)+.04*l.press.x,.7+.3*farL);mix(B,D,C,clamp(k),raise.set(0,.008,.004))
    }
    const got=k>0?B:D
    left.position.copy(got.p);left.quaternion.copy(got.q);left.curl=got.curl;left.pinch=got.pinch;left.flat=got.flat
    // Elbows stay by the body and give a little when a hand moves.
    left.elbow.set(-.33+.25*(left.position.x+.2),-.43+.21*k*farL,-.03);right.elbow.set(.335+.3*(right.position.x-.1),-.43+.21*k*farR,-.03)
  }
  function place(){
    stance(lift.x,body)
    const breath=clamp(lift.x)
    spin.set(body.pitch+(.0022*sin(time*1.31+.6)+.05*shake.x)*breath,body.yaw+.0024*sin(time*.83)*breath,body.roll+.0026*sin(time*.71+1)*breath)
    position.set(body.x+.0009*sin(time*.77)*breath,body.y+(.0016*sin(time*1.5)-.012*shake.x)*breath,body.z)
    quaternion.setFromEuler(spin);frame.compose(position,quaternion,unit)
    lidFrame.makeRotationX(PI/2-body.lid-bend.x*breath).setPosition(hinge.set(0,axle*.01,0)).premultiply(frame)
  }
  // One key goes down. Without a finger it still moves, for keys used outside of text.
  function tap(key,time=.075){if(!key)return;springs[key.i].hold=time;live.add(key.i)}
  function type(c){
    const key=keyFor(c)
    if(!key)return null
    if(queue.length>1)tap(queue.shift().key)
    queue.push({key});since=0
    return key
  }
  function work(dt){
    since+=dt;mouse.moved=max(0,mouse.moved-dt)
    const busy=now||queue.length
    // Back to the trackpad after a pause, or sooner when the mouse is used.
    const writing=busy||since<(mouse.moved?.35:1.5)
    chase(typing,writing?1:0,11,dt)
    if(!now&&queue.length){const {key}=queue.shift();now={key,side:key.x<0?0:1,t:0,down:0}}
    fingers.forEach((f,side)=>{
      let tx=mouse.x,tz=mouse.z,up=0,press=mouse.down?1:0
      if(writing||!side){
        // Over the last key it pressed, on its own half of the board.
        const mine=now?.side===side,key=mine?f.home=now.key:f.home
        tx=key.x+(key.w>1.6?-.2:0);tz=key.z+.12;up=1.05+.1*sin(time*2.3+side*2);press=0
        if(mine){
          now.t+=dt
          if(!now.down&&(hypot(f.x.x-tx,f.z.x-tz)<.5||now.t>.2)){now.down=dt;tap(now.key,.07);knock=1}
          if(now.down){now.down+=dt;up=now.down<.075?.05:.7;press=now.down<.075?1:0;if(now.down>.115)now=null}
        }
      }
      // The further there is to go, the higher the hand travels.
      up+=min(1.7,max(0,hypot(f.x.x-tx,f.z.x-tz)-1.2)*.34)
      chase(f.x,tx,writing?36:24,dt);chase(f.z,tz,writing?36:24,dt)
      chase(f.up,up,writing?52:20,dt);chase(f.press,press,60,dt)
    })
    for(const i of live){
      const s=springs[i];s.hold-=dt
      chase(s,s.hold>0?1:0,85,dt);caps[i]=s.x
      if(s.hold<=0&&s.x<.002){s.x=s.v=caps[i]=0;live.delete(i)}
    }
    // A hard press shakes the whole machine by a fraction of a millimetre.
    const down=max(finger.press.x,fingers[0].press.x)
    wobble(shake,down*.05,30,.35,dt);wobble(bend,(down+knock)*.0011,41,.13,dt);knock=0
  }
  function step(dt){
    dt=min(.1,max(0,dt));time+=dt
    glide(lift,want,want?pace.open:pace.shut,dt)
    if(abs(lift.x-want)<1.5e-4&&abs(lift.v)<2e-3){lift.x=want;lift.v=lift.a=0}
    work(dt);place();hands()
  }
  function snap(v){want=v;lift.x=v;lift.v=lift.a=0;place();hands()}
  snap(0)
  return {lift,body,position,quaternion,frame,lidFrame,gloves,caps,finger,fingers,typing,palm,bend,
    get want(){return want},set want(v){want=v?1:0},
    get progress(){return clamp(lift.x)},
    get lidAngle(){return body.lid+bend.x*clamp(lift.x)},
    // Anything still moving apart from breathing.
    get busy(){return live.size>0||!!now||queue.length>0},
    step,snap,type,tap,
    // u and v run over the screen from the top left. The finger mirrors them.
    point(u,v){
      const nx=pad.x+(u-.5)*(pad.w-1.7),nz=pad.z+(v-.5)*(pad.h-1.1)
      if(hypot(nx-mouse.x,nz-mouse.z)>.02)mouse.moved=.5
      mouse.x=nx;mouse.z=nz
    },
    click(on){mouse.down=on;if(on)mouse.moved=.5},
    calm(){queue.length=0;now=null;since=9;mouse.down=false}
  }
}
