import './style.css'
import {readRun,checkpoint,restore,forget,readSquad,forgetSquad} from './run-save.js'
import brushCredits from './audio/brush/SOURCES.md?raw'
import ridgeCredits from './audio/snow/SOURCES.md?raw'
import fieldCredits from './audio/field/SOURCES.md?raw'
import infectedCredits from './audio/infected/SOURCES.md?raw'
import brakeCredits from './audio/braking/SOURCES.md?raw'
import sourceCredits from './audio/SOURCES.md?raw'
import {createWorld} from './world.js'
import {builderPanel,builderHint} from './build-hud.js'
import {guns,clockText} from './simulation.js'
import {fieldInstruments} from './instruments.js'
import {squadHud} from './squad-hud.js'
import {createSound,keepClips} from './sound.js'
import {baked} from './bake.js'
import {bindings,createControls,kbd,key} from './bindings.js'
import {goods} from './inventory.js'
import {createSession} from './net/session.js'
import {pickTransport} from './net/transport.js'
import {createTeam} from './coop.js'
import {callsigns,cleanLook,cleanName,looks,version} from './squad.js'

const $=id=>document.getElementById(id)
const canvas=$('game'),sounds=createSound()
const $deploy=$('deploy'),$hud=$('hud'),$fps=$('fps'),$pack=$('pack'),$injury=$('injury')
const $brief=$('brief'),$alt=$('alt'),$gun=$('gun'),$radio=$('radio'),$help=$('help')
const $instruments=$('instruments'),$status=$('status'),$stage=$('stage'),$grab=$('grab')
const instruments=fieldInstruments($instruments),roster=squadHud(document.body)
const construction=builderPanel($hud)
// The regular gauges read 0–100. Stamina is a fraction, and only joins
// them while the player is fighting or recovering with a blade in hand.
const stamina=document.createElement('div')
stamina.className='gauge'
stamina.style.setProperty('--paint','#bdd49a')
stamina.setAttribute('role','meter')
stamina.setAttribute('aria-label','Stamina')
stamina.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M18 1 5 19h10l-2 12 14-19H17Z"/></svg>'+
  '<div class="track"><i></i></div><b></b>'
const staminaBar=stamina.querySelector('i'),staminaValue=stamina.querySelector('b')
function exertion(s,show){
  if(!show||!s.melee||s.down||s.stow>.08||!(s.blocking||s.blockBlend>.1||s.charge>0||s.shoveAge<.44||s.stamina<.999)){
    if(stamina.parentNode)stamina.remove()
    return
  }
  if(!stamina.parentNode)$('vitals').append(stamina)
  const n=Math.round(100*s.stamina)
  if(staminaValue.textContent===String(n))return
  stamina.setAttribute('aria-valuenow',n)
  stamina.classList.toggle('low',n<=15)
  staminaValue.textContent=n
  staminaBar.style.transform='scaleX('+n/100+')'
}
const record='blackpine.best.v1',storage='riftline.blackpine.v1',badge='blackpine.profile.v1'
const options={worldMode:'survival',sensitivity:1,volume:.5,quality:'high',scale:100,fov:69,limit:240,
  motion:.84,lens:true,fps:false,fullscreen:true,hints:true,instruments:true,
  invert:false,toggleAim:false,toggleCrouch:false}
const read=name=>{try{return JSON.parse(localStorage.getItem(name)||'{}')??{}}catch{return {}}}
const write=(name,value)=>{try{localStorage.setItem(name,JSON.stringify(value))}catch{}}
Object.assign(options,read(storage))
if(options.worldMode!=='classic')options.worldMode='survival'
const any=list=>list[Math.floor(Math.random()*list.length)]
const known=read(badge),profile={name:cleanName(known.name,any(callsigns)),look:known.look?cleanLook(known.look):any(looks)}
write(badge,profile)
// Tests read the mode from the page as well.
const go=next=>{canvas.dataset.mode=mode=next;app.playing=next==='play'||next==='paused'}
const setHidden=(el,v)=>{if(el.hidden!==v)el.hidden=v}
let saved=null,saveAt=10,packAt=0,team=null,beat=null,beatUrl=null,savePending=false,paceBit=0
// Keep Chromium's unthrottled BeginMainFrame chain alive on skipped limiter ticks
// without drawing WebGL or busy-waiting (avoids the 17-21 ms no-damage rAF stall).
const pacer=document.createElement('div')
pacer.setAttribute('aria-hidden','true')
pacer.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;will-change:transform;contain:strict;opacity:.01'
document.body.append(pacer)
// loading, menu (laptop open, nothing at stake), play, paused (laptop open
// over a run) and outcome (laptop open after one).
let mode='loading',world,s,last=0,fpsTime=0,frames=0,next=0,prevHelp='',prevAlt='',prevGun='',prevRadio='',prevPack='',prevHurt=-1,prevPhase='',lastHud=0
const controls=createControls(bindings,options)
const locked=()=>document.pointerLockElement===canvas
const session=createSession({profile,transport:pickTransport(),build:version})

// ---- What the laptop shows and what its buttons do ----
const app={
  options,profile,session,saved:null,notice:'',outcome:null,playing:false,
  credits:[sourceCredits,infectedCredits,brakeCredits,fieldCredits,brushCredits,ridgeCredits].join('\n\n'),
  get clock(){return s?.weather?.clock??'08:15'},
  get squad(){return team?[{id:session.me,name:profile.name,health:s.health,down:s.down,phase:s.phase,kills:s.kills},...team.views]:null},
  setOption(name,value){
    if(!Object.hasOwn(options,name))return
    if(name==='worldMode'&&value!=='classic'&&value!=='survival')return
    options[name]=value
    if(name==='fullscreen'&&!value&&document.fullscreenElement)document.exitFullscreen().catch(()=>{})
    if(name==='scale'||name==='quality')world.resize()
    if(name==='limit')next=0
    write(storage,options)
    if(name==='worldMode')touch()
  },
  setProfile(change){
    if(change.name!==undefined)profile.name=cleanName(change.name,profile.name)
    if(change.look)profile.look=cleanLook(change.look)
    write(badge,profile);session.setProfile(profile);touch()
  },
  act:{
    solo(){session.leave();fresh();enter()},
    continue(){
      session.leave()
      try{if(!resumeRun(saved))newRun()}catch{newRun()}
      saveAt=s.survived+20;app.saved=saved=null
      enter()
    },
    host(){session.host()},
    join(code){session.join(code)},
    ready(on){session.setReady(on)},
    kick(id){session.kick(id)},
    start(continuing=false){
      const resume=continuing?readSquad():null
      forgetTeam()
      if(continuing){
        if(!resume||!resumeRun(resume)){app.savedSquad=null;touch();return}
      }else{forgetSquad();newRun()}
      saveAt=s.survived+10
      team=createTeam({world,session,sound:hear,over,resume})
      session.begin(player=>team.start(player,player.returning))
    },
    leave(){
      const out=!!team
      if(team?.host&&mode!=='outcome')checkpoint(s)
      session.leave();forgetTeam();if(out||mode!=='menu')menu();else touch()
    },
    resume(){enter()},
    restart(){fresh();enter()},
    menu(){if(!team)checkpoint(s);menu()},
    again(){
      if(!team){fresh();enter();return}
      if(!session.lobby())return
      forgetTeam();menu('lobby')
    },
    async copy(text){
      try{await navigator.clipboard.writeText(text);return true}catch{return false}
    }
  }
}
const touch=()=>world?.laptop?.touch()
const hear=(name,from,hit)=>sounds.remote(name,from,s,hit)
// Only a fresh drop takes its rules from this laptop. Saves and guests
// take theirs from the expedition they are joining.
function newRun(){s.setWorldMode(options.worldMode??'survival');world.restart()}
function fresh(){saveAt=10;app.saved=saved=null;forget();forgetTeam();newRun()}
// The two new shelters and their doors extend the Pine Ridge save layout.
// Leave their slots empty so a returning expedition gets the default state.
function resumeRun(data){
  const {doors,footprints}=world.landmarks
  if(data?.doors?.length===s.doors.length-doors.length&&
    data.stashes?.length===s.shelters.buildings.length-footprints.length){
    data.doors.length=s.doors.length
    data.stashes.length=s.shelters.buildings.length
  }
  return restore(world,data)
}
function forgetTeam(){
  team?.close();team=null;beat?.terminate();beat=null
  if(beatUrl){URL.revokeObjectURL(beatUrl);beatUrl=null}
}
function menu(page='home',notice=''){
  go('menu');app.outcome=null;app.notice=notice
  next=0
  tuck()
  saved=readRun();app.saved=saved?.player?{survived:saved.player.survived}:null
  app.savedSquad=readSquad()?.player?.survived??null
  world.restart()
  world.laptop.open(page)
}
// Put everything of the running game away so the laptop has the screen.
function tuck(){
  closePack()
  if(locked())document.exitPointerLock()
  s.clear();controls.clear();s.tending=null
  if(!team)sounds.pause()
  for(const el of [$injury,$instruments,$deploy,$hud,$fps,$pack,$grab])el.hidden=true
  $hud.classList.remove('gear')
  roster.refresh(s,false,true)
}
session.on('change',()=>{
  // The host has called everyone back to the lobby.
  if(team&&!team.host&&session.state==='lobby'){forgetTeam();menu('lobby')}
  touch()
})
session.on('begin',(data,{late})=>{
  if(session.role==='guest'){
    forgetTeam();world.restart(data.loot)
    team=createTeam({world,session,sound:hear,over})
    team.enter(data)
    if(late)s.tell('You are with '+(session.players.find(p=>p.host)?.name??'the host')+'\'s squad',4)
  }
  // Someone looking at another program still has to keep the valley going.
  try{
    beatUrl=URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)']))
    beat=new Worker(beatUrl)
    beat.onmessage=()=>{if(document.hidden)idle()}
  }catch{}
  enter()
})
session.on('lost',()=>{
  if(!team)return
  forgetTeam();menu('home',session.error)
})
function idle(){
  if(!team)return
  const now=performance.now(),dt=Math.min(.25,Math.max(0,(now-last)/1000))
  last=now
  team.frame()
  if(mode!=='menu')s.step(dt)
}

// Prompts rebuild themselves from the current keys on the next frame.
bindings.onChange(()=>{
  prevHelp=prevPack=''
  $deploy.textContent='Press '+key('deploy')+' to deploy the parachute now.'
})
navigator.keyboard?.getLayoutMap?.().then(map=>bindings.setLayout(map)).catch(()=>{})
// Keep browser shortcuts captured even after a rebind. A tap of Escape belongs
// to the game, while the browser still owns its long-press exit gesture.
function lockedKeyCodes(){
  return [...new Set([...bindings.codes(),'Escape','ControlLeft','ControlRight','ShiftLeft','ShiftRight',
    'KeyW','KeyA','KeyS','KeyD','KeyR','KeyT','KeyN','KeyF','KeyH','KeyP','KeyK','KeyM','KeyV','Tab',
    'Digit1','Digit2','Digit3','Digit4','Digit5','Digit6','Digit7','Digit8'])]
}
function holdKeys(){
  if(document.fullscreenElement)navigator.keyboard?.lock?.(lockedKeyCodes())?.catch?.(()=>{})
  else navigator.keyboard?.unlock?.()
}
document.addEventListener('fullscreenchange',holdKeys)
bindings.onChange(holdKeys)
// Looking through the gear. The mouse moves the hands instead of the view,
// so it stays captured. The world does not stop for it.
function openPack(){
  if(s.packOpen||s.phase!=='ground'||s.down||s.vehicle||s.ladder||s.mapProgress>0||s.mapOpen)return
  if(s.swimming||s.swimBlend>.08){s.tell('Not while swimming');return}
  s.trigger=s.tap=s.ads=s.stab=false;s.tending=null
  controls.settle(s)
  packAt=performance.now()
  s.press('Tab')
  world.gear.letGo();world.kit.centre()
  sounds.event('pack',s);hud()
}
function closePack(){
  // Raising a paper sheet can already have removed Tab from the simulation.
  const open=s.packOpen
  s.keys.delete('Tab');world.gear.letGo()
  s.closeContainer?.()
  if(open&&mode==='play'){sounds.event('pack',s);hud()}
}
const handling=()=>s.packOpen||s.packProgress>.3

function closeTopMenu(){
  if(world.gear?.offer){
    world.gear.offer=null;world.gear.refresh()
  }else if(s.packOpen){
    closePack();return true
  }else if(s.paper?.active||s.paper?.switching){
    // Notes, recipes and plans share the same sheet, including mid-turn.
    s.paper.close()
  }else if(s.build?.active){
    s.build.active=false;s.build.ghost=null
  }else if(s.mapOpen)s.mapOpen=false
  else if(s.binocularsActive)s.binocularsActive=false
  else if(s.searchState||s.chore||s.fishingState)s.searchState=s.chore=s.fishingState=null
  else return false
  hud()
  return true
}

// ---- Between the laptop and the valley ----
function pause(){
  if(mode!=='play')return
  const kept=checkpoint(s)
  go('paused');app.notice=kept?'Run saved in this browser.':''
  tuck()
  world.laptop.open('pause')
}
function enter(){
  if(mode==='loading')return
  escHandledAt=-Infinity
  go('play');app.notice='';app.outcome=null
  sounds.resume()
  s.clear();controls.clear()
  last=fpsTime=performance.now();frames=next=lastHud=0
  hud();shut()
}
// Sound, full screen and the mouse each cost a frame or two. The lid waits for
// them, so that it closes in one smooth movement.
const paint=()=>new Promise(resolve=>requestAnimationFrame(resolve))
async function shut(){
  await Promise.race([grab(),new Promise(resolve=>setTimeout(resolve,450))])
  await paint();await paint()
  if(mode==='play')world.laptop.close()
}
// The browser only hands over the mouse after a click, and not right after
// Esc. Until then the valley waits, or carries on without you in a squad.
let grabbing=false,escHandledAt=-Infinity
async function requestMouse(){
  try{await canvas.requestPointerLock?.()}catch{} // The next click can retry.
}
async function grab(){
  if(grabbing||locked())return
  grabbing=true
  try{
    const lock=requestMouse()
    const full=options.fullscreen&&document.fullscreenEnabled&&!document.fullscreenElement&&
      document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(()=>{})
    await full
    holdKeys()
    await lock
    if(!locked())await new Promise(r=>setTimeout(r,130))
  }catch{}
  grabbing=false
}
const waiting=()=>mode==='play'&&!team&&!locked()&&!grabbing
function over(data){
  if(mode==='menu')return
  if(team?.host)forgetSquad()
  go('outcome')
  const names=data.players.map(p=>p.name+' '+p.kills).join('   ·   ')
  app.outcome={title:'Squad lost',reason:'Nobody was left standing. Kills: '+names+'.',survived:data.survived,
    kills:data.players.reduce((n,p)=>n+p.kills,0),waves:data.wave,best:null,players:data.players}
  tuck();world.laptop.open('outcome')
}
function failed(){
  forget()
  go('outcome')
  canvas.dataset.phase=prevPhase='failed'
  const cold=s.failure==='cold',sick=s.failure==='sickness'
  const lost=cold||sick||s.failure==='infected'||s.failure==='exhausted'
  let best=s.survived
  if(lost)try{
    best=Math.max(best,Number(localStorage.getItem(record))||0)
    localStorage.setItem(record,String(best))
  }catch{}
  app.outcome={title:cold?'Lost to exposure':sick?'Lost to illness':lost?'Transmission lost':'Hard landing',
    survived:s.survived,kills:s.kills,waves:s.infected.horde.wave,best:lost?best:null,
    reason:cold?'The ridge cold claimed you. Build a fire, dry your gear, or layer up before climbing Pine Ridge.':
      sick?'The fever took its toll. Boil drinking water, cook game thoroughly, and treat sickness with a poultice.':
      lost?(s.failure==='exhausted'?'You ran out of supplies.':'The infected overwhelmed you.'):
      s.failure==='closed'?'The parachute never opened. Press '+key('deploy')+' again after jumping.':'The canopy needed more time to open. Deploy earlier on your next jump.'}
  tuck();world.laptop.open('outcome')
}
function groundHint(){
  if(s.transit)return ''
  if(s.sleeping)return s.worldPrompt()
  const job=s.searchState??s.chore
  if(job){
    const left=Math.max(0,job.duration-job.time)
    return job.label+(job.container?' · '+job.container.name:'')+' &nbsp; '+left.toFixed(1)+' s'
  }
  const line=s.fishingState
  if(line)return (line.bite-line.time<.8?'A tug on the line':'Line in the water')+' &nbsp; · &nbsp; '+kbd('use')+'Reel in'
  const action=s.wildlife.prompt()||builderHint(s)
  if(action)return action
  if(s.melee){
    if(s.blocking&&s.shoveAge>=.65&&s.stamina>=.15)return kbd('fire')+'Shove'
    if(s.charge>=.38&&s.stamina>=.14)return 'Release '+kbd('fire')+'for heavy strike'
  }
  const nearby=s.worldPrompt?.()||s.build.prompt?.()||s.harvest.prompt()
  if(nearby)return nearby
  const prompt=s.supplies.prompt(s)
  if(prompt)return kbd('use')+prompt
  const vehicle=s.fleet.prompt?.(s)
  if(vehicle)return vehicle
  const home=s.home()
  return home?.unclaimed?kbd('build')+'Build a footlocker to claim shelter':
    home&&!s.aim&&!s.base?kbd('base')+'Claim '+home.name+' as base':
    home?.stash&&!s.aim?kbd('pack')+'Access stash':
    home&&s.base!==home&&!s.aim?kbd('base')+'Move base to '+home.name:
    s.edge?'Quarantine line   /   Do not cross':s.landAge<8?kbd('use')+'Search &nbsp; · &nbsp; '+kbd('map')+'Map &nbsp; · &nbsp; '+kbd('pack')+'Inventory &nbsp; · &nbsp; '+kbd('axe')+'Crafting &nbsp; · &nbsp; '+kbd('build')+'Build':
    s.weapon!=='knife'&&s.ammo[s.weapon]===0&&s.reload<0?(s.reserveFor()?kbd('reload')+'Reload':
      (s.hard?'No '+goods[s.ammoId()].name:'Find ammo')+' &nbsp; · &nbsp; '+kbd('knife')+'Knife'):''
}
function hud(){
  // Nothing is written over the laptop while it is still being put away.
  const covered=world.laptop.progress>.12
  setHidden($grab,mode!=='play'||covered||locked()||grabbing)
  const map=s.mapOpen||s.mapProgress>0,ground=s.phase==='ground',cabin=s.phase==='cabin'
  const pack=ground&&!map&&!s.down&&handling(),lost=s.phase==='lost'
  const resting=!!(s.sleeping||s.transit)
  setHidden($deploy,!s.warning||covered)
  const hideHud=!!s.vehicle||!options.hints||map||covered
  setHidden($hud,hideHud)
  setHidden($fps,!!s.vehicle||!options.fps)
  instruments.refresh(s,options.instruments&&!map&&!resting&&!s.warning&&!lost&&!covered)
  exertion(s,ground&&!$instruments.hidden&&!pack)
  roster.refresh(s,options.instruments&&!map&&!resting,covered)
  setHidden($injury,!s.hurt)
  if(s.hurt){const hurt=Math.round(s.hurt*100)/100;if(hurt!==prevHurt){$injury.style.opacity=hurt;prevHurt=hurt}}
  const readingNote=s.notePage?.open
  const guide=s.crafting.open,reading=pack||guide||readingNote
  if(reading===$pack.hidden)$pack.hidden=!reading
  $hud.classList.toggle('gear',pack)
  if(reading){
    const text=readingNote?s.notePage.words():guide?s.crafting.words():world.gear.words()
    if(prevPack!==text){
      $pack.setAttribute('aria-label',readingNote?'Field notes':'Inventory and crafting')
      $pack.textContent=prevPack=text
    }
  }
  if(hideHud)return
  construction(s,ground&&!pack&&!s.down&&!resting)
  const hideRadio=resting||s.time>=s.messageEnd||!ground&&!team
  setHidden($brief,!cabin||!hideRadio)
  setHidden($alt,ground||lost)
  if(!ground&&!lost){
    const h=cabin?s.y-world.land.height(s.x,s.z):s.altitude
    const txt=Math.max(0,Math.round(h))+' m AGL'+(cabin?'':'\n'+Math.round(Math.abs(s.vy))+' m/s ↓')
    if(prevAlt!==txt){$alt.textContent=txt;prevAlt=txt}
  }
  const knife=s.weapon==='knife',hideGun=!ground||pack||resting||s.binocularsActive||s.bow||s.down||s.stow>.1||s.flashInfo<=0
  setHidden($gun,hideGun)
  if(!hideGun){
    const txt=s.axe?goods[s.axe].name:guns[s.weapon].name+(knife?'':'  '+s.ammo[s.weapon]+' / '+s.reserveFor()+
      (s.hard?'  '+goods[s.ammoId()].name:'')+(s.reload>=0?'  Reloading':''))
    if(prevGun!==txt){$gun.textContent=txt;prevGun=txt}
  }
  setHidden($radio,hideRadio)
  if(!hideRadio&&prevRadio!==s.message){$radio.textContent=s.message;prevRadio=s.message}
  // Helping a teammate comes before anything else within reach.
  const busy=lost||s.down||s.tending!==null||ground&&!!team?.reach(s)
  let hint=''
  if(!busy){
    if(pack)hint=s.packProgress>.9?world.gear.caption():''
    else if(cabin)hint=kbd('deploy')+'Jump &nbsp; · &nbsp; '+kbd('map')+'Field map'
    else if(s.phase==='fall')hint=s.warning?'':kbd('dive')+'Dive &nbsp; · &nbsp; '+kbd('deploy')+'Deploy parachute'
    else if(!ground)hint=s.phaseTime<6&&s.altitude>30?kbd('forward','left','back','right')+'Steer &nbsp; · &nbsp; '+kbd('deploy')+'Release chute &nbsp; · &nbsp; '+kbd('map')+'Map':''
    else hint=groundHint()
  }
  if(prevHelp!==hint){$help.innerHTML=hint;prevHelp=hint}
}
function frame(){
  requestAnimationFrame(frame)
  if(mode==='loading')return
  if(contextLost){
    if(team&&!document.hidden)idle()
    return
  }
  const now=performance.now()
  const limit=mode==='play'?options.limit:(options.limit?Math.min(options.limit,144):0)
  if(limit&&now+.55<next){
    pacer.style.transform=(paceBit^=1)?'translate3d(1px,0,0)':'translate3d(0,0,0)'
    return
  }
  const interval=limit?1000/limit:0
  next=interval?(next?Math.max(next+interval,now+interval*.49):now+interval):0
  const dt=Math.min(.09,Math.max(0,(now-last)/1000))
  last=now
  team?.frame()
  // Alone, the valley stands still behind the laptop. A squad's never does.
  const runs=team?mode!=='menu':mode==='menu'||mode==='play'&&!waiting()
  if(runs)s.step(dt)
  team?.flush?.()
  if(mode==='play'&&s.phase==='failed')failed()
  if(mode==='play'){
    if(now-lastHud>=40||$deploy.hidden===s.warning||prevPhase!==s.phase){
      hud();lastHud=now
      if(prevPhase!==s.phase){canvas.dataset.phase=prevPhase=s.phase}
    }
    instruments.turn(s)
    if((!team||team.host)&&s.survived>=saveAt&&!savePending){
      saveAt=s.survived+20;savePending=true
      const runSave=()=>{savePending=false;if(mode==='play')checkpoint(s)}
      if(window.requestIdleCallback)requestIdleCallback(runSave,{timeout:1500})
      else setTimeout(runSave,0)
    }
  }
  if(mode==='play'||team)sounds.update(s,options.volume)
  world.draw(runs?dt:0,dt)
  if(mode!=='play')return
  frames++
  if(now-fpsTime>550){
    if(options.fps)$fps.textContent=Math.round(frames*1000/(now-fpsTime))+' FPS'
    frames=0;fpsTime=now
  }
}

// Let the renderer rebuild GPU resources before drawing again. Keep a solo
// run paused so the player can take control when the picture comes back.
let contextLost=false
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault()
  contextLost=true
  pause()
  $stage.textContent='Graphics interrupted. Waiting for recovery. Reload if this persists.'
  $status.hidden=false
})
canvas.addEventListener('webglcontextrestored',()=>{
  requestAnimationFrame(()=>{
    contextLost=false
    if(mode==='loading')return
    world.resize()
    touch()
    last=performance.now();next=0
    $status.hidden=true
  })
})

// ---- Input ----
document.addEventListener('pointerlockchange',()=>{
  if(locked()){$grab.hidden=true;if(mode!=='play')document.exitPointerLock()}
  else if(mode==='play'&&!grabbing){
    // A browser can send both events for one Escape, or only release the mouse.
    const handled=performance.now()-escHandledAt<400
    escHandledAt=-Infinity
    if(!handled&&!closeTopMenu()){pause();return}
    // clear() drops Tab and the whole container. Dismissing a card should
    // leave the exact same inventory (including split stacks) underneath.
    const {packOpen,openContainer,containerView}=s
    s.clear();controls.clear()
    if(packOpen){
      s.keys.add('Tab')
      if(openContainer){s.openContainer=openContainer;s.containerView=containerView}
    }
    hud()
    if(handled)requestMouse()
  }
})
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
const activeRun=()=>mode==='play'||team&&mode==='paused'
window.addEventListener('beforeunload',e=>{
  if(!activeRun())return
  e.preventDefault()
  e.returnValue=''
  checkpoint(s)
})
window.addEventListener('pagehide',()=>{if(activeRun())checkpoint(s)})
window.addEventListener('blur',pause)
window.addEventListener('resize',()=>{if(!contextLost)world?.resize()})
document.addEventListener('contextmenu',e=>e.preventDefault())
const desk=()=>!contextLost&&mode!=='loading'&&mode!=='play'
function aim(e){world.laptop.pointer(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2)}
let woken=false
document.addEventListener('mousemove',e=>{
  if(desk()){aim(e);return}
  if(mode!=='play'||!locked())return
  if(s.paper.active)s.paper.active.move(e.movementX,e.movementY,innerWidth,innerHeight)
  else if(handling())world.kit.move(e.movementX,e.movementY)
  else s.look(e.movementX,options.invert?-e.movementY:e.movementY,options.sensitivity)
})
// Keys, mouse buttons and the wheel all take the same path from here.
function pressed(code,tap){
  const wasOpen=s.packOpen
  const ids=tap?controls.tap(s,code):controls.press(s,code)
  if(ids.includes('pause')){pause();return}
  if(ids.includes('pack')){if(s.packOpen)closePack();else openPack();return}
  // Turning to anything else puts the gear away first.
  if(wasOpen&&(!s.packOpen||ids.some(id=>id==='use'||id==='map'||id==='reload'&&!s.locker())))closePack()
  if(ids.includes('hints')){
    options.hints=!options.hints
    setHidden($hud,!!s.vehicle||!options.hints);write(storage,options)
  }
  if(ids.includes('deploy')||ids.includes('use')||ids.includes('jump')){
    hud()
    if(prevPhase!==s.phase)canvas.dataset.phase=prevPhase=s.phase
  }
}
document.addEventListener('mousedown',e=>{
  // Side buttons would otherwise walk back through the browser history.
  if(e.button>2)e.preventDefault()
  // Sound can only start with a click.
  if(!woken&&mode!=='loading'){woken=true;sounds.resume();if(mode!=='play')sounds.pause()}
  if(desk()){aim(e);world.laptop.down(e.button);return}
  if(mode!=='play')return
  if(!locked()){grab();return}
  if(handling()&&!s.paper.active){if(s.packProgress>.9)world.gear.down(e.button,e.shiftKey);if(e.button<3)return}
  pressed('Mouse'+e.button)
})
document.addEventListener('mouseup',e=>{
  if(mode!=='loading'&&e.button>2)e.preventDefault()
  if(!s)return
  if(desk())world.laptop.up(e.button)
  world.gear.up(e.button)
  controls.release(s,'Mouse'+e.button)
})
window.addEventListener('wheel',e=>{
  if(!e.deltaY)return
  if(desk())world.laptop.wheel(Math.sign(e.deltaY))
  else if(mode!=='play'||!locked())return
  else if(s.notePage?.open)s.notePage.cycle(Math.sign(e.deltaY))
  else if(handling())world.gear.wheel(Math.sign(e.deltaY))
  else pressed(e.deltaY<0?'WheelUp':'WheelDown',true)
})
window.addEventListener('keydown',e=>{
  if(desk()){if(world.laptop.key(e))e.preventDefault();return}
  if(mode!=='play')return
  if(!e.metaKey&&(!e.altKey||e.code.startsWith('Alt')))e.preventDefault()
  if(e.repeat)return
  if(e.code==='Escape'){
    if(closeTopMenu())escHandledAt=performance.now()
    else pause()
    return
  }
  if(s.notePage?.open&&(e.code==='ArrowLeft'||e.code==='ArrowRight')){
    s.notePage.cycle(e.code==='ArrowLeft'?-1:1)
    return
  }
  if(waiting()){if(e.code==='Enter'||e.code==='Space')grab();return}
  pressed(e.code)
})
document.addEventListener('keyup',e=>{
  if(!s)return
  if(mode==='play'&&e.code.startsWith('Alt'))e.preventDefault()
  controls.release(s,e.code)
  // Tap to open and close, or hold for a quick look.
  if(s.packOpen&&bindings.keysOf('pack').includes(e.code)&&performance.now()-packAt>420)closePack()
})
// The first time the browser draws the words over the picture takes it a while.
// Better now, behind the loading screen, than as the laptop closes.
async function rehearse(){
  const parts=[$hud,$instruments,...$hud.children,...$instruments.children].filter(el=>el.hidden)
  document.body.classList.add('rehearse')
  for(const el of parts)el.hidden=false
  instruments.refresh(s,true);$radio.textContent='Blackpine';$help.innerHTML=kbd('use')+'Ready'
  for(let i=0;i<4;i++)await paint()
  for(const el of parts)el.hidden=true
  document.body.classList.remove('rehearse')
  $radio.textContent=prevRadio='';prevHelp=''
}
async function start(){
  await paint()
  world=await createWorld(canvas,options,(...args)=>sounds.event(...args),text=>{if(!contextLost)$stage.textContent=text},app,
    name=>sounds.ui(name,options.volume))
  s=world.state
  s.openPack=openPack
  s.closePack=closePack
  await world.prepare()
  baked.clips.then(clips=>{if(clips)keepClips(clips)})
  world.gear.close=closePack
  document.body.append(world.laptop.root)
  // Where a control is in the window, for the check scripts.
  world.laptop.root.spot=id=>{
    const {laptop}=world
    if(!laptop.wanted||laptop.progress<.995||laptop.os.booting)return null
    const p=laptop.project(id)
    return p&&{x:(p.x+1)/2*innerWidth,y:(1-p.y)/2*innerHeight}
  }
  if(import.meta.env.DEV)window.game={world,session,app,get team(){return team}}
  world.draw(0)
  await rehearse()
  $status.hidden=!contextLost
  last=performance.now()
  menu()
  requestAnimationFrame(frame)
}
start().catch(error=>{
  console.error(error)
  $stage.textContent='Unable to start. Check WebGL 2 and hardware acceleration.'
  $status.querySelector('i').hidden=true
})
