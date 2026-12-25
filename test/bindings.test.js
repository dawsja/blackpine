import test from 'node:test'
import assert from 'node:assert/strict'
import {createBindings,createControls,actions,codeName,bindable} from '../src/wild/bindings.js'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'

const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m}}
function onFoot(){
  const s=new Expedition({height:()=>2},new SpatialGrid())
  return Object.assign(s,{phase:'ground',grounded:true,x:0,z:0,y:3.68})
}
const run=(s,t)=>{for(let i=0;i<t*120;i++)s.step(1/120)}

test('Default controls have no ambiguous keys and drive the same input codes as before',()=>{
  const set=createBindings()
  for(const a of actions){
    assert.ok(a.keys.length&&a.keys.every(bindable))
    for(const code of a.keys)for(const b of set.find(code,a.when))
      assert.ok(a===b||[a.id,b.id].sort().join()==='leanRight,use',a.id+' and '+b.id+' share '+code)
  }
  const s=onFoot(),c=createControls(set)
  for(const code of ['KeyW','ShiftLeft','Tab','ControlLeft'])c.press(s,code)
  // The game opens and closes the inventory itself, so Tab holds nothing down.
  assert.deepEqual([...s.keys].sort(),['KeyC','KeyW','ShiftLeft'])
  for(const code of ['KeyW','ShiftLeft','Tab','ControlLeft'])c.release(s,code)
  assert.equal(s.keys.size,0)
})

test('A rebound key moves the player and the old key stops working',()=>{
  const set=createBindings(),s=onFoot(),c=createControls(set)
  set.assign('forward',0,'ArrowUp')
  c.press(s,'KeyW');run(s,.5)
  assert.ok(Math.abs(s.z)<1e-6)
  c.press(s,'ArrowUp');run(s,.5)
  assert.ok(s.z< -1)
  c.release(s,'ArrowUp')
  assert.equal(s.keys.has('KeyW'),false)
})

test('Taking a key from another action trades keys instead of leaving one unusable',()=>{
  const set=createBindings()
  const {traded}=set.assign('reload',0,'KeyI')
  assert.deepEqual(set.keysOf('reload'),['KeyI'])
  assert.deepEqual(set.keysOf('magazine'),['KeyR'])
  assert.deepEqual(traded.map(t=>[t.id,t.now]),[['magazine','R']])
  // Driving and walking never happen together, so they may reuse a key.
  assert.deepEqual(set.assign('gas',0,'KeyG').traded,[])
  assert.deepEqual(set.keysOf('board'),['KeyG'])
  // A key used in two contexts at once is taken from both.
  set.reset()
  set.assign('map',0,'KeyW')
  assert.ok(![...set.keysOf('forward'),...set.keysOf('gas')].includes('KeyW'))
  for(const a of actions)for(const code of set.keysOf(a.id))for(const b of set.find(code,a.when))
    assert.ok(a===b||[a.id,b.id].sort().join()==='leanRight,use',a.id+' and '+b.id+' share '+code)
})

test('Mouse buttons, the wheel and keys are interchangeable',()=>{
  const set=createBindings(),s=onFoot(),c=createControls(set)
  set.assign('fire',0,'KeyF');set.assign('jump',1,'WheelUp')
  Object.assign(s,{weapon:'ak',slots:['ak','mp5',null,'knife']})
  c.press(s,'KeyF');assert.ok(s.trigger&&s.tap)
  c.release(s,'KeyF');assert.equal(s.trigger,false)
  c.press(s,'Mouse2');assert.ok(s.ads)
  c.release(s,'Mouse2');assert.equal(s.ads,false)
  c.tap(s,'WheelDown');assert.equal(s.weapon,'mp5')
  c.tap(s,'WheelUp');assert.equal(s.grounded,false)
  assert.equal(s.keys.has('Space'),false)
})

test('Use and lean can be split, and sharing one key still does both',()=>{
  const set=createBindings(),s=onFoot(),c=createControls(set)
  c.press(s,'KeyE');run(s,.4)
  assert.ok(s.lean< -.5)
  c.release(s,'KeyE');run(s,1)
  set.assign('leanRight',0,'KeyX')
  c.press(s,'KeyE');run(s,.4)
  assert.ok(Math.abs(s.lean)<.01)
  c.release(s,'KeyE');c.press(s,'KeyX');run(s,.4)
  assert.ok(s.lean< -.5)
})

test('Two keys on one action release independently, and toggles hold without a key',()=>{
  const options={toggleCrouch:true,toggleAim:true},set=createBindings(),s=onFoot(),c=createControls(set,options)
  c.press(s,'ShiftLeft');c.press(s,'ShiftRight');c.release(s,'ShiftLeft')
  assert.ok(s.keys.has('ShiftLeft'))
  c.release(s,'ShiftRight')
  assert.ok(!s.keys.has('ShiftLeft'))
  c.press(s,'KeyC');c.release(s,'KeyC');assert.ok(s.keys.has('KeyC'))
  c.press(s,'KeyC');c.release(s,'KeyC');assert.ok(!s.keys.has('KeyC'))
  s.weapon='ak'
  c.press(s,'Mouse2');c.release(s,'Mouse2');assert.ok(s.ads)
  c.press(s,'Mouse2');c.release(s,'Mouse2');assert.ok(!s.ads)
})

test('Only changed keys are saved, bad saves are ignored and reset clears them',()=>{
  const store=memory(),set=createBindings(store)
  set.assign('reload',1,'Mouse3')
  assert.deepEqual(JSON.parse(store.m.get('blackpine.keys.v1')),{reload:['KeyR','Mouse3']})
  assert.deepEqual(createBindings(store).keysOf('reload'),['KeyR','Mouse3'])
  set.reset()
  assert.equal(store.m.size,0)
  for(const bad of ['{','{"reload":"x","nope":["KeyA"]}','{"reload":[5,"Escape","KeyT"]}']){
    store.setItem('blackpine.keys.v1',bad)
    assert.ok(createBindings(store).keysOf('forward').includes('KeyW'))
  }
  assert.deepEqual(createBindings(store).keysOf('reload'),['KeyT'])
  assert.equal(set.assign('reload',0,'Escape'),null)
})

test('Prompts name keys the way a player would',()=>{
  const set=createBindings()
  assert.equal(set.label('sprint'),'Shift')
  assert.equal(set.label('fire'),'Left mouse')
  assert.equal(set.label('med'),'5')
  assert.equal(codeName('Numpad4'),'Num 4')
  set.assign('sprint',0,'Mouse4')
  assert.equal(set.label('sprint'),'Mouse 5')
  set.clear('map',0)
  assert.equal(set.label('map'),'unbound')
})
