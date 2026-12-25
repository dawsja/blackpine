import * as T from 'three'
import {smooth,clamp,lerp} from './land.js'
import {builder,joint,trouserLeg,boot,pivots,shirt,pants,leather,trim,outer} from './figure.js'
import {suit,parent,offsets,unbind,stride,joints} from './infected-rig.js'
import {createStride,fitStep} from './survivor-stride.js'
import {createLimbSolver} from './survivor-frame.js'
import {plantLeg} from './infected-gait.js'
import {floorAt} from './footing.js'
import {fatigues} from './camo.js'
import {seats} from './seats.js'
import {ladderBoot,localPhase,railDepth} from './ladder-grip.js'

// What the player sees of themselves: trousers, boots, belt and chest rig.
// The hands and sleeves are drawn separately and closer to the eye.
const {sin,cos,PI,abs,max,min,sign,hypot}=Math
const tau=2*PI,rot=0,chest=1
const rig=[1,.97,.88],dark=[.42,.42,.4]

export function bodyGeometry(){
  const b=builder(true),{sheet,rings,tube}=b
  const spine=p=>[rot,chest,smooth(.95,1.129,p[1])]
  const torso=rings([
    [.9,0,-.004,.178,.121,.126],[.95,0,-.004,.176,.12,.123],[1.02,0,-.004,.168,.114,.112],
    [1.09,0,-.003,.163,.112,.106],[1.16,0,-.002,.168,.118,.108],[1.23,0,0,.177,.125,.114],
    [1.3,0,0,.187,.13,.12],[1.35,0,-.004,.193,.128,.122],[1.39,0,-.01,.196,.117,.117],
    [1.42,0,-.013,.19,.1,.106],[1.44,0,-.015,.168,.087,.096],[1.458,0,-.015,.13,.075,.085],[1.47,0,-.013,.09,.064,.074]
  ])
  const at=(a,y,out=0)=>{
    const q=torso(a,clamp((y-.9)/.57)**.985,.9),l=hypot(q[0],q[2])
    return [q[0]+q[0]/l*out,y,q[2]+q[2]/l*out]
  }
  sheet({nu:32,nv:20,type:shirt,tile:'coat',bone:spine,shape:(u,v)=>torso((u-.5)*tau,v,.9),
    map:(u,v)=>[u,clamp((.9+.57*v-.88)/.62)],tint:(p,u,v)=>1-.25*smooth(.93,1,v)})
  // Collar, turned up around a dark lining.
  sheet({nu:22,nv:4,type:shirt,smoothed:true,bone:chest,tint:(p,u,v)=>[1,.96,.8,.42,.12][Math.round(v*4)],
    shape:(u,v)=>{const a=(u-.5)*tau,k=[0,.55,1,.7,.1][Math.round(v*4)],r=[.098,.087,.081,.074,.066][Math.round(v*4)]
      return [sin(a)*r,1.446+.047*k-.02*max(0,cos(a))**2,-.012+cos(a)*r*.86]}})

  // Undershirt and the base of the neck close the opening.
  sheet({nu:16,nv:3,type:trim,smoothed:true,bone:chest,tint:(p,u,v)=>v<.7?[.028,.03,.026]:[.16,.105,.075],
    shape:(u,v)=>{const a=(u-.5)*tau,j=Math.round(v*3),r=[.1,.07,.054,.0005][j];return [sin(a)*r,[1.425,1.45,1.468,1.475][j]-.012*cos(a),-.012+cos(a)*r*.9]}})

  // Webbing panel with four magazine pouches, a flap over each.
  const panel=1.24
  sheet({nu:28,nv:16,wrap:false,type:outer,tile:'tee',depth:.4,map:(u,v)=>[.3+.4*u,.35+.35*v],bone:spine,smoothed:true,
    // Rows of webbing, bound in dark tape.
    tint:(p,u,v)=>rig.map(k=>k*(v<.04||v>.96||u<.02||u>.98?.35:Math.round(v*16)%4<2?.62:.86)),
    shape:(u,v)=>at((u-.5)*2*panel,lerp(1.075,1.315,v),.012+.004*sin(v*PI))})
  const box=(a,y0,y1,wide,deep,bone,tint,type=outer,lift=.012)=>{
    const c=cos(a),s=sin(a)
    sheet({nu:18,nv:7,type,smoothed:true,bone,tile:'sleeve',depth:.35,map:(u,v)=>[u,.25+.4*v+.1*a],
      tint:(p,u,v)=>tint.map(k=>k*[.3,.42,.7,.8,.85,.8,.45,.35][Math.round(v*7)]*(1-.25*(Math.round(u*18)%9===2||Math.round(u*18)%9===7))),
      shape:(u,v)=>{
        const t=u*tau,e=k=>sign(k)*abs(k)**.42,j=Math.round(v*7),k=[.02,.9,1,1,1,1,.92,.02][j],y=lerp(y0,y1,[0,.02,.08,.35,.65,.92,.985,1][j])
        const mid=at(a,(y0+y1)/2,lift+deep*.5),x=e(cos(t))*wide*.5*k,z=e(sin(t))*deep*.5*k
        return [mid[0]-c*x+s*z,y,mid[2]+s*x+c*z]
      }})
  }
  for(const a of [-.78,-.27,.27,.78]){
    box(a,1.085,1.235,.073,.034,spine,rig)
    // The flap wraps over the top and down the front, held by a tab.
    const c=cos(a),s=sin(a),mid=at(a,1.16,.012)
    sheet({nu:8,nv:6,wrap:false,type:outer,smoothed:true,bone:spine,tile:'sleeve',depth:.3,map:(u,v)=>[.3+.3*u,.3+.2*v+.1*a],
      tint:(p,u,v)=>rig.map(k=>k*(v>.9||u<.01||u>.99?.36:.9)),
      shape:(u,v)=>{
        const j=Math.round(v*6),z=[-.002,.012,.028,.0375,.039,.0385,.0375][j],y=[1.243,1.2445,1.2425,1.234,1.215,1.196,1.184][j],x=(.5-u)*.079
        return [mid[0]+c*-x+s*z,y,mid[2]+s*x+c*z]
      }})
    tube([[mid[0]+s*.0405,1.2,mid[2]+c*.0405,.0045,.5],[mid[0]+s*.041,1.172,mid[2]+c*.041,.0045,.5]],5,spine,trim,[.05,.05,.045])
  }
  // Shoulder straps with ladder buckles and a radio on the left one.
  for(const s of [-1,1]){
    sheet({nu:3,nv:18,wrap:false,type:outer,smoothed:true,bone:chest,tint:(p,u,v)=>rig.map(k=>k*(u<.01||u>.99?.4:.8)),
      shape:(u,v)=>{
        const over=v*PI,x=s*(lerp(.088,.112,sin(over))+(u-.5)*.047),y=1.3+.158*sin(over)**.8-(v>.5?.0:0),front=cos(over)
        const surface=at(Math.atan2(x,front*.12),min(1.43,y),0)
        return [x,y+.006,front>0?max(front*.128,surface[2]*front*1.08)+.006:front*.118-.012]
      }})
    tube([[s*.071,1.345,.133,.003],[s*.071,1.322,.136,.003],[s*.115,1.322,.125,.003],[s*.115,1.345,.122,.003],[s*.071,1.345,.133,.003]],5,chest,trim,[.05,.05,.045])
  }
  box(-.72,1.325,1.415,.052,.03,chest,dark,leather,.004)
  tube([[-.135,1.41,.088,.0032],[-.142,1.47,.085,.0026],[-.15,1.56,.072,.0016]],5,chest,trim,[.03,.03,.03])

  // Belt with a buckle and small pouches, trousers, holster on the thigh.
  sheet({nu:26,nv:3,type:leather,bone:rot,tint:.5,shape:(u,v)=>at((u-.5)*tau,lerp(.918,.965,v),.007+.003*sin(v*PI))})
  tube([[-.027,.92,.133,.0036],[-.027,.962,.132,.0036],[.027,.962,.132,.0036],[.027,.92,.133,.0036],[-.027,.92,.133,.0036]],5,rot,trim,[.08,.08,.07])
  for(const [a,w] of [[-1.05,.06],[-1.7,.075],[1.05,.055],[2.5,.08]])box(a,.888,.972,w,.034,rot,dark,outer,.008)
  for(const s of [-1,1]){
    const l=trouserLeg(b,s,{tile:'cargo',wide:1.05,fine:true,cuff:false}),leg=s<0?7:13,knee=joint(leg,.51,.081)
    boot(b,l,s,leg+2,0,true)
    // Knee pads: a soft cup under a ribbed shell.
    for(const shell of [0,1])sheet({nu:12,nv:9,wrap:false,type:shell?leather:outer,smoothed:true,bone:shell?p=>[leg,leg+1,.25+.75*smooth(.6,.5,p[1])]:knee,
      tint:(p,u,v)=>shell?(abs(v-.5)<.32&&Math.round(v*9)%2?.24:.34):[.36,.35,.28],
      shape:(u,v)=>{
        const a=(u-.5)*(shell?2.05:2.5),y=lerp(shell?.442:.425,shell?.572:.588,v),rim=smooth(0,.14,min(v,1-v,u,1-u)*1.05)
        const out=(shell?.0785:.0735)+(shell?.0085:.004)*rim+.004*cos((v-.5)*PI)
        return [l+sin(a)*out*(.95-.05*(v-.5)),y,.004+cos(a)*out*1.03]
      }})
    for(const y of [.452,.56])sheet({nu:14,nv:1,type:outer,bone:knee,tint:[.3,.3,.24],shape:(u,v)=>{const a=(u-.5)*tau;return [l+sin(a)*.0725,y+v*.022,-.001+cos(a)*.077]}})
    if(s>0){
      const x=l+.099
      for(const y of [.665,.735])sheet({nu:16,nv:1,type:outer,bone:leg,tint:[.3,.3,.24],shape:(u,v)=>{const a=(u-.5)*tau;return [l+sin(a)*.0945,y+v*.024,.002+cos(a)*.098]}})
      sheet({nu:12,nv:8,type:leather,smoothed:true,bone:leg,tint:(p,u,v)=>.32+.12*v,shape:(u,v)=>{
        const t=u*tau,e=k=>sign(k)*abs(k)**.5,k=v<.01||v>.99?.05:1,w=lerp(.024,.041,v)
        return [x+e(cos(t))*.019*k,lerp(.6,.79,v),.012+e(sin(t))*w*k]
      }})
      // The grip of the sidearm stands out of it.
      sheet({nu:8,nv:4,type:trim,smoothed:true,bone:leg,tint:[.035,.035,.037],shape:(u,v)=>{
        const t=u*tau,k=v>.99?.05:1
        return [x+cos(t)*.0135*k,lerp(.775,.862,v),.004-.034*v+sin(t)*.023*k]
      }})
    }
  }
  return b.finish()
}

// Soft shade under the hips and both soles. It follows the ground.
function footShade(scene,land){
  const n=7,geometry=new T.PlaneGeometry(1.5,1.5,n-1,n-1).rotateX(-PI/2),flat=geometry.attributes.position.array.slice()
  geometry.attributes.position.setUsage(T.DynamicDrawUsage)
  const soles=[new T.Vector3(),new T.Vector3()],gridY=new Float32Array(n*n)
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    uniforms:{left:{value:soles[0]},right:{value:soles[1]},dim:{value:1}},
    vertexShader:'varying vec2 at;void main(){at=(uv-.5)*vec2(1.5,-1.5);gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 at;uniform vec3 left,right;uniform float dim;
      float sole(vec3 f){vec2 p=(at-f.xy)*vec2(7.5,3.6);return exp(-dot(p,p))*f.z;}
      void main(){
        float d=dot(at,at),a=.42*exp(-d*7.)*(1.-smoothstep(.3,.55,d))+.5*max(sole(left),sole(right));
        gl_FragColor=vec4(.006,.005,.007,a*dim);
      }`}))
  mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.visible=false;mesh.name='Player contact shadow'
  scene.add(mesh)
  let lx=NaN,lz=NaN,lyaw=NaN,ly=NaN
  return {mesh,place(a,feet,dim){
    if(abs(a.x-lx)>.004||abs(a.z-lz)>.004||abs(a.yaw-lyaw)>.004||abs(a.y-ly)>.004){
      lx=a.x;lz=a.z;lyaw=a.yaw;ly=a.y
      const p=geometry.attributes.position,arr=p.array,s=sin(a.yaw),c=cos(a.yaw)
      let minH=Infinity,maxH=-Infinity
      for(let r=0;r<n;r+=2)for(let k=0;k<n;k+=2){
        const i=r*n+k,o=i*3,x=flat[o],z=flat[o+2],X=a.x+c*x+s*z,Z=a.z-s*x+c*z
        const h=floorAt(land,X,Z,a.y)+.014
        gridY[i]=h;arr[o]=X;arr[o+1]=h;arr[o+2]=Z
        if(h<minH)minH=h;if(h>maxH)maxH=h
      }
      const steep=maxH-minH>.25
      for(let r=0;r<n;r++)for(let k=0;k<n;k++){
        if(((r|k)&1)===0)continue
        const i=r*n+k,o=i*3,x=flat[o],z=flat[o+2],X=a.x+c*x+s*z,Z=a.z-s*x+c*z
        let h
        if(steep)h=floorAt(land,X,Z,a.y)+.014
        else if((r&1)===0)h=(gridY[i-1]+gridY[i+1])*.5
        else if((k&1)===0)h=(gridY[i-n]+gridY[i+n])*.5
        else h=(gridY[i-n-1]+gridY[i-n+1]+gridY[i+n-1]+gridY[i+n+1])*.25
        arr[o]=X;arr[o+1]=h;arr[o+2]=Z
      }
      p.needsUpdate=true
    }
    // A lifted boot loses its shade.
    soles[0].set(feet[0].x,feet[0].z+.055,1-smooth(.12,.4,feet[0].y))
    soles[1].set(feet[1].x,feet[1].z+.055,1-smooth(.12,.4,feet[1].y))
    mesh.material.uniforms.dim.value=dim
  }}
}

const USED_BONES=[0,1,7,8,9,13,14,15]

export function createBody(scene,land){
  const data=new Float32Array(stride),palette=new T.DataTexture(data,stride/4,1,T.RGBAFormat,T.FloatType)
  const dye=new T.Color()
  ;[0xffffff,0xffffff,0x6a6448,0x9f9b88,0x2b241d].forEach((c,i)=>{
    dye.set(c);data.set([dye.r,dye.g,dye.b],(joints+i)*4)
    data[(joints+i)*4+3]=[.105,.076,.05,1,1][i]
  })
  const geometry=bodyGeometry()
  const info=new T.InstancedBufferAttribute(new Float32Array([0,0,.3,6]),4)
  geometry.setAttribute('survivor',info)
  const mesh=new T.InstancedMesh(geometry,suit(palette,fatigues()),1)
  mesh.name='Player body';mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.visible=false
  mesh.matrixAutoUpdate=false
  scene.add(mesh)
  const shade=footShade(scene,land)

  const m=Array.from({length:parent.length},()=>new T.Matrix4())
  for(let i=0;i<m.length;i++)m[i].toArray(data,i*16)
  const q=new T.Quaternion(),euler=new T.Euler(),local=new T.Matrix4(),one=new T.Vector3(1,1,1),v=new T.Vector3(),root=new T.Matrix4()
  const seat=new T.Matrix4(),about=new T.Matrix4().makeRotationY(PI)
  const a={x:0,y:0,z:0,yaw:0}
  function bone(id,x=0,y=0,z=0,origin=offsets[id]){
    q.setFromEuler(euler.set(x,y,z,'YXZ'));local.compose(origin,q,one)
    if(id)m[id].multiplyMatrices(m[parent[id]],local);else m[0].copy(local)
  }
  const still=[{x:-.115,y:.1,z:.06,pitch:0},{x:.115,y:.1,z:-.04,pitch:0}]

  // Same foot contacts as the full figure. Only the torso offset changes
  // here so looking down through the camera never exposes the open collar.
  const gait=createStride(1,.093,.18),{limb2,u1,u2,hinge,joint:knee,end}=createLimbSolver()
  const hip=new T.Vector3(),pole=new T.Vector3(),forward=new T.Vector3()
  function walk(s,dt){
    const crouch=s.crouch,lean=s.lean,down=smooth(-.45,-1.25,s.pitch)
    a.yaw=s.yaw+PI
    a.y=s.y-1.68+crouch*.53
    // Sample the ground under the drawn boots, including the camera
    // clearance on stairs. A fixed offset also keeps sway off the soles.
    const behind=.16+.17*down+.213*crouch
    a.x=s.x-sin(a.yaw)*behind-.13*lean*cos(s.yaw)
    a.z=s.z-cos(a.yaw)*behind+.13*lean*sin(s.yaw)
    const {feet,sway,yaw,weight,drive,jog,fast,drop,ground,setback}=gait.update(s,land,dt,a)
    const pitch=.055+.48*crouch+.05*jog+.07*fast,twist=yaw-.098*drive
    const x=sway*cos(yaw),z=setback-sway*sin(yaw)
    let y=.927+ground-drop
    bone(0,pitch,twist,.045*weight,v.set(x,y,z))
    for(const f of feet){
      hip.copy(offsets[f.side>0?13:7]).applyMatrix4(m[0])
      y=min(y,.927+ground-drop-fitStep(hip,f,.834))
    }
    m[0].setPosition(x,gait.support(y-ground,dt)+ground,z)
    bone(1,.02+.26*crouch-.1*down+.012*sin(s.time*1.7),-.72*twist+.04*drive,-.06*weight-.07*lean)
    for(const f of feet){
      const leg=f.side>0?13:7,angle=yaw+f.side*(.08+.17*crouch)
      hip.copy(offsets[leg]).applyMatrix4(m[0])
      limb2(hip,v.set(f.x,f.y,f.z),.417,.417,pole.set(sin(angle),.08,cos(angle)))
      m[leg].makeBasis(hinge,u1.negate(),forward.crossVectors(hinge,u1)).setPosition(hip)
      m[leg+1].makeBasis(hinge,u2.negate(),forward.crossVectors(hinge,u2)).setPosition(knee)
      m[leg+2].makeRotationFromEuler(euler.set(f.pitch,f.yaw,0,'YXZ')).setPosition(end)
    }
    root.compose(v.set(a.x,a.y,a.z),q.setFromEuler(euler.set(0,a.yaw,0)),one)
    shade.place(a,feet,s.grounded?1-smooth(.02,.3,s.waterDepth??0):0)
  }
  const steps=[{},{}]
  function climb(s,p){
    const base=s.y-1.68,height=base-p.y,dx=s.x-p.x,dz=s.z-p.z
    const depth=dx*p.nx+dz*p.nz-railDepth,across=dx*p.nz-dz*p.nx
    const shift=.022*sin((height-.21)*tau/.6),phase=localPhase(s,height)
    let y=.916
    bone(0,.055,0,shift,v.set(shift,y,-.179))
    for(let i=0;i<2;i++){
      const f=ladderBoot(steps[i],height,i?1:-1,.089,depth,across,phase)
      hip.copy(offsets[i?13:7]).applyMatrix4(m[0])
      const d=(hip.x-f.x)**2+(hip.z-f.z)**2
      y=min(y,.916+f.y-hip.y+Math.sqrt(max(.04,.832**2-d)))
    }
    m[0].setPosition(shift,y,-.179)
    bone(1,-.09,0,-shift)
    for(let i=0;i<2;i++){
      const f=steps[i],leg=i?13:7
      hip.copy(offsets[leg]).applyMatrix4(m[0])
      limb2(hip,v.set(f.x,f.y,f.z),.417,.417,pole.set(i?1.17:-1.17,.08,1))
      m[leg].makeBasis(hinge,u1.negate(),forward.crossVectors(hinge,u1)).setPosition(hip)
      m[leg+1].makeBasis(hinge,u2.negate(),forward.crossVectors(hinge,u2)).setPosition(knee)
      m[leg+2].makeRotationFromEuler(euler.set(f.pitch,f.yaw,0,'YXZ')).setPosition(end)
    }
    root.compose(v.set(s.x,base,s.z),q.setFromEuler(euler.set(0,s.ladder.yaw+PI,0)),one)
  }
  function legs(feet){
    for(const side of [-1,1]){
      const leg=side<0?7:13
      bone(leg,0,side*.06,0);bone(leg+1);bone(leg+2)
      plantLeg(m,leg,feet[side<0?0:1],side,1,offsets)
    }
  }
  const sitCache={kind:null,seat:-1,gas:-1,stop:-1}
  function sit(s,car){
    // Seat, pedals and heels in the frame of the car. The wheel arch leaves
    // the left boot flat, the right one works the throttle.
    const kind=car.kind??'jeep',seatIdx=s.seat??0
    const {hip,floor,feet}=seats[kind][seatIdx],driving=!(seatIdx>0)
    const gas=driving?max(0,car.throttle??0):0,stop=driving&&car.brake?1:0
    seat.makeTranslation(hip[0],0,hip[2])
    root.multiplyMatrices(car.model.root.matrixWorld,seat).multiply(about)
    if(sitCache.kind===kind&&sitCache.seat===seatIdx&&abs(sitCache.gas-gas)<1e-4&&sitCache.stop===stop)return false
    sitCache.kind=kind;sitCache.seat=seatIdx;sitCache.gas=gas;sitCache.stop=stop
    bone(0,-.33,0,0,v.set(0,hip[1],0));bone(1,-.04,0,0)
    still[0].x=-.19;still[0].y=floor+.1;still[0].z=feet;still[0].pitch=-.1
    still[1].x=.13-.08*stop;still[1].y=floor+.11;still[1].z=feet+.01-.02*stop;still[1].pitch=driving?-.36+.24*max(gas,stop):-.1
    legs(still)
    return true
  }
  // Bending the head carries the eyes forward, out over the chest. Without
  // that they would hang above the open collar and look down the neck.
  const nod=pitch=>smooth(-.3,-1.2,pitch)
  function glide(s){
    // Slung in the harness: leant back, thighs forward, boots dangling. The
    // legs trail behind a turn and come up a little under the brakes.
    const t=s.time,down=nod(s.pitch),facing=s.yaw+PI,behind=.16+.2*down,roll=s.roll??0
    const brake=((s.brakeL??0)+(s.brakeR??0))*.5,sway=.028*sin(t*1.1)
    bone(0,-.2+.03*sin(t*.9),0,0,v.set(0,.9,.03));bone(1,-.05-.05*down,0,0)
    for(const side of [-1,1]){
      const f=still[side<0?0:1],p=t*1.1+side*1.5
      // Nearly straight, or the knees would hide the boots from above.
      f.x=side*(.165+.012*sin(p))+.16*roll;f.y=.21+.05*brake+.03*side+.016*sin(p*.7)
      f.z=.485+.05*brake+sway+.045*side;f.pitch=-.12+.06*sin(p)
    }
    legs(still)
    root.compose(v.set(s.x-sin(facing)*behind,s.y,s.z-cos(facing)*behind),q.setFromEuler(euler.set(0,facing,roll*.5,'YXZ')),one)
    // Swings below the eye, not above the boots.
    root.multiply(local.makeTranslation(0,-1.66,0))
  }
  function swim(s){
    // Treading water.
    const t=s.time,dive=clamp(max(s.swimSpeed??0,s.swimSprint??0))
    const behind=.16+.2*nod(s.pitch)*(1-dive),facing=s.yaw+PI
    bone(0,.12,0,0,v.set(0,.905,0));bone(1,-.06,0,0)
    for(const side of [-1,1]){
      const f=still[side<0?0:1],p=t*3.4+side*1.5
      f.x=side*(.19+.07*sin(p));f.y=.3+.07*cos(p);f.z=.2+.16*cos(p)+.03*side;f.pitch=.5
    }
    legs(still)
    root.compose(v.set(s.x-sin(facing)*behind,s.y-1.66,s.z-cos(facing)*behind),q.setFromEuler(euler.set(0,facing,(s.roll??0)*.5,'YXZ')),one)
    if(dive>.01){
      // Swimming forward lays the body out flat behind the eye.
      local.makeTranslation(0,1.5,0).multiply(seat.makeRotationX(1.35*dive)).multiply(seat.makeTranslation(0,-1.5,0))
      root.multiply(local)
    }
  }
  function update(s,camera,dt){
    const car=s.vehicle,ground=s.phase==='ground'
    // Nothing of the body can be in view unless the player looks down
    // (including in vehicles, where knees/rig lie >44° below eye level).
    const wanted=s.health>0&&!s.down&&(car?s.pitch<-.15:(ground||s.phase==='chute')&&s.pitch<-.3)
    mesh.userData.show=!!wanted;shade.mesh.userData.show=wanted&&ground&&!car&&!s.swimming&&!s.ladder
    if(!wanted||car||!ground||s.swimming||s.ladder)gait.reset()
    if(!wanted)return
    let bonesDirty=true
    if(car)bonesDirty=sit(s,car)
    else{
      sitCache.kind=null
      const rail=ground&&s.ladder&&s.build?.pieces.get(s.ladder.id)
      if(rail)climb(s,rail)
      else if(ground&&!s.swimming)walk(s,dt)
      else if(ground)swim(s)
      else glide(s)
    }
    if(bonesDirty){
      for(let k=0;k<USED_BONES.length;k++){const i=USED_BONES[k];m[i].multiply(unbind[i]).toArray(data,i*16)}
      palette.needsUpdate=true
    }
    mesh.setMatrixAt(0,root);mesh.instanceMatrix.needsUpdate=true
    const hurt=clamp(1-s.health*.01)
    if(hurt!==info.array[1]){info.array[1]=hurt;info.needsUpdate=true}
  }
  // Only the eye sees the body. Water and mirrors would show it headless.
  return {update,mesh,show(on){const v=on&&!!mesh.userData.show;mesh.visible=v;shade.mesh.visible=on&&!!shade.mesh.userData.show}}
}
