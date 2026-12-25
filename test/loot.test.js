import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Expedition,SpatialGrid,guns} from '../src/wild/simulation.js'
import {backpacks} from '../src/wild/inventory.js'
import {caches,createSupplies} from '../src/wild/supplies.js'
import {snapshot,restore} from '../src/wild/run-save.js'

function flight(){
  const land={height:()=>0},space=new SpatialGrid(),s=new Expedition(land,space)
  const houses=Array.from({length:12},(_,i)=>({x:10*i,z:90,door:{nx:0,nz:1,height:2,y:1}}))
  const cabins={houses,loot:houses.flatMap(({x,z})=>[0,1,2,3].map(i=>({x:x+i,y:.9,z})))}
  const town={doors:[],loot:Array.from({length:70},(_,i)=>({x:i*3,y:.9,z:-100}))}
  s.doors=town.doors
  s.fleet={cars:[],reset(){}}
  s.infected={actors:[],horde:{}}
  s.shelters={buildings:[],reset(){}}
  s.supplies=createSupplies(new Scene(),land,space,town,cabins)
  Object.assign(s,{phase:'ground',grounded:true})
  return {state:s,restart(seed){s.supplies.reset(seed);s.reset()}}
}
const contents=sites=>sites.map(p=>p.item)
const locations=sites=>sites.map(p=>[p.x,p.y,p.z,p.angle])
const totals=sites=>sites.map(({item})=>item.id+':'+(item.count??1)).sort()
const save=s=>JSON.parse(JSON.stringify(snapshot(s)))

test('Seeds move loot around fixed sites and preserve all stock, loaded rounds and starting kits',()=>{
  const supplies=flight().state.supplies,sites=supplies.items
  supplies.reset(null)
  const original=totals(sites),points=locations(sites)
  const seen=sites.map(()=>new Set())
  for(let seed=0;seed<64;seed++){
    supplies.reset(seed)
    assert.deepEqual(locations(sites),points)
    assert.deepEqual(totals(sites),original)
    sites.forEach(({item,y},i)=>{
      seen[i].add(item.id)
      if(backpacks[item.id])assert.ok(y<.1)
    })
    for(const [,z] of caches){
      const lid=sites.filter(p=>p.z===z)
      assert.deepEqual(totals(lid),['ammo:12','med:1','usp:7'])
    }
  }
  assert.ok(seen.every(ids=>ids.size>1))
  assert.ok(seen.filter(ids=>ids.has('ak')).length>40)
})

test('A new flight moves guns, clears dropped loot and can be replayed by seed',t=>{
  const world=flight(),supplies=world.state.supplies,sites=supplies.items
  t.mock.method(Math,'random',()=>.375)
  world.restart()
  const before=contents(sites),seed=supplies.seed
  supplies.leave({x:0,y:0,z:0},{id:'food'})
  world.restart()
  assert.notEqual(seed,supplies.seed)
  assert.equal(supplies.dropped.length,0)
  for(const [i,{id}] of before.entries())if(guns[id])assert.notEqual(sites[i].item.id,id)
  world.restart(seed)
  assert.deepEqual(contents(sites),before)
})

test('Continue restores the seed, swaps, empty sites and the original restock after pickup',()=>{
  const s=flight().state,sites=s.supplies.items
  s.supplies.reset(0)
  const initial=contents(sites)
  const take=p=>{
    Object.assign(s,{x:p.x,y:1.68,z:p.z+1.3,yaw:0,pitch:-.54})
    assert.equal(s.supplies.focus(s),p)
    s.press('KeyE');s.keys.delete('KeyE')
  }
  const rifles=sites.filter(p=>p.z===-100&&guns[p.item.id]&&!guns[p.item.id].pistol)
  const a=rifles[0],b=rifles.find(p=>p.item.id!==a.item.id)
  const c=rifles.find(p=>p.item.id!==a.item.id&&p.item.id!==b.item.id)
  take(a);take(b);take(c)
  assert.equal(a.item,null)
  assert.equal(c.item.id,b.source.id)
  const run=save(s),fresh=flight()
  assert.equal(run.lootSeed,0)
  assert.ok(restore(fresh,run))
  const loaded=fresh.state,after=loaded.supplies.items
  assert.equal(loaded.supplies.seed,0)
  assert.deepEqual(after.map(p=>p.source),initial)
  assert.deepEqual(save(loaded).items,run.items)
  Object.assign(loaded,{x:-300,z:-300,survived:a.restock-1})
  loaded.supplies.update(loaded)
  assert.equal(after[sites.indexOf(a)].item,null)
  loaded.survived++
  loaded.supplies.update(loaded)
  assert.deepEqual(after[sites.indexOf(a)].item,a.source)
  assert.deepEqual(after[sites.indexOf(c)].item,c.item)
})

test('A save from before seeding retains the original restock layout',()=>{
  const s=flight().state
  s.supplies.reset(null)
  const original=contents(s.supplies.items),old=save(s)
  delete old.lootSeed
  old.items[0]=[null,290]
  const world=flight()
  assert.ok(restore(world,old))
  assert.deepEqual(world.state.supplies.items.map(p=>p.source),original)
  assert.equal(world.state.supplies.items[0].item,null)
  assert.equal(save(world.state).lootSeed,null)
  world.restart()
  assert.ok(Number.isInteger(world.state.supplies.seed))
})
