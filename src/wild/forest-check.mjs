// GPU smoke test with real terrain, visit a foothill, a streambed and the drop zone.
import {createServer} from 'vite'
import {chromium} from 'playwright'
const server=await createServer({server:{port:5351,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
try{
 const page=await browser.newPage({viewport:{width:1600,height:900}})
 page.on('console',m=>console.log(m.text().slice(0,1000)))
 page.on('pageerror',e=>console.error(e))
 await page.route('**/check.html',r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><title>Forest</title><body style="margin:0">' }))
 await page.goto(server.resolvedUrls.local[0]+'check.html')
 await page.evaluate(async()=>{
   const T=await import('/node_modules/three/build/three.module.js')
   const {createLand}=await import('/src/wild/land.js')
   const {createForest}=await import('/src/wild/forest.js')
   const {createTerrain,loadLandscape,sunVector,sky}=await import('/src/wild/terrain.js')
   const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true})
   document.body.append(renderer.domElement)
   renderer.setSize(1600,900)
   renderer.toneMapping=T.ACESFilmicToneMapping
   renderer.shadowMap.enabled=true
   renderer.shadowMap.type=T.PCFShadowMap
   renderer.shadowMap.autoUpdate=false
   const scene=new T.Scene()
   scene.fog=new T.FogExp2(0xb5ced9,.00175)
   const sun=new T.DirectionalLight(0xffedc6,3.2)
   sun.castShadow=true
   sun.shadow.mapSize.setScalar(2048)
   Object.assign(sun.shadow.camera,{top:65,bottom:-65,left:-65,right:65,far:400})
   sun.shadow.camera.updateProjectionMatrix()
   sun.shadow.bias=-.00013;sun.shadow.normalBias=.045
   scene.add(sun,sun.target,new T.HemisphereLight(0xd3e8ff,0xa58b69,1.7))
   const camera=new T.PerspectiveCamera(68,16/9,.045,5000)
   const land=createLand()
   console.time('createForest')
   const [maps,forest]=await Promise.all([loadLandscape(),createForest(scene,land)])
   console.timeEnd('createForest')
   console.log('total',forest.trunks.length)
   const plants=scene.children.filter(m=>m.isInstancedMesh)
   const terrain=createTerrain(scene,land,maps,forest.trunks,forest.crowns)
   const dome=sky(scene,maps)
   window.testTree=(x,z,h,angle,pitch,quality='high')=>{
     camera.position.set(x,land.height(x,z)+h,z)
     camera.rotation.set(pitch,angle,0,'YXZ')
     sun.target.position.set(x,land.height(x,z),z)
     sun.position.copy(sun.target.position).addScaledVector(sunVector,145)
     dome.position.copy(camera.position)
     terrain.update(camera,0,quality)
     forest.update(camera,0,quality)
     renderer.shadowMap.needsUpdate=true
     renderer.render(scene,camera)
     console.log('calls',renderer.info.render.calls,'tris',renderer.info.render.triangles)
   }
   window.bench=async quality=>{
     if(quality==='bare')for(const m of plants)m.visible=false
     camera.rotation.set(-.14,.95,0,'YXZ')
     const start=performance.now()
     let frames=0
     while(performance.now()-start<1200){
       const time=performance.now()/1000
       camera.rotation.y+=.004
       if(quality!=='bare')forest.update(camera,time,quality)
       renderer.render(scene,camera)
       frames++
       await new Promise(requestAnimationFrame)
     }
     console.log('GPU',quality,Math.round(frames/(performance.now()-start)*1000),renderer.info.render.triangles,renderer.info.render.calls)
   }
 })
 const paths={dz:[0,0,1.65,0,-.03],woods:[-50,24,1.65,2,-.085],trunk:[-50,24,1.65,4,.58],air:[-12,150,180,.22,-.67],pine:[-128,54,1.65,.95,-.19]}
 for(const [key,pose] of Object.entries(paths)){
   await page.evaluate(args=>window.testTree(...args),pose)
   await page.screenshot({path:'qa/forest-'+key+'.jpg',quality:95})
 }
 for(const q of process.argv.slice(2))await page.evaluate(quality=>window.bench(quality),q)
}finally{await browser.close();await server.close()}
