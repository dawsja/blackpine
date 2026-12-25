import * as T from 'three'
import {smooth,clamp} from './land.js'
import {fallDuration} from './infected-fall.js'
import {floorAt} from './footing.js'
import {pivots} from './figure.js'


// Grounded soft contact shadows move with the hips. A settling stain follows
// the fallen body and conforms to slopes and raised streets.
export function infectedFX(scene,actors,land){
  const n=actors.length*25
  const sheet=new T.BufferGeometry(),indices=[]
  const p=new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage)
  const uv=new T.BufferAttribute(new Float32Array(n*2),2)
  const source=new T.Vector3()
  const spill=new T.BufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage)
  // Project the four lower limbs onto the same ground patch as the body.
  // Two endpoints per line, so no extra meshes or shadow passes per corpse.
  const contacts=[[5,16],[11,18],[8,9],[14,15]].map(([from,to],i)=>{
    const attr=new T.BufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage)
    sheet.setAttribute('contact'+i,attr)
    return {from,to,attr}
  })
  for(let i=0;i<n;i++){
    const u=i%5,v=Math.floor(i/5)%5
    uv.setXY(i,u*.5-1,v*.5-1)
    if(u<4&&v<4)indices.push(i,i+5,i+1,i+1,i+5,i+6)
  }
  sheet.setAttribute('position',p);sheet.setAttribute('uv',uv);sheet.setAttribute('spill',spill);sheet.setIndex(indices)
  const patch=new T.Mesh(sheet,new T.ShaderMaterial({
    uniforms:{day:{value:1}},
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    vertexShader:`
      attribute vec4 spill;
      attribute vec4 contact0,contact1,contact2,contact3;
      varying vec4 armsL,armsR,legsL,legsR;
      varying vec2 centre;
      varying vec4 mark;
      void main(){
        mark=vec4(uv,spill.xy);
        centre=spill.zw;
        armsL=contact0;armsR=contact1;legsL=contact2;legsR=contact3;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec4 mark;
      varying vec2 centre;
      varying vec4 armsL,armsR,legsL,legsR;
      uniform float day;
      float contactShadow(vec2 p,vec4 line,float width){
        vec2 v=line.zw-line.xy;
        vec2 d=p-line.xy;
        d-=v*clamp(dot(d,v)/max(.00001,dot(v,v)),0.,1.);
        return 1.-smoothstep(0.,width*width,dot(d,d));
      }
      float hash(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float grain(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
          mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec2 uv=mark.xy;
        float d=dot(uv,uv);
        float alpha=.54*exp(-d*3.85)*(1.-smoothstep(.58,1.,d));
        vec2 soles=vec2(abs(uv.x)-.19,uv.y-.085);
        float down=mark.z>0.?1.:-mark.z;
        alpha+=.31*exp(-dot(soles*vec2(8.,4.),soles*vec2(8.,4.)))*(1.-down);
        if(down>.65){
          vec2 at=uv*vec2(.97,1.524);
          float arms=max(contactShadow(at,armsL,.113),contactShadow(at,armsR,.113));
          float legs=max(contactShadow(at,legsL,.142),contactShadow(at,legsR,.142));
          float shade=max(arms,legs)*.48*smoothstep(.65,1.,down);
          alpha+=(1.-alpha)*shade*(1.-smoothstep(.87,1.,abs(uv.x)));
        }
        vec3 tint=vec3(.006,.005,.007);
        if(mark.z>0.){
          // The flow expands out of the contact patch. The noise stays
          // anchored in the ground as the wet edge crosses each ridge.
          vec2 p=(uv-centre)*vec2(1.,1.58);
          vec2 seed=centre*97.;
          float fine=grain(156.*p+seed);
          float n=.21*grain(p*6.+seed)+.079*grain(p*24.+seed)+.036*fine;
          float edge=length(p)+n-.162-.39*mark.z;
          float rim=(1.-smoothstep(-.014,.013,edge))*smoothstep(.0,.15,mark.z);
          rim*=1.-smoothstep(.89,.995,max(abs(uv.x),abs(uv.y)));
          float red=mix(.042,.105,smoothstep(-.183,-.012,edge))*(.72+.4*fine);
          vec3 wet=vec3(red,.002,.003)*(.13+.87*day);
          wet+=vec3(.043,.021,.018)*day*smoothstep(.69,.94,fine);
          tint=mix(tint,wet,rim);
          alpha=max(alpha,rim*.96);
        }
        gl_FragColor=vec4(tint,alpha*mark.w);
      }`
  }))
  patch.frustumCulled=false;patch.matrixAutoUpdate=false;patch.name='Civilian contact shadows';scene.add(patch)
  ;(scene.userData.mirrorHide??=[]).push(patch)
  // Per-actor cached 25-vertex ground conform to avoid redundant floorAt() calls
  // on stationary idle actors and settled corpses.
  const cachedXYZ=new Float32Array(actors.length*75)
  const cacheMeta=actors.map(()=>({x:1e9,y:1e9,z:1e9,yaw:1e9,f:-1}))
  const hGrid=new Float32Array(25)
  function updateShadows(state){
    patch.material.uniforms.day.value=state.weather?.day??1
    const pArr=p.array,sArr=spill.array
    let k=0,first=n,last=0
    for(let idx=0;idx<actors.length;idx++){
      const a=actors[idx]
      if(!a.drawn||a.visible===false)continue
      const t=a.deadFor/fallDuration(a.fall),f=smooth(.27,.78,t)
      const flow=Math.max(0,a.deadFor-.79*fallDuration(a.fall))
      const blood=flow>0?Math.sqrt(1-Math.exp(-flow*.86)):-f
      const shift=(a.fate<0?.51:-.16)*f*a.scale
      const opacity=1-smooth(50,55,a.deadFor)
      const cm=cacheMeta[idx],off=idx*75
      if(Math.abs(a.x-cm.x)>.004||Math.abs(a.z-cm.z)>.004||Math.abs(a.y-cm.y)>.004||Math.abs(a.yaw-cm.yaw)>.004||Math.abs(f-cm.f)>.004){
        cm.x=a.x;cm.y=a.y;cm.z=a.z;cm.yaw=a.yaw;cm.f=f
        const s=Math.sin(a.yaw),c=Math.cos(a.yaw)
        const su=.289+.196*f,sv=.355+.407*f
        // Sample 3x3 lattice (9 floorAt calls instead of 25), fallback to full 5x5 only on steep steps/ledges.
        let minH=1e9,maxH=-1e9
        for(let gy=0;gy<=4;gy+=2){
          const v=(gy-2)*sv+shift
          for(let gx=0;gx<=4;gx+=2){
            const u=(gx-2)*su
            const h=floorAt(land,a.x+u*c+v*s,a.z-u*s+v*c,a.y)+.014
            hGrid[gy*5+gx]=h
            if(h<minH)minH=h;if(h>maxH)maxH=h
          }
        }
        const steep=maxH-minH>.22
        if(!steep){
          for(let gy=0;gy<=4;gy+=2){
            hGrid[gy*5+1]=.5*(hGrid[gy*5]+hGrid[gy*5+2])
            hGrid[gy*5+3]=.5*(hGrid[gy*5+2]+hGrid[gy*5+4])
          }
          for(let gx=0;gx<5;gx++){
            hGrid[5+gx]=.5*(hGrid[gx]+hGrid[10+gx])
            hGrid[15+gx]=.5*(hGrid[10+gx]+hGrid[20+gx])
          }
        }
        for(let i=0,o=off;i<25;i++,o+=3){
          const gx=i%5,gy=(i-gx)/5
          const u=(gx-2)*su,v=(gy-2)*sv+shift
          const x=a.x+u*c+v*s,z=a.z-u*s+v*c
          cachedXYZ[o]=x
          cachedXYZ[o+1]=steep&&((gx&1)||(gy&1))?floorAt(land,x,z,a.y)+.014:hGrid[i]
          cachedXYZ[o+2]=z
        }
      }
      pArr.set(cachedXYZ.subarray(off,off+75),k*3)
      if(f>.65){
        first=Math.min(first,k);last=k+25
        for(const {from,to,attr} of contacts){
          source.fromArray(pivots[from]).applyMatrix4(a.joints[from])
          const x=source.x*a.scale,z=source.z*a.scale-shift
          source.fromArray(pivots[to]).applyMatrix4(a.joints[to])
          for(let j=k;j<k+25;j++)attr.setXYZW(j,x,z,source.x*a.scale,source.z*a.scale-shift)
        }
      }
      let u=0,v=0
      if(blood>0){
        if(a.wounds&&a.joints[a.bleedBone])source.fromArray(a.wounds).applyMatrix4(a.joints[a.bleedBone])
        else source.set(.06,1.3,.1).applyMatrix4(a.joints[1])
        u=clamp(source.x*a.scale/.97,-.53,.53)
        v=clamp((source.z*a.scale-shift)/1.524,-.61,.61)
      }
      for(let i=0,so=k*4;i<25;i++,so+=4){
        sArr[so]=blood;sArr[so+1]=opacity;sArr[so+2]=u;sArr[so+3]=v
      }
      k+=25
    }
    sheet.setDrawRange(0,k/25*96);patch.visible=k>0
    if(k){
      p.clearUpdateRanges();p.addUpdateRange(0,k*3);p.needsUpdate=true
      spill.clearUpdateRanges();spill.addUpdateRange(0,k*4);spill.needsUpdate=true
      if(first<last)for(const {attr} of contacts){
        attr.clearUpdateRanges();attr.addUpdateRange(first*4,(last-first)*4);attr.needsUpdate=true
      }
    }
  }
  function reset(){
    patch.visible=false
    for(const cm of cacheMeta){cm.x=cm.y=cm.z=cm.yaw=1e9;cm.f=-1}
  }
  return {updateShadows,reset}
}
