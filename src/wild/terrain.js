import * as T from 'three'
import {roadRaster,resolution} from './road-network.js'
import district from './urban/district.webp?inline'
import {heightfield} from './uplands.js'
import {noise,span,step,side,density} from './land.js'
import {snowCover} from './winter.js'
import {snowTracks} from './snow-tracks.js'
import snow from './land/snow.jpg'
import snowN from './land/snow_n.jpg'
import duff from './land/forrest_ground_03.jpg'
import duffN from './land/forrest_ground_03_n.jpg'
import green from './land/forrest_ground_01.jpg'
import greenN from './land/forrest_ground_01_n.jpg'
import trail from './land/gravel_road.jpg'
import trailN from './land/gravel_road_n.jpg'
import scree from './land/lichen_rock.jpg'
import screeN from './land/lichen_rock_n.jpg'
import aerial from './land/aerial_grass_rock.jpg'
import clouds from './land/gamrig.jpg'
import {atmosphere,skyFragment} from './atmosphere.js'
import {surfGLSL,swellGLSL} from './waves.js'
import {createWaterFields,tiles as seaTiles} from './water-fields.js'

// All ground normals have the same resolution, wrap and filtering. Store
// their two sampled channels as layers so the terrain, shadows and ocean
// still fit WebGL 2's minimum allocation of sixteen fragment samplers.
function groundNormals(layers){
  const {width,height}=layers[0].image
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.translate(0,height);ctx.scale(1,-1)
  const pixels=new Uint8Array(width*height*2*layers.length)
  let dst=0
  for(const {image} of layers){
    ctx.drawImage(image,0,0,width,height)
    const {data}=ctx.getImageData(0,0,width,height)
    for(let i=0;i<data.length;i+=4){pixels[dst++]=data[i];pixels[dst++]=data[i+1]}
  }
  const tex=new T.DataArrayTexture(pixels,width,height,layers.length)
  tex.format=T.RGFormat;tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=8;tex.needsUpdate=true
  return tex
}

export async function loadLandscape(){
  const loader=new T.TextureLoader()
  const maps={}
  const pavement=loader.loadAsync(district).then(atlas=>{
    const patch=document.createElement('canvas')
    patch.width=patch.height=1024
    patch.getContext('2d').drawImage(atlas.image,2048,0,1024,1024,0,0,1024,1024)
    const roadbed=new T.CanvasTexture(patch)
    roadbed.wrapS=roadbed.wrapT=T.RepeatWrapping
    roadbed.colorSpace=T.SRGBColorSpace;roadbed.anisotropy=8
    maps.roadbed=roadbed
    atlas.dispose()
  })
  await Promise.all(Object.entries({duff,duffN,green,greenN,trail,trailN,scree,screeN,snow,snowN,aerial,clouds}).map(async ([n,url])=>{
    const tex=await loader.loadAsync(url)
    if(!n.endsWith('N'))tex.colorSpace=T.SRGBColorSpace
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.anisotropy=8
    maps[n]=tex
  }))
  await pavement
  maps.relief=groundNormals([maps.duffN,maps.greenN,maps.trailN,maps.snowN])
  const routes=new T.DataTexture(roadRaster(),resolution,resolution,T.RGBAFormat)
  routes.minFilter=routes.magFilter=T.LinearFilter;routes.needsUpdate=true
  maps.routes=routes
  maps.water=createWaterFields()
  return maps
}
export function sky(scene,maps){
  const low=document.createElement('canvas')
  low.width=512;low.height=256
  low.getContext('2d').drawImage(maps.clouds.image,0,0,512,256)
  const env=new T.CanvasTexture(low)
  env.colorSpace=T.SRGBColorSpace;env.mapping=T.EquirectangularReflectionMapping
  scene.environment=env
  scene.environmentIntensity=.65
  const dome=new T.Mesh(new T.SphereGeometry(4200,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,fog:false,
    uniforms:{clouds:{value:maps.clouds},...atmosphere(maps,scene)},
    vertexShader:`
    varying vec3 vDir;
    void main(){
      vDir=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_Position.z=gl_Position.w;
    }`,
    fragmentShader:skyFragment
  }))
  dome.renderOrder=20
  dome.frustumCulled=false;scene.add(dome)
  return dome
}

// Bake only the ambient occlusion at the roots. Directional shadows
// follow the sun across the terrain and fade as clouds gather.
const shadeLut=Uint16Array.from({length:257},(_,i)=>Math.round((1-(238/255)*(1-Math.sqrt(i/256)))*256))
function bakeShade(trunks){
  const size=3072,scale=size/(span*2)
  const buf=new Uint8Array(size*size)
  buf.fill(255)
  for(let t=0;t<trunks.length;t++){
    const tree=trunks[t]
    const w=tree.birch?tree.h*.29:tree.h*.22
    const cx=(tree.x+span)*scale,cz=(tree.z+span)*scale,rad=w*scale
    if(rad<=0)continue
    const radSq=rad*rad,lutScale=256/radSq
    let z0=Math.floor(cz-rad),z1=Math.ceil(cz+rad)
    if(z0<0)z0=0;if(z1>=size)z1=size-1
    for(let pz=z0;pz<=z1;pz++){
      const dz=pz+.5-cz,dz2=dz*dz
      if(dz2>=radSq)continue
      const rX=Math.sqrt(radSq-dz2)
      let x0=Math.ceil(cx-rX-.5),x1=Math.floor(cx+rX-.5)
      if(x0<0)x0=0;if(x1>=size)x1=size-1
      const row=pz*size
      for(let px=x0;px<=x1;px++){
        const dx=px+.5-cx,d2=dx*dx+dz2
        if(d2>=radSq)continue
        const p=row+px
        buf[p]=(buf[p]*shadeLut[(d2*lutScale)|0]+128)>>8
      }
    }
  }
  const tex=new T.DataTexture(buf,size,size,T.RedFormat)
  tex.flipY=false
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}

function surface(maps,trunks,crowns,tracks){
  const mat=new T.MeshLambertMaterial()
  const shade=bakeShade(trunks)
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,maps.air)
    shader.uniforms.fine=maps.water.uniforms.fine
    shader.uniforms.relief={value:maps.relief}
    shader.uniforms.imprints={value:tracks.texture}
    shader.uniforms.trackCenter={value:tracks.center}
    const textures=['duff','green','trail','aerial','scree','screeN','shade','routes','roadbed','snow']
    for(const n of textures)shader.uniforms[n]={value:n==='shade'?shade:maps[n]}
    const chunk='varying vec3 worldPoint,terrain;uniform sampler2D imprints;uniform vec2 trackCenter;\n'
    shader.vertexShader=chunk+'attribute vec3 info;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      worldPoint=position;terrain=info;`)
    shader.fragmentShader=chunk+'uniform highp sampler2DArray relief;uniform float wet,shower,skyClock,cover;uniform vec3 skyHaze,beam,keyDir;uniform sampler2D fine;\n'+swellGLSL+surfGLSL+'\n'+textures.map(t=>'uniform sampler2D '+t+';').join('\n')+'\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 p=worldPoint.xz;
        vec2 mapUV=p*${(1/(2*span)).toFixed(9)}+.5;
        float damp=0.;
        float d=distance(worldPoint,cameraPosition);
        float ao=texture2D(shade,mapUV).r;
        vec3 macro=texture2D(aerial,p/96.).rgb;
        vec3 moss=texture2D(green,p/4.2).rgb;
        vec3 litter=texture2D(duff,p/3.47).rgb;
        // A single surface covers town and country. R is distance to
        // paving, G the signed lateral for paint, B its phase and gaps,
        // A the gravel trail. Paint is never derived from an end cap.
        vec4 way=texture2D(routes,mapUV)*255.;
        float lane=way.r/32.;
        float drive=way.a/32.+clamp((moss.g-.08)*1.3,-.14,.19);
        float coast=1.-smoothstep(.8,4.1,worldPoint.y);
        float abrasion=clamp(moss.r*1.8+litter.b*.69+macro.r,.04,.94);
        float margin=lane+(.48-abrasion)*.22;
        float onRoad=(1.-smoothstep(3.49,3.68,margin))*(1.-coast);
        float apron=1.-smoothstep(3.54,5.88,margin);
        float track=1.-smoothstep(2.11,3.32,drive-.76*apron);
        float gravel=max(max(track,1.-smoothstep(.18,2.6,worldPoint.y)),apron*.78);
        vec3 mud=vec3(0.);
        if(lane<6.5||drive<4.||worldPoint.y<4.5){
          mud=texture2D(trail,p/3.4).rgb*vec3(1.5,1.65,1.79);
        }
        float grass=smoothstep(.37,.92,terrain.x+(macro.g-.1)*1.75+ao*.33);
        vec3 under=mix(litter,moss*.88,grass);
        float rocky=smoothstep(.22,.5,terrain.y);
        vec3 soil=under;
        if(terrain.y>.15){
          vec3 rock=texture2D(scree,p/7.3).rgb;
          soil=mix(under,rock*.75,rocky);
        }
        vec3 base=soil;
        if(gravel>0.){
          float trackU=p.y;
          float bend=drive-.96+.047*sin(trackU*1.6)+.087*sin(trackU*.72);
          float rut=1.-smoothstep(.1,.29,abs(bend));
          float tread=(.5+.5*cos(trackU*44.+abs(bend)*30.))*(1.-smoothstep(4.,14.,d));
          base=mix(soil,mud*(1.-rut*track*(1.-apron)*(.16+tread*.22+macro.r*.38)),gravel);
        }
        float aerialMix=smoothstep(34.,258.,d);
        base*=vec3(.70,.78,.77)+min(macro*2.8,vec3(.62));
        base*=mix(mix(.48,.93,ao),mix(.148,.67,ao),smoothstep(32.,118.,d));
        base*=mix(vec3(1.),vec3(.48,.64,.53)+macro*1.1,aerialMix*(1.-gravel));
        if(coast>0.){
          vec3 sand=(.29+mud*.83+macro*.22)*vec3(1.,.856,.61);
          // Each wave leaves its own damp line, which dries before the next.
          float y=worldPoint.y;
          if(y<1.){
            float line=dampLine(surfPhase(p,0.,skyClock))+(mud.r-.16)*.12;
            damp=1.-smoothstep(line-.02,line+.055,y);
            sand*=mix(1.,.83,1.-smoothstep(.2,.95,y));
            sand*=mix(vec3(1.),vec3(.5,.52,.56),damp);
          }
          base=mix(base,sand,coast);
        }
        if(lane<4.5&&worldPoint.y>.6){
          float signedLane=(way.g-128.)/17.;
          float aa=clamp(fwidth(signedLane)*.52,.014,.28);
          float solidLine=1.-smoothstep(max(0.,.057-aa),.057+aa,abs(abs(signedLane)-3.02));
          float dash=(1.-smoothstep(max(0.,.066-aa),.066+aa,abs(signedLane)))*smoothstep(164.,172.,way.b);
          float paint=smoothstep(42.,112.,way.b)*(1.-smoothstep(56.,155.,d))*clamp(.24+abrasion*1.7,.15,.95);
          vec3 asphalt=texture2D(roadbed,p/6.7).rgb;
          vec3 aggregate=texture2D(roadbed,vec2(-p.y,p.x)/8.63).rgb;
          asphalt=mix(asphalt,aggregate,smoothstep(.035,.32,macro.g)*.73)*vec3(.63,.65,.659);
          asphalt*=.81+min(.29,macro.r*2.4);
          asphalt*=1.-.15*(1.-smoothstep(.12,.48,abs(lane-1.58)));
          asphalt=mix(asphalt,vec3(.584,.549,.444),solidLine*paint);
          asphalt=mix(asphalt,vec3(.592,.431,.169),dash*paint);
          asphalt=mix(asphalt,mud*.45,smoothstep(3.02,3.82,margin)*abrasion);
          diffuseColor.rgb=mix(base,asphalt*mix(.45,1.,ao),onRoad);
        }else{
          diffuseColor.rgb=base;
        }
        if(worldPoint.y<.02){
          // Red light is lost first on the way down. Ripples focus the rest.
          float deep=max(0.,-worldPoint.y);
          diffuseColor.rgb*=exp(-deep*vec3(.5,.105,.115));
          if(d<70.&&deep<5.){
            float net=texture2D(fine,(p+keyDir.xz*deep*.7)/${seaTiles[1].size.toFixed(1)}).b*.6+texture2D(fine,(p.yx+3.1)/${(seaTiles[1].size*1.7).toFixed(1)}).b*.4;
            float sunlit=smoothstep(.03,.4,dot(beam,vec3(.33)))*(1.-cover*.9);
            diffuseColor.rgb*=1.+(net-1.12)*.85*sunlit*smoothstep(0.,.35,deep)*exp(-deep*.5)*(1.-smoothstep(38.,70.,d));
          }
        }
        // Accumulation breaks up on steep faces and under trees. Along a
        // ploughed road the deep banks taper into four worn wheel paths.
        float packDepth=0.,pressed=0.;
        vec2 furrow=vec2(0.);
        vec2 snowUV=p/2.18;
        if(terrain.z>.001){
          vec3 crust=texture2D(snow,snowUV).rgb;
          vec3 drift=texture2D(snow,vec2(-p.y,p.x)/6.51).rgb;
          float fleck=clamp((crust.g-.39)*.77+(drift.r-.39)*.84+macro.g*.58-.06,-.28,.26);
          float frost=smoothstep(.15,.77,terrain.z+fleck-.11*(1.-ao));
          frost*=1.-.87*smoothstep(.58,1.1,terrain.y-fleck);
          float offset=abs((way.g-128.)/17.);
          float spread=clamp(macro.g*1.5+litter.r-.16,-.14,.16);
          float spacing=min(abs(offset-.94-spread),abs(offset-2.42-spread));
          float rut=1.-smoothstep(.073,.38,spacing+fleck*.87);
          float center=1.-smoothstep(2.76,3.64,margin+fleck);
          float trailRut=1.-smoothstep(.13,.38,abs(drive-.94+fleck));
          pressed=max(center*(.51+.47*rut),track*(.23+.51*trailRut));
          float salt=clamp(.5+fleck*2.5+mud.r*.44,.08,.98);
          packDepth=frost*clamp(1.-pressed*(1.11-.31*salt)-.14*center,.025,1.);
          vec3 powder=(crust*.86+drift*.63)*vec3(.91,.99,1.09);
          powder*=.93+min(.16,macro.r*.68);
          powder*=mix(vec3(.48,.61,.73),vec3(1.),ao);
          powder=mix(powder,powder*vec3(.57,.55,.54)+mud*.36,pressed);
          vec2 texel=(p-trackCenter)/32.;
          if(max(abs(texel.x),abs(texel.y))<.499&&d<16.){
            float fade=1.-smoothstep(9.,15.,d);
            texel+=.5;
            float printDepth=texture2D(imprints,texel).r*fade;
            powder*=1.-printDepth*vec3(.51,.44,.36);
            packDepth*=1.-.42*printDepth*pressed;
            vec2 delta=vec2(1./1024.,0.);
            furrow=vec2(texture2D(imprints,texel+delta).r-texture2D(imprints,texel-delta).r,
                        texture2D(imprints,texel+delta.yx).r-texture2D(imprints,texel-delta.yx).r)*fade;
          }
          diffuseColor.rgb=mix(diffuseColor.rgb,powder,packDepth);
        }
        float film=wet*(1.-terrain.z)*max(.13+gravel*.32,onRoad*(.47+.53*smoothstep(.027,.18,macro.g+moss.r*.4)));
        film+=terrain.z*onRoad*(.25+.43*pressed)*(1.-packDepth);
        diffuseColor.rgb*=1.-.41*film;
      `).replace('#include <opaque_fragment>',`
        if(damp>.02&&worldPoint.y>-.05&&d<140.){
          vec3 view=normalize(cameraPosition-worldPoint);
          float facing=1.-max(0.,view.y);
          vec3 slick=normalize(vec3((mud.r-.16)*.16,1.,(mud.g-.14)*.16));
          float glint=pow(max(0.,dot(reflect(-view,slick),keyDir)),210.);
          outgoingLight+=damp*(skyHaze*(.035+.62*pow(facing,4.))+beam*glint*1.4);
        }
        if(film>.045 && d<110.){
          vec3 view=normalize(cameraPosition-worldPoint);
          vec2 ripple=texture2D(fine,p*.31).xy*2.2;
          vec3 N=normalize(vec3(ripple.x*.066,1.,ripple.y*.066));
          float facing=1.-max(0.,dot(view,N));
          float gloss=pow(max(0.,dot(reflect(-view,N),keyDir)),126.);
          float sheen=film*film*(1.-smoothstep(47.,110.,d))*(.31+.69*ao);
          outgoingLight+=sheen*(skyHaze*(.056+.41*pow(facing,4.))+beam*gloss*.73);
        }
        #include <opaque_fragment>
      `).replace('#include <normal_fragment_maps>',`
        if(d<85.){
          vec2 nm=vec2(0.);
          if(packDepth<.999){
            if(grass<=.001)nm=texture(relief,vec3(p/3.47,0.)).xy;
            else if(grass>=.999)nm=texture(relief,vec3(p/4.2,1.)).xy;
            else nm=mix(texture(relief,vec3(p/3.47,0.)).xy,texture(relief,vec3(p/4.2,1.)).xy,grass);
            if(terrain.y>.15&&rocky>.001)nm=mix(nm,texture2D(screeN,p/7.3).xy,rocky);
            if(gravel>.001&&(lane<6.5||drive<4.||worldPoint.y<3.))nm=mix(nm,texture(relief,vec3(p/3.4,2.)).xy,gravel);
            nm=(nm-.5)*(1.-.85*onRoad);
          }
          if(packDepth>.005){
            vec2 ice=texture(relief,vec3(snowUV,3.)).xy-.5;
            vec2 drift=texture(relief,vec3(vec2(-p.y,p.x)/6.51,3.)).xy-.5;
            nm=mix(nm,(ice*.68+vec2(drift.y,-drift.x)*.54)*(1.-pressed*.55),packDepth);
            nm+=furrow*.265*packDepth;
          }
          normal=normalize(normal+mat3(viewMatrix)*vec3(nm.x,0.,nm.y)*2.4*(1.-smoothstep(45.,85.,d)));
        }`)
  }
  return mat
}

const eyeInFlight=(p,land)=>p.y-land.height(p.x,p.z)>45
const sharedIndices={}
function tileIndex(block,stride){
  let attr=sharedIndices[stride]
  if(attr)return attr
  const count=block/stride,n=count+1
  const indices=new Uint16Array(count*count*6+4*count*6)
  let ip=0
  for(let j=0;j<count;j++){
    const row=j*n
    for(let i=0;i<count;i++){
      const a=row+i
      indices[ip++]=a;indices[ip++]=a+n;indices[ip++]=a+1
      indices[ip++]=a+1;indices[ip++]=a+n;indices[ip++]=a+n+1
    }
  }
  let p=n*n
  for(let edge=0;edge<4;edge++){
    let last=0
    for(let i=0;i<=count;i++){
      const id=edge===0?i*n:edge===1?count*n+i:edge===2?count*n+count-i*n:count-i
      if(i){
        indices[ip++]=last;indices[ip++]=p-1;indices[ip++]=id
        indices[ip++]=id;indices[ip++]=p-1;indices[ip++]=p
      }
      last=id;p++
    }
  }
  return sharedIndices[stride]=new T.BufferAttribute(indices,1)
}
export function createTerrain(scene,land,maps,trunks,crowns){
  const tracks=snowTracks(land),material=surface(maps,trunks,crowns,tracks),tiles=[]
  const {values}=land,block=72
  function buildTile(x0,z0,stride){
    const count=block/stride,n=count+1,gridVerts=n*n,totalVerts=gridVerts+4*n
    const positions=new Float32Array(totalVerts*3)
    const normals=new Float32Array(totalVerts*3)
    const info=new Float32Array(totalVerts*3)
    let vp=0,ip=0
    for(let j=0;j<=count;j++){
      const sz=z0+j*stride,z=sz*step-span,row=sz*side
      const upOff=sz?side:0,dnOff=sz<side-1?side:0
      for(let i=0;i<=count;i++){
        const sx=x0+i*stride,k=row+sx,x=sx*step-span
        positions[vp]=x;positions[vp+1]=values[k];positions[vp+2]=z
        const nx=(values[k-(sx?1:0)]-values[k+(sx<side-1?1:0)])*.25
        const nz=(values[k-upOff]-values[k+dnOff])*.25
        normals[vp]=nx;normals[vp+1]=1;normals[vp+2]=nz
        vp+=3
        info[ip++]=1.06-density(x,z)+noise(x/15,z/15)*.32
        info[ip++]=Math.sqrt(nx*nx+nz*nz)
        info[ip++]=snowCover(x,z)
      }
    }
    // Drop skirts below each tile edge so different LODs share a closed surface.
    for(let edge=0;edge<4;edge++){
      for(let i=0;i<=count;i++){
        const id=edge===0?i*n:edge===1?count*n+i:edge===2?count*n+count-i*n:count-i
        const k3=id*3
        positions[vp]=positions[k3];positions[vp+1]=positions[k3+1]-12;positions[vp+2]=positions[k3+2]
        normals[vp]=normals[k3];normals[vp+1]=1;normals[vp+2]=normals[k3+2]
        vp+=3
        info[ip++]=info[k3];info[ip++]=info[k3+1];info[ip++]=info[k3+2]
      }
    }
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.BufferAttribute(positions,3))
    geometry.setAttribute('normal',new T.BufferAttribute(normals,3))
    geometry.setAttribute('info',new T.BufferAttribute(info,3))
    geometry.userData.surfaceFaces=count*count*2
    geometry.setIndex(tileIndex(block,stride))
    geometry.computeBoundingSphere()
    return geometry
  }
  for(let z=0;z<span;z+=block)for(let x=0;x<span;x+=block){
    const geo=buildTile(x,z,6),mesh=new T.Mesh(geo,material)
    mesh.receiveShadow=true
    mesh.matrixAutoUpdate=false
    mesh.userData.shotSurface='soil'
    scene.add(mesh)
    tiles.push({mesh,x,z,cx:x*2+block-span,cz:z*2+block-span,lods:{6:geo},level:6,savedGeo:null})
  }
  const far=heightfield(scene,maps,land)
  let lastX=1e6,lastZ=1e6,lastQuality,pendingLod=false,coarseActive=false
  // Swap terrain tiles to coarse LOD during offscreen water-reflection & mirror passes.
  function setCoarse(on){
    if(on===coarseActive)return
    coarseActive=on
    if(on){
      for(let i=0;i<tiles.length;i++){
        const tile=tiles[i]
        if(!tile.mesh.visible||tile.level>=3)continue
        tile.savedGeo=tile.mesh.geometry
        tile.mesh.geometry=tile.lods[3]??tile.lods[6]
      }
    }else{
      for(let i=0;i<tiles.length;i++){
        const tile=tiles[i]
        if(tile.savedGeo){tile.mesh.geometry=tile.savedGeo;tile.savedGeo=null}
      }
    }
  }
  function update(camera,t,quality,breeze){
    far.update(camera,t,quality,breeze)
    const p=camera.position
    if(!pendingLod&&lastQuality===quality&&Math.abs(lastX-p.x)+Math.abs(lastZ-p.z)<18)return
    const warm=lastQuality===undefined
    lastQuality=quality
    lastX=p.x;lastZ=p.z
    pendingLod=false
    const inFlight=eyeInFlight(p,land)
    const nearSq=quality==='ultra'?290*290:207*207
    let lod1Budget=warm?64:1
    for(let i=0;i<tiles.length;i++){
      const tile=tiles[i]
      const dx=tile.cx-p.x,dz=tile.cz-p.z,d2=dx*dx+dz*dz
      const show=inFlight||d2<1410*1410
      tile.mesh.visible=show
      if(!show)continue
      let level=d2<nearSq?1:d2<455*455?2:d2<656*656?3:6
      if(level===1&&!tile.lods[1]){
        if(lod1Budget>0){lod1Budget--;tile.lods[1]=buildTile(tile.x,tile.z,1)}
        else{pendingLod=true;level=2}
      }
      tile.level=level
      tile.mesh.geometry=tile.lods[level]??=buildTile(tile.x,tile.z,level)
    }
  }
  return {update,setCoarse,tracks,reflect:far.reflect,splash:far.splash,resetWater:far.reset}
}
