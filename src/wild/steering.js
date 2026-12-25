import * as T from 'three'
import {batch} from './aircraft-surface.js'

// The two handles are in metres. Each pivot is at the centre of the
// cylindrical gap inside the fingers. The palm mesh uses centimetres.
export function steeringRig(materials,risers){
  const {tube,box,surface,finish,add}=batch(materials)
  const root=new T.Group()
  root.name='Suspension and controls'
  risers.traverse(o=>{o.matrixAutoUpdate=false;o.updateMatrix()})
  root.add(risers)
  const up=new T.Vector3(0,1,0),vector=new T.Vector3()
  const amber=0xf1a231,dark=0x954715,edge=0xffca61,alloy=0xaca99a
  const cordGeo=new T.CylinderGeometry(.0031,.0031,1,9)
  const cordMat=new T.MeshStandardMaterial({color:0xe9c282,roughness:.88})
  const controls=[],guides=[]
  for(const s of [-1,1]){
    const guide=new T.Vector3(s*.355,.167,-.344)
    box([s*.375,.167,-.335],[.069,.033,.019],0x373e2d,.004,'cloth',[0,0,-s*.15])
    add(new T.TorusGeometry(.013,.0037,9,24),alloy,guide.toArray(),[1.18,0,-s*.24],'steel')
    tube([guide.toArray(),[s*.415,.31,-.35],[s*.449,.527,-.358]],.0035,0xe3c68d,'cloth')
    guides.push({s,guide})
  }
  const guideGroup=finish('Riser guides')
  guideGroup.traverse(o=>{o.matrixAutoUpdate=false;o.updateMatrix()})
  root.add(guideGroup)
  for(const {s,guide} of guides){
    // A folded brake toggle with bound edges and a reinforced thumb end.
    // The return strap bows out past the curled fingers, leaving a real
    // opening instead of drawing a straight cord behind the hand.
    box([0,.003,0],[.033,.151,.037],amber,.009,'cloth')
    const curve=new T.CatmullRomCurve3([
      [0,.077,0],[0,.058,0],[0,-.052,0],[-s*.009,-.069,.002],
      [-s*.04,-.073,.003],[-s*.061,-.054,.003],[-s*.065,.008,0],
      [-s*.057,.053,0],[-s*.031,.073,0],[0,.079,0]
    ].map(p=>new T.Vector3(...p)))
    const path=curve.getSpacedPoints(48)
    for(let i=21;i<48;i++)path[i].z+=.007*Math.sin((i-21)*.24)*Math.sin((i-21)*.116)
    const strip=(z)=>path.map((p,i)=>{
      const v=vector.subVectors(path[Math.min(48,i+1)],path[Math.max(0,i-1)]).normalize()
      return [-1,1].map(k=>[p.x-k*.009*v.y,p.y+k*.009*v.x,p.z+z])
    })
    const back=strip(-.0035),front=strip(.0035)
    surface(back,dark,'cloth')
    surface(front,amber,'cloth')
    for(let i=0;i<=1;i++){
      surface(front.map((v,j)=>[v[i],back[j][i]]),dark,'cloth')
      tube(front.map(v=>v[i]),.00135,edge,'cloth',5)
      for(let k=12;k<47;k+=2){
        const stitch=[k,k+1].map(j=>new T.Vector3(...front[j][i]).lerp(new T.Vector3(...front[j][1-i]),.16).toArray())
        tube(stitch,.00062,dark,'cloth',4)
      }
    }
    box([0,.076,0],[.033,.036,.021],amber,.005,'cloth')
    for(const y of [.068,.073,.078])box([0,y,.0102],[.028,.002,.002],dark,.0006,'cloth')
    add(new T.TorusGeometry(.0065,.0024,8,20),alloy,[0,.088,.01],[0,0,0],'steel')
    const grip=finish(s<0?'Left brake toggle':'Right brake toggle')
    for(const c of grip.children){c.matrixAutoUpdate=false;c.updateMatrix()}
    const cord=new T.Mesh(cordGeo,cordMat)
    cord.name='Brake line'
    root.add(grip,cord)
    controls.push({s,grip,guide,cord,end:new T.Vector3()})
  }
  function attach(left,right){
    const axis=new T.Vector3(1,1,0).normalize()
    for(const c of controls){
      c.hand=c.s<0?left:right
      c.hand.scale.multiplyScalar(.01)
      c.hand.quaternion.setFromAxisAngle(axis,Math.PI)
      c.grip.add(c.hand)
    }
  }
  function update(state,aspect,fov){
    const {time=0,open=1,brakeL=0,brakeR=0}=state
    root.position.y=-.54*(1-T.MathUtils.smoothstep(open,0,.61))
    const span=aspect*Math.tan(fov*Math.PI/360)
    const reach=T.MathUtils.clamp(.31*span,.145,.298)
    for(const {s,grip,guide,cord,end} of controls){
      const flare=1-T.MathUtils.smoothstep(state.altitude??30,.48,2.75)
      const pull=Math.max(flare,s<0?brakeL:brakeR)
      const flutter=.005*Math.sin(time*3.34+s*1.23)
      grip.position.set(s*(reach-.027*pull+flutter),-.094-.117*pull+flutter,-.392+.053*pull+flutter)
      grip.rotation.set(.07+.16*pull, s*(.31+.092*pull),-s*(.142+.15*pull+flutter*4),'YXZ')
      end.set(0,.088,.01).applyQuaternion(grip.quaternion).add(grip.position)
      cord.position.lerpVectors(end,guide,.5)
      vector.subVectors(guide,end)
      cord.scale.y=vector.length()
      cord.quaternion.setFromUnitVectors(up,vector.normalize())
    }
  }
  return {root,attach,update,controls}
}
