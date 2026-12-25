import {cabins,rng} from './land.js'
import {ridgeSite,valleyFirst} from './winter.js'
import {contacts} from './urban-interiors.js'
import {bed as makeBed,desk,stove,lantern,radio} from './models/fittings.js'
import {sash,shutters,eaves} from './models/windows.js'
import {block,firewood,courses} from './models/timber.js'
import {masonry,finishId as mat} from './urban-batch.js'
import {hingedDoor} from './urban-doors.js'

export function createCabins(scene,land,space,settlements){
  const noop=()=>{}
  const random=rng(301),loot=[],houses=[]
  const wood=0xb19b7b,trim=0x655447,iron=0x41443e
  const glass=masonry(),shade=contacts(),interiors=new Map()
  const reflectHide=(scene.userData.reflectHide??=[])
  const mirrorHide=(scene.userData.mirrorHide??=[])
  for(const {x,z,q,id} of cabins){
    const y=land.height(x,z),co=Math.cos(q*Math.PI/2),si=Math.sin(q*Math.PI/2)
    const point=(u,h,v)=>({x:x+co*u+si*v,y:y+h,z:z-si*u+co*v})
    // Roof heights repeat every four, floor plans every three. Author each
    // matching exterior trim + indoor furniture pair just once in cabin-local space.
    const template=interiors.get(id%12)
    const b=masonry(),f=template?null:masonry(),ind=template?null:masonry(),front=3.36,side=id%3===2?4.6:4,peak=4.36+.27*(id%4)
    const paint=[0xb9a284,0x94a396,0x955347,0xb9b291,0x9da1a1][id%5]
    const roof=[0x8b8c83,0x647269,0x885e54,0xbbbbb2][id%4]
    b.place(x,z,q,y)
    const solid=(u,h,v,w,t,d,extra)=>space.add({...point(u,h,v),h:t,halfX:(q%2?d:w)/2,halfZ:(q%2?w:d)/2,noRoof:true,surface:'wood',...extra})
    const panel=(u,h,v,w,t,d,c=paint,m=5)=>{b.box(u,h,v,w,t,d,c,m);solid(u,h,v,w,t,d)}
    // Siding and trim around real holes, including a clear passage at the sill.
    b.box(0,-.45,0,side*2+.12,.535,6.97,0x9e9587,1,5)
    if(f&&id%3===0)courses(f,side,front)
    if(f)for(let j=-4;j<=4;j++)f.box(0,2.669,j*.748,side*2-.12,.157,.152,trim,mat.pine)
    for(const s of [-1,1]){
      panel(s*side,.08,0,.22,2.85,6.73)
      for(const k of [-1,1])b.box(s*side,.02,k*front,.31,2.97,.32,trim,mat.pine)
      const wallZ=s*front
      if(f&&s>0){
        const rise=peak-2.93
        f.box(0,2.93,3.46,side*1.98,.113,.146,trim,mat.pine)
        f.box(0,3.01,3.458,.123,rise-.085,.119,trim,mat.pine)
        for(const a of [-1,1]){
          f.pipe([a*.471,3.012,3.471],[a*1.726,2.934+rise*(1-1.726/side),3.471],.079,trim,4)
          f.pipe([a*.54,3.03,3.548],[a*.54,3.03,3.584],.032,iron,8)
        }
        f.box(0,3.123,3.546,.663,.451,.081,trim,mat.pine)
        f.wall(0,3.162,3.59,.571,.373,30,0x21231d)
        for(let j=0;j<5;j++)f.box(0,3.173+j*.074,3.614,.57,.038,.066,wood,mat.pine)
      }
      for(const h of [2.92]){
        b.panel([-side*s,h,wallZ],[side*s,h,wallZ],[0,peak,wallZ],[0,peak,wallZ],5,paint)
        b.panel([side*s,h,wallZ],[-side*s,h,wallZ],[0,peak,wallZ],[0,peak,wallZ],5,trim)
      }
      const offset=s===1?.635:0
      for(const k of [-1,1]){
        const mid=side*.56*k
        const wing=(side*.56-.82-offset)
        if(wing>0)panel(k*(offset+wing/2),.08,wallZ,wing,2.84,.22)
        panel(k*(side*.78+.41),.08,wallZ,side*.44-.82,2.84,.22)
        panel(mid,.08,wallZ,1.64,.93,.22)
        panel(mid,2.27,wallZ,1.64,.65,.22)
        const turn=q+(s<0?2:0),u=mid*s
        b.place(x,z,turn,y);f?.place(0,0,s<0?2:0);glass.place(x,z,turn,y)
        for(const a of [-1,1])b.box(u+a*.845,.957,front,.115,1.383,.342,trim,mat.pine)
        for(const h of [.953,2.231])b.box(u,h,front,1.87,.097,.341,trim,mat.pine)
        sash(f,glass,u,1.014,front+.11,1.64,1.255,wood,id+(k+1)/2,id%4===3&&k<0)
        if(f&&s>0)shutters(f,u,1.016,front+.11,1.64,1.249,id%2?0x52635a:0x844f3b)
        b.place(x,z,q,y);f?.place(0,0)
      }
      b.box(0,2.83,wallZ,side*2+.37,.15,.31,trim)
    }
    b.box(0,2.36,front,1.27,.56,.22,paint,5)
    b.box(0,2.82,0,side*2,.1,6.71,trim,5)
    const slope=(peak-2.93)/side
    const reach=id%3===1?4.76:3.94
    if(settlements.snow&&ridgeSite({x})){
      const r=side+.49
      settlements.snow.roof(x,y+peak-r*slope,z,q,2*r+.08,2*reach+.06,r*slope,.233)
      if(id%3!==1)settlements.snow.roof(x+si*4.05,y+2.605,z+co*4.05,q,side*2-.42,1.64,0,.156)
      for(const s of [-1,1])b.box(s*(side-1.2),.906,4.54,1.64,.062,.154,0xc7d5de)
    }
    if(f)eaves(f,side+.49,peak-(side+.49)*slope,reach,slope,trim)
    for(const s of [-1,1]){
      const span=side+.49,edge=peak-span*slope
      const depth=reach
      b.plane([s*span,edge,s*depth],[0,0,-s*depth*2],[-s*span,peak-edge,0],depth*2,span,id%3===1?6:4,roof)
      b.panel([s*span,edge,s*depth],[0,peak,s*depth],[0,peak,-s*depth],[s*span,edge,-s*depth],5,trim)
      b.box(s*span,edge-.1,0,.12,.15,depth*2,trim)
      for(const a of [-1,1])b.pipe([0,peak,a*depth],[s*span,edge,a*depth],.109,trim,5)
      if(id%3===1)for(let r=-4;r<5;r+=.46)b.pipe([0,peak,r],[s*span,edge,r],.026,iron,5)
      b.box(s*(side-.45),.06,4.54,.16,id%3===1?2.91:2.42,.16,0x705544,mat.pine)
      f?.pipe([s*(side-.45),2.048,4.54],[s*(side-1.047),id%3===1?2.911:2.441,4.54],.071,wood,4)
      f?.box(s*(side-.45),.087,4.54,.199,.154,.206,iron,mat.rust)
      f?.box(s*(side-.45),2.238,4.54,.212,.126,.201,wood,mat.pine)
      b.box(s*(side-1.2),.8,4.54,1.62,.105,.12,wood,mat.pine)
      b.box(s*(side-1.2),.182,4.54,1.62,.082,.095,trim,mat.pine)
      f?.box(s*(side-2.019),.08,4.54,.123,.933,.129,wood,mat.pine)
      f?.box(s*(side-2.019),1.009,4.54,.155,.055,.159,trim,mat.pine)
      for(let k=0;k<6;k++)b.box(s*(side-1.92+k*.272),.06,4.54,.054,.75,.055,trim)
      solid(s*(side-1.2),0,4.54,1.62,.89,.12)
    }
    if(id%3!==1){
      b.box(0,2.49,4.05,side*2-.5,.115,1.59,roof,6)
      b.box(0,2.37,4.71,side*2-.44,.15,.16,trim)
    }
    else b.box(0,2.891,4.54,side*2-.54,.151,.165,trim,mat.pine)
    b.box(0,-.24,4.18,side*2-.4,.32,1.37,wood,5)
    if(f){
      for(let j=0;j<8;j++)f.box(0,.064,3.582+j*.168,side*2-.415,.017,.163,j%3?0xac8963:wood,mat.pine)
      f.box(0,-.117,4.997,2.278,.165,.31,trim,mat.pine)
      f.box(0,.009,4.988,2.364,.041,.335,wood,mat.pine)
      const signZ=id%3===1?4.649:4.872
      const signY=id%3===1?2.771:2.363
      f.box(0,signY,signZ,1.23,.266,.061,iron)
      f.wall(0,signY+.009,signZ+.033,1.208,.249,mat.ranger)
      f.box(.925,1.58,3.632,.264,.037,.248,trim,mat.pine)
      lantern(f,.925,1.617,3.648)
      f.pipe([-2.72,4.852,-2.47],[-2.72,5.159,-2.47],.19,0x54443a,10)
      f.pipe([-2.72,5.16,-2.47],[-2.72,5.183,-2.47],.145,0x211e1b,10)
    }
    b.box(0,peak-.055,0,.17,.1,reach*2,iron)
    b.box(-2.72,2.93,-2.47,.65,1.77,.71,0x96796e,0)
    b.box(-2.72,4.7,-2.47,.77,.16,.82,0xb0a99c,1)
    solid(0,0,0,2*(side+.48),peak,id%3===1?9.52:7.88,{noRoof:false,roofOnly:true,roofAt:(a,b)=>y+peak-Math.abs((a-x)*co-(b-z)*si)*slope})
    solid(0,-.075,0,side*2,.16,6.72,{noRoof:false,roofOnly:true,deck:true})
    if(ridgeSite({x}))solid(0,-.075,4.12,side*2-.4,.156,1.52,{noRoof:false,roofOnly:true,deck:true})
    const door=hingedDoor(scene,space,settlements.mat,{...point(0,.079,front),q,kind:'lodge',color:paint,frameBatch:b})
    settlements.doors.push(door)
    const shell=b.finish(scene,settlements.mat,'Ranger cabin '+(id+1))
    shell.userData.shotSurface='wood'
    const bed=side-1.02
    const bench=-side+.7
    solid(bed,0,-1.85,1.6,.72,2.46)
    solid(-2.72,0,-2.47,.8,.87,.8)
    solid(bench,0,.92,.9,.94,2.91)
    solid(0,0,-2.6,2.19,.9,.91)
    if(f){
      makeBed(ind,bed,.093,-1.85,1.61,2.46,.645,[0x657886,0x7e8966,0x995c43][id%3],id)
      stove(ind,-2.72,.094,-2.47)
      // Workbench, enamel cupboards and shelves with tins and books.
      ind.box(bench,.09,.92,.82,.76,2.85,trim,5)
      for(let j=-2;j<=2;j++)ind.box(bench+j*.182,.85,.92,.179,.09,2.91,wood,mat.pine)
      lantern(ind,bench,.94,.856)
      for(let i=0;i<5;i++){
        const z=-.19+i*.56
        ind.box(bench+.425,.14,z,.04,.66,.53,paint,5)
        ind.box(bench+.452,.198,z,.025,.426,.422,trim,mat.pine)
        ind.box(bench+.47,.209,z,.025,.404,.39,paint,mat.pine)
        ind.box(bench+.464,.659,z,.042,.131,.493,wood,mat.pine)
        ind.box(bench+.51,.704,z,.064,.039,.15,iron)
        for(const a of [-1,1])ind.box(bench+.48,.373+a*.155,z-.202,.035,.072,.035,iron)
      }
      for(let h of [1.63,2.11]){
        ind.box(-side+.31,h,.92,.46,.08,2.85,wood,mat.pine)
        for(const a of [-1,1])ind.pipe([-side+.116,h-.329,.92+a*1.14],[-side+.477,h,.92+a*1.14],.029,iron,4)
        for(let i=0;i<10;i++)if(random()>.31){
          const u=-side+.33,z=-.31+i*.247
          const cap=h+.208+random()*.131
          ind.pipe([u,h+.08,z],[u,cap,z],.086,[iron,0x987451,0x8c4233,0xaaaa9b][i%4],9)
          ind.pipe([u,h+.097,z],[u,h+.139,z],.087,0xc8b99b,9)
          ind.pipe([u,cap-.006,z],[u,cap+.009,z],.089,0x9d9989,9,.088)
          ind.face(Array.from({length:9},(_,n)=>[u+.087*Math.sin(n*.698),cap+.009,z+.087*Math.cos(n*.698)]),30,0x9d9989)
        }
      }
      desk(ind,0,.09,-2.6,2.19,.91,.81)
      radio(ind,-.816,.90,-2.75)
      ind.flat(0,.091,-.05,2.96,2.15,mat.rug,0xd9ceb9)
      firewood(f,side+.99,-.35,id)
      block(f,side+.68,0,.849)
    }
    for(const [u,v,w,d] of [[bed,-1.85,1.53,2.26],[bench,.92,.92,2.83],[0,-2.6,2.12,.883],
      [-2.72,-2.47,.842,.813],[side+.99,-.35,1.16,1.72],[0,-2.04,.459,.484]]){
      shade.rect((a,b)=>point(a,0,b),u,v,w,d,.239,.49,y+(u>side?.016:.095))
    }
    solid(side+1,0,-.35,1.52,1.13,1.75)
    let inside,indoor
    if(template){
      inside=template.inside.clone();scene.add(inside)
      indoor=template.indoor.clone();scene.add(indoor)
    }else{
      inside=f.finish(scene,settlements.mat,'Cabin trim')
      indoor=ind.finish(scene,settlements.mat,'Cabin furnishings',false)
      interiors.set(id%12,{inside,indoor})
    }
    inside.position.set(x,y,z);inside.rotation.y=q*Math.PI*.5
    inside.updateMatrix();inside.updateMatrixWorld(true);inside.updateMatrixWorld=noop;inside.userData.shotSurface='wood'
    indoor.position.set(x,y,z);indoor.rotation.y=q*Math.PI*.5
    indoor.updateMatrix();indoor.updateMatrixWorld(true);indoor.updateMatrixWorld=noop;indoor.userData.shotSurface='wood'
    reflectHide.push(indoor);mirrorHide.push(inside,indoor)
    houses.push({x,z,door,inside,indoor})
    loot.push({...point(0,.902,-2.6),cabin:id},point(bench,.942,.01),point(bench,.942,1.77),point(bed,.738,-1.48))
  }
  settlements.doors.sort(valleyFirst)
  const panes=glass.finish(scene,settlements.glazing||settlements.mat,'Cabin glazing',false)
  if(panes){panes.userData.shotSurface=false;mirrorHide.push(panes)}
  const contactShade=shade.finish(scene)
  if(contactShade){reflectHide.push(contactShade);mirrorHide.push(contactShade)}
  let lastX=Infinity,lastZ=Infinity
  function update(s){
    const sx=s.x,sz=s.z
    if((sx-lastX)**2+(sz-lastZ)**2<1)return
    lastX=sx;lastZ=sz
    for(let i=0;i<houses.length;i++){
      const h=houses[i],dx=h.x-sx,dz=h.z-sz,r=dx*dx+dz*dz
      h.inside.visible=r<83**2
      h.indoor.visible=r<38**2
      h.door.group.visible=r<150**2
    }
  }
  return {loot,houses,update}
}
