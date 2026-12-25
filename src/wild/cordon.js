import * as T from 'three'
import {canvas} from './mesh.js'
import {masonry} from './urban-batch.js'
import {rng,eastFence,southFence,highways,trailDistance,boundary} from './land.js'

function warningSign(){
  const map=canvas(768,432,(g,w,h)=>{
    g.fillStyle='#e3ddc4';g.fillRect(0,0,w,h)
    g.fillStyle='#9c271d';g.fillRect(14,14,w-28,134)
    g.textAlign='center';g.font='900 94px Arial';g.fillStyle='#eee5cf'
    g.fillText('QUARANTINE',384,115)
    g.fillStyle='#232522';g.font='900 90px Arial';g.fillText('DO NOT CROSS',384,255)
    g.font='bold 40px monospace';g.fillText('INFECTED AREA   /   ZONE 07',384,331)
    g.fillRect(16,363,736,53);g.fillStyle='#dbab49'
    for(let x=63;x<740;x+=90){
      g.beginPath();g.moveTo(x,363);g.lineTo(x+42,363);g.lineTo(x,416);g.lineTo(x-42,416);g.fill()
    }
    const r=rng(793)
    const img=g.getImageData(0,0,w,h),pix=img.data
    const stamp=(x,y,rw,rh,sr,sg,sb,sa)=>{
      const x1=x+rw,y1=y+rh
      let ix0=x|0,iy0=y|0,ix1=Math.ceil(x1),iy1=Math.ceil(y1)
      if(ix0<0)ix0=0;if(iy0<0)iy0=0
      if(ix1>w)ix1=w;if(iy1>h)iy1=h
      for(let py=iy0;py<iy1;py++){
        const oy=(y1<py+1?y1:py+1)-(y>py?y:py)
        if(oy<=0)continue
        const ay=sa*oy,row=py*w
        for(let px=ix0;px<ix1;px++){
          const ox=(x1<px+1?x1:px+1)-(x>px?x:px)
          if(ox<=0)continue
          const a=ay*ox,inv=1-a,k=(row+px)*4
          pix[k]=(pix[k]*inv+sr*a+.5)|0
          pix[k+1]=(pix[k+1]*inv+sg*a+.5)|0
          pix[k+2]=(pix[k+2]*inv+sb*a+.5)|0
        }
      }
    }
    for(let i=0;i<14600;i++){
      const x=r()*w,y=r()*h
      const dark=r()<.72
      const sr=dark?33:232,sg=dark?21:237,sb=dark?7:223,sa=dark?48/255:34/255
      stamp(x,y,5*r(),3*r(),sr,sg,sb,sa)
      if(i%31===0)stamp(x,y,3*r(),47*r(),sr,sg,sb,sa)
    }
    g.putImageData(img,0,0)
    for(const x of [22,746])for(const y of [201,292]){
      g.fillStyle='#5d4c3e';g.beginPath();g.arc(x,y,8,0,7);g.fill()
    }
  })
  return new T.MeshStandardMaterial({map,roughness:.62,side:T.DoubleSide})
}
export function cordon(scene,land,material){
  const steel=0x666860,post=0x787974,signs=[]
  const fence=canvas(128,128,g=>{
    g.lineWidth=4;g.strokeStyle='#88887b';g.beginPath()
    for(let i=-128;i<=256;i+=64){
      g.moveTo(i,0);g.lineTo(i+128,128);g.moveTo(i,0);g.lineTo(i-128,128)
    }
    g.stroke()
  })
  fence.wrapS=fence.wrapT=T.RepeatWrapping;fence.repeat.set(14,9)
  const wire=new T.MeshLambertMaterial({map:fence,alphaTest:.28,alphaToCoverage:true,side:T.DoubleSide})
  const reflectHide=(scene.userData.reflectHide??=[])
  const mirrorHide=(scene.userData.mirrorHide??=[])
  // Split perimeter fence & channel markers into 6 spatial chunks so frustum
  // culling drops 50-75% of the 23.8k post/wire tris every frame.
  const chunks=Array.from({length:6},()=>({posts:masonry(),panels:[]}))
  for(const east of [true,false]){
    const place=t=>{
      const x=east?eastFence(t):t,z=east?t:southFence(t)
      return [x,land.height(x,z),z]
    }
    let prev
    for(let t=-390;t<390;t+=4){
      const [x,y,z]=place(t)
      if(y<-.35||boundary(x,z)<-2){prev=null;continue}
      const chunk=chunks[(east?0:2)+(t>=0?1:0)]
      const posts=chunk.posts
      const nx=east?-1:0,nz=east?0:-1
      posts.pipe([x,y-.7,z],[x,y+2.17,z],.06,post)
      posts.pipe([x,y+2.17,z],[x+nx*.28,y+2.51,z+nz*.28],.043,post)
      const onRoad=Math.min(highways(x,z),trailDistance(x,z))<4.1
      if(prev){
        const [u,v,w]=prev
        for(const h of [.18,2.1,2.32,2.5]){
          const d=Math.max(0,h-2.15)*.79
          posts.pipe([u+nx*d,v+h,w+nz*d],[x+nx*d,y+h,z+nz*d],h>2.2?.012:.027,steel,4)
        }
        chunk.panels.push(u,v-.25,w,x,y-.25,z,x,y+2.1,z,u,v-.25,w,x,y+2.1,z,u,v+2.1,w)
      }
      if(onRoad||(t+390)%28===0)signs.push([x+nx*.165,y+1.53,z+nz*.165,east?-Math.PI/2:Math.PI])
      if(onRoad){
        posts.place(x+nx*.09,z+nz*.09,east?3:2,y)
        posts.box(0,-.15,0,3.93,.49,.61,0xa49f93,1)
        posts.box(0,.34,0,3.93,.51,.35,0xbcb6a3,1)
        for(let j=-1.6;j<1.8;j+=.53)posts.panel([j-.23,.45,.18],[j+.01,.45,.18],[j+.22,.79,.18],[j-.02,.79,.18],30,0x33362e)
        posts.place(0,0)
      }
      prev=[x,y,z]
    }
    const buoys=chunks[east?4:5].posts
    for(let i=-390;i<380;i+=22){
      const x=east?-390:i,z=east?i:-390
      if(land.height(x,z)>0)continue
      buoys.pipe([x,-.37,z],[x,.4,z],.47,0xd7582b,9,.34)
      buoys.pipe([x,.4,z],[x,1.1,z],.14,0xd44e26,9)
      buoys.pipe([x,.71,z],[x,.94,z],.153,0xe5dac3,9)
    }
  }
  for(let ci=0;ci<chunks.length;ci++){
    const {posts,panels}=chunks[ci]
    if(panels.length){
      const geom=new T.BufferGeometry()
      geom.setAttribute('position',new T.Float32BufferAttribute(panels,3))
      const uv=[]
      for(let i=0;i<panels.length;i+=18)uv.push(0,0,1,0,1,1,0,0,1,1,0,1)
      geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      geom.computeVertexNormals();geom.computeBoundingSphere()
      const net=new T.Mesh(geom,wire)
      net.matrixAutoUpdate=false
      scene.add(net)
      reflectHide.push(net);mirrorHide.push(net)
    }
    const steelwork=posts.finish(scene,material,ci<4?'Quarantine posts':'Channel markers',false)
    if(steelwork){
      steelwork.matrixAutoUpdate=false
      steelwork.userData.shotSurface='metal'
      if(ci<4)mirrorHide.push(steelwork)
    }
  }
  const warnings=new T.InstancedMesh(new T.PlaneGeometry(1.64,.923),warningSign(),signs.length)
  const mat4=new T.Matrix4()
  for(let i=0;i<signs.length;i++){
    const [x,y,z,yaw]=signs[i]
    warnings.setMatrixAt(i,mat4.makeRotationY(yaw).setPosition(x,y,z))
  }
  warnings.instanceMatrix.needsUpdate=true
  warnings.computeBoundingSphere()
  warnings.matrixAutoUpdate=false
  scene.add(warnings)
  reflectHide.push(warnings);mirrorHide.push(warnings)
  warnings.userData.shotSurface='metal'
  // Far side of the perimeter. Industrial works rise through the trees
  // beyond the playable roads rather than closing the horizon with a wall.
  const r=rng(8643)
  for(const [u,v] of [[141,501],[515,-221],[-125,477]]){
    const remote=masonry()
    for(let i=0;i<8;i++){
      const x=u+(i%4)*23+r()*5,z=v+Math.floor(i/4)*25+r()*5
      const y=land.height(x,z),h=10+Math.floor(r()*6)*3
      remote.box(x,y-11,z,17,h+11,17,0xa5a6a0,30)
      remote.box(x,y+h,z,17.6,.6,17.6,steel)
      remote.box(x+3,y+h,z,4,2.6,7,post)
      for(let a=5;a<h;a+=3)remote.box(x,y+a,z,17.2,1.38,17.2,0x444d52)
      if(i===1||i===5){
        remote.pipe([x,y+h,z],[x,y+h+39,z],2.12,0xb4ab94,9,1.15)
        for(let j=0;j<4;j++)remote.pipe([x,y+h+37-4*j,z],[x,y+h+39-4*j,z],1.28+j*.1,0x944f36,9)
      }
    }
    const distant=remote.finish(scene,material,'Beyond the cordon',false)
    if(distant)distant.matrixAutoUpdate=false
  }
}
