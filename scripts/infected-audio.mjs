import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createServer} from 'vite'
const server=await createServer({server:{host:'127.0.0.1',port:5478,hmr:false},logLevel:'error'})
await server.listen()
let browser
try{
 browser=await chromium.launch({headless:true,channel:'chrome'})
 const page=await browser.newPage()
 page.on('pageerror',e=>console.error(e.message))
 page.on('console',m=>console.log(m.type(),m.text().slice(0,240)))
 await page.route('**/test.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
 await page.goto(server.resolvedUrls.local[0]+'test.html')
 const {metrics,preview}=await page.evaluate(async()=>{
  Math.random=()=>.37
  const {createInfectedAudio}=await import('/src/wild/infected-audio.js')
  const actor={x:3,y:0,z:-1,wave:1,variant:1,alive:true}
  const s={x:0,y:1.68,z:0,yaw:0,phase:'ground',time:1,infected:{actors:[actor]}}
  async function render(x,wall,turn=false){
   const ctx=new OfflineAudioContext(2,48000*5,48000)
   const mixer=createInfectedAudio(ctx,ctx.destination)
   actor.x=x
   s.space=wall?{near:()=>[{x:1,y:0,z:0,h:2.3,halfX:.1,halfZ:4}]}:undefined
   mixer.event('zombieGrowl',s,{actor})
   await mixer.ready
   mixer.update(s)
   if(turn)ctx.suspend(.5).then(async()=>{actor.x=-x;mixer.update(s);await ctx.resume()})
   const buf=await ctx.startRendering()
   return [0,1].map(i=>{let p=0,a=0,b=0
     buf.getChannelData(i).forEach((x,j)=>{p=Math.max(p,Math.abs(x));if(j<24000)a+=x*x;else if(j>32000)b+=x*x})
     return {peak:p.toFixed(4),start:Math.sqrt(a/24000).toFixed(5),end:Math.sqrt(b/(5*48000-32000)).toFixed(5)}
   })
  }
  const metrics={}
  for(const [k,x,b,t] of [['right',3],['left',-3],['wall',3,true],['far',30],['turn',3,false,true]])metrics[k]=await render(x,b,t)
  const ctx=new OfflineAudioContext(2,44100*5,44100)
  const mix=createInfectedAudio(ctx,ctx.destination)
  await mix.ready
  const orig=ctx.createBufferSource.bind(ctx),seen=[]
  ctx.createBufferSource=()=>{const src=orig(),start=src.start.bind(src)
      src.start=(...args)=>{seen.push(args[1]);return start(...args)}
      return src}
  for(let i=0;i<14;i++)mix.event('zombieGrowl',s,{actor:{...actor}})
  metrics.growls=seen.slice()
  metrics.playerReady=mix.playerStep(s,.7,-.1)
  for(const name of ['zombieLunge','zombieAttack','zombieStep','zombieHurt','zombieDeath','horde'])mix.event(name,s,{actor,amount:3,wave:1})
  metrics.rest=seen.slice(14)
  mix.update(s)
  await ctx.startRendering()
  const rate=24000,preview=new OfflineAudioContext(2,rate*10,rate),scene=createInfectedAudio(preview,preview.destination)
  await scene.ready
  const waits=[]
  for(let i=0;i<300;i++){
    const t=i/30
    waits.push(preview.suspend(t).then(()=>{
      s.time=10+t
      actor.x=Math.max(.45,5.5-t*1.8);actor.z=Math.min(-.76,-10+t*3.1)
      if(i===0)scene.event('zombieGrowl',s,{actor})
      if(i%8===2&&i<91)scene.event('zombieStep',s,{actor,amount:3.5})
      if(i===92)scene.event('zombieLunge',s,{actor})
      if(i===105)scene.event('zombieAttack',s,{actor})
      if(i===140)scene.event('zombieHurt',s,{actor})
      if(i===161)scene.event('zombieDeath',s,{actor})
      if(i===188)s.infected.actors=[{...actor,x:-17,z:3},{...actor,x:-5,z:11}]
      if(i===194)scene.event('horde',s,{wave:1})
      if(i>195&&i%13===0)scene.playerStep(s,.4,.12)
      scene.update(s)
      return preview.resume()
    }))
  }
  const buf=await preview.startRendering()
  await Promise.all(waits)
  const l=buf.getChannelData(0),r=buf.getChannelData(1),pcm=new Int16Array(l.length*2)
  let peak=0
  for(let i=0;i<l.length;i++){
    pcm[i*2]=l[i]*32767;pcm[i*2+1]=r[i]*32767
    peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))
  }
  metrics.peak=peak
  let encoded=''
  const bytes=new Uint8Array(pcm.buffer)
  for(let i=0;i<bytes.length;i+=8192)encoded+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return {metrics,preview:btoa(encoded)}
 })
 console.log(metrics)
 const {right,left,wall,far,turn,growls,playerReady,rest,peak}=metrics
 assert.ok(+right[1].start>2*right[0].start)
 assert.ok(+left[0].start>2*left[1].start)
 assert.ok(+turn[0].end>2*turn[1].end)
 assert.ok(+right[1].start>2*wall[1].start)
 assert.ok(+right[1].start>4*far[1].start)
 assert.ok(+far[1].start>.001)
 assert.equal(new Set(growls.slice(0,7)).size,7)
 assert.ok(growls.every((clip,index)=>clip!==growls[index-1]))
 assert.equal(playerReady,true)
 assert.equal(new Set(rest).size,7)
 assert.ok(peak>.15&&peak<.98)
 const pcm=Buffer.from(preview,'base64'),header=Buffer.alloc(44)
 header.write('RIFF');header.writeUInt32LE(36+pcm.length,4);header.write('WAVEfmt ',8)
 header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
 header.writeUInt32LE(24000,24);header.writeUInt32LE(96000,28)
 header.writeUInt16LE(4,32);header.writeUInt16LE(16,34)
 header.write('data',36);header.writeUInt32LE(pcm.length,40)
 mkdirSync('qa',{recursive:true})
 writeFileSync('qa/infected-check.wav',Buffer.concat([header,pcm]))
}finally{await browser?.close();await server.close()}
