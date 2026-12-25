// Deterministic live-game fixture. Run from the project root with Node.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {createServer as freePort} from 'node:net'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const listener=freePort()
await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve))
const port=listener.address().port
await new Promise(resolve=>listener.close(resolve))
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false},cacheDir:process.env.VITE_CACHE,logLevel:'error',
  plugins:[{name:'wildlife-scenes',configureServer(v){
    v.middlewares.use('/qa.html',(_,res)=>{
      res.setHeader('Content-Type','text/html')
      res.end(readFileSync('index.html','utf8').replace('/src/wild/main.js','/src/wild/style.css?import'))
    })
  }}]})
let browser
try{
  await server.listen()
  console.log('Wildlife QA on dedicated port',port)
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
  const page=await browser.newPage({viewport:{width:+process.env.WIDTH||1440,height:(+process.env.WIDTH||1440)*9/16}})
  const errors=[]
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    if(m.type()!=='debug')console.log(m.text().slice(0,1500))
  })
  await page.goto(server.resolvedUrls.local[0]+'qa.html')
  await page.evaluate(async()=>{
    const {createWorld}=await import('/src/wild/world.js')
    const {createControls}=await import('/src/wild/bindings.js')
    const w=await createWorld(document.querySelector('#game'),{quality:'high',scale:100,motion:.85,lens:true,fov:69},(...args)=>window.mix?.event(...args))
    const s=w.state,c=createControls(),hud=document.querySelector('#hud')
    document.querySelector('#status').hidden=true
    s.weatherSeed=7;s.time=21;s.openPack=()=>s.press('Tab')
    for(const a of s.infected.actors){a.alive=false;a.deadFor=60}
    // Keep the spawn director from reintroducing roaming infected while
    // the fixture jumps between wildlife closeups and player positions.
    s.infected.step=()=>{}

    const herd=s.wildlife,animals=herd.actors
    const buck=animals.find(a=>a.deer),bunny=animals.find(a=>!a.deer)
    w.renderer.debug.checkShaderErrors=true
    console.log(animals.length,'wild animals')
    hud.hidden=true
    function at(a,d=2.52,h=1.12,look=.82){
      Object.assign(s,{x:a.x,y:a.y+h,z:a.z+d,phase:'ground',grounded:true,
        yaw:0,pitch:Math.atan2(look-h,d),vx:0,vz:0,aim:0,draw:1,fireAge:4,landAge:9,roll:0,crouch:0,lean:0})
      s.snapRender()
    }
    function place(a,x=21,z=10){
      Object.assign(a,{x,y:s.land.height(x,z),z,yaw:.22,alert:0,phase:0,speed:0})
    }
    const hide=()=>{s.stow=1;hud.hidden=true}
    const draw=(dt=.016)=>w.draw(dt)
    const check=(p,m)=>{if(!p)throw Error(m);console.log('PASS',m)}
    const tick=t=>{s.step(t);draw(t)}
    Object.assign(window,{s,w,herd,c,at,place,draw,buck,bunny,hide,hud,tick,check})
    place(buck);place(bunny,-11,1);at(buck);hide()
    for(let i=0;i<4;i++)draw()
  })
  async function shot(name,action){
    await page.evaluate(action)
    await page.evaluate(()=>{draw();draw()})
    assert.deepEqual(errors,[])
    await page.screenshot({path:(process.env.SHOTS||process.env.QA_DIR||'qa')+'/'+name+'.jpg',quality:96})
    console.log('Photo',name)
  }
  await shot('deer-walk',()=>{Object.assign(buck,{speed:1.04,phase:.48});hide()})
  await shot('deer-run',()=>{Object.assign(buck,{speed:7.5,phase:.33});hide()})
  await shot('rabbit-hop',()=>{place(buck,-11,1);place(bunny);Object.assign(bunny,{speed:4.4,phase:.47});at(bunny,.81,.4,.29);hide()})
  await shot('rabbit-rest',()=>{bunny.speed=0;hide()})
  await page.evaluate(()=>{
    place(bunny,-11,1);place(buck);at(buck,2.71,1.68,.775);s.stow=0
    s.receive({id:'scout',count:5})
    s.draw=1;draw()
    c.tap(s,'Mouse0');tick(.025)
    check(!buck.alive,'Scout round killed a deer')
  })
  await shot('deer-hit',()=>{tick(.044);hide()})
  await shot('deer-fall',()=>{tick(.46);hide()})
  await shot('deer-down',()=>{tick(.79);at(buck,2.02,1.45,.22);hide()})
  await page.evaluate(()=>{
    at(buck,1.04,1.68,.2);s.stow=0;draw()
    console.log('Prompt',herd.prompt())
    c.press(s,'KeyE');tick(.65);check(s.skinning&&s.weapon==='knife','Knife drawn and dressing started')
    c.release(s,'KeyE');tick(.55);check(!s.skinning&&!buck.taken&&!s.pack.venison,'Released early without consuming carcass')
    c.press(s,'KeyE');tick(1.34)
    check(s.skinning,'Second attempt in progress')
  })
  await shot('skinning',()=>{
    hud.hidden=false
    for(const k of ['brief','radio','alt','gun'])document.getElementById(k).hidden=true
    document.getElementById('help').innerHTML=herd.prompt()
  })
  await page.evaluate(()=>{
    tick(2);c.release(s,'KeyE')
    check(buck.taken&&s.pack.venison===3&&s.pack.hide===1,'Harvested three portions of venison and a hide')
    hud.hidden=true;s.keys.add('Tab');tick(.91)
  })
  await shot('game-food',()=>{})
  await page.evaluate(()=>{
    s.keys.delete('Tab');tick(.62);s.hunger=20;c.tap(s,'Digit6')
    check(s.hunger===20&&s.pack.venison===3,'Quick eat skips raw meat in Survival')
    s.consume('venison',s.bag.cells.findIndex(c=>c?.id==='venison'))
    check(s.hunger===65&&s.pack.venison===2,'Ate venison from the pack')
    place(bunny);at(bunny,2.2,1.68,.106);s.equip('scout');s.draw=1;draw()
    c.tap(s,'Mouse0');tick(.02);check(!bunny.alive,'Hit rabbit')
  })
  await shot('rabbit-fall',()=>{tick(.351);at(bunny,.802,.44,.147);hide()})
  await shot('rabbit-down',()=>{tick(.65);at(bunny,.8,.415,.137);hide()})
  await page.evaluate(async()=>{
    const {snapshot,restore}=await import('/src/wild/run-save.js')
    at(bunny,1.07,1.68,.1);s.stow=0;draw()
    const data=structuredClone(snapshot(s))
    check(restore(w,data)&&!bunny.alive&&!bunny.taken&&buck.taken,'Hunt persists through save and restore')
    c.press(s,'KeyE');tick(2.26);c.release(s,'KeyE')
    check(s.pack.rabbit===1&&bunny.taken,'One rabbit meat')
    c.press(s,'KeyE');tick(2);c.release(s,'KeyE')
    check(s.pack.rabbit===1,'No duplicate reward')
  })
  await page.evaluate(()=>{
    for(const tool of ['knife','axe']){
      herd.reset();place(bunny)
      at(bunny,1.2,1.68,.12)
      if(tool==='axe'){s.bag.add('axe',1);s.readyAxe()}
      else c.tap(s,'Digit4')
      s.draw=1;draw()
      c.tap(s,'Mouse0');tick(.3)
      check((s.axe||s.weapon)===tool&&!bunny.alive&&bunny.wound,'Standing '+tool+' swing hit the rabbit')
    }
    c.tap(s,'Digit4');s.bag.remove('axe',1)
  })
  if(process.env.REEL){
    const {record}=await import('./hunt-reel.mjs')
    await record(page,process.env.REEL)
  }
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server.close()
}

