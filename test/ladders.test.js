import test from 'node:test'
import assert from 'node:assert/strict'
import {clearing} from './helpers/construction.mjs'
import {floorAt} from '../src/wild/footing.js'
import {builderHint} from '../src/wild/build-hud.js'
import {directions} from '../src/wild/build-grid.js'

function tower(q=0){
  const site=clearing(),{make,s}=site
  make('foundation')
  make('wall',0,3,0,(q+2)%4)
  const ladder=make('ladder',0,3,0,q)
  const hatch=make('hatch',0,7,0,(q+2)%4)
  const [a,b]=directions[q]
  Object.assign(s,{x:ladder.x+a,z:ladder.z+b,y:3.78,yaw:q*Math.PI/2,pitch:.19})
  return {...site,ladder,hatch}
}
test('All four faces support climbing through a physically open hatch, stepping off and descending again',()=>{
  for(let q=0;q<4;q++){
    const {s,b,land,ladder,hatch,tap,tick,events}=tower(q)
    assert.equal(b.focus(),ladder)
    tap('KeyE')
    assert.equal(s.ladder.id,ladder.id)
    assert.match(builderHint(s),/Open hatch/)
    tap('KeyE')
    assert.equal(hatch.open,true)
    assert.equal(hatch.solids.length,4)
    const x=ladder.x+ladder.nx*.48,z=ladder.z+ladder.nz*.48
    assert.ok(Math.abs(floorAt(land,x,z,4.9)-2.1)<1e-6)
    s.press('KeyW');tick(.5)
    assert.ok(Math.abs(s.ladder.height-1.2)<1e-5)
    assert.ok(s.stow>.98&&events.filter(([name])=>name==='rung').length>=4)
    s.look(1700,0,1)
    assert.ok(Math.abs(s.yaw-s.ladder.yaw)<=1.921)
    tick(1.1);s.keys.delete('KeyW')
    assert.equal(s.ladder,null);assert.ok(s.grounded);assert.ok(Math.abs(s.y-6.58)<.02)
    s.yaw=Math.atan2(ladder.nx,ladder.nz);s.pitch=-1.11
    assert.equal(b.focus(),hatch)
    assert.match(builderHint(s),/Descend/)
    s.press('ShiftLeft');tap('KeyE');s.keys.delete('ShiftLeft')
    assert.equal(s.ladder?.id,ladder.id)
    s.press('KeyS');tick(.45)
    assert.ok(Math.abs(s.ladder.height-1.72)<.01)
    tick(1);s.clear()
    assert.ok(!s.ladder&&s.grounded&&Math.abs(s.y-3.78)<.01)
  }
})
test('Walking onto the rail catches it, jump releases it and the cooldown prevents immediate re-grab',()=>{
  const {s,tap,tick}=tower()
  s.press('KeyW');tick(.32)
  assert.ok(s.ladder)
  tap('Space');s.clear()
  assert.equal(s.ladder,null)
  assert.ok(s.vy>0&&s.vz>0)
  tick(.1)
  assert.equal(s.ladder,null)
  tick(.7)
  assert.ok(s.stow<.01)
})
test('A closed hatch stops the climber below the joists. A player in the aperture prevents closing',()=>{
  const {s,b,hatch,tap,tick}=tower()
  tap('KeyE');s.press('KeyW');tick(1)
  assert.ok(s.y<hatch.y-.25)
  tap('KeyE');tick(.23)
  assert.equal(hatch.open,true)
  assert.equal(b.action('toggle',hatch.id,{open:true}),false)
  tick(1.22);s.clear()
  assert.ok(b.action('toggle',hatch.id,{open:true}))
  assert.equal(hatch.solids.length,1)
})
test('Jumping under a built ceiling caps eye height, opening the hatch restores the full jump',()=>{
  const {s,b,hatch,tap,tick}=tower()
  const jump=()=>{
    let high=0
    tap('Space')
    for(let i=0;i<60;i++){tick(1/60);high=Math.max(high,s.y)}
    return high
  }
  const closed=jump()
  assert.ok(closed<=hatch.y-.27)
  assert.ok(b.action('toggle',hatch.id,{open:false}))
  assert.ok(jump()>closed+.03)
})
test('Losing a ladder while climbing drops the player, carrying timber blocks a new climb',()=>{
  const {s,b,ladder,tap,tick}=tower()
  s.logs=1;tap('KeyE');assert.equal(s.ladder,null)
  s.logs=0;tap('KeyE');s.press('KeyW');tick(.3)
  assert.ok(s.ladder)
  b.damage(ladder,120)
  assert.ok(!s.ladder&&!s.grounded)
  s.clear();tick(.65)
  assert.ok(s.grounded)
})
