// Development-only. Run with node src/wild/arms-render.mjs.
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {writeFileSync} from 'node:fs'
const server=await createServer({server:{port:5392,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
try{
 const page=await browser.newPage()
 const failures=[]
 page.on('console',m=>{if(m.type()==='error')failures.push(m.text());if(m.type()==='log')console.log(m.text())})
 page.on('pageerror',error=>failures.push(error.message))
 await page.route('**/studio.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Studio</title>'}))
 await page.goto(server.resolvedUrls.local[0]+'studio.html')
 const images=await page.evaluate(async()=>{
   const T=await import('/node_modules/three/build/three.module.js')
   const {createArms}=await import('/src/wild/arms.js')
   const {createAircraft}=await import('/src/wild/aircraft.js')
   const sky=new T.Scene()
   const {chute,helicopter,rig,update}=await createAircraft(sky)
   const skyCam=new T.PerspectiveCamera(69,16/9,.065,4200)
   sky.add(new T.HemisphereLight(0xe6f0ff,0xa0957e,1.56))
   const sun=new T.DirectionalLight(0xffe4bd,3.1)
   sun.position.set(-.55,.48,-.68)
   sky.add(sun)
   const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
   r.toneMapping=T.ACESFilmicToneMapping
   r.shadowMap.enabled=true
   r.shadowMap.type=T.PCFShadowMap
   const skySource=await new T.TextureLoader().loadAsync('/src/wild/land/gamrig.jpg')
   const skyImage=document.createElement('canvas')
   skyImage.width=512;skyImage.height=256
   skyImage.getContext('2d').drawImage(skySource.image,0,0,512,256)
   sun.castShadow=true
   sun.shadow.camera.near=.01
   sun.shadow.camera.updateProjectionMatrix()
   const a=await createArms(rig,{camera:skyCam,sun,environment:{image:skyImage}})
   sky.background=new T.Color(0x9fa69c)
   const imgs={}
   function sheet(name,rows,cols,w,h,poses){
     const cv=document.createElement('canvas')
     cv.width=cols*w;cv.height=rows*h
     const c=cv.getContext('2d')
     const scale=poses.some(p=>p.closeUp)?3:1
     r.setSize(w*scale,h*scale,false)
     a.resize(w/h)
     skyCam.aspect=w/h;skyCam.updateProjectionMatrix()
     for(const [i,pose] of poses.entries()){
       skyCam.rotation.set(pose.pitch||0,pose.yaw||0,0,'YXZ')
       skyCam.updateMatrixWorld()
       helicopter.visible=pose.phase==='cabin'
       update(1,pose.phase==='chute'?pose.open??1:0,pose.brakeL,pose.brakeR)
       a.update(.12,{time:1.5,chutePose:skyCam.matrixWorldInverse,...pose})
       r.autoClear=true
       r.render(sky,skyCam)
       r.autoClear=false
       a.render(r,'high')
       const x=w*(i%cols),y=h*Math.floor(i/cols)
       if(pose.closeUp){
         // Crop the actual camera view so the wrist keeps the same perspective.
         const hand=a.scene.getObjectByName('Knife support')
         const center=hand.userData.wrist.clone().lerp(hand.userData.knuckles,.76)
           .applyMatrix4(hand.matrixWorld).project(a.camera)
         const sx=T.MathUtils.clamp((1+center.x)*scale*.5-.5,0,scale-1)*w
         const sy=T.MathUtils.clamp((1-center.y)*scale*.5-.5,0,scale-1)*h
         c.drawImage(r.domElement,sx,sy,w,h,x,y,w,h)
       }else c.drawImage(r.domElement,x,y,w,h)
     }
     imgs[name]=cv.toDataURL('image/jpeg',.97).split(',')[1]
   }
   sheet('poses',2,3,640,360,['ak','usp'].flatMap(weapon=>[{weapon},{weapon,aim:1},{weapon,reload:.237}]))
   sheet('air',2,2,800,450,[{phase:'cabin',pitch:-.32},{phase:'fall'},{phase:'chute'},{phase:'chute',pitch:-.7}])
   sheet('tethers',3,3,576,324,Array.from({length:9},(_,i)=>({phase:'chute',pitch:(i-4)*.375})))
   sheet('controls',2,2,800,450,[{phase:'chute',brakeL:1,pitch:-.39},{phase:'chute',brakeR:1,pitch:-.39},{phase:'chute',open:.29,pitch:-.7},{phase:'chute',brakeL:.74,brakeR:.74,pitch:-.57}])
   sheet('inspect',2,1,940,480,['ak','usp'].map(weapon=>({weapon,inspect:1})))
   sheet('action',2,3,576,324,['ak','usp'].flatMap(weapon=>[{weapon,fireAge:.014},{weapon,sprint:1,move:1},{weapon,aim:1,fireAge:.021}]))
   sheet('ak',1,1,1920,1080,[{}])
   sheet('ak-aim',1,1,1920,1080,[{aim:1}])
   sheet('usp',1,1,1920,1080,[{weapon:'usp'}])
   sheet('reload',4,4,492,277,['ak','usp'].flatMap(weapon=>[.1,.21,.28,.35,.491,.57,.644,.715].map(reload=>({weapon,reload}))))
   for(const weapon of ['ak','usp']){
     sheet('insert-'+weapon,2,3,620,370,(weapon==='usp'?[.55,.58,.61,.635,.659,.71]:[.52,.563,.6,.632,.677,.72]).map(reload=>({weapon,reload})))
   }
   const kit=['ak','usp','mp5','carbine','shotgun','scout','knife']
   for(const weapon of kit.slice(2)){
     const poses=weapon==='knife'?[{},{inspect:1},{fireAge:.145},{fireAge:.196,secondary:true}]:
       [{},{inspect:1},{aim:1},{reload:.608}]
     sheet(weapon,2,2,768,432,poses.map(pose=>({weapon,...pose})))
   }
   sheet('melee',2,6,360,216,[false,true].flatMap(secondary=>
     [.03,.09,.15,.22,.33,.48].map(fireAge=>({weapon:'knife',secondary,fireAge}))))
   sheet('guard',2,2,896,504,['cabin','ground'].flatMap(phase=>
     [false,true].map(closeUp=>({phase,weapon:'knife',pitch:-.32,closeUp}))))
   sheet('manual-actions',2,5,436,256,['shotgun','scout'].flatMap(weapon=>
     [.01,.198,.295,.476,.61].map(fireAge=>({weapon,fireAge}))))
   // Query actual triangle surfaces in centimetres. Checking only the
   // wrist anchors cannot detect an offset between a palm and its prop.
   const loose=[]
   function checkContact(hand,region,label){
     const bore=hand.parent,model=bore.children.find(x=>x.isGroup&&!x.userData.wrist)
     const inv=bore.matrixWorld.clone().invert(),xform=new T.Matrix4()
     const points=[],box=new T.Box3()
     hand.traverse(m=>{
       if(!m.isMesh)return
       const p=m.geometry.attributes.position
       xform.multiplyMatrices(inv,m.matrixWorld)
       for(let i=0;i<p.count;i++){
         const v=m.getVertexPosition(i,new T.Vector3())
         if(hand.name==='Knife hand'&&!region(v))continue
         v.applyMatrix4(xform)
         if(hand.name==='Knife hand'||region(v)){points.push(v);box.expandByPoint(v)}
       }
     })
     box.expandByScalar(.25)
     const triangle=new T.Triangle(),hit=new T.Vector3(),bounds=new T.Box3()
     let best=Infinity
     model.traverse(m=>{
       if(!m.isMesh||m.material.transparent)return
       xform.multiplyMatrices(inv,m.matrixWorld)
       const g=m.geometry,p=g.attributes.position,n=g.index?.count??p.count
       for(let i=0;i<n;i+=3){
         triangle.setFromAttributeAndIndices(p,g.index?.getX(i)??i,g.index?.getX(i+1)??i+1,g.index?.getX(i+2)??i+2)
         triangle.a.applyMatrix4(xform);triangle.b.applyMatrix4(xform);triangle.c.applyMatrix4(xform)
         bounds.makeEmpty().expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c)
         if(!bounds.intersectsBox(box))continue
         bounds.expandByScalar(Math.min(best,.25))
         for(const v of points)if(bounds.containsPoint(v))best=Math.min(best,triangle.closestPointToPoint(v,hit).distanceTo(v))
       }
     })
     console.log(hand.name+' '+label+' closest contact '+(best*10).toFixed(3)+' mm')
     if(!(best<.075))loose.push(hand.name+' '+label)
   }
   for(const weapon of kit){
     a.update(0,{weapon});a.scene.updateMatrixWorld()
     console.log('Testing '+weapon)
     const loot=a.pickup(weapon),copy=a.pickup(weapon)
     const bounds=new T.Box3().setFromObject(loot)
     if(bounds.isEmpty()||bounds.getCenter(new T.Vector3()).length()>.001)throw Error('Pickup center '+weapon)
     if(loot===copy||loot.children[0]===copy.children[0])throw Error('Shared pickup transforms '+weapon)
     if(weapon==='knife'){
       const gl=a.scene.getObjectByName('Knife hand')
       checkContact(gl,({x,y,z})=>x>1&&y>1&&z<0,'thumb')
       checkContact(gl,({x,y,z})=>x>-3&&y<0&&z<0,'fingers')
       continue
     }
     const hand=['mp5','usp'].includes(weapon)?weapon:'ak'
     const left=a.scene.getObjectByName(hand+' support'),right=a.scene.getObjectByName(hand+' trigger')
     checkContact(left,({x,y,z})=>z<-.45&&(weapon==='usp'?x>4.32&&y>-5.7:x>left.position.x+1.5&&y>.1),'thumb')
     checkContact(left,({y,z})=>z>.4&&y<1.4,'fingers')
     checkContact(right,({x,y,z})=>x<2&&y<-7.6&&z<0,'fingertips')
     a.update(0,{weapon,reload:.46});a.scene.updateMatrixWorld()
     checkContact(a.scene.getObjectByName(hand+' reload'),()=>true,'magazine')
   }
   if(loose.length)throw Error('Loose '+loose.join(', '))
   // Matching wrists can hide a fingertip that jumps at the pose change.
   // Compare every vertex, including the stitched trim, in the gun frame.
   for(const reload of [.148,.807]){
     a.update(0,{weapon:'ak',reload});a.scene.updateMatrixWorld()
     const open=a.scene.getObjectByName('ak support'),closed=a.scene.getObjectByName('ak reload')
     const p=new T.Vector3(),q=new T.Vector3()
     let gap=0
     for(const [j,from] of open.children.entries()){
       const to=closed.children[j]
       for(let i=0;i<from.geometry.attributes.position.count;i++){
         from.getVertexPosition(i,p).applyMatrix4(open.matrix)
         to.getVertexPosition(i,q).applyMatrix4(closed.matrix)
         gap=Math.max(gap,p.distanceTo(q))
       }
     }
     console.log('AK hand transfer at '+reload+': '+(gap*10).toFixed(5)+' mm max')
     if(!(gap<.001))throw Error('Discontinuous AK grip')
   }
   const sleeves=['Left field sleeve','Right field sleeve'].map(n=>a.scene.getObjectByName(n))
   const wrist=new T.Vector3(),view=new T.Matrix4()
   let maxGap=0,checks=0,links=0,worst=0
   // Measure the palm and cuff axes in 3D and again as the player sees them.
   // Projection can exaggerate a mild wrist bend when looking along the cuff.
   const elbow=new T.Vector3(),knuckles=new T.Vector3(),palm=new T.Vector3(),arm=new T.Vector3()
   function bend(hand,sleeve,aspect,project=false){
     wrist.copy(hand.userData.wrist).applyMatrix4(hand.matrixWorld)
     knuckles.copy(hand.userData.knuckles).applyMatrix4(hand.matrixWorld)
     elbow.set(0,0,7).applyMatrix4(sleeve.matrixWorld)
     if(project)for(const p of [wrist,knuckles,elbow]){
       p.project(a.camera)
       p.x*=aspect
       p.z=0
     }
     palm.subVectors(knuckles,wrist)
     arm.subVectors(wrist,elbow)
     return T.MathUtils.radToDeg(palm.angleTo(arm))
   }
   a.update(0,{weapon:'knife'})
   const guard=a.scene.getObjectByName('Knife support'),grasp=a.scene.getObjectByName('Knife hand')
   for(const phase of ['cabin','rest','walk','sprint','inspect','slash','stab']){
     let peak=0,leftPeak=0,screenPeak=0
     const checkScreen=phase==='rest'||phase==='cabin'
     for(const aspect of [4/3,16/9,21/9]){
       a.resize(aspect)
       for(let frame=0;frame<240;frame++){
         a.update(1/240,{weapon:'knife',time:frame/28,phase:phase==='cabin'?'cabin':'ground',
           move:Number(phase==='walk'||phase==='sprint'),sprint:Number(phase==='sprint'),
           fireAge:['stab','slash'].includes(phase)?frame/240:10,secondary:phase==='stab',inspect:Number(phase==='inspect')})
         a.scene.updateMatrixWorld()
         peak=Math.max(peak,bend(grasp,sleeves[1],aspect))
         leftPeak=Math.max(leftPeak,bend(guard,sleeves[0],aspect))
         if(checkScreen)screenPeak=Math.max(screenPeak,bend(guard,sleeves[0],aspect,true))
       }
     }
     console.log('Knife maximum wrist bend '+phase+': right '+peak.toFixed(2)+'°, left '+leftPeak.toFixed(2)+'°'+
       (checkScreen?', projected left '+screenPeak.toFixed(2)+'°':''))
     if(!(peak<30))throw Error('Right wrist bend during '+phase)
     if(!(leftPeak<=22&&screenPeak<=18))throw Error('Left wrist bend during '+phase)
   }
   const point=new T.Vector3()
   for(const aspect of [.75,4/3,16/9,21/9,32/9]){
     a.resize(aspect)
     for(const weapon of kit)for(let i=0;i<720;i++){
       const p=i/720,angle=Math.cos(p*6.29)
       const phase=p<.055?'cabin':p<.22?'fall':p<.46?'chute':'ground'
       a.update(1/240,{
         phase,phaseTime:p*3,time:p*12,weapon,aim:Math.max(0,angle),
         fireAge:p<.49?10:weapon==='knife'?(p*3.48)%.79:(p*3)%1,secondary:p>.7,sprint:Math.max(0,angle),move:1,
         reload:p<.46?-1:(p-.46)/.54,draw:Math.min(1,p*4),
         brakeL:Math.max(0,Math.sin(i*.036)),brakeR:Math.max(0,Math.cos(i*.036)),open:Math.min(1,(p-.22)*6),chutePose:view.makeRotationX(Math.sin(i*.044)*1.5)
       })
       a.scene.updateMatrixWorld()
       if(phase==='chute')for(const {hand,grip,cord,guide} of rig.controls){
         const gap=Math.max(
           point.set(0,0,0).applyMatrix4(hand.matrixWorld).distanceTo(wrist.set(0,0,0).applyMatrix4(grip.matrixWorld)),
           point.set(0,.088,.01).applyMatrix4(grip.matrixWorld).distanceTo(wrist.set(0,-.5,0).applyMatrix4(cord.matrixWorld)),
           point.copy(guide).applyMatrix4(rig.root.matrixWorld).distanceTo(wrist.set(0,.5,0).applyMatrix4(cord.matrixWorld))
         )
         if(!(gap<1e-6))throw Error('Brake line or hand separated by '+gap)
         links++;worst=Math.max(worst,gap)
       }
       const hands=[]
       a.scene.traverseVisible(node=>{
         if(node.userData.wrist)hands.push(node)
       })
       const scoped=weapon==='scout'&&phase==='ground'&&angle>.777
       if(hands.length!==(scoped?0:2))throw Error('Incorrect glove count for '+weapon)
       for(const hand of hands){
         wrist.copy(hand.userData.wrist).applyMatrix4(hand.matrixWorld)
         const gap=Math.min(...sleeves.map(arm=>arm.position.distanceTo(wrist)))
         if(!(gap<1e-6))throw Error('Wrist separation '+phase+' '+weapon+' '+gap)
         maxGap=Math.max(gap,maxGap)
         checks++
       }
     }
   }
   for(const releaseOpen of [.1,1])for(let frame=0;frame<240;frame++){
     const cutaway=frame<120
     a.update(1/240,{
       phase:cutaway?'fall':'chute',phaseTime:frame%120/240,
       cutaway,releaseOpen,open:cutaway?0:(frame-120)/120
     })
     a.scene.updateMatrixWorld()
     const hands=[]
     a.scene.traverseVisible(node=>{
       if(node.userData.wrist)hands.push(node)
       if(node.name==='AK-47')throw Error('Rifle returned during cutaway')
     })
     if(hands.length!==2)throw Error('Incorrect cutaway glove count')
     for(const hand of hands){
       wrist.copy(hand.userData.wrist).applyMatrix4(hand.matrixWorld)
       if(!sleeves.some(arm=>arm.position.distanceTo(wrist)<1e-6))throw Error('Wrist detached on release')
     }
   }
   console.log('480 release and redeployment frames verified')
   console.log(checks+' field glove transforms, max gap '+maxGap+' m')
   console.log(links+' brake assemblies, max attachment error '+worst+' m')
   return imgs
 })
 if(failures.length)throw Error(failures.join('\n'))
 for(const [name,bytes] of Object.entries(images))writeFileSync('qa/arms-'+name+'.jpg',Buffer.from(bytes,'base64'))
}finally{
 await browser.close();await server.close()
}
