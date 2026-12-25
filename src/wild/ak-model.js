import * as T from 'three'
import {Factory,tags} from './arms-finish.js'
import {canvas,shell} from './mesh.js'

const ink=0x141518,black=0x212326,oxide=0x353637,iron=0x45494c
const maple=0xb46531,walnut=0xa9582a,reddish=0x944b25
const {sin,cos,PI}=Math
const sides=[-1,1]

// Original game mesh. Smooth early cover, recessed receiver cheeks and
// oil-finished furniture, informed by the Type 3 museum photographs.
// The moving magazine and carrier use the same origin as the main assembly.
function pin(k,x,y,z,r,slotted=false){
  const s=Math.sign(z)
  k.tube(ink,x,y,z,r+.046,.074,'x',24)
  k.tube(iron,x,y,z+s*.048,r,.06,'x',24,r-.034)
  if(slotted)k.block(ink,x,y,z+s*.083,r*1.7,.045,.018,.006,'metal',-.52)
  else k.tube(oxide,x,y,z+s*.081,r*.48,.012,'x',20)
}

// A stamped cross profile, seen end-on in the first-person camera.
function profile(k,color,x,depth,points,b=.025){
  const path=new T.Shape(points.map(([u,v])=>new T.Vector2(u,v)))
  const g=new T.ExtrudeGeometry(path,{depth,bevelEnabled:b>0,bevelThickness:b,bevelSize:b,bevelSegments:2})
  k.add(g,color,[x+depth*.5,0,0],[0,-PI/2,0])
}

// A compound curve on the charging handle blends the root into the scoop.
// Each section varies in width and height around a gently swept centre.
function carrier(k){
  k.plate(oxide,.243,[[4.693,1.349],[4.929,1.788],[6.184,2.297],[9.555,2.523],[11.594,2.293],[11.618,1.284]],2.14,.084)
  const rows=[
    [1.973,10.195,1.809,1.033,.575],[2.258,10.19,1.821,1.003,.566],
    [2.564,10.164,1.812,.845,.508],[2.982,10.139,1.824,.659,.432],
    [3.38,10.149,1.875,.554,.397],[3.786,10.177,1.953,.511,.429],
    [4.185,10.227,2.036,.483,.531],[4.464,10.328,2.171,.461,.643],
    [4.719,10.528,2.332,.413,.703],[4.918,10.727,2.504,.351,.667],
    [5.011,10.851,2.602,.277,.554],[5.079,10.929,2.651,.102,.361],
    [5.09,10.957,2.674,.021,.053]
  ]
  const p=[],index=[],uv=[]
  for(let j=0;j<rows.length;j++){
    const [z,x,y,r,h]=rows[j]
    for(let i=0;i<28;i++){
      const a=i*PI/14,c=cos(a),s=sin(a)
      p.push(x+r*c+s*h*.115,y+h*s,z-.056*s)
      uv.push(i/28,j/rows.length)
      const b=j*28+i,n=j*28+(i+1)%28
      if(j)index.push(b-28,n-28,b,b,n-28,n)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(index);g.computeVertexNormals()
  k.add(g,0x666868,[0,0,0])
}

function sightLeaf(k){
  // Tapered side rails, spring gap and round hinge heads.
  k.plate(oxide,3.37,[[11.53,1.17],[11.53,2.95],[12.68,3.29],[14.87,3.26],[16.12,2.86],[18.49,2.7],[18.44,1.14]],0,.086)
  k.plate(black,2.08,[[11.68,3],[13.05,3.41],[16.29,3.59],[17.36,3.12],[14.08,2.86]],0,.052)
  for(const s of sides){
    k.plate(iron,.471,[[11.67,2.19],[11.67,3.11],[12.31,3.26],[13.12,3.36],[14.18,3.69],[15.33,3.96],[15.94,3.87],[16.36,3.55],[16.76,3.84],[17.28,4.21],[17.81,4.28],[18.06,4.13],[18.16,3.49],[18.04,2.24]],1.326*s,.094)
    pin(k,15.45,3.38,s*1.657,.203)
    pin(k,17.47,3.74,s*1.669,.36,true)
  }
  k.tube(oxide,17.26,3.885,0,.424,3.236,'x',28)
  k.plate(black,.219,[[17.58,3.76],[17.41,3.96],[16.83,3.91],[15.99,3.42],[15.24,3.11],[14.97,2.86],[15.12,2.68],[16.42,3.01]],1.756,.053)
  pin(k,17.429,3.774,1.94,.28)
  k.block(iron,15.45,2.95,1.916,1.035,.269,.195,.051,'metal',.425)
  k.plate(oxide,1.82,[[10.24,4.46],[10.26,3.97],[14.85,3.95],[16.89,3.71],[17.57,3.72],[17.46,4.13],[16.47,4.347],[15.77,4.464]],0,.037)
  k.block(black,13.74,4.488,0,6.84,.099,1.779,.022)
  // Curled rear lip with a real through-notch and a slightly worn upper edge.
  const notch=[[-1.266,4.49],[-1.265,5.116],[-1.183,5.248],[-.239,5.248],[-.204,4.979],[-.142,4.884],[.142,4.884],[.204,4.979],[.239,5.248],[1.183,5.248],[1.265,5.116],[1.266,4.49],[.857,4.098],[-.857,4.098]]
  profile(k,oxide,10.214,.332,notch)
  profile(k,black,10.013,.042,notch,.009)
  for(const s of sides){
    k.block(iron,10.214,5.277,s*.707,.31,.026,.91,.007)
    k.block(iron,13.853,4.537,s*.907,6.648,.064,.076,.012)
  }
  k.block(iron,13.828,4.551,0,6.774,.076,.078,.019)
  // The slider has circular ears and fine knurling across the button.
  k.block(black,11.684,4.062,0,1.046,.544,3.611,.089)
  k.tube(ink,11.695,4.136,0,.416,3.963,'x',28)
  for(const s of sides){
    k.tube(iron,11.695,4.135,1.54*s,.481,1.163,'x',32)
    k.tube(oxide,11.695,4.135,2.101*s,.465,.167,'x',32,.411)
    k.tube(black,11.695,4.135,2.191*s,.335,.065,'x',24)
    for(let i=-3;i<=3;i++){
      const off=.081*i
      k.block(iron,11.695+off,4.135,2.242*s,.038,2*Math.sqrt(.105-off*off),.074,.012)
      k.block(iron,11.695,4.135+off,2.246*s,2*Math.sqrt(.105-off*off),.037,.078,.012)
    }
  }
}

function graduations(group){
  // Draw both banks of staggered numerals into one small projected marking.
  const map=canvas(384,1280,(c,w,h)=>{
    c.fillStyle='#d9d5bd';c.font='bold 86px Consolas,monospace'
    c.textBaseline='middle';c.textAlign='center'
    for(let j=0;j<8;j++){
      const side=j%2?1:-1
      const x=w*.5+side*96,y=1112-j*136
      c.fillText(String(1+j),x,y-54)
      c.fillRect(side===1?212:0,y,172,8)
      c.fillRect(side===1?311:0,y-135,74,6)
    }
    for(let j=1;j<=3100;j++)c.clearRect((j*751.31)%384,(j*71.797)%1280,2,2)
  })
  const geo=new T.PlaneGeometry(1.687,5.277)
  geo.rotateX(-PI*.5);geo.rotateY(-PI*.5)
  const decal=new T.Mesh(geo,new T.MeshStandardMaterial({map,opacity:.82,transparent:true,roughness:.67,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}))
  decal.position.set(13.927,4.542,0)
  group.add(decal)
}

function receiver(k){
  // Keep the outside profile continuous while exposing an actual dark
  // recess when the animated magazine swings away during the reload.
  const upper=[[-8.698,-3.268],[-8.578,.948],[-8.185,1.249],[15.631,1.249],[15.573,-3.252],[15.351,-3.468]]
  const heel=[-7.427,-3.468]
  k.plate(oxide,3.02,[...upper,[15.334,-3.468],[15.334,-1.204],
    [7.212,-1.204],[7.212,-3.468],heel],0,.082)
  k.block(ink,11.274,-1.323,0,7.98,.119,3.143,.04)
  for(const s of sides){
    k.plate(oxide,.126,[...upper,heel],s*1.6825,.05)
    k.block(ink,11.274,-2.424,s*1.57,7.964,2.218,.029,.006)
    k.block(iron,11.274,-3.494,s*1.681,8.038,.112,.204,.029)
  }
  k.block(ink,3.331,1.213,0,23.96,.28,3.72)
  for(const s of sides){
    k.plate(black,.065,[[4.499,-2.13],[4.088,-1.802],[4.088,-.929],[4.518,-.59],[14.429,-.59],[14.759,-.891],[14.759,-1.786],[14.399,-2.116]],s*1.798,.063)
    k.plate(0x292b2e,.037,[[4.672,-1.932],[4.357,-1.704],[4.357,-1.012],[4.637,-.761],[14.231,-.761],[14.519,-.975],[14.519,-1.718],[14.246,-1.932]],s*1.897,.017)
    k.block(iron,9.447,-2.126,s*1.879,9.698,.044,.044,.009)
    k.block(ink,-.502,-3.523,s*1.403,15.482,.108,.257,.021)
    pin(k,-6.781,-1.397,s*1.806,.303)
    pin(k,-2.104,-1.314,s*1.806,.216)
    pin(k,1.679,-1.834,s*1.806,.24)
    pin(k,3.061,-.211,s*1.806,.159)
  }
  // Smooth rolled steel crown, skirt and folded lip. The uninterrupted
  // longitudinal reflection is characteristic of the early cover.
  shell(k,iron,[[-8.719,1.411,.512,1.621],[-8.621,1.536,.864,1.857],[-8.388,1.636,1.286,1.944],[-7.863,1.754,1.522,1.955],[-7.188,1.802,1.681,1.949],[-6.65,1.804,1.706,1.937],[-4.74,1.803,1.715,1.936],[.15,1.81,1.716,1.927],[6.43,1.816,1.713,1.925],[11.228,1.814,1.69,1.926],[11.55,1.77,1.588,1.892],[11.59,1.714,1.55,1.879]],.925,'metal',56)
  for(const s of sides){
    k.plate(oxide,.098,[[-8.553,.81],[-8.52,1.679],[-8.19,1.856],[11.473,1.839],[11.505,.879]],s*1.917,.054)
    k.block(ink,1.387,.823,s*1.941,19.959,.098,.192,.027)
    k.block(iron,1.396,.961,s*1.977,19.967,.136,.157,.049)
  }
  // Release button with a protective rim, cut facial serrations and
  // individual worn lands on the high-contact surface.
  profile(k,oxide,-8.507,.462,[[-1.202,1.176],[-1.251,1.613],[-1.22,2.159],[-1.129,2.453],[-1.004,2.596],[-.792,2.715],[-.469,2.748],[.469,2.748],[.792,2.715],[1.004,2.596],[1.129,2.453],[1.22,2.159],[1.251,1.613],[1.202,1.176]],.082)
  profile(k,ink,-8.765,.144,[[-1.028,1.361],[-1.028,2.384],[-.857,2.551],[.857,2.551],[1.028,2.384],[1.028,1.361]],.043)
  profile(k,iron,-8.9,.44,[[-.804,1.374],[-.804,2.183],[-.661,2.314],[.661,2.314],[.804,2.183],[.804,1.374]],.036)
  for(let j=0;j<5;j++){
    const y=1.421+j*.179
    k.plate(oxide,1.479,[[-9.116,y],[-9.207,y+.032],[-9.204,y+.099],[-9.104,y+.164]],0,.008)
    k.block(0x626362,-9.21,y+.104,0,.014,.021,1.401,.003)
  }
  k.block(black,-8.779,1.223,0,.177,.16,2.23,.038)
  k.block(oxide,-8.811,1.138,0,.086,.062,2.118,.024)
  k.block(black,-8.286,1.006,0,.628,.458,3.91,.09)
  k.block(oxide,-8.601,.901,0,.083,.121,3.833,.018)
  // Selector wrapped over a raised boss on the right face.
  k.plate(black,.121,[[-6.693,-1.897],[-7.121,-1.509],[-6.982,-.804],[-2.46,-.341],[-1.779,.521],[3.175,.689],[4.187,.285],[10.894,.221],[11.882,-.074],[11.863,-.678],[11.176,-.904],[-1.127,-1.383]],2.051,.075)
  k.plate(iron,.073,[[-5.973,-1.493],[-5.808,-1.137],[-1.989,-.828],[-1.27,.102],[2.873,.226],[3.922,-.181],[10.873,-.225],[10.814,-.517],[.614,-.879]],2.204,.035)
  k.tube(ink,-6.694,-1.369,2.13,.719,.182,'x',30)
  k.tube(iron,-6.694,-1.369,2.249,.619,.218,'x',30,.512)
  k.tube(oxide,-6.694,-1.369,2.367,.429,.035,'x',26)
  k.block(iron,11.458,-.701,2.392,.909,.193,.719,.054,'metal',-.092)
  k.block(black,11.508,-.883,2.726,.883,.306,.146,.049,'metal',-.092)
  for(let j=0;j<7;j++)k.block(iron,11.167+j*.102,-.889,2.803,.051,.249,.043,.012)
  k.tube(ink,-4.602,-.079,-1.864,.432,.148,'x')
  k.tube(oxide,-4.602,-.079,-1.951,.349,.072,'x')
  // The animated reciprocating carrier sits in its own dark recess.
  k.plate(ink,.076,[[-1.397,1.138],[-1.392,1.804],[4.718,1.806],[5.706,2.372],[11.654,2.357],[11.654,1.08]],2.029,.03)
}

function muzzle(k){
  k.tube(iron,32.562,0,0,.91,34.85,'s',32)
  k.tube(oxide,40.947,0,0,.851,12.58,'s',34)
  k.tube(oxide,27.4,2.34,0,.989,20.81,'s',32)
  k.tube(ink,31.812,2.325,0,1.123,.439)
  for(const [x,r,l] of [[35.44,1.146,.529],[35.87,1.176,.298],[37.662,1.185,2.477],[39.161,1.097,.544],[45.327,1.139,.389],[47.449,1.241,3.793],[49.574,1.14,.436]]){
    k.tube(oxide,x,0,0,r,l,'s',32)
    k.tube(iron,x-l*.473,0,0,r+.024,.077,'s',32)
  }
  k.plate(oxide,1.636,[[34.87,2.874],[35.57,3.313],[36.406,3.106],[38.859,.591],[38.526,-.351],[36.88,.083],[35.117,1.793]],0,.077)
  k.tube(iron,33.522,2.334,0,1.183,3.73,'s',28)
  for(const x of [31.79,35.271])k.tube(oxide,x,2.334,0,1.274,.227,'s',28)
  for(const s of sides){
    for(let i=0;i<4;i++){
      k.tube(ink,32.439+i*.697,2.659,s*1.147,.185,.061,'x',16)
      k.tube(oxide,32.439+i*.697,2.659,s*1.18,.134,.01,'x',16)
    }
    pin(k,37.021,.196,s*1.166,.166)
    pin(k,38.289,.167,s*1.166,.166)
  }
  // Open, machined crescent wings instead of a closed hood.
  k.plate(iron,1.271,[[45.471,.442],[46.404,2.149],[46.587,3.594],[47.165,3.981],[48.755,3.88],[48.802,.214]],0,.096)
  for(const s of sides){
    k.plate(oxide,.087,[[46.14,.948],[46.994,2.552],[48.391,2.552],[48.432,.948]],s*.736,.073)
    for(const x of [46.073,48.632])pin(k,x,.141,s*1.245,.164)
  }
  k.tube(oxide,47.628,3.404,0,.793,3.142,'x',32)
  for(const s of sides){
    k.tube(ink,47.629,3.404,s*1.554,.613,.179,'x',31)
    k.tube(iron,47.629,3.404,s*1.659,.504,.143,'x',31)
    k.tube(black,47.629,3.404,s*1.732,.322,.024,'x',24)
    const wing=[]
    for(let j=0;j<14;j++){
      const a=-.86+j*.163
      wing.push([s*(.258+1.007*cos(a)),5.12+1.539*sin(a)])
    }
    for(let j=13;j>=0;j--){
      const a=-.86+j*.163
      wing.push([s*(.254+.814*cos(a)),5.105+1.325*sin(a)])
    }
    profile(k,oxide,47.651,1.026,wing,.032)
  }
  k.tube(black,47.641,4.167,0,.227,.677,'y',22,.194)
  k.tube(ink,47.641,4.92,0,.123,.82,'y',18,.106)
  k.tube(iron,47.641,5.319,0,.108,.021,'y',20)
  k.tube(black,52.193,0,0,.955,5.224,'s',38)
  k.tube(oxide,51.217,0,0,1.081,2.748,'s',34)
  k.tube(iron,52.645,0,0,1.039,.148,'s',40)
  k.tube(iron,54.738,0,0,.946,.189,'s',40,.911)
  k.tube(ink,54.836,0,0,.526,.008,'s',40)
  k.tube(iron,40.22,-1.358,0,.18,18.617,'s',16)
  k.tube(oxide,49.773,-1.358,0,.27,1.322,'s',18)
  for(const x of [37.615,48.034]){
    k.plate(oxide,1.48,[[x-1,-.284],[x-.765,-1.355],[x-.538,-1.804],[x+.784,-1.81],[x+.918,-.353]],0,.083)
    k.tube(black,x,-1.379,0,.425,1.671)
  }
}

function furniture(k){
  // Paired vents lie in the shadow line between the two wooden halves.
  shell(k,maple,[[15.507,-.486,1.883,1.579],[15.743,-.482,1.997,1.849],[16.01,-.5,2.191,2.009],[17.263,-.562,2.42,2.203],[18.49,-.606,2.436,2.339],[20.26,-.609,2.251,2.348],[22.388,-.647,2.054,2.337],[24,-.66,1.99,2.32],[26.79,-.502,1.862,2.256],[29.34,-.341,1.719,2.148],[30.273,-.261,1.658,2.067],[30.657,-.249,1.504,1.865]],.61,'wood',40)
  shell(k,walnut,[[18.015,2.43,.949,1.399],[18.54,2.463,1.102,1.682],[18.86,2.463,1.153,1.77],[20.026,2.462,1.155,1.828],[23.97,2.422,1.168,1.852],[27.986,2.371,1.184,1.795],[29.89,2.34,1.2,1.731],[30.176,2.326,1.08,1.642]],.771,'wood',40)
  for(const s of sides){
    k.plate(0x673414,.11,[[18.87,1.221],[18.91,1.512],[29.99,1.437],[30.17,1.159]],s*1.557,.091,'wood')
    for(const x of [21.501,26.439]){
      k.plate(ink,.426,[[x-1.554,1.289],[x-1.329,1.545],[x-.851,1.667],[x+.867,1.626],[x+1.396,1.507],[x+1.593,1.296]],s*1.47,.061)
    }
    k.plate(reddish,.231,[[19.056,-.859],[19.816,-.337],[21.315,-.266],[26.451,-.296],[27.443,-.417],[27.823,-.782],[27.226,-1.158],[20.761,-1.337],[19.789,-1.239]],s*2.179,.093,'wood')
    k.plate(walnut,.187,[[19.368,-.814],[20.078,-.449],[21.258,-.376],[26.331,-.393],[27.23,-.478],[27.548,-.736],[27.071,-1.009],[20.719,-1.208],[19.927,-1.127]],s*2.319,.086,'wood')
  }
  // Straps, washers and dark rolled collars at the ends of the wood.
  for(const x of [18.237,30.442]){
    shell(k,oxide,[[x-.487,2.43,1.143,1.68],[x-.374,2.43,1.263,1.856],[x+.273,2.43,1.263,1.856],[x+.446,2.43,1.166,1.753]],.79,'metal',34)
    shell(k,iron,[[x+.113,2.43,1.257,1.842],[x+.18,2.43,1.292,1.895],[x+.25,2.43,1.257,1.842]],.79,'metal',34)
  }
  shell(k,oxide,[[30.19,-.221,1.548,2.033],[30.323,-.239,1.717,2.173],[31.162,-.239,1.717,2.173],[31.482,-.167,1.483,1.887]],.566,'metal',32)
  k.tube(black,30.709,.482,-2.291,.351,.574,'x',20)
  const eye=new T.TorusGeometry(.819,.137,8,28)
  eye.scale(.773,1.427,1)
  k.add(eye,iron,[30.709,-.52,-2.573],[.249,.085,-.124])
  shell(k,walnut,[[-36.11,-4.621,5.749,2.116],[-35.655,-4.599,5.798,2.225],[-32.684,-4.216,5.397,2.238],[-25.789,-2.94,4.281,2.297],[-19.593,-1.906,3.492,2.184],[-18.24,-1.647,3.019,1.815],[-16.281,-1.558,2.562,1.584],[-14.733,-1.639,2.379,1.609],[-10.304,-1.586,2.244,1.647],[-8.365,-1.579,2.261,1.665]],.708,'wood',34)
  shell(k,oxide,[[-36.64,-4.643,5.622,2.069],[-36.478,-4.626,5.765,2.154],[-36.097,-4.623,5.779,2.168]],.688,'metal',34)
  shell(k,oxide,[[-9.183,-1.536,2.291,1.753],[-8.713,-1.528,2.409,1.845],[-8.289,-1.528,2.449,1.857]],.626,'metal',32)
  const tang=new T.Shape()
  tang.moveTo(-8.609,-.521);tang.lineTo(-13.639,-.521)
  tang.absarc(-13.639,0,.521,-PI*.5,-PI*1.5,true)
  tang.lineTo(-8.609,.521);tang.closePath()
  const tangGeometry=new T.ExtrudeGeometry(tang,{depth:.229,bevelSegments:2,bevelSize:.033,bevelThickness:.038,curveSegments:14})
  k.add(tangGeometry,oxide,[0,.483,0],[-PI*.5,0,0])
  k.tube(ink,-12.744,.747,0,.412,.071,'y',30)
  k.tube(iron,-12.744,.767,0,.357,.078,'y',32)
  k.block(ink,-12.744,.808,0,.596,.018,.075,.005)
  k.tube(iron,-28.377,-8.178,0,.439,.848,'y')
  const sling=new T.TorusGeometry(1.014,.157,8,31)
  sling.scale(.729,1.473,1);sling.rotateY(PI*.5);sling.rotateX(PI*.5)
  k.add(sling,oxide,[-28.377,-9.131,0])
  k.plate(black,3.136,[[-3.518,-3.349],[1.369,-3.349],[1.164,-4.261],[-3.923,-4.261]],0,.172)
  k.plate(reddish,2.947,[[-3.648,-3.783],[1.082,-3.783],[.983,-5.143],[-1.762,-13.664],[-2.198,-14.298],[-3.348,-14.693],[-5.963,-14.538],[-6.489,-13.861],[-6.344,-12.487],[-4.304,-5.469]],0,.29,'wood')
  for(const s of sides){
    const x=-2.463,y=-5.137,z=s*1.753
    k.tube(black,x,y,z,.479,.083,'x',24)
    pin(k,x,y,z+s*.058,.354,true)
  }
  k.plate(ink,.551,[[2.147,-3.214],[3.528,-3.214],[3.277,-3.797],[3.066,-4.337],[3.079,-4.716],[3.304,-5.224],[3.739,-5.666],[4.096,-5.856],[3.531,-5.853],[3.004,-5.581],[2.57,-5.118],[2.346,-4.523]],0,.08)
  k.plate(oxide,1.365,[[.961,-3.281],[1.477,-3.281],[1.294,-5.139],[1.486,-5.83],[1.963,-6.218],[2.471,-6.34],[5.774,-6.34],[6.523,-5.843],[6.634,-3.788],[6.918,-3.788],[6.802,-6.114],[6.063,-6.642],[2.337,-6.642],[1.78,-6.473],[1.221,-6.026],[1.009,-5.474]],0,.041)
  k.plate(oxide,1.49,[[5.364,-3.427],[7.372,-3.427],[7.149,-5.311],[6.348,-6.615],[5.838,-6.367],[6.431,-4.941],[5.546,-4.259]],0,.068)
  for(const s of sides)pin(k,6.504,-4.342,.851*s,.227)
}

function magazine(k){
  // Curved pressings share the same outline with the rolled edge bead.
  const curve=(u,side)=>{
    const angle=u*.487
    const r=43.27-side*3.663
    return [54.54-cos(angle)*r,-3.116-sin(angle)*r-.61*(1-u)**6]
  }
  const ribbon=(a,b,n=14)=>{
    const pts=[]
    for(let i=0;i<=n;i++)pts.push(curve(i/n,a))
    for(let i=n;i>=0;i--)pts.push(curve(i/n,b))
    return pts
  }
  k.plate(black,2.862,ribbon(-1,1),0,.116)
  for(const s of sides){
    for(const side of sides){
      k.plate(oxide,.094,ribbon(.938*side,.764*side),s*1.541,.058)
      k.plate(iron,.062,ribbon(.864*side,.829*side),s*1.648,.026)
    }
    k.plate(oxide,.067,[[7.742,-5.309],[14.66,-5.309],[14.785,-5.816],[7.774,-5.907]],s*1.572,.074)
    k.plate(oxide,.069,[[12.967,-23.864],[18.893,-20.785],[19.367,-21.164],[13.217,-24.446]],s*1.57,.054)
    k.tube(ink,14.338,-22.728,1.566*s,.155,.116,'x',14)
  }
  // The painted shoulder seats against the lip at y=-3.55. Only this
  // narrower, bevelled crown enters the opening. All coordinates remain
  // in the prop's common space so the animation and glove share a pivot.
  k.block(oxide,11.33,-4.381,0,7.58,1.662,3.438,.102)
  k.block(black,11.33,-3.612,0,7.558,.124,3.366,.032)
  k.plate(black,2.756,[[7.796,-3.834],[7.796,-2.435],[8.101,-1.851],
    [8.383,-1.719],[14.313,-1.719],[14.765,-2.021],[14.891,-3.832]],0,.074)
  k.block(ink,11.326,-1.703,0,5.918,.161,2.529,.061)
  for(const s of sides){
    k.plate(iron,.057,[[8.163,-2.47],[8.416,-1.723],[8.654,-1.639],
      [13.908,-1.639],[14.259,-1.761],[14.389,-2.165],[13.819,-2.136],
      [10.066,-2.028],[9.477,-2.218]],s*1.425,.031)
    k.block(oxide,11.34,-3.243,s*1.442,6.977,.114,.071,.024)
  }
  k.block(oxide,16.336,-23.41,0,7.824,.746,3.503,.088,'metal',.488)
  k.block(iron,16.365,-23.534,0,7.861,.073,3.537,.02,'metal',.488)
}

export function ak(mats){
  const k=new Factory(mats)
  receiver(k);sightLeaf(k);muzzle(k);furniture(k)
  // Each piece comes from a single billet. Keep the full UV island
  // inside its texture and grain running down the pistol grip.
  for(const {attributes:{position:q,uv}} of k.parts.wood){
    for(let i=0;i<q.count;i++){
      const x=q.getX(i),y=q.getY(i),z=q.getZ(i)
      if(x>12)uv.setXY(i,.5+(x-23+z*.58)*.049,.5+(y-z*.849)*.077)
      else if(x< -8)uv.setXY(i,.5+(x+22+z*.57)*.028,.59+(y-z*.83)*.042)
      else uv.setXY(i,.49+(y+9+z*.42)*.062,.49+(x+2.615-y*.199-z*.61)*.059)
    }
  }
  const main=k.bake()
  main.name='AK-47'
  graduations(main)
  tags(main,[
    ['КМ  4821      1959',9.667,.079,-1.809,5.821,.445,'left','#a19b8b'],
    ['4821',-6.241,-2.387,-1.813,1.651,.491,'left','#898577']
  ])
  magazine(k)
  const mag=k.bake()
  mag.name='AK magazine'
  // Vary the brushed-steel grain direction on the curved pressing.
  for(const part of mag.children){
    const {position:p,uv}=part.geometry.attributes
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      uv.setXY(i,.14+.063*(x-8+z*.325),.043+.031*(y+25+z*.213))
    }
  }
  carrier(k)
  const bolt=k.bake()
  bolt.name='AK charging handle'
  main.add(mag,bolt)
  return {main,mag,bolt,eye:5.33,length:54.84,grip:24,slot:11.3}
}
