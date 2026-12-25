import assert from 'node:assert/strict'
import test from 'node:test'
import {createLand,posts,playLimit,urbanDistance} from '../src/wild/land.js'
import {Expedition,SpatialGrid,guns,firearms} from '../src/wild/simulation.js'
const land=createLand()
function run(g,seconds,hz=120){for(let i=0;i<seconds*hz;i++)g.step(1/hz)}
function flight(){
  const log=[]
  const g=new Expedition(land,new SpatialGrid(),(key,hit)=>log.push({key,hit}))
  g.log=log
  return g
}
function deployAtWarning(g){
  g.press('Space')
  for(let i=0;i<2400&&!g.warning;i++)g.step(1/240)
  assert.equal(g.warning,true)
  g.press('Space')
}
function landed(){
  const g=flight()
  deployAtWarning(g);run(g,27)
  assert.equal(g.phase,'ground')
  return g
}
test('No automatic deployment. A late or missed pull requires a restart',()=>{
  for(const late of [false,true]){
    const g=flight()
    g.press('Space')
    for(let i=0;i<2400&&g.altitude>7;i++)g.step(1/240)
    assert.equal(g.phase,'fall')
    assert.ok(g.warning&&!g.open)
    if(late)g.press('Space')
    run(g,1)
    assert.equal(g.phase,'failed')
    assert.equal(g.failure,late?'late':'closed')
    assert.equal(g.log.filter(e=>e.key==='warning').length,1)
    g.reset()
    assert.ok(g.phase==='cabin'&&!g.warning&&!g.failure)
  }
})
test('Diving accelerates descent and leaves time to deploy at the warning',()=>{
  const g=flight(),normal=flight()
  g.press('ShiftLeft');g.press('Space');normal.press('Space')
  run(g,3);run(normal,3)
  assert.ok(g.altitude<normal.altitude-20&&g.vy<normal.vy-10)
  while(!g.warning)g.step(1/240)
  run(g,.6);g.press('Space')
  assert.ok(g.phase==='chute'&&!g.warning&&!g.dive)
  run(g,25)
  assert.equal(g.phase,'ground')
})
test('Manual pull remains viable after a delayed response in a full dive',()=>{
  for(const hz of [15,30,60,120,240]){
    const g=flight()
    g.press('ShiftLeft')
    g.press('Space')
    for(let i=0;i<hz*5&&!g.warning;i++)g.step(1/hz)
    assert.ok(g.warning&&g.altitude>140)
    run(g,1.5,hz)
    assert.equal(g.phase,'fall')
    g.press('Space')
    run(g,10,hz)
    assert.equal(g.phase,'ground')
    assert.equal(g.log.filter(e=>e.key==='warning').length,1)
  }
})
test('An early canopy can be released, dived and opened again without moving the helicopter',()=>{
  const g=flight()
  g.press('Space');run(g,1)
  const anchor=[g.exitTime,g.jumpX,g.jumpZ]
  g.press('Space');g.press('KeyA');run(g,2)
  assert.equal(g.open,1);assert.ok(g.brakeL>.9)
  g.keys.clear()
  const position=[g.x,g.y,g.z,g.vy]
  g.press('Space')
  assert.equal(g.phase,'fall');assert.ok(g.cutaway&&!g.open&&!g.brakeL)
  assert.deepEqual([g.x,g.y,g.z,g.vy],position)
  assert.deepEqual([g.exitTime,g.jumpX,g.jumpZ],anchor)
  g.press('ShiftLeft')
  for(let i=0;i<2400&&!g.warning;i++)g.step(1/240)
  assert.ok(g.warning&&g.dive>.9)
  run(g,.6)
  g.press('Space')
  assert.ok(!g.cutaway&&!g.warning)
  run(g,32)
  assert.equal(g.phase,'ground')
})
test('Releasing below the warning altitude rearms it, even during inflation',()=>{
  const g=flight()
  deployAtWarning(g)
  run(g,.32)
  assert.ok(g.open>0&&g.open<1)
  g.press('Space')
  assert.ok(g.warning&&!g.open)
  assert.equal(g.log.filter(e=>e.key==='warning').length,2)
  g.press('Space');run(g,.36)
  g.press('Space');run(g,.2)
  assert.equal(g.phase,'fall')
  assert.ok(g.warning)
  g.press('Space');run(g,25)
  assert.equal(g.phase,'ground')
  g.reset()
  assert.ok(!g.cutaway&&!g.releaseOpen&&!g.warning)
})
test('All settlements have level streets, clear of procedural trees',()=>{
  for(const [x,z,h] of [[-130,-146,5],[155,-85,19],[158,207,19]]){
    assert.equal(land.height(x,z),h)
    assert.ok(urbanDistance(x,z)<0&&!land.allowTree(x,z))
  }
})
test('A flight waits for the user, then transitions through freefall, canopy and a stable landing',()=>{
  const g=flight()
  run(g,40)
  assert.equal(g.phase,'cabin')
  assert.equal(g.weapon,'knife')
  for(const key of ['KeyB','Digit2','KeyR'])g.press(key)
  assert.equal(g.weapon,'knife')
  g.press('Space')
  run(g,3);assert.equal(g.phase,'fall');assert.ok(g.vy< -15)
  while(!g.warning)g.step(1/240)
  assert.equal(g.phase,'fall');g.press('Space');run(g,1.4);assert.equal(g.phase,'chute');assert.equal(g.open,1)
  run(g,14);assert.equal(g.phase,'ground');assert.equal(g.open,0)
  assert.ok(Math.abs(g.y-1.68-land.height(g.x,g.z))<.02)
  assert.deepEqual(g.log.slice(0,4).map(x=>x.key),['fall','warning','chute','ground'])
  const z=g.z
  g.press('KeyW');run(g,1.5)
  assert.ok(g.z<z-5)
  g.press('Space');run(g,.3);assert.equal(g.grounded,false)
  run(g,.7);assert.equal(g.grounded,true)
})
test('A manually opened chute changes the reachable landing area, steering and braking matter',()=>{
  function travel(key){
    const g=flight()
    g.press('Space');run(g,1.7);g.press('Space')
    assert.equal(g.phase,'chute');assert.ok(g.altitude>160)
    g.press(key);run(g,4)
    const x=g.x,z=g.z
    g.keys.clear();run(g,44)
    assert.equal(g.phase,'ground')
    return {x,z}
  }
  assert.ok(travel('KeyA').x<travel('KeyD').x-30)
  assert.ok(travel('KeyW').z<travel('KeyS').z-27)
})
test('Chute controls pull the correct brake, release, and reset',()=>{
  const g=flight()
  g.press('Space');run(g,1.6);g.press('Space');run(g,1.5)
  for(const [key,l,r] of [['KeyA',1,0],['KeyD',0,1],['KeyS',.74,.74],['KeyW',0,0]]){
    g.press(key);run(g,.8)
    assert.ok(Math.abs(g.brakeL-l)<.004&&Math.abs(g.brakeR-r)<.004)
    g.keys.delete(key)
  }
  g.look(-130,0,1);run(g,.08);assert.ok(g.brakeL>g.brakeR)
  g.reset()
  assert.equal(g.brakeL+g.brakeR,0)
})

test('Inspection keeps the magazine and gives way to sights, fire, reload and switching',()=>{
  const g=flight()
  g.press('KeyF');run(g,1);assert.equal(g.inspect,0)
  deployAtWarning(g);run(g,27)
  for(const w of firearms){
    g.receive({id:w,count:guns[w].cap})
    g.receive({id:'ammo',count:1})
    run(g,1.6)
    assert.ok(g.inspect>.99)
    assert.equal(g.ammo[w],guns[w].cap)
    g.ads=true;run(g,.5);assert.ok(g.aim>.99&&g.inspect<.001)
    g.ads=false;run(g,.87);assert.ok(g.inspect>.99)
    g.tap=true;run(g,.025)
    assert.equal(g.inspect,0);assert.equal(g.ammo[w],guns[w].cap-1)
    run(g,1.4);g.press('KeyR');run(g,.5)
    assert.ok(g.reload>0&&g.inspect<.001)
    run(g,3)
  }
  g.equip('knife');assert.equal(g.inspect,0)
  g.keys.clear();run(g,1);assert.equal(g.inspect,0)
})

test('Touchdown stays consistent across physics sample rates',()=>{
  const places=[60,90,120,165,240,360].map(hz=>{
    const g=flight();deployAtWarning(g)
    run(g,24,hz)
    assert.equal(g.phase,'ground')
    return g.z
  })
  assert.equal(new Set(places).size,1)
})
test('Two long guns fit alongside a dedicated pistol and a permanent knife',()=>{
  const g=flight()
  deployAtWarning(g);run(g,27)
  assert.equal(g.weapon,'knife')
  assert.ok(firearms.every(id=>!g.ammo[id]))
  assert.equal(g.reserve,0)
  g.press('Digit1');g.press('Digit2');g.press('Digit3');g.cycle(1)
  assert.equal(g.weapon,'knife')
  g.receive({id:'usp',count:7});g.receive({id:'ak',count:19})
  assert.equal(g.receive({id:'mp5',count:11}),null)
  assert.deepEqual(g.slots,['ak','mp5','usp','knife'])
  for(const [index,id] of g.slots.entries()){
    g.press('Digit'+(index+1));assert.equal(g.weapon,id)
  }
  for(const id of g.slots){g.cycle(1);assert.equal(g.weapon,id)}
  g.cycle(1);assert.equal(g.weapon,'ak')
  assert.deepEqual(g.receive({id:'scout',count:2}),{id:'ak',count:19})
  g.equip('ak');assert.equal(g.weapon,'scout')
  assert.equal(g.ammo.ak,0)
  assert.equal(g.ammo.usp,7)
  g.equip('knife')
  assert.deepEqual(g.receive({id:'shotgun',count:4}),{id:'mp5',count:11})
  assert.deepEqual(g.slots,['scout','shotgun','usp','knife'])
  assert.equal(g.ammo.scout,2)
})
test('All firearm types can reload one round from the same generic ammo item',()=>{
  const g=flight()
  deployAtWarning(g);run(g,27)
  for(const id of firearms){
    g.receive({id,count:guns[id].cap});run(g,.6)
    g.trigger=g.tap=true;run(g,.43);g.trigger=false
    const used=guns[id].cap-g.ammo[id]
    if(guns[id].semi)assert.equal(used,1)
    else assert.ok(used>=4)
    g.press('KeyR');assert.equal(g.reload,-1)
    g.receive({id:'ammo',count:1})
    g.press('KeyR');run(g,3.3)
    assert.equal(g.ammo[id],guns[id].cap-used+1)
    assert.equal(g.reserve,0);assert.equal(g.reload,-1)
  }
  g.reset();assert.equal(g.phase,'cabin')
  assert.equal(g.weapon,'knife');assert.equal(g.keys.size,0)
})
test('The map folds away on jumping. Checking it on foot leaves the player vulnerable',()=>{
  const g=flight();g.press('KeyM');run(g,.9)
  assert.equal(g.mapProgress,1);deployAtWarning(g);run(g,19)
  assert.equal(g.mapProgress,0);g.press('KeyM');run(g,1)
  g.tap=true;g.wound(12);run(g,.3)
  assert.ok(g.fireAge>1);assert.equal(g.health,88)
  g.wound(99);assert.equal(g.phase,'failed');assert.equal(g.failure,'infected')
})
test('Knife impacts keep their timing and obstruction but can never generate boards from bark',()=>{
  const g=flight();deployAtWarning(g);run(g,25)
  g.ballistics=()=>({surface:'bark',distance:1.41})
  g.infected={actors:[],step(){},trace(a,b,d){assert.equal(d,1.41);return null}}
  const hits=()=>g.log.filter(e=>e.key==='strike'&&e.hit?.surface==='bark').length
  g.stab=true;run(g,.18);assert.equal(hits(),0)
  run(g,.05);assert.equal(hits(),1)
  g.trigger=true;run(g,1.39);assert.ok(hits()>=3);assert.equal(g.pack.wood,0)
})
test('Barricades use timber, resist attacks, break, and never refill stashed items',()=>{
  const g=flight();deployAtWarning(g);run(g,25)
  const door={boards:0,integrity:60,toggle(){return this.open=true},barricade(n){this.visible=n}}
  const hut={name:'Hut',doors:[door]}
  g.shelters={inside:()=>hut};g.supplies={focus:()=>door}
  g.press('KeyB');assert.equal(g.base,hut)
  g.receive({id:'wood',count:3})
  g.press('KeyG');assert.equal(door.integrity,130);assert.equal(door.visible,1)
  g.press('Tab');g.press('Digit8');assert.equal(hut.stash.pack.wood,1)
  g.press('ShiftLeft');g.press('Digit8')
  assert.equal(hut.stash.pack.wood,0);assert.equal(g.pack.wood,2);g.clear()
  assert.equal(g.breach(door,80),false);assert.equal(door.visible,0)
  assert.equal(g.breach(door,55),true);assert.ok(door.open)
})
test('Trees and solid cover stop player movement and receive shots across spatial grid seams',()=>{
  const space=new SpatialGrid(),p={x:7.98,z:0,y:2}
  space.add({x:8.29,z:0,r:.25,h:2.4,y:0})
  space.slide(p,0)
  assert.ok(p.x<7.9)
  const hit=space.trace({height:()=>0},p,{x:1,y:0,z:0})
  assert.equal(hit.surface,'bark')
  assert.ok(hit.distance<.5)
  const splash=space.trace({height:()=>-6},p,{x:0,y:-1,z:0})
  assert.equal(splash.surface,'water')
})
test('Camp clearings admit walking and terrain is continuous and finite across the play area',()=>{
  for(const {x,z} of posts){
    assert.equal(land.allowTree(x,z,.4),false)
    assert.ok(Math.abs(land.height(x-6,z-6)-land.height(x+6,z+6))<.1)
  }
  for(let x=-800;x<800;x+=4)for(let z=-800;z<800;z+=4){
    const h=land.height(x,z)
    assert.ok(Number.isFinite(h))
    assert.ok(Math.abs(h-land.height(x+.0001,z))<.001)
  }
})
test('Player can surface in the ocean and cannot leave the modeled area',()=>{
  const g=flight()
  Object.assign(g,{phase:'ground',grounded:true,x:-315,z:-278,y:1})
  run(g,1)
  assert.ok(g.swimming&&g.y>.44)
  g.x=playLimit-1;g.press('KeyD');run(g,2)
  assert.ok(g.edge&&g.x<=playLimit)
})

test('A tap on F shows the knife from both sides, and anything else cuts it short',()=>{
  const g=landed()
  g.equip('knife');run(g,1)
  const tap=()=>{g.press('KeyF');run(g,.05);g.keys.delete('KeyF')}
  tap();run(g,1.2);assert.ok(g.inspect>.99,'it stays up after the key is let go')
  run(g,1.6);assert.ok(g.inspect>.99&&g.inspectAge>2.5,'long enough to see the second side')
  run(g,1.8);assert.ok(g.inspect<.01);assert.equal(g.inspectAge,0,'and goes back by itself')
  g.press('KeyF');run(g,6);assert.ok(g.inspect>.99,'holding F keeps it there');g.keys.delete('KeyF');run(g,1.5);assert.ok(g.inspect<.01)
  tap();run(g,1);g.trigger=true;run(g,.03);g.trigger=false;assert.ok(g.fireAge<.1,'a slash comes at once')
  run(g,.14);assert.ok(g.inspect<.06,'the hand is back in time for the hit');run(g,1);assert.equal(g.inspect<.01,true,'and the look does not start again')
  tap();run(g,.6);g.press('KeyW');g.press('ShiftLeft');run(g,.4);assert.ok(g.inspect<.01,'running puts it away');g.keys.clear()
})
