import {rng,smooth,clamp,lerp} from './land.js'
import {place} from './infected-atlas.js'
import {skin,shirt,leather,hair,ivory,trim,outer,joint,builder,spread,bodyY,trouserLeg,boot} from './figure.js'
import {angleAt,uAt,vAt,headPoint,jawWeight,mouthDepth,sculpt} from './infected-head.js'

const {sin,cos,PI,abs,exp,max,min,sign,hypot}=Math
const tau=PI*2
const rot=0,chest=1,head=2,jaw=3
export {pivots} from './figure.js'
export const variants=6

// 0 open work jacket, 1 plaid shirt and beard, 2 long hair and a torn tee,
// 3 hoodie, 4 road crew vest, 5 uniform shirt and duty belt.
const kinds=[
  {top:'tee',legs:'jeans',sleeves:[1,1],jacket:1,hair:'short',old:0,slim:1,boot:0},
  {top:'coat',legs:'cargo',sleeves:[.44,.62],hair:'bald',beard:1,old:1,slim:1.05,belly:1,boot:0},
  {top:'tee',legs:'jeans',sleeves:[.34,.2],hair:'long',old:0,slim:.9,boot:1},
  {top:'hood',legs:'cargo',sleeves:[1,1],hood:1,hair:'short',old:0,slim:1,boot:1},
  {top:'tee',legs:'jeans',sleeves:[1,.58],vest:1,hair:'thin',old:1,slim:1.02,boot:0},
  {top:'coat',legs:'cargo',sleeves:[.36,.36],duty:1,hair:'short',beard:.4,old:1,slim:1,boot:0}
]

// Recut three patterns for the more extreme poses. Only the first six
// enter civilian selection, so switching modes preserves the original look.
export const outfits={brute:variants,stalker:variants+1,howler:variants+2}
kinds.push({...kinds[4],logger:true,top:'coat',legs:'cargo',sleeves:[1,.62],belly:1},
  {...kinds[2],ragged:true,slim:.955,sleeves:[.39,.33]},
  {...kinds[3],scout:true,hair:'thin',old:1})
export const outfitCount=kinds.length

function skull(b,m,fine,r){
  const {sheet,tube,ball,rings,vertex,index}=b,g=(x,c,s)=>exp(-(((x-c)/s)**2))
  const hairy=m.hair!=='bald',tile=m.old?'old':'face'
  const line=(a,y,z)=>{
    // Where hair grows: above the brow, behind the temples, down to the nape.
    const front=cos(a),edge=1.727-.028*smooth(.75,.2,front)-.075*smooth(.3,-.25,front)-.022*smooth(-.2,-.9,front)
    const thin=m.hair==='thin'?.045*smooth(-.35,.5,front):0
    return smooth(edge-.006,edge+.012,y-thin+.004*sin(a*23)+.003*sin(a*41))
  }
  const eyes=vAt(.42,1.656),lips=vAt(0,1.5735)
  sheet({
    us:spread(fine?46:16,u=>.5+3.4*g(u,.5,.07)+1.4*g(u,.5,.17)),
    vs:spread(fine?48:15,v=>.55+2.6*g(v,lips,.05)+1.5*g(v,eyes,.05)+.6*g(v,.5,.16)),
    shape:(u,v)=>headPoint(angleAt(u),v),tile,type:skin,
    bone:p=>{const w=jawWeight(p[0],p[1],p[2]);return w<.002?head:[head,jaw,1-w]},
    tint:(p,u,v)=>{
      const x=abs(p[0]),y=p[1],front=smooth(.03,.08,p[2])
      const eye=exp(-(((x-.031)/.0175)**2+((y-1.6535)/.0125)**2))*front
      const under=exp(-(((x-.026)/.013)**2+((y-1.64)/.008)**2))*front
      const cheek=exp(-(((x-.047)/.014)**2+((y-1.602)/.02)**2))*front
      const mouth=mouthDepth(p[0],y,m.old)*front
      const lip=front*smooth(.031,.024,x)*exp(-(((y-1.5735)/.0125)**2))*(1-mouth)
      const grown=hairy?line(angleAt(u),y,p[2]):.12*line(angleAt(u),y,p[2])
      let k=1-.5*eye-.26*under-.24*cheek
      const c=[k*(1+.05*under),k*(1-.16*eye-.12*under-.05*cheek),k*(1-.02*eye)]
      const t=[.58,.36,.36]
      for(let i=0;i<3;i++){
        c[i]=lerp(c[i],t[i],lip*.62)
        c[i]=lerp(c[i],[.075,.012,.012][i],mouth)
        c[i]=lerp(c[i],[.06,.05,.044][i],grown*.95)
      }
      return c
    }
  })
  // Neck with both long muscles, the windpipe and the collar bones.
  const neck=rings([[1.335,0,-.004,.128,.092,.09],[1.385,0,-.006,.128,.088,.092],[1.425,0,-.008,.108,.076,.086],
    [1.455,0,-.004,.09,.064,.076],[1.482,0,.002,.066,.057,.066],[1.515,0,.012,.054,.051,.057],
    [1.55,0,.018,.051,.047,.055],[1.6,0,.02,.05,.04,.055]])
  sheet({nu:fine?24:9,nv:fine?14:5,type:skin,smoothed:true,bone:p=>[chest,head,smooth(1.475,1.562,p[1])],
    shape:(u,v)=>{
      const q=neck(u*tau-PI,v)
      if(m.logger||m.ragged||m.scout){
        // Keep the base of the throat inside the stretched neckline.
        const tuck=.77+.23*smooth(1.4,1.468,q[1])
        q[0]*=tuck;q[2]*=tuck
      }
      return q
    },
    bulge:([x,y,z])=>{
      if(z<0)return 0
      const k=clamp((y-1.448)/.12),ax=abs(x)
      return (m.scout?.009:.0062)*g(ax,lerp(.009,.046,k),.0085)*smooth(1.44,1.462,y)+.004*g(ax,0,.009)*g(y,1.505,.028)-
        .005*g(ax,0,.01)*g(y,1.452,.012)+.0055*g(y,1.436+.1*ax,.0075)*smooth(.008,.03,ax)
    },
    tint:(p,u,v)=>.86-.22*g(p[1],1.56,.03)-.2*smooth(1.42,1.36,p[1])})
  for(const s of [-1,1]){
    // Ears: a bowl with a rolled rim.
    sheet({nu:fine?12:5,nv:fine?4:1,type:skin,smoothed:true,bone:head,
      shape:(u,v)=>{
        // Rings run from the hollow over the inner ridge to the rolled rim and
        // round to the back. The front edge is attached, the back stands off.
        const a=-s*u*tau,j=Math.round(v*4),k=fine?[.18,.5,.78,1,.9][j]:v?1:.15,deep=fine?[-.007,.0015,-.001,.0035,-.004][j]:v?.002:-.006
        const across=sin(a),up=cos(a),wide=.0165*(1+.2*up)*(across>0?.72:1)
        const q=across*wide*k-.004*up*k,y=1.631+up*.0285*k-.002
        return [s*(.0715+max(0,.012-q)*.36+deep*.9),y,.004+q*.92+deep*.4]
      },tint:(p,u,v)=>fine?[.42,.74,.62,.95,.7][Math.round(v*4)]:.75})
  }
  // Two rows of worn teeth sit behind the lips and part with the jaw.
  for(const upper of [1,0]){
    const n=fine?26:7
    sheet({nu:n,nv:fine?3:1,wrap:false,type:ivory,bone:upper?head:jaw,smoothed:true,
      shape:(u,v)=>{
        const x=(u-.5)*.047,tooth=u*8.5,gap=abs((tooth%1)-.5)*2,worn=.0014*sin(Math.floor(tooth)*4.7+upper*2)
        const z=.0935-.0125*(x/.0235)**2-.0012*gap*gap-.0016*(1-v)
        const long=.0105-.0016*gap**6+worn
        return upper?[x,1.5835-long*(1-v),z]:[x,1.5605+long*v*.86,z-.0022]
      },
      tint:(p,u,v)=>{
        const tooth=u*8.5,i=Math.floor(tooth),gap=abs((tooth%1)-.5)*2
        const lost=(i*7+(upper?3:1)+(m.old?2:0))%9===0?.1:1,root=upper?v:1-v
        const k=lost*(1-.75*smooth(.8,1,gap))*(.7+.3*sin(i*3.1)**2)
        return [k*(.62-.1*root),k*(.55-.24*root),k*(.36-.16*root)]
      }})
  }
  if(!hairy&&!m.beard)return
  // Locks are flat cards that lie on the scalp, then fall under their weight.
  const at=[]
  function lock(a,v,length,wide,turn,kind,loose,tone){
    const n=fine?4:2,start=b.count(),path=[]
    let y
    headPoint(a,v,at)
    let x=at[0],z=at[2],free=false
    y=at[1]
    const centre=.006
    for(let i=0;i<=n;i++){
      const d=hypot(x,z-centre)||1,k=i/n,lift=.0035+loose*(k*1.25-.2*k*k)
      const up=smooth(1.70,1.775,y),nx=x/d*(1-up),nz=(z-centre)/d*(1-up),l=hypot(nx,up,nz)
      path.push([x+nx/l*lift,y+up/l*lift,z+nz/l*lift,nx/l,up/l,nz/l,a])
      const step=length/n
      a+=turn*step/.09
      if(!free&&y>1.665){
        // Walk along the scalp until it curves back under.
        let next=v
        for(let q=0;q<14;q++){next-=.0045;headPoint(a,next,at);if(hypot(at[0]-x,at[1]-y,at[2]-z)>=step)break}
        v=next;x=at[0];y=at[1];z=at[2]
      }else{
        free=true
        const out=y>1.52?-.02:.1
        y-=step*.985;x+=sin(a)*step*out;z+=cos(a)*step*out-.02*step
      }
    }
    for(let i=0;i<=n;i++){
      const [x,y,z,nx,ny,nz,a]=path[i],w=wide*(1-.35*(i/n)**2)*.5,tx=cos(a),tz=-sin(a)
      for(const k of fine?[-1,0,1]:[-1,1]){
        const drop=abs(k)*w*.22
        vertex([x+tx*w*k-nx*drop,y-ny*drop,z+tz*w*k-nz*drop],
          (([a,b,c])=>{const l=hypot(a,b,c);return [a/l,b/l,c/l]})([nx+tx*k*.35,ny+.12,nz+tz*k*.35]),
          m.hair==='long'?p=>[head,chest,.55*smooth(1.545,1.44,p[1])]:head,hair,tone*(.62+.5*i/n),1,[k,y],
          place('hair',(kind+.5+.44*k)/3,1-i/n*.99))
      }
    }
    const c=fine?3:2
    for(let i=0;i<n;i++)for(let j=0;j<c-1;j++){const o=start+i*c+j;index.push(o,o+c,o+1,o+1,o+c,o+c+1)}
  }
  if(hairy){
    const long=m.hair==='long',thin=m.hair==='thin',n=fine?(long?92:thin?48:104):(long?26:thin?12:22)
    for(let i=0;i<n;i++){
      // Even turns around the crown, outer rings first so upper locks overlap.
      const a=(i*2.39996+r()*.3)%tau-PI,front=cos(a),ring=1-i/n
      const y=thin?1.665+.055*r():1.7795-.0695*ring**.8-(front<0?.045*ring*r():0)
      if(line(a,y,0)<.5)continue
      const v=vAt(a,y),tone=.7+.55*r()
      const length=long?(front>.55?.11+.05*r():.2+.11*r()):thin?.035+.03*r():front>.5?.045+.03*r():.055+.035*r()
      lock(a,v,length,(long?.034:.03)*(fine?1:1.75),(r()-.5)*(long?.3:1.3)+(front>.3&&!long?.55:0)+(long&&front>.4?(sin(a)>0?.9:-.9):0),
        r()<.6?0:r()<.7?1:2,long?.005+.007*r():.004+.009*r(),tone)
    }
  }
  if(m.beard>=1&&fine)for(let i=0;i<54;i++){
    const a=(r()-.5)*2.5,x=sin(a),z=cos(a),low=r()
    const y=1.538+.034*smooth(.3,1.1,abs(a))+.022*low,q=headPoint(a,vAt(a,y)),out=sculpt(q[0],q[1],q[2],m.old)+.002
    const px=q[0]+x*out,pz=q[2]+z*out,start=b.count(),l=.022+.014*r()+.022*z*z*(1-low),w=.0125
    for(let k=0;k<3;k++)for(const e of [-1,1]){
      const t=k/2
      vertex([px+cos(a)*w*e*(1-.3*t)+x*(.006*sin(t*2.2)),q[1]-l*t,pz-sin(a)*w*e+z*(.008*sin(t*2.2))],
        [x*.97/hypot(x*.97,.18,z),-.18/hypot(x*.97,.18,z),z/hypot(x*.97,.18,z)],jaw,hair,(.55+.5*r())*(1-.2*t),1,[e,y],place('hair',(1+.5+.44*e)/3+(r()<.4?1/3:0)*0,1-t*.99))
    }
    for(let k=0;k<2;k++){const o=start+k*2;index.push(o,o+2,o+1,o+1,o+2,o+3)}
  }
}

const hem=.88
export function infectedGeometry(variant,fine){
  const m=kinds[variant],r=rng(26171+variant*113),b=builder(fine),{sheet,rings,tube,ball}=b
  const recut=variant>=variants
  // Cloth around the armhole follows both the ribs and the arm.
  const torsoBind=p=>{
    const w=(recut?.31:.62)*smooth(.125,.205,abs(p[0]))*smooth(1.25,1.385,p[1])
    return w>.002?[chest,p[0]<0?4:10,w]:[rot,chest,smooth(.95,1.129,p[1])]
  }
  const S=m.slim
  skull(b,m,fine,r)
  const belly=m.belly?.022:0,bust=m.hair==='long'?.012:0
  const bodyRows=[
    [.885,0,-.004,.171*S,.112,.12],[.94,0,-.004,.169*S,.111+belly*.6,.117],[1.0,0,-.004,.161*S,.106+belly,.106],
    [1.07,0,-.003,.153*S,.102+belly,.098],[1.14,0,-.002,.155*S,.106+belly*.7,.099],[1.21,0,0,.164*S,.113+belly*.3+bust*.5,.105],
    [1.28,0,0,.175*S,.119+bust,.113],[1.335,0,-.004,.186*S,.119+bust*.5,.117],[1.38,0,-.009,.197*S,.111,.115],
    [1.415,0,-.012,.2*S,.1,.108],[1.436,0,-.014,.194*S,.089,.098],[1.453,0,-.014,.168*S,.078,.089],
    [1.469,0,-.013,.13*S,.069,.081],[1.483,0,-.01,.092,.064,.073],[1.497,0,-.007,.071,.062,.067]
  ]
  const body=rings(bodyRows),duty=m.duty?.052:0
  const span=y=>clamp((y-hem)/.62)
  // The collar dips at the front, the hem hangs unevenly.
  const torso=(u,v,grow=0,dip=.052)=>{
    const a=(u-.5)*tau,q=body(a,v,.94-.09*exp(-(((v-.8)/.13)**2))),front=max(0,cos(a))
    q[1]-=dip*front*front*smooth(1.4,1.49,q[1])
    if(grow){const l=hypot(q[0],q[2])||1;q[0]+=q[0]/l*grow;q[2]+=q[2]/l*grow;q[1]+=grow*smooth(1.39,1.45,q[1])}
    return q
  }
  const rowsV=fine?[0,.03,.07,.12,.17,.22,.27,.32,.37,.42,.47,.52,.57,.62,.67,.72,.77,.82,.86,.9,.94,.97,1]:[0,.1,.22,.34,.48,.62,.76,.86,.94,1]
  const edge=y=>.86+.14*smooth(.9,.98,y)
  sheet({nu:fine?34:13,vs:rowsV,type:shirt,tile:m.top,bone:torsoBind,
    shape:(u,v)=>{const q=torso(u,v);if(duty){const k=smooth(1.0,.94,q[1]);q[0]*=1-.07*k;q[2]*=1-.09*k}return q},
    map:(u,v)=>[u,span(bodyY(bodyRows,v))],fray:(u,v)=>duty?1:v*.62,
    tint:(p,u,v)=>edge(p[1])*(1-.2*smooth(.965,1,v))})
  if(m.top==='coat'){
    // Collar leaves, folded over a stand.
    for(const s of [-1,1])sheet({nu:fine?8:3,nv:fine?3:1,wrap:false,type:shirt,smoothed:true,bone:chest,tint:(p,u,v)=>.82+.3*v,
      shape:(u,v)=>{
        const a=s>0?.12+u*(PI-.1):-(PI+.02)+u*(PI-.1),c=cos(a),near=max(0,c)
        const k=v,out=.003+.019*sin(k*2)+.004,y=1.493-.052*near*near+.012*(1-(1-k)**2)-.047*k*k*(1+.55*near**3)
        return [sin(a)*(.069+out*1.05),y,-.008+c*(c>0?.061:.066)+c*out]
      }})
  }else if(m.top==='tee'&&fine)sheet({nu:26,nv:2,type:shirt,smoothed:true,bone:chest,tint:(p,u,v)=>.92-.22*(v>.9),
    shape:(u,v)=>{const q=torso(u,.955+.045*v,.0035-.004*v);return q}})
  if(m.hood){
    // The hood lies in folds behind the neck, open at the throat.
    sheet({nu:fine?26:9,nv:fine?9:4,type:shirt,smoothed:true,bone:p=>[chest,head,.25*smooth(1.47,1.55,p[1])],
      shape:(u,v)=>{
        const a=(u-.5)*tau,c=cos(a),back=smooth(.45,-.7,c),k=v*PI*1.25
        const bulk=.016+.036*back,w=.074+.02*back,mid=1.478-.045*max(0,c)**2+.008*back
        const ring=bulk*(1+.09*sin(a*7+v*5)*back)
        return [sin(a)*(w+ring*sin(k)*.9),mid+ring*cos(k)*1.05-.035*back*smooth(.2,.7,v),-.012+c*(c>0?.068:.074)+c*ring*sin(k)*1.1]
      },tint:(p,u,v)=>1.02-.5*smooth(.78,1,v)-.42*smooth(.12,0,v)})
    if(fine)for(const s of [-1,1])tube([[s*.03,1.438,.066,.0027],[s*.034,1.405,.093,.0027],[s*.036,1.34,.117,.0027],[s*.04,1.27+.02*s,.126,.0027],[s*.04,1.252+.02*s,.126,.0036]],5,chest,trim,[.34,.33,.3])
  }
  if(m.jacket){
    // Worn open: two fronts that swing clear of the shirt underneath.
    const open=.36
    sheet({nu:fine?34:12,vs:rowsV.filter(v=>v<.985),wrap:false,type:outer,tile:'coat',bone:torsoBind,
      shape:(u,v)=>{
        const a=PI*2*u,k=smooth(open*1.7,0,min(u,1-u)*tau),sweep=open+.1*smooth(.55,0,v)
        const q=torso((.5+(sweep+a*(tau-2*sweep)/tau)/tau)%1,v,.0135+.012*k+.008*smooth(.3,0,v),.03)
        q[1]-=.02*smooth(.12,0,v)
        return q
      },
      map:(u,v)=>[(.56+u*.88)%1,span(bodyY(bodyRows,v))],fray:(u,v)=>.03+v*.6,
      tint:(p,u,v)=>edge(p[1])*(1-.25*smooth(.02,0,min(u,1-u)))})
    for(const s of [-1,1]){
      // Lapels roll back from the opening and meet the collar at the nape.
      sheet({nu:fine?12:5,nv:fine?3:1,wrap:false,type:outer,smoothed:true,bone:torsoBind,tint:(p,u,v)=>.74+.4*v,
        shape:(u,v)=>{
          const y=lerp(1.13,1.5,min(1,u*1.55)),round=max(0,(u-.645)/.355),a=s*lerp(.37+.12*smooth(1.35,1.48,y),PI,round)
          const q=torso(.5+a/tau,clamp((y-.885)/.605)**.93,.018,.02*(1-round)),wide=(.016+.05*smooth(1.13,1.4,y))*(1-.25*round)
          const n=hypot(q[0],q[2]),k=v*s
          return [q[0]+cos(a)*wide*k*(1-round)+q[0]/n*(.009*sin(v*PI)+.03*v*round),q[1]-.012*v*(1-round)+round*(.026-.055*v*v),q[2]-sin(a)*wide*k*(1-round)+q[2]/n*(.011*sin(v*PI)+.03*v*round)]
        }})
      if(fine)tube(Array.from({length:7},(_,i)=>{const q=torso(.5+s*(open+.1-.08*i/6)/tau,.02+i*.085,.027,.03);return [q[0],q[1],q[2],.0024]}),4,torsoBind,trim,[.16,.15,.13])
    }
  }
  if(m.vest)sheet({nu:fine?32:12,vs:rowsV.filter(v=>v>.1&&v<.955),wrap:false,type:outer,tile:'tee',depth:.55,bone:torsoBind,
    shape:(u,v)=>{
      const gap=.05+.04*smooth(.3,0,v)
      return torso((.5+gap/tau*1.6+u*(1-gap/tau*3.2))%1,v,.0125,.075)
    },
    map:(u,v)=>[(.51+u*.98)%1,span(bodyY(bodyRows,v))],fray:(u,v)=>.03+v*.5,
    tint:(p,u,v)=>1-.4*smooth(.016,0,min(u,1-u))-.3*smooth(.935,.955,v)})
  if(m.logger){
    // The flap of the snapped radio pocket follows the vest binding.
    for(const flap of [false,true])sheet({nu:fine?9:4,nv:fine?5:2,wrap:false,type:outer,bone:torsoBind,
      shape:(u,v)=>{
        const a=.13+.6*u,y=flap?1.306+.042*v-.012*sin(PI*u)*(1-v):1.218+.113*v
        const puff=.014*sin(PI*u)*sin(PI*v)
        return [sin(a)*.213,y,cos(a)*(.14+puff+(flap?.016-.012*v:0))]
      },tint:(p,u,v)=>flap?.55+.22*v:.53+.22*sin(PI*u)})
    if(fine)ball(.089,1.31,.145,.006,.006,.003,chest,trim,[.12,.106,.08],8)
  }

  // Belt, buckle and the seat of the trousers.
  const waist=rings([[.918,0,-.006,.17,.104,.112],[.93,0,-.006,.172,.107,.114],[.955,0,-.006,.17,.105,.112],[.966,0,-.006,.166,.101,.108]])
  sheet({nu:fine?26:10,nv:fine?3:1,type:leather,bone:rot,shape:(u,v)=>{const q=waist((u-.5)*tau,v,.95);q[0]*=.955*(m.duty?1.03:1);q[2]*=m.duty?1.03:1;return q},tint:m.duty?.34:.72})
  if(fine){
    if(m.duty||m.hair==='long')tube([[-.024,.926,.104,.0032],[-.024,.958,.103,.0032],[.024,.958,.103,.0032],[.024,.926,.104,.0032],[-.024,.926,.104,.0032]],5,rot,trim,[.13,.12,.09])
    if(m.duty)for(const [a,w,h,d] of [[-1.25,.03,.05,.018],[-.8,.022,.032,.014],[.75,.024,.036,.015],[1.35,.028,.1,.02],[2.4,.03,.034,.014]]){
      const x=sin(a)*.168,z=-.006+cos(a)*.11
      sheet({nu:8,nv:5,type:leather,bone:rot,tint:.3,smoothed:true,shape:(u,v)=>{
        const t=u*tau,q=v<.01||v>.99?.4:1,e=k=>sign(k)*abs(k)**.45
        const c=e(cos(t))*d*q,s=e(sin(t))*w*q
        return [x+sin(a)*c+cos(a)*s,.945-(h>.06?.045:0)+(v-.5)*2*h*.62,z+cos(a)*c-sin(a)*s]
      }})
    }
  }
  if(m.duty)ball(-.088,1.352,.106,.0125,.0155,.004,chest,trim,[.5,.39,.17],fine?10:6)

  for(const s of [-1,1]){
    const arm=s<0?4:10,elbow=arm+1,wrist=arm+2,foot=arm+5
    const long=m.sleeves[s<0?0:1],full=long>.9,bend=joint(arm,1.115,.054)
    const upper=p=>{
      const w=.6*smooth(.225,.15,abs(p[0]))*smooth(1.27,1.39,p[1])
      return w>.002?[arm,chest,w]:bend(p)
    }
    const coat=m.logger?.009:m.jacket?.006:m.hood?.004:0
    // Sleeves close over the ball of the shoulder, so raising an arm turns
    // the cap in place instead of tearing it out of the armhole.
    const thick=(m.slim<.95?.9:1)*(full?1:1.03)*(m.logger?1.11:1)
    const sleeveRows=[]
    for(let i=0;i<5;i++){
      const a=PI*.5*(1-i/4.6)
      // Extra cloth from the shoulder seam to the armpit keeps the cap
      // tucked under the yoke through a full overhead reach.
      const inset=recut?.026*sin(a):0
      sleeveRows.push([1.378+.05*sin(a)+inset*.55,s*(.197+.0052*i-inset),-.009+.001*i,max(.0008,cos(a)*.0575*thick),max(.0008,cos(a)*.064*thick),max(.0008,cos(a)*.066*thick)])
    }
    for(const [y,x,z,w,f,d] of [[1.34,.223,-.004,.0575,.0625,.0645],[1.28,.236,-.002,.0535,.0585,.0595],[1.22,.2475,-.001,.051,.0555,.0555],
      [1.165,.258,-.001,.049,.053,.0535],[1.115,.266,-.002,.0475,.051,.053],[1.06,.2685,0,.0475,.0515,.052],[1,.2695,.001,.045,.049,.0495],[.94,.2705,.001,.041,.045,.045],[.9,.271,.002,.0385,.0425,.042],[.862,.271,.002,.037,.041,.0405]])
      sleeveRows.push([y,s*x,z,w*thick+coat,f*thick+coat,d*thick+coat])
    const cut=full?sleeveRows.length:5+Math.round(long*10),used=sleeveRows.slice(0,cut).reverse(),sleeve=rings(used)
    const loose=full?0:.009,low=used[0][0]
    sheet({nu:fine?16:7,vs:fine?Array.from({length:cut*2-5},(_,i)=>(i<(cut-5)*2?i/2:i-(cut-5))/(cut-1)):Array.from({length:Math.ceil(cut*.55)+1},(_,i,n=Math.ceil(cut*.55))=>i/n),
      type:m.jacket?outer:shirt,tile:'sleeve',depth:v=>smooth(1.41,1.32,bodyY(used,v)),
      bone:full?p=>p[1]>.98?upper(p):[elbow,wrist,1-smooth(.825,.895,p[1])]:upper,
      shape:(u,v)=>{
        const q=sleeve((u-.5)*tau,v),k=loose*smooth(.35,0,v)*1.2,cx=lerp(s*.25,s*.23,v)
        if(k){q[0]+=(q[0]-cx)*k*16;q[2]+=q[2]*k*16;q[1]-=.006*sin(u*tau*2)*smooth(.2,0,v)}
        return q
      },
      map:(u,v)=>[s>0?u:1-u,clamp((bodyY(used,v)-.83)/.66)],fray:(u,v)=>full?1:.012+(bodyY(used,v)-low),
      tint:(p,u,v)=>(p[1]>1.4?1-.16*smooth(1.4,1.36,p[1]):1)*(v<.02?.72:1)})
    if(m.hood||m.jacket)sheet({nu:fine?14:6,nv:fine?3:1,type:m.jacket?outer:shirt,smoothed:true,bone:p=>[elbow,wrist,1-smooth(.825,.895,p[1])],tint:(p,u,v)=>.66+.2*v,
      shape:(u,v)=>{const a=(u-.5)*tau,k=.038+coat*.6+.003*sin(v*PI);return [s*.271+sin(a)*k,.845+v*.036,.002+cos(a)*(k+.004)]}})
    if(fine&&m.sleeves[s<0?0:1]>.4&&!full){
      // Rolled up to the elbow in two turns.
      sheet({nu:16,nv:5,type:shirt,smoothed:true,bone:upper,tint:(p,u,v)=>.7+.36*sin(v*PI),shape:(u,v)=>{
        const a=(u-.5)*tau,k=v*tau*.8,g=.0068+.002*sin(a*5),x=lerp(used[0][1],used[1][1],.5)
        return [x+sin(a)*(used[0][3]+.0135+g*cos(k)),low+.016+.0145*sin(k)*-1+.004*sin(a*3),cos(a)*(used[0][4]+.0135+g*cos(k))]
      }})
    }
    const bare=rings([[.838,s*.271,.004,.0245,.032,.031],[.868,s*.271,.003,.0275,.033,.033],[.92,s*.2705,.002,.032,.037,.037],
      [.98,s*.27,.003,.0385,.043,.042],[1.04,s*.2695,.003,.0435,.048,.045],[1.08,s*.268,.001,.0425,.0445,.044],[1.115,s*.266,-.001,.0385,.04,.044],
      [1.16,s*.258,-.001,.039,.042,.043],[1.23,s*.246,0,.043,.049,.046],[1.31,s*.231,0,.046,.052,.05],[1.36,s*.22,-.001,.043,.05,.05]])
    const top=full?.32:1
    sheet({nu:fine?14:6,nv:fine?(full?6:16):full?2:6,type:skin,tile:'arm',depth:.8,
      bone:p=>p[1]>.98?upper(p):[elbow,wrist,1-smooth(.811,.889,p[1])],
      shape:(u,v)=>bare((u-.5)*tau,v*top),map:(u,v)=>[s>0?u:1-u,clamp((.838+v*top*.522-.73)/.48)],tint:p=>.96-.1*smooth(1.0,1.15,p[1])})
    hand(b,s,wrist,s<0?16:18,fine)

    const l=trouserLeg(b,s,{tile:m.legs,wide:.95*(m.slim<.95?.93:1),fine})
    boot(b,l,s,foot,m.boot,fine)
  }
  return b.finish()
}
// A narrow palm with tendons, long fingers and swollen joints.
function hand({sheet,tube,rings,ball},s,wrist,knuckle,fine){
  const x0=s*.271,flex=p=>p[1]>.738?[wrist,knuckle,1-smooth(.74,.77,p[1])]:[knuckle,knuckle+1,1-smooth(.701,.728,p[1])]
  const palm=rings([[.748,s*.2735,.008,.0095,.035,.036],[.757,s*.2735,.008,.013,.0385,.0385],[.785,s*.273,.009,.0145,.0395,.037],[.812,s*.272,.008,.0165,.036,.033],[.835,s*.271,.005,.0215,.03,.03],[.86,s*.271,.004,.025,.031,.031]])
  sheet({nu:fine?14:6,nv:fine?6:2,type:skin,tile:'arm',depth:.7,bone:flex,shape:(u,v)=>palm((u-.5)*tau,v,.85),
    map:(u,v)=>[s>0?u:1-u,v*.27],tint:(p,u,v)=>.86-.2*smooth(.3,0,v)})
  if(!fine){
    sheet({nu:5,nv:3,type:skin,bone:flex,tint:.66,shape:(u,v)=>{const a=(u-.5)*tau,k=[.35,.85,1,1][Math.round(v*3)];return [x0-s*.012*(1-v)+sin(a)*.0105*k,lerp(.662,.755,v),.008+cos(a)*.036*k]}})
    return
  }
  for(let j=0;j<4;j++){
    const f=j-1.5,z=.0085-f*.0195,long=[.083,.093,.088,.069][j],bow=.018+.007*(j%2),top=.756
    const at=(k,r,t)=>[x0+s*.003-s*bow*k*k,top-long*k,z-f*.004*k,r,1,t]
    tube([at(-.12,.0098,.8),at(.08,.0098,.78),at(.3,.0072,.76),at(.44,.0084,.66),at(.58,.0066,.72),at(.74,.0072,.6),at(.88,.006,.5),at(1,.0034,.3),at(1.06,.0008,.2)],7,flex,skin,.7)
  }
  tube([[x0-s*.002,.832,.022,.011,1,.82],[x0-s*.008,.812,.041,.0125,1,.8],[x0-s*.015,.786,.0545,.0095,1,.74],[x0-s*.021,.768,.0595,.0098,1,.66],[x0-s*.027,.75,.061,.0075,1,.6],[x0-s*.031,.738,.0595,.0042,1,.34],[x0-s*.032,.734,.059,.0008,1,.2]],7,wrist,skin,.7)
}

