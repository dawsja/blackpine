import fieldBank from './audio/field/surroundings.mp3'
import fieldCues from './audio/field/cues.json'
import rifleAudio from './audio/ak.wav'
import pistolAudio from './audio/usp.wav'
import handlingAudio from './audio/handling.wav'
import reportsURL from './audio/foley/reports.mp3'
import reports from './audio/foley/reports.json'
import {createScape,keepScape} from './scape-audio.js'
import {waterClipNames,renderWaterSample} from './water-audio.js'
import {createInfectedAudio} from './infected-audio.js'
import {createBrushAudio,decode} from './brush-audio.js'
import brushURL from './audio/brush/brush.mp3'
import brushCues from './audio/brush/brush.json'
import {createSnowAudio} from './snow-audio.js'
import {createSurvivalAudio} from './survival-audio.js'
import {snowCover} from './winter.js'
import {createMotor} from './motor.js'
import {seatTime} from './reload.js'
import {guns} from './simulation.js'

export {waterClipNames,renderWaterSample}
// Recorded banks and generated layers start on the first user gesture.
const rate=32000, invRate=1/rate, tau=2*Math.PI, tauInvRate=tau/rate
const {sin,cos,tan,exp,min,max,random,floor,abs,sqrt}=Math
const clamp=x=>min(1,max(0,x))
const smooth=x=>{const u=clamp(x);return u*u*(3-2*u)}
const littleEndian=new Uint8Array(new Uint16Array([1]).buffer)[0]===1

// 4096-entry linearly-interpolated sine table (>124 dB SNR vs Math.sin, >2.3x faster synth).
const SIN_N=4096, SIN_MASK=SIN_N-1, SIN_K=SIN_N/tau
const SIN=new Float32Array(SIN_N+1)
for(let i=0;i<=SIN_N;i++)SIN[i]=sin(i*tau/SIN_N)
function fsin(x){
  const p=x*SIN_K,i=floor(p),idx=i&SIN_MASK
  return SIN[idx]+(SIN[idx+1]-SIN[idx])*(p-i)
}
function fcos(x){
  const p=x*SIN_K+1024,i=floor(p),idx=i&SIN_MASK
  return SIN[idx]+(SIN[idx+1]-SIN[idx])*(p-i)
}

async function loadBytes(url){
  if(url.startsWith('data:')){
    const data=url.slice(url.indexOf(',')+1)
    return (Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0))).buffer
  }
  const res=await fetch(url)
  if(!res.ok)throw Error('Audio fetch failed: '+res.status)
  return res.arrayBuffer()
}

// Packed PCM16 WAV at 48 kHz. Each 250 ms region holds a mono handling
// cue or a stereo report. Only the stereo banks end with a two-second
// return. Split once so pitch changes cannot spill into adjacent takes.
function unpackBuffer(ctx,bank,raw,keys){
  const pcm=new DataView(raw)
  const channels=pcm.getUint16(22,true)
  const inv32768=1/32768
  if(littleEndian){
    const i16=new Int16Array(raw)
    let offset=22 // 44 bytes / 2
    for(const key of keys){
      const n=key.endsWith('Return')?96000:12000
      const buffer=ctx.createBuffer(channels,n,48000)
      if(channels===1){
        const lane=buffer.getChannelData(0)
        for(let j=0;j<n;j++)lane[j]=i16[offset+j]*inv32768
      }else{
        for(let c=0;c<channels;c++){
          const lane=buffer.getChannelData(c)
          for(let j=0,idx=offset+c;j<n;j++,idx+=channels)lane[j]=i16[idx]*inv32768
        }
      }
      offset+=n*channels
      bank[key]=buffer
    }
    return
  }
  let offset=44
  for(const key of keys){
    const n=key.endsWith('Return')?96000:12000
    const buffer=ctx.createBuffer(channels,n,48000)
    for(let c=0;c<channels;c++){
      const lane=buffer.getChannelData(c)
      let index=offset+2*c
      for(let j=0;j<n;j++,index+=2*channels)lane[j]=pcm.getInt16(index,true)*inv32768
    }
    offset+=2*n*channels
    bank[key]=buffer
  }
}

async function loadWav(ctx,bank,url,keys){
  unpackBuffer(ctx,bank,await loadBytes(url),keys)
}

async function loadReports(ctx,bank){
  const buf=await ctx.decodeAudioData(await loadBytes(reportsURL))
  for(const [name,clips] of Object.entries(reports)){
    clips.forEach(([offset,duration],i)=>{bank[name+i]={buf,offset,duration}})
  }
}

// Reference cues directly inside the decoded field buffer (zero createBuffer copies).
// Each cue in cues.json has a 65ms silence guard band and baked loop crossfades.
async function loadField(ctx,bank){
  const buf=await ctx.decodeAudioData(await loadBytes(fieldBank))
  for(const [id,[offset,duration]] of Object.entries(fieldCues)){
    bank[id]={buf,offset,duration}
  }
}

// Only retain the branch breaks and the wooden thud. The vehicle mixer
// owns the long brush atlas and routes it through the outdoor ambience.
async function loadTimber(ctx,bank){
  const buf=await decode(ctx,brushURL),sr=buf.sampleRate
  function extract(key,at,seconds){
    const clip=ctx.createBuffer(1,Math.round(seconds*sr),sr)
    const start=Math.round(at*sr)
    clip.getChannelData(0).set(buf.getChannelData(0).subarray(start,start+clip.length))
    bank[key]=clip
  }
  extract('timber',brushCues.knock[0][0]+.036,.16)
  // Trim the lead-in separately on each branch so the first fibres
  // break just behind the blade, well before the next snap in the take.
  const bites=[.059,.052,.089,.061,.046,.039]
  brushCues.snap.forEach(([at],i)=>extract('fibre'+i,at+bites[i],.104))
}

// [normalized contact time, sound, peak delay in seconds, gain, pan,
// only when empty]. A loaded chamber needs no bolt or slide movement.
const reloadCues={
  ak:[
    [.145,'grip',.093,.145,-.29],
    [.215,'akCatch',.042,.52,-.033],
    [.285,'akOut',.052,.47,-.13],
    [.404,'fabric',.038,.115,-.35],
    [.479,'latch',.035,.31,-.31],
    [.515,'grip',.096,.13,-.24],
    [.643,'akHook',.053,.45,-.12],
    [seatTime.ak,'akSeat',.017,.61,.053],
    [.847,'akRack',.174,.46,.17,true],
    [.928,'akBolt',.067,.53,.21,true],
    [.91,'grip',.096,.095,-.14]
  ],
  usp:[
    [.139,'grip',.09,.134,-.16],
    [.216,'uspCatch',.019,.49,.11],
    [.316,'uspOut',.052,.45,-.1],
    [.404,'fabric',.04,.1,-.26],
    [.465,'latch',.034,.29,-.25],
    [.526,'grip',.096,.136,-.24],
    [.616,'uspIn',.056,.43,-.073],
    [seatTime.usp,'uspSeat',.065,.45,.042],
    [.862,'latch',.034,.25,.085,true],
    [.926,'uspSlide',.047,.44,.117,true],
    [.896,'grip',.09,.11,-.12]
  ]
}

for(const id of ['mp5','scout','carbine','shotgun']){
  reloadCues[id]=reloadCues.ak.map(([at,...cue])=>[at===seatTime.ak?(seatTime[id]??.71):at,...cue])
}
// Generated clips. The worker normally has them ready before play. Whatever it
// did not deliver is rendered here on first use.
const waterCache=new Map()
export function keepClips(clips){
  for(const [key,pcm] of clips.water)waterCache.set(key,pcm)
  keepScape(clips.scape)
}

// Fast zero-allocation coastal proximity & shoreline bearing probe.
const COAST_DIRS=8
const COAST_DX=new Float32Array(COAST_DIRS)
const COAST_DZ=new Float32Array(COAST_DIRS)
for(let i=0;i<COAST_DIRS;i++){
  const a=i*tau/COAST_DIRS
  COAST_DX[i]=cos(a);COAST_DZ[i]=sin(a)
}
const COAST_RINGS=[10,26,54,96,148]
export function probeCoast(land,x,z,yaw,out){
  if(!land?.height){
    out.dist=999;out.depth=0;out.offshore=0;out.proximity=0;out.pan=0
    return out
  }
  const h0=land.height(x,z)
  if(h0<=0){
    const depth=-h0
    out.dist=0
    out.depth=depth
    out.offshore=clamp((depth-1.35)/7.5)
    out.proximity=1
    // Gently bias breaking-surf stereo toward shallow shoreline when close to beach.
    let bx=0,bz=0
    for(let i=0;i<COAST_DIRS;i+=2){
      const hx=land.height(x+COAST_DX[i]*20,z+COAST_DZ[i]*20)
      if(hx>h0){const w=hx-h0;bx+=COAST_DX[i]*w;bz+=COAST_DZ[i]*w}
    }
    const bl=Math.hypot(bx,bz)
    if(bl>.2){
      const right=(bx*cos(yaw)-bz*sin(yaw))/bl
      out.pan=max(-.45,min(.45,right*.45*(1-out.offshore)))
    }else out.pan=0
    return out
  }
  let best=160,wx=0,wz=0,hits=0
  for(let i=0;i<COAST_DIRS;i++){
    const dx=COAST_DX[i],dz=COAST_DZ[i]
    let prev=0,hit=-1
    for(let r=0;r<COAST_RINGS.length;r++){
      const rad=COAST_RINGS[r]
      if(land.height(x+dx*rad,z+dz*rad)<=0){
        let lo=prev,hi=rad
        for(let step=0;step<3;step++){
          const mid=.5*(lo+hi)
          if(land.height(x+dx*mid,z+dz*mid)<=0)hi=mid
          else lo=mid
        }
        hit=hi;break
      }
      prev=rad
    }
    if(hit>0){
      hits++
      if(hit<best)best=hit
      const w=1/(hit+10)
      wx+=dx*w;wz+=dz*w
    }
  }
  out.dist=hits?best:999
  out.depth=0
  out.offshore=0
  out.proximity=out.dist>=150?0:Math.pow(1-out.dist/150,2.1)
  if(hits){
    const wl=Math.hypot(wx,wz)
    const right=wl>1e-5?(wx*cos(yaw)-wz*sin(yaw))/wl:0
    out.pan=max(-.62,min(.62,right*.62*smooth(out.dist/18)))
  }else out.pan=0
  return out
}

function samples(ctx,bank,offline){
  let seed=68231,data
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648)-1
  const alpha=hz=>1-exp(-tau*hz*invRate)
  function sample(name,duration,render,loop=false){
    const buf=ctx.createBuffer(1,floor(duration*rate),rate)
    bank[name]=buf
    data=buf.getChannelData(0)
    render()
    const n=data.length
    // Crossfade independent noise endpoints. Cyclic mechanical oscillations
    // already contain an integral number of periods.
    if(loop){
      const l=.035*rate,invL=1/l
      for(let i=0;i<l;i++){
        const u=i*invL
        data[n-l+i]=data[n-l+i]*(1-u)+data[0]*u
      }
      for(let i=0;i<n;i++)data[i]=Math.tanh(data[i])
    }else{
      const tail=max(0,n-240)
      for(let i=0;i<tail;i++)data[i]=Math.tanh(data[i])
      for(let i=tail;i<n;i++)data[i]=Math.tanh(data[i])*((n-i-1)/240)
    }
  }
  function waterSample(name){
    const pcm=waterCache.get(name)??renderWaterSample(name,rate)
    const buf=ctx.createBuffer(1,pcm.length,rate)
    buf.getChannelData(0).set(pcm)
    bank[name]=buf
  }
  function air(start,vol,len,lo,hi,attack=.001,decay=5.1){
    let a=0,b=0
    const p=floor(start*rate),n=min(data.length-p,floor(len*rate))
    const top=alpha(hi),bottom=alpha(lo)
    const fade=exp(-decay/(rate*len))
    const atk=attack*rate,ramp=min(n,Math.ceil(atk)),invAtk=1/atk
    for(let i=0;i<ramp;i++){
      const r=rnd()
      a+=top*(r-a);b+=bottom*(r-b)
      data[p+i]+=(a-b)*vol*(i*invAtk)
      vol*=fade
    }
    for(let i=ramp;i<n;i++){
      const r=rnd()
      a+=top*(r-a);b+=bottom*(r-b)
      data[p+i]+=(a-b)*vol
      vol*=fade
    }
  }
  function tone(at,vol,dur,hz,end=hz,rise=.001){
    let phase=0,h=hz-end
    const p=floor(at*rate),n=min(data.length-p,floor(dur*rate))
    const slide=exp(-6/(dur*rate)),decay=exp(-5/(dur*rate))
    const rk=rise*rate,ramp=min(n,Math.ceil(rk)),invRk=1/rk
    for(let i=0;i<ramp;i++){
      phase+=(end+h)*tauInvRate
      data[p+i]+=vol*fsin(phase)*(i*invRk)
      vol*=decay;h*=slide
    }
    for(let i=ramp;i<n;i++){
      phase+=(end+h)*tauInvRate
      data[p+i]+=vol*fsin(phase)
      vol*=decay;h*=slide
    }
  }
  function snap(t,v,p=1){
    air(t,1.4*v,.041,810,11600)
    air(t+.007,1.16*v,.062,370,4880)
    tone(t,.32*v,.082,921*p,638*p)
    tone(t+.004,.16*v,.078,2697*p)
    tone(t,.41*v,.115,411*p,191*p)
  }

  // Synthesize only cabin loops on click; defer non-cabin effects until jump/demand.
  sample('rotor',4,()=>{
    // Blade beat, individual blade swish, frame vibration and engine whine.
    // Slightly asymmetric pulses prevent an overly metronomic drone.
    let low=0,high=0,slow=0
    for(let i=0;i<data.length;i++){
      const t=i*invRate,u=i*tauInvRate
      const ph=18*u+.41*fsin(u*.75)+.21*fsin(4.5*u)
      const c=fcos(ph),c2=c>0?c*c:0,pass=c2*c2
      const wave=fsin(ph*3)+.63*fsin(ph*4+.8)+.51*fsin(ph*6-.1)+.19*fsin(ph*13)
      const noise=rnd()
      slow+=.012*(noise-slow)
      low+=.084*(noise-low)
      high+=.51*(noise-high)
      data[i]=(.095+.29*pass)*wave+(.35+pass*1.3)*(low-slow)
        +(.038+.17*pass)*(high-low)+.15*fsin(tau*78*t+fsin(u*.5))
        +.059*fsin(u*313+.95*fsin(.75*u))+.023*fsin(1572*u+1.4*fsin(u))
    }
  },true)
  sample('rush',5.5,()=>{
    let r=0,low=0,med=0,hiss=0
    for(let i=0;i<data.length;i++){
      const t=i*invRate
      const gust=.74+.16*fsin(4.57*t)+.12*fcos(14.85*t)+.054*fsin(45.7*t)
      const n=rnd()
      r+=.002*(n-r);low+=.021*(n-low);med+=.105*(n-med);hiss+=.62*(n-hiss)
      data[i]=gust*(2.66*(low-r)+.74*(med-low)+.23*(hiss-med))
    }
  },true)

  const queue=[
    ['warning',()=>sample('warning',.53,()=>{
      for(const at of [0,.21]){
        tone(at,.54,.156,1030,1030,.007)
        tone(at,.12,.142,2060,2060,.005)
      }
    })],
    ['canvas',()=>sample('canvas',.72,()=>{
      air(.012,.78,.39,363,5635,.041)
      air(.029,1.6,.42,105,672,.027)
      for(let i=0;i<19;i++)air(.07+.021*i+rnd()*.018,.23,.08,882,9055)
    })],
    ['open',()=>sample('open',1.71,()=>{
      air(0,1.91,.55,168,3631,.026)
      snap(.076,.81,.67);snap(.16,.63,1.39)
      air(.22,1.39,.53,91,680,.13)
      air(.32,2.9,.41,220,7120)
      air(.34,4.69,.77,47,413,.009)
      tone(.34,.73,.51,203,48)
      for(let i=0;i<15;i++)air(.376+i*.047+rnd()*.031,.77-i*.043,.19,322,2868)
      snap(.79,.34,.96)
      air(.67,.96,.92,73,1280,.117)
    })],
    ...Array.from({length:4},(_,i)=>[
      'earth'+i,()=>sample('earth'+i,.42,()=>{
        air(0,1.93,.23,33,334,.007)
        tone(.004,.41,.14,167+rnd()*13,68)
        air(.004,1.39,.19,185,1151,.009)
        for(let j=0;j<18;j++)air(.021+random()**2*.19,.064+random()*.323,.051,630+rnd()*317,2303+random()*6808)
        air(.094,.36,.193,630,4382,.027)
      })
    ]),
    ['land',()=>sample('land',.75,()=>{
      tone(0,.66,.46,177,55)
      air(0,3.46,.56,37,419,.008)
      air(.02,1.84,.29,84,1643,.011)
      snap(.096,.45,.71);snap(.23,.27,1.58)
    })],
    ['empty',()=>sample('empty',.159,()=>snap(.004,.68,1.34))],
    ['release',()=>sample('release',.66,()=>{
      air(0,.86,.41,332,3200,.1)
      snap(.128,.63,.82)
      air(.153,.8,.32,780,5420,.037)
      snap(.273,.65,1.21)
    })],
    ['seat',()=>sample('seat',.49,()=>{
      air(.008,.86,.25,268,3619,.041)
      snap(.106,.78,.75);snap(.17,.41,.94)
      tone(.11,.61,.17,177,75)
    })],
    ['bark',()=>sample('bark',.45,()=>{
      air(0,1.93,.22,180,6832);tone(0,.5,.29,470,140)
      for(let i=0;i<9;i++)air(random()*.19,.43,.106,1143,6700)
    })],
    ['zip',()=>sample('zip',.46,()=>{
      // One click per tooth. The slider speeds up through the middle, which
      // is what gives a zipper its rising and falling note.
      for(let i=0,t=.012;i<96&&t<.4;i++){
        const k=t/.4,speed=.35+1.2*fsin(k*Math.PI)
        air(t,(.5+.5*speed)*(.75+.5*rnd()),.0075,1500+900*speed,5200+3600*speed,.0006)
        t+=.0062/speed*(.93+.14*rnd())
      }
      air(.004,.55,.4,420,2300,.09)
      snap(.405,.2,1.5)
    })],
    ['swing',()=>sample('swing',.23,()=>{air(0,2.81,.21,145,1800,.091,2.3);air(.063,1.6,.13,1110,3400,.029)})]
  ]
  const waterSet=new Set(waterClipNames)
  const pending=new Set(queue.map(([id])=>id))
  let cursor=0,pumping=false,doneResolve
  const synthReady=new Promise(r=>{doneResolve=r})
  function stepOne(){
    if(cursor>=queue.length){doneResolve();return false}
    const [id,build]=queue[cursor++]
    pending.delete(id)
    build()
    if(cursor>=queue.length){doneResolve();return false}
    return true
  }
  function ensure(id){
    if(bank[id])return
    if(waterSet.has(id)){waterSample(id);return}
    if(!pending.has(id))return
    while(pending.has(id)&&stepOne()){}
  }
  function warm(){
    if(pumping||cursor>=queue.length)return
    pumping=true
    const pump=()=>{
      if(stepOne())setTimeout(pump,45)
    }
    setTimeout(pump,45)
  }
  if(offline){
    while(stepOne()){}
  }
  return {ensure,warm,synthReady}
}

function stepWave(w,dt){
  w.phase+=dt/w.period
  if(w.phase>=1){
    w.phase-=1
    // Non-repetitive organic ocean sets: alternate occasional larger rollers & calmer intervals.
    w.setPhase=(w.setPhase+1)%w.setLen
    if(w.setPhase===0){w.setLen=3+floor(random()*4);w.setAmp=.72+.34*random()}
    w.period=4.9+random()*3.8
    w.amp=w.setAmp*(.74+.32*random())
    w.panJitter=(random()-.5)*.22
  }
  const p=w.phase
  // Asymmetric breaking wave: steep curl build (0..0.24), frothy wash peak, slow natural drain (0.24..1).
  const wash=p<.24?smooth(p/.24):Math.pow(1-(p-.24)/.76,1.65)
  // Receding shingle/foam hiss peaks slightly after the wave wash breaks and drags back across sand.
  const fp=(p+.84)%1
  const foam=fp<.20?smooth(fp/.20):Math.pow(1-(fp-.20)/.80,1.9)
  w.wash=wash*w.amp
  w.foam=foam*w.amp
}

// Clip, close level, nominal speed, maximum audible distance in metres.
// Keep hand work well below a horn or a running saw.
const survivalCues={
  rummage:['drawerOpen',.43],cutLock:['boltCut',.69],dig:['shovelDig',.52],shovelDig:['shovelDig',.52],
  metalTrunk:['metalTrunk',.67,1,65],
  paperNote:['paperNote',.26],pencilMark:['pencilMark',.19],clothRip:['clothRip',.37],
  chamber:['chamber',.44,1,24],thermalClick:['thermalClick',.16,1,4],
  wrenchRepair:['wrenchRepair',.48],fireIgnite:['fireIgnite',.42],meatSizzle:['meatSizzle',.25],
  potBoil:['potBoil',.29],waterPour:['waterPour',.32],bowDraw:['bowDraw',.21],
  bowRelease:['bowRelease',.74],arrowHit:['arrowHit',.72,1,100],flareStrike:['flareStrike',.51],
  meleeHeavy:['meleeHeavy',.42],meleeBlock:['meleeBlock',.62],meleeParry:['meleeParry',.73],
  meleeShove:['meleeShove',.47],logSnap:['logSnap',.66],wallChop:['wallChop',.67],chopAxe:['chopAxe',.64],
  mineDrip:['mineDrip',.22,1,18],mineCreak:['mineCreak',.145,1,28],
  fuelSiphon:['fuelSiphon',.35],engineCrankFail:['engineCrankFail',.61,1,85],
  carHorn:['carHorn',.92,1,220],tinAlarm:['tinAlarm',.78,1,105],chainsawRev:['chainsawRev',.82,1,145],
  millStart:['sawmillLoop',.49,.4,155],millStop:['sawmillLoop',.54,1,155],
  projectRestored:['wrenchRepair',.5,.84],flotsam:['waterPour',.22,.69],
  supplyDrop:['metalTrunk',.72,.72,150],migration:['distantHorde',.46,.93,650]
}
const arrowImpacts={
  wood:'arrowHit',bark:'arrowHit',tree:'arrowHit',flesh:'arrowHitFlesh',
  stone:'arrowHitStone',concrete:'arrowHitStone',metal:'arrowHitMetal'
}
const infectedCue=name=>name==='horde'||name.startsWith('zombie')||name==='bruteRoar'||name==='stalkerHiss'
const callerRole={bruteRoar:'brute',stalkerHiss:'stalker',zombieHowl:'howler'}
// Each bubble size already has a distinct pitch. Keep playback scatter
// small enough that a large drop cannot rise into the next one's range.
const pitchSpread={mineDrip:.022,mineCreak:.06,bowRelease:.008}
const containerCues={
  cabinet:'cabinetLatch',cabinetLatch:'cabinetLatch',medCabinet:'cabinetLatch',fridge:'cabinetLatch',glovebox:'cabinetLatch',
  trunk:'metalTrunk',metal:'metalTrunk',metalTrunk:'metalTrunk',wreckTrunk:'metalTrunk',toolbox:'metalTrunk',
  locker:'metalTrunk',baitLocker:'metalTrunk',shippingContainer:'metalTrunk',armoryCage:'metalTrunk',
  supplyPod:'metalTrunk',supplyDrum:'metalTrunk'
}

export function createSound(){
  let scape,ctx,bank,ensureSynth,warmSynth,weaponsTask,bus,ambience,outdoors,waterFilter,subBus,limiter
  let survivalAudio,bowDraw=null,hushAt=0
  let dripAt=0,creakAt=0,inSump=false
  const emitters={sawmill:null,generator:null,hearth:[],radio:null,migration:null,mineBed:{gain:0}}
  const receiver={target:{x:-172,z:244}},mill={x:174.3,z:191.5}
  let motor,voices,brush,winter,ready,active=false,timeout,loops,flutter=0,foot=0,last=-1
  let room=false,shelter=null,roomAt=-1,shoreAt=-1,surf=null,wakeLoop=null,subLoop=null,lastWaveT=-1
  let surfQuiet=0,wakeQuiet=0,subQuiet=0,lastCoastX=1e9,lastCoastZ=1e9,lastCoastYaw=1e9,lastCoastCabin=null
  let fired=-1,reloadHead=-1,timberAt=-1,timberTask
  let paramLast=new WeakMap()
  function setParam(param,value,now,t=.071,eps=1e-4){
    const prev=paramLast.get(param)
    if(prev!==undefined&&abs(value-prev)<=eps)return
    paramLast.set(param,value)
    param.setTargetAtTime(value,now,t)
  }
  function stopLayer(layer,now){
    if(!layer)return
    paramLast.delete(layer.gain)
    layer.gain.setTargetAtTime(0,now,.06)
    layer.src?.stop?.(now+.4)
  }
  // Set while a teammate's sound is being scheduled.
  let mix=null,traffic=null,desk=null
  const takes={ak:-1,usp:-1,wadeShallow:-1,wadeDeep:-1,plunge:-1,swimEntry:-1,swimPull:-1,swimTread:-1,waterHit:-1}
  const coast={dist:999,depth:0,offshore:0,proximity:0,pan:0}
  const waveA={phase:.12,period:6.3,amp:.88,setPhase:0,setLen:4,setAmp:.92,panJitter:0,wash:0,foam:0}
  const waveB={phase:.61,period:7.4,amp:.82,setPhase:2,setLen:5,setAmp:.86,panJitter:0,wash:0,foam:0}
  const vary=(r=.09)=>1+r*(2*random()-1)
  function pickTake(group,count){
    const prev=takes[group]??-1
    const idx=prev<0?floor(random()*count):(prev+1+floor(random()*(count-1)))%count
    takes[group]=idx
    return group+idx
  }
  function ensureWeapons(){
    if(weaponsTask||!ctx)return weaponsTask
    weaponsTask=Promise.all([
      loadReports(ctx,bank),
      loadWav(ctx,bank,rifleAudio,['ak0','ak1','ak2','ak3','akReturn']),
      loadWav(ctx,bank,pistolAudio,['usp0','usp1','usp2','uspReturn']),
      loadWav(ctx,bank,handlingAudio,[
        'akCatch','akOut','akHook','akSeat','akRack','akBolt',
        'uspCatch','uspOut','uspIn','uspSeat','uspSlide','grip','fabric','latch'
      ])
    ]).catch(e=>console.warn('Could not load weapon recordings.',e))
    return weaponsTask
  }
  function ensureTimber(){
    return timberTask??=loadTimber(ctx,bank).catch(e=>console.warn('Could not load wood contacts.',e))
  }
  function play(id,gain,speed=1,pan=0,delay=0,loop=false){
    if(!bank[id])ensureSynth?.(id)
    const entry=bank[id]
    if(!entry)return null
    const src=ctx.createBufferSource(),level=ctx.createGain()
    const sliced=!(entry instanceof AudioBuffer)
    src.buffer=sliced?entry.buf:entry
    src.playbackRate.value=speed
    src.loop=loop
    level.gain.value=gain*(mix?.gain??1)
    let dest=loop?ambience:scape.input
    if(mix){
      pan=max(-1,min(1,pan*.25+mix.pan));delay+=mix.delay
      const far=ctx.createBiquadFilter()
      far.type='lowpass';far.frequency.value=mix.cut;far.connect(dest);dest=far
    }
    const when=ctx.currentTime+delay
    let panParam=null
    if(!loop&&pan===0){
      src.connect(level);level.connect(dest)
    }else{
      const stereo=ctx.createStereoPanner()
      stereo.pan.value=pan
      src.connect(level);level.connect(stereo);stereo.connect(dest)
      panParam=stereo.pan
    }
    if(sliced){
      if(loop){
        src.loopStart=entry.offset
        src.loopEnd=entry.offset+entry.duration
        src.start(when,entry.offset+random()*entry.duration)
      }else{
        // The duration is measured on the source buffer's time axis.
        src.start(when,entry.offset,entry.duration)
      }
    }else{
      src.start(when,loop?random()*entry.duration:0)
    }
    return {src,gain:level.gain,pan:panParam}
  }
  // Filtered looping layer for ocean surf, foam backwash, swim wake, or underwater bed.
  function playFilteredLoop(id,speed,pan,filterType,freq,q,dest=ambience){
    if(!bank[id])ensureSynth?.(id)
    const entry=bank[id]
    if(!entry)return null
    const src=ctx.createBufferSource(),flt=ctx.createBiquadFilter(),level=ctx.createGain(),stereo=ctx.createStereoPanner()
    src.buffer=entry;src.loop=true;src.playbackRate.value=speed
    flt.type=filterType;flt.frequency.value=freq;flt.Q.value=q
    level.gain.value=0;stereo.pan.value=pan
    src.connect(flt);flt.connect(level);level.connect(stereo);stereo.connect(dest)
    src.start(ctx.currentTime,random()*entry.duration)
    return {src,gain:level.gain,freq:flt.frequency,pan:stereo.pan}
  }
  function ensureSurf(){
    if(surf||!ctx)return surf
    surf={
      swellL:playFilteredLoop('surfSwell',.967,-.52,'lowpass',420,.7),
      swellR:playFilteredLoop('surfSwell',1.031,.52,'lowpass',420,.7),
      washA:playFilteredLoop('surfWash',.972,-.36,'lowpass',520,.74),
      washB:playFilteredLoop('surfWash',1.028,.36,'lowpass',520,.74),
      foamA:playFilteredLoop('surfFoam',.985,-.32,'bandpass',2900,.65),
      foamB:playFilteredLoop('surfFoam',1.019,.32,'bandpass',3200,.65)
    }
    return surf
  }
  function ensureWake(){
    if(wakeLoop||!ctx)return wakeLoop
    wakeLoop=playFilteredLoop('swimWake',1,0,'lowpass',1500,.72,bus)
    return wakeLoop
  }
  function ensureSubLoop(){
    if(subLoop||!ctx)return subLoop
    if(!bank.underwater)ensureSynth?.('underwater')
    const entry=bank.underwater
    if(!entry)return null
    const src=ctx.createBufferSource(),level=ctx.createGain()
    src.buffer=entry;src.loop=true;level.gain.value=1
    src.connect(level);level.connect(subBus)
    src.start(ctx.currentTime,random()*entry.duration)
    subLoop={src,gain:level.gain}
    return subLoop
  }
  function recordedShot(id,indoors,burst=0,yaw=0){
    if(!reports[id]||!bank[id+'0'])return false
    const take=group=>pickTake(group,reports[group].length)
    const scout=id==='scout',distance=mix?.d??0
    const far=scout?smooth((distance-28)/60):0
    const gain=(mix?1:.76)*vary(.025)*(1-.12*burst)
    // Blend to the separate downrange microphone for a distant Scout.
    if(far<1)play(take(id),gain*sqrt(1-far),vary(.014))
    if(far>0)play('scoutFar0',gain*sqrt(far),vary(.014))
    // Leave room for previous shots in a burst. Inside, the shorter
    // room impulse in scape.input supplies the early reflections.
    const pan=mix?0:.16*cos(yaw*2+.49)+.054*(random()-.5)
    play(take(id+'Tail'),(indoors?.18:1)*(1-.54*burst),vary(.025),pan,.048+.012*random())
    // Slides and latches in these clips line up with the first-person
    // ejection frames at 391 ms (bolt) and 298 ms (pump).
    const action=max(0,1-distance/18)
    if(action&&scout)play(take('bolt'),.27*action,1,.095,.17)
    if(action&&id==='shotgun')play(take('pump'),.285*action,1,.047,.115)
    return true
  }
  function gunshot(weapon,yaw=0){
    const now=ctx.currentTime
    const burst=clamp((.36-(now-fired))/.25)
    fired=now
    scape.shot()
    if(!recordedShot(weapon,room,burst,yaw)){
      const rifle=weapon!=='usp'&&weapon!=='mp5',id=rifle?'ak':'usp'
      play(pickTake(id,rifle?4:3),(rifle?.79:.71)*vary(.027)*(1-.092*burst),vary(rifle?.023:.033))
      const pan=.16*cos(yaw*2+.49)+.054*(random()-.5)
      play(id+'Return',(rifle?1.11:.96)*(1-.42*burst)*(room?.38:1),vary(.066),pan,.011*random())
    }
    // Briefly mask the continuous wind under the blast. Repeated shots
    // hold this dip until the last report. Existing echoes stay audible.
    paramLast.delete(ambience.gain)
    ambience.gain.cancelScheduledValues(now)
    ambience.gain.setTargetAtTime(.46,now,.013)
    ambience.gain.setTargetAtTime(1,now+.25,.49)
  }
  // Schedule only the next few milliseconds of the *current* animation.
  // Interrupting the reload therefore cancels all later stages. The
  // simulator's "equip" at mag lock does not add a second synthetic clack.
  function handling({weapon,reload,ammo}){
    if(!(reload>=0)||!reloadCues[weapon]){reloadHead=-1;return}
    if(!weaponsTask)ensureWeapons()
    const length=guns[weapon].reload
    const t=reload*length,next=t+.036
    if(next<reloadHead)reloadHead=-1
    for(const [at,key,peak,gain,pan,empty] of reloadCues[weapon]){
      if(empty&&ammo?.[weapon]!==0)continue
      const cue=at*length-peak
      if(cue<=reloadHead||cue>next||cue<t-.066)continue
      const speed=vary(.026)
      play(key,gain*vary(.047),speed,pan,max(0,at*length-peak/speed-t))
    }
    reloadHead=next
  }
  function resume(){
    if(!window.AudioContext)return
    clearTimeout(timeout)
    if(!ctx){
      // Lock live AudioContext to 48 kHz (native rate of WAV/MP3 sources) to avoid
      // 2x decode/resampling overhead on 96 kHz system audio devices.
      try{ctx=new AudioContext({latencyHint:'interactive',sampleRate:48000})}
      catch{ctx=new AudioContext({latencyHint:'interactive'})}
      const offline=typeof OfflineAudioContext!=='undefined'&&ctx instanceof OfflineAudioContext
      limiter=ctx.createDynamicsCompressor()
      limiter.threshold.value=-12;limiter.knee.value=9
      limiter.ratio.value=5;limiter.attack.value=.001;limiter.release.value=.196
      bus=ctx.createGain();bus.gain.value=0
      // Gunshots duck the wind independently of rain. Rock shelters the
      // listener from both, leaving close movement and the mine audible.
      outdoors=ctx.createGain();outdoors.connect(bus)
      ambience=ctx.createGain();ambience.connect(outdoors)
      waterFilter=ctx.createBiquadFilter()
      waterFilter.type='lowpass';waterFilter.frequency.value=21000;waterFilter.Q.value=.72
      bus.connect(waterFilter);waterFilter.connect(limiter)
      subBus=ctx.createGain();subBus.gain.value=0;subBus.connect(limiter)
      limiter.connect(ctx.destination)
      scape=createScape(ctx,bus)
      survivalAudio=createSurvivalAudio(ctx,scape.input)
      winter=createSnowAudio(ctx,ambience)
      voices=createInfectedAudio(ctx,scape.input,winter)
      motor=createMotor(ctx,bus)
      brush=createBrushAudio(ctx,outdoors)
      bank={}
      const synth=samples(ctx,bank,offline)
      ensureSynth=synth.ensure;warmSynth=synth.warm
      loops={
        rotor:play('rotor',0,1,0,0,true),
        airL:play('rush',0,.96,-.73,0,true),airR:play('rush',0,1.011,.73,0,true),
      }
      const startField=()=>loadField(ctx,bank).then(()=>{
        loops.wash=play('rotorWash',0,1,0,0,true)
        loops.fire=play('firewood',0,1,0,0,true)
        loops.woodL=play('boughs',0,.986,-.69,0,true)
        loops.woodR=play('boughs',0,1.024,.69,0,true)
      }).catch(e=>console.warn('Could not load the outdoor recordings.',e))
      if(offline){
        ready=Promise.all([ensureWeapons(),startField(),ensureTimber(),voices.ready,brush.ready,winter.ready,synth.synthReady])
      }else{
        // Defer first MP3 decode briefly past pointer-lock/AudioContext startup so
        // decoder init never contends with the initial cabin render frames.
        ready=new Promise(resolve=>setTimeout(()=>startField().finally(resolve),350))
      }
    }
    ctx.resume().catch(()=>{})
    active=true;last=-1;roomAt=-1;shoreAt=-1;lastWaveT=-1
    lastCoastX=1e9;lastCoastZ=1e9;lastCoastYaw=1e9;lastCoastCabin=null
    paramLast=new WeakMap()
    return ready
  }
  function stopDraw(){
    if(!bowDraw)return
    survivalAudio.fade(bowDraw,.025)
    bowDraw=null
  }
  function pause(){
    if(!ctx||!active)return
    active=false
    stopDraw()
    dripAt=creakAt=0
    survivalAudio.stopAll()
    paramLast.delete(bus.gain);paramLast.delete(subBus.gain)
    bus.gain.setTargetAtTime(0,ctx.currentTime,.009)
    subBus.gain.setTargetAtTime(0,ctx.currentTime,.009)
    timeout=setTimeout(()=>{if(!active)ctx.suspend().catch(()=>{})},71)
  }
  function mineSound(name,s,depth){
    const angle=random()*tau,d=1.8+random()*(name==='mineDrip'?5:8)
    const at={x:(s.x??0)+d*cos(angle),z:(s.z??0)+d*sin(angle),y:(s.y??0)+(name==='mineDrip'?-1.5:1.7)}
    survivalEvent(name,s,at,null,depth*vary(.24))
  }
  function updateMine(s,depth,now){
    emitters.mineBed.gain=depth
    if(!depth){dripAt=creakAt=0;return}
    const sump=s.x>=278&&s.x<=291&&s.z>=-306&&s.z<=-290
    // Entering the flooded heading shortens even a pending dry interval.
    if(now>=dripAt||sump&&!inSump){
      if(dripAt&&now>=dripAt)mineSound('mineDrip',s,depth)
      dripAt=now+(sump?1.1+2.1*random():3.6+5.2*random())
    }
    inSump=sump
    if(now>=creakAt){
      if(creakAt)mineSound('mineCreak',s,depth)
      creakAt=now+7+9*random()
    }
  }
  function updateSurvival(s,volume,now,mine){
    const projects=s.worldContent?.projects,sites=s.build?.activeEmitters?.()
    const saw=projects?.millActive?.()??projects?.cedarMill?.active
    emitters.sawmill=saw===true?projects?.cedarMill??mill:saw
    emitters.generator=sites?.generators
    const fires=emitters.hearth
    fires.length=0
    if(sites?.fires)for(const fire of sites.fires)fires.push(fire)
    const home=shelter??s.base,stove=s.cabinStove??home?.stove
    if(stove?.lit||stove?.active||stove===true||home?.stoveLit||home?.stoveUntil>s.time){
      fires.push(stove?.x!=null?stove:home)
    }
    emitters.radio=s.survival?.radioOn?receiver:null
    const migration=emitters.migration=s.ecology?.activeMigration?.(s)
    // A shot buys at least eleven seconds of quiet. Renew it through the
    // warning and transit without drawing a new random duration every frame.
    if(migration?.birdsSilent&&now>=hushAt){scape.shot();hushAt=now+10}
    updateMine(s,volume*mine,now)
    survivalAudio.updateLoops(s,volume,emitters)
  }
  function update(state,volume=.5){
    if(!active)return
    // The pack, swimming and two-handed jobs can clear a pull silently.
    if(bowDraw&&(!state.bow||!state.pull))stopDraw()
    handling(state)
    const now=ctx.currentTime
    if(now-last<1/36)return
    const dt=lastWaveT>=0?min(.12,max(0,now-lastWaveT)):1/36
    last=now;lastWaveT=now
    // Defer weapon loading & non-cabin synth warmup until leaving the helicopter cabin.
    if(state.phase!=='cabin'){
      if(!weaponsTask)ensureWeapons()
      if(!timberTask&&(state.axe||state.logs))ensureTimber()
      warmSynth?.()
    }
    motor(state.vehicle)
    engines(state,now)
    brush.update(state)
    voices.update(state)
    const {phase,time,phaseTime,exitTime,altitude,move,sprint,vy,swayX,yaw}=state
    const cabin=phase==='cabin',ground=phase==='ground',open=phase==='chute'
    const elapsed=cabin?0:time-exitTime
    const rotor=cabin?.61:.92*exp(-elapsed*.57)
    const gust=cabin?.12:ground?.044+.036*move+.084*sprint:.149+.39*clamp(-vy/39)+.14*(state.dive||0)+.054*abs(swayX)
    const trees=ground?1:cabin?0:clamp(1-altitude/76)
    const set=(param,value,t=.071,eps=1e-4)=>setParam(param,value,now,t,eps)
    const vol=clamp(volume)
    const cave=ground?(state.mineDepth||0):0
    const mine=smooth((cave-.15)/.7)
    set(outdoors.gain,1-mine,.12)
    const sub=ground?clamp(state.submersion??0):0
    set(bus.gain,vol*(1-.22*sub),.02)
    // Smooth acoustic low-pass damping when camera dips near/under the water surface.
    const maxCut=min(21000,ctx.sampleRate*.45)
    const cutHz=sub>.001?maxCut*Math.pow(380/maxCut,Math.pow(sub,.72)):maxCut
    set(waterFilter.frequency,cutHz,.048,1)
    set(waterFilter.Q,.72+.55*sub,.06,1e-3)
    if(sub>.005){ensureSubLoop();subQuiet=0}
    else if(subLoop){
      subQuiet+=dt
      if(subQuiet>1.8){stopLayer(subLoop,now);subLoop=null;subQuiet=0}
    }
    set(subBus.gain,sub>.001?vol*sub*.34:0,.065)
    if(now>roomAt){
      roomAt=now+.16
      shelter=ground?state.home?.():null
      room=!!shelter
    }
    const outside=room?.24:state.vehicle?.46:1
    winter.update(state,room)
    const pitch=1-.115*clamp(elapsed*.42),pan=cabin?.12*sin(yaw):.72*cos(yaw)*clamp(elapsed*.75)
    if(cabin||rotor>=.0002){
      if(!loops.rotor)loops.rotor=play('rotor',0,1,0,0,true)
      if(!loops.wash&&bank.rotorWash)loops.wash=play('rotorWash',0,1,0,0,true)
      if(loops.rotor){
        set(loops.rotor.gain,rotor*(loops.wash?.135:1))
        set(loops.rotor.src.playbackRate,pitch,.19,1e-3)
        set(loops.rotor.pan,pan,.071,1e-3)
      }
      if(loops.wash){
        set(loops.wash.gain,rotor*.92)
        set(loops.wash.src.playbackRate,pitch,.19,1e-3)
        set(loops.wash.pan,pan,.071,1e-3)
      }
    }else if(loops.rotor||loops.wash){
      stopLayer(loops.rotor,now);loops.rotor=null
      stopLayer(loops.wash,now);loops.wash=null
    }
    if(loops.fire){
      set(loops.fire.gain,max(0,1-(state.fireDistance??99)/19)**2*.81*outside)
      const canopy=trees*.072*outside*(1-.72*(state.weather?.rain??0))*(1-.93*snowCover(state.x,state.z))
      set(loops.woodL.gain,canopy,.31)
      set(loops.woodR.gain,canopy,.31)
    }
    const air=gust*outside*(ground?.41:1)
    set(loops.airL.gain,air*(1-.16*swayX))
    set(loops.airR.gain,air*(1+.16*swayX))
    // Coastal surf & shoreline waves scaled smoothly by distance & bearing to ocean.
    if(now>shoreAt){
      shoreAt=now+.16
      const sx=state.x??0,sz=state.z??0,sy=yaw??0
      const dx=sx-lastCoastX,dz=sz-lastCoastZ
      if(cabin!==lastCoastCabin||dx*dx+dz*dz>=1||abs(sy-lastCoastYaw)>=.03){
        lastCoastCabin=cabin;lastCoastX=sx;lastCoastZ=sz;lastCoastYaw=sy
        if(state.land&&!cabin)probeCoast(state.land,sx,sz,sy,coast)
        else{coast.dist=999;coast.depth=0;coast.offshore=0;coast.proximity=0;coast.pan=0}
      }
    }
    const altFade=cabin?0:ground?1:clamp(1-(altitude??0)/120)
    const surfMix=coast.proximity*altFade*outside
    const audibleSurf=surfMix*(1-mine)>.004
    if(audibleSurf||surf){
      if(audibleSurf){
        if(!surf)ensureSurf()
        surfQuiet=0
      }else surfQuiet+=dt
      if(surf&&surfQuiet>2.5){
        stopLayer(surf.swellL,now);stopLayer(surf.swellR,now)
        stopLayer(surf.washA,now);stopLayer(surf.washB,now)
        stopLayer(surf.foamA,now);stopLayer(surf.foamB,now)
        surf=null;surfQuiet=0
      }else if(surf){
        stepWave(waveA,dt);stepWave(waveB,dt)
        const basePan=coast.pan
        const breakZone=1-.58*coast.offshore
        const shingleZone=coast.dist<42?Math.pow(1-coast.dist/42,1.5)*(1-.82*coast.offshore):0
        const waveEnergy=.5*(waveA.wash+waveB.wash)
        // 1. Deep rolling ocean swell (broad stereo bed + slow wave-set surge).
        const swellLevel=surfMix*(.14+.075*waveEnergy)
        const swellCut=210+185*waveEnergy+(1-coast.proximity)*-50
        set(surf.swellL.gain,swellLevel*(1-.26*basePan),.18)
        set(surf.swellR.gain,swellLevel*(1+.26*basePan),.18)
        set(surf.swellL.freq,max(120,swellCut),.22,1)
        set(surf.swellR.freq,max(120,swellCut*1.06),.22,1)
        // 2. Breaking shoreline wave wash (asymmetric rolling crests, swept lowpass cutoff).
        const washScale=surfMix*breakZone*.155
        set(surf.washA.gain,washScale*waveA.wash,.14)
        set(surf.washB.gain,washScale*waveB.wash,.14)
        set(surf.washA.freq,320+1620*clamp(waveA.wash),.15,2)
        set(surf.washB.freq,340+1560*clamp(waveB.wash),.15,2)
        set(surf.washA.pan,max(-.85,min(.85,basePan-.34+waveA.panJitter)),.24,2e-3)
        set(surf.washB.pan,max(-.85,min(.85,basePan+.34+waveB.panJitter)),.24,2e-3)
        // 3. Receding shoreline shingle & foam fizz (peaks right after each breaking wave).
        const foamScale=altFade*outside*shingleZone*.078
        set(surf.foamA.gain,foamScale*waveA.foam,.16)
        set(surf.foamB.gain,foamScale*waveB.foam,.16)
        set(surf.foamA.pan,max(-.85,min(.85,basePan-.28+waveA.panJitter)),.24,2e-3)
        set(surf.foamB.pan,max(-.85,min(.85,basePan+.28+waveB.panJitter)),.24,2e-3)
      }
    }
    // The master bus applies the slider once to both loops and one-shots.
    // At zero release the voices entirely, including the handheld receiver.
    updateSurvival(state,vol>0&&!cabin?1:0,now,mine)
    // The wildlife scheduler shares a bus with footsteps and breathing.
    // Fade its day/night activity without changing the world's weather.
    if(mine){
      const w=state.weather,weather={...w,day:(w?.day??1)*(1-mine),night:(w?.night??0)*(1-mine)}
      const listener=Object.create(state,{weather:{value:weather}})
      scape.update(listener,dt,room||mine>.5,coast.dist)
    }else scape.update(state,dt,room,coast.dist)
    // Continuous close-up swimmer body wake & water lapping while in deep water.
    const swimLevel=ground?clamp(state.swimBlend??(state.swimming?1:0)):0
    if(swimLevel>.01||wakeLoop){
      if(swimLevel>.01){
        if(!wakeLoop)ensureWake()
        wakeQuiet=0
      }else wakeQuiet+=dt
      if(wakeLoop&&wakeQuiet>1.8){
        stopLayer(wakeLoop,now);wakeLoop=null;wakeQuiet=0
      }else if(wakeLoop){
        const spd=clamp(Math.hypot(state.vx??0,state.vz??0)/4.2)
        const wakeGain=swimLevel*(.052+.125*spd+.048*(state.swimSprint??0))
        set(wakeLoop.gain,wakeGain,.09)
        set(wakeLoop.freq,780+1550*spd+420*(state.swimSprint??0),.11,2)
      }
    }
    if(open&&phaseTime>1.43&&now>flutter){
      flutter=now+.49+random()*1.57
      play(bank.cloth?'cloth':'canvas',.106,vary(.25),random()*1.8-.9)
    }
  }
  // Where something is heard from: quieter, duller and later with distance.
  function place(from,state,reach){
    const dx=from.x-(state.x??0),dz=from.z-(state.z??0),dy=from.y!=null&&state.y!=null?from.y-state.y:0
    const d=Math.hypot(dx,dy,dz),yaw=state.yaw??0
    const side=(dx*cos(yaw)-dz*sin(yaw))/max(1,d)
    return {d,gain:1/(1+d*reach),pan:.86*side,cut:min(ctx.sampleRate*.45,15500/(1+.045*d)),delay:min(1.2,d/343)}
  }
  // Join the recording to the dry source *before* its distance filter.
  // A single arrival time, panner, room send and fade cover both parts.
  function foley(name,layer,heavy){
    const pitch=layer.src.playbackRate.value
    function accent(clip,gain,speed,trim,length,lag=0,cut){
      if(!clip)return
      const src=ctx.createBufferSource(),amp=ctx.createGain()
      const rate=speed*pitch,when=layer.when+lag/pitch
      const end=when+length/rate
      src.buffer=clip.buf??clip;src.playbackRate.value=rate
      amp.gain.setValueAtTime(0,when)
      amp.gain.linearRampToValueAtTime(gain,when+.0007)
      amp.gain.setValueAtTime(gain,when+.62*(end-when))
      amp.gain.linearRampToValueAtTime(0,end)
      src.connect(amp)
      if(cut){
        const low=ctx.createBiquadFilter()
        low.type='lowpass';low.Q.value=-3;low.frequency.value=cut
        amp.connect(low);low.connect(layer.input)
      }else amp.connect(layer.input)
      src.start(when,(clip.offset??0)+trim,length)
    }
    if(name==='meleeParry'){
      // The latch starts 28 ms into its slot. Use just the first close
      // clack of the catch on alternate blows, before the bolt follows.
      if(random()<.5)accent(bank.latch,.398,1.25+.2*random(),.027,.087)
      else accent(bank.akCatch,.398,1.25+.2*random(),.026,.04)
    }else if(name==='meleeBlock'){
      accent(voices.takeStrike('bump'),heavy?.51:.4,heavy?.76:.98,.016,heavy?.048:.066,0,heavy?310:610)
      accent(bank.grip,heavy?.31:.18,heavy?.86:1.15,.083,heavy?.066:.061,.006,1420)
    }else if(name==='meleeHeavy'){
      accent(bank.grip,.12,1.1,.078,.048,0,2260)
    }else if(name==='meleeShove'){
      accent(bank.fabric,.28,1.13,.01,.108)
      accent(voices.takeStrike('bump'),.36,.92,.017,.102,.078,520)
    }else if(name==='logSnap'||name==='wallChop'||name==='chopAxe'){
      // A teammate can start building before the listener equips an axe.
      if(!timberTask)ensureTimber()
      const log=name==='logSnap',wall=name==='wallChop'
      const knock=pickTake('knock',4),trim=[.056,.063,.06,.056][takes.knock]
      accent(bank[knock],wall?.51:.39,log?.84:wall?1.02:.93,trim,log?.068:.107,log?.074:0)
      if(log){
        accent(bank.bang,.16,.88*vary(.064),.066,.084,.048,1540)
        accent(bank.timber,.21,.94*vary(.056),0,.086,.041+.003*random())
      }else{
        accent(bank[pickTake('fibre',brushCues.snap.length)],wall?.28:.22,wall?.98:1.11,0,.092,.008+.011*random())
      }
    }else if(name==='mineCreak'){
      accent(bank.creak,.55,.62*vary(.09),.026,.49,.066,1820)
    }
  }
  // The survival player applies absorption, attenuation and propagation.
  function survivalEvent(name,state,hit,from,scale=1){
    const [clip,gain,speed=1,range=58]=survivalCues[name]
    let source=hit?.x!=null&&hit?.z!=null?hit:from
    // The storm reports a count. Locate the closest fresh piece of debris
    // so a wash on the shore never sounds like a bottle inside a cabin.
    if(name==='flotsam'&&!source&&hit?.count){
      const pieces=state.worldContent?.replenish?.flotsam
      let nearest=Infinity
      if(pieces)for(let i=max(0,pieces.length-hit.count);i<pieces.length;i++){
        const p=pieces[i],d=(p.x-state.x)**2+(p.z-state.z)**2
        if(d<nearest){nearest=d;source=p}
      }
    }
    const at=source?place(source,state,.12):null
    const distance=at?.d??hit?.distance??0
    if(name==='supplyDrop'&&hit?.code&&state.survival?.radioOn){
      survivalAudio.play('eltPing',{gain:.14,pitch:1.19,pan:(at?.pan??0)*.27})
    }
    if(distance>=range)return
    let pan=at?.pan??0,take=clip,delay
    if(name==='arrowHit'){
      take=arrowImpacts[hit?.surface]??'arrowHitSoil'
      // Hits resolve on the loose tick. Replace the ordinary sound delay
      // with arrow flight time, retaining the endpoint's spatial mix.
      delay=max(.025,min(1.15,distance/64))
    }
    if(name==='rummage')take=containerCues[hit?.kind??hit?.type]??clip
    if(name==='migration'){
      if(hit?.phase==='idle'||hit?.phase==='dissipating'||hit?.change==='behavior')return
      if(hit?.bearingDeg!=null)pan=.86*sin((state.yaw??0)+hit.bearingDeg*tau/360)
    }
    const indoors=distance>4&&(room||!!state.indoors)
    const slam=name==='meleeBlock'&&hit?.heavy
    if(slam)scale*=1.2
    const pitch=name==='bowDraw'?1:speed*vary(pitchSpread[name]??.035)
    const layer=survivalAudio.play(take,{gain:gain*scale,pan,distance,indoors,pitch:slam?pitch*.83:pitch,delay})
    if(layer)foley(name,layer,slam)
    if(name==='bowDraw'&&!from)bowDraw=layer
    if(name==='millStart'||name==='millStop'){
      // Spin the actual blade up under the continuous bed or let it coast
      // to a stop when the drive cuts out. Don't replay a full loop.
      const start=name==='millStart',t=ctx.currentTime+distance/343
      layer.src.playbackRate.setTargetAtTime(start?1:.19,t,start?.24:.51)
      layer.gain.setTargetAtTime(0,t+.23,start?.16:.38)
      layer.src.stop(t+(start?1.4:2.9))
    }
  }
  // The same events as below, made by a teammate somewhere in the valley.
  function remote(name,from,state,hit){
    if(!active)return
    if(Object.hasOwn(survivalCues,name))return survivalEvent(name,state,hit,from)
    // Calls track their own actor, range and propagation time. A howl
    // carries well beyond the ordinary 58 m limit on teammate actions.
    if(infectedCue(name)){
      if(name==='horde'||hit?.actor)return voices.event(name,state,hit??from)
      const at=hit?.x!=null&&hit?.z!=null?hit:from
      const role=at.role??callerRole[name]??'standard'
      const actor=from.actor??(at.role&&at.y!=null?at:{x:at.x,y:(at.y??state.y)-1.37,z:at.z,role})
      return voices.event(name,state,{...hit,actor})
    }
    const shot=name==='shot',at=place(from,state,shot?.019:name==='step'?.36:.12)
    if(at.d>(shot?420:name==='step'?20:58))return
    if(name==='step'){
      const strength=(.4+.16*(from.sprint||0))*(1-.63*(from.crouch||0))*at.gain,who={x:from.x,y:from.y,z:from.z,crouch:from.crouch,sprint:from.sprint,land:state.land}
      if(from.waterDepth>.05){mix=at;play(pickTake('wadeShallow',4),.6,vary(.11))}
      else if(!scape.step(who,strength,at.pan)&&!voices.playerStep(who,strength,at.pan)){mix=at;play('earth'+floor(random()*4),.42,vary(.14))}
      mix=null
      return
    }
    mix=at
    try{
      if(shot){
        ensureWeapons()
        if(!recordedShot(from.weapon,!!state.shelters?.inside?.(from))){
          const rifle=from.weapon!=='usp'&&from.weapon!=='mp5',id=rifle?'ak':'usp'
          play(id+floor(random()*(rifle?4:3)),1.05,vary(.03))
          play(id+'Return',.95,vary(.06),0,.02)
        }
        if(at.d<70)scape.shot()
      }else if(name==='reload'){ensureWeapons();play('grip',.3);play('latch',.42,.95,0,.5);play('latch',.5,1.1,0,1.5)}
      else if(name==='chute'){play('canvas',.7);play('open',.4)}
      else if(name==='ground'){
        if(!voices.snowStep({...from,land:state.land},.64*at.gain,at.pan,true))play('land',.6)
      }
      else if(name==='slash'){
        // The co-op knife packet shares one bit for charged and secondary.
        if(from.secondary||from.heavySwing)survivalEvent('meleeHeavy',state,hit,from)
        else play('swing',.5,1.14)
      }
      else if(name==='break'||name==='pound'){mix=null;event(name,state,hit)}
      else event(name,state,hit)
    }finally{mix=null}
  }
  // The nearest car driven by somebody else, heard from outside.
  function engines(state,now){
    const cars=state.team?state.fleet?.cars:null
    if(!cars&&!traffic)return
    let best=null,range=95
    if(cars)for(let i=0;i<cars.length;i++){
      const car=cars[i]
      if(!car.active||car===state.vehicle)continue
      const d=Math.hypot(car.x-state.x,car.z-state.z)
      if(d<range){range=d;best=car}
    }
    if(!best&&!traffic)return
    if(!traffic){
      const input=ctx.createGain(),tone=ctx.createBiquadFilter(),pan=ctx.createStereoPanner()
      tone.type='lowpass';input.gain.value=0
      input.connect(tone);tone.connect(pan);pan.connect(bus)
      traffic={input,tone,pan,motor:createMotor(ctx,input)}
    }
    traffic.motor(best)
    if(best){
      const at=place(best,state,.07)
      setParam(traffic.input.gain,at.gain*(state.vehicle?.5:1.15),now,.08)
      setParam(traffic.tone.frequency,700+5200/(1+.06*at.d),now,.1,2)
      setParam(traffic.pan.pan,at.pan,now,.08,2e-3)
    }
  }
  // Keys, hinge and chimes of the laptop. They also play while the valley
  // itself is silent.
  function ui(name,volume=.5){
    if(!ctx||!(volume>0))return
    if(!active){
      clearTimeout(timeout)
      ctx.resume().catch(()=>{})
      timeout=setTimeout(()=>{if(!active)ctx.suspend().catch(()=>{})},2600)
    }
    if(!desk){
      const noise=ctx.createBuffer(1,ctx.sampleRate*.5,ctx.sampleRate),lane=noise.getChannelData(0)
      for(let i=0;i<lane.length;i++)lane[i]=random()*2-1
      desk={noise,out:ctx.createGain()}
      desk.out.connect(limiter)
    }
    desk.out.gain.value=volume
    const t=ctx.currentTime+.004
    const rub=(at,length,freq,q,level,end=freq,type='bandpass')=>{
      const src=ctx.createBufferSource(),tone=ctx.createBiquadFilter(),g=ctx.createGain()
      src.buffer=desk.noise;tone.type=type;tone.Q.value=q
      tone.frequency.setValueAtTime(freq,t+at);tone.frequency.exponentialRampToValueAtTime(end,t+at+length)
      g.gain.setValueAtTime(.0001,t+at);g.gain.exponentialRampToValueAtTime(level,t+at+min(.004,length*.2));g.gain.exponentialRampToValueAtTime(.0001,t+at+length)
      src.connect(tone);tone.connect(g);g.connect(desk.out)
      src.start(t+at,random()*.4,length+.02)
    }
    const note=(at,freq,length,level,end=freq)=>{
      const o=ctx.createOscillator(),g=ctx.createGain()
      o.frequency.setValueAtTime(freq,t+at);o.frequency.exponentialRampToValueAtTime(end,t+at+length)
      g.gain.setValueAtTime(.0001,t+at);g.gain.exponentialRampToValueAtTime(level,t+at+.006);g.gain.exponentialRampToValueAtTime(.0001,t+at+length)
      o.connect(g);g.connect(desk.out);o.start(t+at);o.stop(t+at+length+.02)
    }
    const v=.92+.16*random()
    if(name==='key'){rub(0,.014,3300*v,1.1,.5);rub(.002,.03,900*v,1.4,.34);note(0,205*v,.03,.16,120);rub(.062,.01,2600*v,1.2,.11)}
    else if(name==='tap'){rub(0,.016,1900*v,1,.26);note(0,150*v,.026,.13,95);rub(.05,.012,1500*v,1,.1)}
    else if(name==='lidOpen'){
      rub(0,.012,2700,1.3,.4);note(.004,170,.04,.18,100)
      rub(.12,.34,420,3.4,.075,900);rub(.16,.3,1500,5,.02,2300);note(.47,120,.07,.1,75)
    }else if(name==='lidShut'){rub(0,.2,900,3.2,.06,400);note(.21,112,.1,.42,58);rub(.21,.03,1500,1,.4);rub(.24,.014,2900,1.3,.27)}
    else if(name==='chime'){note(0,659,.24,.075);note(.085,988,.34,.062)}
    else if(name==='deny'){note(0,233,.1,.1,208);note(.12,196,.15,.1,174)}
  }
  function event(name,state,hit){
    if(!active)return
    if(bowDraw&&!mix){
      const stowed=name==='equip'||name==='drop'&&!state.bow
      if(stowed||name==='bowDraw'||name==='bowRelease'||name==='bowCancel')stopDraw()
    }
    if(name==='bowCancel')return
    // The bow already schedules a flesh impact at the animal's position.
    if(name==='gameHit'&&hit?.weapon==='bow')return
    // Harvest and building can confirm a cut before the same swing emits
    // its generic strike. Keep the specific contact, including the last
    // cut when the original wall has already turned into a window.
    if(name==='wallChop'||name==='chopAxe'||name==='logSnap'&&hit?.surface==='wood')timberAt=state.time??ctx.currentTime
    if(Object.hasOwn(survivalCues,name))return survivalEvent(name,state,hit)
    const {weapon,swimming,crouch,sprint}=state
    if(name==='dressGame'){
      play('fabric',.22,vary(.1)*.88,-.17)
      play('swing',.27,vary(.08)*.74,.16,.042)
      play('earth1',.36,vary(.11)*.92,.08,.093)
    }else if(name==='gameHit'||name==='gameFall'||name==='gameStep'){
      const x=hit.x-state.x,z=hit.z-state.z,d=Math.hypot(x,z)
      if(d>(name==='gameStep'?19:58))return
      const pan=max(-1,min(1,(x*cos(state.yaw)-z*sin(state.yaw))/max(1,d)))
      const gain=(hit.deer||hit.object?.deer?1:.46)/(1+.22*d)
      if(name==='gameStep')play('earth1',gain*.21,vary(.084)*(hit.deer?1.08:1.49),pan)
      else if(name==='gameHit')play('earth1',gain*.72,.72*vary(.084),pan)
      else{
        play('land',gain*.83,vary(.04)*(hit.deer?.72:1.37),pan)
        play('fabric',gain*.73,.85*vary(.08),pan,.042)
      }
    }else if(name==='rung'){
      const metal=hit?.tier===3
      play(metal?'latch':bank.knock0?'knock'+floor(random()*4):'bark',.28,vary(.07)*(metal?1.11:.96),.12)
      play('fabric',.16,vary(.09),-.12,.038)
    }else if(name==='build'){
      play(bank.nailing?'nailing':'bark',.72,vary(.06),.09)
      if(hit?.tier===3)play('latch',.48,1.42*vary(),-.07,.066)
    }else if(name==='break'||name==='pound'){
      const d=Math.hypot(state.x-hit.x,state.z-hit.z)
      const gain=.86/(1+.128*d)
      const side=(hit.x-state.x)*cos(state.yaw)-(hit.z-state.z)*sin(state.yaw)
      const pan=max(-1,min(1,side/max(1,d)))
      play(bank.knock0?'knock'+floor(4*random()):'bark',gain,.69*vary(),pan)
      if(bank.bang)play('bang',gain*(name==='break'?.91:.38),.86*vary(),pan,.008)
      if(name==='break')play('bark',gain,.72,pan,.131)
    }else if(infectedCue(name)){
      voices.event(name,state,hit)
    }else if(name==='door'){
      if(!weaponsTask)ensureWeapons()
      const opening=hit?.open??true
      if(opening)play('latch',.39,.75,-.1)
      if(bank.creak){
        play(opening?'creak':'openWood',opening?.27:.22,vary(.09)*1.14,.17,opening?.053:0)
        if(!opening)play('shut',.57,vary(.086),.02,.233)
      }else play('land',.26,1.42,.13,.35)
    }else if(name==='paper'){
      play(bank.fold?'fold':'canvas',.52,(state.mapOpen?1.16:1.47)*vary(.045),-.08)
    }else if(name==='slash'){
      timberAt=-1
      if(!state.heavySwing)play('swing',.62,state.axe?.68:state.secondary?.79:1.14,.26,state.axe?.075:0)
    }else if(name==='strike'&&hit){
      if(state.axe&&hit.surface!=='flesh'){
        if(timberAt===(state.time??ctx.currentTime)){timberAt=-1;return}
        // Guests receive the carving sound with the host's acknowledgement.
        if(hit.build?.built&&hit.build.kind==='wall'&&hit.build.tier===1)return
        if(hit.surface==='bark')return survivalEvent('chopAxe',state,hit)
      }
      play(hit.surface==='flesh'?'earth1':'bark',.6,.86,.15)
      play('land',.41,1.44,.13)
    }else if(name==='pickup'||name==='consume'){
      if(!weaponsTask)ensureWeapons()
      play(bank.rustle?'rustle':'fabric',.32,vary(),-.14)
      play(name==='pickup'?'latch':'canvas',.21,.91,.22,.107)
    }else if(name==='pack'){
      // Opening swings the pack round and runs the zip, closing is shorter.
      const open=!!state.packOpen
      play(bank.rustle?'rustle':'canvas',open?.4:.32,(open?.94:1.12)*vary(.05),.1)
      if(open){
        play('zip',.16,(state.worn?.92:1.12)*vary(.05),.24,.2)
        play('canvas',.2,1.18*vary(.05),.3,.31)
      }else play('zip',.09,1.36*vary(.05),.18,.05)
    }else if(name==='card'){
      play(bank.fold?'fold':'canvas',.17,1.7*vary(.05),.1)
    }else if(name==='arrange'){
      // Quiet, since sorting a full pack plays it many times.
      play(bank.rustle?'rustle':'fabric',.15,1.22*vary(.1),(random()-.5)*.4)
    }else if(name==='drop'){
      play(bank.rustle?'rustle':'fabric',.24,vary(),.1)
      play('earth1',.3,.92*vary(.08),.05,.33)
    }else if(name==='eject'){
      if(!weaponsTask)ensureWeapons()
      play('latch',.3,1.18*vary(.04),.16)
      play(bank.rustle?'rustle':'fabric',.17,1.1,-.12,.12)
    }else if(name==='warning')play('warning',.62)
    else if(name==='fall'&&state.cutaway){
      play('release',.61,.94,-.12)
      play('canvas',.62,1.13,.15,.038)
    }else if(name==='fall'){
      play(bank.pack?'pack':'canvas',.39,.9,-.16)
      play('release',.26,.87,.44)
    }else if(name==='chute'){
      play('open',.59)
      if(bank.pack)play('pack',.42,.89,-.27)
    }else if(name==='ground'){
      const h=state.land?state.land.height(state.x,state.z):1
      if(swimming||h<-.05){
        // Parachute water splashdown: rich weighty plunge instead of dry dirt impact.
        play(pickTake('plunge',3),.86,.92*vary(.06),0)
        play(pickTake('wadeDeep',4),.48,vary(.1),-.22,.055)
        play(bank.rustle?'rustle':'canvas',.26,.77,.42,.26)
      }else{
        const snow=voices.snowStep(state,.79,0,true)
        play('land',snow?.28:.66)
        if(!snow)play('earth0',.63,.78,-.33,.061)
        play(bank.rustle?'rustle':'canvas',.32,.77,.54,.24)
        play('seat',.28,1,.22,.35)
      }
    }else if(name==='waterEntry'){
      const speed=hit?.speed??3.2
      const intensity=clamp(.32+speed*.105)
      const rateScale=max(.78,min(1.16,1.08-speed*.032))*vary(.06)
      play(pickTake('plunge',3),.78*intensity,rateScale,0)
      if(speed>3.6)play(pickTake('wadeShallow',4),.34*intensity,vary(.11),(random()-.5)*.3,.042)
    }else if(name==='waterExit'){
      play(pickTake('wadeDeep',4),.32,1.06*vary(.08),(random()-.5)*.22)
    }else if(name==='swimEntry'){
      const side=hit?.side??0,intense=hit?.intensity??.55,fast=hit?.sprint??0
      play(pickTake('swimEntry',4),(.34+.26*intense)*vary(.06),(1+.12*fast)*vary(.08),side*.34)
    }else if(name==='swimPull'){
      const side=hit?.side??0,intense=hit?.intensity??.65,fast=hit?.sprint??0
      play(pickTake('swimPull',4),(.42+.30*intense)*vary(.06),(.95+.14*fast)*vary(.07),side*.26)
    }else if(name==='swimTread'){
      const side=hit?.side??0,intense=hit?.intensity??.45
      play(pickTake('swimTread',3),(.22+.16*intense)*vary(.08),vary(.08),side*.22)
    }else if(name==='step'){
      if(swimming)return
      const h=state.land?state.land.height(state.x,state.z):1
      const depth=max(0,-h)
      const strength=(.38+.14*sprint)*(1-.63*crouch)
      const pan=++foot%2?.112:-.112
      if(depth>=.05){
        // Smooth blend from ankle-deep crisp wading splash to knee/waist turbulent slosh.
        const deepMix=smooth((depth-.24)/.76)
        const shallowGain=strength*(1.12-.45*deepMix)
        const deepGain=strength*(.25+.92*deepMix)
        if(shallowGain>.04)play(pickTake('wadeShallow',4),shallowGain,(.96+.12*sprint)*vary(.11),pan)
        if(deepGain>.06&&depth>.22)play(pickTake('wadeDeep',4),deepGain,(.92+.08*sprint)*vary(.09),pan*.85,.018)
      }else{
        if(!scape.step(state,strength,pan)&&!voices.playerStep(state,strength,pan,!!hit?.landing))play('earth'+floor(random()*4),strength,vary(.14),pan)
        // Wet sand / shoreline splash edge right above waterline.
        if(h<.18)play(pickTake('wadeShallow',4),strength*.26*(1-h/.18),1.12*vary(.09),pan,.012)
      }
    }else if(name==='shot'){
      if(!weaponsTask)ensureWeapons()
      gunshot(weapon,state.yaw)
      if(hit&&hit.surface!=='flesh'&&hit.distance<85){
        const kind=hit.surface==='water'?pickTake('waterHit',2):hit.surface==='soil'?'earth2':'bark'
        play(kind,.44/(1+hit.distance*.072),vary(.21),0,.019+hit.distance/343)
      }
    }else if(name==='empty')play('empty',.38,vary(),.11)
    else if(name==='equip'&&!(state.reload>=0)){
      if(!weaponsTask)ensureWeapons()
      play('grip',.23,vary(.09),.12)
      play('latch',.3,weapon==='ak'?.86:1.13,.17,.085)
    }else if(name==='reload'){
      if(!weaponsTask)ensureWeapons()
      reloadHead=-1
      play('fabric',.089,.91,-.19)
    }
  }
  return {resume,pause,update,event,remote,ui}
}
