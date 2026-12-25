// Run from the project root. Add --inspect for extra angles in the OS temp folder.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {createServer as listener} from 'node:net'
import {readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const probe=listener(),inspect=process.argv.includes('--inspect')
await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve))
const port=probe.address().port
await new Promise(resolve=>probe.close(resolve))
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false},logLevel:'error',
  plugins:[{name:'ladder-grip',configureServer(v){
    v.middlewares.use('/grip.html',(_,res)=>{
      res.setHeader('Content-Type','text/html')
      res.end(readFileSync('index.html','utf8').replace('/src/wild/main.js','/src/wild/style.css?import'))
    })
  }}]})
let browser
try{
  await server.listen()
  console.log('Ladder fixture on',port)
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
  const page=await browser.newPage({viewport:{width:1440,height:810}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    if(m.type()==='log')console.log(m.text().slice(0,480))
  })
  await page.goto(server.resolvedUrls.local[0]+'grip.html')
  await page.evaluate(async()=>{
    const {createWorld}=await import('/src/wild/world.js')
    const {piece,terrain,obstruction}=await import('/src/wild/build-grid.js')
    const {readPlayer,writePlayer}=await import('/src/wild/coop-wire.js')
    const w=await createWorld(document.querySelector('#game'),{quality:'high',scale:100,motion:.85,lens:true,fov:78})
    const s=w.state,b=s.build
    s.weatherSeed=7;s.time=21
    for(const a of s.infected.actors){a.alive=false;a.deadFor=60}
    document.querySelector('#status').hidden=true
    const check=(ok,message)=>{if(!ok)throw Error(message+' / '+s.message);console.log('PASS',message)}
    const draw=()=>{w.draw(1/60);w.draw(1/60)}
    const loc=(x,y,z,yaw,pitch)=>{
      Object.assign(s,{x,y:y+1.68,z,yaw,pitch,phase:'ground',grounded:true,draw:1,landAge:12,vx:0,vy:0,vz:0,
        aim:0,crouch:0,roll:0,lean:0,fireAge:9,move:0,swimming:false})
      s.snapRender()
    }
    loc(-46,3,24,0,0)
    const plans=[['foundation',0,0],['wall',0,2],['ladder',0,0],['hatch',4,2]]
    const sites=[]
    for(const home of s.shelters.buildings.filter(c=>c.cabin)){
      for(let i=-5;i<=5;i++)for(let j=-4;j<=4;j++){
        const gx=Math.floor(home.x/3)+i,gz=Math.floor(home.z/3)+j,p=piece('foundation',gx,0,gz)
        const {low,high}=terrain(s.land,p)
        if(low<1||high-low>.43)continue
        const gy=Math.ceil((high+.08)/.7),items=plans.map(([k,y,q])=>piece(k,gx,gy+y,gz,q,2))
        if(!items.some(v=>obstruction(s,v,b.slots)))sites.push({items,grade:high-low})
      }
    }
    const {items}=sites.sort((a,b)=>a.grade-b.grade)[0]
    const [{x,y,z},,rail,lid]=items
    console.log('site',x,y,z)
    loc(x,y,z+4.4,0,-.2)
    for(const p of items){
      check(b.place(p),'place '+p.kind)
      const plan=b.pieces.get(p.id)
      for(const id of ['wood','hardware','metal'])s.bag.set(id,10)
      for(let i=0;i<12&&!plan.built;i++)b.feed(plan)
      check(plan.built,'construct '+p.kind)
    }
    loc(x,y,z-.45,0,.15)
    draw()
    s.press('KeyE');check(s.ladder?.id===rail.id,'mount from floor')
    s.press('KeyE');check(b.pieces.get(lid.id).open,'raise lid')
    const move=(dt,code='KeyW')=>{s.keys.add(code);s.step(dt);s.keys.delete(code)}
    const look=(yaw,pitch)=>{s.yaw=yaw;s.pitch=pitch;draw()}
    move(.25);s.step(.32);draw();s.step(.24)
    check(s.ladder.height>.5&&s.stow>.98,'load both grips')
    console.log('height',s.y-1.68-y)
    const remote=()=>({...readPlayer(writePlayer(s,1,100)),id:1,name:'Wren',look:'male',ready:true})
    Object.assign(window,{s,w,x,y,z,rail,loc,check,draw,move,look,remote})
  })
  async function capture(name,showcase=false){
    if(errors.length)throw Error(errors.join('\n').slice(0,800))
    if(!showcase&&!inspect)return
    const path=join(showcase&&!inspect?'qa':tmpdir(),'ladder-grip-'+name+'.jpg')
    await page.screenshot({path,quality:95})
    console.log('capture',path)
  }
  await page.evaluate(()=>look(.025,-.58))
  await capture('rails',true)
  await page.evaluate(()=>look(.68,-.31))
  await capture('side')
  await page.evaluate(()=>look(0,-1.35))
  await capture('boots')
  await page.evaluate(()=>{move(.059);look(-.1,-.45)})
  await capture('reach')
  await page.evaluate(()=>{
    move(.043);s.step(.22);look(1.3,-.28)
    window.peer=remote()
    check(peer.climbing,'wire carries the climbing pose')
    move(.16,'KeyS');s.step(.25);look(0,-.36)
  })
  await capture('reverse')
  await page.evaluate(()=>{
    move(1.65)
    check(!s.ladder&&Math.abs(s.y-y-4.48)<.1,'step out on top')
    s.team={views:[peer],craft:()=>null}
    loc(x+.72,y-.14,z+.72,.394,.064)
    s.stow=1
    draw();s.time+=.23;draw()
  })
  await capture('squad',true)
  await page.evaluate(()=>{loc(x+1.04,y+.29,z-.48,.845,.01);draw()})
  await capture('close')
}finally{
  await browser?.close()
  await server.close()
}
