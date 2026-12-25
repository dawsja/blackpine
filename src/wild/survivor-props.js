import * as T from 'three'
import {span} from './paper-motion.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {smooth,lerp} from './land.js'
import {canvas as print} from './mesh.js'
import {floorAt} from './footing.js'
import {guns} from './survivor-grips.js'

// Small things around a teammate: a knife, a map, coarse guns for the
// distance, the flash, the torch, the shade under the boots and the name.
const {sin,cos,PI,min,max}=Math
function canvas(w,h){let c;const map=print(w,h,x=>{c=x});return [c,map]}

let steel,blackened,crude
const paint=(g,c)=>{const n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)a.set(c,i*3);g.setAttribute('color',new T.BufferAttribute(a,3));g.deleteAttribute('uv');return g.index?g.toNonIndexed():g}
// Bayonet-shaped field knife along +X with its cutting edge down, in metres.
export function knife(sheathed){
  steel??=new T.MeshStandardMaterial({color:0x9a9c9c,metalness:.85,roughness:.38})
  blackened??=new T.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.1})
  if(!knife.made){
    const s=new T.Shape();s.moveTo(6,-1.55);s.lineTo(19.6,-1.6);s.quadraticCurveTo(23.6,-1.2,25.4,.35);s.quadraticCurveTo(22.6,.45,20.4,1.5);s.lineTo(6,1.5)
    const blade=new T.ExtrudeGeometry(s,{depth:.12,bevelEnabled:true,bevelThickness:.17,bevelSize:.5,bevelSegments:1,steps:1}).translate(0,0,-.06)
    const parts=[],green=[.045,.05,.03],dark=[.02,.02,.021]
    parts.push(paint(new T.CapsuleGeometry(1.42,9.6,5,12).rotateZ(PI/2).scale(1,1.08,.9),green))
    for(let i=0;i<7;i++)parts.push(paint(new T.TorusGeometry(1.5,.13,5,14).rotateY(PI/2).scale(1,1.08,.9).translate(-4.6+i*1.4,0,0),dark))
    parts.push(paint(new T.BoxGeometry(.7,5.6,2).translate(6.2,.4,0),dark),paint(new T.CylinderGeometry(1.5,1.35,.7,14).rotateZ(PI/2).translate(-6.6,0,0),dark))
    const cover=[paint(new T.BoxGeometry(19.5,4.3,1.5).translate(16.4,0,0),[.06,.062,.04]),paint(new T.BoxGeometry(3,4.7,2).translate(8,0,0),dark),
      // The loop it hangs by, between the handle and the leg.
      paint(new T.BoxGeometry(17,3.2,.4).translate(1,0,1.75),[.2,.15,.085]),paint(new T.BoxGeometry(1.6,4,3.6).translate(1.5,0,0),[.2,.15,.085])]
    knife.made={blade:blade.scale(.01,.01,.01),handle:mergeGeometries(parts).scale(.01,.01,.01),cover:mergeGeometries(cover).scale(.01,.01,.01)}
  }
  const g=new T.Group(),m=knife.made
  g.add(new T.Mesh(m.handle,blackened),sheathed?new T.Mesh(m.cover,blackened):new T.Mesh(m.blade,steel))
  g.traverse(o=>{o.castShadow=o.receiveShadow=true;if(o!==g)o.matrixAutoUpdate=false})
  return g
}
// Guns past thirty metres are a handful of boxes in the right places.
export function crudeGun(id){
  crude??=new T.MeshStandardMaterial({vertexColors:true,roughness:.6,metalness:.25})
  const g=guns[id],kept=crudeGun.made??=new Map()
  if(!kept.has(id)){
    const box=(x0,x1,y0,y1,z,c)=>paint(new T.BoxGeometry(x1-x0,y1-y0,z).translate((x0+x1)/2,(y0+y1)/2,0),c),black=[.025,.025,.027],wood=id==='ak'?[.16,.07,.03]:id==='scout'?[.1,.06,.035]:black
    const parts=g.pistol?[box(-5,16,-2,2.4,2.8,black),box(-5,1.5,-13.5,-2,2.8,black)]:
      [box(-10,14,-4.6,3.6,3.6,black),box(14,min(38,g.muzzle-8),-2.6,2.8,4.4,wood),box(14,g.muzzle,-.4,1.3,1.7,black),box(g.butt,-10,-6,-.4,3.4,wood),box(g.butt,g.butt+5,-10,1.4,4,wood),box(-5,0,-14,-4,3.4,wood),box(g.mag[0]-2.8,g.mag[0]+2.8,g.mag[1]-7,-3,2.6,black)]
    if(id==='scout')parts.push(box(-6,20,5,8.6,3.6,black))
    kept.set(id,mergeGeometries(parts).scale(.01,.01,.01))
  }
  const m=new T.Mesh(kept.get(id),crude);m.castShadow=true
  return m
}
// The folded field map as others see it.
export function sheet(plans=false){
  // One draw per reader. Only the textures are shared, since every
  // teammate can be at a different point in the fold.
  const g=new T.PlaneGeometry(6*span,.48,6,1),pos=g.attributes.position
  g.computeBoundingSphere()
  const material=new T.MeshStandardMaterial({color:plans?0x204b67:0xc9c2a4,roughness:.95,side:T.DoubleSide})
  const m=new T.Mesh(g,material);m.castShadow=m.receiveShadow=true
  m.fold=angles=>{
    for(let i=0;i<2;i++){
      const side=i?1:-1
      let x=0,z=0
      for(let j=0;j<3;j++){
        const a=angles[i][j],k=3+side*(j+1)
        x+=side*span*Math.cos(a);z+=span*Math.sin(a)
        pos.setXYZ(k,x,.24,z);pos.setXYZ(k+7,x,-.24,z)
      }
    }
    pos.needsUpdate=true
    g.computeVertexNormals()
  }
  return m
}

function glow(draw,n=128){
  const [c,map]=canvas(n,n);draw(c,n);return map
}
let sparks,halo
export function flash(){
  sparks??=glow((c,n)=>{
    const m=n/2,g=c.createRadialGradient(m,m,0,m,m,m);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.14,'rgba(255,238,190,.95)');g.addColorStop(.4,'rgba(255,160,60,.35)');g.addColorStop(1,'rgba(255,90,20,0)')
    c.fillStyle=g;c.fillRect(0,0,n,n);c.globalCompositeOperation='lighter';c.translate(m,m)
    for(let i=0;i<7;i++){c.rotate(PI*2/7+.13*sin(i*5));const l=m*(.62+.36*((i*37%10)/10)),q=c.createLinearGradient(0,0,l,0);q.addColorStop(0,'rgba(255,230,170,.9)');q.addColorStop(1,'rgba(255,120,30,0)');c.fillStyle=q;c.beginPath();c.moveTo(0,-m*.09);c.lineTo(l,0);c.lineTo(0,m*.09);c.fill()}
  })
  const s=new T.Sprite(new T.SpriteMaterial({map:sparks,color:new T.Color(9,6.4,3.4),blending:T.AdditiveBlending,depthWrite:false,transparent:true,fog:false}))
  s.visible=false;s.name='Teammate muzzle flash';return s
}
export function lens(){
  halo??=glow((c,n)=>{
    const m=n/2,g=c.createRadialGradient(m,m,0,m,m,m);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.1,'rgba(255,250,232,.95)');g.addColorStop(.24,'rgba(255,240,205,.26)');g.addColorStop(1,'rgba(255,230,180,0)')
    c.fillStyle=g;c.fillRect(0,0,n,n)
  })
  const s=new T.Sprite(new T.SpriteMaterial({map:halo,color:new T.Color(5,4.6,3.8),blending:T.AdditiveBlending,depthWrite:false,transparent:true,fog:false}))
  s.visible=false;s.name='Teammate torch';return s
}

// Soft shade where the boots or the body meet the ground. It follows the
// slope, which the coarse shadow map of the valley cannot.
export function shade(scene,land){
  const n=7,size=1.9,geometry=new T.PlaneGeometry(size,size,n-1,n-1).rotateX(-PI/2),flat=geometry.attributes.position.array.slice()
  geometry.attributes.position.setUsage(T.DynamicDrawUsage)
  const a=new T.Vector3(),b=new T.Vector3(),body=new T.Vector4(0,0,0,0),gridY=new Float32Array(n*n)
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    uniforms:{left:{value:a},right:{value:b},body:{value:body},dim:{value:1}},
    vertexShader:`varying vec2 at;void main(){at=(uv-.5)*vec2(${size},-${size});gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 at;uniform vec3 left,right;uniform vec4 body;uniform float dim;
      float sole(vec3 f){vec2 p=(at-f.xy)*vec2(6.6,4.4);return exp(-dot(p,p))*f.z;}
      void main(){
        float d=dot(at,at),a=.25*exp(-d*6.5)+.45*max(sole(left),sole(right));
        vec2 q=(at-body.xy)*vec2(3.3,1.25);a=mix(a,.62*exp(-dot(q,q)),body.z);
        gl_FragColor=vec4(.006,.005,.007,a*dim*(1.-smoothstep(.5,.9,length(at)*mix(1.,.94,body.z))));
      }`}))
  mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.visible=false;mesh.name='Teammate contact shade'
  scene.add(mesh)
  let lx=NaN,lz=NaN,lyaw=NaN,llev=NaN
  return {mesh,place(x0,z0,yaw,level,feet,lift,lying,dim){
    mesh.visible=dim>.01
    if(!mesh.visible)return
    if(Math.abs(x0-lx)>.004||Math.abs(z0-lz)>.004||Math.abs(yaw-lyaw)>.004||Math.abs(level-llev)>.004){
      lx=x0;lz=z0;lyaw=yaw;llev=level
      const p=geometry.attributes.position,arr=p.array,s=sin(yaw),c=cos(yaw)
      let minH=Infinity,maxH=-Infinity
      for(let r=0;r<n;r+=2)for(let k=0;k<n;k+=2){
        const i=r*n+k,o=i*3,x=flat[o],z=flat[o+2],X=x0+c*x+s*z,Z=z0-s*x+c*z
        const h=floorAt(land,X,Z,level)+.014
        gridY[i]=h;arr[o]=X;arr[o+1]=h;arr[o+2]=Z
        if(h<minH)minH=h;if(h>maxH)maxH=h
      }
      const steep=maxH-minH>.25
      for(let r=0;r<n;r++)for(let k=0;k<n;k++){
        if(((r|k)&1)===0)continue
        const i=r*n+k,o=i*3,x=flat[o],z=flat[o+2],X=x0+c*x+s*z,Z=z0-s*x+c*z
        let h
        if(steep)h=floorAt(land,X,Z,level)+.014
        else if((r&1)===0)h=(gridY[i-1]+gridY[i+1])*.5
        else if((k&1)===0)h=(gridY[i-n]+gridY[i+n])*.5
        else h=(gridY[i-n-1]+gridY[i-n+1]+gridY[i+n-1]+gridY[i+n+1])*.25
        arr[o]=X;arr[o+1]=h;arr[o+2]=Z
      }
      p.needsUpdate=true
    }
    a.set(feet[0].x,feet[0].z-.05,1-smooth(.04,.3,lift[0]))
    b.set(feet[1].x,feet[1].z-.05,1-smooth(.04,.3,lift[1]))
    body.set(0,.1,lying,0);mesh.material.uniforms.dim.value=dim
  }}
}

// Name above the head, always the same size on screen. Someone who is down
// is marked through walls as well.
const chalk='#f3efe2',alarm='#ff6a3c',font=px=>`600 ${px}px 'Barlow Condensed','Arial Narrow',sans-serif`
export function tag(scene){
  const w=768,h=168,[c,map]=canvas(w,h)
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.anisotropy=4
  const make=through=>{
    const s=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false,depthTest:!through,fog:false,opacity:0}))
    s.renderOrder=through?60:50;s.visible=false;s.matrixAutoUpdate=false;s.center.set(.5,0);s.name=through?'Wounded teammate':'Teammate name';scene.add(s);return s
  }
  const label=make(false),alert=make(true)
  let drawn='',font_=0
  function draw(name,colour,down){
    const key=name+colour+down+font_
    if(key===drawn)return
    drawn=key;c.clearRect(0,0,w,h);c.textAlign='center';c.textBaseline='alphabetic'
    let px=down?74:84;c.font=font(px)
    const wide=c.measureText(name).width;if(wide>w-60)c.font=font(px*=(w-60)/wide)
    const half=min(w/2-12,c.measureText(name).width/2+6)
    c.shadowColor='rgba(0,0,0,.72)';c.shadowBlur=9;c.shadowOffsetY=2
    if(down){
      c.fillStyle=chalk;c.fillText(name,w/2,150)
      // A cross beside the word, both in the colour of alarm.
      c.font=font(76);c.fillStyle=alarm;const l=c.measureText('DOWN').width;c.fillText('DOWN',w/2+30,68)
      const x=w/2-l/2-24,y=42;c.fillRect(x-24,y-8,48,16);c.fillRect(x-8,y-24,16,48)
    }else{c.fillStyle=chalk;c.fillText(name,w/2,120);c.shadowBlur=5;c.fillStyle=colour;c.fillRect(w/2-half,138,half*2,9)}
    map.needsUpdate=true
  }
  if(typeof document!=='undefined')document.fonts?.load?.(font(80)).then(()=>{font_++},()=>{})
  const to=new T.Vector3(),axis=new T.Vector3()
  return {label,alert,hide(){label.visible=alert.visible=false},
    place(name,colour,down,x,y,z,camera,time){
      draw(name,colour,down)
      to.set(x,y,z).sub(camera.position);const d=to.length();camera.getWorldDirection(axis);const off=to.dot(axis)/max(d,.01)
      const e=camera.matrixWorld.elements;to.set(x,y,z);const depth=max(.2,(x-e[12])*axis.x+(y-e[13])*axis.y+(z-e[14])*axis.z)
      // A share of the height of the picture, whatever the lens.
      const tall=(down?.066:.05)*2*depth/camera.projectionMatrix.elements[5],wide=tall*w/h
      const near=lerp(.42,1,smooth(.86,.985,off)),fade=smooth(1.5,2.5,d)*(1-smooth(52,64,d))
      label.material.opacity=down?0:near*fade;label.visible=!down&&label.material.opacity>.01&&off>0
      if(label.visible){label.position.set(x,y,z);label.scale.set(wide,tall,1);label.updateMatrix()}
      const pulse=.72+.28*sin(time*4.6)
      alert.material.opacity=down?smooth(.8,1.6,d)*pulse:0;alert.visible=down&&off>0
      if(alert.visible){const k=1+.05*(pulse-.72);alert.position.set(x,y,z);alert.scale.set(wide*k,tall*k,1);alert.updateMatrix()}
    },
    dispose(){for(const s of [label,alert]){s.removeFromParent();s.material.dispose()}map.dispose()}}
}
