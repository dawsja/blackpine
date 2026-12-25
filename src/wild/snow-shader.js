import {DataTexture,LinearFilter,RedFormat} from 'three'
import {snowRaster} from './winter.js'

// All foliage LODs sample the same texel at the root of each instance.
// Texel centres are survey vertices, so no half-cell shift at a thaw line.
let texture
export function snowSampler(uniforms){
  const {data,width,height,west,north,step}=snowRaster()
  if(!texture){
    texture=new DataTexture(data,width,height,RedFormat)
    texture.minFilter=texture.magFilter=LinearFilter
    texture.needsUpdate=true
  }
  uniforms.snowField={value:texture}
  return `
    uniform sampler2D snowField;
    float snowAt(vec2 p){
      vec2 uv=((p-vec2(${west}.,${north}.))/${step}.+.5)/vec2(${width}.,${height}.);
      return texture2D(snowField,uv).r;
    }
  `
}
