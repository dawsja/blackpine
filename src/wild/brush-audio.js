import brushUrl from './audio/brush/brush.mp3'
import brushCues from './audio/brush/brush.json'
import rainUrl from './audio/brush/rain.mp3'
import rainCues from './audio/brush/rain.json'
import {createBrushProbe} from './brush-contact.js'
import {snowCover} from './winter.js'

const {abs,min,max,sin,cos,hypot,random}=Math
const clamp=x=>max(0,min(1,x))
const smooth=x=>{const u=clamp(x);return u*u*(3-2*u)}

export async function decode(ctx,url){
  if(url.startsWith('data:')){
    const encoded=url.slice(url.indexOf(',')+1)
    const data=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
    return ctx.decodeAudioData(data.buffer)
  }
  const res=await fetch(url)
  if(!res.ok)throw Error('Audio fetch failed: '+res.status)
  return ctx.decodeAudioData(await res.arrayBuffer())
}

// Field recordings are kept as two local atlases. Start loops only while
// wet or driving. Crossfades are baked into the clips, before compression.
export function createBrushAudio(ctx,bus){
  let rain,brush,weather,tires,vehicle,indoor=false,nextRoom=0,listener
  let rainTask=null,brushTask=null
  const probe=createBrushProbe()
  const offline=typeof OfflineAudioContext!=='undefined'&&ctx instanceof OfflineAudioContext
  function ensureRain(){
    return rainTask??=decode(ctx,rainUrl).then(data=>rain=data).catch(e=>console.warn('Could not load rain sounds.',e))
  }
  function ensureBrush(){
    return brushTask??=decode(ctx,brushUrl).then(data=>brush=data).catch(e=>console.warn('Could not load terrain sounds.',e))
  }
  const ready=offline?Promise.all([ensureRain(),ensureBrush()]):Promise.resolve()
  const cooldown={},last={},paramLast=new WeakMap()
  function setParam(param,value,now,t,eps=1e-4){
    const prev=paramLast.get(param)
    if(prev!==undefined&&abs(value-prev)<=eps)return
    paramLast.set(param,value)
    param.setTargetAtTime(value,now,t)
  }
  function play(id,volume,rate=1,pan=0,delay=0,loop=false){
    const wet=!!rainCues[id]
    const choices=(wet?rainCues:brushCues)[id]
    let i=Math.floor(random()*choices.length)
    if(i===last[id])i=(i+1)%choices.length
    last[id]=i
    const [at,duration]=choices[i]
    const source=ctx.createBufferSource(),level=ctx.createGain()
    source.buffer=wet?rain:brush
    source.playbackRate.value=rate
    level.gain.value=volume
    if(wet)source.connect(level)
    else{
      const stereo=ctx.createStereoPanner()
      stereo.pan.value=pan
      source.connect(stereo);stereo.connect(level)
    }
    level.connect(bus)
    const time=ctx.currentTime+delay
    if(!loop){source.start(time,at,duration);return}
    source.loop=true
    source.loopStart=at;source.loopEnd=at+duration
    source.start(time,at+random()*duration)
    return {source,gain:level.gain}
  }
  function release(group){
    for(const layer of Object.values(group)){
      layer.gain.setTargetAtTime(0,ctx.currentTime,.072)
      layer.source.stop(ctx.currentTime+.46)
    }
  }
  function rainfall(s,now){
    const rainLevel=clamp(s.weather?.rain??0)*(1-snowCover(s.x,s.z))
    if(!rain&&(rainLevel>0||(s.weather?.cloud??0)>.35))ensureRain()
    if(!rainLevel||!rain){
      if(weather){release(weather);weather=null}
      return
    }
    if(!weather){
      weather={}
      for(const id of Object.keys(rainCues))weather[id]=play(id,0,1,0,0,true)
      nextRoom=-1
    }
    if(now>=nextRoom){
      indoor=s.phase==='ground'&&!!s.home?.()
      nextRoom=now+.145
    }
    const flight=s.phase==='cabin'
    const car=s.vehicle
    const open=car?.kind==='jeep'
    const enclosed=flight||car&&!open
    const outdoors=enclosed?.125:open?.84:indoor?.22:1
    const light=Math.sqrt(rainLevel)
    const heavy=smooth((rainLevel-.24)/.76)
    setParam(weather.light.gain,light*(.193-.077*heavy)*outdoors,now,.218)
    setParam(weather.heavy.gain,heavy*.224*outdoors,now,.273)
    setParam(weather.indoor.gain,indoor?light*(.114+.069*heavy):0,now,.19)
    const glass=flight?.59:open?.39:car?1:0
    setParam(weather.roof.gain,light*(.146+.099*heavy)*glass,now,.171)
  }

  function hit(kind,p,strength,pace){
    const t=ctx.currentTime
    if(strength<.069||t<(cooldown[kind]||0))return
    const dx=p.x-vehicle.x,dz=p.z-vehicle.z
    const angle=listener.yaw??vehicle.yaw
    const side=(dx*cos(angle)-dz*sin(angle))/max(.38,hypot(dx,dz))
    const pan=max(-.92,min(.92,side*1.31))
    const exposed=vehicle.kind==='jeep'
    const level=strength*(exposed?1:.77)
    const pitch=(.763+.34*pace)*(.91+random()*.17)*(exposed?1:.925)
    switch(kind){
      case 'trunk':
        // The motor already supplies chassis impact. The tree responds
        // with a splinter and a second, delayed shower of loose twigs.
        play('knock',.65*level,.72+random()*.18,pan)
        play('snap',.52*level,.72+random()*.14,pan,.006)
        if(strength>.34){
          play('crush',.38*level,.91+random()*.21,pan,.081)
          play('bough',.28*level,.86,pan*.5,.192)
        }
        cooldown.branch=t+.33
        cooldown.twig=t+.24
        break
      case 'branch':
        play('bough',.39*level,pitch,pan)
        play('drag',.186*level,pitch*(.57+random()*.23),pan*.76,.063)
        if(pace>.235&&strength>.36)play('snap',level*.34,.79+random()*.24,pan,.078+.087*(1-pace))
        cooldown.branch=t+.171
        cooldown.shrub=t+.135
        break
      case 'twig':
        play('snap',level*.335,pitch,pan)
        cooldown.twig=t+.154
        break
      case 'shrub':
        play('frond',level*.206,pitch,pan)
        if(p.id==='shrub'&&strength>.55)play('bough',level*.19,pitch*.91,pan,.047)
        cooldown.shrub=t+.125
        break
    }
  }

  function update(state){
    const now=ctx.currentTime
    rainfall(state,now)
    if(!brush&&(state.vehicle||state.phase==='ground'))ensureBrush()
    if(!brush)return
    if(vehicle!==state.vehicle){
      if(tires){release(tires);tires=null}
      vehicle=state.vehicle
      if(vehicle){
        tires={left:play('grass',0,1,-.7,0,true),right:play('grass',0,1,.7,0,true)}
        cooldown.shrub=cooldown.twig=cooldown.branch=0
      }else probe(state,now,hit)
    }
    if(!vehicle)return
    listener=state
    const volume=probe(state,now,hit)
    const open=vehicle.kind==='jeep'
    const dry=state.land?smooth((state.land.height(vehicle.x,vehicle.z)+.08)/.22):1
    const pitch=.634+.415*clamp(abs(vehicle.speed)/17)
    for(const side of ['left','right']){
      const layer=tires[side]
      setParam(layer.source.playbackRate,pitch*(side==='left'?1:.971),now,.061,1e-3)
      setParam(layer.gain,volume[side]*(open?.091:.058)*dry,now,.066)
    }
  }
  return {ready,update}
}
