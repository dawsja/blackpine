import * as T from 'three'
import {rng} from '../land.js'
import {canvas} from '../mesh.js'
import {finishId as m} from '../urban-batch.js'
import {rubble} from '../urban-interiors.js'
import {sash} from './windows.js'
import {lathe,radio} from './fittings.js'
import {drum,jerry} from './containers.js'

const {PI,sin,cos,hypot}=Math
const tau=PI*2,h=1.2,front=-5.35,back=-10.44,roof=h+4.02
const pine=0x284344,oxide=0x6f2d23,red=0x963f30,ochre=0x9e8338,ivory=0xd5c6a6
const putty=0x9e9c90,plinth=0x6d6e68,zinc=0x90958d,steel=0x555e5b,iron=0x373f3f
const rubber=0x242625,brass=0xb19053,oak=0x896547

// The common landmark sheet supplies the two large signs. The changeable
// price strips, porcelain badges and register drums share one small draw.
const plates={
  meterA:[0,0,512,256],meterB:[512,0,512,256],diesel:[0,256,512,128],regular:[512,256,512,128],
  tower:[0,384,640,320],prices:[0,704,640,256],service:[0,960,640,64],
  ice:[640,384,384,208],open:[640,592,384,144],air:[640,736,384,96],
  stop:[640,832,192,96],can:[832,832,192,96],office:[640,928,384,96]
}
function paintPlates(g){
  const rand=rng(1979),paper='#e6d9b9',green='#193c3c',rust='#8c3727',ink='#242725'
  const rect=(x,y,w,t,c)=>{g.fillStyle=c;g.fillRect(x,y,w,t)}
  function letters(x,y,w,size,text,c,font='"Barlow Condensed", Arial'){
    g.fillStyle=c;g.font='bold '+size+'px '+font
    g.textAlign='center';g.textBaseline='middle'
    g.fillText(text,x,y,w)
  }
  function edge(x,y,w,t,c,line=4){
    g.strokeStyle=c;g.lineWidth=line;g.strokeRect(x,y,w,t)
  }
  for(const [name,[x,y,w,t]] of Object.entries(plates)){
    g.save();g.translate(x,y);g.beginPath();g.rect(0,0,w,t);g.clip()
    const cx=w/2,cy=t/2
    if(name.startsWith('meter')){
      rect(0,0,w,t,'#c6bea5');edge(9,8,w-18,t-16,ink,3)
      const a=name==='meterA'
      for(const [j,digits] of (a?['0918','1021','0899']:['1452','1498','0969']).entries()){
        const yy=58+j*70
        rect(25,yy-31,228,62,ink)
        for(let i=0;i<4;i++){
          const dx=31+i*55
          rect(dx,yy-26,50,52,i===3?'#7b3826':'#111716')
          letters(dx+25,yy,42,55,digits[i],paper,'monospace')
          rect(dx,yy-26,50,9,'#00000068');rect(dx,yy+21,50,5,'#00000080')
        }
        rect(j===2?85:140,yy+11,7,8,paper)
        letters(376,yy,205,j===2?31:43,['THIS SALE  $','GALLONS','PRICE PER GAL.'][j],ink)
      }
    }else if(name==='tower'){
      rect(0,0,w,t,green);edge(12,12,w-24,t-24,paper,6)
      for(let j=0;j<3;j++)rect(36,60+j*19,w-72,11,[rust,'#cb8045',paper][j])
      g.beginPath();g.arc(cx,82,86,0,tau);g.fillStyle=green;g.fill()
      g.beginPath();g.arc(cx,82,56,0,tau);g.fillStyle='#d47a40';g.fill()
      for(const [a,b,r] of [[260,47,68],[356,32,80],[315,64,56]]){
        g.beginPath();g.moveTo(a,b);g.lineTo(a+r,b+r*.84);g.lineTo(a-r,b+r*.84)
        g.fillStyle=paper;g.fill()
        g.beginPath();g.moveTo(a,b+12);g.lineTo(a+r,b+r*.84);g.lineTo(a-r*.49,b+r*.84)
        g.fillStyle=green;g.fill()
      }
      rect(240,112,160,34,green)
      for(let j=0;j<3;j++)rect(239+j*18,113+j*10,162-36*j,4,paper)
      letters(cx,195,w-67,111,'TIDEWATER',paper)
      letters(cx,267,w-87,39,'F U E L    &    S E R V I C E',paper)
    }else if(name==='prices'){
      rect(0,0,w,t,ink)
      for(let i=0;i<2;i++){
        const cy=67+i*122
        rect(10,cy-54,292,108,i?green:rust)
        letters(156,cy,262,73,i?'DIESEL':'REGULAR',paper)
        for(let j=0;j<2;j++){
          const dx=310+j*106
          rect(dx,cy-54,101,108,paper)
          letters(dx+50,cy,96,111,(i?'89':'96')[j],ink,'Arial')
        }
        rect(522,cy-54,107,108,paper)
        letters(575,cy-26,86,53,'9',ink)
        rect(546,cy-2,58,4,ink);letters(575,cy+25,89,45,'10',ink)
      }
    }else{
      const [text,bg,fg]={
        diesel:['DIESEL',green,paper],regular:['REGULAR',rust,paper],service:['TIRES   •   BATTERIES   •   TUNE-UPS',paper,green],
        office:['O F F I C E',green,paper],ice:['I C E',paper,'#315467'],open:['O P E N','#16221f','#cd6144'],
        air:['AIR  /  WATER',paper,rust],stop:['PUMP STOP',rust,paper],can:['SAE  30',paper,rust]
      }[name]
      rect(0,0,w,t,bg);edge(8,8,w-16,t-16,fg,3)
      letters(cx,cy,w-48,t*.76,text,fg,name==='open'?'monospace':'"Barlow Condensed", Arial')
    }
    // Pitted edges, sun bleaching, and rust bled out of the fasteners.
    for(let j=0;j<w*t/155;j++){
      const a=rand()*w,b=j%3?rand()*t:(j%2?t:0)+(j%2?-1:1)*rand()*12
      rect(a,b,1+rand()**4*16,1+rand()*3,j%4?'#3b281735':'#ffefca55')
    }
    for(const a of [17,w-17])for(const b of [17,t-17]){
      rect(a-3,b,6,rand()*27,'#73371968');rect(a-3,b-3,7,7,ink);rect(a-2,b-2,4,2,paper)
    }
    g.restore()
  }
}
function enamel(scene,hide){
  const pos=[],uv=[],indices=[]
  function plate(name,x,y,z,w,t,q=0){
    const [a,b,dx,dy]=plates[name],i=pos.length/3
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      const d=(u-.5)*w
      pos.push(x+d*cos(q),y+t*v,z-d*sin(q))
      uv.push((a+2+u*(dx-4))/1024,1-(b+2+(1-v)*(dy-4))/1024)
    }
    indices.push(i,i+1,i+2,i,i+2,i+3)
  }
  function finish(parent){
    if(typeof document==='undefined'||typeof CanvasRenderingContext2D==='undefined')return
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere()
    const map=canvas(1024,1024,paintPlates)
    const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({map,metalness:.18,roughness:.65}))
    mesh.name='Tidewater enamel and register drums'
    mesh.receiveShadow=true;mesh.userData.shotSurface='metal'
    parent.add(mesh);hide(scene,mesh)
  }
  return {plate,finish}
}

// The dark end of chart 74 belongs at the top for runoff, at the bottom
// for rising damp. Reverse both axes to keep outward normals on the face.
function drips(d,x,y,z,w,t,c=0xe49a69){
  const a=x-w/2,b=x+w/2
  d.panel([b,y,z],[a,y,z],[a,y-t,z],[b,y-t,z],74,c)
}
function pipeRun(f,path,r,c,n=6){
  for(let i=1;i<path.length;i++)f.pipe(path[i-1],path[i],r,c,n)
}
function hose(f,path,r,c,steps=22){
  const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)))
  const points=curve.getSpacedPoints(steps),{normals,binormals}=curve.computeFrenetFrames(steps,false)
  f.grid(7,steps,30,c,(u,v,i,j)=>{
    const a=tau*u,p=points[j].clone().addScaledVector(normals[j],r*cos(a)).addScaledVector(binormals[j],r*sin(a))
    return [p.x,p.y,p.z,.78+.21*cos(a)]
  })
}
function disc(f,x,y,z,r,c,n=14){
  f.face(Array.from({length:n},(_,i)=>{
    const a=tau*i/n
    return [x+r*cos(a),y+r*sin(a),z,.5+.48*cos(a),.5+.48*sin(a)]
  }),30,c)
}

// Both grades meet the existing walkable deck. Resurface them in separate
// pours so the pavement grain and tire marks follow the incline in metres.
function pavement(s,ramp,sides,worn){
  const {shell:k,detail:f,dirt:d}=s
  s.slab(0,0,-2.718,17.4,1.244,0xaaa393)
  s.slab(0,h,-7.915,14.6,5.13,0xa49e91)
  k.flat(0,h+.003,-7.91,14.56,5.11,3,0xa9a598)
  for(const [a,b,w,high,low] of [[front,-3.34,14.6,h,0],[-2.096,-.91,17.4,0,-.47]]){
    ramp(s,0,a,b,w,high,low,true)
    const y=z=>low+(b-z)*(high-low)/(b-a)
    function strip(batch,x,from,to,width,tile,color=0xffffff,lift=.012){
      const len=hypot(to-from,y(from)-y(to))
      batch.plane([x-width/2,y(to)+lift,to],[width,0,0],[0,y(from)-y(to),from-to],width,len,tile,color,.7,1)
    }
    for(let i=0;i<6;i++){
      const x=(i-2.5)*w/6
      strip(k,x,a,b,w/6,3,[0xbcb4a6,0xb9b6a8,0xb5b2a4,0xbfbbae][i%4],.005)
      if(i)strip(f,x-w/12,a,b,.019,30,0x413f38)
      if(i%2||high)strip(d,x,a,b,w/6,67)
      // Hairline fractures start at an expansion joint and peter out.
      if(i%3===(high?2:0)){
        let u=x-w/12,v=a+(b-a)*(.31+.32*worn())
        for(let j=0;j<9;j++){
          const p=u+.049+worn()*.19,q=v+(worn()-.5)*.171,r=.013-j*.0013
          f.panel([u,y(v)+.014,v+r],[p,y(q)+.014,q+r],[p,y(q)+.014,q],[u,y(v)+.014,v],30,iron)
          u=p;v=q
        }
      }
    }
    for(const z of [a,b-.029])strip(f,0,z,z+.028,w,30,0x484640)
    // One turning vehicle, with the two tracks offset on the upper grade.
    d.grid(1,6,66,0xc9b69f,(u,v)=>{
      const z=b+(a-b)*v,x=high?-.37-.71*v-.27*v*v:-.18-.19*v
      return [x+(u-.5)*2.451,y(z)+.017,z,1,u,v]
    })
    for(const side of sides){
      const x=side*(w/2-.097)
      strip(d,x-side*.31,a,b,.78,67)
      if(high){
        // Low retaining kerbs with a broken, faded safety stripe.
        strip(f,x,a,b,.178,1,plinth,.141)
        for(const edge of sides){
          const u=x+edge*.089
          const p=[u,high,a],q=[u,low,b],r=[u,low+.141,b],v=[u,high+.141,a]
          if(edge>0)f.panel(q,p,v,r,1,plinth)
          else f.panel(p,q,r,v,1,plinth)
        }
        f.wall(x,low,b,.178,.141,1,plinth)
        for(let i=0;i<6;i++){
          const u=a+(b-a)*i/6
          strip(f,x,u+.01,u+.29,.129,m.rust,i%2?ochre:iron,.145)
        }
      }
    }
  }
  d.flat(-.373,.014,-2.718,2.448,1.242,66)
  for(const x of [-6.5,-3.15,0,3.15,6.5])f.flat(x,.005,-2.718,.022,1.24,30,iron)
  for(const side of sides){
    const x=side*3
    d.flat(x-side*.75,.008,-2.65,2.04,1.19,75)
    d.flat(x+side*1.04,.009,-2.87,1.1,.82,69)
    d.flat(side*7.02,.012,-2.72,2.67,1.2,67)
    // Runoff collects in a cast-iron grate at the foot of the ramp.
    const u=side*5.61
    f.box(u,0,-3.126,1.64,.017,.274,iron,m.rust)
    f.flat(u,.019,-3.126,1.58,.222,30,rubber)
    for(let j=-10;j<=10;j++)f.flat(u+j*.073,.021,-3.126,.032,.221,30,steel)
    for(let j=0;j<21;j++){
      const a=side*(5.02+worn()*3.46),z=-3.23+worn()*.98,r=.018+worn()*.064
      f.pipe([a,0,z],[a+r*.13,r*.68,z+r*.21],r,j%2?plinth:oak,5,r*.58,1)
    }
  }
  for(const [x,z,w,t] of [[-2.45,-7.6,8.59,4.18],[4.5,-7.88,4.92,4.68]])
    s.shadow(x,h,z,w,t,.34,.23)
  s.shadow(0,h,-10.22,13.97,.15,.72,.62)
  for(const x of [-7,2,7])s.shadow(x,h,-7.96,.16,4.8,.43,.55)
  d.flat(-2.52,h+.013,-7.42,2.53,4.13,66)
  d.flat(-2.37,h+.014,-7.98,2.91,2.74,75)
  d.flat(-3.04,h+.015,-6.43,1.11,.72,69)
  d.flat(1.15,h+.014,-8.82,1.24,1.78,75)
  d.flat(-5.6,h+.015,-6.95,1.95,2.61,67)
  d.flat(4.6,h+.015,-7.98,3.95,3.98,67)
  d.flat(5.6,h+.014,-8.27,1.9,1.44,67)
  f.nearby(()=>{
    rubble(f,-5.64,h+.012,-8.86,worn,13)
    rubble(f,3.54,h+.012,-8.7,worn,10)
  })
}

function storefront(s,x,z,q,w,sill,t,shop=true){
  const {shell:k,detail:f,dirt:d,glass}=s
  for(const batch of [k,f,glass,d])batch.place(x,z,q,h+sill)
  // The sash sits between the inner and outer lips of the masonry reveal.
  sash(f,glass,0,0,.13,w,t,zinc,1,false,false)
  for(const a of [-1,1]){
    k.box(a*(w/2+.026),-.045,0,.092,t+.102,.323,steel)
    f.box(a*(w/2-.008),.012,.093,.029,t,.053,zinc)
  }
  k.box(0,t,.015,w+.18,.109,.33,steel)
  k.box(0,-.11,.012,w+.2,.074,.36,plinth,1)
  drips(d,0,-.11,.131,w,.36)
  if(shop){
    const count=q?6:9
    f.box(0,t-.052,-.193,w+.09,.086,.085,iron)
    f.nearby(()=>{
      for(let j=0;j<count;j++){
        const y=t-.113-j*.059,r=w*.49,drop=(q?-.013:.012)*j
        const a=[-r,y,-.191],b=[r,y-drop,-.191]
        const c=[r,y-drop+.044,-.229],e=[-r,y+.044,-.229]
        const color=j===count-1?steel:0xbfb698
        f.panel(a,b,c,e,30,color,.64,.93);f.panel(b,a,e,c,30,color,.6,.92)
      }
      for(const a of [-1,1]){
        const u=a*w*.32
        f.pipe([u,t,-.182],[u,t-.136-count*.063-(a>0?.11:0),-.182],.005,ivory,4)
      }
    })
  }
  for(const batch of [k,f,glass,d])batch.place(0,0)
}

function walls(s,sides){
  const {shell:k,detail:f,dirt:d}=s
  // Painted brick over an inset concrete footing. Stop the masonry at
  // each opening, including the return window on the east elevation.
  function pier(x,z,w,depth,top=4.02,tile=7){
    const base=Math.min(top,.89)
    k.box(x,h,z,w,base,depth,plinth,1,1,.68)
    if(top>base){
      k.box(x,h+base,z,w,top-base,depth,tile===7?putty:0xb5afa0,tile,tile,.73)
      k.box(x,h+.844,z,w+.021,.09,depth+.023,pine)
      k.box(x,h+.933,z,w+.018,.033,depth+.02,oxide)
    }
    s.solid(x,h,z,w,top,depth,'concrete')
  }
  pier(-7.08,-7.90,.26,5.09)
  pier(2,-7.90,.26,5.09,4.02,1)
  pier(7.08,-9.37,.26,2.14,4.02,1)
  pier(7.08,-5.66,.26,.61)
  pier(7.08,-7.13,.26,2.34,.79)
  k.box(7.08,h+2.54,-7.13,.26,1.48,2.34,putty,7)
  storefront(s,7.08,-7.13,1,2.34,.79,1.75)
  d.place(7.08,-7.13,1)
  d.wall(-.28,h,.135,2.85,.65,74)
  d.wall(1.62,h+.69,.135,.77,.92,72)
  d.place(0,0)
  // High steel-framed lights admit a view of the tree line above the
  // workbench. Leave a masonry pier between the two separate openings.
  pier(-6.441,back,1.538,.235,4.02,1)
  pier(-2.967,back,.25,.235,4.02,1)
  pier(3.474,back,7.472,.235,4.02,1)
  for(const x of [-4.382,-1.552]){
    pier(x,back,2.58,.235,2.464,1)
    k.box(x,h+3.479,back,2.58,.541,.235,putty,1)
    storefront(s,x,back,2,2.58,2.464,1.015,false)
    f.box(x,h+2.388,back+.117,2.79,.103,.244,zinc,m.rust)
    d.wall(x,h+1.087,back+.127,2.558,.93,74)
    drips(d,x,h+2.392,back+.126,2.558,.477)
  }
  d.wall(-4.364,h+2.486,back+.049,2.515,.967,70)
  d.wall(-.904,h+2.616,back+.033,.634,.723,71)
  for(const [x,w] of [[-6.675,1.07],[2.416,2.655],[6.992,.436]]){
    pier(x,front,w,.246)
    d.wall(x,h,front+.13,w,.84,74)
    drips(d,x,h+3.16,front+.132,w,1.51)
  }
  pier(5.895,front,1.76,.246,.69)
  k.box(5.266,h+2.38,front,3.042,1.64,.246,putty,1)
  d.wall(5.9,h,front+.13,1.73,.554,74)
  storefront(s,5.895,front,0,1.76,.69,1.69)
  const entry=s.door(4.38,h,front,0,'office')
  s.room(4.54,h,-7.895,5.08,5.09,[entry])
  k.box(-2.526,h+3.29,front,7.26,.73,.246,putty,1)
  k.box(0,roof,-7.9,14.57,.192,5.48,plinth,1,2)
  s.solid(0,roof,-7.9,14.57,.192,5.48,'metal',{roofOnly:true,noRoof:false})
  // Raised parapet over the truck bay. The office roof steps down to
  // expose the old flashing and the metal cap at the party wall.
  for(const [x,w,top,bottom] of [[-2.56,9.45,6.09,4.47],[4.72,5.11,5.68,4.28]]){
    k.box(x,bottom,-5.237,w,top-bottom,.255,x<0?0x747b72:0x888c7c,6)
    k.box(x,bottom-.09,-5.178,w,.127,.263,iron,m.rust)
    k.box(x,top-.096,-5.187,w+.038,.1,.316,plinth,1)
    k.box(x,top,-5.164,w+.11,.075,.377,zinc,m.rust)
    for(let i=0;i<w/.95;i++){
      const a=x-w*.5+i*.95
      f.box(a,bottom,-5.093,.039,top-bottom-.09,.043,steel)
      drips(d,a+.141,top-.092,-5.101,.48,.49+sin(a*4)**2*.84)
    }
    d.wall(x,bottom,-5.1,w,.45,74)
    f.box(x,bottom+.052,-5.079,w,.096,.092,oxide,m.rust)
  }
  s.sign(1,-2.53,4.905,-5.009,6.73,.633)
  d.wall(-2.53,4.905,-4.955,6.7,.262,74)
  for(const x of [-5.6,-2.51,.56]){
    f.box(x,4.65,-5.056,.077,1.08,.094,iron,m.rust)
    drips(d,x,4.92,-5.088,.29,.408)
  }
  k.box(4.75,4.755,-5.041,4.162,.539,.105,iron,m.rust)
  s.plate('service',4.75,4.783,-4.983,4.074,.478)
  for(const a of sides){
    const x=a*7.148,top=a<0?6.09:5.68
    k.box(x,roof+.188,-7.918,.246,top-roof-.188,5.42,plinth,6)
    k.box(x,top,-7.9,.359,.075,5.54,zinc,m.rust)
    k.box(x,roof-.24,-7.903,.357,.233,5.546,steel)
    k.box(x,roof-.074,-7.92,.389,.068,5.55,zinc)
    k.box(x,h,-5.26,.195,roof-h-.2,.228,steel,6)
    d.place(a*7.216,-7.893,a)
    d.wall(0,.03,0,4.87,1.86,74)
    drips(d,0,roof-.235,.003,4.87,a<0?2.1:1.022)
    if(a<0){
      d.wall(-.72,h+.26,.005,1.67,1.61,62)
      d.wall(1.57,h+.07,.004,1.509,1.85,60)
    }
    d.place(0,0)
  }
  k.box(0,roof+.187,-10.519,14.42,.274,.242,putty,1)
  k.box(0,roof+.457,-10.546,14.53,.075,.33,zinc,m.rust)
  d.place(0,-10.564,2)
  for(let j=-2;j<=2;j++){
    d.wall(j*2.84,h,0,2.86,1.8,74)
    drips(d,j*2.84,roof,0,2.84,1+sin(j)**2)
  }
  d.place(0,0)
}

function roofPlant(s,sides){
  const {shell:k,detail:f,dirt:d}=s,y=roof+.192
  d.flat(-1.4,y+.011,-7.88,6.6,4.45,67)
  d.flat(3.9,y+.012,-8,3.45,2.8,69)
  for(const a of sides)k.box(3.94+a*.79,y,-8.06,.146,.207,1.68,iron,m.rust)
  k.box(3.94,y+.181,-8.06,2.27,1.082,1.57,0x989b8b,6)
  k.box(3.94,y+1.249,-8.06,2.344,.077,1.644,zinc,m.rust)
  k.flat(3.653,y+1.335,-8.06,1.337,1.337,29)
  f.wall(3.74,y+.287,-7.264,1.557,.841,28)
  f.box(4.788,y+.213,-7.26,.446,.966,.079,steel,6)
  drips(d,3.954,y+1.244,-7.263,2.198,.987)
  k.box(2.264,y,-8.21,1.077,.776,.847,steel,6)
  k.box(2.255,y+.722,-8.21,1.171,.099,.927,zinc)
  for(const z of [-8.48,-7.97])f.box(2.42,y+.25,z,1.38,.13,.131,steel)
  const x=-5.7,z=-7.67
  k.box(x,y,z,.86,.313,.794,iron,m.rust)
  lathe(k,x,y+.3,z,[[0,.357],[.187,.234],[1.418,.197],[1.448,.199],[1.462,.001]],steel,m.rust,14)
  for(const t of [.6,1.14,1.653])f.pipe([x,y+t,z],[x,y+t+.051,z],.234,zinc,14)
  k.pipe([x,y+1.727,z],[x,y+1.946,z],.155,rubber,12)
  k.pipe([x,y+1.944,z],[x,y+2.126,z],.356,zinc,16,.047,m.rust)
  d.flat(x,y+.014,z,2.76,3.41,69)
  // Rooftop feeder turns over the east parapet to the meter below.
  for(const a of sides){
    const z=-9.44+a*.087
    pipeRun(f,[[4.86,y+.51,-8.7],[4.86,y+.137,z],[6.54,y+.137,z],[6.54,y+.45,z],
      [7.384,y+.45,z],[7.384,h+1.951,z]],.031,zinc)
  }
  const pole=6.54
  k.pipe([pole,y,-9.44],[pole,y+2.39,-9.44],.061,steel,9)
  f.pipe([pole,y+2.33,-9.44],[pole+.187,y+2.246,-9.44],.082,zinc,9,.124)
  k.box(pole,y+1.708,-9.44,1.04,.081,.112,oak,m.pine)
  for(const a of [-.37,0,.37]){
    lathe(f,pole+a,y+1.78,-9.44,[[0,.049],[.056,.075],[.08,.052],[.147,.069],[.157,.001]],ivory,30,8)
    hose(f,[[pole+.18,y+2.225,-9.44],[pole+.157,y+1.98,-9.65],[pole+a,y+1.91,-9.44]],.014,rubber,8)
  }
  f.box(7.317,h+1.023,-9.44,.233,.956,.607,steel,m.rust)
  f.pipe([7.367,h+1.706,-9.44],[7.521,h+1.706,-9.44],.142,zinc,12)
  f.box(7.356,h+.075,-9.44,.086,.957,.105,iron)
  for(const a of sides){
    const x=a*6.924
    f.pipe([x,h+.09,-5.059],[x,roof,-5.059],.062,zinc,9)
    for(const y of [h+.43,h+2.71])f.box(x,y,-5.091,.16,.056,.194,steel,m.rust)
    pipeRun(f,[[x,h+.14,-5.059],[x,h-.031,-4.921],[x,h-.076,-4.713]],.063,steel,9)
  }
}

function fluorescent(f,x,y,z,length,top){
  for(const a of [-1,1]){
    const u=x+a*(length*.5-.121)
    const drop=top-y-.061
    if(drop<.3)f.pipe([u,y+.061,z],[u,top,z],.009,iron,4)
    else{
      const count=Math.ceil(drop/.068)
      for(let i=0;i<count;i++){
        const b=top-drop*(i+.5)/count
        f.grid(7,3,30,steel,(v,t)=>{
          const a=tau*v,r=.014+.005*cos(tau*t)
          return [u+r*cos(a),b+.042*sin(a),z+.005*sin(tau*t)]
        })
      }
    }
    f.box(u,y-.041,z,.051,.098,.204,steel)
  }
  f.box(x,y+.016,z,length,.075,.242,steel,m.rust)
  f.box(x,y+.002,z,length-.044,.021,.224,ivory)
  for(const a of [-1,1]){
    f.pipe([x-length*.487,y-.018,z+a*.057],[x+length*.487,y-.018,z+a*.057],.022,0xc2c5b5,7)
  }
}

function canopy(s,sides){
  const {shell:k,detail:f,dirt:d}=s,z=-2.861,w=10.858,depth=3.527
  // A folded metal skirt surrounds a ribbed, galvanized soffit. Keep
  // the soffit distinct from the painted returns and their drip edges.
  k.box(0,3.856,z,w,.37,depth,pine,6)
  k.box(0,4.216,z,w+.091,.082,depth+.093,zinc,m.rust)
  k.plane([-5.374,3.844,z-1.71],[10.748,0,0],[0,0,3.42],10.748,3.42,6,0x909383,.66,.82)
  s.solid(0,3.723,z,w+.091,.575,depth+.093,'metal',{roofOnly:true,noRoof:false})
  for(let q=0;q<4;q++){
    const len=q%2?depth:w,edge=(q%2?w:depth)*.5
    k.place(0,z,q);f.place(0,z,q);d.place(0,z,q)
    k.box(0,3.749,edge-.025,len+(q%2?-.144:.046),.116,.096,oxide,6)
    k.box(0,3.723,edge-.036,len+(q%2?-.205:.06),.045,.132,steel,m.rust)
    f.box(0,4.151,edge+.004,len,.034,.039,0xb8ae91)
    f.box(0,3.883,edge+.004,len,.034,.039,0xb8ae91)
    for(let j=.23;j<len;j+=1.103){
      f.box(j-len/2,3.921,edge+.005,.021,.225,.021,steel)
      drips(d,j-len/2+.039,4.205,edge+.019,.32+sin(j)**2*.36,.341)
    }
    d.wall(0,3.748,edge+.029,len,.12,74)
  }
  d.place(0,0);f.place(0,0);k.place(0,0)
  s.sign(0,0,3.686,-1.043,6.13,.66)
  d.wall(0,3.69,-.991,6.122,.218,74)
  for(const x of [-2.88,-1.18,1.73,2.88])drips(d,x,4.342,-.988,.412,.375)
  // Joists run back from the fascia to a continuous I-beam on the posts.
  for(let j=-5;j<=5;j++){
    const x=j*1.008
    f.box(x,3.695,z,.049,.147,3.41,steel)
    f.box(x,3.678,z,.139,.029,3.401,zinc)
  }
  k.box(0,3.412,-3.133,w-.13,.259,.079,pine,6)
  for(const y of [3.383,3.643])k.box(0,y,-3.133,w-.083,.037,.31,steel,m.rust)
  for(const x of [-4.15,0,4.15])fluorescent(f,x,3.563,-2.057,1.55,3.834)
  for(const a of sides){
    const x=a*3.006,v=-3.177
    k.box(x,.146,v,.235,3.256,.24,pine,6)
    f.box(x,.146,v,.412,.099,.287,iron,m.rust)
    f.box(x,3.282,v,.464,.107,.366,iron,m.rust)
    for(const b of sides){
      f.box(x+b*.115,.248,v,.045,3.044,.281,steel)
      f.pipe([x+b*.066,2.791,v],[x+b*1.066,3.417,v],.089,steel,4,.106,m.rust)
      for(const t of sides){
        f.pipe([x+b*.164,.24,v+t*.102],[x+b*.164,.297,v+t*.102],.031,zinc)
        const side=v+t*.12
        f.face([[x+b*.111,.24,side],[x+b*.211,.24,side],[x+b*.111,.465,side]],m.rust,iron,b*t<0)
      }
    }
    f.box(x,.247,v,.281,.662,.297,ochre,m.rust)
    for(const t of [.358,.643])f.box(x,t,v,.288,.113,.301,rubber)
    s.solid(x,.14,v,.28,3.28,.24,'metal')
    // The pump conduit terminates in the junction box beneath the beam.
    pipeRun(f,[[x-a*.29,1.72,-2.863],[x-a*.29,1.97,-3.036],[x-a*.29,3.56,-3.036]],.033,zinc,8)
    f.box(x-a*.29,3.239,-3.056,.185,.16,.184,steel,m.rust)
    if(a===1){
      f.box(x-.131,2.237,-2.991,.318,.396,.19,red,m.rust)
      s.plate('stop',x-.131,2.476,-2.891,.301,.139)
      disc(f,x-.131,2.355,-2.888,.082,iron)
      f.pipe([x-.131,2.355,-2.89],[x-.131,2.355,-2.815],.059,red,9)
      disc(f,x-.131,2.355,-2.813,.06,red)
    }
  }
  k.box(0,3.96,-4.643,w+.048,.172,.145,steel,6)
  f.box(0,4.122,-4.714,w+.066,.037,.027,zinc)
  pipeRun(f,[[-3.215,4.003,-4.642],[-3.215,3.572,-4.642],[-3.215,3.302,-3.239],
    [-3.215,.29,-3.239],[-3.215,.21,-3.34]],.061,zinc,8)
  d.flat(-1.34,4.309,-3.049,5.55,2.95,67)
  d.flat(3.27,4.308,-3.77,2.7,1.36,69)
}

function island(s,side,worn){
  const {shell:k,detail:f,dirt:d}=s
  const x=side*2.88,z=-2.729,half=1.047,depth=.594,cut=.231
  // Two short, clipped islands leave an open approach to the service door.
  const rim=[[-half+cut,depth],[half-cut,depth],[half,depth-cut],[half,cut-depth],
    [half-cut,-depth],[cut-half,-depth],[-half,cut-depth],[-half,depth-cut]]
  function point([a,b],y,scale=1){return [x+a*scale,y,z+b*scale]}
  k.face(rim.map(p=>[...point(p,.154,.962),.5+p[0]*.45,.5+p[1]*.76]),3,0xa09a89)
  for(let i=0;i<rim.length;i++){
    const a=rim[i],b=rim[(i+1)%rim.length]
    k.panel(point(a,0),point(b,0),point(b,.115),point(a,.115),m.rust,ochre,.44,.97)
    k.panel(point(a,.115),point(b,.115),point(b,.154,.962),point(a,.154,.962),m.rust,0xb79a53)
    if(i!==0)continue
    for(let j=0;j<27;j++){
      const u=x+(worn()-.5)*1.45,v=z+depth+.003,y=.016+worn()*.082
      f.face([[u-.029,y,v],[u+worn()*.106,y-.017,v],[u+.016,y+worn()*.033,v]],1,j%2?plinth:iron)
    }
    d.wall(x,0,z+depth+.006,1.62,.109,74)
  }
  s.pad(x,.154,z,half*2-.12,depth*2-.057,true)
  s.shadow(x,0,z,1.81,.922,.212,.74)
  s.shadow(side*3,.154,-2.742,.93,.671,.156,.8)
  d.flat(side*3,.16,-2.739,1.572,.837,75)
  for(const a of [-1,1]){
    const u=x+a*.904
    hose(f,[[u,.704,z+.352],[u,.837,z+.339],[u,.922,z+.21],
      [u,.922,z-.22],[u,.837,z-.339],[u,.704,z-.352]],.054,ochre,18)
    for(const b of [-1,1]){
      const v=z+b*.352
      f.pipe([u,.151,v],[u,.219,v],.095,iron,9,.085,m.rust)
      const rings=[.219,.253,.323,.434,.548,.659,.725]
      for(let j=0;j<rings.length-1;j++)
        f.pipe([u,rings[j],v],[u,rings[j+1],v],.054,j===0?zinc:j===2||j===4?rubber:ochre,9,.054,m.rust)
    }
    s.solid(u,.153,z,.114,.771,.773,'metal')
  }
}

function dispenser(s,side){
  const {shell:k,detail:f,dirt:d}=s,x=side*3,z=-2.714,y=.154
  s.solid(x,y,z,.965,1.814,.621,'metal')
  lathe(k,x,y,z,[[0,.489,.32,.48],[.059,.492,.324],[.131,.464,.306],[.184,.426,.283],
    [.882,.411,.271,.85],[.975,.439,.285]],red,m.rust,20,.2)
  lathe(k,x,y,z,[[.932,.43,.299,.61],[.984,.493,.337],[1.628,.493,.337],[1.708,.473,.315],
    [1.77,.404,.262],[1.776,.001,.001]],0xdacbac,30,24,.22)
  for(const t of [.142,.914,1.637]){
    const r=t>.9?.493:.469,b=t>.9?.339:.31
    lathe(f,x,y+t,z,[[0,r,b],[.017,r+.008,b+.01],[.043,r,b]],t>.2?steel:iron,m.rust,20,.21)
  }
  // The back of each cabinet faces a steel post. Only the exposed face
  // has a register, with an inspection hatch on the service side.
  f.box(x,y+1.022,z+.338,.787,.548,.044,iron,m.rust)
  f.box(x,y+1.037,z+.359,.748,.517,.033,0xb5b5a3)
  f.box(x,y+1.062,z+.374,.698,.469,.027,rubber)
  s.plate(side<0?'meterA':'meterB',x,y+1.092,z+.39,.645,.407)
  f.box(x,y+.383,z+.282,.681,.209,.037,steel,m.rust)
  s.plate(side<0?'diesel':'regular',x,y+.399,z+.304,.648,.177)
  f.box(x+side*.257,y+1.087,z-.333,.208,.436,.018,steel,m.rust)
  f.box(x+side*.257,y+1.103,z-.344,.183,.407,.016,zinc)
  f.nearby(()=>{
    // Service panel, latch and the cast rim of the sight glass.
    f.box(x,y+.231,z+.272,.735,.604,.018,oxide,m.rust)
    f.box(x,y+.245,z+.281,.707,.574,.014,red,m.rust)
    f.box(x,y+.735,z+.3,.126,.054,.03,iron)
    disc(f,x,y+.764,z+.319,.022,brass,8)
    for(let i=-2;i<=2;i++)f.box(x+i*.092,y+.293,z+.289,.066,.017,.007,oxide)
    const u=x-side*.277,b=y+1.668
    f.pipe([u,b,z+.289],[u,b,z+.37],.083,steel,14,.076,m.rust)
    for(const [r,v,c] of [[.078,.372,zinc],[.062,.374,iron],[.054,.376,0x274946],[.028,.377,brass]])
      disc(f,u,b,z+v,r,c)
    f.pipe([u-.024,b+.024,z+.381],[u+.021,b+.033,z+.381],.005,ivory)
    for(const a of [-1,1])for(const b of [1.066,1.526])disc(f,x+a*.357,y+b,z+.041+.338,.009,iron,6)
    for(const a of [-1,1]){
      const p=x+a*.419
      f.box(p,y+.258,z,.023,.537,.398,oxide,m.rust)
      f.box(p+a*.012,y+.27,z,.017,.514,.374,red,m.rust)
      for(let j=0;j<6;j++)f.box(p+a*.021,y+.474+j*.037,z,.022,.013,.26,iron)
      f.box(x+a*.477,y+1.187,z-.04,.033,.091,.178,steel,m.rust)
    }
  })
  drips(d,x-side*.233,y+.914,z+.293,.18,.504)
  d.wall(x,y+.165,z+.299,.738,.23,74)
  d.wall(x,y+1.09,z+.394,.64,.087,74)
  // Rubber line, crimped strain relief and a nozzle hooked back into
  // the side pocket. The hose hangs clear of the guard at either end.
  const p=(u,t,v)=>[x+side*u,y+t,z+v]
  f.box(x+side*.459,y+1.045,z+.127,.097,.408,.234,rubber)
  f.pipe(p(.439,1.538,-.134),p(.581,1.538,-.134),.063,zinc,9)
  hose(f,[p(.567,1.538,-.134),p(.696,1.46,-.13),p(.748,1.13,-.094),
    p(.718,.49,-.032),p(.656,.195,.082),p(.55,.177,.212),p(.499,.314,.344),
    p(.534,.756,.361),p(.604,1.045,.299)],.032,rubber,34)
  for(let j=0;j<8;j++){
    const y=.862+j*.024
    f.pipe(p(.566+j*.005,y,.346-j*.006),p(.57+j*.005,y+.014,.343-j*.006),.038,iron,7)
  }
  f.pipe(p(.602,1.027,.302),p(.619,1.112,.264),.051,zinc,8)
  f.pipe(p(.619,1.091,.271),p(.644,1.33,.169),.048,rubber,8,.062)
  f.pipe(p(.645,1.301,.201),p(.584,1.413,.113),.079,zinc,8,.047)
  f.pipe(p(.584,1.4,.129),p(.434,1.436,.065),.029,zinc,8)
  pipeRun(f,[p(.611,1.097,.264),p(.506,1.146,.224),p(.517,1.295,.175),p(.663,1.32,.164)],.016,zinc)
  f.pipe(p(.602,1.288,.175),p(.57,1.155,.219),.012,steel)
}

function valet(s){
  const {detail:f,dirt:d}=s,x=2.351,z=-2.646
  f.box(x,.154,z,.393,.775,.514,pine,m.rust)
  f.box(x,.918,z,.425,.111,.542,steel,m.rust)
  f.flat(x,1.033,z+.073,.327,.226,30,rubber)
  f.box(x,.644,z+.262,.303,.21,.029,iron)
  f.wall(x,.666,z+.282,.268,.139,28)
  f.box(x,.57,z-.314,.364,.43,.172,steel,m.rust)
  f.flat(x,1.004,z-.315,.313,.123,30,rubber)
  f.pipe([x,.904,z-.32],[x-.096,1.393,z-.286],.018,oak)
  f.pipe([x-.215,1.37,z-.286],[x+.026,1.418,z-.286],.029,rubber,4)
  d.wall(x,.16,z+.265,.389,.301,74)
  s.solid(x,.154,z,.401,.881,.583,'metal')
}

function roadside(s,sides){
  const {shell:k,detail:f,dirt:d}=s,x=-7.564,z=-2.651
  k.box(x,0,z,.745,.316,.752,plinth,1)
  k.pipe([x,.286,z],[x,4.88,z],.152,pine,10,.116,6)
  for(const y of [.334,.694,2.313,3.391,4.302])f.pipe([x,y,z],[x,y+.122,z],.168,steel,10,.168,m.rust)
  for(const a of sides){
    const u=x+a*.597
    f.pipe([u,2.459,z],[u,3.816,z],.047,iron,6)
    f.pipe([u,2.523,z],[x,1.909,z],.041,steel)
    f.pipe([x+a*.235,.311,z],[x+a*.235,.372,z],.046,zinc)
  }
  for(const [tile,y,w,t,c] of [['tower',3.641,2.104,1.161,ivory],['prices',2.561,1.745,.901,iron]]){
    k.box(x,y-.042,z,w+.086,t+.084,.26,c,m.rust)
    for(const a of sides){
      s.plate(tile,x,y,z+a*.136,w,t,a<0?PI:0)
      f.box(x,y+t*.5+a*(t*.5+.018),z,w+.136,.053,.322,steel,m.rust)
    }
    d.wall(x,y,z+.142,w,.213,74)
    for(const u of [-.4,.37])drips(d,x+u*w,y+t,z+.144,.211,.416)
  }
  for(const a of sides){
    const u=x+a*.64
    pipeRun(f,[[u,4.777,z],[u,5.013,z],[u,5.013,z+.353],[u,4.943,z+.413]],.028,steel)
    lathe(f,u,4.861,z+.413,[[0,.154],[.068,.076],[.103,.054],[.109,.001]],steel,m.rust,10)
  }
  s.shadow(x,0,z,.683,.651,.192,.66)
  s.solid(x,0,z,.706,2.48,.688,'metal')
}

function airReel(s,x,y,z,r){
  const f=s.detail
  f.box(x,y-r,z,r*1.402,r*1.952,.169,steel,m.rust)
  f.pipe([x,y,z],[x,y,z+.232],r,oxide,16)
  for(let j=0;j<5;j++){
    const size=r*(.63+.103*j)
    f.grid(21,6,30,rubber,(u,v)=>{
      const a=tau*u,t=tau*v,b=size+.026*cos(t)
      return [x+b*cos(a),y+b*sin(a),z+.248+.026*sin(t)]
    })
  }
  f.pipe([x,y,z+.229],[x,y,z+.293],r*.45,red,12)
  disc(f,x,y,z+.296,.071,zinc)
  hose(f,[[x+r,y,z+.26],[x+r+.02,y-.47,z+.275],[x+.195,y-.77,z+.25],
    [x-.165,y-.82,z+.214],[x-.28,y-.58,z+.172],[x-r,y-.171,z+.158]],.022,rubber)
  f.pipe([x-r,y-.275,z+.162],[x-r,y-.061,z+.162],.034,brass)
}

function shopFront(s,sides){
  const {shell:k,detail:f,dirt:d}=s
  // Canvas over the entrance with a sagging skirt and steel stays.
  const n=17
  for(let j=0;j<n;j++){
    const x=3.407+j*.218,r=x+.219
    const sag=.035*sin(j*.91)**2+.029*(j===14)
    const a=[x,3.846,-4.383],b=[r,3.846,-4.383],c=[r,4.276,-5.172],e=[x,4.276,-5.172]
    const tint=j===0||j===16||j===2?0x9a9077:pine
    f.panel(a,b,c,e,m.cloth,tint,.79,1);f.panel(b,a,e,c,m.cloth,tint,.62,.76)
    const u=[x,3.689-sag,-4.375],v=[r,3.689-sag*.69,-4.375]
    f.panel(u,v,b,a,m.cloth,tint,.61,1);f.panel(v,u,a,b,m.cloth,tint,.61,.8)
    if(j%4===0)f.pipe(e,a,.022,iron)
  }
  for(const x of [3.523,6.994])f.pipe([x,3.356,-5.19],[x,3.833,-4.38],.028,steel)
  f.box(4.37,3.718,-4.376,1.243,.307,.083,steel,m.rust)
  s.plate('office',4.37,3.734,-4.33,1.202,.271)
  f.box(6.33,h+1.069,-5.415,.776,.339,.045,iron,m.rust)
  s.plate('open',6.33,h+1.094,-5.388,.749,.289)
  for(const a of sides)f.pipe([6.33+a*.295,h+1.398,-5.415],[6.33+a*.249,h+2.394,-5.534],.007,steel,4)
  // The chest has its own small level pad on the upper grade, clear of
  // the door swing. The masonry reveals behind it remain in shadow.
  const x=2.562,z=-4.766
  k.box(x,h-.724,z,1.703,.721,1.169,0x918b7d,1)
  d.wall(x,h-.664,z+.591,1.697,.437,74)
  f.box(x,h-.089,z+.572,1.714,.083,.057,steel,m.rust)
  s.pad(x,h,z,1.703,1.169,true)
  f.box(x,h,z,1.425,.088,.799,iron,m.rust)
  f.box(x,h+.085,z,1.488,1.187,.834,0xbdbcb0,m.rust)
  f.box(x,h+1.272,z,1.546,.077,.902,zinc,m.rust)
  for(const a of sides){
    const u=x+a*.349
    f.box(u,h+.275,z+.428,.673,.905,.048,iron)
    f.box(u,h+.304,z+.457,.616,.849,.048,0xb8c0b7,30)
    f.box(u-a*.207,h+.667,z+.503,.043,.211,.047,steel,m.rust)
    for(const t of [.402,.997])f.box(u+a*.281,h+t,z+.477,.096,.057,.049,zinc)
    f.wall(u,h+.137,z+.421,.511,.111,28)
    drips(d,u+a*.179,h+1.15,z+.486,.226,.516)
  }
  f.box(x,h+1.307,z-.289,1.414,.503,.091,steel,m.rust)
  s.plate('ice',x,h+1.333,z-.235,1.362,.451)
  d.wall(x,h+.305,z+.487,1.308,.204,74)
  s.shadow(x,h,z,1.487,.719,.135,.62)
  s.solid(x,h,z,1.495,1.34,.84,'metal')
  f.nearby(()=>airReel(s,-6.651,h+1.246,-5.143,.302))
  f.box(-6.651,h+1.721,-5.17,.884,.277,.117,steel,m.rust)
  s.plate('air',-6.651,h+1.74,-5.106,.851,.23)
  f.box(-6.679,h+2.373,-5.161,.536,.484,.068,iron)
  f.wall(-6.679,h+2.391,-5.116,.508,.452,28)
  // A cracked pane and a quarantine notice among the sun-bleached paint.
  d.wall(5.506,h+1.186,-5.319,.662,.68,71)
  d.wall(3.236,h+1.917,-5.212,.725,.795,72)
  f.flat(4.384,h+.013,-5.941,1.353,.789,6,0x4b4840)
}

function rack(s,x,z,q,w){
  const f=s.detail
  f.place(x,z,q,h)
  for(const a of [-1,1]){
    f.box(a*(w*.5-.04),.024,-.141,.056,2.153,.088,steel,m.rust)
    f.box(a*(w*.5-.04),.024,.149,.043,2.153,.052,steel)
  }
  for(let j=0;j<5;j++){
    const y=.168+j*.468
    f.box(0,y-.048,0,w,.048,.402,zinc,m.rust)
    f.box(0,y-.051,.194,w,.039,.027,pine)
    const count=Math.floor(w/.215)
    for(let l=0;l<count;l++){
      if((l*3+j*7)%8<2)continue
      const u=(l+.5-count/2)*.217,v=.056+.029*sin(j+l)
      const c=[pine,0x92743a,red,0x60674b,0xa79f7f][((l>>2)+j)%5]
      if((j+l)%4===0||j===1){
        lathe(f,u,y,v,[[0,.089,.063],[.221,.089,.063],[.277,.061,.043],[.289,.001,.001]],c,30,8,.29)
        f.box(u-.034,y+.279,v,.069,.049,.059,iron)
        pipeRun(f,[[u+.015,y+.263,v],[u+.046,y+.333,v],[u+.089,y+.314,v],[u+.082,y+.217,v]],.012,c,4)
        f.wall(u,y+.062,v+.065,.114,.098,30,ivory)
        f.wall(u,y+.087,v+.068,.102,.022,30,oxide)
      }else{
        f.pipe([u,y,v],[u,y+.207,v],.079,c,10)
        lathe(f,u,y+.205,v,[[0,.081],[.012,.081],[.012,.001]],zinc,30,10)
        if(q)f.wall(u,y+.071,v+.081,.114,.073,m.diesel)
        else s.plate('can',x+u,h+y+.071,z+v+.081,.119,.081)
      }
    }
  }
  f.place(0,0)
  const width=q?.409:w,depth=q?w:.409
  s.solid(x,h,z,width,2.18,depth,'metal')
  s.shadow(x,h,z,width,depth)
}
function office(s,sides){
  const {detail:f,dirt:d}=s
  rack(s,2.42,-7.868,1,3.637)
  // Leave a .574 m wide runner for the animated drawer, starting .581
  // above the floor. The drawer body and handle come from the loot view.
  const x=5.491,z=-9.693
  f.box(x,h,z,2.353,.578,.856,0x6c513d,5)
  f.box(x,h+.089,z+.437,2.216,.428,.04,oak,m.pine)
  f.box(x,h+.582,z-.236,2.348,.168,.231,oak,m.pine)
  for(const [u,w] of [[4.511,.372],[5.991,1.349]])f.box(u,h+.582,z+.27,w,.177,.36,oak,m.pine)
  f.box(x,h+.753,z,2.428,.086,.945,0xb29771,m.pine)
  f.box(x,h+.746,z+.462,2.44,.042,.041,steel)
  s.solid(x,h,z,2.372,.839,.902)
  s.shadow(x,h,z,2.42,.94)
  radio(f,6.222,h+.839,-9.829)
  const top=h+.839
  f.box(4.947,top,-9.638,.537,.143,.444,iron,m.rust)
  f.box(4.947,top+.144,-9.751,.522,.241,.213,0xc1b9a2)
  f.box(4.947,top+.272,-9.639,.431,.09,.017,rubber)
  f.box(4.955,top+.149,-9.519,.472,.042,.221,steel)
  f.nearby(()=>{
    for(let i=-3;i<=3;i++)for(let j=-1;j<=1;j++)
      f.box(4.947+i*.057,top+.187,-9.524+j*.057,.039,.021,.043,i===3?red:ivory)
    for(let j=0;j<3;j++)f.flat(5.509+j*.037,top+.004+j*.003,-9.502-j*.068,.227,.293,m.print,ivory)
    f.pipe([5.869,top,-9.533],[5.869,top+.146,-9.533],.063,ivory,9)
    disc(f,5.866,top+.081,-9.469,.035,pine)
  })
  f.box(5.95,h+1.632,-10.262,1.539,.962,.107,oak,m.pine)
  f.wall(5.95,h+1.683,-10.201,1.431,.858,m.print)
  d.wall(5.95,h+1.68,-10.194,1.423,.429,74)
  f.box(4.723,h+1.38,-10.268,.761,.961,.081,oak,m.pine)
  for(let j=0;j<4;j++){
    const u=4.568+j%2*.281,v=h+1.476+Math.floor(j/2)*.38
    f.wall(u,v,-10.219,.233,.317,30,j%2?0xc7bc9e:0xa49773)
    for(let i=0;i<5;i++)f.wall(u,v+.066+i*.031,-10.214,.154,.006,30,steel)
    disc(f,u,v+.274,-10.21,.015,red,6)
  }
  d.wall(5.5,h+.956,-10.316,2.756,.631,74)
  drips(d,3.74,h+3.249,-10.318,2.883,.798)
  for(const a of sides){
    f.box(4.51,h+3.162,-7.921+a*1.56,4.78,.109,.119,iron)
    fluorescent(f,4.429,h+2.974,-7.921+a*1.56,1.348,h+3.164)
  }
  f.box(4.505,h+3.27,-7.908,4.94,.062,5.022,0xb6b2a5,1)
}

function shutter(s,sides){
  const {detail:f,dirt:d}=s
  for(const a of sides){
    const x=-2.53+a*3.598
    f.box(x,h,front,.149,3.336,.318,iron,m.rust)
    f.box(x,h,front+.161,.063,3.306,.042,steel)
    f.box(x,h,-5.653,.081,2.949,.089,zinc)
    f.box(x,h+3.222,-7.637,.097,.113,3.42,steel,m.rust)
    for(const z of [-6.539,-9.05])f.pipe([x,h+3.22,z],[x,roof,z],.029,iron)
    const path=[]
    for(let i=0;i<8;i++){
      const t=PI*.5*i/7
      path.push([x,h+2.934+.33*sin(t),-5.983+.33*cos(t)])
    }
    pipeRun(f,path,.047,zinc)
    for(const t of [.17,1.46,2.68])f.box(x,h+t,-5.521,.153,.054,.236,steel)
    for(let j=0;j<5;j++){
      const u=x+a*.145,v=front+.136,b=h+.116+j*.212
      f.panel([u-.067,b,v],[u+.067,b+.063,v],[u+.067,b+.257,v],[u-.067,b+.194,v],m.rust,j%2?iron:ochre)
    }
    d.wall(x+a*.146,h,front+.148,.146,.383,74)
  }
  for(let j=0;j<8;j++){
    const z=-5.952-j*.428
    f.box(-2.53,h+3.253,z,7.101,.081,.419,0xa8a79a,6)
    f.box(-2.53,h+3.222,z+.188,7.136,.044,.05,steel,m.rust)
    for(const x of [-4.82,-2.53,-.24])f.box(x,h+3.201,z+.188,.143,.038,.135,iron)
  }
  f.box(-2.53,h+2.938,-5.603,7.135,.353,.079,0x9a9c91,6)
  for(const y of [2.94,3.062,3.196])f.box(-2.53,h+y,-5.555,7.13,.043,.049,zinc,m.rust)
  f.box(-2.53,h+2.913,-5.605,7.134,.066,.112,rubber)
  d.wall(-2.53,h+2.967,-5.552,7.07,.25,74)
  for(const x of [-5.067,-.01])fluorescent(f,x,h+2.788,-6.078,1.491,h+3.247)
  fluorescent(f,-3.667,h+2.678,-9.579,1.79,roof)
}

function lift(s,sides){
  const {shell:k,detail:f,dirt:d}=s,z=-7.65
  for(const side of sides){
    const x=-2.53+side*1.706
    k.box(x,h,z,.305,3.024,.396,red,m.rust)
    f.box(x,h,z,.669,.089,.692,iron,m.rust)
    f.box(x,h+.076,z,.452,.113,.513,oxide,m.rust)
    f.box(x-side*.154,h+.184,z,.065,2.734,.351,rubber)
    f.pipe([x-side*.189,h+.178,z],[x-side*.189,h+2.892,z],.056,zinc,9)
    for(const a of sides){
      f.box(x-side*.171,h+.166,z+a*.168,.073,2.755,.044,steel)
      for(const b of sides)f.pipe([x+b*.269,h+.089,z+a*.267],[x+b*.269,h+.123,z+a*.267],.028,zinc)
    }
    f.box(x-side*.207,h+.121,z,.115,.52,.474,oxide,m.rust)
    f.box(x-side*.242,h+.553,z,.104,.071,.47,zinc)
    f.box(x,h+1.067,z+.201,.244,.373,.101,oxide,m.rust)
    f.wall(x,h+1.272,z+.256,.213,.112,m.warning)
    for(const a of sides)disc(f,x+.051*a,h+1.156,z+.26,.032,a>0?red:rubber)
    for(let j=0;j<8;j++)f.wall(x,h+1.604+j*.114,z+.201,.127,.023,30,iron)
    f.wall(x,h+2.688,z+.202,.229,.089,m.plate)
    drips(d,x,h+1.041,z+.206,.294,.733)
    s.solid(x,h,z,.482,3.069,.464,'metal')
    s.shadow(x,h,z,.719,.713,.276,.79)
    for(const a of sides){
      const start=[x-side*.218,h+.163,z+a*.201]
      const end=[x-side*(a>0?1.1:.957),h+.163,z+a*1.068]
      const mid=start.map((v,i)=>v+(end[i]-v)*.636)
      f.pipe(start,mid,.129,red,4,.111,m.rust)
      f.pipe(mid,end,.096,steel,4,.086)
      for(const p of [start,end]){
        const [u,,v]=p
        f.pipe([u,h+.09,v],[u,h+.239,v],.113,iron,10)
        f.pipe([u,h+.232,v],[u,h+.277,v],.133,p===start?zinc:rubber,10)
        s.shadow(u,h,v,.228,.229,.098,.65)
      }
    }
    if(side===1){
      const u=x+.287
      f.box(u,h+1.29,z,.361,.068,.387,steel)
      lathe(f,u,h+.721,z,[[0,.09],[.04,.129],[.552,.129],[.598,.114]],0x686452,m.rust,10)
      f.pipe([u,h+1.358,z],[u,h+1.807,z],.135,steel,12)
      for(let i=0;i<5;i++)f.pipe([u,h+1.413+i*.071,z],[u,h+1.443+i*.071,z],.148,iron,12)
      hose(f,[[u,h+.864,z+.114],[u+.133,h+.558,z+.174],[u+.22,h+1.391,z],[x,h+2.73,z]],.021,rubber)
    }
  }
  k.box(-2.53,h+2.903,z,3.713,.149,.299,red,m.rust)
  f.pipe([-4.138,h+2.801,z],[-.919,h+2.801,z],.037,ochre)
  s.shadow(-2.53,h,z,1.727,2.202,.488,.27)
  for(const a of sides){
    const x=-2.53+a*2.276
    f.flat(x,h+.007,z,.063,4.17,30,ochre)
    d.flat(x,h+.019,z,.086,4.11,67)
  }
}

function bench(s,sides){
  const {detail:f,dirt:d}=s,x=-3.62,z=-9.775
  for(const a of sides){
    const u=x+a*1.651
    for(const b of sides)f.box(u,h,z+b*.31,.079,.884,.076,steel,m.rust)
    f.box(u,h+.158,z,.088,.074,.762,iron)
    f.box(x,h+.699,z+a*.33,3.453,.101,.062,steel)
  }
  f.box(x,h+.164,z,3.36,.066,.697,oak,m.pine)
  // garage.shelf is a loose parts case. Its bottom is at h + .922.
  for(let j=-2;j<=2;j++)f.box(x,h+.815,z+j*.171,3.56,.106,.168,j%2?oak:0xb0865e,m.pine)
  d.flat(x,h+.924,z,3.537,.825,67)
  d.flat(-2.606,h+.926,-9.779,1.125,.658,75)
  s.solid(x,h,z,3.56,.922,.858)
  s.shadow(x,h,z,3.501,.854)
  f.box(x,h+1.044,-10.237,3.518,1.314,.113,0x77583e,5)
  for(const t of [1.024,2.333])f.box(x,h+t,-10.157,3.615,.061,.094,steel)
  for(const a of sides)f.box(x+a*1.75,h+1.026,-10.155,.061,1.366,.097,steel)
  f.nearby(()=>{
    for(let i=0;i<35;i++)for(let j=0;j<12;j++)f.wall(x-1.654+i*.097,h+1.137+j*.099,-10.175,.017,.017,30,rubber)
    for(let j=0;j<8;j++){
      const u=x-1.499+j*.184,y=h+2.131,t=1-j*.071
      f.pipe([u,y,-10.143],[u+.035,y-.699*t,-10.129],.022,0xa9a692,6,.017)
      disc(f,u,y,-10.121,.056,0xaaa998,9);disc(f,u,y,-10.118,.027,iron,8)
      for(const a of sides)f.pipe([u+.035,y-.681*t,-10.126],[u+.035+a*.039,y-.764*t,-10.128],.018,zinc)
    }
    for(let j=0;j<5;j++){
      const u=x+.187+j*.157
      f.pipe([u,h+1.531,-10.115],[u,h+1.918,-10.115],.013,zinc,5)
      f.pipe([u,h+1.873,-10.115],[u,h+2.127,-10.115],.039,j%2?red:ochre,7)
    }
    for(const u of [x+1.17,x+1.495]){
      f.pipe([u-.056,h+1.459,-10.111],[u,h+2.143,-10.111],.029,oak)
      f.box(u,h+2.07,-10.104,.253,.098,.119,iron)
    }
    jerry(f,-4.858,h+.921,-9.767)
    jerry(f,-3.149,h+.231,-9.631,red)
    f.box(-4.459,h+.23,z,1.031,.382,.539,0x91744e,1)
    f.wall(-4.459,h+.323,z+.273,.327,.145,m.plate)
  })
  const u=-2.41
  f.pipe([u,h+.921,z+.16],[u,h+1.048,z+.16],.172,steel,10)
  f.box(u,h+1.022,z+.159,.217,.144,.438,0x476066,m.rust)
  for(const a of sides){
    f.box(u,h+1.127,z+.182+a*.109,.256,.148,.106,steel)
    f.box(u,h+1.261,z+.182+a*.109,.293,.046,.121,zinc)
  }
  f.pipe([u,h+1.08,z+.319],[u,h+1.08,z+.5],.042,zinc)
  f.pipe([u-.053,h+.887,z+.48],[u+.04,h+1.222,z+.48],.016,zinc)
}

function bayStores(s,sides){
  const {detail:f,dirt:d}=s
  // Horizontal receiver with dished ends, cooling fins and a pressure dial.
  const x=-.908,z=-9.861
  for(const a of sides)f.box(x+a*.45,h,z,.149,.203,.456,iron,m.rust)
  f.grid(16,12,m.rust,red,(u,v)=>{
    const a=u*tau,t=PI*(v-.5),r=.292*Math.pow(Math.max(0,cos(t)),.33)
    return [x+.772*Math.sign(t)*Math.abs(sin(t))**.62,h+.457+r*cos(a),z+r*sin(a),.78+.21*cos(a)]
  })
  f.box(x,h+.738,z,.92,.059,.402,iron)
  f.box(x+.203,h+.797,z,.344,.292,.332,steel,m.rust)
  for(let j=0;j<5;j++)f.box(x-.231,h+.804+j*.062,z,.258,.034,.266,iron)
  f.pipe([x-.241,h+1.064,z],[x-.523,h+1.108,z],.041,brass)
  f.pipe([x-.482,h+.628,z],[x-.482,h+.99,z],.026,brass)
  f.pipe([x-.482,h+1.002,z-.039],[x-.482,h+1.002,z+.072],.105,steel,14)
  disc(f,x-.482,h+1.002,z+.072,.104,iron)
  disc(f,x-.482,h+1.002,z+.074,.082,ivory)
  f.pipe([x-.482,h+1.002,z+.08],[x-.452,h+1.061,z+.08],.009,rubber)
  airReel(s,-.661,h+1.963,-10.238,.32)
  f.wall(x,h+.406,z+.301,.383,.127,m.warning)
  s.solid(x,h,z,1.558,1.086,.558,'metal')
  s.shadow(x,h,z,1.537,.573)
  for(const a of [-1,0,1])f.box(.92+a*.568,h,-9.727,.105,.107,.934,oak,m.pine)
  for(let i=-2;i<=2;i++)f.box(.92,h+.106,-9.727+i*.191,1.475,.041,.174,oak,m.pine)
  for(const a of sides)drum(f,.923+a*.347,h+.147,-9.742,a>0?oxide:pine)
  s.solid(.92,h,-9.727,1.421,1.062,.891,'metal')
  s.shadow(.92,h,-9.727,1.461,.932)
  for(let j=0;j<4;j++)tire(f,-6.405+.041*sin(j),h+.224*j,-6.388+.062*cos(j))
  s.solid(-6.405,h,-6.388,.838,.89,.839)
  s.shadow(-6.405,h,-6.388,.812,.824)
  s.shadow(-6,h,-8,.606,.307,.127,.51)
  s.shadow(1.3,h,-7,.564,.427,.221,.51)
  d.wall(-.931,h+.162,-10.314,2.21,2.222,69)
  d.wall(1.075,h+.071,-10.314,1.345,2.114,74)
  d.wall(-5.991,h+.212,-10.314,1.568,2.72,62)
  d.wall(-6.135,h+1.132,-10.307,.929,1.127,72)
  rack(s,-6.694,-9.276,1,1.689)
}

// Tread grooves are part of the section, including on the loose upright
// spare. Rotate the section about its axle centre when leaning it back.
function tire(f,x,y,z,tilt=0){
  const section=[[0,.229],[.009,.357],[.047,.404],[.078,.404],[.089,.389],[.099,.404],
    [.129,.404],[.138,.389],[.149,.404],[.178,.404],[.211,.361],[.222,.234],[.206,.207],[.023,.207],[0,.229]]
  const a=cos(tilt),b=sin(tilt)
  f.grid(20,section.length-1,30,0x32332f,(u,v,i,j)=>{
    const [t,r]=section[j],dz=r*cos(tau*u),dy=t-.111
    return [x+r*sin(tau*u),y+.111*a+.404*b+dy*a-dz*b,z+dy*b+dz*a,j===4||j===7?.32:.91]
  })
}
function lotEdges(s,sides,worn){
  const {detail:f,dirt:d}=s
  // The dirt boundary follows the bank, well below the office floor on
  // the right. Bleed damp over the actual exposed concrete, not the air.
  for(const a of sides){
    const x=a*7.308
    d.grid(10,1,74,0xf1d4b3,(u,v)=>{
      const z=-7.914+a*(.5-u)*5.091,bottom=s.ground(x,z)-.067
      return [x,bottom+v*(h-bottom),z]
    })
    for(let j=0;j<4;j++){
      const z=-5.838-j*1.397,y=s.ground(x,z)
      f.box(x,y,z,.033,h-y,.03,steel,1)
    }
    for(let j=0;j<19;j++){
      const u=x+a*(.069+worn()*.227),z=-3.607-worn()*6.665,y=s.ground(u,z)
      // Small clusters of volunteer grasses at the cracked perimeter.
      for(let n=0;n<9;n++){
        const angle=worn()*tau,dx=cos(angle),dz=sin(angle),r=.032+worn()*.159
        const t=.144+worn()*.293
        const blade=[[u-.021*dz,y-.062,z+.021*dx,0,0,.34],[u+.021*dz,y-.062,z-.021*dx,1,0,.34],
          [u+r*dx,y+t,z+r*dz,.5,1,1]]
        const c=n%3?0x727043:0x93815a
        f.face(blade,30,c);f.face(blade,30,c,true)
      }
    }
  }
  for(let j=0;j<2;j++)tire(f,6.764+.046*j,.223*j,-2.815+.026*j)
  tire(f,7.273,0,-2.482,1.26)
  s.shadow(6.781,0,-2.815,.718,.689,.21,.63)
  s.shadow(7.306,0,-2.447,.449,.267,.149,.65)
  s.solid(7.027,0,-2.695,1.248,.761,.914,'rubber')
  const x=8.126,z=-2.853
  f.box(x,0,z,.401,.043,.395,rubber,m.rust)
  lathe(f,x,.043,z,[[0,.169],[.072,.143],[.53,.044],[.546,.036],[.54,.021],[.49,.018]],0xb3512f,m.rust,10)
  lathe(f,x,.043,z,[[.279,.103],[.358,.086]],ivory,m.rust,10)
  s.shadow(x,0,z,.358,.359,.113,.74)
  s.solid(x,0,z,.267,.543,.267,'rubber')
}

export function buildTidewaterStation(world,p,{lot,ramp,hide,group,sides}){
  const s=lot(world,'crossroadsGarage',p,world.land.height(p.x,p.z)+.48)
  const worn=rng(74112),labels=enamel(world.scene,hide)
  s.plate=labels.plate
  pavement(s,ramp,sides,worn)
  walls(s,sides)
  roofPlant(s,sides)
  shopFront(s,sides)
  lift(s,sides)
  rack(s,3.512,-10.092,0,1.492)
  s.detail.nearby(()=>{
    office(s,sides)
    shutter(s,sides)
    bench(s,sides)
    bayStores(s,sides)
    lotEdges(s,sides,worn)
  })
  canopy(s,sides)
  for(const a of sides){
    island(s,a,worn)
    dispenser(s,a)
  }
  valet(s)
  roadside(s,sides)
  // The shared sign helper leaves PlaneGeometry bounds lazy. Parent the
  // enamel to the fittings so it disappears with its supporting hardware.
  for(const o of s.area.children)if(o.isMesh&&!o.geometry.boundingSphere)o.geometry.computeBoundingSphere()
  s.finish('concrete')
  labels.finish(world.lots.at(-1).trim)
}
