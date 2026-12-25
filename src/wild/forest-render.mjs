// Pre-render three views of each actual mesh into a small impostor sheet.
import {createServer} from 'vite'
import {chromium} from 'playwright'
import {writeFileSync} from 'node:fs'
const server=await createServer({server:{port:5349,hmr:false},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
try{
 const page=await browser.newPage()
 page.on('console',m=>console.log(m.text().slice(0,500)))
 await page.route('**/treebake.html',r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><title>Trees</title>'}))
 await page.goto(server.resolvedUrls.local[0]+'treebake.html')
 const png=await page.evaluate(async()=>{
   const T=await import('/node_modules/three/build/three.module.js')
   const {maps,materials}=await import('/src/wild/forest-materials.js')
   const {treeGeometry}=await import('/src/wild/forest-mesh.js')
   const {wood,foliage}=materials(await maps(),{value:0})
   const width=448,height=832
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
   canvas.width=width*5;canvas.height=height*2+width
   const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
   renderer.setClearColor(0x000000,0)
   const scene=new T.Scene()
   const sun=new T.DirectionalLight(0xffedc6,2.45)
   sun.position.set(-.55,.48,-.68)
   scene.add(sun,new T.HemisphereLight(0xd3e8ff,0xa58b69,1.64))
   for(let i=0;i<5;i++){
     const geo=treeGeometry(i)
     const tree=new T.Group()
     tree.add(new T.Mesh(geo.wood,wood),new T.Mesh(geo.leaves,foliage))
     scene.add(tree)
     for(let j=0;j<3;j++){
       const h=j===2?width:height
       renderer.setSize(width,h,false)
       const camera=new T.OrthographicCamera(-6,6,j===2?6:22,j===2?-6:-1,.1,100)
       if(j===2)camera.up.set(0,0,-1)
       camera.position.set(j===1?36:0,j===2?36:0,j===0?36:0)
       camera.lookAt(0,0,0)
       renderer.render(scene,camera)
       ctx.drawImage(renderer.domElement,width*i,height*j)
     }
     scene.remove(tree)
   }
   return canvas.toDataURL('image/webp',.91).split(',')[1]
 })
 writeFileSync('src/wild/trees/stands.webp',Buffer.from(png,'base64'))
}finally{await browser.close();await server.close()}
