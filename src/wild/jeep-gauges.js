import * as T from 'three'
import {airframeMaterials,batch} from './aircraft-surface.js'
import {canvas} from './mesh.js'

const {PI,sin,cos}=Math
const black=0x191b19,steel=0x73756d,olive=0x595d46
const scales=[
  ['km/h',140,20,10,126],
  ['RPM ×1000',5,1,5,126],
  ['FUEL',4,2,2,84,['E','½','F']],
  ['°C',120,40,4,84,['40','80','120']],
  ['OIL',6,3,3,84],
  ['VOLT',16,4,4,84,['8','12','16']]
]
const sweep=id=>scales[id][4]*PI/180
const dialCell=i=>i<2?[512*i,0,512]:[1024+i%2*256,i>=4?256:0,256]

// The driver sees actual calibrated dial faces, not a screen-space overlay.
// Artwork, plates and small stencils share a single atlas across all vehicles.
function dial(ctx,i){
  const [label,limit,step,divisions,,override]=scales[i]
  const [x,y,w]=dialCell(i),c=ctx,d=sweep(i)
  const small=i>=2,ticks=(small?2:limit/step)*divisions
  c.save()
  c.translate(x+w/2,y+w/2);c.scale(w/512,w/512)
  const base=c.createRadialGradient(34,82,9,0,0,260)
  base.addColorStop(0,'#393c38');base.addColorStop(.78,'#1b1e1b');base.addColorStop(1,'#050807')
  c.fillStyle=base;c.fillRect(-256,-256,512,512)
  c.textAlign='center';c.textBaseline='middle'
  const text=(str,x,y,size,color='#f0edda')=>{
    c.font='bold '+size+'px Arial';c.fillStyle=color;c.fillText(str,x,y)
  }
  for(let j=0;j<=ticks;j++){
    const a=-d+2*d*j/ticks,major=j%divisions===0
    const warning=(i===1&&j/ticks>=.84)||(i===3&&j/ticks>=.875)||(i===2&&j===0)
    const color=warning?'#fc754f':'#f6edd6'
    c.save();c.rotate(a)
    c.fillStyle=color
    const size=major?small?15:8:small?6:4
    c.fillRect(-size/2,-235,size,major?small?45:31:14)
    c.restore()
    if(major){
      const r=small?138:167
      text(override?.[j/divisions]??j*step/divisions,r*sin(a),-r*cos(a),small?60:38,color)
    }
  }
  if(i===0){
    for(let j=0;j<=8;j++){
      const a=d*(2*j*16.09344/limit-1)
      text(j*10,109*sin(a),-109*cos(a),22,'#deab67')
    }
    text('MPH',0,36,20,'#deab67')
    c.fillStyle='#070908';c.fillRect(-96,124,192,42)
    text('KM',0,188,18)
  }
  text(label,0,small?100:80,small?60:i===1?29:36)
  const glass=c.createLinearGradient(0,-228,40,224)
  glass.addColorStop(0,'#a2cce122');glass.addColorStop(.44,'#a4c7d214')
  glass.addColorStop(.45,'#00000000');glass.addColorStop(1,'#ffffff07')
  c.fillStyle=glass;c.fillRect(-256,-256,512,512)
  c.restore()
}

export function jeepMaterials(scene){
  let c
  const atlas=canvas(2048,1024,ctx=>{
    c=ctx
    for(let i=0;i<6;i++)dial(ctx,i)
    c.save()
    c.font='bold 36px Arial';c.textAlign='center';c.textBaseline='middle'
    for(let j=0;j<=9;j++)for(let k=0;k<2;k++){
      const x=1540+k*48,y=50*j
      c.fillStyle=k?'#d9d6c6':'#212524';c.fillRect(x,y,40,48)
      c.fillStyle=k?'#222322':'#eeeada';c.fillText(String(j),x+20,y+26)
    }
    c.restore()
  })
  const labels=new T.MeshStandardMaterial({map:atlas,transparent:false,alphaTest:.38,
    side:T.DoubleSide,roughness:.79,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  const gauges=new T.MeshBasicMaterial({map:atlas})
  const glazing=new T.MeshStandardMaterial({
    color:0x83968d,metalness:.33,roughness:.19,transparent:true,opacity:.063,
    side:T.DoubleSide,depthWrite:false
  })
  glazing.forceSinglePass=true
  const materials={...airframeMaterials(scene).materials,labels,gauges,glazing}
  // Lift indirect light in the footwell and under the deep windscreen lip.
  for(const id of ['paint','cloth','rubber']){
    materials[id]=materials[id].clone()
    materials[id].envMapIntensity=1.36
    materials[id].color.setScalar(1.18)
  }
  const slots=new Map()
  function lettering(id,lines,bg,fg){
    if(slots.has(id))return slots.get(id)
    const i=slots.size,x=i%4*512,y=512+Math.floor(i/4)*128
    if(i>=16)throw Error('Jeep marking atlas full')
    c.save();c.translate(x,y)
    if(bg){
      c.fillStyle=bg;c.fillRect(1,1,510,126)
      c.strokeStyle=fg;c.lineWidth=2;c.strokeRect(8,8,496,112)
    }
    c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle'
    const step=(bg?95:120)/lines.length
    for(let n=0;n<lines.length;n++){
      c.font='bold '+Math.floor(step*.91)+'px Consolas, monospace'
      c.fillText(lines[n],256,64+(n-(lines.length-1)/2)*step,476)
    }
    c.restore()
    const uv=[(x+2)/2048,1-(y+126)/1024]
    slots.set(id,uv);atlas.needsUpdate=true
    return uv
  }
  return {materials,lettering}
}

// Nest the voltmeter under the speedometer, inside the wheel and above
// the left spoke. The oil gauge sits just outboard of it.
const pivots=[[-.39,.036,.082],[-.234,.022,.057],[-.525,.058,.035],[-.66,.068,.035],
  [-.561,-.029,.032],[-.484,-.059,.031]]
const sweeps=scales.map((_,i)=>sweep(i))
let pointerGeo,pointerMat
function needleBatch(){
  if(!pointerGeo){
    const shape=new T.Shape([[-.049,-.205],[.049,-.205],[.035,.36],[.015,.912],[-.015,.912],[-.035,.36]].map(p=>new T.Vector2(...p)))
    pointerGeo=new T.ShapeGeometry(shape)
    pointerMat=new T.MeshBasicMaterial({color:0xff6635})
  }
  const mesh=new T.InstancedMesh(pointerGeo,pointerMat,pivots.length)
  mesh.name='Gauges'
  mesh.castShadow=mesh.receiveShadow=false
  mesh.boundingSphere=new T.Sphere(new T.Vector3(-.45,.02,.035),.32)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  return mesh
}

// The last drum counts tenths of a kilometre. Each driver has a private
// set of UVs but all six drums select from the same painted digit strip.
function odometer(material){
  const geometry=new T.BufferGeometry(),position=[],indices=[]
  for(let j=0;j<6;j++){
    const x=(j-2.5)*31,v=j*4
    position.push(x-14,-17,0,x+14,-17,0,x+14,17,0,x-14,17,0)
    indices.push(v,v+1,v+2,v,v+2,v+3)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(48),2))
  const drums=new T.Mesh(geometry,material)
  drums.name='Odometer';drums.scale.setScalar(.082/256)
  drums.position.set(-.39,.036-146*.082/256,.0339)
  return drums
}

export function instruments(kit,civilian=false){
  const {box,add,tube,marker,finish}=batch(kit)
  const cluster=new T.Group()
  cluster.name='Instrument cluster'
  cluster.position.set(0,1.138,-.352);cluster.rotation.x=-.181
  box([0,-.054,-.051],[1.456,.394,.091],civilian?0x302b29:olive,.022)
  box([-.425,.003,-.001],[.581,.268,.022],civilian?0x49433e:0x282d25,.009)
  box([-.425,.003,.005],[.574,.257,.018],civilian?0x232423:0x42463a,.008)
  if(!civilian)box([0,.136,-.023],[1.5,.027,.083],0x414734,.012)
  for(const x of civilian?[-.7,-.154]:[-.7,-.154,.032,.634])for(const y of [-.106,.113]){
    tube([[x,y,.01],[x,y,.019]],.008,steel,'steel',12)
    box([x,y,.0195],[.01,.0014,.0006],black,0,'rubber',[0,0,x*5])
  }
  for(const [i,[x,y,r]] of pivots.entries()){
    const bezel=r+.006
    tube([[x,y,.01],[x,y,.033]],bezel,black,'rubber',40)
    for(const [z,radius,size,color] of [[.028,bezel,.0028,steel],[.034,r+.0018,.002,0x484b45]]){
      add(new T.TorusGeometry(radius,size,6,52),color,[x,y,z],[0,0,0],'steel')
    }
    const g=new T.CircleGeometry(r,56),uv=g.attributes.uv
    const [u,v,w]=dialCell(i)
    for(let j=0;j<uv.count;j++)uv.setXY(j,(u+uv.getX(j)*w)/2048,1-(v+(1-uv.getY(j))*w)/1024)
    add(g,0xffffff,[x,y,.0335],[0,0,0],'gauges',0)
    tube([[x,y,.034],[x,y,.038]],r*.108,black,'paint',16)
    tube([[x,y,.038],[x,y,.039]],r*.046,steel,'steel',12)
  }
  cluster.add(needleBatch())
  const shiftX=civilian?-.253:-.232,shiftY=civilian?-.06:-.077
  box([shiftX,shiftY,.018],[.146,.037,.012],black,.004)
  marker('R N 1 2 3 4',[shiftX,shiftY+.004,.0244],.139,.021)
  const shift=new T.Mesh(new T.BoxGeometry(.012,.0037,.001),new T.MeshBasicMaterial({color:0xff7e46}))
  shift.name='Gear';shift.position.set(shiftX,shiftY-.009,.025)
  cluster.add(shift,odometer(kit.materials.gauges))
  if(civilian){
    cluster.add(finish('Instrument panel'))
    return cluster
  }
  // Breaker panel, brass ignition switch, pull controls and data plates.
  box([-.05,.002,.002],[.148,.227,.017],0x2d322a,.006)
  for(let j=0;j<3;j++){
    const y=.073-j*.075
    marker(['LIGHTS','WIPER','START'][j],[-.05,y+.013,.0115],.086,.019)
    tube([[-.05,y-.017,.011],[-.05,y-.017,.026]],.019,j===2?0xb89a68:steel,'steel',18)
    tube([[-.05,y-.017,.027],[-.05,y-.017,.047]],.013,black,'rubber',16)
    box([-.05,y-.017,.046],[.038,.013,.012],black,.004,'rubber',[0,0,.68])
  }
  box([.426,0,-.001],[.476,.208,.018],black,.008)
  box([.426,0,.01],[.466,.199,.012],olive,.005)
  marker(['TYPE  4×4   •   UTILITY','SERIAL   BP  04-116'],[.427,.002,.0165],.227,.069,[],'#222524','#d5d5be')
  marker(['TRANSFER CASE','2H    4H    N    4L'],[.099,.056,.004],.126,.067,[],'#171b16')
  for(const x of [.258,.595]){
    tube([[x,-.109,.018],[x+.043,-.109,.018]],.007,steel,'steel')
    box([x,-.109,.01],[.024,.046,.016],olive,.003)
  }
  tube([[.193,-.14,.001],[.209,-.138,.072],[.332,-.138,.078],[.555,-.138,.078],[.654,-.138,.072],[.667,-.138,.001]],.012,0x353a2c)
  for(let i=0;i<7;i++)box([.099,-.014-i*.011,.002],[.1,.004,.005],black,.001)
  cluster.add(finish('Instrument panel'))
  return cluster
}

export function steeringWheel(kit){
  const {box,add,tube,finish}=batch(kit)
  // Parent owns the steering-column tilt. Local +Z points toward the driver.
  const base=new T.Group()
  base.name='Steering column'
  base.position.set(-.39,1.18,-.058);base.rotation.x=-.44
  add(new T.TorusGeometry(.195,.014,14,96),0x272a25,[0,0,0],[0,0,0],'rubber')
  add(new T.TorusGeometry(.185,.002,6,96),0x434338,[0,0,.009],[0,0,0],'rubber')
  for(const a of [-.16,PI+.16,-PI/2]){
    for(const side of [-1,1]){
      const p=r=>[cos(a)*r+sin(a)*.008*side,sin(a)*r-cos(a)*.008*side,r*.104-.021]
      tube([p(.025),p(.194)],.0058,0x484b41,'steel')
    }
    box([cos(a)*.174,sin(a)*.174,-.002],[.036,.034,.016],0x292b26,.006,'rubber',[0,0,a])
  }
  for(let i=0;i<50;i++){
    const a=PI*i/25
    add(new T.SphereGeometry(.0085,7,4),0x252821,[cos(a)*.191,sin(a)*.191,-.009],[0,0,0],'rubber')
  }
  for(const [z,r,h,c] of [[-.083,.035,.077,black],[-.01,.039,.022,steel],[.007,.035,.019,black],[.019,.028,.009,0x434538]]){
    tube([[0,0,z],[0,0,z+h]],r,c,'paint',32)
  }
  add(new T.TorusGeometry(.024,.0018,6,32),steel,[0,0,.028],[0,0,0],'steel')
  for(const s of [-1,1])box([0,s*.005,.0283],[.022,.0018,.001],0x848678,0,'steel')
  const wheel=finish('Steering wheel')
  base.add(wheel)
  return base
}

export function linkControls(root){
  const wheel=root.getObjectByName('Steering wheel')
  const cluster=root.getObjectByName('Instrument cluster')
  const oldDials=root.getObjectByName('Gauges')
  // Give each cloned vehicle its own pointer instanceMatrix buffer.
  const dials=needleBatch()
  oldDials.parent.add(dials)
  oldDials.removeFromParent()
  const shift=root.getObjectByName('Gear'),shiftX=shift.position.x
  const lever=root.getObjectByName('Selector')
  const drums=root.getObjectByName('Odometer')
  drums.geometry=drums.geometry.clone()
  const uv=drums.geometry.attributes.uv
  const mArr=dials.instanceMatrix.array
  let previous=0,metres=0,last=-1
  let pSpeed=NaN,pAngle=NaN,pRpm=NaN,pGear=NaN,pTemp=NaN
  let pFuel=NaN,pBattery=NaN,pHealth=NaN
  function setDial(i,v){
    const c=v<0?0:v>1?1:v
    const rz=(1-2*c)*sweeps[i],cs=cos(rz),sn=sin(rz)
    const pivot=pivots[i],r=pivot[2],o=i*16
    mArr[o]=cs*r;mArr[o+1]=sn*r;mArr[o+2]=0;mArr[o+3]=0
    mArr[o+4]=-sn*r;mArr[o+5]=cs*r;mArr[o+6]=0;mArr[o+7]=0
    mArr[o+8]=0;mArr[o+9]=0;mArr[o+10]=r;mArr[o+11]=0
    mArr[o+12]=pivot[0];mArr[o+13]=pivot[1];mArr[o+14]=.035;mArr[o+15]=1
  }
  function update(speed,angle,rpm,gear,distance,car){
    const cool=car?.coolant??46,fuel=car?.fuel??.72,battery=car?.battery??1,health=car?.health??1
    // The drivetrain can still report idle RPM after a failed start.
    // Cache the indicated RPM so a stall invalidates all three engine dials.
    if(car?.running===false)rpm=0
    if(angle!==pAngle){
      pAngle=angle
      wheel.rotation.z=angle
      wheel.updateMatrix()
    }
    if(gear!==pGear){
      pGear=gear
      shift.position.x=shiftX+(T.MathUtils.clamp(gear,-1,4)-1.5)*.0235
      shift.updateMatrix()
      lever.rotation.x=gear<0?-.68:gear===0?-.43:-.17
      lever.updateMatrix()
    }
    if(speed!==pSpeed||rpm!==pRpm||cool!==pTemp||fuel!==pFuel||battery!==pBattery||health!==pHealth){
      pSpeed=speed;pRpm=rpm;pTemp=cool
      pFuel=fuel;pBattery=battery;pHealth=health
      const running=rpm>0&&fuel>0&&battery>.02&&health>0
      // A damaged radiator loses cooling capacity. Keep the measured
      // temperature as the lower bound and the 120 °C stop as the upper.
      const cooling=T.MathUtils.clamp(health/.45,0,1)
      const temperature=1-(120-cool)/80*cooling*cooling
      const pressure=running?.31+Math.min(.44,rpm/8800)+.09*(1-temperature):0
      // The voltmeter starts at 8 V. A full battery rests at 12.6 V,
      // rising to 13.8 V as the alternator comes up to speed.
      const volts=8+battery*(4.6+(running?1.2*Math.min(1,rpm/1430):0))
      setDial(0,Math.abs(speed)*3.6/140)
      setDial(1,running?rpm/5000:0)
      setDial(2,fuel)
      setDial(3,temperature)
      setDial(4,pressure)
      setDial(5,(volts-8)/8)
      dials.instanceMatrix.needsUpdate=true
    }
    metres=car?.odometer??metres+Math.abs(distance-previous)
    previous=distance
    const reading=38619+Math.floor(metres/100)
    if(reading===last)return
    last=reading
    for(let i=0;i<6;i++){
      const d=Math.floor(reading/10**(5-i))%10
      const x=(1542+(i===5?48:0))/2048,y=1-(50*d+2)/1024
      const r=x+36/2048,b=y-44/1024
      uv.setXY(i*4,x,b);uv.setXY(i*4+1,r,b);uv.setXY(i*4+2,r,y);uv.setXY(i*4+3,x,y)
    }
    uv.needsUpdate=true
  }
  return {wheel,cluster,lever,update}
}
