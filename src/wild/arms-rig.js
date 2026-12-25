import * as T from 'three'
import {weaponGrips} from './arms-grips.js'
import {airHands,paperHand} from './air-hands.js'
import {Factory} from './arms-finish.js'
import {smooth} from './land.js'

const V=T.Vector3
const {sin,cos,PI,exp}=Math,TAU=PI*2,{lerp}=T.MathUtils

// Match the airborne glove materials to the field grips.
function recolor(hand,mats){
  for(const mesh of hand.children){
    const {color,position}=mesh.geometry.attributes
    const rubber=mesh.material!==mats.cloth
    mesh.material=rubber?mats.plastic:mats.cloth
    for(let i=0;i<color.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
      const v=color.getZ(i)
      const variation=1+.084*sin(x*1.17+y*.44-z*1.68)+.024*sin(y*17+x*14)
      const tone=(color.getX(i)>.68?.213:Math.min(.56,v*1.91+.036))*variation
      const patch=rubber?.59:v<.025?.7:1
      color.setXYZ(i,tone*patch,tone*patch*.86,tone*patch*.58)
    }
  }
  return hand
}

export function paperGlove(mats){
  return recolor(paperHand(mats),mats)
}

export function gloves(mats){
  const ak=weaponGrips(mats,'ak'),usp=weaponGrips(mats,'usp'),mp5=weaponGrips(mats,'mp5')
  const {left,right,guard,curl}=airHands(mats)
  recolor(left,mats);recolor(right,mats);recolor(guard,mats)
  const freeL=left,freeR=left.clone(),holdL=right.clone(),holdR=right
  freeR.scale.z=-1
  holdL.scale.y=-1
  function flex(t){
    curl(t)
    for(const part of freeR.children)part.morphTargetInfluences[0]=t
  }
  function flexEach(l,r){
    curl(l)
    const rc=Math.max(0,Math.min(1,r))
    for(const part of freeR.children)part.morphTargetInfluences[0]=rc
  }
  return {ak,usp,mp5,freeL,freeR,holdL,holdR,guard,flex,flexEach}
}

// Take hold of a flat edge with a clone of the free glove, blend shape 1. `point` is where the
// edge passes between thumb and fingers, `into` runs from the edge towards the
// middle of the sheet and `face` is the side the player looks at.
const into2=new V(),face2=new V(),cross2=new V(),grip=new T.Matrix4(),web=new V()
export function takeEdge(glove,side,point,into,face,tilt=.13){
  into2.copy(into).normalize();cross2.crossVectors(face,into2).normalize();face2.crossVectors(into2,cross2)
  // The sheet crosses the hand at a slight angle, deepest at the fingertips.
  into2.applyAxisAngle(cross2,tilt);face2.applyAxisAngle(cross2,tilt)
  // Glove axes: fingers +X, back of the hand +Y, thumb +Z. The right hand is
  // the same glove mirrored in X.
  const x=into2,y=face2.negate()
  cross2.crossVectors(x,y)
  if(side>0){x.negate();cross2.crossVectors(x,y)}
  glove.quaternion.setFromRotationMatrix(grip.makeBasis(x,y,cross2))
  web.set(7.3*-side,-1.95,3.1).multiplyScalar(Math.abs(glove.scale.y)).applyQuaternion(glove.quaternion)
  glove.position.copy(point).sub(web)
}
// Copies of the sleeve materials for a view with weaker light of its own.
export function brighten(mats,gain,environment,strength){
  const out={...mats}
  for(const name of ['camo','cloth','rubber','textile'])if(mats[name]){
    const m=out[name]=mats[name].clone()
    m.color.multiplyScalar(gain)
    if(environment){m.envMap=environment;m.envMapIntensity=strength}
  }
  return out
}

export function fieldArm(mats,side){
  const k=new Factory(mats)
  function cuff(col,rows,swell=0,material='cloth',from=0,to=2*PI,frequency=7){
    const pos=[],uv=[],idx=[]
    const n=Math.max(2,Math.ceil((to-from)*frequency))
    for(let i=0;i<rows.length;i++){
      const [t,r,bias=0]=rows[i]
      for(let j=0;j<=n;j++){
        const a=from+(to-from)*j/n
        const v=r+swell*(.4*sin(a*4+t*.5)+.27*cos(6*a-t*.11)+.12*sin(11*a+t*.6)+.05*cos(21*a-t*.327))
        const z=t+bias*cos(a*2+.7)+swell*.49*sin(3*a+.24*t)
        pos.push(v*sin(a),v*cos(a)*.89,z)
        uv.push(a*.16,z*.04)
        if(j&&i){
          const p=i*(n+1)+j
          idx.push(p-n-2,p-1,p,p,p-n-1,p-n-2)
        }
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(idx);g.computeVertexNormals()
    k.add(g,col,[0,0,0],[0,0,0],material)
  }
  cuff(0x4a4937,[[-3.34,0],[-2.64,2.35],[-1,3.14],[2,3.69],[4,3.61],[7,4.23],[12,5.07]])
  // Woven adjustment strap sitting clear of the elastic lining. The
  // fastener folds back over the outer wrist and the stitch ends tuck in.
  cuff(0x39382c,[[-.36,3.06],[-.18,3.71],[.09,3.89],[3.18,4.11],[3.41,4.02],[3.69,3.42]],.07)
  cuff(0x605d43,[[.13,3.79],[.28,4.02],[2.98,4.24],[3.16,3.95]],.041)
  cuff(0x36352a,[[.33,3.98],[.46,4.106],[2.79,4.3],[2.88,4.15]],.04,'leather',-1.48,1.66,12)
  cuff(0x56513a,[[.45,4.08],[.56,4.205],[2.7,4.39],[2.81,4.21]],.04,'cloth',-1.39,.87,12)
  cuff(0x2d2d25,[[.39,4.08],[.5,4.29],[2.78,4.48],[2.87,4.23]],.037,'rubber',.54,.972,12)
  for(let i=0;i<5;i++){
    const z=.81+i*.39,r=4.368+i*.033
    cuff(0x4c4838,[[z-.04,r-.12],[z,r],[z+.114,r+.011],[z+.16,r-.12]],.036,'rubber',.616,.873)
  }
  // A pair of lockstitches, in glove rather than jacket coordinates.
  for(let i=0;i<23;i++){
    const a=-1.343+i*.08
    for(const [t,r] of [[.71,4.244],[2.47,4.398]]){
      cuff(0xa69c73,[[t-.01,r-.074],[t,r],[t+.05,r+.005],[t+.061,r-.077]],.04,'cloth',a,a+.054)
    }
  }
  cuff(0x605742,[[3.54,3.55],[3.86,4.15],[4.48,4.44],[4.95,4.23],[5.61,4.54],[6.24,4.44],[9.41,5.78]],.29)
  // The sleeve is one piece of printed cloth. Each fold is a tilted ring that
  // fades out around the arm, steep towards the hand. They crowd at the cuff,
  // where the cloth stacks up, and at the bend of the elbow.
  let seed=side<0?77231:41809
  const rnd=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
  const folds=[]
  for(const [from,to,n,deep] of [[8.6,15,9,.4],[14,27,9,.46],[26,42,9,.6],[42,70,5,.5]])for(let i=0;i<n;i++)
    folds.push({z:lerp(from,to,(i+.8*rnd())/n),tilt:(rnd()-.5)*3.6,turn:rnd()*TAU,centre:rnd()*TAU,wide:.42+.5*rnd()+from*.007,deep:deep*(.45+.75*rnd()),spread:.7+1.4*rnd()})
  const long=Array.from({length:7},()=>({a:rnd()*TAU,twist:(rnd()-.5)*.07,wide:.13+.13*rnd(),from:8+rnd()*12,to:22+rnd()*22,deep:.16+.2*rnd()}))
  const radius=z=>{
    const r=[[4.7,4.7],[5.1,5.15],[7.5,5.3],[8.2,5.02],[9.4,5.36],[13,5.72],[20,6.35],[28,7.05],[36,7.7],[46,8.4],[74,8.9]]
    let i=1
    while(i<r.length-1&&r[i][0]<z)i++
    return lerp(r[i-1][1],r[i][1],smooth(r[i-1][0],r[i][0],z))
  }
  function relief(a,z){
    let h=0
    for(const f of folds){
      const d=z-f.z-f.tilt*.5*cos(a-f.turn)
      if(d>3*f.wide||d<-3*f.wide)continue
      const x=d/f.wide*(d<0?1.55:.72)
      h+=f.deep*exp(-x*x)*(.18+.82*(.5+.5*cos(a-f.centre))**f.spread)
    }
    for(const f of long){
      const d=Math.atan2(sin(a-f.a-f.twist*z),cos(a-f.a-f.twist*z))/f.wide
      h+=f.deep*exp(-d*d)*smooth(f.from,f.from+5,z)*smooth(f.to,f.to-6,z)
    }
    return h*smooth(7.7,9.6,z)
  }
  function sewn(zs,n,shape,tint,material='camo',from=0,to=TAU){
    const pos=[],idx=[],col=[],uv=[]
    zs.forEach((z,i)=>{
      for(let j=0;j<=n;j++){
        const a=from+(to-from)*j/n,[r,shade]=shape(a,z,i)
        pos.push(r*sin(a),r*cos(a)*.89,z+(i?0:.05*sin(a*5)))
        // Cloth is printed flat, so the pattern follows the length of the arm.
        uv.push(a*6.2/26,z/26);col.push(tint[0]*shade,tint[1]*shade,tint[2]*shade)
        if(j&&i){const p=i*(n+1)+j;idx.push(p-n-2,p-1,p,p,p-n-1,p-n-2)}
      }
    })
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv.slice(),2))
    g.setIndex(idx);g.computeVertexNormals()
    if(to-from>TAU-.01){
      const m=g.attributes.normal
      for(let i=0;i<zs.length;i++){
        const p=i*(n+1),q=p+n,x=m.getX(p)+m.getX(q),y=m.getY(p)+m.getY(q),z=m.getZ(p)+m.getZ(q),l=Math.hypot(x,y,z)||1
        m.setXYZ(p,x/l,y/l,z/l);m.setXYZ(q,x/l,y/l,z/l)
      }
    }
    k.add(g,0xffffff,[0,0,0],[0,0,0],material)
    const baked=k.parts[material].at(-1).attributes
    // The kit splits the grid into single triangles, in index order.
    idx.forEach((v,i)=>{
      baked.color.setXYZ(i,col[v*3],col[v*3+1],col[v*3+2])
      if(material==='camo')baked.uv.setXY(i,uv[v*2],uv[v*2+1])
    })
  }
  const zs=[]
  for(let z=7.9;z<74;z+=z<30?.42:z<44?.8:3.4)zs.push(z)
  zs.push(74)
  sewn(zs,72,(a,z)=>{
    const h=relief(a,z)
    // Valleys between folds hold shade, crests are rubbed lighter.
    return [radius(z)+h+.14*sin(a*2+.4)+.1*cos(3*a+z*.12),.62+.62*smooth(-.05,.55,h)]
  },[.92,.9,.84])
  // Turned cuff with two rows of stitching and an adjustment tab.
  const cuffs=[4.55,4.62,4.85,5.05,5.2,6.2,7.35,7.5,7.72,7.95,8.05]
  sewn(cuffs,48,(a,z,i)=>[[4.2,4.75,5.1,5.24,5.2,5.36,5.3,5.36,5.3,5.12,4.9][i]+.05*sin(a*3+1)+.03*sin(a*7),[.3,.5,.8,.92,.62,.98,.62,.94,.74,.5,.3][i]],[.92,.9,.84])
  for(const z of [5.2,7.4])for(let i=0;i<46;i++){
    const a=i/46*TAU
    sewn([z-.035,z,z+.035],1,(b,_,j)=>[5.375+[0,.045,0][j]+.05*sin(b*3+1),1],[.5,.46,.31],'cloth',a,a+.085)
  }
  sewn([5.42,5.5,6.3,7.1,7.18],10,(a,z,i)=>[5.42+[0,.16,.2,.16,0][i],[.5,.92,1,.9,.5][i]],[.86,.84,.78],'camo',-1.15,.75)
  sewn([5.62,5.7,6.3,6.9,6.98],5,(a,z,i)=>[5.56+[0,.13,.16,.13,0][i],[.6,1,1,1,.6][i]],[.052,.05,.04],'rubber',.34,.7)
  const group=k.bake()
  group.name=side<0?'Left field sleeve':'Right field sleeve'
  group.scale.setScalar(.01)
  const elbow=new V(),x=new V(),y=new V(),z=new V(),up=new V(0,1,0),basis=new T.Matrix4()
  function follow(hand,sky=false,harness=null,target=null,frame=null,roll=-side*.57,matrixReady=false){
    if(!matrixReady)hand.updateWorldMatrix(true,false)
    const wrist=group.position.copy(hand.userData.wrist).applyMatrix4(hand.matrixWorld)
    if(frame)wrist.applyMatrix4(frame)
    elbow.set(sky?side*.49:side*.24+wrist.x*.18,Math.min(-.4,wrist.y-.18),Math.max(-.09,wrist.z+.21))
    if(harness)elbow.set(side*.548,-.43,-.075).applyMatrix4(harness.matrixWorld)
    if(target)elbow.copy(target)
    z.subVectors(elbow,wrist).normalize();x.crossVectors(up,z).normalize();y.crossVectors(z,x)
    group.quaternion.setFromRotationMatrix(basis.makeBasis(x,y,z))
    group.rotateZ(roll)
  }
  return {group,follow}
}
