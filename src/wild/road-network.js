// Shared surveyed centerlines in metres. The render mask, grade, road
// noise, steering grip, tree exclusion and field map all use this network.
import {roads as streets} from './urban-roads.js'
const {min,max,abs,floor,sin,cos,PI,sqrt}=Math
const curve=t=>{t=min(1,max(0,t));return t*t*(3-2*t)}
const ease=(lo,hi,t)=>curve((t-lo)/(hi-lo))
export const branch=x=>{
  const coast=113-.11*x+12*sin(.017*x)
  return coast+(72-coast)*ease(320,390,x)
}
export const link=x=>-146+61*ease(-54,96,x)
const track=z=>13+47*sin(.007*z)+14*sin(.026*z)+.00057*z*z+60*ease(30,145,-z)
const south=z=>z<264?158:158+(track(z)-158)*ease(264,343,z)
const west=z=>-130-9*sin(PI*(z+61)/(branch(-130)+61))**2
const east=z=>155+3*ease(-25,branch(158),z)+10*sin(PI*(z+25)/(branch(158)+25))**2
const crossroads=branch(56.5)
function points(lo,hi,at,spacing=2){
  const n=Math.ceil((hi-lo)/spacing)
  return Array.from({length:n+1},(_,i)=>at(lo+i*(hi-lo)/n))
}
function bezier(a,b,c,d,n){
  return points(0,1,t=>{
    const v=1-t
    return [0,1].map(i=>a[i]*v**3+3*b[i]*v*v*t+3*c[i]*v*t*t+d[i]*t**3)
  },1/n)
}

// The mill road leaves the highway squarely and sweeps around the
// hillside into the west entrance. No gravel track runs under that bend.
const bend=[
  ...bezier([56.5,crossroads],[56.5,136],[54,152],[60,173],30),
  ...bezier([60,173],[68,201],[72,207],[92,207],28).slice(1),
  [103,207]
]
// Port's cannery road follows the bluff, inland of the beach. Its last
// bend meets the highway inside the paved parking court.
const bluff=[
  ...bezier([-175,-64],[-175,-34],[-219,-22],[-219,19],46),
  ...bezier([-219,19],[-219,94],[-205,78],[-205,108],48).slice(1),
  [-205,branch(-205)]
]
// The old highway enters Main Street. A second paved route loops up
// through the cabin pass, returning at the north end of town.
const pass=[
  ...bezier([368,branch(368)],[368,16],[359,-5],[368,-63],62),
  ...bezier([368,-63],[375,-112],[390,-118],[417,-118],39).slice(1),
  ...bezier([417,-118],[451,-118],[454,-91],[446,-57],39).slice(1),
  ...bezier([446,-57],[439,-27],[446,-16],[446,16],35).slice(1)
]
const spur=[
  ...bezier([446,128],[446,151],[431,161],[441,187],32),
  ...bezier([441,187],[452,215],[447,217],[430,217],23).slice(1)
]
export const ruralRoads=[
  {id:'coast',points:points(-212,390,x=>[x,branch(x)])},
  {id:'pass',points:pass,width:6.3},
  {id:'ridge',points:[[502,72],[576,72]]},
  {id:'spur',dirt:true,points:spur},
  {id:'bluff',points:bluff,width:6.3},
  {id:'link',points:points(-54,96,x=>[x,link(x)])},
  {id:'port',points:points(-61,branch(-130),z=>[west(z),z])},
  {id:'creek',points:points(-25,branch(158),z=>[east(z),z])},
  {id:'mill',points:[[158,branch(158)],[158,154]]},
  {id:'bend',points:bend},
  {id:'trail',dirt:true,points:points(-365,crossroads,z=>[track(z),z])},
  {id:'logging',dirt:true,points:points(233,576,z=>[south(z),z])}
]
export const junctions=[bluff[0],bluff.at(-1),[-212,branch(-212)],[-130,branch(-130)],[158,branch(158)],[56.5,crossroads],[track(-110),link(track(-110))],pass[0],pass.at(-1),[390,72],[502,72]]
export const roadSpan=576,resolution=2304
const stride=resolution/(roadSpan*2)
const invStride=1/stride
const coord=i=>(i+.5)*invStride-roadSpan
const index=v=>max(0,min(resolution-1,floor((v+roadSpan)*stride)))
const limit=40
const encode=d=>d<7?max(0,Math.round(d*32)):min(255,224+Math.round((d-7)*31/33))
const decode=v=>v<224?v/32:7+(v-224)*33/31
const decodeTable=Float32Array.from({length:256},(_,v)=>decode(v))
const size=resolution*resolution
let roadData

// A segment raster writes into a working strip. Each pixel is resolved
// once per road, so a curve cannot acquire seams at its sample points.
let clipLo=0,clipHi=0
function clipLine(cx,cz,b,rhs,ge){
  if(cx>1e-12){
    const lim=(rhs-cz*b)/cx
    if(ge){if(lim>clipLo)clipLo=lim}else if(lim<clipHi)clipHi=lim
    return clipLo<=clipHi
  }
  if(cx<-1e-12){
    const lim=(rhs-cz*b)/cx
    if(ge){if(lim<clipHi)clipHi=lim}else if(lim>clipLo)clipLo=lim
    return clipLo<=clipHi
  }
  return ge?cz*b>=rhs:cz*b<=rhs
}
function stampRow(j,aMin,aMax,ox,x,z,nx,nz,len,segStart,reachSq,needPaint,buf){
  let k0=Math.ceil((ox+aMin+roadSpan)*stride-.5)
  let k1=floor((ox+aMax+roadSpan)*stride-.5)
  if(k0<0)k0=0
  if(k1>=resolution)k1=resolution-1
  if(k0>k1)return
  const b=(j+.5)*invStride-roadSpan-z
  const row=j*resolution,tBase=nz*b,lBase=-nx*b
  let a=(k0+.5)*invStride-roadSpan-x
  const {distSq,axis,along}=buf
  let touched=buf.touched,n=buf.len
  for(let k=k0;k<=k1;k++,a+=invStride){
    const p=row+k
    const t=nx*a+tBase,lateral=nz*a+lBase
    const over=t<0?-t:t>len?t-len:0
    const d2=over===0?lateral*lateral:lateral*lateral+over*over
    if(d2>=reachSq)continue
    const stored=d2+1,prevD=distSq[p]
    if(prevD!==0&&stored>=prevD)continue
    if(prevD===0){
      if(n===touched.length){
        const grown=new Int32Array(n*2)
        grown.set(touched);touched=buf.touched=grown
      }
      touched[n++]=p
    }
    distSq[p]=stored
    if(needPaint&&d2<=49){axis[p]=lateral;along[p]=segStart+t}
  }
  buf.len=n
}
function writeDirt(data,distSq,touched,n){
  for(let idx=0;idx<n;idx++){
    const p=touched[idx],d=sqrt(distSq[p]-1)
    distSq[p]=0
    const e=encode(d),at=p*4+3
    if(e<data[at])data[at]=e
  }
}
function writePaved(data,distSq,axis,along,touched,n,halfOff,rural,urban,phase){
  for(let idx=0;idx<n;idx++){
    const p=touched[idx],i=p*4,d=sqrt(distSq[p]-1)
    distSq[p]=0
    const w=d+halfOff,prev=decodeTable[data[i]]
    const bevel=rural&&prev<7&&w<7?max(0,4-abs(w-prev))**2/16:0
    data[i]=encode(min(w,prev)-bevel)
    if(w>prev||w>6)continue
    data[i+1]=Math.round(128+min(7,max(-7,axis[p]))*17)
    data[i+2]=urban?0:Math.round(185+65*cos(2*PI*((along[p]+phase)*.128-.71)))
  }
}
function paintRoad(points,dirt,width,urban,data,buf){
  const reach=urban?6:dirt?24:34,reachSq=reach*reach,pad=.05
  const needPaint=!dirt,segCount=points.length-1
  buf.len=0
  let length=0,nx=0,nz=0,len=0,nextNx=0,nextNz=0,nextLen=0
  if(segCount>0){
    const dx=points[1][0]-points[0][0],dz=points[1][1]-points[0][1]
    nextLen=Math.hypot(dx,dz);nextNx=dx/nextLen;nextNz=dz/nextLen
  }
  for(let i=1;i<=segCount;i++){
    const p0=points[i-1],p1=points[i],x=p0[0],z=p0[1],u=p1[0],v=p1[1]
    nx=nextNx;nz=nextNz;len=nextLen
    if(i<segCount){
      const p2=points[i+1],dx2=p2[0]-u,dz2=p2[1]-v
      nextLen=Math.hypot(dx2,dz2);nextNx=dx2/nextLen;nextNz=dz2/nextLen
    }
    // 1) Oriented rectangular slab
    const tLo=-pad,tHi=len+pad,z0=tLo*nz,z1=tHi*nz,zSpan=abs(nx)*reach
    const jStart=index(z+min(z0,z1)-zSpan),jEnd=index(z+max(z0,z1)+zSpan)
    for(let j=jStart;j<=jEnd;j++){
      const b=(j+.5)*invStride-roadSpan-z
      clipLo=-1e9;clipHi=1e9
      if(!clipLine(nx,nz,b,tLo,true)||!clipLine(nx,nz,b,tHi,false))continue
      if(!clipLine(nz,-nx,b,-reach,true)||!clipLine(nz,-nx,b,reach,false))continue
      stampRow(j,clipLo,clipHi,x,x,z,nx,nz,len,length,reachSq,needPaint,buf)
    }
    // 2) Start endpoint half-disk at P0
    if(i===1){
      const j0=index(z-reach),j1=index(z+reach)
      for(let j=j0;j<=j1;j++){
        const b=(j+.5)*invStride-roadSpan-z,rem=reachSq-b*b
        if(rem<=0)continue
        const rA=sqrt(rem)
        clipLo=-rA;clipHi=rA
        if(clipLine(nx,nz,b,pad,false))
          stampRow(j,clipLo,clipHi,x,x,z,nx,nz,len,length,reachSq,needPaint,buf)
      }
    }
    // 3) End endpoint half-disk at PM, or convex outer wedge at interior vertex Pi
    if(i===segCount){
      const j0=index(v-reach),j1=index(v+reach)
      for(let j=j0;j<=j1;j++){
        const bv=(j+.5)*invStride-roadSpan-v,rem=reachSq-bv*bv
        if(rem<=0)continue
        const rA=sqrt(rem)
        clipLo=-rA;clipHi=rA
        if(clipLine(nx,nz,bv,-pad,true))
          stampRow(j,clipLo,clipHi,u,x,z,nx,nz,len,length,reachSq,needPaint,buf)
      }
    }else{
      const cross=nx*nextNz-nz*nextNx
      if(abs(cross)>1e-7||nx*nextNx+nz*nextNz<0){
        const s=cross>=0?1:-1,n1z=-s*nx,n2z=-s*nextNx
        let bLo=min(0,n1z*reach,n2z*reach)-.1,bHi=max(0,n1z*reach,n2z*reach)+.1
        if(nz>=0&&nextNz<=0)bHi=reach
        if(nz<=0&&nextNz>=0)bLo=-reach
        const j0=index(v+bLo),j1=index(v+bHi)
        for(let j=j0;j<=j1;j++){
          const bv=(j+.5)*invStride-roadSpan-v,rem=reachSq-bv*bv
          if(rem<=0)continue
          const rA=sqrt(rem)
          clipLo=-rA;clipHi=rA
          if(clipLine(nx,nz,bv,-pad,true)&&clipLine(nextNx,nextNz,bv,pad,false))
            stampRow(j,clipLo,clipHi,u,x,z,nx,nz,len,length,reachSq,needPaint,buf)
        }
      }
    }
    length+=len
  }
  if(dirt)writeDirt(data,buf.distSq,buf.touched,buf.len)
  else{
    const vertical=abs(points[0][0]-points[1][0])<abs(points[0][1]-points[1][1])
    const start=points[0][vertical?1:0]
    // Match the paint phase at the town entrance after going round a bend.
    const phase=points===bend?103-length:start
    writePaved(data,buf.distSq,buf.axis,buf.along,buf.touched,buf.len,3.58-width*.5,!urban,urban,phase)
  }
}
function build(){
  const data=new Uint8Array(size*4)
  new Uint32Array(data.buffer).fill(0xffffffff)
  const buf={distSq:new Float32Array(size),axis:new Float32Array(size),along:new Float32Array(size),touched:new Int32Array(300000),len:0}
  for(const r of ruralRoads)paintRoad(r.points,!!r.dirt,r.width??7.16,false,data,buf)
  for(const {x1,z1,x2,z2,width} of streets)paintRoad([[x1,z1],[x2,z2]],false,width,true,data,buf)
  // Paint ends before turn-in. Don't draw either centerline or shoulder
  // stripes across a junction, even where the through road is unpaved.
  for(const [x,z] of junctions){
    for(let j=index(z-10);j<=index(z+10);j++)for(let i=index(x-10);i<=index(x+10);i++){
      const d=Math.hypot(coord(i)-x,coord(j)-z)
      const p=(j*resolution+i)*4
      data[p+2]=Math.round(data[p+2]*ease(7.45,7.98,d))
    }
  }
  return data
}
export const roadRaster=()=>roadData??=build()
const maxCoord=resolution-1.001,rowStride=resolution*4
function distance(x,z,channel){
  const field=roadData??(roadData=build())
  let i=(x+roadSpan)*stride-.5,j=(z+roadSpan)*stride-.5
  if(i<0)i=0;else if(i>maxCoord)i=maxCoord
  if(j<0)j=0;else if(j>maxCoord)j=maxCoord
  const a=i|0,b=j|0,u=i-a,v=j-b,k=(b*resolution+a)*4+channel,r=k+rowStride
  return (1-v)*((1-u)*decodeTable[field[k]]+u*decodeTable[field[k+4]])+v*((1-u)*decodeTable[field[r]]+u*decodeTable[field[r+4]])
}
export const highways=(x,z)=>distance(x,z,0)
export const asphalt=(x,z)=>1-ease(3.29,3.83,highways(x,z))
export const trailDistance=(x,z)=>distance(x,z,3)
