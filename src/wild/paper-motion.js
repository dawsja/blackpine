import * as T from 'three'
import {canvas} from './mesh.js'
import {fieldArm,brighten,paperGlove} from './arms-rig.js'
import {planDepth} from './field-paper.js'
import {smooth} from './land.js'

const {sin,cos,PI,max,atan2}=Math
export const span=.12
const V=T.Vector3

// A pair of concertina folds. Each strip stays 120 mm wide. The thumb,
// shadow and curled fingers live in the last strip's frame, including
// when the player interrupts the animation or reverses mid-fold.
export function foldAngles(out,p,side,time){
  const leading=side>0
  const pull=smooth(leading?.35:.428,leading?.86:.937,p)
  const relax=smooth(.825,1,p)
  const spring=sin(PI*relax),bend=1-pull
  const lead=sin(pull*PI)
  out[0]=-.012-1.436*bend+.028*spring
  out[1]=.016+1.42*bend-.074*lead-.035*spring
  out[2]=.009+.202*bend+.065*lead-.032*spring+.004*sin(time*1.42+side)
}

export function gripHeight(side,p,t){
  const adjust=smooth(side<0?.51:.406,side<0?.94:.86,p)
  return -.143+.012*side+(side<0?.017:.006)*(1-adjust)+.001*sin(t*1.17+side)
}

export function posePaper(book,p,time,aspect,plans,stride=0){
  const rise=smooth(.086,.505,p),reach=smooth(.32,.934,p)
  const lift=sin(rise*PI),pull=sin(PI*reach),settle=smooth(.73,1,p)
  const breath=sin(time*1.47),ease=1-rise
  const distance=plans?planDepth(aspect):max(.55,.83/aspect)
  book.position.set(.088*ease-.017*lift-.014*pull+.0025*sin(time*.83),
    -(.705+1.12*max(0,distance-.55))*ease-.004-.016*pull+.0028*breath-.005*stride,
    -distance+.085*ease-.05*pull-.009*sin(settle*PI))
  book.rotation.set(-.051-.61*ease-.097*pull+.009*breath,
    .011-.234*ease+.062*pull-.016*sin(PI*settle)+.006*sin(time*.89),
    -.213*ease+.098*lift-.039*pull+.009*sin(time*1.04)+.007*stride,'YXZ')
}

function strip(side,i,paper){
  const geo=new T.PlaneGeometry(span,.48,10,18)
  const {uv,position}=geo.attributes
  const hinge=new T.Group()
  for(let j=0;j<uv.count;j++){
    const x=uv.getX(j),y=uv.getY(j),u=side>0?x:1-x
    // Keep the strips joined and the area between the pads flat.
    const bow=sin(PI*u)*(.0015*sin(8*y+side+i)+.001*sin(3*y+2*i))
    position.setZ(j,i===2?bow*smooth(.44,.7,y):bow)
    uv.setX(j,.5+side*(i+u)/6)
  }
  geo.computeVertexNormals()
  const page=new T.Mesh(geo,paper)
  page.position.x=span*.5*side
  page.matrixAutoUpdate=false;page.updateMatrix()
  hinge.add(page)
  return hinge
}

function pressure(){
  const map=canvas(96,64,(g,w,h)=>{
    g.translate(w/2,h/2);g.scale(1,.65)
    const d=g.createRadialGradient(0,0,0,0,0,w/2)
    d.addColorStop(0,'#130f0be0');d.addColorStop(.44,'#17100aa8');d.addColorStop(1,'#19151000')
    g.fillStyle=d;g.fillRect(-w/2,-h,w,h*2)
  })
  return new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,opacity:.79})
}

// Follow the glove's metacarpal axis with a small relaxed bend toward
// the elbow. Rotate the cuff so the closure stays over the back of the hand.
const wrist=new V(),elbow=new V(),axis=new V(),dorsal=new V(),up=new V(0,1,0),x=new V(),y=new V()
export function sleevePose(glove,sleeve,side){
  glove.updateWorldMatrix(true,false)
  wrist.copy(glove.userData.wrist).applyMatrix4(glove.matrixWorld)
  axis.copy(glove.userData.axis).transformDirection(glove.matrixWorld)
  elbow.copy(wrist).addScaledVector(axis,-.31)
  elbow.x+=side*.033;elbow.y-=.026;elbow.z+=.061
  axis.subVectors(elbow,wrist).normalize()
  x.crossVectors(up,axis).normalize();y.crossVectors(axis,x)
  dorsal.copy(glove.userData.back).transformDirection(glove.matrixWorld)
  sleeve.follow(glove,false,null,elbow,null,atan2(-dorsal.dot(x),dorsal.dot(y)),true)
}

export function paperRig(scene,book,paper,mats,environment,shadow=pressure()){
  const cloth=brighten(mats,1.74,environment,.72)
  const hand=paperGlove(mats)
  for(const mesh of hand.children){
    const m=mesh.material=mesh.material.clone()
    m.color.multiplyScalar(1.77);m.envMap=environment;m.envMapIntensity=.74
  }
  const grips=[],shape=new T.PlaneGeometry(.067,.042)
  for(const side of [-1,1]){
    const leaves=[0,1,2].map(i=>strip(side,i,paper))
    book.add(leaves[0])
    for(let j=1;j<3;j++){
      leaves[j-1].add(leaves[j]);leaves[j].position.x=side*span
    }
    const glove=side===1?hand.clone():hand
    glove.scale.set(-side*.01,.01,.01)
    const sleeve=fieldArm(cloth,side)
    const edge=new T.Group(),press=new T.Mesh(shape,shadow)
    press.position.set(-side*.021,.025,.00055)
    press.rotation.z=-side*.69;press.renderOrder=2
    edge.add(glove,press);leaves[2].add(edge)
    scene.add(sleeve.group)
    grips.push({side,glove,sleeve,edge,leaves,angles:[0,0,0]})
  }
  function pose(s,aspect,plans){
    const p=s.mapProgress,t=s.time
    posePaper(book,p,t,aspect,plans,(s.move||0)*sin(s.bob||0))
    for(const {side,glove,sleeve,edge,leaves,angles} of grips){
      foldAngles(angles,p,side,t)
      for(let j=0;j<3;j++)leaves[j].rotation.y=-side*(angles[j]-(j?angles[j-1]:0))
      const adjust=smooth(side<0?.51:.406,side<0?.94:.86,p)
      const shift=sin(PI*adjust)
      edge.position.set(side*span,gripHeight(side,p,t),0)
      edge.rotation.z=-side*(.105+.07*side+.04*shift+.016*sin(t+side))
      const flex=.65*shift+.052*(1+sin(t*1.63+1.6*side))
      for(const m of glove.children)m.morphTargetInfluences[0]=flex
      sleevePose(glove,sleeve,side)
    }
  }
  return {pose,grips}
}
