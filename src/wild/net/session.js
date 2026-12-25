// One squad: who is in it, whether it is in the lobby or out in the valley, and
// the messages between the host and each guest. Guests only ever talk to the
// host, and the host decides everything about the roster.
//
// It runs over any transport (transport-peer.js, transport-local.js):
//   listen(code,{open,link,error}) -> {close}    host. error(kind) only before open
//   dial(code,{online,link,error}) -> {close}    guest. online: the server answered
//   link: send(bytes) -> bool   reliable and ordered     buffered   bytes waiting
//         cast(bytes) -> bool   may be lost or late      pending    bytes waiting
//         close() at once, end() after what was sent has gone out
//         and the session sets onframe(data) onclose() ondrain()
// Transports never call back before listen or dial has returned.
import {maxPlayers,cleanName,cleanLook} from '../squad.js'
import * as codes from './code.js'
import {createPulse} from './pulse.js'
import {protocol,frameSize,frames,maxMessage,maxCast,encode,decode,bytesOf,tagged,createLine,createBudget} from './wire.js'

const second=1000
const times={
  connect:20*second,   // to get into a squad, or to open one
  attempt:8*second,    // for one try at getting back
  away:20*second,      // a dropped player keeps the place
  back:300*second,     // and can have it again
  silence:8*second,    // without a sound from the other side
  hidden:75*second,    // the same for a tab in the background
  hello:10*second      // for a stranger to say who it is
}
const maxKept=2*maxMessage,castWater=16384,strangersAtOnce=8,longestKind=40
const farewells=['left','removed','elsewhere','fault']
const sentences=new Map(Object.entries({
  code:'That is not a squad code. Codes are six letters and numbers.',
  missing:'No squad found with that code. Check it and try again.',
  full:'That squad is full.',
  version:'This squad is running a different version of the game. Reload the page on both computers.',
  removed:'You were removed from the squad.',
  left:'The host left the squad.',
  elsewhere:'You joined this squad from another tab.',
  lost:'The connection to the host was lost.',
  fault:'The connection to the squad broke. Try joining again.',
  network:'Could not reach the matchmaking server. Check your connection.',
  server:'The matchmaking server is not working right now. Try again in a few minutes.',
  ssl:'Could not reach the matchmaking server securely. Check your connection and the clock of this computer.',
  browser:'This browser cannot connect to other players. Use a current Chrome, Edge or Firefox.',
  blocked:'Could not connect to that squad. A strict firewall may be in the way. Try another network, such as a phone hotspot, or let someone else host.'
}))

const report=e=>typeof reportError==='function'?reportError(e):console.error(e)
const random=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('')
const isKey=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v)
const text=v=>typeof v==='string'?v.slice(0,200):''
const count=v=>Number.isSafeInteger(v)&&v>=0?v:0
// The same tab is the same player, also after a reload.
function tabToken(){
  const slot='blackpine.squad.tab'
  try{
    const known=sessionStorage.getItem(slot)
    if(isKey(known))return known
    const token=random()
    sessionStorage.setItem(slot,token)
    return token
  }catch{return random()}
}

export function createSession({profile={},transport,build='',clock,token=tabToken()}={}){
  const now=clock?.now??(()=>performance.now()),every=clock?.every??createPulse
  const listeners=new Map()
  let state='idle',role=null,code='',error='',mine=null,away=false,players=[],shown=''
  let name=cleanName(profile.name),look=cleanLook(profile.look),ready=false
  let seats=[]                 // everyone in the squad, by id. The host's records also hold the links
  let life=0                   // goes up whenever this session starts over, so late callbacks can tell
  let stop=null,age=0,last=0,beat=0
  let epoch=0,runEpoch=0       // counts begin() and lobby(), so traffic of the run before is recognised
  let door=null,startFor=null,openedAt=0,tries=0,serial=0,rosterDue=false
  const strangers=new Set(),departed=new Map(),banned=new Set()
  let host=null                // guest: the other end, {id:0,line,link,key,...}
  let call=null,turn=0,calling=false,online=false,calledAt=0,awayAt=0,retryAt=0

  // ---- what the outside sees
  function emit(event,...args){
    const entry=listeners.get(event)
    if(!entry||!entry.set.size)return
    const list=entry.snap??(entry.snap=[...entry.set])
    for(let i=0;i<list.length;i++)try{list[i](...args)}catch(e){report(e)}
  }
  function on(event,fn){
    let entry=listeners.get(event)
    if(!entry){entry={set:new Set(),snap:null};listeners.set(event,entry)}
    entry.set.add(fn);entry.snap=null
    return ()=>{if(entry.set.delete(fn))entry.snap=null}
  }
  // In the squad, and the start data of a run in progress is still on its way.
  const waiting=()=>role==='guest'&&epoch<0
  const rounded=ms=>ms>0?Math.max(1,Math.round(ms/5)*5):0
  function card(p){
    const you=p.id===mine
    return {id:p.id,name:you?name:p.name,look:you?look:p.look,ready:you?ready:p.ready,host:p.id===0,you,ping:rounded(p.ping),away:!!p.away}
  }
  function touch(){
    players=seats.map(card)
    const sign=JSON.stringify([state,role,code,error,mine,away,waiting(),players])
    if(sign===shown)return
    shown=sign
    emit('change')
  }

  // ---- starting over
  function shut(){
    life++;turn++
    stop?.();stop=null
    globalThis.removeEventListener?.('pagehide',leave)
    door?.close();call?.close()
    for(const s of strangers)s.link.close()
    for(const p of [...seats,host])if(p?.link){silence(p.link);p.link.close()}
    strangers.clear();departed.clear();banned.clear()
    door=call=host=startFor=null
    seats=[];role=mine=null
    away=calling=online=ready=rosterDue=false
    epoch=runEpoch=tries=0
  }
  function start(as){
    age=beat=0;last=now();role=as;error=''
    stop=every(250,tick)
    globalThis.addEventListener?.('pagehide',leave)
  }
  const silence=link=>{link.onframe=link.onclose=link.ondrain=null}
  function sayBye(link,why){
    silence(link)
    link.send(new Uint8Array([frames.bye,farewells.indexOf(why)]))
    link.end()
  }
  function fail(kind){
    shut()
    state='lost';error=sentences.get(kind)??sentences.get('fault')
    touch();emit('lost',kind)
  }
  function leave(){
    if(state==='idle')return
    for(const p of [...seats,host])if(p?.link){sayBye(p.link,'left');p.link=null}
    shut()
    state='idle';code=error=''
    touch()
  }

  // ---- the host's side
  function open(){
    if(role==='host')return
    leave();start('host')
    state='opening';mine=0;openedAt=age
    seats=[{id:0,name,look,ready,ping:0,away:false,serial:++serial}]
    unlock();touch()
  }
  function unlock(){
    const me=life
    code=codes.create()
    door=transport.listen(code,{
      open(){if(me!==life||state!=='opening')return;state='lobby';touch()},
      link(link){if(me===life)meet(link);else link.close()},
      error(kind){
        if(me!==life||state!=='opening')return
        if(kind!=='taken')return fail(kind)
        if(++tries>5)return fail('server')
        door.close();unlock();touch()
      }
    })
  }
  // Somebody has the code. They get nothing until they say a proper hello.
  function meet(link){
    if(strangers.size>=strangersAtOnce)return link.close()
    const s={link,since:age}
    strangers.add(s)
    link.onclose=()=>strangers.delete(s)
    link.onframe=data=>{
      const f=bytesOf(data)
      strangers.delete(s)
      silence(link)
      const hi=f&&f[0]===frames.shake&&f.length<4096?decode(f.subarray(1)):null
      if(hi&&typeof hi==='object')admit(link,hi)
      else link.close()
    }
  }
  function admit(link,hi){
    const refuse=why=>{link.send(tagged(frames.shake,encode({refuse:why})));link.end()}
    if(hi.protocol!==protocol||hi.build!==String(build))return refuse('version')
    const pass=isKey(hi.token)?hi.token:random()
    if(banned.has(pass))return refuse('removed')
    const known=seats.find(p=>p.token===pass)
    if(known&&!known.stale&&hi.key===known.key&&count(hi.got)>=known.line.base){
      // The same player over a new connection. Both sides carry on where they were.
      if(known.link){silence(known.link);known.link.close()}
      known.away=false
      welcome(known,link,count(hi.got))
      roster();touch()
      return
    }
    // The same tab after a reload, or a copy of it. Whatever it knew is gone.
    if(known){
      if(known.link){sayBye(known.link,'elsewhere');known.link=null}
      vacate(known,'reload')
      if(role!=='host')return refuse('left')
    }
    const taken=seats.map(p=>p.id),free=[...Array(maxPlayers).keys()].filter(id=>!taken.includes(id))
    if(!free.length)return refuse('full')
    for(const [t,d] of departed)if(d.until<now())departed.delete(t)
    const past=departed.get(pass),returning=!!past&&free.includes(past.id)
    const held=[...departed.values()].map(d=>d.id)
    const id=returning?past.id:free.find(id=>!held.includes(id))??free[0]
    for(const [t,d] of departed)if(d.id===id)departed.delete(t)
    const p={id,name:cleanName(text(hi.name)),look:cleanLook(hi.look),ready:hi.ready===true,ping:0,away:false,
      token:pass,key:random(),serial:++serial,line:createLine(),returning}
    const run=startFor?epoch:-1
    seats.push(p);seats.sort((a,b)=>a.id-b.id)
    welcome(p,link,-1)
    roster();touch()
    emit('join',{...card(p),returning})
    // The listeners may have thrown the player out, begun a run or ended it.
    if(seats.includes(p)&&epoch===run)startLate(p)
  }
  function welcome(p,link,has){
    listen(p,link)
    link.send(tagged(frames.shake,encode({id:p.id,key:p.key,resumed:has>=0,got:p.line.got,epoch,playing:state==='playing',players:list()})))
    p.line.attach(link,Math.max(0,has))
  }
  function startLate(p){
    try{
      const data=encode(['begin',startFor({...card(p),returning:!!p.returning,late:true}),true,epoch])
      if(data.length>maxMessage)throw Error('Start data is larger than 8 MB')
      p.line.push(data)
    }catch(e){report(e);dismiss(p,'fault')}
  }
  const guests=()=>seats.filter(p=>p.line)
  const list=()=>seats.map(p=>[p.id,p.id?p.name:name,p.id?p.look:look,p.id?p.ready:ready,!!p.away,p.serial])
  function roster(why='',lazy=false){
    // Anyone can flip a switch as fast as they like, so those wait for the tick.
    if(lazy){rosterDue=true;return}
    rosterDue=false
    const m=encode(['roster',list(),why])
    for(const p of guests())p.line.push(m)
  }
  // The connection is gone, the player may be back in a moment.
  function dropped(p){
    p.link.close();silence(p.link)
    p.link=null;p.line.detach()
    p.away=true;p.awayAt=age;p.ping=0
    roster();touch()
  }
  // The place is free again.
  function vacate(p,why){
    seats=seats.filter(q=>q!==p)
    p.line.detach()
    if(why!=='removed'){
      departed.set(p.token,{id:p.id,until:now()+times.back})
      if(departed.size>64)departed.delete(departed.keys().next().value)
    }
    const was=card(p)
    roster(why);touch()
    emit('leave',was,why)
  }
  function dismiss(p,why){
    if(p.link){sayBye(p.link,why);p.link=null}
    vacate(p,why)
  }
  function kick(id){
    const p=role==='host'&&guests().find(p=>p.id===id)
    if(!p)return
    banned.add(p.token)
    dismiss(p,'removed')
  }
  function begin(dataFor){
    if(role!=='host'||state==='opening'||typeof dataFor!=='function')return false
    // Everything is made before anyone is told, so an error in dataFor changes nothing.
    const packs=guests().map(p=>[p,encode(['begin',dataFor({...card(p),returning:!!p.returning,late:false}),false,epoch+1])])
    if(packs.some(([,data])=>data.length>maxMessage))throw Error('Start data is larger than 8 MB')
    const own=dataFor({...card(seats[0]),returning:false,late:false})
    runEpoch=++epoch;startFor=dataFor;state='playing'
    for(const [p,data] of packs)p.line.push(data)
    touch()
    emit('begin',own,{late:false})
    return true
  }
  function lobby(){
    if(role!=='host'||state!=='playing')return false
    epoch++;startFor=null;state='lobby';ready=false
    const m=encode(['lobby',epoch])
    for(const p of guests()){p.ready=false;p.line.push(m)}
    roster();touch()
    return true
  }
  function fromGuest(p,[what,a,b,c]){
    if(what==='m'){
      // Sent before this guest knew that a new run had begun.
      if(state==='playing'&&!(c>=runEpoch))return
      if(isKind(a))emit('message',a,b,p.id)
    }else if(what==='ready'){
      // One sent before the way back to the lobby would tick a fresh box.
      if(b!==epoch)return
      p.ready=a===true
      roster('',true);touch()
    }else if(what==='profile'){
      p.name=cleanName(text(a?.name));p.look=cleanLook(a?.look)
      roster('',true);touch()
    }
  }

  // ---- a guest's side
  function join(typed){
    const wanted=codes.normalise(typed)
    if(!codes.valid(wanted)){
      if(role)return
      fail('code')
      return
    }
    if(role&&wanted===code)return
    leave();start('guest')
    state='joining';code=wanted
    dial();touch()
  }
  function dial(){
    const me=++turn
    call?.close()
    calling=true;online=false;calledAt=age
    call=transport.dial(code,{
      online(){if(me===turn)online=true},
      link(link){if(me===turn)greet(link);else link.close()},
      error(kind){if(me===turn)missed(kind)}
    })
  }
  // On the way in the first failure counts. On the way back there is time to try again.
  function missed(kind){
    if(!away||kind==='browser')return fail(kind)
    call?.close();call=null
    turn++;calling=false;retryAt=age+second
  }
  function greet(link){
    const me=turn
    link.onclose=()=>{if(me===turn)missed('blocked')}
    link.onframe=data=>{
      const f=bytesOf(data)
      if(me!==turn||!f||f[0]!==frames.shake)return
      const v=decode(f.subarray(1))
      if(!v||typeof v!=='object')return
      if(v.refuse!==undefined)return fail(sentences.has(v.refuse)?v.refuse:'fault')
      settle(link,v)
    }
    link.send(tagged(frames.shake,encode({protocol,build:String(build),name,look,ready,token,key:host?.stale?undefined:host?.key,got:host?.line.got})))
  }
  function settle(link,v){
    if(!Number.isInteger(v.id)||v.id<1||v.id>=maxPlayers||!isKey(v.key))return fail('fault')
    const again=away,resumed=v.resumed===true&&host?.key===v.key&&count(v.got)>=host.line.base
    if(v.resumed===true&&!resumed)return fail('fault')
    if(mine!==v.id)seats=seats.filter(p=>p.id!==mine)
    calling=away=false;mine=v.id
    if(!resumed){
      host={id:0,key:v.key,line:createLine()}
      // Until the start data is here this guest is in no run at all.
      epoch=v.playing===true?-1:count(v.epoch)
      if(v.playing!==true||!again)state='lobby'
      if(v.playing!==true&&again)ready=false
    }
    listen(host,link)
    host.line.attach(link,resumed?count(v.got):0)
    if(!resumed)setRoster(v.players,'',!again)
    const own=seats.find(p=>p.id===mine)
    if(own&&(own.name!==name||own.look!==look))host.line.push(encode(['profile',{name,look}]))
    if(own&&!resumed&&own.ready!==ready)host.line.push(encode(['ready',ready,epoch]))
    touch()
  }
  // The host's word on who is here. Differences become events.
  function setRoster(rows,why,quiet=false){
    if(!Array.isArray(rows))return
    const next=[]
    for(const row of rows.slice(0,maxPlayers)){
      if(!Array.isArray(row))continue
      const [id,n,l,r,gone,s]=row
      if(!Number.isInteger(id)||id<0||id>=maxPlayers||next.some(p=>p.id===id))continue
      next.push({id,name:cleanName(text(n)),look:cleanLook(l),ready:r===true,away:gone===true,serial:count(s),
        ping:seats.find(p=>p.id===id)?.ping??0})
    }
    if(!next.some(p=>p.id===mine))return
    next.sort((a,b)=>a.id-b.id)
    const before=seats,me=life
    const same=(p,all)=>p.id===mine||all.some(q=>q.id===p.id&&q.serial===p.serial)
    seats=next;touch()
    if(quiet)return
    for(const p of before)if(me===life&&!same(p,next))emit('leave',card(p),['left','removed','reload','lost','fault'].includes(why)?why:'left')
    for(const p of next)if(me===life&&!same(p,before))emit('join',{...card(p),returning:false})
  }
  // The host is out of reach. Keep the state and try to get back in.
  function strayed(){
    host.link.close();silence(host.link)
    host.link=null;host.line.detach()
    away=true;awayAt=age;retryAt=age
    turn++;call?.close();call=null;calling=false
    touch()
  }
  function fromHost([what,a,b,c]){
    if(what==='m'){if(isKind(a))emit('message',a,b,0)}
    else if(what==='roster')setRoster(a,b)
    else if(what==='begin'){
      epoch=count(c);state='playing'
      touch()
      emit('begin',a,{late:b===true})
    }else if(what==='lobby'){
      epoch=count(a);state='lobby';ready=false
      touch()
    }
  }

  // ---- both sides
  const isKind=v=>typeof v==='string'&&v.length>0&&v.length<=longestKind
  function listen(p,link){
    const allow=createBudget(4000,800)
    p.link=link;p.quiet=0;p.rtt=undefined
    link.onframe=data=>{if(p.link===link)hear(p,data,allow)}
    link.onclose=()=>{if(p.link===link)role==='host'?dropped(p):strayed()}
    link.ondrain=()=>{if(p.link===link)p.line.pump()}
  }
  function hear(p,data,allow){
    const f=bytesOf(data)
    if(!f||!f.length||f.length>frameSize)return
    p.quiet=0
    const kind=f[0],reliable=kind===frames.whole||kind===frames.head||kind===frames.more
    if(!allow(now())){
      // A flood of state is thrown away. A flood of messages cannot be, so that ends it.
      if(reliable)broken(p)
      return
    }
    if(reliable){
      let message
      try{message=p.line.read(f)}catch{return broken(p)}
      const v=message&&decode(message)
      if(Array.isArray(v))role==='host'?fromGuest(p,v):fromHost(v)
    }else if(kind===frames.cast){
      if(f.length>1&&epoch>=0&&f[1]===(epoch&255))emit('cast',f.slice(2),p.id)
    }else if(kind===frames.ping&&f.length>=14)pong(p,f)
    else if(kind===frames.pong&&f.length===14){
      const v=view(f),trip=now()-v.getFloat64(1)
      p.line.ack(v.getUint32(9));p.hidden=f[13]===1
      if(trip>=0&&trip<60*second)p.rtt=p.rtt===undefined?trip:p.rtt+(trip-p.rtt)*.25
      if(role==='host'&&p.rtt!==undefined){
        const next=Math.max(1,p.rtt),was=rounded(p.ping)
        p.ping=next
        if(rounded(next)!==was)touch()
      }
    }else if(kind===frames.bye){
      if(role!=='host')return fail(farewells[f[1]]??'left')
      silence(p.link);p.link.close();p.link=null
      vacate(p,'left')
    }
  }
  const broken=p=>role==='host'?dismiss(p,'fault'):fail('fault')
  const view=f=>new DataView(f.buffer,f.byteOffset,f.length)
  const hidden=()=>globalThis.document?.hidden?1:0
  // Ping: our clock, how much we have, whether this tab is hidden, and from the
  // host also everybody's round trip. The answer sends the clock back.
  function ping(p){
    const f=new Uint8Array(role==='host'?14+2*maxPlayers:14),v=view(f)
    f[0]=frames.ping;f[13]=hidden()
    v.setFloat64(1,now());v.setUint32(9,p.line.got)
    if(role==='host')for(const q of seats)v.setUint16(14+2*q.id,Math.min(65535,Math.round(q.ping)))
    if(!p.link.cast(f))p.link?.send(f)
  }
  function pong(p,f){
    const v=view(f),back=f.slice(0,14),b=view(back)
    p.line.ack(v.getUint32(9));p.hidden=f[13]===1
    back[0]=frames.pong;back[13]=hidden();b.setUint32(9,p.line.got)
    if(!p.link.cast(back))p.link?.send(back)
    if(role==='guest'&&f.length===14+2*maxPlayers){
      let changed=false
      for(let i=0;i<seats.length;i++){
        const q=seats[i],next=v.getUint16(14+2*q.id)
        if(rounded(next)!==rounded(q.ping))changed=true
        q.ping=next
      }
      if(changed)touch()
    }
  }
  // Time only counts while this tab is really running. After a long stall or a
  // closed lid nobody is thrown out before they had a chance to be heard.
  function tick(){
    const t=now(),step=Math.max(0,Math.min(t-last,1.5*second)),me=life
    last=t;age+=step;beat+=step
    const due=beat>=second
    if(due)beat%=second
    if(role==='host'){
      if(state==='opening'&&age-openedAt>times.connect)return fail('network')
      if(strangers.size)for(const s of [...strangers])if(age-s.since>times.hello){strangers.delete(s);s.link.close()}
      const cur=seats
      for(let i=0;i<cur.length;i++){
        const p=cur[i]
        if(!p.line)continue
        if(me!==life)return
        if(p.link){if(attend(p,step,due))dropped(p)}
        else if(p.line.size>maxKept)p.stale=true
        if(!p.link&&age-p.awayAt>times.away)vacate(p,'lost')
      }
      if(me===life&&rosterDue)roster()
    }else if(role==='guest'){
      if(host?.link){if(attend(host,step,due))strayed()}
      else if(!away){
        if(age-calledAt>times.connect)fail(online?'blocked':'network')
      }else if(age-awayAt>times.away)fail('lost')
      else if(host.line.size>maxKept&&!host.stale)host.stale=true
      else if(calling?age-calledAt>times.attempt:age>=retryAt)dial()
    }
  }
  // True when this connection should be given up.
  function attend(p,step,due){
    p.quiet+=step
    if(p.quiet>(p.hidden?times.hidden:times.silence))return true
    if(p.line.size>maxKept){p.stale=true;return true}
    p.line.pump()
    if(due)ping(p)
    return false
  }

  // ---- what the game calls
  function setReady(value){
    if(!role||ready===!!value)return
    ready=!!value
    if(role==='host')roster('',true)
    else host?.line.push(encode(['ready',ready,epoch]))
    touch()
  }
  function setProfile(next){
    const n=cleanName(next?.name??name),l=cleanLook(next?.look??look)
    if(n===name&&l===look)return
    name=n;look=l
    if(role==='host')roster('',true)
    else host?.line.push(encode(['profile',{name,look}]))
    touch()
  }
  // To one guest, or to all of them. A guest always reaches the host.
  function hasTarget(to,except){
    if(role!=='host')return !!host
    for(let i=0;i<seats.length;i++){
      const p=seats[i]
      if(p.line&&(to===undefined||p.id===to)&&p.id!==except)return true
    }
    return false
  }
  function sendTo(kind,data,to,except){
    if(!isKind(kind)||!hasTarget(to,except))return false
    let m
    try{m=encode(role==='host'?['m',kind,data]:['m',kind,data,epoch])}catch(e){report(e);return false}
    if(m.length>maxMessage){report(Error('Message "'+kind+'" is larger than 8 MB'));return false}
    if(role==='host'){
      for(let i=0;i<seats.length;i++){
        const p=seats[i]
        if(p.line&&(to===undefined||p.id===to)&&p.id!==except)p.line.push(m)
      }
    }else if(host)host.line.push(m)
    return true
  }
  function send(kind,data,to){return sendTo(kind,data,to,-1)}
  function relaySend(kind,data,except){return role==='host'?sendTo(kind,data,undefined,except):false}
  // A connection that cannot keep up misses this one and gets the next.
  function castTo(bytes,to,except){
    if(!(bytes instanceof Uint8Array)||bytes.length>maxCast||epoch<0)return false
    if(role!=='host'){
      if(!host?.link||host.link.pending>castWater)return false
      const f=new Uint8Array(bytes.length+2)
      f[0]=frames.cast;f[1]=epoch&255;f.set(bytes,2)
      return host.link.cast(f)
    }
    let f=null,went=false
    for(let i=0;i<seats.length;i++){
      const p=seats[i]
      if(!p.line||(to!==undefined&&p.id!==to)||p.id===except||!p.link||p.link.pending>castWater)continue
      if(!f){f=new Uint8Array(bytes.length+2);f[0]=frames.cast;f[1]=epoch&255;f.set(bytes,2)}
      went=p.link.cast(f)||went
    }
    return went
  }
  function cast(bytes,to){return castTo(bytes,to,-1)}
  function relayCast(bytes,except){return role==='host'?castTo(bytes,undefined,except):false}
  return {
    get state(){return state},get role(){return role},get code(){return code},get error(){return error},
    get me(){return mine},get away(){return away},get waiting(){return waiting()},get players(){return players},
    get profile(){return {name,look}},
    host:open,join,leave,setProfile,setReady,kick,begin,lobby,send,cast,relaySend,relayCast,on
  }
}
