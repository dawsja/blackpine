import * as T from 'three'

// Millimetres along the handle (+X), across the eye (Y), and from
// the bit to the poll (+Z). The centre of the grasp is (-170,0,30).
// UVs are pixels on the colour and relief sheets from bake-axe.mjs.
const {sin,cos,PI,min,max,abs,exp}=Math
const tau=2*PI,mix=(a,b,t)=>a+(b-a)*t
const ease=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
const bell=x=>exp(-x*x)

function meshBuilder(){
  const pos=[],color=[],tex=[],indices=[],seams=[]
  function grid(n,m,point,reverse=false,wrap=false){
    const start=pos.length/3
    for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
      const [x,y,z,u,v,light,warm=0]=point(i/n,j/m,i,j)
      pos.push(x*.001,(y+30)*.001,z*.001)
      color.push(light*(1+warm),light,light*(1-warm))
      tex.push(Math.round(u*65535/1024),Math.round((1024-v)*65535/1024))
      const k=pos.length/3-1,a=k-n-2
      if(i&&j){
        if(reverse)indices.push(a,k,a+1,a,k-1,k)
        else indices.push(a,a+1,k,a,k,k-1)
      }
      if(wrap&&i===n)seams.push([k-n,k])
    }
    return (i,j)=>pos.slice((start+j*(n+1)+i)*3,(start+j*(n+1)+i+1)*3)
      .map((x,i)=>x*1000-(i===1?30:0))
  }
  function build(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Uint16BufferAttribute(tex,2,true))
    g.setAttribute('color',new T.Float32BufferAttribute(color,3))
    g.setIndex(indices)
    g.computeVertexNormals()
    const normal=g.attributes.normal,p=new T.Vector3(),q=new T.Vector3()
    for(const [a,b] of seams){
      p.fromBufferAttribute(normal,a).add(q.fromBufferAttribute(normal,b)).normalize()
      normal.setXYZ(a,p.x,p.y,p.z);normal.setXYZ(b,p.x,p.y,p.z)
    }
    g.computeBoundingSphere()
    return g
  }
  return {grid,build}
}

// Piecewise cross sections hold the flare below the palm, the taper of
// a whittled shaft and the fork that sits on either side of the stone.
// X, centre Z, radius through the cheeks, radius along the edge, centre Y.
const shaft=[
  [-254,48,20,22,0],[-250,48,23,25,0],[-240,47,23.5,24,0],[-226,44,21,22,0],
  [-207,38,19,20,0],[-170,30,18,19,0],[-125,20,18.4,19,0],[-103,16,17,18,.3],
  [-63,8,16.3,18.4,1.6],[-37,3.8,15.8,17,1.2],[-6,2,16.1,17.7,-.5],
  [19,3,16.4,18.3,-.8],[52,5.2,16.7,18.6,.5],[69,6,17.2,19.5,.8],
  [88,6.8,18.1,20,.5],[112,6.1,20.9,22,0],[126,5.2,23.6,23.5,0],
  [141,5.1,25.6,22,0],[153,4.7,23.7,19,0]
]
const fork=[
  [106,6,8,15,11],[121,5,9,19.4,15],[139,4,8.6,20,23],[153,4,7.6,19,30],
  [179,3,7.1,18.8,34],[194,3,6.3,18,34],[221,4,6.1,16.9,31],
  [231,5,5.2,15,29],[238,5,4,14,28]
]
function section(path,x){
  let i=1
  while(i<path.length-1&&x>path[i][0])i++
  const a=path[i-1],b=path[i],t=(x-a[0])/(b[0]-a[0])
  return [mix(a[1],b[1],t),mix(a[2],b[2],t),mix(a[3],b[3],t),mix(a[4],b[4],t)]
}
function stave(path,x,a,side=1,thick=0){
  const [z,w,h,y]=section(path,x)
  const r=1+.034*sin(3*a+x*.019)+.019*sin(7*a+x*.008)+.012*sin(12*a-x*.01)
  return [x,side*y+(w*r+thick)*cos(a),z+(h*r+thick)*sin(a)]
}
function haft(grid){
  for(const sign of [0,1,-1]){
    const path=sign?fork:shaft,n=sign?18:32,m=sign?19:66
    const rings=grid(n,m,(u,v)=>{
      const a=tau*(u-.5),end=sign?v:1-v
      const x=mix(path[0][0],path.at(-1)[0],v)+end**18*(1.45*sin(a*5)+cos(a*9)+1.6*sin(a+sign))
      const p=stave(path,x,a,sign||1)
      const contact=sign?.47+.38*abs(cos(a)):.93-.48*ease(68,85,x)-.43*(1-ease(-119,-99,x))
      const ridge=.06*sin(13*a+x*.014)+.032*sin(7*a+x*.021)
      const shade=sign?contact*(1-.69*bell((x-175)/18))*(1-.54*bell((x-142)/10)):contact
      return [...p,13+(x+257)*1.97,10+324*u,shade+ridge,.032]
    },false,true)
    for(const end of [0,m]){
      const [z,,,y]=section(path,end?path.at(-1)[0]:path[0][0])
      grid(n,2,(u,v,i)=>{
        v=.002+.998*v
        const [x,b,c]=rings(i,end)
        return [x+(end?-1:1)*(1-v)*.7,mix(y*(sign||1),b,v),mix(z,c,v),
          884+123*v*cos(tau*u),484+123*v*sin(tau*u),.57+.26*v]
      },!!end)
    }
  }
  // A hardwood wedge spreads the cheeks against the lashings and fills
  // the split above the stone. The uneven top exposes fresh end grain.
  const crown=grid(24,5,(u,v)=>{
    const a=tau*u,r=1-.18*v+.029*sin(5*a)
    return [206+27*v+v*(cos(a*5)+1.4*sin(a)),32*r*cos(a),4+22*r*sin(a),
      883+67*v,20+300*u,.56-.18*sin(2*a)]
  },false,true)
  grid(24,3,(u,v,i)=>{
    const [x,y,z]=crown(i,5),r=.002+.998*v
    return [x+1.2*sin(v*4),r*y,4+r*(z-4),884+4.42*r*y,481+4.4*r*(z-4),.46+.24*v]
  },true)
  // The cut base of a small side branch, with a raised bark collar.
  grid(17,4,(u,v,i,j)=>{
    const r=[11,8,6.8,5.3,.07][j]*(1+.16*sin(tau*u*3)+.1*cos(tau*u*7))
    const x=r*1.41*cos(tau*u),z=r*.69*sin(tau*u)
    return [9+x+v*3,[12.5,15.5,16,16.7,17.2][j]-.34*z+.14*x,9+z,
      881+x*6,484+z*11,[.36,.34,.14,.51,.24][j]]
  },true,true)
}

// The cheeks are ground toward the edge and retain shallow, overlapping
// shell-shaped removals. Keep the poll thick and the sharpened lip thin.
function flint(grid){
  const n=58,m=40,lip=6,shells=[]
  for(const side of [-1,1]){
    const scars=[]
    for(let i=0;i<17;i++){
      const a=sin(7.33*i+side),b=cos(8.45*i-side)
      scars.push([106+i*8.65+2.4*b,-113+7*a,9+4*b,29+15*a,.23*b,3.4+1.2*a])
    }
    for(let i=0;i<15;i++){
      const a=sin(i*4.13+side),b=cos(7.7*i-side)
      scars.push([i%2?231-9*a:135+12*a,-105+i*12,19+6*b,24+13*a,.26*b,5+1.5*b])
    }
    // Duplicate the vertices along the grind line so the normals turn
    // sharply at the transition from polished bevel to knapped cheek.
    function surface(i,v,ground){
      const bevel=.086+.014*sin(37*v)+.011*cos(77*v)+.017*sin(13*v)
      const u=(i-lip)/(n-lip),r=2*v-1
      const t=ground?i/lip*bevel:mix(bevel,1,u*(.7+u*.3))
      const heel=105+38*ease(0,.54,t)+6*ease(.86,1,t)+3*sin(12*t)
      const toe=244-21*ease(0,.69,t)-8*ease(.88,1,t)+2*sin(18*t+1.9)
      const x=mix(heel,toe,v)+1.4*sin(49*t+r*2)+.7*sin(138*t-r)
      const bit=-134.7+15*r*r-2*r+.93*sin(v*74)+.64*cos(v*130)+2.1*bell((v-.27)/.018)
      const poll=77-13*r**4+7*r+1.55*sin(21*v)-5.8*bell((v-.79)/.084)
      const z=mix(bit,poll,t)+.72*sin(t*33+v*24)
      const ridge=min(11.2+68*max(0,t-bevel),28+.15*mix(x-160,162-x,t),20+93*(1-t))
      const margin=(1-.37*abs(r)**4-.43*abs(r)**19)
      let cut=0
      for(const [cx,cz,w,h,k,d] of scars){
        const a=(x-cx+(z-cz)*k)/w,b=(z-cz)/h
        cut=max(cut,d*(1-a*a-b*b))
      }
      const fleck=.71*sin(.075*x+.041*z+side)+.6*cos(.115*z-.11*x)+.24*sin(.38*x+z*.14)
      const width=ground?i/lip:1
      const depth=max(.44,mix(.44,ridge*margin+fleck-cut,width))
      const y=side*depth+.42*sin(z*.1)+.64*cos(x*.16)
      const seat=1-.82*bell((z-4)/30)*ease(96,133,x)
      const chip=.19*sin(x*.53+side)+.23*cos(z*.54-x*.12)
      const light=ground?1.45+chip+.97*(1-width)**5-.094*cut:
        (.84+.083*fleck-.06*cut+.21*abs(r)**8-.19*bell((t-bevel)/.016))*seat
      return [x,y,z,19+(z+139)*3.09,358+(x-99)*2.99,light,.09+.038*fleck]
    }
    const grind=grid(lip,m,(_,v,i)=>surface(i,v,true),side<0)
    const face=grid(n-lip,m,(_,v,i)=>surface(i+lip,v,false),side<0)
    shells.push((i,j)=>i<lip?grind(i,j):face(i-lip,j))
  }
  for(const [len,ij] of [[m,i=>[0,i]],[n,i=>[i,m]],[m,i=>[n,m-i]],[n,i=>[n-i,0]]]){
    grid(len,4,(u,v,i)=>{
      const at=ij(i),[x,y,z]=shells[0](...at),top=shells[1](...at)[1]
      const roll=sin(v*PI)*min((top-y)*.26,3)
      return [x+(x-177)*.014*roll,mix(y,top,v),z+(z-2)*.01*roll,
        753+261*u,639+162*v,(.61+.27*sin(PI*v))*(z< -110?1.55:1)]
    },true)
  }
}

// A narrow twisted cord swept along its centre line, including the part
// behind the head. Its radius eases out a little away from the crossing.
function cord(grid,path,r,shade,closed=true,sides=7){
  const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)),closed)
  const m=path.length*3,points=curve.getSpacedPoints(m)
  const {normals,binormals}=curve.computeFrenetFrames(m,closed)
  const d=new T.Vector3(),p=new T.Vector3()
  grid(sides,m,(u,v,i,j)=>{
    const a=tau*u,b=tau*v
    d.copy(normals[j]).multiplyScalar(cos(a)).addScaledVector(binormals[j],sin(a))
    const radius=r*(1+.055*sin(a*3+b*22))*(closed?1:1-.34*ease(.66,1,v))
    p.copy(points[j]).addScaledVector(d,radius)
    const towards=abs(d.y)*.41+max(0,(p.x-172)*d.x*.008)+abs(d.z)*.06
    return [p.x,p.y,p.z,10+v*1000,824+64*u,
      shade*(.48+towards+.083*sin(b*8+.8*a)),.036*sin(b*3)]
  },false,true)
}

function bindings(grid){
  // A continuous, overlapping, bevel-edged strip. Vary the pressure and
  // pitch to follow the bent grip and the shoulder below the split.
  for(const neck of [true,false]){
    const count=neck?4:7,step=neck?8.65:16.5
    for(let j=0;j<count;j++){
      grid(24,7,(u,v,i,k)=>{
        const a=tau*(u-.5)
        const x=(neck?73:-232)+(j+u+1.23*v)*step+1.27*sin(a+j*.28)+.47*sin(6*a+1.5*j+v)
        const overlap=[-.12,1.3,1.64,1.57,1.34,1.21,.85,-.32][k]
        const p=stave(shaft,x,a,1,overlap+1.36+.37*sin(3*a+.4*j)+v*.4)
        const l=[.22,.68,1.17,1,.86,.69,.44,.18][k]*(1+.09*sin(j*15+a))
        return [...p,18+830*u+21*j,904+111*v,l*(neck?.76:.93)]
      })
    }
  }
  // Tension each set from the neck of the handle, over one shoulder
  // of the stone and back along the other cheek. The second set sits
  // proud of the first where they cross.
  for(const side of [-1,1])for(let j=0;j<3;j++){
    const s=side,offset=(j-1)*5.6
    const low=6-22*s+offset,high=5+14*s+offset
    const up=s>0?5.2:0,x=114+j*4.7+(s>0?1.3:0)
    const cheek=[
      [x-1.4,11,low+2*s],[x,20,low+6*s],[136,30,low+10*s],
      [155,39+up*.63,low+12*s],[177,43+up,4+offset],
      [198,42+up*.72,high-7*s],[221,38,high-6*s],
      [231,32,high-5*s],[234+offset*.21,18,high-5*s]
    ]
    cord(grid,[[x,0,low],...cheek,[235+offset*.22,0,high-4*s],
      ...cheek.reverse().map(([a,b,c])=>[a,-b,c])],2.91,.66+.073*j)
  }
  // Tight frapping turns stop the legs of the lashing spreading.
  for(let j=0;j<5;j++){
    grid(9,26,(u,v)=>{
      const a=v*tau,b=u*tau
      const x=90+j*4.71+1.8*cos(a-.61*j)+.48*sin(a*4)
      const p=stave(shaft,x,a,1,4.1+2.52*cos(b))
      p[0]+=2.52*sin(b)
      const wear=.71+.084*cos(j+a*2)+.06*sin(7*a+j)-.16*bell((a-2)/.74)
      return [...p,10+876*v,824+64*u,(.56+.36*cos(b))*wear]
    },true,true)
  }
  // The tucked short ends and broken fibres leave a rough silhouette.
  const tie=[[120,22,-2],[114,25,5],[111,24,14],[100,24,14],
    [96,28,6],[103,29,1],[113,24,4],[116,25,12],[110,29,16],
    [102,30,14],[98,25,5],[93,24,2],[84,24,-2],[78,22,-6],[71,24,-9]]
  cord(grid,tie,2.96,1.09,false)
  for(let i=0;i<8;i++){
    const c=cos(i*4),s=sin(i*4)
    cord(grid,[[75,23,-7],[70,24+c*1.5,-9+s],[68+i%3,24+c*3,-10+3*s],
      [62-i%4,24+5*c,-11+4*s]],.52,1.3,false,4)
  }
}

export function stoneAxe(material){
  const {grid,build}=meshBuilder()
  haft(grid);flint(grid);bindings(grid)
  const mesh=new T.Mesh(build(),material)
  mesh.name='Stone axe'
  mesh.castShadow=mesh.receiveShadow=true
  mesh.matrixAutoUpdate=false
  return mesh
}
