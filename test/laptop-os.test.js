import assert from 'node:assert/strict'
import test from 'node:test'
import {createOs,choices,cleanCode,W,H,bar} from '../src/wild/laptop-os.js'
import {createBindings,actions} from '../src/wild/bindings.js'

const crew=[
  {id:0,name:'Alder',look:'male',ready:true,host:true,ping:0,away:false},{id:1,name:'Wren',look:'female',ready:true,host:false,ping:34,away:false},
  {id:2,name:'Rook',look:'male',ready:false,host:false,ping:112,away:false},{id:3,name:'Marlow',look:'female',ready:true,host:false,ping:61,away:false}]
function desk(){
  const calls=[],sounds=[],log=n=>(...a)=>{calls.push([n,...a])}
  const session={state:'idle',role:null,code:'',error:'',me:null,players:[]}
  const app={options:{sensitivity:1,volume:.5,quality:'high',scale:100,fov:69,limit:240,motion:.84,lens:true,fps:false,fullscreen:true,hints:true,instruments:true,invert:false,toggleAim:false,toggleCrouch:false},
    setOption(n,v){calls.push(['setOption',n,v]);app.options[n]=v},saved:null,notice:'',playing:false,clock:'08:15',squad:null,outcome:null,credits:'# Sound\n\n'+Array.from({length:60},(_,i)=>'- Recording '+i+', https://freesound.org/s/'+i+'/').join('\n'),
    profile:{name:'Alder',look:'male'},setProfile(p){calls.push(['setProfile',p]);app.profile={...p}},session,act:{}}
  for(const n of ['solo','continue','host','join','leave','ready','start','kick','resume','restart','menu','again'])app.act[n]=log(n)
  app.act.copy=t=>{calls.push(['copy',t]);return Promise.resolve(true)}
  const keys=createBindings(),os=createOs({app,keys,sound:n=>sounds.push(n)})
  const lobby=(role,n,state='lobby')=>Object.assign(session,{state,role,code:'K7M4QX',error:'',me:role==='host'?0:2,players:crew.slice(0,n).map(p=>({...p,you:p.id===(role==='host'?0:2)}))})
  const ids=()=>os.layout().live.map(w=>w.id),at=id=>os.layout().live.find(w=>w.id===id)
  const over=id=>{const w=at(id);assert.ok(w,id+' is not on '+os.page+': '+ids());os.move(w.x+w.w/2,w.y+w.h/2)}
  const click=id=>{over(id);os.down(0);os.up(0)}
  const press=(code,key=code,more={})=>os.key({code,key,...more})
  const type=text=>{for(const c of text)press(/\d/.test(c)?'Digit'+c:'Key'+c.toUpperCase(),c)}
  const said=()=>{const s=os.layout();return [...s.blocks,...(s.modal??[])].map(b=>b.text??b.lines?.join(' ')??b.label??'').join(' | ')}
  return {os,app,session,calls,sounds,keys,lobby,ids,at,over,click,press,type,said,last:()=>calls.at(-1)}
}

test('every page has its widgets, inside the screen and clear of each other',()=>{
  const d=desk(),{os,app,session,lobby}=d
  const has=(...want)=>{const ids=d.ids();for(const id of want)assert.ok(ids.includes(id),os.page+' lacks '+id+': '+ids)}
  const tidy=where=>{
    const list=os.layout().live
    assert.equal(new Set(list.map(w=>w.id)).size,list.length,where+' repeats an id')
    for(const w of list){
      assert.ok(w.label,where+' '+w.id+' has no name')
      assert.ok(w.x>=0&&w.x+w.w<=W&&(w.clip||w.y>=bar&&w.y+w.h<=H),where+' '+w.id+' leaves the screen')
      // Big enough to hit without care.
      assert.ok(w.w>=60&&w.h>=48,where+' '+w.id+' is small')
      for(const o of list)if(o!==w)assert.ok(w.x+w.w<=o.x||o.x+o.w<=w.x||w.y+w.h<=o.y||o.y+o.h<=w.y,where+': '+w.id+' lies on '+o.id)
    }
  }
  os.open('home');has('solo','host','join','operator','settings','controls','credits');assert.ok(!d.ids().includes('continue'));tidy('home')
  app.saved={survived:4364};os.open('home');has('continue');tidy('home, saved');assert.match(d.at('continue').sub,/01:12:44/)
  lobby('host',4);os.open('lobby');has('leave','copy','start','kick1','kick2','kick3');tidy('lobby, host')
  lobby('guest',3);os.open('lobby');has('leave','copy','ready');assert.ok(!d.ids().some(i=>i.startsWith('kick')));tidy('lobby, guest')
  Object.assign(session,{state:'idle',players:[]})
  os.open('join');has('back','code','enter');tidy('join')
  os.open('operator');has('back','male','female','name');tidy('operator')
  os.open('settings');has(...choices.flatMap(c=>c[1]).map(o=>'opt:'+o[0]));tidy('settings')
  assert.deepEqual(choices.flatMap(c=>c[1]).map(o=>o[0]).sort(),Object.keys(app.options).sort())
  os.open('controls');has('defaults',...actions.flatMap(a=>['key:'+a.id+':0','key:'+a.id+':1']));tidy('controls')
  os.open('credits');has('back');tidy('credits')
  os.open('pause');has('resume','settings','controls','restart','menu');tidy('pause')
  os.act('restart');has('confirm','cancel');assert.equal(d.ids().length,2);tidy('question')
  lobby('host',4,'playing');os.open('pause');has('resume','settings','controls','leave','copy');assert.ok(!d.ids().includes('restart'));tidy('pause, squad')
  assert.match(d.said(),/does not stop/)
  Object.assign(session,{state:'idle',players:[]});app.outcome={title:'Transmission lost',reason:'The infected overwhelmed you.',survived:900,kills:3,waves:1,best:4000}
  os.open('outcome');has('again','menu');tidy('outcome')
  lobby('guest',3,'playing');os.open('outcome');assert.ok(!d.ids().includes('again'));has('leave');assert.match(d.said(),/Waiting for the host/)
  lobby('host',3,'playing');os.open('outcome');has('again','leave');tidy('outcome, host')
})

test('actions run inside the event that asked for them',()=>{
  const d=desk()
  d.os.open('home');d.click('solo');assert.deepEqual(d.calls,[['solo']])
  d.app.saved={survived:4364};d.os.open('home')
  d.click('continue');assert.deepEqual(d.last(),['continue'])
  // With a run at stake it asks once.
  d.click('solo');assert.equal(d.calls.length,2);assert.ok(d.os.asking)
  d.click('confirm');assert.deepEqual(d.last(),['solo'])
  d.os.open('pause');d.click('resume');assert.deepEqual(d.last(),['resume'])
  for(const [id,name] of [['restart','restart'],['menu','menu']]){
    d.os.open('pause');const n=d.calls.length
    d.click(id);assert.equal(d.calls.length,n);d.press('Enter');assert.deepEqual(d.last(),[name])
  }
  d.lobby('host',2);d.os.open('lobby');d.click('start');assert.deepEqual(d.last(),['start'])
})

test('a button only counts when the mouse is let go on it',()=>{
  const d=desk();d.os.open('home')
  d.over('solo');d.os.down(0);assert.equal(d.os.pressed,'solo');d.over('settings');assert.equal(d.os.pressed,null);d.os.up(0)
  assert.deepEqual(d.calls,[]);assert.equal(d.os.page,'home')
  d.over('solo');d.os.down(2);d.os.up(2);assert.deepEqual(d.calls,[])
  d.os.move(1200,500,false);assert.equal(d.os.hover,null)
})

test('hosting: opening, failing, trying again, waiting for the others',()=>{
  const d=desk();d.os.open('home')
  d.click('host');assert.deepEqual(d.last(),['host']);assert.equal(d.os.page,'lobby')
  d.session.state='opening';d.os.tick(.1);assert.match(d.said(),/Opening link/)
  Object.assign(d.session,{state:'idle',error:'The connection server did not answer.'});d.os.tick(2)
  assert.match(d.said(),/did not answer/);assert.equal(d.at('again').label,'Try again')
  d.click('again');assert.deepEqual(d.last(),['host'])
  d.lobby('host',1);d.os.tick(.1);assert.ok(!d.at('start').disabled);assert.ok(d.sounds.includes('chime'))
  d.lobby('host',3);d.os.touch();assert.ok(d.at('start').disabled);assert.match(d.said(),/Waiting for Rook/)
  const n=d.calls.length;d.click('start');assert.equal(d.calls.length,n);assert.equal(d.sounds.at(-1),'deny')
  d.session.players[2].ready=true;d.os.touch();d.click('start');assert.deepEqual(d.last(),['start'])
  d.click('kick2');assert.match(d.said(),/Remove Rook/);d.click('confirm');assert.deepEqual(d.last(),['kick',2])
  d.click('leave');assert.ok(d.os.asking);d.click('cancel');assert.equal(d.os.page,'lobby')
  d.click('leave');d.click('confirm');assert.deepEqual(d.last(),['leave']);assert.equal(d.os.page,'home')
})

test('the squad list stays while the drop begins',()=>{
  for(const role of ['host','guest']){
    const d=desk();d.lobby(role,3);d.os.open('lobby');d.os.tick(.1)
    d.lobby(role,3,'playing');d.os.tick(.1)
    assert.doesNotMatch(d.said(),/No link|closed/);assert.ok(!d.ids().includes('again'))
    assert.ok(d.at('start').disabled);assert.equal(d.at('start').label,'Drop started')
    assert.equal(d.os.layout().blocks.filter(b=>b.t==='slot'&&b.player).length,3)
    assert.equal(d.os.layout().shot.figures.length,3)
  }
  // The error card needs an error, or a link that was lost.
  const d=desk();d.os.open('lobby');d.os.tick(5)
  assert.doesNotMatch(d.said(),/No link|closed/);assert.equal(d.at('again').label,'Open a link')
  d.session.state='lost';d.os.touch();assert.match(d.said(),/No link/)
})

test('copying says so, and says why not',async()=>{
  const d=desk();d.lobby('host',1);d.os.open('lobby')
  d.click('copy');assert.deepEqual(d.last(),['copy','K7M4QX']);await null;await null
  assert.equal(d.at('copy').label,'Copied');for(let i=0;i<120;i++)d.os.tick(1/60);assert.equal(d.at('copy').label,'Copy code')
  d.app.act.copy=()=>Promise.reject(Error());d.click('copy');await null;await null;await null
  assert.equal(d.at('copy').label,'Copy code');assert.match(d.os.status,/did not allow/)
})

test('a join code is typed, pasted and corrected',()=>{
  assert.equal(cleanCode(' k7m-4qx\n'),'K7M4QX')
  const d=desk();d.os.open('home');d.click('join')
  assert.ok(d.at('enter').disabled);d.press('Enter');assert.deepEqual(d.calls,[])
  d.type('k7');assert.equal(d.os.key({code:'Minus',key:'-'}),'-');assert.equal(d.os.key({code:'Space',key:' '}),' ');d.type('m')
  assert.equal(d.os.code,'K7M')
  assert.equal(d.press('Backspace','Backspace'),'Backspace');assert.equal(d.os.code,'K7')
  assert.ok(d.os.paste('k7m 4qx'));assert.equal(d.os.code,'K7M4QX');assert.ok(!d.at('enter').disabled)
  d.type('z');assert.equal(d.os.code,'K7M4QX');assert.equal(d.sounds.at(-1),'deny')
  assert.equal(d.os.key({code:'KeyV',key:'v',ctrlKey:true}),false)
  d.press('Enter');assert.deepEqual(d.last(),['join','K7M4QX'])
  d.session.state='joining';d.os.tick(.1);assert.ok(d.at('enter').disabled)
  Object.assign(d.session,{state:'idle',error:'No squad has that code.'});d.os.tick(1)
  assert.match(d.said(),/No squad has that code/);assert.equal(d.os.page,'join')
  d.press('Enter');d.lobby('guest',3);d.os.tick(.1);assert.equal(d.os.page,'lobby')
  d.click('ready');assert.deepEqual(d.last(),['ready',true])
  // Esc from the lobby leaves it and ends up on the main menu, not on the code.
  d.press('Escape');d.press('Enter');assert.deepEqual(d.last(),['leave']);assert.equal(d.os.page,'home')
})

test('operator: look and call sign apply at once',()=>{
  const d=desk();d.os.open('operator')
  d.click('female');assert.deepEqual(d.last(),['setProfile',{name:'Alder',look:'female'}])
  d.click('name');for(let i=0;i<5;i++)d.press('Backspace','Backspace')
  assert.equal(d.app.profile.name,'A','an empty name is never passed on')
  assert.match(d.said(),/at least one letter/)
  d.type('Fox');d.press('Digit1','<');d.press('Space',' ');d.type('Two is far too long')
  assert.match(d.app.profile.name,/^Fox Two/);assert.ok([...d.app.profile.name].length<=14)
  const shot=d.os.layout().shot,yaw=()=>d.os.layout().shot.figures[0].yaw,was=yaw()
  d.os.move(shot.x+200,shot.y+200);d.os.down(0);d.os.move(shot.x+300,shot.y+210);d.os.up(0)
  assert.ok(yaw()>was+.5);assert.equal(d.os.dragging,null)
})

test('settings: sliders drag, steppers step, switches switch',()=>{
  const d=desk();d.os.open('pause');d.click('settings')
  const drag=(id,k)=>{const {track:t,y,h}=d.at(id);d.os.move(t.x+t.w*.5,y+h/2);d.os.down(0);d.os.move(t.x+t.w*k,y-200);d.os.up(0)}
  drag('opt:fov',1.4);assert.equal(d.app.options.fov,88);drag('opt:fov',-1);assert.equal(d.app.options.fov,52)
  drag('opt:sensitivity',.5);assert.ok(Math.abs(d.app.options.sensitivity-1.55)<1e-9)
  d.click('opt:invert');assert.equal(d.app.options.invert,true)
  const q=d.at('opt:quality');d.os.move(q.x+q.w-20,q.y+20);d.os.down(0);d.os.up(0);assert.equal(d.app.options.quality,'ultra')
  d.os.move(q.x+q.w-280,q.y+20);d.os.down(0);d.os.up(0);assert.equal(d.app.options.quality,'high')
  d.os.mark('opt:volume');d.press('ArrowRight');assert.equal(d.app.options.volume,.55);d.press('ArrowLeft');d.press('ArrowLeft');assert.equal(d.app.options.volume,.45)
  d.os.mark('opt:limit');d.press('ArrowRight');assert.equal(d.app.options.limit,0,'the list goes round')
  d.os.mark('opt:lens');d.press('Space',' ');assert.equal(d.app.options.lens,false)
})

test('controls: a key is taken, traded, cleared and restored',()=>{
  const d=desk();d.os.open('controls')
  assert.ok(d.at('defaults').disabled)
  d.click('key:forward:0');assert.equal(d.os.waiting,'key:forward:0');assert.match(d.os.status,/Forward/)
  d.press('Escape');assert.equal(d.os.waiting,null);assert.equal(d.os.page,'controls')
  d.click('key:forward:0');d.press('KeyS','s');assert.deepEqual(d.keys.keysOf('forward'),['KeyS']);assert.match(d.os.note,/Back moved to W/)
  d.click('key:jump:1');d.over('key:jump:1');d.os.down(1);d.os.up(1);assert.ok(d.keys.keysOf('jump').includes('Mouse1'))
  d.click('key:jump:0');d.os.wheel(-1);assert.ok(d.keys.keysOf('jump').includes('WheelUp'))
  d.click('key:crouch:1');d.press('Backspace','Backspace');assert.equal(d.keys.keysOf('crouch').length,1)
  d.click('key:jump:0');d.press('Tab');assert.equal(d.os.waiting,null,'Tab can be a key too')
  d.click('key:back:0');d.over('defaults');d.os.down(0);d.os.up(0);assert.ok(!d.keys.custom());assert.equal(d.os.waiting,null)
  // The wheel scrolls when no key is wanted.
  const y=d.at('key:forward:0').y;d.os.wheel(1);for(let i=0;i<60;i++)d.os.tick(1/60);assert.ok(d.at('key:forward:0').y<y-100)
  const {view}=d.os.layout();d.os.move(view.thumb.x+8,view.thumb.y+20);d.os.down(0);assert.equal(d.os.dragging,'scroll')
  d.os.move(view.thumb.x+8,H+400);d.os.up(0)
  const end=d.at('key:'+actions.at(-1).id+':0');assert.ok(end.y+end.h<=H&&end.y>bar,'the last action can be reached')
  // What has scrolled out of the frame cannot be clicked.
  const first=d.at('key:forward:0');d.os.move(first.x+20,Math.max(100,first.y+20));assert.notEqual(d.os.hover,'key:forward:0')
})

test('Esc goes back one page at a time and ends in the game',()=>{
  const d=desk();d.os.open('pause')
  d.click('controls');d.press('Escape');assert.equal(d.os.page,'pause');assert.deepEqual(d.calls,[])
  d.click('restart');d.press('Escape');assert.ok(!d.os.asking);assert.deepEqual(d.calls,[])
  d.press('Escape');assert.deepEqual(d.calls,[['resume']])
  d.os.open('home');assert.equal(d.press('Escape'),false,'nothing lies behind the main menu')
})

test('Tab, Enter, Space and the arrows reach everything',()=>{
  const d=desk();d.os.open('home')
  const seen=new Set();for(let i=0;i<d.ids().length;i++){d.press('Tab');seen.add(d.os.focus);assert.ok(d.os.outlined)}
  assert.equal(seen.size,d.ids().length)
  d.press('Tab','Tab',{shiftKey:true});assert.equal(d.os.focus,d.ids().at(-2))
  d.os.mark('solo');d.press('ArrowDown');assert.equal(d.os.focus,'host');d.press('ArrowUp');d.press('Enter');assert.deepEqual(d.last(),['solo'])
  d.os.mark('credits');d.press('Space',' ');assert.equal(d.os.page,'credits')
  d.over('back');d.os.down(0);assert.ok(!d.os.outlined,'the mouse takes the outline away');d.os.up(0);assert.equal(d.os.page,'home')
})

test('the start-up is short and any key ends it',()=>{
  const d=desk();d.os.open('home');d.os.start();assert.ok(d.os.booting);assert.deepEqual(d.ids(),[])
  assert.equal(d.press('KeyA','a'),true);assert.ok(!d.os.booting)
  d.os.start();let t=0;while(d.os.booting&&t<5){d.os.tick(1/60);t+=1/60}
  assert.ok(t<1.2,'took '+t);assert.equal(d.os.page,'home')
})

test('it is only drawn again when something changed',()=>{
  const d=desk();d.os.open('home');d.os.tick(1/60);const v=d.os.version
  for(let i=0;i<300;i++)d.os.tick(1/60)
  assert.equal(d.os.version,v)
  d.over('solo');assert.ok(d.os.version>v);const w=d.os.version;const at=d.at('solo');d.os.move(at.x+30,at.y+30);d.os.move(at.x+35,at.y+31);assert.equal(d.os.version,w)
})
