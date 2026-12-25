import * as T from 'three'
import {masonry,finishId as m} from '../urban-batch.js'
import {lathe,cushion} from './fittings.js'
import {log} from './timber.js'
import {rng} from '../land.js'

const {sin,cos,PI,abs,sqrt}=Math,tau=2*PI,sides=[-1,1]
const pine=m.pine,rust=m.rust,cloth=m.cloth,plain=30
const iron=0x464946,steel=0x757e79,zinc=0xb6b9ad,brass=0xc29c60,coal=0x292b29
const oak=0x986a44,cord=0xb49764,fir=[0xb58a5f,0x99734f,0xb68f69,0xa37a53,0xb99972]
const green=0x546454,red=0xb5462c,amber=0xd69a36,cream=0xe0d6b7
const wood=(i,t)=>t===3?steel:t===2?fir[i%5]:[oak,0x7b573b,0x876649][i%3]
const stock=t=>t===3?rust:pine

// All stations face +Z. Build-mesh copies these normalized buffers into
// its chunk and applies the local pivot of each moving part separately.
function cut(draw){
  const k=masonry()
  draw(k)
  return k.finish({add(){}},null,'Station pattern').geometry
}
function bolt(k,x,y,z,r=.017,s=1,c=zinc){
  const rim=(radius,depth)=>Array.from({length:6},(_,i)=>[
    x+radius*cos(i*PI/3),y+radius*sin(i*PI/3),z+s*depth
  ])
  k.face(rim(r*1.35,.001),plain,coal,s<0)
  k.face(rim(r,.004),plain,c,s<0)
  k.face(rim(r*.52,.005),plain,steel,s<0)
}
function bend(k,points,r,c,tile=plain,n=7){
  for(let i=1;i<points.length;i++)k.pipe(points[i-1],points[i],r,c,n,r,tile)
}
function tie(k,x,y,z,r,c=cord){
  for(let j=0;j<3;j++)lathe(k,x,y+j*.021,z,[[0,r-.005],[.005,r],[.016,r],[.022,r-.005]],c,cloth,10)
}
function disc(k,x,y,z,r,c,tile=plain,n=16){
  k.face(Array.from({length:n},(_,i)=>{
    const a=tau*i/n
    return [x+r*sin(a),y,z+r*cos(a),.5+.49*sin(a),.5+.49*cos(a)]
  }),tile,c)
}
function dryingRack(k,t,v){
  const color=wood(v,t),tile=stock(t)
  for(const s of sides){
    const x=s*1.028
    for(const a of sides){
      const foot=[x,.022,a*.594],top=[x,1.941,-a*.061]
      if(t===1)log(k,foot,top,.062,v+3+(s+1)*2+a)
      else k.pipe(foot,top,.058,color,8,.055,tile)
      k.box(x,0,a*.594,.149,.07,.16,t===1?oak:iron,tile)
    }
    k.box(x,.572,0,.088,.078,.942,color,tile)
    tie(k,x,1.698,0,.098,t===3?steel:cord)
    k.pipe([x,.596,.41],[x*.626,1.42,.122],.031,color,7,.031,tile)
  }
  log(k,[-1.212,1.799,0],[1.212,1.799,0],.065,5+v)
  for(const s of sides){
    const y=s>0?1.339:1.54,z=s*(.594-.341*(y-.022))
    const span=x=>[x,y-.037*(1-x*x),z]
    bend(k,Array.from({length:11},(_,i)=>span(i*.209-.045-1)),.012,t===3?steel:cord,cloth,5)
    for(let i=0;i<6;i++){
      const x=(i-2.5)*.304+.072*s,[,h]=span(x)
      // Individual S hooks turn through the line and pierce the dried end.
      bend(k,[[x,h-.049,z-.033],[x,h+.028,z-.019],[x,h+.027,z+.023],[x,h-.096,z+.039],
        [x,h-.121,z],[x,h-.108,z-.026]],.008,steel,plain,5)
      if((i+v+s+2)%5===0)continue
      const len=.331+.177*sin(i*14.3+v+s)+.112*(s<0)
      k.grid(10,6,cloth,[0x783725,0x9d4931,0x793324][(v+i)%3],(u,v)=>{
        const a=tau*u+v*.61,w=.062*(.67+.3*sin(PI*v)+.16*sin(v*13+i))
        return [x+sin(a)*w+.022*sin(v*6+i),h-.078-len*v+.026*sin(a)*v**6,
          z+.024*cos(a)+.041*sin(v*4+i),.79+.18*sin(3*a+v)+(u<.13?.35:0)]
      },true)
    }
  }
}
function smoker(k,t,v,moves){
  const color=t===1?0x76523c:t===2?0x805443:0x59635e
  for(const s of sides){
    for(const a of sides)k.box(.374*s,0,.314*a,.087,.238,.086,iron,rust)
    for(let i=0;i<6;i++)k.box(s*.406,.202,(i-2.5)*.123,.053,1.319,.119,
      t===1?wood(i+v,t):color,t===1?pine:rust)
    k.box(s*.398,.182,.362,.086,1.381,.072,steel,rust)
    for(let j=0;j<7;j++)bolt(k,s*.4,.261+j*.2,.399,.012)
  }
  k.box(0,.199,-.351,.788,1.347,.044,coal,rust)
  for(const h of [.174,.46,1.502])k.box(0,h,0,.896,.056,.793,iron,rust)
  k.box(0,.219,.348,.74,.24,.081,0x514b44,rust)
  for(let j=-3;j<=3;j++)k.box(j*.071,.256,.391,.042,.128,.009,coal)
  k.box(0,.218,.418,.674,.029,.106,steel,rust)
  for(let j=0;j<2+t;j++){
    const y=.611+j*.185
    for(const s of sides)k.box(0,y,.299*s,.743,.023,.018,zinc)
    for(let i=-5;i<=5;i++)k.pipe([i*.065,y,-.309],[i*.065,y,.31],.008,iron,5)
  }
  lathe(k,.184,1.555,-.128,[[0,.152],[.051,.142],[.079,.102],[.509,.102],
    [.526,.112],[.556,.112],[.557,.087],[.454,.087]],iron,rust,16)
  for(const s of sides)k.pipe([.184+.088*s,2.092,-.128],[.184+.088*s,2.229,-.128],.012,steel)
  lathe(k,.184,2.198,-.128,[[0,.169],[.029,.169],[.104,.027],[.104,.001]],steel,rust,16)
  for(const y of [.639,1.284])k.pipe([-.367,y,.414],[-.367,y+.142,.414],.026,zinc,9)
  const door=cut(d=>{
    d.box(.364,0,0,.728,.982,.057,iron,rust)
    d.box(.364,.043,.026,.646,.9,.02,color,rust)
    d.box(.364,.416,.042,.29,.091,.007,steel)
    d.wall(.364,.427,.047,.251,.065,m.warning)
    for(const h of [.132,.777]){
      d.box(.119,h,.034,.251,.074,.02,steel,rust)
      for(const x of [.072,.194])bolt(d,x,h+.035,.044)
      d.pipe([.628,h,.03],[.628,h,.133],.017,steel)
    }
    d.pipe([.628,.132,.133],[.628,.777,.133],.022,oak,10,.022,pine)
    for(const x of [.032,.697])for(let i=0;i<7;i++)bolt(d,x,.032+i*.152,.03,.012)
  })
  moves.push({geometry:door,x:-.367,y:.517,z:.414,axis:'y',angle:-PI*.55})
}
function workbench(k,t,v){
  for(const s of sides){
    for(const a of sides){
      const x=s*.914,z=a*.351
      k.box(x,0,z,.13,.898,.129,wood(2+v+s,t),stock(t))
      k.box(x,0,z,.148,.094,.148,iron,rust)
      k.pipe([x,.477,z],[s*.571,.839,z],.052,wood(v,t),6,.052,stock(t))
    }
    k.box(0,.731,s*.374,1.976,.141,.095,wood(v+1,t),stock(t))
    k.box(s*.904,.148,0,.11,.096,.831,wood(v,t),stock(t))
    k.box(s*.916,.863,-.399,.097,.948,.078,wood(v,t),stock(t))
    for(const x of [-.917,.917])bolt(k,x,.795,.423*s,.021,s)
  }
  for(let j=0;j<6;j++){
    k.box(0,.856,(j-2.5)*.156,2.137,.089,.151,fir[(j+v)%5],pine)
    k.box(0,.24,(j-2.5)*.119,1.795,.052,.112,fir[(j+3)%5],pine)
  }
  k.box(0,1.014,-.381,1.799,.702,.041,t===3?0x797970:0x956843,t===3?rust:pine)
  for(let j=0;j<7;j++)for(let i=-9;i<=9;i++){
    const x=i*.089,y=1.095+.089*j
    k.wall(x,y,-.359,.015,.015,plain,0x43382c)
  }
  // Ring spanners hang by the box ends. The last two pegs hold a saw.
  for(let i=0;i<5;i++){
    const x=-.712+.178*i,y=1.544
    k.pipe([x,y,-.368],[x,y,-.281],.012,brass)
    const rim=j=>[x+.04*sin(j*PI/5),y-.027+.04*cos(j*PI/5),-.315]
    bend(k,Array.from({length:11},(_,j)=>rim(j)),.011,zinc,plain,5)
    const end=y-.375+.033*i
    k.pipe([x,y-.066,-.315],[x,end,-.315],.017,steel)
    for(const a of sides)k.pipe([x,end+.014,-.315],[x+a*.039,end-.046,-.315],.016,zinc)
  }
  k.wall(.484,1.459,-.319,.503,.137,plain,zinc)
  for(let i=0;i<17;i++){
    const x=.233+i*.029
    k.face([[x,1.461,-.318],[x+.01,1.436,-.318],[x+.029,1.461,-.318]],plain,zinc)
  }
  k.box(.193,1.404,-.317,.133,.206,.055,oak,pine)
  k.box(.194,1.439,-.288,.068,.112,.003,coal)
  for(const x of [.222,.667])k.pipe([x,1.428,-.363],[x,1.428,-.286],.011,brass)
  // Bench vise, swivel base, bright replaceable jaws and sliding tommy bar.
  lathe(k,-.65,.942,.252,[[0,.147],[.036,.147],[.068,.108],[.069,.001]],iron,rust,16)
  k.box(-.65,1.007,.323,.189,.084,.538,0x44616a,rust)
  for(const z of [.292,.491]){
    k.box(-.65,1.05,z,.217,.137,.077,0x4d7378,rust)
    k.box(-.65,1.174,z,.24,.038,.086,zinc)
  }
  k.pipe([-.65,1.054,.483],[-.65,1.054,.666],.033,steel,10)
  k.pipe([-.761,.967,.647],[-.528,1.153,.647],.013,zinc)
  for(const a of sides)k.pipe([-.645+a*.105,1.06+a*.084,.647],[-.645+a*.121,1.06+a*.097,.647],.022,iron)
  for(let i=0;i<t+1;i++)k.box(.486,.293+i*.073,.054,.594,.066,.267,fir[i],pine)
}
function cistern(k,t,v,moves){
  for(const s of sides){
    for(const a of sides){
      k.box(.454*s,0,.454*a,.162,.661,.162,wood(v,t),stock(t))
      k.box(.454*s,0,.454*a,.189,.113,.189,iron,rust)
    }
    k.box(.454*s,.491,0,.168,.118,1.347,wood(v+1,t),stock(t))
    k.box(0,.103,.463*s,1.02,.105,.131,wood(v,t),stock(t))
    k.pipe([-.454*s,.184,.482*s],[.454*s,.543,.482*s],.053,wood(v+2,t),6,.053,stock(t))
  }
  for(let i=-3;i<=3;i++)k.box(0,.599,i*.19,1.395,.085,.187,fir[(i+v+4)%5],pine)
  const n=24
  for(let i=0;i<n;i++){
    const tile=t===3?rust:pine
    k.grid(4,5,tile,t===3?0x70847e:fir[(i+v)%5],(u,v)=>{
      const a=tau*(i+u)/n,r=.601+.031*sin(v*PI)-(u===0||u===1?.005:0)
      return [r*sin(a),.684+1.152*v,r*cos(a),u===0||u===1?.58:1,v,.15*(i%6+u)]
    })
  }
  lathe(k,0,.684,0,[[1.152,.604],[1.159,.572],[1.147,.557],[.043,.553],[.04,.001]],oak,stock(t),n)
  for(const h of [.043,.322,.84,1.072]){
    const r=.611+.031*sin(h*PI/1.152)
    lathe(k,0,.684+h,0,[[0,r-.014],[.007,r],[.054,r],[.06,r-.013]],iron,rust,n)
    bolt(k,0,.713+h,r)
  }
  k.pipe([0,.894,.574],[0,.894,.803],.042,brass,10)
  k.pipe([0,.935,.789],[0,.781,.789],.036,brass,10)
  k.pipe([0,.894,.716],[0,1.031,.716],.019,iron)
  for(let i=0;i<6;i++){
    const pt=j=>[.084*sin(j*PI/3),1.027,.716+.084*cos(j*PI/3)]
    k.pipe(pt(i),pt(i+1),.013,red,7)
    if(i%2)k.pipe([0,1.027,.716],pt(i),.008,red)
  }
  moves.push({geometry:cut(k=>disc(k,0,0,0,.554,0x8bbdca,m.glass,24)),axis:'level',x:0,y:.732,z:0})
}

function garden(k,t,v){
  const random=rng(407+v),h=.266+.056*t
  for(const s of sides){
    for(const a of sides){
      k.box(s*1.204,0,a*.754,.135,h+.083,.137,wood(v,t),stock(t))
      k.box(s*1.204,h+.034,a*.754,.147,.021,.149,iron,rust)
      for(const y of [.073,h-.061])bolt(k,s*1.204,y,a*.824,.019,a)
    }
    for(let j=0;j<3;j++){
      k.box(0,h*j/3,.765*s,2.409,h/3-.004,.064,fir[(j+v)%5],pine)
      k.box(s*1.203,h*j/3,0,.064,h/3-.004,1.48,fir[(j+v+1)%5],pine)
    }
    k.box(0,h,.765*s,2.311,.027,.104,wood(v,t),stock(t))
  }
  const soil=(x,z)=>h-.062+.041*cos(z*tau/.346)+.009*sin(x*21+z*14)
  k.grid(22,44,7,0x57402a,(u,v)=>{
    const x=(u-.5)*2.355,z=(.5-v)*1.48
    return [x,soil(x,z)+.016*random(),z,.78+.22*cos(z*tau/.346)+.17*random()]
  })
  for(let row=-1;row<=1;row++)for(let i=-4;i<=4;i++){
    const x=i*.244+.044*random(),z=row*.346+.023*random(),y=soil(x,z)
    for(let j=0;j<5;j++){
      const a=j*2.4+random()*.5,len=.054+.052*random(),rise=(.077+.08*random())*(1+.14*t)
      const point=(u,v)=>{
        const r=u*len,w=(v-.5)*(.001+.056*sin(PI*u)),b=r*cos(a)-w*sin(a),d=r*sin(a)+w*cos(a)
        return [x+b,y+rise*sin(u*2.09)+abs(w)*.5,z+d,.61+.48*u+(v===.5?.17:0)]
      }
      for(const side of [true,false])k.grid(3,2,cloth,[0x63833b,0x86a445,0x536932][(i+j+5)%3],point,side)
    }
  }
  for(const z of [-.34,0,.34]){
    k.box(1.109,h-.079,z,.03,.261,.024,oak,pine)
    k.box(1.109,h+.142,z,.141,.072,.016,cream,pine)
    k.wall(1.109,h+.166,z+.009,.093,.029,m.print,green)
  }
}
function generator(k,t,v){
  const tank=[0xb95029,0xd18a2e,0xbc4025,0x77845b][v%4]
  for(const s of sides){
    const z=s*.313
    bend(k,[[-.42,.057,z],[-.512,.095,z],[-.53,.17,z],[-.53,.632,z],[-.498,.692,z],
      [-.43,.718,z],[.43,.718,z],[.51,.683,z],[.53,.592,z],[.53,.124,z],[.461,.057,z],[-.42,.057,z]],.032,iron)
    for(const x of [-.391,.391])k.box(x,0,z,.159,.059,.092,coal)
    for(const h of [.097,.669])k.pipe([s*.487,h,-.315],[s*.487,h,.315],.029,steel,8)
  }
  k.box(0,.086,0,.977,.053,.58,steel,rust)
  lathe(k,0,.528,0,[[0,.434,.263],[.019,.454,.286],[.134,.454,.286],[.165,.429,.259],
    [.168,.001,.001]],tank,rust,24,.21)
  k.wall(-.217,.582,.289,.307,.079,m.diesel)
  lathe(k,-.216,.695,0,[[0,.083],[.036,.081],[.043,.063],[.043,.001]],iron,plain,12)
  for(const s of sides)k.box(.312*s,.535,0,.056,.167,.574,iron,rust)
  k.box(-.214,.136,-.033,.409,.389,.412,iron,rust)
  for(let i=0;i<7;i++)k.box(-.204,.215+i*.038,-.078,.424,.014,.357,steel)
  // Concentric starter shroud, vent slots and pull handle.
  const x=-.218,y=.326
  for(const [z,r,c] of [[.218,.173,tank],[.238,.146,coal],[.253,.072,zinc]]){
    k.pipe([x,y,z-.055],[x,y,z],r,c,20)
    k.pipe([x,y,z],[x,y,z+.004],r,c,20,.001)
  }
  for(let i=0;i<14;i++){
    const a=i*tau/14,p=r=>[x+r*sin(a),y+r*cos(a),.243]
    k.pipe(p(.061),p(.148),.008,steel,5)
  }
  k.pipe([-.361,.414,.207],[-.454,.484,.213],.01,coal)
  k.box(-.45,.466,.218,.031,.068,.039,iron)
  k.pipe([.029,.317,0],[.417,.317,0],.182,steel,16,.173,rust)
  for(let i=0;i<8;i++)k.box(.068+.045*i,.155,0,.012,.334,.344,iron)
  k.box(.236,.215,.219,.408,.292,.102,coal)
  k.wall(.235,.24,.271,.371,.248,plain,0x626b62)
  for(const x of [.144,.322]){
    k.pipe([x,.302,.269],[x,.302,.299],.047,iron,12,.041)
    k.pipe([x,.302,.299],[x,.302,.301],.041,coal,12,.001)
    for(const a of sides)k.box(x+a*.014,.293,.301,.008,.022,.003,zinc)
  }
  k.wall(.156,.393,.273,.124,.069,m.glass,cream)
  k.box(.334,.399,.274,.073,.053,.024,red)
  k.box(.017,.321,-.272,.434,.148,.093,iron,rust)
  for(let j=0;j<5;j++)k.box(.004,.333+j*.025,-.322,.361,.01,.016,steel)
  bend(k,[[-.159,.413,-.284],[-.314,.413,-.356],[-.472,.413,-.356]],.037,coal)
  if(t>1)for(const s of sides)k.box(.462*s,.191,-.057,.024,.326,.355,green,rust)
  if(t===3)k.box(0,.719,.301,.788,.018,.049,amber)
}
function floodlight(k,t,v){
  const h=1.68+.224*t,paint=v%2?0xdc8925:amber
  for(let i=0;i<3;i++){
    const a=tau*i/3+.62,p=(r,y)=>[r*sin(a),y,r*cos(a)]
    k.pipe(p(.691,.041),p(.038,.933),.033,paint,8,.028)
    k.pipe(p(.48,.329),p(0,.421),.014,steel)
    k.pipe(p(.691,0),p(.691,.061),.059,coal,8)
  }
  lathe(k,0,.23,0,[[0,.054],[.744,.054],[.765,.039],[1.205,.039],[1.232,.026],[h-.226,.026]],zinc)
  for(const y of [.38,.876,1.378]){
    lathe(k,0,y,0,[[0,.073],[.086,.073],[.091,.033]],iron)
    k.box(.071,y+.027,.007,.079,.028,.024,red)
  }
  k.box(0,h,0,1.12,.058,.066,paint)
  for(const a of sides){
    const x=.307*a
    for(const s of sides){
      k.box(x+.218*s,h+.047,0,.028,.242,.042,steel)
      k.pipe([x+.183*s,h+.266,0],[x+.246*s,h+.266,0],.031,iron,7)
    }
    k.box(x,h+.109,-.024,.4,.315,.215,paint,rust)
    for(let j=-3;j<=3;j++)k.box(x+j*.046,h+.145,-.142,.017,.226,.043,iron)
    k.box(x,h+.12,.089,.381,.296,.029,iron)
    k.wall(x,h+.139,.106,.337,.253,m.glass,0xf8dda0)
    k.pipe([x-.147,h+.264,.119],[x+.147,h+.264,.119],.019,0xfff1c5,9)
    for(let j=-2;j<=2;j++)k.box(x+j*.065,h+.129,.138,.007,.271,.008,steel)
    for(const s of sides)k.box(x,h+.265+.125*s,.139,.358,.008,.008,steel)
    bend(k,[[x,h+.19,-.157],[x,h-.049,-.101],[a*.071,h-.162,-.069],[0,h-.281,-.045]],.009,coal)
  }
  bend(k,[[0,h-.278,-.043],[-.079,1.19,-.013],[.052,.61,.018],[.08,.048,.11],[.42,.012,.202]],.012,coal)
}
function alarm(k,t,v){
  for(const s of sides){
    const x=s*1.176
    log(k,[x,0,0],[x,.996,0],.077,17+v+s)
    tie(k,x,.718,0,.084,t>1?zinc:cord)
    if(t>1)k.box(x,0,0,.168,.152,.169,iron,rust)
    if(t===3)lathe(k,x,.956,0,[[0,.093],[.057,.093],[.077,.001]],red,rust)
  }
  const line=x=>[x,.701+.038*(x/1.176)**2,.074]
  bend(k,Array.from({length:9},(_,i)=>line((i-4)*.294)),.006,zinc)
  for(let i=-1;i<=1;i++){
    const x=i*.166,y=.292+.064*cos(i*4+v*2)
    for(const s of sides)k.pipe(line(x),[x+s*.068,y+.208,.074],.0045,steel,5)
    lathe(k,x,y,.074,[[0,.075],[.214,.075],[.215,.07],[.031,.07],[.029,.001]],zinc,rust,16)
    for(const h of [.003,.042,.064,.143,.165,.207])lathe(k,x,y+h,.074,[[0,.078],[.008,.078]],steel,plain,16)
    if(i!==0)lathe(k,x,y+.076,.074,[[0,.076],[.058,.076]],i===1?red:cream,cloth,16)
  }
}
function campfire(k,t,v){
  const random=rng(413+v)
  disc(k,0,.014,0,.528,0x40372f,rust)
  for(let i=0;i<14;i++){
    const a=tau*i/14,x=.554*cos(a),z=.554*sin(a),h=.148+.083*random()
    k.grid(10,5,7,[0x8b8a6d,0x7c8065,0xa7a291][i%3],(u,v,j,l)=>{
      const r=[.095,.135,.141,.123,.069,.004][l]*(1+.16*sin(a+u*PI*8+3*l))
      return [x+r*sin(tau*u),h*v*(1+.085*sin(3*a+tau*u)),z+r*cos(tau*u),.54+.55*v,.18*u,.15*v]
    })
  }
  for(let i=0;i<42;i++){
    const a=i*2.4,r=sqrt(random())*.397,x=sin(a)*r,z=cos(a)*r
    lathe(k,x,.015,z,[[0,.043],[.014,.063],[.031,.046],[.04,.002]],i%4?0x943b21:0xf99032,rust,6)
  }
  for(let j=0;j<4;j++){
    const a=j*1.71+.123*v,x=.411*sin(a),z=.411*cos(a)
    log(k,[-x,.112+.068*j,-z],[x,.114+.072*j,z],.071,10+j,false,j<2)
  }
  const h=1.164+.082*t
  for(let i=0;i<3;i++){
    const a=i*tau/3+PI,x=sin(a),z=cos(a)
    k.pipe([x*.824,.016,z*.824],[-x*.073,h+.14,-z*.073],.025,iron,8)
    k.pipe([x*.824,0,z*.824],[x*.824,.045,z*.824],.052,steel)
  }
  tie(k,0,h-.046,0,.064,steel)
  bend(k,[[0,h,.014],[0,.717,.014],[.023,.656,.014],[.084,.668,.014],[.082,.729,.014]],.013,iron)
  for(let i=0;i<5;i++)lathe(k,0,.754+i*.063,.014,[[0,.019],[.027,.019]],steel)
}
function leanto(k,t,v){
  const color=[0x556947,0x7b7753,0x46635e,0x4e6574][v%4],width=1.166
  for(const s of sides){
    const x=s*width
    log(k,[x,0,.821],[x,1.744,.821],.064,10+v+s)
    log(k,[x,.048,-1.053],[x,1.71,.861],.059,15+v+s)
    log(k,[x,.046,-1.034],[x,.051,.913],.058,8+v+s)
    tie(k,x,1.568,.821,.09)
    for(const a of sides){
      const p=[s*1.374,.027,a*1.208]
      k.pipe([x,a<0?.127:1.74,a<0?-1.021:.834],p,.012,cord,5)
      k.pipe(p,[s*1.405,.2,a*1.257],.024,wood(v,t))
    }
  }
  log(k,[-1.308,1.657,.818],[1.308,1.657,.818],.073,v+2)
  const sheet=(u,v)=>{
    const a=2*u-1,z=-1.166+2.164*v
    const crease=.019*cos(12*a+5*v)+.014*cos(a*26-v*6)
    const y=.076+1.796*v-.091*(1-a*a)*sin(PI*v)+crease-.151*v**29
    return [a*1.312,y,z,.88+crease*4-.18*abs(a)**16]
  }
  for(const flip of [true,false])k.grid(28,20,cloth,color,sheet,!flip)
  for(const u of [0,1,.5])bend(k,Array.from({length:17},(_,i)=>sheet(u,i/16).slice(0,3)),.013,cord,cloth,5)
  log(k,[-1.162,.059,.557],[1.161,.059,.557],.067,31)
  // Overlapping fans of dry needles, cut tips toward the open side.
  for(let i=0;i<5;i++){
    const z=-.556+i*.227
    log(k,[-1.109,.034,z],[1.108,.041,z+.021],.044,43+i)
  }
  k.grid(24,12,m.bark,0x796b46,(u,v)=>[
    (u-.5)*2.152,.079+.018*cos(12*PI*v)+.012*sin(28*u+5*v),.496-1.141*v,.8+.15*sin(u*67+v*3)
  ])
  const random=rng(721+v)
  for(let i=0;i<56;i++){
    const x=(i%14-6.5)*.151,z=Math.floor(i/14)*.248-.591,y=.076+random()*.044
    k.pipe([x,y,z],[x+.041,y+.019,z+.324],.009,oak,5,.004)
    for(let j=0;j<5;j++){
      const w=(j-2)*.057,r=j%2?.154:.222
      k.face([[x,y,z+.021,0,0],[x+w-.043,y+.025,z+.19,0,.6],[x+w,y+.044+random()*.066,z+.15+r,1,1],
        [x+w+.048,y+.021,z+.149,1,.4]],cloth,[0x736b41,0x536038,0x847449][(i+j)%3])
    }
  }
  if(t>1)cushion(k,-.814,.166,.084,.368,.134,.644,0xb0a077,v)
  if(t===3)for(const a of sides)k.box(a*width,0,.821,.152,.228,.151,iron,rust)
}
function bunk(k,t,v){
  for(const s of sides){
    for(const a of sides){
      const x=.477*s,z=a*1.013,height=a<0?.883:.598
      log(k,[x,0,z],[x,height,z],.071,7+v+a+2*s)
      if(t>1)k.box(x,0,z,.149,.114,.15,iron,rust)
      for(const y of [.252,.349])bolt(k,x,y,z+a*.069,.018,a)
    }
    k.box(.477*s,.208,0,.096,.184,1.966,wood(v+1,t),stock(t))
    k.box(0,.228,1.013*s,.917,.168,.089,wood(v+2,t),stock(t))
  }
  for(let i=-5;i<=5;i++)k.box(0,.373,i*.172,.916,.044,.155,fir[(i+5+v)%5],pine)
  for(const y of [.54,.697])k.box(0,y,-1.013,.873,.132,.073,oak,pine)
  cushion(k,0,.404,0,.914,.147,1.934,0xcfc3a7,v)
  cushion(k,0,.517,-.678,.781,.168,.436,cream,v+.31,.019)
  for(let i=0;i<3;i++)cushion(k,-.043+.018*i,.522+i*.047,.552,.834,.074,.58,i===1?0x685644:0x795442,i)
  k.grid(20,15,m.plaid,0xa17455,(u,v)=>{
    const a=u*2-1,b=v*2-1,wave=.012*sin(a*14+2*b)+.008*cos(b*9-11*a)
    return [.422*a,.701+wave-.072*a**8-.049*b**8,.54-.294*b,.92+wave*4]
  })
}

const stations={dryingRack,smoker,workbench,cistern,garden,generator,floodlight,alarm,campfire,leanto,bunk}
export const STATION_KINDS=Object.keys(stations)
export function stationPattern(kind,tier=1,variant=0){
  if(!Object.hasOwn(stations,kind))throw Error('Unknown station '+kind)
  const moves=[],main=cut(k=>stations[kind](k,tier,variant,moves))
  main.computeBoundingBox()
  // Roundwood has an irregular radius, so seat its lowest chip on the floor.
  const dy=-main.boundingBox.min.y
  if(dy){
    main.translate(0,dy,0)
    for(const move of moves)move.y+=dy
  }
  return {main,moves}
}

function trailerFrame(k){
  // A ladder chassis under the planks. The drawbars converge on the
  // ball at the front (-Z), matching the Fjord's driving direction.
  for(const s of sides){
    k.box(.557*s,.393,.46,.101,.139,2.304,iron,rust)
    k.pipe([.557*s,.456,-.657],[0,.456,-1.481],.069,steel,8,.069,rust)
    k.box(.637*s,.496,.46,.083,.12,2.317,green,rust)
    for(const z of [-.536,.026,.998,1.476]){
      k.box(s*.641,.476,z,.094,.219,.128,iron,rust)
      k.box(s*.641,.633,z,.063,1.006,.079,green,rust)
      k.box(s*.641,1.604,z,.072,.05,.088,amber)
      k.box(s*.641,.699,z,.078,.022,.082,zinc)
      for(const a of sides)bolt(k,s*.641,.567,z+.066*a,.016,a)
    }
    // Quarter-elliptic leaves and the axle clamp.
    for(let j=0;j<3;j++)k.grid(1,10,rust,iron,(u,v)=>{
      const a=2*v-1
      return [s*.543+(u-.5)*.094,.304+.09*a*a+.014*j,.564-a*(.333+j*.061)]
    })
    for(const z of [.126,1.002])k.box(s*.543,.341,z,.099,.101,.094,steel)
    k.box(s*.543,.279,.564,.111,.117,.119,coal)
    for(const z of [-.54,1.448])k.box(s*.684,.522,z,.014,.066,.121,amber,m.glass)
    // Pressed mudguards with a folded outer lip and trailing rubber flap.
    const rim=[[-.475,.472],[-.391,.646],[-.273,.741],[.263,.741],[.382,.652],[.459,.468]]
    const edge=(i,x,h=0)=>[s*x,rim[i][1]+h,.564+rim[i][0]]
    for(let i=1;i<rim.length;i++){
      const p=i-1
      for(const dir of [true,false])k.face([edge(p,.663),edge(p,.933),edge(i,.933),edge(i,.663)],rust,steel,dir)
      k.panel(edge(p,.933,-.052),edge(p,.933),edge(i,.933),edge(i,.933,-.052),rust,iron)
      k.panel(edge(i,.933,-.052),edge(i,.933),edge(p,.933),edge(p,.933,-.052),rust,iron)
    }
    k.box(.803*s,.168,1.027,.227,.322,.028,coal,cloth)
    k.box(.803*s,.421,1.047,.234,.044,.019,zinc)
    for(const dx of [-.076,.076])bolt(k,.803*s+dx,.441,1.06,.012)
    // Tail lamps protected by the rear crossmember.
    k.box(.521*s,.373,1.621,.278,.153,.079,coal)
    k.box(.49*s,.396,1.666,.155,.106,.029,red,m.glass)
    k.box(.61*s,.396,1.666,.072,.106,.029,amber,m.glass)
    k.box(.526*s,.416,1.683,.216,.009,.006,0xffbb79)
  }
  for(const z of [-.653,-.032,.563,1.116,1.569])k.box(0,.432,z,1.281,.106,.081,steel,rust)
  for(let i=-4;i<=4;i++)k.box(i*.132,.53,.46,.129,.061,2.21,fir[(i+5)%5],pine)
  for(const z of [-.467,1.353])k.box(0,.589,z,1.236,.044,.094,iron,rust)
  for(let i=0;i<3;i++)k.box(0,.661+i*.147,-.568,1.233,.139,.054,fir[i],pine)
  k.box(0,.396,1.636,.472,.161,.021,iron)
  k.wall(0,.419,1.648,.397,.102,m.plate)
  k.pipe([-.827,.332,.564],[.827,.332,.564],.058,iron,10)
  k.box(0,.405,-1.455,.117,.106,.331,zinc,rust)
  lathe(k,0,.398,-1.632,[[0,.069,.091],[.023,.077,.095],[.092,.057,.084],[.113,.009,.016]],steel,plain,14)
  k.box(0,.502,-1.567,.061,.047,.16,iron)
  k.pipe([-.055,.533,-1.545],[.055,.533,-1.545],.017,brass,8)
  k.pipe([0,.551,-1.553],[0,.594,-1.426],.019,zinc,8)
  k.box(0,.575,-1.413,.078,.036,.074,coal)
  for(const s of sides){
    const chain=Array.from({length:11},(_,i)=>[s*(.226-.017*i),.437-.192*sin(PI*i/10),-1.122-i*.047])
    bend(k,chain,.011,iron,plain,5)
    for(let i=1;i<10;i+=2){
      const [x,y,z]=chain[i]
      k.pipe([x-.013,y,z],[x+.013,y,z],.018,zinc,6)
    }
  }
}
// One local axle pivot for both tires. The tread and sidewall follow the
// same radius, and the recesses between rim, wheel nuts and hub are open.
function trailerWheels(k){
  for(const s of sides){
    const center=.793
    const turn=(rows,tile,c)=>{
      k.grid(36,rows.length-1,tile,c,(u,v,i,j)=>{
        const [x,r,l=1]=rows[j]
        return [s*(center+x),r*cos(u*tau),r*sin(u*tau),l]
      },s<0)
    }
    turn([[-.089,.181],[-.106,.212],[-.112,.261],[-.098,.306],[-.073,.324],
      [.073,.324],[.098,.306],[.112,.261],[.107,.222],[.094,.183]],cloth,0x303330)
    turn([[-.081,.002],[-.087,.182],[.096,.187],[.109,.18],[.098,.164],
      [.057,.147,.56],[.065,.102,.64],[.094,.073],[.098,.001]],rust,zinc)
    for(const r of [.204,.24,.269])turn([[.11,r-.004],[.115,r],[.11,r+.004]],plain,coal)
    for(let j=0;j<30;j++)for(const d of sides){
      const point=(u,v,r)=>{
        const a=tau*(j+u+.24*d*v)/30
        return [s*(center+d*(.004+v*.083)),r*cos(a),r*sin(a)]
      }
      const lug=(u,v)=>point(u,v,.332)
      k.face([lug(-.32,0),lug(.32,0),lug(.32,1),lug(-.32,1)],cloth,j%3?0x3a3b36:0x333430,s*d<0)
      for(const a of sides)k.face([point(.32*a,0,.322),point(.32*a,1,.322),lug(.32*a,1),lug(.32*a,0)],plain,coal,s*d*a<0)
    }
    for(let j=0;j<6;j++){
      const p=(x,r)=>[s*(center+x),r*cos(j*PI/3),r*sin(j*PI/3)]
      k.pipe(p(.058,.127),p(.069,.127),.024,coal,9,.002)
      k.pipe(p(.081,.078),p(.111,.078),.012,iron,6)
      k.pipe(p(.111,.078),p(.113,.078),.012,steel,6,.001)
    }
    turn([[.089,.054],[.126,.052],[.133,.041],[.134,.001]],plain,iron)
  }
}
const cargoName='Fjord · pine cargo'
export function setTrailerLogs(trailer,count){
  const logs=trailer.getObjectByName(cargoName)
  const n=Number.isFinite(count)?Math.min(20,Math.max(0,Math.floor(count))):0
  if(n!==logs.count){
    logs.count=n
    logs.visible=n>0
    logs.computeBoundingBox()
    logs.computeBoundingSphere()
  }
  return n
}
export function createLogTrailerModel(material){
  material??=new T.MeshStandardMaterial({vertexColors:true,roughness:.85})
  const root=new T.Group()
  root.name='Log & Cargo Trailer'
  root.userData.hitch={x:0,y:.456,z:-1.632}
  const frame=new T.Mesh(cut(trailerFrame),material)
  frame.name='Fjord · chassis'
  const wheels=new T.Mesh(cut(trailerWheels),material)
  wheels.name='Fjord · axle'
  wheels.position.set(0,.332,.564)
  // Pre-position the full load once. Changing the count only changes the
  // visible prefix of the instance buffer. Each course fills centre out.
  const timber=cut(k=>log(k,[0,0,-.952],[0,0,.952],.123,47,false,false,16))
  const logs=new T.InstancedMesh(timber,material,20),pose=new T.Object3D()
  logs.name=cargoName
  for(let i=0;i<20;i++){
    const j=Math.floor(i/5),a=[0,-1,1,-2,2][i%5]
    pose.position.set(a*.24,.751+j*.237,.526+.045*cos(i*7))
    pose.rotation.z=2.431*i
    pose.scale.z=1+.026*sin(i*5)
    pose.updateMatrix()
    logs.setMatrixAt(i,pose.matrix)
  }
  for(const part of [frame,wheels,logs]){
    part.castShadow=part.receiveShadow=true
    part.userData.shotSurface=part===logs?'wood':'metal'
    root.add(part)
  }
  root.setLoad=count=>setTrailerLogs(root,count)
  root.setLoad(0)
  return root
}

// Like the harbor boats, the skiff pivots at the waterline. The bow
// points down local -Z to use the same heading as a drivable vehicle.
function skiff(k){
  const sea=0x356462,navy=0x334955
  // From keel to gunwale, over the rubbing strake and down to the sole.
  const bands=[[-.31,.072],[-.178,.446,0x75352a],[-.06,.642,0x934730],[.065,.688,coal],
    [.108,.701,cream],[.235,.759,sea],[.351,.797,sea],[.479,.829,sea],[.51,.85,iron],
    [.545,.85,cream],[.558,.775,oak],[.503,.766,oak],[.141,.634,0xc4aa85]]
  function hull(t,s,j){
    const [y,r]=bands[j],a=Math.max(0,(t-.55)/.45)
    const w=(1-.227*Math.max(0,1-2.41*t)**2)*(1-a**1.67)
    return [s*r*w,y+(.041+.157*y)*t**4-.023*sin(PI*t),2.197-4.394*t+(.55-y)*.225*t**5]
  }
  for(let j=1;j<bands.length;j++){
    const tile=j<4?rust:pine,c=bands[j][2]
    for(const s of sides){
      for(let i=0;i<4;i++)k.grid(6,1,tile,c,(u,v)=>[
        ...hull((i+u)/4,s,j-1+v),.77+.23*v+.03*cos(19*u)
      ],s<0)
    }
    k.panel(hull(0,-1,j-1),hull(0,1,j-1),hull(0,1,j),hull(0,-1,j),tile,c)
  }
  for(const j of [0,bands.length-1])k.grid(9,24,m.deck,j?0x977657:0x743426,(u,v)=>[
    ...hull(v,u*2-1,j),.68+.33*sin(PI*u),v,u
  ],!j)
  k.pipe(hull(1,0,0),hull(1,0,10),.032,oak,8)
  for(const s of sides){
    for(let j=1;j<=8;j++){
      const a=j/9
      k.pipe(hull(a,s,12),hull(a,s,10),.031,oak,6,.027,pine)
    }
    for(const t of [.117,.692]){
      const [x,y,z]=hull(t,s,10)
      k.box(x,y,z,.087,.036,.224,iron)
      for(const a of sides)k.pipe([x,y,z+.041*a],[x,y+.086,z+.046*a],.018,steel)
      k.pipe([x,y+.078,z-.154],[x,y+.078,z+.154],.021,zinc)
    }
    k.grid(8,1,m.pnw,0xffffff,(u,v)=>{
      const t=.723+(u-.5)*.127*s,[x,y,z]=hull(t,s,6)
      return [x+s*(.011+.032*(v-.5)),y+(v-.5)*.112,z]
    })
  }
  for(const t of [.182,.462,.708]){
    const [x,y,z]=hull(t,1,6)
    k.box(0,y,z,x*1.83,.079,.335,0xbf9d6e,pine)
    for(const s of sides)k.box(x*s*.69,.12,z,.061,y-.095,.301,oak,pine)
  }
  // A lashed paddle, detachable tank, fuel line and tilt bracket.
  k.pipe([-.56,.436,1.517],[-.307,.438,-.734],.027,oak,8,.034,pine)
  for(const flip of [false,true])k.grid(4,8,pine,0xba8a51,(u,v)=>[
    -.307+.075*v+(u-.5)*(.061+.164*sin(v*2.51)),.438+.019*sin(u*PI),-.734-v*.621
  ],flip)
  k.box(.298,.146,1.753,.417,.218,.415,red,rust)
  lathe(k,.401,.364,1.841,[[0,.061],[.048,.061],[.05,.001]],coal)
  k.flat(.285,.365,1.681,.261,.087,m.fuel)
  bend(k,[[.157,.295,1.857],[.133,.453,2.043],[.134,.574,2.18],[0,.59,2.406]],.015,coal)
  k.box(0,.193,2.208,.381,.387,.166,iron,rust)
  k.pipe([0,-.402,2.447],[0,.611,2.403],.073,iron,9,.128)
  lathe(k,0,.437,2.399,[[0,.129,.204],[.102,.205,.316],[.377,.208,.32],
    [.473,.192,.302],[.522,.145,.243],[.522,.001,.001]],navy,rust,20,.54)
  lathe(k,0,.437,2.399,[[.262,.213,.326],[.318,.213,.326]],red,plain,20,.54)
  bend(k,[[0,.594,2.297],[-.309,.606,2.071],[-.447,.607,1.681]],.029,iron)
  k.pipe([-.401,.607,1.826],[-.489,.607,1.557],.039,coal,8)
  k.pipe([0,-.284,2.37],[0,-.284,2.741],.081,steel,9,.044)
  for(let j=0;j<3;j++){
    const a=j*tau/3
    k.pipe([0,-.284,2.683],[.151*cos(a),-.284+.151*sin(a),2.724],.028,zinc,6,.052)
  }
}
export function createSkiffModel(material){
  const root=new T.Group(),k=masonry()
  root.name='Coastal skiff'
  skiff(k)
  const hull=k.finish(root,material??new T.MeshStandardMaterial({vertexColors:true,roughness:.84}),'Refitted outboard skiff')
  hull.userData.shotSurface='wood'
  return root
}
