import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
const server=await createServer({server:{port:5383,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await page.route('**/mix.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto(server.resolvedUrls.local[0]+'mix.html')
  const {out,clips,stereo}=await page.evaluate(async()=>{
    const {createMotor}=await import('/src/wild/motor.js')
    const {asphalt}=await import('/src/wild/land.js')
    const rate=24000
    async function mix(speed,brake,x){
      const ctx=new OfflineAudioContext(2,rate*3,rate)
      const motor=createMotor(ctx,ctx.destination)
      motor({speed,rpm:1800,brake,gear:2,x,z:-86,throttle:0,shift:0,heave:0,impact:0,yawRate:0})
      const samples=(await ctx.startRendering()).getChannelData(0)
      let power=0,high=0,peak=0
      for(let i=rate*2;i<samples.length;i++){
        power+=samples[i]**2
        high+=(samples[i]-samples[i-1])**2
        peak=Math.max(peak,Math.abs(samples[i]))
      }
      return {rms:Math.sqrt(power/rate),high:Math.sqrt(high/rate),peak}
    }
    const out={rolling:await mix(15,0,156),braking:await mix(15,1,156),gravel:await mix(15,1,275),
      stopped:await mix(0,1,156),idle:await mix(0,0,156)}
    // Exercise a complete approach, brake application, full stop and
    // release. The regular update cadence includes the live engine mix.
    async function stop(kind,x,z,top,hold=9){
      const length=4.05+top/8
      const ctx=new OfflineAudioContext(2,Math.ceil(rate*length),rate)
      const motor=createMotor(ctx,ctx.destination)
      const car={kind,x,z,speed:0,gear:2,rpm:800,impact:0,throttle:0,shift:0,heave:0,yawRate:0}
      const clock=40
      const pauses=[]
      const loose=1-asphalt(x,z)
      const decel=8.5-1.1*loose
      for(let i=0;i/clock<length-.01;i++){
        const t=i/clock,elapsed=t-2.2
        pauses.push(ctx.suspend(t).then(()=>{
          car.speed=Math.max(0,top-decel*Math.min(hold,Math.max(0,elapsed)))
          car.brake=Number(elapsed>=0&&elapsed<Math.min(hold,top/decel+.44))
          car.rpm=Math.max(810,car.speed*142)
          motor(car)
          return ctx.resume()
        }))
      }
      const buffer=await ctx.startRendering()
      await Promise.all(pauses)
      const l=buffer.getChannelData(0),r=buffer.getChannelData(1)
      let peak=0
      const s=[]
      for(let i=0;i<l.length;i++){
        s.push(l[i],r[i]);peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))
      }
      function window(start,duration){
        const i0=Math.floor(rate*start),i1=Math.floor(rate*(start+duration))
        let high=0,low=0
        for(let i=i0;i<i1;i++){
          high+=(l[i]-l[i-1])**2
          low+=l[i]**2
        }
        return {high:Math.sqrt(high/(i1-i0)),low:Math.sqrt(low/(i1-i0))}
      }
      const pre=window(1.92,.24),grab=window(2.235,.28),tail=window(length-.51,.44)
      return {s,stats:{kind,loose,top,peak,rolling:pre.high,attack:grab.high,tail:tail.high,idleEnergy:tail.low}}
    }
    const cases=[await stop('jeep',155,-85,5),await stop('pickup',41,116,18),
      await stop('wagon',10,-5,15),await stop('jeep',155,-85,18,.18)]
    let stereo=''
    for(const c of cases){
      const pcm=new Int16Array(c.s.map(v=>Math.round(v*32767)))
      const bytes=new Uint8Array(pcm.buffer)
      for(let k=0;k<bytes.length;k+=8192)stereo+=String.fromCharCode(...bytes.subarray(k,k+8192))
    }
    return {out,clips:cases.map(c=>c.stats),stereo:btoa(stereo)}
  })
  console.table(out)
  console.table(clips)
  assert.deepEqual(clips.map(c=>c.loose),[0,0,1,0])
  for(const c of clips){
    assert.ok(c.peak<.94&&c.peak>.05,'Braking mix should be audible with headroom')
    assert.ok(c.attack>c.rolling,'Braking must add a contact sound over the tires')
    assert.ok(c.idleEnergy>.002,'Engine should continue to run at rest')
  }
  assert.ok(clips[1].attack>clips[0].attack*1.5,'A gentle stop should be distinct from tire lock')
  assert.ok(clips[1].tail<clips[1].attack*.4&&clips[2].tail<clips[2].attack*.4,'Stopped tires should be quiet')
  assert.ok(clips[3].tail<clips[3].attack*.5,'Brief braking must not leave a skid playing')
  const pcm=Buffer.from(stereo,'base64'),header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(36+pcm.length,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
  header.writeUInt32LE(24000,24);header.writeUInt32LE(96000,28)
  header.writeUInt16LE(4,32);header.writeUInt16LE(16,34)
  header.write('data',36);header.writeUInt32LE(pcm.length,40)
  mkdirSync('qa',{recursive:true})
  writeFileSync('qa/braking-check.wav',Buffer.concat([header,pcm]))
  assert.ok(out.braking.high>out.rolling.high*1.6&&out.braking.rms>out.rolling.rms)
  assert.ok(out.gravel.high!==out.braking.high&&out.braking.peak<1)
  assert.deepEqual(out.stopped,out.idle)
}finally{await browser.close();await server.close()}
