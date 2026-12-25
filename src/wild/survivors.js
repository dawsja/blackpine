import * as T from 'three'
import {smooth,clamp} from './land.js'
import {colours} from './squad.js'
import {floorAt} from './footing.js'
import {backpackModel} from './backpack-model.js'
import {shoulderLogs} from './log-model.js'
import {workshop} from './survivor-sew.js'
import {head} from './survivor-head.js'
import {hair} from './survivor-hair.js'
import {headgear} from './survivor-headgear.js'
import {body,lamp,gun as pocket} from './survivor-body.js'
import {hands} from './survivor-hands.js'
import {plans,bones as H,count} from './survivor-frame.js'
import {survivorMaterial} from './survivor-material.js'
import {createRig,isGun,isLong} from './survivor-rig.js'
import {guns} from './survivor-grips.js'
import {knife,crudeGun,sheet,flash,lens,shade,tag} from './survivor-props.js'

// The other people in the valley. `createSurvivors` draws up to three
// teammates in the world, `createStudio` shows the same two models on the
// screen of the laptop.
const {PI,sin,cos,max,min,hypot,exp}=Math
const tau=2*PI
const wrap=a=>a-tau*Math.round(a/tau)

// ---- Models. Each look is sewn once, in three weights that share the rest.
const sewn=new Map()
function crooked(g,look){
  // No face is the same on both sides.
  const p=g.attributes.position,[ex,ey,ez]=plans[look].eye,s=look==='male'?1:-1
  const near=(x,y,z,a,b,c,r)=>exp(-(((x-a)**2+(y-b)**2+(z-c)**2)/(r*r)))
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)-ex,y=p.getY(i)-ey,z=p.getZ(i)-ez
    if(y<-.13||z<.02)continue
    const nose=near(x,y,z,0,-.036,.1,.022),brow=near(x,y,z,s*.034,.021,.078,.017),mouth=near(x,y,z,-s*.024,-.071,.085,.014),jaw=near(x,y,z,s*.045,-.085,.05,.03)
    p.setX(i,x+ex+s*(.0011*nose+.0012*jaw));p.setY(i,y+ey+.0013*brow+.0009*mouth)
  }
}
export function sew(look){
  if(sewn.has(look))return sewn.get(look)
  const outfit={masked:true}
  function assemble(shop,fine){
    head(shop,look,fine,outfit);body(shop,look,fine);hands(shop,look,fine)
    if(outfit.masked)headgear(shop,look,fine)
    return hair(shop,look,fine,outfit)
  }
  const near=workshop(),strands=assemble(near,true)
  const l=lamp.at.slice(),ld=lamp.dir.slice(),h={o:pocket.o.slice(),x:pocket.x.slice(),y:pocket.y.slice()}
  const full=near.finish();crooked(full,look)
  // The middle weight leaves out single hairs but shares every other number.
  const middle=new T.BufferGeometry()
  for(const [n,a] of Object.entries(full.attributes))middle.setAttribute(n,a)
  middle.setIndex(new T.BufferAttribute(full.index.array.slice(0,strands),1))
  const far=workshop()
  assemble(far,false)
  const out={full,middle,far:far.finish(),lamp:l,lampDir:ld,
    sockets:{holster:{o:[h.o[0],h.o[1],h.o[2]],d:h.y.map(k=>-k),u:h.x,at:[6.5,.2,0]},sheath:{o:[-h.o[0]+.012,h.o[1]+.075,h.o[2]-.03],d:[.03,-1,-.1],u:[.1,-.1,1],at:[8,0,0]}}}
  // One sphere around every posture; the bones are not asked.
  for(const g of [full,middle,out.far])g.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),2.1)
  sewn.set(look,out)
  return out
}

// ---- One person with everything they carry
// How far the back panel of each pack lies behind its middle. The padded
// straps in front of it go around the shoulders.
const panels={daypack:.085,assault:.095,ruck:.14}
const v=new T.Vector3(),w=new T.Vector3(),q=new T.Quaternion(),none=[]
function createFigure(look,{pickup,tools,mat:timberMaterial,squadPage}){
  const cut=sew(look),rig=createRig(look),group=new T.Group(),mat=survivorMaterial().make(),{person,squad}=mat.userData
  rig.sockets=cut.sockets;person.value.x=look==='male'?.3:1.4
  group.name='Teammate '+look;group.matrixAutoUpdate=false
  const mesh=new T.SkinnedMesh(cut.full,mat),skeleton=new T.Skeleton(Array(count).fill(null),Array.from({length:count},()=>new T.Matrix4()))
  // The rig writes finished matrices, so there are no bone objects to walk.
  skeleton.boneMatrices=rig.matrices;let fresh=true
  mesh.bindMode='detached';mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),2.1);mesh.bind(skeleton,new T.Matrix4())
  skeleton.computeBoneTexture();rig.matrices=skeleton.boneMatrices
  skeleton.update=()=>{if(fresh){skeleton.boneTexture.needsUpdate=true;fresh=false}}
  mesh.castShadow=mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;mesh.name='Teammate';group.add(mesh)

  // Everything carried is made the first time it is seen.
  const kit=new Map()
  function piece(key,make){
    if(!kit.has(key)){const o=make();o.matrixAutoUpdate=false;group.add(o);kit.set(key,o)}
    const o=kit.get(key);o.visible=true;return o
  }
  const centre=new Map()
  function gunModel(id,far){
    if(far)return piece('far '+id,()=>crudeGun(id))
    return piece('gun '+id,()=>{
      const o=pickup?.(id)
      if(!o)return crudeGun(id)
      const inner=o.children[0];centre.set(id,inner.position.clone().negate().multiplyScalar(.01))
      // The magazine of the gun in the hands comes out when it is reloaded.
      let mag=null,low=0
      inner.traverse(c=>{if(/magazine/i.test(c.name))mag??=c})
      if(!mag)for(const c of inner.children)if(c.isGroup){const b=new T.Box3().setFromObject(c),y=b.isEmpty()?0:b.min.y;if(y<low){low=y;mag=c}}
      o.userData.mag=mag
      inner.traverse(c=>{
        if(c.isMesh){c.receiveShadow=true;if(!c.material?.transparent)c.castShadow=true}
        c.updateMatrix();c.matrixAutoUpdate=false
      })
      return o
    })
  }
  function lay(o,p,turn,id,far){
    v.copy(p)
    const c=far?null:centre.get(id);if(c)v.add(w.copy(c).applyQuaternion(turn))
    o.matrix.compose(v,turn,w.setScalar(far||!c?1:.01));o.matrixWorldNeedsUpdate=true
  }
  const slot={p:new T.Vector3(),q:new T.Quaternion()},packs=new Map(),muzzle=new T.Vector3(),torch=new T.Vector3(),beam=new T.Vector3()
  let hurt=0,wet=0,colour=''
  function dress(view,{far=false,bare=false,dt=.016}={}){
    for(const o of kit.values())o.visible=false
    const g=rig.gun,held=g.id,seated=rig.weight.seat>.5
    if(held&&guns[held]&&!(seated&&!g.out)){
      const axe=held==='knife'&&g.out>.4&&tools&&view.axe
      const o=axe?piece(axe,()=>{
        const root=new T.Group(),tool=tools({id:axe})
        tool.rotation.set(-PI/2,0,.21,'ZXY')
        tool.position.set(.17,-.03,-.03).applyQuaternion(tool.quaternion)
        root.name='Teammate axe'
        root.add(tool)
        return root
      }):held==='knife'?piece(g.out>.4?'knife':'sheath',()=>knife(g.out<=.4)):gunModel(held,far)
      lay(o,g.p,g.q,held,far)
      const m=o.userData.mag
      if(m){
        const r=view.reload??-1
        if(r>=0&&r<1){m.position.copy(rig.magazine.position);m.rotation.copy(rig.magazine.rotation);m.updateMatrix();m.visible=r<.42||r>.47;o.userData.magMoved=true}
        else if(o.userData.magMoved){m.position.set(0,0,0);m.rotation.set(0,0,0);m.updateMatrix();m.visible=true;o.userData.magMoved=false}
      }
      if(isGun(held))muzzle.set(guns[held].muzzle+(isLong(held)?5:4),guns[held].bore,0).multiplyScalar(.01).applyQuaternion(g.q).add(g.p)
    }
    if(!seated){
      const slots=view.slots??none
      for(let i=0;i<slots.length;i++){
        const id=slots[i]
        if(!id||id===held)continue
        rig.carry(slot,id,view,i)
        lay(id==='knife'?piece('sheath',()=>knife(true)):gunModel(id,far),slot.p,slot.q,id,far)
      }
    }
    if(view.worn&&!seated&&!bare){
      const o=piece('pack '+view.worn,()=>{const g=new T.Group(),m=backpackModel(view.worn),b=new T.Box3().setFromObject(m);m.rotation.y=PI;m.position.y-=(b.min.y+b.max.y)*.5;m.position.z=-(panels[view.worn]??.09);m.updateMatrix();m.matrixAutoUpdate=false;g.add(m);g.userData.tall=b.max.y-b.min.y;return g})
      const c=plans[look].eye[1]/1.7
      // The back panel lies on the shoulder blades, whatever its height.
      v.set(0,(.115-(o.userData.tall-.42)*.32)*c,-.128*c);q.copy(rig.Q[H.chest])
      if(rig.pack>.02){
        // To look into it they swing it around to the front, open end up.
        const k=smooth(0,1,rig.pack),a=k*PI
        v.lerp(w.set(0,-.2-o.userData.tall*.5,-.2),k).applyAxisAngle(up,a);v.x+=.12*sin(a);q.multiply(q2.setFromAxisAngle(up,a))
      }
      v.applyQuaternion(rig.Q[H.chest]).add(rig.P[H.chest])
      o.matrix.compose(v,q,w.setScalar(c>.98?1:.94));o.matrixWorldNeedsUpdate=true
    }
    const load=rig.timber
    if(load.weight>.01&&!bare){
      const o=piece('carried timber',()=>{
        const model=shoulderLogs(timberMaterial)
        model.name='Teammate shoulder logs'
        return model
      })
      o.children[1].visible=load.second>.1
      // The survivor faces +Z and the source mesh faces -Z.
      q.copy(load.q).multiply(q2.setFromAxisAngle(up,PI))
      o.matrix.compose(load.p,q,w.setScalar(1));o.matrixWorldNeedsUpdate=true
    }
    if(rig.map>.8){
      const reading=!!view.reading
      const o=piece(reading?'note':view.crafting?'crafting':view.plans?'plans':'map',()=>sheet(view.plans)),paper=rig.paper
      const page=squadPage?.(view.plans,view.crafting,reading)
      if(page&&o.material.map!==page){o.material.map=page;o.material.color.set(0xffffff);o.material.needsUpdate=true}
      o.fold(paper.angles)
      o.matrix.compose(paper.p,paper.q,w.setScalar(paper.scale));o.matrixWorldNeedsUpdate=true
    }
    hurt+=(clamp(1-(view.health??100)/100)-hurt)*min(1,dt*3);person.value.y=hurt<.08?0:hurt
    wet+=((view.swimming||(view.waterDepth??0)>1?1:0)-wet)*min(1,dt*(view.swimming?3:.03));person.value.z=wet
    if(view.colour&&view.colour!==colour)squad.value.set(colour=view.colour)
    if(view.lamp){rig.point(torch,H.chest,cut.lamp);beam.set(cut.lampDir[0],cut.lampDir[1],cut.lampDir[2]).applyQuaternion(rig.Q[H.chest])}
    fresh=true
  }
  function weight(level){const g=level===0?cut.full:level===1?cut.middle:cut.far;if(mesh.geometry!==g)mesh.geometry=g}
  function settle(){group.matrix.copy(rig.W);group.matrixWorldNeedsUpdate=true}
  function dispose(){
    group.removeFromParent();skeleton.dispose();mat.dispose()
    for(const key of ['plans','map','crafting','note']){
      const sheet=kit.get(key)
      if(sheet){sheet.geometry.dispose();sheet.material.dispose()}
    }
  }
  return {look,group,mesh,mat,rig,dress,weight,settle,muzzle,torch,beam,dispose}
}
const q2=new T.Quaternion(),up=new T.Vector3(0,1,0)

export function createSurvivors(scene,land,{pickup,tools,wing,mat,squadPage}={}){
  const crew=new Map(),at=new T.Vector3(),to=new T.Vector3(),cars=new Set()
  let last=0
  function member(view){
    let m=crew.get(view.id)
    if(m&&m.figure.look!==view.look){m.figure.dispose();m.shade.mesh.removeFromParent();m.tag.dispose();m.flash.removeFromParent();m.torch.removeFromParent();if(m.wing)m.wing.group.removeFromParent();crew.delete(view.id);m=null}
    if(!m){
      const look=plans[view.look]?view.look:'male',figure=createFigure(look,{pickup,tools,mat,squadPage})
      const fl=flash(),tc=lens()
      fl.matrixAutoUpdate=false;tc.matrixAutoUpdate=false
      m={figure,shade:shade(scene,land),tag:tag(scene),flash:fl,torch:tc,wing:null,shot:9,roll:0,seen:-1}
      scene.add(figure.group,m.flash,m.torch);crew.set(view.id,m)
    }
    return m
  }
  function hide(m){
    m.figure.group.visible=m.shade.mesh.visible=m.flash.visible=m.torch.visible=false;m.tag.hide()
    if(m.wing)m.wing.group.visible=false
  }
  function update(views,camera,time,quality,seen){
    const dt=clamp(time-last,0,.1);last=time
    for(const m of crew.values())m.live=false
    for(const list of cars)list.length=0
    for(const view of views??none){
      if(!view||view.phase==='lost'||view.ready===false||!Number.isFinite(view.x+view.y+view.z))continue
      const m=member(view),{figure}=m,{rig,group}=figure
      m.live=true
      // The mirrors of a car leave out whoever sits in it.
      const home=view.vehicle?.model?.root?.userData
      if(home){cars.add(home.riders??=[]);home.riders.push(figure.group,m.tag.label,m.torch)}
      // Their parachute hangs over the eye like one's own.
      const open=view.phase==='chute'||(view.open??0)>.003&&(view.phase==='ground'||view.phase==='fall')?view.open??0:0
      if(open&&!m.wing&&wing)m.wing=wing()
      if(m.wing){
        if(open){
          m.wing.group.position.set(view.x,view.y,view.z);m.wing.group.rotation.set(0,view.yaw,(view.roll??0)*.53,'YXZ')
          m.wing.update(open,view.brakeL??0,view.brakeR??0,time)
        }else m.wing.group.visible=false
      }
      if(m.seen<time-.6)rig.reset()
      m.seen=time
      const d=at.set(view.x,view.y,view.z).distanceTo(camera.position),zoom=camera.projectionMatrix.elements[5]/1.45,near=d/zoom
      rig.pose(view,{land,time,wing:view.phase==='chute'&&open?m.wing:null,gaze:null,fingers:near<=22})
      figure.dress(view.colour?view:Object.assign(m.view??={},view,{colour:colours[view.id]??colours[0]}),{far:near>32,dt})
      figure.weight(near<(quality==='fast'||quality==='low'?5:8.5)?0:near<27?1:2)
      figure.settle();group.visible=true
      // Shade, name, light and flash live in the world, not on the body.
      const ground=view.phase==='ground',lying=rig.weight.down,facing=view.yaw+PI,level=view.y-1.68+.53*(view.crouch??0)
      m.shade.place(view.x,view.z,facing,level+.05,rig.feet,rig.lift,smooth(0,1,lying),ground&&!view.vehicle&&near<45?(1-smooth(.05,.35,view.waterDepth??0))*(1-smooth(.1,1.2,level-floorAt(land,view.x,view.z,level+.05)))*(1-smooth(35,45,near)):0)
      at.copy(rig.P[H.head]).applyMatrix4(rig.W)
      const over=view.phase==='fall'||view.swimming?.42:.4
      m.tag.place(view.name||'Survivor',colours[view.id]??colours[0],!!view.down,at.x,at.y+(view.down?.55:over),at.z,camera,time)
      if(view.phase==='cabin'&&d<6)m.tag.label.material.opacity*=.8
      flare(m,view,camera,d)
      const lit=view.lamp&&(ground||view.phase==='drive')&&!view.down&&near<140
      m.torch.visible=!!lit
      if(lit){
        m.torch.position.copy(figure.torch).applyMatrix4(rig.W);to.copy(figure.beam).transformDirection(rig.W)
        const facing=to.dot(at.copy(camera.position).sub(m.torch.position).normalize())
        m.torch.position.addScaledVector(at,.02)
        const s=smooth(-.05,.95,facing);m.torch.material.opacity=smooth(-.02,.3,facing);m.torch.scale.setScalar((.05+.3*s**3)*(1+.012*min(80,d)));m.torch.visible=facing>-.02
        if(m.torch.visible)m.torch.updateMatrix()
      }
    }
    for(const m of crew.values())if(!m.live){hide(m);m.figure.rig.reset()}
  }
  function flare(m,view,camera,d){
    const age=view.fireAge??9,gun=m.figure.rig.gun
    if(age<m.shot-.004||age<.02&&m.shot>.05)m.roll=Math.random()*tau
    m.shot=age
    const on=isGun(gun.id)&&gun.out>.6&&age<.055&&!view.down
    m.flash.visible=on
    if(!on)return
    m.flash.position.copy(m.figure.muzzle).applyMatrix4(m.figure.rig.W)
    const k=1-smooth(.012,.055,age),big={ak:.5,carbine:.42,mp5:.3,usp:.3,shotgun:.66,scout:.6}[gun.id]
    m.flash.material.rotation=m.roll;m.flash.material.opacity=.25+.75*k;m.flash.scale.setScalar(big*(.55+.45*k)*(1+.01*min(d,60)))
    m.flash.updateMatrix()
  }
  function reset(){for(const m of crew.values()){hide(m);m.figure.rig.reset();m.seen=-1};last=0}
  return {update,reset}
}

// ---- The studio
// `texture` holds linear light, like the picture of the valley before it goes
// through the lens. Whoever shows it still has to tone-map and encode it.
export function createStudio({pickup,environment}={}){
  const target=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:4,depthBuffer:true})
  target.texture.colorSpace=T.NoColorSpace;target.texture.generateMipmaps=false;target.texture.name='Operators'
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(22,1,.1,40)
  scene.environment=environment??null;scene.environmentIntensity=.32
  const key=new T.DirectionalLight(0xffeeda,3.5),rim=new T.DirectionalLight(0xbcd4ff,3.1),edge=new T.DirectionalLight(0xffd9a8,1.5),fill=new T.HemisphereLight(0xdfe6ea,0x4c4a3a,.85)
  key.castShadow=true;key.shadow.mapSize.setScalar(1024);key.shadow.radius=3;key.shadow.bias=-.0005;key.shadow.normalBias=.013
  scene.add(key,key.target,rim,rim.target,edge,edge.target,fill)
  // Floor and wall in one sheet with a soft bend, plain dark olive.
  const drop=new T.Mesh(sweep(),new T.MeshStandardMaterial({color:0x2b2f22,roughness:1,envMapIntensity:.4}));drop.receiveShadow=true;drop.matrixAutoUpdate=false;scene.add(drop)
  const flat={height:()=>0},people=[],clear=new T.Color(),viewport=new T.Vector4(),scissor=new T.Vector4(),eye=new T.Vector3(),sum=new T.Vector3()
  let shadowReady=false,lastSig=''
  function person(i,look){
    const old=people[i]
    if(old?.look===look)return old
    if(old){old.dispose()}
    const f=createFigure(look,{pickup});scene.add(f.group);people[i]=f;f.shade=0
    return f
  }
  function draw(renderer,{width=512,height=512,time=0,figures=none,crop=null,backdrop=true,updateShadow=true}={}){
    width=max(8,Math.round(width));height=max(8,Math.round(height))
    if(target.width!==width||target.height!==height)target.setSize(width,height)
    const n=min(4,figures.length),aspect=width/height
    for(let i=0;i<people.length;i++)if(people[i])people[i].group.visible=i<n
    // Frame everyone from head to boots, or one of them down to the chest.
    let left=0,right=0,tall=0,sig=n+'|'+crop+'|'+backdrop
    for(let i=0;i<n;i++){const x=(figures[i].x??0)*(n>1?.86:1);left=i?min(left,x):x;right=i?max(right,x):x;tall=max(tall,plans[figures[i].look]?.tall??1.8)}
    const bust=crop==='bust',look=plans[figures[0]?.look]??plans.male,mid=(left+right)/2
    const h=bust?.62:tall+.2,wide=bust?.52:right-left+(n>1?1.12:.92),fov=bust?17:21
    const need=max(h,wide/aspect),d=need/2/Math.tan(fov*PI/360)
    camera.fov=fov;camera.aspect=aspect
    const cy=bust?look.eye[1]-.085:(tall+.02)/2
    camera.position.set(mid+(bust?0:-.0),bust?cy+.02:cy+.12,d+(bust?0:.15));camera.lookAt(sum.set(mid,cy,0));camera.updateProjectionMatrix();camera.updateMatrixWorld()
    for(let i=0;i<n;i++){
      const f=figures[i],p=person(i,plans[f.look]?f.look:'male'),pose=f.pose??'stand'
      const x=(f.x??0)*(n>1?.86:1),yaw=f.yaw??0,long=isLong(f.weapon)
      const slots=p.slots??=(p.slots=[null,null,null,'knife'])
      slots[0]=long?f.weapon:null;slots[1]=null;slots[2]=f.weapon==='usp'?'usp':long?'usp':null;slots[3]='knife'
      const view=p.view??={};Object.assign(view,{id:i,look:p.look,name:'',x,z:n>1?-.16*((i%2)*2-1)*(n>2?1:.4):0,y:1.68,yaw:yaw+PI,pitch:0,vx:0,vy:0,vz:0,phase:'ground',phaseTime:9,time,down:false,reviving:false,grounded:true,
        crouch:0,sprint:0,aim:pose==='ready'?.42:0,move:0,inspect:0,draw:1,mapProgress:0,packProgress:0,lean:0,swimming:false,open:0,brakeL:0,brakeR:0,roll:0,dive:0,
        weapon:pose==='wait'?'knife':f.weapon??'ak',slots,worn:f.worn??null,reload:-1,fireAge:9,health:100,lamp:false,vehicle:null,seat:0,bob:0,lastStep:0,colour:f.colour??colours[i],calm:pose==='wait'})
      sig+='|'+p.look+','+pose+','+view.weapon+','+(view.worn??'')+','+Math.round(x*100)+','+Math.round(yaw*200)
      // Eyes meet the camera until the head has turned away.
      eye.set(camera.position.x-x,camera.position.y,camera.position.z-view.z).applyAxisAngle(v.set(0,1,0),-yaw)
      const away=Math.abs(wrap(Math.atan2(eye.x,eye.z)))
      if(p.weapon!==view.weapon||p.yaw===undefined||Math.abs(wrap(p.yaw-yaw))>.7||p.pose!==pose){p.rig.reset();p.weapon=view.weapon;p.pose=pose}
      p.yaw=yaw
      p.rig.pose(view,{land:flat,time:time+i*1.37,gaze:away<.85?eye:null,still:true})
      p.dress(view,{far:false});p.weight(n>1&&height<900?1:0);p.settle()
      const dim=1-.72*clamp(f.dim??0);p.mat.color.setScalar(dim)
    }
    // Light stays with the camera, so a figure that turns moves through it.
    key.position.set(mid-1.7,3.1,2.6);key.target.position.set(mid,1,0);rim.position.set(mid+2.1,2.5,-2.3);rim.target.position.set(mid,1.1,0);edge.position.set(mid-2.4,1.5,-1.6);edge.target.position.set(mid,1.1,0)
    const reach=max(1.25,(right-left)/2+1.1);Object.assign(key.shadow.camera,{left:-reach,right:reach,top:1.5,bottom:-1.5,near:.5,far:9});key.shadow.camera.updateProjectionMatrix()
    drop.visible=backdrop
    const needShadow=!shadowReady||updateShadow||sig!==lastSig
    if(needShadow){shadowReady=true;lastSig=sig}
    // Leave the renderer exactly as it was.
    const prevTarget=renderer.getRenderTarget(),prevAuto=renderer.autoClear,prevAlpha=renderer.getClearAlpha(),prevTest=renderer.getScissorTest()
    const prevTone=renderer.toneMapping,prevExp=renderer.toneMappingExposure
    const sm=renderer.shadowMap,prevOn=sm.enabled,prevEach=sm.autoUpdate,prevDue=sm.needsUpdate,prevType=sm.type
    renderer.getClearColor(clear);renderer.getViewport(viewport);renderer.getScissor(scissor)
    renderer.toneMapping=T.NoToneMapping;renderer.autoClear=true;sm.enabled=true;sm.autoUpdate=false;sm.needsUpdate=needShadow
    renderer.setScissorTest(false);renderer.setRenderTarget(target);renderer.setClearColor(0x000000,0)
    renderer.render(scene,camera)
    renderer.setRenderTarget(prevTarget);renderer.setClearColor(clear,prevAlpha);renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(prevTest)
    renderer.autoClear=prevAuto;renderer.toneMapping=prevTone;renderer.toneMappingExposure=prevExp
    sm.enabled=prevOn;sm.autoUpdate=prevEach;sm.needsUpdate=prevDue;sm.type=prevType
    return target.texture
  }
  let prepared=false
  function prepare(renderer){
    if(prepared)return Promise.resolve()
    prepared=true
    // Dress the 4 squad slots once so every studio figure & weapon shader
    // compiles in parallel with the rest of world.prepare().
    const looks=['male','female','male','female'],weapons=['ak','shotgun','carbine','mp5']
    for(let i=0;i<4;i++){
      const p=person(i,looks[i]),w=weapons[i],slots=p.slots??=(p.slots=[null,null,null,'knife'])
      slots[0]=w;slots[1]=null;slots[2]='usp';slots[3]='knife'
      const view=p.view??={};Object.assign(view,{id:i,look:p.look,name:'',x:i-1.5,z:0,y:1.68,yaw:PI,pitch:0,vx:0,vy:0,vz:0,phase:'ground',phaseTime:9,time:0,down:false,reviving:false,grounded:true,
        crouch:0,sprint:0,aim:0,move:0,inspect:0,draw:1,mapProgress:0,packProgress:0,lean:0,swimming:false,open:0,brakeL:0,brakeR:0,roll:0,dive:0,
        weapon:w,slots,worn:i===0?'daypack':null,reload:-1,fireAge:9,health:100,lamp:false,vehicle:null,seat:0,bob:0,lastStep:0,colour:colours[i],calm:false})
      p.rig.pose(view,{land:flat,time:i*1.37,gaze:null,still:true})
      p.dress(view,{far:false});p.weight(0);p.settle();p.group.visible=true
    }
    const prevTarget=renderer.getRenderTarget(),prevTone=renderer.toneMapping,prevShadow=renderer.shadowMap.enabled
    renderer.toneMapping=T.NoToneMapping;renderer.shadowMap.enabled=true;renderer.setRenderTarget(target)
    const job=renderer.compileAsync?renderer.compileAsync(scene,camera):Promise.resolve(renderer.compile(scene,camera))
    renderer.setRenderTarget(prevTarget);renderer.toneMapping=prevTone;renderer.shadowMap.enabled=prevShadow
    return job
  }
  return {scene,camera,texture:target.texture,draw,prepare}
}
function sweep(){
  const path=[[0,9],[0,-1.4]];for(let i=1;i<=8;i++){const a=i/8*PI/2;path.push([1.1-1.1*cos(a),-1.4-1.1*sin(a)])}path.push([7,-2.5])
  const g=new T.PlaneGeometry(18,1,24,path.length-1),p=g.attributes.position
  path.forEach(([y,z],j)=>{for(let i=0;i<=24;i++)p.setXYZ(j*25+i,(i/24-.5)*18,y,z)})
  g.computeVertexNormals();return g
}
