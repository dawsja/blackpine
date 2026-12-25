import * as T from 'three'
import {canvas} from './mesh.js'
import {Factory} from './arms-finish.js'
import {rng} from './land.js'
import {keys,pitch,firstRow,shortRow,rowDepth,keysEnd,pad,padButtons,deckHalf,deckFront} from './laptop-keys.js'

// A 14 inch field laptop: magnesium shell with olive paint worn through to
// primer and bare metal, rubber corners, a real keyboard. Centimetres. The
// deck has its hinge along x at `axle` above the top surface and runs towards
// the player along +z. The lid has its own space with the hinge at the origin,
// y up along the lid and the screen facing +z.
const {PI,sin,cos,min,max,abs,round,floor}=Math
export const axle=.55
export const screen={w:30.16,h:18.85,bottom:1.45,z:-.02}
const type="'Barlow Condensed',Arial,sans-serif"
const olive=0x6a6c4c,black=0x343735,rubber=0x2b2c2a,steel=0x8b8c88,dark=0x121312

// Plan of a rounded rectangle, w along x and d along z, with a rounded edge.
function slab(w,h,d,r,b,seg=6,m=3){
  const pos=[],nor=[],uv=[],edge=[],idx=[]
  const rows=[]
  for(let k=0;k<=m;k++)rows.push([-PI/2+k/m*PI/2,-h/2+b])
  for(let k=0;k<=m;k++)rows.push([k/m*PI/2,h/2-b])
  const n=4*(seg+1)
  const ring=(inset,y,ny,flat)=>{
    for(let c=0;c<4;c++)for(let i=0;i<=seg;i++){
      const a=(c+i/seg)*PI/2,x=cos(a),z=sin(a),sx=c===0||c===3?1:-1,sz=c<2?1:-1,rr=max(.001,r-inset)
      pos.push(sx*(w/2-r)+x*rr+(r<inset?-sx*(inset-r):0),y,sz*(d/2-r)+z*rr+(r<inset?-sz*(inset-r):0))
      nor.push(x*flat,ny,z*flat);uv.push(0,0);edge.push(abs(sin(2*Math.atan2(ny,flat))))
    }
  }
  for(const [a,y] of rows)ring(b*(1-cos(a)),y+b*sin(a),sin(a),cos(a))
  for(let j=0;j<rows.length-1;j++)for(let i=0;i<n;i++){
    const p=j*n+i,q=j*n+(i+1)%n
    idx.push(p,p+n,q,q,p+n,q+n)
  }
  for(const s of [-1,1]){
    const base=(s<0?0:rows.length-1)*n,c=pos.length/3
    pos.push(0,s*h/2,0);nor.push(0,s,0);uv.push(0,0);edge.push(0)
    for(let i=0;i<n;i++){const p=base+i,q=base+(i+1)%n;idx.push(...s<0?[c,p,q]:[c,q,p])}
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('edge',new T.Float32BufferAttribute(edge,1))
  g.setIndex(idx)
  return g
}
function outline(shape,x0,y0,x1,y1,r){
  shape.moveTo(x0+r,y0);shape.lineTo(x1-r,y0);shape.absarc(x1-r,y0+r,r,-PI/2,0)
  shape.lineTo(x1,y1-r);shape.absarc(x1-r,y1-r,r,0,PI/2)
  shape.lineTo(x0+r,y1);shape.absarc(x0+r,y1-r,r,PI/2,PI)
  shape.lineTo(x0,y0+r);shape.absarc(x0+r,y0+r,r,PI,PI*1.5)
  return shape
}
// A sheet with rounded holes, from z=0 to z=thick, every rim bevelled.
function plate(outer,holes,thick,bevel=.07){
  const shape=outline(new T.Shape(),...outer)
  for(const h of holes)shape.holes.push(outline(new T.Path(),...h))
  const g=new T.ExtrudeGeometry(shape,{depth:thick-bevel*2,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelOffset:-bevel,bevelSegments:2,curveSegments:7})
  return g.translate(0,0,bevel)
}
// Rubber round one corner, seen in plan. The corner itself is at 0,0.
function bumper(sx,sy,len,thick,high,r=1.5){
  const s=new T.Shape(),p=(x,y)=>[x*sx,y*sy],end=.3
  s.moveTo(...p(r,0));s.lineTo(...p(len-end,0));s.quadraticCurveTo(...p(len,0),...p(len,end));s.lineTo(...p(len,thick-end));s.quadraticCurveTo(...p(len,thick),...p(len-end,thick))
  s.lineTo(...p(thick+.5,thick));s.quadraticCurveTo(...p(thick,thick),...p(thick,thick+.5))
  s.lineTo(...p(thick,len-end));s.quadraticCurveTo(...p(thick,len),...p(thick-end,len));s.lineTo(...p(end,len));s.quadraticCurveTo(...p(0,len),...p(0,len-end))
  s.lineTo(...p(0,r));s.quadraticCurveTo(...p(r*.1,r*.1),...p(r,0))
  const b=.14
  return new T.ExtrudeGeometry(s,{depth:high-b*2,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelOffset:-b,bevelSegments:3,curveSegments:8}).translate(0,0,b)
}
class Shop extends Factory{
  add(g,color,pos=[0,0,0],rot=[0,0,0],kind='paint'){
    if(!g.attributes.edge){
      if(g.index)g=g.toNonIndexed()
      const n=g.attributes.normal,e=new Float32Array(n.count)
      for(let i=0;i<n.count;i++){const z=max(abs(n.getX(i)),abs(n.getY(i)),abs(n.getZ(i)));e[i]=g.type==='ExtrudeGeometry'||g.parameters?.shapes?min(1,max(0,abs(n.getZ(i))>.1&&abs(n.getZ(i))<.97?1:0)):z<.95?.25:0}
      g.setAttribute('edge',new T.BufferAttribute(e,1))
    }
    super.add(g,color,pos,rot,kind)
  }
  screw(x,y,z,rot=[0,0,0],r=.27){
    // Head with a hexagonal socket, set in a shallow ring.
    const e=new T.Euler(...rot,'ZYX'),up=new T.Vector3(0,1,0).applyEuler(e)
    const at=h=>[x+up.x*h,y+up.y*h,z+up.z*h]
    this.add(new T.CylinderGeometry(r*1.22,r*1.3,.03,18),dark,at(.01),rot,'black')
    this.add(new T.CylinderGeometry(r*.86,r,.09,18),steel,at(.05),rot,'steel')
    this.add(new T.CylinderGeometry(r*.47,r*.47,.02,6),0x060606,at(.09),rot,'black')
  }
}

// Tiling noise for all finishes. Red is the grain of the paint, green decides
// where it chips, blue holds hairline scratches, alpha is grime.
let gritMap
export function grit(){
  if(gritMap)return gritMap
  const n=512,data=new Uint8Array(n*n*4),r=rng(7717),grid=Float32Array.from({length:65536},()=>r())
  const makeLayer=(p,s)=>{
    const U=new Float32Array(n),i0=new Int32Array(n),i1=new Int32Array(n)
    for(let i=0;i<n;i++){
      const t=i/n*p,a=floor(t),u=t-a
      U[i]=u*u*(3-2*u);i0[i]=(a%p)*13+s;i1[i]=((a+1)%p)*13+s
    }
    return {p,U,i0,i1,V:0,j0:0,j1:0}
  }
  const L0=makeLayer(128,3),L1=makeLayer(61,99),L2=makeLayer(9,31),L3=makeLayer(21,57),L4=makeLayer(47,11),L5=makeLayer(111,71),L6=makeLayer(4,5),L7=makeLayer(11,8),L8=makeLayer(37,2)
  const layers=[L0,L1,L2,L3,L4,L5,L6,L7,L8]
  const sample=(L,i)=>{
    const u=L.U[i],u1=1-u,ia=L.i0[i],ib=L.i1[i],r0=L.j0,r1=L.j1,v=L.V
    return (grid[(r0+ia)&65535]*u1+grid[(r0+ib)&65535]*u)*(1-v)+(grid[(r1+ia)&65535]*u1+grid[(r1+ib)&65535]*u)*v
  }
  for(let j=0,k=0;j<n;j++){
    const y=j/n
    for(let m=0;m<9;m++){
      const L=layers[m],t=y*L.p,b=floor(t),v=t-b
      L.V=v*v*(3-2*v);L.j0=(b%L.p)*197;L.j1=((b+1)%L.p)*197
    }
    for(let i=0;i<n;i++,k+=4){
      data[k]=255*(.55*sample(L0,i)+.45*sample(L1,i))
      const chip=.42*sample(L2,i)+.3*sample(L3,i)+.18*sample(L4,i)+.1*sample(L5,i)
      data[k+1]=255*min(1,max(0,(chip-.5)*2.1+.5))
      data[k+2]=0
      data[k+3]=255*min(1,max(0,(.6*sample(L6,i)+.28*sample(L7,i)+.12*sample(L8,i)-.5)*1.8+.5))
    }
  }
  for(let i=0;i<620;i++){
    let x=r()*n,y=r()*n
    const a=(i%5?-.35:1.2)+(r()-.5)*1.1,l=6+r()**5*250,c=50+r()*190
    for(let t=0;t<l;t++){
      x+=cos(a);y+=sin(a)
      const p=((floor(y)&n-1)*n+(floor(x)&n-1))*4+2
      data[p]=max(data[p],c*min(1,4*t/l,4*(1-t/l)))
    }
  }
  const map=new T.DataTexture(data,n,n,T.RGBAFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true;map.anisotropy=8;map.needsUpdate=true
  return gritMap=map
}

const tiles={cols:10,rows:8}
function legends(c,w,h){
  const tw=w/tiles.cols,th=h/tiles.rows
  c.clearRect(0,0,w,h);c.fillStyle='#000';c.fillRect(0,0,w,h)
  c.fillStyle='#fff';c.textBaseline='middle'
  for(const k of keys){
    const x=(k.i%tiles.cols)*tw,y=floor(k.i/tiles.cols)*th,letter=k.label.length===1
    c.textAlign='center'
    if(k.upper){
      c.font='600 '+th*.42+'px '+type;c.fillText(k.upper,x+tw*.5,y+th*.27);c.fillText(k.label,x+tw*.5,y+th*.71)
    }else{
      c.font='600 '+th*(letter?.62:k.row?.36:.5)+'px '+type
      c.fillText(k.label,x+tw*.5,y+th*.53,tw*.94)
    }
  }
}
// Everything printed, stencilled or stuck on. One sheet for the whole machine.
const marks={sticker:[0,0,330,330],lid:[340,0,684,300],asset:[0,340,470,170],number:[490,320,534,110],brand:[490,440,534,60],
  leds:[0,520,512,64],tape:[0,600,470,120],spec:[490,520,360,200],shade:[880,520,128,200],ports:[0,740,900,110],arrow:[920,740,90,110],note:[0,860,400,150]}
function decals(c,W,H){
  const r=rng(4242)
  c.clearRect(0,0,W,H)
  const put=(name,draw)=>{const [x,y,w,h]=marks[name];c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.translate(x,y);draw(w,h);c.restore()}
  const worn=(w,h,n,size)=>{c.globalCompositeOperation='destination-out';for(let i=0;i<n;i++){c.globalAlpha=.25+r()*.75;c.beginPath();c.ellipse(r()*w,r()*h,r()**3*size+.6,r()**2*size*.5+.5,r()*3,0,7);c.fill()}c.globalAlpha=1;c.globalCompositeOperation='source-over'}
  const pine=(x,y,s,style)=>{
    c.fillStyle=style;c.beginPath()
    for(const [a,b] of [[0,-1],[.34,-.42],[.17,-.42],[.5,.06],[.25,.06],[.66,.6],[.1,.6],[.1,.95],[-.1,.95],[-.1,.6],[-.66,.6],[-.25,.06],[-.5,.06],[-.17,-.42],[-.34,-.42]])c.lineTo(x+a*s,y+b*s)
    c.closePath();c.fill()
  }
  put('sticker',(w,h)=>{
    c.beginPath();c.arc(w/2,h/2,158,0,7);c.fillStyle='#e8dfc4';c.fill()
    c.beginPath();c.arc(w/2,h/2,149,0,7);c.fillStyle='#a1392b';c.fill()
    c.beginPath();c.arc(w/2,h/2,112,0,7);c.fillStyle='#e8dfc4';c.fill()
    pine(w/2,h/2,88,'#1f2b25')
    c.fillStyle='#f4ead0';c.font='600 31px '+type;c.textAlign='center';c.textBaseline='middle'
    for(const [text,from,flip] of [['HOLD THE VALLEY',-PI/2,1],['RESISTANCE',PI/2,-1]])for(let i=0;i<text.length;i++){
      const a=from+flip*(i-(text.length-1)/2)*.166
      c.save();c.translate(w/2+cos(a)*130,h/2+sin(a)*130);c.rotate(a+flip*PI/2);c.fillText(text[i],0,1);c.restore()
    }
    worn(w,h,260,5)
    // One corner has started to peel.
    c.globalCompositeOperation='destination-out';c.beginPath();c.moveTo(w,h*.62);c.quadraticCurveTo(w*.83,h*.8,w*.66,h);c.lineTo(w,h);c.fill();c.globalCompositeOperation='source-over'
  })
  put('lid',(w,h)=>{
    pine(100,135,104,'#d9d2b4')
    c.fillStyle='#d9d2b4';c.textAlign='left';c.textBaseline='middle'
    c.font='600 134px '+type;c.fillText('BLACKPINE',206,92,460)
    c.font='600 60px '+type;c.fillText('FIELD TERMINAL  07',210,198,450)
    c.fillRect(208,240,452,9)
    // Bridges of a cut stencil.
    c.globalCompositeOperation='destination-out';for(let x=226;x<660;x+=53)c.fillRect(x,20,5,230);c.globalCompositeOperation='source-over'
    worn(w,h,900,6)
  })
  put('asset',(w,h)=>{
    c.fillStyle='#d8d6cb';c.beginPath();c.roundRect(3,3,w-6,h-6,12);c.fill()
    c.fillStyle='#191c1a';c.font='600 33px '+type;c.textAlign='left';c.textBaseline='middle'
    c.fillText('PROPERTY OF THE RESISTANCE',20,32,430);c.font='600 27px '+type;c.fillText('ASSET  BPV-07-0412',20,146)
    for(let x=20,i=0;x<w-24;i++){const t=2+floor(r()*4)*2;if(i%2===0)c.fillRect(x,54,t,70);x+=t}
    worn(w,h,160,6)
  })
  put('number',(w,h)=>{
    c.fillStyle='#d9d2b4';c.font='600 104px '+type;c.textAlign='left';c.textBaseline='middle';c.fillText('BPV 07-0412',8,h*.55,w-16)
    c.globalCompositeOperation='destination-out';for(let x=30;x<w;x+=46)c.fillRect(x,0,4,h);c.globalCompositeOperation='source-over'
    worn(w,h,420,6)
  })
  put('brand',(w,h)=>{c.fillStyle='#b9b7a8';c.font='600 40px '+type;c.textAlign='center';c.textBaseline='middle';if('letterSpacing' in c)c.letterSpacing='9px';c.fillText('FIELD TERMINAL 14',w/2,h/2+2)})
  put('leds',(w,h)=>{
    c.strokeStyle=c.fillStyle='#c9c8bb';c.lineWidth=5
    c.beginPath();c.arc(32,34,15,-1,4.1);c.stroke();c.fillRect(29.5,10,5,20)
    c.strokeRect(74,20,42,26);c.fillRect(117,27,6,12);c.fillRect(80,26,18,14)
    for(let i=0;i<3;i++){c.beginPath();c.arc(224,50,10+i*12,PI*1.25,PI*1.75);c.stroke()}
    c.beginPath();c.ellipse(288,18,19,7,0,0,7);c.stroke();c.beginPath();c.moveTo(269,18);c.lineTo(269,46);c.ellipse(288,46,19,7,0,PI,0,true);c.lineTo(307,18);c.stroke()
  })
  put('tape',(w,h)=>{
    c.fillStyle='#cdbf97';c.beginPath();c.moveTo(4,6)
    for(let i=0;i<=12;i++)c.lineTo(4+r()*9,6+i*(h-12)/12)
    for(let i=12;i>=0;i--)c.lineTo(w-4-r()*9,6+i*(h-12)/12)
    c.fill()
    for(let i=0;i<220;i++){c.fillStyle=i%2?'#ffffff18':'#5a431f18';c.fillRect(r()*w,r()*h,3+r()*40,1.4)}
    c.fillStyle='#20304f';c.font='italic 700 56px "Segoe Print","Comic Sans MS",cursive';c.textAlign='center';c.textBaseline='middle';c.save();c.translate(w/2,h/2+2);c.rotate(-.02);c.fillText('keep it dry',0,0,w-50);c.restore()
    worn(w,h,40,4)
  })
  put('spec',(w,h)=>{
    c.fillStyle='#8f9089';c.beginPath();c.roundRect(3,3,w-6,h-6,10);c.fill();c.strokeStyle='#22241f';c.lineWidth=4;c.stroke()
    c.fillStyle='#1b1d1a';c.font='600 30px '+type;c.textAlign='left';c.textBaseline='middle'
    ;['MODEL  FT-14 / 07','INPUT  12-32 V DC  5 A','SEALED TO 1 M  /  30 MIN','DO NOT OPEN IN THE FIELD'].forEach((t,i)=>c.fillText(t,20,36+i*42,w-36))
    worn(w,h,60,4)
  })
  put('shade',(w,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#000c');g.addColorStop(.35,'#0005');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,0,w,h)})
  put('ports',(w,h)=>{c.fillStyle='#b9b7a8';c.font='600 62px '+type;c.textAlign='center';c.textBaseline='middle';['LAN','DC IN','USB','ANT'].forEach((t,i)=>c.fillText(t,112+i*225,h/2))})
  put('arrow',(w,h)=>{c.fillStyle='#a1392b';c.beginPath();c.moveTo(w/2,8);c.lineTo(w-10,60);c.lineTo(w*.64,60);c.lineTo(w*.64,h-8);c.lineTo(w*.36,h-8);c.lineTo(w*.36,60);c.lineTo(10,60);c.fill();worn(w,h,40,5)})
  put('note',(w,h)=>{
    c.fillStyle='#e3d9ab';c.fillRect(4,4,w-8,h-8);c.fillStyle='#2a3550';c.font='italic 700 34px "Segoe Print","Comic Sans MS",cursive';c.textAlign='left';c.textBaseline='middle'
    ;['Net check 08:00 and 20:00','No names in the clear'].forEach((t,i)=>c.fillText(t,22,48+i*52,w-40));worn(w,h,30,4)
  })
}

export function createLaptopModel({light,uniforms:glow}){
  const root=new T.Group(),deck=new T.Group(),lid=new T.Group()
  root.scale.setScalar(.01);root.add(deck,lid);lid.position.set(0,axle,0)
  const g=grit(),shared={grit:{value:g},backlight:{value:0},dust:{value:1}}
  const patch=body=>sh=>{
    Object.assign(sh.uniforms,shared)
    sh.vertexShader='attribute float edge;varying float vEdge;varying vec2 vGrit;varying vec3 vSpot,vWay;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvEdge=edge;vGrit=uv;vSpot=position;vWay=normal;')
    sh.fragmentShader='uniform sampler2D grit;uniform float backlight,dust;varying float vEdge;varying vec2 vGrit;varying vec3 vSpot,vWay;float bare,worn;\n'+sh.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\nvec4 g1=texture2D(grit,vGrit),g2=texture2D(grit,vGrit*.23+.37);\n'+body)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=roughness;\nroughnessFactor=mix(roughnessFactor+(g1.r-.5)*.16+(g2.a-.5)*.22,.36,bare);roughnessFactor=mix(roughnessFactor,.3,worn);')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=mix(metalness,.82,bare);')
  }
  const paint=light(new T.MeshStandardMaterial({vertexColors:true,roughness:.66,metalness:.04,bumpMap:g,bumpScale:.55}),patch(`
    worn=0.;
    float zone=0.;
    #ifdef DECK
      // Where wrists rest and where the machine is picked up.
      vec2 a=(vSpot.xz-vec2(-10.6,18.6))/vec2(4.6,2.7),b=(vSpot.xz-vec2(9.8,18.9))/vec2(5.,2.6);
      zone=vWay.y>.5?.34*(exp(-dot(a,a))+exp(-dot(b,b))):0.;
      worn=min(.75,zone*1.5);
    #endif
    float hit=vEdge*.46+g1.g*.5+g2.g*.44+zone;
    float chip=smoothstep(.95,.985,hit);bare=smoothstep(1.03,1.055,hit);
    diffuseColor.rgb*=.8+.34*g2.a+.08*(g1.r-.5);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.5+vec3(.1,.099,.085),g1.b*.45);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.022,.023,.022),chip);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.415,.4)*(.75+.4*g1.r),bare);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.25,.175),dust*.24*smoothstep(.52,.86,g2.a)*max(0.,.35+vWay.y*.65)*(1.-bare));`),'paint')
  // The deck is the same paint with its worn places switched on.
  const deckPaint=paint.clone()
  deckPaint.defines={...deckPaint.defines,DECK:''}
  deckPaint.onBeforeCompile=paint.onBeforeCompile;deckPaint.customProgramCacheKey=()=>'laptopdeck'
  const polymer=(o,name,extra='')=>light(new T.MeshStandardMaterial({vertexColors:true,metalness:0,bumpMap:g,bumpScale:.5,...o}),patch(`
    worn=0.;bare=0.;
    diffuseColor.rgb*=.78+.42*g2.a;
    diffuseColor.rgb+=vEdge*.028*smoothstep(.35,.75,g1.g)+g1.b*.03;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.225,.16),dust*.2*smoothstep(.5,.85,g2.a)*max(0.,.3+vWay.y*.7));`+extra),name)
  const blackMat=polymer({roughness:.62},'black'),rubberMat=polymer({roughness:.88,bumpScale:1},'rubber')
  const steelMat=light(new T.MeshStandardMaterial({vertexColors:true,metalness:.86,roughness:.42,bumpMap:g,bumpScale:.3}),patch('worn=0.;bare=0.;diffuseColor.rgb*=.62+.6*g2.a-.2*g1.b;'),'steel')
  const mats={paint,deck:deckPaint,black:blackMat,rubber:rubberMat,steel:steelMat}
  const flat=[-PI/2,0,0],side=[0,0,PI/2],round3=[0,0,PI/2]

  // Deck.
  const d=new Shop(mats),half=deckHalf,back=-1.2,mid=(deckFront+back)/2,deep=deckFront-back
  d.add(slab(half*2,2.35,deep,1.2,.24),olive,[0,-1.425,mid],[0,0,0],'deck')
  d.add(slab(half*2+.05,.07,deep+.05,1.2,.03),dark,[0,-1.05,mid],[0,0,0],'black')
  d.add(plate([-half+.06,-deckFront+.06,half-.06,-back-.06,1.14],[[-15.1,-keysEnd-.38,15.1,-firstRow+.38,.35],[-pad.w/2-.32,-padButtons.z-.7,pad.w/2+.32,-pad.z+pad.h/2+.12,.35]],.27),olive,[0,-.27,0],flat,'deck')
  d.add(plate([-15.02,-keysEnd-.3,15.02,-firstRow+.3,.33],[[-14.42,-keysEnd-.16,14.42,-firstRow+.16,.22]],.36,.08),black,[0,-.29,0],flat,'black')
  // Trackpad well.
  d.add(new T.BoxGeometry(9,.05,5),dark,[0,-.27,11.8],[0,0,0],'black')
  for(const [x,z] of [[-15.95,11.3],[15.95,11.3],[-15.95,1.25],[15.95,1.25],[-7.4,20.4],[7.4,20.4]])d.screw(x,0,z)
  // Speakers, power button, lamps along the hinge.
  for(const s of [-1,1])for(let i=0;i<16;i++)d.add(new T.CapsuleGeometry(.05,.42,2,6),dark,[s*(3.1+i*.2),-.02,.86],[PI/2,0,0],'black')
  d.add(slab(1.5,.12,.56,.26,.04),dark,[13.4,.02,.88],[0,0,0],'black');d.add(slab(1.18,.13,.36,.17,.05),0x44463f,[13.4,.06,.88],[0,0,0],'rubber')
  // Hinge barrels, with the lid's own knuckles between them.
  for(const s of [-1,1]){
    for(const x of [8.75,13.15]){
      d.add(new T.CylinderGeometry(.5,.5,1.9,24),steel,[s*x,axle,0],round3,'steel')
      d.add(slab(1.86,.6,1.2,.3,.12),black,[s*x,.2,-.1],[0,0,0],'black')
      for(const e of [-.72,.72])d.add(new T.TorusGeometry(.5,.03,6,24),dark,[s*x+e,axle,0],[0,PI/2,0],'black')
    }
    d.add(new T.CylinderGeometry(.32,.4,.1,20),steel,[s*14.15,axle,0],round3,'steel')
    d.add(new T.CylinderGeometry(.16,.16,.03,6),0x070707,[s*14.21,axle,0],round3,'black')
  }
  // Rubber on the corners, doors over the ports, vents.
  for(const sx of [-1,1])for(const sz of [-1,1]){
    d.add(bumper(-sx,sz,4.4,1.02,2.94),rubber,[sx*(half+.3),-2.78,sz>0?deckFront+.3:back-.3],flat,'rubber')
    for(let i=0;i<3;i++)d.add(new T.BoxGeometry(.06,1.9,.12),0x0c0d0c,[sx*(half+.31),-1.3,(sz>0?deckFront:back)-sz*(1.5+i*.5)],[0,0,0],'rubber')
  }
  for(const [s,z,w] of [[-1,5.4,3.6],[-1,10,4.2],[-1,14.6,3.4],[1,10.4,4.4],[1,15,3.2]]){
    d.add(slab(1.55,.2,w,.3,.07),rubber,[s*(half+.05),-1.6,z],side,'rubber')
    d.add(slab(.34,.12,w*.4,.16,.05),0x3a3b38,[s*(half+.15),-2.05,z],side,'rubber')
    d.screw(s*(half+.13),-1.15,z-w*.38,[0,0,-s*PI/2],.13);d.screw(s*(half+.13),-1.15,z+w*.38,[0,0,-s*PI/2],.13)
  }
  for(let i=0;i<9;i++)d.add(new T.BoxGeometry(.08,1.3,.2),0x050505,[half+.01,-1.5,3+i*.46],[0,0,0],'black')
  // Folding handle on the front edge, and the catch for the lid.
  const bar=new T.CapsuleGeometry(.72,12.6,6,18);bar.scale(1,1,.82);d.add(bar,rubber,[0,-1.5,deckFront+2.5],round3,'rubber')
  for(let i=0;i<13;i++)d.add(new T.TorusGeometry(.72,.045,6,20),0x161715,[-5.4+i*.9,-1.5,deckFront+2.5],[0,PI/2,0],'rubber')
  for(const s of [-1,1]){
    d.add(slab(1.05,1,3.6,.45,.2),black,[s*7.1,-1.5,deckFront+1.2],[0,0,0],'black')
    d.add(new T.CylinderGeometry(.34,.34,1.3,16),steel,[s*7.1,-1.5,deckFront+.35],round3,'steel')
  }
  d.add(slab(5,.6,.3,.12,.06),dark,[0,-.45,deckFront+.02],[0,0,0],'black')
  deck.add(...d.bake().children)

  // Lid. Plan coordinates of `slab` are turned so that z becomes the thickness.
  const l=new Shop(mats),up=[PI/2,0,0],y0=.64,y1=21.45,h=(y1-y0)
  l.add(slab(half*2,.95,h,1.2,.3),olive,[0,(y0+y1)/2,-.58],up,'paint')
  l.add(slab(27.6,.22,14.6,.9,.1),olive,[0,11.2,-1.08],up,'paint')
  for(const y of [2.7,19.7])l.add(slab(23,.16,.55,.26,.07),olive,[0,y,-1.08],up,'paint')
  l.add(plate([-half+.1,y0+.04,half-.1,y1-.06,1.1],[[-screen.w/2-.14,screen.bottom-.14,screen.w/2+.14,screen.bottom+screen.h+.14,.16]],.42,.1),black,[0,0,-.15],[0,0,0],'black')
  // A soft gasket all round the glass.
  l.add(plate([-screen.w/2-.62,screen.bottom-.42,screen.w/2+.62,screen.bottom+screen.h+.5,.6],[[-screen.w/2-.4,screen.bottom-.28,screen.w/2+.4,screen.bottom+screen.h+.33,.4]],.09,.03),dark,[0,0,.22],[0,0,0],'rubber')
  l.add(new T.PlaneGeometry(screen.w+.9,screen.h+.9),0x020202,[0,screen.bottom+screen.h/2,-.07],[0,0,0],'black')
  for(const sx of [-1,1])for(const sy of [-1,1]){
    l.add(bumper(-sx,-sy,4.6,.98,1.62),rubber,[sx*(half+.3),sy>0?y1+.3:y0-.1,-1.26],[0,0,0],'rubber')
    if(sy>0)for(let i=0;i<3;i++)l.add(new T.BoxGeometry(.1,.07,1.1),0x0c0d0c,[sx*(half+.3),y1-1.5-i*.5,-.5],[0,0,0],'rubber')
    l.screw(sx*(half-1.75),sy>0?y1-.5:y0+.36,.27,up,.15);l.screw(sx*12.6,sy>0?17.6:4.8,-1.19,[-PI/2,0,0],.27)
  }
  for(const s of [-1,1]){
    l.add(new T.CylinderGeometry(.49,.49,2.3,24),olive,[s*10.95,0,0],round3,'paint')
    l.add(slab(2.2,.7,1,.2,.12),olive,[s*10.95,.5,-.3],up,'paint')
  }
  l.add(new T.CylinderGeometry(.42,.42,13,20),dark,[0,0,0],round3,'rubber')
  l.add(slab(13,.5,.8,.2,.1),dark,[0,.5,-.25],up,'rubber')
  // Camera, microphones and the lamp beside them.
  const top=screen.bottom+screen.h+.6
  l.add(new T.CylinderGeometry(.27,.27,.04,24),0x0a0a0a,[0,top,.28],up,'black');l.add(new T.TorusGeometry(.27,.03,8,24),0x55564f,[0,top,.29],[0,0,0],'steel')
  l.add(new T.SphereGeometry(.15,16,10).scale(1,1,.35),0x05060a,[0,top,.3],[0,0,0],'steel')
  for(const x of [-1.9,1.9])l.add(new T.CylinderGeometry(.05,.05,.03,8),0x000000,[x,top,.27],up,'black')
  for(let i=0;i<4;i++)l.add(slab(.7,.1,.3,.13,.04),0x3a3b38,[10.6+i*1,screen.bottom-.5,.27],up,'rubber')
  // Latch.
  l.add(slab(4.6,.7,.7,.2,.14),0x3c3f39,[0,y1+.12,-.4],up,'black');l.add(slab(3.2,.3,.5,.12,.06),steel,[0,y1+.32,.05],up,'steel')
  lid.add(...l.bake().children)

  // Prints and stickers.
  const sheet=canvas(1024,1024,decals),print=light(new T.MeshStandardMaterial({map:sheet,transparent:true,roughness:.8,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),null,'print')
  function stick(group,list){
    const pos=[],nor=[],uv=[],idx=[]
    for(const {mark,at,w,turn=0,face,h:tall,flip} of list){
      const [mx,my,mw,mh]=marks[mark]??mark,k=pos.length/3,hh=tall??w*mh/mw,x=new T.Vector3(cos(turn),sin(turn),0),y=new T.Vector3(-sin(turn),cos(turn),0),n=new T.Vector3(0,0,1)
      const e=new T.Euler(...face);x.applyEuler(e);y.applyEuler(e);n.applyEuler(e)
      for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        const p=new T.Vector3(...at).addScaledVector(x,a*w/2).addScaledVector(y,b*hh/2)
        pos.push(p.x,p.y,p.z);nor.push(n.x,n.y,n.z);uv.push((mx+(a*(flip?-1:1)+1)/2*mw)/1024,1-(my+(1-b)/2*mh)/1024)
      }
      idx.push(k,k+1,k+2,k,k+2,k+3)
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new T.Float32BufferAttribute(nor,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx)
    const m=new T.Mesh(geo,print);m.renderOrder=1;m.receiveShadow=true;group.add(m)
  }
  const [lx,ly]=marks.leds
  stick(deck,[
    {mark:'sticker',at:[-8.6,.008,11.9],w:3.7,turn:.21,face:flat},{mark:'number',at:[11.6,.008,13.2],w:5.6,face:flat},
    {mark:'asset',at:[11.4,.008,11],w:4.4,turn:-.012,face:flat},{mark:'spec',at:[-12.4,.008,17.4],w:4.4,face:flat},
    {mark:'shade',at:[0,.01,.9],w:33,h:2,face:flat},
    ...[0,1,2,3].map(i=>({mark:[lx+i*64+(i===3?32:i===2?32:0),ly,64,64],at:[-13.9+i*1.15,.008,1.07],w:.42,face:flat})),
    ...[5.4,10,14.6].map((z,i)=>({mark:[marks.ports[0]+[1,0,2][i]*225,marks.ports[1],225,110],at:[-half-.16,-1.45,z],w:1.5,face:[0,-PI/2,0]}))
  ])
  stick(lid,[
    {mark:'brand',at:[0,screen.bottom-.5,.275],w:4,face:[0,0,0]},
    {mark:'lid',at:[-2.2,12.2,-1.205],w:17,face:[0,PI,PI]},{mark:'number',at:[-9.4,7,-1.205],w:6.5,face:[0,PI,PI]},
    {mark:'sticker',at:[9.8,8.3,-1.205],w:4.6,turn:-.3,face:[0,PI,PI]},{mark:'tape',at:[9.4,16.3,-1.205],w:6.6,turn:.05,face:[0,PI,PI]},{mark:'arrow',at:[0,20.6,-1.07],w:1,face:[0,PI,PI]}
  ])

  // Keys: one cap, drawn 78 times.
  const legendMap=canvas(1280,1024,legends);legendMap.anisotropy=16
  const cap=(()=>{
    const high=.44,geo=slab(1.72,high,1,.2,.1,4,3),p=geo.attributes.position,n=geo.attributes.normal
    for(let i=0;i<p.count;i++){
      const y=p.getY(i)/high+.5,k=1-.13*y
      p.setXYZ(i,p.getX(i)*k,y*high,p.getZ(i)*(1-.15*y)+.012*y)
      // The top is dished, which only shows in how it catches light.
      if(n.getY(i)>.99){const v=new T.Vector3(-p.getX(i)*.2,1,-p.getZ(i)*.16).normalize();n.setXYZ(i,v.x,v.y,v.z)}
    }
    const out=new T.InstancedBufferGeometry();out.index=geo.index
    for(const [name,a] of Object.entries(geo.attributes))out.setAttribute(name,a)
    return out
  })()
  const spot=new Float32Array(keys.length*4),tile=new Float32Array(keys.length*3),press=new Float32Array(keys.length)
  const polished=new Set(['KeyW','KeyA','KeyS','KeyD','KeyE','Space','Enter'])
  for(const k of keys){spot.set([k.x,k.z,k.w,k.depth],k.i*4);tile.set([k.i%tiles.cols,tiles.rows-1-floor(k.i/tiles.cols),polished.has(k.code)?1:0],k.i*3)}
  cap.setAttribute('spot',new T.InstancedBufferAttribute(spot,4));cap.setAttribute('tile',new T.InstancedBufferAttribute(tile,3))
  const pressed=new T.InstancedBufferAttribute(press,1).setUsage(T.DynamicDrawUsage);cap.setAttribute('press',pressed)
  cap.instanceCount=keys.length
  const keyMat=light(new T.MeshStandardMaterial({color:0x252725,roughness:.6}),sh=>{
    Object.assign(sh.uniforms,shared,{legend:{value:legendMap}})
    sh.vertexShader='attribute vec4 spot;attribute vec3 tile;attribute float press,edge;varying vec2 vCap;varying vec3 vTile;varying float vRise,vTop,vEdge;\n'+sh.vertexShader
      .replace('#include <begin_vertex>',`vec3 transformed=position;
        transformed.x+=sign(position.x)*(spot.z-1.)*${(pitch/2).toFixed(3)};transformed.z*=spot.w-.16;
        vCap=vec2(transformed.x/1.36+.5,.5-position.z/.8);vTile=tile;vRise=position.y/.44;vTop=step(.9,normal.y);vEdge=edge;
        transformed+=vec3(spot.x,-.2-.2*press,spot.y);`)
    sh.fragmentShader='uniform sampler2D grit,legend;uniform float backlight;varying vec2 vCap;varying vec3 vTile;varying float vRise,vTop,vEdge;float ink;\n'+sh.fragmentShader
      .replace('#include <color_fragment>',`
        vec2 in2=step(vec2(0.),vCap)*step(vCap,vec2(1.));
        ink=vTop*in2.x*in2.y*texture2D(legend,(vTile.xy+clamp(vCap,.01,.99))/vec2(${tiles.cols}.,${tiles.rows}.),-.5).r;
        vec4 g1=texture2D(grit,vCap*.13+vTile.xy*.31);
        diffuseColor.rgb*=(.35+.65*vRise)*(.82+.36*g1.a);diffuseColor.rgb+=vEdge*.02*vRise;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.55,.48),ink*(.92-.3*g1.g));`)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(roughness+(g1.r-.5)*.14,.4,vTop*vTile.z*.8);')
      .replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=backlight*vec3(1.,.78,.5)*(ink*.95+(1.-vRise)*(1.-vRise)*.2);')
  },'keys')
  const caps=new T.Mesh(cap,keyMat);caps.frustumCulled=false;caps.receiveShadow=true;deck.add(caps)
  // Light leaks out between the keys at night.
  const well=light(new T.MeshStandardMaterial({color:0x0b0c0b,roughness:.8}),sh=>{
    Object.assign(sh.uniforms,shared)
    sh.fragmentShader='uniform float backlight;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=backlight*vec3(1.,.7,.38)*.3;')
  },'well')
  const floorMesh=new T.Mesh(new T.PlaneGeometry(28.9,keysEnd-firstRow+.4).rotateX(-PI/2),well);floorMesh.position.set(0,-.2,(keysEnd+firstRow)/2);deck.add(floorMesh)

  // Trackpad and buttons move, so they are their own parts.
  const touch=light(new T.MeshStandardMaterial({color:0x2a2c2a,roughness:.5}),sh=>{
    Object.assign(sh.uniforms,shared)
    sh.vertexShader='varying vec3 vSpot;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvSpot=position;')
    sh.fragmentShader='uniform sampler2D grit;varying vec3 vSpot;\n'+sh.fragmentShader
      .replace('#include <color_fragment>','vec4 g1=texture2D(grit,vSpot.xz*.11),g2=texture2D(grit,vSpot.xz*.05+.3);float rub=exp(-dot(vSpot.xz*vec2(.42,.8),vSpot.xz*vec2(.42,.8)));diffuseColor.rgb*=.8+.4*g2.a+.3*g1.b;')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=roughness+(g1.r-.5)*.1+(g2.a-.5)*.2-.2*rub;')
  },'touch')
  const surface=new T.Mesh(slab(pad.w,.2,pad.h,.22,.04),touch);surface.position.set(pad.x,-.17,pad.z)
  const buttons=[-1,1].map(s=>{const m=new T.Mesh(slab(padButtons.w,.24,padButtons.h,.2,.07),touch);m.position.set(s*(padButtons.w/2+.03),-.13,padButtons.z);return m})
  deck.add(surface,...buttons)

  // Lamps: power, battery, link, storage, and the camera's.
  const lampGeo=new T.SphereGeometry(.105,10,8).scale(1,.6,1),lampMat=[],lamps=[]
  for(let i=0;i<4;i++){
    const m=new T.MeshBasicMaterial({color:0}),o=new T.Mesh(lampGeo,m)
    o.position.set(-13.9+i*1.15,.02,.68);deck.add(o);lampMat.push(m);lamps.push(m.color)
  }
  const ring=new T.Mesh(new T.TorusGeometry(.12,.03,6,18).rotateX(PI/2),new T.MeshBasicMaterial({color:0}));ring.position.set(13.4,.135,.88);deck.add(ring);lamps.push(ring.material.color)

  for(const m of [...deck.children,...lid.children])if(m.isMesh&&m!==caps&&m.material!==print&&m.material.isMeshStandardMaterial){m.receiveShadow=true;m.castShadow=m.material!==well}
  for(const m of [...deck.children,...lid.children]){
    m.frustumCulled=false
    if(m!==surface){m.updateMatrix();m.matrixAutoUpdate=false}
  }
  deck.updateMatrix();deck.matrixAutoUpdate=false
  // Where the active part of the screen lies, in lid space.
  const at=(u,v,out)=>out.set((u-.5)*screen.w,screen.bottom+v*screen.h,screen.z)
  return {root,deck,lid,caps,press,pressed,surface,buttons,lamps,backlight:shared.backlight,dust:shared.dust,at,
    open(angle){lid.rotation.x=PI/2-angle},
    // Fonts may arrive after the model was made.
    reprint(){for(const [map,fn] of [[legendMap,legends],[sheet,decals]]){fn(map.image.getContext('2d'),map.image.width,map.image.height);map.needsUpdate=true}}
  }
}
