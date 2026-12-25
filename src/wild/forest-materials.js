import * as T from 'three'
import atlas from './trees/flora.webp'
import barkColor from './trees/pine-bark.jpg'
import barkNormal from './trees/pine-normal.jpg'
import {snowSampler} from './snow-shader.js'

export async function maps(){
  const loader=new T.TextureLoader()
  const [bark,normal,frond]=await Promise.all([barkColor,barkNormal,atlas].map(url=>loader.loadAsync(url)))
  for(const t of [bark,normal]){
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=8
  }
  bark.colorSpace=frond.colorSpace=T.SRGBColorSpace
  frond.anisotropy=4
  return {bark,normal,frond}
}
// Bias the leaf normals away from the stem regardless of which side of a
// ribbon faces the camera. A gentle transmitted component lights the backs.
export function materials({bark,normal,frond},clock,range={value:33},wind={value:0},transmission={value:.09}){
  const wood=new T.MeshLambertMaterial({map:bark,normalMap:normal,normalScale:new T.Vector2(.78,.78),vertexColors:true})
  const foliage=new T.MeshLambertMaterial({map:frond,alphaTest:.35,alphaToCoverage:true,side:T.DoubleSide,vertexColors:true})
  foliage.onBeforeCompile=shader=>{
    shader.uniforms.gustStrength=wind
    shader.uniforms.leafLight=transmission
    shader.uniforms.forestTime=clock
    const frost='varying vec2 rime;\n'
    shader.vertexShader=snowSampler(shader.uniforms)+frost+'uniform float forestTime,gustStrength;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      rime=vec2(0.);
      #ifdef USE_INSTANCING
        vec3 origin=instanceMatrix[3].xyz;
        rime=vec2(snowAt(origin.xz),normal.y+.13*sin(position.y*6.8+position.x*4.1+origin.x));
        float phase=origin.x*.38+origin.z*.21;
        float bladeTip=fract(uv.y*2.)*.011;
        float branch=max(0.,position.y)*.0026;
        vec2 wind=vec2(sin(phase+forestTime*1.52+position.z*1.5),
          sin(phase*.79+forestTime*2.3+position.x*.93));
        transformed.xz+=wind*(branch+bladeTip)*(.72+2.4*gustStrength);
        transformed.y+=wind.x*branch*.7;
      #endif
    `)
    shader.fragmentShader=frost+'uniform float leafLight;\n'+shader.fragmentShader
      .replace('#include <alphatest_fragment>',`
        float leafAlpha=diffuseColor.a;
        #include <alphatest_fragment>
        diffuseColor.rgb /= max(.66,leafAlpha);
        if(rime.x>.001){
          float needles=smoothstep(.009,.129,diffuseColor.g);
          float cap=smoothstep(.58,.98,rime.y+needles*.22);
          vec3 ice=vec3(.48,.56,.67)*(.41+.59*needles);
          diffuseColor.rgb=mix(diffuseColor.rgb,ice,rime.x*(.018+.82*cap));
        }
      `)
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;')
      .replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*leafLight;
      `)
  }
  const undergrowth=foliage.clone()
  undergrowth.customProgramCacheKey=()=> 'ground-plants'
  undergrowth.onBeforeCompile=shader=>{
    foliage.onBeforeCompile(shader)
    shader.uniforms.groundRange=range
    shader.vertexShader='uniform float groundRange;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      float groundDist=distance(cameraPosition.xz,instanceMatrix[3].xz);
      if(groundDist>groundRange-3.9){gl_Position=vec4(2.,2.,2.,1.);return;}
      float fade=smoothstep(groundRange*.59,groundRange-4.,groundDist);
      transformed.y=mix(transformed.y,-.16,fade);
      #include <project_vertex>
    `)
  }
  const blades=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  blades.onBeforeCompile=shader=>{
    shader.uniforms.forestTime=clock
    shader.vertexShader='uniform float forestTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 root=instanceMatrix[3].xyz;
      float bladeDist=distance(cameraPosition.xz,root.xz);
      if(bladeDist>12.05){gl_Position=vec4(2.,2.,2.,1.);return;}
      float gust=sin(forestTime*2.3+root.x*.68+root.z*.19);
      transformed.x+=position.y*position.y*gust*.18;
      transformed.y=mix(transformed.y,-.1,smoothstep(7.,12.,bladeDist));
    `)
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;')
  }
  return {wood,foliage,undergrowth,blades}
}
