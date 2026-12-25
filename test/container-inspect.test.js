import test from 'node:test'
import assert from 'node:assert/strict'
import {squad,valley} from './helpers/coop-squad.mjs'
import {createWorldContent,TYPES} from '../src/wild/world-content.js'
import {arrangeLeaves,createGear,leafKindFor,card} from '../src/wild/gear.js'
import {columns,createStash,goods} from '../src/wild/inventory.js'
import {restore,snapshot} from '../src/wild/run-save.js'
import {BoxGeometry,Mesh,MeshStandardMaterial} from 'three'
import {gloves} from '../src/wild/arms-rig.js'
import {createGearView} from '../src/wild/gear-view.js'

const stack=(id,count=1)=>({id,count})
function attach(s){
  s.worldContent=createWorldContent(7,{land:s.land})
  s.openPack=()=>s.press('Tab')
  s.closePack=()=>{s.closeContainer();s.keys.delete('Tab')}
}
function near(s,box){
  Object.assign(s,{phase:'ground',grounded:true,x:box.x,y:box.y+.87,z:box.z+1.1,yaw:0,pitch:-.67})
}
function fixture(items=[],open=true){
  const v=valley(),{s}=v
  attach(s)
  const box=s.worldContent.containers.list.find(b=>b.type==='crate'&&!b.lock&&!b.note&&!b.page)
  near(s,box)
  Object.assign(box,{items,opened:open})
  if(open)assert.ok(s.inspectBox(box))
  const gear=createGear(s,{close:s.closePack})
  const point=(area,i)=>{
    gear.refresh()
    const p=gear.plan.places.find(p=>p.area===area&&p.i===i)
    assert.ok(p,area+' '+i)
    gear.point(p.x,p.y)
    assert.equal(gear.hover.key,p.key)
  }
  const click=(area,i,shift=false)=>{point(area,i);gear.down(0,shift);gear.up(0)}
  const pick=(area,i,name)=>{
    point(area,i);gear.down(2)
    const o=gear.offer,line=o.list.findIndex(([label])=>label===name)
    assert.ok(line>=0,name)
    gear.point(0,0,o.x+.025,o.y-card.title-card.row*(line+.5))
    gear.down(0);gear.up(0)
  }
  return {...v,box,gear,point,click,pick}
}

test('A completed search opens the gear, E looks again, Shift+E empties it and E can still leave supplies',()=>{
  const {s,box}=fixture([stack('med',2)],false)
  assert.equal(s.worldFocus().container,box)
  s.press('KeyE')
  assert.ok(s.searchState&&!s.openContainer)
  s.workHands(3)
  assert.equal(s.openContainer,box);assert.ok(s.packOpen)
  assert.equal(s.storage(),box);assert.equal(s.locker().container,box)
  s.closePack()
  assert.match(s.worldPrompt(),/Look inside.*1 item.*Take all/)
  s.press('KeyE')
  assert.equal(s.openContainer,box);assert.equal(s.pack.med,0)
  s.closePack();s.keys.add('ShiftLeft');s.press('KeyE');s.keys.delete('ShiftLeft')
  assert.deepEqual(box.items,[]);assert.equal(s.pack.med,2)
  assert.match(s.worldPrompt(),/Empty/)
  s.press('KeyE');assert.equal(s.openContainer,box)
  assert.ok(s.transfer('bag',0,1));assert.deepEqual(box.items,[stack('med')])
})

test('Pinned paper takes priority and the next look does not repeat the search',()=>{
  const {s}=fixture([],false),box=s.crate('clinic.drawer')
  near(s,box);s.search(box);s.workHands(4)
  assert.ok(box.opened&&s.notePage.open)
  assert.ok(!s.openContainer&&!s.packOpen)
  s.paper.close()
  s.boxFocus(box).use()
  assert.equal(s.openContainer,box);assert.ok(!s.searchState)
})

test('An inspection respects reach, busy hands, water, and the pack and survivor lifecycle',()=>{
  const {s,box}=fixture([],false)
  assert.equal(s.inspectBox(box),false)
  box.opened=true
  for(const condition of [{item:stack('rock')},{hidden:true},{sealed:true}])
    assert.equal(s.inspectBox({...box,...condition}),false)
  for(const field of ['down','swimming','chore','sleeping','transit','vehicle','mapOpen','skinning']){
    const value=s[field];s[field]=true;assert.equal(s.inspectBox(box),false,field);s[field]=value
  }
  s.grounded=false;assert.equal(s.inspectBox(box),false);s.grounded=true
  s.x+=4;assert.equal(s.inspectBox(box),false)
  near(s,box);s.inspectBox(box)
  let closed=0
  s.closePack=()=>{closed++;s.keys.delete('Tab')}
  s.z=box.z+3.21;s.physics(1/240)
  assert.equal(closed,1);assert.ok(!s.openContainer&&!s.packOpen)
  near(s,box);s.inspectBox(box);s.keys.delete('Tab');s.physics(1/240)
  assert.equal(s.openContainer,null)
  near(s,box);s.inspectBox(box);s.clear();assert.equal(s.openContainer,null)
  s.inspectBox(box);s.embark('climb',[[0,0],[2,2]],2);assert.equal(s.openContainer,null)
  s.transit=null;s.inspectBox(box);s.collapse('cold');assert.equal(s.openContainer,null)
  s.revive();s.inspectBox(box);s.perish();assert.equal(s.openContainer,null)
  near(s,box);s.inspectBox(box);s.reset();assert.equal(s.openContainer,null)
})

test('Keep local positions, take a partial stack into an exact pocket, leave it in another cell and swap stacks',()=>{
  const {s,box}=fixture([stack('med',2),stack('ammo9',23),stack('cloth',3)])
  const st=s.storeOf('stash')
  assert.ok(s.arrange('stash',1,'stash',8))
  assert.ok(s.arrange('stash',8,'bag',6,9))
  assert.deepEqual(s.bag.cells[6],stack('ammo9',9))
  assert.deepEqual(st.cells[8],stack('ammo9',14))
  assert.deepEqual(box.items,[stack('med',2),stack('ammo9',14),stack('cloth',3)])
  assert.ok(s.arrange('bag',6,'stash',9,4))
  assert.deepEqual(st.cells[9],stack('ammo9',4));assert.deepEqual(st.cells[8],stack('ammo9',14))
  assert.equal(box.items[1].count,18)
  assert.ok(s.arrange('stash',0,'bag',6))
  assert.deepEqual(s.bag.cells[6],stack('med',2));assert.deepEqual(st.cells[0],stack('ammo9',5))
  assert.deepEqual(box.items,[stack('ammo9',23),stack('cloth',3)])
  assert.ok(s.transfer('stash',8,2))
  assert.deepEqual(st.cells[8],stack('ammo9',12));assert.deepEqual(st.cells[9],stack('ammo9',4))
  s.tidy('stash');assert.equal(st.count('ammo9'),21)
  assert.deepEqual(st.cells[3],stack('cloth',3))
})

test('The mouse handles drag, contextual partial takes, quick leave, and the physical Take All tab',()=>{
  const {s,box,gear,point,click,pick,told}=fixture([stack('ammo45',11),stack('food',2),stack('metal')])
  gear.refresh();assert.match(gear.caption(),/Shift \+ click.*Take \/ Leave/)
  pick('stash',0,'Take half');assert.equal(s.bag.count('ammo45'),5)
  pick('stash',0,'Take one');assert.equal(box.items[0].count,5)
  point('stash',1);gear.down(0);point('bag',7);gear.up(0)
  assert.deepEqual(s.bag.cells[7],stack('food',2));assert.equal(box.items.length,2)
  pick('bag',7,'Leave in '+box.name)
  assert.equal(s.bag.cells[7],null);assert.deepEqual(box.items.at(-1),stack('food',2))
  click('stash',2,true);assert.equal(s.bag.count('metal'),1)
  click('takeAll','stash');assert.deepEqual(box.items,[])
  assert.equal(s.bag.count('ammo45'),11);assert.equal(s.pack.food,2);assert.ok(told.includes('pickup'))
})

test('The rack preserves magazines including empty ones, exact compatible slots, and the carried gun on swaps',()=>{
  const {s,box,gear,click,pick}=fixture([stack('ak',17),stack('usp',0),stack('ammo762',6)])
  s.receive(stack('scout',4))
  assert.equal(s.rack({rack:0},{gun:2}),false)
  assert.equal(s.rack({rack:2},{gun:0}),false)
  click('rack',0);click('gun',1)
  assert.equal(s.slots[1],'ak');assert.equal(s.ammo.ak,17)
  pick('rack',2,'Equip');assert.equal(s.slots[2],'usp');assert.equal(s.ammo.usp,0)
  click('gun',1,true);assert.deepEqual(s.locker().slots[1],stack('ak',17))
  assert.ok(s.rack({rack:1},{gun:0}))
  assert.equal(s.slots[0],'ak');assert.equal(s.ammo.ak,17)
  assert.deepEqual(s.locker().slots[1],stack('scout',4))
  click('gun',2,true)
  assert.deepEqual(box.items,[stack('ammo762',6),stack('scout',4),stack('usp',0)])
  assert.equal(gear.at({area:'gun',i:2}),null)
  assert.ok(s.rack({gun:0},{rack:1}))
  assert.equal(s.slots[0],'scout');assert.equal(s.ammo.scout,4)
  assert.deepEqual(s.locker().slots[1],stack('ak',17))
})

test('Take All leaves overflow and spare weapons in place and a found backpack can be worn',()=>{
  const {s,box}=fixture([stack('food',7),stack('med'),stack('mp5',17)])
  s.receive(stack('ak',20));s.receive(stack('scout',5))
  s.bag.add('hatchet',9)
  s.takeAll(box)
  assert.equal(s.pack.food,3);assert.deepEqual(box.items,[stack('food',4),stack('med'),stack('mp5',17)])
  assert.ok(!s.supplies.dropped.length)
  box.items.push(stack('daypack'));s.locker()
  assert.ok(s.transfer('stash',2));assert.equal(s.worn,'daypack')
  box.items.push(stack('ruck'));s.locker()
  assert.ok(s.transfer('stash',2));assert.equal(s.worn,'ruck')
  assert.deepEqual(box.items.at(-1),stack('daypack'));assert.equal(s.bag.count('hatchet'),9)
})

test('An empty worn pack can be left behind without losing any pocket contents',()=>{
  const {s,box,pick,click}=fixture([])
  s.wear({id:'assault'});s.bag.cells[12]=stack('rope');s.bag.cells[0]=stack('cloth',2)
  assert.equal(s.leavePack(),false)
  assert.ok(s.arrange('bag',12,'bag',4))
  pick('worn',0,'Leave in '+box.name)
  assert.equal(s.worn,null);assert.deepEqual(box.items,[stack('assault')])
  click('stash',0,true)
  assert.equal(s.worn,'assault');assert.deepEqual(box.items,[])
  assert.deepEqual(s.bag.cells[4],stack('rope'));assert.deepEqual(s.bag.cells[0],stack('cloth',2))
})

test('A claimed base stays separate and player-made supplies, stacks and magazines survive a real run save',()=>{
  const {s,box}=fixture([])
  const room={id:1,stash:createStash()};s.home=()=>room
  s.bag.add('bandage',2);s.bag.add('wood',3);s.receive(stack('usp',0))
  s.transfer('bag',0);s.transfer('bag',1,2);s.rack({gun:2},{rack:2})
  s.closePack();assert.equal(s.locker(),room.stash);assert.ok(!room.stash.cells.some(Boolean))
  const data=JSON.parse(JSON.stringify(snapshot(s))),next=valley()
  attach(next.s);assert.ok(restore(next.world,data))
  assert.deepEqual(next.s.crate(box.id).items,[stack('bandage',2),stack('wood',2),stack('usp',0)])
  assert.equal(next.s.bag.count('wood'),1);assert.equal(next.s.bag.count('bandage'),0)
  assert.equal(next.s.openContainer,null)
})

test('Host and two guests see live contents, keep individual arrangements, and settle an exchange exactly once',()=>{
  const {all,run,land,quiet}=squad(3,attach)
  const [host,guest,other]=all.map(v=>v.s)
  const id=host.worldContent.containers.list.find(b=>b.type==='crate'&&!b.lock&&!b.note&&!b.page).id
  const box=host.crate(id)
  quiet()
  for(const v of all)land(v,box.x,box.z+1)
  run(.35)
  box.items=[stack('wire',3),stack('ak',9),stack('food',2)]
  guest.search(guest.crate(id));guest.workHands(4)
  assert.ok(!guest.openContainer)
  run(.42)
  assert.ok(guest.packOpen);assert.equal(guest.openContainer,guest.crate(id))
  for(const s of [host,other])assert.ok(s.inspectBox(s.crate(id)))
  const gear=createGear(other)
  gear.refresh()
  other.arrange('stash',1,'stash',7);gear.refresh()
  guest.bag.add('bandage',2)
  guest.receive(stack('mp5',13))
  assert.ok(guest.arrange('stash',0,'bag',6,2))
  assert.ok(guest.arrange('bag',0,'stash',5,1))
  assert.ok(guest.rack({rack:0},{gun:0}))
  assert.equal(guest.bag.cells[6],null)
  run(.4);gear.refresh()
  assert.equal(guest.bag.cells[6].count,2)
  assert.deepEqual(guest.storeOf('stash').cells[5],stack('bandage'))
  assert.equal(guest.slots[0],'ak');assert.equal(guest.ammo.ak,9)
  assert.deepEqual(gear.at({area:'stash',i:7}),stack('food',2))
  assert.deepEqual(gear.at({area:'rack',i:0}),stack('mp5',13))
  for(const s of [host,guest,other])assert.deepEqual(s.crate(id).items,[stack('wire'),stack('food',2),stack('bandage'),stack('mp5',13)])
  assert.ok(host.transfer('stash',0));run(.45);gear.refresh()
  assert.equal(gear.at({area:'stash',i:0}),null)
  assert.equal(guest.storeOf('stash').count('wire'),0)
  assert.equal(host.bag.count('wire'),1)
  // A losing exchange must refund the exact gun and its magazine.
  assert.ok(guest.rack({rack:0},{gun:0}));assert.ok(host.rack({rack:0},{gun:1}))
  run(.4);gear.refresh()
  assert.equal(guest.slots[0],'ak');assert.equal(guest.ammo.ak,9)
  assert.equal(host.slots[1],'mp5');assert.equal(host.ammo.mp5,13)
  assert.equal(gear.at({area:'rack',i:0}),null)
  assert.equal(guest.pendingLoot.size,0)
})

test('Rejected deposits keep their original pocket, and host checks limits and distance',()=>{
  const {s,box}=fixture([stack('ammo',998)])
  s.bag.cells[7]=stack('ammo',2)
  assert.equal(s.transfer('bag',7),false)
  assert.deepEqual(s.bag.cells[7],stack('ammo',2));assert.equal(box.items[0].count,998)
  s.bag.cells[4]={id:'jerrycan',count:1,litres:1.5}
  assert.equal(s.transfer('bag',4),false);assert.equal(s.bag.cells[4].litres,1.5)
  for(const give of [stack('unknown'),stack('knife'),stack('ak',31),stack('food',-1),stack('food',1.5)])
    assert.equal(s.worldAction('return',box.id,{give}).ok,false)
  assert.equal(s.worldAction('return',box.id,{give:stack('med')},{x:box.x+6,z:box.z}).ok,false)
  assert.deepEqual(box.items,[stack('ammo',998)])
})

test('Each physical interior uses its own compact plan, fits its labels and keeps room for another stack',()=>{
  const groups={
    woodCrate:['crate','buriedCache','shelf','shippingContainer'],metalBox:['toolbox','baitLocker','supplyDrum'],
    woodDrawer:['drawer','cabinet'],medTray:['medCabinet'],fridgeShelf:['fridge'],
    tacLocker:['locker','armoryCage','supplyPod'],trunkMat:['wreckTrunk','glovebox']
  }
  assert.deepEqual(Object.values(groups).flat().sort(),Object.keys(TYPES).sort())
  const {s,box}=fixture([])
  const gear=createGear(s),mat=new MeshStandardMaterial()
  const mats=Object.fromEntries(['cloth','rubber','camo','plastic','metal','leather','wood'].map(key=>[key,mat]))
  const view=createGearView({hands:gloves(mats),mats},()=>new Mesh(new BoxGeometry(),mat),null,gear)
  s.packProgress=1
  for(const [kind,types] of Object.entries(groups))for(const type of types){
    s.inspectBox({...box,type,id:type})
    const plan=arrangeLeaves(s).leaves.at(-1).plan
    assert.equal(leafKindFor(s.locker()),kind)
    assert.equal(plan.kind,kind);assert.ok(plan.interior)
    view.render({clearDepth(){},render(){}},s,16/9,.016)
    const tray=view.scene.getObjectsByProperty('name',kind).find(o=>o.visible)
    assert.ok(tray?.visible,kind)
    const front=tray.children[0]
    front.geometry.computeBoundingBox()
    const {min,max}=front.geometry.boundingBox
    assert.ok(max.z-min.z>.016&&front.material.map,kind+' needs a physical lip and a painted floor')
    const rows=['drawer','cabinet','medCabinet','glovebox'].includes(type)?2:['shippingContainer','armoryCage','supplyPod'].includes(type)?4:3
    assert.equal(plan.places.filter(p=>p.area==='stash').length,rows*columns)
    assert.equal(plan.places.filter(p=>p.area==='rack').length,3)
    assert.ok(plan.places.some(p=>p.area==='takeAll')&&!plan.places.some(p=>p.area==='sort'))
    for(const p of plan.places){
      assert.ok(Math.abs(p.x)+p.w/2<=plan.w/2&&Math.abs(p.y)+p.h/2<=plan.h/2)
      for(const q of plan.places)if(p!==q)
        assert.ok(Math.abs(p.x-q.x)>=(p.w+q.w)/2-1e-8||Math.abs(p.y-q.y)>=(p.h+q.h)/2-1e-8)
    }
  }
  assert.equal(leafKindFor(createStash()),'box')
  s.inspectBox({...box,type:'drawer',items:Object.keys(goods).slice(0,21).map(id=>stack(id))})
  gear.refresh();gear.wheel(1)
  assert.equal(gear.rows,5)
  assert.ok(gear.plan.places.some(p=>p.area==='stash'&&p.i===20))
})
