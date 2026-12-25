// All cuts are made in the same local frame as the structural grid.
// +z is the outside face. A deck is modelled down from its walking plane.
import {masonry,finishId as m} from './urban-batch.js'
import {log,firepit} from './models/timber.js'
import {STATION_KINDS,stationPattern} from './models/homestead-stations.js'
import {lathe,lantern} from './models/fittings.js'
import {rng} from './land.js'
import {stile,railDepth,railRadius,rungBase,rungSpacing,rungRadius} from './ladder-grip.js'

const {abs,sin,cos,PI,min,max,ceil}=Math
const sides=[-1,1],pine=m.pine,iron=0x50504a,steel=0x697473,zinc=0xb8b8aa
const beams=[0x896747,0x76553a,0x644a38,0x95704b],fir=[0xaf8b64,0xb79b77,0xa9895f,0xa48058,0xba9870]
const slate=[0x9aa7a8,0xb3b5af,0xa3b0af,0x9ba6a5]
const timber=(i,finish=0)=>finish===2?fir[i%5]:beams[i%4]
const frame=t=>t===3?steel:0x856849,stock=t=>t===3?30:pine
const sink={add(){}}
function geometry(make){
  const k=masonry()
  make(k)
  return k.finish(sink,null,'Cut pattern').geometry
}

// Boundaries of individual photographed clapboards in chart 5, expressed
// as source pixels measured from the top. Crop out the seam when wrapping
// a cut beam. Keep the seam when modelling a lapped wall.
const plankRows=[38,104,183,252,326,400,471,545,618,693,764,840,910,989]
const plankV=(row,t,pad=4)=>1-(plankRows[row+1]-pad-t*(plankRows[row+1]-plankRows[row]-2*pad))/1024
function hewn(k,x,y,z,w,h,d,c,seed){
  // The same stock can be a vertical jamb or a horizontal transom.
  const tall=h>w,dx=w/2,dz=d/2,length=tall?h:w,breadth=tall?w:h
  const row=seed%13,span=min(.985,length*(length<1?1.33:.454))
  const start=.009+(1-span)*abs(sin(seed*53.2))*.96
  const low=.46+abs(sin(seed*11.63))*.27
  for(const side of sides){
    const face=(a,b,l)=>[x+(a-.5)*w,y+h*b,z+dz*side,start+(tall?b:a)*span,plankV(row,tall?a:b),l]
    k.face([face(0,0,low),face(1,0,tall?low:.93),face(1,1,.98),face(0,1,tall?.87:.99)],5,c,side<0)
    const point=(a,b)=>[x+(tall?dx*side:(a-.5)*w),y+(tall?h*a:side>0?h:0),z+(b-.5)*d,
      start+a*span,plankV((row+2)%13,b),a?.95:.68]
    k.face([point(0,0),point(1,0),point(1,1),point(0,1)],5,c,tall?side<0:side>0)
    const cap=(a,b)=>[x+(tall?(a-.5)*w:dx*side),y+(tall?(side>0?h:0):h*a),z+(b-.5)*d,
      .5+(a-.5)*min(1,breadth/d)*.76,.5+(b-.5)*min(1,d/breadth)*.76,.85]
    k.face([cap(0,0),cap(1,0),cap(1,1),cap(0,1)],m.rings,c,tall?side>0:side<0)
  }
}

// A cut head and a washer share a single silhouette. The head alone
// catches skylight, even when the plywood around it is heavily stained.
function bolt(k,x,y,z,side=1,r=.017){
  const rim=(i,d,w)=>[x+cos(i*PI/3)*r*w,y+sin(i*PI/3)*r*w,z+side*d]
  const face=(d,w,c)=>k.face(Array.from({length:6},(_,i)=>rim(i,d,w)),30,c,side<0)
  face(.001,1.42,0x453f34)
  face(.004,1.08,zinc)
  if(r>.014){
    face(.006,.81,0x777568)
    face(.007,.4,iron)
  }
}
function brace(k,p,q,width,t,c=frame(t)){
  const [x,y,z]=p,[a,b,d]=q
  const len=Math.hypot(a-x,b-y,d-z)
  const dx=(a-x)/len,dy=(b-y)/len,dz=(d-z)/len
  const h=Math.hypot(dx,dz)||1,w=.5*width
  const corner=([u,v,r],i,j)=>[u+w*(i*dz-j*dx*dy)/h,v+w*j*h,r-w*(i*dx+j*dz*dy)/h]
  const rim=[[-1,-1],[1,-1],[1,1],[-1,1]]
  for(let i=0;i<4;i++){
    const a=rim[i],b=rim[(i+1)%4]
    k.panel(corner(p,...b),corner(q,...b),corner(q,...a),corner(p,...a),stock(t),c,.77,.97,.98,width*.8)
  }
  for(const end of [p,q])k.face(rim.map(([a,b])=>[
    ...corner(end,a,b),.5+.28*a,.5+.28*b
  ]),t===3?m.rust:m.rings,c,end===p)
}

// Flat bearing surfaces between courses, rounded broadaxe facets on
// both faces, irregular bark at the rim and checks in the exposed cuts.
function course(k,l,r,y,h,seed,tail){
  const rnd=rng(seed*761+507),base=rnd()*.51,phase=rnd()*PI
  const ends=[[],[]],color=[0xa9815b,0xa77f5f,0xb2906f,0x9d7453,0x987455][seed%5]
  const n=12
  for(let i=0;i<n;i++){
    const a=2*PI*i/n+PI/n,s=sin(a),c=cos(a)
    for(let j=0;j<2;j++){
      const dy=min(.5,max(-.5,c*.563)),rot=a+phase
      const x=(j?r:l)+(rnd()-.5)*(tail?.014:.002)
      ends[j].push([x,y+h*(.5+dy),s*(.129+.011*rnd()),.5+.48*cos(rot),.5+.48*sin(rot),.83+.17*rnd()])
    }
  }
  const pt=(side,i,rough)=>{
    const [x,v,z]=ends[side][i%n]
    const grain=(side!==(seed&1)?.872:.013)+.114*abs(sin(seed*13))
    const u=rough?(i/n)*.466+base:plankV(seed%13,(v-y)/h,2)
    return [x,v,z,grain,u,.33+.78*abs(sin((i+.5)*2*PI/n))**1.7]
  }
  for(let i=0;i<n;i++){
    const rough=(i*3+seed)%7===0
    k.face([pt(0,i,rough),pt(0,i+1,rough),pt(1,i+1,rough),pt(1,i,rough)],rough?m.bark:5,color)
  }
  for(let j=0;j<2;j++){
    const inner=ends[j].map(([x,v,z,u,w,b])=>[x+(j?.002:-.002),y+h*.5+(v-y-h*.5)*.87,z*.87,u,w,b])
    k.face(inner,m.rings,0xe2b882,!j)
    for(let i=0;i<n;i++){
      const a=(i+1)%n
      k.face([ends[j][i],ends[j][a],inner[a],inner[i]],pine,0x725239,!j)
    }
  }
}

// Roll the galvanized steel, then add dark lap seams and narrow oxide
// trails from exposed fasteners. Texture offsets vary by reclaimed sheet.
function sheet(k,l,r,y,h,z,seed,c=slate[seed%4]){
  const count=max(1,Math.round((r-l)/.128)),pitch=(r-l)/count
  const random=rng(3119+seed*9191),u0=random()*.24,v0=random()*.09
  for(const side of sides){
    k.grid(count*5,2,6,c,(u,v,i,j)=>{
      const ridge=[0,0,.024,.025,.001][i%5],a=.45+.13*sin(seed*13+i)
      const shade=(ridge>.01?1.05:.82)*(j===0?a:j===1?1:.91)
      const t=j===1?.257:v
      return [l+(r-l)*u,y+h*t,z+ridge+side*.004,shade,
        u0+u*min(.74,(r-l)/2.3),v0+t*h/3.16]
    },side<0)
  }
  k.nearby(()=>{
    for(let i=0;i<count;i+=3){
      const x=l+(i+.5)*pitch
      for(const a of [.094,.906]){
        const height=y+h*a,depth=z+.03
        if(random()>.38){
          const length=min(a*h,.075+.275*random())
          k.face([[x-.012,height+.007,depth,.14,.88],[x-.006,height-length*.64,depth,.22,.18],
            [x+.002,height-length,depth,.85,.07],[x+.011,height+.007,depth,.94,.88]],m.rust,0x936d52)
        }
        bolt(k,x,height,depth,1,.012)
      }
    }
  })
}

// Align every section of an opening to the same survey-height course.
// The underside of each overlapping lip stays dark even in overcast light.
function siding(k,l,r,y,h,seed){
  const width=r-l,baseColor=[0xb8a684,0xc0ac90,0xb9a990,0xb8a287]
  const pitch=.2
  for(let i=Math.floor(y/pitch+.001);i<Math.ceil((y+h)/pitch-.001);i++){
    const bottom=max(y,i*pitch),top=min(y+h,(i+1)*pitch)
    const row=(i*5+seed*7)%13,shade=baseColor[(i+seed)%4]
    const lo=plankV(row,(bottom-i*pitch)/pitch,1)
    const hi=plankV(row,(top-i*pitch)/pitch,1)
    const u=x=>.019+((seed+i)%2?1.45-x:x+1.45)*.332
    const a=.113+.003*sin(i*7+seed),b=.082
    const contact=i===0?.51:i===13?.73:.92
    const point=(x,dx,v,z,d)=>[x,dx,z,u(x),v,(abs(x)>1.4?.76:.98)*d]
    // A small amount of cupping and lighter scuffing near the centre.
    const x=(l+r)*.5
    const edge=(start,end,j)=>k.face([
      point(start,bottom,lo,a,contact),point(end,bottom,lo,a,contact),
      point(end,top,hi,b,.63+.18*j),point(start,top,hi,b,.82-.18*j)
    ],5,shade)
    if(width>1.05){edge(l,x,1);edge(x,r,0)}
    else edge(l,r,i%2)
    k.face([[l,bottom,.045,0,0],[r,bottom,.045,1,0],[r,bottom,a,1,.09],[l,bottom,a,0,.09]],pine,0x6b503c)
    if(i%3===1&&width>.32)k.nearby(()=>{
      for(const px of [l+.142,r-.142])bolt(k,px,bottom+.028,a-.004,1,.008)
    })
  }
  const back=(x,t)=>[x,t,.029,.5+x*.324,.019+t*.34,t<.2?.52:.89]
  k.face([back(l,y),back(r,y),back(r,y+h),back(l,y+h)],5,0xb49c7a,true)
}

// Split the wall at the aperture. Jambs and the continuous lintel carry
// the same loads visually whether the door or shutters are swung open.
function wall(k,{kind,tier:t,q},seed,joints){
  const door=kind==='door',window=kind==='window',half=kind==='half'
  const hole=door?.651:window?.80:0,height=half?1.4:2.8
  const lintel=door?2.28:2.1,rnd=rng(6131+seed)
  let index=seed
  if(t===1){
    function logs(lo,hi,split){
      const count=Math.round((hi-lo)/.231),h=(hi-lo)/count
      for(let i=0;i<count;i++){
        const y=lo+i*h
        const tail=(Math.round(y/.23)+q)%2===0,end=tail?1.641+rnd()*.049:1.486
        const lengths=[end,1.498,1.432]
        const left=-lengths[joints&3],right=lengths[joints>>2]
        if(split){
          course(k,left,-hole,y,h,index++,tail)
          course(k,hole,right,y,h,index++,tail)
        }else course(k,left,right,y,h,index++,tail)
      }
    }
    if(!hole)logs(0,height,false)
    else{
      if(window)logs(0,1,false)
      logs(window?1:0,lintel,true)
      logs(lintel,height,false)
    }
  }else{
    function section(l,r,y,h){
      if(t===2)siding(k,l,r,y,h,seed)
      else{
        const n=ceil((r-l)/1.06),pitch=(r-l)/n
        for(let i=0;i<n;i++){
          sheet(k,l+i*pitch,l+(i+1)*pitch,y,h,.075,index++)
          if(i)k.box(l+i*pitch,y,.102,.045,h,.024,0x847e71,m.rust)
        }
      }
      index++
      const studs=ceil((r-l)/.716)
      for(let j=1;j<studs;j++)k.box(l+(r-l)*j/studs,y,-.017,.072,h,.115,frame(t),stock(t))
      if(h>.61){
        const flip=index%2===0
        brace(k,[l+.061,flip?y+.08:y+h-.08,-.09],[r-.061,flip?y+h-.08:y+.08,-.09],.072,t)
      }
    }
    const trim=stock(t)
    if(!hole)section(-1.45,1.45,0,height)
    else{
      section(-1.45,-hole,0,height)
      section(hole,1.45,0,height)
      if(window)section(-hole,hole,0,1)
      section(-hole,hole,lintel,height-lintel)
    }
    for(const side of sides){
      const x=side*1.425
      if(t===2)hewn(k,x,0,0,.148,height,.294,0x89705a,index++)
      else k.box(x,0,0,.148,height,.294,frame(t),trim)
      k.box(side*1.358,.095,.146,.029,height-.19,.035,t===3?0x9b9f9a:0xb89c7a,t===3?m.rust:pine)
      for(const y of [.094,height-.2]){
        k.box(x,y,0,.154,.083,.311,0x797565,m.rust)
        k.nearby(()=>{
          for(const offset of [-.043,.043])bolt(k,x+offset,y+.044,.156,1,.013)
        })
      }
    }
    for(const y of [0,height-.105]){
      if(door&&!y){
        for(const a of sides)k.box(a*1.029,0,0,.704,.104,.287,frame(t),trim)
      }else if(t===2)hewn(k,0,y,0,2.811,.104,.287,0x806a53,index++)
      else k.box(0,y,0,2.811,.104,.287,frame(t),trim)
    }
    if(t===3&&!door){
      const top=window?.68:height*.51
      k.box(0,top,0,2.74,.067,.235,iron,m.rust)
      k.box(0,top+.067,0,2.74,.017,.269,zinc,30)
    }
  }
  // Bent drip-edge cap on the header. The little return below the nose
  // throws rain clear of the sill instead of leaving a thick square bar.
  function flashing(y,w,d){
    const shade=t===3?0x8b938c:0x666960
    k.panel([-w,y,d],[w,y,d],[w,y+.043,.075],[-w,y+.043,.075],m.rust,shade,.76,.99,.97,.27)
    k.panel([-w,y-.041,d],[w,y-.041,d],[w,y,d],[-w,y,d],30,shade,.61,1,.99,.047)
    for(const s of sides)k.face([[w*s,y,d],[w*s,y-.04,d],[w*s,y-.04,.085],[w*s,y+.04,.085]],30,shade,s<0)
    k.panel([-w,y-.04,.078],[w,y-.04,.078],[w,y-.04,d],[-w,y-.04,d],30,iron,.43,.45)
  }
  if(door){
    flashing(2.421,.847,.291)
    for(const a of sides){
      k.box(a*.769,.047,.161,.049,2.292,.063,t===3?steel:0x8b7659,t===3?m.rust:pine)
      for(const y of [.153,2.231])bolt(k,a*.77,y,.192,1,.012)
    }
  }
  if(window){
    const casing=(x,y,w,h,d,tone,row)=>{
      if(t===3)k.box(x,y,0,w,h,d,steel,m.rust)
      else hewn(k,x,y,0,w,h,d,tone,row)
    }
    for(const a of sides){
      casing(a*.86,.954,.12,1.242,.318,0xc2ac88,seed+7+a)
      k.box(a*.942,.935,.139,.041,1.241,.047,t===3?iron:0x867158,stock(t))
      k.box(a*.87,.823,.163,.087,.099,.103,t===3?0x72766b:0x816744,m.rust)
    }
    casing(0,.904,1.976,.096,.437,0xaa9274,seed+2)
    casing(0,2.1,1.969,.109,.366,0x9b8469,seed+5)
    flashing(2.218,1.087,.316)
    k.box(0,.883,.136,1.937,.043,.073,0x625143,t===3?m.rust:pine)
    k.box(0,.973,.219,2.015,.027,.041,t===3?zinc:0xb89f7e,t===3?30:pine)
    for(const x of sides)for(const h of [1.135,1.81]){
      k.box(x*.866,h,.175,.112,.163,.033,iron,m.rust)
      k.pipe([x*.801,h,.204],[x*.801,h+.17,.204],.025,steel,8)
      k.nearby(()=>{
        for(const v of [.035,.131])bolt(k,x*.866,h+v,.193,1,.013)
        k.pipe([x*.801,h+.164,.204],[x*.801,h+.183,.204],.033,zinc,8,.027)
      })
    }
  }
  if(half)k.box(0,1.346,0,2.98,.054,.321,frame(t),stock(t))
}

// Shutters and the double gate use the same construction scaled to the
// span. The hinge pin is at the origin of each moving mesh.
function leaf(k,t,side,gate){
  const w=gate?2.807:.788,h=gate?2.407:1.052,x=-side*w/2
  const n=gate?15:5,pitch=w/n,trim=stock(t)
  if(t===3){
    sheet(k,x-w/2,x+w/2,0,h,-.02,gate?6:0,0x72867f)
    for(const a of sides){
      const u=x+a*(w/2-.019)
      k.box(u,0,-.008,.046,h,.079,0x635b4e,m.rust)
      k.box(x,a<0?0:h-.043,-.009,w,.043,.083,0x575e56,m.rust)
      k.nearby(()=>{
        for(const y of [.038,h-.038])bolt(k,u,y,-.051,-1,.011)
      })
    }
  }
  else for(let j=0;j<n;j++){
    const u=(j+.5)*pitch
    if(gate&&t===1)log(k,[-side*u,0,0],[-side*u,h,0],.104,j+441,false,false,8)
    else hewn(k,-side*u,0,0,pitch-.002,h,gate?.103:.058,
      gate?timber(j,t):[0x6d705a,0x727e6e,0x707961][j%3],j+23+side)
  }
  const d=gate?.101:.057,a=gate?.14:.079
  for(const s of sides){
    for(const y of [h*.17,h*.83]){
      k.box(x,y-a*.5,s*d,w,a,gate?.069:.04,frame(t),trim)
      const u=w*.316
      k.box(-side*u*.5,y-a*.34,s*(d+a*.27),u,a*.68,.018,iron,m.rust)
      k.nearby(()=>{
        for(const b of [.06,.66,.89])bolt(k,-side*u*b,y,s*(d+a*.27+.009),s,gate?.022:.011)
      })
    }
  }
  brace(k,[-side*.069,h*.205,-d],[-side*(w-.066),h*.798,-d],a*.75,t,t===3?0xb1a899:frame(t))
  // A rebated meeting stile covers the central crack when latched.
  if(side<0)k.box(w,.002,gate?.044:.011,gate?.121:.081,h-.004,gate?.046:.041,frame(t),trim)
  if(gate){
    const u=-side*(w-.09)
    k.box(u,1.009,.102,.182,.314,.036,iron,m.rust)
    k.pipe([u,1.166,.101],[u,1.166,.217],.031,zinc)
    k.pipe([u,1.038,.203],[u,1.306,.203],.027,steel)
    for(const s of sides)k.nearby(()=>bolt(k,u,1.165+s*.11,.12))
    if(side<0){
      k.box(x,.892,.113,.874,.249,.024,iron,m.rust)
      k.wall(x,.918,.127,.828,.203,m.warning)
      for(const a of sides)bolt(k,x+a*.419,1.021,.124,1,.008)
    }
  }else{
    const u=-side*(w-.082)
    k.box(u,.399,-.039,.079,.223,.031,0x716a5c,m.rust)
    for(const a of sides){
      k.pipe([u,.51+a*.059,-.043],[u,.51+a*.059,-.121],.013,steel,6)
      bolt(k,u,.51+a*.082,-.056,-1,.009)
    }
    k.pipe([u,.439,-.116],[u,.581,-.116],.017,0x9a9487,7)
    if(side<0){
      k.box(w,.461,.058,.147,.097,.023,steel,m.rust)
      k.box(w,.498,.071,.139,.026,.029,0xa69a78)
      for(const x of [w-.055,w+.055])bolt(k,x,.498,.089,1,.008)
    }
  }
}

function pillar(k,t,lo,gate=0){
  const radius=gate?.144:.155,x=gate*2.913,height=gate?2.62:2.8
  if(t===1){
    log(k,[x,lo,0],[x,height,0],radius,218+gate*2,false,false,12)
    for(const h of [height-.21,height-.176,height-.155]){
      lathe(k,x,h,0,[[0,radius*1.04],[.013,radius*1.14],[.026,radius*1.04]],0xb9915c,m.cloth,12)
    }
  }else{
    const w=radius*1.57
    k.box(x,lo,0,w,height-lo,w,frame(t),stock(t))
    if(t===3)for(const side of sides){
      k.box(x,lo,w*.5*side,w+.053,height-lo,.03,zinc,m.rust)
    }
    for(const h of [lo,height-.224]){
      k.box(x,h,0,w+.058,.22,w+.061,iron,m.rust)
      k.box(x,h+.049,0,w+.071,.025,w+.071,steel)
      for(const s of sides)bolt(k,x,h+.153,s*(w*.5+.031),s,.025)
    }
  }
  if(gate)for(const h of [.379,1.971]){
    k.pipe([x-gate*.097,h,.119],[x-gate*.097,h+.25,.119],.062,iron)
    k.box(x,h+.054,0,.27,.155,.346,steel,m.rust)
  }
}

function rail(k,t){
  for(const x of [-1.426,0,1.426]){
    if(t===1)log(k,[x,0,0],[x,1.02,0],.086,42+Math.round((x+1.426)*3))
    else{
      k.box(x,0,0,.121,1,.138,frame(t),stock(t))
      k.box(x,0,0,.178,.17,.16,iron,m.rust)
      bolt(k,x,.117,.081)
    }
  }
  for(const y of [.41,.994]){
    if(t===1)log(k,[-1.5,y,0],[1.5,y,0],.08,12+Math.round(y*10))
    else k.box(0,y-.057,0,2.998,.113,.166,frame(t),stock(t))
  }
  if(t>1)for(let j=-6;j<=6;j++){
    if(j)k.pipe([j*.201,.414,0],[j*.201,.989,0],t===3?.014:.031,frame(t),t===3?6:5)
  }
}
function spikes(k,t,floor){
  const rnd=rng(164),metal=t===3
  for(let j=-7;j<=7;j++){
    const x=j*.2,z=.046*rnd(),top=2.15+rnd()*.19
    const base=min(-.041,floor(x,z))
    if(metal)k.pipe([x,base,z],[x,top-.245,z],.116,steel,8,.111,m.rust)
    else log(k,[x,base,z],[x,top-.225,z],.118,39+j,false,false,8)
    k.pipe([x,top-.246,z],[x+(rnd()-.5)*.08,top,z],.111,metal?zinc:0xe0bc89,6,.003,metal?30:pine)
    if(j%2)continue
    const y=1.26+rnd()*.16
    k.pipe([x,.936,.092],[x,y,.514],.071,frame(t),7,.067,stock(t))
    k.pipe([x,y,.514],[x,y+.169,.721],.069,metal?zinc:0xd4ab76,6,.003,stock(t))
  }
  for(const y of [.48,1.71]){
    k.box(0,y,-.09,2.98,.136,.109,frame(t),stock(t))
    if(t>1){
      k.box(0,y,.147,2.98,.083,.026,iron,m.rust)
      k.nearby(()=>{for(let i=-7;i<=7;i+=2)bolt(k,i*.2,y+.039,.161)})
    }
  }
}
function ladder(k,t){
  const metal=t===3,z=railDepth
  for(const s of sides){
    const x=s*stile
    // The mounting shoes sit at rung height, leaving a full hand-span
    // of rounded hardwood or tube clear between them for each grip.
    if(t===1)log(k,[x,-.012,z],[x,2.79,z],railRadius*1.07,37+s)
    else if(metal)k.pipe([x,0,z],[x,2.79,z],railRadius,0x939a91,14,railRadius,m.rust)
    else{
      const corner=(j,h)=>[x+railRadius*cos(j*PI/6),h*2.79,z-railRadius*sin(j*PI/6),
        .01+h*.98,plankV(s+5,.04+j*.075),.76+h*.24]
      for(let i=0;i<12;i++)k.face([corner(i,0),corner(i+1,0),corner(i+1,1),corner(i,1)],5,0xa88663)
      k.face(Array.from({length:12},(_,i)=>corner(i,1)),m.rings,0xb79976)
    }
    for(const y of [rungBase,rungBase+4*rungSpacing,rungBase+8*rungSpacing]){
      k.box(x,y-.036,.107,.066,.072,.165,metal?steel:0x84674e,stock(t))
      k.box(x,y-.035,z,.075,.07,.075,0x908b77,m.rust)
      bolt(k,x,y,.218,1,.015)
      k.nearby(()=>{
        for(const h of [-.032,.032])k.box(x,y+h,.216,.074,.005,.009,0x9c9589,m.rust)
      })
    }
  }
  for(let i=0;i<9;i++){
    const y=rungBase+rungSpacing*i
    if(t===1)log(k,[-stile-.036,y,z],[stile+.036,y,z],rungRadius,88+i,false,false,10)
    else if(metal)k.pipe([-stile,y,z],[stile,y,z],rungRadius,zinc,12)
    else{
      hewn(k,0,y-rungRadius,z,2*stile,2*rungRadius,.062,0xb89c73,7*i+2)
      // Hand-worn leading arris, drawbored through both stiles.
      k.panel([-.236,y+.023,.212],[.236,y+.023,.212],[.236,y+.032,.203],[-.236,y+.032,.203],
        5,0xc4a77f,.79,1,.848,.012)
      if(i%4)for(const s of sides){
        const x=s*stile
        k.box(x-s*.009,y-.018,z+.029,.056,.036,.008,0x7b7769,m.rust)
        bolt(k,x,y,z+.033,1,.015)
      }
    }
    if(t===1)for(const s of sides)lathe(k,s*stile,y-.04,z,[
      [0,.028],[.009,.045],[.02,.041],[.031,.046],[.04,.041],[.051,.046],[.06,.041],[.071,.045],[.08,.028]
    ],0x9c793f,m.cloth,8)
  }
}

function feet(k,t,floor){
  for(const s of sides)for(const a of sides){
    const x=s*1.3,z=a*1.3,y=floor(x,z)
    if(y>-.12)continue
    if(t===1)log(k,[x,y,z],[x,-.086,z],.113,35+s+2*a)
    else{
      k.box(x,y,z,.182,-.09-y,.182,frame(t),stock(t))
      for(const b of [y,-.312]){
        k.box(x,b,z,.211,.154,.212,steel,m.rust)
        k.box(x,b+.018,z,.257,.032,.256,iron,30)
        bolt(k,x,b+.102,z+a*.107,a)
      }
    }
    // Chocked stone foot, packed down below the sampled soil line.
    if(y<-.278){
      lathe(k,x,y,z,[[.035,.187],[.099,.179],[.14,.158],[.156,.106]],
        0x85816f,1,7,.68)
      if(t===1)lathe(k,x,y+.167,z,[[0,.112],[.009,.122],[.046,.121],[.053,.108]],0x605546,m.rust,9)
    }
    if(y<-.78){
      const j=max(-1.14,y+.19)
      brace(k,[x,j,z],[x-.71*s,-.146,z],.122,t)
      brace(k,[x,j,z],[x,-.146,z-.71*a],.122,t)
    }
  }
}

// Bevel the top arris and UV the grain along the plank. The seams are
// real, with a separate dark subfloor closing them against rain and light.
function deck(k,t,hatch,seed){
  const mat=stock(t)
  function run(l,r,lo,hi,n){
    const pitch=(hi-lo)/n
    k.panel([l,-.075,lo],[r,-.075,lo],[r,-.075,hi],[l,-.075,hi],mat,t===3?steel:0x95744f,.58,.58)
    k.panel([l,-.068,hi],[r,-.068,hi],[r,-.068,lo],[l,-.068,lo],mat,0x443627,.64,.64)
    for(let i=0;i<n;i++){
      const z=lo+pitch*(i+.5),length=r-l,x=(l+r)/2
      const color=t===3?slate[(seed+i)%4]:fir[(seed+i)%5]
      k.box(x,-.074,z,length,.073,pitch-.004,color,t===3?6:mat)
      if(t===3){
        for(const side of sides)k.box(x,-.009,z+side*pitch*.41,length,.013,.011,zinc,m.rust)
      }else{
        const v=(seed+i)%8/8
        k.grid(1,3,m.deck,color,(u,w,a,b)=>[l+length*u,[-.005,0,0,-.005][b],
          z+pitch*[.496,.467,-.467,-.496][b],[.49,1,1,.61][b],u,v+w*.125])
      }
      if(t>1)k.nearby(()=>{
        for(const x of [l+.129,r-.129])k.face(Array.from({length:6},(_,i)=>[
          x+.011*sin(i*PI/3),.004,z+.011*cos(i*PI/3)]),30,iron)
      })
    }
  }
  if(hatch){
    run(-1.499,1.499,-1.499,.11,9)
    for(const s of sides){
      run(s<0?-1.499:.59,s<0?-.59:1.499,.11,1.45,8)
      k.box(s*.643,-.151,.78,.106,.159,1.343,frame(t),mat)
    }
    k.box(0,-.16,1.475,2.996,.166,.05,steel,m.rust)
    k.box(0,-.15,.075,1.181,.153,.07,frame(t),mat)
    for(const z of [.284,1.275]){
      k.box(-.681,.002,z,.19,.013,.103,steel,m.rust)
      k.pipe([-.59,.019,z-.064],[-.59,.019,z+.064],.025,iron,7)
    }
  }else run(-1.499,1.499,-1.499,1.499,t===1?15:18)
  for(const s of sides){
    const z=1.435*s
    if(!hatch||s<0)k.box(0,-.162,z,2.997,.106,.126,frame(t),mat)
    k.box(s*1.437,-.16,0,.12,.106,2.748,frame(t),mat)
    k.box(s*1.294,-.176,0,.122,.111,2.82,frame(t),mat)
    if(!hatch)k.box(s*.469,-.159,0,.097,.101,2.81,frame(t),mat)
    if(t>1)for(const a of sides)bolt(k,a*1.318,-.111,z+s*.063,s,.014)
  }
}
function lid(k,t){
  const d=1.326
  for(let i=0;i<7;i++){
    const x=.085+i*.1685,c=t===3?slate[i%4]:fir[i%5]
    k.box(x,-.074,0,.166,.073,d,c,stock(t))
    k.panel([x-.085,-.074,d/2],[x-.085,-.074,-d/2],[x+.085,-.074,-d/2],[x+.085,-.074,d/2],stock(t),c,.75,.86,.96,.116)
  }
  brace(k,[.063,-.096,-.463],[1.101,-.096,.467],.067,t)
  for(const z of [-.496,.495]){
    k.box(.585,-.143,z,1.121,.071,.084,frame(t),stock(t))
    k.panel([.025,-.143,z-.042],[1.145,-.143,z-.042],[1.145,-.143,z+.042],[.025,-.143,z+.042],stock(t),frame(t),.63,.64,.75,.051)
    k.box(.178,.001,z,.366,.014,.105,steel,m.rust)
    for(const u of [.097,.302])k.nearby(()=>k.pipe([u,.01,z],[u,.021,z],.014,iron,6))
  }
  k.box(1.071,0,0,.131,.014,.207,iron,m.rust)
  for(const z of [-.067,.067])k.pipe([1.071,.013,z],[1.071,.055,z],.015,zinc)
  k.pipe([1.071,.055,-.067],[1.071,.055,.067],.015,zinc)
}

function stairs(k,t,ramp,floor){
  const n=15,h=2.8/n,d=3/n,mat=stock(t)
  for(let i=0;i<n;i++){
    const y=i*h,z=1.5-i*d,c=t===3?slate[i%4]:fir[i%5]
    if(ramp){
      const l=-1.499,r=1.499
      k.panel([l,y,z],[r,y,z],[r,y+h,z-d],[l,y+h,z-d],mat,c,1,.97,.98,.19)
      k.panel([r,y-.107,z],[l,y-.107,z],[l,y+h-.107,z-d],[r,y+h-.107,z-d],mat,c,.43,.63,.98,.19)
      for(const x of [l,r])k.face([[x,y-.107,z],[x,y-.107+h,z-d],[x,y+h,z-d],[x,y,z]],mat,c,x<0)
      k.box(0,y-.015,z-.012,2.99,.046,.035,frame(t),mat)
    }else{
      k.box(0,y-.031,z-.027,2.943,h+.015,.051,frame(t),mat)
      k.box(0,y+h-.062,z-.101,2.994,.064,.216,c,mat)
      if(i<2){
        const b=y+h-.062
        k.panel([-1.497,b,z-.209],[1.497,b,z-.209],[1.497,b,z+.007],[-1.497,b,z+.007],mat,c,.59,.59)
      }
    }
  }
  for(const x of [-1.411,0,1.411]){
    brace(k,[x,-.114,1.47],[x,2.637,-1.467],.153,t)
    const lo=floor(x,-1.411),front=floor(x,1.411)
    k.box(x,lo,-1.411,.129,2.622-lo,.131,frame(t),mat)
    if(front<-.051)k.box(x,front,1.411,.136,.026-front,.148,frame(t),mat)
    brace(k,[x,.113,-1.405],[x,1.392,-.024],.11,t)
  }
  for(const y of [.153,2.48])k.box(0,y,-1.411,2.944,.093,.149,frame(t),mat)
}

// The roof plane agrees with roofAt over the grid. Rakes and eaves
// project beyond exposed edges only. Attaching a neighbor cuts the
// overhang back to a flush valley instead of overlapping both roof skins.
function roof(k,t,kind,seed,flush){
  const gable=kind==='gable',corner=kind==='corner',flat=kind==='flat',r=1.499
  const height=(x,z)=>.13+1.4*(gable?1-abs(x)/1.5:corner?.5-max(x,z)/3:flat?0:.5-z/3)
  const p=(x,z,h=0)=>[x,height(x,z)+h,z]
  const reach=side=>flush&(1<<side)?1.5:flat?1.637:gable&&side%2?1.84:1.769
  const x0=-reach(3),x1=reach(1),z0=-reach(2),z1=reach(0)
  const finish=t===3?6:t===2?4:m.deck
  const roofColor=t===3?0x8e9892:t===2?0xd2cabc:0x977759
  const edge=t===3?0x5b635f:0x856850,flashing=0x6f756e
  const rectangle=[[x0,z1],[x1,z1],[x1,z0],[x0,z0]]
  // Clip a single rectangle to the hip even if only one edge has a drip.
  function hip(sign){
    const out=[]
    for(let i=0;i<4;i++){
      const a=rectangle[i],b=rectangle[(i+1)%4]
      const u=(a[0]-a[1])*sign,v=(b[0]-b[1])*sign
      if(u>=0)out.push(a)
      if(u*v<0){
        const h=a[0]+(b[0]-a[0])*u/(u-v)
        out.push([h,h])
      }
    }
    return out
  }
  function panel(points,alongZ){
    const face=points.map(([x,z])=>{
      const u=alongZ?(z-z0)/(z1-z0):(x-x0)/(x1-x0)
      const v=gable?1-abs(x)/2.4:alongZ?(x1-x)/(x1-x0):(z1-z)/(z1-z0)
      return [...p(x,z),.008+.984*u,.008+.984*v,.79+.21*v]
    })
    k.face(face,finish,roofColor)
    k.face(face.map(([x,y,z,u,v])=>[x,y-.085,z,u,v,.73]),5,0x856b53,true)
  }
  if(gable){
    panel([[x0,z1],[0,z1],[0,z0],[x0,z0]],true)
    panel([[0,z1],[x1,z1],[x1,z0],[0,z0]],true)
    // Folded cap with a turned edge on each side of the ridge.
    for(const s of sides){
      const x=.128*s
      k.face([[0,1.567,z1,0,0],[x,1.438,z1,.21,0],[x,1.438,z0,.21,1],[0,1.567,z0,0,1]],m.rust,flashing,s<0)
    }
    k.box(0,1.446,(z0+z1)/2,.13,.098,z1-z0,edge,stock(t))
  }else if(corner){
    panel(hip(-1),false);panel(hip(1),true)
    const a=max(x0,z0),b=min(x1,z1)
    brace(k,p(a,a,-.036),p(b,b,-.036),.118,3,flashing)
  }else panel(rectangle,false)

  // Keep sheet ribs parallel to runoff. For weathered shingles a narrow
  // folded lap edge catches the sun between courses of the lichen chart.
  if(gable&&t===2){
    for(const s of sides)for(const v of [.151,.253,.348,.452,.555,.658,.754]){
      const x=v*2.4*s
      if(x<x0+.02||x>x1-.02)continue
      k.face([p(x,z1,.013),p(x,z0,.013),p(x,z0,-.002),p(x,z1,-.002)],30,0x535448,s>0)
    }
  }else if(t!==2)for(let i=1;i<19;i++){
    const u=x0+(x1-x0)*i/19,v=z0+(z1-z0)*i/19
    const rib=(a,b)=>brace(k,a,b,t===3?.026:.019,t,t===3?steel:beams[(seed+i)%4])
    if(gable&&t===3){rib(p(x0,v),p(0,v));rib(p(0,v),p(x1,v))}
    else if(gable)rib(p(u,z0),p(u,z1))
    else if(corner){
      if(u<z1)rib(p(u,max(z0,u)),p(u,z1))
      if(v<x1)rib(p(max(x0,v),v),p(x1,v))
    }else if(t===3)rib(p(u,z1),p(u,z0))
    else rib(p(x0,v),p(x1,v))
  }

  for(let i=0;i<4;i++){
    if(flush&(1<<i))continue
    const [x,z]=rectangle[i],[a,b]=rectangle[(i+1)%4]
    const line=[[x,z],[a,b]]
    if(gable&&i%2===0)line.splice(1,0,[0,z])
    if(corner&&(x-z)*(a-b)<0){
      const v=i%2?x:z
      line.splice(1,0,[v,v])
    }
    for(let j=1;j<line.length;j++){
      const l=line[j-1],u=line[j]
      brace(k,p(...l,-.095),p(...u,-.095),.129,t,edge)
      brace(k,p(...l,-.007),p(...u,-.007),.048,3,flashing)
    }
    if((gable&&i%2)||kind==='shed'&&!i){
      const dx=i===1?.098:i===3?-.098:0,dz=i===0?.098:0
      k.pipe([x+dx,height(x,z)-.101,z+dz],[a+dx,height(a,b)-.101,b+dz],.059,0x78817b,8,.059,m.rust)
    }
  }
  for(const s of sides){
    // Keep the closing boards on the wall line, behind the exposed
    // rafter ends. The triangular vent is backed by a solid dark reveal.
    function facade(a,b){
      const [x,y,z]=a,[u,h,v]=b
      const horizontal=z===v,uv=(x,z)=>.5+(horizontal?x:z)*.321
      const side=[[x,.002,z,uv(x,z),.01,.71],[u,.002,v,uv(u,v),.01,.71],
        [u,h-.04,v,uv(u,v),h*.348,.58],[x,y-.04,z,uv(x,z),y*.348,.58]]
      k.face(side,t===3?6:5,t===3?slate[seed%4]:0xb8a588)
      k.face(side.map(([x,y,z,a,b])=>[x*.989,y,z*.989,a,b,.67]),5,0x927b62,true)
      if(t===3){
        const n=Math.round(Math.hypot(x-u,z-v)/.164)
        for(let j=1;j<n;j++){
          const rise=y+(h-y)*j/n
          if(rise>.26)k.box(x+(u-x)*j/n,.08,z+(v-z)*j/n,.031,rise-.151,.031,steel,m.rust)
        }
      }
    }
    if(gable){
      facade(p(-r*s,r*s),p(0,r*s));facade(p(0,r*s),p(r*s,r*s))
      if(!(flush&(s>0?1:4))){
        for(const a of sides)brace(k,[a*.933,.04,s*1.505],[a*.231,1.023,s*1.505],.073,t)
        k.box(0,.309,s*1.52,.612,.438,.093,edge,stock(t))
        k.face([[-.26,.345,1.571*s,0,0],[.26,.345,1.571*s,1,0],[.26,.702,1.571*s,1,1],
          [-.26,.702,1.571*s,0,1]],28,0x635d53,s<0)
        k.box(0,.723,s*1.567,.705,.055,.133,edge,stock(t))
        for(const a of sides)bolt(k,a*.278,.373,s*1.57,s,.015)
      }
      for(const z of [-1.33,-.47,.47,1.33])brace(k,p(s>0?x1:x0,z,-.112),p(0,z,-.112),.106,t)
    }else{
      facade(p(-r*s,r*s),p(r*s,r*s))
      if(!corner)brace(k,p(s*.715,z1,-.119),p(s*.715,z0,-.119),.136,t)
    }
    facade(p(r*s,r*s),p(r*s,-r*s))
    k.box(0,-.041,s*1.433,2.99,.109,.136,frame(t),stock(t))
    k.box(s*1.433,-.041,0,.133,.109,2.749,frame(t),stock(t))
  }
}

function crate(k,t){
  const metal=t===3,mat=stock(t)
  for(let j=0;j<4;j++){
    const y=.066+j*.126
    for(const a of sides){
      const color=metal?slate[(j+1)%4]:fir[(j+1)%5]
      k.box(0,y,a*.301,1.103,.123,.067,color,mat)
      k.box(a*.525,y,0,.067,.125,.538,color,mat)
    }
  }
  for(let j=-2;j<=2;j++)k.box(0,.567,j*.132,1.148,.113,.128,metal?0x717874:fir[2+j],mat)
  for(const s of sides){
    k.box(s*.396,0,0,.129,.09,.651,frame(t),mat)
    k.box(s*.352,.67,0,.082,.03,.683,iron,m.rust)
    for(const a of sides){
      k.box(s*.352,.07,a*.337,.082,.613,.021,iron,m.rust)
      k.box(s*.524,.065,a*.299,.112,.552,.105,frame(t),mat)
      for(const y of [.113,.412,.6])bolt(k,s*.352,y,a*.349,a,.013)
      const x=.586*s
      k.pipe([s*.527,.392,a*.091],[x,.392,a*.091],.018,zinc)
    }
    k.pipe([s*.586,.392,-.091],[s*.586,.392,.091],.019,steel,7)
  }
  k.box(0,.416,.339,.142,.243,.018,steel,m.rust)
  k.box(0,.504,.353,.097,.101,.017,iron)
  k.pipe([0,.543,.352],[0,.543,.398],.023,zinc)
}

function bench(k,t){
  const mat=stock(t)
  for(let i=-2;i<=2;i++)k.box(0,.841,.152*i,1.689,.103,.148,t===3?slate[(i+2)%4]:fir[i+2],mat)
  for(const s of sides){
    for(const a of sides){
      brace(k,[s*.646,.022,a*.342],[s*.646,.86,a*.203],.109,t)
      brace(k,[s*.648,.468,a*.21],[s*.251,.817,a*.21],.082,t)
    }
    k.box(s*.646,.257,0,.141,.083,.661,frame(t),mat)
    k.box(s*.646,.759,0,.154,.089,.747,frame(t),mat)
    k.box(0,.712,s*.293,1.455,.139,.057,frame(t),mat)
    for(const a of sides)bolt(k,s*.658,.797,a*.334,a,.022)
  }
  k.box(0,.314,0,1.256,.115,.091,frame(t),mat)
  // Folded topo, field compass and hurricane lantern.
  k.flat(-.114,.947,.031,.693,.508,m.print,0xfff4d3)
  k.flat(.017,.95,.051,.413,.296,m.print,0xd3d6bd)
  lathe(k,-.306,.948,.136,[[0,.074],[.022,.074],[.024,.001]],0xb4996e,30,12)
  lathe(k,-.306,.971,.136,[[0,.065],[.003,.001]],0x414635,30,12)
  k.face([[-.321,.976,.154],[-.292,.976,.148],[-.318,.976,.079]],30,0xd5824a)
  k.pipe([.26,.958,.28],[.436,.958,.002],.009,0xb17736)
  lantern(k,.605,.95,-.21)
}

function barrel(k,t){
  const metal=t===3
  const profile=[[0,.336],[.051,.363],[.527,.42],[.986,.376],[1.071,.348]]
  for(let i=0;i<18;i++){
    // Curved staves with a little cupping and dark caulk at each seam.
    k.grid(3,4,metal?m.rust:pine,metal?0x6e8481:fir[(i*3)%5],(u,v,a,j)=>{
      const [y,r]=profile[j],angle=2*PI*(u+i)/18,w=r-(a===0||a===3?.004:0)
      return [w*sin(angle),y,w*cos(angle),a===0||a===3?.62:.96,v,.15*u+i%5*.16]
    })
  }
  for(const [y,r] of [[.078,.375],[.251,.396],[.821,.406],[.963,.391]]){
    lathe(k,0,y,0,[[0,r-.012],[.009,r],[.055,r],[.064,r-.018]],iron,m.rust,22)
    bolt(k,0,y+.031,r)
  }
  lathe(k,0,0,0,[[1.068,.36],[1.091,.36],[1.098,.312],[.99,.309],[.042,.302],[.035,.001]],0x736c55,metal?m.rust:pine,20)
  // Brass bib cock points out of the lower hoop, away from the bung.
  k.pipe([0,.349,.369],[0,.349,.483],.031,0xbaa268,8)
  k.pipe([0,.316,.466],[0,.381,.466],.036,0x927c56,8)
  k.pipe([0,.352,.436],[0,.429,.436],.016,iron)
  k.pipe([-.057,.424,.436],[.057,.424,.436],.017,0xb9603a,7)
}

function brazier(k){
  for(let i=0;i<3;i++){
    const a=i*PI*2/3,x=sin(a),z=cos(a)
    k.pipe([x*.358,0,z*.358],[x*.254,.804,z*.254],.034,iron,7)
    k.pipe([x*.358,.003,z*.358],[x*.358,.031,z*.358],.069,steel,8)
  }
  lathe(k,0,0,0,[[.327,.007],[.35,.274],[.394,.322],[.48,.347],[.516,.347]],0x605e53,m.rust,16)
  for(let i=0;i<16;i++){
    const x=sin(i*PI/8),z=cos(i*PI/8)
    k.pipe([x*.328,.438,z*.328],[x*.433,.889,z*.433],.024,steel,6)
  }
  for(const [y,r] of [[.502,.349],[.797,.424],[.873,.445]]){
    lathe(k,0,y,0,[[0,r-.031],[.007,r],[.045,r],[.053,r-.027]],iron,m.rust,16)
  }
  for(let i=0;i<7;i++){
    const x=.316*sin(i*2.34),z=.316*cos(i*2.34)
    log(k,[x,.578,z],[-x,.676+i*.043,-z],.064,i,false,true,8)
  }
}
export function fireVent(p){
  if(p.kind==='campfire')return {x:p.x,y:p.y+.18,z:p.z,size:.62}
  if(p.kind==='smoker'){
    // The flue is offset towards the back right. Keep the source under the
    // rain cap so just the tips of the embers escape with the smoke.
    return {x:p.x+.184*p.nz-.128*p.nx,y:p.y+2.108,z:p.z-.128*p.nz-.184*p.nx,size:.16}
  }
  return p.tier===1?{x:p.x,y:p.y+.087,z:p.z,size:.45}:{x:p.x,y:p.y+.71,z:p.z,size:.54}
}

// A kit contains static joinery, optional moving leaves and their hinges.
// Only the origin-dependent cuts need to be made per placement.
export function pattern(p,land,variant,joints=0){
  const {kind,tier:t}=p
  if(STATION_KINDS.includes(kind))return stationPattern(kind,t,variant)
  const floor=(x,z)=>p.ground?min(0,land.height(p.x+p.nz*x+p.nx*z,p.z+p.nz*z-p.nx*x)-p.y-.084):0
  const main=geometry(k=>{
    switch(kind){
      case 'wall':case 'window':case 'half':case 'door':wall(k,p,variant,joints);break
      case 'ladder':ladder(k,t);break
      case 'rail':rail(k,t);break
      case 'spikes':spikes(k,t,floor);break
      case 'gate':for(const s of sides)pillar(k,t,floor(s*2.913,0),s);break
      case 'pillar':pillar(k,t,floor(0,0));break
      case 'foundation':feet(k,t,floor);deck(k,t,false,variant);break
      case 'floor':case 'hatch':deck(k,t,kind==='hatch',variant);break
      case 'stairs':case 'ramp':stairs(k,t,kind==='ramp',floor);break
      case 'flat':case 'gable':case 'shed':case 'corner':roof(k,t,kind,variant,joints);break
      case 'bench':bench(k,t);break
      case 'crate':crate(k,t);break
      case 'barrel':barrel(k,t);break
      case 'fire':{
        const scale=t===1?.675:1
        if(t===1)firepit(k,0,0,0)
        else brazier(k)
        const lo=min(floor(.32,.32),floor(-.32,-.32),floor(.32,-.32),floor(-.32,.32))
        if(lo<-.08){
          lathe(k,0,0,0,[[lo/.9,.427/scale],[-.073,.401/scale],[-.058,.44/scale],[.004,.438/scale],[.004,.001]],0xa29e8c,1,13)
        }
        break
      }
      default:throw Error('Unknown building part '+kind)
    }
    // On uneven ground, embed the sill supports instead of suspending
    // perimeter fences and freestanding furniture above the hillside.
    if(p.ground&&kind!=='gate'&&kind!=='spikes'&&kind!=='pillar'&&kind!=='foundation'&&kind!=='fire'){
      if(p.type==='WALL'){
        for(const s of sides){
          const x=1.394*s,lo=floor(x,0)
          if(lo<-.081)k.box(x,lo,0,.144,-lo+.077,.142,frame(t),stock(t))
        }
        if(kind!=='rail'){
          const low=min(floor(-1.42,0),floor(1.42,0),floor(0,0))
          if(low<-.08)k.box(0,low,0,2.921,-low,.171,frame(t),stock(t))
        }
      }else if(['bench','crate','barrel'].includes(kind)){
        const w=kind==='bench'?.641:kind==='crate'?.397:.216
        for(const s of sides)for(const a of sides){
          const x=w*s,z=a*(kind==='bench'?.315:.203),lo=floor(x,z)
          k.box(x,lo,z,.126,-lo+.06,.118,frame(t),stock(t))
        }
      }
    }
  })
  const moves=[]
  if(kind==='fire'&&t===1)main.scale(.675,.9,.675)
  if(kind==='gate'||kind==='window'){
    const gate=kind==='gate'
    for(const s of sides)moves.push({
      geometry:geometry(k=>leaf(k,t,s,gate)),
      x:s*(gate?2.815:.8),y:gate?.079:1.023,z:gate?.114:.204,
      axis:'y',angle:s*(gate?PI/2:2.204)
    })
  }else if(kind==='hatch'){
    moves.push({geometry:geometry(k=>lid(k,t)),x:-.59,y:.002,z:.78,axis:'z',angle:1.716})
  }else if(kind==='barrel'){
    moves.push({
      geometry:geometry(k=>k.face(Array.from({length:20},(_,i)=>[
        .309*sin(i*PI/10),0,.309*cos(i*PI/10),.5+.498*sin(i*PI/10),.5+.498*cos(i*PI/10)
      ]),m.glass,0xa5d4de)),x:0,y:.05,z:0,axis:'level'
    })
  }
  return {main,moves}
}

