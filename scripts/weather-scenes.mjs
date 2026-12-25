import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
mkdirSync('qa',{recursive:true})
const server=await createServer({server:{port:5367,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
 const width=Number(process.env.WIDTH)||1440
 const page=await browser.newPage({viewport:{width,height:Math.round(width*.5625)}})
 let failures=[]
 page.on('pageerror',e=>{console.error(e);failures.push(e.message)})
 page.on('console',m=>{if(m.type()==='error')failures.push(m.text());if(m.type()!=='debug')console.log(m.text().slice(0,2100))})
 await page.route('**/probe.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;overflow:hidden}</style>'}))
 await page.goto(server.resolvedUrls.local[0]+'probe.html')
 await page.evaluate(async quality=>{
   document.body.innerHTML='<canvas id="v" style="width:100vw;height:100vh"></canvas>'
   const {createWorld}=await import('/src/wild/world.js')
   const w=await createWorld(document.querySelector('#v'),{quality,scale:100,motion:1,lens:true,fov:69})
   window.world=w
   const s=w.state
   window.tick=(seconds)=>{for(let i=0;i<seconds*120;i++)s.step(1/120)}
   console.log('Tree count',w.forest.trunks.length)

   window.s=s
   s.weatherSeed=91;s.landAge=9
   window.locate=(x,z,yaw=0,pitch=-.17)=>{
     Object.assign(s,{x,z,y:s.land.height(x,z)+1.68,yaw,pitch,roll:0,phase:'ground',grounded:true,draw:1,vehicle:null,aim:0,move:0,fireAge:9,mapProgress:0,mapOpen:false})
     world.draw(.016)
   }
   window.over=(x,z,y)=>{locate(x,z,0,-Math.PI/2);s.y+=y;s.draw=0}
   window.press=k=>{s.press(k);s.keys.delete(k)}
   console.log('population',s.infected.actors.length,'loot',s.supplies.items.length,'doors',s.settlements.doors.length)
 },process.env.QUALITY||'high')
 async function at(name,f){
   if(f)await page.evaluate(f)
   if(process.argv.length>2&&!process.argv.includes(name))return
   const info=await page.evaluate(()=>{
     const {draw,state:s,renderer}=world
     for(let i=0;i<3;i++)draw(.016)
     const {calls,triangles}=renderer.info.render
     return [s.phase,s.x.toFixed(1),s.y.toFixed(1),s.z.toFixed(1),calls,triangles]
   })
   console.log(name,...info)
   if(failures.length)throw Error('webgl errors')
   await page.screenshot({path:'qa/weather-'+name+'.jpg',quality:95})
 }



 await at('morning',()=>{s.time=14;locate(71,202,-1.91,-.087)})
 await at('incoming',()=>{s.time=127})
 await at('cloud',()=>{s.time=155})
 await at('shower',()=>{s.time=190})
 await at('drying',()=>{s.time=284})
 await at('afternoon',()=>{s.time=373})
 await at('coast',()=>{s.time=354;locate(-225,143,1.72,.091)})
 await at('sunset',()=>{s.time=469})
 await at('night',()=>{s.time=803;locate(71,202,-1.91,-.087)})
 await at('town',()=>{s.time=815;locate(-128,-75,0,-.05)})
 await at('storm',()=>{s.time=606})
 await at('ridge',()=>{s.time=830;locate(40,22,-1.27,.13);s.y+=29})
 await at('dawn',()=>{s.time=946})
 await at('cabin',()=>{s.time=210;locate(-30,21,Math.PI/2,-.163)})
 await at('city',()=>{s.time=191;locate(-128,-75,0,-.116)})
 await at('walk',()=>{s.time=28;locate(-7,46,Math.PI,-.13)})
 await at('chute',()=>{s.time=30;locate(0,133,0,-.403);s.y+=132;s.draw=0})
 assert.deepEqual(failures,[])
}finally{await browser.close();await server.close()}
