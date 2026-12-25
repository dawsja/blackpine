import Baker from './bake-worker.js?worker&inline'

// Textures and sounds that are pure arithmetic are made on another core while
// the main thread builds the valley. Each promise resolves to its data, or to
// nothing if workers are unavailable, and the caller then makes its own.
const names=['cloth','atlas','clips'],settle={}
export const baked=Object.fromEntries(names.map(n=>[n,new Promise(r=>{settle[n]=r})]))
try{
  const worker=new Baker()
  worker.onmessage=({data:{name,data}})=>settle[name](data)
  worker.onerror=e=>{e.preventDefault?.();for(const n of names)settle[n](null)}
}catch{for(const n of names)settle[n](null)}
