import * as T from 'three'
import {wear} from './textures/wear.js'
import {batch} from './aircraft-surface.js'

const {PI,sin,cos}=Math
const sides=[-1,1],white=0xffffff,ink=0x171817,black=0x252522,iron=0x484640
const chrome=0xc9c7bc,satin=0x8e918a,vinyl=0x393431
const front=-1.704,back=1.876

// A pressed side panel in the Z/Y plane. Cut the wells into the silhouette,
// then roll the metal across the inner fender and cap it with a rubber flare.
function lowerBody(b,pickup){
  const {add,box,tube,surface}=b
  const contour=[[front,.454]]
  for(const z of [-1.08,1.08]){
    const profile=[]
    for(let j=0;j<=16;j++){
      const a=j*PI/16
      profile.push([z-.439*cos(a),.454+.401*sin(a)])
    }
    contour.push(...profile)
    for(const s of sides){
      const arch=x=>profile.map(([z,y])=>[s*x,y,z])
      surface([arch(.5),arch(.863)],black,'rubber')
      tube(arch(.853),pickup?.03:.021,black,'rubber',6)
      box([s*.706,.353,z+.436],[.235,.244,.021],ink,.006,'rubber',[.127,0,0])
    }
  }
  contour.push([back,.454],[back,1.055])
  if(pickup)contour.push([back-.065,1.141],[.847,1.141],[.847,1.244])
  else contour.push([back-.026,1.232],[.645,1.232])
  contour.push([-.668,1.244],[front+.05,1.116],[front,1.041])
  const shape=new T.Shape(contour.map(v=>new T.Vector2(...v)))
  for(const s of sides){
    const flank=new T.ExtrudeGeometry(shape,{depth:.073,bevelSize:.014,bevelThickness:.013,bevelSegments:2})
    add(flank,white,[s>0?.835:-.762,0,0],[0,-PI/2,0],'enamel')
    box([s*.482,.42,.086],[.127,.157,3.444],black,.013,'rubber')
    box([s*.809,.454,0],[.087,.112,1.32],iron,.019,'rubber')
    box([s*.854,.91,.08],[.029,pickup?.041:.078,3.512],black,.012,'rubber')
    box([s*.867,.93,.08],[.007,.011,3.496],satin,0,'steel')
    box([s*.849,.99,.091],[.003,.012,3.487],pickup?0xb4a072:0x5a463d)
    box([s*.85,.513,.09],[.012,.031,1.119],black,.005,'rubber')
    if(s===-1){
      box([-.848,1.054,1.633],[.007,.119,.163],iron,.003)
      box([-.85,1.054,1.633],[.008,.113,.156],white,.004,'enamel')
      tube([[-.854,1.056,1.69],[-.858,1.056,1.69]],.011,satin,'steel')
    }
    box([s*.854,1.024,-1.286],[.024,.049,.155],0xce6a22,.011)
    if(pickup){
      box([s*.847,.435,.046],[.111,.04,1.094],satin,.018,'steel')
      box([s*.85,.457,.04],[.106,.016,.75],black,0,'rubber')
    }
    // Door cuts, recessed latch, steel handle.
    for(const [z,base] of pickup?[[-.576,.499],[.67,.599],[.845,.807]]:[[-.576,.499],[.608,.499],[1.372,.852]]){
      box([s*.849,(base+1.221)/2,z],[.004,1.221-base,.007],ink)
    }
    for(const z of pickup?[.489]:[.443,1.19]){
      box([s*.852,1.09,z],[.022,.06,.19],ink,.009,'rubber')
      box([s*.865,1.104,z],[.027,.022,.155],chrome,.008,'steel')
      tube([[s*.85,1.045,z+.057],[s*.858,1.045,z+.057]],.012,satin,'steel')
    }
  }
  box([0,.525,.139],[1.151,.193,3.415],black,.024,'rubber')
  box([0,.558,.135],[1.568,.148,1.27],iron,.02,'rubber')
  for(const z of [-1.585,1.69])box([0,.686,z],[1.574,.407,.207],ink)
  tube([[.378,.343,.2],[.378,.343,1.436],[.57,.326,1.674],[.57,.326,1.95]],.033,iron,'steel')
  tube([[.57,.326,1.95],[.57,.326,1.956]],.026,ink,'rubber')
}

function ends(b,pickup){
  const {box,tube,marker}=b
  // A sculpted hood with a raised central stamping and shut lines.
  box([0,.879,-1.157],[1.572,.42,1.047],ink,.046,'rubber')
  box([0,1.148,-1.166],[1.512,.078,1.061],white,.037,'enamel',[-.119,0,0])
  box([0,1.188,-1.138],[pickup?.698:1.156,.046,.993],white,.022,'enamel',[-.119,0,0])
  box([0,1.204,-.671],[1.562,.039,.133],ink,.014,'rubber')
  box([0,.787,front],[1.647,.584,.092],white,.044,'enamel')
  box([0,.905,front-.043],[1.619,.314,.047],chrome,.021,'steel')
  box([0,.905,front-.058],[1.599,.286,.041],ink,.018,'rubber')
  for(let j=0;j<7;j++)box([0,.796+j*.036,front-.086],[.869,.014,.022],j%3===0?satin:iron,0,'steel')
  for(const s of sides){
    if(pickup){
      for(const [d,r,c] of [[.071,.136,iron],[.078,.121,chrome],[.093,.104,0xe6e5d8]]){
        tube([[s*.597,.905,front-d],[s*.597,.905,front-d-.014]],r,c,'steel',28)
      }
    }else{
      box([s*.597,.905,front-.083],[.287,.187,.038],0xe7e7de,.017,'steel')
    }
    for(let i=-5;i<=5;i++){
      const v=i*.018
      box([s*.597+v,.905,front-.107],[.005,pickup?2*Math.sqrt(.0104-v*v):.17,.006],0xadb4af,0,'glass')
    }
    box([s*.766,.9,front-.084],[.058,.196,.029],0xf08c1b,.014)
    box([s*.713,.879,back+.023],[pickup?.179:.236,pickup?.385:.205,.064],ink,.019,'rubber')
    for(let j=0;j<4;j++){
      const pitch=pickup?.09:.046
      box([s*.713,.879+(1.5-j)*pitch,back+.049],[pickup?.153:.211,pitch-.004,.04],
        [0xec711a,0xad171b,0x75181c,0xd8d7b9][j],.008)
    }
  }
  box([0,.905,front-.098],[.242,.071,.022],ink,.009)
  marker(pickup?'F J O R D':'KESTREL',[0,.905,front-.111],.212,.049,[0,PI,0])
  box([0,.808,back-.036],[1.653,.646,.114],white,.041,'enamel')
  box([0,.96,back+.022],[1.116,.122,.018],black,.008,'rubber')
  marker(pickup?'F J O R D   4 × 4':'K E S T R E L',[0,.959,back+.032],.54,.076)
  box([0,1.06,back+.024],[.229,.051,.026],ink,.011)
  box([0,1.076,back+.035],[.186,.018,.029],satin,.008,'steel')
  for(const s of sides){
    const z=s===1?back+.021:front-.024
    box([0,.568,z],[1.746,.176,.152],pickup?chrome:iron,.048,'steel')
    box([0,.558,z+s*.058],[1.756,.056,.046],black,.015,'rubber')
    for(const u of sides)box([u*.735,.568,z+s*.02],[.082,.212,.138],black,.025,'rubber')
    marker(pickup?'BP • 846':'WD • 315',[0,.563,z+s*.085],.369,.123,[0,s===1?0:PI,0],'#ddd3bb','#282d2a')
  }
}

function cargo({box,tube,surface},pickup){
  if(pickup){
    box([0,.671,1.331],[1.566,.134,1.09],iron,.015,'rubber')
    for(let i=-9;i<=9;i++)box([i*.08,.741,1.325],[.041,.025,1.031],black,.009,'rubber')
    for(const s of sides){
      box([s*.645,.805,1.122],[.26,.199,.732],iron,.091,'rubber')
      box([s*.771,.904,1.342],[.034,.427,1.014],iron,.011,'rubber')
      box([s*.795,1.145,1.377],[.115,.039,1.013],black,.016,'rubber')
      for(let i=0;i<3;i++)box([s*.749,.954,.996+i*.333],[.034,.3,.051],black,.009,'rubber')
      tube([[s*.794,1.157,.942],[s*.794,1.211,.942],[s*.794,1.209,1.028],[s*.794,1.157,1.028]],.009,satin,'steel')
    }
    // Waxed canvas tool roll, stowed below the bench.
    surface(Array.from({length:12},(_,j)=>Array.from({length:15},(_,i)=>{
      const a=PI*i/7,u=j/11,t=u*2-1
      const r=(1-.44*t**8)*(1+.086*cos(a*5+t)-.117*cos(PI*3*t))
      return [.49*t,.892+.136*cos(a)*r,1.505+.158*sin(a)*r+.016*sin(9*t)]
    })),0x7c7352,'cloth')
    for(const s of sides){
      const at=s*.21
      tube(Array.from({length:13},(_,i)=>[at,.892+.15*cos(i*PI/6),1.503+.171*sin(i*PI/6)]),.014,0x43392b,'cloth',5)
      box([at,1.037,1.503],[.06,.019,.07],satin,.005,'steel')
    }
    bedSeats({box,tube,surface})
    box([0,.933,1.779],[1.55,.413,.038],iron,.012,'rubber')
    box([0,.938,.851],[1.564,.433,.039],iron,.009,'rubber')
  }else{
    // Load floor behind the bench. Ahead of it the floor drops into a footwell.
    box([0,.765,1.7],[1.553,.312,.345],black,.019,'cloth')
    box([0,.648,1],[1.02,.055,.16],0x292827,.012,'cloth')
    box([0,.722,1.27],[1.02,.17,.5],black,.014,'cloth')
    box([0,1.156,1.79],[1.57,.109,.162],white,.037,'enamel')
    box([0,1.202,1.77],[1.452,.023,.12],vinyl,.009,'cloth')
    for(const s of sides){
      tube([[s*.605,1.844,-.06],[s*.605,1.953,.077],[s*.605,1.953,1.476],[s*.605,1.843,1.615]],.019,iron,'steel')
      box([0,1.953,.763+s*.51],[1.317,.025,.049],black,.01,'rubber')
    }
    tube([[-.615,1.239,1.884],[-.025,1.27,1.875]],.009,black,'rubber')
  }
}

// Two folding seats across the bed, bolted to the floor and the wheel boxes.
// They face forward and are high enough to look over the roof of the cab.
function bedSeats({box,tube,surface}){
  const fabric=0x594c3f,pattern=0x73634e,frame=0x35332f
  for(const s of sides){
    const x=s*.36
    // Welded stand: legs, cross rails and a brace towards the tailgate.
    for(const [px,z,foot] of [[s*.08,1.335,.75],[s*.08,1.685,.75],[s*.632,1.335,.907],[s*.632,1.685,.75]]){
      tube([[px,foot,z],[px,1.145,z]],.0175,frame,'steel')
      box([px,foot+.006,z],[.076,.012,.076],frame,.003,'steel')
    }
    for(const z of [1.335,1.685])tube([[s*.03,1.147,z],[s*.665,1.147,z]],.0175,frame,'steel')
    for(const px of [s*.08,s*.632])tube([[px,1.147,1.29],[px,1.147,1.73]],.0175,frame,'steel')
    tube([[s*.08,.79,1.685],[s*.632,1.12,1.685]],.0095,frame,'steel')
    // Pan, cushion and back rest, stitched like the seats in the cab.
    box([x,1.169,1.505],[.584,.016,.436],ink,.005,'rubber')
    box([x,1.211,1.505],[.59,.092,.45],fabric,.043,'cloth',[.045,0,0])
    box([x,1.523,1.703],[.57,.46,.092],fabric,.043,'cloth',[.12,0,0])
    for(let j=-2;j<=2;j++){
      box([x+j*.09,1.243,1.5],[.086,.036,.38],pattern,.015,'cloth',[.045,0,0])
      box([x+j*.09,1.53,1.665],[.086,.38,.03],pattern,.013,'cloth',[.12,0,0])
    }
    tube([[x-.27,1.19,1.7],[x-.27,1.66,1.765],[x-.24,1.763,1.779],[x-.17,1.782,1.782],[x+.17,1.782,1.782],[x+.24,1.763,1.779],[x+.27,1.66,1.765],[x+.27,1.19,1.7]],.0135,frame,'steel')
    // Hinges with a release lever. The back folds down on the cushion.
    for(const d of sides){
      tube([[x+d*.293,1.262,1.688],[x+d*.309,1.262,1.688]],.043,satin,'steel',18)
      tube([[x+d*.309,1.262,1.688],[x+d*.314,1.262,1.688]],.014,ink,'rubber',12)
    }
    tube([[x+s*.314,1.262,1.688],[x+s*.32,1.278,1.638],[x+s*.32,1.284,1.6]],.0075,satin,'steel')
    for(const d of sides){
      surface([[1.655,1.262],[1.62,1.268],[1.55,1.273],[1.47,1.278],[1.42,1.281]].map(([z,y])=>[[x+d*.214-.021,y,z],[x+d*.214+.021,y,z]]),ink,'cloth')
      box([x+d*.214,1.284,1.405],[.052,.016,.064],d===s?chrome:black,.004,'steel')
    }
    // Side bar, for the outer elbow and to climb in by.
    tube([[s*.722,1.16,1.73],[s*.72,1.36,1.727],[s*.716,1.452,1.7],[s*.715,1.476,1.63],[s*.715,1.476,1.46],[s*.717,1.45,1.39],[s*.722,1.35,1.352],[s*.724,1.16,1.34]],.0165,frame,'steel')
    tube([[s*.715,1.476,1.47],[s*.715,1.476,1.62]],.0205,black,'rubber',12)
    for(const z of [1.34,1.73])box([s*.742,1.172,z],[.088,.014,.07],frame,.004,'steel')
    // Grab rail behind the cab, padded where the hands go.
    tube([[s*.752,1.16,1.03],[s*.752,1.46,1.025],[s*.735,1.545,1.024],[s*.66,1.572,1.024],[s*.5,1.574,1.024],[0,1.574,1.024]],.0195,frame,'steel')
    box([s*.752,1.172,1.03],[.088,.014,.09],frame,.004,'steel')
    tube([[x-.19,1.574,1.024],[x+.19,1.574,1.024]],.0255,black,'rubber',14)
    tube([[s*.752,1.34,1.026],[s*.75,1.1,.885]],.0105,frame,'steel')
  }
  tube([[0,.75,1.024],[0,1.56,1.024]],.0165,frame,'steel')
  box([0,.756,1.024],[.08,.012,.08],frame,.003,'steel')
}

function cabinShell(b,pickup){
  const {box,tube,surface}=b
  const roofEnd=pickup?.84:1.696,baseEnd=pickup?.844:1.847
  const top=pickup?1.88:1.85,nose=pickup?-.334:-.208
  const depth=roofEnd-nose,mid=(nose+roofEnd)/2
  box([0,top,mid],[1.54,.099,depth+.084],white,.049,'enamel')
  box([0,top-.048,mid],[1.399,.041,depth-.039],pickup?0x746d5b:0x928777,.02,'cloth')
  const baseY=1.238,topY=top-.036
  const frontY=topY-baseY,frontZ=nose+.702
  const frontLean=Math.atan2(frontZ,frontY),aLength=Math.hypot(frontY,frontZ)
  const rearZ=roofEnd-baseEnd
  const rearLean=Math.atan2(rearZ,frontY)
  const rim=side=>[[side*.791,baseY,-.702],[side*.72,topY,nose],
    [side*.72,topY,roofEnd],[side*.791,baseY,baseEnd]]
  const [l,r]=sides.map(rim)
  surface([[l[0],r[0]],[l[1],r[1]]],white,'glazing')
  surface([[r[3],l[3]],[r[2],l[2]]],white,'glazing')
  box([0,baseY,baseEnd],[1.549,.053,.068],black,.023,'rubber')
  box([0,topY,roofEnd],[1.457,.053,.064],black,.018,'rubber')
  for(const s of sides){
    const [a,b,c,d]=rim(s)
    surface([[a,d],[b,c]],white,'glazing')
    const x=s*.758,midY=(baseY+topY)/2
    // Rubber weather seals behind the painted A and D posts.
    for(const [z,len,angle,w] of [[(nose-.702)/2,aLength,frontLean,.073],
      [(roofEnd+baseEnd)/2,Math.hypot(frontY,rearZ),rearLean,pickup?.099:.134]]){
      box([x,midY,z],[.087,len+.056,w+.035],black,.018,'rubber',[angle,0,s*.101])
      box([x+s*.025,midY,z],[.055,len+.059,w],white,.013,'enamel',[angle,0,s*.101])
      box([x-s*.039,midY,z],[.038,len+.024,w-.009],vinyl,.015,'rubber',[angle,0,s*.101])
    }
    box([.738*s,topY,mid],[.073,.05,depth],black,.013,'rubber')
    box([.764*s,top-.023,mid],[.035,.024,depth+.021],satin,.009,'steel')
    box([.792*s,baseY,(baseEnd-.702)/2],[.093,.038,baseEnd+.702],black,.014,'rubber')
    box([.84*s,baseY,(baseEnd-.702)/2],[.012,.012,baseEnd+.702],satin,0,'steel')
    for(const z of pickup?[.647]:[.608,1.372]){
      box([x,midY,z],[.079,frontY,.079],black,.009,'rubber',[0,0,s*.107])
      box([x+s*.034,midY,z],[.024,frontY,.054],white,.011,'enamel',[0,0,s*.107])
      tube([[s*.68,top-.072,z],[s*.68,top-.114,z],[s*.68,top-.114,z+.174],[s*.68,top-.071,z+.174]],.011,vinyl,'rubber')
    }
    if(!pickup&&s===1)for(let i=0;i<8;i++){
      const t=.107+i*.108
      const z=baseEnd+rearZ*t,y=baseY+frontY*t
      box([0,y,z],[1.409,.002,.002],0x6f4d2f,0,'steel')
    }
    // Keep the glass centres identical to the live rear-view projection.
    tube([[s*.778,1.25,-.446],[s*.906,1.277,-.44],[s*.9,1.499,-.438]],.016,black,'rubber')
    tube([[s*.9,1.5,-.492],[s*.9,1.5,-.432]],.072,iron,'paint',24)
    tube([[s*.9,1.5,-.471],[s*.9,1.5,-.414]],.085,black,'rubber',28)
    tube([[s*.9,1.5,-.414],[s*.9,1.5,-.411]],.077,0x919f9c,'glass',28)
    const xx=s*.362
    box([xx,topY-.033,nose+.166],[.456,.03,.174],0x696356,.015,'cloth',[-.162,0,0])
    tube([[xx-.215,topY-.027,nose+.116],[xx+.215,topY-.027,nose+.116]],.007,vinyl,'rubber')
    const blade=(x,y)=>[x,y,-.734+(y-baseY)*frontZ/frontY]
    tube([blade(xx-.242,1.214),blade(xx,1.291)],.009,iron,'steel')
    tube([blade(xx-.254,1.282),blade(xx+.282,1.302)],.009,black,'rubber')
  }
  tube([[0,topY+.032,-.235],[0,1.765,-.235]],.012,black,'rubber')
  box([0,1.765,-.236],[.258,.077,.029],black,.014,'rubber')
  box([0,1.765,-.219],[.238,.062,.005],0x919f99,.002,'glass')
  box([0,topY-.032,.342],[.126,.026,.091],vinyl,.01)
  box([0,topY-.044,.342],[.095,.011,.063],0xc5bba1,.004)
  if(pickup)box([0,.943,baseEnd],[1.579,.58,.058],white,.021,'enamel')
}

function upholstery(b,pickup){
  const {box,tube}=b
  const fabric=pickup?0x594c3f:0x474646,pattern=pickup?0x73634e:0x656362
  const cabinEnd=pickup?.819:1.806
  box([0,.648,.108],[1.554,.055,1.706],0x292827,.021,'cloth')
  box([0,.739,.151],[.234,.198,.955],vinyl,.029,'rubber')
  box([0,.839,.09],[.194,.026,.313],iron,.013,'rubber')
  box([-.019,.849,.09],[.081,.012,.25],ink,.004,'rubber')
  tube([[.087,.816,.507],[.087,.895,.319]],.018,black,'rubber')
  tube([[.087,.873,.372],[.087,.914,.284]],.021,black,'rubber')
  for(const s of sides){
    const x=s*.397
    box([x,.711,.431],[.509,.188,.499],black,.034,'rubber')
    box([x,.796,.439],[.559,.132,.521],fabric,.065,'cloth',[.079,0,0])
    box([x,1.053,.694],[.547,.621,.123],fabric,.06,'cloth',[.094,0,0],3)
    for(const p of sides){
      box([x+p*.237,1.063,.634],[.1,.468,.09],fabric,.044,'cloth',[.094,0,0])
      box([x+p*.231,.844,.436],[.095,.073,.429],fabric,.034,'cloth',[.076,0,0])
      tube([[x+p*.096,1.281,.719],[x+p*.096,1.474,.719]],.009,satin,'steel')
    }
    for(let j=-2;j<=2;j++){
      box([x+.074*j,1.074,.631],[.071,.475,.031],pattern,.014,'cloth',[.094,0,0])
      box([x+.074*j,.862,.438],[.071,.038,.406],pattern,.017,'cloth',[.079,0,0])
    }
    box([x,1.484,.727],[.361,.195,.128],fabric,.061,'cloth',[.098,0,0],3)
    // Side card, textile insert, release handle and padded pull.
    const len=cabinEnd+.681
    box([s*.779,.938,(cabinEnd-.681)/2],[.082,.577,len],vinyl,.029,'rubber')
    box([s*.749,1.196,.09],[.062,.061,1.364],vinyl,.021,'rubber')
    box([s*.738,1.055,.038],[.033,.223,1.032],fabric,.015,'cloth')
    box([s*.693,.971,.158],[.098,.064,.503],vinyl,.027,'rubber')
    box([s*.69,1.043,-.084],[.054,.208,.065],black,.023,'rubber',[.439,0,0])
    box([s*.722,1.098,-.222],[.039,.079,.155],black,.016,'rubber')
    box([s*.699,1.104,-.23],[.018,.031,.123],satin,.008,'steel')
    tube([[s*.763,1.2,.526],[s*.763,1.273,.526]],.008,black,'rubber')
    box([s*.696,1.201,.634],[.035,.764,.038],ink,.009,'cloth',[.078,0,s*.118])
  }
  if(!pickup)rearSeat(b,fabric,pattern)
}

// Rear bench for two, with its own footwell, belts and door trim.
function rearSeat({box,tube,surface},fabric,pattern){
  box([0,.834,1.243],[1.4,.112,.482],fabric,.05,'cloth',[.055,0,0])
  box([0,1.128,1.572],[1.4,.57,.132],fabric,.06,'cloth',[.2,0,0])
  box([0,1.055,1.478],[.17,.2,.05],fabric,.024,'cloth',[.2,0,0])
  for(const s of sides){
    const x=s*.335
    for(let j=-2;j<=2;j++){
      box([x+j*.088,.874,1.235],[.084,.04,.4],pattern,.017,'cloth',[.055,0,0])
      box([x+j*.088,1.135,1.504],[.084,.46,.034],pattern,.015,'cloth',[.2,0,0])
    }
    for(const d of [-1,1]){
      box([x+d*.262,.878,1.24],[.07,.07,.42],fabric,.032,'cloth',[.055,0,0])
      box([x+d*.262,1.13,1.502],[.074,.46,.07],fabric,.033,'cloth',[.2,0,0])
      tube([[x+d*.07,1.392,1.628],[x+d*.07,1.49,1.65]],.008,satin,'steel')
    }
    box([x,1.518,1.655],[.27,.158,.1],fabric,.045,'cloth',[.12,0,0],3)
    // Lap and shoulder belt from the rear post, latched beside the hip.
    const strap=[[s*.7,1.62,1.6],[s*.69,1.45,1.585],[s*.665,1.2,1.52],[s*.652,.98,1.455],[s*.65,.915,1.43]]
    surface(strap.map(([x,y,z])=>[[x-.021,y,z],[x+.021,y,z]]),ink,'cloth')
    box([s*.703,1.625,1.6],[.03,.07,.045],vinyl,.01,'rubber')
    box([s*.65,.92,1.42],[.05,.055,.02],satin,.005,'steel')
    box([s*.055,.905,1.4],[.034,.075,.026],black,.007,'rubber',[-.4,0,0])
    box([s*.055,.93,1.388],[.018,.012,.012],0xa63326,.002,'rubber',[-.4,0,0])
    // Door card: insert, arm rest with a pull, latch and window winder.
    box([s*.738,1.055,.99],[.033,.223,.62],fabric,.015,'cloth')
    box([s*.749,1.196,.99],[.062,.061,.7],vinyl,.021,'rubber')
    box([s*.696,.985,1.03],[.096,.062,.4],vinyl,.027,'rubber')
    box([s*.722,1.098,.78],[.039,.079,.14],black,.016,'rubber')
    box([s*.699,1.104,.775],[.018,.031,.108],satin,.008,'steel')
    tube([[s*.735,1.05,1.2],[s*.7,1.05,1.2]],.017,black,'rubber',14)
    tube([[s*.703,1.05,1.2],[s*.7,1.09,1.13]],.006,satin,'steel')
    tube([[s*.7,1.09,1.13],[s*.672,1.09,1.13]],.011,black,'rubber',12)
    // Net pocket on the back of the front seat.
    box([s*.397,.995,.752],[.4,.24,.014],vinyl,.006,'cloth',[.094,0,0])
    tube([[s*.397-.2,1.117,.77],[s*.397,1.108,.783],[s*.397+.2,1.117,.77]],.007,ink,'cloth',6)
    box([s*.3,.68,.86],[.36,.01,.27],black,.004,'rubber')
    for(let j=0;j<6;j++)box([s*.3,.687,.755+j*.042],[.32,.005,.011],ink,0,'rubber')
  }
}

function dashboard(b,pickup){
  const {box,tube,marker}=b
  const fascia=pickup?0x5e4534:0x554540
  box([0,1.057,-.554],[1.564,.408,.365],vinyl,.041,'rubber')
  box([0,1.242,-.563],[1.539,.067,.278],vinyl,.033,'rubber')
  box([.329,1.242,-.492],[.877,.067,.42],vinyl,.033,'rubber')
  // The upper binnacle shades the mechanical gauges, but leaves the
  // top of the speedometer visible from the driver's seated eyepoint.
  box([-.419,1.307,-.419],[.643,.034,.194],black,.017,'rubber')
  box([-.419,1.302,-.326],[.618,.009,.012],iron,.004,'rubber')
  for(const x of [-.728,-.127]){
    box([x,1.166,-.353],[.024,.276,.102],black,.011,'rubber',[-.19,0,0])
  }
  for(const s of sides){
    for(let i=-7;i<=7;i++){
      box([s*.372+i*.024,1.275,-.624],[.009,.003,.076],ink,0,'rubber')
    }
  }
  box([0,.918,-.37],[1.541,.178,.182],vinyl,.037,'rubber')
  box([.457,1.087,-.313],[.553,.328,.095],vinyl,.023,'rubber')
  box([.45,1.036,-.263],[.491,.167,.021],ink,.009,'rubber')
  box([.45,1.036,-.254],[.484,.159,.019],vinyl,.009,'rubber')
  box([.45,1.083,-.243],[.148,.042,.017],black,.008,'rubber')
  box([.45,1.077,-.235],[.138,.014,.009],satin,.003,'steel')
  box([.367,1.183,-.265],[.368,.088,.017],fascia,.007)
  marker(pickup?'FJORD   4×4':'Kestrel',[.348,1.191,-.255],.151,.029)
  box([.033,1.063,-.323],[.301,.356,.144],black,.018,'rubber',[-.144,0,0])
  for(const x of [-.031,.098,.63]){
    const z=x>.5?-.249:-.253
    box([x,1.182,z],[.126,.086,.023],iron,.009,'rubber')
    box([x,1.182,z+.012],[.119,.077,.01],ink,.004,'rubber')
    for(let j=-3;j<=3;j++)box([x,1.182+j*.0096,z+.019],[.112,.004,.016],vinyl)
    box([x+.016,1.182,z+.024],[.021,.011,.017],satin,.004,'steel')
  }
  // Mechanical tape deck with paired tuning knobs, luminous numerals,
  // preset keys and a three-dial heater below.
  box([.034,1.077,-.244],[.269,.099,.033],0x191a19,.008,'rubber')
  box([.034,1.093,-.225],[.159,.042,.007],0x121b1a,.003,'glass')
  marker('FM   92.7',[.034,1.093,-.22],.11,.03,[0,0,0],'','#e5b77d')
  for(const s of sides){
    const x=.034+s*.107
    tube([[x,1.089,-.229],[x,1.089,-.215]],.022,satin,'steel',16)
    tube([[x,1.089,-.216],[x,1.089,-.194]],.019,black,'rubber',16)
    box([x,1.099,-.193],[.002,.011,.003],chrome)
  }
  for(let i=0;i<7;i++)box([-.056+i*.03,1.051,-.222],[.026,.011,.018],iron,.003,'rubber')
  box([.034,.962,-.24],[.269,.105,.037],vinyl,.012,'rubber')
  for(let i=-1;i<=1;i++){
    const x=.034+i*.085
    tube([[x,.963,-.23],[x,.963,-.211]],.034,ink,'rubber',24)
    tube([[x,.963,-.217],[x,.963,-.193]],.028,iron,'rubber',16)
    box([x,.963,-.191],[.041,.011,.019],black,.004,'rubber',[0,0,-.81+i])
    for(let j=0;j<=8;j++){
      const a=j*PI/8
      box([x-.037*cos(a),.963+.037*sin(a),-.221],[.004,.004,.004],!i?(j>3?0xca5139:0x4f8fca):satin)
    }
  }
  tube([[-.39,.983,-.425],[-.39,1.169,-.063]],.039,black,'rubber',24)
  for(const s of sides){
    tube([[-.39,1.122,-.181],[-.39+s*.168,1.136,-.166]],.008,iron,'steel')
    tube([[-.39+s*.126,1.134,-.17],[-.39+s*.194,1.141,-.164]],.014,black,'rubber',16)
  }
  for(const x of [-.414,-.287]){
    box([x,.769,-.296],[.081,.115,.021],black,.007,'rubber',[-.26,0,0])
    tube([[x,.903,-.431],[x,.769,-.306]],.014,iron,'steel')
  }
}

export function civilianWheel(kit){
  const {box,add,tube,finish}=batch(kit)
  const column=new T.Group()
  column.name='Steering column'
  column.position.set(-.39,1.18,-.058)
  column.rotation.x=-.44
  for(const [r,t,z,c] of [[.195,.014,0,0x2c2a26],[.184,.0015,.008,0x675749]]){
    add(new T.TorusGeometry(r,t,12,92),c,[0,0,z],[0,0,0],'rubber')
  }
  tube([[0,0,-.083],[0,0,-.011]],.046,black,'rubber',24)
  for(const s of sides){
    box([s*.124,-.046,-.009],[.139,.034,.029],black,.014,'rubber',[0,-s*.097,-s*.197])
    box([s*.071,-.095,-.009],[.173,.031,.026],black,.012,'rubber',[0,-s*.066,-s*.994])
  }
  box([0,-.03,-.004],[.184,.105,.047],vinyl,.023,'rubber')
  box([0,-.03,.018],[.164,.087,.029],black,.014,'rubber')
  box([0,-.03,.032],[.064,.036,.003],satin,.001,'steel')
  box([0,-.03,.034],[.059,.031,.003],ink,.001,'rubber')
  for(const s of sides)box([s*.007,-.03,.036],[.016,.004,.002],chrome,0,'steel',[0,0,s*.531])
  column.add(finish('Steering wheel'))
  return column
}

export function civilianBody(kit,kind){
  const {enamel,cloth}=kit.materials
  enamel.roughnessMap=enamel.map
  enamel.bumpScale=.114
  enamel.roughness=.57
  cloth.roughnessMap=wear().cloth
  cloth.bumpScale=.24
  const b=batch(kit),pickup=kind==='pickup'
  lowerBody(b,pickup)
  ends(b,pickup)
  cargo(b,pickup)
  cabinShell(b,pickup)
  upholstery(b,pickup)
  dashboard(b,pickup)
  const root=b.finish('Coachwork')
  // Concentrate salt staining behind the wheels, with fine scratches
  // along the low crease. Colours remain modulated by each car's enamel.
  const shell=root.children.find(o=>o.material===enamel)
  const {position:p,color:c}=shell.geometry.attributes
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),z=p.getZ(i)
    const grit=.47+.14*sin(z*38+y*17)+.13*cos(y*43-z*19)
    const splash=Math.max(0,1-y*.94)*grit
    c.setXYZ(i,1-splash*.72,1-splash,1-1.28*splash)
  }
  return root
}
