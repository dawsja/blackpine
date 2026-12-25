import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=process.env.QA_DIR||'qa'
mkdirSync(out,{recursive:true})
const server=await createServer({server:{port:5374,hmr:false},logLevel:'error',cacheDir:process.env.VITE_CACHE})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
  const width=Number(process.env.WIDTH)||1440
  const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}})
  const errors=[]
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    if(m.type()!=='debug')console.log(m.text().slice(0,2600))
  })
  await page.route('**/ridge.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;overflow:hidden}</style><canvas></canvas>'}))
  await page.goto(server.resolvedUrls.local[0]+'ridge.html')
  await page.evaluate(async quality=>{
    const {createWorld}=await import('/src/wild/world.js')
    const w=window.world=await createWorld(document.querySelector('canvas'),{quality,scale:100,motion:1,lens:true,fov:69})
    w.renderer.debug.checkShaderErrors=true
    const s=window.s=w.state
    console.log('actors',s.infected.actors.length,'doors',s.doors.length,'bases',s.shelters.buildings.length,'items',s.supplies.items.length)
    window.at=(x,z,yaw=0,pitch=-.13,t=16,h=1.68)=>{
      Object.assign(s,{weatherSeed:91,time:t,landAge:9,x,z,y:s.land.height(x,z)+h,yaw,pitch,roll:0,phase:'ground',grounded:true,draw:h>3?0:1,vehicle:null,aim:0,move:0,fireAge:9,mapProgress:0,mapOpen:false})
    }
  },process.env.QUALITY||'high')
  const checks=await page.evaluate(async()=>{
    const {snapshot,restore}=await import('/src/wild/run-save.js')
    const {Jeep}=await import('/src/wild/driving.js')
    const {ridgeSite}=await import('/src/wild/winter.js')
    const {Expedition}=await import('/src/wild/simulation.js')
    const {floorAt}=await import('/src/wild/footing.js')
    const houses=s.shelters.buildings.filter(ridgeSite)
    const car=new Jeep(s.land,s.space,388,72,-Math.PI/2)
    const keys=new Set(['KeyW'])
    for(let i=0;i<11*240&&car.x<504;i++)car.step(1/240,keys)
    const blocked=[]
    for(const b of houses)for(const d of b.doors){
      const walk=new Expedition(s.land,s.space,undefined,{worldMode:s.worldMode})
      const x=d.x+d.nx*1.65,z=d.z+d.nz*1.65
      const floor=floorAt(s.land,x,z,b.y)
      Object.assign(walk,{x,z,y:floor+1.68,yaw:Math.atan2(d.nx,d.nz),phase:'ground',grounded:true})
      d.toggle(walk);d.update(1)
      walk.keys.add('KeyW')
      for(let i=0;i<270&&s.shelters.inside(walk)!==b;i++)walk.step(1/240)
      if(s.shelters.inside(walk)!==b)blocked.push([b.name,d.x,d.z,walk.x,walk.z])
      d.reset()
    }
    at(386,-34)
    s.claim()
    const base=s.base?.name
    const data=structuredClone(snapshot(s))
    const saved=restore(world,data)&&s.base?.name===base&&!!s.locker()
    const migrated=structuredClone(data)
    migrated.base=0
    migrated.doors.length=107;migrated.items.length=283;migrated.actors.length=69
    migrated.stashes.length=68;migrated.parked.length=10
    const previous=restore(world,migrated)&&s.base?.id===0&&s.fleet.cars[10].x===448.25
    world.restart(31)
    const ridgeItems=s.supplies.items.filter(ridgeSite)
    const materials=ridgeItems.filter(o=>o.item.id==='hardware'||o.item.id==='metal').length
    return {base,saved,previous,blocked,drive:car.x,homes:houses.length,doors:s.doors.filter(ridgeSite).length,
      supplies:ridgeItems.length-materials,materials,actors:s.infected.actors.filter(ridgeSite).length}
  })
  console.log(checks)
  assert.ok(checks.saved&&checks.previous&&checks.base)
  assert.ok(checks.drive>=504)
  assert.deepEqual(checks.blocked,[])
  assert.equal(checks.homes,20)
  assert.equal(checks.doors,33) // 32 shelter doors and the Pine Ridge Fire Lookout.
  assert.equal(checks.supplies,73)
  assert.equal(checks.materials,20)
  async function view(name,place){
    if(process.argv.length>2&&!process.argv.includes(name))return
    await page.evaluate(place)
    await page.evaluate(()=>{for(let i=0;i<3;i++)world.draw(.016)})
    assert.deepEqual(errors,[])
    await page.screenshot({path:out+'/ridge-'+name+'.jpg',quality:95})
    console.log(name)
  }
  await view('town',()=>at(422,72,-1.58,-.08))
  await view('pass',()=>at(446,-66,-.77,-.1,25))
  await view('aerial',()=>at(359,124,-1.05,-.54,15,71))
  await view('snowline',()=>{at(365,12,-Math.PI/2,-Math.PI/2,20,286);s.weatherSeed=7})
  await view('thaw',()=>{at(329,69,-1.5,-.16,20,3.6);s.weatherSeed=7})
  await view('survey',()=>{at(386,70,-.2,-.2,20);s.weatherSeed=7;s.mapProgress=1;s.mapOpen=true})
  await view('cabin',()=>at(372,-30,-1.18,-.095,90))
  await view('storm',()=>at(445,88,-.12,-.14,190))
  await view('approach',()=>at(373,72,-1.56,-.05,32))
  await view('spur',()=>at(438,174,2.9,-.24,5))
  await view('map',()=>{at(446,72);s.mapProgress=1;s.mapOpen=true})
  await view('entry',()=>at(344,70,-1.61,-.13))
  await view('woods',()=>at(406,-62,1.65,-.28,13))
  await view('inside',()=>at(386,-34,1.57,-.21,191))
  await view('valley',()=>at(70,203,-1.95,-.15))
  await view('prints',()=>{
    for(let i=0;i<14;i++){
      at(407+.35*Math.sin(.32*i),-68+.71*i,Math.PI+.13*Math.cos(.32*i))
      s.emit('step')
    }
    at(407,-58,0,-.76)
  })
  assert.deepEqual(errors,[])
}finally{await browser.close();await server.close()}
