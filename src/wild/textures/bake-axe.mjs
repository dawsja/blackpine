// Run once with Node and Playwright. Only the two finished charts ship.
// Reuse the valley's CC0 pine bark and rock for the surface detail.
import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'

const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  const maps=await page.evaluate(async urls=>{
    const n=1024,ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
    ctx.canvas.width=ctx.canvas.height=n
    const [pine,rock]=await Promise.all(urls.map(async url=>{
      const img=new Image()
      img.src=url;await img.decode()
      ctx.drawImage(img,0,0,n,n)
      const pixels=ctx.getImageData(0,0,n,n).data
      const luma=Float32Array.from({length:n*n},(_,i)=>.3*pixels[i*4]+.6*pixels[i*4+1]+.1*pixels[i*4+2])
      return (x,y)=>luma[(floor(y)&1023)*n+(floor(x)&1023)]
    }))
    const {sin,cos,abs,exp,sqrt,hypot,floor,min,max,PI,atan2}=Math
    const mix=(a,b,t)=>a+t*(b-a),tau=PI*2
    const clamp=x=>max(0,min(1,x))
    const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)}
    const bell=x=>exp(-x*x)
    let seed=50431
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    const table=Float32Array.from({length:65536},()=>2*rand()-1)
    const at=(x,y)=>table[(x&255)+((y&255)<<8)]
    function noise(x,y){
      const i=floor(x),j=floor(y),u=smooth(0,1,x-i),v=smooth(0,1,y-j)
      return mix(mix(at(i,j),at(i+1,j),u),mix(at(i,j+1),at(i+1,j+1),u),v)
    }
    const albedo=ctx.createImageData(n,n),relief=ctx.createImageData(n,n)
    function chart(x0,y0,x1,y1,fn){
      const a=albedo.data,b=relief.data
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
        const i=(y*n+x)*4,[r,g,blue,h,rough]=fn(x-x0,y-y0,rand()-.5)
        a[i]=r;a[i+1]=g;a[i+2]=blue
        b[i]=b[i+2]=h;b[i+1]=rough
        b[i+3]=a[i+3]=255
      }
    }
    // Bark islands and exposed fibres run the length of the stick.
    // Bend the grain around old branch eyes, split it along latewood
    // lines and darken the hollows where the bark was pared away.
    const knots=[[536,184,21,9],[650,221,12,6],[434,126,14,5],[719,279,20,7],[372,302,19,9],[793,159,10,5]]
    chart(0,0,n,344,(x,y,dust)=>{
      let t=y+8*noise(x/175,y/112)+2.1*noise(x/57,y/36)+.47*noise(x/11,y/7),eye=0
      for(const [a,b,w,h] of knots){
        if(abs(a-x)>w*4)continue
        const u=(x-a)/w,v=(t-b)/h,r=hypot(u,v)
        t-=v*h*1.4*exp(-r*r*.32)
        eye+=exp(-r*r*1.8)*63+bell((r-1.07)*5)*20-bell((r-1.28)*7)*23
      }
      const p=pine(418+t*1.32+x*.071,x*.8+14*noise(x/81,y/57))-86
      const field=noise(x/107,t/31)+.43*noise(x/43,t/8)+.19*noise(x/24,t/3)+dust*.22
      const inner=smooth(-.32,.14,field+p*.008)
      const fibre=noise(x/66,t/4)*14+noise(x/21,t/1.38)*15+noise(x/7,t/.83)*12
      const split=48*smooth(.53,.89,noise(x/110,t/1.91)+dust*.15)
      const growth=abs(sin(t*.32+.9*noise(x/93,t/23)))
      const scrape=24*bell((field+.12)*8)+6*noise(x/34,t/1.55)
      const tone=90+12*noise(x/161,t/68)+fibre-split-eye+scrape+dust*33
      const lit=mix(59+1.28*p+fibre*.44+dust*16,tone+13+p*.27,inner)
      return [lit*1.165+6,lit*.93+2,lit*.725+3,108+inner*37+fibre+scrape-split-eye+p*.72,213-inner*39+fibre*.38+dust*32]
    })
    // Fine fracture fans on a dark, mottled stone. The larger flake
    // scars and cutting bevel are shaped directly in the mesh.
    chart(0,344,744,816,(x,y,dust)=>{
      const grain=rock(x+77,y+301)-72
      const v=y+noise(x*.009,y*.014)*30+noise(x*.04,y*.037)*3
      const mottling=16*noise(x/69,v/48)+13*noise(x/22,v/17)+10*noise(x/6,v/5)
      const flake=noise(x/25,v/29)+.24*noise(x*.15,v*.16)
      const fracture=smooth(.035,0,abs(flake))*(35*noise(x/32,y/16)+14)
      const mineral=smooth(.54,.83,noise(x/49,v/5)+dust*.4)*27
      const inclusion=smooth(26,74,grain)
      const ripple=sin(.71*hypot(x+24,v-215)+3*noise(x/59,y/65))
      const vein=y-109-.54*x+16*noise(x/43,y/65)+4*noise(x/11,y/31)+1.8*noise(x/4,y/4)
      const quartz=(bell(vein/1.87)+.53*bell((vein+37-.21*x)/1.29))*(52+noise(x/21,y/16)*34)
      const polish=1-smooth(69,117,x-44*((y-245)/208)**2+noise(x/51,v/37)*9)
      const hone=noise(x/30,(y-.34*x)/1.1)*16+noise(x/13,(y-.21*x)/.76)*13
      const patina=grain*.26+dust*28+mottling+mineral+fracture
      const l=72+patina*(1-.6*polish)+(23+hone)*polish+quartz+ripple*3
      const warm=noise(x/39,y/31)*3+inclusion*9+.23*quartz
      return [l*.985+warm,l,l*.988-warm,119+patina*(1-.84*polish)+hone*polish*.52+ripple*3,
        141+inclusion*30+noise(x/47,v/60)*31+mineral+dust*28-57*polish]
    })
    // Cracked crosscut on the haft. Use off-centre, distorted rings.
    chart(744,344,n,624,(x,y,dust)=>{
      const dx=x-164,dy=y-117,r=hypot(dx,dy),a=atan2(dy,dx)
      const band=r+2.2*noise(x/29,y/28)+3*cos(a*3)+dust*1.82
      const ring=abs(sin(.243*band+.9*sin(band*.064)))
      const check=smooth(34,130,r)*smooth(.055,0,abs(sin(a*3+noise(x/56,y/32)*.15)))
      const l=127+noise(x/16,y/11)*16+ring*20+dust*66-check*95
      return [l*1.1,l*.89,l*.64,76+ring*42+dust*68-check*112,208+dust*25]
    })
    // Edge around the sides of the stone.
    chart(744,624,n,816,(x,y,dust)=>{
      const l=rock(x+520,y+436)*.54+61+noise(x/25,y/20)*20+42*dust
      return [l*.97,l,l*1.013,l+27,172+28*dust]
    })
    // Rope chart. One wrap around the cord crosses three plies. Each
    // ply has fine strands running counter to the main twist.
    chart(0,816,n,896,(x,y,dust)=>{
      const phase=tau*(x/25+3*(y-8)/64)+noise(x/16,y/17)*.24
      const edge=sqrt(.5+.5*cos(phase))
      const fibre=(y-8)-2.5*sin(phase)+.46*noise(x/16,y/6)
      const yarn=17*noise(x/15,fibre/1.65)+9*noise(x/5,fibre/.9)
      const l=76+edge*74+yarn+noise(x/33,y/30)*19+dust*42
      return [l*1.1,l*.94,l*.73,61+edge*105+yarn*1.15+dust*36,204+28*dust]
    })
    // Compressed hide on the grip. Dark centre, frayed edges and
    // uneven creases where the strip folds around the base.
    chart(0,896,n,n,(x,y,dust)=>{
      const fold=y+noise(x/47,y/15)*13+2*noise(x/7,y/11)
      const p=13*noise(x/64,fold/18)+9*noise(x/9,fold/4)+18*noise(x/31,fold/1.7)
      const l=70+p+25*dust+smooth(41,56,abs(y-64))*29
      return [l*1.17,l*.85,l*.64,114+p*1.44+dust*58,154+p+dust*36]
    })
    return [albedo,relief].map(map=>{
      ctx.putImageData(map,0,0)
      return ctx.canvas.toDataURL('image/webp',map===albedo?.88:.85).split(',')[1]
    })
  },['../trees/pine-bark.jpg','../land/lichen_rock.jpg'].map(name=>
    'data:image/jpeg;base64,'+readFileSync(new URL(name,import.meta.url)).toString('base64')))
  for(const [i,name] of ['axe','axe-relief'].entries())
    writeFileSync(new URL(name+'.webp',import.meta.url),Buffer.from(maps[i],'base64'))
}finally{await browser.close()}
