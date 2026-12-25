// Firearms are scarce in a survival run, each takes its own rounds, and a
// workbench is where they are brought back, taken apart and fed. Classic runs
// keep the free guns and the one shared pool of ammunition.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {squad,startData,valley} from './helpers/coop-squad.mjs'
import {Expedition,SpatialGrid,firearms,guns} from '../src/wild/simulation.js'
import {createStash,goods} from '../src/wild/inventory.js'
import {categoryTabs,discoveredRecipes} from '../src/wild/crafting.js'
import {createLand,posts} from '../src/wild/land.js'
import {foragedWith} from '../src/wild/harvest.js'
import {ARMS,LANDMARKS,LOOT,LOOT_IDS,TYPES,createContainers,createReplenish,openContainer,returnItem,stepWorldReplenish} from '../src/wild/world-content.js'
import {dayLength} from '../src/wild/weather.js'
import {ammoForGun,caliberAmmoIds,craftRecipe,gunAmmo,gunForAmmo,isCaliberAmmo,recipeById,recipeStatus,recipes,survivalGoods} from '../src/wild/survival-catalog.js'

const {caches,createSupplies}=await import('../src/wild/supplies.js')
const {restore,snapshot}=await import('../src/wild/run-save.js')
const json=x=>JSON.parse(JSON.stringify(x))
const isGun=id=>firearms.includes(id)
const carriedRounds=s=>Object.fromEntries(['ammo',...caliberAmmoIds].map(id=>[id,s.bag.count(id)]).filter(([,n])=>n))
const long=firearms.filter(id=>!guns[id].pistol)

// Someone on their feet with an empty pack. The garage has a workbench.
const bench=LANDMARKS.crossroadsGarage
function survivor({mode='survival',at=bench,worn='ruck'}={}){
  const events=[],land={height:()=>2},dropped=[]
  const s=new Expedition(land,new SpatialGrid(),(name,hit)=>events.push([name,hit]),{worldMode:mode})
  Object.assign(s,{phase:'ground',grounded:true,altitude:0,x:at.x,z:at.z,y:3.68,vx:0,vy:0,vz:0,draw:1})
  if(worn)s.wear({id:worn})
  s.supplies={dropped,drop(who,item){dropped.push({...item});return item},update(){},focus(){return null},use(){return false},seed:1}
  s.message=''
  const heard=name=>events.filter(([e])=>e===name).length
  const tick=(seconds,dt=1/120)=>{for(let i=0;i<Math.round(seconds/dt);i++)s.handleGun(dt)}
  const reload=()=>{s.press('KeyR');tick(4)}
  // One pull of the trigger, with the action given time to settle.
  const shoot=()=>{s.draw=1;s.fireAge=9;s.tap=true;s.handleGun(1/120)}
  return {s,events,dropped,heard,tick,reload,shoot}
}
const field={x:-60,z:-300}
// The real number of cabins and outposts, and a town on each side of the ridge.
function shelves(mode){
  const land={height:()=>0},space=new SpatialGrid()
  const houses=Array.from({length:37},(_,i)=>({x:i<27?10*i:360+10*(i-27),z:90,door:{nx:0,nz:1,height:2,y:1}}))
  const cabins={houses,loot:houses.flatMap(({x,z})=>[0,1,2,3].map(i=>({x:x+i,y:.9,z})))}
  const town={doors:[],loot:Array.from({length:240},(_,i)=>({x:i<180?i*1.5-100:360+(i-180),y:.9,z:-100}))}
  const supplies=createSupplies(new Scene(),land,space,town,cabins)
  if(mode)supplies.setWorldMode(mode)
  return supplies
}
const contents=supplies=>supplies.items.map(p=>p.item&&{...p.item})
const count=(items,id)=>items.reduce((n,i)=>n+(i?.id===id?i.count??1:0),0)

test('Every firearm has one caliber of its own, and every caliber one firearm',()=>{
  assert.deepEqual(gunAmmo,{usp:'ammo45',mp5:'ammo9',shotgun:'ammo12g',ak:'ammo762',carbine:'ammo556',scout:'ammo308'})
  assert.deepEqual(Object.keys(gunAmmo).sort(),[...firearms].sort())
  assert.deepEqual(caliberAmmoIds,Object.values(gunAmmo));assert.equal(new Set(caliberAmmoIds).size,6)
  for(const id of firearms){
    assert.equal(gunForAmmo(ammoForGun(id)),id);assert.ok(isCaliberAmmo(ammoForGun(id)))
    assert.equal(survivalGoods[ammoForGun(id)].caliberFor,id)
  }
  for(const id of ['ammo','knife','brass','bow',undefined]){assert.equal(isCaliberAmmo(id),false);assert.equal(gunForAmmo(id),null)}
  assert.equal(ammoForGun('knife'),null)
  const stacks={ammo45:36,ammo9:50,ammo12g:18,ammo762:45,ammo556:45,ammo308:20,gunParts:4,gunpowder:8,brass:24}
  for(const [id,n] of Object.entries(stacks))assert.equal(goods[id].stack,n,id)
  assert.deepEqual(Object.keys(goods).slice(0,14),['med','food','water','ammo','wood','metal','hardware','hatchet','stick','rock','axe','venison','rabbit','log'])
})

// ------------------------------------------------------------------ shelves

test('Survival shelves hold no firearm and no loose ammunition, in the same places as before',()=>{
  const hard=shelves('survival'),classic=shelves()
  assert.deepEqual([hard.worldMode,classic.worldMode],['survival','classic'])
  const places=s=>s.items.map(p=>[p.x,p.y,p.z,p.angle,!!p.oneShot])
  assert.deepEqual(places(hard),places(classic))
  for(const seed of [null,...Array(40).keys()]){
    hard.reset(seed);classic.reset(seed)
    assert.deepEqual(places(hard),places(classic))
    const items=contents(hard)
    for(const {id,count=1} of items){
      assert.ok(!isGun(id)&&id!=='ammo','seed '+seed+' left a '+id)
      assert.ok(goods[id]?count<=goods[id].stack:id==='daypack'||id==='assault'||id==='ruck',id)
    }
    // The three outposts are the only shelves with live rounds, one short box each.
    assert.deepEqual(items.filter(i=>isCaliberAmmo(i.id)).map(i=>[i.id,i.count]).sort(),[['ammo308',3],['ammo556',4],['ammo762',4]])
    // Three outposts, and one town weapon spot in twelve.
    assert.equal(count(items,'gunParts'),3+4)
    // A bow, its string and its fletching are never short.
    assert.ok(count(items,'rope')>=5&&count(items,'twine')>=8&&count(items,'feather')>=24)
    assert.ok(count(items,'brass')>0&&count(items,'gunpowder')>0)
    // Food, water and dressings are untouched.
    const other=contents(classic)
    for(const id of ['food','wood','hardware','metal','ruck','assault','daypack'])assert.equal(count(items,id),count(other,id),id)
    assert.ok(other.filter(i=>isGun(i.id)).length>80&&count(other,'ammo')>1000)
  }
})

test('The landing caches start a bow and a camp, never a gunfight',()=>{
  const kit=[['cloth:2','med:1','rope:1'],['feather:3','flare:2','water:1']]
  for(const supplies of [shelves('survival')])for(let seed=0;seed<30;seed++){
    supplies.reset(seed)
    caches.forEach(([x,z],i)=>{
      const lid=supplies.items.filter(p=>p.z===z&&Math.abs(p.x-x)<.7)
      assert.deepEqual(lid.map(({item})=>item.id+':'+(item.count??1)).sort(),kit[i])
    })
  }
  // The outposts, as first laid out.
  const supplies=shelves('survival')
  supplies.reset(null)
  for(const [i,{x,z}] of posts.entries()){
    const near=supplies.items.filter(p=>Math.hypot(p.x-x,p.z-z)<4.2).map(p=>p.item.id)
    assert.ok(['gunParts',['ammo556','ammo308','ammo762'][i],'med'].every(id=>near.includes(id)),near.join())
  }
})

test('Classic shelves are the same whether or not a survival run came first',()=>{
  const plain=shelves(),back=shelves('survival')
  for(const seed of [null,0,7,93]){
    plain.reset(seed);back.setWorldMode('survival');back.reset(seed);back.setWorldMode('classic')
    assert.deepEqual(contents(back),contents(plain))
    back.reset(seed);assert.deepEqual(contents(back),contents(plain))
  }
  plain.reset(5)
  for(const [,z] of caches)assert.deepEqual(plain.items.filter(p=>p.z===z).map(({item})=>item.id+':'+(item.count??1)).sort(),['ammo:12','med:1','usp:7'])
})

test('Changing the mode lays out what nobody has touched and leaves the rest alone',()=>{
  const supplies=shelves(),fresh=shelves('survival')
  supplies.reset(12);fresh.reset(12)
  const taken=supplies.items[3],swapped=supplies.items[8]
  supplies.put(taken,null,290);supplies.put(swapped,{id:'food',count:1})
  assert.equal(supplies.setWorldMode('survival'),'survival')
  assert.equal(taken.item,null);assert.equal(taken.restock,290);assert.deepEqual(swapped.item,{id:'food',count:1})
  const expected=contents(fresh),now=contents(supplies)
  for(const i of now.keys())if(i!==3&&i!==8)assert.deepEqual(now[i],expected[i])
  // The simulation passes its own mode on, and a new flight keeps it.
  const {s,world}=valley()
  s.setWorldMode('survival');assert.equal(s.supplies.worldMode,'survival')
  world.restart();assert.ok(!s.supplies.items.some(p=>isGun(p.item.id)||p.item.id==='ammo'))
  s.setWorldMode('classic');world.restart();assert.ok(s.supplies.items.some(p=>isGun(p.item.id)))
})

test('Pickup prompts name the caliber',()=>{
  const {s}=valley()
  s.setWorldMode('survival')
  Object.assign(s,{phase:'ground',grounded:true,x:300,z:300,y:3.68,yaw:0,pitch:-.9})
  const look=item=>{
    const p=s.supplies.leave({x:300,y:2,z:299},item),text=s.supplies.prompt(s)
    s.supplies.take(p.key)
    return text
  }
  assert.equal(look({id:'ammo762',count:6}),'Take 6 × 7.62×39mm')
  assert.equal(look({id:'ammo308',count:1}),'Take 1 × .308 Win')
  assert.equal(look({id:'gunParts',count:1}),'Take Firearm parts')
  s.receive({id:'ak',count:3})
  assert.equal(look({id:'ak',count:6}),'Strip 6 × 7.62×39mm from AK-47')
  s.setWorldMode('classic')
  assert.equal(look({id:'ak',count:6}),'Strip 6 ammo from AK-47')
  assert.equal(look({id:'ammo',count:12}),'Take 12 ammo')
})

// ---------------------------------------------------------------------- bow

test('One stick gives away the bow and its arrows, and sticks bring what they need',()=>{
  const {s}=survivor({at:field,worn:null})
  assert.ok(!s.survival.discovered.has('bow'))
  s.receive({id:'stick',count:1})
  assert.ok(s.survival.discovered.has('bow')&&s.survival.discovered.has('arrow'))
  assert.ok(discoveredRecipes(s,'gear').includes('bow'))
  // The first cache and a few sticks are enough to hunt with.
  for(const item of [{id:'rope'},{id:'feather',count:3},{id:'stick',count:3},{id:'rock',count:1}])s.receive(item)
  assert.ok(craftRecipe(s,'bow').ok&&craftRecipe(s,'arrow').ok)
  assert.deepEqual([s.bag.count('bow'),s.bag.count('arrow')],[1,4])
  // Classic runs still learn it from cord.
  const old=survivor({mode:'classic',at:field,worn:null}).s
  old.receive({id:'stick',count:2});old.takeStock()
  assert.ok(!old.survival.discovered.has('bow'))
  old.receive({id:'rope'});assert.ok(old.survival.discovered.has('bow'))

  const found={},n=20000
  for(let id=0;id<n;id++){const k=foragedWith(id,'stick');found[k]=(found[k]??0)+1/n}
  for(const [id,share] of [['fiber',.28],['feather',.18],['herbs',.12]])assert.ok(Math.abs(found[id]-share)<.02,id+' '+found[id])
  assert.deepEqual(Object.keys(found).sort(),['feather','fiber','herbs','null'])
})

// ---------------------------------------------------------------- calibers

test('In a survival run a gun loads its own caliber and nothing else',()=>{
  for(const id of firearms){
    const {s,reload,heard}=survivor({at:field}),own=gunAmmo[id]
    s.receive({id,count:0})
    assert.equal(s.weapon,id);assert.equal(s.ammoId(),own);assert.equal(s.ammoId(id),own)
    // Every other caliber, and the old shared kind.
    for(const other of ['ammo',...caliberAmmoIds])if(other!==own)s.bag.add(other,10)
    const before=carriedRounds(s)
    assert.equal(s.reserveFor(),0);assert.equal(s.reserve,0)
    reload()
    assert.equal(s.ammo[id],0);assert.ok(s.reload<0);assert.deepEqual(carriedRounds(s),before)
    assert.equal(s.message,'No '+goods[own].name+' in pack');assert.equal(heard('empty'),1);assert.equal(heard('reload'),0)
    s.receive({id:own,count:guns[id].cap+2})
    assert.equal(s.reserveFor(id),guns[id].cap+2);assert.equal(s.reserve,guns[id].cap+2)
    reload()
    assert.equal(s.ammo[id],guns[id].cap);assert.equal(s.bag.count(own),2)
    for(const [other,n] of Object.entries(before))assert.equal(s.bag.count(other),n,other)
  }
})

test('.45 feeds the USP and not the AK, and 7.62 the AK and not the USP',()=>{
  const {s,reload}=survivor({at:field})
  s.receive({id:'ak',count:0});s.receive({id:'usp',count:0});s.bag.add('ammo45',8)
  // Too few rounds to fill either magazine, and old plain ones to tempt it.
  s.bag.add('ammo',40)
  s.equip('ak');reload();assert.deepEqual([s.ammo.ak,s.bag.count('ammo45')],[0,8])
  s.equip('usp');reload();assert.deepEqual([s.ammo.usp,s.bag.count('ammo45')],[8,0])
  s.bag.add('ammo762',9)
  s.ammo.usp=0;reload();assert.deepEqual([s.ammo.usp,s.bag.count('ammo762')],[0,9])
  s.equip('ak');reload();assert.deepEqual([s.ammo.ak,s.bag.count('ammo762')],[9,0])
  // With no gun out, the readout is every round carried. The knife has none.
  assert.equal(s.bag.count('ammo'),40)
  s.bag.add('ammo9',4);s.bag.add('ammo308',3)
  s.equip('knife')
  assert.equal(s.reserve,7);assert.equal(s.ammoId(),null);assert.equal(s.reserveFor('knife'),0);assert.equal(s.ammoId('bow'),null)
})

test('Rounds taken away during a reload do not appear in the magazine',()=>{
  const {s,tick}=survivor({at:field})
  s.receive({id:'mp5',count:0});s.bag.add('ammo9',12)
  s.press('KeyR');tick(1);assert.ok(s.reload>0)
  s.bag.remove('ammo9',9);tick(3)
  assert.equal(s.ammo.mp5,3);assert.equal(s.bag.count('ammo9'),0)
})

test('Classic runs keep the shared pool, and use up marked rounds first',()=>{
  const {s,reload,heard}=survivor({mode:'classic',at:field})
  s.receive({id:'ak',count:0})
  assert.equal(s.ammoId(),'ammo')
  reload();assert.equal(s.message,'No ammo in pack');assert.equal(heard('empty'),1)
  s.receive({id:'ammo',count:40});assert.equal(s.message,'+40 ammo   ·   40 in reserve')
  assert.equal(s.reserve,40);reload();assert.deepEqual([s.ammo.ak,s.reserve],[30,10])
  s.bag.add('ammo762',6);s.ammo.ak=20
  assert.equal(s.ammoId(),'ammo762');assert.equal(s.reserveFor(),16);assert.equal(s.reserve,10,'the legacy total is the shared pool')
  reload();assert.deepEqual([s.ammo.ak,s.bag.count('ammo762'),s.bag.count('ammo')],[30,0,6])
  s.receive({id:'usp',count:0});reload();assert.deepEqual([s.ammo.usp,s.reserve],[6,0])
  s.reserve=25;assert.equal(s.bag.count('ammo'),25)
  // Marked rounds of another gun stay where they are.
  s.bag.set('ammo',0);s.bag.add('ammo308',5);s.ammo.usp=0;reload();assert.equal(s.ammo.usp,0)
  s.unload(2);s.ammo.usp=4;assert.ok(s.unload(2));assert.equal(s.bag.count('ammo'),4)
})

test('Unloading, salvaging and overfull magazines give back the exact caliber',()=>{
  for(const id of firearms){
    const {s}=survivor({at:field}),own=gunAmmo[id],{cap}=guns[id]
    s.receive({id,count:cap+4})
    assert.deepEqual([s.ammo[id],s.bag.count(own)],[cap,4],id)
    assert.ok(s.unload(s.slots.indexOf(id)));assert.deepEqual([s.ammo[id],s.bag.count(own)],[0,cap+4])
    assert.equal(s.receive({id,count:3}),null);assert.equal(s.bag.count(own),cap+7)
    assert.equal(s.message,'Salvaged 3 × '+goods[own].name)
    assert.deepEqual(Object.keys(carriedRounds(s)),[own])
    assert.equal(s.receive({id,count:0}),false)
    // Both teach how to load more of the same.
    assert.ok(s.survival.discovered.has(recipes.find(r=>r.output===own).id))
  }
  const {s}=survivor({at:field})
  s.receive({id:'ak',count:2});s.receive({id:'ak',count:6});assert.equal(s.message,'Salvaged 6 × 7.62×39mm')
  s.receive({id:'ammo762',count:5});assert.equal(s.message,'+5 × 7.62×39mm   ·   11 in pack')
})

test('A pack with no room for the caliber leaves the rounds in the gun',()=>{
  const {s}=survivor({at:field,worn:null})
  s.receive({id:'scout',count:5})
  for(let i=0;i<s.bag.size;i++)s.bag.cells[i]={id:'boltcutters',count:1}
  assert.equal(s.unload(0),false);assert.equal(s.ammo.scout,5)
  assert.equal(s.receive({id:'scout',count:3}),false)
  s.bag.cells[0]={id:'ammo308',count:19}
  assert.deepEqual(s.receive({id:'scout',count:3}),{id:'scout',count:2});assert.equal(s.bag.count('ammo308'),20)
})

test('The reload key moves every caliber to storage and back, and only plain rounds in a classic run',()=>{
  const {s}=survivor({at:field}),stash=createStash()
  s.locker=()=>stash
  caliberAmmoIds.forEach((id,i)=>s.bag.add(id,10+i))
  s.bag.add('ammo',7);s.bag.add('brass',5)
  const packed=carriedRounds(s)
  s.store('KeyR',false)
  for(const [i,id] of caliberAmmoIds.entries())assert.deepEqual([s.bag.count(id),stash.store.count(id)],[0,10+i],id)
  assert.deepEqual([s.bag.count('ammo'),s.bag.count('brass'),stash.store.count('brass')],[7,5,0])
  s.store('KeyR',true)
  assert.deepEqual(carriedRounds(s),packed);for(const id of caliberAmmoIds)assert.equal(stash.store.count(id),0)
  // Whatever does not fit stays in the box, to the round.
  s.store('KeyR',false)
  for(let i=0;i<s.bag.size;i++)s.bag.cells[i]={id:'boltcutters',count:1}
  s.bag.cells[0]={id:'ammo9',count:45}
  s.store('KeyR',true);assert.deepEqual([s.bag.count('ammo9'),stash.store.count('ammo9')],[50,6]);assert.equal(stash.store.count('ammo45'),10)
  s.store('KeyR',true);assert.match(s.message,/No room/)

  const old=survivor({mode:'classic',at:field}).s,box=createStash()
  old.locker=()=>box;old.bag.add('ammo',30);old.bag.add('ammo45',6)
  old.store('KeyR',false);assert.deepEqual([old.reserve,box.reserve,old.bag.count('ammo45')],[0,30,6])
  old.store('KeyR',true);assert.deepEqual([old.reserve,box.reserve],[30,0])
})

test('Brass is caught from every bolt-action shot and one in three of the others',()=>{
  const {s,shoot}=survivor({at:field})
  s.receive({id:'scout',count:5})
  for(let i=1;i<=5;i++){shoot();assert.deepEqual([s.ammo.scout,s.bag.count('brass')],[5-i,i])}
  assert.ok(s.survival.discovered.has('load308'))
  s.receive({id:'ak',count:30})
  for(let i=1;i<=9;i++){shoot();assert.equal(s.bag.count('brass'),5+Math.floor(i/3))}
  // A shell is one case, however many pellets it held.
  s.bag.set('brass',0);s.receive({id:'shotgun',count:6})
  for(let i=0;i<6;i++)shoot()
  assert.equal(s.bag.count('brass'),2)
  s.equip('ak');s.grounded=false
  for(let i=0;i<9;i++)shoot()
  assert.equal(s.bag.count('brass'),2,'nothing is picked up in mid-air')
  // No room, no brass, and nothing thrown away for it.
  s.grounded=true
  for(let i=0;i<s.bag.size;i++)s.bag.cells[i]={id:'boltcutters',count:1}
  for(let i=0;i<9;i++)shoot()
  assert.equal(s.bag.count('brass'),0);assert.equal(s.bag.count('boltcutters'),s.bag.size)
  const old=survivor({mode:'classic',at:field})
  old.s.receive({id:'scout',count:5});for(let i=0;i<5;i++)old.shoot()
  assert.equal(old.s.bag.count('brass'),0)
})

// -------------------------------------------------------------- containers

test('Containers never hold plain ammo, and a whole firearm only where it is locked, buried or dropped',()=>{
  for(const table of [...Object.values(LOOT),...Object.values(TYPES).flatMap(t=>[t.only,t.always].filter(Boolean).map(l=>Object.fromEntries(l.map(id=>[id,1]))))])
    assert.ok(!('ammo' in table)&&!('firearm' in table)&&!firearms.some(id=>id in table))
  assert.ok(!LOOT_IDS.has('ammo')&&!LOOT_IDS.has('rounds')&&!LOOT_IDS.has('firearm'))
  const store=createContainers(1,{land:createLand()}),seeds=250,found={},kinds={}
  const homes=new Set(['baker.armory','vault.armoryCage','wharf.03','wharf.04','buried.1','buried.2','buried.3','buried.4'])
  let rounds=0,parts=0
  for(let seed=1;seed<=seeds;seed++){
    store.reset(seed,1)
    for(const box of store.list){
      const held=box.items.filter(i=>isGun(i.id))
      assert.ok(!box.items.some(i=>i.id==='ammo'),box.id)
      for(const {id,count} of box.items){if(isCaliberAmmo(id))rounds+=count;if(id==='gunParts')parts+=count}
      if(!held.length)continue
      assert.ok(homes.has(box.id)&&(box.lock||box.sealed||box.hidden),'A '+held[0].id+' in '+box.id)
      assert.equal(held.length,1)
      const [{id,count}]=held
      assert.ok(box.items.find(i=>i.id===gunAmmo[id])?.count>0,'No rounds beside the '+id+' in '+box.id)
      found[box.id]=(found[box.id]??0)+1;(kinds[box.id]??=new Set()).add(id)
      const share=count/guns[id].cap
      if(ARMS[box.id])assert.ok(share>=.25&&share<=.5,box.id+' '+id+' '+count)
      else assert.ok(count>=2&&count<=4,box.id+' '+id+' '+count)
    }
    for(const id of ['baker.armory','vault.armoryCage'])assert.ok(store.get(id).items.some(i=>i.id==='gunParts'),id)
    assert.ok(store.get('vault.armoryCage').items.some(i=>i.id==='gunpowder'))
    for(const id of ['wharf.03','wharf.04'])assert.ok(store.get(id).items.some(i=>i.id==='gunParts')&&store.get(id).items.some(i=>isCaliberAmmo(i.id)))
    for(const n of [1,2,3,4])assert.ok(store.get('buried.'+n).items.some(i=>i.id==='gunpowder'))
    assert.ok(store.get('mine.crate').items.some(i=>i.id==='gunParts'))
  }
  assert.equal(found['baker.armory'],seeds);assert.equal(found['vault.armoryCage'],seeds)
  assert.deepEqual([...kinds['baker.armory']].sort(),[...firearms].sort())
  assert.deepEqual([...kinds['vault.armoryCage']].sort(),['ak','carbine','scout'])
  const rate=ids=>ids.reduce((n,id)=>n+(found[id]??0),0)/ids.length/seeds
  assert.ok(Math.abs(rate(['wharf.03','wharf.04'])-.35)<.07);assert.ok(Math.abs(rate([1,2,3,4].map(n=>'buried.'+n))-.25)<.06)
  for(const id of kinds['wharf.03'])assert.ok(['usp','shotgun'].includes(id))
  for(const n of [1,2,3,4])for(const id of kinds['buried.'+n])assert.ok(['usp','shotgun','scout'].includes(id))
  // Under a round per container, in 344 of them.
  assert.ok(rounds/seeds>120&&rounds/seeds<330,'Rounds in a valley '+rounds/seeds)
  assert.ok(parts/seeds>5&&parts/seeds<16,'Firearm parts in a valley '+parts/seeds)
})

test('Air drops bring a firearm two times in five, always with rounds for it',()=>{
  const land=createLand()
  let pods=0,armed=0
  for(let seed=1;seed<40;seed++){
    const state=createReplenish(seed)
    for(let day=.5;day<=36;day+=.5)for(const {items} of stepWorldReplenish(state,{time:day*dayLength,land}).pods){
      pods++
      const gun=items.find(i=>isGun(i.id))
      assert.ok(!items.some(i=>i.id==='ammo')&&items.some(i=>isCaliberAmmo(i.id)))
      if(gun){armed++;assert.ok(items.some(i=>i.id===gunAmmo[gun.id]));assert.ok(gun.count<=guns[gun.id].cap/2)}
    }
  }
  assert.ok(pods>120&&Math.abs(armed/pods-.4)<.11,armed+' of '+pods)
})

test('Plain rounds left in a container by an older run are kept',()=>{
  const store=createContainers(4,{land:createLand()}),{id}=store.list.find(b=>!b.lock&&!b.hidden&&!b.sealed)
  assert.ok(store.load({seed:4,squad:1,boxes:{[id]:[1,[['ammo',14]]]}}))
  assert.deepEqual(store.get(id).items,[{id:'ammo',count:14}])
  assert.ok(openContainer(store.get(id),{}).ok&&returnItem(store.get(id),{id:'ammo',count:2}))
  assert.equal(store.get(id).items[0].count,16)
})

// --------------------------------------------------------------- workbench

const stock=(s,list,times=1)=>{for(const [id,n] of Object.entries(list))s.bag.add(id,n*times)}
test('Six tabs fit the sheet, and the bench recipes read as printed',()=>{
  assert.deepEqual(categoryTabs.map(t=>t.category),['tools','camp','food','gear','arms','aid'])
  assert.deepEqual([categoryTabs[0].x,categoryTabs[1].x-categoryTabs[0].x],[88,204])
  for(const t of categoryTabs)assert.ok(t.w===198&&t.y===218&&t.h===42&&t.x+t.w<=1312)
  const arms=recipes.filter(r=>r.category==='arms')
  assert.deepEqual(arms.map(r=>[r.id,r.output,r.count,r.time]),[
    ['gunpowder','gunpowder',2,4],['load45','ammo45',6,3.5],['load9','ammo9',8,3.5],['load12g','ammo12g',4,4],
    ['load762','ammo762',6,4],['load556','ammo556',6,4],['load308','ammo308',4,4.5],
    ['craftUsp','usp',1,8],['craftShotgun','shotgun',1,9],['craftScout','scout',1,10],['craftMp5','mp5',1,10],['craftAk','ak',1,11],['craftCarbine','carbine',1,12]])
  assert.ok(arms.every(r=>r.needsWorkbench))
  assert.deepEqual(arms.filter(r=>r.gun).map(r=>r.output).sort(),[...firearms].sort())
  for(const r of arms.filter(r=>r.gun))assert.ok(r.notes[2].includes(goods[gunAmmo[r.output]].name)&&r.name==='Restore '+guns[r.output].name)
})

test('Powder and every caliber are made at a bench, from exactly what is printed',()=>{
  for(const r of recipes.filter(r=>r.category==='arms'&&!r.gun)){
    const {s}=survivor(),away=survivor({at:field}).s
    stock(s,r.ingredients);stock(away,r.ingredients)
    assert.equal(recipeStatus(away,r.id,away.craftContext()),'workbench',r.id)
    assert.deepEqual(craftRecipe(away,r.id,away.craftContext()),{ok:false,status:'workbench'})
    assert.equal(recipeStatus(s,r.id,s.craftContext()),'ready')
    assert.deepEqual(craftRecipe(s,r.id,s.craftContext()),{ok:true,output:r.output,count:r.count})
    assert.deepEqual(s.bag.cells.filter(Boolean),[{id:r.output,count:r.count}])
    assert.equal(recipeStatus(s,r.id,s.craftContext()),'missing')
  }
})

test('A restored firearm goes empty into its slot, and the gun it replaces is set down loaded',()=>{
  for(const r of recipes.filter(r=>r.gun)){
    const {s,dropped}=survivor(),id=r.output
    stock(s,r.ingredients)
    assert.equal(recipeStatus(s,r.id,s.craftContext()),'ready')
    assert.deepEqual(craftRecipe(s,r.id,s.craftContext()),{ok:true,output:id,count:1,gun:true})
    assert.ok(s.slots.includes(id));assert.equal(s.ammo[id],0);assert.deepEqual(s.bag.cells.filter(Boolean),[])
    assert.equal(dropped.length,0)
    assert.ok(s.survival.discovered.has(recipes.find(x=>x.output===gunAmmo[id]).id))
    stock(s,r.ingredients);assert.equal(recipeStatus(s,r.id,s.craftContext()),'owned')
    const before=s.bag.save();assert.equal(craftRecipe(s,r.id,s.craftContext()).ok,false);assert.deepEqual(s.bag.save(),before)
  }
  // Both long slots are taken. The one in hand makes way.
  const {s,dropped}=survivor()
  s.receive({id:'ak',count:11});s.receive({id:'scout',count:3});assert.equal(s.weapon,'scout')
  stock(s,recipeById.get('craftMp5').ingredients)
  assert.ok(craftRecipe(s,'craftMp5',s.craftContext()).ok)
  assert.deepEqual(s.slots,['ak','mp5',null,'knife']);assert.deepEqual(dropped,[{id:'scout',count:3}])
  assert.deepEqual([s.ammo.ak,s.ammo.mp5,s.ammo.scout],[11,0,0])
  // A full pack does not matter. The gun never goes in it.
  const full=survivor({worn:null}).s
  stock(full,{gunParts:3,metal:3,hardware:5,parts:2})
  for(let i=0;i<full.bag.size;i++)full.bag.cells[i]??={id:'boltcutters',count:1}
  assert.equal(recipeStatus(full,'craftUsp',full.craftContext()),'ready')
  assert.ok(craftRecipe(full,'craftUsp',full.craftContext()).ok);assert.equal(full.slots[2],'usp')
})

test('The crafting sheet restores a gun with the held one swapped out, and says what it loads',()=>{
  const {s,events,dropped,heard}=survivor(),page=s.crafting
  s.receive({id:'ak',count:11});s.receive({id:'scout',count:3})
  stock(s,recipeById.get('craftShotgun').ingredients);stock(s,recipeById.get('load12g').ingredients)
  s.takeStock()
  assert.ok(['craftShotgun','craftCarbine','load12g','gunpowder'].every(id=>discoveredRecipes(s,'arms').includes(id)))
  s.paper.toggle(page);s.mapProgress=1
  const work=id=>{page.centre(id);page.select(id);page.press('Enter');for(let i=0;i<13*20&&page.progress!==null;i++)page.step(.05)}
  page.centre('craftShotgun');page.select('craftShotgun')
  assert.match(page.words(),/Restore M590 Mag-Fed.*Loads 12 Gauge only.*Firearm parts 3\/3.*Enter to craft/)
  events.length=0;work('craftShotgun')
  assert.deepEqual(s.slots,['ak','shotgun',null,'knife']);assert.deepEqual(dropped,[{id:'scout',count:3}])
  assert.equal(s.weapon,'shotgun','the hands do not keep a gun that was set down')
  assert.equal(s.message,'Restored M590 Mag-Fed   ·   Load 12 Gauge');assert.equal(heard('chamber'),1)
  assert.equal(page.status('craftShotgun'),'owned');assert.match(page.words(),/already carry/)
  events.length=0;work('load12g')
  assert.equal(s.bag.count('ammo12g'),4);assert.equal(heard('wrenchRepair'),1);assert.match(s.message,/Crafted.*12 Gauge × 4/)
})

test('Stripping a firearm gives its rounds, parts and steel, and only at a bench',()=>{
  const parts={usp:1,shotgun:1,mp5:2,scout:2,ak:2,carbine:2}
  for(const id of firearms){
    const {s,heard,dropped}=survivor()
    s.receive({id,count:4});const slot=s.slots.indexOf(id)
    assert.equal(s.weapon,id)
    assert.equal(s.dismantleGun(slot),true)
    assert.equal(s.slots[slot],null);assert.equal(s.weapon,'knife');assert.equal(s.ammo[id],0)
    assert.deepEqual([s.bag.count(gunAmmo[id]),s.bag.count('gunParts'),s.bag.count('metal')],[4,parts[id],1])
    assert.equal(heard('wrenchRepair'),1);assert.equal(dropped.length,0)
    assert.equal(s.message,'Stripped '+guns[id].name+'   ·   +'+parts[id]+' Firearm parts, +1 Scrap steel')
    assert.ok(s.survival.discovered.has('craftUsp'))
    assert.equal(s.dismantleGun(slot),false,'an empty slot')
  }
  const {s}=survivor({at:field})
  s.receive({id:'ak',count:4})
  assert.equal(s.dismantleGun(0),false);assert.equal(s.message,'Stand at a workbench to strip a firearm')
  assert.deepEqual([s.slots[0],s.ammo.ak],['ak',4]);assert.equal(s.dismantleGun(3),false);assert.equal(s.dismantleGun(9),false)
  // Anything a full pack cannot take lands beside the bench. A gun that was
  // not in hand leaves the one that is alone.
  const full=survivor({worn:null})
  full.s.receive({id:'ak',count:9});full.s.receive({id:'usp',count:5})
  for(let i=0;i<full.s.bag.size;i++)full.s.bag.cells[i]={id:'boltcutters',count:1}
  assert.ok(full.s.dismantleGun(0));assert.equal(full.s.weapon,'usp');assert.equal(full.s.ammo.usp,5)
  assert.deepEqual(full.dropped,[{id:'ammo762',count:9},{id:'gunParts',count:2},{id:'metal',count:1}])
  const old=survivor({mode:'classic'}).s
  old.receive({id:'mp5',count:8});assert.ok(old.dismantleGun(0));assert.deepEqual([old.reserve,old.bag.count('gunParts')],[8,2])
})

test('Rounds break down into brass and powder without creating an infinite loop',()=>{
  const {s,heard,dropped}=survivor()
  s.bag.cells[0]={id:'ammo9',count:50};s.bag.cells[1]={id:'ammo9',count:6}
  assert.equal(s.breakdownAmmo('ammo9',0),true)
  assert.deepEqual([s.bag.cells[0].count,s.bag.cells[1].count,s.bag.count('brass'),s.bag.count('gunpowder')],[46,6,2,1])
  assert.equal(s.message,'Broke down 4 × 9×19mm   ·   +2 Spent brass, +1 Rifle powder');assert.equal(heard('wrenchRepair'),1)
  assert.ok(s.survival.discovered.has('load9')&&s.survival.discovered.has('gunpowder'))
  // A short stack is topped up from the others.
  s.bag.cells[1].count=1;assert.ok(s.breakdownAmmo('ammo9',1));assert.equal(s.bag.count('ammo9'),43)
  for(const n of [2,3]){
    const {s}=survivor();s.bag.add('ammo308',n)
    assert.ok(s.breakdownAmmo('ammo308'));assert.deepEqual([s.bag.count('ammo308'),s.bag.count('brass'),s.bag.count('gunpowder')],[0,1,0])
  }
  // No caliber can ever be hand-loaded and broken down for a net brass or powder gain.
  for(const r of recipes.filter(r=>isCaliberAmmo(r.output))){
    const {s}=survivor()
    stock(s,r.ingredients)
    assert.ok(craftRecipe(s,r.id,s.craftContext()).ok)
    while(s.bag.count(r.output)>=2)assert.ok(s.breakdownAmmo(r.output))
    assert.ok(s.bag.count('brass')<=r.ingredients.brass,r.id+' brass gain')
    assert.ok(s.bag.count('gunpowder')<=r.ingredients.gunpowder,r.id+' powder gain')
  }
  const one=survivor().s;one.bag.add('ammo45',1);one.bag.add('ammo',20)
  assert.equal(one.breakdownAmmo('ammo45',0),false);assert.equal(one.bag.count('ammo45'),1)
  for(const id of ['ammo','brass','usp',undefined])assert.equal(one.breakdownAmmo(id,1),false)
  const away=survivor({at:field}).s;away.bag.add('ammo45',8)
  assert.equal(away.breakdownAmmo('ammo45',0),false);assert.equal(away.message,'Stand at a workbench to break down ammo');assert.equal(away.bag.count('ammo45'),8)
  assert.equal(dropped.length,0)
  const full=survivor({worn:null})
  for(let i=0;i<full.s.bag.size;i++)full.s.bag.cells[i]={id:'boltcutters',count:1}
  full.s.bag.cells[2]={id:'ammo556',count:10}
  assert.ok(full.s.breakdownAmmo('ammo556',2));assert.deepEqual(full.dropped,[{id:'brass',count:2},{id:'gunpowder',count:1}])
  // Thermal toggle works while peering through binoculars.
  const bino=survivor().s;bino.bag.add('binoculars',1)
  assert.ok(bino.peer());assert.equal(bino.binocularsThermal,false)
  assert.match(bino.worldPrompt(),/Thermal heat map/)
  bino.press('KeyT');assert.equal(bino.binocularsThermal,true)
  assert.match(bino.worldPrompt(),/Regular optics/)
  bino.press('KeyT');assert.equal(bino.binocularsThermal,false)
})

// ------------------------------------------------------------ saves, squads

const newGoods=[...caliberAmmoIds,'gunParts','gunpowder','brass']
test('A survival run comes back with its calibers, its restored gun and its bare shelves',()=>{
  const {s,world}=valley()
  s.setWorldMode('survival');world.restart(21)
  Object.assign(s,{phase:'ground',grounded:true,x:bench.x,z:bench.z,y:3.68,altitude:0})
  s.wear({id:'ruck'})
  newGoods.forEach((id,i)=>s.bag.add(id,i+2))
  stock(s,recipeById.get('craftScout').ingredients)
  assert.ok(craftRecipe(s,'craftScout',s.craftContext()).ok)
  s.receive({id:'usp',count:5})
  const b=s.shelters.buildings[0];b.stash=createStash()
  newGoods.forEach((id,i)=>b.stash.store.add(id,30+i))
  b.stash.slots[1]={id:'ak',count:0}
  s.fleet.cars[2].cargo?.stash.store.add('ammo762',17);s.fleet.cars[2].cargo?.stash.store.add('brass',9)
  s.supplies.put(s.supplies.items[4],null)
  s.supplies.leave({x:1,y:2,z:3},{id:'ammo308',count:4})
  const data=json(snapshot(s)),items=contents(s.supplies),bag=s.bag.save()
  assert.equal(data.worldMode,'survival')

  // Loaded into a game that was last showing a classic valley.
  const next=valley()
  next.world.restart(3)
  assert.ok(next.s.supplies.items.some(p=>isGun(p.item.id)))
  assert.ok(restore(next.world,data))
  const t=next.s
  assert.deepEqual([t.worldMode,t.supplies.worldMode],['survival','survival'])
  assert.deepEqual(t.bag.save(),bag);assert.deepEqual(contents(t.supplies),items)
  assert.ok(!t.supplies.items.some(p=>isGun(p.source?.id)||p.source?.id==='ammo'),'nor behind the shelves')
  assert.deepEqual(t.slots,s.slots);assert.deepEqual([t.ammo.scout,t.ammo.usp],[0,5])
  assert.deepEqual(t.shelters.buildings[0].stash.store.save(),b.stash.store.save());assert.deepEqual(t.shelters.buildings[0].stash.slots[1],{id:'ak',count:0})
  if(s.fleet.cars[2].cargo)assert.deepEqual([t.fleet.cars[2].cargo.stash.store.count('ammo762'),t.fleet.cars[2].cargo.stash.store.count('brass')],[17,9])
  assert.ok(t.supplies.dropped.some(p=>p.item.id==='ammo308'&&p.item.count===4))
  assert.equal(t.reserveFor('scout'),t.bag.count('ammo308'));assert.ok(t.survival.discovered.has('load308'))
  // And a classic save puts the guns back.
  const old=valley();old.world.restart(9);Object.assign(old.s,{phase:'ground',grounded:true,y:3.68})
  const before=contents(old.s.supplies)
  assert.ok(restore(next.world,json(snapshot(old.s))));assert.equal(t.supplies.worldMode,'classic')
  assert.deepEqual(contents(t.supplies),before);assert.ok(t.supplies.items.some(p=>isGun(p.source.id)))
})

test('Guests get the bare shelves of the host, and bench work reaches the whole squad',()=>{
  let n=0
  // Only the host has chosen survival. Its guest is still set to classic.
  const {all,run,land,quiet}=squad(2,s=>{if(!n++)s.setWorldMode('survival')}),[host,guest]=all
  assert.deepEqual([guest.s.worldMode,guest.s.supplies.worldMode],['survival','survival'])
  assert.deepEqual(contents(guest.s.supplies),contents(host.s.supplies))
  assert.ok(!guest.s.supplies.items.some(p=>isGun(p.item.id)||p.item.id==='ammo'))
  quiet();land(host,bench.x+3,bench.z);land(guest,bench.x,bench.z);run(.5)
  // Rounds handed over on the floor keep their caliber.
  host.s.bag.add('ammo762',20)
  assert.ok(host.s.discard(host.s.bag.cells.findIndex(c=>c?.id==='ammo762')));run(.4)
  const pile=guest.s.supplies.dropped.find(p=>p.item?.id==='ammo762')
  assert.equal(pile?.item.count,20)

  guest.s.receive({id:'ruck'});guest.s.receive({id:'ak',count:9});guest.s.bag.add('ammo45',8);run(.4)
  host.heard.length=0
  assert.ok(guest.s.dismantleGun(0));run(.5)
  assert.ok(host.heard.includes('wrenchRepair'),'heard across the garage')
  assert.ok(guest.s.breakdownAmmo('ammo45'));run(.5)
  assert.deepEqual([guest.s.bag.count('ammo762'),guest.s.bag.count('gunParts'),guest.s.bag.count('ammo45'),guest.s.bag.count('brass')],[9,2,4,2])
  stock(guest.s,recipeById.get('craftUsp').ingredients)
  assert.ok(craftRecipe(guest.s,'craftUsp',guest.s.craftContext()).ok);run(.5)
  // The host keeps the same kit for somebody who drops out.
  const [[,kit]]=host.team.members()
  assert.deepEqual(kit.player.slots,guest.s.slots);assert.deepEqual(kit.bag,json(guest.s.bag.save()))

  // Somebody who joins late, from a classic game, sees what is left here.
  host.s.supplies.put(host.s.supplies.items[2],null);run(.4)
  const data=json(startData(host.s,{id:1,late:true}))
  assert.equal(data.mode,'survival')
  guest.s.setWorldMode('classic');guest.world.restart(data.loot)
  assert.ok(guest.s.supplies.items.some(p=>isGun(p.item.id)))
  guest.team.enter(data)
  assert.equal(guest.s.supplies.worldMode,'survival');assert.equal(guest.s.supplies.items[2].item,null)
  assert.deepEqual(contents(guest.s.supplies),contents(host.s.supplies))
  assert.ok(guest.s.supplies.dropped.length===host.s.supplies.dropped.length)
})
