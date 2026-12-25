import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {meleeFist,moveKnife} from '../src/wild/knife-model.js'
import {fieldArm} from '../src/wild/arms-rig.js'
import {createHarvest} from '../src/wild/harvest.js'
import {forageModel} from '../src/wild/forage.js'
import {createRig} from '../src/wild/survivor-rig.js'
import {bones,handBasis} from '../src/wild/survivor-frame.js'
import {gripOf} from '../src/wild/survivor-grips.js'

function firstPerson(){
  const origin=new T.Group(),bore=new T.Group(),main=new T.Group(),right=meleeFist({})
  const left=new T.Group(),knife={right,left,main},sleeve=fieldArm({},1)
  left.userData.wrist=new T.Vector3()
  origin.add(bore);bore.scale.setScalar(.01);bore.rotation.y=Math.PI/2;bore.add(right,main)
  const s={axe:'axe',space:{},forest:{trunks:[]},supplies:{model:({id})=>forageModel(id)}}
  const harvest=createHarvest(s)
  const motion={width:1,step:0,stride:0,dip:0,cabin:0,swayH:0,swayV:0,impact:0}
  const move=()=>{moveKnife(knife,origin,s,motion,{follow(){}},sleeve);origin.updateMatrixWorld();sleeve.group.updateMatrixWorld()}
  return {s,harvest,move,motion,knife,sleeve,right}
}

test('Inspect holds the axe still in the fist and keeps the full blade and grip in view',()=>{
  const {s,knife,motion,move,harvest}=firstPerson()
  knife.axeModel=forageModel('axe')
  harvest.tool(knife)
  assert.equal(knife.hatchet,knife.axeModel)
  const positions=knife.hatchet.children[0].geometry.attributes.position
  const clip=new T.Matrix4(),p=new T.Vector3()
  s.inspect=1;s.fireAge=9
  for(const aspect of [16/9,4/3,1]){
    const camera=new T.PerspectiveCamera(61,aspect,.014,3.4)
    motion.width=Math.min(1,aspect/1.61)
    const bounds=new T.Box3()
    for(let i=0;i<36;i++){
      s.time=24+i*.093;s.inspectAge=.56+i*.093
      move()
      assert.equal(knife.main.rotation.x,0)
      clip.multiplyMatrices(camera.projectionMatrix,knife.hatchet.matrixWorld)
      for(let j=0;j<positions.count;j++)bounds.expandByPoint(p.fromBufferAttribute(positions,j).applyMatrix4(clip))
    }
    assert.ok(bounds.min.toArray().every(x=>x> -1)&&bounds.max.toArray().every(x=>x<1))
  }
})

test('The axe stays in the palm and the cuff follows the knuckles through the entire swing',t=>{
  const {s,knife,motion,move,harvest,sleeve,right}=firstPerson()
  harvest.tool(knife)
  const project=p=>new T.Vector2(p.x/-p.z,p.y/-p.z)
  let peak=0,screen=0
  for(const width of [1,.83,.67]){
    motion.width=width
    for(let i=0;i<=138;i++){
      s.fireAge=i/200;s.time=4+s.fireAge
      move()
      const wrist=right.userData.wrist.clone().applyMatrix4(right.matrixWorld)
      const fist=right.userData.knuckles.clone().applyMatrix4(right.matrixWorld)
      const cuff=new T.Vector3(0,0,7).applyMatrix4(sleeve.group.matrixWorld)
      const grip=new T.Vector3(-.17,.03,.03).applyMatrix4(knife.hatchet.matrixWorld)
      assert.ok(wrist.distanceTo(sleeve.group.position)<1e-6)
      assert.ok(grip.distanceTo(right.getWorldPosition(new T.Vector3()))<1e-6)
      peak=Math.max(peak,T.MathUtils.radToDeg(fist.clone().sub(wrist).angleTo(wrist.clone().sub(cuff))))
      screen=Math.max(screen,T.MathUtils.radToDeg(project(fist).sub(project(wrist)).angleTo(project(wrist).sub(project(cuff)))))
      if(i===53){
        const edge=new T.Vector3(.18,.03,-.131).applyMatrix4(knife.hatchet.matrixWorld)
        assert.ok(edge.z<grip.z-.12&&Math.abs(edge.y)<.045,'blade reaches forward into the cut')
      }
    }
  }
  t.diagnostic('Peak wrist deviation '+peak.toFixed(1)+' degrees in 3D and '+screen.toFixed(1)+' degrees on screen')
  assert.ok(peak<11&&screen<16)
  s.axe=null;harvest.tool(knife);move()
  assert.equal(knife.hatchet.visible,false)
  assert.equal(right.rotation.x,.54)
})

test('Both teammate builds drive the axe with the shoulder and keep it seated at full extension',()=>{
  const land={height:()=>0}
  for(const look of ['male','female']){
    const rig=createRig(look),grip=gripOf('knife',rig.cm).right
    const p={x:0,y:1.68,z:0,grounded:true,phase:'ground',yaw:Math.PI,pitch:-.11,weapon:'knife',axe:'axe',vx:0,vz:0}
    const forward=handBasis()[0].multiply(new T.Vector3(-1,1,1))
    const offset=new T.Vector3(...grip.wrist).multiplyScalar(.01)
    for(let i=0;i<=138;i++){
      p.fireAge=i/200
      rig.pose(p,{land,time:p.fireAge})
      const wrist=rig.P[bones.handR],forearm=wrist.clone().sub(rig.P[bones.foreR])
      const palm=forward.clone().applyQuaternion(rig.Q[bones.handR])
      assert.ok(T.MathUtils.radToDeg(palm.angleTo(forearm))<8.1)
      assert.ok(wrist.distanceTo(offset.clone().applyQuaternion(rig.gun.q).add(rig.gun.p))<1e-5)
      if(i===28)assert.ok(wrist.y>1.25&&wrist.z<.18,'bring the hand beside the shoulder')
      if(i===53)assert.ok(wrist.z>.52&&wrist.y<1.23,'extend on the downstroke')
      if(i===138)assert.ok(wrist.z<.31,'recover')
    }
  }
})
