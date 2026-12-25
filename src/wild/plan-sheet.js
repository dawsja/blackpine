import {Box3,Matrix4,Vector3} from 'three'
import {canvas} from './mesh.js'
import {stamp} from './paper-print.js'
import {catalog,tiers,maxHealth} from './build-grid.js'
import {bill,materialName,planOrder} from './build-plans.js'
import {STATION_KINDS,stationPattern} from './models/homestead-stations.js'
import {logCount} from './inventory.js'
import {key} from './bindings.js'
import drawings from './textures/plan-plates.webp?inline'
import background from './textures/plan-paper.webp?inline'

const ink='#f0f6ee',pale='#b3d7e4',pencil='#ffda79',navy='#103451',rule='#b2dce3ae'
const notes={
  foundation:['3 × 3 m','Stilts adjust to slopes and shallow water.'],
  floor:['3 × 3 m','Span walls or posts to add a storey.'],
  hatch:['3 × 3 m','Face the opening toward the ladder.'],
  pillar:['2.8 m high','Support the corner of a raised floor.'],
  stairs:['2.8 m rise','Join floors one storey apart.'],
  ramp:['2.8 m rise','A continuous slope to the next floor.'],
  wall:['3 × 2.8 m','Enclose a room or line a perimeter.'],
  door:['3 × 2.8 m','A hinged door that takes barricades.'],
  window:['3 × 2.8 m','Swing the shutters out to fire through.'],
  half:['3 × 1.4 m','Cover for a landing or terrace.'],
  rail:['3 × 1.05 m','Guard the edge of a raised platform.'],
  ladder:['2.8 m high','Climb a wall or pass through a hatch.'],
  flat:['3 × 3 m','Keep rain and snow off a room.'],
  shed:['3 × 3 m','Pitch the roof away from a wall.'],
  gable:['3 × 3 m','Join ridges to cover a longer room.'],
  corner:['3 × 3 m','Turn a sloping roof around a corner.'],
  crate:['1.18 m wide','Claim a base and store supplies.'],
  bench:['1.7 m wide','Claim a base and share supplies.'],
  fire:['0.91 m wide','Light the perimeter after nightfall.'],
  barrel:['1.1 m high','Leave uncovered to collect rainwater.'],
  spikes:['3 × 2.3 m','Slow and wound pressing infected.'],
  gate:['6 × 2.55 m','Two wall spans for vehicle access.'],
  dryingRack:['2.43 m span','Leave air between the hanging strips.'],
  smoker:['2.30 m high','Keep the flue clear of roof timbers.'],
  workbench:['2.14 m wide','Leave room to turn the vise handle.'],
  cistern:['1.84 m high','Keep the rim open to the rain.'],
  garden:['2.56 × 1.66 m','Sow in rows. Keep the soil damp.'],
  generator:['1.12 m wide','Face the exhaust away from shelter.'],
  floodlight:['1.31 m base','Aim both lamps across the approach.'],
  alarm:['2.35 m centres','Stretch the wire across a narrow path.'],
  campfire:['1.52 m span','Set the tripod astride the stone ring.'],
  leanto:['2.85 m span','Set the low edge into the wind.'],
  bunk:['2.17 m long','Keep bedding under a sound roof.']
}
// Fixed order of the original copper plates, six across and three tiers.
// The live catalog can grow without shifting the second and third tiers.
const atlasKinds=['foundation','floor','hatch','pillar','wall','door','window','half','rail','ladder','stairs','ramp',
  'flat','shed','gable','corner','spikes','gate','crate','bench','fire','barrel']
const number=n=>String(n).padStart(2,'0')
function lettering(g){
  return (text,x,y,size,colour=ink,align='left',limit=1000,condensed=true)=>{
    g.fillStyle=colour;g.textAlign=align;g.textBaseline='middle'
    g.font='600 '+size+'px "'+(condensed?'Barlow Condensed':'Barlow')+'", Arial'
    g.fillText(text,x,y,limit)
  }
}
function line(g,x,y,u,v,colour=rule,w=2){
  g.strokeStyle=colour;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()
}
// Make the new plates directly from the same cuts used on site. As in
// bake-plans.mjs, a depth pass hides rear edges before ruling the visible
// creases, silhouettes and fine diagonal hatching. Cache just the small print.
const elevations=new Map()
function elevation(kind,tier){
  const key=kind+tier
  if(elevations.has(key))return elevations.get(key)
  const {main,moves}=stationPattern(kind,tier,1),parts=[main]
  for(const m of moves){
    if(m.axis==='level'){m.geometry.dispose();continue}
    parts.push(m.geometry.rotateY(m.angle*.27).translate(m.x,m.y,m.z))
  }
  const W=864,H=576,bounds=new Box3(),box=new Box3()
  const tilt=kind==='garden'||kind==='campfire'?.55:.35
  const angle=kind==='bunk'?-1.06:kind==='alarm'||kind==='dryingRack'?-.32:-.61
  const turn=new Matrix4().makeRotationX(tilt).multiply(new Matrix4().makeRotationY(angle))
  // Project positions only. Relighting packed vertex normals and computing
  // new bounding spheres on each transform would waste the idle window.
  for(const geo of parts){
    const pos=geo.attributes.position.applyMatrix4(turn)
    bounds.union(box.setFromBufferAttribute(pos))
  }
  const size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3())
  const scale=Math.min((W-28)/size.x,(H-24)/size.y)
  const projection=new Matrix4().makeScale(scale,-scale,scale).setPosition(W/2-center.x*scale,H/2+center.y*scale,-center.z*scale)
  const depth=new Float32Array(W*H).fill(-1e4),shade=new Float32Array(W*H)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3(),sun=new Vector3(-.48,-.78,.4)
  for(const geo of parts){
    const pos=geo.attributes.position.applyMatrix4(projection),index=geo.index.array
    for(let i=0;i<index.length;i+=3){
      a.fromBufferAttribute(pos,index[i]);b.fromBufferAttribute(pos,index[i+1]);c.fromBufferAttribute(pos,index[i+2])
      const x0=Math.ceil(Math.min(a.x,b.x,c.x)),x1=Math.max(a.x,b.x,c.x)
      const y0=Math.ceil(Math.min(a.y,b.y,c.y)),y1=Math.max(a.y,b.y,c.y)
      b.sub(a);c.sub(a);normal.crossVectors(b,c)
      if(Math.abs(normal.z)<.0001)continue
      const inv=1/normal.z,tone=Math.abs(normal.normalize().dot(sun))
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const u=((x-a.x)*c.y-(y-a.y)*c.x)*inv,v=((y-a.y)*b.x-(x-a.x)*b.y)*inv
        if(u<0||v<0||u+v>1)continue
        const z=a.z+u*b.z+v*c.z,j=y*W+x
        if(z>depth[j]){depth[j]=z;shade[j]=tone}
      }
    }
    geo.dispose()
  }
  const plate=document.createElement('canvas')
  plate.width=W/2;plate.height=H/2
  const g=plate.getContext('2d'),img=g.createImageData(W/2,H/2),data=img.data
  for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){
    let value=0
    for(let k=0;k<4;k++){
      const i=(y+(k>>1))*W+x+(k&1),z=depth[i],s=shade[i]
      if(z===-1e4)continue
      const edge=Math.max(Math.abs(depth[i-2]+depth[i+2]-2*z),Math.abs(depth[i-2*W]+depth[i+2*W]-2*z))
      if(edge>65)value+=255
      else if(edge>2.4||Math.abs(shade[i+2]-s)>.21||Math.abs(shade[i+2*W]-s)>.21)value+=210
      else value+=14+42*s+((x+y*2)%23<4?85*(1-s*.8):0)
    }
    const j=y*W+2*x
    data[j]=value*.235;data[j+1]=data[j+2]=value*.25;data[j+3]=255
  }
  g.putImageData(img,0,0)
  elevations.set(key,plate)
  return plate
}
function plate(g,img,kind,tier,x,y,w,h){
  const slot=atlasKinds.indexOf(kind)
  if(slot>=0&&!img.width)return
  const width=Math.min(w,h*1.5),height=width/1.5
  g.save();g.globalCompositeOperation='screen'
  if(slot<0)g.drawImage(elevation(kind,tier),x-width/2,y-height/2,width,height)
  else{
    const i=(tier-1)*atlasKinds.length+slot,sw=img.width/6,sh=img.height/11
    g.drawImage(img,i%6*sw,Math.floor(i/6)*sh,sw,sh,x-width/2,y-height/2,width,height)
  }
  g.restore()
}
function paint(g,s,photos,hover,costs){
  const {book,kind,tier}=s.build,print=lettering(g)
  const [paper,atlas]=photos
  g.fillStyle='#124164';g.fillRect(0,0,2304,1536)
  if(paper.width)g.drawImage(paper,0,0,2304,1536)
  g.strokeStyle=rule;g.lineWidth=3;g.strokeRect(36,36,2232,1464)
  g.strokeStyle='#d1eafa70';g.lineWidth=1.5;g.strokeRect(28,28,2248,1480)
  line(g,1535,36,1535,1500);line(g,36,1382,2268,1382)
  line(g,36,164,2268,164);line(g,36,280,1535,280)
  stamp(g,115,100,ink)
  print('BUILDING PLANS',194,98,84)
  print('BLACKPINE   /   FIELD MANUAL',1482,104,38,pale,'right',510)
  print(catalog[kind][0],1593,100,67,ink,'left',644)
  for(const a of book.areas){
    const {x,y,w,h}=a,m=x+w/2,n=y+h/2
    if(a.tab!=null){
      const active=book.page===a.tab
      if(active||hover===a){
        g.fillStyle=active?pencil:'#c7edff24';g.fillRect(x,y+7,w,h-14)
      }
      print(a.name,m,n,46,active?navy:ink,'center',w-22)
    }else if(a.kind){
      const selected=kind===a.kind
      if(selected){
        g.fillStyle='#81d8ff1c';g.fillRect(x,y,w,h)
        g.strokeStyle=pencil;g.lineWidth=4;g.strokeRect(x+2,y+2,w-4,h-4)
        for(const X of [x,x+w])for(const Y of [y,y+h]){
          line(g,X,Y,X+(X===x?26:-26),Y,pencil,9)
          line(g,X,Y,X,Y+(Y===y?26:-26),pencil,9)
        }
      }else if(y+h<1340)line(g,x+12,y+h+5,x+w-12,y+h+5,'#bee1ed60')
      print(number(planOrder.indexOf(a.kind)+1),x+31,y+43,32,selected?pencil:pale)
      plate(g,atlas,a.kind,tier,m,n-31,w-104,h-100)
      print(catalog[a.kind][0],m,y+h-46,46,selected?pencil:ink,'center',w-98)
    }else if(a.tier){
      const active=tier===a.tier
      if(active||hover===a){g.fillStyle=active?'#b0ddf225':'#89bde71c';g.fillRect(x,y,w,h)}
      g.beginPath();g.arc(x+34,n,16,0,Math.PI*2);g.lineWidth=3;g.strokeStyle=active?pencil:pale;g.stroke()
      if(active){g.beginPath();g.arc(x+34,n,9,0,Math.PI*2);g.fillStyle=pencil;g.fill()}
      print(tiers[a.tier],x+78,n,43,active?pencil:ink)
      print(maxHealth(kind,a.tier)+' HP',x+w-25,n,33,active?pencil:pale,'right')
    }else if(a.place){
      g.fillStyle=a===hover?ink:pencil;g.fillRect(x,y,w,h)
      print('Preview placement',x+50,n-1,49,navy)
      line(g,x+w-112,n,x+w-52,n,navy,5)
      for(const d of [-1,1])line(g,x+w-52,n,x+w-76,n+d*23,navy,5)
    }else if(a.exit)print('['+key('build')+']   Close',x+w-28,n,42,hover===a?pencil:ink,'right',w-28)
  }
  // Dimension ticks and extension lines on the elevation.
  const left=1638,right=2172,dim=511
  g.setLineDash([9,10])
  for(const x of [left,right])line(g,x,218,x,dim+23)
  g.setLineDash([])
  for(const x of [left,right])line(g,x-12,dim+12,x+12,dim-12,ink,3)
  line(g,left,dim,1776,dim);line(g,2035,dim,right,dim)
  plate(g,atlas,kind,tier,1905,335,530,298)
  print(notes[kind][0],1905,dim,37,pale,'center',237)
  print(notes[kind][1],1905,582,35,ink,'center',630,false)
  line(g,1588,631,2220,631)
  print('MATERIAL',1592,672,35,pale);print('['+key('tier')+']   Change',2213,672,32,pale,'right')
  line(g,1588,977,2220,977)
  const split=costs.length>3,rows=Math.ceil(costs.length/(split?2:1)),pitch=Math.min(84,180/rows)
  print('SUPPLIES',1592,1018,35,pale);print('HAVE   /   NEED',2192,1018,32,pale,'right')
  if(split)line(g,1905,1047,1905,1226,rule,1.5)
  for(const [i,{id,have,need}] of costs.entries()){
    const x=i<rows?1594:1924,y=1047+pitch*(i%rows+.5),end=x+(split?272:550)
    const ok=have>=need,c=ok?'#baefc6':'#ffb08a',size=Math.min(split?39:47,pitch*.78)
    const label=materialName(id,need)??id
    print(label[0].toUpperCase()+label.slice(1),x,y,size,ink,'left',split?143:352)
    print(have+' / '+need,end-32,y,size,c,'right',split?90:145)
    if(ok){
      line(g,end-17,y,end-6,y+10,c,5);line(g,end-6,y+10,end+13,y-13,c,5)
    }else print('!',end,y,size,c,'center')
  }
  if(costs.length===1&&costs[0].id==='wood'&&logCount(s))print('['+key('axe')+']   Split logs into planks',1595,1180,36,pale)
  print('Click a drawing to preview',106,1442,41,pencil,'left',510)
  print('Place a free plan, then hold ['+key('use')+'] to add supplies.',812,1442,39,ink,'left',1080,false)
}

export function planSheet(){
  // Pre-decode in the background. Allocate the large drawing surface
  // only when the player opens a plan for the first time.
  const images=[background,drawings].map(url=>{const img=new Image();img.src=url;return img})
  let texture,last
  // One plate per idle turn, starting after the survey has finished. Leave
  // the two upgraded editions until somebody actually opens the plan book.
  const queue=[],queued=new Set()
  let scheduled=false
  function warm(tier=1){
    if(queued.has(tier))return
    queued.add(tier)
    // A decoded WebP can still block the first screen-blended draw of the
    // 66-tile atlas. Resolve its bitmap ahead of time, retaining the image
    // as the fallback on browsers without bitmap support.
    if(tier===1&&typeof createImageBitmap==='function')images.forEach((image,i)=>{
      image.decode?.().then(()=>createImageBitmap(image)).then(bitmap=>{images[i]=bitmap}).catch(()=>{})
    })
    if(typeof requestIdleCallback!=='function')return
    for(const kind of STATION_KINDS)if(!elevations.has(kind+tier))queue.push([kind,tier])
    if(scheduled||!queue.length)return
    scheduled=true
    requestIdleCallback(function draw(){
      if(queue.length){
        elevation(...queue.shift())
        requestIdleCallback(draw)
      }else scheduled=false
    })
  }
  function update(s){
    if(!texture){warm();warm(2);warm(3)}
    const b=s.build,page=b.book,a=page.hover()
    const costs=bill(s,b.kind,b.tier)
    const sig=[b.kind,b.tier,logCount(s),key('axe'),...costs.map(row=>row.have),
      a?.tab,a?.place,a?.exit,a?.tier,images[0].width,images[1].width,
      key('tier'),key('use'),key('build')].join('/')
    if(last!==sig){
      texture??=canvas(2304,1536,()=>{})
      paint(texture.image.getContext('2d'),s,images,a,costs)
      texture.needsUpdate=true;last=sig
    }
    return texture
  }
  // A small, public page for observers. Never copy the local player's
  // selection, cursor or inventory onto a teammate's paper.
  let print
  function squadPage(){
    if(!print&&images.every(img=>img.width))print=canvas(576,384,g=>{
      g.scale(.25,.25)
      g.drawImage(images[0],0,0,2304,1536)
      stamp(g,115,100,ink)
      lettering(g)('BUILDING PLANS',194,98,84)
      line(g,36,164,2268,164)
      for(let i=0;i<6;i++)plate(g,images[1],planOrder[i],1,384+i%3*768,495+650*Math.floor(i/3),695,534)
      g.strokeStyle=rule;g.lineWidth=6;g.strokeRect(36,36,2232,1464)
    })
    return print
  }
  return {update,squadPage,warm}
}
