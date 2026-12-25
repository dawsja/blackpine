import {finishId as mat} from '../urban-batch.js'
const {sin,cos,PI}=Math

// z is the outside face. Recess the sash in the reveal. Keep the
// transparent sheet separate so a whole district can share its draw.
export function sash(k,glass,x,y,z,w,h,c,style,broken=false,domestic=true){
  const pane=z-.117,rail=domestic?0xe2d8bc:0x575e5d
  const t=.043,r=w*.5
  if(glass){
    if(!broken)glass.wall(x,y,pane,w,h,mat.glass,0xd9ecf0,.68,1.21)
    else{
      // A missing centre with splinters still in the putty.
      for(let i=0;i<10;i++){
        const u=i/10,a=x-r+w*u,b=a+w*.101,s=i%2?1:-1
        const at=y+(s<0?h:0)
        glass.face([[a,at,pane,u,0],[b,at,pane,u+.1,0],[a+w*.029,at+s*h*(.076+.191*sin(i+style)**2),pane,u,.2]],mat.glass,0xc1d7d9,s<0)
      }
    }
  }
  if(!k)return
  for(const a of [-1,1]){
    k.box(x+a*(r-.042),y,pane,.072,h,.097,rail)
    k.box(x,y+(a>0?h-.07:0),pane,w,.07,.099,rail)
  }
  k.box(x,y-.07,z+.018,w+.277,.081,.38,c,domestic?mat.pine:30)
  k.box(x,y+h+.042,z+.062,w+.208,.057,.143,c)
  k.box(x,y,pane,.062,h,.109,rail)
  k.box(x,y+h*(domestic?.5:.723),pane,w,t,.077,rail)
  if(w>1.38)for(const a of [-1,1])k.box(x+a*r*.49,y,pane,.024,h,.041,rail)
  if(!domestic)return
  // Cafe curtains or folded blinds on the interior side.
  const back=z-.273
  k.pipe([x-r-.139,y+h+.086,back],[x+r+.139,y+h+.086,back],.017,0x8b7754)
  if(style%3===1){
    for(let j=0;j<6;j++)k.box(x,y+h-.047-j*.066,back,w+.078,.038,.076,0xd6c9aa,mat.pine)
    for(const a of [-1,1])k.pipe([x+a*r*.63,y+h+.073,back+.025],[x+a*r*.63,y+h-.438,back+.025],.004,0xb9ae9d,4)
  }else for(const s of [-1,1]){
    const curtain=style%2?0x9f7661:0xd2c5a5
    // Two faces share the exact folds. Main wall material is front-sided.
    const pleat=(u,v)=>{
      const t=sin(PI*v),a=7*PI*u+v*.47
      return [x+s*(r+.105-u*w*(.235-.13*t+.045*v)),y-.047+v*(h+.132)+.018*cos(a)*(1-v),
        back+.047*sin(a)+.026*t,.81+.22*sin(a)+.065*v]
    }
    for(const flip of [false,true])k.grid(13,3,mat.cloth,curtain,pleat,flip)
  }
}

export function shutters(k,x,y,z,w,h,c){
  for(const s of [-1,1]){
    const a=x+s*(w*.5+.277)
    for(const j of [-1,1])k.box(a+j*.088,y,z+.047,.172,h,.063,c,mat.pine)
    for(const t of [.12,h-.21]){
      k.box(a,y+t,z+.088,.364,.098,.036,c,mat.pine)
      k.box(a-s*.092,y+t+.03,z+.11,.206,.038,.019,0x51493e)
    }
  }
}

export function eaves(k,span,edge,depth,slope,paint){
  for(const s of [-1,1]){
    const x=s*span
    k.pipe([x+s*.082,edge-.072,-depth],[x+s*.082,edge-.072,depth],.071,0x6e736f,8)
    for(let a=-depth+.21;a<depth;a+=.71){
      k.pipe([x,edge-.139,a],[x-s*.629,edge-.139+.629*slope,a],.072,paint,4)
    }
    const z=-depth+.765
    k.pipe([x+s*.082,edge-.05,z],[x-s*.249,edge-.424,z],.059,0x737773)
    k.pipe([x-s*.249,edge-.424,z],[x-s*.249,.271,z],.058,0x737773)
    k.pipe([x-s*.249,.271,z],[x+s*.055,.119,z],.061,0x606665)
  }
}
