// The two survivors from all sides, and their faces close up, side by side.
// Usage: node scripts/survivor-scenes.mjs  →  qa/survivor-bodies.jpg, qa/survivor-faces.jpg
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {writeFileSync} from 'node:fs'
import {menu} from './menu.mjs'
const server=await createServer({server:{port:+(process.env.PORT||5395),hmr:false},logLevel:'error',cacheDir:process.env.VITE_CACHE})
await server.listen()
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
  const page=await browser.newPage({viewport:{width:800,height:450}})
  page.on('pageerror',e=>console.log(e.message))
  await page.goto(server.resolvedUrls.local[0]+'?net=local');await menu(page)
  const sheets=await page.evaluate(()=>{
    const {renderer,studio}=game.world,gl=renderer.getContext(),fb=gl.createFramebuffer()
    // Linear light to a picture, with a plain film curve.
    function shot(w,h,figure,crop){
      studio.draw(renderer,{width:w,height:h,time:2.4,figures:[{x:0,yaw:0,weapon:'ak',pose:'stand',...figure}],crop})
      const a=new Float32Array(w*h*4),out=new ImageData(w,h)
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,renderer.properties.get(studio.texture).__webglTexture,0)
      gl.readPixels(0,0,w,h,gl.RGBA,gl.FLOAT,a);gl.bindFramebuffer(gl.FRAMEBUFFER,null);renderer.resetState()
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=((h-1-y)*w+x)*4,o=(y*w+x)*4
        for(let k=0;k<3;k++){const v=Math.max(0,a[i+k])*1.15,t=v*(2.51*v+.03)/(v*(2.43*v+.59)+.14);out.data[o+k]=255*Math.min(1,t)**(1/2.2)}
        out.data[o+3]=255
      }
      return out
    }
    function sheet(w,h,cells){
      const c=document.createElement('canvas'),cols=cells[0].length;c.width=w*cols;c.height=h*cells.length
      const g=c.getContext('2d');cells.forEach((row,j)=>row.forEach(([figure,crop],i)=>g.putImageData(shot(w,h,figure,crop),i*w,j*h)))
      return c.toDataURL('image/jpeg',.92)
    }
    const looks=['male','female'],turns=[0,.75,1.57,3.14]
    return {
      bodies:sheet(480,760,looks.map(look=>turns.map((yaw,i)=>[{look,yaw,weapon:i===1?'mp5':i===2?'knife':'ak',pose:i===2?'wait':'stand',worn:i===3?'assault':null}]))),
      faces:sheet(480,540,looks.map(look=>[0,.55,-.9,1.57].map(yaw=>[{look,yaw,weapon:'knife',pose:'wait'},'bust'])))
    }
  })
  for(const [name,data] of Object.entries(sheets))writeFileSync('qa/survivor-'+name+'.jpg',Buffer.from(data.split(',')[1],'base64'))
  console.log('qa/survivor-bodies.jpg, qa/survivor-faces.jpg')
}finally{await browser.close();await server.close()}
