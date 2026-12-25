// Rebinds keys on the laptop of the real game, reloads and plays with them.
// Usage: node scripts/controls-check.mjs [screenshot path]
import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {menu,mode,phase,play,pause,press,spot,widget} from './menu.mjs'
const server=await createServer({server:{port:5397,hmr:false},logLevel:'error',cacheDir:process.env.VITE_CACHE})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addInitScript(()=>{localStorage['riftline.blackpine.v1']??=JSON.stringify({fullscreen:false,volume:0})})
  const open=async()=>{await page.goto(server.resolvedUrls.local[0]+(process.env.PAGE??''));await menu(page)}
  // The laptop puts the name of the action in front of its key.
  const shown=async(id,slot=0)=>(await widget(page,'key:'+id+':'+slot).textContent()).split(': ').at(-1)
  const change=async(id,slot=0)=>{await widget(page,'key:'+id+':'+slot).evaluate(el=>el.click());await says(/Press a key/)}
  const words=()=>page.locator('.laptop-mirror p').first().textContent()
  // The words follow the picture by a frame or two.
  const soon=async check=>{for(let i=0;;i++)try{return await check()}catch(e){if(i>30)throw e;await page.waitForTimeout(60)}}
  const is=(id,text,slot)=>soon(async()=>assert.equal(await shown(id,slot),text,id))
  const says=text=>soon(async()=>assert.match(await words(),text))
  await open();await play(page);await page.waitForTimeout(1200)
  await pause(page);await press(page,'controls');await spot(page,'key:forward:0')
  await is('forward','W')
  // The first one with the mouse, the rest the way a screen reader would.
  await press(page,'key:forward:0');await says(/Press a key/)
  await page.keyboard.press('ArrowUp');await is('forward','↑')
  // Escape cancels without closing anything or changing the key.
  await change('reload');await page.keyboard.press('Escape');await is('reload','R')
  assert.equal(await page.evaluate(()=>document.querySelector('#game').dataset.mode),'paused')
  // Taking I from the magazine check hands it R in return.
  await change('reload');await page.keyboard.press('i');await is('magazine','R')
  await says(/I is now Reload\. Check magazine moved to R\./)
  // Side by side: mouse buttons, the wheel, Space, Tab and clearing.
  await change('jump',1);await page.mouse.wheel(0,-120);await page.waitForTimeout(120);await is('jump','Wheel up',1)
  await change('use',1);await page.mouse.click(900,400,{button:'middle'});await page.waitForTimeout(80);await is('use','Middle mouse',1)
  await change('use',1);await page.keyboard.press('Backspace');await is('use','not set',1)
  await change('deploy');await page.keyboard.press('j');await is('deploy','J')
  await change('map');await page.keyboard.press('Escape');await is('map','M')
  if(process.argv[2])await page.screenshot({path:process.argv[2],type:'jpeg',quality:92})
  // Escape goes back a page, then back to the game.
  await page.keyboard.press('Escape');await spot(page,'resume')
  await open()
  await play(page);await page.waitForFunction(()=>document.querySelector('#help').textContent.includes('Jump'))
  assert.match(await page.locator('#help').innerHTML(),/<kbd>J<\/kbd>Jump/)
  await page.keyboard.press('Space');await page.waitForTimeout(250)
  assert.notEqual(await page.evaluate(()=>document.querySelector('#game').dataset.phase),'fall')
  await page.keyboard.press('j');await phase(page,'fall')
  await pause(page);await press(page,'controls');await spot(page,'key:forward:0')
  await is('forward','↑')
  await press(page,'defaults');await page.waitForTimeout(80)
  await is('forward','W')
  assert.equal(await page.evaluate(()=>localStorage['blackpine.keys.v1']),undefined)
  assert.deepEqual(errors,[])
  console.log('Controls: rebind, trade, cancel, clear, save, prompts and reset all work on the laptop')
}finally{await browser.close();await server.close()}
