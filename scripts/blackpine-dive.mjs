import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {menu,play} from './menu.mjs'
const address=process.argv[2]||pathToFileURL('Blackpine.html').href
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
const page=await browser.newPage({viewport:{width:1920,height:1080}})
const errors=[]
page.on('console',m=>{if(m.type()==='log'||m.type()==='error')console.log(m.text().slice(0,900))})
page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
try{
 await page.addInitScript(()=>{
   localStorage.setItem('riftline.blackpine.v1',JSON.stringify({quality:'high',fullscreen:false,hints:false}))
   window.framesSeen=[]
   const step=()=>{
     const p=document.querySelector('#game')
     if(p&&document.pointerLockElement)framesSeen.push([performance.now(),p.dataset.phase,!document.querySelector('#deploy').hidden])
     requestAnimationFrame(step)
   }
   requestAnimationFrame(step)
   document.addEventListener('keydown',e=>{
     if(e.code==='Space'&&document.querySelector('#game')?.dataset.phase==='fall')window.pull=performance.now()
   },true)
 })
 await page.goto(address)
 await menu(page);await play(page);await page.waitForTimeout(900)
 await page.waitForSelector('[data-phase=cabin]')
 await page.keyboard.down('Shift')
 await page.keyboard.press('Space')
 await page.evaluate(()=>document.dispatchEvent(new MouseEvent('mousemove',{movementY:346})))
 await page.evaluate(()=>new Promise(resolve=>{
   const loop=()=>{if(!document.querySelector('#deploy').hidden)setTimeout(resolve,1100);else requestAnimationFrame(loop)}
   loop()
 }))
 await page.keyboard.press('Space')
 await page.keyboard.up('Shift')
 await page.waitForSelector('[data-phase=chute]')
 await page.waitForSelector('[data-phase=ground]',{timeout:26000})
 const results=await page.evaluate(()=>{
   const a=framesSeen
   const warn=a.find(f=>f[2])[0],open=a.find(f=>f[1]==='chute')[0]
   const stalls=a.slice(1).map((f,i)=>[f[1],Math.round(f[0]-warn),Math.round(f[0]-pull),Math.round(f[0]-a[i][0])]).filter(f=>f[3]>20)
   console.log('Delays over 20 ms by phase, relative to warning, relative to Space and frame interval',JSON.stringify(stalls))
   function summary(t0,t1){
     const f=a.filter(v=>v[0]>=t0&&v[0]<=t1)
     const gaps=f.slice(1).map((p,i)=>p[0]-f[i][0]).sort((x,y)=>x-y)
     return {frames:f.length,p95:+gaps[Math.floor(gaps.length*.95)].toFixed(2),max:+gaps.at(-1).toFixed(2),over50:gaps.filter(n=>n>50).length}
   }
   return {warningToSpaceMs:Math.round(pull-warn),spaceToChuteFrameMs:+(open-pull).toFixed(1),before:summary(a.find(p=>p[1]==='fall')[0],warn-400),warning:summary(warn-400,pull+500),descent:summary(pull+500,a.at(-1)[0])}
 })
 console.log(results)
 assert.deepEqual(errors,[])
 assert.ok(results.warningToSpaceMs>=1000)
 writeFileSync('qa/dive-timing.json',JSON.stringify(results,null,2))
}finally{await browser.close()}
