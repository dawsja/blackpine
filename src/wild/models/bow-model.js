import * as T from 'three'
import {Factory} from '../arms-finish.js'
import {canvas} from '../mesh.js'
import {rng} from '../land.js'

// Centimetres in the bow's frame. The rest is at the origin, the arrow
// travels down -Z and the tiller is five centimetres below the rest.
const V=T.Vector3,{sin,cos,PI,abs,max,min,exp}=Math,{lerp,smoothstep}=T.MathUtils
const tau=2*PI,sides=[-1,1],brace=19.5,stroke=47
const walnut=0x8d4926,maple=0xe5b470,ebony=0x391e15,horn=0x272522
const blue=0x34393b,steel=0x808787,brass=0xb38a4e,flax=0xe5c792,oxblood=0x9d2820
const power=(x,e)=>Math.sign(x)*abs(x)**e

// Keep the flexible surfaces indexed. A seam, its panel and its piping can
// sample the same contour, including in the two loaded shapes of a limb.
class Panels{
  parts=new Map()
  patch(type,color,n,m,point,wrap=false,flip=false){
    let b=this.parts.get(type)
    if(!b)this.parts.set(type,b={p:[],c:[],uv:[],idx:[]})
    const w=m+Number(!wrap),base=b.p.length/3,tint=new T.Color()
    for(let i=0;i<=n;i++)for(let j=0;j<w;j++){
      const u=i/n,v=j/m,{x,y,z}=point(u,v)
      tint.set(typeof color==='function'?color(u,v):color)
      const light=1+.057*sin(2*x+.8*y-1.7*z)+.028*cos(7*x-3*y+5*z)
      b.p.push(x,y,z)
      b.c.push(tint.r*light,tint.g*light,tint.b*light)
      if(type==='wood')b.uv.push(y*.039,(x+.43*z)*.079)
      else b.uv.push((x+.59*z)*.1,(y-.82*z)*.1)
      if(i===n||j===m)continue
      const a=base+i*w+j,d=base+i*w+(j+1)%w
      if(flip)b.idx.push(a,a+w,d,d,a+w,d+w)
      else b.idx.push(a,d,a+w,d,d+w,a+w)
    }
  }
  cord(type,c,path,r,n=16,m=5){
    const pts=Array.from({length:n+1},(_,i)=>path(i/n))
    const axis=new V(1,0,0),normal=new V(),binormal=new V()
    this.patch(type,c,n,m,(u,v)=>{
      const i=Math.round(n*u)
      if(!v){
        normal.subVectors(pts[min(i+1,n)],pts[max(i-1,0)]).normalize()
        if(abs(normal.dot(axis))>.98)axis.set(0,1,0)
        if(abs(normal.dot(axis))>.98)axis.set(0,0,1)
        binormal.crossVectors(normal,axis).normalize()
        axis.crossVectors(binormal,normal)
      }
      return pts[i].clone().addScaledVector(axis,r*cos(tau*v)).addScaledVector(binormal,r*sin(tau*v))
    },true)
  }
  sew(path,count,r=.023,c=0xa09874){
    for(let i=0;i<count;i++)this.cord('cloth',c,t=>path((i+.11+.69*t)/count),r,1,4)
  }
  bake(mats,name){
    const group=new T.Group()
    group.name=name
    for(const [type,b] of this.parts){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(b.p,3))
      g.setAttribute('color',new T.Float32BufferAttribute(b.c,3))
      g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2))
      g.setIndex(b.idx);g.computeVertexNormals()
      const mesh=new T.Mesh(g,mats[type])
      mesh.name=name+' '+type
      group.add(mesh)
    }
    return group
  }
}
function morphs(base,...poses){
  for(const [i,m] of base.children.entries()){
    for(const key of ['position','normal']){
      m.geometry.morphAttributes[key]=poses.map(p=>p.children[i].geometry.attributes[key])
    }
    m.updateMorphTargets()
  }
  return base
}

// Each section carries both edges of the blank independently. Only the
// left cheek is cut away above the shelf, a little beyond the centre line.
const blank=[
  // height, left, right, centre of belly/back, half depth
  [-26,-1.92,1.92,-2.27,.68],[-24,-2.12,2.12,-2.09,1.06],[-20,-2.12,2.12,-1.95,1.81],
  [-16,-1.84,1.84,-1.36,2.35],[-14,-1.74,1.74,-.51,2.88],[-12.5,-1.75,1.75,.19,2.99],
  [-11.7,-1.73,1.73,.44,2.86],[-10.5,-1.6,1.6,.38,2.48],[-8,-1.53,1.53,.13,2.14],
  [-5.4,-1.43,1.43,-.11,1.95],[-4,-1.38,1.38,-.22,1.91],[-3,-1.43,1.43,-.18,2.05],
  [-2.35,-1.65,1.76,-.14,2.41],[-1.63,-2.06,2.17,-.25,2.72],[-1.07,-2.1,2.48,-.37,2.92],
  [-.85,-1.99,2.54,-.42,2.95],[-.76,-1.81,2.58,-.44,2.97],[-.74,.23,2.6,-.44,2.97],
  [-.62,.51,2.61,-.45,2.98],[-.37,.67,2.63,-.49,2.98],[.1,.7,2.65,-.51,2.99],
  [2.7,.71,2.74,-.83,2.9],[5.6,.67,2.62,-1.43,2.59],[7.6,.54,2.47,-1.89,2.19],
  [8.55,.21,2.37,-2.03,2.03],[9.24,-.47,2.26,-2.14,1.99],[9.81,-1.44,2.19,-2.19,1.93],
  [10.54,-1.95,2.14,-2.17,1.8],[11.54,-2.11,2.12,-2.1,1.55],[14,-2.12,2.12,-2.09,1.06],
  [16,-1.92,1.92,-2.27,.68]
]
function section(y,a,h=0){
  let j=1
  while(j<blank.length-1&&blank[j][0]<y)j++
  const p=blank[j-1],q=blank[j],t=(y-p[0])/(q[0]-p[0]),at=i=>lerp(p[i],q[i],t)
  const r=at(2),l=at(1),e=.52+.31*smoothstep(y,-14,-10)*(1-smoothstep(y,-4,-1))
  return new V((r+l)/2+((r-l)/2+h)*power(sin(a),e),y,at(3)+(at(4)+h)*power(cos(a),e))
}
function riser(mats){
  const b=new Panels(),k=new Factory(mats)
  const rows=blank.length-1,height=u=>blank[Math.round(u*rows)][0]
  b.patch('wood',(u,v)=>abs(sin(tau*v*2))>.92?0xaa6132:walnut,rows,48,
    (u,v)=>section(height(u),tau*v),true)
  // Bookmatched veneers continue round the radius at the top of the window.
  for(const a of [0,PI,PI/2,-PI/2]){
    const cheek=abs(a)===PI/2
    const stripe=(u,v,h)=>{
      const y=height(u),wave=cheek?.15*sin(.25*y)-.18:.04*sin(.32*y)
      return section(y,a+wave+v*(cheek?.155:.128),h)
    }
    b.patch('wood',ebony,rows,10,(u,v)=>stripe(u,2*v-1,.019))
    for(const d of sides)b.patch('wood',maple,rows,2,(u,v)=>stripe(u,d*(.57+.23*v),.035),false,d<0)
    b.patch('wood',0xbd6c30,rows,4,(u,v)=>stripe(u,.56*v-.28,.036))
  }
  // A skived leather strip. The raised lip, dark overlap and crossed linen
  // stitches lie on the actual waisted section, including the palm swell.
  const wrap=(u,a,h=0)=>section(-12.2+9.55*u,a,h+.14)
  b.patch('leather',0x54301f,24,32,(u,v)=>wrap(u,v*tau),true)
  for(const [h,r,c] of [[0,.082,0x311d14],[.052,.054,0x98623c]]){
    b.cord('leather',c,t=>wrap(.027+.946*t,8*tau*t,h),r,208)
  }
  for(const u of [0,1])for(const d of [0,.023]){
    b.cord('leather',d?0x895437:ebony,t=>wrap(u?1-d:d,t*tau,.02),.105,40)
  }
  for(const d of sides){
    b.cord('leather',ebony,t=>wrap(t,.19*d,.054),.061)
    for(let j=0;j<14;j++)b.cord('cloth',0xd0a466,t=>wrap((j+.42+t*.7)/14.5,d*(.2-.4*t),.11+.035*sin(PI*t)),.039,7)
  }
  // Suede strike plate, shelf pad and sprung wire cradle.
  k.block(0x44291b,.63,1.13,-.24,.28,3.08,3.83,.1,'leather')
  k.block(0x65452b,-.57,-.647,-.22,2.3,.246,4.03,.079,'leather')
  for(let j=0;j<16;j++)b.cord('cloth',j%3?0x715039:0x916d49,t=>new V(-1.6+.128*j,-.507+.025*sin(t*17+j),-2+3.55*t),.052,14,5)
  b.cord('metal',brass,t=>new V(.62-1.24*t,-.477+.38*(2*t-1)**4,.21-.56*t),.067,18,9)
  for(const y of [.55,2.16]){
    k.tube(blue,.46,y,.77,.239,.104,'s',16)
    k.tube(brass,.392,y,.77,.144,.046,'s',16)
  }
  for(const s of sides){
    const y=19*s-5
    k.block(blue,0,y,-1.99,4.34,5.24,1.73,.25)
    k.block(horn,0,y,-1.11,4.13,4.88,.37,.12,'rubber')
    // Stepped washer, countersink, knurled screw and recessed hex drive.
    for(const [z,r,d,r2,c,n] of [[-.82,1.51,.38,1.38,blue],[-.596,1.28,.105,1.21,steel],
      [-.49,1.12,.14,1.1,0x1b1e20],[-.265,.968,.37,.923,0x575c5e],[-.046,.92,.09,.814,steel],
      [.008,.417,.057,.38,blue],[.042,.321,.039,.31,0x121514,6]]){
      k.tube(c,0,y,z,r,d,'x',n||36,r2)
    }
    for(let i=0;i<26;i++)k.block(blue,.95*sin(i*tau/26),y+.95*cos(i*tau/26),-.264,.055,.088,.24,.014,'metal',-i*tau/26)
    for(const d of sides)k.tube(steel,d*2.16,y-1.69*s,-1.87,.28,.09,'s',14)
  }
  // Small brass maker's roundel inset in the lower fadeout.
  k.tube(ebony,0,-16,.98,.87,.33,'x',32)
  k.tube(brass,0,-16,1.16,.736,.065,'x',32)
  k.tube(ebony,0,-16,1.199,.631,.03,'x',32)
  for(let j=0;j<3;j++){
    const y=-15.81-j*.221,w=.22+.079*j
    k.plate(brass,.038,[[-w,y],[0,y+.33],[w,y]],1.229,.015)
  }
  k.block(brass,0,-16.33,1.226,.09,.31,.03,.008)
  const body=b.bake(mats,'Laminated walnut riser')
  body.add(...k.bake().children.slice())
  return body
}

// Integrate tangent angle over arc length. The first few centimetres stay
// stiff in the pockets. The last third unwinds from a forward-facing hook.
// Upper and lower bends differ slightly to tiller for the off-centre nock.
function limb(b,s,draw){
  const flex=draw===0?0:draw===.5?(s>0?.341:.317):(s>0?.819:.763)
  const angle=t=>.148+.434*sin(.84*PI*t)-1.32*max(0,(t-.68)/.32)**1.65+flex*t**1.3
  const centers=[new V(0,s*19-5,-2)]
  for(let i=0;i<60;i++){
    const a=angle((i+.5)/60)
    centers.push(centers[i].clone().add(new V(0,s*cos(a),sin(a))))
  }
  const at=(t,x=0,h=0)=>{
    const j=min(59,Math.floor(t)),a=angle(t/60)
    const p=new V().lerpVectors(centers[j],centers[j+1],t-j)
    return p.set(x,p.y-s*h*sin(a),p.z+h*cos(a))
  }
  // Crown the back very slightly. A maple core shows along both edges
  // between the darker glass facings, tapering into a horn tip overlay.
  const width=t=>(2.07-.99*(t/60)**1.5-.46*smoothstep(t,49,58))*(1-.28*exp(-((t-58)**2)/.17))*(1-.86*smoothstep(t,59,60))
  const depth=t=>.34+.37*(1-t/60)**2+.18*smoothstep(t,51,56)
  const profile=(t,v)=>{
    const a=tau*v,x=power(sin(a),.46),z=power(cos(a),.43)
    return at(t,width(t)*x,depth(t)*z*(1-.06*x*x))
  }
  const amber=new T.Color(0xb86830),dark=new T.Color(0x6b3926),fade=new T.Color()
  const rim=(u,v)=>{
    const d=abs(cos(tau*v))
    if(u>.91)return horn
    if(d<.1)return ebony
    if(d<.49)return maple
    if(d<.76)return ebony
    return fade.lerpColors(dark,amber,smoothstep(u,.092,.264))
  }
  b.patch('wood',rim,90,32,(u,v)=>profile(60*u,v),true,s<0)
  // A rubbed gold fir in the varnish, matching the coin in the lower
  // fadeout. Each stroke follows the belly as the limb flexes.
  if(s>0){
    const inlay=(x,t)=>at(t,x,depth(t)+.018-.011*x*x)
    for(let i=0;i<5;i++)for(const d of sides){
      const w=d*(.29+i*.155),t=9.6-i*.57
      b.patch('wood',0xdbb575,2,5,(u,v)=>inlay(w*v,t-.61*v-.26*u*(1-v)),false,d>0)
    }
    b.patch('wood',0xdbb575,10,1,(u,v)=>inlay((v-.5)*(.14-.096*u),6.25+3.42*u))
    for(const t of [4.29,4.6])b.patch('wood',maple,1,18,(u,v)=>inlay(v*3.68-1.84,t+.079*u+.6*sin(PI*v)))
  }
  for(const d of sides){
    b.patch('plastic',u=>u<.07?0x524031:horn,18,12,(u,v)=>{
      const t=51+9*u,x=power(sin(PI*(v-.5)),.75)
      return at(t,x*width(t)*.99,d*(depth(t)+.11*sin(PI*u))*(1-.21*x**4))
    },false,d*s<0)
  }
  b.patch('plastic',horn,1,32,(u,v)=>profile(60,v).lerp(at(60),u),true,s<0)
  // Vibration button seats against the moving belly, including its gasket.
  const rubber=[[.435,.88],[.63,.89],[.81,.84],[.95,.67],[1.04,.49],[1.22,.55],[1.27,.44],[1.27,.001]]
  b.patch('rubber',u=>u<.2?0x161719:0x373831,7,24,(u,v)=>{
    const [h,r]=rubber[Math.round(u*7)]
    return at(12+r*sin(v*tau),r*cos(v*tau),h)
  },true,s<0)

  // At brace the string bears on the recurve. As the limb loads, the
  // tangent contact walks out to the groove. Sample the same stations for
  // each shape so the serving, tip and both loop legs stay welded in motion.
  const neck=new V(0,0,brace+stroke*draw)
  const grooveHeight=t=>depth(t)+.139
  const groove=t=>at(t,0,grooveHeight(t))
  let contact=46,slope=-Infinity
  for(let i=46;i<=58;i++){
    const p=groove(i),m=(p.z-neck.z)/abs(p.y)
    if(m>slope){slope=m;contact=i}
  }
  const pivot=groove(contact),dir=pivot.clone().sub(neck).normalize()
  const along=(t,x=0,z=0)=>new V(x,dir.y*t-dir.z*z,neck.z+dir.z*t+dir.y*z)
  const run=abs(groove(46).y/dir.y)
  const colors=[0xc9af7d,0x412c20,0xe0c596]
  for(let j=0;j<3;j++){
    b.cord('cloth',colors[j],u=>{
      const a=j*tau/3+u*tau*28
      return along(u*run,.065*sin(a),.065*cos(a))
    },.075,178,4)
  }
  b.cord('cloth',0x4c3e2b,u=>{
    const i=46+12*u,p=groove(i)
    return i>=contact?p:along(p.y/dir.y)
  },.154,36,8)
  b.cord('cloth',0x302820,t=>at(58,width(58)*sin(t*tau),grooveHeight(58)*cos(t*tau)),.132,32)
  // Tightly wound centre and end serving, with a brass crimp above the slot.
  b.cord('cloth',0x252120,t=>along(9.2*t),.163,2,12)
  b.cord('cloth',0x594437,t=>along(9.2*t,.153*cos(t*84*PI),.153*sin(t*84*PI)),.031,290,4)
  for(const y of [8.8,9.17,run-1.1,run-.82])b.cord('cloth',oxblood,t=>along(y+.24*t),.178,1,10)
  if(s>0)for(const [y,r,c] of [[.57,.23,brass],[.68,.253,brass],[.79,.22,0x86601f]]){
    b.cord('metal',c,t=>along(y+.12*t),r,1,14)
  }
  // A tied wool puff, irregular paired loops rather than a solid sphere.
  const random=rng(s>0?317:829)
  for(let j=0;j<43;j++){
    const a=j*2.4,r=.55+random()*.91,dy=2*random()-1,h=1.5*random()-.75
    b.cord('cloth',[0x4c3824,0x392c22,0x6e5539,0x9b7751][j%4],t=>{
      const d=r*sin(PI*t),q=a+.47*t
      return along(run-4+h+dy*d+(t-.5)*1.54,d*cos(q),d*sin(q))
    },.088,5,4)
  }
}
function limbs(mats,draw){
  const b=new Panels()
  for(const s of sides)limb(b,s,draw)
  return b.bake(mats,'Recurve limbs and served string')
}

function feathers(mats){
  const material=mats.cloth?.clone()??new T.MeshStandardMaterial({vertexColors:true})
  material.side=T.DoubleSide
  if(typeof document!=='undefined'){
    // Barbs rake back from the quill. A few parted groups and broken ends
    // cut through the silhouette and its shadow. Keep both dyes on one map.
    const random=rng(1962)
    material.map=canvas(1024,512,(c,w,h)=>{
      for(let row=0;row<2;row++){
        c.save();c.translate(0,row*h/2);c.beginPath();c.rect(0,0,w,h/2);c.clip()
        for(let j=0;j<1050;j++){
          const x=j*1.26-20,bar=sin(x*.038+.82*sin(.027*x)+.58*random()+.24*sin(.19*x))
          const stripe=smoothstep(bar,-.27,.31)
          const v=(.73+.45*random())*(row?.73+.27*stripe:.36+.64*stripe)
          const dye=row?[188,53,34]:[217,183,135]
          const split=j%101===12||j%127===31
          c.strokeStyle='rgb('+dye.map(x=>Math.round(x*v)).join(',')+')'
          c.lineWidth=1.53+random()*.91
          c.beginPath();c.moveTo(x,260)
          c.quadraticCurveTo(x-54,115,x-133+7*sin(.06*x)+random()*3,split?87:random()*18-5)
          c.stroke()
        }
        c.globalCompositeOperation='destination-out'
        for(let j=0;j<30;j++){
          const x=random()*w,l=random()**3*112+9
          c.beginPath();c.moveTo(x,0);c.lineTo(x+5+random()*7,0);c.lineTo(x+.62*l,l);c.fill()
        }
        c.restore()
      }
    })
    material.alphaTest=.49
    material.bumpMap=material.map;material.bumpScale=.003
    // Material.clone doesn't copy the outdoor lighting hooks.
    if(mats.cloth){
      material.onBeforeCompile=mats.cloth.onBeforeCompile
      material.customProgramCacheKey=mats.cloth.customProgramCacheKey
    }
  }
  const p=[],uv=[],idx=[],color=[]
  for(let j=0;j<3;j++){
    for(let i=0;i<=48;i++)for(let k=0;k<=6;k++){
      const u=i/48,v=k/6,a=PI+j*tau/3+.28*(u-.5)+.086*v
      const h=1.29*(1-u**1.42)*(1-exp(-23*u))**.47
      const r=.388+v*(.035+h),l=.64+.48*v
      const q=p.length/3
      p.push(r*cos(a),r*sin(a),-2.95-10.63*u+.52*v*sin(PI*u))
      uv.push(u,(j?.5:0)+.009+.483*v)
      color.push(l,l,l)
      if(i&&k)idx.push(q-8,q-7,q,q,q-1,q-8)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  g.setIndex(idx);g.computeVertexNormals()
  const mesh=new T.Mesh(g,material)
  mesh.name='Barred turkey fletching'
  return mesh
}
function nockedArrow(mats){
  const k=new Factory(mats),b=new Panels()
  const collar=(a,z,r,c,type='metal',r2=r,n=22)=>k.tube(c,0,0,-(a+z)/2,r2,z-a,'x',n,r,type)
  collar(.65,69.9,.394,0xe2ac67,'wood',.423,28)
  const {position,uv}=k.parts.wood[0].attributes
  for(let i=0;i<uv.count;i++)uv.setXY(i,position.getZ(i)*.046,(position.getX(i)+position.getY(i)*.4)*.115)
  // Two radiused jaws around the centre serving leave a true slot, open
  // aft. The vane feet sit on the shaft between the two binding collars.
  collar(.51,1.76,.444,0xc08a39,'plastic',.396)
  for(const s of sides){
    const jaw=[[-.79,.247,.157,.357],[-.53,.264,.17,.389],[-.29,.288,.159,.384],
      [0,.31,.124,.357],[.21,.286,.121,.32],[.36,.291,.118,.286],[.462,.342,.097,.22],[.528,.365,0,0]]
    b.patch('plastic',0xe4b964,7,20,(u,v)=>{
      const [z,x,w,h]=jaw[Math.round(u*7)]
      return new V(s*(x+w*power(cos(tau*v),.65)),h*power(sin(tau*v),.78),z)
    },true,s<0)
  }
  for(const d of [2.33,13.44]){
    collar(d,d+.76,.445,ebony,'cloth')
    b.cord('cloth',flax,t=>new V(.43*sin(16*PI*t),.43*cos(16*PI*t),-d-.76*t),.053,110)
  }
  for(let j=0;j<3;j++)b.cord('cloth',j?flax:oxblood,t=>{
    const a=PI+j*tau/3+.28*(t-.5)
    return new V(.399*cos(a),.399*sin(a),-2.94-10.63*t)
  },.047,22)
  for(const [z,w,c] of [[1.65,.55,oxblood],[14.23,3.8,0xefe1b7],[14.28,.23,horn],[14.7,.91,oxblood],
    [15.81,.13,horn],[16.06,.11,horn],[16.57,.75,oxblood],[17.62,.24,horn],[18.27,.17,oxblood],[68.31,.28,horn]]){
    collar(z,z+w,z===14.23?.417:.431,c,'plastic')
  }
  // Socket, swaged ferrule, broad flats and separate polished cutting bevels.
  collar(69,69.46,.46,steel,'metal',.519)
  collar(69.43,70.4,.52,blue)
  collar(70.36,75.91,.514,0x51595b,'metal',.035)
  for(const t of [69.58,69.83,70.11])collar(t,t+.059,.534,steel)
  for(const d of sides){
    for(const s of sides){
      const a=[0,.157*s,-71.48],b=[1.42*d,.094*s,-70.42],c=[0,.022*s,-75.92]
      const e=[1.68*d,0,-70.12],f=[0,0,-76.68]
      const face=(tint,...points)=>{
        const g=new T.BufferGeometry()
        if(s*d<0)points.reverse()
        g.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3))
        g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(6),2))
        g.computeVertexNormals()
        k.add(g,tint,[0,0,0],[0,0,.73])
      }
      face(0x697071,a,b,c)
      face(0xbac1bd,b,e,f);face(0xadb5b2,b,f,c)
      face(blue,a,e,b);face(blue,a,[0,0,-71.47],e)
    }
  }
  const arrow=k.bake()
  arrow.name='Nocked arrow'
  arrow.add(b.bake(mats,'Sinew whipping'),feathers(mats))
  return arrow
}

// The same panel construction and olive twill as the firearm gloves, but
// with joint paths laid out around the throat and the serving respectively.
const twill=0x7f795a,hide=0x49473a,suede=0x615b46,gusset=0x29291f,binding=0x1c1d17
function glovePanel(b,rows,side,palm=false,thumb=false){
  const curve=points=>new T.CatmullRomCurve3(points,false,'catmullrom')
  const path=curve(rows.map(([x,y,z])=>new V(x,y,z)))
  const sizes=curve(rows.map(([,,,w,h])=>new V(w,h,0)))
  const frames=new Map(),e=palm?.84:.92
  const skin=(u,a,lift=0)=>{
    let frame=frames.get(u)
    if(!frame){
      const across=new V(0,side,0),tangent=path.getPoint(min(1,u+.074)).sub(path.getPoint(max(0,u-.074))).normalize()
      const back=new V().crossVectors(across,tangent).normalize()
      across.crossVectors(tangent,back)
      frame={p:path.getPoint(u),size:sizes.getPoint(u),across,back}
      frames.set(u,frame)
    }
    const {p,size,across,back}=frame
    const j=u+.012*sin(4*a),fold=.034*sin(62*j+1.7*sin(3*a))+.022*sin(45*u+5*a)
    const pleat=palm?.12*cos(11*a)*sin(PI*u)**4:-.096*exp(-(((j-.46)*55)**2))-.078*exp(-(((j-.708)*58)**2))
    const h=lift+(pleat+fold)*sin(PI*u)
    return p.clone().addScaledVector(back,(size.y+h)*power(cos(a),e)).addScaledVector(across,(size.x+h)*power(sin(a),e))
  }
  const m=palm?36:18
  b.patch('cloth',(u,v)=>cos(tau*v)<.16?0x403d30:thumb?0x6c674b:twill,palm?34:28,m,(u,v)=>skin(u,tau*v),true)
  for(const d of sides){
    const edge=(u,v,h)=>skin(.12+(palm?.72:.63)*u+.016*sin(3*v),d*(.991+.16*sin(PI*u)+v),h)
    b.patch('leather',hide,palm?24:16,palm?12:6,(u,v)=>edge(u,v*(1.16+.15*sin(PI*u)),.056),false,d<0)
    b.cord('cloth',binding,u=>edge(u,0,.051),.039,18)
    b.sew(u=>edge(u,.114,.077),palm?20:11,.021)
    b.cord('cloth',gusset,u=>edge(u,1.16+.15*sin(PI*u),.061),.032,18)
    b.sew(u=>edge(u,1.04+.15*sin(PI*u),.073),palm?19:11,.021)
  }
  if(!palm){
    // The contact leather rises higher on the inside of each hooked pad.
    const pad=(u,a,h)=>{
      const edge=.774-.068*abs(sin(a))-.3*max(0,-cos(a))
      return skin(lerp(edge,1,u),a,h*(1-smoothstep(u,.8,1)))
    }
    b.patch('leather',thumb?suede:hide,12,m,(u,v)=>pad(u,v*tau,.069),true)
    b.cord('cloth',binding,v=>pad(0,v*tau,.048),.037,32)
    b.sew(v=>pad(.096,v*tau,.082),16,.019)
    for(const u of [.37,.418,.656])b.cord('cloth',0x655f46,v=>skin(u+.021*sin(v*PI),v*1.76-.88,.026),.04)
    if(!thumb){
      for(const u of [.301,.551]){
        b.patch('leather',suede,5,10,(t,v)=>skin(u+.138*t,(v-.5)*1.58,.04+.059*sin(PI*t)*sin(PI*v)))
        for(const j of [0,1,2])b.cord('rubber',gusset,v=>skin(u+.033+j*.035,(v-.5)*1.25,.104),.021,8,4)
      }
      return
    }
  }
  const patch=(u,a,h)=>skin(.13+.507*u+.024*cos(a*3),a*(.62+.27*sin(PI*u)),h)
  b.patch('leather',hide,18,24,(u,v)=>patch(u,2*v-1,.059))
  for(const d of sides){
    b.cord('cloth',binding,u=>patch(u,d,.051),.058,26)
    b.sew(u=>patch(u,.91*d,.084),16)
  }
  if(thumb){
    b.cord('cloth',binding,v=>patch(.54+.14*sin(PI*v),2*v-1,.067),.043,22)
    b.sew(v=>patch(.597+.14*sin(PI*v),2*v-1,.091),14)
    const joint=(u,v,h)=>skin(.43+.126*u+.033*sin(PI*v),side*(.94+1.24*v),h)
    b.patch('leather',suede,6,12,(u,v)=>joint(u,v,.07+.054*sin(PI*u)),false,side<0)
    for(const u of [0,.33,.66,1])b.cord('cloth',gusset,v=>joint(u,v,.086+.044*sin(PI*u)),.028,12)
    return
  }
  // A three-piece flexible guard under the knuckle band.
  for(let i=0;i<3;i++)b.patch('rubber',binding,6,16,(u,v)=>
    patch(.25+.224*i+.172*u,1.44*v-.72,.07+.181*sin(PI*u)**.48*sin(v*PI)**.4))
  const band=(u,v,h)=>skin(.654+.131*u+.031*cos(4*v),v*1.16,h)
  b.patch('leather',suede,8,32,(u,v)=>band(u,2*v-1,.07))
  for(const d of [0,1]){
    b.cord('cloth',binding,v=>band(d,2*v-1,.054),.047,30)
    b.sew(v=>band(.18+d*.64,2*v-1,.094),24)
  }
}
function finishGlove(b,mats,name,wrist,knuckles){
  const g=b.bake(mats,name)
  g.userData.wrist=new V(...wrist)
  g.userData.knuckles=new V(...knuckles)
  return g
}
function bowHand(mats){
  const b=new Panels()
  glovePanel(b,[
    [-10.64,-9.19,6.25,.08,.08],[-9.96,-8.98,5.69,2.91,2.09],[-8.84,-8.47,5.01,3.42,2.5],
    [-7.36,-7.96,4.37,3.76,2.47],[-5.75,-7.46,3.82,4,2.36],[-4.31,-7.01,2.93,4.26,2.08],
    [-3.56,-6.87,1.45,4.37,1.79],[-3.32,-6.86,.26,4.34,1.54],[-3.36,-6.92,-.76,4.04,1.38],
    [-3.32,-6.98,-1.44,3.31,.82],[-3.26,-7.11,-1.78,2.61,.01]
  ],1,true)
  for(let i=0;i<4;i++){
    const y=-3.95-2.065*i,r=[1,1.044,1,.884][i],z=[-.19,-.19,.06,.42][i]
    const tip=[.63,1.38,1.16,.17][i]
    const rows=[
      [-3.26,1.52,.43,.55],[-3.3,.29,1.1,1.29],[-3.29,-.91,1.08,1.23],
      [-3.04,-1.99,1.04,1.16],[-2.46,-2.86,1.04,1.14],[-1.66,-3.33,1.01,1.1],
      [-.91,-3.46,.953,.99],[-.26,-3.46,.91,.96],[tip*.54,-3.38,.902,.9],
      [tip,-3.17,.74,.71],[tip+.34,-2.99,.36,.4],[tip+.43,-2.92,0,0]
    ].map(([x,d,w,h],j)=>[x+.13*i*(1-j/11),y-.25*j/11,d+z*(1-.65*j/11),r*w,r*h])
    glovePanel(b,rows,1)
  }
  glovePanel(b,[
    [-9.45,-8.12,5.26,.26,.22],[-7.32,-6.89,5.03,1.99,1.88],[-4.88,-5.83,4.92,2.45,2.11],
    [-2.3,-4.96,4.05,2.27,1.89],[.09,-4.1,3.48,1.86,1.54],[1.67,-3.67,3.11,1.51,1.45],
    [2.58,-3.51,2.12,1.34,1.34],[2.86,-3.45,1.01,1.27,1.23],[2.86,-3.57,-.05,1.21,1.17],
    [2.8,-3.78,-1.02,1.17,1.08],[2.67,-4.06,-1.78,.92,.93],[2.58,-4.26,-2.23,.61,.56],[2.54,-4.32,-2.43,0,0]
  ],-1,false,true)
  return finishGlove(b,mats,'Bow grip',[-9.48,-8.76,5.42],[-3.31,-6.88,-.42])
}
function drawHand(mats,load,open=false){
  const b=new Panels()
  glovePanel(b,[
    [5.9,-3.52,15.34,.3,.2],[5.42,-3.11,14.47,2.91,2.05],[4.98,-2.81,13.62,3.32,2.38],
    [4.39,-2.48,12.43,3.58,2.39],[3.78,-2.17,10.94,4.14,2.29],[3.35,-1.99,9.51,4.48,2.12],
    [3.07,-1.83,8.23,4.51,1.87],[2.89,-1.72,7.12,4.37,1.66],[2.71,-1.62,6.17,4.21,1.46],
    [2.59,-1.56,5.52,3.72,.89],[2.45,-1.55,5.17,2.59,.03]
  ],-1,true)
  for(let i=0;i<4;i++){
    const y=[1.63,-1.27,-3.32,-5.24][i],r=[1,1.04,.99,.86][i]
    // As the two string runs close into a V, each distal joint follows
    // its own point on the serving. The little finger curls clear of it.
    const shift=i===3?2.51:-abs(y)*load*(i?.505:.578)
    const hook=[[2.48,7.79,.52,.47],[2.51,6.44,1.13,1.23],[2.54,5.32,1.1,1.29],[2.47,4.11,1.04,1.16],
      [2.28,2.93,1.03,1.1],[1.88,1.77,1.05,1.09],[1.45,.72,1,.997],[1.16,-.21,.969,.971],
      [.65,-1.02,.935,.946],[-.17,-1.17,.91,.92],[-.99,-.85,.842,.83],[-1.32,-.15,.756,.7],
      [-1.37,.36,.53,.48],[-1.35,.63,0,0]]
    // The fingertip continues along the last phalanx when the hook opens.
    // Offset the middle finger a little beyond its neighbours.
    const relaxed=[[2.17,2.19],[2.04,1.44],[1.84,.69],[1.55,.03],[1.13,-.61],
      [.66,-1.15],[.14,-1.51],[-.28,-1.71],[-.49,-1.81]]
    glovePanel(b,hook.map(([x,z,w,h],j)=>{
      const k=smoothstep(j,2,8)
      if(open&&i<3&&j>=5){
        const [a,d]=relaxed[j-5]
        x=a+.23*i*k
        z=d-(i===1?1.41:.86)*k
      }else z+=shift*k
      return [x+(i===3?.85*k:0),lerp(1.5-2.06*i,y,k)+.078*sin(.56*j),z,w*r,h*r]
    }),-1)
  }
  glovePanel(b,[
    [4.37,-2.41,13.69,.43,.37],[3.28,-1.77,12.39,1.86,1.67],[2.06,-.81,11.31,2.27,1.94],
    [1.03,.15,10.08,2.09,1.71],[.27,.94,8.93,1.76,1.56],[-.12,1.22,7.82,1.52,1.48],
    [-.21,1.29,6.74,1.4,1.28],[-.25,1.03,5.74,1.28,1.16],[-.27,.56,4.86,1.13,1.04],
    [-.25,.09,4.24,.88,.84],[-.18,-.28,3.82,.54,.49],[-.12,-.44,3.61,0,0]
  ],1,false,true)
  return finishGlove(b,mats,'String grip',[5.25,-3.02,14.07],[2.56,-1.62,5.72])
}

export function huntingBow(mats){
  const root=new T.Group(),arrow=nockedArrow(mats)
  const bow=morphs(limbs(mats,0),limbs(mats,.5),limbs(mats,1))
  const left=bowHand(mats),right=morphs(drawHand(mats,0),drawHand(mats,1),drawHand(mats,1,true))
  root.name='Hunting bow'
  root.scale.setScalar(.01)
  root.add(riser(mats),bow,arrow,left,right)
  const wrist=new V(),elbow=new V(),axis=new V(),back=new V(),up=new V(0,1,0),cross=new V(),top=new V()
  function sleeve(arm,hand,side){
    wrist.copy(hand.userData.wrist).applyMatrix4(hand.matrixWorld)
    // Roll the cuff with the back of the glove while the draw elbow moves
    // out and behind the eye. The wrist socket itself never changes hands.
    axis.copy(hand.userData.knuckles).applyMatrix4(hand.matrixWorld).sub(wrist).normalize().negate()
    axis.x+=side*.145
    axis.y=lerp(axis.y,-.41,.37)
    axis.normalize()
    elbow.copy(wrist).addScaledVector(axis,.32)
    back.set(side,0,0).transformDirection(hand.matrixWorld)
    cross.crossVectors(up,axis).normalize()
    const roll=Math.atan2(-back.dot(cross),back.dot(top.crossVectors(axis,cross)))
    arm.follow(hand,false,null,elbow,null,roll,true)
  }
  function follow(l,r){sleeve(l,left,-1);sleeve(r,right,1)}
  function update(s,m){
    const pull=smoothstep(s.pull||0,0,1),age=pull?1:s.fireAge??1
    const release=1-smoothstep(age,.102,.342),snap=1-smoothstep(age,0,.032)
    const flick=age<.32?sin(145*age)*exp(-age*23):0,load=pull+snap
    const shake=smoothstep(pull,.93,1),t=m.time
    const lift=max(pull,release,.56*(s.aim||0))
    root.position.set(lerp(-.138,.012,lift)*m.width,lerp(-.113,-.033,lift)+m.bob,-.497-.307*lift-.014*flick)
    root.rotation.set(.094-.036*lift+.0017*shake*sin(39*t)+.028*flick,
      lerp(.714,.102,lift)*m.width+.0016*shake*cos(48*t),.36-.237*lift+.006*shake*sin(24*t),'YXZ')
    const bend=load+.036*flick
    for(const mesh of bow.children){
      mesh.morphTargetInfluences[0]=2*min(bend,1-bend)
      mesh.morphTargetInfluences[1]=max(0,2*bend-1)
    }
    const open=smoothstep(age,0,.036)*release
    const reach=pull+release
    right.position.set(3.35*open,.52*open,brace+stroke*reach+2.36*open)
    right.rotation.y=.17*open
    for(const mesh of right.children){
      mesh.morphTargetInfluences[0]=reach-open
      mesh.morphTargetInfluences[1]=open
    }
    arrow.position.z=brace+stroke*pull
    arrow.visible=!release&&(s.bag?.count('arrow')??1)>0
  }
  return {root,left,right,follow,update}
}
