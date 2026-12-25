import {lerp,smooth,clamp} from './land.js'
import {bones,plans} from './survivor-frame.js'
import {headWeights} from './survivor-head.js'
import {gridNormals,balaclava,helmetPaint,web,plain,metal} from './survivor-sew.js'

const {sin,cos,abs,max,min,exp,PI,hypot}=Math
const deg=PI/180
const range=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n,i))
const bell=(x,w)=>exp(-((x/w)**2))

// Horizontal sections of the stretched hood, in mm relative to the eye line.
// Span the hollows beside the nose and under the jaw instead of tracing lips.
const angles=[0,10,20,30,40,50,60,75,90,105,120,150,180]
const sections=[
  // y, centre Z, then radius from the bridge around to the nape
  [-218,-38, 63,63,63,63,63,63,64,64,65,65,65,67,68],
  [-180,-38, 69,69,69,69,69,69,69,69,69,69,69,69,69],
  [-146,-32, 72,72,72,71,70,69,69,70,71,72,71,66,62],
  [-127,-27, 81,80,76,71,67,65,64,65,68,71,71,66,61],
  [-112,-23,103,99,90,79,70,64,62,62,64,67,68,65,63],
  [ -98,-19,113,108,99,89,79,70,64,61,62,64,65,65,65],
  [ -79,-14,115,112,105,97,87,78,71,64,64,65,65,66,68],
  [ -58,-10,120,115,107,99,91,83,77,74,75,72,70,70,74],
  [ -39,-10,128,120,108,103,97,88,82,83,88,83,76,75,82],
  [ -28,-10,124,116,106,103,98,89,83,84,91,87,80,80,86],
  [ -15,-10,114,105,102,101,97,89,82,85,93,90,84,85,93],
  [   0,-10,106,101,102,102,98,89,82,85,93,90,85,90,98],
  [  18,-10,108,110,111,107,98,89,81,79,80,82,84,93,99],
  [  35,-10,108,109,108,102,93,84,78,76,77,80,83,93,99],
  [  58,-10,100,100,99,95,87,80,76,74,75,78,81,90,94]
]
function curve(keys,values,x){
  let i=0
  while(i<keys.length-2&&keys[i+1]<x)i++
  const l=max(0,i-1),r=min(i+2,keys.length-1),dx=keys[i+1]-keys[i],t=clamp((x-keys[i])/dx)
  const m=(values[i+1]-values[l])*dx/(keys[i+1]-keys[l]),n=(values[r]-values[i])*dx/(keys[r]-keys[i])
  return lerp(values[i],values[i+1],t*t*(3-2*t))+t*(1-t)*lerp(m,-n,t)
}

export function headgear(shop,look,fine){
  const man=look==='male',eye=plans[look].eye
  const place=([x,y,z])=>[eye[0]+x*.001,eye[1]+y*.001,eye[2]+z*.001]
  const heights=sections.map(r=>r[0]),centres=sections.map(r=>r[1])
  const radii=sections.map(r=>r.slice(2))
  function hood(a,y,offset=0){
    const u=abs(a),t=a*deg
    const z=curve(heights,centres,y)
    let r=curve(heights,radii.map(row=>curve(angles,row,u)),y)
    if(!man){
      r-=lerp(10,4,smooth(-103,-24,y))+2*smooth(95,150,u)
      r+=2*bell(y+98,17)*bell(u,23)
      r+=3*bell(y+28,32)*bell(u-38,22)
    }
    // Folds fan out from the cheek and gather where the bib meets the collar.
    const neck=smooth(-87,-142,y)*smooth(-209,-179,y)
    const fold=y+15*cos(t*2+.6)+8*sin(t*3-1)
    r+=neck*(1.5+3*sin(fold*.24)+1.8*sin(fold*.47+.8))
    const cheek=bell(u-55,28)
    r+=cheek*(2.4*bell(y+74-u*.66,6)+1.9*bell(y+99-u*.74,5)+1.4*bell(y+97-u*.4,4))
    r+=offset+(fine?0:2)
    return [sin(t)*r,y,z+cos(t)*r]
  }
  const half=fine?60:18,cut=fine?14:4,steps=fine?6:2
  const azimuth=range(2*half,t=>(2*t-1)*180)
  const rows=fine?range(38,t=>lerp(-218,-28,t)):[-218,-170,-130,-110,-98,-79,-58,-39,-28]
  const bottom=rows.length,top=bottom+steps
  const points=[...rows,...range(steps,()=>null),30,40,58].map((h,j)=>azimuth.map(a=>{
    if(h!==null)return hood(a,h)
    const u=abs(a),v=(j-bottom)/steps
    const lower=1-17*smooth(0,20,u)+3*smooth(22,34,u)+9*smooth(30,43,u)
    const upper=20+7*smooth(0,23,u)-6*smooth(25,37,u)-11*smooth(32,43,u)
    // Follow the socket back around the outer corner of the eye.
    return hood(a-Math.sign(a)*3*bell(u-42,10)*(2*v-1)**2,lerp(lower,upper,v))
  }))
  const lo=half-cut,hi=half+cut
  const normals=gridNormals(points,{wrap:true})
  shop.grid(points.map(row=>row.map(place)),normals,(_,n,i,j)=>{
    const [,y,z]=points[j][i],a=azimuth[i]
    const ao=(.6+.4*smooth(-208,-138,y))*(1-.52*smooth(5,40,y))
    return [headWeights(y*.001,z*.001),[.031,.034,.035],balaclava,ao,1,0,a*1.7,y]
  },{skip:(i,j)=>i>=lo&&i<hi&&j>=bottom&&j<top})

  // Roll the edge of the opening back into the face, including both corners.
  const rim=[]
  for(let i=lo;i<hi;i++)rim.push([i,bottom])
  for(let j=bottom;j<top;j++)rim.push([hi,j])
  for(let i=hi;i>lo;i--)rim.push([i,top])
  for(let j=top;j>bottom;j--)rim.push([lo,j])
  const count=rim.length
  const edge=rim.map(([i,j])=>points[j][i])
  const lip=(fine?[[0,0],[.8,1.1],[3.5,1.1],[4.5,0],[4.5,-4],[3,-16]]:[[0,0],[4,0],[4,-19]]).map(([w,d])=>
    range(count,(_,k)=>{
      const [i,j]=rim[k%count],n=normals[j][i],p=points[j][i]
      const dir=edge[(k+1)%count].map((v,c)=>v-edge[(k+count-1)%count][c])
      const across=n.map((v,c)=>n[(c+1)%3]*dir[(c+2)%3]-n[(c+2)%3]*dir[(c+1)%3])
      const scale=w/hypot(...across)
      return p.map((v,c)=>v+n[c]*d+across[c]*scale)
    }))
  shop.grid(lip.map(row=>row.map(place)),gridNormals(lip,{wrap:true}),(_,n,i,j)=>
    [bones.head,[.015,.017,.016],web,j===lip.length-1?.14:.88,1,0,i*.005,j*.002])

  helmet(shop,man,fine,place,hood)
}

// High-cut shell. Sweep the rubber edging up above each ear, then flare
// the back out over the nape. All the fittings follow this same surface.
function helmet(shop,man,fine,place,hood){
  const shell=man?[.09,.103,.067]:[.181,.14,.089]
  const tape=man?[.062,.069,.046]:[.118,.092,.058]
  const hardware=man?[.053,.058,.043]:[.096,.073,.048]
  const rubber=[.019,.021,.018],black=[.009,.01,.009],bolt=[.19,.18,.14]
  const size=man?1:.946
  function brim(a){
    const u=abs(a)
    return 34-34*smooth(30,60,u)+17*smooth(60,76,u)-49*smooth(103,130,u)-6*smooth(130,180,u)
  }
  function surface(a,y,out=0){
    const t=a*deg,h=max(0,(y-22)/109),k=Math.sqrt(max(0,1-h**2.3))
    const width=99*k+out,depth=(cos(t)>0?123:115)*k+out
    return [size*width*sin(t),size*y,size*(depth*cos(t)-7)]
  }
  function sheet(points,style,wrap=false,pole=false){
    const normals=gridNormals(points,{wrap})
    if(pole){
      // A ring converging to a pole has no tangent there. Use the average
      // of its neighbours so the crown and screw heads stay lit.
      const n=[0,0,0]
      for(const q of normals.at(-2).slice(1))for(let k=0;k<3;k++)n[k]+=q[k]
      const length=hypot(...n)
      normals.at(-1).fill(n.map(x=>x/length))
    }
    shop.grid(points.map(row=>row.map(place)),normals,(_,n,i,j)=>[bones.head,...style(i,j)],{wrap})
  }
  const edge=fine?[[8,-21],[0,-17],[-2,-5],[-1,1],[1,2],[6,2],[8,1],[8.5,-.8],[10,0]]:[[5,-21],[-1,1],[7,1],[9,0]]
  const cols=fine?96:32
  const rows=edge.map(([h,d])=>range(cols,t=>{const a=t*360-180;return surface(a,brim(a)+h,d)}))
  for(const t of range(fine?18:6,t=>t).slice(1))rows.push(range(cols,u=>{
    const a=u*360-180
    return surface(a,lerp(brim(a)+10,131,sin(t*PI/2)))
  }))
  // Keep the two material IDs on separate triangles along their shared rim.
  sheet(rows.slice(0,edge.length),(i,j)=>[rubber,plain,j<2?.35:1,1,.82],true)
  sheet(rows.slice(edge.length-1),(i,j)=>[shell,helmetPaint,j===0?.65:1],true,true)

  // Small moulded plates with a raised lip. Angle and width around the shell
  // are in degrees, height and stand-off are in mm.
  function plate(a,y,w,h,base,rise,colour,{follow=false,taper=0,region=plain}={}){
    const axis=n=>[-.5,...range(n,t=>.88*t-.44),.5]
    const us=axis(Math.ceil(w/6)),vs=axis(Math.ceil(h/10))
    const pts=vs.map(v=>us.map(u=>{
      const x=a+u*w*(1+v*taper),rim=abs(v)===.5||abs(u)===.5
      return surface(x,y+v*h+(follow?brim(x):0),base+(rim?0:rise))
    }))
    sheet(pts,(i,j)=>[colour,region,abs(vs[j])===.5||abs(us[i])===.5?.52:1,1,region===web?0:.74,us[i]*w*.002,vs[j]*h*.001])
  }
  function stud(a,y,d){
    const rings=[[4,0],[4,1.4],[3,2],[1.8,2],[1.6,1.4],[0,1.4]]
    const pts=rings.map(([r,h])=>range(10,t=>surface(a+cos(t*2*PI)*r*.52,y+sin(t*2*PI)*r,d+h)))
    sheet(pts,(i,j)=>[j<4?bolt:black,metal,j===0?.45:1,1,.53],true,true)
  }

  // Front shroud with a recessed receiver for a night vision mount.
  plate(0,65,24,56,-1,5,hardware,{taper:-.72})
  plate(0,61,16,36,3,5,rubber)
  if(!fine)return
  plate(0,61,11,24,7,1.6,black)
  for(const y of [49,73])plate(0,y,10,3,8,2.6,hardware)
  stud(0,85,4)
  for(const s of [-1,1]){
    stud(s*12,45,4)
    plate(s*37,56,18,29,-1,3,tape,{region:web})
    plate(s*91,61,44,34,-1,3,tape,{region:web})
    plate(s*145,25,29,47,-1,3,tape,{region:web})
    // Accessory rails and retaining screws above the temples.
    plate(s*91,17,82,26,0,6,hardware,{follow:true})
    plate(s*90,17,68,13,5,2,black,{follow:true})
    for(const y of [10,24])plate(s*90,y,58,4,6,4,hardware,{follow:true})
    for(const a of [54,126])stud(s*a,brim(a)+17,6)
    for(let a=67;a<118;a+=9)plate(a*s,17,3.5,8,7,2,hardware,{follow:true})
    // Elastic keeper running between the shroud and the front rail.
    const cord=range(20,t=>range(6,u=>{
      const a=s*lerp(13,52,t),y=lerp(46,26,t)+6*sin(t*PI)
      return surface(a,y+1.8*cos(u*2*PI),4+1.8*s*sin(u*2*PI))
    }))
    sheet(cord,()=>[rubber,plain,.92,1,.92],true)
    plate(14*s,46,3.4,7,2,5,hardware)
    plate(50*s,29,4,8,2,5,hardware)
  }
  plate(180,-9,27,29,0,3,tape,{region:web})
  for(const a of [176,184])plate(a,-9,4,18,3,1,[.25,.229,.163])

  // The two ends of each retention strap meet just below the ear.
  function strap(start,end,width,depth,colour,region=web,bow=0){
    // Unroll the hood using the arc length of one degree at the jaw.
    const dx=(end[0]-start[0])*1.35,dy=end[1]-start[1],len=hypot(dx,dy)
    const pts=range(Math.ceil(len/4),t=>{
      const a=lerp(start[0],end[0],t),y=lerp(start[1],end[1],t)+bow*4*t*(1-t)
      return [-.5,-.43,-.27,0,.27,.43,.5].map(u=>{
        const d=abs(u)===.5?-.8:depth
        return hood(a+dy/len*u*width/1.35,y-dx/len*u*width,d)
      })
    })
    shop.grid(pts.map(row=>row.map(place)),gridNormals(pts),(_,n,i,j)=>{
      const [,y,z]=pts[j][i]
      return [headWeights(y*.001,z*.001),colour,region,i===0||i===6?.5:1,1,0,i*.003,j*.004]
    })
  }
  for(const s of [-1,1]){
    strap([59*s,-69],[62*s,13],15,3,tape)
    strap([59*s,-69],[136*s,-20],14,3,tape)
    strap([13*s,-108],[59*s,-69],14,3,tape,web,-3)
    strap([51*s,-76],[63*s,-63],19,6,rubber,plain)
    strap([55*s,-72],[60*s,-67],14,7,hardware,plain)
  }
  strap([-21,-105],[21,-105],17,5,rubber,web,-6)
}
