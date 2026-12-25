// Each tree is authored in metres at a 20 m reference height. The four firs
// vary in silhouette, growth habit and the number of bare lower branches.
import * as T from 'three'
const {sin,cos,PI,sqrt}=Math
const tau=PI*2,up=new T.Vector3(0,1,0),zAxis=new T.Vector3(0,0,1)
const _dir=new T.Vector3(),_ax=new T.Vector3(),_az=new T.Vector3(),_norm=new T.Vector3()
const _v0=new T.Vector3(),_v1=new T.Vector3(),_v2=new T.Vector3(),_v3=new T.Vector3(),_v4=new T.Vector3()
export function random(n){
  return ()=>{n=Math.imul(1664525,n)+1013904223>>>0;return n/4294967296}
}
function vec(x,y,z){return new T.Vector3(x,y,z)}
function setRadial(out,theta,r,y){return out.set(cos(theta)*r,y,sin(theta)*r)}
const cells=[
  [0,.5,.5,.5],[.5,.5,.5,.5],[0,0,.5,.5],
  ...Array.from({length:4},(_,k)=>[.5+k*.125,.25,.125,.25]),
  [.5,0,.25,.25],[.75,0,.25,.25]
]
function build(){
  const p=[],colors=[],normals=[],uv=[],faces=[]
  function vertexRaw(px,py,pz,nx,ny,nz,u,t,cr,cg,cb){
    p.push(px,py,pz)
    normals.push(nx,ny,nz)
    colors.push(cr,cg,cb)
    uv.push(u,t)
    return p.length/3-1
  }
  function vertex(v,n,u,t,c){
    return vertexRaw(v.x,v.y,v.z,n.x,n.y,n.z,u,t,c[0],c[1],c[2])
  }
  function quad(a,b,c,d){faces.push(a,b,c,a,c,d)}
  function finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(faces)
    g.computeBoundingSphere()
    return g
  }
  // A soft longitudinal bend, a folded midrib and a tilt away from the main stem.
  function frond(cell,base,theta,reach,lift,width,sag,twist,color,steps=2,fold=true){
    const [u,v,w,h]=cells[cell],dim=fold?2:1
    const cT=cos(theta),sT=sin(theta),cTw=cos(twist)
    const sideX=cos(theta+PI/2)*cTw,sideY=sin(twist),sideZ=sin(theta+PI/2)*cTw
    const c0=color[0],c1=color[1],c2=color[2],hw=width*.5
    for(let j=0;j<=steps;j++){
      const t=j/steps,curve=4*t*(1-t)
      const midX=base.x+cT*reach*t,midY=base.y+lift*t+sag*curve,midZ=base.z+sT*reach*t
      const nr=.15+.74*t,ny0=.83-.22*t,vt=v+h*(.006+.988*t)
      const s0=.56+.41*t+.19*curve
      for(let k=0;k<=dim;k++){
        const f=k/dim*2-1,af=f<0?-f:f
        const px=midX+sideX*f*hw
        const py=midY+sideY*f*hw-(fold?af*width*.17:0)
        const pz=midZ+sideZ*f*hw
        let nx=cT*nr+sideX*f*.53,ny=ny0+sideY*f*.53,nz=sT*nr+sideZ*f*.53
        const inv=1/(sqrt(nx*nx+ny*ny+nz*nz)||1)
        nx*=inv;ny*=inv;nz*=inv
        const shade=s0*(1-.12*af)
        const a=vertexRaw(px,py,pz,nx,ny,nz,u+w*(.009+.982*k/dim),vt,c0*shade,c1*shade,c2*shade)
        if(j&&k)quad(a-dim-2,a-1,a,a-dim-1)
      }
    }
  }
  // Tapered, irregular bark strips in a local orthonormal frame.
  function wood(start,end,r0,r1,n,color,grain=0){
    _dir.subVectors(end,start)
    const length=_dir.length()
    _dir.divideScalar(length||1)
    _ax.copy(Math.abs(_dir.y)>.5?zAxis:up).cross(_dir).normalize()
    _az.crossVectors(_dir,_ax)
    const c0=color[0],c1=color[1],c2=color[2],uScale=Math.min(1,tau*r0*.68+.33)/n,gEnd=grain+.55*length
    for(let j=0;j<=n;j++){
      const a=tau*j/n,ca=cos(a),sa=sin(a)
      const nx=_ax.x*ca+_az.x*sa,ny=_ax.y*ca+_az.y*sa,nz=_ax.z*ca+_az.z*sa
      const scale=1+.054*sin(3*a+.2)+.033*sin(5*a-1.8)
      const u=j*uScale,s0=r0*scale,s1=r1*scale
      const i=vertexRaw(start.x+nx*s0,start.y+ny*s0,start.z+nz*s0,nx,ny,nz,u,grain,c0,c1,c2)
      vertexRaw(end.x+nx*s1,end.y+ny*s1,end.z+nz*s1,nx,ny,nz,u,gEnd,c0,c1,c2)
      if(j)quad(i-2,i,i+1,i-1)
    }
  }
  return {finish,wood,frond,vertex,vertexRaw,quad,tri:(a,b,c)=>faces.push(a,b,c)}
}

export function treeGeometry(type){
  const leaves=build(),trunk=build()
  const rng=random(87313+type*3777),r=(a,b)=>a+rng()*(b-a)
  const birch=type===4
  const crown=[4.6,8.4,2.7,11.1,6][type]
  const size=[3.54,4.04,3.06,3.85,4.25][type]
  const radius=birch?.19:.28
  const bark=birch?[3.3,4.1,5.3]:[.92,1.01,1.08]
  const barkShade=[bark[0]*.64,bark[1]*.64,bark[2]*.64]
  const lean=r(-1.8,1.8)
  function setCenter(out,y){
    const t=y*.05
    return out.set(lean*t*t+.11*sin(t*9),y,.2*sin(t*7)-t*t*.29)
  }
  function radiusAt(y){
    return radius*(1.012-Math.max(0,y-1)*.052)*(1+.47*Math.exp(-Math.max(0,y)*3))
  }
  const levels=[-.85,.04,.31,.68,1.44,3.07,5.23,8,10.3,12.5,14.6,17.4,19.9]
  // Shared rings eliminate light leaks at seams between different trunk diameters.
  for(let i=0;i<levels.length;i++){
    const y=levels[i],s=.54+.38*Math.min(1,Math.max(y,0)*.8),ry=radiusAt(y),ny0=(y<.5?.21:0)+.015
    setCenter(_v0,y)
    const wy=Math.max(0,1-y)
    for(let j=0;j<=12;j++){
      const a=j/12*tau,ca=cos(a),sa=sin(a),d=(1+.096*cos(a*7)*wy+.032*sin(a*4+y*.2))*ry
      const inv=1/sqrt(1+ny0*ny0)
      const shade=s*(1+.14*cos(3*a+.3*y))
      const k=trunk.vertexRaw(_v0.x+ca*d,_v0.y,_v0.z+sa*d,ca*inv,ny0*inv,sa*inv,j/12,y*.51,bark[0]*shade,bark[1]*shade,bark[2]*shade)
      if(i&&j)trunk.quad(k-14,k-1,k,k-13)
    }
  }
  for(let i=0;i<7;i++){
    const a=i/7*tau+r(-.19,.19)
    setRadial(_v1,a,.43,r(-.03,.08))
    setCenter(_v0,r(.11,.34))
    trunk.wood(_v0,_v1,r(.09,.15),.084,6,barkShade)
    setRadial(_v2,a+.13,r(.56,1.16),-.17)
    trunk.wood(_v1,_v2,.09,.024,5,barkShade)
  }
  for(let y=1.6;y<crown+2;y+=r(.22,.6)){
    const a=r(0,tau),d=r(.25,1.4)
    setCenter(_v0,y)
    setRadial(_v1,a,d,r(-.8,.38)).add(_v0)
    trunk.wood(_v0,_v1,r(.018,.045),.008,5,bark)
    if(d>.67){
      _v2.copy(_v1).lerp(_v0,.35)
      _v3.copy(_v1).add(setRadial(_v4,a+.73,.26,-.12))
      trunk.wood(_v2,_v3,.012,.002,3,bark)
    }
  }
  const c=[0,0,0]
  if(!birch){
    let a=r(0,tau)
    for(let y=crown;y<19.94;y+=r(.48,.84)){
      const t=(y-crown)/(20-crown),count=Math.round(r(5.2,8)-1.51*t)
      const spread=size*(1-.65*t)*(.83+.17*sin(t*PI*1.24))
      a+=r(-1,2)
      for(let k=0;k<count;k++){
        const angle=a+tau*(k+r(-.23,.23))/count
        const length=spread*r(.63,1.3)
        const dy=length*(r(-.78,-.09)+.73*t)
        setCenter(_v0,y+r(-.18,.18))
        setRadial(_v1,angle,length*.54,dy*.54-length*.13).add(_v0)
        const rgb=r(.65,1.17)*(.76+t*.29)
        c[0]=1.14*rgb;c[1]=.91*rgb;c[2]=.98*rgb
        leaves.frond(rng()<.69?0:1,_v0,angle,length,dy,length*r(.61,1),-.12*length,r(-.66,.66),c,2,true)
        if(rng()>.21){
          leaves.frond(rng()<.77?1:0,_v0,angle+.06,length*.91,dy+.12*length,length*.79,-.15*length,r(.8,1.58)*(rng()>.5?1:-1),c,2,false)
        }
        if(length>1.31)trunk.wood(_v0,_v1,.024,.011,4,bark)
      }
    }
  }else{
    for(let i=0;i<27;i++){
      const a=i*2.398+r(-.16,.16),t=i/27
      const y=5+t*13,reach=size*(.4+.61*sin(t*PI))*(1-.44*t)*r(.6,1.1)
      setCenter(_v0,y)
      const top=r(1,2.6)
      setRadial(_v1,a,reach,top).add(_v0)
      _v2.copy(_v0).lerp(_v1,.65)
      _v2.x+=.16;_v2.y-=.41;_v2.z+=.03
      trunk.wood(_v0,_v2,.058,.031,6,bark)
      trunk.wood(_v2,_v1,.032,.01,4,bark)
      for(let j=0;j<6;j++){
        _v3.copy(_v2).lerp(_v1,j/6)
        const angle=a+r(-1.7,1.7)
        const color=r(.67,1.42)
        c[0]=1.6*color;c[1]=1.21*color;c[2]=.9*color
        leaves.frond(2,_v3,angle,r(.68,1.54),r(-1,1.56),r(1.34,2.16),.21,r(-1.6,1.6),c,2,false)
      }
    }
  }
  return {wood:trunk.finish(),leaves:leaves.finish()}
}

export function floorGeometry(){
  const fern=build(),grass=build(),sticks=build(),shrub=build(),blades=build()
  const rng=random(412847),r=(a,b)=>a+rng()*(b-a)
  const fernCol=[1.86,1.47,1.39],grassCol=[1.64,1.51,1.31],shrubCol=[1.53,1.27,1.19]
  _v0.set(0,-.08,0)
  for(let i=0;i<11;i++){
    const angle=i*2.399,reach=r(.38,.85)
    fern.frond(3+(rng()*4|0),_v0,angle,reach,r(.17,.71),r(.32,.53),.24,r(-.6,.6),fernCol,4,false)
  }
  for(let i=0;i<3;i++){
    const angle=i*PI/3
    setRadial(_v0,angle,.055,-.076)
    grass.frond(rng()>.48?7:8,_v0,angle,.12,r(.52,.91),.82,0,0,grassCol,1,false)
  }
  _v0.set(0,-.064,0)
  for(let i=0;i<12;i++){
    const angle=i*2.399
    shrub.frond(2,_v0,angle,r(.25,1.1),r(.32,.86),r(.34,.79),.14,r(-1.4,1.4),shrubCol,2,false)
  }
  sticks.wood(_v0.set(-.42,-.014,0),_v1.set(.84,.049,0),.057,.027,7,[.73,.74,.83])
  sticks.wood(_v0.set(.14,.013,0),_v1.set(.42,.22,-.21),.021,.011,4,[.81,.8,.87])
  // Individual curved ribbons break the silhouette of the scanned grass
  // clumps and add fine stems next to the player's feet.
  for(let i=0;i<28;i++){
    const a=r(0,tau),h=r(.11,.53),length=r(.07,.4),width=r(.003,.012)
    const ca=cos(a),sa=sin(a),rr=r(.02,.17)
    const rx=ca*rr,ry=-.061,rz=sa*rr
    const nInv=1/sqrt(.72*.72+.65*.65)
    const nx=ca*.72*nInv,ny=.65*nInv,nz=sa*.72*nInv
    const ux=cos(a+PI/2)*width,uz=sin(a+PI/2)*width
    const mx=rx+ca*.35*length,my=ry+.77*h,mz=rz+sa*.35*length
    const tx=rx+ca*length,ty=ry+h,tz=rz+sa*length
    const dry=rng(),c0=.102+.22*dry,c1=.168+.1*dry,c2=.045+.04*dry
    const base=blades.vertexRaw(rx-ux,ry,rz-uz,nx,ny,nz,0,0,c0*.16,c1*.16,c2*.16)
    blades.vertexRaw(rx+ux,ry,rz+uz,nx,ny,nz,0,0,c0*.16,c1*.16,c2*.16)
    const bend=blades.vertexRaw(mx-ux*.68,my,mz-uz*.68,nx,ny,nz,0,0,c0*.81,c1*.81,c2*.81)
    blades.vertexRaw(mx+ux*.68,my,mz+uz*.68,nx,ny,nz,0,0,c0*.81,c1*.81,c2*.81)
    const point=blades.vertexRaw(tx,ty,tz,nx,ny,nz,0,0,c0*1.24,c1*1.24,c2*1.24)
    blades.quad(base,base+1,bend+1,bend)
    blades.tri(bend,bend+1,point)
  }
  return {fern:fern.finish(),grass:grass.finish(),shrub:shrub.finish(),sticks:sticks.finish(),blades:blades.finish()}
}
