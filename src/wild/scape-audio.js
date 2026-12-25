// The space around the player: reflections from rooms and hills, what is
// underfoot, the body's own sounds, wildlife and thunder. Everything here is
// rendered from noise and oscillators, one clip at a time, on first need.
import {deckUnder} from './footing.js'
import {snowCover} from './winter.js'

const {sin,exp,min,max,abs,floor,PI,random,tanh}=Math
const tau=2*PI,clamp=x=>max(0,min(1,x))
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
export const scapeRate=32000
const SIN_N=4096,SIN_MASK=SIN_N-1,SIN_K=SIN_N/tau
const SIN=new Float32Array(SIN_N+1)
for(let i=0;i<=SIN_N;i++)SIN[i]=sin(i*tau/SIN_N)
function fsin(x){
  const p=x*SIN_K,i=floor(p),idx=i&SIN_MASK
  return SIN[idx]+(SIN[idx+1]-SIN[idx])*(p-i)
}

function noise(seed){
  let n=seed>>>0
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/2147483648)-1
}
// Renders into a buffer of `seconds`. `band` is noise between two corners with
// a soft attack and an exponential tail, `ring` a decaying partial.
function studio(seconds,seed,rate){
  const data=new Float32Array(floor(seconds*rate)),rnd=noise(seed)
  const pole=hz=>1-exp(-tau*hz/rate)
  function band(at,len,lo,hi,gain,attack=.002,fall=5){
    const p=floor(at*rate),n=min(data.length-p,floor(len*rate)),up=pole(hi),down=pole(lo)
    let a=0,a2=0,b=0,env=gain
    const fade=exp(-fall/(rate*len)),ramp=max(1,attack*rate)
    for(let i=0;i<n;i++){
      a+=up*(rnd()-a);a2+=up*(a-a2);b+=down*(a2-b)
      data[p+i]+=(a2-b)*env*min(1,i/ramp);env*=fade
    }
  }
  function ring(at,len,hz,gain,attack=.0015,end=hz,fall=5.5){
    const p=floor(at*rate),n=min(data.length-p,floor(len*rate)),ramp=max(1,attack*rate)
    const invN=1/n,invRamp=1/ramp,invRate=tau/rate,stepFade=exp(-fall*invN)
    let phase=0,env=gain
    for(let i=0;i<n;i++){
      const u=i*invN
      phase+=(hz+(end-hz)*u)*invRate
      data[p+i]+=fsin(phase)*env*(i<ramp?i*invRamp:1)
      env*=stepFade
    }
  }
  // A whistle follows a pitch curve and an open/close envelope.
  function whistle(at,len,pitch,gain,{shape=u=>sin(PI*u)**.6,harm=.06,rough=0}={}){
    const p=floor(at*rate),n=min(data.length-p,floor(len*rate)),invN=1/n,invSr=1/rate
    let phase=0
    for(let i=0;i<n;i++){
      const u=i*invN
      phase+=tau*pitch(u,i*invSr)*invSr
      let v=fsin(phase)+harm*fsin(2*phase)+harm*.4*fsin(3*phase)
      if(rough)v=v*(1-rough)+rough*tanh(3*v)*(.7+.3*rnd())
      data[p+i]+=v*gain*shape(u)
    }
  }
  function finish(level=.86){
    let top=0
    for(let i=0;i<data.length;i++)top=max(top,abs(data[i]))
    const k=top>1e-6?level/top:0,tail=min(data.length,floor(.012*rate))
    for(let i=0;i<data.length;i++)data[i]*=k
    for(let i=0;i<tail;i++)data[data.length-1-i]*=i/tail
    return data
  }
  return {data,rnd,band,ring,whistle,finish}
}

// Finished clips by name, take and rate, filled while the valley loads.
const rendered=new Map()
const r01=rnd=>.5+.5*rnd()
const clips={
  // Grains shear and settle under the boot, a dull press with a long hiss.
  sand:[4,.44,(s,i)=>{
    s.band(0,.13,48,300,1.5,.009,5);s.band(.004,.2,700,3400,.5,.02,4.2)
    for(let j=0;j<46;j++)s.band(.008+.23*r01(s.rnd)**1.4,.012+.018*r01(s.rnd),1500+900*s.rnd(),5200+1900*s.rnd(),.3*r01(s.rnd),.001,5)
    s.band(.13+.012*i,.2,520,2600,.26,.03,4)
  }],
  heart:[1,.52,s=>{
    s.ring(0,.19,62,1,.012,41,4.4);s.band(0,.13,28,130,.9,.012,5)
    s.ring(.235,.15,74,.62,.009,50,4.8);s.band(.235,.1,32,150,.5,.009,5)
  }],
  inhale:[2,.92,(s,i)=>{
    const n=s.data.length
    let a=0,b=0,c=0
    for(let k=0;k<n;k++){
      const u=k/n,x=s.rnd(),env=sin(PI*u**.8)**1.7
      const f=.12+.07*u+.02*i
      a+=f*(x-a);b+=.034*(a-b);c+=.3*(a-b-c)
      s.data[k]+=c*env
    }
  }],
  exhale:[2,1.05,(s,i)=>{
    const n=s.data.length
    let a=0,b=0,c=0
    for(let k=0;k<n;k++){
      const u=k/n,x=s.rnd(),env=smooth(0,.12,u)*(1-u)**1.5
      const f=.105-.05*u+.012*i
      a+=f*(x-a);b+=.02*(a-b);c+=.26*(a-b-c)
      s.data[k]+=c*env
    }
  }],
  // Crack, then the channel's far ends arrive as long rolling peals.
  thunder:[3,7.2,(s,i)=>{
    const close=i===0
    if(close){s.band(.0,.4,200,6200,1.5,.002,7);for(let j=0;j<9;j++)s.band(.02+.05*j+.02*s.rnd(),.13,300,4200,.8*(1-j/11),.002,6)}
    s.band(close?.05:.0,2.6,26,close?420:190,close?3.4:2.5,close?.02:.22,4.2)
    for(let j=0;j<11;j++){
      const at=.25+.47*j+.24*s.rnd()
      s.band(max(0,at),1.5+.6*s.rnd(),22,max(80,(close?330:210)*(1-j/16)),(2.3+s.rnd())*(1-j/13),.1+.09*r01(s.rnd),4.4)
    }
  }],
  // Two clear notes, the second lower: a chickadee in the pines.
  pinebird:[2,1.35,(s,i)=>{
    const f=3650+190*i
    s.whistle(.02,.42,u=>f*(1.012-.012*u),.8);s.whistle(.52,.24,()=>f*.862,.62);s.whistle(.8,.34,u=>f*(.862-.006*u),.7)
  }],
  // Short varied phrases, each a quick slide.
  warbler:[3,1.7,(s,i)=>{
    let t=.02
    while(t<1.45){
      const f=2500+1500*r01(s.rnd),g=f*(1+.3*s.rnd()),len=.05+.09*r01(s.rnd),wob=60+90*r01(s.rnd)
      s.whistle(t,len,(u,at)=>f+(g-f)*u+wob*sin(at*tau*38),.5+.3*r01(s.rnd),{harm:.1})
      t+=len+.025+.07*r01(s.rnd)*(1+i*.4)
    }
  }],
  crow:[2,1.5,(s,i)=>{
    for(let j=0;j<3-i;j++)s.whistle(.03+j*.45,.27,(u,t)=>(590-40*i)*(.86+.24*sin(PI*min(1,u*1.3)))+34*sin(t*tau*71),.8-.14*j,{harm:.75,rough:.72,shape:u=>smooth(0,.09,u)*(1-smooth(.7,1,u))})
  }],
  woodpecker:[1,1.1,s=>{
    for(let j=0,t=.01;j<17;j++){s.ring(t,.045,920+30*s.rnd(),.7*(1-j*.035),.0008,880);s.band(t,.018,500,3200,.5*(1-j*.035),.0008);t+=.052-.0009*j}
  }],
  gull:[3,1.7,(s,i)=>{
    const n=i===2?5:2,len=i===2?.18:.52
    for(let j=0;j<n;j++)s.whistle(.02+j*(len+.09),len,u=>(1020+90*i)*(1+.42*sin(PI*u**.55)-.26*u),.75-.08*j,{harm:.5,rough:.26,shape:u=>smooth(0,.12,u)*(1-smooth(.62,1,u))})
  }],
  owl:[2,3.1,(s,i)=>{
    const f=342-26*i
    for(const [t,l] of i?[[.05,.42],[.75,.2],[1.05,.95]]:[[.05,.18],[.4,.18],[.8,.36],[1.6,.22],[1.95,.72]])
      s.whistle(t,l,u=>f*(1+.05*sin(PI*u)-.05*u*u),.7,{harm:.12,shape:u=>smooth(0,.22,u)*(1-smooth(.6,1,u))})
  }],
  // Several insects at slightly different rates, cyclic over the loop.
  crickets:[1,6,s=>{
    const rate=s.rate,n=s.data.length
    const singers=[[4310,17,.5,0],[4520,14,.36,.31],[3960,11,.3,.57],[4790,19,.2,.74]]
    for(const [hz,pulses,gain,shift] of singers){
      const w=tau*floor(hz*6)/6/rate
      for(let k=0;k<n;k++){
        const u=(k/n+shift)%1,chirp=(u*pulses)%1
        if(chirp>.42)continue
        const trill=fsin(PI*((chirp/.42*4)%1))**2
        s.data[k]+=fsin(w*k)*gain*trill*fsin(PI*chirp/.42)**.5*(.75+.25*fsin(tau*u*2+shift*9))
      }
    }
  }],
  // Close walls: a few early returns, then a short soft tail.
  room:[2,.62,(s,i)=>{
    for(const [t,g] of [[.0043,.62],[.0079,-.5],[.0121,.41],[.0173,-.33],[.0237,.27]])s.data[floor((t+.0011*i)*s.rate)]+=g
    s.band(.006,.56,190,3900,.5,.004,6.6)
  }],
  // Trees scatter the first of it. The slopes across the valley answer later.
  valley:[2,3.1,(s,i)=>{
    s.band(.03,.7,150,2700,.34,.05,5.2)
    for(const [t,l,g,hi] of [[.21,.7,.42,1700],[.47,.9,.4,1250],[.83,1.2,.3,880],[1.36,1.5,.2,620]])s.band(t+.031*i*(1+t),l,110,hi,g,.13,4.8)
  }]
}
export const scapeClips=Object.fromEntries(Object.entries(clips).map(([k,[count,seconds]])=>[k,{count,seconds}]))
export function renderScape(name,take=0,rate=scapeRate){
  const kept=rendered.get(name+take+'@'+rate)
  if(kept)return kept
  const [,seconds,draw]=clips[name]
  let seed=2166136261
  for(const ch of name+take)seed=Math.imul(seed^ch.charCodeAt(0),16777619)
  const s=studio(seconds,seed,rate);s.rate=rate
  draw(s,take)
  return s.finish(name==='room'||name==='valley'?.7:.86)
}

export const keepScape=clips=>{for(const [key,pcm] of clips)rendered.set(key,pcm)}
export function allScape(rate=48000){
  return Object.entries(clips).flatMap(([name,[count]])=>Array.from({length:count},(_,i)=>{
    const hz=name==='room'||name==='valley'?rate:scapeRate
    return [name+i+'@'+hz,renderScape(name,i,hz)]
  }))
}

export function groundKind(s){
  const o=deckUnder(s.land,s.x,s.z,s.y-1.68+.53*(s.crouch??0))
  if(o)return o.surface==='concrete'?'pave':'plank'
  const h=s.land.height(s.x,s.z)
  return h>0&&h<2.9&&!((s.land.roadOffset?.(s.x,s.z)??0)>0)?'sand':null
}

export function createScape(ctx,bus){
  const bank=new Map(),last={},queue=[]
  let building=false,crickets=null,nextBeat=0,nextBreath=0,inhale=false,effort=0,nextBird=0,nextOwl=0,hush=0,strikeSeen=-1,indoor=0,sendRoom=null,sendOpen=null
  // One-shots go here. Loops and wind keep their direct path.
  const input=ctx.createGain()
  input.connect(bus)
  function make(key){
    if(bank.has(key))return bank.get(key)
    const [name,take]=key.split(':'),pcm=renderScape(name,+take)
    const buf=ctx.createBuffer(1,pcm.length,scapeRate)
    buf.getChannelData(0).set(pcm);bank.set(key,buf)
    return buf
  }
  function space(name,gain){
    if(!ctx.createConvolver)return null
    const l=renderScape(name,0,ctx.sampleRate),r=renderScape(name,1,ctx.sampleRate)
    const buf=ctx.createBuffer(2,l.length,ctx.sampleRate)
    buf.getChannelData(0).set(l);buf.getChannelData(1).set(r)
    const send=ctx.createGain(),conv=ctx.createConvolver()
    send.gain.value=0;conv.buffer=buf
    input.connect(send);send.connect(conv);conv.connect(bus)
    return {param:send.gain,gain}
  }
  // Render ahead in idle moments so no footstep ever waits for its sound.
  function warm(){
    if(building)return
    building=true
    queue.push(()=>{sendRoom=space('room',.5)},()=>{sendOpen=space('valley',.17)})
    for(const name of ['sand','heart','inhale','exhale','pinebird','warbler','crow','woodpecker','gull','crickets','owl','thunder'])
      for(let i=0;i<clips[name][0];i++)queue.push(()=>make(name+':'+i))
    const next=()=>{const job=queue.shift();if(!job)return;job();setTimeout(next,70)}
    setTimeout(next,400)
  }
  function pick(name){
    const n=clips[name][0]
    let i=floor(random()*n)
    if(n>1&&i===last[name])i=(i+1)%n
    last[name]=i
    return name+':'+i
  }
  function play(name,gain,{pan=0,rate=1,delay=0,cut=0,dest=input,loop=false}={}){
    if(gain<.002&&!loop)return null
    const source=ctx.createBufferSource(),level=ctx.createGain()
    source.buffer=make(pick(name));source.playbackRate.value=rate;source.loop=loop
    level.gain.value=gain
    let node=source
    if(cut){
      const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=cut
      node.connect(f);node=f
    }
    node.connect(level)
    if(pan){
      const p=ctx.createStereoPanner();p.pan.value=max(-1,min(1,pan))
      level.connect(p);p.connect(dest)
    }else level.connect(dest)
    source.start(ctx.currentTime+delay)
    return {source,gain:level.gain}
  }
  const paramLast=new WeakMap()
  const set=(param,value,t=.12)=>{
    const prev=paramLast.get(param)
    if(prev!==undefined&&abs(value-prev)<=1e-4)return
    paramLast.set(param,value)
    param.setTargetAtTime(value,ctx.currentTime,t)
  }

  // True when this surface has steps of its own.
  function step(s,strength,pan){
    if(groundKind(s)!=='sand')return false
    play('sand',strength*.78,{pan,rate:(.94+.1*(s.sprint||0))*(.94+.12*random())})
    return true
  }
  function shot(){hush=ctx.currentTime+11+7*random()}
  function update(s,dt,room,shore){
    const now=ctx.currentTime,ground=s.phase==='ground',w=s.weather??{}
    if(s.phase==='cabin')return
    warm()
    indoor+=((room?1:0)-indoor)*(1-exp(-dt*7))
    const dry=1-clamp(s.submersion??0)
    if(sendRoom)set(sendRoom.param,sendRoom.gain*indoor*dry)
    const snow=snowCover(s.x,s.z)
    if(sendOpen)set(sendOpen.param,sendOpen.gain*(1-indoor)*(s.vehicle?.35:1)*dry*(ground?1:.3)*(1-.42*snow))
    const outside=(1-.78*indoor)*(s.vehicle?.3:1)

    // Exertion builds over seconds of sprinting and takes longer to settle.
    const work=ground&&!s.vehicle?max((s.sprint||0)*(s.move??0),(s.swimSprint||0)*.9):0
    effort+=(work>effort?(work-effort)*(1-exp(-dt/6.5)):(work-effort)*(1-exp(-dt/8.5)))
    const hurt=ground?clamp((46-(s.health??100))/38):0
    const breath=max(smooth(.42,.95,effort)*.8,hurt*.62)*dry*((s.health??100)>0?1:0)
    if(breath>.03&&now>=nextBreath){
      inhale=!inhale
      const quick=.78+.5*max(effort,hurt)
      play(inhale?'inhale':'exhale',breath*(inhale?.1:.145),{rate:quick*(.95+.1*random()),dest:bus})
      nextBreath=now+(inhale?.74:1.02)/quick
    }
    if(hurt>.02&&(s.health??100)>0&&now>=nextBeat){
      play('heart',.05+.13*hurt,{rate:.95+.12*hurt,dest:bus})
      nextBeat=now+1.02-.42*hurt
    }

    if(!ground&&s.altitude>60)return
    const calm=clamp(1-(w.rain??0)*3.2)*(1-.4*(w.wind??0))*(1-.85*snow)
    const day=(w.day??1)*calm,night=(w.night??0)*calm
    if(day>.25&&now>=nextBird){
      if(nextBird&&now>hush){
        const coast=shore<70&&random()<.72,name=coast?'gull':['pinebird','warbler','warbler','pinebird','crow','woodpecker'][floor(random()*6)]
        const near=random()**1.6,pan=random()*1.8-.9,n=name==='pinebird'&&random()<.5?2:1
        for(let i=0;i<n;i++)play(name,(.012+.05*near)*day*outside*(name==='crow'?.8:1),{pan,delay:i*2.1,rate:.95+.1*random(),cut:1700+7200*near})
      }
      nextBird=now+(shore<70?3.4:2.1)+6.4*random()
    }
    const chorus=night*outside*.03*(now<hush?.12:1)*smooth(8,60,shore)*(1-snow)
    if(chorus>.0008&&!crickets){
      crickets=[-.62,.58].map((pan,i)=>play('crickets',0,{pan,rate:.985+.035*i,loop:true,dest:bus}))
    }
    if(crickets)for(const c of crickets)set(c.gain,chorus,now<hush?.2:1.4)
    if(night>.5&&now>=nextOwl){
      if(nextOwl&&now>hush)play('owl',(.03+.04*random())*outside,{pan:random()*1.6-.8,cut:1500})
      nextOwl=now+19+38*random()
    }
    // The flash comes first. Sound follows at 343 m/s.
    if(w.strike>=0&&w.strike!==strikeSeen){
      const first=strikeSeen===-1&&w.strikeAge>1
      strikeSeen=w.strike
      if(!first){
        const km=w.strikeRange/1000,close=clamp(1-km/2.4)
        const name='thunder:'+(close>.55?0:1+w.strike%2)
        const source=ctx.createBufferSource(),level=ctx.createGain(),f=ctx.createBiquadFilter()
        source.buffer=make(name);source.playbackRate.value=.9+.2*random()
        f.type='lowpass';f.frequency.value=(320+5200*close*close)*(1-.55*indoor)
        level.gain.value=(.24+.62*close)*(s.vehicle?.6:1)*(1-.35*indoor)
        source.connect(f);f.connect(level);level.connect(input)
        source.start(now+min(6.5,w.strikeRange/343)-min(1,w.strikeAge))
      }
    }
  }
  return {input,update,step,shot,get effort(){return effort}}
}
