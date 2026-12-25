import {guns} from './simulation.js'
import {axeProgress,backpacks,columns,goods,isAxe,litresIn,pockets} from './inventory.js'
import {caliberAmmoIds,gunAmmo,gunForAmmo,isCaliberAmmo,rawRisk,recipesUsing} from './survival-catalog.js'
import {kbd,key} from './bindings.js'

// What the player finds when they look down and open their gear: a chest rig
// with gun loops and ten pouches, the backpack folded out beside it, and the
// footlocker of a base. This file knows where everything is and what a click
// does. Drawing it is up to gear-view.js. Units are metres on the open rig,
// x to the right and y up, measured from the middle.
export const cell=.056
const gap=.005,pitch=cell+gap,edge=.018,inner=pitch*columns-gap,wide=inner+edge*2,seam=.012
const shelf=4
const interiors={
  crate:'woodCrate',buriedCache:'woodCrate',shelf:'woodCrate',shippingContainer:'woodCrate',
  toolbox:'metalBox',baitLocker:'metalBox',supplyDrum:'metalBox',
  drawer:'woodDrawer',cabinet:'woodDrawer',medCabinet:'medTray',fridge:'fridgeShelf',
  locker:'tacLocker',armoryCage:'tacLocker',supplyPod:'tacLocker',wreckTrunk:'trunkMat',glovebox:'trunkMat'
}
export const leafKindFor=st=>st?.container?interiors[st.container.type]??'woodCrate':'box'
const trayKinds=new Set(Object.values(interiors))
// Outer height of each open pack. Bigger packs have more rows, not wider ones.
export const packHeight={daypack:.29,assault:.35,ruck:.418}
const plans=new Map()

// One leaf, with everything on it placed relative to its own middle.
export function leafPlan(kind,extra=0){
  const name=kind+extra
  if(plans.has(name))return plans.get(name)
  const places=[]
  let y=edge,h=0
  const add=(area,i,x,w,high)=>places.push({area,i,x:x+w/2-wide/2,y:y+high/2,w,h:high})
  const grid=(area,from,rows)=>{
    for(let r=0;r<rows;r++){
      for(let c=0;c<columns;c++)add(area,from+r*columns+c,edge+c*pitch,cell,cell)
      y+=pitch
    }
    y-=gap
  }
  if(kind==='rig'){
    add('log',0,edge,.218,.039);add('sort','bag',edge+.232,.068,.024)
    places.at(-1).y+=.0075
    y+=.046
    for(let i=0;i<2;i++){add('gun',i,edge,inner,.074);y+=.079}
    add('gun',2,edge,.168,.062);add('gun',3,edge+.173,inner-.173,.062)
    y+=.071
    grid('bag',0,pockets/columns)
  }else if(kind==='box'||trayKinds.has(kind)){
    if(kind==='box'){
      add('title',0,edge,.215,.026);add('sort','stash',edge+.232,.068,.024)
      y+=.034
    }else{
      add('title',0,edge,.211,.032);add('takeAll','stash',edge+.219,.081,.029)
      y+=.044
    }
    add('rack',0,edge,.11,.054);add('rack',1,edge+.115,.11,.054);add('rack',2,edge+.23,inner-.23,.054)
    y+=.063
    grid('stash',0,extra||shelf)
  }else if(kind==='loose'){
    y=.012;grid('bag',extra,1);y-=.006
  }else{
    const rows=backpacks[kind].cells/columns
    h=packHeight[kind]
    y=(h-edge-rows*pitch+gap)/2-.004
    add('worn',0,edge+.055,inner-.11,.03);places.at(-1).y=y
    y=h-edge-rows*pitch+gap
    grid('bag',pockets,rows)
  }
  h||=y+edge
  for(const p of places)p.y=h/2-p.y
  const plan={kind,w:wide,h,places,interior:trayKinds.has(kind)}
  plans.set(name,plan)
  return plan
}
// All open leaves side by side.
export function arrangeLeaves(s,scroll=0){
  const list=[leafPlan('rig')],leaves=[]
  if(s.worn)list.push(leafPlan(s.worn))
  const st=s.locker()
  if(st)list.push(leafPlan(leafKindFor(st),Math.min(shelf,st.store.size/columns)))
  const width=list.length*(wide+seam)-seam
  list.forEach((plan,k)=>leaves.push({plan,x:k*(wide+seam)+wide/2-width/2,y:0}))
  // Anything over the limit hangs below until it has been dealt with.
  if(s.bag.cells.length>s.bag.size)leaves.push({plan:leafPlan('loose',s.bag.size),x:leaves[0].x,y:-list[0].h/2-.042})
  const places=[]
  for(const leaf of leaves)for(const p of leaf.plan.places){
    const i=p.area==='stash'?p.i+scroll*columns:p.i
    if(p.area==='bag'&&leaf.plan.kind==='loose'&&i>=s.bag.cells.length)continue
    places.push({...p,i,key:p.area+i,leaf,x:p.x+leaf.x,y:p.y+leaf.y,lx:p.x,ly:p.y})
  }
  return {leaves,places,width,height:Math.max(...list.map(p=>p.h))}
}
export const nameOf=id=>guns[id]?.name??backpacks[id]?.name??goods[id]?.name??id
const chip=text=>'<kbd>'+text+'</kbd>'
const toolLabels={headlamp:'Toggle light',radio:'Toggle radio',binoculars:'Peer through',flare:'Throw flare',
  snare:'Set snare',torch:'Light torch',
  modernAxe:'Equip tool',chainsaw:'Equip tool',bow:'Equip bow',fishingRod:'Cast line',jerrycan:'Refuel vehicle'}

function loadInfo(id,s){
  const caliber=nameOf(gunAmmo[id])
  return (s.hard?'Loads '+caliber:caliber+' or shared ammo')+'  ·  '+s.reserveFor(id)+' in pack'
}
function description(cell,s,carried){
  const {id}=cell,item=goods[id]
  if(gunAmmo[id])return cell.count+' loaded  ·  '+loadInfo(id,s)
  if(isCaliberAmmo(id))return 'Fits '+nameOf(gunForAmmo(id))+' ('+item.name+')'
  if(id==='ammo')return s.hard?'Classic ammunition only':'Fits every gun'
  if(!item)return
  const state=s.survival
  if(item.wearable==='outer'){
    return (carried&&state?.wornOuter===id?'Worn · ':'')+Math.round(item.coldResist*100)+'% cold protection · '+Math.round(item.rainResist*100)+'% rain protection'
  }
  if(carried&&id==='radio'&&state?.radioOn)return Number.isFinite(state.radioFreq)?'Receiving · '+state.radioFreq.toFixed(2)+' MHz':'Receiving'
  if(carried&&id==='headlamp'&&state?.wornHead===id)return 'Worn · Light '+(state.headlampMode??'off')
  if(id==='binoculars')return '7×50 optics · '+kbd('toss')+'Thermal heat map while peering'
  if(carried&&id==='bow')return (s.bow?'Equipped · ':'')+s.bag.count('arrow')+' arrows in your pack'
  if(carried&&id==='canteen')return (state?.canteen??0)+' / '+item.container.capacity+' safe drinks'
  if(id==='jerrycan'||id==='bottle'&&litresIn(cell))return litresIn(cell).toFixed(1)+' L of fuel · Vehicles, saws and generators'
  if(item.nutrition||item.heal||item.hydration){
    const details=[]
    for(const [field,label] of [['nutrition','food'],['hydration','water'],['heal','health']]){
      const n=item[field]
      if(n)details.push((n>0?'+':'')+n+' '+label)
    }
    if(state?.survivalMode&&rawRisk(id))details.push('May cause sickness')
    if(item.warmth)details.push('Warms you')
    if(item.curesSickness)details.push('Cures sickness')
    return details.join(' · ')
  }
  if(item.desc)return (carried&&s.axe===id?'Equipped · ':'')+item.desc
}

// Card of choices: title line, then one line each.
export const card={w:.122,title:.025,row:.0195,pad:.007}

export function createGear(s,{close=()=>{},sound=()=>{}}={}){
  let plan=null,dirty=true,scroll=0,press=null,point={u:9,v:9,cu:9,cv:9}
  let pWeapon,pWorn,pBagSize=-1,pHomeId,pScroll=-1,pHasSt=false
  let pHasHeld=false,pHeldArea,pHeldI=-1,pHeldId,pHeldN=-1,pAmmoCount=-1
  const pSlots=[],pAmmo=new Map(),pBagId=[],pBagN=[],pStSlotsId=[],pStSlotsN=[],pStId=[],pStN=[]
  const gear={held:null,hover:null,offer:null,version:0,fx:()=>{}}
  const box=()=>s.locker()
  const same=(a,b)=>!!a&&!!b&&a.area===b.area&&a.i===b.i
  const isGun=ref=>ref.area==='gun'||ref.area==='rack'
  // What lies in a place: {id,count} or null.
  function at(ref){
    if(!ref)return null
    if(ref.area==='gun'){const id=s.slots[ref.i];return id?{id,count:s.ammo[id]}:null}
    if(ref.area==='rack')return box()?.slots[ref.i]??null
    if(ref.area==='worn')return s.worn?{id:s.worn,count:1}:null
    if(ref.area!=='bag'&&ref.area!=='stash')return null
    return s.storeOf(ref.area)?.cells[ref.i]??null
  }
  function syncCells(cells,ids,counts){
    let diff=cells.length!==ids.length
    if(diff){ids.length=cells.length;counts.length=cells.length}
    for(let i=0;i<cells.length;i++){
      const c=cells[i],id=c?c.id:null,n=c?c.count:-1
      if(ids[i]!==id||counts[i]!==n){ids[i]=id;counts[i]=n;diff=true}
    }
    return diff
  }
  function changed(st){
    let diff=dirty;dirty=false
    const homeId=(s.storage?.()??s.home())?.id,hasSt=!!st,h=gear.held,hasHeld=!!h
    if(pWeapon!==s.weapon||pWorn!==s.worn||pBagSize!==s.bag.size||pHomeId!==homeId||pScroll!==scroll||pHasSt!==hasSt){
      pWeapon=s.weapon;pWorn=s.worn;pBagSize=s.bag.size;pHomeId=homeId;pScroll=scroll;pHasSt=hasSt;diff=true
    }
    if(pHasHeld!==hasHeld||(hasHeld&&(pHeldArea!==h.ref.area||pHeldI!==h.ref.i||pHeldId!==h.id||pHeldN!==h.n))){
      pHasHeld=hasHeld
      if(hasHeld){pHeldArea=h.ref.area;pHeldI=h.ref.i;pHeldId=h.id;pHeldN=h.n}
      else{pHeldArea=undefined;pHeldI=-1;pHeldId=undefined;pHeldN=-1}
      diff=true
    }
    const slots=s.slots
    if(slots.length!==pSlots.length){pSlots.length=slots.length;diff=true}
    for(let i=0;i<slots.length;i++)if(pSlots[i]!==slots[i]){pSlots[i]=slots[i];diff=true}
    const ammo=s.ammo
    let nAmmo=0
    for(const k in ammo){
      nAmmo++
      if(pAmmo.get(k)!==ammo[k]){pAmmo.set(k,ammo[k]);diff=true}
    }
    if(nAmmo!==pAmmoCount){
      pAmmoCount=nAmmo;pAmmo.clear()
      for(const k in ammo)pAmmo.set(k,ammo[k])
      diff=true
    }
    if(syncCells(s.bag.cells,pBagId,pBagN))diff=true
    if(st){
      if(syncCells(st.slots,pStSlotsId,pStSlotsN))diff=true
      if(syncCells(st.store.cells,pStId,pStN))diff=true
    }
    return diff
  }
  // Rebuild the layout when something moved. `version` counts the changes.
  function refresh(){
    const st=box()
    if(st?.container&&pHomeId!==st.container.id)scroll=0
    scroll=st?Math.max(0,Math.min(scroll,st.store.cells.length/columns-shelf)):0
    if(!changed(st))return
    gear.version++
    if(gear.held&&at(gear.held.ref)?.id!==gear.held.id)gear.held=null
    if(gear.held?.ref.area==='stash')gear.held.n=Math.min(gear.held.n,at(gear.held.ref).count)
    if(gear.offer&&at(gear.offer.ref)?.id!==gear.offer.id)gear.offer=null
    if(gear.offer?.ref.area==='stash'&&at(gear.offer.ref).count!==gear.offer.count)gear.offer=null
    if(gear.offer&&gunAmmo[gear.offer.id])gear.offer.info=loadInfo(gear.offer.id,s)
    plan=arrangeLeaves(s,scroll)
    look()
  }
  function find(u,v){
    let near=null
    for(const p of plan.places){
      const over=p.area==='bag'||p.area==='stash'?gap/2:.002
      if(Math.abs(u-p.x)<=p.w/2+over&&Math.abs(v-p.y)<=p.h/2+over)near=p
    }
    return near
  }
  const onGear=(u,v)=>plan.leaves.some(l=>Math.abs(u-l.x)<l.plan.w/2+.012&&Math.abs(v-l.y)<l.plan.h/2+.012)
  // Line of the card under the hand, -1 for its title, null when beside it.
  function line(){
    const o=gear.offer
    if(!o)return null
    const x=point.cu-o.x,y=o.y-point.cv
    if(x<0||x>card.w||y<0||y>o.h)return null
    const n=Math.floor((y-card.title)/card.row)
    return n<0||n>=o.list.length?-1:n
  }
  function look(){
    if(!plan)return
    if(gear.offer)gear.offer.line=line()
    gear.hover=gear.offer?null:find(point.u,point.v)
  }
  function lift(ref,n){
    const item=at(ref)
    if(!item||item.id==='knife'||ref.area==='worn'&&!s.openContainer)return false
    gear.held={ref:{area:ref.area,i:ref.i},id:item.id,n:goods[item.id]?Math.min(n??item.count,item.count):1}
    sound('arrange')
    return true
  }
  function put(ref,n=gear.held.n){
    const {held}=gear,from=held.ref
    if(same(from,ref)){gear.held=null;sound('arrange');return true}
    let ok=false
    if(isGun(from)&&isGun(ref))ok=s.rack({[from.area]:from.i},{[ref.area]:ref.i})
    else if(from.area==='worn')ok=ref.area==='stash'&&s.leavePack(ref.i)
    else if(backpacks[held.id]&&(ref.area==='worn'||ref.area==='bag'))ok=s.transfer(from.area,from.i)
    else if((goods[held.id]||backpacks[held.id])&&(ref.area==='bag'||ref.area==='stash'))ok=s.arrange(from.area,from.i,ref.area,ref.i,n)
    if(!ok){gear.fx('refuse');return false}
    held.n-=n
    if(held.n<=0||at(from)?.id!==held.id)gear.held=null
    return true
  }
  function throwAway(ref,n){
    const item=at(ref)
    // Things in storage stay there. Only what is carried can be dropped.
    if(!item||ref.area==='stash'||ref.area==='rack')return
    if(s.discard(ref.area==='worn'?'worn':ref.area==='gun'?{gun:ref.i}:ref.i,n))gear.fx('drop',item.id,ref)
    else s.tell(s.swimming?'Not while swimming':'Cannot drop that here')
  }
  function quick(ref){
    const st=box(),item=at(ref)
    if(!st||!item)return
    if(ref.area==='worn')return st.container&&s.leavePack()
    if(ref.area==='gun'){
      const i=st.container&&ref.i<2&&st.slots[ref.i]&&!st.slots[1-ref.i]?1-ref.i:ref.i
      s.rack({gun:ref.i},{rack:i})
    }else if(ref.area==='rack')s.rack({rack:ref.i},{gun:st.container?s.slotFor(item.id):ref.i})
    else s.transfer(ref.area,ref.i)
  }
  function use(ref){
    const {id}=at(ref)
    if(s.consume(id,ref.i))gear.fx('mouth',id,ref)
  }
  function viewRecipe(id){
    close();s.press('KeyK');s.crafting.select(id)
  }
  function useGear(id,i){
    if(!s.useItem(id,i))return
    if(isAxe(id)||id==='binoculars'||id==='flare'||id==='fishingRod'||id==='bow'||id==='snare'||id==='torch')close()
  }
  // Right click choices, most useful first.
  function offers(ref){
    const item=at(ref),list=[],add=(name,run)=>list.push([name,run]),st=box(),{area,i}=ref
    if(!item)return list
    const leave=st?.container?'Leave in '+st.name:'Store'
    if(area==='gun'){
      if(item.id!==s.weapon||s.axe||s.bow)add('Equip',()=>s.equip(item.id))
      if(item.id==='knife')return list
      if(item.id===s.weapon&&item.count<guns[item.id].cap&&s.reserveFor(item.id))add('Reload',()=>{close();s.press('KeyR');s.keys.delete('KeyR')})
      if(item.count)add('Unload',()=>s.unload(i))
      if(st)add(st.slots[i]&&(!st.container||i===2||st.slots[1-i])?'Swap with '+(st.container?st.name:'storage'):leave,()=>quick(ref))
      const bench=s.craftContext().nearWorkbench
      if(s.hard||bench)add(bench?'Strip for parts':'Strip for parts (Workbench)',()=>s.dismantleGun(i))
      add('Drop',()=>throwAway(ref))
    }else if(area==='rack'){
      const gun=st.container?s.slotFor(item.id):i
      add(s.slots[gun]?'Swap with carried':st.container?'Equip':'Take',()=>quick(ref))
    }else if(area==='worn'){
      if(st?.container)add(leave,()=>s.leavePack())
      add('Take off and drop',()=>throwAway(ref))
    }else{
      const {id}=item,good=goods[id]
      if(area==='bag'){
        if(isCaliberAmmo(id)&&(s.hard||s.bag.count(id)>=2))
          add(s.craftContext().nearWorkbench?'Break down':'Break down (Workbench)',()=>s.breakdownAmmo(id,i))
        if(good?.wearable==='outer')add(s.survival?.wornOuter===id?'Take off':'Wear',()=>useGear(id,i))
        else if(id==='bow'&&s.bow)add('Put bow away',()=>useGear(id,i))
        else if(id==='torch'&&s.torchLit)add('Put out torch',()=>useGear(id,i))
        else if(toolLabels[id])add(toolLabels[id],()=>useGear(id,i))
        else if(id==='canteen')add('Drink',()=>use(ref))
        else if(good?.verb)add(good.verb,()=>use(ref))
        else if(isAxe(id)&&s.axe!==id)add('Equip axe',()=>{if(s.readyAxe(id))close()})
      }else if(st){
        add(backpacks[id]&&s.worn?'Swap with carried':'Take',()=>s.transfer(area,i))
        if(st.container&&item.count>1){
          add('Take half',()=>s.transfer(area,i,Math.floor(item.count/2)))
          add('Take one',()=>s.transfer(area,i,1))
        }
      }
      if(id==='stick'||id==='rock')add('View axe recipe',()=>viewRecipe('axe'))
      else if(id==='log')add('View plank recipe',()=>viewRecipe('wood'))
      else{
        const recipes=recipesUsing(id,s.survival?.discovered)
        if(id==='bone')for(const r of recipes)add('View '+r.name.toLowerCase(),()=>viewRecipe(r.id))
        else if(recipes.length)add('View recipe',()=>viewRecipe(recipes[0].id))
      }
      if(item.id==='log'&&s.harvest&&s.logs<2&&!(st?.container&&area==='stash'))add('Lift to shoulder',()=>s.harvest.shoulder(area,i))
      if(st&&area==='bag')add(leave,()=>s.transfer(area,i))
      if(item.count>1&&!(st?.container&&area==='stash'))add('Split in half',()=>lift(ref,Math.floor(item.count/2)))
      if(area==='bag'){
        if(item.count>1&&item.id!=='ammo')add('Drop one',()=>throwAway(ref,1))
        add(item.count>1?'Drop all '+item.count:'Drop',()=>throwAway(ref))
      }
    }
    return list
  }
  function ask(place){
    const item=at(place),list=offers(place)
    if(!item||!list.length)return
    const h=card.title+list.length*card.row+card.pad
    // Beside the item, and never past the edge of the gear.
    const x=Math.min(point.cu+.012,plan.width/2+(s.openContainer?-.005:.03)-card.w)
    // The card lies closer to the eye than the pockets. Inset its lower
    // edge so the last action stays above the help strip as it unfolds.
    const y=Math.min(plan.height/2,Math.max(point.cv+.012,-plan.height/2+h+.044))
    const info=gunAmmo[item.id]?loadInfo(item.id,s):isCaliberAmmo(item.id)?'Fits '+nameOf(gunForAmmo(item.id)):
      item.id==='binoculars'?'7×50 optics · ['+key('toss')+'] Thermal':''
    gear.offer={ref:{area:place.area,i:place.i},id:item.id,count:item.count,title:nameOf(item.id),info,list,x,y,h,line:null}
    sound('card')
  }
  return Object.defineProperties(gear,Object.getOwnPropertyDescriptors({
    at,offers,refresh,
    get plan(){return plan},
    get scroll(){return scroll},
    get rows(){const st=box();return st?st.store.cells.length/columns:0},
    // Where the hand is: on the gear, and on the card lying a little higher.
    point(u,v,cu=u,cv=v){
      point={u,v,cu,cv}
      if(press&&Math.hypot(u-press.u,v-press.v)>.012)press.moved=true
      look()
    },
    down(button,shift=false){
      refresh();look()
      if(gear.offer){
        const n=line(),run=gear.offer.list[n]?.[1]
        if(n===-1)return
        gear.offer=null
        if(run&&button===0)run()
        else if(button===2&&n===null){look();if(gear.hover)ask(gear.hover)}
        refresh();return
      }
      const place=find(point.u,point.v)
      if(button===2){
        if(!gear.held){if(place)ask(place)}
        else if(place&&goods[gear.held.id])put(place,1)
        else gear.held=null
      }else if(button===0){
        if(gear.held){
          if(place)put(place)
          else if(!onGear(point.u,point.v)){const {ref,n}=gear.held;gear.held=null;throwAway(ref,n)}
        }else if(place?.area==='log'&&s.notePage?.collection?.length){close();s.openNote()}
        else if(place?.area==='sort'){s.tidy(place.i);gear.fx('sort')}
        else if(place?.area==='takeAll'){
          const container=box()?.container
          if(container?.items.length)s.takeAll(container)
        }else if(place&&shift)quick(place)
        else if(place&&lift(place))press={u:point.u,v:point.v,moved:false}
      }
      refresh()
    },
    // A plain click keeps the item in hand. A drag ends on release.
    up(button){
      if(button!==0||!press)return
      const {moved}=press
      press=null
      if(!moved||!gear.held)return
      const place=find(point.u,point.v)
      if(place)put(place)
      else if(!onGear(point.u,point.v)){const {ref,n}=gear.held;gear.held=null;throwAway(ref,n)}
      gear.held=null
      refresh()
    },
    wheel(d){scroll=Math.max(0,scroll+d);refresh()},
    letGo(){gear.held=gear.offer=press=null;dirty=true},
    // Line at the bottom of the screen, in the same place as other prompts.
    caption(){
      const dot=' &nbsp; · &nbsp; '
      if(s.openContainer&&s.time<s.messageEnd)return ''
      if(gear.offer)return chip('Click')+'Choose'+dot+kbd('pack')+'Close'
      if(gear.held)return chip('Click')+'Put down'+(goods[gear.held.id]&&gear.held.n>1?dot+chip('Right click')+'Put down one':'')+
        (s.openContainer?dot+kbd('pack')+'Close':dot+'Outside the pack to drop')
      const h=gear.hover,item=at(h)
      if(h?.area==='sort')return chip('Click')+'Sort'
      if(h?.area==='takeAll')return chip('Click')+'Take all that fits'+dot+kbd('pack')+'Close'
      if(h?.area==='log'&&s.notePage?.collection?.length)return chip('Click')+'Read field notes'+dot+s.notePage.collection.length+' collected'
      if(!item&&s.openContainer)return chip('Click')+'Move'+dot+chip('Shift + click')+'Take / Leave'+dot+chip('Esc / '+key('pack'))+'Close'
      if(!item)return kbd('pack')+'Close'+(box()?dot+chip('Shift + click')+'To and from storage':(s.storage?.()??s.home())?.stash?dot+'A teammate is using the storage':
        s.home()&&!s.base?dot+kbd('base')+'Claim for storage':'')
      const info=description(item,s,h.area==='bag')??(isAxe(item.id)?(s.axe===item.id?'Equipped':''):
        item.id==='log'?(h.area==='stash'?'Take or lift to shoulder':kbd('axe')+'Split into planks'):
        item.id==='stick'||item.id==='rock'?kbd('axe')+'Crafting'+dot+axeProgress(s.bag):
        {med:'+45 health',food:'+55 food',water:'+55 water',wood:'Construction and barricades',
        metal:'Steel construction',hardware:'Framing and steelwork'}[item.id]??
        (backpacks[item.id]?backpacks[item.id].cells+' extra places':item.id==='knife'?'':item.count+' loaded'))
      return '<b>'+nameOf(item.id)+'</b>'+(info?' &nbsp; '+info:'')+dot+
        (item.id==='knife'||h.area==='worn'?'':chip('Click')+'Move'+dot)+(item.id!=='knife'||offers(h).length?chip('Right click')+'Choices':kbd('pack')+'Close')
    },
    // The same contents in words, for screen readers.
    words(){
      const say=item=>nameOf(item.id)+(item.id==='knife'?'':' '+item.count)
      const rig=['Primary','Secondary','Pistol','Knife'].map((n,i)=>{
        const id=s.slots[i],load=s.hard&&gunAmmo[id]?' loaded, takes '+nameOf(gunAmmo[id]):''
        return n+': '+(id?say(at({area:'gun',i}))+load:'empty')
      }).join('. ')
      const pack=s.worn?backpacks[s.worn].name:'Pockets'
      const contents=s.bag.cells.filter(c=>c&&(!s.hard||!isCaliberAmmo(c.id))).map(say)
      if(s.openContainer)contents.push(s.openContainer.name+' at '+s.openContainer.place+': '+(s.openContainer.items.map(say).join(', ')||'empty'))
      if(!s.hard)return rig+'. Shared ammo: '+s.reserve+'. '+pack+': '+(contents.join(', ')||'empty')+'.'
      const reserves=caliberAmmoIds.map(id=>nameOf(id)+' '+s.bag.count(id))
      return rig+'. '+pack+'. Ammunition: '+reserves.join(', ')+'.'+(contents.length?' Other items: '+contents.join(', ')+'.':'')
    }
  }))
}
