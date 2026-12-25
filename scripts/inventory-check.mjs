// Opens the inventory in the real game and handles things with the mouse.
// Usage: node scripts/inventory-check.mjs [folder for screenshots]
import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {menu,play} from './menu.mjs'
import {backpacks,goods} from '../src/wild/inventory.js'
const server=await createServer({server:{port:5398,hmr:false},logLevel:'error',cacheDir:process.env.VITE_CACHE})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1600,height:900}}),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addInitScript(()=>{localStorage['riftline.blackpine.v1']=JSON.stringify({fullscreen:false,volume:0})})
  await page.goto(server.resolvedUrls.local[0]+(process.env.PAGE??''))
  await menu(page).catch(e=>{throw Error(e.message+': '+errors.join('\n'))})
  await page.evaluate(()=>{window.world=game.world})
  await play(page);await page.waitForTimeout(900)
  await page.evaluate(()=>{
    const s=world.state,x=6,z=-2
    Object.assign(s,{phase:'ground',grounded:true,x,z,y:s.land.height(x,z)+1.68,yaw:.6,pitch:-.1,vy:0,altitude:0,warning:false,health:60,hunger:50,hydration:50})
    s.infected.actors.forEach(a=>{a.alive=false})
    for(const [id,count] of [['ak',22],['usp',9],['med',2],['food',3],['water',3],['ammo45',46],['wood',3]])s.receive({id,count})
  })
  const bag=()=>page.evaluate(()=>world.state.bag.save())
  const shot=name=>process.argv[2]?page.screenshot({path:process.argv[2]+'/'+name+'.jpg',type:'jpeg',quality:92}):null
  // Move the hand the way a mouse would, by relative travel.
  async function reach(area,i){
    const place=()=>page.evaluate(([area,i])=>{
      const p=world.gear.plan.places.find(p=>p.area===area&&p.i===i),q=world.kit.project(p.x,p.y),c=world.kit.cursor
      return [(q.x-c.x)*innerWidth/2,-(q.y-c.y)*innerHeight/2]
    },[area,i])
    for(let k=0;k<3;k++){
      const [dx,dy]=await place()
      await page.evaluate(([dx,dy])=>{
        for(let j=0;j<4;j++)document.dispatchEvent(new MouseEvent('mousemove',{movementX:dx/4,movementY:dy/4}))
      },[dx,dy])
    }
    await page.waitForTimeout(160)
    assert.deepEqual(await page.evaluate(()=>[world.gear.hover?.area,world.gear.hover?.i]),[area,i])
  }
  const mouse=(type,button=0,shiftKey=false)=>page.evaluate(([type,button,shiftKey])=>document.dispatchEvent(new MouseEvent(type,{button,shiftKey})),[type,button,shiftKey])
  const click=async(button=0,shift=false)=>{await mouse('mousedown',button,shift);await mouse('mouseup',button,shift);await page.waitForTimeout(60)}
  async function choose(name){
    await click(2)
    const list=await page.evaluate(()=>world.gear.offer?.list.map(l=>l[0]))
    const n=list?.indexOf(name)
    assert.ok(n>=0,name+' is not among '+list)
    await page.evaluate(n=>{
      const o=world.gear.offer,q=world.kit.project(o.x+.05,o.y-.025-.0195*(n+.5),.05),c=world.kit.cursor
      document.dispatchEvent(new MouseEvent('mousemove',{movementX:(q.x-c.x)*innerWidth/2,movementY:-(q.y-c.y)*innerHeight/2}))
    },n)
    await page.waitForTimeout(140)
    assert.equal(await page.evaluate(()=>world.gear.offer.line),n)
    if(name==='Eat')await shot('choices')
    await click();
  }
  const yaw=()=>page.evaluate(()=>world.state.yaw)
  await page.waitForTimeout(400)
  const before=await yaw()
  await page.keyboard.press('Tab')
  await page.waitForFunction(()=>world.state.packProgress===1)
  await page.waitForTimeout(350);await shot('pockets')
  assert.ok(await page.locator('#vitals').isVisible())
  const words=await page.locator('#pack').textContent()
  assert.match(words,/Primary: AK-47 22 loaded, takes 7\.62×39mm.*Pistol: .*9 loaded, takes \.45 ACP.*Knife: M9 Field Knife/)
  assert.match(words,/Ammunition: \.45 ACP 46,.*7\.62×39mm 0,/)
  // Click to pick up, click to put down.
  await reach('bag',1);await click()
  assert.equal(await page.evaluate(()=>world.gear.held.id),'food')
  await reach('bag',9);await shot('holding');await click()
  assert.deepEqual((await bag())[9],{id:'food',count:3})
  assert.equal(await yaw(),before,'The view must not turn while the hands are in the pack')
  // Right click, then a choice.
  await reach('bag',9);await choose('Eat')
  assert.deepEqual((await bag())[9],{id:'food',count:2})
  assert.ok(await page.evaluate(()=>world.state.hunger)>95)
  await reach('bag',9);await choose('Drop one')
  assert.deepEqual(await page.evaluate(()=>world.state.supplies.dropped.map(p=>p.item)),[{id:'food',count:1}])
  await reach('bag',3);await choose('Split in half')
  await reach('bag',8);await click()
  assert.deepEqual([(await bag())[3].count,(await bag())[8].count],[18,18])
  // Drag from one place to another.
  await reach('bag',8);await mouse('mousedown');await reach('bag',4);await mouse('mouseup')
  assert.deepEqual((await bag())[4],{id:'ammo45',count:28});assert.equal((await bag())[8],null)
  await reach('sort','bag');await click()
  assert.deepEqual((await bag()).filter(Boolean).map(c=>[c.id,c.count]),[['med',2],['food',1],['water',3],['wood',3],['ammo45',36],['ammo45',10]])
  assert.equal((await bag())[6],null)
  // Tab closes it and the view turns again.
  await page.keyboard.press('Tab')
  await page.waitForFunction(()=>world.state.packProgress===0)
  await page.evaluate(()=>document.dispatchEvent(new MouseEvent('mousemove',{movementX:40})))
  assert.notEqual(await yaw(),before)
  // A backpack from the ground, then a base with storage.
  // Fill the ruck with single items and full stacks, without overflow cells.
  const cells=Object.entries(goods).filter(([id])=>id!=='ammo').flatMap(([id,{stack}])=>
    (stack>1?[1,stack]:[1]).map(count=>({id,count}))).slice(0,backpacks.ruck.cells)
  await page.evaluate(cells=>{
    const s=world.state
    for(const id of ['stick','rock','axe','hatchet'])s.receive({id})
    s.receive({id:'ruck',cells})
    s.receive({id:'mp5',count:20})
  },cells)
  await page.keyboard.press('Tab');await page.waitForTimeout(330);await shot('opening')
  await page.waitForFunction(()=>world.state.packProgress===1);await page.waitForTimeout(500);await shot('ruck')
  assert.equal(await page.evaluate(()=>world.gear.hover?.key??null),null,'The resting hand should leave items clear')
  await reach('bag',6);await shot('stick')
  assert.equal(await page.evaluate(()=>world.gear.at(world.gear.hover)?.id),'stick')
  await reach('gun',0);await click();await reach('gun',1);await click()
  assert.deepEqual(await page.evaluate(()=>world.state.slots.slice(0,2)),['mp5','ak'])
  await page.keyboard.press('Tab');await page.waitForFunction(()=>world.state.packProgress===0)
  await page.evaluate(()=>{
    const s=world.state,b=s.shelters.buildings[0]
    Object.assign(s,{x:b.x,z:b.z,y:s.space.roof(b.x,b.z,b.y+2,s.land.height(b.x,b.z))+1.68})
  })
  await page.waitForTimeout(300)
  await page.evaluate(()=>world.state.claim())
  await page.keyboard.press('Tab');await page.waitForFunction(()=>world.state.packProgress===1)
  await page.waitForTimeout(500)
  await reach('bag',0);await click(0,true)
  const stored=()=>page.evaluate(()=>world.state.home().stash.cells.filter(Boolean))
  assert.equal((await stored()).length,1)
  await reach('gun',1);await choose('Store');await page.waitForTimeout(400);await shot('storage')
  assert.equal(await page.evaluate(()=>world.state.home().stash.slots[1].id),'ak')
  await reach('stash',0);await choose('Take')
  assert.equal((await stored()).length,0)
  await reach('worn',0);await choose('Take off and drop');await page.waitForTimeout(500);await shot('dropped')
  assert.equal(await page.evaluate(()=>world.state.worn),null)
  // Holding Tab for a look closes it on release.
  await page.keyboard.press('Tab');await page.waitForFunction(()=>world.state.packProgress===0)
  await page.keyboard.down('Tab');await page.waitForTimeout(700)
  assert.ok(await page.evaluate(()=>world.state.packOpen))
  await page.keyboard.up('Tab');assert.equal(await page.evaluate(()=>world.state.packOpen),false)
  assert.deepEqual(errors,[])
  console.log('Inventory: open, move, eat, drop, split, drag, sort, backpack, storage and closing all work')
}finally{await browser.close();await server.close()}
