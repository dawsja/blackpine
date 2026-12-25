// The squad network in real Chrome. First between two tabs over the local
// transport, then for real: four separate browser contexts that find each other
// through the public PeerJS server and talk over WebRTC, then once more from a
// single HTML file opened from disk.
// Usage: node scripts/net-check.mjs [local|peer|file]   (default: all three)
import {chromium} from 'playwright'
import {createServer,build} from 'vite'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const only=process.argv[2],temp=mkdtempSync(join(tmpdir(),'net-check-'))
const script=root=>`
import {createSession} from '${root}/src/wild/net/session.js'
import {pickTransport} from '${root}/src/wild/net/transport.js'
const s=window.s=createSession({profile:{name:window.wanted||'Alder',look:'male'},transport:pickTransport(),build:'check'})
const log=window.log=[]
for(const e of ['join','leave','lost'])s.on(e,(a,b)=>log.push([e,a?.name??a,b]))
s.on('begin',(data,{late})=>{window.begun={at:performance.now(),late,size:JSON.stringify(data).length,sum:data.items?.reduce((a,b)=>a+b.x,0)};log.push(['begin',late])})
// The host answers everything, so that a guest can measure the way there and back.
const got=window.got={message:[],cast:0,bytes:0}
s.on('message',(kind,data,from)=>{got.message.push([kind,data?.n??data,from]);if(kind==='ask')s.send('answer',data,s.role==='host'?from:undefined)})
s.on('cast',(b,from)=>{got.cast++;got.bytes+=b.length;if(s.role==='host')s.cast(b,from);else window.echo?.(b)})
window.big=n=>({items:Array.from({length:n},(_,i)=>({i,x:i%97,name:'crate '+i,pos:[i*1.25,i*.5]}))})
window.trips=async(n=20)=>{
  const all=[]
  for(let i=0;i<n;i++)await new Promise(done=>{
    const t=performance.now(),off=s.on('message',(kind,data)=>{if(kind==='answer'&&data.t===t){off();all.push(performance.now()-t);done()}})
    s.send('ask',{t})
  })
  return all.sort((a,b)=>a-b)
}
// 30 states of 900 bytes a second, sent back by the host.
window.stream=async seconds=>{
  const sent=new Map(),all=[];let id=0,refused=0
  window.echo=b=>{const n=new DataView(b.buffer).getUint32(0);if(sent.has(n))all.push(performance.now()-sent.get(n))}
  await new Promise(done=>{const t=setInterval(()=>{
    if(id>=seconds*30){clearInterval(t);setTimeout(done,800);return}
    const b=new Uint8Array(900);new DataView(b.buffer).setUint32(0,id);sent.set(id++,performance.now())
    if(!s.cast(b))refused++
  },1000/30)})
  all.sort((a,b)=>a-b)
  return {sent:id,back:all.length,refused,median:all[all.length>>1],p95:all[all.length*.95|0]}
}
window.ready=true
`
// Lets the check look at the sockets and connections that the game keeps private.
const spy=()=>{
  window.sockets=[];window.links=[]
  window.WebSocket=class extends WebSocket{constructor(...a){super(...a);window.sockets.push(this)}}
  const Real=window.RTCPeerConnection
  window.RTCPeerConnection=class extends Real{
    constructor(...a){super(...a);this.channels=[];window.links.push(this)}
    createDataChannel(...a){const c=super.createDataChannel(...a);this.channels.push(c);return c}
  }
}
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
const ms=n=>n.toFixed(n<10?1:0)+' ms'
const contexts=[]
let server=null
async function open(url,name,context){
  if(!context){context=await browser.newContext();contexts.push(context)}
  const page=await context.newPage()
  page.errors=[]
  page.on('pageerror',e=>page.errors.push(e.message))
  page.on('console',m=>{if(['error','warning'].includes(m.type()))page.errors.push(m.text())})
  await page.addInitScript(spy)
  await page.addInitScript(name=>{window.wanted=name},name)
  if(!url.startsWith('file:'))await page.route('**/net.html*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Net</title><script type="module">'+script('')+'</script>'}))
  await page.goto(url)
  await page.waitForFunction(()=>window.ready,null,{timeout:30000})
  return page
}
const until=(page,text,timeout=30000)=>page.waitForFunction(text,null,{timeout,polling:20})
async function host(page){
  const t=Date.now()
  await page.evaluate(()=>s.host())
  await until(page,"s.state==='lobby'||s.state==='lost'")
  assert.equal(await page.evaluate(()=>s.error),'')
  return {code:await page.evaluate(()=>s.code),took:Date.now()-t}
}
async function enter(page,code){
  const t=Date.now()
  await page.evaluate(code=>s.join(code),code)
  await until(page,"s.state==='lobby'||s.state==='playing'||s.state==='lost'")
  assert.equal(await page.evaluate(()=>s.error),'')
  return Date.now()-t
}
const quiet=(pages,allowed=/$^/)=>{for(const p of pages)assert.deepEqual(p.errors.filter(e=>!allowed.test(e)),[])}

async function local(base){
  const context=await browser.newContext()
  const [a,b]=[await open(base+'?net=local','Alder',context),await open(base+'?net=local','Birch',context)]
  const {code}=await host(a)
  await b.evaluate(()=>s.join('BCDFGH'))
  await until(b,"s.state==='lost'")
  assert.match(await b.evaluate(()=>s.error),/No squad found/)
  await enter(b,code)
  await a.evaluate(()=>s.begin(()=>big(10500)))
  await until(b,"s.state==='playing'")
  const trips=await b.evaluate(()=>window.trips()),flow=await b.evaluate(()=>stream(2))
  assert.equal(flow.back,flow.sent)
  // Closing the tab says goodbye by itself.
  await b.goto('about:blank')
  await until(a,"log.some(l=>l[0]==='leave')")
  assert.deepEqual(await a.evaluate(()=>log.at(-1)),['leave','Birch','left'])
  quiet([a,b])
  await context.close()
  console.log('Local transport, two tabs: code '+code+', 600 kB start, round trip '+ms(trips[10])+', '+flow.back+'/'+flow.sent+' states back')
}

async function peer(base){
  const names=['Alder','Birch','Cedar','Rook']
  const pages=await Promise.all(names.map(n=>open(base,n))),[a,...rest]=pages
  const {code,took}=await host(a)
  console.log('WebRTC: squad '+code+' open after '+ms(took))
  await rest[0].evaluate(()=>s.join('BCDFGH'))
  const t=Date.now()
  await until(rest[0],"s.state==='lost'")
  console.log('  a code nobody has: "'+await rest[0].evaluate(()=>s.error)+'" after '+ms(Date.now()-t))
  assert.match(await rest[0].evaluate(()=>s.error),/No squad found/)
  for(const p of rest.slice(0,2))console.log('  joined in '+ms(await enter(p,code)))
  await until(rest[0],'s.players.length===3')
  const channels=await rest[0].evaluate(async()=>{
    const pc=links.findLast(l=>l.connectionState==='connected'),stats=[...(await pc.getStats()).values()]
    const pair=stats.find(r=>r.type==='candidate-pair'&&r.nominated&&r.state==='succeeded')
    return {route:stats.find(r=>r.id===pair?.localCandidateId)?.candidateType,
      channels:pc.channels.map(c=>({label:c.label,ordered:c.ordered,maxRetransmits:c.maxRetransmits,id:c.id,state:c.readyState}))}
  })
  console.log('  '+JSON.stringify(channels))
  const lossy=channels.channels.find(c=>c.label==='state')
  assert.ok(lossy.state==='open'&&!lossy.ordered&&lossy.maxRetransmits===0)

  await a.evaluate(()=>{s.send('n',0);window.t0=performance.now();s.begin(()=>big(10500));for(let i=1;i<40;i++)s.send('n',i)})
  const wall=Date.now()
  for(const p of rest.slice(0,2)){
    await until(p,"s.state==='playing'&&got.message.length===40")
    const r=await p.evaluate(()=>({...begun,order:got.message.map(m=>m[1])}))
    assert.deepEqual(r.order,[...Array(40).keys()]);assert.equal(r.late,false)
    assert.equal(r.sum,await a.evaluate(()=>begun.sum))
    console.log('  start data of '+(r.size/1000|0)+' kB, whole and in order, within '+ms(Date.now()-wall))
  }
  for(const p of rest.slice(0,2)){
    const trips=await p.evaluate(()=>window.trips(40))
    console.log('  message there and back: median '+ms(trips[20])+', worst '+ms(trips.at(-1)))
  }
  const flows=await Promise.all(rest.slice(0,2).map(p=>p.evaluate(()=>stream(5))))
  for(const f of flows){
    assert.ok(f.back>f.sent*.8)
    console.log('  state there and back: '+f.back+'/'+f.sent+', median '+ms(f.median)+', 95% '+ms(f.p95))
  }

  // The host's line to the server breaks. The squad does not notice, and a late
  // joiner still finds it.
  await a.evaluate(()=>sockets.at(-1).close())
  await a.waitForTimeout(300)
  assert.equal(await a.evaluate(()=>s.state),'playing')
  const late=await enter(rest[2],code)
  await until(rest[2],'window.begun',30000)
  assert.equal(await rest[2].evaluate(()=>begun.late),true)
  assert.equal(await a.evaluate(()=>sockets.length),2)
  await until(rest[0],'s.players.length===4')
  console.log('  after the host lost the server: late joiner in after '+ms(late)+', with start data, place '+await rest[2].evaluate(()=>s.me))

  // The connection of one guest breaks for real. It mends itself.
  const cutAt=Date.now()
  await rest[1].evaluate(()=>{for(const l of links)l.close()})
  await a.evaluate(()=>s.send('n','while away'))
  await until(a,'s.players[2].away')
  const noticed=Date.now()-cutAt
  await a.evaluate(()=>s.send('n','still away'))
  await until(rest[1],"got.message.some(m=>m[1]==='still away')",30000)
  assert.deepEqual(await rest[1].evaluate(()=>got.message.slice(-2).map(m=>m[1])),['while away','still away'])
  assert.equal(await rest[1].evaluate(()=>s.state+s.away),'playingfalse')
  assert.equal(await a.evaluate(()=>log.some(l=>l[0]==='leave')),false)
  console.log('  broken connection: host noticed after '+ms(noticed)+', mended after '+ms(Date.now()-cutAt)+', nothing lost')

  await a.waitForTimeout(2500)
  console.log('  pings on every roster: '+JSON.stringify(await Promise.all(pages.map(p=>p.evaluate(()=>s.players.map(q=>q.ping))))))
  let at=Date.now()
  await rest[1].evaluate(()=>s.leave())
  await until(a,'s.players.length===3');await until(rest[0],'s.players.length===3')
  console.log('  clean leave known to all after '+ms(Date.now()-at))
  at=Date.now()
  await rest[2].goto('about:blank')
  await until(a,'s.players.length===2')
  console.log('  closed tab known after '+ms(Date.now()-at)+' as '+JSON.stringify(await a.evaluate(()=>log.at(-1))))
  at=Date.now()
  await a.evaluate(()=>s.leave())
  await until(rest[0],"s.state==='lost'")
  console.log('  host left: "'+await rest[0].evaluate(()=>s.error)+'" after '+ms(Date.now()-at))
  assert.equal(await rest[0].evaluate(()=>s.error),'The host left the squad.')
  quiet(pages)
}

// One HTML file with everything inside, opened from disk like Blackpine.html.
async function file(){
  const root=join(temp,'game'),here=process.cwd().replaceAll('\\','/')
  mkdirSync(root)
  writeFileSync(join(root,'entry.js'),script(here))
  writeFileSync(join(root,'index.html'),'<!doctype html><title>Net</title><script type="module" src="/entry.js"></script>')
  const warnings=[]
  await build({root,configFile:false,logLevel:'silent',build:{outDir:join(temp,'out'),rollupOptions:{onwarn:w=>warnings.push(w.message)}}})
  const made=readdirSync(join(temp,'out/assets'))
  assert.equal(made.length,1,'one chunk, not '+made)
  const code=readFileSync(join(temp,'out/assets',made[0]),'utf8')
  const path=join(temp,'net.html')
  writeFileSync(path,'<!doctype html><title>Net</title><script type="module">'+code.replaceAll('</script','<\\/script')+'</script>')
  const url=pathToFileURL(path).href
  const [a,b]=[await open(url,'Alder'),await open(url,'Birch')]
  const squad=await host(a),took=await enter(b,squad.code)
  await a.evaluate(()=>s.begin(()=>big(10500)))
  await until(b,'window.begun')
  const trips=await b.evaluate(()=>window.trips())
  quiet([a,b])
  console.log('From disk (file://): one chunk of '+(code.length/1024|0)+' kB, warnings '+JSON.stringify(warnings)+', open '+ms(squad.took)+', joined '+ms(took)+', round trip '+ms(trips[10]))
}

let failed=0
try{
  if(only!=='file'){
    // A cache of its own, so that other servers in this folder are left in peace.
    server=await createServer({server:{port:5431,strictPort:true,hmr:false},cacheDir:join(temp,'vite'),optimizeDeps:{include:['peerjs'],entries:[]},logLevel:'error'})
    await server.listen()
  }
  const base=server&&server.resolvedUrls.local[0]+'net.html'
  for(const [name,run] of Object.entries({local:()=>local(base),peer:()=>peer(base),file})){
    if(only&&only!==name)continue
    try{await run()}catch(e){
      failed++;console.error(name+' FAILED: '+e.stack)
      for(const c of contexts)for(const p of c.pages())console.error('  ',await p.evaluate(()=>JSON.stringify([s.role,s.state,s.error,s.code,log,sockets.map(w=>w.readyState),links.map(l=>l.iceConnectionState)])).catch(()=>'gone'),p.errors)
    }
    for(const c of contexts.splice(0))await c.close()
  }
}finally{
  await browser.close();await server?.close()
  rmSync(temp,{recursive:true,force:true})
}
process.exitCode=failed?1:0
