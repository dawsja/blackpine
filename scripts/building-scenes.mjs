// Deterministic live-game fixture. Run from the project root with Node.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {createServer as freePort} from 'node:net'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const listener=freePort()
await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve))
const port=listener.address().port
await new Promise(resolve=>listener.close(resolve))
const server=await createServer({server:{host:'127.0.0.1',port,strictPort:true,hmr:false},logLevel:'error',
  plugins:[{name:'building-scenes',configureServer(v){
    v.middlewares.use('/qa.html',(_,res)=>{
      res.setHeader('Content-Type','text/html')
      res.end(readFileSync('index.html','utf8').replace('/src/wild/main.js','/src/wild/style.css?import'))
    })
  }}]})
let browser
try{
  await server.listen()
  console.log('Building QA on dedicated port',port)
  browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
  const page=await browser.newPage({viewport:{width:1440,height:810}})
  const errors=[]
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    if(m.type()!=='debug')console.log(m.text().slice(0,500))
  })
  await page.goto(server.resolvedUrls.local[0]+'qa.html')
  await page.evaluate(async()=>{
    const {createWorld}=await import('/src/wild/world.js')
    const {builderPanel,builderHint}=await import('/src/wild/build-hud.js')
    const {createControls}=await import('/src/wild/bindings.js')
    const {piece,obstruction,terrain}=await import('/src/wild/build-grid.js')
    const {planOrder}=await import('/src/wild/build-plans.js')
    const w=await createWorld(document.querySelector('#game'),{quality:'high',scale:100,motion:.85,lens:true,fov:69})
    const s=w.state,b=s.build,c=createControls(),hud=document.querySelector('#hud'),panel=builderPanel(hud)
    document.querySelector('#status').hidden=true
    s.weatherSeed=7;s.time=21;s.openPack=()=>s.press('Tab')
    for(const a of s.infected.actors){a.alive=false;a.deadFor=60}
    // Keep the spawn director from reintroducing roaming infected while
    // the fixture jumps between the trees, the truck and the build site.
    s.infected.step=()=>{}
    const check=(v,m)=>{if(!v)throw Error(m+' / '+s.message);console.log('PASS',m)}
    const draw=(dt=1/60)=>{
      w.draw(dt)
      hud.hidden=s.mapProgress>0
      panel(s,!hud.hidden)
      document.querySelector('#help').innerHTML=builderHint(s)||s.harvest.prompt()
    }
    const loc=(x,z,yaw=0,pitch=-.1,feet=s.land.height(x,z))=>{
      Object.assign(s,{x,z,y:feet+1.68,yaw,pitch,phase:'ground',grounded:true,draw:1,landAge:12,
        vx:0,vy:0,vz:0,aim:0,crouch:0,roll:0,lean:0,fireAge:9,move:0,swimming:false})
      s.snapRender();draw()
    }
    const tick=sec=>{s.step(sec);draw(sec)}
    const tap=code=>c.tap(s,code)
    Object.assign(window,{w,s,b,c,loc,draw,check,tick,tap,piece,obstruction,terrain,planOrder})
    hud.hidden=false
    loc(-46,24)
    console.log('Timber',s.forest.trunks.length,'loot',s.supplies.items.length,'vehicles',s.fleet.cars.length)
    const tree=s.forest.trunks.find(t=>t.y>3&&t.h>11&&t.r>.19&&Math.hypot(t.x+29,t.z-21)<80&&
      !s.space.near(t.x,t.z+1.1)?.some(o=>o!==t&&Math.hypot(o.x-t.x,o.z-t.z-1.1)<(o.r||.1)+.32))
    console.log('tree',tree?.treeId,tree?.x,tree?.z)
    loc(tree.x,tree.z+1.22,0,-.13)
    const hit=s.ballistics(s,w.camera.getWorldDirection(w.camera.position.clone()))
    console.log('hit',hit?.surface,hit?.distance,hit?.instanceId)
    for(let n=0;n<4;n++){tap('Mouse0');tick(.56)}
    check(!s.harvest.chops.size&&!s.harvest.logs.size&&!s.pack.wood,'knife cannot cut trees or generate boards')
    window.pine=tree
    const h=s.harvest
    const spots=h.forage.nearby(tree.x,tree.z,18).sort((a,b)=>
      Math.hypot(a.x-tree.x,a.z-tree.z)-Math.hypot(b.x-tree.x,b.z-tree.z))
    console.log('Nearby forage',spots.length)
    window.findPart=kind=>{
      for(const p of spots){
        if(p.kind!==kind||h.gathered.has(p.id))continue
        for(let i=0;i<8;i++){
          const yaw=i*Math.PI/4,x=p.x+1.48*Math.sin(yaw),z=p.z+1.48*Math.cos(yaw)
          const height=s.land.height(x,z),point={x,z}
          s.space.slide(point,height)
          if(Math.hypot(point.x-x,point.z-z)>.04)continue
          loc(x,z,yaw,Math.atan2(p.y-height-1.6,1.48))
          if(h.prompt().includes('Take '+kind))return p
        }
      }
      throw Error('Could not find '+kind)
    }
    window.first=findPart('stick')
  })
  await shot('stick')
  await page.evaluate(()=>{
    tap('KeyE')
    check(s.harvest.gathered.has(first.id)&&s.bag.count('stick')===1,'gather stick from ground')
    tap('KeyK');tick(.85);tap('Enter');tap('Enter')
    check(s.crafting.open&&s.crafting.progress===null&&!s.axe&&s.bag.count('stick')===1,'missing materials spend nothing')
  })
  await shot('craft-missing')
  await page.evaluate(()=>{
    tap('KeyK');tick(.55)
    findPart('stick');tap('KeyE');findPart('rock')
  })
  await shot('rock')
  await page.evaluate(()=>{
    tap('KeyE');loc(pine.x+7,pine.z-2,-1.37,-.12)
    tap('KeyK');tick(.85)
    check(s.crafting.open&&!s.crafting.recipe&&!s.axe&&s.pack.stick===2&&s.pack.rock===1,'opening the grid preserves the ingredients')
  })
  await shot('craft-grid')
  await page.evaluate(()=>{
    tap('Mouse0')
    check(s.crafting.recipe==='axe'&&s.crafting.progress===null,'select the axe drawing')
  })
  await shot('craft')
  await page.evaluate(()=>{
    const a=s.crafting.areas.find(a=>a.craft)
    s.crafting.point(a.x+a.w-72,a.y+a.h/2)
    tap('Mouse0');tick(1.06)
    check(s.crafting.progress>.5&&s.pack.stick===2&&s.pack.rock===1,'crafting is in progress')
  })
  await shot('craft-work')
  await page.evaluate(()=>{
    tap('Mouse2');tick(.6)
    check(!s.mapProgress&&!s.axe&&s.pack.stick===2&&s.pack.rock===1,'closing the guide cancels without spending')
    tap('KeyK');tick(.84);tap('Enter');tap('Enter');tick(2.62)
    check(s.axe==='axe'&&s.bag.count('axe')===1&&!s.pack.stick&&!s.pack.rock,'craft and draw stone axe')
    loc(pine.x,pine.z+1.22,0,-.13)
    tap('Digit4');tick(.58);tap('Mouse0');tick(.56)
    check(!s.axe&&!s.harvest.chops.size,'knife still cannot cut with axe in pack')
    tap('KeyK');tick(.84)
    check(!s.axe&&s.crafting.open&&!s.crafting.recipe,'K still opens the recipe grid with an axe in the pack')
    tap('Enter');tap('Enter');tick(.58)
    check(s.axe==='axe'&&s.pack.axe===1,'equip the existing axe from the recipe')
    loc(pine.x+pine.r+.8,pine.z,Math.PI/2,-.11)
  })
  await shot('axe')
  await page.evaluate(()=>{
    loc(pine.x+7,pine.z-2,-1.37,-.12)
    tap('KeyF');tick(1.17)
    check(s.inspect>.98&&s.axe==='axe','inspect crafted axe')
  })
  await shot('axe-inspect')
  await page.evaluate(()=>{
    tick(2.24);tick(.86)
    check(s.inspect<.01,'settle back into the chopping grip')
    loc(pine.x+pine.r+.8,pine.z,Math.PI/2,-.11)
  })
  await page.evaluate(()=>{
    tap('Mouse0');tick(.28)
    check(s.harvest.chops.get(pine.treeId)===1,'axe edge lands on the intended tree')
  })
  await shot('chop')
  // Inspect the same impact through the squad renderer and the actual
  // network codec. Only the observer moves to the side of the trunk.
  await page.evaluate(async()=>{
    const {readPlayer,writePlayer}=await import('/src/wild/coop-wire.js')
    window.cutter={...readPlayer(writePlayer(s,1,100)),id:1,name:'Wren',look:'male',ready:true}
    check(cutter.axe==='axe','squad receives equipped axe at contact')
    window.originalTeam=s.team
    s.team={views:[cutter],craft:()=>null}
    s.stow=1
    loc(pine.x+.18,pine.z-1.28,-2.865,-.05,pine.y-.28)
    for(let i=0;i<8;i++){s.time+=1/60;draw()}
  })
  await shot('squad-axe')
  await page.evaluate(()=>{
    s.team=originalTeam;s.stow=0
    loc(cutter.x,cutter.z,cutter.yaw,cutter.pitch)
    s.fireAge=cutter.fireAge
    tick(.47)
  })
  await shot('notch')
  await page.evaluate(()=>{tap('Mouse0');tick(.74)})
  await shot('notch-two')
  await page.evaluate(()=>{
    tap('Mouse0');tick(.74)
    check(s.harvest.felled.has(pine),'three stone axe swings fell tree')
    tick(1.45)
    const log=[...s.harvest.logs.values()][0]
    loc(log.x+.24,log.z+2.46,0,-.79)
  })
  async function shot(name){
    const info=await page.evaluate(()=>{
      draw();draw()
      const {render}=w.renderer.info
      return [render.calls,render.triangles]
    })
    if(errors.length)throw Error(errors.join('\n').slice(0,800))
    console.log('capture',name,...info)
    await page.screenshot({path:(process.env.QA_DIR||'qa')+'/build-'+name+'.jpg',quality:94})
  }
  await shot('felled')
  await page.evaluate(()=>{
    const log=[...s.harvest.logs.values()][0]
    loc(log.x,log.z+1.56,0,-.87);tap('KeyE');tap('KeyE')
    check(s.logs===2,'two logs on shoulder')
    s.pitch=-.06;tick(.5)
  })
  await shot('shoulder')
  await page.evaluate(()=>{
    const car=s.fleet.cars.find(c=>c.kind==='pickup')
    loc(car.x+Math.sin(car.yaw)*3.55,car.z+Math.cos(car.yaw)*3.55,car.yaw,-.37)
    check(s.harvest.cargo()===car.cargo,'Fjord bed accessible')
    tap('KeyE')
    check(s.logs===1&&car.cargo.stash.store.count('log')===1&&!car.cargo.stash.store.count('wood'),'loaded whole log in pickup')
    tick(.41)
  })
  await shot('cargo')
  await page.evaluate(()=>{
    const jeep=s.fleet.cars.find(c=>c.kind==='jeep')
    loc(jeep.x+Math.sin(jeep.yaw)*2.85,jeep.z+Math.cos(jeep.yaw)*2.85,jeep.yaw,-.37)
    check(s.harvest.cargo()===jeep.cargo,'Jeep locker accessible')
    tap('KeyE');tick(.44);tap('KeyE');tick(.85)
    check(!s.logs&&s.locker()?.store.count('log')===1&&!s.locker().store.count('wood'),'Jeep stores the intact pine log')
    const slot=w.gear.plan.places.find(p=>p.area==='stash'&&p.i===0)
    const target=w.kit.project(slot.x,slot.y)
    w.kit.cursor.x=target.x;w.kit.cursor.y=target.y
    draw();w.gear.down(2);w.gear.up(2);draw(.05);draw(.05);draw(.05)
    check(w.gear.offer?.title==='Pine log'&&w.gear.offer.list.some(([label])=>label==='Lift to shoulder'),'Jeep offers log unloading')
  })
  await shot('craft-cargo')
  await page.evaluate(()=>{
    w.gear.letGo()
    check(s.transfer('stash',0)&&s.pack.log===1&&!s.pack.wood,'take whole log from Jeep')
    s.keys.delete('Tab');tick(.54)
    const car=s.fleet.cars.find(c=>c.kind==='pickup')
    loc(car.x+Math.sin(car.yaw)*3.55,car.z+Math.cos(car.yaw)*3.55,car.yaw,-.37)
    tap('KeyE');tick(.85)
    check(s.harvest.shoulder('stash',0)&&s.logs===1&&!s.locker().store.count('log'),'unload to shoulder')
    s.keys.delete('Tab');tick(.54)
    loc(pine.x+7,pine.z-2,-1.37,-.12)
    tap('KeyK');tick(.85);tap('Mouse0')
    check(s.crafting.recipe==='wood'&&s.crafting.status()==='ready','open plank recipe')
  })
  await shot('craft-planks')
  await page.evaluate(()=>{
    tap('Enter');tick(1.1)
    check(s.logs===1&&s.pack.log===1&&!s.pack.wood,'logs stay intact while crafting')
    tick(1)
    check(!s.logs&&s.pack.log===1&&s.pack.wood===2&&s.axe==='axe','split shoulder log and keep axe')
    tap('Enter');tick(2.1)
    check(!s.pack.log&&s.pack.wood===4&&s.pack.axe===1,'split packed log and keep axe')
  })
  await shot('craft-planks-done')
  await page.evaluate(()=>{tap('KeyK');tick(.6)})
  await page.evaluate(()=>{
    // Choose a flat meadow near an actual cabin, testing complete clearance
    // rather than deleting scenery for the camera.
    const opts=[]
    for(const home of s.shelters.buildings.filter(h=>h.cabin)){
      for(let i=-6;i<=6;i++)for(let j=-5;j<=5;j++){
        const gx=Math.floor(home.x/3)+i,gz=Math.floor(home.z/3)+j
        const p=piece('foundation',gx,0,gz),x=p.x,z=p.z
        const {high,low}=terrain(s.land,p)
        if(high-low>.36||low<1)continue
        const gy=Math.ceil((high+.08)/.7)
        const test=(k,a=0,h=0,q=0)=>!obstruction(s,piece(k,gx+a,gy+h,gz,q),b.slots)
        if(!test('foundation')||!test('foundation',1)||!test('wall',0,0,0)||!test('wall',1,0,0))continue
        if(home.z>z+1||Math.abs(home.x-x)<4)continue
        const score=Math.abs(Math.abs(x-home.x)-10)+Math.abs(home.z-z+7)+(high-low)*8+Math.abs(high-gy*.7)
        opts.push({gx,gy,gz,x,z,y:gy*.7,score,home:home.name})
      }
    }
    const site=window.site=opts.sort((a,b)=>a.score-b.score)[0]
    console.log('Site',JSON.stringify(site))
    check(site,'valid perimeter site')
    const {x,y,z}=site
    const {image}=w.rain.cover
    window.coverHeight=()=>image.data[(1024+z*2)*image.width+1024+x*2]/2
    window.baseline=coverHeight()
    loc(x,z+4.65,0,-Math.atan2(s.land.height(x,z+4.65)+1.68-s.land.height(x,z),4.65))
    tap('KeyV');tick(.83)
    check(b.book.open&&!b.ghost&&!b.size,'V unfolds plans without placing anything')
    window.pickDrawing=(key,value)=>{
      const a=b.book.areas.find(a=>a[key]===value)
      if(!a)throw Error('No hit area for '+key+' '+value)
      b.book.point(a.x+a.w*.8,a.y+a.h*.53)
      tap('Mouse0');tick(.09)
    }
  })
  await shot('plans')
  await page.evaluate(()=>{
    pickDrawing('tab',1)
    pickDrawing('tier',3)
    const a=b.book.areas.find(a=>a.kind==='window')
    b.book.point(a.x+a.w*.8,a.y+a.h*.5);tick(.16)
    check(b.kind==='window'&&b.tier===3&&!b.size,'browse steel costs with missing supplies')
  })
  await shot('plans-steel')
  await page.evaluate(()=>{
    pickDrawing('tab',0);pickDrawing('tier',1)
    const wood=s.bag.count('wood'),logs=s.logs
    pickDrawing('kind','foundation');tick(.56)
    check(b.active&&!b.book.open&&s.bag.count('wood')===wood&&s.logs===logs,'choose a drawing without spending wood')
    console.log('preview',b.ghost.id,b.ghost.reason)
    check(!b.ghost.reason,'valid snap')
  })
  await shot('preview')
  await page.evaluate(()=>{
    const p=b.ghost
    tap('Mouse0')
    check(b.pieces.has(p.id)&&!b.active&&!b.pieces.get(p.id).built,'mouse leaves a pending free plan')
    const {x,z,y}=site
    loc(x,z+3.36,0,-Math.atan2(s.land.height(x,z+3.36)+1.68-y,3.36))
    tick(.34)
  })
  await shot('pending')
  await page.evaluate(()=>{
    tap('KeyE');tick(.42)
    check(s.pack.wood===3&&b.focus().paid.wood===1&&!b.focus().built,'one crafted plank delivered')
    check(document.querySelector('#construction').textContent.includes('1 / 4'),'pending receipt updates')
  })
  await shot('deposit')
  await page.evaluate(()=>{
    const p=b.focus()
    c.press(s,'KeyE')
    tick(1.4);c.release(s,'KeyE')
    check(b.pieces.get(p.id).built&&!s.bag.count('wood'),'held E completes foundation')
  })
  await page.evaluate(()=>{
    const {gx,gy,gz,x,y,z}=site
    // Replenish the fixture between builds to exercise all tiers in one run.
    const build=window.construct=(kind,i=0,h=0,q=0,tier=1,j=0)=>{
      const desired=piece(kind,gx+i,gy+h,gz+j,q,tier)
      const reason=obstruction(s,desired,b.slots)
      if(reason||!b.place(desired))throw Error('Could not place '+kind+' '+desired.id+' '+reason+' / '+s.message)
      const plan=b.pieces.get(desired.id)
      for(const id of ['wood','hardware','metal'])s.bag.set(id,10)
      for(let j=0;j<14&&!plan.built;j++)if(!b.feed(plan))throw Error('Could not feed '+kind+' '+s.message)
      if(!plan.built)throw Error('Incomplete '+kind)
      return plan
    }
    build('foundation',1)
    loc(x,z+4.22,0,-.35)
    tap('KeyV');tick(.83)
    pickDrawing('tab',2);pickDrawing('tier',2)
    const g=b.book.areas.find(a=>a.kind==='gable')
    b.book.point(g.x+g.w*.8,g.y+g.h*.55);tick(.22)
    check(b.kind==='gable'&&b.tier===2&&s.bag.count('wood')>=4&&s.bag.count('hardware')>=2,'framed roof with supplies in hand')
  })
  await shot('plans-roof')
  await page.evaluate(()=>{
    pickDrawing('tab',3)
    const a=b.book.areas.find(a=>a.kind==='barrel')
    b.book.point(a.x+a.w*.8,a.y+a.h*.5);tick(.16)
  })
  await shot('plans-camp')
  await page.evaluate(()=>{
    const {gx,gy,gz,x,y,z}=site,build=window.construct
    pickDrawing('tab',0);pickDrawing('tier',1)
    for(let i=0;i<planOrder.indexOf('door');i++)tap('WheelDown')
    check(b.kind==='door','wheel selector')
    tap('Enter');tick(.56)
    tap('KeyR');check(b.q===1,'R rotates')
    tap('KeyR');tap('KeyR');tap('KeyR')
    tick(.22)
    check(b.ghost.id===piece('door',gx,gy,gz).id,'snaps doorway to front socket')
    tap('Mouse0')
    window.door=b.focus()
    check(door?.kind==='door','aim at doorway plan')
    c.press(s,'KeyE');tick(1.23);c.release(s,'KeyE')
    check(door.built&&door.door,'hinged door constructed')
    tap('KeyG');check(door.door.boards===1,'barricade')
    tap('KeyE');tap('KeyE');tick(.6)
    check(door.door.open&&door.door.group.rotation.y!==0,'real leaf opened')
    tap('KeyE');tick(.62)
    check(!door.door.open,'door closed')
    window.shutter=build('window',1,0,0,2)
    build('wall',0,0,3);build('wall',1,0,1,2)
    build('wall',0,0,2);build('wall',1,0,2,2)
    window.ladder=build('ladder',0,0,0,2)
    window.hatch=build('hatch',0,4,2,2)
    build('floor',1,4,0,2)
    build('crate',1,0,0,2)
    loc(x,z-.45,0,.15,y)
    check(s.home()?.stash,'enclosed built room')
    tap('KeyB');check(s.base?.kind==='crate','claim base')
    check(b.focus()===ladder,'face-mounted ladder wins aim')
    tap('KeyE');check(s.ladder,'mount ladder')
    tap('KeyE');check(hatch.open,'lift hatch while climbing')
    c.press(s,'KeyW');tick(.25);c.release(s,'KeyW')
    s.pitch=-.31;s.yaw=.68;tick(.32);tick(.24)
    check(s.ladder?.height>.5,'climbing through floor cutout')
  })
  await shot('ladder')
  await page.evaluate(()=>{
    const {x,y,z}=site
    s.yaw=0;c.press(s,'KeyW');tick(1.46);c.release(s,'KeyW')
    check(!s.ladder&&Math.abs(s.y-y-2.8-1.68)<.1,'clear step-out to upper floor')
    loc(x,z+.77,0,-1.06,y+2.8)
    check(b.focus()===hatch,'target hatch lid')
    tap('KeyE');tick(.46);check(!hatch.open,'close trapdoor')
    loc(x+1,z+5,0,0)
    construct('window',0,4,0,2);construct('wall',0,4,3,2);construct('window',0,4,2,2)
    construct('rail',1,4,0,2);construct('rail',1,4,1,2);construct('rail',1,4,2,2)
    construct('pillar',2,4,0,2)
    const post=piece('pillar',site.gx+2,site.gy+4,site.gz+1,0,2)
    check(b.place(post),'front corner post')
    while(!b.pieces.get(post.id).built)if(!b.feed(b.pieces.get(post.id)))throw Error('post')
    construct('gable',0,8,1,2);construct('gable',1,8,1,2)
    loc(x+3,z+3.82,0,-.07,y)
    check(b.focus()===shutter,'target shutter')
    tap('KeyE');tick(.58);check(shutter.open,'open firing port')
    check(s.base.door===door.door,'marker above built door')
    const trees=s.forest.trunks.filter(t=>Math.abs(t.x-x)<6&&Math.abs(t.z-(z+7))<4)
    console.log('Approach',JSON.stringify(trees.map(t=>[t.treeId,t.x-x,t.z-z])))
    const pine=trees.sort((a,b)=>Math.hypot(a.x-x-1.5,a.z-z-7)-Math.hypot(b.x-x-1.5,b.z-z-7))[0]
    if(pine){
      loc(pine.x,pine.z-1.22,Math.PI,-.08)
      for(let j=0;j<3;j++){tap('Mouse0');tick(.74)}
      tick(1.6)
      check(s.harvest.felled.has(pine),'fell tree on approach to new home')
    }
    loc(x+6.14,z+9.16,.47,.072,y+1.01)
    s.stow=1 // Unobstructed exterior frame using the normal weapon stow.
  })
  await shot('tower')
  await page.evaluate(()=>{
    const {x,y,z}=site
    loc(x+1.63,z+10.1,.39,.05,y+1.1)
    s.stow=1
  })
  await shot('cabins')
  await page.evaluate(()=>{
    const {x,y,z}=site
    const trace=()=>s.ballistics(s,w.camera.getWorldDirection(w.camera.position.clone()))
    loc(x+1.05,z+3.53,0,0,y)
    const plank=trace()
    check(plank?.build===door&&plank.surface==='wood','ballistics hit timber door frame')
    loc(x,z+3.53,0,-.24,y)
    tap('KeyV')
    s.bag.set('wood',8);s.bag.set('metal',8);s.bag.set('hardware',12)
    tap('KeyU');check(door.tier===2,'in-place framed upgrade')
    tap('KeyU');check(door.tier===3,'in-place steel upgrade')
    tap('Mouse2');tick(.68)
    loc(x+1.05,z+3.53,0,0,y)
    const panel=trace()
    check(panel?.build===door&&panel.surface==='metal','ballistics hit upgraded corrugated steel')
    loc(x+3,z+3.73,0,-.11,y)
    tap('KeyV');tap('KeyU');tap('Mouse2');tick(.57)
    check(shutter.open&&shutter.tier===3,'steel preserves open shutter')
    loc(x+2.2,z+4.8,.18,-.1,y)
  })
  await shot('steel')
  await page.evaluate(()=>{
    const {x,y,z}=site
    loc(x+3,z+3.73,0,-.11,y);tap('KeyE');tick(.58)
    s.time=139
    loc(x+.43,z+.9,0,-.09,y)
    check(s.home()===s.base&&s.weather.rain>.2,'sheltered during rain')
    check(coverHeight()>y+5.6,'live cover map includes gable')
    loc(x+6.14,z+9.16,.47,.072,y+1.01)
    s.stow=1
  })
  await shot('rain')
  await page.evaluate(()=>{
    const {x,y,z}=site
    loc(x+1,z+6.1,0,0,y)
    for(const i of [0,1]){
      const p=piece('foundation',site.gx+i,site.gy,site.gz+1)
      console.log('porch',i,obstruction(s,p,b.slots))
      if(obstruction(s,p,b.slots))continue
      construct('foundation',i,0,0,2,1)
      construct('rail',i,0,i?1:3,2,1)
      if(i){construct('fire',1,0,0,2,1);construct('rail',1,0,0,2,1)}
    }
    s.time=467;s.lamp=false
    loc(x+6.43,z+10.8,.49,.06,y+1.13)
    s.stow=1
  })
  await shot('dusk')
  await page.evaluate(async()=>{
    const sample=[]
    for(let i=0;i<72;i++){
      const t=await new Promise(requestAnimationFrame)
      if(i>=11)sample.push(t)
      tick(1/60)
    }
    const intervals=sample.slice(1).map((t,i)=>t-sample[i]).sort((a,b)=>a-b)
    console.log('High at 1440 × 810, '+b.size+' pieces, 60 frames',
      (60000/(sample.at(-1)-sample[0])).toFixed(1)+' FPS, p95 '+intervals[56].toFixed(1)+' ms')
    const {snapshot,restore}=await import('/src/wild/run-save.js')
    const data=JSON.parse(JSON.stringify(snapshot(s))),count=b.size,trees=s.harvest.felled.size
    check(restore(w,data),'reload valley snapshot')
    tick(.08)
    check(b.size===count&&s.base?.kind==='crate'&&b.pieces.get(door.id)?.tier===3&&s.harvest.felled.size===trees,'reload persistent construction, custom base and forest')
    check(s.harvest.gathered.size===3&&s.axe==='axe','restore selected axe and depleted ground sites')
    check(coverHeight()>site.y+5.6,'roof occlusion survives save')
    for(const p of [...b.pieces.values()])if(p.kind==='foundation')b.damage(p,p.maxHp)
    tick(.12)
    check(b.size===0&&!s.base&&coverHeight()===baseline,'foundation failure collapses tower and restores original rain map')
  })
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server.close()
  console.log('Closed Vite',port)
}
