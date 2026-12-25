// One description of the sea. The simulation, the water mesh, rain rings, wet
// sand and moored boats all evaluate the same swell, so a swimmer's eye line
// never drifts away from the surface that is drawn.
const {sin,cos,sqrt,exp,floor,min,max,PI}=Math
const tau=2*PI
const clamp=x=>min(1,max(0,x))
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}

// Travel direction in radians from +x toward +z, wavelength and amplitude in
// metres, phase. Open water is west and north, so every train heads inshore.
// Longer waves outrun shorter ones, at the deep water speed for their length.
export const swells=[
  [.52,23.4,.062,0],[.16,15.7,.046,1.9],[.93,11.2,.032,4.1],[-.31,7.6,.02,2.6],[1.31,5.3,.012,.7]
].map(([angle,length,amp,phase])=>{
  const k=tau/length
  return {kx:cos(angle)*k,kz:sin(angle)*k,omega:sqrt(9.81*k),amp,phase,length}
})

// The swell flattens over the shoals, where the breakers take over.
const shoal=depth=>smooth(.12,1.9,depth)
export function waveHeight(x,z,t,depth=99){
  if(depth<=.12)return 0
  let y=0
  for(let i=0;i<swells.length;i++){
    const w=swells[i]
    y+=w.amp*sin(w.kx*x+w.kz*z-w.omega*t+w.phase)
  }
  return y*shoal(depth)
}

export const surfPeriod=8.4
const f=n=>{const s=String(+n.toFixed(6));return /[.e]/.test(s)?s:s+'.'}

// Swell height in x, slope in yz.
export const swellGLSL=`
  vec3 swell(vec2 p,float t){
    vec3 s=vec3(0.);
    float a;
${swells.map(w=>`    a=dot(p,vec2(${f(w.kx)},${f(w.kz)}))-t*${f(w.omega)}+${f(w.phase)};
    s+=vec3(${f(w.amp)}*sin(a),vec2(${f(w.kx*w.amp)},${f(w.kz*w.amp)})*cos(a));`).join('\n')}
    return s;
  }
  float swellHeight(vec2 p,float t,float depth){
    return swell(p,t).x*smoothstep(.12,1.9,depth);
  }
`

// Breakers follow the bathymetry. A crest crosses water of depth h at
// sqrt(g*h), so on an even beach it needs about 4*sqrt(h) seconds to land.
// The crests bunch up and slow down on their own as the bottom rises.
export const surfGLSL=`
  const float surfPeriod=${f(surfPeriod)};
  float alongshore(vec2 p){
    return .33*sin(p.x*.021+p.y*.034+.6)+.2*sin(p.y*.071-p.x*.052+2.1)+.055*sin((p.x+p.y)*.23);
  }
  float surfSize(float id){return .58+.42*sin(id*2.399+1.3)*sin(id*.71);}
  // Seconds since the last crest passed, and the number of that crest.
  vec2 surfPhaseAt(float shore,float h,float t){
    float c=t/surfPeriod+4.*sqrt(max(h,0.)+.05)/surfPeriod+shore;
    float id=floor(c);
    return vec2((c-id)*surfPeriod,id);
  }
  vec2 surfPhase(vec2 p,float h,float t){
    return surfPhaseAt(alongshore(p),h,t);
  }
  float surfHeight(vec2 wave,float h){
    float zone=smoothstep(3.6,1.25,h)*smoothstep(.02,.62,h);
    if(zone<=0.)return 0.;
    float rise=smoothstep(surfPeriod-.92,surfPeriod,wave.x);
    return zone*.33*(surfSize(wave.y)*exp(-wave.x*1.35)+surfSize(wave.y+1.)*rise*rise*rise)-zone*.045;
  }
  // Height of the sheet that runs up the sand, and the damp line it leaves.
  float swash(vec2 wave){
    float t=wave.x;
    return surfSize(wave.y)*.56*(1.-exp(-t*2.1))*exp(-t*.56)*(1.-t/surfPeriod);
  }
  float dampLine(vec2 wave){
    float t=wave.x;
    float now=t<.75?swash(wave):surfSize(wave.y)*.292*exp(-(t-.75)*.085);
    return max(now,surfSize(wave.y-1.)*.292*exp(-(t+surfPeriod-.75)*.085));
  }
  float seaLevel(vec2 p,float h,float t){
    float y=swellHeight(p,t,h);
    if(h<3.6){
      float shore=alongshore(p);
      y+=surfHeight(surfPhaseAt(shore,h,t),h);
      if(h<.8)y+=swash(surfPhaseAt(shore,0.,t))*smoothstep(.8,0.,h);
    }
    return y;
  }
`
