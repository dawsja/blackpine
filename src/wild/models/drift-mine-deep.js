import * as T from 'three'
import {clamp,lerp,noise,rng,smooth} from '../land.js'
import {masonry,finishId as m} from '../urban-batch.js'
import {canvas} from '../mesh.js'
import {iron,tar} from './quayside.js'
import {lantern} from './fittings.js'

const {PI,cos,sin,abs,ceil,hypot,max,min}=Math
const tau=2*PI,pine=0x947452,cedar=0x72583e,soot=0x493d33,rust=0x9c5b39,steel=0x827d70
const sides=[-1,1]

// The rock is shaded in metres, including the loose stones. Sample the
// same crushed granite as the bluff, but with iron wash instead of lichen.
function countryRock(maps,driftLight){
  const mat=driftLight(new T.MeshStandardMaterial({vertexColors:true,roughness:.84}),maps)
  if(!maps?.scree)return mat
  const light=mat.onBeforeCompile
  mat.customProgramCacheKey=()=>'drift-country-rock'
  mat.onBeforeCompile=shader=>{
    light(shader)
    shader.uniforms.fissure={value:maps.screeN}
    shader.uniforms.fines={value:maps.trail}
    shader.fragmentShader='uniform sampler2D fissure,fines;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`
        vec3 p=drift*.64;
        vec3 w=pow(abs(axis),vec3(5.));
        w/=max(.001,w.x+w.y+w.z);
        vec3 c=texture2D(salt,p.zy).rgb*w.x+texture2D(salt,p.xz).rgb*w.y+texture2D(salt,p.xy).rgb*w.z;
        vec2 q=vec2(drift.x+drift.z*.93,drift.y);
        float vein=texture2D(salt,q*vec2(.51,.087)+mineral.gr*.06).r;
        float flow=smoothstep(.086,.28,vein)*smoothstep(.09,.25,streak)*(1.-w.y);
        float seam=smoothstep(.13,.27,texture2D(salt,(q+vec2(0.,q.x*.32))*vec2(.13,.83)).g);
        float flooded=(1.-smoothstep(-1.,.2,drift.x))*smoothstep(21.,23.,-drift.z)*(1.-smoothstep(37.,42.,-drift.z));
        vec3 slate=mix(c,vec3(dot(c,vec3(.3,.58,.12))),.46)*vec3(.92,1.,1.08);
        slate=mix(slate,texture2D(fines,p.xz).rgb*vec3(.41,.56,.68),w.y*step(.5,axis.y)*.62);
        slate*=mix(vec3(1.),vec3(1.6,.67,.3),flow);
        slate+=vec3(.26,.24,.19)*smoothstep(.42,.92,seam*streak*4.)*(.31+flow);
        diffuseColor.rgb*=slate*(1.16-.41*flooded);
        roughnessFactor=mix(roughnessFactor,.24,min(.94,flooded*.54+.58*flow));
        vec2 a=texture2D(fissure,p.zy).xy-.5;
        vec2 b=texture2D(fissure,p.xz).xy-.5;
        vec2 c0=texture2D(fissure,p.xy).xy-.5;
        vec3 bump=w.x*vec3(0.,a.y,a.x)+w.y*vec3(b.x,0.,b.y)+w.z*vec3(c0,0.);
        vec3 facet=normalize(cross(dFdx(drift),dFdy(drift)));
        normal=normalize(normal+mat3(viewMatrix)*(bump*1.8+facet*.54));
      `)
  }
  return mat
}

// Wall endpoints wind around the open floor. Their intersection is inside
// the stone, beyond the shared edge of the floor and the overhead backing.
function excavation(s,stone){
  const rand=rng(7382)
  function rib(x,z,u,v,high,low=-1.13,depth=.31){
    const length=hypot(u-x,v-z),dx=(u-x)/length,dz=(v-z)/length
    const nx=ceil(length/.34),ny=ceil((high-low)/.35)
    stone.grid(nx,ny,(i,t)=>{
      const k=lerp(-.24,length+.24,i/nx),y=lerp(low,high,t)
      const a=x+dx*k,b=z+dz*k
      const joint=noise((a+b)*.8+y*.47,y*.43+b*.13)
      const fracture=noise(a*2.35+y*1.6,b*2.18-y*2.93)
      const lip=1-smooth(.02,.74,y)
      const out=depth*(.43*joint+.34*fracture+.13+.35*lip)*smooth(.02,.65,min(k,length-k))
      const light=(.66+.33*joint+.15*fracture)*(1-.51*lip)
      return [a-dz*out,y,b+dx*out,light]
    })
    s.solid((x+u)/2+dz*.15,low,(z+v)/2-dx*.15,abs(u-x)+.34,high-low,abs(v-z)+.34,'stone')
  }
  function roof(l,r,z,end,h,vault=false){
    const n=ceil((r-l)/.42)
    stone.grid(n,ceil((z-end)/.47),(i,t)=>{
      const x=lerp(l-.19,r+.19,i/n),v=lerp(end-.19,z+.19,t)
      const cleft=noise(x*1.31,v*.95)+noise(x*.64+v*.3,v*.58)
      const shoulder=vault ? .028*(x-1.25)**2+.035*abs(v+45) : 0
      const y=h-shoulder+cleft*(vault?.31:.115)
      return [x,y,v,.59+.21*cleft]
    })
    s.solid((l+r)/2,h-.18,(z+end)/2,r-l,.28,z-end,'stone',{roofOnly:true,noRoof:false})
  }
  function floor(l,r,z,end,h=0){
    const n=ceil((r-l)/.39)
    stone.grid(n,ceil((z-end)/.4),(i,t)=>{
      const x=lerp(l-.105,r+.105,i/n),v=lerp(z+.105,end-.105,t)
      const grit=noise(x*4.2,v*4.2),wear=noise(x*.81,v*1.2)
      return [x,h-.023+.017*grit+.012*wear,v,.72+.18*grit+.21*wear]
    })
    s.pad((l+r)/2,h,(z+end)/2,r-l+.012,z-end+.012)
    for(let i=0;i<(r-l)*(z-end)*1.25;i++){
      const x=lerp(l,r,rand()),v=lerp(z,end,rand()),size=.021+.085*rand()**4
      stone.rock(x,h-.021,v,size,size*.64,size*.84,i,rand()*tau,.54+rand()*.65,0)
    }
  }
  function room(l,r,z,end,h,y=0){
    floor(l,r,z,end,y)
    roof(l,r,z,end,h)
  }
  // The return turn into the 2.9 m cross-cut and the widened crib bay.
  room(2.08,7.1,-7.35,-10.25,2.96)
  rib(7.1,-7.35,2.1,-7.35,3.4)
  rib(2.1,-10.25,3.2,-10.25,4.2)
  rib(7.1,-10.25,7.1,-7.35,4.2)
  room(3.2,9.4,-10.25,-24,3.82)
  rib(9.4,-10.25,7.1,-10.25,4.3)
  rib(7.1,-10.25,3.2,-10.25,4.3,2.84)
  rib(3.2,-10.25,3.2,-24.5,4.3)
  rib(9.4,-24,9.4,-10.25,4.3)
  rib(6,-24,9.4,-24,4.3)
  rib(3.2,-24,6,-24,4.3,2.8)

  // The main haulage drift stays level. At the junction the two sidings
  // part company, one descending across the width of the wet gallery.
  room(3.2,6,-24,-28.5,3.01)
  room(2.5,6,-28.5,-34,3.01)
  rib(6,-33,6,-24,3.5)
  room(6,8.5,-33,-34,3.01)
  rib(8.5,-33,6,-33,3.5)
  rib(8.5,-34,8.5,-33,3.5)
  rib(3.2,-28.5,2.5,-28.5,3.4)
  rib(2.5,-28.5,2.5,-34,3.4)
  roof(-.8,3.2,-24.5,-28.5,2.48)
  rib(3.2,-24.5,-.8,-24.5,3.5)
  rib(-.8,-28.5,3.2,-28.5,3.5)
  rib(3.2,-24.5,3.2,-28.5,3.5,2.31)
  rib(-.8,-24.5,-.8,-28.5,3.06,2.21)
  room(-9.4,-.8,-22.5,-37.5,2.35,-.75)
  room(-9.4,-4.8,-37.5,-38.5,2.35,-.75)
  rib(-.8,-22.5,-9.4,-22.5,2.87)
  rib(-9.4,-22.5,-9.4,-38.5,2.87)
  rib(-.8,-24.5,-.8,-22.5,2.87)
  rib(-.8,-37.5,-.8,-28.5,2.87)
  rib(-9.4,-38.5,-4.8,-38.5,2.87)
  rib(-1.8,-37.5,-.8,-37.5,2.87)
  roof(-4.8,-1.8,-37.5,-41.5,2.35)
  rib(-4.8,-38.5,-4.8,-41.5,2.79)
  rib(-1.8,-41.5,-1.8,-37.5,2.79)

  // Stop the upper floor short of the squeeze. A deck over the return
  // ramp would put the player on top of it instead of down in the water.
  floor(0,8.5,-34,-41.5)
  floor(-6,8.5,-41.5,-56)
  roof(-6,8.5,-34,-56,8.56,true)
  rib(2.5,-34,0,-34,9)
  rib(8.5,-34,2.5,-34,9,2.78)
  rib(0,-34,0,-41.5,9)
  rib(-4.8,-41.5,-6,-41.5,9)
  rib(-1.8,-41.5,-4.8,-41.5,9,2.26)
  rib(0,-41.5,-1.8,-41.5,9)
  rib(-6,-41.5,-6,-56,9,-.7,.68)
  rib(8.5,-56,8.5,-34,9,-.7,.43)
  rib(-6,-56,-1.6,-56,9)
  rib(2,-56,8.5,-56,9)
  rib(-1.6,-56,2,-56,9,2.77)

  room(-1.6,2,-56,-57.5,2.93)
  room(-3.8,4.2,-57.5,-64,3.42)
  rib(-1.6,-56,-1.6,-57.5,3.8)
  rib(2,-57.5,2,-56,3.8)
  rib(-1.6,-57.5,-3.8,-57.5,3.8)
  rib(4.2,-57.5,2,-57.5,3.8)
  rib(2,-57.5,-1.6,-57.5,3.8,2.8)
  rib(-3.8,-57.5,-3.8,-64,3.8)
  rib(4.2,-64,4.2,-57.5,3.8)
  rib(-3.8,-64,4.2,-64,3.8)

  // Leave parts of the drilling face exposed between the sets. Broken
  // shoulders overhang the timber, while the toes die into the ballast.
  for(const [x,z,end,h,y] of [[3.12,-10.91,-23.61,3.76,0],[9.43,-10.72,-14.38,3.73,0],
    [9.43,-18.51,-23.96,3.73,0],[-9.44,-22.79,-38.14,2.27,-.75],[-.73,-28.96,-37.42,2.27,-.75],
    [-.09,-34.08,-41.34,7.98,0],[-6.09,-41.68,-55.76,7.24,0],[8.59,-34.14,-55.81,6.99,0]]){
    for(let v=z;v>end;v-=.79+rand()*.93){
      const r=.62+.49*rand(),height=.57+.48*rand()
      stone.rock(x,h-.45*height,v,r*.72,height,r*1.74,rand()*71,rand()*.61-.3,.89,1)
      stone.rock(x,y+.083,v,r*.511,height*.717,r,rand()*71,rand()*.39,.72,1)
    }
  }
  for(let j=0;j<18;j++){
    const x=-5.72+j*.83,low=abs(x-.2)<2.2?4.36:2.07
    const r=.77+rand()*.74
    stone.rock(x,low+1.82,-56.1,r,2.27+rand(),r*.64,j,-.23,.86,2)
  }
  for(let j=0;j<23;j++){
    const x=rand()*10-4.77,z=-41.96-rand()*12.74
    stone.rock(x,7.98-.028*(x-1.25)**2,z,1.23+rand(),.67+rand()*.79,1.06+rand(),j,.36,.9,1)
  }
}

// One sign sheet also holds the foreman's annotated longitudinal section.
// Lay the geometry out in lot coordinates so all the faces use driftLight.
const labels=[
  ['LEVEL 2  —  NORTH STOPE & SUMP','LAMPS REQUIRED','#463f2b'],
  ['MAGAZINE  —  HIGH EXPLOSIVES','NO SMOKING     •     NO OPEN LIGHTS','#782f22'],
  ['←  PUMP SUMP     /     STOPE  ↑','DRAINAGE  –  2B      •      HAULAGE  –  2A','#284543'],
  ['DANGER     •     POWDER','BLACKPINE    /    No. 2','#863720'],
  ['2A     /     ORE PASS','WATCH FOR FALLING ROCK','#5b482e'],
  ['SURFACE   →','TO MAIN ADIT','#284543']
]
function lettering(parent,maps,driftLight){
  const pos=[],uv=[],index=[]
  function sign(i,x,y,z,w,h,q=0){
    const a=cos(q*PI/2),b=sin(q*PI/2),k=pos.length/3
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      pos.push(x+a*w*(u-.5),y+h*v,z-b*w*(u-.5))
      uv.push(.001+.998*u,1-(i+(i===6?2:1)*(.993-v*.986))/8)
    }
    index.push(k,k+1,k+2,k,k+2,k+3)
  }
  function finish(){
    const map=typeof document==='undefined'?null:canvas(1024,1536,g=>{
      const rand=rng(6118)
      g.textAlign='center'
      for(const [i,[title,line,paint]] of labels.entries()){
        const y=i*192
        g.fillStyle=paint;g.fillRect(0,y,1024,192)
        g.fillStyle=g.strokeStyle='#e2d4ad';g.lineWidth=4
        g.strokeRect(10,y+11,1004,170)
        g.font='900 80px "Barlow Condensed", Arial, sans-serif'
        g.fillText(title,512,y+91,924)
        g.font='bold 49px "Barlow Condensed", Arial, sans-serif'
        g.fillText(line,512,y+157,878)
        for(const x of [32,992])for(const h of [28,161]){
          g.fillStyle='#301e16';g.beginPath();g.arc(x,y+h,8,0,tau);g.fill()
          g.fillStyle='#b59d7e';g.fillRect(x-3,y+h-5,6,5)
          g.fillStyle='#a3542477';g.fillRect(x-2,y+h+7,6,rand()*59)
        }
      }
      const base=1152
      g.fillStyle='#c6b388';g.fillRect(0,base,1024,384)
      g.strokeStyle='#57493255';g.lineWidth=1
      for(let i=0;i<1024;i+=24)g.strokeRect(i,base,24,384)
      for(let j=0;j<384;j+=24)g.strokeRect(0,base+j,1024,24)
      g.fillStyle='#483c30';g.font='bold 36px Georgia'
      g.fillText('BLACKPINE   •   DRIFT 2   /   SECTIONS      1 : 500',512,base+49)
      for(const [i,c] of ['#524735','#544734','#96301c'].entries()){
        g.lineWidth=4;g.strokeStyle=c;g.beginPath()
        for(let j=0;j<=46;j++){
          const x=j*20+50
          g.lineTo?.(x,base+189+76*sin(j*.26+i*.43)+i*25+rand()*26)
        }
        g.stroke?.()
      }
      for(const x of [164,408,770]){
        g.strokeStyle='#482c21';g.strokeRect(x,base+92,13,224)
        g.strokeRect(x-97,base+179,211,17)
        g.strokeStyle='#852719';g.beginPath();g.arc(x,base+184,45,0,tau);g.stroke?.()
      }
      for(let n=0;n<10700;n++){
        g.fillStyle=n%3?'#1c1b164b':'#a88e6277'
        g.fillRect(rand()*1024,rand()*1536,1+rand()**5*17,rand()*4)
      }
    })
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(index);g.computeVertexNormals()
    const mat=driftLight(new T.MeshStandardMaterial({map,roughness:.68}),maps)
    const mesh=new T.Mesh(g,mat)
    mesh.name='Drift wayfinding and powder stencils'
    mesh.receiveShadow=true;mesh.userData.shotSurface='metal'
    parent.add(mesh)
  }
  return {sign,finish}
}

function timberSet({s,k,hewn,bolt},x,z,width,head,y=0,q=0){
  k.place(x,z,q)
  const span=width/2
  hewn(k,[-span-.29,head+.15,0],[span+.29,head+.15,0],.31,.36,pine)
  for(const a of sides){
    const u=a*span
    hewn(k,[u,y-.09,0],[u,head+.04,0],.31,.34,cedar)
    hewn(k,[u-a*.032,head-.72,0],[u-a*.78,head+.036,0],.19,.247,pine)
    k.box(u,y-.021,0,.349,.26,.368,soot,m.rust)
    k.box(u,head-.71,0,.344,.115,.367,iron,m.rust)
    k.box(u,head-.25,.191,.258,.504,.036,rust,m.rust)
    k.box(u-a*.26,head+.05,.198,.724,.18,.04,0x725341,m.rust)
    for(const [dx,h] of [[0,-.17],[0,.14],[.536,.14]])bolt(k,u-a*dx,head+h,.214,.027)
    s.solid(x+(q?0:u),y-.12,z+(q?u:0),.32,head-y+.16,.32)
  }
  k.place(0,0)
}

// Centreline measured in metres. The web, running surface and bolt shoes
// turn with the sleepers and follow the grade into the drainage pump.
function track(k,points,seed,spacing=.57){
  const curve=new T.CatmullRomCurve3(points.map(([x,z,y=0])=>new T.Vector3(x,y,z)))
  const rand=rng(seed),length=curve.getLength(),n=ceil(length/.31)
  const at=(t,d,h)=>{
    const p=curve.getPointAt(t),v=curve.getTangentAt(t)
    return [p.x-v.z*d,p.y+h,p.z+v.x*d]
  }
  for(const a of sides){
    const offset=.438*a
    for(const [w,lo,hi,c] of [[.062,.074,.098,0x724934],[.021,.098,.169,rust],[.039,.169,.204,steel]]){
      for(const side of sides)k.grid(n,1,m.rust,c,(u,v)=>at(u,offset+side*w,lerp(lo,hi,v)),side<0)
      k.grid(n,1,m.rust,hi>.2?0xb4ac97:c,(u,v)=>at(u,offset+lerp(w,-w,v),hi))
    }
  }
  for(let d=.24;d<length;d+=spacing){
    const u=d/length,v=curve.getTangentAt(u),[x,h,z]=at(u,0,0)
    k.place(x,z,Math.atan2(-v.x,-v.z)*2/PI)
    k.box(0,h-.047,0,1.56+rand()*.17,.113,.186+rand()*.029,rand()<.5?cedar:soot,m.pine)
    for(const a of sides){
      k.box(a*.438,h+.063,0,.214,.023,.158,0x644b35,m.rust)
      k.box(a*.518,h+.084,0,.038,.04,.036,steel,m.rust)
    }
  }
  k.place(0,0)
}

function ring(k,x,y,z,r,t,c,vertical=false,segments=24){
  k.grid(segments,6,m.rust,c,(u,v)=>{
    const d=r+cos(v*tau)*t,h=sin(v*tau)*t
    return vertical?[x+d*cos(u*tau),y+d*sin(u*tau),z+h]:[x+d*cos(u*tau),y+h,z+d*sin(u*tau)]
  },!vertical)
}

function turnout(ctx){
  const {k,sign}=ctx
  timberSet(ctx,2.09,-8.8,3.2,2.65,0,-1)
  // Hang clear of the power lines and the projecting ends of the adit caps.
  for(const a of sides)k.pipe([1.48,2.63,-8.8+a*1.12],[2.03,2.782,-8.8+a*1.12],.031,rust,6)
  k.box(1.47,2.296,-8.8,.095,.409,2.53,iron,m.rust)
  sign(0,1.416,2.318,-8.8,2.48,.367,-1)
  track(k,[[0,-6.07],[.17,-7.15],[.89,-8.22],[2.11,-8.76],[3.51,-8.8],
    [4.53,-9.2],[5.19,-10.28],[5.12,-12.3],[4.64,-16.1],[4.65,-19.18],[4.95,-20.66]],816)
  k.box(.51,.082,-8.03,.417,.052,.93,0x60554b,m.rust)
  for(const a of sides){
    k.pipe([.44,.169,-7.31],[.47+a*.231,.174,-8.34],.039,steel,5,.058,m.rust)
    k.box(.44+a*.139,.151,-8.62,.064,.052,.563,0x654933,m.rust)
    for(let i=0;i<4;i++)k.pipe([.463+a*.147,.134,-7.69-i*.166],[.463+a*.147,.152,-7.69-i*.166],.028,steel,6)
  }
  k.pipe([-.36,.074,-7.3],[-1.51,.075,-7.3],.026,iron)
  k.box(-1.46,.05,-7.3,.34,.097,.46,rust,m.rust)
  k.pipe([-1.46,.137,-7.3],[-1.47,.82,-7.69],.034,steel,7)
  k.pipe([-1.47,.71,-7.63],[-1.47,.87,-7.72],.075,0xad4525,8)
  // Opposing wear arcs swept by the dogs and the pivot latch.
  const x=5.31,z=-21.91
  k.pipe([x,-.12,z],[x,.053,z],1.37,soot,48,1.37,m.rust)
  k.pipe([x,.05,z],[x,.092,z],1.25,0x936447,48,1.25,m.rust)
  ring(k,x,.068,z,1.32,.029,steel,false,48)
  ring(k,x,.101,z,1.141,.014,iron,false,48)
  for(let j=0;j<36;j++){
    const a=tau*j/36,u=x+1.196*cos(a),v=z+1.196*sin(a)
    k.pipe([u,.095,v],[u,.129,v],.031,j%3?iron:steel,6)
    if(j%3===0)k.pipe([x+.24*cos(a),.093,z+.24*sin(a)],[u,.093,v],.012,iron,5)
  }
  k.place(x,z,-.174)
  for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
    if(i*i+j*j>40)continue
    const a=i%2?1:-1
    k.pipe([i*.17-.034,.097,j*.17-.037*a],[i*.17+.034,.097,j*.17+.037*a],.011,0xb28b65,4)
  }
  for(const a of sides){
    k.box(a*.438,.1,0,.127,.042,2.31,iron,m.rust)
    k.box(a*.438,.135,0,.074,.07,2.36,steel,m.rust)
  }
  k.box(.875,.095,.5,.34,.089,.19,iron,m.rust)
  k.pipe([.9,.178,.5],[1.295,.351,.53],.042,rust,7)
  k.pipe([1.237,.332,.53],[1.399,.395,.545],.061,steel,8)
  k.place(0,0)
  track(k,[[4.34,-22.712],[4.01,-23.24],[4.1,-24.72],[3.96,-25.84],
    [3.17,-26.5],[-.8,-26.5,-.75],[-3.49,-26.52,-.75]],842)
  track(k,[[5.11,-23.15],[4.91,-24.01],[4.77,-27.8],[4.19,-31.5],[3.93,-34.5],
    [2.91,-37.8],[2.39,-42.7],[1.82,-49.5],[1.48,-52]],761)
}

function powderBox({k,sign},x,h,z){
  k.box(x,h,z,1.02,.411,.56,0x9c7b52,m.pine)
  for(const a of sides){
    k.box(x+.411*a,h-.009,z,.085,.445,.617,cedar,m.pine)
    k.box(x,h+.407,z+.185*a,1.02,.037,.179,pine,m.pine)
    for(const y of [.047,.368])k.pipe([x+.411*a,h+y,z+.307],[x+.411*a,h+y,z+.321],.016,iron,6)
  }
  k.box(x,h+.409,z,1.02,.036,.18,0xa5865d,m.pine)
  sign(3,x,h+.117,z+.283,.702,.169)
}

function foreman(ctx){
  const {k,s,sign}=ctx
  for(const z of [-11.34,-14,-18.67,-23.55])timberSet(ctx,6.3,z,5.54,3.26)
  for(const z of [-28.8,-31.24,-33.19])timberSet(ctx,4.25,z,2.98,2.56)
  for(const x of [3.61,6.95,8.97])k.box(x,3.552,-17.42,.217,.214,13.7,soot,m.pine)
  k.box(4.71,2.182,-23.348,2.6,.627,.072,iron,m.rust)
  sign(2,4.71,2.203,-23.307,2.55,.584)
  for(const x of [3.85,5.58])k.pipe([x,2.81,-23.35],[x,3.41,-23.51],.014,steel,5)
  k.box(5.39,2.543,-11.576,2.29,.472,.063,iron,m.rust)
  sign(5,5.39,2.568,-11.614,2.24,.424,2)
  for(const x of [4.65,6.17])k.pipe([x,3,-11.58],[x,3.36,-11.36],.015,steel)
  // Narrow wall bench. Keep the floor and front of the survey point clear.
  for(let j=0;j<11;j++)k.box(9.206,j*.241,-16.42,.121,.23,4.31,j%3?cedar:soot,m.pine)
  for(const a of sides){
    const z=-16.5+a*1.34
    for(const x of [8.44,9.03])k.box(x,-.013,z,.117,.882,.131,cedar,m.pine)
    k.box(8.74,.24,z,.786,.108,.107,pine,m.pine)
    k.box(8.73,.77,z,.871,.112,.111,pine,m.pine)
    k.box(8.74,.768,z,.876,.036,.133,iron,m.rust)
    lantern(k,8.43,1.96,z)
    k.pipe([8.43,2.337,z],[8.43,3.54,z],.011,rust)
  }
  for(let i=0;i<5;i++)k.box(8.383+i*.179,.883,-16.5,.176,.089,3.1,i%2?pine:0xab8d6c,m.pine)
  k.box(8.89,.28,-16.5,.107,.09,2.72,cedar,m.pine)
  s.solid(8.753,0,-16.5,.883,.977,3.12)
  // The drawer instance faces south. A return on the bench supports
  // its runners without blocking the handle or the opening animation.
  for(let j=0;j<5;j++)k.box(7.782,.758,-16.84+j*.228,1.238,.083,.222,j%2?pine:cedar,m.pine)
  for(const x of [7.272,8.277]){
    for(const z of [-16.802,-16.124])k.box(x,-.032,z,.114,.799,.115,cedar,m.pine)
    k.box(x,.23,-16.485,.094,.107,.792,pine,m.pine)
    k.box(x,.576,-16.15,.422,.178,.31,cedar,m.pine)
  }
  k.box(7.795,.527,-16.453,1.143,.05,.937,soot,m.pine)
  k.box(7.784,.197,-16.816,1.07,.073,.102,pine,m.pine)
  s.solid(7.8,0,-16.535,1.143,.834,.833)
  s.shadow(7.8,0,-16.49,1.18,.967,.34,.76)
  k.box(9.033,1.24,-16.56,.121,1.04,1.966,0x75563b,m.pine)
  sign(6,8.965,1.346,-16.56,1.745,.821,-1)
  k.box(8.951,2.11,-16.56,.04,.142,.391,iron,m.rust)
  // Coil and the loose, unreeled end leading along the gallery.
  k.place(8.73,-15.47,-.49)
  for(const a of sides)k.pipe([0,1.277,a*.152],[0,1.277,a*.186],.305,cedar,18,.305,m.rings)
  k.pipe([0,1.277,-.24],[0,1.277,.24],.054,iron,10)
  for(let j=0;j<11;j++)k.pipe([0,1.277,-.151+j*.027],[0,1.277,-.123+j*.027],.246,j%3?0xedaf29:0xc99025,20,.241)
  k.place(0,0)
  const wire=[[8.55,1.21,-15.21],[8.3,1.02,-15.08],[8.24,.91,-15],[8.19,.14,-14.79],[7.8,.03,-14.56],[7.01,.03,-14.34],[6.39,.016,-14.58],[5.84,.016,-15.08]]
  for(let i=1;i<wire.length;i++)k.pipe(wire[i-1],wire[i],.018,0xe7a726)
  for(const x of [7.24,8.31])for(let j=0;j<(x>8?3:2);j++)powderBox(ctx,x+j*.019,j*.446,-19.54)
  s.solid(7.806,0,-19.54,2.15,1.32,.62)
  s.shadow(8.78,0,-16.5,.82,3.1,.43,.7)
  s.shadow(7.8,0,-19.55,2.12,.64,.28,.76)
  for(let i=0;i<4;i++){
    const z=-11.32-i*3.86
    for(const x of [3.87,4.08]){
      const at=t=>[x,3.11-1.17*t*(1-t),z-t*3.86]
      for(let j=0;j<9;j++)k.pipe(at(j/9),at((j+1)/9),.018,tar,5)
    }
  }
}

// The west ramp is transverse to the lot. Its pad uses the very same
// linear grade as the planks. Both ends overlap the adjacent deck by 6 mm.
function drainage(ctx){
  const {s,k,ramp,stone}=ctx
  const height=x=>-.75*clamp((3.2-x)/4)
  s.pad(1.2,0,-26.5,4,4,false,x=>s.y+height(x-s.x))
  for(let j=0;j<20;j++){
    const a=3.2-.2*j,b=a-.198
    k.panel([a,height(a),-24.5],[a,height(a),-28.5],[b,height(b),-28.5],[b,height(b),-24.5],m.pine,j%3?cedar:pine)
    if(j%2===0)for(const t of sides)k.box(b,height(b),-26.5+1.34*t,.082,.043,1.19,soot,m.pine)
  }
  // Back both ramps with a continuous dark sill below the plank joints.
  for(const z of [-24.78,-25.92,-27.08,-28.22])k.pipe([3.2,-.14,z],[-.8,-.89,z],.16,cedar,4,.16,m.pine)
  k.panel([3.26,-.084,-24.38],[3.26,-.084,-28.62],[-.86,-.864,-28.62],[-.86,-.864,-24.38],m.pine,soot)
  for(const x of [2.94,1.14,-.71])timberSet(ctx,x,-26.5,3.46,2.141,height(x),-1)
  for(const z of [-23.46,-28.98,-32.81,-36.94]){
    timberSet(ctx,-5.1,z,7.78,1.951,-.75)
    k.box(-5.03,2.213,z,8.54,.169,.412,soot,m.pine)
  }
  for(const x of [-8.81,-6.02,-3.54,-1.29])k.box(x,2.18,-30.07,.214,.191,14.73,cedar,m.pine)
  const rand=rng(1853)
  for(const [x,z] of [[-2.21,-34.85],[-8.15,-25.92],[-6.74,-32.09],[-4.44,-37.1],[-1.61,-30.31]]){
    for(let j=0;j<12;j++){
      const u=x+(rand()-.5)*.73,v=z+(rand()-.5)*.52,r=.041+rand()*.065
      const tip=1.78+rand()*.36
      stone.rock(u,2.312,v,r*1.81,.23,r*1.96,j,.2,1.73,0)
      k.pipe([u,2.288,v],[u+.037,tip,v],r,0xb7a27d,6,.014,1)
    }
  }
  ramp({...s,shell:k},-3.3,-41.5,-37.5,3,0,-.75)
  k.panel([-4.92,-.839,-37.4],[-1.68,-.839,-37.4],[-1.68,-.073,-41.6],[-4.92,-.073,-41.6],m.pine,soot)
  for(let j=0;j<11;j++)k.box(-3.3,-.75+j*.075,-37.5-j*.398,2.71,.039,.083,soot,m.pine)
  for(const z of [-37.67,-39.61,-41.4])timberSet(ctx,-3.3,z,2.537,2.056,(z+41.5)*.1875)
  for(let j=0;j<4;j++)k.box(-4.79,-.765+.102*j,-38,.097,.1,1.113,soot,m.pine)
  for(let i=0;i<19;i++){
    k.place(-4.28+.29*sin(i*.33),-25.34-.612*i,.075*sin(i*.71))
    k.box(0,-.786,0,1.68,.149,.207,i%3?cedar:soot,m.pine)
    k.place(0,0)
  }
  // A low U-shaped landing rises clear of the pool around the chest.
  for(let i=0;i<14;i++){
    const z=-29.86-i*.247
    const notch=abs(z+31.5)<.56
    if(notch){
      for(const a of sides)k.box(-7.4+a*.977,-.651,z,.749,.156,.239,i%2?pine:cedar,m.pine)
    }else k.box(-7.4,-.651,z,2.7,.156,.239,i%2?pine:cedar,m.pine)
  }
  for(const x of [-8.38,-6.42]){
    k.box(x,-.781,-31.466,.191,.175,3.61,soot,m.pine)
    s.pad(x,-.495,-31.466,.747,3.44)
  }
  for(const z of [-30.23,-32.702])s.pad(-7.4,-.495,z,1.22,.98)
  s.shadow(-7.4,-.75,-31.5,1.06,.76,.24,.81)
}

function pump({k,s,bolt}){
  // Volute, concentric access rings and a row of hex bolts on the flange.
  const x=-6.57,z=-35.22
  k.place(x,z)
  for(const a of sides){
    k.box(a*.79,-.758,.12,.256,.236,2.19,cedar,m.pine)
    k.box(0,-.53,a*.532,2.11,.197,.271,pine,m.pine)
    k.box(a*.456,-.34,0,.17,.491,.814,iron,m.rust)
  }
  k.pipe([0,.26,-.38],[0,.26,.31],.667,0x5a6357,24,.748,m.rust)
  for(const [d,r,c] of [[.34,.77,rust],[.413,.643,0x556157],[.488,.485,0x616e5c],[.52,.293,iron],[.607,.258,rust]]){
    k.pipe([0,.26,d-.11],[0,.26,d],r,c,28,r*.97,m.rust)
    ring(k,0,.26,d,r*.94,.028,c,true)
  }
  for(let i=0;i<14;i++){
    const a=tau*i/14
    bolt(k,.698*cos(a),.26+.698*sin(a),.343,.036)
  }
  k.pipe([0,.26,-1.12],[0,.26,-.36],.362,iron,16,.38,m.rust)
  for(let j=0;j<9;j++)k.pipe([0,.26,-1.11+j*.075],[0,.26,-1.08+j*.075],.413,steel,16,.411,m.rust)
  k.box(.47,.637,0,.364,.65,.406,0x5d6252,m.rust)
  k.pipe([.648,1.116,0],[-2.614,1.116,0],.19,0x935638,16,.19,m.rust)
  for(const u of [.23,-.78,-2.021]){
    k.pipe([u-.08,1.116,0],[u+.08,1.116,0],.256,iron,14,.256,m.rust)
    for(let j=0;j<8;j++){
      const a=tau*j/8,h=1.116+.223*cos(a),v=.223*sin(a)
      k.pipe([u-.101,h,v],[u+.104,h,v],.023,steel,6)
    }
  }
  k.pipe([-.78,1.07,0],[-.78,1.58,0],.062,rust,9)
  ring(k,-.78,1.59,0,.28,.028,0xac3f26)
  for(let j=0;j<3;j++)k.pipe([-.78,1.59,0],[-.78+.28*cos(tau*j/3),1.59,.28*sin(tau*j/3)],.021,0xa5462e)
  // Swing the suction elbow down into the screen.
  const bend=t=>[0,.26-.48*(1-cos(t*PI/2)),.61+.48*sin(t*PI/2)]
  for(let j=0;j<7;j++)k.pipe(bend(j/7),bend((j+1)/7),.171,rust,16,.171,m.rust)
  k.pipe(bend(1),[0,-.93,1.09],.182,iron,16,.182,m.rust)
  k.pipe([0,-.374,1.09],[0,-.284,1.09],.26,rust,16,.26,m.rust)
  k.box(0,-.733,1.15,1.81,.061,1.31,0x191d1b)
  for(let j=-7;j<=7;j++)k.box(j*.115,-.631,1.15,.047,.112,1.38,iron,m.rust)
  for(const a of sides)k.box(0,-.633,1.15+a*.607,1.861,.11,.082,rust,m.rust)
  k.place(0,0)
  s.solid(x,-.75,z+.14,2.01,2.11,2.52,'metal')
  s.solid(x-1.81,-.75,z,1.86,2.09,.48,'metal')
  s.shadow(x,-.75,z,2.5,2.22,.62,.86)
  for(const h of [.49,1.22]){
    k.pipe([-9.01,h,-23.02],[-9.01,h,-38.49],.139,0x80462b,12,.139,m.rust)
    for(let i=0;i<9;i++){
      const v=-23.33-i*1.833
      k.pipe([-9.01,h,v],[-9.01,h,v+.136],.176,iron,12,.176,m.rust)
      k.box(-9.19,h-.213,v,.51,.061,.099,steel,m.rust)
    }
  }
}

function mezzanine({s,k,ramp,sign}){
  ramp({...s,shell:k},6.5,-42,-34.5,2.6,2.8,0)
  const grade=z=>2.8*clamp((-z-34.5)/7.5)
  for(let i=0;i<25;i++){
    const z=-34.64-i*.3
    k.box(6.5,grade(z)-.014,z,2.41,.051,.083,i%3?cedar:pine,m.pine)
  }
  k.panel([5.19,-.12,-34.48],[7.81,-.12,-34.48],[7.81,2.68,-42.02],[5.19,2.68,-42.02],m.pine,soot)
  for(const x of [5.31,6.5,7.69])k.pipe([x,-.15,-34.51],[x,2.65,-42],.145,soot,4,.145,m.pine)
  for(let j=0;j<45;j++)k.box(6.4,2.653,-42-(j+.5)*10/45,3.61,.147,.216,j%4?pine:cedar,m.pine)
  for(const x of [4.79,6.42,8.02])k.box(x,2.43,-47,.241,.236,10.22,cedar,m.pine)
  s.pad(6.4,2.8,-47,3.6,10.012)
  function rail(x,z,u,v,n){
    for(let j=0;j<=n;j++){
      const t=j/n,a=lerp(x,u,t),b=lerp(z,v,t),h=grade(b)
      k.box(a,h-.186,b,.107,1.265,.109,cedar,m.pine)
      k.box(a,h+.03,b,.122,.202,.129,iron,m.rust)
      if(j===n)continue
      const c=lerp(x,u,t+1/n),d=lerp(z,v,t+1/n),y=grade(d)
      for(const f of [.48,1.017])k.pipe([a,h+f,b],[c,y+f,d],.072,pine,4,.072,m.pine)
      s.solid((a+c)/2,min(h,y)-.12,(b+d)/2,abs(a-c)+.092,1.25+abs(y-h),abs(b-d)+.092)
    }
  }
  for(const a of sides){
    rail(6.5+a*1.243,-34.6,6.5+a*1.243,-42,7)
    rail(6.4+a*1.736,-42,6.4+a*1.736,-52,6)
    rail(6.5+a*1.243,-42,6.4+a*1.736,-42,1)
  }
  rail(4.66,-52,8.14,-52,3)
  // Keep the shallow end of the incline closed below the stringers.
  for(const x of [5.24,7.76]){
    s.solid(x,-.19,-37.51,.11,2.42,5.96)
    for(let i=0;i<6;i++)k.box(x,-.16,-35-i,.13,.274+i*.36,.998,soot,m.pine)
  }
  k.box(6.5,-.12,-40.44,2.52,2.03,.141,cedar,m.pine)
  s.solid(6.5,-.15,-40.44,2.52,2.14,.14)
  s.shadow(6.4,2.8,-46,1.06,.73,.24,.73)
  k.box(6.43,3.21,-51.89,2.17,.452,.046,iron,m.rust)
  sign(4,6.43,3.231,-51.861,2.135,.41)
}

function squareSets({k,s,hewn,bolt}){
  // Square sets are built in three lifts. The cross ties above the rail
  // form a high bridge, leaving the two ground-level approaches open.
  const rows=[-42.36,-45.46,-48.62,-51.8,-54.88]
  for(const [i,z] of rows.entries()){
    for(const [column,x] of [-5.42,-2.69,4.51,8.019].entries()){
      if(i===4&&x>4)continue
      const high=x< -5||x>7?7.2:7.99
      hewn(k,[x,-.14,z],[x,high,z],.314,.34,(i+column)%2?cedar:pine)
      s.solid(x,-.1,z,.315,high,.334)
      for(const h of [0,2.32,4.92,7.29]){
        k.box(x,h,z,.354,.203,.371,0x6e513d,m.rust)
        if(h<5)bolt(k,x,h+.109,z+.201,.031)
      }
      s.shadow(x,0,z,.392,.42,.45,.81)
      if(!i)continue
      const a=rows[i-1],step=z-a
      for(let j=0;j<3;j++){
        const h=2.51*j
        if(j===0&&x===-2.69||j===1&&x===4.51)continue
        k.box(x,h+2.301,(z+a)/2,.238,.207,-step+.28,pine,m.pine)
        k.place(x,(a+z)/2,-1)
        const u=(i+j)%2?step/2:-step/2
        hewn(k,[u,h+.088,0],[-u,h+2.37,0],.183,.185,pine)
        if(j===2||x===-5.42)hewn(k,[-u,h+.08,.117],[u,h+2.31,.117],.142,.136,cedar)
        k.place(0,0)
      }
    }
    for(const h of [2.385,4.922,7.337]){
      k.box(-4.046,h,z,3.49,.216,.302,cedar,m.pine)
      if(i!==4)k.box(6.265,h,z,3.973,.219,.313,pine,m.pine)
      if(h>6||i===2&&h>4){
        hewn(k,[-2.88,h+.106,z],[4.79,h+.106,z],.316,.31,pine)
        for(const [x,a] of [[-2.69,1],[4.51,-1]])hewn(k,[x,h-1.41,z],[x+1.49*a,h,z],.214,.23,cedar)
      }
    }
  }
}

function chute({k,s,bolt},z){
  // Stone runs from the west rib down the boarded chute into the iron
  // mouth. Each side has a pivot pin and a long gate lever.
  const lip=-1.64
  for(let j=-3;j<=3;j++){
    const v=z+j*.207
    k.pipe([-5.55,4.76,v],[lip,1.393,v],.147,cedar,4,.147,m.pine)
  }
  for(const a of sides){
    const v=z+a*.814
    k.panel([-5.61,4.56,v],[lip,1.236,v],[lip,2.124,v],[-5.61,5.8,v],m.pine,pine)
    k.panel([-5.61,5.8,v],[lip,2.124,v],[lip,1.236,v],[-5.61,4.56,v],m.pine,cedar)
    k.pipe([-5.61,5.8,v],[lip,2.124,v],.114,pine,4,.119,m.pine)
    k.box(lip-.37,1.197,v,.836,.996,.092,rust,m.rust)
    k.box(lip-.49,-.106,v,.22,2.392,.239,cedar,m.pine)
    k.pipe([lip-.28,2.01,v],[lip-.28,2.01,v+a*.191],.124,iron,9)
    k.pipe([lip-.28,2.01,v+a*.16],[lip+.162,.85,v+a*.16],.042,rust,7)
    for(let i=0;i<4;i++)bolt(k,lip-.481,1.32+i*.23,v+.047,.027)
  }
  k.box(lip,1.238,z,.121,.845,1.772,0x8c5334,m.rust)
  for(const h of [1.28,1.93])k.box(lip+.07,h,z,.082,.132,1.867,iron,m.rust)
  for(let j=-3;j<=3;j++)k.box(lip+.058,1.367,z+j*.226,.055,.589,.087,steel,m.rust)
  s.solid(-3.51,0,z,4.26,3.5,1.85)
}

function hangingGear({k}){
  // Alternate link planes. The tiny gap between links keeps the silhouette
  // legible when a flare shines up the raise.
  for(const [x,z,count] of [[-.51,-42.36,23],[.14,-42.36,12],[3.74,-48.62,24],[-1.94,-51.8,31]]){
    for(let i=0;i<count;i++){
      k.place(x+.047*sin(i*.24),z,i%2)
      k.grid(10,4,m.rust,i%3?iron:rust,(u,v)=>{
        const r=.059+.013*cos(tau*v)
        return [r*cos(u*tau),7.28-i*.175+(r+.059)*sin(u*tau),.013*sin(v*tau)]
      })
    }
    k.place(0,0)
  }
  const path=[[3.11,2.263,-33.91],[3.11,2.263,-35.82],[2.97,2.53,-36.55],[2.77,5.33,-37.94],[2.61,6.11,-38.72],[2.61,6.11,-55.98]]
  for(let i=1;i<path.length;i++)k.pipe(path[i-1],path[i],.344,0x94765c,18,.344,m.rust)
  for(let j=0;j<10;j++){
    const z=-38.93-j*1.841
    k.pipe([2.61,6.11,z],[2.61,6.11,z-.117],.377,j%3?iron:rust,18,.377,m.rust)
    for(const a of sides)k.pipe([2.61+a*.359,5.952,z],[2.61+a*.359,8.37,z],.022,iron)
    k.box(2.61,5.745,z,.741,.049,.089,iron,m.rust)
  }
}

function collapse({s,k,stone,ore,carBody,cartZ,parent,mat}){
  const rand=rng(19014)
  for(const [x,z,w,d,h] of [[-4.32,-52.43,2.33,3.01,2.91],[-1.91,-50.34,1.55,1.94,1.21],
    [-2.04,-45.84,1.45,1.59,.87],[7.29,-53.98,1.3,1.95,2.66],[.36,-38.82,.54,2.31,1.22]]){
    for(let j=0;j<66;j++){
      const a=tau*rand(),t=rand()**.66,r=(.075+rand()**2*.439)*(1.31-.72*t)
      const u=x+w*cos(a)*t,v=z+d*sin(a)*t,y=(1-t)*h
      stone.rock(u,y*.45-.115,v,r*1.42,y*.63+r,r*1.57,rand()*71,rand()*tau,.72+rand()*.42,j<14?1:0)
      if(j%2)ore.rock(u,y+r*.78,v,r*.593,r*.46,r*.66,j,rand()*tau,.72+rand()*.49,0)
    }
    s.solid(x,-.1,z,w*1.51,h,d*1.35,'stone')
    s.shadow(x,0,z,w*1.6,d*1.53,.69,.83)
  }
  const wreck=masonry()
  carBody(wreck,null,sides)
  const mesh=wreck.finish(parent,mat,'Derailed ore car')
  mesh.geometry.translate(0,0,-cartZ).rotateZ(2.11).rotateY(-.44).translate(.16,1.216,-48.89)
  mesh.userData.shotSurface='metal'
  s.solid(-.54,0,-49.18,1.72,1.55,2.14,'metal')
  s.shadow(-.54,0,-49.18,1.87,2.27,.44,.81)
  for(const a of sides)k.box(1.48+.438*a,.18,-51.81,.16,.152,.38,cedar,m.pine)
  k.box(1.48,.291,-51.81,1.49,.119,.175,cedar,m.pine)
}

function magazine(ctx){
  const {k,s,sign,bolt}=ctx
  for(const a of sides){
    const x=.2+a*1.727
    k.box(x,-.12,-56.418,.282,3.11,2.267,0x989587,1)
    k.box(x,0,-55.292,.393,2.856,.163,iron,m.rust)
    for(let j=0;j<6;j++)bolt(k,x,.168+j*.44,-55.2,.042)
    s.solid(x,-.1,-56.388,.397,3.2,2.322,'stone')
  }
  k.box(.2,2.556,-56.409,3.89,.645,2.339,0x908c7b,1)
  k.box(.2,2.477,-55.269,4.434,.698,.178,0x614634,m.rust)
  sign(1,.2,2.533,-55.175,4.281,.593)
  // The hinge is on the east jamb. Model the swinging edge with short
  // contacts, preserving the clear strip straight through the doorway.
  const angle=-1.181,x=1.73,z=-55.39
  k.place(x,z,angle*2/PI)
  k.box(-1.495,.021,0,2.99,2.484,.166,0x59645d,m.rust)
  for(const a of sides){
    for(const u of [-.117,-1.495,-2.87]){
      k.box(u,.072,.091*a,.164,2.379,.082,iron,m.rust)
      for(let j=0;j<8;j++)k.pipe([u,.178+j*.309,.113*a],[u,.178+j*.309,.154*a],.036,steel,7)
    }
    for(const h of [.097,1.11,2.264])k.box(-1.49,h,.092*a,2.95,.167,.062,0x73452d,m.rust)
    ring(k,-2.122,1.26,.21*a,.316,.032,0xb4492e,true)
    for(let j=0;j<5;j++)k.pipe([-2.122,1.26,.21*a],[-2.122+.306*cos(j*tau/5),1.26+.306*sin(j*tau/5),.21*a],.026,rust)
    k.pipe([-2.122,1.26,0],[-2.122,1.26,.26*a],.071,steel,8)
  }
  for(const h of [.2,1.16,2.12])k.pipe([0,h,0],[0,h+.29,0],.131,rust,10,.131,m.rust)
  k.place(0,0)
  for(let j=0;j<9;j++){
    const d=2.99*(j+.5)/9
    s.solid(x-d*cos(angle),0,z+d*sin(angle),.323,2.54,.48,'metal')
  }
  for(const v of [-57.76,-60.88,-63.51])timberSet(ctx,.2,v,7.24,2.84)
  for(const a of sides){
    const u=.2+2.77*a
    for(let j=0;j<13;j++)k.box(.2+3.74*a,j*.24,-60.76,.173,.229,6.59,j%3?pine:cedar,m.pine)
    for(let j=0;j<3;j++){
      const v=-59.26-j*1.688
      for(let i=0;i<(j+a===1?4:2);i++)powderBox(ctx,u+.033*sin(i+j),i*.447,v+.031*cos(i*3))
      s.solid(u,0,v,1.084,j+a===1?1.78:.89,.671)
      s.shadow(u,0,v,1.111,.715,.27,.77)
    }
    for(let j=0;j<5;j++)k.box(.2+1.493*a,.241*j,-63.57,2.12,.235,.36,cedar,m.pine)
  }
  for(let j=0;j<14;j++)k.box(.2,.23*j,-63.812,7.93,.217,.159,j%2?cedar:soot,m.pine)
  sign(3,.2,2.175,-63.714,2.59,.511)
  s.shadow(0,0,-60.5,1.227,.653,.38,.75)
}

// Seepage is a thin, local film above the coastal water. Reflect the
// already lit opaque scene only in the pump room. Elsewhere this is just
// the normal physical specular lobe, with no extra render of the valley.
function seepage({s,parent,maps,driftLight}){
  const material=driftLight(new T.MeshStandardMaterial({
    color:0x10211e,roughness:.24,transparent:true,opacity:.67,depthWrite:false
  }),{air:maps?.air})
  const shade=material.onBeforeCompile
  const poolColor={value:null},poolDepth={value:null},poolView={value:0}
  material.customProgramCacheKey=()=>'drift-seepage'
  material.onBeforeCompile=shader=>{
    shade(shader)
    Object.assign(shader.uniforms,{poolColor,poolDepth,poolView})
    shader.fragmentShader=`
      uniform sampler2D poolColor,poolDepth;
      uniform float poolView;
      uniform mat4 projectionMatrix;
      vec3 reflectedWall(vec3 eye,vec3 direction){
        vec4 p=projectionMatrix*vec4(-eye,1.);
        vec4 stepClip=projectionMatrix*vec4(direction,0.);
        float distanceAlong=.11;
        for(int i=0;i<13;i++){
          vec4 test=p+distanceAlong*stepClip;
          vec2 q=.5+.5*test.xy/test.w;
          float rim=max(abs(q.x-.5),abs(q.y-.5));
          if(rim>.5||test.w<.08)break;
          float depth=textureLod(poolDepth,q,0.).r*2.-1.;
          float delta=test.w-projectionMatrix[3].z/(depth+projectionMatrix[2].z);
          if(delta>0.){
            float weight=(1.-smoothstep(.41,.5,rim))*(1.-smoothstep(.1,.34+distanceAlong*.31,delta));
            return textureLod(poolColor,q,0.).rgb*weight;
          }
          distanceAlong=distanceAlong*1.38+.053;
        }
        return vec3(0.);
      }
    `+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`
        vec2 p=drift.xz;
        float t=driftClock;
        vec2 ripple=.017*vec2(sin(12.*p.x+5.*p.y+t*1.9),sin(17.*p.y-6.*p.x-t*2.3));
        ripple+=.011*vec2(cos(28.*p.x-7.*p.y-t*2.4),sin(32.*p.y+11.*p.x+t*2.1));
        vec2 cell=floor(p*.48);
        float seed=fract(sin(dot(cell,vec2(32.7,93.1)))*157.76);
        vec2 d=fract(p*.48)-.5+vec2(.16,-.18)*(seed-.5);
        float age=fract(t*.71+seed),r=length(d);
        float wave=r-age*.41;
        ripple+=d/(.001+r)*.096*cos(wave*164.)*exp(-wave*wave*318.)*(1.-age);
        normal=normalize(mat3(viewMatrix)*vec3(ripple.x,1.,ripple.y));
      `)
      .replace('#include <opaque_fragment>',`
        float edge=pow(1.-clamp(dot(normal,geometryViewDir),0.,1.),3.);
        if(poolView>.5)outgoingLight+=reflectedWall(vViewPosition,reflect(-geometryViewDir,normal))*(.17+edge*.78);
        diffuseColor.a+=edge*.31;
        #include <opaque_fragment>
      `)
  }
  let snapshot
  material.onBeforeRender=(renderer,scene,camera)=>{
    const rt=renderer.getRenderTarget(),p=camera.position
    poolView.value=0
    if(!rt?.depthBuffer||rt.stencilBuffer||p.y>s.y+3||p.x<s.x-9.6||p.x>s.x+3.6||p.z<s.z-42||p.z>s.z-22)return
    const {width,height}=rt
    if(!snapshot||snapshot.width!==width||snapshot.height!==height||snapshot.texture.type!==rt.texture.type){
      snapshot?.dispose()
      snapshot=new T.WebGLRenderTarget(width,height,{type:rt.texture.type,depthTexture:new T.DepthTexture(width,height)})
      poolColor.value=snapshot.texture
      poolDepth.value=snapshot.depthTexture
    }
    const gl=renderer.getContext(),source=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)
    renderer.setRenderTarget(snapshot)
    try{
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,source)
      gl.blitFramebuffer(0,0,width,height,0,0,width,height,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
    }finally{renderer.setRenderTarget(rt)}
    poolView.value=1
  }
  material.addEventListener('dispose',()=>snapshot?.dispose())
  const p=[],tri=[]
  for(const [l,r,z,end] of [[-9.47,-.8,-22.45,-37.5],[-.8,.31,-24.5,-28.5],[-9.47,-1.8,-37.5,-38.59]]){
    const i=p.length/3
    p.push(l,-.55,z,r,-.55,z,r,-.55,end,l,-.55,end)
    tri.push(i,i+1,i+2,i,i+2,i+3)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setIndex(tri);g.computeVertexNormals()
  const mesh=new T.Mesh(g,material)
  mesh.name='Sump seepage';mesh.userData.shotSurface=false
  parent.add(mesh)
}

export function buildDeepMine(world,s,tools){
  const {maps}=world,{stoneBatch,driftLight,mat,hide}=tools
  const lod=new T.LOD(),parent=new T.Group()
  lod.name='Drift workings';lod.position.z=-33
  parent.name='North stope and drainage level';parent.position.z=33
  lod.addLevel(parent,0).addLevel(new T.Group(),41,.07)
  s.area.add(lod);hide(world.scene,lod)
  const k=masonry(),stone=stoneBatch(),ore=stoneBatch()
  const {sign,finish}=lettering(parent,maps,driftLight)
  const ctx={...tools,k,s,parent,maps,stone,ore,sign}
  excavation(s,stone)
  turnout(ctx)
  foreman(ctx)
  drainage(ctx)
  pump(ctx)
  mezzanine(ctx)
  squareSets(ctx)
  chute(ctx,-45.8)
  chute(ctx,-52.51)
  hangingGear(ctx)
  collapse(ctx)
  magazine(ctx)
  seepage(ctx)
  finish()
  const rock=countryRock(maps,driftLight)
  stone.finish(parent,rock,'Excavated granite and track bed')
  const mineral=driftLight(new T.MeshStandardMaterial({vertexColors:true,flatShading:true,
    color:0xaca282,metalness:.58,roughness:.34}),maps)
  ore.finish(parent,mineral,'Fractured galena and pyrite',false)
  const fittings=k.finish(parent,mat,'Square sets and haulage equipment')
  fittings.userData.shotSurface='wood'
  return rock
}
