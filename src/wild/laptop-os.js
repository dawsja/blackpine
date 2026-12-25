import {bindings,groups,bindable,codeName} from './bindings.js'
import {clockText} from './simulation.js'
import {maxPlayers,looks,colours,longestName} from './squad.js'

// The system on the field laptop: what is on every page, where it is, and what
// a click or a key does. It draws nothing. A page is a list of blocks to look at
// and widgets to use, in pixels of a 1600 x 1000 screen. laptop-paint.js puts
// them on a canvas and laptop-mirror.js repeats them for the keyboard and for
// screen readers.
export const W=1600,H=1000,bar=62
const {min,max,round,abs}=Math
const clamp=(x,a,b)=>min(b,max(a,x))
export const ink={
  bg:'#0c1210',panel:'#121a17',raised:'#1b2621',hover:'#25332c',line:'#32433a',chalk:'#f7f4df',dim:'#aeb8aa',faint:'#748176',
  brass:'#ffcf82',sand:'#e5d5b7',dark:'#171c18',warn:'#f18c70',red:'#a1392b',blue:'#8acbda',green:'#a5d08b'}

// Name, title, how it is set. The names and ranges are those of the game options.
const pct=n=>round(n*100)+'%'
export const choices=[
  ['Mouse and view',[
    ['sensitivity','Mouse sensitivity',{min:.1,max:3,step:.05,text:n=>n.toFixed(2)}],
    ['fov','Field of view',{min:52,max:88,step:1,text:n=>n+'°'}],
    ['motion','Camera motion',{min:0,max:1,step:.05,text:pct}],
    ['invert','Invert vertical look'],['toggleAim','Press once to aim'],['toggleCrouch','Press once to crouch'],
    ['hints','Show prompts'],['instruments','Compass and survival meters']
  ]],
  ['Picture and sound',[
    ['volume','Sound level',{min:0,max:1,step:.05,text:pct}],
    ['quality','Graphics',{list:[['fast','Performance'],['high','High'],['ultra','Ultra']]}],
    ['scale','Resolution',{min:50,max:140,step:5,text:n=>n+'%'}],
    ['limit','Frame limit',{list:[[0,'Uncapped'],[60,'60 FPS'],[120,'120 FPS'],[144,'144 FPS'],[165,'165 FPS'],[240,'240 FPS']]}],
    ['lens','Wide-angle lens'],['fullscreen','Full screen'],['fps','Frame counter']
  ]]
]
const titles={home:'Main menu',lobby:'Squad',join:'Join a squad',operator:'Operator',pause:'Paused',outcome:'Run over',settings:'Settings',controls:'Controls',credits:'Credits'}
const roots=new Set(['home','pause','outcome'])
export const codeLength=6
export const cleanCode=text=>String(text??'').toUpperCase().replace(/[^A-Z0-9]/g,'')
const listed=names=>names.length<2?names.join(''):names.slice(0,-1).join(', ')+' and '+names.at(-1)
const guess=(text,font)=>text.length*font*.5
const keyHint='Click a key to change it. Each action can have two.'
const valleyModes={list:[['survival','SURVIVAL'],['classic','CLASSIC WAVES']]}
const briefing='No extraction. Scavenge, build shelter, manage fuel, weather and supplies.'

export function createOs({app,sound=()=>{},measure=guess,keys=bindings}){
  let stack=['home'],now=0,sheet=null,hover=null,focus=null,shown=false,press=null,drag=null,ask=null
  let scroll=0,goal=0,copied=-9,code='',draft=null,waiting=null,note=keyHint,lastCode='',boot=null,asked=-9,state='',seen='',status=''
  const turn={male:.42,female:.42,speed:0},mouse={x:W/2,y:H/2,inside:false}
  const os={version:0,app,run:null,battery:{level:1,charging:true}}
  const page=()=>stack.at(-1)
  const touch=()=>{sheet=null;os.version++}
  const session=()=>app.session??null
  const linked=()=>!!session()&&['lobby','playing'].includes(session().state)
  // Playing with other people, or having opened the valley to them.
  const together=()=>!!session()&&session().state==='playing'
  const crew=()=>[...(session()?.players??[])].sort((a,b)=>a.id-b.id)
  const mine=()=>crew().find(p=>p.you)

  // ---- Going from page to page
  function enter(next){
    waiting=null;note=keyHint;press=drag=ask=null;focus=hover=null;shown=false
    scroll=goal=0;draft=null
    if(next==='join'&&!session()?.error)code=''
    if(next==='operator')focus=null
    os.turned=now;touch();look()
  }
  function open(next){
    if(next==='host')next='lobby'
    if(!titles[next])next='home'
    const root=roots.has(next)?next:roots.has(stack[0])?stack[0]:'home'
    stack=root===next?[next]:[root,next]
    enter(next)
  }
  function go(next){if(page()===next)return;stack.push(next);enter(next)}
  function home(){stack=[stack[0]];enter(stack[0])}
  // Esc and the Back button.
  function back(){
    if(waiting){stopKey();return true}
    if(ask){ask=null;touch();return true}
    if(page()==='lobby'){leaveSquad();return true}
    if(page()==='join'&&session()?.state==='joining'){app.act.leave();touch();return true}
    if(stack.length>1){stack.pop();enter(page());return true}
    if(page()==='pause'){app.act.resume();return true}
    return false
  }
  function question(title,text,yes,act,no='Go back'){ask={title,text,yes,no,act};focus=null;press=null;touch()}
  function leaveSquad(){
    const s=session(),others=crew().length-1
    const out=()=>{app.act.leave();if(page()==='lobby')home();else touch()}
    if(!s||!linked()||others<1){out();return}
    if(s.role==='host')question('Close this squad?',others===1?'The other player will be sent back to their main menu.':'The other '+others+' players will be sent back to their main menus.','Close squad',out,'Keep it open')
    else question('Leave this squad?','You can join again with the same code while there is room.','Leave squad',out,'Stay')
  }

  // ---- What a widget does
  function act(id){
    const w=find(id)
    if(!w)return
    if(w.disabled){sound('deny');return}
    const a=app.act
    if(id==='confirm'){const {act:run}=ask;ask=null;touch();run();return}
    if(id==='cancel'){ask=null;touch();return}
    if(id==='back')back()
    else if(id==='solo'){
      if(app.saved)question('Start a new run?','Your saved run, alive for '+clockText(app.saved.survived)+', will be replaced.','Start new run',()=>a.solo(),'Keep my run')
      else a.solo()
    }
    else if(id==='continue')a.continue()
    else if(id==='host'){asked=now;go('lobby');if(!linked())a.host()}
    else if(id==='join')go('join')
    else if(['operator','settings','controls','credits'].includes(id))go(id)
    else if(id==='resume')a.resume()
    else if(id==='restart')question('Restart the flight?','You will be back in the helicopter with a knife. This run ends here.','Restart flight',()=>a.restart(),'Keep playing')
    else if(id==='menu'){
      if(page()==='outcome')a.menu()
      else question('Go to the main menu?',app.notice?'This run is saved. You can continue it from the main menu.':'You can continue a run from its last save.','Main menu',()=>a.menu(),'Stay here')
    }
    else if(id==='leave'){
      if(page()==='lobby')leaveSquad()
      else question('Leave the squad?',session()?.role==='host'?'Everyone will return to the menu. Your last squad checkpoint stays in this browser.':'The others carry on without you.','Leave squad',()=>a.leave(),'Stay')
    }
    else if(id==='continueSquad')a.start(true)
    else if(id==='start'){
      if(app.savedSquad!=null)question('Start a fresh drop?','The squad checkpoint in this browser will be replaced.','Start drop',()=>a.start(),'Keep checkpoint')
      else a.start()
    }
    else if(id==='ready')a.ready(!mine()?.ready)
    else if(id==='copy')copy()
    else if(id==='enter')joinNow()
    else if(id==='again'){
      if(page()==='lobby'){asked=now;if(session()?.role==='guest'&&lastCode)a.join(lastCode);else a.host()}
      else a.again()
    }
    else if(looks.includes(id)){if(app.profile.look!==id)app.setProfile({name:app.profile.name,look:id})}
    else if(id==='name'||id==='code'){focus=id;if(id==='name')draft??=app.profile.name}
    else if(id.startsWith('kick')){
      const p=crew().find(q=>q.id===Number(id.slice(4)))
      if(p)question('Remove '+p.name+'?','They go back to their main menu. They can still join again with the code.','Remove',()=>a.kick(p.id),'Keep them')
    }
    else if(id.startsWith('opt:')){
      if(w.kind==='switch')set(id,!w.value)
      else if(w.kind==='step')step(id,1)
    }
    else if(id.startsWith('key:')){
      const [,action,slot]=id.split(':'),found=groups.flatMap(g=>g[1]).find(q=>q.id===action)
      waiting={id,action:found,slot:Number(slot)}
      note='Press a key, mouse button or wheel for '+found.name+'. Esc cancels, Backspace clears.'
    }
    else if(id==='defaults'){keys.reset();stopKey('Default controls restored.')}
    touch()
  }
  function copy(){
    const done=ok=>{copied=ok===false?-9:now;status=ok===false?'The browser did not allow copying. The code is '+session()?.code+'.':'Code copied.';touch()}
    const r=app.act.copy(session()?.code??'')
    if(r?.then)r.then(done,()=>done(false));else done(r)
  }
  function joinNow(){
    if(code.length!==codeLength){sound('deny');return}
    lastCode=code;asked=now;app.act.join(code);touch()
  }
  // Options and sliders
  function set(id,value){
    const w=find(id),name=id.slice(4)
    if(!w)return
    if(name==='worldMode'){
      if(!valleyModes.list.some(([mode])=>mode===value))return
      // Older option sets predate the selector. Register the default only
      // on first use so the application's own setter can persist the change.
      app.options.worldMode??='survival'
    }
    if(w.kind==='slide'){
      const {min:lo,max:hi,step:by}=w.spec
      value=clamp(Number((lo+round((value-lo)/by)*by).toFixed(4)),lo,hi)
    }
    if(app.options[name]===value)return
    app.setOption(name,value);touch()
  }
  function step(id,by){
    const w=find(id)
    if(!w)return
    if(w.kind==='slide')set(id,w.value+by*w.spec.step)
    else if(w.kind==='step'){
      const list=w.spec.list,i=list.findIndex(o=>o[0]===w.value)
      set(id,list[(i+by+list.length)%list.length][0])
    }else if(w.kind==='switch')set(id,by>0)
  }
  // ---- Controls page
  function stopKey(text=keyHint){waiting=null;note=text;touch()}
  function take(pressed){
    const {action,slot}=waiting
    if(!bindable(pressed)){note='The browser keeps that key for itself. Try another.';sound('deny');touch();return}
    const {traded}=keys.assign(action.id,slot,pressed)
    stopKey(codeName(pressed)+' is now '+action.name+'.'+traded.map(t=>' '+t.name+(t.now?' moved to '+t.now+'.':' has no key now.')).join(''))
  }
  // ---- Text fields
  function write(text){
    if(page()==='join'){
      const next=cleanCode(text).slice(0,codeLength)
      if(next!==code){code=next;touch()}
    }else if(page()==='operator'){
      draft=[...String(text).normalize('NFC').replace(/[^\p{L}\p{N} ._'-]/gu,'').replace(/^\s+/,'').replace(/\s+/g,' ')].slice(0,longestName).join('')
      const name=draft.trim()
      if(name&&name!==app.profile.name)app.setProfile({name,look:app.profile.look})
      touch()
    }
  }
  const field=()=>page()==='join'?code:page()==='operator'?draft??app.profile.name:''
  function paste(text){
    if(page()==='join')write(cleanCode(text))
    else if(page()==='operator'){focus='name';write(text)}
    else return false
    return true
  }

  // ---- Layout
  const text=(x,y,str,size,color=ink.chalk,more={})=>({t:'text',x,y,text:String(str),size,color,...more})
  const head=(x,y,str,size,color=ink.chalk,more={})=>text(x,y,str,size,color,{font:'head',...more})
  const panel=(x,y,w,h,more={})=>({t:'panel',x,y,w,h,...more})
  const button=(id,label,x,y,w,h,more={})=>({id,kind:'button',label,x,y,w,h,...more})
  const wrapped=new Map()
  // Break a sentence into lines that fit.
  function wrap(str,size,width,font='body'){
    const key=size+font+width+str
    if(wrapped.has(key))return wrapped.get(key)
    if(wrapped.size>600)wrapped.clear()
    const lines=[]
    for(const part of String(str).split('\n')){
      let line=''
      for(let word of part.split(' ')){
        while(measure(word,size,font)>width){
          // Addresses can be longer than a line.
          let n=word.length-1
          while(n>1&&measure(word.slice(0,n),size,font)>width)n--
          if(line){lines.push(line);line=''}
          lines.push(word.slice(0,n));word=word.slice(n)
        }
        const next=line?line+' '+word:word
        if(line&&measure(next,size,font)>width){lines.push(line);line=word}else line=next
      }
      lines.push(line)
    }
    wrapped.set(key,lines)
    return lines
  }
  const para=(x,y,width,str,size,color=ink.dim,more={})=>{
    const lines=wrap(str,size,width,more.font),gap=more.gap??1.36
    return {t:'para',x,y,w:width,lines,size,color,gap:size*gap,h:lines.length*size*gap,text:str,...more,gap:size*gap}
  }
  const subpage=(blocks,widgets,title,sub='')=>{
    blocks.push(panel(0,bar,W,H-bar,{fill:'#0d1411f2'}),head(214,130,title,58,ink.chalk,{upper:true}),{t:'rule',x:48,y:176,w:W-96})
    if(sub)blocks.push(text(W-48,132,sub,25,ink.dim,{align:'right'}))
    widgets.push(button('back','Back',48,94,140,64,{icon:'back',tone:'plain'}))
  }
  // Tall list of choices on the left of the main and pause pages.
  function rail(blocks,widgets,list,y){
    for(const o of list){
      const h=o.tall?104:82
      widgets.push(button(o.id,o.label,56,y,536,h,{tone:o.tone??'plain',sub:o.sub,icon:o.icon,lead:true,big:o.tall}))
      y+=h+12
    }
    return y
  }
  function tiles(widgets,list,y){
    const w=(536-12*(list.length-1))/list.length
    list.forEach((o,i)=>widgets.push(button(o.id,o.label,56+i*(w+12),y,w,o.h??122,{tone:'plain',icon:o.icon,stack:true})))
  }
  const legend=(blocks)=>blocks.push({t:'map'})
  // The host chooses the rules for a fresh drop. Resuming a checkpoint
  // and opening Settings mid-run both leave the saved rules alone.
  function valleyMode(w,x,y,width){
    const [value,text]=valleyModes.list[app.options.worldMode==='classic'?1:0]
    w.push({id:'opt:worldMode',kind:'step',label:'VALLEY MODE',x,y,w:width,h:72,value,text,spec:valleyModes})
  }

  const pages={
    home(b,w){
      legend(b)
      b.push(panel(0,bar,648,H-bar,{fill:'#0c1210e8',edge:true}),head(54,146,'Blackpine',134,ink.chalk,{upper:true,fit:536}),head(56,262,'Valley',104,ink.brass,{upper:true}),
        {t:'para',x:336,y:228,w:274,lines:['Endless survival.','Up to four players.'],size:26,gap:36,color:ink.dim})
      const list=[]
      if(app.saved)list.push({id:'continue',label:'Continue run',sub:'Alive for '+clockText(app.saved.survived),icon:'play',tone:'main',tall:true})
      list.push({id:'solo',label:'New solo drop',sub:app.saved?'':'One knife, one parachute',icon:'chute',tone:app.saved?'plain':'main',tall:!app.saved},
        {id:'host',label:'Host a squad',icon:'mast'},{id:'join',label:'Join a squad',icon:'link'})
      const y=rail(b,w,list,app.saved?344:366)
      tiles(w,[{id:'operator',label:'Operator',icon:'person'},{id:'settings',label:'Settings',icon:'dials'},{id:'controls',label:'Controls',icon:'keys'},{id:'credits',label:'Credits',icon:'page'}],y+10)
      const says=session()?.error||app.notice
      if(says)b.push(para(56,y+168,536,says,24,session()?.error?ink.warn:ink.brass))
      // Inset the order on the south margin, clear of the map scale.
      valleyMode(w,696,808,588)
      b.push(panel(696,876,588,94,{fill:'#0c1210f2'}),
        para(718,893,486,app.options.worldMode==='classic'?
          'No extraction. Find weapons and hold off the next wave of infected.':briefing,25,ink.chalk,{gap:1.24}))
    },
    lobby(b,w){
      // Once the drop has started the list stays as it was while the lid shuts.
      const s=session(),list=crew(),error=s?.error,ready=linked(),gone=s?.state==='playing'
      subpage(b,w,'Squad',ready?list.length+' of '+maxPlayers+' places taken':'')
      w.pop();w.push(button('leave',ready?s.role==='host'?'Close':'Leave':'Back',48,94,140,64,{icon:'back',tone:'plain'}))
      if(!ready){
        const waits=s&&!error&&(s.state==='opening'||s.state==='joining'||s.state==='idle'&&now-asked<1.2)
        if(waits){
          const joining=s.state==='joining'
          b.push({t:'spin',x:W/2,y:430,r:44},head(W/2,540,joining?'Joining':'Opening link',64,ink.chalk,{align:'center'}),text(W/2,604,joining?'Talking to the host.':'Your join code is on its way.',28,ink.dim,{align:'center'}))
        }else if(s&&!error&&s.state==='idle'){
          b.push({t:'icon',name:'mast',x:W/2,y:372,s:84,color:ink.brass},head(W/2,476,'No squad open',64,ink.chalk,{align:'center'}),text(W/2,540,'Open a link to get a join code for up to three others.',30,ink.dim,{align:'center'}))
          w.push(button('again','Open a link',W/2-190,650,380,92,{tone:'main'}))
        }else{
          const why=error||(s?'The link is closed.':'Squads are not available in this browser.')
          b.push({t:'icon',name:'warn',x:W/2,y:372,s:84,color:ink.warn},head(W/2,476,'No link',64,ink.chalk,{align:'center'}),para(W/2,532,860,why,30,ink.chalk,{align:'center'}))
          if(s)w.push(button('again','Try again',W/2-190,650,380,92,{tone:'main'}))
        }
        return
      }
      // The code, as large as it will go.
      b.push(panel(48,200,704,226),head(76,238,'Join code',26,ink.brass,{upper:true,track:3}),{t:'code',x:76,y:262,w:470,h:138,code:s.code})
      w.push(button('copy',now-copied<1.8?'Copied':'Copy code',574,268,150,126,{tone:now-copied<1.8?'done':'main',icon:now-copied<1.8?'tick':'copy',stack:true}))
      for(let i=0;i<maxPlayers;i++){
        const p=list.find(q=>q.id===i),y=446+i*112
        b.push({t:'slot',x:48,y,w:704,h:100,i,colour:colours[i],player:p&&{...p,wait:!gone&&!p.host&&!p.ready}})
        if(p&&s.role==='host'&&!p.host&&!gone)w.push(button('kick'+p.id,'Remove',48+704-124,y+25,104,50,{tone:'quiet',size:23,hint:'Remove '+p.name}))
      }
      const area={x:776,y:200,w:776,h:496}
      b.push({t:'shot',...area,foot:64})
      list.forEach((p,i)=>{
        const x=area.x+area.w*(i+.5)/list.length
        b.push({t:'tag',x,y:area.y+area.h+32,text:p.name,colour:colours[p.id],w:area.w/list.length-20})
      })
      b.shot={...area,figures:list.map((p,i)=>({look:p.look,colour:colours[p.id],yaw:(i-(list.length-1)/2)*-.16,x:i-(list.length-1)/2,weapon:['ak','shotgun','carbine','mp5'][p.id],dim:p.away?.6:0,pose:'stand'}))}
      if(gone){
        w.push(button('start','Drop started',776,784,776,112,{tone:'main',disabled:true,big:true,centre:true,icon:'chute'}))
        b.push(text(1164,930,'The helicopter is on its way.',26,ink.dim,{align:'center'}))
      }else if(s.role==='host'){
        valleyMode(w,562,84,588)
        const late=list.filter(p=>!p.host&&!p.ready).map(p=>p.name),free=!late.length
        if(app.savedSquad!=null){
          w.push(button('continueSquad','Resume squad',776,784,412,112,{tone:'main',disabled:!free,centre:true,icon:'play',sub:clockText(app.savedSquad)}))
          w.push(button('start','New drop',1204,784,348,112,{tone:'plain',disabled:!free,centre:true,icon:'chute'}))
        }else w.push(button('start','Start drop',776,784,776,112,{tone:'main',disabled:!free,big:true,centre:true,icon:'chute'}))
        b.push(text(1164,930,free?list.length===1?'You can go alone. Others can still join with the code.':'Everyone is ready.':'Waiting for '+listed(late)+' to get ready.',26,free?ink.dim:ink.brass,{align:'center'}))
      }else{
        const me=mine()
        w.push(button('ready',me?.ready?'Ready':'Not ready',776,784,776,112,{tone:me?.ready?'done':'main',big:true,centre:true,icon:me?.ready?'tick':'wait',hint:me?.ready?'You are ready. Press to change that.':'You are not ready. Press when you are.'}))
        b.push(text(1164,930,me?.ready?'Waiting for the host to start the drop.':'Click when you are ready to jump.',26,me?.ready?ink.dim:ink.brass,{align:'center'}))
      }
    },
    join(b,w){
      const s=session(),busy=s?.state==='joining'||now-asked<.3&&s?.state!=='lobby'&&!s?.error&&lastCode===code&&code,error=!busy&&s?.error,full=code.length===codeLength
      subpage(b,w,'Join a squad')
      b.push(text(W/2,262,'Type or paste the code the host reads out.',32,ink.chalk,{align:'center'}))
      w.push({id:'code',kind:'code',label:'Join code',x:262,y:320,w:1076,h:206,value:code,bad:!!error,busy,active:!busy})
      if(busy)b.push({t:'spin',x:W/2-104,y:592,r:17},head(W/2-70,592,'Joining '+lastCode,34,ink.brass))
      else if(error)b.push(para(W/2,574,1000,error,30,ink.warn,{align:'center'}))
      else b.push(text(W/2,592,s?full?'Press Enter to join.':'Letters and numbers. Spaces do not matter.':'Squads are not available in this browser.',28,ink.dim,{align:'center'}))
      w.push(button('enter',busy?'Joining':error?'Try again':'Join',W/2-230,672,460,104,{tone:'main',disabled:!full||busy||!s,big:true,centre:true}))
    },
    operator(b,w){
      subpage(b,w,'Operator')
      const area={x:48,y:200,w:720,h:696},p=app.profile
      b.push({t:'shot',...area,foot:56,note:'Drag to turn'})
      b.shot={...area,figures:[{look:p.look,colour:colours[session()?.me??0],yaw:turn[p.look]??0,x:0,weapon:'ak',dim:0,pose:'stand'}]}
      b.push(head(816,232,'Model',26,ink.brass,{upper:true,track:3}))
      looks.forEach((look,i)=>w.push(button(look,look==='male'?'Male':'Female',816+i*376,262,360,132,{tone:'pick',on:p.look===look,icon:look,big:true})))
      b.push(head(816,462,'Call sign',26,ink.brass,{upper:true,track:3}))
      w.push({id:'name',kind:'field',label:'Call sign',x:816,y:492,w:736,h:108,value:draft??p.name,max:longestName})
      const empty=draft!==null&&!draft.trim()
      b.push(text(816,640,empty?'Type at least one letter. Until then you stay '+p.name+'.':'Up to '+longestName+' letters, numbers and spaces.',26,empty?ink.warn:ink.dim))
      b.push(panel(816,712,736,240),{t:'icon',name:'person',x:872,y:770,s:44,color:ink.brass},head(916,770,p.name||'Survivor',44),
        para(844,824,680,'This is how the others see you: the name over your head, the armband, the arrow on the field map. Changes are kept in this browser.',27))
    },
    pause(b,w){
      const squad=together(),s=session()
      legend(b)
      b.push(panel(0,bar,648,H-bar,{fill:'#0c1210e8',edge:true}),head(54,150,squad?'Squad':'Paused',134,ink.chalk,{upper:true}))
      const say=squad?'The valley does not stop while you read this.':app.notice||'The valley waits for you.'
      b.push(para(58,226,530,say,27,squad?ink.brass:app.notice?ink.green:ink.dim))
      let y=rail(b,w,[{id:'resume',label:'Resume',sub:squad?'Back to your squad':'Esc does the same',icon:'play',tone:'main',tall:true}],282)
      tiles(w,[{id:'settings',label:'Settings',icon:'dials'},{id:'controls',label:'Controls',icon:'keys'}],y+4);y+=146
      rail(b,w,squad?[{id:'leave',label:'Leave squad',icon:'out',tone:'risk'}]:[{id:'restart',label:'Restart flight',icon:'chute'},{id:'menu',label:'Main menu',icon:'out'}],y+2)
      if(!squad){
        if(os.run)b.push({t:'run',x:1120,y:H-262,w:432,h:214,run:os.run})
        return
      }
      const list=crew(),views=app.squad??[]
      b.push(panel(696,110,856,150),head(724,146,'Join code',24,ink.brass,{upper:true,track:3}),{t:'code',x:724,y:166,w:420,h:78,code:s.code},
        para(1168,138,200,list.length<maxPlayers?'Others can still join with this.':'The squad is full.',23,ink.dim,{gap:1.25}))
      w.push(button('copy',now-copied<1.8?'Copied':'Copy',1382,132,146,106,{tone:now-copied<1.8?'done':'plain',icon:now-copied<1.8?'tick':'copy',stack:true,size:24}))
      for(let i=0;i<maxPlayers;i++){
        const p=list.find(q=>q.id===i),v=p&&(views.find(q=>q.id===i)??(p.you?os.run:null))
        b.push({t:'mate',x:696,y:284+i*126,w:856,h:112,i,colour:colours[i],player:p,view:v,state:!p?'':p.away?'Lost contact':!v?'In the valley':v.phase==='lost'?'Dead':v.down?'Down, needs help':v.phase==='cabin'?'In the helicopter':v.phase==='fall'||v.phase==='chute'?'In the air':v.vehicle?'Driving':'On foot'})
      }
    },
    outcome(b,w){
      const o=app.outcome??{title:'Run over',reason:''},s=session(),squad=linked(),host=s?.role==='host'
      b.push(panel(0,bar,W,H-bar,{fill:'#0c1210e0'}),head(120,218,o.title,132,ink.chalk,{upper:true,fit:1360}),para(124,300,1100,o.reason,32,ink.chalk))
      const cells=[['Survived',o.survived==null?'':clockText(o.survived)],['Kills',o.kills],['Waves',o.waves],['Longest run',o.best==null?'':clockText(o.best)]].filter(c=>c[1]!==undefined&&c[1]!=='')
      const cw=(1360-20*(cells.length-1))/max(1,cells.length)
      cells.forEach(([name,value],i)=>b.push(panel(120+i*(cw+20),426,cw,200),head(148+i*(cw+20),474,name,28,ink.brass,{upper:true,track:2}),head(146+i*(cw+20),558,value,84,ink.chalk,{fit:cw-52})))
      if(!squad)w.push(button('again','Try again',120,700,520,112,{tone:'main',big:true,icon:'chute'}),button('menu','Main menu',664,700,400,112,{tone:'plain',big:true}))
      else if(host)w.push(button('again','Start the next drop',120,700,620,112,{tone:'main',big:true,icon:'chute'}),button('leave','Leave squad',764,700,360,112,{tone:'plain',big:true}))
      else{
        b.push({t:'spin',x:146,y:756,r:22},head(192,756,'Waiting for the host',48))
        w.push(button('leave','Leave squad',764,700,360,112,{tone:'plain',big:true}))
      }
    },
    settings(b,w){
      subpage(b,w,'Settings','Changes apply at once')
      choices.forEach(([title,list],c)=>{
        const x=48+c*764
        b.push(head(x+4,214,title,28,ink.brass,{upper:true,track:3}))
        list.forEach(([name,label,spec],i)=>{
          const y=242+i*89,value=app.options[name],o={id:'opt:'+name,label,x,y,w:740,h:81,value,spec}
          if(!spec)w.push({...o,kind:'switch',value:!!value})
          else if(spec.list)w.push({...o,kind:'step',text:spec.list.find(q=>q[0]===value)?.[1]??String(value)})
          else w.push({...o,kind:'slide',value:Number(value),text:spec.text(Number(value)),track:{x:x+372,w:246}})
        })
      })
    },
    controls(b,w){
      subpage(b,w,'Controls','Two keys for every action')
      const view={x:48,y:196,w:1090,h:H-196-24}
      b.push(panel(1170,196,382,H-220),{t:'icon',name:'keys',x:1218,y:248,s:44,color:waiting?ink.brass:ink.dim},head(1254,249,waiting?'Press a key':'Change a key',34,waiting?ink.brass:ink.chalk),para(1198,292,326,note,27,waiting?ink.chalk:ink.dim))
      w.push(button('defaults','Restore defaults',1198,H-24-28-84,326,84,{tone:'plain',disabled:!keys.custom(),centre:true,size:28}))
      let y=0
      const from=w.length,first=b.length
      for(const [title,list] of groups){
        b.push(head(view.x+6,view.y+y+36,title,30,ink.brass,{upper:true,track:3}));y+=62
        for(const a of list){
          b.push({t:'row',x:view.x,y:view.y+y,w:view.w-34,h:76,label:a.name,note:a.note})
          for(const slot of [0,1]){
            const held=keys.keysOf(a.id)[slot],id='key:'+a.id+':'+slot
            w.push({id,kind:'key',x:view.x+view.w-34-396+slot*200,y:view.y+y+8,w:190,h:60,label:waiting?.id===id?'Press a key':held?codeName(held):slot?'+':'Not set',empty:!held,missing:!held&&!slot,waiting:waiting?.id===id,
              hint:a.name+(slot?', second key: ':': ')+(held?codeName(held):'not set')})
          }
          y+=80
        }
        y+=16
      }
      scrolling(b,w,view,y,first,from)
    },
    credits(b,w){
      subpage(b,w,'Credits')
      const view={x:48,y:196,w:W-96,h:H-196-24},first=b.length,from=w.length
      let y=10
      for(const raw of String(app.credits??'').split(/\r?\n/)){
        const title=/^#+\s*/.test(raw),line=raw.replace(/^#+\s*/,'').replace(/^\s*[-*]\s+/,'•  ').replace(/\*\*|`/g,'').replace(/\[([^\]]+)\]\(([^)]+)\)/g,'$1, $2')
        if(!line.trim()){y+=16;continue}
        const size=title?34:25,o=para(view.x+24,view.y+y+(title?14:0),view.w-90,line,size,title?ink.brass:ink.chalk,title?{font:'head'}:{gap:1.42})
        b.push(o);y+=o.h+(title?26:6)
      }
      scrolling(b,w,view,y+20,first,from)
    }
  }
  // Move everything after `first` up by the scroll and cut it off at the frame.
  function scrolling(b,w,view,tall,first,from){
    const most=max(0,tall-view.h)
    goal=clamp(goal,0,most);scroll=clamp(scroll,0,most)
    for(const o of b.slice(first))o.y-=scroll
    for(const o of w.slice(from)){o.y-=scroll;o.clip=view}
    b.splice(first,0,{t:'clip',...view});b.push({t:'unclip'})
    if(most){
      const h=max(70,view.h*view.h/tall),x=view.x+view.w-16
      b.view={...view,tall,most,thumb:{x,y:view.y+(view.h-h)*scroll/most,w:16,h}}
      b.push({t:'scroll',x,y:view.y,w:16,h:view.h,thumb:b.view.thumb,held:drag?.kind==='scroll'})
    }
  }
  function layout(){
    if(sheet)return sheet
    const blocks=[],widgets=[]
    if(boot){sheet={page:'boot',title:'Starting',blocks:[{t:'boot',at:boot.t/boot.long}],widgets,live:[],shot:null};return sheet}
    pages[page()](blocks,widgets)
    let live=widgets,modal=null
    if(ask){
      const lines=wrap(ask.text,29,700),h=250+lines.length*40,x=W/2-400,y=H/2-h/2
      modal=[panel(x,y,800,h,{fill:'#16201b',line:ink.brass,lift:true}),head(x+48,y+72,ask.title,52),{t:'para',x:x+48,y:y+112,w:700,lines,size:29,gap:40,color:ink.chalk,text:ask.text}]
      live=[button('cancel',ask.no,x+48,y+h-116,344,80,{tone:'plain',centre:true}),button('confirm',ask.yes,x+408,y+h-116,344,80,{tone:'main',centre:true})]
    }
    sheet={page:page(),title:titles[page()],blocks,widgets,modal,live,view:blocks.view,shot:blocks.shot??null}
    return sheet
  }
  const find=id=>layout().live.find(w=>w.id===id)
  const within=(o,x,y)=>x>=o.x&&x<=o.x+o.w&&y>=o.y&&y<=o.y+o.h
  function under(x,y){
    const {live}=layout()
    for(let i=live.length-1;i>=0;i--){const w=live[i];if(within(w,x,y)&&(!w.clip||within(w.clip,x,y)))return w}
    return null
  }

  // ---- Mouse
  function look(){
    const w=mouse.inside&&!drag?under(mouse.x,mouse.y):null,id=w?.id??null
    if(id!==hover){hover=id;touch()}
  }
  function slideTo(id,x){const w=find(id);if(w)set(id,w.spec.min+(w.spec.max-w.spec.min)*clamp((x-w.track.x)/w.track.w,0,1))}
  function move(x,y,inside=true){
    const dx=x-mouse.x
    mouse.x=x;mouse.y=y;mouse.inside=inside
    if(drag?.kind==='slide')slideTo(drag.id,x)
    else if(drag?.kind==='scroll'){
      const {view}=layout()
      if(view){goal=scroll=clamp(drag.from+(y-drag.y)*view.most/max(1,view.h-view.thumb.h),0,view.most);touch()}
    }else if(drag?.kind==='turn'){
      const look=app.profile.look
      turn[look]=(turn[look]??0)+dx*.0085;touch()
    }else look()
  }
  const skip=()=>{if(!boot)return false;boot=null;os.turned=now;touch();look();return true}
  function down(b){
    if(skip())return true
    look()
    if(waiting){
      // The left button is only taken on the key itself, so that clicking
      // elsewhere is still an ordinary way out.
      if(b===0&&hover!==waiting.id)stopKey()
      else{take('Mouse'+b);press={id:null};return true}
    }
    if(b!==0)return false
    shown=false
    const w=mouse.inside?under(mouse.x,mouse.y):null,{view,shot}=layout()
    if(focus&&focus!==w?.id)leaveField()
    if(!w){
      if(!ask&&view&&mouse.x>=view.thumb.x-14&&within({...view,w:view.w+20},mouse.x,mouse.y)){
        if(mouse.y<view.thumb.y||mouse.y>view.thumb.y+view.thumb.h)goal=scroll=clamp((mouse.y-view.y-view.thumb.h/2)*view.most/max(1,view.h-view.thumb.h),0,view.most)
        drag={kind:'scroll',y:mouse.y,from:scroll}
      }else if(!ask&&shot&&page()==='operator'&&within(shot,mouse.x,mouse.y))drag={kind:'turn'}
      touch();return true
    }
    press={id:w.id};focus=w.id
    if(w.kind==='slide'){
      if(!w.disabled&&mouse.x>=w.track.x-26){drag={kind:'slide',id:w.id};slideTo(w.id,mouse.x)}
    }
    touch();return true
  }
  function up(b){
    if(b!==0)return false
    const was=press,held=drag
    press=drag=null
    if(held){look();touch();return true}
    if(!was?.id){touch();return false}
    const w=mouse.inside?under(mouse.x,mouse.y):null
    touch()
    if(w?.id!==was.id)return true
    if(w.kind==='step'&&!w.disabled){step(w.id,mouse.x<w.x+w.w-300+74?-1:1);return true}
    act(w.id);look()
    return true
  }
  function wheel(d){
    if(boot)return true
    if(waiting){take(d<0?'WheelUp':'WheelDown');return true}
    const {view}=layout()
    if(ask||!view)return false
    goal=clamp(goal+d*150,0,view.most);touch()
    return true
  }
  // ---- Keyboard
  function leaveField(){if(focus==='name'){draft=null;touch()}}
  function mark(id,show=true){
    if(focus!==id)leaveField()
    focus=id;shown=show
    if(id==='name')draft??=app.profile.name
    const w=id&&find(id)
    if(w?.clip){
      // Bring it into view.
      const over=w.y-w.clip.y-70,below=w.y+w.h-(w.clip.y+w.clip.h)+24
      if(over<0)goal=max(0,goal+over);else if(below>0)goal+=below
    }
    touch()
  }
  function next(by){
    const {live}=layout(),i=live.findIndex(w=>w.id===focus)
    if(!live.length)return
    mark(live[i<0?by>0?0:live.length-1:(i+by+live.length)%live.length].id)
  }
  // The closest widget in a direction, for the arrow keys.
  function towards(dx,dy){
    const {live}=layout(),from=live.find(w=>w.id===focus)
    if(!from){next(1);return}
    const cx=from.x+from.w/2,cy=from.y+from.h/2
    let best=null,least=Infinity
    for(const w of live){
      if(w===from)continue
      const ax=w.x+w.w/2-cx,ay=w.y+w.h/2-cy,ahead=ax*dx+ay*dy,gap=dx?max(0,w.y-from.y-from.h,from.y-w.y-w.h):max(0,w.x-from.x-from.w,from.x-w.x-w.w)
      if(ahead<8)continue
      const cost=ahead+gap*3+abs(dx?ay:ax)*.2
      if(cost<least){least=cost;best=w}
    }
    if(best)mark(best.id)
  }
  const defaults={home:()=>app.saved?'continue':'solo',pause:()=>'resume',outcome:()=>'again',lobby:()=>session()?.role==='guest'?'ready':'start',join:()=>'enter'}
  // Returns the character or key that was pressed on the board, or true when
  // it was used some other way, or false.
  function key(e){
    if(waiting){
      if(e.repeat)return true
      if(e.code==='Escape')stopKey()
      else if(e.code==='Backspace'){
        const {action,slot}=waiting
        keys.clear(action.id,slot);stopKey(action.name+(keys.keysOf(action.id).length?' lost one key.':' has no key now.'))
      }else take(e.code)
      return true
    }
    if(e.ctrlKey||e.metaKey||e.altKey&&e.key?.length!==1)return false
    if(skip())return true
    const typing=page()==='join'&&!ask&&find('code')?.active&&(focus===null||focus==='code'||focus==='enter')||page()==='operator'&&!ask&&(focus===null||focus==='name'||looks.includes(focus))
    if(e.code==='Escape')return e.repeat||back()
    if(e.code==='Tab'){next(e.shiftKey?-1:1);return true}
    if(e.code==='Enter'||e.code==='NumpadEnter'){
      if(e.repeat)return true
      if(page()==='operator'&&focus==='name'){mark(null);return 'Enter'}
      const id=focus&&focus!=='code'&&find(focus)?focus:ask?'confirm':defaults[page()]?.()
      if(id&&find(id)){act(id);return page()==='join'||id==='enter'?'Enter':true}
      return false
    }
    if(typing){
      if(e.key==='Backspace'){
        if(page()==='operator'&&focus!=='name')mark('name',false)
        const v=[...field()];if(!v.length)return 'Backspace'
        v.pop();write(v.join(''));return 'Backspace'
      }
      // Space on a button presses the button.
      if(e.key?.length===1&&(e.key!==' '||focus==='name'||page()==='join'&&focus!=='enter')){
        if(page()==='join'){
          const c=cleanCode(e.key)
          if(!c)return /[ -]/.test(e.key)?e.key:false
          if(code.length>=codeLength){sound('deny');return true}
          write(code+c)
        }else{
          if(focus!=='name')mark('name',false)
          const before=field()
          if([...before].length>=longestName){sound('deny');return true}
          write(before+e.key)
          if(field()===before)return false
        }
        return e.key
      }
    }
    const w=focus&&find(focus)
    if(e.code==='Space'){if(!w)return false;if(!e.repeat)act(focus);return true}
    if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
      const by=e.code==='ArrowRight'?1:-1
      if(w&&['slide','step','switch'].includes(w.kind)){step(focus,by);shown=true;touch()}
      else towards(by,0)
      return true
    }
    if(e.code==='ArrowUp'||e.code==='ArrowDown'){
      const by=e.code==='ArrowDown'?1:-1
      if(page()==='credits')wheel(by);else towards(0,by)
      return true
    }
    if(e.code==='PageDown'||e.code==='PageUp')return wheel(e.code==='PageDown'?4:-4)
    return false
  }

  // ---- Time. Returns true while something on the screen moves by itself.
  function tick(dt){
    now+=dt
    if(boot){boot.t+=dt;touch();if(boot.t>=boot.long)skip();return true}
    const s=session(),next=(s?.state??'')+(s?.error??'')
    if(next!==state){
      const was=state;state=next
      if(s?.state==='lobby'&&(page()==='join'||page()==='lobby')&&!was.startsWith('lobby')&&!was.startsWith('playing')){
        if(page()==='join'){stack=[stack[0],'lobby'];enter('lobby')}
        sound('chime')
      }else if(s?.error&&s.error!==was)sound('deny')
      status=s?.error||''
      touch()
    }
    if(abs(goal-scroll)>.3){scroll+=(goal-scroll)*(1-Math.exp(-dt*22));touch();look()}
    else if(goal!==scroll){scroll=goal;touch()}
    const spinning=layout().blocks.some(o=>o.t==='spin'&&!ask)
    const beat=(spinning?Math.floor(now*14):'')+'|'+(now-copied<1.8)+'|'+(typable()?Math.floor(now*1.9)%2:'')+(now-asked<1.3?Math.floor(now*8):'')
    if(beat!==seen){seen=beat;touch()}
    return spinning||goal!==scroll
  }
  const typable=()=>!ask&&(page()==='join'||focus==='name')
  // Values that change stay live: copying the descriptors keeps the getters.
  return Object.defineProperties(os,Object.getOwnPropertyDescriptors({
    layout,open,go,back,act,set,step,move,down,up,wheel,key,paste,write,mark,next,tick,touch,look,wrap,
    // A short start-up for the first time the lid opens.
    start(long=.95){boot={t:0,long};touch()},skip,
    get page(){return page()},get booting(){return !!boot},get hover(){return hover},get focus(){return focus},get outlined(){return shown},
    get pressed(){return press&&press.id===hover?press.id:null},get dragging(){return drag?.kind??null},get asking(){return !!ask},get waiting(){return waiting?.id??null},
    get now(){return now},get caret(){return Math.floor(now*1.9)%2===0},get status(){return waiting?note:status},get code(){return code},get typing(){return !ask&&(page()==='join'||page()==='operator')},
    get linked(){return linked()},get players(){return crew()},get note(){return note},
    calm(){press=drag=null;mouse.inside=false;hover=null;touch()}
  }))
}
