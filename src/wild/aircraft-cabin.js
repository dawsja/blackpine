import * as T from 'three'
import {batch} from './aircraft-surface.js'
import {jumpPlaces} from './seats.js'
const {sin,cos,PI}=Math
const graphite=0x30312f, ink=0x111414, enamel=0x62645e, dark=0x252727, anodized=0x93918a, canvas=0x515445
const lining=0x70736a, quilt=0x5f6354, webbing=0x6b654c
// The deck is a standing height below the eye. Everything that meets it is
// measured from here.
const deck=-1.68, drop=-1.157-deck
// Window openings, shared with the outer skin.
export const pane={x:1.55,y:-.2,w:.36,h:.27}

// Coordinates are metres, origin at the eye of the first jumper. The long axis
// of the fuselage runs fore/aft along X. The port door faces -Z.
export function buildCabin(m){
  const {add,box,tube,marker,surface,finish}=batch(m)
  function border(w,h,r,z){
    const path=[]
    for(let i=0;i<4;i++){
      for(let j=0;j<=7;j++){
        const a=(i+j/7)*PI*.5
        path.push([(i===0||i===3?w-r:r-w)+cos(a)*r,(i<2?h-r-.055:r-h-drop)+sin(a)*r-.465,z])
      }
    }
    return [...path,path[0]]
  }
  function lip(w,h,r,z,w2,h2,r2,z2,c,mat){
    surface([border(w,h,r,z),border(w2,h2,r2,z2)],c,mat,false)
  }
  function screw(x,y,z,r=.009){
    tube([[x,y,z],[x,y,z+.002]],r*1.44,ink,'rubber')
    tube([[x,y,z+.002],[x,y,z+.007]],r,anodized,'steel',6)
    tube([[x,y,z+.007],[x,y,z+.0073]],r*.47,graphite,'rubber',6)
  }
  // The door reveal has a shadowed return, weather seal and exposed rub rail.
  lip(.77,.685,.115,-.99,.77,.685,.115,-.869,graphite,'rubber')
  lip(.77,.685,.115,-.869,.782,.697,.127,-.861,0x969589,'steel')
  lip(.782,.697,.127,-.861,.789,.704,.134,-.868,ink,'rubber')
  lip(.789,.704,.134,-.868,.805,.72,.15,-.837,0x282827,'rubber')
  lip(.805,.72,.15,-.837,.819,.734,.164,-.837,0x171a18,'rubber')
  lip(.819,.734,.164,-.837,.821,.736,.166,-.854,ink)
  lip(.821,.736,.166,-.854,.91,.816,.186,-.854,enamel)
  lip(.91,.816,.186,-.854,.92,.826,.196,-.866,anodized)
  lip(.92,.826,.196,-.866,.94,.83,.20,-.94,graphite)
  lip(.82,.736,.166,-.855,.906,.813,.185,-.991,graphite)
  lip(.77,.685,.115,-.99,1.1,.862,.165,-.996,0x494a3e)
  // Deck pan, tie-down track, recessed skid plates and wear on the sill.
  box([0,deck-.048,.203],[4.8,.087,2.34],dark,.019)
  for(let i=-4;i<=4;i++){
    const x=i*.54
    box([x,deck-.006,.31],[.535,.012,2.16],i%2?0x50514b:0x454741,.005)
    for(const z of [-.54,.25,1.01]){
      box([x,deck+.003,z],[.498,.01,.061],graphite,.005)
      for(let j=-4;j<=4;j++)tube([[x+j*.052,deck+.007,z],[x+j*.052,deck+.009,z]],.013,ink,'rubber')
    }
  }
  box([0,deck+.017,-.906],[1.57,.038,.328],0x292a28,.012,'rubber')
  for(let j=0;j<6;j++)box([0,deck+.037,-1.045+j*.047],[1.545,.005,.009],j===0?anodized:0x545550,.002,'steel')
  marker('hatch',[0,deck+.041,-.985],1.49,.101,[-PI/2,0,0])
  marker('KEEP CLEAR',[0,deck+.041,-.804],.338,.048,[-PI/2,0,0])
  for(let j=-7;j<=7;j++)tube([[j*.095,deck+.036,-.87],[j*.095,deck+.041,-.87]],.008,anodized,'steel',6)
  // A gritted pad and a number for everyone in the stick.
  jumpPlaces.forEach(([x,,z],i)=>{
    box([x,deck+.004,z+.09],[.5,.011,.44],0x2b2c29,.004,'rubber')
    for(let j=-5;j<=5;j++)box([x,deck+.01,z+.09+j*.037],[.46,.003,.013],0x3b3c38,.001,'rubber')
    marker(String(i+1),[x,deck+.0125,z+.355],.3,.073,[-PI/2,0,0],'','#d8b45c')
  })
  // Reinforced upper sill and down-lock fittings.
  for(let i=-7;i<=7;i++)screw(i*.094,.25,-.853)
  for(const s of [-1,1]){
    for(let j=-4;j<11;j++)if(j<5||j>8)screw(.866*s,-1.003+j*.107,-.853)
    box([s*.865,-.323,-.845],[.079,.428,.021],0x343628,.005)
    for(const j of [-1,1])screw(.865*s,-.323+j*.197,-.834,.005)
    box([s*.863,-.45-drop/2,-.912],[.12,1.39+drop,.106],graphite,.011)
    box([s*.999,-.465-drop/2,-.801],[.14,1.541+drop,.135],0x515553,.02)
    box([s*.997,-.48-drop/2,-.716],[.11,1.45+drop,.031],dark,.009,'rubber')
    for(const y of [-1.5,-1.22,-.95,-.73,-.44,-.13,.14]){
      box([s*.996,y,-.69],[.12,.046,.056],0x787972,.009)
      screw(s*.996,y,-.66)
    }
    // Exposed hydraulic hoses, wiring bundles and metal P-clips.
    for(let i=0;i<3;i++){
      const x=s*(.946+i*.041),z=-.675+i*.002
      tube([[x,-1.131-drop,z-.066],[x,-1.056-drop,z],[x,-1.18,z],[x,-.77,z],[x,-.35,z],[x,.164,z],[x*.96,.257,z],[x*.73,.295,z],[x*.5,.34,z+.15]],.017-i*.003,i===1?0x564b39:0x1e201e,'rubber')
    }
    // Yellow assist rail, sleeved mounts and worn dark sections.
    const rail=s*.764
    for(const y of [-.692,.048]){
      box([s*.858,y,-.821],[.097,.116,.069],graphite,.012)
      for(const d of [-1,1])screw(s*(.858+.031*d),y,-.785,.008)
      tube([[s*.855,y,-.799],[s*.855,y,-.743]],.036,0x8e8c7d,'steel',12)
      tube([[s*.855,y,-.777],[s*.855,y,-.765]],.039,ink,'rubber',12)
    }
    const railColor=s===1?0xd8942a:0x81857a
    tube([[s*.855,.048,-.777],[s*.835,.048,-.712],[rail,.025,-.668],[rail,-.018,-.658],[rail,-.075,-.658]],.021,railColor,'paint',16)
    tube([[rail,-.066,-.658],[rail,-.601,-.658]],.021,railColor,'paint',16)
    tube([[rail,-.595,-.658],[rail,-.633,-.658],[rail,-.674,-.668],[s*.835,-.692,-.712],[s*.855,-.692,-.777]],.021,railColor,'paint',16)
    for(const y of [-.533,-.166]){
      tube([[rail,y-.014,-.658],[rail,y+.014,-.658]],.023,0x383a37,'rubber',14)
    }
    if(s===-1){
      tube([[rail,-.532,-.658],[rail,-.17,-.658]],.023,graphite,'rubber',14)
      for(let j=0;j<24;j++)tube([[rail,-.518+j*.014,-.658],[rail,-.515+j*.014,-.658]],.024,0x161717,'rubber',14)
    }
    // Upper roller hardware.
    box([s*.614,.24,-.811],[.183,.084,.09],0x44473e,.013)
    box([s*.619,.24,-.76],[.1,.059,.032],0x75736a,.006,'steel')
    for(const j of [-1,1])screw(s*.619+j*.033,.24,-.743,.008)
    tube([[s*.706,.187,-.799],[s*.555,.187,-.799]],.018,0x55564f,'steel',12)
    for(let i=0;i<6;i++)tube([[s*(.566+i*.024),.187,-.799],[s*(.566+i*.024+.011),.187,-.799]],.021,graphite,'rubber',14)
    box([s*.852,-.914,-.819],[.114,.19,.082],0x474943,.015)
    box([s*.856,-.91,-.771],[.073,.126,.019],ink,.006,'rubber')
    box([s*.855,-.922,-.743],[.038,.078,.06],0x9c9e99,.009,'steel',[.35,0,0])
    for(const j of [-1,1])screw(s*.855,-.914+j*.076,-.776)
  }
  marker('EMERGENCY RELEASE',[.865,-.323,-.833],.36,.057,[0,0,PI/2],'#963529')
  marker('UNLOCK   ↑',[.85,-.814,-.771],.094,.025)
  marker('PULL',[.852,-.93,-.7],.043,.015,[.35,0,0])
  marker(['WARNING','CHECK STATIC LINE'],[-.864,-.323,-.833],.337,.062,[0,0,-PI/2],'#242622','#e3c276')
  box([0,.209,-.826],[.405,.082,.063],graphite,.009)
  marker('↑   EXIT   ↑',[0,.209,-.793],.328,.071,[0,0,0],'#253628','#f1eade')
  for(let i=0;i<4;i++)box([.342+i*.035,.215,-.852],[.02,.04,.003],0xba9939,0,'paint',[0,0,-.38])
  // Overhead lighting, cable looms and insulated transverse ribs.
  box([0,.385,.205],[4.8,.083,2.28],graphite,.017)
  for(let i=-4;i<=4;i++){
    const x=i*.507
    box([x,.331,.217],[.491,.087,2.061],0x58584e,.035,'cloth')
    box([x+.253,.3,.241],[.055,.154,2.228],enamel,.012)
    for(let j=-3;j<=3;j++){
      box([x+.253,.221,.185+j*.275],[.04,.012,.047],graphite,.005)
      tube([[x+.253,.213,.185+j*.275],[x+.253,.206,.185+j*.275]],.008,anodized,'steel',6)
    }
    if(!(i%2)){
      box([x,.267,.402],[.304,.054,.15],dark,.012)
      box([x,.235,.402],[.26,.018,.095],0xbf594b,.008,'lights')
      for(const d of [-1,0,1])tube([[x+d*.099,.224,.345],[x+d*.099,.224,.46]],.003,dark)
    }
  }
  for(const z of [-.463,.97]){
    tube([[-2.32,.172,z],[2.32,.172,z]],.017,anodized,'steel',12)
    for(let i=-3;i<=3;i++)tube([[i*.506,.298,z],[i*.506,.166,z]],.014,graphite)
  }
  // Grab handles overhead. The middle pair hangs from the panel over
  // the first jumper, the others from the frames.
  for(const [x,z] of [[-.7605,.5],[.7605,.5],[-.2535,.5],[.2535,.5],[-.17,-.17],[.17,-.17],[-.7605,-.16],[.7605,-.16]]){
    const y=.14
    if(z===-.17)for(const d of [-1,1])tube([[x,.3,z+d*.142],[x,.215,z+d*.142]],.02,graphite,'paint',10)
    for(const d of [-1,1]){
      box([x,.217,z+d*.142],[.062,.014,.062],graphite,.005)
      for(const k of [-1,1])tube([[x+k*.019,.211,z+d*.142],[x+k*.019,.206,z+d*.142]],.006,anodized,'steel',6)
    }
    tube([[x,.222,z-.142],[x,.172,z-.139],[x,.147,z-.122],[x,y,z-.088]],.0125,0x81857a,'paint',12)
    tube([[x,.222,z+.142],[x,.172,z+.139],[x,.147,z+.122],[x,y,z+.088]],.0125,0x81857a,'paint',12)
    tube([[x,y,z-.094],[x,y,z+.094]],.0175,0xc98a2c,'rubber',12)
    for(const d of [-1,1])tube([[x,y,z+d*.09],[x,y,z+d*.098]],.02,ink,'rubber',12)
  }
  // Static line cable between two turnbuckles, spare hooks parked aft.
  tube([[-2.33,.188,.24],[2.33,.188,.24]],.0042,anodized,'steel',7)
  for(const s of [-1,1]){
    box([s*2.33,.2,.24],[.06,.09,.07],graphite,.01)
    tube([[s*2.2,.188,.24],[s*2.02,.188,.24]],.012,0x86847a,'steel',8)
  }
  for(let i=0;i<5;i++){
    const x=-1.93+i*.047
    tube([[x,.188,.226],[x,.188,.254]],.013,0x9a988c,'steel',10)
    box([x,.158,.24],[.011,.052,.021],0x8f8d80,.004,'steel')
    // Each static line is folded back on itself and banded.
    for(const d of [-1,1])surface([[.137,.24],[.03,.24+d*.012],[-.03-.012*(i%3),.24+d*.004]].map(([y,z])=>[[x-.012,y,z],[x+.012,y,z]]),0x85713b,'cloth')
    box([x,.055,.24],[.028,.016,.032],ink,.004,'rubber')
  }

  // Side walls with real window openings. The panes are out for the jump.
  const low=deck-.1,high=.335
  function frame(cx,cy,w,h,r,z,out=0){
    const path=[]
    for(let i=0;i<4;i++)for(let j=0;j<=6;j++){
      const a=(i+j/6)*PI*.5
      path.push([cx+(i===0||i===3?w-r:r-w)+cos(a)*r+out*Math.sign(cos(a+.0001)),cy+(i<2?h-r:r-h)+sin(a)*r+out*Math.sign(sin(a+.0001)),z])
    }
    return [...path,path[0]]
  }
  function pierced(x0,x1,holes,z,depth,color,mat='paint'){
    const wall=(a,b,c,d)=>box([(a+b)/2,(c+d)/2,z],[b-a,d-c,depth],color,0,mat)
    const {y,h}=pane
    wall(x0,x1,low,y-h);wall(x0,x1,y+h,high)
    let from=x0
    for(const x of [...holes].sort((a,b)=>a-b)){wall(from,x-pane.w,y-h,y+h);from=x+pane.w}
    wall(from,x1,y-h,y+h)
  }
  function porthole(x,z,face){
    const {y,w,h}=pane,ring=(grow,r,z)=>frame(x,y,w-.03+grow,h-.03+grow,r,z)
    // Rounded surround over the square cut, a rubber seal and its reveal.
    surface([ring(0,.085,z+face*.0),ring(0,.085,z-face*.15)],0x3a3b36,'paint',false)
    surface([ring(0,.085,z),ring(.014,.099,z+face*.012),ring(.03,.112,z+face*.012)],ink,'rubber',false)
    surface([ring(.03,.112,z+face*.006),ring(.075,.13,z+face*.006),ring(.08,.13,z-face*.01)],enamel,'paint',false)
    for(let i=0;i<4;i++)for(const u of [-1,1]){
      const at=i<2?[x+u*w*.55,y+(i?1:-1)*(h+.022)]:[x+(i-2?1:-1)*(w+.022),y+u*h*.5]
      tube([[...at,z+face*.004],[...at,z+face*.011]],.008,anodized,'steel',6)
    }
  }
  for(const s of [-1,1]){
    // The open door hangs outside the aft window on this side.
    const holes=s===1?[pane.x]:[],x0=s===1?.99:-2.4,x1=s===1?2.4:-.99
    box([s*.9505,-.716,-.921],[.084,2.096,.129],0x41433d)
    pierced(x0,x1,holes,-.921,.129,lining)
    if(s===1)porthole(pane.x,-.8565,1)
    // Vertical frames, stringers and quilted blankets between them.
    for(const x of [1.09,2.02,2.3])box([s*x,-.67,-.838],[.05,2.0,.05],enamel,.011)
    for(const y of [-1.55,-.62]){
      box([s*1.68,y,-.842],[1.26,.045,.034],enamel,.008)
      for(let j=0;j<7;j++)tube([[s*(1.15+j*.18),y,-.826],[s*(1.15+j*.18),y,-.821]],.007,anodized,'steel',6)
    }
    for(let j=0;j<3;j++)box([s*(1.265+j*.31),-1.09,-.848],[.292,.83,.045],quilt,.021,'cloth')
    if(s===-1)for(let j=0;j<3;j++)box([s*(1.265+j*.31),-.19,-.848],[.292,.75,.045],quilt,.021,'cloth')
  }
  // First aid on the forward side, a fire bottle by the aft post.
  box([-1.47,-.33,-.79],[.36,.27,.1],0x5f6b4c,.024)
  box([-1.47,-.33,-.737],[.3,.2,.012],0xc9c6b7,.006)
  for(const [w,h] of [[.12,.036],[.036,.12]])box([-1.55,-.33,-.73],[w,h,.006],0xa52a21)
  marker('FIRST AID',[-1.405,-.33,-.7295],.155,.039,[0,0,0],'','#2c2f28')
  for(const d of [-1,1])box([-1.47+d*.12,-.193,-.76],[.04,.03,.03],0x8f8d80,.005,'steel')
  tube([[1.2,-1.42,-.735],[1.2,-1.03,-.735]],.062,0x8e2119,'paint',18)
  add(new T.SphereGeometry(.062,16,8),0x8e2119,[1.2,-1.03,-.735])
  tube([[1.2,-.98,-.735],[1.2,-.92,-.735]],.02,anodized,'steel',10)
  box([1.2,-.915,-.7],[.028,.018,.12],ink,.005,'rubber')
  for(const y of [-1.36,-1.13]){
    tube([[1.2,y-.012,-.735],[1.2,y+.012,-.735]],.067,graphite,'steel',18)
    box([1.2,y,-.795],[.1,.034,.07],graphite,.006)
  }

  // Aft wall: windows either side of four troop seats, folded away so
  // the stick has room to stand.
  pierced(-2.4,2.4,[-pane.x,pane.x],1.359,.102,lining)
  for(const s of [-1,1])porthole(s*pane.x,1.308,-1)
  for(const x of [-2.02,-1.232,1.232,2.02])box([x,-.67,1.288],[.05,2.0,.05],enamel,.011)
  for(const s of [-1,1]){
    box([s*1.625,-.62,1.292],[.76,.045,.034],enamel,.008)
    for(let j=0;j<2;j++)box([s*(1.44+j*.37),-1.12,1.297],[.35,.92,.045],quilt,.021,'cloth')
  }
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.609,hinge=deck+.44
    box([x,-.66,1.289],[.594,1.86,.05],0x4a4d43,.02,'cloth')
    // Woven back rest between two poles.
    for(const d of [-1,1])tube([[x+d*.283,deck+.01,1.225],[x+d*.283,hinge,1.222],[x+d*.283,.1,1.236],[x+d*.283,.2,1.262]],.0145,enamel,'steel')
    for(let j=-2;j<=2;j++)box([x+j*.103,-.6,1.223],[.058,1.02,.011],webbing,0,'cloth')
    for(let j=-5;j<=5;j++)box([x,-.6+j*.093,1.216],[.545,.05,.009],0x7c745b,0,'cloth')
    // The pan is up. Its canvas underside, frame and leg face the cabin.
    const pan=[[x-.262,hinge,1.187],[x-.262,hinge+.36,1.166],[x-.215,hinge+.41,1.163],[x+.215,hinge+.41,1.163],[x+.262,hinge+.36,1.166],[x+.262,hinge,1.187]]
    for(let k=1;k<pan.length;k++)tube([pan[k-1],pan[k]],.0135,anodized,'steel')
    for(const [px,py,pz] of pan.slice(1,-1))add(new T.SphereGeometry(.0135,8,6),anodized,[px,py,pz],[0,0,0],'steel')
    box([x,hinge+.2,1.177],[.505,.39,.022],canvas,.01,'cloth',[-.052,0,0])
    for(let j=-1;j<=1;j++)box([x+j*.15,hinge+.2,1.162],[.034,.392,.008],webbing,0,'cloth',[-.052,0,0])
    tube([[x-.2,hinge+.03,1.155],[x-.2,hinge+.29,1.142],[x-.17,hinge+.315,1.14],[x+.17,hinge+.315,1.14],[x+.2,hinge+.29,1.142],[x+.2,hinge+.03,1.155]],.0105,graphite,'steel')
    for(const d of [-1,1]){
      box([x+d*.271,hinge,1.2],[.034,.062,.06],graphite,.008)
      // Shoulder straps, clipped together over the folded pan.
      const strap=[[x+d*.13,.13,1.212],[x+d*.128,-.12,1.203],[x+d*.1,-.5,1.197],[x+d*.046,-.79,1.16],[x+d*.03,-.9,1.137],[x+d*.034,-1.06,1.133]]
      surface(strap.map(([x,y,z])=>[[x-.021,y,z],[x+.021,y,z]]),ink,'cloth')
      for(const a of [-.018,.018])tube(strap.map(([x,y,z])=>[x+a,y,z]),.0015,graphite,'cloth',5)
      box([x+d*.108,-.42,1.194],[.056,.034,.016],0x8f8d80,.004,'steel')
    }
    box([x,-.86,1.133],[.092,.068,.026],graphite,.008)
    box([x,-.86,1.119],[.036,.036,.006],0xa1392c,.004)
    marker(String(i+1),[x,.155,1.26],.13,.032,[0,PI,0])
  }

  // Bulkheads, padded below the ceiling frames, with lashed stowage.
  for(const s of [-1,1]){
    box([s*2.372,-.68,.24],[.066,2.12,2.24],0x6f7268)
    for(let i=0;i<4;i++){
      box([s*2.332,-.33,-.555+i*.522],[.08,1.1,.49],canvas,.034,'cloth')
      box([s*2.332,-1.28,-.555+i*.522],[.08,.74,.49],quilt,.034,'cloth')
    }
    for(const y of [.23,-.895])box([s*2.327,y,.23],[.06,.05,2.1],enamel,.01)
  }
  const crate=(s,z,y,h,deep,w)=>{
    box([s*(2.28-deep/2),y,z],[deep,h,w],0x3b4138,.022)
    box([s*(2.28-deep/2),y+h/2-.05,z],[deep+.008,.012,w+.008],ink,0,'rubber')
    for(const d of [-1,1]){
      box([s*(2.28-deep/2),y,z+d*w*.33],[deep+.018,h+.014,.042],webbing,.006,'cloth')
      box([s*(2.28-deep-.012),y+h*.2,z+d*w*.33],[.014,.05,.052],0x8f8d80,.004,'steel')
    }
    box([s*(2.28-deep-.006),y-h*.18,z],[.012,.026,.11],graphite,.005,'steel')
    marker(['STOWAGE','08 / 3'],[s*(2.28-deep-.004),y+h*.1,z],w*.56,.13,[0,-s*PI*.5,0])
  }
  for(const s of [-1,1]){
    // Clear of the flight deck door on the forward side.
    const zz=s===1?.93:.3
    crate(s,-.44,deck+.26,.52,.4,.62)
    crate(s,zz,deck+.33,.66,.44,s===1?.58:.68)
    // A bed roll on the low one, rope and a canvas bag on the other.
    const y=deck+.6,roll=Array.from({length:11},(_,j)=>Array.from({length:17},(_,i)=>{
      const a=i*PI/8,u=j/10*2-1,r=.115*(1-.12*u**8)*(1+.03*sin(a*3+u*4))
      return [s*2.09+cos(a)*r*1.1,y+.04+sin(a)*r,-.44+u*.3]
    }))
    surface(roll,s===1?0x6d6a4c:0x575d49,'cloth')
    for(const d of [-1,1]){
      surface([roll[d<0?0:10],roll[0].map(()=>[s*2.09,y+.04,-.44+d*.302])],0x4c4c38,'cloth')
      tube(Array.from({length:13},(_,i)=>[s*2.09+.131*cos(i*PI/6),y+.04+.12*sin(i*PI/6),-.44+d*.15]),.008,0x3b3427,'cloth',5)
    }
    const bag=Array.from({length:9},(_,j)=>Array.from({length:17},(_,i)=>{
      const a=i*PI/8,v=j/8,r=Math.sin(PI*(.1+.9*v))**.42,sq=k=>Math.sign(k)*Math.abs(k)**.7
      return [s*2.07+sq(cos(a))*.165*r,deck+.665+v*.27,zz+sq(sin(a))*.25*r*(1+.05*sin(a*2+v*6))]
    }))
    surface(bag,s===1?0x55583f:0x6a624a,'cloth')
    tube([[s*2.07,deck+.92,zz-.13],[s*2.05,deck+.975,zz-.08],[s*2.05,deck+.98,zz+.06],[s*2.07,deck+.92,zz+.12]],.011,0x3b3427,'cloth',6)
    // Cargo net pocket with rolled charts and a torch.
    for(let j=0;j<6;j++)tube([[s*2.275,-.16-j*.09,.62],[s*2.262,-.17-j*.09,.9],[s*2.275,-.16-j*.09,1.18]],.0042,webbing,'cloth',5)
    for(let j=0;j<7;j++)tube([[s*2.272,-.13,.62+j*.0933],[s*2.262,-.38,.62+j*.0933],[s*2.272,-.62,.62+j*.0933]],.0042,webbing,'cloth',5)
  }
  // Door to the flight deck.
  box([2.282,-.62,.24],[.014,1.72,.7],0x7b7e74,.004)
  for(const d of [-1,1])box([2.272,-.62,.24+d*.36],[.03,1.76,.03],enamel,.006)
  box([2.272,.25,.24],[.03,.03,.75],enamel,.006)
  box([2.262,-.62,.5],[.03,.12,.03],0x8f8d80,.006,'steel')
  marker('RESTRICTED',[2.272,-.289,.24],.44,.115,[0,-PI*.5,0],'#491d1b')
  const interior=finish('Airframe • troop compartment')
  // Ambient occlusion at the deck, ceiling and cargo wall. The aircraft
  // moves independently from the cached terrain shadow map.
  for(const part of interior.children){
    if(part.material===m.materials.lights)continue
    const {position:p,color:c}=part.geometry.attributes
    for(let i=0;i<c.count;i++){
      const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i)
      const shelter=Math.max(.23,1.03-.36*(z+.8)-.13*Math.max(0,x-.83))
      const seam=1-.56*Math.exp(-Math.abs(y-deck)*9)-.46*Math.exp(-Math.abs(y-.31)*10)
      const fade=shelter*seam
      c.setXYZ(i,c.getX(i)*fade,c.getY(i)*fade,c.getZ(i)*fade)
    }
  }
  return interior
}
