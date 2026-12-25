import {roadSpan,resolution,roadRaster,trailDistance,highways} from './road-network.js'
import {townDistance,portDistance,creekDistance,millDistance,ridgeDistance} from './urban-roads.js'
export {highways,branch,asphalt,trailDistance} from './road-network.js'
// All coordinates are metres. Mesh, foot contacts and vegetation use these same samples.
const {sin,cos,sqrt,abs,floor,max,min,imul}=Math
export const clamp=(x,lo=0,hi=1)=>min(hi,max(lo,x))
export const lerp=(a,b,x)=>a+(b-a)*x
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
export function rng(n){
  return ()=>((n=imul(1664525,n)+1013904223>>>0)/4294967296)
}
const random=rng(8271),grid=Float32Array.from({length:65536},()=>random()*2-1)
export function noise(x,z){
  const a=floor(x),b=floor(z),fx=x-a,fz=z-b
  const u=fx*fx*(3-2*fx),v=fz*fz*(3-2*fz)
  const i=a&255,j=(a+1)&255,p=(b&255)<<8,q=((b+1)&255)<<8
  const r0=grid[p+i],r1=grid[q+i]
  const l0=r0+(grid[p+j]-r0)*u,l1=r1+(grid[q+j]-r1)*u
  return l0+(l1-l0)*v
}
export const playLimit=390
// Fenced sides follow the terrain. The two open water borders use buoys.
export const eastFence=z=>374+10*sin(z*.018)+5*cos(z*.044)+164*smooth(-264,-120,z)*smooth(350,235,z)
export const southFence=x=>372-12*cos(x*.022)+4*sin(x*.043)
export const boundary=(x,z)=>{
  const w=x+playLimit,n=z+playLimit
  let best=w<n?w:n
  if(359-x<best){const e=eastFence(z)-x;if(e<best)best=e}
  if(356-z<best){const s=southFence(x)-z;if(s<best)best=s}
  return best
}
export const ridgeCabins=[
  [386,-34,3],[425,-48,1],[465,-79,3],[422,-136,0],
  [395,-98,2],[420,169,1],[468,207,3],[430,232,2]
]
export const cabins=[
  [-29,21,1],[52,32,3],[-63,47,2],[-78,76,1],[103,44,1],[133,11,2],
  [207,64,3],[244,90,0],[270,56,1],[296,-32,3],[251,-133,3],[215,-211,1],
  [101,-198,3],[43,-229,1],[1,-191,0],[-31,-95,1],[-152,-19,1],[-195,72,0],
  [-148,163,1],[-81,206,3],[-31,264,0],[38,277,1],[91,306,1],[181,297,2],
  [278,273,3],[330,199,2],[-147,310,2],[-94,331,1],[-175,247,1],
  ...ridgeCabins
].map(([x,z,q],id)=>({x,z,q,id}))

// Spatial grids for O(1) exact cabinGap (<100m) and allowTree/allowGrass cabin checks (<16m).
const cgDim=30,cgOrigin=-352,cgStep=32,cgInv=1/cgStep
const cgEnd=cgOrigin+cgStep*cgDim
const cabinGrid100=new Array(cgDim*cgDim).fill(null)
const cabinGrid16=new Array(cgDim*cgDim).fill(null)
for(let cj=0;cj<cgDim;cj++){
  const z0=cgOrigin+cj*cgStep,z1=z0+cgStep
  for(let ci=0;ci<cgDim;ci++){
    const x0=cgOrigin+ci*cgStep,x1=x0+cgStep
    const list100=[],list16=[]
    for(let k=0;k<cabins.length;k++){
      const c=cabins[k]
      const dx=c.x<x0?x0-c.x:c.x>x1?c.x-x1:0
      const dz=c.z<z0?z0-c.z:c.z>z1?c.z-z1:0
      const d=dx>dz?dx:dz
      if(d<100){
        list100.push(c.x,c.z)
        if(d<16)list16.push(c.x,c.z)
      }
    }
    if(list100.length)cabinGrid100[cj*cgDim+ci]=Float64Array.from(list100)
    if(list16.length)cabinGrid16[cj*cgDim+ci]=Float64Array.from(list16)
  }
}

export function cabinGap(x,z){
  if(x<cgOrigin||x>=cgEnd||z<cgOrigin||z>=cgEnd)return 100
  const ci=((x-cgOrigin)*cgInv)|0,cj=((z-cgOrigin)*cgInv)|0
  const arr=cabinGrid100[cj*cgDim+ci]
  if(!arr)return 100
  let dist=100
  for(let i=0;i<arr.length;i+=2){
    const dx=abs(x-arr[i]),dz=abs(z-arr[i+1]),d=dx>dz?dx:dz
    if(d<dist)dist=d
  }
  return dist
}
function cabinNear(x,z,lim){
  if(lim>16)return cabinGap(x,z)<lim
  if(x<cgOrigin||x>=cgEnd||z<cgOrigin||z>=cgEnd)return false
  const ci=((x-cgOrigin)*cgInv)|0,cj=((z-cgOrigin)*cgInv)|0
  const arr=cabinGrid16[cj*cgDim+ci]
  if(!arr)return false
  for(let i=0;i<arr.length;i+=2){
    if(abs(x-arr[i])<lim&&abs(z-arr[i+1])<lim)return true
  }
  return false
}

export const span=roadSpan, step=2, cells=span, side=cells+1
export const posts=[{x:26,z:-61},{x:-114,z:221},{x:303,z:185}]
const DECODE=new Float32Array(256)
for(let v=0;v<256;v++)DECODE[v]=v<224?v/32:7+(v-224)*33/31
const roadStride=resolution/(roadSpan*2),roadMax=resolution-1.001,roadRowStride=resolution*4

export function urbanDistance(x,z){
  return min(townDistance(x,z),max(abs(x+222)-23,abs(z-143)-51),max(abs(x+230)-14,abs(z+166)-35))
}
let roadFieldCache
export function road(x,z){
  const field=roadFieldCache??(roadFieldCache=roadRaster())
  let fi=(x+roadSpan)*roadStride-.5,fj=(z+roadSpan)*roadStride-.5
  if(fi<0)fi=0;else if(fi>roadMax)fi=roadMax
  if(fj<0)fj=0;else if(fj>roadMax)fj=roadMax
  const a=fi|0,b=fj|0,u=fi-a,v=fj-b,k=(b*resolution+a)*4,r=k+roadRowStride
  const u1=1-u,v1=1-v
  const hw=v1*(u1*DECODE[field[k]]+u*DECODE[field[k+4]])+v*(u1*DECODE[field[r]]+u*DECODE[field[r+4]])
  const tr=v1*(u1*DECODE[field[k+3]]+u*DECODE[field[k+7]])+v*(u1*DECODE[field[r+3]]+u*DECODE[field[r+7]])
  return min(tr,hw*.73,urbanDistance(x,z),cabinGap(x,z)-4.7)
}
export function density(x,z){
  const d=noise(x*.0107+8,z*.0107+5)*.32+noise(x*.029,z*.029+1)*.23+noise(x*.0026+21,z*.0026)*.35
  return clamp(.75+d,.08,1)
}
const craters=[[37,-27,4.6],[41,-81,6.2],[17,-43,3.95],[-12,-32,2.75],[55,-102,7],[62,-71,2.9],[-68,98,6.8],[-48,110,3.1],[278,-344,8.1]]
const crX=Float64Array.from(craters,c=>c[0])
const crZ=Float64Array.from(craters,c=>c[1])
const crR=Float64Array.from(craters,c=>c[2])
const crLim=Float64Array.from(craters,c=>c[2]*1.42)
function crater(x,z){
  if(x<-78||x>67||z<-112||z>115){
    if(x<266||x>290||z<-356||z>-332)return 0
    const dx=x-278,dz=z+344
    if(abs(dx)>11.502||abs(dz)>11.502)return 0
    const t=sqrt(dx*dx+dz*dz)/8.1
    return 8.1*(.09*smooth(.54,.96,t)*smooth(1.34,1,t)-.29*smooth(.9,.12,t))
  }
  let h=0
  for(let i=0;i<8;i++){
    const dx=x-crX[i],dz=z-crZ[i],lim=crLim[i]
    if(abs(dx)>lim||abs(dz)>lim)continue
    const r=crR[i],t=sqrt(dx*dx+dz*dz)/r
    h+=r*(.09*smooth(.54,.96,t)*smooth(1.34,1,t)-.29*smooth(.9,.12,t))
  }
  return h
}
// A low pass through the hills lets the dirt trail meet both paved
// crossings at grade. Keep the shoulders uneven outside the wheel tracks.
function trailGrade(z){
  if(z<-260)return 26+.315*(z+260)
  if(z<0)return 26-12.8*smooth(-253,-111,z)+6.3*smooth(-107,0,z)
  if(z<195)return 19.5+7*smooth(0,54,z)-7.5*smooth(54,115,z)
  return 19+8*smooth(250,321,z)+.12*max(0,z-321)
}
// Precompute column tables once (zero trig or noise-X math inside the 333k-cell grid loop).
let colTables
function getColTables(){
  if(colTables)return colTables
  const xArr=new Float64Array(side),s016=new Float64Array(side)
  const s026=new Float64Array(side),c026=new Float64Array(side)
  const s010=new Float64Array(side),c010=new Float64Array(side)
  const roadA=new Int32Array(side),roadU=new Float64Array(side)
  // 8 unique X-noise streams: 0=.017x, 1=.074x, 2=.003x+4, 3=.009x, 4=.016x, 5=.043x, 6=.12x+5, 7=.25x
  const nScale=[.017,.074,.003,.009,.016,.043,.12,.25]
  const nOff=[0,0,4,0,0,0,5,0]
  const nI=Array.from({length:8},()=>new Uint8Array(side))
  const nJ=Array.from({length:8},()=>new Uint8Array(side))
  const nU=Array.from({length:8},()=>new Float64Array(side))
  for(let i=0;i<side;i++){
    const x=i*step-span
    xArr[i]=x
    s016[i]=35*sin(.016*x)
    s026[i]=sin(x*.026);c026[i]=cos(x*.026)
    s010[i]=sin(x*.01);c010[i]=cos(x*.01)
    let fi=(x+roadSpan)*roadStride-.5
    if(fi<0)fi=0;else if(fi>roadMax)fi=roadMax
    roadA[i]=fi|0;roadU[i]=fi-(fi|0)
    for(let s=0;s<8;s++){
      const v=x*nScale[s]+nOff[s],a=floor(v),fx=v-a
      nI[s][i]=a&255;nJ[s][i]=(a+1)&255;nU[s][i]=fx*fx*(3-2*fx)
    }
  }
  return colTables={xArr,s016,s026,c026,s010,c010,roadA,roadU,nI,nJ,nU}
}
function sampleCol(i0,j0,u,p,q,v){
  const r0=grid[p+i0],r1=grid[q+i0]
  const l0=r0+(grid[p+j0]-r0)*u,l1=r1+(grid[q+j0]-r1)*u
  return l0+(l1-l0)*v
}
function fillLandRow(j,values,field,ct){
  const z=j*step-span,z2=z*z
  const westZ=smooth(65,163,abs(z+147)),westSin=29*sin(z*.021)
  const northBase=z+305
  const sZ003=sin(z*.003),cZ003=cos(z*.003),sZ024=sin(z*.024),cZ024=cos(z*.024)
  let zb=floor(z*.019),zf=z*.019-zb
  const pW=(zb&255)<<8,qW=((zb+1)&255)<<8,vW=zf*zf*(3-2*zf)
  zb=floor(z*.023);zf=z*.023-zb
  const pN=(zb&255)<<8,qN=((zb+1)&255)<<8,vN=zf*zf*(3-2*zf)
  zb=floor(z*.081);zf=z*.081-zb
  const pS=(zb&255)<<8,qS=((zb+1)&255)<<8,vS=zf*zf*(3-2*zf)
  zb=floor(z*.003+16);zf=z*.003+16-zb
  const pR1=(zb&255)<<8,qR1=((zb+1)&255)<<8,vR1=zf*zf*(3-2*zf)
  zb=floor(z*.009-8);zf=z*.009-8-zb
  const pR2=(zb&255)<<8,qR2=((zb+1)&255)<<8,vR2=zf*zf*(3-2*zf)
  zb=floor(z*.016+3);zf=z*.016+3-zb
  const pH1=(zb&255)<<8,qH1=((zb+1)&255)<<8,vH1=zf*zf*(3-2*zf)
  zb=floor(z*.043+2);zf=z*.043+2-zb
  const pH2=(zb&255)<<8,qH2=((zb+1)&255)<<8,vH2=zf*zf*(3-2*zf)
  zb=floor(z*.12);zf=z*.12-zb
  const pH3=(zb&255)<<8,qH3=((zb+1)&255)<<8,vH3=zf*zf*(3-2*zf)
  zb=floor(z*.25);zf=z*.25-zb
  const pH4=(zb&255)<<8,qH4=((zb+1)&255)<<8,vH4=zf*zf*(3-2*zf)
  const westGrade=lerp(5,19,smooth(-51,111,z))
  const coastMix=smooth(0,110,z)
  const landZ=smooth(96,119,z)
  const tGrade=trailGrade(z),tSouth=smooth(-365,-340,z)
  const ridgeGrade=35+13*smooth(6,-120,z)+12*smooth(138,245,z)
  const p0z=abs(z+61),p1z=abs(z-221),p2z=abs(z-185)
  const portRow=z>-323&&z<29,creekRow=z>-195&&z<23,millRow=z>118&&z<296,ridgeRow=z>-36&&z<180
  let fj=(z+roadSpan)*roadStride-.5
  if(fj<0)fj=0;else if(fj>roadMax)fj=roadMax
  const b=fj|0,vr=fj-b,v1=1-vr,rowBase=b*resolution
  const rowOff=j*side
  const {xArr,s016,s026,c026,s010,c010,roadA,roadU,nI,nJ,nU}=ct
  const nI0=nI[0],nJ0=nJ[0],nU0=nU[0],nI1=nI[1],nJ1=nJ[1],nU1=nU[1]
  const nI2=nI[2],nJ2=nJ[2],nU2=nU[2],nI3=nI[3],nJ3=nJ[3],nU3=nU[3]
  const nI4=nI[4],nJ4=nJ[4],nU4=nU[4],nI5=nI[5],nJ5=nJ[5],nU5=nU[5]
  const nI6=nI[6],nJ6=nJ[6],nU6=nU[6],nI7=nI[7],nJ7=nJ[7],nU7=nU[7]
  for(let i=0;i<side;i++){
    const x=xArr[i]
    const i0=nI0[i],j0=nJ0[i],u0=nU0[i]
    const west=westZ>0?x+246+westZ*(westSin+9*sampleCol(i0,j0,u0,pW,qW,vW)):x+246
    const north=northBase+s016[i]+13*sampleCol(i0,j0,u0,pN,qN,vN)
    const gap=38-abs(west-north)
    const shore=(west<north?west:north)-(gap>0?gap*gap/152:0)+3.6*sampleCol(nI1[i],nJ1[i],nU1[i],pS,qS,vS)
    const r2=x*x+z2
    let h=20+6*(s026[i]*cZ003+c026[i]*sZ003)+5*(sZ024*c010[i]+cZ024*s010[i])
      +6*sampleCol(nI4[i],nJ4[i],nU4[i],pH1,qH1,vH1)
      +sampleCol(nI5[i],nJ5[i],nU5[i],pH2,qH2,vH2)*1.16
      +sampleCol(nI6[i],nJ6[i],nU6[i],pH3,qH3,vH3)*.36
      +sampleCol(nI7[i],nJ7[i],nU7[i],pH4,qH4,vH4)*.13
    if(r2>52900){
      const ridge=smooth(230,564,sqrt(r2))
      const strata=sampleCol(nI2[i],nJ2[i],nU2[i],pR1,qR1,vR1)+.4*sampleCol(nI3[i],nJ3[i],nU3[i],pR2,qR2,vR2)
      h+=ridge*(56+strata*52)
    }
    const ur=roadU[i],u1=1-ur,k=(rowBase+roadA[i])*4,r=k+roadRowStride
    const highway=v1*(u1*DECODE[field[k]]+ur*DECODE[field[k+4]])+vr*(u1*DECODE[field[r]]+ur*DECODE[field[r+4]])
    const trail=v1*(u1*DECODE[field[k+3]]+ur*DECODE[field[k+7]])+vr*(u1*DECODE[field[r+3]]+ur*DECODE[field[r+7]])
    // The pass climbs across the hillside. Soften the outer cuts before
    // grading the shoulders, leaving the exposed eastern escarpment.
    if(x>300&&z> -226&&z<330){
      const shelf=smooth(300,420,x)*smooth(-225,-102,z)*smooth(330,207,z)
      h=lerp(h,ridgeGrade+(h-ridgeGrade)*.33,shelf)
    }
    if(highway<32){
      const northGrade=lerp(5,19,smooth(-54,96,x))
      const grade=lerp(westGrade,northGrade,smooth(-88,-48,x))
      const coastal=clamp(4.5+(x+204)*.196,4.5,19)
      const approach=lerp(lerp(grade,coastal,coastMix),lerp(5,4.5,smooth(-30,92,z)),smooth(-165,-185,x)*smooth(111,88,z))
      const climb=x>250?lerp(19,ridgeGrade,smooth(250,370,x))+6.5*smooth(507,576,x):approach
      h=lerp(climb,h,smooth(5,32,highway))
    }
    const city=portRow&&x>-308&&x<36?portDistance(x,z):100
    if(city<55)h=lerp(5,h,smooth(4,55,city))
    if(creekRow&&x>48&&x<270){
      const town=creekDistance(x,z)
      if(town<48)h=lerp(19,h,smooth(4,48,town))
    }
    if(millRow&&x>67&&x<249){
      const bend=millDistance(x,z)
      if(bend<36)h=lerp(19,h,smooth(3,36,bend))
    }
    if(ridgeRow&&x>335){
      const ridge=ridgeDistance(x,z)
      if(ridge<52)h=lerp(35,h,smooth(5,52,ridge))
    }
    if(shore<65){
      const beach=clamp(shore*.16,-17,6)
      const landing=landZ>0&&highway<15&&beach>0?smooth(0,1.3,beach)*smooth(15,5,highway)*landZ:0
      h=lerp(beach,h,lerp(smooth(4,23+smooth(12,90,city)*42,shore),1,landing))
    }
    // Cut a dune shelf into the bluff. Sand continues underneath the
    // boardwalk and through the tide line, independent of walkable decks.
    if(x< -174&&x> -286&&z>58&&z<224){
      const edge=max(92-z,z-194,-258-x,x+204)
      const dune=2.33+(x+231)*.099+.28*sin(z*.17)+.24*noise(x*.16,z*.11)
      const pad=4.5+max(0,x+204)*.196
      h=lerp(lerp(dune,pad,smooth(-232,-222,x)),h,smooth(1,26,edge))
    }
    if(x< -216&&z< -118&&z> -214){
      const promenade=max(-229-x,abs(z+166)-30)
      h=lerp(5,h,smooth(0,15,promenade))
    }
    if(p0z<34){const t=max(abs(x-26),p0z);if(t<34)h=lerp(23,h,smooth(12,34,t))}
    if(p1z<34){const t=max(abs(x+114),p1z);if(t<34)h=lerp(23,h,smooth(12,34,t))}
    if(p2z<34){const t=max(abs(x-303),p2z);if(t<34)h=lerp(43,h,smooth(12,34,t))}
    if(trail<22&&tSouth>0){
      const blend=(1-smooth(3,22,trail))*smooth(5,25,highway)*tSouth
      h=lerp(h,x>350?ridgeGrade:tGrade,blend)
    }
    const cr=crater(x,z)
    if(cr!==0)h+=cr*smooth(3.7,8,highway<trail?highway:trail)
    values[rowOff+i]=h
  }
}
// [easting, north/south, width, water level]. The water ribbon and the
// 2 m terrain grid share this profile. Keep the reach beside town shallow.
export const creekProfile=[
  [310,-42,3.2,32.9],[272,-62,3.4,24.6],[234,-85,3.8,18.42],
  [228,-142,4.2,18.05],[196,-210,4.6,14.25],[168,-285,5.2,8.3],[156,-320,6,0]
]
const reaches=creekProfile.slice(1).map(([x,z,w,y],i)=>{
  const [ax,az,aw,ay]=creekProfile[i],dx=x-ax,dz=z-az,len=Math.hypot(dx,dz)
  return {ax,az,aw,ay,dx,dz,len,dw:w-aw,dy:y-ay,grade:(y-ay)/len}
})
// Harmonic mean tangents keep the cubic downhill even where the grade
// flattens sharply. Both sides of a bend share the same station height.
export function creekLevel(i,t){
  if(t===1)return creekProfile[i+1][3]
  const {ay,dy,len,grade}=reaches[i]
  const tangent=r=>r?2*grade*r.grade/(grade+r.grade):grade
  const a=len*tangent(reaches[i-1]),b=len*tangent(reaches[i+1])
  return ay+t*(a+t*(3*dy-2*a-b+t*(a+b-2*dy)))
}
function carveCreek(values){
  for(let z=-360;z<=-12;z+=step)for(let x=124;x<=340;x+=step){
    let best=Infinity,reach=0,t=0
    for(let i=0;i<reaches.length;i++){
      const r=reaches[i],u=x-r.ax,v=z-r.az
      // Continue the submerged bed through the last sandbar into open Sound.
      const f=clamp((u*r.dx+v*r.dz)/(r.len*r.len),0,i===reaches.length-1?1.55:1)
      const d=(u-f*r.dx)**2+(v-f*r.dz)**2
      if(d<best){best=d;reach=i;t=f}
    }
    const k=(z+span)/step*side+(x+span)/step,r=reaches[reach]
    const bank=sqrt(best)-(r.aw+t*r.dw)*.5
    const level=creekLevel(reach,min(1,t)),cut=max(0,values[k]-level)
    const width=min(28,7+cut*1.7)
    if(bank>=width)continue
    // Stop at the outside shoulder of the town ring, and at cabin pads.
    const shoulder=smooth(0,2,max(x-222-2*smooth(-124,-104,z),-z-144))
    const blend=smooth(width,0,bank)*shoulder*smooth(8,10,cabinGap(x,z))
    const bed=level-.38+.61*smooth(-.5,2.1,bank)
    values[k]=lerp(values[k],t>1?min(values[k],bed):bed,blend)
  }
}

// Bounds include the off-centre garage apron, lookout stairs, mine cut,
// boathouse gangway and crash debris, in world coordinates.
function clearing(x,z,pad){
  if(abs(x-74)<10+pad&&abs(z-107)<7+pad||
    abs(x-416)<6+pad&&abs(z+159)<7+pad||
    abs(x-517)<9+pad&&abs(z-42)<10+pad||
    abs(x-288)<12+pad&&abs(z+273)<18+pad||
    abs(x-196)<6+pad&&abs(z+308)<16+pad||
    abs(x-156)<9+pad&&abs(z-342)<7+pad||
    abs(x+173)<11+pad&&abs(z-240)<8+pad)return true
  if(x<150-pad||x>314+pad||z< -324-pad||z> -38+pad)return false
  for(const r of reaches){
    const u=x-r.ax,v=z-r.az,t=clamp((u*r.dx+v*r.dz)/(r.len*r.len))
    if((u-t*r.dx)**2+(v-t*r.dz)**2<((r.aw+t*r.dw)*.5+pad)**2)return true
  }
  return false
}

// Like the road raster, the surveyed heights are fixed for this valley.
// Snow, terrain and ground contact all read the same graded slopes.
let heights,plantingHeights
export function heightRaster(){
  if(heights)return heights
  const values=new Float32Array(side*side)
  const field=roadRaster(),ct=getColTables()
  for(let j=0;j<side;j++)fillLandRow(j,values,field,ct)
  // Level each building pad against its own local ground. Keep a soft
  // transition to the surrounding grade instead of a rectangular berm.
  for(const c of cabins){
    const cx=Math.round((c.x+span)/step),cz=Math.round((c.z+span)/step)
    const base=values[cz*side+cx]
    for(let u=-9;u<=9;u++)for(let v=-9;v<=9;v++){
      const index=(cz+v)*side+cx+u
      const x=(cx+u)*step-span,z=(cz+v)*step-span
      const radius=Math.hypot(x-c.x,z-c.z)
      const pad=(1-smooth(8,17,radius))*smooth(3,7,min(trailDistance(x,z),highways(x,z)))
      values[index]=lerp(values[index],base,pad)
    }
  }
  // Species and acceptance both consume the original terrain elevation.
  // Keep that survey separate from the ground used for rendering/contacts.
  plantingHeights=values.slice()
  carveCreek(values)
  return heights=values
}
export function createLand(){
  const values=heightRaster(),field=roadRaster(),maxIdx=cells-.0001
  function sampleHeight(x,z,raster){
    let ax=(x+span)*.5,az=(z+span)*.5
    if(ax<0)ax=0;else if(ax>maxIdx)ax=maxIdx
    if(az<0)az=0;else if(az>maxIdx)az=maxIdx
    const i=ax|0,j=az|0,u=ax-i,v=az-j,k=j*side+i
    if(u+v<1)return raster[k]*(1-u-v)+raster[k+1]*u+raster[k+side]*v
    return raster[k+side+1]*(u+v-1)+raster[k+1]*(1-v)+raster[k+side]*(1-u)
  }
  const height=(x,z)=>sampleHeight(x,z,values)
  function pass(x,z,r,grass,raster=values){
    if(!grass&&x*x+z*z<=95)return NaN
    const margin=grass?1:3
    // Skip sin/cos fence trig when safely clear of the undulating east/south borders.
    if(x<359-margin&&z<356-margin){
      const b=x<z?x+playLimit:z+playLimit
      if(abs(b)<margin)return NaN
    }else if(abs(boundary(x,z))<margin)return NaN
    const y=sampleHeight(x,z,raster)
    if(y<1.3)return NaN
    const pxLim=r+(grass?9:14),pzLim=r+(grass?8:13)
    if((abs(x-26)<pxLim&&abs(z+61)<pzLim)||(abs(x+114)<pxLim&&abs(z-221)<pzLim)||(abs(x-303)<pxLim&&abs(z-185)<pzLim))return NaN
    const rLim=r+(grass?2.9:4.7)
    // The northeast and southwest lots are woods. The other corners
    // carry the two diagonal access roads around the blocks.
    const grove=x>390&&x<502&&z>16&&z<128&&((x>477&&z<41)||(x<415&&z>103))
    if(!grove&&urbanDistance(x,z)<rLim)return NaN
    if(cabinNear(x,z,rLim+4.7))return NaN
    let fi=(x+roadSpan)*roadStride-.5,fj=(z+roadSpan)*roadStride-.5
    if(fi<0)fi=0;else if(fi>roadMax)fi=roadMax
    if(fj<0)fj=0;else if(fj>roadMax)fj=roadMax
    const a=fi|0,b=fj|0,u=fi-a,v=fj-b,k=(b*resolution+a)*4,rr=k+roadRowStride
    const u1=1-u,v1=1-v
    const hw=v1*(u1*DECODE[field[k]]+u*DECODE[field[k+4]])+v*(u1*DECODE[field[rr]]+u*DECODE[field[rr+4]])
    if(hw*.73<rLim)return NaN
    const tr=v1*(u1*DECODE[field[k+3]]+u*DECODE[field[k+7]])+v*(u1*DECODE[field[rr+3]]+u*DECODE[field[rr+7]])
    if(tr<rLim)return NaN
    return crater(x,z)>=-.09?y:NaN
  }
  const treeSurvey={height:(x,z)=>sampleHeight(x,z,plantingHeights),
    allowTree:(x,z,r)=>!Number.isNaN(pass(x,z,r,false,plantingHeights))}
  const allowTree=(x,z,r=0)=>!clearing(x,z,r+3)&&!Number.isNaN(pass(x,z,r,false))
  const grassY=(x,z)=>clearing(x,z,1.6)?NaN:pass(x,z,0,true)
  return {height,values,treeSurvey,allowTree,allowGrass:(x,z)=>!Number.isNaN(grassY(x,z)),grassY,treeDensity:density}
}
