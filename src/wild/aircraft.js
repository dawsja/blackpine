import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {steeringRig} from './steering.js'
import {airframeMaterials,batch} from './aircraft-surface.js'
import {buildCabin,pane} from './aircraft-cabin.js'
const {sin,cos,PI}=Math
const olive=0x525642,deep=0x272a25,black=0x171a18,alu=0x908f85

function assembly(m){
  const {add,tube,box,marker,surface,finish}=batch(m)
  function shell(sections,c,mat='paint'){
    // The last figure squares a section off, to meet the slab sided cabin.
    surface(sections.map(([x,y,z,w,h,k=1])=>Array.from({length:33},(_,i)=>{
      const a=i*PI/16,at=v=>Math.sign(v)*Math.abs(v)**k
      return [x,y+h*at(cos(a)),z+w*at(sin(a))]
    })),c,mat)
  }
  shell([[-10.54,.038,.184,.01,.01],[-10.31,.058,.184,.13,.176],[-5.16,-.077,.186,.398,.37],[-3.9,-.29,.19,.7,.61,.83],[-3.1,-.52,.195,1.02,.94,.6],[-2.42,-.69,.195,1.27,1.26,.3],[-2.415,-.69,.195,1.215,1.2,.3]],olive)
  shell([[2.375,-.69,.195,1.215,1.2,.3],[2.38,-.69,.195,1.27,1.26,.3],[2.5,-.685,.195,1.235,1.2,.44],[2.9,-.7,.195,1.215,1.16,.52],[3.477,-.75,.195,1.148,1.08,.74],[4.271,-.92,.195,.939,.78],[4.746,-1,.195,.642,.515],[4.902,-.97,.195,.031,.029]],olive)
  shell([[2.631,-.242,.195,1.25,.785,.47],[2.9,-.25,.195,1.24,.78,.53],[3.469,-.274,.195,1.19,.75,.76],[4.193,-.402,.195,.958,.575],[4.749,-.728,.195,.648,.2]],0x334753,'glass')
  for(const s of [-1,1]){
    const z=.195+s*.68
    shell([[2.267,.481,z,.042,.094],[1.416,.818,z,.358,.359],[.644,.855,z,.439,.434],[-1.351,.808,z,.452,.41],[-2.712,.778,z,.27,.278]],deep)
    shell([[-2.709,.778,z,.26,.258],[-2.77,.778,z,.26,.258],[-2.794,.778,z,.218,.213]],alu,'steel')
    shell([[-2.779,.778,z,.222,.21],[-2.8,.778,z,.204,.198],[-2.8,.778,z,.009,.009]],black,'rubber')
    for(let j=0;j<14;j++)box([-.802+j*.076,.823,z+s*.426],[.044,.226,.028],black,.007)
    tube([[2.62,-.474,.195+s*1.18],[2.708,.108,.195+s*1.008],[3.11,.353,.195+s*.631],[3.35,.468,.195]],.045,olive)
    tube([[4.127,-.551,.195+s*.989],[3.896,.048,.195+s*.766],[3.562,.416,.195+s*.362],[3.352,.456,.195]],.042,olive)
    tube([[4.762,-.547,.195],[4.131,.195,.195],[3.42,.479,.195]],.039,deep)
    // Skin over the cabin wall, cut for the door and the windows, rolled
    // into the roof and the belly.
    const side=.195+s*1.215,out=s*.021
    const sheet=(x0,x1,y0,y1)=>box([(x0+x1)/2,(y0+y1)/2,side],[x1-x0,y1-y0,.035],olive)
    const {x:px,y:py,w:pw,h:ph}=pane
    for(const [x0,x1,holes] of s===1?[[-2.44,2.4,[-px,px]]]:[[-2.44,-.845,[]],[.845,2.4,[px]]]){
      sheet(x0,x1,-1.62,py-ph);sheet(x0,x1,py+ph,.26)
      let from=x0
      for(const x of holes){
        sheet(from,x-pw,py-ph,py+ph);from=x+pw
        for(const [cx,cy,w,h] of [[x,py-ph-.022,pw*2+.09,.045],[x,py+ph+.022,pw*2+.09,.045],[x-pw-.022,py,.045,ph*2],[x+pw+.022,py,.045,ph*2]])
          box([cx,cy,side+out],[w,h,.028],black,.008,'rubber')
        box([x,py-ph-.52,side+out*.9],[.79,.66,.016],deep,.006)
        box([x,py-ph-.52,side+out*1.15],[.76,.63,.016],olive,.006)
      }
      sheet(from,x1,py-ph,py+ph)
    }
    if(s===-1){sheet(-.845,.845,.19,.26);sheet(-.845,.845,-1.83,-1.7)}
    const roll=(points)=>surface(points.map(([y,z])=>[-2.44,-.6,1,2.4].map(x=>[x,y,.195+s*z])),olive)
    roll([[.25,1.23],[.36,1.215],[.46,1.13],[.52,.96],[.53,.7]])
    roll([[-1.61,1.23],[-1.73,1.215],[-1.83,1.14],[-1.89,.98],[-1.9,.8]])
    for(let j=0;j<27;j++)for(const y of [.21,-1.57]){
      const x=-2.36+j*.18
      if(s===-1&&Math.abs(x)<.9)continue
      tube([[x,y,side+out*.8],[x,y,side+out*1.05]],.009,deep,'paint',6)
    }
    tube([[1.712,-1.662,.19+s*.807],[1.819,-2.317,.195+s*1.552]],.072,deep)
    tube([[1.077,-1.679,.19+s*.748],[1.819,-2.317,.195+s*1.552]],.047,alu,'steel')
    const wheel=[1.819,-2.347,.195+s*1.548]
    add(new T.TorusGeometry(.219,.103,8,24),black,wheel,undefined,'rubber')
    tube([[1.819,-2.347,wheel[2]-.084],[1.819,-2.347,wheel[2]+.084]],.164,alu,'steel',16)
    box([-8.43,.094,.181+s*1.047],[.732,.094,2.062],olive,.028,'paint',[.047*s,.099*s,0])
    box([-8.359,.147,.181+s*2.063],[.64,.129,.121],s===1?0x77c394:0xe16449,.041,'lights')
  }
  box([-9.793,.886,.179],[.77,2.54,.195],olive,.076,'paint',[0,0,.387])
  box([-10.203,1.828,.179],[.747,.194,.212],0xd7ac59,.023,'paint',[0,0,.387])
  box([-9.121,-.397,.179],[.271,1.092,.114],deep,.033,'paint',[0,0,-.352])
  add(new T.TorusGeometry(.155,.078,8,20),black,[-9.291,-.914,.179],undefined,'rubber')
  tube([[-10.063,1.627,-.326],[-10.063,1.627,.412]],.106,deep,'steel')
  box([0,-1.8,.195],[4.9,.224,2.083],olive,.096)
  for(const s of [-1,1]){
    tube([[-2.41,-1.865,.195+s*.999],[2.33,-1.865,.195+s*.999]],.048,deep)
    for(let i=-3;i<=3;i++){
      const x=i*.664
      box([x,-1.914,.195+s*.773],[.623,.029,.341],deep,.014)
      box([x,-1.931,.195+s*.773],[.564,.019,.277],olive,.009)
      for(const d of [-1,1])tube([[x+d*.227,-1.92,.195+s*.852],[x+d*.227,-1.952,.195+s*.852]],.019,alu,'steel',6)
    }
  }
  tube([[-1.893,-1.864,.224],[-1.893,-2.114,.224]],.089,black,'rubber')
  tube([[-2.422,-1.762,.132],[-2.525,-2.145,.132]],.018,deep)
  box([.051,.5,.195],[4.751,.241,1.733],olive,.093)
  box([-1.715,-.66,-1.109],[1.55,2.06,.075],olive,.03)
  for(const y of [.4,-1.72])tube([[-2.42,y,-1.068],[1,y,-1.068]],.017,alu,'steel')
  box([-1.68,-.2,-1.142],[.9,.7,.03],black,.02,'rubber')
  box([-1.68,-.2,-1.153],[.82,.62,.02],0x33434a,.01,'glass')
  box([-1.02,-.72,-1.15],[.05,.2,.035],alu,.012,'steel')
  marker('47',[-1.68,-1.02,-1.149],.669,.364,[0,PI,0])
  marker('H  7 4 6',[0,-1.915,.191],1.86,.586,[PI*.5,0,0])
  tube([[0,.51,.195],[0,1.416,.195]],.163,deep,'steel',16)
  for(let i=0;i<5;i++)tube([[0,.56+i*.161,.195],[0,.642+i*.161,.195]],.344-i*.036,alu,'steel',16)
  const body=finish('Airframe • exterior')
  function rotor(span,n){
    for(let i=0;i<n;i++){
      const a=i*2*PI/n
      const at=(d,h=0)=>[cos(a)*d*span,h*span,-sin(a)*d*span]
      box(at(.566),[span*.852,span*.008,span*.053],deep,.006,'paint',[.083,a,0,'YXZ'])
      box(at(.979),[span*.024,span*.01,span*.054],0xd6aa39,0,'paint',[.083,a,0,'YXZ'])
      tube([at(0),at(.229)],span*.018,alu,'steel')
      tube([at(.024,-.055),at(.136)],span*.01,deep)
    }
    const part=finish('Rotor')
    // Thin translucent swept arcs break the strobe pattern at low frame rates.
    const arcs=[]
    const mRot=new T.Matrix4(),mTilt=new T.Matrix4().makeRotationX(-PI/2)
    for(let i=0;i<n;i++){
      const g=new T.RingGeometry(span*.174,span,56,1,0,.57)
      g.applyMatrix4(mRot.makeRotationY(i*2*PI/n).multiply(mTilt))
      arcs.push(g)
    }
    const merged=mergeGeometries(arcs)
    for(let i=0;i<arcs.length;i++)arcs[i].dispose()
    merged.computeBoundingSphere()
    const mat=new T.MeshBasicMaterial({color:0x272d29,transparent:true,opacity:.076,side:T.DoubleSide,depthWrite:false})
    const arc=new T.Mesh(merged,mat)
    arc.matrixAutoUpdate=false
    arc.updateMatrix()
    part.add(arc)
    for(const c of part.children){c.matrixAutoUpdate=false;c.updateMatrix()}
    return part
  }
  const main=rotor(7.53,4),tail=rotor(1.413,4)
  main.position.set(0,1.35,.195);tail.position.set(-10.063,1.627,-.328)
  tail.rotation.order='ZXY';tail.rotation.x=PI/2
  for(const c of body.children){c.matrixAutoUpdate=false;c.updateMatrix()}
  body.matrixAutoUpdate=false;body.updateMatrix()
  body.add(main,tail)
  return {body,main,tail}
}

// The pilot's own webbing and brake toggles, drawn close to the eye.
function harness(m){
  const {tube,box,surface,finish}=batch(m)
  for(const s of [-1,1]){
    // The load-bearing webbing passes inside the elbow, behind the
    // steering hand. Put all fittings on the same canted strip.
    const web=(y,edge=0,bias=0)=>[s*(.318+.295*y)+edge,y,-.269-.354*y+bias]
    for(const dz of [-.005,.005]){
      surface([-.258,.456].map(y=>[web(y,-.021,dz),web(y,.021,dz)]),0x50543d,'cloth')
    }
    for(const k of [-1,1]){
      tube([web(-.258,k*.021),web(.456,k*.021)],.0055,deep,'cloth')
      tube([web(-.258,k*.014,.005),web(.456,k*.014,.005)],.0016,0x968c6c,'cloth')
    }
    // Continue the load strap over the shoulder and into the pack behind
    // the eye. The player can look directly down while gliding.
    const points=[
      web(-.231),web(-.264),[s*.233,-.282,-.151],
      [s*.227,-.243,-.102],[s*.195,-.18,.002],[s*.19,-.166,.153],[s*.192,-.201,.293]
    ]
    const strap=new T.CatmullRomCurve3(points.map(q=>new T.Vector3(...q))).getPoints(24).map(q=>q.toArray())
    const ribbon=(thickness,width)=>strap.map(([x,y,z])=>[[x-width,y+thickness,z],[x+width,y+thickness,z]])
    surface(ribbon(.004,.026),0x4c5138,'cloth')
    surface(ribbon(-.004,.026),0x393d2b,'cloth')
    for(const q of [-1,1]){
      tube(points.map(([x,y,z])=>[x+q*.025,y,z]),.005,deep,'cloth')
      tube(points.map(([x,y,z])=>[x+q*.017,y+.005,z]),.0011,0x807e5e,'cloth',5)
    }
    box(web(-.251),[.066,.043,.038],alu,.005,'steel',[-.34,0,-s*.282])
    box(web(-.251,0,.016),[.043,.022,.014],deep,.004,'rubber',[-.34,0,-s*.282])
    for(const y of [-.207,.124,.286,.423]){
      box(web(y),[.058,.019,.031],y<.36?deep:alu,.003,y<.36?'cloth':'steel',[-.34,0,-s*.282])
    }
    for(let i=0;i<3;i++){
      const z=-.36+i*.242
      tube([web(.231),[s*.45,.535,z]],.013,deep,'cloth')
      tube([[s*.428,.485,z],[s*.45,.54,z],[s*.467,.485,z],[s*.428,.485,z]],.005,alu,'steel')
    }
  }
  return steeringRig(m,finish('Parachute • risers'))
}

// One canopy, cut once. Every jumper hangs below a copy that shares its
// geometry and materials.
const rest=-.24
function canopies(m){
  const {tube,surface,finish}=batch(m)
  // Inflate a nine-cell curved ram-air wing from the suspension points.
  const p=(u,v,d)=>[3.72*sin(u*1.21),4.972+2.313*(cos(u*1.21)-1)+d+.293*sin(v*PI)-.078*v,-1.925+3.04*v+u*u*.417]
  for(let i=0;i<9;i++){
    const a=i/4.5-1
    const layer=(side)=>Array.from({length:13},(_,k)=>Array.from({length:9},(_,j)=>{
      const v=k/12,u=a+j/36,d=.106*sin(j*PI/8)**.61
      const crease=.021*sin(6*v*PI+j*.12)+.016*cos(14*v*PI+u*28)*sin(j*PI/4)
      // Open mouths at the nose, deepest a quarter back, sewn shut at the tail.
      const deep=(1-v)**.75*(.3+.62*v**.6)+.014
      return p(u,v,side===1?deep+d*(1-.9*v**5):-d*(1-.75*v**6)+crease)
    }))
    const lo=layer(0),hi=layer(1)
    const c=i===1||i===7?0xb55f2d:i===0||i===8?0x37382b:0x999476
    surface(lo,c,'cloth')
    surface(hi,c,'cloth')
    surface([hi.at(-1),lo.at(-1)],deep,'cloth')
    for(const j of i===8?[0,8]:[0]){
      surface([hi.map(x=>x[j]),lo.map(x=>x[j])],deep,'cloth')
      tube(lo.map(x=>x[j]),.015,deep,'cloth')
    }
    tube(lo[0],.022,deep,'cloth')
    tube(lo.at(-1),.018,deep,'cloth')
  }
  const ties=[],dyes=[]
  for(const s of [-1,1])for(let j=0;j<3;j++)for(let i=0;i<5;i++){
    const at=p(s*(i+.5)/4.5,.05+.445*j,-.01)
    const bridle=[s*.446,.514,-.36+j*.242]
    dyes.push(i===0?0xc47a49:0x5a574d)
    ties.push([new T.Vector3(...bridle),new T.Vector3(...at)])
    tube([at,[at[0]+s*.038,at[1]+.112,at[2]]],.016,black,'cloth')
  }
  const cloth=finish('Parachute • wing')
  // Transmitted skylight through the single skin; wrapped seams where two
  // cells meet are visibly darker than the curved, inflated panel centres.
  for(const mesh of cloth.children){
    const {color:c,position:p}=mesh.geometry.attributes
    for(let i=0;i<p.count;i++){
      const u=Math.asin(T.MathUtils.clamp(p.getX(i)/3.72,-1,1))/1.21
      const arc=Math.abs(sin((u+1)*PI*4.5))
      const fade=.64+.94*Math.pow(arc,.45)+.11*cos(p.getZ(i)*18+u*27)
      c.setXYZ(i,c.getX(i)*fade,c.getY(i)*fade,c.getZ(i)*fade)
    }
  }
  // Steering lines gather at a ring on the rear riser. Only teammates need
  // them in the scene, the pilot's own are part of the close-up rig.
  const own=ties.length,ring=s=>new T.Vector3(s*.392,.33,.043)
  for(const s of [-1,1])for(const u of [.3,.55,.78,.96]){
    ties.push([ring(s),new T.Vector3(...p(s*u,1,-.01))]);dyes.push(0xb9a26a)
  }
  for(const s of [-1,1]){ties.push([null,ring(s)]);dyes.push(0xd8bd7c)}
  for(const s of [-1,1]){ties.push([null,null]);dyes.push(0xf1a231)}
  const line=new T.CylinderGeometry(.0032,.0032,1,6),thread=new T.MeshLambertMaterial()
  let webbing
  function risers(){
    const b=batch(m)
    for(const s of [-1,1]){
      const root=[s*.165,0,.085],link=j=>[s*.446,.514-rest,-.36+j*.242]
      for(let j=0;j<3;j++){
        const end=link(j),at=t=>root.map((v,i)=>v+(end[i]-v)*t),w=j===1?.012:.019
        // A flat strap that turns from across the shoulder to along the lines.
        const strip=[0,.2,.45,.75,.96].map(t=>{
          const [x,y,z]=at(t),a=Math.min(1,t*2.2)*PI*.5
          return [-1,1].map(k=>[x+k*w*cos(a),y,z+k*w*sin(a)])
        })
        b.surface(strip,0x50543d,'cloth')
        for(const k of [0,1])b.tube(strip.map(row=>row[k]),.0032,deep,'cloth',5)
        b.box([end[0],end[1]-.014,end[2]],[.013,.034,.041],alu,.004,'steel')
      }
      // Three-ring release at the shoulder and the guide of the brake line.
      for(const [t,r] of [[.03,.021],[.075,.015],[.11,.01]]){
        const end=link(0)
        b.add(new T.TorusGeometry(r,.0035,6,16),alu,root.map((v,i)=>v+(end[i]-v)*t+(i===2?-.012:0)),[-.5,0,0],'steel')
      }
      const [x,y,z]=ring(s).toArray()
      b.add(new T.TorusGeometry(.012,.0035,6,16),alu,[x,y-rest,z],[1.3,0,0],'steel')
    }
    return b.finish('Parachute • webbing')
  }
  const up=new T.Vector3(0,1,0),axis=new T.Vector3(),low=new T.Vector3(),tmp=new T.Object3D()
  const {smoothstep}=T.MathUtils
  return function create(outside=false){
    const group=new T.Group(),wing=cloth.clone(),count=outside?ties.length:own
    const cable=new T.InstancedMesh(line,thread,count),color=new T.Color()
    dyes.slice(0,count).forEach((c,i)=>cable.setColorAt(i,color.set(c)))
    cable.instanceMatrix.setUsage(T.DynamicDrawUsage)
    cable.name='Parachute • lines'
    cable.frustumCulled=outside
    cable.boundingSphere=new T.Sphere(new T.Vector3(0,2.5,-.2),4.9)
    group.add(wing,cable)
    group.visible=false
    // Where the hands close on the brake toggles, in the frame of the group.
    const grips=[new T.Vector3(),new T.Vector3()]
    const straps=outside?(webbing??=risers()).clone():null
    if(straps){straps.position.y=rest;group.add(straps)}
    function span(i,a,b,wide=1){
      axis.subVectors(b,a)
      tmp.position.lerpVectors(a,b,.5)
      tmp.scale.set(wide,axis.length(),wide)
      tmp.quaternion.setFromUnitVectors(up,axis.normalize())
      tmp.updateMatrix()
      cable.setMatrixAt(i,tmp.matrix)
    }
    // Seen from outside the lines are further away than the pilot's own.
    const high=new T.Vector3(),hand=new T.Vector3(),stout=outside?1.7:1
    function tension(u,pull){
      const drop=-.54*(1-smoothstep(u,0,.61))
      wing.updateMatrix()
      if(straps)straps.scale.y=(.514+drop-rest)/(.514-rest)
      for(let i=0;i<count;i++){
        const [a,b]=ties[i]
        if(i<own+8){
          low.copy(a);low.y=i<own?low.y+drop:rest+(low.y-rest)*straps.scale.y
          span(i,low,high.copy(b).applyMatrix4(wing.matrix),stout)
          continue
        }
        const k=(i-own)%2,s=k?1:-1,d=pull[k]
        const top=ring(s);top.y=rest+(top.y-rest)*straps.scale.y
        hand.set(s*(.375+.03*d),top.y-.17-.34*d,-.02-.06*d)
        if(i<own+10)span(i,hand,top,stout)
        else{
          grips[k].copy(hand);grips[k].y-=.045
          span(i,high.copy(grips[k]).setY(hand.y-.105),hand,4.6)
        }
      }
      cable.instanceMatrix.needsUpdate=true
    }
    const pull=[0,0]
    function update(open,brakeL=0,brakeR=0,time=0){
      const show=open>.003
      if(!show&&!group.visible)return
      group.visible=show
      if(!show)return
      const u=Math.max(0,Math.min(1,open))
      const reach=.37+.63*Math.sin(u*PI*.5),billow=.19+.81*u*u*(3-2*u)
      wing.scale.set(billow,reach,.38+.62*u)
      wing.position.y=.51*(1-reach)
      wing.rotation.z=.018*sin(time*2.23)+.068*(brakeL-brakeR)
      wing.rotation.x=.018*cos(time*1.77)+.038*(brakeL+brakeR)
      pull[0]=brakeL;pull[1]=brakeR
      tension(u,pull)
    }
    return {group,update,grips}
  }
}

const sewn=new WeakMap()
// Another parachute, as the rest of the group sees it. The origin is the eye
// of its jumper and it flies towards -Z, like the chute in createAircraft.
export function createWing(scene){
  const m=airframeMaterials(scene)
  if(!sewn.has(m))sewn.set(m,canopies(m))
  const wing=sewn.get(m)(true)
  scene.add(wing.group)
  return wing
}

export async function createAircraft(scene){
  const m=airframeMaterials(scene)
  const {body,main,tail}=assembly(m)
  const cabin=buildCabin(m)
  cabin.traverse(o=>{o.matrixAutoUpdate=false;o.updateMatrix()})
  const helicopter=new T.Group()
  helicopter.add(body,cabin)
  const rig=harness(m)
  sewn.set(m,canopies(m))
  const {group:chute,update:fly}=sewn.get(m)()
  scene.add(helicopter,chute)
  function update(time,open,brakeL=0,brakeR=0){
    if(helicopter.visible){
      main.rotation.y=time*27.41
      tail.rotation.z=-time*109.63
    }
    fly(open,brakeL,brakeR,time)
  }
  return {helicopter,chute,rig,update,wingFor:()=>createWing(scene)}
}
