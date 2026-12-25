import cues from './audio/infected/cues.json' with {type:'json'}
import strikes from './audio/infected/strikes.json' with {type:'json'}
import steps from './audio/foley/footfalls.json' with {type:'json'}
import {rng,smooth} from './land.js'
import {asphalt,trailDistance} from './road-network.js'
import {snowCover} from './winter.js'
import {deckUnder} from './footing.js'

const bankURL=new URL('./audio/infected/voices.mp3',import.meta.url).href
const strikesURL=new URL('./audio/infected/strikes.mp3',import.meta.url).href
const stepsURL=new URL('./audio/foley/footfalls.mp3',import.meta.url).href
const {abs,min,max,hypot,random,sin,cos,exp,tanh,PI}=Math

// Each lead is a complete human performance or a short, faded recoil.
// Pitch is the lower end of the playback range. All times are in seconds.
const calls={
  zombieHowl:{range:110,voice:'howl',pitch:1.18,vary:.10,seconds:3.9,dry:.81,release:.42},
  bruteRoar:{range:68,voice:'lunge',pitch:.66,vary:.07,seconds:1.91,dry:.73,release:.32},
  stalkerHiss:{range:42,voice:'pant',pitch:.86,vary:.16,seconds:1.14,dry:.88,release:.16},
  zombieStagger:{range:26,voice:'hurt',pitch:.8,vary:.12,seconds:.51,dry:.76,release:.138}
}

// Only the unvoiced air. Let the recording supply every vocal fold cycle.
// A moving constriction changes the pressure and colour of the out-breath
// together, with independent, irregular gaps between changes of effort.
export function renderInfectedSample(name,rate=24000,take=0){
  const seconds=calls[name].seconds,pcm=new Float32Array(Math.round(seconds*rate))
  const noise=rng(358031+take*973+pcm.length)
  const pole=hz=>1-exp(-2*PI*hz/rate)
  const low=pole(710),mid=pole(2150),high=pole(5950)
  let bass=0,body=0,edge=0,peak=0,from=0,to=0,start=0,end=0
  for(let i=0;i<pcm.length;i++){
    const t=i/rate,n=noise()*2-1
    if(t>=end){
      start=end;end+=.052+.144*noise()
      from=to;to=.42+.58*noise()
    }
    const pressure=from+(to-from)*smooth(start,end,t)
    bass+=low*(n-bass);body+=mid*(n-body);edge+=high*(n-edge)
    const air=(body-bass)+(.18+.47*pressure)*(edge-body)
    pcm[i]=air*pressure*smooth(0,.085,t)*(1-smooth(seconds*.39,seconds,t))
    peak=max(peak,abs(pcm[i]))
  }
  const gain=.74/max(.001,peak)
  for(let i=0;i<pcm.length;i++)pcm[i]*=gain
  pcm[0]=pcm[pcm.length-1]=0
  return pcm
}

// Use the same pavement and building footprints as rendering and collision.
// The caller still handles swimming, shallow water and vehicle movement.
function surface(s,a){
  const {x,z}=a??s
  const feet=a?a.y:s.y-1.68+.53*(s.crouch??0)
  const deck=s.land&&deckUnder(s.land,x,z,feet)
  if(deck)return deck.surface==='concrete'?'floor':'boards'
  if(s.land?.roadOffset?.(x,z)>0||asphalt(x,z)>.5)return 'road'
  const list=s.space?.near?.(x,z)
  if(list)for(const o of list){
    if(o.roofOnly&&!o.deck&&abs(x-o.x)<o.halfX&&abs(z-o.z)<o.halfZ)return 'floor'
  }
  return 'soil'
}

// Walls and hinged leaves are thin. Test the whole line segment against
// nearby boxes instead of hoping a sample lands inside a closed door.
function muffled(s,a,d){
  if(!s.space?.near||d<1.3||d>30)return false
  const dx=a.x-s.x,dz=a.z-s.z,n=Math.ceil(d/2)
  const ix=1/(dx||1e-7),iz=1/(dz||1e-7)
  let lastCi=1e9,lastCj=1e9
  for(let i=0;i<=n;i++){
    const px=s.x+dx*i/n,pz=s.z+dz*i/n
    const ci=Math.floor(px*.125),cj=Math.floor(pz*.125)
    if(ci===lastCi&&cj===lastCj)continue
    lastCi=ci;lastCj=cj
    const near=s.space.near(px,pz)
    if(!near)continue
    for(let k=0;k<near.length;k++){
      const o=near[k]
      if(!o.halfX||o.roofOnly||o.h<1.65)continue
      const x=(o.x-s.x)*ix,z=(o.z-s.z)*iz
      const w=abs(o.halfX*ix),h=abs(o.halfZ*iz)
      const t=max(0,x-w,z-h)
      if(t>min(1,x+w,z+h))continue
      const y=s.y+(a.y+1.37-s.y)*t
      if(y>o.y&&y<o.y+o.h)return true
    }
  }
  return false
}

export function createInfectedAudio(ctx,bus=ctx.destination,winter){
  const maxCut=ctx.sampleRate*.48
  async function decode(url){
    if(url.startsWith('file:')&&globalThis.process?.getBuiltinModule){
      const bytes=await globalThis.process.getBuiltinModule('fs').promises.readFile(new URL(url))
      return ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length))
    }
    if(url.startsWith('data:')){
      const bytes=url.slice(url.indexOf(',')+1)
      const data=Uint8Array.fromBase64?Uint8Array.fromBase64(bytes):Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))
      return ctx.decodeAudioData(data.buffer)
    }
    const res=await fetch(url)
    if(!res.ok)throw Error('Audio fetch failed: '+res.status)
    return ctx.decodeAudioData(await res.arrayBuffer())
  }
  let buffer,metal,footfalls,lastTime=-1,voiceTask=null,strikeTask=null,stepTask=null
  const pending=[]
  const offline=typeof OfflineAudioContext!=='undefined'&&ctx instanceof OfflineAudioContext
  function ensureStrikes(){
    return strikeTask??=decode(strikesURL).then(body=>metal=body).catch(error=>console.warn('Could not decode the vehicle strikes.',error))
  }
  function ensureSteps(){
    return stepTask??=decode(stepsURL).then(body=>footfalls=body).catch(error=>console.warn('Could not decode the footsteps.',error))
  }
  function ensureVoices(){
    return voiceTask??=decode(bankURL).then(voices=>{
      buffer=voices
      for(const args of pending)if(ctx.currentTime-args[3]<.35)event(...args)
      pending.length=0
    },error=>{
      pending.length=0
      console.warn('Could not decode the infected voice bank.',error)
    })
  }
  const ready=offline?Promise.all([ensureVoices(),ensureStrikes(),ensureSteps()]):Promise.resolve()
  const live=new Set(),orders={},nextPant=new WeakMap()
  // Shuffle actual takes, with no immediate repeats across bag boundaries.
  function pick(group,order=group){
    const clips=steps[group]??cues[group]??strikes[group],bag=orders[order]??={queue:[],last:-1}
    if(!bag.queue.length){
      for(let i=0;i<clips.length;i++){
        const j=Math.floor(random()*(i+1))
        bag.queue[i]=bag.queue[j];bag.queue[j]=i
      }
      if(bag.queue.at(-1)===bag.last){
        bag.queue[bag.queue.length-1]=bag.queue[0];bag.queue[0]=bag.last
      }
    }
    return clips[bag.last=bag.queue.pop()]
  }

  // Shared sparse impulse responses. A howl gets a longer, darker return
  // from the valley walls. No feedback, so tails decay after a voice ends.
  function reflections(cut,taps,output){
    const filter=ctx.createBiquadFilter()
    filter.type='lowpass';filter.frequency.value=min(cut,maxCut)
    for(const [delay,level] of taps){
      const tap=ctx.createDelay(delay+.01),gain=ctx.createGain()
      tap.delayTime.value=delay;gain.gain.value=level
      filter.connect(tap);tap.connect(gain);gain.connect(output)
    }
    return filter
  }
  const early=output=>reflections(2850,[[.033,.105],[.071,.075],[.117,.049],[.181,.032]],output)
  const civilian=early(bus)
  let crowd
  function variantBus(){
    // Several close cries can hit one ear at once. Sum dry voices and
    // returns before the soft knee, leaving quiet and distant calls linear.
    let output=bus
    if(ctx.createWaveShaper){
      const ceiling=ctx.createWaveShaper(),curve=new Float32Array(4097)
      for(let i=0;i<curve.length;i++){
        const x=(i-2048)/512
        curve[i]=abs(x)<.5?x:Math.sign(x)*(.5+.37*tanh((abs(x)-.5)/.37))
      }
      output=ctx.createGain();output.gain.value=.25
      ceiling.curve=curve;output.connect(ceiling);ceiling.connect(bus)
    }
    return {output,early:early(output)}
  }
  // Guard impacts can use the same body recordings without decoding a
  // second copy of the vehicle bank or borrowing a positional voice.
  function takeStrike(type){
    if(!metal){ensureStrikes();return null}
    const [offset,duration]=pick(type)
    return {buf:metal,offset,duration}
  }
  const breaths=[]
  function breath(take){
    if(!breaths[take]){
      const pcm=renderInfectedSample('stalkerHiss',24000,take)
      const air=ctx.createBuffer(1,pcm.length,24000)
      air.getChannelData(0).set(pcm)
      breaths[take]=air
    }
    return breaths[take]
  }
  function fade(v){
    live.delete(v)
    const t=ctx.currentTime
    v.gain.setTargetAtTime(0,t,.013)
    v.src.stop(t+.065)
    if(v.layers)for(const src of v.layers)src.stop(t+.065)
  }
  function position(v,s,instant=false){
    const {actor:a}=v,t=ctx.currentTime
    if(!instant&&t>=v.posAt&&t-v.posAt<1/45)return
    v.posAt=t
    const dx=a.x-s.x,dz=a.z-s.z
    const d=hypot(dx,dz,a.y+1.37-s.y),r=max(1,hypot(dx,dz))
    const right=(dx*cos(s.yaw)-dz*sin(s.yaw))/r
    const rear=max(0,(dx*sin(s.yaw)+dz*cos(s.yaw))/r)
    if(t>=v.check){
      v.check=t+.14
      v.blocked=muffled(s,a,d)
    }
    const cut=v.blocked?1050:min(v.cut,14800/(1+.068*d+.93*rear))
    const far=v.call?d*min(1,54/v.call.range):d
    const fall=1/(1+.171*far+.003*far*far)
    // Keep a brief, muffled vocal in the cabin as the vehicle passes.
    // Beyond the initial hit the cry recedes with the body normally.
    const carry=v.hitUntil?max(0,min(.71,(v.hitUntil-t)*1.23)):0
    const gain=v.level*max(carry,fall)*(v.blocked?.39:1)*(1-.14*rear)
    if(instant){
      v.pan.value=.91*right;v.filter.value=min(cut,maxCut);v.gain.value=gain
    }else{
      v.pan.setTargetAtTime(.91*right,t,.03)
      v.filter.setTargetAtTime(min(cut,maxCut),t,.03)
      v.gain.setTargetAtTime(gain,t,.03)
    }
  }
  function start(type,s,actor,level,pitch,delay=0,localPan=0,carry=0){
    const hit=!!strikes[type],foot=!!steps[type],call=calls[type]
    const clip=!call&&winter?.take(type)
    const vocal=!hit&&!foot&&!clip&&type!=='pave'&&type!=='soil'&&type!=='contact'
    if(live.size>=22){
      let old=null,first=null
      for(const item of live){
        if(!first)first=item
        if(!item.vocal&&!item.hit){old=item;break}
      }
      if(!old&&!vocal&&!hit)return
      fade(old||first)
    }
    // A Howler's backing lunge must not advance the Brute's lead takes.
    const [offset,duration]=clip?[clip.at,clip.duration]:pick(call?.voice??type,type)
    const src=ctx.createBufferSource(),levelNode=ctx.createGain(),panner=ctx.createStereoPanner()
    const tone=ctx.createBiquadFilter()
    tone.type='lowpass';tone.Q.value=-2
    // The compressor can output dual mono. Collapse the call before
    // panning so a hard turn cannot sum two copies in the near ear.
    if(call){tone.channelCount=1;tone.channelCountMode='explicit'}
    src.buffer=clip?.buffer??(foot?footfalls:hit?metal:buffer);src.playbackRate.value=pitch
    const variant=actor?.role&&actor.role!=='standard'
    const group=call||variant?(crowd??=variantBus()):null
    tone.connect(levelNode);levelNode.connect(panner);panner.connect(group?.output??bus)
    if(vocal){
      if(type==='zombieHowl'){
        group.valley??=reflections(3100,[[.043,.091],[.078,-.046],[.131,.071],[.196,.052]],group.output)
        group.ridge??=reflections(1450,[[.263,.058],[.347,-.036],[.427,.04],[.554,.025],[.692,.017]],group.output)
        panner.connect(group.valley)
        panner.connect(group.ridge)
      }else if(type==='stalkerHiss'){
        group.close??=reflections(3800,[[.013,.046],[.027,.023]],group.output)
        panner.connect(group.close)
      }else panner.connect(group?.early??civilian)
    }
    const deep=vocal&&(type==='bruteRoar'||actor?.role==='brute')
    const v={src,vocal,hit,actor,level,call,cut:deep?3860:14800,gain:levelNode.gain,pan:panner.pan,filter:tone.frequency,check:0,posAt:-1,
      hitUntil:carry&&ctx.currentTime+carry}
    if(actor)position(v,s,true)
    else{v.pan.value=localPan;v.filter.value=min(12800,maxCut);v.gain.value=level}
    const nodes=[src,tone,levelNode,panner]
    let playing=1
    function ended(){
      if(--playing)return
      live.delete(v)
      for(const node of nodes)node.disconnect()
    }
    src.onended=ended
    if(call){
      // Every layer follows this actor through the same occlusion filter,
      // distance automation, panner and voice-stealing envelope.
      const at=ctx.currentTime+delay,span=min(call.seconds,duration/pitch)
      v.layers=[]
      function eq(kind,hz,q=-3,gain=0){
        const filter=ctx.createBiquadFilter()
        filter.type=kind;filter.frequency.value=min(maxCut,hz);filter.Q.value=q
        if(gain)filter.gain.value=gain
        return filter
      }
      function route(source,when,len,level,release,...effects){
        const amp=ctx.createGain()
        amp.gain.setValueAtTime(0,when)
        amp.gain.linearRampToValueAtTime(level,when+.009)
        amp.gain.setValueAtTime(level,when+len-min(release,len*.6))
        amp.gain.linearRampToValueAtTime(0,when+len)
        let prev=source
        for(const effect of effects){prev.connect(effect);prev=effect}
        prev.connect(amp);amp.connect(tone)
        nodes.push(...effects,amp)
      }
      function layer(kind,rate,level,lag,len,release,...effects){
        const extra=ctx.createBufferSource()
        const [offset,duration]=pick(kind)
        extra.buffer=steps[kind]?footfalls:strikes[kind]?metal:buffer
        extra.playbackRate.value=rate
        const life=min(len,duration/rate)
        route(extra,at+lag,life,level,release,...effects)
        v.layers.push(extra)
        extra.start(at+lag,offset,life*rate)
      }
      const lead=[]
      if(type==='zombieHowl'){
        // A second throat breaks through on the attack. Let the lead
        // alone carry the falling inflection and the long valley return.
        const squeeze=ctx.createDynamicsCompressor()
        squeeze.threshold.value=-26;squeeze.knee.value=14;squeeze.ratio.value=2.3
        squeeze.attack.value=.004;squeeze.release.value=.095
        layer('lunge',1.32+.08*random(),.16,.028,span,.24,eq('bandpass',2120,1.18),squeeze)
      }else if(type==='bruteRoar'){
        lead.push(eq('peaking',152,.94,3.8))
        if(ctx.createWaveShaper){
          const warm=ctx.createWaveShaper()
          warm.curve=Float32Array.from({length:513},(_,i)=>{
            const x=i/256-1
            return x*(1-.16*x*x)
          })
          lead.push(warm)
        }
        layer('growl',pitch-.06,.21,.039,span-.039,.42,eq('lowpass',480))
        layer(metal?'bump':'soil',.73+.06*random(),.36,.017,.39,.18,eq('lowpass',370))
      }else if(type==='stalkerHiss'){
        lead.push(eq('highpass',650))
        const air=ctx.createBufferSource()
        air.buffer=breath(orders[type].last)
        route(air,at,call.seconds,.24,.23)
        v.layers.push(air)
        air.start(at)
      }else{
        const ground=surface(s,actor)
        layer('contact',.83+.1*random(),.21,0,.24,.11,eq('lowpass',960))
        layer(footfalls?ground:'soil',.89+.13*random(),.35,.083+.043*random(),.39,.094)
      }
      for(const extra of v.layers){playing++;extra.onended=ended;nodes.push(extra)}
      route(src,at,span,call.dry,call.release,...lead)
      src.start(at,offset,span*pitch)
    }else{
      src.connect(tone)
      if(deep){
        // Let the actual glottal rhythm excite the lower chest cavity.
        const chest=ctx.createBiquadFilter(),mix=ctx.createGain()
        chest.type='bandpass';chest.frequency.value=112;chest.Q.value=1.83
        mix.gain.value=.44;src.connect(chest);chest.connect(mix);mix.connect(tone)
        nodes.push(chest,mix)
      }
      src.start(ctx.currentTime+delay,offset,duration)
    }
    live.add(v)
  }
  let lastStrike=-1
  function vehicleStrike(s,collision,killed){
    if(!metal){ensureStrikes();return}
    const {speed,lateral,longitudinal,reverse}=collision
    const head=s.yaw-(s.vehicle?.yaw??s.yaw)
    const side=(lateral+.26)*cos(head)-(longitudinal-.52)*sin(head)
    const pan=min(.78,max(-.78,side*.53))
    const force=min(1,speed/16)
    const pitch=(s.vehicle?.kind==='pickup'?.89:s.vehicle?.kind==='wagon'?1.058:.98)*(.95+random()*.1)
    // Preserve distinct hits through crowds without stacking full-volume
    // transients. Panel and suspension noise travel with the driver.
    const gain=(ctx.currentTime-lastStrike<.105?.62:1)*(reverse?.87:1)
    lastStrike=ctx.currentTime
    start('ram',s,null,gain*(.51+.31*force),pitch,0,pan)
    if(!killed)return
    const delay=min(.36,max(.102,2.16/speed))
    start('crack',s,null,gain*(.5+.17*force),.87+random()*.13,.028,pan*.88)
    start('bump',s,null,gain*(.32+.13*force)*(1-.36*abs(lateral)),pitch,delay,pan*.66)
  }
  // Each gait has its own heel, toe and shoe noise. Keep the original
  // performance close to its recorded speed, even during a sprint.
  function dryStep(s,a,gain,pan,speed,landing=false,delay=0,pitch=1){
    const kind=surface(s,a)
    if(kind!=='soil'){
      if(footfalls){
        const running=landing||speed>.55
        const group=kind+(running?'Run':'')
        const volume=gain*(running?.88:1)*(.94+.12*random())
        const rate=pitch*(.98+.04*random())*(landing?.93:1)
        start(group,s,a,volume,rate,delay,pan)
        if(landing)start(group,s,a,volume*.59,rate*1.02,delay+.037,-pan)
        return true
      }
      ensureSteps()
    }
    if(!buffer){ensureVoices();return false}
    start(kind==='soil'?'soil':'pave',s,a,gain,pitch*(a?.82+.195*speed:.92+.08*speed+random()*.09),delay,pan)
    return true
  }
  function snowStep(s,gain,pan,landing=false,a=null,speed=s.sprint||0){
    if(!winter?.loaded)return false
    const {x,z}=a??s,cold=snowCover(x,z)
    if(cold<.18||!s.land)return false
    const feet=a?a.y:s.y-1.68+.53*(s.crouch??0)
    if(deckUnder(s.land,x,z,feet)||feet>s.land.height(x,z)+.68)return false
    const road=asphalt(x,z),packed=road>.25||trailDistance(x,z)<2.34
    const take=landing?'land':packed?'packed':speed>.58?'stride':'powder'
    const crouch=a?0:(s.crouch??0)
    const heavy=a?.role==='brute'
    const rate=(.89+.12*random()+.09*speed-.08*crouch)*(a?.94:1)*(heavy?.78:1)
    const mix=min(1,(cold-.18)*1.74)
    const hard=road*.37*mix
    start(take,s,a,gain*mix*(1-.47*hard),rate,0,pan)
    // Keep the pavement under the crust. The heel sinks first, then the
    // toe shears a little loose snow as the other foot takes the load.
    if(hard>.02||mix<1)dryStep(s,a,gain*(1-mix+hard),pan,speed,false,.014,heavy?.75:.96)
    if(!a&&(landing||random()<.59)){
      const lift=(landing?.149:.215-.074*speed+.048*crouch)+.035*random()
      start('scuff',s,null,gain*mix*(landing?.37:packed?.145:.224),rate*(.74+random()*.21),lift,pan*.87)
    }
    return true
  }
  function playerStep(s,gain,pan,landing=false){
    if(snowStep(s,gain,pan,landing))return true
    return dryStep(s,null,gain*.97,pan,s.sprint||0,landing)
  }
  function event(name,s,hit){
    if(!buffer){
      ensureVoices()
      if(hit?.collision)ensureStrikes()
      if(pending.length<6)pending.push([name,s,hit,ctx.currentTime])
      return
    }
    if(name==='horde'){
      // Centre each cry on an actual member of the incoming group, so a
      // player who turns around can locate the direction of the rush.
      let n=0
      for(const a of s.infected?.actors||[]){
        if(!a.alive||a.wave!==hit.wave||hypot(a.x-s.x,a.z-s.z)>75)continue
        const rate=a.role==='brute'?.68+.08*random():a.role==='howler'?1.18+.1*random():.87+.22*random()
        if(a.role==='stalker')start('pant',s,a,.35,rate,.67*n)
        else start('howl',s,a,.92,rate,.67*n)
        if(++n===2)break
      }
      return
    }
    const a=hit?.actor
    if(!a)return
    const d=hypot(a.x-s.x,a.z-s.z)
    const call=calls[name]
    if(call){
      if(d>call.range)return
      for(const v of live)if(v.actor===a&&v.vocal)fade(v)
      start(name,s,a,1,call.pitch+call.vary*random(),d/343)
      return
    }
    if(d>54)return
    const brute=a.role==='brute',stalker=a.role==='stalker'
    const pitch=[.94,.878,1.13,1.006,.91,.97][a.variant]||1
    const rate=brute?.68+.08*random():a.role==='howler'?1.18+.1*random():pitch*(.97+.063*random())
    if(name==='zombieFall'){
      if(d>24||live.size>18)return
      // First knees or hips, then the torso. Let clothing and the surface
      // soften the second, heavier impact without cutting off the voice.
      const gain=hit.body?.49:.27
      const snow=snowStep(s,gain*.94,0,hit.body,a,.54)
      if(!snow)dryStep(s,a,gain*.63,0,.8,false,.012,.74+.068*random())
      start('contact',s,a,gain*(snow?.48:.74),hit.body?.67+.07*random():.83+.08*random(),d/343)
      return
    }
    if(name==='zombieStep'){
      if(d>16||live.size>18)return
      const speed=min(1,(hit.amount??a.speed??0)/3)
      const prowl=stalker&&(a.stalking||a.crouched>0)
      const level=(.13+.238*speed)*(brute?1.45:prowl?.45:1)
      const stepPitch=brute?.78:a.role==='howler'?1:rate
      if(!snowStep(s,level,0,false,a,speed))dryStep(s,a,level,0,speed,false,0,stepPitch)
      const t=ctx.currentTime
      if(d<9&&speed>.46&&t>(nextPant.get(a)??0)&&!a.attack){
        nextPant.set(a,t+1.2+random()*.97)
        if(live.size<13){
          let busy=false
          for(const item of live)if(item.actor===a&&item.vocal){busy=true;break}
          if(!busy)start('pant',s,a,stalker?.16:.36,rate)
        }
      }
      return
    }
    if(name==='zombieAttack'){
      // The voice starts on wind-up and the impact occurs only on contact.
      start('contact',s,a,.91,(brute?.78:1)*(.94+.105*random()))
      return
    }
    const take={
      zombieLunge:['lunge',.86],zombieHurt:['hurt',.69],
      zombieDeath:['death',.78],zombieGrowl:['growl',.74]
    }[name]
    if(!take)return
    for(const v of live)if(v.actor===a&&v.vocal){
      if(name==='zombieGrowl'||v.call&&name==='zombieLunge')return
      // Heavy hits can also send a generic hurt on the same tick.
      if(name==='zombieHurt'&&v.call===calls.zombieStagger)return
      fade(v)
    }
    if(hit.collision){
      const lethal=name==='zombieDeath'
      vehicleStrike(s,hit.collision,lethal)
      start(take[0],s,a,lethal?1.04:.79,rate,.038,0,lethal?.94:.45)
      return
    }
    const whisper=stalker&&(name==='zombieGrowl'||name==='zombieLunge')
    start(whisper?'pant':take[0],s,a,whisper?(name==='zombieLunge'?.43:.29):take[1],rate,min(.1,d/343))
  }
  function update(s){
    // Defer decoding ground voice/impact banks out of the helicopter cabin.
    if(s.phase!=='cabin'){
      if(!stepTask)ensureSteps()
      if(!voiceTask)ensureVoices()
      if(!strikeTask&&(s.vehicle||s.phase==='ground'))ensureStrikes()
    }
    if(s.time<lastTime||s.phase==='cabin'&&lastTime>0){
      for(const v of live)fade(v)
      lastStrike=-1
      pending.length=0
    }
    lastTime=s.time
    for(const v of live)if(v.actor&&v.vocal)position(v,s)
  }
  return {event,update,ready,playerStep,snowStep,takeStrike}
}
