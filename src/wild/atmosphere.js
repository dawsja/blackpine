import * as T from 'three'
import {rng,smooth} from './land.js'
import {weatherAt} from './weather.js'
import {snowCover} from './winter.js'

const {cos,sin,max,sqrt,PI}=Math
const uniform=value=>({value})
const color=value=>new T.Color(value)
const noon=color(0xffe9cd),gold=color(0xff8b44),moon=color(0x91baff)
const skyDay=color(0xe0efff),skyNight=color(0x809bc9),storm=color(0xb3c6d4)
const horizonDay=color(0x98adbf),horizonDusk=color(0xe79b77),horizonNight=color(0x172940)
const grey=color(0x8798a5),coal=color(0x142233)
const soil=color(0x9f947a),coolSoil=color(0x6e7c90)
const mirror=color(0xffdbb2)
export function atmosphere(maps,scene){
  // Seamless, filtered noise octaves in the cloud plane. The weather
  // front changes coverage and optical depth while the wind advects it.
  const random=rng(74122)
  const noiseBytes=new Uint8Array(256*256)
  for(let i=0;i<noiseBytes.length;i++)noiseBytes[i]=random()*256
  const tex=new T.DataTexture(noiseBytes,256,256,T.RedFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true;tex.needsUpdate=true
  const u=maps.air={
    skyNoise:uniform(tex),skyClock:uniform(0),skyDay:uniform(1),skyDusk:uniform(0),skyNight:uniform(0),
    cover:uniform(0),wet:uniform(0),shower:uniform(0),skyHaze:uniform(scene.fog.color),
    strike:uniform(new T.Vector4(0,0,-1,0)),solar:uniform(new T.Vector3()),lunar:uniform(new T.Vector3()),keyDir:uniform(new T.Vector3()),
    beam:uniform(new T.Color()),bounce:uniform(new T.Color())
  }
  return u
}

export function createClimate(scene,camera,sun,fill,maps,forest,state){
  const u=maps.air,w=state.weather={},lastDir=new T.Vector3(0,-1,0)
  let shadowAt=-1,lastTime=-1,brightness=0
  const lamps=new T.SpotLight(0xffebc2,0,58,.52,.68,1.62)
  scene.add(lamps,lamps.target)
  const skyCast=new T.Color(),overcast=new T.Color(),tint=new T.Color(),bolt=new T.Color(.62,.7,.95)
  const look=new T.Vector3()
  function update(){
    const t=state.time
    weatherAt(t,state.weatherSeed,w)
    const {day,night,dusk,cloud,rain,elevation,azimuth}=w
    const dt=t-lastTime
    lastTime=t
    const sunDir=u.solar.value,moonDir=u.lunar.value,dir=u.keyDir.value
    const horizontal=sqrt(max(0,1-elevation*elevation))
    sunDir.set(horizontal*sin(azimuth),elevation,-horizontal*cos(azimuth))
    moonDir.copy(sunDir).negate().applyAxisAngle(up,.34)
    dir.copy(elevation>-.06?sunDir:moonDir)
    dir.y=max(.055,dir.y);dir.normalize()
    u.skyClock.value=t;u.skyDay.value=day;u.skyNight.value=night;u.skyDusk.value=dusk
    u.cover.value=cloud;u.wet.value=w.wet;u.shower.value=rain
    const sunlight=smooth(-.048,.067,elevation)*(.56+.44*smooth(0,.45,elevation))
    sun.intensity=(3.52*sunlight+night*.68)*(1-.962*cloud)
    sun.color.copy(noon).lerp(gold,dusk).lerp(moon,night)
    u.beam.value.copy(sun.color).multiplyScalar(sun.intensity/3.5)
    fill.color.copy(skyNight).lerp(skyDay,day).lerp(storm,cloud*.65)
    fill.groundColor.copy(coolSoil).lerp(soil,day*(1-cloud*.72))
    fill.intensity=(.414+day*1.286)*(1-.19*rain+.14*cloud)
    scene.environmentIntensity=(.073+day*.57)*(1-.47*cloud)
    skyCast.copy(horizonDay).lerp(horizonDusk,dusk*.87)
    overcast.copy(coal).lerp(grey,day)
    scene.fog.color.copy(horizonNight).lerp(skyCast,day).lerp(overcast,cloud*.92)
    scene.fog.density=(.00136-.00051*smooth(35,224,camera.position.y))*(1+.44*dusk+.55*cloud+2.74*rain+.19*night)
    const cold=snowCover(camera.position.x,camera.position.z)
    fill.groundColor.lerp(storm,cold*day*.71)
    scene.fog.color.lerp(overcast,cold*.36)
    scene.fog.density*=1+cold*(.19+rain*.97)
    u.bounce.value.copy(skyNight).lerp(skyDay,day).lerp(mirror,.44*dusk).lerp(storm,.5*cloud)
      .multiplyScalar((.168+.886*day)*(1-.43*cloud))
    u.strike.value.w=w.flash
    if(w.flash){
      const a=w.strike*2.399
      u.strike.value.set(sin(a),w.strike*13.7%256,cos(a),w.flash)
      const f=w.flash*(1-.55*day)
      fill.intensity+=1.25*f
      scene.fog.color.lerp(bolt,.07*f)
      u.bounce.value.add(tint.copy(bolt).multiplyScalar(.5*f))
    }
    forest.distant.color.copy(u.bounce.value)
    forest.wind.value=w.wind
    forest.transmission.value=.011+.08*day*(1-.55*cloud)
    // Aim outside the hood on a grade. A shoulder lamp follows the
    // player's line of sight on foot. Both fade in through dusk.
    const car=state.vehicle,foot=state.phase==='ground'
    const automatic=1-smooth(-.058,.106,elevation)
    const power=state.lamp==null?automatic:Number(state.lamp)
    const target=car||foot?power:0
    brightness=dt<0||dt>1?target:brightness+(target-brightness)*(1-Math.exp(-dt*12))
    state.lit=brightness>.3
    if(brightness>0){
      lamps.distance=car?68:34
      lamps.decay=car?1.27:1.07
      lamps.angle=car?.54:.515
      lamps.penumbra=car?.74:.82
      lamps.intensity=(car?73:14.4)*brightness
      lamps.color.setHex(car?0xffeac4:0xfff1dc)
      if(car){
        look.set(-sin(car.yaw),-.052+car.pitch,-cos(car.yaw))
        lamps.position.set(car.x,car.y+.94,car.z).addScaledVector(look,2.21)
        lamps.target.position.copy(lamps.position).addScaledVector(look,21)
      }else{
        camera.getWorldDirection(look)
        lamps.position.copy(camera.position)
        lamps.position.y-=.081
        lamps.target.position.copy(lamps.position).addScaledVector(look,17)
        lamps.target.position.y-=.91
      }
    }else if(lamps.intensity!==0){
      lamps.intensity=0
    }
    // Avoid moving shadow texels every frame. Keep the shadow projector
    // and its light aligned, including after a restore or a time jump.
    const changed=t<shadowAt||lastDir.distanceToSquared(dir)>.000025||shadowAt<0
    if(changed){lastDir.copy(dir);shadowAt=t}
    return changed
  }
  return {update}
}
const up=new T.Vector3(0,1,0)

export const skyFragment=`
uniform sampler2D clouds,skyNoise;
uniform vec3 solar,lunar,skyHaze;
uniform vec4 strike;
uniform float skyDay,skyDusk,skyNight,cover,skyClock,shower;
varying vec3 vDir;
float noise(vec2 q){return texture2D(skyNoise,q/256.).r;}
float hash(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float stars(vec3 d){
  vec3 p=d*265.;
  float k=hash(floor(p));
  float core=length(fract(p)-.5);
  return smoothstep(.95,1.,k)*(1.-smoothstep(.055,.306,core))*(.9+.1*sin(skyClock*1.83+345.*k));
}
void main(){
  vec3 d=normalize(vDir);
  if(d.y<-.022&&strike.w<=.001){gl_FragColor=vec4(skyHaze,1.);return;}
  float y=max(0.,d.y);
  vec3 photo=vec3(0.);
  if(skyDay>.001||skyDusk>.001){
    float u=atan(d.x,-d.z)/6.283185+.704+skyClock*.000063;
    float v=min(.995,.719+asin(y)*.176);
    photo=textureLod(clouds,vec2(u,v),.34).rgb;
  }
  vec2 q=d.xz/(.095+y)*1.78+vec2(-.026,.011)*skyClock;
  float n=noise(q)*.47+noise(q*2.16+10.)*.25+noise(q*4.31+vec2(.031*skyClock,5.))*.15;
  float lo=.74-cover*.72,hi=.97-cover*.80;
  if(skyDusk>.001||strike.w>.001||cover>.22||(n+.13>lo&&n<hi)){
    n+=noise(q*9.7)*.083+noise(q*22.)*.047;
  }
  float layer=smoothstep(lo,hi,n);
  float cloud=max(layer,cover*cover*.82);
  float light=max(0.,dot(d,solar));
  float mist=exp(-y*3.4);
  vec3 high=mix(vec3(.004,.011,.034),vec3(.055,.136,.293),mist);
  vec3 dark=high*.21+vec3(.001,.002,.006);
  if(skyNight>.001){
    float moonlight=max(0.,dot(d,lunar));
    dark+=vec3(.69,.81,1.)*stars(d)*skyNight*.84;
    float disk=length(d-lunar);
    dark+=vec3(.53,.68,1.)*(pow(moonlight,55.)*.157+(moonlight>.97?pow(moonlight,1200.)*.12:0.)+
      (1.-smoothstep(.012,.014,disk))*(1.38+.91*noise(d.xy*233.)))*skyNight;
  }
  vec3 c=mix(dark,photo*1.125,skyDay);
  vec3 amber=vec3(1.28,.316,.061);
  float glow=0.;
  if(skyDusk>.001){
    glow=pow(light,5.)*.79+pow(light,36.)*.49;
    vec3 dusk=mix(vec3(.066,.09,.196),vec3(.94,.32,.16),mist)*(.51+.87*light);
    float silver=smoothstep(.37,.67,n);
    dusk+=amber*glow*1.14;
    dusk=mix(dusk,dusk*vec3(.42,.4,.57),silver*.64);
    dusk+=amber*(1.-abs(2.*silver-1.))*mist*.29;
    c=mix(c,dusk+photo*vec3(.26,.14,.11),skyDusk*.89);
  }
  if(solar.y>-.04&&light>0.){
    vec3 sunColor=mix(vec3(1.,.91,.74),vec3(1.,.52,.168),skyDusk);
    float halo=.45*pow(light,25.);
    if(light>.96)halo+=1.86*pow(light,395.)+(light>.996?16.*pow(light,10500.):0.);
    c+=sunColor*halo*smoothstep(-.04,.012,solar.y);
  }
  vec3 overcast=mix(vec3(.011,.02,.039),vec3(.48,.553,.64),skyDay);
  overcast*=.38+1.05*(1.-n)+mist*.22-.259*shower;
  if(skyDusk>.001)overcast+=skyDusk*amber*glow*.31;
  c=mix(c,overcast,cloud);
  c=mix(skyHaze,c,smoothstep(-.026,.146,y+d.y*.19));
  if(strike.w>.001){
    // The cloud base glows around the strike, brightest where it is thin.
    float toward=max(0.,dot(normalize(d.xz+1e-5),strike.xz));
    c+=vec3(.5,.63,.95)*strike.w*(.1+cloud*(1.5-1.25*n)*(.12+.88*pow(toward,7.))*exp(-y*1.5))*.62;
    if(toward>.94&&y<.4){
      float path=(noise(vec2(y*17.,strike.y))-.5)*.19+(noise(vec2(y*71.,strike.y+9.))-.5)*.034+(noise(vec2(y*310.,strike.y+31.))-.5)*.008;
      float off=abs(dot(d.xz,vec2(-strike.z,strike.x))-path);
      c+=vec3(.78,.87,1.)*strike.w*(.0011/(off+.0006)+.05*exp(-off*34.))*(1.-smoothstep(.2,.4,y));
    }
  }
  gl_FragColor=vec4(c,1.);
}`
