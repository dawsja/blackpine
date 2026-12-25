import test from 'node:test'
import assert from 'node:assert/strict'
import {create,normalise,valid,peerId,alphabet} from '../src/wild/net/code.js'
import {cut,createReader,createLine,createBudget,encode,decode,bytesOf,frameSize,frames} from '../src/wild/net/wire.js'
import {readSignal,peerTransport} from '../src/wild/net/transport-peer.js'

test('Codes use no look-alikes, are evenly spread and survive sloppy typing',()=>{
  for(const c of '01OILQ258AEU6')assert.ok(!alphabet.includes(c),c)
  const seen=new Set(),count=new Map()
  for(let i=0;i<4000;i++){
    const code=create()
    assert.ok(valid(code)&&normalise(code)===code)
    seen.add(code)
    for(const c of code)count.set(c,(count.get(c)??0)+1)
  }
  assert.ok(seen.size>=3999)
  assert.equal(count.size,alphabet.length)
  for(const n of count.values())assert.ok(Math.abs(n/(24000/alphabet.length)-1)<.2)
  assert.equal(normalise(' bk7-dg v '),'BK7DGV')
  assert.equal(normalise('8k7 o6u'),'BK7DGV')
  for(const bad of ['','BK7DG','BK7DGVV','BK7DG1',null,undefined,{},['BK7DGV'],'constructor'])assert.equal(valid(bad),false)
  for(const odd of [null,undefined,5,{},'<b>','\u0000'.repeat(9999)])assert.equal(typeof normalise(odd),'string')
  assert.match(peerId('BK7DGV'),/^[A-Za-z0-9]+(?:[ _-][A-Za-z0-9]+)*$/)
})

test('A message of any size comes back whole from frames of at most 16 kB',()=>{
  for(const n of [2,frameSize-2,frameSize-1,frameSize,frameSize+1,3*frameSize,600000]){
    const m=new Uint8Array(n).map((_,i)=>i*31&255),read=createReader()
    let at=0,back=null,used=0
    while(at<n){
      const [f,to]=cut(m,at)
      assert.ok(f.length<=frameSize&&to>at&&back===null)
      back=read(f);at=to;used++
    }
    assert.equal(used,n<frameSize?1:Math.ceil((n-(frameSize-5))/(frameSize-1))+1)
    assert.deepEqual(back,m)
  }
})

test('Frames that lie about themselves are refused',()=>{
  const head=(total,n)=>{const f=new Uint8Array(5+n);f[0]=frames.head;new DataView(f.buffer).setUint32(1,total);return f}
  const more=n=>{const f=new Uint8Array(1+n);f[0]=frames.more;return f}
  assert.throws(()=>createReader()(more(5)))
  assert.throws(()=>createReader()(head(0xffffffff,10)))
  assert.throws(()=>createReader()(head(5,10)))
  assert.throws(()=>createReader()(new Uint8Array([frames.head,0])))
  const read=createReader(1000)
  assert.equal(read(head(20,10)),null)
  assert.throws(()=>read(more(11)))
  const again=createReader(1000)
  again(head(20,10))
  assert.throws(()=>again(new Uint8Array([frames.whole,1])))
})

test('JSON from strangers cannot smuggle in a prototype',()=>{
  const plain=new TextEncoder()
  for(const text of ['{"a":{"__proto__":{"x":1}}}','{"a":{"\\u005f_proto__":{"x":1}}}','{"a":{"\\u005F\\u005Fproto\\u005f_":{"x":1}}}']){
    const v=decode(plain.encode(text))
    assert.deepEqual(Object.getOwnPropertyNames(v.a),[])
  }
  assert.equal(decode(plain.encode('{oops')),undefined)
  assert.deepEqual(decode(encode({name:'Ünal',n:[1,null]})),{name:'Ünal',n:[1,null]})
  assert.equal(bytesOf('text'),null)
  assert.equal(bytesOf(null),null)
  assert.equal(bytesOf(new ArrayBuffer(3)).length,3)
})

test('A line sends again exactly what the other side has not confirmed',()=>{
  const sent=[],link={buffered:0,send(f){sent.push(decode(f.subarray(1)));return true}}
  const line=createLine()
  for(let i=0;i<5;i++)line.push(encode(i))
  assert.deepEqual(sent,[])
  line.attach(link,0)
  assert.deepEqual(sent.splice(0),[0,1,2,3,4])
  line.ack(2);line.ack(1);line.ack(-4);line.ack(99)
  assert.equal(line.base,5)
  line.push(encode(5));line.push(encode(6))
  line.detach()
  line.push(encode(7))
  sent.length=0
  line.attach(link,6)
  assert.deepEqual(sent,[6,7])
  assert.equal(line.size,2)
  // A full channel stops it, and it goes on from the same byte.
  link.buffered=1e9;sent.length=0
  line.push(encode(8));assert.deepEqual(sent,[])
  link.buffered=0;line.pump();assert.deepEqual(sent,[8])
})

test('A budget allows a burst and then a steady rate',()=>{
  const allow=createBudget(10,100)
  let n=0
  for(let i=0;i<50;i++)if(allow(5000))n++
  assert.equal(n,10)
  for(let i=0;i<50;i++)if(allow(5050))n++
  assert.equal(n,15)
})

test('A matchmaking server of your own is read from text, and nonsense is ignored',()=>{
  assert.deepEqual(readSignal('localhost:9000/squad'),{host:'localhost',port:9000,path:'/squad',secure:false})
  assert.deepEqual(readSignal('play.example.org'),{host:'play.example.org',port:443,path:'/',secure:true})
  assert.deepEqual(readSignal('ws://10.0.0.4:9000'),{host:'10.0.0.4',port:9000,path:'/',secure:false})
  for(const bad of ['',null,undefined,'javascript:alert(1)','a b','host:999999','user@host'])assert.equal(readSignal(bad),null)
  assert.equal(peerTransport().name,'peer')
})
