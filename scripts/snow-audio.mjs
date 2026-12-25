// Render the actual game mixer and check the material selected at each step.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const server=await createServer({server:{port:5394,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await page.route('**/snow.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto(server.resolvedUrls.local[0]+'snow.html')
  const {pcm,peak,rms,takes,roll}=await page.evaluate(async()=>{
    const {rng}=await import('/src/wild/land.js')
    Math.random=rng(372)
    const {createSound}=await import('/src/wild/sound.js')
    const {default:cues}=await import('/src/wild/audio/snow/cues.json')
    const rate=48000,seconds=19,ctx=new OfflineAudioContext(2,rate*seconds,rate)
    const resume=ctx.resume.bind(ctx)
    ctx.resume=()=>Promise.resolve()
    window.AudioContext=class{constructor(){return ctx}}
    const takes={},start=AudioBufferSourceNode.prototype.start
    let tires
    const roll=[]
    AudioBufferSourceNode.prototype.start=function(t,offset,duration){
      if(this.buffer?.duration>58&&this.buffer?.duration<59){
        for(const [id,clips] of Object.entries(cues)){
          const i=clips.findIndex(([a,d])=>offset>=a&&offset<a+d)
          if(i>=0)(takes[id]??=[]).push([+ctx.currentTime.toFixed(2),i])
          if(i>=0&&id==='roll')tires=this
        }
      }
      return start.apply(this,arguments)
    }
    const mix=createSound()
    await mix.resume()
    const plank={x:386,z:-34,y:35,h:.08,deck:true,halfX:4,halfZ:4,surface:'wood'}
    const s={phase:'ground',phaseTime:25,time:71,exitTime:1,x:403,z:-63,y:36.68,yaw:0,altitude:0,
      land:{height:()=>35,decks:{near:()=>[plank]}},vy:0,sprint:0,move:0,crouch:0,swayX:0,weather:{},
      home:()=>s.x===386}
    const car={kind:'pickup',x:417,z:72,y:35,yaw:-1.57,gear:2,rpm:850,impact:0,throttle:0,shift:0,heave:0,yawRate:0}
    const pauses=[]
    for(let i=0;i<seconds*30;i++){
      const t=i/30
      pauses.push(ctx.suspend(t).then(()=>{
        s.time=71+t
        s.weather.wind=t<8?.29:.87
        s.weather.rain=t<8?0:.94
        s.sprint=+(i>=120&&i<172)
        s.move=+(i>=30&&i<270||i>=336&&i<381)
        if(i===198){s.x=446;s.z=72}
        if(i===327){s.x=386;s.z=-34;s.y=36.76}
        if(i>=420){
          s.vehicle=car;s.phase='drive';s.x=car.x;s.z=car.z
          car.speed=Math.max(0,Math.min(13,6*(t-14),10*(18.15-t)))
          car.brake=+(t>16.85&&t<18.3)
          car.x+=car.speed/30;car.rpm=850+car.speed*99
          car.throttle=+(t<16.2)*.6
        }
        mix.update(s,.8)
        if(i===444||i===492||i===561)roll.push(tires.playbackRate.value)
        if(i>=30&&i<120&&i%15===0||i>=120&&i<172&&i%9===3||i>=198&&i<270&&(i-198)%15===0||i>=336&&i<381&&(i-336)%15===0)mix.event('step',s)
        if(i===184)mix.event('step',s,{landing:true})
        return resume()
      }))
    }
    const out=await ctx.startRendering()
    await Promise.all(pauses)
    const channels=[out.getChannelData(0),out.getChannelData(1)]
    const data=new Int16Array(out.length*2)
    let peak=0
    for(let i=0;i<out.length;i++)for(let j=0;j<2;j++){
      const v=channels[j][i]
      data[2*i+j]=Math.round(v*32767)
      peak=Math.max(peak,Math.abs(v))
    }
    function db(a,b){
      let energy=0
      for(const ch of channels)for(let i=Math.round(a*rate);i<Math.round(b*rate);i++)energy+=ch[i]**2
      return +((10*Math.log10(energy/(2*(b-a)*rate))).toFixed(2))
    }
    const rms={wind:db(.45,.94),boots:db(1,3.95),run:db(4,5.7),street:db(6.62,8.9),
      storm:db(9.43,10.8),room:db(13.15,13.91),drive:db(15.5,16.8),idle:db(18.46,18.98)}
    let encoded=''
    const bytes=new Uint8Array(data.buffer)
    for(let i=0;i<bytes.length;i+=16384)encoded+=String.fromCharCode(...bytes.subarray(i,i+16384))
    return {pcm:btoa(encoded),peak,rms,takes,roll}
  })
  console.log('Peak',peak,'dBFS',rms,'Tire rates',roll,takes)
  assert.ok(peak<1&&peak>.04)
  assert.ok(rms.boots>rms.wind+4&&rms.storm>rms.room+5)
  // Idle includes the engine and a random gust. Check the tire recording
  // directly as well as the level of the whole vehicle.
  assert.ok(rms.drive>rms.idle&&roll[1]>roll[0]+.18&&roll[2]<roll[0])
  for(const [id,n] of Object.entries({powder:6,stride:6,packed:5,land:1,roll:1,woods:1,gust:1})){
    assert.equal(takes[id]?.length,n,id)
    assert.equal(new Set(takes[id].map(c=>c[1])).size,n,id+' repetition')
  }
  assert.ok(takes.scuff.some(c=>c[0]>16.8))
  const data=Buffer.from(pcm,'base64'),header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(36+data.length,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
  header.writeUInt32LE(48000,24);header.writeUInt32LE(192000,28)
  header.writeUInt16LE(4,32);header.writeUInt16LE(16,34)
  header.write('data',36);header.writeUInt32LE(data.length,40)
  mkdirSync('qa',{recursive:true})
  writeFileSync('qa/ridge-audio.wav',Buffer.concat([header,data]))
}finally{await browser.close();await server.close()}
