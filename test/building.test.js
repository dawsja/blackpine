import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {clearing} from './helpers/construction.mjs'
import {catalog,kinds,piece,stability,snap,obstruction,key,edgeKey,cost,directions} from '../src/wild/build-grid.js'
import {floorAt,passage} from '../src/wild/footing.js'
import {navigation,breachTarget} from '../src/wild/infected-nav.js'
import {createInfected} from '../src/wild/infected.js'
import {createControls} from '../src/wild/bindings.js'
import {builderHint} from '../src/wild/build-hud.js'

test('Both sides of every edge share a slot, ladder faces do not, and a gate reserves two edges',()=>{
  for(let q=0;q<4;q++){
    const [a,c]=directions[q],other=(q+2)%4
    const wall=piece('wall',-3,6,8,q),neighbor=piece('door',-3+a,6,8+c,other)
    assert.equal(wall.id,neighbor.id);assert.equal(wall.x,neighbor.x);assert.equal(wall.z,neighbor.z)
    assert.equal(wall.id,edgeKey(-3,6,8,q))
    assert.notEqual(piece('ladder',-3,6,8,other).id,piece('ladder',-3+a,6,8+c,q).id)
    const gate=piece('gate',-3,6,8,q)
    assert.deepEqual(gate.keys,[wall.id,edgeKey(-3+c,6,8-a,q)])
  }
  for(const k of kinds)for(let t=1;t<=3;t++){
    assert.ok(catalog[k]);assert.ok(Object.values(cost(k,t)).every(n=>Number.isInteger(n)&&n>0))
  }
  const {b,make}=clearing()
  const gate=make('gate')
  assert.equal(b.slots.size,2)
  assert.ok(!b.place(piece('wall',1,3,0)))
  assert.ok(b.action('toggle',gate.id,{open:false}))
  assert.equal(gate.solids.length,2)
  b.damage(gate,500);assert.equal(b.slots.size,0)
})

test('A terrain ray, a .7 m terrace and an exact wall socket drive the selector and free build plan',()=>{
  const {s,b,make,tick}=clearing(),c=createControls()
  s.pitch=-Math.atan2(1.68,4.1)
  const tap=k=>c.tap(s,k)
  tap('KeyV');b.tick()
  assert.ok(b.book.open&&!b.ghost)
  tick(.8);tap('Mouse0');tick(.55)
  const first=b.ghost
  assert.equal(first.id,'0/3/0/FLOOR')
  tap('BracketRight');assert.equal(b.preview().gy,4)
  tap('BracketLeft');tap('KeyY');assert.equal(b.preview().tier,2)
  tap('KeyY');tap('KeyY');tap('Mouse0')
  assert.equal(b.size,1);assert.equal(s.bag.count('wood'),0)
  assert.ok(!b.active&&!b.book.open)
  assert.match(builderHint(s),/Hold to build/)
  s.logs=2;s.bag.add('log',1)
  tap('KeyE')
  assert.deepEqual(b.pieces.get(first.id).paid,{})
  assert.equal(s.logs,2);assert.equal(s.pack.log,1)
  s.bag.add('wood',4)
  c.press(s,'KeyE');assert.equal(s.bag.count('wood'),3)
  tick(1.16);c.release(s,'KeyE')
  assert.equal(s.logs,2);assert.equal(s.pack.log,1);assert.ok(b.pieces.get(first.id).built);assert.equal(s.bag.count('wood'),0)
  const above=snap(s,b.pieces.values(),'floor',0,1,4)
  assert.equal(above.gy,first.gy+4);assert.equal(above.gx,first.gx);assert.equal(above.gz,first.gz)
  const wall=make('wall')
  s.pitch=.34
  const upper=snap(s,b.pieces.values(),'hatch',0,1)
  assert.equal(upper.gy,wall.gy+4);assert.equal(upper.gz,wall.gz)
})

test('With timber on the shoulder, T throws one log and Shift + T gently sets one down',()=>{
  const {s}=clearing(),c=createControls(),drops=[]
  s.logs=2
  s.harvest={toss(drop){s.logs--;drops.push(drop)}}
  c.tap(s,'KeyT')
  c.press(s,'ShiftLeft');c.tap(s,'KeyT');c.release(s,'ShiftLeft')
  assert.deepEqual(drops,[false,true])
  assert.equal(s.logs,0)
})

test('Shallow shores allow measured stilts, deep water, slopes and every exclusion keep a clearance buffer',()=>{
  const {s,b,space,land,make}=clearing(x=>-.72+x*.32)
  const floor=make('foundation',0,1)
  assert.equal(floor.support,100)
  for(const o of floor.solids.filter(o=>!o.deck))assert.ok(Math.abs(o.y-land.height(o.x,o.z))<1e-8)
  b.reset()
  const reason=(p=piece('foundation',0,1,0))=>obstruction(s,p,b.slots)
  assert.match(reason(piece('foundation',0,5,0)),/3.5/)
  land.height=()=>-2
  assert.match(reason(),/Deep water/)
  land.height=()=>0
  assert.match(reason(piece('foundation',-131,1,0)),/Quarantine/)
  land.road=()=>.2;assert.match(reason(),/Road/)
  delete land.road
  const p={x:1,z:1,y:0,h:12,r:.3,treeId:0}
  space.add(p);assert.match(reason(),/tree/);space.remove(p)
  const inside={x:1,z:1}
  for(const [group,rx] of [[s.shelters.buildings,/Building/],[s.doors,/Door/],[s.supplies.items,/Supply/]]){
    group.push(inside);assert.match(reason(),rx);group.pop()
  }
  s.fleet={cars:[inside]};assert.match(reason(),/Vehicle/)
  s.fleet=null;s.infected={actors:[{...inside,y:0,alive:true}]}
  assert.match(reason(),/Infected/)
  s.infected=null;Object.assign(s,{...inside,y:1.68})
  assert.match(reason(),/Player/)
})

test('Plans cannot support completed pieces, and interrupted construction refunds the plank on a blocked site',()=>{
  const {b,s}=clearing()
  const floor=piece('foundation',0,3,0),wall=piece('wall',0,3,0)
  assert.ok(b.place(floor));assert.ok(b.place(wall))
  s.bag.set('wood',4)
  assert.ok(!b.feed(b.pieces.get(wall.id)))
  for(let i=0;i<3;i++)b.feed(b.pieces.get(floor.id))
  s.logs=1;s.z=1.7
  assert.equal(b.feed(b.pieces.get(floor.id)),false)
  assert.equal(s.logs,1);assert.equal(s.bag.count('wood'),1)
  s.z=5.6
  assert.ok(b.feed(b.pieces.get(floor.id)))
  assert.equal(s.logs,1);assert.equal(s.pack.wood,0)
  assert.ok(!b.feed(b.pieces.get(wall.id)))
  s.bag.add('wood',1)
  assert.ok(b.feed(b.pieces.get(wall.id)))
})

test('Support propagation is independent of insertion order, steel reaches further, and ungrounded cycles collapse',()=>{
  const run=t=>{
    const cells=Array.from({length:6},(_,i)=>Object.assign(piece(i?'floor':'foundation',i,3,0,0,t),{ground:!i,built:true}))
    stability([...cells].reverse())
    assert.equal(cells[0].support,100)
    const far=cells[3].support
    cells[0].ground=false;stability(cells)
    assert.ok(cells.every(p=>p.support===0))
    return far
  }
  assert.equal(run(1),0);assert.ok(run(3)>run(2))
  const {make,b,space,drops}=clearing()
  const foundation=make('foundation')
  make('wall');make('floor',0,7);make('wall',0,7);make('gable',0,11)
  assert.ok(b.damage(foundation,foundation.maxHp))
  assert.equal(b.size,0)
  assert.equal(space.nearDecks(1,1),undefined)
  assert.equal(drops.length,5)
})

test('Repairs use one component, double confirmation returns paid materials for one minute and half thereafter',()=>{
  const {make,tap,s,b}=clearing()
  make('foundation')
  const p=make('wall')
  b.damage(p,67)
  tap('KeyV');s.bag.add('wood',1);tap('KeyJ')
  assert.equal(p.hp,p.maxHp);assert.equal(s.bag.count('wood'),0)
  tap('KeyX');assert.equal(b.size,2);tap('KeyX')
  assert.equal(s.bag.count('wood'),4)
  make('wall');s.time+=61;tap('KeyX');tap('KeyX')
  assert.equal(s.bag.count('wood'),6)
})

test('Enclosed cells share the correct entrance and footlocker, then lose shelter on a breach and regain it after repair',()=>{
  const {make,s,b,tick}=clearing()
  make('foundation');make('foundation',1)
  const p=make('door')
  const window=make('window',1)
  for(const [i,q] of [[0,3],[1,1],[0,2],[1,2]])make('wall',i,3,0,q)
  make('flat',0,7);make('shed',1,7)
  const crate=make('crate',1)
  Object.assign(s,{y:3.78,z:1.6})
  assert.equal(s.home(),crate);assert.equal(crate.outline.length,2)
  assert.equal(crate.door,p.door)
  s.claim();assert.equal(s.base,crate)
  b.action('toggle',window.id,{open:false})
  assert.equal(s.home(),undefined);assert.equal(window.solids.length,4)
  b.action('toggle',window.id,{open:true});assert.equal(s.home(),crate)
  s.bag.add('log',1);s.logs=1;b.board(p)
  assert.equal(p.door.boards,0);assert.equal(s.logs,1);assert.equal(s.pack.log,1)
  s.bag.add('wood',1);b.board(p)
  assert.equal(p.door.boards,1)
  assert.equal(s.breach(p.door,85,s),false)
  assert.equal(s.breach(p.door,55,s),true)
  tick(.55)
  assert.equal(s.home(),undefined);assert.equal(p.door.broken,true)
  assert.ok(b.action('repair',p.id,{paid:{wood:1}}))
  assert.ok(b.action('toggle',p.id,{open:true}));tick(.55)
  assert.equal(s.home(),crate)
  b.damage(crate,1000);assert.equal(s.base,null)
})

test('Stairs and ramps expose their gradient to boots, nav and passage routing, including removal',()=>{
  for(const kind of ['stairs','ramp']){
    const {make,land,space,b}=clearing()
    make('foundation')
    const ramp=make(kind)
    const nav=navigation(land,space)
    for(const z of [.2,1,1.5,2,2.9]){
      const top=2.1+2.8*(3-z)/3
      assert.ok(Math.abs(floorAt(land,1.5,z,top)-top)<1e-5)
      assert.ok(nav.pass(1.5,z,false,top))
    }
    const target=passage(space,{x:1.5,y:2.1,z:4.5},1.5,-1,4.9)
    assert.equal(target,ramp.link.a)
    b.damage(ramp,999);assert.equal(space.passages.built.length,0)
  }
})

test('A collector fills only under open sky and spends a quarter barrel per drink',()=>{
  const {make,s,b,tick}=clearing()
  make('foundation');make('wall')
  const barrel=make('barrel'),roof=make('flat',0,7)
  s.weather={rain:1};tick(3);assert.equal(barrel.water,0)
  b.damage(roof,500);tick(27);assert.ok(barrel.water>=.25)
  s.hydration=28
  s.pitch=-Math.atan2(s.y-barrel.y-.55,4.1)
  s.z=2.6;s.pitch=-.79
  assert.equal(b.focus(),barrel)
  assert.ok(b.use());assert.ok(s.hydration>70);assert.ok(barrel.water<.1)
  assert.ok(!b.action('drink',barrel.id))
})

test('Siege targeting prefers a closed entry to a wall and attacks pillars when the target is on an isolated tower',()=>{
  const {make,s,b,land,space,tick}=clearing()
  const pillar=make('pillar')
  make('floor',0,7)
  const a={x:1.5,y:2,z:6}
  const target=()=>breachTarget(a,b.pieces,1.5,1.5,4.9)?.door
  assert.equal(target(),pillar)
  const wall=make('wall')
  assert.equal(target(),wall)
  const door=make('door',1)
  assert.equal(target(),door.door)
  b.damage(wall,999);b.damage(door,999)
  s.infected=createInfected(new Scene(),land,space,s.emit)
  for(const other of s.infected.actors)Object.assign(other,{alive:false,deadFor:5})
  const hunter=s.infected.actors[0]
  Object.assign(hunter,a,{alive:true,health:100,huntUntil:500,alert:5,scale:1})
  Object.assign(s,{x:1.5,z:1.5,y:6.58})
  tick(8)
  assert.ok(pillar.hp<pillar.maxHp,'real infected damaged a load-bearing post')
})

test('Contact with spiked palisades hurts infected and wears out the barrier',()=>{
  const {make,s,land,space,tick}=clearing()
  const spike=make('spikes')
  s.infected=createInfected(new Scene(),land,space,s.emit)
  for(const other of s.infected.actors)Object.assign(other,{alive:false,deadFor:5})
  const hunter=s.infected.actors[0]
  Object.assign(hunter,{x:1.5,y:2,z:3.68,alive:true,health:100,huntUntil:20,alert:5,scale:1})
  Object.assign(s,{x:1.5,z:1.5})
  tick(.4)
  assert.ok(hunter.health<100);assert.ok(spike.hp<spike.maxHp)
})
