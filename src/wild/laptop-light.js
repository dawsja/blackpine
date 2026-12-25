import * as T from 'three'

// The screen lights whatever is in front of it. Every material on the laptop,
// the gloves and the sleeves gets the same few lines: how much of the screen a
// surface can see, in the colour of the nearest part of it, and a blurred
// mirror image for anything with a sheen. There is no other lamp for it.
const glsl=`
uniform sampler2D glowMap;uniform mat4 glowInv;uniform vec3 glowAt[4];uniform float glowGain;uniform vec2 glowSize;
// The picture is stored as it is seen, not as light. See laptop-view.js.
vec3 glowAs(vec3 c){return pow(c,vec3(2.));}
vec3 glowSide(vec3 a,vec3 b){
  float d=clamp(dot(a,b),-.9999,.9999);
  return cross(a,b)*acos(d)/sqrt(max(1e-8,1.-d*d));
}
void screenGlow(vec3 p,vec3 n,vec3 v,PhysicalMaterial m,inout ReflectedLight light){
  vec3 q=(glowInv*vec4(p,1.)).xyz;
  if(glowGain<.001||q.z<.0004)return;
  vec3 a=normalize(glowAt[0]-p),b=normalize(glowAt[1]-p),c=normalize(glowAt[2]-p),d=normalize(glowAt[3]-p);
  vec3 f=(glowSide(a,b)+glowSide(b,c)+glowSide(c,d)+glowSide(d,a))/6.28319;
  f*=sign(dot(f,a+b+c+d));
  float l=length(f),seen=max((l*l+dot(f,n))/(l+1.),0.);
  // Never the full detail: light mixes on the way.
  vec3 tone=glowAs(textureLod(glowMap,clamp(q.xy,.12,.88),7.2).rgb);
  light.directDiffuse+=m.diffuseContribution*tone*seen*glowGain;
  vec3 r=reflect(-v,n),e=(glowInv*vec4(r,0.)).xyz;
  if(e.z>-.002)return;
  float t=-q.z/e.z,rough=m.roughness,wide=.004+t*rough*rough*1.15;
  vec2 at=q.xy+e.xy*t,s=wide/glowSize,in2=smoothstep(-s,s,at)*smoothstep(-s,s,1.-at);
  vec3 image=glowAs(textureLod(glowMap,clamp(at,.02,.98),log2(1.+s.x*1400.)).rgb);
  vec3 mirror=m.specularColorBlended+(max(vec3(1.-rough),m.specularColorBlended)-m.specularColorBlended)*pow(1.-clamp(dot(n,v),0.,1.),5.);
  light.directSpecular+=image*mirror*in2.x*in2.y*glowGain;
}`
export function screenLight(){
  const uniforms={glowMap:{value:null},glowInv:{value:new T.Matrix4()},glowGain:{value:0},glowSize:{value:new T.Vector2(1,1)},
    glowAt:{value:Array.from({length:4},()=>new T.Vector3())}}
  // Adds the light to a standard material. `change` may edit the shader further.
  function light(material,change,name=''){
    material.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,uniforms)
      sh.fragmentShader=sh.fragmentShader
        .replace('#include <lights_physical_pars_fragment>','#include <lights_physical_pars_fragment>\n'+glsl)
        .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nscreenGlow(-vViewPosition,normal,geometryViewDir,material,reflectedLight);')
      change?.(sh)
    }
    material.customProgramCacheKey=()=>'laptop'+name
    return material
  }
  return {uniforms,light}
}
