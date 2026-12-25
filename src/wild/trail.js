import * as T from 'three'
import {kinds} from './particles.js'
import {asphalt} from './road-network.js'
import {floorAt,onDeck} from './footing.js'
import {snowCover} from './winter.js'

const {sin,cos,min,max,abs,random,floor,PI}=Math
const dry=new T.Color(0xa58e6b),sand=new T.Color(0xcbb68c),wet=new T.Color(0xc4d0d4),mudClod=new T.Color(0x54412c),powder=new T.Color(0xc9c6bf),leaves=[0x8b9140,0xb08a3c,0x6f7d3a].map(c=>new T.Color(c))

// Dust and spray thrown by tires and running boots. Rain lays the dust and
// turns it into spray, using the same wetness as the road surface.
const snow=new T.Color(0xe0edfc)
const _ground={h:0,paved:false,beach:false,cold:false}
const _muzzle={x:0,y:0,z:0,dx:0,dy:0,dz:0}
export function createTrail(land,particles,tracks){
  let bank=0,heat=0,wisp=0,shotAt=-9,leaf=2
  function ground(x,z,from){
    const h=floorAt(land,x,z,from)
    const deck=onDeck(land,x,z,h)
    _ground.h=h
    _ground.paved=asphalt(x,z)>.5||(land.roadOffset?.(x,z)??0)>0||deck
    _ground.beach=h<3
    _ground.cold=!deck&&snowCover(x,z)>.36
    return _ground
  }
  function wheel(car,dx,damp,slip){
    const c=cos(car.yaw),s=sin(car.yaw),dz=1.42*(car.speed<0?-1:1)
    const x=car.x+c*dx+s*dz,z=car.z-s*dx+c*dz,g=ground(x,z,car.y),pace=min(1,abs(car.speed)/18)
    if(g.h<.02)return
    const back=car.speed*.16,vx=s*back+(random()-.5)*.9,vz=c*back+(random()-.5)*.9
    if(g.cold){
      const throwUp=pace*(g.paved?.44:1)+slip*.44
      particles.emit(kinds.dust,x,g.h+.11,z,vx,.42+.87*throwUp,vz,.48+.62*random(),.23+1.22*throwUp,snow,1.61,.53,.85)
      if(random()<throwUp)particles.emit(kinds.chip,x,g.h+.08,z,vx*2,1.24+1.59*random(),vz*2,.49,.02+.026*random(),snow,.45,7.1)
    }else if(damp>.35){
      if(g.paved||pace>.3)for(let i=0;i<2;i++)
        particles.emit(kinds.spray,x,g.h+.12,z,vx*1.6,.7+1.5*pace*random(),vz*1.6,.34+.4*random(),.2+.42*pace,wet,1.9,5.4,.62)
      if(!g.paved&&random()<.4)particles.emit(kinds.chip,x,g.h+.1,z,vx*2,1.4+2*random(),vz*2,.5,.03+.03*random(),mudClod,.3)
    }else if(!g.paved||slip>.35){
      const tone=g.beach?sand:g.paved?wet:dry
      particles.emit(kinds.dust,x,g.h+.14,z,vx,.35+.7*pace,vz,1+1.25*random(),.42+1.1*pace*(.5+random()),tone,1.5,-.1,g.paved?.7:.86)
      if(!g.paved&&random()<.3)particles.emit(kinds.chip,x,g.h+.08,z,vx*2.4,1.1+2.1*random(),vz*2.4,.45,.018+.02*random(),mudClod,.3)
    }
  }
  // Where the barrel ends, seen from the eye.
  function muzzle(s,ahead){
    const p=s.pitch+s.recoil,c=cos(p),hip=1-s.aim,dx=-sin(s.yaw)*c,dy=sin(p),dz=-cos(s.yaw)*c
    _muzzle.x=s.x+dx*ahead+cos(s.yaw)*.15*hip
    _muzzle.y=s.y+dy*ahead-.055-.075*hip
    _muzzle.z=s.z+dz*ahead-sin(s.yaw)*.15*hip
    _muzzle.dx=dx;_muzzle.dy=dy;_muzzle.dz=dz
    return _muzzle
  }
  // Powder gas leaves with the shot. A hot barrel keeps smoking afterwards.
  function gas(s){
    const big=s.weapon==='shotgun'||s.weapon==='scout'?1.5:s.weapon==='usp'?.7:1,m=muzzle(s,.98),n=s.aim>.5?1:2
    heat=min(1,heat+.075*big);shotAt=s.time;wisp=.24
    for(let i=0;i<n;i++){
      const v=(3.4+3.2*random())*big,drift=(random()-.5)*.8
      particles.emit(kinds.smoke,m.x,m.y,m.z,m.dx*v+cos(s.yaw)*drift+s.vx*.6,m.dy*v+.15+.35*random(),m.dz*v-sin(s.yaw)*drift+s.vz*.6,.42+.5*random(),(.16+.16*random())*big*(s.aim>.5?.6:1),powder,5.2,-.35,.8)
    }
  }
  // Needles and leaves shaken loose, more of them as the wind picks up.
  function litter(s,dt){
    if(s.phase!=='ground'||(leaf-=dt)>0)return
    leaf=.5+1.6*random()/(.3+(s.weather?.wind??.3))
    const a=random()*2*PI,d=3+9*random(),x=s.x+cos(a)*d,z=s.z+sin(a)*d,h=land.height(x,z)
    if(h<4||asphalt(x,z)>.2||s.home?.()||snowCover(x,z)>.3)return
    const w=.5+1.9*(s.weather?.wind??.3)
    particles.emit(kinds.chip,x,h+2.6+2.4*random(),z,w*(.7+.5*random()),-.35,w*(random()-.3)*.6,5.5,.03+.028*random(),leaves[floor(random()*3)],.12,.16,1)
  }
  function update(s,dt){
    tracks.update(s)
    litter(s,dt)
    heat=max(0,heat-dt*.13)
    if(heat>.3&&s.phase==='ground'&&!s.vehicle&&!s.swimming&&s.weapon!=='knife'&&s.reload<0&&s.time-shotAt>.2&&s.time-shotAt<3.2&&(wisp-=dt)<0){
      wisp=.075+.05*random()
      const m=muzzle(s,.86)
      particles.emit(kinds.smoke,m.x,m.y,m.z,(random()-.5)*.09+s.vx*.9,.24+.14*random(),(random()-.5)*.09+s.vz*.9,.7+.5*random(),.045+.05*heat,powder,1.2,-.16,.55+.4*heat)
    }
    const car=s.vehicle
    if(!car||abs(car.speed)<2.6){bank=0;return}
    bank=min(3,bank+dt*(9+abs(car.speed)*1.35))
    const damp=s.weather?.wet??0,slip=car.brake&&abs(car.speed)>4?.75:min(.8,max(0,abs((car.yawRate??0)*car.speed)-7)*.12)
    for(;bank>=1;bank--)wheel(car,random()<.5?-.74:.74,damp,slip)
  }
  function event(name,s,hit){
    if(name==='zombieStep')tracks.step(s,false,hit.actor)
    else if(name==='shot')gas(s)
    else if(name==='equip'&&!(s.reload>=0))heat=0
    else if(name==='step'&&!s.vehicle&&!(s.waterDepth>.02)&&!s.home?.()){
      tracks.step(s,hit?.landing)
      const g=ground(s.x,s.z,s.y-1.68+.53*s.crouch)
      if(g.cold&&s.y-g.h<2){
        const force=hit?.landing?1.6:.41+.6*s.sprint
        particles.emit(kinds.dust,s.x,g.h+.06,s.z,-s.vx*.11,.31*force,-s.vz*.11,.45,.32*force,snow,2.1,.42,.77)
        return
      }
      if(s.sprint<=.5||(s.weather?.wet??0)>=.3)return
      if(g.paved||s.y-g.h>2)return
      for(let i=0;i<2;i++)particles.emit(kinds.dust,s.x+s.vx*.03,g.h+.04,s.z+s.vz*.03,-s.vx*.1+(random()-.5)*.4,.28+.2*random(),-s.vz*.1+(random()-.5)*.4,.5+.4*random(),.13+.15*random(),g.beach?sand:dry,2.6,-.05,.8)
    }else if(name==='ground'&&!s.swimming&&!(s.waterDepth>.02)){
      tracks.step(s,true)
      const g=ground(s.x,s.z)
      for(let i=0;i<14;i++){
        const a=i/14*2*PI,v=1.2+random()*1.1
        particles.emit(kinds.dust,s.x+cos(a)*.25,g.h+.05,s.z+sin(a)*.25,cos(a)*v,.35+.3*random(),sin(a)*v,.7+.7*random(),.3+.3*random(),g.cold?snow:g.beach?sand:dry,2.8,-.08,.8)
      }
    }
  }
  return {update,event}
}
