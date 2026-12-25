import * as T from 'three'
import {Factory,tags} from './arms-finish.js'
import {shell} from './mesh.js'

const ink=0x141518,carbon=0x202123,oxide=0x353739,steel=0x535658
const nylon=0x343536,matte=0x2c2d2f,white=0xe7e3cb
const p='plastic',m='metal'
const {PI,sin,cos}=Math
const both=[-1,1]
const loop=points=>points.map(([x,y])=>new T.Vector2(x,y))
function circle(x,y,r,n=22){return Array.from({length:n},(_,i)=>[x+r*cos(i*2*PI/n),y+r*sin(i*2*PI/n)])}
// Cut the guard and muzzle from the actual silhouettes. For the muzzle,
// coordinates are expressed as (lateral offset, height) looking along the barrel.
function cut(k,c,depth,shape,holes=[],offset=0,b=.05,mat=p,axial=false){
  const coords=pts=>loop(axial?pts.map(([z,y])=>[-z,y]):pts)
  const poly=new T.Shape(coords(shape))
  for(const h of holes)poly.holes.push(new T.Path(coords(h)))
  const g=new T.ExtrudeGeometry(poly,{depth,bevelEnabled:b>0,bevelSegments:2,bevelSize:b,bevelThickness:b})
  g.translate(0,0,-depth*.5)
  k.add(g,c,axial?[offset,0,0]:[0,0,offset],axial?[0,PI/2,0]:[0,0,0],mat)
}
function section(k,c,a,b,shape,bevel=.025,mat=m,holes=[]){
  cut(k,c,b-a,shape,holes,(a+b)*.5,bevel,mat,true)
}
function pivot(k,x,y,z,r,style='cap'){
  const s=Math.sign(z)
  k.tube(ink,x,y,z,r*1.14,.067,'x',22)
  k.tube(oxide,x,y,z+s*.044,r,.074,'x',24)
  k.tube(steel,x,y,z+s*.086,r*.84,.017,'x',22)
  if(style==='slit')k.block(ink,x,y,z+s*.102,1.52*r,.22*r,.03,.01,m,-.64)
  if(style==='socket')k.tube(ink,x,y,z+s*.101,r*.57,.03,'x',6)
}
function stipple(k,top,bottom,half,lean,z){
  // Moulded grip relief, batched with the rest of the frame.
  const verts=[],indices=[]
  for(const side of both){
    for(let j=0;j<49;j++)for(let i=0;i<17;i++){
      const y=top[0]+j*(bottom[0]-top[0])/48+.017*sin(i*37+j*11)
      const mid=top[1]+j*(bottom[1]-top[1])/48
      const x=mid+half*(i-8+.22*cos(j*19+i*21))/8
      const h=.013+.009*sin(j*7+i*13)
      if(Math.abs(x-mid)>half*.92&&(j<=2||j>=46))continue
      if(lean===0&&y<-10.76&&y>-12.01)continue
      const q=verts.length/3
      for(const [dx,dy,dz] of [[0,.071,0],[-.068,0,0],[0,-.071,0],[.068,0,0],[0,0,h]]){
        verts.push(x+dx,y+dy+lean*dx,(z+dz)*side)
      }
      for(let n=0;n<4;n++){
        const a=q+n,b=q+(n+1)%4
        indices.push(side===1?a:b,side===1?b:a,q+4)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(verts.length*2/3),2))
  g.setIndex(indices);g.computeVertexNormals()
  k.add(g,0x303133,[0,0,0],[0,0,0],p)
}
// Local coordinates in the centimetre-scale view model. The moving prop
// and the empty tunnel follow one centreline all the way to the mouth.
// Translating the magazine by (-.144*d, -d, 0) keeps those axes coincident.
const mouth=-13.65
const mid=y=>-1.06+.144*(y-mouth)
const ring=(y,rx,rz)=>[y,mid(y),rx,rz,.44]

// Follow a profile around the walls. The interior runs top to bottom, then
// out across the open butt rim. Only the end hidden inside the frame is capped.
function loft(k,color,profile,material,capStart=false,capEnd=false){
  const path=[],uv=[],idx=[],n=32
  for(const [i,[y,x,length,width,power=.55]] of profile.entries()){
    const curved=v=>Math.sign(v)*Math.pow(Math.abs(v),power)
    for(let j=0;j<n;j++){
      const a=j*PI*2/n
      path.push(x+curved(cos(a))*length,y,curved(sin(a))*width)
      uv.push(j/n,i/profile.length)
      const b=i*n+j,d=i*n+(j+1)%n
      if(i)idx.push(b-n,b,d,d,d-n,b-n)
    }
  }
  const end=(profile.length-1)*n
  for(let i=1;i<n-1;i++){
    if(capStart)idx.push(0,i,i+1)
    if(capEnd)idx.push(end,end+i+1,end+i)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(path,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx);g.computeVertexNormals()
  k.add(g,color,[0,0,0],[0,0,0],material)
}

function grip(k){
  const rim=ring(mouth,2.32,1.316)
  loft(k,ink,[
    ring(-3.63,2.038,1.104),ring(-13.26,2.038,1.104),
    ring(-13.415,2.064,1.127),ring(-13.583,2.186,1.233),rim
  ],p,true)
  loft(k,matte,[
    rim,[-13.65,-1.06,2.96,1.46],[-13.586,-1.06,3.06,1.51],
    [-12.66,-.91,2.87,1.52],[-11.18,-.58,2.74,1.61],[-8.47,-.12,2.66,1.62],
    [-6.41,.29,2.66,1.62],[-5.75,.15,2.51,1.61],[-4.79,.06,2.53,1.63],
    [-4.19,.09,2.92,1.56],[-3.29,.16,3.14,1.55]
  ],p)
}

function magazine(k){
  // A thin shoulder, rolled top edge and recessed dark insert keep the
  // detached game prop readable during the return sweep.
  loft(k,oxide,[
    ring(-13.82,1.81,.91),ring(-13.66,1.884,.942),ring(-5.53,1.884,.942),
    ring(-4.42,1.821,.893),ring(-4.06,1.674,.801),ring(-3.89,1.596,.763),
    ring(-3.85,1.55,.714),ring(-3.85,1.47,.628),ring(-4.15,1.46,.62)
  ],m)
  loft(k,carbon,[ring(-4.22,1.478,.626),ring(-4.099,1.467,.623)],p,false,true)
  for(const s of both){
    for(let i=0;i<8;i++){
      const y=-12.793+i*.974,x=mid(y)-.944
      k.tube(steel,x,y,s*.939,.161,.033,'x',14)
      k.tube(ink,x,y,s*.959,.128,.026,'x',14)
    }
    k.block(carbon,mid(-9.48)+.961,-9.48,s*.941,.218,7.41,.052,.017,m,-Math.atan(.144))
    k.block(steel,mid(-9.48)+1.094,-9.48,s*.941,.039,7.41,.044,.012,m,-Math.atan(.144))
  }
  // Only the floorplate projects outside the grip when fully seated.
  loft(k,carbon,[
    [-14.26,-1.12,3.204,1.764,.39],[-14.15,-1.12,3.298,1.775,.39],
    [-13.79,-1.09,3.192,1.693,.41],[-13.666,-1.061,3.075,1.587,.46]
  ],p,false,true)
  loft(k,ink,[
    [-14.517,-1.12,3.152,1.699,.39],[-14.45,-1.12,3.319,1.803,.39],
    [-14.231,-1.12,3.356,1.833,.39],[-14.154,-1.12,3.266,1.763,.39]
  ],p,true,true)
  k.block(matte,-1.12,-14.515,0,5.68,.128,2.80,.053,p)
  k.tube(ink,-1.12,-14.581,0,.31,.024,'y',20)
  k.tube(oxide,-1.12,-14.601,0,.22,.025,'y',20)
}

// Fixed muzzle hardware, hammer and exposed barrel hood stay on the frame.
// The machined outer slide carries both sights and travels independently.
function uspFrame(k){
  const rear=[[-4.47,-1.46],[5.92,-1.46],[6.53,-1.88],[6.54,-2.78],[5.87,-3.05],[3.59,-3.14],[3.16,-3.48],[2.99,-4.61],[3.15,-6.37],[-2.38,-5.47],[-2.57,-4.73],[-2.97,-4.23],[-3.57,-3.9],[-4.36,-3.72],[-4.91,-3.58],[-5.13,-3.20],[-5.12,-2.55]]
  // Continue the exterior cheeks under the controls without putting a
  // solid crossbar through the magazine's travel near the top of the grip.
  for(const side of both)cut(k,nylon,.178,rear,[],side*1.429,.094)
  cut(k,nylon,2.78,[...rear.slice(0,7),[3.16,-3.45],[-4.91,-3.45],[-5.13,-3.20],[-5.12,-2.55]],[],0,.091)
  grip(k)
  // Slightly proud textured grip inlays and checkerboard back strap.
  for(const side of both){
    k.plate(carbon,.047,[[-3.25,-12.99],[-1.94,-5.62],[-1.53,-4.43],[-1.11,-4.08],[1.29,-3.83],[1.82,-4.12],[2.01,-4.64],[1.92,-6.77],[1.13,-12.93],[.57,-13.12],[.16,-13.01],[-.35,-12.77],[-.92,-12.66],[-1.53,-12.77],[-2.03,-13.07],[-2.8,-13.22]],side*1.582,.044,'rubber')
    k.block(matte,-.51,-11.41,side*1.683,3.13,.98,.14,.054,p)
    k.plate(ink,.39,[[2.41,-5.69],[3.25,-5.54],[3.52,-5.87],[3.41,-6.48],[2.62,-6.85],[2.36,-6.59]],side*1.23,.075,p)
    for(let i=0;i<4;i++)k.block(oxide,2.95,-5.88-.16*i,side*1.714,.72,.069,.055,.022,p,.31)
    pivot(k,2.26,-5.46,side*1.46,.143,'socket')
    pivot(k,-3.51,-13.17,side*1.40,.156)
  }
  stipple(k,[-4.81,.244],[-12.56,-.951],1.446,0,1.649)
  for(let j=0;j<24;j++){
    const y=-6.49-j*.253
    k.block(carbon,-2.364-j*.059,y,0,.215,.121,1.61,.044,p,-.2)
    k.block(carbon,2.941-j*.043,y,0,.169,.127,1.81,.048,p,-.19)
  }
  for(let j=0;j<7;j++)k.block(carbon,2.473,-9.65,-.69+j*.23,.125,5.26,.108,.031,p,-.176)
  // Frame dust cover with undercut side channels, rounded centre and exposed guide recess.
  section(k,matte,5.86,15.48,[[-1.46,-1.41],[-1.46,-1.95],[-1.17,-1.95],[-1.17,-2.36],[-1.49,-2.36],[-1.49,-2.93],[-1.26,-3.14],[1.26,-3.14],[1.49,-2.93],[1.49,-2.36],[1.17,-2.36],[1.17,-1.95],[1.46,-1.95],[1.46,-1.41]],.054,p)
  for(const s of both){
    k.block(ink,10.38,-2.158,s*1.23,7.25,.32,.06,.021,p)
    k.block(nylon,6.46,-2.11,s*1.35,.81,.84,.31,.058,p)
    k.block(nylon,14.78,-2.12,s*1.36,1.43,.79,.29,.065,p)
  }
  k.tube(ink,15.534,-2.14,0,.631,.07)
  k.tube(oxide,15.588,-2.14,0,.417,.095)
  k.tube(carbon,15.65,-2.14,0,.317,.04)
  k.block(ink,5.69,-1.42,0,19.15,.1,2.85,.025)
  shell(k,matte,[[-5.34,-2.927,.226,1.27],[-5.08,-2.902,.61,1.52],[-4.31,-2.87,.741,1.663],[-3.7,-2.84,.827,1.592]],.51,p)
  k.tube(oxide,9.54,.094,0,.886,12.86,'s',36)
  k.tube(steel,15.96,.094,0,.885,.23,'s',36,.825)
  k.tube(carbon,16.085,.094,0,.68,.065,'s',36,.62)
  k.tube(ink,16.134,.094,0,.57,.046,'s',32)
  // No solid block in the negative space of the trigger guard.
  cut(k,matte,1.37,[[2.66,-3.15],[2.98,-5.86],[3.53,-6.25],[4.59,-6.48],[7.96,-6.47],[8.41,-6.22],[8.72,-5.64],[9.47,-3.47],[9.95,-3.06],[10.3,-2.8],[2.57,-2.75]],
    [[[3.13,-3.31],[3.46,-5.65],[3.75,-5.9],[4.68,-6.08],[7.66,-6.06],[8.09,-5.77],[8.51,-3.74],[8.31,-3.4],[7.93,-3.24],[3.41,-3.22]]],0,.073)
  for(let j=0;j<9;j++)k.block(carbon,8.53+.088*j,-5.91+j*.248,0,.169,.109,1.47,.045,p,-.28)
  k.plate(ink,.60,[[4.44,-3.11],[4.3,-3.56],[4.24,-4.02],[4.29,-4.59],[4.52,-5.05],[4.91,-5.51],[5.48,-5.83],[5.77,-5.88],[5.29,-5.45],[4.97,-5.09],[4.77,-4.61],[4.78,-4.22],[4.96,-3.68],[5.41,-3.11]],0,.073)
  // Slide catch and the triangular safety paddle use different heights and finishes.
  k.plate(ink,.19,[[.08,-1.63],[5.38,-1.63],[5.64,-1.92],[5.61,-2.48],[5.34,-2.79],[3.14,-2.71],[2.13,-2.51],[.17,-2.44]],-1.662,.082)
  k.plate(oxide,.19,[[.18,-1.76],[5.21,-1.76],[5.45,-2.1],[5.27,-2.5],[3.61,-2.42],[2.61,-2.29],[.21,-2.34]],-1.83,.074)
  k.block(steel,1.11,-1.92,-2.03,1.89,.27,.49,.062,m,.057)
  for(let i=0;i<4;i++)k.block(oxide,1.13,-1.743,-2.23+i*.105,1.77,.066,.047,.016)
  pivot(k,4.99,-2.136,-1.997,.31)
  pivot(k,4.99,-2.136,1.643,.303)
  pivot(k,-2.20,-1.98,-1.67,.746)
  k.plate(carbon,.29,[[-1.32,-1.55],[-1.81,-1.33],[-2.32,-1.36],[-3.4,-1.68],[-4.05,-1.99],[-4.24,-2.43],[-4.12,-2.79],[-3.52,-2.68],[-2.09,-2.4],[-1.48,-2.13],[-1.21,-1.87]],-1.889,.072)
  shell(k,oxide,[[-4.14,-2.39,.19,.064,-2.03],[-3.83,-2.38,.34,.201,-2.15],[-3.31,-2.21,.38,.28,-2.24],[-2.62,-1.95,.35,.23,-2.19],[-1.72,-1.71,.24,.11,-2.06],[-1.31,-1.68,.08,.064,-2]],.72,p)
  k.block(white,-4.344,-2.2,-1.653,.378,.092,.04,.017)
  // Hammer spur with a relieved back, satin cheeks and cross-cut serrations.
  cut(k,carbon,.482,[[-5.12,-2.21],[-4.91,-1.82],[-4.09,-1.39],[-3.52,-1.41],[-3.78,-2.27]],[],0,.064)
  k.plate(oxide,.86,[[-3.68,-2.12],[-4.26,-1.79],[-4.61,-.76],[-5.24,-.23],[-5.51,.54],[-5.33,.91],[-5.04,1.02],[-4.53,.87],[-4.19,.52],[-3.46,-.08]],0,.098)
  k.plate(matte,1.12,[[-5.38,.36],[-5.38,.78],[-5.19,.95],[-4.81,.89],[-4.31,.51],[-4.3,.17],[-4.59,-.11],[-5.19,-.09]],0,.047)
  for(let i=0;i<9;i++){
    const a=i*.183-.4
    k.block(0x47494a,-4.94-.565*cos(a),.486+.584*sin(a),0,.102,.075,1.224,.013,m,-a)
  }
  for(const s of both)k.tube(ink,-4.42,-.45,.519*s,.205,.05,'x')
}
function uspSlide(k){
  const face=[[-1.21,-1.314],[-1.29,-1.21],[-1.29,-.939],[-1.562,-.681],[-1.562,.827],[-1.086,1.58],[1.086,1.58],[1.562,.827],[1.562,-.681],[1.29,-.939],[1.29,-1.21],[1.21,-1.314]]
  const port=[...face.slice(0,6),[-.64,1.58],[-.64,-.11],[1.56,-.11],...face.slice(8)]
  section(k,oxide,-4.06,3.99,face,.045)
  section(k,oxide,4.01,8.42,port,.024)
  section(k,oxide,8.44,15.53,face,.039)
  k.block(oxide,5.74,.08,-1.601,19.42,1.47,.023,.007)
  section(k,oxide,15.56,15.81,face.map(([z,y])=>[z*.96,y*.97]),.045,m,[circle(0,.094,.97,36)])
  // The slide's rear face is exposed throughout normal play.
  section(k,carbon,-4.136,-4.11,face.map(([z,y])=>[z*.923,y*.927]),.011)
  k.tube(ink,-4.16,.24,0,.568,.055)
  k.tube(steel,-4.198,.24,0,.442,.036)
  k.tube(matte,-4.222,.24,0,.318,.028)
  for(const s of both){
    k.block(ink,-4.178,-.849,s*.833,.114,.745,.488,.044)
    k.block(steel,-4.219,-.883,s*.827,.053,.424,.251,.014)
    k.block(steel,-4.153,.52,s*1.107,.03,.684,.047,.01)
    for(let j=0;j<9;j++){
      const x=-3.72+j*.446
      k.plate(ink,.036,[[x,-.627],[x+.189,-.627],[x+.478,.813],[x+.284,.813]],1.607*s,.014)
      k.block(steel,x+.171,.092,s*1.631,.043,1.487,.018,.005,m,-.196)
    }
  }
  k.block(ink,2.064,.486,1.608,3.98,.541,.056,.021)
  k.block(0x3d3934,2.062,.49,1.66,3.78,.406,.071,.031)
  k.block(oxide,3.86,.491,1.73,.261,.492,.14,.037)
  k.tube(ink,2.67,1.632,0,.131,.02,'y')
  k.tube(steel,2.67,1.647,0,.082,.019,'y')
  // Sculpted rear notch, slanted sight shoulders and recessed paint dots.
  k.block(ink,-2.518,1.649,0,2.19,.168,2.31,.042)
  k.block(oxide,-2.549,1.75,0,1.87,.207,2.07,.039)
  section(k,matte,-3.528,-2.619,[[-1.075,1.79],[-.937,2.57],[-.849,2.652],[-.264,2.652],[-.264,2.031],[.264,2.031],[.264,2.652],[.849,2.652],[.937,2.57],[1.075,1.79]],.027)
  for(const s of both){
    k.plate(carbon,.601,[[-2.68,2.61],[-2.47,2.53],[-1.77,1.83],[-2.68,1.83]],s*.59,.048)
    k.tube(ink,-3.569,2.31,s*.644,.203,.055)
    k.tube(white,-3.602,2.31,s*.644,.133,.027,'s',22,.133,'glow')
    for(let i=0;i<8;i++)k.block(ink,-3.568,1.91+i*.089,s*.629,.025,.024,.622,.004)
  }
  k.block(matte,14.43,1.648,0,1.54,.143,2.146,.032)
  k.plate(ink,.354,[[13.87,1.699],[13.937,2.497],[14.82,2.497],[14.89,2.37],[14.949,1.92],[15.17,1.699]],0,.041)
  k.tube(oxide,13.875,2.31,0,.171,.065)
  k.tube(white,13.83,2.31,0,.137,.034,'s',22,.137,'glow')
}
export function usp(mats){
  const k=new Factory(mats)
  uspFrame(k)
  section(k,carbon,4.09,8.384,[[-.63,-.17],[-.62,1.56],[1.067,1.56],[1.485,.829],[1.485,-.171]],.026)
  const main=k.bake()
  tags(main,[
    ['USP',-.51,-11.41,-1.766,2.22,.81,'left','#666764'],
    ['S',-3.928,-1.975,-2.298,.33,.345,'left','#f8ead8'],
    ['F',-3.99,-2.483,-2.345,.33,.345,'left','#d13a2c'],
    ['Heckler & Koch GmbH',.93,-2.098,1.632,4.67,.39,'right','#7c7c78'],
    ['Made in Germany',.93,-2.596,1.632,4.02,.32,'right','#747571'],
    ['.45 Auto    DE',6.247,.53,1.526,3.569,.49,'right','#bebdb7'],
    ['25-135906',6.249,.081,1.526,3.16,.383,'right','#aaa59a']
  ])
  magazine(k)
  const mag=k.bake()
  uspSlide(k)
  const bolt=k.bake()
  tags(bolt,[
    ['USP',12.264,.16,-1.62,2.03,.756,'left','#929590'],
    ['.45 Auto',6.27,.16,-1.62,2.683,.61,'left','#989994'],
    ['25-135906   DE',6.321,-1.077,-1.349,4.133,.384,'left','#b1b0a8'],
    ['HK',14.478,.16,-1.62,1.12,.73,'left','#aaa9a2']
  ])
  main.add(mag,bolt)
  return {main,mag,bolt,eye:2.31,length:16.16,grip:0,slot:0}
}
