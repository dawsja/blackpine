import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {canvas,Kit} from './mesh.js'
import {brighten,fieldArm,takeEdge} from './arms-rig.js'
import {wear} from './textures/wear.js'
import {rng} from './land.js'
import {clockText,guns} from './simulation.js'
import {backpacks,columns} from './inventory.js'
import {leafPlan,card,cell} from './gear.js'
import {survivalPose,survivalStacks} from './models/survival-items.js'
import {isCaliberAmmo} from './survival-catalog.js'
import {freezing} from './survival-state.js'

// The open gear, held up like the field map. Every surface, pouch and item is
// an object under the same lens, and the player's own gloves are the pointer.
const {abs,sin,cos,exp,min,max,PI,sqrt,hypot,round}=Math
const V=T.Vector3
const smooth=(a,b,x)=>{x=min(1,max(0,(x-a)/(b-a)));return x*x*(3-2*x)}
const ink='#2d3832',red='#a1392b',tau=PI*2
const type="'Barlow Condensed',Arial,sans-serif"
const looks={
  rig:{cloth:'#77714f',tape:'#5b573c',dark:'#2b2a1d',thread:'#b7ab80',shell:0x5c583e},
  loose:{cloth:'#77714f',tape:'#5b573c',dark:'#2b2a1d',thread:'#b7ab80',shell:0x5c583e},
  daypack:{cloth:'#5d676d',tape:'#2f4966',dark:'#1d2327',thread:'#9fb0bd',shell:0x2c4461},
  assault:{cloth:'#8b7a59',tape:'#6a5a3f',dark:'#33291b',thread:'#cbb78c',shell:0x7a6545},
  ruck:{cloth:'#6b705a',tape:'#454d35',dark:'#23271b',thread:'#a4a983',shell:0x4a5236},
  box:{cloth:'#96734a',tape:'#6b4e30',dark:'#2c1f12',thread:'#d9bd8a',shell:0x5d6046},
  woodCrate:{cloth:'#a58157',shell:0x694b32,rib:0x93734b,rough:.89,stamp:'N.W.   /   TIMBER   •   07'},
  metalBox:{cloth:'#9e3525',shell:0x63271c,rib:0xb54430,rough:.58,stamp:'NO. 36    •    STEEL'},
  woodDrawer:{cloth:'#805031',shell:0x53341f,rib:0x945f39,rough:.77,stamp:''},
  medTray:{cloth:'#c8d4be',shell:0x798f82,rib:0xdae1cb,rough:.48,stamp:'FIRST AID'},
  fridgeShelf:{cloth:'#c8d6dd',shell:0x82959d,rib:0xb2c4cb,rough:.37,stamp:'COLD STORAGE'},
  tacLocker:{cloth:'#505744',shell:0x303629,rib:0x606750,rough:.69,stamp:'B.P.   /   Q.M.     •     34–72'},
  trunkMat:{cloth:'#484745',shell:0x272724,rib:0x343534,rough:.96,stamp:''}
}
const bed=-.009,rim=.009
const isCell=p=>p.area==='bag'||p.area==='stash'
const isGun=p=>p.area==='gun'||p.area==='rack'
// The pistol and locker weapons sit over their labels. Long guns on the
// rig have space for the magazine beside the label.
const gunRise=p=>p.area==='rack'||p.i===2?.006:.001
// Half width of a leaf at a height, which gives it rounded corners.
function halfWidth(plan,y){
  const R=backpacks[plan.kind]?(y>0?.075:.034):.012,d=plan.h/2-abs(y)
  return plan.w/2-(d<R?R-sqrt(max(0,R*R-(R-d)**2)):0)
}
// Cloth is quilted: places sink in, the seams between them stand up.
function relief(plan,x,y){
  const wood=plan.kind==='box',side=min(halfWidth(plan,y)-abs(x),plan.h/2-abs(y))
  if(plan.interior){
    // A rolled perimeter falls away into the tray. The name plate sits
    // on a wider rear flange, clear of the hinge and the first partition.
    const top=plan.h/2-y,inside=min(side,top-.043)
    const lip=rim-.006*(1-smooth(0,.004,side))
    const well=smooth(.0105,.017,inside)
    return lip*(1-well)+bed*well
  }
  let z=wood?0:.0022*sin(x*17+1)*cos(y*13+.6)+.0011*sin(x*41-y*23)-.007*(1-smooth(0,.017,side))
  for(const p of plan.places){
    if(p.area==='sort'||p.area==='log'||p.area==='title'||p.area==='worn')continue
    const d=min(p.w/2-abs(x-p.x),p.h/2-abs(y-p.y))
    if(d>-.003)z-=smooth(-.003,wood?.0005:.004,d)*(wood?.009:isCell(p)?.0075:.004)
  }
  return z
}
function sheet(plan){
  const nx=plan.interior?192:132,ny=round(nx*plan.h/plan.w),pos=[],uv=[],tile=[],idx=[]
  for(let j=0;j<=ny;j++){
    const y=(j/ny-.5)*plan.h,hw=halfWidth(plan,y)
    for(let i=0;i<=nx;i++){
      const x=(i/nx*2-1)*hw
      pos.push(x,y,relief(plan,x,y));uv.push(x/plan.w+.5,y/plan.h+.5);tile.push(x*13,y*13)
      if(i&&j){const p=j*(nx+1)+i;idx.push(p-nx-2,p-nx-1,p,p-nx-2,p,p-1)}
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('uv1',new T.Float32BufferAttribute(tile,2))
  g.setIndex(idx);g.computeVertexNormals()
  return g
}
// A single worn finish under the contents. Coordinates below are texture
// pixels, with the same scale for a little medicine chest and a freight box.
function paintTray(plan,look,W,H,k){
  const {kind}=plan,wood=kind==='woodCrate'||kind==='woodDrawer',pale=kind==='fridgeShelf'||kind==='medTray'
  const steel=kind==='metalBox'||kind==='tacLocker'
  const left=round(k*.015),top=round(k*.058),width=W-left*2,height=H-top-left
  return canvas(W,H,c=>{
    const r=rng(743+kind.charCodeAt(2)*9+H)
    const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)}
    const line=(x,y,a,b,col,d=1)=>{
      c.strokeStyle=col;c.lineWidth=d;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke()
    }
    const oval=(x,y,w,h,color,angle=0)=>{
      c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,angle,0,tau);c.fill()
    }
    const fade=(x,y,w,h,col)=>{
      c.save();c.translate(x,y);c.scale(w,h)
      const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,col);g.addColorStop(1,'#0000')
      rect(-1,-1,2,2,g);c.restore()
    }
    const edge=(x,y,w,h,depth,strength)=>{
      for(const [u,v,dx,dy] of [[x,y,depth,0],[x+w,y,-depth,0],[x,y,0,depth*1.6],[x,y+h,0,-depth*.65]]){
        const g=c.createLinearGradient(u,v,u+dx,v+dy)
        g.addColorStop(0,strength);g.addColorStop(.4,'#0e0b0929');g.addColorStop(1,'#0000')
        rect(x,y,w,h,g)
      }
    }
    rect(0,0,W,H,look.cloth)
    if(wood){
      // Earlywood bands bend around knots. Saw kerfs run across the grain.
      for(let y=0;y<H;y+=158){
        rect(0,y,W,158,r()>.5?'#44270929':'#ffedb524')
        const knot=(.08+r()*.84)*W,v=y+42+r()*70
        for(let i=0;i<120;i++){
          const a=y+r()*158,b=(r()-.5)*17
          c.beginPath()
          for(let x=0;x<=W+12;x+=12){
            const d=Math.exp(-(((x-knot)/73)**2+((a-v)/37)**2))
            c.lineTo(x,a+sin(x/124+a*.05)*b*.41+Math.sign(a-v)*d*15+r()*1.3)
          }
          c.lineWidth=.5+r()*3.5;c.strokeStyle=r()>.45?'#30170328':'#ffefc22d';c.stroke()
        }
        for(let i=6;i>0;i--)oval(knot,v,i*5.6,i*1.82,i%2?'#3017069c':'#b2885a91',-.06)
        for(let i=0;i<160;i++){
          const x=W*r(),a=y+r()*155
          line(x,a,x-7,a+20*r(),'#2b150b1f',r()*2)
        }
        rect(0,y,W,6,'#211409ad');rect(0,y+6,W,3,'#ffe2a669')
      }
    }
    c.save();c.beginPath();c.roundRect(left,top,width,height,10);c.clip()
    if(kind==='woodDrawer'){
      rect(left+9,top+8,width-18,height-17,'#cfb786')
      // A curling edge and the outline of an old mug in the liner.
      for(let i=0;i<6;i++){
        c.strokeStyle='#754b2610';c.lineWidth=2+r()*5;c.beginPath();c.arc(342,top+185,111+r()*9,.4,5.6);c.stroke()
      }
      for(let j=0;j<3;j++){
        const x=159+j*57,y=H-137+r()*5
        for(let i=0;i<4;i++)line(x+i*10,y,x+i*10+4,y-32+r()*8,'#3c372b95',2)
        line(x-6,y-3,x+41,y-24,'#39342d99',2)
      }
      const g=c.createLinearGradient(left,H-left-72,left+74,H-left)
      g.addColorStop(0,'#3a2715');g.addColorStop(.4,'#fff1c5');g.addColorStop(1,'#83663c')
      c.fillStyle=g;c.beginPath();c.moveTo(left,H-left-84);c.lineTo(left+89,H-left);c.lineTo(left,H-left);c.fill()
    }else if(kind==='fridgeShelf'){
      rect(left,top,width,height,'#a1baca')
      for(let x=left+12;x<W-left;x+=29){
        rect(x+3,top,6,height,'#35495c44');rect(x,top,6,height,'#728b99');rect(x,top,3,height,'#eefaff')
      }
      for(let i=0;i<510;i++){
        const x=W*r(),y=H*r(),s=1+r()**4*8
        oval(x,y,s,s*1.1,'#38526947');oval(x,y+s*.24,s*.87,s*.75,'#c8ebf955')
        oval(x-s*.32,y-s*.35,s*.33,s*.25,'#f9ffffdf')
      }
      for(let i=0;i<55;i++)fade(r()*W,r()>.5?top:H-left,40+80*r(),50+145*r(),'#f4fbffb3')
    }else if(kind==='medTray'){
      rect(left,top,width,height,'#d3ded4')
      const x=W*.5,y=H-157
      rect(x-20,y-67,40,134,'#af392f96');rect(x-67,y-20,47,40,'#af392f96');rect(x+20,y-20,47,40,'#af392f96')
    }else if(kind==='metalBox'){
      rect(left,top,width,height,'#2d130e30')
      for(let i=0;i<90;i++){
        const x=r()*W,y=r()*H
        fade(x,y,18+r()*100,6+r()*75,'#241e126d')
        oval(x,y,1+r()*12,1+r()*6,'#251d1444',r()*PI)
      }
    }else if(kind==='tacLocker'){
      rect(left,top,width,height,'#363d32')
      rect(left,top,width,.058*k,'#737569')
      for(let i=0;i<9500;i++)oval(left+r()*width,top+r()*.057*k,1+r()*3,1+r()*3,i%2?'#0003':'#d9d6bc20')
      for(const p of plan.places.filter(isGun))for(const d of [-1,1]){
        const u=W/2+k*(p.x+d*p.w*.29)
        rect(u-16,top,32,.057*k,'#171b1899')
        for(let y=top;y<top+.057*k;y+=4)rect(u-15,y,30,2,'#98967a5c')
        for(let y=top;y<top+.057*k;y+=10)rect(u-12,y,2,5,'#ded1aa88')
      }
      for(let y=H-166;y<H-70;y+=24)for(let i=0;i<columns;i++){
        const x=99+i*.061*k
        rect(x,y,119,13,'#1d201a');rect(x,y-5,119,7,'#6b705b');rect(x,y+12,119,2,'#8a8974')
      }
    }else if(kind==='trunkMat'){
      for(let x=0;x<W;x+=14){
        rect(x,top,7,height,'#1e1d1c9a');rect(x+6,top,3,height,'#b2aba540')
      }
      for(const [radius,col,d] of [[351,'#221f1daf',29],[328,'#aba49d4f',6],[365,'#b6ac9c60',3]]){
        c.strokeStyle=col;c.lineWidth=d;c.beginPath();c.arc(W*.57,H+84,radius,PI,tau);c.stroke()
      }
    }
    // Contact darkening from the walls and the raised dividers.
    for(const p of plan.places)if(isGun(p)||isCell(p)){
      const x=W/2+(p.x-p.w/2)*k,y=H/2-(p.y+p.h/2)*k
      edge(x-5,y-5,p.w*k+10,p.h*k+10,steel?32:22,pale?'#37485668':'#190e09aa')
    }
    edge(left,top,width,height,68,pale?'#22303da8':'#110b07f3')
    for(let i=0;i<360;i++){
      const x=r()>.5?left+width*r():left+(r()>.5?width-1:1)+(r()-.5)*60
      const y=r()>.5?top+height*r():H-left-r()*45
      oval(x,y,.8+r()**3*(wood?12:5),1+r()*2,i%3?'#20160a46':'#ffebbc80',r()*PI)
    }
    c.restore()
    edge(0,0,W,H,15,'#100a08bf')
    // Through-paint chips favour exposed edges. The lower edge catches light.
    for(let i=0;i<(steel?1250:410);i++){
      const x=r()*W,y=i%3?r()*H:(i%2?12:H-12)+r()*18
      if(x>left&&x<W-left&&y>top&&y<H-left&&r()<.76)continue
      const len=r()**4*29,d=1+r()*3.3
      line(x,y+2,x+len,y-d+2,wood?'#fae1aa77':'#e8e7d991',d)
      line(x,y,x+len,y-d,wood?'#31211371':'#30241d9c',d)
    }
    for(let i=0;i<18500;i++){
      rect(r()*W,r()*H,1+r()*4,1+r()*2,i%2?'#0808051b':'#fff8de18')
    }
    const pull=plan.places.find(p=>p.area==='takeAll'),x=W/2+pull.x*k,y=H/2-pull.y*k,w=pull.w*k,h=pull.h*k
    rect(x-w/2+3,y-h/2+6,w,h,'#120e0bb0');rect(x-w/2,y-h/2,w,h,'#e3b667')
    for(let i=0;i<500;i++)rect(x-w/2+r()*(w-8),y-h/2+r()*h,6,1.8,i%2?'#62381430':'#ffe9b450')
    for(const s of [-1,1])for(let i=-4;i<=4;i++)rect(x+s*(w/2-12),y+i*9,3,6,'#654628ac')
    c.textAlign='center';c.textBaseline='middle';c.fillStyle='#211e16';c.font='700 55px '+type
    c.fillText('TAKE ALL',x,y+3,w-42)
    c.fillStyle=pale?'#2f443cba':'#f3ddbcb0';c.font='600 24px '+type
    c.fillText(look.stamp,W/2,H-21)
  })
}
// The flanges, folded seams and fasteners are solids. Bake each finish into
// one batch, including the raised dividers, so the wells cost no extra draws.
function hardware(plan,look){
  const {kind}=plan,w=plan.w/2,h=plan.h/2
  const wood=kind==='woodCrate'||kind==='woodDrawer',rubber=kind==='trunkMat',wire=kind==='fridgeShelf'
  const steel=kind==='tacLocker'||kind==='metalBox',chrome=wire?0xb6cace:wood?0x615042:0x83827a
  const k=new Kit({
    metal:new T.MeshStandardMaterial({vertexColors:true,roughness:.46,metalness:.48}),
    trim:new T.MeshStandardMaterial({vertexColors:true,roughness:look.rough,metalness:steel?.22:0})
  })
  // A dark outer shell seen in profile as the tray lifts.
  k.block(look.shell,0,0,bed-.004,plan.w-.004,plan.h-.004,.005,.002,'trim')
  const rib=(x,y,width,height)=>{
    const horizontal=width>height
    if(wire){
      k.tube(chrome,x,y,bed+.003,horizontal?.0017:.001,max(width,height),horizontal?'s':'y',10)
    }else{
      k.block(look.rib,x,y,bed+.003,width,height,.0075,.0016,'trim')
      if(steel)k.tube(0xb9a58c,x,y,bed+.0065,.00072,max(width,height),horizontal?'s':'y',8)
    }
  }
  for(const p of plan.places)if(isCell(p)||isGun(p)){
    const x=p.x-p.w/2,y=p.y+p.h/2
    if(x>-.149)rib(x-.0025,p.y,.004,p.h+.005)
    if(x<-.149&&isCell(p))rib(0,y+(p.i===0?.0045:.0025),.304,.004)
  }
  for(const side of [-1,1]){
    k.block(look.shell,side*(w-.005),0,bed+.003,.007,plan.h-.014,.023,.002,'trim')
    k.block(look.shell,0,side*(h-.005),bed+.003,plan.w-.014,.007,.023,.002,'trim')
    if(kind==='woodCrate'||steel){
      for(const end of [-1,1]){
        const x=side*(w-.008),y=end*(h-.008)
        k.block(chrome,x-side*.017,y,rim+.0006,.043,.010,.002,.0007)
        k.block(chrome,x,y-end*.023,rim+.0006,.010,.036,.002,.0007)
        for(const [dx,dy] of [[.005,0],[.032,0],[0,.032]]){
          const u=x-side*dx,v=y-end*dy
          k.tube(0x433a30,u,v,rim+.0016,.0034,.001,'x',12)
          k.tube(0xa89a83,u,v,rim+.0025,.0024,.0014,'x',8)
        }
      }
    }
    if(steel||kind==='woodCrate'||kind==='medTray'){
      // Rolled hinge leaves alternate along a common steel pin.
      const x=.093*side
      k.tube(0x544e40,x,h-.0005,rim,.0018,.055,'s',12)
      for(let i=-2;i<=2;i++)k.tube(i%2?chrome:look.rib,x+i*.010,h-.0005,rim,.0038,.0094,'s',12)
      k.block(chrome,x,-h+.001,.001,.035,.016,.014,.0016)
      k.block(0x393933,x,-h+.001,.008,.022,.009,.003,.001)
      k.block(0x998b70,x,-h+.001,.010,.017,.006,.003,.001)
    }else if(rubber){
      k.tube(0x292927,side*(w-.006),0,rim,.003,plan.h-.025,'y',10,.003,'trim')
      k.tube(0x292927,0,side*(h-.006),rim,.003,plan.w-.025,'s',10,.003,'trim')
    }
  }
  if(kind==='woodDrawer'){
    for(const side of [-1,1])k.block(0x796140,side*.045,-h,.002,.009,.024,.013,.002)
    k.tube(0xb39155,0,-h-.009,.004,.004,.104,'s',12)
  }
  return k.bake()
}
// Paint in metres on the leaf, y up. Stitching, worn edges, stencils.
function paint(plan){
  const look=looks[plan.kind],W=1152,k=W/plan.w,H=round(plan.h*k),wood=plan.kind==='box'
  if(plan.interior)return paintTray(plan,look,W,H,k)
  return canvas(W,H,c=>{
    const r=rng(31+plan.kind.length*7),X=x=>(x+plan.w/2)*k,Y=y=>(plan.h/2-y)*k
    const rect=(x,y,w,h,style)=>{c.fillStyle=style;c.fillRect(X(x-w/2),Y(y+h/2),w*k,h*k)}
    const seam=(x0,y0,x1,y1,color=look.thread)=>{
      c.strokeStyle='#0005';c.lineWidth=4.6;c.setLineDash([]);c.beginPath();c.moveTo(X(x0),Y(y0));c.lineTo(X(x1),Y(y1));c.stroke()
      c.strokeStyle=color;c.lineWidth=2.1;c.setLineDash([7.5,4.5]);c.stroke();c.setLineDash([])
    }
    c.fillStyle=look.cloth;c.fillRect(0,0,W,H)
    if(wood)for(let i=0;i<7;i++){
      // Pine boards with their own grain, running across.
      const y=i*H/7,h=H/7
      c.fillStyle=['#0000','#0000001c','#ffe8b414','#00000012'][i%4];c.fillRect(0,y,W,h)
      for(let j=0;j<46;j++){
        const v=y+r()*h,b=(r()-.5)*9
        c.strokeStyle=r()<.7?'#3b240f26':'#ffe9bb1f';c.lineWidth=.7+r()*2.2
        c.beginPath();c.moveTo(0,v);c.bezierCurveTo(W*.3,v+b,W*.6,v-b,W,v+b*.4);c.stroke()
      }
      c.fillStyle='#1a0f06a0';c.fillRect(0,y-1.5,W,3)
    }
    // Uneven dye, dust and handling.
    for(let i=0;i<90;i++){
      const x=r()*W,y=r()*H,s=40+r()*190,g=c.createRadialGradient(x,y,0,x,y,s)
      g.addColorStop(0,i%3?'#15120a0b':'#f1dfae0e');g.addColorStop(1,'#0000')
      c.fillStyle=g;c.fillRect(x-s,y-s,s*2,s*2)
    }
    for(let i=0;i<15000;i++){c.fillStyle=r()<.5?'#ffffff12':'#00000017';c.fillRect(r()*W,r()*H,1+r()*4,1+r()*1.3)}
    const cells=plan.places.filter(isCell),racks=plan.places.filter(isGun)
    if(cells.length&&!wood){
      // One panel of webbing carries the pouches.
      const x=plan.w/2-.011,t=max(...cells.map(p=>p.y+p.h/2))+.006,b=min(...cells.map(p=>p.y-p.h/2))-.006
      rect(0,(t+b)/2,x*2,t-b,look.tape)
      seam(-x+.003,t-.0022,x-.003,t-.0022);seam(-x+.003,b+.0022,x-.003,b+.0022)
    }
    for(const p of [...cells,...racks]){
      const x=X(p.x-p.w/2),y=Y(p.y+p.h/2),w=p.w*k,h=p.h*k
      // Keep a lighter backing behind dark weapons, including in the locker.
      c.fillStyle=isCell(p)?look.dark:'#0000002e';c.beginPath();c.roundRect(x,y,w,h,wood?3:11);c.fill()
      // Light falls in from above, so the upper inside edge is darkest.
      const g=c.createLinearGradient(0,y,0,y+h)
      g.addColorStop(0,'#000000a6');g.addColorStop(.32,'#00000030');g.addColorStop(1,wood?'#ffdba01c':'#fff3cf17')
      c.fillStyle=g;c.fill()
      c.strokeStyle='#00000070';c.lineWidth=3;c.stroke()
      if(isGun(p)&&!wood){
        // Rows of webbing with bar tacks behind the guns.
        for(let j=0;j<Math.floor(p.h/.019);j++){
          const v=p.y+p.h/2-.012-j*.019
          rect(p.x,v,p.w-.008,.0115,look.tape)
          seam(p.x-p.w/2+.005,v+.0045,p.x+p.w/2-.005,v+.0045);seam(p.x-p.w/2+.005,v-.0045,p.x+p.w/2-.005,v-.0045)
          for(let u=p.x-p.w/2+.02;u<p.x+p.w/2-.006;u+=.037)rect(u,v,.0017,.0108,look.thread+'b0')
        }
      }
    }
    if(!wood){
      // Edge binding follows the rounded outline.
      const line=(inset,color,width,dash)=>{
        c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash??[]);c.beginPath()
        for(let i=0;i<=120;i++){const y=-plan.h/2+inset+(plan.h-inset*2)*i/120,x=max(0,halfWidth(plan,y)-inset);c.lineTo(X(x),Y(y))}
        for(let i=120;i>=0;i--){const y=-plan.h/2+inset+(plan.h-inset*2)*i/120,x=max(0,halfWidth(plan,y)-inset);c.lineTo(X(-x),Y(y))}
        c.closePath();c.stroke();c.setLineDash([])
      }
      line(.0035,look.tape,24);line(.0074,look.thread,2.2,[8,5])
      if(backpacks[plan.kind]){line(.0024,'#101010',13);line(.0024,'#8b8779',6,[2.6,3.4])}
    }
    const text=(copy,x,y,size,style,align='center',font=type)=>{
      c.fillStyle=style;c.font='600 '+size*k+'px '+font;c.textAlign=align;c.textBaseline='middle';c.fillText(copy,X(x),Y(y))
    }
    for(const p of plan.places){
      if(p.area==='sort'){
        // Woven pull tab with a printed word.
        rect(p.x+.001,p.y-.0012,p.w,p.h,'#00000055');rect(p.x,p.y,p.w,p.h,'#d8c28e')
        for(let i=0;i<260;i++){c.fillStyle=i%2?'#ffffff1c':'#4a35131c';c.fillRect(X(p.x-p.w/2)+r()*p.w*k,Y(p.y+p.h/2)+r()*p.h*k,9,1.5)}
        seam(p.x-p.w/2+.003,p.y+p.h/2-.003,p.x-p.w/2+.003,p.y-p.h/2+.003,'#7b6536');seam(p.x+p.w/2-.003,p.y+p.h/2-.003,p.x+p.w/2-.003,p.y-p.h/2+.003,'#7b6536')
        text('SORT',p.x,p.y-.0005,.0155,ink)
      }else if(p.area==='worn'){
        const {name,cells:places}=backpacks[plan.kind]
        rect(p.x+.001,p.y-.0012,p.w,p.h,'#00000060');rect(p.x,p.y,p.w,p.h,'#1b1d19')
        c.strokeStyle='#d8c28e';c.lineWidth=3;c.strokeRect(X(p.x-p.w/2+.002),Y(p.y+p.h/2-.002),(p.w-.004)*k,(p.h-.004)*k)
        text(name.toUpperCase(),p.x,p.y+.0035,.0145,'#ead9ac');text(places+' PLACES',p.x,p.y-.0085,.0075,'#bdb08a')
        // A zipped pocket runs across below the patch.
        const z=p.y-p.h/2-.017,top=max(...cells.map(q=>q.y+q.h/2))+.014
        if(z>top){
          rect(0,z,plan.w-.07,.0085,look.tape);seam(-plan.w/2+.037,z+.0033,plan.w/2-.037,z+.0033);seam(-plan.w/2+.037,z-.0033,plan.w/2-.037,z-.0033)
          rect(0,z,plan.w-.078,.0034,'#0d0d0d')
          for(let x=-plan.w/2+.042;x<plan.w/2-.042;x+=.0019)rect(x,z,.001,.0024,'#97927f')
          rect(plan.w/2-.05,z,.007,.0068,'#8b8779');rect(plan.w/2-.05,z-.0095,.0036,.016,'#2c2d24')
        }
        // A mesh sleeve fills the lid above it.
        const t=plan.h/2-.024,b=p.y+p.h/2+.006
        if(t-b>.012){
          rect(0,(t+b)/2,plan.w-.11,t-b,'#0006')
          c.save();c.beginPath();c.rect(X(-plan.w/2+.055),Y(t),(plan.w-.11)*k,(t-b)*k);c.clip()
          c.strokeStyle='#0009';c.lineWidth=1.5;c.beginPath()
          const yt=Y(t)-5,yb=Y(t)+395
          for(let i=-60;i<60;i++){
            const mx=W/2+i*11
            c.moveTo(mx+200,yt);c.lineTo(mx-200,yb)
            c.moveTo(mx-200,yt);c.lineTo(mx+200,yb)
          }
          c.stroke();c.restore()
          rect(0,t,plan.w-.108,.005,'#141414');seam(-plan.w/2+.055,t,plan.w/2-.055,t,'#77776f')
        }
      }
    }
    if(wood){c.globalAlpha=.55;text('PROPERTY OF THE RESISTANCE',0,-plan.h/2+.0085,.0085,'#20160b');c.globalAlpha=1}
  })
}
// Containers can collect several packs' worth of the same rounds.
function numbers(){
  return canvas(2048,1280,(c,w,h)=>{
    c.scale(.5,.5)
    const r=rng(5),tw=w/16,th=h/16
    for(let n=0;n<1000;n++){
      const x=n%32*tw,y=Math.floor(n/32)*th
      c.fillStyle='#e6d8b2';c.beginPath();c.moveTo(x+6,y+5)
      for(let i=0;i<=8;i++)c.lineTo(x+6+r()*4,y+5+i*(th-10)/8)
      for(let i=8;i>=0;i--)c.lineTo(x+tw-6-r()*4,y+5+i*(th-10)/8)
      c.closePath();c.fill()
      for(let i=0;i<90;i++){c.fillStyle='#6b542a18';c.fillRect(x+10+r()*(tw-26),y+6+r()*(th-14),2+r()*12,1.4)}
      c.fillStyle='#26302a';c.font='700 70px '+type;c.textAlign='center';c.textBaseline='middle'
      c.fillText(String(n),x+tw/2,y+th/2+5,tw-22)
    }
  })
}
const redraw=(map,draw)=>{const c=map.image.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,map.image.width,map.image.height);draw(c,map.image.width,map.image.height);map.needsUpdate=true}
const paperCache=new Map()
function paper(c,w,h,seed=3){
  const iw=max(1,round(w)),ih=max(1,round(h)),doc=c.canvas?.ownerDocument
  if(doc){
    const key=iw+'x'+ih+'x'+seed
    let bg=paperCache.get(key)
    if(!bg){
      bg=doc.createElement('canvas');bg.width=iw;bg.height=ih
      const x=bg.getContext('2d'),r=rng(seed)
      x.fillStyle='#e7dcc0';x.fillRect(0,0,iw,ih)
      for(let i=0;i<iw*ih/900;i++){x.fillStyle=i%3?'#6b542a12':'#fff8e02c';x.fillRect(r()*iw,r()*ih,1+r()*9,1+r()*2)}
      const g=x.createLinearGradient(0,0,iw,ih);g.addColorStop(0,'#fff6dc33');g.addColorStop(1,'#5b431d2b');x.fillStyle=g;x.fillRect(0,0,iw,ih)
      x.strokeStyle='#6b542a55';x.lineWidth=3;x.strokeRect(1,1,iw-2,ih-2)
      paperCache.set(key,bg)
    }
    c.drawImage(bg,0,0,w,h)
    return
  }
  const r=rng(seed)
  c.fillStyle='#e7dcc0';c.fillRect(0,0,w,h)
  for(let i=0;i<w*h/900;i++){c.fillStyle=i%3?'#6b542a12':'#fff8e02c';c.fillRect(r()*w,r()*h,1+r()*9,1+r()*2)}
  const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#fff6dc33');g.addColorStop(1,'#5b431d2b');c.fillStyle=g;c.fillRect(0,0,w,h)
  c.strokeStyle='#6b542a55';c.lineWidth=3;c.strokeRect(1,1,w-2,h-2)
}

// Pin the upper edge. The lower corners curl away from the canvas, so both
// the log and the loose action slip catch the light along their edges.
function slipStock(){
  const stock=new T.PlaneGeometry(1,1,20,6),pos=stock.attributes.position
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i),v=.5-pos.getY(i)
    pos.setZ(i,v*(.0007*sin(15*u)+.002*(2*u)**8)+.0006*cos(17*u))
  }
  stock.computeVertexNormals()
  return stock
}

// How each kind stands in a pouch, and how a stack of it is arranged.
const corePose={venison:[1.07,-.22,.26],rabbit:[1.12,.19,-.36],med:[.5,-.24,0],ammo:[.42,-.24,0],wood:[.3,.42,.62],food:[.1,0,0],water:[.05,0,0],
  metal:[1.03,.19,.59],hardware:[1.1,.12,-.34],rock:[.84,.27,-.43],log:[.4,-.57,0,'YXZ'],
  // Face the fork and blades forward before tilting the handles up the pouch.
  stick:[1.26,.12,.63,'ZXY'],hatchet:[1.38,.06,.66,'ZXY'],axe:[1.38,.06,.66,'ZXY'],
  daypack:[0,-.3,0],assault:[0,-.3,0],ruck:[0,-.3,0]}
const pose={...corePose,...survivalPose}
const angleFor=id=>guns[id]?[0,0,0]:pose[id]??[.4,0,0]
const warmItems=[...Object.keys(corePose),...Object.keys(guns),'cloth','fiber','cleanWater','bandage']
const cuts=[[[0,0,0]],[[0,-.21,0],[.04,.2,-.18]],[[0,-.37,0],[-.05,.03,.06],[.07,.39,-.18]]]
const stacks={...survivalStacks,venison:cuts,rabbit:cuts,
  food:[[[0,0,0]],[[-.32,0,0],[.32,.06,-.2]],[[0,0,.25],[-.42,.36,-.2],[.42,.36,-.2]]],
  water:[[[0,0,0]],[[-.55,0,0],[.55,.03,-.1]],[[-1,0,0],[0,.03,-.2],[1,0,0]]],
  med:[[[0,0,0]],[[0,0,0],[.04,.66,0]],[[0,0,0],[.05,.66,0],[-.04,1.32,0]]]
}

function condition(state){
  if(!state||state.survivalMode===false)return ''
  const wet=state.wetness>.75?'SOAKED':state.wetness>.12?'DAMP':'DRY'
  const cold=state.cold>freezing?'FREEZING':state.cold>.22?'CHILLY':'WARM'
  const coat={oilskin:'OILSKIN',hideWrap:'HIDE',parka:'PARKA'}[state.wornOuter]
  const lamp=state.wornHead==='headlamp'?'HEADLAMP':''
  return [wet,cold,state.fatigue>.5?'TIRED':'RESTED',[coat,lamp].filter(Boolean).join(' / ')].join('|')
}
function logSlip(c,w,h,values,exposure,collected){
  paper(c,w,h,7)
  c.textBaseline='middle';c.textAlign='left'
  // Space for the brass tacks at the short ends of the slip.
  for(const x of [26,w-26]){
    const brass=c.createRadialGradient(x-4,17,1,x,21,15)
    brass.addColorStop(0,'#fff3be');brass.addColorStop(.39,'#b9914b');brass.addColorStop(.8,'#563d20');brass.addColorStop(1,'#32241755')
    c.fillStyle=brass;c.beginPath();c.arc(x,21,15,0,tau);c.fill()
  }
  const y=exposure?h*.28:h*.51
  for(const [i,[name,x,dx,maxWidth]] of [['TIME',45,88,127],['ALIVE',292,98,206],['KILLS',639,89,77],['WAVE',842,82,56]].entries()){
    c.fillStyle=ink;c.font='600 41px '+type;c.fillText(name,x,y,dx-9)
    c.fillStyle=red;c.font='600 55px '+type;c.fillText(String(values[i]),x+dx,y,maxWidth)
  }
  if(!exposure)return
  c.fillStyle='#8f44347a';c.fillRect(26,h*.51,w-52,2)
  const [wet,cold,fatigue,worn]=exposure.split('|')
  c.font='600 48px '+type
  for(const [i,str] of [wet,cold,fatigue].entries()){
    c.fillStyle=['SOAKED','FREEZING','TIRED'].includes(str)?red:ink
    c.fillText(str,[42,236,453][i],h*.76,175)
  }
  if(worn||collected){
    const badge=worn||(collected===1?'1 FIELD NOTE':collected+' FIELD NOTES')
    c.translate(794,h*.76);c.rotate(-.018)
    c.strokeStyle=c.fillStyle='#285036';c.lineWidth=4;c.strokeRect(-166,-30,332,60)
    c.textAlign='center';c.font='600 43px '+type;c.fillText(badge,0,0,307)
  }
}

export function createGearView({hands,mats},model,environment,gear){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.012,3)
  scene.environment=environment??null;scene.environmentIntensity=.5
  const key=new T.DirectionalLight(0xffecd1,2.5),sky=new T.HemisphereLight(0xe5f1ff,0x8f8165,1.25)
  key.position.set(-1.1,2.3,2.1);scene.add(key,sky)
  const board=new T.Group();scene.add(board)
  const weave=wear().cloth.clone();weave.channel=1;weave.needsUpdate=true
  const leaves=new Map(),shared={
    back:new T.MeshStandardMaterial({roughness:.9,bumpMap:weave,bumpScale:.6,envMapIntensity:.4}),
    band:new T.MeshStandardMaterial({color:0x4a4632,roughness:.86,bumpMap:wear().cloth,bumpScale:.5})
  }
  const blob=canvas(64,64,(c,w)=>{const g=c.createRadialGradient(w/2,w/2,0,w/2,w/2,w/2);g.addColorStop(0,'#000c');g.addColorStop(.5,'#0006');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,0,w,w)})
  const shade=new T.MeshBasicMaterial({map:blob,transparent:true,depthWrite:false,opacity:.8})
  const plane=new T.PlaneGeometry(1,1)
  // Front of a pouch: a strip of cloth that swells around what is inside.
  const bandHeight=.0135
  const seam=canvas(256,64,c=>{
    c.fillStyle='#fff';c.fillRect(0,0,256,64)
    c.fillStyle='#6c6153';c.fillRect(0,14,256,3)
    const r=rng(322)
    for(let x=5;x<253;x+=13){
      c.fillStyle='#655b48';c.fillRect(x,11,10,5)
      c.fillStyle='#ffeebc';c.fillRect(x,10+r(),9,3)
    }
    for(const x of [6,243])for(let y=7;y<50;y+=4){
      c.fillStyle='#b2a37c';c.fillRect(x+r()*2,y,7,2)
    }
  })
  seam.channel=1
  const lip=(()=>{
    const pos=[],uv=[],stitch=[],col=[],idx=[],n=14,rows=[[0,0,.5],[.02,.45,.72],[.35,.92,.95],[.82,1,1],[.86,1.1,1.25],[.97,1.1,1.3],[1,.98,.8],[.97,.8,.25]]
    rows.forEach(([v,z,c],j)=>{for(let i=0;i<=n;i++){
      const u=i/n*2-1
      pos.push(u*.5,v,z*(1-abs(u)**3.2));uv.push(u*.36,v*.26);stitch.push(i/n,v);col.push(c,c,c)
      if(i&&j){const p=j*(n+1)+i;idx.push(p-n-2,p-n-1,p,p-n-2,p,p-1)}
    }})
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setAttribute('uv1',new T.Float32BufferAttribute(stitch,2))
    g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals()
    return g
  })()
  // Elastic that holds a gun down.
  const strap=(()=>{
    const pos=[],uv=[],idx=[],n=16
    for(let i=0;i<=n;i++)for(const u of [-.5,.5]){const v=i/n*2-1;pos.push(u,v*.5,(1-v**6));uv.push(u*.09,v*.5)}
    for(let i=0;i<n;i++){const p=i*2;idx.push(p,p+1,p+3,p,p+3,p+2)}
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(idx);g.computeVertexNormals();return g
  })()
  const tags=new T.MeshStandardMaterial({map:numbers(),roughness:.95,transparent:true,alphaTest:.4,envMapIntensity:.3})
  tags.onBeforeCompile=sh=>{sh.vertexShader='attribute vec2 tile;\n'+sh.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=(uv+tile)/32.;')}
  const matrix=new T.Matrix4(),q0=new T.Quaternion(),a=new V(),b=new V(),tint=new T.Color()

  function leafFor(plan){
    const name=plan.kind+(plan.kind==='loose'?plan.places[0].i:plan.kind==='box'||plan.interior?plan.places.length:'')
    if(leaves.has(name))return leaves.get(name)
    const look=looks[plan.kind],group=new T.Group(),g=sheet(plan),wood=plan.kind==='box'
    const map=paint(plan)
    const front=new T.Mesh(g,new T.MeshStandardMaterial({map,bumpMap:plan.interior?map:weave,bumpScale:plan.interior?.24:wood?.12:.75,roughness:look.rough??.93,envMapIntensity:.35}))
    // The outside of the pack shows while it swings open.
    const back=new T.Mesh(g,shared.back.clone());back.material.color.set(look.shell);back.material.side=T.BackSide
    back.position.z=-.004
    front.updateMatrix();front.matrixAutoUpdate=false;back.updateMatrix();back.matrixAutoUpdate=false
    group.add(front,back)
    if(plan.interior){
      group.name=plan.kind
      group.visible=false
      group.add(hardware(plan,look))
    }
    const cells=plan.places.filter(isCell),racks=plan.places.filter(isGun)
    const cellIndex=new Map()
    for(let i=0;i<cells.length;i++)cellIndex.set(cells[i].x+','+cells[i].y,i)
    const lips=new T.InstancedMesh(lip,new T.MeshStandardMaterial({color:look.cloth,map:seam,vertexColors:true,roughness:.93,bumpMap:wear().cloth,bumpScale:.7,envMapIntensity:.35,side:T.DoubleSide}),max(1,cells.length))
    const count=new T.InstancedMesh(new T.PlaneGeometry(.0185,.0116),tags,max(1,cells.length))
    count.geometry.setAttribute('tile',new T.InstancedBufferAttribute(new Float32Array(max(1,cells.length)*2),2))
    const straps=new T.InstancedMesh(strap,shared.band,max(1,racks.length*2))
    const shadows=new T.InstancedMesh(plane,shade,cells.length+racks.length)
    for(const m of [lips,count,straps,shadows]){m.frustumCulled=false;m.matrixAutoUpdate=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);group.add(m)}
    if(plan.interior)lips.visible=straps.visible=false
    count.renderOrder=3;shadows.renderOrder=1
    const names=racks.map(p=>{
      const w=min(p.w-.008,.118),h=.013,map=canvas(round(44*w/h),44,()=>{})
      const m=new T.Mesh(plane,new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:.95,envMapIntensity:.3}))
      m.scale.set(w,h,1);m.position.set(p.x+p.w/2-w/2-.003,p.y-p.h/2+.0085,plan.interior?bed+.002:wood?.001:.015);m.renderOrder=4
      m.updateMatrix();m.matrixAutoUpdate=false
      group.add(m);return {map,mesh:m,text:''}
    })
    const notes=['log','title'].map(area=>plan.places.find(p=>p.area===area)).filter(Boolean).map(p=>{
      const map=canvas(1000,round(1000*p.h/p.w),()=>{}),m=new T.Mesh(slipStock(),new T.MeshStandardMaterial({map,roughness:.95,envMapIntensity:.3}))
      m.scale.set(p.w,p.h,1);m.position.set(p.x,p.y,plan.interior?rim+.0016:.0045);m.rotation.z=p.area==='log'?.008:0;m.updateMatrix();m.matrixAutoUpdate=false;group.add(m)
      const s=new T.Mesh(plane,shade);s.scale.set(p.w*1.12,p.h*1.6,1);s.position.set(p.x+.002,p.y-.003,plan.interior?rim+.0006:.003);s.renderOrder=1;s.updateMatrix();s.matrixAutoUpdate=false;group.add(s)
      return {map,area:p.area,text:'',s0:null,s1:null,s2:null,s3:null}
    })
    const leaf={plan,group,lips,count,straps,shadows,cells,racks,cellIndex,live:new Array(cells.length).fill(null),dirty:true,wasActive:false,names,notes,show:0,x:0}
    board.add(group);leaves.set(name,leaf)
    return leaf
  }

  // A bundle of real items, scaled to sit in its pouch. Kept shallow there
  // and restored to full depth once it is in the hand.
  const sizes=new Map()
  function sizeOf(id){
    if(!sizes.has(id)){
      // Share the pickup's geometry and atlas. Pose one private clone
      // per item type and reuse it for every arrangement of that stack.
      const o=model({id})
      o.rotation.set(...angleFor(id))
      o.position.set(0,0,0);o.updateMatrix();o.updateMatrixWorld(true)
      const box=new T.Box3().setFromObject(o,true),size=box.getSize(new V()),mid=box.getCenter(new V())
      sizes.set(id,{size,mid,source:o})
    }
    return sizes.get(id)
  }
  // Baked once per kind and stack size. Each copy then costs one draw per
  // material, however many cans are in it.
  const baked=new Map()
  function bundle(id,n){
    const name=id+n
    if(!baked.has(name)){
      const {size,mid,source}=sizeOf(id),spots=stacks[id]?.[n-1]??[[0,0,0]],bins=new Map()
      let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,back=.5
      for(const [x,y,z] of spots){
        back=max(back,.5-z)
        const px=x*size.x,py=y*size.y
        source.position.set(px,py,z*size.z).sub(mid)
        source.updateMatrix();source.updateMatrixWorld(true)
        source.traverse(m=>{
          if(!m.isMesh)return
          let g=m.geometry.clone().applyMatrix4(m.matrixWorld)
          if(g.index)g=g.toNonIndexed()
          if(!bins.has(m.material))bins.set(m.material,[])
          bins.get(m.material).push(g)
        })
        x0=min(x0,px-size.x/2);x1=max(x1,px+size.x/2);y0=min(y0,py-size.y/2);y1=max(y1,py+size.y/2)
      }
      const root=new T.Group()
      for(const [material,list] of bins){
        // Parts of one material may carry different extras, such as a second UV.
        const keep=Object.keys(list[0].attributes).filter(k=>list.every(g=>g.attributes[k]?.itemSize===list[0].attributes[k].itemSize))
        for(const g of list){for(const k of Object.keys(g.attributes))if(!keep.includes(k))g.deleteAttribute(k);g.morphAttributes={}}
        const g=list.length>1?mergeGeometries(list):list[0]
        g.translate(-(x0+x1)/2,-(y0+y1)/2,0)
        const mesh=new T.Mesh(g,material);mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;root.add(mesh)
      }
      baked.set(name,{root,w:x1-x0,h:y1-y0,d:size.z,back:back*size.z})
    }
    const kept=baked.get(name)
    return {...kept,root:kept.root.clone()}
  }
  const items=new Map(),flights=[]
  const holding='held'
  function setBundle(o,id,n){
    const next=bundle(id,n)
    o.group?.removeFromParent()
    next.root.position.copy(o.group?.position??a.set(0,0,0));next.root.scale.copy(o.group?.scale??a.set(0,0,0))
    o.group=next.root;o.size=next;o.id=id;o.n=n;board.add(o.group)
    return o
  }
  // Bigger stacks look bigger, up to what the kind can show.
  // The band counts individual rounds. Keep one full-size, legible carton.
  const shown=(id,n)=>stacks[id]&&!isCaliberAmmo(id)?min(3,max(1,n)):1
  function wanted(){
    const list=[],{held,plan}=gear
    for(const p of plan.places){
      if(!isCell(p)&&!isGun(p))continue
      const item=gear.at(p)
      if(!item)continue
      const lifted=held&&held.ref.area===p.area&&held.ref.i===p.i,n=lifted?item.count-held.n:item.count
      if(lifted&&(n<=0||guns[item.id]))continue
      list.push({key:p.key,id:item.id,n:shown(item.id,n),place:p})
    }
    if(held)list.push({key:holding,id:held.id,n:shown(held.id,held.n)})
    return list
  }
  function reconcile(){
    const list=wanted(),free=new Map(items),missing=[]
    items.clear()
    for(const w of list){
      const o=free.get(w.key)
      if(o?.id===w.id){free.delete(w.key);items.set(w.key,Object.assign(o.n===w.n?o:setBundle(o,w.id,w.n),{place:w.place}))}
      else missing.push(w)
    }
    // Things that changed places slide over instead of blinking.
    for(const w of missing){
      const match=[...free].find(([,o])=>o.id===w.id&&o.n===w.n)??[...free].find(([,o])=>o.id===w.id)
      let o=match?.[1]
      if(o){free.delete(match[0]);if(o.n!==w.n)setBundle(o,w.id,w.n)}
      else{
        o=setBundle({},w.id,w.n)
        if(w.place){o.group.position.set(w.place.x,w.place.y,.01);o.fresh=true}
        else o.group.position.set(hand.u,hand.v,.03)
      }
      o.place=w.place;items.set(w.key,o)
    }
    for(const o of free.values())o.group.removeFromParent()
  }
  function fly(kind,id,ref){
    if(kind==='refuse'){hand.shake=1;return}
    const p=gear.plan.places.find(o=>o.area===ref?.area&&o.i===ref.i)
    if(kind!=='mouth'&&kind!=='drop'||!id)return
    const o=setBundle({},id,1)
    o.kind=kind;o.t=0;o.place=null
    o.group.position.set(p?.x??hand.u,p?.y??hand.v,.03)
    o.from=o.group.position.clone();flights.push(o)
  }
  gear.fx=fly

  // Hands. The thumb and index tips come from the glove itself, so an item
  // sits between them at any amount of curl.
  const palm=.0088,hand={u:0,v:0,shake:0}
  const tips=(()=>{
    const [mesh]=hands.freeL.children,p=mesh.geometry.attributes.position,m=mesh.geometry.morphAttributes.position[0]
    let i=0,t=0
    for(let j=0;j<p.count;j++){
      if(p.getZ(j)>2.3&&p.getZ(j)<5&&p.getX(j)>p.getX(i))i=j
      if(p.getZ(j)>p.getZ(t))t=j
    }
    const at=(o,j)=>new V(o.getX(j),o.getY(j),o.getZ(j)).multiplyScalar(palm)
    return {index:[at(p,i),at(m,i)],thumb:[at(p,t),at(m,t)]}
  })()
  const cloth=brighten(mats,1.5,null,0)
  const arms=[-1,1].map(side=>{
    const glove=hands.freeL.clone(),sleeve=fieldArm(cloth,side)
    glove.scale.setScalar(palm);glove.scale.x*=-side;sleeve.group.scale.setScalar(palm)
    for(const part of glove.children){part.material=part.material.clone();part.material.color.multiplyScalar(1.8);part.frustumCulled=false;part.matrixAutoUpdate=false}
    scene.add(glove,sleeve.group)
    const rest=new T.Object3D();rest.scale.setScalar(palm)
    return {side,glove,sleeve,rest,reach:0,curl:.025}
  })
  const shadow=new T.Mesh(plane,shade);shadow.renderOrder=2;board.add(shadow)
  const frame=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:0xffcf82,transparent:true,opacity:.92,depthTest:false,depthWrite:false}))
  frame.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(24),3))
  frame.geometry.setIndex([0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7])
  frame.frustumCulled=false;frame.renderOrder=6;board.add(frame)
  let framed=''
  const dot=new T.Mesh(new T.RingGeometry(.0013,.0024,24),new T.MeshBasicMaterial({color:0xfff6dc,transparent:true,depthTest:false,depthWrite:false}))
  dot.renderOrder=9;dot.frustumCulled=false;board.add(dot)
  // Paper card with the choices for one item.
  const slip=new T.Group(),slipMap=canvas(610,900,()=>{}),slipMat=new T.MeshStandardMaterial({map:slipMap,roughness:.95,envMapIntensity:.3})
  const slipSheet=new T.Mesh(slipStock(),slipMat),slipShade=new T.Mesh(plane,shade)
  slipShade.scale.set(1.16,1.14,1);slipShade.position.set(.02,-.03,-.004);slipShade.updateMatrix();slipShade.matrixAutoUpdate=false;slipSheet.matrixAutoUpdate=false
  slip.add(slipShade,slipSheet);slip.visible=false;board.add(slip)
  slipShade.renderOrder=7;slipSheet.renderOrder=8;slipSheet.material.transparent=true;slipSheet.material.depthTest=false
  let slipKey='',slipIn=0
  function drawCard(o){
    const next=o.title+o.info+o.list.map(l=>l[0]).join()+o.line
    if(next===slipKey)return
    slipKey=next
    const k=610/card.w,used=o.h*k
    redraw(slipMap,(c,w)=>{
      paper(c,w,used,11)
      const crease=c.createLinearGradient(w*.66,0,w*.79,0)
      for(const [t,col] of [[0,'#59422200'],[.45,'#6143281c'],[.51,'#fff6d55e'],[1,'#f8eedd00']])crease.addColorStop(t,col)
      c.fillStyle=crease;c.fillRect(0,0,w,used)
      c.fillStyle='#a1392b44';c.fillRect(29,card.title*k,2,used-card.title*k)
      c.fillStyle=ink;c.textBaseline='middle';c.textAlign='left'
      c.font='bold 54px Georgia,serif';c.fillText(o.title,34,card.title*k*(o.info?.32:.54),w-68)
      if(o.info){
        c.font='600 40px '+type;c.fillStyle=red
        c.fillText(o.info,35,card.title*k*.75,w-68)
      }
      c.strokeStyle='#2d383299';c.lineWidth=3;c.beginPath();c.moveTo(32,card.title*k*.95);c.lineTo(w-32,card.title*k*.95);c.stroke()
      o.list.forEach(([name],i)=>{
        const y=(card.title+card.row*(i+.5))*k,on=i===o.line
        c.fillStyle='#3956683a';c.fillRect(14,y+card.row*k*.5,w-28,2)
        if(on){c.fillStyle='#a1392b24';c.fillRect(18,y-card.row*k*.46,w-36,card.row*k*.92)}
        c.fillStyle=on?red:ink;c.font='600 57px '+type
        c.fillText(name,on?62:42,y+4,w-90)
        if(on){c.beginPath();c.moveTo(30,y-15);c.lineTo(52,y+2);c.lineTo(30,y+19);c.fill()}
      })
    })
    const {uv,position}=slipSheet.geometry.attributes
    for(let i=0;i<uv.count;i++)uv.setY(i,1-(.5-position.getY(i))*used/900)
    uv.needsUpdate=true
  }

  const cursor={x:0,y:0},ray=new T.Raycaster(),flat=new T.Plane(),n0=new V(),hit=new V(),ndc=new T.Vector2(),p0=new V(),p1=new V(),seen=new Set()
  // The point of the gear under the pointer, at a height above the cloth.
  function under(z,out){
    board.updateMatrixWorld()
    ndc.set(cursor.x,cursor.y);ray.setFromCamera(ndc,camera)
    n0.set(0,0,1).transformDirection(board.matrixWorld);a.set(0,0,z).applyMatrix4(board.matrixWorld)
    flat.setFromNormalAndCoplanarPoint(n0,a)
    if(!ray.ray.intersectPlane(flat,hit))return null
    return board.worldToLocal(out.copy(hit))
  }
  function aim(){
    const p=under(.006,p0),c=under(.05,p1)
    if(p&&c)gear.point(p.x,p.y,c.x,c.y)
    return p&&c?p:null
  }
  let depth=.52,time=0,ready=false,version=-1
  function syncLeaves(){
    for(const leaf of leaves.values()){leaf.live.fill(null);leaf.dirty=true}
    for(const o of gear.plan.places){
      if(!isCell(o))continue
      const leaf=leafFor(o.leaf.plan),idx=leaf.cellIndex.get(o.lx+','+o.ly)
      if(idx!==undefined)leaf.live[idx]=o
    }
  }
  function write(leaf,s){
    const {held}=gear,cells=leaf.cells,racks=leaf.racks,liveArr=leaf.live
    let active=false
    for(let i=0;i<cells.length;i++){
      const live=liveArr[i],o=live&&items.get(live.key)
      if(o&&o.moving){active=true;break}
    }
    if(!active)for(let i=0;i<racks.length;i++){
      const p=racks[i],o=items.get(p.area+p.i)
      if(o&&(o.moving||abs((o.scale??0)-(o.wroteScale??-1))>1e-4)){active=true;break}
    }
    if(!leaf.dirty&&!active&&!leaf.wasActive)return
    leaf.dirty=false;leaf.wasActive=active
    const wood=leaf.plan.kind==='box',tray=leaf.plan.interior,tileAttr=leaf.count.geometry.attributes.tile
    for(let i=0;i<cells.length;i++){
      const p=cells[i],live=liveArr[i]
      const o=live&&items.get(live.key),item=live&&gear.at(live)
      const lifted=held&&live&&held.ref.area===live.area&&held.ref.i===live.i
      const n=item?item.count-(lifted?held.n:0):0,out=live?1:0
      const bottom=p.y-p.h/2+.0006,swell=o&&!o.moving?(wood?.015:.019):.008
      leaf.lips.setMatrixAt(i,matrix.compose(a.set(p.x,bottom,-.004),q0.identity(),b.set(p.w*.985*out,bandHeight*out,swell)))
      const on=n>0&&live?1:0
      leaf.count.setMatrixAt(i,matrix.compose(a.set(p.x,bottom+bandHeight/2,tray?bed+.003:swell-.0015),q0.identity(),b.set(on,on,on)))
      const m=min(999,max(0,n));tileAttr.setXY(i,m%32,31-Math.floor(m/32))
      const dark=o&&!o.moving?1:0
      leaf.shadows.setMatrixAt(i,matrix.compose(a.set(p.x+.003,p.y+(tray?.003:-.002),tray?bed+.0007:-.0055),q0.identity(),b.set(p.w*1.05*dark,p.h*1.02*dark,1)))
    }
    for(let i=0;i<racks.length;i++){
      const p=racks[i],o=items.get(p.area+p.i),on=o&&!o.moving?1:0,w=on?o.size.w*o.scale:0,high=on?o.size.h*o.scale:0
      if(o)o.wroteScale=o.scale
      // Long guns are thin along the top line, where the straps cross them.
      const thin=o?.id==='knife',long=!thin&&w>high*1.7,tall=high*(long?.6:thin?1.15:.92)
      const y=p.y+gunRise(p)+(long?high*.19:0)
      const strapW=min(.006,w*.06),strapH=min(p.h*.86,tall)*on,strapD=.0125+(on?o.size.d*o.scale*.21:0)
      leaf.straps.setMatrixAt(i*2,matrix.compose(a.set(p.x-.31*w,y,-.003),q0.identity(),b.set(strapW,strapH,strapD)))
      leaf.straps.setMatrixAt(i*2+1,matrix.compose(a.set(p.x+.25*w,y,-.003),q0.identity(),b.set(strapW,strapH,strapD)))
      leaf.shadows.setMatrixAt(cells.length+i,matrix.compose(a.set(p.x+.004,p.y,tray?bed+.0007:-.0028),q0.identity(),b.set((w*1.12||.001)*on,p.h*.92*on,1)))
      const id=p.area==='gun'?s.slots[p.i]:s.locker()?.slots[p.i]?.id
      const rounds=p.area==='gun'?s.ammo[id]:s.locker()?.slots[p.i]?.count
      const number=p.area==='gun'?(p.i+1)+'   ':'',text=id?number+guns[id].name+(id==='knife'?'':'   '+rounds+'/'+guns[id].cap):number+['Primary','Secondary','Pistol','Knife'][p.i]
      const activeGun=p.area==='gun'&&id===s.weapon,label=leaf.names[i],state=text+activeGun+!!id
      if(tray)label.mesh.visible=!!id&&!!on
      if(label.text!==state){
        label.text=state
        redraw(label.map,(c,W,H)=>{
          if(id){c.fillStyle=activeGun?'#ffcf82':'#e6d8b2';c.fillRect(0,0,W,H)}
          c.font='600 36px '+type;c.textAlign='center';c.textBaseline='middle'
          c.fillStyle=id?'#26302a':'#e6d8b27a';c.fillText(text.toUpperCase(),W/2,H/2+3,W-16)
        })
      }
    }
    leaf.lips.instanceMatrix.needsUpdate=true
    leaf.count.instanceMatrix.needsUpdate=true
    leaf.straps.instanceMatrix.needsUpdate=true
    leaf.shadows.instanceMatrix.needsUpdate=true
    tileAttr.needsUpdate=true
  }
  function notes(leaf,s){
    for(const note of leaf.notes){
      if(note.area==='title'){
        const box=s.storage?.()??s.home(),s0=box?.name??'',s1=gear.rows,s2=gear.scroll
        if(leaf.plan.interior){
          const place=box?.place??'',id=box?.id
          if(note.s0===id&&note.s1===s1&&note.s2===s2)continue
          note.s0=id;note.s1=s1;note.s2=s2
          redraw(note.map,(c,w,h)=>{
            paper(c,w,h,17)
            c.textBaseline='middle';c.textAlign='left';c.fillStyle=ink
            c.font='700 83px '+type;c.fillText(s0.toUpperCase(),35,h*.33,w-70)
            c.font='600 56px '+type;c.fillStyle=red
            c.fillText(place.toUpperCase(),35,h*.78,s1>4?w-280:w-70)
            if(s1>4){c.textAlign='right';c.fillText((s2+1)+'–'+(s2+4)+' / '+s1,w-36,h*.78,193)}
          })
          continue
        }
        if(note.s0===s0&&note.s1===s1&&note.s2===s2)continue
        note.s0=s0;note.s1=s1;note.s2=s2
        const sub=s1>4?'ROW '+(s2+1)+'–'+(s2+4)+' OF '+s1+'   SCROLL':s1<4?s1*5+' SLOTS':''
        redraw(note.map,(c,w,h)=>{
          paper(c,w,h,7);c.textBaseline='middle'
          c.textAlign='left';c.fillStyle=ink;c.font='bold 66px Georgia,serif';c.fillText(s0,34,h*.5,sub?w*.56:w-60)
          c.textAlign='right';c.fillStyle=red;c.font='600 50px '+type;c.fillText(sub,w-32,h*.53)
        })
      }else{
        const s0=s.weather?.clock??'',s1=Math.floor(s.survived),s2=s.kills,s3=s.infected?.horde?.wave||0
        const exposure=condition(s.survival),collected=s.notePage?.collection?.length??0
        if(note.s0===s0&&note.s1===s1&&note.s2===s2&&note.s3===s3&&note.text===exposure&&note.collected===collected)continue
        note.s0=s0;note.s1=s1;note.s2=s2;note.s3=s3;note.text=exposure;note.collected=collected
        const values=[s0,clockText(s.survived),s2,s3]
        redraw(note.map,(c,w,h)=>logSlip(c,w,h,values,exposure,collected))
      }
    }
  }
  let fx0=NaN,fy0=NaN,fw0=NaN,fh0=NaN
  function outline(p){
    frame.visible=!!p
    if(!p||(p.x===fx0&&p.y===fy0&&p.w===fw0&&p.h===fh0))return
    fx0=p.x;fy0=p.y;fw0=p.w;fh0=p.h
    const g=frame.geometry.attributes.position,w=p.w/2+.0012,h=p.h/2+.0012,t=.0014
    g.setXYZ(0,p.x-w,p.y-h,.002);g.setXYZ(4,p.x-w+t,p.y-h+t,.002)
    g.setXYZ(1,p.x+w,p.y-h,.002);g.setXYZ(5,p.x+w-t,p.y-h+t,.002)
    g.setXYZ(2,p.x+w,p.y+h,.002);g.setXYZ(6,p.x+w-t,p.y+h-t,.002)
    g.setXYZ(3,p.x-w,p.y+h,.002);g.setXYZ(7,p.x-w+t,p.y+h-t,.002)
    g.needsUpdate=true
  }
  const basis=new T.Matrix4(),fx=new V(),fy=new V(),fz=new V(),goal=new T.Quaternion(),spot=new V()
  const n1=new V(),elbow=new V()
  function moveHands(p,s,dt){
    const rig=leaves.get('rig'),planLeaves=gear.plan.leaves
    let lastPlan=planLeaves[0].plan
    for(let i=planLeaves.length-1;i>=0;i--)if(planLeaves[i].plan.kind!=='loose'){lastPlan=planLeaves[i].plan;break}
    const last=leafFor(lastPlan)
    const flap=leaves.get(s.worn),pulling=flap&&s.packOpen&&p<.97
    const open=smooth(.86,1,p),{held}=gear
    let busy=null
    for(let i=0;i<flights.length;i++)if(flights[i].kind==='mouth'){busy=flights[i];break}
    const target=busy?busy.group.position:a.set(gear.offer?hand.cu:hand.u,gear.offer?hand.cv:hand.v,gear.offer?.056:held?.03:.014)
    spot.copy(target)
    // The right hand takes the free edge of the pack and swings it open.
    if(pulling){spot.set(flap.plan.w/2-.012,-.02,0).applyMatrix4(flap.group.matrix);spot.z+=.012;hand.main=1}
    // Whichever hand is closer does the work.
    hand.main??=1
    if(!busy&&!pulling&&hand.u*hand.main<(held?-.09:-.035))hand.main*=-1
    for(const arm of arms){
      const {side,glove,sleeve}=arm,main=side===hand.main?pulling?1:open:0
      if(pulling&&main)arm.reach=1
      arm.reach+=(main-arm.reach)*(1-exp(-dt*13))
      let e=smooth(0,1,arm.reach)
      const grip=busy||held?.62:gear.hover&&gear.at(gear.hover)?.46:.3
      arm.curl+=((side===hand.main&&open?grip:.03)-arm.curl)*(1-exp(-dt*18))
      // At rest a hand holds the outer edge, as it does with the map.
      const outer=side<0?rig:last
      a.set(side*outer.plan.w/2,-outer.plan.h*.27+.01*side,0).applyMatrix4(outer.group.matrixWorld)
      n0.set(-side*.93,.36,0).transformDirection(outer.group.matrixWorld);n1.set(0,0,1).transformDirection(outer.group.matrixWorld)
      takeEdge(arm.rest,side,a,n0,n1,.34);a.copy(arm.rest.position)
      // Reaching: fingers point away from the elbow, palm to the cloth.
      fx.set(-side*.2+(spot.x-side*.12)*1.1,1,-.52).normalize();fy.set(0,.52,1).normalize()
      fz.crossVectors(fx,fy).normalize();fy.crossVectors(fz,fx)
      if(side>0){fx.negate();fz.crossVectors(fx,fy)}
      goal.setFromRotationMatrix(basis.makeBasis(fx,fy,fz)).premultiply(board.quaternion)
      const c=arm.curl,w=held||busy?.46:.12
      b.lerpVectors(tips.index[0],tips.index[1],c);fz.lerpVectors(tips.thumb[0],tips.thumb[1],c);b.lerp(fz,w);b.x*=-side
      b.applyQuaternion(goal);fx.copy(spot).applyMatrix4(board.matrixWorld).sub(b)
      a.lerp(fx,e);a.z+=.05*sin(e*PI)
      glove.quaternion.copy(arm.rest.quaternion).slerp(goal,e)
      for(const part of glove.children){part.morphTargetInfluences[0]=arm.curl*e;part.morphTargetInfluences[1]=1-e}
      if(ready)glove.position.lerp(a,1-exp(-dt*(p<1?60:34)));else glove.position.copy(a)
      if(side===hand.main&&hand.shake>0)glove.position.x+=sin(hand.shake*26)*.004*hand.shake
      elbow.set(side*(.5-.2*e)+(glove.position.x-side*.3)*.25*e,-.43-.03*e,-.14);sleeve.follow(glove,false,null,elbow)
    }
    hand.shake=max(0,hand.shake-dt*4)
    const main=arms[hand.main>0?1:0]
    shadow.visible=main.reach>.5
    shadow.position.set(spot.x+.02+hand.main*.03,spot.y-.07,.0035);shadow.scale.set(.15,.19,1)
  }
  function update(s,dt,aspect){
    const p=s.packProgress
    camera.aspect=aspect
    gear.refresh()
    const verChanged=version!==gear.version
    if(verChanged){version=gear.version;reconcile()}
    const {plan}=gear
    dt=min(.05,dt);time+=dt
    // Step back when the footlocker is open as well, so everything fits.
    const want=max(.52,(plan.width+(s.openContainer?.17:.08))/(2*Math.tan(29*PI/180)*aspect))
    depth=ready?depth+(want-depth)*(1-exp(-dt*9)):want
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    const rise=smooth(.02,.62,p),swing=s.worn?sin(PI*smooth(.34,.94,p))*.15:0
    board.position.set((1-rise)*.12,.012-.68*(1-rise)+.0022*sin(time*1.5),-depth-swing)
    board.rotation.set(-.15-.62*(1-rise),.1*(1-rise),.006*sin(time*.85)-.2*(1-rise),'YXZ')
    seen.clear()
    for(const l of plan.leaves){
      const leaf=leafFor(l.plan);seen.add(leaf)
      if(!leaf.group.visible){leaf.group.visible=true;leaf.dirty=true;leaf.x=l.x+(leaf.plan.kind==='rig'||leaf.plan.interior?0:.05);leaf.show=ready?0:1}
      leaf.show+=(1-leaf.show)*(1-exp(-dt*9))
      leaf.x+=(l.x-leaf.x)*(ready?1-exp(-dt*12):1)
      const pack=!!backpacks[leaf.plan.kind],box=leaf.plan.kind==='box'||leaf.plan.interior
      const shut=pack?max(1-smooth(.34,.94,p),1-smooth(0,.97,leaf.show)):0
      // The pack is hinged on the rig and swings open to the right.
      const turn=-shut*3.02,half=leaf.plan.w/2+.006
      leaf.group.rotation.y=turn
      leaf.group.position.set(leaf.x-half+half*cos(turn)+(box?.5*(1-smooth(.2,.95,p)):0),l.y-(leaf.plan.kind==='loose'?.1*(1-p):0),-half*sin(turn)+(shut?.012*shut:0))
      leaf.shut=shut
      notes(leaf,s)
    }
    if(verChanged)syncLeaves()
    for(const leaf of leaves.values())if(!seen.has(leaf))leaf.group.visible=false
    board.updateMatrixWorld()
    const at=p>.8?aim():null
    if(at){hand.u=p0.x;hand.v=p0.y;hand.cu=p1.x;hand.cv=p1.y}
    else if(p<.8){hand.u=.1;hand.v=-.1;hand.cu=.1;hand.cv=-.1}
    // Items follow their leaf while it opens, then glide between places.
    for(const [name,o] of items){
      const l=o.place&&leafFor(o.place.leaf.plan),wood=l?.plan.kind==='box',big=!!guns[o.id]
      const hovered=o.place&&gear.hover?.key===name
      let fit
      if(o.place){
        const {w,h}=o.place
        let rise
        if(l.plan.interior){
          // Leave the lower ledge clear for the count or weapon strip. The
          // backmost member of a bundle rests directly on the well floor.
          rise=.0067
          fit=min((w-.011)/o.size.w,(h-.020)/o.size.h)
        }else if(big){
          rise=gunRise(o.place)
          fit=min((w-.012)/o.size.w,(h-.008-2*rise)/o.size.h)
        }else{
          // Centre labels between the band and zipper. Other supplies tuck
          // just under the elastic. Leave room for the lift on hover.
          const carton=isCaliberAmmo(o.id)
          fit=min((w-.005)/o.size.w,(h-bandHeight-(carton?.0045:.002))/o.size.h)
          rise=carton?bandHeight/2-.001:-h/2+bandHeight-.001+o.size.h*fit/2
        }
        const z=l.plan.interior?bed+.0008+o.size.back*fit*.42:wood?big?-.001:-.002:big?.0085:.0045
        spot.set(o.place.lx,o.place.ly+rise,z+(hovered?.004:0)).applyMatrix4(l.group.matrix)
      }else{
        fit=big?.19/max(o.size.w,.001):min(.056/o.size.w,.056/o.size.h)
        spot.set(hand.u,hand.v,.03)
      }
      const scale=fit*(hovered?1.07:1),fast=p<1||!ready||o.fresh
      // Only the way across counts, or being lifted would look like travel.
      const far=hypot(o.group.position.x-spot.x,o.group.position.y-spot.y)
      o.moving=far>.012&&p>=1
      if(fast)o.group.position.copy(spot)
      else{
        o.group.position.lerp(spot,1-exp(-dt*(o.place?17:40)))
        if(o.place&&far>.02)o.group.position.z=max(o.group.position.z,.032)
      }
      o.scale=o.scale===undefined||fast&&p<1?scale:o.scale+(scale-o.scale)*(1-exp(-dt*18))
      const deep=o.place?.42:1,z=o.squash===undefined||p<1?deep:o.squash+(deep-o.squash)*(1-exp(-dt*12));o.squash=z
      const pop=o.fresh?.6:1;o.group.scale.set(o.scale*pop,o.scale*pop,o.scale*z);if(o.fresh)o.scale*=pop
      o.fresh=false
      o.group.rotation.set(o.place?0:.12*sin(time*2.1),l?l.group.rotation.y:0,o.place?0:max(-.3,min(.3,(o.group.position.x-(o.lastX??o.group.position.x))/max(dt,.004)*-.35)))
      o.lastX=o.group.position.x
    }
    // One item on its way to the mouth, or out of the hand to the ground.
    for(let i=flights.length-1;i>=0;i--){
      const o=flights[i],t=o.t+=dt/(o.kind==='mouth'?.62:.4)
      const fit=min(.056/o.size.w,.056/o.size.h)*(guns[o.id]?2.4:backpacks[o.id]?3:1)
      if(o.kind==='mouth'){
        const e=smooth(.05,1,t);o.group.position.set(o.from.x*(1-e)+.02*e,o.from.y*(1-e)-.12*e,.03+.36*e*e)
        o.group.rotation.set(.9*e,0,0)
      }else{o.group.position.set(o.from.x,o.from.y-.9*t*t-.02*t,o.from.z+.05*t);o.group.rotation.set(1.8*t,.5*t,.9*t)}
      o.group.scale.setScalar(fit)
      if(t>=1){o.group.removeFromParent();flights.splice(i,1)}
    }
    for(const l of plan.leaves)write(leafFor(l.plan),s)
    const place=gear.hover
    outline(p>.9&&place&&place.area!=='log'&&place.area!=='title'?place:null)
    const o=gear.offer
    slip.visible=!!o&&p>.8
    if(o){
      drawCard(o);slipIn=min(1,slipIn+dt*8)
      const e=smooth(0,1,slipIn)
      slip.position.set(o.x+card.w/2,o.y-o.h/2-.01*(1-e),.05);slip.rotation.z=.012*e;slip.scale.set(card.w*(.9+.1*e),o.h*(.9+.1*e),1)
    }else slipIn=0
    moveHands(p,s,dt)
    dot.visible=p>.9&&!gear.held
    dot.position.set(o?hand.cu:hand.u,o?hand.cv:hand.v,o?.05:.006)
    // Read it at night as well, just not as brightly.
    const day=.66+.34*(s.weather?.day??1);key.intensity=2.5*day;sky.intensity=1.25*day
    ready=p>0
  }
  function render(renderer,s,aspect,dt){
    if(!(s.packProgress>0)){ready=false;return}
    update(s,dt,aspect)
    renderer.clearDepth();renderer.render(scene,camera)
  }
  let built=false
  function build(){
    if(built)return
    built=true
    for(const kind of ['rig','box',...Object.keys(backpacks)])leafFor(leafPlan(kind)).group.visible=false
    // Core stacks and a few common singles. Rare tools, coats and their
    // heavier geometry are baked lazily by reconcile on first sight.
    for(const id of warmItems)for(let n=1;n<=(corePose[id]&&stacks[id]?3:1);n++)bundle(id,n)
  }
  function prepare(renderer){
    const rt=renderer.getRenderTarget()
    const run=()=>{
      build()
      const prev=renderer.getRenderTarget()
      renderer.setRenderTarget(rt)
      const added=[]
      for(const id of warmItems){
        const k=baked.get(id+'1')
        if(k&&!k.root.parent){board.add(k.root);added.push(k.root)}
      }
      const job=renderer.compileAsync?renderer.compileAsync(scene,camera):Promise.resolve(renderer.compile(scene,camera))
      for(const r of added)r.removeFromParent()
      renderer.setRenderTarget(prev)
      return job
    }
    if(typeof document==='undefined'||!document.fonts?.load||document.fonts.check?.("600 40px 'Barlow Condensed'"))return run()
    return document.fonts.load("600 40px 'Barlow Condensed'").catch(()=>{}).then(run)
  }
  return {
    scene,camera,render,cursor,
    // Mouse travel in pixels. The hand cannot leave the view.
    move(dx,dy){
      if(!Number.isFinite(dx+dy)||max(abs(dx),abs(dy))>410)return
      cursor.x=max(-.98,min(.98,cursor.x+dx*2/innerWidth));cursor.y=max(-.96,min(.96,cursor.y-dy*2/innerHeight))
      if(gear.plan)aim()
    },
    // Rest the pointing hand below the pockets until the player reaches in.
    centre(){cursor.x=.18;cursor.y=-.79},
    // Sew everything in advance, so opening a pack never causes a hitch.
    build,prepare,
    reset(){ready=false;version=-1;fx0=NaN;gear.letGo();for(const leaf of leaves.values()){leaf.dirty=true;leaf.wasActive=false};for(const o of [...items.values(),...flights])o.group.removeFromParent();items.clear();flights.length=0},
    // For checks: where a point of the gear lies on the screen, in pixels.
    project(x,y,z=.006){a.set(x,y,z).applyMatrix4(board.matrixWorld).project(camera);return {x:a.x,y:a.y}}
  }
}
