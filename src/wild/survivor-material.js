import * as T from 'three'
import {atlas} from './infected-atlas.js'
import {fatigues} from './camo.js'
import {wear} from './textures/wear.js'

// One material for a whole figure: living skin, eyes, hair, printed cloth,
// webbing, leather, knit and metal. Regions are listed in survivor-sew.js.
let kept
export function survivorMaterial(){
  if(kept)return kept
  const {relief,marks}=atlas(),{noise,cloth}=wear(),{print,weave}=fatigues()
  const faces=new T.TextureLoader().load(new URL('./textures/operators.webp',import.meta.url).href)
  faces.colorSpace=T.SRGBColorSpace
  faces.anisotropy=4
  const uniforms={faces:{value:faces},relief:{value:relief},marks:{value:marks},noiseGrid:{value:noise},yarnMap:{value:cloth},print:{value:print},weaveMap:{value:weave}}
  const make=()=>{
    const mat=new T.MeshStandardMaterial({roughness:1,metalness:0,vertexColors:true,side:T.DoubleSide})
    const own={person:{value:new T.Vector4(0,0,0,0)},squad:{value:new T.Color(1,1,1)}}
    mat.userData=own
    mat.customProgramCacheKey=()=>'survivor-8'
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms,own)
      shader.vertexShader=`
        attribute vec4 layer;attribute vec2 cell;
        varying vec4 vLayer;varying vec2 vCell,vSew;varying vec3 vRest,vOut,vLie;
      `+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vLayer=layer;vCell=cell;vSew=uv;vRest=position;vOut=normal;vLie=vec3(0.,1.,0.);
        if(layer.x>3.5&&layer.x<4.5){
          // The way a hair runs, unfolded from its square and turned with the head.
          vec3 run=vec3(cell,1.-abs(cell.x)-abs(cell.y));
          if(run.z<0.)run.xy=(1.-abs(run.yx))*vec2(run.x<0.?-1.:1.,run.y<0.?-1.:1.);
          #ifdef USE_SKINNING
            run=(skinMatrix*vec4(run,0.)).xyz;
          #endif
          vLie=normalMatrix*run;
        }
      `)
      shader.fragmentShader=`
        varying vec4 vLayer;varying vec2 vCell,vSew;varying vec3 vRest,vOut,vLie;
        uniform sampler2D faces,relief,marks,noiseGrid,yarnMap,print,weaveMap;
        uniform vec4 person;uniform vec3 squad;
        float grit(vec2 p){return texture2D(noiseGrid,p/256.).r;}
        float soft(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(noiseGrid,(i+f+.5)/256.).r;}
        // Noise that lies on the body from the front and from the sides.
        float speck(vec3 p){float k=smoothstep(.45,.8,abs(vOut.x));return mix(soft(p.xy+vec2(0.,p.z*.2)),soft(p.zy+vec2(41.,p.x*.2)),k);}
        float gloss,lift,comb;vec3 bleed,lie;vec2 bend;vec4 sewn;
      `+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        int kind=int(vLayer.x+.5);
        // On a multisampled edge the middle of the pixel can lie outside the
        // triangle, where shade and colour run on below nothing.
        diffuseColor.rgb=max(diffuseColor.rgb,vec3(0.));
        sewn=vec4(vLayer.x,clamp(vLayer.yzw,vec3(0.),vec3(1.)));
        float ao=sewn.y;
        gloss=.6;lift=0.;comb=0.;bleed=vec3(0.);bend=vec2(0.);lie=vec3(1.,0.,0.);
        if(kind==0){
          float a=speck(vRest*900.),b=speck(vRest*260.),c=speck(vRest*70.);
          vec3 base=texture2D(faces,vCell).rgb;
          float mapped=smoothstep(.002,.016,vCell.y)*smoothstep(.006,.025,abs(vCell.x-.5));
          mapped*=smoothstep(-.116,-.071,vSew.y)*smoothstep(-.056,.008,vRest.z);
          vec3 neck=person.x<.5?vec3(.51,.265,.16):vec3(.58,.34,.224);
          diffuseColor.rgb*=mix(neck,base,mapped)*(.85+.12*a+.1*b+.08*c);
          diffuseColor.rgb*=mix(vec3(1.03,.97,.95),vec3(.97,1.02,1.03),b);
          // Pores and fine lines.
          lift=(a*.6+b*.4-.5)*.000095;
          gloss=.5+.14*b+.1*(1.-ao)+.16*sewn.w;
          bleed=vec3(.36,.15,.09);
        }else if(kind==5){
          vec2 q=vSew;float r=length(q),t=atan(q.y,q.x);
          float ray=grit(vec2(t*40.,r*6.+person.x*31.)),ray2=grit(vec2(t*90.+7.,r*3.));
          vec3 white=mix(vec3(.49,.445,.385),vec3(.38,.17,.13),smoothstep(7.,14.5,abs(q.x))*.75);
          white=mix(white,vec3(.55,.26,.21),.3*smoothstep(.72,.9,grit(vec2(t*22.,r*5.+3.)))*smoothstep(7.,12.,r));
          vec3 outer=sewn.z<.5?vec3(.06,.1,.11):vec3(.085,.065,.024);
          vec3 inner=sewn.z<.5?vec3(.13,.135,.08):vec3(.145,.064,.018);
          vec3 iris=mix(inner,outer,smoothstep(2.2,4.6,r+.8*(ray-.5)));
          iris*=.55+.9*ray*ray2+.25*smoothstep(3.,5.,r);
          iris*=1.-.75*smoothstep(4.9,5.9,r);
          iris=mix(iris,vec3(.003),1.-smoothstep(2.3,2.7,r));
          diffuseColor.rgb=mix(iris,white,smoothstep(5.65,6.15,r));
          // The upper lid and its lashes shade the ball.
          float under=smoothstep(1.6,6.2,q.y+.02*q.x*q.x);
          diffuseColor.rgb*=1.-.62*under;
          diffuseColor.rgb*=.7+.3*smoothstep(-6.,-3.6,q.y);
          gloss=.13;ao=.65-.35*under;
          bleed=vec3(.18,.1,.08)*smoothstep(5.6,6.4,r);
        }else if(kind==4){
          // Hair: streaks across the strands, light in bands along them.
          float wide=fwidth(vSew.x),a=grit(vec2(vSew.x*3.+.5,vSew.y*1.5)),b=grit(vec2(vSew.x*9.,vSew.y*3.+9.));
          float near=1.-smoothstep(.12,.45,wide);
          diffuseColor.rgb*=mix(1.,.45+.75*a+.45*b*near,near*.5+.5);
          lift=(a+.6*b)*.00022*near;
          comb=(.55+.6*a)*smoothstep(0.,.7,sewn.w);gloss=.62;
          lie=dot(vLie,vLie)>1e-8?normalize(vLie):vec3(0.,1.,0.);
          bleed=vec3(.14,.12,.1);
        }else if(kind==7){
          // Knit: ribs with one column of stitches each.
          vec2 q=vSew;float wide=fwidth(q.x)+fwidth(q.y);
          float rib=abs(fract(q.x)-.5)*2.,row=fract(q.y*2.6+rib*.55);
          float stitch=sin(row*3.14159),near=1.-smoothstep(.25,.9,wide);
          float shape=(1.-smoothstep(.25,1.,rib))*(.62+.38*stitch);
          diffuseColor.rgb*=mix(.82,.42+.8*shape,near)*(.85+.3*grit(q*vec2(3.,7.)));
          lift=shape*.0011*near;gloss=.93;bleed=vec3(.1);
        }else{
          vec4 form=texture2D(relief,vCell),mark=texture2D(marks,vCell);
          float mottled=speck(vRest*68.),coarse=speck(vRest*15.);
          float seam=1.-smoothstep(.0004,.0011,abs(sewn.z-.0085));
          if(kind==1||kind==3){
            bend=form.xy*2.-1.;bend*=smoothstep(.006,.02,abs(bend.x)+abs(bend.y));
            bend*=kind==1?.8:.9;
            ao*=mix(1.,clamp(form.z*2.,.35,1.4),.8);
          }
          if(kind==1){
            // Printed ripstop, bleached a little where it rubs.
            vec3 weave=texture2D(weaveMap,vSew).rgb;
            diffuseColor.rgb*=texture2D(print,vSew).rgb*(.76+.14*mottled);
            diffuseColor.rgb*=1.+.35*smoothstep(.54,.72,form.z);
            lift=.0009*(weave.r-.5);gloss=.8+.2*weave.g;bleed=vec3(.05);
          }else if(kind==2){
            // Heavy nylon. Rows of webbing are sewn on every four centimetres.
            vec3 yarn=texture2D(yarnMap,vSew*30.).rgb;
            float fine=1.-smoothstep(.3,1.2,fwidth(vSew.x*1900.)+fwidth(vSew.y*1900.));
            diffuseColor.rgb*=mix(.94,.62+.5*yarn.r,fine)*(.86+.24*mottled);
            lift=.0004*(yarn.r-.5)*fine;gloss=.86;
            if(sewn.w>.5){
              float row=abs(fract(vSew.y/.038+.25)-.5)*2.,strap=smoothstep(.36,.42,row);
              float tack=step(.5,strap)*(1.-smoothstep(.04,.07,abs(fract(vSew.x/.038)-.5)))*smoothstep(.45,.55,row);
              diffuseColor.rgb*=mix(.72,1.06,strap);diffuseColor.rgb*=1.-.45*tack;
              lift+=.0014*strap-.0007*tack;
              ao*=1.-.35*(1.-strap)*smoothstep(.2,.36,row);
            }
            // Bound edge with a row of stitches beside it.
            float bound=1.-smoothstep(.0048,.0058,sewn.z);
            diffuseColor.rgb*=mix(1.,.62,bound);lift+=.0009*bound;
            diffuseColor.rgb*=1.+.5*seam*step(.4,fract((vSew.x+vSew.y)*260.))*(1.-smoothstep(.2,.9,fwidth(vSew.x*260.)));
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.095,.06),.3*smoothstep(.55,.85,coarse*.7+.3*mottled));
          }else if(kind==3){
            float a=speck(vRest*700.);
            diffuseColor.rgb*=(.78+.2*a+.22*mottled);
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.5+.01,.3*smoothstep(.55,.8,mottled*.5+coarse*.5));
            lift=.00016*a;gloss=sewn.w+.15*(a-.5)+.1*mottled;
          }else if(kind==9){
            vec3 yarn=texture2D(yarnMap,vSew*8.).rgb;
            diffuseColor.rgb=squad*(.72+.36*yarn.r)*(.9+.2*mottled);
            diffuseColor.rgb*=1.-.4*(1.-smoothstep(.003,.0045,sewn.z))+.0*seam;
            lift=.0004*(yarn.r-.5);gloss=.82;
          }else if(kind==12){
            // Flecked matte paint worn down to a lighter coat in places.
            float gritCoat=mix(speck(vRest*570.),soft(vRest.xz*570.),smoothstep(.5,.85,vOut.y));
            float wear=smoothstep(.57,.76,.48*mottled+.32*gritCoat+.2*coarse);
            diffuseColor.rgb*=.69+.24*mottled+.12*coarse+.26*gritCoat;
            diffuseColor.rgb+=vec3(.028,.024,.016)*wear;
            gloss=.85-.16*wear;lift=.00028*gritCoat;
          }else if(kind==11){
            // Stretch knit with a perforated panel over the mouth. Coordinates
            // are millimetres along the hood, measured from the bridge.
            vec2 q=vSew;
            float pixel=max(fwidth(q.x),fwidth(q.y));
            float fine=1.-smoothstep(.9,3.8,pixel);
            float yarn=texture2D(yarnMap,q*.016).r;
            float edge=abs(q.x)-(31.+12.*smoothstep(21.,68.,-q.y)-14.*smoothstep(72.,109.,-q.y));
            float panel=(1.-smoothstep(-11.,-7.,edge))*(1.-smoothstep(20.,25.,abs(q.y+65.)+.012*q.x*q.x));
            vec2 cell=q/vec2(3.9,3.5);
            cell.x+=mod(floor(cell.y),2.)*.5;
            float vent=(1.-smoothstep(.16,.32,length(fract(cell)-.5)))*fine*panel;
            float welt=(1.-smoothstep(.6,2.,abs(edge)))*smoothstep(12.,20.,-q.y)*(1.-smoothstep(107.,112.,-q.y));
            float thread=(1.-smoothstep(.3,.9,abs(abs(edge)-2.6)))*step(.4,fract(q.y*.22))*fine*step(-109.,q.y);
            diffuseColor.rgb*=mix(1.,.65+.7*yarn,fine)*(.79+.32*mottled+.13*coarse);
            diffuseColor.rgb*=1.-.14*panel-.68*vent-.38*welt+.34*thread;
            lift=.00032*(yarn-.5)-.0006*vent-.00065*welt;
            gloss=.94;bleed=vec3(.07);
          }else if(kind==10){
            // Gloves: knitted back, brushed suede where the third value is low.
            vec3 yarn=texture2D(yarnMap,vSew*30.).rgb;float a=speck(vRest*1100.);
            float fine=1.-smoothstep(.3,1.2,fwidth(vSew.x*1900.)+fwidth(vSew.y*1900.));
            diffuseColor.rgb*=sewn.z>.5?mix(.92,.6+.5*yarn.r,fine)*(.86+.24*mottled):.72+.26*a+.24*mottled;
            lift=sewn.z>.5?.0003*(yarn.r-.5)*fine:.00016*a;gloss=mix(.7,.88,sewn.z)-.2*sewn.w;
          }else{
            diffuseColor.rgb*=.85+.2*mottled;gloss=sewn.w>0.?sewn.w+.1*(mottled-.5):.9;
          }
          if(kind!=8&&kind!=6){
            // Dirt from the ground up, then whatever has soaked in.
            float mud=(1.-smoothstep(.02,.42,vRest.y+.14*(coarse-.5)))*(.35+mottled*.6);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.065,.042)*(.7+.4*mottled),mud*.62);gloss=mix(gloss,1.,mud);
            diffuseColor.rgb*=1.-.45*person.z;gloss-=.38*person.z;
          }
          if(person.y>.01&&kind<4){
            // Both sides of the body have their own wounds.
            float first=mark.r,second=mark.g;
            float blood=max(first*smoothstep(.1,.75,person.y),second*smoothstep(.45,1.,person.y));
            blood+=((coarse-.5)*.62+(mottled-.5)*.42)*smoothstep(.02,.3,blood);
            float stain=smoothstep(.38,.56,blood),thick=smoothstep(.58,1.05,blood);
            diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*vec3(.62,.2,.15),mix(vec3(.082,.022,.014),vec3(.034,.005,.004),thick),.6+.35*thick),stain*.92);
            gloss=mix(gloss,mix(.8,.42,thick),stain);
          }
        }
        if(kind==0&&person.y>.01){
          // A cut over one brow that has run down the temple, and dirt.
          vec2 q=vSew-vec2(-.037,.026);float n=speck(vRest*210.),m=speck(vRest*60.);
          float run=(1.-smoothstep(.0015,.0045+.003*m,abs(q.x+.006*sin(q.y*70.))))*smoothstep(-.085*person.y-.01,-.06*person.y,q.y)*step(q.y,.004);
          float cut=1.-smoothstep(.6,1.,length(q*vec2(110.,260.))+.5*(n-.5));
          float smear=smoothstep(.62,.8,m*.8+.2*n)*smoothstep(.3,.9,person.y)*.7;
          float hurt=smoothstep(.12,.4,person.y)*step(.035,vRest.z);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.1,.016,.012),hurt*max(run*.9,cut));
          diffuseColor.rgb*=1.-.35*smear*hurt;
          gloss=mix(gloss,.35,hurt*max(run,cut));
          bleed*=1.-.8*hurt*max(run,cut);
        }
      `).replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(gloss,.06,1.);').replace('#include <metalnessmap_fragment>','float metalnessFactor=kind==8?.85:0.;')
      .replace('#include <normal_fragment_maps>',`
        // Tangents follow the atlas on screen, so mirrored limbs need no data.
        if(kind==1||kind==3){
          vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);
          vec2 s0=dFdx(vCell),s1=dFdy(vCell);
          vec3 p1=cross(q1,normal),p0=cross(normal,q0);
          vec3 tu=p1*s0.x+p0*s1.x,tv=p1*s0.y+p0*s1.y;
          float lu=dot(tu,tu),lv=dot(tv,tv);
          if(lu>1e-24&&lv>1e-24){
            bend*=faceDirection;
            float k=min(dot(bend,bend),.9);
            normal=normalize(normal*sqrt(1.-k)+tu*inversesqrt(lu)*bend.x+tv*inversesqrt(lv)*bend.y);
          }
        }
        if(lift!=0.)normal=perturbNormalArb(-vViewPosition,normal,vec2(dFdx(lift),dFdy(lift)),faceDirection);
      `).replace('#include <lights_physical_fragment>',`
        #include <lights_physical_fragment>
        // Pores and loose hairs break up the mirror a smooth edge would be.
        if(kind==0||kind==4)material.specularF90=.28;
      `).replace('#include <lights_physical_pars_fragment>',T.ShaderChunk.lights_physical_pars_fragment
        .replace('vec3 irradiance = dotNL * directLight.color;',`vec3 irradiance = dotNL * directLight.color;
          // Light that enters skin comes out a little way past the shadow
          // line, red the furthest.
          float raw=dot(geometryNormal,directLight.direction);
          // Only light from the side of the viewer: seen against a lamp the
          // edge of a face would glow like wax.
          vec3 soak=bleed*smoothstep(-.6,.2,dot(geometryViewDir,directLight.direction));
          vec3 through=max(vec3(0.),(raw+soak)/((1.+soak)*(1.+soak)))*directLight.color;`)
        .replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',`reflectedLight.directDiffuse += through * diffuseBRDF * ( 1.0 - F );
          if(comb>0.){
            // Two lobes along the hair: a pale one off the surface, one in the
            // colour of the hair that has passed through it.
            vec3 half1=normalize(directLight.direction+geometryViewDir);
            float s=dot(normalize(lie+geometryNormal*(.1-.12*comb)),half1),t=dot(normalize(lie-geometryNormal*.16),half1),lit=saturate(raw*.8+.2);
            reflectedLight.directSpecular+=directLight.color*lit*comb*(vec3(.013)*pow(max(0.,1.-s*s),60.)+material.diffuseColor*.55*pow(max(0.,1.-t*t),18.));
          }`)
      ).replace('#include <bumpmap_pars_fragment>',`
        vec3 perturbNormalArb(vec3 surf_pos,vec3 surf_norm,vec2 dHdxy,float dir){
          vec3 sx=dFdx(surf_pos),sy=dFdy(surf_pos);
          vec3 r1=cross(sy,surf_norm),r2=cross(surf_norm,sx);
          float det=dot(sx,r1)*dir,size=max(abs(det),1e-14);
          vec3 grad=sign(det)*(dHdxy.x*r1+dHdxy.y*r2);
          // Seen edge on, a surface has hardly any size on the screen and every
          // thread would be a cliff: no relief is steeper than sixty degrees.
          float steep=length(grad);
          if(steep>1.7*size)grad*=1.7*size/steep;
          return normalize(size*surf_norm-grad);
        }
      `).replace('#include <opaque_fragment>','outgoingLight=max(outgoingLight,vec3(0.));\n#include <opaque_fragment>').replace('#include <aomap_fragment>',`
        {
          vec3 dark=mix(vec3(ao),pow(vec3(ao),vec3(.72,1.,1.08)),step(.001,bleed.x));
          reflectedLight.indirectDiffuse*=dark;
          reflectedLight.directDiffuse*=mix(vec3(1.),dark,.45);
          reflectedLight.indirectSpecular*=ao*ao;
          if(int(vLayer.x+.5)==5){
            // A wet eye mirrors the sky as one small window, high on one side.
            // The whole landscape in it would hide where a person looks.
            vec3 back=reflect(-normalize(vViewPosition),normal);
            float window=smoothstep(.955,.972,dot(back,normalize(vec3(-.42,.62,.66))))+.25*smoothstep(.972,.982,dot(back,normalize(vec3(.5,-.35,.79))));
            vec3 sky=reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.02));
            reflectedLight.indirectSpecular=reflectedLight.indirectSpecular*.085+sky*window*.68*ao;
            float glint=1.-smoothstep(.12,1.05,length(vSew-vec2(-1.85,1.55)));
            reflectedLight.indirectSpecular+=vec3(.46,.51,.53)*glint*ao;
          }
          reflectedLight.directSpecular*=mix(1.,ao,.8);
        }
      `)
    }
    return mat
  }
  return kept={make}
}
