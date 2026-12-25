import * as T from 'three'
import {Factory,tag} from './arms-finish.js'
import {shell} from './mesh.js'
import {knifeFist} from './arms-grips.js'

const {sin,cos,PI}=Math
const rise=T.MathUtils.smoothstep
const guard=0x434441,steel=0x777b7a,phosphate=0x4f5354,black=0x1f2120
const green=0x434737,light=0x60644c

// Change bevel width and blade thickness together through the belly, clip
// and tip. A stepped channel along the flat catches a separate glint.
function edge(k){
  const stations=[
    // station, spine, cutting edge, grind line, web thickness, channel depth
    [6.29,1.72,-1.59,-1.54,.293,0],[7.21,1.72,-1.59,-1.54,.293,0],
    [7.31,1.72,-1.42,-1.32,.291,0],[7.53,1.72,-1.39,-1.24,.285,0],
    [7.78,1.72,-1.66,-.59,.281,0],[8.14,1.72,-1.7,-.18,.276,0],
    [9.32,1.72,-1.7,-.19,.272,0],[9.5,1.72,-1.7,-.19,.272,.046],
    [9.77,1.72,-1.7,-.19,.272,.086],[15.3,1.72,-1.7,-.19,.272,.086],
    [15.58,1.72,-1.7,-.19,.253,.04],[15.78,1.72,-1.7,-.19,.25,0],
    [16.88,1.72,-1.694,-.17,.241,0],[17.56,1.63,-1.67,-.16,.236,0],
    [18.56,1.41,-1.58,-.13,.217,0],[20.2,1.15,-1.377,-.04,.181,0],
    [22.07,1.01,-.937,.116,.137,0],[23.64,.963,-.28,.39,.082,0],
    [24.83,.973,.419,.724,.035,0],[25.39,.981,.978,.979,.001,0]
  ]
  const tones=[0x939896,0x54595a,0x343737,phosphate,0x797c7d,0x535855,0x757b7d,0xc9cbc7]
  function section([x,top,bottom,grind,d,w],s){
    const t=top-grind
    return [[top,0],[top-.071*t,d*.94],[grind+t*.852,d],
      [grind+t*.784,d-w],[grind+t*.172,d-w],[grind+t*.108,d],
      [grind,d],[bottom+(grind-bottom)*.086,d*.16],[bottom,0]].map(([y,z])=>[x,y,z*s])
  }
  for(const s of [-1,1]){
    const points=stations.map(v=>section(v,s))
    for(let j=0;j<tones.length;j++){
      const p=[]
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i]
        if(j===3&&a[0][0]===9.77)continue
        const quad=[a[j],b[j],b[j+1],a[j+1]]
        if(s===1)quad.reverse()
        for(const t of [0,1,2,2,3,0])p.push(...quad[t])
      }
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(p,3))
      g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(2*p.length/3),2))
      g.computeVertexNormals()
      k.add(g,tones[j],[0,0,0])
    }
  }
  // A true opening in the blade, with a narrow polished rim on each face.
  const plate=new T.Shape()
  plate.moveTo(9.76,.13);plate.lineTo(15.31,.13);plate.lineTo(15.31,1.319);plate.lineTo(9.76,1.319)
  const hole=new T.Path()
  hole.absellipse(13.17,.724,1.229,.383,0,2*PI,true)
  plate.holes.push(hole)
  const g=new T.ExtrudeGeometry(plate,{depth:.336,curveSegments:24,bevelThickness:.018,bevelSize:.024,bevelSegments:1})
  k.add(g,phosphate,[0,0,-.168])
  for(let j=0;j<15;j++){
    const x=8.06+j*.521
    k.plate(guard,.391,[[x,1.696],[x+.122,1.893],[x+.486,1.916],[x+.376,1.722]],0,.021)
    k.block(steel,x+.29,1.915,0,.29,.027,.402,.009)
  }
}

export function survivalKnife(mats,hands){
  const k=new Factory(mats)
  edge(k)
  const contour=(x,r,h,material='plastic',c=green)=>{
    shell(k,c,[[x-h,0,1.59*r,1.34*r],[x-h*.61,0,1.67*r,1.42*r],
      [x+h*.59,0,1.67*r,1.42*r],[x+h,0,1.59*r,1.34*r]],.84,material,24)
  }
  contour(.12,1,6.49,'rubber',green)
  for(let i=0;i<8;i++){
    const x=-5.54+1.51*i
    contour(x,1.073,.56,'plastic',i%3?green:light)
    for(const s of [-1,1])contour(x+s*.46,1.09,.046,'rubber',black)
  }
  contour(-6.29,1.12,.29,'metal',guard)
  contour(-6.71,.96,.19,'metal',steel)
  shell(k,black,[[-7.18,0,1.33,1.16],[-7.01,0,1.59,1.28],[-6.75,0,1.63,1.32]],.62,'metal',28)
  for(const s of [-1,1]){
    k.tube(black,-6.4,0,1.52*s,.323,.18,'x')
    k.tube(steel,-6.4,0,1.63*s,.22,.034,'x',6)
  }
  contour(5.72,1.121,.312,'metal',guard)
  shell(k,guard,[[5.96,0,1.82,1.51],[6.06,-.33,2.49,1.63],[6.45,-.29,2.66,1.67],[6.63,-.08,2.34,1.44]],.56,'metal',28)
  k.add(new T.TorusGeometry(.97,.193,12,48),guard,[6.29,2.88,0],[0,PI/2,0])
  k.add(new T.TorusGeometry(.973,.081,10,48),steel,[6.16,2.88,0],[0,PI/2,0])
  k.block(guard,6.355,-2.77,0,.72,1.21,2.09,.221,'metal',.179)
  for(let i=0;i<4;i++)k.block(black,6.117,-2.548-i*.184,0,.093,.072,1.84,.027)
  const main=k.bake()
  tag(main,'M9  08-47',8.04,.841,-.303,2.142,.422,'left','#e0e0cb')
  main.name='Field knife'
  const right=meleeFist(mats),left=hands.guard
  left.scale.setScalar(.01)
  return {main,length:25.39,right,left}
}

// The arms in view space, in metres, at rest: where the held thing is and how it
// is turned, the elbow behind it, and the wrist in the held thing's own frame.
// `back` is the axis through the back of the hand and `across` runs over the palm.
const V=T.Vector3,Q=T.Quaternion
const knifeArm={grip:.54,at:new V(.2054,-.1504,-.403),turn:turned(.3394,1.1251,2.8451,'YXZ'),elbow:new V(.174,-.362,-.138)}
const axeArm={grip:PI,at:new V(.195,-.173,-.446),turn:turned(1.40,.43,2.99,'YXZ'),elbow:new V()}
const guardArm={at:new V(-.245,-.18,-.427),turn:turned(.5,1.16,.6,'YZX'),elbow:new V(-.453,-.346,-.221),
  wrist:new V(),back:new V(0,1,0),across:new V(0,0,1)}
function turned(x,y,z,order){return new Q().setFromEuler(new T.Euler(x,y,z,order))}

// Hammer grip. The knuckles face the cutting edge and the thumb points
// up the haft. Find the elbow by extending the metacarpals back through
// the wrist. The same forearm then drives the glove and axe as a unit.
export function meleeFist(mats){
  const right=knifeFist(mats)
  right.rotation.x=knifeArm.grip
  right.userData.knuckles=new V(1.05,-1,3.05)
  for(const arm of [knifeArm,axeArm]){
    const q=turned(0,PI/2,0,'XYZ').multiply(turned(arm.grip,0,0,'XYZ'))
    arm.wrist=right.userData.wrist.clone().applyQuaternion(q).multiplyScalar(.01)
    arm.back=new V(0,0,1).applyQuaternion(q)
    arm.across=new V(1,0,0).applyQuaternion(q)
    if(arm===axeArm){
      const forearm=new V().subVectors(right.userData.knuckles,right.userData.wrist)
        .applyQuaternion(q).applyQuaternion(arm.turn).setLength(.274)
      arm.elbow.copy(arm.wrist).applyQuaternion(arm.turn).add(arm.at).sub(forearm)
    }
  }
  return right
}

// Everything the arms do is nine numbers on top of that rest: the elbow moved by
// x, y and z, the forearm swung about it round the same axes, its roll, and the
// wrist tipped sideways and bent. The hand hangs on the forearm, so a swing from
// the elbow or the shoulder can never put a kink in the wrist.
// Rows are a time and those nine. Smooth through the rows and never past them.
function track(rows){
  const slopes=rows.map((row,i)=>row.map((v,k)=>{
    if(!k||!i||i===rows.length-1)return 0
    const a=(v-rows[i-1][k])/(row[0]-rows[i-1][0]),b=(rows[i+1][k]-v)/(rows[i+1][0]-row[0])
    return a*b<=0?0:2*a*b/(a+b)
  }))
  return (t,out)=>{
    if(t<rows[0][0]||t>=rows.at(-1)[0])return
    let i=1
    while(rows[i][0]<t)i++
    const a=rows[i-1],b=rows[i],h=b[0]-a[0],u=(t-a[0])/h,v=u*u,w=v*u
    for(let k=1;k<10;k++)out[k-1]+=(2*w-3*v+1)*a[k]+(w-2*v+u)*h*slopes[i-1][k]+(3*v-2*w)*b[k]+(w-v)*h*slopes[i][k]
  }
}
const still=[0,0,0,0,0,0,0,0,0]
// Lead with the elbow, seat the edge at .265 seconds, then ease it out of
// the cut. The free hand moves out of the arc during the backswing.
const chop=track([
  [0,...still],
  [.14,.016,.013,.034,.258,-.056,-.113,.068,.011,-.025],
  [.201,-.012,.042,-.061,.135,.03,.067,.035,-.045,-.012],
  [.265,-.048,.088,-.178,-.194,.075,.151,.029,-.165,.024],
  [.318,-.048,.083,-.171,-.196,.076,.153,.03,-.164,.023],
  [.446,-.016,.015,-.039,-.105,.032,.076,.01,-.041,.022],
  [.57,.005,-.008,.014,.023,-.031,-.013,.023,.009,0],
  [.68,...still]
])
const clearAxe=track([
  [0,...still],[.18,-.06,-.087,.06,-.12,.1,-.12,-.12,.06,-.03],
  [.32,-.083,-.125,.084,-.19,.19,-.06,-.26,.1,-.06],[.68,...still]
])
// Cut in from the right, turn the edge over for the return, then drop
// the elbow behind a steep finishing cut. All three meet at .145 s.
const slashKnife=track([
  [0,...still],
  [.072,.027,.044,.026,.077,-.078,-.13,.18,.054,-.015],
  [.145,-.018,.047,-.088,.042,.107,.02,.095,-.07,-.045],
  [.212,-.073,.021,-.055,.019,.392,.178,-.17,-.121,.013],
  [.336,-.017,-.014,.013,-.06,.134,.045,-.088,-.04,.03],
  [.5,...still]
])
const backhand=track([
  [0,...still],
  [.077,-.123,.087,-.082,.025,.4,.175,-.36,.13,.03],
  [.145,-.032,.08,-.103,.011,.019,-.013,-.17,.018,.128],
  [.201,.031,.055,-.088,.056,-.281,-.225,.237,-.09,-.045],
  [.32,.009,.015,.014,.012,-.064,-.091,.13,-.021,-.02],
  [.49,...still]
])
const finishKnife=track([
  [0,...still],
  [.078,.009,.101,.01,.212,-.046,-.147,.344,-.067,-.024],
  [.145,-.034,.066,-.117,.028,.054,.103,.029,-.135,-.038],
  [.221,-.105,-.017,-.068,-.2,.075,.23,-.241,-.143,.046],
  [.344,-.053,-.018,.018,-.087,.025,.093,-.16,-.055,.036],
  [.51,...still]
])
// The axe head trails the fist a little longer. Keep the bite at .265 s
// on the return and the high chop, independent of frame rate and hitstop.
const backChop=track([
  [0,...still],
  [.154,-.086,.171,-.073,.099,.446,.581,-.33,-.048,-.069],
  [.207,-.096,.14,-.119,-.029,.341,.422,-.31,-.086,-.11],
  [.265,-.076,.09,-.163,-.183,.03,.15,-.225,-.144,-.1],
  [.347,.033,.078,-.072,-.196,-.235,-.247,.21,-.15,.016],
  [.49,.016,.029,.013,-.026,-.103,-.127,.09,-.041,.02],
  [.68,...still]
])
const finishAxe=track([
  [0,...still],
  [.156,.001,.089,.007,.282,-.02,.04,.11,.063,-.021],
  [.208,-.013,.128,-.092,.105,.033,.116,.15,-.026,-.033],
  [.265,-.054,.118,-.165,-.249,.1,.177,.18,-.143,.052],
  [.35,-.102,.048,-.134,-.33,.157,.284,.23,-.159,.095],
  [.483,-.067,.02,-.038,-.14,.087,.185,.14,-.07,.031],
  [.598,.002,-.006,.008,.016,-.005,.022,.01,.02,-.01],
  [.685,...still]
])
const knifeCuts=[slashKnife,backhand,finishKnife],axeCuts=[chop,backChop,finishAxe]
const slashGuard=track([
  [0,...still],[.07,-.055,-.035,.03,0,.1,.05,-.06,0,-.05],[.15,-.085,-.075,.06,-.06,.16,.08,-.1,0,-.08],
  [.29,-.05,-.045,.035,-.04,.09,.05,-.05,0,-.05],[.5,...still]
])
// Drawn back to the ribs while the point swings round, then driven at the middle.
// The arm is at full reach at .196 s.
const stabKnife=track([
  [0,...still],
  [.095,-.087,-.01,.033,.077,-.259,-.108,-.219,-.055,.009],
  [.196,-.159,.008,-.185,.174,-.287,-.137,-.212,-.056,.016],
  [.262,-.159,.002,-.173,.164,-.287,-.137,-.212,-.056,.016],
  [.46,-.05,.008,-.038,.029,-.074,-.05,-.032,-.051,-.011],
  [.72,...still]
])
const stabGuard=track([
  [0,...still],[.095,.015,.015,-.03,.05,-.08,-.03,.05,0,0],[.2,-.045,-.07,.09,-.08,.14,.07,-.1,0,-.08],[.3,-.04,-.06,.075,-.07,.12,.06,-.08,0,-.07],[.72,...still]
])

// The wind-up and release share the same grip. Open the shoulder first,
// then extend through the point of contact and let the weight carry on.
const coilKnife=[.046,.092,.043,.142,-.064,-.07,.235,-.04,-.034]
const coilAxe=[.027,.023,.049,.171,-.085,-.04,.13,.116,-.067]
const balance=[-.027,-.016,.051,.054,.105,-.06,-.08,.03,-.096]
const cleaveKnife=track([
  [0,...coilKnife],
  [.073,.052,.107,.022,.2,-.111,-.009,.48,.01,-.079],
  [.124,.014,.126,-.107,.181,.007,-.016,.32,-.055,-.096],
  [.18,-.035,.044,-.185,.032,.075,.035,.017,-.124,-.06],
  [.26,-.157,.034,-.16,-.215,.24,.24,-.12,-.133,.038],
  [.368,-.138,-.012,-.084,-.224,.25,.212,-.204,-.105,.05],
  [.555,-.015,-.014,.016,-.048,.082,.037,-.103,.055,.023],
  [.74,...still]
])
const cleaveAxe=track([
  [0,...coilAxe],
  [.115,.025,.079,.014,.34,-.14,-.06,.19,.082,-.076],
  [.208,-.004,.152,-.145,.157,-.004,.05,.143,-.052,-.07],
  [.29,-.092,.115,-.203,-.218,.04,.2,.076,-.195,.045],
  [.391,-.16,.065,-.156,-.373,.21,.352,.082,-.2,.06],
  [.507,-.147,.029,-.126,-.31,.197,.349,.088,-.186,.063],
  [.705,-.067,.032,-.024,-.112,.119,.176,-.055,-.01,.028],
  [.83,.004,-.009,.012,.018,-.021,-.012,-.03,.032,-.007],
  [.928,...still]
])
const clearHeavy=track([
  [0,...balance],[.18,-.063,-.046,.067,-.097,.175,-.08,-.21,.075,-.132],
  [.34,-.081,-.091,.089,-.122,.187,.031,-.26,.08,-.11],
  [.55,-.027,-.045,.046,-.05,.097,.09,-.09,.03,-.035],[.74,...still]
])

const braceKnife=[-.06,.065,-.028,.015,.33,-.175,.065,.06,-.07]
const braceAxe=[-.045,.168,-.055,.04,.32,.49,-.25,-.03,-.02]
const braceLeft=[.087,.054,-.012,.01,-.09,.09,.22,.03,-.072]
const deflectKnife=[.008,.098,-.056,.165,.132,-.29,.207,-.105,-.052]
const deflectAxe=[.01,.141,-.087,.138,.082,.128,.18,-.12,-.053]
const deflectLeft=[.014,.11,-.056,.113,.07,.12,.11,.02,-.059]
const shoveKnife=[-.034,.114,-.225,-.04,.37,-.122,.11,.03,.01]
const shoveAxe=[-.027,.155,-.247,.02,.417,.389,-.23,.028,.026]
const shoveLeft=[.124,.041,-.242,.052,-.06,.041,.19,.01,-.022]
const strike=[...still],support=[...still]
function blend(out,to,w){
  for(let i=0;i<9;i++)out[i]+=(to[i]-out[i])*w
}
function fight(knife,state,r,l){
  const {axe,time=0,fireAge=10,meleeCombo=0,charge=0,blockBlend=0,parryFlash=0,shoveAge=10}=state
  const coil=axe?coilAxe:coilKnife
  strike.fill(0);support.fill(0)
  if(state.secondary&&!axe){
    stabKnife(fireAge,strike);stabGuard(fireAge,support)
  }else if(state.heavySwing){
    if(axe)cleaveAxe(fireAge,strike)
    else cleaveKnife(fireAge,strike)
    clearHeavy(axe?fireAge*.79:fireAge,support)
  }else{
    const cuts=axe?axeCuts:knifeCuts
    cuts[meleeCombo](fireAge,strike)
    if(axe)clearAxe(fireAge,support)
    else slashGuard(fireAge,support)
  }
  // A short hold can still become a light strike. Carry the last drawn
  // pose into the first few frames of either swing to avoid a wrist pop.
  const wind=.76*rise(charge,0,.42)+.24*rise(charge,.29,1)
  if(wind){
    blend(strike,coil,wind);blend(support,balance,wind)
    const tremor=rise(charge,.78,1)
    strike[3]+=.006*tremor*sin(57*time)
    strike[6]+=.009*tremor*sin(71*time+.6)
    strike[1]+=.0016*tremor*sin(41*time)
    knife.wind=wind
  }else if(knife.wind){
    const ease=1-rise(fireAge,0,axe?.102:.062)
    if(ease){
      const weight=(knife.wind-(state.heavySwing?1:0))*ease
      for(let i=0;i<9;i++){strike[i]+=weight*coil[i];support[i]+=weight*balance[i]}
    }else knife.wind=0
  }
  // Parrying just as the guard starts to rise must still catch the blow.
  // Open both arms over 55 ms, then settle back into the player's guard.
  const snap=rise(parryFlash,0,.79)*(.28+.72*rise(1-parryFlash,0,.21))
  const push=rise(shoveAge,0,.11)*(1-rise(shoveAge,.141,.42))
  const guard=Math.max(blockBlend,rise(parryFlash,0,.68),push)
  if(guard>0){
    blend(strike,axe?braceAxe:braceKnife,guard);blend(support,braceLeft,guard)
    strike[1]+=.003*guard*sin(time*3.5)
    strike[6]+=.013*guard*sin(time*3.5+.6)
    support[1]+=.003*guard*sin(time*3.5-.4)
    if(snap){blend(strike,axe?deflectAxe:deflectKnife,snap);blend(support,deflectLeft,snap)}
    if(push){blend(strike,axe?shoveAxe:shoveKnife,push);blend(support,shoveLeft,push)}
  }
  for(let i=0;i<9;i++){r[i]+=strike[i];l[i]+=support[i]}
}

const runKnife=[-.023,-.029,.041,-.094,.016,-.233,.402,-.047,-.041]
const inspectKnife=[-.052,.088,.05,.1,.02,-.05,.1,-.06,-.03]
const inspectAxe=[.024,.17,-.04,.171,.49,.573,-.22,-.02,-.01]
// How far the knife has been rolled over in the fist, in half turns: once after
// a good look at the first side, then back and forth for as long as F is held.
const firstTurn=1.35,nextTurn=2.15,turnTime=.46
function rolled(age){
  const n=Math.floor((age-firstTurn)/nextTurn)
  if(n<0)return 0
  return n%2+rise(age-firstTurn-n*nextTurn,0,turnTime)
}
const elbow=new V(),wrist=new V(),bone=new V(),axis=new V(),side=new V(),swing=new Q(),bit=new Q()
const up=new V(0,1,0),back=new V(),palmBack=new V(0,0,1),knifeMove=[...still],guardMove=[...still]
function carry(held,arm,[x,y,z,rx,ry,rz,roll,tip,bend],width){
  wrist.copy(arm.wrist).applyQuaternion(arm.turn).add(arm.at)
  bone.subVectors(wrist,arm.elbow)
  const angle=Math.hypot(rx,ry,rz)
  if(angle)swing.setFromAxisAngle(axis.set(rx,ry,rz).divideScalar(angle),angle)
  else swing.identity()
  bone.applyQuaternion(swing)
  held.quaternion.setFromAxisAngle(axis.copy(bone).normalize(),roll).multiply(swing).multiply(arm.turn)
    .multiply(bit.setFromAxisAngle(arm.back,tip)).multiply(bit.setFromAxisAngle(arm.across,bend))
  elbow.set(arm.elbow.x+x,arm.elbow.y+y,arm.elbow.z+z)
  wrist.addVectors(elbow,bone)
  // A narrow view brings both arms in towards the middle.
  const inward=(width-1)*wrist.x
  elbow.x+=inward;wrist.x+=inward
  held.position.copy(arm.wrist).applyQuaternion(held.quaternion).negate().add(wrist)
}
// Turn the sleeve with the hand, so the strap stays on the back of the wrist.
function sleeve(arm,hand,back){
  hand.updateWorldMatrix(true,false)
  wrist.copy(hand.userData.wrist).applyMatrix4(hand.matrixWorld)
  bone.subVectors(elbow,wrist).normalize()
  axis.crossVectors(up,bone).normalize();side.crossVectors(bone,axis)
  back.transformDirection(hand.matrixWorld)
  arm.follow(hand,false,null,elbow,null,Math.atan2(-back.dot(axis),back.dot(side)))
}
export function moveKnife(knife,origin,state,motion,left,right){
  const {time=0,sprint=0,inspect=0,inspectAge=0}=state
  const {width,step,stride,dip,cabin,swayH,swayV,impact}=motion
  const r=knifeMove,l=guardMove,breath=sin(time*1.55),drift=sin(time*.83+.6)
  const f=rise(inspect,0,1),run=sprint*(1-f)
  // Elbows ride on the breath and the stride, and lag behind the view.
  const low=-.023*cabin-.065*impact-.36*dip*dip
  r[0]=.008*stride+.009*swayH+.04*dip
  r[1]=.0026*breath-.009*step-.008*swayV+low
  r[2]=.008*stride+.018*run*stride+.03*dip
  r[3]=.009*breath+.018*step+.02*swayV-.34*dip-.1*impact+.09*run*stride
  r[4]=.012*drift+.028*stride+.03*swayH
  r[5]=.006*drift-.02*stride+.04*cabin-.25*dip
  r[6]=.012*breath-.03*swayH
  r[7]=-.05*dip
  r[8]=.01*breath
  l[0]=.009*stride+.009*swayH-.03*dip-.02*run
  l[1]=.0026*sin(time*1.55-.5)+.009*step-.008*swayV+low-.055*f-.045*run
  l[2]=-.01*stride+.03*run*(1-.7*stride)
  l[3]=.01*breath+.014*step-.05*dip-.05*impact-.06*run*stride
  l[4]=.012*sin(time*.9)+.03*stride+.02*swayH
  l[5]=.01*drift+.12*dip
  l[6]=.02*sin(time*1.1)+.04*step
  l[7]=0
  l[8]=.012*breath-.06*run
  // A run carries the blade upright beside the shoulder. Looking it over brings
  // it up to the eye, where the flat rolls through the light.
  const pose=state.axe?inspectAxe:inspectKnife
  for(let i=0;i<9;i++)r[i]+=run*runKnife[i]+f*pose[i]
  if(f>0&&state.axe){
    // Bring the whole haft across the chest and rock the cheek in
    // the light. The heavier tool never spins inside the closed fist.
    const narrow=Math.max(0,.86-width)*f
    r[0]+=.27*narrow
    r[2]-=.35*narrow
    r[4]+=.079*f*sin(inspectAge*2.2-.6)
    r[6]+=.049*f*sin(inspectAge*2.2+.36)
    knife.main.rotation.x=0
  }else if(f>0){
    // The flat rolls through the light. A flick of the wrist helps the turn.
    const age=inspectAge,turn=rolled(age),flick=sin(PI*(turn%1))*f
    r[6]+=f*.36*sin(age*2.5-.5);r[8]+=f*.1*sin(age*2.5+.4);r[5]+=.03*f*sin(age*1.4);r[7]+=.04*f*sin(age*1.7)
    r[1]+=.014*flick;r[6]-=.3*flick;r[7]+=.12*flick
    knife.main.rotation.x=PI*turn*f
  }else knife.main.rotation.x=0
  if(state.skinning){
    // The free hand steadies the hide to the left of the cutting edge.
    // Pull each short cut from the elbow, keeping blade and grip together.
    const t=state.skinning.time,cut=t/.578*PI*2
    const weight=rise(t,.12,.48)*(1-rise(t,state.skinning.duration-.31,state.skinning.duration))
    const stroke=sin(cut),reach=weight*(.5+.5*cos(cut))
    r[0]-=.013*weight-.031*weight*stroke
    r[1]+=(.038+.021*stroke)*weight
    r[2]-=.082*weight+.039*reach
    r[3]-=.194*weight+.085*reach
    r[4]+=.15*weight
    r[6]+=.53*weight
    l[0]+=.019*weight;l[1]+=.045*weight;l[2]-=.168*weight
    l[3]-=.093*weight;l[6]+=.36*weight;l[8]-=.065*weight
  }else fight(knife,state,r,l)
  const arm=state.axe?axeArm:knifeArm
  knife.right.rotation.x=arm.grip
  carry(origin,arm,r,width)
  sleeve(right,knife.right,back.copy(palmBack))
  if(motion.torch)return support
  const g=knife.left,clench=.2+4*Math.max(0,-l[8]-.012)+.035*sin(time*1.9)
  carry(g,guardArm,l,width)
  for(const mesh of g.children)mesh.morphTargetInfluences[0]=clench
  sleeve(left,g,back.set(0,1,0))
}
