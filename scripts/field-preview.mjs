// A real-time capture of staged encounters. The atmosphere uses the same
// saved clock as play, advanced during the storm front and sunset shots.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const server=await createServer({server:{port:5407,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--autoplay-policy=no-user-gesture-required']})
const chunks=[],errors=[]
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  page.on('pageerror',e=>{errors.push(String(e));console.error(e)})
  page.on('console',m=>{
    if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,740))}
    if(m.type()==='log')console.log(m.text())
  })
  await page.exposeFunction('pushChunk',data=>chunks.push(Buffer.from(data,'base64')))
  await page.route('**/field.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;overflow:hidden}</style><canvas id="game"></canvas>'}))
  await page.goto(server.resolvedUrls.local[0]+'field.html')
  const report=await page.evaluate(async()=>{
    const {createWorld}=await import('/src/wild/world.js')
    const {createSound}=await import('/src/wild/sound.js')
    const {default:brush}=await import('/src/wild/audio/brush/brush.json')
    const {default:impacts}=await import('/src/wild/audio/infected/strikes.json')
    const cues=Object.entries({...brush,...impacts}),heard={},events={},kills=[],scenes=[]
    // Inspect the actual started audio regions, including the three sounds
    // layered by a fatal vehicle hit. Record the game's post-limiter mix.
    const start=AudioBufferSourceNode.prototype.start,connect=AudioNode.prototype.connect
    let track
    AudioBufferSourceNode.prototype.start=function(...args){
      if(args.length===3){
        for(const [name,clips] of cues){
          if(clips.some(([a,b])=>a===args[1]&&b===args[2]))heard[name]=(heard[name]||0)+1
        }
      }
      return start.apply(this,args)
    }
    AudioNode.prototype.connect=function(to,...rest){
      if(to===this.context.destination){
        track=this.context.createMediaStreamDestination()
        return connect.call(this,track)
      }
      return connect.call(this,to,...rest)
    }
    const canvas=document.querySelector('#game'),audio=createSound()
    const world=await createWorld(canvas,{quality:'ultra',scale:100,motion:.8,lens:true,fov:69},(name,s,hit)=>{
      events[name]=(events[name]||0)+1
      if(name==='zombieDeath'&&hit.collision)kills.push(hit.collision.speed)
      audio.event(name,s,hit)
    })
    await world.prepare()
    const s=world.state
    await audio.resume()
    const stream=canvas.captureStream(30)
    stream.addTrack(track.stream.getAudioTracks()[0])
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9,opus',videoBitsPerSecond:8900000,audioBitsPerSecond:160000})
    const chunks=[]
    recorder.ondataavailable=e=>chunks.push(e.data)
    const done=new Promise(r=>{recorder.onstop=r})
    async function play(seconds,animate=()=>{}){
      const yaw=s.yaw,pitch=s.pitch
      let last=performance.now(),elapsed=0
      while(elapsed<seconds){
        await new Promise(r=>requestAnimationFrame(r))
        const now=performance.now()
        if(now-last<14)continue
        const dt=Math.min(.069,(now-last)*.001)
        elapsed+=dt;last=now
        const a=Math.min(elapsed/seconds,1)
        animate(a*a*(3-2*a),yaw,pitch)
        s.step(dt);world.draw(dt);audio.update(s,.69)
      }
    }
    const pan=(yaw,pitch,t)=>play(t,(v,x,y)=>{s.yaw=x+(yaw-x)*v;s.pitch=y+(pitch-y)*v})
    function position(x,z,yaw,pitch,time){
      world.restart()
      Object.assign(s,{x,y:s.land.height(x,z)+1.68,z,phase:'ground',grounded:true,weatherSeed:136,
        time,survived:16,phaseTime:16,landAge:10,altitude:0,yaw,pitch,draw:1})
      for(const a of s.infected.actors)if(Math.hypot(a.x-x,a.z-z)<105)a.alive=false
      world.draw(.016)
      const w=s.weather
      scenes.push({time:w.clock,rain:+w.rain.toFixed(2)})
      console.log('Stage '+w.clock+' at '+x+', '+z)
    }
    function vehicle(x,z,yaw,time){
      position(x-1.55*Math.cos(yaw),z+1.55*Math.sin(yaw),yaw,-.124,time)
      s.fleet.reset([[x,z,yaw]])
      s.press('KeyE');s.keys.delete('KeyE')
      if(!s.vehicle)throw Error('Jeep unavailable')
    }
    position(67.9,192.6,-2.55,-.165,46)
    await play(.54)
    recorder.start()
    await pan(-2.33,-.16,1.35)
    s.press('KeyW')
    await pan(-2.15,-.14,1.58)
    s.tap=true
    await pan(-1.98,-.137,.99)
    s.keys.delete('KeyW')
    s.stab=true
    await pan(-1.79,-.106,1.41)

    vehicle(-7,45,Math.PI,58)
    await play(.69)
    s.press('KeyW');await play(6.73)
    s.keys.delete('KeyW');await play(.92)
    console.log('Forest sounds '+JSON.stringify(heard))

    vehicle(56,123,Math.PI,79)
    const target=s.infected.actors[0]
    Object.assign(target,{x:56.3,z:155,y:19,yaw:Math.PI,alive:true,phase:0,alert:9,perceive:0,callAt:.071,
      seed:.88,deadFor:0,targetX:s.x,targetZ:s.z,pursuit:true})
    await play(.51)
    s.press('KeyW');await play(4.86)
    s.keys.delete('KeyW');s.press('Space');await play(1.52)
    s.keys.delete('Space')
    console.log('Vehicle impact speeds '+JSON.stringify(kills))

    position(-130,-116,-.18,.059,135)
    await play(3.45,(v,y,p)=>{
      s.yaw=y+.22*v;s.pitch=p-.153*v;s.time=135+43*v
    })
    s.press('KeyW')
    await pan(-.127,-.055,2.2)
    s.keys.delete('KeyW')
    const downpour=s.weather.rain

    position(-225,143,1.438,.047,421)
    await play(5.12,(v,y,p)=>{
      s.yaw=y+.452*v;s.pitch=p+.042*v;s.time=421+59*v
    })

    const fire=s.settlements.fires[0]
    position(fire.x+2.69,fire.z+10.2,.263,-.088,734)
    await pan(.095,.208,3.74)
    await play(.24)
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
    return {scenes,events,heard,kills,downpour,night:s.weather.night,video:video.videoWidth,audio:stream.getAudioTracks().length,size:blob.size}
  })
  console.log(JSON.stringify(report));assert.deepEqual(errors,[])
  const bytes=Buffer.concat(chunks)
  assert.equal(bytes.length,report.size);assert.equal(report.video,1280);assert.equal(report.audio,1)
  assert.ok(report.events.slash>=2&&report.kills.length)
  assert.ok(report.downpour>.75&&report.night>.9)
  for(const name of ['bough','snap','ram','crack','bump'])assert.ok(report.heard[name],name)
  mkdirSync('qa',{recursive:true})
  writeFileSync('qa/field.webm',bytes)
}finally{await browser.close();await server.close()}
