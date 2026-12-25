// Inspect a live pursuit in profile, three-quarter view and head-on.
// Three angles share one palette at each simulation timestamp.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'

await mkdir('qa',{recursive:true})
const server=await createServer({server:{port:5406,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1800,height:1110}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/pose.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;overflow:hidden}</style><canvas width="1800" height="1110"></canvas>'}))
  await page.goto(server.resolvedUrls.local[0]+'pose.html')
  const measurements=await page.evaluate(async()=>{
    const T=await import('/node_modules/three/build/three.module.js')
    const {createInfected}=await import('/src/wild/infected.js')
    const {SpatialGrid}=await import('/src/wild/simulation.js')
    const out=document.querySelector('canvas').getContext('2d')
    const renderer=new T.WebGLRenderer({antialias:true})
    renderer.setSize(600,740);renderer.toneMapping=T.ACESFilmicToneMapping
    const scene=new T.Scene()
    scene.background=new T.Color(0x8a9996)
    const camera=new T.PerspectiveCamera(35,300/370,.012,50)
    const sun=new T.DirectionalLight(0xffe6d3,3)
    sun.position.set(4,8,6)
    const ground=new T.Mesh(new T.PlaneGeometry(30,30),new T.MeshStandardMaterial({color:0x666660}))
    ground.rotation.x=-Math.PI/2;ground.position.y=2
    scene.add(ground,new T.HemisphereLight(0xe4edff,0xdacfba,1.85),sun)
    const land={height:()=>2}
    const s={time:0,x:0,y:3.68,z:0,health:100,phase:'ground',fireAge:99,weapon:'knife',survived:0,yaw:0}
    const events=[]
    const zombies=createInfected(scene,land,new SpatialGrid(),type=>events.push([s.time.toFixed(3),type]))
    const a=zombies.actors[0]
    const reset=(variant=3)=>{
      zombies.reset()
      s.time=s.survived=0
      Object.assign(a,{x:0,y:2,z:-7.5,yaw:0,phase:0,targetX:0,targetZ:0,alert:20,pursuit:true,variant,scale:1,seed:.81})
    }
    function tick(){s.time+=1/60;s.survived=s.time;zombies.step(s,1/60)}
    const log=[]
    function capture(i,angle,name){
      const z=a.z+.198
      camera.position.set(Math.sin(angle)*3.2,3.18,z+Math.cos(angle)*3.2)
      camera.lookAt(0,2.88,z)
      zombies.update(s,camera,'ultra')
      renderer.render(scene,camera)
      const x=i%6*300,y=Math.floor(i/6)*370
      out.drawImage(renderer.domElement,x,y,300,370)
      out.fillStyle='#111a';out.fillRect(x,y,300,23)
      out.fillStyle='white';out.font='bold 14px monospace'
      out.fillText(name+'   '+s.time.toFixed(2)+' s',x+6,y+16)
      out.fillRect(x,y,1,370)
    }
    reset()
    for(let i=0;i<60;i++)tick()
    for(let i=0;i<6;i++){
      capture(i,1.57,'Run')
      capture(6+i,.68,'Run')
      capture(12+i,0,'Run')
      const row=[]
      for(const [id,y] of [[6,.68],[12,.68],[9,.093],[15,.093]]){
        const p=new T.Vector3(id===6?-.27:id===12?.27:id===9?-.101:.101,y,0).applyMatrix4(a.joints[id])
        row.push([p.x,p.y,p.z].map(x=>Number(x.toFixed(2))))
      }
      log.push(row)
      for(let f=0;f<7;f++)tick()
    }
    window.attacking=()=>{
      while(!a.attack&&s.time<3)tick()
      if(!a.attack)throw Error('No attack')
      const offsets=[0,10,18,26,38,56]
      for(let i=0;i<6;i++){
        for(let f=offsets[i-1]||0;f<offsets[i];f++)tick()
        capture(i,1.57,'Attack')
        capture(6+i,.68,'Attack')
        capture(12+i,0,'Attack')
      }
      return events
    }
    return log
  })
  const wrists=measurements.flatMap(frame=>frame.slice(0,2))
  console.log('Minimum wrist height and forward reach in metres',Math.min(...wrists.map(w=>w[1])),Math.min(...wrists.map(w=>w[2])))
  await page.screenshot({path:'qa/infected-run.jpg',quality:92})
  console.log(await page.evaluate(()=>window.attacking()))
  await page.screenshot({path:'qa/infected-grab.jpg',quality:92})
  if(process.argv.includes('--live')){
    await page.setViewportSize({width:1280,height:720})
    await page.reload()
    await page.evaluate(async()=>{
      const {createWorld}=await import('/src/wild/world.js')
      const world=await createWorld(document.querySelector('canvas'),{quality:'high',scale:100,motion:.84,lens:true,fov:69})
      const s=world.state,a=s.infected.actors[0]
      Object.assign(s,{x:a.x,z:a.z+4.3,y:a.y+1.68,pitch:-.181,phase:'ground',time:26,grounded:true,draw:1})
      Object.assign(a,{yaw:0,phase:0,alert:12,pursuit:true,targetX:s.x,targetZ:s.z})
      window.run=(frames,attacking=false)=>{
        for(let i=0;i<frames;i++){
          if(attacking&&a.attack>.414)break
          s.step(1/60)
        }
        world.draw(1/60)
        return [a.phase,a.attack,s.health].map(n=>+n.toFixed(3))
      }
    })
    console.log('Pursuit',await page.evaluate(()=>run(40)))
    await page.screenshot({path:'qa/infected-chase-live.jpg',quality:92})
    const grab=await page.evaluate(()=>run(210,true))
    console.log('Grab',grab)
    assert.ok(grab[1]>=.414&&grab[1]<.44,'Missing in-world contact frame')
    await page.screenshot({path:'qa/infected-grab-live.jpg',quality:92})
  }
  assert.deepEqual(errors,[])
}finally{await browser.close();await server.close()}
