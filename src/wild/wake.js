import {waveHeight} from './waves.js'
import {splash} from './particles.js'

const {sin,cos,min,max,hypot,random,floor}=Math

// Turns movement and impacts into ripples, froth and spray. The ripple field
// does the rest: rings spread, cross each other and leave through the edges.
export function createWake(land,terrain,particles){
  const disturb=terrain.splash
  let bank=0,side=1,drip=0
  const depthAt=(x,z)=>-land.height(x,z)
  const level=(x,z,t)=>waveHeight(x,z,t,max(0,depthAt(x,z)))
  function burst(x,z,t,power,vx=0,vz=0){
    if(depthAt(x,z)<.015)return
    splash(particles,x,level(x,z,t),z,power,vx,vz)
  }
  function update(s,dt,camera){
    const t=s.time,rain=s.weather?.rain??0
    if(s.phase==='ground'&&!s.vehicle&&s.waterDepth>.04&&s.y-1.9<level(s.x,s.z,t)){
      const speed=hypot(s.vx,s.vz),fx=-sin(s.yaw),fz=-cos(s.yaw)
      bank+=dt*30
      if(bank>=1){
        bank=min(bank-1,1)
        if(s.swimBlend>.15){
          // The chest pushes a bow wave. Froth trails it at a sprint.
          const go=min(1,speed/3.2),lead=.16+.22*go
          disturb(s.x+s.vx*.05+fx*lead,s.z+s.vz*.05+fz*lead,.44,(.004+.013*go),.012+.05*s.swimSprint*go)
          disturb(s.x-fx*.34,s.z-fz*.34,.4,-(.005+.014*go),.01+.085*s.swimSprint*go)
        }else if(speed>.25){
          side=sin(s.bob)>0?1:-1
          const wide=.15*side,push=min(1,speed/5),deep=min(1,s.waterDepth/.7)
          const x=s.x+cos(s.yaw)*wide,z=s.z-sin(s.yaw)*wide
          disturb(x+s.vx*.07,z+s.vz*.07,.15+.13*deep,.012+.032*push,.05+.22*push)
          disturb(x-s.vx*.05,z-s.vz*.05,.17+.13*deep,-.011-.026*push,.03+.12*push)
        }
      }
    }else bank=0
    // Actual drops, thinned to what the eye can follow around the viewer.
    if(rain>.02&&camera.position.y<9){
      drip=min(8,drip+dt*rain*330)
      for(;drip>=1;drip--){
        const a=random()*6.283,r=9.4*random()**.6,x=camera.position.x+cos(a)*r,z=camera.position.z+sin(a)*r
        if(depthAt(x,z)>.02)disturb(x,z,.13,-.009-.012*random())
      }
    }
  }
  function event(name,s,hit){
    if(name==='waterEntry'){
      const speed=hit?.speed??3,power=min(1,.12+speed*.095)
      disturb(s.x,s.z,.5+.3*power,-.05-.2*power,.5+.5*power)
      disturb(s.x-sin(s.yaw)*.4,s.z-cos(s.yaw)*.4,.3,.04+.08*power,.4)
      burst(s.x-sin(s.yaw)*.55,s.z-cos(s.yaw)*.55,s.time,power,s.vx*.3,s.vz*.3)
      if(hit?.plunge)burst(s.x-sin(s.yaw)*.9,s.z-cos(s.yaw)*.9,s.time,power*.7)
    }else if(name==='swimEntry'||name==='swimPull'){
      const pull=name==='swimPull',force=hit?.intensity??.5,ahead=pull?.34:.74
      const sy=sin(s.yaw),cy=cos(s.yaw),single=hit?.side
      for(let fi=0;fi<(single?1:2);fi++){
        const flank=single||(fi?-1:1)
        const wide=(pull?.46:.27)*flank
        const x=s.x-sy*ahead+cy*wide,z=s.z-cy*ahead-sy*wide
        disturb(x,z,pull?.3:.18,(pull?-.024:-.032)*(.5+force),(pull?.1:.17)*force+.32*(hit?.sprint??0)*force)
        if(!pull&&(hit?.sprint??0)>.4)burst(x,z,s.time,.1+.12*force,s.vx*.5,s.vz*.5)
      }
    }else if(name==='swimTread'){
      const flank=(hit?.side??1)*.42
      disturb(s.x-sin(s.yaw)*.42+cos(s.yaw)*flank,s.z-cos(s.yaw)*.42-sin(s.yaw)*flank,.26,-.016,.03)
    }else if(name==='step'&&s.waterDepth>.02&&!s.swimming){
      side=-side
      const x=s.x+cos(s.yaw)*.15*side+s.vx*.09,z=s.z-sin(s.yaw)*.15*side+s.vz*.09,push=min(1,hypot(s.vx,s.vz)/6.5)
      disturb(x,z,.2,-.03-.05*push,.25+.4*push)
      burst(x,z,s.time,.06+.27*push*min(1,.35+s.waterDepth*2.4),s.vx*.45,s.vz*.45)
    }else if(name==='zombieStep'&&hit&&depthAt(hit.x,hit.z)>.03){
      const push=min(1,(hit.amount??1)/3)
      disturb(hit.x,hit.z,.24,-.05-.04*push,.5)
      if(hypot(hit.x-s.x,hit.z-s.z)<26)burst(hit.x,hit.z,s.time,.1+.18*push)
    }else if((name==='shot'||name==='pellet')&&hit?.surface==='water'&&hit.distance<110){
      const small=name==='pellet'?.55:1
      disturb(hit.x,hit.z,.2,-.12*small,.75)
      // A round throws a thin column, much taller than it is wide.
      const y=level(hit.x,hit.z,s.time)
      splash(particles,hit.x,y,hit.z,.34*small)
      splash(particles,hit.x,y+.12,hit.z,.62*small)
    }
  }
  return {update,event,level,reset(){bank=drip=0;terrain.resetWater?.()}}
}
