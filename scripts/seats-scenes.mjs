// Development-only. Four people in every vehicle and at the helicopter door.
//   node scripts/seats-scenes.mjs [names]      renders qa/seats-*.jpg
//   The name `game` builds the whole valley and takes a while.
//   BEFORE=<older copy of the project> node scripts/seats-scenes.mjs
//     compares the solo views with that copy, pixel by pixel
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'

const here=resolve(import.meta.dirname,'..'),before=process.env.BEFORE
const wanted=process.argv.slice(2)
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
const servers=[]

async function studio(root,port){
  const server=await createServer({root,configFile:false,cacheDir:resolve(here,'node_modules/.vite-seats-'+port),
    resolve:{alias:root===here?[]:[[/^three\/addons/,'examples/jsm'],[/^three$/,'build/three.module.js']]
      .map(([find,to])=>({find,replacement:resolve(here,'node_modules/three',to).replaceAll('\\','/')}))},
    // The page has to use the same copy of three as the modules it loads.
    plugins:[{name:'studio',resolveId:id=>id==='studio-three'?id:null,load:id=>id==='studio-three'?"export * from 'three'":null}],
    server:{port,hmr:false,fs:{allow:[root,here]}},logLevel:'error'})
  await server.listen();servers.push(server)
  const page=await browser.newPage({viewport:{width:960,height:540}})
  page.failures=[]
  page.on('console',m=>{if(m.type()==='error'&&!/favicon.ico$|seats.js$/.test(m.location().url))page.failures.push(m.text()+' '+m.location().url);if(m.type()==='log')console.log(m.text())})
  page.on('pageerror',e=>page.failures.push(e.stack??e.message))
  await page.route('**/studio.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Studio</title>'}))
  await page.goto(server.resolvedUrls.local[0]+'studio.html')
  await page.evaluate(setup)
  return page
}

// Runs in the page. Same sun, sky, haze and lens as the game, without the valley.
async function setup(){
  const T=await import('/@id/studio-three')
  const [{loadLandscape,sky},{createClimate},{makeLens},{createJeepModel},{createAircraft},table,{infectedGeometry},{suit,parent,offsets,unbind,stride,joints},{plantLeg}]=await Promise.all(
    ['terrain','atmosphere','lens','jeep-model','aircraft','seats','infected-model','infected-rig','infected-gait'].map(n=>import('/src/wild/'+n+'.js').catch(e=>{if(n!=='seats')throw e;return {}})))
  const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true})
  renderer.autoClear=false
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(69,16/9,.065,4850)
  scene.fog=new T.FogExp2(0x8297a7,.0011)
  const sun=new T.DirectionalLight(0xffe5c0,3.46),fill=new T.HemisphereLight(0xe0efff,0x9f947a,1.7)
  scene.add(sun,sun.target,fill)
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  Object.assign(sun.shadow.camera,{left:-9,right:9,bottom:-9,top:9,near:1,far:265})
  sun.shadow.mapSize.setScalar(2048);sun.shadow.normalBias=.03;sun.shadow.bias=-.00016
  sun.castShadow=true
  const lens=makeLens(renderer),maps=await loadLandscape(),dome=sky(scene,maps)
  const state={time:3,weatherSeed:1,phase:'ground',vehicle:null,landAge:9,aim:0,under:0}
  const paint={color:new T.Color()},value=()=>({value:0})
  const climate=createClimate(scene,camera,sun,fill,maps,{distant:paint,wind:value(),transmission:value()},state)
  const plane=(w,h,map,repeat,y,color=0xffffff)=>{
    const t=map.clone();t.repeat.set(...repeat);t.needsUpdate=true
    const m=new T.Mesh(new T.PlaneGeometry(w,h).rotateX(-Math.PI/2),new T.MeshStandardMaterial({map:t,color,roughness:.95}))
    m.position.y=y;m.receiveShadow=true;scene.add(m)
    return m
  }
  const street=[plane(400,400,maps.green,[90,90],-.03),plane(9,400,maps.roadbed,[1.5,66],0,0x9a9a9a)]
  const line=new T.MeshStandardMaterial({color:0xd8d3c0,roughness:.8})
  for(let z=-96;z<30;z+=6){const m=new T.Mesh(new T.BoxGeometry(.12,.01,2.6),line);m.position.set(-1.9,.002,z);scene.add(m);street.push(m)}
  for(let z=-90;z<20;z+=15)for(const s of [-1,1]){
    const m=new T.Mesh(new T.CylinderGeometry(.09,.11,1.1,10),line);m.position.set(s*5,.55,z);m.castShadow=true;scene.add(m);street.push(m)
  }
  const valley=plane(3000,3000,maps.aerial,[24,24],-234)

  // A stand-in of 1.78 m with the skeleton of the game, posed by the table.
  const people=[0,3,5,1].map((variant,row)=>{
    const data=new Float32Array(stride),palette=new T.DataTexture(data,stride/4,1,T.RGBAFormat,T.FloatType),dye=new T.Color()
    ;[[0x7b7a68,0x4d5560,0x6b5a4a,0x55604c][row],0x3f4238,0x6a6448,0xb99a80,0x2b241d].forEach((c,i)=>{
      dye.set(c);data.set([dye.r,dye.g,dye.b],(joints+i)*4);data[(joints+i)*4+3]=.08
    })
    const g=infectedGeometry(variant,true)
    g.setAttribute('survivor',new T.InstancedBufferAttribute(new Float32Array([0,0,.3,6]),4))
    const mesh=new T.InstancedMesh(g,suit(palette),1)
    mesh.frustumCulled=false;mesh.visible=false;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false
    scene.add(mesh)
    return {data,palette,mesh}
  })
  const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),one=V(1,1,1),q=new T.Quaternion(),e=new T.Euler()
  // eye, hip and hands are in the frame of `frame`. Facing -Z like the camera.
  function pose(who,frame,{eye,hip,floor,feet=.1,yaw=0,hands,gap=.1}){
    const m=Array.from({length:parent.length},()=>new T.Matrix4()),local=new T.Matrix4()
    const origin=V(hip[0],0,hip[2]),turn=new T.Matrix4().makeRotationY(yaw+Math.PI)
    const root=turn.clone().setPosition(origin),back=root.clone().invert()
    const goal=V(...eye).applyMatrix4(back)
    const bone=(id,x=0,y=0,z=0,at=offsets[id])=>{
      local.compose(at,q.setFromEuler(e.set(x,y,z,'YXZ')),one)
      if(id)m[id].multiplyMatrices(m[parent[id]],local);else m[0].copy(local)
    }
    let best=[0,0,1e9]
    const spine=(p,c)=>{
      bone(0,p,0,0,V(0,hip[1],0));bone(1,c);bone(2,-(p+c)*.6);bone(3,-(p+c)*.4)
      return V(0,.047,.1).applyMatrix4(m[3])
    }
    for(let p=-.9;p<=1.2;p+=.03)for(let c=-1;c<=1;c+=.03){
      const d=spine(p,c).sub(goal),k=d.lengthSq()*30+.02*p*p+.03*c*c+.01*(p+c)**2
      if(k<best[2])best=[p,c,k]
    }
    const off=spine(best[0],best[1]).sub(goal)
    for(const s of [-1,1]){
      const leg=s<0?7:13;bone(leg,0,s*.06,0);bone(leg+1);bone(leg+2)
      plantLeg(m,leg,{x:s*gap,y:floor+.093,z:feet+(hip[1]-floor>.7?s*.07:0),pitch:0},s,1,offsets)
      // Two bone arm to the handhold, or to the knee.
      const arm=s<0?4:10,hand=s<0?16:18
      const held=hands?.[s<0?1:0]
      const goal=held?V(...held).applyMatrix4(back):V(s*.17,hip[1]+(hip[1]-floor>.7?-.05:.12),hip[1]-floor>.7?.08:.33)
      bone(arm);const sh=V().setFromMatrixPosition(m[arm]),to=goal.clone().sub(sh),L1=.29,L2=held?.33:.27
      const L=Math.min(to.length(),L1+L2-.01),dir=to.clone().normalize(),x=(L1*L1-L2*L2+L*L)/(2*L),h=Math.sqrt(Math.max(0,L1*L1-x*x))
      const pole=V(s*.5,-1,-.2);pole.addScaledVector(dir,-pole.dot(dir)).normalize()
      const elbow=sh.clone().addScaledVector(dir,x).addScaledVector(pole,h),wrist=sh.clone().addScaledVector(dir,L)
      const down=V(0,-1,0)
      m[arm].compose(sh,q.setFromUnitVectors(down,elbow.clone().sub(sh).normalize()),one)
      q.setFromUnitVectors(down,wrist.clone().sub(elbow).normalize())
      m[arm+1].compose(elbow,q,one)
      m[arm+2].compose(elbow.clone().lerp(wrist,.265/L2),q,one)
      for(let k=0;k<2;k++)bone(hand+k)
    }
    people[who].off=off.length()
    for(let i=0;i<m.length;i++)m[i].multiply(unbind[i]).toArray(people[who].data,i*16)
    people[who].palette.needsUpdate=true
    const mesh=people[who].mesh
    mesh.setMatrixAt(0,new T.Matrix4().multiplyMatrices(frame.matrixWorld,root));mesh.instanceMatrix.needsUpdate=true
    mesh.visible=true
  }
  const cars={},craft=await createAircraft(scene)
  craft.helicopter.visible=false;craft.chute.visible=false
  for(const [kind,colour] of [['jeep'],['pickup',0xa94432],['wagon',0xd8ceb4]]){
    cars[kind]=createJeepModel(scene,kind,colour);cars[kind].root.visible=false
  }
  let W=0,H=0
  function shot({car,sky:up,eye,look,yaw,pitch=0,fov=69,riders=[],size=[1280,720],hide=[],near=.065,after,cut}){
    if(W!==size[0]||H!==size[1]){[W,H]=size;renderer.setSize(W,H,false);lens.resize(W,H,'high')}
    for(const p of people)p.mesh.visible=false
    for(const k in cars)cars[k].root.visible=k===car
    for(const o of street)o.visible=!up
    valley.visible=!!up;craft.helicopter.visible=up==='cabin';craft.chute.visible=false
    const frame=car?cars[car].root:craft.helicopter
    frame.updateMatrixWorld(true)
    if(car)riders.forEach(i=>pose(i,frame,table.seats[car][i]))
    else riders.forEach(i=>{const [x,y,z]=table.jumpPlaces[i],hold=table.jumpHolds?.[i]??null;pose(i,frame,window.stand?.(i,table)??{eye:[x,y,z],hip:[x,y-.75,z+.12],floor:y-1.68,feet:.02,hands:hold?.[0]>x?[null,hold]:[hold,null]})})
    after?.()
    renderer.clippingPlanes=cut?[new T.Plane(V(...cut.slice(0,3)),cut[3])]:[]
    camera.fov=fov;camera.aspect=W/H;camera.near=near;camera.updateProjectionMatrix()
    camera.position.set(...eye)
    if(look)camera.lookAt(...look);else camera.rotation.set(pitch,yaw??0,0,'YXZ')
    camera.updateMatrixWorld()
    climate.update();dome.position.copy(camera.position)
    sun.target.position.set(0,0,0);sun.position.copy(maps.air.keyDir.value).multiplyScalar(132)
    scene.updateMatrixWorld(true)
    renderer.info.reset();renderer.info.autoReset=false
    renderer.setRenderTarget(lens.target);renderer.clear();renderer.render(scene,camera)
    const {calls,triangles}=renderer.info.render
    lens.show(state,0,true)
    return {calls,triangles}
  }
  const sheets={}
  function sheet(name,cols,shots,size=[1280,720]){
    const cv=document.createElement('canvas');cv.width=cols*size[0];cv.height=Math.ceil(shots.length/cols)*size[1]
    const c=cv.getContext('2d')
    shots.forEach((s,i)=>{if(s.count)shot({size,...s});const info=shot({size,...s});c.drawImage(renderer.domElement,i%cols*size[0],Math.floor(i/cols)*size[1]);if(s.count)console.log(name,JSON.stringify(info))})
    return cv.toDataURL('image/jpeg',.93).split(',')[1]
  }
  window.studio={T,scene,camera,renderer,shot,sheet,table,cars,craft,people,state,pose}
}

const save=(name,data)=>writeFileSync(resolve(here,'qa/seats-'+name+'.jpg'),Buffer.from(data,'base64'))
const on=name=>!before&&(!wanted.length||wanted.includes(name))
// Nobody aboard: the pictures a player on their own gets.
const alone=()=>{
  const S=window.studio,out={}
  const own=(car,yaw,pitch)=>S.shot({car,eye:[-.39,1.515,.505],yaw,pitch,size:[1280,720]})
  const take=(name,f)=>{f();const {calls,triangles}=f();out[name]={calls,triangles,png:S.renderer.domElement.toDataURL('image/png').split(',')[1]}}
  for(const car of ['jeep','pickup','wagon'])
    for(const [n,yaw,pitch] of [['road',0,-.125],['dash',0,-.55],['left',.9,-.2],['right',-.7,-.2]])take(car+' '+n,()=>own(car,yaw,pitch))
  for(const [n,yaw,pitch] of [['door',0,-.23],['ahead',0,0],['down',0,-.8]])take('cabin '+n,()=>S.shot({sky:'cabin',eye:[0,0,0],yaw,pitch,size:[1280,720]}))
  return out
}
try{
  const page=await studio(here,5451)
  const check=()=>{if(page.failures.length)throw Error(page.failures.join('\n'))}
  check()
  if(before){
    const older=await studio(resolve(before),5452)
    const [a,b]=[await older.evaluate(alone),await page.evaluate(alone)]
    if(older.failures.length)throw Error(older.failures.join('\n'))
    // Left: before. Middle: now. Right: where they differ.
    const {sheet,report}=await page.evaluate(async([a,b])=>{
      const W=640,H=360,names=Object.keys(a),cv=document.createElement('canvas')
      cv.width=W*3;cv.height=H*names.length
      const c=cv.getContext('2d',{willReadFrequently:true}),report=[]
      for(const [j,n] of names.entries()){
        const px=[]
        for(const [i,{png}] of [a[n],b[n]].entries()){
          const im=new Image();im.src='data:image/png;base64,'+png;await im.decode()
          c.drawImage(im,i*W,j*H,W,H);px.push(c.getImageData(i*W,j*H,W,H).data)
        }
        const d=c.createImageData(W,H);let changed=0
        for(let k=0;k<d.data.length;k+=4){
          const e=Math.max(...[0,1,2].map(q=>Math.abs(px[0][k+q]-px[1][k+q])));if(e>14)changed++
          d.data[k]=d.data[k+1]=d.data[k+2]=Math.min(255,e*4);d.data[k+3]=255
        }
        c.putImageData(d,2*W,j*H);report.push(n+': '+(100*changed/W/H).toFixed(2)+`% of the picture changed, ${a[n].calls} -> ${b[n].calls} draw calls, ${a[n].triangles} -> ${b[n].triangles} triangles`)
      }
      return {sheet:cv.toDataURL('image/jpeg',.9).split(',')[1],report}
    },[a,b])
    save('same',sheet);console.log(report.join('\n'))
  }
  for(const kind of ['jeep','pickup','wagon']){
    if(!on(kind))continue
    const all=[0,1,2,3]
    save(kind,await page.evaluate(([kind,all])=>{
      const S=window.studio,t=S.table.seats[kind]
      const from=i=>({car:kind,eye:t[i].eye,yaw:t[i].yaw,pitch:-.1,riders:all.filter(j=>j!==i)})
      return S.sheet(kind,2,[
        {car:kind,eye:[-3.4,1.9,-3.3],look:[0,.9,.1],fov:46,riders:all,count:true},
        {car:kind,eye:[3.3,2.3,4.1],look:[0,.95,.5],fov:46,riders:all},
        // The wagon loses its roof, then its near side.
        {car:kind,eye:[-2.7,2.5,2.2],look:[0,1.05,1],fov:48,riders:all,cut:kind==='wagon'&&[0,-1,0,1.72]},
        kind==='wagon'?{car:kind,eye:[-2.1,1.75,.62],look:[0,1,1.05],fov:52,cut:[1,0,0,.7]}:{car:kind,eye:[-2.4,2.6,2.4],look:[0,.9,1.1],fov:44},
        from(0),from(1),from(2),from(3)
      ],[960,540])
    },[kind,all]))
    check()
  }
  // Sliced through the left pair and at chest height: cushions, boots, knees.
  if(on('cut'))save('cut',await page.evaluate(()=>window.studio.sheet('cut',2,['jeep','pickup','wagon'].flatMap(car=>{
    const riders=[0,1,2,3],x=window.studio.table.seats[car][2].hip[0]
    return [{car,riders,cut:[1,0,0,-x],eye:[-9,1.35,.65],look:[0,1.25,.65],fov:15},
      {car,riders,cut:[0,-1,0,1.32],eye:[0,9,.66],look:[0,1.2,.65],fov:15}]
  }),[1000,640])))
  if(on('cabin'))save('cabin',await page.evaluate(()=>{
    const S=window.studio,t=S.table.jumpPlaces,all=[0,1,2,3]
    const from=(i,yaw,pitch=-.2)=>({sky:'cabin',eye:t[i],yaw,pitch,riders:all.filter(j=>j!==i)})
    return S.sheet('cabin',3,all.flatMap(i=>[from(i,1.2),from(i,0),from(i,-1.2)]),[800,450])
  }))
  if(on('door'))save('door',await page.evaluate(()=>{
    const S=window.studio,all=[0,1,2,3]
    return S.sheet('door',2,[
      {sky:'cabin',eye:[.4,.5,-4.6],look:[0,-.7,0],fov:50,riders:all,count:true},
      {sky:'cabin',eye:[-3.4,-.2,-4.2],look:[0,-.6,0],fov:50,riders:all},
      {sky:'cabin',eye:[5,-3.2,-13],look:[-1.4,-.4,0],fov:50,riders:all},
      {sky:'cabin',eye:[-9,2.2,11],look:[-1.4,-.4,0],fov:50,riders:all},
      {sky:'cabin',eye:[4.5,-2.5,-6.2],look:[.9,-.6,0],fov:46,riders:all},
      {sky:'cabin',eye:[-5.2,1.1,4.2],look:[-2,-.5,1],fov:46,riders:all},
      {sky:'cabin',eye:[2.1,-.1,.3],look:[-.4,-.7,0],fov:75,riders:all},
      {sky:'cabin',eye:[-2.1,-.1,.3],look:[.4,-.7,0],fov:75,riders:all}
    ],[960,540])
  }))
  // Nothing may come closer to an eye than the near plane reaches.
  if(on('near'))console.log(await page.evaluate(()=>{
    const {T,cars,craft,table}=window.studio,tri=new T.Triangle(),hit=new T.Vector3(),lines=[]
    const nearest=(root,at)=>{
      const eye=new T.Vector3(...at),inverse=new T.Matrix4(),p=new T.Vector3();let best=9
      root.updateMatrixWorld(true);eye.applyMatrix4(root.matrixWorld)
      root.traverse(o=>{
        if(!o.isMesh||o.isInstancedMesh)return
        const {position}=o.geometry.attributes,ix=o.geometry.index,n=ix?ix.count:position.count
        p.copy(eye).applyMatrix4(inverse.copy(o.matrixWorld).invert())
        for(let i=0;i<n;i+=3){
          const at=k=>ix?ix.getX(i+k):i+k
          tri.setFromAttributeAndIndices(position,at(0),at(1),at(2))
          for(const v of [tri.a,tri.b,tri.c])if(!Number.isFinite(v.x+v.y+v.z))throw Error('Broken vertex in '+o.name)
          if(tri.getArea()>1e-9)best=Math.min(best,tri.closestPointToPoint(p,hit).distanceTo(p))
        }
      })
      return best
    }
    for(const kind in cars)table.seats[kind].forEach((s,i)=>lines.push([kind,table.seatNames[i],nearest(cars[kind].root,s.eye)]))
    table.jumpPlaces.forEach((p,i)=>lines.push(['cabin','place '+i,nearest(craft.helicopter,p)]))
    // At the corner of a wide picture the near plane is .12 m from the eye.
    const bad=lines.filter(l=>l[2]<.12)
    if(bad.length)throw Error('Too close to the eye: '+bad.join(' / '))
    return lines.map(([a,b,d])=>`${a}, ${b}: ${d.toFixed(3)} m clear around the eye`).join('\n')
  }))
  if(on('wings'))save('wings',await page.evaluate(()=>{
    const S=window.studio,{T}=S,frames=[]
    const wings=[0,1,2].map(i=>{
      const w=S.craft.wingFor?.()
      if(w){w.group.position.set([-5.5,0,6][i],[1.2,0,-1][i],[-2,0,-4][i]);w.group.rotation.set(0,[.5,0,-.4][i],[.05,0,-.05][i],'YXZ')}
      return w
    })
    // Hanging: legs a little bent, both hands on the toggles.
    const hang=i=>{
      const w=wings[i];w.group.updateMatrixWorld(true)
      S.pose(i,w.group,{eye:[0,0,0],hip:[0,-.73,.13],floor:-1.62,feet:.2,hands:w.grips.map(g=>g.toArray())})
    }
    const at=(eye,look,fov=60,open=[1,1,1],brake=[[0,0],[0,0],[.8,.1]])=>({sky:'air',eye,look,fov,after(){wings.forEach((w,i)=>{w.update(open[i],...brake[i],3+i);if(open[i]>.003)hang(i)})}})
    const only=[0,1,0]
    return S.sheet('wings',3,[
      {...at([3,-1.5,-13],[0,2.2,0],62),count:true},at([11,1.8,1.5],[0,2.4,0],44,only),at([5,10,7],[0,3,0],46,only),
      at([1.6,-7,-2.4],[0,1,0],52,only),at([-1.1,.15,-1.9],[0,.05,0],50,only,[[0,0],[.7,0],[0,0]]),at([-3,1.4,-9],[0,1.6,0],60,[.12,.35,.6])
    ],[800,600])
  }))
  // The real thing: every place at the door, the jump, and every seat.
  if(on('game')){
    const data=await page.evaluate(async()=>{
      document.body.innerHTML='<style>body{margin:0}</style><canvas id="v" style="width:100vw;height:100vh"></canvas>'
      const canvas=document.querySelector('#v')
      const w=await (await import('/src/wild/world.js')).createWorld(canvas,{quality:'high',scale:100,motion:1,lens:true,fov:69}),s=w.state
      const run=n=>{for(let i=0;i<n*120;i++)s.step(1/120)}
      // Just enough of a squad to give the player a place.
      const alone=me=>new Proxy({me,craft(){},views:[]},{get:(o,k)=>k in o?o[k]:()=>{}})
      const W=960,H=540,cv=document.createElement('canvas'),c=cv.getContext('2d');let n=0
      cv.width=W*4;cv.height=H*6
      const take=async name=>{
        for(let i=0;i<4;i++)w.draw(.016)
        console.log('game '+name,w.renderer.info.render.calls,w.renderer.info.render.triangles)
        w.draw(0);c.drawImage(canvas,n%4*W,Math.floor(n/4)*H,W,H);n++
      }
      const places=[0,1,2,3]
      for(const pitch of [-.2,-1.1])for(const me of places){w.restart(3);s.team=alone(me);run(2);s.yaw=0;s.pitch=pitch;await take('place '+me)}
      for(const me of places){
        w.restart(3);s.team=alone(me);run(2);s.press('Space');run(1.2);s.pitch=.35;s.yaw=Math.PI;await take('jump '+me)
      }
      s.team=undefined
      for(const kind of ['jeep','pickup','wagon'])for(const seat of places){
        w.restart(3);run(.1)
        const car=s.fleet.cars.find(c=>c.kind===kind)
        Object.assign(s,{phase:'ground',grounded:true,altitude:0,health:100})
        s.fleet.board(s,car,seat);run(.5);s.headPitch=s.pitch=-.32;await take(kind+' '+seat)
      }
      return cv.toDataURL('image/jpeg',.92).split(',')[1]
    })
    save('game',data)
  }
  check()
}finally{
  await browser.close();for(const s of servers)await s.close()
}
