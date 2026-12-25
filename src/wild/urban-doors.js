import * as T from 'three'
import {masonry,finishId as mat} from './urban-batch.js'

const {abs,sin,cos,PI,max,min,hypot}=Math
const noop=()=>{},updateWorld=T.Object3D.prototype.updateMatrixWorld
const steel=0x535956,brass=0xae8959
const leaves=new Map()
const planks=new Map()
let doorClock=0,hasDoorClock=false
export function setDoorClock(t){doorClock=t;hasDoorClock=true}
export function resetDoorClock(){doorClock=0;hasDoorClock=false}

// A single draw per level includes both sides of the opening. Timber
// overlaps the jambs, with the nails driven into the frame on each end.
// Geometry is allocated only for doors the player actually reinforces.
function plankPair(material,width,h,index){
  const key=[width,h,index].join('-')
  let geometry=planks.get(key)
  if(!geometry){
    const k=masonry(),length=width+[.247,.281,.226][index]
    const angle=[-.091,.142,.073][index]
    const offset=h*[.611,.303,.822][index]
    const center=width*.5+[-.021,.014,-.006][index]
    const oak=[0xc39360,0x967148,0xbe966b][index]
    const edge=[0xa17245,0x755138,0x946940][index]
    const radius=[.096,.089,.074][index]
    const l=-length*.5,r=length*.5
    for(const sign of [-1,1]){
      const front=.213*sign,back=.17*sign
      // Chipped sawn ends, worn bevels, and one continuous strip of
      // photographed plank grain across the face.
      const panel=(a,b,c,d,tint,m=30,u=1,v=1)=>{
        if(sign>0)k.panel(a,b,c,d,m,tint,.84,1,u,v)
        else k.panel(b,a,d,c,m,tint,.84,1,u,v)
      }
      const t=radius-.008
      panel([l,-t,front],[r,-t,front],[r,t,front],[l,t,front],oak,5,.59+index*.055,.064)
      panel([l,-radius,back],[r,-radius,back],[r,-t,front],[l,-t,front],edge)
      panel([l,t,front],[r,t,front],[r,radius,back],[l,radius,back],oak)
      panel([l,-t,front],[l,t,front],[l,radius,back],[l,-radius,back],edge)
      panel([r,t,front],[r,-t,front],[r,-radius,back],[r,radius,back],edge)
      panel([r,-radius,back],[l,-radius,back],[l,radius,back],[r,radius,back],edge,5,.63,.062)
      for(const end of [-1,1]){
        for(let j=0;j<3;j++){
          const x=end<0?l:r,y=t*(j-1)*.53
          const z=front+sign*.001
          const depth=.057+.019*((index+j*5+end+1)%4)
          const tip=[x-end*depth,y+.007,z]
          const a=[x,y-.003,z],b=[x,y+.004,z]
          if(end<0)panel(a,tip,tip,b,0x523a26)
          else panel(tip,a,b,tip,0x523a26)
        }
        for(const j of [-1,1]){
          const x=end*(width*.5+.042)/cos(angle)+j*.013+width*.5-center
          const y=j*t*.54
          const head=front+sign*(.006+(j+end+2)*.001)
          const cap=(z,size,tint)=>{
            const p=[x,y,z]
            const rim=i=>[x+size*cos(i*PI*.25),y+size*sin(i*PI*.25),z]
            for(let i=0;i<8;i++)panel(p,rim(i),rim(i+1),p,tint)
          }
          cap(front+.0017*sign,.018,0x674329)
          k.pipe([x,y,front],[x,y,head],.0095,0x46443d,8,.014)
          cap(head,.014,0x92918a)
          cap(head+.0007*sign,.009,0x5e5c52)
        }
      }
    }
    geometry=k.finish(new T.Group(),material,'Barricade').geometry
    // The grain comes from three different courses in the siding chart.
    const uv=geometry.attributes.uv
    for(let i=0;i<uv.count;i++){
      const u=uv.getX(i),v=uv.getY(i)
      if(u>.25&&u<.5&&v>.5&&v<.75)uv.setXY(i,u+.031*index,v+[.022,.087,.149][index])
    }
    geometry.rotateZ(angle).translate(center,offset,0)
    planks.set(key,geometry)
  }
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Barricade course '+(index+1)
  mesh.castShadow=mesh.receiveShadow=true
  mesh.userData.shotSurface=false
  mesh.matrixAutoUpdate=false
  return mesh
}

// Leaf dimensions are shared by all doorways of a given type. The
// coordinate origin is the left jamb, viewed from the street.
function leaf(material,width,h,kind,paint){
  const key=[kind,width,h,paint].join('-')
  let geometry=leaves.get(key)?.near
  const home=kind==='home'||kind==='lodge',steelDoor=kind==='dock'
  if(!geometry){
    const w=width-.025,c=w*.5,k=masonry()
    const frame=home?0x524133:steelDoor?0x434842:0x263133
    const finish=home?mat.pine:steelDoor?6:30
    k.box(c,.012,0,w,h-.027,.076,paint,finish)
    k.nearby(()=>{
      for(const s of [-1,1]){
        const z=.044*s
        if(home){
          for(let i=0;i<2;i++)for(const y of [.31,1.2]){
            const x=w*(.272+.456*i)
            k.box(x,y,z,w*.365,.74,.023,frame)
            k.box(x,y+.026,z+s*.014,w*.337,.688,.019,paint,mat.pine)
            k.box(x,y+.073,z+s*.027,w*.277,.595,.016,paint,mat.pine)
            for(const end of [-1,1])k.box(x,y+.363+.319*end,z+s*.028,w*.331,.023,.019,frame,mat.pine)
          }
          k.box(c,.102,z+s*.01,w-.121,.117,.022,frame,mat.rust)
          for(let j=0;j<4;j++)k.pipe([.129+j*(w-.258)/3,.16,z],[.129+j*(w-.258)/3,.16,z+s*.032],.012,brass,6)
          k.pipe([c,1.59,z+s*.01],[c,1.59,z+s*.054],.032,brass,8)
          k.pipe([c,1.59,z+s*.051],[c,1.59,z+s*.062],.019,0x262720,9)
        }else if(steelDoor){
          if(s>0)k.wall(c,1.097,.064,.465,.133,mat.warning)
          k.box(c,.25,z,w*.69,.54,.023,frame)
          for(let i=0;i<8;i++)k.box(c,.27+.063*i,s*.059,w*.657,.025,.024,paint)
          k.box(c,1.27,z,w*.54,.76,.017,frame)
          k.box(c,1.305,s*.055,w*.48,.68,.015,0x839795,20)
        }else{
          k.box(c,.39,z,w-.18,h-.56,.019,0xaab9b7,21)
          k.box(c,1.038,s*.057,w-.145,.081,.028,frame)
          k.box(c,.068,s*.048,w-.046,.199,.031,0x93948d,6)
        }
        for(const x of [.045,w-.053])k.box(x,.023,s*.05,.079,h-.041,.032,frame)
        const hx=w-.135
        k.box(hx,.913,s*.064,.092,.247,.032,steel)
        k.pipe([hx,1.066,s*.065],[hx,1.066,s*.142],.025,steel,7)
        k.pipe([hx+.024,1.066,s*.139],[hx-.163,1.066,s*.139],.023,home?brass:0x9b9b93,7)
        k.pipe([hx,.985,s*.079],[hx,.985,s*.085],.021,brass,8)
        k.box(hx,.964,s*.089,.007,.031,.007,0x171412)
        for(const y of [.17,h*.48,h-.39]){
          k.box(.073,y,s*.067,.151,.137,.016,steel,mat.rust)
          k.pipe([.011,y-.009,s*.076],[.011,y+.15,s*.076],.021,steel,8)
          for(const h of [.023,.101])k.pipe([.109,y+h,s*.071],[.109,y+h,s*.084],.011,brass,5)
        }
      }
      for(const y of [.17,h*.48,h-.39])k.pipe([0,y,-.054],[0,y+.156,-.054],.019,steel)
    })
    geometry=k.finish(new T.Group(),material,'Door leaf').geometry
    const far=new T.BufferGeometry()
    far.index=geometry.index;far.attributes=geometry.attributes
    far.boundingSphere=geometry.boundingSphere
    far.setDrawRange(0,geometry.userData.farCount)
    leaves.set(key,{near:geometry,far})
  }
  const mesh=new T.Mesh(geometry,material)
  mesh.userData.levels=leaves.get(key)
  mesh.name=home?'Timber entry':'Service entrance'
  mesh.castShadow=mesh.receiveShadow=true
  mesh.userData.shotSurface=home?'wood':'metal'
  return mesh
}

// Frame geometry can be merged into the surrounding block. A cabin
// without a batch gets a separate, stationary frame instead.
export function hingedDoor(root,space,material,{x,y,z,q=0,width=1.27,height=2.28,kind='home',color,frameBatch,baseY=0}){
  const yaw=q*PI*.5,ux=cos(yaw),uz=-sin(yaw),nx=-uz,nz=ux
  const hx=x-ux*width*.5,hz=z-uz*width*.5
  const frame=frameBatch||masonry()
  frame.place(x,z,q,y-baseY)
  for(const s of [-1,1])frame.box(s*(width*.5+.044),0,0,.088,height,.344,0x555651)
  frame.box(0,height,0,width+.176,.1,.344,0x515452)
  const trim=kind==='home'||kind==='lodge'?0xa78c69:0x79817b
  for(const a of [-1,1]){
    frame.box(a*(width*.5+.079),0,.172,.119,height+.058,.056,trim,mat.pine)
    frame.box(a*(width*.5+.105),0,.204,.022,height+.058,.024,0x524b42)
  }
  frame.box(0,height+.023,.179,width+.289,.099,.078,trim,mat.pine)
  frame.box(0,height+.112,.174,width+.378,.038,.138,0x584e41)
  frame.box(0,0,0,width,.013,.318,0x8f9189)
  if(!frameBatch){
    const surround=frame.finish(root,material,'Door frame')
    surround.userData.shotSurface='wood'
  }
  const paint=color??(kind==='home'?0x8f6950:kind==='dock'?0x77827a:0x384442)
  const group=leaf(material,width,height,kind,paint)
  group.position.set(hx,y,hz)
  group.matrixAutoUpdate=false
  group.updateMatrixWorld=noop
  root.add(group)
  const solids=[],boards=[]
  function barricade(level){
    const count=min(3,max(0,Math.floor(level)||0))
    let added=false
    while(boards.length<count){
      const board=plankPair(material,width,height,boards.length)
      boards.push(board)
      group.add(board)
      added=true
    }
    if(added)updateWorld.call(group,true)
    for(let i=0;i<boards.length;i++)boards[i].visible=i<count
  }
  let angle=0,target=0,from=0,start=0,time=0,moving=false,actor=null
  function contact(value){
    group.rotation.y=yaw+value
    group.updateMatrix()
    updateWorld.call(group,true)
    const a=cos(yaw+value),b=-sin(yaw+value)
    for(const o of solids)space.remove(o)
    solids.length=0
    // At rest a single box fits. During the swing, several short
    // overlapping boxes follow the edge without filling the swept area.
    const n=abs(a*b)<.00001?1:7
    for(let i=0;i<n;i++){
      const d=width*(i+.5)/n
      const halfX=abs(a)*width/(2*n)+abs(b)*.046
      const halfZ=abs(b)*width/(2*n)+abs(a)*.046
      const o={x:hx+a*d,y,z:hz+b*d,halfX,halfZ,h:height,r:hypot(halfX,halfZ),
        noRoof:true,surface:group.userData.shotSurface,door}
      space.add(o);solids.push(o)
    }
  }
  function blocked(value,p){
    if(!p||p.y<y-.1||p.y>y+height+1.61)return false
    const dx=p.x-hx,dz=p.z-hz,a=cos(yaw+value),b=-sin(yaw+value)
    const along=max(0,min(width,dx*a+dz*b))
    return hypot(dx-a*along,dz-b*along)<.36
  }
  function begin(next,p){
    actor=p
    from=angle;target=next;start=hasDoorClock?doorClock:time;moving=true;door.moving=true
    door.open=abs(target)>.01
    if(door.open)door.side=Math.sign(target)
  }
  function toggle(state){
    if(moving)return false
    if(door.open){
      for(let i=0;i<=10;i++)if(blocked(angle*i/10,state))return false
      begin(0,state)
    }else{
      const away=state&&((state.x-x)*nx+(state.z-z)*nz)<0?-1:1
      begin(away*PI*.5,state)
    }
    return true
  }
  function update(t){
    if(!Number.isFinite(t))return
    if(t<time)start=t
    time=t
    if(!moving)return
    const u=min(1,max(0,(t-start)/.41))
    const next=from+(target-from)*u*u*(3-2*u)
    if(target===0&&blocked(next,actor)){
      begin(Math.sign(from)*PI*.5,actor)
      return
    }
    angle=next;contact(angle)
    if(u>=1){moving=false;door.moving=false;actor=null}
  }
  function reset(){
    angle=target=from=start=time=0
    moving=false;door.moving=false;actor=null;door.open=false
    barricade(0)
    contact(0)
  }
  // A saved player-built doorway can be restored before the first clock tick.
  function setOpen(side){
    moving=door.moving=false;actor=null
    angle=target=side*PI*.5;door.side=side;door.open=!!side
    contact(angle)
  }
  function dispose(){for(const o of solids)space.remove(o);solids.length=0}
  const door={x,y:y+height*.5,z,nx,nz,width,height,open:false,moving:false,group,toggle,update,barricade,reset,setOpen,dispose}
  contact(0)
  return door
}
