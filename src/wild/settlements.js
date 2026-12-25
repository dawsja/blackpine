import {pavedPad} from './models/quayside.js'
import * as T from 'three'
import surfaceUrl from './urban/district.webp?inline'
import reliefUrl from './urban/relief.webp?inline'
import distressUrl from './urban/decay.webp?inline'
import {wrecks} from './urban-wrecks.js'
import standUrl from './trees/stands.webp?inline'
import {rng} from './land.js'
import {ridgeName} from './winter.js'
import {snowpack} from './snowpack.js'
import {masonry,finishId as finish} from './urban-batch.js'
import {architecture} from './urban-architecture.js'
import {contacts} from './urban-interiors.js'
import {setDoorClock,resetDoorClock} from './urban-doors.js'

import {districts as grids,pave,halfWidth,settlementRoadOffset,roads} from './urban-roads.js'
import {lumberLot} from './urban-mill.js'
import {streetFurniture} from './urban-props.js'
import {waterfront} from './models/waterfront.js'
import {firewood} from './models/timber.js'
import {commons,wharf,creekLot,terraces} from './models/commons.js'
export {settlementRoadOffset}
const {hypot,floor}=Math
const noop=()=>{}
const steel=0x414647,silver=0x8e9693

let finishes
async function loadFinishes(){
  const loader=new T.TextureLoader()
  const [map,stand,distress,relief]=await Promise.all([surfaceUrl,standUrl,distressUrl,reliefUrl].map(url=>loader.loadAsync(url)))
  map.colorSpace=stand.colorSpace=distress.colorSpace=T.SRGBColorSpace
  distress.anisotropy=8
  const scar=new T.MeshLambertMaterial({map:distress,transparent:true,depthWrite:false,vertexColors:true,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,side:T.DoubleSide})
  scar.forceSinglePass=true
  map.anisotropy=8;stand.anisotropy=2
  const maps={map,vertexColors:true,bumpMap:relief,roughnessMap:relief,metalnessMap:relief}
  const mat=new T.MeshStandardMaterial({...maps,bumpScale:1.18,roughness:1,metalness:.72})
  const glazing=new T.MeshStandardMaterial({...maps,transparent:true,
    bumpScale:.46,roughness:.88,metalness:1,opacity:.37,depthWrite:false,side:T.DoubleSide})
  glazing.forceSinglePass=true
  return {mat,stand,glazing,scar}
}
export function townFinishes(){
  return finishes??=loadFinishes()
}
export async function createSettlements(scene,land,space,maps,forest){
  land.roadOffset=settlementRoadOffset
  const {mat,stand,glazing,scar}=await townFinishes()
  const snow=maps?snowpack(scene,land,space,maps,mat):null
  const fine=[],groves=[],rooms=[],doors=[],loot=[],footprints=[],fires=[],districtsMeta=[]
  const reflectHide=(scene.userData.reflectHide??=[])
  const mirrorHide=(scene.userData.mirrorHide??=[])
  for(let index=0;index<grids.length;index++){
    const town=index!==0,mill=index===2,{xs,zs,y,alpine}=grids[index],rand=rng(1402+index)
    const area=new T.Group()
    area.position.y=y
    area.name=alpine?ridgeName:mill?'Cedar Bend':town?'Mill Creek':'Port district'
    area.userData.shotSurface='stone'
    scene.add(area)
    const trees=[],streets=masonry()
    const glass=masonry(),shade=contacts()
    const dirt=masonry(),worn=rng(7812+index)
    const site={scene,space,mat,area,y,doors,loot,rooms,footprints,glass,shade,dirt,worn,fires}
    if(alpine)site.snow=snow
    const firstDoor=doors.length
    const pole=(x,z,r,h)=>space.add({x,z,y,r,h,surface:'metal'})
    function building(b,f,x,z,w,d,q,kind,levels,sign=0,options={}){
      const swap=Math.round(q)%2!==0
      architecture(b,f,{x,z,w:swap?d:w,d:swap?w:d,q,kind,levels,sign,site,...options},rand)
    }
    function tree(x,z,h,kind=4){
      // Some plazas mount their trees in raised stone planters. Leave
      // the pot behind and place the cut end on its soil after felling.
      const pot=forest&&space.near(x,z)?.find(o=>o.surface==='stone'&&o.r&&o.x===x&&o.z===z&&o.h<1)
      const trunk={x,y:y+(pot?.h??0),z,h,kind,r:.011*h,surface:'wood',planter:pot?.r??0}
      trees.push(trunk)
      space.add(trunk)
      if(!town){
        signs.place(x,z)
        signs.box(0,.127,0,1.21,.026,1.21,0x4c4f4a)
        signs.flat(0,.159,0,1.085,1.085,2,0x986e4f)
        if(!forest)signs.pipe([0,.158,0],[0,h*.325,0],h*.0148,0x4b4138,8,h*.007)
      }
    }
    const {ring}=grids[index]
    const half=k=>halfWidth(grids[index],k)
    pave(streets,grids[index])
    streets.finish(area,mat,'Road surface and markings',false)
    const signs=masonry()
    // Face approaching traffic, on the driver's right and before the
    // crossing. Left/right service names follow the axes of the corner.
    for(let q=0;q<4;q++){
      const a=[0,1,0,-1][q],b=[1,0,-1,0][q]
      const place=(cx,cz,along,across,limit=false)=>{
        const x=cx+a*along+b*across,z=cz+b*along-a*across
        streetSign(signs,x,z,q,town,limit)
        pole(x,z,.065,limit?2.61:3.11)
      }
      place(xs[2],zs[2],half(2)+2.63,half(2)+.773)
      if(!town){
        for(const k of [1,3]){
          place(xs[q%2?2:k],zs[q%2?k:2],half(2)+2.51,half(k)+.79)
        }
      }
      if(grids[index].exits.includes('SENW'[q])){
        const extent=q%2?xs:zs
        const length=Math.abs(extent[q<2?4:0]-extent[2])
        place(xs[2],zs[2],length-10.1,half(2)+.682,true)
      }
    }
    for(let ix=0;ix<4;ix++)for(let iz=0;iz<4;iz++){
      if(grids[index].omit.includes(10*ix+iz))continue
      const b=masonry(),f=masonry()
      const left=xs[ix]+(ix===0?(ring||.66):half(ix)),right=xs[ix+1]-(ix===3?(ring||.66):half(ix+1))
      const top=zs[iz]+(iz===0?(ring||.66):half(iz)),bottom=zs[iz+1]-(iz===3?(ring||.66):half(iz+1))
      const x=(left+right)/2,z=(top+bottom)/2,w=right-left,d=bottom-top
      const front=iz<2?0:2,sign=iz<2?1:-1
      const central=(ix===1||ix===2)&&(iz===1||iz===2)
      site.pavement=!town?.129:mill?(central?.113:ix===0||iz===3?0:.086):central||ix===0&&iz===1?.129:0
      let furnished=false
      if(alpine){
        // A small commercial centre around the junction, with timber
        // lodges and cottages along the four approaches. The side lots
        // face the loop streets, so both entrances lead to open ground.
        site.pavement=central?.115:0
        const q=ix===0?1:ix===3?3:front
        if(central){
          b.box(x,-.08,z,w,.195,d,0xc0c3c0,3)
          const shop=ix===1&&iz===1?'lodge':ix===2&&iz===2?'office':'brick'
          const levels=ix===1?(iz===1?2:4):(iz===1?3:6)
          const k=2*(ix-1)+iz-1
          const label=[finish.general,finish.diner,finish.market,finish.clinic][k]
          building(b,f,x,z-sign*.61,w-6.3,d-9,front,shop,levels,[0,3,6,2][k],{wing:1.65,label})
          space.add({x,y:y-.045,z,h:.16,halfX:w/2,halfZ:d/2,r:hypot(w,d)*.5,roofOnly:true,deck:true,surface:'concrete'})
          // Leave the entrance and the crosswalks clear of piled snow.
          for(const s of [-1,1])b.box(x+s*(w*.5-.1),.113,z,.2,.062,d,0xb0b0a8)
        }else{
          const kind=ix===1&&iz===0||ix===3&&iz===2?'lodge':'home'
          building(b,f,x,z,12.6+rand()*1.3,12.1+rand()*1.9,q,kind,kind==='lodge'?2:1+(ix+iz)%2,(ix*3+iz)%8,{label:ix===1?finish.motel:finish.general})
          const px=x+(ix<2?-8.56:8.56),pz=z+(iz<2?1:-1)*2.64
          f.place(px,pz)
          firewood(f,0,0,ix*5+iz)
          snow?.roof(px,y+1.175,pz,0,1.112,1.645,0,.094)
          space.add({x:px,z:pz,y,halfX:.62,halfZ:.88,h:1.27,surface:'wood'})
        }
      }else if(mill){
        lumberLot(b,f,{ix,iz,x,z,w,d,left,right,top,bottom,building,tree,space,y})
      }else if(ix===0&&!town){
        if(iz===0)wharf(b,f,site,building,container)
        if(iz===1)commons(b,f,site,x,z,tree,true)
        if(iz===2)terraces(b,f,site,building)
      }else if(town&&creekLot(b,f,site,ix*10+iz,building,tree)){
        furnished=true
      }else if(!town){
        b.box(x,.04,z,w,.089,d,0xd5d2c9,3)
        for(let s=0;s<4;s++){
          const width=s%2?d:w,dep=s%2?w:d
          b.place(x,z,s);f.place(x,z,s)
          b.box(0,.042,dep*.5-.11,width,.108,.21,0x93938b)
          f.flat(0,.154,dep*.5-.21,width,.031,30,0x545451)
          for(let n=1;n<width-.2;n+=2.19)f.flat(n-width*.5,.156,dep*.5-.117,.018,.21,30,steel)
        }
        const levels=[[4,14,6,3],[4,9,12,4],[2,4,3,2]][ix-1][iz]
        if(central){
          const facing=ix===iz?(ix===1?1:3):front
          building(b,f,x-2*Math.sin(facing*Math.PI/2),z-2*Math.cos(facing*Math.PI/2),w-10,d-10,facing,levels>7?'office':'brick',levels,ix+iz*2-2,{wing:5.56})
          for(const s of [-1,1])tree(x+w*.353*s,z+sign*(d*.5-2),6.61+rand()*1.21)
        }else{
          const gap=3.12,ww=(w-5-gap)*.5
          for(const s of [-1,1]){
            const dd=d-8-rand()*4.1
            const pz=z+sign*(d*.5-3.44-dd*.5-(s===1?2.45:0))
            building(b,f,x+s*(ww+gap)*.5,pz,ww,dd,front,'brick',levels+(s>0?1:0),(ix+iz*2+(s===1?1:0))%8,{wing:s===1?4.2:1.65})
          }
        }
      }else{
        const width=10.2+rand()*3.18,dep=11.2+rand()*2.91
        const pz=z+sign*(d*.5-dep*.5-5.32)
        const towerLot=ix===3&&iz===0
        const hx=x+(towerLot?-2.73:ix===0?.9:-.9)
        building(b,f,hx,pz,width,dep,front,'home',rand()>.59?2:1)
        b.flat(hx,.082,z+sign*(d*.5-3),2.72,6,3,0xb3b0a1)
        b.flat(right-2.6,.096,z+sign*d*.22,3.8,d*.56,2,0xdfd9cd)
        pavedPad(space,hx,z+sign*(d*.5-3),2.72,6,y+.082)
        pavedPad(space,right-2.6,z+sign*d*.22,3.8,d*.56,y+.096)
        tree(left+1.89,z+sign*(d*.5-3.06),8+rand()*4.71)
        tree(left+2.16,z-sign*(d*.5-2.1),9+rand()*6.1,floor(rand()*4))
        if(towerLot)waterTower(b,f,right-3.95,top+8.14,space,y)
        else tree(right-2.51,z-sign*(d*.5-3.34),8.65+rand()*6.3,floor(rand()*4))
      }
      const sx=ix<2?right-1.13:left+1.13,sz=iz<2?bottom-1.04:top+1.04
      const turn=ix<2?1:3
      if(!town||central){
        lamp(f,sx,sz,turn);pole(sx,sz,.13,6.83)
      }
      if(!town&&ix>0){
        const px=x+2.4,pz=z-sign*(d*.5-1.9)
        waste(f,px,pz,front+2)
        space.add({x:px,z:pz,y,halfX:1.13,halfZ:.68,r:1.34,h:1.41,surface:'metal'})
      }
      if(central&&!furnished)streetFurniture(f,space,{x,y,z,ix,iz,w,d,sign,front,town,mill})
      b.finish(area,mat,'Block '+ix+'-'+iz)
      const mesh=f.finish(area,mat,'Trim and street furniture')
      if(mesh){
        reflectHide.push(mesh);mirrorHide.push(mesh)
        fine.push({mesh,x,y,z,far:false})
      }
    }
    for(let di=firstDoor;di<doors.length;di++)doors[di].town=true
    signs.finish(area,mat,'Traffic control')
    wrecks(site,index,grids[index])
    const marks=dirt.finish(area,scar,'Shattered panes, soot and weathering',false)
    marks.userData.shotSurface=false
    marks.renderOrder=1
    mirrorHide.push(marks)
    const windowGlass=glass.finish(area,glazing,'Window glass',false)
    const contactShade=shade.finish(area)
    if(contactShade){reflectHide.push(contactShade);mirrorHide.push(contactShade)}
    const cx=(xs[0]+xs[4])*.5,cz=(zs[0]+zs[4])*.5
    const rad=hypot(xs[4]-xs[0],zs[4]-zs[0])*.5
    districtsMeta.push({cx,y,cz,rad,marks,windowGlass,contactShade})
    if(town&&!mill)utilityLine(area,mat,xs,zs,pole)
    area.updateMatrixWorld(true)
    area.traverse(o=>{o.matrixAutoUpdate=false})
    area.updateMatrixWorld=noop
    if(forest)forest.plantStreet(trees)
    else groves.push(...streetTrees(scene,stand,trees,y))
  }
  const harbor=waterfront(scene,land,space,mat,loot)
  let lastX=Infinity,lastY=Infinity,lastZ=Infinity,lastGroveHigh=null
  function update(camera,t){
    // Support both the existing camera/clock pass and a clock-only tick.
    if(typeof camera==='number'){harbor.update(camera);return}
    setDoorClock(t)
    for(let i=0;i<doors.length;i++){
      if(doors[i].moving)doors[i].update(t)
    }
    const p=camera.position,x=p.x,y=p.y,z=p.z
    harbor.update(t,p)
    const moved=(x-lastX)**2+(y-lastY)**2+(z-lastZ)**2
    if(moved<1)return
    lastX=x;lastY=y;lastZ=z
    for(let i=0;i<districtsMeta.length;i++){
      const dm=districtsMeta[i],dx=x-dm.cx,dz=z-dm.cz,dy=y-dm.y,d2=dx*dx+dz*dz+dy*dy
      if(dm.contactShade)dm.contactShade.visible=d2<(100+dm.rad)**2
      if(dm.marks)dm.marks.visible=d2<(230+dm.rad)**2
      if(dm.windowGlass)dm.windowGlass.visible=d2<(340+dm.rad)**2
    }
    for(let i=0;i<fine.length;i++){
      const piece=fine[i],dx=x-piece.x,dz=z-piece.z,dy=y-piece.y,d=dx*dx+dz*dz+dy*dy
      const show=d<102**2
      piece.mesh.visible=show
      if(show){
        const isFar=d>=52**2
        if(isFar!==piece.far){
          piece.far=isFar
          piece.mesh.geometry.setDrawRange(0,isFar?piece.mesh.geometry.userData.farCount:Infinity)
        }
      }
    }
    for(let i=0;i<groves.length;i++){
      const tree=groves[i],high=y>tree.position.y+17
      if(high!==tree.userData.high){
        tree.userData.high=high
        tree.geometry.setDrawRange(0,high?18:12)
      }
    }
    for(let i=0;i<rooms.length;i++){
      const room=rooms[i],dx=x-room.x,dz=z-room.z,dy=y-room.y,lim=41+room.r
      room.mesh.visible=dx*dx+dz*dz+dy*dy<lim*lim
    }
    for(let i=0;i<doors.length;i++){
      const door=doors[i],group=door.group
      const dx=door.x-x,dz=door.z-z,dy=door.y-y,d=dx*dx+dz*dz+dy*dy
      if(door.town)group.visible=d<155**2
      if(group.visible){
        const levels=group.userData.levels
        group.geometry=d<38**2?levels.near:levels.far
      }
    }
  }
  function nearestDoor(x,z,radius=2.6){
    let best=null
    for(const d of doors){
      const distance=hypot(d.x-x,d.z-z)
      if(distance<radius){radius=distance;best=d}
    }
    return best
  }
  function reset(){
    resetDoorClock()
    lastX=Infinity
    for(const d of doors)d.reset?.()
  }
  return {update,doors,loot,footprints,roads,waterfront:harbor.map,fires,mat,glazing,scar,snow,nearestDoor,toggleDoor:(door,state)=>door.toggle(state),reset}
}

function lamp(f,x,z,q){
  f.place(x,z,q)
  f.pipe([0,.03,0],[0,.65,0],.15,steel,8,.124)
  f.pipe([0,.62,0],[0,6.36,0],.097,silver,8,.058)
  f.pipe([0,6.33,0],[0,6.83,.55],.061,silver)
  f.pipe([0,6.83,.51],[0,6.83,2.08],.061,silver)
  f.pipe([0,5.96,0],[0,6.82,1.61],.029,silver)
  f.box(0,6.64,2.35,.391,.24,.77,steel)
  f.box(0,6.606,2.35,.306,.055,.639,0xc9bea1)
}
function streetSign(f,x,z,q,town,limit){
  f.place(x,z,q)
  if(limit){
    f.pipe([0,.034,0],[0,2.571,0],.041,silver)
    f.box(0,1.65,.041,.619,.92,.05,steel)
    f.wall(0,1.661,.081,.606,.892,town?34:33)
    return
  }
  f.pipe([0,.041,0],[0,3.43,0],.048,silver)
  f.octagon(0,1.934,.068,.385,32,0xffffff)
  f.box(0,2.945,0,1.806,.429,.099,steel)
  f.place(x,z,q+1)
  f.box(0,2.4,0,1.596,.38,.102,steel)
  for(const s of [0,2]){
    f.place(x,z,q+s)
    f.wall(0,2.952,.06,1.78,.414,(town?42:40)+(q%2))
    f.place(x,z,q+1+s)
    f.wall(0,2.407,.062,1.57,.368,(town?43:41)-(q%2))
  }
}
function waste(f,x,z,q){
  f.place(x,z,q)
  f.box(0,.23,0,2.19,1.14,1.31,0x678578,finish.rust)
  f.wall(0,.734,.723,.574,.168,finish.warning)
  f.box(0,1.31,0,2.29,.161,1.36,0x252c2d)
  for(let j=0;j<9;j++)f.box((j-4)*.238,1.474,0,.067,.048,1.16,0x2f3332)
  for(let j=0;j<6;j++)f.box((j-2.5)*.36,.31,.682,.046,.97,.058,0x38493e)
  for(const s of [-1,1]){
    f.box(s*.87,.15,0,.195,.16,1.22,0x26292a)
    f.box(s*1.111,.61,0,.23,.29,1.25,0x435e52)
  }
}
function container(b,f,x,z,i,space,y){
  b.place(x,z);f.place(x,z)
  const c=[0x994839,0x365762,0x969381][i]
  b.box(0,.154,0,2.52,2.59,9.09,c,6)
  for(const s of [-1,1]){
    b.box(s*1.27,2.65,0,.14,.13,9.16,c)
    f.box(s*1.27,.14,0,.14,.15,9.16,c)
    for(let i=-4.2;i<4.4;i+=.34)f.box(s*1.284,.21,i,.049,2.38,.126,c)
    for(let j=-1;j<=1;j+=2)f.box(j*1.23,.14,s*4.55,.166,2.65,.137,c)
    for(let j=-1.5;j<2;j++){
      f.pipe([j*.59,.23,s*4.608],[j*.59,2.681,s*4.608],.034,silver)
      for(const h of [.27,1.11,2.484])f.box(j*.59,h,s*4.605,.153,.089,.111,steel,finish.rust)
      f.box(j*.59+.119,1.06,s*4.651,.253,.046,.066,silver)
    }
    f.box(0,.213,s*4.581,.042,2.446,.047,steel)
    if(s>0)f.wall(.574,1.71,4.6,.476,.156,finish.warning)
  }
  space.add({x,y,z,halfX:1.3,halfZ:4.59,r:4.79,h:2.79,surface:'metal'})
}
function waterTower(b,f,x,z,space,y){
  b.place(x,z);f.place(x,z)
  for(let i=0;i<4;i++){
    const q=i*Math.PI/2
    const c=Math.cos(q),s=Math.sin(q)
    const root=[2.15*(c+s),.1,2.15*(s-c)]
    b.pipe(root,[1.63*(c+s),12.19,1.63*(s-c)],.18,steel)
    b.box(root[0],.09,root[2],.74,.74,.74,0xaaa599)
    space.add({x:x+root[0],y,z:z+root[2],r:.33,h:12,surface:'metal'})
    for(let j=0;j<=2;j++){
      const a=2.15-.17*j,t=a-.17
      for(const k of [-1,1])f.pipe([a*(c+k*s),j*4+.35,a*(s-k*c)],[t*(c-k*s),j*4+4.36,t*(s+k*c)],.056,steel)
    }
  }
  b.pipe([0,.1,0],[0,13,0],.34,silver,10)
  b.pipe([0,11.81,0],[0,12.1,0],3.46,steel,20)
  b.pipe([0,12.1,0],[0,17.41,0],3.22,0xb9b3a2,24)
  b.pipe([0,13.1,0],[0,14.0,0],3.236,0x934831,24)
  b.pipe([0,17.33,0],[0,18.43,0],3.5,0x585956,24,.31)
  for(let i=0;i<6;i++)f.pipe([0,12.2+i,0],[0,12.28+i,0],3.255,steel,24)
  for(const s of [-1,1])f.pipe([s*.26,.2,3.57],[s*.26,17.62,3.57],.027,silver,5)
  for(let j=.31;j<17.6;j+=.336)f.pipe([-.26,j,3.57],[.26,j,3.57],.019,silver,4)
  space.add({x,z,y,r:.34,h:12.3,surface:'metal'})
}
function utilityLine(area,mat,xs,zs,pole){
  const f=masonry()
  const z=zs[2]-4.52
  for(let n=0;n<5;n++){
    const x=xs[n]+(n>1?-5.34:5.34)
    pole(x,z,.135,8.37)
    f.pipe([x,.06,z],[x,8.37,z],.133,0x665342,8,.106)
    f.box(x,8,z,.14,.16,2.27,0x866956)
    for(const s of [-1,0,1]){
      f.pipe([x,8.11,z+s*.94],[x,8.35,z+s*.94],.088,0x616e66)
      if(n===4)continue
      const gap=xs[n+1]+(n>=1?-5.34:5.34)-x
      const point=u=>[x+gap*u,8.31-4.38*u*(1-u),z+s*.94]
      for(let j=0;j<10;j++)f.pipe(point(j*.1),point((j+1)*.1),.017,steel,3)
    }
  }
  f.finish(area,mat,'Overhead service line')
}

// Short trees at the street edge use the same three crossed photographs
// as the distant forest. A horizontal crown slice is visible from above.
const streetTreeMats=new WeakMap()
function streetTreeMaterial(map){
  let pair=streetTreeMats.get(map)
  if(pair)return pair
  const material=new T.MeshLambertMaterial({map,alphaTest:.45,alphaToCoverage:true,side:T.DoubleSide,color:0xbdc4b5})
  material.customProgramCacheKey=()=>'street-trees'
  const depth=new T.MeshDepthMaterial({map,alphaTest:.45,side:T.DoubleSide,depthPacking:T.RGBADepthPacking})
  depth.customProgramCacheKey=()=>'street-trees-depth'
  for(const m of [material,depth])m.onBeforeCompile=s=>{
    s.vertexShader='attribute float kind;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv.x+=kind*.2;')
  }
  pair={material,depth}
  streetTreeMats.set(map,pair)
  return pair
}
function streetTrees(scene,map,items,y){
  if(!items.length)return []
  const {material,depth}=streetTreeMaterial(map)
  const p=[],uv=[],index=[]
  function slice(v,j){
    const o=p.length/3,top=1-(j*832+1)/2112,bottom=top-((j===2?448:832)-2)/2112,l=.0004,r=l+.1992
    p.push(...v);uv.push(l,bottom,r,bottom,r,top,l,top);index.push(o,o+1,o+2,o,o+2,o+3)
  }
  slice([-6,-1,0,6,-1,0,6,22,0,-6,22,0],0)
  slice([0,-1,6,0,-1,-6,0,22,-6,0,22,6],1)
  slice([-6,12,6,6,12,6,6,12,-6,-6,12,-6],2)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(index);g.computeVertexNormals()
  const kinds=new Float32Array(items.length)
  const mesh=new T.InstancedMesh(g,material,items.length)
  mesh.userData.shotStand=true
  mesh.customDepthMaterial=depth
  const matrix=new T.Matrix4(),scale=new T.Vector3()
  for(let i=0;i<items.length;i++){
    const {x,z,h,kind}=items[i]
    kinds[i]=kind
    mesh.setMatrixAt(i,matrix.makeRotationY(i*2.474).scale(scale.setScalar(h*.05)).setPosition(x,0,z))
  }
  g.setAttribute('kind',new T.InstancedBufferAttribute(kinds,1))
  mesh.instanceMatrix.needsUpdate=true
  mesh.position.y=y;mesh.castShadow=true;mesh.receiveShadow=true;mesh.name='Street trees'
  mesh.computeBoundingSphere()
  mesh.matrixAutoUpdate=false;mesh.updateMatrix();mesh.updateMatrixWorld(true);mesh.updateMatrixWorld=noop
  scene.add(mesh)
  return [mesh]
}
