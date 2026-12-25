import {seatTime} from './reload.js'
import {stepLength} from './survivor-stride.js'
import {waveHeight} from './waves.js'
import {key as named,kbd} from './bindings.js'
import {backpacks,carriedAxe,columns,createStash,createStore,drawFuel,fuelCarried,fuelHeld,fuelRoom,goods,isAxe,litresIn,pockets,pourFuel,send,shift} from './inventory.js'
import {fieldPaper} from './field-paper.js'
import {craftingPage} from './crafting.js'
import {cabins,posts,clamp,smooth,lerp,playLimit,eastFence,southFence,boundary} from './land.js'
import {jumpPlaces} from './seats.js'
import {climbStep,release} from './build-physics.js'
import {floorAt} from './footing.js'
import {dayLength,weatherAt} from './weather.js'
import {snowCover} from './winter.js'
import {NOISE_PROFILES,compassPoint} from './ecology.js'
import {DROP_BRIEFING,notePage as journal} from './note-sheet.js'
import {caliberAmmoIds,craftRecipe,gunAmmo,isCaliberAmmo,recipeById,recipeStatus,survivalGoods} from './survival-catalog.js'
import {applySleep,createSurvivalState,exertion,sleepHours,sleepStatus,survivalDrainRates,survivalModifiers} from './survival-state.js'
import {LANDMARKS,LOCKS,LOOT_IDS,SPRINGS,bearingTo,gridSquare,isDepleted,milling,mineDepthAt,readNote,skiffRate,skiffRoute,startSearch,waterSourceAt} from './world-content.js'
const {abs,floor,hypot,min,max,exp,cos,sin,sqrt,atan2}=Math
const TICK=1/240
const damp=(a,b,k,dt)=>lerp(a,b,1-exp(-k*dt))
const E14=exp(-14*TICK),E12=exp(-12*TICK),E15=exp(-15*TICK)
const D8=1-exp(-8*TICK),D64=1-exp(-6.4*TICK),D41=1-exp(-4.1*TICK)
const D148=1-exp(-1.48*TICK),D115=1-exp(-1.15*TICK),D36=1-exp(-3.6*TICK)
const D7=1-exp(-7*TICK),D16=1-exp(-16*TICK),D9=1-exp(-9*TICK)
const D12=1-exp(-12*TICK),D18=1-exp(-18*TICK),D35=1-exp(-3.5*TICK)
const D22=1-exp(-22*TICK),D11=1-exp(-11*TICK)
const D48=1-exp(-4.8*TICK),D68=1-exp(-6.8*TICK),D62=1-exp(-6.2*TICK),D60=1-exp(-6*TICK),D32=1-exp(-3.2*TICK)
const TAU=Math.PI*2
const dampT=(a,b,k,dt,d)=>dt===TICK?a+(b-a)*d:lerp(a,b,1-exp(-k*dt))
const crossed=(a,b,target)=>a<=b?(a<target&&b>=target):(a<target||b>=target)
export const guns={
  ak:{name:'AK-47',cap:30,interval:.100,reload:2.54,kick:.024,damage:46},
  usp:{name:'USP .45',pistol:true,cap:12,interval:.16,reload:1.96,kick:.034,damage:41,semi:true},
  shotgun:{name:'M590 Mag-Fed',cap:6,interval:.82,reload:3.12,kick:.071,damage:23,semi:true},
  scout:{name:'M700 Scout',cap:5,interval:1.13,reload:2.55,kick:.054,damage:112,semi:true},
  mp5:{name:'MP5A3',cap:25,interval:.092,reload:2.31,kick:.018,damage:29},
  carbine:{name:'M4A1',cap:30,interval:.079,reload:2.26,kick:.021,damage:38},
  knife:{name:'M9 Field Knife',cap:0,interval:.52,kick:.004,damage:57}
}
// ---- Blade and axe ----
// Seconds from the start of a swing until it lands, and until the next one.
// The first two columns are a light swing and a charged one.
const swings={
  knife:{lands:[.145,.18],rests:[guns.knife.interval,.76]},
  axe:{lands:[.265,.29],rests:[.69,.94]}
}
const thrust={lands:.196,rest:.79}
// A press held for this long starts to wind up, and is at its heaviest after
// the second number. Letting go below `least` is still only a light swing.
const windUp={delay:.16,time:.42,least:.38,stamina:.14}
const heavy={knife:guns.knife.damage*1.85,axe:125,reach:1.98,cost:.22}
const light={cost:.06,combo:1.25}
const parry={time:.24,rest:.52,counter:2,bonus:1.5}
const shoving={rest:.65,cost:.15,reach:2.3,cone:.35}
// Which way the view is dragged by the first, second and third light swing.
const drag=[-.021,.021,-.03]
export const firearms=Object.keys(guns).filter(id=>id!=='knife')
const emptyMagazines=()=>Object.fromEntries(firearms.map(id=>[id,0]))
// Usable parts left in each firearm once it is stripped at a bench.
const gunScrap={usp:1,shotgun:1,mp5:2,scout:2,ak:2,carbine:2}
const supplies=['med','food','water','wood']
// The valley uses this same set to validate returns, save rows and squad
// deltas. Crafted goods can now be left behind, without changing spawn tables.
for(const id of Object.keys(goods))if(id!=='ammo')LOOT_IDS.add(id)

// Boxes store aggregate counts. Keep the arrangement local to the open lid,
// including when a squad update replaces every item object in the box.
function containerLocker(box){
  const {id,type:kind,name,place}=box,slots=[null,null,null]
  const rows=({drawer:2,cabinet:2,medCabinet:2,glovebox:2,shippingContainer:4,supplyPod:4,armoryCage:4})[kind]??3
  const store=createStore(rows*columns)
  let last=[]
  const view={id,kind,name,place,container:box,store,slots,sync}
  function sync(target){
    const {items}=view.container
    if(last.length===items.length){
      let i=0
      while(i<items.length&&last[i].id===items[i].id&&last[i].count===items[i].count)i++
      if(i===items.length)return view
    }
    target??={}
    last=items.map(c=>({...c}))
    const gunsLeft=items.filter(c=>guns[c.id]),cells=store.cells
    for(let i=0;i<slots.length;i++){
      const gun=slots[i]
      if(!gun)continue
      const at=gunsLeft.findIndex(c=>c.id===gun.id&&c.count===gun.count)
      if(at<0)slots[i]=null
      else gunsLeft.splice(at,1)
    }
    for(const gun of gunsLeft){
      const second=slots[0]||target.rack===1&&!slots[1]
      const i=guns[gun.id].pistol?2:second?1:0
      slots[i]={...gun}
    }
    const left=new Map(items.filter(c=>!guns[c.id]).map(c=>[c.id,c.count]))
    // Preserve split stacks. When taking a piece, debit the chosen cell first.
    const keep=i=>{
      const c=cells[i]
      if(!c)return
      const n=left.get(c.id)??0
      c.count=min(c.count,n)
      if(!c.count)cells[i]=null
      left.set(c.id,n-c.count)
    }
    for(let i=0;i<cells.length;i++)if(i!==target.stash)keep(i)
    if(target.stash!=null)keep(target.stash)
    for(const [id,count] of left)if(count){
      let i=target.stash
      if(i==null||cells[i]&&cells[i].id!==id)i=cells.findIndex(c=>c?.id===id)
      if(i<0)i=cells.indexOf(null)
      if(i<0){i=store.size;store.resize(i+columns)}
      if(cells[i])cells[i].count+=count
      else cells[i]={id,count}
    }
    if(cells.filter(Boolean).length>store.size-2)store.resize(store.size+columns)
    return view
  }
  return sync()
}
const fmt2=n=>String(Math.floor(n)).padStart(2,'0')
export function clockText(seconds){
  return fmt2(seconds/3600)+':'+fmt2(seconds/60%60)+':'+fmt2(seconds%60)
}
// Where the helicopter hovers. Everyone in a squad works it out for
// themselves from the shared clock.
export function craftAt(t,out={}){
  out.x=sin(t*.071)*9;out.y=254+sin(t*.87)*.16;out.z=174+sin(t*.17)*2
  return out
}
// Seconds: until a wounded player is lost, to help one up, until the next
// helicopter, and the shorter wait after a jump that went wrong.
export const bleedTime=45,tendTime=4,returnTime=40,missedJump=15
// One look at the knife from both sides, after a tap.
const glanceTime=3.35
export const zones=['city','town','village','forest','camp','ridge']
const zoneIndex=Object.fromEntries(zones.map((name,i)=>[name,i]))

const INFECTED_TICK=1/60

// ---- Survival ----
const sep=' &nbsp; · &nbsp; ',canteenDrinks=4
// Seconds a stove burns on each kind of fuel, the handiest first. A full
// firebox lasts from dusk until the small hours.
const stoveFuel=[['stick',90],['charcoal',150],['wood',240],['log',420]],fireboxLimit=720
// How long the screen takes over a night, a short rest or a hold of the job.
const sleepTime=6,restHours=3,morning=6.5
// A torch burns for three minutes and warms its bearer about as much as a
// fire five metres off. A rabbit wants two quiet minutes and nobody near.
export const torchTime=180
const torchHeat=.3,snareTime=120,snareQuiet=18
// A smoothed pose can drift outside the quiet radius even when the player
// stands still on its edge. Use the most recent report for a guest.
const nearSnare=(n,p)=>{
  const {x,z}=p.latest??p
  return hypot(n.x-x,n.z-z)<=snareQuiet
}
const flareTime=35,bowPull=.62,bowRange=95,bowDamage=68,sprintTime=45
const hourOf=time=>(8.25+time*24/dayLength)%24
const hourMark=time=>clockText(hourOf(time)*3600).slice(0,5)
const wrap=a=>atan2(sin(a),cos(a))
const listed=v=>Array.isArray(v)?v:v?[v]:[]
const nameOf=id=>guns[id]?.name??backpacks[id]?.name??goods[id]?.name??survivalGoods[id]?.name??id
// The local frame of cabins and camps, where +v faces the front door.
const turn=(p,u,v)=>{
  const a=[1,0,-1,0][p.q],b=[0,1,0,-1][p.q]
  return {x:p.x+a*u+b*v,z:p.z+a*v-b*u}
}
// Each outpost keeps a fire going beside its field cot.
const cabinRooms=cabins.map(c=>({stove:turn(c,-2.72,-2.47),bed:turn(c,(c.id%3===2?4.6:4)-1.02,-1.85)}))
const camps=posts.map((p,i)=>{
  const at={...p,q:[0,1,3][i]}
  return {id:'cot'+i,fire:turn(at,-2.24,3.56),cot:turn(at,-2.86,-.94)}
})
const tools=new Set(['bow','flare','binoculars','radio','headlamp','fishingRod','oilskin','hideWrap','parka','canteen','jerrycan','note','torch','snare'])
const sleepText={busy:'Put everything down first',danger:'Not with them this close',cold:'Too cold to sleep. Light a fire first',rested:'Not tired'}
const landingNames={pier7:'Pier 7',portWharf:'Port Wharf',northHeadland:'North Headland'}
// The quick keys reach for a hot meal before a tin and never for raw meat.
const meals=['cookedRabbit','cookedFish','cookedVenison','stew','food','saltedFish','jerky']
const mildSway={staminaMax:1,staminaRecovery:1,aimSway:0,shiver:0}
const drain={}
// Stock from the houses, as {parts:2, fuel:20}, in words.
export const needText=need=>Object.entries(need??{}).map(([id,n])=>id==='fuel'?Math.ceil(n)+' L fuel':n+' × '+nameOf(id)).join(' · ')
// What a player has put on the table, in the shape the projects expect. On the
// host it stands in for a guest whose bag is on another computer.
function purse(data,time){
  const held={},given={},events=[]
  for(const [id,n] of Object.entries(data?.stake??{}))
    if((id==='fuel'||goods[id]||survivalGoods[id])&&n>0)held[id]=min(n,99)
  const tools=listed(data?.tools).filter(id=>typeof id==='string')
  const take=(id,n)=>{const k=max(0,min(n,held[id]??0));if(k)held[id]-=k;return k}
  return {held,given,events,logs:0,time,emit:(name,hit)=>events.push([name,hit]),drawFuel:n=>take('fuel',n),
    bag:{count:id=>floor(held[id]??0)||+tools.includes(id),remove:(id,n)=>n-take(id,n),
      add(id,n){given[id]=(given[id]??0)+n;return 0}}}
}

// Small, shared broad phase for walking, bullet traces and future dynamic actors.
export class SpatialGrid {
  cells=new Map()
  _grid=new Array(65536)
  deckCells=new Map()
  _decks=new Array(65536)
  _hasDecks=false
  // Stairs and gangways between decks, filled in by the waterfront.
  passages=null
  add(o){
    const r=(o.r??max(o.halfX,o.halfZ))+.3
    const i0=Math.floor((o.x-r)*.125),i1=Math.floor((o.x+r)*.125)
    const j0=Math.floor((o.z-r)*.125),j1=Math.floor((o.z+r)*.125)
    const isDeck=!!o.deck
    if(isDeck)this._hasDecks=true
    for(let i=i0;i<=i1;i++){
      const inI=i>=-128&&i<=127,row=(i+128)<<8
      for(let j=j0;j<=j1;j++){
        if(inI&&j>=-128&&j<=127){
          const idx=row|(j+128)
          let list=this._grid[idx]
          if(!list)this._grid[idx]=list=[]
          list.push(o)
          if(isDeck){
            let dlist=this._decks[idx]
            if(!dlist)this._decks[idx]=dlist=[]
            dlist.push(o)
          }
        }else{
          const key=i*4096+j
          let list=this.cells.get(key)
          if(!list){list=[];this.cells.set(key,list)}
          list.push(o)
          if(isDeck){
            let dlist=this.deckCells.get(key)
            if(!dlist){dlist=[];this.deckCells.set(key,dlist)}
            dlist.push(o)
          }
        }
      }
    }
  }
  remove(o){
    const r=(o.r??max(o.halfX,o.halfZ))+.3
    const i0=Math.floor((o.x-r)*.125),i1=Math.floor((o.x+r)*.125)
    const j0=Math.floor((o.z-r)*.125),j1=Math.floor((o.z+r)*.125)
    const isDeck=!!o.deck
    for(let i=i0;i<=i1;i++){
      const inI=i>=-128&&i<=127,row=(i+128)<<8
      for(let j=j0;j<=j1;j++){
        if(inI&&j>=-128&&j<=127){
          const idx=row|(j+128),list=this._grid[idx]
          if(list){
            const at=list.indexOf(o)
            if(at>=0){
              const last=list.length-1
              if(at!==last)list[at]=list[last]
              list.pop()
              if(!list.length)this._grid[idx]=undefined
            }
          }
          if(isDeck){
            const dlist=this._decks[idx]
            if(dlist){
              const at=dlist.indexOf(o)
              if(at>=0){
                const last=dlist.length-1
                if(at!==last)dlist[at]=dlist[last]
                dlist.pop()
                if(!dlist.length)this._decks[idx]=undefined
              }
            }
          }
        }else{
          const key=i*4096+j,list=this.cells.get(key)
          if(list){
            const at=list.indexOf(o)
            if(at>=0){
              const last=list.length-1
              if(at!==last)list[at]=list[last]
              list.pop()
              if(!list.length)this.cells.delete(key)
            }
          }
          if(isDeck){
            const dlist=this.deckCells.get(key)
            if(dlist){
              const at=dlist.indexOf(o)
              if(at>=0){
                const last=dlist.length-1
                if(at!==last)dlist[at]=dlist[last]
                dlist.pop()
                if(!dlist.length)this.deckCells.delete(key)
              }
            }
          }
        }
      }
    }
  }
  roof(x,z,y,h,list=this.near(x,z)){
    if(list)for(let k=0;k<list.length;k++){
      const o=list[k]
      if(o.halfX&&!o.noRoof&&Math.abs(x-o.x)<=o.halfX&&Math.abs(z-o.z)<=o.halfZ){
        const top=o.roofAt?o.roofAt(x,z):o.y+o.h
        if(top<y-.48)h=max(h,top)
      }
    }
    return h
  }
  near(x,z){
    const i=Math.floor(x*.125),j=Math.floor(z*.125)
    if(i>=-128&&i<=127&&j>=-128&&j<=127)return this._grid[((i+128)<<8)|(j+128)]
    return this.cells.get(i*4096+j)
  }
  nearDecks(x,z){
    if(!this._hasDecks)return undefined
    const i=Math.floor(x*.125),j=Math.floor(z*.125)
    if(i>=-128&&i<=127&&j>=-128&&j<=127)return this._decks[((i+128)<<8)|(j+128)]
    return this.deckCells.get(i*4096+j)
  }
  ceiling(x,z,eye){
    let cap=Infinity
    const list=this.near(x,z)
    if(list)for(const o of list){
      if(!o.halfX||o.noRoof||Math.abs(x-o.x)>o.halfX||Math.abs(z-o.z)>o.halfZ)continue
      const bottom=o.roofAt?o.roofAt(x,z)-.16:o.y
      if(bottom>eye+.01)cap=min(cap,bottom-.12)
    }
    return cap
  }
  slide(p,floor,list=this.near(p.x,p.z)){
    if(!list)return
    for(let k=0;k<list.length;k++){
      const o=list[k]
      if(o.roofOnly||floor>o.y+o.h||floor+1.7<o.y)continue
      if(o.halfX){
        const dx=p.x-o.x,dz=p.z-o.z
        const w=o.halfX+.29,h=o.halfZ+.29
        if(Math.abs(dx)<w&&Math.abs(dz)<h){
          if(w-Math.abs(dx)<h-Math.abs(dz))p.x=o.x+(dx<0?-w:w)
          else p.z=o.z+(dz<0?-h:h)
        }
        continue
      }
      const dx=p.x-o.x,dz=p.z-o.z,r=o.r+.29,d2=dx*dx+dz*dz
      if(d2<r*r){
        const d=sqrt(d2)
        p.x+=(d?dx/d:1)*(r-d)
        p.z+=(d?dz/d:0)*(r-d)
      }
    }
  }
  trace(land,p,v){
    let distance=0,lastI=1e9,lastJ=1e9,list
    while(distance<345){
      const x=p.x+v.x*distance,z=p.z+v.z*distance,y=p.y+v.y*distance
      const floor=land.height(x,z)
      if(y<=max(0,floor))return {x,y:max(0,floor)+.04,z,surface:floor<0?'water':'soil',distance}
      const ci=Math.floor(x*.125),cj=Math.floor(z*.125)
      if(ci!==lastI||cj!==lastJ){
        lastI=ci;lastJ=cj
        list=ci>=-128&&ci<=127&&cj>=-128&&cj<=127?this._grid[((ci+128)<<8)|(cj+128)]:this.cells.get(ci*4096+cj)
      }
      if(list)for(let k=0;k<list.length;k++){
        const o=list[k]
        if(y>o.y&&y<o.y+o.h){
          const dx=x-o.x,dz=z-o.z
          if(dx*dx+dz*dz<o.r*o.r)return {x,y,z,surface:o.surface||'bark',distance,object:o}
        }
      }
      distance+=distance<42?.1:distance<118?.23:.51
    }
    return null
  }
}

export class Expedition{
  keys=new Set()
  paper=fieldPaper(this)
  crafting=craftingPage(this)
  notePage=journal(this)
  // The rest of the squad, or null when playing alone.
  team=null
  // The containers, notes and machines of the valley, once there is one.
  worldContent=null
  openContainer=null
  pendingLoot=new Set()
  _ecology=null
  // Lit and cold wood stoves by the id of their building, as {lit, fuel}.
  stoves=new Map()
  activeFlares=[]
  // Arrows in the air for a moment, for whoever draws them.
  arrows=[]
  // Nooses in this valley, as {id, x, y, z, readyAt, caught}.
  snares=[]
  _flares=0
  // Classic runs keep the arcade waves, drains and restocking shelves.
  constructor(land,space,emit=()=>{},opts){
    Object.assign(this,{land,space,emit})
    this.worldMode=opts?.worldMode==='survival'?'survival':'classic'
    this.survival=createSurvivalState({survivalMode:this.worldMode==='survival'})
    this.reset()
  }
  // The infected bring their own ecology along. Another may be set instead.
  get ecology(){return this._ecology??this.infected?.ecology??null}
  set ecology(e){this._ecology=e}
  get hard(){return this.worldMode==='survival'}
  setWorldMode(mode){
    const previous=this.worldMode
    this.worldMode=mode==='survival'?'survival':'classic'
    this.survival.survivalMode=this.hard
    if(previous!==this.worldMode)this.collectNotes()
    this.condition={...mildSway}
    this.winded=false;this.stamina=1
    this.infected?.setMode?.(this.worldMode,this.survived)
    // Worn vehicles and dry tanks. Leave them be when nothing has changed.
    if(this.fleet&&this.fleet.worldMode!==this.worldMode)this.fleet.setupSurvivalFleet?.(this.worldMode)
    const eco=this.ecology
    if(eco&&eco.mode!==this.worldMode)eco.reset({mode:this.worldMode,clock:this.survived})
    // The shelves hold different things in each mode.
    this.supplies?.setWorldMode?.(this.worldMode)
    return this.worldMode
  }
  // Supplies and loose rounds live in the bag. These read and write totals.
  get pack(){return this.bag.counts}
  set pack(counts){for(const [id,n] of Object.entries(counts))if(goods[id])this.bag.set(id,n)}
  // In a survival run this is what fits the gun in hand, or every round
  // carried when there is no gun out.
  get reserve(){
    if(!this.hard)return this.bag.count('ammo')
    return gunAmmo[this.weapon]?this.reserveFor():caliberAmmoIds.reduce((t,id)=>t+this.bag.count(id),0)
  }
  set reserve(n){
    if(!this.hard)this.bag.set('ammo',n)
    else if(gunAmmo[this.weapon])this.bag.set(gunAmmo[this.weapon],n)
  }
  // What this gun would load next. Survival is strict about calibers. A
  // classic run uses up marked rounds first and then the shared pool.
  ammoId(w=this.weapon){
    if(!guns[w]||w==='knife')return null
    return this.hard||this.bag.count(gunAmmo[w])>0?gunAmmo[w]:'ammo'
  }
  reserveFor(w=this.weapon){
    if(!guns[w]||w==='knife')return 0
    return this.bag.count(gunAmmo[w])+(this.hard?0:this.bag.count('ammo'))
  }
  // Rounds that come out of a magazine, as they lie in the pack.
  looseRounds(w){return this.hard?gunAmmo[w]:'ammo'}
  // Up to `n` rounds for this gun out of the pack. Returns how many there were.
  drawRounds(w,n){
    let got=0
    for(const id of this.hard?[gunAmmo[w]]:[gunAmmo[w],'ammo'])got+=n-got-this.bag.remove(id,n-got)
    return got
  }
  // The gear stays open for as long as Tab is held down here. The game itself
  // decides whether that means a held key or a tap.
  get packOpen(){return this.keys.has('Tab')}
  // The axe and knife share the melee rig. Only a selected tool still
  // present in the player's own inventory can make a cut.
  get axe(){return this.weapon==='knife'&&this.toolId&&this.bag.count(this.toolId)?this.toolId:null}
  set axe(id){this.toolId=isAxe(id)?id:null}
  // The bow takes the place of the knife in the hands. It has no magazine and
  // is not one of the guns.
  get bow(){return !!this.bowOut&&this.weapon==='knife'&&this.bag.count('bow')>0}
  // How far down the drift mine the player is, from 0 to 1.
  get mineDepth(){return mineDepthAt(this.x,this.y,this.z)}
  // The knife or a one-handed axe is out, so there is something to parry with.
  get melee(){return this.weapon==='knife'&&!this.bow&&this.axe!=='chainsaw'}
  clear(){
    this.closeContainer()
    this.keys.clear();this.trigger=this.ads=this.tap=this.stab=false
    this.unguard()
    this.crafting.cancel()
    this.searchState=this.chore=this.fishingState=null;this.pull=0
    if(this.skinning){this.team?.hunt?.cancel();this.skinning=null}
  }
  reset(){
    this.build?.reset();this.harvest?.reset();this.wildlife?.reset()
    this.outfit()
    Object.assign(this,{time:0,lamp:null,survived:0,kills:0,base:null})
    this.shelters?.reset()
    this.resetValley()
    this.recount()
    this.altitude=this.y-this.land.height(this.x,this.z)
  }
  // Cold stoves, full cupboards and a fresh journal.
  resetValley(){
    const seed=this.supplies?.seed??1
    this.survival.reset()
    this.sketched=[];this.toldPack=0;this.toldStorm=-Infinity;this.toldBriefing=false
    this.stoves.clear();this.activeFlares.length=this.arrows.length=0
    this.snares=[]
    this.worldContent?.reset(seed)
    this.ecology?.reset({mode:this.worldMode,seed,clock:0})
    this.collectNotes()
  }
  // A new survivor in the helicopter. The valley stays as it is.
  outfit(){
    this.clear()
    this.pendingLoot.clear()
    this.paper.reset()
    this.accumulator=0
    this._bodyBank=this._valleyBank=this._minuteBank=this._flareBank=this._starve=0
    this.survival.resetBody()
    // Loose fuel, safe drinks in the canteen, and creek water carried in it.
    this.survival.fuelReserve=this.survival.canteen=this.survival.poured=0
    this._worn={outer:null,head:null}
    Object.assign(this,{bowOut:false,pull:0,binocularsActive:false,binocularsThermal:false,torchLit:false,torchFuel:0,searchState:null,chore:null,fishingState:null,
      sleeping:null,transit:null,stamina:1,winded:false,condition:{...mildSway}})
    this._infectedBank=0
    this._homeSh=null;this._homeVal=undefined;this._homeX=NaN;this._homeY=NaN;this._homeZ=NaN
    this.bag=createStore(pockets);this.worn=null
    Object.assign(this,{phase:'cabin',phaseTime:0,x:0,y:254,z:174,vx:0,vy:0,vz:0,
      yaw:0,pitch:-.245,roll:0,brakeL:0,brakeR:0,dive:0,warning:false,failure:null,cutaway:false,releaseOpen:0,vehicle:null,seat:0,exitPending:false,
      down:false,bleed:0,yielding:0,tending:null,tend:0,tended:0,returnAt:0,headYaw:0,headPitch:0,inspect:0,inspectAge:0,glance:0,aim:0,move:0,lean:0,bob:0,sprint:0,crouch:0,open:0,
      weapon:'knife',axe:null,slots:[null,null,null,'knife'],ammo:emptyMagazines(),casings:0,
      health:100,hunger:100,hydration:100,hurt:0,
      mapOpen:false,mapProgress:0,packProgress:0,message:'',messageEnd:0,secondary:false,strike:false,
      remaining:0,counts:[],confirmMove:null,moveBy:0,shadowAt:0,draw:1,reload:-1,fireAge:9,
      skinning:null,ladder:null,railAfter:0,logs:0,stow:0,
      blockBlend:0,parryCooldown:0,parryFlash:0,counterUntil:0,shoveAge:10,meleeCombo:0,comboResetAt:0,heavySwing:false,
      hitstop:0,camPunchX:0,camPunchY:0,camPunchRoll:0,
      grounded:false,landAge:9,swimming:false,swimBlend:0,swimPhase:0,swimSprint:0,
      swimForward:0,swimStrafe:0,swimSpeed:0,swimSurge:0,swimTurn:0,
      waterDepth:0,submersion:0,plungeDip:0,
      recoil:0,sideKick:0,swayX:0,swayY:0,
      jumpX:0,jumpZ:174,exitTime:0,lastStep:0,flashInfo:0,edge:false,
      renderAlpha:1})
    this.snapRender()
  }
  snapRender(){
    this.prevX=this._lastX=this.x;this.prevY=this._lastY=this.y;this.prevZ=this._lastZ=this.z
    this.prevYaw=this.yaw;this.prevPitch=this.pitch;this.prevRoll=this.roll
    this.prevLean=this.lean;this.prevBob=this.bob
  }
  // The next helicopter brings a lost teammate back with only a knife.
  respawn(){
    const {time}=this
    this.outfit()
    craftAt(time,this)
    this.snapRender()
    this.recount()
    this.altitude=this.y-this.land.height(this.x,this.z)
    this.phaseTo('cabin')
  }
  phaseTo(name){
    this.phase=name;this.phaseTime=0
    this.warning=false
    if(name!=='fall')this.dive=0
    if(name==='drive'||name==='lost'||name==='cabin'){this.snapRender();this.renderAlpha=1}
    this.emit(name)
  }
  look(dx,dy,sens){
    if(this.paper.active)return
    const rate=.00165*sens*(1-.57*this.aim)
    if(this.vehicle){
      // A pointer-lock recenter event can report a whole viewport in one
      // event. Keep the driver's head direction in the seat's local frame.
      if(!Number.isFinite(dx+dy)||Math.max(Math.abs(dx),Math.abs(dy))>410)return
      this.headYaw=clamp(this.headYaw-dx*rate,-1.86,1.86)
      this.headPitch=clamp(this.headPitch-dy*rate,-1.34,.87)
      return
    }
    this.yaw-=dx*rate
    if(this.ladder){
      const a=this.yaw-this.ladder.yaw
      this.yaw=this.ladder.yaw+clamp(Math.atan2(sin(a),cos(a)),-1.92,1.92)
    }
    this.pitch=clamp(this.pitch-dy*rate,-1.515,1.52)
    if(this.phase==='cabin')this.yaw=clamp(this.yaw,-1.49,1.49)
    // Mouse look applies immediately with zero sub-tick lag.
    this.prevYaw=this.yaw;this.prevPitch=this.pitch
    this.swayX=clamp(this.swayX+dx*.009,-1,1)
    this.swayY=clamp(this.swayY+dy*.009,-1,1)
  }
  readyAxe(id=carriedAxe(this.bag)){
    if(this.phase!=='ground'||this.vehicle||this.ladder||this.down||this.swimming||this.swimBlend>.08||this.mapOpen||this.mapProgress>0)return false
    if(this.logs){this.tell('Put down the logs first');return false}
    if(!isAxe(id)||!this.bag.count(id))return false
    if(this.build)this.build.active=false
    this.drawAxe(id)
    return true
  }
  drawAxe(id,crafted=false){
    this.drawWeapon('knife',id)
    this.tell((crafted?'Crafted  ·  ':'')+goods[id].name+'  ·  ['+named('fire')+'] Chop trees')
  }
  equip(id,axe=null){
    if(this.ladder||this.logs)return
    if(!this.slots.includes(id)||this.mapProgress>0||this.vehicle||this.swimming||this.swimBlend>.08||!guns[id]||this.phase!=='ground'||this.weapon===id&&this.axe===axe&&!this.bowOut)return
    this.drawWeapon(id,axe)
  }
  drawWeapon(id,axe=null){
    this.strike=this.secondary=this.stab=false
    this.unguard();this.heavySwing=false;this.meleeCombo=this.comboResetAt=0
    // An aim left toggled on from a gun must not raise a guard by itself.
    if(id==='knife')this.ads=false
    this.bowOut=this.binocularsActive=false;this.pull=0;this.fishingState=null
    this.axe=axe
    this.weapon=id;this.inspect=this.glance=0;this.draw=0;this.reload=-1;this.fireAge=9;this.aim=0
    this.flashInfo=2.25
    this.tap=false
    this.emit('equip')
  }
  press(key){
    if(this.phase==='failed')return
    if(this.down||this.phase==='lost'){
      if(key==='Space'&&!this.down)this.team?.next()
      this.keys.add(key);return
    }
    if(this.transit)return
    if(this.sleeping){if(/^(KeyE|Space|Key[WASD])$/.test(key))this.wake();return}
    if(key==='KeyL'&&(this.phase==='ground'||this.vehicle)){
      if(this.torchLit){this.douse();return}
      if(this.survival.wornHead==='headlamp'){this.switchHeadlamp();return}
      this.lamp=this.lamp==null?!(this.weather?.elevation<.024):this.lamp?false:null
      this.tell('Light '+(this.lamp==null?'automatic':this.lamp?'on':'off'),1.32)
      return
    }
    if(this.ladder){this.keys.add(key);this.build.press(key);return}
    if(key==='KeyK'&&this.phase==='ground'&&!this.vehicle&&!this.swimming&&this.swimBlend<=.08){
      this.paper.toggle(this.crafting)
      return
    }
    if(key==='KeyN'&&this.phase==='ground'&&!this.vehicle&&!this.swimming&&this.swimBlend<=.08){
      this.toggleNotes()
      return
    }
    if(key==='KeyV'&&this.build&&this.phase==='ground'&&!this.swimming&&!this.vehicle&&!this.packOpen){
      this.paper.toggle(this.build.book)
      return
    }
    if(key==='KeyM'&&!this.warning&&(!this.vehicle||Math.abs(this.vehicle.speed)<.18)){
      this.paper.toggle(null)
      return
    }
    if(this.paper.active){this.paper.active.press(key);return}
    this.keys.add(key)
    if(key==='KeyE'&&this.packOpen){this.keys.delete(key);return}
    if(this.vehicle){
      if(key==='KeyE'||key==='KeyW'||key==='KeyS')this.mapOpen=false
      if(key==='KeyE')this.exitPending=true
      if(key==='KeyW'||key==='KeyS')this.exitPending=false
      if(key==='Seat')this.team?.swap()
      if(key==='Horn')this.honk()
      return
    }
    if(key==='Space'&&this.phase!=='ground')this.mapOpen=false
    if(this.mapOpen||this.mapProgress>0){
      if(key!=='Space'||this.phase==='ground')return
    }
    if(this.phase==='ground'){
      if(!this.packOpen&&!this.swimming&&this.build?.press(key))return
      if(key==='KeyF'&&this.weapon==='knife')this.glance=glanceTime
      if(key==='KeyB'){this.claim();return}
      if(key==='KeyG'){this.fortify();return}
      if(this.packOpen&&this.locker()&&(key.startsWith('Digit')||key==='KeyR')){
        this.store(key,this.keys.has('ShiftLeft')||this.keys.has('ShiftRight'))
        return
      }
    }
    if(this.tending!==null){this.tending=null;this.keys.delete('KeyE');if(key==='KeyE')return}
    if(key==='KeyE'&&this.phase==='ground'&&this.grounded&&this.team?.reach(this)){
      this.tending=this.team.reach(this).id;this.tended=0;this.mapOpen=false
      this.trigger=this.ads=false;this.keys.clear();this.emit('tend');return
    }
    if(key==='KeyE'&&this.phase==='ground'&&this.grounded&&!this.swimming){
      if(this.wildlife?.use())return
      if(this.build?.use()){
        if(!this.build.feeding)this.keys.delete(key)
        return
      }
      if(this.interactWorld()||this.harvest?.use()||this.supplies?.use(this)||!this.logs&&this.fleet?.enter(this)){
        this.keys.delete(key);return
      }
    }
    if(key==='Space'){
      if(this.phase==='cabin'){
        const [u,,w]=jumpPlaces[this.team?.me??0]
        this.jumpX=this.x-u;this.jumpZ=this.z-w;this.exitTime=this.time
        // From beside or behind the others, aim for the middle of the door.
        this.vx=.52-Math.sign(u)*max(0,Math.abs(u)-.3)*7.7/(1+w);this.vy=1.25;this.vz=-7.7
        this.phaseTo('fall')
      }else if(this.phase==='fall'){
        this.cutaway=false;this.releaseOpen=0
        this.phaseTo('chute')
      }else if(this.phase==='chute'){
        // Release immediately, including during inflation. The canopy
        // folds out of view independently of the player's momentum.
        this.cutaway=true;this.releaseOpen=this.open
        this.open=this.brakeL=this.brakeR=0
        this.phaseTo('fall')
        this.checkDeployment()
      }else if(this.phase==='ground'&&this.grounded&&!this.swimming){
        this.vy=4.85;this.grounded=false
      }
    }
    if(this.phase!=='ground')return
    if(key==='KeyT'&&this.binocularsActive){
      this.binocularsThermal=!this.binocularsThermal
      this.emit('thermalClick')
      this.tell(this.binocularsThermal?'Thermal heat map':'Regular optics',1.6)
      return
    }
    if(key==='KeyR'&&!this.logs&&!this.swimming&&this.swimBlend<.08&&this.ammo[this.weapon]<guns[this.weapon].cap&&this.reload<0){
      if(!this.reserveFor()){this.tell('No '+(this.hard?goods[gunAmmo[this.weapon]].name:'ammo')+' in pack');this.emit('empty');return}
      this.reload=0;this.flashInfo=3.12;this.emit('reload')
    }
    if(key==='KeyI')this.flashInfo=2
    if(key.startsWith('Digit')){
      const slot=Number(key.slice(5))-1
      // The knife key trades the blade for a bow and back.
      if(slot===3&&this.weapon==='knife'&&!this.axe&&!this.bowOut&&this.bag.count('bow'))this.readyBow()
      else if(slot>=0&&slot<this.slots.length)this.equip(this.slots[slot])
      else this.consume(supplies[slot-this.slots.length])
    }
  }
  checkDeployment(){
    const danger=max(95,(10-2.86*this.vy)*max(this.dive,smooth(42,51,-this.vy)))
    if(!this.warning&&this.altitude<=danger){
      this.warning=true;this.mapOpen=false;this.mapProgress=0
      this.emit('warning')
    }
  }
  cycle(d){
    if(this.crafting.open)return this.crafting.cycle(d)
    if(this.notePage.open)return this.notePage.cycle(d)
    if(this.build?.active||this.build?.book?.open)return this.build.cycle(d)
    const held=this.slots.filter(Boolean)
    this.equip(held[(held.indexOf(this.weapon)+d+held.length)%held.length])
  }
  tell(message,duration=2.3){this.message=message;this.messageEnd=this.time+duration}
  // Loot prompts and pickups must agree on which loaded gun will be left behind.
  slotFor(id){
    const carried=this.slots.indexOf(id)
    if(carried!==-1)return carried
    if(guns[id].pistol)return 2
    if(!this.slots[0])return 0
    if(!this.slots[1])return 1
    return this.weapon===this.slots[0]?0:1
  }
  receive(item){
    const {id,count=1}=item
    let swap=null
    if(id==='knife')return false
    if(guns[id]){
      const n=this.slotFor(id),old=this.slots[n]
      if(old===id){
        if(!count){this.tell('Magazine empty');return false}
        const rounds=this.looseRounds(id),left=this.bag.add(rounds,count)
        if(left===count)return this.full()
        this.tell('Salvaged '+(count-left)+(this.hard?' × '+goods[rounds].name:' ammo'))
        if(left)swap={id,count:left}
      }else{
        if(old){swap={id:old,count:this.ammo[old]};this.ammo[old]=0}
        this.slots[n]=id;this.ammo[id]=min(count,guns[id].cap)
        const rounds=this.looseRounds(id),over=count-this.ammo[id]
        if(over>0)this.bag.set(rounds,this.bag.count(rounds)+over)
        this.equip(id)
        // Nothing is drawn while a sheet is open, as at the workbench. The
        // hands still cannot keep a gun that has just left its slot.
        if(old&&this.weapon===old)this.drawWeapon(id)
        if(this.hard)this.learn(gunAmmo[id])
        this.tell('['+named(['primary','secondary','pistol','knife'][n])+']  '+guns[id].name)
      }
    }else if(backpacks[id])swap=this.wear(item)
    else{
      const left=this.bag.add(id,count,item.litres)
      if(left===count)return this.full()
      if(left)swap={id,count:left}
      this.learn(id)
      if(id==='ammo'){
        this.flashInfo=2.25
        this.tell('+'+(count-left)+' ammo   ·   '+this.bag.count('ammo')+' in reserve')
      }else if(isCaliberAmmo(id)){
        this.flashInfo=2.25
        this.tell('+'+(count-left)+' × '+goods[id].name+'   ·   '+this.bag.count(id)+' in pack')
      }else if(!supplies.includes(id))this.tell(goods[id].name+'   × '+this.bag.count(id))
      else
      this.tell('['+named(id==='wood'?'board':id)+']  '+({med:'Field dressing',food:'Rations',water:'Water',wood:'Planks'})[id]+'   × '+this.pack[id])
    }
    this.emit('pickup')
    return swap
  }
  full(){
    this.tell(this.worn?'No room left. Drop or store something first':'Pockets full. A backpack holds more')
    return false
  }
  // Put on a backpack. What was in the old one moves across as far as it
  // fits. The old pack is left behind with whatever is still inside.
  wear({id,cells=[]}){
    const old=this.worn?{id:this.worn,cells:this.bag.save().slice(pockets)}:null
    const pocket=this.bag.save().slice(0,pockets)
    this.worn=id
    this.bag.resize(pockets+backpacks[id].cells)
    this.bag.load([...pocket,...cells])
    if(old)old.cells=old.cells.map(c=>{
      const left=c?this.bag.add(c.id,c.count,c.litres):0
      return left?{...c,count:left}:null
    }).filter(Boolean)
    this.tell(backpacks[id].name+'   ·   '+this.bag.size+' places')
    return old
  }
  // Leave something on the ground. `place` is a bag index, a gun slot such
  // as {gun:1}, or 'worn' for the backpack together with its contents.
  discard(place,amount=Infinity){
    if(this.phase!=='ground'||this.swimming||!this.supplies?.drop)return false
    let item=null
    if(place==='worn'){
      if(!this.worn)return false
      const all=this.bag.save()
      item={id:this.worn,cells:all.slice(pockets).filter(Boolean)}
      this.worn=null
      this.bag.resize(pockets);this.bag.load(all.slice(0,pockets))
    }else if(place.gun!==undefined){
      const id=this.slots[place.gun]
      if(!id||id==='knife')return false
      item={id,count:this.ammo[id]}
      this.ammo[id]=0
      this.lower(id);this.slots[place.gun]=null
    }else{
      const c=this.bag.cells[place]
      if(!c)return false
      const n=min(c.count,amount)
      item={id:c.id,count:n}
      if(fuelHeld[c.id]&&c.litres!==undefined){
        const all=litresIn(c),left=min(all,fuelHeld[c.id]*(c.count-n))
        item.litres=all-left
        if(left)c.litres=left
        else delete c.litres
      }
      c.count-=n
      if(!c.count)this.bag.cells[place]=null
      this.bag.trim()
    }
    if(item.id==='log'&&this.harvest?.placeLog){
      for(let i=0;i<item.count;i++)this.harvest.placeLog()
    }else this.supplies.drop(this,item)
    this.emit('drop')
    return true
  }
  // Hands go back to the knife when the held gun is put away.
  lower(id){if(id===this.weapon){this.equip('knife');if(this.weapon===id){this.weapon='knife';this.reload=-1}}}
  unload(n){
    const id=this.slots[n]
    if(!id||!this.ammo[id])return false
    const left=this.bag.add(this.looseRounds(id),this.ammo[id])
    if(left===this.ammo[id])return this.full()
    this.ammo[id]=left
    if(id===this.weapon)this.reload=-1
    this.emit('eject')
    return true
  }
  // ---- Bench work on firearms ----
  atBench(refusal){
    if(this.craftContext().nearWorkbench)return true
    this.tell(refusal)
    return false
  }
  // Into the pack, and beside the bench when it does not fit.
  keep(id,n){
    const left=n>0?this.bag.add(id,n):0
    if(left)this.supplies?.drop(this,{id,count:left})
  }
  // Strip a carried firearm for good. `slotIndex` is its place in `slots`.
  dismantleGun(slotIndex){
    const id=this.slots[slotIndex]
    if(!guns[id]||id==='knife'||!this.atBench('Stand at a workbench to strip a firearm'))return false
    const rounds=this.ammo[id],parts=gunScrap[id]
    this.ammo[id]=0
    this.lower(id);this.slots[slotIndex]=null
    this.keep(this.looseRounds(id),rounds)
    this.keep('gunParts',parts);this.keep('metal',1)
    this.learn('gunParts')
    this.emit('wrenchRepair')
    this.tell('Stripped '+guns[id].name+'   ·   +'+parts+' '+goods.gunParts.name+', +1 '+goods.metal.name)
    return true
  }
  // Pull up to four rounds apart. They come from the stack that was clicked
  // first, and then from any other of the same caliber. Four rounds return
  // two brass and one powder; two or three return one brass (no net gain).
  breakdownAmmo(ammoId,bagIndex){
    if(!isCaliberAmmo(ammoId)||!this.atBench('Stand at a workbench to break down ammo'))return false
    const n=min(4,this.bag.count(ammoId)),cell=this.bag.cells[bagIndex],cases=n===4?2:1,powder=n===4?1:0
    if(n<2){this.tell('Needs at least two rounds');return false}
    const here=cell?.id===ammoId?min(n,cell.count):0
    if(here){
      cell.count-=here
      if(!cell.count)this.bag.cells[bagIndex]=null
      this.bag.trim()
    }
    this.bag.remove(ammoId,n-here)
    this.keep('brass',cases)
    if(powder)this.keep('gunpowder',powder)
    this.learn(powder?['brass','gunpowder']:['brass'])
    this.emit('wrenchRepair')
    this.tell('Broke down '+n+' × '+goods[ammoId].name+'   ·   +'+cases+' '+goods.brass.name+(powder?', +1 '+goods.gunpowder.name:''))
    return true
  }
  // The bolt gun's case is caught by hand, every one of them. A working
  // action throws them wide, and one in three is found again on firm ground.
  catchBrass(w){
    if(!this.hard||w!=='scout'&&(!this.grounded||++this.casings%3))return
    if(this.bag.room('brass')>0&&!this.bag.add('brass',1))this.learn('brass')
  }
  // Rearrange guns between carried slots and the rack at a base. `from` and
  // `to` are {gun:n} or {rack:n}. Pistols only fit the third place.
  rack(from,to){
    const box=this.locker()
    if((from.rack??to.rack)!==undefined&&!box)return false
    const get=p=>p.rack!==undefined?box.slots[p.rack]:this.slots[p.gun]&&{id:this.slots[p.gun],count:this.ammo[this.slots[p.gun]]}
    const a=get(from),b=get(to),i=from.rack??from.gun,j=to.rack??to.gun
    if(!a||a.id==='knife'||i>2||j>2)return false
    const fits=(gun,n)=>!gun||!!guns[gun.id].pistol===(n===2)
    if(!fits(a,j)||!fits(b,i)){this.tell(guns[a.id].pistol?'Pistols go in the third place':'Long guns do not fit there');return false}
    // One of each model at a time, since rounds are counted per model.
    for(const [gun,place,other] of [[a,to,b],[b,from,a]])
      if(gun&&place.gun!==undefined&&this.slots.includes(gun.id)&&gun.id!==other?.id&&(from.rack??to.rack)!==undefined){
        this.tell(guns[gun.id].name+' already carried in slot '+(this.slots.indexOf(gun.id)+1));return false
      }
    if(box?.container&&(from.rack!=null)!==(to.rack!=null)){
      const target={...from,...to}
      return this.trade(box.container,from.rack!=null?a:b,target,from.gun!=null?a:b)
    }
    const put=(p,gun)=>{
      if(p.rack!==undefined)box.slots[p.rack]=gun?{...gun}:null
      else{this.slots[p.gun]=gun?.id??null;if(gun)this.ammo[gun.id]=gun.count}
    }
    const leaving=[a,b].filter((gun,k)=>gun&&[from,to][k].gun!==undefined)
    for(const gun of leaving)this.ammo[gun.id]=0
    put(to,a);put(from,b||null)
    for(const gun of leaving)if(!this.slots.includes(gun.id))this.lower(gun.id)
    this.emit('pickup')
    return true
  }
  // Grid moves. `store` is 'bag' or 'stash'.
  storeOf(name){return name==='stash'?this.locker()?.store:this.bag}
  arrange(from,i,to,j,amount){
    const a=this.storeOf(from),b=this.storeOf(to)
    if(this.openContainer&&from!==to){
      const taking=from==='stash'
      return this.moveGoods(taking?i:j,taking?j:i,taking,amount)
    }
    if(this.openContainer&&from==='stash'){
      const c=a.cells[i],other=a.cells[j]
      if(!c||i===j||!Number.isInteger(j)||j<0||j>=a.size)return false
      const n=min(c.count,floor(amount??c.count))
      if(!(n>0))return false
      if(other?.id===c.id||!other&&n<c.count){
        a.cells[j]={id:c.id,count:(other?.count??0)+n}
        if(!other&&!a.cells.includes(null))a.resize(a.size+columns)
        c.count-=n
        if(!c.count)a.cells[i]=null
      }else{
        if(n<c.count)return false
        a.cells[i]=other;a.cells[j]=c
      }
      this.emit('arrange')
      return true
    }
    if(!a||!b||!shift(a,i,b,j,amount))return false
    this.emit('arrange')
    return true
  }
  transfer(from,i,amount){
    if(this.openContainer)return from==='stash'?this.moveGoods(i,null,true,amount):this.moveGoods(null,i,false,amount)
    const a=this.storeOf(from),b=this.storeOf(from==='stash'?'bag':'stash')
    if(!a||!b||!a.cells[i])return false
    if(!send(a,i,b,amount))return from==='stash'?this.full():false
    this.emit('arrange')
    return true
  }
  tidy(name='bag'){
    const store=this.storeOf(name)
    if(name==='stash'&&this.openContainer)store.cells.sort((a,b)=>!a?+!!b:!b?-1:a.id.localeCompare(b.id))
    else store?.sort()
    this.emit('arrange')
  }
  // `place` takes from the stack that was clicked. Quick-use keys leave it
  // out and use up the last stack of that kind first.
  consume(id,place){
    if(tools.has(id))return this.useItem(id,place)
    if(place===undefined)id=this.handiest(id)
    if(id==='canteen')return this.useItem(id)
    const {survival,hard}=this,good=goods[id],basic={med:'health',food:'hunger',water:'hydration'}[id]
    if(!basic&&!good?.nutrition&&!good?.hydration&&!good?.heal)return
    const gives={hunger:good.nutrition??(id==='food'?55:0),hydration:good.hydration??(id==='water'?55:0),health:good.heal??(id==='med'?45:0)}
    const key=basic??(gives.hunger>0?'hunger':gives.hydration>0?'hydration':'health')
    if(!this.bag.count(id))return this.tell(basic?({med:'No dressings',food:'No food',water:'No water'})[id]:good.nutrition?'No meat':'None left')
    // A hot meal is worth having on a full stomach when it is freezing.
    const helps=(id==='med'||good.curesSickness)&&survival.sickness>.02||hard&&good.warmth&&survival.cold>.3||
      key==='hunger'&&gives.hydration>0&&this.hydration<99.5
    if(this[key]>=99.5&&!helps)return this.tell('Already at full '+key)
    const {sickened,cured}=survival.consume(id)
    for(const k of ['hunger','hydration','health'])if(gives[k])this[k]=clamp(this[k]+gives[k],0,100)
    const cell=this.bag.cells[place]
    if(cell?.id===id){
      if(!--cell.count)this.bag.cells[place]=null
      this.bag.trim()
    }else this.bag.remove(id,1)
    if(id==='cleanWater'||id==='dirtyWater')this.emptied()
    this.emit('consume')
    this.tell((basic?({med:'Wounds dressed',food:'Ate rations',water:'Drank water'})[id]:
      (good.nutrition?'Ate ':gives.hydration>0?'Drank ':'Used ')+good.name.toLowerCase())+
      (sickened?'   ·   That may not stay down':cured?'   ·   The fever settles':''))
    return true
  }
  // Number keys take what is best to use now. Raw meat is never one of them
  // once it can make a person ill.
  handiest(id){
    const has=n=>this.bag.count(n)>0,{hard}=this
    if(id==='food')return hard?meals.find(has)??'food':has('rabbit')?'rabbit':has('venison')?'venison':has('food')?'food':meals.find(has)??'food'
    if(id==='water')return hard&&has('cleanWater')?'cleanWater':has('water')?'water':has('cleanWater')?'cleanWater':
      this.survival.canteen>0&&has('canteen')?'canteen':'water'
    if(id==='med')return hard&&this.survival.sickness>.35&&has('poultice')?'poultice':
      ['med',...this.health<76?['poultice','bandage']:['bandage','poultice']].find(has)??'med'
    return id
  }
  // Drinks poured from the canteen leave no bottle behind.
  emptied(){
    if(this.survival.poured>0){this.survival.poured--;return}
    if(this.bag.add('bottle',1))this.supplies?.drop(this,{id:'bottle',count:1})
  }
  // Things that are worn, switched on, thrown or held instead of used up.
  useItem(id,place){
    const {survival,bag}=this,good=survivalGoods[id]
    if(id==='modernAxe'||id==='chainsaw')return this.readyAxe(id)
    if(id==='note'){this.openNote();return true}
    if(!tools.has(id))return this.consume(id,place)
    const worn=survival.wornOuter===id||survival.wornHead===id
    if(!bag.count(id)&&!worn&&!(id==='torch'&&this.torchLit)){this.tell('No '+nameOf(id).toLowerCase());return false}
    if(good.wearable==='outer'){
      if(worn)survival.takeOff('outer')
      else survival.wear(id)
      this.emit('arrange');this.tell(good.name+(worn?' off':' on'),1.6)
    }else if(id==='headlamp'){
      if(!worn)survival.wear(id)
      this.switchHeadlamp()
    }else if(id==='radio')this.switchRadio()
    else if(id==='binoculars')return this.peer()
    else if(id==='bow')return this.bow?(this.drawWeapon('knife'),true):this.readyBow()
    else if(id==='flare')return this.throwFlare(place)
    else if(id==='torch')return this.torchLit?this.douse():this.lightTorch(place)
    else if(id==='snare')return this.setSnare(place)
    else if(id==='fishingRod')return this.cast()
    else if(id==='jerrycan')return this.fuelCar()
    else{
      if(!(survival.canteen>0)){this.tell('The canteen is empty');return false}
      if(this.hydration>=99.5){this.tell('Already at full hydration');return false}
      survival.canteen--;this.hydration=min(100,this.hydration+goods.cleanWater.hydration)
      this.emit('consume');this.tell('Drank from the canteen   ·   '+survival.canteen+' left')
    }
    return true
  }
  // One of a kind out of the pack, from the stack that was clicked if any.
  spend(id,place){
    const cell=this.bag.cells[place]
    if(cell?.id!==id)return !this.bag.remove(id,1)
    if(!--cell.count)this.bag.cells[place]=null
    this.bag.trim()
    return true
  }
  // ---- Torch and snares ----
  // A torch leaves the pack when it is lit. Put out early, the stub goes back
  // with the rest of its three minutes and is the next one to be lit.
  lightTorch(place){
    if(this.phase!=='ground'||this.vehicle||this.down||this.ladder||this.sleeping||this.transit)return false
    if(this.swimming||this.swimBlend>.08){this.tell('Too wet to light');return false}
    if(!this.spend('torch',place))return false
    this.torchLit=true
    if(!(this.torchFuel>0))this.torchFuel=torchTime
    this.emit('fireIgnite',this)
    this.tell('Torch lit   ·   ['+named('light')+'] Put out')
    return true
  }
  douse(message='Torch out'){
    if(!this.torchLit)return false
    this.torchLit=false
    if(this.torchFuel>0&&this.bag.add('torch',1))this.supplies?.drop(this,{id:'torch',count:1})
    this.tell(message,1.6)
    return true
  }
  burnTorch(dt){
    if(this.swimming)this.douse('The water puts the torch out')
    else if(this.vehicle)this.douse()
    else if(!(this.torchFuel=max(0,this.torchFuel-dt))){this.torchLit=false;this.tell('The torch burns out')}
  }
  setSnare(place){
    if(this.phase!=='ground'||!this.grounded||this.vehicle||this.down||this.ladder||this.sleeping||this.transit)return false
    const {x,z}=this,y=floorAt(this.land,x,z,this.y-1.68+this.crouch*.53)
    if(this.swimming||y<0){this.tell('Set it on dry ground');return false}
    if(!this.spend('snare',place))return false
    // The noose has already come out of the selected pocket.
    return this.submit('setSnare',0,{x,z,stake:{snare:1}})
  }
  // Nothing comes near while there is somebody standing over it.
  checkSnares(){
    if(this.team&&!this.team.host)return
    const eyes=this.team?.eyes()
    let changed=false
    for(const n of this.snares){
      if(n.caught||this.survived<n.readyAt)continue
      if(eyes?eyes.some(p=>nearSnare(n,p)):nearSnare(n,this))continue
      n.caught=changed=true
    }
    if(changed)this.team?.shareSnares()
  }
  snareFocus(snare){
    return {kind:'snare',snare,prompt:kbd('use')+(snare.caught?'Collect rabbit from snare':'Pick up snare'),use:()=>this.liftSnare(snare)}
  }
  liftSnare(snare){
    if(!snare||!(this.team?this.snares.some(n=>n.id===snare.id):this.snares.includes(snare)))return false
    return this.act('liftSnare',snare.id)
  }
  collectSnare(caught){
    const found=caught?['rabbit','snare']:['snare'],left=found.filter(id=>this.bag.add(id,1))
    for(const id of left)this.supplies?.drop(this,{id,count:1})
    this.learn(found)
    this.emit('pickup')
    this.tell((caught?'Rabbit caught':'Snare picked up')+(left.length?'   ·   No room for '+left.map(id=>nameOf(id).toLowerCase()).join(' or '):''))
  }
  switchHeadlamp(){
    const mode=this.survival.cycleHeadlamp()
    this.lamp=mode!=='off'
    this.emit('arrange');this.tell('Headlamp '+mode,1.32)
  }
  // Coats and lamps are worn out of the pack. Dropped or stored, they are off.
  checkWorn(){
    const {survival,_worn}=this
    for(const kind of ['outer','head']){
      const id=kind==='outer'?survival.wornOuter:survival.wornHead,held=!!id&&this.bag.count(id)>0
      if(id&&!held&&_worn[kind]===id){survival.takeOff(kind);if(kind==='head')this.lamp=null}
      _worn[kind]=held?id:null
    }
  }
  // ---- Fuel ----
  // A can keeps its own level. The reserve is whatever an older save had open.
  fuelLitres(){return this.survival.fuelReserve+fuelCarried(this.bag)}
  drawFuel(litres=Infinity){
    if(!(litres>0))return 0
    const open=min(this.survival.fuelReserve,litres)
    this.survival.fuelReserve-=open
    return open+drawFuel(this.bag,litres-open)
  }
  storeFuel(litres){return litres>0?pourFuel(this.bag,litres):0}
  fuelRoom(){return fuelRoom(this.bag)}
  recount(){
    if(!this.infected)return
    const counts=this.counts.length===zones.length?this.counts:(this.counts=new Array(zones.length))
    counts.fill(0)
    let n=0
    const actors=this.infected.actors
    for(let i=0;i<actors.length;i++){
      const a=actors[i]
      if(a.alive){n++;counts[zoneIndex[a.zone]]++}
    }
    this.remaining=n
  }
  home(){
    const sh=this.shelters
    if(!sh?.inside)return undefined
    if(!sh.inside.length)return sh.inside(this)
    if(this._homeSh===sh&&this._homeX===this.x&&this._homeY===this.y&&this._homeZ===this.z)return this._homeVal
    this._homeSh=sh;this._homeX=this.x;this._homeY=this.y;this._homeZ=this.z
    return this._homeVal=sh.inside(this)
  }
  inspectBox(box){
    if(!box?.opened||box.item||box.hidden||box.sealed||!(hypot(box.x-this.x,box.z-this.z)<=3.4)||
      this.phase!=='ground'||!this.grounded||this.down||this.vehicle||this.ladder||this.swimming||this.swimBlend>.08||
      this.mapOpen||this.mapProgress>0||this.notePage.open||this.sleeping||this.transit||this.tending!==null||
      this.skinning||this.build?.active||this.searchState||this.chore||this.fishingState||this.logs)return false
    this.openContainer=box
    this.containerView=containerLocker(box)
    this.openPack?.()
    return true
  }
  closeContainer(){this.openContainer=this.containerView=null}
  // Supply drops are replaced wholesale by the host, including the one in hand.
  refreshContainer(){
    if(!this.openContainer)return
    const box=this.crate(this.openContainer.id)
    if(!box?.opened){this.closeContainer();this.closePack?.();return}
    this.openContainer=this.containerView.container=box
    const order=this.pendingLoot.values().next().value
    this.containerView.sync(order?.boxId===box.id?order.target:null)
  }
  // A searched box has no exclusive base or vehicle storage lock.
  storage(){return this.openContainer??this.harvest?.cargo()??this.build?.nearStore()??this.home()}
  locker(){
    if(this.openContainer)return this.containerView.sync()
    const b=this.storage()
    return b?.stash&&!this.team?.using(b)?b.stash:null
  }
  claim(){
    const b=this.build?.nearStore()??this.home()
    if(b?.unclaimed)return this.tell('Build a footlocker or rally bench to claim this room')
    if(!b||!this.grounded)return this.tell('Go inside a cabin or building to claim it')
    if(this.base===b)return this.tell('Base   /   '+named('pack')+' opens storage')
    if(this.base&&(this.confirmMove!==b||this.time>this.moveBy)){
      this.confirmMove=b;this.moveBy=this.time+4
      return this.tell('Press '+named('base')+' again to move base. Gear stays in the old stash.',4)
    }
    this.base=b;this.confirmMove=null
    b.stash??=createStash()
    this.tell('Base   /   '+b.name+'   ·   '+named('pack')+' for storage',4)
    this.emit('pickup')
  }
  store(key,take){
    const box=this.locker()
    if(!box)return
    if(box.container){
      const i=Number(key.slice(-1))-1
      if(i>=0&&i<=2)return this.slots[i]?this.rack({gun:i},{rack:i}):this.rack({rack:i},{gun:i})
      const ids=key==='KeyR'?(this.hard?caliberAmmoIds:['ammo']):[supplies[i-4]]
      const cells=take?box.store.cells:this.bag.cells
      for(const [j,c] of cells.entries())if(c&&ids.includes(c.id)){
        this.transfer(take?'stash':'bag',j,key==='KeyR'?c.count:1)
        if(key!=='KeyR')break
      }
      return
    }
    if(key==='Digit1'||key==='Digit2'||key==='Digit3'){
      const n=Number(key.slice(-1))-1,id=this.slots[n],saved=box.slots[n]
      if(!id&&!saved)return
      if(saved&&saved.id!==id&&this.slots.includes(saved.id)){
        return this.tell(guns[saved.id].name+' already carried in slot '+(this.slots.indexOf(saved.id)+1))
      }
      box.slots[n]=id?{id,count:this.ammo[id]}:null
      if(id){this.ammo[id]=0;if(id===this.weapon)this.equip('knife')}
      this.slots[n]=saved?.id??null
      if(saved)this.ammo[saved.id]=saved.count
    }else if(key==='KeyR'){
      const from=take?box.store:this.bag,to=take?this.bag:box.store
      let held=0,moved=0
      for(const id of this.hard?caliberAmmoIds:['ammo']){
        const n=from.count(id)
        if(!n)continue
        const left=to.add(id,n)
        from.remove(id,n-left)
        held+=n;moved+=n-left
      }
      if(!held)return
      if(!moved)return this.full()
      if(!take)this.reload=-1
    }else{
      const id=supplies[Number(key.slice(-1))-5]
      const from=take?box.store:this.bag,to=take?this.bag:box.store
      if(!id||!from.count(id))return
      if(to.add(id,1))return this.full()
      from.remove(id,1)
    }
    this.emit('pickup')
  }
  fortify(){
    if(this.build?.board(this.build.focus(3)))return
    const d=this.supplies?.focus(this)
    if(!d?.toggle)return this.tell('Face a closed door to barricade it')
    if(d.open)return this.tell('Close the door first')
    if(!this.pack.wood)return this.tell('Find planks or split a log   ·   ['+named('axe')+'] Crafting')
    if(d.boards>=3&&d.integrity>=270)return this.tell('Fully reinforced')
    this.pack.wood--;d.boards=min(3,(d.boards||0)+1);d.broken=false
    d.integrity=min(60+70*d.boards,max(60,d.integrity||0)+70)
    d.barricade(d.boards);this.shadowAt=this.time+.04;this.emit('build')
    this.tell('Reinforced   ·   '+d.boards+' / 3')
  }
  breach(d,amount,actor){
    if(this.sleeping&&d&&hypot(d.x-this.x,d.z-this.z)<14)this.wake(true)
    if(d?.build||d?.built)return this.build.breach(d,amount,actor)
    return this.breachDoor(d,amount,actor)
  }
  breachDoor(d,amount,actor){
    if(!d||d.open)return !!d?.open
    d.integrity=max(0,(d.integrity??60)-amount)
    if(this.time-(d.lastHit??-1)>.35){
      d.lastHit=this.time;this.emit('pound',d)
    }
    const level=max(0,Math.ceil((d.integrity-60)/70))
    if(level!==(d.boards||0)){
      d.boards=level;d.barricade(level);this.emit('break',d);this.shadowAt=this.time+.03
    }
    if(d.integrity>0)return false
    if(!d.toggle(actor))return false
    d.broken=true;this.shadowAt=this.time+.44;this.emit('break',d)
    if(this.base?.doors.includes(d))this.tell('Base breached',3)
    return true
  }
  // A blow from one of the infected. `hit` is the zombieAttack event itself,
  // so that where it came from and how hard it was can be answered.
  zombieHit(hit){return this.wound(hit.amount,'infected',hit)}
  wound(amount,cause='infected',info){
    if(this.phase!=='ground'&&this.phase!=='drive'||this.down)return
    let held=false
    if(cause==='infected'){
      const left=this.defendMelee(amount,info)
      if(left<amount&&!(left>0))return
      held=left<amount;amount=left
    }
    this.health=max(0,this.health-amount);this.hurt=held?max(this.hurt,.45):1;this.flashInfo=3
    if(this.sleeping)this.wake(true)
    this.binocularsActive=false;this.fishingState=null
    if(!this.health&&this.team)this.collapse(cause)
    else if(!this.health){
      this.failure=cause;this.clear();this.mapOpen=false;this.mapProgress=this.packProgress=0;this.phaseTo('failed')
    }
  }
  // What is left of a blow after the guard. A parry leaves nothing.
  defendMelee(amount,hit){
    const a=hit?.actor,big=!!hit?.heavy,fx=-sin(this.yaw),fz=-cos(this.yaw)
    let x=fx,z=fz
    if(a){
      const d=hypot(a.x-this.x,a.z-this.z)
      if(d>1e-3){x=(a.x-this.x)/d;z=(a.z-this.z)/d}
    }
    const at={x:this.x,y:this.y,z:this.z,actor:a}
    if(x*fx+z*fz>.12){
      if(this.parryWindow>0){
        this.parryWindow=0;this.parryFlash=1;this.hitstop=.055
        this.counterUntil=this.time+parry.counter
        this.camPunchRoll=.06;this.camPunchY=.035
        if(a)this.infected?.stagger?.(a,x,z,a.role==='brute'?1.35:1.9,1.45)
        this.emit('meleeParry',at)
        return 0
      }
      if(this.blocking&&this.stamina>.05){
        this.exert(big?.28:.16)
        this.hitstop=.03
        this.camPunchY-=.028;this.camPunchRoll+=(Math.random()>.5?1:-1)*.035
        if(!this.stamina){this.winded=true;this.blocking=false;this.camPunchRoll=-.09}
        this.emit('meleeBlock',{...at,heavy:big})
        return Math.round(amount*(big?.4:.22))
      }
    }
    if(hit?.knockback&&this.phase==='ground'){
      // Metres per second. The legs stop it again within half a metre.
      const push=4.5*min(2,+hit.knockback||0)
      this.vx-=x*push;this.vz-=z*push
      this.camPunchY-=.05;this.camPunchRoll+=(x*fz-z*fx>0?1:-1)*.055
    }
    return amount
  }
  // Tiredness that comes from one effort and not from running.
  exert(n){this.stamina=max(0,this.stamina-n)}
  // With teammates around, running out of health means lying wounded until
  // somebody helps.
  collapse(cause){
    if(this.ladder)release(this)
    if(this.logs)this.harvest?.dropAll()
    this.failure=cause
    if(this.vehicle)this.fleet.exit(this,this.vehicle,true)
    this.clear();this.douse()
    Object.assign(this,{mapOpen:false,mapProgress:0,packProgress:0,down:true,bleed:bleedTime,yielding:0,tending:null,
      reload:-1,aim:0,inspect:0,strike:false,vx:0,vz:0})
    if(this.swimming)this.perish()
    else this.emit('down')
  }
  revive(){
    if(!this.down)return
    Object.assign(this,{down:false,bleed:0,health:35,hurt:0,draw:0,flashInfo:3,failure:null})
    this.hunger=max(this.hunger,18);this.hydration=max(this.hydration,18)
    this.clear();this.emit('revived')
  }
  // Whatever was carried stays behind for the others.
  perish(wait=returnTime){
    if(this.logs)this.harvest?.dropAll()
    if(this.supplies){
      const all=this.bag.save(),pocket=all.slice(0,this.worn?pockets:undefined)
      for(const id of this.slots)if(id&&id!=='knife')this.supplies.drop(this,{id,count:this.ammo[id]})
      for(const c of pocket)if(c)this.supplies.drop(this,c)
      if(this.worn)this.supplies.drop(this,{id:this.worn,cells:all.slice(pockets).filter(Boolean)})
    }
    this.clear()
    Object.assign(this,{down:false,bleed:0,health:0,worn:null,slots:[null,null,null,'knife'],ammo:emptyMagazines(),weapon:'knife',axe:null,
      swimming:false,swimBlend:0,mapOpen:false,mapProgress:0,packProgress:0,tending:null,tend:0,aim:0,open:0,submersion:0,
      vx:0,vy:0,vz:0,returnAt:this.time+wait})
    this.bag=createStore(pockets)
    this.phaseTo('lost')
  }
  survive(dt){
    if(!this.team){this.survived+=dt;this.wildlife?.step(dt)}
    if(this.torchLit)this.burnTorch(dt)
    if(!this.team&&this.snares.length)this.checkSnares()
    const {hard}=this,effort=hard?exertion(this):max(this.sprint,this.swimSprint*.75)
    survivalDrainRates(this.survival,effort,hard,drain)
    this.hunger=max(0,this.hunger-dt*drain.hunger)
    this.hydration=max(0,this.hydration-dt*drain.hydration)
    if(hard)this.endure(dt,effort)
    else if((!this.hunger||!this.hydration)&&this.hurt<=0)this.wound(4,'exhausted')
    if(!this.team)this.tendValley(dt)
    if(!this.team&&this.infected){
      this._infectedBank+=dt
      if(this._infectedBank+1e-9>=INFECTED_TICK){
        const step=this._infectedBank
        this._infectedBank=0
        this.infected.step(this,step)
      }
    }
  }
  step(dt){
    // Detect external teleports (restore, exit, scripted placement) before ticking.
    if(this.x!==this._lastX||this.y!==this._lastY||this.z!==this._lastZ)this.snapRender()
    // Identical flight integration and deployment thresholds on slow and
    // fast displays. Preserve the partial step for the next render frame.
    this.accumulator+=dt
    let ticked=false
    while(this.accumulator+1e-10>=TICK){
      this.accumulator-=TICK
      const last=this.accumulator+1e-10<TICK
      let oldPhase
      if(last){
        this.prevX=this.x;this.prevY=this.y;this.prevZ=this.z
        this.prevYaw=this.yaw;this.prevPitch=this.pitch;this.prevRoll=this.roll
        this.prevLean=this.lean;this.prevBob=this.bob
        oldPhase=this.phase
      }
      this.physics(TICK)
      ticked=true
      if(last){
        const dx=this.x-this.prevX,dy=this.y-this.prevY,dz=this.z-this.prevZ
        if(dx*dx+dy*dy+dz*dz>9||(oldPhase!==this.phase&&(oldPhase==='drive'||this.phase==='drive'))){
          this.snapRender()
        }
      }
    }
    this._lastX=this.x;this._lastY=this.y;this._lastZ=this.z
    if(dt>0||ticked)this.renderAlpha=this.accumulator>0?clamp(this.accumulator/TICK):0
  }
  physics(dt){
    if(this.openContainer&&(!this.packOpen||this.vehicle||this.swimming||this.down||
      hypot(this.openContainer.x-this.x,this.openContainer.z-this.z)>3.2)){
      this.closeContainer()
      if(this.packOpen){this.closePack?.();this.keys.delete('Tab')}
    }
    if(this.phase==='failed')return
    const t=this.time+=dt
    this.phaseTime+=dt;this.landAge+=dt;this.flashInfo-=dt
    // The blade hangs in what it hit for a few frames. Only the swing waits.
    this.fireAge+=this.hitstop>0&&this.melee?dt*.12:dt
    this.guard(dt)
    if(this.skinning)this.wildlife.work(dt)
    if(this.team){
      this.team.tick(dt)
      this.tendValley(dt)
      if(this.phase==='lost'){
        // The homestead belongs to the squad and does not wait for its host.
        this.build?.step(dt)
        this.team.spectate(this,dt);return
      }
    }
    this.paper.step(dt)
    this.build?.step(dt)
    if(this.toolId&&!this.axe)this.toolId=null
    const occupied=this.logs>0||this.ladder||this.build?.active
    if(occupied||this.stow){
      this.stow=dampT(this.stow,occupied?1:0,12,dt,D12)
      if(this.stow<.0001)this.stow=0
      if(occupied){this.reload=-1;this.trigger=this.tap=this.ads=this.stab=this.strike=false}
    }
    if(this.binocularsActive&&(occupied||this.vehicle||this.swimming||this.packOpen||this.mapOpen))this.binocularsActive=false
    const interactive=this.paper.page
    // Give the wrists time to lift and spread the concertina, then
    // reverse along exactly the same path when put away mid-motion.
    // When coming from inventory, lower the rig before raising the sheet.
    if(!this.mapOpen||this.packProgress<=.32)
      this.mapProgress=clamp(this.mapProgress+dt*(interactive?(this.mapOpen?1.31:-2.04):(this.mapOpen?1.2:-1.82)))
    if(this.packOpen&&(this.swimming||this.vehicle))this.keys.delete('Tab')
    this.packProgress=clamp(this.packProgress+dt*(this.packOpen&&!this.mapProgress?1.7:-2.7))
    this.hurt=max(0,this.hurt-dt*1.36)
    if((this.phase==='ground'||this.vehicle)&&!this.down){
      this.survive(dt)
      if(this.phase==='failed'||this.phase==='lost')return
    }
    const std=dt===TICK
    const sDecay=std?E14:exp(-dt*14)
    this.swayX*=sDecay;this.swayY*=sDecay
    this.recoil*=std?E12:exp(-dt*12);this.sideKick*=std?E15:exp(-dt*15)
    if(this.vehicle){
      this.fleet.step(this,dt)
      return
    }
    if(this.phase==='cabin'){
      craftAt(t,this)
      if(this.team){
        const [u,v,w]=jumpPlaces[this.team.me]
        this.x+=u;this.y+=v;this.z+=w
      }
      return
    }
    if(this.down){this.lie(dt);return}
    if(this.ladder){climbStep(this,dt);return}
    if(this.sleeping||this.transit){
      this.trigger=this.tap=this.ads=this.stab=false
      if(this.sleeping)this.slumber(dt)
      else this.glide(dt)
      return
    }
    const k=this.keys,fw=k.has('KeyW')-k.has('KeyS'),side=k.has('KeyD')-k.has('KeyA')
    const fx=-sin(this.yaw),fz=-cos(this.yaw)
    const dx=fw*fx-side*fz,dz=fw*fz+side*fx
    if(this.phase!=='ground'){
      const canopy=this.phase==='chute'
      this.open=canopy?smooth(0,1.27,this.phaseTime):0
      if(canopy){
        const brake=max(0,-fw)*.74
        this.brakeL=dampT(this.brakeL,clamp(brake-side+this.swayX*-.45),8,dt,D8)
        this.brakeR=dampT(this.brakeR,clamp(brake+side+this.swayX*.45),8,dt,D8)
      }
      const tuck=!canopy&&(k.has('ShiftLeft')||k.has('ShiftRight'))
      this.dive=dampT(this.dive,+tuck,tuck?6.4:4.1,dt,tuck?D64:D41)
      const speed=canopy?10.1+fw*4.8:(9.5+fw*6.5)*(1-.31*this.dive)
      const rate=canopy?1.48:1.15,dRate=canopy?D148:D115
      this.vx=dampT(this.vx,fx*speed-fz*side*7,rate,dt,dRate)
      this.vz=dampT(this.vz,fz*speed+fx*side*7,rate,dt,dRate)
      this.roll=dampT(this.roll,side*-.088+this.swayX*.09,3.6,dt,D36)
      // A head-down dive reduces drag and trades forward glide for descent.
      const drag=.0049-.00275*this.dive
      this.vy-=dt*(9.81+8.7*this.dive+drag*this.vy*Math.abs(this.vy))
      if(canopy)this.vy=damp(this.vy,-4.36-1.15*fw,5.8*this.open,dt)
      const nx=this.x+this.vx*dt
      this.x=nx<-playLimit?-playLimit:nx>358.5?min(nx,eastFence(this.z)-.48):nx
      const nz=this.z+this.vz*dt
      this.z=nz<-playLimit?-playLimit:nz>355.5?min(nz,southFence(this.x)-.48):nz
      this.y+=this.vy*dt
      const floor=this.space.roof(this.x,this.z,this.y,this.land.height(this.x,this.z))
      this.altitude=this.y-max(floor+1.68,.48)
      // Warn earlier at higher descent rates. Only a new Space press
      // deploys the wing, even if the player ignores this warning.
      if(!canopy)this.checkDeployment()
      if(this.altitude<27&&this.altitude>0)this.space.slide(this,this.y-1.6)
      if(this.altitude<=0){
        this.altitude=0
        if(!canopy||this.vy< -10.5){
          this.failure=canopy?'late':'closed'
          this.y=max(floor+.37,.22)
          this.vx=this.vy=this.vz=this.open=0
          this.clear()
          if(this.team)this.perish(missedJump)
          else this.phaseTo('failed')
          return
        }
        this.y=max(floor+1.68,.48);this.landAge=0;this.draw=0;this.open=0
        const waterStart=floor<-1.16
        this.swimming=waterStart;this.swimBlend=waterStart?1:0
        this.waterDepth=max(0,-floor);this.plungeDip=waterStart?.34:0
        this.vy=0;this.vx*=.53;this.vz*=.53;this.grounded=true;this.flashInfo=3
        this.trigger=this.tap=this.ads=false
        this.phaseTo('ground')
        if(this.hard&&!this.toldBriefing){
          this.toldBriefing=true
          this.tell('['+named('notes')+'] Drop briefing  ·  ['+named('axe')+'] Craft bow & axe  ·  ['+named('map')+'] Survey map',5)
        }
      }
    }else{
      if(this.tending!==null){
        this.tended+=dt
        if(fw||side||this.trigger||this.hurt>.9||!this.team?.near(this,this.tending))this.tending=null
        else if(this.tended>=tendTime){this.team.lift(this.tending);this.tending=null}
      }
      this.tend=dampT(this.tend,+(this.tending!==null),9,dt,D9)
      if(this.tend<.002)this.tend=0
      const crouched=k.has('ControlLeft')||k.has('KeyC')||this.tending!==null||!!this.skinning
      const shift=k.has('ShiftLeft')||k.has('ShiftRight')
      const swimLock=this.swimming||this.swimBlend>.08,hands=this.mapProgress||this.tend||this.skinning||this.searchState||this.chore,busy=hands||this.packProgress
      const running=!busy&&shift&&fw>0&&!crouched&&!this.ads&&!this.trigger&&!this.swimming&&!(this.winded&&this.hard)
      const swimFast=this.swimming&&!this.mapProgress&&shift&&fw>0&&!crouched&&!(this.winded&&this.hard)
      // The knife needs only a tap, a gun is looked at for as long as F is held.
      const calm=!busy&&!swimLock&&this.draw>.95&&!running&&!this.ads&&!this.trigger&&!this.tap&&!this.stab&&this.fireAge>.28&&this.reload<0
      const blade=this.weapon==='knife'
      this.glance=calm&&blade?max(0,this.glance-dt):0
      const inspect=calm&&(k.has('KeyF')||this.glance>0)
      if(inspect||calm&&blade)this.inspect=dampT(this.inspect,+inspect,7,dt,D7)
      else this.inspect=dampT(this.inspect,0,blade?22:16,dt,blade?D22:D16)
      this.inspectAge=inspect||this.inspect>.004?this.inspectAge+dt:0
      this.draw=min(1,this.draw+dt*2.05)
      this.sprint=dampT(this.sprint,+running,9,dt,D9)
      this.swimSprint=dampT(this.swimSprint,+swimFast,6,dt,D60)
      this.crouch=dampT(this.crouch,+crouched,12,dt,D12)
      this.aim=dampT(this.aim,+((this.weapon!=='knife'||this.bow)&&!busy&&!swimLock&&this.ads&&this.reload<0&&this.draw>.8),18,dt,D18)
      const lenD=sqrt(dx*dx+dz*dz)
      const wadeDrag=this.swimming?1:1-.22*smooth(.15,1.15,this.waterDepth)
      const swimVel=fw<0?2.18:lerp(2.75,4.08,this.swimSprint)*(1+.07*(this.swimSurge-.45)*(1-this.swimSprint))
      const v=(busy?1.75:this.swimming?swimVel:(running?7.45:crouched?1.95:4.29)*wadeDrag)*(1-.48*this.aim)*(1-.11*this.logs)/(lenD>1?lenD:1)
      this.vx=dampT(this.vx,dx*v,this.swimming?4.8:this.grounded?12:3.5,dt,this.swimming?D48:this.grounded?D12:D35)
      this.vz=dampT(this.vz,dz*v,this.swimming?4.8:this.grounded?12:3.5,dt,this.swimming?D48:this.grounded?D12:D35)
      const nx=this.x+this.vx*dt
      if(nx<-playLimit)this.x=-playLimit
      else if(nx>358.5)this.x=min(nx,eastFence(this.z)-.48)
      else this.x=nx
      const nz=this.z+this.vz*dt
      let sf=-1
      if(nz<-playLimit)this.z=-playLimit
      else if(nz>355.5){sf=southFence(this.x);this.z=min(nz,sf-.48)}
      else this.z=nz
      this.edge=this.x<-384||this.z<-384||(this.x>353&&eastFence(this.z)-this.x<6)||(this.z>350&&(sf>=0?sf:southFence(this.x))-this.z<6)
      const preX=this.x,preZ=this.z
      const cell=this.space.near(preX,preZ)
      if(cell)this.space.slide(this,this.y-1.62,cell)
      this.team?.shoulder(this)
      const h=this.space.roof(this.x,this.z,this.y,this.land.height(this.x,this.z),
        this.x===preX&&this.z===preZ?cell:undefined),eye=1.68-this.crouch*.53
      const wasSwimming=this.swimming,wasGrounded=this.grounded
      const waterDepth=max(0,-h)
      this.waterDepth=waterDepth
      // Gentle depth hysteresis prevents state flickering right at the shoreline shelf.
      this.swimming=wasSwimming?h<-1.04:h<-1.16
      const base=max(h+eye,.47)
      if(this.grounded&&this.y>base+1.55)this.grounded=false
      if(this.grounded){
        this.y=max(h+.88,dampT(this.y,base,22,dt,D22))
      }else{
        this.vy-=dt*12.85
        if(this.vy>0){
          const cap=this.space.ceiling(this.x,this.z,this.y)
          if(this.y+this.vy*dt>=cap){this.y=cap;this.vy=0}
        }
        this.y+=this.vy*dt
        if(this.y<=base){
          const imp=max(Math.abs(this.vy),sqrt(this.vx*this.vx+this.vz*this.vz))
          this.grounded=true;this.y=base;this.vy=0
          if(waterDepth>.16){
            if(this.swimming)this.plungeDip=max(this.plungeDip,min(.58,imp*.072))
            this.emit('waterEntry',{speed:imp,depth:waterDepth,plunge:true})
          }else this.emit('step',{landing:true})
        }
      }
      const speed=sqrt(this.vx*this.vx+this.vz*this.vz)
      // Emit water entry/exit events when wading across the swim threshold.
      if(!wasSwimming&&this.swimming&&wasGrounded){
        const entrySpeed=max(1.6,speed)
        this.plungeDip=max(this.plungeDip,min(.18,entrySpeed*.034))
        this.emit('waterEntry',{speed:entrySpeed,depth:waterDepth,plunge:false})
      }else if(wasSwimming&&!this.swimming){
        this.emit('waterExit',{depth:waterDepth})
      }
      this.plungeDip=dampT(this.plungeDip,0,3.2,dt,D32)
      this.swimBlend=dampT(this.swimBlend,+this.swimming,this.swimming?6.8:6.2,dt,this.swimming?D68:D62)
      if(!this.swimming&&this.swimBlend<.0005)this.swimBlend=0
      if(this.swimming){
        if(this.logs)this.harvest?.dropAll()
        this.reload=-1;this.ads=false;this.trigger=false;this.tap=false;this.stab=false;this.strike=false
      }
      // Smooth multi-state swimming cycle (treading, breaststroke, sprint front-crawl, strafe/back).
      this.swimForward=dampT(this.swimForward,this.swimming?fw:0,6,dt,D60)
      this.swimStrafe=dampT(this.swimStrafe,this.swimming?side:0,6,dt,D60)
      this.swimTurn=dampT(this.swimTurn,this.swimming?clamp(side*.65-this.swayX*.45,-1,1):0,6,dt,D60)
      const normSwim=this.swimming?clamp(speed/2.9):0
      this.swimSpeed=dampT(this.swimSpeed,normSwim,6,dt,D60)
      if(this.swimBlend>.01){
        const prevU=this.swimPhase/TAU
        const freq=lerp(lerp(.56,.96,this.swimSpeed),1.34,this.swimSprint)
        this.swimPhase=(this.swimPhase+dt*freq*TAU)%TAU
        const nextU=this.swimPhase/TAU
        const breastCatch=nextU>=.24&&nextU<=.66?sin((nextU-.24)/.42*Math.PI):0
        const crawlCatch=.52+.48*Math.abs(sin((nextU-.16)*TAU))
        const surgeTarget=this.swimBlend*this.swimSpeed*lerp(breastCatch,crawlCatch,this.swimSprint)
        this.swimSurge=dampT(this.swimSurge,surgeTarget,8,dt,D8)
        if(this.swimming&&this.swimBlend>.42){
          if(this.swimSprint>.45){
            const s=this.swimSprint
            if(crossed(prevU,nextU,.24))this.emit('swimEntry',{side:-1,intensity:.68+.32*s,sprint:s})
            if(crossed(prevU,nextU,.40))this.emit('swimPull',{side:-1,intensity:.74+.26*s,sprint:s})
            if(crossed(prevU,nextU,.74))this.emit('swimEntry',{side:1,intensity:.68+.32*s,sprint:s})
            if(crossed(prevU,nextU,.90))this.emit('swimPull',{side:1,intensity:.74+.26*s,sprint:s})
          }else if(this.swimSpeed>.18){
            const sp=this.swimSpeed
            if(crossed(prevU,nextU,.92))this.emit('swimEntry',{side:0,intensity:.35+.35*sp,sprint:0})
            if(crossed(prevU,nextU,.34))this.emit('swimPull',{side:0,intensity:.42+.46*sp,sprint:0})
          }else{
            if(crossed(prevU,nextU,.25))this.emit('swimTread',{side:-1,intensity:.38})
            if(crossed(prevU,nextU,.75))this.emit('swimTread',{side:1,intensity:.38})
          }
        }
      }else{
        this.swimSurge=dampT(this.swimSurge,0,8,dt,D8)
      }
      // Acoustic submersion when camera dips near/under ocean wave crests (plunge or ducking).
      let subTarget=0
      if(waterDepth>.5){
        const eyeH=this.y-this.plungeDip-(this.swimming?this.crouch*.38:0)
        if(eyeH<.42)subTarget=smooth(.24,-.04,eyeH-waveHeight(this.x,this.z,t,waterDepth))
      }
      this.submersion=dampT(this.submersion,subTarget,subTarget>this.submersion?16:6,dt,subTarget>this.submersion?D16:D60)
      this.move=dampT(this.move,this.grounded&&!this.swimming?clamp(speed/4.5):0,12,dt,D12)
      if(!this.swimming){
        this.bob+=dt*speed*Math.PI/stepLength(speed,this.crouch)
        if(this.bob-this.lastStep>Math.PI&&this.grounded){
          this.emit('step');this.lastStep=Math.floor(this.bob/Math.PI)*Math.PI
        }
      }
      const swimBank=this.swimming?-this.swimTurn*.036:0
      this.roll=dampT(this.roll,this.swimming?swimBank:-side*.021,9,dt,D9)
      this.lean=dampT(this.lean,this.swimming||this.build?.feeding||this.skinning?0:k.has('KeyQ')-(k.has('KeyE')||k.has('LeanRight')),11,dt,D11)
      this.workHands(dt)
      if(this.fishingState)this.fish(dt)
      if(this.hard&&this.condition.aimSway>.01&&(this.aim>.05||this.pull))this.waver(dt)
      if(!busy&&!swimLock&&!occupied&&this.stow<.08)this.handleGun(dt)
      else{
        this.tap=this.stab=false;this.pull=0
        // Raised out of the pack, the glasses stay up while it folds away.
        if(hands||swimLock||occupied||!this.packProgress)this.binocularsActive=false
      }
      if(running)this.binocularsActive=false
    }
  }
  // Wounded on the ground: no walking, only looking around and waiting.
  // Holding Space gives up the wait.
  lie(dt){
    const h=this.space.roof(this.x,this.z,this.y,this.land.height(this.x,this.z)),base=h+1.68
    this.vx=this.vz=0
    this.vy=this.y>base?this.vy-dt*12.85:0
    this.y=max(base,this.y+this.vy*dt)
    this.grounded=this.y<=base
    const keep=1-(dt===TICK?D9:1-exp(-9*dt))
    this.crouch*=keep;this.sprint*=keep;this.move*=keep;this.aim*=keep
    this.inspect*=keep;this.lean*=keep;this.roll*=keep;this.tend*=keep
    this.tap=this.stab=this.trigger=this.ads=false
    if(!this.team?.helped())this.bleed-=dt
    this.yielding=this.keys.has('Space')?this.yielding+dt:0
    if(this.bleed<=0||this.yielding>1.5)this.perish()
  }
  // ---- Guard, charge and shove ----
  // Drop the guard and let go of a swing that was being wound up.
  unguard(){
    this.blocking=this.charging=this.pressed=false
    this.charge=this.chargeAge=this.parryWindow=0
  }
  // Runs in every phase, so nothing is left raised after a fall or a drive.
  guard(dt){
    this.hitstop=max(0,this.hitstop-dt)
    this.parryWindow=max(0,this.parryWindow-dt);this.parryCooldown=max(0,this.parryCooldown-dt)
    this.parryFlash=max(0,this.parryFlash-dt*3.8);this.shoveAge+=dt
    if(this.meleeCombo&&this.time>=this.comboResetAt)this.meleeCombo=0
    this.camPunchX=dampT(this.camPunchX,0,16,dt,D16)
    this.camPunchY=dampT(this.camPunchY,0,16,dt,D16)
    this.camPunchRoll=dampT(this.camPunchRoll,0,16,dt,D16)
    // Legs never tire in a classic run. Arms do, but not for long.
    if(!this.hard){
      this.stamina=min(1,this.stamina+dt*.22)
      if(this.stamina>.22)this.winded=false
    }
    const up=!!this.ads&&this.phase==='ground'&&this.grounded&&!this.down&&!this.winded&&this.stamina>.04&&
      this.melee&&!this.binocularsActive&&this.free
    if(up&&!this.blocking&&this.parryCooldown<=0){this.parryWindow=parry.time;this.parryCooldown=parry.rest}
    this.blocking=up
    // Opening the pack or climbing out of a fight lets go of everything.
    if(!up&&(this.phase!=='ground'||!this.free)){
      this.charging=false;this.parryWindow=this.charge=this.chargeAge=0
    }
    this.blockBlend=dampT(this.blockBlend,+up,18,dt,D18)
  }
  // Both hands belong to the weapon.
  get free(){
    return !(this.vehicle||this.ladder||this.sleeping||this.transit||this.logs>0||this.stow>=.08||this.build?.active||
      this.swimming||this.swimBlend>.08||this.mapProgress||this.packProgress||this.tending!==null||this.tend||
      this.skinning||this.searchState||this.chore)
  }
  // Push everything in front away with the haft and the shoulder.
  shove(){
    this.shoveAge=0;this.camPunchY+=.025
    this.exert(shoving.cost)
    this.emit('meleeShove',{x:this.x,y:this.y,z:this.z,yaw:this.yaw})
    const fx=-sin(this.yaw),fz=-cos(this.yaw)
    for(const a of this.infected?.actors??[]){
      if(!a.alive||abs(a.y+1.68-this.y)>1.6)continue
      const x=a.x-this.x,z=a.z-this.z,d=hypot(x,z)
      if(d>shoving.reach||x*fx+z*fz<=d*shoving.cone)continue
      const dx=d?x/d:fx,dz=d?z/d:fz,way={x:dx,y:0,z:dz}
      // Not through a door or a wall.
      const solid=this.ballistics?this.ballistics(this,way):this.space.trace(this.land,this,way)
      if(!(solid?.distance<d-.2))this.infected.stagger?.(a,dx,dz,1.25,1.3)
    }
  }
  swing(dt){
    const axe=!!this.axe,{lands,rests}=swings[axe?'axe':'knife'],saw=this.axe==='chainsaw'
    if(this.strike&&this.fireAge>=(this.secondary?thrust.lands:lands[+this.heavySwing])){
      this.strike=false;this.attack()
    }
    if(!this.trigger&&!this.charging)this.pressed=false
    if(this.blocking){
      // A press on the way into the guard is not a swing on the way out.
      this.pressed||=this.trigger;this.charging=false;this.charge=this.chargeAge=0
      if(this.tap&&this.shoveAge>=shoving.rest&&this.stamina>=shoving.cost)this.shove()
      this.stab=false
      return
    }
    const wait=(this.secondary?thrust.rest:rests[+this.heavySwing])-this.fireAge,ready=this.draw>.86&&wait<=0
    // A finger that comes down and stays there winds up. One that has already
    // left the button within this step was a click, and a trigger held by
    // anything but a finger keeps swinging as it always did.
    if(this.tap&&this.trigger&&!saw){this.charging=this.pressed=true;this.charge=this.chargeAge=0}
    let blow=null
    if(this.stab&&!this.ads){if(ready)blow='stab'}
    else if(this.charging){
      if(this.trigger){
        if(this.draw>.86&&!this.strike)this.chargeAge+=dt
        this.charge=clamp((this.chargeAge-windUp.delay)/windUp.time)
      }else if(ready)blow=this.charge>=windUp.least&&this.stamina>=windUp.stamina?'heavy':'light'
      // Let go a moment too soon and it still follows. Much too soon is lost.
      else if(wait>.25||this.draw<=.86){this.charging=false;this.charge=0}
    }else if((this.tap||this.trigger&&!this.pressed)&&ready)blow='light'
    this.stab=false
    if(!blow)return
    const strength=this.charge
    this.charging=false;this.charge=this.chargeAge=0
    this.secondary=blow==='stab'&&!axe;this.heavySwing=blow==='heavy'
    this.fireAge=0;this.strike=true
    if(blow==='heavy'){this.exert(heavy.cost);this.meleeCombo=this.comboResetAt=0}
    else if(!this.secondary){
      this.meleeCombo=this.time<this.comboResetAt?(this.meleeCombo+1)%3:0
      this.comboResetAt=this.time+light.combo
      // Tiring in a fight, never while felling a tree, and never enough to
      // take the breath away.
      if(!saw&&this.infected?.actors?.some(a=>a.alive&&hypot(a.x-this.x,a.z-this.z)<4))
        this.stamina=max(min(this.stamina,.05),this.stamina-light.cost)
    }
    this.emit('slash')
    if(this.heavySwing)this.emit('meleeHeavy',{x:this.x,y:this.y,z:this.z,charge:strength})
    this.team?.fired(this,{x:-sin(this.yaw),y:0,z:-cos(this.yaw)})
  }
  // The blade stops for an instant and takes the view along with it.
  crunch(flesh){
    const big=this.heavySwing
    this.hitstop=max(this.hitstop,flesh?big?.055:.032:.02)
    if(!flesh)return
    this.camPunchRoll+=(this.secondary?0:drag[this.meleeCombo])*(big?1.7:1)
    this.camPunchX+=(this.secondary?0:drag[this.meleeCombo])*.35
    this.camPunchY-=big?.032:.015
  }
  attack(pellet=0){
    const w=this.weapon,g=guns[w],knife=w==='knife',big=knife&&this.heavySwing
    const yaw=this.yaw+this.sideKick,pitch=this.pitch+this.recoil
    const sight=this.sightline?.()
    const origin=sight?.origin||this,ray=sight?.axis||{x:-sin(yaw)*cos(pitch),y:sin(pitch),z:-cos(yaw)*cos(pitch)}
    let axis=ray
    if(pellet){
      const r=.017+Math.random()*.031,a=(pellet+Math.random()*.7)*1.047
      let x=ray.x+r*cos(yaw)*cos(a),y=ray.y+r*sin(a),z=ray.z-r*sin(yaw)*cos(a)
      const len=hypot(x,y,z)
      axis={x:x/len,y:y/len,z:z/len}
    }
    if(!pellet&&!knife){this.team?.fired(origin,axis);this.wildlife?.noise(origin.x,origin.z)}
    const obstacle=this.ballistics?this.ballistics(origin,axis):this.space.trace(this.land,origin,axis)
    const range=knife?(big?heavy.reach:this.secondary?1.92:1.72):345
    const limit=min(range,obstacle?.distance??345)
    let hit=this.infected?.trace(origin,axis,limit)
    hit=this.wildlife?.trace(origin,axis,hit?.distance??limit)??hit
    // A knife traces the swept blade as well as the centerline. Reject
    // targets behind window frames, closed doors and other solid cover.
    if(knife&&!hit)hit=this.wildlife?.sweepRabbit(origin,axis,range,this.secondary)
    if(knife&&!hit&&this.infected?.actors){
      let best=range
      for(const a of this.infected.actors){
        if(!a.alive||!a.drawn)continue
        const x=a.x-origin.x,y=a.y+1.32*a.scale-origin.y,z=a.z-origin.z
        const len=hypot(x,y,z)
        if(len>range+.31||(x*axis.x+y*axis.y+z*axis.z)<len*(this.secondary?.945:.865))continue
        const arc={x:x/len,y:y/len,z:z/len}
        const body=this.infected.trace(origin,arc,best)
        if(!body)continue
        const block=this.ballistics?this.ballistics(origin,arc):this.space.trace(this.land,origin,arc)
        if(block&&block.distance<body.distance)continue
        hit=body;best=hit.distance
      }
    }
    if(hit){
      hit.weapon=w
      const counter=knife&&this.time<this.counterUntil?parry.bonus:1
      const blow=big?this.axe?heavy.axe:heavy.knife:knife&&this.secondary?103:g.damage
      const amount=blow*counter*(hit.head?3.65:1),a=hit.object
      if(knife){this.counterUntil=0;this.crunch(true)}
      if(a?.wild)this.wildlife.damage(hit,amount)
      else{
        if(this.infected.damage(hit,amount))this.recount()
        if(big&&a?.alive){
          const d=hypot(a.x-this.x,a.z-this.z)||1
          this.infected.stagger?.(a,(a.x-this.x)/d,(a.z-this.z)/d,1.35,1.15)
        }
      }
    }
    const near=obstacle?.distance<=range
    if(!hit&&obstacle?.build&&near){
      const b=obstacle.build
      // An axe opens a window in a plank wall. Anything else only hurts it.
      if(knife&&this.axe&&b.built&&b.kind==='wall'&&b.tier===1)this.build.notch(b,this.axe)
      else this.build.hit(b,knife?11:Math.ceil(g.damage*.47),obstacle.object===b.door?.group)
    }else if(knife&&!hit){
      // A standing tree in the way of the axe comes before a log behind it.
      const tree=near&&obstacle.surface==='bark'&&(obstacle.tree??obstacle.object)?.treeId!=null
      if((tree||!this.axe||!this.harvest?.chopLog?.())&&near)this.harvest?.strike(obstacle)
    }
    if(knife&&!hit&&near)this.crunch(false)
    this.emit(knife?'strike':pellet?'pellet':'shot',hit||(obstacle?.distance<=range?obstacle:null))
  }
  handleGun(dt){
    const w=this.weapon,g=guns[w]
    if(this.binocularsActive){
      if(this.ads||this.stab)this.binocularsActive=false
      else if(this.tap)this.spot()
      this.stab=false
    }else if(this.bow)this.handleBow(dt)
    else if(w==='knife')this.swing(dt)
    else if(this.reload>=0){
      const prev=this.reload,seat=seatTime[w]??.71
      this.reload+=dt/g.reload
      if(prev<seat&&this.reload>=seat)this.emit('equip')
      if(this.reload>=1){
        this.ammo[w]+=this.drawRounds(w,g.cap-this.ammo[w]);this.reload=-1;this.emit('chamber')
      }
    }else if((this.tap||this.trigger&&!g.semi)&&this.draw>.86&&this.fireAge>=g.interval){
      if(!this.ammo[w]){
        if(this.tap){this.emit('empty');this.flashInfo=2}
      }else{
        this.inspect=0;this.ammo[w]--;this.fireAge=max(0,min(dt*.98,this.fireAge-g.interval))
        this.attack()
        if(w==='shotgun')for(let i=1;i<=6;i++)this.attack(i)
        this.catchBrass(w)
        this.recoil+=g.kick*(1-this.aim*.26)
        this.sideKick+=(Math.random()-.5)*g.kick
        if(!this.ammo[w])this.flashInfo=3
      }
    }
    this.tap=false
  }
  // ---- Weather, warmth and wear ----
  stoveOf(b){return b?.stove?.x!==undefined?b.stove:b?.cabin?cabinRooms[b.cabin-1]?.stove:null}
  // The lit stove of the room around the player, wherever its pipe stands.
  get cabinStove(){
    const b=this.home(),fire=b&&this.stoves.get(b.id)
    if(!fire?.lit)return null
    const at=this.stoveOf(b)??b
    return {lit:true,x:at.x,y:b.y+.6,z:at.z}
  }
  // Metres to the nearest thing burning on this floor.
  hearthGap(){
    let gap=Infinity
    const check=f=>{if(f&&abs((f.y??this.y-1.5)-this.y+1)<2.4)gap=min(gap,hypot(f.x-this.x,f.z-this.z))}
    check(this.cabinStove)
    for(const c of camps)check(c.fire)
    for(const f of this.build?.activeEmitters?.().fires??[])check(f)
    return gap
  }
  // What the crafting sheet asks before it lets anything be cooked or mended.
  craftContext(){
    const home=this.home(),{crossroadsGarage:g}=LANDMARKS
    return {
      nearFire:!!this.cabinStove||this.hearthGap()<3||!!this.build?.nearFire?.(),
      nearWorkbench:!!(home?.cabin||home?.workbench||this.build?.nearWorkbench?.()||hypot(g.x-this.x,g.z-this.z)<11),
      snowCover:snowCover(this.x,this.z)
    }
  }
  exposure(effort=exertion(this)){
    const home=this.home(),gap=this.hearthGap()
    const roof=!!home||this.space.ceiling?.(this.x,this.z,this.y)<this.y+7||!!this.build?.nearShelter?.()||
      this.mineDepth>.25
    return {weather:this.weather,snowCover:snowCover(this.x,this.z),indoors:roof,vehicle:!!this.vehicle,
      swimming:this.swimming,effort,heat:max(this.cabinStove?.75:0,clamp(1.3-gap/4.6),this.torchLit?torchHeat:0)}
  }
  // Only in the survival valley. Hunger takes days to kill here, the cold a
  // few minutes, and nobody can sprint for ever.
  endure(dt,effort){
    const c=this.condition
    if(!this.hunger||!this.hydration){
      this._starve+=dt
      if(this._starve>=12){this._starve=0;this.wound(3,'exhausted')}
    }else this._starve=0
    const spent=max(this.sprint,this.swimSprint)>.45
    this.stamina=clamp(this.stamina+dt*(spent?-1/sprintTime:c.staminaRecovery/14),0,c.staminaMax)
    if(!this.stamina)this.winded=true
    else if(this.stamina>.22)this.winded=false
    this._bodyBank+=dt
    if(this._bodyBank<.1)return
    const step=this._bodyBank
    this._bodyBank=0
    const hurt=this.survival.step(step,this.exposure(effort))
    survivalModifiers(this.survival,c)
    if(hurt)this.wound(hurt,'cold')
  }
  // Tired arms wander and cold ones tremble. The view moves with them, so a
  // shot still goes where the sights are.
  waver(dt){
    const {aimSway,shiver}=this.condition,k=dt*aimSway*max(this.aim,this.pull),t=this.time
    this.yaw+=k*(.034*cos(t*1.31)+.09*shiver*cos(t*19))
    this.pitch=clamp(this.pitch+k*(.029*cos(t*1.93+1)+.08*shiver*sin(t*23)),-1.515,1.52)
  }
  // Fires burn down, saws run and fuses fizzle whether anyone is looking or
  // not. Alone this follows the player, in a squad the shared clock.
  tendValley(dt){
    if(this.activeFlares.length)this.burnFlares(dt)
    this._valleyBank+=dt
    if(this._valleyBank<.2)return
    const step=this._valleyBank,w=this.worldContent,host=!this.team||this.team.host
    this._valleyBank=0
    for(const fire of this.stoves.values())if(fire.lit){
      fire.fuel=max(0,fire.fuel-step)
      if(!fire.fuel)fire.lit=false
    }
    if(this.arrows.length)this.arrows=this.arrows.filter(a=>this.time-a.at<.6)
    if(w&&host){
      w.step(step,{time:this.time,rain:this.weather?.rain??0,players:this.team?.eyes()??[this],
        clear:(x,z)=>!this.space.near(x,z)?.length})
      for(const n of w.projects.noises())this.noise('sawmill',n.x,n.z,{key:n.id,by:null})
    }else w?.projects.step(step)
    if(this.phase!=='ground'&&!this.vehicle||this.down)return
    this.checkWorn()
    this._minuteBank+=step
    if(this._minuteBank<1)return
    this._minuteBank=0
    this.takeStock()
  }
  // Once a second: what is in the pack, what has gone off and what the radio
  // has to say.
  takeStock(){
    const held=new Set()
    for(const c of this.bag.cells)if(c)held.add(c.id)
    this.learn(held)
    if(this.hard&&!this.sleeping){
      const snow=snowCover(this.x,this.z),stores=[{key:'bag',store:this.bag,snowCover:snow}]
      const b=this.storage(),box=this.locker()
      if(box&&!box.container&&(!this.team||this.team.host||this.packOpen))stores.push({key:'stash:'+b.id,store:box.store,snowCover:snow})
      const gone=this.survival.spoil(this.time,stores)
      if(gone.length)this.tell('Spoiled   ·   '+gone.map(g=>nameOf(g.id)+' × '+g.count).join(', '),3)
      this.listen()
    }
    if(this.sketched.length&&this.time>=this.messageEnd&&!this.paper.active&&!this.openContainer){
      const names=this.sketched.splice(0).map(id=>recipeById.get(id).name)
      this.tell('New recipe sketched in ['+named('axe')+']: '+names.slice(0,3).join(', ')+(names.length>3?' and '+(names.length-3)+' more':''),3.6)
      this.emit('pencilMark')
    }
  }
  // A stick is enough to think of a bow in a survival run, where the first
  // days depend on one. Classic runs still learn it from cord and feathers.
  learn(ids){
    this.sketched.push(...this.survival.discover(this.hard?ids:(typeof ids==='string'?[ids]:[...ids]).filter(id=>id!=='stick')))
  }
  unlockRecipe(id){
    if(!recipeById.has(id)||this.survival.discovered.has(id))return
    this.survival.discovered.add(id);this.sketched.push(id)
  }
  // What the infected can hear. In a classic run they only care for flares,
  // so a guest need not trouble the host with the rest.
  noise(kind,x=this.x,z=this.z,options={}){
    if(this.team&&!this.team.host){
      if(!this.hard&&kind!=='flare')return
      const {key,duration,scale}=options
      this.team.world?.('noise',0,{kind,x,z,key,duration,scale})
    }else this.ecology?.emitNoise(kind,x,z,{by:this,weather:this.weather,...options})
  }

  // The horn draws them off a teammate as well as onto the car.
  honk(){
    if(!this.vehicle||this.seat>0||!this.vehicle.honk?.())return false
    this.noise('carHorn')
    return true
  }

  // ---- Radio, notes and the pencil ----
  get relays(){return Object.values(this.worldContent?.projects.outpostRelays.relays??{})}
  switchRadio(){
    const on=this.survival.radioOn=!this.survival.radioOn
    this.emit('arrange')
    this.tell(on?this.radioReport():'Radio off',on?8:1.3)
  }
  // Speaks up once for each pack on the move and once for each front.
  listen(){
    const {survival,ecology:eco}=this,p=this.worldContent?.projects
    if(survival.radioOn&&!this.bag.count('radio'))survival.radioOn=false
    const heard=eco?.radioWarning?.(this,{radio:survival.radioOn,relays:this.relays})
    if(heard){
      const {number}=eco.activeMigration(this)
      if(number!==this.toldPack){this.toldPack=number;this.tell('Radio   ·   '+heard.text,9);return}
    }
    if(!survival.radioOn||!p||this.time-this.toldStorm<400||this.time<this.messageEnd)return
    const t=p.stormWarning(this.time,this.weatherSeed??1,this.x,this.z)
    if(t!==null){this.toldStorm=this.time;this.tell('Radio   ·   Heavy rain in about '+max(1,Math.round(t/60))+' min.',6)}
  }
  // Everything a set can pick up from here, most pressing first.
  radioReport(){
    const lines=[],{ecology:eco}=this,w=this.worldContent,degrees=n=>String(Math.round(n)%360).padStart(3,'0')
    const pack=this.hard?eco?.activeMigration(this):null,warned=pack&&eco.radioWarning(this,{radio:true,relays:this.relays})
    if(warned)lines.push(warned.text)
    else if(pack?.phase==='transit')lines.push('Large group on '+pack.via+', bearing '+degrees(pack.bearingDeg)+', '+Math.round(pack.distance/10)*10+' m.')
    if(w){
      const t=w.projects.stormWarning(this.time,this.weatherSeed??1,this.x,this.z),{bearings,fix}=w.projects.beaconFix()
      if(t!==null)lines.push('Heavy rain in about '+max(1,Math.round(t/60))+' min.')
      if(fix)lines.push('ELT beacon near '+gridSquare(fix.x,fix.z)+'.')
      else if(bearings.length)lines.push('ELT beacon, bearing '+degrees(bearings[0].bearing)+' from '+bearings[0].relay+'.')
      const pod=w.replenish.pods.filter(p=>!p.opened).at(-1)
      if(pod)lines.push('Supply beacon '+pod.beacon.code+' in '+pod.beacon.grid+'.')
    }
    return 'Radio   ·   '+(lines.join(' ')||'Only static.')
  }
  collectNotes(){
    this.notePage.activeNote=null
    this.notePage.collection.length=0
    if(this.hard)this.notePage.collection.push(DROP_BRIEFING)
    for(const id of this.survival.notesRead){const n=readNote(id);if(n)this.notePage.collection.push(n)}
  }
  openNote(note=this.notePage.collection.at(-1)){
    if(typeof note==='string')note=this.hard&&note===DROP_BRIEFING.id?DROP_BRIEFING:readNote(note)
    if(!note){this.tell('No notes yet');return false}
    if(note.id!==DROP_BRIEFING.id)this.survival.readNote(note.id)
    this.notePage.openNote(note)
    return true
  }
  // The journal in both hands, at the newest page, or folded away again.
  toggleNotes(){
    const {notePage:page}=this,newest=page.collection.at(-1)
    if(!newest){this.tell('No field notes collected yet');return false}
    // While it is still on its way down the same page comes back up.
    if(!page.visible)page.activeNote=newest
    this.paper.toggle(page)
    return true
  }
  // A teammate found a page. It goes in this journal as well.
  shareNotes(ids){
    for(const id of ids){
      const note=readNote(id)
      if(!note||!this.survival.readNote(id))continue
      this.notePage.collection.push(note)
      for(const r of note.unlocksRecipes??[])this.unlockRecipe(r)
      this.tell('Shared note   ·   '+note.title,3)
    }
  }
  peer(){
    if(this.binocularsActive){this.binocularsActive=false;return true}
    if(this.phase!=='ground'||this.swimming||this.ladder||this.down||this.logs)return false
    if(!this.bag.count('binoculars'))return false
    this.binocularsActive=true;this.pull=0;this.trigger=this.ads=this.tap=this.stab=false
    return true
  }
  // Whatever stands nearest to the middle of the glass goes on the map, as
  // long as no hill is in the way.
  spot(){
    const fx=-sin(this.yaw)*cos(this.pitch),fz=-cos(this.yaw)*cos(this.pitch),fy=sin(this.pitch)
    let best=null,score=.991
    const look=(x,z,h,range,mark)=>{
      const dx=x-this.x,dz=z-this.z,d=hypot(dx,dz)
      if(d<18||d>range)return
      const y=this.land.height(x,z)+h-this.y,dot=(dx*fx+dz*fz+y*fy)/hypot(d,y)
      if(dot<=score)return
      for(let i=1;i<28;i++){
        const t=i/28
        if(this.land.height(this.x+dx*t,this.z+dz*t)>this.y+y*t+1.5)return
      }
      best=mark;score=dot
    }
    for(const [kind,p] of Object.entries(LANDMARKS))if(Number.isFinite(p.x))
      look(p.x,p.z,kind==='lookoutTower'?14:4,900,{x:p.x,z:p.z,label:p.name,kind:'landmark'})
    for(const [i,p] of posts.entries())look(p.x,p.z,5,900,{x:p.x,z:p.z,label:'Outpost '+['E4','C7','H6'][i],kind:'relay'})
    for(const p of this.worldContent?.replenish.pods??[])look(p.x,p.z,4,700,{x:p.x,z:p.z,label:'Supply pod',kind:'container'})
    for(const a of this.wildlife?.actors??[])if(a.alive&&a.deer)look(a.x,a.z,.9,420,{x:a.x,z:a.z,label:'Deer herd',kind:'herd'})
    const pack=this.ecology?.activeMigration?.(this)
    if(pack)look(pack.x,pack.z,1.4,600,{x:pack.x,z:pack.z,label:'Migration, '+hourMark(this.time),kind:'migration'})
    if(!best){this.tell('Nothing worth marking',1.3);return null}
    const near=this.survival.mapMarks.find(m=>m.label===best.label&&hypot(m.x-best.x,m.z-best.z)<60)
    if(near){this.tell(best.label+'   ·   Already marked',1.6);return near}
    const mark=this.survival.mark(best)
    if(!mark){this.tell('No room left on the map');return null}
    this.emit('pencilMark')
    this.tell('Marked   ·   '+best.label+'   ·   '+compassPoint(bearingTo(this,best)),2.4)
    return mark
  }

  // ---- Bow and flares ----
  readyBow(){
    if(this.phase!=='ground'||this.vehicle||this.ladder||this.down||this.swimming||this.swimBlend>.08||this.mapOpen||this.mapProgress>0)return false
    if(this.logs){this.tell('Put down the logs first');return false}
    if(!this.bag.count('bow')){this.tell('No bow');return false}
    if(this.build)this.build.active=false
    this.drawWeapon('knife')
    this.bowOut=true
    this.tell('Hunting bow   ·   '+this.bag.count('arrow')+' arrows')
    return true
  }
  // Hold to draw and let go to loose. A tap draws all the way as well.
  handleBow(dt){
    if(this.stab&&this.pull){
      // A held fire button must not start another draw on the cancel tick.
      this.pull=0;this.tap=this.trigger=false
      this.emit('bowCancel')
    }
    this.stab=this.strike=false
    if((this.tap||this.trigger)&&!this.pull&&this.draw>.86&&this.fireAge>.35){
      if(!this.bag.count('arrow')){
        if(this.tap){this.emit('empty');this.tell('No arrows')}
        return
      }
      this.pull=1e-6;this.inspect=this.glance=0
      this.emit('bowDraw')
    }
    if(!this.pull)return
    this.pull=min(1,this.pull+dt/bowPull)
    if(this.pull===1&&!this.trigger)this.loose()
  }
  loose(){
    this.pull=0;this.fireAge=0
    if(this.bag.remove('arrow',1))return null
    const sight=this.sightline?.(),{x,y,z}=sight?.origin??this,from={x,y,z}
    const a=sight?.axis??{x:-sin(this.yaw)*cos(this.pitch),y:sin(this.pitch),z:-cos(this.yaw)*cos(this.pitch)},axis={x:a.x,y:a.y,z:a.z}
    const wall=this.ballistics?this.ballistics(from,axis):this.space.trace(this.land,from,axis)
    const limit=min(bowRange,wall?.distance??bowRange)
    let hit=this.infected?.trace(from,axis,limit)
    hit=this.wildlife?.trace(from,axis,hit?.distance??limit)??hit
    this.emit('bowRelease')
    this.noise('bowShot');this.wildlife?.noise(x,z,10)
    this.recoil+=.011
    const end=hit??(wall&&wall.distance<=bowRange?wall:{x:x+axis.x*bowRange,y:y+axis.y*bowRange,z:z+axis.z*bowRange,surface:'soil'})
    this.arrows.push({x,y,z,to:{x:end.x,y:end.y,z:end.z},at:this.time})
    if(hit){
      hit.weapon='bow'
      if(hit.object?.wild)this.shootGame(hit)
      else if(this.infected.damage(hit,hit.head?999:bowDamage))this.recount()
    }
    if(hit||wall&&wall.distance<=bowRange)this.emit('arrowHit',end)
    // Soft ground and bodies give it back. Stone and steel sometimes do not.
    const floor=this.land.height(end.x,end.z)
    if(floor<-.1||!hit&&(end.surface==='metal'||end.surface==='stone')&&Math.random()<.3)return hit
    // Pull the shaft just clear of the wall or body it struck.
    const back=hit?.1:.16,at={x:end.x-axis.x*back,z:end.z-axis.z*back}
    this.supplies?.leave?.({x:at.x,y:floorAt(this.land,at.x,at.z,end.y),z:at.z},{id:'arrow',count:1},atan2(-axis.x,-axis.z),this.time)
    return hit
  }
  // The host settles what was killed. It only knows guns by name.
  shootGame(hit){
    const a=hit.object,plain=p=>p&&{x:p.x,y:p.y,z:p.z}
    if(this.team&&!this.team.host)this.team.world?.('game',a.id,{life:a.life,x:hit.x,y:hit.y,z:hit.z,normal:plain(hit.normal),direction:plain(hit.direction)})
    else this.wildlife.damage(hit,999)
  }
  throwFlare(place){
    if(this.phase!=='ground'||this.swimming||this.vehicle||this.down||this.ladder||!this.bag.count('flare')){
      if(!this.bag.count('flare'))this.tell('No flares')
      return false
    }
    const cell=this.bag.cells[place]
    if(cell?.id==='flare'){
      if(!--cell.count)this.bag.cells[place]=null
      this.bag.trim()
    }else this.bag.remove('flare',1)
    const up=clamp(this.pitch+.32,-1.2,1.3),v=13.5
    const f={id:(this.team?.me??0)+'.'+(++this._flares)+'.'+floor(this.time*10),x:this.x-sin(this.yaw)*.5,y:this.y-.12,z:this.z-cos(this.yaw)*.5,
      vx:this.vx-sin(this.yaw)*cos(up)*v,vy:sin(up)*v,vz:this.vz-cos(this.yaw)*cos(up)*v,left:flareTime}
    this.launch(f)
    if(this.team&&!this.team.host)this.team.world?.('flare',0,f)
    return true
  }
  launch(f){
    if(this.activeFlares.some(o=>o.id===f.id))return
    this.activeFlares.push({...f,spin:0})
    this.emit('flareStrike',f)
  }
  burnFlares(dt){
    for(const f of this.activeFlares){
      f.left-=dt
      if(!f.vx&&!f.vz&&!f.vy)continue
      f.vy-=9.81*dt;f.spin+=dt*9
      const x=f.x+f.vx*dt,z=f.z+f.vz*dt
      const wall=(this.space.near(x,z)??[]).some(o=>!o.roofOnly&&f.y>o.y&&f.y<o.y+o.h&&
        (o.halfX?abs(x-o.x)<o.halfX&&abs(z-o.z)<o.halfZ:hypot(x-o.x,z-o.z)<o.r))
      if(wall){f.vx*=-.2;f.vz*=-.2}
      else{f.x=x;f.z=z}
      f.y+=f.vy*dt
      const ground=max(0,floorAt(this.land,f.x,f.z,f.y))+.03
      if(f.y<=ground){
        f.y=ground
        if(abs(f.vy)<1.2){f.vx=f.vy=f.vz=0}
        else{f.vy*=-.28;f.vx*=.45;f.vz*=.45}
      }
    }
    if(this.activeFlares.some(f=>f.left<=0))this.activeFlares=this.activeFlares.filter(f=>f.left>0)
    // The lure moves with the flame until it has come to rest.
    this._flareBank+=dt
    if(this._flareBank<.2)return
    this._flareBank=0
    if(this.team&&!this.team.host)return
    for(const f of this.activeFlares)this.ecology?.emitNoise('flare',f.x,f.z,{key:'flare:'+f.id,duration:f.left,weather:this.weather})
  }

  // ---- Jobs that take both hands ----
  begin(job){
    Object.assign(job,{time:0,x:this.x,z:this.z,yaw:this.yaw,health:this.health})
    this.trigger=this.ads=this.tap=this.stab=false
    this.glance=this.pull=0
    if(job.container)this.searchState=job
    else this.chore=job
    return true
  }
  // Walking off, turning away or taking a hit gives it up.
  workHands(dt){
    const job=this.searchState??this.chore
    if(!job)return
    if(hypot(this.x-job.x,this.z-job.z)>.45||abs(wrap(this.yaw-job.yaw))>1.1||this.health<job.health||this.hurt>.9||
      this.trigger||this.ads||!this.grounded||this.swimming||this.packOpen||this.mapOpen){
      this.searchState=this.chore=null;return
    }
    job.health=this.health
    job.time+=dt
    if(job.time+1e-9<job.duration)return
    this.searchState=this.chore=null
    job.done()
  }
  cast(){
    if(!this.bag.count('fishingRod')){this.tell('No fishing rod');return false}
    const water=this.waterAhead()
    if(!water){this.tell('Cast from the pier, the shore or the bank of Mill Creek');return false}
    this.fishingState={x:this.x,z:this.z,yaw:this.yaw,time:0,bite:4+2*Math.random(),at:water}
    this.emit('arrange')
    return true
  }
  fish(dt){
    const f=this.fishingState
    if(hypot(this.x-f.x,this.z-f.z)>.6||abs(wrap(this.yaw-f.yaw))>1.2||this.trigger||this.ads||!this.grounded||
      this.swimming||this.packOpen||this.mapOpen||this.build?.active){this.fishingState=null;return}
    if((f.time+=dt)<f.bite)return
    this.fishingState=null
    this.emit('waterPour',f.at)
    this.pocket({id:'fish',count:1})
  }
  // Deep enough to fish in front of the feet: the sea, or the creek.
  waterAhead(){
    for(const d of [1.2,2.2,3.4,5,7]){
      const x=this.x-sin(this.yaw)*d,z=this.z-cos(this.yaw)*d
      if(this.land.height(x,z)<-.35)return {x,y:0,z,kind:'salt'}
      if(d<5.1&&waterSourceAt(this.land,x,z)==='creek'&&!SPRINGS.some(p=>hypot(p.x-x,p.z-z)<p.r+3))return {x,y:this.land.height(x,z),z,kind:'creek'}
    }
    return null
  }

  // ---- What E does out in the valley ----
  // The prompt and the key both read this, so they cannot disagree. `use` is
  // missing where there is only something to say, `alt` answers to Shift.
  worldFocus(){
    if(!this.grounded||this.phase!=='ground'||this.down||this.vehicle||this.ladder||this.swimming||this.swimBlend>.08||this.mapProgress>0||
      this.mapOpen||this.packOpen||this.build?.active||this.sleeping||this.transit||this.tending!==null||this.skinning)return null
    const fx=-sin(this.yaw)*cos(this.pitch),fz=-cos(this.yaw)*cos(this.pitch),fy=sin(this.pitch),w=this.worldContent
    let best=null,score=Infinity,spot=null
    const middle=(x,y,z)=>{
      const dx=x-this.x,dy=y-this.y,dz=z-this.z
      return (dx*fx+dy*fy+dz*fz)/(hypot(dx,dy,dz)||1)
    }
    // The same measure as for loot, so the nearer of the two wins.
    const rank=(x,y,z,reach)=>{
      const flat=hypot(x-this.x,z-this.z),d=hypot(flat,y-this.y),dot=middle(x,y,z)
      if(flat>reach||abs(y-this.y+.9)>1.9)return Infinity
      return dot<.4&&d>1.15?Infinity:d+(1-dot)*3.9
    }
    const offer=(x,y,z,reach,make)=>{
      y??=this.y-.7
      const r=rank(x,y,z,reach)
      if(r<score){score=r;best=make;spot={x,y,z}}
    }
    let empty=null
    if(w){
      // Look a little ahead first, so two drawers side by side can be told apart.
      for(const ahead of [.95,0]){
        const box=w.near(this.x-sin(this.yaw)*ahead,this.z-cos(this.yaw)*ahead,ahead?1.5:2.2,this.y)
        if(!box)continue
        if(!box.item&&isDepleted(box)){empty??=box;continue}
        offer(box.x,box.y,box.z,2.3,()=>this.boxFocus(box))
        break
      }
      const {projects:p}=w
      offer(p.cedarMill.x,null,p.cedarMill.z,3.3,()=>this.millFocus())
      offer(p.crossroadsPump.x,null,p.crossroadsPump.z,3,()=>this.pumpFocus())
      for(const r of Object.values(p.outpostRelays.relays))offer(r.x,null,r.z,2.3,()=>this.relayFocus(r))
      if(!p.site07Bunker.restored)offer(p.site07Bunker.x,null,p.site07Bunker.z,4.2,()=>this.repairFocus('site07Bunker',p.site07Bunker))
      for(const [id,[x,z]] of Object.entries(LANDMARKS.skiffLandings))offer(x,null,z,4,()=>this.skiffFocus(id))
    }
    for(const route of Object.values(LANDMARKS.climbingRoutes))
      for(const end of ['bottom','top'])offer(...[route[end][0],null,route[end][1]],2.6,()=>this.climbFocus(route,end))
    const home=this.home(),stove=home&&this.stoveOf(home)
    if(stove)offer(stove.x,home.y+.7,stove.z,2.1,()=>this.stoveFocus(home))
    const bed=home&&(home.bed??(home.cabin?cabinRooms[home.cabin-1]?.bed:null))
    if(bed)offer(bed.x,home.y+.5,bed.z,2,()=>this.bedFocus(this.base===home))
    for(const c of camps)offer(c.cot.x,null,c.cot.z,1.9,()=>this.bedFocus(true))
    for(const n of this.snares)offer(n.x,n.y+.2,n.z,2.1,()=>this.snareFocus(n))
    const loot=this.supplies?.focus?.(this)
    if(loot){
      // Something on a cabinet and the drawer below it are the same distance
      // away. Take what is being looked at, or a gun left on top would keep
      // the drawer shut for good.
      const shared=loot.item&&spot&&hypot(loot.x-spot.x,loot.z-spot.z)<.9
      if(shared?middle(loot.x,loot.y,loot.z)>middle(spot.x,spot.y,spot.z):rank(loot.x,loot.y,loot.z,2.6)<score)return null
    }
    if(best){const f=best();if(f)return f}
    if(loot||this.logs||this.fleet?.nearest?.(this)||this.harvest?.prompt?.()||this.build?.focus?.())return null
    return this.waterFocus(home)??(empty?this.boxFocus(empty):null)
  }
  // An unopened box is searched, an open one is emptied a piece at a time.
  boxFocus(box){
    if(box.item)return {kind:'pickup',container:box,prompt:kbd('use')+'Take '+this.itemText(box.item),use:()=>this.act('pickup',box.id)}
    const title=box.name+(box.place&&box.place!==box.name?'   ·   '+box.place:'')
    if(!box.opened){
      const lock=LOCKS[box.lock]
      if(box.sealed)return {kind:'container',container:box,prompt:title+sep+'The blast door is shut'}
      if(lock&&!this.bag.count(lock.tool))return {kind:'container',container:box,prompt:title+sep+lock.message,use:()=>this.tell(lock.message)}
      const verb=!lock?'Search':box.lock==='chain'?'Cut the chain':box.lock==='padlock'?'Cut the padlock':box.lock==='buried'?'Dig up':'Clear the snow'
      return {kind:'container',container:box,prompt:kbd('use')+verb+sep+title,use:()=>this.search(box)}
    }
    const n=box.items.length
    return {kind:'container',container:box,prompt:kbd('use')+'Look inside'+sep+box.name+sep+
      (n?n+(n===1?' item':' items')+sep+kbd('sprint','use')+'Take all':'Empty'),
      use:()=>this.openPack||!n?this.inspectBox(box):this.takeFrom(box,0),alt:n?()=>this.takeAll(box):null}
  }
  itemText({id,count=1}){return guns[id]?guns[id].name+'  ·  '+count+' loaded':nameOf(id)+(count>1?' × '+count:'')}
  roomFor({id,count=1}){return guns[id]||backpacks[id]?count||1:min(count,this.lootRoom().room(id))}
  crate(id){
    const w=this.worldContent
    return w?.containers.get(id)??w?.replenish.flotsam.find(f=>f.id===id)??w?.replenish.pods.find(f=>f.id===id)??null
  }
  search(box){
    const look=startSearch(box,this)
    if(!look.ok){this.tell(look.message);return false}
    const lock=!box.opened&&LOCKS[box.lock]
    this.noise('containerSearch',box.x,box.z,{scale:max(1,(lock?.noise??look.noise)/10)})
    return this.begin({container:box,duration:look.duration+(lock?.8:0),label:lock?lock.tool==='boltcutters'?'Cutting':'Digging':'Searching',
      done:()=>this.act('open',box.id,{tools:lock?[lock.tool]:[],inspect:true})})
  }
  // Reserve space for goods already claimed but still on the wire. Otherwise
  // Take All can promise the same last pocket to several different stacks.
  lootRoom(){
    if(!this.pendingLoot.size)return this.bag
    const bag=createStore(this.bag.size)
    bag.load(this.bag.save())
    for(const {item,count,target} of this.pendingLoot)if(goods[item]){
      if(target.bag!=null&&!bag.cells[target.bag])bag.cells[target.bag]={id:item,count}
      else bag.add(item,count)
    }
    return bag
  }
  moveGoods(stash,bag,taking,amount=Infinity){
    const box=this.openContainer,store=this.locker().store
    if([stash,bag].some(i=>i!=null&&(!Number.isInteger(i)||i<0))||stash!=null&&stash>=store.size||bag!=null&&bag>=this.bag.cells.length)return false
    const found=store.cells[stash],held=this.bag.cells[bag],source=taking?found:held
    if(!source||!(amount>=1))return false
    if(backpacks[source.id])return this.takeFrom(box,box.items.findIndex(c=>c.id===source.id))
    const target={stash,bag},same=held&&held.id===found?.id
    let want=found,give=held&&{id:held.id,count:held.count}
    if(taking){
      if(same)give=null
      const room=bag==null?this.roomFor(source):goods[source.id].stack-(same?held.count:0)
      const count=min(room,source.count,floor(amount))
      if(count<=0)return this.full()
      if(give&&count<found.count)return false
      want={id:source.id,count}
    }else{
      if(same)want=null
      const count=min(source.count,floor(amount))
      if(want&&(backpacks[want.id]||count<held.count||want.count>goods[want.id].stack))return false
      give={id:source.id,count}
    }
    return this.trade(box,want,target,give)
  }
  // A swap is one order. The old item is held against that order until the
  // host confirms both halves, or comes back to its original slot on refusal.
  trade(box,want,target,give){
    if(!box?.opened||box.item||hypot(box.x-this.x,box.z-this.z)>3.4)return false
    const index=want?box.items.findIndex(c=>c.id===want.id&&(!guns[c.id]||c.count===want.count)):-1
    if(want&&index<0)return false
    for(const order of this.pendingLoot){
      if(target.gun!=null&&(order.target.gun===target.gun||want&&order.item===want.id)||
        target.bag!=null&&order.target.bag===target.bag||target.worn&&order.target.worn)return false
    }
    return this.act(want?'take':'return',box.id,{index,item:want?.id,count:want?.count,target,give})
  }
  leavePack(stash){
    if(!this.openContainer||!this.worn||this.locker().store.cells[stash])return false
    if(this.bag.cells.slice(pockets).some(Boolean)){this.tell('Empty the backpack first');return false}
    return this.trade(this.openContainer,null,{worn:true,stash},{id:this.worn,count:1})
  }
  takeFrom(box,index,amount=Infinity,all=false){
    const item=box.items[index]
    if(!item)return false
    const {id}=item
    if(guns[id]){
      let gun=this.slotFor(id)
      if(all){
        if(this.slots.includes(id))return false
        gun=(guns[id].pistol?[2]:[0,1]).find(i=>!this.slots[i]&&![...this.pendingLoot].some(o=>o.target.gun===i))
        if(gun==null)return false
      }
      const old=this.slots[gun]
      return this.trade(box,item,{gun},old&&{id:old,count:this.ammo[old]})
    }
    if(backpacks[id]){
      if(this.worn===id||all&&this.worn)return false
      if(this.bag.cells.slice(pockets+backpacks[id].cells).some(Boolean)){this.tell('Empty the extra pockets first');return false}
      return this.trade(box,{id,count:1},{worn:true},this.worn&&{id:this.worn,count:1})
    }
    const count=min(this.roomFor(item),amount)
    if(!count)return all?false:this.full()
    return this.trade(box,{id,count},{})
  }
  takeAll(box){
    // A quick sweep never trades away equipment or drops overflow at our feet.
    const list=box.items.slice().sort((a,b)=>+!!backpacks[b.id]-+!!backpacks[a.id])
    let k=0
    for(const item of list){
      if(this.takeFrom(box,box.items.indexOf(item),Infinity,true))k++
    }
    return !!k||(list.length?this.full():false)
  }
  // Counting what is on hand towards a list of needs, as an offer to act().
  onHand(need){
    const have={}
    for(const [id,n] of Object.entries(need??{})){
      const k=min(n,id==='fuel'?this.fuelLitres():this.bag.count(id))
      if(k>.01)have[id]=k
    }
    return have
  }
  repairFocus(id,job,relay){
    const need=this.worldContent.projects.missing(id,{relay}),have=this.onHand(need)
    const force=job.force&&this.bag.count(job.force)>0,ready=force||Object.keys(have).length
    const prompt=(ready?kbd('use')+(force?'Cut the chain':'Repair'):'Needs '+needText(need))+sep+job.name+(ready&&!force?sep+'Needs '+needText(need):'')
    return {kind:'project',project:id,prompt,use:()=>{
      if(!ready){this.tell(job.name+' needs '+needText(need),3);return}
      this.emit(force?'cutLock':'wrenchRepair',{x:job.x,y:this.y-.8,z:job.z});this.noise('containerSearch',job.x,job.z,{scale:1.6})
      this.begin({label:force?'Cutting':'Repairing',duration:2.4,done:()=>this.act('restore',id,{relay,tools:force?[job.force]:[]},force?{}:have)})
    }}
  }
  // The first thing on the list answers to E and the second to Shift and E.
  menu(kind,title,list,more){
    const [first,second]=list
    return {kind,prompt:(first?kbd('use')+first[0]+sep:'')+(second?kbd('sprint','use')+second[0]+sep:'')+title,use:first?.[1],alt:second?.[1],...more}
  }
  millFocus(){
    const {cedarMill:m}=this.worldContent.projects
    if(!m.restored)return this.repairFocus('cedarMill',m)
    const list=[],logs=min(this.logs+this.bag.count('log'),milling.bed-m.logs),room=min(m.planks,this.bag.room('wood')),fuel=this.fuelLitres()
    const run=[m.active?'Stop the saw':'Start the saw',()=>this.act('mill',0,{on:!m.active})]
    if(logs>0)list.push(['Load '+(logs>1?logs+' logs':'log'),()=>this.act('logs',0,{},{log:logs})])
    if(room>0)list.push(['Take '+room+' planks',()=>this.act('planks',0,{count:room})])
    if(fuel>0&&m.fuel<milling.tank*.4)list.push(['Refuel',()=>this.act('refuel','cedarMill',{},{fuel:milling.tank-m.fuel})])
    if(!m.active&&m.logs&&m.fuel>0&&!logs)list.unshift(run)
    else list.splice(1,0,run)
    return this.menu('project',m.name+sep+floor(m.fuel)+' L'+(m.logs?sep+m.logs+' logs on the bed':'')+(m.planks?sep+m.planks+' planks':''),list,{project:'cedarMill'})
  }
  carNear(reach=7.5){
    let best=null
    for(const [index,car] of (this.fleet?.cars??[]).entries()){
      const d=hypot(car.x-this.x,car.z-this.z)
      if(d<reach&&abs(car.speed)<.3){reach=d;best={car,index}}
    }
    return best
  }
  carRoom(car){return car?.fuel===undefined?0:max(0,1-car.fuel)*(car.fuelCap??50)}
  pumpFocus(){
    const {crossroadsPump:p}=this.worldContent.projects,list=[]
    if(!p.restored)return this.repairFocus('crossroadsPump',p)
    const near=this.carNear(),wants=near?this.carRoom(near.car):0,can=fuelRoom(this.bag)
    if(p.tank>0){
      if(wants>.5)list.push(['Fill '+near.car.name,()=>this.act('pump',0,{litres:wants,car:near.index})])
      if(can>.05)list.push(['Fill fuel can',()=>this.act('pump',0,{litres:can})])
    }
    return this.menu('project',p.name+sep+(p.tank>0?floor(p.tank)+' L left':'The tank is dry'),list,{project:'crossroadsPump'})
  }
  // Pour what is carried into the nearest vehicle.
  fuelCar(){
    const near=this.carNear(4.4),room=near?this.carRoom(near.car):0,have=this.fuelLitres()
    if(!near||!(room>.05)||!(have>0)){this.tell(!have?'The can is empty':near?'The tank is full':'Stand beside a vehicle to refuel it');return false}
    return this.act('car',near.index,{what:'fuel'},{fuel:min(room,have)})
  }
  // E at a workbench. Nothing in the pack wears out, but a car parked beside
  // the bench does. False when there is nothing to mend or nothing to mend it
  // with, and then the bench opens the crafting guide instead.
  repairTools(){
    let worst=null
    for(const [index,car] of (this.fleet?.cars??[]).entries())
      if(car.health<(worst?.car.health??.95)&&abs(car.speed)<.3&&hypot(car.x-this.x,car.z-this.z)<5.5)worst={car,index}
    if(!worst)return false
    const {car,index}=worst
    if(this.bag.count('parts'))return this.act('car',index,{what:'repair'},{parts:1})
    this.tell(car.name+'   ·   Condition '+Math.round(car.health*100)+'%   ·   Needs spare parts',3)
    return false
  }
  relayFocus(r){
    if(!r.restored)return this.repairFocus('outpostRelays',r,r.id)
    return this.menu('project',r.name+sep+'On the air',[['Listen',()=>this.tell(this.radioReport(),8)]],{project:'outpostRelays'})
  }
  skiffFocus(here){
    const {marinaSkiff:k}=this.worldContent.projects
    if(!k.restored)return here==='pier7'?this.repairFocus('marinaSkiff',k):null
    if(k.at!==here)return {kind:'project',project:'marinaSkiff',prompt:'The skiff is at '+landingNames[k.at]}
    const list=Object.keys(landingNames).filter(id=>id!==here).map(to=>{
      const {litres}=skiffRoute(here,to)
      return k.fuel>=litres?['Sail to '+landingNames[to],()=>this.act('sail',to)]:null
    }).filter(Boolean)
    if(this.fuelLitres()>0&&k.fuel<(list.length<2?skiffRate.tank:8))list.unshift(['Refuel',()=>this.act('refuel','marinaSkiff',{},{fuel:skiffRate.tank-k.fuel})])
    return this.menu('project',k.name+sep+floor(k.fuel)+' L',list,{project:'marinaSkiff'})
  }
  climbFocus(route,end){
    if(!this.bag.count(route.requires))return {kind:'climb',prompt:route.name+sep+'Needs a climbing rig',use:()=>this.tell('Needs a climbing rig')}
    if(this.logs)return {kind:'climb',prompt:'Put down the logs to climb'}
    const from=route[end],to=route[end==='top'?'bottom':'top']
    return {kind:'climb',prompt:kbd('use')+(end==='top'?'Rappel down':'Climb')+sep+route.name,use:()=>this.embark('climb',[from,to],6.5,6.5)}
  }
  stoveFocus(home){
    const fire=this.stoves.get(home.id),id=stoveFuel.find(([id,s])=>this.bag.count(id)&&(fire?.fuel??0)+s<=fireboxLimit+60)?.[0]
    const left=()=>max(1,Math.ceil(fire.fuel/60))+' min left',name=id&&nameOf(id).toLowerCase()
    if(!fire?.lit){
      const warm=fire?.fuel>0
      if(!warm&&!id)return {kind:'stove',prompt:'Wood stove'+sep+'Needs sticks or a plank',use:()=>this.tell('Needs sticks, charcoal or a plank')}
      return {kind:'stove',prompt:kbd('use')+(warm?'Light stove':'Light stove with '+name),use:()=>this.act('stove',home.id,{on:true},warm?{}:{[id]:1})}
    }
    const cook=['Cook',()=>{this.press('KeyK');this.crafting.open&&this.crafting.browse?.('food')}],out=['Put it out',()=>this.act('stove',home.id,{on:false})]
    return this.menu('stove','Wood stove'+sep+left(),[id&&fire.fuel<fireboxLimit*.5?['Add '+name,()=>this.act('stove',home.id,{on:true},{[id]:1})]:cook,out])
  }
  threatened(reach=16){
    return !!this.infected?.actors.some(a=>a.alive&&a.alert>0&&hypot(a.x-this.x,a.z-this.z)<reach)
  }
  // A night in bed when it is dark, a couple of hours when it is not. In a
  // squad the clock belongs to everyone, so it is only ever a rest.
  sleepPlan(claimed=true){
    const hour=hourOf(this.time),night=hour>=19||hour<morning-1,near=this.craftContext().nearFire
    let status=sleepStatus(this,{bed:true,claimed,nearFire:near,threat:this.threatened()})
    if(status==='rested'&&night&&!this.team)status='ready'
    const hours=this.team||!night?restHours:min(12,(morning-hour+24)%24)
    return {status,hours,night:night&&!this.team}
  }
  bedFocus(claimed){
    const {status,hours,night}=this.sleepPlan(claimed),why=status==='bed'?'Claim this room to sleep here':sleepText[status]
    if(status!=='ready')return {kind:'bed',prompt:(status==='bed'?kbd('base'):'')+why,use:()=>this.tell(why)}
    return {kind:'bed',prompt:kbd('use')+(night?'Sleep until 06:30':'Rest for '+hours+' hours'),use:()=>this.lieDown(claimed)}
  }
  // Built bunks and lean-tos come here from the build module.
  restAt(){return this.lieDown(true)}
  lieDown(claimed=true){
    const {status,hours}=this.sleepPlan(claimed)
    if(status!=='ready'){this.tell(sleepText[status]??'Claim this room to sleep here');return false}
    this.closeContainer()
    this.keys.clear();this.trigger=this.ads=this.tap=this.stab=false
    this.searchState=this.chore=this.fishingState=null;this.binocularsActive=false;this.pull=0
    this.douse()
    this.sleeping={hours,slept:0,time:0,duration:sleepTime,fatigue:this.survival.fatigue,x:this.x,z:this.z}
    this.emit('arrange')
    return true
  }
  // The night goes by in a few seconds. Whatever is near keeps moving, only
  // not as fast as the clock, so a door still holds as long as it should.
  slumber(dt){
    const n=this.sleeping
    this.vx=this.vz=0
    this.crouch=dampT(this.crouch,1,6,dt,D60);this.aim=this.sprint=this.move=0
    n.time+=dt
    if(this.team){
      if(n.time>=n.duration)this.wake()
      return
    }
    const hours=min(n.hours-n.slept,n.hours*dt/n.duration),{seconds}=applySleep(this,hours)
    n.slept+=hours
    // The homestead lives through the same night, a second at a time.
    if(this.build)for(let left=seconds;left>0;left--)this.build.step(min(1,left))
    if(this.hard){
      this.survived+=seconds
      this.tendValley(seconds)
      for(let i=0;i<4&&this.infected&&this.sleeping;i++){
        this._infectedBank+=dt*2
        if(this._infectedBank<INFECTED_TICK*2)continue
        this.infected.step(this,this._infectedBank);this._infectedBank=0
      }
    }else this.tendValley(seconds)
    if(!this.sleeping)return
    const home=this.home(),site=this.hard&&this.ecology?.activeMigration?.(this)?.site
    if(this.threatened(9)||site&&home&&hypot(site.x-home.x,site.z-home.z)<4)this.wake(true)
    else if(n.slept>=n.hours-1e-9)this.wake()
  }
  wake(interrupted=false){
    const n=this.sleeping
    if(!n)return
    this.sleeping=null
    if(this.team)applySleep(this,restHours*clamp(n.time/n.duration),interrupted)
    // Broken sleep gives back less of it.
    else if(interrupted)this.survival.fatigue=min(1,this.survival.fatigue+.4*max(0,n.fatigue-this.survival.fatigue))
    this.tell(interrupted?'Woken. Something is outside.':'Rested   ·   '+hourMark(this.time),3)
    this.emit(interrupted?'break':'arrange',interrupted?this:undefined)
  }
  // Under way on the skiff or on a rope, along [x, z] points. `real` is how
  // long the trip takes on the clock.
  embark(kind,points,duration,real=duration){
    this.closeContainer()
    const along=[0]
    for(let i=1;i<points.length;i++)along.push(along[i-1]+hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]))
    this.keys.clear();this.trigger=this.ads=this.tap=this.stab=false
    this.binocularsActive=false;this.searchState=this.chore=this.fishingState=null
    this.transit={kind,points,along,time:0,duration,real}
    this.emit(kind==='skiff'?'fuelSiphon':'arrange')
    return true
  }
  glide(dt){
    const j=this.transit,total=j.along.at(-1)
    j.time=min(j.duration,j.time+dt)
    const u=smooth(0,1,j.time/j.duration),s=u*total
    let i=1
    while(i<j.along.length-1&&j.along[i]<s)i++
    const [ax,az]=j.points[i-1],[bx,bz]=j.points[i],t=clamp((s-j.along[i-1])/(j.along[i]-j.along[i-1]||1))
    this.x=ax+(bx-ax)*t;this.z=az+(bz-az)*t
    const ground=floorAt(this.land,this.x,this.z)
    this.y=j.kind==='skiff'?1.35+.07*sin(this.time*1.7):lerp(this.y,ground+1.68,min(1,dt*9))
    if(j.kind==='skiff'&&(bx!==ax||bz!==az))this.yaw+=wrap(atan2(ax-bx,az-bz)-this.yaw)*min(1,dt*2.2)
    this.vx=this.vy=this.vz=this.sprint=this.aim=0;this.grounded=true;this.swimming=false;this.swimBlend=0
    if(!this.team&&j.real>j.duration){
      const extra=(j.real-j.duration)*dt/j.duration
      this.time+=extra
      if(this.hard)this.survived+=extra
    }
    if(j.time<j.duration)return
    this.transit=null
    const [x,z]=j.land??j.points.at(-1)
    this.x=x;this.z=z
    this.y=floorAt(this.land,x,z,this.land.height(x,z)+.6)+1.68
    if(j.kind==='climb')this.stamina=min(this.stamina,.3)
    this.snapRender();this.emit('step',{landing:true})
  }
  waterFocus(home){
    const {bag,survival}=this,empty=bag.cells.reduce((n,c)=>n+(c?.id==='bottle'?floor(c.count-litresIn(c)):0),0),flask=bag.count('canteen')>0
    const at=[0,1.1].map(d=>[this.x-sin(this.yaw)*d,this.z-cos(this.yaw)*d]).find(([x,z])=>{
      const kind=waterSourceAt(this.land,x,z)
      return kind&&kind!=='snow'
    }),kind=at?waterSourceAt(this.land,...at):home?null:waterSourceAt(this.land,this.x,this.z)
    const line=bag.count('fishingRod')&&this.waterAhead(),cast=()=>this.cast(),list=[]
    if(this.fishingState)return null
    if(kind==='creek'){
      if(empty)list.push(['Fill '+(empty>1?'bottles':'bottle'),()=>this.dip(empty)])
      else if(flask&&bag.count('purifyTab')&&survival.canteen<canteenDrinks)list.push(['Fill canteen with a tablet',()=>{
        bag.remove('purifyTab',1);survival.canteen=canteenDrinks
        this.emit('waterPour');this.tell('Canteen filled   ·   Safe to drink')
      }])
      else if(flask&&survival.poured<canteenDrinks)list.push(['Fill canteen',()=>this.dip(canteenDrinks-survival.poured,true)])
    }else if(kind==='snow'&&bag.count('cookpot')&&this.pitch<-.2&&this.craftContext().nearFire)list.push(['Melt snow',()=>{
      const status=recipeStatus(this,'meltSnow',this.craftContext())
      if(status!=='ready')return status==='full'?this.full():this.tell('Stand by a fire with a cooking pot')
      this.emit('potBoil')
      this.begin({label:'Melting snow',duration:5,done:()=>{
        if(craftRecipe(this,'meltSnow',this.craftContext()).ok)this.tell(goods.cleanWater.name+'   × '+this.bag.count('cleanWater'))
      }})
    }])
    if(line)list.push(['Cast a line',cast])
    if(list.length)return this.menu('water',kind==='creek'?'Fresh water, untreated':line?line.kind==='salt'?'North Sound':'Mill Creek':'Clean snow',list)
    if(kind==='salt'&&this.pitch<-.2&&(empty||flask||this.hydration<60))
      return {kind:'water',prompt:'Saltwater',use:()=>this.tell('Saltwater — boil or find freshwater inland',3)}
    if(kind==='creek'&&this.hydration<90)return {kind:'water',prompt:'Fresh water'+sep+'Bring a bottle or canteen',use:()=>this.tell('Needs a bottle or a canteen')}
    return null
  }
  dip(n,flask=false){
    const {bag,survival}=this
    let k=0
    while(k<n){
      if(!flask)bag.remove('bottle',1)
      if(bag.add('dirtyWater',1)){if(!flask)bag.add('bottle',1);break}
      k++
    }
    if(!k)return this.full()
    if(flask)survival.poured+=k
    this.learn('dirtyWater')
    this.emit('waterPour');this.tell(goods.dirtyWater.name+'   × '+bag.count('dirtyWater')+'   ·   Boil or filter it first',2.6)
    return true
  }
  // E and Shift+E. True when the key has been answered.
  interactWorld(){
    if(this.searchState||this.chore)return true
    if(this.fishingState){this.fishingState=null;return true}
    const f=this.worldFocus()
    if(!f)return false
    const alt=(this.keys.has('ShiftLeft')||this.keys.has('ShiftRight'))&&f.alt,run=alt||f.use
    if(!run)return f.kind!=='container'
    run()
    return true
  }
  worldPrompt(){
    if(this.sleeping)return kbd('use')+'Get up'
    if(this.transit)return ''
    if(this.phase!=='ground')return ''
    const job=this.searchState??this.chore
    if(job)return job.label+(job.container?sep+job.container.name:'')+sep+floor(100*clamp(job.time/job.duration))+'%'
    if(this.fishingState)return 'Line in the water'+sep+kbd('use')+'Reel in'
    if(this.binocularsActive)return kbd('fire')+'Mark on map'+sep+kbd('toss')+(this.binocularsThermal?'Regular optics':'Thermal heat map')+sep+kbd('aim')+'Lower'
    return this.worldFocus()?.prompt??''
  }

  // ---- One way to change the valley ----
  // The cost is put on the table first, so two people can never spend the same
  // thing. The host answers with what was used, and the rest goes back.
  act(action,id,data={},offer={}){
    if(action==='return'||action==='take'&&data.give){
      const {give,target}=data
      if(!give||!target)return false
      const {id:item,count}=give
      if(firearms.includes(item)){
        if(this.slots[target.gun]!==item||this.ammo[item]!==count)return false
        this.lower(item);this.ammo[item]=0;this.slots[target.gun]=null
      }else if(backpacks[item]){
        if(item!==this.worn||count!==1||action==='return'&&this.bag.cells.slice(pockets).some(Boolean))return false
        if(action==='return'){this.worn=null;this.bag.resize(pockets)}
      }else{
        const c=this.bag.cells[target.bag]
        if(!c||c.id!==item||!Number.isInteger(count)||count<1||count>c.count)return false
        // The valley persists whole supplies, not the contents of a vessel.
        if(c.litres!=null){this.tell('Keep part-used fuel containers in your pack');return false}
        c.count-=count
        if(!c.count)this.bag.cells[target.bag]=null
        this.bag.trim()
      }
    }
    const stake={}
    for(const [item,n] of Object.entries(offer)){
      let got=0
      if(item==='fuel')got=this.drawFuel(n)
      else{
        if(item==='log'){got=min(n,this.logs);this.logs-=got}
        got+=n-got-this.bag.remove(item,n-got)
      }
      if(got>0)stake[item]=got
    }
    return this.submit(action,id,{...data,stake})
  }
  submit(action,id,order){
    if(this.team&&!this.team.host){
      if(order.target&&(action==='take'||action==='return')){
        order.boxId=id
        this.pendingLoot.add(order)
      }
      if(this.team.world?.(action,id,order))return true
      this.worldResult(action,id,order,null)
      return false
    }
    const result=this.worldAction(action,id,order,this)
    this.worldResult(action,id,order,result)
    return !!result?.ok
  }
  repay(items){
    for(let [id,n] of Object.entries(items??{})){
      if(!(n>0))continue
      if(id==='fuel'){this.storeFuel(n);continue}
      if(id==='log')while(n>0&&this.logs<2&&!this.vehicle){this.logs++;n--}
      if(n>0){const left=this.bag.add(id,n);if(left)this.supplies?.drop(this,{id,count:left})}
    }
  }
  // Into the pack, and onto the floor when it does not fit.
  pocket(item){
    const swap=this.receive(item),left=swap===false?item:swap
    if(left)this.supplies?.drop(this,left)
  }
  // The host's half. `who` is this player or the view of a guest, and `data`
  // came over a wire, so none of it is taken on trust.
  worldAction(action,id,data={},who=this){
    const w=this.worldContent,hand=purse(data,this.time),no=(message='Nothing there')=>({ok:false,message})
    const near=(p,r=8)=>!!p&&hypot(who.x-p.x,who.z-p.z)<r
    const done=more=>({ok:true,events:hand.events,back:hand.held,...more})
    const at=[data.x,data.z].every(Number.isFinite)
    if(action==='setSnare'){
      if(!at||!near(data,4)||hand.bag.remove('snare',1))return no('Cannot set the snare here')
      const {x,z}=data,y=floorAt(this.land,x,z,who.y-1.68+(who.crouch??0)*.53)
      if(!(y>=0)||this.team&&abs(who.y-1.68-y)>2)return no('Set it on dry ground')
      // A late lift request must never match a new noose on the same spot.
      const next=this.team?this.team.nextSnareId():this.snares.reduce((n,o)=>max(n,o.id),0)+1
      this.snares.push({id:next,x,y,z,readyAt:this.survived+snareTime,caught:false})
      this.team?.shareSnares()
      return done()
    }
    if(action==='liftSnare'){
      const index=this.snares.findIndex(n=>n.id===id),snare=this.snares[index]
      if(!snare)return no('Already picked up')
      if(this.team&&(!near(snare,4)||abs(who.y-1.68-snare.y)>2))return no('Move closer to the snare')
      this.snares.splice(index,1)
      this.team?.shareSnares()
      return done({caught:snare.caught})
    }
    if(action==='noise'){
      if(!at||!NOISE_PROFILES[data.kind]||!near(data,120))return no('')
      this.ecology?.emitNoise(data.kind,data.x,data.z,{by:who.id??null,weather:this.weather,scale:clamp(data.scale??1,0,3),
        ...data.duration>0&&{duration:min(40,data.duration)}})
      return done()
    }
    if(action==='flare'){
      if(!at||![data.y,data.vx,data.vy,data.vz].every(Number.isFinite)||typeof data.id!=='string'||!near(data,12))return no('')
      const {id,x,y,z,vx,vy,vz}=data
      this.launch({id:id.slice(0,24),x,y,z,vx:clamp(vx,-30,30),vy:clamp(vy,-30,30),vz:clamp(vz,-30,30),left:flareTime})
      return done()
    }
    if(action==='game'){
      const a=this.wildlife?.actors[id]
      if(!a?.alive||a.life!==data.life||!at||!near(a,bowRange+15)||hypot(a.x-data.x,a.z-data.z)>4)return no('')
      const v=(p,q)=>p&&[p.x,p.y,p.z].every(Number.isFinite)?p:q
      this.wildlife.damage({x:data.x,y:Number.isFinite(data.y)?data.y:a.y+.6,z:data.z,object:a,weapon:'bow',normal:v(data.normal,{x:0,y:1,z:0}),direction:v(data.direction)},999,true)
      return done()
    }
    if(action==='stove'){
      const b=this.shelters?.buildings?.find(b=>b.id===id)
      if(!b||!near(b,12))return no()
      const fire=this.stoves.get(id)??{lit:false,fuel:0}
      for(const [item,seconds] of stoveFuel)if(!hand.bag.remove(item,1)){fire.fuel=min(fireboxLimit,fire.fuel+seconds);break}
      if(data.on&&!(fire.fuel>0))return no('Needs sticks, charcoal or a plank')
      const fresh=!fire.lit&&!!data.on
      fire.lit=!!data.on
      this.stoves.set(id,fire)
      return done({fresh,message:data.on?(fresh?'Stove lit':'Stove fed')+'   ·   '+max(1,Math.ceil(fire.fuel/60))+' min':'Stove out'})
    }
    if(action==='car'){
      const car=this.fleet?.cars[id]
      if(!car||!near(car,6)||abs(car.speed)>.3)return no('Stand beside the vehicle')
      const {what}=data
      if(what==='fuel'){
        const n=hand.held.fuel??0,used=car.refuel?.(n)??0
        hand.held.fuel=n-used
        return used>0?done({message:car.name+'   ·   '+floor(car.fuel*(car.fuelCap??50))+' L',sound:'fuelSiphon'}):no('The tank is full')
      }
      if(what==='battery'){
        if(!(car.battery<.9)||hand.bag.remove('battery',1))return no('The battery is fine')
        car.charge?.(1)
        return done({message:car.name+'   ·   Battery fitted',sound:'wrenchRepair'})
      }
      if(!(car.health<.995)||hand.bag.remove('parts',1))return no('Nothing to repair')
      car.repair?.(w?.projects.repairBay&&near(LANDMARKS.crossroadsGarage,14)?1:.5)
      return done({message:car.name+'   ·   Condition '+Math.round(car.health*100)+'%',sound:'wrenchRepair'})
    }
    if(!w)return no()
    const p=w.projects,site=p[id]
    switch(action){
      case 'open':case 'take':case 'return':case 'pickup':{
        const box=this.crate(id)
        if(!near(box,5))return no()
        if(action==='pickup'){
          const item=w.pickUp(id)
          return item?done({items:[item]}):no('Already taken')
        }
        if(box.item||box.sealed||box.hidden)return no()
        if(action==='open'){
          const r=w.open(box,hand)
          return r.ok?done({first:r.first,note:r.note?.id}):no(r.message)
        }
        if(!box.opened||!near(box,3.5))return no('Move closer')
        const matches=c=>c&&c.id===data.item&&(!guns[c.id]||c.count===data.count)
        const index=action==='return'?-1:matches(box.items[data.index])?data.index:box.items.findIndex(matches)
        const found=box.items[index],give=data.give
        if(action==='take'&&(!found||!Number.isInteger(data.count)||data.count<(guns[found.id]?0:1)))return no('Already taken')
        if(action==='return'&&!give)return no()
        if(give){
          const {id,count}=give,gun=firearms.includes(id)
          if(typeof id!=='string'||!Number.isInteger(count)||count<(gun?0:1)||
            count>(gun?guns[id].cap:Object.hasOwn(goods,id)?goods[id].stack:Object.hasOwn(backpacks,id)?1:0))return no()
          if(found&&(gun!==!!guns[found.id]||!!backpacks[id]!==!!backpacks[found.id]||
            gun&&!!guns[id].pistol!==!!guns[found.id].pistol))return no()
          // These are the limits of a saved valley row and the physical rack.
          const stays=box.items.filter(c=>c!==found||!guns[c.id]&&c.count>data.count)
          const stack=!gun&&stays.find(c=>c.id===id)
          if(stack?stack.count+count>999:stays.length>=24)return no('Container full')
          if(gun&&stays.filter(c=>guns[c.id]&&!!guns[c.id].pistol===!!guns[id].pistol).length>=(guns[id].pistol?1:2))return no('Rack full')
        }
        // Even a gun with an empty magazine is one whole pickup.
        const item=found&&w.containers.takeItem(box,index,max(1,data.count))
        if(found&&!item)return no('Already taken')
        if(give&&!w.containers.returnItem(box,give)){
          if(item)w.containers.returnItem(box,item)
          return no('Cannot leave that here')
        }
        return done({items:item?[item]:[]})
      }
      case 'restore':{
        const job=id==='outpostRelays'?p.outpostRelays.relays[data.relay]:site
        if(!job||!near(job))return no()
        const r=p.restore(id,hand,{relay:data.relay})
        if(!r.ok)return no(r.message)
        return done({restored:r.restored,message:r.restored?job.name+(id==='site07Bunker'?'   ·   The door is open':'   ·   Running again'):'Still needs '+needText(r.missing)})
      }
      case 'mill':{
        if(!near(p.cedarMill))return no()
        const r=p.toggleMill(!!data.on)
        if(!r.active)this.ecology?.silence?.('sawmill')
        return r.ok?done({message:r.active?'The saw is running. It carries a long way.':'Saw stopped'}):no(r.message)
      }
      case 'refuel':{
        if(id==='marinaSkiff'?!near({x:LANDMARKS.skiffLandings[p.marinaSkiff.at][0],z:LANDMARKS.skiffLandings[p.marinaSkiff.at][1]}):!near(site))return no()
        const n=p.refuel(id,hand)
        return n>0?done({message:site.name+'   ·   '+floor(site.fuel)+' L',sound:'fuelSiphon'}):no('The tank is full')
      }
      case 'logs':{
        const n=near(p.cedarMill)?p.loadLogs(hand):0
        return n?done({message:'Loaded '+(n>1?n+' logs':'a log')+'   ·   '+p.cedarMill.logs+' on the bed'}):no('The bed is full')
      }
      case 'planks':{
        const n=near(p.cedarMill)?p.takePlanks(hand,min(99,floor(data.count)||0)):0
        return n?done({items:[{id:'wood',count:n}]}):no('No planks left')
      }
      case 'pump':{
        if(!near(p.crossroadsPump)||!(data.litres>0))return no()
        const car=data.car===undefined?null:this.fleet?.cars[data.car]
        if(data.car!==undefined&&(!car||!near(car,12)))return no()
        const n=p.pumpFuel(min(80,data.litres,car?this.carRoom(car):80))
        if(!n)return no('The tank is dry')
        if(car)car.refuel?.(n)
        return done({...!car&&{litres:n},message:(car?car.name+'   ·   '+floor(car.fuel*(car.fuelCap??50))+' L':'Filled '+floor(n)+' L')+'   ·   '+floor(p.crossroadsPump.tank)+' L left at the pump',sound:'fuelSiphon'})
      }
      case 'sail':{
        const [x,z]=LANDMARKS.skiffLandings[p.marinaSkiff.at]
        if(!near({x,z}))return no('The skiff is somewhere else')
        const r=p.sail(id)
        return r.ok?done({points:r.points,seconds:r.seconds,arrive:[r.arrive.x,r.arrive.z]}):no(r.message)
      }
    }
    return no()
  }
  // Back with whoever asked. Only their own pack and hands change here.
  placeLoot(item,target){
    const {id,count}=item
    if(guns[id]){
      const i=target.gun
      if(this.slots[i]||this.slots.includes(id)){this.supplies?.drop(this,item);return}
      this.slots[i]=id;this.ammo[id]=count
      if(this.hard)this.learn(gunAmmo[id])
      this.equip(id)
    }else if(backpacks[id]){
      this.worn=id
      this.bag.resize(pockets+backpacks[id].cells)
    }else{
      const i=target.bag,c=this.bag.cells[i]
      if(i==null||i>=this.bag.size||c&&(c.id!==id||c.count+count>goods[id].stack||c.litres!=null)){
        const left=this.bag.add(id,count)
        if(left)this.supplies?.drop(this,{id,count:left})
        if(left===count)return
      }else if(c)c.count+=count
      else this.bag.cells[i]={id,count}
      this.learn(id)
    }
    this.emit('pickup')
  }
  worldResult(action,id,data,result){
    const loot=(action==='take'||action==='return')&&data?.target
    if(loot)this.pendingLoot.delete(data)
    if(!result?.ok){
      if(loot&&data.give)this.placeLoot(data.give,loot)
      this.repay(data?.stake)
      if(result?.message)this.tell(result.message,2.2)
      return
    }
    this.repay(result.back)
    if(loot&&this.openContainer?.id===id)this.containerView.sync(loot)
    for(const item of result.items??[]){
      if(loot)this.placeLoot(item,loot)
      else this.pocket(item)
    }
    if(action==='return')this.emit('arrange')
    if(result.litres)this.storeFuel(result.litres)
    for(const [name,hit] of result.events??[])if(name!=='rummage')this.emit(name,hit)
    if(result.sound)this.emit(result.sound,this)
    if(result.message)this.tell(result.message,3)
    if(action==='setSnare'){
      this.emit('build')
      this.tell('Snare set   ·   Check back later')
    }else if(action==='liftSnare')this.collectSnare(result.caught)
    else if(action==='open'){
      const box=this.crate(id)
      if(result.note)this.openNote(result.note)
      if(data.inspect&&this.openPack&&box?.opened&&box.items.length&&!this.notePage.open&&!this.packOpen&&this.inspectBox(box))return
      if(box)this.tell(box.name+'   ·   '+(box.items.length?box.items.map(i=>this.itemText(i)).join(', '):'Empty'),3)
    }else if(action==='stove'&&result.fresh)this.emit('fireIgnite',this)
    else if(action==='sail'){
      this.embark('skiff',result.points,min(14,result.seconds),result.seconds)
      this.transit.land=result.arrive
    }
  }
}
