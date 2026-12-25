import test from 'node:test'
import assert from 'node:assert/strict'
import {Expedition,SpatialGrid,createTeam,readPlayer,squad,startData,valley,writePlayer} from './helpers/coop-squad.mjs'
import {bindings} from '../src/wild/bindings.js'
import {craftRecipe,recipeIngredients,recipesUsing} from '../src/wild/survival-catalog.js'
import {DROP_BRIEFING,noteSheet} from '../src/wild/note-sheet.js'
import {createGear} from '../src/wild/gear.js'
import {LIGHT_BONUS,lightExposure,perceptionProfile} from '../src/wild/ecology.js'
import {makePlayerScratch,playerSize} from '../src/wild/coop-wire.js'
import {restore,squadSnapshot} from '../src/wild/run-save.js'

const json=data=>JSON.parse(JSON.stringify(data))
const night={day:0,night:1,rain:0,wind:.1,cloud:0,flash:0}
function survivor(mode='survival'){
  const s=new Expedition({height:()=>2},new SpatialGrid(),undefined,{worldMode:mode})
  return Object.assign(s,{phase:'ground',grounded:true,x:80,y:3.68,z:0})
}
function together(){
  const group=squad(3,s=>{
    s.setWorldMode('survival')
    Object.assign(s,{weather:night,lit:false})
  })
  group.quiet()
  group.all.forEach((v,i)=>group.land(v,40*i,0))
  group.run(.5)
  return group
}

test('Deer bone teaches both recipes and supplies arrowheads and a hook without rock or wire',()=>{
  const s=survivor(),gear=createGear(s),ids=['arrow','fishingRod']
  assert.deepEqual(recipesUsing('bone').map(r=>r.id),ids)
  assert.deepEqual(recipesUsing('bone',s.survival.discovered),[])
  s.receive({id:'bone',count:2})
  assert.deepEqual(s.sketched,ids)
  assert.deepEqual(recipesUsing('bone',s.survival.discovered).map(r=>r.id),ids)
  const offers=gear.offers({area:'bag',i:0})
  for(const [i,id] of ids.entries()){
    assert.match(offers[i][0],i?/fishing rod/i:/field arrows/i)
    offers[i][1]()
    assert.equal(s.crafting.recipe,id)
    s.paper.reset()
  }
  Object.assign(s.pack,{stick:3,twine:1,feather:1})
  assert.deepEqual(recipeIngredients(s,'arrow'),{stick:1,bone:1,feather:1})
  assert.deepEqual(craftRecipe(s,'arrow'),{ok:true,output:'arrow',count:4})
  assert.equal(s.bag.count('bone'),1)
  assert.deepEqual(recipeIngredients(s,'fishingRod'),{stick:2,twine:1,bone:1})
  assert.deepEqual(craftRecipe(s,'fishingRod'),{ok:true,output:'fishingRod',count:1})
  for(const id of ['bone','stick','twine','feather'])assert.equal(s.bag.count(id),0,id)
  assert.equal(s.bag.count('arrow'),4)
  assert.equal(s.bag.count('fishingRod'),1)
})

test('The drop checklist is issued silently once per journal, outside the collected clues',()=>{
  const s=survivor()
  assert.deepEqual(s.notePage.collection,[DROP_BRIEFING])
  s.collectNotes();s.collectNotes()
  assert.equal(s.message,'')
  s.press('KeyN')
  assert.ok(s.notePage.open)
  assert.equal(s.notePage.activeNote,DROP_BRIEFING)
  assert.match(s.notePage.words(),/1 of 1.*FIRST DAY CHECKLIST.*FLIR.*Arms & Ammo.*migration/)
  s.openNote('dropBriefing')
  assert.equal(s.survival.notesRead.size,0)
  assert.deepEqual(s.survival.mapMarks,[])
  assert.deepEqual(s.sketched,[])
  s.shareNotes(['clinic_slip','clinic_slip'])
  s.collectNotes()
  assert.deepEqual(s.notePage.collection.map(n=>n.id),['dropBriefing','clinic_slip'])
  s.reset()
  assert.deepEqual(s.notePage.collection,[DROP_BRIEFING])
  s.setWorldMode('classic')
  assert.deepEqual(s.notePage.collection,[])
  s.setWorldMode('survival')
  assert.deepEqual(s.notePage.collection,[DROP_BRIEFING])
})

test('The physical checklist prints all seven entries inside the memo, with no map or recipe actions',t=>{
  const original=globalThis.document,ink=[]
  t.after(()=>{globalThis.document=original})
  const noop=()=>{},gradient=()=>({addColorStop:noop})
  const g=new Proxy({
    createLinearGradient:gradient,createRadialGradient:gradient,
    measureText:text=>({width:text.length*22}),
    fillText(text,x,y,width){
      assert.ok(Number.isFinite(x+y+width)&&width>0)
      ink.push({text,x,y,width})
    }
  },{get:(g,k)=>g[k]??noop})
  globalThis.document={createElement:()=>({getContext:()=>g})}
  const s=survivor(),sheet=noteSheet()
  s.press('KeyN')
  const texture=sheet.update(s)
  assert.ok(texture.isCanvasTexture)
  assert.deepEqual([texture.image.width,texture.image.height],[2304,1536])
  const labels=ink.map(p=>p.text)
  for(const phrase of ['RESISTANCE / ZONE 07',DROP_BRIEFING.title,DROP_BRIEFING.date,DROP_BRIEFING.author,'Fold away'])
    assert.ok(labels.includes(phrase),phrase)
  assert.ok(!labels.includes('PENCIL ONTO FIELD MAP')&&!labels.includes('RECIPES SKETCHED'))
  const lines=ink.filter(p=>p.x<1536&&p.y>380)
  assert.equal(DROP_BRIEFING.lines.length,7)
  assert.equal(lines.map(p=>p.text).join(' '),DROP_BRIEFING.lines.join(' '))
  assert.ok(lines.every(p=>p.x+p.width<=1486&&p.y<1425))
  assert.equal(sheet.update(s),texture)
  t.after(()=>bindings.reset())
  ink.length=0
  bindings.assign('toss',0,'KeyZ')
  sheet.update(s)
  assert.match(ink.map(p=>p.text).join(' '),/\[Z\] Toggle FLIR/)
})

test('The first safe landing points to the briefing once, and Classic still starts with an empty journal',()=>{
  const touch=s=>{
    Object.assign(s,{phase:'chute',phaseTime:3,grounded:false,y:3.685,vy:-4})
    s.step(1/240)
    assert.equal(s.phase,'ground')
    assert.equal(s.landAge,0)
  }
  const s=survivor()
  touch(s)
  assert.match(s.message,/\[N\] Drop briefing.*\[K\] Craft bow & axe.*\[M\] Survey map/)
  assert.ok(s.messageEnd>s.time&&s.messageEnd<=s.time+6)
  s.respawn();touch(s)
  assert.equal(s.message,'')
  const classic=survivor('classic')
  touch(classic)
  assert.equal(classic.message,'')
  classic.press('KeyN')
  assert.equal(classic.message,'No field notes collected yet')
  assert.ok(!classic.mapOpen)
})

test('The rig explains thermal optics and where stripping guns and breaking down rounds become available',()=>{
  const s=survivor(),gear=createGear(s)
  s.receive({id:'binoculars'});s.receive({id:'ammo9',count:4});s.receive({id:'mp5',count:0})
  const choices=(area,i)=>gear.offers({area,i}).map(([label])=>label)
  gear.refresh()
  const glasses=gear.plan.places.find(p=>p.area==='bag'&&p.i===0)
  gear.point(glasses.x,glasses.y)
  assert.match(gear.caption(),/7×50.*T.*Thermal heat map/)
  gear.down(2)
  assert.match(gear.offer.info,/\[T\] Thermal/)
  assert.ok(choices('gun',0).includes('Strip for parts (Workbench)'))
  assert.ok(choices('bag',1).includes('Break down (Workbench)'))
  s.bag.remove('ammo9',3)
  assert.ok(choices('bag',1).includes('Break down (Workbench)'))
  s.shelters={inside:()=>({workbench:true})}
  assert.ok(choices('gun',0).includes('Strip for parts'))
  assert.ok(choices('bag',1).includes('Break down'))
})

test('Torchlight extends sight at dusk and night, unless the shutters are closed',()=>{
  const p={lamp:false,torchLit:true},inside={indoors:true}
  assert.ok(LIGHT_BONUS.torch>LIGHT_BONUS.headlamp&&LIGHT_BONUS.torch<LIGHT_BONUS.blaze)
  assert.equal(lightExposure({}, {torch:true},night),LIGHT_BONUS.torch)
  assert.equal(lightExposure(p,inside,night),LIGHT_BONUS.torch)
  assert.equal(lightExposure(p,{...inside,shuttered:true,torch:true},night),0)
  assert.equal(lightExposure(p,{...inside,shuttered:true,exteriorFire:true},night),LIGHT_BONUS.blaze)
  assert.equal(perceptionProfile({day:1},p).lightBonus,0)
  const dusk=perceptionProfile({day:.2,night:.3},p,25)
  assert.ok(dusk.spotted&&dusk.lightBonus>0&&dusk.lightBonus<LIGHT_BONUS.torch)
  assert.ok(perceptionProfile(night,p,40).spotted)
  assert.ok(!perceptionProfile(night,{lamp:false},40).spotted)
})

test('The torch flag survives packet reuse alongside pack, lamp, paper and ladder flags',()=>{
  const s=survivor(),scratch=makePlayerScratch()
  Object.assign(s,{worn:'ruck',torchLit:true,lit:false,logs:2})
  s.press('KeyN')
  const packet=writePlayer(s,1,1,-1,scratch),p=readPlayer(packet)
  assert.equal(packet.length,82);assert.equal(packet.length,playerSize)
  assert.ok(p.torchLit&&!p.lit&&p.reading&&!p.climbing)
  assert.equal(p.worn,'ruck');assert.equal(p.logs,2)
  s.ladder={yaw:Math.PI,height:1.4,id:'rail'}
  readPlayer(writePlayer(s,1,2,-1,scratch),p)
  assert.ok(p.torchLit&&p.climbing&&!p.reading)
  assert.equal(p.ladderYaw,Math.PI)
  Object.assign(s,{torchLit:false,lit:true,ladder:null})
  readPlayer(writePlayer(s,1,3,-1,scratch),p)
  assert.ok(!p.torchLit&&p.lit&&!p.climbing)
  assert.equal(p.worn,'ruck')
})

// Give one infected an unobstructed sight line, beyond unaided night vision.
function watcher(s){
  const a=s.infected.actors[0]
  Object.assign(a,{x:80,y:2,z:-40,homeX:80,homeZ:-40,targetX:80,targetZ:-40,yaw:0,
    alive:true,pursuit:false,alert:0,perceive:0,walkAt:Infinity,roam:false})
  return a
}
test('An infected spots a solo torch bearer through an unshuttered window',()=>{
  const {s}=valley()
  s.setWorldMode('survival')
  Object.assign(s,{phase:'ground',x:80,y:3.68,z:0,grounded:true,weather:night,lamp:false,lit:false})
  const home={id:1,shuttered:true}
  s.shelters.inside=()=>home
  const a=watcher(s)
  s.bag.add('torch',1)
  assert.ok(s.useItem('torch'))
  s.step(.5)
  assert.ok(!a.pursuit)
  home.shuttered=false
  s.step(.6)
  assert.ok(a.pursuit)
  assert.deepEqual([a.targetX,a.targetZ],[s.x,s.z])
})

test('The host senses a guest’s flame even with a closer teammate in the dark',()=>{
  const {all:[host,other,guest],run,land}=together()
  land(other,75,-7)
  run(.6)
  const a=watcher(host.s)
  const home={id:1,shuttered:true}
  host.s.shelters.inside=p=>p.x===80?home:null
  run(.5)
  assert.ok(!a.pursuit)
  assert.equal(a.prey,host.team.crew[1])
  guest.s.bag.add('torch',1)
  assert.ok(guest.s.useItem('torch'))
  run(.6)
  for(const v of [host,other])assert.ok(v.team.crew[2].torchLit&&!v.team.crew[2].lit)
  assert.ok(!a.pursuit)
  home.shuttered=false
  run(.6)
  assert.ok(a.pursuit)
  assert.equal(a.prey,host.team.crew[2])
  assert.deepEqual([a.targetX,a.targetZ],[guest.s.x,guest.s.z])
  guest.s.douse();run(.4)
  for(const v of [host,other])assert.equal(v.team.crew[2].torchLit,false)
})

test('The host times a guest snare, checks the whole squad and awards a contested catch only once',()=>{
  const {all,run,land}=together(),[host,guest,other]=all
  const same=()=>{for(const v of all)assert.deepEqual(v.s.snares,host.s.snares)}
  const placed=host.s.survived
  guest.s.bag.add('snare',1)
  assert.ok(guest.s.setSnare(0))
  assert.equal(guest.s.bag.count('snare'),0)
  assert.ok(all.every(v=>!v.s.snares.length),'await the host')
  run(.4);same()
  const [n]=host.s.snares
  assert.deepEqual([n.x,n.y,n.z,n.caught],[40,2,0,false])
  assert.ok(n.readyAt>=placed+120&&n.readyAt<placed+120.2)
  land(guest,15);run(.5)
  guest.s.survived=n.readyAt+10
  guest.s.checkSnares()
  assert.equal(guest.s.snares[0].caught,false,'a guest clock cannot award a catch')
  land(other,n.x+18);run(.5)
  host.s.survived=n.readyAt;run(.4);same()
  assert.ok(!n.caught,'a third squad member at exactly 18 metres is too close')
  land(host,n.x-8);run(.4)
  land(other,n.x+19);run(.4)
  assert.ok(!n.caught,'the host counts too')
  land(host,0);run(.6);same()
  assert.ok(n.caught)
  land(guest,n.x-1);land(other,n.x+1);run(.4)
  for(const v of [guest,other]){
    const focus=v.s.snareFocus(v.s.snares[0])
    assert.match(focus.prompt,/Collect rabbit/)
    assert.ok(focus.use())
    assert.equal(v.s.bag.count('rabbit'),0)
  }
  run(.5);same()
  assert.equal(host.s.snares.length,0)
  assert.deepEqual(all.map(v=>[v.s.bag.count('rabbit'),v.s.bag.count('snare')]),[[0,0],[1,1],[0,0]])
  // A delayed duplicate must not lift a replacement set on the same run.
  assert.ok(guest.s.setSnare());run(.4);same()
  assert.ok(host.s.snares[0].id>n.id)
  other.s.act('liftSnare',n.id);run(.4);same()
  assert.equal(other.s.bag.count('snare'),0)
  assert.equal(host.s.snares.length,1)
})

test('The host refuses a distant placement or lift, refunds the noose and shares an empty pickup',()=>{
  const {all:[host,guest,other],run,land}=together()
  guest.s.bag.add('snare',1)
  guest.s.act('setSnare',0,{x:200,z:120},{snare:1})
  assert.equal(guest.s.bag.count('snare'),0)
  run(.4)
  assert.equal(guest.s.bag.count('snare'),1)
  assert.equal(host.s.snares.length,0)
  host.s.bag.add('snare',1)
  assert.ok(host.s.setSnare())
  run(.4)
  assert.ok(other.s.liftSnare(other.s.snares[0]))
  run(.4)
  assert.equal(host.s.snares.length,1)
  assert.equal(other.s.bag.count('snare'),0)
  land(other,1);run(.4)
  assert.ok(other.s.liftSnare(other.s.snares[0]))
  run(.4)
  assert.equal(other.s.bag.count('snare'),1)
  assert.equal(other.s.bag.count('rabbit'),0)
  for(const v of [host,guest,other])assert.deepEqual(v.s.snares,[])
})

test('Late joins and squad saves take snares from the host even when a returning kit has stale ones',()=>{
  const {all:[host,guest,other],run,land,net}=together()
  guest.s.bag.add('snare',1);guest.s.setSnare();run(.4)
  land(guest,15);run(.5)
  host.s.survived=host.s.snares[0].readyAt;run(.5)
  host.s.bag.add('snare',1);host.s.setSnare();run(.4)
  assert.deepEqual(host.s.snares.map(n=>n.caught),[true,false])
  const saved=json(squadSnapshot(host.s)),next=valley()
  assert.ok(restore(next.world,saved))
  assert.deepEqual(next.s.snares,host.s.snares)
  const late=json(startData(next.s,{late:true}))
  other.world.restart(late.loot);other.s.setWorldMode('classic')
  other.team.enter(late)
  assert.deepEqual(other.s.snares,host.s.snares)
  assert.deepEqual(other.s.notePage.collection,[DROP_BRIEFING])
  const back=json(host.team.start({id:1,name:'Birch',look:'female',late:true},true))
  assert.ok(back.kit)
  back.kit.snares=[[99,20,2,40,1,1]]
  guest.world.restart(back.loot);guest.team.enter(back)
  assert.deepEqual(guest.s.snares,host.s.snares)
  host.team.close()
  const resumed=createTeam({world:next.world,session:net.list[0],resume:saved})
  const [first,second]=next.s.snares
  assert.ok(next.s.liftSnare(second))
  land(next,first.x)
  assert.ok(next.s.liftSnare(first))
  assert.ok(next.s.setSnare())
  assert.ok(next.s.snares[0].id>second.id)
  assert.equal(next.s.act('liftSnare',first.id),false)
  resumed.close()
})
