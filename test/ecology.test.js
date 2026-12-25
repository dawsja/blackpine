import test from 'node:test'
import assert from 'node:assert/strict'
import {createEcology,NOISE_PROFILES,MIGRATION_CORRIDORS,NEVER,acousticRadius,perceptionProfile,lightExposure,
  chooseTarget,sectorAt,zoneAt,siteExposure,mayRaid,corridorPoint,corridorDistance,bearingTo} from '../src/wild/ecology.js'
import {dayLength,weatherAt} from '../src/wild/weather.js'
import {posts,playLimit,boundary,road} from '../src/wild/land.js'
import {compassBearing} from '../src/wild/bearing.js'

const {hypot,abs,min,max}=Math
const at=(hour,seed=91)=>weatherAt(((hour-8.25+24)%24)*dayLength/24,seed)
const noon=at(12),dusk=at(18.6),night=at(23.5)
const clearNight={day:0,night:1,rain:0,flash:0},storm={day:.6,night:0,rain:1,flash:0}
const close=(a,b,by=1e-9)=>assert.ok(abs(a-b)<=by,a+' is not '+b)

// Run a fresh valley up to a phase of its first migration.
function valley(options={}){
  const events=[],e=createEcology({seed:5,emit:(type,p)=>events.push({type,...p}),...options})
  const world={players:[{x:300,z:-200}],bases:[],weather:clearNight}
  const step=(seconds,each)=>{
    for(let i=0;i<seconds;i++){e.update(e.clock+1,world);if(each?.()===false)return}
  }
  const until=phase=>{
    if(e.nextMigrationAt-e.clock>400)e.update(e.nextMigrationAt-400,world)
    for(let i=0;i<2000&&e.activeMigration()?.phase!==phase;i++)step(1)
    assert.equal(e.activeMigration()?.phase,phase)
    return e.activeMigration()
  }
  return {e,events,world,step,until}
}
// A spot this far to the side of the corridor the pack is about to walk.
function beside(m,offset,share=.5){
  const c=MIGRATION_CORRIDORS.find(c=>c.id===m.corridor)
  let best=null
  for(const side of [1,-1])for(let k=share-.1;k<share+.1;k+=.01){
    const p=corridorPoint(c,c.length*k),x=p.x-p.dz*offset*side,z=p.z+p.dx*offset*side
    const miss=abs(corridorDistance(c,x,z)-offset)
    if(!best||miss<best.miss)best={x,z,miss}
  }
  assert.ok(best.miss<1)
  return {id:'home',x:best.x,z:best.z,halfX:4,halfZ:4}
}

// ---- Light and the time of day ----
test('Residents are sluggish by day, restless at dusk and quicker at night',()=>{
  const day=perceptionProfile(noon,{x:0,z:0},30)
  assert.deepEqual([day.speedScale,day.sightScale,day.hearScale],[.82,.72,.8])
  const between=perceptionProfile(dusk,{x:0,z:0},30)
  assert.deepEqual([between.speedScale,between.sightScale],[.96,.92])
  const dark=perceptionProfile(night,{x:0,z:0},30)
  assert.equal(dark.speedScale,1.16)
  assert.ok(dark.sightScale>between.sightScale&&dark.hearScale>between.hearScale)
  // Every minute of the day belongs to one of the three, and all of them occur.
  const seen=new Set()
  for(let h=0;h<24;h+=1/60)seen.add(perceptionProfile(at(h),null).phase)
  assert.deepEqual([...seen].sort(),['day','night','twilight'])
  assert.ok(perceptionProfile(noon,{sprint:1},20).spotted)
  assert.ok(!perceptionProfile(noon,{},18).spotted&&perceptionProfile(night,{},18).spotted)
})
test('Lights give a player away at night, red ones much less, and not at all by day',()=>{
  const bonus=(player,env,w=night)=>perceptionProfile(w,player,40,env).lightBonus
  const sources=[
    bonus({flashlight:true}),bonus({headlamp:'white'}),bonus({vehicle:{speed:0},lit:true}),
    bonus({},{exteriorFire:true}),bonus({},{stove:true,indoors:true})
  ]
  for(const b of sources)assert.ok(b>=22&&b<=45,b+' m')
  assert.equal(max(...sources),bonus({vehicle:{speed:0},lit:true}))
  close(bonus({headlamp:'red'}),bonus({headlamp:'white'})*.25)
  assert.ok(perceptionProfile(night,{headlamp:'white'},40).spotted)
  assert.ok(!perceptionProfile(night,{headlamp:'red'},40).spotted)
  assert.equal(bonus({headlamp:'off'}),0)
  // Without a headlamp the mode reads 'off'. The shoulder lamp still shows.
  assert.equal(bonus({headlampMode:'off',lit:true}),bonus({flashlight:true}))
  assert.equal(bonus({headlampMode:'red'}),bonus({headlamp:'red'}))
  assert.ok(bonus({flashlight:true},{shielded:true})<bonus({flashlight:true})*.5)
  for(const p of [{flashlight:true},{headlamp:'white'},{vehicle:{speed:0},lit:true}])assert.equal(bonus(p,{},noon),0)
  // The lamp the game has today: null is automatic, `lit` is what is drawn.
  assert.ok(bonus({lamp:null})>0&&bonus({lamp:true})>0)
  assert.equal(bonus({lamp:false}),0)
  assert.equal(bonus({lamp:null,lit:false}),0)
})
test('Shutters hide a stove completely, but not a fire burning outside',()=>{
  const inside={indoors:true,stove:true}
  assert.ok(perceptionProfile(night,{},35,{...inside,shuttered:false}).spotted)
  const sealed=perceptionProfile(night,{},35,{...inside,shuttered:true})
  assert.equal(sealed.lightBonus,0)
  assert.ok(!sealed.spotted)
  assert.equal(lightExposure({},{...inside,shuttered:true,exteriorFire:true}),36)
  assert.ok(lightExposure({},{fire:'blazing'})>lightExposure({},{fire:true,indoors:true}))
})

// ---- Sound ----
test('Every sound has its surveyed reach and priority',()=>{
  const table={crouchStep:[6,1],walkStep:[16,1],sprintStep:[30,2],chopAxe:[36,2],containerSearch:[10,1],tinAlarm:[28,2],
    bowShot:[10,1],wagonDrive:[26,3],jeepDrive:[38,3],pickupDrive:[52,4],carHorn:[95,5],flare:[55,4],pistolShot:[52,5],
    rifleShot:[82,5],generator:[42,3],chainsaw:[105,6],sawmill:[155,7]}
  assert.deepEqual(Object.fromEntries(Object.entries(NOISE_PROFILES).map(([k,p])=>[k,[p.radius,p.priority]])),table)
})
test('Heavy rain hides quiet work and thunder hides a well-timed shot',()=>{
  for(const kind of ['crouchStep','walkStep','sprintStep','chopAxe','containerSearch','wagonDrive','jeepDrive'])
    close(acousticRadius(kind,storm),NOISE_PROFILES[kind].radius*.58)
  for(const kind of ['rifleShot','carHorn','chainsaw','pickupDrive'])assert.equal(acousticRadius(kind,storm),NOISE_PROFILES[kind].radius)
  const drizzle=acousticRadius('chopAxe',{rain:.3})
  assert.ok(drizzle<36&&drizzle>36*.58)
  const bolt={rain:0,flash:.4}
  close(acousticRadius('rifleShot',bolt),82*.45)
  close(acousticRadius('chopAxe',bolt),36*.45)
  close(acousticRadius('chopAxe',{...storm,flash:.4}),36*.58*.45)
  assert.equal(acousticRadius('generator',bolt),42)
  close(acousticRadius('pistolShot',{rain:0,flash:0},3.4),52*.45)
  assert.equal(acousticRadius('pistolShot',{rain:0,flash:0},3.6),52)

  const e=createEcology()
  e.emitNoise('chopAxe',0,0,{weather:noon})
  assert.ok(e.strongestNoiseNear(30,0))
  e.updateNoises(5,storm)
  e.emitNoise('chopAxe',0,0)
  assert.equal(e.strongestNoiseNear(30,0),null)
  assert.ok(e.strongestNoiseNear(20,0))
})
test('In a real storm the masking ends 3.5 seconds after each bolt',()=>{
  const e=createEcology(),w={}
  let shot=0,masked=0,clear=0,last=null,struck=-1e9
  for(let t=0;t<3*dayLength;t+=.1){
    weatherAt(t,91,w)
    if(w.strike!==last){last=w.strike;struck=w.strike>=0?t-w.strikeAge:-1e9}
    e.updateNoises(t,w)
    if(t<shot)continue
    // Far enough apart that each shot is a sound of its own.
    shot=t+1
    const {radius}=e.emitNoise('rifleShot',0,0),age=t-struck
    if(age<3.4){close(radius,82*.45);masked++}
    else if(age>3.6&&w.flash<=.05){assert.equal(radius,82);clear++}
  }
  assert.ok(masked>10&&clear>1000,masked+' masked, '+clear+' clear')
})
test('A sound is somewhere to look, and stays where it was made',()=>{
  const e=createEcology()
  e.updateNoises(100,noon)
  const player={x:0,z:0}
  e.emitNoise('rifleShot',player.x,player.z,{by:0})
  const heard=e.strongestNoiseNear(60,0)
  assert.deepEqual([heard.x,heard.z,heard.priority,heard.lure],[0,0,5,false])
  assert.ok(heard.until>110)
  player.x=-70
  e.updateNoises(101,noon)
  assert.equal(e.strongestNoiseNear(60,0),null,'the shot itself is over')
  assert.deepEqual([heard.x,heard.z],[0,0])
  assert.equal(e.strongestNoiseNear(90,0),null)
  // A burst is one sound. Two flares thrown apart are two.
  for(let i=0;i<30;i++)e.emitNoise('rifleShot',i*.02,0,{by:0})
  assert.equal(e.noises.length,1)
  e.emitNoise('flare',40,0,{by:0});e.emitNoise('flare',-40,0,{by:0})
  assert.equal(e.noises.length,3)
  assert.equal(e.emitNoise('kazoo',0,0),null)
  // The loudest claim wins, then the nearest.
  assert.equal(e.strongestNoiseNear(45,0).kind,'rifleShot')
  e.updateNoises(103,noon)
  assert.equal(e.strongestNoiseNear(30,0).x,40)
})
test('A flare or a horn pulls the infected off a player who slips away quietly',()=>{
  for(const [kind,duration] of [['flare',35],['carHorn',10]]){
    const e=createEcology(),player={x:0,z:0,crouch:1}
    const pack=Array.from({length:6},(_,i)=>({x:22+i*2,z:i-3,startX:22,startZ:0}))
    e.updateNoises(0,clearNight)
    e.emitNoise('sprintStep',0,0,{by:0})
    for(const a of pack)assert.deepEqual([e.attend(a,player,hypot(a.x,a.z),false).x],[0],'they start toward the player')
    e.emitNoise(kind,60,0,{by:0,duration})
    const reached=new Set()
    for(let t=.2;t<duration;t+=.2){
      e.updateNoises(t,clearNight)
      player.x-=.35*.2*3
      e.emitNoise('crouchStep',player.x,player.z,{by:0})
      for(const a of pack){
        // They can still see the player's back from here. The lure wins anyway.
        const d=hypot(a.x-player.x,a.z-player.z),goal=e.attend(a,player,d,d<40)
        assert.equal(goal.kind,'noise');assert.equal(goal.x,60)
        const r=hypot(goal.x-a.x,goal.z-a.z)
        if(r>1.5){a.x+=(goal.x-a.x)/r*.4;a.z+=(goal.z-a.z)/r*.4}
        else reached.add(a)
      }
    }
    if(kind==='flare')assert.equal(reached.size,pack.length)
    assert.ok(pack.every(a=>a.x>40&&hypot(a.x-player.x,a.z-player.z)>40))
    // It burns out, they lose interest, and nobody remembers the player.
    e.updateNoises(duration+40,clearNight)
    for(const a of pack)assert.equal(e.attend(a,player,99,false),null)
  }
})
test('A lure does not help against someone looking you in the face',()=>{
  const flare={x:50,z:0,until:30,priority:4,lure:true},shot={...flare,priority:5,lure:false},me={x:0,z:0}
  assert.equal(chooseTarget(flare,me,9,true,1).kind,'player')
  assert.equal(chooseTarget(flare,me,25,true,1).kind,'noise')
  assert.equal(chooseTarget(shot,me,25,true,1).kind,'player')
  assert.equal(chooseTarget(shot,me,25,false,1).kind,'noise')
  assert.equal(chooseTarget(shot,me,25,false,31),null)
  assert.equal(chooseTarget(null,me,25,false,1),null)
})
test('Someone who finds nothing at the source gives up',()=>{
  const e=createEcology(),a={x:1,z:0}
  e.updateNoises(10,noon)
  e.emitNoise('rifleShot',0,0)
  assert.ok(e.attend(a,null,99,false))
  e.updateNoises(11,noon)
  assert.ok(e.attend(a,null,99,false))
  e.updateNoises(14,noon)
  assert.equal(e.attend(a,null,99,false),null)
})

// ---- Districts ----
test('Sectors follow the grid printed on the paper map',()=>{
  // The README sends players to the Pine Ridge intersection in I5.
  assert.equal(sectorAt(446,72),'I5')
  assert.equal(sectorAt(-399,-399),'A1')
  assert.equal(sectorAt(599,399),'J8')
  assert.equal(sectorAt(-1e4,1e4),'A8')
  assert.notEqual(sectorAt(-1,0),sectorAt(1,0))
  assert.deepEqual([[-130,-146],[155,-85],[158,207],[446,72],[posts[0].x,posts[0].z],[-222,143],[-31,264]].map(p=>zoneAt(...p)),
    ['city','town','village','ridge','camp','pier','forest'])
})
test('A cleared district stays quiet for more than a day, then refills one at a time',()=>{
  const e=createEcology()
  const died=1000,home={x:-89,z:-201}
  e.updateNoises(died,noon)
  assert.ok(e.canRespawnAt(home.x,home.z))
  assert.equal(e.respawnPressure(home.x,home.z),1)
  e.recordKill({...home,startX:home.x,startZ:home.z})
  for(const later of [.1,30,600,dayLength,1.4*dayLength])assert.equal(e.canRespawnAt(home.x,home.z,died+later),false,later+' s')
  assert.equal(e.respawnPressure(home.x,home.z),0)
  assert.equal(e.canRespawnAt(home.x,home.z,died+1.51*dayLength),true)
  // Next door was never touched.
  assert.equal(e.canRespawnAt(155,-85,died),true)

  // Clearing it thoroughly buys two days, and never more than that.
  e.reset({clock:died})
  for(let i=0;i<12;i++)e.recordKill({...home,startX:home.x,startZ:home.z})
  assert.equal(e.canRespawnAt(home.x,home.z,died+1.98*dayLength),false)
  let t=died+2.01*dayLength,back=0,first=t
  assert.equal(e.canRespawnAt(home.x,home.z,t),true)
  for(;back<12&&t<died+9*dayLength;t+=5)if(e.canRespawnAt(home.x,home.z,t)){
    e.recordReturn(home.x,home.z,t);back++
    if(back<12)assert.equal(e.canRespawnAt(home.x,home.z,t+20),false,'not two at once')
  }
  assert.equal(back,12)
  assert.ok(t-first>dayLength,'the last one takes more than a day longer')
  assert.equal(e.respawnPressure(home.x,home.z),1)
})
test('Luring residents out still empties their own district',()=>{
  const e=createEcology()
  e.recordKill({x:-20,z:-90,startX:-89,startZ:-201},null,50)
  assert.equal(e.canRespawnAt(-20,-90),false)
  assert.equal(e.canRespawnAt(-89,-201),false)
  assert.equal(e.districtStatus(-89,-201).kills,1)
})
test('Stragglers walk in along a road from outside the district',()=>{
  const e=createEcology()
  for(const [x,z] of [[-89,-201],[163,-85],[158,207],[446,45],[52,32],[-31,264]]){
    const p=e.stragglerEntry(x,z)
    assert.ok(p,'no way back to '+x+','+z)
    assert.ok(road(p.x,p.z)<4&&p.d>55)
    assert.notEqual(sectorAt(p.x,p.z),sectorAt(x,z))
    assert.deepEqual([p.homeX,p.homeZ],[x,z])
  }
  const seen=e.stragglerEntry(52,32),other=e.stragglerEntry(52,32,(x,z)=>hypot(x-seen.x,z-seen.z)>30)
  assert.ok(hypot(other.x-seen.x,other.z-seen.z)>30)
  assert.equal(e.stragglerEntry(52,32,()=>false),null)
})
test('Gunfire and machinery heat a district up, and it cools down again',()=>{
  const e=createEcology()
  e.updateNoises(0,noon)
  e.emitNoise('bowShot',158,207)
  assert.equal(e.districtHeat(158,207),0)
  for(let i=0;i<20;i++)e.emitNoise('rifleShot',158,207)
  const shots=e.districtHeat(158,207)
  assert.ok(shots>.3&&shots<=1)
  assert.equal(e.districtHeat('village'),shots)
  assert.equal(e.districtHeat(-89,-201),0)
  const run=(kind,seconds)=>{
    const f=createEcology()
    for(let t=0;t<seconds;t+=.5){f.updateNoises(t,noon);f.emitNoise(kind,0,0,{key:'machine'})}
    return f.districtHeat(0,0)
  }
  assert.ok(run('generator',300)>.05)
  assert.ok(run('chainsaw',300)>run('generator',300))
  assert.ok(run('sawmill',900)>.5)
  close(run('chainsaw',60),run('chainsaw',60))
  e.updateNoises(2*dayLength,noon)
  assert.ok(e.districtHeat(158,207)<shots*.1)
})

// ---- Migrations ----
test('The corridors follow real roads between the named places',()=>{
  const anchors={'port-to-coast':[[-130,-110],[56,110]],'coast-east':[[-180,125],[-50,118],[56,110],[158,96]],
    'link-corridor':[[-70,-146],[155,-85]],'logging-north':[[160,340],[158,207]]}
  assert.deepEqual(MIGRATION_CORRIDORS.map(c=>c.id),Object.keys(anchors))
  for(const c of MIGRATION_CORRIDORS){
    for(const [x,z] of anchors[c.id])assert.ok(corridorDistance(c,x,z)<10,c.id+' misses '+x+','+z)
    assert.deepEqual(c.waypoints[0].map(Math.round),c.stops[0].map(Math.round))
    for(let s=0;s<=c.length;s+=3){
      const {x,z}=corridorPoint(c,s)
      assert.ok(boundary(x,z)>20&&x>-playLimit)
      // Only the breach at the cordon crosses the woods to reach its track.
      if(c.id!=='logging-north'||s>40)assert.ok(road(x,z)<2,c.id+' leaves the road at '+x+','+z)
    }
  }
})
test('Migrations come around the fourth day and then every three to five days',()=>{
  const routes=new Set()
  for(let seed=0;seed<40;seed++){
    const arrivals=[],{e,world}=valley({seed,emit:(type,p)=>{
      if(type==='migration'&&p.change==='phase'&&p.phase==='transit'){arrivals.push(e.clock/dayLength);routes.add(p.corridor)}
    }})
    for(let t=0;t<14*dayLength;t+=20)e.update(t,world)
    assert.ok(arrivals[0]>=3.5&&arrivals[0]<4.53,'day '+arrivals[0])
    for(let i=1;i<arrivals.length;i++){
      const gap=arrivals[i]-arrivals[i-1]
      assert.ok(gap>2.97&&gap<5.03,'gap of '+gap)
    }
  }
  assert.equal(routes.size,MIGRATION_CORRIDORS.length)
})
test('A migration is announced, walks its corridor and thins out',()=>{
  const {e,events,world,step,until}=valley()
  assert.equal(e.activeMigration(),null)
  const warned=until('warning'),began=e.clock
  assert.ok(warned.birdsSilent&&warned.groans>0)
  assert.ok(warned.eta>=149&&warned.eta<=270)
  assert.equal(warned.radioMessage,null,'nobody has a radio')
  assert.equal(e.marchTarget(0),null)
  // Bearings agree with the compass: a player facing the pack reads the same.
  const [me]=world.players,start=MIGRATION_CORRIDORS.find(c=>c.id===warned.corridor).waypoints[0]
  const yaw=Math.atan2(-(start[0]-me.x),-(start[1]-me.z))
  close(warned.bearingDeg,compassBearing({yaw}),1e-6)
  assert.deepEqual([bearingTo({x:0,z:0},{x:0,z:-9}),bearingTo({x:0,z:0},{x:9,z:0}),bearingTo({x:0,z:0},{x:0,z:9})],[0,90,180])

  const c=MIGRATION_CORRIDORS.find(c=>c.id===warned.corridor)
  let m=until('transit')
  assert.ok(e.clock-began>=149&&e.clock-began<=271)
  const left=e.clock
  let last=m.progress,fastest=0
  step(400,()=>{
    const next=e.activeMigration()
    if(next.phase!=='transit')return false
    assert.ok(corridorDistance(c,next.x,next.z)<.01)
    assert.ok(next.progress>=last)
    fastest=max(fastest,hypot(next.x-m.x,next.z-m.z))
    // The column stays together and each has a place of their own.
    const spots=Array.from({length:next.size},(_,i)=>e.marchTarget(i))
    for(let i=0;i<spots.length;i++){
      assert.ok(hypot(spots[i].x-next.x,spots[i].z-next.z)<26)
      for(let j=0;j<i;j++)assert.ok(hypot(spots[i].x-spots[j].x,spots[i].z-spots[j].z)>.5)
    }
    last=next.progress;m=next
  })
  const walked=e.clock-left
  assert.ok(walked>165&&walked<=240,walked+' s')
  assert.ok(fastest<2.4)
  const thin=e.activeMigration()
  assert.deepEqual([thin.phase,thin.birdsSilent,thin.outcome],['dissipating',false,'passed'])
  step(50)
  const members=()=>Array.from({length:thin.size},(_,i)=>e.marchTarget(i)).filter(Boolean).length
  assert.ok(members()>0&&members()<thin.size)
  step(60)
  assert.equal(e.activeMigration(),null)
  assert.ok(e.nextMigrationAt-e.clock>2.5*dayLength)
  assert.deepEqual(events.filter(v=>v.change==='phase').map(v=>v.phase),['warning','transit','dissipating','idle'])
})
test('The warning reaches a radio, or whoever is nearest to a repaired relay',()=>{
  const {e,world,until}=valley()
  const relays=posts.map((p,i)=>({...p,powered:i===2}))
  world.relays=relays
  assert.equal(e.radioWarning({x:0,z:0,radio:true}),null,'nothing to report yet')
  const m=until('warning')
  const near=e.radioWarning({x:300,z:180}),far=e.radioWarning({x:20,z:-60})
  assert.equal(far,null)
  assert.match(near.text,/bearing \d{3}\b/)
  assert.ok(near.text.includes(m.from)&&near.text.includes(m.to))
  const carried=e.radioWarning({x:20,z:-60,radio:true})
  assert.ok(carried.static>near.static,'a relay is easier to make out')
  assert.ok(e.radioWarning({x:20,z:-60,bag:{count:id=>id==='radio'?1:0}}))
  assert.equal(e.activeMigration({x:300,z:180}).radioMessage,near.text)
  assert.notEqual(near.bearingDeg,carried.bearingDeg)
  until('transit')
  assert.equal(e.radioWarning({x:300,z:180}),null)
})
test('A dark, quiet cabin lets the pack walk by. Light or noise brings it to the door',()=>{
  const visit=(offset,change={},each)=>{
    const v=valley(),m=v.until('warning'),base={...beside(m,offset),shuttered:true,stove:true,...change}
    v.world.players=[{x:base.x,z:base.z,indoors:true,lamp:null}]
    v.world.bases=[base]
    v.until('transit')
    let closest=1e9,siege=false,arrived=1e9
    v.step(600,()=>{
      const now=v.e.activeMigration()
      if(now?.phase!=='transit')return false
      closest=min(closest,hypot(now.x-base.x,now.z-base.z))
      siege||=now.behavior==='siege'
      if(siege){
        arrived=min(arrived,hypot(now.x-base.x,now.z-base.z))
        const place=v.e.marchTarget(1)
        assert.ok(hypot(place.x-base.x,place.z-base.z)<12)
      }
      each?.(v.e,base,now)
    })
    assert.equal(v.e.activeMigration()?.phase,'dissipating')
    return {closest,siege,arrived,outcome:v.e.activeMigration().outcome}
  }
  for(const offset of [25,30,40]){
    const quiet=visit(offset)
    assert.equal(quiet.siege,false,'breached at '+offset+' m')
    assert.ok(abs(quiet.closest-offset)<2)
    assert.equal(quiet.outcome,'passed')
  }
  for(const change of [{shuttered:false},{exteriorFire:true},{generator:true}]){
    const loud=visit(30,change)
    assert.equal(loud.siege,true,JSON.stringify(change))
    assert.ok(loud.arrived<8)
    assert.equal(loud.outcome,'spent')
  }
  // Right across the road there is no hiding, and shooting ends the hiding.
  assert.equal(visit(8).siege,true)
  assert.equal(visit(35,{},(e,b)=>e.emitNoise('rifleShot',b.x,b.z,{by:0})).siege,true)
  // Walking about indoors is still quiet enough.
  assert.equal(visit(30,{},(e,b)=>e.emitNoise('walkStep',b.x,b.z,{by:0})).siege,false)
})
test('A siege loses interest once the base goes dark and silent',()=>{
  const v=valley(),m=v.until('warning'),base={...beside(m,30),shuttered:true,generator:true}
  v.world.bases=[base];v.world.players=[{x:base.x,z:base.z,indoors:true,lamp:false}]
  v.until('transit')
  v.step(400,()=>v.e.activeMigration().behavior!=='siege')
  assert.equal(v.e.activeMigration().site.id,'home')
  base.generator=false
  v.step(30)
  assert.equal(v.e.activeMigration().phase,'transit')
  v.step(15)
  assert.equal(v.e.activeMigration().outcome,'lost interest')
})
test('A flare, a horn or decoy gunfire draws the vanguard off the road, and it comes back',()=>{
  for(const [kind,options] of [['flare',{}],['carHorn',{duration:20}],['rifleShot',{}]]){
    const v=valley(),m=v.until('transit'),c=MIGRATION_CORRIDORS.find(c=>c.id===m.corridor)
    v.step(40)
    const from=v.e.activeMigration(),dir=corridorPoint(c,c.length*from.progress)
    const lure={x:from.x-dir.dz*40,z:from.z+dir.dx*40}
    v.e.emitNoise(kind,lure.x,lure.z,options)
    v.step(18)
    const now=v.e.activeMigration()
    assert.equal(now.behavior,'divert',kind)
    assert.ok(hypot(now.vanguard.x-lure.x,now.vanguard.z-lure.z)<14)
    assert.ok(corridorDistance(c,now.x,now.z)<.01,'the rest wait on the road')
    const van=v.e.marchTarget(0),rear=v.e.marchTarget(now.size-1)
    assert.ok(hypot(van.x-lure.x,van.z-lure.z)<18)
    assert.ok(corridorDistance(c,rear.x,rear.z)<4)
    v.step(90)
    assert.deepEqual([v.e.activeMigration().behavior,v.e.activeMigration().vanguard],['march',null])
  }
})
test('A flare keeps the pack off a noisy base while it burns',()=>{
  const run=flares=>{
    const v=valley(),m=v.until('warning'),base={...beside(m,30),generator:true}
    v.world.bases=[base];v.world.players=[{x:300,z:-200}]
    v.until('transit')
    const started=v.e.clock
    let at=0
    v.step(400,()=>{
      const now=v.e.activeMigration()
      if(now.phase!=='transit'||now.behavior==='siege'){at=v.e.clock-started;return false}
      const x=now.x+(now.x-base.x)*.3,z=now.z+(now.z-base.z)*.3
      if(flares&&hypot(now.x-base.x,now.z-base.z)<85){v.e.emitNoise('flare',x,z);flares--}
    })
    return {at,siege:v.e.activeMigration().behavior==='siege'}
  }
  const plain=run(0),lured=run(1)
  assert.ok(plain.siege)
  assert.ok(lured.at>plain.at+30)
})
test('Fighting the pack brings it to the fighter, and killing all of it ends the migration',()=>{
  const v=valley();v.until('transit');v.step(60)
  const m=v.e.activeMigration(),body=i=>({x:m.x+3,z:m.z,startX:400,startZ:-90,migrant:i})
  // An arrow from the trees goes unnoticed. A knife does not.
  v.e.recordKill(body(0),{x:m.x+45,z:m.z})
  assert.equal(v.e.activeMigration().behavior,'march')
  v.e.recordKill(body(1),{x:m.x+4,z:m.z})
  assert.equal(v.e.activeMigration().behavior,'divert')
  assert.equal(v.e.activeMigration().strength,m.size-2)
  assert.equal(v.e.canRespawnAt(400,-90),true,'a migrant does not empty the district its slot came from')
  assert.equal(v.e.canRespawnAt(m.x+3,m.z),false)
  for(let i=2;i<m.size;i++)v.e.recordKill(body(i))
  v.step(1)
  assert.deepEqual([v.e.activeMigration().phase,v.e.activeMigration().outcome],['dissipating','destroyed'])
})

// ---- Bases left alone ----
test('Nobody raids a quiet base while its owner is away',()=>{
  const {e,world}=valley(),away=[{x:300,z:-200}]
  const base={id:3,x:0,z:60,halfX:4,halfZ:4}
  world.bases=[base]
  e.update(100,world)
  assert.equal(e.canRaid(base,away),false)
  assert.equal(e.canRaid({...base,shuttered:true},away),false)
  assert.equal(e.canRaid({...base,stove:true},away),false,'embers in the stove are no invitation')
  assert.equal(e.canRaid({...base,generator:true},away),true)
  assert.equal(e.canRaid({...base,generator:{running:false}},away),false)
  assert.equal(e.canRaid({...base,exteriorFire:true},away),true)
  assert.equal(e.canRaid({...base,exteriorFire:{lit:false}},away),false)
  assert.equal(e.canRaid(base,[{x:2,z:61}]),true,'someone is home')
  const quiet=siteExposure(base,{players:away,weather:night})
  assert.ok(!mayRaid(quiet)&&!mayRaid(quiet,46)&&mayRaid(quiet,45))
})
test('A passing horde ignores a quiet empty base but comes for a running generator',()=>{
  const pass=(offset,change)=>{
    const v=valley(),m=v.until('warning'),base={...beside(m,offset),...change}
    v.world.bases=[base]
    let siege=false,raidable=false
    v.until('transit')
    v.step(500,()=>{
      siege||=v.e.activeMigration()?.behavior==='siege'
      raidable||=v.e.canRaid(base)
      return v.e.activeMigration()?.phase==='transit'
    })
    return {siege,raidable}
  }
  assert.deepEqual(pass(65,{}),{siege:false,raidable:false})
  assert.equal(pass(65,{generator:true}).siege,true)
  assert.equal(pass(65,{exteriorFire:true}).siege,true)
  assert.equal(pass(130,{generator:true}).siege,false,'out of earshot')
  // Inside 45 m an empty base is fair game, unless it was left shuttered.
  assert.equal(pass(35,{}).siege,true)
  assert.equal(pass(35,{shuttered:true}).siege,false)
})

// ---- Saving and the classic timer ----
test('A saved valley picks up exactly where it left off',()=>{
  const setup=()=>{
    const v=valley({seed:77}),m=v.until('warning')
    v.world.bases=[{...beside(m,30),generator:true}]
    v.world.players=[{x:v.world.bases[0].x,z:v.world.bases[0].z,indoors:true,lamp:false}]
    return v
  }
  const stops={
    idle:v=>{v.e.recordKill({x:-89,z:-201,startX:-70,startZ:-145})},
    warning:v=>v.step(30),
    march:v=>{v.until('transit');v.step(20)},
    divert:v=>{v.until('transit');v.step(12);const m=v.e.activeMigration();v.e.emitNoise('flare',m.x+25,m.z+10,{by:{id:2}});v.step(10)},
    siege:v=>{v.until('transit');v.step(300,()=>v.e.activeMigration().behavior!=='siege');v.step(5)},
    fading:v=>{v.until('dissipating');v.step(20)}
  }
  for(const [name,go] of Object.entries(stops)){
    const v=name==='idle'?valley({seed:77}):setup()
    v.step(5);v.e.emitNoise('rifleShot',158,207)
    go(v)
    const data=JSON.parse(JSON.stringify(v.e.save()))
    const again=createEcology({seed:1})
    assert.equal(again.load(data),true)
    assert.deepEqual(again.save(),data,name)
    // And it has the same future.
    const end=v.e.clock+900
    for(let t=v.e.clock+1;t<=end;t++){
      v.e.update(t,v.world);again.update(t,v.world)
      if(t%10===0)assert.deepEqual(again.activeMigration(),v.e.activeMigration(),name+' at '+t)
    }
    assert.deepEqual(again.save(),v.e.save())
    assert.equal(again.nextMigrationAt,v.e.nextMigrationAt)
  }
})
test('Cooldowns survive a save, and older or damaged saves start a calm valley',()=>{
  const e=createEcology()
  e.recordKill({x:-89,z:-201},null,500)
  const f=createEcology()
  f.load(JSON.parse(JSON.stringify(e.save())))
  assert.equal(f.canRespawnAt(-89,-201,500+dayLength),false)
  assert.equal(f.canRespawnAt(-89,-201,500+1.6*dayLength),true)
  for(const bad of [undefined,null,{},{version:1},{version:9,clock:4,nextAt:5}]){
    const g=createEcology()
    assert.equal(g.load(bad,20*dayLength),false)
    assert.equal(g.clock,20*dayLength)
    assert.ok(g.nextMigrationAt>=21*dayLength,'a long run is not ambushed on resume')
  }
  const torn={...e.save(),pack:{phase:'transit',corridor:'coast-east'},districts:[null,['A1'],['B2',{kills:'x'}]],noises:[null,{kind:'flare'}]}
  const h=createEcology()
  assert.equal(h.load(torn),true)
  assert.equal(h.activeMigration(),null)
  assert.ok(h.canRespawnAt(-89,-201)&&!h.noises.length)
  h.update(600,{players:[]})
})
test('A clock that skips ahead still gets the full warning',()=>{
  const {e,world}=valley()
  const due=e.nextMigrationAt
  e.update(due-1000,world)
  e.update(due-20,world)
  assert.equal(e.activeMigration().phase,'warning')
  // Resuming long after it was due does not drop the pack on the doorstep.
  const g=createEcology({seed:5}),data=g.save()
  g.load({...data,clock:due+500,nextAt:due})
  g.update(due+501,world)
  assert.equal(g.activeMigration().phase,'warning')
  assert.ok(g.activeMigration().eta>=149)
})
test('Classic mode keeps the arcade waves and leaves everything else out of it',()=>{
  const e=createEcology({mode:'classic'})
  assert.ok(e.classic)
  assert.equal(e.nextWaveAt(0),60)
  assert.equal(e.nextWaveAt(630),668)
  close(e.nextWaveAt(315),315+61.5)
  e.recordKill({x:0,z:60})
  assert.equal(e.canRespawnAt(0,60),true)
  assert.equal(e.canRaid({x:0,z:60},[]),true)
  assert.equal(e.update(9*dayLength,{weather:night,players:[]}),null)
  assert.equal(e.activeMigration(),null)
  assert.deepEqual([e.nextMigrationAt,e.perceptionProfile(night,{lit:true},10).speedScale,e.perceptionProfile(night,{lit:true},10).lightBonus],[NEVER,1,0])
  const back=createEcology()
  back.load(JSON.parse(JSON.stringify(e.save())))
  assert.equal(back.mode,'classic')
  // The other way round no wave is ever due, even after a trip through JSON.
  const survival=createEcology()
  assert.equal(survival.mode,'survival')
  assert.ok(JSON.parse(JSON.stringify({at:survival.nextWaveAt(0)})).at>1e6)
})
