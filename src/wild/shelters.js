import * as T from 'three'
import {canvas} from './mesh.js'
import {rng,cabins} from './land.js'
import {ridgeSite,ridgeName,valleyFirst} from './winter.js'
import {key,edgeKey,directions} from './build-grid.js'

// Flood only occupied floor cells when the structure changes. Closed doors
// and shutters seal an edge, open hatches join two enclosed stories.
export function buildRooms(pieces,slots){
  const cells=new Map(),rooms=new Map(),seen=new Set()
  const at=(x,z,h)=>key(x,h,z,'FLOOR')
  for(const p of pieces.values())if(p.built&&p.type==='FLOOR')cells.set(p.id,p)
  for(const first of cells.values()){
    if(seen.has(first.id))continue
    const list=[first],doors=[],stores=[]
    let sealed=true
    seen.add(first.id)
    function visit(id){
      if(!cells.has(id)){sealed=false;return}
      if(!seen.has(id)){seen.add(id);list.push(cells.get(id))}
    }
    for(let i=0;i<list.length;i++){
      const {gx:x,gz:z,gy:h,kind,open}=list[i]
      const roof=slots.get(key(x,h+4,z,'ROOF')),above=cells.get(at(x,z,h+4))
      if(!roof?.built&&!above)sealed=false
      if(above?.open)visit(above.id)
      if(kind==='hatch'&&open)visit(at(x,z,h-4))
      const core=slots.get(key(x,h,z,'CORE'))
      if(core?.built&&core.stash)stores.push(core)
      for(let q=0;q<4;q++){
        const [a,b]=directions[q],w=slots.get(edgeKey(x,h,z,q))
        if(w?.door)doors.push(w.door)
        if(w?.built&&!w.open&&['wall','door','window','gate'].includes(w.kind))continue
        visit(at(x+a,z+b,h))
      }
    }
    const outline=list.map(p=>[p.x,p.z])
    for(const b of stores){
      b.doors=doors;b.door=doors[0]??b.sign;b.outline=outline
    }
    if(!sealed)continue
    const room=stores[0]??{unclaimed:true,name:'Shelter',doors}
    for(const p of list)rooms.set(p.id,room)
  }
  return (x,y,z)=>{
    const i=Math.floor(x/3),j=Math.floor(z/3),level=Math.floor((y-.08)/.7)
    for(let h=level;h>level-4;h--){
      const id=at(i,j,h)
      if(cells.has(id))return rooms.get(id)
    }
  }
}

// Stashes stay in the buildings where they were left. Moving the rally
// point never teleports gear or grants fresh supplies.
export function createShelters(scene,land,settlements,sites){
  const homes=sites.houses.map(({x,z,door},id)=>{
    const half=id%3===2?4.6:4,odd=cabins[id].q%2
    return {x,z,y:land.height(x,z),halfX:odd?3.36:half,halfZ:odd?half:3.36,doors:[door],cabin:id+1}
  })
  const buildings=[...homes,...settlements.footprints].sort(valleyFirst)
  buildings.forEach((b,id)=>{
    b.id=id;b.door=b.doors[0]
    const place=b.cabin?'Cabin':ridgeSite(b)?ridgeName:b.x<0?'Port':b.z<0?'Mill Creek':'Cedar Bend'
    b.name=place+' '+String(b.cabin??id+1).padStart(2,'0')
  })
  const sign=canvas(512,166,g=>{
    g.fillStyle='#22372b';g.fillRect(0,0,512,166)
    g.strokeStyle=g.fillStyle='#e9dcb2';g.lineWidth=5;g.strokeRect(10,10,492,146)
    g.textAlign='center';g.font='900 63px Arial';g.fillText('SAFE HOUSE',256,80)
    g.font='bold 36px monospace';g.fillText('RESISTANCE   /   07',256,129)
    const random=rng(811)
    for(let j=0;j<1300;j++){
      g.fillStyle=j%3?'#c3ae8266':'#1c231bc8'
      g.fillRect(512*random(),166*random(),random()**5*17+1,random()*3)
    }
    for(const x of [23,489])for(const y of [22,144]){
      g.fillStyle='#140e0b';g.beginPath();g.arc(x,y,7,0,Math.PI*2);g.fill()
      g.fillStyle='#ae997f';g.beginPath();g.arc(x-1,y-2,5,0,Math.PI*2);g.fill()
    }
  })
  const marker=new T.Mesh(new T.PlaneGeometry(1.13,.366),new T.MeshStandardMaterial({map:sign,roughness:.83}))
  const back=new T.Mesh(new T.BoxGeometry(1.166,.395,.048),new T.MeshStandardMaterial({
    color:0x504336,roughness:.71,metalness:.39,bumpMap:sign,bumpScale:.24
  }))
  back.position.z=-.026
  back.matrixAutoUpdate=false
  back.updateMatrix()
  marker.add(back)
  marker.matrixAutoUpdate=false
  marker.visible=false
  scene.add(marker)
  // Spatial bucket index for O(1) inside() lookups (called 60+/s by HUD/sim/coop).
  const cellStep=32,cellInv=1/cellStep,grid=new Map()
  const key=(i,j)=>(i+256)*512+j
  for(let idx=0;idx<buildings.length;idx++){
    const b=buildings[idx]
    const i0=Math.floor((b.x-b.halfX)*cellInv),i1=Math.floor((b.x+b.halfX)*cellInv)
    const j0=Math.floor((b.z-b.halfZ)*cellInv),j1=Math.floor((b.z+b.halfZ)*cellInv)
    for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
      const k=key(i,j)
      let list=grid.get(k)
      if(!list){list=[];grid.set(k,list)}
      list.push(b)
    }
  }
  const inside=s=>{
    const built=s.build?.inside(s.x,s.y,s.z)
    if(built)return built
    const list=grid.get(key(Math.floor(s.x*cellInv),Math.floor(s.z*cellInv)))
    if(!list)return undefined
    for(let i=0;i<list.length;i++){
      const b=list[i]
      if(Math.abs(s.x-b.x)<b.halfX-.13&&Math.abs(s.z-b.z)<b.halfZ-.13&&s.y>b.y&&s.y<b.y+2.62)return b
    }
    return undefined
  }
  let lastBase=null
  function update(s){
    const base=s.base||null
    if(base===lastBase&&marker.userData.entry===base?.door)return
    lastBase=base;marker.userData.entry=base?.door
    marker.visible=!!base
    if(base){
      const d=base.door
      marker.position.set(d.x+d.nx*.23,d.y+d.height*.5+.31,d.z+d.nz*.23)
      marker.rotation.y=Math.atan2(d.nx,d.nz)
      marker.updateMatrix()
      marker.updateMatrixWorld(true)
    }
  }
  function reset(){
    for(const b of buildings)b.stash=null
    for(const door of settlements.doors){door.boards=0;door.integrity=60;door.broken=false;door.lastHit=-1}
  }
  reset()
  return {buildings,inside,update,reset}
}
