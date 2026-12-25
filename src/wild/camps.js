import * as T from 'three'
import {firepit,log} from './models/timber.js'
import {jerry,drum} from './models/containers.js'
import {lantern,cushion} from './models/fittings.js'
import {masonry,finishId as finish} from './urban-batch.js'
import {townFinishes} from './settlements.js'
import {posts,rng} from './land.js'
import {batch,airframeMaterials} from './aircraft-surface.js'
const {PI,sin,cos}=Math
const noop=()=>{}
const dark=0x292b28,iron=0x675e51,zinc=0x99988e,olive=0x5f613e

// Ragged camo strips over the lightweight awning. The holes let light
// through the cloth and into the shelter's cached shadow.
function net(){
  const random=rng(8513),c=document.createElement('canvas')
  c.width=c.height=1024
  const g=c.getContext('2d')
  g.strokeStyle='#504d3b';g.lineWidth=2
  for(let i=0;i<=1024;i+=16){
    g.beginPath();g.moveTo(i,0);g.lineTo(i,1024);g.moveTo(0,i);g.lineTo(1024,i);g.stroke()
  }
  for(let n=0;n<3200;n++){
    const x=random()*1024,y=random()*1024
    g.fillStyle=['#716c49','#645942','#323d2b','#414533','#85835c','#514c38'][Math.floor(random()*6)]
    g.save();g.translate(x,y);g.rotate(random()*PI)
    g.beginPath()
    for(let j=0;j<20;j++){
      const a=j*PI/10,t=.56+random()*.91
      g.lineTo(cos(a)*t*25,sin(a)*t*11)
    }
    g.fill();g.restore()
  }
  const texture=new T.CanvasTexture(c)
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4
  texture.repeat.set(.148,.148)
  texture.colorSpace=T.SRGBColorSpace
  return new T.MeshStandardMaterial({map:texture,alphaTest:.48,alphaToCoverage:true,roughness:1,side:T.DoubleSide,vertexColors:true})
}

// The post clearings are flattened by the terrain function. Bake broad dirt
// stains and short contact shadows into one layer shared between all stations.
function contactSheet(colliders){
  const c=document.createElement('canvas')
  c.width=c.height=1024
  const g=c.getContext('2d')
  g.scale(51.2,51.2);g.translate(10,10)
  const stain=(x,z,w,d,alpha)=>{
    g.save();g.translate(x,z);g.scale(w,d)
    const t=g.createRadialGradient(0,0,0,0,0,1)
    t.addColorStop(0,'rgba(0,0,0,'+alpha+')')
    t.addColorStop(.42,'rgba(0,0,0,'+alpha*.86+')')
    t.addColorStop(1,'rgba(0,0,0,0)')
    g.fillStyle=t;g.fillRect(-1,-1,2,2);g.restore()
  }
  stain(0,-.82,6.06,4.43,.34)
  stain(1.46,-2.58,2.36,.986,.43)
  stain(-2.24,3.56,1.162,1.134,.92)
  stain(-3.51,3.53,.746,.568,.79)
  stain(-2.86,-.94,.732,1.52,.61)
  for(const {x,z,r,y} of colliders)if(y<.01){
    const radius=r<.2?r*3.4:r*1.93
    stain(x,z,radius,radius,r<.25?.58:.78)
    stain(x,z,radius*1.75,radius*1.68,.16)
  }
  const tex=new T.CanvasTexture(c)
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
  const mesh=new T.Mesh(new T.PlaneGeometry(20,20),new T.MeshBasicMaterial({
    map:tex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
  }))
  mesh.name='Camp ground contact'
  mesh.rotation.x=-PI*.5;mesh.position.y=.012
  return mesh
}

function outpost(m,fine){
  const random=rng(91821)
  const {add,box,tube,marker,surface,finish}=batch(m)
  const colliders=[]
  const solid=(x,z,r,h,surface='metal',y=0)=>colliders.push({x,z,r,h,surface,y})
  // A curved, hand-filled bag with creased corners and a sewn end seam.
  function sandbag(x,y,z,turn){
    const a=turn+(random()-.5)*.123,b=random()*8
    const shape=(t,f)=>{
      const h=Math.max(0,1-Math.abs(t)**5)**.36
      const u=t*.445+(1-h)*.014*cos(f*4)
      const v=.207*sin(f)*(.41+.59*h)+.015*cos(t*13+f+b)+.011*sin(t*7+b)
      const d=.116*cos(f)*h+.012*sin(t*17+b)+.014*sin(3*f+t)-.021*t*t
      return [x+u*cos(a)-v*sin(a),y+d,z+v*cos(a)+u*sin(a)]
    }
    const c=[0x847758,0x797354,0x645f44,0x6d694e,0x988765][Math.floor(random()*5)]
    if(!fine)return
    const ring=Array.from({length:11},(_,i)=>Array.from({length:11},(_,j)=>shape(i*.2-1,j*PI*.2)))
    surface(ring,c,'cloth')
    if(y>.5){
      const seam=ring.map(r=>[r[3][0],r[3][1]+.026,r[3][2]+.012])
      surface([seam,seam.map(([x,y,z])=>[x,y+.007,z])],0x50432f,'cloth')
    }
  }
  function wall(x,z,n,h=4,a=0){
    for(let j=0;j<h;j++)for(let i=0;i<n;i++){
      const d=(i-(n-1)*.5+(j%2)*.35)*.785
      sandbag(x+cos(a)*d,.071+j*.17,z+sin(a)*d,a)
      if(!j){
        for(const k of [-.187,.187])solid(x+cos(a)*(d+.12+k),z+sin(a)*(d+.12+k),.249,h*.17,'soil')
      }
    }
    if(!fine)box([x,h*.085,z],[n*.796,h*.17,.38],0x82795a,0,'cloth',[0,-a,0])
  }
  wall(-3.654,-.75,6,5,PI*.5);wall(-2.09,1.746,4,4)
  wall(2.76,1.746,3,4);wall(4.067,-.1,5,4,PI*.5)
  wall(-4.936,5.439,5,3,-.205);wall(5.089,5.781,4,3,.16)
  // Weathered pipe scaffold with a sagging net on one side, corrugated
  // zinc over the field desk and a loose back screen.
  for(const x of [-3.47,.128,3.736]){
    for(const z of [-3.393,1.35]){
      const height=z<0?2.504:2.863
      tube([[x,-.07,z],[x,height+.128,z]],.059,iron)
      solid(x,z,.083,height)
      if(fine){
        for(const y of [.069,.11,2.104,height-.08,height+.071])
          tube([[x,y,z],[x,y+.043,z]],.079,0x70685a,'steel',9)
        tube([[x,.167,z],[x,.172,z]],.143,dark)
        tube([[x,height-.653,z],[x+(x<1?.741:-.741),height-.034,z]],.028,iron)
      }
    }
    tube([[x,2.503,-3.673],[x,2.891,1.617]],.043,zinc,'steel')
  }
  for(const z of [-3.393,-.927,1.35]){
    const y=2.76+z*.075
    tube([[-3.69,y,z],[3.918,y,z]],.047,iron)
  }
  const sheet=(u,v)=>[-3.641+3.854*u,2.564+.384*v-
    .252*sin(u*PI)*sin(v*PI)-.068*sin(v*PI*4.5)*sin(PI*u)+.041*cos(u*38+4*v)*sin(v*PI),-3.652+5.206*v]
  surface(Array.from({length:24},(_,i)=>Array.from({length:32},(_,j)=>sheet(j/31,i/23))),0xffffff,'net')
  for(let j=0;j<2;j++){
    const rows=[]
    for(let i=0;i<3;i++){
      rows.push(Array.from({length:28},(_,k)=>{
        const p=sheet(k/27,j)
        p[1]-=(.227+.19*sin(k*.649)+.117*random()+.219*sin(k*.295))*i*.5
        p[2]+=(j?1:-1)*(.123+.025*sin(2*k))*i
        return p
      }))
    }
    surface(rows,0xddd6bb,'net')
  }
  for(let j=0;j<4;j++){
    const roof=[-3.817,1.788].map(z=>Array.from({length:fine?49:2},(_,k)=>{
      const x=.035+j*.964+k*(fine?.0203:.975)
      return [x,2.838+z*.075+.022*cos(k*PI*.5)-.012*j,z]
    }))
    surface(roof,j===1?0x787a6d:0x949489,'paint',false)
  }
  for(const j of [-1,1]){
    const x=j===-1?-3.49:.155
    const patch=[0,1,2,3].map(v=>Array.from({length:20},(_,k)=>[
      x+3.54*k/19,.072+v*.797+.047*cos(k*.514)*Math.sin(v),-3.556+.073*sin(k*2+.15*v)+.04*cos(k*.64+v)
    ]))
    surface(patch,j<0?0x827a54:0x5f623e,'cloth')
    for(let i=0;i<10;i++)solid(x+.19+i*.349,-3.362,.19,2.491,'soil')
  }
  // Field cases with reinforced corners and separate latches.
  function crate(x,y,z,c){
    solid(x,z,.458,.629,'metal',y)
    if(fine&&x===-5.1)return
    box([x,y+.295,z],[.933,.608,.671],c,fine?.035:0)
    if(!fine)return
    box([x,y+.531,z],[.974,.054,.713],dark,.019,'rubber')
    box([x,y+.584,z],[.965,.093,.703],c,.014)
    for(const s of [-1,1]){
      box([x+s*.33,y+.319,z],[.061,.647,.715],0x393e32,.01)
      box([x+s*.329,y+.479,z+.377],[.085,.167,.034],iron,.012,'steel')
      box([x+s*.33,y+.484,z+.398],[.046,.107,.023],dark,.005)
      box([x+s*.464,y+.387,z],[.051,.055,.231],iron,.009)
    }
    marker(['FIELD EQUIPMENT','REF  684 / 7'],[x,y+.298,z+.337],.45,.114)
  }
  crate(-2.66,0,-2.717,olive);crate(-2.66,.626,-2.717,0x484b39)
  crate(-1.65,0,-2.717,0x726346)
  crate(2.731,0,-.09,olive)
  crate(-5.1,0,-.321,0x47493b);crate(-5.448,0,-1.312,0x7a7455)
  // Remnant communications equipment.
  box([1.47,.873,-2.635],[3.216,.079,1.012],0x60513d,.025)
  for(const x of [.11,2.842])for(const z of [-3.039,-2.259])tube([[x,0,z],[x,.87,z]],.04,iron)
  for(let j=0;j<4;j++)solid(.241+j*.812,-2.635,.432,1.07)
  box([2.19,1.117,-2.556],[.98,.428,.63],0x48503a,.024)
  if(fine){
    box([2.19,1.112,-2.236],[.906,.349,.036],dark,.017)
    box([1.979,1.132,-2.214],[.365,.165,.028],0x18211e,.002,'glass')
    for(let j=0;j<4;j++){
      tube([[2.218+j*.092,1.074,-2.236],[2.218+j*.092,1.074,-2.163]],.036,iron,'steel',12)
      tube([[2.218+j*.092,1.218,-2.236],[2.218+j*.092,1.218,-2.168]],.017,dark)
    }
    marker('HF    /    129',[1.978,1.112,-2.194],.276,.074,[0,0,0],'','#797e5d')
    tube([[2.561,1.278,-2.76],[2.614,1.891,-2.805]],.01,dark)
    tube([[2.608,1.018,-2.212],[2.818,.887,-2.098],[2.619,.799,-2.276],[1.827,.645,-2.605],[1.226,.041,-2.755],[1.098,.02,-2.666],[.554,.015,-1.832]],.012,dark,'rubber')
    box([.798,.935,-2.629],[.778,.024,.484],0xabaa90,0,'cloth',[0,-.18,0])
    box([.468,.964,-2.592],[.187,.084,.186],0x494637,.012)
    marker('GRID   06',[.796,.951,-2.574],.33,.082,[-PI/2,0,0],'','#4d4d37')
  }
  // Lattice radio mast, directional antenna and coaxial cable.
  const px=5.804,pz=-2.784
  const truss=(i,y)=>[px+.258*cos(i*2.094),y,pz+.258*sin(i*2.094)]
  for(let i=0;i<3;i++){
    tube([truss(i,0),truss(i,11.021)],.045,zinc,'steel')
    for(let j=0;j<11;j++){
      tube([truss(i,j),truss((i+1)%3,j+1)],.023,j>8?0xbe7246:iron)
      if(fine)tube([truss((i+1)%3,j),truss(i,j+1)],.022,iron)
    }
  }
  solid(px,pz,.39,11.3)
  tube([[px,10.334,pz],[px,13.515,pz]],.055,zinc,'steel')
  for(let i=0;i<8;i++){
    const x=px-.944+i*.254
    tube([[x,11.717,pz+.597-i*.029],[x,11.717,pz-.597+i*.029]],.021,zinc)
  }
  tube([[px-1.01,11.717,pz],[px+1.139,11.717,pz]],.047,dark)
  tube([[px,10.697,pz],[4.915,5.214,-3.664],[3.824,2.627,-3.511]],.018,dark,'rubber')
  for(let j=0;j<2;j++){
    box([px+.354,7.366+j*2,pz],[.169,1.552,.427],0xa3a294,.025)
  }
  // Traffic barriers, stacked tyres and a prop stand.
  for(const s of [-1,1]){
    const x=s*6.102,z=3.43
    for(let i=0;i<3;i++){
      add(new T.TorusGeometry(.296,.128,9,32),0x262729,[x,.099+i*.226,z],[-PI/2,0,0],'rubber')
      if(fine)for(const y of [-.052,.052])add(new T.TorusGeometry(.409,.01,5,32),0x101211,[x,.099+y+i*.226,z],[-PI/2,0,0],'rubber')
    }
    solid(x,z,.432,.702)
    box([x,1.129,z-.067],[.094,2.296,.094],iron)
    box([x,1.79,z],[1.029,.614,.084],dark,.023)
    marker('CHECKPOINT',[x,1.905,z+.046],.964,.238,[0,0,0],'#7a3723')
    marker('SLOW',[x,1.67,z+.046],.864,.215)
    if(fine){
      for(const d of [-1,1]){
        tube([[x+d*.423,1.673,z+.04],[x+d*.423,1.673,z+.055]],.019,zinc,'steel',6)
        box([x+d*.489,1.615,z+.044],[.01,.21,.007],iron)
      }
      for(let j=0;j<3;j++)for(let k=0;k<34;k++){
        const a=PI*k/17
        box([x+.42*sin(a),.097+j*.226,z+.42*cos(a)],[.049,.127,.01],0x161719,0,'rubber',[0,a,.32*(j%2?1:-1),'YXZ'])
      }
    }
    solid(x,z,.088,2.32)
    tube([[s*2.717,0,5.34],[s*2.717,1.682,5.34]],.075,zinc)
    solid(s*2.717,5.34,.091,1.682)
    for(let i=0;i<3;i++)tube([[s*2.717,1.083+.201*i,5.34],[s*2.717,1.182+.201*i,5.34]],.078,0xa54f31)
  }
  if(fine){
    // The field shelter was packed up in haste. Empty food tins, curled
    // ration wrappers, wire fragments and offcuts remain around it.
    const scatter=rng(61739)
    for(let j=0;j<32;j++){
      const x=scatter()*13-6.5,z=scatter()*10-4
      if(Math.abs(x)<1.7&&z>1.9)continue
      const a=scatter()*PI
      if(j%4===0){
        const p=[x,.034,z]
        add(new T.CylinderGeometry(.037,.038,.117,10),j%3?iron:0x6f6749,p,[0,a,PI*.5,'YXZ'],'steel')
        for(const d of [-1,1])add(new T.TorusGeometry(.037,.003,4,10),zinc,[x+d*.057*cos(a),.034,z-d*.057*sin(a)],[0,PI*.5+a,0],'steel')
      }else if(j%4===1){
        const rows=[0,1].map(v=>Array.from({length:5},(_,k)=>[
          x+cos(a)*k*.039+sin(a)*v*.089,.007+scatter()*.02,z+sin(a)*k*.039-cos(a)*v*.089
        ]))
        surface(rows,j%3?0x9b8e6c:0x5c5038,'cloth',false)
      }else{
        tube([[x,.013,z],[x+.13*cos(a),.014,z+.13*sin(a)],[x+.297*cos(a+.4),.014,z+.297*sin(a+.4)]],.011,iron,'rubber',5)
      }
    }
  }
  const root=finish(fine?'Field post':'Distant field post')
  root.traverse(o=>{
    if(!o.isMesh)return
    o.castShadow=true;o.receiveShadow=true
    o.userData.shotSurface=o.material===m.materials.cloth||o.material===m.materials.net?'soil':'metal'
  })
  return {root,colliders}
}
// One indexed mesh shared by all three close-range posts.
function bivouac(parent,material){
  const k=masonry()
  firepit(k,-2.24,0,3.56)
  for(let i=0;i<3;i++)log(k,[-3.81,.081,3.24+i*.187],[-3.164,.079,3.25+i*.196],.094,47+i)
  log(k,[-3.831,.23,3.321],[-3.21,.233,3.391],.089,55,true)
  drum(k,-5.1,0,-.321,0x915940)
  jerry(k,-5.448,.632,-1.312)
  jerry(k,-5.02,.632,-1.308,0x964533)
  lantern(k,1.333,.919,-2.312)
  // Folding canvas cot and webbing, clear of the approach to the radio.
  for(const s of [-1,1]){
    const x=-2.86+s*.352
    k.pipe([x,.412,-1.99],[x,.412,.129],.027,0x737266)
    for(const a of [-1,1])k.pipe([x,.022,-.89+a*.747],[x-s*.704,.417,-.89+a*.747],.023,0x626257)
  }
  cushion(k,-2.86,.388,-.94,.729,.101,2.106,0x868460,1)
  cushion(k,-2.86,.465,-1.688,.553,.132,.467,0xc3b597,1)
  k.grid(11,13,finish.cloth,0x746045,(u,v)=>{
    const a=u*2-1
    return [-2.86+.416*a,.536-.172*a**10+.018*Math.sin(u*22+v*6),.064-v*1.412,.74+.28*Math.sin(v*24+u)]
  })
  k.finish(parent,material,'Field cot, fuel and hearth').userData.shotSurface='soil'
}
export async function createCamps(scene,land,space){
  const finishes=townFinishes()
  const m=airframeMaterials(scene)
  m.materials.net=net()
  const near=outpost(m,true),far=outpost(m,false)
  bivouac(near.root,(await finishes).mat)
  near.root.add(contactSheet(near.colliders))
  const reflectHide=(scene.userData.reflectHide??=[])
  const mirrorHide=(scene.userData.mirrorHide??=[])
  const arrangements=posts.map(({x,z},i)=>{
    const y=land.height(x,z),angle=[0,PI*.5,-PI*.5,PI][i]
    const root=new T.Group(),a=near.root.clone(),b=far.root.clone()
    root.name='Field station'
    root.userData.hearth={x:x-2.24*cos(angle)+3.56*sin(angle),y:y+.18,z:z+2.24*sin(angle)+3.56*cos(angle),size:.42}
    root.add(a,b);root.rotation.y=angle;root.position.set(x,y,z)
    scene.add(root)
    root.updateMatrixWorld(true)
    root.traverse(o=>{o.matrixAutoUpdate=false})
    root.updateMatrixWorld=noop
    const contact=a.getObjectByName('Camp ground contact')
    if(contact){reflectHide.push(contact);mirrorHide.push(contact)}
    for(const o of near.colliders){
      const wx=x+cos(angle)*o.x+sin(angle)*o.z,wz=z+cos(angle)*o.z-sin(angle)*o.x
      space.add({...o,x:wx,y:y+o.y,z:wz})
    }
    return {x,z,y,root,a,b}
  })
  function update(camera){
    const p=camera.position
    for(let i=0;i<arrangements.length;i++){
      const c=arrangements[i],dx=c.x-p.x,dy=c.y-p.y,dz=c.z-p.z,d2=dx*dx+dy*dy+dz*dz
      c.root.visible=d2<940*940
      const nearShow=d2<77*77
      c.a.visible=nearShow;c.b.visible=!nearShow
    }
  }
  return {update}
}
