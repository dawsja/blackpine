// Mono source material. Rendering has no dependency on Web Audio or the game.
const rate=32000,tau=2*Math.PI
const {abs,cos,exp,hypot,max,min,round,sin,sqrt,tan,tanh}=Math
const clamp=x=>max(0,min(1,x))
const smooth=x=>{const u=clamp(x);return u*u*(3-2*u)}

const fieldClips={
  meleeHeavy:.38,meleeBlock:.26,meleeParry:.34,meleeShove:.24,logSnap:.42,wallChop:.36,chopAxe:.34,
  mineDrip:.65,mineCreak:1.25,mineBed:8.6
}
const seconds={
  drawerOpen:.86,cabinetLatch:.94,metalTrunk:1.17,boltCut:.91,shovelDig:1.06,paperNote:.85,pencilMark:.52,
  fireIgnite:6.2,meatSizzle:2.24,potBoil:2.65,waterPour:1.79,clothRip:.65,bowDraw:.62,
  bowRelease:.29,arrowHit:.26,flareStrike:2.33,fuelSiphon:2.71,engineCrankFail:1.64,wrenchRepair:1.13,
  carHorn:1.23,tinAlarm:2.07,chainsawRev:2.38,sawmillLoop:5.44,generatorLoop:4.8,
  radioStatic:3.64,eltPing:1.86,distantHorde:8.8,chamber:.36,thermalClick:.27,
  arrowHitFlesh:.25,arrowHitStone:.29,arrowHitMetal:.35,arrowHitSoil:.25,
  ...fieldClips
}
export const SURVIVAL_CLIP_NAMES=Object.freeze(Object.keys(seconds))
// Relative limb tuning, tab pressure and vane flutter for each release.
const bowTakes=[[1,1,113],[.971,1.08,124],[1.028,.92,103]]

// These takes have an attack and a release when played once. In a loop the
// stove skips the match, and opening the receiver only opens squelch once.
const sustain={fireIgnite:1.52,radioStatic:.81,distantHorde:1.82}
const release=.28
const continuous=name=>name.endsWith('Loop')||name==='mineBed'

function finish(raw,name,sr,n){
  let dc=0,start=0,end=n
  const highpass=1-exp(-tau*21/sr),loop=continuous(name)
  for(let i=0;i<raw.length;i++){
    dc+=highpass*(raw[i]-dc)
    raw[i]-=dc
  }
  if(loop||sustain[name]){
    if(loop){
      // Leave a pre-roll and choose a quiet zero crossing within it. The
      // bed keeps running at full level across the entire boundary.
      start=round(.65*sr)
      let best=Infinity
      for(let i=round(.65*sr);i<round(.9*sr);i++){
        if(raw[i]*raw[i-1]>0)continue
        const step=abs(raw[i]-raw[i-1])
        if(step<best){best=step;start=i}
      }
      end=start+n
    }else{
      start=round(sustain[name]*sr)
      end=n-round(release*sr)
    }
    // Equal-power overlap into the audio immediately preceding loopStart.
    // Continue from there through the tail for uninterrupted one-shot play.
    const fade=round(.46*sr)
    for(let i=-fade;i<0;i++){
      const phase=smooth(1+i/fade)*tau*.25
      raw[end+i]=raw[end+i]*cos(phase)+raw[start+i]*sin(phase)
    }
    if(!loop)raw.copyWithin(end,start,start+n-end)
  }
  const out=loop?raw.slice(start,end):raw
  let peak=0,power=0
  for(let i=0;i<n;i++){
    peak=max(peak,abs(out[i]))
    power+=out[i]*out[i]
  }
  // Retain the crest factor of short impacts and tame loud sustained beds.
  const field=Object.hasOwn(fieldClips,name)
  // Keep the sub-millisecond edges linear. The recorded contact is mixed
  // later, so leave peak headroom here instead of driving a soft clipper.
  const trim=min((field?.8:1.56)/peak,.16/sqrt(power/n))
  const ramp=max(1,round((field?.00016:.001)*sr)),tail=round((sustain[name]?.24:.018)*sr)
  for(let i=0;i<n;i++){
    let v=field?out[i]*trim:.94*tanh(out[i]*trim)
    if(!loop){
      if(i<ramp)v*=smooth(i/ramp)
      if(i>=n-tail)v*=smooth((n-1-i)/tail)
    }
    out[i]=v
  }
  out[0]=out[n-1]=0
  return out
}

export function renderSurvivalSample(name,sampleRate=rate,take=0){
  const id=SURVIVAL_CLIP_NAMES.indexOf(name)
  if(id<0)return new Float32Array(1)
  const sr=sampleRate,n=round(seconds[name]*sr)
  const raw=new Float32Array(n+(continuous(name)?sr:0)),duration=raw.length/sr
  const bow=name==='bowDraw'||name==='bowRelease'
  const variant=bow||Object.hasOwn(fieldClips,name)?(take>>>0)%3:0
  const pitch=[1,.941,1.064][variant],pace=[1,1.061,.947][variant]
  let seed=97171+id*7919+variant*13933
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const noise=()=>2*rand()-1

  // Swept band-pass noise. Normalize the filter bandwidth so a gravel
  // scrape can move from the body of the blade to its edge without a jump.
  function band(at,len,level,from,to=from,q=.9,attack=.003,decay=3.6){
    const p=round(at*sr),count=min(raw.length-p,round(len*sr))
    if(count<2)return
    const rise=max(1,attack*sr),fall=min(.09*sr,count*.28),k=1/q
    const step=(to/from)**(16/count),damp=exp(-decay/count)
    let hz=from,ic1=0,ic2=0,a1,a2,a3,gain
    for(let i=0;i<count;i++){
      if((i&15)===0){
        const g=tan(Math.PI*min(.43,hz/sr))
        a1=1/(1+g*(g+k));a2=g*a1;a3=g*a2
        gain=.54*sqrt(k/a2)
        hz*=step
      }
      const x=noise()-ic2,v1=a1*ic1+a2*x,v2=ic2+a2*ic1+a3*x
      ic1=2*v1-ic1;ic2=2*v2-ic2
      raw[p+i]+=level*gain*v1*min(1,i/rise,(count-1-i)/fall)
      level*=damp
    }
  }

  // A short pressure impulse excites a damped structural mode. Stack
  // different modes and decay times for the mass, shell and loose fittings.
  function mode(at,len,level,hz){
    if(hz>.44*sr)return
    const p=round(at*sr),count=min(raw.length-p,round(len*sr))
    const r=exp(-6/(len*sr)),theta=tau*hz/sr,a=2*r*cos(theta),b=r*r
    let y=0,prev=-level*sin(theta)
    for(let i=0;i<count;i++){
      const v=a*y-b*prev
      raw[p+i]+=y
      prev=y;y=v
    }
  }
  // A short compression impulse drops in pitch as the load comes off.
  // Settle independently of the decay so only the first few cycles bend.
  function thump(at,len,level,from,to,settle){
    const p=round(at*sr),count=round(len*sr),drop=exp(-3.6/(settle*sr)),decay=exp(-5/count)
    let phase=0,bend=from-to
    for(let i=0;i<count;i++){
      raw[p+i]+=level*sin(phase)*min(1,i/(.0015*sr),(count-1-i)/(.006*sr))
      phase+=tau*(to+bend)/sr
      bend*=drop;level*=decay
    }
  }
  // Soft contact surfaces absorb the sharp leading edge of each grain.
  function soften(hz){
    const k=1-exp(-tau*hz/sr)
    let a=0,b=0
    for(let i=0;i<raw.length;i++){
      a+=k*(raw[i]-a);b+=k*(a-b)
      raw[i]=b
    }
  }
  function wood(at,v,hz){
    band(at,.083,v,1360,290,.84,.0007,5)
    band(at+.003,.147,.8*v,225,103,1.4,.002,4)
    mode(at,.162,.58*v,hz)
    mode(at,.097,.33*v,hz*2.73)
    mode(at,.063,.16*v,hz*5.13)
  }
  function metal(at,v,hz,len=.24){
    band(at,.042,1.36*v,5300,1300,.88,.0005,5)
    band(at+.002,.082,.72*v,890,320,1.2,.001,5)
    mode(at,len,.48*v,hz)
    mode(at,len*.74,.3*v,hz*2.42)
    mode(at,len*.62,.18*v,hz*3.94)
    mode(at,len*.43,.13*v,hz*6.16)
  }
  function grains(at,len,count,v,lo,hi,life=.026,q=1.1){
    for(let i=0;i<count;i++){
      const t=at+len*rand(),hz=lo*(hi/lo)**rand()
      band(t,life*(.45+rand()),v*(.16+.84*rand()**2),hz,hz*(.67+.41*rand()),q,.0007,4)
    }
  }
  // One contact per slip, tooth, reed closure or combustion stroke.
  // Jitter the timing and impulse energy separately, in seconds at any rate.
  function train(at,len,frequency,jitter,hit){
    for(let t=at;t<at+len;){
      const u=(t-at)/len,hz=frequency(u)
      hit(t,u,hz,1+.18*noise())
      t+=(1+jitter*noise())/hz
    }
  }
  function strain(at,len,v,hz,speed){
    band(at,len,.35*v,hz*2.1,hz*3.8,1.7,.04,.55)
    train(at,len,u=>speed*(.56+.87*u+.17*sin(17*u)),.26,(t,u,f,w)=>{
      const a=v*w*(.35+.65*sin(Math.PI*u))*(.73+.27*cos(u*29))
      mode(t,.036,a,hz*(.91+.27*u))
      mode(t,.023,.56*a,hz*2.53)
      band(t,.025,.76*a,hz*4.8,hz*1.5,1.6,.0008,4.6)
    })
  }
  // A displaced tripwire loses its high partials with each
  // round trip. A short irregular pluck excites the whole delay line.
  function pluck(at,len,v,hz){
    const p=round(at*sr),period=round(sr/hz),count=round(len*sr)
    const line=new Float32Array(period)
    for(let i=0;i<period;i++)line[i]=noise()
    let prev=0
    const damp=exp(-4*period/count)
    for(let i=0;i<count;i++){
      const k=i%period,wave=(line[k]+prev)*.5
      prev=line[k];line[k]=wave*damp
      raw[p+i]+=v*wave*min(1,i/12,(count-1-i)/period)
    }
  }
  function bubbles(at,len,count,v,hz){
    for(let i=0;i<count;i++){
      const t=at+len*rand(),f=hz*(.62+rand()**2*3.4)
      const a=v*(.3+.7*rand()),life=.015+15/f
      band(t,life,a,f,f*1.38,4+rand()*4,.0016,3.3)
      band(t+.003,.021,a*.51,f*3.2,f*1.37,1.3,.001,4.6)
    }
  }

  switch(name){
    case 'drawerOpen':
      wood(.006,.64,182)
      band(.048,.51,.86,164,315,1,.088,.35)
      band(.07,.47,.39,580,1480,1.2,.055,.55)
      strain(.093,.4,.25,278,48)
      grains(.07,.4,43,.34,440,2570)
      wood(.521,1.16,137);wood(.575,.48,191)
      for(const t of [.125,.23,.497,.553,.592,.66])metal(t,.23,810+350*rand(),.13)
      break
    case 'cabinetLatch':
      metal(.008,.68,896,.11);wood(.037,.72,226)
      strain(.085,.35,.48,468,88);strain(.41,.29,.33,502,58)
      band(.124,.59,.19,121,212,1,.14,.35)
      wood(.704,.44,188);metal(.727,.36,1180,.133)
      break
    case 'metalTrunk':
      metal(.008,.88,483);metal(.075,1.15,672)
      mode(.076,.38,.46,108)
      band(.115,.71,.76,119,208,1.9,.146,.68)
      strain(.156,.62,.41,235,72)
      metal(.812,.88,237,.35);metal(.896,.47,720)
      break
    case 'boltCut':
      metal(.004,.4,847,.145)
      strain(.055,.304,.5,642,43)
      band(.12,.25,.52,520,2550,2.4,.18,0)
      band(.36,.071,2.1,6940,620,.69,.0005,5.5)
      metal(.362,1.23,586,.22);wood(.372,.77,218)
      metal(.55,.83,1343,.31);metal(.637,.42,925);metal(.695,.23,1439,.19)
      break
    case 'shovelDig':
      band(.003,.225,1.24,270,74,1.2,.01,3)
      metal(.022,.52,557,.168)
      band(.033,.355,.9,2420,430,1.3,.038,1.86)
      grains(.02,.29,72,.72,530,6200,.047)
      band(.362,.354,.56,240,1060,.85,.094,1.25)
      band(.604,.391,.92,447,121,.93,.041,3)
      grains(.628,.354,54,.55,243,4100,.05)
      break
    case 'paperNote':
      for(const [at,len,v] of [[.006,.17,.69],[.121,.32,1],[.41,.26,.84],[.65,.14,.41]]){
        band(at,len,v,1330,3650,.84,len*.25,1.44)
        band(at+.015,len*.78,.59*v,455,234,1.6,.016,2)
        grains(at,len,24,.93*v,1770,8200,.021)
        band(at+len*.54,.055,.89*v,3880,630,.83,.001,4.2)
      }
      break
    case 'pencilMark':
      for(const [at,len] of [[.002,.091],[.105,.164],[.321,.136]]){
        band(at,len,.54,1750,3310,1.82,.016,.39)
        band(at,len,.45,6360,3500,1.42,.012,.68)
        mode(at,.039,.18,732)
        grains(at,len,28,.86,2280,7650,.009)
      }
      break
    case 'fireIgnite':
      band(.006,.118,1.42,1680,7120,1.24,.019,1.43)
      grains(.009,.093,42,1.17,1380,9150,.016)
      band(.098,.59,1.08,2190,420,.83,.04,2.39)
      band(.146,.84,.92,395,86,.78,.093,2.46)
      // Under the match, a continuous draft and pockets of resin popping.
      band(.21,duration-.21,.23,147,121,.89,.48,0)
      band(.25,duration-.25,.09,1430,2030,.8,.29,0)
      grains(.31,duration-.36,490,.38,410,6810,.024)
      for(let i=0;i<43;i++){
        const t=.32+rand()*(duration-.45),v=.31+.61*rand()
        band(t,.057,v,3400+rand()*2700,516,1.2,.0005,6)
        band(t+.003,.087,v*.67,596,172,1.5,.001,5.5)
        grains(t,.055,4,v*.48,1320,7610,.014)
      }
      break
    case 'meatSizzle':
      band(0,2.18,.33,4650,2650,.72,.046,.36)
      band(.025,2.14,.26,1210,819,1.13,.081,.71)
      grains(.011,2.09,730,.73,1830,9720,.015)
      for(let i=0;i<23;i++){
        const t=rand()*2.03,v=.34+.61*rand()
        band(t,.123,v,6720,1390,1.37,.002,4)
        grains(t,.065,13,v,2760,7760,.012)
      }
      break
    case 'potBoil':
      band(0,2.62,.38,214,167,1.47,.071,.17)
      band(.016,2.51,.18,1850,2640,.85,.26,.34)
      bubbles(.027,2.42,221,.8,413)
      for(const t of [.12,.49,.713,1.25,1.72,2.14,2.29]){
        bubbles(t,.132,8,.86,184)
        mode(t,.22,.118,318);mode(t+.017,.163,.062,768)
      }
      break
    case 'waterPour':
      // Air escaping the neck interrupts the stream. The receiving cavity
      // shrinks through the fill, moving the splash resonance upwards.
      band(.033,1.45,.58,496,1480,1.7,.115,.12)
      grains(.106,1.414,147,.64,1380,6100,.025)
      for(const t of [.038,.197,.418,.683,.865,1.113,1.287]){
        band(t,.183,1.05,325+rand()*109,131,3,.025,2.45)
        bubbles(t+.04,.101,10,.91,289+137*t)
      }
      bubbles(1.48,.21,7,.69,654)
      break
    case 'clothRip':
      band(0,.61,.62,285,733,1.18,.059,.64)
      band(.082,.429,.54,1290,3800,.83,.038,.54)
      train(.067,.451,u=>95+173*sin(Math.PI*u),.56,(t,u,f,w)=>{
        band(t,.026,w,3560+rand()*2500,1020,.79,.0006,4.6)
        band(t,.029,.62*w,682,371,1.74,.001,4.5)
      })
      band(.512,.096,.87,2105,392,.78,.003,4)
      break
    case 'bowDraw': {
      // Grain in the cedar sliding over suede. The fingers accelerate the
      // shaft, ease off, then come to rest just short of full extension.
      band(0,.58,.22,340,585,1.6,.073,.12)
      band(.004,.57,.17,740,1690,2.1,.094,.21)
      for(let j=0;j<97;j++){
        const t=.55*rand(),f=710+1470*t+820*rand()
        band(t,.013+.031*rand(),.06+.16*rand(),f,f*1.09,2.2,.003,2.3)
      }
      for(let i=0;i<n;i++){
        const t=i/sr
        raw[i]*=smooth(t/.052)*smooth((.58-t)/.078)*(.8+.13*sin(35*t)+.07*sin(89*t))
      }
      // Short, irregular patches of stick-slip as the laminations flex.
      for(let t=.084;t<.509;t+=.043+.077*rand()){
        const f=236+364*t+46*rand(),v=.19+.2*rand()
        band(t,.057,v,f,f*1.12,3.1,.009,2.4)
        band(t+.01,.033,v*.54,f*1.24,f*.93,4.2,.004,2.8)
        for(let slip=t;slip<t+.041;slip+=.005+.009*rand()){
          const u=(slip-t)/.041
          mode(slip,.024,v*sin(Math.PI*u),f*(.91+.24*u))
        }
      }
      band(.512,.106,.36,487,212,1.5,.024,1.96)
      band(.551,.056,.24,1260,572,1.4,.008,2.6)
      soften(2810)
      break
    }
    case 'bowRelease': {
      const [p,snap,flutter]=bowTakes[variant]
      // Fletching rush peaks just past the shelf. Modulate only the air,
      // leaving the wood and the much closer leather contact untouched.
      band(.012,.133,.86,2600*p,850,1.93,.021,2.2)
      band(.019,.171,.49,1300,577,1.28,.03,3.2)
      for(let i=round(.012*sr);i<round(.19*sr);i++){
        const t=i/sr-.012
        raw[i]*=1+.16*sin(tau*t*(flutter-56*t))+.05*sin(3*tau*t*flutter)
      }
      soften(3810)
      // Tab slip, then the shaft and feathers clearing the shelf.
      band(0,.015,1.37*snap,5310,2490,1.6,.0006,4.2)
      mode(.001,.011,.29*snap,2530*p)
      band(.01,.022,.84,4040,1780,1.56,.0012,3.3)
      grains(.011,.012,9,.36,1800,4200,.008)
      // Limbs unloading into the grip, dry riser knock and the few low
      // string partials that get through the fur silencers.
      thump(.004,.091,.88,125*p,58*p,.038)
      band(.005,.083,.75,379,119,1.26,.0014,3.3)
      mode(.009,.081,.45,195*p)
      mode(.008,.069,.4,370*p)
      mode(.009,.055,.26,610*p)
      band(.012,.082,.61,747,266,1.43,.003,3.63)
      mode(.015,.095,.29,96*p)
      mode(.018,.074,.095,288*p)
      break
    }
    case 'arrowHit':
      // Edge biting cross-grain, followed by the embedded shaft flexing.
      band(0,.025,1.48,3540,1530,1.43,.0008,4.3)
      band(.002,.054,1.04,1130,427,1.21,.001,4.1)
      thump(.002,.103,.82,158,99,.026)
      band(.004,.11,.74,230,109,1.62,.002,3.6)
      mode(.003,.078,.47,307)
      mode(.004,.044,.29,981)
      mode(.013,.123,.48,177)
      band(.018,.12,.33,201,142,5.6,.016,1.87)
      break
    case 'arrowHitFlesh':
      // The hide catches first. Soft tissue absorbs the shaft vibration.
      thump(.002,.134,1.04,117,56,.032)
      band(.001,.125,.94,148,68,1.32,.003,3.4)
      band(0,.046,1.24,1370,463,1.82,.0013,3.8)
      band(.012,.059,.86,518,1018,2.5,.003,4)
      band(.024,.04,.84,631,1370,4.6,.004,2.9)
      grains(.004,.046,26,1.01,450,1320,.019,2.8)
      soften(2060)
      break
    case 'arrowHitStone':
      // The steel tip chips the face and skips. The lighter shaft follows.
      band(0,.031,1.51,7290,2780,1.26,.0006,4.2)
      mode(.001,.058,.63,4280)
      mode(.002,.039,.33,6670)
      band(.002,.078,1.1,1280,342,1.26,.001,4)
      band(.011,.112,.45,3580,1560,1.25,.011,3.4)
      grains(.017,.095,31,.42,1100,6180,.015)
      wood(.046,.41,425);wood(.104,.24,503);wood(.146,.12,487)
      break
    case 'arrowHitMetal':
      metal(.001,.92,934,.321)
      mode(.002,.219,.38,1637)
      mode(.003,.146,.33,4013)
      mode(.005,.171,.57,342)
      band(.003,.124,.68,780,276,1.26,.002,3.9)
      band(.008,.112,.76,6200,1320,2.13,.008,3.2)
      grains(.017,.064,13,.36,2430,6300,.014)
      break
    case 'arrowHitSoil':
      thump(.002,.096,.73,177,78,.023)
      band(0,.118,1.38,206,87,1.31,.002,3.9)
      band(.003,.064,.51,759,246,1.4,.002,3.6)
      band(.012,.131,.21,2110,830,1.65,.012,3.3)
      grains(.006,.089,29,.34,670,3890,.022)
      soften(2580)
      break
    case 'meleeHeavy': {
      // Cross the accelerating wake with the slower lee side of the
      // blade. The thinner shear layer passes the ear just after the grip.
      const pass=.175*pace
      band(.006,pass+.046,1,160,480*pitch,1.04,pass,.08)
      band(pass-.048,.218,.96,480*pitch,140,1.18,.058,2.03)
      band(.048,pass+.012,.41,900,2600*pitch,1.16,pass-.033,.04)
      band(pass-.023,.171,.48,2600*pitch,650,.98,.041,2.57)
      soften(4720)
      band(0,.039,.16,1080,490,1.24,.005,1.92)
      grains(.003,.027,11,.12,610,2420,.009)
      break
    }
    case 'meleeBlock':
      // Pressure spreads through the forearm. The glove and the haft
      // stop much sooner, with a little give at the heel of the hand.
      band(.001,.055,1.62,146*pitch,68,1.29,.002,1.58)
      band(.004,.048,.83,94*pitch,61,1.04,.003,1.84)
      band(0,.025,.78,1310,412,1.25,.0005,2.86)
      band(.001,.018,.61,2090*pitch,925,1.37,.0004,3.6)
      grains(.002,.018,13,.38,470,1380,.007)
      band(.022,.065,.19,537,210,1.02,.009,3.4)
      soften(2230)
      break
    case 'meleeParry':
      // First an edge catches, then the bevel skids free. The very brief
      // bar modes sit well below the grit and stop inside the hand.
      band(0,.0015,1.93,8240,3210,.94,.00012,1.68)
      band(.0004,.006,.93,6130,1510,1.06,.00024,2.8)
      for(const [hz,life,v] of [[1840,.041,.207],[2610,.033,.181],[3490,.029,.148],
        [4130,.024,.136],[4820,.022,.118],[6370,.018,.101],[7730,.014,.077]]){
        mode(.0003+rand()*.00058,life,v,hz*pitch)
      }
      band(.002,.035*pace,.78,7620,2980,1.48,.004,1.34)
      grains(.002,.027*pace,29,.53,2820,9490,.004,1.6)
      band(.001,.035,1.16,248*pitch,118,1.15,.0014,1.9)
      band(.003,.028,.52,738,348,1.01,.001,2.93)
      band(.023,.052,.11,693,275,1.14,.008,3.1)
      break
    case 'meleeShove': {
      const contact=.082*pace
      band(0,.096,.53,693,2370,1.07,.034,.79)
      band(.009,.086,.38,2770,728,1.34,.046,1.28)
      grains(.005,.071,34,.35,620,2830,.013)
      band(contact,.06,1.65,144*pitch,68,1.28,.003,1.56)
      band(contact+.004,.046,.72,316,112,1.08,.002,2.56)
      band(contact+.013,.136,.15,1190,540,.81,.024,2.03)
      soften(2880)
      break
    }
    case 'logSnap':
      // Bark slides into the notch. The near end seats, then the far end
      // takes the weight about 26 ms later. Only loose bark rattles on.
      band(0,.045,.34,534,1780,1.12,.019,.81)
      grains(.002,.036,27,.38,406,2220,.011)
      for(const [t,v] of [[.048,1],[.048+.026*pace,.56]]){
        band(t,.012,1.1*v,1750*pitch,663,1.1,.0004,2.4)
        band(t+.0007,.041,1.67*v,328*pitch,106,1.16,.0013,1.84)
        band(t+.002,.039,.94*v,153*pitch,96,1,.002,1.72)
      }
      grains(.06,.099,22,.23,1520,4960,.009,1.69)
      break
    case 'wallChop':
    case 'chopAxe': {
      const wall=name==='wallChop'
      // The steel parts the grain in less than a millisecond. A panel
      // flexes behind the cut, a solid trunk arrests the wedge directly.
      band(0,.0008,1.87,6450,1850,.99,.00009,1.2)
      band(.0004,.009,1.04,3960*pitch,1020,1.24,.00032,2.67)
      band(.0007,.018,.83,1420,417,1.14,.00056,2.36)
      band(.001,.041*pace,1.51,334*pitch,121,1.29,.0012,2.13)
      band(.002,.036,.97,(wall?236:163)*pitch,111,1.1,.002,1.95)
      if(wall)band(.003,.065,1.01,276*pitch,145,1.82,.005,1.84)
      const count=3+variant
      for(let j=0;j<count;j++){
        const t=.008+.047*(j+rand())/count
        band(t,.002+.004*rand(),.47+.48*rand(),2940+1830*rand(),1220,1.4,.00017,2.56)
        grains(t,.003,4,.38,1280,4720,.004)
      }
      if(wall){
        for(let i=0;i<3;i++){
          const t=.046+i*.024+.018*rand()
          band(t,.012,.42-.09*i,3480,1150,1.68,.0004,3.04)
          grains(t,.013,9,.27,1190,4100,.006)
        }
      }else grains(.053,.064,8,.129,1270,3840,.007)
      break
    }
    case 'mineDrip': {
      // The smaller the trapped bubble, the faster and shorter the rise.
      // The splash carries a little low pressure into the longer paths.
      const size=[1,.887,1.136][variant],len=.0042/size
      const count=round(len*sr),start=round((.001+.0016*rand())*sr)
      let phase=0,step=tau*1900*size/sr
      const rise=(2950/1900)**(1/count)
      for(let i=0;i<count;i++){
        const u=i/count
        raw[start+i]+=.59*sin(phase)*smooth(10*u)*smooth(4*(1-u))*exp(-1.86*u)
        phase+=step;step*=rise
      }
      band(0,.006,.27,4170,1330,1.23,.00032,3.35)
      band(.001,.014,.28,846,361,1.14,.0012,2.8)
      band(start/sr+len,.008,.25,6520,3080,1.29,.00032,3.8)
      grains(.004,.006,7,.13,3010,6860,.003)
      // Scatter each granite return into progressively denser, darker
      // paths. Read only the direct splash, never a previous reflection.
      const splash=raw.slice(0,round(.016*sr))
      const paths=[.018,.029,.042,.058,.069,.087,.111,.128,.149,.177,.204,.232,.269,.301,.337,.379,.42]
      for(const t of paths){
        const u=(t-.018)/.402,cut=3200*(750/3200)**u
        const k=1-exp(-tau*cut/sr),level=.254*exp(-2.03*u)
        const scatter=3+round(16*u),spread=(t===.42?-1:1)*(.008+.031*u)
        for(let j=0;j<scatter;j++){
          const lag=round(sr*(t+(j?rand()*spread:0)))
          const gain=level*(j?noise()*(.73+.8*u)/sqrt(scatter):rand()<.5?-1:1)
          let a=0,b=0
          for(let i=0;i<splash.length;i++){
            a+=k*(splash[i]-a);b+=k*(a-b)
            raw[lag+i]+=b*gain
          }
        }
      }
      break
    }
    case 'mineCreak': {
      // Each bite changes the load on the post. Slip accelerates under
      // pressure, then stalls at a knot. No periodically driven carrier.
      band(.002,.89,.27,152*pitch,86,1.14,.22,1.41)
      band(.091,.72,.119,462,234,2.4,.148,1.05)
      for(let t=.019+rand()*.043;t<.861;){
        const load=smooth(t/.36)*smooth((.883-t)/.33)
        const force=(.31+.79*load)*(.52+.71*rand()),bend=pitch*(1.11-.24*t+.05*noise())
        for(const [hz,life,v] of [[165,.035,1],[390,.031,.64],[780,.024,.4],[1450,.018,.25]]){
          band(t,life,force*v,hz*bend,hz*bend*.9,2.24+rand(),.0013,2.19)
        }
        band(t,.012,.27*force,1790,418,1.35,.0006,3.9)
        t+=.028+.082*rand()**(.65+1.96*load)
      }
      const stones=5+2*variant
      for(let i=0;i<stones;i++){
        const t=.865+.35*(i+rand())/stones,v=(.12+.17*rand())*(1-.55*i/stones)
        band(t,.001+.002*rand(),v,3950+1990*rand(),2530,1.29,.00015,2.41)
        band(t+.0008,.008,v*.37,1250,540,1.43,.00036,3.08)
      }
      break
    }
    case 'mineBed':
      // Overlapping, broad pressure bands, with progressively less power
      // per octave. The pre-roll and equal-power wrap live in finish().
      band(0,duration,.89,52*pitch,47,.82,.17,0)
      band(0,duration,.52,117,94*pitch,.94,.16,0)
      band(0,duration,.143,314,228,.93,.12,0)
      band(.35,4.6*pace,.19,571,267,1.25,1.53,1.06)
      band(3.9,4.92,.17,232,611*pitch,1.13,2.12,1.02)
      soften(695)
      break
    case 'flareStrike':
      band(.005,.15,1.38,980,6990,.86,.014,1.3)
      grains(.008,.126,54,1.02,1190,8060,.023)
      band(.127,.238,1.19,3140,330,.9,.006,2.45)
      band(.154,2.137,.86,5690,3010,1.15,.025,.64)
      band(.186,2.052,.57,768,432,.78,.073,.6)
      grains(.167,1.973,164,.81,1520,7880,.022)
      break
    case 'fuelSiphon':
      band(.001,.547,.67,1220,357,2.7,.127,.44)
      band(.066,.456,.58,471,127,4.1,.161,.67)
      bubbles(.337,.286,25,.83,268)
      band(.49,1.96,.58,274,471,1.58,.152,.26)
      band(.517,1.86,.27,1432,1024,1.1,.13,.19)
      for(const t of [.47,.64,.907,1.336,1.489,1.83,2.115,2.298]){
        band(t,.227,.82,214,82,2.87,.022,2.35)
        bubbles(t+.035,.169,12,.73,212)
        mode(t,.291,.18,106);mode(t,.197,.089,248)
      }
      bubbles(2.39,.175,6,.48,483)
      break
    case 'engineCrankFail':
      metal(.006,.87,520,.12);metal(.056,.58,735,.12)
      // Each compression stroke takes longer. The starter gear winds down
      // against the last one and the solenoid chatters as the voltage sags.
      for(const [at,len,f] of [[.083,.186,716],[.272,.227,610],[.504,.273,517],[.805,.401,372]]){
        band(at,len,.66,166,76,1.78,len*.18,1.57)
        band(at,len,.38,f*2.7,f*.91,1.76,len*.13,1.4)
        mode(at,len,.36,89)
        train(at,len,u=>f*(.63+.29*sin(4.3*u)),.064,(t,u,hz,w)=>{
          const a=.33*w*sin(Math.PI*u)
          mode(t,.005,a,637);mode(t,.003,a*.49,1680)
        })
      }
      for(const t of [1.21,1.277,1.36,1.466])metal(t,.56-(t-1.21),682,.123)
      break
    case 'wrenchRepair':
      metal(.004,.67,681)
      for(const at of [.102,.59]){
        band(at,.322,.37,460,1130,1.24,.071,.62)
        train(at,.286,u=>23+29*sin(Math.PI*u),.09,(t,u,f,w)=>{
          metal(t,.52*w,1253,.046);metal(t+.006,.22*w,824,.035)
        })
        metal(at+.323,.97,507,.192)
        mode(at+.326,.168,.43,152)
      }
      break
    case 'chamber':
      // Catch releases, the slide runs over the rails, then the heavier
      // forward stop rings through the receiver and the spring settles.
      metal(.003,.66,1474,.067)
      metal(.014,.29,2210,.042)
      band(.013,.104,.42,730,3970,1.36,.031,.52)
      grains(.022,.073,25,.24,1620,6840,.013)
      metal(.102,1.13,734,.145)
      band(.103,.104,.86,316,105,1.17,.0007,4.7)
      mode(.105,.14,.72,237)
      metal(.115,.45,1152,.116)
      mode(.116,.221,.13,2681)
      metal(.149,.14,843,.075)
      break
    case 'thermalClick':
      // Short shutter travel between two stops inside a padded housing.
      // The drive coil is barely audible after the return click.
      metal(.003,.64,1947,.036)
      band(.006,.038,.22,1650,3430,1.7,.005,1.6)
      mode(.008,.23,.083,617)
      band(.009,.197,.058,1260,1120,11,.009,3)
      metal(.049,.39,1313,.048)
      band(.051,.042,.29,650,370,1.1,.0005,4)
      mode(.055,.19,.045,1218)
      break
    case 'carHorn':
      // Independent diaphragms, slightly different pull-in times and a
      // shared supply sag. Each closure excites the throat and bell.
      metal(.002,.26,611,.11)
      for(const [at,f] of [[.021,393],[.038,493]]){
        train(at,1.01,u=>f*(1-.074*exp(-81*u)-.053*smooth((u-.95)*20)+.002*sin(37*u)),
          .012,(t,u,hz,w)=>{
            const a=w*smooth(u*49)*smooth((1-u)*26)
            mode(t,.009,a*.47,f)
            mode(t,.0053,a*.42,f*2.07)
            mode(t,.0041,a*.31,f*3.14)
            mode(t,.0031,a*.18,f*5.11)
          })
        band(at,1.078,.39,f*3.2,f*2.2,1.55,.024,.16)
      }
      band(.024,1.175,.44,334,255,1.23,.04,.24)
      metal(1.075,.32,549,.106)
      break
    case 'tinAlarm':
      pluck(.002,.691,.95,244)
      // Tin rims strike in pairs as the wire swings back through rest.
      for(const [at,v] of [[.047,1],[.35,.86],[.639,.66],[.907,.51],[1.21,.37],[1.536,.25]]){
        for(const hz of [627,872,1093]){
          const t=at+.132*rand()
          metal(t,v,hz,.25)
          metal(t+.021+rand()*.047,v*.62,hz*1.036,.275)
          mode(t,.164,.35*v,hz*.42)
        }
      }
      break
    case 'chainsawRev':
      // The chain lags the throttle and coasts after the exhaust drops.
      train(.013,2.19,u=>47+112*smooth((u-.064)*3.6)-22*smooth((u-.41)*8)
        +36*smooth((u-.55)*7)-126*smooth((u-.72)*3.75),.046,(t,u,hz,w)=>{
        const a=w*(.4+hz/218)*smooth((1-u)*9)
        mode(t,.022,a,211);mode(t,.014,.7*a,458)
        mode(t,.006,.43*a,1180)
        band(t,.012,1.27*a,1760,381,.78,.0005,3.6)
      })
      band(.225,1.128,.85,1340,4690,2.37,.398,.18)
      band(1.15,1.196,.87,4310,967,2.72,.161,.49)
      grains(.322,1.862,419,.7,2400,8920,.012)
      break
    case 'sawmillLoop':
      band(0,duration,.56,126,134,1.4,.065,0)
      band(0,duration,.44,3210,2840,1.73,.073,0)
      band(0,duration,.41,1830,1904,13,.041,0)
      // A log loading the blade pulls down tooth speed before it clears.
      train(0,duration,u=>918+16*sin(17*u)-31*sin(5.6*u)**4,.047,(t,u,hz,w)=>{
        mode(t,.0035,.45*w,1852)
        mode(t,.0028,.24*w,3716)
      })
      for(let t=.032;t<duration;t+=.32){
        metal(t,.84,487,.149);metal(t+.046,.39,893,.132)
        wood(t+.013,.82,89)
        band(t+.081,.2,.42,540,1600,1.53,.042,1.31)
      }
      break
    case 'generatorLoop': {
      band(0,duration,.41,144,142,1.75,.042,0)
      band(0,duration,.27,840,902,.85,.042,0)
      let stroke=0
      train(0,duration,u=>30+.14*sin(28*u),.018,(t,u,hz,w)=>{
        const v=w*(stroke++%2?.73:1)
        mode(t,.076,.78*v,72);mode(t,.047,.54*v,126)
        mode(t+.008,.036,.36*v,287)
        band(t,.033,1.15*v,606,103,.98,.002,3.33)
        band(t+.014,.012,.53*v,2130,640,1.5,.0008,4.1)
      })
      break
    }
    case 'radioStatic':
      band(.003,.241,.87,580,3180,2.4,.016,1.48)
      band(.028,duration-.028,.46,1910,1760,1.44,.008,0)
      band(.067,duration-.067,.25,3070,2890,2.6,.051,0)
      grains(.018,duration-.103,145,.44,610,3980,.014)
      for(const t of [.18,.48,.92,1.72,1.78,2.51,2.94]){
        band(t,.087,.92,3890,863,1.89,.002,4.39)
      }
      break
    case 'eltPing':
      // A fading train of downward distress sweeps through a small receiver.
      // Rough switching edges and narrow IF noise break up the carrier.
      band(0,1.237,.48,1630,1240,1.48,.027,.38)
      for(const at of [.063,.401,.743]){
        const len=.301,v=.74+.34*rand()
        band(at,len,.94*v,1570,424,6.2,.012,.37)
        train(at,len,u=>1520-1060*u,.048,(t,u,hz,w)=>{
          const a=w*v*smooth(u*24)*smooth((1-u)*13)*(.78+.22*cos(23*u))
          mode(t,.0039,a,391+.56*hz);mode(t,.0023,.44*a,2490)
        })
      }
      grains(.036,1.157,52,.52,820,3400,.034)
      break
    case 'distantHorde': {
      band(0,duration,.32,129,106,1.23,.18,0)
      // Offset breaths and glottal closures excite different throats. Pitch
      // sags with each exhalation while the vocal-tract resonances stay put.
      for(let j=0;j<19;j++){
        const at=j*.43,len=1.37+1.73*rand(),f=72+rand()*58
        const throat=265+rand()*207,v=.26+.42*rand()
        band(at,len,v*.49,throat,throat*.72,2.06,len*.3,.6)
        train(at,len,u=>f*(.97+.13*sin(5*u)-.14*u+.032*sin(47*u)),.09,(t,u,hz,w)=>{
          const a=v*w*sin(Math.PI*u)**2
          mode(t,.059,.7*a,123);mode(t,.042,a,throat)
          mode(t,.029,.39*a,throat*2.31)
        })
      }
      // Staggered, increasingly dark returns from the walls of the valley.
      for(const [delay,gain,cut] of [[.117,.37,970],[.283,.35,730],[.617,.28,486]]){
        const lag=round(delay*sr),k=1-exp(-tau*cut/sr)
        let echo=0
        for(let i=lag;i<raw.length;i++){
          echo+=k*(raw[i-lag]-echo)
          raw[i]+=gain*echo
        }
      }
      break
    }
  }
  return finish(raw,name,sr,n)
}

// World-space sources use the same right vector and distance law as sound.js.
// The handheld receiver stays close to the listener even with a remote ELT.
const profiles={
  sawmill:{name:'sawmillLoop',range:155,rolloff:.035,level:.59,x:174.3,z:191.5},
  generator:{name:'generatorLoop',range:42,rolloff:.082,level:.53},
  hearth:{name:'fireIgnite',range:19,rolloff:.17,level:.39},
  migration:{name:'distantHorde',range:650,rolloff:.005,level:.53}
}
const chalk2={x:-172,z:244}
const balance=pan=>max(-1,min(1,pan))
const speed=pitch=>max(.25,min(4,pitch))

export function createSurvivalAudio(ctx,destination=ctx.destination){
  const buffers=new Map(),loops=new Map(),live=new Set(),targets=new WeakMap()
  const ceiling=ctx.sampleRate*.45
  const nextTake={bowDraw:0,bowRelease:0},bags={}
  let disposed=false,frame=0

  function fieldTake(name){
    // Shuffle all three before reusing one, including across refills.
    const bag=bags[name]??={order:[],last:-1}
    if(!bag.order.length){
      const first=bag.last<0?Math.floor(3*Math.random()):(bag.last+1+Math.floor(2*Math.random()))%3
      const second=(first+1+Math.floor(2*Math.random()))%3
      bag.order.push(3-first-second,second,first)
    }
    return bag.last=bag.order.pop()
  }
  function bufferFor(name){
    const take=Object.hasOwn(fieldClips,name)?fieldTake(name):nextTake[name]??0
    if(Object.hasOwn(nextTake,name))nextTake[name]=(take+1)%bowTakes.length
    const key=take?name+take:name
    let buffer=buffers.get(key)
    if(!buffer){
      const sr=name==='mineBed'?16000:rate
      const pcm=renderSurvivalSample(name,sr,take)
      buffer=ctx.createBuffer(1,pcm.length,sr)
      buffer.getChannelData(0).set(pcm)
      buffers.set(key,buffer)
    }
    return buffer
  }
  function start(name,gain,pan,pitch,cut,delay,key){
    const buffer=bufferFor(name)
    const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
    const level=ctx.createGain(),stereo=ctx.createStereoPanner()
    src.buffer=buffer;src.playbackRate.value=pitch
    filter.type='lowpass';filter.frequency.value=cut;filter.Q.value=-2
    stereo.pan.value=pan;level.gain.value=gain
    src.connect(filter);filter.connect(level);level.connect(stereo);stereo.connect(destination)
    const when=ctx.currentTime+delay
    const layer={src,when,input:filter,gain:level.gain,pan:stereo.pan,cut:filter.frequency}
    live.add(layer)
    src.onended=()=>{
      live.delete(layer)
      if(loops.get(key)===layer)loops.delete(key)
      src.disconnect?.();filter.disconnect?.();level.disconnect?.();stereo.disconnect?.()
    }
    let offset=0
    if(key!==undefined){
      src.loop=true
      src.loopStart=sustain[name]??0
      src.loopEnd=seconds[name]-(sustain[name]?release:0)
      // Separate the phases of neighboring generators and fires. A radio
      // always opens on the initial burst of static and a complete sweep.
      if(name!=='radioStatic'&&name!=='eltPing'){
        offset=src.loopStart+Math.random()*(src.loopEnd-src.loopStart)
      }
      loops.set(key,layer)
    }
    src.start(when,offset)
    return layer
  }
  function cutoff(d,indoors){
    return min(ceiling,(indoors?1550:15500)/(1+.045*d))
  }
  function play(name,{gain=1,pan=0,pitch=1,distance=0,indoors=false,delay}={}){
    if(disposed||!Object.hasOwn(seconds,name)||!(gain>0))return null
    const d=max(0,distance),level=gain*(indoors?.54:1)/(1+.12*d)
    return start(name,level,balance(pan),speed(pitch),cutoff(d,indoors),delay??min(1.2,d/343))
  }
  function target(param,value,time,eps=1e-4){
    const last=targets.get(param)
    if(last!==undefined&&abs(last-value)<=eps)return
    targets.set(param,value)
    param.setTargetAtTime(value,ctx.currentTime,time)
  }
  function fade(layer,ramp){
    if(!live.delete(layer))return
    const now=ctx.currentTime
    if(ramp){
      layer.gain.setValueAtTime(layer.gain.value,now)
      layer.gain.linearRampToValueAtTime(0,now+ramp)
    }else layer.gain.setTargetAtTime(0,now,.035)
    layer.src.stop(now+(ramp??.25))
  }
  function keep(key,name,gain,pan,pitch,cut){
    if(!(gain>.0001))return
    let layer=loops.get(key)
    if(!layer)layer=start(name,0,pan,pitch,cut,0,key)
    layer.frame=frame
    target(layer.gain,gain,.085)
    target(layer.pan,pan,.067,.001)
    target(layer.cut,cut,.098,2)
    target(layer.src.playbackRate,pitch,.106,.001)
  }

  // Pass [{kind,id,x,y,z,active,gain,pitch,indoors}] or group by kind,
  // e.g. {generator:[base,garage],radio:{target,signal},migration:pack}.
  // bearingDeg is clockwise from map north, yaw is positive towards west.
  function updateLoops(s={},volume=1,emitters=[]){
    if(disposed)return
    frame++
    const x=s.x??0,z=s.z??0,yaw=s.yaw??0,c=cos(yaw),r=sin(yaw)
    const vol=clamp(volume),slots=Object.create(null)
    function update(kind,e){
      if(!e||e.active===false||e.phase==='idle')return
      // An unrelated emitter entering/leaving range must not restart a
      // fire or reset the receiver. Give unnamed voices a slot per kind.
      if(e.id==null)slots[kind]=(slots[kind]??0)+1
      const key=e.id==null?kind+'#'+slots[kind]:kind+':'+e.id
      const level=vol*(e.gain??1),pitch=speed(e.pitch??1)
      if(kind==='mineBed'){
        // Diffuse pressure follows the listener. Only the drips and
        // loaded timbers have a bearing in the gallery.
        keep(key,kind,level*.046,0,pitch,min(ceiling,1050))
        return
      }
      const bearing=e.bearingDeg??e.bearing
      const angle=bearing==null?null:yaw+bearing*tau/360
      if(kind==='radio'){
        const beacon=e.target??(e.x!=null&&e.z!=null&&(e.x!==x||e.z!==z)?e:chalk2)
        const dx=beacon.x-x,dz=beacon.z-z,dist=hypot(dx,dz),d=max(0,e.distance??dist)
        const forward=angle!=null?cos(angle):dist?(-dx*r-dz*c)/dist:1
        const side=angle!=null?sin(angle):dist?(dx*c-dz*r)/dist:0
        const signal=clamp(e.signal??1)*(.04+.96*clamp(.5+.5*forward)**3)/(1+.0026*d)
        const pan=balance(e.pan??0)
        keep(key,'radioStatic',level*.103*(1-.62*signal),pan,pitch,min(ceiling,3850))
        keep(key+':elt','eltPing',level*.36*signal,balance(pan+.31*side),pitch,min(ceiling,3290))
        return
      }
      if(!Object.hasOwn(profiles,kind))return
      const p=profiles[kind],range=e.range??e.radius??p.range
      const dx=(e.x??p.x??x)-x,dz=(e.z??p.z??z)-z
      const dy=e.y==null||s.y==null?0:e.y-s.y
      const dist=hypot(dx,dy,dz),d=max(0,e.distance??dist)
      if(d>=range)return
      const side=angle!=null?sin(angle):(dx*c-dz*r)/max(1,dist)
      const pan=balance(e.pan??.86*side),indoors=e.indoors??s.indoors
      const gain=level*p.level*(e.groans??1)*smooth(4*(1-d/range))/(1+p.rolloff*d)
      keep(key,p.name,gain*(indoors?.54:1),pan,pitch,cutoff(d,indoors))
    }
    if(vol&&emitters){
      if(Array.isArray(emitters)){
        for(let i=0;i<emitters.length;i++){
          const e=emitters[i]
          if(e)update(e.kind??e.type??e.id,e)
        }
      }else{
        for(const kind of Object.keys(emitters)){
          const group=emitters[kind]
          if(Array.isArray(group)){
            for(let i=0;i<group.length;i++)update(kind,group[i])
          }else update(kind,group)
        }
      }
    }
    for(const [key,layer] of loops){
      if(layer.frame===frame)continue
      loops.delete(key)
      fade(layer)
    }
  }
  function stopAll(){
    loops.clear()
    for(const layer of live)fade(layer)
  }
  function dispose(){
    disposed=true
    stopAll()
    buffers.clear()
  }
  return {play,fade,updateLoops,stopAll,dispose}
}
