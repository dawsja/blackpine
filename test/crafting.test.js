import test from 'node:test'
import assert from 'node:assert/strict'
import {clearing} from './helpers/construction.mjs'
import {createBindings,createControls} from '../src/wild/bindings.js'
import {craftTime,craftButton,closeButton,recipeSlots,backButton} from '../src/wild/crafting.js'
import {axeStatus} from '../src/wild/inventory.js'
import {readPlayer,writePlayer,playerSize} from '../src/wild/coop-wire.js'

function fixture(){
  const {s,b,tick,events}=clearing(),keys=createBindings(),controls=createControls(keys)
  const tap=code=>controls.tap(s,code)
  s.pack={stick:2,rock:1}
  return {s,b,tick,tap,keys,events,page:s.crafting}
}

test('The guide takes mouse and keyboard focus. Only a confirmed, finished recipe spends items',()=>{
  const {s,b,tick,tap,keys,events,page}=fixture()
  keys.assign('axe',0,'KeyZ')
  const before=s.bag.save(),yaw=s.yaw,pitch=s.pitch
  b.active=true;s.trigger=s.strike=s.ads=true;s.reload=.2
  tap('KeyZ');tap('Enter');tap('Mouse0');tick(3)
  assert.ok(page.open&&!b.active&&!b.ghost&&!s.axe)
  assert.deepEqual(s.bag.save(),before)
  s.look(240,-120,1);page.move(-600,-300,1440,810)
  tap('Mouse0');tap('WheelUp');tap('KeyE');tick(.2)
  assert.equal(page.progress,null)
  assert.equal(s.yaw,yaw);assert.equal(s.pitch,pitch)
  assert.ok(!s.trigger&&!s.strike&&!s.stab&&!s.ads&&s.reload<0)
  assert.equal(page.recipe,null)
  page.point(recipeSlots[0].x+220,recipeSlots[0].y+140)
  tap('Mouse0')
  assert.equal(page.recipe,'axe');assert.equal(page.progress,null)
  page.point(craftButton.x+12,craftButton.y+16)
  tap('Mouse0');tick(craftTime*.6)
  assert.ok(page.progress>.5&&page.progress<.7)
  assert.deepEqual(s.bag.save(),before)
  tap('Enter');tap('Mouse0');tick(craftTime*.4+.05)
  assert.equal(s.axe,'axe')
  assert.equal(s.pack.axe,1);assert.equal(s.pack.stick+s.pack.rock,0)
  assert.ok(!s.mapOpen&&page.visible&&!s.strike)
  tick(.6)
  assert.ok(!page.visible&&!s.mapProgress)
  tap('Digit4');tap('KeyZ')
  assert.ok(!s.axe&&page.open&&!page.recipe)
  assert.equal(events.filter(([event])=>event==='build').length,1)
})

test('Only illustrated slots open a recipe, and backing out returns to the grid without spending',()=>{
  const {s,page,tap,tick}=fixture(),before=s.bag.save()
  tap('KeyK');tick(.84)
  for(const slot of recipeSlots.filter(a=>!a.recipe)){
    page.point(slot.x+120,slot.y+120);tap('Mouse0')
    assert.equal(page.recipe,null)
  }
  tap('Enter');assert.equal(page.recipe,'axe')
  tap('Mouse2');assert.ok(page.open&&!page.recipe)
  tap('Mouse0');tap('Enter');tick(.4)
  assert.ok(page.progress>0)
  page.point(backButton.x+80,backButton.y+40);tap('Mouse0');tick(3)
  assert.ok(page.open&&!page.recipe&&page.progress===null)
  assert.deepEqual(s.bag.save(),before)
  tap('Mouse2');assert.ok(!page.open)
})

test('Closing, switching sheets or losing control cancels work and never queues a later craft',()=>{
  for(const stop of ['KeyK','Mouse2','exit','KeyM','KeyV','clear','swimming','down']){
    const {s,b,page,tap,tick}=fixture(),before=s.bag.save()
    tap('KeyK');tick(.86);tap('Enter');tap('Enter');tick(.9)
    assert.ok(page.progress>0)
    if(stop==='exit'){page.point(closeButton.x+100,closeButton.y+52);tap('Mouse0')}
    else if(stop==='clear')s.clear()
    else if(stop==='down')s.collapse('infected')
    else if(stop==='swimming')s.swimming=true
    else tap(stop)
    tick(3)
    assert.deepEqual(s.bag.save(),before,stop)
    assert.equal(page.progress,null)
    if(stop==='KeyM')assert.ok(s.mapOpen&&!b.book.visible&&!page.visible)
    if(stop==='KeyV')assert.ok(b.book.open&&!b.active&&!page.visible)
    if(['KeyK','Mouse2','exit'].includes(stop))assert.ok(!s.mapOpen&&!s.mapProgress)
  }
})

test('Crafting switches prints below the camera, stays distinct on the wire and can be put away mid-fold',()=>{
  const {s,b,tap,tick,page}=fixture()
  tap('KeyM');tick(1);tap('KeyK');tick(.2)
  assert.ok(!s.mapOpen&&!page.visible&&s.mapProgress>.4)
  tick(1.2)
  const bytes=writePlayer(s,0,3),p=readPlayer(bytes)
  assert.equal(bytes.length,playerSize)
  assert.ok(p.crafting&&p.mapOpen&&!p.plans&&!p.climbing&&!p.steelRail)
  tap('KeyV');tick(1.4)
  readPlayer(writePlayer(s,0,4),p)
  assert.ok(p.plans&&!p.crafting&&b.book.open)
  tap('KeyK');tick(.64);assert.ok(page.open&&s.mapProgress<.6)
  tap('KeyK');tick(.6)
  assert.ok(!page.visible&&!b.book.visible&&!s.mapProgress&&!s.mapOpen)
  tap('KeyK');tick(.8);tap('KeyV');tap('KeyV');tick(.7)
  assert.ok(!s.mapOpen&&!s.mapProgress&&!s.paper.switching)
})

test('The live bag must still contain the recipe and have space at the moment of completion',()=>{
  const {s,tick,tap,page}=fixture()
  tap('KeyK');tick(.8);tap('Enter');tap('Enter');tick(.8)
  s.pack.rock=0;tick(2)
  assert.equal(axeStatus(s.bag),'missing')
  assert.ok(page.open&&!s.axe&&s.pack.stick===2)
  s.pack={rock:2,stick:3};tap('Enter');tick(.3)
  s.bag.add('wood',32)
  const before=s.bag.save()
  assert.equal(axeStatus(s.bag),'full')
  tick(2);assert.deepEqual(s.bag.save(),before)
  s.pack.rock=1
  assert.equal(axeStatus(s.bag),'ready')
  tap('Enter');tick(2.6)
  assert.equal(s.pack.axe,1);assert.equal(s.pack.stick,1)
})

test('K always opens the grid. The recipe draws an existing tool without spending ingredients',()=>{
  for(const id of ['axe','hatchet']){
    const {s,page,tap,tick}=fixture()
    s.bag.add(id,1);const before=s.bag.save()
    tap('KeyK');tick(.84)
    assert.ok(page.open&&!page.recipe&&!s.axe)
    tap('Enter');assert.equal(page.status(),'owned')
    tap('Enter');tick(.6)
    assert.equal(s.axe,id);assert.ok(!page.open)
    tap('KeyK');tick(.84)
    assert.ok(page.open&&!page.recipe)
    tap('Enter');tap('Enter');tick(3)
    assert.equal(page.status(),'equipped');assert.ok(page.open&&!page.progress)
    assert.deepEqual(s.bag.save(),before)
  }
})

test('Hauling logs allows browsing but prevents crafting a new axe',()=>{
  const {s,page,tap,tick}=fixture()
  s.logs=1;tap('KeyK');tick(.84);tap('Enter');tap('Enter');tick(3)
  assert.ok(page.open&&page.recipe==='axe'&&!page.progress&&!s.axe)
  assert.equal(page.status(),'loaded')
  for(const state of [{phase:'cabin'},{vehicle:{}},{ladder:{}},{down:true},{swimming:true}]){
    const {s,page,tap}=fixture()
    Object.assign(s,state);tap('KeyK')
    assert.ok(!page.open&&!s.axe)
  }
})

test('Plank recipe works with both axes. A completed split uses one log, and cancellation uses none',()=>{
  for(const id of ['axe','hatchet']){
    const {s,page,tap,tick}=fixture()
    s.bag.add(id,1);s.logs=1;s.bag.add('log',1)
    const before=s.bag.save()
    tap('KeyK');tick(.84)
    assert.ok(!page.recipe&&page.choice==='wood')
    tap('WheelUp');assert.equal(page.choice,'axe')
    tap('ArrowRight');tap('Enter')
    assert.equal(page.recipe,'wood');assert.equal(page.status(),'ready')
    tap('Enter');tick(1);tap('KeyK');tick(3)
    assert.deepEqual(s.bag.save(),before);assert.equal(s.logs,1)
    tap('KeyK');tick(.84);tap('Mouse0')
    page.point(craftButton.x+50,craftButton.y+50);tap('Mouse0');tick(1.5)
    assert.equal(s.logs,1);assert.equal(s.pack.wood,0)
    tick(.6)
    assert.equal(s.logs,0);assert.equal(s.pack.log,1);assert.equal(s.pack.wood,2)
    tap('Enter');tick(2.1);tap('Enter');tick(2.1)
    assert.equal(s.pack.log,0);assert.equal(s.pack.wood,4)
    assert.equal(s.pack[id],1);assert.equal(page.status(),'missing')
    assert.equal(page.made,4);assert.equal(s.weapon,'knife')
  }
})

test('The plank recipe only uses a carried tool and checks the live log and room for both planks',()=>{
  const {s,page,tap,tick}=fixture()
  s.logs=1
  tap('KeyK');tick(.84)
  const slot=recipeSlots.find(a=>a.recipe==='wood')
  page.point(slot.x+12,slot.y+16);tap('Mouse0');tap('Enter');tick(2.1)
  assert.equal(page.status(),'tool');assert.equal(s.logs,1)
  s.bag.add('axe',1);tap('Enter');tick(.5);s.pack.axe=0;tick(2)
  assert.equal(s.pack.wood,0);assert.equal(s.logs,1)
  s.bag.add('axe',1);tap('Enter');tick(.5);s.logs=0;tick(2)
  assert.equal(s.pack.wood,0)
  s.logs=1;tap('Enter');tick(.5);s.bag.add('wood',27)
  const full=s.bag.save()
  tick(2);assert.deepEqual(s.bag.save(),full)
  assert.equal(page.status(),'full');assert.equal(s.logs,1)
  s.bag.remove('wood',3);s.bag.add('log',1)
  assert.equal(s.bag.room('wood'),0)
  tap('Enter');tick(2.1)
  assert.equal(s.pack.log,0);assert.equal(s.logs,1);assert.equal(s.pack.wood,26)
  tap('Enter');tick(2.1)
  assert.equal(s.logs,0);assert.equal(s.pack.wood,28)
})
