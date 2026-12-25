import {unzlibSync} from 'three/addons/libs/fflate.module.js'
import heads from './models/operators.json' with {type:'json'}
import {smooth,clamp,lerp} from './land.js'
import {skin,eye} from './survivor-sew.js'
import {plans,eyeball,bones} from './survivor-frame.js'

const {sin,cos,abs,exp,max,min,PI,hypot,sqrt}=Math
const tau=2*PI
const spot=(x,c,s)=>exp(-(((x-c)/s)**2))
export const swap=Object.entries(bones).reduce((s,[n,i])=>{
  s[i]=bones[n.endsWith('L')?n.slice(0,-1)+'R':n.endsWith('R')?n.slice(0,-1)+'L':n]
  return s
},[])

const unpack=data=>unzlibSync(Uint8Array.from(atob(data),c=>c.charCodeAt(0)))
const cache=new Map()
function read(look){
  if(cache.has(look))return cache.get(look)
  const {data,full,far,lashes}=heads[look],raw=unpack(data),bytes=new DataView(raw.buffer,raw.byteOffset,raw.byteLength)
  const indices=key=>{const a=unpack(key);return new Uint16Array(a.buffer,a.byteOffset,a.byteLength/2)}
  const pos=[],norm=[],cells=[],shade=[]
  for(let i=0;i<raw.length;i+=16){
    pos.push([0,2,4].map(k=>bytes.getInt16(i+k,true)*.00001))
    norm.push([6,7,8].map(k=>bytes.getInt8(i+k)/127))
    const u=bytes.getUint16(i+10,true)/65535,v=bytes.getUint16(i+12,true)/65535
    cells.push(u<.6||v<.13||v>.85?[-1,-1]:[(look==='male'?0:.5)+(u-.6)/.8,(v-.13)/.72])
    shade.push(raw[i+9]/255)
  }
  const out={pos,norm,cells,shade,full:indices(full),far:indices(far),lashes:lashes.map(row=>row.map(p=>p.map(v=>v*.00001)))}
  cache.set(look,out)
  return out
}

// A small radial depth map lets brows, beard and hair follow the actual
// subdivided head. The ear folds are kept out of the scalp projection.
export function faceOf(look){
  const model=read(look)
  if(model.surface)return model.surface
  const w=320,h=180,field=new Float32Array(w*(h+1))
  const coords=model.pos.map(([x,y,z])=>{
    x=clamp(x,-.073,.073);y-=.018;z+=.012
    return [Math.atan2(x,z)*w/tau,Math.atan2(y,hypot(x,z))*h/PI+h/2,hypot(x,y,z)]
  })
  for(let k=0;k<model.full.length;k+=3){
    const [x,y,a]=coords[model.full[k]],[x1,y1,b]=coords[model.full[k+1]],[x2,y2,c]=coords[model.full[k+2]]
    const u=x1-x-w*Math.round((x1-x)/w),v=y1-y,s=x2-x-w*Math.round((x2-x)/w),t=y2-y
    const d=u*t-v*s
    if(d<=0)continue
    for(let j=Math.ceil(min(y,y1,y2));j<=max(y,y1,y2);j++)
      for(let i=Math.ceil(x+min(0,u,s));i<=x+max(0,u,s);i++){
        const m=((i-x)*t-(j-y)*s)/d,n=(u*(j-y)-v*(i-x))/d
        if(m<0||n<0||m+n>1)continue
        const q=j*w+(i+w)%w
        field[q]=max(field[q],a+m*(b-a)+n*(c-a))
      }
  }
  for(let i=0;i<w;i++)for(const sign of [1,-1]){
    let r=.08
    for(let j=h/2;j>=0&&j<=h;j+=sign){
      const k=j*w+i
      if(!field[k])field[k]=r
      r=field[k]
    }
  }
  return model.surface=(x,y,z)=>{
    y-=.018;z+=.012
    const a=Math.atan2(x,z)*w/tau+w,b=Math.atan2(y,hypot(x,z))*h/PI+h/2
    const i=Math.floor(a),j=min(h-1,Math.floor(b)),l=j*w+i%w,r=j*w+(i+1)%w
    return hypot(x,y,z)-lerp(lerp(field[l],field[r],a-i),lerp(field[l+w],field[r+w],a-i),b-j)
  }
}

export function beardMask(x,y,z){
  const a=abs(x),line=-.057+.027*smooth(.028,.067,a)-.008*spot(a,.043,.016)+.002*sin(242*x+90*y)
  const jaw=smooth(line+.012,line-.012,y)*smooth(-.011,.015,z)*smooth(-.123,-.105,y)
  const burn=smooth(.059,.068,a)*smooth(-.008,.006,z)*smooth(.033,.019,z)*smooth(.02,.005,y)*smooth(-.061,-.03,y)
  const lips=1-smooth(1.2,.89,hypot(a/.027,(y+.069)/.011))*smooth(.065,.082,z)
  const upper=spot(y,-.053-.007*smooth(.008,.024,a),.007)*smooth(.033,.017,a)*smooth(.065,.084,z)
  return max(jaw*.8,burn*.82,upper)*lips*(1-.65*spot(a,.011,.008)*spot(y,-.082,.007))
}
export function browLine(look,t){
  const man=look==='male',arch=sin(PI*t*.86)
  return [lerp(.012,man?.052:.05,t),(man?.0125:.014)+arch*(man?.005:.007)-.005*smooth(.65,1,t),
    (man?.004:.0029)*(1-.73*smooth(.4,1,t))*smooth(-.2,.12,t)]
}
export function lashRoot(look,upper,t){
  const row=read(look).lashes[upper?0:1],u=t*(row.length-1),i=min(row.length-2,Math.floor(u))
  return row[i].map((n,j)=>lerp(n,row[i+1][j],u-i))
}
// Lid tissue rotates about the eye centre. At either corner the two
// margins meet, so progressively pin both the skin and the lashes there.
export function lidWeight(look,x,y,z){
  const [ex,,ez]=eyeball[look],a=abs(x)
  if(abs(a-ex)>.016||y<-.004||y>.014||z<=ez+.003)return 0
  const at=row=>{
    let i=1
    while(i<row.length-1&&row[i][0]<a)i++
    const l=row[i-1],r=row[i]
    return lerp(l[1],r[1],clamp((a-l[0])/(r[0]-l[0])))
  }
  const [upper,lower]=read(look).lashes,hi=at(upper),lo=at(lower)
  const edge=smooth(upper[0][0]-.001,upper[0][0]+.001,a)*smooth(upper.at(-1)[0]+.0005,upper.at(-1)[0]-.0006,a)
  const gap=clamp((hi-lo+.0006)/.0101)
  return gap*edge*smooth(lo,hi-.0005,y)*smooth(.014,hi+.001,y)*smooth(ez+.003,ez+.009,z)
}
export function hairLine(look,x,y,z){
  const a=abs(x),man=look==='male'
  const front=man?.064-.14*max(0,a-.041):.067-.012*(a/.04)**2+.002*sin(x*100)
  const side=man?.027+.012*smooth(.03,.05,y):lerp(.007,.04,smooth(-.03,.046,y))
  const burn=smooth(side+.006,side-.005,z)*smooth(-.036,-.012,y+.6*max(0,-z))*smooth(.045,.055,a)
  const over=smooth(-.006,-.026,z)*smooth(-.066+.058*smooth(-.03,-.012,z),-.057+.058*smooth(-.03,-.012,z),y)
  const ear=smooth(.067,.075,a)*smooth(.028,.014,y)*smooth(-.054,-.036,y)*smooth(.015,.002,z)
  return (1-ear)*clamp(max(smooth(front-.004,front+.004,y)*smooth(-.02,.02,y),burn,over))
}
export const capLine=p=>.0175+.2*p[2]+(p[2]>0?.02*p[2]:0)-.009*smooth(-.05,-.1,p[2])

// The balaclava needs to bend at the same places as the throat underneath.
export function headWeights(y,z){
  const head=smooth(-.158,-.066,y+.42*z),neck=smooth(-.213,-.161,y)
  return [bones.head,head,bones.neck,(1-head)*neck,bones.chest,(1-head)*(1-neck)]
}

export function head(shop,look,fine,{masked=false}={}){
  const model=read(look),indices=fine?model.full:model.far,man=look==='male'
  const [ox,oy,oz]=plans[look].eye,place=p=>[p[0]+ox,p[1]+oy,p[2]+oz]
  const lookup=new Int32Array(model.pos.length).fill(-1)
  function vertex(id){
    if(lookup[id]>=0)return lookup[id]
    const p=model.pos[id],[x,y,z]=p,a=abs(x),uv=model.cells[id]
    const lid=lidWeight(look,x,y,z)
    const bone=lid?[x>0?bones.lidL:bones.lidR,lid,bones.head,1-lid]:headWeights(y,z)
    const t=clamp((a-.012)/(man?.04:.038)),[bx,by,bh]=browLine(look,t)
    const brow=z>.036?spot(y,by,bh*1.25)*spot(a,bx,.003):0
    const stubble=man?beardMask(x,y,z):0
    const hair=hairLine(look,x,y,z)
    const dark=(1-.72*brow)*(1-.81*hair)*(1-.62*stubble)
    const tint=man?[.88,.87,.89]:[.84,.78,.75]
    // Contact shadow from the binding, falling away towards the eyes.
    const shade=masked?.59+.41*spot(a,.031,.025)*spot(y,.001,.014):1
    const ao=model.shade[id]*smooth(-.234,-.154,y)*shade
    return lookup[id]=shop.vertex(place(p),model.norm[id],bone,tint.map(v=>v*dark),skin,ao,1,stubble,x,y,uv)
  }
  for(let i=0;i<indices.length;i+=3)shop.face(vertex(indices[i]),vertex(indices[i+1]),vertex(indices[i+2]))
  eyes(shop,look,place,fine)
}

// A ball with a clear dome in front. Its own coordinates run in millimetres
// from the middle of the pupil, the iris is painted in the shader.
function eyes(shop,look,place,fine){
  const [ex,ey,ez,r]=eyeball[look]
  for(const s of [1,-1]){
    const rows=fine?16:4,n=fine?32:10,p=[],no=[],uv=[]
    for(let j=0;j<=rows;j++){
      const g=(j/rows)*1.75,row=[],nn=[],t=[]
      for(let i=0;i<=n;i++){
        const a=i/n*tau,x=cos(a)*sin(g),y=sin(a)*sin(g),z=cos(g),dome=.00045*smooth(.58,.1,g)
        row.push(place([s*ex+x*r,ey+y*r,ez+z*(r+dome)]))
        const b=.55*smooth(.56,.3,g)*smooth(0,.3,g),l=hypot(x*(1+b),y*(1+b),z)
        nn.push([x*(1+b)/l,y*(1+b)/l,z/l]);t.push([cos(a)*g*r*1000,sin(a)*g*r*1000])
      }
      p.push(row);no.push(nn);uv.push(t)
    }
    const bone=bones[s>0?'eyeL':'eyeR']
    shop.grid(p,no,(_,q,i,j)=>[bone,1,eye,1,look==='male'?0:1,0,uv[j][i][0],uv[j][i][1]],{})
  }
}
