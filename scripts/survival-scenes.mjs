import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
const server=await createServer({server:{port:5364,hmr:false},logLevel:'error'})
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
     Object.assign(s,{x,z,y:s.land.height(x,z)+1.68,vx:0,vy:0,vz:0,yaw,pitch,roll:0,phase:'ground',grounded:true,draw:1,vehicle:null,aim:0,move:0,fireAge:9,mapProgress:0,mapOpen:false})
     s.snapRender()
     world.draw(.016)
   }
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
   await page.screenshot({path:(process.env.QA_DIR||'qa')+'/survival-'+name+'.jpg',quality:95})
 }

 await at('drop',()=>tick(2))
 await at('opening',()=>{press('KeyM');tick(.443)})
 await at('map',()=>tick(.36))
 await at('aerial',()=>{press('KeyM');tick(.64);press('Space');tick(2.3);s.pitch=-.98})
 await at('cache',()=>locate(4,-5.65,0,-.57))
 await at('shelter',()=>locate(-18,21,Math.PI/2,-.035))
 await at('door',()=>locate(-24,21,Math.PI/2,-.2))
 await at('open',()=>{press('KeyE');tick(.54)})
 await at('inside',()=>locate(-28.55,21,Math.PI/2,-.2))
 await at('edge',()=>locate(358,60,-Math.PI/2,-.04))
 await at('infected',()=>{let a=s.infected.actors[0]; locate(a.x,a.z+3.51,0,-.19);a.yaw=0})
 await at('street',()=>locate(-128,-75,0,-.1))
 await at('cedar',()=>locate(158,164,Math.PI,-.1))
 await page.evaluate(async()=>{
   const {caches}=await import('/src/wild/supplies.js')
   const {firearms}=await import('/src/wild/simulation.js')
   world.restart()
   const check=(n,v)=>{if(!v)throw Error(n);console.log('PASS',n)}
   window.check=check
   check('Survival default',s.worldMode==='survival'&&s.supplies.worldMode==='survival')
   check('no loose firearms or shared rounds',s.supplies.items.every(({item})=>!firearms.includes(item.id)&&item.id!=='ammo'))
   for(const [i,[x,z]] of caches.entries()){
     const kit=s.supplies.items.filter(p=>p.z===z&&Math.abs(p.x-x)<.7)
     check('landing cache '+(i+1),kit.map(p=>p.item.id).sort().join(',')===(i?'feather,flare,water':'cloth,med,rope'))
     const id=i?'feather':'rope',site=kit.find(p=>p.item.id===id)
     locate(site.x,z+1.24,0,-.57)
     check('focus '+id,s.supplies.focus(s)===site)
     press('KeyE')
     check('take '+id,!site.item&&s.bag.count(id)===(i?3:1))
   }
   s.receive({id:'stick',count:3});s.receive({id:'rock'})
   press('KeyK');tick(.85)
   for(const id of ['bow','arrow']){
     s.crafting.select(id)
     check('recipe '+id,s.crafting.recipe===id&&s.crafting.status()==='ready')
     press('Enter');tick(s.crafting.duration+.1);press('Aim')
   }
   press('KeyK');tick(.85)
   check('crafted bow and four arrows',s.bag.count('bow')===1&&s.bag.count('arrow')===4)
   press('Digit4');tick(.6)
   s.pitch=-.14;s.trigger=true;tick(.75)
   check('draw bow',s.bow&&s.pull===1)
 })
 await at('bow')
 await page.evaluate(()=>{
   s.trigger=false;tick(.05)
   check('loose one arrow',s.pull===0&&s.arrows.length===1&&s.bag.count('arrow')===3)
   press('Digit4');tick(.6)
   check('return to knife',!s.bow&&s.weapon==='knife')
   // Stage later-game weapons separately from the landing supplies.
   s.receive({id:'usp',count:7});s.receive({id:'ammo45',count:12});tick(.55)
   s.tap=true;tick(.1);press('KeyR');tick(2.3)
   check('finite .45 ACP reload',s.ammo.usp===12&&s.reserveFor('usp')===6)
   s.receive({id:'ak',count:27});s.receive({id:'mp5',count:19})
   check('three firearms and a knife',s.slots.join(',')==='ak,mp5,usp,knife')
   press('Digit1');tick(.6);press('KeyR')
   check('AK rejects .45 ACP',s.reload<0&&s.ammo.ak===27&&s.reserveFor('ak')===0)
   s.receive({id:'ammo762',count:4});press('KeyR');tick(2.7)
   check('AK loads only 7.62×39mm',s.ammo.ak===30&&s.reserveFor('ak')===1&&s.reserveFor('usp')===6)
   press('Digit4');tick(.6)
   check('dedicated knife',s.weapon==='knife')
   locate(-23.85,21,Math.PI/2,-.24)
   const d=s.cabins.houses[0].door
   check('closed door',s.supplies.focus(s)===d&&!d.open)
   press('KeyE');tick(.51);world.draw(.016)
   check('opening',d.open)
   locate(-27.41,21,-Math.PI/2,-.15)
   press('KeyB');check('indoor claim',s.base?.name==='Cabin 01')
   press('KeyE');tick(.51);world.draw(.016)
   check('closing',!d.open)
   s.receive({id:'wood',count:3});press('KeyG');press('KeyG');press('KeyG')
   check('reinforcement',d.boards===3&&d.integrity===270)
   s.press('Tab');press('Digit3')
   check('stored weapon',s.base.stash.slots[2]?.id==='usp'&&!s.slots[2])
   press('KeyR')
   const {store}=s.base.stash
   check('stored both calibers',store.count('ammo45')===6&&store.count('ammo762')===1&&!s.reserve)
   s.press('ShiftLeft');press('KeyR');s.keys.delete('ShiftLeft');s.keys.delete('Tab')
   check('withdrew each caliber',!store.count('ammo45')&&!store.count('ammo762')&&s.reserveFor('usp')===6&&s.reserveFor('ak')===1)
   for(const b of s.shelters.buildings)if(!b.door||!Number.isFinite(b.y))throw Error('Base missing door '+b.name)
   console.log('Shelter count',s.shelters.buildings.length)
 })
 await at('barricade')
 await at('base',()=>{press('KeyM');tick(.88)})
 await page.evaluate(async()=>{
   const {snapshot,restore}=await import('/src/wild/run-save.js')
   const run=structuredClone(snapshot(s))
   world.restart()
   check('restore world',restore(world,run)&&s.base?.name==='Cabin 01'&&s.base.stash.slots[2]?.count===12&&s.base.door.boards===3)
   check('stored loadout',s.worldMode==='survival'&&s.ammo.ak===30&&s.ammo.mp5===19&&s.slots[1]==='mp5')
   check('stored calibers and bow',s.reserveFor('ak')===1&&s.reserveFor('usp')===6&&s.bag.count('bow')===1&&s.bag.count('arrow')===3)
   world.restart()
   const actor=s.infected.actors[0]
   locate(actor.x-.237,actor.z+1.53,0,-.22)
   actor.yaw=Math.PI
   s.stab=true;tick(.23)
   check('knife takedown',!actor.alive&&s.kills===1)
   world.restart()
   check('reset',s.kills===0&&!s.base&&s.weapon==='knife'&&s.infected.actors.every(a=>a.alive)&&s.doors.every(d=>!d.open&&!d.boards))
 })
 await at('wreck',()=>{const p=s.settlements.fires[0];console.log('wreck',p);locate(p.x+1.45,p.z+6.1,.22,-.075)})
 await at('pickup',()=>locate(-151,-143,.77,-.21))
 await at('wagon',()=>locate(-125,-120,.6,-.17))
 await at('attack',()=>{const a=s.infected.actors[0];locate(a.x,a.z+2.9,0,-.18);a.yaw=0;tick(.3)})
 assert.deepEqual(failures,[])
}finally{await browser.close();await server.close()}
