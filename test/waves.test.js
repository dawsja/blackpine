import assert from 'node:assert/strict'
import test from 'node:test'
import {swells,waveHeight} from '../src/wild/waves.js'

test('The swell is smooth, bounded, and dies out over the shoals',()=>{
  const most=swells.reduce((sum,w)=>sum+w.amp,0)
  for(let i=0;i<3000;i++){
    const x=-400+i*.7,z=i*.31,t=i*1.7
    const y=waveHeight(x,z,t)
    assert.ok(Math.abs(y)<=most)
    assert.ok(Math.abs(waveHeight(x,z,t+1/120)-y)<.004,'No jump between frames')
    assert.ok(Math.abs(waveHeight(x+.05,z,t)-y)<.01,'No step across the surface')
    assert.equal(waveHeight(x,z,t,0),0)
    assert.ok(Math.abs(waveHeight(x,z,t,.6))<=Math.abs(y)+1e-9)
  }
})

test('Long waves outrun short ones and every train heads for the shore',()=>{
  const speed=w=>w.omega/Math.hypot(w.kx,w.kz)
  for(let i=1;i<swells.length;i++)assert.ok(speed(swells[i])<speed(swells[i-1]))
  for(const w of swells)assert.ok(w.kx>0)
})
