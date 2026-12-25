import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createLand} from '../src/wild/land.js'
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'
import {createInfected} from '../src/wild/infected.js'
import {waterfront} from '../src/wild/models/waterfront.js'
import {floorAt,deckUnder} from '../src/wild/footing.js'
import {floorPad,pavedPad} from '../src/wild/models/quayside.js'
import {Jeep} from '../src/wild/driving.js'

const scene=new T.Scene(),land=createLand(),space=land.decks=new SpatialGrid()
waterfront(scene,land,space,new T.MeshStandardMaterial(),[])

test('Footsteps follow the finished floor above a paved lot in either build order',()=>{
  for(const order of [[pavedPad,floorPad],[floorPad,pavedPad]]){
    const decks=new SpatialGrid()
    for(const add of order){
      if(add===pavedPad)add(decks,0,0,12,12,19.115)
      else add(decks,0,0,8,8,19.16)
    }
    assert.equal(deckUnder({decks},0,0,19.16).surface,'wood')
    assert.equal(deckUnder({decks},5,0,19.115).surface,'concrete')
    assert.equal(deckUnder({decks},0,0,18),null)
  }
})

test('The waterfront sidewalk and parking apron sound different from the pier',()=>{
  assert.equal(deckUnder(land,-213,142,4.583).surface,'concrete')
  assert.equal(deckUnder(land,-213,153.59,4.714).surface,'concrete')
  assert.equal(deckUnder(land,-226,142,4.64).surface,'wood')
})

// One pursuer and a player on foot. Checks on every tick that the feet are
// on the same floor a player at that spot would be standing on.
function chase(from,to,seconds){
  const s=new Expedition(land,space),events=[]
  const infected=s.infected=createInfected(new T.Scene(),land,space,(type,p)=>events.push({type,p}))
  const level=(x,z,y)=>floorAt(land,x,z,y)
  Object.assign(s,{phase:'ground',grounded:true,x:to[0],z:to[1],y:to[2]+1.68,yaw:0,doors:[],survived:5})
  const a=infected.actors[0]
  for(const other of infected.actors)if(other!==a)Object.assign(other,{alive:false,deadFor:0,x:380,z:380})
  Object.assign(a,{x:from[0],z:from[1],y:level(from[0],from[1],from[2]),scale:1,huntUntil:1e4,pursuit:true,alert:9})
  let sunk=0,reached=false
  for(let i=0;i<seconds*60&&!reached;i++){
    s.time+=1/60;s.survived+=1/60;s.fireAge+=1/60
    for(const other of infected.actors)if(other!==a)other.deadFor=0
    infected.step(s,1/60)
    // What the player's own controller would stand on from this height.
    const floor=space.roof(a.x,a.z,a.y+1.18,land.height(a.x,a.z))
    sunk=Math.max(sunk,floor-a.y)
    reached=events.some(e=>e.type==='zombieAttack')
  }
  return {a,sunk,reached,s}
}

test('Infected stand on the boardwalk and the pier, never inside the planks',()=>{
  for(const [from,to] of [
    [[-205,142,4.6],[-226,142,4.64]],
    [[-226,120,4.64],[-226,150,4.64]],
    [[-226,142,4.64],[-300,142,4.64]],
    [[-303,142,4.64],[-317,157,5.98]]
  ]){
    const {a,sunk,reached}=chase(from,to,75)
    assert.ok(reached,'stopped at '+[a.x,a.y,a.z].map(n=>n.toFixed(2))+' on the way to '+to)
    // A stair tread is .14 m, and one is climbed over a few frames.
    assert.ok(sunk<.16,'feet '+sunk.toFixed(2)+' m below the deck on the way to '+to)
    assert.ok(Math.abs(a.y-to[2])<.2)
  }
})

test('A pursuer on the sand uses the stairs instead of rising through the boardwalk',()=>{
  const {a,sunk,reached}=chase([-243,150,2],[-226,150,4.64],75)
  assert.ok(reached,'stopped at '+[a.x,a.y,a.z].map(n=>n.toFixed(2)))
  assert.ok(sunk<.16&&Math.abs(a.y-4.64)<.2)
  const back=chase([-226,150,4.64],[-243,150,land.height(-243,150)],75)
  assert.ok(back.reached&&back.a.y<3.2,'stopped at '+[back.a.x,back.a.y,back.a.z].map(n=>n.toFixed(2)))
})

test('A pursuer follows the gangway down to the floating docks',()=>{
  const {a,reached}=chase([-262,142,4.64],[-287,180,.72],90)
  assert.ok(reached,'stopped at '+[a.x,a.y,a.z].map(n=>n.toFixed(2)))
  assert.ok(Math.abs(a.y-.72)<.2)
})

test('Deck planks block both the view and the reach of a pursuer underneath',()=>{
  const {reached}=chase([-229.4,150,2.3],[-229.4,150.4,4.64],2)
  assert.equal(reached,false)
})

test('Vehicles ride on raised paving instead of sinking to the terrain below',()=>{
  const car=new Jeep(land,space,-212,136,Math.PI/2)
  assert.ok(Math.abs(car.floor-4.583)<.03,'floor '+car.floor)
  const deck=new Jeep(land,space,-226.5,150,0)
  deck.y=4.64;deck.sampleRoad()
  assert.ok(Math.abs(deck.floor-4.64)<.01,'floor '+deck.floor)
})
