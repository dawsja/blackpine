import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {airHands} from '../src/wild/air-hands.js'
import {createRailArms,climbPhase,ladderContact,ladderBoot,stile,railDepth,rungBase,rungRadius,rungSpacing} from '../src/wild/ladder-grip.js'
import {piece} from '../src/wild/build-grid.js'
import {createRig} from '../src/wild/survivor-rig.js'
import {bones} from '../src/wild/survivor-frame.js'

const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b)
const rung=y=>(y-rungBase-rungRadius)/rungSpacing
const land={height:()=>0}

test('Opposite boots and hands unload in turns and settle on contacts after pausing mid-step',()=>{
  for(let j=0;j<=175;j++){
    const h=j/100,clock={}
    climbPhase(clock,h-.04,0)
    const phase=climbPhase(clock,h,.016)
    const a=ladderContact({},phase,1,true),b=ladderContact({},phase,-1,true)
    near(a.release*b.release,0)
    const resting=climbPhase(clock,h,.24)
    for(const side of [-1,1]){
      const hand=ladderContact({},resting,side,true)
      const boot=ladderBoot({},h,side,.089,.3,0,resting)
      near(hand.release,0);near(boot.swing,0)
      const sole=h+boot.y-.089
      if(sole>.01)near(rung(sole),Math.round(rung(sole)))
      if(hand.off<.01)assert.ok(Math.abs((hand.y-rungBase)/rungSpacing-Math.round((hand.y-rungBase)/rungSpacing))>.27)
    }
    near(climbPhase(clock,h,.32),resting)
    assert.ok(Math.abs(climbPhase(clock,h-.04,.336)-resting)<=.073)
  }
})

test('Both survivor builds keep planted boots on the rung, clear the stiles and reach the fitted wrists',()=>{
  for(const look of ['male','female']){
    const rig=createRig(look)
    const view={x:1.5,z:.48,ladderYaw:0,ladderBase:0,climbing:true,yaw:0,pitch:0,phase:'ground',weapon:'knife'}
    for(let n=0;n<=280;n++){
      const h=n/100
      Object.assign(view,{y:1.68+h,yaw:1.9*Math.sin(h*7),pitch:Math.cos(h*10)})
      rig.pose(view,{land,time:n/60})
      for(const [i,suffix] of ['L','R'].entries()){
        const ankle=rig.P[bones['foot'+suffix]],knee=rig.P[bones['shin'+suffix]]
        near(ankle.distanceTo(rig.final.feet[i].p),0)
        assert.ok(Math.hypot(.3-knee.z,Math.abs(knee.x)-stile)>.109)
        const side=i?-1:1,hand=ladderContact({},h,side,true),foot=ladderContact({},h,side)
        if(!hand.release&&!hand.off){
          const wrist=rig.P[bones['hand'+suffix]]
          near(wrist.distanceTo(rig.final.hands[i].p),0)
          near(wrist.y+h,hand.y)
        }
        if(!foot.swing&&h<2.34)near(ankle.y+h-rig.plan.foot[1],foot.y)
      }
    }
  }
})

test('First-person grip centres lock to world poles through head motion on all four faces',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(72,16/9,.065,4850)
  const {right}=airHands({cloth:new T.MeshBasicMaterial()})
  const original=right.children[0].geometry,stub={group:{},follow(){}}
  const hands=createRailArms(scene,right,stub,stub)
  assert.notEqual(hands.root.children[0].children[0].geometry,original)
  assert.equal(original.morphAttributes.position,undefined)
  for(let q=0;q<4;q++){
    const p=piece('ladder',-6,4,5,q),yaw=q*Math.PI/2
    const s={time:0,ladder:{yaw},y:p.y+1.68+.493}
    for(const turn of [-1.91,-.63,0,1.12,1.91]){
      camera.position.set(p.x+p.nx*.48+.023,s.y+.018,p.z+p.nz*.48-.012)
      camera.rotation.set(-.57,yaw+turn,.02,'YXZ');camera.updateMatrixWorld()
      s.time+=.22
      hands.update(s,camera,p,1);scene.updateMatrixWorld()
      for(const [i,glove] of hands.root.children.entries()){
        const side=i?-1:1,point=glove.getWorldPosition(new T.Vector3()).applyMatrix4(camera.matrixWorld)
        near(point.x,p.x+p.nx*railDepth-side*p.nz*stile)
        near(point.z,p.z+p.nz*railDepth+side*p.nx*stile)
        near(point.y,p.y+ladderContact({},.493,side,true).y)
        near(glove.children[0].morphTargetInfluences[0],0)
      }
    }
  }
})
