import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {wear} from './textures/wear.js'
import {rng} from './land.js'

// Three backpacks as sewn objects: stuffed fabric volumes, sweeping webbing,
// coil zips, buckles and padded shoulder straps. Front faces +Z, the wearer's
// back is at -Z, and the base rests on y=0. Units are metres.
const {abs,sin,cos,max,min,PI,sign,hypot}=Math
const black=0x1b1c1b,buckle=0x232423

function sewing(){
  const parts={cloth:[],hard:[]},color=new T.Color()
  function push(kind,g,hex,shade){
    const p=g.attributes.position,n=p.count,c=new Float32Array(n*3)
    color.set(hex)
    for(let i=0;i<n;i++){
      const k=shade?shade(p.getX(i),p.getY(i),p.getZ(i)):1
      c[i*3]=color.r*k;c[i*3+1]=color.g*k;c[i*3+2]=color.b*k
    }
    g.setAttribute('color',new T.BufferAttribute(c,3))
    parts[kind].push(g.index?g.toNonIndexed():g)
  }
  // Shared corners must share a normal, or every seam would catch the light.
  function smooth(g){
    const p=g.attributes.position,sum=new Map(),key=i=>Math.round(p.getX(i)*4e4)+','+Math.round(p.getY(i)*4e4)+','+Math.round(p.getZ(i)*4e4)
    g.computeVertexNormals()
    const n=g.attributes.normal
    for(let i=0;i<p.count;i++){
      const k=key(i),v=sum.get(k)??[0,0,0]
      v[0]+=n.getX(i);v[1]+=n.getY(i);v[2]+=n.getZ(i);sum.set(k,v)
    }
    for(let i=0;i<p.count;i++){
      const [x,y,z]=sum.get(key(i)),l=hypot(x,y,z)||1
      n.setXYZ(i,x/l,y/l,z/l)
    }
    return g
  }
  // A stuffed bag. `round` near 2 is a ball, near 8 a crisp box.
  function bag(x,y,z,w,h,d,hex,{round=4.6,sag=.05,folds=.004,seed=1,taper=0,fine=9}={}){
    const g=new T.BoxGeometry(2,2,2,fine,Math.round(fine*1.3),max(4,Math.round(fine*.7)))
    const p=g.attributes.position,uv=g.attributes.uv,normal=g.attributes.normal
    for(let i=0;i<p.count;i++){
      const a=p.getX(i),b=p.getY(i),c=p.getZ(i)
      const face=abs(normal.getY(i))>.5?[a*w,c*d]:abs(normal.getX(i))>.5?[c*d,b*h]:[a*w,b*h]
      uv.setXY(i,face[0]*9,face[1]*9)
      const k=(abs(a)**round+abs(b)**round+abs(c)**round)**(-1/round)
      const u=a*k,v=b*k,t=c*k
      // Contents settle: wider and deeper low down, drawn in near the top.
      const load=1+sag*(.35-v)*(1-v*v*.4)-taper*max(0,v)
      const crease=folds*(sin(u*7+v*11+seed*3)+.7*sin(v*17-t*6+seed*7)+.5*sin(u*15-v*5+seed))*(1-abs(v)**6)
      p.setXYZ(i,x+(u*load+sign(u)*crease/w*.8)*w/2,y+h/2+v*h/2,z+(t*load+sign(t)*crease/d)*d/2)
    }
    smooth(g)
    push('cloth',g,hex,(px,py)=>.7+.3*min(1,max(0,(py-y)/h*2.4+.1)))
  }
  // Flat webbing along a path. `side` is the direction of its width.
  function web(points,width,hex,side=[1,0,0],thick=.0035,kind='cloth',steps=22){
    const curve=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)),false,'centripetal')
    const s=new T.Vector3(...side).normalize(),t=new T.Vector3(),n=new T.Vector3(),o=new T.Vector3(),w=new T.Vector3()
    const pos=[],uv=[],idx=[]
    const length=curve.getLength()
    for(let i=0;i<=steps;i++){
      curve.getPointAt(i/steps,o);curve.getTangentAt(i/steps,t)
      w.copy(s).addScaledVector(t,-s.dot(t)).normalize();n.crossVectors(t,w)
      const W=typeof width==='function'?width(i/steps):width,H=typeof thick==='function'?thick(i/steps):thick
      for(const [a,b] of [[-.5,.5],[.5,.5],[.5,-.5],[-.5,-.5]]){
        pos.push(o.x+w.x*a*W+n.x*b*H,o.y+w.y*a*W+n.y*b*H,o.z+w.z*a*W+n.z*b*H)
        uv.push(a*W*22,i/steps*length*22)
      }
      if(i)for(let j=0;j<4;j++){
        const p=(i-1)*4+j,q=(i-1)*4+(j+1)%4
        idx.push(p,p+4,q,q,p+4,q+4)
      }
    }
    const e=steps*4
    idx.push(0,1,2,0,2,3,e,e+2,e+1,e,e+3,e+2)
    let g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(idx);g=g.toNonIndexed();g.computeVertexNormals()
    push(kind,g,hex)
  }
  function hard(x,y,z,w,h,d,hex=buckle,rx=0,ry=0,rz=0){
    const g=new T.BoxGeometry(w,h,d)
    g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z)
    push('hard',g,hex)
  }
  function rod(a,b,r,hex,kind='hard',sides=10){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),g=new T.CylinderGeometry(r,r,from.distanceTo(to),sides,1)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),to.clone().sub(from).normalize()))
    g.translate(...from.add(to).multiplyScalar(.5).toArray())
    push(kind,g,hex)
  }
  // Side release buckle lying on the surface, facing +Z or sideways.
  function clip(x,y,z,facing=0,scale=1){
    const c=cos(facing),s=sin(facing)
    hard(x+s*.004,y,z+c*.004,.03*scale,.034*scale,.009,buckle,0,facing)
    hard(x+s*.009,y+.004*scale,z+c*.009,.018*scale,.014*scale,.005,0x343635,0,facing)
    for(const k of [-1,1])hard(x+s*.004+c*k*.016*scale,y-.003,z+c*.004-s*k*.016*scale,.005,.018*scale,.008,0x2c2e2d,0,facing)
  }
  // Coil zip with its tape and a corded pull.
  function zip(points,side,pull){
    web(points,.017,black,side,.003)
    web(points,.0055,0x3b3d3c,side,.0062,'hard',30)
    if(pull){
      const [x,y,z]=pull
      hard(x,y,z+.004,.009,.013,.006,0x8f8c84)
      rod([x,y-.004,z+.007],[x+.003,y-.042,z+.012],.0027,0x55574a,'cloth',6)
    }
  }
  function straps(w,top,bottom,z,hex,pad){
    for(const s of [-1,1]){
      const x=s*w*.27
      web([[x*.8,top-.012,z+.012],[x,top+.012,z-.034],[x*1.12,top-.09,z-.075],[x*1.24,(top+bottom)*.53,z-.072],[x*1.36,bottom+.14,z-.034],[x*1.42,bottom+.1,z-.016]],
        t=>pad*(1-.42*t),hex,[1,0,0],t=>.017*(1-.55*t))
      web([[x*1.42,bottom+.115,z-.02],[x*1.52,bottom+.06,z-.022],[x*1.5,bottom+.03,z+.01]],.022,black,[1,0,0])
      hard(x*1.42,bottom+.108,z-.022,.036,.026,.008)
      web([[x*1.1,top-.16,z-.083],[0,top-.165,z-.088],[-x*1.1,top-.16,z-.083]].slice(0,2),.018,black,[0,1,0])
    }
    hard(0,top-.165,z-.09,.032,.024,.008)
  }
  const handle=(y,z,w=.1)=>web([[-w/2,y-.006,z],[-w*.36,y+.026,z],[0,y+.034,z],[w*.36,y+.026,z],[w/2,y-.006,z]],.024,black,[0,0,1],.006)
  function finish(){
    return {cloth:mergeGeometries(parts.cloth),hard:mergeGeometries(parts.hard)}
  }
  return {bag,web,hard,rod,clip,zip,straps,handle,finish}
}

let sharedMats
function materials(){
  if(sharedMats)return sharedMats
  const {cloth,noise}=wear()
  const fabric=new T.MeshStandardMaterial({vertexColors:true,roughness:.93,bumpMap:cloth,bumpScale:.55,roughnessMap:cloth})
  const plastic=new T.MeshStandardMaterial({vertexColors:true,roughness:.44,metalness:.12,roughnessMap:cloth})
  // Dust in the weave and rubbed high spots, so large panels are not flat.
  fabric.onBeforeCompile=shader=>{
    shader.uniforms.grime={value:noise}
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 sewn;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nsewn=position;')
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D grime;\nvarying vec3 sewn;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        float soil=texture2D(grime,sewn.xy*.23+sewn.z*.31).r*.55+texture2D(grime,sewn.xy*.71+sewn.z*.93+.4).r*.45;
        float thread=texture2D(grime,sewn.xy*vec2(3.1,7.7)+sewn.z*4.).r;
        diffuseColor.rgb*=.8+.34*soil+.1*(thread-.5);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.21,.17,.12),(1.-smoothstep(.0,.13,sewn.y))*(.18+.3*soil));`)
  }
  fabric.customProgramCacheKey=()=>'backpack-fabric-v1'
  return sharedMats={fabric,plastic}
}

const build={
  // A town backpack: curved zip, front pocket, leather base, bottle pocket.
  daypack(k){
    const navy=0x3c536d,dark=0x2b3b4e,tan=0x7f5c3b
    k.bag(0,.012,0,.3,.43,.17,navy,{sag:.09,seed:2,taper:.09,fine:11})
    k.bag(0,0,.002,.306,.1,.182,tan,{round:6,sag:.02,folds:.0015,seed:5})
    k.bag(0,.055,.088,.235,.2,.075,navy,{seed:7,sag:.1,round:4.2})
    k.zip([[-.103,.215,.121],[-.055,.237,.119],[0,.243,.119],[.055,.237,.119],[.103,.215,.121]],[0,.3,1],[.082,.228,.123])
    k.zip([[-.147,.25,.03],[-.139,.36,.036],[-.09,.417,.036],[0,.433,.034],[.09,.417,.036],[.139,.36,.036],[.147,.25,.03]],[0,0,1],[.143,.3,.044])
    for(const s of [-1,1]){
      k.bag(s*.151,.03,0,.045,.17,.13,dark,{seed:9+s,round:3.8,sag:.02})
      k.web([[s*.172,.2,-.055],[s*.176,.201,0],[s*.172,.2,.055]],.014,black,[0,1,0])
    }
    // A steel bottle left in the side pocket.
    k.rod([.162,.07,0],[.162,.268,0],.031,0x9aa09c);k.rod([.162,.268,0],[.162,.297,0],.021,0x2a2d2d)
    k.hard(0,.325,.0895,.066,.03,.004,tan);k.hard(0,.325,.092,.05,.004,.002,0xd8c7a2)
    k.web([[-.03,.02,.1],[-.03,.06,.133],[-.03,.2,.129]],.012,tan)
    k.straps(.3,.42,0,-.085,dark,.062);k.handle(.434,-.058)
  },
  // Military three-day pack: webbing rows, two front pouches, compression.
  assault(k){
    const coyote=0x8a7350,dark=0x6f5c3f,strap=0x5d4e37
    k.bag(0,0,0,.31,.48,.19,coyote,{sag:.05,seed:3,round:5.4,taper:.05,fine:11})
    k.bag(0,.02,.108,.262,.235,.088,coyote,{seed:11,round:5,sag:.06})
    k.bag(0,.275,.1,.236,.13,.062,coyote,{seed:13,round:4.8,sag:.05})
    for(let i=0;i<4;i++){
      const y=.068+i*.042
      k.web([[-.124,y,.141],[-.06,y,.157],[0,y,.159],[.06,y,.157],[.124,y,.141]],.025,strap,[0,1,0],.004)
      for(let j=-3;j<=3;j++)k.hard(j*.034,y,.1595-abs(j)*.0021-(abs(j)>2?.0035:0),.0028,.023,.0028,0x40352a)
    }
    for(let i=0;i<2;i++){
      const y=.312+i*.042
      k.web([[-.106,y,.119],[0,y,.134],[.106,y,.119]],.025,strap,[0,1,0],.004)
      for(let j=-2;j<=2;j++)k.hard(j*.038,y,.1345-abs(j)*.003,.0028,.023,.0028,0x40352a)
    }
    // Loop field with a subdued patch.
    k.hard(-.052,.356,.1325,.074,.046,.003,0x4a4334);k.hard(-.052,.356,.1345,.066,.038,.002,0x8d8468)
    for(const v of [-.011,0,.011])k.hard(-.045,.356+v,.136,.05,.005,.001,0x4b4638)
    k.zip([[-.118,.243,.13],[-.06,.262,.14],[0,.266,.143],[.06,.262,.14],[.118,.243,.13]],[0,.4,1],[.09,.256,.142])
    k.zip([[-.151,.24,.026],[-.147,.4,.03],[-.1,.468,.028],[0,.48,.026],[.1,.468,.028],[.147,.4,.03],[.151,.24,.026]],[0,0,1],[-.15,.31,.034])
    for(const s of [-1,1]){
      for(const y of [.13,.335]){
        k.web([[s*.13,y,-.08],[s*.162,y,-.03],[s*.163,y,.05],[s*.135,y,.115]],.024,black,[0,1,0],.004)
        k.clip(s*.166,y,.035,s*PI/2)
      }
      k.web([[s*.1,.005,.07],[s*.1,-.004,.02],[s*.1,.008,-.06]],.022,black)
    }
    k.straps(.31,.465,0,-.095,dark,.07);k.handle(.484,-.062,.11)
  },
  // Load-hauling ruck: floating lid, side pockets, sleeping mat and frame.
  ruck(k){
    const olive=0x5c6342,dark=0x474d34,strap=0x34372a
    k.bag(0,.04,0,.36,.58,.24,olive,{sag:.07,seed:4,taper:.03,fine:12})
    k.bag(0,.575,.012,.35,.14,.27,olive,{seed:15,round:3.8,sag:-.05,folds:.005})
    k.web([[-.168,.61,.125],[-.09,.606,.151],[0,.604,.156],[.09,.606,.151],[.168,.61,.125]],.011,black,[0,1,0])
    k.bag(0,.1,.138,.25,.27,.1,olive,{seed:17,round:4.4,sag:.09})
    k.bag(0,.31,.166,.258,.085,.052,dark,{seed:19,round:3.4,sag:.02,folds:.003})
    for(const s of [-1,1]){
      k.bag(s*.205,.075,-.004,.1,.3,.17,olive,{seed:21+s,round:4,sag:.08})
      k.bag(s*.208,.345,-.004,.106,.07,.18,dark,{seed:25+s,round:3.2,sag:.01})
      k.web([[s*.255,.41,-.004],[s*.266,.34,-.004],[s*.262,.25,-.004]],.022,strap,[0,0,1],.004)
      k.clip(s*.264,.29,-.004,s*PI/2)
      // Lid straps run down over the front of the bag.
      k.web([[s*.088,.7,.05],[s*.088,.688,.128],[s*.088,.62,.156],[s*.088,.52,.133],[s*.088,.4,.142],[s*.088,.37,.186],[s*.088,.24,.196]],.025,strap,[1,0,0],.0045)
      k.clip(s*.088,.5,.134,0,1.15);k.clip(s*.088,.268,.196,0,1.05)
    }
    // Rolled foam mat lashed under the pack.
    k.rod([-.25,.035,.075],[.25,.035,.075],.062,0x7f8570,'cloth',20)
    for(const s of [-1,1]){
      for(let i=0;i<4;i++)k.rod([s*(.2503+i*.0004),.035,.075],[s*(.2508+i*.0004),.035,.075],.054-i*.013,i%2?0x7f8570:0x3f4336,'cloth',18)
      k.web([[s*.13,.1,.03],[s*.13,.095,.1],[s*.13,.05,.141],[s*.13,-.02,.11],[s*.13,-.028,.05],[s*.13,.02,.005]],.021,strap,[1,0,0],.004)
      k.clip(s*.13,.07,.137,0)
    }
    // Aluminium frame and a mug on a carabiner.
    for(const s of [-1,1])k.rod([s*.15,.0,-.135],[s*.15,.67,-.135],.011,0x8c918c)
    for(const y of [.04,.34,.64])k.rod([-.15,y,-.135],[.15,y,-.135],.009,0x8c918c)
    k.rod([.216,.45,.115],[.216,.455,.185],.036,0xa4a8a2,'hard',18);k.rod([.216,.45,.185],[.216,.451,.187],.032,0x23262a,'hard',18)
    k.web([[.216,.49,.13],[.216,.52,.12],[.19,.53,.1]],.008,black)
    k.straps(.36,.6,.05,-.14,dark,.08);k.handle(.715,-.085,.12)
  }
}
const built=new Map()
export function backpackModel(id){
  const {fabric,plastic}=materials()
  let entry=built.get(id)
  if(!entry){
    const k=sewing()
    build[id](k)
    const geos=k.finish(),probe=new T.Group()
    probe.add(new T.Mesh(geos.cloth,fabric),new T.Mesh(geos.hard,plastic))
    probe.rotation.set(-.1,0,0,'YXZ')
    const box=new T.Box3().setFromObject(probe)
    entry={cloth:geos.cloth,hard:geos.hard,y:-box.min.y}
    built.set(id,entry)
  }
  const root=new T.Group()
  const cMesh=new T.Mesh(entry.cloth,fabric),hMesh=new T.Mesh(entry.hard,plastic)
  cMesh.castShadow=cMesh.receiveShadow=hMesh.castShadow=hMesh.receiveShadow=true
  cMesh.matrixAutoUpdate=hMesh.matrixAutoUpdate=false
  root.add(cMesh,hMesh)
  root.name=id+' backpack'
  // Rests on its base, leaning back a little onto the straps.
  root.rotation.set(-.1,0,0,'YXZ')
  root.position.y=entry.y
  return root
}
