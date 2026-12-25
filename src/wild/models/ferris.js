import * as T from 'three'
import {masonry,finishId as m} from '../urban-batch.js'
import {red,iron,cream,sea,light,solid} from './quayside.js'

const {PI,cos,sin}=Math
const noop=()=>{}
const radius=12,count=16,ochre=0xc78a42
// Local wheel plane is XY. Both rim trusses turn on one axle while
// a single instanced batch keeps the suspended cars plumb.
export function ferris(scene,space,mat,k,x,y,z){
  const center=y+14.85
  k.place(x,z,3,y)
  for(const s of [-1,1]){
    for(const a of [-1,1]){
      const foot=[a*6.1,.59,3.12*s],head=[0,14.85,2.33*s]
      k.box(foot[0],-.08,foot[2],1.74,.81,1.52,0xafa898,1)
      solid(space,x-foot[2],y,z+foot[0],1.52,2.9,1.74,'metal')
      k.box(foot[0],.73,foot[2],1.43,.15,1.28,iron,m.rust)
      for(const b of [-1,1]){
        k.pipe([foot[0]+b*.43,.76,foot[2]],[b*.19,14.85,head[2]],.157,cream,8,.12,m.rust)
        for(const d of [-1,1])k.pipe([foot[0]+b*.61,.86,foot[2]+d*.44],[foot[0]+b*.61,.98,foot[2]+d*.44],.076,iron)
      }
      const edge=(i,b)=>[foot[0]*(1-i/15)+b*(.43-.24*i/15),.85+14*i/15,s*(3.12-.79*i/15)]
      for(let i=0;i<15;i++){
        const f=i%2?1:-1
        k.pipe(edge(i,f),edge(i+1,-f),.063,red,5)
        k.pipe(edge(i,-1),edge(i,1),.049,iron,5)
      }
    }
    k.pipe([-3.9,6.1,2.82*s],[3.9,6.1,2.82*s],.141,cream,8)
    k.pipe([0,14.85,s*1.97],[0,14.85,s*2.73],.614,red,16,.51,m.rust)
    k.pipe([0,14.85,s*2.7],[0,14.85,s*2.84],.39,ochre,12)
  }
  k.pipe([0,14.85,-2.53],[0,14.85,2.53],.42,iron,16)
  // Ribbed boarding platform with mechanical gates.
  k.box(0,0,0,8,.59,4.8,sea,6)
  k.box(0,.58,0,8.19,.12,4.96,cream,6)
  solid(space,x,y,z,4.8,1.7,8,'metal')
  for(const s of [-1,1]){
    for(let i=-8;i<=8;i++)if(Math.abs(i)>2)k.pipe([i*.48,.61,2.39*s],[i*.48,1.62,2.39*s],.038,iron,5)
    for(const a of [-1,1])k.pipe([1.44*a,1.62,2.39*s],[3.85*a,1.62,2.39*s],.055,red)
  }
  const wheel=masonry(),car=masonry()
  const point=(i,r,d)=>[r*cos(i*PI*2/count),r*sin(i*PI*2/count),d]
  for(const s of [-1,1]){
    const side=1.46*s
    wheel.pipe([0,0,side*.67],[0,0,side*1.17],1.36,red,24,1.05,m.rust)
    for(let i=0;i<count;i++){
      wheel.pipe(point(i,1,side),point(i,radius,side),.096,cream,6)
      wheel.pipe(point(i,1,side),point(i+1,radius-.84,side),.031,iron,4)
      wheel.pipe(point(i,1,side),point(i-1,radius-.84,side),.031,iron,4)
      wheel.pipe(point(i,3.04,side),point(i+1,3.04,side),.076,ochre)
      wheel.pipe(point(i,7.6,side),point(i+1,7.6,side),.067,red)
      if(s>0)wheel.pipe(point(i,radius,side),point(i,radius,-side),.079,iron)
      for(let j=0;j<4;j++){
        const a=i+j*.25,b=a+.25,r=radius-.86
        for(const d of [r,radius])wheel.pipe(point(a,d,side),point(b,d,side),.102,d===r?red:cream,6)
        wheel.pipe(point(a,j%2?r:radius,side),point(b,j%2?radius:r,side),.059,ochre,5)
        wheel.pipe(point(a,radius,side),point(a,radius,side*1.09),.087,light,6,.06)
      }
    }
  }
  // Pressed metal tub with rounded corners, opposing seats and shoulder rails.
  const shell=(h,rx,rz,t,rx2,rz2,c)=>{
    const loop=(u,v)=>{
      const a=-u*PI*2,b=cos(a),d=sin(a),rounded=f=>Math.sign(f)*Math.abs(f)**.57
      return [rounded(b)*(rx+v*(rx2-rx)),h+v*(t-h),rounded(d)*(rz+v*(rz2-rz)),.63+v*.37]
    }
    for(const flip of [false,true])car.grid(16,1,m.rust,c,loop,flip)
  }
  shell(-2.23,.65,.81,-1.63,.91,1.08,red)
  shell(-1.65,.93,1.1,-1.56,.92,1.11,ochre)
  shell(-.53,1.03,1.16,-.22,.51,.71,sea)
  shell(-.59,1.04,1.16,-.51,1.03,1.16,cream)
  car.box(0,-2.27,0,1.39,.12,1.65,iron,m.pine)
  car.box(0,-.26,0,1.06,.057,1.47,sea,6)
  for(const s of [-1,1]){
    car.box(.56*s,-1.88,0,.446,.14,1.82,0xb68452,m.pine)
    car.box(.75*s,-1.82,0,.09,.51,1.87,cream,m.pine)
    car.pipe([-.84,-1.17,s],[.84,-1.17,s],.037,cream)
    for(const a of [-1,1]){
      car.pipe([0,0,1.06*s],[.81*a,-.52,s],.041,iron)
      car.pipe([.81*a,-.52,s],[.77*a,-1.73,s],.04,cream)
      car.pipe([.77*a,-1.61,s],[.77*a,-1.61,-s],.043,iron)
    }
  }
  const rim=wheel.finish(scene,mat,'North Sound wheel • riveted rim')
  const proto=car.finish(new T.Group(),mat,'Cab')
  const cars=new T.InstancedMesh(proto.geometry,mat,count)
  cars.name='Suspended gondolas';cars.castShadow=cars.receiveShadow=true
  cars.boundingSphere=new T.Sphere(new T.Vector3(),15)
  scene.add(cars)
  const translation=new T.Matrix4()
  for(const o of [rim,cars]){
    o.position.set(x,center,z);o.rotation.order='YXZ';o.rotation.y=-PI/2
    o.matrixAutoUpdate=false
    o.updateMatrix();o.updateMatrixWorld(true);o.updateMatrixWorld=noop
    o.userData.shotSurface='metal'
  }
  function update(time,visible=true){
    rim.visible=cars.visible=visible
    if(!visible)return
    rim.rotation.z=time*.053
    rim.updateMatrix()
    // Static settlement subtrees are frozen by the world loader.
    rim.matrixWorld.copy(rim.matrix)
    for(let i=0;i<count;i++){
      const a=i*2*PI/count+rim.rotation.z
      cars.setMatrixAt(i,translation.makeTranslation(radius*cos(a),radius*sin(a),0))
    }
    cars.instanceMatrix.needsUpdate=true
  }
  update(0)
  return update
}
