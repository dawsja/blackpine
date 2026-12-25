// Offline atlas baker. Run from the project root via node src/wild/forest-atlas.mjs.
import fs from 'node:fs'
import {chromium} from 'playwright'
const dir='src/wild/trees/'
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
const page=await browser.newPage()
const files=['fir','birch','fern','grass'].flatMap(n=>[n,n+'-mask'])
const packed=await page.evaluate(async urls=>{
 let seed=63284
 function rand(){seed=Math.imul(1664525,seed)+1013904223>>>0;return seed/4294967296}
 function canvas(w,h=w){let c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})}
 const imgs=await Promise.all(urls.map(async url=>{let img=new Image();img.src=url;await img.decode();return img}))
 const [fir,birch,fern,grass]=[0,2,4,6].map(i=>{
   const c=canvas(1024);c.drawImage(imgs[i],0,0)
   const image=c.getImageData(0,0,1024,1024),a=image.data
   c.drawImage(imgs[i+1],0,0)
   const mask=c.getImageData(0,0,1024,1024).data
   for(let j=0;j<a.length;j+=4){
     a[j+3]=mask[j]<(i===0?22:145)?0:Math.min(255,mask[j]*1.28)
     if(i===0){a[j]*=1;a[j+1]*=1.12;a[j+2]*=1.2}
   }
   c.putImageData(image,0,0)
   return c.canvas
 })
 const out=canvas(2048)
 function tile(x,y,w,h,paint){
   const c=canvas(w,h)
   c.imageSmoothingQuality='high'
   const stamp=(img,[sx,sy,sw,sh],px,py,angle,width,height,flip)=>{
     c.save();c.translate(px,py);c.rotate(angle);if(flip)c.scale(-1,1)
     c.drawImage(img,sx*1024/340,sy*1024/340,sw*1024/340,sh*1024/340,-width*.5,-height,width,height)
     c.restore()
   }
   function branch(x0,y0,x1,y1,r,shade='#64513b'){
     c.beginPath();c.moveTo(x0-r/2,y0);c.lineTo(x0+r/2,y0);c.lineTo(x1+1,y1);c.lineTo(x1-1,y1)
     c.closePath();c.fillStyle=shade;c.fill()
   }
   paint(stamp,branch)
   out.drawImage(c.canvas,x,y)
 }
 const twigs=[[104,136,115,130],[219,151,101,131],[64,9,78,98],[223,7,101,119]]
 for(let variant=0;variant<2;variant++)tile(variant*1024,0,1024,1024,(stamp,line)=>{
   let prev=512
   for(let j=0;j<15;j++){
     const t=j/15,cy=1020-860*t,cx=512+Math.sin(Math.PI*t*1.3)*32
     line(prev,cy+65,cx,cy-79,20-12*t);prev=cx
     if(j<2)continue
     for(const s of [-1,1]){
       const a=s*(.45+rand()*.55+(1-t)*.39)
       const d=(90+Math.sin(t*Math.PI)*185+85*(1-t))*(.7+rand()*.45)
       const dx=Math.sin(a)*d,dy=-Math.cos(a)*d
       line(cx,cy,cx+dx,cy+dy,8)
       for(let k=0;k<(variant?2:4);k++){
        const u=.17+rand()*.62
        const len=68+rand()*134
        stamp(fir,twigs[rand()*4|0],cx+u*dx,cy+u*dy,a+(rand()-.5)*1.3,len*.88,len,rand()>.5)
       }
       stamp(fir,twigs[variant?1:0],cx,cy,a,d*.8,d*1.08,rand()>.5)
     }
   }
   stamp(fir,twigs[1],prev,246,.02,182,239,false)
 })
 const leaves=[[237,58,45,41]]
 tile(0,1024,1024,1024,(stamp,line)=>{
   line(512,1024,480,107,18)
   function twig(x,y,a,len,n){
     let dx=Math.sin(a)*len,dy=-Math.cos(a)*len
     line(x,y,x+dx,y+dy,n===2?10:5)
     for(let i=0;i<8;i++){
       const t=.22+i*.102,s=i%2?1:-1
       if(n>1&&i<7){twig(x+dx*t,y+dy*t,a+s*(.36+rand()*.65),120+rand()*112,n-1);continue}
       let h=23+rand()*44
       stamp(birch,leaves[0],x+dx*t,y+dy*t,a+s*(.27+rand()*1.12)-.65,h*.88,h,rand()>.5)
     }
   }
   for(let i=0;i<19;i++){
     const t=i/19
     twig(512-32*t,870-t*601,(i%2?1:-1)*(.5+rand()*.91),126+Math.sin(t*3.14)*177,2)
   }
 })
 for(let i=0;i<4;i++)tile(1024+i*256,1024,256,512,(stamp,line)=>{
    const f=[[24,36,62,289],[106,6,49,258],[237,34,50,277],[174,3,52,168]][i]
    stamp(fern,f,128,510,0,i===3?201:156,506)
 })
 for(let i=0;i<2;i++)tile(1024+512*i,1536,512,512,(stamp)=>{
   const patches=[[67.5,253,99,48],[201,256,66,36]]
   stamp(grass,patches[i],256,507,0,499,i?341:273)
   for(let j=0;j<5;j++){
     const x=89+rand()*335
     const h=70+rand()*423
     stamp(grass,[318,78,19,110],x,507,(rand()-.5)*.53,56,h,rand()>.5)
   }
 })
 return out.canvas.toDataURL('image/webp',.93).split(',')[1]
},files.map(n=>'data:image/jpeg;base64,'+fs.readFileSync(dir+n+'.jpg').toString('base64')))
fs.writeFileSync(dir+'flora.webp',Buffer.from(packed,'base64'))
}finally{await browser.close()}
