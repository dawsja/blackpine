import * as T from 'three'
import {masonry,finishId as mat} from './urban-batch.js'
import {log} from './models/timber.js'
import {floorAt} from './footing.js'

const {sin,cos,PI,exp,min,max,abs}=Math
const tau=2*PI

// Travel along local Z. Rough cambium, the heartwood and the tapered bark
// share the same cross section. Each end is chipped a little differently.
export function bolt(material){
  const k=masonry(),n=36
  const point=(u,v)=>{
    const a=tau*u,r=(.137-.014*v)*(1+.034*sin(3*a)+.042*cos(7*a-v)+.036*sin(17*a+v*2))
    return [r*cos(a)+.008*sin(v*5),r*sin(a),1.88*v-.94+.006*sin(11*a+v)+.003*cos(17*a),
      .87+.12*cos(7*a-v)+.06*sin(17*a+v*2),v,.04+.91*u]
  }
  k.grid(n,9,mat.bark,0xa68e79,point)
  for(const end of [0,1]){
    const rim=[],ring=[],s=end?1:-1
    for(let i=0;i<n;i++){
      const a=i*tau/n,[x,y,z]=point(i/n,end)
      const u=.5+.481*cos(a),v=.5+.481*sin(a)
      rim.push([x,y,z,u,v])
      const r=.883+.029*cos(i*9+end)
      ring.push([x*r,y*r,s*.94+.001*cos(9*a+end),u,v,.96+.05*sin(i*5)])
    }
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      k.face([rim[i],rim[j],ring[j],ring[i]],mat.bark,i%3?0x705037:0x8a663c,!end)
    }
    k.face(ring,mat.rings,0xffd399,!end)
    // Checks taper to hairlines at different depths.
    for(const i of [2,13,22,26]){
      const [x,y]=ring[i],d=i%2?.37:.76,h=s*.942
      k.face([[x,y,h],[x*.83+.003,y*.85,h],[x*d,y*d,h],[x*.82-.003,y*.81,h]],30,0x684634,end)
    }
  }
  // Snapped lateral shoots with ragged, exposed sapwood.
  for(let i=0;i<5;i++){
    const a=i*2.31,r=.157+.009*sin(i*7),z=-.773+i*.327
    log(k,[.093*cos(a),.093*sin(a),z],[r*cos(a),r*sin(a),z+.039],.026+.009*cos(i*4),18+i,false,false,10)
  }
  return k.finish(new T.Group(),material,'Windthrow · sawn pine',false)
}

function stump(material){
  const k=masonry()
  log(k,[0,-.26,0],[0,.335,0],.268,41,false,false,24)
  for(let i=0;i<9;i++){
    const a=i*tau/9,r=.52+.09*sin(i*9)
    k.pipe([.18*cos(a),.156,.18*sin(a)],[r*cos(a),-.12,r*sin(a)],.097,0x85694f,8,.029,mat.bark)
    const x=.245*sin(a),z=.245*cos(a)
    k.face([[x,.31,z],[x+.037,.317,z+.025],[x-.009,.354+.043*sin(i),z]],mat.pine,0xe5b980)
    for(let j=0;j<3;j++){
      const u=x*(1.6+.3*j),v=z*(1.6+.3*j)
      k.face([[u,.009,v],[u+.022,.022,v+.041],[u+.051,.009,v-.01]],mat.pine,0xfad198)
    }
  }
  return k.finish(new T.Group(),material,'Felled pine · stump')
}

// Shoulder-local origin for squad rigs. The head clears the inside log.
export function shoulderLogs(material){
  const group=new T.Group(),a=bolt(material),b=a.clone()
  for(const mesh of [a,b])mesh.matrixAutoUpdate=true
  a.position.set(0,.064,.018);a.rotation.set(-.065,0,.13)
  b.position.set(.225,.201,.176);b.rotation.set(-.098,-.03,2.37)
  group.add(a,b)
  return group
}

// Rest the load across the lip behind the two folding passenger seats.
// Their backrests and the handrail on the cab side stay accessible.
function truckLoad(material){
  const group=new T.Group()
  for(let j=0;j<2;j++){
    const k=masonry(),y=1.253+j*.197,z=1.866
    log(k,[-.794,y,z],[.782,y,z],.102,j+13,false,false,18)
    for(const x of [-.514,.514]){
      const loop=a=>[x,y+.107*cos(a),z+.107*sin(a)]
      for(let n=0;n<16;n++)k.pipe(loop(n*PI/8),loop((n+1)*PI/8),.016,0xb37039,4)
      if(!j)k.pipe([x,1.079,z],[x,y,z+.103],.022,0x595954,6)
      k.box(x,y-.023,z+.119,.057,.049,.013,0xb5ab9c,mat.rust)
    }
    k.finish(group,material,'Fjord · lashed timber',false)
  }
  return group
}

// Narrow ambient contact beneath each bolt supplements baked sun shadows.
function shade(){
  const data=new Uint8Array(32*96*4)
  for(let y=0;y<96;y++)for(let x=0;x<32;x++){
    const u=Math.abs(x-15.5)/16,v=Math.abs(y-47.5)/48
    const alpha=Math.max(0,1-u*u-v**10)
    data.set([255,255,255,Math.round(176*alpha**3)],(y*32+x)*4)
  }
  const map=new T.DataTexture(data,32,96)
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return new T.Mesh(new T.PlaneGeometry(.48,2.33).rotateX(-PI/2),
    new T.MeshBasicMaterial({color:0x231911,map,transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}))
}

// Static batches are rebuilt on a harvest edit or a 12 m cell crossing.
// The only moving instances are logs in flight, including a short bounce.
export function createTimberView(s,scene){
  const material=s.settlements?.mat??new T.MeshStandardMaterial({vertexColors:true,roughness:.87})
  const stick=bolt(material),root=stump(material),pose=new T.Object3D()
  const shoulder=new T.Group(),layers=[stick.clone(),stick.clone()]
  shoulder.name='Carried timber'
  for(const mesh of layers){mesh.matrixAutoUpdate=true;shoulder.add(mesh)}
  shoulder.visible=false
  scene.add(shoulder)
  ;(scene.userData.reflectHide??=[]).push(shoulder)
  ;(scene.userData.mirrorHide??=[]).push(shoulder)
  // A close camera-space pose keeps the cut faces in view, even at a wall.
  // Both logs use the world mesh, with independent weight transfer.
  const lifts=[0,0],toward=new T.Vector3(-.84,.278,.465).normalize(),axis=new T.Vector3(0,0,1)
  const tilt=new T.Quaternion().setFromUnitVectors(axis,toward)
  function carry(dt,camera){
    const show=s.phase==='ground'&&!s.down&&!s.ladder&&!s.swimming&&!s.packOpen&&!s.mapOpen&&!(s.mapProgress>.22)
    if(!s.logs&&!shoulder.visible)return
    shoulder.position.copy(camera.position)
    shoulder.quaternion.copy(camera.quaternion)
    const lens=Math.tan((camera.fov||69)*PI/360)/.687,aspect=min(1,(camera.aspect||1.78)/1.71)
    shoulder.scale.setScalar(.35)
    let visible=false
    for(let i=0;i<2;i++){
      const target=show&&i<s.logs?(s.stow??1):0,mesh=layers[i]
      const lift=lifts[i]+=(target-lifts[i])*(1-exp(-dt*(target?19:27)))
      mesh.visible=lift>.01
      if(!mesh.visible)continue
      visible=true
      const bob=(s.move||0)*.008*sin((s.bob||0)*2+i*.23)+.002*sin(s.time*2.1)
      mesh.scale.setScalar(.85*min(lens,1))
      mesh.position.set((i?.515:.34)*lens*aspect+.21*(1-lift)+bob,
        (i?-.112:-.261)*lens-.73*(1-lift)+bob*1.42,i?-.706:-.603)
      mesh.position.addScaledVector(toward,-.94*mesh.scale.z)
      mesh.quaternion.copy(tilt)
      mesh.rotateZ(i*1.8+bob*4)
    }
    shoulder.visible=visible
  }
  function instances(old,template,n){
    if(old&&old.instanceMatrix.count>=n)return old
    if(old){old.removeFromParent();old.dispose()}
    const batch=new T.InstancedMesh(template.geometry,template.material,max(32,n*2))
    batch.name=template.name
    batch.castShadow=batch.receiveShadow=!template.material.transparent
    batch.matrixAutoUpdate=false
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(batch)
    return batch
  }
  let branches,roots,shadow,shadows,lastX=Infinity,lastZ=Infinity,version=-1,coverVersion,truck,airborne=false
  const near=[],stumps=[]
  function flush(batch,count){
    batch.count=count;batch.visible=count>0
    if(!count)return
    batch.instanceMatrix.clearUpdateRanges()
    batch.instanceMatrix.addUpdateRange(0,count*16)
    batch.instanceMatrix.needsUpdate=true
    batch.computeBoundingSphere()
  }
  function update(dt,camera,logs,felled,revision){
    carry(dt,camera)
    for(const car of s.fleet?.cars??[]){
      if(car.kind!=='pickup'||!car.model?.root||!car.cargo)continue
      const model=car.model
      if(!model.root.visible)continue
      const count=car.cargo.stash.store.count('log')
      if(!count&&!model.timber)continue
      if(!model.timber){
        truck??=truckLoad(material)
        model.timber=truck.clone()
        model.root.add(model.timber)
        model.timber.updateWorldMatrix(true,true)
      }
      model.timber.visible=count>0
      model.timber.children[1].visible=count>1
    }
    const moved=abs(s.x-lastX)>12||abs(s.z-lastZ)>12||version!==revision||coverVersion!==s.forest.coverVersion
    if(moved){
      lastX=s.x;lastZ=s.z;version=revision;coverVersion=s.forest.coverVersion
      near.length=stumps.length=0
      for(const p of logs.values())if(abs(s.x-p.x)<72&&abs(s.z-p.z)<72)near.push(p)
      for(const p of felled)if(abs(s.x-p.x)<72&&abs(s.z-p.z)<72&&!s.forest.covered?.(p.x,p.y,p.z,p.r))stumps.push(p)
      if(stumps.length||roots){
        roots=instances(roots,root,stumps.length)
        stumps.forEach((t,i)=>{
          pose.position.set(t.x,t.y,t.z)
          pose.scale.set(t.r/.26,1,t.r/.26)
          pose.rotation.set(0,t.treeId*1.37,0)
          pose.updateMatrix();roots.setMatrixAt(i,pose.matrix)
        })
        flush(roots,stumps.length)
      }
    }
    if(!(moved||airborne)||(!near.length&&!branches))return
    branches=instances(branches,stick,near.length)
    shadows=instances(shadows,shadow??=shade(),near.length)
    airborne=false
    let count=0
    for(let i=0;i<near.length;i++){
      const p=near[i],{x,y,z,yaw}=p,launch=p.launch
      const h=(u,v=0)=>floorAt(s.land,x+u*sin(yaw)+v*cos(yaw),z+u*cos(yaw)-v*sin(yaw),y)
      const a=h(-.82),b=h(.82),base=h(0),rise=max(-.9,min(.9,b-a)),water=max(0,-base)
      const slope=water?0:-Math.atan2(rise,1.64)
      const size=1+.058*sin(p.id*7.91),length=1+.057*cos(p.id*9.31)
      const rest=max(base,min(base+.14,(a+b)*.5))
      pose.position.set(x,max(-.05,rest+.122*size),z)
      pose.rotation.set(slope,yaw,p.id*2.81,'YXZ')
      pose.scale.set(size,size,length)
      if(launch){
        const t=(s.time-launch.at)/launch.duration
        if(t>1.3||t<0)p.launch=null
        else{
          airborne=true
          const fall=1-min(1,t)
          pose.position.x+=(launch.x-x)*fall
          pose.position.z+=(launch.z-z)*fall
          pose.position.y+=t<1?(launch.y-pose.position.y)*fall+1.2*t*fall:.063*sin((t-1)*PI/.3)
          pose.rotation.x+=fall*launch.tilt
          pose.rotation.z+=fall*1.5
        }
      }
      pose.updateMatrix();branches.setMatrixAt(i,pose.matrix)
      if(!water&&pose.position.y<base+.24){
        pose.position.set(x,rest+.011,z)
        pose.rotation.set(slope,yaw,Math.atan2(h(0,.2)-h(0,-.2),.4),'YXZ')
        pose.updateMatrix();shadows.setMatrixAt(count++,pose.matrix)
      }
    }
    flush(branches,near.length)
    flush(shadows,count)
  }
  return {update}
}
