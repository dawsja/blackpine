// Finds its way around the laptop for the other scripts, with the real mouse.
// It works on the dev server and on the finished file alike.
const say=(name,value)=>[([name,value])=>document.querySelector('#game').dataset[name]===value,[name,value]]
export const mode=(page,name,timeout=60000)=>page.waitForFunction(...say('mode',name),{timeout})
export const phase=(page,name,timeout=26000)=>page.waitForFunction(...say('phase',name),{timeout})
// The main menu, or the reason why it never came.
export async function menu(page,timeout=60000){
  await Promise.race([mode(page,'menu',timeout),
    page.waitForFunction(()=>document.querySelector('#stage').textContent.startsWith('Unable'),null,{timeout}).then(()=>{throw Error('The game did not start')})])
}
// Where a control is in the window, once the laptop is up and at rest.
export async function spot(page,id,timeout=15000){
  const found=await page.waitForFunction(id=>document.querySelector('.laptop-mirror')?.spot?.(id),id,{timeout})
  return found.jsonValue()
}
export async function press(page,id,options){
  const {x,y}=await spot(page,id)
  await page.mouse.move(x,y);await page.waitForTimeout(60)
  await page.mouse.click(x,y,options)
}
// The same control as a screen reader gets it: its words, its value.
export const widget=(page,id)=>page.locator('.laptop-mirror [data-widget="'+id+'"]')
export async function choose(page,id,value){
  await widget(page,id).evaluate((el,value)=>{
    if(el.type==='checkbox')el.checked=value;else el.value=value
    el.dispatchEvent(new Event(el.type==='range'?'input':'change'))
  },value)
}
// Into the game, mouse captured. Asked again if the browser was not ready to
// give the mouse up, which it refuses for a second after Escape.
export async function play(page,id='solo'){
  await press(page,id);await mode(page,'play');await grab(page)
}
export async function grab(page){
  for(let i=0;i<10;i++){
    if(await page.evaluate(()=>!!document.pointerLockElement))return
    await page.waitForTimeout(300)
    if(await page.locator('#grab').isVisible())await page.mouse.click(40,40)
  }
  throw Error('The mouse was never captured')
}
export async function pause(page,key='p'){
  await page.keyboard.press(key);await mode(page,'paused');await spot(page,'resume')
}
