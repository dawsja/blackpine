// Staged views of the sea plus a frame cost benchmark that does not depend on
// the display. Each frame ends with a one pixel readback so the GPU time is
// included. Usage: node scripts/water-scenes.mjs [out prefix] [--bench] [--strip]
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const args=process.argv.slice(2),flags=args.filter(a=>a.startsWith('--'))
const prefix=args.find(a=>!a.startsWith('--'))||'qa/water'
const root=process.env.ROOT||process.cwd()
mkdirSync('qa',{recursive:true})
const server=await createServer({root,server:{port:5391,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--disable-frame-rate-limit','--disable-gpu-vsync']})
const only=process.env.ONLY?.split(',')
try{
  const width=Number(process.env.WIDTH)||1920
  const page=await browser.newPage({viewport:{width,height:Math.round(width*.5625)}})
  const failures=[]
  page.on('pageerror',e=>{console.error(e);failures.push(e.message)})
  page.on('console',m=>{if(m.type()==='error'){failures.push(m.text());console.log(m.text().slice(0,2600))}})
  await page.route('**/probe.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;overflow:hidden}</style>'}))
  await page.goto(server.resolvedUrls.local[0]+'probe.html')
  await page.evaluate(async quality=>{
    document.body.innerHTML='<canvas id="v" style="width:100vw;height:100vh"></canvas>'
    const {createWorld}=await import('/src/wild/world.js')
    const options={quality,scale:100,motion:1,lens:true,fov:69,volume:0}
    const w=await createWorld(document.querySelector('#v'),options)
    w.renderer.debug.checkShaderErrors=true
    await w.prepare()
    window.world=w;window.options=options
    const s=window.s=w.state
    s.weatherSeed=91
    window.locate=(x,z,yaw,pitch,time,lift=0)=>{
      Object.assign(s,{x,z,y:Math.max(s.land.height(x,z)+1.68,.48)+lift,yaw,pitch,roll:0,phase:'ground',grounded:true,landAge:9,draw:1,
        vehicle:null,aim:0,move:0,vx:0,vy:0,vz:0,fireAge:9,weapon:'knife',mapProgress:0,mapOpen:false,warning:false,time,health:100,
        swimming:false,swimBlend:0,plungeDip:0,submersion:0})
      s.keys.clear()
    }
    window.advance=(n,dt=1/60,live=false)=>{for(let i=0;i<n;i++){if(live)s.step(dt);else s.time+=dt;w.draw(dt)}}
    window.bench=async(n=220)=>{
      const gl=w.renderer.getContext(),px=new Uint8Array(4),cpu=[],all=[]
      advance(30)
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)
      for(let i=0;i<n;i++){
        const a=performance.now()
        s.time+=1/120;w.draw(1/120)
        const b=performance.now()
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)
        cpu.push(b-a);all.push(performance.now()-a)
        if(i%20===0)await new Promise(r=>setTimeout(r))
      }
      const q=(v,p)=>+v.slice().sort((x,y)=>x-y)[Math.floor(p*v.length)].toFixed(2)
      return {ms:q(all,.5),p95:q(all,.95),max:q(all,.999),cpu:q(cpu,.5),calls:w.renderer.info.render.calls,tris:w.renderer.info.render.triangles}
    }
  },process.env.QUALITY||'high')
  const scenes={
    shore:[-243,143,1.62,-.12,354],
    beach:[-232,108,2.1,-.2,60],
    low:[-258,143,1.2,-.24,60],
    out:[-262,150,1.57,-.03,60],
    swim:[-290,150,1.57,-.1,60],
    down:[-256,143,1.57,-.75,60],
    north:[60,-300,0,-.1,60],
    sunset:[-243,143,1.45,-.06,469],
    night:[-243,143,1.62,-.1,803],
    storm:[-243,143,1.62,-.1,606],
    air:[-215,143,1.9,-.38,60,42],
    pier:[-229,-166,1.57,-.1,60],
    forest:[-7,46,Math.PI,-.13,28],
    town:[-128,-75,0,-.05,60]
  }
  const report={}
  for(const [name,view] of Object.entries(scenes)){
    if(only&&!only.includes(name))continue
    await page.evaluate(v=>{locate(...v);advance(4)},view)
    if(flags.includes('--strip')){
      for(let i=0;i<4;i++){
        await page.evaluate(()=>advance(24))
        await page.screenshot({path:`${prefix}-${name}-${i}.jpg`,quality:92})
      }
    }else await page.screenshot({path:`${prefix}-${name}.jpg`,quality:92})
    if(flags.includes('--bench')){
      report[name]=await page.evaluate(()=>bench())
      console.log(name.padEnd(8),JSON.stringify(report[name]))
    }
  }
  if(flags.includes('--bench'))writeFileSync(prefix+'-bench.json',JSON.stringify(report,null,1))
  assert.deepEqual(failures,[])
}finally{await browser.close();await server.close()}
