// Exercise the real game bus while driving away from successive contacts.
import {writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const server=await createServer({server:{port:5375,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await page.route('**/hits.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto(server.resolvedUrls.local[0]+'hits.html')
  const {preview,events,peak}=await page.evaluate(async()=>{
    const {createSound}=await import('/src/wild/sound.js')
    const rate=24000,ctx=new OfflineAudioContext(2,rate*9,rate)
    const resume=ctx.resume.bind(ctx)
    ctx.resume=()=>Promise.resolve()
    window.AudioContext=class{constructor(){return ctx}}
    const audio=createSound()
    await audio.resume()
    const car={kind:'jeep',x:155,y:19,z:-31,speed:4,rpm:1750,gear:2,yaw:0,heave:0,impact:0,
      throttle:.5,brake:0,shift:0,yawRate:0}
    const s={phase:'drive',vehicle:car,x:car.x,y:car.y+1.5,yaw:0,altitude:0,exitTime:2,
      phaseTime:10,move:0,vy:0,sprint:0,swayX:0}
    const events=[],waits=[]
    const source=ctx.createBufferSource.bind(ctx)
    let starts=0
    ctx.createBufferSource=()=>{starts++;return source()}
    for(let i=0;i<270;i++){
      waits.push(ctx.suspend(i/30).then(()=>{
        s.time=50+i/30
        car.speed=i<87?4:i<180?17:-7
        s.z=car.z-=car.speed/30
        audio.update(s,.68)
        if([60,133,208].includes(i)){
          const name=i===60?'zombieHurt':'zombieDeath'
          const speed=Math.abs(car.speed),reverse=car.speed<0
          const lateral=i===133?-.72:.7,longitudinal=reverse?2:-2
          const actor={x:s.x+lateral,z:s.z+longitudinal,y:19,variant:i%4,alive:i===60}
          const before=starts
          audio.event(name,s,{actor,collision:{speed,lateral,longitudinal,reverse}})
          events.push({name,sources:starts-before})
        }
        return resume()
      }))
    }
    const b=await ctx.startRendering()
    await Promise.all(waits)
    const pcm=new Int16Array(b.length*2)
    let peak=0
    for(let channel=0;channel<2;channel++){
      const a=b.getChannelData(channel)
      for(let i=0;i<a.length;i++){
        peak=Math.max(peak,Math.abs(a[i]))
        pcm[i*2+channel]=Math.round(a[i]*32767)
      }
    }
    let binary=''
    const bytes=new Uint8Array(pcm.buffer)
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
    return {preview:btoa(binary),peak,events}
  })
  console.log({events,peak})
  assert.deepEqual(events.map(e=>e.sources),[2,4,4])
  assert.ok(peak>.14&&peak<1)
  const pcm=Buffer.from(preview,'base64'),header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(pcm.length+36,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
  header.writeUInt32LE(24000,24);header.writeUInt32LE(96000,28)
  header.writeUInt16LE(4,32);header.writeUInt16LE(16,34)
  header.write('data',36);header.writeUInt32LE(pcm.length,40)
  mkdirSync('qa',{recursive:true})
  writeFileSync('qa/runover-check.wav',Buffer.concat([header,pcm]))
}finally{await browser.close();await server.close()}
