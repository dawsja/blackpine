import {cushion} from './models/fittings.js'
import {masonry,finishId as mat} from './urban-batch.js'
import {rubble} from './urban-interiors.js'
import {settlementRoadOffset} from './urban-roads.js'

// Hand-picked curbside positions keep through traffic, gates and surviving
// cars clear. The fourth value chooses sedan, wagon or pickup.
const lots=[
  [[-132.44,-118,0,0,1],[-110,-148.44,3,2,1],[-127.56,-171,2,1,1],
    [-192,-143.56,1,1],[-140,-106.01,1,2],[-158,-187.97,3,0],[-90.03,-84,2,0],
    [-72,-143.56,1,1],[-172.98,-169,0,2],[-112,-106.02,1,0],[-132.46,-94,0,0]],
  [[152.56,-70,0,1,1],[171,-87.44,3,0,1],[153,-129,2,2],[110,-87.46,1,0],
    [171,-55.43,1,1],[136,-115.55,3,0],[190.57,-72,2,0]],
  [[155.56,192,2,2,1],[170,209.44,1,0,1],[160.44,166,0,0],[130.43,193,0,1],
    [185.43,219,2,2],[169,180.43,3,1],[143,231.57,1,0]],
  [[443.56,55,0,2,1],[460,74.44,1,0,1],[419.43,86,2,1],
    [459,42.57,3,2],[472.57,58,0,1],[432,101.43,1,0]]
]
const colors=[0x924036,0x798578,0xb3b4ac,0x667789,0x968675,0x4b5753,0x503e38]
const black=0x1b1a1b,trim=0x303130,steel=0x81847d,ash=0x3b3835,rust=0x704936
export function wrecks(site,index,grid){
  const {area,mat,dirt,worn,space,y,fires}=site
  const k=masonry()
  for(const [x,z,q,style,burned] of lots[index]){
    const road=settlementRoadOffset(x,z)
    k.place(x,z,q,road);dirt.place(x,z,q,road)
    site.glass?.place(x,z,q,road)
    const h=body(k,dirt,worn,style,burned,site.glass)
    const halfX=q%2?2.24:.963,halfZ=q%2?.963:2.24
    const wrecks=space.wrecks??=[]
    const shell={x,y,z,h,halfX,halfZ,r:Math.hypot(halfX,halfZ),noRoof:true,surface:'metal',
      wreckId:wrecks.length,yaw:q*Math.PI/2,yield:burned?2:style===2?5:4}
    wrecks.push(shell)
    space.add(shell)
    site.shade.rect((x,z)=>({x,z}),x,z,halfX*1.74,halfZ*1.74,.48,.78,road+.006)
    if(burned)fires.push({x:x+[0,1.56,0,-1.56][q],y:y+road+.83,z:z+[1.56,0,-1.56,0][q]})
    dirt.flat(0,.008,.23,3.37,5.81,63)
    dirt.flat(0,.011,2.29,2,2.25,burned?69:64)
    rubble(k,0,.007,2.93,worn,17)
    // A scuffed braking path and spilled contents on the driver's side.
    dirt.flat(.2,.008,-4.78,2.6,6.25,66)
    rubble(k,-1.62,.008,0,worn,7)
  }
  // Scatter broken asphalt, thin glass, fragments and dark rubber marks.
  for(const road of grid.segments){
    const {horizontal,start,end,offset,elevation}=road
    for(let j=start+8;j<end-3;j+=9+worn()*10){
      const x=horizontal?j:offset,z=horizontal?offset:j,q=horizontal?1:0
      k.place(x,z,q,elevation)
      dirt.place(x,z,q,elevation)
      const a=(worn()-.5)*2.7
      dirt.flat(a,.008,0,2+worn()*2,2.6+worn()*2,[62,67,75,75,63][Math.floor(worn()*5)])
      if(worn()<.77)rubble(k,a,.007,0,worn,9)
    }
  }
  const metal=k.finish(area,mat,'Abandoned vehicles and pavement fragments')
  metal.userData.shotSurface='metal'
}

function body(k,dirt,worn,style,burned,glass){
  const pickup=style===2,wagon=style===1
  const roof=pickup?1.68:wagon?1.54:1.39,bed=pickup?-.36:wagon?-1.76:-1.14
  const c=burned?ash:colors[Math.floor(worn()*colors.length)],rim=burned?0x4e423c:steel
  const crushed=.1+worn()*.21
  const panel=(a,b,c,d,color,material=30)=>k.panel(a,b,c,d,material,color,.71,1,.58,.31)
  const beam=(p,q,r,color)=>k.pipe(p,q,r,color,5)
  // Rockers, crumple zones and the body beneath the open greenhouse.
  k.box(0,.191,0,1.55,.36,4.08,trim)
  k.box(0,.441,-.06,1.688,.324,4.22,c,mat.rust)
  k.box(0,.751,-.27,1.64,.085,3.45,c)
  k.box(0,.81,.865,1.67,.108,.33,trim)
  k.box(0,.89,.9,1.52,.055,.19,black)
  k.box(0,.848,-1.513,1.58,.06,1.07,pickup?trim:c,6)
  if(!pickup&&!wagon)k.box(0,.882,-1.457,1.56,.071,1.14,c)
  if(pickup){
    for(let j=-4;j<=4;j++)k.box(j*.167,.898,-1.22,.069,.042,1.41,ash)
    k.box(0,.79,-2.061,1.65,.256,.12,c,6)
    k.box(0,.836,bed-.06,1.55,.372,.102,trim)
  }
  const front=.483,roofRear=bed+.157
  // Creased roof skin and rolled drip rails. Sink the driver's corner
  // on a burned shell, leaving the posts at their attachment points.
  k.grid(10,6,mat.rust,c,(u,v)=>{
    const x=u*2-1,t=v*2-1
    const dent=burned?.103*Math.exp(-((x+.26)**2+(t+.33)**2)*6):0
    return [x*.721,roof+.015-.081*x**6-.028*t**4-dent,front-v*(front-roofRear),1-dent*3]
  })
  k.panel([-.705,roof-.073,roofRear],[.705,roof-.073,roofRear],[.705,roof-.073,front],[-.705,roof-.073,front],mat.cloth,trim)

  for(const s of [-1,1]){
    const X=s*.877
    k.grid(6,6,mat.rust,c,(u,v)=>{
      const buckle=.071*Math.exp(-((u-.33)**2+(v-.65)**2)*17)
      const y=.287+.611*v,z=-1.142+u*1.979
      return [s*(.887+.043*Math.sin(v*2.86)-buckle),y,z,.63+.39*v-buckle*3]
    },s>0)
    k.box(X,.233,-.19,.102,.114,1.923,trim)
    k.box(X,.773,-.32,.087,.137,3.49,c,mat.rust)
    k.box(X,.829,-.344,.101,.019,3.391,rim)
    k.pipe([s*.918,.362,-.182],[s*.923,.832,-.18],.009,black,4)
    k.pipe([s*.918,.338,.797],[s*.928,.872,.945],.012,black,4)
    k.box(X,.861,-.28,.095,.068,2.67,trim)
    if(pickup)k.box(s*.807,.9,-1.22,.128,.147,1.69,c)
    for(const dz of [1.3,-1.398]){
      const axle=dz>0&&s<0&&burned?.235:.306
      const tx=s*.959,damaged=dz>0&&s<0
      k.grid(14,5,30,black,(u,v,i,j)=>{
        const a=u*Math.PI*2,r=[.306,.333,.337,.327,.292,.204][j]
        const tireY=Math.max(.012,axle+r*Math.cos(a))
        return [s*[.667,.737,.889,.943,.966,.974][j],tireY,dz+r*Math.sin(a),.76+.26*v]
      },s<0)
      k.pipe([tx,axle,dz],[tx+s*.02,axle,dz],.222,damaged?rust:rim,14)
      k.pipe([tx+s*.02,axle,dz],[tx+s*.034,axle,dz],.167,trim,12)
      for(let j=0;j<6;j++){
        const ang=j*Math.PI/3
        beam([tx+s*.035,axle,dz],[tx+s*.04,axle+.17*Math.sin(ang),dz+.17*Math.cos(ang)],.024,damaged?ash:rim)
      }
      k.pipe([tx+s*.04,axle,dz],[tx+s*.055,axle,dz],.067,rim,8)
      for(let j=0;j<7;j++){
        const a=j*Math.PI/7,b=(j+1)*Math.PI/7
        const point=ang=>[s*.908,.319+.37*Math.sin(ang),dz+.386*Math.cos(ang)]
        beam(point(a),point(b),.052,c)
      }
      k.box(X,.365,dz+Math.sign(dz)*.585,.078,.421,.478,c,mat.rust)
      for(let i=0;i<7;i++){
        const a=i*Math.PI/7,b=(i+1)*Math.PI/7
        const p=t=>[s*.911,.319+.361*Math.sin(t),dz+.382*Math.cos(t)]
        const q=t=>[s*.918,.815,dz+.382*Math.cos(t)]
        k.face([[...p(a),i/7,0],[...p(b),(i+1)/7,0],[...q(b),(i+1)/7,1],[...q(a),i/7,1]],mat.rust,c,s<0)
      }
    }
    // Irregular windscreen pillars, mirror stalks, side closures and seats.
    beam([X,.875,1.122],[s*.66,roof-.025,front],.062,c)
    beam([X,.909,bed-(wagon?.24:pickup?.05:.39)],[s*.663,roof-.061,roofRear],.083,c)
    beam([X,.885,-.19],[s*.685,roof-.061,-.176],.057,trim)
    beam([s*.704,roof-.074,front],[s*.704,roof-.064,roofRear],.041,rim)
    if(!pickup)beam([X,.886,-1.027],[s*.689,roof-.062,-.896],.044,trim)
    k.grid(10,4,mat.cloth,trim,(u,v)=>{
      const a=2*Math.PI*u
      return [s*.461+.28*Math.sin(a)*(.93+.07*Math.sin(v*Math.PI)),.786+.365*v,
        .058+.088*Math.cos(a)-v*.126,.68+.17*Math.cos(a*4)+v*.28]
    })
    cushion(k,s*.461,1.133,-.071,.291,.143,.155,black)
    if(!burned&&s>0)glass?.panel([X,.907,-.146],[X,.907,1.071],[s*.665,roof-.069,.455],[s*.665,roof-.075,-.148],mat.glass,0x84928d)
    k.box(s*.916,.621,-.162,.025,.247,.022,trim)
    k.box(s*.919,.697,-.058,.037,.036,.159,rim)
    if(!burned||s>0)k.box(s*.973,.877,.775,.213,.096,.137,c)
    const wall=(z1,z2,h1,h2,tx)=>dirt.panel([s*.928,h1,z1],[s*.928,h1,z2],[s*.928,h2,z2],[s*.928,h2,z1],tx,0xffffff)
    wall(-1.119,.957,.313,.825,74)
    wall(-.823,.68,.351,.805,burned?69:62)
    dirt.panel([X,.906,-.15],[X,.906,1.063],[s*.665,roof-.074,.448],[s*.665,roof-.074,-.148],70,0x8b8d89)
    k.box(s*.637,.573,-2.117,.392,.153,.077,trim)
    k.box(s*.616,.589,-2.163,.313,.119,.025,burned?ash:0x99261d)
    k.box(s*.514,.592,-2.181,.076,.049,.017,burned?trim:0xacada3)
    k.box(s*.728,.659,-2.181,.081,.037,.017,burned?trim:0xb87525)
    k.box(s*.657,.516,2.057,.392,.153,.134,s<0||burned?trim:0xb0ada0)
    k.box(s*.819,.503,2.076,.062,.12,.124,burned?ash:0x75411a)
    k.box(s*.582,.299,2.131,.404,.093,.124,black)
  }
  dirt.panel([-.831,.926,1.119],[.831,.926,1.119],[.655,roof-.059,.467],[-.655,roof-.059,.467],burned||worn()<.47?70:68,0xc7cccb)
  dirt.panel([-.822,.894,bed-.26],[.822,.894,bed-.26],[.661,roof-.084,roofRear],[-.661,roof-.084,roofRear],70,0xb2bdbe)
  if(!burned)glass?.panel([-.831,.926,1.119],[.831,.926,1.119],[.655,roof-.059,.467],[-.655,roof-.059,.467],mat.glass,0xa4b7b8)
  for(const s of [-1,1]){
    const x=.383*s
    beam([x-.237,.923,1.142],[x,.991,1.074],.014,rim)
    beam([x-.245,.974,1.092],[x+.23,1.019,1.043],.012,trim)
  }
  beam([.699,roof-.054,front],[-.698,roof-.054,front],.034,c)
  // Folded hood, offset bumper, split grille, plates and torn-off trim.
  const rows=[[1.052,.943],[1.466,.844+crushed*.77],[1.74,.826-crushed*.34],[2.105,.713]]
  for(let i=1;i<rows.length;i++){
    const [z0,y0]=rows[i-1],[z1,y1]=rows[i]
    const p=[-.858,y1,z1],r=[.854,y1+(i===2?crushed*.43:0),z1]
    const u=[.841,y0+(i===3?crushed*.43:0),z0],v=[-.855,y0,z0]
    const bend=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f)
    const tip=bend(p,r,.47),tail=bend(v,u,.47)
    tip[1]+=i===1?crushed*.614:i===2?-crushed*.27:.021
    tail[1]+=i===2?crushed*.614:i===3?-crushed*.27:0
    panel(p,tip,tail,v,burned?0x836047:c,mat.rust)
    panel(tip,r,u,tail,burned?0x62493c:c,mat.rust)
    dirt.panel(p,tip,tail,v,burned?69:67,0xffffff)
    dirt.panel(tip,r,u,tail,burned?69:67,0xffffff)
    for(const a of [-1,1])beam([a*.84,y1,z1],[a*.836,y0,z0],.048,c)
  }
  k.box(0,.304,2.069,.842,.354,.114,black)
  for(let l=0;l<4;l++)k.box(0,.455+l*.049,2.138,.79,.021,.043,l===1?trim:rim)
  beam([-.882,.224,2.18],[.891,.383,2.099],.103,rim)
  k.box(0,.241,-2.119,1.724,.179,.139,trim)
  k.box(0,.511,-2.148,.497,.206,.091,trim)
  k.box(0,.754,-2.146,1.57,.033,.087,rim)
  k.pipe([.524,.216,-2.068],[.524,.216,-2.216],.047,rim,7)
  k.pipe([.524,.216,-2.216],[.524,.216,-2.222],.036,black,7)
  dirt.panel([-.82,.425,-2.194],[.82,.425,-2.194],[.82,.779,-2.194],[-.82,.779,-2.194],74,0xffffff)
  for(const s of [-1,1]){
    const at=s<0?.535:.303
    k.box(-.031,at,2.204*s,.338,.129,.036,burned?ash:0xbfb8a8)
    k.panel([-.196*s,at+.008,s*2.224],[.134*s,at+.008,s*2.224],[.134*s,at+.119,s*2.224],[-.196*s,at+.119,s*2.224],mat.plate,burned?0x998777:0xfaf9ec)
  }
  return roof
}
