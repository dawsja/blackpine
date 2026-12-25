import {W,H,bar,ink} from './laptop-os.js'
import {ruralRoads} from './road-network.js'
import {roads as streets} from './urban-roads.js'
import {cabins,posts,eastFence,southFence} from './land.js'
import {snowCover,ridgeName} from './winter.js'
import {clockText} from './simulation.js'

// Draws the pages of laptop-os.js. Nothing in here decides anything.
const {PI,min,max,round,floor,sin,cos,abs}=Math
export const fonts={head:"600 {}px 'Barlow Condensed',Arial,sans-serif",body:'500 {}px Barlow,Arial,sans-serif',bold:'600 {}px Barlow,Arial,sans-serif'}
export const fontOf=(name,size)=>(fonts[name]??fonts.body).replace('{}',size)

// ---- The valley, surveyed
export const chart={x:1014,y:531,k:1}
const X=x=>chart.x+x*chart.k,Y=z=>chart.y+z*chart.k
const west=-570,east=586,north=-530,south=470
const valleyCache=new WeakMap()
export function drawValley(c,land){
  c.fillStyle='#0a1316';c.fillRect(0,0,W,H)
  // Height tint with light from the north-west.
  const cell=2,nx=(east-west)/cell+1,nz=(south-north)/cell+1
  let cached=valleyCache.get(land)
  if(!cached){
    const heights=new Float32Array(nx*nz)
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++)heights[j*nx+i]=land.height(west+i*cell,north+j*cell)
    cached={heights,low:null}
    valleyCache.set(land,cached)
  }
  const {heights}=cached
  if(!cached.low&&c.canvas.ownerDocument){
    const low=c.canvas.ownerDocument.createElement('canvas')
    low.width=nx;low.height=nz
    const g=low.getContext('2d'),im=g.createImageData(nx,nz),d=im.data
    for(let j=0,k=0;j<nz;j++)for(let i=0;i<nx;i++,k+=4){
      const p=j*nx+i,h=heights[p],slope=(heights[p+(i<nx-1?1:0)]-heights[p-(i?1:0)])+(heights[p+(j<nz-1?nx:0)]-heights[p-(j?nx:0)])
      const lit=max(-1,min(1,slope*.2)),t=min(1,max(0,h/42))
      if(h<0){const s=min(1,-h/14);d[k]=17-8*s;d[k+1]=35-15*s;d[k+2]=40-15*s}
      else{
        const snow=snowCover(west+i*cell,north+j*cell)
        d[k]=25+20*t+lit*11+snow*38;d[k+1]=39+20*t+lit*13+snow*46;d[k+2]=33+12*t+lit*11+snow*70
      }
      d[k+3]=255
    }
    g.putImageData(im,0,0)
    cached.low=low
  }
  if(cached.low){
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high'
    c.drawImage(cached.low,X(west)-chart.k,Y(north)-chart.k,nx*cell*chart.k,nz*cell*chart.k)
  }
  // Contours by marching squares, one path for each weight of line.
  const step=2,s=step*cell*chart.k,trace=(level,path)=>{
    for(let j=0;j<nz-step;j+=step){
      const row=j*nx,row2=(j+step)*nx,y=Y(north+j*cell),ys=y+s
      for(let i=0;i<nx-step;i+=step){
        const a=heights[row+i]-level,b=heights[row+i+step]-level,e=heights[row2+i+step]-level,f=heights[row2+i]-level
        const n=(a>0)+(b>0)*2+(e>0)*4+(f>0)*8
        if(n===0||n===15)continue
        const x=X(west+i*cell),xs=x+s
        const tx=x+s*a/(a-b),ry=y+s*b/(b-e),bx=x+s*f/(f-e),ly=y+s*a/(a-f)
        if(n===1||n===14){path.moveTo(x,ly);path.lineTo(tx,y)}
        else if(n===2||n===13){path.moveTo(tx,y);path.lineTo(xs,ry)}
        else if(n===4||n===11){path.moveTo(xs,ry);path.lineTo(bx,ys)}
        else if(n===8||n===7){path.moveTo(bx,ys);path.lineTo(x,ly)}
        else if(n===3||n===12){path.moveTo(x,ly);path.lineTo(xs,ry)}
        else if(n===6||n===9){path.moveTo(tx,y);path.lineTo(bx,ys)}
        else if(n===5){path.moveTo(x,ly);path.lineTo(tx,y);path.moveTo(xs,ry);path.lineTo(bx,ys)}
        else{path.moveTo(tx,y);path.lineTo(xs,ry);path.moveTo(bx,ys);path.lineTo(x,ly)}
      }
    }
  }
  const stroke=(levels,style,width)=>{c.beginPath();for(const l of levels)trace(l+.01,c);c.strokeStyle=style;c.lineWidth=width;c.stroke()}
  const range=(a,b,n,skip)=>{const r=[];for(let v=a;v<=b;v+=n)if(!skip||v%skip)r.push(v);return r}
  c.lineCap=c.lineJoin='round'
  stroke([-12,-8,-4,-2],'#5d8d9a3d',1.1);stroke(range(5,80,5,25),'#a7c4ac4a',1.05);stroke(range(25,80,25),'#c5dcc48f',1.7);stroke([0],'#9fc9d0b0',2)
  // 100 m grid
  c.lineWidth=1;c.strokeStyle='#f7f4df16';c.beginPath()
  for(let i=-400;i<=500;i+=100){
    c.moveTo(X(i),Y(-390));c.lineTo(X(i),Y(390))
    if(i<=400){c.moveTo(X(-390),Y(i));c.lineTo(X(555),Y(i))}
  }
  c.stroke()
  const line=(points,style,width,dash=[])=>{
    c.beginPath();let pen=false
    for(const [x,z] of points){if(x>east||abs(z)>400||land.height(x,z)<.5){pen=false;continue}if(pen)c.lineTo(X(x),Y(z));else c.moveTo(X(x),Y(z));pen=true}
    c.strokeStyle=style;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([])
  }
  for(const r of ruralRoads)if(!r.dirt)line(r.points,'#0b110e',7.5)
  for(const s of streets)line([[s.x1,s.z1],[s.x2,s.z2]],'#0b110e',max(3,s.width*chart.k+2))
  for(const r of ruralRoads)line(r.points,r.dirt?'#d6b98a9c':'#e6c88c',r.dirt?1.8:3.4,r.dirt?[6,5]:[])
  for(const s of streets)line([[s.x1,s.z1],[s.x2,s.z2]],'#e6c88cb8',max(1.6,s.width*chart.k*.42))
  for(const {x,z} of cabins){c.fillStyle='#0b110e';c.fillRect(X(x)-5,Y(z)-5,10,10);c.fillStyle='#f7f4dfd0';c.fillRect(X(x)-3,Y(z)-3,6,6)}
  for(const {x,z} of posts){c.strokeStyle='#ffcf82';c.lineWidth=2;c.strokeRect(X(x)-8,Y(z)-8,16,16);c.beginPath();c.moveTo(X(x)-8,Y(z)-8);c.lineTo(X(x)+8,Y(z)+8);c.moveTo(X(x)+8,Y(z)-8);c.lineTo(X(x)-8,Y(z)+8);c.stroke()}
  // The quarantine line.
  c.beginPath();for(let z=-390;z<=381;z+=6)c.lineTo(X(eastFence(z)),Y(z))
  for(let x=380;x>=-390;x-=6)c.lineTo(X(x),Y(southFence(x)))
  c.lineTo(X(-390),Y(-390));c.closePath();c.strokeStyle='#c4523f';c.lineWidth=2.4;c.setLineDash([12,7]);c.stroke();c.setLineDash([])
  c.textAlign='center';c.textBaseline='middle'
  for(const [x,z,name] of [[-137,-262,'PORT BLACKPINE'],[158,-172,'MILL CREEK'],[163,138,'CEDAR BEND'],[-262,176,'PIER 7'],[446,-4,ridgeName.toUpperCase()]]){
    c.font=fontOf('head',25);spaced(c,2.5)
    c.lineWidth=7;c.strokeStyle='#0c1512e0';c.strokeText(name,X(x),Y(z));c.fillStyle='#f7f4df';c.fillText(name,X(x),Y(z))
  }
  spaced(c,0);c.font=fontOf('head',19);c.fillStyle='#aeb8aa9c'
  for(let i=0;i<10;i++){
    c.fillText('ABCDEFGHIJ'[i],X(i*100-350),Y(-390)+15)
    if(i<8)c.fillText(String(i+1),X(-390)+13,Y(i*100-350))
  }
  const g=c.createRadialGradient(chart.x,chart.y,330,chart.x,chart.y,780);g.addColorStop(0,'#0000');g.addColorStop(1,'#050a08b8');c.fillStyle=g;c.fillRect(0,0,W,H)
}
const spaced=(c,n)=>{if('letterSpacing' in c)c.letterSpacing=n+'px'}

// ---- Small drawn signs, on a square of 2 x 2 around the middle.
const signs={
  play:c=>{c.moveTo(-.55,-.75);c.lineTo(.8,0);c.lineTo(-.55,.75);c.closePath()},
  back:c=>{c.moveTo(.4,-.75);c.lineTo(-.4,0);c.lineTo(.4,.75)},
  tick:c=>{c.moveTo(-.75,.05);c.lineTo(-.2,.6);c.lineTo(.8,-.6)},
  copy:c=>{c.rect(-.75,-.35,1,1.15);c.moveTo(-.35,-.35);c.lineTo(-.35,-.8);c.lineTo(.75,-.8);c.lineTo(.75,.4);c.lineTo(.25,.4)},
  chute:c=>{c.arc(0,-.15,.8,PI,0);c.quadraticCurveTo(.53,-.45,.27,-.15);c.quadraticCurveTo(0,-.45,-.27,-.15);c.quadraticCurveTo(-.53,-.45,-.8,-.15);c.lineTo(0,.8);c.lineTo(.8,-.15);c.moveTo(-.27,-.15);c.lineTo(0,.8);c.lineTo(.27,-.15)},
  mast:c=>{c.moveTo(0,-.25);c.lineTo(-.4,.85);c.moveTo(0,-.25);c.lineTo(.4,.85);c.moveTo(-.22,.35);c.lineTo(.22,.35);for(const s of [-1,1])for(const r of [.4,.75]){const a=s<0?PI*.75:-PI*.25;c.moveTo(cos(a)*r,-.4+sin(a)*r);c.arc(0,-.4,r,a,a+PI/2)}},
  link:c=>{c.moveTo(-.15,.35);c.lineTo(.35,-.15);c.moveTo(-.05,-.4);c.lineTo(.2,-.65);c.arc(.45,-.4,.36,-PI*.75,PI*.25);c.lineTo(.45,.1);c.moveTo(.05,.4);c.lineTo(-.2,.65);c.arc(-.45,.4,.36,PI*.25,PI*1.25);c.lineTo(-.45,-.1)},
  person:c=>{c.moveTo(.36,-.42);c.arc(0,-.42,.36,0,PI*2);c.moveTo(-.72,.82);c.quadraticCurveTo(-.7,.12,0,.12);c.quadraticCurveTo(.7,.12,.72,.82)},
  male:c=>{c.moveTo(.27,-.62);c.arc(0,-.62,.27,0,PI*2);c.moveTo(-.52,.3);c.lineTo(-.45,-.18);c.lineTo(.45,-.18);c.lineTo(.52,.3);c.moveTo(-.26,-.18);c.lineTo(-.24,.95);c.moveTo(.26,-.18);c.lineTo(.24,.95);c.moveTo(0,.4);c.lineTo(0,.95)},
  female:c=>{c.moveTo(.25,-.62);c.arc(0,-.62,.25,0,PI*2);c.moveTo(-.25,-.6);c.quadraticCurveTo(-.36,-.3,-.2,-.2);c.moveTo(-.46,.28);c.lineTo(-.33,-.18);c.lineTo(.33,-.18);c.lineTo(.46,.28);c.moveTo(-.24,-.18);c.quadraticCurveTo(-.08,.1,-.25,.38);c.lineTo(-.2,.95);c.moveTo(.24,-.18);c.quadraticCurveTo(.08,.1,.25,.38);c.lineTo(.2,.95);c.moveTo(0,.45);c.lineTo(0,.95)},
  dials:c=>{for(const [y,x] of [[-.55,.25],[0,-.35],[.55,.4]]){c.moveTo(-.8,y);c.lineTo(x-.17,y);c.moveTo(x+.17,y);c.lineTo(.8,y);c.moveTo(x+.17,y);c.arc(x,y,.17,0,PI*2)}},
  keys:c=>{c.roundRect(-.92,-.52,1.84,1.04,.12);for(let i=0;i<4;i++){c.moveTo(-.6+i*.4,-.2);c.lineTo(-.6+i*.4,-.19)}for(let i=0;i<4;i++){c.moveTo(-.6+i*.4,.04);c.lineTo(-.6+i*.4,.05)}c.moveTo(-.4,.28);c.lineTo(.4,.28)},
  page:c=>{c.moveTo(-.55,-.85);c.lineTo(.2,-.85);c.lineTo(.55,-.5);c.lineTo(.55,.85);c.lineTo(-.55,.85);c.closePath();for(const y of [-.25,.1,.45]){c.moveTo(-.27,y);c.lineTo(.27,y)}},
  out:c=>{c.moveTo(.05,-.8);c.lineTo(-.7,-.8);c.lineTo(-.7,.8);c.lineTo(.05,.8);c.moveTo(-.25,0);c.lineTo(.8,0);c.moveTo(.45,-.38);c.lineTo(.82,0);c.lineTo(.45,.38)},
  warn:c=>{c.moveTo(0,-.8);c.lineTo(.9,.75);c.lineTo(-.9,.75);c.closePath();c.moveTo(0,-.25);c.lineTo(0,.25);c.moveTo(0,.5);c.lineTo(0,.51)},
  wait:c=>{c.arc(0,0,.8,0,PI*2);c.moveTo(0,-.45);c.lineTo(0,.05);c.lineTo(.35,.25)}
}
export function sign(c,name,x,y,s,color,width=.17){
  c.save();c.translate(x,y);c.scale(s/2,s/2);c.beginPath();signs[name](c)
  c.lineWidth=width;c.lineCap=c.lineJoin='round'
  if(name==='play'){c.fillStyle=color;c.fill()}
  c.strokeStyle=color;c.stroke();c.restore()
}
function pine(c,x,y,s,color){
  c.fillStyle=color;c.beginPath()
  for(const [a,b] of [[0,-1],[.34,-.42],[.17,-.42],[.5,.06],[.25,.06],[.66,.6],[.1,.6],[.1,.95],[-.1,.95],[-.1,.6],[-.66,.6],[-.25,.06],[-.5,.06],[-.17,-.42],[-.34,-.42]])c.lineTo(x+a*s,y+b*s)
  c.closePath();c.fill()
}

export function createPainter(){
  let c=null,os=null
  const box=(x,y,w,h,r,fill,line,width=2)=>{
    c.beginPath();c.roundRect(x,y,w,h,r)
    if(fill){c.fillStyle=fill;c.fill()}
    if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke()}
  }
  function type(str,x,y,size,color,font='body',align='left',more={}){
    let s=size
    c.font=fontOf(font,s);c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=color
    spaced(c,more.track??0)
    const text=more.upper?String(str).toUpperCase():String(str)
    if(more.fit){const w=c.measureText(text).width;if(w>more.fit){s=floor(s*more.fit/w);c.font=fontOf(font,s)}}
    // Middled on the height of the capitals, so rows line up in any font.
    c.fillText(text,x,y+s*.35);spaced(c,0)
    return c.measureText(text).width
  }
  const measure=(str,size,font)=>{if(!c)return str.length*size*.5;c.font=fontOf(font,size);spaced(c,0);return c.measureText(str).width}
  const ring=w=>{if(os.outlined&&os.focus===w.id)box(w.x-7,w.y-7,w.w+14,w.h+14,10,null,ink.brass,4)}

  function button(w){
    const over=os.hover===w.id&&!w.disabled,held=os.pressed===w.id&&!w.disabled,{x,h}=w,y=w.y+(held?2:0)
    let fill='#1a2520',line='#34463c',color=ink.chalk,mark=ink.brass
    if(over){fill='#26362e';line='#6f7d68'}
    if(held){fill='#101814';line='#6f7d68'}
    if(w.tone==='main'){fill=held?'#cbb891':over?'#efddb6':ink.sand;line=over&&!held?ink.brass:null;color=mark=ink.dark}
    if(w.tone==='done'){fill=over?'#38553f':'#2b4433';line='#5c8464';color='#dcf0cf';mark=ink.green}
    if(w.tone==='risk'){color=ink.warn;mark=ink.warn;if(over){fill='#5b2a22';line='#b4604d';color=mark='#ffe3d6'}}
    if(w.tone==='quiet'){fill=over?'#3a2620':null;line=over?'#b4604d':'#4a5a50';color=over?'#ffd9cb':ink.dim}
    if(w.tone==='pick'&&w.on){fill=over?'#4d432b':'#3c3624';line=ink.brass;color='#fff6dc'}
    if(w.disabled){fill='#151d19';line='#27332c';color=mark='#7d8a80'}
    box(x,y,w.w,h,5,fill,line)
    // A thin light edge along the top. It disappears when the button is down.
    if(fill&&!held&&!w.disabled&&w.tone!=='quiet'){c.fillStyle=w.tone==='main'?'#ffffff8c':'#ffffff14';c.fillRect(x+4,y+1.5,w.w-8,2)}
    if(w.tone==='pick'&&w.on){c.fillStyle=ink.brass;c.fillRect(x,y+h-6,w.w,6)}
    ring(w)
    const cx=x+w.w/2,cy=y+h/2
    if(w.stack){
      const s=w.size??29
      sign(c,w.icon,cx,y+h*.36,h*.29,mark,.16);type(w.label,cx,y+h*.76,s,color,'head','center',{fit:w.w-14})
    }else if(w.lead){
      sign(c,w.icon,x+48,cy,w.big?38:34,mark,.17)
      const s=w.big?46:39
      type(w.label,x+94,w.sub&&w.big?cy-17:cy,s,color,'head')
      if(w.sub)type(w.sub,x+95,cy+25,24,w.tone==='main'?'#4a4a39':ink.dim,'bold')
    }else if(w.id==='back'||w.id==='leave'&&w.icon==='back'){
      sign(c,'back',x+30,cy,24,mark,.22);type(w.label,x+52,cy,31,color,'head')
    }else if(w.tone==='pick'){
      sign(c,w.icon,x+66,cy,72,w.on?ink.brass:ink.dim,.09);type(w.label,x+118,cy,44,color,'head')
      if(w.on)sign(c,'tick',x+w.w-44,cy,30,ink.brass,.22)
    }else{
      const s=w.size??(w.big?46:33)
      c.font=fontOf('head',s)
      const tw=min(w.w-30,c.measureText(w.label).width),gap=w.icon?s*1.15:0
      if(w.icon)sign(c,w.icon,cx-tw/2-gap*.18,cy,s*.82,mark,.17)
      type(w.label,cx+gap*.5,cy,s,color,'head','center',{fit:w.w-24})
    }
  }
  const row=w=>{
    const over=os.hover===w.id
    box(w.x,w.y,w.w,w.h,5,over?'#1f2c26':'#151e1a',over?'#4a5a50':'#26332c')
    type(w.label,w.x+22,w.y+w.h/2,29,ink.chalk,'bold','left',{fit:w.kind==='slide'?330:400})
    ring(w)
  }
  const widgets={
    button,
    slide(w){
      row(w)
      const {x,w:len}=w.track,y=w.y+w.h/2,t=(w.value-w.spec.min)/(w.spec.max-w.spec.min),held=os.pressed===w.id
      box(x,y-5,len,10,5,'#0a0f0d','#3a4b41',1.5);if(t>0)box(x,y-5,max(10,len*t),10,5,ink.brass)
      c.beginPath();c.arc(x+len*t,y,held?19:os.hover===w.id?18:16,0,PI*2);c.fillStyle=held?'#fff':ink.sand;c.fill();c.strokeStyle='#0c1210';c.lineWidth=3;c.stroke()
      type(w.text,w.x+w.w-20,y,33,ink.brass,'head','right')
    },
    step(w){
      row(w)
      const x=w.x+w.w-300,y=w.y+w.h/2,over=os.hover===w.id
      box(x,w.y+9,284,w.h-18,4,'#0c1210',over?'#6f7d68':'#3a4b41',1.5)
      type(w.text,x+142,y,32,ink.brass,'head','center')
      for(const s of [-1,1]){c.save();c.translate(x+142+s*112,y);c.scale(-s,1);sign(c,'back',0,0,22,over?ink.chalk:ink.dim,.24);c.restore()}
    },
    switch(w){
      row(w)
      const x=w.x+w.w-102,y=w.y+w.h/2-21
      type(w.value?'On':'Off',x-18,y+21,30,w.value?ink.brass:ink.faint,'head','right')
      box(x,y,82,42,21,w.value?'#8f7440':'#0c1210',w.value?ink.brass:'#4a5a50')
      c.beginPath();c.arc(x+(w.value?61:21),y+21,15,0,PI*2);c.fillStyle=w.value?'#fff2d4':'#8c988e';c.fill()
    },
    key(w){
      const over=os.hover===w.id,cy=w.y+w.h/2
      box(w.x,w.y,w.w,w.h,6,w.waiting?ink.sand:over?'#33453b':'#1d2924',null)
      c.beginPath();c.roundRect(w.x,w.y,w.w,w.h,6);c.lineWidth=2;c.strokeStyle=w.waiting?'#fff2d4':w.missing?'#f18c70a0':over?ink.brass:'#465a4e'
      if(w.empty&&!w.waiting)c.setLineDash([7,6]);c.stroke();c.setLineDash([])
      if(!w.empty&&!w.waiting){c.fillStyle='#0006';c.fillRect(w.x+3,w.y+w.h-6,w.w-6,4)}
      type(w.label,w.x+w.w/2,cy-1,w.label.length>10?26:30,w.waiting?ink.dark:w.missing?ink.warn:w.empty?ink.faint:ink.chalk,'head','center',{fit:w.w-18});ring(w)
    },
    code(w){
      // Two groups of three, as people read them out.
      const cw=156,gap=16,mid=44,left=w.x+(w.w-cw*6-gap*4-mid)/2
      for(let i=0;i<6;i++){
        const x=left+i*(cw+gap)+(i>2?mid-gap:0),ch=w.value[i],here=w.active&&i===min(5,w.value.length)&&w.value.length<6
        box(x,w.y,cw,w.h,7,ch?'#1b2621':'#0d1411',w.bad?ink.warn:here?ink.brass:ch?'#6f7d68':'#3a4b41',here||w.bad?4:2)
        if(ch)type(ch,x+cw/2,w.y+w.h/2,150,w.busy?ink.dim:ink.chalk,'head','center')
        else if(here&&os.caret){c.fillStyle=ink.brass;c.fillRect(x+cw/2-32,w.y+w.h-44,64,7)}
      }
      c.fillStyle='#6f7d68';c.fillRect(w.x+w.w/2-9,w.y+w.h/2-3,18,6)
    },
    field(w){
      const on=os.focus===w.id,over=os.hover===w.id
      box(w.x,w.y,w.w,w.h,6,on?'#0a100d':'#151e1a',on?ink.brass:over?'#6f7d68':'#3a4b41',on?4:2)
      const wide=type(w.value,w.x+28,w.y+w.h/2,62,ink.chalk,'head')
      if(on&&os.caret){c.fillStyle=ink.brass;c.fillRect(w.x+32+(w.value?wide:0),w.y+24,5,w.h-48)}
      type([...w.value].length+' / '+w.max,w.x+w.w-24,w.y+w.h/2,26,ink.faint,'head','right')
      if(!on)type('Click to change',w.x+w.w-110,w.y+w.h/2,24,ink.dim,'body','right')
    }
  }
  const blocks={
    text:o=>type(o.text,o.x,o.y,o.size,o.color,o.font??'body',o.align??'left',o),
    para(o){o.lines.forEach((l,i)=>{const y=o.y+o.size*.62+i*o.gap;if(y>-40&&y<H+40)type(l,o.x,y,o.size,o.color,o.font??'body',o.align??'left')})},
    panel(o){
      if(o.lift){c.save();c.shadowColor='#000c';c.shadowBlur=50;c.shadowOffsetY=16;box(o.x,o.y,o.w,o.h,8,'#16201b');c.restore()}
      if(o.w>=W||o.edge){c.fillStyle=o.fill;c.fillRect(o.x,o.y,o.w,o.h)}else box(o.x,o.y,o.w,o.h,6,o.fill??'#121a17e6',o.line??'#2c3b33',o.lift?3:2)
      if(o.edge){c.fillStyle='#ffcf8238';c.fillRect(o.x+o.w-2,o.y,2,o.h)}
    },
    rule(o){c.fillStyle='#ffcf8255';c.fillRect(o.x,o.y,o.w,2)},
    icon:o=>sign(c,o.name,o.x,o.y,o.s,o.color,.14),
    clip(o){c.save();c.beginPath();c.rect(o.x-12,o.y,o.w+24,o.h);c.clip()},
    unclip(){c.restore()},
    row(o){c.fillStyle='#ffffff14';c.fillRect(o.x,o.y+o.h+1,o.w,1.5);type(o.label,o.x+6,o.y+(o.note?25:38),30,ink.chalk,'bold');if(o.note)type(o.note,o.x+6,o.y+57,22,'#9da89d')},
    scroll(o){box(o.x,o.y,o.w,o.h,8,'#0a0f0d');const t=o.thumb;box(t.x+2,t.y,t.w-4,t.h,6,o.held?ink.brass:'#8b8f7b')},
    spin(o){
      for(let i=0;i<8;i++){const a=i/8*PI*2,k=((i-floor(os.now*14))%8+8)%8/7;c.globalAlpha=.15+.85*k;c.beginPath();c.arc(o.x+cos(a)*o.r,o.y+sin(a)*o.r,o.r*.17,0,PI*2);c.fillStyle=ink.brass;c.fill()}
      c.globalAlpha=1
    },
    code(o){
      const cw=(o.w-34-4*8)/6
      ;[...o.code??''].forEach((ch,i)=>{
        const x=o.x+i*(cw+8)+(i>2?26:0)
        box(x,o.y,cw,o.h,5,'#0a100d','#4d5f53');type(ch,x+cw/2,o.y+o.h/2,o.h*.86,ink.brass,'head','center')
      })
    },
    slot(o){
      const {x,y,w,h,player:p}=o,cy=y+h/2
      box(x,y,w,h,6,p?'#151e1ae6':'#101714b0',p?'#33453b':'#25322b')
      if(!p){c.globalAlpha=.35;c.fillStyle=o.colour;c.fillRect(x,y,8,h);c.globalAlpha=1;sign(c,'person',x+54,cy,38,'#4a5a50',.13);type('Waiting for player',x+96,cy,30,ink.faint,'body');return}
      c.fillStyle=o.colour;c.fillRect(x,y,10,h)
      sign(c,p.look==='female'?'female':'male',x+54,cy,62,p.away?ink.faint:o.colour,.1)
      const nw=type(p.name,x+96,cy-17,40,p.away?ink.faint:ink.chalk,'head')
      let tx=x+96+nw+16
      for(const [on,label,fill,ink2] of [[p.host,'HOST',ink.brass,ink.dark],[p.you,'YOU','#33453b',ink.chalk]])if(on){
        c.font=fontOf('head',22);const tw=c.measureText(label).width+18;box(tx,cy-32,tw,30,4,fill);type(label,tx+tw/2,cy-17,22,ink2,'head','center');tx+=tw+8
      }
      const good=p.host||p.ready,word=p.away?'Lost contact':p.host?'Ready to start':p.ready?'Ready':'Not ready'
      if(good&&!p.away)sign(c,'tick',x+108,cy+24,20,ink.green,.28);else sign(c,p.away?'warn':'wait',x+108,cy+24,22,p.away?ink.warn:ink.dim,.18)
      type(word,x+128,cy+24,24,p.away?ink.warn:good?ink.green:ink.dim,'bold')
      if(!p.you&&Number.isFinite(p.ping)&&!p.away){
        const bars=p.ping<70?3:p.ping<150?2:1,bx=x+330
        for(let i=0;i<3;i++){c.fillStyle=i<bars?bars===1?ink.warn:ink.dim:'#33453b';c.fillRect(bx+i*9,cy+30-i*6-8,6,8+i*6)}
        type(round(p.ping)+' ms',bx+36,cy+24,24,ink.dim)
      }
    },
    mate(o){
      const {x,y,w,h,player:p,view:v}=o,cy=y+h/2
      box(x,y,w,h,6,p?'#151e1af0':'#101714c0',p?'#33453b':'#25322b')
      c.globalAlpha=p?1:.35;c.fillStyle=o.colour;c.fillRect(x,y,10,h);c.globalAlpha=1
      if(!p){type('Waiting for player',x+40,cy,30,ink.faint);return}
      const bad=v&&(v.phase==='lost'||v.down)||p.away
      const nw=type(p.name,x+36,cy-20,42,v?.phase==='lost'?ink.faint:ink.chalk,'head')
      let tx=x+36+nw+16
      for(const [on,label,fill,ink2] of [[p.host,'HOST',ink.brass,ink.dark],[p.you,'YOU','#33453b',ink.chalk]])if(on){
        c.font=fontOf('head',22);const tw=c.measureText(label).width+18;box(tx,cy-35,tw,30,4,fill);type(label,tx+tw/2,cy-20,22,ink2,'head','center');tx+=tw+8
      }
      type(o.state,x+37,cy+25,25,bad?ink.warn:ink.dim,'bold')
      if(v&&v.phase!=='lost'){
        const hp=max(0,min(100,v.health??100)),bx=x+w-380,color=hp<35?ink.warn:o.colour
        for(let i=0;i<10;i++){c.fillStyle=i<Math.ceil(hp/10)?color:'#2a3831';c.fillRect(bx+i*28,cy-11,24,22)}
        type(round(hp),x+w-28,cy,38,hp<35?ink.warn:ink.chalk,'head','right')
      }
    },
    tag(o){
      c.font=fontOf('head',32);const tw=min(o.w,c.measureText(o.text).width+44)
      box(o.x-tw/2,o.y-23,tw,46,5,'#0b110ed8',o.colour);type(o.text,o.x,o.y,32,ink.chalk,'head','center',{fit:tw-24})
    },
    run(o){
      const {x,y,w,h,run:r}=o
      box(x,y,w,h,6,'#0c1210e6','#3a4b41')
      type('This run',x+26,y+36,25,ink.brass,'head','left',{upper:true,track:3})
      ;[['Alive',clockText(r.survived)],['Kills',r.kills],['Wave',r.wave],['Base',r.base||'None yet']].forEach(([name,value],i)=>{
        type(name,x+26,y+76+i*36,25,ink.dim,'bold');type(value,x+w-26,y+76+i*36,30,ink.chalk,'head','right',{fit:260})
      })
    },
    map(){
      const r=os.run
      if(os.page==='pause'&&r&&r.x<east&&r.x>west&&abs(r.z)<400){
        const x=X(r.x),y=Y(r.z)
        c.beginPath();c.arc(x,y,30,0,PI*2);c.fillStyle='#ffcf8226';c.fill();c.strokeStyle='#ffcf82a0';c.lineWidth=2;c.stroke()
        c.save();c.translate(x,y);c.rotate(-r.yaw);c.beginPath();c.moveTo(0,-19);c.lineTo(13,14);c.lineTo(0,6);c.lineTo(-13,14);c.closePath();c.fillStyle=ink.brass;c.strokeStyle='#0c1210';c.lineWidth=5;c.stroke();c.fill();c.restore()
      }
      if(os.page==='home'){
        const x=1330,y=944
        c.fillStyle='#0c1210c0';c.fillRect(x-20,y-34,242,62)
        for(let i=0;i<4;i++){c.fillStyle=i%2?'#4d5f53':ink.chalk;c.fillRect(x+i*25*chart.k,y+8,25*chart.k,7)}
        type('100 m',x,y-13,22,ink.dim,'head');type('5 m contours',x+202,y-13,22,ink.dim,'head','right')
      }
    },
    shot(o){
      // A window in the picture, with room for a caption under it. The figures
      // are laid in behind it.
      box(o.x,o.y,o.w,o.h+o.foot,6,'#121a17')
      c.save();c.globalCompositeOperation='destination-out';c.beginPath();c.roundRect(o.x,o.y,o.w,o.h,[6,6,0,0]);c.fill();c.restore();box(o.x,o.y,o.w,o.h+o.foot,6,null,'#3a4b41')
      if(!os.studio){const {figures}=os.layout().shot;figures.forEach((f,i)=>sign(c,f.look,o.x+o.w*(i+.5)/figures.length,o.y+o.h*.48,min(o.h*.7,o.w/figures.length),f.colour,.05))}
      if(o.note)type(o.note,o.x+o.w/2,o.y+o.h+o.foot/2,25,ink.dim,'body','center')
    },
    boot(o){
      c.fillStyle='#080c0a';c.fillRect(0,0,W,H)
      const e=min(1,o.at*3.2)
      c.globalAlpha=e;pine(c,W/2,392,104,ink.brass)
      type('Blackpine field terminal',W/2,574,60,ink.chalk,'head','center');type('Property of the resistance',W/2,634,27,ink.dim,'body','center')
      box(W/2-170,704,340,8,4,'#1b2621');box(W/2-170,704,max(8,340*min(1,o.at*1.08)),8,4,ink.brass);c.globalAlpha=1
    }
  }
  // Clock, link, squad and battery along the top.
  function status(){
    c.fillStyle='#080d0b';c.fillRect(0,0,W,bar);c.fillStyle='#ffcf8240';c.fillRect(0,bar-2,W,2)
    const y=bar/2-1,s=os.app.session
    pine(c,40,y,19,ink.brass);type('Field terminal 07',68,y,29,ink.chalk,'head')
    let x=W-34
    x-=type(os.app.clock??'',x,y,35,ink.chalk,'head','right')+34
    const {level,charging}=os.battery,low=level<.2&&!charging
    x-=type(round(level*100)+'%',x,y,27,low?ink.warn:ink.dim,'head','right')+10
    c.strokeStyle=low?ink.warn:ink.dim;c.lineWidth=2.5;c.strokeRect(x-42,y-11,38,22);c.fillStyle=low?ink.warn:ink.dim;c.fillRect(x-3,y-5,4,10);c.fillStyle=low?ink.warn:charging?ink.green:ink.chalk;c.fillRect(x-38,y-7,30*level,14)
    x-=76
    const n=os.players.length,on=os.linked
    if(on){x-=type(n+' / 4',x,y,29,ink.chalk,'head','right')+12;sign(c,'person',x-12,y,25,ink.brass,.17);x-=58}
    const waits=s&&(s.state==='opening'||s.state==='joining'),word=on?'Link open':waits?'Linking':s?.state==='lost'?'Link lost':'No link',tone=on?ink.green:waits?ink.brass:s?.state==='lost'?ink.warn:ink.faint
    x-=type(word,x,y,27,tone,'head','right')+14;sign(c,'mast',x-11,y+1,27,tone,.17)
  }
  function draw(ctx,scale,sheet,theOs,wall){
    c=ctx;os=theOs
    c.setTransform(scale,0,0,scale,0,0)
    if(sheet.page==='boot'){blocks.boot(sheet.blocks[0]);return}
    if(wall)c.drawImage(wall,0,0,W,H);else{c.fillStyle='#0a1316';c.fillRect(0,0,W,H)}
    const scrolled=sheet.widgets.filter(w=>w.clip),fixed=sheet.widgets.filter(w=>!w.clip)
    for(const b of sheet.blocks){
      if(b.t==='unclip')for(const w of scrolled)if(w.y<H&&w.y+w.h>0)widgets[w.kind](w)
      blocks[b.t](b)
    }
    for(const w of fixed)widgets[w.kind](w)
    status()
    if(sheet.modal){
      c.fillStyle='#060a08c4';c.fillRect(0,bar,W,H-bar)
      for(const b of sheet.modal)blocks[b.t](b)
      for(const w of sheet.live)widgets[w.kind](w)
    }
  }
  return {draw,measure,use(ctx){c=ctx}}
}
