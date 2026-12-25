import test from 'node:test'
import assert from 'node:assert/strict'
import {DoubleSide,Mesh,MeshBasicMaterial,Raycaster,Vector3} from 'three'
import {createRig} from '../src/wild/survivor-rig.js'
import {bones as H,plans,eyeball} from '../src/wild/survivor-frame.js'
import {createStride,stepLength} from '../src/wild/survivor-stride.js'
import {head,lashRoot,lidWeight} from '../src/wild/survivor-head.js'
import {workshop,balaclava,helmetPaint,eye} from '../src/wild/survivor-sew.js'
import {sew} from '../src/wild/survivors.js'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'

const land={height:()=>0}
function player(v=0){
  return {phase:'ground',x:0,y:1.68,z:0,yaw:Math.PI,pitch:0,vx:0,vy:0,vz:v,grounded:true,bob:0,
    health:100,aim:0,crouch:0,weapon:'knife',fireAge:9,reload:-1,slots:[null,null,null,'knife'],sprint:v>6?1:0}
}

for(const look of ['male','female']){
  for(const [pace,v] of [['walk',1.55],['jog',4.29],['sprint',7.45]]){
    test(look+' '+pace+' has stable foot contact, knee recovery and alternating support',()=>{
      const rig=createRig(look),view=player(v),period=2*stepLength(v)/v
      const {P,rest,steps}=rig,last=[null,null]
      let doubles=0,air=0,planted=0,flexion=0,armSwing=0
      for(let frame=0;frame<360;frame++){
        const time=frame*period/120
        view.z=time*v;view.bob=frame*Math.PI/60
        rig.pose(view,{land,time})
        if(frame<120)continue
        if(steps.every(f=>f.contact))doubles++
        if(steps.every(f=>!f.contact))air++
        for(const [i,s] of ['L','R'].entries()){
          const [a,b,c]=['thigh','shin','foot'].map(n=>H[n+s])
          const upper=P[b].clone().sub(P[a]),lower=P[c].clone().sub(P[b])
          assert.ok(Math.abs(upper.length()-rest[a].distanceTo(rest[b]))<1e-6)
          assert.ok(Math.abs(lower.length()-rest[c].distanceTo(rest[b]))<1e-6)
          assert.ok(P[b].z>(P[a].z+P[c].z)/2,'knee bends forward')
          flexion=Math.max(flexion,upper.angleTo(lower)*180/Math.PI)
          const flat=steps[i].contact&&steps[i].pitch===0
          const world=P[c].clone().applyMatrix4(rig.W)
          if(flat){
            assert.ok(Math.abs(world.y-rest[c].y)<1e-6)
            if(last[i]){
              assert.ok(world.distanceTo(last[i])<1e-6,'a planted sole cannot skate')
              planted++
            }
          }
          last[i]=flat?world:null
        }
        armSwing+=(P[H.handR].z-P[H.handL].z)*Math.cos(view.bob)
      }
      assert.ok(planted>20)
      assert.ok(armSwing>1,'right arm drives forward with the left leg')
      assert.ok(flexion<141&&flexion>(pace==='walk'?48:pace==='jog'?94:119))
      if(pace==='walk')assert.ok(doubles>20&&air===0)
      else assert.ok(doubles===0&&air>30)
    })
  }

  test(look+' keeps elbows outside the vest and sleeves stable in every carry',()=>{
    for(const weapon of ['ak','mp5','carbine','shotgun','scout','usp','knife']){
      const rig=createRig(look),view=player(),last={}, {P,Q,plan}=rig
      view.weapon=weapon
      for(let i=0;i<420;i++){
        const t=i/60
        view.sprint=Math.max(0,Math.min(1,(i-100)/30,(225-i)/30))
        view.aim=Math.max(0,Math.min(1,(i-246)/20,(400-i)/20))
        view.vz=i<65?1.55:4.29+3.16*view.sprint-2.06*view.aim
        // Ease into a steep sightline to exercise wrist angle wrap.
        view.pitch=(.38+1.04*view.aim)*Math.sin(4*t)
        view.z+=view.vz/60;view.bob+=Math.PI*view.vz/60/stepLength(view.vz)
        rig.pose(view,{land,time:t})
        const chest=Q[H.chest].clone().invert()
        for(const side of ['L','R']){
          const arm=P[H['arm'+side]],elbow=P[H['fore'+side]],wrist=P[H['hand'+side]],twist=Q[H['twist'+side]]
          const upper=elbow.clone().sub(arm),lower=wrist.clone().sub(elbow)
          const out=elbow.clone().sub(P[H.chest]).applyQuaternion(chest).x*(side==='L'?1:-1)
          const message=weapon+' '+side+' frame '+i
          assert.ok(out>(Math.abs(view.pitch)>.8?.137:.18),message+' elbow crossed inwards')
          assert.ok(upper.angleTo(lower)>.48,message+' locked elbow')
          assert.ok(Math.abs(upper.length()-plan.upper)<1e-6&&Math.abs(lower.length()-plan.lower)<1e-6)
          assert.ok(P[H['elbow'+side]].equals(elbow))
          if(last[side])assert.ok(last[side].angleTo(twist)<.48,message+' sleeve flipped')
          last[side]=twist.clone()
        }
      }
    }
  })

  test(look+' has no sudden knee or pelvis snaps at 60 Hz',()=>{
    for(const [vx,vz] of [[0,1.55],[0,4.29],[0,7.45],[0,-4.29],[4.29,0],[3.03,3.03]]){
      const speed=Math.hypot(vx,vz),view=player(speed),rig=createRig(look)
      const lastKnee=new Vector3()
      let lastHeight=0
      for(let frame=0;frame<140;frame++){
        const time=frame/60
        Object.assign(view,{vx,vz,x:vx*time,z:vz*time,bob:Math.PI*speed*time/stepLength(speed)})
        rig.pose(view,{land,time})
        const height=rig.P[H.hips].y,knee=rig.P[H.shinL]
        if(frame){
          assert.ok(Math.abs(height-lastHeight)<.03,'pelvis moved too fast')
          assert.ok(knee.distanceTo(lastKnee)<.118,'knee swung too fast')
        }
        lastKnee.copy(knee);lastHeight=height
      }
    }
  })

  test(look+' can turn, reverse, crouch, jump and land far from the map origin',()=>{
    const rig=createRig(look),view=player(),dt=1/60
    view.x=-340;view.z=132
    for(let frame=0;frame<360;frame++){
      const t=frame*dt
      view.yaw=3.8*Math.sin(t*1.6)
      view.vx=t>1&&t<3?3.7:0;view.vz=t>3&&t<5?-2.23:0
      view.x+=dt*view.vx;view.z+=dt*view.vz
      const v=Math.hypot(view.vx,view.vz)
      view.crouch=Math.max(0,1-Math.abs(t-2.5)*2);view.aim=view.crouch
      const air=Math.max(0,1-((t-4)/.32)**2)
      view.y=1.68-.53*view.crouch+.6*air;view.grounded=air===0;view.vy=air?-(t-4)*12:0
      view.bob+=dt*v*Math.PI/stepLength(v,view.crouch)
      view.weapon=t<1?'knife':'ak'
      rig.pose(view,{land,time:t})
      assert.ok(rig.matrices.every(Number.isFinite))
      for(const f of rig.steps)assert.ok(Math.hypot(f.x,f.z)<1,'boot stays within one stride')
    }
  })

  test(look+' mask covers the face up to the eyes at every detail level',()=>{
    const model=sew(look),[ex,ey]=eyeball[look],origin=new Vector3(...plans[look].eye)
    const ray=new Raycaster(),material=new MeshBasicMaterial({side:DoubleSide})
    for(const level of ['full','middle','far']){
      const g=model[level],mesh=new Mesh(g,material),{layer,normal}=g.attributes
      // Inspect the first surface seen from the front of the assembled model.
      function check(x,y,region){
        ray.set(new Vector3(x,y,.3).add(origin),new Vector3(0,0,-1))
        const hit=ray.intersectObject(mesh)[0]
        assert.equal(hit&&layer.getX(hit.face.a),region,level+' at '+x+', '+y)
      }
      for(const s of [-1,1]){
        check(s*ex,ey,eye)
        check(s*.012,-.097,balaclava) // chin
        check(s*.029,-.067,balaclava) // mouth
      }
      check(0,-.034,balaclava) // nose
      check(0,.099,helmetPaint)
      for(let i=0;i<layer.count;i++)if(layer.getX(i)===helmetPaint||layer.getX(i)===balaclava){
        assert.ok(new Vector3().fromBufferAttribute(normal,i).lengthSq()>.99)
      }
    }
    material.dispose()
  })

  test(look+' eyelids meet the lower lash line and the head has valid skin weights at both distances',()=>{
    const rig=createRig(look),view=player()
    rig.pose(view,{land,time:2})
    rig.pose(view,{land,time:2.08})
    for(const t of [.25,.4,.55,.7]){
      const p=lashRoot(look,true,t),w=lidWeight(look,...p),at=p.map((v,i)=>v+plans[look].eye[i])
      const closed=rig.point(new Vector3(),H.lidL,at).lerp(rig.point(new Vector3(),H.head,at),1-w)
      const local=closed.sub(rig.P[H.head]).applyQuaternion(rig.Q[H.head].clone().invert()).add(rig.rest[H.head])
      assert.ok(Math.abs(local.y-plans[look].eye[1]-lashRoot(look,false,t)[1])<.002)
    }
    for(const fine of [true,false]){
      const shop=workshop()
      head(shop,look,fine)
      const g=shop.finish(),w=g.attributes.skinWeight
      for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
      for(let i=0;i<w.count;i++)assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<1e-5)
      assert.ok(g.index.count>0&&g.index.array.every(i=>i<w.count))
    }
  })
}

test('Steps, co-op and the first person gait share cadence through changes of speed',()=>{
  const s=Object.assign(new Expedition(land,new SpatialGrid()),player())
  const motion=createStride()
  s.press('KeyW')
  for(let i=0;i<600;i++){
    if(i===180)s.press('ShiftLeft')
    if(i===400)s.keys.delete('ShiftLeft')
    s.step(1/120)
    motion.update(s,land,1/120)
    if(i>30){
      assert.ok(Math.abs(Math.sin(motion.phase)-Math.sin(s.bob))<.001)
      assert.ok(s.bob-s.lastStep<Math.PI+.000001)
    }
  }
  assert.ok(s.lastStep>12*Math.PI)
})
