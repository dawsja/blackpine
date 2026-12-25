import * as T from 'three'
import {canvas} from './mesh.js'
import {paperRig} from './paper-motion.js'
import {cabins,posts,rng,smooth,eastFence,southFence,span,cells,side,playLimit,urbanDistance} from './land.js'
import {ruralRoads,roadRaster,roadSpan,resolution} from './road-network.js'
import {snowCover,ridgeName} from './winter.js'
import {weatherAt} from './weather.js'
import {freezing,gameDay} from './survival-state.js'
import {LANDMARKS,SPRINGS} from './world-content.js'
import {MIGRATION_CORRIDORS} from './ecology.js'
import {caches} from './supplies.js'
import {planSheet} from './plan-sheet.js'
import {craftSheet} from './craft-sheet.js'
import {noteSheet} from './note-sheet.js'
import {finishPaper,line,paperPointer} from './paper-print.js'

const {PI,cos,sin,abs,sqrt,min,max}=Math
const W=2304,H=1536,S=1.395,O=768,centerX=90,ink='#2d3832',red='#a1392b'
const northing=z=>O+z*S,easting=x=>O+(x-centerX)*S
const DECODE=new Float32Array(256)
for(let v=0;v<256;v++)DECODE[v]=v<224?v/32:7+(v-224)*33/31
const craters=[[37,-27,4.6],[41,-81,6.2],[17,-43,3.95],[-12,-32,2.75],[55,-102,7],[62,-71,2.9],[-68,98,6.8],[-48,110,3.1],[278,-344,8.1]]

function triHeight(values,rowOff,i,u,v){
  const k=rowOff+i
  if(u+v<1)return values[k]*(1-u-v)+values[k+1]*u+values[k+side]*v
  return values[k+side+1]*(u+v-1)+values[k+1]*(1-v)+values[k+side]*(1-u)
}
const _rowCabins=[],_rowPosts=[],_rowCraters=[]
function renderReliefRow(j,dim,pix,values,field,densGrid,gw,cols,random){
  const z=(j-dim*.5)/S,ef=eastFence(z),z2=z*z,zLim=z+playLimit
  const maxIdx=cells-.0001
  let az=(z+span)*.5,azDz=(z+1.2+span)*.5
  if(az<0)az=0;else if(az>maxIdx)az=maxIdx
  if(azDz<0)azDz=0;else if(azDz>maxIdx)azDz=maxIdx
  const hj=az|0,hv=az-hj,hRow=hj*side
  const hjDz=azDz|0,hvDz=azDz-hjDz,hRowDz=hjDz*side
  const rStride=resolution/(roadSpan*2),rMax=resolution-1.001,rRow=resolution*4
  let fj=(z+roadSpan)*rStride-.5
  if(fj<0)fj=0;else if(fj>rMax)fj=rMax
  const rb=fj|0,rv=fj-rb,rv1=1-rv,rBase=rb*resolution
  const gj=j>>2,gt=(j&3)*.25,gt1=1-gt,dgRow0=gj*gw,dgRow1=dgRow0+gw
  _rowCabins.length=_rowPosts.length=_rowCraters.length=0
  for(let c=0;c<cabins.length;c++)if(abs(z-cabins[c].z)<9.4)_rowCabins.push(cabins[c].x)
  for(let p=0;p<posts.length;p++)if(abs(z-posts[p].z)<13)_rowPosts.push(posts[p].x)
  for(let c=0;c<craters.length;c++){
    const cr=craters[c]
    if(abs(z-cr[1])<=cr[2]*1.42)_rowCraters.push(cr)
  }
  const hasCabins=_rowCabins.length>0,hasPosts=_rowPosts.length>0,hasCraters=_rowCraters.length>0
  const {xs,southF,colHi,colHu,colHiDx,colHuDx,colRoadA,colRoadU}=cols
  let k=j*dim*4
  for(let i=0;i<dim;i++){
    const x=xs[i],hi=colHi[i],hu=colHu[i]
    const y=triHeight(values,hRow,hi,hu,hv)
    const dx=triHeight(values,hRow,colHiDx[i],colHuDx[i],hv)-y
    const dz=triHeight(values,hRowDz,hi,hu,hvDz)-y
    const contour=y>0&&y%5<.15+.54*sqrt(dx*dx+dz*dz)
    const tone=10*(random()-.5)+min(32,max(-32,(dx+dz)*25))-(contour?24:0)
    let trees=0
    if(y>=1.3&&x*x+z2>95){
      const bnd=min(ef-x,southF[i]-z,x+playLimit,zLim)
      if(abs(bnd)>=3){
        let ok=true
        if(hasPosts)for(let p=0;p<_rowPosts.length;p++)if(abs(x-_rowPosts[p])<14){ok=false;break}
        if(ok&&urbanDistance(x,z)<4.7)ok=false
        if(ok&&hasCabins)for(let c=0;c<_rowCabins.length;c++)if(abs(x-_rowCabins[c])<9.4){ok=false;break}
        if(ok){
          const ru=colRoadU[i],ru1=1-ru,rk=(rBase+colRoadA[i])*4,rr=rk+rRow
          const hw=rv1*(ru1*DECODE[field[rk]]+ru*DECODE[field[rk+4]])+rv*(ru1*DECODE[field[rr]]+ru*DECODE[field[rr+4]])
          if(hw*.73<4.7)ok=false
          else{
            const tr=rv1*(ru1*DECODE[field[rk+3]]+ru*DECODE[field[rk+7]])+rv*(ru1*DECODE[field[rr+3]]+ru*DECODE[field[rr+7]])
            if(tr<4.7)ok=false
          }
        }
        if(ok&&hasCraters){
          let ch=0
          for(let c=0;c<_rowCraters.length;c++){
            const cr=_rowCraters[c],cdx=x-cr[0],crad=cr[2]
            if(abs(cdx)>crad*1.42)continue
            const cdz=z-cr[1],t=sqrt(cdx*cdx+cdz*cdz)/crad
            ch+=crad*(.09*smooth(.54,.96,t)*smooth(1.34,1,t)-.29*smooth(.9,.12,t))
          }
          if(ch<-.09)ok=false
        }
        if(ok){
          const gi=i>>2,gs=(i&3)*.25,gs1=1-gs
          const d0=densGrid[dgRow0+gi]*gs1+densGrid[dgRow0+gi+1]*gs
          const d1=densGrid[dgRow1+gi]*gs1+densGrid[dgRow1+gi+1]*gs
          trees=d0*gt1+d1*gt
        }
      }
    }
    if(y<0){
      pix[k++]=146+y*2+tone
      pix[k++]=189+y+tone
      pix[k++]=189+y*.68+tone
    }else{
      const snow=snowCover(x,z)
      pix[k++]=224-74*trees+tone+snow*(10+19*trees)
      pix[k++]=216-37*trees+tone+snow*20
      pix[k++]=182-56*trees+tone+snow*(55+28*trees)
    }
    pix[k++]=255
  }
}

function label(g,text,x,y,sz,color=ink,align='left',font='Arial'){
  g.font='bold '+sz+'px '+font;g.textAlign=align;g.fillStyle=color;g.fillText(text,x,y)
}
const waterInk='#356783',halo='#f3eacc'
function waterways(g){
  // Follow the water survey, including the changing bank width at the
  // mouth. Roads are struck over the water, leaving the crossings clear.
  const course=LANDMARKS.millCreekStream
  for(const bank of [true,false])for(let i=1;i<course.length;i++){
    const [x,z,w]=course[i-1],[u,v,d]=course[i]
    const dx=u-x,dz=v-z,len=Math.hypot(dx,dz)
    let a=easting(x),b=northing(z)
    for(let j=1;j<=12;j++){
      // The pen wanders within the surveyed bed, meeting each sounding.
      const t=j/12,k=sin(t*PI)*sin(t*PI*2+i)*w*.31/len
      const px=easting(x+t*dx-k*dz),py=northing(z+t*dz+k*dx)
      line(g,a,b,px,py,bank?waterInk:'#86b8c3',(w+t*(d-w))*S+(bank?3:0))
      a=px;b=py
    }
  }
  g.save();g.translate(easting(206),northing(-249));g.rotate(1.21)
  g.font='italic 23px Georgia,serif';g.textAlign='center'
  g.strokeStyle=halo;g.lineWidth=5;g.strokeText('Mill Creek',0,0)
  g.fillStyle=waterInk;g.fillText('Mill Creek',0,0);g.restore()
}
// Only the sites on the county survey belong to the permanent print.
// Offset the names into open ground. The symbol stays on the surveyed pin.
const sites=[
  ['crossroadsGarage','CROSSROADS GARAGE',41,67],
  ['lookoutTower','LOOKOUT',442,-89],
  ['driftMine','DRIFT MINE',278,-316],
  ['boathouse','HEADLAND',142,-354],
  ['checkpointBaker','CHECKPOINT BAKER',113,366],
  ['relayBunker','SITE 07-EAST',533,68]
]
const districts=[[-137,-244,'PORT BLACKPINE'],[158,-159,'MILL CREEK'],[159,158,'CEDAR BEND'],
  [446,4,ridgeName.toUpperCase()],[-284,108,'PIER 7']]
function surveyedSites(g){
  for(const spring of SPRINGS){
    const x=easting(spring.x),y=northing(spring.z)
    g.fillStyle=waterInk;g.strokeStyle=halo;g.lineWidth=3
    g.beginPath();g.arc(x,y,8,0,2*PI);g.fill();g.stroke()
    g.beginPath();g.arc(x,y,13,.15*PI,.85*PI);g.strokeStyle=waterInk;g.lineWidth=2.5;g.stroke()
  }
  g.save()
  g.lineJoin='round';g.textAlign='center';g.textBaseline='middle'
  g.font='600 30px "Barlow Condensed",Arial'
  for(const [id,name,u,v] of sites){
    const pos=LANDMARKS[id],x=easting(pos.x),y=northing(pos.z),a=easting(u),b=northing(v)
    line(g,x,y,a,b,halo,5);line(g,x,y,a,b,ink,2)
    g.fillStyle=halo;g.beginPath();g.arc(x,y,15,0,2*PI);g.fill()
    const pen=(i,j,k,l)=>line(g,x+i,y+j,x+k,y+l,ink,3.5)
    if(id==='lookoutTower'){
      pen(-10,9,0,-10);pen(0,-10,10,9);pen(-10,9,10,9);pen(-9,-9,9,-9)
    }else if(id==='driftMine'){
      for(const d of [-1,1]){pen(-8*d,9,7*d,-7);pen(1*d,-11,11*d,-2)}
    }else if(id==='boathouse'){
      pen(-11,1,11,1);pen(-9,2,-4,8);pen(9,2,4,8);pen(-5,8,5,8);pen(-2,0,-2,-11);pen(-2,-11,7,-2)
    }else if(id==='checkpointBaker'){
      for(const i of [-8,8])pen(i,-7,i,9)
      pen(-11,-4,11,-4);pen(-11,1,11,1)
    }else if(id==='relayBunker'){
      pen(-9,7,0,-10);pen(9,7,0,-10);pen(-7,2,7,2)
      for(const d of [-1,1]){g.beginPath();g.arc(x,y-8,10,d===1?-.64:PI-.64,d===1?.64:PI+.64);g.stroke()}
    }else{
      g.strokeStyle=ink;g.lineWidth=3;g.strokeRect(x-9,y-8,18,16)
      pen(-5,7,-5,0);pen(-5,0,5,0);pen(5,0,5,7)
    }
    g.strokeStyle=halo;g.lineWidth=7;g.strokeText(name,a,b,257)
    g.fillStyle=ink;g.fillText(name,a,b,257)
  }
  g.restore()
}
function atlasBaker(land,urban,forest){
  const random=rng(918),dim=1392,gStep=4,gw=(dim>>2)+2,gh=(dim>>2)+2
  const maxIdx=cells-.0001,rStride=resolution/(roadSpan*2),rMax=resolution-1.001
  const values=land.values
  let stage=0,c,g,im,pix,field,cols,densGrid,densRow=0,reliefRow=0,texture=null
  function init(){
    c=document.createElement('canvas');c.width=W;c.height=H
    g=c.getContext('2d')
    g.fillStyle='#e5dbc1';g.fillRect(0,0,W,H)
    im=g.createImageData(dim,dim);pix=im.data
    field=roadRaster()
    const xs=new Float64Array(dim),southF=new Float64Array(dim)
    const colHi=new Int32Array(dim),colHu=new Float64Array(dim)
    const colHiDx=new Int32Array(dim),colHuDx=new Float64Array(dim)
    const colRoadA=new Int32Array(dim),colRoadU=new Float64Array(dim)
    for(let i=0;i<dim;i++){
      const x=centerX+(i-dim*.5)/S
      xs[i]=x;southF[i]=southFence(x)
      let ax=(x+span)*.5,axDx=(x+1.2+span)*.5
      if(ax<0)ax=0;else if(ax>maxIdx)ax=maxIdx
      if(axDx<0)axDx=0;else if(axDx>maxIdx)axDx=maxIdx
      colHi[i]=ax|0;colHu[i]=ax-(ax|0)
      colHiDx[i]=axDx|0;colHuDx[i]=axDx-(axDx|0)
      let fi=(x+roadSpan)*rStride-.5
      if(fi<0)fi=0;else if(fi>rMax)fi=rMax
      colRoadA[i]=fi|0;colRoadU[i]=fi-(fi|0)
    }
    cols={xs,southF,colHi,colHu,colHiDx,colHuDx,colRoadA,colRoadU}
    densGrid=new Float32Array(gw*gh)
    stage=1
  }
  function drawVectors(){
    const hAt=(x,z)=>{
      let ax=(x+span)*.5,az=(z+span)*.5
      if(ax<0)ax=0;else if(ax>maxIdx)ax=maxIdx
      if(az<0)az=0;else if(az>maxIdx)az=maxIdx
      const i=ax|0,j=az|0
      return triHeight(values,j*side,i,ax-i,az-j)
    }
    g.putImageData(im,72,72);im=pix=cols=densGrid=field=null
    g.save();g.beginPath();g.rect(72,72,dim,dim);g.clip()
    g.fillStyle='#3b64472a'
    for(const {x,z} of forest.trunks)g.fillRect(easting(x)-3,northing(z)-4,6,8)
    function path(lo,hi,fn,color,width,ground=false){
      g.strokeStyle=color;g.lineWidth=width;g.beginPath()
      for(let t=lo;t<=hi;t+=1){
        const [x,z]=fn(t)
        if(ground&&hAt(x,z)<1)g.moveTo(easting(x),northing(z))
        else g.lineTo(easting(x),northing(z))
      }
      g.stroke()
    }
    g.lineCap='round'
    waterways(g)
    function plot({points},color,width){
      g.strokeStyle=color;g.lineWidth=width;g.lineJoin='round'
      g.beginPath()
      let pen=false
      for(const [x,z] of points){
        if(hAt(x,z)<1){pen=false;continue}
        if(pen)g.lineTo(easting(x),northing(z))
        else g.moveTo(easting(x),northing(z))
        pen=true
      }
      g.stroke()
    }
    g.setLineDash([7,5])
    for(const p of ruralRoads)if(p.dirt)plot(p,'#725839',5)
    g.setLineDash([])
    for(const outer of [true,false]){
      for(const p of ruralRoads)if(!p.dirt)plot(p,outer?'#725f46':'#ebcc88',outer?14:10)
      for(const {x1,x2,z1,z2,width} of urban.roads)line(g,easting(x1),northing(z1),easting(x2),northing(z2),outer?'#796857':'#fff2ce',width*S+(outer?2:0))
    }
    g.fillStyle='#57584d'
    for(const {x,z,w,d} of urban.waterfront)g.fillRect(easting(x-w/2),northing(z-d/2),w*S,d*S)
    for(const {outline} of urban.footprints){
      g.beginPath()
      for(const p of outline)g.lineTo(easting(p.x),northing(p.z))
      g.closePath();g.fill()
    }
    for(const {x,z} of cabins){
      g.fillStyle='#f8efce';g.fillRect(easting(x)-10,northing(z)-10,20,20)
      g.fillStyle=ink;g.fillRect(easting(x)-7,northing(z)-7,14,14)
    }
    for(const {x,z} of posts){
      g.strokeStyle='#714432';g.lineWidth=4;g.strokeRect(easting(x)-18,northing(z)-18,36,36)
      line(g,easting(x)-18,northing(z)-18,easting(x)+18,northing(z)+18,'#714432',4)
      line(g,easting(x)+18,northing(z)-18,easting(x)-18,northing(z)+18,'#714432',4)
    }
    for(const [x,z] of caches){
      line(g,easting(x)-11,northing(z),easting(x)+11,northing(z),red,7)
      line(g,easting(x),northing(z)-11,easting(x),northing(z)+11,red,7)
    }
    for(let i=-400;i<=500;i+=100){
      line(g,easting(i),72,easting(i),1464,'#443e2d5c',1.55)
      if(i<=400)line(g,72,northing(i),1464,northing(i),'#443e2d5c',1.55)
    }
    g.setLineDash([17,8])
    path(-390,376,z=>[eastFence(z),z],red,5)
    path(-390,386,x=>[x,southFence(x)],red,5)
    line(g,easting(-390),northing(-390),easting(eastFence(-390)),northing(-390),red,5)
    line(g,easting(-390),northing(-390),easting(-390),northing(southFence(-390)),red,5)
    g.setLineDash([])
    for(const [x,z,text] of districts){
      g.font='bold 33px Arial';g.textAlign='center'
      g.lineWidth=9;g.strokeStyle='#f3eacc';g.strokeText(text,easting(x),northing(z));g.fillStyle=ink;g.fillText(text,easting(x),northing(z))
    }
    surveyedSites(g)
    g.save();g.translate(easting(-308),northing(-40));g.rotate(-PI/2)
    label(g,'N O R T H   S O U N D',0,0,31,'#426478','center','Georgia');g.restore()
    const X=178,Y=347
    g.fillStyle=ink;g.beginPath();g.moveTo(X,Y-71);g.lineTo(X+23,Y+48);g.lineTo(X,Y+21);g.lineTo(X-23,Y+48);g.fill()
    label(g,'N',X,Y-82,33,ink,'center','Georgia')
    for(let i=0;i<4;i++){g.fillStyle=i%2?'#f0e4bf':ink;g.fillRect(228+i*S*25,1376,S*25,13)}
    label(g,'100 m',230,1364,29)
    g.restore()
    g.lineWidth=3;g.strokeStyle=ink;g.strokeRect(72,72,1392,1392)
    for(let i=0;i<8;i++){
      const n=northing(i*100-350)
      label(g,i+1,46,n+10,31,ink,'center','Georgia')
      label(g,i+1,1488,n+10,31,ink,'center','Georgia')
    }
    for(let i=0;i<10;i++){
      const x=easting(i*100-350)
      for(const y of [59,1502])label(g,'ABCDEFGHIJ'[i],x,y,31,ink,'center','Georgia')
    }
    const left=1594
    label(g,'RESISTANCE    /    FIELD SURVEY     07',left,117,30,red)
    line(g,left,145,2247,145,ink,4)
    label(g,'BLACKPINE',left,260,99,ink,'left','Georgia')
    label(g,'V A L L E Y     •     N O R T H   C O A S T',left,310,28)
    line(g,left,341,2247,341,ink,3)
    label(g,'SURVIVAL LOG',left,429,54,red)
    label(g,'Find shelter. Hold out. Stay alive.',left,488,38,ink,'left','Georgia')
    for(let i=0;i<5;i++){
      const y=584+i*78
      label(g,['DAY','KILLS','WAVES','BASE','PLANKS'][i],left,y,36)
      line(g,left,y+18,2247,y+18,'#766f56',1.6)
    }
    const items=['Cabin','Outpost','Cache','Base','Cordon','You','Spring','Creek']
    for(let i=0;i<items.length;i++){
      const x=left+21+(i%2)*321,y=1115+((i/2)|0)*61
      label(g,['■','⊠','✚','◎','┄','▲','●','∿'][i],x,y,37,[ink,'#714432',red,'#b11917',red,'#064688',waterInk,waterInk][i],'center')
      label(g,items[i],x+43,y,35)
    }
    line(g,left,1335,2247,1335,ink,3)
    label(g,'100 m GRID    /    5 m CONTOURS',left,1393,31)
    label(g,'RESTRICTED   •   DO NOT DISTRIBUTE',left,1444,26,red)
    stage=4
  }
  function drawFibres(){
    finishPaper(g,random)
    texture=new T.CanvasTexture(c)
    texture.colorSpace=T.SRGBColorSpace
    texture.anisotropy=8
    stage=5
  }
  function step(budgetMs){
    const end=performance.now()+budgetMs
    if(stage===0){init();if(performance.now()>=end)return false}
    if(stage===1){
      while(densRow<gh){
        const z=(densRow*gStep-dim*.5)/S,off=densRow*gw
        for(let gi=0;gi<gw;gi++)densGrid[off+gi]=land.treeDensity(centerX+(gi*gStep-dim*.5)/S,z)
        densRow++
        if((densRow&15)===0&&performance.now()>=end)return false
      }
      stage=2
    }
    if(stage===2){
      while(reliefRow<dim){
        renderReliefRow(reliefRow++,dim,pix,values,field,densGrid,gw,cols,random)
        if((reliefRow&7)===0&&performance.now()>=end)return false
      }
      stage=3
      if(performance.now()>=end)return false
    }
    if(stage===3){drawVectors();if(performance.now()>=end)return false}
    if(stage===4)drawFibres()
    return stage===5
  }
  function finish(){
    if(stage===0)init()
    if(stage===1){
      for(;densRow<gh;densRow++){
        const z=(densRow*gStep-dim*.5)/S,off=densRow*gw
        for(let gi=0;gi<gw;gi++)densGrid[off+gi]=land.treeDensity(centerX+(gi*gStep-dim*.5)/S,z)
      }
      stage=2
    }
    if(stage===2){
      for(;reliefRow<dim;reliefRow++)renderReliefRow(reliefRow,dim,pix,values,field,densGrid,gw,cols,random)
      stage=3
    }
    if(stage===3)drawVectors()
    if(stage===4)drawFibres()
    return texture
  }
  return {step,finish,get texture(){return texture}}
}

// Use the road the pack actually follows. A report only gives a corridor,
// never a live tracking dot for an infected individual.
function migrationVisible(s,pack){
  if(pack?.phase!=='warning'&&pack?.phase!=='transit')return false
  const tower=LANDMARKS.lookoutTower
  const lookout=s.atLookout||(abs(s.x-tower.x)<4.2&&abs(s.z-tower.z)<3.3&&
    s.y-s.land?.height?.(tower.x,tower.z)>10)
  if(lookout||s.survival?.radioOn)return true
  const radio=s.worldContent?.projects?.radioAt?.(s.x,s.z)
  if(radio)return radio.migration
  // The generic pack report counts even a stowed radio. Match the radio
  // listener here, including a restored relay in range of the player.
  return s.ecology.radioWarning?s.ecology.radioWarning(s,{radio:false,relays:s.relays}):pack.radioMessage
}
function march(g,route){
  const points=route.waypoints,[x,z]=points.at(-1)
  // Draw the arrowhead using the last stretch of road, ignoring a tiny
  // final segment where two roads meet.
  let i=points.length-2
  while(i>0&&Math.hypot(x-points[i][0],z-points[i][1])<22)i--
  const angle=Math.atan2(z-points[i][1],x-points[i][0])
  g.save();g.lineCap='round';g.lineJoin='round'
  for(const [colour,width,offset] of [['#fff0ceac',16,0],['#a12418e6',10,0],['#811b13b0',3,4]]){
    g.setLineDash([25,17]);g.beginPath()
    for(const [a,b] of points)g.lineTo(easting(a)+offset*sin(b),northing(b)+offset*cos(a))
    g.strokeStyle=colour;g.lineWidth=width;g.stroke();g.setLineDash([])
    for(const d of [-.56,.56])line(g,easting(x),northing(z),easting(x)-(42-offset)*cos(angle+d),
      northing(z)-(42-offset)*sin(angle+d),colour,width)
  }
  g.restore()
}
function pencilMarks(g,marks,base){
  if(!marks.length)return
  g.save();g.lineJoin='round';g.lineCap='round'
  // Reserve the printed legends and every pin first. On a full survey the
  // landing, boathouse and mine annotations all compete for the same space.
  const used=[],labels=[],random=rng(718)
  const reserve=(x,y,w,h)=>used.push([x-w/2,y-h/2,x+w/2,y+h/2])
  g.font='bold 33px Arial'
  for(const [x,z,name] of districts)reserve(easting(x),northing(z)-11,g.measureText(name).width+10,39)
  g.font='600 30px "Barlow Condensed",Arial'
  for(const [id,name,u,v] of sites){
    reserve(easting(u),northing(v),min(257,g.measureText(name).width)+10,34)
    reserve(easting(LANDMARKS[id].x),northing(LANDMARKS[id].z),32,32)
  }
  if(base){
    const x=easting(base.x),y=northing(base.z)
    reserve(x,y,102,84);reserve(x+95,y-89,118,48)
  }
  for(const m of marks)reserve(easting(m.x),northing(m.z),63,53)
  g.font='italic bold '+(marks.length>14?28:32)+'px Georgia,serif'
  g.textBaseline='middle';g.textAlign='left'
  for(const mark of marks){
    const x=easting(mark.x),y=northing(mark.z)
    if(!Number.isFinite(x+y))continue
    const angle=-.05-random()*.09
    for(let j=0;j<2;j++){
      g.beginPath()
      for(let t=-.45;t<6.48;t+=.13){
        const r=24+j*4+sin(3*t)*1.8+random()*1.6
        g.lineTo(x+r*cos(t)+4*sin(t),y+.83*r*sin(t)+2*j)
      }
      g.strokeStyle=j?'#92231a91':'#a0271ada';g.lineWidth=j?2:5;g.stroke()
    }
    line(g,x-9,y+12,x+10,y-13,red,5);line(g,x-10,y-7,x+9,y+9,red,4)
    if(!mark.label)continue
    const width=max(1,min(298,g.measureText(mark.label).width)),rise=-width*sin(angle)
    let a,b,best=Infinity
    // Try both ends, then above and below. Minimise the overlap in a
    // crowded square while keeping the line back to the cross short.
    for(const d of [-25,34,-64,72,-111,122,-168,180,-231,241])for(const u of [x+39,x-39-width,x-width/2]){
      const left=max(83,min(1452-width,u)),right=left+width,near=max(left,min(right,x))
      const v=max(103+rise,min(1437,y+d+rise*(near-left)/width))
      let cost=Math.hypot(near-x,d)+abs(left-u)
      if(cost>=best)continue
      for(const [l,t,r,h] of used){
        const dx=min(right+6,r)-max(left-6,l),dy=min(v+19,h)-max(v-rise-19,t)
        if(dx>0&&dy>0)cost+=dx*dy+120
      }
      if(cost<best){best=cost;a=left;b=v}
    }
    used.push([a,b-rise-19,a+width,b+19])
    const u=max(a,min(a+width,x)),v=b+(u-a)*sin(angle),dir=Math.atan2(v-y,u-x)
    line(g,x+24*cos(dir),y+21*sin(dir),u,v+(v<y?10:-10),red,2.5)
    labels.push({a,b,angle,width,mark})
  }
  for(const {a,b,angle,width,mark} of labels){
    g.save();g.translate(a,b);g.rotate(angle)
    g.strokeStyle='#f4e6c8ce';g.lineWidth=8;g.strokeText(mark.label,0,0,width)
    g.fillStyle='#86261c';g.fillText(mark.label,0,0,width)
    g.restore()
  }
  g.restore()
}
export function createFieldMap(land,urban,forest,{mats},environment=null){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(58,1,.012,3)
  const light=new T.DirectionalLight(0xffecd1,1.65)
  light.position.set(-2,3,5)
  const book=new T.Group()
  scene.add(new T.HemisphereLight(0xe5f1ff,0xa29273,1.61),light,book)
  // Time-slice the 2304x1536 survey bake across idle windows after startup so
  // cold load stays fast AND opening the map never stalls a render frame.
  const placeholder=canvas(4,4,(g,w,h)=>{g.fillStyle='#e5dbc1';g.fillRect(0,0,w,h)})
  const paper=new T.MeshLambertMaterial({map:placeholder,side:T.DoubleSide})
  const plans=planSheet(),journal=noteSheet(),pointer=paperPointer(book)
  const baker=atlasBaker(land,urban,forest)
  let baked=false,idleId=0
  function attachAtlas(tex){
    if(baked)return
    baked=true
    paper.map=tex
    paper.needsUpdate=true
    placeholder.dispose()
    plans.warm()
  }
  function pumpBake(){
    idleId=0
    if(baked)return
    if(baker.step(2.5)){attachAtlas(baker.texture);return}
    if(typeof requestIdleCallback==='function')idleId=requestIdleCallback(pumpBake,{timeout:200})
    else idleId=setTimeout(pumpBake,35)
  }
  function waitReady(){
    idleId=0
    if(baked)return
    // Never contend with startup loading/world.prepare(); wait until the loading screen hides.
    const status=typeof document!=='undefined'?document.getElementById('status'):null
    if(status&&!status.hidden){idleId=setTimeout(waitReady,250);return}
    pumpBake()
  }
  if(typeof window!=='undefined'){
    idleId=setTimeout(waitReady,400)
  }
  const rig=paperRig(scene,book,paper,mats,environment)
  // Changing pencil marks are small overlays. The survey texture is uploaded only once.
  const notes=canvas(666,544,()=>{}),traces=canvas(1024,1024,()=>{})
  const marker=canvas(128,128,g=>{
    g.fillStyle='#094d98';g.lineWidth=8;g.strokeStyle='white'
    g.beginPath();g.moveTo(64,8);g.lineTo(105,110);g.lineTo(64,88);g.lineTo(23,110);g.closePath();g.fill();g.stroke()
  })
  // Write on the six moving strips so the log, base and squad are
  // already there during the pull. Don't upload the terrain atlas again.
  const strips=[...rig.grips[0].leaves.slice().reverse(),...rig.grips[1].leaves]
  const layers=()=>strips.map(leaf=>{
    const group=new T.Group()
    leaf.add(group)
    return group
  })
  const ink=layers(),craftInk=layers()
  function print(texture,x,y,w,h,groups=ink){
    const material=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
    texture.repeat.set(W/w,H/h)
    texture.offset.set(-x/w,1+(y-H)/h)
    for(let i=0;i<6;i++){
      if(i*W/6>=x+w||(i+1)*W/6<=x)continue
      const page=strips[i].children[0],layer=new T.Mesh(page.geometry,material)
      layer.position.copy(page.position);layer.renderOrder=1
      groups[i].add(layer)
    }
  }
  print(notes,1588,528,666,544)
  print(traces,0,0,H,H)
  const guide=craftSheet((...args)=>print(...args,craftInk))
  function layer(texture,w,h,z){
    const o=new T.Mesh(new T.PlaneGeometry(w/3200,h/3200),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}))
    o.position.z=z;o.renderOrder=3
    ink[0].add(o);return o
  }
  function pin(o,x,y){
    const i=max(0,min(5,Math.floor(x*6/W))),start=(i<3?i+1:i)*W/6
    if(o.parent!==ink[i])ink[i].add(o)
    o.position.x=(x-start)/3200;o.position.y=(H/2-y)/3200
  }
  const arrow=layer(marker,64,64,.0038)
  // Teammates carry their armband colour, with their name beside it.
  const mates=[1,2,3].map(()=>{
    const at=canvas(128,128,()=>{}),tag=canvas(256,56,()=>{})
    const o={at,tag,arrow:layer(at,60,60,.0036),label:layer(tag,190,42,.0034),name:null,colour:null,down:null}
    o.arrow.visible=o.label.visible=false
    return o
  })
  function markMates(s){
    const views=s.team?.views
    for(let i=0;i<mates.length;i++){
      const o=mates[i],v=views?.[i],seen=!!v?.latest&&v.phase!=='lost'
      o.arrow.visible=o.label.visible=seen
      if(!seen)continue
      const colour=s.team.colours[v.id]
      if(o.name!==v.name||o.colour!==colour||o.down!==v.down){
        o.name=v.name;o.colour=colour;o.down=v.down
        const g=o.at.image.getContext('2d'),t=o.tag.image.getContext('2d')
        g.clearRect(0,0,128,128);g.lineWidth=9;g.strokeStyle='#221a10';g.fillStyle=v.down?red:colour;g.lineJoin='round';g.beginPath()
        if(v.down)for(const [k,[x,y]] of [[48,18],[80,18],[80,48],[110,48],[110,80],[80,80],[80,110],[48,110],[48,80],[18,80],[18,48],[48,48]].entries())k?g.lineTo(x,y):g.moveTo(x,y)
        else{g.moveTo(64,10);g.lineTo(104,110);g.lineTo(64,88);g.lineTo(24,110)}
        g.closePath();g.stroke();g.fill()
        t.clearRect(0,0,256,56);t.font="600 38px 'Barlow Condensed',Arial";t.textBaseline='middle';t.lineWidth=9;t.lineJoin='round'
        t.strokeStyle='#fff6e0';t.fillStyle='#2a1f12';t.strokeText(v.name,6,30);t.fillText(v.name,6,30)
        o.at.needsUpdate=o.tag.needsUpdate=true
      }
      const x=easting(v.x),y=northing(v.z)
      pin(o.arrow,x,y)
      o.arrow.rotation.z=v.down?0:v.yaw
      pin(o.label,x+128,y-6.4)
    }
  }
  let logKey,baseKey,traceKey,lastAspect=0
  function mark(s){
    pin(arrow,easting(s.x),northing(s.z))
    arrow.rotation.z=s.yaw
    markMates(s)
    const horde=s.infected?.horde,state=s.survival,pack=s.ecology?.activeMigration?.(s)
    const report=migrationVisible(s,pack)
    const route=report&&MIGRATION_CORRIDORS.find(r=>r.id===pack.corridor)
    const time=s.time??s.survived??0,clock=s.weather?.clock??weatherAt(time).clock
    const day=Math.floor(gameDay(time))+1,wave=horde?.wave||0,baseName=s.base?.name||'Unclaimed',wood=s.pack.wood
    // In survival the horde flag covers the entire crossing, even when
    // the column is still several hundred metres away on another road.
    const nearby=pack?pack.phase==='transit'&&pack.distance<95:horde?.active
    const front=s.weather?.rain>.42||s.weather?.cloud>.85||s.toldStorm<=time&&time-s.toldStorm<240
    const status=nearby?'HORDE NEAR':report?'MIGRATION WARN':front?'STORM FRONT':'CLEAR'
    const exposure=state?.cold>freezing?'FREEZING':state?.wetness>.75?'SOAKED':''
    const key=[day,clock,s.kills,wave,baseName,wood,status,exposure].join('/')
    if(key!==logKey){
      logKey=key
      const c=notes.image.getContext('2d');c.clearRect(0,0,666,544)
      label(c,day,186,56,43,red,'right','monospace')
      label(c,clock,650,56,43,red,'right','monospace')
      label(c,s.kills,650,134,43,red,'right','monospace')
      label(c,wave,650,212,43,red,'right','monospace')
      c.font='bold 38px monospace';c.fillText(baseName,650,290,466)
      label(c,wood,650,368,43,red,'right','monospace')
      if(exposure)label(c,exposure,10,481,43,red,'left','"Barlow Condensed",Arial')
      label(c,status,650,481,45,status==='CLEAR'?'#215539':red,'right','"Barlow Condensed",Arial')
      notes.needsUpdate=true
    }
    const outline=s.base?.outline,marks=state?.mapMarks??s.mapMarks??[]
    const next=[route?.id,s.base?.x,s.base?.z,...marks.map(m=>[m.x,m.z,m.label].join(','))].join('|')
    if(baseKey===(outline??s.base)&&traceKey===next)return
    baseKey=outline??s.base;traceKey=next
    const g=traces.image.getContext('2d')
    g.clearRect(0,0,1024,1024)
    g.save();g.scale(2/3,2/3);g.beginPath();g.rect(72,72,1392,1392);g.clip()
    if(route)march(g,route)
    pencilMarks(g,marks,s.base)
    g.restore()
    if(s.base){
      const x=easting(s.base.x)*2/3,y=northing(s.base.z)*2/3
      if(outline){
        const cells=new Set(outline.map(([a,b])=>a+'/'+b))
        for(const [a,b] of outline)for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]]){
          if(cells.has((a+u*3)+'/'+(b+v*3)))continue
          line(g,easting(a+1.5*(u-v))*2/3,northing(b+1.5*(v+u))*2/3,
            easting(a+1.5*(u+v))*2/3,northing(b+1.5*(v-u))*2/3,'#78261d',1.4)
        }
      }
      for(let j=0;j<2;j++){
        g.strokeStyle='#a31c12';g.lineWidth=3;g.beginPath();g.ellipse(x+j,y-j,28+j*4,24,-.3+j*.34,0,PI*2);g.stroke()
      }
      line(g,x+21,y-16,x+42,y-49,red,3)
      g.fillStyle='#fff2d7';g.fillRect(x+26,y-73,75,28)
      label(g,'BASE',x+64,y-51,23,red,'center')
    }
    traces.needsUpdate=true
  }
  function render(renderer,s,aspect){
    const page=s.paper.page,crafting=s.crafting.visible,reading=s.notePage?.visible
    if(!baked&&s.mapOpen&&!page){
      attachAtlas(baker.finish())
    }
    paper.map=reading?journal.update(s):crafting?guide.update(s):page?plans.update(s):baked?baker.texture:placeholder
    pointer(s)
    if(aspect!==lastAspect){lastAspect=aspect;camera.aspect=aspect;camera.updateProjectionMatrix()}
    rig.pose(s,aspect,!!page)
    for(const group of ink)group.visible=!page
    for(const group of craftInk)group.visible=crafting
    if(!page)mark(s)
    renderer.clearDepth();renderer.render(scene,camera)
  }
  function prepare(renderer){
    // Compile all field-map shaders in parallel using the placeholder texture so
    // startup never triggers the 2304x1536 synchronous atlas bake.
    const prevOv=ink[0].visible
    for(const group of ink)group.visible=true
    for(const o of mates){o.arrow.visible=o.label.visible=true}
    scene.updateMatrixWorld(true)
    const job=renderer.compileAsync?renderer.compileAsync(scene,camera):Promise.resolve(renderer.compile(scene,camera))
    return Promise.resolve(job).finally(()=>{
      for(const group of ink)group.visible=prevOv
      for(const o of mates){o.arrow.visible=o.label.visible=false}
    })
  }
  const squadPage=(blueprint,crafting,reading=false)=>reading?journal.squadPage():
    crafting?guide.squadPage():blueprint?plans.squadPage():baked?baker.texture:null
  return {render,prepare,scene,camera,squadPage}
}
