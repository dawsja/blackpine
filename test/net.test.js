import test from 'node:test'
import assert from 'node:assert/strict'
import {createSession} from '../src/wild/net/session.js'
import {memoryNet} from '../src/wild/net/transport-local.js'
import {frames,encode,tagged,protocol} from '../src/wild/net/wire.js'

// Minutes pass in no time, and every run is the same.
function createClock(){
  let t=1000,n=0
  const due=[]
  const clock={
    now:()=>t,
    after(ms,fn){
      const job={at:t+Math.max(0,ms),n:n++,fn}
      let i=due.length
      while(i&&due[i-1].at>job.at)i--
      due.splice(i,0,job)
      return ()=>{const i=due.indexOf(job);if(i>=0)due.splice(i,1)}
    },
    every(ms,fn){
      let cancel,on=true
      const next=()=>{cancel=clock.after(ms,()=>{fn();if(on)next()})}
      next()
      return ()=>{on=false;cancel()}
    },
    run(ms){
      const end=t+ms
      while(due.length&&due[0].at<=end){const job=due.shift();t=job.at;job.fn()}
      t=end
    }
  }
  return clock
}
function seeded(a=7){return ()=>{a=a+0x6d2b79f5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}}
const hex=n=>String(n).padStart(32,'0')
let tokens=0
function world(weather={}){
  const clock=createClock(),net=memoryNet({clock,random:seeded(),latency:20,jitter:5,...weather})
  function player(name,extra={}){
    const s=createSession({profile:{name,look:'female'},transport:net.transport(name),build:'t1',clock,token:hex(++tokens),...extra})
    s.log=[]
    for(const e of ['begin','join','leave','lost','message','cast'])s.on(e,(...a)=>s.log.push([e,...a]))
    s.count=0;s.on('change',()=>s.count++)
    s.said=kind=>s.log.filter(l=>l[0]===kind)
    return s
  }
  function squad(...names){
    const [host,...rest]=names.map(n=>player(n))
    host.host();clock.run(500)
    for(const g of rest){g.join(host.code);clock.run(500)}
    return [host,...rest]
  }
  return {clock,net,player,squad}
}
const names=s=>s.players.map(p=>p.id+p.name)

test('Four join in order, the fifth is told that the squad is full',()=>{
  const {clock,player,squad}=world()
  const all=squad('Alder','Birch','Cedar','Rook')
  for(const [i,s] of all.entries()){
    assert.equal(s.state,'lobby');assert.equal(s.me,i)
    assert.equal(s.role,i?'guest':'host');assert.equal(s.code,all[0].code)
    assert.deepEqual(names(s),['0Alder','1Birch','2Cedar','3Rook'])
    assert.deepEqual(s.players.map(p=>p.you),[0,1,2,3].map(n=>n===i))
    assert.deepEqual(s.players.map(p=>p.host),[true,false,false,false])
  }
  assert.deepEqual(all[0].said('join').map(l=>[l[1].id,l[1].name,l[1].returning]),[[1,'Birch',false],[2,'Cedar',false],[3,'Rook',false]])
  // Those already inside hear of the newcomer, who is not told about old friends.
  assert.deepEqual(all[1].said('join').map(l=>l[1].name),['Cedar','Rook'])
  assert.equal(all[3].said('join').length,0)
  const fifth=player('Finch')
  fifth.join(all[0].code);clock.run(1000)
  assert.equal(fifth.state,'lost');assert.equal(fifth.error,'That squad is full.')
  assert.deepEqual(fifth.said('lost'),[['lost','full']])
  assert.equal(fifth.role,null);assert.equal(fifth.me,null)
  assert.equal(all[0].players.length,4)
  // A place that is given up can be had again.
  all[2].leave();clock.run(200)
  assert.equal(all[2].state,'idle')
  assert.deepEqual(all[0].said('leave').map(l=>[l[1].id,l[2]]),[[2,'left']])
  assert.deepEqual(all[3].said('leave').map(l=>[l[1].name,l[2]]),[['Cedar','left']])
  fifth.join(all[0].code.toLowerCase());clock.run(1000)
  assert.equal(fifth.me,2);assert.equal(fifth.error,'')
})

test('Ready, name, look and ping reach everybody',()=>{
  const {clock,squad}=world()
  const all=squad('Alder','Birch','Cedar')
  all[1].setReady(true);all[0].setReady(true)
  all[2].setProfile({name:'  <b>Wren</b>  and a very long tail',look:'male'})
  clock.run(3000)
  for(const s of all){
    assert.deepEqual(s.players.map(p=>p.ready),[true,true,false])
    assert.equal(s.players[2].name,'bWrenb and a v')
    assert.equal(s.players[2].look,'male')
    assert.equal(s.players[0].ping,0)
    for(const p of s.players.slice(1))assert.ok(p.ping>=40&&p.ping<=55,'ping '+p.ping)
  }
  all[2].setProfile({look:'robot'});clock.run(500)
  assert.equal(all[0].players[2].name,'bWrenb and a v')
  assert.equal(all[0].players[2].look,'male')
  // Nothing changes, nothing is announced.
  clock.run(2000)
  const before=all[0].count
  all[0].setReady(true);all[0].setProfile({name:'Alder'});clock.run(200)
  assert.ok(all[0].count-before<=1)
})

test('A run begins with everybody\'s own data, a late joiner gets it too, and lobby() brings all back',()=>{
  const {clock,player,squad}=world()
  const [host,a]=squad('Alder','Birch')
  a.setReady(true);clock.run(500)
  const asked=[]
  host.begin(p=>{asked.push([p.id,p.late]);return {seed:7,you:p.name}})
  assert.equal(host.state,'playing')
  assert.deepEqual(host.said('begin'),[['begin',{seed:7,you:'Alder'},{late:false}]])
  clock.run(200)
  assert.equal(a.state,'playing')
  assert.deepEqual(a.said('begin'),[['begin',{seed:7,you:'Birch'},{late:false}]])
  const late=player('Cedar')
  late.join(host.code);clock.run(500)
  assert.equal(late.state,'playing');assert.equal(late.waiting,false)
  assert.deepEqual(late.said('begin'),[['begin',{seed:7,you:'Cedar'},{late:true}]])
  assert.deepEqual(asked,[[1,false],[0,false],[2,true]])
  host.begin(()=>({seed:8}));clock.run(200)
  assert.deepEqual(late.said('begin')[1],['begin',{seed:8},{late:false}])
  assert.equal(host.lobby(),true);clock.run(200)
  for(const s of [host,a,late]){
    assert.equal(s.state,'lobby')
    assert.deepEqual(s.players.map(p=>p.ready),[false,false,false])
  }
  // Back in the lobby a newcomer is not thrown into the old run.
  const last=player('Rook')
  last.join(host.code);clock.run(500)
  assert.equal(last.state,'lobby');assert.equal(last.said('begin').length,0)
  // An error while making the data changes nothing.
  assert.throws(()=>host.begin(p=>{if(p.id===2)throw Error('no');return {}}),/no/)
  clock.run(200)
  for(const s of [host,a,late,last])assert.equal(s.state,'lobby')
})

test('600 kB of start data arrives whole and in order between small messages',()=>{
  const {clock,squad}=world({rate:400000,loss:.3,reorder:.4})
  const [host,a,b]=squad('Alder','Birch','Cedar')
  const big={items:Array.from({length:9000},(_,i)=>({i,x:Math.sin(i),name:'crate Ü '+i}))}
  const size=JSON.stringify(big).length
  assert.ok(size>5e5,size)
  host.send('before',1);host.send('before',{n:2},1)
  host.begin(()=>big)
  for(let i=0;i<50;i++)host.send('after',i)
  a.send('hello','from the lobby')
  let seen=0
  a.on('begin',()=>{seen=clock.now()})
  clock.run(12000)
  assert.ok(seen)
  assert.deepEqual(a.log.map(l=>l[0]).slice(0,4),['join','message','message','begin'])
  assert.deepEqual(a.said('begin')[0][1],big)
  assert.deepEqual(b.said('begin')[0][1],big)
  assert.deepEqual(a.said('message').map(l=>l[2]),[1,{n:2},...Array(50).keys()])
  assert.deepEqual(b.said('message').map(l=>l[2]),[1,...Array(50).keys()])
  // Written before the run began, read after it: it belongs to no run any more.
  assert.equal(host.said('message').length,0)
  assert.equal(a.state,'playing');assert.equal(a.away,false)
})

test('Loss and reordering touch state only, never messages',()=>{
  const {clock,net,squad}=world({latency:40,jitter:60,loss:.25,reorder:.3})
  const [host,a,b]=squad('Alder','Birch','Cedar')
  host.begin(()=>1);clock.run(500)
  for(let i=0;i<400;i++){
    host.cast(new Uint8Array([i&255,i>>8]));a.cast(new Uint8Array([i&255,i>>8]))
    if(i%4===0){host.send('n',i/4);a.send('n',i/4)}
    clock.run(25)
  }
  clock.run(2000)
  for(const s of [a,b,host]){
    const from=s===host?1:0
    assert.deepEqual(s.said('message').map(l=>[l[1],l[2],l[3]]),Array.from({length:100},(_,i)=>['n',i,from]))
    const got=s.said('cast').map(l=>l[1][0]|l[1][1]<<8)
    assert.ok(got.length>240&&got.length<360,'arrived '+got.length)
    assert.ok(got.some((n,i)=>i&&n<got[i-1]),'some arrive late')
    assert.ok(s.said('cast').every(l=>l[1].length===2&&l[1].byteOffset===0&&l[2]===from))
  }
  assert.ok(net.lost>100)
  assert.ok(host.players[1].ping>60&&host.players[1].ping<260)
})

test('State is dropped rather than queued on a slow line',()=>{
  const {clock,net,squad}=world()
  const [host,a]=squad('Alder','Birch')
  net.rate=20000
  let sent=0
  for(let i=0;i<200;i++){if(host.cast(new Uint8Array(1000).fill(i)))sent++;clock.run(10)}
  assert.ok(sent>30&&sent<70,'sent '+sent)
  clock.run(3000)
  assert.equal(a.said('cast').length,sent)
  assert.equal(host.cast(new Uint8Array(16001)),false)
  assert.equal(host.cast('text'),false)
  assert.equal(host.cast(new Uint8Array(4),3),false)
})

test('State from before a run began does not leak into it',()=>{
  const {clock,net,squad}=world()
  const [host,a]=squad('Alder','Birch')
  host.begin(()=>1);clock.run(500)
  net.rate=100000
  host.begin(()=>'x'.repeat(300000))
  net.rate=Infinity
  host.cast(new Uint8Array([9]))
  a.cast(new Uint8Array([5]))
  a.send('shot',1)
  clock.run(100)
  assert.equal(a.said('begin').length,1,'the second start is still on its way')
  assert.equal(a.said('cast').length,0)
  clock.run(6000)
  assert.equal(a.said('begin').length,2)
  assert.equal(host.said('cast').length,0)
  assert.equal(host.said('message').length,0)
  a.send('shot',2);a.cast(new Uint8Array([6]));clock.run(100)
  assert.deepEqual(host.said('message'),[['message','shot',2,1]])
  assert.equal(host.said('cast').length,1)
})

test('A short drop is mended without anyone losing a message',()=>{
  const {clock,net,squad}=world()
  const [host,a,b]=squad('Alder','Birch','Cedar')
  host.begin(()=>1);clock.run(500)
  net.unplug('Birch')
  let n=0
  for(let i=0;i<110;i++){host.send('n',n);a.send('n',n++);clock.run(100)}
  assert.equal(host.players[1].away,true)
  assert.equal(b.players[1].away,true)
  assert.equal(a.state,'playing');assert.equal(a.away,true)
  net.plug('Birch');clock.run(4000)
  assert.equal(a.away,false);assert.equal(a.state,'playing')
  assert.equal(host.players[1].away,false)
  for(const s of [host,a])assert.deepEqual(s.said('message').map(l=>l[2]),Array.from({length:n},(_,i)=>i))
  assert.equal(a.said('begin').length,1,'the run goes on, it does not start again')
  for(const s of [host,a,b])assert.equal(s.said('leave').length+s.said('lost').length,0)
  assert.equal(host.said('join').length,2)
  // The same when both ends see it break.
  net.snap('Birch')
  assert.equal(a.away,true)
  host.send('n','x');clock.run(1500)
  assert.equal(a.away,false)
  assert.equal(a.said('message').at(-1)[2],'x')
  assert.equal(a.said('message').length,n+1)
})

test('A drop in the middle of the start data picks it up again',()=>{
  const {clock,net,squad}=world({rate:300000})
  const [host,a]=squad('Alder','Birch')
  const big='y'.repeat(900000)
  host.begin(()=>big);host.send('n',1)
  clock.run(1200)
  assert.equal(a.state,'lobby')
  net.snap('Birch')
  clock.run(12000)
  assert.equal(a.state,'playing')
  assert.deepEqual(a.log,[['begin',big,{late:false}],['message','n',1,0]])
})

test('Too much to catch up on: the guest starts afresh instead',()=>{
  const {clock,net,squad}=world()
  const [host,a]=squad('Alder','Birch')
  let n=0
  host.begin(()=>n++);clock.run(500)
  net.unplug('Birch');clock.run(9000)
  const lump='z'.repeat(1e6)
  for(let i=0;i<20;i++)host.send('n',lump)
  clock.run(1000);net.plug('Birch');clock.run(3000)
  assert.equal(a.state,'playing');assert.equal(a.away,false);assert.equal(a.me,1)
  assert.equal(a.said('message').length,0)
  assert.deepEqual(a.said('begin').map(l=>l[2].late),[false,true])
  assert.deepEqual(host.said('leave').map(l=>l[2]),['reload'])
  host.send('n',1);clock.run(200)
  assert.deepEqual(a.said('message'),[['message','n',1,0]])
})

test('Gone for longer: the place is kept for a while, then given back on return',()=>{
  const {clock,net,squad,player}=world()
  const [host,a,b]=squad('Alder','Birch','Cedar')
  host.begin(p=>({again:!!p.returning}));clock.run(500)
  const start=clock.now()
  let left=0
  host.on('leave',()=>{left=clock.now()-start})
  net.unplug('Birch');clock.run(40000)
  assert.ok(left>27000&&left<30500,'left after '+left)
  assert.deepEqual(host.said('leave').map(l=>[l[1].name,l[2]]),[['Birch','lost']])
  assert.equal(a.state,'lost');assert.equal(a.error,'The connection to the host was lost.')
  assert.equal(b.players.length,2)
  // A stranger gets the other free place, so that this one can come back.
  const c=player('Rook')
  c.join(host.code);clock.run(500)
  assert.equal(c.me,3)
  net.plug('Birch');a.join(host.code);clock.run(500)
  assert.equal(a.me,1)
  assert.deepEqual(host.said('join').at(-1)[1].returning,true)
  assert.deepEqual(a.said('begin').at(-1),['begin',{again:true},{late:true}])
  // After five minutes it is an ordinary place again.
  a.leave();clock.run(301000)
  a.join(host.code);clock.run(500)
  assert.equal(host.said('join').at(-1)[1].returning,false)
})

test('Full while someone is away, free for strangers once the place is given up',()=>{
  const {clock,net,squad,player}=world()
  const [host]=squad('Alder','Birch','Cedar','Rook')
  net.unplug('Cedar');clock.run(12000)
  const e=player('Finch')
  e.join(host.code);clock.run(500)
  assert.equal(e.error,'That squad is full.')
  clock.run(20000)
  e.join(host.code);clock.run(500)
  assert.equal(e.me,2)
})

test('A reload keeps the place, and a copied tab does not fight over it',()=>{
  const {clock,net,squad,player}=world()
  const [host,a]=squad('Alder','Birch')
  host.begin(()=>1);clock.run(300)
  // The page went without a word and is back before anyone noticed.
  const token=hex(tokens)
  net.unplug('Birch')
  const back=player('Birch2',{token})
  back.join(host.code);clock.run(500)
  assert.equal(back.me,1)
  assert.deepEqual(host.said('leave').map(l=>l[2]),['reload'])
  assert.equal(host.said('join').at(-1)[1].returning,true)
  assert.deepEqual(back.said('begin'),[['begin',1,{late:true}]])
  const copy=player('Birch3',{token})
  copy.join(host.code);clock.run(3000)
  assert.equal(copy.me,1)
  assert.equal(back.state,'lost');assert.equal(back.error,'You joined this squad from another tab.')
  assert.equal(host.players.length,2)
})

test('Kick: told why, and the door stays shut',()=>{
  const {clock,squad}=world()
  const [host,a,b]=squad('Alder','Birch','Cedar')
  a.kick(2);clock.run(200)
  assert.equal(host.players.length,3,'guests cannot kick')
  host.kick(0);host.kick(3);host.kick('1');host.kick()
  assert.equal(host.players.length,3)
  host.kick(1);clock.run(200)
  assert.equal(a.state,'lost');assert.equal(a.error,'You were removed from the squad.')
  assert.deepEqual(host.said('leave').map(l=>[l[1].id,l[2]]),[[1,'removed']])
  assert.deepEqual(b.said('leave').map(l=>[l[1].id,l[2]]),[[1,'removed']])
  a.join(host.code);clock.run(1000)
  assert.equal(a.error,'You were removed from the squad.')
  assert.equal(host.players.length,2)
})

test('The host leaves, or vanishes',()=>{
  const {clock,net,squad}=world()
  const [host,a,b]=squad('Alder','Birch','Cedar')
  const code=host.code
  host.leave();clock.run(200)
  assert.equal(host.state,'idle');assert.equal(host.code,'')
  for(const s of [a,b]){
    assert.equal(s.state,'lost');assert.equal(s.error,'The host left the squad.')
    assert.deepEqual(s.players,[]);assert.equal(s.code,code)
  }
  a.join(code);clock.run(1000)
  assert.equal(a.error,'No squad found with that code. Check it and try again.')
  const [other,c]=squad('Rook','Finch')
  other.begin(()=>1);clock.run(200)
  net.unplug('Rook');clock.run(9500)
  assert.equal(c.state,'playing');assert.equal(c.away,true)
  clock.run(22000)
  assert.equal(c.state,'lost');assert.deepEqual(c.said('lost'),[['lost','lost']])
})

test('Another version, a bad code and no network each say so',()=>{
  const {clock,net,squad,player}=world()
  const [host]=squad('Alder')
  const old=player('Birch',{build:'t0'})
  old.join(host.code);clock.run(500)
  assert.equal(old.error,'This squad is running a different version of the game. Reload the page on both computers.')
  const a=player('Cedar')
  a.join('nope');assert.equal(a.state,'lost');assert.match(a.error,/six letters/)
  a.join('BCDFGH');assert.equal(a.state,'joining');clock.run(500)
  assert.match(a.error,/^No squad found/)
  net.unplug('Cedar');a.join(host.code);clock.run(500)
  assert.equal(a.error,'Could not reach the matchmaking server. Check your connection.')
  a.host();clock.run(500)
  assert.equal(a.state,'lost');assert.match(a.error,/matchmaking/)
})

test('Nobody answers: give up after about 20 s with something to try',()=>{
  const {clock,player}=world()
  const mute={listen:()=>({close(){}}),dial:(code,on)=>{if(mute.known)clock.after(50,()=>on.online());return {close(){}}}}
  const a=player('Birch',{transport:mute})
  mute.known=true;a.join('BCDFGH');clock.run(19000)
  assert.equal(a.state,'joining');clock.run(2000)
  assert.match(a.error,/firewall.*Try another network/)
  mute.known=false;a.join('BCDFGH');clock.run(21000)
  assert.match(a.error,/matchmaking server/)
  a.host();clock.run(19000);assert.equal(a.state,'opening');clock.run(2000)
  assert.equal(a.state,'lost')
})

test('A code that is taken is swapped for another one',()=>{
  const {clock,net,player}=world()
  const inner=net.transport('Alder')
  let n=0
  const a=player('Alder',{transport:{...inner,listen:(code,on)=>n++<3?(clock.after(5,()=>on.error('taken')),{close(){}}):inner.listen(code,on)}})
  a.host();const first=a.code
  clock.run(1000)
  assert.equal(a.state,'lobby');assert.notEqual(a.code,first);assert.equal(n,4)
})

test('Any call at any time, in any order',()=>{
  const {clock,player,squad}=world()
  const s=player('Alder')
  s.leave();s.setReady(true);s.kick(1);s.lobby();s.cast(new Uint8Array(1))
  assert.equal(s.begin(()=>1),false);assert.equal(s.send('a',1),false)
  assert.equal(s.state,'idle');assert.equal(s.count,0)
  s.host();const code=s.code;s.host();assert.equal(s.code,code)
  clock.run(100);s.host();assert.equal(s.state,'lobby');assert.equal(s.code,code)
  s.join(code);assert.equal(s.role,'host')
  s.join('');assert.equal(s.role,'host','a typing error does not end a squad')
  const [other]=squad('Birch')
  s.join(other.code);s.join(other.code);s.leave();s.leave()
  assert.equal(s.state,'idle');clock.run(2000)
  assert.equal(s.state,'idle');assert.equal(other.players.length,1)
  s.join(other.code);s.setReady(true);s.setProfile({name:'Tully'})
  clock.run(50);s.setProfile({name:'Marlow'});clock.run(1000)
  assert.equal(s.state,'lobby')
  assert.deepEqual([other.players[1].name,other.players[1].ready],['Marlow',true])
  s.host();clock.run(500)
  assert.equal(s.role,'host');assert.equal(other.players.length,1)
  s.begin(()=>1);s.leave();clock.run(500);assert.equal(s.state,'idle')
  // So is beginning, and the newcomer is told once.
  const eager=player('Rook'),keen=player('Finch')
  eager.on('join',()=>eager.begin(()=>'go'));eager.host();clock.run(500)
  keen.join(eager.code);clock.run(500)
  assert.deepEqual(keen.said('begin'),[['begin','go',{late:false}]])
  // Leaving from inside an event is fine too.
  const quit=player('Cedar')
  quit.on('change',()=>{if(quit.state==='lobby')quit.leave()})
  quit.join(other.code);clock.run(1000)
  assert.equal(quit.state,'idle');assert.equal(other.players.length,1)
  const off=s.on('change',()=>assert.fail());off();off();s.host()
})

test('Garbage from strangers and from guests never reaches the game or stops the host',()=>{
  const {clock,net,squad}=world()
  const [host,a]=squad('Alder','Birch')
  const random=seeded(3),errors=[],before=console.error
  console.error=e=>errors.push(e)
  const dial=(use,wait=200)=>{
    let link
    net.transport('Villain').dial(host.code,{online(){},error(){},link(l){link=l;l.got=[];l.onframe=d=>l.got.push(new Uint8Array(d));l.onclose=()=>{l.gone=true};use?.(l)}})
    clock.run(wait)
    return link
  }
  const shake=v=>tagged(frames.shake,encode(v)),hello={protocol,build:'t1',name:'V',look:'male',token:hex(999)}
  for(const first of [new Uint8Array(0),new Uint8Array([1]),new Uint8Array(60000),shake(null),shake([]),shake('x'),shake({}),shake({protocol:'1',build:'t1'}),
    new Uint8Array([frames.shake,123,34]),tagged(frames.whole,encode(['m','a',1,0]))]){
    const l=dial(l=>l.send(first))
    assert.ok(l.gone,'closed after '+first.slice(0,9))
  }
  assert.equal(host.players.length,2)
  // Too many who say nothing are turned away, and the rest is thrown out in time.
  const quiet=Array.from({length:12},()=>dial(null))
  assert.equal(quiet.filter(l=>l.gone).length,4)
  clock.run(11000);assert.ok(quiet.every(l=>l.gone))
  // Now one that knows how to say hello.
  const get=()=>dial(l=>l.send(shake({...hello,name:{toString:1},look:'__proto__',ready:'yes',key:{},got:-1})))
  let v=get()
  assert.deepEqual(names(host),['0Alder','1Birch','2Survivor']);assert.equal(host.players[2].look,'male')
  assert.equal(host.players[2].ready,false)
  const say=m=>v.send(tagged(frames.whole,encode(m)))
  for(const m of [null,5,{},[],[[]],['nope',1],['m'],['m',5,1,0],['m','',1,0],['m','x'.repeat(41),1,0],['m',{a:1},1,0],
    ['ready',{},0],['profile'],['profile',null],['profile',{name:['a'],look:7}],['roster',[[0,'Evil']]],['begin',{},false,9],['lobby',3],['__proto__',{}]])say(m)
  v.send(new Uint8Array([frames.whole,123]));v.send(new Uint8Array([frames.whole]))
  for(const n of [0,1,5,13,14,15,22,300])for(const k of [0,4,5,6,8,9,200])v.send(new Uint8Array(n).fill(k,0,1).fill(255,1))
  v.send('text');v.send(new Uint8Array(20000).fill(frames.whole))
  for(let i=0;i<300;i++)v.cast(new Uint8Array(random()*40).map(()=>random()*256).fill(4+random()*3,0,1))
  clock.run(300)
  assert.deepEqual(names(host),['0Alder','1Birch','2Survivor'])
  assert.equal(host.said('message').length,0);assert.equal(host.state,'lobby')
  say(['m','ok',{fine:true},0]);clock.run(100)
  assert.deepEqual(host.said('message'),[['message','ok',{fine:true},2]])
  // Broken framing ends it, and so does a flood of messages.
  v.send(new Uint8Array([frames.head,255,255,255,255,1]));clock.run(100)
  assert.ok(v.gone);assert.equal(host.players.length,2)
  v=get();assert.equal(host.players.length,3)
  for(let i=0;i<6000;i++)v.send(tagged(frames.whole,encode(['m','spam',i,0])))
  clock.run(300)
  assert.ok(v.gone);assert.equal(host.players.length,2)
  assert.ok(host.said('message').length<4200)
  // Everybody else carries on.
  a.send('still',1);clock.run(100)
  assert.deepEqual(host.said('message').at(-1),['message','still',1,1])
  assert.equal(a.state,'lobby');assert.deepEqual(names(a),['0Alder','1Birch'])
  assert.equal(Object.prototype.x,undefined)
  assert.deepEqual(errors,[])
  // A listener that trips over a message is reported, and the next one still works.
  const off=host.on('message',()=>{throw Error('trip')})
  a.send('two',2);a.send('three',3);clock.run(100);off()
  assert.equal(host.said('message').at(-1)[1],'three')
  assert.equal(errors.length,2)
  console.error=before
})

test('A guest does not trust a host blindly either',()=>{
  const {clock,net,player}=world()
  let link,seen
  net.transport('Villain').listen('BCDFGH',{open(){},error(){},link(l){link=l;l.onframe=d=>{seen??=new Uint8Array(d)}}})
  clock.run(100)
  const key=hex(5),players=[[0,'Host','male',false,false,1],[1,'You','female',false,false,2]]
  const meet=reply=>{const a=player('Birch');a.join('BCDFGH');clock.run(100);link.send(tagged(frames.shake,encode(reply)));clock.run(100);return a}
  for(const bad of [{id:0,key},{id:9,key},{id:'1',key},{id:1},{id:1,key:'x'},{id:1,key,resumed:true,got:4},{refuse:'__proto__'}])
    assert.equal(meet(bad).state,'lost',JSON.stringify(bad))
  assert.match(meet({refuse:'__proto__'}).error,/broke/)
  const a=meet({id:1,key,epoch:0,players})
  assert.equal(a.state,'lobby')
  const say=m=>link.send(tagged(frames.whole,encode(m)))
  for(const rows of [null,{},'x',[],[[0]],[[0,'only the host','male']],[...Array(50)].map((_,i)=>[i,'x'])])say(['roster',rows,{}])
  clock.run(100)
  say(['roster',[[0,'<img src=x onerror=alert(1)>','toString',1,1,'x'],[1],[7],[2,'Third\u0000\u202e','male',true,false,3]],'__proto__'])
  clock.run(100)
  assert.deepEqual(a.players.map(p=>[p.id,p.name,p.look,p.ready]),[[0,'img srcx onerr','male',false],[1,'Birch','female',false],[2,'Third','male',true]])
  assert.equal(a.state,'lobby')
})

test('A stalled or hidden tab is not declared dead too soon, a silent one is',()=>{
  const clock=createClock(),net=memoryNet({clock,latency:10})
  // The host's own timer stops for a minute, as in a throttled tab without a worker.
  let halted=false
  const slow={...clock,every:(ms,fn)=>clock.every(ms,()=>{if(!halted)fn()})}
  const host=createSession({profile:{name:'Alder'},transport:net.transport('h'),clock:slow,token:hex(1)})
  const a=createSession({profile:{name:'Birch'},transport:net.transport('g'),clock,token:hex(2)})
  host.host();clock.run(100);a.join(host.code);clock.run(500)
  halted=true;clock.run(60000);halted=false
  assert.equal(a.away,false,'the host still answers, only its timer sleeps')
  clock.run(5000)
  assert.equal(host.players[1].away,false)
  // A closed lid: no timer, no messages. That much time passed is no proof of silence.
  halted=true;net.unplug('g');clock.run(20000);halted=false;net.plug('g');clock.run(260)
  assert.equal(host.players[1].away,false)
  clock.run(5000)
  assert.equal(host.players[1].away,false);assert.equal(a.state+a.away,'lobbyfalse')
  net.unplug('g');clock.run(6800)
  assert.equal(host.players[1].away,false)
  clock.run(2200)
  assert.equal(host.players[1].away,true)
})
