// The field laptop on every page, opening, closing, by night and in other
// window shapes. node scripts/laptop-scenes.mjs [name ...]
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync} from 'node:fs'
mkdirSync('qa',{recursive:true})
const only=process.argv.slice(2),port=Number(process.env.PORT)||5421
const server=await createServer({server:{port,strictPort:false,hmr:false,ws:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
const failures=[]
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  page.on('pageerror',e=>{console.error(e.stack);failures.push(e.message)})
  page.on('console',m=>{if(m.type()==='error'&&!/vite|WebSocket/i.test(m.text())){failures.push(m.text());console.error(m.text().slice(0,3000))}if(m.type()==='log')console.log(m.text())})
  await page.route('**/studio.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Laptop</title><style>body{margin:0;background:#000}</style><body></body>'}))
  await page.goto(server.resolvedUrls.local[0]+'studio.html')
  await page.evaluate(async()=>{const {bench}=await import('/scripts/laptop-bench.js');window.lab=await bench();console.log('ms',JSON.stringify(lab.times))})
  const shot=async(name,setup,arg)=>{
    if(only.length&&!only.includes(name))return
    await page.evaluate(setup,arg)
    await page.screenshot({path:'qa/laptop-'+name+'.jpg',type:'jpeg',quality:93})
    console.log('laptop-'+name)
  }
  // Frames of a movement side by side.
  const strip=async(name,setup,times,cols=4,w=640,h=360)=>{
    if(only.length&&!only.includes(name))return
    const url=await page.evaluate(async({setup,times,cols,w,h})=>{
      lab.size(w*2,h*2);(0,eval)('('+setup+')')()
      const sheet=document.createElement('canvas');sheet.width=cols*w;sheet.height=Math.ceil(times.length/cols)*h
      const c=sheet.getContext('2d');let at=0
      times.forEach((t,i)=>{
        while(at<t-1e-6){const d=Math.min(1/120,t-at);lab.draw(d);at+=d}
        if(!i)lab.draw(0)
        const x=i%cols*w,y=Math.floor(i/cols)*h
        c.drawImage(lab.renderer.domElement,x,y,w,h);c.font='600 22px Barlow';c.fillStyle='#000a';c.fillRect(x,y,92,30);c.fillStyle='#fff';c.fillText(t.toFixed(2)+' s',x+8,y+22)
      })
      lab.size();return sheet.toDataURL('image/jpeg',.92)
    },{setup:setup.toString(),times,cols,w,h})
    const {writeFileSync}=await import('node:fs');writeFileSync('qa/laptop-'+name+'.jpg',Buffer.from(url.split(',')[1],'base64'));console.log('laptop-'+name)
  }
  await page.evaluate(()=>{
    window.at=(x,y)=>{lab.laptop.pointer(x,y)}
    window.over=id=>{const p=lab.laptop.project(id);lab.laptop.pointer(p.x,p.y)}
    window.show=(name,then)=>{lab.laptop.open(name,{instant:true});lab.run(.4);then?.();lab.run(.6)}
    window.lobby=(role,n)=>{Object.assign(lab.app.session,{state:'lobby',role,code:'K7M4QX',error:'',me:role==='host'?0:2,players:structuredClone(lab.people.slice(0,n)).map(p=>({...p,you:p.id===(role==='host'?0:2)}))})}
    window.alone=()=>Object.assign(lab.app.session,{state:'idle',role:null,code:'',error:'',me:null,players:[]})
  })
  await shot('home',()=>{show('home',()=>over('solo'))})
  await shot('lobby',()=>{lobby('host',3);show('lobby',()=>over('start'))})
  await shot('lobby-guest',()=>{lobby('guest',4);show('lobby',()=>over('ready'))})
  await shot('opening-link',()=>{alone();lab.app.session.state='opening';show('lobby',()=>at(.1,-.2))})
  await shot('no-link',()=>{alone();lab.app.session.error='The connection server did not answer. Check your internet connection and try again.';show('lobby',()=>over('again'));alone()})
  await shot('join',()=>{alone();show('join',()=>{for(const c of 'K7M4')lab.laptop.key({key:c,code:'Key'+c});over('enter')})})
  await shot('operator',()=>{alone();show('operator',()=>over('female'))})
  await shot('settings',()=>{show('settings',()=>over('opt:fov'))})
  await shot('controls',()=>{show('controls',()=>over('key:sprint:1'))})
  await shot('credits',()=>{show('credits',()=>at(.3,0))})
  await shot('pause',()=>{alone();lab.app.notice='Run saved in this browser.';show('pause',()=>over('resume'))})
  await shot('question',()=>{show('pause',()=>{lab.laptop.os.act('restart');over('confirm')})})
  await shot('pause-squad',()=>{lobby('host',4);lab.app.session.state='playing';lab.app.squad=[{id:1,health:88,phase:'ground'},{id:2,health:12,phase:'ground',down:true},{id:3,health:0,phase:'lost'}];show('pause',()=>over('leave'))})
  await shot('outcome',()=>{alone();lab.app.outcome={title:'Transmission lost',reason:'The infected overwhelmed you.',survived:4364,kills:37,waves:5,best:7911};show('outcome',()=>over('again'))})
  await shot('night',()=>{alone();lab.app.notice='';lab.night(true);show('home',()=>over('host'));lab.night(false)})
  await shot('typing-night',()=>{lab.night(true);show('join',()=>{for(const c of 'K7M4QX')lab.laptop.key({key:c,code:'Key'+c});lab.run(.55)});lab.night(false)})
  await strip('open',()=>{lab.laptop.close({instant:true});lab.laptop.open('home')},[.08,.14,.2,.26,.32,.36,.4,.44,.48,.52,.56,.62,.7,.8,.9,1.1],4)
  await strip('close',()=>{lab.laptop.open('pause',{instant:true});lab.run(.5);lab.laptop.close()},[0,.05,.09,.12,.15,.18,.21,.24,.28,.34,.42,.5],4)
  for(const [name,w,h] of [['4x3',1440,1080],['21x9',2520,1080],['1440p',2560,1440]]){
    if(only.length&&!only.includes(name))continue
    await page.setViewportSize({width:w,height:h});await page.waitForTimeout(50)
    await shot(name,()=>{lab.size();lobby('host',4);show('lobby',()=>over('copy'));alone()})
  }
  if(!only.length||only.includes('drive'))await drive()
  // The same menus by hand: a real mouse and real keys, at the speed of a person.
  async function drive(){
    const check=(ok,what)=>{if(ok)console.log('  ok '+what);else{failures.push(what);console.error('  WRONG '+what)}}
    await page.setViewportSize({width:1600,height:900})
    await page.evaluate(()=>{lab.still();lab.size();lab.night(false);alone();lab.app.saved=null;lab.app.outcome=null;lab.app.squad=null;lab.app.calls.length=lab.sounds.length=0;lab.laptop.close({instant:true});lab.live();lab.laptop.open('home')})
    const spot=async id=>{await page.waitForFunction(id=>lab.laptop.progress>.995&&!lab.laptop.os.booting&&lab.laptop.project(id),id);return page.evaluate(id=>{const p=lab.laptop.project(id);return [(p.x+1)/2*innerWidth,(1-p.y)/2*innerHeight]},id)}
    const to=async id=>{const [x,y]=await spot(id);await page.mouse.move(x,y,{steps:6});await page.waitForTimeout(40)}
    const click=async id=>{await to(id);await page.mouse.down();await page.waitForTimeout(50);await page.mouse.up();await page.waitForTimeout(90)}
    const get=fn=>page.evaluate(fn),last=()=>get(()=>JSON.stringify(lab.app.calls.at(-1)))
    await to('host');check(await get(()=>lab.laptop.os.hover)==='host','the pointer on the panel is where the mouse is')
    // At the far corner of the picture the curve of the lens is strongest.
    await page.mouse.move(4,4);check(await get(()=>lab.laptop.os.hover)===null,'off the screen nothing is lit')
    await click('settings');check(await get(()=>lab.laptop.page)==='settings','a click opens settings')
    await to('opt:fov');await page.mouse.down();{const [x,y]=await spot('opt:fov');await page.mouse.move(x+70,y+5,{steps:8})}await page.mouse.up()
    const fov=await get(()=>lab.app.options.fov);check(fov>69&&fov<=88,'a slider follows the mouse: '+fov)
    await page.keyboard.press('Tab');await page.keyboard.press('ArrowRight');check(await get(()=>lab.laptop.os.outlined&&document.activeElement?.dataset.widget===lab.laptop.os.focus),'Tab moves the outline and the focus of the page together')
    await page.keyboard.press('Escape');await page.waitForTimeout(60);check(await get(()=>lab.laptop.page)==='home','Esc goes back')
    await click('controls');const first=await get(()=>lab.laptop.os.layout().live.find(w=>w.id==='key:forward:0').y)
    await page.mouse.wheel(0,300);await page.waitForTimeout(400);check(await get(()=>lab.laptop.os.layout().live.find(w=>w.id==='key:forward:0').y)<first-80,'the wheel scrolls')
    await page.mouse.wheel(0,-900);await page.waitForTimeout(400);await click('key:jump:1');await page.keyboard.press('KeyJ');await page.waitForTimeout(60)
    check(/is now Jump/.test(await get(()=>lab.laptop.os.note)),'a new key is taken');await click('defaults');await page.keyboard.press('Escape');await page.waitForTimeout(60)
    await click('operator');await click('name');for(let i=0;i<5;i++)await page.keyboard.press('Backspace');await page.keyboard.type('Fox 2',{delay:70});await page.waitForTimeout(80)
    check(await get(()=>lab.app.profile.name)==='Fox 2','the call sign is typed: '+await get(()=>lab.app.profile.name));await click('female');check(await get(()=>lab.app.profile.look)==='female','the other figure is chosen')
    const {x,y}=await get(()=>{const s=lab.laptop.os.layout().shot;const v=lab.laptop.project('male');return {x:.32*innerWidth,y:.45*innerHeight}});const yaw=()=>get(()=>lab.laptop.os.layout().shot.figures[0].yaw),was=await yaw()
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+140,y,{steps:8});await page.mouse.up();check(Math.abs(await yaw()-was)>.4,'dragging turns the figure')
    await page.keyboard.press('Escape');await page.waitForTimeout(80);await click('join')
    await page.keyboard.type('k7m-4q',{delay:80});check(await get(()=>lab.laptop.os.code)==='K7M4Q','a code is typed')
    for(let i=0;i<5;i++)await page.keyboard.press('Backspace')
    await get(()=>{const d=new DataTransfer();d.setData('text','k7m 4qx');document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})
    check(await get(()=>lab.laptop.os.code)==='K7M4QX','or pasted');await page.keyboard.press('Enter');check(await last()==='["join","K7M4QX"]','Enter joins')
    await get(()=>{lab.app.later()});await page.waitForTimeout(400);check(await get(()=>lab.laptop.page)==='lobby','and the lobby comes up');await click('ready');check(await last()==='["ready",true]','ready is told to the host')
    await get(()=>{alone();lab.laptop.open('pause')});await page.waitForTimeout(100);await click('restart');await page.keyboard.press('Tab');await page.keyboard.press('Tab');await page.keyboard.press('Space');await page.waitForTimeout(60)
    check(await last()==='["restart"]','Space presses a button once, a question first');check(await get(()=>lab.app.calls.filter(c=>c[0]==='restart').length)===1,'and only once')
    await page.keyboard.press('Escape');check(await last()==='["resume"]','Esc on the pause page resumes')
    // Mashed: it must follow and never end up half way.
    for(let i=0;i<7;i++){await get(i=>{},i);await page.evaluate(i=>i%2?lab.laptop.open('pause'):lab.laptop.close(),i);await page.waitForTimeout(110)}
    await page.waitForTimeout(1300);check(await get(()=>lab.laptop.progress)===0,'put away after all that')
    console.log('  sounds '+await get(()=>[...new Set(lab.sounds)].join(' ')));await get(()=>lab.still())
  }
}finally{await browser.close();await server.close()}
if(failures.length){console.error(failures.length+' errors');process.exitCode=1}
