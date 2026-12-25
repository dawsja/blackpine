// Optional fixed-step reel for wildlife-scenes. REEL points at a scratch
// folder for numbered JPEG frames and 48 kHz stereo signed 16-bit PCM.
// The browser's offline mixer advances one frame at a time with the valley.
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
export async function record(page,folder){
  mkdirSync(folder,{recursive:true})
  const fps=30,count=423
  await page.evaluate(async({fps,count})=>{
    const {createSound}=await import('/src/wild/sound.js')
    const ctx=new OfflineAudioContext(2,count*48000/fps,48000)
    const resume=ctx.resume.bind(ctx)
    ctx.resume=async()=>{}
    window.AudioContext=class{constructor(){return ctx}}
    const mix=window.mix=createSound()
    await mix.resume()
    herd.reset()
    place(buck,22.76,8.85);place(bunny,-10,-18)
    s.keys.clear()
    Object.assign(s,{stow:1,phaseTime:12,altitude:0,recoil:0,sideKick:0,inspect:0,glance:0})
    const dt=1/fps,far=[{x:63,z:56}]
    const stops=Array.from({length:count-1},(_,i)=>ctx.suspend((i+1)/fps))
    let done
    const caption=document.getElementById('help')
    function track(a,k){
      if(k===0)Object.assign(a,{heading:0,yaw:0,phase:0,walk:5,pause:5,speed:0,thinking:12})
      if(k===(a.deer?60:54))herd.noise(a.x+2,a.z)
      s.time+=dt
      herd.step(dt,far)
      const d=a.deer?2.58:.84
      const prevX=s.x
      at(a,d,a.deer?1.07:.395,a.deer?.81:.235)
      if(k){s.x+=(prevX-s.x)*(a.deer?.56:.48);s.snapRender()}
      hide()
    }
    function hunt(a,k){
      if(k===0){
        place(a,a.deer?21:19.86,10)
        Object.assign(a,{walk:0,pause:20,thinking:20,heading:.22})
        const distance=a.deer?2.79:1.34
        at(a,distance,1.68+s.land.height(a.x,a.z+distance)-a.y,a.deer?.784:.101)
        Object.assign(s,{stow:0,recoil:0,sideKick:0})
        s.equip('scout');s.draw=1;draw()
      }
      if(k===12)c.tap(s,'Mouse0')
      s.step(dt)
      if(k===15)check(!a.alive,'Hunt footage shows a real shot')
    }
    window.renderHunt=async frame=>{
      if(frame)await stops[frame-1]
      if(frame<99)track(buck,frame)
      else if(frame<189){
        if(frame===99){place(buck,-13,12);place(bunny,22,10)}
        track(bunny,frame-99)
      }else if(frame<244){
        if(frame===189)place(bunny,-10,-16)
        hunt(buck,frame-189)
        if(frame>=204){
          at(buck,2.44,1.09,.81-.29*Math.min(1,(frame-204)/31));hide()
        }
      }else if(frame<367){
        if(frame===244){
          at(buck,.995,1.68,.194);s.stow=0
          hud.hidden=false;caption.hidden=false
        }
        if(frame===251)c.press(s,'KeyE')
        s.step(dt)
        caption.innerHTML=herd.prompt()||(buck.taken?s.message:'')
        if(frame===361){
          check(buck.taken,'Reel skinning completed')
          c.release(s,'KeyE')
        }
      }else{
        hud.hidden=true
        const k=frame-367
        hunt(bunny,k)
        if(k>=15){at(bunny,.83,.372,.154);hide()}
      }
      mix.update(s,.72)
      draw(dt)
      if(frame===0)done=ctx.startRendering()
      else await resume()
    }
    window.finishSound=async()=>{
      const out=await done
      const pcm=new Int16Array(out.length*2)
      let peak=0
      for(let j=0;j<2;j++){
        const samples=out.getChannelData(j)
        for(let i=0;i<samples.length;i++){
          const fade=Math.min(1,i/1800,(samples.length-i-1)/8900)
          const level=samples[i]*fade
          peak=Math.max(peak,Math.abs(level))
          pcm[2*i+j]=Math.round(Math.min(1,Math.max(-1,level))*32767)
        }
      }
      check(peak>.05,'Live mixer has audio at peak '+peak)
      const bytes=new Uint8Array(pcm.buffer)
      let data=''
      for(let i=0;i<bytes.length;i+=16384)data+=String.fromCharCode(...bytes.subarray(i,i+16384))
      return btoa(data)
    }
  },{fps,count})
  for(let frame=0;frame<count;frame++){
    await page.evaluate(i=>renderHunt(i),frame)
    await page.screenshot({path:join(folder,String(frame).padStart(4,'0')+'.jpg'),quality:95})
    if(frame%60===0)console.log('Frame',frame)
  }
  const sound=await page.evaluate(()=>finishSound())
  writeFileSync(join(folder,'audio.pcm'),Buffer.from(sound,'base64'))
}
