import * as T from 'three'
import {clamp,rng} from './land.js'
import {floorAt} from './footing.js'
import {kinds} from './particles.js'

const {sqrt,sin,cos,max,abs,min,exp,hypot,atan2,log}=Math
const wet=new T.Color(0x790609),fine=new T.Color(0x770807),stain=new T.Color(0x660308)
const reach=(drag,t)=>(1-exp(-drag*t))/drag

// Horizontal displacement is linear in reach. Stop spray at a closed door
// or wall even when the ground can be seen through a gap beside it.
function barrier(near,x,y,z,v,drag,t){
  if(!near)return t
  for(const o of near){
    if(o.roofOnly||!o.halfX||o.h<.45)continue
    const dx=o.x-x,dz=o.z-z
    const ix=1/(v.x||1e-8),iz=1/(v.z||1e-8)
    const enter=max(0,dx*ix-o.halfX*abs(ix),dz*iz-o.halfZ*abs(iz))
    if(enter>=reach(drag,t)||enter>min(dx*ix+o.halfX*abs(ix),dz*iz+o.halfZ*abs(iz)))continue
    const at=-log(1-drag*enter)/drag
    const h=y+v.y*enter-4.9*at*at
    if(h>=o.y&&h<o.y+o.h)t=at
  }
  return t
}

// Solve the same flight used in the vertex shader. Correct the intersection
// for drag, camber, raised paving and decking. A bead and its surface mark
// share one clock, including the small delay as the droplet separates.
function bead(pool,land,level,x,y,z,v,drag,size,delay,r,near,lifetime=6){
  let t=(v.y+sqrt(v.y*v.y+19.6*max(0,y-level)))/9.8
  let px,pz,h,gap,speed
  for(let i=0;i<6;i++){
    const d=reach(drag,t)
    px=x+v.x*d;pz=z+v.z*d
    h=floorAt(land,px,pz,level)
    gap=y+v.y*d-4.9*t*t-h
    speed=max(.65,9.8*t-v.y*exp(-drag*t))
    if(abs(gap)<.002||i===5)break
    t=clamp(t+gap/speed,.003,1.64)
  }
  const stop=barrier(near,x,y,z,v,drag,t)
  if(stop<.003)return
  pool.emit(kinds.blood,x,y,z,v.x,v.y,v.z,stop,size,wet,drag,9.8,.67+.53*r(),delay)
  if(stop<t||abs(gap)>.022||h<0)return
  const radius=size*(2.65+r()*2.1)*clamp(speed*.26,.72,1.46)
  const step=clamp(.4*radius,.012,.042)
  const dx=(floorAt(land,px+step,pz,h)-floorAt(land,px-step,pz,h))/(2*step)
  const dz=(floorAt(land,px,pz+step,h)-floorAt(land,px,pz-step,h))/(2*step)
  if(abs(dx)+abs(dz)>1.28)return
  // A shallow impact leaves an elongated, directional stain.
  const skew=1+min(1.42,hypot(v.x,v.z)*exp(-drag*t)*1.65/speed)
  pool.emit(kinds.spatter,px,h+.014,pz,dx,atan2(v.z,v.x),dz,lifetime+r()*3,radius,stain,skew,0,.73+.4*r(),t+delay)
}

export function createBloodSpray(pool,land){
  const r=rng(733372),axis=new T.Vector3(),side=axis.clone(),up=axis.clone(),v=axis.clone()
  function spray(hit,damage){
    if(!pool||hit.distance>150)return
    const {object:a,normal:n,weapon}=hit
    const x=hit.x??a.x,y=hit.y??a.y+1.3,z=hit.z??a.z
    const near=land.decks?.near?.(x,z)
    const pellet=weapon==='shotgun',blade=weapon==='knife'
    const strength=blade?.64:pellet?.68:clamp(.74+damage*.005,.78,1.34)
    const count=pellet?12:blade?20:Math.round(34*strength)
    // A narrow cloud follows the bullet. The nearer, heavier drops
    // fan back from the skin and separate into a few coherent streams.
    for(let pass=0;pass<2;pass++){
      const forward=pass===1
      if(forward&&(blade||hit.collision))break
      axis.copy(n).normalize()
      if(forward){
        if(hit.direction)axis.copy(hit.direction).normalize()
        else axis.negate()
      }else if(hit.direction)axis.addScaledVector(hit.direction,-.72).normalize()
      if(!axis.lengthSq())axis.set(0,0,1)
      side.set(axis.z,0,-axis.x)
      if(side.lengthSq()<.001)side.set(1,0,0)
      side.normalize();up.crossVectors(axis,side)
      const ox=x+axis.x*.024,oy=y+axis.y*.024,oz=z+axis.z*.024
      const speed=strength*(forward?1.46:1)
      const fan=r()*6.283
      const jets=forward?2:3
      for(let i=0;i<(pellet?2:5);i++){
        const angle=fan+(i%jets)*2.44
        const out=i?(.92+r()*2.91)*speed:0
        v.copy(axis).multiplyScalar((.75+r()*2.1)*speed)
          .addScaledVector(side,cos(angle)*out).addScaledVector(up,sin(angle)*out)
        pool.emit(kinds.mist,ox,oy,oz,v.x,v.y+.28,v.z,.126+.134*r(),(.09+.151*r())*strength,fine,6.7,2.3,.56+.44*r())
      }
      const total=forward?Math.ceil(count*.56):count
      for(let i=0;i<total;i++){
        const drip=i%6===0
        const along=(drip?.18+r():1.34+r()*4.24)*speed
        const angle=fan+(i%jets)*2.44+(r()-.5)*(i%4===0?4:.48)
        const out=(drip?.36*r():.58+r()*3.71)*strength
        v.copy(axis).multiplyScalar(along).addScaledVector(side,cos(angle)*out).addScaledVector(up,sin(angle)*out)
        v.y+=drip?-.43:.31*strength
        const size=(.0045+.016*r()**2+(drip?.005:0))*sqrt(strength)
        bead(pool,land,a.y,ox,oy,oz,v,1.04+.031/size,size,r()*.016,r,near)
      }
    }
  }
  // Short secondary drips detach from the moving wound, without another
  // gun hit or a new cloud. Missed frames do not queue up a burst.
  const point=new T.Vector3()
  spray.drip=a=>{
    if(!pool||!a.wounds||!a.joints||!a.visible)return
    const bone=a.joints[a.bleedBone]
    if(!bone)return
    point.fromArray(a.wounds).applyMatrix4(bone).applyMatrix4(a.world)
    const {x,y,z}=point
    if(y<a.y+.1)return
    const near=land.decks?.near?.(x,z)
    for(let i=0;i<3;i++){
      v.set((r()-.5)*.66,-.32-r()*.62,(r()-.5)*.66)
      bead(pool,land,a.y,x,y,z,v,2.7,.008+.012*r(),i*.021,r,near)
    }
  }
  // Mark the path of wounded game with small, longer-lived drops.
  spray.trail=(a,x,y,z)=>{
    if(!pool)return
    const near=land.decks?.near?.(x,z)
    for(let i=0;i<3;i++){
      v.set((r()-.5)*.38,-.5-r()*.62,(r()-.5)*.38)
      bead(pool,land,a.y,x,y,z,v,2.7,.011+.009*r(),i*.034,r,near,26)
    }
  }
  spray.cut=(a,x,y,z)=>{
    if(!pool)return
    const near=land.decks?.near?.(x,z)
    for(let i=0;i<6;i++){
      v.set((r()-.5)*1.58,r()*.39-.14,(r()-.5)*1.58)
      bead(pool,land,a.y,x,y,z,v,2.3,.006+.011*r(),i*.012,r,near)
    }
  }
  return spray
}
