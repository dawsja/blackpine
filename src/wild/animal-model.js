import * as T from 'three'
import {weights,newPose,poseAnimal} from './animal-motion.js'
import {rng} from './land.js'

const {max,min,sqrt,cos,sin}=Math
const vec=()=>new T.Vector3()
function attribute(data,n,normalized=false){return new T.BufferAttribute(data,n,normalized)}

// A single indexed skin per animal. Guard hairs are appended only to the
// near LOD, so they need neither an extra material nor per-frame grooming.
function read(view,state,deer,far){
  let k=state.offset
  const count=view.getUint32(k,true),length=view.getUint32(k+4,true)
  k+=8
  const hairs=far?0:deer?46700:31100
  const vertices=count+hairs*3
  const p=new Float32Array(vertices*3),n=new Int8Array(vertices*3),col=new Uint8Array(vertices*3)
  const rig=new Float32Array(vertices*4)
  for(let i=0;i<count;i++){
    for(let j=0;j<3;j++){
      p[i*3+j]=view.getInt16(k+j*2,true)/18000
      n[i*3+j]=view.getInt8(k+6+j)
      col[i*3+j]=view.getUint8(k+9+j)
    }
    weights(deer,p[i*3],p[i*3+1],p[i*3+2],view.getUint8(k+12),rig,i*4)
    k+=18
  }
  const idx=far?new Uint16Array(length):new Uint32Array(length+hairs*3)
  idx.set(new Uint16Array(view.buffer,k,length))
  if(hairs){
    const random=rng(9231),offset=state.offset+8
    const area=new Float32Array(length/3)
    const a=vec(),b=vec(),c=vec(),d=vec(),side=vec()
    let total=0
    for(let i=0;i<length;i+=3){
      if(view.getUint8(offset+idx[i]*18+16)){
        a.fromArray(p,idx[i]*3)
        b.fromArray(p,idx[i+1]*3).sub(a)
        c.fromArray(p,idx[i+2]*3).sub(a)
        total+=b.cross(c).length()
      }
      area[i/3]=total
    }
    let t=0
    for(let i=0;i<hairs;i++){
      const target=(i+random())*total/hairs
      while(t+1<area.length&&area[t]<=target)t++
      const A=idx[t*3],B=idx[t*3+1],C=idx[t*3+2],l=sqrt(random()),r=l*random()
      a.fromArray(p,A*3).multiplyScalar(1-l).addScaledVector(b.fromArray(p,B*3),l-r).addScaledVector(c.fromArray(p,C*3),r)
      b.fromArray(n,A*3).normalize()
      const u=offset+A*18
      d.set(view.getInt8(u+13),view.getInt8(u+14),view.getInt8(u+15)).normalize()
      d.addScaledVector(b,-d.dot(b)).normalize()
      side.crossVectors(d,b).normalize()
      d.addScaledVector(side,(random()-.5)*.61).addScaledVector(b,.32+.39*random()).normalize()
      const size=view.getUint8(u+16)*(.58+.88*random())/7000
      a.addScaledVector(b,-size*.072)
      const value=1+(random()-.5)*view.getUint8(u+17)/144
      side.multiplyScalar(min(size*.13,deer?.00103:.00058))
      for(let j=0;j<3;j++){
        const v=count+3*i+j
        c.copy(a).addScaledVector(side,j===0?1:j===1?-1:0)
        if(j===2)c.addScaledVector(d,size)
        c.toArray(p,3*v)
        for(let q=0;q<3;q++){
          n[3*v+q]=n[3*A+q];rig[4*v+q]=rig[4*A+q]
          col[3*v+q]=min(255,col[3*A+q]*value*(j===2?1.28:.91))
        }
        rig[4*v+3]=6
        idx[length+3*i+j]=v
      }
    }
  }
  state.offset=k+2*length
  const g=new T.BufferGeometry()
  g.setAttribute('position',attribute(p,3))
  g.setAttribute('normal',attribute(n,3,true))
  g.setAttribute('color',attribute(col,3,true))
  g.setAttribute('bind',attribute(rig,4))
  g.setIndex(attribute(idx,1))
  g.userData={count,length}
  // Share the same attributes when drawing only the undercoat.
  const mid=new T.BufferGeometry()
  mid.attributes=g.attributes;mid.index=g.index;mid.userData=g.userData;mid.setDrawRange(0,length)
  return {near:g,mid}
}
export async function readAnimals(bytes){
  const buf=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const v=new DataView(buf),state={offset:0}
  return [true,false].map(deer=>({...read(v,state,deer,false),far:read(v,state,deer,true).near}))
}

function material(a,pose){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.91,side:T.DoubleSide})
  const wound=new T.Vector4(0,0,0,0)
  m.userData.wound=wound
  m.onBeforeCompile=s=>{
    s.uniforms.joints={value:pose.joints}
    s.uniforms.wound={value:wound}
    const vary='varying vec3 rest; varying float part;\n'
    s.vertexShader=vary+'attribute vec4 bind; uniform mat4 joints[22];\n'+s.vertexShader
      .replace('#include <beginnormal_vertex>',`
        mat4 m=joints[int(bind.x)]*(1.-bind.z)+joints[int(bind.y)]*bind.z;
        vec3 objectNormal=mat3(m)*normal;
        rest=position;part=bind.w;`)
      .replace('#include <begin_vertex>','vec3 transformed=(m*vec4(position,1.)).xyz;')
    s.fragmentShader=vary+'uniform vec4 wound;\n'+s.fragmentShader
      .replace('#include <normal_fragment_begin>',T.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', 'if(part!=6.)normal *= faceDirection;'))
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 seed=fract(rest*vec3(312.12,437.74,287.63));
        seed+=dot(seed,seed.yzx+34.23);
        float grain=fract((seed.x+seed.y)*seed.z);
        diffuseColor.rgb*=diffuseColor.rgb*(.76+.52*grain);
        if(wound.w>0.) {
          vec3 h=(rest-wound.xyz)/wound.w;
          float fleck=sin(11.*h.x+7.*h.y)*cos(15.*h.y-5.*h.z)+.75*sin(23.*h.z+16.*h.x);
          float r=length(h*vec3(1.14,.95,1.08))+.124*fleck+.36*grain;
          float stain=1.-smoothstep(.39,1.19,r);
          float drip=length(vec3(h.x+.075*sin(8.*h.y),max(0.,abs(h.y+.72)-.64),h.z)*vec3(4.,1.7,2.2));
          stain=max(stain,.66*(1.-smoothstep(.22,.81,drip+.19*fleck+.31*grain)));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.003,.001)*(.36+grain+.21*fleck),stain);
        }`)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        if(part==4.)roughnessFactor=.12;
        if(part==5.)roughnessFactor=.42;`)
      .replace('#include <opaque_fragment>',`
        float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        if(part==4.)outgoingLight+=vec3(.11,.15,.19)*pow(max(0.,reflect(-normalize(vViewPosition),normal).y),3.);
        else outgoingLight+=.23*edge*diffuseColor.rgb;
        #include <opaque_fragment>`)
  }
  return m
}

// The same posed skin is used for hit tests. Only test indexed triangles
// after a broad phase and ignore hairs and the non-vital antlers.
const ray=new T.Ray(),local=new T.Ray(),inv=new T.Matrix4()
const A=vec(),B=vec(),C=vec(),u=vec(),v=vec(),point=vec(),bary=vec()
let scratch=new Float32Array(0)
export function traceSkin(a,g,pose,origin,axis,best){
  const {position:p,bind}=g.attributes,t=g.index.array
  const {count,length}=g.userData
  if(scratch.length<count*3)scratch=new Float32Array(count*3)
  ray.origin.copy(origin);ray.direction.copy(axis)
  local.copy(ray).applyMatrix4(inv.copy(pose.world).invert())
  for(let i=0;i<count;i++){
    u.fromBufferAttribute(p,i)
    v.copy(u).applyMatrix4(pose.joints[bind.getX(i)])
    u.applyMatrix4(pose.joints[bind.getY(i)])
    v.lerp(u,bind.getZ(i)).toArray(scratch,i*3)
  }
  let hit=null
  for(let i=0;i<length;i+=3){
    const ai=t[i],bi=t[i+1],ci=t[i+2]
    if(bind.getW(ai)===8)continue
    A.fromArray(scratch,ai*3);B.fromArray(scratch,bi*3);C.fromArray(scratch,ci*3)
    if(!local.intersectTriangle(A,B,C,false,point))continue
    const distance=point.distanceTo(local.origin)
    if(distance>=best)continue
    best=distance
    const normal=T.Triangle.getNormal(A,B,C,vec()).transformDirection(pose.world)
    if(normal.dot(ray.direction)>0)normal.negate()
    T.Triangle.getBarycoord(point,A,B,C,bary)
    const rest=vec().fromBufferAttribute(p,ai).multiplyScalar(bary.x)
      .addScaledVector(u.fromBufferAttribute(p,bi),bary.y).addScaledVector(v.fromBufferAttribute(p,ci),bary.z)
    const head=a.deer?rest.y>1.125&&rest.y<1.354&&rest.x<-.632:rest.y>.16&&rest.y<.266&&rest.x<-.1
    const {x,y,z}=point.applyMatrix4(pose.world)
    hit={object:a,x,y,z,surface:'flesh',normal,direction:ray.direction.clone(),rest,head,distance}
  }
  return hit
}

function contactMaterial(){
  return new T.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-1,
    vertexShader:'varying vec2 xy;void main(){xy=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 xy;void main(){gl_FragColor=vec4(.012,.008,.003,.51*pow(max(0.,1.-dot(xy,xy)),2.));}'})
}
export function animalView(scene,land,actors,models){
  const group=new T.Group(),views=new Map(),shade=contactMaterial(),plane=new T.PlaneGeometry(2,2)
  group.name='Valley wildlife';scene.add(group)
  const frustum=new T.Frustum(),vp=new T.Matrix4(),sphere=new T.Sphere(),temp=newPose()
  function make(a,model){
    const pose=newPose(),m=material(a,pose),mesh=new T.Mesh(model.far,m)
    mesh.name=a.deer?'White-tailed deer':'Eastern cottontail'
    mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.matrixAutoUpdate=false
    const contact=new T.Mesh(plane,shade)
    contact.rotation.x=-Math.PI/2
    const root=new T.Group()
    root.matrixAutoUpdate=false;root.add(mesh,contact);group.add(root)
    const view={root,mesh,pose,contact,at:-1}
    views.set(a,view)
    return view
  }
  function update(s,camera,quality){
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const pos=camera.position,zoom=max(1,66/camera.fov)
    for(const a of actors){
      let v=views.get(a)
      const d2=((pos.x-a.x)**2+(pos.z-a.z)**2+(pos.y-a.y)**2)/(zoom*zoom)
      const radius=a.deer?1.44:.425
      sphere.center.set(a.x,a.y+radius*.5,a.z);sphere.radius=radius
      if(a.taken||d2>(a.deer?169**2:96**2)||!frustum.intersectsSphere(sphere)){
        if(v)v.root.visible=false
        continue
      }
      const model=models[a.deer?0:1]
      v??=make(a,model)
      const {root,mesh,contact,pose}=v
      const range=(a.deer?1:.6)*(quality==='fast'?.69:1)
      mesh.geometry=d2<(range*13)**2?model.near:d2<(range*49)**2?model.mid:model.far
      if(root.visible&&d2>50**2&&s.time>=v.at&&s.time-v.at<1/30)continue
      v.at=s.time;root.visible=true
      poseAnimal(a,land,s.time,pose)
      root.matrix.copy(pose.world);root.matrixWorldNeedsUpdate=true
      const {wound}=mesh.material.userData
      if(a.wound)wound.set(...a.wound)
      else wound.w=0
      contact.position.set(0,a.y-root.matrix.elements[13]+.018,0)
      contact.scale.set(a.deer?.96:.292,a.deer?.411:.152,1)
    }
  }
  function trace(a,origin,axis,limit,t){
    const g=models[a.deer?0:1].near
    return traceSkin(a,g,poseAnimal(a,land,t,temp),origin,axis,limit)
  }
  return {update,trace,group}
}

