// A steady tick. Browsers slow down the timers of a hidden tab, but not those of
// its workers, so a worker keeps the time. A plain interval is the fallback.
export function createPulse(ms,fn){
  let halt=null,over=false
  const plain=()=>{
    if(over)return
    const id=setInterval(fn,ms)
    id.unref?.()
    halt=()=>clearInterval(id)
  }
  try{
    const url=URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),'+Number(ms)+')'],{type:'text/javascript'}))
    const worker=new Worker(url)
    halt=()=>{worker.terminate();URL.revokeObjectURL(url)}
    worker.onmessage=()=>{if(!over)fn()}
    worker.onerror=e=>{e.preventDefault?.();halt();plain()}
  }catch{plain()}
  return ()=>{if(over)return;over=true;halt()}
}
