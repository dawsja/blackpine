// Record only this game's canvas and its Web Audio mix in a private test page.
import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {menu,play} from './menu.mjs'
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
const page=await browser.newPage({viewport:{width:1280,height:720}})
const chunks=[]
try{
  page.on('pageerror',e=>console.error(e))
  await page.exposeFunction('pushChunk',data=>chunks.push(Buffer.from(data,'base64')))
  await page.addInitScript(()=>{
    localStorage.setItem('riftline.blackpine.v1',JSON.stringify({quality:'ultra',fullscreen:false,hints:false,limit:60}))
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(to,...rest){
      if(to===this.context.destination){
        window.track=this.context.createMediaStreamDestination()
        connect.call(this,window.track)
      }
      return connect.call(this,to,...rest)
    }
    window.addEventListener('mousemove',e=>{if(document.pointerLockElement&&e.isTrusted)e.stopImmediatePropagation()},true)
  })
  await page.goto(pathToFileURL('Blackpine.html').href)
  await menu(page);await play(page);await page.waitForTimeout(900)
  await page.waitForFunction(()=>window.track&&document.pointerLockElement)
  const report=await page.evaluate(async()=>{
    const canvas=document.querySelector('#game'),stream=canvas.captureStream(30)
    stream.addTrack(track.stream.getAudioTracks()[0])
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9,opus',videoBitsPerSecond:7400000})
    const chunks=[]
    recorder.ondataavailable=e=>chunks.push(e.data)
    const done=new Promise(r=>{recorder.onstop=r})
    const tick=()=>new Promise(r=>requestAnimationFrame(r))
    const key=(code,down=true)=>document.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true}))
    const button=(button,down)=>document.dispatchEvent(new MouseEvent(down?'mousedown':'mouseup',{button}))
    let pitch=-.245,yaw=0
    async function pan(x,y,secs){
      const start=performance.now(),x0=yaw,y0=pitch
      let t=0
      do{
        await tick()
        t=Math.min(1,(performance.now()-start)/(1000*secs))
        const u=t*t*(3-2*t),xt=x0+u*(x-x0),yt=y0+u*(y-y0)
        const movementX=Math.round((yaw-xt)/.00165),movementY=Math.round((pitch-yt)/.00165)
        document.dispatchEvent(new MouseEvent('mousemove',{movementX,movementY}))
        yaw-=movementX*.00165;pitch-=movementY*.00165
      }while(t<1)
    }
    const hold=t=>pan(yaw,pitch,t)
    const phase=async name=>{const end=performance.now()+25000;while(canvas.dataset.phase!==name){if(performance.now()>end)throw Error('Missing '+name);await tick()}}
    recorder.start()
    await hold(.54)
    await pan(.095,-.58,1.53)
    key('Space');key('Space',false)
    await pan(.07,-.993,2.08)
    key('Space');key('Space',false)
    await phase('chute')
    await pan(-.045,-.27,2.68)
    key('Space');key('Space',false)
    await phase('fall')
    key('ShiftLeft')
    await pan(-.045,-.76,1.35)
    while(document.querySelector('#deploy').hidden)await tick()
    await hold(.875)
    key('Space');key('Space',false);key('ShiftLeft',false)
    await phase('chute')
    await pan(-.045,-.26,1.21)
    key('KeyA');await hold(.85);key('KeyA',false)
    key('KeyD');await hold(.85);key('KeyD',false)
    key('KeyS');await hold(.79);key('KeyS',false)
    await pan(-.01,1.29,1.52)
    await hold(.46)
    await pan(-.004,-.79,1.96)
    await pan(-.03,-.26,2.74)
    await phase('ground')
    await pan(-.04,-.046,.81)
    key('KeyW')
    await pan(.27,-.08,1.8)
    key('KeyW',false)
    // Landing gear is a knife. Show its two attacks and the field guides.
    const tap=code=>{key(code);key(code,false)}
    tap('KeyF');await hold(1.96)
    button(0,true);button(0,false);await hold(.83)
    button(2,true);button(2,false);await hold(.91)
    tap('KeyK');await hold(1.35)
    if(!document.querySelector('#pack').textContent.startsWith('Crafting. Stone axe.'))throw Error('Missing starter recipe')
    tap('Enter');await hold(1.54)
    tap('KeyK');await hold(.65)
    await pan(-.43,-.1,1.51)
    tap('KeyM');await hold(2.54);tap('KeyM');await hold(.65)
    await pan(-.78,-.08,.68)
    key('Tab');await hold(2.52);key('Tab',false);await hold(.65)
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
    return {video:video.videoWidth,audio:stream.getAudioTracks().length,size:blob.size}
  })
  console.log(report)
  const bytes=Buffer.concat(chunks)
  assert.equal(bytes.length,report.size);assert.equal(report.video,1280);assert.equal(report.audio,1)
  const out=process.env.QA_DIR||'qa'
  mkdirSync(out,{recursive:true})
  writeFileSync(out+'/blackpine.webm',bytes)
}finally{await browser.close()}
