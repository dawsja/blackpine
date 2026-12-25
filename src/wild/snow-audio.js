import bankUrl from './audio/snow/ridge.mp3'
import cues from './audio/snow/cues.json'
import {decode} from './brush-audio.js'
import {snowCover} from './winter.js'
import {asphalt} from './road-network.js'

const {abs,min,max,random,floor}=Math
const clamp=x=>min(1,max(0,x))

// One local recording bank for the environment and the positional step
// mixer. Loading begins on approach, before the first patches of snow.
export function createSnowAudio(ctx,bus){
  let buffer,task,wind,roll,braking=false
  const bags={}
  const load=()=>task??=decode(ctx,bankUrl).then(data=>buffer=data)
    .catch(e=>console.warn('Could not load the ridge recordings.',e))
  const offline=typeof OfflineAudioContext!=='undefined'&&ctx instanceof OfflineAudioContext
  const ready=offline?load():Promise.resolve()
  function take(id){
    if(!buffer||!cues[id])return null
    const list=cues[id],bag=bags[id]??={last:-1,order:[]}
    if(!bag.order.length){
      for(let i=0;i<list.length;i++){
        const j=floor(random()*(i+1))
        bag.order[i]=bag.order[j];bag.order[j]=i
      }
      if(bag.order.at(-1)===bag.last&&list.length>1){
        bag.order[list.length-1]=bag.order[0];bag.order[0]=bag.last
      }
    }
    const [at,duration]=list[bag.last=bag.order.pop()]
    return {buffer,at,duration}
  }
  function play(id,volume,rate,loop=false){
    const clip=take(id)
    const src=ctx.createBufferSource(),gain=ctx.createGain(),low=ctx.createBiquadFilter()
    src.buffer=clip.buffer;src.playbackRate.value=rate;gain.gain.value=volume
    low.type='lowpass';low.frequency.value=min(17000,ctx.sampleRate*.46);low.Q.value=-2
    src.connect(low);low.connect(gain);gain.connect(bus)
    if(loop){
      src.loop=true;src.loopStart=clip.at;src.loopEnd=clip.at+clip.duration
      src.start(ctx.currentTime,clip.at+random()*clip.duration)
    }else src.start(ctx.currentTime,clip.at,clip.duration)
    return {src,cut:low.frequency,gain:gain.gain}
  }
  const paramLast=new WeakMap()
  const set=(p,v,t,eps=1e-4)=>{
    const prev=paramLast.get(p)
    if(prev!==undefined&&abs(v-prev)<=eps)return
    paramLast.set(p,v)
    p.setTargetAtTime(v,ctx.currentTime,t)
  }
  function stop(layer){
    paramLast.delete(layer.gain)
    layer.gain.setTargetAtTime(0,ctx.currentTime,.083)
    layer.src.stop(ctx.currentTime+.53)
  }
  function update(s,room){
    const car=s.vehicle,x=car?.x??s.x,z=car?.z??s.z
    if(!task&&x>235)load()
    if(!buffer)return
    const w=s.weather??{},cold=s.phase==='cabin'?0:snowCover(x,z)
    const breeze=w.wind??.2,storm=w.rain??0
    const outside=room?.23:car?.kind==='jeep'?.72:car?.31:1
    if(cold>.002){
      wind??={woods:play('woods',0,1,true),gust:play('gust',0,.96,true)}
      const exposure=cold*outside*(car?1:1-clamp((s.altitude??0)/105))
      const cut=room?830:car&&car.kind!=='jeep'?1380:12600
      set(wind.woods.gain,exposure*(.085+.065*breeze),.31)
      set(wind.gust.gain,exposure*(.069*breeze+.09*storm),.42)
      set(wind.woods.cut,cut,.11,2);set(wind.gust.cut,cut*.9,.11,2)
    }else if(wind){
      stop(wind.woods);stop(wind.gust);wind=null
    }
    // Wheel hiss follows ground speed, including during a gear change.
    // Brake onset breaks the crust, with a deeper scrub while cornering.
    if(car&&cold>.002){
      roll??=play('roll',0,1,true)
      const v=abs(car.speed),pace=clamp(v/19),loose=1-asphalt(x,z)
      const slip=max(car.brake||0,clamp(abs(car.yawRate||0)*v/9))
      const grip=cold*clamp(v/2.3)
      set(roll.gain,grip*(.112+.195*pace+.076*loose+.102*slip),.063)
      set(roll.src.playbackRate,.61+.66*pace+.09*slip,.073,1e-3)
      set(roll.cut,(car.kind==='jeep'?4100:2260)+1960*pace,.086,2)
      if(!braking&&car.brake&&v>1.7)play('scuff',grip*(.22+.26*pace),.57+pace*.22)
      braking=!!car.brake
    }else if(roll){
      stop(roll);roll=null;braking=false
    }
  }
  return {ready,update,take,get loaded(){return !!buffer}}
}
