import {sash,shutters} from './models/windows.js'
import {bed,cushion,desk,radio} from './models/fittings.js'
import {masonry,finishId as finish} from './urban-batch.js'
import {hingedDoor} from './urban-doors.js'
import * as T from 'three'

const {abs,max,min,cos,sin,PI,hypot,floor}=Math
const cream=0xcfc9b9,oak=0x9e7553,iron=0x4d5353,edge=0x685e4d
const linen=[0x6e8780,0x6d6862,0x818777,0x797265]
const timber=[0x796252,0x7c5244,0x564c3e,0x605856]
const colors=[0xd6d2c0,0xc6cace,0xc1c9c5,0xd6c8b7]
const bulb=new T.Color(3.91,3.79,3.18)

// The outdoor shadow map covers a short range. Bake soft interior floor
// contacts into one small mesh per district to anchor the furniture.
export function contacts(){
  const points=[],shade=[],idx=[]
  function rect(local,x,z,ww,dd,spread=.26,dark=.36,height=.166){
    const n=points.length/3,a=ww*.5,b=dd*.5
    for(const pad of [0,spread]){
      for(const [i,j] of [[-1,1],[1,1],[1,-1],[-1,-1]]){
        const p=local(x+i*(a+pad),z+j*(b+pad))
        points.push(p.x,height,p.z)
        shade.push(0,0,0,pad?0:dark)
      }
    }
    idx.push(n,n+1,n+2,n,n+2,n+3)
    for(let i=0;i<4;i++){
      const a=n+i,b=n+(i+1)%4
      idx.push(a,a+4,b+4,b+4,b,a)
    }
  }
  function finish(parent){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(shade,4))
    geo.setIndex(idx)
    const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({transparent:true,depthWrite:false,vertexColors:true}))
    mesh.userData.shotSurface=false
    mesh.name='Soft contact shadows'
    mesh.renderOrder=-2
    mesh.matrixAutoUpdate=false
    geo.computeBoundingSphere()
    parent.add(mesh)
    return mesh
  }
  return {rect,finish}
}

// All positions are authored in the facade's local frame. Rotation and
// translation are shared by render geometry, physical walls and loot.
export function groundFloor(b,f,cfg,apron,ground,h){
  const {x,z,w,d,q,kind,sign,site}=cfg
  const {area,scene,mat,space,y,doors,loot,footprints,rooms,glass,dirt,worn,shade:ao}=site
  const home=kind==='home',shed=kind==='dock',timberHall=kind==='lodge'
  const inside=masonry(),v=footprints.length%4
  const paint=colors[v],wallTile=home?5:shed?6:1
  const width=home?1.31:shed?1.52:1.45,height=home?2.23:2.34
  const ceiling=ground+apron-.094
  const angled=!Number.isInteger(q)
  const ux=angled?cos(q*PI*.5):Math.round(cos(q*PI*.5)),uz=angled?-sin(q*PI*.5):-Math.round(sin(q*PI*.5))
  const world=(a,b)=>({x:x+ux*a-uz*b,z:z+uz*a+ux*b})
  const extents=(a,b)=>({halfX:(abs(ux)*a+abs(uz)*b)*.5,halfZ:(abs(ux)*b+abs(uz)*a)*.5})
  const solid=(a,b,ww,dd,hh,surface='concrete',offset=0)=>{
    const obj={...world(a,b),...extents(ww,dd),r:hypot(ww,dd)*.5,y:y+offset,h:hh,noRoof:true,surface}
    // Follow angled walls in short runs, keeping the door opening clear.
    if(angled&&max(ww,dd)>1){
      const n=Math.ceil(max(ww,dd)/.49),u=ww>dd?ww/n:0,v=ww>dd?0:dd/n
      for(let j=0;j<n;j++){
        const t=j+.5-n*.5
        space.add({...obj,...world(a+t*u,b+t*v),...extents(u||ww,v||dd),r:hypot(u||ww,v||dd)*.5})
      }
    }else space.add(obj)
    if(!offset)ao.rect(world,a,b,ww,dd,hh>2?.44:.23,hh>2?.45:.32)
    return obj
  }
  const bounds={x,y,z,...extents(w,d)}
  const footprint={...bounds,doors:[],outline:[world(-w/2,-d/2),world(w/2,-d/2),world(w/2,d/2),world(-w/2,d/2)]}
  if(angled){
    const scale=min(w/(2*bounds.halfX),d/(2*bounds.halfZ))
    footprint.halfX=scale*w/2;footprint.halfZ=scale*d/2
  }
  footprints.push(footprint)
  const roof={...bounds,r:hypot(w,d)*.5,h,roofOnly:true,surface:'concrete'}
  if(cfg.sawtooth){
    const pitch=w/3
    roof.roofAt=(a,b)=>y+h+2.31*(((a-x)*ux+(b-z)*uz+w*.5)%pitch)/pitch
  }else if(home||timberHall||shed){
    const rise=w*(home?.284:shed?.145:.219)
    roof.h+=rise+.09
    roof.roofAt=(a,b)=>y+roof.h-abs((a-x)*ux+(b-z)*uz)*(rise+.24)/(w*.5+.54)
  }
  if(angled){
    const top=roof.roofAt
    roof.roofAt=(a,b)=>abs((a-x)*ux+(b-z)*uz)>w/2||abs((b-z)*ux-(a-x)*uz)>d/2?
      -Infinity:top?top(a,b):y+h
  }
  space.add(roof)
  // The finished floor sits a step above the lot. Boots stand on it.
  space.add({...bounds,r:roof.r,y:y+apron-.16,h:.16,roofOnly:true,deck:true,surface:home||timberHall?'wood':'concrete',
    roofAt:angled?(a,b)=>abs((a-x)*ux+(b-z)*uz)>w/2||abs((b-z)*ux-(a-x)*uz)>d/2?-Infinity:y+apron:undefined})
  const surface=home||timberHall?'wood':shed?'metal':'concrete'
  const remaining=(w-width)*.5
  for(const s of [-1,1]){
    solid(s*(w*.5-.11),0,.22,d,h,surface)
    for(const k of [-1,1])solid(k*(w*.5-remaining*.5),s*(d*.5-.11),remaining,.22,h,surface)
    solid(0,s*(d*.5-.11),width,.22,h-height-apron,surface,height+apron)
    const pos=world(0,s*(d*.5-.11))
    const door=hingedDoor(scene,space,mat,{...pos,y:y+apron,width,height,q:q+(s<0?2:0),kind,
      color:home?timber[v]:undefined,frameBatch:b,baseY:y})
    doors.push(door)
    footprint.doors.push(door)
  }
  function facade(side,span,t){
    inside.place(x,z,q+side)
    glass.place(x,z,q+side)
    dirt.place(x,z,q+side)
    // The long plaster reveal wraps the inner corners.
    for(const s of [-1,1])inside.box(s*(span*.5-.18),apron,t-.207,.28,ceiling-apron,.106,edge)
  }
  function bay(side,center,step,t,opening,m,sill,ww,hh,face,tint,rail,shade){
    const left=center-step*.5,right=center+step*.5
    const cut=opening||m<24
    // Lintel, sill and side sections on both faces. A wall is never
    // drawn behind an operable opening or one of the glazed bays.
    function section(l,r,bottom,top){
      if(r-l<.005||top-bottom<.005)return
      b.wall((l+r)*.5,bottom,t,r-l,top-bottom,face,tint,.68,.97)
      if(top>ceiling)top=ceiling
      if(top<=bottom)return
      inside.plane([r,bottom,t-.22],[l-r,0,0],[0,top-bottom,0],r-l,top-bottom,wallTile,paint,.58,.95)
      if(bottom<=apron)inside.box((l+r)*.5,apron,t-.233,r-l,.132,.046,edge)
    }
    const pw=opening?width:min(ww,step-.26),ph=opening?height:hh
    const bottom=apron+(opening?0:sill)
    if(!opening){
      const grime=cut?sill:1.16+worn()*.95
      if(grime>.09)dirt.wall(center,apron,t+.023,step,grime,74)
      if(!cut){
        dirt.wall(center,apron,t-.276,step,1.7+worn()*1.61,worn()<.17?65:worn()<.55?62:74)
        dirt.wall(center,apron+.08,t+.034,step,.96+worn()*2.3,worn()<.15?65:shed?69:home||timberHall?62:worn()<.66?60:69)
        if(worn()<.31)dirt.wall(center-.56,.83,t+.09,.78,1.04,worn()<.53?72:73)
      }
    }
    if(cut){
      const l=center-pw*.5,r=center+pw*.5
      section(left,l,apron,apron+ground)
      section(r,right,apron,apron+ground)
      section(l,r,bottom+ph,apron+ground)
      section(l,r,apron,bottom)
      if(!opening){
        const damage=worn()
        if(damage<.56){
          dirt.wall(center,bottom,t-.079,pw,ph,70)
          if(damage<.31){
            const count=1+floor(worn()*3)
            for(let n=0;n<count;n++){
              const u=t+.157+n*.042,drop=(worn()-.5)*ph*.62
              const at=bottom+ph*(n+1)/(count+1)-.084
              const a=[l-.14,at-drop*.5,u],b=[r+.13,at+drop*.5,u]
              const c=[b[0],b[1]+.17,u],e=[a[0],a[1]+.17,u]
              const tint=timber[floor(worn()*4)]
              f.panel(a,b,c,e,5,tint,.74,1,.86,.074)
              f.panel(b,a,e,c,5,tint,.69,.92,.86,.074)
              for(const p of [a,b])f.pipe([p[0],p[1]+.085,u-.16],[p[0],p[1]+.085,u+.018],.014,iron,5)
            }
          }
        }else{
          if(damage<.76)dirt.wall(center,bottom,t-.08,pw,ph,71)
        }
        for(const s of [-1,1]){
          b.box(center+s*pw*.5,bottom,t-.078,.095,ph,.38,rail)
          b.box(center,bottom+(s+1)*.5*ph,t-.068,pw+.18,.093,.411,rail)
        }
        f.nearby(()=>{
          sash(f,glass,center,bottom,t,pw,ph,rail,v+side,damage<.56,home)
          if(home&&pw+1.065<step&&v!==2)shutters(f,center,bottom,t,pw,ph,timber[v])
        })
      }else{
        // Recessed street light, its housing and a non-slip threshold.
        b.box(center,bottom+height+.148,t+.074,.461,.111,.246,iron)
        b.box(center,bottom+height+.125,t+.121,.356,.042,.141,cream)
        inside.flat(center,apron+.006,t-.79,width+.31,.967,6,0x635d51)
      }
    }else{
      section(left,right,apron,apron+ground)
      b.wall(center,bottom,t+.057,ww,hh,m,0xffffff,.67*shade,shade)
      if(m===27||m===26||m===28){
        inside.plane([center+ww*.5,bottom,t-.246],[-ww,0,0],[0,hh,0],ww,hh,m,0x939895)
      }
      f.box(center,bottom+hh,t+.053,ww+.14,.121,.199,rail)
      if(sill>.06)f.box(center,bottom-.071,t+.083,ww+.142,.092,.256,rail)
    }
  }
  function furnish(){
    inside.place(x,z,q)
    dirt.place(x,z,q)
    const k=inside,xmax=w*.5-.26,zmax=d*.5-.26
    for(let n=0;n<4;n++){
      const a=(worn()-.5)*w*.59,b=(worn()-.5)*d*.61
      dirt.flat(a,apron+.011,b,min(w*.37,5),min(d*.34,5),n===0&&worn()<.68?64:n===1?62:67)
      rubble(k,a,apron+.009,b,worn,10)
    }
    // The floor slab and ceiling are capped with separate interior faces
    // so roofs remain solid during a parachute landing.
    k.flat(0,apron+.002,0,w-.12,d-.12,home||timberHall?5:shed?2:3,home?0x967865:shed?0xadaca5:0xb7b7ad)
    k.plane([-xmax-.15,ceiling,-zmax-.15],[w-.22,0,0],[0,0,d-.22],w,d,home?5:1,0xbcbdb5)
    const rows=max(2,floor(d/4.2))
    for(let i=0;i<rows;i++){
      const z0=((i+.5)/rows-.5)*(d-.4)
      if(shed||home||timberHall)k.box(0,ceiling-.177,z0,w-.49,.176,.17,shed?iron:edge)
      for(const s of [-1,1]){
        const a=s*w*.203
        k.box(a,ceiling-.161,z0-.42,.34,.112,1.35,0x747774)
        k.box(a,ceiling-.192,z0-.42,.249,.047,1.244,bulb)
        for(const s of [-1,1])k.box(a,ceiling-.195,z0-.42+s*.59,.255,.041,.041,iron)
      }
    }
    function furniture(a,b,w1,d1,h1,c,m=30,surface='wood'){
      k.box(a,apron,b,w1,h1,d1,c,m)
      solid(a,b,w1,d1,h1+apron,surface)
    }
    function pickup(a,b,top){
      loot.push({...world(a,b),y:y+apron+top+.007,kind,angle:q*PI*.5})
    }
    function table(a,b,ww,dd,chair=true){
      const top=.816
      desk(k,a,apron,b,ww,dd,top,chair)
      solid(a,b,ww,dd,top+apron,'wood')
      pickup(a,b,top)
      k.box(a+ww*.312,apron+top,b+.266,.29,.028,.225,0xc1b795)
      k.box(a+ww*.312,apron+top+.028,b+.27,.27,.013,.197,0xb69a70)
      // Tapered steel pencil cup, pen shafts and a weighted folding lamp.
      const xx=a-.319*ww,zz=b+.262
      k.pipe([xx,apron+top,zz],[xx,apron+top+.122,zz],.048,iron,8,.058)
      for(let j=0;j<4;j++)k.pipe([xx,apron+top+.111,zz],[xx-.024+j*.02,apron+top+.195+j*.01,zz+.019],.005,j%2?edge:0x293031,4)
      k.pipe([xx,apron+top,b-.282],[xx,apron+top+.043,b-.282],.117,iron,10)
      k.pipe([xx,apron+top+.03,b-.282],[xx-.092,apron+top+.364,b-.295],.012,iron)
      k.pipe([xx-.092,apron+top+.364,b-.295],[xx+.106,apron+top+.521,b-.231],.014,iron)
      k.pipe([xx+.099,apron+top+.521,b-.231],[xx+.166,apron+top+.418,b-.197],.047,iron,9,.115)
    }
    function shelf(a,b,len,levels=4){
      solid(a,b,.645,len,levels*.46+apron,'metal')
      for(const s of [-1,1])for(const j of [-1,1])k.box(a+s*.281,apron,b+j*(len*.5-.05),.045,levels*.46,.055,iron)
      for(const s of [-1,1])k.pipe([a+Math.sign(a)*.286,apron+.13,b-len*.49*s],
        [a+Math.sign(a)*.286,apron+levels*.46-.058,b+len*.49*s],.021,iron,4)
      for(let i=0;i<levels;i++){
        const h=apron+.13+i*.46
        k.box(a,h,b,.644,.049,len,home?oak:0x89918e,home?finish.pine:finish.rust)
        const n=max(2,floor(len/.61))
        for(let j=0;j<n;j++){
          if((i+j+v)%4===0)continue
          const dz=(j+.5-n*.5)*len/n+b,ht=.182+.065*((j+i)%3)
          if(home||(!shed&&(j+i)%3===1)){
            for(let l=0;l<4;l++){
              const t=dz+(l-1.5)*.102
              const tint=[0x4c5952,0x5f7581,0x794d39,0xa99979,0x464643][(i+l+v)%5]
              k.box(a,h+.049,t,.341,ht+.056+((i+l)%3)*.019,.095,tint,finish.cloth)
              const px=a-Math.sign(a)*.172
              k.plane([px,h+.095,t-Math.sign(a)*.038],[0,0,Math.sign(a)*.076],[0,.033,0],.076,.033,30,cream)
            }
          }else{
            k.box(a,h+.049,dz,.496,ht,len/n-.126,[0x9c855f,0x877c65,0x747e73][(j+v)%3],1)
            k.box(a-Math.sign(a)*.254,h+.087,dz,.017,.088,.213,0xd8d5bf)
            k.box(a,h+.049+ht,dz,.503,.006,.064,0x927d58)
          }
        }
      }
    }
    function crate(a,b,num){
      solid(a,b,1.23,1.21,apron+num*1.14,'wood')
      for(let i=0;i<num;i++){
        const h=apron+i*1.14
        k.box(a,h,b,1.15,1.094,1.15,timber[(v+i)%4],5)
        for(const s of [-1,1]){
          k.box(a+s*.43,h,b,.071,1.137,1.194,edge)
          k.box(a,h+.52+s*.457,b,1.199,.094,1.196,0x886b50,5)
        }
        for(const s of [-1,1]){
          const z=b+s*.59
          k.box(a,h+.45,z,.993,.092,.039,oak,finish.pine)
          k.pipe([a-.443,h+.179,z],[a+.443,h+.939,z],.052,oak,4)
          k.box(a+s*.419,h+1.065,b,.104,.071,1.21,oak,finish.pine)
        }
        k.wall(a,h+.647,b+.649,.37,.108,finish.warning)
      }
    }
    const side=v%2?-1:1,deskX=side*min(xmax-1.38,max(2.32,w*.255))
    table(deskX,zmax*.49,min(2.27,(xmax-1.5)*.84),.99)
    if(home){
      // Room divider and low bookcase, a timber bed and upholstered bench.
      const span=xmax-1.08
      furniture(-side*(1.08+span*.5),-.62,span,.156,ceiling-apron,paint,5)
      // Trim and a framed, faded print mounted on the sitting-room wall.
      const frameX=-side*(1.08+span*.51)
      k.box(frameX,apron+1.21,-.517,1.65,.814,.065,0x4d4236)
      k.wall(frameX,apron+1.246,-.478,1.566,.745,finish.print,0xf4edd9)
      k.box(frameX,apron,-.526,span-.08,.124,.061,edge)
      const rug=side*1.23
      k.flat(rug,apron+.014,1.44,3.21,2.16,finish.rug,0xe2d9c7)
      const bx=-side*(xmax-1.02)
      solid(bx,-zmax+1.96,1.78,2.16,.379+apron,'wood')
      bed(k,bx,apron,-zmax+1.96,1.78,2.16,.684,linen[v],v)
      shelf(side*(xmax-.42),-.95,2.41,4)
      const ax=-side*(xmax-.71)
      furniture(ax,1.718,1.057,2.284,.432,linen[v])
      k.box(ax-.418*side,apron+.395,1.718,.183,.529,2.284,linen[v])
      for(let j=0;j<3;j++)cushion(k,ax+.104*side,apron+.412,1.718+(j-1)*.682,.829,.179,.662,linen[v],j)
      for(const s of [-1,1])k.box(ax,apron+.417,1.718+s*1.08,1.061,.308,.161,linen[v])
      furniture(side*(xmax-1.24),-zmax+.5,2.39,.849,.937,0x827b69,5)
      k.box(side*(xmax-1.24),apron+.933,-zmax+.5,2.44,.085,.92,0xb7b3a7,1)
      for(let j=0;j<4;j++){
        const a=side*(xmax-1.24)+(j-1.5)*.578
        k.box(a,apron+.097,-zmax+.949,.55,.612,.049,0xb7ac94,5)
        k.box(a,apron+.134,-zmax+.98,.461,.529,.026,0x80735e,finish.pine)
        k.box(a,apron+.15,-zmax+.993,.432,.491,.025,0xcebea8,finish.pine)
        k.box(a,apron+.74,-zmax+.949,.55,.158,.049,0xc6bda6,finish.pine)
        k.box(a,apron+.814,-zmax+.997,.156,.023,.045,iron)
        k.box(a+.191,apron+.553,-zmax+.997,.024,.166,.044,iron)
      }
      radio(k,side*(xmax-1.99),apron+1.018,-zmax+.528)
      pickup(side*(xmax-1.24),-zmax+.5,1.018)
    }else if(shed){
      for(const s of [-1,1]){
        for(let j=0;j<3;j++)shelf(s*(xmax-.43),zmax*.51*(j-1),min(3.6,zmax*.405),6)
        for(let j=0;j<3;j++)crate(s*(xmax-2.28),-zmax*.74+j*1.54,1+(j+v)%2)
      }
      crate(-deskX,zmax*.43,1)
      pickup(-deskX,zmax*.43,1.104)
      for(const s of [-1,1]){
        for(let j=0;j<10;j++)k.flat(s*(xmax-1.53),apron+.011,zmax*(j*.159-.733),.108,.496,30,0xb89b55)
        k.flat(s*1.38,apron+.011,0,.049,d-.559,30,0xbba45a)
      }
    }else{
      const coffee=timberHall||sign===2||sign===6
      for(const s of [-1,1]){
        if(xmax>6.7)for(const j of [-1,1]){
          const a=s*xmax*.65,b=j*zmax*.21
          furniture(a,b,.491,.491,ceiling-apron,0xbcb9b0,1,'concrete')
          k.box(a,ceiling-.239,b,.76,.239,.76,cream)
        }
        shelf(s*(xmax-.398),-zmax*.4,min(3.74,zmax*.54))
        if(xmax>5.7)shelf(s*(xmax-.398),zmax*.35,min(3.28,zmax*.49),3)
      }
      if(kind==='office'&&xmax>8&&zmax>7){
        // Leave the central aisle and reception desk accessible.
        for(const s of [-1,1]){
          const center=3.42*s
          k.flat(center,apron+.011,.46,2.85,3.17,6,0x4e5a5d)
          k.flat(center,apron+.013,.46,2.69,3.01,6,0x6b7271)
          furniture(center,.46,1.92,.862,.36,0x384441)
          k.box(center,apron+.33,.806,1.94,.58,.192,0x59605c)
          for(let j=0;j<3;j++)cushion(k,center+(j-1)*.526,apron+.35,.37,.51,.141,.665,0x666d66,j)
          for(const j of [-1,1])k.box(center+j*.886,apron+.327,.46,.155,.311,.872,0x505957)
        }
      }
      if(coffee){
        const a=-deskX,b=zmax*.49
        table(a,b,1.52,.89,false)
        for(const s of [-1,1]){
          solid(a,b+s*.987,1.56,.448,.46+apron,'wood')
          for(const t of [-1,1])k.box(a+t*.638,apron,b+s*.987,.093,.409,.397,oak,finish.pine)
          k.box(a,apron+.33,b+s*.987,1.56,.075,.448,oak,finish.pine)
          cushion(k,a,apron+.389,b+s*.953,1.54,.103,.391,linen[v],v)
          k.box(a,apron+.395,b+s*1.17,1.56,.604,.093,oak,finish.pine)
          for(let j=0;j<4;j++)k.box(a+(j-1.5)*.375,apron+.48,b+s*1.118,.36,.471,.086,linen[v],finish.cloth)
        }
      }else if(xmax>4.6){
        shelf(-deskX,zmax*.49,min(3.5,zmax*.53))
      }else crate(-deskX,zmax*.46,1)
      const a=side*min(xmax-1.35,2.88),b=-zmax*.72
      furniture(a,b,2.4,.82,.965,timber[v],5)
      k.box(a,apron+.964,b,2.51,.089,.988,0xb8b8b0,1)
      k.box(a+.73,apron+1.05,b,.352,.045,.317,iron)
      k.box(a+.73,apron+1.08,b,.069,.302,.061,iron)
      k.box(a+.73,apron+1.281,b,.509,.321,.069,0x252c31)
      pickup(a,b,1.054)
      if(zmax>8.46){
        const length=xmax-1.65
        furniture(-side*(1.65+length*.5),-zmax*.24,length,.181,ceiling-apron,paint,1)
        const plaque=-side*(1.65+length*.5),signSize=min(length-.28,4.44)
        k.box(plaque,apron+1.49,-zmax*.24+.121,signSize,.76,.073,0x333735)
        k.wall(plaque,apron+1.521,-zmax*.24+.161,signSize-.081,.69,44+sign)
        k.box(plaque,apron,-zmax*.24+.108,length,.136,.075,edge)
        crate(-side*(xmax-1.53),-zmax*.71,2)
      }
    }
    const mesh=k.finish(area,mat,'Ground floor • '+kind,false)
    if(mesh){
      ;(scene.userData.reflectHide??=[]).push(mesh)
      ;(scene.userData.mirrorHide??=[]).push(mesh)
      rooms.push({mesh,x,y,z,r:hypot(w,d)*.5})
    }
  }
  return {facade,bay,furnish,world,solid,footprint}
}

// Split concrete, brick fragments and discarded papers in one detail batch.
export function rubble(k,a,y,b,worn,count){
  const chips=[0x744635,0x86837a,0x464744,0x554d45,0xb1aaa0,0xc8c3ac]
  for(let i=0;i<count;i++){
    const x=a+(worn()-.5)*2.53,z=b+(worn()-.5)*2.37
    const angle=worn()*6.28,sz=.042+worn()*.13
    const u=cos(angle)*sz,v=sin(angle)*sz
    const A=[x-u-v*.55,y,z-v+u*.55],B=[x+u-v*.55,y,z+v+u*.55]
    const C=[x+u+v*.55,y,z+v-u*.55],D=[x-u+v*.55,y,z-v-u*.55]
    if(i%4){
      const h=.012+worn()*sz*.7,c=chips[floor(worn()*5)]
      const edge=(p,t,v)=>[x+(p[0]-x)*t,y+h*v,z+(p[2]-z)*t]
      const P=edge(A,.64,.58),Q=edge(B,.81,.94),R=edge(C,.48,1.14),S=edge(D,.82,.77)
      k.panel(A,B,Q,P,30,c,.53,.9)
      k.panel(B,C,R,Q,30,c,.57,1)
      k.panel(C,D,S,R,30,c,.53,.94)
      k.panel(D,A,P,S,30,c,.61,.87)
      k.panel(P,Q,R,S,1,c,.83,1,.12,.09)
    }else{
      A[1]+=.017
      k.panel(A,B,C,D,1,chips[5],.88,1,.21,.17)
    }
  }
}
