import * as T from 'three'

// Every short-lived fleck in the world is one instanced draw. Motion is solved
// in the vertex shader from its launch values, so a splash costs one upload
// when it starts and nothing on the CPU while it flies.
const capacity=1536
export const kinds={drop:0,spray:1,dust:2,smoke:2.3,chip:3,splinter:3.25,spark:4,blood:5,mist:6,spatter:7}

const vertexShader=`
  attribute vec4 launch,motion,look,trait;
  uniform float clock;
  varying vec2 q;
  varying vec4 tint;
  varying vec3 kind;
  void main(){
    float age=clock-launch.w,life=motion.w,u=age/max(.001,life);
    if(u<0.||u>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
    float drag=trait.y,type=trait.x;
    float reach=drag>.01?(1.-exp(-drag*age))/drag:age;
    vec3 velocity=motion.xyz*exp(-drag*age);
    velocity.y-=trait.z*age;
    vec3 p=launch.xyz+motion.xyz*reach-vec3(0.,.5*trait.z*age*age,0.);
    bool landed=type==7.,mist=type==6.;
    vec4 eye=viewMatrix*vec4(landed?launch.xyz:p,1.);
    float size=look.w;
    bool soft=type>.5&&type<2.5;
    if(soft)size*=.45+1.35*sqrt(u);
    if(mist)size*=.33+1.44*sqrt(u);
    if(type==5.)size=max(size,min(.028,-eye.z*.00167));
    vec2 corner=position.xy;
    q=corner*2.;
    if(landed){
      // A falling bead flattens and spreads along its impact direction.
      // motion.xz are ground slopes, motion.y the bearing and trait.y
      // the ratio between the long and short axes of the stain.
      vec2 plane=corner*size*(.37+.57*smoothstep(0.,.045,age)+.06*smoothstep(.045,.38,age));
      plane.x*=trait.y;
      float c=cos(motion.y),s=sin(motion.y);
      plane=mat2(c,s,-s,c)*plane;
      eye.xyz+=mat3(viewMatrix)*vec3(plane.x,dot(plane,motion.xz),plane.y);
    }else if(soft||type==3.||type==3.25){
      if(type==3.25)corner.y*=.19+.21*trait.w;
      float a=trait.w*6.283+age*(soft?.9:17.)*(trait.w-.5);
      corner=mat2(cos(a),sin(a),-sin(a),cos(a))*corner;
      eye.xy+=corner*size;
    }else{
      // Drops and sparks stretch along their path across the view.
      vec3 across=mat3(viewMatrix)*velocity;
      vec2 path=across.xy-across.z*eye.xy/min(-.05,eye.z);
      float speed=length(path);
      vec2 along=speed>.001?path/speed:vec2(0.,1.);
      float streak=size+min(type==4.?.34:.11,speed*(type==4.?.021:.013));
      if(type==5.)streak=size+min(.069,speed*.0068);
      if(mist){
        streak=size*(1.5+.54*trait.w);
        size*=.64+.4*u;
      }
      eye.xy+=along*corner.y*streak+vec2(-along.y,along.x)*corner.x*size;
    }
    float fade=soft?smoothstep(0.,.07,u)*(1.-u)*(1.-u):1.-smoothstep(.72,1.,u);
    if(mist)fade=1.-smoothstep(.04,1.,u);
    if(type==5.)fade=1.;
    // Do not wash the whole view when one drifts across the near plane.
    fade*=smoothstep(.12,.5,-eye.z);
    tint=vec4(look.rgb,fade);
    kind=vec3(type,trait.w,u);
    gl_Position=projectionMatrix*eye;
  }
`
const fragmentShader=`
  varying vec2 q;
  varying vec4 tint;
  varying vec3 kind;
  uniform sampler2D foamMap;
  uniform vec3 bounce,beam;
  void main(){
    float r=length(q),a;
    vec3 c=tint.rgb;
    vec3 light=bounce*.82+beam*.36;
    float glow=0.;
    if(kind.x<.5){
      a=(1.-smoothstep(.45,1.,r))*.72;
      c=c*light*(.62+.5*smoothstep(-.2,.8,q.y))+beam*pow(max(0.,1.-length(q-vec2(.2,.35))*2.1),3.)*.8;
    }else if(kind.x<2.5){
      vec4 n=texture2D(foamMap,q*.075+vec2(kind.y*7.3,kind.y*3.1));
      float body=1.-smoothstep(.1,1.,r+(n.b-.5)*.7);
      if(kind.x<1.5)a=body*smoothstep(.34+kind.z*.42,1.02,n.g*.75+n.r*.42+body*.3);
      else a=body*(.34+.5*n.b)*(kind.x>2.1?.34:1.);
      c*=light;
    }else if(kind.x<3.5){
      float edge=.62+.24*sin(atan(q.y,q.x)*3.+kind.y*19.)+.1*sin(atan(q.y,q.x)*5.+kind.y*41.);
      a=1.-smoothstep(edge-.1,edge,r);
      c*=light*(.7+.4*step(0.,q.x+q.y));
    }else if(kind.x<4.5){
      a=exp(-r*r*4.2);glow=1.;
      c*=mix(vec3(1.),vec3(1.,.42,.14),kind.z);
    }else if(kind.x<5.5){
      // A dense leading bead and a thinner tail along its projected path.
      float edge=length(vec2(q.x*(1.-.43*q.y),q.y));
      a=1.-smoothstep(.49,1.,edge);
      float shine=max(0.,1.-length(q-vec2(-.24,.34))*2.5);
      c=c*light*(.79+.32*q.y)+beam*shine*shine*.14;
    }else{
      vec2 at=vec2(kind.y*7.3,kind.y*3.1);
      vec4 n=texture2D(foamMap,at+q*.082);
      float fine=texture2D(foamMap,at+q*.31).g;
      if(kind.x<6.5){
        float plume=1.-smoothstep(.02,1.,r+.78*(n.b-.5)+.31*(fine-.5));
        a=plume*(.18+.61*n.r+.44*fine)*.57;
        c*=light;
      }else{
        float rim=length(vec2(q.x,q.y*(1.+.38*q.x)))+.29*(n.g-.54)+.18*(fine-.5);
        float bead=1.-smoothstep(.43,.61,rim);
        float specks=smoothstep(.6,.86,fine+.13*q.x)*(1.-smoothstep(.71,.99,r));
        a=min(.96,bead*.96+specks*.72);
        float sheen=smoothstep(.27,.45,rim)*(1.-smoothstep(.45,.54,rim))*max(0.,q.y);
        c=c*light*(.84+.32*n.b-.36*bead)+beam*sheen*.047*(1.-kind.z);
      }
    }
    a*=tint.a;
    if(a<.004)discard;
    // Premultiplied, so sparks can add light in the same draw as the dust.
    gl_FragColor=vec4(c*a,a*(1.-glow));
  }
`

export function createParticles(scene,maps){
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3))
  geometry.setIndex([0,1,2,0,2,3])
  const attributes=['launch','motion','look','trait'].map(name=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name,a);return a
  })
  const [launch,motion,look,trait]=attributes.map(a=>a.array)
  geometry.instanceCount=0
  const clock={value:0}
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:{clock,foamMap:maps.water.uniforms.foamMap,bounce:maps.air.bounce,beam:maps.air.beam},
    vertexShader,fragmentShader,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor
  }))
  mesh.name='Spray, dust and sparks'
  mesh.frustumCulled=false;mesh.renderOrder=30;mesh.matrixAutoUpdate=false
  mesh.updateMatrix();mesh.updateMatrixWorld(true);mesh.updateMatrixWorld=()=>{}
  mesh.raycast=()=>{}
  scene.add(mesh)
  let next=0,used=0,until=-1,first=capacity,last=-1
  function emit(kind,x,y,z,vx,vy,vz,life,size,color,drag=0,gravity=9.8,gain=1,delay=0){
    const i=next,k=i*4
    next=(next+1)%capacity;used=Math.max(used,i+1)
    launch[k]=x;launch[k+1]=y;launch[k+2]=z;launch[k+3]=clock.value+delay
    motion[k]=vx;motion[k+1]=vy;motion[k+2]=vz;motion[k+3]=life
    look[k]=color.r*gain;look[k+1]=color.g*gain;look[k+2]=color.b*gain;look[k+3]=size
    trait[k]=kind;trait[k+1]=drag;trait[k+2]=gravity;trait[k+3]=Math.random()
    if(i<first)first=i
    if(i>last)last=i
    until=Math.max(until,clock.value+delay+life)
  }
  function update(time){
    if(time<clock.value-.5)reset()
    clock.value=time
    const alive=time<until
    mesh.visible=alive
    if(!alive){
      if(used){next=0;used=0;geometry.instanceCount=0;first=capacity;last=-1}
      return
    }
    if(last<0)return
    for(const a of attributes){
      a.clearUpdateRanges();a.addUpdateRange(first*4,(last-first+1)*4);a.needsUpdate=true
    }
    geometry.instanceCount=used
    first=capacity;last=-1
  }
  function reset(){
    for(let i=0;i<capacity;i++){launch[i*4+3]=-1e4;motion[i*4+3]=0}
    next=0;used=0;until=-1;first=0;last=capacity-1;geometry.instanceCount=0;mesh.visible=false
  }
  return {emit,update,reset,mesh}
}

const water=new T.Color(0xdcebee),r=Math.random
// A crown of drops with a torn sheet of white water inside it.
export function splash(particles,x,y,z,power,vx=0,vz=0){
  const drops=Math.round(5+22*power),sheets=Math.round(2+7*power),spread=.1+.32*power
  for(let i=0;i<drops;i++){
    const a=r()*6.283,out=(.5+r())*(.5+1.5*power),up=(.9+r()*1.5)*(.8+1.75*power)
    const c=Math.cos(a),s=Math.sin(a)
    particles.emit(kinds.drop,x+c*spread*r(),y+.02,z+s*spread*r(),c*out+vx,up,s*out+vz,.24+up*.17,.008+r()**3*(.018+.016*power),water,.5,9.8,.95)
  }
  for(let i=0;i<sheets;i++){
    const a=r()*6.283,out=.25+r()*.85*power,c=Math.cos(a),s=Math.sin(a)
    particles.emit(kinds.spray,x+c*spread*.7,y+.03,z+s*spread*.7,c*out+vx*.8,.5+(.5+r())*1.5*power,s*out+vz*.8,.36+.34*power*(.5+r()),.12+.34*power*(.6+r()*.6),water,1.1,6.4,.98)
  }
}
