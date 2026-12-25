import assert from 'node:assert/strict'
import test from 'node:test'
import {createLand} from '../src/wild/land.js'
import {Expedition,SpatialGrid,guns} from '../src/wild/simulation.js'
import {waveHeight} from '../src/wild/ocean.js'

const land=createLand()

function run(g,seconds,hz=120){
  const steps=Math.round(seconds*hz)
  for(let i=0;i<steps;i++)g.step(1/hz)
}

// Synthetic sloping beach for deterministic depth-transition tests:
// x = 0 -> h = +2.0 (dry sand), x = -10 -> h = 0.0 (waterline), x = -30 -> h = -4.0 (deep ocean).
function beachLand(){
  return {height:x=>2+x*.2}
}

function makeSim(customLand=beachLand()){
  const log=[]
  const g=new Expedition(customLand,new SpatialGrid(),(key,hit)=>log.push({key,hit,t:g.time}))
  g.log=log
  return g
}

function placeOnGround(g,x,z=0,yaw=Math.PI/2){
  const h=g.land.height(x,z)
  Object.assign(g,{
    phase:'ground',phaseTime:5,grounded:true,
    x,z,y:Math.max(h+1.68,.47),vx:0,vy:0,vz:0,yaw,pitch:0,
    draw:1,landAge:5,fireAge:5
  })
}

test('Wading vs deep swimming depth transition, hysteresis, and entry/exit events',()=>{
  const g=makeSim()
  // Start on dry sand (x=2, h=+2.4), face west (-X, yaw = +PI/2) and walk into ocean.
  placeOnGround(g,2,0,Math.PI/2)
  g.press('KeyW')
  // Walk into shallow water (around x=-12, h=-0.4)
  run(g,3.6)
  assert.ok(g.land.height(g.x,g.z)<0&&g.land.height(g.x,g.z)>-1.16,'Should be in shallow wading zone')
  assert.equal(g.swimming,false)
  assert.equal(g.swimBlend,0)
  assert.ok(g.waterDepth>0)
  assert.ok(g.log.some(e=>e.key==='step'),'Shallow wading still emits footsteps')

  // Continue walking into deep water (h < -1.16)
  run(g,3.2)
  assert.equal(g.swimming,true)
  assert.ok(g.swimBlend>.85,'swimBlend ramps cleanly toward 1')
  assert.ok(g.log.some(e=>e.key==='waterEntry'),'Crossing into deep water emits waterEntry')

  // Hysteresis check: at h = -1.10 (between -1.16 and -1.04), stays swimming smoothly without flickering.
  g.keys.clear()
  g.x=-15.5 // h = 2 - 3.1 = -1.10
  run(g,.2)
  assert.equal(g.swimming,true,'Hysteresis keeps player swimming at -1.10m depth')

  // Turn east toward shore (yaw = -PI/2) and swim back into shallow water & dry beach.
  g.yaw=-Math.PI/2
  g.press('KeyW')
  run(g,3.5)
  assert.equal(g.swimming,false)
  assert.ok(g.swimBlend<.05,'swimBlend returns smoothly to 0 on shore')
  assert.ok(g.log.some(e=>e.key==='waterExit'),'Leaving deep water emits waterExit')
})

test('Weapon stows cleanly on deep water entry, locks combat/reload/switch, and restores cleanly on shore',()=>{
  const g=makeSim()
  placeOnGround(g,2,0,Math.PI/2)
  g.receive({id:'ak',count:30})
  g.receive({id:'usp',count:12})
  g.receive({id:'ammo',count:30})
  g.equip('ak')
  run(g,.8)
  // Fire one shot on dry land to confirm weapon works normally and can reload.
  g.tap=true;run(g,.05)
  assert.equal(g.ammo.ak,29)
  g.press('KeyR');run(g,.25)
  assert.ok(g.reload>0,'Reload active on dry land')
  g.ads=true

  // Enter deep water mid-reload and mid-ADS.
  g.x=-24 // h = -2.8
  run(g,.9)
  assert.equal(g.swimming,true)
  assert.ok(g.swimBlend>.95)
  assert.equal(g.reload,-1,'Swimming cancels active reload')
  assert.ok(g.aim<.01,'Swimming clears ADS')
  assert.equal(g.weapon,'ak','Active weapon slot is remembered while stowed')

  // Attempt firing, reloading, stabbing, and switching weapons while swimming — all cleanly blocked.
  const shotBefore=g.log.filter(e=>e.key==='shot').length
  g.trigger=true;g.tap=true;g.ads=true;g.press('KeyR');g.press('Digit3');g.press('Digit4');g.cycle(1)
  run(g,.5)
  assert.equal(g.ammo.ak,29,'Cannot spend ammo while swimming')
  assert.equal(g.log.filter(e=>e.key==='shot').length,shotBefore,'No gunshots emitted while swimming')
  assert.equal(g.reload,-1,'Cannot start reload while swimming')
  assert.equal(g.weapon,'ak','Cannot switch weapon while swimming')
  assert.ok(g.aim<.01,'Cannot ADS while swimming')

  // Return to dry shore: weapon re-draws cleanly and fires/reloads normally with zero stuck state.
  g.trigger=false;g.ads=false;g.keys.clear()
  g.x=2;g.y=g.land.height(2,0)+1.68
  run(g,1.1)
  assert.equal(g.swimming,false)
  assert.ok(g.swimBlend<.01,'swimBlend clears cleanly back to dry land')
  assert.equal(g.weapon,'ak','Original weapon restored')
  g.tap=true;run(g,.06)
  assert.equal(g.ammo.ak,28,'Weapon fires normally after emerging from swim')
  g.press('KeyR');run(g,.15)
  assert.ok(g.reload>0,'Reload works normally after emerging from swim')
})

test('Multi-state swimming: treading, forward breaststroke, sprint crawl, backward, strafe and stroke sync',()=>{
  const g=makeSim()
  placeOnGround(g,-28,0,0) // deep ocean (h = -3.6)
  run(g,1.0)
  assert.equal(g.swimming,true)
  assert.ok(g.swimBlend>.95)
  assert.ok(g.y>.44,'Player remains buoyant above surface')

  // 1. Idle treading water: calm scull cadence, emits swimTread, zero footsteps.
  g.log.length=0
  const phaseStart=g.swimPhase
  run(g,2.2)
  assert.ok(g.swimSpeed<.05)
  assert.ok(g.swimPhase!==phaseStart,'Stroke phase advances smoothly while treading')
  const treads=g.log.filter(e=>e.key==='swimTread')
  assert.ok(treads.length>=2,'Idle treading emits calm alternating scull cues')
  assert.ok(treads.some(e=>e.hit.side===-1)&&treads.some(e=>e.hit.side===1),'Treading alternates sides')
  assert.equal(g.log.filter(e=>e.key==='step').length,0,'No dry footsteps while swimming')

  // 2. Forward breaststroke (KeyW): steady speed, emits swimEntry & swimPull, surge pulses.
  g.log.length=0
  g.press('KeyW')
  let maxSurge=0
  for(let i=0;i<240;i++){
    g.step(1/120)
    if(g.swimSurge>maxSurge)maxSurge=g.swimSurge
  }
  const cruiseSpeed=Math.hypot(g.vx,g.vz)
  assert.ok(cruiseSpeed>2.2&&cruiseSpeed<3.2,'Forward breaststroke speed is natural ('+cruiseSpeed.toFixed(2)+' m/s)')
  assert.ok(maxSurge>.35,'Stroke pull drives forward swimSurge')
  assert.ok(g.log.some(e=>e.key==='swimPull'),'Forward swim emits swimPull')
  assert.ok(g.log.some(e=>e.key==='swimEntry'),'Forward swim emits swimEntry')
  assert.equal(g.log.filter(e=>e.key==='step').length,0)

  // 3. Sprint front-crawl (Shift + KeyW): faster speed, alternating left/right stroke cues.
  g.log.length=0
  g.press('ShiftLeft')
  run(g,2.2)
  const sprintSpeed=Math.hypot(g.vx,g.vz)
  assert.ok(g.swimSprint>.9,'swimSprint ramps smoothly to 1')
  assert.ok(sprintSpeed>cruiseSpeed+0.8,'Sprint crawl is notably faster than cruise ('+sprintSpeed.toFixed(2)+' vs '+cruiseSpeed.toFixed(2)+')')
  assert.ok(sprintSpeed<5.5,'Sprint crawl stays realistic and slower than dry-land sprint')
  const crawlPulls=g.log.filter(e=>e.key==='swimPull')
  const crawlEntries=g.log.filter(e=>e.key==='swimEntry')
  assert.ok(crawlPulls.some(e=>e.hit.side===-1)&&crawlPulls.some(e=>e.hit.side===1),'Sprint crawl alternates left & right pulls')
  assert.ok(crawlEntries.some(e=>e.hit.side===-1)&&crawlEntries.some(e=>e.hit.side===1),'Sprint crawl alternates left & right hand entries')

  // 4. Backward & strafe swimming + turning roll response.
  g.keys.clear()
  g.press('KeyS');g.press('KeyD')
  run(g,.9)
  assert.ok(g.swimForward<-.8,'Backward swim blends swimForward negative')
  assert.ok(g.swimStrafe>.8,'Strafe swim blends swimStrafe positive')
  assert.ok(g.roll<0,'Strafing/turning banks camera smoothly into turn')
})

test('Jump plunge into deep water scales impact, dips transiently, triggers submersion, and recovers cleanly',()=>{
  const g=makeSim()
  placeOnGround(g,-25,0,0)
  // Drop from 3.2 m above the water surface (like diving off a dock/rock).
  g.grounded=false;g.y=3.2;g.vy=-1.5
  g.log.length=0
  let peakDip=0,peakSub=0
  for(let i=0;i<300;i++){
    g.step(1/120)
    if(g.plungeDip>peakDip)peakDip=g.plungeDip
    if(g.submersion>peakSub)peakSub=g.submersion
  }
  const entry=g.log.find(e=>e.key==='waterEntry')
  assert.ok(entry&&entry.hit.plunge===true,'Plunging from air emits plunge waterEntry')
  assert.ok(entry.hit.speed>5,'Impact speed reflects fall velocity ('+entry.hit.speed.toFixed(2)+' m/s)')
  assert.ok(peakDip>.18,'Plunge creates brief buoyant camera dip ('+peakDip.toFixed(3)+' m)')
  assert.ok(peakSub>.25,'Plunge briefly triggers underwater acoustic submersion ('+peakSub.toFixed(2)+')')
  assert.ok(g.plungeDip<.02,'Plunge dip buoyantly recovers to surface')
  assert.ok(g.y>.44,'Player surfaces cleanly after plunge')
})

test('Real Blackpine coastline supports swimming and waveHeight is bounded and continuous',()=>{
  const g=makeSim(land)
  // Western ocean off the shoreline
  placeOnGround(g,-315,-278,0)
  run(g,1.2)
  assert.equal(g.swimming,true)
  assert.ok(g.waterDepth>2)
  assert.ok(g.swimBlend>.95)
  for(let t=0;t<10;t+=.25){
    const w=waveHeight(-315,-278,t)
    assert.ok(Number.isFinite(w)&&Math.abs(w)<=.185,'Ocean swell bounded within +/-0.185m')
  }
})
