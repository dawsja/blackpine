import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {injuryLevel,injuryMap} from '../src/wild/blood-lens.js'
import {createBloodSpray} from '../src/wild/blood-spray.js'
import {createParticles,kinds} from '../src/wild/particles.js'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'

test('Blood on the lens follows wounds, dressings and revives, and clears on a new life',()=>{
  const s=new Expedition({height:()=>2},new SpatialGrid())
  s.phase='ground'
  assert.equal(injuryLevel(s),0)
  s.wound(60)
  assert.equal(injuryLevel(s),.6)
  s.hurt=0
  assert.equal(injuryLevel(s),.6)
  s.receive({id:'med'})
  s.consume('med')
  assert.ok(Math.abs(injuryLevel(s)-.15)<1e-6)
  s.phase='drive'
  assert.ok(injuryLevel(s)>0)
  s.phase='ground';s.team={}
  s.wound(100)
  assert.equal(injuryLevel(s),1)
  s.revive()
  assert.ok(Math.abs(injuryLevel(s)-.65)<1e-6)
  s.phase='lost'
  assert.equal(injuryLevel(s),0)
  s.team=null;s.reset()
  assert.equal(injuryLevel(s),0)
})

test('More drops appear as HP falls on both narrow and wide displays',()=>{
  for(const aspect of [4/3,21/9]){
    const m=injuryMap(aspect),{data}=m.image
    const loss=[.12,.36,.68,.96],counts=loss.map(()=>0)
    for(let i=0;i<data.length;i+=4){
      if(data[i]<50)continue
      const onset=data[i+1]/data[i]
      for(let j=0;j<loss.length;j++)if(onset<loss[j])counts[j]++
    }
    assert.ok(counts.every((x,i)=>x>(counts[i-1]??0)))
    assert.ok(counts[3]<m.image.width*m.image.height*.12)
    m.dispose()
  }
})

test('Spray starts after a quiet stretch, strikes a slope, and expires with no lingering geometry',()=>{
  const scene=new T.Scene(),land={height:x=>2+.16*x}
  const pool=createParticles(scene,{water:{uniforms:{foamMap:{value:null}}},air:{beam:{},bounce:{}}})
  const spray=createBloodSpray(pool,land)
  const hit={x:0,y:3.4,z:0,object:{y:2},distance:4,weapon:'ak',normal:{x:0,y:0,z:1},direction:{x:0,y:0,z:-1}}
  pool.update(100)
  spray(hit,46)
  pool.update(100.033)
  const {geometry:g}=pool.mesh,{launch,trait,motion}=g.attributes
  let near=0,far=0,marks=0
  for(let i=0;i<g.instanceCount;i++){
    const kind=trait.getX(i)
    if(kind===kinds.blood){
      assert.ok(launch.getW(i)>=100&&launch.getW(i)<100.033)
      assert.ok(Math.abs(trait.getZ(i)-9.8)<.001)
      if(motion.getZ(i)>0)near++
      if(motion.getZ(i)<0)far++
    }else if(kind===kinds.spatter){
      assert.ok(launch.getW(i)>100.1)
      assert.ok(Math.abs(launch.getY(i)-land.height(launch.getX(i))-.014)<.001)
      assert.ok(Math.abs(motion.getX(i)-.16)<.001)
      marks++
    }
  }
  assert.ok(near&&far&&marks&&pool.mesh.visible)
  for(let i=0;i<60;i++)spray(hit,46)
  pool.update(100.1)
  assert.equal(g.instanceCount,launch.count)
  pool.update(111)
  assert.equal(g.instanceCount,0)
  assert.equal(pool.mesh.visible,false)
  spray(hit,46);pool.reset();pool.update(1)
  assert.equal(pool.mesh.visible,false)
})

test('Every visible bead reaches its own ground mark at the right time, including on raised decks',()=>{
  const deck={x:0,z:0,halfX:5,halfZ:5,y:3.1,h:.19,deck:true}
  for(const land of [{height:(x,z)=>2+.13*x-.09*z},{height:()=>1,decks:{nearDecks:()=>[deck]}}]){
    const floor=land.decks?()=>deck.y+deck.h:land.height
    const y=floor(0,0),out=[]
    const spray=createBloodSpray({emit:(...data)=>out.push(data)},land)
    spray({object:{y},x:0,y:y+1.4,z:0,weapon:'scout',normal:{x:0,y:0,z:1},direction:{x:0,y:0,z:-1}},112)
    const falling=out.filter(d=>d[0]===kinds.blood),marks=out.filter(d=>d[0]===kinds.spatter)
    assert.ok(falling.length>30)
    assert.equal(marks.length,falling.length)
    for(const [i,[,x,h,z,vx,vy,vz,t,,color,drag,g,,delay]] of falling.entries()){
      const [,px,py,pz,,,,life,,,,,,start]=marks[i],reach=(1-Math.exp(-drag*t))/drag
      assert.ok(Math.abs(start-delay-t)<1e-6&&life>4)
      assert.ok(Math.hypot(px-x-vx*reach,pz-z-vz*reach)<.001)
      assert.ok(Math.abs(h+vy*reach-.5*g*t*t-floor(px,pz))<.004)
      assert.ok(Math.abs(py-floor(px,pz)-.014)<.001)
      assert.ok(color.r>color.g)
    }
  }
})

test('A closed wall stops droplets and prevents spots on the floor behind it',()=>{
  const wall={x:0,y:2,z:.44,h:4,halfX:6,halfZ:.1},out=[]
  const land={height:()=>2,decks:{near:()=>[wall]}}
  const spray=createBloodSpray({emit:(...v)=>out.push(v)},land)
  spray({object:{y:2},x:0,y:3.3,z:0,weapon:'ak',normal:{x:0,y:0,z:1}},46)
  const marks=out.filter(d=>d[0]===kinds.spatter)
  assert.ok(marks.length>0&&marks.length<out.filter(d=>d[0]===kinds.blood).length)
  assert.ok(marks.every(d=>d[3]<=wall.z-wall.halfZ))
})
