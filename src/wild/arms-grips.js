import * as T from 'three'

// The grip meshes live in the same centimetre frame as the gun. Each ring
// follows a joint, with the dorsum on the outside and flexion folds inside.
const V=T.Vector3
const {PI,sin,cos,pow,abs,max,min,exp}=Math
const {lerp,clamp,smoothstep}=T.MathUtils
const tau=2*PI,polar=(x,k)=>Math.sign(x)*pow(abs(x),k)
const olive=0x6c674b,field=0x7f795a,hide=0x49473a,
  suede=0x615b46,inside=0x343328,gusset=0x28271e,under=0x1c1d17,
  thread=0xa09a80,dust=0x8a8265
const tone=new T.Color()

// Consecutive panels share the same surface coordinates. Edge bindings
// and stitches follow its changing radius even over the knuckle creases.
class Glove{
  parts=new Map()
  patch(material,col,n,m,point,wrap=false,reverse=false){
    let b=this.parts.get(material)
    if(!b)this.parts.set(material,b={v:[],c:[],idx:[],uv:[]})
    const w=m+Number(!wrap),base=b.v.length/3
    for(let i=0;i<=n;i++){
      const u=i/n
      for(let j=0;j<w;j++){
        const v=j/m
        const {x,y,z}=point(u,v)
        tone.set(typeof col==='function'?col(u,v):col)
        const variation=1+.067*sin(1.54*x+.73*y-1.83*z)+.03*cos(8.6*x-2.75*y+3.81*z)
        b.v.push(x,y,z)
        b.c.push(tone.r*variation,tone.g*variation,tone.b*variation)
        b.uv.push((x+.59*z)*.1,(y-.82*z)*.1)
        if(i===n||j===m)continue
        const f=base+i*w+j,t=base+i*w+(j+1)%w
        if(reverse)b.idx.push(f,f+w,t,t,f+w,t+w)
        else b.idx.push(f,t,f+w,t,t+w,f+w)
      }
    }
  }
  finish(mats,name,wrist,offset=0){
    const group=new T.Group()
    group.name=name
    group.userData.wrist=new V(...wrist)
    group.userData.wrist.z-=offset
    for(const [key,b] of this.parts){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(b.v,3))
      g.setAttribute('color',new T.Float32BufferAttribute(b.c,3))
      g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2))
      g.setIndex(b.idx)
      g.translate(0,0,-offset)
      g.computeVertexNormals()
      const mesh=new T.Mesh(g,mats[key]||mats.cloth)
      mesh.name=name+' '+key
      group.add(mesh)
    }
    return group
  }
}

function cubic(rows,t){
  const last=rows.length-1
  const i=clamp(Math.floor(t),0,last-1),u=t-i
  const a=rows[max(i-1,0)],b=rows[i],c=rows[i+1],d=rows[min(last,i+2)]
  return b.map((q,k)=>q+.5*u*(c[k]-a[k]+u*((2*a[k]-5*q+4*c[k]-d[k])+u*(3*(q-c[k])+d[k]-a[k]))))
}

// Optional row values are the local width axis. This prevents a rotating
// knit seam when the finger curls tightly back towards the palm.
function skin(rows,axis,exponent,folds){
  const memo=new Map(),end=rows.length-1
  const surface=(u,a,lift=0)=>{
    let frame=memo.get(u)
    if(!frame){
      const t=clamp(u,0,1)*end
      const [x,y,z,w,h,...guide]=cubic(rows,t)
      const sweep=exponent<.9?1.245:.56
      const tangent=new V(...cubic(rows,min(t+sweep,end))).sub(new V(...cubic(rows,max(0,t-sweep)))).normalize()
      const across=new V(...(guide.length?guide:axis))
      const top=new V().crossVectors(across,tangent).normalize()
      across.crossVectors(tangent,top).normalize()
      frame={origin:new V(x,y,z),across,top,w,h}
      memo.set(u,frame)
    }
    const {origin,across,top,w,h}=frame
    const d=lift+(folds?folds(u,a):0)
    // Both ends weld at one pole, including the tiny fingertip cap and
    // the cut fabric at the bottom of each finger's buried root.
    const close=smoothstep(u,0,.038)*(1-smoothstep(u,.954,1))
    return origin.clone().addScaledVector(top,close*(h+d)*polar(cos(a),exponent)).addScaledVector(across,close*(w+d)*polar(sin(a),exponent))
  }
  return surface
}

function piping(k,col,path,r,n=24,m=5){
  const pts=Array.from({length:n+1},(_,i)=>path(i/n))
  const cross=[],out=[]
  const normal=new V(0,1,0)
  for(let i=0;i<=n;i++){
    const tangent=pts[min(n,i+1)].clone().sub(pts[max(i-1,0)]).normalize()
    if(abs(tangent.dot(normal))>.91)normal.set(0,0,1)
    const b=new V().crossVectors(tangent,normal).normalize()
    normal.crossVectors(b,tangent).normalize()
    out.push(normal.clone());cross.push(b)
  }
  k.patch('cloth',col,n,m,(u,v)=>{
    const i=Math.round(u*n)
    return pts[i].clone().addScaledVector(out[i],r*cos(v*tau)).addScaledVector(cross[i],r*sin(v*tau))
  },true)
}
function sew(k,path,n=18,size=.025,tint=thread){
  for(let j=0;j<n;j++)piping(k,tint,t=>path((j+.08+t*.74)/n),size,2,4)
}
const gaussian=(x,w)=>exp(-x*x/(w*w))
function palm(k,rows,mode){
  const f=skin(rows,null,.848,(u,a)=>{
    const crease=.034*sin(u*61+cos(a*4.8)*1.27)+.021*cos(u*48+a*2.2)
    // In the closed fist the four knuckles stand up in line with the fingers.
    const knuckle=mode==='knife'?-.3*gaussian(u-.7,.1)*cos(12.55*polar(sin(a),.848)):.24*gaussian(u-.742,.122)*cos(11.67*a)
    return (crease+knuckle)*sin(u*PI)*max(0,cos(a))
  })
  k.patch('cloth',(u,v)=>cos(v*tau)<-.16?inside:field,40,48,(u,v)=>f(u,v*tau),true)
  // On the fist this seam stops under the knuckle band, or its end sticks out.
  const last=mode==='knife'?.8:1
  for(const d of [-1,1]){
    const edge=(u,offset,h)=>f(.124+.714*u,d*(.887+.169*sin(PI*u)-.157*u+offset),h)
    k.patch('leather',hide,30,12,(u,v)=>edge(u,.92*v,.052),false,d<0)
    piping(k,gusset,u=>edge(u*last,.018,.057),.041,28)
    sew(k,u=>edge(u*last,.088,.084),18,.024,dust)
  }
  if(mode==='knife'){
    // A sewn stretch gusset, with separate pads that move with the palm.
    const pad=(u,v,h)=>f(.26+.344*u+.018*cos(v*PI),(.33+.38*sin(u*PI)**.5)*v,h)
    k.patch('leather',hide,20,32,(u,v)=>pad(u,2*v-1,.062))
    for(const d of [-1,1]){
      piping(k,gusset,u=>pad(u,d,.056),.064)
      sew(k,u=>pad(u,d*.87,.094),15,.023)
    }
    for(const d of [-1,0,1]){
      k.patch('rubber',under,8,20,(u,v)=>pad(.46+.197*d+.145*u,.65*(v*2-1),.093+.12*sin(PI*u)*sin(PI*v)))
    }
  }
  // Reinforcing band curves around the metacarpal heads, under the
  // finger roots. Modelled tiny pleats catch the sun from either side.
  const strip=(u,v,h)=>f(.59+.138*u+.032*cos(v*4.28),v*1.1,h)
  k.patch('leather',mode==='pistol'?hide:suede,6,36,(u,v)=>strip(u,v*2-1,.048))
  for(const side of [0,1]){
    piping(k,under,v=>strip(side,v*2-1,.043),.046,28)
    sew(k,v=>strip(side?.79:.21,v*2-1,.078),24,.021,dust)
  }
  for(const i of [-1,0,1]){
    const t=.187+i*.061
    piping(k,olive,u=>f(t+.042*sin(u*PI),u*1.94-.97,.023),.045)
  }
  return f
}

function digit(k,rows,axis,detail=0,thumb=false,cap=false){
  const folds=(u,a)=>{
    const joint=u+.016*cos(a*2+.4)+.009*sin(a*5)
    return (.038*sin(a*5+u*28)*sin(u*PI)**3-.09*gaussian(joint-.51,.016)
      -.056*gaussian(joint-.736,.015)+.045*gaussian(joint-.469,.027)
      +.041*gaussian(joint-.699,.021))*(.68+.32*cos(a))
  }
  const f=skin(rows,axis,.91,(u,a)=>{
    const tension=thumb?.046*gaussian(u-.33,.25)*(sin(u*124+sin(3*a)*4.1)+.73*cos(u*88+6.3*a)+.62*sin(45*u+5.2*a)):0
    return folds(u,a)+tension
  })
  const n=thumb?46:detail?32:22,m=thumb?30:detail?18:14
  k.patch('cloth',(u,v)=>{
    const side=cos(tau*v)
    // Where the end of the finger is in view, no lining shows at its tip. The
    // root of that thumb is as dark as the leather it comes out from under.
    if(cap&&u>.89)return thumb?suede:hide
    if(cap&&thumb&&side>.29)return hide
    return side<-.06?inside:side<.29?gusset:thumb?olive:field
  },n,m,(u,v)=>f(u,v*tau),true)
  if(!detail)return
  // Leather covers the tip and wraps round its flat contact pad. Its lip
  // curves around the nail and follows both sides of the finger.
  const edge=a=>(thumb?.81:.79)-.079*abs(sin(a))-.255*max(0,-cos(a))
  const tip=(u,a,h)=>f(lerp(edge(a),1,u),a,h*(1-smoothstep(u,.75,1)))
  k.patch('leather',thumb?suede:hide,12,m,(u,v)=>tip(u,tau*v,.056),true)
  piping(k,under,v=>tip(0,tau*v,.037),.035,28)
  sew(k,v=>tip(.073,tau*v,.069),thumb?18:13,.02,dust)
  for(const side of [-1,1]){
    const seam=(t,h=0,l=.0)=>f(lerp(.231,.757,t),side*(1.146+.117*sin(t*PI)+l),h)
    piping(k,gusset,t=>seam(t,.023),.041,19)
    if(detail>1)sew(k,t=>seam(t,.031,-.098),thumb?13:9,.019)
  }
  if(thumb){
    // Articulated webbing. Tension from the thumb creates a diagonal pull
    // from the metacarpal down towards the cuff.
    const seam=(u,v,h)=>f(.106+.54*u-.026*cos(2*v),v*(1.08-.17*u)+.083*sin(4*u),h)
    k.patch('leather',hide,39,22,(u,v)=>seam(u,v*2-1,.058))
    for(const d of [-1,1]){
      piping(k,gusset,u=>seam(u,d,.069),.044)
      sew(k,u=>seam(u,d*.91,.091),17,.025)
    }
    piping(k,under,u=>seam(1,u*2-1,.063),.042,16)
    sew(k,u=>seam(.963,u*2-1,.091),12,.023)
    // A second curved seam over the base of the thumb. The double row
    // disappears into the gusset at each end.
    for(let j=0;j<2;j++){
      const curve=u=>seam(.32-.12*cos(u*PI)+.041*j,u*2-1,.092)
      if(!j)piping(k,gusset,curve,.03,26)
      else sew(k,curve,14,.021,dust)
    }
    for(let i=0;i<3;i++){
      const u=.629+i*.035
      piping(k,olive,t=>f(u+.014*sin(t*PI),t*1.57-.78,.039),.045,14)
    }
  }
  return f
}

function webbing(k,rows){
  // Saddle of the glove between the thumb and the first knuckle. The
  // gusset stretches up the thenar pad and under the supporting fingers.
  const f=skin(rows,[0,1,0],.86,(u,a)=>sin(37*u-3.1*a)*.041*sin(u*PI)**2)
  k.patch('cloth',olive,32,22,(u,v)=>f(u,tau*v),true)
  const patch=(u,a,lift)=>f(.072+.837*u,.12+.35*sin(PI*u)+a,lift)
  k.patch('leather',suede,24,12,(u,v)=>patch(u,v-.5,.057))
  for(const s of [-1,1]){
    piping(k,under,u=>patch(u,.5*s,.051),.053,27)
    sew(k,u=>patch(u,.399*s,.09),22,.022)
  }
}
// Curl the support fingers under the wooden fore-end.
function support(mats,id){
  const k=new Glove()
  const wrist=[-7.88,-6.24,-5.37]
  // A continuous metacarpal pad rotates from the cuff onto the underside.
  // The width guide follows the fan from the little finger to the index.
  palm(k,[
    [-9.7,-6.98,-6.46,.52,.4,.53,0,-.85],
    [-8.8,-6.63,-5.97,2.65,2.09,.51,0,-.86],
    [-7.64,-6.17,-5.25,3.34,2.53,.55,.02,-.84],
    [-6.41,-5.66,-4.54,3.51,2.58,.57,.05,-.82],
    [-5.03,-5.12,-3.98,3.72,2.46,.64,.05,-.77],
    [-3.62,-4.79,-3.52,3.98,2.19,.74,.08,-.67],
    [-2.34,-4.61,-2.92,4.17,1.95,.88,.07,-.47],
    [-1.32,-4.52,-2.09,4.28,1.81,.95,.08,-.31],
    [-.59,-4.4,-1.25,4.27,1.59,.97,.1,-.2],
    [-.28,-4.23,-.45,4.13,1.36,.99,.12,-.08],
    [-.13,-4.12,.21,3.51,.87,1,.12,-.03],
    [-.04,-3.94,.62,2.59,.02,1,.12,0]
  ],'support')
  webbing(k,[
    [-7.35,-5.82,-5.27,.3,.35],
    [-6.08,-4.69,-4.69,1.92,2.12],
    [-4.72,-3.71,-4.43,2.27,2.09],
    [-3.15,-2.84,-4.13,2.45,1.87],
    [-1.65,-2.16,-3.89,2.39,1.65],
    [-.36,-1.98,-3.72,2.24,1.51],
    [1.02,-2.04,-3.66,1.91,1.36],
    [2.25,-2.68,-3.35,1.62,1.14],
    [3.08,-3.73,-2.68,.06,.06]
  ])
  for(let i=0;i<4;i++){
    const r=[1.045,1.085,1.025,.928][i]
    const a=[3.26,1.12,-1.03,-3.04][i]
    const tip=[.02,.78,.64,-.03][i]
    // The long and ring fingers climb highest on the far face. Relax the
    // index and little finger at the sides, and fan all four toward the heel.
    const local=[
      [-1.12,-4.6,-2.72,.67,.74],
      [-.58,-4.41,-2.04,.99,1.22],
      [-.16,-4.21,-1.23,1.06,1.31],
      [.21,-3.96,-.25,1.05,1.29],
      [.44,-3.76,.95,1.01,1.15],
      [.54,-3.43,2.01,.99,1.13],
      [.56,-2.73,2.84,1.03,1.14],
      [.32,-1.91,3.22,.99,1.08],
      [.06,-1.22,3.37,.95,1.03],
      [-.27,lerp(-1.13,tip,.41),3.38,.91,.99],
      [-.57,lerp(-1.13,tip,.77),3.29,.87,.91],
      [-.85,tip,3.14,.71,.77],
      [-1.1,tip+.23,3.02,.04,.07]
    ].map(([dx,y,z,w,h],j)=>[a+dx,y+(.14-.16*i)*(1-j/12),z+.028*i,w*r,h*r])
    digit(k,local,[1,0,0],1)
  }
  // A diagonal, articulated thumb rests along the contour of the wood.
  // The reinforced thenar panel blends into the web instead of bending
  // sharply back over it.
  digit(k,[
    [-7.86,-5.9,-5.41,.39,.35,-.62,.78,0],
    [-7.09,-5.09,-5.17,1.92,1.75,-.62,.78,.08],
    [-6.17,-4.25,-4.98,2.32,1.98,-.62,.78,.12],
    [-5.32,-3.39,-4.84,2.49,1.96,-.67,.74,.15],
    [-4.36,-2.43,-4.59,2.35,1.92,-.71,.69,.18],
    [-3.49,-1.51,-4.32,2.11,1.79,-.72,.69,.21],
    [-2.54,-.72,-4.08,1.82,1.68,-.61,.78,.23],
    [-1.59,-.12,-3.89,1.59,1.56,-.55,.84,.24],
    [-.52,.38,-3.69,1.39,1.37,-.38,.93,.24],
    [.49,.84,-3.48,1.28,1.29,-.37,.93,.28],
    [1.4,1.2,-3.23,1.3,1.22,-.31,.95,.31],
    [2.24,1.43,-3.09,1.23,1.18,-.2,.98,.34],
    [3.03,1.55,-2.98,1.19,1.09,-.06,.99,.36],
    [3.59,1.59,-2.87,1.02,1.03,.05,.99,.36],
    [4.06,1.54,-2.76,.68,.77,.1,.99,.38],
    [4.29,1.47,-2.71,.041,.062,.14,.99,.38]
  ],null,2,true)
  return k.finish(mats,id+' support',wrist,1)
}
function firingHand(mats,id){
  const k=new Glove(),pistol=id==='usp'
  const base=pistol?0:-2.21
  const center=y=>base+(pistol?.2:.27)*(y+8)
  const wrist=[base-6.88,-8.36,4.13]
  const rows=[
    [-8.34,-8.65,4.56,1.18,.81,.09,-1,-.12],
    [-7.43,-8.33,4.35,2.97,2.37,.13,-1,-.14],
    [-6.73,-8.13,4.02,3.6,2.57,.14,-1,-.11],
    [-5.31,-8.04,3.65,4.12,2.58,.07,-1,-.09],
    [-3.66,-8.03,3.35,4.63,2.36,-.06,-1,.01],
    [-2.16,-8.02,3.33,4.7,2.16,-.13,-1,.04],
    [-.68,-8.16,3.26,4.64,1.99,-.18,-1,.06],
    [.76,-8.38,3.08,4.58,1.72,-.21,-1,.081],
    [1.59,-8.61,2.9,4.41,1.54,-.24,-1,.11],
    [2.35,-8.82,2.54,3.8,1.21,-.22,-1,.09],
    [2.91,-8.94,2.06,3.16,.61,-.18,-1,.01],
    [3.24,-9.02,1.82,2.58,.04,-.18,-1,.01]
  ].map(([x,...v])=>[x+base,...v])
  palm(k,rows,'trigger')
  for(let i=0;i<3;i++){
    const y=-7.62-i*2.035,x=center(y)
    const near=pistol?2.4:2.21
    const scale=[1.045,1.028,.99][i]
    const rows=[
      [.27,.16,3.16,.64,.56],
      [1.52,.14,3.06,1.14,1.42],
      [2.68,.08,2.6,1.14,1.4],
      [3.19,.02,1.94,1.12,1.25],
      [3.36,.01,.91,1.08,1.19],
      [3.32,0,-.32,1.09,1.18],
      [3.08,-.04,-1.66,1.05,1.08],
      [2.65,-.07,-2.21,1,1.05],
      [1.65,-.11,-near,.98,1.07],
      [.66,-.21,-near-.08,.91,.95],
      [-.23,-.22,-near-.04,.98,.93],
      [-.99,-.21,-near,.89,.88],
      [-1.49,-.27,-near+.13,.63,.63],
      [-1.83,-.29,-near+.19,.03,.04]
    ].map(([a,dy,z,w,h],j)=>[x+a+(j>7?i*.11:0)-smoothstep(j,7,13)*.39,y+dy,z,w*scale,h*scale])
    digit(k,rows,[0,-1,0],2)
  }
  const guard=pistol?5.54:4.07
  const finger=[
    [base-.8,-5.81,3.53,.62,.65],
    [base+.59,-5.73,3.58,1.28,1.46],
    [base+1.94,-5.58,3.47,1.25,1.32],
    [base+3.27,-5.27,3.31,1.08,1.21],
    [guard-1.34,-5.07,2.86,1.02,1.13],
    [guard-.49,-4.87,2.31,1.01,1.12],
    [guard+.21,-4.76,1.46,1.06,1.13],
    [guard+.38,-4.72,.51,1.02,1],
    [guard+.16,-4.67,-.29,.97,.91],
    [guard-.29,-4.59,-.84,.87,.83],
    [guard-.81,-4.5,-1.18,.68,.69],
    [guard-1.23,-4.45,-1.29,.08,.08]
  ]
  const thumb=[
    [base-5.84,-7.19,3.59,.43,.47],
    [base-5.54,-5.87,3.09,1.94,2.11],
    [base-5.29,-5.21,1.96,2.05,1.89],
    [base-5.11,-4.61,.47,1.86,1.89],
    [base-4.55,-4.21,-1.26,1.64,1.65],
    [base-3.55,-4.12,-2.57,1.54,1.54],
    [base-2.24,-4.3,-3.21,1.42,1.36],
    [base-.83,-4.45,-3.33,1.34,1.3],
    [base+.34,-4.68,-3.28,1.27,1.24],
    [base+1.37,-4.91,-3.15,1.17,1.1],
    [base+2.44,-5.22,-2.94,1.11,1.06],
    [base+3.13,-5.46,-2.75,.91,.88],
    [base+3.57,-5.56,-2.67,.59,.61],
    [base+3.83,-5.62,-2.62,.04,.04]
  ]
  digit(k,thumb.map(([a,b,...r])=>[a,b-(pistol?.21:.17),...r]),[0,1,0],2,true)
  const hand=k.finish(mats,id+' trigger',wrist)
  // Build the entire index finger, including its stitched leather pad, in
  // three matching poses. Passing around the outside of the guard prevents
  // the finger from sweeping straight through it on the way to the trigger.
  function index(points){
    const f=new Glove()
    digit(f,points,[0,-1,0],1)
    return f.finish(mats,id+' index',wrist).children.slice()
  }
  const extended=[
    ...finger.slice(0,2),[base+1.89,-5.14,3.62],[base+3.03,-4.5,3.59],
    [base+4.18,-3.9,3.51],[base+5.21,-3.37,3.35],[base+6.04,-3.07,3.21],
    [base+6.81,-2.89,3.08],[base+7.51,-2.75,2.94],[base+8.16,-2.69,2.74],
    [base+8.64,-2.68,2.52],[base+8.96,-2.7,2.36]
  ]
  const middle=[
    ...finger.slice(0,4),[guard-1.23,-5.01,3.38],[guard-.31,-4.91,3.59],
    [guard+.65,-4.84,3.51],[guard+1.43,-4.78,3.17],[guard+1.86,-4.66,2.61],
    [guard+1.97,-4.52,1.94],[guard+1.83,-4.46,1.37],[guard+1.53,-4.39,1.04]
  ]
  const pose=rows=>index(rows.map(([x,y,z],i)=>[x,y,z,...finger[i].slice(3)]))
  const parts=pose(extended),bend=pose(middle),curl=index(finger)
  for(const [i,mesh] of parts.entries()){
    for(const key of ['position','normal']){
      mesh.geometry.morphAttributes[key]=[bend[i].geometry.attributes[key],curl[i].geometry.attributes[key]]
    }
    mesh.updateMorphTargets()
    hand.add(mesh)
  }
  hand.flex=t=>{
    const curled=smoothstep(t,.46,1)
    for(const part of parts){
      part.morphTargetInfluences[0]=smoothstep(t,0,.46)*(1-curled)
      part.morphTargetInfluences[1]=curled
    }
  }
  return hand
}

// The outer palm sits over the knuckles of the firing hand. The upper
// three digits turn together under the frame, with the pinkie below them.
function pistolSupport(mats){
  const k=new Glove(),wrist=[-3.81,-10.24,-6.52]
  palm(k,[
    [-5.26,-10.91,-7.61,.72,.76,-.27,1,.2],
    [-4.23,-10.41,-6.83,2.81,2.36,-.23,1,.2],
    [-3.42,-10.01,-6.24,3.19,2.56,-.26,1,.14],
    [-2.12,-9.61,-5.68,3.63,2.53,-.19,1,.09],
    [-.32,-9.37,-5.27,3.92,2.18,-.14,1,.03],
    [1.43,-9.48,-5.01,4.09,1.91,-.04,1,.01],
    [2.88,-9.87,-4.39,4.03,1.68,.21,1,.06],
    [3.69,-10.16,-3.71,3.97,1.58,.31,1,-.11],
    [4.44,-10.39,-2.94,3.8,1.39,.32,1,-.18],
    [4.65,-10.46,-2.42,3.49,1.13,.31,1,-.22],
    [4.76,-10.5,-1.98,3.08,.31,.31,1,-.22],
    [4.79,-10.55,-1.83,2.65,.06,.32,1,-.22]
  ],'pistol')
  for(let i=0;i<4;i++){
    const x=5.44-.54*i,y=-7.61-1.99*i,w=[1.01,1,.941,.81][i]
    const rows=[
      [-2.73,-.08,-4.58,.77,.69],[-1.42,.12,-3.59,1.11,1.34],[-.49,.08,-2.57,1.08,1.25],
      [-.04,.01,-1.46,1.04,1.21],[.09,0,-.22,1.06,1.14],[.1,-.08,.91,1.02,1.09],
      [-.13,-.16,2.21,1.02,1.08],[-.64,-.21,3.26,.94,1.01],[-1.42,-.16,4.11,.99,.95],
      [-2.26,-.13,4.58,.91,.88],[-2.99,-.17,4.73,.82,.79],[-3.57,-.21,4.8,.57,.61],[-3.91,-.23,4.81,.04,.04]
    ].map(([a,b,z,r,h],j)=>[x+a,y+b,z-(j>6?i*.16:0),r*w,h*w])
    digit(k,rows,[0,1,0],1)
  }
  digit(k,[
    [-3.86,-9.87,-6.36,.78,.62,-.91,.36,0],
    [-3.21,-8.57,-6.16,2,1.93,-.86,.51,.15],
    [-2.35,-7.31,-6.09,2.21,1.91,-.71,.73,.26],
    [-1.26,-6.27,-5.89,1.97,1.84,-.57,.89,.36],
    [.01,-5.58,-5.67,1.79,1.59,-.43,.9,.39],
    [1.16,-5.07,-5.26,1.51,1.47,-.37,.94,.42],
    [2.33,-4.53,-4.51,1.46,1.42,-.29,.97,.37],
    [3.31,-4.19,-3.67,1.39,1.32,-.19,.99,.36],
    [4.37,-3.97,-2.98,1.32,1.21,-.06,1,.32],
    [5.35,-3.82,-2.66,1.29,1.18,-.06,1,.36],
    [6.24,-3.78,-2.42,1.27,1.11,-.06,1,.42],
    [7.03,-3.77,-2.24,1.12,1.06,.06,1,.42],
    [7.69,-3.81,-2.12,1,.91,.08,1,.42],
    [8.11,-3.86,-2.02,.64,.69,.11,1,.47],
    [8.42,-3.93,-2.02,.04,.04,.13,1,.47]
  ],null,2,true)
  return k.finish(mats,'usp support',wrist,1.07)
}
function magazineHand(mats,id){
  const k=new Glove(),ak=id!=='usp'
  const half=ak?(id==='mp5'?2.32:3.51):2.58
  const shift=half-2.73
  const wrist=[-4.82,-1.34,-6.04]
  palm(k,[
    [-6.91,-2.02,-6.71,.47,.42,-.26,1,.14],
    [-5.36,-1.51,-6.35,2.98,2.36,-.22,1,.13],
    [-4.26,-1.16,-5.61,3.37,2.52,-.22,1,.08],
    [-3.18,-.77,-4.9,3.61,2.36,-.23,1,.05],
    [-1.48,-.33,-4.29,4.01,2.15,-.19,1,.03],
    [.26,0,-3.82,4.26,1.89,-.08,1,.02],
    [1.58+shift,.12,-3.53,4.31,1.69,.03,1,.03],
    [2.49+shift,.1,-3.09,4.19,1.44,.06,1,-.08],
    [3.12+shift,.05,-2.74,4.07,1.23,.08,1,-.09],
    [3.51+shift,0,-2.32,3.85,1.11,.09,1,-.13],
    [3.66+shift,0,-1.77,3.38,.66,.12,1,-.17],
    [3.81+shift,0,-1.52,3.11,.02,.12,1,-.18]
  ],'magazine')
  if(ak)webbing(k,[
    [-5,-1.15,-5.95,.19,.12],
    [-4.21,-.43,-5.36,1.61,1.72],
    [-3.53,.45,-4.93,2.13,1.84],
    [-2.76,1.08,-4.45,2.03,1.79],
    [-1.54,1.46,-4.15,1.88,1.64],
    [-.22,1.72,-3.87,1.8,1.44],
    [.82,1.92,-3.61,1.64,1.23],
    [1.79,2.18,-3.33,1.41,1.17],
    [2.67,2.47,-3.06,.04,.05]
  ])
  for(let i=0;i<4;i++){
    const x=half+1.01-(3-i)*.073,y=3.08-2.04*i,r=i===3?.88:1
    const path=[
      [-2.73,.09,-3.01,.64,.56],[-1.49,.03,-2.98,1.11,1.27],[-.43,0,-2.46,1.09,1.19],
      [.09,-.01,-1.63,1.02,1.11],[.12,-.04,-.56,1.01,1.19],[.05,-.09,.57,1.08,1.12],
      [-.07,-.14,1.52,1.02,1.14],[-.74,-.21,2.35,1.01,1.05],[-1.73,-.24,2.68,.97,1.06],
      [-2.85,-.28,2.74,1,.96],[-3.86,-.29,2.69,.93,.94],[-4.76,-.34,2.61,.88,.88],
      [-5.18,-.36,2.56,.61,.58],[-5.48,-.36,2.54,.07,.07]
    ].map(([dx,dy,z,w,h])=>[x+dx*r,y+dy,z,w*r,h*r])
    digit(k,path,[0,1,0],1)
  }
  digit(k,[
    [-4.51,-1.42,-5.41,.38,.42],[-4.51,-.37,-5.33,1.94,1.96],
    [-4.21,.79,-4.52,2.2,1.84],[-4.08,1.91,-3.59,1.84,1.73],
    [-4.06,2.71,-2.61,1.59,1.41],[-4.04,3.14,-1.51,1.48,1.34],
    [-4.07,3.44,-.33,1.42,1.31],[-4.02,3.46,.61,1.31,1.21],
    [-3.84,3.33,1.61,1.23,1.14],[-3.31,3.19,2.29,1.19,1.09],
    [-2.44,2.99,2.59,1.11,1.03],[-1.71,2.84,2.66,.91,.86],
    [-1.24,2.68,2.73,.62,.61],[-.93,2.54,2.74,.04,.04]
  ].map(([x,...rest])=>[x-shift,...rest]),[0,-1,0],2,true)
  return k.finish(mats,id+' reload',wrist)
}

// During the transfer the thumb's nail turns from one side of the prop to
// the other. The middle pose preserves the thickness of the pad as it rolls.
function openThumb(mats){
  const k=new Glove()
  digit(k,[
    [-8.1,-6.11,-6.08,.46,.43,-.89,.44,.29],
    [-7.8,-5.21,-5.9,1.72,1.66,-.85,.42,.47],
    [-7.34,-4.3,-5.58,2.26,1.89,-.88,.46,.43],
    [-6.91,-3.34,-5.27,2.18,1.87,-.82,.41,.51],
    [-6.46,-2.44,-5.01,1.94,1.82,-.77,.4,.58],
    [-6.02,-1.63,-4.86,1.68,1.6,-.67,.44,.67],
    [-5.41,-.82,-4.72,1.53,1.47,-.54,.4,.76],
    [-4.63,-.13,-4.51,1.32,1.24,-.47,.36,.85],
    [-3.89,.44,-4.18,1.23,1.21,-.45,.32,.89],
    [-3.22,.79,-3.83,1.24,1.17,-.47,.25,.93],
    [-2.45,1.04,-3.34,1.14,1.08,-.58,.17,.89],
    [-1.85,1.18,-2.87,.97,.91,-.68,.1,.8],
    [-1.51,1.21,-2.41,.66,.69,-.76,.03,.68],
    [-1.31,1.19,-2.09,.05,.08,-.8,0,.6]
  ],null,2,true)
  return k.finish(mats,'AK thumb',[0,0,0])
}

// A finger closed round the handle. Straight bones between rounded knuckles:
// joints are [x,y,z] from inside the palm to the tip, and the sixth and ninth
// rings land on the two finger joints, where the digit draws its creases.
const rings=[[0,0],[0,.45],[0,.86],[1,.14],[1,.44],[1,.73],[1,.97],[2,.27],[2,.6],[2,.94],[3,.27],[3,.56],[3,.86],[3,1]]
function closed(joints,sizes,round=.62,guides=null){
  const bones=joints.map(p=>new V(...p)),lengths=bones.slice(1).map((p,i)=>p.distanceTo(bones[i]))
  const along=s=>{
    let i=0
    while(i<lengths.length-1&&s>lengths[i])s-=lengths[i++]
    return new V().lerpVectors(bones[i],bones[i+1],s/lengths[i])
  }
  return rings.map(([i,t],j)=>{
    const s=lengths.slice(0,i).reduce((a,b)=>a+b,0)+lengths[i]*t,p=new V()
    // Average along the bones to round the bend. The ends stay where they are.
    const total=lengths.reduce((a,b)=>a+b,0),r=min(round,s,total-s)
    for(let q=-4;q<=4;q++)p.addScaledVector(along(clamp(s+r*q/4,0,total)),1/9)
    return [p.x,p.y,p.z,...sizes[j],...(guides?guides[j]:[])]
  })
}
// The knife has its own grasp rather than a bent trigger pose. A hammer grip:
// the handle lies across the palm, four fingers close over the far side and
// the thumb comes round below it to lock over the index finger.
export function knifeFist(mats){
  const k=new Glove(),wrist=[-1.32,6.94,3.26]
  palm(k,[
    [-1.63,8.0,3.44,.04,.04,-.95,-.29,0],
    [-1.49,7.52,3.36,2.6,2.1,-.95,-.29,0],
    [-1.17,6.46,3.2,3.05,2.28,-.95,-.29,.01],
    [-.8,5.31,3,3.42,2.4,-.95,-.28,.02],
    [-.39,4.07,2.86,3.78,2.3,-.96,-.26,.02],
    [.01,2.77,2.98,4.06,2.02,-.97,-.21,.02],
    [.43,1.47,3.24,4.2,1.74,-.99,-.14,.01],
    [.79,.33,3.3,4.22,1.6,-.99,-.09,0],
    [1.03,-.65,3.08,4.02,1.46,-1,-.07,0],
    [1.12,-1.4,2.48,3.35,1.2,-1,-.05,0],
    [1.12,-1.95,1.95,2.8,.8,-1,-.05,0],
    [1.12,-2.2,1.6,2.2,.05,-1,-.05,0]
  ],'knife')
  // The stretch between the thumb and the first knuckle closes over the handle.
  webbing(k,[
    [1.3,5.4,2.9,.3,.3],[2.3,4.25,2.35,1.6,1.2],[3,3.3,2,2.05,1.2],
    [3.6,2.4,2.15,1.85,1.1],[4,1.4,2.6,1.5,1],[4.2,.4,2.85,1.2,.95],[4.3,-.5,2.9,.06,.06]
  ].map(row=>[...row,-.45,-.08,.89]))
  const sizes=[[.5,.4],[.92,.85],[1.04,.98],[1.1,1.1],[1.06,1.1],[1.04,1.06],[1.03,1.06],
    [1,.96],[.97,.92],[.96,.92],[.94,.88],[.88,.82],[.64,.6],[.04,.04]]
  for(let i=0;i<4;i++){
    const x=4.3-2.13*i,r=[1.02,1.05,1.02,.93][i]
    digit(k,closed([
      [x-.55,1.25,2.9],[x,[-.95,-1.05,-.95,-.75][i],[3.18,3.22,3.16,3][i]],
      [x+.04,[-3.42,-3.56,-3.48,-3.24][i],[.42,.36,.4,.5][i]],
      [x+.02,[-1.86,-1.9,-1.86,-1.8][i],[-2.22,-2.24,-2.2,-2.1][i]],
      [x-.06,[.34,.5,.44,.2][i],[-2.72,-2.72,-2.68,-2.55][i]]
    ],sizes.map(([w,h])=>[w*r,h*r])),[-1,0,0],2,false,true)
  }
  digit(k,closed([
    [.1,6.7,2.8],[2.5,3.55,.6],[4.05,2.65,-2.4],[4.2,.9,-4],[4.15,-.5,-4.45]
  ],[[.5,.5],[1.95,1.85],[2.15,1.95],[1.95,1.75],[1.62,1.45],[1.42,1.28],[1.32,1.2],[1.25,1.12],[1.2,1.06],[1.16,1.02],[1.06,.94],[.94,.84],[.66,.6],[.04,.04]]
  ,.8,rings.map((_,j)=>{const t=smoothstep(j,1,6);return [lerp(.49,1,t),0,lerp(.72,.12,t)]})),null,2,true,true)
  return k.finish(mats,'Knife hand',wrist)
}

export function weaponGrips(mats,id){
  const grip={
    right:firingHand(mats,id),
    left:id==='usp'?pistolSupport(mats):support(mats,id),
    reloadSupport:magazineHand(mats,id)
  }
  // The support and magazine poses use identical stitching and joint rings.
  // Blend in wrist space while bringing the hand around. At the handoff the
  // geometry matches exactly, including the finger pads and cuff seams.
  if(id!=='usp'){
    const a=grip.left,b=grip.reloadSupport,thumb=openThumb(mats)
    const shift=a.userData.wrist.clone().sub(b.userData.wrist)
    for(const [i,mesh] of a.children.entries()){
      const dest=b.children[i].geometry.attributes
      const g=mesh.geometry,p=dest.position.clone()
      if(g.attributes.position.count!==p.count)throw Error('Mismatched support glove topology')
      p.applyMatrix4(new T.Matrix4().makeTranslation(shift.x,shift.y,shift.z))
      const opened=g.attributes.position.clone(),normal=g.attributes.normal.clone()
      // Both gloves finish with the same digit mesh. Apply its middle
      // pose as a correction to the straight interpolation at t = 0.5.
      const mid=thumb.children[i].geometry.attributes
      const start=opened.array.length-mid.position.array.length
      for(let j=0;j<mid.position.array.length;j++){
        const pos=start+j
        opened.array[pos]=mid.position.array[j]+.5*(opened.array[pos]-p.array[pos])
        normal.array[pos]=mid.normal.array[j]+.5*(normal.array[pos]-dest.normal.array[pos])
      }
      g.morphAttributes.position=[p,opened]
      g.morphAttributes.normal=[dest.normal,normal]
      g.morphAttributes.color=[dest.color,g.attributes.color]
      mesh.updateMorphTargets()
    }
  }
  return grip
}
