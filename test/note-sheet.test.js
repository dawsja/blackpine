import test from 'node:test'
import assert from 'node:assert/strict'
import {createBindings,createControls} from '../src/wild/bindings.js'
import {fieldPaper} from '../src/wild/field-paper.js'
import {notePage,noteSheet,markButton,prevButton,nextButton,closeButton} from '../src/wild/note-sheet.js'
import {createSurvivalState} from '../src/wild/survival-state.js'
import {clearing} from './helpers/construction.mjs'

const bridge={id:'bridge',x:43,z:14,label:'Broken bridge',kind:'landmark'}
const mill={id:'mill',x:126,z:304,label:'Mill cache',kind:'cache'}
const diary={id:'letter',style:'handwritten',title:'At the crossing',date:'11 Oct',author:'N. West',
  lines:['Look under the last plank.','','Do not cross after dark.'],mapMarks:[bridge],unlocksRecipes:['axe']}
const order={...diary,id:'job17',style:'workorder',title:'Repair the lift',lines:['Check the drive belt.'],
  mapMarks:[bridge,mill],unlocksRecipes:['axe','wood']}
const memo={id:'notice',style:'typewriter',title:'Gate closures',date:'12 Oct',author:'North watch',
  lines:['The ferry is out of service.']}
const clipping={...order,id:'survey',style:'clipping',title:'Low water route',lines:['Come by the east road.']}

function fixture(){
  const events=[],learned=[],keys=createBindings(),controls=createControls(keys)
  const s={phase:'ground',keys:new Set(['Tab','KeyW']),mapProgress:0,mapOpen:false,swimBlend:0,
    emit:event=>events.push(event),unlockRecipe:id=>learned.push(id),
    press:k=>s.paper.active?.press(k),cycle:d=>s.paper.active?.cycle(d)}
  s.paper=fieldPaper(s)
  const page=s.notePage=notePage(s)
  const tap=k=>controls.tap(s,k)
  function point(a){
    page.point(a.x+a.w/2,a.y+a.h/2)
    assert.equal(page.hover(),a)
  }
  function open(note){
    assert.equal(page.openNote(note),true)
    s.mapProgress=1;s.paper.step(.01)
    assert.equal(s.paper.active,page)
  }
  return {s,page,events,learned,keys,tap,open,point,click(a){point(a);tap('Mouse0')}}
}

test('A found note takes the same hands and cursor as the plan book and stays printed until folded',()=>{
  const {s,b,tick}=clearing()
  const page=s.notePage=notePage(s)
  b.active=s.trigger=s.tap=s.ads=s.stab=true;s.keys.add('KeyW')
  page.openNote(diary)
  assert.equal(s.paper.active,page)
  assert.ok(page.open&&page.visible&&s.mapOpen)
  assert.equal(s.keys.size,0)
  assert.ok(!b.active&&!s.trigger&&!s.tap&&!s.stab&&!s.ads)
  const yaw=s.yaw
  s.look(120,-48,1)
  assert.equal(s.yaw,yaw)
  page.move(-5000,5000,1440,810)
  assert.deepEqual([page.x,page.y],[16,1492])
  page.point(markButton.x+8,markButton.y+8)
  page.press('Fire')
  assert.ok(!page.marked)
  tick(.88)
  assert.equal(s.mapProgress,1)
  s.press('KeyM')
  assert.ok(!page.open&&page.visible&&s.paper.switching)
  assert.equal(page.activeNote,diary)
  tick(1.4)
  assert.ok(s.mapOpen&&!page.visible&&!s.paper.page)
  page.openNote(order)
  assert.ok(s.paper.switching&&!page.visible)
  page.openNote(memo)
  tick(1.4)
  assert.ok(page.open&&page.visible)
  assert.equal(page.activeNote,memo)
})

test('Discovery order wraps by arrow, wheel and click, without rediscovering notes or recipes',()=>{
  const {s,page,open,click,tap,learned,events}=fixture()
  assert.equal(page.activeNote,null)
  assert.equal(page.marked,false)
  assert.match(page.words(),/No field notes/)
  open(diary);tap('WheelDown');click(prevButton)
  assert.deepEqual(events,['paper'])
  open(order);open(memo);open({...memo})
  assert.deepEqual(page.collection,[diary,order,memo])
  assert.deepEqual(learned,['axe','wood'])
  assert.equal(page.activeNote,memo)
  page.press('ArrowRight');assert.equal(page.activeNote,diary)
  page.press('ArrowLeft');assert.equal(page.activeNote,memo)
  tap('WheelUp');assert.equal(page.activeNote,order)
  tap('WheelDown');assert.equal(page.activeNote,memo)
  click(nextButton);assert.equal(page.activeNote,diary)
  click(prevButton);assert.equal(page.activeNote,memo)
  assert.match(page.words(),/3 of 3.*Gate closures.*ferry.*arrows/)
  tap('KeyE')
  assert.ok(!page.open&&!s.mapOpen)
  page.cycle(-1);page.press('ArrowRight')
  assert.equal(page.activeNote,memo)
  open({...diary})
  assert.equal(page.activeNote,diary)
  assert.equal(page.collection.length,3)
  assert.deepEqual(learned,['axe','wood'])
})

test('Pencil copies only new locations, including overlapping clues and a remapped Use key',()=>{
  const {s,page,open,click,tap,events,keys}=fixture()
  open(diary)
  assert.match(page.words(),/Broken bridge \(E5\).*pencil.*Stone axe/)
  click(markButton);click(markButton);tap('Enter')
  assert.ok(page.marked&&page.open)
  assert.deepEqual(events,['paper','card'])
  assert.deepEqual(s.mapMarks,[bridge])
  assert.notEqual(s.mapMarks[0],bridge)
  open(order)
  assert.ok(!page.marked)
  keys.assign('use',0,'KeyZ')
  tap('KeyZ')
  assert.deepEqual(s.mapMarks,[bridge,mill])
  assert.match(page.words(),/Mill cache \(F8\).*Marked on the field map/)
  page.cycle(-1);assert.ok(page.marked)
  page.cycle(1);assert.ok(page.marked)
  tap('KeyZ');assert.ok(!page.open)
  open(clipping)
  assert.ok(page.marked)
  click(markButton)
  assert.deepEqual(s.mapMarks,[bridge,mill])
  open(memo);click(markButton)
  assert.ok(!page.marked&&page.open)
  assert.deepEqual(s.mapMarks,[bridge,mill])
})

test('Survival retains note IDs, recipes and numbered map pins after saving, loading and erasing a pin',()=>{
  const {s,page,open,learned,tap}=fixture()
  const n={...order,unlocksRecipes:['axe','repairKit','repairKit']}
  s.survival=createSurvivalState()
  open(n);tap('KeyE')
  assert.deepEqual([...s.survival.notesRead],[order.id])
  assert.deepEqual(learned,['repairKit'])
  assert.ok(s.survival.discovered.has('repairKit'))
  assert.match(page.words(),/Field repair patch/)
  assert.ok(page.marked)
  assert.equal(s.mapMarks,undefined)
  const saved=s.survival.save()
  assert.deepEqual(saved.mapMarks.map(m=>m.id),[1,2])
  const restored=fixture()
  restored.s.survival=createSurvivalState({data:saved})
  restored.open(n)
  assert.ok(restored.page.marked)
  assert.deepEqual(restored.learned,[])
  restored.s.survival.unmark(1)
  assert.ok(!restored.page.marked)
  restored.tap('KeyE')
  assert.ok(restored.page.marked)
  assert.deepEqual(restored.s.survival.mapMarks.map(m=>m.label),[mill.label,bridge.label])
})

test('A partially filled map never checks off the whole note and a retry adds only the missing place',()=>{
  const {s,page,open,tap,click,events}=fixture()
  const state=s.survival=createSurvivalState()
  for(let i=0;i<1000;i++)if(!state.mark({x:i,z:0}))break
  const limit=state.mapMarks.length
  state.unmark(1)
  open(order);click(markButton);click(markButton)
  assert.equal(state.mapMarks.length,limit)
  assert.equal(state.mapMarks.at(-1).label,bridge.label)
  assert.ok(!page.marked)
  assert.match(page.words(),/Field map full/)
  assert.deepEqual(events,['paper','card'])
  state.unmark(2)
  tap('KeyE')
  assert.ok(page.marked)
  assert.deepEqual(state.mapMarks.slice(-2).map(m=>m.label),[bridge.label,mill.label])
  tap('KeyE');assert.ok(!page.open)
})

test('Right mouse, Escape, Fold away and loss of free hands close without marking or losing the note',()=>{
  for(const stop of ['Mouse2','Escape','button','down','vehicle','ladder','swimming','swimBlend','phase']){
    const {s,page,open,click,tap}=fixture()
    open(diary)
    if(stop==='Mouse2')tap('Mouse2')
    else if(stop==='Escape')page.press('Escape')
    else if(stop==='button')click(closeButton)
    else{
      s[stop]=stop==='phase'?'cabin':stop==='swimBlend'?0.09:true
      s.paper.step(.01)
      assert.equal(page.openNote(order),false,stop)
    }
    assert.ok(!page.open&&page.visible,stop)
    s.mapProgress=0;s.paper.step(.01)
    assert.ok(!page.visible&&!s.mapOpen&&!s.paper.switching,stop)
    assert.equal(page.activeNote,diary)
    assert.deepEqual(page.collection,[diary])
    assert.ok(!page.marked)
  }
})

test('Construction and discovery are DOM independent',()=>{
  const {s,open}=fixture(),sheet=noteSheet()
  open(memo)
  assert.equal(sheet.update(s),null)
  assert.equal(sheet.squadPage(),null)
})

function mockCanvas(){
  const noop=()=>{},gradient=()=>({addColorStop:noop})
  const g={
    text:[],depth:0,rects:0,
    save(){this.depth++},restore(){assert.ok(this.depth>0);this.depth--},
    translate:noop,rotate:noop,scale:noop,clip:noop,setLineDash:noop,
    fill:noop,stroke:noop,beginPath:noop,closePath:noop,moveTo:noop,lineTo:noop,arc:noop,
    fillRect:noop,strokeRect:noop,drawImage:noop,rect(){this.rects++},
    createRadialGradient:gradient,createLinearGradient:gradient,
    measureText:str=>({width:str.length*23}),
    fillText(str,x,y,w){
      assert.ok(Number.isFinite(x+y+w)&&w>0)
      this.text.push({str,font:this.font})
    }
  }
  return {getContext:()=>g}
}

test('Each stationery style renders into one reusable sheet, with a separate anonymous squad print',t=>{
  const previous=globalThis.document,canvases=[]
  globalThis.document={createElement(){
    const c=mockCanvas();canvases.push(c)
    return c
  }}
  t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous})
  const {s,open,point,click,tap}=fixture(),sheet=noteSheet()
  let samples=0
  s.land={height(x,z){samples++;return 7+Math.sin(x*.02)*9+z*.01}}
  const squad=sheet.squadPage()
  assert.ok(squad.isCanvasTexture)
  assert.deepEqual([squad.image.width,squad.image.height],[576,384])
  const publicInk=squad.image.getContext('2d').text
  const fibres=()=>canvases.reduce((sum,c)=>sum+c.getContext('2d').rects,0)
  const originalGrain=fibres()
  assert.ok(originalGrain>0)
  let texture
  for(const [i,[note,signature]] of [[diary,'At the crossing'],[order,'PARTS HOLD'],
    [memo,'RESISTANCE / ZONE 07'],[clipping,'GRID E5 / F8']].entries()){
    open(note)
    const next=sheet.update(s)
    assert.equal(texture??next,next)
    texture=next
    assert.ok(texture.isCanvasTexture)
    assert.deepEqual([texture.image.width,texture.image.height],[2304,1536])
    const g=texture.image.getContext('2d'),printed=g.text.map(t=>t.str)
    assert.equal(g.depth,0)
    assert.equal(fibres(),originalGrain)
    for(const phrase of [signature,note.title,note.author,note.date,...note.lines.filter(Boolean),'Prev','Next','Fold away',
      'COLLECTED NOTES  ('+(i+1)+' / '+(i+1)+')'])assert.ok(printed.includes(phrase),phrase)
    if(note.mapMarks){
      for(const phrase of ['MAP MARKS',bridge.label,'PENCIL ONTO FIELD MAP','RECIPES SKETCHED','Stone axe'])
        assert.ok(printed.includes(phrase),phrase)
    }else assert.ok(!printed.includes('PENCIL ONTO FIELD MAP'))
    if(note.style==='handwritten')assert.match(g.text.find(t=>t.str===diary.lines[0]).font,/italic.*Georgia/)
    if(note.style==='typewriter')assert.match(g.text.find(t=>t.str===memo.lines[0]).font,/monospace/)
    const version=texture.version
    g.text.length=g.rects=0
    assert.equal(sheet.update(s),texture)
    assert.equal(texture.version,version)
    assert.equal(g.text.length,0)
  }
  assert.ok(samples>0)
  const g=texture.image.getContext('2d'),before=samples
  point(markButton);sheet.update(s);click(markButton);sheet.update(s)
  assert.ok(g.text.some(t=>t.str==='PENCILED ON FIELD MAP'))
  assert.equal(g.rects,0)
  assert.equal(samples,before)
  const version=texture.version
  tap('Mouse2')
  assert.equal(sheet.update(s),texture)
  assert.equal(texture.version,version)
  assert.equal(sheet.squadPage(),squad)
  assert.notEqual(squad,texture)
  assert.ok(!publicInk.some(t=>[diary.title,clipping.title,bridge.label,'Stone axe','Fold away'].includes(t.str)))
})
