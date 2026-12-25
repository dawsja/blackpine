import * as T from 'three'
import {airframeMaterials,batch} from '../aircraft-surface.js'
import {pane} from '../aircraft-cabin.js'
import {clamp,lerp,noise,rng,smooth} from '../land.js'
import {canvas} from '../mesh.js'
import {finishId as m} from '../urban-batch.js'
import {log} from './timber.js'

const {PI,sin,cos,abs,max,min,hypot}=Math
const tau=2*PI,olive=0x5b6049,shade=0x404534,deep=0x282c26,black=0x151816
const alu=0xa4a396,iron=0x62645e,web=0x9f926c,yellow=0xd7ac59,glass=0x354449
const row=(n,at)=>Array.from({length:n+1},(_,i)=>at(i/n,i))
const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t))
const round=(v,k)=>Math.sign(v)*abs(v)**k
const port=[0,PI,0]

// Same axes and stations as the flying aircraft, with Z measured from its
// centreline. Each severed end can then settle independently on the grade.
function ring(x,y,z,w,h,k=1){
  return row(32,t=>[x,y+h*round(cos(t*tau),k),z+w*round(sin(t*tau),k)])
}

// Each scratch is tapered and broken along the direction of travel. Sample
// the panel itself so exposed primer and bright metal follow the dents.
function scrape(b,at,seed){
  const rand=rng(seed)
  for(let i=0;i<27;i++){
    const x=rand()*.561,y=rand()*.694+.091,a=rand()*.235-.13
    const w=.027+rand()**3*.412,h=.008+rand()**4*.073
    const line=row(4,t=>{
      const v=y+t*a+rand()*.019
      return [at(x+w*t,v),at(x+w*t,v+h*(.064+sin(t*PI)*rand()))]
    })
    b.surface(line,[0xb1ab93,0x28231d,0x998368,0x584a37][i%4],'paint',false)
  }
}

function wreckBatch(scene,paintable){
  let b
  if(paintable)b=batch(airframeMaterials(scene))
  else{
    const materials={}
    for(const id of ['paint','steel','cloth','glass','rubber','labels','lights'])
      materials[id]=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide})
    b={...batch({materials}),marker:()=>{}}
  }
  // At ground level the fine trim is never as close to the camera as
  // the jump rig. Avoid flight-deck tessellation on every cable and clip.
  const tube=(points,r,c,mat='paint',n=8)=>{
    if(points.length===2)return b.tube(points,r,c,mat,n)
    const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    b.add(new T.TubeGeometry(curve,max(6,points.length),r,r<.028?min(n,5):n),c,undefined,undefined,mat)
  }
  const box=(p,size,c,r,...args)=>b.box(p,size,c,r<.015?0:r,...args)
  return {...b,tube,box}
}

// Construct the remaining safety glass from the perimeter inward. The
// fracture front follows the curvature of the panel, as do the radial cracks.
function paneDamage(b,at,rand,cx,cy,hole){
  const edges=[[0,0],[1,0],[1,1],[0,1],[0,0]],rim=[],center=[cx,cy]
  for(let k=0;k<4;k++)for(let i=0;i<9;i++)rim.push(mix(edges[k],edges[k+1],i/9))
  const cut=rim.map(()=>min(.98,hole*(.58+.56*rand())))
  cut.push(cut[0]);rim.push(rim[0])
  const point=(i,t,lift=0)=>at(...mix(center,rim[i%36],t),lift)
  b.surface(row(6,t=>rim.map((_,i)=>point(i,lerp(cut[i],1,t)))),glass,'glass')
  if(hole)b.surface([0,.012].map(t=>rim.map((_,i)=>point(i,cut[i]+t,.003))),0x9ba8a3,'glass',false)
  for(let i=1;i<36;i+=3+Math.floor(rand()*4)){
    const start=cut[i],end=lerp(start,1,.36+rand()*.64)
    const crack=row(6,(t,j)=>point(j===3?i+1:i,lerp(start,end,t),.006))
    b.surface(crack.map(([x,y,z])=>[[x,y,z],[x+.003,y+.003,z+.003]]),0xb6c4c0,'steel',false)
    b.tube([crack[3],point(i+2,lerp(start,end,.74),.005)],.0017,0x9eaaa6,'steel',3)
  }
}

function cockpit(b,sides,rand){
  const {box,tube,surface,marker}=b
  // Chine, half-beam, keel depth, canopy rise, section exponent.
  const stations=[[2.375,-.59,1.23,1.31,1.12,.30],[2.50,-.59,1.235,1.295,1.12,.44],
    [2.68,-.59,1.23,1.284,1.111,.49],[2.90,-.60,1.215,1.26,1.092,.52],
    [3.477,-.61,1.148,1.22,1.06,.74],[3.75,-.62,1.098,1.18,.99,.86],
    [4.271,-.64,.939,1.06,.706,1],[4.746,-.728,.642,.787,.2,1],
    [4.864,-.88,.331,.4,.116,1],[4.902,-.97,.01,.029,.029,1]]
  const lower=stations.map(([x,y,w,h,,k],i)=>row(16,(t,j)=>{
    const dent=i>4&&j>9&&j<16?.083*sin(13*i+5*j):0
    return [x-dent,y-h*round(sin(t*PI),k)+dent,(w-dent)*round(cos(t*PI),k)]
  }))
  surface(lower,olive)
  // Interpolate the side windows and the windscreen on the same footprint
  // as the lower nose. No opaque nose hidden behind the broken panes.
  for(const s of sides){
    function hood(i,v,lift=0){
      const j=min(8,Math.floor(i)),a=v*PI/2
      const [x,y,w,,h,k]=mix(stations[j],stations[j+1],i-j)
      return [x,y+(h+lift)*round(cos(a),k),s*(w+lift)*round(sin(a),k)]
    }
    const along=(i,j,v,lift=0)=>row((j-i)*4,t=>hood(lerp(i,j,t),v,lift))
    const across=(i,v=0)=>row(10,t=>hood(i,lerp(v,1,t)))
    surface([0,1,2].map(i=>across(i)),olive)
    surface([7,8,9].map(i=>across(i)),olive)
    surface([2,3,4,5].map(i=>row(5,t=>hood(i,t*.32))),shade)
    const side=(u,v,d)=>hood(2+3*u,.32+.68*v,d)
    const front=(u,v,d)=>hood(5+2*u,v,d)
    paneDamage(b,side,rand,.46,.59,s<0?.91:.19)
    paneDamage(b,front,rand,s<0?.62:.36,s<0?.41:.55,s<0?.69:0)
    for(const path of [across(2,.32),along(2,5,.32),across(5),across(7),along(2,7,1)]){
      tube(path,.043,black,'rubber')
      tube(path.map(([x,y,z])=>[x+.009,y+.02,z+s*.018]),.031,olive)
    }
    tube(along(5,7,.68),.022,deep)
    const wiper=[front(.96,.36,.045),front(.73,.54,.035),front(.58,.58,.032)]
    tube(wiper,.012,black,'steel',6)
    tube([front(.78,.39,.033),wiper[2],front(.35,.66,.033)],.017,black,'rubber')
    tube([wiper[0],front(.99,.36,.075)],.037,iron,'steel')
    // Riveted joints in the chin and the pilot's kick panel.
    const skin=(u,v)=>{
      const i=Math.floor(u),j=Math.floor(v)
      const p=k=>mix(lower[k][j],lower[k][j+1],v-j)
      const [x,y,z]=mix(p(i),p(i+1),u-i)
      return [x+.008,y-.006,z+s*.007]
    }
    scrape(b,(u,v)=>skin(2.4+4*u,s<0?14.729-v*1.77:1.322+v*1.59),337+s)
    tube(row(11,t=>skin(2.131+t*4.739,s<0?14.712:1.288)),.009,deep)
    const light=skin(6.314,s<0?15.48:.52)
    const mount=mix(light,[light[0]+.178,light[1],light[2]+s*.277],.098)
    tube([light,mount],.103,deep,'rubber',14)
    tube([mount,[mount[0]+.006,mount[1],mount[2]+s*.011]],.072,0x6d6e63,'glass',14)
    for(const i of [2,5,7]){
      const seam=lower[i].slice(s>0?0:8,s>0?9:17)
      tube(seam,.012,deep)
      for(const [x,y,z] of seam)tube([[x,y,z],[x+.01,y-.009,z+s*.012]],.011,iron,'steel',5)
    }
    tube([[2.62,-.79,s*1.239],[2.934,-.79,s*1.21]],.019,alu,'steel')
    tube([[2.62,-.79,s*1.239],[2.612,-.79,s*1.176]],.024,deep)
    // Twin armoured seats, shoulder harnesses and controls.
    const z=s*.504
    box([2.917,-1.305,z],[.62,.47,.59],deep,.05)
    box([2.966,-1.067,z],[.643,.14,.599],0x48493a,.064,'cloth')
    box([2.734,-.594,z],[.15,1.074,.652],deep,.043,'paint',[0,0,.143])
    box([2.806,-.603,z],[.156,.902,.524],0x474a3d,.057,'cloth',[0,0,.143])
    box([2.676,-.013,z],[.201,.252,.401],0x36392f,.069,'cloth')
    for(const d of sides){
      const strap=[[2.72,-.086,z+.16*d],[2.839,-.184,z+.15*d],[2.934,-.782,z+.092*d],[3.03,-.991,z+.028*d]]
      surface(strap.map(([x,y,z])=>[[x,y,z-.029],[x,y,z+.029]]),web,'cloth')
      box([2.92,-.535,z+.115*d],[.032,.063,.084],alu,.008,'steel',[0,0,.154])
      box([2.911,-.651,z+.301*d],[.4,.554,.047],shade,.019)
    }
    tube([[3.431,-1.54,z],[3.411,-1.178,z],[3.295,-.898,z],[3.318,-.713,z]],.024,iron,'steel')
    tube([[3.292,-.846,z],[3.322,-.702,z]],.041,black,'rubber')
    box([3.324,-.692,z],[.102,.056,.094],black,.019)
    box([3.302,-.66,z],[.029,.016,.027],0xb94a2c)
    for(let j=0;j<3;j++)for(let k=0;k<2;k++){
      const t=z+(j-1)*.169,h=-.976+k*.164
      tube([[3.708,h,t],[3.67,h,t]],.072,iron,'steel',12)
      tube([[3.668,h,t],[3.662,h,t]],.062,black,'rubber',12)
      box([3.657,h+.014,t],[.007,.064,.008],0xc9bd98,0,'paint',[j-k,0,0])
    }
  }
  tube(row(10,t=>{const i=5+2*t,j=min(6,Math.floor(i)),[x,y,,,h]=mix(stations[j],stations[j+1],i-j);return [x,y+h,0]}),.044,deep)
  box([3.808,-.962,0],[.235,.593,1.71],deep,.09)
  box([3.733,-.656,0],[.457,.093,1.851],black,.044,'rubber')
  box([3.032,-1.527,0],[1.395,.15,1.717],deep)
  box([3.031,-1.159,0],[1.212,.559,.282],deep,.03)
  box([3.164,.329,0],[1.117,.152,.326],black,.034)
  for(let j=0;j<9;j++)for(const z of [-.091,0,.091])
    tube([[2.776+j*.095,.264,z],[2.781+j*.095,.224,z]],.014,j===3?0xa43c22:alu,'steel',5)
  marker('RESCUE',[2.908,-.939,-1.213],.414,.101,[0,PI-.092,0],'','#e2b757')
}

function cabin(b,sides,rand){
  const {box,tube,surface,marker}=b
  const {x:px,y:py,w,h}=pane
  // Build the pierced wall, retaining the window reveal on the displaced
  // door leaf. The port rear window is hidden behind the jammed door.
  function bay(x0,x1,x,z,s,broken){
    const sheet=(a,b,l,t)=>box([(a+b)/2,(l+t)/2,z],[b-a,t-l,.049],olive)
    sheet(x0,x1,-1.62,py-h);sheet(x0,x1,py+h,.26)
    sheet(x0,x-w,py-h,py+h);sheet(x+w,x1,py-h,py+h)
    const lip=(grow,d)=>row(24,t=>{
      const a=t*tau
      return [x+(w+grow)*round(cos(a),.34),py+(h+grow)*round(sin(a),.34),z+s*d]
    })
    surface([lip(.072,.025),lip(.051,.042),lip(.015,.041)],0x686954)
    surface([lip(.024,.046),lip(-.009,.051),lip(-.026,.03),lip(-.026,-.025)],black,'rubber')
    if(broken)paneDamage(b,(u,v,d=0)=>[x+w*(2*u-1),py+h*(2*v-1),z+s*(.009+d)],rand,.32,.52,.7)
    else box([x,py,z],[2*w,2*h,.022],glass,0,'glass')
    for(const k of sides)for(const y of [py-h-.046,py+h+.046])
      tube([[x+k*.239,y,z+s*.04],[x+k*.239,y,z+s*.054]],.013,iron,'steel',6)
    box([x,-1.04,z+s*.029],[.965,.782,.021],deep,.01)
    box([x,-1.04,z+s*.042],[.934,.75,.021],olive,.01)
    for(const dx of [-.424,.424])for(let j=0;j<5;j++){
      const y=-1.369+j*.165
      tube([[x+dx,y,z+s*.051],[x+dx,y,z+s*.063]],.009,alu,'steel',5)
    }
  }
  box([0,-1.798,0],[4.864,.226,2.08],shade,.071)
  box([0,.497,0],[4.796,.241,1.846],olive,.071)
  for(const s of sides){
    const roll=points=>surface(points.map(([y,z])=>[-2.42,-1.92,-.85,0,.85,1.89,2.4].map(x=>[x,y,s*z])),olive)
    roll([[.25,1.23],[.36,1.215],[.46,1.13],[.52,.96],[.53,.7]])
    roll([[-1.61,1.23],[-1.73,1.215],[-1.83,1.14],[-1.89,.98],[-1.9,.8]])
    bay(.845,2.404,px,s*1.215,s,s>0)
    if(s>0){
      bay(-2.42,-.845,-px,1.215,s,true)
      box([0,-.68,1.215],[1.69,1.88,.049],olive)
      marker('CHALK-2',[0,-.735,1.246],1.24,.305)
      marker('H 742',[-px,-1.005,1.275],.807,.192,[],'','#c9b778')
      for(const d of sides){
        box([d*.824,-.677,1.243],[.017,1.861,.016],deep)
        box([d*.468,-1.314,1.249],[.593,.309,.023],shade)
        for(let i=0;i<5;i++)box([d*.468,-1.42+i*.051,1.277],[.494,.02,.043],deep,0,'paint',[.46,0,0])
        for(let j=0;j<11;j++){
          const y=-1.469+.152*j
          tube([[d*.783,y,1.238],[d*.783,y,1.251]],.011,iron,'steel',5)
        }
      }
      scrape(b,(u,v)=>[-1.979+.855*u,-1.359+.336*v,1.273],183)
      scrape(b,(u,v)=>[1.132+.814*u,-1.349+.511*v,1.273],663)
    }else{
      for(const [x,y,w,h] of [[-1.632,-1.055,1.576,1.13],[-1.632,.171,1.576,.178],[-2.174,-.2,.49,.582],[-1.001,-.2,.314,.582]])
        box([x,y,-1.215],[w,h,.049],shade)
      bay(-2.334,-.77,-1.555,-1.307,s,true)
      marker('42',[-1.555,-1.045,-1.37],1.06,.47,port)
      marker('CHALK-2',[px,-.997,-1.279],.775,.191,port)
      marker('H 742',[px,-1.21,-1.279],.509,.123,port,'','#c9b778')
      scrape(b,(u,v)=>[1.127+.838*u,-1.382+.453*v,-1.273],33778)
      scrape(b,(u,v)=>[-1.971+.84*u,-1.348+.285*v,-1.365],1328)
      for(const y of [.324,-1.671]){
        tube([[-2.432,y,-1.269],[1.09,y,-1.269]],.025,alu,'steel')
        for(const x of [-2.181,-.922,.981])box([x,y,-1.26],[.142,.118,.129],deep,.011)
      }
      tube([[-.868,-.9,-1.349],[-.868,-.68,-1.349]],.023,alu,'steel')
      box([-.868,-.789,-1.335],[.076,.294,.043],deep)
      box([0,.243,-1.195],[1.71,.11,.146],shade)
      box([0,-1.678,-1.142],[1.739,.087,.316],deep)
      marker('hatch',[0,-1.677,-1.303],1.67,.073,port)
      for(const d of sides){
        box([d*.832,-.709,-1.128],[.094,1.868,.212],iron,.011)
        box([d*.79,-.709,-1.218],[.046,1.868,.061],black,.01,'rubber')
        tube([[d*.823,.022,-1.101],[d*.718,-.06,-1.156],[d*.718,-.644,-1.156],[d*.823,-.719,-1.101]],.024,yellow)
      }
    }
    for(let j=0;j<27;j++)for(const y of [.199,-1.559]){
      const x=-2.359+j*.18,z=s<0&&x<-.77?-1.332:s*1.24
      if(s<0&&x>=-.77&&x<.865)continue
      tube([[x,y,z],[x,y,z+s*.009]],.011,deep,'paint',5)
    }
    tube([[-2.392,-1.855,s*.995],[2.369,-1.855,s*.995]],.051,deep)
    // Lining, frame feet, overhead ribs, hydraulic and electrical runs.
    for(const x of [-2.324,-2.01,-.921,.921,2.06,2.326]){
      box([x,-.712,s*1.152],[.081,2.016,.094],iron)
      box([x,-.718,s*1.096],[.056,1.776,.022],deep)
    }
    for(const y of [-1.571,.176])tube([[-2.484,y,s*1.101],[2.39,y,s*1.101]],.025,iron,'steel')
    tube([[-2.443,.185,s*.622],[2.405,.185,s*.622]],.022,alu,'steel')
  }
  for(let j=-4;j<=4;j++){
    const x=.526*j
    box([x,.319,0],[.493,.126,2.21],shade,.024,'cloth')
    box([x+.251,.24,0],[.059,.119,2.364],iron,.013)
    box([x,-1.667,0],[.512,.035,2.217],deep)
    for(const v of [-.83,-.144,.723])box([x,-1.643,v],[.477,.013,.066],iron)
  }
  for(const x of [-.557,.524]){
    tube([[x,.194,-.584],[x,.027,-.56],[x,-.018,-.415],[x,.014,-.314],[x,.194,-.311]],.015,web,'cloth',6)
    tube([[x,-.014,-.511],[x,-.014,-.372]],.019,yellow,'rubber',6)
    for(const z of [-.57,-.311])tube([[x,.208,z],[x,.254,z]],.031,alu,'steel')
  }
  for(const s of sides){
    box([2.373,-.697,s*.776],[.082,2.097,.801],deep)
    for(let j=0;j<3;j++)box([2.302,-.701,s*(.497+.259*j)],[.101,1.876,.238],shade,.034,'cloth')
    box([2.295,-.715,s*.363],[.067,1.846,.046],alu)
  }
  box([2.369,.218,0],[.091,.25,.789],iron)
  // Webbed troop seats. One of the folding pans tore out of its hinges.
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.61
    box([x,-.731,1.168],[.59,1.724,.049],0x474b39,.02,'cloth')
    for(const d of sides){
      tube([[x+.277*d,-1.512,1.123],[x+.277*d,.217,1.123]],.017,iron,'steel')
      const strap=[[x+d*.168,.12,1.098],[x+d*.11,-.615,1.068],[x+d*.034,-1.098,.993]]
      surface(strap.map(([x,y,z])=>[[x-.024,y,z],[x+.024,y,z]]),black,'cloth')
      box([x+d*.121,-.535,1.062],[.062,.04,.022],alu)
    }
    for(let j=-2;j<=2;j++)box([x+j*.101,-.584,1.122],[.065,1.245,.01],web,0,'cloth')
    for(let j=-5;j<=5;j++)box([x,-.563+j*.109,1.111],[.552,.052,.01],0x8a7e5d,0,'cloth')
    box([x,-1.046,.993],[.106,.087,.047],iron,.011,'steel')
    box([x,-1.046,.963],[.046,.045,.013],0xa33c2b)
    const drop=i===1?-.66:0
    box([x,-1.178+.214*sin(drop),1.105-.214*cos(drop)],[.552,.067,.448],shade,.03,'cloth',[drop,0,0])
    tube([[x-.263,-1.18,1.107],[x-.263,-1.18+.426*sin(drop),1.107-.426*cos(drop)],
      [x+.263,-1.18+.426*sin(drop),1.107-.426*cos(drop)],[x+.263,-1.18,1.107]],.016,alu,'steel')
  }
}

function breakLine(b,rand,aft){
  const {tube,surface}=b
  const d=aft?1:-1
  const body=aft?ring(-3.95,-.29,0,.7,.61,.83):ring(-2.411,-.69,0,1.247,1.244,.3)
  const seam=aft?ring(-3.616,-.358,0,.802,.722,.73):ring(-2.646,-.623,0,1.192,1.17,.398)
  const mouth=aft?ring(-3.218,-.447,0,.947,.817,.622):ring(-3.003,-.532,0,1.061,.99,.57)
  const tear=mouth.slice(0,32).map(([x,y,z],i)=>[x+d*(rand()*.3-.12),y+rand()*.21-.09,z+.101*sin(i*3.1)])
  tear.push(tear[0])
  surface([body,seam],olive)
  surface([seam,tear],shade,'paint',false)
  const inner=seam.map(([x,y,z])=>[x,(y+.5)*.91-.5,z*.91])
  surface([inner,seam],iron,'steel')
  surface([body,inner],deep)
  tube(inner,.027,iron,'steel')
  for(let i=0;i<32;i++){
    const a=tear[i],c=tear[i+1],p=mix(a,c,.22+rand()*.56)
    p[0]+=d*(.062+rand()**3*.358);p[1]-=rand()*.127
    p[2]+=sin(i*5)*rand()*.237
    surface([[a,c],[mix(a,p,.87),p]],i%4?0x918d7d:olive,'steel',false)
    if(i%2)surface([[mix(a,seam[i],.083),mix(c,seam[i+1],.047)],[a,c]],0xb4a994,'paint',false)
    if(i%3===1){
      const [x,y,z]=a
      tube([inner[i],a,[x+d*(.124+rand()*.389),y-rand()*.318,z+.229*sin(i)]],.023,alu,'steel',4)
    }
  }
  for(let i=0;i<8;i++){
    const [x,y,z]=inner[i<4?2+i:24+i]
    const end=[x+d*(.297+.366*rand()),y-.5-rand()*(aft?.58:1.268),z-.332+rand()*.617]
    tube([[x-d*.21,y,z],[x+.22*d,y-.082,z],[end[0]+d*.064,y-.318,z],end],i%2?.014:.022,i%3?black:0x8f4c2d,'rubber',6)
    tube([end,[end[0],end[1]-.06,end[2]]],.008,0xc7925c,'steel',5)
  }
  if(aft){
    surface([body,ring(-3.938,-.29,0,.009,.009)],black)
    tube([[-4.039,-.127,0],[-2.842,-.193,.137]],.091,iron,'steel',12)
  }else{
    // A peeled-back insulation blanket, with the ragged lining hanging free.
    for(let i=0;i<6;i++){
      const z=-.961+i*.326,h=.534+.814*rand()
      surface(row(6,t=>row(4,u=>[-2.41-.291*t+.044*sin(8*u+4*t),.291-t*(h+.137*sin(11*u+i)),z+u*.306+t*.09])),i%2?shade:0x736951,'cloth')
    }
    tube([[-2.355,-1.686,-1.087],[-2.33,-1.664,1.063]],.055,iron,'steel')
  }
}

function turbines(b,sides){
  const {tube,surface,box,marker}=b
  for(const s of sides){
    const z=.68*s
    const section=(x,y,w,h)=>ring(x,y,z,w,h)
    const cowl=[[1.885,.749,.318,.329],[1.414,.818,.372,.368],[.644,.855,.439,.434],
      [-.253,.842,.455,.434],[-.86,.826,.459,.427],[-1.351,.808,.452,.41],[-1.72,.8,.415,.373],[-2.124,.791,.329,.326]]
    surface(cowl.map(q=>section(...q)),shade)
    for(const i of [0,2,5,6]){
      const [x,y,w,h]=cowl[i]
      surface([section(x+.024,y,w+.01,h+.01),section(x-.024,y,w+.01,h+.01)],i===6?iron:deep,'steel')
    }
    // Intake lips and recessed vanes, with a guard across each mouth.
    surface([section(1.862,.749,.32,.328),section(1.952,.749,.322,.318),section(1.981,.749,.277,.274),
      section(1.912,.749,.25,.25)],iron,'steel')
    surface([section(1.91,.749,.255,.255),section(1.893,.749,.005,.005)],black,'rubber')
    for(let i=0;i<19;i++){
      const at=(r,t)=>[1.921,.749+r*cos(t),z+r*sin(t)]
      const a=i*tau/19
      surface([[at(.036,a),at(.036,a+.22)],[at(.251,a+.38),at(.251,a+.446)]],iron,'steel')
    }
    tube([[1.873,.749,z],[1.966,.749,z]],.061,alu,'steel',12)
    for(let i=-2;i<=2;i++){
      const w=i*.094,h=Math.sqrt(.275**2-w*w)
      tube([[1.977,.749+h,z+w],[1.977,.749-h,z+w]],.009,deep,'steel',5)
    }
    box([-.358,.843,z+s*.436],[1.142,.261,.044],black,.021,'rubber')
    for(let i=0;i<14;i++)box([-.869+i*.079,.851,z+s*.465],[.041,.224,.061],0x565948,.008,'paint',[0,-s*.383,0])
    marker('DANGER JET BLAST',[-1.195,.829,z+s*.461],.435,.095,s<0?port:[],'#6b2e22')
    // Nested, heat-discoloured diffuser, nozzle band and dark inner cone.
    surface([section(-2.079,.795,.333,.329),section(-2.245,.784,.314,.31),section(-2.582,.778,.275,.28),
      section(-2.716,.778,.269,.268)],0x71685a,'steel')
    for(const x of [-2.182,-2.59,-2.717]){
      const r=x>-2.3?.333:.284
      surface([section(x,.788,r,r),section(x-.041,.788,r,r)],iron,'steel')
    }
    surface([section(-2.719,.778,.275,.274),section(-2.784,.778,.274,.271),section(-2.792,.778,.221,.221)],alu,'steel')
    surface([section(-2.788,.778,.222,.222),section(-2.194,.781,.158,.158),section(-2.182,.781,.004,.004)],black,'rubber')
    for(let i=0;i<5;i++){
      const a=s*(.54+i*.35)
      surface(cowl.slice(4).map(([x,y,w,h],j)=>[a,a+.013+j*.027].map(t=>[x,y+(h+.009)*cos(t),z+(w+.009)*sin(t)])),deep)
    }
  }
}

function wheel(b,x,y,z,r,s){
  const {tube,add}=b
  add(new T.TorusGeometry(r*.69,r*.31,10,28),black,[x,y,z],undefined,'rubber')
  for(const k of [-.112,.112])add(new T.TorusGeometry(r*.967,r*.026,5,28),deep,[x,y,z+r*k],undefined,'rubber')
  const at=(t,a=0,d=0)=>[x+r*d*cos(a),y+r*d*sin(a),z+r*s*t]
  tube([at(-.215),at(.2)],r*.486,iron,'steel',16)
  tube([at(.195),at(.222)],r*.395,deep,'rubber',16)
  for(let k=0;k<8;k++){
    const a=k*PI/4
    tube([at(.23,a,.102),at(.23,a,.416)],r*.051,alu,'steel',5)
  }
  tube([at(.198),at(.344)],r*.169,alu,'steel',10)
  tube([at(.344),at(.371)],r*.096,deep,'steel',6)
}

function gear(b,sides){
  for(const s of sides){
    const hub=s<0?[1.194,-2.268,-1.774]:[1.552,-1.194,1.659]
    const knee=s<0?[1.692,-1.811,-1.361]:[1.919,-1.43,1.259]
    const seat=[1.725,-1.626,.78*s]
    b.tube([seat,knee,hub],.077,iron,'steel')
    b.tube([[.761,-1.737,.898*s],hub],.051,alu,'steel')
    b.tube([knee,mix(knee,hub,.51)],.098,deep)
    b.tube([mix(knee,hub,.502),mix(knee,hub,.583)],.099,alu,'steel')
    b.tube([seat,[1.412,-1.65,1.39*s],hub],.016,black,'rubber',5)
    wheel(b,...hub,.356,s)
  }
}

function rotor(b){
  const {tube,box,surface}=b
  const mast=(lo,hi,r,c)=>tube([[0,lo,0],[0,hi,0]],r,c,'steel',20)
  mast(.512,1.777,.155,iron)
  for(const [y,h,r,c] of [[.561,.18,.355,deep],[.747,.074,.327,alu],[.826,.23,.237,iron],
    [1.102,.047,.414,alu],[1.148,.058,.422,deep],[1.207,.056,.395,alu],
    [1.464,.155,.267,iron],[1.622,.089,.294,alu],[1.718,.069,.206,deep]])mast(y,y+h,r,c)
  for(let j=0;j<12;j++){
    const x=.232*cos(j*PI/6),z=.232*sin(j*PI/6)
    tube([[x,1.689,z],[x,1.745,z]],.027,iron,'steel',6)
  }
  // Distance along the spar, droop, sweep and twist at each bend.
  const bends=[
    [[2.53,-.113,.04,.08],[4.453,-.42,.091,.11],[5.334,-.64,.151,.16],[5.56,-.822,.223,.28],[6.974,-1.966,.42,.66]],
    [[2.174,-.092,0,-.11],[2.673,-.244,-.113,-.3],[2.92,-.69,-.184,-.75]],
    [[2.61,-.116,.047,.11],[3.824,-.261,.135,.13],[4.56,-.53,.37,.31],[5.38,-.975,.541,.35],[7.034,-1.969,.65,.41]],
    [[2.51,-.06,-.026,.075],[3.392,-.203,-.129,.212],[3.67,-.381,-.249,.45],[4.923,-1.63,-.716,.86]]
  ]
  for(let i=0;i<4;i++){
    const a=.367+i*PI/2
    const at=(r,h,w=0)=>[r*cos(a)-w*sin(a),1.578+h,r*sin(a)+w*cos(a)]
    tube([at(.164,0),at(1.297,0)],.091,alu,'steel',12)
    for(const r of [.304,.436,.732,1.01])tube([at(r,0),at(r+.102,0)],.123,iron,'steel',10)
    tube([at(.311,-.366,.086),at(.716,-.047,.184)],.023,alu,'steel')
    tube([at(.668,0),at(.712,-.045,.197)],.035,iron,'steel')
    tube([at(.14,-.4),at(.068,-.781)],.028,alu,'steel')
    box(at(1.169,0),[.352,.153,.285],deep,.021,'paint',[.073,-a,0,'YXZ'])
    for(const t of [-.091,.091])tube([at(1.164,-.091,t),at(1.164,.099,t)],.027,alu,'steel',6)
    const sections=[[1.194,0,0,.08],[1.541,0,0,.08],...bends[i]]
    sections.splice(-1,0,mix(sections.at(-2),sections.at(-1),.844))
    const blade=sections.map(([r,h,w,t],j)=>[
      [-.19,-.012],[-.179,.031],[-.077,.047],[.196,.004],[.192,-.007],[-.086,-.026],[-.19,-.012]
    ].map(([x,y],k)=>at(r+(i===1&&j===sections.length-1?.109*sin(5*k):0),h+y*cos(t)+x*sin(t),w+x*cos(t)-y*sin(t))))
    surface(blade.slice(0,-1).map(line=>line.slice(1)),0x2d302a)
    surface(blade.slice(-2),i===1?0x514739:yellow)
    surface([blade.at(-1).slice(0,4),blade.at(-1).slice(3).reverse()],i===1?alu:deep,'steel')
    surface(blade.slice(0,-1).map(line=>[line[0],line[1]]),iron,'steel')
  }
  // The emergency transmitter sits clear of both exhausts, just behind
  // the mast. The lens stays a separate mesh for the landmark pulse.
  const x=-2.124
  box([x,.738,0],[.506,.307,.417],deep,.053)
  tube([[x,.857,0],[x,1.257,0]],.164,iron,'steel',16)
  tube([[x,1.034,0],[x,1.207,0]],.169,deep,'paint',16)
  tube([[x,1.234,0],[x,1.309,0]],.181,alu,'steel',16)
  tube([[x,1.297,0],[x,1.329,0]],.157,black,'rubber',16)
  for(const z of [-.133,.133])
    tube([[x-.14,1.274,z],[x-.114,1.507,z*.69],[x,1.549,z*.69],[x+.136,1.503,z*.69],[x+.15,1.281,z]],.011,iron,'steel',5)
  tube([[-2.301,.792,.141],[-2.397,1.153,.154]],.039,black,'rubber')
  tube([[-2.382,1.113,.154],[-2.622,1.663,.234],[-2.999,2.131,.261]],.01,deep,'steel',5)
}

function tail(b,sides,rand){
  const {tube,box,surface,marker}=b
  breakLine(b,rand,true)
  const sections=[[-3.95,-.29,.7,.61,.83],[-4.382,-.195,.576,.514,.89],[-5.16,-.077,.398,.37],
    [-6.32,-.054,.337,.33],[-7.451,-.006,.284,.286],[-8.634,.027,.222,.237],[-10.31,.058,.13,.176],[-10.54,.038,.01,.01]]
  const spine=sections.map(([x,y,w,h,k])=>ring(x,y,0,w,h,k))
  for(let i=0;i<32;i++){
    const p=spine[1][i]
    p[0]+=.039*sin(i*2.77);p[1]+=.027*cos(i*5);p[2]+=.068*cos(i*3.83)
  }
  spine[1][32]=spine[1][0]
  surface(spine,olive)
  for(const i of [1,2,3,4,5]){
    const y=sections[i][1]
    const band=d=>spine[i].map(([px,py,pz])=>[px+d,py+(py-y)*.03,pz*1.034])
    surface([band(.027),band(-.027)],i===4?yellow:shade)
    for(let j=0;j<32;j+=2){
      const [x,y,z]=spine[i][j]
      tube([[x,y,z],[x,y+.019*cos(j*PI/16),z+.019*sin(j*PI/16)]],.009,iron,'steel',5)
    }
  }
  tube(spine.slice(0,-1).map(r=>r[0]),.052,shade)
  for(const s of sides){
    marker('H 742',[-5.746,-.033,s*.376],1.006,.217,[0,(s>0?0:PI)-s*.055,0],'','#c9b778')
    scrape(b,(u,v)=>{
      const k=s>0?9:22
      const [x,y,z]=mix(mix(spine[2][k],spine[2][k+1],v),mix(spine[3][k],spine[3][k+1],v),u)
      return [x,y-.003,z+s*.005]
    },13+s)
    box([-8.43,.094,s*1.047],[.732,.094,2.062],olive,.028,'paint',[.047*s,.099*s,0])
    box([-8.359,.147,s*2.063],[.64,.129,.121],s>0?0x3a5740:0x7a2b20,.041,'glass')
    tube([[-8.31,.174,s*.13],[-8.146,.077,s*2.003]],.016,iron,'steel')
    tube([[-8.521,-.055,s*.142],[-8.652,.007,s*1.849]],.014,deep)
  }
  box([-9.793,.886,0],[.77,2.54,.195],olive,.074,'paint',[0,0,.387])
  box([-10.203,1.828,0],[.747,.194,.212],yellow,.021,'paint',[0,0,.387])
  tube([[-9.756,.206,-.102],[-10.498,2.002,-.102]],.012,shade)
  marker('42',[-9.873,1.064,-.104],.831,.41,port)
  tube([[-9.082,.018,0],[-9.291,-.914,0]],.086,deep,'steel')
  tube([[-8.726,-.093,0],[-9.291,-.914,0]],.039,iron,'steel')
  wheel(b,-9.291,-.914,0,.233,-1)
  tube([[-10.063,1.627,-.538],[-10.063,1.627,.227]],.101,iron,'steel',14)
  tube([[-10.063,1.627,-.609],[-10.063,1.627,-.462]],.157,alu,'steel',12)
  tube([[-10.063,1.627,-.61],[-10.063,1.627,-.649]],.092,deep,'steel',12)
  tube([[-10.063,1.627,-.652],[-10.063,1.627,-.673]],.054,alu,'steel',6)
  for(let i=0;i<4;i++){
    const a=1.028+i*PI/2
    const at=(d,w=0,t=0)=>[-10.063+d*cos(a)-w*sin(a),1.627+d*sin(a)+w*cos(a),-.52+t]
    tube([at(.041),at(.446)],.048,iron,'steel')
    tube([at(.116,0,.09),at(.361,.076)],.016,alu,'steel')
    const blade=[[.307,0,0],[.604,0,0],[.866,.026,.023],[1.206,.058,i===2?-.282:.079],[1.342,.085,i===2?-.405:.091]]
      .map(([d,w,t])=>[at(d,w-.089,t-.012),at(d,w+.089,t+.012)])
    surface(blade.slice(0,-1),deep);surface(blade.slice(-2),yellow)
  }
}

const track=v=>5.622-.121*v+.129*sin(v*1.114)
const boom=v=>6.705+.417*(v+4.11)

// Mud pulled lengthwise by the belly, two wheel gouges and a much narrower
// smear under the boom. Both the colour and the opacity break up at the edge.
function furrowMap(){
  const rand=rng(14373)
  return canvas(512,1024,(ctx,w,h)=>{
    const image=ctx.createImageData(w,h),rgba=image.data
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const u=2.5+8*i/w,v=-11+18*j/h,k=(j*w+i)*4
      const grit=rand()-.5,soil=noise(3*u,3*v),clump=noise(13*u,13*v)
      const ripple=.23*soil+.112*clump+.123*grit
      const x=u-track(v),d=abs(x+.25*noise(1.21*u,.69*v)+ripple)
      const streak=noise(21*x,1.56*v)+.5*noise(43*x,4*v)
      const swath=smooth(-9.3,-2.14,v)*smooth(5.89,2.673,v)
      const gouge=1-smooth(.034,.39,abs(d-1.258+.118*streak))
      const skid=smooth(-10.79,-7.7,v)*smooth(-2,-4.3,v)*(1-smooth(.31,2.14,abs(u-boom(v)+ripple)))
      const churn=swath*(1-smooth(1.227,3.844,d-.397*streak))+.32*gouge*smooth(-10,-5,v)*smooth(4.83,.92,v)
      const mud=clamp(max(skid,churn)+.123*soil+.118*clump+.19*grit)
      const spill=1-smooth(.54,2.694,hypot(x*.811,(v+2.063)*.771)+ripple*1.81)
      const shadow=1-smooth(.64,2.05,abs(x)+max(0,abs(v-.244)-2.673)+ripple*.34)
      const burn=clamp(.79*spill+.54*shadow+.27*gouge+.27*skid)
      const tone=clamp(.754+.16*soil+.23*clump+.152*streak+.434*grit,.17,1.35)
      rgba[k]=tone*lerp(123,42,burn)
      rgba[k+1]=tone*lerp(91,37,burn)
      rgba[k+2]=tone*lerp(64,33,burn)
      const edge=smooth(0,.77,min(u-2.5,10.5-u,v+11,7-v))
      rgba[k+3]=255*edge*clamp(smooth(.148,.97,mud)*.946+.426*spill+.407*shadow)
    }
    ctx.putImageData(image,0,0)
    // Small contact shadows follow the same projection as the mud. The
    // terrain drops steeply under the tail and a level quad would float.
    for(const [u,v,w,d] of [[5.32,-9.06,.49,.53],[6.821,-4.33,1.55,1.51],[7.436,.379,.59,.823],
      [5.462,3.231,1.133,.84],[6.9,3.8,.532,.503],[7.813,-3.181,.833,.729],[5.2,4.9,1.081,.578]]){
      ctx.save()
      ctx.translate((u-2.5)*64,(v+11)*1024/18);ctx.scale(w*64,d*1024/18)
      const fade=ctx.createRadialGradient(0,0,0,0,0,1)
      fade.addColorStop(0,'#140e09c9');fade.addColorStop(1,'#140e0900')
      ctx.fillStyle=fade;ctx.fillRect(-1,-1,2,2)
      ctx.restore()
    }
  })
}

function groundScar(s,scene,hide){
  // In this quarter turn the terrain diagonal runs from (u,v) to
  // (u+step,v+step). Keep all the sub-cells on the very same triangles.
  const p=[],uv=[],ix=[],stride=17
  for(let j=0;j<=36;j++)for(let i=0;i<stride;i++){
    const u=2.5+i*.5,v=-11+j*.5,k=j*stride+i
    p.push(u,s.ground(u,v)+.006,v);uv.push(i/16,1-j/36)
    if(i&&j)ix.push(k-stride-1,k-1,k,k-stride-1,k,k-stride)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(ix);g.computeVertexNormals();g.computeBoundingSphere()
  const map=furrowMap()
  const mat=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.007,roughness:.901,transparent:true,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  const scar=new T.Mesh(g,mat)
  scar.name='Chalk-2 • mud, oil and scorched grass'
  scar.renderOrder=-3;scar.receiveShadow=true;scar.userData.shotSurface=false
  s.area.add(scar);hide(scene,scar)
}

function gouges(s,sides,rand){
  for(const [u,v,w,h,tile] of [[6.124,-2.44,3.8,3.11,69],[5.54,.062,3.05,4.87,63],
    [5.214,2.977,2.442,1.671,67],[6.16,-5.447,2.235,2.591,67]]){
    s.dirt.grid(12,12,tile,0x9b886e,(a,b)=>{
      const x=u+w*(a-.5),z=v+h*(.5-b)
      return [x,s.ground(x,z)+.013,z]
    })
  }
  // Low ridges pressed outward by the undercarriage. Break each bank
  // into chunks where the keel buried itself and lifted the sod.
  for(const side of sides){
    s.shell.grid(52,6,7,0x69503a,(a,b)=>{
      const z=-4.6+a*8.621
      const crest=sin(a*PI)**.53*(.16+.119*noise(a*14,side)+.068*sin(a*127))
      const x=track(z)+side*(1.146+.176*cos(z*2.36)+.812*(b-.5)-.659*smooth(2.79,4.01,z))
      const h=sin(PI*b)**.72*crest-.043+.047*noise(8*x,8*z)
      return [x,s.ground(x,z)+h,z,.614+max(0,h)*3+.11*sin(a*53),a*.918,b*.201]
    },side<0)
    for(let j=0;j<86;j++){
      const v=rand()*9.127-5.133,x=track(v)+side*(.849+rand()**1.61*1.683)
      const r=.024+rand()**3*.175,y=s.ground(x,v)
      const c=[0x76563c,0x67442d,0x845f46,0x9a907d,0x675843,0x524638][j%6]
      const at=(i,k)=>{
        const t=i*tau/6+j,d=r*(.86+.204*sin(2*t+j*4))*[1,.835,.464,.041][k]
        return [x+sin(t)*d+r*.072*k,y+r*([-.6,.134,.459,.61][k]+.16*cos(j+t*2)),v+cos(t)*d*1.27]
      }
      for(let i=0;i<6;i++)for(let k=0;k<3;k++)
        s.detail.panel(at(i,k),at(i+1,k),at(i+1,k+1),at(i,k+1),7,c,.469+k*.251,.693+k*.227,.147,.087)
    }
  }
}

function timber(s,rand){
  const stumps=[[3.054,-6.215,.652,.184],[9.126,-4.279,1.163,.229],
    [8.701,3.103,.755,.183],[3.551,6.863,.413,.139],[7.721,6.344,1.36,.231]]
  for(const [i,[u,v,h,r]] of stumps.entries()){
    const y=s.ground(u,v),x=u+.112,z=v+.128
    log(s.shell,[u,y-.289,v],[x,y+h,z],r,37+i,false,i===1,14)
    for(let j=0;j<14;j++){
      const a=tau*j/14,p=x+r*.746*cos(a),q=z+r*.746*sin(a)
      const length=(.061+.416*rand()**2)*(1+.54*cos(a+i))
      s.detail.pipe([p,y+h-.082,q],[p+.038*cos(a)+length*.168,y+h+length,q+.053*sin(a)],.049,
        j%4?0xd7b37c:0xa9865b,4,.006,m.pine)
      const tip=[p+.036*cos(a),y+h+length*.837,q+.051*sin(a)]
      const base=k=>[x+r*.874*cos(a+k),y+h-.009,z+r*.874*sin(a+k)]
      s.detail.face([base(-.23),base(.23),tip],m.pine,0xc89d66)
      s.detail.face([base(.23),base(-.23),tip],m.pine,0xe4c68c)
      if(j%2===0){
        const reach=r*(1.731+.411*sin(j*13+i))
        const X=u+cos(a)*reach,Z=v+sin(a)*reach
        s.shell.pipe([u,y+.217,v],[X,s.ground(X,Z)-.084,Z],r*.52,0x74573c,6,r*.235,m.bark)
      }
    }
    s.solid(u+.048,y,v+.061,2*r,h,2*r)
  }
  const chips=rng(77392)
  for(const [u,v] of stumps)for(let j=0;j<13;j++){
    const a=chips()*tau,d=.328+chips()*.62
    const x=u+cos(a)*d,z=v+sin(a)*d
    const chip=(dx,dz,h)=>[x+dx,s.ground(x+dx,z+dz)+h,z+dz]
    s.detail.face([chip(-.015,0,.009),chip(.015,0,.021),chip(.053*cos(a),.053+.089*chips(),.027)],m.pine,0xcdab77,true)
  }
  for(const [x,v,u,z,r] of [[9.093,-3.763,9.623,-1.836,.162],[8.868,3.797,9.396,5.038,.11],[3.071,-6.14,3.288,-4.562,.113]])
    log(s.detail,[x,s.ground(x,v)+r*.66,v],[u,s.ground(u,z)+r*.95,z],r,28,true)
}

function cargo(b,s,sides){
  const {box,tube,surface,marker}=b
  for(const [x,z] of [[2.412,3.473],[7.813,-3.181]]){
    const y=s.ground(x,z)-.039
    box([x,y+.227,z],[.883,.453,.586],shade,.028)
    box([x,y+.457,z],[.902,.044,.602],black,.012,'rubber')
    box([x,y+.498,z],[.91,.079,.612],olive,.019)
    for(const d of sides){
      const a=x+.289*d
      box([a,y+.275,z],[.059,.55,.631],deep,.009,'steel')
      for(const t of sides){
        box([a,y+.408,z+t*.324],[.092,.123,.026],alu,.005,'steel')
        box([a,y+.399,z+t*.341],[.056,.079,.021],iron,.007,'steel')
        box([x+d*.421,y+.046,z+t*.27],[.073,.114,.069],iron,.007,'steel')
        box([x+d*.421,y+.505,z+t*.276],[.081,.086,.073],iron,.008,'steel')
      }
      const p=x+d*.46
      tube([[p,y+.293,z-.077],[p+d*.036,y+.214,z-.072],[p+d*.036,y+.214,z+.072],[p,y+.293,z+.077]],.015,iron,'steel')
    }
    marker(['STOWAGE','08 / 3'],[x,y+.246,z+.296],.426,.13)
    marker('H 742',[x,y+.54,z],.382,.115,[-PI/2,0,0],'','#c9b778')
    s.solid(x,y,z,.915,.554,.639,'metal')
    if(x<3)s.shadow(x,y+.052,z,.84,.578)
  }

  // Only the fixed case of the working supply pod gets trim. Its hinged
  // lid and latch remain entirely under the container view's control.
  const pod=s.ground(5.2,4.9)
  marker('CHALK-2',[5.2,pod+.561,5.218],.571,.125)
  for(const d of sides){
    const u=5.2+d*.577
    for(const t of sides){
      box([u,pod+.091,4.9+t*.291],[.066,.181,.064],iron,.012,'steel')
      box([u,pod+.626,4.9+t*.291],[.066,.094,.064],iron,.012,'steel')
    }
    tube([[u+d*.019,pod+.503,4.811],[u+d*.082,pod+.407,4.816],
      [u+d*.082,pod+.407,4.984],[u+d*.019,pod+.503,4.989]],.016,alu,'steel')
  }

  // The searchable aidBag body, supplied by createContainerView, sits at
  // (-168.2,237.1). Dress that same bag, keeping the grab point exposed.
  const x=6.9,z=3.8,y=s.ground(x,z),wax=0x777451
  box([x,y+.168,z],[.483,.349,.543],wax,.077,'cloth',[],2)
  const flap=row(11,t=>row(14,v=>{
    const a=2*t-1,k=2*v-1
    return [x+a*.228,y+.39-.138*(a**6+k**6)+.007*sin(9*k+4*a),z+k*.263]
  }))
  surface(flap,wax,'cloth')
  for(const edge of [flap[0],flap.at(-1),flap.map(a=>a[0]),flap.map(a=>a.at(-1))])
    tube(edge,.007,web,'cloth',5)
  box([x,y+.173,z+.263],[.326,.234,.079],shade,.038,'cloth')
  box([x,y+.173,z+.303],[.197,.179,.011],0xd0c9a9,.006,'cloth')
  for(const [w,h] of [[.132,.043],[.043,.136]])box([x,y+.173,z+.31],[w,h,.007],0xa13526,0,'cloth')
  for(const d of sides){
    box([x+d*.245,y+.145,z],[.102,.253,.291],shade,.049,'cloth')
    box([x+d*.26,y+.231,z],[.086,.105,.311],wax,.032,'cloth')
    const a=x+d*.187
    const sling=[[a,y+.061,z+.266],[a,y+.249,z+.277],[a,y+.364,z+.202],
      [a,y+.384,z+.038],[a,y+.355,z-.216],[a,y+.244,z-.272],[a,y+.023,z-.226]]
    surface(sling.map(([x,y,z])=>[[x-.021,y,z],[x+.021,y,z]]),deep,'cloth')
    box([a,y+.198,z+.277],[.062,.087,.022],black,.01,'rubber')
    box([a,y+.202,z+.289],[.041,.038,.009],iron,.005,'steel')
    box([x+d*.307,y+.189,z],[.022,.089,.053],deep,.01,'cloth')
    box([x+d*.32,y+.175,z],[.011,.042,.061],iron,0,'steel')
  }
  tube([[x-.094,y+.362,z],[x-.089,y+.462,z],[x+.089,y+.467,z],[x+.116,y+.36,z]],.019,deep,'cloth')
}

function fragments(b,s,rand){
  // The snapped blade left a strip of exposed spar at the folded tip.
  const strip=[[3.267,-1.812,.098],[3.273,-1.535,.022],[3.011,-.381,.059],[2.994,-.196,.094]]
    .map(([u,v,h],i)=>[-.157,.172].map(k=>[u+k,s.ground(u+k,v)+h+k*(i===0?.446:-.11),v+k*(i===0?.559:.111)]))
  b.surface(strip.slice(0,-1),deep)
  b.surface(strip.slice(-2),yellow)
  b.tube(strip.map(line=>line[0]),.016,iron,'steel',5)
  for(let i=0;i<8;i++){
    const a=mix(...strip[0],i/8)
    b.tube([a,[a[0],a[1]+.038,a[2]-.044-.033*sin(7*i)]],.011,alu,'steel',4)
  }
  for(let i=0;i<26;i++){
    const z=rand()*10.753-6.983,x=max(3.39,track(z)+(i%2?1:-1)*(1.474+rand()*1.718))
    const a=rand()*tau,w=.061+rand()**1.9*.371,d=w*(.36+rand()*.371)
    const at=(u,v)=>{
      const X=x+u*w*cos(a)-v*d*sin(a),Z=z+u*w*sin(a)+v*d*cos(a)
      return [X,s.ground(X,Z)+.028+w*(.155*u+.12*v+.228*abs(u+.3)),Z]
    }
    const strip=[-1,-.3,.418,.881].map(u=>[at(u,-.93),at(u+rand()*.214,.42+rand()*.58)])
    b.surface(strip,i%3?olive:alu,i%3?'paint':'steel',false)
    b.tube(strip.map(q=>q[0]),.008,iron,'steel',4)
    for(const u of [-.7,-.3,.1,.5]){
      const [X,Y,Z]=at(u,-.806)
      b.tube([[X,Y-.01,Z],[X,Y+.013,Z]],.012,alu,'steel',5)
    }
  }
}

function weather(part,tail){
  // Bake the dark cabin, burned magnesium around the fracture and soot
  // blowing back from both engines into the existing material batches.
  for(const mesh of part.children){
    if(mesh.name.endsWith('labels'))continue
    const {position:p,color:c}=mesh.geometry.attributes
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=abs(p.getZ(i))
      const soot=noise(x*4.35,y*7.25+z*4)+.5*noise(19*x,21*y-z)
      const edge=abs(x+(tail?3.26:2.965))+.271*soot
      const scorch=(1-smooth(.143,1.425,edge))*(.63+.28*soot)
      const under=tail?0:smooth(-.56,-1.892,y)
      const inside=!tail&&x> -2.32&&x<3.63&&z<1.171&&y<.378
      const ao=inside?1.09-.27*smooth(.321,1.1,z):1
      const fade=ao*clamp(1-.22*under-scorch+.121*soot,.176,1.29)
      c.setXYZ(i,c.getX(i)*fade*(1+.197*under),c.getY(i)*fade,c.getZ(i)*fade*(1-.15*under))
    }
  }
}

export function buildChalk2Crash(world,p,{lot,lamp,hide,group,sides}){
  const s=lot(world,'chalk2Crash',p,world.land.height(p.x,p.z))
  const {scene}=world,rand=rng(37126)
  // Some headless consumers expose only the text methods used by signs.
  const paintable=typeof document!=='undefined'&&document.createElement('canvas').getContext('2d')?.createImageData
  const b=wreckBatch(scene,paintable)
  const mount=(name,parent)=>{
    const part=b.finish(name)
    for(const mesh of part.children){
      const decal=mesh.name.endsWith('labels')
      mesh.castShadow=!decal;mesh.receiveShadow=true
      mesh.userData.shotSurface=decal?false:'metal'
      if(decal||mesh.name.endsWith('cloth'))hide(scene,mesh)
    }
    parent.add(part)
    return part
  }
  const hull=group(s.area,'Chalk-2 broken airframe',5.53,1.71,-.5)
  hull.rotation.set(.25,-PI/2-.13,-.203,'YXZ')
  hull.scale.setScalar(.86)
  cockpit(b,sides,rand)
  cabin(b,sides,rand)
  breakLine(b,rand,false)
  turbines(b,sides)
  gear(b,sides)
  rotor(b)
  weather(mount('Chalk-2 • nose and troop bay',hull),false)
  world.elt=lamp(hull,'Chalk-2 ELT beacon',-2.124,1.405,0,0xe01e0c,.139)
  world.elt.geometry.computeBoundingSphere()
  const rear=group(s.area,'Chalk-2 severed boom',6.705,.825,-4.11)
  rear.rotation.set(.395,-PI/2+.4,.118,'YXZ')
  rear.scale.setScalar(.86)
  tail(b,sides,rand)
  const fin=mount('Chalk-2 • stabilisers and tail rotor',rear)
  fin.position.x=3.18
  weather(fin,true)

  // Short collision spans follow the narrowing nose and the skewed boom.
  // Keep the north door, the cabin woodpile and the supply pod accessible.
  for(const [u,v,w,d,h] of [[5.67,-.591,2.12,4.13,2.48],[5.461,2.047,1.79,1.179,1.76],[5.422,2.973,1.218,.786,.989],
    [6.617,-4.492,1.297,1.354,1.334],[6.074,-6.026,.826,1.85,1.07],
    [5.543,-7.492,.582,1.421,.934],[4.949,-8.997,.637,1.706,.989]]){
    s.solid(u,s.ground(u,v)-.163,v,w,h+.163,d,'metal')
  }
  if(paintable)groundScar(s,scene,hide)
  gouges(s,sides,rand)
  timber(s,rand)
  cargo(b,s,sides)
  fragments(b,s,rand)
  hide(scene,mount('Chalk-2 • cargo and torn skins',s.area))
  s.finish('metal')
}
