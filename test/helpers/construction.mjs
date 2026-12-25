import assert from 'node:assert/strict'
import {Expedition,SpatialGrid} from '../../src/wild/simulation.js'
import {createBuilding} from '../../src/wild/building.js'
import {piece,cost} from '../../src/wild/build-grid.js'

export function clearing(height=()=>2){
  const space=new SpatialGrid(),land={height,decks:space}
  const events=[],drops=[]
  const s=new Expedition(land,space,(name,value)=>events.push([name,value]))
  Object.assign(s,{x:1.5,z:5.6,y:3.68,pitch:-.32,phase:'ground',grounded:true,
    supplies:{items:[],leave(pos,item){drops.push({pos,item})},use:()=>false},doors:[]})
  const b=s.build=createBuilding(s)
  s.shelters={buildings:[],inside:a=>b.inside(a.x,a.y,a.z)}
  function make(k,i=0,h=3,j=0,q=0,t=1){
    const a=piece(k,i,h,j,q,t)
    assert.ok(b.place(a),'place '+k+' '+a.id+' / '+s.message)
    const p=b.pieces.get(a.id)
    for(const [id,n] of Object.entries(cost(k,t)))s.bag.set(id,s.bag.count(id)+n)
    for(let i=0;i<20&&!p.built;i++)assert.ok(b.feed(p),'feed '+k+' / '+s.message)
    assert.ok(p.built)
    return p
  }
  const tick=n=>{s.step(n);b.tick()}
  const tap=k=>{s.press(k);s.keys.delete(k)}
  return {s,b,space,land,make,tick,tap,events,drops}
}
