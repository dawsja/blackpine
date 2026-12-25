import {kbd} from './bindings.js'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {wear} from './textures/wear.js'
import {masonry,finishId as finish} from './urban-batch.js'
import {posts,rng} from './land.js'
import {ridgeSite,valleyFirst} from './winter.js'
import {guns,firearms} from './simulation.js'
import {canvas} from './mesh.js'
import {floorAt} from './footing.js'
import {backpacks,fuelHeld,goods,litresIn} from './inventory.js'
import {backpackModel} from './backpack-model.js'
import {forageModel} from './forage.js'
import {bolt} from './log-model.js'
import {survivalItemModel,survivalPose} from './models/survival-items.js'
import {gunAmmo,isCaliberAmmo} from './survival-catalog.js'

const {sin,cos,hypot,PI,abs,atan2}=Math
const ammunition=count=>({id:'ammo',count})
const weapon=id=>({id,count:Math.ceil(guns[id].cap*.55)})
export const caches=[[4,-7],[2,23]]
// What a survival run finds where a classic one has a firearm or a full box
// of rounds. Nothing here shoots. The first days belong to the bow.
const spares=list=>{let i=0;return ()=>({...list[i++%list.length]})}
const of=(id,count=1)=>({id,count})
const landingKits=[[of('rope'),of('cloth',2),of('med')],[of('feather',3),of('flare',2),of('water')]]
const cabinSpares=[of('rope'),of('twine'),of('feather',3),of('wire'),of('snare'),of('resin'),of('cloth',2),of('bottle'),of('brass',3)]
const townSpares=[of('cloth',2),of('tape'),of('wire'),of('brass',3),of('parts'),of('charcoal',2),of('gunpowder'),of('salt'),of('bottle')]
const postRounds=[of('ammo556',4),of('ammo308',3),of('ammo762',4)]
// One town weapon spot in this many holds firearm parts.
const partsEvery=12

// Saved items are indexed by location. Shuffle the stock, never the sites.
function shuffle(items,indices,random){
  for(let i=indices.length-1;i>0;i--){
    const a=indices[i],b=indices[Math.floor(random()*(i+1))]
    const item=items[a]
    items[a]=items[b];items[b]=item
  }
}

// Merge once per item kind. Labels retain their own UVs. Hardware and
// coloured fabric share geometry wherever their material is the same.
function pack(root){
  const bins=new Map()
  for(const part of root.children){
    part.updateMatrix()
    const g=part.geometry.index?part.geometry.toNonIndexed():part.geometry
    g.applyMatrix4(part.matrix)
    const m=part.material
    if(!bins.has(m))bins.set(m,[])
    bins.get(m).push(g)
  }
  root.clear()
  for(const [m,list] of bins){
    const mesh=new T.Mesh(mergeGeometries(list),m)
    mesh.receiveShadow=true
    root.add(mesh)
  }
  return root
}
// Salvaged offcuts, hinge leaves and an old camp axe. Build on the same
// atlas as the workbenches. A whole pickup draws as one indexed mesh.
function salvageModel(root,id,material){
  const k=masonry(),steel=0xb3b5ae,dark=0x454540,rust=finish.rust
  if(id==='metal'){
    for(let j=0;j<3;j++){
      k.place((j-1)*.014,j*.009,j*.046-.06,j*.031)
      const tint=[0x895443,0xa59178,0xc8c7b8][j]
      // Corrugations have their own normals and a folded cut edge.
      const top=i=>.009+.014*(i%2)
      k.grid(2,14,rust,tint,(u,v,i,l)=>[(u-.5)*.433,top(l),.103-v*.206,.84+.16*(l%2)])
      for(const s of [-1,1]){
        k.grid(14,1,rust,dark,(u,v,i)=>[s*.2165,top(i)-.006+v*.006,.103-u*.206],s<0)
      }
    }
    k.place(0,0)
    for(const s of [-1,1]){
      k.box(s*.141,0,.013,.029,.105,.265,0x5b453b,rust)
      k.box(s*.141,.105,.04,.041,.006,.046,steel)
      k.box(s*.141,.111,.04,.018,.006,.03,dark)
    }
  }else if(id==='hardware'){
    // Orange open parts bin with rolled rim, split into two chambers.
    k.box(0,0,0,.282,.014,.185,0x4e3023,rust)
    for(const s of [-1,1]){
      k.box(s*.137,.008,0,.011,.058,.19,0xbb4f2a,rust)
      k.box(0,.008,s*.09,.272,.058,.012,0xcc6029,rust)
      k.box(0,.066,s*.09,.291,.006,.018,0xe99441)
    }
    k.box(.014,.014,0,.006,.058,.173,dark)
    for(let j=0;j<3;j++){
      const y=.016+.024*j
      for(const s of [-1,1]){
        k.box(-.063+.029*s,y,0,.049,.01,.12,j===2?steel:dark,rust)
        for(const t of [-1,1])k.box(-.063+.031*s,y+.01,t*.038,.011,.001,.011,0x312a20)
      }
      k.pipe([-.063,y+.008,-.064],[-.063,y+.008,.064],.011,steel,8)
    }
    for(let j=0;j<17;j++){
      const x=.038+.076*(j%5)/4,y=.021+.009*Math.floor(j/5)+.002*(j%3)
      const z=j%2?.062:-.062
      k.pipe([x,y,z],[x+.018*sin(j*7),y+.026,-z],.0039,steel,6,.0024)
      k.pipe([x,y,z],[x,y,z*.941],.009,0xd9d6c9,8)
    }
  }else{
    const path=[[-.253,.047],[-.219,.046],[-.115,.014],[.022,.001],[.137,.014],[.207,.013],[.238,.01]]
    for(let j=1;j<path.length;j++){
      const [x,z]=path[j-1],[u,v]=path[j]
      k.pipe([x,.03,z],[u,.03,v],j===1?.029:.021,j<3?0x9f613b:0xb78049,12,.022,finish.pine)
    }
    for(let i=0;i<9;i++){
      const x=-.222+i*.013,z=.046-i*.004
      k.pipe([x,.03,z],[x+.012,.03,z-.004],.025,i%3?0x43362f:0x69533a,10,.024,finish.cloth)
    }
    // Forged poll, flared bit and the honed bevel.
    const rim=[[.149,.086],[.145,-.026],[.104,-.109],[.233,-.127],[.221,-.029],[.219,.086]]
    const blade=s=>rim.map(([x,z],i)=>[x,.032+s*(i===2||i===3?.003:.03),z,(x-.1)*7,(z+.13)*4])
    const a=blade(1),b=blade(-1)
    k.face(a,rust,0x98958d,true);k.face(b,rust,0x55534f)
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length
      k.face([a[i],a[j],b[j],b[i]],30,i===2?0xe2e3d6:dark)
    }
    k.panel([.105,.036,-.109],[.114,.043,-.091],[.23,.043,-.11],[.233,.036,-.127],30,0xf2f1e0)
  }
  k.finish(root,material,goods[id].name)
  return root
}
function packageModel({id},material){
  if(id==='stick'||id==='rock'||id==='axe')return forageModel(id,material)
  const root=new T.Group()
  if(id==='log'){
    const mesh=bolt(material)
    mesh.position.y=.14;mesh.updateMatrix()
    root.add(mesh)
    return root
  }
  if(id==='metal'||id==='hardware'||id==='hatchet')return salvageModel(root,id,material)
  const metal=new T.MeshStandardMaterial({color:0xb3ada0,metalness:.5,roughness:.47})
  const paint=(color,roughness=.85)=>new T.MeshStandardMaterial({color,roughness,
    bumpMap:wear().cloth,bumpScale:roughness>.6?.47:.09,roughnessMap:wear().cloth})
  function add(geometry,material,x,y,z){
    const o=new T.Mesh(geometry,material)
    root.add(o);o.position.set(x,y,z);o.receiveShadow=true
    return o
  }
  function box(x,y,z,w,h,d,r,mat){return add(new RoundedBoxGeometry(w,h,d,1,r),mat,x,y,z)}
  const cylinder=(y,rt,rb,h,mat)=>add(new T.CylinderGeometry(rt,rb,h,22),mat,0,y,0)
  if(goods[id]?.nutrition){
    // A field-cut portion on its folded waxed-paper wrapper. The edge of
    // the fat follows the muscle and rolls around the thinner end.
    const deer=id==='venison',w=deer?.101:.078,d=deer?.066:.05
    const paper=paint(0xb59d78),lean=paint(deer?0x802c28:0xb75e4a,.54),fat=paint(0xf2d3ae,.67)
    box(0,.009,0,w*1.83,.012,d*1.83,.005,paper).rotation.y=-.13
    const p=new T.Shape()
    p.moveTo(-w,0);p.bezierCurveTo(-w,-d*1.29,.53*w,-d*1.07,w,-d*.14)
    p.bezierCurveTo(w*1.12,.7*d,.32*w,.58*d,-.09*w,d*.85)
    p.bezierCurveTo(-.7*w,1.13*d,-w,.42*d,-w,0)
    const slice=(mat,y,h,size)=>{
      const m=add(new T.ExtrudeGeometry(p,{depth:h,bevelThickness:.004,bevelSize:.004,bevelSegments:3}),mat,0,y,0)
      m.rotation.x=-Math.PI/2;m.scale.set(size,size,1)
    }
    slice(fat,.018,.022,1);slice(lean,.022,.021,.955)
    for(let i=-2;i<=2;i++){
      const curve=new T.QuadraticBezierCurve3(new T.Vector3(i*w*.23,.046,-.029),new T.Vector3((i*.23+.11)*w,.049,.003),new T.Vector3((i*.23-.17)*w,.046,.03))
      add(new T.TubeGeometry(curve,9,.00135,5),fat,0,0,0)
    }
    return pack(root)
  }
  if(id==='wood'){
    const k=masonry()
    for(let i=0;i<4;i++)k.box(.011*Math.sin(6*i),.003+.041*i,i*.006,.69-i*.032,.039,.149,i%2?0xc79257:0xe6ba86,finish.pine)
    for(const x of [-.2,.2]){
      k.box(x,0,.009,.031,.172,.182,0x726250,finish.rust)
      k.box(x,.167,.036,.05,.012,.048,0xb5a088)
    }
    k.finish(root,material,'Bound pine boards')
    return root
  }
  const label=canvas(512,256,(c,w,h)=>{
    const ink=({med:'#b44230',food:'#823927',water:'#295978'})[id]??'#343c31'
    c.fillStyle='#e8dcbf';c.fillRect(0,0,w,h)
    c.fillStyle=ink;c.fillRect(0,12,w,51);c.fillRect(0,h-48,w,34)
    c.textAlign='center';c.fillStyle='#fff5dc';c.font='bold 32px Arial'
    c.fillText(id==='ammo'?'FIELD ISSUE':'BLACKPINE',256,49)
    c.font='bold 23px monospace';c.fillText('LOT 04   /   813-27',256,233)
    c.fillStyle=ink;c.font='900 81px Arial'
    c.fillText(({ammo:'AMMO',food:'BEANS',water:'ALPINE',med:'+  IFAK'})[id]??goods[id].name.toUpperCase(),256,164,470)
    const r=rng(8)
    for(let i=0;i<4200;i++){c.fillStyle='rgba(50,45,32,.15)';c.fillRect(w*r(),h*r(),3*r(),r()*4)}
  })
  const decal=new T.MeshStandardMaterial({map:label,bumpMap:wear().cloth,bumpScale:.16,roughnessMap:wear().cloth})
  if(id==='water'||id==='food'){
    const water=id==='water',body=water?paint(0x86a3a8,.3):metal
    const r=water?.052:.077,h=water?.244:.163
    cylinder(h/2,r,r,h,body)
    add(new T.CylinderGeometry(r+.001,r+.001,.105,24,1,true,-PI/2,PI),decal,0,h/2,0)
    add(new T.CylinderGeometry(r+.001,r+.001,.105,24,1,true,PI/2,PI),decal,0,h/2,0)
    for(const y of [.009,h-.009])cylinder(y,r+.004,r+.004,.008,body)
    if(water){
      cylinder(h+.024,.023,r,.048,body)
      cylinder(h+.061,.027,.027,.032,paint(0x2c4254))
      for(let i=0;i<4;i++)cylinder(.023+.013*i,r+.002,r+.002,.006,body)
    }else add(new T.TorusGeometry(.018,.004,6,15),metal,0,h+.003,.019).rotation.x=PI*.5
  }else{
    const med=id==='med',base=paint(med?0x8f4935:0x505238),band=paint(med?0x514433:0x978464)
    box(0,.063,0,.31,.126,.176,med?.028:.005,base)
    for(const x of [-.128,.128])box(x,.063,0,.019,.134,.189,.007,band)
    add(new T.PlaneGeometry(.204,.107),decal,0,.127,0).rotation.x=-PI/2
    add(new T.PlaneGeometry(.17,.085),decal,0,.065,.0886)
    const seam=box(0,.103,0,.314,.009,.178,.004,band)
    if(med){
      // Pressed-in seam and looped webbing on the field dressing.
      const p=seam.geometry.attributes.position
      for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)+.002*Math.sin(p.getX(i)*54))
      const path=new T.CatmullRomCurve3([[-.073,.119,-.068],[-.054,.157,-.067],
        [.049,.159,-.068],[.076,.119,-.068]].map(a=>new T.Vector3(...a)))
      add(new T.TubeGeometry(path,12,.007,5),band,0,0,0)
      for(const s of [-1,1]){
        box(s*.128,.067,.096,.028,.033,.008,.003,metal)
        box(s*.128,.067,.101,.015,.021,.003,.001,band)
      }
    }else{
      box(0,.104,.099,.069,.034,.017,.003,metal)
      const brass=paint(0xb48a45,.4)
      for(let j=0;j<4;j++){
        const x=-.14+j*.021
        add(new T.CylinderGeometry(.009,.009,.056,10),brass,x,.011,.134).rotation.x=PI/2
        add(new T.CylinderGeometry(.003,.009,.022,10),metal,x,.011,.173).rotation.x=PI/2
      }
    }
  }
  return pack(root)
}
export function createSupplies(scene,land,space,settlements,cabins,arms){
  const sites=[],templates=new Map(),dropped=[]
  // Two stocks for the same places. Only classic runs leave firearms lying
  // about, and `scarce` differs from `stock` exactly there.
  const stock=[],scarce=[],field=[],porches=[],packs=[],kits=[]
  const extra=[],ridgeField=[],ridgePacks=[],ridgePorches=[],workshop=[]
  function place(p,item,angle=0,pool=field,porch=false,hard=item){
    if(ridgeSite(p)&&pool!==ridgeField&&pool!==ridgePacks&&pool!==workshop){
      extra.push([p,item,angle,pool===packs?ridgePacks:ridgeField,porch,hard])
      return
    }
    if(porch)(pool===ridgeField?ridgePorches:porches).push(sites.length)
    pool.push(sites.length)
    stock.push(item);scarce.push(hard)
    sites.push({...p,angle,mesh:null})
  }
  const issue=['usp','shotgun','ak','mp5','scout','carbine'],cabinSpare=spares(cabinSpares),townSpare=spares(townSpares)
  for(let i=0;i<cabins.loot.length;i+=4){
    const gun=issue[(i/4)%6],h=cabins.houses[i/4],d=h.door,angle=atan2(d.nx,d.nz)
    place({x:h.x+d.nx*4.15+d.nz*1.33,y:d.y-d.height/2+.003,z:h.z+d.nz*4.15-d.nx*1.33},{id:'wood',count:2},angle,field,true)
    place(cabins.loot[i],weapon(gun),angle,field,false,cabinSpare())
    // Long guns need to lie along the narrow workbench.
    place(cabins.loot[i+1],ammunition(18),angle+PI/2,field,false,cabinSpare())
    place(cabins.loot[i+2],{id:['water','food','med'][(i/4)%3]},angle+PI/2)
    place(cabins.loot[i+3],{id:['food','med','water'][(i/4)%3]},angle)
  }
  settlements.loot.sort(valleyFirst)
  for(let i=0;i<settlements.loot.length;i++){
    const p=settlements.loot[i],id=firearms[Math.floor(i/5)%6]
    const item=[weapon(id),ammunition(18),{id:i%2?'water':'wood',count:i%2?1:2},{id:'med'},{id:'food'}][i%5]
    const hard=i%(5*partsEvery)===25?of('gunParts'):i%5<2?townSpare():item
    place(p,item,p.angle||0,field,false,hard)
  }
  posts.forEach(({x,z},i)=>{
    const a=[0,PI/2,-PI/2][i]
    const point=(u,v,h)=>({x:x+cos(a)*u+sin(a)*v,y:land.height(x,z)+h,z:z-sin(a)*u+cos(a)*v})
    const id=['carbine','scout','ak'][i]
    place(point(-2.66,-2.717,1.263),weapon(id),a,field,false,of('gunParts'))
    place(point(-1.65,-2.717,.637),ammunition(30),a,field,false,postRounds[i])
    place(point(2.731,-.09,.637),{id:'med'},a)
  })
  const b=masonry()
  for(const [x,z] of caches){
    const y=land.height(x,z)
    b.place(x,z,0,y)
    b.box(0,-.36,0,2.3,1.12,.84,0x696b50,5)
    for(let i=-2;i<=2;i++)b.box(0,.76,i*.176,2.34,.09,.172,0x999464,finish.pine)
    for(const a of [-1,1])for(const s of [-1,1]){
      b.pipe([a*.779,.531,s*.459],[a*.687,.157,s*.459],.035,0x464637,5)
      b.box(a*.733,.6,s*.467,.077,.136,.043,0x998970,finish.rust)
      b.box(a*.733,.638,s*.496,.052,.061,.021,0x51453b)
      b.pipe([a*1.16,.457,s*.157],[a*1.222,.457,s*.157],.024,0x41443f)
    }
    for(const s of [-1,1])b.pipe([s*1.221,.457,-.157],[s*1.221,.457,.157],.024,0x41443f)
    for(const a of [-1,1]){
      b.box(a*.96,-.27,0,.087,1.12,.91,0x484940,6)
      b.box(a*.74,.57,.45,.12,.22,.038,0x4e514a)
      b.box(0,.4,a*.424,.4,.1,.03,0xe3d6b8)
      b.box(0,.25,a*.425,.1,.4,.032,0xe3d6b8)
    }
    space.add({x,y:y-.4,z,halfX:1.17,halfZ:.46,h:1.25,noRoof:true,surface:'wood'})
    const kit=[],hard=landingKits[kits.length]
    kits.push(kit)
    place({x:x-.63,y:y+.853,z},weapon('usp'),0,kit,false,hard[0])
    place({x,y:y+.853,z},ammunition(12),0,kit,false,hard[1])
    place({x:x+.65,y:y+.853,z},{id:'med'},0,kit,false,hard[2])
  }
  const cachesMesh=b.finish(scene,settlements.mat,'Resistance caches')
  cachesMesh.userData.shotSurface='wood'
  ;(scene.userData.mirrorHide??=[]).push(cachesMesh)
  // Backpacks come last, so that runs saved before they existed still load.
  const lean=(x,y,z,d,id)=>place({x,y,z},{id},atan2(d.nx,d.nz),packs)
  caches.forEach(([x,z],i)=>lean(x+(i?-1.62:1.62),land.height(x,z),z+.1,{nx:0,nz:1},'daypack'))
  posts.forEach(({x,z},i)=>{
    const a=[0,PI/2,-PI/2][i],u=-.55,v=-2.6
    lean(x+cos(a)*u+sin(a)*v,land.height(x,z)+.02,z-sin(a)*u+cos(a)*v,{nx:sin(a),nz:cos(a)},'ruck')
  })
  for(let i=2;i<cabins.loot.length/4;i+=5){
    const h=cabins.houses[i],d=h.door
    lean(h.x+d.nx*3.66-d.nz*1.36,d.y-d.height/2+.004,h.z+d.nz*3.66+d.nx*1.36,d,i%2?'assault':'daypack')
  }
  ;(settlements.footprints??[]).forEach((b,i)=>{
    const d=b.doors[0]
    if(i%4!==1||!d)return
    for(const side of [1,-1]){
      const u=side*((d.width??1.4)/2+.52),x=d.x-d.nx*.62-d.nz*u,z=d.z-d.nz*.62+d.nx*u
      const y=floorAt(land,x,z,land.height(x,z)+.05)
      const taken=(space.near(x,z)??[]).some(o=>!o.roofOnly&&o.y<y+.6&&o.y+o.h>y+.05&&(o.halfX?
        abs(x-o.x)<o.halfX+.17&&abs(z-o.z)<o.halfZ+.17:hypot(x-o.x,z-o.z)<o.r+.17))
      if(taken)continue
      lean(x,y+.004,z,{nx:-d.nx,nz:-d.nz},i%8===1?'assault':'daypack')
      return
    }
  })
  // Append after the old backpacks and shuffle the ridge last so saved
  // seeds reproduce the original sites and their future restocks exactly.
  for(const args of extra)place(...args)
  // New sites go after every historic site, and get their own shuffle.
  // Leave the old seed stream and all existing indices unchanged.
  function stockTools(p,a,u,v,turn=0){
    const x=p.x+u*cos(a)+v*sin(a),z=p.z-u*sin(a)+v*cos(a)
    // Preserve workshop positions and shuffle order. New expeditions make
    // their axes in the field. Old saves can still hold a steel hatchet.
    const item=[{id:'hardware',count:6},{id:'metal',count:3},{id:'hardware',count:12},
      {id:'hardware',count:10},{id:'metal',count:2}][workshop.length%5]
    place({x,y:p.y,z},item,a+turn,workshop)
  }
  for(let i=0;i<cabins.loot.length;i+=4){
    const d=cabins.houses[i/4].door
    stockTools(cabins.loot[i+1],atan2(d.nx,d.nz),.276,.401,PI/2)
  }
  for(const p of settlements.loot){
    if(!p.kind||p.kind==='home')continue
    const a=p.angle??0
    if(p.kind==='dock'){
      const bay=settlements.footprints?.find(b=>abs(p.x-b.x)<b.halfX&&abs(p.z-b.z)<b.halfZ)
      if(bay&&p.y-bay.y>1.09)stockTools(p,a,0,.381)
    }else{
      const back=settlements.footprints?.some(b=>abs(p.x-b.x)<b.halfX&&abs(p.z-b.z)<b.halfZ&&
        (p.x-b.x)*sin(a)+(p.z-b.z)*cos(a)<-1)
      if(back)stockTools(p,a,-.814,.077)
    }
  }
  for(const w of space.wrecks??[]){
    const a=w.yaw,x=w.x-1.49*cos(a)+.73*sin(a),z=w.z+1.49*sin(a)+.73*cos(a)
    stockTools({x,y:floorAt(land,x,z)+.017,z},a,0,0,.27)
    sites.at(-1).oneShot=true
  }
  // Keep all spawned pickup meshes in one frozen container hidden from reflections/mirrors.
  const lootRoot=new T.Group()
  lootRoot.name='Supplies'
  lootRoot.matrixAutoUpdate=false
  lootRoot.updateMatrix();lootRoot.updateMatrixWorld(true)
  lootRoot.updateMatrixWorld=()=>{}
  scene.add(lootRoot)
  ;(scene.userData.reflectHide??=[]).push(lootRoot)
  ;(scene.userData.mirrorHide??=[]).push(lootRoot)
  const cellKey=(i,j)=>((i+256)<<9)|(j+256)
  const siteGrid=new Map()
  for(let i=0;i<sites.length;i++){
    const p=sites[i],k=cellKey(Math.floor(p.x/32),Math.floor(p.z/32))
    let bucket=siteGrid.get(k)
    if(!bucket){bucket=[];siteGrid.set(k,bucket)}
    bucket.push(p)
  }
  const doorGrid=new Map()
  let doorGridLen=-1
  function syncDoors(){
    const list=settlements.doors
    if(!list||list.length===doorGridLen)return
    doorGrid.clear()
    doorGridLen=list.length
    for(let i=0;i<list.length;i++){
      const d=list[i],k=cellKey(Math.floor(d.x/16),Math.floor(d.z/16))
      let bucket=doorGrid.get(k)
      if(!bucket){bucket=[];doorGrid.set(k,bucket)}
      bucket.push(d)
    }
  }
  const shownSites=new Set(),soloEyes=[null]
  let lastX=Infinity,lastY=Infinity,lastZ=Infinity,visDirty=true
  function freezeMesh(m){
    m.traverse(o=>{o.matrixAutoUpdate=false;o.updateMatrix()})
    m.updateMatrixWorld(true)
  }
  function model(item){
    const k=item.id
    if(!templates.has(k)){
      if(backpacks[k])templates.set(k,backpackModel(k))
      else if(k==='axe'&&arms)templates.set(k,arms.pickup(k))
      else if(Object.hasOwn(survivalPose,k))templates.set(k,survivalItemModel(k,settlements.mat))
      else if(!guns[item.id])templates.set(k,packageModel(item,settlements.mat))
      else{
        const gun=arms.pickup(item.id)
        gun.rotation.set(-PI/2,0,0,'YXZ')
        const box=new T.Box3().setFromObject(gun)
        gun.position.y=-box.min.y+.002
        templates.set(k,gun)
      }
    }
    return templates.get(k).clone()
  }
  function clear(p){p.mesh?.removeFromParent();p.mesh=null;shownSites.delete(p);visDirty=true}
  let lootSeed,serial=0,mode='classic'
  function layout(seed){
    const from=mode==='survival'?scarce:stock
    if(seed===null)return from // Original, unseeded saves
    const items=from.slice(),random=rng(seed)
    shuffle(items,field,random)
    // Packs need floor space. Only compact supplies fit the narrow spots by doors.
    const small=porches.filter(i=>goods[items[i].id]&&items[i].id!=='wood')
    shuffle(items,packs.concat(small),random)
    // Each marked cache still offers a complete starting kit.
    for(const kit of kits)shuffle(items,kit,random)
    shuffle(items,ridgeField,random)
    shuffle(items,ridgePacks.concat(ridgePorches.filter(i=>goods[items[i].id]&&items[i].id!=='wood')),random)
    shuffle(items,workshop,random)
    return items
  }
  function reset(seed){
    let items
    if(seed===undefined){
      // Prefer a fresh spot for every firearm, including each cache pistol.
      // Bound the search in case a future pool has too few distinct sites.
      seed=Math.floor(Math.random()*0x100000000)
      for(let attempt=0;attempt<256;attempt++){
        if(attempt)seed=(seed+0x9e3779b9)>>>0
        items=layout(seed)
        if(!items.some(({id},i)=>guns[id]&&sites[i].source?.id===id))break
      }
    }else items=layout(seed)
    lootSeed=seed
    shownSites.clear();visDirty=true
    for(const [i,p] of sites.entries()){
      clear(p)
      p.source=items[i];p.item=p.source;p.restock=0
    }
    for(const p of dropped)clear(p)
    dropped.length=0;serial=0
  }
  // A change of mode lays the same valley out again. Anything that somebody
  // has already taken, swapped or put back stays the way they left it.
  function setWorldMode(next){
    next=next==='survival'?'survival':'classic'
    if(next===mode)return mode
    mode=next
    const items=layout(lootSeed)
    for(const [i,p] of sites.entries()){
      const untouched=p.item===p.source
      p.source=items[i]
      if(untouched){clear(p);p.item=p.source;p.restock=0}
    }
    return mode
  }
  // Dropped things have no fixed place, so a squad tells them apart by key.
  function leave({x,y,z},item,angle=0,born,key=api.tag+(++serial)){
    const p={x,y,z,angle,item,source:null,mesh:null,born,key}
    dropped.push(p)
    visDirty=true
    return p
  }
  // Set something down in front of the feet, short of any wall. Supplies of
  // the same kind pile up in one place instead of littering the floor.
  function drop(s,item){
    const feet=s.y-1.68+.53*(s.crouch||0)
    let spot=null
    for(const reach of [1.15,.8,.45]){
      for(const turn of [0,.42,-.42,.84,-.84]){
        const x=s.x-sin(s.yaw+turn)*reach,z=s.z-cos(s.yaw+turn)*reach,p={x,y:floorAt(land,x,z,feet),z}
        if(abs(p.y-feet)>.75||blocked(s,p))continue
        const other=dropped.find(o=>hypot(o.x-x,o.z-z)<.4&&abs(o.y-p.y)<.3)
        // A part-used can stays by itself, or its fuel would be anyone's guess.
        if(other&&goods[item.id]&&other.item.id===item.id&&item.litres===undefined&&other.item.litres===undefined){other.item.count=(other.item.count??1)+item.count;return other}
        spot??=p
        if(!other)return leave(p,item,s.yaw+turn+(backpacks[item.id]?0:.5*sin(dropped.length*2.4)),s.time)
      }
    }
    return leave(spot??{x:s.x,y:floorAt(land,s.x,s.z,feet),z:s.z},item,s.yaw,s.time)
  }
  function update(s){
    // One computer refills the shelves for a squad, behind everyone's back.
    // In a survival run nobody does. What has been taken is gone.
    const stocking=s.worldMode!=='survival'&&(!s.team||s.team.host)
    if(stocking){
      const survived=s.survived,base=s.base
      let eyes=null
      for(let i=0;i<sites.length;i++){
        const p=sites[i]
        if(p.item||!p.restock||survived<p.restock)continue
        if(base&&(base.x-p.x)**2+(base.z-p.z)**2<=32**2)continue
        if(!eyes)eyes=s.team?s.team.eyes():(soloEyes[0]=s,soloEyes)
        let far=true
        for(let j=0;j<eyes.length;j++){
          const e=eyes[j]
          if((e.x-p.x)**2+(e.z-p.z)**2<=65**2){far=false;break}
        }
        if(far){p.item=p.source;p.restock=0;visDirty=true}
      }
    }
    const sx=s.x,sy=s.y,sz=s.z
    if(visDirty||(sx-lastX)**2+(sy-lastY)**2+(sz-lastZ)**2>=1){
      lastX=sx;lastY=sy;lastZ=sz;visDirty=false
      for(const p of shownSites){
        if(!p.item||!p.mesh||(sx-p.x)**2+(sz-p.z)**2+(sy-p.y)**2>=36**2){
          if(p.mesh)p.mesh.visible=false
          shownSites.delete(p)
        }
      }
      const ci0=Math.floor((sx-36)/32),ci1=Math.floor((sx+36)/32)
      const cj0=Math.floor((sz-36)/32),cj1=Math.floor((sz+36)/32)
      for(let ci=ci0;ci<=ci1;ci++)for(let cj=cj0;cj<=cj1;cj++){
        const bucket=siteGrid.get(cellKey(ci,cj))
        if(!bucket)continue
        for(let i=0;i<bucket.length;i++)show(bucket[i],s,true)
      }
    }
    for(let i=0;i<dropped.length;i++)show(dropped[i],s,false)
  }
  function show(p,s,fixed){
    if(!p.item)return
    const near=(s.x-p.x)**2+(s.z-p.z)**2+(s.y-p.y)**2<36**2
    if(near&&!p.mesh){
      p.mesh=model(p.item);lootRoot.add(p.mesh)
      // Rest the thicker lashing on the ground, preserving the grip
      // origin used by the hand and pack versions of the same model.
      if(p.item.id==='axe')p.mesh.position.y=.002-new T.Box3().setFromObject(p.mesh).min.y
      p.rest=p.mesh.position.y+p.y
      p.mesh.position.add(p);p.mesh.rotation.y=p.angle
      freezeMesh(p.mesh)
    }
    if(!p.mesh)return
    p.mesh.visible=near
    if(fixed){
      if(near)shownSites.add(p)
      else shownSites.delete(p)
    }
    // A dropped item leaves the hands and lands with a small bounce.
    if(p.born!==undefined){
      const t=(s.time-p.born)/.36
      if(t>=1.5||t<0){p.mesh.position.y=p.rest;p.born=undefined}
      else p.mesh.position.y=p.rest+(t<1?.95*(1-t*t):.05*sin((t-1)*2*PI))
      p.mesh.updateMatrix()
      p.mesh.updateMatrixWorld(true)
    }
  }
  function blocked(s,p){
    for(let i=1;i<21;i++){
      const t=i/21,x=s.x+(p.x-s.x)*t,z=s.z+(p.z-s.z)*t,y=s.y+(p.y+.08-s.y)*t
      const list=space.near(x,z)
      if(!list)continue
      for(let k=0;k<list.length;k++){
        const o=list[k]
        if(o.roofOnly||o.door===p||y<o.y||y>o.y+o.h||!o.halfX)continue
        if(abs(x-o.x)<o.halfX&&abs(z-o.z)<o.halfZ)return true
      }
    }
    return false
  }
  function focus(s){
    if(!s.grounded||s.phase!=='ground'||s.mapProgress>0)return null
    const fx=-sin(s.yaw)*cos(s.pitch),fz=-cos(s.yaw)*cos(s.pitch),fy=sin(s.pitch)
    let best=null,score=Infinity
    function check(p,door){
      const x=p.x-s.x,z=p.z-s.z
      if(abs(x)>2.5||abs(z)>2.5)return
      const y=p.y-s.y,d=hypot(x,y,z)
      if(d>(door?2.48:2.28))return
      const dot=(x*fx+y*fy+z*fz)/d
      if(dot<(door?.23:.4)&&d>1.05)return
      const rank=d+(1-dot)*3.9
      if(rank>=score||blocked(s,p))return
      score=rank;best=p
    }
    syncDoors()
    const di0=Math.floor((s.x-2.6)/16),di1=Math.floor((s.x+2.6)/16)
    const dj0=Math.floor((s.z-2.6)/16),dj1=Math.floor((s.z+2.6)/16)
    for(let i=di0;i<=di1;i++)for(let j=dj0;j<=dj1;j++){
      const bucket=doorGrid.get(cellKey(i,j))
      if(!bucket)continue
      for(let k=0;k<bucket.length;k++)check(bucket[k],true)
    }
    const si0=Math.floor((s.x-2.6)/32),si1=Math.floor((s.x+2.6)/32)
    const sj0=Math.floor((s.z-2.6)/32),sj1=Math.floor((s.z+2.6)/32)
    for(let i=si0;i<=si1;i++)for(let j=sj0;j<=sj1;j++){
      const bucket=siteGrid.get(cellKey(i,j))
      if(!bucket)continue
      for(let k=0;k<bucket.length;k++)if(bucket[k].item)check(bucket[k],false)
    }
    for(let i=0;i<dropped.length;i++)check(dropped[i],false)
    return best
  }
  function prompt(s){
    const p=focus(s)
    if(!p)return ''
    if(!p.item)return p.open?'Close door':(p.boards?'Remove plank':'Open door')+' &nbsp; · &nbsp; '+kbd('board')+'Reinforce '+p.boards+'/3'
    const {id,count}=p.item
    if(guns[id]){
      const slot=s.slotFor(id),old=s.slots[slot]
      if(old===id)return count?'Strip '+count+(s.hard?' × '+goods[gunAmmo[id]].name:' ammo')+' from '+guns[id].name:guns[id].name+'  ·  Empty magazine'
      const action=old?'Swap '+guns[old].name+' for ':'Take '
      return action+guns[id].name+'  ·  Slot '+(slot+1)+'  ·  '+count+' loaded'
    }
    if(backpacks[id]){
      const inside=p.item.cells?.length?'  ·  '+p.item.cells.length+' stacks inside':''
      return (s.worn?'Swap '+backpacks[s.worn].name+' for ':'Take ')+backpacks[id].name+'  ·  '+backpacks[id].cells+' more places'+inside
    }
    const full=s.bag.room(id)?'':'  ·  No room',litres=fuelHeld[id]?litresIn(p.item):0
    return 'Take '+(id==='ammo'?count+' ammo':isCaliberAmmo(id)?(count??1)+' × '+goods[id].name:goods[id].name+(count>1?' × '+count:''))+(litres>=.05?'  ·  '+Number(litres.toFixed(1))+' L':'')+full
  }
  function use(s){
    const p=focus(s)
    if(!p)return false
    if(!p.item){
      if(p.boards){
        p.barricade(--p.boards);s.pack.wood++;p.integrity=Math.min(60+70*p.boards,p.integrity)
        s.emit('build');s.shadowAt=s.time+.05;return true
      }
      if(p.toggle(s)){s.emit('door',p);s.shadowAt=s.time+.43}
      else s.tell('Step clear of the doorway',1)
    }else{
      const swap=s.receive(p.item)
      if(swap===false)return true
      clear(p);p.item=swap
      const at=dropped.indexOf(p)
      if(at<0)p.restock=swap||p.oneShot?0:s.survived+290
      else if(!swap)dropped.splice(at,1)
    }
    return true
  }
  // Someone else took, swapped or put down what lies here.
  function put(p,item,restock=0){clear(p);p.item=item;p.restock=restock}
  function take(key){
    const i=dropped.findIndex(p=>p.key===key)
    if(i>=0)clear(dropped.splice(i,1)[0])
  }
  const api={items:sites,get seed(){return lootSeed},get worldMode(){return mode},setWorldMode,tag:'',dropped,model,drop,leave,put,take,update,reset,prompt,focus,use}
  reset()
  return api
}
