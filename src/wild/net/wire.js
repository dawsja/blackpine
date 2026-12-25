// What travels between two computers. Every frame starts with one byte that says
// what it is. Messages are JSON, cut into frames of at most 16 kB, which is what
// all browsers agree on.
export const protocol=1
export const frameSize=16384
export const maxMessage=8*1048576
export const maxCast=16000
export const frames={whole:1,head:2,more:3,cast:4,ping:5,pong:6,bye:7,shake:8}
const highWater=256*1024
const writer=new TextEncoder(),reader=new TextDecoder()

export const encode=value=>writer.encode(JSON.stringify(value))
export function decode(bytes){
  try{
    const text=reader.decode(bytes)
    // Nobody honest sends this key, and it is a trap for whoever merges the object.
    return /__proto__|\\u005f/i.test(text)?JSON.parse(text,(k,v)=>k==='__proto__'?undefined:v):JSON.parse(text)
  }catch{return undefined}
}
// Bytes, whichever way a transport hands them over. Anything else is not for us.
export const bytesOf=data=>data instanceof Uint8Array?data:data instanceof ArrayBuffer?new Uint8Array(data):null
export function tagged(kind,bytes){
  const out=new Uint8Array(bytes.length+1)
  out[0]=kind;out.set(bytes,1)
  return out
}

function cutFrame(bytes,at){
  const whole=!at&&bytes.length<frameSize,head=!at&&!whole?5:1
  const n=Math.min(frameSize-head,bytes.length-at),frame=new Uint8Array(head+n)
  frame[0]=whole?frames.whole:at?frames.more:frames.head
  if(head===5)new DataView(frame.buffer).setUint32(1,bytes.length)
  frame.set(bytes.subarray(at,at+n),head)
  return frame
}
// The next frame of a message, from byte `at`, and how far that gets.
export function cut(bytes,at=0){
  const frame=cutFrame(bytes,at)
  return [frame,at+frame.length-(frame[0]===frames.head?5:1)]
}
// Puts frames back together. Returns the message when it is complete, else null.
// Frames that cannot follow each other throw. Memory is only used for what has
// really arrived, never for what a header promises.
export function createReader(limit=maxMessage){
  let parts=null,size=0,total=0
  return frame=>{
    if(frame[0]===frames.whole){
      if(parts)throw Error('Message inside a message')
      return frame.subarray(1)
    }
    if(frame[0]===frames.head){
      if(parts||frame.length<6)throw Error('Bad first frame')
      total=new DataView(frame.buffer,frame.byteOffset).getUint32(1)
      size=frame.length-5
      if(total>limit||size>=total)throw Error('Bad message size')
      parts=[frame.subarray(5)]
      return null
    }
    if(!parts||frame.length<2)throw Error('Frame without a message')
    parts.push(frame.subarray(1));size+=frame.length-1
    if(size>total)throw Error('Message longer than promised')
    if(size<total)return null
    const whole=new Uint8Array(total)
    let at=0
    for(const p of parts){whole.set(p,at);at+=p.length}
    parts=null
    return whole
  }
}

// The reliable conversation with one computer. It outlives the connection: what
// the other side has not confirmed is kept, and goes out again over the next link.
export function createLine(){
  let kept=[],next=0,at=0,link=null,read=createReader()
  const line={
    base:0,        // messages the other side has confirmed
    got:0,         // messages that have arrived here
    size:0,        // bytes kept
    push(bytes){kept.push(bytes);line.size+=bytes.length;line.pump()},
    // Fill the channel up to a mark and no further, so that it never overflows.
    pump(){
      while(link&&next<kept.length&&link.buffered<highWater){
        const msg=kept[next],frame=cutFrame(msg,at)
        if(!link.send(frame))return
        at+=frame.length-(frame[0]===frames.head?5:1)
        if(at===msg.length){next++;at=0}
      }
    },
    ack(count){
      const n=Math.min(count-line.base,next)
      if(!(n>0))return
      if(n===kept.length){
        kept.length=0;line.size=0
      }else{
        for(let i=0;i<n;i++)line.size-=kept[i].length
        kept.splice(0,n)
      }
      line.base+=n;next-=n
    },
    read(frame){
      const message=read(frame)
      if(message)line.got++
      return message
    },
    // The other side says how much it has. The rest starts again from the top.
    attach(to,count){
      line.ack(count)
      next=at=0;link=to;read=createReader()
      line.pump()
    },
    detach(){link=null}
  }
  return line
}

// Allows bursts, since a stalled tab hands over everything it missed at once.
export function createBudget(burst,perSecond){
  let left=burst,last=0
  return now=>{
    left=Math.min(burst,left+(now-last)/1000*perSecond);last=now
    if(left<1)return false
    left--
    return true
  }
}
