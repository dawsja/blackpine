import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import test from 'node:test'
import {SURVIVAL_CLIP_NAMES,renderSurvivalSample,createSurvivalAudio} from '../src/wild/survival-audio.js'
import {renderInfectedSample} from '../src/wild/infected-audio.js'
import voices from '../src/wild/audio/infected/cues.json' with {type:'json'}
import strikes from '../src/wild/audio/infected/strikes.json' with {type:'json'}
import steps from '../src/wild/audio/foley/footfalls.json' with {type:'json'}
import {Expedition,SpatialGrid} from '../src/wild/simulation.js'

const sr=32000
const fieldClips={
  meleeHeavy:.38,meleeBlock:.26,meleeParry:.34,meleeShove:.24,
  logSnap:.42,wallChop:.36,chopAxe:.34,mineDrip:.65,mineCreak:1.25
}
const names=[
  'drawerOpen','cabinetLatch','metalTrunk','boltCut','shovelDig','paperNote','pencilMark',
  'fireIgnite','meatSizzle','potBoil','waterPour','clothRip','bowDraw','bowRelease','arrowHit','flareStrike',
  'fuelSiphon','engineCrankFail','wrenchRepair','carHorn','tinAlarm','chainsawRev','sawmillLoop','generatorLoop',
  'radioStatic','eltPing','distantHorde','chamber','thermalClick',
  'arrowHitFlesh','arrowHitStone','arrowHitMetal','arrowHitSoil',...Object.keys(fieldClips),'mineBed'
]

function rms(pcm,start=0,end=pcm.length){
  let power=0
  for(let i=start;i<end;i++)power+=pcm[i]*pcm[i]
  return Math.sqrt(power/(end-start))
}

function correlation(a,b){
  let dot=0
  for(let i=0;i<a.length;i++)dot+=a[i]*b[i]
  return Math.abs(dot)/(a.length*rms(a)*rms(b))
}

function analyze(pcm){
  let peak=0,sum=0,power=0,change=0,curve=0,dot=0
  let last=0,count=0,gaps=0,gaps2=0
  for(let i=0;i<pcm.length;i++){
    const v=pcm[i]
    if(!Number.isFinite(v))assert.fail('Non-finite sample at '+i)
    peak=Math.max(peak,Math.abs(v));sum+=v;power+=v*v
    if(i===0||i===pcm.length-1)continue
    change+=(v-pcm[i-1])**2
    // A single sinusoid has a second difference proportional to itself.
    // The residual after projection measures spectral spread at any pitch.
    const d=pcm[i-1]+pcm[i+1]-2*v
    curve+=d*d;dot+=d*v
    if(v*pcm[i-1]<0){
      const gap=i-last
      if(last&&gap<sr*.012){count++;gaps+=gap;gaps2+=gap*gap}
      last=i
    }
  }
  return {peak,mean:sum/pcm.length,rms:Math.sqrt(power/pcm.length),
    brightness:Math.sqrt(change/power),spread:Math.sqrt(1-dot*dot/(curve*power)),
    crossingVariation:Math.sqrt(count*gaps2/(gaps*gaps)-1)}
}

test('Every listed survival take has finite, broadband PCM, silent endpoints and peak headroom',()=>{
  assert.deepEqual([...SURVIVAL_CLIP_NAMES].sort(),[...names].sort())
  const stats={}
  for(const name of names){
    const pcm=renderSurvivalSample(name,sr)
    assert.ok(pcm instanceof Float32Array,name)
    assert.ok(pcm.length>=.24*sr&&pcm.length<=12*sr,name+' duration')
    assert.equal(pcm[0],0,name+' opening')
    assert.equal(pcm.at(-1),0,name+' release')
    const m=stats[name]=analyze(pcm)
    assert.ok(m.peak>.12&&m.peak<=.92,name+' peak '+m.peak)
    assert.ok(m.rms>.018&&m.rms<.35,name+' RMS '+m.rms)
    assert.ok(Math.abs(m.mean)<.005,name+' DC offset '+m.mean)
    assert.ok(m.spread>.32,name+' spectral spread '+m.spread)
    assert.ok(m.crossingVariation>.3,name+' zero crossing variation '+m.crossingVariation)
  }
  assert.ok(stats.pencilMark.brightness>stats.drawerOpen.brightness*1.6)
  assert.ok(stats.bowRelease.brightness>stats.arrowHit.brightness*1.25)
  assert.ok(stats.meatSizzle.brightness>stats.potBoil.brightness*2)
  assert.ok(stats.sawmillLoop.brightness>stats.generatorLoop.brightness*1.6)
  assert.ok(stats.distantHorde.brightness<stats.generatorLoop.brightness)
})

test('Every survival clip keeps its duration, headroom and finite samples at other playback rates',()=>{
  for(const name of names){
    const seconds=fieldClips[name]??renderSurvivalSample(name,sr).length/sr
    const field=fieldClips[name]||name==='mineBed'
    const takes=field||name==='bowDraw'||name==='bowRelease'?3:1
    for(const rate of [16000,22050,24000,32000,44100,48000,96000]){
      const prior=[]
      for(let take=0;take<takes;take++){
        const pcm=renderSurvivalSample(name,rate,take),label=name+' take '+take+' at '+rate
        assert.ok(Math.abs(pcm.length-seconds*rate)<=.501,label)
        assert.equal(pcm[0],0,label);assert.equal(pcm.at(-1),0,label)
        let peak=0,power=0
        for(const v of pcm){peak=Math.max(peak,Math.abs(v));power+=v*v}
        const level=Math.sqrt(power/pcm.length)
        assert.ok(peak>.12&&peak<(field?.88:.90),label+' peak '+peak)
        assert.ok(level>.018&&level<.35,label+' RMS '+level)
        if(fieldClips[name])assert.ok(rms(pcm,Math.floor(pcm.length*.9))<level*.24,label+' tail')
        if(field){
          for(const other of prior)assert.ok(correlation(pcm,other)<.45,label+' repeats a take')
          prior.push(pcm)
          if(fieldClips[name])assert.ok(20*Math.log10(peak/level)>12,label+' crest')
        }
      }
    }
  }
})

test('The bolt has a heavier second impact while the shutter closes softly and dies away',()=>{
  const bolt=renderSurvivalSample('chamber'),relay=renderSurvivalSample('thermalClick')
  const level=(pcm,t)=>rms(pcm,Math.round(t*sr),Math.round((t+.022)*sr))
  assert.ok(level(bolt,.1)>level(bolt,0)&&level(bolt,0)>level(bolt,.22)*5)
  assert.ok(level(relay,0)>level(relay,.048)&&level(relay,.048)>level(relay,.1)*3)
  assert.ok(level(relay,.1)>level(relay,.2)*3)
})

// Evaluate individual spectral bins without an FFT dependency.
function binPower(pcm,hz,rate=sr){
  const k=2*Math.cos(2*Math.PI*hz/rate)
  let a=0,b=0
  for(let i=0;i<pcm.length;i++){
    const next=pcm[i]+k*a-b
    b=a;a=next
  }
  return (a*a+b*b-k*a*b)/(pcm.length**2)
}

// Integrate positive-frequency bins and their negative-frequency mirrors.
function bandFraction(pcm,lo,hi,rate=sr){
  const step=rate/pcm.length
  let power=0
  for(let k=Math.ceil(lo/step);k*step<=hi;k++)power+=2*binPower(pcm,k*step,rate)
  return power/rms(pcm)**2
}

function spectrumAt(rate){
  const window=(pcm,a,b)=>pcm.subarray(Math.round(a*rate),Math.round(b*rate))
  const band=(pcm,a,b,lo,hi)=>bandFraction(window(pcm,a,b),lo,hi,rate)
  const bandRms=(pcm,a,b,lo,hi)=>rms(window(pcm,a,b))*Math.sqrt(band(pcm,a,b,lo,hi))
  return {window,band,bandRms}
}

test('Dry contacts leave no sustained partial in the 100 ms following the first 55 ms',()=>{
  const {window}=spectrumAt(sr)
  for(const name of ['meleeBlock','meleeParry','chopAxe','wallChop','logSnap'])for(let i=0;i<3;i++){
    const pcm=renderSurvivalSample(name,sr,i)
    // Measure from the second end of the log hitting the frame.
    const at=name==='logSnap'?.074:0
    const attack=rms(window(pcm,at,at+.055)),tail=window(pcm,at+.055,at+.155)
    const late=rms(window(pcm,at+.08,pcm.length/sr))
    const fibres=name==='wallChop'||name==='logSnap'
    assert.ok(rms(tail)<attack*(fibres?.15:.055),name+' short contact')
    assert.ok(late<attack*(fibres?.07:.021),name+' dead after 80 ms')
    const power=rms(tail)**2
    for(let hz=60;hz<=7600;hz+=10){
      assert.ok(2*binPower(tail,hz)<power*.12,name+' ringing at '+hz+' Hz')
    }
  }
})

test('Swing, guard, deflection and shove have distinct contact times and spectra',()=>{
  for(const rate of [16000,32000,44100,48000])for(let i=0;i<3;i++){
    const {window,band}=spectrumAt(rate)
    const swing=renderSurvivalSample('meleeHeavy',rate,i),guard=renderSurvivalSample('meleeBlock',rate,i)
    const parry=renderSurvivalSample('meleeParry',rate,i),push=renderSurvivalSample('meleeShove',rate,i)
    assert.ok(band(swing,.04,.12,100,570)>.55,'shoulder wake')
    assert.ok(band(swing,.138,.211,920,3510)>.14,'edge rush')
    assert.ok(band(swing,.25,.31,70,460)>.5,'wake drops as the edge passes')
    assert.ok(rms(window(swing,.14,.21))>rms(window(swing,0,.052))*3,'late pass')
    assert.ok(band(guard,0,.06,48,240)>.41,'guard absorbs the weight')
    assert.ok(band(guard,0,.024,800,2500)>.03,'short haft click')
    assert.ok(band(parry,0,.037,90,392)>.18,'wrist snap')
    assert.ok(band(parry,0,.01,2500,7140)>.1,'steel edge')
    assert.ok(band(parry,.012,.03,2500,7140)>.09,'sliding grit')
    assert.ok(band(push,0,.06,432,3840)>.8,'sleeve first')
    assert.ok(band(push,.089,.151,43,227)>.41,'chest impact')
  }
})

test('Pine seats twice in the notch, splits down the wall and stops the axe in a solid trunk',()=>{
  for(const rate of [16000,32000,44100,48000])for(let i=0;i<3;i++){
    const {window,band,bandRms}=spectrumAt(rate)
    const log=renderSurvivalSample('logSnap',rate,i),wall=renderSurvivalSample('wallChop',rate,i)
    const trunk=renderSurvivalSample('chopAxe',rate,i)
    assert.ok(band(log,0,.044,390,3410)>.7,'bark slide')
    assert.ok(band(log,.048,.114,80,434)>.44,'log mass')
    assert.ok(rms(window(log,.048,.061))>rms(window(log,.023,.044))*3,'first contact')
    assert.ok(rms(window(log,.074,.086))>rms(window(log,.101,.113))*2,'far end settles')
    assert.ok(band(log,.12,.16,1270,5700)>.6,'scattered bark')
    assert.ok(band(wall,.005,.05,90,355)>.32,'plank cavity')
    assert.ok(band(wall,.061,.103,1010,5100)>.5,'fibres still tearing after impact')
    assert.ok(band(trunk,0,.008,1400,6200)>.13,'axe bite')
    assert.ok(band(trunk,.006,.036,82,440)>.33,'trunk shock')
    assert.ok(band(trunk,.028,.055,1210,5220)>.2,'splinters')
    const resonance=pcm=>bandRms(pcm,.046,.07,110,360)
    assert.ok(resonance(wall)>resonance(trunk)*4,'the open panel flexes longer')
  }
})

test('A tiny splash reflects off the gallery above shifting timber and low air pressure',()=>{
  for(const rate of [16000,32000,44100,48000])for(let i=0;i<3;i++){
    const {window,band}=spectrumAt(rate)
    const drip=renderSurvivalSample('mineDrip',rate,i),post=renderSurvivalSample('mineCreak',rate,i)
    const bed=renderSurvivalSample('mineBed',rate,i)
    assert.ok(band(drip,.001,.006,1550,3570)>.72,'bubble')
    assert.ok(band(drip,.007,.012,2550,7280)>.29,'spray')
    const direct=rms(window(drip,0,.015)),echo=rms(window(drip,.018,.044)),tail=rms(window(drip,.351,.439))
    assert.ok(rms(window(drip,.014,.0175))<direct*.02,'quiet before first return')
    assert.ok(direct>echo*3&&echo>tail*8&&tail>.00025,'separate granite returns')
    assert.ok(band(drip,.31,.432,110,1320)>band(drip,0,.04,110,1320)*1.5,'dark reflections')
    assert.ok(band(post,.26,.59,90,538)>.58&&band(post,.26,.59,668,1750)>.08,'wet beam')
    assert.ok(band(post,.915,1.22,2010,6800)>.28,'loose grit')
    assert.ok(rms(window(post,.915,1.22))<rms(window(post,.26,.59))*.075,'weight comes off')
    assert.ok(band(bed,5.6,6,32,180)>.6&&band(bed,5.6,6,220,620)>.05,'pressure and draft')
    assert.ok(band(bed,5.6,6,1040,2150)<.005,'no bright wash')
  }
})

test('Draw settles at anchor and each loose puts a short limb impulse under the fletching',()=>{
  for(let i=0;i<3;i++){
    const draw=renderSurvivalSample('bowDraw',sr,i)
    assert.equal(draw.length,.62*sr)
    assert.ok(rms(draw,.525*sr,.565*sr)>.04,'leather settle')
    assert.ok(rms(draw,.6*sr)<rms(draw,.1*sr,.5*sr)*.25,'quiet at anchor')
    const shot=renderSurvivalSample('bowRelease',sr,i)
    assert.ok(shot.length>=.28*sr&&shot.length<=.36*sr)
    // Listen for ringing only after the short 195 Hz riser knock.
    const body=shot.subarray(0,.12*sr),air=shot.subarray(.08*sr,.14*sr)
    assert.ok(bandFraction(body,60,220)>.4,'limbs')
    assert.ok(bandFraction(air,800,3500)>.5,'fletching')
    assert.ok(bandFraction(air,165,200)<.02,'no ringing string')
    assert.ok(rms(shot,0,.004*sr)>.09,'finger snap')
    assert.ok(rms(shot,.18*sr)<rms(body)*.003,'dry tail')
  }
})

test('Soft hits absorb the shaft while stone skips and metal rings',()=>{
  const [timber,hide,rock,steel,earth]=['arrowHit','arrowHitFlesh','arrowHitStone','arrowHitMetal','arrowHitSoil']
    .map(name=>renderSurvivalSample(name))
  const attack=pcm=>pcm.subarray(0,.04*sr),tail=pcm=>pcm.subarray(.08*sr,.16*sr)
  assert.ok(bandFraction(attack(timber),1500,4000)>.045,'broadhead bite')
  assert.ok(bandFraction(attack(hide),45,120)>bandFraction(attack(earth),45,120),'deeper body impact')
  assert.ok(bandFraction(attack(earth),75,190)>.5,'earth thud')
  assert.ok(bandFraction(attack(rock),2800,7500)>.35,'flint crack')
  assert.ok(rms(tail(rock))>rms(tail(timber))*4,'shaft skips off rock')
  assert.ok(bandFraction(tail(steel),850,1050)>.4,'steel ring')
})

test('The truck horn sustains two diaphragms and the ELT sweeps down through receiver noise',()=>{
  const horn=renderSurvivalSample('carHorn').subarray(.2*sr,.96*sr)
  const valley=binPower(horn,443)
  for(const hz of [393,493]){
    const power=binPower(horn,hz)
    assert.ok(power>.00035&&power>valley*12,'missing horn component at '+hz+' Hz')
  }
  const ping=renderSurvivalSample('eltPing')
  function dominant(at){
    const window=ping.subarray(Math.round(at*sr),Math.round((at+.05)*sr))
    let best=0,frequency=0
    for(let hz=300;hz<=2150;hz+=20){
      const power=binPower(window,hz)
      if(power>best){best=power;frequency=hz}
    }
    return frequency
  }
  for(const at of [.063,.401,.743]){
    assert.ok(dominant(at)>1200&&dominant(at+.25)<850,'ELT sweep at '+at)
  }
  assert.ok(rms(ping,sr*.1,sr*.9)>.07&&rms(ping,sr*1.3)<.002,'space between transmissions')
})

function checkSeam(name,pcm,start,end){
  const span=2400,before=rms(pcm,end-span,end),after=rms(pcm,start,start+span)
  const body=rms(pcm,start,end)
  assert.ok(Math.min(before,after)>body*.38,name+' drops to silence at wrap')
  assert.ok(Math.max(before,after)<body*2.1,name+' energy spike at wrap')
  let stepPower=0
  for(let i=1;i<span;i++){
    stepPower+=(pcm[start+i]-pcm[start+i-1])**2+(pcm[end-i]-pcm[end-i-1])**2
  }
  const step=Math.sqrt(stepPower/(2*(span-1)))
  for(const jump of [pcm[end-1]-pcm[end-2],pcm[start]-pcm[end-1],pcm[start+1]-pcm[start]]){
    assert.ok(Math.abs(jump)<step*5,name+' discontinuity '+jump)
  }
}

test('Continuous loops keep their level and waveform continuity across the wrap at different rates',()=>{
  for(const name of names.filter(id=>id.endsWith('Loop')||id==='mineBed')){
    const ref=renderSurvivalSample(name)
    checkSeam(name,ref,0,ref.length)
    for(const rate of name==='mineBed'?[8000,16000,22050,44100,48000]:[22050,48000]){
      for(let take=0;take<(name==='mineBed'?3:1);take++){
        const pcm=renderSurvivalSample(name,rate,take)
        assert.equal(pcm.length,Math.round(ref.length*rate/sr))
        checkSeam(name,pcm,0,pcm.length)
      }
    }
  }
})

test('The same take renders identically regardless of render order, with independent sample storage',()=>{
  const a=renderSurvivalSample('shovelDig')
  renderSurvivalSample('paperNote')
  const b=renderSurvivalSample('shovelDig',sr)
  assert.notEqual(a.buffer,b.buffer)
  assert.deepEqual(a,b)
  assert.equal(renderSurvivalSample('shovelDig',24000).length,Math.round(a.length*.75))
})

class MockBuffer{
  constructor(channels,length,sampleRate){
    this.length=length;this.sampleRate=sampleRate;this.duration=length/sampleRate
    this.channels=Array.from({length:channels},()=>new Float32Array(length))
  }
  getChannelData(c){return this.channels[c]}
}

function mockContext(){
  function param(value=0){
    return {
      value,targets:[],
      setValueAtTime(value,time){this.targets.push({value,time});this.value=value},
      linearRampToValueAtTime(value,time){this.targets.push({value,time,linear:true});this.value=value},
      setTargetAtTime(value,time,tau){
        assert.ok(Number.isFinite(value)&&Number.isFinite(time)&&tau>0)
        this.targets.push({value,time,tau});this.value=value
      }
    }
  }
  function node(fields){
    return {...fields,connect(to){this.output=to},disconnect(){this.output=null}}
  }
  return {
    sampleRate:48000,currentTime:2,destination:{},buffers:[],sources:[],
    createBuffer(channels,length,sampleRate){
      const buffer=new MockBuffer(channels,length,sampleRate)
      this.buffers.push(buffer)
      return buffer
    },
    createBufferSource(){
      const src=node({
        loop:false,playbackRate:param(1),stops:[],
        start(when,offset,duration){this.when=when;this.offset=offset;this.duration=duration},
        stop(when){this.stops.push(when)}
      })
      this.sources.push(src)
      return src
    },
    createGain:()=>node({gain:param(1)}),
    createStereoPanner:()=>node({pan:param()}),
    createBiquadFilter:()=>node({type:'',frequency:param(350),Q:param(1),gain:param()}),
    createWaveShaper:()=>node({})
  }
}

test('One-shots cache mono buffers, attenuate, pan and arrive later with distance, then release the graph',()=>{
  const ctx=mockContext(),bus={},audio=createSurvivalAudio(ctx,bus)
  assert.equal(audio.play('unknown'),null)
  assert.equal(audio.play('drawerOpen',{gain:0}),null)
  assert.equal(ctx.buffers.length,0)
  const near=audio.play('drawerOpen',{gain:.7,pan:-.45,pitch:1.1})
  const far=audio.play('drawerOpen',{gain:.7,distance:20,pan:2})
  const room=audio.play('drawerOpen',{gain:.7,distance:20,indoors:true})
  assert.equal(ctx.buffers.length,1)
  assert.equal(ctx.sources.length,3)
  assert.equal(near.src.buffer,far.src.buffer)
  assert.equal(near.src.buffer.channels.length,1)
  assert.equal(near.src.buffer.sampleRate,sr)
  assert.ok(rms(near.src.buffer.getChannelData(0))>.02)
  assert.equal(near.src.loop,false)
  assert.equal(near.src.playbackRate.value,1.1)
  assert.equal(near.src.when,ctx.currentTime)
  assert.equal(far.src.when,ctx.currentTime+20/343)
  assert.equal(near.pan.value,-.45);assert.equal(far.pan.value,1)
  assert.equal(far.gain.value,.7/(1+.12*20))
  assert.ok(room.gain.value<far.gain.value)
  assert.ok(room.cut.value<far.cut.value&&far.cut.value<near.cut.value)
  const filter=near.src.output,level=filter.output,pan=level.output
  assert.equal(filter.type,'lowpass');assert.equal(pan.output,bus)
  near.src.onended()
  for(const node of [near.src,filter,level,pan])assert.equal(node.output,null)
  audio.stopAll();audio.stopAll()
  assert.deepEqual(near.src.stops,[])
  assert.equal(far.gain.value,0)
  assert.equal(far.src.stops.length,1)
  assert.ok(far.src.stops[0]>ctx.currentTime)
  assert.equal(room.src.stops.length,1)
  assert.equal(audio.play('drawerOpen').src.buffer,near.src.buffer)
  audio.dispose()
  assert.equal(ctx.sources.at(-1).stops.length,1)
  assert.equal(audio.play('drawerOpen'),null)
  audio.updateLoops({},1,[{kind:'radio'}])
  assert.equal(ctx.sources.length,4)
})

const gain=src=>src.output.output.gain
const pan=src=>src.output.output.output.pan

test('Each draw and release cycles through three distinct, reproducible cached takes',()=>{
  const ctx=mockContext(),audio=createSurvivalAudio(ctx)
  for(const name of ['bowDraw','bowRelease']){
    const takes=Array.from({length:6},()=>audio.play(name).src.buffer)
    for(let i=0;i<3;i++){
      assert.equal(takes[i],takes[i+3])
      assert.deepEqual(takes[i].getChannelData(0),renderSurvivalSample(name,sr,i))
      assert.notDeepEqual(takes[i].getChannelData(0),takes[i+1].getChannelData(0))
    }
  }
  assert.equal(ctx.buffers.length,6)
})

// Load the actual event router under Node. Vite normally handles the audio
// URLs and JSON imports. Keep real handling PCM and stub MP3 decoding.
async function gameSound(t){
  const hook=registerHooks({load(url,context,next){
    if(url.endsWith('.json'))return {format:'module',shortCircuit:true,source:'export default '+readFileSync(new URL(url),'utf8')}
    if(/\.(wav|mp3)$/.test(url)){
      const data=url.endsWith('.wav')?readFileSync(new URL(url)).toString('base64'):''
      return {format:'module',shortCircuit:true,source:"export default 'data:;base64,"+data+"'"}
    }
    return next(url,context)
  }})
  const {createSound}=await import('../src/wild/sound.js').finally(()=>hook.deregister())
  let ctx
  class AudioContext{
    constructor(){Object.assign(this,mockContext());ctx=this}
    async resume(){}
    async suspend(){}
    async decodeAudioData(){return this.createBuffer(1,1,this.sampleRate)}
    createDelay(){return {delayTime:{},connect(){}}}
    createDynamicsCompressor(){return {...this.createGain(),threshold:{},knee:{},ratio:{},attack:{},release:{}}}
  }
  const mocks={AudioContext,OfflineAudioContext:AudioContext,AudioBuffer:MockBuffer,window:{AudioContext}}
  for(const [key,value] of Object.entries(mocks)){
    const old=globalThis[key]
    t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old})
    globalThis[key]=value
  }
  const sound=createSound()
  await sound.resume()
  return {sound,ctx}
}

test('Field cues exhaust three cached takes before refilling without an immediate repeat',()=>{
  const ctx=mockContext(),audio=createSurvivalAudio(ctx)
  for(const name of [...Object.keys(fieldClips),'mineBed']){
    const rate=name==='mineBed'?16000:sr
    const buffers=Array.from({length:12},()=>audio.play(name).src.buffer)
    assert.equal(new Set(buffers).size,3,name+' cache')
    for(let i=0;i<buffers.length;i+=3)assert.equal(new Set(buffers.slice(i,i+3)).size,3,name)
    assert.ok(buffers.every((b,i)=>b.sampleRate===rate&&b!==buffers[i-1]),name+' repeated')
    for(let i=0;i<3;i++){
      const expected=renderSurvivalSample(name,rate,i)
      assert.ok(buffers.slice(0,3).some(b=>b.getChannelData(0).every((v,k)=>v===expected[k])),name+' take '+i)
    }
  }
})

function pathFrom(src){
  const path=[]
  for(let node=src.output;node;node=node.output)path.push(node)
  return path
}

test('Recorded details and procedural contacts share a single local or remote spatial mix',async t=>{
  const {sound,ctx}=await gameSound(t)
  const s={x:12,y:4,z:-13,yaw:0},from={x:6,y:4,z:-13}
  const extras={meleeHeavy:1,meleeBlock:2,meleeParry:1,meleeShove:2,logSnap:3,wallChop:2,chopAxe:2,mineDrip:0,mineCreak:1}
  function play(name,emit){
    const before=ctx.sources.length
    emit()
    const [main,...layers]=ctx.sources.slice(before)
    assert.equal(main.buffer.duration,fieldClips[name],name)
    assert.equal(layers.length,extras[name],name)
    for(const layer of layers){
      assert.ok(pathFrom(layer).includes(main.output),name+' shares the distance filter')
      assert.ok(layer.when>=main.when&&layer.when<main.when+.1,name+' aligned attack')
      assert.ok(layer.duration>0&&layer.output.gain.targets.at(-1).value===0,name+' faded cut')
      assert.ok(layer.when+layer.duration/layer.playbackRate.value<main.when+main.buffer.duration/main.playbackRate.value)
    }
    if(name==='meleeParry'){
      const [clack]=layers
      assert.equal(clack.buffer.duration,.25,'handling.wav slot')
      assert.equal(clack.when,main.when)
      assert.ok(clack.offset>.02&&clack.playbackRate.value>1.19)
    }
    return main
  }
  const local={}
  for(const name of Object.keys(fieldClips)){
    const near=local[name]=play(name,()=>sound.event(name,s))
    assert.equal(near.when,ctx.currentTime)
    const far=play(name,()=>sound.remote(name,from,s))
    assert.ok(far.buffer!==near.buffer,name+' changes take')
    assert.equal(far.when,ctx.currentTime+6/343)
    assert.equal(pan(far).value,-.86)
    assert.equal(gain(far).value,gain(near).value/(1+.12*6))
    const before=ctx.sources.length
    sound.remote(name,{...from,x:140},s)
    assert.equal(ctx.sources.length,before,name+' out of range')
  }
  const slam=play('meleeBlock',()=>sound.event('meleeBlock',s,{heavy:true}))
  assert.ok(gain(slam).value>gain(local.meleeBlock).value&&gain(slam).value<.85)
  assert.ok(slam.playbackRate.value<local.meleeBlock.playbackRate.value*.9,'heavier shock')
  const far=play('meleeBlock',()=>sound.remote('meleeBlock',from,s,{heavy:true}))
  assert.equal(gain(far).value,gain(slam).value/(1+.12*6))
  const wall=play('wallChop',()=>sound.remote('wallChop',from,s,{x:15,y:4,z:-13}))
  assert.equal(pan(wall).value,.86,'the wall is on the other side of the listener')
  sound.pause()
})

test('Charged swings and confirmed timber hits replace the corresponding generic sounds',async t=>{
  const {sound,ctx}=await gameSound(t)
  const s={x:12,y:4,z:-13,yaw:0,axe:'hatchet',time:40},from={x:6,y:4,z:-13}
  sound.event('slash',s)
  const swing=ctx.sources.at(-1).buffer
  sound.remote('slash',from,s)
  assert.ok(ctx.sources.at(-1).buffer===swing,'light blow')
  const before=ctx.sources.length
  s.heavySwing=true
  sound.event('slash',s)
  sound.event('meleeHeavy',s,s)
  sound.remote('slash',{...from,secondary:true},s)
  const charged=ctx.sources.slice(before)
  assert.ok(!charged.some(src=>src.buffer===swing),'no generic swing')
  const heavy=charged.filter(src=>src.buffer.duration===fieldClips.meleeHeavy)
  assert.equal(heavy.length,2)
  assert.equal(heavy[1].when,ctx.currentTime+6/343)
  assert.equal(pan(heavy[1]).value,-.86)
  for(const name of ['wallChop','chopAxe','logSnap']){
    s.time+=1
    sound.event(name,s,{surface:'wood',...from})
    const count=ctx.sources.length
    sound.event('strike',s,{surface:name==='wallChop'?'wood':'soil'})
    assert.equal(ctx.sources.length,count,name+' replaces the generic hit')
  }
  s.time+=1
  const count=ctx.sources.length
  sound.event('strike',s,{surface:'wood',build:{built:true,kind:'wall',tier:1}})
  assert.equal(ctx.sources.length,count,'remote approval still pending')
  sound.event('strike',s,{surface:'bark',...from})
  assert.equal(ctx.sources[count].buffer.duration,fieldClips.chopAxe,'standing tree')
  sound.pause()
})

test('Stalker air is irregular, unvoiced and distinct on each recorded pant',()=>{
  const air=[0,1,2].map(i=>renderInfectedSample('stalkerHiss',24000,i))
  for(const [i,pcm] of air.entries()){
    const m=analyze(pcm)
    assert.ok(m.peak<.88&&m.rms>.03&&m.spread>.6)
    assert.equal(pcm[0],0);assert.equal(pcm.at(-1),0)
    assert.ok(correlation(pcm,air[(i+1)%3])<.05)
    // Measure the envelope in 5 ms blocks to catch regular flutter.
    const env=Float64Array.from({length:160},(_,k)=>rms(pcm,k*120,(k+1)*120))
    assert.ok(2*binPower(env,28,200)<rms(env)**2*.004,'no 28 Hz tremolo')
  }
})

test('Variant calls keep the recorded takes, filters and movement on one positional voice',async t=>{
  const {sound,ctx}=await gameSound(t)
  const s={x:0,y:3,z:0,yaw:0}
  const recorded=(src,clips)=>clips.some(([offset,len])=>src.offset===offset&&src.duration<=len+1e-6)
  for(const [name,role,range,voice,lo,hi,count] of [
    ['bruteRoar','brute',68,'lunge',.66,.73,3],['stalkerHiss','stalker',42,'pant',.86,1.02,2],
    ['zombieHowl','howler',110,'howl',1.18,1.28,2],['zombieStagger','standard',26,'hurt',.8,.92,3]
  ]){
    const actor={role,x:range-1,y:1.63,z:0},from={x:-90,y:3,z:0}
    const before=ctx.sources.length
    sound.event(name,s,{actor:{...actor}})
    sound.remote(name,from,s,{actor})
    sound.remote(name,{x:-8,y:3,z:0},s)
    sound.remote(name,from,s,{actor:{...actor,x:range+1}})
    const sources=ctx.sources.slice(before)
    assert.equal(sources.length,count*3,name+' range')
    const leads=sources.filter((_,i)=>i%count===0)
    assert.equal(new Set(leads.map(src=>src.offset)).size,3,name+' distinct lead takes')
    for(let i=0;i<3;i++){
      const [dry,second,third]=sources.slice(i*count,(i+1)*count)
      const path=pathFrom(dry),panner=path.find(node=>node.pan)
      const spatial=path[path.indexOf(panner)-2]
      assert.equal(spatial.channelCount,1)
      assert.equal(spatial.channelCountMode,'explicit')
      assert.ok(recorded(dry,voices[voice]),name+' lead')
      assert.ok(dry.playbackRate.value>=lo&&dry.playbackRate.value<=hi)
      assert.equal(dry.when,ctx.currentTime+(i===2?8:range-1)/343)
      assert.equal(panner.pan.value,i===2?-.91:.91)
      assert.ok(path[path.indexOf(panner)-1].gain.value>0)
      for(const src of [second,third].filter(Boolean)){
        assert.ok(pathFrom(src).includes(panner),name+' tracks the actor')
        assert.ok(src.when>=dry.when)
      }
      if(name==='zombieHowl'){
        assert.ok(recorded(second,voices.lunge))
        assert.equal(second.when,dry.when+.028)
        assert.ok(second.playbackRate.value>=1.32&&second.playbackRate.value<=1.4)
        assert.equal(second.output.type,'bandpass')
        assert.ok(dry.duration/dry.playbackRate.value>2.8,'natural release')
      }else if(name==='bruteRoar'){
        assert.equal(dry.output.type,'peaking')
        assert.ok(dry.output.gain.value>0&&dry.output.frequency.value<240)
        assert.ok(recorded(second,voices.growl)&&recorded(third,strikes.bump))
        assert.equal(second.playbackRate.value,dry.playbackRate.value-.06)
        assert.equal(second.output.frequency.value,480)
      }else if(name==='stalkerHiss'){
        assert.equal(dry.output.type,'highpass');assert.equal(dry.output.frequency.value,650)
        assert.equal(second.buffer.sampleRate,24000)
        assert.equal(second.buffer.duration,1.14)
        assert.equal(second.when,dry.when)
      }else{
        assert.ok(recorded(second,voices.contact))
        assert.ok(recorded(third,[...voices.soil,...steps.road,...steps.boards,...steps.floor]))
        assert.ok(third.when>dry.when+.08)
      }
    }
    // A new call steals the entire old performance, including a later footfall.
    sound.event(name,s,{actor})
    assert.ok(sources.slice(count,2*count).every(src=>src.stops.length===1))
  }
  sound.pause()
})

test('The adit crossfades wind, rain, birds and surf into a single bed with more drips at the sump',async t=>{
  const {sound,ctx}=await gameSound(t)
  // Drive only the audio clock. Skip idle pre-rendering of unrelated clips.
  t.mock.method(globalThis,'setTimeout',()=>0)
  const s={phase:'ground',time:30,exitTime:0,x:288,y:3,z:-276,yaw:0,move:0,sprint:0,swayX:0,
    land:{height:()=>-1},weather:{rain:.62,day:1,night:0},mineDepth:.15}
  function run(seconds,volume=.5){
    const start=ctx.sources.length
    for(let i=0;i<seconds*10;i++){
      ctx.currentTime+=.1;s.time+=.1
      sound.update(s,volume)
    }
    return ctx.sources.slice(start)
  }
  const wind=ctx.sources.find(src=>src.buffer.duration===5.5)
  const ambience=wind.output.output.output,outdoors=ambience.output
  const surface=run(.1)
  const rain=surface.filter(src=>src.loop&&src.output.output===outdoors)
  const surf=surface.filter(src=>src.loop&&['lowpass','bandpass'].includes(src.output.type))
  assert.equal(rain.length,4)
  assert.equal(surf.length,6)
  assert.ok(surf.every(src=>src.output.output.output.output===ambience))
  assert.equal(outdoors.gain.value,1)
  assert.equal(surface.length,10,'no bed at the mouth')
  s.mineDepth=.5
  const [bed]=run(.1)
  assert.ok(bed.loop&&bed.buffer.duration===8.6&&bed.offset<bed.loopEnd)
  assert.equal(bed.buffer.sampleRate,16000)
  assert.equal(outdoors.gain.value,.5)
  assert.ok(outdoors.gain.targets.at(-1).tau>0)
  const halfway=gain(bed).value
  assert.ok(halfway>0&&halfway<.03)
  s.mineDepth=.85
  assert.equal(run(.1).length,0,'no loop restart as depth changes')
  assert.equal(outdoors.gain.value,0)
  assert.equal(gain(bed).value,halfway*2)
  assert.equal(s.weather.day,1,'the game clock is unaffected')
  s.weather.rain=0
  const dry=run(55)
  assert.ok(surf.every(src=>src.stops.length===1),'inaudible surf released')
  s.x=283;s.z=-299
  const wet=run(55)
  const drips=list=>list.filter(src=>src.buffer.duration===.65)
  assert.ok(drips(dry).length>=5&&drips(wet).length>drips(dry).length)
  const underground=[...dry,...wet].filter(src=>[.65,1.25].includes(src.buffer.duration))
  const recorded=[...dry,...wet].filter(src=>!underground.includes(src))
  assert.ok(underground.every(src=>!src.loop&&Math.abs(pan(src).value)<=.86&&gain(src).value>0))
  assert.ok(underground.some(src=>Math.abs(pan(src).value)>.4),'lateral reflections')
  const groans=underground.filter(src=>src.buffer.duration===1.25)
  assert.ok(groans.length>=6)
  assert.equal(recorded.length,groans.length,'only the wood creak accompanies the mine')
  assert.ok(recorded.every((src,i)=>pathFrom(src).includes(groans[i].output)),'no forest calls')
  for(let i=1;i<groans.length;i++){
    const gap=groans[i].when-groans[i-1].when
    assert.ok(gap>6.95&&gap<16.2,'timber interval including propagation '+gap)
  }
  s.mineDepth=0
  const exit=run(.1)
  assert.equal(outdoors.gain.value,1)
  assert.equal(gain(bed).value,0)
  assert.ok(bed.stops[0]>ctx.currentTime&&bed.stops[0]<ctx.currentTime+.5)
  assert.equal(exit.filter(src=>src.loop).length,6,'surf returns')
  const clear=run(20)
  assert.ok(clear.some(src=>!src.loop),'birds return')
  assert.ok(clear.every(src=>![.65,1.25].includes(src.buffer.duration)),'no mine sounds outside')
  s.weather.rain=.62
  assert.ok(run(.1).some(src=>src.output.output===outdoors&&src.output.gain.value>0),'rain returns')
  s.mineDepth=1
  const back=run(.1),again=back.find(src=>src.loop&&src.buffer.duration===8.6)
  assert.ok(again&&again.buffer!==bed.buffer,'re-entry changes the take')
  run(.1,0)
  assert.equal(again.stops.length,1,'mute releases the bed')
  s.phase='cabin'
  assert.ok(!run(20).some(src=>src.buffer.duration===8.6),'only on foot')
  sound.pause()
})

test('Only the local loose, cancellation or putting the bow away cuts the draw',async t=>{
  const {sound,ctx}=await gameSound(t)
  const events=[]
  const s=new Expedition({height:()=>2},new SpatialGrid(),(name,hit)=>{
    events.push(name);sound.event(name,s,hit)
  })
  s.phase='ground';s.bowOut=true
  s.bag.add('bow',1);s.bag.add('arrow',2)
  function draw(){
    s.trigger=s.tap=true;s.handleGun(.13)
    assert.equal(events.at(-1),'bowDraw')
    ctx.currentTime+=.13
    const src=ctx.sources.at(-1)
    assert.equal(src.buffer.duration,.62)
    assert.equal(src.playbackRate.value,1)
    return src
  }
  function cut(src){
    const now=ctx.currentTime
    assert.deepEqual(src.stops,[now+.025])
    assert.deepEqual(gain(src).targets,[{value:.21,time:now},{value:0,time:now+.025,linear:true}])
  }
  const cancelled=draw()
  sound.remote('bowRelease',{x:s.x+5,y:s.y,z:s.z},s)
  sound.remote('bowCancel',{x:s.x+5,y:s.y,z:s.z},s)
  assert.deepEqual(cancelled.stops,[])
  assert.equal(ctx.sources.at(-1).when,ctx.currentTime+5/343)
  s.stab=true;s.handleGun(.01);s.handleGun(.65)
  assert.deepEqual(events,['bowDraw','bowCancel'])
  assert.equal(s.pull,0);assert.equal(s.bag.count('arrow'),2)
  cut(cancelled)
  const released=draw()
  cancelled.onended()
  s.trigger=false
  s.ballistics=()=>({x:s.x,y:s.y,z:s.z-20,distance:20,surface:'wood'})
  s.handleGun(.5)
  assert.deepEqual(events.slice(-2),['bowRelease','arrowHit'])
  assert.equal(ctx.sources.at(-2).when,ctx.currentTime)
  assert.equal(ctx.sources.at(-1).when,ctx.currentTime+20/64)
  cut(released)
  s.fireAge=1
  const held=draw()
  s.handleGun(.6);ctx.currentTime+=.6;held.onended()
  s.stab=true;s.handleGun(.01)
  assert.deepEqual(held.stops,[],'a draw that ended at anchor is already silent')
  const equipped=draw()
  s.drawWeapon('usp')
  cut(equipped)
  s.readyBow();s.draw=1
  const dropped=draw()
  s.supplies={drop(){}}
  s.discard(s.bag.cells.findIndex(item=>item?.id==='bow'))
  cut(dropped)
  s.bag.add('bow',1);s.pull=0
  const cleared=draw()
  s.clear();s.phase='cabin';sound.update(s)
  cut(cleared)
  sound.pause()
  assert.equal(cleared.stops.length,1)
})

test('Arrow impacts use endpoint material, 3D flight time, panning, distance and room absorption',async t=>{
  const {sound,ctx}=await gameSound(t)
  const s={x:12,y:7,z:-13,yaw:0}
  function impact(surface,dx,dy,dz,take,delay){
    const before=ctx.sources.length
    sound.event('arrowHit',s,{x:s.x+dx,y:s.y+dy,z:s.z+dz,surface,distance:99})
    assert.equal(ctx.sources.length,before+1)
    const src=ctx.sources.at(-1)
    assert.deepEqual(src.buffer.getChannelData(0),renderSurvivalSample(take),surface)
    assert.equal(src.when,ctx.currentTime+delay)
    return src
  }
  const timber=impact('wood',3,4,0,'arrowHit',5/64)
  assert.equal(pan(timber).value,.86*3/5)
  assert.equal(gain(timber).value,.72/(1+.12*5))
  impact('bark',0,0,-1,'arrowHit',.025)
  const before=ctx.sources.length
  sound.event('gameHit',s,{...s,weapon:'bow'})
  assert.equal(ctx.sources.length,before,'no immediate second thud on wildlife')
  const body=impact('flesh',-12,0,-16,'arrowHitFlesh',20/64)
  assert.ok(pan(body).value<0&&gain(body).value<gain(timber).value)
  const rock=impact('stone',0,0,40,'arrowHitStone',40/64)
  impact('metal',0,0,95,'arrowHitMetal',1.15)
  for(const surface of ['soil','grass','snow',undefined])impact(surface,0,0,-30,'arrowHitSoil',30/64)
  s.indoors=true
  const room=impact('concrete',0,0,40,'arrowHitStone',40/64)
  assert.ok(room.output.frequency.value<rock.output.frequency.value&&gain(room).value<gain(rock).value)
  sound.pause()
})

test('Active loop emitters track position, room and volume without restarting or rescheduling unchanged parameters',()=>{
  const ctx=mockContext(),audio=createSurvivalAudio(ctx),s={x:0,y:3,z:0,yaw:0}
  const base={kind:'generator',id:'base',x:-6,y:3,z:0}
  const garage={...base,id:'garage',x:9}
  const saw={kind:'sawmill',x:14,z:-17},fire={kind:'hearth',x:1,z:2}
  audio.updateLoops(s,1,[{...saw,x:680},{...garage,active:false},{...fire,x:150}])
  assert.equal(ctx.buffers.length,0)
  const emitters=[base,garage,saw,fire]
  audio.updateLoops(s,.8,emitters)
  const [left,right,mill,stove]=ctx.sources
  assert.equal(ctx.sources.length,4)
  assert.equal(ctx.buffers.length,3)
  assert.equal(left.buffer,right.buffer)
  assert.ok(pan(left).value<-.8&&pan(right).value>.8)
  assert.ok(gain(left).value>gain(right).value)
  for(const src of ctx.sources){
    assert.ok(src.loop&&src.offset>=src.loopStart&&src.offset<src.loopEnd)
    assert.equal(gain(src).targets.length,1)
    assert.ok(gain(src).value>0)
  }
  assert.ok(stove.loopStart>1,'hearth cannot replay ignition')
  const original=gain(left).value,cut=left.output.frequency.value
  ctx.currentTime+=1
  audio.updateLoops(s,.8,[garage,base,saw,fire])
  assert.equal(gain(left).targets.length,1)
  assert.equal(ctx.sources.length,4)
  ctx.currentTime+=1
  audio.updateLoops({...s,yaw:Math.PI,indoors:true},.4,[{...base,pitch:.93},{...garage,active:false},fire])
  assert.ok(pan(left).value>.8)
  assert.ok(gain(left).value<original*.5&&left.output.frequency.value<cut)
  assert.equal(left.playbackRate.value,.93)
  assert.equal(gain(left).targets.at(-1).time,ctx.currentTime)
  for(const src of [right,mill]){
    assert.equal(gain(src).value,0)
    assert.ok(src.stops[0]>ctx.currentTime)
  }
  audio.updateLoops(s,0,emitters)
  assert.ok(ctx.sources.every(src=>src.stops.length===1))
  audio.updateLoops(s,1,[base])
  const restarted=ctx.sources.at(-1)
  left.onended()
  audio.updateLoops(s,1,[base])
  assert.equal(restarted.buffer,left.buffer)
  assert.equal(ctx.sources.length,5,'late onended must leave the new voice alone')
  audio.stopAll()
  assert.equal(restarted.stops.length,1)
})

test('Chalk-2 reception follows aim and range while migration follows compass bearing and reported groans',()=>{
  const ctx=mockContext(),audio=createSurvivalAudio(ctx)
  const s={x:-172,z:288,yaw:0}
  const emitters={radio:{active:true},migration:{bearingDeg:90,distance:174,groans:.75},hearth:{x:-172,z:284}}
  audio.updateLoops(s,.9,emitters)
  const [radio,ping,horde,fire]=ctx.sources
  assert.equal(ctx.sources.length,4)
  assert.equal(radio.offset,0)
  assert.ok(pan(horde).value>.8)
  const front=gain(ping).value,noise=gain(radio).value,groans=gain(horde).value
  assert.ok(front>noise)
  for(const [name,src] of [['radio',radio],['migration',horde],['hearth',fire]]){
    const pcm=src.buffer.getChannelData(0)
    const start=Math.round(src.loopStart*sr),end=Math.round(src.loopEnd*sr)
    assert.ok(start>0&&end<pcm.length)
    checkSeam(name,pcm,start,end)
    assert.deepEqual(pcm.subarray(end,end+640),pcm.subarray(start,start+640),name+' release continues across seam')
  }
  audio.updateLoops({...s,yaw:Math.PI},.9,emitters)
  assert.ok(gain(ping).value<front*.15&&gain(radio).value>noise)
  assert.ok(pan(horde).value<-.8)
  emitters.migration.groans=.25
  audio.updateLoops({...s,z:698},.9,emitters)
  assert.ok(gain(ping).value<front*.7)
  assert.ok(gain(horde).value<groans*.4)
  emitters.radio.target={x:s.x+40,z:s.z}
  audio.updateLoops(s,.9,emitters)
  assert.ok(pan(ping).value>.2)
  audio.updateLoops(s,.9,{radio:{signal:0}})
  assert.equal(ping.stops.length,1)
  assert.equal(horde.stops.length,1)
  assert.ok(gain(radio).value>0)
  audio.dispose();audio.dispose()
  assert.ok(ctx.sources.every(src=>src.stops.length===1))
})
