import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {createBindings,createControls,kbd} from '../src/wild/bindings.js'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'
import {createOs} from '../src/wild/laptop-os.js'
import {createGear} from '../src/wild/gear.js'

// Run the entry point's real event listeners with a small DOM in place of
// Vite's CSS, audio and WebGL imports. Each run has its own keys and clock.
const main=readFileSync(new URL('../src/wild/main.js',import.meta.url),'utf8')
const entry=new Script(main.replace(/^import .*$/gm,'').replace('import.meta.env.DEV','false')+
  '\n;({app,lockedKeyCodes,go,setTeam(value){team=value}})',{filename:'main.js'})
const noop=()=>{}
function target(){
  const listeners=new Map()
  return {
    addEventListener(type,fn){listeners.set(type,fn)},
    send(type,data={}){
      const e={preventDefault(){this.defaultPrevented=true},...data}
      listeners.get(type)(e)
      return e
    }
  }
}
async function game(){
  const window=target(),nodes=new Map(),bindings=createBindings(),locks=[],saves=[]
  const element=()=>({...target(),style:{setProperty:noop},classList:{add:noop,remove:noop,toggle:noop},
    dataset:{},children:[],append:noop,setAttribute:noop,querySelector:()=>({})})
  const document={...target(),body:element(),createElement:element,fullscreenEnabled:true,
    documentElement:{async requestFullscreen(){document.fullscreenElement=this}},
    exitPointerLock(){document.pointerLockElement=null},
    getElementById(id){if(!nodes.has(id))nodes.set(id,element());return nodes.get(id)}}
  const canvas=document.getElementById('game')
  canvas.requestPointerLock=()=>{document.pointerLockElement=canvas}
  const keyboard={lock:async codes=>locks.push([...codes]),unlock:()=>locks.push(null)}
  const s=new Expedition({height:()=>2},new SpatialGrid(),noop,{worldMode:'survival'})
  Object.assign(s,{phase:'ground',grounded:true})
  const gear=createGear(s),ready=Promise.withResolvers()
  let os,now=1000
  const api=entry.runInNewContext({
    document,window,navigator:{keyboard},bindings,createControls,kbd,key:bindings.label,performance:{now:()=>now},
    console:{error:ready.reject},
    requestAnimationFrame(fn){if(fn.name==='frame')ready.resolve();else fn()},setTimeout:noop,
    createSound:()=>({event:noop,pause:noop,resume:noop}),baked:{clips:Promise.resolve()},
    createSession:()=>({on:noop,leave:noop}),pickTransport:noop,version:1,
    callsigns:['Alder'],looks:['male'],cleanName:(_,fallback)=>fallback,
    sourceCredits:'',infectedCredits:'',brakeCredits:'',fieldCredits:'',brushCredits:'',ridgeCredits:'',
    fieldInstruments:()=>({refresh:noop}),squadHud:()=>({refresh:noop}),builderPanel:noop,
    readRun:noop,readSquad:noop,forget:noop,checkpoint:state=>saves.push(state),
    createWorld(canvas,options,sound,stage,app){
      options.hints=false
      os=createOs({app,keys:bindings})
      return {state:s,gear,kit:{centre:noop},laptop:{...os,root:{},close:noop,progress:0},
        prepare:noop,restart:noop,draw:noop,resize:noop}
    }
  })
  await ready.promise
  api.app.act.solo()
  await new Promise(resolve=>setImmediate(resolve))
  const press=(code,repeat=false)=>{
    const e=window.send('keydown',{code,repeat})
    document.send('keyup',{code})
    assert.ok(e.defaultPrevented,code)
  }
  const drop=()=>{document.exitPointerLock();document.send('pointerlockchange')}
  function openDrawer(){
    assert.ok(s.inspectBox({id:1,type:'drawer',opened:true,name:'Drawer',place:'Cabin',
      x:s.x,z:s.z,items:[{id:'water',count:2}]}))
    assert.ok(s.packOpen)
  }
  function rightClick(){
    gear.refresh()
    const cell=gear.plan.places.find(p=>p.area==='stash'&&p.i===0)
    gear.point(cell.x,cell.y);gear.down(2);gear.up(2)
    assert.equal(gear.offer?.id,'water')
  }
  return {s,gear,os,window,document,canvas,bindings,locks,saves,api,press,drop,openDrawer,rightClick,
    esc:()=>press('Escape'),tick:ms=>{now+=ms},mode:()=>canvas.dataset.mode}
}

test('fullscreen captures Escape, modifier shortcuts and custom controls even after a rebind',async()=>{
  const {api,bindings,locks,document}=await game()
  // No fullscreenchange was dispatched yet. grab() must lock immediately.
  assert.ok(locks.at(-1)?.includes('Escape'))
  bindings.assign('forward',0,'KeyZ')
  bindings.clear('gas',0)
  bindings.clear('crouch',1)
  const codes=locks.at(-1)
  assert.deepEqual(codes,[...api.lockedKeyCodes()])
  assert.equal(codes.length,new Set(codes).size)
  for(const code of ['Escape','ControlLeft','ControlRight','ShiftLeft','ShiftRight','Tab','KeyZ',
    ...[...'WASDRTNFHPKMV'].map(c=>'Key'+c),...[...'12345678'].map(c=>'Digit'+c)])assert.ok(codes.includes(code),code)
  document.fullscreenElement=null
  document.send('fullscreenchange')
  assert.equal(locks.at(-1),null)
})

test('Escape removes one layer at a time, then pauses and resumes the run',async()=>{
  const {s,gear,os,press,esc,mode,document,openDrawer,rightClick}=await game()
  openDrawer();rightClick()
  esc()
  assert.equal(gear.offer,null)
  assert.ok(s.packOpen&&s.openContainer)
  press('Escape',true)
  assert.ok(s.packOpen)
  esc()
  assert.equal(s.packOpen,false)
  assert.equal(s.openContainer,null)
  s.build={book:{centre:noop},press:noop}
  for(const [code,page] of [['KeyN',s.notePage],['KeyK',s.crafting],['KeyV',s.build.book]]){
    press(code)
    assert.equal(s.paper.active,page)
    esc()
    assert.equal(s.paper.active,null)
    assert.equal(s.mapOpen,false)
    assert.equal(mode(),'play')
  }
  Object.assign(s.build,{active:true,ghost:{}})
  Object.assign(s,{mapOpen:true,binocularsActive:true,searchState:{}})
  esc()
  assert.equal(s.build.active,false)
  assert.equal(s.build.ghost,null)
  assert.ok(s.mapOpen)
  esc()
  assert.ok(!s.mapOpen&&s.binocularsActive)
  esc()
  assert.ok(!s.binocularsActive&&s.searchState)
  for(const job of ['searchState','chore','fishingState']){
    s[job]={}
    esc()
    assert.equal(s[job],null)
    assert.equal(mode(),'play')
  }
  esc()
  assert.equal(mode(),'paused')
  assert.equal(os.page,'pause')
  esc()
  assert.equal(mode(),'play')
  assert.ok(document.fullscreenElement)
})

test('Tab, Use, switching to a sheet and the walk-away hook all close the searched box',async()=>{
  const {s,press,openDrawer}=await game()
  for(const key of ['Tab','KeyE','KeyK',null]){
    openDrawer()
    if(key)press(key)
    else s.closePack()
    assert.equal(s.packOpen,false)
    assert.equal(s.openContainer,null)
    if(s.paper.active)s.paper.close()
  }
})

test('a pointer release after Escape keeps the underlying container and clears held keys',async()=>{
  const {s,esc,drop,document,canvas,mode,tick,openDrawer,rightClick}=await game()
  openDrawer();rightClick()
  const box=s.openContainer,view=s.containerView
  esc()
  s.keys.add('KeyW')
  tick(399);drop()
  assert.equal(mode(),'play')
  assert.equal(document.pointerLockElement,canvas)
  assert.equal(s.keys.has('KeyW'),false)
  assert.ok(s.packOpen)
  assert.equal(s.openContainer,box)
  assert.equal(s.containerView,view)
  esc()
  tick(401);drop()
  assert.equal(mode(),'paused')
})

test('pointer release alone closes the open sheet and shows the click-to-grab fallback',async()=>{
  const {s,press,drop,document,mode}=await game()
  press('KeyK');drop()
  assert.equal(s.crafting.open,false)
  assert.equal(mode(),'play')
  assert.equal(document.getElementById('grab').hidden,false)
})

test('a refused pointer lock after a handled Escape shows a retry without pausing',async()=>{
  const {s,press,esc,drop,document,canvas,mode}=await game()
  canvas.requestPointerLock=async()=>{throw Error('Click required')}
  press('KeyM');esc();drop()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(mode(),'play')
  assert.equal(s.mapOpen,false)
  assert.equal(document.getElementById('grab').hidden,false)
  assert.ok(document.fullscreenElement)
})

test('Escape returns to the laptop root and respects confirmation and key capture',async()=>{
  const {os,esc,mode,api}=await game()
  esc()
  for(const root of ['pause','home']){
    api.go(root==='home'?'menu':'paused')
    os.open(root)
    for(const page of ['settings','controls','operator','credits','join']){
      os.go(page)
      esc()
      assert.equal(os.page,root)
    }
    os.act('controls');os.act('key:forward:0')
    esc()
    assert.equal(os.waiting,null)
    assert.equal(os.page,'controls')
    esc()
    if(root==='pause'){
      os.act('restart');esc()
      assert.ok(!os.asking)
      assert.equal(mode(),'paused')
    }else{
      os.act('join');api.app.session.state='joining';esc()
      assert.equal(os.page,'home')
    }
  }
})

test('only active play and paused squads guard unloading and checkpoint the run',async()=>{
  const {api,s,window,saves}=await game()
  for(const team of [null,{}]){
    api.setTeam(team)
    for(const mode of ['play','paused','menu','outcome']){
      api.go(mode)
      const active=mode==='play'||!!team&&mode==='paused'
      saves.length=0
      const e=window.send('beforeunload')
      assert.equal(!!e.defaultPrevented,active)
      assert.equal(e.returnValue,active?'':undefined)
      assert.equal(saves.length,active?1:0)
      if(active)assert.equal(saves[0],s)
    }
  }
})
