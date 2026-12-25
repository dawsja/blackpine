// Render the real game bus to a file without changing system audio settings.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const server=await createServer({server:{port:5379,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  await page.route('**/audio-probe.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Mix check</title>'}))
  await page.goto(server.resolvedUrls.local[0]+'audio-probe.html')
  const {bytes,peak,rms}=await page.evaluate(async()=>{
    const {createSound}=await import('/src/wild/sound.js')
    const hz=48000,mix=new OfflineAudioContext(2,hz*8,hz)
    // The game resumes a live context on click. We step offline audio at
    // scheduled sample boundaries to avoid browser timer jitter.
    const resume=mix.resume.bind(mix)
    mix.resume=()=>Promise.resolve()
    window.AudioContext=class{constructor(){return mix}}
    const sources=createSound()
    await sources.resume()
    const state={phase:'ground',phaseTime:8,time:36,altitude:0,vy:0,move:0,sprint:0,swayX:0,yaw:.2,exitTime:2}
    sources.update(state,.65)
    const queue=[
      [.4,'ak'],[2.5,'ak'],[2.6,'ak'],[2.7,'ak'],[2.8,'ak'],[2.9,'ak'],
      [4.75,'usp'],[5.63,'usp']
    ]
    const events=queue.map(([at,weapon])=>mix.suspend(at).then(async()=>{
      sources.event('shot',{...state,weapon})
      await resume()
    }))
    const buffer=await mix.startRendering()
    await Promise.all(events)
    const l=buffer.getChannelData(0),r=buffer.getChannelData(1)
    let peak=0
    const frames=l.length
    const raw=new Uint8Array(44+4*frames),view=new DataView(raw.buffer)
    function tag(i,text){for(const ch of text)raw[i++]=ch.charCodeAt(0)}
    tag(0,'RIFF');view.setUint32(4,raw.length-8,true);tag(8,'WAVEfmt ')
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true)
    view.setUint32(24,hz,true);view.setUint32(28,hz*4,true)
    view.setUint16(32,4,true);view.setUint16(34,16,true);tag(36,'data');view.setUint32(40,frames*4,true)
    for(let i=0;i<frames;i++){
      peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))
      view.setInt16(44+i*4,Math.round(32767*l[i]),true)
      view.setInt16(46+i*4,Math.round(32767*r[i]),true)
    }
    function level(a,b){
      let total=0
      for(let i=Math.round(a*hz);i<Math.round(b*hz);i++)total+=l[i]*l[i]+r[i]*r[i]
      return 10*Math.log10(total/((b-a)*hz*2))
    }
    const rms={base:level(.18,.33),ak:level(.4,.55),tail:level(.79,1.05),burst:level(2.5,3),usp:level(4.75,4.9)}
    let encoded=''
    for(let i=0;i<raw.length;i+=16384)encoded+=String.fromCharCode(...raw.subarray(i,i+16384))
    return {bytes:btoa(encoded),peak,rms}
  })
  console.log('Mix peak',peak,'RMS in dBFS',rms)
  assert.ok(peak>.15&&peak<1,'Unexpected gain or digital clipping')
  for(const id of ['ak','burst','usp'])assert.ok(rms[id]>rms.base+12,'Missing report '+id)
  assert.ok(rms.tail<rms.ak&&rms.tail>rms.base+2,'Missing or excessive tail')
  writeFileSync('qa/blackpine-gunfire.wav',Buffer.from(bytes,'base64'))
}finally{await browser.close();await server.close()}
