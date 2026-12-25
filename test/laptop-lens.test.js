import assert from 'node:assert/strict'
import test from 'node:test'
import {bend,unbend,curveOf} from '../src/wild/lens.js'

test('the mouse is bent the way the picture is, and back',()=>{
  assert.equal(curveOf({aim:0},true),1);assert.equal(curveOf({aim:0},false),0);assert.ok(Math.abs(curveOf({aim:1},true)-.27)<1e-9)
  for(const k of [0,.27,1])for(let x=-1;x<=1;x+=.125)for(let y=-1;y<=1;y+=.125){
    const [a,b]=bend(x,y,k),n=1+(x*x+y*y-1.96)*.043*k
    assert.ok(Math.abs(a-x*n)<1e-12&&Math.abs(b-y*n)<1e-12)
    const [u,v]=unbend(a,b,k)
    assert.ok(Math.hypot(u-x,v-y)<1e-5,[x,y,k]+' comes back as '+[u,v])
  }
})
