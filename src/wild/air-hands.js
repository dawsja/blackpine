import * as T from 'three'

// Centimetres. The dorsal surface is +Y. The support hand opens along +X,
// the chute hand wraps over the grip and towards +Z.
const V = T.Vector3
const {sin,cos,PI} = Math
const tau = PI*2
const {lerp,clamp}=T.MathUtils
// Match the firearm gloves. Cool graphite abrasion panels sit over a
// woven base, with a narrow orange index mark on the contact surfaces.
const shell=0x2d3043, fabric=0x393b52, thread=0x828395, shadow=0x111523
const pad=0x282d3e, rim=0x53596e, carbon=0x181b2a, marker=0xff5f22
const rightWrist=new V(-5.6,.15,-5.5)
const pi2=PI/2
const power=(x,e)=>Math.sign(x)*Math.abs(x)**e

// Share vertices around each ring to avoid normal seams. Bake two draws
// per hand, one for the textile and one for the moulded rubber panels.
class Batch {
  constructor(){
    this.xyz=[]; this.uv=[]; this.faces=[]
    this.colors=[]
    this.tint=new T.Color()
  }
  patch(color,n,m,point,loop=false,flip=false){
    const w=m+(loop?0:1),base=this.xyz.length/3
    const c=this.tint
    for(let i=0;i<=n;i++)for(let j=0;j<w;j++){
      const u=i/n,v=j/m
      const p=point(u,v),value=typeof color==='function'?color(u,v):color
      c.set(value)
      this.xyz.push(p.x,p.y,p.z)
      this.uv.push((p.x+p.y*.46)*.069,(p.z+p.y*.71)*.069)
      this.colors.push(c.r,c.g,c.b)
      if(i===n||j===m)continue
      const a=base+i*w+j,b=base+i*w+(j+1)%w
      if(flip)this.faces.push(a,a+w,b,b,a+w,b+w)
      else this.faces.push(a,b,a+w,b,b+w,a+w)
    }
  }
  bake(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.setIndex(this.faces); g.computeVertexNormals()
    return g
  }
}

function row(rows,t){
  const last=rows.length-1
  const j=clamp(Math.floor(t),0,last-1),f=t-j
  const a=rows[Math.max(0,j-1)],b=rows[j],c=rows[j+1],d=rows[Math.min(last,j+2)]
  return b.map((v,k)=>v+.5*f*(c[k]-a[k]+f*(2*a[k]-5*v+4*c[k]-d[k]+f*(3*(v-c[k])+d[k]-a[k]))))
}

// Loft a changing cross-section along the metacarpals or a finger. Extra
// profile values can orient an elliptical section independently of motion.
function loft(rows,side,exponent=.89){
  const last=rows.length-1
  const memo=new Map()
  return (t,a,h=0)=>{
    let frame=memo.get(t)
    if(!frame){
      const [x,y,z,w,r,angle]=row(rows,t)
      const tangent=new V(...row(rows,Math.min(last,t+.03))).sub(new V(...row(rows,Math.max(0,t-.03)))).normalize()
      const b=angle===undefined?new V(...side):new V(-sin(angle),0,cos(angle))
      const d=angle===undefined?new V().crossVectors(b,tangent).normalize():new V(0,1,0)
      if(angle===undefined)b.crossVectors(tangent,d).normalize()
      frame={p:new V(x,y,z),d,b,w,r}
      memo.set(t,frame)
    }
    const {p,d,b,w,r}=frame
    return p.clone().addScaledVector(d,(r+h)*power(cos(a),exponent)).addScaledVector(b,(w+h)*power(sin(a),exponent))
  }
}

function welt(batch,c,point,radius,n=24,sides=7){
  const path=Array.from({length:n+1},(_,i)=>point(i/n))
  const cross=[],normals=[]
  const normal=new V(0,1,0)
  for(let i=0;i<=n;i++){
    const axis=path[Math.min(i+1,n)].clone().sub(path[Math.max(0,i-1)]).normalize()
    if(Math.abs(normal.dot(axis))>.995)normal.set(0,0,1)
    const b=new V().crossVectors(axis,normal).normalize()
    normal.crossVectors(b,axis).normalize()
    cross.push(b); normals.push(normal.clone())
  }
  batch.patch(c,n,sides,(u,v)=>{
    const i=Math.round(u*n)
    return path[i].clone().addScaledVector(normals[i],cos(tau*v)*radius).addScaledVector(cross[i],sin(tau*v)*radius)
  },true)
}

function stitch(batch,point,count,size=.029,color=thread){
  for(let i=0;i<count;i++)welt(batch,color,u=>point((i+.13+.68*u)/count),size,2,5)
}

const palmL=[
  [-1.42,0,0,2.1,1.64,0],[-.64,0,0,3.05,2.2,0],[0,0,0,3.36,2.48,0],
  [1.34,0,.03,3.46,2.45,0],[3.6,-.04,.08,3.94,2.36,0],
  [5.7,-.11,.09,4.42,2.21,0],[7.74,-.04,.16,4.66,1.98,0],
  [8.95,.06,.22,4.45,1.61,0],[9.64,.11,.38,3.63,1.15,0],[10.02,.12,.68,1.7,.29,0]
]
const palmR=[
  [-6.94,-.18,-6.61,2.04,1.53,.67],[-6.12,0,-5.94,2.98,2.18,.67],
  [-5.6,.15,-5.5,3.36,2.48,.71],[-4.58,.83,-4.55,3.68,2.34,.8],
  [-2.54,1.97,-3.15,4.17,2.07,1.02],[-1.03,2.76,-1.72,4.64,1.66,1.27],
  [.01,2.94,-.18,4.82,1.53,1.5],[.35,2.88,.98,4.62,1.43,pi2],
  [.43,2.59,1.81,4.18,1.06,pi2],[.53,2.38,2.28,3.48,.22,pi2]
]

// Rounded TPU armour following the cloth surface. The sections create
// a dark gasket, machined outer bevel and a recessed tread face.
function shield(k,f,x,y,w,r,h,tint=pad,e=.42){
  const sections=[[.002,1],[.22,1],[.45,1],[.71,1],[.8,.99],[.846,.96],[.872,.9],[.913,.82],[.935,.54],[.987,.43],[1,.24],[1,-.17]]
  const colors=[tint,tint,tint,tint,tint,rim,rim,carbon,shadow,carbon,shadow,shadow]
  k.patch(u=>colors[Math.round(u*(sections.length-1))],sections.length-1,32,(u,v)=>{
    const [s,d]=sections[Math.round(u*(sections.length-1))]
    return f(x+s*w*power(cos(v*tau),e),y+s*r*power(sin(v*tau),e),h*d)
  },true)
}

// Leather on the gripping side: a low cushion with a pressed edge, sewn on all
// around and creased across, where it folds as the hand closes.
function cushion(b,f,x,y,w,r,creases=1,lift=0){
  const h=.105
  const sections=[[1.05,-.2],[1.015,.42],[.95,.86],[.84,1],[.67,1.02],[.5,1.04],[.33,1.05],[.17,1.05],[.001,1.05]]
  const tones=[shadow,shadow,0x2c3143,0x242938,0x212534],n=sections.length-1
  b.rubber.patch(u=>tones[Math.min(4,Math.round(u*n))],n,24,(u,v)=>{
    const [s,d]=sections[Math.round(u*n)]
    return f(x+s*w*power(cos(v*tau),.5),y+s*r*power(sin(v*tau),.5),lift+h*d)
  },true,true)
  stitch(b.textile,u=>f(x+w*.9*power(cos(u*tau),.5),y+r*.9*power(sin(u*tau),.5),lift+h+.006),18,.018,0x6f7788)
  for(let i=0;i<creases;i++){
    const t=x+w*((i+1)/(creases+1)*2-1)*.8
    welt(b.rubber,shadow,u=>f(t+.05*sin(u*PI),y+(u-.5)*r*1.5,lift+h+.004),.032,8,4)
  }
}

function strip(k,f,x,y,wide,span,h,c,slant=0){
  k.patch(c,4,12,(u,v)=>{
    const t=(v-.5)*span
    return f(x+wide*(u-.5)+slant*t,y+t,h-.008+.048*sin(PI*u))
  })
}

function palm(b,isRight){
  const top=loft(isRight?palmR:palmL,null,.79)
  const k=b.textile
  k.patch((u,v)=>cos(v*tau)<-.3?carbon:shell,36,52,(u,v)=>top(u*9,v*tau),true)
  for(const sign of [-1,1]){
    const panel=(u,a,h)=>top(lerp(1.55,7.4,u),sign*(pi2-.35+.18*sin(5*u)+a),h)
    k.patch(carbon,20,6,(u,v)=>panel(u,v*.86,.039),false,sign<0)
    welt(k,shadow,u=>panel(u,0,.031),.067)
    stitch(k,u=>panel(u,-.094,.05),19,.021)
  }

  // A trapezoidal stretch panel flexes behind the knuckles. The pull tab
  // has the same paired bars as the rifle cuffs.
  const stretch=(u,v,h)=>top(2.11+3.98*u-.58*v*v,(.55+.27*u)*v,h)
  k.patch(fabric,24,26,(u,v)=>stretch(u,2*v-1,.046))
  for(const side of [-1,1]){
    welt(k,shadow,u=>stretch(u,side,.046),.074)
    stitch(k,u=>stretch(u,side*.905,.089),15,.024)
  }
  for(let i=0;i<4;i++){
    const row=(u,h)=>stretch(.647+i*.084,(2*u-1)*(.61+.054*i),h)
    welt(b.rubber,carbon,u=>row(u,.064),.078,18)
    welt(b.rubber,0x4c536b,u=>row(u,.097),.042,18)
  }
  if(!isRight){
    // Seam between the back of the glove and the palm.
    for(const a of [1.885,tau-1.885]){
      welt(k,shadow,u=>top(.9+5.6*u,a,.01),.05,26,6)
      stitch(k,u=>top(.9+5.6*u,a+(a<PI?.07:-.07),.012),22,.018)
    }
    // Heel of the hand, the row under the knuckles and the hollow between.
    cushion(b,top,3.5,PI+.66,2.35,.4,2)
    cushion(b,top,7.15,PI,.78,.92,0)
    for(const [x,l] of [[4.9,.62],[5.7,.7]])welt(k,shadow,u=>top(x+.35*sin(u*PI),PI+(u-.55)*l*2,.012),.05,14,5)
  }
  const side=isRight?-1:1
  const tab=isRight?3.51:3.72
  shield(b.rubber,top,tab,side*.18,.637,.398,.24,carbon,.36)
  for(const i of [-1,1])strip(b.rubber,top,tab+i*.145,side*.18,.134,.48,.24,marker,-.096*side)
  // Offset bartacks reinforce the thumb web.
  for(let i=0;i<3;i++){
    welt(k,i<2?rim:marker,u=>top(4.02+.16*i+u*.122,side*(.805+u*.193),.073),.033,4)
  }
  return top
}

function digit(b,rows,side,thumb=false,index=-1,open=false){
  // Embed the proximal section in the palm, avoiding protruding edges
  // between knuckles while orienting every digit on its own curl arc.
  const body=loft(rows,side,.9)
  const f=(t,a,h=0)=>{
    const p=body(t,a,h)
    if(t<1.25){
      const w=1-T.MathUtils.smoothstep(t,0,1.25)
      p.lerp(new V(...row(rows,t)),w*(thumb?.36:.51))
    }
    return p
  }
  const k=b.textile,r=b.rubber
  const end=rows.length-1
  k.patch((u,v)=>cos(v*tau)<-.042?carbon:u>.68?shell:fabric,52,24,
    (u,v)=>f(u*end,tau*v,.067*sin(u*PI)),true)
  // Split the cloth from the darker contact surface down each side.
  for(const sign of [-1,1]){
    const line=(u,a,h)=>{
      const t=.67+u*10.41
      return f(t,sign*a,h+.067*sin(PI*t/end))
    }
    welt(k,shadow,u=>line(u,1.25,.005),.044,32,6)
    stitch(k,u=>line(u,.995,.012),18,.021)
  }
  r.patch(pad,12,16,(u,v)=>f(8.36+u*4.34,(v-.5)*2.27,.082*(1-u*.72)))
  // Flexible ribs around each joint and a small distal reinforcement.
  for(const t of [5.4,8.07]){
    for(const dir of [-1,1]){
      welt(r,dir<0?shadow:0x484d61,u=>f(t+.113*dir+.084*cos(u*PI),(u-.5)*1.98,.081),.047,16,6)
    }
  }
  if(open)for(const [x,w,n] of thumb?[[2.5,1.3,1],[6.9,1.15,1],[10.35,1.75,2]]:[[3.7,.95,1],[6.75,.85,1],[10.1,1.6,2]])cushion(b,f,x,PI,w,thumb?1.02:.92,n,.055)
  const anchor=thumb?3.51:3.02
  shield(r,f,anchor,0,thumb?1.29:1.32,.82,.267,0x33384d)
  for(const z of [-1,0,1]){
    const color=(thumb||index===0)&&z===-1?marker:shadow
    strip(r,f,anchor+.292*z,0,.142,.899-.112*Math.abs(z),.266,color)
  }
  // Fine ribbing on the tip is modelled so the ridges catch side light.
  for(let i=0;i<4;i++)welt(r,carbon,u=>f(9.33+i*.42,(u-.5)*1.14,.091),.039,11,5)
}

// `pinch` holds something flat, such as a map: the fingers stay long behind
// it while the thumb crosses over to press from the front. Its curl goes from
// a loose hold to a firm one.
function openPalm(b,curl,guard=false,pinch=false){
  const top=palm(b,false)
  // MCP stagger and independent PIP / DIP flexion. Curl is a precomputed
  // second pose sampled by the GPU during free fall.
  for(let i=0;i<4;i++){
    const z=[3.36,1.17,-1.02,-3.05][i],w=[1.09,1.12,1.05,.947][i]
    const x=[9.14,9.24,8.81,8.23][i],y=[.12,.29,.22,-.09][i]
    const pitch=guard?[.03,-.05,-.11,-.19][i]:[-.026,-.093,-.183,-.31][i]
    const len=[7.63,8.06,7.59,6.37][i]
    const splay=pinch?[.075,.012,-.052,-.12][i]:guard?[.178,.014,-.138,-.262][i]:[.053,-.014,-.072,-.14][i]
    const pts=[[x-2.28,y+.18,z*.83,w*1.2,1.4],[x-1.06,y+.18,z*.92,w*1.14,1.61],[x,y,z,w*1.054,1.54]]
    let ax=x,ay=y,az=z
    const lengths=[.137,.265,.407,.461,.569,.652,.731,.824,.916,.977,1]
    const widths=[1.025,.97,.978,.872,.83,.776,.795,.766,.667,.43,.03]
    const heights=[1.11,.99,.987,.916,.842,.789,.783,.769,.685,.445,.038]
    for(let j=0;j<lengths.length;j++){
      const r=lengths[j],d=len*(r-(lengths[j-1]||0))
      // In the guard the index leads and points across, with the smaller fingers
      // progressively more flexed and drawn together, as a hand hangs at ease.
      const ph=pinch?
        [.055,.03,.005,-.03][i]-(r>.46?.09+i*.035:0)-(r>.73?.1+i*.03:0)-(1-curl)*(r>.46?.1:.03):guard?
        pitch-(r>.46?.43+i*.13:0)-(r>.73?.34+i*.04:0)-curl*(r>.73?.73:r>.46?.56:.27):
        pitch-(r>.46?.29+i*.179:0)-(r>.73?.19+i*.05:0)-curl*(r>.73?1.07:r>.46?.74:.32)
      ax+=cos(ph)*d
      ay+=sin(ph)*d
      az+=splay*d*(pinch?1:1-.47*curl)
      pts.push([ax,ay,az,w*widths[j],w*heights[j]])
    }
    digit(b,pts,[0,0,1],false,i,true)
    stitch(b.textile,u=>top(5.98+.82*u,(.889-.583*i)*(.92+.08*u),.012),4,.027)
  }
  const thumb=guard?[
    [.81,-.2,1.2,1.5,1.3],[2.2,-.42,2.55,1.68,1.5],[3.5,-.85,3.62,1.64,1.38],
    [4.45,-1.3,4.46,1.42,1.3],[5.28,-1.86,5.24,1.26,1.16],[6.1,-2.45,5.94,1.17,1.1],
    [6.6,-2.72,6.26,1.1,1.05],[7.08,-2.86,6.45,1.05,1.02],[7.55,-2.9,6.5,1.01,.99],
    [8.2,-2.82,6.42,.975,.926],[8.79,-2.66,6.23,.905,.816],[9.21,-2.5,6.02,.73,.701],
    [9.52,-2.36,5.82,.456,.409],[9.66,-2.29,5.72,.019,.019]
  ]:[
    [2.05,-.34,1.84,1.71,1.41],[3.66,-.61,2.94,2.12,1.72],[4.87,-.98,3.99,1.99,1.58],
    [5.82,-1.27,5.08,1.67,1.42],[6.78,-1.38,6.14,1.46,1.34],[7.79,-1.38,6.94,1.36,1.22],
    [8.19,-1.36,7.12,1.165,1.061],[8.66,-1.35,7.26,1.106,1.031],[9.01,-1.34,7.32,1.07,1.01],
    [9.65,-1.31,7.39,1.018,.94],[10.15,-1.28,7.38,.928,.832],[10.54,-1.25,7.32,.799,.74],
    [10.83,-1.24,7.24,.46,.41],[10.94,-1.24,7.21,.019,.019]
  ]
  for(let i=2;i<thumb.length;i++){
    const f=(i-1)/12
    if(pinch){
      // Round over the edge first, then straighten along the front.
      const over=T.MathUtils.smoothstep(i,1,6.5)
      thumb[i][1]-=over*(2.02+.75*(1-curl))+.12*f;thumb[i][2]-=1.75*f+.5*(1-curl)*f
    }else{thumb[i][2]-=(guard?1.58:2.4)*f*curl;thumb[i][1]-=(guard?.39:.86)*f*curl}
  }
  if(guard){
    // The cloth between the thumb and index stretches with the open hand.
    const web=loft([
      [3.32,-.63,2.87,.74,.57],[4.55,-1.04,3.64,1.35,1.25],
      [5.93,-1.29,4.23-.25*curl,1.35,1.13],[7.19,-1.28,4.38-.3*curl,1.06,.93],
      [8.35,-.91,3.86,.99,.84],[9.56,-.47,3.39,.65,.41]
    ],[0,-.39,1])
    b.textile.patch(pad,28,20,(u,v)=>web(u*5,tau*v),true)
    welt(b.textile,shadow,u=>web(1+3.12*u,1.04,.017),.046)
    stitch(b.textile,u=>web(1+3.12*u,.91,.044),14,.022)
  }
  digit(b,thumb,guard?[-.42,-.79,.31]:[-.5,-.58,.74],true,-1,true)
}

// A pinch at the side of a sheet has a different thumb opposition and
// knuckle line from a weapon grasp. In this frame the paper occupies
// X >= 0 at Z = 0, Y runs up the edge and +Z faces the reader. Units cm.
export function paperHand(mats){
  const b={textile:new Batch(),rubber:new Batch()}
  const wrist=new V(-4.46,-6.34,3.82),pitch=.8,yaw=1.06
  const axis=new V(cos(pitch)*cos(yaw),sin(pitch),-cos(pitch)*sin(yaw))
  const back=new V(-sin(yaw),0,-cos(yaw)),across=new V().crossVectors(axis,back)
  const base=new T.Matrix4().makeBasis(axis,back,across).setPosition(wrist)
  palm(b,false)
  const p=new V()
  for(const batch of Object.values(b)){
    for(let i=0;i<batch.xyz.length;i+=3)p.fromArray(batch.xyz,i).applyMatrix4(base).toArray(batch.xyz,i)
    batch.digits=batch.xyz.length/3
  }
  // Bend the four proximal phalanges around the edge, then bring the
  // two opposing pads forward against the back of the print. The ring
  // and little finger rest more loosely and a little lower.
  const bends=[
    [[-.6,4.17,-2.21],[1.72,4.12,-1.42],[3.6,3.89,-.81]],
    [[.72,2.11,-2.73],[3.07,2.09,-1.77],[4.84,1.77,-.82]],
    [[1.29,.12,-3.18],[3.41,-.15,-2.37],[4.83,-.65,-1.37]],
    [[1.57,-2.46,-3.53],[3.05,-2.73,-2.96],[4.16,-3.23,-2.16]]
  ]
  for(let i=0;i<4;i++){
    const start=new V([9.14,9.24,8.81,8.23][i],[.12,.29,.22,-.09][i],[3.36,1.17,-1.02,-3.05][i]).applyMatrix4(base)
    const size=[1.03,1.06,1,.89][i]
    const path=new T.CatmullRomCurve3([start.clone().addScaledVector(axis,-2.15),start,...bends[i].map(a=>new V(...a))])
    const radii=[1.19,1.14,1.061,1,.97,1,.9,.83,.79,.8,.77,.64,.42,.04]
    const rows=[0,.127,.25,.34,.43,.5,.563,.663,.75,.807,.863,.937,.977,1].map((t,j)=>{
      const r=size*radii[j]
      return [...path.getPoint(t).toArray(),r,r*(j<3?1.32:1)]
    })
    digit(b,rows,[-.22,.97,.05],false,i,true)
  }
  for(const batch of Object.values(b))batch.thumb=batch.xyz.length/3
  // The thumb comes out of the thenar pad, bows toward the camera at
  // the knuckle, then flattens along the sheet. The nail faces us.
  digit(b,[
    [-4.42,-4.03,3.14,1.48,1.35],[-4.02,-3.02,3.54,1.9,1.68],
    [-3.31,-2.03,3.83,1.96,1.78],[-2.4,-.98,3.86,1.78,1.58],
    [-1.48,-.06,3.61,1.54,1.41],[-.68,.69,3.19,1.39,1.35],
    [.12,1.29,2.62,1.29,1.16],[.78,1.69,2.13,1.18,1.12],
    [1.46,2.04,1.76,1.18,1.11],[2.06,2.31,1.45,1.12,1.06],
    [2.62,2.53,1.19,1.07,.97],[3.15,2.72,.99,.93,.83],
    [3.63,2.86,.86,.59,.57],[3.94,2.94,.79,.047,.04]
  ],[.45,-.89,0],true,-1,true)
  const glove=new T.Group()
  glove.userData.wrist=wrist;glove.userData.axis=axis;glove.userData.back=back
  for(const [type,batch] of Object.entries(b)){
    const g=batch.bake(),pos=g.attributes.position
    g.userData.grip={digits:batch.digits,thumb:batch.thumb}
    // Compress the suede where it bears on the paper. The front and
    // back never exchange sides, even during the small thumb readjustment.
    const shift=pos.clone()
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),thumb=i>=batch.thumb
      const d=T.MathUtils.smoothstep(x,-.62,-.04)
      const limit=thumb?Math.max(.013,z):Math.min(-.013,z)
      const depth=lerp(z,limit,d)
      pos.setZ(i,depth)
      const bend=thumb?T.MathUtils.smoothstep(x,-2.2,3.64):0
      shift.setXYZ(i,x-.26*bend,y+.54*bend,depth+.17*bend)
    }
    g.computeVertexNormals()
    g.morphAttributes.position=[shift]
    const part=new T.Mesh(g,type==='textile'?mats.cloth:mats.plastic)
    glove.add(part)
  }
  return glove
}

function fist(b){
  const top=palm(b,true)
  // Retain the sewing boundaries for the separate ladder grip morph.
  for(const patch of Object.values(b))patch.digits=patch.xyz.length/3
  for(let i=0;i<4;i++){
    const x=[3.68,1.47,-.71,-2.77][i],r=[1.21,1.25,1.19,1.04][i],h=[-.18,.01,0,-.15][i]
    const pts=[
      [x-1.83,2.8+h,-1.65,1.23*r,1.36],[x-.64,3.08+h,-.29,1.16*r,1.55],
      [x,2.91+h,1.29,1.08*r,1.59],[x+.084,2.29+h,2.38,1.033*r,1.31],
      [x+.16,.89,2.93,.998*r,1.21],[x+.13,-.39,2.94,.989*r,1.13],
      [x+.11,-1.15,2.73,.91*r,1.07],[x,-2.04,2.18,.886*r,.93],
      [x-.02,-2.65,1.18,.85*r,.912],[x-.044,-2.78,.05,.812*r,.873],
      [x-.08,-2.53,-.98,.797*r,.82],[x-.11,-1.91,-1.81,.71*r,.732],
      [x-.18,-1.43,-2.18,.479*r,.445],[x-.23,-1.11,-2.27,.022,.024]
    ]
    digit(b,pts,[-1,0,0],false,i)
    stitch(b.textile,u=>top(5.98+.82*u,(-.912+.596*i)*(.92+.08*u),.012),4,.03)
  }
  for(const patch of Object.values(b))patch.thumb=patch.xyz.length/3
  digit(b,[
    [-5.23,-.14,-4.65,1.53,1.56],[-3.76,.03,-5.15,2.11,1.82],
    [-2.19,.16,-5.49,2.01,1.74],[-.58,.16,-5.17,1.71,1.56],[.73,-.03,-4.59,1.52,1.41],
    [2.07,-.22,-3.96,1.42,1.31],[2.49,-.36,-3.76,1.22,1.12],
    [3.14,-.48,-3.53,1.16,1.052],[3.61,-.54,-3.33,1.108,.973],[4.33,-.59,-2.98,1.084,.947],
    [5.21,-.65,-2.54,1.01,.904],[5.91,-.73,-2.22,.902,.764],[6.49,-.8,-2.01,.588,.45],
    [6.74,-.86,-1.88,.015,.015]
  ],[0,.903,-.32],true)
}

export function airHands(mats){
  const finish={
    textile:mats.cloth,
    rubber:new T.MeshPhongMaterial({vertexColors:true,specular:0x323746,shininess:29})
  }
  function pose(draw,amount){
    const groups={textile:new Batch(),rubber:new Batch()}
    draw(groups,amount)
    return groups
  }
  function build(name,draw,wrist,flex=false,also=null){
    const hand=new T.Group()
    hand.name=name;hand.userData.wrist=wrist.clone()
    const base=pose(draw,0),tight=flex?pose(draw,1):null,held=also&&pose(also)
    for(const [type,batch] of Object.entries(base)){
      const g=batch.bake()
      if(batch.digits)g.userData.grip={digits:batch.digits,thumb:batch.thumb}
      if(tight){
        const end=tight[type].bake()
        g.morphAttributes.position=[end.attributes.position]
        g.morphAttributes.normal=[end.attributes.normal]
        if(held){
          // Blend shape 1: gripping a sheet.
          const sheet=held[type].bake()
          g.morphAttributes.position.push(sheet.attributes.position)
          g.morphAttributes.normal.push(sheet.attributes.normal)
        }
      }
      const mesh=new T.Mesh(g,finish[type])
      hand.add(mesh)
    }
    return hand
  }
  const right=build('Riser glove',fist,rightWrist)
  const left=build('Support glove',openPalm,new V(),true,b=>openPalm(b,1,false,true))
  const guard=build('Knife support',(b,t)=>openPalm(b,t,true),new V(),true)
  guard.userData.knuckles=new V(8.855,.135,.115)
  return {right,left,guard,
    curl(t){for(const m of left.children)m.morphTargetInfluences[0]=clamp(t,0,1)}
  }
}
