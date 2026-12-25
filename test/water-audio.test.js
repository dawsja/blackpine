import assert from 'node:assert/strict'
import test from 'node:test'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createLand} from '../src/wild/land.js'

// Allow importing Vite-bundled audio modules directly in Node tests without extra build steps.
registerHooks({
  load(url,context,nextLoad){
    if(url.endsWith('.mp3')||url.endsWith('.wav')){
      return {format:'module',shortCircuit:true,source:`export default ${JSON.stringify(url)}`}
    }
    if(url.endsWith('.json')){
      const txt=readFileSync(fileURLToPath(url),'utf8')
      return {format:'module',shortCircuit:true,source:`export default ${txt}`}
    }
    return nextLoad(url,context)
  }
})

const {waterClipNames,renderWaterSample,probeCoast,createSound}=await import('../src/wild/sound.js')
const land=createLand()

// Pure-JS radix-2 FFT magnitude spectrum for objective broadband/tonal verification.
function fftMag(samples,offset,N){
  const re=new Float64Array(N),im=new Float64Array(N)
  for(let i=0;i<N;i++){
    const w=.5-.5*Math.cos(2*Math.PI*i/(N-1))
    re[i]=(samples[offset+i]||0)*w
  }
  for(let i=1,j=0;i<N;i++){
    let bit=N>>1
    for(;j&bit;bit>>=1)j^=bit
    j^=bit
    if(i<j){const tr=re[i];re[i]=re[j];re[j]=tr}
  }
  for(let len=2;len<=N;len<<=1){
    const ang=-2*Math.PI/len,wLenRe=Math.cos(ang),wLenIm=Math.sin(ang)
    for(let i=0;i<N;i+=len){
      let wRe=1,wIm=0
      for(let j=0;j<len/2;j++){
        const uRe=re[i+j],uIm=im[i+j]
        const vRe=re[i+j+len/2]*wRe-im[i+j+len/2]*wIm
        const vIm=re[i+j+len/2]*wIm+im[i+j+len/2]*wRe
        re[i+j]=uRe+vRe;im[i+j]=uIm+vIm
        re[i+j+len/2]=uRe-vRe;im[i+j+len/2]=uIm-vIm
        const nextRe=wRe*wLenRe-wIm*wLenIm
        wIm=wRe*wLenIm+wIm*wLenRe;wRe=nextRe
      }
    }
  }
  const mag=new Float64Array(N/2)
  for(let i=0;i<N/2;i++)mag[i]=re[i]*re[i]+im[i]*im[i]
  return mag
}

function analyzeClip(pcm,sr=32000){
  let peak=0,sum=0,sumSq=0
  for(let i=0;i<pcm.length;i++){
    const v=pcm[i]
    assert.ok(Number.isFinite(v),'Non-finite PCM sample')
    const a=Math.abs(v)
    if(a>peak)peak=a
    sum+=v;sumSq+=v*v
  }
  const mean=sum/pcm.length,rms=Math.sqrt(sumSq/pcm.length)
  // Average power spectrum over overlapping 1024-sample Hann windows (31.25 Hz bin spacing).
  const N=1024,hop=512
  const avg=new Float64Array(N/2)
  let frames=0
  for(let off=0;off+N<=pcm.length;off+=hop){
    const m=fftMag(pcm,off,N)
    for(let k=0;k<N/2;k++)avg[k]+=m[k]
    frames++
  }
  if(!frames){const m=fftMag(pcm,0,N);for(let k=0;k<N/2;k++)avg[k]=m[k];frames=1}
  for(let k=0;k<N/2;k++)avg[k]/=frames
  // Spectral centroid, low/mid/high band energy ratios, and max narrowband tonal spike above local median.
  let num=0,den=0,lowE=0,midE=0,hiE=0,maxPromDb=-Infinity
  const df=sr/N
  for(let k=2;k<N/2;k++){
    const f=k*df,p=avg[k]
    num+=f*p;den+=p
    if(f<500)lowE+=p
    else if(f<2500)midE+=p
    else hiE+=p
  }
  // Check narrowband tonal prominence across 200 Hz .. 7000 Hz (where cartoon sine chirps live).
  const kLo=Math.max(6,Math.floor(200/df)),kHi=Math.min(N/2-7,Math.ceil(7000/df))
  const neigh=new Float64Array(12)
  for(let k=kLo;k<=kHi;k++){
    let idx=0
    for(let d=-6;d<=6;d++)if(d!==0)neigh[idx++]=avg[k+d]
    neigh.sort()
    const med=Math.max(1e-18,(neigh[5]+neigh[6])*.5)
    const promDb=10*Math.log10(Math.max(1e-18,avg[k])/med)
    if(promDb>maxPromDb)maxPromDb=promDb
  }
  return {
    peak,rms,mean,
    centroid:den>0?num/den:0,
    lowRatio:den>0?lowE/den:0,
    midRatio:den>0?midE/den:0,
    hiRatio:den>0?hiE/den:0,
    maxPromDb
  }
}

test('All synthesized water clips have natural broadband character, zero clipping, and zero cartoon sine chirps',()=>{
  const stats={}
  for(const name of waterClipNames){
    const pcm=renderWaterSample(name,32000)
    assert.ok(pcm.length>=8000,'Clip '+name+' has expected length')
    const s=analyzeClip(pcm,32000)
    stats[name]=s
    assert.ok(s.peak>.06&&s.peak<.96,name+' peak out of clean range: '+s.peak.toFixed(3))
    assert.ok(s.rms>.008,name+' RMS too quiet: '+s.rms.toFixed(4))
    assert.ok(Math.abs(s.mean)<.015,name+' has excessive DC offset: '+s.mean.toFixed(4))
    assert.ok(s.maxPromDb<11,name+' has suspicious narrowband tonal spike ('+s.maxPromDb.toFixed(1)+' dB)')
  }
  // Acoustic differentiation checks across water categories:
  assert.ok(stats.underwater.lowRatio>.85,'Underwater ambience is deeply low-pass damped')
  assert.ok(stats.surfSwell.lowRatio>.70,'Ocean swell carries rich low-frequency weight')
  assert.ok(stats.surfFoam.hiRatio>.40&&stats.surfFoam.centroid>1800,'Shoreline foam has airy high-band shimmer')
  assert.ok(stats.wadeDeep0.centroid<stats.wadeShallow0.centroid,'Deep wading is darker/heavier than shallow wading')
  assert.ok(stats.swimPull0.centroid<stats.swimEntry0.centroid,'Underwater arm pull is deeper than surface hand entry')
  assert.ok(stats.plunge0.lowRatio>.25&&stats.plunge0.peak>.35,'Water entry plunge has substantial low-end impact')
  // Verify seamless loop boundaries (no wrap-around click on any continuous ocean/water loop).
  for(const loopName of ['surfSwell','surfWash','surfFoam','underwater','swimWake']){
    const pcm=renderWaterSample(loopName,32000)
    const seamJump=Math.abs(pcm[0]-pcm[pcm.length-1])
    let maxStep=0
    for(let i=1;i<2000;i++)maxStep=Math.max(maxStep,Math.abs(pcm[i]-pcm[i-1]))
    assert.ok(seamJump<maxStep*1.6+0.02,loopName+' loop seam click detected: '+seamJump.toFixed(4))
  }
})

test('probeCoast tracks distance to ocean accurately and stereo-pans toward shoreline',()=>{
  const out={dist:0,depth:0,offshore:0,proximity:0,pan:0}
  // Inland valley center (far from ocean)
  probeCoast(land,0,0,0,out)
  assert.equal(out.proximity,0,'Inland forest has zero ocean surf bleed')
  assert.ok(out.dist>150)

  // Approach western coastline along z = -40 (west coast is near x ~ -246)
  probeCoast(land,-165,-40,0,out)
  const pMid=out.proximity
  assert.ok(pMid>.05&&pMid<.65,'Coastal approach builds surf gently inland')
  // Facing north (yaw = 0), west (-X) is on player's LEFT (pan < 0).
  assert.ok(out.pan<-.1,'Ocean to the left pans surf left ('+out.pan.toFixed(2)+')')

  // Turn south (yaw = PI): west (-X) is now on player's RIGHT (pan > 0).
  probeCoast(land,-165,-40,Math.PI,out)
  assert.ok(out.pan>.1,'Ocean to the right pans surf right ('+out.pan.toFixed(2)+')')

  // Right on beach near waterline
  probeCoast(land,-240,-40,0,out)
  assert.ok(out.proximity>pMid,'Surf increases monotonically approaching shoreline')

  // Deep offshore ocean
  probeCoast(land,-320,-280,0,out)
  assert.equal(out.proximity,1)
  assert.ok(out.depth>2&&out.offshore>.1,'Deep offshore water increases offshore factor')
})

// Lightweight mock WebAudio context to verify routing, lazy synth, surf, wading, swimming, and underwater lowpass.
function installMockAudio(){
  const played=[],filters=[],gains=[]
  const param=(v=0)=>{
    const p={
      value:v,targets:[],
      setTargetAtTime(val,at,tau){p.value=val;p.targets.push({val,at,tau})},
      cancelScheduledValues(){}
    }
    return p
  }
  class FakeAudioBuffer{
    constructor(ch,len,sr){
      this.numberOfChannels=ch;this.length=len;this.sampleRate=sr;this.duration=len/sr
      this._ch=Array.from({length:ch},()=>new Float32Array(len))
    }
    getChannelData(c){return this._ch[c]}
  }
  const buffersToId=new WeakMap()
  class FakeAudioContext{
    constructor(){
      this.sampleRate=48000;this.currentTime=0;this.destination={}
    }
    resume(){return Promise.resolve()}
    suspend(){return Promise.resolve()}
    createBuffer(ch,len,sr){return new FakeAudioBuffer(ch,len,sr)}
    createDynamicsCompressor(){
      return {threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),connect(){}}
    }
    createGain(){
      const g={gain:param(1),connect(){}};gains.push(g);return g
    }
    createBiquadFilter(){
      const f={type:'lowpass',frequency:param(1000),Q:param(1),connect(){}};filters.push(f);return f
    }
    createStereoPanner(){
      return {pan:param(0),connect(){}}
    }
    createDelay(){return {delayTime:param(0),connect(){}}}
    createBufferSource(){
      const s={
        buffer:null,loop:false,playbackRate:param(1),
        _gainNode:null,_panNode:null,
        connect(dest){
          if(dest.gain)s._gainNode=dest
          else if(dest.pan)s._panNode=dest
          return dest
        },
        start(when){
          played.push({buffer:s.buffer,loop:s.loop,rate:s.playbackRate.value,gain:s._gainNode?.gain.value,when})
        },
        stop(){}
      }
      return s
    }
    decodeAudioData(){return Promise.resolve(new FakeAudioBuffer(1,48000,48000))}
  }
  const prevWin=globalThis.window,prevCtx=globalThis.AudioContext,prevOff=globalThis.OfflineAudioContext,prevBuf=globalThis.AudioBuffer,prevFetch=globalThis.fetch
  globalThis.AudioBuffer=FakeAudioBuffer
  globalThis.fetch=()=>Promise.resolve({ok:true,arrayBuffer:()=>Promise.resolve(new ArrayBuffer(256))})
  let ctxInstance=null
  class TrackedCtx extends FakeAudioContext{
    constructor(){super();ctxInstance=this}
  }
  globalThis.AudioContext=TrackedCtx
  globalThis.OfflineAudioContext=TrackedCtx
  globalThis.window={AudioContext:TrackedCtx}
  return {
    get ctx(){return ctxInstance},
    played,filters,gains,buffersToId,
    restore(){
      globalThis.window=prevWin;globalThis.AudioContext=prevCtx
      globalThis.OfflineAudioContext=prevOff;globalThis.AudioBuffer=prevBuf;globalThis.fetch=prevFetch
    }
  }
}

test('createSound routes wading, plunges, swimming strokes, coastal surf, and underwater lowpass cleanly',async()=>{
  const mock=installMockAudio()
  try{
    const snd=createSound()
    await snd.resume()
    const ctx=mock.ctx
    assert.ok(ctx,'AudioContext created')
    // Locate master waterFilter (initialized to 21000 Hz lowpass)
    const waterFilter=mock.filters.find(f=>f.type==='lowpass'&&f.frequency.value===21000)
    assert.ok(waterFilter,'Master underwater lowpass filter exists and starts transparent at 21 kHz')

    // 1. Inland state: surf does NOT start lazily far from coast.
    const baseState={
      phase:'ground',phaseTime:5,time:10,exitTime:0,altitude:0,move:0,sprint:0,crouch:0,
      vy:0,vx:0,vz:0,swayX:0,yaw:0,weapon:'ak',swimming:false,swimBlend:0,swimSprint:0,submersion:0,
      x:0,z:0,land
    }
    ctx.currentTime=1
    snd.update(baseState,.5)
    const loopsInland=mock.played.filter(p=>p.loop).length

    // 2. Move to coastline: coastal surf loops start lazily!
    ctx.currentTime=2
    snd.update({...baseState,x:-244,z:-40},.5)
    const loopsCoast=mock.played.filter(p=>p.loop).length
    assert.ok(loopsCoast>=loopsInland+6,'Coastal surf (swellL/R, washA/B, foamA/B) starts lazily near coast')

    // 3. Shallow wading step vs deep wading step vs swimming step suppression.
    const countBefore=mock.played.length
    snd.event('step',{...baseState,x:-248,z:-40,land:{height:()=>-.18}})
    const shallowPlayed=mock.played.slice(countBefore)
    assert.ok(shallowPlayed.length>=1,'Shallow wading plays wading splash')
    assert.ok(Math.abs(shallowPlayed[0].buffer.duration-.5)<.02,'Shallow wading uses 0.50s wadeShallow clip')

    const cDeep=mock.played.length
    snd.event('step',{...baseState,x:-255,z:-40,land:{height:()=>-.85}})
    const deepPlayed=mock.played.slice(cDeep)
    assert.ok(deepPlayed.length>=2,'Waist-deep wading layers shallow + deep slosh')
    assert.ok(deepPlayed.some(p=>Math.abs(p.buffer.duration-.66)<.02),'Deep wading layers 0.66s wadeDeep clip')

    const cSwimStep=mock.played.length
    snd.event('step',{...baseState,swimming:true,land:{height:()=>-2.5}})
    assert.equal(mock.played.length-cSwimStep,0,'Dry/wading footsteps suppressed while swimming')

    // 4. Water entry plunge, swimming strokes, water exit, ocean landing, and bullet water impact.
    for(const [ev,hit,expDur] of [
      ['waterEntry',{speed:6.2,depth:2.4,plunge:true},1.24],
      ['swimEntry',{side:-1,intensity:.8,sprint:1},.30],
      ['swimPull',{side:-1,intensity:.85,sprint:1},.58],
      ['swimTread',{side:1,intensity:.4},.54],
      ['waterExit',{depth:.9},.66],
      ['ground',null,1.24]
    ]){
      const before=mock.played.length
      snd.event(ev,{...baseState,swimming:ev!=='waterExit',land:{height:()=>-2.2}},hit)
      const added=mock.played.slice(before)
      assert.ok(added.length>0,'Event '+ev+' plays realistic water buffer')
      assert.ok(added.some(p=>Math.abs(p.buffer.duration-expDur)<.02),'Event '+ev+' routed to expected '+expDur+'s water clip')
    }
    const beforeShot=mock.played.length
    snd.event('shot',{...baseState,weapon:'ak'},{surface:'water',distance:12})
    assert.ok(mock.played.slice(beforeShot).some(p=>Math.abs(p.buffer.duration-.54)<.02),'Water bullet impact routes to waterHit clip')

    // 5. Underwater submersion smoothly sweeps master waterFilter cutoff downward and starts underwater bed.
    ctx.currentTime=3
    snd.update({...baseState,x:-310,z:-270,swimming:true,swimBlend:1,submersion:.95},.5)
    assert.ok(waterFilter.frequency.value<700,'Submersion smoothly low-passes master bus ('+Math.round(waterFilter.frequency.value)+' Hz)')

    // Emerging restores full-bandwidth transparency.
    ctx.currentTime=4
    snd.update({...baseState,x:-310,z:-270,swimming:true,swimBlend:1,submersion:0},.5)
    assert.ok(waterFilter.frequency.value>=20000,'Surfacing restores transparent 21 kHz cutoff')
    snd.pause()
  }finally{
    // Wait past sound.js 350ms deferred field-load timer would stall tests; instead keep fetch stubbed harmlessly only during pending microtasks.
    mock.restore()
  }
})
