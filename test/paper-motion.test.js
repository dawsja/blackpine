import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {clearing} from './helpers/construction.mjs'
import {paperRig,gripHeight,span} from '../src/wild/paper-motion.js'
import {sheet} from '../src/wild/survivor-props.js'
import {createRig} from '../src/wild/survivor-rig.js'
import {bones,fingers,digits} from '../src/wild/survivor-frame.js'

const V=T.Vector3
const scene=new T.Scene(),book=new T.Group(),mat=new T.MeshStandardMaterial()
scene.add(book)
const local=paperRig(scene,book,mat,{cloth:mat,plastic:mat,camo:mat,rubber:mat},null,mat)

test('The outer leaves stay in the gloves and the cuffs meet the wrists through the entire fold',()=>{
  const camera=new T.PerspectiveCamera(58,1,.012,3)
  for(const aspect of [1,4/3,16/9,21/9])for(const plans of [true,false]){
    camera.aspect=aspect;camera.updateProjectionMatrix()
    for(let k=0;k<=90;k++){
      const p=k/90
      local.pose({time:3+p,mapProgress:p,move:1,bob:p*9},aspect,plans)
      scene.updateMatrixWorld()
      for(const {side,leaves,glove,sleeve,edge} of local.grips){
        for(let i=1;i<3;i++){
          const seam=leaves[i-1].localToWorld(new V(side*span,0,0))
          assert.ok(seam.distanceTo(leaves[i].getWorldPosition(new V()))<1e-7)
        }
        const grip=leaves[2].localToWorld(new V(side*span,edge.position.y,0))
        assert.ok(grip.distanceTo(glove.getWorldPosition(new V()))<1e-7)
        const wrist=glove.localToWorld(new V().copy(glove.userData.wrist))
        assert.ok(wrist.distanceTo(sleeve.group.position)<1e-7)
        const axis=new V().copy(glove.userData.axis).transformDirection(glove.matrixWorld)
        assert.ok(axis.angleTo(new V(0,0,-1).applyQuaternion(sleeve.group.quaternion))<.27)
        if(p<.15)for(const leaf of leaves)for(const x of [0,side*span]){
          assert.ok(leaf.localToWorld(new V(x,.24,0)).project(camera).y< -1)
        }
        if(k===90)for(const y of [-.24,.24]){
          const corner=leaves[2].localToWorld(new V(side*span,y,0)).project(camera)
          assert.ok(Math.abs(corner.x)<1&&Math.abs(corner.y)<1)
        }
      }
    }
  }
})

test('The thumb presses on the print while the other fingers wrap behind it, even while adjusting',()=>{
  for(const {glove} of local.grips){
    let front=Infinity,back=Infinity
    for(const {geometry:g} of glove.children){
      const {thumb}=g.userData.grip
      for(const pos of [g.attributes.position,g.morphAttributes.position[0]]){
        for(let i=0;i<pos.count;i++){
          if(pos.getX(i)<=0)continue
          const z=pos.getZ(i)
          if(i>=thumb)front=Math.min(front,z)
          else back=Math.min(back,-z)
        }
      }
    }
    assert.ok(front>0&&front<.25)
    assert.ok(back>0&&back<.25)
  }
})

test('Both co-op body sizes reach each moving edge with the thumb and finger pads on opposite faces',()=>{
  const land={height:()=>0}
  const map=sheet(),plan=sheet(true)
  assert.notEqual(map.geometry,plan.geometry)
  for(const look of ['male','female']){
    const rig=createRig(look)
    for(const p of [.28,.39,.48,.55,.61,.76,.89,1]){
      const time=5+p
      const view={phase:'ground',x:0,y:1.68,z:0,yaw:0,pitch:.25,grounded:true,
        vx:0,vy:0,vz:0,weapon:'knife',fireAge:9,logs:2,mapProgress:p}
      rig.pose(view,{time,land})
      assert.equal(rig.timber.weight,0)
      const {angles,scale,q,p:centre}=rig.paper
      plan.fold(angles)
      for(const [i,side] of ['L','R'].entries()){
        const sign=i?1:-1
        const edge=new V().fromBufferAttribute(plan.geometry.attributes.position,i?6:0)
        edge.y=gripHeight(sign,p,time)
        edge.multiplyScalar(scale).applyQuaternion(q).add(centre)
        const normal=new V(0,0,1).applyAxisAngle(new V(0,1,0),-sign*angles[i][2]).applyQuaternion(q)
        assert.ok(rig.P[bones['hand'+side]].distanceTo(edge)<.093)
        for(const d of digits){
          const b=bones[d+'2'+side]
          const tip=new V().subVectors(rig.rest[b],rig.rest[b-1]).normalize()
            .applyQuaternion(rig.Q[b]).multiplyScalar(fingers[d].long[2]*rig.plan.hand).add(rig.P[b])
          const depth=tip.sub(edge).dot(normal)
          assert.ok(d==='thumb'?depth>.006:depth<-.005,look+' '+side+' '+d+' at '+p+' depth '+depth)
        }
      }
    }
  }
})

test('Cancelling either sheet during the lift folds it away without placing a plan or dropping timber',()=>{
  for(const key of ['KeyM','KeyV']){
    const {s,b,tick,tap}=clearing()
    s.logs=2
    tap(key);tick(.35)
    const raised=s.mapProgress
    assert.ok(raised>.35&&raised<.55)
    tap(key);tick(.05)
    assert.ok(!s.mapOpen&&s.mapProgress>0&&s.mapProgress<raised)
    tick(.5)
    assert.equal(s.mapProgress,0)
    assert.ok(!b.book.visible&&!b.active&&!b.ghost)
    assert.equal(s.logs,2)
  }
})

test('Changing between M and V only changes the drawing when the folded sheet is below the camera',()=>{
  const {s,b,tick,tap}=clearing()
  tap('KeyM');tick(.9)
  for(const key of ['KeyV','KeyM']){
    const old=b.book.visible
    tap(key)
    assert.ok(b.book.switching&&!s.mapOpen)
    for(let i=0;i<80&&b.book.visible===old;i++)tick(.01)
    assert.equal(b.book.visible,!old)
    assert.ok(s.mapProgress<.15&&s.mapOpen)
    tick(.9)
    assert.equal(s.mapProgress,1)
  }
  tap('KeyV');tick(.1);tap('KeyV');tick(.7)
  assert.ok(!s.mapOpen&&!b.book.visible&&!b.book.switching)
})
