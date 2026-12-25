// Weather on skin, long days and bad water. One survivor's condition, kept
// apart from health and hunger so that a classic run never notices it.
import {clamp,smooth} from './land.js'
import {dayLength} from './weather.js'
import {discoverRecipesFor,rawRisk,recipeById,shelfLife,starterRecipes,survivalGoods} from './survival-catalog.js'

const {min,max,exp}=Math
export const freezing=.72,exhausted=.75,sleepHours=8
const fatigueTime=dayLength,sicknessTime=dayLength*.45
// Seconds of shivering before the cold does harm, then between each hit.
const chillGrace=20,chillEvery=8
const buffLimit=420,buffPerWarmth=900
export const radioBand=[136,174]
const homeFrequency=146.52
const lampModes=['off','white','red']
const wornSlots={outer:'wornOuter',head:'wornHead'}
// Dressings, rations and water predate the survival goods.
const legacyMeals={med:{heal:45,curesSickness:true},food:{nutrition:55},water:{hydration:55}}
const maxMarks=40,maxNotes=500

// The functions below take a player with a `survival` state, or the state.
const own=s=>s?.survival??s
const num=(v,lo,hi,fallback)=>Number.isFinite(v)?clamp(v,lo,hi):fallback
const list=v=>Array.isArray(v)?v:[]
export const gameDay=time=>time/dayLength

// Stacks have no identity, so follow food by place and kind instead. Batches
// run oldest first. Pass every place a player moved food between in the same
// update and its age goes along with it.
export function createPerishables(){
  const places=new Map()
  const tally=batches=>batches.reduce((n,b)=>n+b.count,0)
  function take(batches,n){
    const out=[]
    while(n>0&&batches.length){
      const b=batches[0],k=min(n,b.count)
      out.push({count:k,age:b.age})
      b.count-=k;n-=k
      if(!b.count)batches.shift()
    }
    return out
  }
  // Keep the record short. Pieces a few minutes apart rot together.
  function settle(batches){
    batches.sort((a,b)=>b.age-a.age)
    for(let i=batches.length-1;i>0;i--)if(batches[i-1].age-batches[i].age<.02){
      batches[i-1].count+=batches[i].count
      batches.splice(i,1)
    }
  }
  return {
    // `store` needs only count(id) and remove(id,n). Returns and removes what
    // has gone off. Ages come from the clock, so a cupboard that nobody has
    // opened for two days, or a night's sleep, needs no extra bookkeeping.
    update(day,stores){
      const loose=new Map(),spoiled=[]
      const open=stores.map(({key='bag',store,snowCover=0,cold=false})=>{
        let place=places.get(key)
        if(!place)places.set(key,place={day,stock:new Map()})
        const aged=max(0,day-place.day)*(cold||snowCover>.35?.5:1)
        place.day=day
        for(const [id,batches] of place.stock){
          for(const b of batches)b.age+=aged
          const gone=take(batches,tally(batches)-store.count(id))
          if(gone.length)loose.set(id,[...loose.get(id)??[],...gone])
        }
        return {key,store,stock:place.stock}
      })
      for(const {key,store,stock} of open)for(const [id,days] of shelfLife){
        const batches=stock.get(id)??[]
        const extra=store.count(id)-tally(batches)
        if(extra>0){
          const moved=take(loose.get(id)??[],extra),fresh=extra-tally(moved)
          batches.push(...moved)
          if(fresh)batches.push({count:fresh,age:0})
          settle(batches)
        }
        const count=batches.reduce((n,b)=>n+(b.age>=days?b.count:0),0)
        if(count){
          take(batches,count)
          store.remove(id,count)
          spoiled.push({key,id,count})
        }
        if(batches.length)stock.set(id,batches)
        else stock.delete(id)
      }
      return spoiled
    },
    // One is just caught, zero is about to turn. Null when nothing is there.
    freshness(id,key='bag'){
      const oldest=places.get(key)?.stock.get(id)?.[0]
      return oldest?clamp(1-oldest.age/shelfLife.get(id)):null
    },
    forget(key){places.delete(key)},
    clear(){places.clear()},
    save:()=>Object.fromEntries([...places].filter(([,p])=>p.stock.size).map(([key,p])=>
      [key,{day:p.day,stock:Object.fromEntries([...p.stock].map(([id,batches])=>[id,batches.map(b=>[b.count,b.age])]))}])),
    load(data){
      places.clear()
      if(!data||typeof data!=='object')return
      for(const [key,p] of Object.entries(data)){
        if(!Number.isFinite(p?.day)||!p.stock||typeof p.stock!=='object')continue
        const stock=new Map()
        for(const [id,rows] of Object.entries(p.stock)){
          if(!shelfLife.has(id))continue
          const batches=list(rows).filter(r=>r?.[0]>=1&&r[1]>=0&&Number.isFinite(r[0]+r[1]))
            .map(([count,age])=>({count:Math.floor(count),age}))
          settle(batches)
          if(batches.length)stock.set(id,batches)
        }
        if(stock.size)places.set(key,{day:max(0,p.day),stock})
      }
    }
  }
}

// How cold this place would leave somebody who stayed, from 0 to 1. The body
// drifts towards it. Wet clothing gives up nearly half of its warmth.
export function chillAt(state,env={}){
  const w=env.weather??{},indoors=!!env.indoors,vehicle=!!env.vehicle
  const open=indoors||vehicle?0:1,wet=state.wetness
  let chill=.08+.62*clamp(env.snowCover??0)+.2*(w.night??0)+open*(.12*(w.wind??0)+.1*(w.rain??0))
  chill=chill*(vehicle?.35:indoors?.45:1)+wet*(open?.38:.23)+(env.swimming?.22:0)
  const coat=survivalGoods[state.wornOuter]?.coldResist??0
  chill*=1-.6*coat*(1-.45*wet)
  chill-=.9*heatOf(env)+(state.warmthBuff>0?.22:0)+.1*min(1,env.effort??0)
  return clamp(chill)
}
const heatOf=env=>clamp(env.heat??(env.nearFire?1:0))

export function createSurvivalState({survivalMode=true,data}={}){
  const state={
    survivalMode,
    perishables:createPerishables(),
    // Body only. A new survivor off the helicopter keeps what they know.
    resetBody(){
      Object.assign(state,{wetness:0,cold:0,fatigue:0,sickness:0,warmthBuff:0,shivered:0,
        wornOuter:null,wornHead:null,headlampMode:'off'})
    },
    reset(){
      state.resetBody()
      Object.assign(state,{radioOn:false,radioFreq:homeFrequency,
        discovered:new Set(starterRecipes),notesRead:new Set(),mapMarks:[]})
      state.perishables.clear()
    },
    // `env` is {weather, snowCover, indoors, vehicle, swimming, nearFire or
    // heat 0..1, effort}. Returns the health lost to the cold in this step,
    // which is nearly always 0.
    step(dt,env={}){
      if(!state.survivalMode||!(dt>0))return 0
      const w=env.weather??{},snow=clamp(env.snowCover??0),heat=heatOf(env)
      const rain=env.indoors||env.vehicle?0:w.rain??0
      let wet=heat/-25
      if(env.swimming)wet=1/3
      else if(rain>.02){
        // Rain falls as snow on the ridge, and most of that brushes off.
        const coat=survivalGoods[state.wornOuter]?.rainResist??0
        wet+=rain*(1-coat)*(1-.6*snow)/70
      }else if(env.vehicle)wet-=1/240
      else if(env.indoors)wet-=1/420
      else wet-=(.25+.75*(w.day??1)*(1-.8*(w.cloud??0)))*(1-.6*snow)/300
      state.wetness=clamp(state.wetness+wet*dt)

      state.warmthBuff=max(0,state.warmthBuff-dt)
      const chill=chillAt(state,env)
      const pace=chill>state.cold?110:45-31*heat
      state.cold+=(chill-state.cold)*(1-exp(-dt/pace))
      state.fatigue=clamp(state.fatigue+dt/fatigueTime*(1+1.6*(env.effort??0)))
      state.sickness=max(0,state.sickness-dt/sicknessTime)

      if(state.cold<=freezing){state.shivered=0;return 0}
      state.shivered+=dt
      let hurt=0
      while(state.shivered>=chillGrace){
        state.shivered-=chillEvery
        hurt+=state.cold>.9?3:2
      }
      return hurt
    },
    // The caller applies the returned amounts to health, hunger and hydration.
    consume(id){
      const item=survivalGoods[id]??legacyMeals[id]??{},raw=state.survivalMode?rawRisk(id):0
      const cured=!!item.curesSickness&&state.sickness>0
      if(cured)state.sickness=0
      if(raw)state.sickness=clamp(state.sickness+raw)
      if(item.warmth&&state.survivalMode){
        state.warmthBuff=min(buffLimit,state.warmthBuff+item.warmth*buffPerWarmth)
        state.cold=max(0,state.cold-item.warmth/2)
      }
      return {nutrition:item.nutrition??0,hydration:item.hydration??0,heal:item.heal??0,sickened:raw>0,cured}
    },
    // Like picking up a backpack: false when it cannot be worn, otherwise
    // what was taken off, or null.
    wear(id){
      const slot=wornSlots[survivalGoods[id]?.wearable]
      if(!slot)return false
      const old=state[slot]
      state[slot]=id
      return old
    },
    takeOff(kind){
      const slot=wornSlots[kind],old=state[slot]??null
      if(slot)state[slot]=null
      if(kind==='head')state.headlampMode='off'
      return old
    },
    cycleHeadlamp(){
      const next=lampModes[(lampModes.indexOf(state.headlampMode)+1)%lampModes.length]
      return state.headlampMode=state.wornHead==='headlamp'?next:'off'
    },
    tune(frequency){return state.radioFreq=num(frequency,...radioBand,state.radioFreq)},
    // Takes one item or several and returns the recipes they have just taught.
    discover(items){
      const found=[]
      for(const id of typeof items==='string'?[items]:items)
        for(const recipe of discoverRecipesFor(id,state.discovered)){state.discovered.add(recipe);found.push(recipe)}
      return found
    },
    readNote(id){
      if(state.notesRead.has(id))return false
      state.notesRead.add(id)
      return true
    },
    mark({x,z,label='',kind='note'}){
      if(!Number.isFinite(x+z)||state.mapMarks.length>=maxMarks)return null
      const id=state.mapMarks.reduce((n,m)=>max(n,m.id),0)+1
      const mark={id,x,z,label:String(label).slice(0,32),kind}
      state.mapMarks.push(mark)
      return mark
    },
    unmark(id){
      const i=state.mapMarks.findIndex(m=>m.id===id)
      if(i<0)return false
      state.mapMarks.splice(i,1)
      return true
    },
    // Once a second is plenty. See createPerishables for `stores`.
    spoil(time,stores){return state.survivalMode?state.perishables.update(gameDay(time),stores):[]},
    save:()=>({
      survivalMode:state.survivalMode,
      wetness:state.wetness,cold:state.cold,fatigue:state.fatigue,sickness:state.sickness,
      warmthBuff:state.warmthBuff,shivered:state.shivered,
      wornOuter:state.wornOuter,wornHead:state.wornHead,headlampMode:state.headlampMode,
      radioOn:state.radioOn,radioFreq:state.radioFreq,
      discovered:[...state.discovered],notesRead:[...state.notesRead],
      mapMarks:state.mapMarks.map(m=>({...m})),perishables:state.perishables.save()
    }),
    // Runs from before survival mode have no record. They start dry, rested
    // and with the starter recipes. Bad fields fall back one at a time.
    load(data){
      state.reset()
      if(!data||typeof data!=='object'||Array.isArray(data))return false
      if(typeof data.survivalMode==='boolean')state.survivalMode=data.survivalMode
      for(const k of ['wetness','cold','fatigue','sickness'])state[k]=num(data[k],0,1,0)
      state.warmthBuff=num(data.warmthBuff,0,buffLimit,0)
      state.shivered=num(data.shivered,0,chillGrace,0)
      for(const [kind,slot] of Object.entries(wornSlots))
        if(typeof data[slot]==='string'&&survivalGoods[data[slot]]?.wearable===kind)state[slot]=data[slot]
      if(state.wornHead==='headlamp'&&lampModes.includes(data.headlampMode))state.headlampMode=data.headlampMode
      state.radioOn=data.radioOn===true
      state.tune(data.radioFreq)
      for(const id of list(data.discovered))if(recipeById.has(id))state.discovered.add(id)
      for(const id of list(data.notesRead).slice(0,maxNotes))if(typeof id==='string')state.notesRead.add(id)
      const used=new Set()
      for(const m of list(data.mapMarks)){
        if(!Number.isFinite(m?.x)||!Number.isFinite(m.z)||state.mapMarks.length>=maxMarks)continue
        const mark=state.mark({x:m.x,z:m.z,label:typeof m.label==='string'?m.label:'',kind:typeof m.kind==='string'?m.kind:'note'})
        if(Number.isSafeInteger(m.id)&&m.id>0&&!used.has(m.id))mark.id=m.id
        used.add(mark.id)
      }
      state.perishables.load(data.perishables)
      return true
    }
  }
  state.reset()
  if(data!==undefined)state.load(data)
  return state
}

// How hard the player is working: 1 is a flat sprint, hauling adds to it.
export function exertion(s){
  const run=max(s.sprint||0,(s.swimSprint||0)*.75,s.axe&&s.fireAge<.9?.85:0)
  return min(1.5,run+.25*(s.logs||0)*(s.move||0))
}
const calmHunger=100/(2*dayLength),calmThirst=100/(1.65*dayLength)
// Hunger and hydration lost per second. Classic runs keep their old rates,
// where effort is max(sprint, .75 * swimSprint). Calm survivors last two days
// without food and about 1.7 without water. Work, cold and fever cost extra.
export function survivalDrainRates(s,effort=0,survivalMode=own(s)?.survivalMode??false,out={}){
  if(!survivalMode){
    out.hunger=.071+.04*effort;out.hydration=.105+.08*effort
    return out
  }
  const {cold=0,sickness=0}=own(s)??{},shiver=smooth(.5,1,cold)
  out.hunger=calmHunger*(1+1.5*effort+.9*shiver)
  out.hydration=calmThirst*(1+1.9*effort+.3*shiver+.8*sickness)
  return out
}
// What the body does to movement and aim. All neutral for a well survivor.
export function survivalModifiers(s,out={}){
  const {cold,fatigue,sickness}=own(s),shiver=smooth(freezing,1,cold),tired=smooth(exhausted,1,fatigue)
  out.staminaMax=1-.45*shiver-.25*sickness
  out.staminaRecovery=1-.55*tired
  out.aimSway=.6*tired+.4*shiver
  out.shiver=shiver
  return out
}

const word=(v,steps)=>steps.find(([limit])=>v<=limit)[1]
export function exposureSummary(s){
  const state=own(s),{wetness,cold,fatigue,sickness}=state,warnings=[]
  if(cold>freezing)warnings.push(wetness>.4?'Freezing. Get dry beside a fire.':'Freezing. Find a fire or a warmer coat.')
  else if(wetness>.75)warnings.push('Soaked through. Dry off before dark.')
  if(fatigue>exhausted)warnings.push('Exhausted. Find a bed.')
  if(sickness>.35)warnings.push('Sick. Drink clean water and make a poultice.')
  return {
    wetLabel:word(wetness,[[.12,'Dry'],[.4,'Damp'],[.75,'Wet'],[1,'Soaked']]),
    coldLabel:word(cold,[[.22,'Warm'],[.45,'Cool'],[freezing,'Cold'],[1,'Freezing']]),
    fatigueLabel:word(fatigue,[[.25,'Rested'],[.5,'Steady'],[exhausted,'Tired'],[1,'Exhausted']]),
    sickLabel:word(sickness,[[.03,'Well'],[.35,'Queasy'],[.7,'Sick'],[1,'Feverish']]),
    warnings
  }
}

// `context` is {bed, claimed, nearFire, threat}. Alone, a night takes a bed or
// cot in a claimed room. A squad shares one clock, so there a fire will do.
export function sleepStatus(s,{bed=false,claimed=false,nearFire=false,threat=false}={}){
  const state=own(s)
  if(s.down||s.vehicle||s.ladder||s.swimming||s.logs||s.phase&&s.phase!=='ground')return 'busy'
  if(threat)return 'danger'
  if(!(bed&&claimed)&&!(s.team&&nearFire))return 'bed'
  if(state.cold>freezing&&!nearFire)return 'cold'
  if(state.fatigue<.2)return 'rested'
  return 'ready'
}
export const canSleep=(s,context)=>sleepStatus(s,context)==='ready'
// `hours` is the time actually spent asleep. Being woken by a breach makes
// for poorer rest. Alone the clock moves on, and hunger with it. In a squad
// this is a short rest at the hearth and only the body changes. `survived`
// is left alone because the horde keeps its schedule by it.
export function applySleep(s,hours=sleepHours,interrupted=false){
  const state=own(s),rest=!!s.team,h=num(hours,0,12,0),depth=interrupted?.6:1
  const seconds=rest?0:h*dayLength/24
  state.fatigue=max(0,state.fatigue-h/sleepHours*depth)
  state.cold=max(0,state.cold-h/2*depth)
  state.wetness=max(0,state.wetness-h/3)
  state.sickness=max(0,state.sickness-1.5*seconds/sicknessTime)
  state.warmthBuff=max(0,state.warmthBuff-seconds)
  state.shivered=0
  if(seconds){
    const rates=survivalDrainRates(state)
    for(const k of ['hunger','hydration'])if(Number.isFinite(s[k]))s[k]=max(0,s[k]-.6*rates[k]*seconds)
    if(Number.isFinite(s.time))s.time+=seconds
  }
  return {hours:h,seconds,rest,interrupted:!!interrupted}
}
