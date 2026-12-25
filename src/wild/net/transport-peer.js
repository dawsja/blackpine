// The real thing: WebRTC data channels straight between the computers. PeerJS and
// its free public server only introduce them to each other.
//
// Each guest has one connection with two channels. PeerJS makes the first, which
// is reliable and ordered. Its own `reliable:false` only switches the ordering
// off and still repeats every lost packet, so the second channel, for state, is
// opened here beside the first: unordered and never repeated. Both ends agree on
// its number, so nothing has to be negotiated and PeerJS never sees it.
import * as peerjs from 'peerjs'
import {peerId} from './code.js'

// Node reads the CommonJS build, where the names are one level down.
const {Peer,util}=peerjs.Peer?peerjs:peerjs.default
const stateChannel={negotiated:true,id:100,ordered:false,maxRetransmits:0}
const lowWater=64*1024,crowd=12,quick=250
// What PeerJS calls things, and what session.js has a sentence for.
const kinds=new Map(Object.entries({
  'unavailable-id':'taken','peer-unavailable':'missing','browser-incompatible':'browser','ssl-unavailable':'ssl',
  network:'network','socket-error':'network','socket-closed':'network',disconnected:'network',
  'server-error':'server','invalid-key':'server','invalid-id':'server',webrtc:'blocked'
}))
const passing=new Set(['network','server'])

// 'host:port/path', for a matchmaking server of your own. A plain ws:// in front,
// or a server on this computer, means no encryption.
export function readSignal(text){
  const m=/^(?:(wss?|https?):\/\/)?([a-z0-9.-]+)(?::(\d{1,5}))?(\/[\w./-]*)?$/i.exec(String(text??'').trim())
  if(!m)return null
  const [,scheme,host,port,path='/']=m
  const secure=scheme?/^(wss|https)$/i.test(scheme):!/^(localhost|127\.0\.0\.1)$/i.test(host)
  return {host,port:port?Number(port):secure?443:80,path,secure}
}
function chosenSignal(){
  const asked=new URLSearchParams(globalThis.location?.search??'').get('signal')
  return readSignal(asked)??readSignal(import.meta.env?.VITE_SIGNAL)??{}
}

export function peerTransport({signal=chosenSignal()}={}){
  const defaults=util.defaultConfig
  // Four servers in all. Browsers warn that five or more slow everything down.
  // The two relays that come with PeerJS had no address any more in December
  // 2026, so for now two strict firewalls cannot be bridged. A relay of your own
  // ({urls:'turn:...',username,credential}) belongs in this list.
  const options={debug:0,...signal,config:{...defaults,iceServers:[...defaults.iceServers,{urls:'stun:stun.cloudflare.com:3478'}]}}

  function wrap(conn,gone){
    let over=false,ending=false
    const state=conn.peerConnection.createDataChannel('state',stateChannel)
    state.binaryType='arraybuffer'
    const main=()=>conn.dataChannel?.readyState==='open'?conn.dataChannel:null
    // Sending throws when a channel is closing or full. The close event follows.
    const put=(channel,bytes)=>{try{channel.send(bytes);return true}catch{return false}}
    const finish=()=>{if(over)return;over=true;conn.close();gone()}
    const link={
      get buffered(){return main()?.bufferedAmount??Infinity},
      get pending(){return state.readyState==='open'?state.bufferedAmount:link.buffered},
      send(bytes){const c=main();return !!c&&put(c,bytes)},
      // Should the second channel ever be missing, state goes over the first.
      cast(bytes){return state.readyState==='open'?put(state,bytes):link.send(bytes)},
      close:finish,
      end(){
        if(over||ending)return
        ending=true
        let left=20
        const look=()=>setTimeout(link.buffered>0&&main()&&--left?look:()=>setTimeout(finish,300),50)
        look()
      }
    }
    conn.on('open',()=>{
      const c=conn.dataChannel
      c.bufferedAmountLowThreshold=lowWater
      c.addEventListener('bufferedamountlow',()=>link.ondrain?.())
    })
    conn.on('data',data=>link.onframe?.(data))
    state.onmessage=e=>link.onframe?.(e.data)
    conn.on('close',()=>{if(over)return;const say=link.onclose;finish();say?.()})
    return link
  }

  return {
    name:'peer',
    listen(code,on){
      const links=new Set(),timers=new Set()
      let peer,opened=false,over=false,tries=0,triedAt=0,wait=quick
      const later=(ms,fn)=>{const t=setTimeout(()=>{timers.delete(t);if(!over)fn()},ms);timers.add(t)}
      function greet(conn){
        // Only our own kind of connection, and not hundreds of them.
        if(over||conn.serialization!=='raw'||conn.type!=='data'||links.size>=crowd){later(1000,()=>conn.close());return}
        const link=wrap(conn,()=>links.delete(link))
        links.add(link)
        let met=false
        conn.on('open',()=>{met=true;if(over)link.close();else on.link(link)})
        later(30000,()=>{if(!met)link.close()})
      }
      function enter(){
        peer=new Peer(peerId(code),options)
        const me=peer
        peer.on('open',()=>{if(me!==peer||over)return;wait=quick;if(!opened){opened=true;on.open()}})
        peer.on('connection',greet)
        peer.on('error',e=>{
          if(me!==peer||over||opened)return
          const kind=kinds.get(e.type)??'network'
          if(passing.has(kind)&&++tries<3){peer=null;later(600*tries,enter);me.destroy()}
          else on.error(kind)
        })
        // The squad plays on without the server, but nobody new could find it.
        // The same peer comes back with the same name.
        peer.on('disconnected',()=>{
          if(me!==peer||over||!opened)return
          if(Date.now()-triedAt>60000)wait=quick
          later(wait,again)
          wait=Math.min(30000,wait*3)
        })
      }
      function again(){
        if(!peer.disconnected||peer.destroyed)return
        triedAt=Date.now();peer.reconnect()
      }
      // After a change of network the old line to the server is dead without
      // knowing it.
      const online=()=>{if(!over&&opened&&peer.open)peer.disconnect();else if(!over&&opened)again()}
      globalThis.addEventListener?.('online',online)
      enter()
      return {close(){
        if(over)return
        over=true
        for(const t of timers)clearTimeout(t)
        globalThis.removeEventListener?.('online',online)
        peer?.disconnect()
        // Farewells may still be on their way out.
        const last=peer,busy=links.size>0
        for(const l of links)l.end()
        setTimeout(()=>last?.destroy(),busy?1500:0)
      }}
    },
    dial(code,on){
      let peer,link=null,met=false,over=false,timer=0,tries=0,looks=0,patience=6000
      const after=(ms,fn)=>{clearTimeout(timer);timer=setTimeout(fn,ms)}
      function enter(){
        // A name of our own saves asking the server for one.
        peer=new Peer(peerId('guest-')+[...crypto.getRandomValues(new Uint32Array(3))].map(n=>n.toString(36)).join(''),options)
        const me=peer
        const fail=kind=>{
          if(me!==peer||over||met)return
          const again=ms=>{peer=null;after(ms,enter);link?.close();link=null;me.destroy()}
          if(passing.has(kind)&&++tries<3)again(600*tries)
          // It may be a host who is only just coming back to the server, so look twice.
          else if(kind==='missing'&&!looks++)again(1000)
          else on.error(kind)
        }
        peer.on('open',()=>{
          if(me!==peer||over||link)return
          on.online()
          const conn=peer.connect(peerId(code),{reliable:true,serialization:'raw',label:'squad'})
          if(!conn)return fail('network')
          link=wrap(conn,()=>{})
          // Asked twice in a few seconds, the public server says nothing at all
          // about a name it does not know. A host that is there answers quickly.
          after(patience,()=>{if(!conn.peerConnection?.remoteDescription)fail('missing')})
          conn.on('error',()=>fail('blocked'))
          conn.on('open',()=>{
            if(over||me!==peer)return
            met=true;on.link(link)
            // Better routes may still turn up for a while. After that the server
            // is not needed any more.
            after(10000,()=>me.disconnect())
          })
        })
        peer.on('error',e=>{
          if(e.type==='peer-unavailable')patience=1500
          fail(kinds.get(e.type)??'network')
        })
      }
      enter()
      return {close(){
        if(over)return
        over=true;clearTimeout(timer)
        const last=peer
        last?.disconnect();link?.end()
        setTimeout(()=>last?.destroy(),met?1500:0)
      }}
    }
  }
}
