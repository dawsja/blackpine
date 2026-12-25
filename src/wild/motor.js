import {asphalt,smooth} from './land.js'
import {snowCover} from './winter.js'
import wheelAudio from './audio/braking/tires.wav'

import lengths from './audio/braking/cues.json'

const rate=24000,inv16=1/32768
const {abs,cos,sin,min,max}=Math
const unit=x=>min(1,max(0,x))
const littleEndian=new Uint16Array(new Uint8Array([1,0]).buffer)[0]===1

let cachedBytes=null,pendingFetch=null
function decodeDataUrl(url){
  const data=url.slice(url.indexOf(',')+1)
  return Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0))
}
function loadSyncOffline(url){
  const xhr=new XMLHttpRequest()
  xhr.open('GET',url,false)
  xhr.overrideMimeType('text/plain; charset=x-user-defined')
  xhr.send(null)
  const text=xhr.responseText,n=text.length,bytes=new Uint8Array(n)
  for(let i=0;i<n;i++)bytes[i]=text.charCodeAt(i)&0xff
  return bytes
}
function unpackClips(ctx,bytes){
  const clips={}
  let p=44
  if(littleEndian&&((bytes.byteOffset+44)&1)===0){
    const pcm=new Int16Array(bytes.buffer,bytes.byteOffset+44,(bytes.byteLength-44)>>1)
    let off=0
    for(const [id,n] of Object.entries(lengths)){
      const buffer=ctx.createBuffer(1,n,rate),out=buffer.getChannelData(0)
      for(let i=0;i<n;i++)out[i]=pcm[off+i]*inv16
      off+=n
      clips[id]=buffer
    }
    return clips
  }
  const samples=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  for(const [id,n] of Object.entries(lengths)){
    const buffer=ctx.createBuffer(1,n,rate),out=buffer.getChannelData(0)
    for(let i=0;i<n;i++,p+=2)out[i]=samples.getInt16(p,true)*inv16
    clips[id]=buffer
  }
  return clips
}
function tuneVoice(voice,pitch,level,now){
  voice.pitch.setTargetAtTime(pitch,now,.033)
  voice.volume.setTargetAtTime(level,now,.042)
}

export function createMotor(ctx,bus){
  let t=null,running,car,pendingCar=null,lastGear,impactTime=0
  function ensureClips(){
    if(t)return true
    if(cachedBytes){t=unpackClips(ctx,cachedBytes);return true}
    if(wheelAudio.startsWith('data:')){
      cachedBytes=decodeDataUrl(wheelAudio)
      t=unpackClips(ctx,cachedBytes)
      return true
    }
    if(typeof OfflineAudioContext!=='undefined'&&ctx instanceof OfflineAudioContext){
      cachedBytes=loadSyncOffline(wheelAudio)
      t=unpackClips(ctx,cachedBytes)
      return true
    }
    if(!pendingFetch){
      pendingFetch=fetch(wheelAudio).then(r=>r.arrayBuffer()).then(buf=>{
        cachedBytes=new Uint8Array(buf)
      }).catch(e=>{pendingFetch=null;console.warn('Could not load motor audio.',e)})
    }
    pendingFetch.then(()=>{
      if(!cachedBytes||t)return
      t=unpackClips(ctx,cachedBytes)
      if(pendingCar&&car!==pendingCar)update(pendingCar)
    })
    return false
  }
  function play(buffer,pan,volume=0,pitch=1,loop=false,offset=0){
    const source=ctx.createBufferSource(),level=ctx.createGain(),panner=ctx.createStereoPanner()
    source.buffer=buffer;source.loop=loop
    source.playbackRate.value=pitch
    level.gain.value=volume;panner.pan.value=pan
    source.connect(level);level.connect(panner);panner.connect(bus)
    source.start(0,offset)
    return {source,volume:level.gain,pitch:source.playbackRate}
  }
  function startEngine(now){
    running.since=now
    running.starter=play(t.starter,.11,.40,running.voice)
    running.engine={
      drive:play(t.drive,-.16,0,1,true),
      load:play(t.load,.13,0,1,true),
      idle:play(t.idle,-.06,0,1,true)
    }
  }
  function stopVoices(voices,now){
    for(const voice of Object.values(voices)){
      voice.volume.setTargetAtTime(0,now,.035)
      voice.source.stop(now+.24)
    }
  }
  function stopEngine(now){
    if(!running.engine)return
    stopVoices(running.engine,now)
    running.starter.volume.setTargetAtTime(0,now,.025)
    running.engine=running.starter=null
  }
  function start(){
    const wheels=[-1,1].map(side=>({
      road:play(t.road,.53*side,0,1,true,side<0?0:1.53),
      dirt:play(t.offRoad,.63*side,0,1,true,side<0?0:1.02),
      grit:play(t.slide,.45*side,0,1,true,side<0?0:.29),
      scrub:play(t.scrub,.46*side,0,1,true,side<0?0:.41)
    }))
    const voice=car.kind==='wagon'?1.14:car.kind==='pickup'?.95:1.04
    return {engine:null,wheels,voice,starter:null,since:0,braking:false,peak:0,take:0,
      skidding:false,lock:null,chirp:null,lastOnset:-1,lastRest:-1}
  }

  // A brake press loads the chassis first. The road bed remains tied to
  // wheel speed. Tire lock is a finite take following the onset of slip,
  // never a pitched oscillator or an endlessly cycling squeal.
  function tires(v,now){
    const s=running,paving=asphalt(car.x,car.z),snow=snowCover(car.x,car.z)
    const road=paving*(1-.87*snow),dirt=(1-paving)*(1-.96*snow)
    const brake=car.brake>0&&v>.07
    const roll=Math.sqrt(unit(v/17)),moving=smooth(.03,2.6,v)
    const corner=smooth(4.2,8.4,abs(car.yawRate)*v)*smooth(4.5,13,v)
    const scrub=max(brake?1:0,corner*.82)
    const chatter=unit(abs(car.heave)*.41)
    const timbre=car.kind==='wagon'?1.03:car.kind==='pickup'?.92:1
    const rise=unit(v/21)
    const alternate=s.take%2
    const rateShift=timbre*(1+.027*sin(s.take*2.41))
    if(brake&&!s.braking&&v>.8&&now>s.lastOnset+.14){
      s.peak=v;s.lastOnset=now
      play(t.press,-.16,.056+.066*rise,rateShift)
      if(dirt>.12)play(alternate?t.gravel:t.gravelB,.1,dirt*(.155+.236*rise),rateShift*(.94+rise*.26))
      s.take++
    }
    // One suspension rock per full stop. Ignore a tap while parked, a
    // gear change, or a collision that already has its own impact sound.
    if(s.braking&&s.peak>1.5&&v<.68&&now>s.lastRest+.34&&car.impact<1.4){
      const weight=.085+.135*unit(s.peak/14)
      play(alternate?t.restB:t.rest,-.12,weight,rateShift)
      if(dirt>.12)play(alternate?t.gravelB:t.gravel,.24,dirt*weight*.67,rateShift*.92)
      s.lastRest=now;s.peak=0
    }
    if(!brake)s.peak=0
    s.braking=brake

    const slip=max(brake?smooth(6,19,v):0,corner)
    const audible=slip>.04&&road>.18
    if(audible&&!s.skidding){
      const hard=v>15||corner>.55
      const take=hard?(alternate?t.lock:t.grind):t.lockB
      const pitch=rateShift*(hard?.95:1.01)
      s.lock=play(take,alternate?-.19:.19,0,pitch)
      s.lock.end=now+take.duration/pitch
      s.chirp=hard?play(t.chirp,alternate?.39:-.39,0,rateShift*.87):null
    }
    if(s.lock&&now<s.lock.end){
      const gain=(s.braking?max(slip,smooth(2.6,8,v)*smooth(7.9,16,s.peak)*.57):slip)*road
      s.lock.volume.setTargetAtTime(gain*.53,now,.036)
      s.chirp?.volume.setTargetAtTime(gain*.154,now,.029)
    }
    if(!audible&&s.skidding){
      if(now<s.lock.end)s.lock.volume.setTargetAtTime(0,now,.035)
      s.chirp?.volume.setTargetAtTime(0,now,.03)
      s.lock=s.chirp=null
    }
    s.skidding=audible
    const wheels=s.wheels
    for(let i=0;i<2;i++){
      const side=wheels[i]
      // Independent contact patches keep a convincing stereo image.
      const pitch=timbre*(i?.985:1.017)
      tuneVoice(side.road,pitch*(.67+.44*rise),moving*roll*(.13+.031*scrub)*road,now)
      tuneVoice(side.dirt,pitch*(.63+.54*rise),moving*roll*(.21+.05*chatter+.04*scrub)*dirt,now)
      tuneVoice(side.grit,pitch*(.63+.56*rise),moving*scrub*(.114+.186*roll)*dirt,now)
      tuneVoice(side.scrub,pitch*(.74+.37*rise),moving*scrub*(.072+.091*roll)*road,now)
    }
  }

  function update(vehicle){
    pendingCar=vehicle||null
    const now=ctx.currentTime
    if(car!==vehicle){
      if(running){
        stopEngine(now)
        for(const pair of running.wheels)stopVoices(pair,now)
        for(const voice of [running.lock,running.chirp])voice?.volume.setTargetAtTime(0,now,.038)
        play(t.body,-.24,.32,.91)
        play(t.slam,-.47,.28,.94)
        running=null
      }
      if(!vehicle){car=null;return}
      if(!ensureClips()){car=null;return}
      car=vehicle
      lastGear=car.gear;impactTime=now
      running=start()
    }
    if(!running)return
    const v=abs(car.speed)
    // Keep the tires live while coasting. Driving owns failed cranks, and
    // a successful restart can happen without changing seats.
    if(car.running!==false&&(!car.consumeFuel||car.running)){
      if(!running.engine)startEngine(now)
      engineSound(v,now)
    }else stopEngine(now)
    tires(v,now)
    if(lastGear!==car.gear){
      lastGear=car.gear
      play(t.shift,.1,car.gear<0?.36:.25,.94+.072*car.gear)
    }
    if(car.impact>1.4&&now>impactTime){
      play(t.slam,-.15,.29+.48*unit(car.impact/11),.69)
      impactTime=now+.46
    }
  }
  function engineSound(v,now){
    const revs=car.rpm,gas=car.throttle
    const catchUp=smooth(.62,1.28,(now-running.since)*running.voice)
    const load=gas*(car.shift>0?.38:1)
    // Crossfade matching engine speeds. Limit pitch travel on each
    // recording to preserve the interior body resonances on shifts.
    const engage=smooth(880,1610,revs)*Math.PI*.5
    const upper=smooth(1710,2760,revs)*Math.PI*.5
    const power=catchUp*sin(engage)*(.193+.207*load+.043*v/25)
    const pitch=car.kind==='wagon'?1.093:car.kind==='pickup'?.913:1
    const {idle,drive,load:pull}=running.engine
    tuneVoice(idle,running.voice*(1+.26*unit((revs-800)/830)),catchUp*cos(engage)*.286,now)
    tuneVoice(drive,pitch*max(.67,min(1.39,revs/1950)),power*cos(upper),now)
    tuneVoice(pull,pitch*max(.66,min(1.47,revs/2880)),power*sin(upper),now)
  }
  return update
}
