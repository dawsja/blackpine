// Script only the input and initial walking position. Frames and audio come
// directly from the running game, with a fixed-step drive at display cadence.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const server=await createServer({server:{port:5387,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const chunks=[],errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.exposeFunction('pushChunk',s=>chunks.push(Buffer.from(s,'base64')))
  await page.route('**/drive.html',route=>route.fulfill({contentType:'text/html',body:
    '<!doctype html><style>body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas id="game"></canvas>'}))
  await page.goto(server.resolvedUrls.local[0]+'drive.html')
  await page.evaluate(async quality=>{
    const {createWorld}=await import('/src/wild/world.js')
    const {createSound}=await import('/src/wild/sound.js')
    const canvas=document.querySelector('canvas')
    const audio=createSound()
    const world=await createWorld(canvas,{quality,scale:100,motion:1,lens:true,fov:70},(...args)=>audio.event(...args))
    const s=world.state
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
    function position(){
      world.restart()
      const car=s.fleet.cars[1]
      car.refuel(10) // The town Jeep starts out of fuel in Survival.
      const x=car.x-6.47,z=car.z+3.72
      Object.assign(s,{phase:'ground',grounded:true,time:42,phaseTime:7,landAge:7,altitude:1.68,
        x,z,y:s.land.height(x,z)+1.68,yaw:-Math.atan2(6.47,3.72),pitch:-.133,draw:1})
    }
    position()
    // Prepare both render paths, including the rear-facing mirror camera.
    for(let i=0;i<10;i++){s.step(1/60);world.draw(1/60);await frame()}
    s.x=-132;s.z=-70.3
    s.press('KeyE')
    if(!s.vehicle?.running)throw Error('Could not start the Jeep')
    for(let i=0;i<30;i++){
      if(i>4)s.look(0,7.6,1)
      s.step(1/60);world.draw(1/60);await frame()
    }
    position()
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(dest,...rest){
      if(dest===this.context.destination){
        window.mix=this.context.createMediaStreamDestination()
        return connect.call(this,window.mix,...rest)
      }
      return connect.call(this,dest,...rest)
    }
    canvas.addEventListener('click',()=>audio.resume(),{once:true})
    Object.assign(window,{world,audio,frame})
  },process.env.QUALITY||'ultra')
  await page.click('#game')
  await page.waitForFunction(()=>window.mix)
  if(errors.length)throw Error(errors.join('\n'))
  console.log('World ready, recording the city drive')
  const report=await page.evaluate(async()=>{
    const {world:w,audio,frame,mix}=window,s=w.state,canvas=document.querySelector('#game')
    const stream=canvas.captureStream(60)
    stream.addTrack(mix.stream.getAudioTracks()[0])
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:18500000,audioBitsPerSecond:192000})
    const chunks=[]
    recorder.ondataavailable=e=>chunks.push(e.data)
    const stopped=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=reject})
    const dt=1/240
    let stage=0,t=0,elapsed=0,accum=0,maxImpact=0,frames=0,worst=0,steer=0
    const log=[],gears=new Set(),dashGears=new Set()
    function look(pitch){
      const current=s.vehicle?s.headPitch:s.pitch
      s.look(0,(current-pitch)/.00165,1)
    }
    function ease(t){
      t=Math.max(0,Math.min(1,t))
      return t*t*(3-2*t)
    }
    function advance(...controls){
      s.keys.clear()
      for(const key of controls)s.press(key)
      stage++;elapsed=0
      log.push([stage,+t.toFixed(2),+s.x.toFixed(2),+s.z.toFixed(2),+s.yaw.toFixed(3)])
    }
    function tick(){
      const car=s.vehicle
      if(stage===0&&elapsed>=.28)advance('KeyW')
      if(stage===1){
        const d=Math.hypot(s.x+130,s.z+71)
        look(-Math.atan2(.97,d))
        if(d<2.53)advance()
      }
      if(stage===2&&elapsed>.16){
        advance('KeyE')
        if(!s.vehicle)throw Error('Missed vehicle entry')
      }
      if(stage===3&&elapsed>.54)advance('KeyW')
      if(stage===4&&elapsed>.74)advance('KeyW')
      if(stage===5){
        const gaze=ease(elapsed/.52)*ease((2.35-elapsed)/.52)
        look(-.125-.32*gaze)
        if(elapsed>=2.35)advance('KeyW')
      }
      if(stage===6&&car.z<=-130.4)advance('Space')
      if(stage===7&&car.speed<=5.8)advance('KeyD')
      if(stage===8&&car.yaw<=-1.42)advance('KeyW')
      if(stage===9&&elapsed>=4)advance()
      s.step(dt);elapsed+=dt;t+=dt
      if(car){
        gears.add(car.gear)
        if(s.pitch<-.423)dashGears.add(car.gear)
        maxImpact=Math.max(maxImpact,car.impact)
        steer=Math.max(steer,Math.abs(car.wheelTurn))
      }
    }
    // Warm the encoder without making that startup delay part of the clip.
    recorder.start()
    const warm=performance.now()
    while(performance.now()-warm<1350){
      await frame();w.draw(1/60);audio.update(s,.89)
    }
    recorder.stop();await stopped
    chunks.length=0
    const finished=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=reject})
    recorder.start()
    let previous=performance.now()
    while(stage<10&&t<23){
      await frame()
      const now=performance.now(),delta=(now-previous)/1000
      if(delta<1/90)continue
      previous=now;accum+=delta;worst=Math.max(worst,delta)
      while(accum>=dt&&stage<10){tick();accum-=dt}
      w.draw(delta);audio.update(s,.89);frames++
    }
    await frame()
    recorder.stop();await finished
    const blob=new Blob(chunks,{type:'video/webm'})
    const video=document.createElement('video')
    video.muted=true;video.src=URL.createObjectURL(blob)
    await video.play()
    await new Promise(resolve=>video.requestVideoFrameCallback(resolve))
    video.pause()
    for(let i=0;i<blob.size;i+=393216){
      const bytes=new Uint8Array(await blob.slice(i,i+393216).arrayBuffer())
      let text=''
      for(let k=0;k<bytes.length;k+=8192)text+=String.fromCharCode(...bytes.subarray(k,k+8192))
      await window.pushChunk(btoa(text))
    }
    return {log,frames,seconds:t,worst,gears:[...gears],dashGears:[...dashGears],maxImpact,steer,
      video:[video.videoWidth,video.videoHeight],audio:stream.getAudioTracks().length,bytes:blob.size}
  })
  console.log(report)
  const bytes=Buffer.concat(chunks)
  assert.deepEqual(errors,[])
  assert.equal(bytes.length,report.bytes)
  assert.deepEqual(report.video,[1280,720])
  assert.equal(report.audio,1)
  assert.ok(report.maxImpact<.01&&report.steer>.7)
  assert.ok(report.dashGears.length>=2&&report.gears.length>=3)
  assert.equal(report.log.length,10)
  const [, ,x,z,yaw]=report.log.at(-1)
  assert.ok(Math.abs(z+146)<1&&Math.abs(yaw+Math.PI/2)<.045&&x>-93)
  const out=process.env.QA_DIR||'qa'
  mkdirSync(out,{recursive:true})
  writeFileSync(out+'/jeep.webm',bytes)
}finally{
  await browser.close()
  await server.close()
}
