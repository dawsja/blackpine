import * as T from 'three'
import {rng,smooth} from './land.js'

// One bolt of printed cloth for the player's jacket, sleeves and trousers.
// It repeats every 26 cm. The print has soft, grown shapes at three sizes, the
// weave is kept broad enough not to shimmer at arm's length.
const {floor,abs,sin,PI}=Math
const n=512
export function bakeFatigues(){
  const r=rng(40771)
  const field=(cells,ry=cells)=>{
    const g=Float32Array.from({length:cells*ry},r)
    return (x,y)=>{
      const u=x*cells,v=y*ry,i=floor(u),j=floor(v),a=smooth(0,1,u-i),b=smooth(0,1,v-j)
      const at=(p,q)=>g[((q%ry+ry)%ry)*cells+(p%cells+cells)%cells]
      return (at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b
    }
  }
  // Wider than tall, with frayed borders, like a screen-printed woodland.
  const shape=(cx,cy)=>{
    const big=field(cx,cy),mid=field(cx*3,cy*3),small=field(cx*9,cy*8)
    return (x,y)=>big(x,y)*.6+mid(x,y)*.28+small(x,y)*.12
  }
  const warpX=field(5),warpY=field(6),brown=shape(4,6),green=shape(5,7),dark=shape(5,9),tan=shape(6,10),fade=field(4),slub=field(170,24),slub2=field(24,170)
  const tone=[[133,126,92],[84,90,62],[88,71,50],[44,43,34],[158,147,109]]
  const color=new Uint8ClampedArray(n*n*4),relief=new Uint8ClampedArray(n*n*4)
  const thread=Float32Array.from({length:n*2},r)
  for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i+=4){
    const u=x/n,v=y/n,p=(u+.05*(warpX(u,v)-.5)+1)%1,q=(v+.05*(warpY(u,v)-.5)+1)%1
    let k=0
    if(green(p,q)>.49)k=1
    if(brown(p,q)>.565)k=2
    if(tan(p,q)>.635)k=4
    if(dark(p,q)>.615)k=3
    // Ripstop: a thicker thread every 6 mm in both directions.
    const rib=Math.max(0,1-abs((x%12)-1.5)/1.6,1-abs((y%12)-1.5)/1.6)
    const weave=(sin(x*PI/2)*sin(y*PI/2))*.5
    const line=(thread[x]+thread[n+y]-1)*.5+(slub(u,v)+slub2(u,v)-1)*.7
    const l=.93+.14*(fade(u,v)-.5)+.045*rib+.055*line+.03*weave+.05*(r()-.5)
    for(let c=0;c<3;c++)color[i+c]=tone[k][c]*l
    color[i+3]=255
    const h=128+38*rib+30*line+14*weave+12*(r()-.5)
    relief[i]=h;relief[i+1]=226+20*line;relief[i+2]=0;relief[i+3]=255
  }
  return {color,relief}
}

let bolt,ready
export const keepFatigues=data=>{ready=data}
export function fatigues(){
  if(bolt)return bolt
  const {color,relief}=ready??bakeFatigues()
  const texture=(data,space)=>{
    const map=new T.DataTexture(new Uint8Array(data.buffer),n,n)
    map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
    map.generateMipmaps=true;map.anisotropy=8;map.colorSpace=space;map.needsUpdate=true
    return map
  }
  return bolt={print:texture(color,T.SRGBColorSpace),weave:texture(relief,T.NoColorSpace)}
}
