import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene} from 'three'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'
import {createSupplies} from '../src/wild/supplies.js'
import {createHarvest} from '../src/wild/harvest.js'
import {backpacks} from '../src/wild/inventory.js'
import {arrangeLeaves,card,createGear} from '../src/wild/gear.js'

function open(){
  const land={height:()=>0},space=new SpatialGrid()
  const s=new Expedition(land,space),hut={name:'Cabin',id:0,doors:[]},seen=[]
  let inside=null
  s.shelters={inside:()=>inside,buildings:[hut],reset(){hut.stash=null}}
  s.infected={actors:[],horde:{},step(){}}
  s.fleet={cars:[],reset(){}}
  s.doors=[]
  s.supplies=createSupplies(new Scene(),land,space,{doors:[],loot:[]},{loot:[]})
  Object.assign(s,{phase:'ground',grounded:true,x:60,z:60,y:1.68,pitch:-.54})
  const gear=createGear(s,{close:()=>s.keys.delete('Tab')})
  gear.fx=(...a)=>seen.push(a)
  s.press('Tab');gear.refresh()
  const spot=(area,i)=>{gear.refresh();return gear.plan.places.find(p=>p.area===area&&p.i===i)}
  const to=(area,i)=>{const p=spot(area,i);gear.point(p.x,p.y)}
  return {s,gear,hut,seen,to,spot,enter(){inside=hut;s.claim();gear.refresh()},
    click(area,i,button=0,shift=false){to(area,i);gear.down(button,shift);gear.up(button)},
    pick(area,i,name){
      to(area,i);gear.down(2)
      const o=gear.offer,n=o.list.findIndex(l=>l[0]===name)
      assert.ok(n>=0,name+' is not offered: '+o.list.map(l=>l[0]))
      gear.point(0,0,o.x+.03,o.y-card.title-card.row*(n+.5))
      assert.equal(o.line,n)
      gear.down(0)
    }}
}

test('Both ingredient menus open the guide before crafting, then the gear can switch tools',()=>{
  const {s,gear,pick}=open()
  s.receive({id:'stick',count:2})
  pick('bag',0,'View axe recipe')
  assert.ok(s.crafting.open&&s.crafting.recipe==='axe'&&!s.packOpen)
  s.step(.8);s.press('Enter')
  assert.equal(s.bag.count('stick'),2);assert.equal(s.axe,null)
  s.press('KeyK');s.step(.6);s.press('Tab')
  s.receive({id:'rock'})
  pick('bag',1,'View axe recipe')
  assert.ok(s.crafting.open&&s.crafting.recipe==='axe'&&!s.packOpen&&!s.axe)
  s.step(.8);s.press('Enter');s.step(2.6)
  assert.equal(s.axe,'axe')
  assert.equal(s.bag.count('rock')+s.bag.count('stick'),0)
  assert.equal(s.packOpen,false)
  s.press('Tab');pick('gun',3,'Equip');assert.equal(s.axe,null)
  pick('bag',0,'Equip axe');assert.equal(s.axe,'axe')
  assert.match(gear.words(),/Stone axe/)
})

test('Raw logs move between storage, shoulders and the pack, with a direct shortcut to split them',()=>{
  const {s,enter,pick,hut}=open()
  s.forest={trunks:[]};s.harvest=createHarvest(s)
  enter()
  hut.stash.store.add('log',2)
  pick('stash',0,'Lift to shoulder')
  assert.equal(s.logs,1);assert.equal(hut.stash.store.count('log'),1)
  pick('stash',1,'Take')
  assert.equal(s.pack.log,1);assert.equal(s.pack.wood,0)
  s.bag.add('axe',1)
  pick('bag',0,'View plank recipe')
  assert.ok(!s.packOpen&&s.crafting.open&&s.crafting.recipe==='wood')
  s.step(.85);s.press('Enter');s.step(2.1)
  assert.equal(s.pack.wood,2);assert.equal(s.pack.log,1)
  assert.equal(s.logs,0);assert.equal(s.pack.axe,1)
  s.press('KeyK');s.step(.6);s.press('Tab')
  pick('bag',0,'Drop')
  assert.equal(s.harvest.logs.size,1);assert.equal(s.pack.log,0)
  s.keys.delete('Tab');s.press('KeyE')
  assert.equal(s.logs,1);assert.equal(s.harvest.logs.size,0);assert.equal(s.pack.wood,2)
})

test('Every place on the gear can be pointed at and none overlap',()=>{
  const {s,gear,enter}=open()
  enter()
  for(const worn of [null,...Object.keys(backpacks)]){
    if(worn)s.wear({id:worn})
    const {places,leaves}=arrangeLeaves(s)
    assert.equal(places.filter(p=>p.area==='bag').length,s.bag.size)
    for(const a of places){
      const leaf=a.leaf.plan
      assert.ok(Math.abs(a.lx)+a.w/2<=leaf.w/2&&Math.abs(a.ly)+a.h/2<=leaf.h/2,a.key+' leaves the '+leaf.kind)
      for(const b of places)if(a!==b)assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2-1e-9||Math.abs(a.y-b.y)>=(a.h+b.h)/2-1e-9,a.key+' covers '+b.key)
      gear.refresh();gear.point(a.x,a.y)
      assert.equal(gear.hover?.key,a.key)
    }
    assert.equal(leaves.length,worn?3:2)
  }
})

test('A click picks up and puts down, a drag does both in one go',()=>{
  const {s,gear,click,to}=open()
  s.receive({id:'food',count:3});s.receive({id:'med',count:1})
  click('bag',0)
  assert.deepEqual([gear.held.id,gear.held.n],['food',3])
  click('bag',7)
  assert.equal(gear.held,null);assert.deepEqual(s.bag.cells[7],{id:'food',count:3})
  to('bag',7);gear.down(0);to('bag',1);gear.up(0)
  assert.deepEqual([s.bag.cells[1].id,s.bag.cells[7].id],['food','med'])
  // Right click puts down one at a time.
  click('bag',1);click('bag',4,2);click('bag',5,2)
  assert.equal(gear.held.n,1)
  click('bag',1)
  assert.deepEqual([1,4,5].map(i=>s.bag.cells[i].count),[1,1,1])
})

test('Letting go beside the gear drops it, letting go on a seam does not',()=>{
  const {s,gear,to,seen}=open()
  s.receive({id:'water',count:2})
  to('bag',0);gear.down(0);gear.point(.6,.1);gear.up(0)
  assert.equal(s.pack.water,0);assert.deepEqual(s.supplies.dropped[0].item,{id:'water',count:2})
  assert.equal(seen[0][0],'drop')
  s.receive({id:'med',count:2})
  to('bag',0);gear.down(0);gear.point(0,.2025);gear.up(0)
  assert.equal(s.pack.med,2);assert.equal(gear.held,null)
})

test('The card offers what fits the item and place',()=>{
  const {s,gear,to,pick,enter}=open()
  const list=(area,i)=>{to(area,i);return gear.offers(gear.hover).map(l=>l[0])}
  s.receive({id:'food',count:2});s.receive({id:'ammo',count:30});s.receive({id:'ak',count:9})
  assert.deepEqual(list('bag',0),['Eat','Split in half','Drop one','Drop all 2'])
  assert.deepEqual(list('bag',1),['Split in half','Drop all 30'])
  assert.deepEqual(list('gun',0),['Reload','Unload','Drop'])
  assert.deepEqual(list('gun',3),['Equip'])
  s.hunger=20;pick('bag',0,'Eat')
  assert.equal(s.pack.food,1);assert.equal(s.hunger,75)
  enter()
  assert.deepEqual(list('bag',0),['Eat','Store','Drop'])
  pick('gun',0,'Store')
  assert.deepEqual(list('rack',0),['Take'])
  pick('rack',0,'Take');assert.equal(s.slots[0],'ak')
  pick('gun',0,'Equip');pick('gun',3,'Equip');pick('gun',0,'Equip');pick('gun',0,'Reload')
  assert.equal(s.packOpen,false);assert.equal(s.reload,0)
})

test('A click beside the card puts it away without touching anything',()=>{
  const {s,gear,to}=open()
  s.receive({id:'med',count:1})
  to('bag',0);gear.down(2);assert.ok(gear.offer)
  to('bag',5);gear.point(gear.hover?.x??0,-.15,9,9);gear.down(0);gear.up(0)
  assert.equal(gear.offer,null);assert.equal(gear.held,null);assert.equal(s.pack.med,1)
})

test('Something eaten with its key while in the hand does not come back',()=>{
  const {s,gear,click}=open()
  s.receive({id:'food',count:1})
  click('bag',0);assert.equal(gear.held.id,'food')
  s.hunger=10;s.press('Digit6');gear.refresh()
  assert.equal(gear.held,null)
  click('bag',3);assert.equal(s.pack.food,0)
})

test('Shift and click moves things to storage and the wheel reaches every row',()=>{
  const {s,gear,hut,click,enter,spot}=open()
  enter()
  for(let i=0;i<30;i++){s.receive({id:'wood',count:4});click('bag',0,0,true)}
  assert.equal(hut.stash.pack.wood,120);assert.equal(s.pack.wood,0)
  assert.ok(!spot('stash',29))
  gear.wheel(1);gear.wheel(1);gear.wheel(1);gear.wheel(1)
  assert.equal(gear.scroll,gear.rows-4)
  click('stash',29,0,true)
  assert.equal(s.pack.wood,4)
})
