import {poseFall,fallDuration,settledAt} from './infected-fall.js'
import * as T from 'three'
import {infectedGeometry,pivots,variants,outfits,outfitCount} from './infected-model.js'
import {atlas} from './infected-atlas.js'
import {wear} from './textures/wear.js'
import {smooth,clamp,lerp} from './land.js'
import {bootTargets,plantLeg,grab,gesture,actions} from './infected-gait.js'

const {sin,cos,abs,min,max,sqrt}=Math
const v=new T.Vector3(),scale=new T.Vector3(),q=new T.Quaternion(),angle=new T.Euler()
const temp=new T.Matrix4(),one=new T.Vector3(1,1,1)
export const parent=[-1,0,1,2,1,4,5,0,7,8,1,10,11,0,13,14,6,16,12,18]
export const offsets=pivots.map(([x,y,z],i)=>{
  const p=pivots[parent[i]]??[0,0,0]
  return new T.Vector3(x-p[0],y-p[1],z-p[2])
})
export const unbind=pivots.map(([x,y,z])=>new T.Matrix4().makeTranslation(-x,-y,-z))

// Lengths belong to the parent socket. Solve with rigid frames, then scale
// their axes once for skinning so a thick upper arm never scales the wrist
// a second time or shears the elbow as it bends.
function build(torso,head,arm,forearm,hand,leg,boot){
  const side=[arm,forearm,hand,leg,leg,boot]
  const size=[torso,torso,head,head,...side,...side,hand,hand,hand,hand].map(x=>new T.Vector3(...x))
  const sockets=offsets.map((p,i)=>i?p.clone().multiply(size[parent[i]]):p)
  return {size,sockets}
}
const builds={
  brute:build([1.24,1.02,1.22],[1.13,1.02,1.15],[1.23,1.02,1.22],[1.22,1.01,1.22],
    [1.2,1.05,1.17],[1.16,1,1.16],[1.15,1,1.1]),
  stalker:build([.87,1,.86],[.96,1.02,.98],[.92,1.02,.91],[.89,1.08,.9],
    [.93,1.08,.94],[.91,1,.9],[.93,1,1]),
  howler:build([.84,1.066,.84],[.93,1.03,.94],[.85,1,.86],[.86,1,.88],
    [.91,1,.94],[.86,1,.87],[.94,1,1])
}

// Clothes as they looked before months outdoors, picked once per civilian.
const wardrobe={
  top:[[0x9b958a,0x5c5f62,0x6e4a41,0x4a545c],[0x73372f,0x3f5446,0x47536a,0x7a6747],[0x9a968b,0x77585f,0x566c6a,0x857a5d],
    [0x54595f,0x323d50,0x5a3737,0x47513f],[0x44484e,0x5e554b,0x3d495c,0x6a6a62],[0x85775a,0x6b6d5a,0x5b6571,0x85775a]],
  legs:[[0x3c4a5d,0x2f3743,0x57626c,0x4a4238],[0x5a523e,0x494b41,0x665b48,0x3b3b39],[0x3f4e63,0x55606b,0x2d3037,0x46526a],
    [0x4c4a40,0x3a3c40,0x625842,0x49513f],[0x39424f,0x4b443a,0x3c4a5d,0x33353a],[0x3b4035,0x413a30,0x343a42,0x3b4035]],
  outer:[[0x5a5543,0x4b4034,0x3a4450,0x6a5a42],,,,[0xc06a28,0x9da32f,0xc06a28,0xb4581f]],
  skin:[0x9f9b88,0x8b8d7f,0xa09681,0x827a69,0x90958a,0x705d4c,0x594739,0x92846f],
  hair:[0x1d1814,0x30241b,0x453629,0x57534d,0x4e3827,0x231e1b],
  boot:[0x4a3a2c,0x2b2522,0x5a4833,0x35302c]
}
// Top, trousers, outer layer, skin, hair and boots.
const workwear={
  brute:[[0x383933,0x333b3c],[0x393a35,0x363637],[0xa85b28,0x95632e],
    [0x848990,0x797f86],[0x292622,0x34312c],[0x1d1b19,0x211f1c]],
  stalker:[[0x30362f,0x2e3032],[0x262825,0x30342f],[0x373934],
    [0xc5c7bb,0xb9c3bd],[0x241f19,0x332f2a],[0x292822,0x21211f]],
  howler:[[0x9a8f7b,0x99958a],[0x525047,0x4b4841],[0x928c80],
    [0xb6b19d,0xb2afa0],[0x464237,0x544c42],[0x473c33,0x3d3832]]
}
const looks=5,spots=3
export const joints=pivots.length*4,stride=(joints+looks+spots)*4
function dress(data,a){
  const color=new T.Color(),pick=(list,k)=>list[Math.floor(k)%list.length]
  // Neighbours in the list never share a whole outfit.
  const k=a.id*2654435761>>>0,rows=workwear[a.role]??[wardrobe.top[a.variant],wardrobe.legs[a.variant],wardrobe.outer[a.variant]??[0xffffff],
    [wardrobe.skin[(k>>>7)%8]],[wardrobe.hair[(k>>>11)%6]]]
  for(let i=0;i<looks;i++){
    const list=rows[i]
    color.set(pick(list,k>>>(3*i+13))).multiplyScalar(.86+.28*((k>>>(i*2+5)&15)/15))
    data.set([color.r,color.g,color.b],a.id*stride+(joints+i)*4)
  }
  color.set(pick(rows[5]??wardrobe.boot,k>>>21))
  const rgb=[color.r,color.g,color.b]
  for(let i=0;i<3;i++)data[a.id*stride+(joints+i)*4+3]=rgb[i]
}

// The palette contains the same local transforms for the GPU and for picking.
// Each actor occupies one row regardless of visibility or detail level.
// `print` is the patterned cloth the player wears.
export function suit(palette,print=null){
  const {noise:tex,cloth}=wear(),{relief,marks}=atlas()
  const mat=new T.MeshStandardMaterial({roughness:1,vertexColors:true,side:T.DoubleSide,bumpMap:cloth,roughnessMap:cloth})
  mat.customProgramCacheKey=()=>print?'fatigues-atlas-1':'civilian-atlas-1'
  if(print){mat.defines={...mat.defines,PRINT:''};mat.bumpMap=mat.roughnessMap=print.weave}
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{bones:{value:palette},noiseGrid:{value:tex},relief:{value:relief},marks:{value:marks},print:{value:print?.print}})
    const varying='varying vec3 rest;varying vec4 damage;varying vec2 layer;varying vec2 cellUv;\n'
    shader.vertexShader=varying+`
      uniform highp sampler2D bones;
      attribute vec3 joints;
      attribute vec2 region;
      attribute vec2 cell;
      attribute vec4 survivor;
      mat4 pose(float id){
        ivec2 p=ivec2(int(id)*4,int(survivor.x));
        return mat4(texelFetch(bones,p,0),texelFetch(bones,p+ivec2(1,0),0),
          texelFetch(bones,p+ivec2(2,0),0),texelFetch(bones,p+ivec2(3,0),0));
      }
      vec4 look(int i){return texelFetch(bones,ivec2(${joints}+i,int(survivor.x)),0);}
    `+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      mat4 boneMat=pose(joints.x);
      if(joints.z>.0001)boneMat=boneMat*(1.-joints.z)+pose(joints.y)*joints.z;
      vec3 objectNormal=mat3(boneMat)*normal;
      #ifndef PRINT
      if(survivor.w>=${variants}.){
        // Cofactors give the normal direction even at a folded elbow.
        mat3 b=mat3(boneMat);
        objectNormal=mat3(cross(b[1],b[2]),cross(b[2],b[0]),cross(b[0],b[1]))*normal;
      }
      #endif
    `).replace('#include <begin_vertex>',`
      rest=position;damage=survivor;layer=region;cellUv=cell;
      vec3 transformed=(boneMat*vec4(position,1.)).xyz;
    `).replace('#include <color_vertex>',`
      #include <color_vertex>
      float dyeOf=region.x;
      if(dyeOf<.5)vColor.rgb*=look(3).rgb;
      else if(dyeOf<1.5)vColor.rgb*=look(0).rgb;
      else if(dyeOf<2.5)vColor.rgb*=look(1).rgb;
      else if(dyeOf<3.5)vColor.rgb*=vec3(look(0).a,look(1).a,look(2).a);
      else if(dyeOf<4.5)vColor.rgb*=look(4).rgb;
      else if(dyeOf>8.5)vColor.rgb*=look(2).rgb;
    `)
    shader.fragmentShader=varying+`
      uniform sampler2D noiseGrid,relief,marks;
      #ifdef PRINT
      uniform sampler2D print;
      #else
      uniform highp sampler2D bones;
      #endif
      float dust(vec2 p){return texture2D(noiseGrid,p/256.).r;}
      float fall(float a,float b,float x){return 1.-smoothstep(a,b,x);}
      vec2 bend;float gloss,pile;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      // Recycle long-lived corpses gradually, using screen door coverage
      // to keep the opaque crowd in a single batch.
      if(damage.y>1.){
        float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        if(dither<damage.y-1.)discard;
      }
      float kind=layer.x,variant=floor(damage.w+.5);
      #ifdef PRINT
      const bool brute=false,stalker=false,howler=false;
      #else
      bool brute=variant==${outfits.brute}.,stalker=variant==${outfits.stalker}.,howler=variant==${outfits.howler}.;
      #endif
      float glint=0.;
      vec4 form=texture2D(relief,cellUv),mark=texture2D(marks,cellUv);
      bend=form.xy*2.-1.;
      bend*=smoothstep(.006,.02,abs(bend.x)+abs(bend.y));
      vec2 pat=vec2(rest.x+.36*rest.z,rest.y-.27*rest.z),seed=vec2(damage.x*15.47,damage.x*7.1);
      float pxSize=fwidth(rest.y);
      float grit=dust(pat*435.+seed),mottled=dust(pat*68.+seed),coarse=dust(pat*15.+seed);
      vec3 yarn=texture2D(roughnessMap,vRoughnessMapUv).rgb;
      float stain=0.,hurt=min(damage.y,1.);
      gloss=.62;pile=0.;
      if(kind<4.5&&kind>3.5){
        // Strands are cut out of the locks. Coverage is raised with distance,
        // since the average over a whole lock falls below the threshold.
        vec2 step=fwidth(cellUv)*vec2(2048.,1024.);
        float blur=clamp(log2(max(step.x,step.y)),0.,4.);
        if(mark.a*(1.+.55*blur)<.44)discard;
        diffuseColor.rgb*=(.5+.95*mark.b)*(.82+.3*mottled);
        gloss=.58;
      }else if(kind<4.5||kind>8.5){
        float worn=smoothstep(.2,.95,mark.b*.75+.42*coarse+.1*mottled-.16);
        float shade=clamp(form.z*2.,.32,1.5);
        if(kind<.5){
          // Bloodless skin: grey where it is thin, livid where blood settled.
          float livid=smoothstep(.44,.82,coarse*.66+.4*mottled);
          diffuseColor.rgb*=.46+.22*grit+.24*mottled;
          diffuseColor.rgb*=mix(vec3(1.03,1.05,.98),vec3(.72,.58,.62),livid*.72);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.5,.58,.62),mark.b*.58);
          diffuseColor.rgb*=mix(1.,shade,.75);
          gloss=.5+.2*grit;
          vec2 side=vec2(abs(rest.x),rest.y);
          if(howler||stalker){
            float hollow=length((side-vec2(.032,1.65))*vec2(31.,41.));
            diffuseColor.rgb*=1.-.57*fall(.36,1.1,hollow)*smoothstep(.04,.07,rest.z);
          }
          if(rest.y>1.53&&rest.z>.04&&pxSize<.006){
            float brow=fall(.001,.0045,abs(side.y-1.6795+.28*(side.x-.034)*(side.x-.034)/.02))*
              smoothstep(.012,.019,side.x)*(1.-smoothstep(.046,.055,side.x));
            float lash=dust(vec2((side.x*1.3+side.y)*620.,(side.y-side.x*.5)*170.)+seed);
            diffuseColor.rgb*=1.-.85*brow*smoothstep(.3,.62,lash)*step(1.5,abs(variant-2.)+1.5*step(.5,abs(variant-1.)));
            if(variant!=2.&&!stalker){
              float beard=fall(1.588,1.603,side.y+.02*smoothstep(.03,.06,side.x))*(1.-form.a);
              diffuseColor.rgb*=1.-.55*beard*smoothstep(.38,.75,dust(rest.xy*vec2(1300.,900.)+seed));
            }
            // Clouded eyes are drawn per pixel between the sculpted lids.
            vec2 e=vec2(side.x-.0325,side.y-1.6555-.06*(side.x-.0325));
            float bow=1.-e.x*e.x/.000185,droop=.0047-.002*step(.5,fract(damage.z*7.+step(0.,rest.x)*.5));
            float slit=min(droop*bow-e.y,e.y+.0036*bow);
            float open=smoothstep(-.0003,.0004,slit);
            if(open>0.&&bow>0.){
              float r=length(e-vec2(-.0006,.0007));
              float vessel=smoothstep(.55,.9,dust(vec2(atan(e.y,e.x)*26.,r*300.)+seed))*smoothstep(.005,.012,r);
              vec3 ball=mix(vec3(.25,.22,.15),vec3(.36,.1,.07),vessel*.75);
              vec3 iris=mix(vec3(.23,.25,.21),vec3(.08,.09,.07),smoothstep(.0036,.0053,r));
              iris=mix(iris,vec3(.07,.07,.06),fall(.0014,.0021,r)*(.55+.4*step(.3,damage.z)));
              ball=mix(ball,iris,fall(.0052,.0058,r));
              if(stalker){
                glint=open*(.27*fall(.002,.005,r)+fall(.0007,.0024,length(e-vec2(.001,.0016))));
                ball+=vec3(.13,.16,.145)*glint;
              }
              ball*=.42+.58*smoothstep(0.,.0034,droop*bow-e.y);
              diffuseColor.rgb=mix(diffuseColor.rgb,ball,open);
              bend=mix(bend,vec2(e.x*sign(rest.x),e.y)*vec2(48.,60.),open);
              gloss=mix(gloss,.34,open);pile=-open;
            }
            diffuseColor.rgb*=1.-.6*fall(0.,.0011,abs(slit))*step(0.,bow);
            gloss=mix(gloss,.24,form.a);
          }
          // Open wounds: wet muscle with a pale torn edge.
          float raw=smoothstep(.42,.6,mark.a+.26*(mottled-.5));
          diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.13,.02,.015),vec3(.035,.006,.006),smoothstep(.62,.95,mark.a+.3*(grit-.5))),raw);
          diffuseColor.rgb*=1.-.45*smoothstep(.2,.42,mark.a)*(1.-raw);
          gloss=mix(gloss,.27,raw);
        }else{
          bool woven=kind<2.5||kind>8.5;
          if(woven){
            // Torn hems, different on everyone.
            float u=vRoughnessMapUv.x,rough=dust(vec2(u*24.,3.5)+seed.yx);
            float torn=.052*rough*rough*rough+.011*dust(vec2(u*88.,9.5)+seed)+.0035*dust(vec2(u*330.,1.5));
            if(stalker||howler)torn*=stalker?1.68:1.35;
            if(layer.y<torn)discard;
            float thread=1.-smoothstep(0.,.007,layer.y-torn);
            #ifdef PRINT
            if(kind<2.5)diffuseColor.rgb*=texture2D(print,vRoughnessMapUv).rgb;
            diffuseColor.rgb*=.92+.12*mottled;
            #else
            diffuseColor.rgb*=mix(.86,1.12,yarn.b)*(.9+.16*mottled);
            #endif
            if(variant==1.&&kind<1.5){
              // Woven check: two band widths and a thin overstripe.
              vec2 c=vRoughnessMapUv*3.4;
              float fade=1.-smoothstep(.12,.42,fwidth(c.x)+fwidth(c.y));
              vec2 q=abs(fract(c)-.5);
              vec2 band=1.-smoothstep(.25,.27,q),fine=1.-smoothstep(.022,.035,abs(q-.385));
              vec3 check=mix(vec3(1.12),vec3(.3,.28,.3),(band.x+band.y)*.5);
              check=mix(check,vec3(1.75,1.6,1.2),max(fine.x,fine.y)*.42);
              diffuseColor.rgb*=mix(vec3(.74),check,fade);
            }
            if((variant==4.||brute)&&kind>8.5){
              float y=rest.y+.006*sin(rest.x*30.),wide=abs(rest.x);
              float tape=max(fall(.0255,.027,abs(y-1.045)),fall(.0255,.027,abs(y-1.2)));
              tape=max(tape,fall(.023,.0245,abs(wide-.098))*step(1.2,y));
              if(brute){
                // Tar and rain have dulled the silver backing of the tape.
                tape*=.24+.42*smoothstep(.28,.8,coarse*.6+.32*mottled+.16*grit);
                diffuseColor.rgb*=.52+.47*smoothstep(.99,1.37,y)+.12*mottled;
              }
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.51,.5)*(.72+.4*yarn.b),tape);
              gloss=mix(.95,.42,tape);
            }else gloss=.8+.2*yarn.g;
            if(kind>1.5&&kind<2.5&&variant!=1.&&variant!=3.&&variant!=5.&&!brute&&!howler){
              // Denim bleaches over the thighs, knees and along its folds.
              float bleach=fall(-.02,.12,abs(abs(rest.x)-.1)-.02)*smoothstep(.0,.07,rest.z)*smoothstep(.42,.62,rest.y);
              diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.5+.02,bleach*.6+.5*smoothstep(.54,.7,form.z));
            }
            pile=.0011*(yarn.r-.5);
            diffuseColor.rgb*=shade;
            diffuseColor.rgb*=1.+.35*thread*smoothstep(.3,.8,grit);
          }else{
            diffuseColor.rgb*=(.72+.3*grit+.2*mottled)*shade;
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.125,.09),smoothstep(.6,.9,grit*.5+mottled*.5)*.22);
            gloss=.56+.2*mottled;
          }
          diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.5,.43,.33)+vec3(.012,.009,.005),worn*.72);
          float mud=(1.-smoothstep(.02,.44,rest.y+.12*(coarse-.5)))*(.45+mottled*.6);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.055,.036)*(.7+.5*grit),mud*.74);
          gloss=mix(gloss,1.,mud);
          if(howler&&woven)diffuseColor.rgb*=.61+.27*coarse+.15*mottled+.07*yarn.r;
          if(brute&&kind>2.5&&kind<3.5){
            diffuseColor.rgb*=vec3(.33,.37,.41);
            gloss=.41+.33*mottled;
          }
          #ifndef PRINT
          if(woven){
            float hole=mark.a+.34*(grit-.5)*(1.-mark.a);
            float gap=smoothstep(.5,.6,hole);
            diffuseColor.rgb*=1.-.3*smoothstep(.2,.5,hole)*(1.-gap);
            diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.085,.02,.016),vec3(.02,.005,.005),smoothstep(.6,.9,mark.a+.2*(mottled-.5))),gap);
            gloss=mix(gloss,.34,gap);pile*=1.-gap;
          }
          #endif
        }
        // One of two histories, and the other one bleeds through when shot.
        // Limbs share a sheet, so each side takes the opposite one.
        bool swap=damage.z<.52;
        if(kind>1.5&&kind<3.5||abs(rest.x)>.2)swap=swap!=rest.x>0.;
        float first=swap?mark.r:mark.g,second=swap?mark.g:mark.r;
        float blood=max(first*(.5+.5*fract(damage.z*13.)),second*smoothstep(.12,.7,hurt)*1.1);
        if(brute){
          float fist=step(.21,abs(rest.x))*fall(.78,.95,rest.y);
          float smear=fall(.35,1.25,length((rest.xy-vec2(-.07,1.27))*vec2(6.,4.8)))*step(.03,rest.z);
          blood=max(blood,.82*max(fist,smear));
        }else if(howler){
          // A soaked neckline with distinct runs down the front of the shell.
          float run=dust(vec2(rest.x*182.,rest.y*6.)+seed);
          float neckline=fall(.069,.157,abs(rest.x)+.046*(mottled-.5));
          float bib=smoothstep(1.19,1.43,rest.y+.17*(run-.5))*fall(1.51,1.622,rest.y);
          blood=max(blood,neckline*bib*(.31+.63*smoothstep(-.06,.055,rest.z))*(.64+.43*run));
        }
        #ifdef PRINT
        // The player starts clean and shows what they have been through.
        blood=max(first*smoothstep(.1,.75,hurt),second*smoothstep(.45,1.,hurt));
        #endif
        float soak=smoothstep(.02,.3,blood);
        blood+=((coarse-.5)*.62+(mottled-.5)*.42+(yarn.r-.5)*.22)*soak+(grit-.5)*.14;
        stain=smoothstep(.38,.56,blood);
        float thick=smoothstep(.58,1.05,blood);
        vec3 dried=mix(vec3(.082,.022,.014),vec3(.034,.005,.004),thick);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*vec3(.62,.2,.15),dried,.6+.35*thick),stain*.92);
        gloss=mix(gloss,mix(.8,.42,thick),stain);
        if(howler)gloss=mix(gloss,.64+.21*grit,stain);
      }else if(kind<6.5)gloss=.25;
      else if(kind<7.5){
        diffuseColor.rgb*=.7+.45*grit;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.012,.01),smoothstep(.42,.8,mottled*.6+coarse*.5)*.7);
        gloss=.3;
      }else gloss=.5;
      #ifndef PRINT
      // Bullet contacts are interpolated in the rest pose. Yarn and skin
      // texture break up the damp patch around each point of entry.
      if(hurt>0.){
        float nearest=2.;
        for(int i=0;i<${spots};i++){
          vec4 hit=texelFetch(bones,ivec2(${joints+looks}+i,int(damage.x+.5)),0);
          if(hit.w>0.){
            vec3 local=(rest-hit.xyz)/hit.w;
            if(local.y<0.)local.y*=.74;
            nearest=min(nearest,length(local));
          }
        }
        float edge=nearest+(coarse-.5)*.37+(mottled-.5)*.51+(grit-.5)*.15;
        float wet=1.-smoothstep(.37,1.12,edge);
        float centre=1.-smoothstep(.08,.34,edge);
        vec3 fresh=mix(vec3(.122,.004,.003),vec3(.029,.001,.001),centre);
        diffuseColor.rgb=mix(diffuseColor.rgb,fresh*(.53+.78*mottled),wet*.93);
        gloss=mix(gloss,.32,wet);
      }
      #endif
    `).replace('#include <roughnessmap_fragment>','float roughnessFactor=gloss;')
    .replace('#include <normal_fragment_maps>',`
      // Tangents follow the atlas on screen, so mirrored limbs need no extra
      // data. The relief is stored as the bend of the normal along them.
      {
        vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);
        vec2 s0=dFdx(cellUv),s1=dFdy(cellUv);
        vec3 p1=cross(q1,normal),p0=cross(normal,q0);
        vec3 tu=p1*s0.x+p0*s1.x,tv=p1*s0.y+p0*s1.y;
        float lu=dot(tu,tu),lv=dot(tv,tv);
        if(lu>0.&&lv>0.){
          bend*=faceDirection;
          float k=dot(bend,bend);
          if(k>.92)bend*=sqrt(.92/k);
          normal=normalize(normal*sqrt(1.-min(k,.92))+tu*inversesqrt(lu)*bend.x+tv*inversesqrt(lv)*bend.y);
        }
        if(pile!=0.&&pile>-.5)normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(pile),dFdy(pile)),faceDirection);
      }
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      // Clouded eyes catch the last light a little longer than skin does.
      if(pile<-.0019&&!stalker)totalEmissiveRadiance+=diffuseColor.rgb*.1*-pile;
    `).replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      // Wet corneas return a pale pinprick only when struck by light.
      reflectedLight.directSpecular+=glint*vec3(.86,1.,.94)*reflectedLight.directDiffuse;
    `)
  }
  return mat
}

function setBone(m,sockets,id,x=0,y=0,z=0,origin=sockets[id]){
  q.setFromEuler(angle.set(x,y,z,'YXZ'))
  temp.compose(origin,q,one)
  if(id)m[id].multiplyMatrices(m[parent[id]],temp)
  else m[0].copy(temp)
}

function standing(a,time,land,fastGround,sockets){
  const {joints:m,phase:p,seed}=a
  const t=time+seed*19
  const speed=a.speed??a.pace
  const brute=a.role==='brute',stalker=a.role==='stalker',howler=a.role==='howler'
  const act=actions(a),{reel,guard,cry,peak,snap,prowl}=act
  const mobile=(1-cry)*(1-reel)
  const moving=smooth(.045,.385,speed)*mobile
  const run=smooth(.49,1.62,speed)*mobile
  const reach=(a.reach??Number(a.pursuit))
  const start=smooth(0,.224,a.attack),strike=smooth(.224,.428,a.attack)
  const swipe=start*(1-smooth(.56,.955,a.attack))
  const windup=swipe*(1-strike),lunge=strike*(1-smooth(.453,.705,a.attack))
  const recover=smooth(.446,.659,a.attack)*(1-smooth(.659,1,a.attack))
  const hit=a.reaction*(1-reel)
  const stride=cos(p+.379)*moving
  const yaw=a.yaw
  const height=a.scale
  q.setFromEuler(angle.set(0,yaw,0,'YXZ'))
  a.world.compose(v.set(a.x,a.y,a.z),q,scale.setScalar(height))
  const feet=bootTargets(a,land,moving,run,fastGround,act)
  const support=cos(p-1.16)*moving
  const bounce=(.011+.037*run)*cos(p*2-2.32)*moving*(brute?1.32:1-.73*prowl)
  const hipX=(.031-.014*run)*support+.017*a.leading*(lunge-windup)+
    (brute?.034*support:0)+reel*a.leading*.067
  const hipZ=.093*lunge-.044*windup-.108*prowl-.135*reel-.058*guard+.055*cry
  let pelvis=.895-.024*run-bounce-.035*windup-.042*lunge-.041*recover
  if(brute)pelvis-=.047+.055*lunge
  if(stalker)pelvis-=.048+.232*prowl+.07*run*(1-prowl)
  if(howler)pelvis-=.023*stride+.04*snap
  pelvis-=.094*reel+.043*guard+.027*cry
  // Lower the pelvis on a downhill step or a long stride instead of
  // letting a straight leg hang in the air after heel strike.
  for(let i=0;i<2;i++){
    const foot=feet[i],span=foot.z-hipZ
    pelvis=min(pelvis,foot.y+sqrt(max(.21,.829*.829-span*span)))
  }
  setBone(m,sockets,0,0,-.093*stride+.052*hit,-.043*support,v.set(hipX,pelvis,hipZ))
  const breath=.025*sin(t*3.2)
  const twist=.042*sin(t*4.21)*moving+.224*stride
  let pitch=.216+seed*.074+breath+.148*run-.178*windup+.32*lunge+.108*recover-.36*hit
  let turn=twist+a.leading*(.363*windup-.34*lunge-.128*recover)
  let roll=.047*sin(t*2.3)+.072*support+.098*stride+a.leading*(.083*windup-.12*lunge)
  if(brute){
    pitch+=.074+.21*lunge-.23*windup
    turn*=1-.8*swipe
    roll+=.095*support
  }
  if(stalker){
    pitch+=.193+.327*prowl+run*(.068-.216*prowl)
    turn*=1-.71*prowl
    roll*=1-.67*prowl
  }
  const shudder=peak*(.038*sin(41*t)+.016*sin(67*t))
  if(howler){
    pitch=lerp(pitch,-.32,cry)+shudder+.38*snap
    roll+=.068*stride+shudder*.61
  }
  // A parry rocks the whole spine. Let the head lag on the return.
  pitch=lerp(lerp(pitch,-.072,guard),-.36,reel)
  turn+=a.leading*(.49*reel-.29*guard)
  roll+=a.leading*(.24*reel+.085*guard)
  setBone(m,sockets,1,pitch,turn,roll)
  let nod=-pitch*.78+.087*sin(t*3.9)+.047*sin(t*9)-.28*hit-.41*(a.reachPitch??0)
  let scan=.086*sin(t*2.33)-turn*.6,cant=.172*a.tilt+.092*sin(t*4)+.21*hit
  if(stalker)nod=lerp(nod,-pitch+.035*sin(t*3),prowl)
  if(howler){
    nod=lerp(nod,-.68,cry)-.65*shudder+.24*snap
    cant+=.191*a.leading+.07*sin(14*t)*sin(3*t)
  }
  if(a.searching)scan=.48*sin(t*1.73)-turn*.6
  nod=lerp(lerp(nod,.29,guard),-.32,reel)
  setBone(m,sockets,2,nod,scan+a.leading*(.29*reel-.25*guard),cant-.19*a.leading*reel)
  setBone(m,sockets,3,.022+.248*swipe+.053*reach+.044*(1+sin(t*4.67))+.41*cry+.092*reel)
  for(let si=0;si<2;si++){
    const side=si?1:-1
    const arm=si?10:4,leg=arm+3
    const forward=side*stride
    setBone(m,sockets,leg,0,side*.056,side*.027)
    setBone(m,sockets,leg+1,0)
    setBone(m,sockets,leg+2,0,side*.079)
    plantLeg(m,leg,feet[si],side,1,sockets)
    const swing=.31*forward+.13*cos(3.29*t+side)+.075*sin(7*t)
    setBone(m,sockets,arm,(-.24-.14*seed+swing)+.36*hit,side*.035,
      side*(.09+.071*abs(stride)))
    setBone(m,sockets,arm+1,(-.31-.12*sin(3*t+side)),side*.13,-side*.145)
    setBone(m,sockets,arm+2,.18+.24*sin(6*t+side),side*.18,-side*.08)
    grab(m,arm,sockets,a,side,time,run,windup,lunge,recover,
      clamp(max(reach,swipe,snap)-.34*hit))
    gesture(m,arm,sockets,a,side,t,act)
    // Open before impact, then draw the fingers into the palms while
    // pulling the arms back. The trailing hand closes slightly later.
    const knuckle=si?18:16,timeIn=a.attack-(a.leading===side?0:.046)
    const close=smooth(.401,.568,timeIn)*(1-smooth(.645,.914,timeIn))
    const claw=.263+.098*sin(7.08*t+side)+.137*reach-.292*lunge+.526*close+
      .19*prowl-.153*cry+(brute?.49*swipe:0)
    setBone(m,sockets,knuckle,0,0,-side*claw)
    setBone(m,sockets,knuckle+1,0,0,-side*(.084+.568*close+.13*claw))
  }
}

function pose(a,time,land,fastGround=false){
  const shape=builds[a.role],sockets=shape?.sockets??offsets
  if(a.alive||a.poseTime<0){
    standing(a,time,land,fastGround,sockets)
  }
  if(!a.alive){
    // Fall capture expects rigid skin matrices. Preserve the exact live
    // pivot as we remove the scale, including for an out-of-view kill.
    if(!a.fallPose){
      for(let i=0;i<parent.length;i++){
        const bone=a.joints[i]
        if(a.poseTime<0)bone.multiply(unbind[i])
        else if(shape){
          v.fromArray(pivots[i]).applyMatrix4(bone)
          bone.extractRotation(bone).setPosition(v).multiply(unbind[i])
        }
      }
    }
    poseFall(a,land,parent,sockets)
  }
  for(let i=0;i<parent.length;i++){
    if(shape)a.joints[i].scale(shape.size[i])
    a.joints[i].multiply(unbind[i])
  }
  a.poseTime=time
}

const frustum=new T.Frustum(),projScreen=new T.Matrix4(),cullSphere=new T.Sphere()
export function rig(scene,actors,land){
  const data=new Float32Array(actors.length*stride)
  const palette=new T.DataTexture(data,stride/4,actors.length,T.RGBAFormat,T.FloatType)
  const dressedRole=[]
  for(const a of actors){
    dress(data,a)
    dressedRole[a.id]=a.role??'standard'
  }
  const material=suit(palette)
  const batches=Array.from({length:outfitCount*2},(_,i)=>{
    const g=infectedGeometry(i%outfitCount,i<outfitCount)
    const info=new T.InstancedBufferAttribute(new Float32Array(actors.length*4),4)
    info.setUsage(T.DynamicDrawUsage)
    g.setAttribute('survivor',info)
    const batch=new T.InstancedMesh(g,material,actors.length)
    batch.name='Infected civilians'
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batch.frustumCulled=false;batch.receiveShadow=true;batch.count=0
    batch.matrixAutoUpdate=false
    scene.add(batch)
    return batch
  })
  return (state,camera,quality)=>{
    const cp=camera.position,{x,y,z}=cp
    const mw=camera.matrixWorld.elements
    if(mw[12]!==x||mw[13]!==y||mw[14]!==z)camera.updateMatrixWorld()
    projScreen.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projScreen)
    const driving=!!state.vehicle
    const reflectCheck=y<32
    const time=state.time
    const reach=quality==='fast'?83:quality==='ultra'?150:119
    const near=quality==='fast'?14:quality==='ultra'?32:22
    const reachSq=reach*reach,nearSq=near*near
    for(let i=0;i<batches.length;i++)batches[i].count=0
    let bonesDirty=false
    for(let idx=0;idx<actors.length;idx++){
      const a=actors[idx]
      const role=a.role??'standard'
      if(role!==dressedRole[a.id]){
        dress(data,a)
        dressedRole[a.id]=role
        a.poseTime=-1;a.poseFrozen=false;a.fallPose=null
        bonesDirty=true
      }
      const dx=a.x-x,dy=a.y-y,dz=a.z-z,d=dx*dx+dy*dy+dz*dz
      a.drawn=d<reachSq&&a.deadFor<55
      if(!a.drawn){a.visible=false;continue}
      const style=outfits[role]??a.variant,mesh=batches[style+(d<nearSq?0:outfitCount)]
      a.geometry=mesh.geometry
      let inView=driving||d<16
      if(!inView){
        const cy=a.y+.95*a.scale
        cullSphere.center.set(a.x,cy,a.z);cullSphere.radius=2.2
        inView=frustum.intersectsSphere(cullSphere)
        if(!inView&&reflectCheck&&a.y<14){
          cullSphere.center.y=-cy
          inView=frustum.intersectsSphere(cullSphere)
        }
      }
      a.visible=inView
      if(!inView)continue
      if(!a.joints){
        a.joints=Array.from({length:parent.length},()=>new T.Matrix4())
        a.world=new T.Matrix4()
        a.poseTime=-1;a.poseFrozen=false
      }
      const settled=!a.alive&&a.deadFor>=settledAt*fallDuration(a.fall)
      if(!settled)a.poseFrozen=false
      let needPose=!a.poseFrozen
      if(needPose&&a.alive&&d>1225&&a.poseTime>=0&&time>=a.poseTime&&time-a.poseTime<1/28&&
        a.reaction<=0&&a.attack<=0&&!a.stagger&&!a.shriek&&!a.hesitate&&!a.crouched&&!a.searching){
        needPose=false
        const we=a.world.elements
        we[12]=a.x;we[13]=a.y;we[14]=a.z
      }
      if(needPose){
        pose(a,time,land,d>1225)
        const base=stride*a.id
        for(let i=0;i<parent.length;i++)a.joints[i].toArray(data,base+i*16)
        if(a.wounds)data.set(a.wounds,base+stride-spots*4)
        else if(data[base+stride-spots*4+3])data.fill(0,base+stride-spots*4,base+stride)
        bonesDirty=true
        if(settled){a.poseFrozen=true;a.fallPose=null}
      }
      const slot=mesh.count++
      mesh.setMatrixAt(slot,a.world)
      const hurt=1-a.health*(a.maxHealth?1/a.maxHealth:.01)
      mesh.geometry.attributes.survivor.setXYZW(slot,a.id,hurt+smooth(50,55,a.deadFor),a.seed,style)
    }
    for(let i=0;i<batches.length;i++){
      const mesh=batches[i],cnt=mesh.count
      mesh.visible=cnt>0
      if(!mesh.visible)continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0,cnt*16)
      mesh.instanceMatrix.needsUpdate=true
      const surv=mesh.geometry.attributes.survivor
      surv.clearUpdateRanges()
      surv.addUpdateRange(0,cnt*4)
      surv.needsUpdate=true
    }
    if(bonesDirty)palette.needsUpdate=true
  }
}

// Only skin candidate meshes under the shot, then intersect their exact
// triangles. A shot through the gap between an arm and torso keeps going.
export function makeTrace(actors,land){
  const ray=new T.Ray(),local=new T.Ray(),inv=new T.Matrix4()
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),point=a.clone(),sphere=new T.Sphere()
  const pa=a.clone(),pb=a.clone(),pc=a.clone(),contact=a.clone()
  let cache
  return (origin,axis,range=345,time)=>{
    ray.origin.copy(origin);ray.direction.copy(axis).normalize()
    let hit=null
    for(const o of actors){
      if(!o.alive||!o.drawn)continue
      sphere.center.set(o.x,o.y+.96*o.scale,o.z);sphere.radius=(o.role==='brute'?1.39:1.26)*o.scale
      if(sphere.center.distanceToSquared(origin)>(range+sphere.radius)**2||!ray.intersectsSphere(sphere))continue
      if(!o.joints){
        o.joints=Array.from({length:parent.length},()=>new T.Matrix4())
        o.world=new T.Matrix4()
        o.poseTime=-1;o.poseFrozen=false
      }
      if(land&&(o.poseTime<0||(time!==undefined&&o.poseTime!==time)))pose(o,time??o.poseTime,land)
      if(!o.geometry)continue
      local.copy(ray).applyMatrix4(inv.copy(o.world).invert())
      const {attributes:{position,joints},index}=o.geometry
      if(!cache||cache.count<position.count)cache=new T.BufferAttribute(new Float32Array(3*position.count),3)
      for(let i=0;i<position.count;i++){
        const w=joints.getZ(i)
        a.fromBufferAttribute(position,i).applyMatrix4(o.joints[joints.getX(i)])
        if(w>0)a.lerp(b.fromBufferAttribute(position,i).applyMatrix4(o.joints[joints.getY(i)]),w)
        cache.setXYZ(i,a.x,a.y,a.z)
      }
      for(let i=0;i<index.count;i+=3){
        const ia=index.getX(i)
        a.fromBufferAttribute(cache,ia)
        b.fromBufferAttribute(cache,index.getX(i+1))
        c.fromBufferAttribute(cache,index.getX(i+2))
        if(!local.intersectTriangle(a,b,c,false,point))continue
        contact.copy(point)
        point.applyMatrix4(o.world)
        const distance=point.distanceTo(origin)
        if(distance>=range)continue
        const normal=T.Triangle.getNormal(a,b,c,new T.Vector3()).transformDirection(o.world)
        if(normal.dot(axis)>0)normal.negate()
        const joint=joints.getX(ia)
        const rest=T.Triangle.getInterpolation(contact,a,b,c,pa.fromBufferAttribute(position,ia),
          pb.fromBufferAttribute(position,index.getX(i+1)),pc.fromBufferAttribute(position,index.getX(i+2)),new T.Vector3())
        hit={x:point.x,y:point.y,z:point.z,object:o,distance,surface:'flesh',normal,rest,joint,head:joint===2||joint===3}
        range=distance
      }
    }
    if(hit)hit.direction=ray.direction.clone()
    return hit
  }
}
