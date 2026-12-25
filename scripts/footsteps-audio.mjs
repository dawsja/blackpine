import {chromium} from 'playwright'
import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

// Preview the live mixer with the stride length and fire intervals used by play.
const server=await createServer({server:{port:5386,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  page.on('console',m=>{if(m.type()!=='debug')console.log(m.text())})
  await page.route('**/review.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
  await page.goto(server.resolvedUrls.local[0]+'review.html')
  const {pcm,peak,db,takes}=await page.evaluate(async()=>{
    const {rng}=await import('/src/wild/land.js')
    Math.random=rng(19342)
    const {createSound}=await import('/src/wild/sound.js')
    const {stepLength}=await import('/src/wild/survivor-stride.js')
    const {guns}=await import('/src/wild/simulation.js')
    const rate=48000,seconds=35,ctx=new OfflineAudioContext(2,rate*seconds,rate)
    const resume=ctx.resume.bind(ctx)
    ctx.resume=()=>Promise.resolve()
    window.AudioContext=class{constructor(){return ctx}}
    const {default:steps}=await import('/src/wild/audio/foley/footfalls.json')
    const {default:reports}=await import('/src/wild/audio/foley/reports.json')
    const takes={},start=AudioBufferSourceNode.prototype.start
    const cues=new Map()
    for(const [id,clips] of Object.entries({...steps,...reports})){
      clips.forEach(([at,length],i)=>cues.set(at+','+length,{id,i}))
    }
    AudioBufferSourceNode.prototype.start=function(t,offset,duration){
      const clip=cues.get(offset+','+duration)
      if(clip)(takes[clip.id]??=[]).push({i:clip.i,t,rate:this.playbackRate.value})
      return start.apply(this,arguments)
    }
    const audio=createSound()
    await audio.resume()
    const deck={x:158,z:207,y:18.91,h:.16,halfX:20,halfZ:20,deck:true,roofOnly:true}
    const surface=()=>deck.surface?[deck]:[]
    const s={phase:'ground',time:82,exitTime:0,phaseTime:60,survived:70,landAge:2,altitude:0,grounded:true,
      x:158,y:20.75,z:207,yaw:.2,vx:0,vy:0,vz:0,crouch:0,move:0,sprint:0,swayX:0,health:100,
      land:{height:()=>19,decks:{near:surface}},space:{near:surface},home:()=>deck.surface?deck:null,
      weather:{rain:0,day:0,night:0,wind:.2},reload:-1,weapon:'knife'}
    audio.update(s,.71)
    // The shared room and valley impulse responses are built on idle timers.
    await new Promise(resolve=>setTimeout(resolve,620))
    const events=new Map(),fps=60
    const event=(t,name)=>events.set(Math.round(t*fps),name)
    for(let j=0;j<6;j++){
      const v=j%2?7.45:4.29
      for(let k=0;k<7;k++)event(.26+j*2.5+k*stepLength(v)/v,'step')
    }
    const shots=[['ak',15.5,1],['scout',17.5,1],['scout',19.9,1],['usp',22,1],
      ['carbine',23.5,3],['mp5',25.5,4],['shotgun',27.5,1],['scout',29.65,1]]
    for(const [id,t,n] of shots)for(let k=0;k<n;k++)event(t+k*guns[id].interval,id)
    const pauses=[]
    for(let frame=1;frame<fps*seconds;frame++){
      const t=frame/fps
      if(!events.has(frame)&&frame%2)continue
      pauses.push(ctx.suspend(t).then(()=>{
        const segment=Math.floor(t/2.5)
        deck.surface=segment<2?null:segment<4?'concrete':segment<6?'wood':t>=29&&t<32?'concrete':null
        s.time=82+t
        s.move=+(segment<6&&t%2.5<2.26)
        s.sprint=s.move*(segment%2)
        s.vx=s.move*(s.sprint?7.45:4.29)
        audio.update(s,.71)
        const name=events.get(frame)
        if(name==='step')audio.event('step',s)
        else if(name){s.weapon=name;audio.event('shot',s)}
        if(frame===Math.round(32.3*fps))audio.remote('shot',{...s,x:s.x+115,weapon:'scout'},s)
        return resume()
      }))
    }
    const out=await ctx.startRendering()
    await Promise.all(pauses)
    const data=new Int16Array(out.length*2),channels=[out.getChannelData(0),out.getChannelData(1)]
    let peak=0
    for(let i=0;i<out.length;i++)for(let j=0;j<2;j++){
      const sample=channels[j][i]
      peak=Math.max(peak,Math.abs(sample))
      const fade=Math.min(1,i/(.035*rate),(out.length-i-1)/(.25*rate))
      data[2*i+j]=Math.round(sample*fade*32767)
    }
    function level(t,duration){
      let sum=0
      for(const channel of channels)for(let i=Math.round(t*rate);i<Math.round((t+duration)*rate);i++)sum+=channel[i]**2
      return +(10*Math.log10(sum/(duration*rate*2))).toFixed(1)
    }
    const db={}
    for(const [i,id] of ['road','roadRun','concrete','concreteRun','wood','woodRun'].entries())db[id]=level(.25+i*2.5,2.08)
    for(const [name,t] of shots)db[name+'@'+t]=[level(t,.1),level(t+.32,.56),level(t+1,.38)]
    let encoded=''
    const bytes=new Uint8Array(data.buffer)
    for(let i=0;i<bytes.length;i+=16384)encoded+=String.fromCharCode(...bytes.subarray(i,i+16384))
    return {pcm:btoa(encoded),peak,db,takes}
  })
  console.log('Peak',peak,'dBFS',db)
  assert.ok(peak<1&&peak>.12)
  for(const [group,level] of [['road','road'],['floor','concrete'],['boards','wood']]){
    for(const gait of ['','Run']){
      const name=group+gait,contacts=takes[name]
      assert.equal(contacts?.length,7,name)
      assert.equal(new Set(contacts.map(c=>c.i)).size,7,name+' repeated a step')
      assert.ok(contacts.every(c=>Math.abs(c.rate-1)<.021),name+' pitch')
      assert.ok(db[level+gait]>-36&&db[level+gait]<-23,name+' level')
    }
    assert.ok(db[level+'Run']>db[level],level+' sprint should be heavier')
  }
  for(const [id,n] of Object.entries({scout:3,scoutTail:4,scoutFar:1,bolt:3,carbine:3,mp5:4,shotgun:1,pump:1})){
    const clips=takes[id]
    assert.equal(clips?.length,n,id)
    assert.ok(clips.every((c,i)=>!i||c.i!==clips[i-1].i),id+' repeated')
  }
  for(const [i,{t}] of takes.scout.entries()){
    assert.ok(Math.abs(takes.bolt[i].t-t-.17)<.002,'bolt timing')
  }
  assert.ok(Math.abs(takes.pump[0].t-takes.shotgun[0].t-.115)<.002,'pump timing')
  assert.ok(Math.abs(takes.scoutFar[0].t-32.3-115/343)<.004,'distant shot delay')
  for(const [id,levels] of Object.entries(db)){
    if(Array.isArray(levels))assert.ok(levels[0]>-20&&levels[0]<-9,id+' attack level')
  }
  assert.ok(db['scout@29.65'][2]<db['scout@17.5'][2]-7,'indoor Scout decay')
  const data=Buffer.from(pcm,'base64'),header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(36+data.length,4);header.write('WAVEfmt ',8)
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22)
  header.writeUInt32LE(48000,24);header.writeUInt32LE(192000,28)
  header.writeUInt16LE(4,32);header.writeUInt16LE(16,34)
  header.write('data',36);header.writeUInt32LE(data.length,40)
  mkdirSync('qa',{recursive:true})
  writeFileSync('qa/footsteps-and-gunfire.wav',Buffer.concat([header,data]))
}finally{await browser.close();await server.close()}
