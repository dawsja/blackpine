import * as T from 'three'
import {bindings,key} from './bindings.js'
import {injuryLevel,injuryMap} from './blood-lens.js'
import {rng} from './land.js'

// Composite the warning with the camera image. Rasterizing the lettering
// on load keeps font and layer setup out of the deployment window.
function flightWarning(){
  const card=document.createElement('canvas')
  card.width=840;card.height=116
  const c=card.getContext('2d'),texture=new T.CanvasTexture(card)
  function paint(){
    c.clearRect(0,0,840,116)
    c.fillStyle='#210d07ee';c.fillRect(0,0,840,116)
    c.fillStyle='#ff955d';c.fillRect(0,110,840,6)
    c.lineWidth=7;c.strokeStyle='#ff995c'
    for(const y of [35,55]){
      c.beginPath();c.moveTo(30,y);c.lineTo(51,y+16);c.lineTo(72,y);c.stroke()
    }
    c.fillStyle='#ffd49c';c.fillRect(102,21,164,69)
    c.textBaseline='middle';c.textAlign='center'
    c.font='bold 38px Arial, sans-serif'
    c.fillStyle='#22170d';c.fillText(key('deploy').toUpperCase(),184,58,150)
    c.fillStyle='#fffaf4'
    c.font='bold 40px Arial, sans-serif';c.fillText('DEPLOY PARACHUTE NOW',552,58,512)
    texture.needsUpdate=true
  }
  paint();bindings.onChange(paint)
  return texture
}

// Grow a fixed plate of ice from the seal. Each shoot forks along the
// sixty-degree axes of ice. Only its exposure changes as the player warms
// up, so the crystals never swim with the camera or sparkle frame to frame.
function rimeMap(aspect){
  const plate=document.createElement('canvas'),rand=rng(17031)
  const h=plate.height=640,w=plate.width=Math.round(h*aspect)
  const pen=plate.getContext('2d')
  pen.strokeStyle='#fff'
  function shoot(x,y,a,len,order){
    const dx=Math.cos(a)*len,dy=Math.sin(a)*len
    pen.moveTo(x,y);pen.lineTo(x+dx,y+dy)
    if(!order)return
    for(let u=.07+rand()*.09;u<.94;u+=.085+rand()*.09){
      for(let sign=-1;sign<=1;sign+=2){
        if(rand()<.24)continue
        shoot(x+dx*u,y+dy*u,a+sign*(1.02+rand()*.06),len*(.12+.34*rand())*(1-u*.86),order-1)
      }
    }
  }
  for(let i=0;i<240;i++){
    const side=i%4,along=rand(),a=side*Math.PI/2+(rand()-.5)*1.48
    const x=side%2?w*along:side===0?0:w,y=side%2?side===1?0:h:h*along
    pen.beginPath()
    shoot(x,y,a,(.04+.3*rand()**2)*Math.min(w,h),2)
    pen.lineWidth=.47+.82*rand();pen.globalAlpha=.28+.72*rand();pen.stroke()
  }
  return new T.CanvasTexture(plate)
}

// The wide-angle lens bends the picture. The same curve in both directions, for
// anything that has to find a point of the picture under the mouse. Points
// run from -1 to 1, measured from the middle.
export const curveOf=(state,fx)=>fx?1-.73*(state?.aim||0):0
export function bend(x,y,k){
  const f=1+(x*x+y*y-1.96)*.043*k
  return [x*f,y*f]
}
export function unbend(x,y,k){
  let u=x,v=y
  for(let i=0;i<9;i++){const f=1+(u*u+v*v-1.96)*.043*k;u=x/f;v=y/f}
  return [u,v]
}

const vertexShader='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
const fullTriangle=(()=>{
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  g.setAttribute('uv',new T.Float32BufferAttribute([0,0,2,0,0,2],2))
  return g
})()
function freezePass(scene,camera,quad){
  quad.frustumCulled=false;quad.matrixAutoUpdate=false;quad.updateMatrix();quad.updateMatrixWorld(true)
  camera.matrixAutoUpdate=false;camera.updateMatrix();camera.updateMatrixWorld(true)
  scene.matrixWorldAutoUpdate=false
}
const small=type=>{
  const t=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false,stencilBuffer:false});t.texture.generateMipmaps=false
  return t
}
const tent=`
  vec3 tent(sampler2D m,vec2 p,vec2 px){
    vec3 c=texture2D(m,p+vec2(-2.*px.x,0.)).rgb+texture2D(m,p+vec2(2.*px.x,0.)).rgb+texture2D(m,p+vec2(0.,2.*px.y)).rgb+texture2D(m,p+vec2(0.,-2.*px.y)).rgb;
    c+=2.*(texture2D(m,p-px).rgb+texture2D(m,p+px).rgb+texture2D(m,p+vec2(px.x,-px.y)).rgb+texture2D(m,p+vec2(-px.x,px.y)).rgb);
    return c/12.;}`
// Eyes on something at arm's length: the rest of the picture goes soft and a
// little darker. Smaller and smaller copies are spread back up over each
// other, and each one fades in after the last, so the blur grows evenly
// from nothing instead of fading a blurred picture over a sharp one.
function makeSoft(renderer,type){
  const levels=Array.from({length:4},()=>small(type))
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const make=(body,extra={})=>new T.ShaderMaterial({depthTest:false,depthWrite:false,vertexShader,
    uniforms:{map:{value:null},px:{value:new T.Vector2()},mixed:{value:1},dim:{value:1}},
    fragmentShader:'varying vec2 vUv;uniform sampler2D map;uniform vec2 px;uniform float mixed,dim;'+tent+body,...extra})
  const down=make(`void main(){
    vec3 c=min(texture2D(map,vUv).rgb,vec3(24.))*4.;
    c+=min(texture2D(map,vUv-px).rgb,vec3(24.))+min(texture2D(map,vUv+px).rgb,vec3(24.))+min(texture2D(map,vUv+vec2(px.x,-px.y)).rgb,vec3(24.))+min(texture2D(map,vUv+vec2(-px.x,px.y)).rgb,vec3(24.));
    gl_FragColor=vec4(c*.125,1.);}`)
  const over=make('void main(){gl_FragColor=vec4(tent(map,vUv,px)*dim,mixed);}',{transparent:true,blending:T.CustomBlending,
    blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor})
  const quad=new T.Mesh(fullTriangle,down);scene.add(quad);freezePass(scene,camera,quad)
  function pass(mat,from,to,mixed=1,dim=1){
    quad.material=mat;mat.uniforms.map.value=from.texture
    mat.uniforms.px.value.set(.5/from.width,.5/from.height).multiplyScalar(mat===down?2:1)
    mat.uniforms.mixed.value=mixed;mat.uniforms.dim.value=dim
    renderer.setRenderTarget(to);renderer.render(scene,camera)
  }
  return {
    resize(w,h){levels.forEach((t,i)=>t.setSize(Math.max(1,w>>i+1),Math.max(1,h>>i+1)))},
    blur(target,amount){
      const n=levels.length,share=i=>Math.min(1,Math.max(0,amount*n-i))
      const deep=Math.min(n,Math.ceil(amount*n))
      for(let i=0;i<deep;i++)pass(down,i?levels[i-1]:target,levels[i])
      for(let i=deep-1;i>0;i--)pass(over,levels[i],levels[i-1],share(i))
      pass(over,levels[0],target,share(0),1-.3*amount)
    }
  }
}

// Light spilling out of the brightest parts of the image, gathered over ever
// smaller copies and spread back up. The whole chain costs less than one
// extra full screen pass.
function makeGlow(renderer,type){
  const levels=Array.from({length:5},()=>small(type))
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const make=(body,extra={})=>new T.ShaderMaterial({depthTest:false,depthWrite:false,vertexShader,
    uniforms:{map:{value:null},px:{value:new T.Vector2()}},fragmentShader:'varying vec2 vUv;uniform sampler2D map;uniform vec2 px;'+body,...extra})
  const bright=make(`
    vec3 pick(vec2 o){
      vec3 c=min(texture2D(map,vUv+o*px).rgb,vec3(14.));
      float l=max(c.r,max(c.g,c.b)),k=clamp(l-.72,0.,.7);
      return c*max(l-1.07,k*k*.72)/max(l,.001)/(1.+l*.16);
    }
    void main(){gl_FragColor=vec4((pick(vec2(-1.))+pick(vec2(1.,-1.))+pick(vec2(-1.,1.))+pick(vec2(1.)))*.25,1.);}`)
  const down=make(`void main(){
    vec3 c=texture2D(map,vUv).rgb*4.;
    c+=texture2D(map,vUv-px).rgb+texture2D(map,vUv+px).rgb+texture2D(map,vUv+vec2(px.x,-px.y)).rgb+texture2D(map,vUv+vec2(-px.x,px.y)).rgb;
    gl_FragColor=vec4(c*.125,1.);}`)
  const up=make(tent+'void main(){gl_FragColor=vec4(tent(map,vUv,px),1.);}',{blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor})
  const quad=new T.Mesh(fullTriangle,bright);scene.add(quad);freezePass(scene,camera,quad)
  function pass(mat,from,to){
    quad.material=mat;mat.uniforms.map.value=from.texture
    mat.uniforms.px.value.set(.5/from.width,.5/from.height).multiplyScalar(mat===bright?2:1)
    renderer.setRenderTarget(to);renderer.render(scene,camera)
  }
  return {
    texture:levels[0].texture,
    resize(w,h){levels.forEach((t,i)=>t.setSize(Math.max(1,w>>i+2),Math.max(1,h>>i+2)))},
    gather(source){
      pass(bright,source,levels[0])
      for(let i=1;i<levels.length;i++)pass(down,levels[i-1],levels[i])
      for(let i=levels.length-1;i>0;i--)pass(up,levels[i],levels[i-1])
    }
  }
}

// Keep the world and first-person rig in linear light until the sensor pass.
export function makeLens(renderer){
  const target=new T.WebGLRenderTarget(1,1,{
    type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
    stencilBuffer:false,resolveDepthBuffer:false,resolveStencilBuffer:false,storeMultisampledDepthBuffer:false
  })
  // In thermal mode the normal world draw is also the detector's depth
  // pass. Both attachments see exactly the same pixels, down to windblown
  // alpha-tested needles. The optical target never needs a depth resolve.
  const depth=new T.DepthTexture(1,1)
  const thermalFrame=new T.WebGLRenderTarget(1,1,{type:target.texture.type,depthTexture:depth})
  const thermalTarget=new T.WebGLRenderTarget(1,1,{depthTexture:depth,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const glow=makeGlow(renderer,target.texture.type),soft=makeSoft(renderer,target.texture.type)
  renderer.toneMapping=T.ACESFilmicToneMapping
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const mat=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,
    uniforms:{adapt:{value:1},warning:{value:0},alertMap:{value:flightWarning()},frame:{value:target.texture},px:{value:new T.Vector2(1,1)},time:{value:0},lens:{value:1},impact:{value:0},glare:{value:0},glow:{value:glow.texture},bloom:{value:0},under:{value:0},wet:{value:0},
      bloodMap:{value:null},injury:{value:0},exposed:{value:0},
      rimeMap:{value:null},frost:{value:0},fatigue:{value:0},rainDamp:{value:0},optics:{value:0},mil:{value:1},
      thermalMap:{value:thermalTarget.texture},rangeMap:{value:depth},thermal:{value:0}},
    vertexShader:`
      varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      varying vec2 vUv;
      uniform sampler2D frame,alertMap,glow,bloodMap;
      uniform sampler2D rimeMap;
      uniform float frost,fatigue,rainDamp,optics,mil;
      uniform float injury,exposed;
      uniform float warning,adapt,bloom,under,wet;
      uniform vec2 px;
      uniform float time,lens,impact,glare;
      float grain(vec2 p){return fract(52.982*.999*fract(dot(p,vec2(.06711056,.00583715))+fract(time*11.)));}
      float hash(vec2 p){p=fract(p*vec2(.1031,.1137));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*37.);}
      // Beads left on the glass after coming up. The larger ones run down.
      vec2 beads(vec2 p,float size,float run,float amount){
        p*=size;
        float col=floor(p.x),speed=run*(.25+hash(vec2(col,3.))*1.5);
        p.y+=time*speed+hash(vec2(col,7.))*9.;
        vec2 id=floor(p),f=fract(p)-.5;
        float r=hash(id);
        f-=(vec2(hash(id+4.7),hash(id+9.1))-.5)*.5;
        f.y*=.72;
        float size2=.09+.23*r,alive=smoothstep(r*.8,r*.8+.16,amount);
        float d=length(f)/size2;
        return d<1.?f/size2*(1.-d*d)*alive:vec2(0.);
      }
      float L(vec3 c){return dot(c,vec3(.28,.58,.14));}
      // Distance to an etched hairline, graduated in angular units. Give
      // every fifth division a longer cut and the intermediate ones a dot.
      float stadia(vec2 p,float pitch,float span){
        float n=floor(p.x/pitch+.5),dx=abs(p.x-n*pitch);
        float line=max(p.y-.42,max(pitch*.65-p.x,p.x-span));
        float major=1.-step(.5,mod(n,5.));
        float mark=min(length(vec2(dx,p.y))-1.36,max(dx-.54,p.y-5.2)+(1.-major)*8.);
        return min(line,max(mark,max(.5-n,n*pitch-span)));
      }
      #ifdef THERMAL
      uniform sampler2D thermalMap,rangeMap;
      uniform float thermal;
      // Display-referred ironbow stops. Reserve the entire upper half of
      // the scale for measured heat, even when looking straight at the sun.
      vec3 ironbow(float h){
        vec3 c=mix(vec3(6,9,34),vec3(19,22,74),clamp(h/.22,0.,1.));
        c=mix(c,vec3(58,29,110),clamp((h-.22)/.23,0.,1.));
        c=mix(c,vec3(168,36,90),clamp((h-.45)/.2,0.,1.));
        c=mix(c,vec3(238,108,28),clamp((h-.65)/.17,0.,1.));
        c=mix(c,vec3(255,216,74),clamp((h-.82)/.12,0.,1.));
        return mix(c,vec3(255,254,245),clamp((h-.94)/.06,0.,1.))/255.;
      }
      vec3 detector(vec3 scene,vec2 uv,vec2 p,float radius,float hair){
        // Read the same refracted ray as the glass. The four outer samples
        // use a lower mip so a tiny hot object still produces a soft fringe.
        vec2 hot=textureLod(thermalMap,uv,0.).rg;
        vec2 offset=vec2(2.4)/vec2(textureSize(thermalMap,0));
        float glow=(textureLod(thermalMap,uv+offset,1.8).g+textureLod(thermalMap,uv-offset,1.8).g
                   +textureLod(thermalMap,uv+vec2(offset.x,-offset.y),1.8).g
                   +textureLod(thermalMap,uv+vec2(-offset.x,offset.y),1.8).g)*.2+.2*hot.g;
        float sky=step(.999999,texture2D(rangeMap,uv).r);
        float light=clamp(L(scene),0.,1.);
        float ice=smoothstep(.53,.94,light);
        float water=smoothstep(.035,.18,min(scene.g,scene.b)-scene.r);
        float cold=mix(.032+.45*sqrt(light),.035,max(ice,.85*water));
        cold=mix(cold,.32+.09*light,sky);
        float cover=smoothstep(.04,.65,hot.r);
        float h=clamp(mix(cold,.045,cover)+hot.r+.064*hot.g+.22*glow*(1.-cover),0.,1.);
        vec3 slate=mix(vec3(7,11,40),vec3(18,28,77),smoothstep(.03,.21,cold));
        slate=mix(slate,vec3(31,57,107),smoothstep(.21,.36,cold));
        slate=mix(slate,vec3(44,88,124),smoothstep(.36,.41,cold));
        vec3 c=mix(ironbow(h),slate/255.,.74*(1.-smoothstep(.0,.32,hot.r+glow*.43)));
        c+=vec3(.35,.104,.028)*glow*(1.-cover);
        float noise=hash(floor(gl_FragCoord.xy*.5)+floor(time*31.))-.5;
        c+=noise*.027+.005*sin(gl_FragCoord.y*3.14159);
        // Short shutter calibration pulse, then a stable, illuminated graticule.
        c+=.11*(1.-smoothstep(.0,.33,abs(thermal-.42)));
        vec2 a=abs(p);
        vec2 corner=vec2(1.075,.57)*radius-a;
        float bracket=max(min(abs(corner.x),abs(corner.y))-.65,
                          max(-min(corner.x,corner.y)-.65,max(corner.x,corner.y)-.084*radius));
        float line=min(hair,bracket);
        vec3 ink=mix(vec3(.49,.96,1.),vec3(1.,.81,.32),1.-smoothstep(3.,6.,length(p)));
        c=mix(c,vec3(.014,.049,.093),.58*(1.-smoothstep(.3,1.9,line)));
        c+=ink*.11*(1.-smoothstep(.4,3.1,line));
        c=mix(c,ink,.95*(1.-smoothstep(-.59,.59,line)));
        float bar=max(2.,radius*.009),x=p.x-1.34*radius;
        float y=p.y/(.77*radius)+.5;
        float box=max(abs(x)-bar,(abs(y-.5)-.5)*.77*radius);
        c=mix(c,vec3(.012,.022,.06),.88*(1.-smoothstep(1.,2.,box)));
        c=mix(c,ironbow(clamp(y,0.,1.)),1.-smoothstep(-.6,.6,box));
        float tick=abs(y*10.-floor(y*10.+.5))*.077*radius;
        float marks=max(max(abs(x+bar*2.55)-bar,abs(y-.5)*radius-.5*radius),tick-.52);
        return mix(c,vec3(.68,.91,.99),.93*(1.-smoothstep(-.64,.64,marks)));
      }
      #endif
      vec3 binoculars(vec3 scene,vec2 uv){
        // Two overlapping circular fields, measured in pixels to keep
        // both objectives round even on portrait and ultrawide displays.
        vec2 p=(vUv-.5)/px;
        float radius=min(.46/px.y,.30/px.x);
        vec2 q=vec2(abs(p.x)/radius-.54,p.y/radius);
        float r=length(q),edge=(1.-r)*radius;
        vec3 housing=vec3(.009,.012,.011);
        if(edge< -3.)return housing;
        vec3 glass=scene*vec3(.986,1.,.995)*(1.-.33*smoothstep(.76,1.,r));
        // A grazing sky reflection in the coating and a narrow retaining lip.
        float arc=length(q+vec2(.12,-.18));
        glass+=vec3(.052,.083,.094)*smoothstep(.44,.94,q.y)*(1.-smoothstep(.01,.19,abs(arc-.73)));
        glass+=vec3(.049,.054,.05)*(1.-smoothstep(.4,1.8,abs(edge-2.7)));
        float pitch=mil*(mil>=6.?1.:mil>=1.2?5.:mil>=.6?10.:20.);
        vec2 a=abs(p);
        float hair=min(stadia(a,pitch,radius*.52),stadia(a.yx,pitch,radius*.33));
        hair=min(hair,max(min(a.x,a.y)-.5,max(a.x,a.y)-3.));
        glass=mix(glass,vec3(.045,.052,.043),.86*(1.-smoothstep(-.56,.56,hair)));
        #ifdef THERMAL
          if(thermal>.001)glass=mix(glass,detector(scene,uv,p,radius,hair),smoothstep(0.,1.,thermal));
        #endif
        return mix(housing,glass,smoothstep(-1.1,1.1,edge));
      }
      void main(){
        vec2 c=2.*vUv-1.;
        float r2=dot(c,c);
        vec2 uv=.5+.5*c*(1.+(r2-1.96)*.043*lens);
        float film=0.,rime=0.,glintRain=0.;
        if(under+wet+rainDamp>.001){
          vec2 q=vec2(vUv.x*px.y/px.x,vUv.y);
          uv+=under*.0034*vec2(sin(q.y*11.+time*2.1)+.5*sin(q.y*23.-time*3.),cos(q.x*9.-time*1.7));
          if(wet>.001){
            vec2 bend=beads(q,7.,.55,wet)+.62*beads(q+3.1,15.,.16,wet)+.35*beads(q+8.3,31.,0.,wet);
            // A sheet of water slides off first.
            float sheet=smoothstep(.62,1.,wet);
            bend+=sheet*.3*vec2(sin(q.x*17.+3.*sin(q.y*4.+time*3.)),sin(q.y*6.+time*9.+q.x*5.));
            uv-=bend*.034;film=min(1.,length(bend)*1.4);
          }
          if(rainDamp>.001){
            // Fine rain has its own onset. It never triggers the heavy
            // sheet that drains off the glass after a swim.
            float damp=rainDamp*exposed*(1.-wet);
            vec2 drops=beads(q+1.3,19.,.22,damp*.52)+.52*beads(q-2.9,37.,.045,damp*.67);
            uv-=drops*vec2(px.x/px.y,1.)*.014;
            film=max(film,length(drops)*.83);
            glintRain=max(0.,dot(drops,vec2(-.45,.89)));
          }
          uv=clamp(uv,vec2(.001),vec2(.999));
        }
        if(frost>0.&&exposed>0.&&r2>.56){
          float lod=max(0.,log2(640.*px.y));
          float ice=textureLod(rimeMap,vUv,lod).a;
          float haze=textureLod(rimeMap,vUv,4.3).a;
          float front=1.86-1.14*frost;
          float cover=smoothstep(front-.12,front+.24,r2+haze*.52+ice*.12)*frost*exposed;
          vec2 facets=vec2(textureLod(rimeMap,vUv+vec2(px.x,0.),lod).a,
                           textureLod(rimeMap,vUv+vec2(0.,px.y),lod).a)-ice;
          uv+=facets*vec2(px.x/px.y,1.)*.006*cover;
          rime=cover*min(1.,.16+haze*.71+ice*.86);
        }
        float blood=0.;
        vec2 ridge=vec2(0.);
        if(injury>0.&&exposed>0.&&r2>.21){
          vec4 drop=textureLod(bloodMap,vec2(vUv.x,1.-vUv.y),.64);
          float onset=drop.g/max(drop.r,.001);
          blood=drop.r*smoothstep(onset-.012,onset+.078,injury)*smoothstep(.21,.49,r2)*exposed;
          ridge=(drop.ba-vec2(128./255.))*vec2(2.,-2.);
          uv-=ridge*vec2(px.x/px.y,1.)*.024*blood;
        }
        vec3 raw=texture2D(frame,uv).rgb;
        vec3 a=texture2D(frame,uv+px*vec2(-.55,-.55)).rgb;
        vec3 b=texture2D(frame,uv+px*vec2(.55,-.55)).rgb;
        vec3 d=texture2D(frame,uv+px*vec2(-.55,.55)).rgb;
        vec3 e=texture2D(frame,uv+px*vec2(.55,.55)).rgb;
        vec3 halo=(a+b+d+e)*.25;
        vec2 slope=vec2(L(a+d-b-e),L(a+b-d-e));
        float delta2=dot(slope,slope);
        if(delta2>.005625){
          float delta=sqrt(delta2);
          vec2 along=vec2(-slope.y,slope.x)/delta*px*.78;
          vec3 filtered=(texture2D(frame,uv+along).rgb+texture2D(frame,uv-along).rgb)*.5;
          raw=mix(raw,filtered,smoothstep(.075,.48,delta)*.58);
        }
        raw=max(vec3(0.),raw+(raw-halo)*.23);
        if(fatigue>0.&&exposed>0.){
          float lid=fatigue*exposed*smoothstep(.36,1.12,abs(c.y+.054)+.25*c.x*c.x);
          vec2 spread=px*vec2(.68,1.85);
          vec3 soft=(texture2D(frame,uv+spread).rgb+texture2D(frame,uv-spread).rgb)*.5;
          raw=mix(raw,soft,.36*lid)*(1.-.49*lid);
        }
        float ca=r2*.56*lens+impact*1.45;
        if(ca>.03){
          vec2 shift=c*px*ca;
          raw.r=mix(raw.r,texture2D(frame,uv+shift).r,.56);
          raw.b=mix(raw.b,texture2D(frame,uv-shift).b,.56);
        }
        raw=mix(raw,halo*1.05,film*.5);
        raw*=mix(vec3(1.),vec3(.56,.9,.94),under);
        if(bloom>0.)raw+=texture2D(glow,uv).rgb*bloom;
        raw+=glare*(vec3(.12,.088,.047)+vec3(.12)*halo);
        raw*=1.-smoothstep(.21,2.31,r2)*(.36*lens+.13);
        gl_FragColor=vec4(raw*adapt,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 srgb=gl_FragColor.rgb;
        float light=L(srgb);
        srgb=mix(vec3(light),srgb,.82);
        srgb=srgb*vec3(1.028,1.022,1.)-vec3(.016,.008,-.007);
        srgb+=glintRain*glintRain*(.18+.48*light);
        if(rime>0.){
          vec3 ice=mix(vec3(light),vec3(.77,.89,.97),.23+.47*light);
          srgb=mix(srgb,ice,rime*.81);
        }
        if(blood>.001){
          // Thin edges transmit red light. Thicker beads absorb the scene,
          // with a soft sky reflection on the wet upper rim.
          vec3 through=exp2(-vec3(2.8,10.8,11.7)*blood);
          vec3 red=mix(vec3(.39,.012,.009),vec3(.16,.005,.004),blood)*(.36+.84*light);
          float glint=max(0.,dot(ridge,vec2(-.38,.92)));
          srgb=srgb*through+red*(1.-through);
          srgb+=vec3(1.,.8,.69)*glint*glint*smoothstep(.04,.37,blood)*(.069+.27*light);
        }
        srgb+=(grain(gl_FragCoord.xy)-.5)*(.009+.007*lens);
        if(optics>.5)srgb=binoculars(srgb,uv);
        if(warning>.5){
          float scale=min(.9/px.x/420.,clamp(.00061/px.y,.83,1.45));
          vec2 mark=(vUv-vec2(.5,.229))/(px*vec2(420.,58.)*scale)+.5;
          if(min(mark.x,mark.y)>=0.&&max(mark.x,mark.y)<=1.){
            vec4 card=texture2D(alertMap,mark);
            srgb=mix(srgb,card.rgb,card.a);
          }
        }
        gl_FragColor=vec4(srgb,1.);
      }
    `
  })
  const quad=new T.Mesh(fullTriangle,mat);scene.add(quad);freezePass(scene,camera,quad)
  // Keep the original program free of extra texture reads and branches.
  const detector=new T.ShaderMaterial({defines:{THERMAL:1},uniforms:mat.uniforms,
    vertexShader:mat.vertexShader,fragmentShader:mat.fragmentShader,depthTest:false,depthWrite:false})
  function prepareThermal(){
    renderer.initRenderTarget(thermalFrame)
    renderer.initRenderTarget(thermalTarget)
    renderer.setRenderTarget(null)
    quad.material=detector
    try{return renderer.compileAsync?renderer.compileAsync(scene,camera):renderer.compile(scene,camera)}
    finally{quad.material=mat}
  }
  let shine=true,wet=0,last=0,near=0,loss=0
  function resize(w,h,q){
    const samples=q==='fast'?0:q==='ultra'?4:2
    if(target.samples!==samples){
      target.dispose()
      target.samples=samples
    }
    shine=q!=='fast'
    if(shine)glow.resize(w,h)
    soft.resize(w,h)
    target.setSize(w,h);mat.uniforms.px.value.set(1/w,1/h)
    thermalFrame.setSize(Math.max(1,w>>1),Math.max(1,h>>1))
    thermalTarget.setSize(thermalFrame.width,thermalFrame.height)
    const glass=mat.uniforms.bloodMap,aspect=Math.min(2.5,Math.max(.55,w/h))
    if(!glass.value||Math.abs(glass.value.image.width/glass.value.image.height-aspect)>.05){
      glass.value?.dispose()
      glass.value=injuryMap(aspect)
      mat.uniforms.rimeMap.value?.dispose()
      mat.uniforms.rimeMap.value=null
    }
  }
  // Call between the world and whatever is held up in front of it. It works on
  // what has been drawn so far, for this frame only, and leaves lens.target bound.
  function defocus(amount){
    near=Math.min(1,Math.max(0,amount||0))
    if(near<.002)near=0
    if(near)soft.blur(target,near)
    renderer.setRenderTarget(target)
  }
  function show(state,glare,fx,thermal=0){
    const source=thermal?thermalFrame:target
    quad.material=thermal?detector:mat
    mat.uniforms.thermal.value=thermal
    mat.uniforms.frame.value=source.texture
    if(shine)glow.gather(source)
    renderer.setRenderTarget(null)
    const passed=state.time-last;last=state.time
    wet=state.under>.25?1:Math.max(0,wet-(passed>0&&passed<1?passed*(wet>.7?.9:.24):passed?1:0))
    mat.uniforms.under.value=state.under??0
    mat.uniforms.wet.value=fx&&!(state.under>.25)?wet:0
    const next=injuryLevel(state)
    // New drops appear on impact and fade gradually after treatment.
    // A new flight or spectator camera always starts clean.
    loss=next>=loss||passed<0||state.phase!=='ground'&&state.phase!=='drive'?next:Math.max(next,loss-passed*1.9)
    mat.uniforms.injury.value=loss
    mat.uniforms.exposed.value=1-Math.max(state.mapProgress??0,state.packProgress??0,state.desk??0)
    const u=mat.uniforms,survival=state.survival
    u.frost.value=T.MathUtils.clamp(((survival?.cold??0)-.38)/.62,0,1)
    u.fatigue.value=T.MathUtils.clamp(((survival?.fatigue??0)-.68)/.32,0,1)
    if(u.frost.value>0&&!u.rimeMap.value){
      u.rimeMap.value=rimeMap(T.MathUtils.clamp(target.width/target.height,.55,2.5))
    }
    const rain=fx&&survival?.wetness>0&&state.weather?.rain>0&&!(state.under>.25)
      &&!state.vehicle&&state.phase!=='cabin'&&state.phase!=='drive'&&!state.indoors&&!state.home?.()
    u.rainDamp.value=rain?Math.min(1,survival.wetness):0
    const clear=u.exposed.value===1&&!state.mapOpen&&!state.packOpen&&!state.laptopOpen
    u.optics.value=state.binocularsActive&&clear?1:0
    if(u.optics.value){
      // Project one milliradian at the centre of the current field of view.
      const focal=.5*target.height/Math.tan((state.fov??69)*Math.PI/360)
      u.mil.value=.001*focal/(1-.08428*curveOf(state,fx))
    }
    mat.uniforms.bloom.value=shine?.2:0
    mat.uniforms.adapt.value=1+(1-(state.weather?.day??1))**3*(1.19+.17*(state.weather?.cloud??0))*(1-Math.max(state.mapProgress??0,state.packProgress??0,near))
    near=0
    mat.uniforms.warning.value=state.warning?1:0
    mat.uniforms.time.value=state.time;mat.uniforms.glare.value=glare
    mat.uniforms.lens.value=curveOf(state,fx)
    mat.uniforms.impact.value=Math.max(0,.28-state.landAge)*3
    renderer.render(scene,camera)
  }
  return {resize,show,target,defocus,thermalFrame,thermalTarget,prepareThermal}
}
