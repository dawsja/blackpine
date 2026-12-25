import test from 'node:test'
import assert from 'node:assert/strict'
import {clearing} from './helpers/construction.mjs'
import {createControls} from '../src/wild/bindings.js'
import {catalog,kinds,cost} from '../src/wild/build-grid.js'
import {planOrder,bill,chapters} from '../src/wild/build-plans.js'
import {readPlayer,writePlayer,playerSize} from '../src/wild/coop-wire.js'
import {missing} from '../src/wild/building.js'

function fixture(){
  const {s,b,tick}=clearing(),c=createControls(),book=b.book
  s.pitch=-Math.atan2(1.68,4.1)
  const tap=k=>c.tap(s,k)
  function point(field,value){
    const a=book.areas.find(a=>a[field]===value)
    assert.ok(a)
    book.point(a.x+a.w*.5,a.y+a.h*.5)
    assert.equal(book.hover(),a)
  }
  const click=(k,v)=>{point(k,v);tap('Mouse0')}
  const open=()=>{tap('KeyV');tick(.8);assert.ok(book.open&&!b.active&&!b.ghost)}
  return {s,b,tick,book,tap,open,point,click,c}
}

test('Every illustrated chapter and material can be picked without placing, consuming or firing',()=>{
  const {s,b,tick,book,open,click,point,tap}=fixture()
  assert.deepEqual([...planOrder].sort(),[...kinds].sort())
  s.bag.add('wood',3);s.logs=1
  for(const [i,[,list]] of chapters.entries())for(const kind of list)for(const tier of [1,2,3]){
    open();click('tab',i);click('tier',tier)
    point('kind',kind);tick(.16)
    assert.equal(b.kind,kind)
    assert.equal(b.tier,tier)
    assert.deepEqual(bill(s,kind,tier),Object.entries(cost(kind,tier)).map(([id,need])=>({id,need,have:id==='wood'?3:0})))
    tap('Mouse0')
    assert.ok(!book.open&&b.active&&!s.trigger&&!s.stab)
    tick(.53)
    assert.equal(b.ghost.name,catalog[kind][0]);assert.equal(b.ghost.tier,tier)
    tap('Mouse2')
    assert.ok(!b.active&&!b.ghost&&!s.ads&&!s.stab)
  }
  assert.equal(b.size,0);assert.equal(s.logs,1);assert.equal(s.bag.count('wood'),3)
})

test('Moving between diagrams respects hover time and a direct click always chooses the drawing under the pointer',()=>{
  const {s,b,book,tap,open,point,tick}=fixture()
  open()
  const yaw=s.yaw,pitch=s.pitch
  s.look(130,-70,1.3);assert.equal(s.yaw,yaw);assert.equal(s.pitch,pitch)
  book.move(-999,999,1600,900)
  assert.ok(book.x>=0&&book.y<1536)
  point('kind','stairs');tick(.05);point('tier',2);tick(.18)
  assert.equal(b.kind,'foundation')
  tap('Mouse0')
  assert.equal(b.tier,2);assert.ok(book.open)
  point('kind','hatch');tap('Mouse0');tick(.53)
  assert.equal(b.kind,'hatch');assert.equal(b.ghost.tier,2)
  open();tap('Mouse2');tick(.53)
  assert.ok(!b.active&&!book.open&&!s.stab)
})

test('A free plan takes a finished plank, leaves shoulder logs intact and charges only the remaining cost on reload',()=>{
  const {s,b,click,open,tap,tick,c}=fixture()
  s.logs=1;s.bag.add('hardware',2);s.bag.add('wood',1)
  open();click('tier',2);click('place',true);tick(.53)
  assert.equal(b.size,0)
  const id=b.ghost.id
  tap('Mouse0');tick(.1)
  assert.equal(s.logs,1);assert.equal(s.bag.count('hardware'),2)
  assert.equal(b.pieces.get(id).built,false)
  tap('KeyE')
  assert.equal(s.logs,1);assert.equal(s.bag.count('wood'),0);assert.equal(s.bag.count('hardware'),2)
  const snap=b.save()
  b.load(JSON.parse(JSON.stringify(snap)))
  assert.deepEqual(missing(b.pieces.get(id)),{wood:3,hardware:2})
  assert.ok(!b.book.open&&!b.active)
  s.bag.add('wood',4)
  c.press(s,'KeyE');tick(2.2);c.release(s,'KeyE')
  assert.ok(b.pieces.get(id).built)
  assert.equal(s.bag.count('hardware'),0);assert.equal(s.bag.count('wood'),1)
})

test('Book, field map, weapon and shoulder states remain distinct across the compact pose packet',()=>{
  const {s,b,tap,tick,open}=fixture()
  s.logs=2;open()
  const bytes=writePlayer(s,0,50),packet=readPlayer(bytes)
  assert.equal(bytes.length,playerSize)
  assert.ok(packet.plans&&packet.mapOpen&&!packet.climbing&&!packet.steelRail)
  assert.equal(packet.logs,2)
  tap('WheelUp');tap('KeyY')
  assert.equal(b.kind,planOrder.at(-1));assert.equal(b.tier,2)
  tap('KeyM');tick(.2)
  assert.ok(!s.mapOpen&&b.book.visible&&s.mapProgress>0)
  tick(.45)
  readPlayer(writePlayer(s,0,51),packet)
  assert.ok(packet.mapOpen&&!packet.plans&&!b.book.visible)
  tap('KeyM');tick(.65);open();tap('KeyV');tick(.53)
  assert.ok(!b.active&&!b.book.visible&&!s.mapOpen)
  assert.equal(s.logs,2)
})

test('Shift keeps the same placement tool for repeated pieces, and invalid clicks keep the preview',()=>{
  const {s,b,tap,tick,open,c}=fixture()
  open();tap('Enter');tick(.53)
  c.press(s,'ShiftLeft');tap('Mouse0');c.release(s,'ShiftLeft')
  assert.equal(b.size,1);assert.ok(b.active)
  tap('KeyV');tick(.8)
  tap('WheelDown');tap('Enter');tick(.53)
  assert.ok(b.ghost.reason)
  tap('Mouse0')
  assert.equal(b.size,1);assert.ok(b.active&&!s.trigger)
})
