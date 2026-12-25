import assert from 'node:assert/strict'
import test from 'node:test'
import {valley,cleanItem,createView,writePlayer,readPlayer,writeShot,readShot} from './helpers/coop-squad.mjs'

test('Player reports survive the wire, and damaged ones cannot do harm',()=>{
  const {s}=valley()
  Object.assign(s,{x:-12.5,y:9.25,z:301,yaw:7,pitch:-.6,vx:2,vy:-3.5,vz:7,phase:'ground',weapon:'scout',slots:['scout',null,'usp','knife'],
    worn:'ruck',reload:.5,health:63.2,fireAge:.05,crouch:.4,lean:-.5,swimPhase:2,bob:40.25,tending:3,down:false,kills:12})
  const p=readPlayer(writePlayer(s,2,123456))
  assert.equal(p.id,2);assert.equal(p.stamp,123456);assert.equal(p.weapon,'scout');assert.equal(p.worn,'ruck')
  assert.deepEqual(p.slots,['scout',null,'usp','knife']);assert.equal(p.health,64);assert.equal(p.tending,3);assert.equal(p.kills,12)
  for(const [k,want,tol] of [['x',-12.5,1e-4],['y',9.25,1e-4],['z',301,1e-4],['yaw',7-2*Math.PI,2e-4],['pitch',-.6,2e-4],['vz',7,.01],['crouch',.4,.01],['lean',-.5,.001],['reload',.5,.01],['bob',40.25,1e-3]])
    assert.ok(Math.abs(p[k]-want)<=tol,k+' '+p[k])
  assert.equal(readPlayer(new Uint8Array(5)),null)
  for(let i=0;i<300;i++){
    const bytes=writePlayer(s,1,1).map(()=>Math.random()*256);bytes[0]=1;bytes[1]=1
    const q=readPlayer(bytes)
    for(const v of Object.values(q))if(typeof v==='number')assert.ok(Number.isFinite(v))
  }
  const shot=readShot(writeShot(1,77,'ak',false,{x:1,y:2,z:3},{x:0,y:.6,z:-.8}))
  assert.equal(shot.weapon,'ak');assert.ok(Math.abs(shot.axis.z+.8)<1e-3)
  assert.equal(cleanItem({id:'constructor'}),null)
  assert.equal(cleanItem({id:'knife'}),null)
  assert.deepEqual(cleanItem({id:'ak',count:900}),{id:'ak',count:30})
  assert.deepEqual(cleanItem({id:'ruck',cells:[{id:'med',count:2},{id:'ak'},5]}),{id:'ruck',cells:[{id:'med',count:2}]})
})

test('Figures move evenly although packets arrive late, early or not at all',()=>{
  const {s}=valley(),v=createView({id:1,name:'A',look:'male'})
  Object.assign(s,{phase:'ground',vx:4,vz:0,y:3.68})
  const queue=[]
  let last=null,worst=0,seed=5
  const rand=()=>(seed=(seed*16807)%2147483647)/2147483647
  for(let i=0;i<600;i++){
    const t=i/60
    s.x=4*t
    if(i%3===0&&rand()>.08)queue.push({at:t+.03+rand()*.045,bytes:writePlayer(s,1,t*1000+5e6)})
    for(let j=0;j<queue.length;j++)if(queue[j].at<=t){v.receive(queue[j].bytes,t);queue.splice(j--,1)}
    v.update(t,t)
    if(t>1.5){
      if(last!==null)worst=Math.max(worst,Math.abs((v.x-last)*60-4))
      last=v.x
      assert.ok(4*t-v.x>.2&&4*t-v.x<1,'lag '+(4*t-v.x))
    }
  }
  assert.ok(worst<1.4,'speed error '+worst)
})
