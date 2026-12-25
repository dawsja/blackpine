import * as T from 'three'
import {canvas} from './mesh.js'
import {noise,rng} from './land.js'

// Damage is fixed to each movable part in centimetres. The red channel
// stores scratches, green controls broad areas of lost finish and blue
// carries embedded dirt. A second, rotated sample breaks up repetition.
function surfaceHistory(){
  const rand=rng(44021),n=1536
  // Sample smooth low/mid-frequency noise fields on coarser lattices and
  // bilinearly upsample to 1536x1536, preserving exact per-pixel grain & scratches.
  const c4=(n>>2)+1,c2=(n>>1)+1
  const broadG=new Float32Array(c4*c4),dirtLoG=new Float32Array(c4*c4)
  for(let y=0,o=0;y<c4;y++){
    const py=y<<2,y1=py*.011,y2=py*.037,y3=py*.014,y4=py*.058
    for(let x=0;x<c4;x++,o++){
      const px=x<<2
      broadG[o]=noise(px*.008,y1)*.49+noise(px*.024+19,y2)*.27
      dirtLoG[o]=.54*noise(px*.01+12,y3)+.32*noise(px*.05,y4)
    }
  }
  const pitG=new Float32Array(c2*c2),dirtHiG=new Float32Array(c2*c2)
  for(let y=0,o=0;y<c2;y++){
    const py=y<<1,y1=py*.087,y2=py*.31,y3=py*.22
    for(let x=0;x<c2;x++,o++){
      const px=x<<1
      pitG[o]=noise(px*.092,y1)*.16+noise(px*.28,y2)*.13
      dirtHiG[o]=.18*noise(px*.2,y3)
    }
  }
  const map=canvas(n,n,c=>{
    const im=c.createImageData(n,n),pixels=im.data
    let seed=44021
    const INV32=1/4294967296
    for(let y=0,k=0;y<n;y++){
      const gy4=y>>2,fy4=(y&3)*.25,r40=gy4*c4,r41=r40+c4
      const gy2=y>>1,fy2=(y&1)*.5,r20=gy2*c2,r21=r20+c2
      for(let x=0;x<n;x++){
        const gx4=x>>2,fx4=(x&3)*.25,i40=r40+gx4,i41=r41+gx4
        const b0=broadG[i40]+(broadG[i40+1]-broadG[i40])*fx4
        const b1=broadG[i41]+(broadG[i41+1]-broadG[i41])*fx4
        const broad=b0+(b1-b0)*fy4
        const d0=dirtLoG[i40]+(dirtLoG[i40+1]-dirtLoG[i40])*fx4
        const d1=dirtLoG[i41]+(dirtLoG[i41+1]-dirtLoG[i41])*fx4
        const dirtLo=d0+(d1-d0)*fy4
        const gx2=x>>1,fx2=(x&1)*.5,i20=r20+gx2,i21=r21+gx2
        const p0=pitG[i20]+(pitG[i20+1]-pitG[i20])*fx2
        const p1=pitG[i21]+(pitG[i21+1]-pitG[i21])*fx2
        const pit=p0+(p1-p0)*fy2
        const h0=dirtHiG[i20]+(dirtHiG[i20+1]-dirtHiG[i20])*fx2
        const h1=dirtHiG[i21]+(dirtHiG[i21+1]-dirtHiG[i21])*fx2
        const dirtHi=h0+(h1-h0)*fy2
        seed=(Math.imul(1664525,seed)+1013904223)>>>0
        const grain=(seed*INV32-.5)*.26
        pixels[k++]=0
        pixels[k++]=128+211*(broad+pit+grain)
        pixels[k++]=122+215*(dirtLo+dirtHi+grain)
        pixels[k++]=255
      }
    }
    c.putImageData(im,0,0)
    c.globalCompositeOperation='lighter'
    for(let i=0;i<660;i++){
      const x=rand()*n,y=rand()*n,a=(rand()-.5)*(i%3?1.05:4.75)
      const length=5+rand()**4*158
      c.save();c.translate(x,y);c.rotate(a)
      for(let j=0;j<1+rand()*4;j++){
        const offset=rand()*length*.48,dy=rand()*16
        const reach=offset+length*(.33+rand()*.7)
        c.fillStyle='rgba(255,0,0,'+(.17+rand()*.71)+')'
        c.beginPath();c.moveTo(offset,dy)
        c.lineTo(reach*.67,dy+rand()*1.9)
        c.lineTo(reach,dy+rand()*3-2)
        c.lineTo(reach*.6,dy-.5-rand()**4*3.4)
        c.fill()
      }
      if(i%5===0)for(let j=0;j<49;j++){
        const r=.27+rand()**4*2.13
        c.fillStyle='rgba(255,0,0,'+(.14+rand()*.53)+')'
        c.fillRect((rand()-.5)*29,(rand()-.5)*12,r*(.5+rand()*1.96),r)
      }
      c.restore()
    }
  })
  map.colorSpace=T.NoColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  return map
}

const finish=`
  vec3 p=partPosition;
  vec3 axis=abs(normalize(partNormal));
  vec2 st=vec2(p.x+.47*p.z,p.y-.83*p.z);
  vec3 scars=texture2D(patina,st*.041+.42).rgb;
  vec3 mottling=texture2D(patina,vec2(st.y,-st.x)*.019+vec2(.41,.27)).rgb;
  float rub=clamp(.68*scars.g+.32*mottling.g,0.,1.);
  float dirt=smoothstep(.48,.97,scars.b*.69+mottling.b*.31);
  float cuts=scars.r;
  float bevel=smoothstep(.048,.305,axis.x+axis.y+axis.z-1.);
  float highPoint=bevel*(.23+.77*smoothstep(.38,.76,rub));
  float bare=0.;
  // The thumb side, upper vent lips and ends of the handguards lose
  // varnish, while oil darkens the wood where the palm regularly rests.
  #ifdef HANDGUARD
    float grainLoss=texture2D(patina,st*vec2(.029,.121)+.18).g;
    float grip=1.-smoothstep(2.,7.,abs(p.x-23.5));
    float band=1.-smoothstep(.05,.66,min(abs(p.x-18.8),abs(p.x-29.98)));
    float lip=1.-smoothstep(.03,.48,abs(p.y-1.46));
    float exposed=clamp(.46*highPoint+.52*band+.46*lip,0.,1.);
    bare=clamp(.82*cuts+.64*smoothstep(.69,.98,rub*.45+grainLoss*.55+.27*exposed)+highPoint*.09,0.,.95);
    diffuseColor.rgb*=vec3(.75,.79,.89)*(.93-.24*grip-.32*dirt+.31*(rub-.5));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.495,.231,.073)*(.65+.43*rub),bare);
  #else
    #ifdef POLYMER
      bare=clamp(.44*cuts+.28*highPoint+.1*smoothstep(.69,.86,rub),0.,.47);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.142,.139,.126),bare);
    #else
      float ridge=1.-smoothstep(.012,.13,abs(abs(p.z)-1.56));
      #ifdef PISTOL
        float contact=.26*smoothstep(9.,16.,p.x)+.23*ridge+.16*smoothstep(1.,1.58,p.y);
      #else
        float contact=.19*ridge+.22*smoothstep(1.9,3.65,p.y)+.24*smoothstep(1.94,2.46,abs(p.z));
        contact+=.15*(1.-smoothstep(.04,.34,abs(p.y-1.27)));
      #endif
      // Bare corners are polished. The flats keep most of their bluing.
      float mottled=smoothstep(.73,.96,rub+.45*contact);
      bare=clamp(.58*cuts+.37*highPoint+.295*mottled+.045*contact,.0,.85);
      diffuseColor.rgb*=vec3(.89,.86,.81)*(.79+.36*rub);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.30,.265)*(.66+.39*scars.b),bare);
    #endif
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.136,.084,.046),dirt*.32);
  #endif
`

export function applyWear(arsenal,mats){
  const patina={value:surfaceHistory()}
  for(const [id,weapon] of Object.entries(arsenal)){
    const variants=new Map()
    weapon.main.traverse(mesh=>{
      if(!mesh.isMesh)return
      const base=mesh.material
      if(base!==mats.metal&&base!==mats.wood&&base!==mats.plastic)return
      if(!variants.has(base)){
        const material=base.clone()
        if(base===mats.wood){
          material.clearcoat=.095
          material.clearcoatRoughness=.62
          material.defines.HANDGUARD=1
        }else if(base===mats.plastic)material.defines.POLYMER=1
        if(id==='usp')material.defines.PISTOL=1
        material.customProgramCacheKey=()=>base.customProgramCacheKey()+'-field-use'
        material.onBeforeCompile=(shader,renderer)=>{
          base.onBeforeCompile(shader,renderer)
          shader.uniforms.patina=patina
          const data='varying vec3 partPosition, partNormal;\n'
          shader.vertexShader=data+shader.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\npartPosition=position;partNormal=normal;')
          shader.fragmentShader=data+'uniform sampler2D patina;\n'+shader.fragmentShader
            .replace('#include <color_fragment>','#include <color_fragment>\n'+finish)
            .replace('#include <roughnessmap_fragment>',`
              #include <roughnessmap_fragment>
              roughnessFactor=clamp(roughnessFactor+.07+.14*dirt+.16*(scars.g-.5)-.24*bare,.29,.94);
            `)
        }
        variants.set(base,material)
      }
      mesh.material=variants.get(base)
    })
  }
}
