import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
const server=await createServer({server:{port:5308,hmr:false},logLevel:'error'})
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
   // Sample the full hover cycle with no steering, including both lateral
   // extremes. Check against actual populated trees and stone colliders.
   const nearby=w.forest.trunks.filter(o=>Math.abs(o.x)<21&&o.z>-24&&o.z<65)
   const {Expedition}=await import('/src/wild/simulation.js')
   for(let i=0;i<16;i++){
     const f=new Expedition(w.land,w.space,undefined,{worldMode:s.worldMode})
     f.time=i*2*Math.PI/(.071*16);f.step(1/240)
     f.press('Space')
     for(let j=0;j<1500&&f.phase!=='ground';j++){
       f.step(1/60)
       if(f.warning)f.press('Space')
       if(f.y>61)continue
       for(const tree of nearby){
         const d=Math.hypot(tree.x-f.x,tree.z-f.z)
         if(d<tree.r*9&&f.y<tree.y+tree.h)throw Error('Tree in the default approach at '+[tree.x,tree.z])
       }
     }
     if(f.phase!=='ground'||f.swimming||Math.abs(f.z)>26)throw Error('Unexpected landing at '+[f.x,f.z])
   }
   console.log('PASS · 16 unsteered approaches across the full hover cycle')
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
   await page.screenshot({path:(process.env.QA_DIR||'qa')+'/valley-'+name+'.jpg',quality:95})
 }
 await at('cabin',()=>tick(2))
 await at('fall',()=>{world.state.press('Space');tick(3);world.state.pitch=-.89})
 await at('canopy',()=>{const g=world.state;while(!g.warning&&g.phase==='fall')g.step(1/240);g.press('Space');tick(3.8);g.pitch=-.46})
 await at('turn',()=>{const g=world.state;g.press('KeyA');tick(.51);g.keys.delete('KeyA')})
 await at('brake',()=>{const g=world.state;g.press('KeyD');tick(.51);g.keys.delete('KeyD');g.press('KeyS');tick(.48);g.keys.delete('KeyS')})
 await at('look',()=>{world.state.pitch=1.27})
 await at('landing',()=>{world.state.pitch=-.05;tick(12)})
 // Give the photography fixture the gear required by its pose checks.
 await page.evaluate(()=>{
   const s=world.state
   s.receive({id:'usp',count:12});s.receive({id:'ak',count:30})
   s.infected.step=()=>{}
 })
 const inspect=()=>{const g=world.state;g.press('KeyF');tick(.8);g.keys.delete('KeyF')}
 await at('grip-ak',inspect)
 await at('sun-ak',()=>{const s=world.state;s.x=7;s.z=4;s.pitch=-.21;s.yaw=.39;tick(.88)})
 await at('reload-ak',()=>{const s=world.state;s.x=1.7;s.z=-5.3;s.pitch=-.05;s.yaw=0;tick(.89);s.reload=.611})
 await page.evaluate(()=>{world.state.reload=-1})
 await at('aim',()=>{world.state.ads=true;tick(.5)})
 await at('forest',()=>{const s=world.state;s.ads=false;s.x=-15;s.z=-6;s.yaw=1.15;tick(1)})
 await at('post',()=>{const s=world.state;s.equip('usp');s.x=18;s.z=-51;s.yaw=-.61;tick(1)})
 await at('grip-usp',inspect)
 await at('reload-usp',()=>{tick(.46);world.state.reload=.605})
 await page.evaluate(()=>{world.state.reload=-1})
 await at('shore',()=>{const s=world.state;s.x=-238;s.z=-96;s.yaw=1.02;s.pitch=-.13;tick(1)})
 await at('city',()=>{const s=world.state;s.x=-63;s.z=-146;s.yaw=1.57;s.pitch=.07;tick(1)})
 await at('town',()=>{const s=world.state;s.x=104;s.z=-85;s.yaw=-1.57;s.pitch=.03;tick(1)})
 await at('impacts',()=>{
   const {state:s,scene}=world
   const hitMesh=scene.getObjectByName('Surface impacts')
   Object.assign(s,{x:32.102,z:-53.2,y:24.68,yaw:0,pitch:.007,ads:false})
   s.clear();tick(.45)
   for(const [yaw,pitch] of [[0,.007],[.029,.014],[-.027,.026],[.01,-.014]]){
     s.yaw=yaw;s.pitch=pitch
     world.draw(.016)
     const {origin,axis}=s.sightline()
     const hit=s.ballistics(origin,axis)
     if(!hit||hit.distance>9)throw Error('Missed checkpoint')
     console.log('Direct hit',hit.surface,hit.distance,[hit.x,hit.y,hit.z])
     s.tap=true;tick(.46)
   }
   if(!hitMesh.visible||hitMesh.geometry.drawRange.count!==480)throw Error('Missing impact geometry')
   for(let i=0;i<12;i++)world.draw(.085)
   s.x=32.102;s.z=-56.27;s.pitch=.062;s.yaw=0
   tick(.7)
 })
 await at('jeep',()=>{
   const s=world.state
   Object.assign(s,{x:6.2,z:-8.4,yaw:-2.27,pitch:-.17,y:s.land.height(6.2,-8.4)+1.68})
   tick(.68)
 })
 await at('driver',()=>{
   const s=world.state
   Object.assign(s,{x:8.18,z:-4,y:s.land.height(8.18,-4)+1.68})
   tick(.3);s.press('KeyE');tick(.34)
   if(!s.vehicle)throw Error('Unable to enter vehicle')
 })
 await at('dash',()=>{
   const s=world.state
   for(const key of ['ShiftLeft','KeyC','KeyQ','ControlLeft','KeyF'])s.press(key)
   s.look(-960,0,1)
   tick(.58)
   if(Math.abs(s.yaw-s.vehicle.yaw)>.0001||Math.abs(s.pitch+.125)>.0001)throw Error('Unexpected camera move')
   s.clear();s.look(0,245,1);tick(.3)
 })
 await at('steer-left',()=>{world.state.press('KeyA');tick(.46)})
 await at('steer-right',()=>{const s=world.state;s.keys.delete('KeyA');s.press('KeyD');tick(.79)})
 await at('road',()=>{
   const s=world.state;s.clear();s.look(0,-245,1);tick(.33)
   s.press('KeyW');tick(2.4)
   console.log('On track',s.vehicle.speed,s.vehicle.rpm,s.vehicle.gear)
 })
 await at('parked',()=>{
   const s=world.state;s.clear();s.press('KeyE');tick(4)
   if(s.vehicle||!s.grounded)throw Error('Exit failed')
   s.yaw-=1.62;s.pitch=-.34
 })
 await at('wheel',()=>{
   const s=world.state
   Object.assign(s,{x:-131.75,z:-71,y:6.68})
   // The town Jeep starts out of fuel in Survival.
   s.fleet.cars[1].refuel(10)
   tick(.21);s.press('KeyE')
   s.press('KeyW');tick(3.33);s.look(0,245,1);tick(.6)
   if(!s.vehicle||s.vehicle.speed<8||s.vehicle.gear<2)throw Error('No upshift')
   console.log('Into city',s.vehicle.speed,s.vehicle.rpm,s.vehicle.gear)
 })
 await page.evaluate(async()=>{
   const {state:s,camera}=world
   const Vector3=camera.position.constructor
   let max=0
   const test=new Vector3(),actual=new Vector3(),car=s.vehicle
   for(let i=0;i<=144;i++){
     car.wheelTurn=-1.25+i/144*2.5
     s.fleet.update(s,camera,.84)
     for(const {glove,sleeve,grip} of s.fleet.driver.grips){
       max=Math.max(max,glove.getWorldPosition(actual).distanceTo(car.model.wheel.localToWorld(test.copy(grip))))
       max=Math.max(max,sleeve.group.getWorldPosition(actual).distanceTo(glove.localToWorld(test.copy(glove.userData.wrist))))
     }
   }
   if(!(max<.0001))throw Error('Hands lost alignment '+max)
   console.log('290 grip and cuff checks, max error in mm',max*1000)
   world.restart()
   if(s.vehicle||!s.fleet.cars.every(o=>o.bounds.length===3))throw Error('Incorrect jeep reset')
 })
 assert.deepEqual(failures,[])
}finally{await browser.close();await server.close()}
