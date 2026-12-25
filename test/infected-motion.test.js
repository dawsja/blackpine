import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createInfected} from '../src/wild/infected.js'
import {fallDuration} from '../src/wild/infected-fall.js'
import {parent,offsets} from '../src/wild/infected-rig.js'
import {pivots} from '../src/wild/infected-model.js'
import {SpatialGrid} from '../src/wild/simulation.js'

function chase(seed,late=false){
  const events=[],frames=[],camera=new T.PerspectiveCamera()
  const s={time:0,x:0,y:3.68,z:0,phase:'ground',fireAge:99,weapon:'knife',survived:late?720:0,yaw:0}
  camera.position.set(s.x,s.y,s.z)
  const infected=createInfected(new T.Scene(),{height:()=>2},new SpatialGrid(),(type,e)=>{
    if(e.actor.id===0)events.push({type,time:s.time,amount:e.amount})
  })
  infected.horde.nextAt=900
  const a=infected.actors[0]
  const z=-2.8-2*(1.61+1.31*seed)*(late?1.31:1)
  Object.assign(a,{x:0,y:2,z,yaw:0,phase:.016,targetX:0,targetZ:0,alert:20,pursuit:true,scale:1,seed})
  const joint=id=>new T.Vector3(...pivots[id]).applyMatrix4(a.joints[id])
  for(let i=0;i<310;i++){
    s.time+=1/60;s.survived+=1/60
    infected.step(s,1/60);infected.update(s,camera,'high')
    frames.push({time:s.time,z:a.z,phase:a.phase,lead:a.leading,attack:a.attack,
      wrists:[joint(6),joint(12)],boots:[joint(9),joint(15)]})
  }
  return {events,frames,run:frames.filter(f=>f.time>.75&&f.time<2.15)}
}

test('Both hands reach forward during pursuit at low and high horde pressure',()=>{
  for(const {run} of [chase(.04),chase(.99,true)]){
    const palms=run.flatMap(f=>f.wrists)
    // Both wrists should lead the pelvis at sternum height throughout
    // the cycle, with independent movement rather than rigid arms.
    assert.ok(palms.every(p=>p.y>1.15&&p.z>.52))
    assert.ok(run.some(f=>f.wrists[0].y-f.wrists[1].y>.08))
    assert.ok(run.some(f=>f.wrists[1].y-f.wrists[0].y>.08))
  }
})

test('Runner alternates planted boots with a flight phase, with one step cue per contact',()=>{
  const {events,run}=chase(.79)
  assert.ok(run.some(f=>f.boots.every(boot=>boot.y>.13)))
  for(const leg of [0,1]){
    const plants=run.slice(1).filter((f,i)=>f.boots[leg].y<.096&&run[i].boots[leg].y<.096)
    assert.ok(plants.length>5)
    for(const f of plants){
      const last=run[run.indexOf(f)-1]
      const drift=f.z+f.boots[leg].z-last.z-last.boots[leg].z
      assert.ok(Math.abs(drift)<.002)
    }
  }
  const cues=events.filter(e=>e.type==='zombieStep'&&e.time>=run[1].time&&e.time<=run.at(-1).time)
  const contacts=run.slice(1).filter((f,i)=>(f.phase<Math.PI)!==(run[i].phase<Math.PI))
  assert.equal(contacts.length,cues.length)
  for(const [i,c] of cues.entries()){
    assert.equal(c.time,contacts[i].time)
    assert.ok(c.amount>2)
  }
})

test('Alternating grabs extend at the damage event and recoil before a second strike',()=>{
  const {events,frames}=chase(.5)
  const cues=events.filter(e=>e.type==='zombieLunge')
  const hits=events.filter(e=>e.type==='zombieAttack')
  assert.ok(hits.length>=2)
  let last=0
  for(const [i,hit] of hits.entries()){
    const at=frames.findIndex(f=>f.time===hit.time),f=frames[at]
    assert.ok(Math.abs(hit.time-cues[i].time-.428)<1/60)
    assert.notEqual(last,f.lead);last=f.lead
    const side=f.lead>0?1:0
    assert.ok(f.wrists.every(w=>w.z>.7))
    assert.ok(f.wrists[side].z-frames[at-13].wrists[side].z>.25)
    assert.ok(f.wrists[side].y-frames[at+15].wrists[side].y>.18)
  }
})

test('A fatal hit carries the live skeleton into a staggered fall and settles on the slope',()=>{
  const land={height:(x,z)=>2+.085*x-.13*(z+4)}
  const camera=new T.PerspectiveCamera(),s={time:7,x:0,y:3.68,z:0,phase:'ground',survived:21,fireAge:9}
  camera.position.set(s.x,s.y,s.z)
  const events=[]
  const infected=createInfected(new T.Scene(),land,new SpatialGrid(),(name,hit)=>{
    if(name==='zombieFall')events.push([hit.body,hit.actor.deadFor])
  })
  for(const speed of [0,2.5]){
    infected.reset()
    events.length=0
    const a=infected.actors[0]
    Object.assign(a,{x:0,z:-4,y:2,yaw:0,scale:1,phase:2,speed,cycle:speed*.7,reach:1,tilt:.2})
    const pose=()=>{
      infected.update(s,camera,'high')
      return pivots.map((p,i)=>new T.Vector3(...p).applyMatrix4(a.joints[i]).applyMatrix4(a.world))
    }
    const height=p=>p.y-land.height(p.x,p.z)
    const live=pose()
    infected.damage({object:a,normal:{x:0,y:0,z:1},direction:{x:0,y:0,z:-1},rest:{x:.14,y:1.26,z:.12}},110)
    assert.equal(a.fate,speed?-1:1)
    assert.ok(pose().every((p,i)=>p.distanceTo(live[i])<1e-5))
    const length=fallDuration(a.fall),frames=[live]
    for(let i=1;i<=130;i++){
      s.time+=1/60
      infected.step(s,1/60)
      const points=pose()
      for(let j=1;j<points.length;j++){
        assert.ok(Math.abs(points[j].distanceTo(points[parent[j]])-offsets[j].length())<1e-5)
        assert.ok(points[j].distanceTo(frames.at(-1)[j])<.19)
      }
      frames.push(points)
    }
    assert.deepEqual(events.map(e=>e[0]),[false,true])
    const first=frames[Math.round(60*events[0][1])]
    assert.ok(height(first[2])>.42,'neck is still above the ground at first contact')
    assert.ok(speed?height(first[8])<.14:height(first[0])<.19)
    const rest=frames.at(-1)
    assert.ok(a.poseFrozen&&a.deadFor>length*1.34)
    assert.ok(rest.every((p,i)=>p.equals(frames[110][i])))
    assert.ok(height(rest[2])<.23&&height(rest[2])>.06)
    assert.ok(height(rest[6])<.09&&height(rest[12])<.09)
    assert.ok((rest[2].z-rest[0].z)*a.fate<-.43)
    assert.ok(rest.every(p=>height(p)>-.015))
  }
})
