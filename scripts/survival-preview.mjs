// In-engine cut reel. Each scene uses real game controls and assets.
// Cuts stage the camera, actors and held gear so there is no travel time.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const chase=process.argv.includes('--chase')
const server=await createServer({server:{port:5384,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--autoplay-policy=no-user-gesture-required']})
const page=await browser.newPage({viewport:{width:1280,height:720}})
const chunks=[],errors=[]
try{
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.exposeFunction('pushChunk',data=>chunks.push(Buffer.from(data,'base64')))
  await page.route('**/reel.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;overflow:hidden}</style><canvas id="game"></canvas>'}))
  await page.goto(server.resolvedUrls.local[0]+'reel.html')
  const report=await page.evaluate(async chase=>{
    const {createWorld}=await import('/src/wild/world.js')
    const {createSound}=await import('/src/wild/sound.js')
    const {caches}=await import('/src/wild/supplies.js')
    const {craftRecipe}=await import('/src/wild/survival-catalog.js')
    const connect=AudioNode.prototype.connect
    let track
    AudioNode.prototype.connect=function(to,...rest){
      if(to===this.context.destination){
        track=this.context.createMediaStreamDestination()
        return connect.call(this,track)
      }
      return connect.call(this,to,...rest)
    }
    const canvas=document.querySelector('#game'),audio=createSound()
    const events={}
    const world=await createWorld(canvas,{quality:'ultra',scale:100,motion:.83,lens:true,fov:69},(name,s,hit)=>{
      events[name]=(events[name]||0)+1
      audio.event(name,s,hit)
    })
    await world.prepare()
    const s=world.state
    if(s.worldMode!=='survival')throw Error('Expected Survival by default')
    await audio.resume()
    const stream=canvas.captureStream(30)
    stream.addTrack(track.stream.getAudioTracks()[0])
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9,opus',videoBitsPerSecond:7800000})
    const chunks=[]
    recorder.ondataavailable=e=>chunks.push(e.data)
    const done=new Promise(r=>{recorder.onstop=r})
    const press=k=>{s.press(k);s.keys.delete(k)}
    async function play(seconds,animate=()=>{}){
      const yaw=s.yaw,pitch=s.pitch
      let last=performance.now(),elapsed=0
      while(elapsed<seconds){
        await new Promise(r=>requestAnimationFrame(r))
        const now=performance.now()
        if(now-last<14)continue
        const dt=Math.min(.065,(now-last)*.001)
        elapsed+=dt;last=now
        const a=Math.min(elapsed/seconds,1),v=a*a*(3-2*a)
        animate(v,yaw,pitch)
        s.step(dt);world.draw(dt);audio.update(s,.68)
      }
    }
    const pan=(yaw,pitch,t)=>play(t,(v,x,y)=>{s.yaw=x+(yaw-x)*v;s.pitch=y+(pitch-y)*v})
    function cut(x,z,yaw,pitch,id='knife'){
      world.restart()
      Object.assign(s,{x,y:s.land.height(x,z)+1.68,z,phase:'ground',grounded:true,time:86,survived:16,phaseTime:16,landAge:10,altitude:0,yaw,pitch})
      if(id!=='knife'){
        s.receive({id,count:9});s.draw=1
      }
      world.draw(.016)
    }
    // Use a clear stretch of each road and the same controls as live play.
    const metrics=[]
    if(chase){
      const start=(x,z,yaw,pitch)=>{
        cut(x,z,yaw,pitch)
        for(const a of s.infected.actors)if(Math.hypot(a.x-x,a.z-z)<73)a.alive=false
        s.draw=1
      }
      start(67.9,192.6,-2.56,-.185)
      await play(.47)
      recorder.start()
      s.press('KeyW')
      await pan(-1.81,-.135,3.66)
      s.keys.delete('KeyW')
      await play(.32)
      for(const [x,z,yaw,throttle] of [[95,116.3,-1.32,7.64],[158,240,Math.PI,3.35]]){
        start(x-1.55*Math.cos(yaw),z+1.55*Math.sin(yaw),yaw,-.151)
        s.fleet.reset([[x,z,yaw]])
        press('KeyE')
        if(!s.vehicle)throw Error('Jeep unavailable')
        await play(.61)
        s.press('KeyW')
        await play(throttle)
        s.keys.delete('KeyW')
        const speed=s.vehicle.speed
        s.press('Space')
        await play(2.32)
        metrics.push({x,speed,stopped:s.vehicle.speed,end:[s.vehicle.x,s.vehicle.z]})
        if(speed<(x===95?15:8)||Math.abs(s.vehicle.speed)>.25)throw Error('Brake check failed '+JSON.stringify(metrics))
        s.keys.delete('Space')
      }
      start(96.3,207,-Math.PI*.5,-.102)
      const a=s.infected.actors[0]
      Object.assign(a,{x:107,z:207.7,y:19,alive:true,phase:0,yaw:-Math.PI*.5,alert:10,perceive:0,
        callAt:.18,seed:.91,deadFor:0,targetX:s.x,targetZ:s.z,pursuit:true})
      await play(5.14,()=>{
        s.pitch=Math.atan2(a.y+1.29*a.scale-s.y,Math.hypot(a.x-s.x,a.z-s.z))
        s.yaw=Math.atan2(s.x-a.x,s.z-a.z)
      })
      metrics.push({health:s.health,events})
      for(const name of ['zombieStep','zombieGrowl','zombieLunge','zombieAttack']){
        if(!events[name])throw Error('Missing '+name+JSON.stringify(metrics))
      }
    }else{
      await play(.33)
      recorder.start()
      await pan(.025,-.53,1.18)
      press('Space')
      await pan(-.13,-1,1.85)
      press('Space')
      await pan(-.08,-.58,2.06)
      cut(-18,21,Math.PI/2,-.023)
      await pan(Math.PI/2+.25,-.126,1.6)
      cut(-27.42,21,-Math.PI/2,-.07)
      press('KeyB');s.receive({id:'wood',count:3})
      await play(.4)
      for(let i=0;i<3;i++){press('KeyG');await play(.47)}
      press('KeyM');await play(2.66)
      press('KeyM');await play(.81)
      const [[x,z]]=caches
      cut(x,z+1.24,0,-.63)
      const rope=s.supplies.items.find(p=>p.z===z&&Math.abs(p.x-x)<.7&&p.item?.id==='rope')
      if(!rope)throw Error('Missing cache rope')
      s.x=rope.x
      await play(.65);press('KeyE')
      s.receive({id:'stick',count:2})
      if(!craftRecipe(s,'bow').ok)throw Error('Could not make a bow with cache rope')
      s.receive({id:'arrow',count:4});press('Digit4')
      await pan(-.22,-.08,1.31)
      s.trigger=true
      await play(.82)
      if(!s.bow||s.pull!==1)throw Error('Bow did not draw')
      s.trigger=false;await play(.6)
      if(s.bag.count('arrow')!==3)throw Error('Bow did not loose one arrow')
      cut(-131,-110.3,.23,-.115)
      await pan(-.15,-.034,1.94)
      const a=s.infected.actors[0]
      cut(a.startX,a.startZ+4.4,0,-.105,'usp')
      a.yaw=0
      const follow=()=>{s.pitch=Math.atan2(a.y+1.28*a.scale-s.y,Math.hypot(a.x-s.x,a.z-s.z));s.yaw=Math.atan2(s.x-a.x,s.z-a.z)}
      s.ads=true;await play(.61,follow)
      for(let i=0;i<4&&a.alive;i++){
        s.tap=true;await play(.31,()=>{if(a.alive)follow()})
      }
      s.ads=false;await play(1.09)
      cut(-151,-143,.76,-.24)
      await pan(.94,-.082,1.65)
      cut(158.3,220,0,-.08)
      // The Cedar Bend wagon starts with a dry tank.
      s.receive({id:'jerrycan'})
      s.press('ShiftLeft');press('KeyE');s.keys.delete('ShiftLeft')
      press('KeyE')
      if(!s.vehicle?.running)throw Error('Vehicle unavailable after refueling')
      await play(.55)
      s.press('KeyW');await play(2.82)
      s.keys.delete('KeyW');s.press('Space')
      await play(1.67)
    }
    recorder.stop();await done
    const blob=new Blob(chunks,{type:'video/webm'})
    const video=document.createElement('video')
    video.muted=true;video.src=URL.createObjectURL(blob)
    await video.play()
    await new Promise(resolve=>video.requestVideoFrameCallback(resolve))
    video.pause()
    for(let i=0;i<blob.size;i+=393216){
      const bytes=new Uint8Array(await blob.slice(i,i+393216).arrayBuffer())
      let s=''
      for(let k=0;k<bytes.length;k+=8192)s+=String.fromCharCode(...bytes.subarray(k,k+8192))
      await window.pushChunk(btoa(s))
    }
    return {metrics,video:video.videoWidth,audio:stream.getAudioTracks().length,size:blob.size}
  },chase)
  console.log(JSON.stringify(report));assert.deepEqual(errors,[])
  const bytes=Buffer.concat(chunks)
  assert.equal(bytes.length,report.size);assert.equal(report.video,1280);assert.equal(report.audio,1)
  const out=process.env.QA_DIR||'qa'
  mkdirSync(out,{recursive:true})
  writeFileSync(out+(chase?'/cedar-bend.webm':'/survival.webm'),bytes)
}finally{await browser.close();await server.close()}
