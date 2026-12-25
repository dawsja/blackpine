import assert from 'node:assert/strict'
import test from 'node:test'
import {scapeClips,renderScape,groundKind,createScape} from '../src/wild/scape-audio.js'
import {weatherAt} from '../src/wild/weather.js'

test('Every rendered clip is finite, audible, unclipped and ends in silence',()=>{
  for(const [name,{count,seconds}] of Object.entries(scapeClips))for(let i=0;i<count;i++){
    const pcm=renderScape(name,i,16000)
    assert.ok(Math.abs(pcm.length/16000-seconds)<.01,name)
    let peak=0,sum=0
    for(const v of pcm){assert.ok(Number.isFinite(v),name);peak=Math.max(peak,Math.abs(v));sum+=v*v}
    assert.ok(peak>.5&&peak<=.87,name+' peak '+peak)
    assert.ok(Math.sqrt(sum/pcm.length)>.003,name+' level')
    assert.ok(Math.abs(pcm.at(-1))<.01,name+' tail')
    assert.deepEqual(renderScape(name,i,16000).slice(0,400),pcm.slice(0,400))
  }
})

test('Boots sound like the deck, the beach or neither',()=>{
  const deck={x:0,z:0,halfX:3,halfZ:3,y:4,h:.1,deck:true,surface:'wood'}
  const at=(x,z,y,h,surface='wood')=>groundKind({x,z,y:y+1.68,land:{height:()=>h,decks:{near:()=>[{...deck,surface}]}}})
  assert.equal(at(0,0,4.1,0),'plank')
  assert.equal(at(0,0,4.1,0,'concrete'),'pave')
  assert.equal(at(0,0,1.2,1.2),'sand','Under the pier it is still sand')
  assert.equal(at(9,9,12,12),null)
})

test('Lightning only comes with heavy rain, is repeatable, and fades',()=>{
  let strikes=0,seen=-1
  for(let t=0;t<4000;t+=.05){
    const w=weatherAt(t,91),again=t%7<.05?weatherAt(t,91):w
    assert.equal(w.flash,again.flash)
    assert.ok(w.flash>=0&&w.flash<=1.8)
    if(w.flash>.01){
      assert.ok(w.rain>.45,'Flash without a storm')
      if(w.strike!==seen){seen=w.strike;strikes++}
      assert.ok(w.strikeRange>=260&&w.strikeRange<=2560)
    }
  }
  assert.ok(strikes>3&&strikes<120,strikes+' strikes')
})

test('Breath, heartbeat, birds, crickets and thunder follow the run',()=>{
  const played=[],param=()=>({value:0,setTargetAtTime(v){this.value=v}})
  const node=()=>({connect(){},gain:param(),pan:param(),frequency:param()})
  const ctx={currentTime:0,sampleRate:48000,
    createGain:node,createStereoPanner:node,createBiquadFilter:node,
    createBuffer:(c,n)=>({length:n,getChannelData:()=>new Float32Array(n)}),
    createBufferSource:()=>({playbackRate:param(),connect(){},start(when){played.push({at:when,length:this.buffer.length,loop:this.loop})}})}
  const realTimeout=globalThis.setTimeout
  globalThis.setTimeout=()=>0
  try{
    const scape=createScape(ctx,node())
    const s={phase:'ground',health:100,sprint:0,move:0,altitude:0,weather:{rain:0,wind:.2,day:1,night:0,strike:-1}}
    const run=(seconds,change)=>{
      Object.assign(s,change);const from=played.length
      for(let i=0;i<seconds*30;i++){ctx.currentTime+=1/30;scape.update(s,1/30,false,400)}
      return played.slice(from)
    }
    const len=name=>Math.floor(scapeClips[name].seconds*32000),has=(list,name)=>list.some(p=>p.length===len(name))
    const rest=run(30,{})
    assert.ok(rest.length>1,'Birds by day');assert.ok(!has(rest,'inhale')&&!has(rest,'heart'))
    assert.ok(has(run(14,{sprint:1,move:1}),'inhale'),'Out of breath')
    run(40,{sprint:0,move:0});assert.ok(!has(run(5,{}),'inhale'),'Recovered')
    assert.ok(has(run(6,{health:12}),'heart'),'Badly hurt')
    scape.shot()
    assert.equal(run(9,{health:100,sprint:0}).filter(p=>!p.loop&&p.length!==len('inhale')&&p.length!==len('exhale')&&p.length!==len('heart')).length,0,'Wildlife goes quiet after a shot')
    const night=run(60,{weather:{rain:0,wind:.1,day:0,night:1,strike:-1}})
    assert.equal(night.filter(p=>p.loop).length,2);assert.ok(has(night,'owl'))
    const storm=run(1,{weather:{rain:.9,wind:.8,day:0,night:1,strike:7,strikeAge:0,strikeRange:1029}}).find(p=>p.length===len('thunder'))
    assert.ok(storm&&Math.abs(storm.at-ctx.currentTime+1-3)<.1,'Three seconds per kilometre')
  }finally{globalThis.setTimeout=realTimeout}
})
