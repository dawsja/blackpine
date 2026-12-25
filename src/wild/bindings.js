// Player-defined controls. The simulation keeps reading its own fixed codes
// (KeyW, Space, Digit1 and so on). This table says which physical key, mouse
// button or wheel direction produces each of them, and what prompts call it.
const storage='blackpine.keys.v1'
const FOOT=1,FLIGHT=2,DRIVE=4,ALL=7
const row=(id,name,when,sends,keys,note='')=>({id,name,when,sends,keys,note})
export const groups=[
  ['Movement',[
    row('forward','Forward',FOOT|FLIGHT,'KeyW',['KeyW']),
    row('back','Back',FOOT|FLIGHT,'KeyS',['KeyS']),
    row('left','Left',FOOT|FLIGHT,'KeyA',['KeyA']),
    row('right','Right',FOOT|FLIGHT,'KeyD',['KeyD'],'These four also steer the parachute'),
    row('jump','Jump',FOOT,'Space',['Space']),
    row('sprint','Sprint',FOOT,'ShiftLeft',['ShiftLeft','ShiftRight'],'Also swims faster and takes supplies back out of storage'),
    row('crouch','Crouch',FOOT,'KeyC',['KeyC','ControlLeft']),
    row('leanLeft','Lean left',FOOT,'KeyQ',['KeyQ']),
    row('leanRight','Lean right',FOOT,'LeanRight',['KeyE'],'May share a key with Use')
  ]],
  ['Weapons',[
    row('fire','Fire or slash',FOOT,'Fire',['Mouse0']),
    row('aim','Aim or block',FOOT,'Aim',['Mouse2']),
    row('reload','Reload',FOOT,'KeyR',['KeyR'],'With the inventory open in your base, stores ammo'),
    row('magazine','Check magazine',FOOT,'KeyI',['KeyI']),
    row('inspect','Inspect weapon',FOOT,'KeyF',['KeyF'],'Hold for guns, tap for the knife or axe'),
    row('primary','Primary weapon',FOOT,'Digit1',['Digit1']),
    row('secondary','Secondary weapon',FOOT,'Digit2',['Digit2']),
    row('pistol','Pistol',FOOT,'Digit3',['Digit3']),
    row('knife','Knife',FOOT,'Digit4',['Digit4']),
    row('next','Next weapon',FOOT,'Next',['WheelDown']),
    row('previous','Previous weapon',FOOT,'Previous',['WheelUp'])
  ]],
  ['Survival',[
    // Keep the original action id so saved crafting keys still work.
    row('axe','Crafting',FOOT,'KeyK',['KeyK'],'Click a drawing or use the wheel and Enter. Make an axe or split logs into planks.'),
    row('use','Use',FOOT|DRIVE,'KeyE',['KeyE'],'Doors, supplies, vehicles and skinning downed game'),
    row('pack','Inventory',FOOT,'Pack',['Tab'],'In your base this also opens the storage'),
    row('med','Use dressing',FOOT,'Digit5',['Digit5']),
    row('food','Eat food',FOOT,'Digit6',['Digit6']),
    row('water','Drink water',FOOT,'Digit7',['Digit7']),
    row('wood','Store planks',FOOT,'Digit8',['Digit8'],'With the inventory open in your base'),
    row('notes','Field notes',FOOT,'KeyN',['KeyN'],'Opens the journal at the newest page. The wheel turns pages.'),
    row('base','Claim base',FOOT,'KeyB',['KeyB'],'From inside a building'),
    row('board','Reinforce door',FOOT,'KeyG',['KeyG'],'Find planks or split a log with an axe in the crafting guide')
  ]],
  ['Construction',[
    row('build','Building plans',FOOT,'KeyV',['KeyV'],'Click a drawing, rotate with reload and place with fire. Hold use to contribute materials.'),
    row('tier','Preview next tier',FOOT,'KeyY',['KeyY']),
    row('lower','Lower one step',FOOT,'BracketLeft',['BracketLeft']),
    row('raise','Raise one step',FOOT,'BracketRight',['BracketRight']),
    row('upgrade','Upgrade piece',FOOT,'KeyU',['KeyU']),
    row('repair','Repair piece',FOOT,'KeyJ',['KeyJ']),
    row('demolish','Remove piece',FOOT,'KeyX',['KeyX'],'Press twice while aiming at the same piece'),
    row('toss','Toss log',FOOT,'KeyT',['KeyT'],'Hold sprint to set one down at your feet. Toggles thermal mode in binoculars.')
  ]],
  ['Parachute',[
    row('deploy','Jump out, open, release',FLIGHT,'Space',['Space']),
    row('dive','Dive',FLIGHT,'ShiftLeft',['ShiftLeft','ShiftRight'],'Hold in freefall')
  ]],
  ['Driving',[
    row('gas','Accelerate',DRIVE,'KeyW',['KeyW']),
    row('brake','Brake and reverse',DRIVE,'KeyS',['KeyS']),
    row('steerLeft','Steer left',DRIVE,'KeyA',['KeyA']),
    row('steerRight','Steer right',DRIVE,'KeyD',['KeyD']),
    row('handbrake','Handbrake',DRIVE,'Space',['Space']),
    row('horn','Horn',DRIVE,'Horn',['KeyF'],'Carries 95 metres and draws the infected to the car'),
    row('seat','Change seat',DRIVE,'Seat',['KeyR'],'Moves to the next free seat')
  ]],
  ['General',[
    row('map','Field map',ALL,'KeyM',['KeyM']),
    row('light','Light',FOOT|DRIVE,'KeyL',['KeyL'],'On, off, or automatic at dusk'),
    row('hints','Show prompts',ALL,'Hints',['KeyH']),
    row('pause','Pause',ALL,'Pause',['KeyP'],'Esc always works too')
  ]]
]
export const actions=groups.flatMap(g=>g[1])
const byId=new Map(actions.map(a=>[a.id,a]))
// A tap of E uses, a held E leans. Any other overlap would be ambiguous.
const mayShare=(a,b)=>a==='use'&&b==='leanRight'||a==='leanRight'&&b==='use'
const forbidden=/^(Escape|Meta|OS|F5$|F11$|F12$|ContextMenu|Unidentified|$)/
export const bindable=code=>typeof code==='string'&&!forbidden.test(code)

const names={Space:'Space',ShiftLeft:'Left Shift',ShiftRight:'Right Shift',ControlLeft:'Left Ctrl',ControlRight:'Right Ctrl',
  AltLeft:'Left Alt',AltRight:'Right Alt',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',Enter:'Enter',Backspace:'Backspace',
  CapsLock:'Caps',Backquote:'`',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Backslash:'\\',Semicolon:';',Quote:"'",
  Comma:',',Period:'.',Slash:'/',IntlBackslash:'<',PageUp:'Page Up',PageDown:'Page Down',Delete:'Delete',Insert:'Insert',
  Mouse0:'Left mouse',Mouse1:'Middle mouse',Mouse2:'Right mouse',Mouse3:'Mouse 4',Mouse4:'Mouse 5',WheelUp:'Wheel up',WheelDown:'Wheel down',
  NumpadAdd:'Num +',NumpadSubtract:'Num -',NumpadMultiply:'Num *',NumpadDivide:'Num /',NumpadDecimal:'Num .',NumpadEnter:'Num Enter'}
let layout=null
export function codeName(code){
  if(!code)return ''
  // On AZERTY or Dvorak the letter printed on the key differs from its code.
  if(/^(Key|Digit|B|Semi|Quote|Comma|Period|Slash|Minus|Equal|Intl)/.test(code)&&code!=='Backspace'){
    const printed=layout?.get(code)
    if(printed?.trim())return printed.toUpperCase()
  }
  return names[code]??code.replace(/^Key|^Digit/,'').replace(/^Numpad/,'Num ')
}

export function createBindings(store){
  const held=new Map(actions.map(a=>[a.id,[...a.keys]])),listeners=new Set()
  const same=(a,b)=>a.length===b.length&&a.every((k,i)=>k===b[i])
  try{
    const saved=JSON.parse(store?.getItem(storage)||'{}')
    for(const [id,keys] of Object.entries(saved))
      if(byId.has(id)&&Array.isArray(keys))held.set(id,[...new Set(keys.filter(bindable))].slice(0,2))
  }catch{}
  function changed(){
    const custom={}
    for(const a of actions)if(!same(held.get(a.id),a.keys))custom[a.id]=held.get(a.id)
    try{
      if(Object.keys(custom).length)store?.setItem(storage,JSON.stringify(custom))
      else store?.removeItem(storage)
    }catch{}
    for(const fn of listeners)fn()
  }
  const clash=(id,code)=>actions.find(a=>a.id!==id&&a.when&byId.get(id).when&&!mayShare(a.id,id)&&held.get(a.id).includes(code))
  // Put a key in one of the two places of an action. Whoever held that key
  // gets the old one in exchange, so nothing is silently left without a key.
  function assign(id,slot,code){
    if(!byId.has(id)||!bindable(code))return null
    const keys=held.get(id),old=keys[slot]
    if(old===code)return {traded:[]}
    const twin=keys.indexOf(code)
    if(twin>=0){keys.splice(twin,1);if(slot>keys.length)slot=keys.length}
    const traded=[]
    for(let other=clash(id,code);other;other=clash(id,code)){
      const list=held.get(other.id),at=list.indexOf(code)
      const spare=twin<0&&old&&!traded.length&&!list.includes(old)&&!actions.some(a=>
        a.id!==id&&a.id!==other.id&&a.when&other.when&&!mayShare(a.id,other.id)&&held.get(a.id).includes(old))
      if(spare)list[at]=old
      else list.splice(at,1)
      traded.push({id:other.id,name:other.name,now:list.map(codeName).join(', ')})
    }
    if(slot<keys.length)keys[slot]=code
    else keys.push(code)
    changed()
    return {traded}
  }
  function clear(id,slot){
    const keys=held.get(id)
    if(slot<keys.length){keys.splice(slot,1);changed()}
  }
  function reset(){
    for(const a of actions)held.set(a.id,[...a.keys])
    changed()
  }
  const keysOf=id=>held.get(id)
  // Short name for prompts. A pair such as both Shift keys reads as one.
  function label(id){
    const [a,b]=held.get(id)
    if(!a)return 'unbound'
    const plain=code=>code.replace(/(Shift|Control|Alt)(Left|Right)$/,'$1')
    if(b&&plain(a)===plain(b)||/^(Shift|Control|Alt)/.test(a)&&!b)return plain(a).replace('Control','Ctrl')
    return codeName(a)
  }
  return {assign,clear,reset,keysOf,label,custom:()=>actions.some(a=>!same(held.get(a.id),a.keys)),
    find:(code,when)=>actions.filter(a=>a.when&when&&held.get(a.id).includes(code)),
    onChange(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    // Every keyboard code in use, for the browser's full screen key capture.
    codes:()=>[...new Set([...held.values()].flat())].filter(c=>!/^(Mouse|Wheel)/.test(c)),
    setLayout(map){layout=map;for(const fn of listeners)fn()}}
}
let store=null
try{store=globalThis.window?window.localStorage:null}catch{}
export const bindings=createBindings(store)
export const key=id=>bindings.label(id)
// For prompts written as markup. One real key is labelled "<".
export const cap=id=>key(id).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt()+';')
export const kbd=(...ids)=>'<kbd>'+ids.map(cap).join(' ')+'</kbd>'

const contextOf=s=>s.vehicle?DRIVE:s.phase==='ground'?FOOT:FLIGHT
// The knife or a one-handed axe is up, so Aim raises a guard with it.
const isMeleeGuard=s=>s.weapon==='knife'&&!s.bow&&s.axe!=='chainsaw'&&!s.binocularsActive
// Turns physical presses into simulation input. Two keys may hold the same
// action, and a key keeps its meaning until release even if the player steps
// into a car halfway through.
export function createControls(set=bindings,options={}){
  const down=new Map()
  // Whether the Aim now held down went into a guard.
  let guarding=false
  function weapon(s,sends){
    // A click in bed or on the water must not go off on waking or landing.
    if(s.sleeping||s.transit)return
    if(s.packOpen||s.packProgress||s.mapProgress||s.mapOpen||s.vehicle||s.phase!=='ground'||s.swimming||s.swimBlend>.08)return
    if(s.build?.active){s.build.press(sends);return}
    if(s.logs||s.ladder)return
    if(sends==='Fire'){s.trigger=s.tap=true;return}
    // A guard is held up and never toggled. The simulation opens the moment for
    // a parry as it rises, and makes a shove of a click behind it.
    if(isMeleeGuard(s))s.ads=guarding=true
    // Lets a drawn bow down and lowers the binoculars.
    else if(s.weapon==='knife')s.stab=true
    else s.ads=options.toggleAim?!s.ads:true
  }
  function press(s,code){
    if(down.has(code))return []
    if(s.crafting?.open&&!s.crafting.recipe&&(code==='ArrowLeft'||code==='ArrowRight')){
      down.set(code,[]);s.crafting.cycle(code==='ArrowLeft'?-1:1)
      return []
    }
    if(s.paper?.active&&['Mouse0','Mouse2','Enter'].includes(code)){
      down.set(code,[])
      s.paper.active.press(code==='Mouse0'?'Fire':code==='Mouse2'?'Aim':'Enter')
      return []
    }
    const list=set.find(code,contextOf(s)),sends=list.map(a=>a.sends)
    if(!list.length)return []
    down.set(code,sends)
    const lean=sends.includes('LeanRight')
    for(const send of sends){
      if(s.paper?.active&&(send==='Fire'||send==='Aim'))s.paper.active.press(send)
      else if(send==='Fire'||send==='Aim')weapon(s,send)
      else if(send==='Next'||send==='Previous'){if(!s.sleeping&&!s.transit)s.cycle(send==='Next'?1:-1)}
      else if(send==='Hints'||send==='Pause'||send==='Pack')continue
      else if(send==='KeyC'&&options.toggleCrouch){
        if(s.keys.has('KeyC'))s.keys.delete('KeyC')
        else s.press('KeyC')
      }else if(send==='LeanRight'){
        // On a shared key, leaning waits to see if the press was a use.
        if(!sends.includes('KeyE'))s.press(send)
      }else{
        s.press(send)
        // KeyE also leans in the simulation. Keep that only when shared.
        if(send==='KeyE'&&!lean&&!s.build?.feeding&&!s.skinning)s.keys.delete('KeyE')
      }
    }
    return list.map(a=>a.id)
  }
  function release(s,code){
    const sends=down.get(code)
    if(!sends)return
    down.delete(code)
    for(const send of sends){
      let still=false
      for(const other of down.values())if(other.includes(send))still=true
      if(still)continue
      if(send==='Fire')s.trigger=false
      else if(send==='Aim'){
        // A guard carried over to a gun must not stay behind as toggled sights.
        if(!options.toggleAim||guarding||isMeleeGuard(s))s.ads=false
        guarding=false
      }
      else if(send==='KeyC'&&options.toggleCrouch)continue
      else s.keys.delete(send)
    }
  }
  // A notch of the wheel is over before a guard can rise. Aim still stabs there.
  function tap(s,code){
    const up=s.ads,ids=press(s,code),stab=!up&&s.ads&&isMeleeGuard(s)
    release(s,code)
    if(stab)s.stab=true
    return ids
  }
  return {press,release,tap,clear(){down.clear();guarding=false},
    // Let go of a held trigger, sights or guard without forgetting the other
    // keys. Their release is not heard any more, so they are dropped here.
    settle(s){
      for(const [code,sends] of down){
        if(sends.includes('Fire'))s.trigger=false
        else if(sends.includes('Aim'))s.ads=guarding=false
        else continue
        down.delete(code)
      }
    }}
}
