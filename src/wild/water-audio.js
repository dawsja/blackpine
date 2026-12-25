// Generated water sounds. Nothing here touches the page, so a worker can
// render them while the valley loads.
const rate=32000
const {sin,cos,tan,exp,min,max,floor,abs}=Math
const clamp=x=>min(1,max(0,x))

// Realistic broadband water acoustics: pink-tilted noise + trapezoidal TPT SVF
// swept resonances + micro-impulse droplet scatter (zero rising sine chirps).
export const waterClipNames=[
  'surfSwell','surfWash','surfFoam','underwater','swimWake',
  'wadeShallow0','wadeShallow1','wadeShallow2','wadeShallow3',
  'wadeDeep0','wadeDeep1','wadeDeep2','wadeDeep3',
  'plunge0','plunge1','plunge2',
  'swimEntry0','swimEntry1','swimEntry2','swimEntry3',
  'swimPull0','swimPull1','swimPull2','swimPull3',
  'swimTread0','swimTread1','swimTread2',
  'waterHit0','waterHit1',
  'splash0','splash1','splash2','splash3'
]

const waterSeedMap={}
for(let i=0;i<waterClipNames.length;i++)waterSeedMap[waterClipNames[i]]=91471+i*7919

function makeWaterEngine(sampleRate,seedInit){
  let seed=seedInit>>>0
  const invSr=1/sampleRate,piInvSr=Math.PI*invSr,nyq=sampleRate*.43
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648)-1
  const rnd01=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  // Paul Kellet 3-pole pinking filter (-3 dB/oct broadband natural water tilt).
  function makePink(){
    let b0=0,b1=0,b2=0
    return ()=>{
      const w=rnd()
      b0=.99765*b0+w*.099046
      b1=.963*b1+w*.2965164
      b2=.57*b2+w*1.0526913
      return (b0+b1+b2+w*.1848)*.26
    }
  }
  // Swept TPT State-Variable Filter noise burst (unconditionally stable across sweeps).
  function waterBurst(buf,start,vol,dur,f0,f1,q=1.1,attack=.012,decay=4.4,lpMix=.35,hpMix=0,pinkWeight=.85){
    const p=floor(start*sampleRate),n=min(buf.length-p,floor(dur*sampleRate))
    if(n<=4||p<0||p>=buf.length)return
    const pink=makePink(),invN=1/n,k=1/max(.55,q)
    const ramp=max(1,min(n,Math.ceil(attack*sampleRate))),invRamp=1/ramp
    const fStart=min(nyq,max(28,f0)),fEnd=min(nyq,max(28,f1)),ratio=fEnd/fStart
    const fcStep=Math.pow(ratio,16*invN),tailFade=exp(-decay*invN)
    let fc=fStart,tail=1,ic1=0,ic2=0,g=tan(piInvSr*fStart),a1=1/(1+g*(g+k)),a2=g*a1,a3=g*a2
    for(let i=0;i<n;i++){
      if((i&15)===0&&i>0){
        fc*=fcStep
        g=tan(piInvSr*min(nyq,max(28,fc)))
        a1=1/(1+g*(g+k));a2=g*a1;a3=g*a2
      }
      const x=pink()*pinkWeight+rnd()*(1-pinkWeight)
      const v3=x-ic2
      const v1=a1*ic1+a2*v3
      const v2=ic2+a2*ic1+a3*v3
      ic1=2*v1-ic1;ic2=2*v2-ic2
      const hp=x-k*v1-v2
      const u=i*invN
      const atk=i<ramp?.5-.5*cos(Math.PI*i*invRamp):1
      buf[p+i]+=(v1+lpMix*v2+hpMix*hp)*vol*atk*tail*(1-u*u)
      tail*=tailFade
    }
  }
  // Scattered broadband liquid micro-impulses (falling spray & surface droplets, zero sine chirps).
  function dropletScatter(buf,start,spanDur,count,vol,fMin,fMax,power=1.4){
    for(let j=0;j<count;j++){
      const u=(j+rnd01())/count
      const t=start+Math.pow(u,power)*spanDur
      const len=.006+rnd01()*.016
      const fc=fMin*Math.pow(fMax/fMin,rnd01())
      const fcEnd=fc*(.72+rnd01()*.32)
      const q=1.8+rnd01()*1.5
      const amp=vol*(.38+.72*rnd01())*(1-.45*u)
      waterBurst(buf,t,amp,len,fc,fcEnd,q,.0018,6.5,.12,.08,.6)
    }
  }
  // Seamless equal-power loop synthesizer (eliminates click & energy dip at wrap).
  function buildLoop(duration,fill){
    const n=floor(duration*sampleRate)
    const fade=min(floor(.68*sampleRate),floor(n*.22))
    const raw=new Float32Array(n+fade)
    fill(raw)
    // Remove tiny DC bias and soft-limit safely below 0 dBFS.
    let dc=0
    for(let i=0;i<raw.length;i++){
      dc+=.0015*(raw[i]-dc)
      raw[i]=Math.tanh((raw[i]-dc)*.92)*.9
    }
    const out=new Float32Array(n)
    const invF=1/fade,halfPi=Math.PI*.5
    for(let i=0;i<fade;i++){
      const u=i*invF
      out[i]=raw[i]*sin(u*halfPi)+raw[n+i]*cos(u*halfPi)
    }
    out.set(raw.subarray(fade,n),fade)
    return out
  }
  function buildOneShot(duration,fill){
    const n=floor(duration*sampleRate)
    const out=new Float32Array(n)
    fill(out)
    let dc=0
    const tail=max(0,n-floor(.012*sampleRate)),tailLen=max(1,n-tail)
    for(let i=0;i<n;i++){
      dc+=.002*(out[i]-dc)
      let y=Math.tanh((out[i]-dc)*.94)*.9
      if(i>=tail)y*=(n-i-1)/tailLen
      out[i]=y
    }
    return out
  }
  function render(name){
    if(name==='surfSwell'){
      return buildLoop(9.6,buf=>{
        const p1=makePink(),p2=makePink()
        let ic1a=0,ic2a=0,ic1b=0,ic2b=0,mod1=0,mod2=0,drift=0
        let gA=0,a1A=0,a2A=0,a3A=0,gB=0,a1B=0,a2B=0,a3B=0
        const kA=1/.78,kB=1/.92
        for(let i=0;i<buf.length;i++){
          if((i&31)===0){
            mod1+=.012*(rnd()-mod1)
            mod2+=.026*(rnd()-mod2)
            drift+=.005*(rnd()-drift)
            const fcA=82+58*clamp(.5+mod1*1.9)
            const fcB=210+185*clamp(.5+mod2*1.8)
            gA=tan(piInvSr*fcA);a1A=1/(1+gA*(gA+kA));a2A=gA*a1A;a3A=gA*a2A
            gB=tan(piInvSr*fcB);a1B=1/(1+gB*(gB+kB));a2B=gB*a1B;a3B=gB*a2B
          }
          const x1=p1(),x2=p2()
          const v3a=x1-ic2a,v1a=a1A*ic1a+a2A*v3a,v2a=ic2a+a2A*ic1a+a3A*v3a
          ic1a=2*v1a-ic1a;ic2a=2*v2a-ic2a
          const v3b=x2-ic2b,v1b=a1B*ic1b+a2B*v3b,v2b=ic2b+a2B*ic1b+a3B*v3b
          ic1b=2*v1b-ic1b;ic2b=2*v2b-ic2b
          const swell=.78+.38*clamp(.5+drift*2.4)
          buf[i]=swell*(v2a*1.15+v1b*.62+v2b*.24)
        }
      })
    }
    if(name==='surfWash'){
      return buildLoop(8.4,buf=>{
        const p1=makePink(),p2=makePink()
        let ic1a=0,ic2a=0,ic1b=0,ic2b=0,gran=0,mA=0,mB=0
        let gA=0,a1A=0,a2A=0,a3A=0,gB=0,a1B=0,a2B=0,a3B=0
        const kA=1/.85,kB=1/1.05
        for(let i=0;i<buf.length;i++){
          if((i&15)===0){
            gran+=.045*(rnd()-gran)
            mA+=.015*(rnd()-mA)
            mB+=.022*(rnd()-mB)
            const fcA=380+460*clamp(.5+mA*2.1)
            const fcB=1250+1150*clamp(.5+mB*2.0)
            gA=tan(piInvSr*fcA);a1A=1/(1+gA*(gA+kA));a2A=gA*a1A;a3A=gA*a2A
            gB=tan(piInvSr*fcB);a1B=1/(1+gB*(gB+kB));a2B=gB*a1B;a3B=gB*a2B
          }
          const x1=p1(),x2=p2()
          const v3a=x1-ic2a,v1a=a1A*ic1a+a2A*v3a,v2a=ic2a+a2A*ic1a+a3A*v3a
          ic1a=2*v1a-ic1a;ic2a=2*v2a-ic2a
          const v3b=x2-ic2b,v1b=a1B*ic1b+a2B*v3b,v2b=ic2b+a2B*ic1b+a3B*v3b
          ic1b=2*v1b-ic1b;ic2b=2*v2b-ic2b
          // Rolling frothy granulation (breaking whitewater texture).
          const churn=.74+.48*clamp(.5+gran*2.8)
          buf[i]=(v1a*.92+v2a*.32+v1b*.56)*churn
        }
      })
    }
    if(name==='surfFoam'){
      return buildLoop(6.8,buf=>{
        const p1=makePink()
        let ic1=0,ic2=0,ic1f=0,ic2f=0,shimmer=0,fizz=0
        let g1=0,a11=0,a21=0,a31=0,g2=0,a12=0,a22=0,a32=0
        const k1=1/.75,k2=1/1.25
        for(let i=0;i<buf.length;i++){
          if((i&15)===0){
            shimmer+=.024*(rnd()-shimmer)
            fizz+=.14*(rnd()-fizz)
            const fc1=2400+1450*clamp(.5+shimmer*2.1)
            const fc2=4400+1900*clamp(.5+fizz*1.6)
            g1=tan(piInvSr*fc1);a11=1/(1+g1*(g1+k1));a21=g1*a11;a31=g1*a21
            g2=tan(piInvSr*min(nyq,fc2));a12=1/(1+g2*(g2+k2));a22=g2*a12;a32=g2*a22
          }
          const x=p1()*.75+rnd()*.25
          const v3a=x-ic2,v1a=a11*ic1+a21*v3a,v2a=ic2+a21*ic1+a31*v3a
          ic1=2*v1a-ic1;ic2=2*v2a-ic2
          const v3b=x-ic2f,v1b=a12*ic1f+a22*v3b,v2b=ic2f+a22*ic1f+a32*v3b
          ic1f=2*v1b-ic1f;ic2f=2*v2b-ic2f
          const effervesce=.78+.42*abs(fizz)
          buf[i]=(v1a*.72+v1b*.48)*effervesce
        }
      })
    }
    if(name==='underwater'){
      return buildLoop(5.2,buf=>{
        const p1=makePink()
        let ic1=0,ic2=0,drift=0,g=0,a1=0,a2=0,a3=0
        const k=1/.85
        for(let i=0;i<buf.length;i++){
          if((i&31)===0){
            drift+=.008*(rnd()-drift)
            const fc=65+95*clamp(.5+drift*2.4)
            g=tan(piInvSr*fc);a1=1/(1+g*(g+k));a2=g*a1;a3=g*a2
          }
          const x=p1()
          const v3=x-ic2,v1=a1*ic1+a2*v3,v2=ic2+a2*ic1+a3*v3
          ic1=2*v1-ic1;ic2=2*v2-ic2
          buf[i]=v2*1.45+v1*.35
        }
      })
    }
    if(name==='swimWake'){
      return buildLoop(4.6,buf=>{
        const p1=makePink(),p2=makePink()
        let ic1a=0,ic2a=0,ic1b=0,ic2b=0,lap=0,swirl=0
        let gA=0,a1A=0,a2A=0,a3A=0,gB=0,a1B=0,a2B=0,a3B=0
        const kA=1/.95,kB=1/1.2
        for(let i=0;i<buf.length;i++){
          if((i&15)===0){
            lap+=.018*(rnd()-lap)
            swirl+=.035*(rnd()-swirl)
            const fcA=230+290*clamp(.5+lap*2.3)
            const fcB=920+980*clamp(.5+swirl*2.1)
            gA=tan(piInvSr*fcA);a1A=1/(1+gA*(gA+kA));a2A=gA*a1A;a3A=gA*a2A
            gB=tan(piInvSr*fcB);a1B=1/(1+gB*(gB+kB));a2B=gB*a1B;a3B=gB*a2B
          }
          const x1=p1(),x2=p2()
          const v3a=x1-ic2a,v1a=a1A*ic1a+a2A*v3a,v2a=ic2a+a2A*ic1a+a3A*v3a
          ic1a=2*v1a-ic1a;ic2a=2*v2a-ic2a
          const v3b=x2-ic2b,v1b=a1B*ic1b+a2B*v3b,v2b=ic2b+a2B*ic1b+a3B*v3b
          ic1b=2*v1b-ic1b;ic2b=2*v2b-ic2b
          buf[i]=(v1a*.75+v2a*.45+v1b*.44)*(.76+.42*clamp(.5+lap*2.6))
        }
      })
    }
    if(name.startsWith('wadeShallow')||name.startsWith('splash')){
      return buildOneShot(.5,buf=>{
        const tilt=.9+rnd01()*.2
        // Boot surface break + bow wake slosh + crisp scattered surface spray.
        waterBurst(buf,0,.82,.11,135*tilt,340*tilt,1.0,.008,5.8,.75,0,.92)
        waterBurst(buf,.014,1.08,.24,360*tilt,1180*tilt,1.25,.018,4.6,.22,.05,.82)
        waterBurst(buf,.065,.78,.28,940*tilt,340*tilt,1.1,.028,4.1,.28,.04,.85)
        waterBurst(buf,.028,.42,.26,1850*tilt,4200*tilt,.9,.025,5.2,0,.12,.7)
        dropletScatter(buf,.042,.38,20,.34,1150,5600,1.45)
      })
    }
    if(name.startsWith('wadeDeep')){
      return buildOneShot(.66,buf=>{
        const tilt=.9+rnd01()*.2
        // Heavy thigh/waist submerged displacement + churning eddy wake + trailing drops.
        waterBurst(buf,0,.96,.24,78*tilt,220*tilt,.92,.024,4.0,.9,0,.95)
        waterBurst(buf,.032,1.12,.38,230*tilt,710*tilt,1.2,.038,3.6,.48,0,.88)
        waterBurst(buf,.11,.84,.42,580*tilt,210*tilt,1.15,.046,3.4,.42,.02,.88)
        waterBurst(buf,.06,.38,.36,1250*tilt,2900*tilt,.95,.05,4.3,0,.08,.75)
        dropletScatter(buf,.10,.48,16,.26,750,3900,1.35)
      })
    }
    if(name.startsWith('plunge')){
      return buildOneShot(1.24,buf=>{
        const tilt=.92+rnd01()*.16
        // 1. Heavy body cavitation impact thump (strictly falling low-end, zero upward chirp).
        waterBurst(buf,0,1.25,.19,210*tilt,48*tilt,.95,.006,4.8,1.05,0,.96)
        // 2. Crown splash explosion (wideband turbulent plume).
        waterBurst(buf,.012,1.22,.36,290*tilt,1950*tilt,1.1,.014,4.2,.32,.06,.82)
        waterBurst(buf,.024,.88,.44,1100*tilt,4600*tilt,.95,.022,4.5,.06,.14,.72)
        // 3. Secondary cavity collapse ("ploom" body refilling beneath surface).
        waterBurst(buf,.18,.98,.48,135*tilt,390*tilt,1.18,.052,3.7,.72,0,.9)
        waterBurst(buf,.30,.72,.52,360*tilt,115*tilt,1.05,.06,3.4,.62,0,.92)
        // 4. Falling water curtain & bubbly settling foam.
        waterBurst(buf,.24,.48,.74,1150*tilt,3400*tilt,.85,.085,3.2,.05,.09,.78)
        dropletScatter(buf,.22,.92,34,.36,680,5200,1.38)
      })
    }
    if(name.startsWith('swimEntry')){
      return buildOneShot(.30,buf=>{
        const tilt=.92+rnd01()*.18
        // Clean hand slice into surface + brisk light spray scatter.
        waterBurst(buf,0,.88,.14,1250*tilt,390*tilt,1.28,.007,5.4,.28,.06,.82)
        waterBurst(buf,.012,.58,.18,420*tilt,1450*tilt,1.1,.016,4.9,.22,.05,.8)
        dropletScatter(buf,.022,.23,11,.28,1350,5500,1.35)
      })
    }
    if(name.startsWith('swimPull')){
      return buildOneShot(.58,buf=>{
        const tilt=.92+rnd01()*.16
        // Submerged catch & powerful hydraulic arm sweep + soft wake foam.
        waterBurst(buf,0,.95,.34,105*tilt,340*tilt,1.0,.068,3.6,.88,0,.95)
        waterBurst(buf,.075,1.02,.42,350*tilt,130*tilt,1.08,.055,3.5,.62,0,.92)
        waterBurst(buf,.045,.74,.38,290*tilt,1020*tilt,1.15,.062,3.9,.25,.02,.85)
        waterBurst(buf,.11,.34,.34,980*tilt,2850*tilt,.9,.075,4.2,0,.06,.78)
        dropletScatter(buf,.16,.34,8,.18,900,3600,1.3)
      })
    }
    if(name.startsWith('swimTread')){
      return buildOneShot(.54,buf=>{
        const tilt=.93+rnd01()*.14
        // Calm figure-8 underwater sculling swirl & soft surface lap.
        waterBurst(buf,0,.64,.36,125*tilt,360*tilt,.95,.095,3.4,.75,0,.94)
        waterBurst(buf,.09,.56,.38,340*tilt,150*tilt,1.02,.08,3.3,.52,0,.92)
        waterBurst(buf,.05,.24,.32,580*tilt,1650*tilt,.95,.085,4.1,.08,.02,.84)
      })
    }
    if(name.startsWith('waterHit')){
      return buildOneShot(.54,buf=>{
        const tilt=.92+rnd01()*.16
        // Crisp projectile surface crack + tight jet plume + rapid droplet scatter.
        waterBurst(buf,0,1.15,.08,2400*tilt,540*tilt,1.15,.0015,6.8,.3,.14,.72)
        waterBurst(buf,.006,.92,.18,320*tilt,1650*tilt,1.2,.008,5.1,.45,.04,.84)
        waterBurst(buf,.04,.55,.26,1100*tilt,3600*tilt,.95,.024,4.6,.08,.1,.75)
        dropletScatter(buf,.045,.42,15,.34,1100,5600,1.45)
      })
    }
    return new Float32Array(1)
  }
  return {render}
}

export function renderWaterSample(name,sampleRate=rate){
  const seed=waterSeedMap[name]??91471
  return makeWaterEngine(sampleRate,seed).render(name)
}
