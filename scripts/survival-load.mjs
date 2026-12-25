// A deliberately dense Port Blackpine fixture. Time actual WebGL frames
// as the horde closes in and crosses the player's field of view.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const server=await createServer({server:{port:5391,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/port.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;overflow:hidden}</style><canvas id="game"></canvas>'}))
  await page.goto(server.resolvedUrls.local[0]+'port.html')
  const result=await page.evaluate(async()=>{
    const {createWorld}=await import('/src/wild/world.js')
    const {snapshot,restore}=await import('/src/wild/run-save.js')
    const {guns,firearms}=await import('/src/wild/simulation.js')
    const world=await createWorld(document.querySelector('canvas'),{quality:'high',scale:100,motion:1,lens:true,fov:69})
    const s=world.state,tick=t=>{for(let j=0;j<Math.round(t*120);j++)s.step(1/120)}
    if(s.worldMode!=='survival')throw Error('Expected Survival by default')
    function at(x,z,yaw=0){
      Object.assign(s,{phase:'ground',x,z,yaw,pitch:-.1,y:s.land.height(x,z)+1.68,grounded:true,draw:1,landAge:10,time:760,phaseTime:710,survived:700})
      world.draw(.01)
    }
    for(const id of firearms){
      world.restart()
      const a=s.infected.actors[0]
      at(a.x,a.z+1.63)
      s.pitch=Math.atan2(a.y+1.27*a.scale-s.y,1.63)
      s.receive({id,count:guns[id].cap});s.draw=1
      world.draw(.016);s.tap=true;tick(.016)
      if(a.health>=100)throw Error('Missed with '+id)
    }
    world.restart()
    const car=s.fleet.cars.find(c=>c.kind==='wagon'&&!c.fault)
    if(!car)throw Error('No roadworthy wagon')
    at(car.x-1.45,car.z)
    s.press('KeyE')
    if(s.vehicle!==car||!car.running)throw Error('Enter and start failed')
    s.press('KeyW');tick(1.4);s.clear()
    if(Math.abs(car.speed)<1)throw Error('Wagon did not move')
    const pos=s.z,run=structuredClone(snapshot(s))
    if(!restore(world,run)||!s.vehicle||Math.abs(s.z-pos)>.01||s.vehicle.speed!==0)throw Error('Driver restore failed')
    world.restart()
    at(-130,-108,0)
    const group=s.infected.actors.slice(0,14)
    for(let i=0;i<group.length;i++){
      const x=-130.7+i%2*1.2,z=-114-2*Math.floor(i/2)
      Object.assign(group[i],{x,z,y:5.052,yaw:0,alert:8,pursuit:true,huntUntil:790,wave:12,targetX:s.x,targetZ:s.z})
    }
    Object.assign(s.infected.horde,{wave:12,nextAt:745,pressure:1,active:true})
    s.receive({id:'ak',count:30});s.draw=1
    const frame=()=>new Promise(r=>requestAnimationFrame(r))
    for(let i=0;i<18;i++){world.draw(.016);await frame()}
    const visible=group.filter(a=>a.drawn).length
    const gl=world.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
    const spans=[]
    let start=performance.now(),prev=start
    while(prev-start<4000){
      await frame()
      const now=performance.now(),dt=Math.min(.09,(now-prev)*.001)
      s.step(dt);world.draw(dt);spans.push(now-prev);prev=now
    }
    spans.sort((a,b)=>a-b)
    return {gpu:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),quality:'high',width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
      visible,frames:spans.length,fps:+(1000*spans.length/(prev-start)).toFixed(1),p95ms:+spans[Math.floor(spans.length*.95)].toFixed(2),health:s.health}
  })
  console.log(result)
  assert.deepEqual(errors,[])
  assert.ok(result.visible>=12)
  const out=process.env.QA_DIR||'qa'
  await page.screenshot({path:out+'/port-load.jpg',quality:93})
  writeFileSync(out+'/port-load.json',JSON.stringify(result,null,2))
}finally{await browser.close();await server.close()}
