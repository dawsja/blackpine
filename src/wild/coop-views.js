import {readPlayer} from './coop-wire.js'

// A teammate as seen from this computer. Reports arrive unevenly, so the
// figure is drawn a tenth of a second in the past, always between two of
// them. The same object serves as target, listener and camera subject.
const {min,max,floor,abs,exp,hypot,sin,cos,atan2,PI}=Math
const tau=2*PI,keep=24,ahead=.16
const wrap=a=>atan2(sin(a),cos(a))
const mix=(a,b,t)=>a+(b-a)*t
const around=(a,b,t)=>a+wrap(b-a)*t
// Monotone-guarded cubic Hermite along one axis: C1 smooth on turns and
// acceleration, falls back to linear if velocity disagrees with displacement.
function hermiteAxis(p0,p1,v0,v1,span,u,h00,h10,h01,h11){
  const dx=p1-p0,m0=v0*span,m1=v1*span,lim=max(.25,abs(dx)*.65)
  if(abs(m0-dx)>lim||abs(m1-dx)>lim)return p0+dx*u
  return h00*p0+h10*m0+h01*p1+h11*m1
}

export function createView(player,{delay=.1}={}){
  const list=[],pool=[]
  const driveBuf={x:0,y:0,z:0,distance:0,odometer:0,yaw:0,speed:0,rpm:0,
    steer:0,wheelTurn:0,throttle:0,brake:0,pitch:0,roll:0,suspension:[0,0,0,0],gear:1,impact:0}
  let offset=null,used=0,last=null,lastBob=0
  // Smooth correction offsets dissolved exponentially after exiting extrapolation.
  let wasLead=false,ex=0,ey=0,ez=0,prevX=0,prevY=400,prevZ=174,prevVx=0,prevVy=0,prevVz=0,prevT=null,hasPose=false
  let carWasLead=false,cex=0,cey=0,cez=0,prevCarX=0,prevCarY=0,prevCarZ=0,prevCarVx=0,prevCarVz=0,hasCarPose=false
  const view={id:player.id,name:player.name,look:player.look,ready:false,away:false,
    x:0,y:400,z:174,yaw:0,pitch:0,vx:0,vy:0,vz:0,phase:'cabin',phaseTime:0,time:0,down:false,reviving:false,grounded:false,
    crouch:0,sprint:0,aim:0,move:0,inspect:0,draw:1,mapProgress:0,packProgress:0,lean:0,swimming:false,swimBlend:0,swimPhase:0,
    swimSpeed:0,swimSprint:0,waterDepth:0,open:0,brakeL:0,brakeR:0,roll:0,dive:0,weapon:'knife',slots:[null,null,null,'knife'],
    worn:null,reload:-1,fireAge:9,landAge:9,secondary:false,lit:false,torchLit:false,mapOpen:false,packOpen:false,storing:false,
    bob:0,lastStep:0,stepped:false,health:100,lamp:false,vehicle:null,car:-1,seat:0,logs:0,climbing:false,steelRail:false,ladderYaw:0,ladderBase:0,
    survived:0,kills:0,tending:null,bleed:0,tend:0,room:-1,drive:null,latest:null}
  function recycle(p){
    if(p&&p!==view.latest&&pool.length<keep+4)pool.push(p)
  }
  // The two clocks have nothing in common. The quickest packet seen shows
  // how they relate, and a slow drift follows changes of the route.
  function receive(bytes,now){
    const slot=pool.length?pool.pop():null
    const p=readPlayer(bytes,slot)
    if(!p||p.id!==view.id){if(slot)pool.push(slot);return null}
    p.t=p.stamp*.001
    const gap=now-p.t
    if(offset===null||abs(gap-offset)>2){
      offset=used=gap
      for(let k=0;k<list.length;k++)recycle(list[k])
      list.length=0
    }else offset+=(gap-offset)*(gap<offset?.35:.012)
    let i=list.length
    while(i&&list[i-1].t>p.t)i--
    if(i&&list[i-1].t===p.t){pool.push(p);return null}
    if(i===list.length)list.push(p)
    else list.splice(i,0,p)
    if(list.length>keep)recycle(list.shift())
    view.latest=list[list.length-1]
    view.ready=true
    return p
  }
  const when=stamp=>offset===null?0:stamp*.001+used+delay
  function update(now,time){
    view.time=time
    const dt=last!==null?min(.1,max(0,now-last)):0
    last=now
    // Corrections are spread out, so nobody speeds up when one arrives.
    const step=dt*.06
    used+=min(step,max(-step,offset-used))
    if(!list.length)return view
    const t=now-used-delay
    const dtT=prevT!==null?min(.1,max(0,t-prevT)):dt
    prevT=t
    while(list.length>3&&list[1].t<t-.4)recycle(list.shift())
    let i=list.length-1
    while(i&&list[i].t>t)i--
    const a=list[i],b=list[i+1]??a,prevSnap=i>0?list[i-1]:null
    const span=b.t-a.t,u=span>0?min(1,max(0,(t-a.t)/span)):0
    const lead=b===a?min(ahead,max(0,t-a.t)):0
    // Getting back into the helicopter is a jump, not a very fast walk.
    const jump=hypot(b.x-a.x,b.y-a.y,b.z-a.z)>max(6,span*95)
    const k=jump?+(u>.5):u,now2=u<.5?a:b

    let rx,ry,rz
    if(!jump&&span>.005&&span<.35&&a.phase===b.phase){
      const u2=u*u,u3=u2*u,h00=2*u3-3*u2+1,h10=u3-2*u2+u,h01=-2*u3+3*u2,h11=u3-u2
      rx=hermiteAxis(a.x,b.x,a.vx,b.vx,span,u,h00,h10,h01,h11)
      ry=hermiteAxis(a.y,b.y,a.vy,b.vy,span,u,h00,h10,h01,h11)
      rz=hermiteAxis(a.z,b.z,a.vz,b.vz,span,u,h00,h10,h01,h11)
    }else{
      rx=a.x+(b.x-a.x)*k;ry=a.y+(b.y-a.y)*k;rz=a.z+(b.z-a.z)*k
    }
    if(lead){rx+=a.vx*lead;rz+=a.vz*lead;if(!a.grounded&&a.phase!=='cabin')ry+=a.vy*lead}
    if(jump||!hasPose){
      ex=ey=ez=0
    }else{
      if(wasLead&&!lead){
        const dx=(prevX+prevVx*dtT)-rx,dy=(prevY+prevVy*dtT)-ry,dz=(prevZ+prevVz*dtT)-rz
        if(dx*dx+dy*dy+dz*dz<2.25){ex=dx;ey=dy;ez=dz}
        else ex=ey=ez=0
      }
      if(ex||ey||ez){
        const decay=exp(-dt*18)
        ex*=decay;ey*=decay;ez*=decay
        if(abs(ex)<.0005)ex=0
        if(abs(ey)<.0005)ey=0
        if(abs(ez)<.0005)ez=0
      }
    }
    wasLead=lead>0
    view.x=prevX=rx+ex;view.y=prevY=ry+ey;view.z=prevZ=rz+ez;hasPose=true
    prevVx=a.vx+(b.vx-a.vx)*k
    prevVy=!a.grounded&&a.phase!=='cabin'?a.vy+(b.vy-a.vy)*k:0
    prevVz=a.vz+(b.vz-a.vz)*k

    // Direct monomorphic smooth & steady field updates (zero dynamic key lookups).
    view.pitch=a.pitch+(b.pitch-a.pitch)*k
    view.vx=a.vx+(b.vx-a.vx)*k;view.vy=a.vy+(b.vy-a.vy)*k;view.vz=a.vz+(b.vz-a.vz)*k
    view.roll=a.roll+(b.roll-a.roll)*k;view.lean=a.lean+(b.lean-a.lean)*k
    view.waterDepth=a.waterDepth+(b.waterDepth-a.waterDepth)*k
    view.bleed=a.bleed+(b.bleed-a.bleed)*k
    view.crouch=a.crouch+(b.crouch-a.crouch)*k
    view.sprint=a.sprint+(b.sprint-a.sprint)*k
    view.aim=a.aim+(b.aim-a.aim)*k
    view.move=a.move+(b.move-a.move)*k
    view.inspect=a.inspect+(b.inspect-a.inspect)*k
    view.draw=a.draw+(b.draw-a.draw)*k
    view.mapProgress=a.mapProgress+(b.mapProgress-a.mapProgress)*k
    view.packProgress=a.packProgress+(b.packProgress-a.packProgress)*k
    view.swimBlend=a.swimBlend+(b.swimBlend-a.swimBlend)*k
    view.swimSprint=a.swimSprint+(b.swimSprint-a.swimSprint)*k
    view.swimSpeed=a.swimSpeed+(b.swimSpeed-a.swimSpeed)*k
    view.open=a.open+(b.open-a.open)*k
    view.brakeL=a.brakeL+(b.brakeL-a.brakeL)*k
    view.brakeR=a.brakeR+(b.brakeR-a.brakeR)*k
    view.dive=a.dive+(b.dive-a.dive)*k
    view.tend=a.tend+(b.tend-a.tend)*k

    view.phase=now2.phase;view.weapon=now2.weapon;view.axe=now2.axe;view.worn=now2.worn;view.health=now2.health
    view.seat=now2.seat;view.tending=now2.tending;view.down=now2.down;view.grounded=now2.grounded
    view.logs=now2.logs;view.climbing=now2.climbing;view.steelRail=now2.steelRail
    view.ladderYaw=now2.ladderYaw;view.ladderBase=now2.ladderBase
    view.swimming=now2.swimming;view.secondary=now2.secondary;view.lit=now2.lit;view.torchLit=now2.torchLit
    view.mapOpen=now2.mapOpen;view.plans=now2.plans;view.crafting=now2.crafting;view.reading=!!now2.reading
    view.packOpen=now2.packOpen;view.storing=now2.storing
    view.kills=now2.kills;view.survived=now2.survived;view.room=now2.room
    const ns=now2.slots,vs=view.slots
    vs[0]=ns[0];vs[1]=ns[1];vs[2]=ns[2];vs[3]=ns[3]

    view.yaw=around(a.yaw,b.yaw,k)
    view.swimPhase=(around(a.swimPhase,b.swimPhase,k)+tau)%tau
    const since=max(0,t-a.t)
    view.phaseTime=a.phase===now2.phase?a.phaseTime+since:b.phaseTime
    view.landAge=a.landAge+since
    // A shot between two reports starts its own clock.
    const fresh=b!==a&&b.fireAge<a.fireAge?b.fireAge-(b.t-t):-1
    view.fireAge=fresh>=0?fresh:a.fireAge+since
    view.skinTime=now2.skinTime?a.skinTime+(b.skinTime-a.skinTime)*k:0
    view.reload=a.reload>=0&&b.reload>=a.reload?mix(a.reload,b.reload,u):now2.reload
    view.bob=b.bob>=a.bob&&b.bob-a.bob<6?mix(a.bob,b.bob,u):now2.bob
    view.stepped=floor(view.bob/PI)!==floor(lastBob/PI)&&abs(view.bob-lastBob)<6
    lastBob=view.bob
    view.lastStep=floor(view.bob/PI)*PI
    view.lamp=now2.lit
    view.reviving=now2.tending!==null
    const car=now2.car
    view.car=car
    if(a.drive&&b.drive&&a.car===b.car){
      const ad=a.drive,bd=b.drive,d=driveBuf
      const far=hypot(bd.x-ad.x,bd.z-ad.z)>12,f=far?+(u>.5):u
      let cx,cy,cz
      if(!far&&span>.005&&span<.35){
        const u2=u*u,u3=u2*u,h00=2*u3-3*u2+1,h10=u3-2*u2+u,h01=-2*u3+3*u2,h11=u3-u2
        const avx=-sin(ad.yaw)*ad.speed,avz=-cos(ad.yaw)*ad.speed
        const bvx=-sin(bd.yaw)*bd.speed,bvz=-cos(bd.yaw)*bd.speed
        cx=hermiteAxis(ad.x,bd.x,avx,bvx,span,u,h00,h10,h01,h11)
        cy=ad.y+(bd.y-ad.y)*f
        cz=hermiteAxis(ad.z,bd.z,avz,bvz,span,u,h00,h10,h01,h11)
      }else{
        cx=ad.x+(bd.x-ad.x)*f;cy=ad.y+(bd.y-ad.y)*f;cz=ad.z+(bd.z-ad.z)*f
      }
      d.yaw=around(ad.yaw,bd.yaw,f)
      d.speed=ad.speed+(bd.speed-ad.speed)*f
      if(lead){
        // Estimate yaw rate from the two newest packets so curves stay smooth during drops.
        let yawRate=0
        if(prevSnap?.drive&&prevSnap.car===a.car){
          const pSpan=a.t-prevSnap.t
          if(pSpan>.005&&pSpan<.3)yawRate=max(-3,min(3,wrap(ad.yaw-prevSnap.drive.yaw)/pSpan))
        }
        const midYaw=d.yaw+yawRate*lead*.5
        d.yaw+=yawRate*lead
        cx-=sin(midYaw)*d.speed*lead
        cz-=cos(midYaw)*d.speed*lead
      }
      if(far||!hasCarPose){
        cex=cey=cez=0
      }else{
        if(carWasLead&&!lead){
          const dx=(prevCarX+prevCarVx*dtT)-cx,dy=prevCarY-cy,dz=(prevCarZ+prevCarVz*dtT)-cz
          if(dx*dx+dy*dy+dz*dz<4){cex=dx;cey=dy;cez=dz}
          else cex=cey=cez=0
        }
        if(cex||cey||cez){
          const decay=exp(-dt*18)
          cex*=decay;cey*=decay;cez*=decay
          if(abs(cex)<.0005)cex=0
          if(abs(cey)<.0005)cey=0
          if(abs(cez)<.0005)cez=0
        }
      }
      carWasLead=lead>0
      d.x=prevCarX=cx+cex;d.y=prevCarY=cy+cey;d.z=prevCarZ=cz+cez;hasCarPose=true
      prevCarVx=-sin(d.yaw)*d.speed;prevCarVz=-cos(d.yaw)*d.speed
      d.distance=ad.distance+(bd.distance-ad.distance)*f
      d.rpm=ad.rpm+(bd.rpm-ad.rpm)*f
      d.steer=ad.steer+(bd.steer-ad.steer)*f
      d.wheelTurn=ad.wheelTurn+(bd.wheelTurn-ad.wheelTurn)*f
      d.throttle=ad.throttle+(bd.throttle-ad.throttle)*f
      d.brake=ad.brake+(bd.brake-ad.brake)*f
      d.pitch=ad.pitch+(bd.pitch-ad.pitch)*f
      d.roll=ad.roll+(bd.roll-ad.roll)*f
      const ds=d.suspension,as=ad.suspension,bs=bd.suspension
      ds[0]=as[0]+(bs[0]-as[0])*f;ds[1]=as[1]+(bs[1]-as[1])*f
      ds[2]=as[2]+(bs[2]-as[2])*f;ds[3]=as[3]+(bs[3]-as[3])*f
      d.odometer=now2.drive.odometer;d.gear=now2.drive.gear;d.impact=now2.drive.impact
      view.drive=d
    }else if(now2.drive){
      const src=now2.drive,d=driveBuf
      d.x=src.x;d.y=src.y;d.z=src.z;d.distance=src.distance;d.odometer=src.odometer
      d.yaw=src.yaw;d.speed=src.speed;d.rpm=src.rpm;d.steer=src.steer;d.wheelTurn=src.wheelTurn
      d.throttle=src.throttle;d.brake=src.brake;d.pitch=src.pitch;d.roll=src.roll
      d.suspension[0]=src.suspension[0];d.suspension[1]=src.suspension[1]
      d.suspension[2]=src.suspension[2];d.suspension[3]=src.suspension[3]
      d.gear=src.gear;d.impact=src.impact
      prevCarX=d.x;prevCarY=d.y;prevCarZ=d.z;cex=cey=cez=0;carWasLead=false;hasCarPose=true
      view.drive=d
    }else{
      hasCarPose=false;carWasLead=false;cex=cey=cez=0
      view.drive=null
    }
    return view
  }
  return Object.assign(view,{receive,update,when})
}
