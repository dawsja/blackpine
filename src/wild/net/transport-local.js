// Two stand-ins for the internet, with the interface that session.js describes.
import {peerId} from './code.js'

const id=()=>crypto.getRandomValues(new Uint32Array(2)).join('-')

// Tabs of one browser, over BroadcastChannel. For trying things out and for
// tests: ?net=local.
export function localTransport(){
  function connect(air,mine,theirs,gone){
    let open=true
    const post=(type,data)=>air.postMessage({type,from:mine,to:theirs,data})
    const shut=told=>{
      if(!open)return
      open=false;gone()
      if(!told)post('end')
    }
    const link={
      buffered:0,pending:0,
      send(bytes){if(open)post('data',bytes);return open},
      cast(bytes){if(open)post('data',bytes);return open},
      close(){shut()},
      end(){shut()},
      hear({type,data}){
        if(!open)return
        if(type==='data')link.onframe?.(data)
        else if(type==='end'){const say=link.onclose;shut(true);say?.()}
      }
    }
    return link
  }
  return {
    name:'local',
    listen(code,on){
      const air=new BroadcastChannel(peerId(code)),me=id(),links=new Map()
      let ready=false,over=false
      const close=()=>{if(over)return;over=true;clearTimeout(wait);for(const l of [...links.values()])l.close();air.close()}
      air.onmessage=({data:m})=>{
        if(over||!m||typeof m!=='object')return
        if(m.type==='claim'){if(ready)air.postMessage({type:'taken',to:m.from})}
        else if(m.type==='taken'&&m.to===me){if(!ready){close();on.error('taken')}}
        else if(m.type==='knock'&&ready&&!links.has(m.from)){
          const link=connect(air,me,m.from,()=>links.delete(m.from))
          links.set(m.from,link)
          air.postMessage({type:'enter',from:me,to:m.from})
          on.link(link)
        }else if(m.to===me)links.get(m.from)?.hear(m)
      }
      air.postMessage({type:'claim',from:me})
      const wait=setTimeout(()=>{ready=true;on.open()},120)
      return {close}
    },
    dial(code,on){
      const air=new BroadcastChannel(peerId(code)),me=id()
      let link=null,over=false
      const close=()=>{if(over)return;over=true;clearTimeout(wait);link?.close();air.close()}
      air.onmessage=({data:m})=>{
        if(over||!m||m.to!==me)return
        if(m.type==='enter'&&!link){
          clearTimeout(wait)
          link=connect(air,me,m.from,()=>{})
          on.online();on.link(link)
        }else link?.hear(m)
      }
      air.postMessage({type:'knock',from:me})
      const wait=setTimeout(()=>{close();on.error('missing')},5000)
      return {close}
    }
  }
}

// Everything inside one program, with weather. latency and jitter in ms, loss and
// reorder 0..1 for the lossy channel only, rate in bytes per second. All of it can
// be changed while running. A clock makes minutes pass in no time at all.
export function memoryNet({clock={now:()=>performance.now(),after:(ms,fn)=>{const t=setTimeout(fn,ms);return ()=>clearTimeout(t)}},
  latency=0,jitter=0,loss=0,reorder=0,rate=Infinity,random=Math.random}={}){
  const rooms=new Map(),down=new Set(),wires=new Set()
  const net={latency,jitter,loss,reorder,rate,sent:0,lost:0}
  const delay=()=>net.latency+net.jitter*random()
  function end(owner,other){
    let freeAt=0,lastAt=0,open=true
    const queued=()=>net.rate===Infinity?0:Math.max(0,freeAt-clock.now())/1000*net.rate
    const cutOff=()=>down.has(owner)||down.has(other)
    const link={
      far:null,owner,
      get buffered(){return queued()},
      get pending(){return queued()},
      send(bytes){return pass(bytes,true)},
      cast(bytes){return pass(bytes,false)},
      close(){
        if(!open)return
        open=false;wires.delete(link)
        const at=Math.max(lastAt,clock.now()+delay())
        if(!cutOff())clock.after(at-clock.now(),()=>link.far.shut())
      },
      end(){link.close()},
      shut(){
        if(!open)return
        open=false;wires.delete(link)
        link.onclose?.()
      },
      arrive(bytes){if(open)link.onframe?.(bytes)}
    }
    function pass(bytes,reliable){
      if(!open)return false
      net.sent++
      const now=clock.now(),copy=bytes.slice().buffer
      freeAt=Math.max(freeAt,now)+(net.rate===Infinity?0:bytes.length/net.rate*1000)
      let at=freeAt+delay()
      if(reliable)at=lastAt=Math.max(lastAt,at)
      else{
        if(random()<net.loss){net.lost++;return true}
        if(random()<net.reorder)at+=30+3*net.latency
      }
      // A pulled plug swallows everything, and nobody is told.
      clock.after(at-now,()=>{if(!cutOff())link.far.arrive(copy)})
      if(net.rate!==Infinity&&reliable)clock.after(freeAt-now,()=>{if(open&&queued()<65536)link.ondrain?.()})
      return true
    }
    wires.add(link)
    return link
  }
  net.unplug=who=>down.add(who)
  net.plug=who=>down.delete(who)
  // The connection breaks and both sides notice at once.
  net.snap=who=>{for(const w of [...wires])if(w.owner===who){const far=w.far;w.shut();far.shut()}}
  net.transport=who=>({
    name:'memory',
    listen(code,on){
      let over=false
      const room={who,on}
      clock.after(delay(),()=>{
        if(over)return
        if(down.has(who))return on.error('network')
        if(rooms.has(code))return on.error('taken')
        rooms.set(code,room);on.open()
      })
      return {close(){over=true;if(rooms.get(code)===room)rooms.delete(code)}}
    },
    dial(code,on){
      let over=false,link=null
      clock.after(delay(),()=>{
        if(over)return
        if(down.has(who))return on.error('network')
        on.online()
        clock.after(2*delay(),()=>{
          if(over)return
          const room=rooms.get(code)
          if(!room||down.has(who)||down.has(room.who))return on.error('missing')
          link=end(who,room.who)
          const theirs=end(room.who,who)
          link.far=theirs;theirs.far=link
          room.on.link(theirs);on.link(link)
        })
      })
      return {close(){over=true;link?.close()}}
    }
  })
  return net
}
