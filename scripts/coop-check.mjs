// Four real games side by side: host, join by code, drop, share a car, bring
// someone back on their feet, leave and come back.
// Usage: node scripts/coop-check.mjs [folder for screenshots] [players]
// NET=real plays over the internet instead of between tabs.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {menu,mode,press,spot,grab,play} from './menu.mjs'
const [,,folder,count=4]=process.argv,real=process.env.NET==='real'
const server=await createServer({server:{port:5396,hmr:false},logLevel:'error',cacheDir:process.env.VITE_CACHE})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
const began=Date.now(),say=text=>console.log(((Date.now()-began)/1000).toFixed(1).padStart(5),text)
try{
  const errors=[],context=await browser.newContext({viewport:{width:800,height:450}})
  await context.addInitScript(()=>{localStorage['riftline.blackpine.v1']=JSON.stringify({fullscreen:false,volume:0,quality:'fast',scale:75,limit:60})})
  const pages=await Promise.all(Array.from({length:Number(count)},async(_,i)=>{
    const page=await context.newPage()
    page.on('pageerror',e=>errors.push(i+': '+(e.stack??e.message).slice(0,500)))
    page.on('console',m=>{if(m.type()==='error')errors.push(i+': '+m.text())})
    await page.goto(server.resolvedUrls.local[0]+(process.env.PAGE??'')+(real?'':'?net=local'))
    await menu(page,90000)
    await page.evaluate(i=>game.app.setProfile({name:['Ada','Ben','Cleo','Dag'][i],look:i%2?'male':'female'}),i)
    return page
  }))
  const [host,...guests]=pages,each=fn=>Promise.all(pages.map(fn))
  const until=(page,fn,arg,timeout=9000)=>page.waitForFunction(fn,arg,{timeout})
  const shot=async(page,name,front=true)=>{if(folder){if(front){await page.bringToFront();await page.waitForTimeout(250)}await page.screenshot({path:folder+'/coop-'+name+'.jpg',type:'jpeg',quality:90})}}
  say('Ready')
  await press(host,'host');await until(host,()=>game.session.code,null,20000)
  const code=await host.evaluate(()=>game.session.code)
  await Promise.all(guests.map(async page=>{
    await press(page,'join');await spot(page,'code');await page.keyboard.type(code)
    await press(page,'enter');await until(page,()=>game.session.state==='lobby',null,25000)
  }))
  await until(host,n=>game.session.players.length===n,pages.length)
  // Numbers go by who joined first.
  const ids=new Map(await each(async page=>[page,await page.evaluate(()=>game.session.me)]))
  pages.sort((a,b)=>ids.get(a)-ids.get(b));guests.sort((a,b)=>ids.get(a)-ids.get(b))
  await Promise.all(guests.map(page=>press(page,'ready')))
  await until(host,()=>game.session.players.every(p=>p.host||p.ready))
  say('Everyone in the lobby of '+code);await shot(host,'lobby')
  await press(host,'start');await each(page=>mode(page,'play'))
  await each(page=>until(page,n=>game.team.views.filter(v=>v.phase==='cabin').length===n-1,pages.length))
  for(const worldMode of await each(page=>page.evaluate(()=>game.world.state.worldMode)))assert.equal(worldMode,'survival')
  const cabin=await each(page=>page.evaluate(()=>[game.world.state.x,game.world.state.z]))
  for(let i=1;i<cabin.length;i++)assert.ok(Math.hypot(cabin[i][0]-cabin[0][0],cabin[i][1]-cabin[0][1])<4,'Everyone rides in one helicopter')
  say('In the helicopter together');await host.waitForTimeout(900);await shot(guests.at(-1),'cabin')
  // Everybody jumps for real. The rest of the way down is cut short.
  await each(page=>page.evaluate(()=>game.world.state.press('Space')))
  await each(page=>until(page,n=>game.team.views.filter(v=>v.phase==='fall').length===n-1,pages.length))
  await each((page,i)=>page.evaluate(i=>{
    const s=game.world.state,c=s.fleet.cars[0],a=i*Math.PI/2+.6
    Object.assign(s,{phase:'ground',x:c.x+Math.sin(a)*2.6,z:c.z+Math.cos(a)*3.2,vx:0,vy:0,vz:0,yaw:a,pitch:-.05,altitude:0,landAge:9,phaseTime:5,open:0})
    s.y=game.world.land.height(s.x,s.z)+1.68
    if(game.session.role==='host')s.infected.actors.forEach(q=>{q.alive=false;q.dormant=true})
  },i))
  await each(page=>until(page,n=>game.team.views.filter(v=>v.phase==='ground').length===n-1,pages.length))
  await host.waitForTimeout(500)
  // What one computer says and what the next one shows.
  const worst=async()=>{
    const own=await each(page=>page.evaluate(()=>{const {x,y,z}=game.world.state;return [x,y,z]}))
    const seen=await each(page=>page.evaluate(()=>game.team.views.map(v=>[v.id,v.x,v.y,v.z])))
    return seen.flatMap((list,i)=>list.map(([id,...at])=>[Math.hypot(...at.map((v,k)=>v-own[id][k])),i+' sees '+id+' at '+at.map(v=>v.toFixed(2))+' instead of '+own[id].map(v=>v.toFixed(2))])).sort((a,b)=>b[0]-a[0])[0]
  }
  let gap=await worst()
  for(let i=0;i<8&&gap[0]>.3;i++){await host.waitForTimeout(300);gap=await worst()}
  assert.ok(gap[0]<.3,gap[1])
  say('On the ground, all in the right places');await shot(host,'ground')
  // One car for everyone, the host at the wheel.
  for(const [i,page] of pages.entries()){
    await page.evaluate(()=>{const s=game.world.state,c=s.fleet.cars[0];Object.assign(s,{x:c.x+Math.cos(c.yaw??0)*-1.7,z:c.z+Math.sin(c.yaw??0)*1.7});s.y=game.world.land.height(s.x,s.z)+1.68;s.press('KeyE')})
    await until(page,i=>game.world.state.vehicle&&game.world.state.seat===i,i)
  }
  await each(page=>until(page,n=>game.world.state.fleet.cars[0].crew.filter(id=>id!==null).length===n,pages.length))
  say('All in one car, seats '+await host.evaluate(()=>game.world.state.fleet.cars[0].crew.join(' ')))
  await until(host,n=>{
    const c=game.world.state.fleet.cars[0],records=game.team.members()
    return records.length===n-1&&records.every(([,kit])=>{
      const d=Math.hypot(kit.player.x-c.x,kit.player.z-c.z)
      return d>1.3&&d<3.1
    })
  },pages.length)
  say('Returning passengers have clear ground beside the parked car')
  const from=await each(page=>page.evaluate(()=>{const s=game.world.state;return [s.x,s.z]}))
  await host.evaluate(()=>game.world.state.press('KeyW'))
  await until(host,([x,z])=>{
    const car=game.world.state.vehicle
    return car?.running&&Math.hypot(car.x-x,car.z-z)>5
  },from[0],15000)
  await Promise.all([...folder?pages.map((page,i)=>page.screenshot({path:folder+'/coop-seat'+i+'.jpg',type:'jpeg',quality:90})):[]])
  await host.evaluate(()=>{game.world.state.keys.delete('KeyW');game.world.state.press('Space')})
  await until(host,()=>Math.abs(game.world.state.vehicle.speed)<.05)
  const stop=await host.evaluate(()=>{
    const s=game.world.state
    s.keys.delete('Space')
    return [s.vehicle.x,s.vehicle.z]
  })
  await Promise.all(guests.map(page=>until(page,([x,z])=>{
    const car=game.world.state.vehicle
    return car&&Math.hypot(car.x-x,car.z-z)<.5&&Math.abs(car.speed)<.1
  },stop)))
  const to=await each(page=>page.evaluate(()=>{const s=game.world.state,c=s.fleet.cars[0];return [s.x,s.z,c.x,c.z]}))
  to.forEach((p,i)=>assert.ok(Math.hypot(p[0]-from[i][0],p[1]-from[i][1])>4,'Seat '+i+' moved with the car'))
  to.forEach((p,i)=>assert.ok(Math.hypot(p[2]-to[0][2],p[3]-to[0][3])<.5,'Computer '+i+' has the car in the same place'))
  say('Drove '+Math.hypot(to[0][0]-from[0][0],to[0][1]-from[0][1]).toFixed(0)+' m together')
  await each(page=>page.evaluate(()=>game.world.state.press('KeyE')))
  await each(page=>until(page,()=>!game.world.state.vehicle))
  // The last one is brought down and the first one helps.
  const hurt=pages.length-1
  await pages[hurt].evaluate(()=>{const s=game.world.state;s.x+=6;s.y=game.world.land.height(s.x,s.z)+1.68;s.health=0;s.collapse('infected')})
  await until(host,id=>game.team.views.find(v=>v.id===id)?.down,hurt)
  if(await host.evaluate(()=>document.querySelector('#game').dataset.mode)==='paused')await press(host,'resume')
  await host.evaluate(id=>{const s=game.world.state,v=game.team.views.find(v=>v.id===id);Object.assign(s,{x:v.x-1,z:v.z,yaw:-Math.PI/2,pitch:-.5});s.y=game.world.land.height(s.x,s.z)+1.68;s.press('KeyE')},hurt)
  await host.waitForTimeout(1500);await shot(host,'helping',false);await shot(pages[hurt],'down',false)
  await until(pages[hurt],()=>!game.world.state.down&&game.world.state.health>0,null,12000)
  await host.evaluate(()=>game.world.state.keys.delete('KeyE'))
  say('Brought back on their feet')
  if(pages.length===4){
    // A foundation costs four finished planks, one from each player.
    await each((page,i)=>page.evaluate(i=>{
      const s=game.world.state
      const x=99+i,z=317.4
      s.clear()
      Object.assign(s,{x,z,y:s.land.height(x,z)+1.68,grounded:true,phase:'ground',yaw:0,pitch:-.31})
      s.bag.set('wood',1)
    },i))
    await until(host,()=>game.team.views.every(v=>v.z>315))
    await guests[0].evaluate(async()=>{
      const {piece}=await import('/src/wild/build-grid.js')
      const s=game.world.state
      if(!s.build.place(piece('foundation',33,39,104)))throw Error(s.message)
    })
    await each(page=>until(page,()=>game.world.state.build.size===1))
    await each(page=>page.evaluate(()=>{
      const s=game.world.state
      if(!s.build.feed(s.build.pieces.values().next().value))throw Error(s.message)
    }))
    await each(page=>until(page,()=>{
      const s=game.world.state,p=s.build.pieces.values().next().value
      return p?.built&&p.paid.wood===4&&!s.logs&&!s.bag.count('wood')
    }))
    say('All four contributed to one foundation')
    // Five rounds each, in a different mix of calibers for each player.
    await each((page,i)=>page.evaluate(i=>{
      const {bag}=game.world.state
      bag.set('hardware',i+2);bag.set('ammo308',i+1);bag.set('ammo762',4-i)
    },i))
    await until(host,()=>game.team.members().filter(([,data])=>data.player.pack.hardware||data.bag.some(c=>c?.id==='hardware')).length===3)
    await host.evaluate(async()=>{
      const {checkpoint}=await import('/src/wild/run-save.js')
      if(!checkpoint(game.world.state))throw Error('Failed host checkpoint')
      game.app.act.again()
    })
    await each(page=>mode(page,'menu'))
    await Promise.all(guests.map(page=>press(page,'ready')))
    await until(host,()=>game.session.players.every(p=>p.host||p.ready))
    await press(host,'continueSquad');await each(page=>mode(page,'play'))
    await each((page,i)=>until(page,i=>{
      const s=game.world.state
      return s.phase==='ground'&&s.worldMode==='survival'&&s.build.pieces.values().next().value?.built&&
        s.bag.count('hardware')===i+2&&s.reserveFor('scout')===i+1&&s.reserveFor('ak')===4-i
    },i))
    say('Squad checkpoint restored the shared foundation and each player’s separate caliber reserves')
    // Go through main.js and browser events too. A use that opens a locker
    // must leave it open after the rest of the key handler runs.
    await host.bringToFront()
    if(await host.evaluate(()=>document.querySelector('#game').dataset.mode)==='paused')await play(host,'resume')
    else await grab(host)
    await host.keyboard.press('v')
    await until(host,()=>game.world.state.build.book.open&&game.world.state.mapProgress>.97)
    await Promise.all(guests.map(p=>until(p,()=>game.team.views.some(v=>v.plans&&v.mapProgress>.8))))
    await host.keyboard.press('y')
    await until(host,()=>game.world.state.build.tier===2)
    await host.mouse.down();await host.mouse.up()
    await host.waitForSelector('#construction:visible',{timeout:7500})
    await until(host,()=>document.querySelector('#construction').textContent.includes('Framed timber'))
    await host.mouse.down({button:'right'});await host.mouse.up({button:'right'})
    await until(host,()=>!game.world.state.build.active&&game.world.state.build.size===1)
    await host.evaluate(()=>{
      const s=game.world.state,car=s.fleet.cars.find(c=>c.kind==='pickup')
      const x=car.x+Math.sin(car.yaw)*3.55,z=car.z+Math.cos(car.yaw)*3.55
      Object.assign(s,{x,z,y:s.land.height(x,z)+1.68,grounded:true,yaw:car.yaw,pitch:-.37,vx:0,vz:0,vy:0})
    })
    await until(host,()=>game.world.state.harvest.cargo()?.name==='Fjord bed')
    await host.keyboard.press('e')
    await until(host,()=>{const s=game.world.state;return s.packOpen&&s.packProgress>.97&&s.locker()?.store.size===25})
    await host.keyboard.press('e')
    await until(host,()=>!game.world.state.packOpen)
    say('Squad saw the host unfold plans. Keyboard and mouse selected framed timber, cancelled placement and opened the 25-cell locker')
    await until(host,()=>game.world.state.packProgress===0)
    for(const kind of ['stick','stick','rock']){
      const id=await host.evaluate(kind=>{
        const s=game.world.state,h=s.harvest
        for(const p of h.forage.nearby(-107,11,16)){
          if(p.kind!==kind||h.gathered.has(p.id))continue
          const x=p.x,z=p.z+1.3,feet=s.land.height(x,z),test={x,z}
          s.space.slide(test,feet)
          if(Math.hypot(test.x-x,test.z-z)>.03)continue
          Object.assign(s,{x,z,y:feet+1.68,yaw:0,pitch:Math.atan2(p.y-feet-1.61,1.3),vx:0,vy:0,vz:0})
          if(h.prompt().includes('Take '+kind))return p.id
        }
        throw Error('Missing forage '+kind)
      },kind)
      await host.keyboard.press('e')
      await each(page=>until(page,id=>game.world.state.harvest.gathered.has(id),id))
    }
    await host.keyboard.press('k')
    await until(host,()=>game.world.state.crafting.open&&game.world.state.mapProgress>.97)
    await Promise.all(guests.map(p=>until(p,()=>game.team.views.some(v=>v.crafting&&v.mapProgress>.8))))
    await host.keyboard.press('Enter')
    await until(host,()=>game.world.state.crafting.recipe==='axe')
    await host.keyboard.press('Enter')
    await until(host,()=>game.world.state.axe==='axe'&&!game.world.state.mapProgress)
    await Promise.all(guests.map(p=>until(p,()=>game.team.crew[0].axe==='axe')))
    await host.keyboard.press('4')
    await each(page=>until(page,()=>!game.team.crew[0].axe))
    say('Three foraged sites depleted for all four players, and the crafted axe and knife switch reached each guest')
    // Exercise the other direction. The guest's kit must reach the host
    // in time for the very first chop. Give this player the ingredients
    // directly since the host already tested picking them up by hand.
    const cutter=guests[0]
    const tree=await cutter.evaluate(()=>{
      const s=game.world.state,t=s.forest.trunks.find(t=>Math.hypot(t.x+106.69,t.z-11.14)<.1)
      if(!t)throw Error('Missing test pine')
      const x=t.x+t.r+.8,z=t.z
      Object.assign(s,{x,z,y:s.land.height(x,z)+1.68,yaw:Math.PI/2,pitch:-.11,grounded:true,vx:0,vy:0,vz:0})
      s.bag.add('stick',2);s.bag.add('rock',1)
      s.press('KeyK')
      return t.treeId
    })
    await until(cutter,()=>game.world.state.crafting.open&&game.world.state.mapProgress>.97)
    await cutter.evaluate(()=>{const s=game.world.state;s.press('Enter');s.press('Enter')})
    await until(cutter,()=>game.world.state.axe==='axe'&&!game.world.state.mapProgress)
    await cutter.evaluate(()=>game.world.state.trigger=true)
    await each(page=>until(page,id=>{
      const s=game.world.state,t=s.forest.trunks[id]
      return s.harvest.felled.has(t)&&s.harvest.logs.size>=2&&!s.space.near(t.x,t.z)?.includes(t)
    },tree))
    await cutter.evaluate(()=>game.world.state.trigger=false)
    say('Guest swung the crafted axe and all four worlds replaced the pine and collider with a stump and logs')
    const log=await cutter.evaluate(()=>{
      const s=game.world.state,p=s.harvest.logs.values().next().value
      Object.assign(s,{x:p.x,z:p.z+1.2,y:s.land.height(p.x,p.z+1.2)+1.68,yaw:0,pitch:-.84,vx:0,vy:0,vz:0})
      return p.id
    })
    await until(host,id=>{
      const p=game.world.state.harvest.logs.get(id),v=game.team.crew[1].latest
      return Math.hypot(v.x-p.x,v.z-p.z)<3
    },log)
    await cutter.evaluate(id=>game.team.harvest('take',id,0),log)
    await until(cutter,()=>game.world.state.logs===1)
    const jeep=await cutter.evaluate(()=>{
      const s=game.world.state,c=s.fleet.cars.find(c=>c.kind==='jeep'&&Math.abs(c.speed)<.2)
      const x=c.x+Math.sin(c.yaw)*2.85,z=c.z+Math.cos(c.yaw)*2.85
      Object.assign(s,{x,z,y:s.land.height(x,z)+1.68,yaw:c.yaw,pitch:-.37,grounded:true,vx:0,vy:0,vz:0})
      return c.index
    })
    await until(host,i=>{
      const c=game.world.state.fleet.cars[i],v=game.team.crew[1].latest
      return Math.hypot(v.x-c.x,v.z-c.z)<4
    },jeep)
    await cutter.evaluate(()=>game.world.state.harvest.use())
    await each(page=>until(page,i=>{
      const box=game.world.state.fleet.cars[i].cargo.stash.store
      return box.count('log')===1&&!box.count('wood')
    },jeep))
    await cutter.evaluate(()=>game.world.state.harvest.use())
    await until(cutter,()=>game.world.state.locker()?.store.count('log')===1)
    await cutter.evaluate(()=>{
      const s=game.world.state
      if(!s.harvest.shoulder('stash',0))throw Error('Cannot unload log')
      s.press('KeyK')
    })
    await until(cutter,()=>game.world.state.mapProgress>.97&&game.world.state.crafting.choice==='wood')
    await cutter.evaluate(()=>{const s=game.world.state;s.press('Enter');s.press('Enter')})
    await until(cutter,()=>{const s=game.world.state;return s.pack.wood===2&&!s.logs&&s.axe==='axe'})
    await each(page=>until(page,i=>!game.world.state.fleet.cars[i].cargo.stash.store.count('log'),jeep))
    await cutter.evaluate(()=>game.world.state.press('KeyK'))
    say('All four saw one raw log loaded into a Jeep and removed. The guest split it into two planks and kept the axe')
  }
  if(pages.length===4){
    // A guest shoots a rabbit in a clearing. Briefly delay its first
    // threat scan so all four clients get the same initial sight picture.
    const hunter=guests[1]
    await hunter.evaluate(()=>{
      const s=game.world.state
      Object.assign(s,{x:21,z:12.2,y:s.land.height(21,12.2)+1.68,grounded:true,vx:0,vy:0,vz:0,yaw:0,lean:0})
      s.pitch=Math.atan2(s.land.height(21,10)+.111-s.y,2.2)
      s.receive({id:'scout',count:0});s.draw=1
      s.press('KeyR');s.keys.delete('KeyR')
    })
    await until(host,()=>game.team.crew[2].weapon==='scout')
    await until(hunter,()=>game.world.state.ammo.scout===3)
    assert.equal(await hunter.evaluate(()=>game.world.state.reserveFor('ak')),2,'Scout reload left the AK rounds alone')
    const id=await host.evaluate(()=>{
      const s=game.world.state,a=s.wildlife.actors.find(a=>!a.deer&&a.alive)
      Object.assign(a,{x:21,z:10,y:s.land.height(21,10),yaw:0,alert:0,walk:0,pause:12,speed:0,thinking:12})
      return a.id
    })
    await until(hunter,id=>Math.abs(game.world.state.wildlife.actors[id].x-21)<.01,id)
    await hunter.waitForTimeout(380)
    await hunter.evaluate(()=>game.world.state.tap=true)
    await each(page=>until(page,id=>{const a=game.world.state.wildlife.actors[id];return !a.alive&&a.wound&&a.deadFor>.82},id))
    await hunter.evaluate(()=>{
      const s=game.world.state
      s.z=11.05;s.y=s.land.height(s.x,s.z)+1.68
      s.pitch=-.979
    })
    await hunter.waitForTimeout(420)
    await hunter.evaluate(()=>game.world.state.press('KeyE'))
    await until(host,()=>game.team.crew[2].skinTime>.1)
    await each(page=>until(page,id=>game.world.state.wildlife.actors[id].taken,id))
    await until(hunter,()=>game.world.state.pack.rabbit===1)
    assert.deepEqual(await each(page=>page.evaluate(()=>game.world.state.pack.rabbit||0)),[0,0,1,0])
    say('Guest shot and skinned a rabbit. All four saw the fall, wound and harvest. Only the hunter received meat')
  }
  // Someone goes, and the others hear of it. Then the host closes it for all.
  if(pages.length>2){
    await guests.at(-1).evaluate(()=>game.app.act.leave());await mode(guests.at(-1),'menu')
    await until(host,n=>game.team.views.length===n-2,pages.length)
    say('One left, the rest play on')
  }
  await host.evaluate(()=>game.app.act.leave());await mode(host,'menu')
  await mode(guests[0],'menu',12000);await guests[0].waitForTimeout(900);await shot(guests[0],'closed')
  assert.deepEqual(errors,[]);say('PASS · '+pages.length+' players')
}catch(e){
  console.log('FAIL',e.stack.slice(0,900))
  if(folder)await Promise.all(browser.contexts()[0].pages().map((p,i)=>p.screenshot({path:folder+'/coop-fail'+i+'.jpg',type:'jpeg'}).catch(()=>{})))
  process.exitCode=1
}finally{await browser.close();await server.close()}
