// The infected as a population instead of a wave counter. Three layers share
// one survival clock: residents who react to sound and light, districts that
// stay quiet for a while once cleared, and rare migrations that announce
// themselves before they walk the valley's real roads.
//
// Nothing here touches a body, a mesh or the DOM. Whoever owns the actors asks
// what they can hear, whether a slot may refill and where the pack is heading.
// Every time is in seconds of `survived`, the clock the horde already uses.
import {clamp,smooth,posts} from './land.js'
import {dayLength} from './weather.js'
import {branch,ruralRoads} from './road-network.js'
import {portDistance,creekDistance,millDistance,ridgeDistance} from './urban-roads.js'

const {min,max,abs,hypot,floor,ceil,round,sin,cos,atan2,sqrt,exp,imul,PI}=Math

// A wave that never comes. Infinity turns into null in a JSON save, and null
// compares as "already due".
export const NEVER=1e7

// ---- Sound ----
// `hold` is how long the sound can be noticed and `interest` how long someone
// who noticed it keeps looking. `heat` is the disturbance left in the district,
// per event or, for a continuous sound, per second.
const sound=(radius,priority,more)=>Object.freeze({radius,priority,hold:.6,interest:8,heat:0,
  quiet:false,sharp:false,continuous:false,lure:false,...more})
const profiles={
  crouchStep:sound(6,1,{quiet:true,interest:4}),
  walkStep:sound(16,1,{quiet:true,interest:6}),
  sprintStep:sound(30,2,{quiet:true}),
  chopAxe:sound(36,2,{quiet:true,sharp:true,interest:12,heat:.002}),
  containerSearch:sound(10,1,{quiet:true,interest:6}),
  tinAlarm:sound(28,2,{quiet:true,sharp:true,interest:14,heat:.001}),
  bowShot:sound(10,1,{quiet:true,sharp:true,interest:5}),
  wagonDrive:sound(26,3,{quiet:true,continuous:true,hold:1.2,interest:9,heat:.0002}),
  jeepDrive:sound(38,3,{quiet:true,continuous:true,hold:1.2,interest:10,heat:.0003}),
  pickupDrive:sound(52,4,{continuous:true,hold:1.2,interest:12,heat:.0004}),
  carHorn:sound(95,5,{lure:true,hold:1.5,interest:26,heat:.015}),
  flare:sound(55,4,{lure:true,continuous:true,hold:35,heat:.0003}),
  pistolShot:sound(52,5,{sharp:true,interest:20,heat:.012}),
  rifleShot:sound(82,5,{sharp:true,interest:26,heat:.02}),
  generator:sound(42,3,{continuous:true,hold:2,interest:18,heat:.0005}),
  chainsaw:sound(105,6,{continuous:true,hold:1.5,interest:22,heat:.0016}),
  sawmill:sound(155,7,{continuous:true,hold:2,interest:30,heat:.003})
}
// The infected make one sound of their own. It is looked up by name like the
// others, but left out of the survey of what people do, so it is not listed.
Object.defineProperty(profiles,'howlerShriek',{value:sound(85,7,{duration:5,hold:5,interest:12})})
export const NOISE_PROFILES=Object.freeze(profiles)
const rainMask=.42,thunderMask=.55,thunderTime=3.5

// weatherAt leaves strikeAge at its last value after the bolt's own window has
// passed. createEcology times each strike itself and passes the age in here.
export const thundering=(weather,age=weather?.strikeAge??Infinity)=>
  (weather?.flash??0)>.05||age>=0&&age<thunderTime

// How far a sound carries. Steady rain covers the quiet ones. A gunshot cuts
// through rain, but like anything brief it can be hidden under a thunderclap.
export function acousticRadius(kind,weather,strikeAge){
  const p=NOISE_PROFILES[kind]
  if(!p)return 0
  let r=p.radius
  if(p.quiet)r*=1-rainMask*smooth(.12,.75,weather?.rain??0)
  if(p.sharp&&thundering(weather,strikeAge))r*=1-thunderMask
  return r
}

// Someone in plain view up close is always the target. Further off, a flare or
// a horn wins, and anyone out of sight is only ever as good as their last sound.
const plain=14
export function chooseTarget(noise,player,distance,sees,clock){
  const heard=noise&&noise.until>clock?noise:null
  if(sees&&player&&(distance<plain||!(heard?.lure&&heard.priority>=4)))
    return {kind:'player',x:player.x,z:player.z,priority:9}
  return heard?{kind:'noise',x:heard.x,z:heard.z,priority:heard.priority}:null
}

// ---- Light and the time of day ----
// Extra metres at which a light gives its owner away at night.
export const LIGHT_BONUS=Object.freeze({window:22,headlamp:28,flashlight:32,torch:34,blaze:36,headlights:45})
const redShare=.25,shieldShare=.35

export function dayPhase(weather){
  if((weather?.night??0)>.5)return 'night'
  return (weather?.day??1)>.55?'day':'twilight'
}
const on=v=>!!v&&(typeof v!=='object'||!!(v.running??v.lit??v.on??true))

// The brightest thing about a player, before the time of day is considered.
// `player.lit` is the lamp as drawn. Without it a null lamp means automatic.
// `env.fire` burns in the same place as the player, `env.exteriorFire` outside.
export function lightExposure(player,env={},weather){
  const sealed=!!(env.indoors&&env.shuttered)
  let most=on(env.exteriorFire)?LIGHT_BONUS.blaze:0
  if(sealed)return most
  if(on(env.stove)||on(env.fire))most=max(most,env.indoors?LIGHT_BONUS.window:LIGHT_BONUS.blaze)
  if(on(env.torch)||player?.torchLit)most=max(most,LIGHT_BONUS.torch)
  if(!player)return most
  const lamp=player.lit??(player.lamp===null?dayPhase(weather)!=='day':!!player.lamp)
  if(player.vehicle)return on(env.headlights??player.vehicle.headlights??lamp)?LIGHT_BONUS.headlights:most
  // A headlamp that is off, or not worn at all, leaves the shoulder lamp.
  const mode=env.headlamp??player.headlamp??player.headlampMode,worn=mode==='off'?null:mode
  const flashlight=env.flashlight??player.flashlight??(!worn&&lamp)
  if(on(flashlight))most=max(most,LIGHT_BONUS.flashlight*(env.shielded??player.shielded?shieldShare:1))
  if(worn&&player.lamp!==false)most=max(most,LIGHT_BONUS.headlamp*(worn==='red'?redShare:1))
  return most
}

const moods={
  day:{speedScale:.82,sightScale:.72,hearScale:.8,dark:0},
  twilight:{speedScale:.96,sightScale:.92,hearScale:.92,dark:.4},
  night:{speedScale:1.16,sightScale:1,hearScale:1.12,dark:1}
}
// The same reach a moving player already had in sense().
const posture=p=>p?.vehicle?min(46,19+abs(p.vehicle.speed??0)*1.9):p?.sprint>.35?33:p?.crouch>.45?9:20

// How the infected carry themselves now, and how far this player shows up.
// `spotted` still needs a clear line of sight from the caller.
export function perceptionProfile(weather,player,distToPlayer=Infinity,env={}){
  const phase=dayPhase(weather),{speedScale,sightScale,hearScale,dark}=moods[phase]
  const lightBonus=dark?lightExposure(player,env,weather)*dark:0
  const sightRange=posture(player)*sightScale+lightBonus
  return {phase,speedScale,sightScale,hearScale,lightBonus,sightRange,spotted:distToPlayer<sightRange}
}

// ---- Districts ----
// The printed grid of the paper map: columns A to J from the west, rows 1 to 8
// from the north, 100 m each.
export function sectorAt(x,z){
  return 'ABCDEFGHIJ'[clamp(floor((x+400)/100),0,9)]+(clamp(floor((z+400)/100),0,7)+1)
}
export const zones=['city','town','village','forest','camp','ridge','pier']
export function zoneAt(x,z){
  if(max(abs(x+222)-23,abs(z-143)-51)<6)return 'pier'
  if(portDistance(x,z)<8)return 'city'
  if(creekDistance(x,z)<8)return 'town'
  if(millDistance(x,z)<8)return 'village'
  if(ridgeDistance(x,z)<12)return 'ridge'
  return posts.some(p=>max(abs(x-p.x),abs(z-p.z))<22)?'camp':'forest'
}
const heatLife=600

// ---- Migration corridors ----
const rural=Object.fromEntries(ruralRoads.map(r=>[r.id,r.points]))
const coast=(from,to)=>rural.coast.filter(([x])=>x>from&&x<to)
const back=list=>[...list].reverse()
function corridor(id,from,to,via,stops,line){
  // Keep the bends but not the two-metre survey spacing.
  const waypoints=[line[0]]
  for(const p of line.slice(1,-1)){
    const q=waypoints.at(-1)
    if(hypot(p[0]-q[0],p[1]-q[1])>=8)waypoints.push(p)
  }
  waypoints.push(line.at(-1))
  const along=[0]
  for(let i=1;i<waypoints.length;i++){
    const [x,z]=waypoints[i],[u,v]=waypoints[i-1]
    along.push(along[i-1]+hypot(x-u,z-v))
  }
  return Object.freeze({id,from,to,via,stops,waypoints,along,length:along.at(-1)})
}
const crossroads=[56.5,branch(56.5)]
export const MIGRATION_CORRIDORS=Object.freeze([
  corridor('port-to-coast','Port Blackpine','the crossroads','Port Avenue',
    [[-130,-110],[-130,branch(-130)],crossroads],
    [[-130,-110],...rural.port,...coast(-130,56.5),crossroads]),
  corridor('coast-east','Pier 7','the Mill Creek turn','the coastal highway',
    [[-180,branch(-180)],[-50,branch(-50)],crossroads,[158,branch(158)]],
    [[-180,branch(-180)],...coast(-180,158),[158,branch(158)]]),
  corridor('link-corridor','Port Blackpine','Mill Creek','the link road',
    [[-70,-146],[155,-85]],
    [[-70,-146],...rural.link,[155,-85]]),
  // The breach in the fence is east of the track. The pack crosses the woods
  // to reach it, then keeps to the gravel.
  corridor('logging-north','the south cordon','the mill bend','the logging track',
    [[160,340],[158,207],[60,173],crossroads],
    [[160,340],...back(rural.logging.filter(([,z])=>z<321)),[158,207],...back(rural.bend)])
])
const corridorById=id=>MIGRATION_CORRIDORS.find(c=>c.id===id)

export function corridorPoint(c,s){
  const {waypoints,along}=c
  s=clamp(s,0,c.length)
  let i=1
  while(i<along.length-1&&along[i]<s)i++
  const [x,z]=waypoints[i-1],[u,v]=waypoints[i],span=along[i]-along[i-1]||1,t=(s-along[i-1])/span
  return {x:x+(u-x)*t,z:z+(v-z)*t,dx:(u-x)/span,dz:(v-z)/span}
}
export function corridorDistance(c,x,z){
  let best=Infinity
  for(let i=1;i<c.waypoints.length;i++){
    const [a,b]=c.waypoints[i-1],[u,v]=c.waypoints[i],dx=u-a,dz=v-b
    const t=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1))
    best=min(best,hypot(x-a-t*dx,z-b-t*dz))
  }
  return best
}
// Degrees clockwise from map north, which is -Z. Same as the brass compass.
export const bearingTo=(from,to)=>(atan2(to.x-from.x,from.z-to.z)*180/PI+360)%360
export const compassPoint=deg=>['N','NE','E','SE','S','SW','W','NW'][round(deg/45)%8]

// ---- Bases ----
// Metres at which a passing pack turns on a building: a sealed dark one only
// when it stands in their way, an ordinary quiet one at the policy distance.
const across=18,passing=45,farthest=160,packHearing=1.75
const machines=['generator','sawmill','chainsaw']
const reachOf=b=>max(b.halfX??3,b.halfZ??3)
const inside=(b,p)=>abs(p.x-b.x)<=(b.halfX??3)&&abs(p.z-b.z)<=(b.halfZ??3)

// What a base gives away. A base is {id,x,z,halfX,halfZ} with the optional
// states generator, sawmill, chainsaw, exteriorFire, stove and shuttered.
export function siteExposure(base,{players=[],noises=[],weather}={}){
  const near=reachOf(base)+12
  let loud=0,bright=0,outside=false,attended=!!base.attended
  for(const kind of machines)if(on(base[kind]))loud=max(loud,acousticRadius(kind,weather))
  for(const n of noises){
    if(!n.lure&&n.priority>=2&&hypot(n.x-base.x,n.z-base.z)<near)loud=max(loud,n.radius)
  }
  const blaze=on(base.exteriorFire)
  if(blaze)bright=LIGHT_BONUS.blaze
  if(on(base.stove)&&!base.shuttered)bright=max(bright,LIGHT_BONUS.window)
  for(const p of players){
    if(hypot(p.x-base.x,p.z-base.z)>=near)continue
    const indoors=p.indoors??inside(base,p)
    attended=true
    if(!indoors)outside=true
    bright=max(bright,lightExposure(p,{indoors,shuttered:base.shuttered},weather))
  }
  // Smoke and movement still show by day, just not from as far.
  const phase=dayPhase(weather)
  bright*=phase==='night'?1:phase==='twilight'?.7:.35
  const hidden=!loud&&!bright&&!outside&&base.shuttered===true
  return {attended,loud,bright,hidden,emitter:loud>0||blaze,
    reach:hidden?across:clamp(max(loud*packHearing,bright*2),passing,farthest)}
}
// Nobody loses a base they are not at, unless they left something running or
// burning, or a migration is walking right past it.
export const mayRaid=(exposure,packDistance=Infinity)=>
  exposure.attended||exposure.emitter||packDistance<=passing

// ---- The engine ----
// A column on the move listens harder than a lone resident, but only a sound
// worth leaving the road for turns its head.
const packEar=1.3,packAlert=4
const vanguard=.6,siegeTime=200,patience=40,fadeTime=95,overrun=75
const finite=(v,other=0)=>Number.isFinite(v)?v:other
const sane=(o,fields)=>!!o&&fields.split(' ').every(k=>Number.isFinite(o[k]))
const plainId=v=>v&&typeof v==='object'?v.id??null:v??null
const copy=v=>v==null?null:JSON.parse(JSON.stringify(v))

export function createEcology({mode='survival',seed=1,emit=()=>{}}={}){
  let clock,noiseClock,weather,noises,order,strike,strikeAt
  let districts,index,nextAt,previous,pack,packClock,crowd,relays
  // Migrations are drawn from the seed and their number, so a resumed run
  // meets the same ones and there is no random stream to store.
  function roll(salt,n=index){
    let v=(imul(n+1,0x9e3779b1)^imul(salt+17,0x5bd1e995)^seed)>>>0
    v=imul(v^(v>>>16),0x85ebca6b);v=imul(v^(v>>>13),0xc2b2ae35)
    return ((v^(v>>>16))>>>0)/4294967296
  }
  const classic=()=>mode==='classic'
  function reset(options={}){
    if(options.mode)mode=options.mode==='classic'?'classic':'survival'
    if(Number.isFinite(options.seed))seed=options.seed
    clock=noiseClock=packClock=finite(options.clock)
    weather=null;noises=[];order=0;strike=null;strikeAt=-Infinity
    districts=new Map();index=0;previous=pack=null;crowd=[];relays=[]
    nextAt=(3.5+roll(1))*dayLength
    // A run saved before there were migrations still gets a day of notice.
    if(clock>nextAt-dayLength)nextAt=clock+(1+roll(2))*dayLength
  }
  const tick=time=>{if(Number.isFinite(time))clock=time}

  // ---- Sound ----
  function observe(w){
    if(w)weather=w
    if(!weather)return Infinity
    if(weather.strike===undefined)return weather.strikeAge??Infinity
    if(weather.strike!==strike){
      strike=weather.strike
      strikeAt=strike>=0?clock-(weather.strikeAge??0):-Infinity
    }
    return clock-strikeAt
  }
  // Options: `by` (whose sound, a crew slot), `key` (one lasting source, such
  // as a generator's id), `duration`, `scale` for a muffled one, `weather`.
  function emitNoise(kind,x,z,options={}){
    const p=NOISE_PROFILES[kind]
    if(!p||!Number.isFinite(x+z))return null
    const age=observe(options.weather)
    const radius=acousticRadius(kind,weather,age)*(options.scale??1)
    const until=clock+(options.duration??p.hold),by=plainId(options.by),key=options.key??null
    if(!p.continuous)disturb(x,z,p.heat)
    // A stream of steps or shots stays one sound that moves with its source.
    // Two flares thrown apart are two sounds.
    let n=noises.find(o=>o.kind===kind&&o.until>clock&&
      (key!=null?o.key===key:o.key==null&&o.by===by&&hypot(o.x-x,o.z-z)<6))
    if(n)n.until=max(n.until,until)
    else{
      if(noises.length>=64)noises.splice(noises.reduce((low,o,i)=>o.priority<noises[low].priority?i:low,0),1)
      noises.push(n={id:++order,kind,by,key,priority:p.priority,lure:p.lure,until})
    }
    // A shot under thunder does not take back the clear one just before it.
    Object.assign(n,{x,z,radius:p.continuous?radius:max(n.radius??0,radius)})
    // A shot is over before the next look around, so a pack hears it now.
    if(pack?.phase==='transit'&&n.priority>=packAlert){
      const ear=pack.van??pack
      if(hypot(x-ear.x,z-ear.z)<n.radius*packEar)provoke(stimulus(n))
    }
    return n
  }
  // A flare picked up or a generator switched off falls silent at once.
  function silence(key){noises=noises.filter(n=>n.key!==key)}
  function updateNoises(time,w){
    tick(time);observe(w)
    const dt=clock-noiseClock
    if(dt>0)for(const n of noises){
      const p=NOISE_PROFILES[n.kind]
      if(p.continuous)disturb(n.x,n.z,p.heat*max(0,min(clock,n.until)-noiseClock))
    }
    noiseClock=clock
    if(noises.some(n=>n.until<=clock))noises=noises.filter(n=>n.until>clock)
    return noises
  }
  // What an infected at x, z would go and look at: always a place, never the
  // player who made the sound.
  function strongestNoiseNear(x,z,{hearing=1,minPriority=0}={}){
    let best=null,rank=0
    for(const n of noises){
      if(n.until<=clock||n.priority<minPriority)continue
      const reach=n.radius*hearing,d=hypot(n.x-x,n.z-z)
      if(d>=reach)continue
      const value=n.priority+(1-d/reach)*.99
      if(value>rank){rank=value;best=n}
    }
    return best&&stimulus(best)
  }
  const stimulus=({x,z,until,priority,lure,kind})=>
    ({x,z,until:max(clock+NOISE_PROFILES[kind].interest,until),priority,lure,kind})

  function perceive(w,player,distance,env){
    if(!classic())return perceptionProfile(w??weather,player,distance,env)
    const sightRange=posture(player)
    return {phase:dayPhase(w??weather),speedScale:1,sightScale:1,hearScale:1,lightBonus:0,sightRange,spotted:distance<sightRange}
  }
  // One perception tick for one actor. Remembers what it heard in `a.noise`
  // and returns where to go, or null to carry on wandering.
  function attend(a,player,distance,sees,env){
    const {hearScale}=perceive(null,player,distance,env)
    const heard=strongestNoiseNear(a.x,a.z,{hearing:hearScale})
    if(a.noise&&a.noise.until<=clock)a.noise=null
    if(heard&&(!a.noise||heard.priority>=a.noise.priority))a.noise=heard
    // Nothing there after all. Look around a moment, then lose interest.
    else if(a.noise&&!a.noise.lure&&hypot(a.noise.x-a.x,a.noise.z-a.z)<2.2)a.noise.until=min(a.noise.until,clock+2.5)
    return chooseTarget(a.noise,player,distance,sees,clock)
  }

  // ---- Districts ----
  function district(id){
    let d=districts.get(id)
    if(!d)districts.set(id,d={kills:0,returned:0,clearedUntil:0,returnAt:0,heat:0,heatAt:clock})
    return d
  }
  const heatOf=d=>d?d.heat*exp(-max(0,clock-d.heatAt)/heatLife):0
  function disturb(x,z,amount){
    if(!(amount>0))return
    for(const id of [sectorAt(x,z),zoneAt(x,z)]){
      const d=district(id)
      d.heat=min(1,heatOf(d)+amount);d.heatAt=clock
    }
  }
  function clear(id){
    const d=district(id)
    if(clock>=d.clearedUntil)d.kills=d.returned=0
    d.kills++
    d.clearedUntil=max(d.clearedUntil,clock+dayLength*(1.5+.5*min(1,(d.kills-1)/4)))
    d.returnAt=d.clearedUntil
  }
  // Pass the fallen actor. A resident lured across a boundary still empties the
  // district it came from. `by` is the player responsible, if anyone was.
  function recordKill(a,by,time){
    tick(time)
    if(classic())return
    const here=sectorAt(a.x,a.z),home=sectorAt(a.startX??a.homeX??a.x,a.startZ??a.homeZ??a.z)
    const migrant=a.migrant!=null&&!!pack&&pack.phase!=='warning'
    clear(here)
    if(!migrant&&home!==here)clear(home)
    district(zoneAt(a.x,a.z)).kills++
    if(!migrant)return
    pack.strength=max(0,pack.strength-1)
    // Whoever kills one at arm's length has been seen by the rest. An arrow
    // from the trees has not.
    if(pack.phase==='transit'&&by&&hypot(by.x-a.x,by.z-a.z)<20)provoke({x:by.x,z:by.z,until:clock+20,priority:5,lure:false,kind:'fight'})
  }
  function canRespawnAt(x,z,time){
    tick(time)
    if(classic())return true
    const d=districts.get(sectorAt(x,z))
    return !d?.kills||clock>=d.returnAt
  }
  // Call when a slot is refilled. Stragglers come back one at a time, sooner
  // where there is still a racket to follow.
  function recordReturn(x,z,time){
    tick(time)
    const d=districts.get(sectorAt(x,z))
    if(classic()||!d?.kills||clock<d.clearedUntil)return
    if(++d.returned>=d.kills){d.kills=d.returned=0;return}
    d.returnAt=clock+dayLength*.11*(1-.5*heatOf(d))
  }
  // 0 while a district is clear, 1 where nothing has happened to it.
  function respawnPressure(x,z){
    const d=districts.get(sectorAt(x,z))
    if(classic()||!d?.kills)return 1
    return clock<d.clearedUntil?0:.25+.75*d.returned/d.kills
  }
  // Somewhere along a road, outside the district, for a straggler to walk home
  // from. `ok(x,z)` decides whether a body can appear there unseen.
  function stragglerEntry(homeX,homeZ,ok=()=>true){
    const home=sectorAt(homeX,homeZ)
    return roadside.map(([x,z])=>({x,z,homeX,homeZ,d:hypot(x-homeX,z-homeZ)}))
      .filter(p=>p.d>55&&p.d<260&&sectorAt(p.x,p.z)!==home)
      .sort((a,b)=>a.d-b.d).find(p=>ok(p.x,p.z))??null
  }
  // Disturbance from 0 to 1, by position, or by sector or zone name.
  const districtHeat=(x,z)=>heatOf(districts.get(typeof x==='string'?x:sectorAt(x,z)))
  function districtStatus(x,z){
    const sector=sectorAt(x,z),zone=zoneAt(x,z),d=districts.get(sector)
    return {sector,zone,kills:d?.kills??0,zoneKills:districts.get(zone)?.kills??0,
      heat:heatOf(d),pressure:respawnPressure(x,z),clearedUntil:d?.kills?d.clearedUntil:0}
  }

  // ---- Migrations ----
  // A noisy stretch of road is the likelier one, the last one used the least.
  function chooseCorridor(){
    const weights=MIGRATION_CORRIDORS.map(c=>{
      let heat=0
      for(const [x,z] of c.waypoints)heat=max(heat,districtHeat(x,z))
      return (1+3*heat)*(c.id===previous?.corridor?.2:1)
    })
    let left=roll(3)*weights.reduce((a,b)=>a+b)
    return MIGRATION_CORRIDORS[weights.findIndex(w=>(left-=w)<0)]??MIGRATION_CORRIDORS[0]
  }
  // 2.5 to 4.5 minutes. A clock that jumped past the start still gets them.
  const lead=()=>150+120*roll(4)
  function announce(){
    const c=chooseCorridor(),size=min(24,10+2*min(5,index)+3*max(0,crowd.length-1)+floor(3*roll(5)))
    const [x,z]=c.waypoints[0]
    pack={number:index+1,phase:'warning',corridor:c.id,warnedAt:clock,arriveAt:max(nextAt,clock+150),
      duration:185+50*roll(6),transitAt:0,s:0,x,z,size,strength:size,behavior:'gather',
      van:null,lure:null,site:null,siegeAt:0,seenAt:0,fadeAt:0,outcome:null}
    tellAll()
  }
  function tellAll(change='phase'){emit('migration',{change,...activeMigration()})}
  function behave(name){
    if(pack.behavior===name)return
    pack.behavior=name;tellAll('behavior')
  }
  function disperse(outcome){
    Object.assign(pack,{phase:'dissipating',fadeAt:clock,outcome,van:null,lure:null,site:null,behavior:'scatter'})
    tellAll()
  }
  function finish(){
    previous={corridor:pack.corridor,number:pack.number,outcome:pack.outcome,survivors:pack.strength}
    nextAt=max(pack.arriveAt+dayLength*(3+2*roll(7)),clock+dayLength)
    index++;pack=null
    emit('migration',{change:'phase',phase:'idle',...previous})
  }
  // A sound made at a base points at the base. Anything else is a place to
  // send the front of the column. A lure is never mistaken for a home.
  function provoke(noise,bases=pack.bases??[]){
    if(!noise.lure){
      const site=bases.find(b=>hypot(noise.x-b.x,noise.z-b.z)<reachOf(b)+12)
      if(site){
        if(!pack.lure?.lure)besiege(site)
        return
      }
    }
    if(pack.lure&&pack.lure.priority>noise.priority&&pack.lure.until>clock)return
    pack.van??={x:pack.x,z:pack.z}
    pack.lure={x:noise.x,z:noise.z,until:noise.until,priority:noise.priority,lure:noise.lure}
    behave('divert')
  }
  function besiege(base){
    if(pack.site)return
    Object.assign(pack,{site:{id:base.id??null,x:base.x,z:base.z},siegeAt:clock,seenAt:clock,van:null,lure:null})
    behave('siege')
  }
  function toward(from,to,step,gap=0){
    const dx=to.x-from.x,dz=to.z-from.z,d=hypot(dx,dz)
    if(d<=gap+.01)return 0
    const k=min(step,d-gap)/d
    from.x+=dx*k;from.z+=dz*k
    return d-gap-min(step,d-gap)
  }
  function march(dt,bases){
    const c=corridorById(pack.corridor),speed=c.length/pack.duration
    const ear=pack.van??pack,heard=strongestNoiseNear(ear.x,ear.z,{hearing:packEar,minPriority:packAlert})
    if(heard)provoke(heard,bases)
    if(pack.lure&&clock>=pack.lure.until)pack.lure=null
    if(pack.van){
      if(pack.lure)toward(pack.van,pack.lure,dt*max(1.8,speed*1.4),1.5)
      else if(toward(pack.van,pack,dt*max(1.8,speed*1.4),4)<.1){
        pack.van=null
        behave(pack.site?'siege':'march')
      }
    }
    if(pack.site){
      const base=bases.find(b=>(b.id??null)===pack.site.id)
      toward(pack,pack.site,dt*speed*1.2,7)
      if(base&&!siteExposure(base,{players:crowd,noises,weather}).hidden)pack.seenAt=clock
      if(clock-pack.seenAt>patience)disperse('lost interest')
      else if(clock-pack.siegeAt>siegeTime)disperse('spent')
      return
    }
    // The rest of the column drags its feet while the front is away.
    pack.s=min(c.length,pack.s+dt*speed*(pack.van?.3:1))
    const p=corridorPoint(c,pack.s)
    pack.x=p.x;pack.z=p.z
    // A burning lure holds everyone's attention, even next to a lit house.
    if(!pack.lure?.lure){
      let best=null,closest=1
      for(const base of bases){
        const d=hypot(base.x-pack.x,base.z-pack.z),seen=siteExposure(base,{players:crowd,noises,weather})
        if(d>seen.reach||!mayRaid(seen,d)||d/seen.reach>closest)continue
        best=base;closest=d/seen.reach
      }
      if(best){besiege(best);return}
    }
    if(pack.s>=c.length)disperse('passed')
    else if(clock-pack.transitAt>pack.duration+overrun)disperse('scattered')
  }
  // `players` are those who can be hunted, `bases` see siteExposure, `relays`
  // the outposts' {x,z,powered}. Call it as often as the horde schedule.
  function stepMigration(time,{players,bases=[],weather:w,relays:r}={}){
    if(players)crowd=players
    if(r)relays=r
    if(w)weather=w
    if(classic()){tick(time);packClock=clock;return null}
    // A long gap, such as a night slept through, is walked a second at a time.
    const end=finite(time,clock)
    let from=min(packClock,end)
    if(pack)pack.bases=bases
    if(end-from>3*dayLength)from=end-3*dayLength
    while(from<end-1e-9){
      const dt=min(1,end-from)
      clock=from=from+dt
      if(!pack){
        if(clock<nextAt-lead()){
          // Nothing to do until the warning, so go straight to it.
          from=min(end,max(from,nextAt-lead()));clock=from
          if(from<nextAt-lead())break
        }
        announce();pack.bases=bases
      }else if(pack.phase==='warning'){
        if(clock>=pack.arriveAt){
          // The head of the column sets off with everyone else behind it.
          const s=ceil(pack.size/3)*2.6,{x,z}=corridorPoint(corridorById(pack.corridor),s)
          Object.assign(pack,{phase:'transit',transitAt:clock,behavior:'march',s,x,z})
          tellAll()
        }
      }else if(pack.phase==='transit'){
        if(pack.strength<=0)disperse('destroyed')
        else march(dt,bases)
      }else if(clock-pack.fadeAt>=fadeTime)finish()
    }
    clock=packClock=end
    return pack?activeMigration():null
  }
  const fading=()=>pack.phase==='dissipating'?clamp((clock-pack.fadeAt)/fadeTime):0
  // The state of the migration as one listener would notice it, or null.
  function activeMigration(listener=crowd[0]){
    if(!pack)return null
    const c=corridorById(pack.corridor),{phase}=pack
    const from=listener??{x:crossroads[0],z:crossroads[1]},head=pack.van??pack
    const bearingDeg=bearingTo(from,head),distance=hypot(head.x-from.x,head.z-from.z)
    return {number:pack.number,phase,corridor:pack.corridor,from:c.from,to:c.to,via:c.via,
      x:pack.x,z:pack.z,vanguard:pack.van?{...pack.van}:null,site:pack.site?{...pack.site}:null,
      behavior:pack.behavior,size:pack.size,strength:ceil(pack.strength*(1-fading())),outcome:pack.outcome,
      bearingDeg,compass:compassPoint(bearingDeg),distance,
      eta:phase==='warning'?max(0,pack.arriveAt-clock):0,
      progress:phase==='transit'?pack.s/c.length:phase==='warning'?0:1,
      birdsSilent:phase!=='dissipating',
      // Louder as they gather, loudest as they pass, gone when they thin out.
      groans:phase==='warning'?.15+.35*smooth(pack.warnedAt,pack.arriveAt,clock):
        phase==='transit'?clamp(1.1-distance/260,.2,1):.2*(1-fading()),
      radioMessage:radioWarning(listener)?.text??null}
  }
  // Only a warning is broadcast, and only to someone who can receive it: they
  // carry a radio, or the outpost nearest to them is back on the air.
  function radioWarning(player=crowd[0],{radio,relays:list=relays}={}){
    if(pack?.phase!=='warning'||!player)return null
    const carried=radio??!!(player.radio||player.bag?.count?.('radio'))
    let nearest=null,best=Infinity
    for(const r of list){
      const d=hypot(r.x-player.x,r.z-player.z)
      if(d<best){best=d;nearest=r}
    }
    const relay=!!(nearest?.restored??nearest?.powered)
    if(!carried&&!relay)return null
    const c=corridorById(pack.corridor),bearingDeg=bearingTo(player,pack)
    const eta=max(0,pack.arriveAt-clock),minutes=max(1,round(eta/60))
    return {corridor:c.id,bearingDeg,eta,static:relay?.25:.6,
      text:`Large group leaving ${c.from}, bearing ${String(round(bearingDeg)%360).padStart(3,'0')}. `+
        `Moving by ${c.via} to ${c.to} in about ${minutes} min. Go dark or stay clear.`}
  }
  // Where pack member `i` should walk now, or null once it has been let go.
  // The first of them are the vanguard and follow a lure.
  function marchTarget(i){
    if(!pack||pack.phase==='warning'||i>=pack.size*(1-fading()))return null
    const turn=i*2.399
    if(pack.van&&i<ceil(pack.size*vanguard)){
      const r=.9*sqrt(i+.5)
      return {x:pack.van.x+r*sin(turn),z:pack.van.z+r*cos(turn),behavior:'divert'}
    }
    if(pack.site){
      const r=4+i%4*1.5
      return {x:pack.site.x+r*sin(turn),z:pack.site.z+r*cos(turn),behavior:'siege'}
    }
    const p=corridorPoint(corridorById(pack.corridor),pack.s-floor(i/3)*2.6)
    const side=(i%3-1)*1.9+.5*sin(turn)
    return {x:p.x-p.dz*side,z:p.z+p.dx*side,behavior:pack.behavior}
  }
  // For anything outside a migration that wants to send infected at a base.
  function canRaid(base,players=crowd){
    if(classic())return true
    const d=pack?.phase==='transit'?hypot(base.x-pack.x,base.z-pack.z):Infinity
    return mayRaid(siteExposure(base,{players,noises,weather}),d)
  }

  function update(time,{weather:w,...world}={}){
    updateNoises(time,w)
    return stepMigration(time,world)
  }

  // Classic keeps the arcade timer: a minute, then 85 s closing in to 38 s.
  const nextWaveAt=(time=clock)=>!classic()?NEVER:time<=0?60:time+max(38,85-47*clamp(time/630))

  // Plain JSON for the run save and for a guest who has to follow the host.
  function save(){
    const {bases,...moving}=pack??{}
    return {version:1,mode,seed,clock,index,nextAt,previous:copy(previous),pack:pack?copy(moving):null,
      noises:copy(noises.filter(n=>n.until>clock)),districts:[...districts].map(([id,d])=>[id,{...d}])}
  }
  function load(data,time){
    if(!data||data.version!==1||!Number.isFinite(data.clock)||!Number.isFinite(data.nextAt)){
      reset({clock:time})
      return false
    }
    reset({mode:data.mode,seed:data.seed,clock:data.clock})
    index=max(0,floor(finite(data.index)));nextAt=data.nextAt;previous=copy(data.previous)
    if(sane(data.pack,'warnedAt arriveAt duration transitAt s x z size strength')&&corridorById(data.pack.corridor)&&
      ['warning','transit','dissipating'].includes(data.pack.phase))pack=copy(data.pack)
    noises=copy((data.noises??[]).filter(n=>NOISE_PROFILES[n?.kind]&&sane(n,'x z radius until priority')))
    order=noises.reduce((n,o)=>max(n,finite(o.id)),0)
    districts=new Map((data.districts??[]).filter(e=>sane(e?.[1],'kills returned clearedUntil returnAt heat heatAt'))
      .map(([id,d])=>[id,{...d}]))
    tick(time)
    noiseClock=packClock=clock
    return true
  }
  reset()
  return {emitNoise,silence,updateNoises,strongestNoiseNear,perceptionProfile:perceive,attend,
    recordKill,canRespawnAt,recordReturn,respawnPressure,stragglerEntry,districtHeat,districtStatus,
    stepMigration,activeMigration,radioWarning,marchTarget,canRaid,
    update,nextWaveAt,save,load,reset,
    get mode(){return mode},get classic(){return classic()},get clock(){return clock},
    get noises(){return noises},get nextMigrationAt(){return classic()?NEVER:nextAt}}
}

const roadside=ruralRoads.flatMap(r=>r.points.filter((_,i)=>i%10===0))
