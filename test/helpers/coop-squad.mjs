// Several complete valleys in one process, joined by a pretend network.
import test from 'node:test'
import * as T from 'three'

// Textures are painted on nothing here. Only the geometry and logic matter.
const pixels=new Uint8ClampedArray(4*2048*2048)
const brush=new Proxy(()=>brush,{get:(_,k)=>k==='data'?pixels:k===Symbol.toPrimitive?()=>0:brush,set:()=>true,apply:()=>brush})
globalThis.document??={createElement:()=>({width:1,height:1,style:{},getContext:()=>brush,toDataURL:()=>''})}

export const {Expedition,SpatialGrid,bleedTime,tendTime}=await import('../../src/wild/simulation.js')
const {createInfected}=await import('../../src/wild/infected.js')
const {createSupplies}=await import('../../src/wild/supplies.js')
const {createFleet}=await import('../../src/wild/fleet.js')
const {hingedDoor}=await import('../../src/wild/urban-doors.js')
export const {createTeam,cleanItem,startData}=await import('../../src/wild/coop.js')
export const {createView}=await import('../../src/wild/coop-views.js')
export const {writePlayer,readPlayer,writeShot,readShot}=await import('../../src/wild/coop-wire.js')

let time=100
const realNow=performance.now.bind(performance)
performance.now=()=>time*1000
test.after(()=>{performance.now=realNow})

export function valley(){
  const land={height:()=>2},space=new SpatialGrid(),scene=new T.Scene(),told=[]
  const mat=new T.MeshStandardMaterial()
  const s=new Expedition(land,space,(name,hit)=>{
    told.push(name)
    if(name==='zombieAttack'&&(!s.team||hit.target===s))s.wound(hit.amount)
    if(name==='zombieDeath'){if(!s.team||s.team.host&&!hit.by)s.kills++;s.recount()}
    s.team?.event(name,hit)
  })
  const houses=Array.from({length:4},(_,i)=>({x:14*i,z:90,door:{nx:0,nz:1,height:2,y:1}}))
  const doors=[0,1,2].map(i=>hingedDoor(scene,space,mat,{x:8*i-8,y:2.08,z:60,width:1.34}))
  const buildings=doors.map((d,id)=>({id,x:d.x,y:2,z:56,halfX:3,halfZ:4,doors:[d],door:d,name:'House '+id,stash:null}))
  const town={doors,loot:Array.from({length:30},(_,i)=>({x:i*3-40,y:2.9,z:-60})),footprints:[]}
  const cabins={houses,loot:houses.flatMap(({x,z})=>[0,1,2,3].map(i=>({x:x+i,y:2.9,z})))}
  s.doors=doors
  s.shelters={buildings,inside:p=>buildings.find(b=>Math.abs(p.x-b.x)<b.halfX&&Math.abs(p.z-b.z)<b.halfZ),
    reset(){for(const b of buildings)b.stash=null;for(const d of doors)Object.assign(d,{boards:0,integrity:60,broken:false,lastHit:-1})}}
  s.shelters.reset()
  const hand=()=>new T.Group()
  // Bare frames instead of ten finished cars, which take a while to build.
  const model=(scene,kind)=>{const root=new T.Group(),wheel=new T.Group();root.name=kind??'jeep';root.add(wheel);scene.add(root);return {root,wheel,update(){}}}
  s.fleet=createFleet(scene,land,space,{model,hands:{holdL:hand(),holdR:hand()},mats:{cloth:mat,leather:mat,plastic:mat,rubber:mat,metal:mat}})
  s.supplies=createSupplies(scene,land,space,town,cabins)
  s.infected=createInfected(scene,land,space,(...a)=>s.emit(...a))
  const world={state:s,marks:[],mark(hit){this.marks.push(hit)},
    restart(loot){s.infected.reset();for(const d of doors)d.reset();s.supplies.reset(loot);s.reset();s.fleet.reset()}}
  return {s,world,told}
}
// Sessions joined by a wire that takes sixty milliseconds and keeps order.
function wire(names,{latency=.06}={}){
  const queue=[],list=names.map((name,id)=>{
    const on={}
    return {me:id,role:id?'guest':'host',state:'playing',
      get players(){return names.map((name,i)=>({id:i,name,look:i%2?'female':'male',you:i===id,host:!i,ping:latency*2000,away:false}))},
      on(e,fn){(on[e]??=[]).push(fn);return ()=>{on[e]=on[e].filter(f=>f!==fn)}},
      fire:(e,...a)=>{for(const fn of on[e]??[])fn(...a)},
      send(kind,data,to){
        const text=JSON.stringify(data??null)
        for(const other of list)if(id?other.me===0:other.me&&(to===undefined||other.me===to))
          queue.push({at:time+latency,run:()=>other.fire('message',kind,JSON.parse(text),id)})
      },
      cast(bytes,to){
        const copy=bytes.slice()
        for(const other of list)if(id?other.me===0:other.me&&(to===undefined||other.me===to))
          queue.push({at:time+latency,run:()=>other.fire('cast',copy,id)})
      }}
  })
  return {list,deliver(){for(let i=0;i<queue.length;i++)if(queue[i].at<=time){queue.splice(i--,1)[0].run()}}}
}
export function squad(n=2,setup){
  const names=['Alder','Birch','Cedar','Rook'].slice(0,n),net=wire(names),over=[]
  const all=names.map((_,i)=>{
    const v=valley()
    setup?.(v.s)
    v.world.restart(7);v.s.weatherSeed=5
    v.team=createTeam({world:v.world,session:net.list[i],sound:(...a)=>v.heard.push(a[0]),over:d=>over.push([i,d])})
    v.heard=[]
    return v
  })
  const data=startData(all[0].s,{id:1})
  for(const v of all.slice(1))v.team.enter(JSON.parse(JSON.stringify(data)))
  function run(seconds,each){
    for(let i=0;i<Math.round(seconds*60);i++){
      time+=1/60;net.deliver()
      for(const v of all){v.team.frame();v.s.step(1/60);for(const d of v.s.doors)d.update(v.s.time)}
      each?.()
    }
  }
  function land(v,x=0,z=0){
    Object.assign(v.s,{phase:'ground',x,z,y:3.68,vx:0,vy:0,vz:0,grounded:true,altitude:0,draw:1,yaw:0,pitch:0})
  }
  const quiet=()=>{for(const v of all)for(const a of v.s.infected.actors)if(v===all[0]){a.x=a.homeX=380;a.z=a.homeZ=380;a.targetX=380;a.targetZ=380;a.huntUntil=0}}
  return {all,net,run,land,over,quiet}
}

