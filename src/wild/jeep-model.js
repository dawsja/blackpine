import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {batch} from './aircraft-surface.js'
import {jeepMaterials,instruments,steeringWheel,linkControls} from './jeep-gauges.js'
import {jeepMirrors} from './mirrors.js'
import {civilianBody,civilianWheel} from './civilian-car.js'

const {PI,sin,cos}=Math
const sides=[-1,1],green=0x5c6148,olive=0x676b50,dark=0x35392c
const steel=0x686860,iron=0x31302b,black=0x1f211f
const radius=.356,track=.71,axle=1.08

function tire(kit,civilian=false){
  const {add,box,tube,finish}=batch(kit)
  const spin=(profile,color,material)=>{
    const ring=profile.map(([r,x])=>new T.Vector2(r,x))
    add(new T.LatheGeometry(ring,44),color,[0,0,0],[0,0,-PI/2],material)
  }
  spin([[.19,-.084],[.201,-.098],[.214,-.103],[.252,-.111],[.278,-.116],[.292,-.111],[.326,-.103],
    [.338,-.078],[.339,.078],[.326,.103],[.292,.111],[.278,.116],[.255,.111],[.215,.103],[.19,.095]],0x292927,'rubber')
  for(const side of sides)for(const [r,x] of [[.212,.104],[.229,.106],[.274,.116],[.297,.111]]){
    add(new T.TorusGeometry(r,.0024,5,44),0x252624,[side*x,0,0],[0,PI/2,0],'rubber')
  }
  for(let j=0;j<32;j++)for(const s of sides){
    const a=(j+s*.16)*PI/16
    box([s*.054,.341*cos(a),.341*sin(a)],[.123,.027,.042],j%4===0?0x353430:0x302f2c,0,'rubber',[a,s*.255,0])
    box([s*.103,.318*cos(a),.318*sin(a)],[.012,.049,.038],0x2d2c29,0,'rubber',[a,0,s*.18])
  }
  spin([[0,-.05],[.105,-.066],[.178,-.077],[.196,-.095],[.203,-.083],[.201,.094],[.197,.115],
    [.183,.111],[.178,.059],[.149,.04],[.13,.041],[.081,.092],[.052,.093],[.046,.07],[0,.07]],
    civilian?0xb9b6ac:olive,civilian?'steel':'paint')
  for(const [r,x] of [[.194,.111],[.132,.047],[.081,.086]]){
    add(new T.TorusGeometry(r,.0051,6,40),r===.194?steel:dark,[x,0,0],[0,PI/2,0])
  }
  tube([[-.106,0,0],[.123,0,0]],.059,dark,'paint',24)
  tube([[.114,0,0],[.13,0,0]],.044,civilian?0xbab5a8:iron,civilian?'steel':'paint',14)
  for(let j=0;j<8;j++){
    const a=j*PI/4
    const point=(x,r)=>[x,r*cos(a),r*sin(a)]
    tube([point(.04,.154),point(.052,.154)],.021,black,'rubber',12)
    tube([point(.074,.081),point(.105,.081)],.011,steel,'paint',6)
  }
  return finish('Mud tire')
}

// Distant (>26 m) wheel LOD: identical outer silhouette, width, rim & materials,
// omitting sub-pixel 2.4 mm bead tori and 64 individual tread lug boxes (~12x fewer tris).
function tireLod(kit,civilian=false){
  const {add,tube,finish}=batch(kit)
  const spin=(profile,color,material)=>{
    const ring=profile.map(([r,x])=>new T.Vector2(r,x))
    add(new T.LatheGeometry(ring,20),color,[0,0,0],[0,0,-PI/2],material)
  }
  spin([[.19,-.084],[.215,-.104],[.292,-.114],[.348,-.082],[.352,.082],[.292,.114],[.215,.104],[.19,.095]],0x2c2c29,'rubber')
  spin([[0,-.05],[.178,-.077],[.203,-.083],[.201,.094],[.197,.115],[.178,.059],[.13,.041],[.052,.093],[0,.07]],
    civilian?0xb9b6ac:olive,civilian?'steel':'paint')
  tube([[-.106,0,0],[.123,0,0]],.059,dark,'paint',10)
  return finish('Mud tire')
}

function chassis(kit){
  const {add,tube,box,marker,finish}=batch(kit)
  for(const s of sides){
    box([s*.426,.433,0],[.091,.131,3.372],iron,.009)
    box([s*.59,.464,.072],[.114,.047,.819],dark,.006)
    for(const z of [-axle,axle]){
      for(let i=0;i<3;i++){
        const span=.423-.067*i,x=s*.462
        tube([[x,.415,z-span],[x,.309-i*.012,z],[x,.415,z+span]],.018,iron)
      }
      tube([[s*.542,.347,z],[s*.463,.662,z+.127]],.027,black)
    }
    // Raised front wings, return flanges, sills and rear wheel pockets.
    box([s*.658,.883,-1.121],[.408,.043,1.029],green,.018)
    box([s*.846,.856,-1.126],[.031,.067,1.027],olive,.012)
    box([s*.641,.726,-.555],[.433,.056,.409],green,.013,'paint',[1.138,0,0])
    box([s*.651,.852,1.102],[.368,.061,1.086],green,.021)
    box([s*.784,.96,1.104],[.062,.26,1.186],olive,.014)
    box([s*.632,.701,.548],[.353,.316,.107],green,.016)
    box([s*.631,.687,1.613],[.354,.332,.088],green,.014)
    box([s*.782,.729,-.006],[.061,.255,1.05],green,.014)
    box([s*.777,1.026,-.412],[.062,.392,.262],green,.019)
    box([s*.765,.63,.034],[.19,.048,1.061],dark,.011)
    for(let i=0;i<8;i++)box([s*.829,.657,-.327+i*.104],[.063,.008,.011],steel,0,'steel')
    tube([[s*.808,.803,.606],[s*.819,.744,.537],[s*.839,.729,.385],[s*.838,.729,-.142],[s*.81,.832,-.31]],.019,olive)
    tube([[s*.776,1.092,.582],[s*.776,1.092,1.659]],.022,olive)
    for(const z of [.704,1.334])tube([[s*.81,.985,z],[s*.848,.986,z+.027],[s*.847,.986,z+.151],[s*.813,.986,z+.183]],.009,dark)
    for(const z of [-1.471,-.764]){
      box([s*.507,1.058,z],[.026,.184,.057],dark,.007)
      tube([[s*.527,1.022,z],[s*.527,1.14,z]],.012,steel,'steel')
      box([s*.532,1.142,z],[.018,.026,.078],iron,.004)
    }
    marker('BP  10489',[s*.504,1.071,-1.115],.403,.077,[0,s*PI/2,0],'','#d4d5bd')
  }
  box([0,.566,.052],[1.561,.088,1.011],dark,.016)
  box([0,.582,.992],[.966,.11,1.321],dark,.016)
  box([0,.452,-1.708],[1.73,.134,.164],dark,.017)
  box([0,.404,1.71],[1.571,.144,.134],dark,.018)
  box([0,.818,1.658],[1.569,.548,.082],green,.013)
  box([0,.848,1.707],[.994,.412,.033],olive,.009)
  box([0,.794,-.977],[1.005,.655,1.216],green,.042)
  box([0,1.136,-1.067],[1.031,.085,1.123],olive,.042)
  box([0,1.15,-.496],[1.55,.162,.303],green,.039)
  for(const x of [-.432,.432]){
    box([x,1.184,-.989],[.017,.013,.881],green,.004)
    tube([[x-.039,1.189,-.664],[x+.04,1.189,-.664]],.014,steel,'steel')
  }
  for(let i=0;i<9;i++){
    box([-.369+i*.092,1.233,-.532],[.046,.007,.107],black,.002,'rubber')
  }
  box([0,.819,-1.612],[1.044,.598,.053],olive,.024)
  box([0,.817,-1.643],[.631,.529,.008],black,.004,'rubber')
  for(let j=0;j<18;j++)box([0,.587+j*.027,-1.651],[.623,.005,.009],iron)
  for(let i=-4;i<=4;i++){
    box([i*.077,.822,-1.665],[.034,.536,.046],olive,.016)
    for(const s of sides)box([i*.077,.817+s*.263,-1.657],[.079,.061,.044],olive,.019)
  }
  for(const s of sides){
    const x=s*.416
    for(const [z,r,c,m] of [[-1.66,.113,dark,'paint'],[-1.679,.094,steel,'steel'],[-1.688,.083,0xa6a390,'glass']]){
      tube([[x,.979,-1.634],[x,.979,z]],r,c,m,32)
    }
    for(let j=-3;j<=3;j++){
      const offset=j*.019,h=Math.sqrt(.08**2-offset**2)
      tube([[x+offset,.979-h,-1.69],[x+offset,.979+h,-1.69]],.002,0xb2b3a3,'glass',5)
    }
    tube([[x,.753,-1.631],[x,.753,-1.67]],.046,dark,'paint',20)
    tube([[x,.753,-1.67],[x,.753,-1.674]],.035,0xe29949,'glass',20)
    tube([[s*.643,.801,1.683],[s*.643,.801,1.737]],.062,iron,'paint',20)
    tube([[s*.643,.801,1.735],[s*.643,.801,1.745]],.05,0xa0261b,'paint',20)
    box([s*.676,.473,-1.714],[.089,.211,.181],green,.013)
    for(let j=0;j<3;j++)tube([[s*.676,.417+.059*j,-1.794],[s*.676,.417+.059*j,-1.808]],.012,steel,'steel',6)
    tube([[s*.675,.381,-1.732],[s*.675,.313,-1.749],[s*.719,.332,-1.739],[s*.72,.38,-1.733]],.014,steel,'steel')
  }
  marker('BP-47',[.437,.441,-1.792],.254,.081,[0,PI,0])
  marker('04',[.587,.413,1.779],.129,.088)
  box([-.505,.859,1.809],[.365,.478,.189],dark,.032)
  for(const x of [-.628,-.389])box([x,.847,1.91],[.028,.501,.014],iron,.004)
  box([-.507,1.105,1.799],[.165,.047,.067],iron,.01)
  tube([[.687,.982,1.68],[.69,1.149,1.681]],.028,black)
  tube([[.69,1.131,1.681],[.713,2.204,1.723]],.005,iron,'steel')
  return finish('Utility body')
}

// Two places across the back, high enough to look over the front pair. The
// bench sits on a locker between the wheel boxes, clear of the spare.
function rearBench({box,tube,surface},trim){
  box([0,.716,1.275],[.928,.166,.36],green,.012)
  box([0,.716,1.092],[.93,.136,.014],olive,.006)
  box([0,.809,1.275],[.93,.018,.4],dark,.006)
  for(const s of sides){
    const x=s*.362
    // Locker lid with a drop handle, bench rail on top of the wheel box.
    box([s*.235,.722,1.083],[.4,.112,.008],green,.005)
    tube([[s*.235-.052,.739,1.077],[s*.235-.049,.719,1.066],[s*.235+.049,.719,1.066],[s*.235+.052,.739,1.077]],.0055,steel,'steel')
    for(const d of sides)tube([[s*.235+d*.168,.767,1.08],[s*.235+d*.168,.767,1.074]],.008,steel,'steel',6)
    box([s*.605,.89,1.275],[.262,.014,.39],dark,.004)
    box([x,.876,1.268],[.7,.122,.44],trim,.05,'cloth',[.052,0,0])
    box([x,1.158,1.528],[.7,.452,.112],trim,.051,'cloth',[.15,0,0])
    // Welded piping and the buttons that hold the wadding.
    for(const d of sides){
      tube([[x+d*.302,.931,1.078],[x+d*.302,.937,1.27],[x+d*.302,.925,1.46]],.0022,0x4b4838,'cloth',5)
      tube([[x+d*.302,.98,1.437],[x+d*.302,1.16,1.467],[x+d*.302,1.345,1.497]],.0022,0x4b4838,'cloth',5)
      for(const y of [1.09,1.24])tube([[x+d*.12,y,1.464+(y-1.158)*.151],[x+d*.12,y,1.476+(y-1.158)*.151]],.011,0x48463a,'cloth',10)
    }
    tube([[x-.297,.934,1.082],[x+.297,.934,1.082]],.0022,0x4b4838,'cloth',5)
    // Tube frame round the back rest, braced to the tailgate.
    tube([[x-.318,.905,1.523],[x-.318,1.28,1.6],[x-.29,1.392,1.624],[x-.21,1.411,1.628],[x+.21,1.411,1.628],[x+.29,1.392,1.624],[x+.318,1.28,1.6],[x+.318,.905,1.523]],.0155,dark)
    tube([[x+s*.2,1.19,1.584],[x+s*.2,1.05,1.622]],.012,dark)
    // Lap belt, laid back over the cushion with its buckle.
    for(const d of sides){
      const belt=[[1.462,.945],[1.435,.944],[1.37,.947],[1.3,.95],[1.255,.952]]
      surface(belt.map(([z,y])=>[[x+d*.232-.02,y,z],[x+d*.232+.02,y,z]]),0x3d3b2d,'cloth')
      box([x+d*.232,.955,1.238],[.05,.015,.062],d===s?steel:iron,.004,'steel')
    }
    box([x-s*.012,.642,.945],[.43,.014,.27],black,.006,'rubber')
    for(let j=0;j<7;j++)box([x-s*.012,.651,.842+j*.034],[.388,.005,.009],0x363637,0,'rubber')
    // Grab bar on the frame of the seat in front.
    const f=s*.394
    tube([[f-.244,1.1,.776],[f-.241,1.225,.838],[f-.215,1.282,.88],[f-.16,1.295,.891],[f+.16,1.295,.891],[f+.215,1.282,.88],[f+.241,1.225,.838],[f+.244,1.1,.776]],.0125,dark)
    tube([[f-.15,1.295,.891],[f+.15,1.295,.891]],.0165,black,'rubber',12)
  }
}

function cabin(kit){
  const {box,tube,add,marker,surface,finish}=batch(kit)
  const trim=0x626048
  for(const s of sides){
    const x=s*.394
    for(const z of [.22,.613]){
      tube([[x-.209,.612,z],[x-.209,.701,z],[x+.21,.701,z],[x+.21,.612,z]],.023,dark)
    }
    box([x,.742,.432],[.561,.139,.541],trim,.068,'cloth',[-.072,0,0])
    box([x,.989,.714],[.556,.544,.152],trim,.064,'cloth',[.148,0,0],3)
    for(const a of sides){
      tube([[x+a*.247,.65,.459],[x+a*.246,.697,.669],[x+a*.243,1.168,.782]],.016,dark)
      tube([[x+a*.144,.801,.228],[x+a*.144,.819,.426],[x+a*.144,.833,.622]],.002,0x4b4838,'cloth',5)
      tube([[x+a*.147,.809,.61],[x+a*.147,1.181,.66]],.002,0x454537,'cloth',5)
    }
    box([x,.624,-.093],[.499,.023,.355],black,.008,'rubber')
    for(let j=0;j<9;j++)box([x,.637,-.222+.032*j],[.439,.006,.009],0x363637,0,'rubber')
  }
  rearBench({box,tube,surface},trim)
  box([0,.693,.16],[.274,.211,1.004],green,.05)
  box([0,.811,.057],[.178,.028,.241],steel,.009,'steel')
  box([-.019,.828,.057],[.051,.009,.191],black,.003,'rubber')
  marker('R  N  D',[.045,.827,.066],.139,.03,[-PI/2,0,-PI/2])
  tube([[.096,.776,.272],[.098,.936,.238]],.009,steel,'steel')
  add(new T.SphereGeometry(.022,14,10),black,[.098,.936,.238],[0,0,0],'rubber')
  for(const x of [-.435,-.297]){
    tube([[x,.976,-.345],[x,.719,-.239]],.014,iron)
    box([x,.725,-.236],[x<-.4?.124:.058,.094,.029],black,.011,'rubber',[-.39,0,0])
  }
  tube([[-.39,1,-.437],[-.39,1.156,-.11]],.04,black,'rubber',28)
  tube([[-.39,1.115,-.202],[-.39,1.129,-.169]],.052,iron,'paint',28)
  tube([[-.398,1.125,-.173],[-.546,1.145,-.143]],.007,steel,'steel')
  tube([[-.516,1.141,-.149],[-.573,1.149,-.141]],.014,black,'rubber')
  // Windshield glazing sits behind the painted seal and front wipers.
  const depth=y=>-.462+(y-1.267)*.207
  for(const y of [1.264,1.843]){
    box([0,y,depth(y)],[1.571,.055,.061],green,.013,'paint',[.204,0,0])
    box([0,y+(y<1.4?.031:-.031),depth(y)],[1.495,.013,.027],black,.004,'rubber',[.204,0,0])
  }
  for(const x of [-.747,0,.747]){
    tube([[x,1.267,depth(1.267)],[x,1.851,depth(1.851)]],x===0?.018:.033,green,'paint',12)
    for(const s of sides){
      const xx=x+s*(x===0?.02:.032)
      tube([[xx,1.275,depth(1.275)],[xx,1.842,depth(1.842)]],.006,black,'rubber',7)
    }
  }
  add(new T.PlaneGeometry(1.47,.555),0xffffff,[0,1.552,depth(1.552)],[.204,0,0],'glazing')
  for(const s of sides){
    const x=s*.386
    const wiper=(x,y)=>[x,y,depth(y)-.026]
    tube([wiper(x-.265,1.272),wiper(x-.149,1.315),wiper(x+.03,1.343)],.007,iron)
    tube([wiper(x-.226,1.328),wiper(x+.275,1.349)],.008,black,'rubber')
    tube([[x-.265,1.274,-.508],[x-.265,1.274,-.429]],.014,steel,'steel',12)
    tube([[s*.735,1.139,-.458],[s*.735,1.302,-.458]],.039,olive,'paint',12)
    tube([[s*.755,1.151,-.411],[s*.878,1.227,-.447],[s*.903,1.501,-.437]],.011,steel,'steel')
    tube([[s*.9,1.5,-.455],[s*.9,1.5,-.414]],.085,green,'paint',28)
    tube([[s*.9,1.5,-.414],[s*.9,1.5,-.411]],.077,0xabb4ad,'glass',28)
  }
  tube([[0,1.834,-.338],[0,1.764,-.235]],.011,dark)
  box([0,1.765,-.236],[.258,.077,.029],black,.014,'rubber')
  box([0,1.765,-.219],[.238,.062,.005],0x919f99,.002,'glass')
  return finish('Open cabin')
}

function gearLever(kit){
  const {tube,box,finish}=batch(kit)
  tube([[0,0,0],[.002,.214,.076]],.011,steel)
  box([.002,.222,.076],[.128,.048,.049],black,.021)
  const lever=finish('Selector')
  lever.position.set(-.019,.827,.086)
  return lever
}

// The estate already has two factory bars at 1.953 m. The removable
// basket clamps to those bars, with daylight under the steel slats.
function roofRack(kit){
  const {box,tube,finish}=batch(kit)
  for(const s of sides){
    const x=s*.62
    box([x,1.986,.763],[.044,.042,1.63],iron,.006,'steel')
    tube([[x,2.002,-.04],[x,2.098,.054],[x,2.098,.253],[x,2.098,1.273],
      [x,2.098,1.472],[x,2.002,1.566]],.017,black,'steel')
    for(const z of [.253,1.273]){
      box([x,1.969,z],[.085,.073,.074],black,.006,'steel')
      tube([[x,1.993,z],[x,2.098,z]],.013,iron,'steel')
      tube([[x,1.972,z],[s*.669,1.972,z]],.011,steel,'steel',6)
    }
    tube([[-.62,2.098,.763+s*.709],[.62,2.098,.763+s*.709]],.016,iron,'steel')
  }
  for(let i=-3;i<=3;i++)box([0,1.995,.763+i*.259],[1.235,.024,.049],0x393c39,.004,'steel')
  return finish('Roof Rack')
}

// The socket on the log trailer pivots around this point in pickup space.
const hitch={x:0,y:.456,z:2.15}
function pintle(kit){
  const {box,tube,add,finish}=batch(kit)
  box([0,.398,1.84],[1.065,.088,.1],iron,.008,'steel')
  box([0,.387,1.913],[.122,.094,.249],black,.008,'steel')
  box([0,.365,2.084],[.116,.047,.242],iron,.009,'steel')
  for(const s of sides){
    box([s*.482,.419,1.769],[.096,.117,.201],iron,.007,'steel')
    tube([[s*.482,.42,1.886],[s*.482,.42,1.905]],.017,steel,'steel',6)
    tube([[s*.128,.4,1.88],[s*.123,.354,1.981],[s*.065,.354,1.981],[s*.05,.388,1.937]],.011,steel,'steel')
    box([s*.035,.442,2.018],[.021,.128,.051],iron,.008,'steel')
  }
  tube([[-.087,.391,1.982],[.087,.391,1.982]],.013,steel,'steel')
  // Pinned upper jaw clears the socket and its release lever.
  tube([[-.052,.486,2.018],[.052,.486,2.018]],.014,steel,'steel',8)
  tube([[0,.486,2.018],[0,.536,2.057],[0,.549,2.119],[0,.533,hitch.z]],.022,iron,'steel')
  tube([[0,.386,hitch.z],[0,hitch.y,hitch.z]],.024,steel,'steel',12)
  add(new T.SphereGeometry(.036,12,8),0xafaca0,[0,hitch.y,hitch.z],[],'steel')
  return finish('Pintle hitch')
}

// Tapered gouges across the central stamping, down through primer to
// exposed steel. Follow the slope of the civilian bonnet exactly.
function hoodScuffs(kit,civilian){
  const {surface,finish}=batch(kit)
  const top=z=>civilian?1.188+.023/cos(.119)+(z+1.138)*Math.tan(.119):1.1785
  for(const [x,z,len,w] of [[-.29,-1.47,.29,.012],[-.265,-1.477,.15,.004],
    [-.232,-1.49,.32,.008],[-.139,-1.24,.11,.005],[.153,-1.415,.157,.013],[.186,-1.399,.089,.006]]){
    const mark=(u,v)=>[x+len*u*.32+w*v,top(z+len*u)+.001,z+len*u]
    surface([[mark(0,0),mark(.03,.2)],[mark(.24,-.7),mark(.22,.8)],
      [mark(.48,-.4),mark(.45,.32)],[mark(.54,-.08),mark(.51,.08)]],0x493e32,'steel')
    surface([[mark(.22,.8),mark(.21,.98)],[mark(.45,.32),mark(.42,.82)],[mark(.51,.08),mark(.56,.16)]],0xaaa897,'steel')
    surface([[mark(.59,-.47),mark(.61,-.18)],[mark(.79,-.56),mark(.74,.09)],
      [mark(1,0),mark(.97,.13)]],0x716457,'steel')
  }
  return finish('Hood scuffs')
}

// Bake fixed panels into the same material batches, including the spare
// and the instrument bezels. Moving controls retain their local axes.
function fixedPanels(body,parts){
  body.updateMatrixWorld(true)
  const batches=new Map()
  for(const part of parts){
    part.traverse(mesh=>{
      if(!mesh.isMesh)return
      const list=batches.get(mesh.material)??[]
      list.push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld))
      batches.set(mesh.material,list)
    })
    part.removeFromParent()
  }
  for(const [material,list] of batches){
    const mesh=new T.Mesh(mergeGeometries(list),material)
    mesh.name='Bodywork'
    body.add(mesh)
  }
}

// Share the stamped body meshes, tire batches and gauge artwork. Each
// vehicle owns only transforms, draw state and suspension matrices.
const assets=new WeakMap()
function vehicleAssets(scene,kind){
  let shared=assets.get(scene)
  if(!shared){
    shared={shafts:new T.CylinderGeometry(.057,.057,1,12),
      axleFinish:new T.MeshStandardMaterial({color:iron,roughness:.67})}
    assets.set(scene,shared)
  }
  if(shared[kind])return shared[kind]
  const civilian=kind!=='jeep',body=new T.Group()
  let kit,panels,wheels,wheelsLod
  if(civilian){
    kit=shared.civilian??=jeepMaterials(scene)
    if(!kit.materials.enamel){
      const enamel=kit.materials.enamel=kit.materials.paint.clone()
      enamel.roughness=.34
      enamel.metalness=.35
      kit.materials.glazing.opacity=.16
      kit.materials.glazing.metalness=.56
    }
    wheels=shared.civilianWheels??=tire(kit,true)
    wheelsLod=shared.civilianWheelsLod??=tireLod(kit,true)
    panels=[civilianBody(kit,kind)]
    if(kind==='pickup'){
      panels.push(pintle(kit))
      body.userData.hitch=hitch
    }
  }else{
    kit=jeepMaterials(scene)
    wheels=tire(kit)
    wheelsLod=tireLod(kit)
    const spare=wheels.clone()
    spare.position.set(.173,.918,1.84);spare.rotation.y=-PI/2
    panels=[chassis(kit),cabin(kit),spare]
  }
  const dash=instruments(kit,civilian)
  body.add(...panels,dash)
  fixedPanels(body,[...panels,dash.getObjectByName('Instrument panel')])
  if(kind==='wagon')body.add(roofRack(kit))
  const column=civilian?civilianWheel(kit):steeringWheel(kit),lever=gearLever(kit)
  body.add(column,lever)
  body.traverse(o=>{
    if(!o.isMesh||o.material.transparent)return
    o.castShadow=!o.material.isMeshBasicMaterial
    o.receiveShadow=true
  })
  // Interior controls never cast exterior sun shadows.
  for(const part of [dash,column,lever])part.traverse(o=>{if(o.isMesh)o.castShadow=false})
  const scuffs=hoodScuffs(kit,civilian)
  scuffs.children[0].receiveShadow=true
  body.add(scuffs)
  return shared[kind]={body,wheels,wheelsLod,shafts:shared.shafts,axleFinish:shared.axleFinish,enamel:kit.materials.enamel}
}

export function createJeepModel(scene,kind='jeep',color=0xffffff){
  const {body,wheels,wheelsLod,shafts,axleFinish,enamel}=vehicleAssets(scene,kind)
  const root=body.clone()
  root.name=kind==='pickup'?'Fjord 4x4':kind==='wagon'?'Kestrel Estate':'Scout 04'
  if(enamel){
    const paint=enamel.clone()
    paint.color.setHex(color)
    root.traverse(o=>{if(o.material===enamel)o.material=paint})
  }
  root.userData.vehicle=true;root.userData.shotSurface='metal'
  const controls=linkControls(root)
  const rack=root.getObjectByName('Roof Rack'),scuffs=root.getObjectByName('Hood scuffs')
  const column=root.getObjectByName('Steering column')
  const interior=[controls.cluster,column,controls.lever]
  const lodByMat=new Map(wheelsLod.children.map(p=>[p.material,p.geometry]))
  const tires=wheels.children.map(part=>{
    const mesh=new T.InstancedMesh(part.geometry,part.material,4)
    mesh.castShadow=mesh.receiveShadow=true
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.356,0),1.89)
    mesh.name=part.name
    mesh.userData.nearGeo=part.geometry
    mesh.userData.lodGeo=lodByMat.get(part.material)??part.geometry
    root.add(mesh)
    return mesh
  })
  const hubs=new T.InstancedMesh(shafts,axleFinish,2)
  hubs.boundingSphere=new T.Sphere(new T.Vector3(0,.356,0),1.92)
  root.add(hubs)
  // Freeze all static children inside the vehicle hierarchy; moving controls update their own local matrix.
  root.traverse(o=>{
    if(o===root)return
    o.matrixAutoUpdate=false
    o.updateMatrix()
  })
  ;(scene.userData.reflectHide??=[]).push(...interior,hubs,scuffs)
  ;(scene.userData.mirrorHide??=[]).push(...interior,hubs,scuffs)
  const dummy=new T.Object3D()
  let lastSteer=NaN,lastRoll=NaN,lastS0=NaN,lastS1=NaN,lastS2=NaN,lastS3=NaN,isNear=true
  // Parked cars still receive detail checks when equipment or repairs
  // change in the field, even when the suspension is asleep.
  let vehicle
  function fittings(car,near){
    if(rack)rack.visible=!!car?.roofRack
    scuffs.visible=near&&car?.health<.45
  }
  function setDetail(near){
    fittings(vehicle,near)
    if(near===isNear)return
    isNear=near
    for(let i=0;i<interior.length;i++)interior[i].visible=near
    for(let i=0;i<tires.length;i++){
      const t=tires[i]
      t.geometry=near?t.userData.nearGeo:t.userData.lodGeo
    }
  }
  function update(speedMps=0,steerAngleRadians=0,wheelTurnRadians=0,rollDistanceM=0,rpm=0,gear=0,suspension,car){
    vehicle=car
    fittings(car,isNear)
    controls.update(speedMps,wheelTurnRadians,rpm,gear,rollDistanceM,car)
    const s0=suspension?.[0]??0,s1=suspension?.[1]??0,s2=suspension?.[2]??0,s3=suspension?.[3]??0
    if(steerAngleRadians!==lastSteer||rollDistanceM!==lastRoll||s0!==lastS0||s1!==lastS1||s2!==lastS2||s3!==lastS3){
      const suspChanged=s0!==lastS0||s1!==lastS1||s2!==lastS2||s3!==lastS3
      lastSteer=steerAngleRadians;lastRoll=rollDistanceM
      lastS0=s0;lastS1=s1;lastS2=s2;lastS3=s3
      for(let i=0;i<4;i++){
        const s=i%2?1:-1
        const sy=i===0?s0:i===1?s1:i===2?s2:s3
        dummy.position.set(s*track,radius+sy,i<2?-axle:axle)
        dummy.rotation.set(-s*rollDistanceM/radius,(i<2?steerAngleRadians:0)+(s===-1?PI:0),0,'YXZ')
        dummy.scale.setScalar(1)
        dummy.updateMatrix()
        for(let t=0;t<tires.length;t++)tires[t].setMatrixAt(i,dummy.matrix)
      }
      for(let t=0;t<tires.length;t++)tires[t].instanceMatrix.needsUpdate=true
      if(suspChanged){
        for(let i=0;i<2;i++){
          const a=i?s2:s0,b=i?s3:s1
          dummy.position.set(0,radius+(a+b)*.5,i?axle:-axle)
          dummy.rotation.set(0,0,-PI/2+Math.atan2(b-a,track*2))
          dummy.scale.set(1,Math.hypot(b-a,2*track),1)
          dummy.updateMatrix()
          hubs.setMatrixAt(i,dummy.matrix)
        }
        hubs.instanceMatrix.needsUpdate=true
      }
    }
  }
  update()
  scene.add(root)
  return {root,wheel:controls.wheel,update,setDetail,mirrors:jeepMirrors(scene,root)}
}
