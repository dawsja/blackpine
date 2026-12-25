import {ocean} from './ocean.js'
import * as T from 'three'
import {noise,smooth} from './land.js'
import {snowSampler} from './snow-shader.js'
const {cos,sin,abs,max,pow}=Math

// Ridged, domain-warped highlands ring the surveyed part of the valley.
function ridge(x,z,rSmooth,peakScale){
  const mainland=smooth(-330,140,x)*smooth(-482,160,z)
  if(mainland<=0||rSmooth<=0)return -52
  let h=0,weight=1
  const u=x+123*noise(x*.002,z*.002),v=z+150*noise(x*.0015-3,z*.002)
  for(let i=0,f=.00144,a=1;i<7;i++,f*=2.08,a*=.51){
    const dist=1-abs(noise(u*f+12,v*f+5))
    const t=dist*dist*weight
    h+=t*a;weight=t*1.48<1?t*1.48:1
  }
  return (92+peakScale*h)*rSmooth*mainland-52
}

export function heightfield(scene,maps,land){
  const n=498,m=103
  const data=new Float32Array(n*m*3),idx=new Uint16Array((m-1)*n*6)
  const cosA=new Float64Array(n),sinA=new Float64Array(n),peakScale=new Float64Array(n)
  for(let i=0;i<n;i++){
    const a=i/n*Math.PI*2
    cosA[i]=cos(a);sinA[i]=sin(a)
    peakScale[i]=291+pow(.5+.5*cos(a*7+1.25),2)*158
  }
  let vp=0,ip=0
  for(let j=0;j<m;j++){
    const r=464+Math.pow(j/(m-1),1.46)*2840
    const rSmooth=smooth(470,1430,r)
    const row=j*n,hasNext=j<m-1
    for(let i=0;i<n;i++){
      const x=cosA[i]*r,z=sinA[i]*r
      // Join a continuation of the actual coast to the distant mountain
      // field, with a belt of wooded foothills concealing the tile boundary.
      const rim=max(abs(x),abs(z))
      let y
      if(rim<551){
        y=land.height(x,z)-6
      }else{
        const k=576/max(1,rim)
        const shore=land.height(x*k,z*k)
        const low=shore+noise(x*.011,z*.011)*12*smooth(574,731,rim)*smooth(-10,6,shore)
        const blend=smooth(576,944,rim)
        y=low-4*(1-smooth(551,576,rim))+(blend>0?(ridge(x,z,rSmooth,peakScale[i])-low)*blend:0)
      }
      data[vp++]=x;data[vp++]=y;data[vp++]=z
      if(hasNext){
        const k=row+i,p=row+(i+1===n?0:i+1)
        idx[ip++]=k;idx[ip++]=p;idx[ip++]=k+n
        idx[ip++]=p;idx[ip++]=p+n;idx[ip++]=k+n
      }
    }
  }
  const shape=new T.BufferGeometry()
  shape.setAttribute('position',new T.BufferAttribute(data,3))
  shape.setIndex(new T.BufferAttribute(idx,1));shape.computeVertexNormals()
  const normArr=shape.attributes.normal.array
  const uniforms={...maps.air,rock:{value:maps.scree},grit:{value:maps.aerial},mist:{value:scene.fog.color}}
  const peakMat=new T.ShaderMaterial({
    uniforms,
    vertexShader:snowSampler(uniforms)+`
      varying vec3 P,N;
      varying float snowLine;
      void main(){
        P=position;N=normal;
        snowLine=snowAt(P.xz);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
      }`,
    fragmentShader:`
      varying vec3 P,N;
      varying float snowLine;
      uniform sampler2D rock,grit;
      uniform vec3 mist,bounce,beam,keyDir;
      uniform float cover,shower;
      void main(){
        vec3 n=normalize(N);
        vec2 uv=vec2(P.x+P.z*.46,P.y+P.z*.51);
        vec3 raw=texture2D(rock,uv/156.).rgb;
        float stain=texture2D(grit,uv/600.).g;
        float snow=smoothstep(424.,548.,P.y+170.*n.y-352.*stain+raw.r*164.);
        vec3 stone=vec3(.091,.105,.11)+raw*.6;
        vec3 c=mix(stone,vec3(.68,.73,.79)+raw,snow*smoothstep(.18,.75,n.y));
        vec3 light=vec3(.48,.64,.82)*.68*bounce+beam*max(0.,dot(n,keyDir));
        float dist=distance(P,cameraPosition);
        float air=1.-exp(-dist*(.00032+.00056*cover+.003*shower));
        float base=1.-smoothstep(122.,525.,P.y);
        if(base>.001){
          c=mix(c,vec3(.028,.057,.035)+texture2D(grit,P.xz/210.).rgb*.17,base);
          if(P.x>0.){
            // Carry the surveyed snowline across the terrain seam before
            // blending into the unsurveyed foothills beyond the forest.
            float farSnow=smoothstep(420.,575.,P.x)*(1.-smoothstep(245.,640.,abs(P.z-25.)));
            float ridge=mix(snowLine,farSnow,smoothstep(576.,890.,max(P.x,abs(P.z))));
            c=mix(c,vec3(.38,.45,.54)+raw*.6,ridge*base*smoothstep(.25,.86,n.y));
          }
          air=mix(air,1.,base*smoothstep(490.,1360.,dist));
        }
        gl_FragColor=vec4(mix(c*light,mix(vec3(.24,.34,.45)*bounce,mist,max(base,cover*.92)),air),1.);
      }`
  })
  // Split the 360-degree mountain ring into 8 angular sectors with pre-averaged
  // seam normals so hardware frustum culling drops ~65-75% of the 101k tris
  // across main, water reflection, and vehicle mirror passes.
  const sectors=8
  for(let s=0;s<sectors;s++){
    const i0=Math.floor(s*n/sectors),i1=Math.floor((s+1)*n/sectors)
    const cols=i1-i0,stride=cols+1
    const sPos=new Float32Array(stride*m*3),sNorm=new Float32Array(stride*m*3)
    const sIdx=new Uint16Array((m-1)*cols*6)
    let sv=0,si=0
    for(let j=0;j<m;j++){
      const row=j*n,sRow=j*stride,hasNext=j<m-1
      for(let c=0;c<=cols;c++){
        const src=(row+(i0+c)%n)*3
        sPos[sv]=data[src];sPos[sv+1]=data[src+1];sPos[sv+2]=data[src+2]
        sNorm[sv]=normArr[src];sNorm[sv+1]=normArr[src+1];sNorm[sv+2]=normArr[src+2]
        sv+=3
        if(hasNext&&c<cols){
          const k=sRow+c
          sIdx[si++]=k;sIdx[si++]=k+1;sIdx[si++]=k+stride
          sIdx[si++]=k+1;sIdx[si++]=k+stride+1;sIdx[si++]=k+stride
        }
      }
    }
    const sg=new T.BufferGeometry()
    sg.setAttribute('position',new T.BufferAttribute(sPos,3))
    sg.setAttribute('normal',new T.BufferAttribute(sNorm,3))
    sg.setIndex(new T.BufferAttribute(sIdx,1))
    sg.computeBoundingSphere()
    const peaks=new T.Mesh(sg,peakMat)
    peaks.renderOrder=9;peaks.matrixAutoUpdate=false
    scene.add(peaks)
  }
  shape.dispose()
  return ocean(scene,maps,land)
}
