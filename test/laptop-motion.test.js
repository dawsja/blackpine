import assert from 'node:assert/strict'
import test from 'node:test'
import {Matrix4,MeshStandardMaterial,Vector3} from 'three'
import {airHands} from '../src/wild/air-hands.js'
import {createMotion,glide,opened,rest,workGlove} from '../src/wild/laptop-motion.js'
import {keyFor,keys,keysEnd,firstRow,pad,padButtons,deckFront,deckHalf} from '../src/wild/laptop-keys.js'

const mats=new Proxy({},{get:(t,k)=>t[k]??=new MeshStandardMaterial({vertexColors:true})})
const glove=workGlove(airHands(mats).left)
const motion=()=>createMotion({freeL:glove})
const spoke=new Vector3()
// Every number the picture depends on: metres, radians, and the ends of a 10 cm
// stick held by each hand so that turning counts as well.
const track=m=>[...m.position.toArray(),m.lidAngle,m.body.pitch,m.body.yaw,m.body.roll,m.body.focus*.1,m.body.wake*.1,
  ...m.gloves.flatMap(g=>[...g.position.toArray(),...spoke.set(0,0,.1).applyQuaternion(g.quaternion).toArray(),...spoke.set(.1,0,0).applyQuaternion(g.quaternion).toArray(),g.curl*.1,g.pinch*.1,g.flat*.1])]
// Plays a list of [time, what happens] and records every step.
function film(m,plan,long,rate){
  const out=[track(m)],todo=[...plan]
  for(let i=0;i<Math.round(long*rate);i++){
    while(todo.length&&todo[0][0]<=i/rate+1e-9)todo.shift()[1]()
    m.step(1/rate);out.push(track(m))
  }
  return out
}
// Largest step, and largest change of speed from one step to the next.
function roughness(log,rate){
  let step=0,kick=0
  for(let i=2;i<log.length;i++)for(let k=0;k<log[0].length;k++){
    const a=log[i][k]-log[i-1][k],b=log[i-1][k]-log[i-2][k]
    step=Math.max(step,Math.abs(a));kick=Math.max(kick,Math.abs(a-b)*rate)
  }
  return {step,kick}
}
const turns=(...times)=>m=>times.map((t,i)=>[t,()=>{m.want=i%2?0:1}])
const plays={
  open:turns(0),
  'open and shut':turns(0,1.3),
  'shut halfway up':turns(0,.31),
  'shut while the lid swings':turns(0,.46),
  'turned round twice':turns(0,.5,.62),
  'escape five times':turns(0,.09,.21,.3,.44),
  'escape far too often':turns(...Array.from({length:21},(_,i)=>i*.07))
}

test('the laptop never jumps or jerks, however often it is turned round',()=>{
  for(const [name,plan] of Object.entries(plays)){
    const calm=rate=>{const m=motion();m.snap(0);return roughness(film(m,plan(m),2.6,rate),rate)}
    const a=calm(240),b=calm(960)
    // A real jump stays the same size on a finer clock. Smooth motion shrinks with it.
    assert.ok(a.step<.06,name+' moves '+a.step+' in one step')
    assert.ok(a.kick<2.3,name+' changes speed by '+a.kick)
    assert.ok(b.step<a.step*.3+1e-3,name+' has a jump: '+a.step+' then '+b.step)
    assert.ok(b.kick<a.kick*.32+4e-2,name+' has a kink: '+a.kick+' then '+b.kick)
  }
})

test('typing and pointing glide as well',()=>{
  const busy=m=>[...'K7M4QX'].map((c,i)=>[.1+i*.09,()=>m.type(c)]).concat([[1,()=>m.point(0,0)],[1.2,()=>m.point(1,1)],[1.35,()=>m.click(true)],[1.42,()=>m.click(false)],[1.5,()=>m.type('b')],[1.52,()=>{m.want=0}]])
  const calm=rate=>{const m=motion();m.snap(1);return roughness(film(m,busy(m),2.6,rate),rate)}
  const a=calm(240),b=calm(960)
  assert.ok(a.step<.06&&a.kick<2.3,JSON.stringify(a))
  assert.ok(b.step<a.step*.3+1e-3&&b.kick<a.kick*.34+4e-2,JSON.stringify([a,b]))
})

test('it opens in about .9 s and is gone in about .55 s',()=>{
  const m=motion(),lid=()=>m.lidAngle*180/Math.PI
  m.snap(0);m.want=1
  const run=t=>{for(let i=0;i<t*240;i++)m.step(1/240)}
  run(.3);assert.ok(lid()<5,'the lid waits for the arms: '+lid())
  run(.6);assert.ok(Math.abs(lid()-opened*180/Math.PI)<2.5,'open after .9 s: '+lid())
  assert.equal(m.body.wake,1)
  run(1);m.want=0;run(.35);assert.ok(lid()<1)
  // Below the picture: nothing of the case is left to see.
  run(.22)
  const v=new Vector3(),matrix=new Matrix4().multiplyMatrices(m.frame,new Matrix4())
  for(const x of [-17,17])for(const z of [-1.2,21.6])for(const y of [-2.6,1.7]){v.set(x*.01,y*.01,z*.01).applyMatrix4(matrix);assert.ok(v.y/-v.z<-.243*.98,'still in view')}
  run(1.2);assert.equal(m.progress,0)
})

test('the screen wakes as the lid passes 60 degrees',()=>{
  const m=motion();m.snap(0);m.want=1
  let before=null
  for(let i=0;i<400;i++){m.step(1/240);if(m.body.wake>.02&&before===null)before=m.body.lid*180/Math.PI}
  assert.ok(before>56&&before<66,String(before))
})

test('the frame rate makes no difference',()=>{
  const at=(rate,plan)=>{const m=motion();m.snap(0);return film(m,plan(m),1.5,rate).at(-1)}
  for(const plan of [turns(0),turns(0,.5),turns(0,.4,.6)]){
    const fine=at(960,plan)
    for(const rate of [30,60,240])at(rate,plan).forEach((v,k)=>assert.ok(Math.abs(v-fine[k])<2e-3,rate+' Hz differs by '+Math.abs(v-fine[k])))
  }
  const one={x:0,v:0,a:0},many={x:0,v:0,a:0}
  glide(one,1,8,.4);for(let i=0;i<40;i++)glide(many,1,8,.01)
  for(const k of ['x','v','a'])assert.ok(Math.abs(one[k]-many[k])<1e-9)
})

test('the keyboard is a real one',()=>{
  assert.equal(keys.length,78)
  for(const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')assert.equal(keyFor(c)?.label,c)
  assert.equal(keyFor('q').code,'KeyQ');assert.equal(keyFor(' ').code,'Space');assert.equal(keyFor('é').label,'E')
  assert.equal(keyFor('Enter').code,'Enter');assert.equal(keyFor('☃'),null)
  for(const a of keys)for(const b of keys)if(a.i<b.i)
    assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)*.95-1e-6||Math.abs(a.z-b.z)>=(a.depth+b.depth)/2-1e-6,a.label+' and '+b.label+' overlap')
  assert.ok(keysEnd<pad.z-pad.h/2&&pad.z+pad.h/2<padButtons.z&&padButtons.z+padButtons.h/2<deckFront)
  assert.ok(firstRow>.5&&Math.max(...keys.map(k=>k.x+k.w))<deckHalf)
})

// Where the index fingertip of a hand is, in centimetres on the deck.
const inverse=new Matrix4(),point=new Vector3()
function skin(m,g,see,every=3){
  inverse.copy(m.frame).invert()
  const all=new Matrix4().compose(g.position,g.quaternion,new Vector3(-g.side*m.palm,m.palm,m.palm)).premultiply(inverse)
  for(const part of glove.children){
    const p=part.geometry.attributes.position,s=part.geometry.morphAttributes.position,k=[g.curl,g.pinch,g.flat]
    for(let j=0;j<p.count;j+=every){
      point.fromBufferAttribute(p,j)
      const {x,y,z}=point
      for(let i=0;i<3;i++)if(k[i]){point.x+=k[i]*(s[i].getX(j)-x);point.y+=k[i]*(s[i].getY(j)-y);point.z+=k[i]*(s[i].getZ(j)-z)}
      see(point.applyMatrix4(all).multiplyScalar(100))
    }
  }
}
// Deepest point of a hand inside the solid case, where the player could see it.
function sunk(m,g){
  let deep=0
  skin(m,g,p=>{if(p.z<16)deep=Math.max(deep,Math.min(deckHalf-Math.abs(p.x),-p.y,p.y+2.6,p.z+1.2,deckFront-p.z))})
  return deep
}
const settle=(m,t)=>{for(let i=0;i<t*120;i++)m.step(1/120)}

test('gloves rest on the case, never in it',()=>{
  const m=motion();m.snap(1);settle(m,.6)
  const clear=where=>{for(const g of m.gloves){const d=sunk(m,g);assert.ok(d<.12,where+': '+(g.side<0?'left':'right')+' hand '+d.toFixed(2)+' cm deep')}}
  clear('at rest')
  for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){m.point(u,v);settle(m,.6);clear('pointing at '+u+' '+v)}
  m.click(true);settle(m,.2);clear('clicking');m.click(false)
  for(const c of 'QPZM150AL'){m.type(c);for(let i=0;i<8;i++){settle(m,.04);clear('typing '+c)}}
  for(let i=0;i<30;i++){settle(m,.06);clear('going back')}
})

test('the fingertip lands on the key that was typed, and the key goes down',()=>{
  const m=motion();m.snap(1);settle(m,.3)
  for(const c of 'K7M4QX'){
    const key=m.type(c),hand=m.gloves[key.x<0?0:1]
    let down=0,near=9
    for(let i=0;i<60;i++){
      m.step(1/120)
      if(m.caps[key.i]>down){
        down=m.caps[key.i]
        // Skin down at the height of the key tops, nearest the middle of this one.
        near=9;skin(m,hand,p=>{if(p.y<.3&&p.y>-.2)near=Math.min(near,Math.hypot(p.x-key.x,p.z-key.z))},1)
      }
    }
    assert.ok(down>.8,c+' only went down '+down)
    assert.ok(near<.45,c+' was missed by '+near.toFixed(2)+' cm')
    settle(m,.3);assert.equal(m.caps[key.i],0,c+' springs back')
  }
})

test('fast typing presses every key and keeps up',()=>{
  const m=motion(),seen=new Set();m.snap(1)
  ;[...'BLACKPINE'].forEach(c=>{m.type(c);for(let i=0;i<5;i++){m.step(1/120);m.caps.forEach((v,i)=>v>.5&&seen.add(keys[i].label))}})
  for(let i=0;i<60;i++){m.step(1/120);m.caps.forEach((v,i)=>v>.5&&seen.add(keys[i].label))}
  assert.deepEqual([...seen].sort(),[...new Set('BLACKPINE')].sort())
  settle(m,3);assert.ok(!m.busy);assert.ok(m.typing.x<.01,'the hands go back to the trackpad')
})

test('standing still it only breathes',()=>{
  const m=motion();m.snap(1);settle(m,1)
  let lo=9,hi=-9
  for(let i=0;i<1200;i++){m.step(1/120);lo=Math.min(lo,m.position.y);hi=Math.max(hi,m.position.y)}
  assert.ok(hi-lo>.0008&&hi-lo<.0045,String(hi-lo))
  assert.ok(Math.abs((hi+lo)/2-rest.y)<.001)
})
