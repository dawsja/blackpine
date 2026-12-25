// The knife stance next to the reference picture, with its motion and checks.
// Usage: node scripts/knife-scenes.mjs [stance hands grip slash stab poses views check arms play]
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {readFileSync,writeFileSync,existsSync,mkdirSync,rmSync,readdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const wanted=process.argv.slice(2),on=name=>!wanted.length||wanted.includes(name)
const reference=process.env.KNIFE_REFERENCE||join(tmpdir(),'blackpine-spec','knife-reference.png')
const picture=existsSync(reference)?readFileSync(reference):null
const server=await createServer({server:{port:5441,hmr:false},cacheDir:'node_modules/.vite-knife',logLevel:'error'})
await server.listen()
// The stance as it was before, from the untouched copies of its three files.
const backup=process.env.KNIFE_BEFORE||readdirSync(tmpdir()).filter(n=>n.startsWith('blackpine-backup-')).map(n=>join(tmpdir(),n,'src/wild')).find(existsSync)
const first=!backup?null:await createServer({server:{port:5443,hmr:false},cacheDir:'node_modules/.vite-knife-first',logLevel:'error',plugins:[{
  name:'before',enforce:'pre',load(id){const name=/src\/wild\/((?:knife-model|arms-grips|air-hands)\.js)$/.exec(id)?.[1];return name?readFileSync(join(backup,name),'utf8'):null}
}]})
await first?.listen()
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
const save=(name,data)=>{writeFileSync('qa/knife-'+name+'.jpg',Buffer.from(data.split(',')[1],'base64'));console.log('qa/knife-'+name+'.jpg')}

async function studio(from=server){
  const page=await browser.newPage(),failures=[]
  page.on('console',m=>{if(m.type()==='error')failures.push(m.text());if(m.type()==='log')console.log(m.text())})
  page.on('pageerror',e=>failures.push(e.message))
  await page.route('**/studio.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Studio</title>'}))
  await page.route('**/reference.png',r=>picture?r.fulfill({contentType:'image/png',body:picture}):r.fulfill({status:204}))
  await page.goto(from.resolvedUrls.local[0]+'studio.html')
  await page.evaluate(async({picture})=>{
    const T=await import('/node_modules/three/build/three.module.js')
    const {createArms}=await import('/src/wild/arms.js')
    const {createAircraft}=await import('/src/wild/aircraft.js')
    const sky=new T.Scene(),{helicopter,rig,update}=await createAircraft(sky)
    const eye=new T.PerspectiveCamera(69,16/9,.065,4200)
    sky.background=new T.Color(0x9fa69c)
    sky.add(new T.HemisphereLight(0xe6f0ff,0xa0957e,1.56))
    const sun=new T.DirectionalLight(0xffe4bd,3.1)
    sun.position.set(-.55,.48,-.68);sun.castShadow=true
    sun.shadow.camera.near=.01;sun.shadow.camera.updateProjectionMatrix()
    sky.add(sun)
    const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
    r.toneMapping=T.ACESFilmicToneMapping;r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap
    const source=await new T.TextureLoader().loadAsync('/src/wild/land/gamrig.jpg'),image=document.createElement('canvas')
    image.width=512;image.height=256;image.getContext('2d').drawImage(source.image,0,0,512,256)
    const a=await createArms(rig,{camera:eye,sun,environment:{image}})
    const find=name=>a.scene.getObjectByName(name),v=new T.Vector3()
    let ref=null
    if(picture){ref=new Image();ref.src='/reference.png';await ref.decode()}
    function pose(state,aspect=16/9){
      a.resize(aspect);eye.aspect=aspect;eye.updateProjectionMatrix()
      eye.rotation.set(state.pitch||0,state.yaw||0,0,'YXZ');eye.updateMatrixWorld()
      helicopter.visible=state.phase==='cabin'
      update(1,0)
      a.update(.12,{time:1.5,phase:'ground',weapon:'knife',...state})
      a.scene.updateMatrixWorld()
    }
    function draw(state,w,h){
      r.setSize(w,h,false);pose(state,w/h)
      r.autoClear=true;r.render(sky,eye);r.autoClear=false;a.render(r,'high')
      return r.domElement
    }
    const seen=(x,y,z,m)=>{v.set(x,y,z).applyMatrix4(m).project(a.camera);return [(v.x+1)/2,(1-v.y)/2]}
    function box(name){
      const b={left:9,right:-9,top:9,bottom:-9}
      find(name).traverse(m=>{
        if(!m.isMesh)return
        for(let i=0;i<m.geometry.attributes.position.count;i++){
          m.getVertexPosition(i,v)
          const [x,y]=seen(v.x,v.y,v.z,m.matrixWorld)
          // Only what the player can see counts.
          if(y>1||y<0||x<0||x>1)continue
          b.left=Math.min(b.left,x);b.right=Math.max(b.right,x);b.top=Math.min(b.top,y);b.bottom=Math.max(b.bottom,y)
        }
      })
      return b
    }
    // What makes the picture close or far: how large things are and where.
    function framing(marks){
      const at=(name,p)=>new T.Vector3(...p).applyMatrix4(find(name).matrixWorld),span=(a,b)=>{const p=a.clone().project(a0),q=b.clone().project(a0);return Math.hypot((p.x-q.x)*a0.aspect,p.y-q.y)/2}
      const a0=a.camera,wrist=name=>find(name).userData.wrist.clone().applyMatrix4(find(name).matrixWorld)
      const width=(name,p)=>{const u=at(name,p[0]),w=at(name,p[1]);return [span(u,w),u.add(w).length()/2]}
      const blade=[at('Field knife',[6.65,.05,0]),at('Field knife',[25.39,.98,0])],r=wrist('Knife hand'),l=wrist('Knife support')
      const [fist,fistFar]=width('Knife hand',marks.fist),[guard,guardFar]=width('Knife support',marks.guard)
      return {'fist across the knuckles':fist,'guard across the knuckles':guard,'blade length':span(...blade),
        'fist knuckles, m':fistFar,'guard knuckles, m':guardFar,'knife wrist, m':r.length(),'side wrist, m':l.length(),'blade middle, m':blade[0].clone().add(blade[1]).length()/2,
        'knife wrist x':(r.clone().project(a0).x+1)/2,'knife wrist y':(1-r.clone().project(a0).y)/2,'side wrist x':(l.clone().project(a0).x+1)/2,'side wrist y':(1-l.clone().project(a0).y)/2,
        'fist left':box('Knife hand').left,'fist right':box('Knife hand').right,'fist top':box('Knife hand').top,'guard left':box('Knife support').left,'guard right':box('Knife support').right,'guard top':box('Knife support').top}
    }
    // Angle at the wrist, in space and as the player sees it.
    function wrists(aspect){
      return [['Knife hand','Right field sleeve'],['Knife support','Left field sleeve']].map(([h,s])=>{
        const hand=find(h),sleeve=find(s),at=[hand.userData.wrist.clone().applyMatrix4(hand.matrixWorld),
          hand.userData.knuckles.clone().applyMatrix4(hand.matrixWorld),new T.Vector3(0,0,7).applyMatrix4(sleeve.matrixWorld)]
        const angle=()=>T.MathUtils.radToDeg(at[1].clone().sub(at[0]).angleTo(at[0].clone().sub(at[2])))
        const real=angle()
        for(const p of at){p.project(a.camera);p.x*=aspect;p.z=0}
        return [real,angle(),sleeve.position.distanceTo(hand.userData.wrist.clone().applyMatrix4(hand.matrixWorld))]
      })
    }
    function sheet(cols,w,h,poses,{scale=1,label=true}={}){
      const cv=document.createElement('canvas')
      cv.width=cols*w;cv.height=Math.ceil(poses.length/cols)*h
      const c=cv.getContext('2d')
      c.font='600 '+Math.round(h*.05)+'px sans-serif'
      poses.forEach((p,i)=>{
        const x=w*(i%cols),y=h*Math.floor(i/cols),{crop,name,...state}=p
        if(crop){
          // Cut out of the real view, so the hand keeps its perspective.
          const zoom=1/(crop[2]-crop[0]),W=Math.round(w*zoom*scale),H=Math.round(W*9/16)
          const el=draw(state,W,H)
          c.drawImage(el,crop[0]*W,crop[1]*H,w*scale,h*scale,x,y,w,h)
        }else c.drawImage(draw(state,w*scale,h*scale),x,y,w,h)
        if(label&&name){c.fillStyle='#0009';c.fillRect(x,y,c.measureText(name).width+16,h*.075);c.fillStyle='#fff';c.fillText(name,x+8,y+h*.055)}
      })
      return cv
    }
    // The grip on its own from all round, without the sleeves.
    function around(size=640,only=null){
      const cv=document.createElement('canvas'),c=cv.getContext('2d'),cam=new T.PerspectiveCamera(24,1,.05,3)
      const views=[['As the player sees it',null],['Thumb side',[1,-.12,.1]],['Below',[.25,1,.2]],['Finger side',[.2,-.15,-1]],['Above',[0,-1,-.35]],['Pommel side',[-1,-.2,.35]]]
      cv.width=size*3;cv.height=size*2;c.font='600 26px sans-serif'
      pose({});r.setSize(size,size,false);a.render(r,'high')
      const m=find('Field knife').matrixWorld,at=new T.Vector3(.8,.6,0).applyMatrix4(m)
      const hide=['Left field sleeve','Right field sleeve','Knife support'].map(find)
      for(const h of hide)h.visible=false
      if(only)find('Knife hand').visible=false
      const back=a.scene.background;a.scene.background=sky.background
      views.forEach(([name,dir],i)=>{
        const d=dir?new T.Vector3(...dir).transformDirection(m):at.clone().negate().normalize()
        cam.position.copy(at).addScaledVector(d,.42)
        cam.up.set(0,-1,0).transformDirection(m)
        if(name==='Above'||name==='Below')cam.up.set(0,0,-1).transformDirection(m)
        cam.lookAt(at);cam.updateMatrixWorld()
        r.autoClear=true;r.shadowMap.needsUpdate=true;r.render(a.scene,cam);r.autoClear=false
        c.drawImage(r.domElement,size*(i%3),size*Math.floor(i/3))
        c.fillStyle='#000b';c.fillText(name,size*(i%3)+14,size*Math.floor(i/3)+34)
      })
      a.scene.background=back
      for(const h of hide)h.visible=true
      return cv
    }
    const jpeg=(cv,q=.94)=>cv.toDataURL('image/jpeg',q)
    window.studio={T,a,v,ref,pose,draw,sheet,jpeg,around,framing,wrists,find,seen,box}
  },{picture:!!picture})
  return {page,failures}
}

try{
  if(['stance','hands','grip','slash','stab','poses','views','check'].some(on)){
    const {page,failures}=await studio()
    const run=(fn,arg)=>page.evaluate(fn,arg)
    if(on('stance')){
      const now=await run(()=>studio.jpeg(studio.draw({},1920,1080)))
      let before=null
      if(first){const old=await studio(first);before=await old.page.evaluate(()=>studio.jpeg(studio.draw({},1920,1080)));await old.page.close()}
      save('stance',now)
      save('compare',await run(async({now,before})=>{
        const cv=document.createElement('canvas'),c=cv.getContext('2d'),w=960,h=540,load=async src=>{const i=new Image();i.src=src;await i.decode();return i}
        cv.width=1920;cv.height=944;c.fillStyle='#23262a';c.fillRect(0,0,1920,944);c.font='600 24px sans-serif'
        const label=(s,x,y)=>{c.fillStyle='#000a';c.fillRect(x,y,c.measureText(s).width+20,36);c.fillStyle='#fff';c.fillText(s,x+10,y+26)}
        const b=before&&await load(before),n=await load(now),{ref}=studio
        if(b)c.drawImage(b,0,0,w,h)
        c.drawImage(n,w,0,w,h)
        // The picture is the lower half of its game's view, so it is shown in its own shape.
        if(ref)c.drawImage(ref,0,h,w,w*ref.height/ref.width)
        // The same part of ours, large, to judge which way everything faces.
        const crop=[.17,.58,.84],cw=(crop[2]-crop[0])*1920,ch=(1-crop[1])*1080
        c.drawImage(n,crop[0]*1920,crop[1]*1080,cw,ch,w,h,w,w*ch/cw)
        label('Original framing',0,0);label('New stance, same framing',w,0);label('Reference: which way things face',0,h);label('New stance, enlarged',w,h)
        return cv.toDataURL('image/jpeg',.94)
      },{now,before}))
    }
    if(on('hands'))save('hands',await run(()=>studio.jpeg(studio.sheet(2,960,820,[
      {name:'Knife hand',crop:[.58,.6,.86]},{name:'Side hand',crop:[.13,.6,.41]}],{scale:1.5}))))
    if(on('grip'))save('grip',await run(()=>studio.jpeg(studio.around())))
    for(const [name,secondary,end] of [['slash',false,.52],['stab',true,.79]])if(on(name))
      save(name,await run(([secondary,end])=>studio.jpeg(studio.sheet(4,480,270,
        Array.from({length:16},(_,i)=>{const fireAge=[0,.03,.06,.085,.11,.13,secondary?.16:.145,secondary?.196:.165,.22,.25,.29,.34,.4,.46,.52,.65][i];return {fireAge,secondary,name:fireAge.toFixed(3)+' s'}}),{scale:2})),[secondary,end]))
    if(on('poses'))save('poses',await run(()=>studio.jpeg(studio.sheet(3,640,360,[
      {name:'Rest'},{name:'Walk',move:1,time:2},{name:'Sprint',move:1,sprint:1},
      {name:'Draw .25',draw:.25},{name:'Draw .5',draw:.5},{name:'Draw .8',draw:.8},
      {name:'Inspect .5',inspect:.5},{name:'Inspect',inspect:1},{name:'Inspect, turned',inspect:1,time:2.4},
      {name:'Cabin',phase:'cabin',pitch:-.32},{name:'Cabin, level',phase:'cabin'},{name:'Landing',landAge:.07}],{scale:2}))))
    if(on('views'))save('views',await run(()=>{
      const {jpeg,sheet}=studio,cv=document.createElement('canvas'),c=cv.getContext('2d')
      cv.width=1920;cv.height=2*560;c.fillStyle='#23262a';c.fillRect(0,0,1920,1120)
      const put=(state,w,h,x,y)=>c.drawImage(studio.draw(state,w*2,h*2),x,y,w,h)
      put({},747,560,0,0);put({fireAge:.145},747,560,760,0);put({fireAge:.196,secondary:true},400,560,1520,0)
      put({},1307,560,0,560)
      return jpeg(cv)
    }))
    if(on('check')&&first){
      // The size on screen is that of the original. Index and little finger
      // knuckles sit elsewhere in the two fists, so each brings its own marks.
      const old=await studio(first),guard=[[8.86,1.9,4.3],[8.86,1.9,-4.3]]
      const was=await old.page.evaluate(m=>{studio.pose({});return studio.framing(m)},{guard,fist:[[3.56,-.6,4.5],[-2.8,-.6,4.5]]})
      const is=await run(m=>{studio.pose({});return studio.framing(m)},{guard,fist:[[4.3,-.6,4.5],[-2.09,-.6,4.5]]})
      for(const k in was)console.log(k.padEnd(28),was[k].toFixed(3),is[k].toFixed(3),k.includes(',')||k.includes('across')||k.includes('length')?((is[k]/was[k]-1)*100).toFixed(1)+' %':(is[k]-was[k]).toFixed(3))
      await old.page.close()
    }
    if(on('check')){
      // The blade has to pass the middle of the view when the simulation strikes.
      console.log(await run(()=>{
        const {find,seen}=studio,at=(fireAge,secondary)=>{
          studio.pose({fireAge,secondary})
          const m=find('Field knife').matrixWorld
          return [seen(6.65,.05,0,m),seen(25.39,.98,0,m)].map(p=>p.map(v=>+v.toFixed(3)))
        }
        // Signed distance from the middle to the line of the blade, in view heights.
        const past=t=>{const [a,b]=at(t,false),dx=(b[0]-a[0])*16/9,dy=b[1]-a[1],l=Math.hypot(dx,dy);return (((.5-a[0])*16/9)*dy-(.5-a[1])*dx)/l}
        let cross=0
        for(let t=.07;t<.21;t+=.001)if(past(t)*past(t+.001)<=0)cross=t
        let reach=0,far=0
        for(let t=.1;t<.32;t+=.002){studio.pose({fireAge:t,secondary:true});const z=-studio.v.set(25.39,.98,0).applyMatrix4(find('Field knife').matrixWorld).z;if(z>far+1e-5){far=z;reach=t}}
        return 'Slash crosses the middle at '+cross.toFixed(3)+' s (hit .145), base and tip '+JSON.stringify(at(.145,false))+
          '\nStab reaches '+(far*100).toFixed(1)+' cm at '+reach.toFixed(3)+' s (hit .196), base and tip '+JSON.stringify(at(.196,true))
      }))
      console.log(await run(()=>{
        const out=[]
        for(const [name,make] of Object.entries({rest:t=>({time:t*9}),cabin:t=>({phase:'cabin',time:t*9}),walk:t=>({move:1,time:t*9}),sprint:t=>({move:1,sprint:1,time:t*9}),
          draw:t=>({draw:t}),inspect:t=>({inspect:t,time:t*9}),slash:t=>({fireAge:t*.6}),stab:t=>({fireAge:t*.8,secondary:true})})){
          let peak=[0,0,0,0,0]
          for(const aspect of [4/3,16/9,21/9])for(let i=0;i<=120;i++){
            studio.pose(make(i/120),aspect)
            const [r,l]=studio.wrists(aspect)
            peak=[r[0],r[1],l[0],l[1],Math.max(r[2],l[2])].map((x,j)=>Math.max(x,peak[j]))
          }
          out.push(name.padEnd(8)+' wrist bend right '+peak[0].toFixed(1)+' (seen '+peak[1].toFixed(1)+'), left '+peak[2].toFixed(1)+' (seen '+peak[3].toFixed(1)+'), gap '+peak[4].toExponential(1))
        }
        return out.join('\n')
      }))
    }
    await page.close()
    if(failures.length)throw Error(failures.join('\n'))
  }
  if(on('play'))await play()
}finally{await browser.close();await server.close();await first?.close()}

// The full studio of the other weapons has contact, wrist and sleeve checks.
// Run a copy on its own port, with its pictures kept out of the way.
if(on('arms')){
  const copy='node_modules/.knife-arms.mjs',out=join(tmpdir(),'knife-arms').replaceAll('\\','/')
  mkdirSync(out,{recursive:true})
  writeFileSync(copy,readFileSync('src/wild/arms-render.mjs','utf8').replace('port:5392','port:5442').replace("'qa/arms-'","'"+out+"/arms-'"))
  const {status}=spawnSync(process.execPath,[copy],{stdio:'inherit'})
  rmSync(copy,{force:true})
  if(status)process.exitCode=1
}

// The real game, on the ground and in the cabin.
async function play(){
  const page=await browser.newPage({viewport:{width:1600,height:900}}),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/src/wild/main.js*',async route=>{
    const response=await route.fetch(),body=await response.text()
    await route.fulfill({response,body:body.replace(/world\.gear\.close\s*=\s*closePack/,'window.world=world;$&')})
  })
  await page.addInitScript(()=>{localStorage['riftline.blackpine.v1']=JSON.stringify({fullscreen:false,volume:0})})
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('#start').waitFor({state:'visible',timeout:90000})
  const shot=name=>page.screenshot({path:'qa/knife-play-'+name+'.jpg',type:'jpeg',quality:92}).then(()=>console.log('qa/knife-play-'+name+'.jpg'))
  await page.locator('#start').click()
  await page.waitForTimeout(700);await shot('cabin')
  await page.evaluate(()=>{
    const s=world.state,x=6,z=-2
    Object.assign(s,{phase:'ground',grounded:true,x,z,y:s.land.height(x,z)+1.68,yaw:.6,pitch:-.1,vy:0,altitude:0,warning:false,weapon:'knife',draw:1})
    s.infected.actors.forEach(a=>{a.alive=false})
  })
  await page.waitForTimeout(1600);await shot('ground')
  await page.evaluate(()=>{world.state.yaw=2.6});await page.waitForTimeout(900);await shot('sun')
  await page.evaluate(()=>{world.state.stab=false;world.state.tap=true})
  await page.waitForTimeout(150);await shot('slash')
  await page.close()
  if(errors.length)console.log('Page errors: '+errors.join('\n'))
}
