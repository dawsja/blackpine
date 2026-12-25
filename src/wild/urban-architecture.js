// Generate each building as a bounded shell plus view-dependent details.
// All floors, ledges and the narrow storefronts share the same local axes.
import {eaves} from './models/windows.js'
import {groundFloor,rubble} from './urban-interiors.js'
import {annex,porch,setback,escapeStair,sawRoof} from './models/frontages.js'
const {floor,min,max}=Math
const cement=0xc1bdb2,coping=0x8a8981,tin=0x626564,zinc=0x4c5658
const trim=[0xd5d5c6,0x9caaa6,0xc1b299,0xd0c6ba]
const siding=[0x8e9a93,0xc9b99f,0x8a9ca5,0xb39b7b,0xb0afa1,0x89816a,0x715750]
const shade=[0x713f35,0x535844,0x354d56,0xa38154,0x34403f]
const wallColor=[0xf3d3c1,0xdad8ce,0xb1bec4,0xc3c4bd,0xead5bf]
export function architecture(b,f,cfg,random){
  const {x,z,w,d,q,kind,sign=0}=cfg
  const levels=cfg.levels>=4?Math.min(4,Math.ceil(cfg.levels*.48)):cfg.levels
  const {dirt,worn}=cfg.site
  const rustic=kind==='home',shed=kind==='dock',office=kind==='office'
  const timber=kind==='lodge',gabled=rustic||shed||timber
  const pick=a=>a[floor(random()*a.length)]
  const apron=.16,ground=rustic?2.92:shed?5.3:4.01,floorHeight=rustic?2.88:office?3.36:3.17
  const h=apron+ground+(levels-1)*floorHeight
  const face=rustic||timber?5:shed?6:office?1:random()<.77?0:7
  const color=rustic||timber?pick(siding):shed?pick([0xa4a8a4,0x867d70,0x70838c]):pick(wallColor)
  const rail=rustic||timber?pick(trim):office?0x687578:cement
  const dark=0x383f3f,light=0xdbd8c7
  const outdoor=pick(shade)
  const room=groundFloor(b,f,cfg,apron,ground,h)
  b.place(x,z,q);f.place(x,z,q)
  b.box(0,-.07,0,w,.23,d,0x888986,1,1,.32)
  // A stepped roofline and inset service cores distinguish the larger
  // port offices and apartments from the older masonry blocks.
  if(!gabled){
    b.flat(0,h,0,w,d,2,0xb2b1ad)
    dirt.place(x,z,q)
    dirt.flat(w*.09,h+.012,d*.18,w*.61,d*.54,worn()<.54?69:62)
    const lift=office?3.47:1.99
    const tower=setback(b,f,cfg,room,h,cfg.levels-levels,floorHeight,face,color)
    const snow=cfg.site.snow
    if(snow){
      snow.roof(x,cfg.site.y+h,z,q,w-.27,d-.27,0,.14)
      if(tower.rise)snow.roof(tower.x,cfg.site.y+h+tower.rise,tower.z,q,tower.w,tower.d,0,.187)
    }
    b.place(tower.x,tower.z,q,tower.rise);f.place(tower.x,tower.z,q,tower.rise)
    b.box(-w*.14,h,-d*.14,w*.29,lift,d*.26,0xb0b0ab,1,2)
    b.box(-w*.14,h+lift,-d*.14,w*.29+.19,.18,d*.26+.19,tin)
    b.wall(-w*.13,h+.23,-d*.01+.015,w*.17,lift*.7,28,0xa59e90)
    for(let i=0;i<(office?4:2);i++){
      const px=w*.18,pz=d*(-.22+i*.14)
      b.box(px,h,pz,1.94,1.13,1.52,0xa3a7a3)
      b.flat(px,h+1.148,pz,1.26,1.26,29)
      f.wall(px,h+.16,pz+.79,1.71,.84,28)
      f.box(px-1.41,h+.26,pz,.87,.49,.72,0x7a817e)
    }
    f.box(w*.148,h+.2,d*.245,w*.24,.43,.66,coping,6)
    f.box(w*.045,h+.2,d*.11,.66,.43,d*.26,coping,6)
    if(office){
      const core=h+lift
      b.pipe([-.17*w,core,-.19*d],[-.17*w,core+5.9,-.19*d],.123,zinc,7,.045)
      for(let y=1;y<4;y++)f.box(-.17*w+.32,core+y,-.19*d,.69,.102,.13,tin)
    }
  }else if(cfg.sawtooth){
    sawRoof(b,f,w,d,h)
  }else{
    const rise=(rustic?.284:shed?.145:.219)*w,ridge=h+rise,r=w*.5+.54,t=d*.5+.59
    cfg.site.snow?.roof(x,cfg.site.y+h-.15,z,q,r*2,t*2,rise+.24,.246)
    const style=shed?6:4
    eaves(f,r,h-.15,t,(rise+.24)/r,rail)
    const cap=shed?0x737b7b:pick([0x807b74,0x868d93,0x8b7666,0x635e57])
    for(const a of [-1,1]){
      b.panel([-w/2*a,h,a*d/2],[w/2*a,h,a*d/2],[0,ridge,a*d/2],[0,ridge,a*d/2],face,color,.93,.47)
      b.plane(a<0?[-r,h-.15,t]:[0,ridge+.09,t],[r,-a*(rise+.24),0],[0,0,-t*2],r,t*2,style,cap)
      // Charred underside of the overhanging pitched roof.
      b.plane(a<0?[-r,h-.19,-t]:[0,ridge+.05,-t],[r,-a*(rise+.24),0],[0,0,t*2],r,t*2,style,0x494541)
      b.box(a*r,h-.29,0,.14,.21,2*t,rail)
      b.box(a*(r-.07),h-.38,0,.14,.105,2*t,tin)
      for(const s of [-1,1]){
        b.panel([0,ridge-.17,t*s],[a*r,h-.36,t*s],[a*r,h-.15,t*s],[0,ridge+.09,t*s],30,rail)
        b.panel([a*r,h-.36,t*s],[0,ridge-.17,t*s],[0,ridge+.09,t*s],[a*r,h-.15,t*s],30,rail)
      }
      if(a===1){
        f.wall(0,h+rise*.13,d*.5+.031,.77,rise*.38,28)
        for(const s of [-1,1])f.box(s*.407,h+rise*.124,d*.5+.058,.069,rise*.41,.099,rail)
        f.box(0,h+rise*.12,d*.5+.065,.966,.081,.177,rail)
      }
    }
    b.box(0,ridge+.05,0,.16,.12,2*t,0x555650)
    if(!shed){
      b.box(w*.25,h+.25,-d*.27,.83,rise+.27,.81,0xbba599,0,0)
      b.box(w*.25,ridge+.51,-d*.27,.96,.18,.95,cement)
      b.pipe([w*.25,ridge+.65,-d*.27],[w*.25,ridge+1,-d*.27],.16,0x513b2e)
    }
  }
  for(let side=0;side<4;side++){
    const span=side%2?d:w,t=(side%2?w:d)/2
    b.place(x,z,q+side);f.place(x,z,q+side)
    const front=side===0,road=front||side===2&&cfg.corner
    let bays=max(2,Math.round((span-.35)/(rustic?3.96:shed?4.98:office?3.17:3.41)))
    if(side%2===0&&bays%2===0)bays++
    const step=(span-.38)/bays
    room.facade(side,span,t)
    const collapsed=worn()<.56
    if(collapsed){
      const at=(worn()<.5?-1:1)*(span*.5-1.59)
      const floor=cfg.site.pavement
      // Keep soot above the aperture of a broken storefront.
      const sill=rustic?2.36:shed?4.22:2.81
      dirt.wall(at,sill,t+.021,3.16,min(h-sill,3.85),69)
      dirt.wall(at,sill+.21,t+.025,3.08,min(h-sill-.21,5.16),61)
      // Lost courses tumbled to the foot of the damaged wall. Keep
      // fragments low and clear of both through-door circulation paths.
      dirt.flat(at,floor+.006,t+.88,3.02,1.59,67)
      rubble(f,at,floor+.008,t+1.21,worn,19)
      for(let n=0;n<12;n++){
        const px=at+(worn()-.5)*2.18,pz=t+.19+worn()*.71
        const size=.18+.28*worn(),dy=.017+worn()*.1
        f.box(px,floor+.007,pz,size,.079+dy,.156,n%3?0x706962:0x714839,1)
        if(n%4===0)f.pipe([px,floor+.06,pz],[px+.23,floor+.23,pz+.21],.023,0x554338,4)
      }
    }
    if(levels>1){
      for(let j=0;j<Math.ceil(levels*.56);j++){
        const at=(worn()-.5)*span*.66
        const y=ground+.25+worn()*max(0,h-ground-4.4)
        dirt.wall(at,y,t+.012,min(6,span*.32),min(h-y,3+worn()*3),worn()<.57?62:gabled||office?69:60)
      }
    }
    if(!gabled){
      b.box(0,h-.27,t-.05,span+.28,.31,.38,rail)
      b.box(0,h,t-.11,span,.48,.25,color,face)
      b.box(0,h+.46,t-.11,span+.1,.089,.36,coping)
      if(cfg.site.snow)b.box(0,h+.549,t-.11,span+.113,.078,.38,0xd5e4ec)
      b.box(0,ground,t-.07,span,.32,.48,rail)
      if(!office)f.box(0,h-.53,t+.069,span,.139,.18,coping)
    }
    const corner=span*.5-.086
    b.box(-corner,.153,t-.024,.226,h-.15,.218,rail)
    b.box(corner,.153,t-.024,.226,h-.15,.218,rail)
    if(side===0||side===2){
      f.pipe([corner-.32,.21,t+.106],[corner-.32,h-.24,t+.106],.054,zinc)
      for(let y=1;y<h-.51;y+=3.58)f.box(corner-.32,y,t+.106,.166,.08,.166,tin)
    }
    if(!rustic&&!shed){
      if(road){
        const left=-max(1.56,span*.116),right=span*.5-.26
        const length=min(9.21,right-left-.17),cx=left+length*.5+.09
        b.box(cx,3.055,t+.13,length,.904,.21,0x282d2b)
        b.wall(cx,3.069,t+.259,length-.06,.859,cfg.label??44+sign)
        dirt.wall(cx,3.069,t+.267,length-.06,.858,74)
        const canopy=span*.5-.19
        const count=Math.ceil(canopy*1.14)
        const tear=Math.floor(worn()*count)
        for(let j=0;j<count;j++){
          const l=left+(canopy-left)*j/count,r=left+(canopy-left)*(j+1)/count
          const sag=j===tear?.71:j===tear-1?.41:worn()*.086
          const drop=l<1.06&&r> -1.06?min(.093,sag):sag
          const a=[l,2.54,t+1.15],c=[r,2.54-drop,t+1.15-drop*.7]
          const u=[r,3.05,t],v=[l,3.05,t]
          if(j!==tear||!collapsed){
            f.panel(a,c,u,v,30,cfg.site.snow?0xc3d4df:outdoor)
            f.panel(c,a,v,u,30,outdoor,.46,.53)
            const e=[l,2.351,t+1.143],g=[c[0],c[1]-.185,c[2]]
            f.panel(e,g,c,a,30,outdoor,.74,.88)
            f.panel(a,c,g,e,30,outdoor,.61,.63)
          }
          f.pipe(v,a,.021,zinc,4)
        }
        for(const at of [left,canopy])f.pipe([at,2.21,t],[at,2.56,t+1.11],.041,zinc)
      }else if(side!==2){
        f.box(0,.17,t+.08,span-.41,.54,.20,0x96938a,1)
        dirt.wall(0,.17,t+.191,span-.41,.54,74)
      }
    }
    for(let i=0;i<bays;i++){
      const center=(i+.5-bays*.5)*step
      const burned=levels>1&&worn()<.18
      if(office)b.box(center-step*.5,.33,t+.014,.18,h-.43,.26,rail)
      for(let l=0;l<levels;l++){
        const floorY=l?apron+ground+(l-1)*floorHeight:apron
        let m=office?12:rustic||timber?16:8
        let height=office?2.55:rustic?1.37:1.85,width=step*(office?.93:rustic?.57:.65),sill=.78
        if(!l){
          if(road&&!rustic&&!shed){
            m=i===floor(bays/2)?24:20;width=step-.146
            sill=m===24?0:.23;height=2.59-sill
          }else if(shed){
            m=front?27:28
            width=m===27?step-.41:1.29;height=m===27?3.96:.98;sill=m===28?3.81:0
          }else if(front&&rustic&&i===floor(bays/2)){
            m=25;width=1.26;height=2.23;sill=0
          }else if(!rustic&&!road){
            if(i===0){m=8;width=step*.67;height=1.76;sill=1.07}
            else if(i===1){m=28;width=1.56;height=1.18;sill=1.43}
            else if(side===2&&i===2&&step>2.75){m=26;height=2.92;width=step-.21;sill=0}
            else {m=8;sill=1.24;height=1.84}
          }
        }
        const shade=.67+.34*random()
        const glazing=m<24
        if(glazing)m+=floor(random()*4)
        const y=floorY+sill
        if(!l){
          const entrance=side%2===0&&i===floor(bays/2)
          room.bay(side,center,step,t,entrance,m,sill,width,height,face,color,rail,shade)
          continue
        }
        // Inset the photographic reflection behind four actual reveals.
        // The opaque backing closes the inaccessible upper floor.
        const lft=center-width*.5,rgt=center+width*.5,top=y+height,back=t-.138
        const jamb=(step-width)*.5
        b.wall(center,floorY,t,step,sill,face,color,.78,.96)
        b.wall(center,top,t,step,floorHeight-height-sill+.001,face,color,.83,.94)
        for(const s of [-1,1]){
          b.wall(center+s*(width+jamb)*.5,y,t,jamb,height,face,color,.88,.97)
          const at=center+s*width*.5
          b.panel([at,y,s>0?back:t],[at,y,s>0?t:back],[at,top,s>0?t:back],[at,top,s>0?back:t],30,rail,.55,.77)
        }
        b.flat(center,y,(back+t)*.5,width,t-back,30,rail)
        b.panel([lft,top,back],[rgt,top,back],[rgt,top,t],[lft,top,t],30,rail,.46,.46)
        b.wall(center,y,back,width,height,m,0xffffff,shade*.78,shade)
        if(office)f.wall(center,y,t-.046,.047,height,30,zinc)
        else f.wall(center,y,t-.051,.057,height,30,rustic?light:dark)
        const broken=burned&&l<=3?worn()*.105:worn()
        if(broken<.44){
          dirt.wall(center,y,back+.009,width,height,broken<.31?68:71)
          if(broken<.13)dirt.wall(center,y+height-.03,t+.086,width*1.58,min(3.98,h-y-height+.06),61)
          if(burned&&l<4)dirt.wall(center,y-.73,t+.088,width*1.43,height+1.51,69)
        }
        if(!office){
          f.box(center,y+height,t+.063,width+.21,.135,.218,rail)
          if(sill>.08)f.box(center,y-.096,t+.11,width+.25,.115,.29,rail)
          for(const s of [-1,1])f.box(center+s*(width+.068)*.5,y,t+.042,.076,height,.156,rustic?light:dark)
        }
      }
    }
    for(let l=1;l<levels;l++){
      if(!office&&l%4===3)b.box(0,apron+ground+l*floorHeight-.034,t+.025,span,.205,.24,rail)
      if(office)b.box(0,apron+ground+l*floorHeight-.047,t+.03,span,.147,.216,rail)
    }
  }
  b.place(x,z,q);f.place(x,z,q)
  if(rustic)porch(b,f,cfg,room,rail)
  else if(!shed)annex(b,f,cfg,room,face,color,rail)
  if(!gabled&&levels>=3)escapeStair(f,w,d,ground+apron,levels,floorHeight)
  room.furnish()
  b.place(0,0)
  f.place(0,0)
  return h
}
