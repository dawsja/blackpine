// Offline only. Keep the original CC0 district sheet as the source. Run with node from the project root when the painted charts change.
import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'
const dir=new URL('../urban/',import.meta.url)
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  const files=await page.evaluate(async data=>{
    const src=new Image()
    src.src=data
    await src.decode()
    function sheet(n){
      const c=document.createElement('canvas')
      c.width=c.height=n
      return c.getContext('2d',{willReadFrequently:true})
    }
    const g=sheet(4096)
    g.drawImage(src,0,0)
    const {sin,cos,abs,floor,hypot,exp,pow,max,min}=Math
    let seed=871891
    const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
    const grid=Float32Array.from({length:65536},()=>rand()-.5)
    const at=(x,y)=>grid[(x&255)+((y&255)<<8)]
    function noise(x,y){
      const u=floor(x),v=floor(y),a=x-u,b=y-v
      return (at(u,v)*(1-a)+a*at(u+1,v))*(1-b)+(at(u,v+1)*(1-a)+a*at(u+1,v+1))*b
    }
    function paint(u,v,n,fn){
      const im=g.createImageData(n,n)
      for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i+=4){
        const grain=(rand()-.5)*38+noise(x/4,y/4)*24+noise(x/13,y/13)*29+noise(x/55,y/55)*41
        im.data.set([...fn(x,y,grain),255],i)
      }
      g.putImageData(im,u,v)
    }
    // Axial bark fissures and knots in sawn pine.
    paint(3072,2560,512,(x,y,t)=>{
      let v=y+noise(x/63,y/43)*18+noise(x/19,y/22)*7+noise(x/6,y/9)*4
      const split=noise(x/79,v/9)+noise(x/37,v/3)*.56
      const h=153+t*1.6+noise(x/14,v)*55+split*125-85*max(0,1-abs(split-.24)*16)
      return [h+9,h-2,h-12]
    })
    paint(3584,2560,512,(x,y,t)=>{
      let v=y+noise(x/123,y/69)*15+noise(x/55,y/31)*5
      for(const [a,b] of [[102,130],[355,398],[287,235],[466,57]]){
        const d=hypot((x-a)*.38,y-b)
        v-=15*exp(-d*.044)
        t-=max(0,1-d*.068)*(245+85*sin(d*2))
      }
      const h=211+t*.54+noise(x/42,v*.7)*41+noise(x/82,v*.16)*49+13*sin(v*.87+sin(v*.37))
      return [h+15,h+3,h-10]
    })
    paint(0,3072,256,(x,y,t)=>{
      const u=x-135,v=y-118,a=Math.atan2(v,u)
      const d=hypot(u,v)+3*cos(a*5)+noise(x/23,y/23)*4
      const k=sin(d*.588+1.3*sin(.122*d)+noise(x/32,y/32)*1.6)
      let l=206+22*k-64*max(0,k)**6+t*.51-49*exp(-d/11)
      for(const [angle,start] of [[.8,46],[-2.07,79],[-.6,97],[2.65,53]]){
        if(d>start&&abs((a-angle)*d+t*.019+sin(d*.21))<.023*(d-start))l-=119
      }
      return [l+19,l+4,l-17]
    })
    for(let i=0;i<3;i++)paint(i===1?0:256,i?3328:3072,256,(x,y,t)=>{
      const thread=sin(1.57*x)*cos(1.57*y)+.72*sin(1.6*(x-y))
      const h=213+t*.85+thread*19
      const k=min(x,255-x,y,255-y)
      if(i===1){
        const u=abs((x%32)-16),v=abs((y%32)-16)
        const m=k<4||k>14&&k<19||k>26&&k<31||abs((u+v)-14)<2
        return m?[h+15,h-4,h-37]:k<24||abs(u-v)<3?[h*.33,h*.41,h*.43]:[h*.85,h*.49,h*.36]
      }
      if(i===2){
        const a=min(x%64,64-x%64),b=min(y%64,64-y%64)
        if(a===10||b===10)return [h*1.11,h*1.01,h*.86]
        const shade=(a<6?.84:1)*(b<6?.84:1)*(a<2||b<2?.78:1)
        return [h*shade,h*shade,h*shade]
      }
      return [h+6,h+4,h-2]
    })
    for(const worn of [true,false])paint(worn?512:3072,3072,worn?256:512,(x,y,t)=>{
      let h=(worn?182:235)+t*.61+noise(x/4,y/56)*15
      if(t+noise(x/21,y/19)*48>(worn?21:49))return [161+t*.5,104+t*.4,61+t*.5]
      return [h+3,h+3,h]
    })
    paint(768,3072,256,(x,y,t)=>{
      const grime=exp(-min(x,255-x,y,255-y)/14)
      const h=153-y*.28+t*.32+grime*(55+t)+noise(x/3,y/61)*12
      return [h+7,h+29,h+35]
    })
    const labels=[['#b58d43','DIESEL   /   20 L'],['#3a594e','RANGER  STATION'],['#77372a','KEEP  CLEAR'],['#343735','BP  •  7849']]
    labels.forEach(([bg,label],i)=>{
      g.fillStyle=bg;g.fillRect(512,3328+i*64,256,64)
      g.strokeStyle=g.fillStyle='#ede6d3';g.lineWidth=2;g.strokeRect(518,3334+i*64,244,52)
      g.font='bold 27px Arial';g.textAlign='center';g.fillText(label,640,3369+i*64,221)
    })
    for(let i=0;i<2800;i++){
      g.fillStyle=i%2?'#d9cfb852':'#1715154d';g.fillRect(512+rand()*255,3328+rand()*255,rand()*3,rand()**5*6+1)
    }
    paint(768,3328,256,(x,y,t)=>{
      let b=245-y*.23+t*.44
      for(let j=0;j<5;j++){
        const top=60+j*34+36*sin(j*3+x*.019)+noise(x/19,j)*24+noise(x/6,j)*12+noise(x,j)*j*6
        if(y>top)b=180-j*28+t*.76
      }
      return [b*1.08,b*1.03,b*.87]
    })
    // Scoured fir decking. Separate boards have different knots, cupping,
    // checks, iron stains and counterbored pairs of nails at the joists.
    paint(1536,2560,512,(x,y,t)=>{
      const j=floor(y/64),s=y%64,u=x+134*j
      const k=hypot((x-64-j*137%372)*.42,s-25-11*cos(j*8))
      const v=s+noise(u/91,j)*6+noise(u/34,y/13)*2-12*exp(-k*.085)
      const grain=noise(u/29,v*.83)+noise(u/67,v*.31)
      const seam=min(s,64-s),nail=hypot(min(x,512-x,abs(x-256))-9,min(s,64-s)-13)
      let h=181+25*sin(j*37)+t*.7+45*grain+9*sin(v*2.7)-106*exp(-k*.2)
      h-=max(0,1-abs(grain-.44)*26)*67+96*exp(-nail*.47)
      if(seam<1.7+noise(x/16,j))h*=.23
      else if(seam<3)h+=26
      return [h+12,h+3,h-9]
    })
    const legend=['TICKETS','RING  TOSS','CLAM  CHOWDER','PENNY  ARCADE','BAIT  &  ICE','BLACKPINE   •   PIER  7','LIFEGUARD','NORTH  SOUND  TACKLE',
      'FARMERS  MARKET','MILL  CREEK   +   CLINIC','VALLEY  DINER','MOTEL   •   VACANCY','CEDAR  BEND  LUMBER','TRUCK   SCALES','LOST   AT   SEA','GENERAL  STORE',
      'S H I R L E Y    A N N','W R E N','WN  4738  BP','PORT   BLACKPINE','UNLEADED   •   12 L','NORTH   SOUND','F/V    61029','WN  2096  KL']
    legend.forEach((label,i)=>{
      g.save();g.translate(i>=16?1024:3072+(i>>3)*512,2048+i%8*64)
      g.fillStyle=i>=16?['#163936','#1b3342','#183538','#293334','#85392b','#183538','#1d3033','#283640'][i-16]:['#9a3324','#274e59','#285851','#99462c'][i%4]
      g.fillRect(0,0,512,64)
      g.fillStyle=g.strokeStyle='#f0deb3';g.lineWidth=2;g.strokeRect(9,6,494,52)
      g.font='900 47px Georgia';g.textAlign='center'
      g.fillText(label,256,48,445)
      for(const x of [18,494])for(const y of [13,51]){
        g.fillStyle='#382e22';g.beginPath();g.arc(x,y,3,0,6.29);g.fill()
      }
      for(let n=0;n<1100;n++){
        g.fillStyle=n%2?'#131c1b47':'#ae866657'
        g.fillRect(rand()*512,rand()*64,1+rand()**4*8,1+rand()**7*4)
      }
      g.restore()
    })
    // Height / roughness / metalness in non-colour space. Resample once
    // offline so the WebGL render path can use standard Three.js materials.
    const n=1536,r=sheet(n)
    r.drawImage(g.canvas,0,0,n,n)
    const im=r.getImageData(0,0,n,n),d=im.data
    for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i+=4){
      const u=floor(x*8/n),v=floor(y*8/n)
      const tile=v<4?floor(u/2)+4*floor(v/2):8+(v-4)*8+u
      const l=(d[i]+d[i+1]+d[i+2])/3
      const pane=tile>=8&&tile<=21&&tile!==10&&tile!==14&&tile!==15&&tile!==19||tile===25&&x>=288&&y<1248
      const metal=tile===6||tile===10||tile===30||tile===14||tile===15||tile===25&&x<288&&y<1248
      const k=pane?.06:tile===30?.22:tile===0||tile===7?1.56:tile===5||tile===19?1.23:tile>=26?.35:.83
      const oxidation=d[i]-d[i+2]
      d[i]=128+(l-145)*k
      d[i+1]=(pane?58:metal?155:213)+(154-l)*.23+noise(x/9,y/9)*22
      d[i+2]=metal?max(8,103-oxidation*.89):pane?38:0
    }
    r.putImageData(im,0,0)
    return [g.canvas.toDataURL('image/webp',.91),r.canvas.toDataURL('image/webp',.81)]
  },'data:image/webp;base64,'+readFileSync(new URL('district-source.webp',dir)).toString('base64'))
  files.forEach((file,i)=>writeFileSync(new URL(i?'relief.webp':'district.webp',dir),Buffer.from(file.split(',')[1],'base64')))
}finally{await browser.close()}
