import {clamp,boundary,smooth,highways,trailDistance,urbanDistance,cabinGap} from './land.js'
import {floorAt,deckTop} from './footing.js'
import {snowCover} from './winter.js'

const {abs,atan,cos,sin,tan,exp,hypot,max,min,sign,sqrt}=Math
const TICK=1/240
const E6=exp(-6*TICK),E7=exp(-7*TICK),E16=exp(-16*TICK),E11=exp(-11*TICK),E12=exp(-12*TICK),E015=exp(-.015*TICK)
const axle=1.08,track=.71,tire=.356
// Footprint relative to the axle midpoint, including the rear spare.
const width=.88,length=1.91,offset=.093,maxSteer=.54
const gears=[0,21.2,12.3,7.82,5.79]
// Litres in a full tank. `fuel` is always a share of this.
export const tankSize={jeep:45,wagon:55,pickup:75}
// Turning the starter takes this much out of the battery. Below `flat` it
// cannot even hold the fuel pump open.
const starter=.035,flat=.02,wrecked=.1,limping=.35
const approach=(value,target,step)=>value+clamp(target-value,-step,step)
const damp=(x,target,rate,dt)=>target+(x-target)*exp(-rate*dt)
const dampT=(x,target,rate,dt,e)=>target+(x-target)*(dt===TICK?e:exp(-rate*dt))

export class Jeep{
  constructor(land,space,x,z,yaw=0){
    Object.assign(this,{land,space,x,z,yaw,speed:0,distance:0,steer:0,wheelTurn:0,
      odometer:0,coolant:46,rpm:800,gear:1,throttle:0,brake:0,shift:0,reverseWait:0,
      yawRate:0,heave:0,pitchRate:0,rollRate:0,impact:0,
      // A car on its own runs forever. The survival fleet turns on
      // `consumeFuel`, and only then do these three ever change.
      consumeFuel:false,fuel:1,fuelCap:tankSize.jeep,battery:1,health:1,
      running:false,lights:false,crankFail:0,horn:0,dented:0,tow:0})
    this.suspension=[0,0,0,0]
    this.heights=[0,0,0,0]
    this.sampleRoad()
    this.y=this.floor
    this.pitch=this.grade
    this.roll=this.bank
    this.setWheels()
    this.snapPrev()
  }

  snapPrev(){
    this.prevX=this.x;this.prevY=this.y;this.prevZ=this.z
    this.prevYaw=this.yaw;this.prevPitch=this.pitch;this.prevRoll=this.roll
  }

  sampleRoad(){
    const {x,z,yaw,land,heights:h}=this,c=cos(yaw),s=sin(yaw)
    const from=this.y??land.height(x,z)
    for(let i=0;i<4;i++){
      const u=i%2?track:-track,v=i<2?-axle:axle
      const px=x+c*u+s*v,pz=z-s*u+c*v
      h[i]=floorAt(land,px,pz,from,.45)
    }
    this._sx=x;this._sz=z;this._syaw=yaw
    this.floor=(h[0]+h[1]+h[2]+h[3])*.25
    this.grade=atan((h[0]+h[1]-h[2]-h[3])/(4*axle))
    this.bank=atan((h[1]+h[3]-h[0]-h[2])*cos(this.grade)/(4*track))
  }

  setWheels(){
    const pitch=axle*tan(this.pitch),roll=track*tan(this.roll)/cos(this.pitch)
    for(let i=0;i<4;i++){
      const base=this.y+(i<2?pitch:-pitch)+(i%2?roll:-roll)
      this.suspension[i]=clamp(this.heights[i]-base,-.16,.16)
    }
  }

  // ---- Fuel, battery and wear ----
  // What is stopping the engine, or an empty string.
  get fault(){
    return !this.consumeFuel?'':this.fuel<=0?'fuel':this.health<=wrecked?'engine':
      this.battery<=(this.running?flat:flat+starter)?'battery':''
  }
  start(){
    if(!this.consumeFuel||this.running)return true
    if(this.crankFail>0)return false
    if(!this.fault){this.battery-=starter;this.running=true;return true}
    this.crankFail=1.4
    this.battery=max(0,this.battery-.003)
    this.emit?.('engineCrankFail',this)
    return false
  }
  // Returns true while there is an engine to answer the pedal. The brakes and
  // the steering work without one.
  engine(dt,keys){
    const pedal=keys.has('KeyW')!==keys.has('KeyS')&&!keys.has('Space')
    if(this.running&&this.fault){this.running=false;this.emit?.('stall',this)}
    // Coasting to a stop is not another attempt to start it.
    if(!this.running&&pedal&&abs(this.speed)<.5)this.start()
    if(this.running){
      // About twenty-five minutes of ordinary driving from a full tank.
      const load=this.throttle*(this.rpm/3200)*(1+2.2*max(0,sin(this.grade)*sign(this.gear)))*(1+.3*this.tow)
      this.fuel=max(0,this.fuel-dt*(.00012+.00078*load))
    }
    // An idling alternator cannot quite carry the headlights.
    this.battery=clamp(this.battery+dt*((this.running?this.rpm/2.1e6:0)-(this.lights?1/1400:0)))
    return this.running
  }
  // A scrape along a wall is one accident, not one for every tick of it.
  crash(v){
    if(!this.consumeFuel||v<=7||this.dented>0)return
    this.dented=.6
    this.health=max(0,this.health-.02-.024*(v-7))
  }
  // All three return what was really taken up.
  refuel(litres){
    const n=max(0,min(litres,(1-this.fuel)*this.fuelCap))
    this.fuel=min(1,this.fuel+n/this.fuelCap)
    return n
  }
  charge(amount){
    const n=max(0,min(amount,1-this.battery))
    this.battery+=n
    return n
  }
  repair(amount){
    const n=max(0,min(amount,1-this.health))
    this.health+=n
    return n
  }
  honk(){
    if(this.battery<=flat)return false
    if(this.consumeFuel)this.battery=max(0,this.battery-.002)
    this.horn=1
    this.emit?.('carHorn',this)
    return true
  }

  powertrain(dt,keys,rough,cold=0,alive=true){
    const w=keys.has('KeyW'),s=keys.has('KeyS'),park=keys.has('Space')
    const input=Number(w)-Number(s),v=abs(this.speed)
    this.shift=max(0,this.shift-dt)
    // Changing direction applies the service brakes first. Holding the
    // opposite pedal at rest then engages the other drive range.
    if(input&&input!==sign(this.gear)&&!park&&v<.08){
      this.reverseWait+=dt
      if(this.reverseWait>.18){
        this.gear=input;this.speed=0;this.reverseWait=0;this.shift=.11
      }
    }else this.reverseWait=0
    const braking=park||w&&s||input&&input!==sign(this.gear)
    this.brake=braking?1:0
    const gas=input!==0&&!braking&&alive
    this.throttle=dampT(this.throttle,+gas,gas?7:16,dt,gas?E7:E16)

    // Effective ratios include the transfer case and final drive. Different
    // upshift/downshift points prevent hunting when climbing a grade.
    const wheelRPM=v*60/(2*Math.PI*tire)
    if(this.gear>0&&!this.shift){
      const revs=wheelRPM*gears[this.gear]
      if(this.gear<4&&revs>2920+620*this.throttle){
        this.gear++;this.shift=.22
      }else if(this.gear>1&&revs<1280+550*this.throttle){
        this.gear--;this.shift=.17
      }
    }
    const ratio=this.gear<0?23.4:gears[this.gear]
    const target=alive?max(800+this.throttle*690,wheelRPM*ratio):0
    this.rpm=dampT(this.rpm,min(4190,target),11,dt,E11)
    const torque=1-.24*((this.rpm-2220)/2100)**2
    // A lighter estate is quicker on pavement. The pickup trades that
    // sprint for a steadier pull across uneven grades.
    const wagon=this.kind==='wagon',pickup=this.kind==='pickup'
    const drive=wagon?1.14-.33*rough:pickup?.96+.075*rough:1
    const power=gas?this.throttle*torque*ratio*.236*drive*(this.shift?.21:1)/(1+.35*this.tow):0
    const resistance=.22+rough*((wagon?.59:pickup?.23:.27)+cold*.58)+.00092*v*v+(gas?0:.22+.022*ratio)
    const grade=-9.81*sin(this.grade)
    if(braking){
      const decel=max(2.25,((park?9.7:wagon?9.31:pickup?7.97:8.5)*(1-.26*cold)-rough*(wagon?2.25:1.1))/(1+.2*this.tow)-sign(this.speed)*grade)
      this.speed=approach(this.speed,0,dt*decel)
    }else if(gas||v>.08){
      this.speed+=dt*(sign(this.gear)*power+grade)
      this.speed=approach(this.speed,0,dt*resistance)
      // Hill hold keeps a vehicle from rolling back through a range change.
      // A holed radiator only lets it limp.
      let top=wagon?29:pickup?24:25
      if(this.health<limping)top=max(top*(.36+.5*this.health),v-4*dt)
      this.speed=this.gear<0?clamp(this.speed,-6.2,0):clamp(this.speed,0,top)
    }else this.speed=0
  }

  // Test an oriented hull against circles or axis-aligned building walls.
  // All four separating axes matter at the corner of a diagonal turn.
  contact(x,z,c,s){
    const cx=x+s*offset,cz=z+c*offset
    const ac=abs(c),as=abs(s)
    const dx=ac*width+as*length,dz=as*width+ac*length
    let depth=0,nx=0,nz=0
    const space=this.space,yMin=this.y+.1,yMax=this.y+1.91
    const l0=space.near(cx-dx,cz-dz)
    const l1=space.near(cx+dx,cz-dz)
    const l2=space.near(cx-dx,cz+dz)
    const l3=space.near(cx+dx,cz+dz)
    for(let i=0;i<4;i++){
      const list=i===0?l0:i===1?(l1!==l0?l1:null):i===2?(l2!==l0&&l2!==l1?l2:null):(l3!==l0&&l3!==l1&&l3!==l2?l3:null)
      if(!list)continue
      for(let k=0;k<list.length;k++){
        const o=list[k]
        if(o.deck){
          // Drive over a deck or well below it, never up through it.
          const top=deckTop(o,cx,cz)
          if(top<yMin+.5||top-.16>yMax)continue
        }else if(o.roofOnly||o.vehicle===this||o.y+o.h<yMin||o.y>yMax)continue
        const a=cx-o.x,b=cz-o.z
        const u=c*a-s*b,v=s*a+c*b
        if(o.halfX!==undefined){
          const ax=dx+o.halfX-abs(a),az=dz+o.halfZ-abs(b)
          const au=width+ac*o.halfX+as*o.halfZ-abs(u)
          const av=length+as*o.halfX+ac*o.halfZ-abs(v)
          const d=min(ax,az,au,av)
          if(d<=depth)continue
          depth=d
          if(d===ax){nx=sign(a)||1;nz=0}
          else if(d===az){nx=0;nz=sign(b)||1}
          else if(d===au){nx=c*(sign(u)||1);nz=-s*(sign(u)||1)}
          else {nx=s*(sign(v)||1);nz=c*(sign(v)||1)}
        }else{
          const du=u-clamp(u,-width,width),dv=v-clamp(v,-length,length)
          const d2=du*du+dv*dv
          if(d2>=o.r*o.r)continue
          if(d2>0){
            const r=sqrt(d2)
            if(o.r-r<=depth)continue
            depth=o.r-r;nx=(c*du+s*dv)/r;nz=(c*dv-s*du)/r
          }else{
            const lateral=width-abs(u)<length-abs(v)
            const d=o.r+min(width-abs(u),length-abs(v))
            if(d<=depth)continue
            depth=d
            nx=lateral?c*(sign(u)||1):s*(sign(v)||1)
            nz=lateral?-s*(sign(u)||1):c*(sign(v)||1)
          }
        }
      }
    }
    this.nx=nx;this.nz=nz
    return depth
  }

  move(dt,park,rough,cold=0){
    const speed=this.speed,v=abs(speed)
    const grip=((park?4.3:8.5)-rough*1.6)*(1-.23*cold)
    const curvature=tan(this.steer)/(2*axle)
    const turn=speed*curvature
    const limit=grip/max(v,1)
    this.yawRate=dampT(this.yawRate,clamp(turn,-limit,limit),park?6:12,dt,park?E6:E12)
    const yaw=this.yaw+dt*this.yawRate,c=cos(yaw),s=sin(yaw)
    // The axle midpoint travels between the headings of front and rear
    // tyres. Reduce the front wheels' authority on loose ground at speed.
    const heading=yaw+atan(axle*curvature)/(1+v*v*(park?.04:.005))
    const dx=-sin(heading)*sign(speed),dz=-cos(heading)*sign(speed)
    const step=v*dt*cos(this.grade)
    let x=this.x+dx*step,z=this.z+dz*step,loss=0
    for(let pass=0;pass<4;pass++){
      const d=this.contact(x,z,c,s)
      if(!d)break
      if(pass===3||d>.35)return this.stop()
      loss=max(loss,-dx*this.nx-dz*this.nz)
      if(loss>.78)return this.stop()
      x+=(d+.0001)*this.nx;z+=(d+.0001)*this.nz
    }
    // Check both bumpers including their outer corners. A failed trial
    // step leaves a clear way to back away from the edge or shoreline.
    for(let i=0;i<6;i++){
      const u=(i%3-1)*width,v=(i<3?-length:length)+offset
      const px=x+u*c+v*s,pz=z-u*s+v*c
      if((px<=-389.8||pz<=-389.8||px>=358.8||pz>=355.8)&&boundary(px,pz)<.2)return this.stop()
      if(floorAt(this.land,px,pz,this.y,.45)<-.17)return this.stop()
    }
    const mx=x-this.x,mz=z-this.z
    const travelled=sqrt(mx*mx+mz*mz)/cos(this.grade)
    this.odometer+=travelled
    this.distance+=sign(speed)*travelled
    this.impact=max(this.impact,loss*v)
    this.crash(loss*v)
    this.speed*=1-.46*loss*loss
    this.x=x;this.z=z;this.yaw=yaw
  }

  stop(){
    this.impact=max(this.impact,abs(this.speed))
    this.crash(abs(this.speed))
    this.speed=this.yawRate=0
  }

  step(dt,keys){
    this.prevX=this.x;this.prevY=this.y;this.prevZ=this.z
    this.prevYaw=this.yaw;this.prevPitch=this.pitch;this.prevRoll=this.roll
    const oldSpeed=this.speed,oldFloor=this.floor
    const hw=highways(this.x,this.z)
    const paved=1-smooth(3.29,3.83,hw)
    const rough=paved>=1?.12:.12+(1-paved)*(.47+.41*smooth(2.5,5.5,min(trailDistance(this.x,this.z),hw*.73,urbanDistance(this.x,this.z),cabinGap(this.x,this.z)-4.7)))
    this.impact*=dt===TICK?E6:exp(-6*dt)
    const cold=snowCover(this.x,this.z)
    this.crankFail=max(0,this.crankFail-dt)
    this.horn=max(0,this.horn-dt/.8)
    this.dented=max(0,this.dented-dt)
    const alive=!this.consumeFuel||this.engine(dt,keys)
    this.powertrain(dt,keys,rough,cold,alive)
    const heat=!alive?this.coolant>46?46:this.coolant:this.health<limping?112:84+this.throttle*6+this.rpm*.0009
    this.coolant=dampT(this.coolant,heat,.015,dt,E015)
    const input=Number(keys.has('KeyA'))-Number(keys.has('KeyD'))
    const limit=this.kind==='pickup'?.89:this.kind==='wagon'?.954:1
    const target=input*maxSteer*limit/(1+.017*this.speed*this.speed)
    this.steer=approach(this.steer,target,(input?1.55:2.12)*dt)
    this.wheelTurn=1.25*this.steer/maxSteer
    if(this.speed)this.move(dt,keys.has('Space'),rough,cold)
    else this.yawRate=0
    const moved=this.x!==this._sx||this.z!==this._sz||this.yaw!==this._syaw
    if(moved)this.sampleRoad()
    else if(this.speed===0&&oldSpeed===0&&abs(this.heave)<1e-4&&abs(this.pitchRate)<1e-4&&abs(this.rollRate)<1e-4&&abs(this.y-this.floor)<1e-4&&abs(this.pitch-this.grade)<1e-4&&abs(this.roll-this.bank)<1e-4){
      return
    }
    // Independent damped springs for bounce, pitch under braking and roll
    // under lateral load. Track the ground's velocity on long inclines.
    const rise=clamp((this.floor-oldFloor)/dt,-8,8)
    const bump=rough*min(1,abs(this.speed)*.13)*(.012*sin(3.17*this.distance)+.008*sin(4.38*this.distance))
    this.heave+=dt*(208*(this.floor+bump-this.y)+20*(rise-this.heave))
    this.y=clamp(this.y+this.heave*dt,this.floor-.11,this.floor+.19)
    const delta=this.speed-oldSpeed
    if(abs(delta)>1)this.pitchRate+=clamp(.076*delta,-1.3,1.3)
    const pitch=this.grade+clamp(delta/dt,-11,7)*.0047
    const roll=this.bank-clamp(this.yawRate*this.speed,-9,9)*(this.kind==='pickup'?.0092:this.kind==='wagon'?.0058:.0074)
    this.pitchRate+=dt*(155*(pitch-this.pitch)-18*this.pitchRate)
    this.rollRate+=dt*(134*(roll-this.roll)-16*this.rollRate)
    const nextPitch=clamp(this.pitch+this.pitchRate*dt,this.grade-.085,this.grade+.085)
    const nextRoll=clamp(this.roll+this.rollRate*dt,this.bank-.103,this.bank+.103)
    this.pitch=approach(this.pitch,nextPitch,1.85*dt)
    this.roll=approach(this.roll,nextRoll,1.68*dt)
    this.setWheels()
  }
}
