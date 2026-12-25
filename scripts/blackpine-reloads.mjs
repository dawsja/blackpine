// Render four audible reloads, then run a separate cancellation check
// beyond the end of the exported clip. No audio reaches the sound card.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const server=await createServer({server:{port:5381,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
try{
  const page=await browser.newPage()
  await page.route('**/reload-probe.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Reload mix</title>'}))
  await page.goto(server.resolvedUrls.local[0]+'reload-probe.html')
  const {bytes,peak,checks}=await page.evaluate(async()=>{
    // The mixer captures Math.random at import time.
    let seed=3187
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    const {createSound}=await import('/src/wild/sound.js')
    const {Expedition,SpatialGrid,guns}=await import('/src/wild/simulation.js')
    const {gunAmmo}=await import('/src/wild/survival-catalog.js')
    const {seatTime}=await import('/src/wild/reload.js')
    const hz=48000,fps=60,seconds=17,clip=13.2
    const mix=new OfflineAudioContext(2,hz*seconds,hz)
    const resume=mix.resume.bind(mix)
    mix.resume=()=>Promise.resolve()
    window.AudioContext=class{constructor(){return mix}}
    const cases=[
      {at:.75,id:'ak',ammo:0},
      {at:4,id:'usp',ammo:0},
      {at:6.85,id:'ak',ammo:8},
      {at:10.25,id:'usp',ammo:3},
      {at:13.75,id:'ak',ammo:0,cancel:true}
    ]
    const sounds=createSound()
    const state=new Expedition({height:()=>12},new SpatialGrid(),event=>sounds.event(event,state),{worldMode:'survival'})
    Object.assign(state,{phase:'ground',phaseTime:10,time:40,y:13.68,grounded:true,altitude:0})
    await sounds.resume()
    sounds.update(state,.65)

    // Advance the actual simulation using the offline audio clock. Each
    // suspend falls on an audio render quantum, independent of wall time.
    let prior=0
    const scheduled=[]
    for(let frame=1;frame<seconds*fps;frame++){
      scheduled.push(mix.suspend(frame/fps).then(async()=>{
        const now=mix.currentTime
        state.step(now-prior)
        prior=now
        for(const c of cases){
          if(frame===Math.round(c.at*fps)){
            state.slots=['ak',null,'usp','knife']
            state.bag.set(gunAmmo[c.id],guns[c.id].cap)
            state.weapon=c.id
            state.ammo[c.id]=c.ammo
            state.press('KeyR')
            state.keys.delete('KeyR')
          }
          if(c.cancel&&frame===Math.round((c.at+.94)*fps))state.equip('usp')
          if(frame===Math.ceil((c.at+guns[c.id].reload+.12)*fps)){
            c.after=state.ammo[c.id]
            c.remaining=state.bag.count(gunAmmo[c.id])
          }
        }
        sounds.update(state,.65)
        await resume()
      }))
    }
    const buffer=await mix.startRendering()
    await Promise.all(scheduled)
    const l=buffer.getChannelData(0),r=buffer.getChannelData(1)
    function level(center,before=.032,after=.058){
      const a=Math.round((center-before)*hz),b=Math.round((center+after)*hz)
      let power=0
      for(let i=a;i<b;i++)power+=l[i]*l[i]+r[i]*r[i]
      return +(10*Math.log10(power/(2*(b-a)))).toFixed(2)
    }
    const checks=cases.map(({at,id,ammo,after,remaining,cancel=false})=>{
      const {reload,cap}=guns[id]
      return {at,id,ammo,after,remaining,cap,cancel,baseline:level(at-.16),
        release:level(at+.216*reload),seat:level(at+seatTime[id]*reload),
        return:level(at+(id==='usp'?.926:.928)*reload)}
    })
    const frames=Math.round(clip*hz)
    const raw=new Uint8Array(44+4*frames),view=new DataView(raw.buffer)
    function tag(i,text){for(const ch of text)raw[i++]=ch.charCodeAt(0)}
    tag(0,'RIFF');view.setUint32(4,raw.length-8,true);tag(8,'WAVEfmt ')
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true)
    view.setUint32(24,hz,true);view.setUint32(28,hz*4,true)
    view.setUint16(32,4,true);view.setUint16(34,16,true);tag(36,'data');view.setUint32(40,frames*4,true)
    let peak=0
    for(let i=0;i<frames;i++){
      peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))
      view.setInt16(44+i*4,Math.round(32767*l[i]),true)
      view.setInt16(46+i*4,Math.round(32767*r[i]),true)
    }
    let encoded=''
    for(let i=0;i<raw.length;i+=16384)encoded+=String.fromCharCode(...raw.subarray(i,i+16384))
    return {bytes:btoa(encoded),peak,checks}
  })
  console.table(checks)
  assert.ok(peak>.15&&peak<1,'Unexpected level or digital clipping')
  for(const row of checks){
    const {baseline,release,seat,ammo,cap,cancel,after}=row
    assert.equal(after,cancel?ammo:cap,'Incorrect ammo after reload')
    assert.equal(row.remaining,cancel?cap:ammo,'Incorrect caliber reserve after reload')
    assert.ok(release>baseline+3,'Magazine release inaudible')
    if(cancel)assert.ok(seat<baseline+3,'Magazine seating persisted after cancellation')
    else assert.ok(seat>baseline+4,'Magazine seating inaudible')
    if(cancel||ammo){
      // A grip sound overlaps this window even with a loaded chamber.
      const empty=checks.find(c=>c.id===row.id&&!c.ammo&&!c.cancel)
      assert.ok(row.return<empty.return-8,'Unexpected bolt or slide')
    }else assert.ok(row.return>baseline+5,'Missing bolt or slide')
  }
  const out=process.env.QA_DIR||'qa'
  mkdirSync(out,{recursive:true})
  writeFileSync(out+'/blackpine-reloads.wav',Buffer.from(bytes,'base64'))
  console.log('Rendered AK and USP empty and partial reloads. Peak',peak)
}finally{
  await browser.close()
  await server.close()
}
