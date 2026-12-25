// Render the forest and weather mixer with the actual car engine. The
// normal meter reads stereo RMS separately from that of the motor.
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
const server=await createServer({server:{port:5388,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await page.route('**/brush.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto(server.resolvedUrls.local[0]+'brush.html')
  const {peak,snapshot,pcm}=await page.evaluate(async()=>{
    const {createMotor}=await import('/src/wild/motor.js')
    const {createBrushAudio}=await import('/src/wild/brush-audio.js')
    Math.random=()=>.21
    const rate=24000,seconds=18,ctx=new OfflineAudioContext(4,rate*seconds,rate)
    const bus=ctx.createGain(),split=ctx.createChannelSplitter(2),merge=ctx.createChannelMerger(4)
    const direct=ctx.createGain(),monitor=ctx.createChannelSplitter(2)
    bus.connect(split);direct.connect(bus);direct.connect(monitor)
    for(let i=0;i<2;i++){split.connect(merge,i,i);monitor.connect(merge,i,i+2)}
    merge.connect(ctx.destination)
    const motor=createMotor(ctx,bus),layer=createBrushAudio(ctx,direct)
    await layer.ready
    const car={kind:'jeep',x:61,y:5,z:35,yaw:0,speed:0,gear:2,rpm:880,impact:0,throttle:0,shift:0,heave:0,yawRate:0,brake:0}
    const trees=[[-1.68,16],[1.75,1],[1.56,-4],[-1.87,-14],[0,-23.15]]
      .map(([x,z])=>({x:61+x,z,y:5,h:15,r:.226,width:.807,birch:false,type:2}))
    const plants=[]
    for(let i=0;i<120;i++)plants.push({x:61+(i%2?.63:-.61),y:5,z:21-i*.35,h:.91,w:.73,id:'grass'})
    for(const [x,z,id] of [[.79,9,'sticks'],[-.88,-7,'shrub'],[-.81,-8,'fern'],[.68,-11,'sticks']])
      plants.push({x:61+x,y:5,z,h:1.36,w:1.32,id})
    const s={vehicle:car,phase:'drive',forest:{groundAt:()=>plants},space:{near:()=>trees},yaw:0,weather:{rain:0}}
    const pauses=[]
    for(let i=0;i<seconds*36;i++){
      const t=i/36
      pauses.push(ctx.suspend(t).then(()=>{
        car.speed=t<1||t>=5?0:14
        car.z=35-14*Math.min(4,Math.max(0,t-1))
        car.impact=t<5?0:14*Math.exp(-6*(t-5))
        car.rpm=Math.max(848,car.speed*142)
        s.vehicle=t<7?car:null
        s.phase=s.vehicle?'drive':'ground'
        s.weather.rain=t<7.7||t>16.5?0:t<10?.29:1
        s.home=()=>t>12.5&&t<14.7
        motor(s.vehicle)
        if(t>=14.7&&t<=16.5)s.vehicle={...car,kind:'wagon'}
        layer.update(s)
        return ctx.resume()
      }))
    }
    const buffer=await ctx.startRendering()
    await Promise.all(pauses)
    const pcm=new Int16Array(buffer.length*2)
    const result=[0,1,2,3].map(i=>buffer.getChannelData(i))
    let peak=0
    for(let i=0;i<buffer.length;i++)for(let j=0;j<2;j++){
      const value=result[j][i]
      peak=Math.max(peak,Math.abs(value))
      pcm[i*2+j]=Math.round(32767*value)
    }
    const snapshot={}
    for(const [key,start,end] of [['quiet',1.03,1.81],['left',2.22,2.54],['right',3.22,3.69],['trunk',5,5.5],['stop',6.55,6.97],['light',8.4,9.9],['heavy',10.9,12.48],['shelter',13.51,14.5],['roof',15.5,16.49],['dry',17.32,17.88]]){
      snapshot[key]=result.map(samples=>{
        let signal=0
        for(let i=Math.round(rate*start);i<Math.round(rate*end);i++)signal+=samples[i]**2
        return +Math.sqrt(signal/(rate*(end-start))).toFixed(5)
      })
    }
    let data=''
    const bytes=new Uint8Array(pcm.buffer)
    for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192))
    return {peak,snapshot,pcm:btoa(data)}
  })
  console.table(snapshot)
  console.log('Peak',peak)
  const data=Buffer.from(pcm,'base64'),header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(36+data.length,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
  header.writeUInt32LE(24000,24);header.writeUInt32LE(96000,28)
  header.writeUInt16LE(4,32);header.writeUInt16LE(16,34)
  header.write('data',36);header.writeUInt32LE(data.length,40)
  mkdirSync('qa',{recursive:true})
  writeFileSync('qa/brush-check.wav',Buffer.concat([header,data]))
  const {quiet,left,right,trunk,stop,light,heavy,shelter,roof,dry}=snapshot
  assert.ok(peak<1)
  assert.ok(quiet[2]<.0001&&stop[2]<.0001&&dry[2]<.0001)
  assert.ok(left[2]>left[3]*1.4&&right[3]>right[2]*1.4)
  assert.ok(trunk[2]>.01)
  assert.ok(heavy[2]>light[2]*1.5&&heavy[2]>shelter[2]&&roof[2]>.01)
}finally{await browser.close();await server.close()}
