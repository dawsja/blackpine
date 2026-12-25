import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
mkdirSync('qa',{recursive:true})
const server=await createServer({server:{port:5366,hmr:false},logLevel:'error'})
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
   await page.screenshot({path:'qa/road-'+name+'.jpg',quality:95})
 }


 await at('map',()=>{press('KeyM');tick(.86)})
 await at('approach',()=>{locate(70.3,199.6,-2.1,-.164);s.weapon='ak'})
 await at('bend',()=>locate(68,193,-2.22,-.245))
 await at('west',()=>locate(76,204,-1.87,-.163))
 await at('reverse',()=>locate(99,206,1.34,-.195))
 await at('cedar',()=>over(93,205,67))
 await at('crossroads',()=>over(56.5,117,38))
 await at('port',()=>over(-130,-121,101))
 await at('town',()=>over(156,-94,109))
 await at('east',()=>over(158,100,46))
 await at('north',()=>over(29,-110,52))
 await at('trail',()=>locate(16,-97,-.72,-.154))
 await at('logging',()=>locate(158,215,3.14,-.158))
 await at('beach',()=>locate(-191,136,1.86,-.22))
 await at('highway',()=>locate(121,111,-1.24,-.178))
 await at('shore',()=>locate(-54,-146,-1.57,-.153))
 await at('city',()=>locate(-129,-131,0,-.146))
 await at('driveway',()=>locate(129,-45,-1.2,-.287))
 assert.deepEqual(failures,[])
}finally{await browser.close();await server.close()}
