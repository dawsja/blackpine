import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Vector3} from 'three'
import {Expedition,SpatialGrid,squad,valley,startData} from './helpers/coop-squad.mjs'
import {createWildlife,cutTime} from '../src/wild/wildlife.js'
import {readAnimals} from '../src/wild/animal-model.js'
import {fallTime,newPose,poseAnimal} from '../src/wild/animal-motion.js'
import {kinds} from '../src/wild/particles.js'
import {snapshot,restore} from '../src/wild/run-save.js'
import {createControls} from '../src/wild/bindings.js'
import {goods} from '../src/wild/inventory.js'

const models=await readAnimals(readFileSync(new URL('../src/wild/models/wildlife.bin',import.meta.url)))
const spawn=deer=>({deer,homeX:0,homeZ:0})
const flat={height:()=>2}
function field(deer=true){
  const events=[],blood=[],s=new Expedition(flat,new SpatialGrid(),k=>events.push(k))
  const herd=s.wildlife=createWildlife(s,{models,sites:[spawn(deer)],particles:{emit(k,...args){blood.push([k,...args])}}})
  const a=herd.actors[0]
  a.yaw=a.heading=a.phase=0
  Object.assign(s,{phase:'ground',x:0,z:1.2,y:3.68,yaw:0,pitch:-.925,grounded:true})
  const hit={object:a,x:0,y:a.y+(deer?.81:.13),z:.07,weapon:'scout',
    normal:new Vector3(0,0,1),direction:new Vector3(0,0,-1),rest:new Vector3(0,deer?.81:.13,.07)}
  const kill=()=>{herd.damage(hit,120);herd.step(1.3)}
  return {a,s,herd,events,blood,hit,kill,c:createControls()}
}
const far=[{x:67,z:50}]
for(const deer of [true,false]){
  const name=deer?'Buck':'Cottontail'
  test(name+' has an independently posed stride, a faster escape gait and a settled fall',()=>{
    const {a,herd,hit,events}=field(deer)
    const pose=()=>poseAnimal(a,flat,2,newPose())
    a.walk=6
    herd.step(.9,far)
    assert.ok(a.x<-.4&&a.speed>0&&a.speed<1.1)
    a.phase=.12
    const walk=pose()
    herd.noise(a.x+1,a.z)
    herd.step(.8,far)
    assert.ok(a.speed>(deer?7:4))
    a.phase=.48
    const leap=pose()
    assert.notDeepEqual(leap.joints[8].elements,walk.joints[8].elements)
    assert.notDeepEqual(leap.joints[16].elements,walk.joints[16].elements)
    if(!deer)assert.ok(new Vector3(0,.1,0).applyMatrix4(leap.joints[0]).applyMatrix4(leap.world).y>2.22)
    assert.ok(events.filter(e=>e==='gameStep').length>=2,'audible foot contacts')
    if(!deer){
      const left=new Vector3(.02,.012,.061).applyMatrix4(leap.joints[16])
      const right=new Vector3(.02,.012,-.061).applyMatrix4(leap.joints[20])
      assert.ok(Math.abs(left.y-right.y)>.02,'independent ankle extension')
    }
    const x=a.x
    assert.ok(herd.damage(hit,120))
    const struck=pose()
    herd.step(fallTime(a)*.5)
    assert.equal(herd.reachable(a,field().s),false)
    assert.ok(a.x<x)
    const falling=pose()
    herd.step(1)
    const down=pose()
    assert.notDeepEqual(struck.joints[0],falling.joints[0])
    assert.notDeepEqual(down.joints[0],falling.joints[0])
    herd.step(1.5)
    assert.deepEqual(poseAnimal(a,flat,90,newPose()),down)
    assert.equal(events.filter(e=>e==='gameFall').length,1)
    assert.equal(herd.damage(hit,120),false)
  })
  test(name+' gets a lasting wound, directional blood and marks, with no reward for a partial cut',()=>{
    const {a,s,herd,blood,kill,c}=field(deer)
    const id=deer?'venison':'rabbit',n=deer?3:1
    kill()
    assert.ok(a.wound)
    assert.ok(blood.some(p=>p[0]===kinds.blood&&p[6]>0))
    assert.ok(blood.some(p=>p[0]===kinds.blood&&p[6]<0))
    assert.ok(blood.some(p=>p[0]===kinds.spatter&&Math.abs(p[2]-2.014)<.001))
    assert.match(herd.prompt(),/Hold to skin/)
    s.receive({id:'scout',count:2})
    c.press(s,'KeyE');s.step(.6)
    assert.equal(s.weapon,'knife')
    assert.match(herd.prompt(),/Skinning.+%/)
    c.release(s,'KeyE');s.step(.1)
    assert.ok(!a.taken&&!s.skinning&&!s.pack[id])
    c.press(s,'KeyE');s.step(cutTime(a)+.11);c.release(s,'KeyE')
    assert.ok(a.taken&&!s.skinning)
    assert.equal(s.pack[id],n)
    for(const item of Object.keys(goods))if(item!==id)assert.equal(s.bag.count(item),0)
    assert.equal(herd.claim(a,s,a.life),false)
    assert.equal(herd.use(),false)
    s.hunger=16;c.tap(s,'Digit6')
    assert.equal(s.hunger,16+goods[id].nutrition)
    assert.equal(s.bag.count(id),n-1)
  })
}
test('Animated flesh is hit by the gun ray, but only in front of cover. A wounded deer flees',()=>{
  const {s,a,herd,blood}=field()
  s.z=6;s.pitch=Math.atan2(-.864,6)
  s.receive({id:'usp',count:7})
  s.ballistics=()=>({distance:3})
  s.attack();assert.equal(a.health,90)
  s.ballistics=()=>null
  s.attack();assert.equal(a.health,49)
  assert.ok(a.wound&&a.alert>0)
  herd.step(1)
  assert.ok(a.speed>5)
  assert.ok(blood.some(p=>p[0]===kinds.spatter&&p[7]>=26),'trail persists after the shot')
  assert.equal(s.kills,0)
})
test('An airborne cottontail can be hit above the resting silhouette',()=>{
  const {herd,a}=field(false)
  const from=new Vector3(0,2.31,2),axis=new Vector3(0,0,-1)
  assert.equal(herd.trace(from,axis,10),null)
  Object.assign(a,{phase:.49,speed:4.59})
  assert.equal(herd.trace(from,axis,10)?.object,a)
  assert.equal(herd.trace(from,axis,.7),null)
})
test('A standing player can slash, stab or chop a rabbit during a chase',()=>{
  for(const tool of ['knife','stab','axe','hatchet']){
    const {a,s,c,events}=field(false)
    if(tool==='axe'||tool==='hatchet'){
      s.bag.add(tool,1);s.readyAxe(tool);s.draw=1
      assert.equal(s.axe,tool)
    }
    Object.assign(a,{speed:4.59,phase:.45,alert:1.9,yaw:-Math.PI/2,away:-Math.PI/2})
    Object.assign(s,{vz:-7.45,sprint:1,move:1})
    c.press(s,'KeyW');c.press(s,'ShiftLeft')
    c.tap(s,tool==='stab'?'Mouse2':'Mouse0')
    s.step(.3)
    assert.ok(!a.alive&&a.wound,tool)
    assert.equal(events.filter(e=>e==='gameHit').length,1)
  }
})
test('A rabbit must be within the blade arc and reach with a clear path to its body',()=>{
  const {a,s}=field(false)
  s.z=2.2;s.pitch=-.62;s.attack()
  assert.ok(a.alive,'too far')
  s.z=1.2;s.pitch=0;s.attack()
  assert.ok(a.alive,'looking straight ahead')
  s.pitch=-.92;s.yaw=Math.PI;s.attack()
  assert.ok(a.alive,'facing away')
  s.yaw=.18
  const wall={x:0,y:2,z:.55,halfX:1,halfZ:.1,h:2}
  s.space.add(wall);s.attack()
  assert.ok(a.alive,'wall blocks the swing')
  s.space.remove(wall)
  s.ballistics=(_,axis)=>Math.abs(axis.x)<.05?{distance:.9}:null
  s.attack()
  assert.ok(a.alive,'cover on the swept path, even when the centerline is clear')
  s.ballistics=()=>null
  s.receive({id:'usp',count:7});s.attack()
  assert.ok(a.alive,'a bullet still needs a direct hit')
  s.equip('knife');s.attack()
  assert.ok(!a.alive&&a.wound)
})
test('Rabbits finish their last hop, rest between short walks and stay still at a distance',()=>{
  const {a,herd,events}=field(false)
  herd.step(60,far)
  assert.deepEqual([a.x,a.z,a.alert,a.speed],[0,0,0,0])
  assert.ok(!events.includes('gameStep'))
  a.pause=0
  const nearby=[{x:23,z:0}]
  herd.step(.5,nearby)
  assert.ok(a.speed>0&&a.speed<1&&!a.alert)
  herd.step(2,nearby)
  assert.equal(a.speed,0)
  const at=[a.x,a.z]
  herd.step(2,nearby)
  assert.deepEqual([a.x,a.z],at)
  herd.noise(a.x+20,a.z,10);assert.equal(a.alert,0)
  herd.noise(a.x+20,a.z);herd.step(.9,far)
  assert.ok(a.speed>4&&a.x<at[0])
  herd.step(2,far)
  assert.deepEqual([a.alert,a.speed,a.phase],[0,0,0])
  herd.noise(a.x+1,a.z);herd.step(.5,far)
  assert.ok(a.speed>3)
  herd.step(.1,[{x:220,z:0}])
  assert.deepEqual([a.alert,a.speed,a.phase],[0,0,0])
})
test('Rabbits can see a player ahead, hear movement behind and sense a close approach',()=>{
  const {a,s,herd}=field(false)
  const wall={x:-4,y:2,z:0,halfX:.1,halfZ:2,h:2.4}
  s.space.add(wall)
  const ahead={x:-8,z:0,y:3.68}
  herd.step(.5,[ahead])
  assert.equal(a.alert,0,'a quiet player behind cover')
  s.space.remove(wall)
  herd.step(.5,[{...ahead,crouch:1}])
  assert.equal(a.alert,0,'crouching reduces visibility')
  herd.step(.5,[ahead])
  assert.ok(a.alert>0,'unobstructed view')
  for(const stimulus of [{x:2},{x:5,move:1},{x:13,sprint:1},{x:16,vehicle:{speed:8}}]){
    const {a,herd}=field(false)
    herd.step(.5,[{x:5,z:0}])
    assert.equal(a.alert,0,'quiet and behind')
    herd.step(.6,[{z:0,...stimulus},...far])
    assert.ok(a.alert>0&&a.speed>3&&a.x<0)
  }
})
test('A full bag, turning away, a pause or walking away preserve the food',()=>{
  const {a,s,herd,kill}=field()
  kill()
  s.bag.add('wood',100)
  assert.match(herd.prompt(),/Make room/)
  s.press('KeyE')
  assert.ok(!s.skinning&&!a.taken)
  s.bag.remove('wood',4)
  s.press('KeyE');s.step(.38);s.clear()
  assert.ok(!s.skinning&&!a.taken)
  s.press('KeyE');s.step(.15);s.pitch=.6;s.step(.27)
  assert.ok(!s.skinning&&!a.taken)
  s.pitch=-.95;s.press('KeyE');s.step(.2);s.press('KeyW');s.step(.1)
  assert.ok(!s.skinning&&!a.taken)
})
test('Car contact causes a single impact. A new life requires both the body and its home out of sight',()=>{
  const {a,s,herd,events}=field(false)
  s.vehicle={x:0,y:2,z:0,speed:9,yaw:0}
  herd.step(1)
  assert.equal(events.filter(k=>k==='gameHit').length,1)
  assert.ok(!a.alive)
  a.deadFor=481
  herd.step(.1);assert.equal(a.life,1)
  herd.step(.1,[{x:201,z:0}]);assert.ok(a.alive&&a.life===2&&!a.taken&&!a.wound)
})
test('Wildlife restores from a solo save, including the cut state and food. Older saves start with live animals',()=>{
  const {s,world}=valley()
  s.wildlife=createWildlife(s,{models,sites:[spawn(false)]})
  world.restart(5)
  Object.assign(s,{phase:'ground',grounded:true,x:0,y:3.68,z:1,pitch:-1})
  const a=s.wildlife.actors[0]
  Object.assign(a,{alive:false,health:0,deadFor:9.4,wound:[0,.09,.08,.04],taken:true})
  s.bag.add('rabbit',1)
  const data=JSON.parse(JSON.stringify(snapshot(s)))
  assert.ok(restore(world,data))
  assert.ok(a.taken&&!a.alive&&a.wound)
  assert.equal(s.pack.rabbit,1)
  delete data.wildlife
  assert.ok(restore(world,data))
  assert.ok(a.alive&&!a.taken)
})

test('A guest can sneak up from behind and land a shared axe hit',()=>{
  const {all,run,land,quiet}=squad(2,s=>{
    s.wildlife=createWildlife(s,{models,sites:[spawn(false)]})
  })
  quiet()
  const [host,guest]=all,a=host.s.wildlife.actors[0],s=guest.s
  a.yaw=-Math.PI/2
  land(host,50,50);land(guest,0,1.4)
  s.bag.add('axe',1);s.readyAxe('axe')
  s.crouch=1;s.press('KeyC');s.pitch=-.65
  run(.8)
  assert.equal(a.alert,0)
  createControls().tap(s,'Mouse0');run(.7)
  for(const v of all){
    const rabbit=v.s.wildlife.actors[0]
    assert.ok(!rabbit.alive&&rabbit.wound)
    assert.equal(v.told.filter(e=>e==='gameHit').length,1)
  }
})

test('Four players share motion, a guest kill, and a single reward for simultaneous skinning. Late arrivals see the taken body',()=>{
  const {all,run,land,quiet}=squad(4,s=>{
    s.wildlife=createWildlife(s,{models,sites:[spawn(false)]})
  })
  quiet()
  all.forEach((v,i)=>land(v,30+i*2,26))
  const animals=all.map(v=>v.s.wildlife.actors[0])
  const [a]=animals
  const [host,one,two,three]=all
  Object.assign(a,{walk:4,heading:0,yaw:0})
  run(1.5)
  assert.ok(a.x<-.6)
  for(const guest of animals.slice(1))assert.ok(Math.abs(a.x-guest.x)<.39)
  Object.assign(a,{x:0,z:0,yaw:0,walk:0,speed:0,pause:30,thinking:20})
  land(three,0,3)
  three.s.receive({id:'scout',count:5})
  three.s.pitch=Math.atan2(-1.574,3)
  run(.8)
  const old=host.team.hunt.report(three.s)
  three.s.attack()
  run(1.2)
  for(const v of all){
    const b=v.s.wildlife.actors[0]
    assert.ok(!b.alive&&b.wound&&b.deadFor>.8)
    assert.equal(v.told.filter(k=>k==='gameHit').length,1)
    assert.equal(v.s.kills,0)
  }
  two.team.hunt.receive(old)
  assert.equal(animals[2].alive,false)
  for(const [i,v] of [one,two].entries()){
    land(v,0,i?-1:1)
    v.s.yaw=i?Math.PI:0;v.s.pitch=-1
  }
  run(.5)
  one.s.press('KeyE');two.s.press('KeyE')
  run(.57)
  assert.ok(host.team.crew[1].skinTime>.1&&host.team.crew[2].skinTime>.1)
  run(2)
  assert.deepEqual(animals.map(a=>a.taken),[true,true,true,true])
  assert.ok(three.heard.includes('dressGame'),'nearby player hears the knife')
  assert.ok(!host.heard.includes('dressGame'),'distant player hears no knife')
  assert.equal(all.reduce((n,{s})=>n+s.bag.count('rabbit'),0),1)
  assert.equal(one.s.pack.rabbit,1)
  assert.equal(startData(host.s,{late:true}).valley.wildlife[0][9],1)
  one.team.hunt.inbox.wildFood([0,1,true],0)
  assert.equal(one.s.pack.rabbit,1)
})

test('Solid walls stop both approaches and skinning. A shot passing over the rack misses flesh',()=>{
  const {s,a,herd,kill}=field()
  assert.equal(herd.trace(new Vector3(-.62,3.47,3),new Vector3(0,0,-1),5),null)
  s.space.add({x:0,y:2,z:.56,halfX:1.5,halfZ:.095,h:2.3})
  kill()
  assert.ok(!herd.reachable(a,s)&&!herd.use())
})
test('Dressing while hurt stops safely and clicking meat eats from the intended stack',()=>{
  const {s,kill}=field()
  kill();s.press('KeyE');s.step(.71)
  assert.ok(s.skinning)
  s.wound(10);s.step(.15)
  assert.equal(s.skinning,null)
  assert.equal(s.bag.count('venison'),0)
  s.bag.add('venison',4);s.bag.add('rabbit',1);s.hunger=0
  s.consume('venison',0)
  assert.equal(s.bag.cells[0].count,2)
  assert.equal(s.bag.cells[1].count,1)
  assert.equal(s.hunger,45)
  s.consume('food')
  assert.equal(s.hunger,80)
  assert.equal(s.bag.count('rabbit'),0)
})
