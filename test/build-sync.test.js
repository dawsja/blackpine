import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,MeshStandardMaterial,PerspectiveCamera,Scene,Vector3} from 'three'
import {squad,valley,writePlayer,readPlayer,createView,createTeam} from './helpers/coop-squad.mjs'
import {createBuilding} from '../src/wild/building.js'
import {cost,piece} from '../src/wild/build-grid.js'
import {createHarvest} from '../src/wild/harvest.js'
import {snapshot,squadSnapshot,restore} from '../src/wild/run-save.js'
import {createRig} from '../src/wild/survivor-rig.js'
import {createSurvivors} from '../src/wild/survivors.js'
import {bones as H} from '../src/wild/survivor-frame.js'

const copy=x=>JSON.parse(JSON.stringify(x))
function site(s){
  const tree={x:26,y:2,z:30,h:13,r:.25,treeId:0,surface:'bark'}
  const wreck={x:26,y:2,z:36,h:1.1,halfX:1,halfZ:2,wreckId:0,yield:2}
  s.forest={trunks:[tree]};s.space.wrecks=[wreck]
  s.space.add(tree);s.space.add(wreck)
  s.harvest=createHarvest(s);s.build=createBuilding(s)
}
function crew(){
  const group=squad(4)
  group.all.forEach((v,i)=>{site(v.s);group.land(v,28.6,30+i)})
  group.quiet();group.run(.5)
  return {...group,players:group.all.map(v=>v.s)}
}
function construct(s,kind,q=0,y=3){
  const plan=piece(kind,10,y,10,q)
  assert.ok(s.build.place(plan),s.message)
  const placed=s.build.pieces.get(plan.id),count=cost(kind,1).wood
  s.bag.add('wood',count)
  for(let i=0;i<count;i++)assert.ok(s.build.feed(placed),s.message)
  assert.ok(placed.built)
  return placed
}

test('A host checkpoint reopens a built base in a new lobby, separate from the solo run',()=>{
  const {players,all,run,net}=crew(),[a,b]=players
  construct(a,'foundation')
  const box=construct(a,'bench')
  box.stash.store.add('hardware',14);a.base=box
  b.bag.set('metal',3);b.logs=2
  run(.6)
  b.x-=4
  run(.35)
  const saved=copy(squadSnapshot(a))
  assert.equal(snapshot(a),null);assert.equal(squadSnapshot(b),null)
  a.team.close()
  assert.ok(restore(all[0].world,saved))
  const session=net.list[0]
  const host=createTeam({world:all[0].world,session,resume:saved})
  const welcome=copy(host.start(session.players[1],false))
  assert.equal(welcome.valley.base,box.id)
  assert.equal(welcome.kit.player.logs,2)
  all[1].world.restart(welcome.loot);b.team.enter(welcome)
  assert.ok(Math.abs(b.x-24.6)<.01,'latest position between inventory reports')
  assert.equal(b.bag.count('metal'),3)
  assert.equal(b.base.stash.store.count('hardware'),14)
  assert.equal(host.start(session.players[1],false).kit,null)
})

test('Four builders contribute to one plan, refund the extra plank, and share upgrades, barricades, damage and collapse',()=>{
  const {players,run}=crew(),[a,b,c,d]=players
  const floor=piece('foundation',10,3,10)
  b.build.place(floor);run(.4)
  for(const s of players){
    const p=s.build.pieces.get(floor.id)
    assert.equal(p.built,false)
    s.bag.add('wood',1)
    assert.ok(s.build.feed(p))
  }
  run(.4)
  for(const s of players){
    const p=s.build.pieces.get(floor.id)
    assert.ok(p.built);assert.equal(p.paid.wood,4)
    assert.equal(s.logs+s.bag.count('wood'),0)
  }
  const door=piece('door',10,3,10,2)
  a.build.place(door);a.bag.add('wood',2)
  for(let i=0;i<2;i++)a.build.feed(a.build.pieces.get(door.id))
  run(.4)
  for(const s of [b,c]){s.bag.add('wood',1);s.build.feed(s.build.pieces.get(door.id))}
  run(.4)
  assert.equal(b.pack.wood+c.pack.wood,1)
  d.bag.add('wood',1);d.build.board(d.build.pieces.get(door.id));run(.4)
  for(const s of players)assert.equal(s.build.pieces.get(door.id).door.boards,1)
  // Upgrade using the real reticle and locally paid materials.
  b.build.active=true
  b.yaw=Math.atan2(b.x-door.x,b.z-door.z)
  b.pitch=0
  for(const tier of [2,3]){
    for(const [id,n] of Object.entries(cost('door',tier)))b.bag.add(id,n)
    assert.equal(b.build.focus().id,door.id)
    b.build.press('KeyU');run(.45)
    for(const s of players)assert.equal(s.build.pieces.get(door.id).tier,tier)
  }
  c.build.hit(c.build.pieces.get(door.id),31);run(.4)
  for(const s of players){
    const p=s.build.pieces.get(door.id)
    assert.equal(p.hp,p.maxHp-31);assert.equal(p.door.boards,1)
  }
  d.team.build('demolish',floor.id);run(.6)
  assert.equal(d.bag.count('wood'),4)
  for(const s of players){
    assert.equal(s.build.size,0)
    assert.ok(s.supplies.dropped.some(p=>p.item.id==='wood'))
  }
})

test('One exclusive log pickup, finite wreck, shared cargo, contested locker and final move before release',()=>{
  const {players,all,run}=crew(),[a,b,c,d]=players
  b.bag.add('axe',1)
  b.team.harvest('chop',0,'axe')
  c.team.harvest('chop',0,2)
  run(.32);assert.equal(a.harvest.chops.size,0)
  for(const s of [a,b,c]){
    s.bag.set('axe',1);s.readyAxe()
    s.harvest.strike({surface:'bark',object:s.forest.trunks[0]})
  }
  run(.4)
  assert.equal(d.team.crew[b.team.me].axe,'axe')
  for(const s of players){
    assert.equal(s.harvest.chops.get(0),3);assert.equal(s.harvest.logs.size,3)
    assert.ok(!s.space.near(26,30)?.includes(s.forest.trunks[0]))
  }
  const {id,x,z}=a.harvest.logs.values().next().value
  Object.assign(b,{x:x-1,z:z+1});Object.assign(c,{x:x+1,z:z+1});run(.4)
  for(const s of [b,c])s.team.harvest('take',id,0)
  run(.5)
  assert.equal(b.logs+c.logs,1)
  const carrier=b.logs?b:c,other=b.logs?c:b
  for(const s of players){
    assert.equal(s.harvest.logs.size,2)
    if(s!==carrier)assert.equal(s.team.crew[carrier.team.me].logs,1)
  }
  carrier.harvest.toss()
  const tossed=[...carrier.harvest.logs.keys()].at(-1)
  run(.4)
  for(const s of players)assert.equal(s.harvest.logs.size,3)
  assert.ok(carrier.harvest.logs.get(tossed).launch)
  carrier.team.harvest('take',tossed,0);run(.4)
  assert.equal(carrier.logs,1)
  Object.assign(d,{x:28,z:36,yaw:Math.PI/2})
  run(.4)
  for(let i=0;i<3;i++)d.team.harvest('salvage',0,1)
  run(.4)
  assert.equal(d.bag.count('metal'),2)
  for(const s of players)assert.equal(s.harvest.salvaged.get(0),2)
  for(const [i,s] of [carrier,other].entries()){
    const {x,z,yaw}=s.fleet.cars[4]
    Object.assign(s,{x:x+2.64*Math.sin(yaw)+i*Math.cos(yaw),z:z+2.64*Math.cos(yaw)-i*Math.sin(yaw),yaw})
  }
  run(.4)
  assert.ok(carrier.harvest.use());run(.45)
  assert.equal(carrier.logs,0)
  for(const s of players){
    const store=s.fleet.cars[4].cargo.stash.store
    assert.equal(store.count('log'),1);assert.equal(store.count('wood'),0)
  }
  for(const s of [carrier,other])s.harvest.use()
  run(.4)
  const pair=[carrier,other],owner=pair.find(s=>s.locker()),waiting=pair.find(s=>!s.locker())
  assert.ok(owner&&waiting)
  owner.bag.add('metal',4);owner.transfer('bag',owner.bag.cells.findIndex(c=>c?.id==='metal'))
  owner.keys.delete('Tab');run(.5)
  assert.equal(waiting.locker().store.count('metal'),4)
  for(const s of players){
    const box=s.fleet.cars[4].cargo.stash
    assert.equal(box.store.size,25);assert.equal(box.store.count('metal'),4)
  }
  const data=copy(a.team.start({id:3,late:true},false))
  all[3].world.restart(data.loot);d.team.enter(data)
  assert.equal(d.harvest.felled.size,1);assert.equal(d.harvest.logs.size,2)
  assert.equal(d.harvest.salvaged.get(0),2)
  assert.equal(d.fleet.cars[4].cargo.stash.store.count('metal'),4)
  assert.equal(d.fleet.cars[4].cargo.stash.store.count('log'),1)
})

test('Two survivors cannot take the same stick. A stone axe, its selection and depleted sites survive a checkpoint',()=>{
  const {players,run}=crew(),[host,b,c]=players
  const sites=host.harvest.forage.nearby(45,42,8)
  const [one,two]=sites.filter(p=>p.kind==='stick'),rock=sites.find(p=>p.kind==='rock')
  for(const s of [b,c])Object.assign(s,{x:one.x,z:one.z+1})
  run(.4)
  for(const s of [b,c])s.team.harvest('gather',one.id,'stick')
  run(.4)
  assert.equal(b.pack.stick+c.pack.stick,1)
  const winner=b.pack.stick?b:c
  for(const p of [two,rock]){
    Object.assign(winner,{x:p.x,z:p.z+1})
    run(.35);winner.team.harvest('gather',p.id,p.kind);run(.35)
  }
  winner.press('KeyK');run(.9)
  assert.ok(host.team.views.some(v=>v.id===winner.team.me&&v.crafting&&!v.plans))
  assert.equal(host.team.axeOf(winner.team.me),null)
  winner.press('Enter');winner.press('Enter');run(2.6)
  assert.equal(winner.axe,'axe')
  assert.equal(host.team.axeOf(winner.team.me),'axe')
  for(const s of players)assert.equal(s.harvest.gathered.size,3)
  const saved=copy(squadSnapshot(host))
  assert.equal(saved.harvest.filter(r=>r[0]==='f').length,3)
  const kit=saved.members.find(([,kit])=>kit.player.axe==='axe')[1]
  assert.equal(kit.bag.filter(c=>c?.id==='axe').length,1)
  winner.press('Digit4');run(.4)
  assert.equal(host.team.axeOf(winner.team.me),null)
  assert.equal(host.team.crew[winner.team.me].axe,null)
})

test('Rain accrues once on the host and two simultaneous drinkers cannot both consume the last ration',()=>{
  const {players,run}=crew(),[a,b,c]=players
  const barrel=construct(a,'barrel')
  for(const s of players)s.weather={rain:1}
  a.build.step(25)
  a.weather.rain=0
  run(1.25)
  for(const s of players)assert.equal(s.build.pieces.get(barrel.id).water,.25)
  b.hydration=c.hydration=10
  for(const s of [b,c])s.team.build('drink',barrel.id)
  run(.4)
  assert.equal([b,c].filter(s=>s.hydration>50).length,1)
  for(const s of players)assert.equal(s.build.pieces.get(barrel.id).water,0)
})

test('Shared player-built base, locker, hatch and personal kit are reconstructed for a returning player',()=>{
  const {players,all,run}=crew(),[a,b,c,d]=players
  construct(a,'foundation');construct(a,'door',2)
  const lid=construct(a,'hatch',2,7),rail=construct(a,'ladder'),box=construct(a,'crate')
  run(.4)
  b.team.build('toggle',lid.id,{open:false});run(.4)
  for(const s of players){
    const hatch=s.build.pieces.get(lid.id)
    assert.ok(hatch.open);assert.equal(hatch.solids.length,4)
  }
  Object.assign(b,{x:30.2,z:31.1});run(.4);b.claim()
  b.keys.add('Tab');run(.4)
  b.locker().store.add('hardware',18);run(.4)
  for(const s of players){
    assert.equal(s.base?.id,box.id);assert.equal(s.base.stash.store.count('hardware'),18)
  }
  d.logs=2;d.bag.add('metal',3)
  c.build.climb(rail.id);run(.45)
  assert.ok(a.team.crew[c.team.me].climbing)
  const data=copy(a.team.start({id:3,late:true},true))
  all[3].world.restart(data.loot);d.team.enter(data)
  assert.equal(d.logs,2);assert.equal(d.bag.count('metal'),3)
  assert.equal(d.base.id,box.id);assert.equal(d.base.stash.store.count('hardware'),18)
  assert.ok(d.team.using(d.base));assert.equal(d.build.pieces.get(lid.id).solids.length,4)
  assert.ok(d.build.pieces.get(rail.id).built)
})

test('Single-player checkpoint restores harvest, vehicle capacity, custom stashes, hinge state, partial plans and a mid-climb pose',()=>{
  const {s,world}=valley()
  site(s);Object.assign(s,{x:28.6,z:31,y:3.68,grounded:true,phase:'ground'})
  for(const a of s.infected.actors)a.alive=false
  s.bag.add('axe',1);s.readyAxe()
  for(let i=0;i<3;i++)s.harvest.strike({surface:'bark',object:s.forest.trunks[0]})
  s.z=33
  assert.ok(s.harvest.action('salvage',0,1))
  construct(s,'foundation')
  const door=construct(s,'door',2),rail=construct(s,'ladder'),hatch=construct(s,'hatch',2,7),crate=construct(s,'crate')
  assert.ok(s.build.action('toggle',door.id,{open:false}))
  assert.ok(s.build.action('toggle',hatch.id,{open:false}))
  s.base=crate;crate.stash.store.add('hardware',9)
  const plan=piece('wall',10,7,10)
  assert.ok(s.build.place(plan))
  s.bag.add('wood',1);s.build.feed(s.build.pieces.get(plan.id))
  for(const i of [0,4,5]){
    const store=s.fleet.cars[i].cargo.stash.store
    store.add('metal',4);store.add('log',1);store.add('wood',3)
  }
  s.bag.add('log',1)
  Object.assign(s,{x:31.5,z:30.48,y:rail.y+1.68+1.07})
  assert.ok(s.build.climb(rail.id))
  s.yaw=.63
  const save=copy(snapshot(s))
  assert.ok(restore(world,save))
  assert.equal(s.base.id,crate.id)
  assert.equal(s.axe,'axe')
  assert.equal(s.pack.log,1)
  assert.equal(s.base.stash.store.count('hardware'),9)
  assert.equal(s.ladder.id,rail.id);assert.ok(Math.abs(s.ladder.height-1.07)<1e-6)
  assert.equal(s.yaw,.63)
  assert.equal(s.build.pieces.get(hatch.id).solids.length,4)
  assert.equal(s.build.pieces.get(door.id).door.open,true)
  assert.equal(s.build.pieces.get(plan.id).paid.wood,1)
  assert.equal(s.harvest.felled.size,1);assert.equal(s.harvest.salvaged.get(0),1);assert.equal(s.harvest.logs.size,3)
  for(const [i,n] of [[0,10],[4,25],[5,15]]){
    const {store}=s.fleet.cars[i].cargo.stash
    assert.equal(store.size,n);assert.equal(store.count('metal'),4)
    assert.equal(store.count('log'),1);assert.equal(store.count('wood'),3)
    assert.equal(store.add('metal',n*4),12)
  }
  s.ladder=null;s.logs=2
  assert.ok(restore(world,copy(snapshot(s))));assert.equal(s.logs,2)
  for(const key of ['cargo','harvest','build','ladder'])delete save[key]
  delete save.player.logs;save.base=null
  assert.ok(restore(world,save))
  assert.equal(s.build.size,0);assert.equal(s.harvest.felled.size,0)
  assert.equal(s.logs,0);assert.equal(s.ladder,null)
  assert.equal(s.fleet.cars[4].cargo.stash.store.count('metal'),0)
})

test('The original 82-byte report carries shoulder count, cardinal rail orientation and stable alternating contacts',()=>{
  const {s}=valley()
  Object.assign(s,{phase:'ground',x:8,z:11,y:3.68,grounded:true,logs:2,weapon:'ak',yaw:3.2})
  const v=createView({id:1,name:'Birch'},{delay:0})
  const bytes=writePlayer(s,1,100)
  assert.equal(bytes.length,82);v.receive(bytes,.1);v.update(.1,.1)
  assert.equal(v.logs,2)
  for(const look of ['male','female']){
    const rig=createRig(look)
    rig.pose(v,{land:s.land,time:0})
    assert.equal(rig.gun.out,0);assert.equal(rig.timber.second,1)
    assert.ok(rig.P[H.handR].x<rig.timber.p.x)
    rig.reset()
    let contact
    for(let i=0;i<60;i++){
      const height=.21+i*.04
      Object.assign(s,{logs:0,grounded:false,y:2.1+1.68+height,ladder:{height,yaw:Math.PI/2}})
      const p=readPlayer(writePlayer(s,1,i))
      assert.equal(p.climbing,true);assert.equal(p.ladderYaw,Math.PI/2)
      rig.pose(p,{time:i/60,land:s.land})
      assert.ok(rig.matrices.every(Number.isFinite));assert.equal(rig.mode,'climb')
      const hand=rig.P[H.handR].clone().applyMatrix4(rig.W)
      if(i===0)contact=hand
      if(i<7)assert.ok(contact.distanceTo(hand)<.001)
      if(i===15)assert.ok(Math.abs(hand.y-contact.y-.6)<.005)
    }
  }
})

test('Remote timber follows the shoulder, uses the world material and vanishes when dropped',t=>{
  // Match the fixture's no-op canvas for the asynchronously loaded cloth.
  const old=document.createElementNS
  document.createElementNS=()=>({addEventListener(){},removeEventListener(){}})
  t.after(()=>{if(old)document.createElementNS=old;else delete document.createElementNS})
  const {s}=valley(),scene=new Scene(),camera=new PerspectiveCamera(),mat=new MeshStandardMaterial()
  const survivors=createSurvivors(scene,s.land,{mat})
  Object.assign(s,{x:0,z:0,y:3.68,phase:'ground',grounded:true,logs:2,yaw:0})
  camera.position.set(1,3.68,3)
  const view={...readPlayer(writePlayer(s,1,100)),look:'male',name:'Rook'}
  const update=time=>{survivors.update([view],camera,time,'high');scene.updateMatrixWorld(true)}
  update(.1)
  const group=scene.getObjectByName('Teammate shoulder logs')
  assert.ok(group.visible);assert.equal(group.children.length,2)
  for(const log of group.children){
    const b=new Box3().setFromObject(log),center=b.getCenter(new Vector3())
    assert.equal(log.material,mat);assert.ok(log.visible)
    assert.ok(b.max.z-b.min.z>1.8);assert.ok(center.x>.2&&center.x<.6)
    assert.ok(center.y>view.y-.22&&center.y<view.y+.22)
  }
  view.logs=1
  for(let i=1;i<=20;i++)update(.1+i/60)
  assert.ok(group.visible);assert.equal(group.children[1].visible,false)
  view.logs=0
  for(let i=21;i<=60;i++)update(.1+i/60)
  assert.equal(group.visible,false)
})
