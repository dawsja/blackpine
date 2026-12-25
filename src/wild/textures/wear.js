import * as T from 'three'
import {rng} from '../land.js'

// Keep these data maps linear. Bind-pose UVs travel with the skinned surface.
// The red channel drives height, green controls gloss, blue is the dye mask.
let maps
export function wear(){
  if(maps)return maps
  const random=rng(294312),n=256
  function repeat(data,format){
    const map=new T.DataTexture(data,n,n,format)
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
    map.generateMipmaps=true;map.needsUpdate=true
    return map
  }
  const noise=Uint8Array.from({length:n*n},()=>random()*256)
  const cloth=new Uint8ClampedArray(n*n*4)
  for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i++){
    const fleck=noise[i]-128
    const nap=((x+y*3)&7)<3?1:-1
    const fibre=(x&3)===0?-1:(y&3)===0?-.61:.75
    const thread=(noise[x]+noise[y+256]-256)*.09
    const dot=nap*18+fibre*32+thread
    cloth[i*4]=133+dot+fleck*.49
    cloth[i*4+1]=204+dot*.41+fleck*.19
    cloth[i*4+2]=201+dot*.78+fleck*.31
    cloth[i*4+3]=255
  }
  maps={noise:repeat(noise,T.RedFormat),cloth:repeat(new Uint8Array(cloth.buffer),T.RGBAFormat)}
  return maps
}
