import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createInfected} from '../src/wild/infected.js'
import {castRole,ROLES} from '../src/wild/infected-horde.js'
import {createLink,packHit,unpackShove} from '../src/wild/infected-link.js'
import {createEcology,NOISE_PROFILES} from '../src/wild/ecology.js'
import {SpatialGrid,Expedition} from '../src/wild/simulation.js'
import {hingedDoor} from '../src/wild/urban-doors.js'

const {hypot,abs,atan2,sin,cos,PI,min,max}=Math
const night={night:1,day:0,rain:0,flash:0},noon={night:0,day:1,rain:0,flash:0}
const degrees=n=>n*180/PI
const turned=a=>atan2(sin(a),cos(a))

// Level ground, one player at the origin and only the infected a test asks for.
function valley({mode='survival',weather=night,height=()=>2,decks}={}){
  const land={height},space=new SpatialGrid(),scene=new T.Scene(),events=[]
  decks?.(space)
  const s=new Expedition(land,space,(type,p)=>events.push({type,p,time:s.survived}),{worldMode:mode})
  Object.assign(s,{phase:'ground',x:0,z:0,y:3.68,yaw:0,doors:[],weather,lamp:false,lit:false})
  const infected=s.infected=createInfected(scene,land,space,(...a)=>s.emit(...a),undefined,{mode,seed:4})
  const {actors}=infected,used=new Set()
  const homes=actors.map(a=>[a.homeX,a.homeZ])
  const banish=()=>{for(const a of actors)if(!used.has(a))Object.assign(a,{x:560,z:-480,homeX:560,homeZ:-480,startX:560,startZ:-480,targetX:560,targetZ:-480})}
  function run(seconds,each){
    for(let i=0;i<Math.round(seconds*60);i++){
      s.time+=1/60;s.survived+=1/60;s.fireAge+=1/60
      infected.step(s,1/60)
      for(const d of s.doors)d.update(s.time)
      if(each?.(i)===false)return
    }
  }
  // Someone who really has this part in the valley, moved to where it is needed.
  function put(role,x,z,more){
    const a=actors.find(a=>a.role===role&&!a.subterranean&&!used.has(a))
    used.add(a)
    return Object.assign(a,{x,z,y:height(x,z),homeX:x,homeZ:z,startX:x,startZ:z,targetX:x,targetZ:z,seed:.5,
      yaw:atan2(s.x-x,s.z-z),walkAt:1e9,perceive:0,...more})
  }
  const heard=(type,a)=>events.filter(e=>e.type===type&&(!a||e.p.actor===a))
  const wall=(x,z,halfX,halfZ)=>space.add({x,y:2,z,h:4,halfX,halfZ})
  // Turn the player towards a body, or by an angle away from it.
  const look=(a,off=0)=>{s.yaw=atan2(-(a.x-s.x),-(a.z-s.z))+off}
  banish()
  return {s,land,space,scene,infected,actors,homes,eco:infected.ecology,events,run,put,heard,wall,look}
}
const gap=(a,p)=>hypot(a.x-p.x,a.z-p.z)
const bearing=(a,p)=>atan2(a.x-p.x,a.z-p.z)
const chest=(a,more)=>({object:a,x:a.x,y:a.y+1.2,z:a.z,...more})

// ---- Variants ----
test('A survival valley has stalkers, brutes and howlers in fixed shares, each with a body of its own',()=>{
  const {actors,infected}=valley(),n=actors.length
  const by=Object.groupBy(actors,a=>a.role),share=role=>by[role].length/n
  assert.deepEqual(Object.keys(by).sort(),[...ROLES].sort())
  assert.ok(abs(share('standard')-.68)<.03,'standard '+share('standard'))
  assert.ok(abs(share('stalker')-.14)<.02&&abs(share('brute')-.1)<.02&&abs(share('howler')-.08)<.02)
  const table={standard:[100,.96,1.06],stalker:[90,.94,1],brute:[240,1.18,1.26],howler:[80,.93,.99]}
  for(const a of actors){
    const [health,small,large]=table[a.role]
    assert.equal(a.maxHealth,health);assert.equal(a.health,health)
    assert.ok(a.scale>=small&&a.scale<=large,a.role+' '+a.scale)
    if(a.role==='brute')assert.ok(abs(a.scale-1.18-.08*a.seed)<1e-9)
    assert.ok(!a.stagger&&!a.shriek&&!a.stalking&&!a.crouched&&!a.hesitate&&!a.searching)
  }
  // Brutes keep to places with people in them.
  const settled=a=>['city','town','village','camp'].includes(a.zone)
  assert.ok(by.brute.filter(settled).length>=by.brute.length*.6)
  assert.ok(by.stalker.filter(a=>!settled(a)).length>by.stalker.length*.5)
  // The same parts for everyone, every time.
  const roles=actors.map(a=>a.role)
  infected.reset();assert.deepEqual(actors.map(a=>a.role),roles)
  assert.deepEqual(valley().actors.map(a=>a.role),roles)
})

test('A classic run only has ordinary residents, and changing the rules hands the parts out again',()=>{
  const {actors,infected,s}=valley({mode:'classic'})
  const plain=()=>actors.every(a=>a.role==='standard'&&a.maxHealth===100&&a.scale>=.952&&a.scale<=1.054&&!a.subterranean)
  assert.ok(plain()&&actors.every(a=>a.health===100))
  infected.reset();assert.ok(plain())
  s.setWorldMode('survival')
  const brute=actors.find(a=>a.role==='brute')
  assert.deepEqual([brute.maxHealth,brute.health],[240,240])
  brute.health=120
  s.setWorldMode('classic')
  assert.ok(plain());assert.equal(brute.health,50,'a wound stays as bad as it was')
  // Nobody in it thinks any harder than they used to.
  const v=valley({mode:'classic'}),a=v.put('standard',0,-20)
  v.s.torchLit=true;v.run(14)
  assert.ok(v.heard('zombieAttack',a).length>0)
  for(const type of ['stalkerHiss','bruteRoar','zombieHowl'])assert.equal(v.heard(type).length,0)
  assert.ok(!a.hesitateAt&&!a.sees&&!a.detour)
})

test('The deep end of the mine is inhabited when it has been dug, at the level of its own floors',()=>{
  // Three floors over deep water: the drift, the stope and the pump sump.
  const height=(x,z)=>x>270&&x<306&&z<-280&&z>-335?-7:2
  const floor=(space,x0,x1,z0,z1,y)=>space.add({x:(x0+x1)/2,z:(z0+z1)/2,y:y-.2,h:.2,halfX:(x1-x0)/2,halfZ:(z1-z0)/2,deck:true,roofOnly:true})
  const decks=space=>{
    floor(space,287.5,298,-327,-282,1.4);floor(space,279,287.5,-328,-307,1.4);floor(space,279,287.5,-307,-291,.65)
  }
  const fresh=mode=>{
    const v=valley({mode,height,decks})
    v.infected.reset()
    return v
  }
  const v=fresh('survival'),{s,actors,infected,run,eco}=v,den=actors.filter(a=>a.subterranean)
  const spots=[['stalker',292.5,-288.5,1.4],['stalker',283,-299,.65],['stalker',286.5,-310,1.4],['stalker',293,-316,1.4],['brute',288.5,-322.5,1.4]]
  assert.equal(den.length,5)
  for(const [role,x,z,y] of spots)
    assert.ok(den.some(a=>a.role===role&&hypot(a.x-x,a.z-z)<.01&&abs(a.y-y)<.01),role+' at '+x+','+z)
  // They pace their own chamber and nothing in the valley draws them out.
  Object.assign(s,{x:288,z:-245,y:3.68})
  run(75,i=>{
    if(i%600===0)eco.emitNoise('rifleShot',s.x,s.z)
    for(const a of den){
      const [,x,z,y]=spots.find(p=>hypot(p[1]-a.startX,p[2]-a.startZ)<.01)
      assert.ok(hypot(a.x-x,a.z-z)<=3.6,'strayed '+hypot(a.x-x,a.z-z))
      assert.ok(a.y>.6&&abs(a.y-y)<.8,'at '+a.y)
      assert.ok(!(a.alert>0))
    }
  })
  assert.ok(den.some(a=>hypot(a.x-a.startX,a.z-a.startZ)>.5),'they do move about')
  // Until somebody comes down with a lamp.
  Object.assign(s,{x:288.5,z:-315,y:3.08,lit:true})
  run(1.5)
  assert.ok(den.filter(a=>a.sees).length>=3)
  run(6);assert.ok(den.every(a=>a.y>.6))

  // Without the workings, or in a classic run, they live up in the valley.
  for(const other of [valley(),fresh('classic')]){
    assert.equal(other.actors.filter(a=>a.subterranean).length,0)
    assert.ok(other.homes.every(([x,z])=>!(x>279&&x<298&&z<-283&&z>-326)))
  }
  s.setWorldMode('classic')
  assert.ok(den.every(a=>!a.subterranean&&a.y===2&&a.x===a.valleyX))
})

// ---- Brutes ----
test('Light hits do not stop a brute. Heavy ones, head shots, buckshot and the scout do',()=>{
  const {infected,put}=valley(),a=put('brute',0,-8)
  const strike=(amount,more,actor=a)=>{
    Object.assign(actor,{health:actor.maxHealth,attack:.2,hurt:0,reaction:0,rest:1.4,stagger:0})
    infected.damage(chest(actor,more),amount)
    return actor.attack===0&&actor.hurt>0&&actor.reaction===1
  }
  for(const [amount,more] of [[43,{weapon:'ak'}],[57,{weapon:'knife'}],[64,{}]]){
    assert.equal(strike(amount,more),false,amount+' goes unnoticed')
    assert.deepEqual([a.attack,a.hurt,a.rest,a.reaction],[.2,0,1.4,.4])
    assert.equal(a.health,240-amount)
  }
  for(const [amount,more] of [[65,{}],[40,{head:true}],[23,{weapon:'shotgun'}],[50,{weapon:'scout'}],[30,{heavy:true}],[30,{counter:true}]])
    assert.equal(strike(amount,more),true,JSON.stringify({amount,...more}))
  assert.equal(strike(20,{},put('standard',4,-8)),true)
  a.health=240;assert.equal(infected.damage(chest(a),239),false)
  assert.equal(a.alive,true)
  assert.equal(infected.damage(chest(a),40),true)
})

test('A brute breaks doors two and a half times as fast and hits harder',()=>{
  const pound=role=>{
    const v=valley(),{s,scene,space,wall,run}=v
    const door=hingedDoor(scene,space,new T.MeshStandardMaterial(),{x:0,y:2.08,z:3,width:1.34})
    Object.assign(door,{integrity:270,boards:3});door.barricade(3)
    s.doors=[door]
    s.base={x:0,y:2,z:0,halfX:3,halfZ:3,door,doors:[door]}
    s.shelters={buildings:[s.base]}
    for(const i of [-1,1]){wall(i*1.835,3,1.165,.1);wall(i*2.94,0,.1,3)}
    wall(0,-3,3,.1)
    const blows=[],breach=s.breach
    s.breach=function(d,amount,actor){blows.push([d,amount,actor]);return breach.call(this,d,amount,actor)}
    const a=v.put(role,0,4.6)
    run(9,()=>{Object.assign(a,{alert:9,pursuit:true,targetX:0,targetZ:0,tracking:true,lastSeenX:0,lastSeenZ:0,trackUntil:1e9})})
    assert.ok(blows.length>=2,role+' pounds the door')
    assert.ok(blows.every(([d,,actor])=>d===door&&actor===a))
    return blows[0][1]
  }
  assert.equal(pound('standard'),11);assert.equal(pound('brute'),28)

  const {put,run,heard}=valley(),a=put('brute',0,-7)
  run(7)
  const [blow]=heard('zombieAttack',a)
  assert.equal(blow.p.amount,22+Math.floor(8*a.seed))
  assert.deepEqual([blow.p.heavy,blow.p.knockback],[true,1])
  assert.equal(heard('bruteRoar',a).length,1,'one roar when it finds its prey')
  assert.ok(heard('bruteRoar',a)[0].time<blow.time)
  const plain=valley(),b=plain.put('standard',0,-7)
  plain.run(7)
  const hit=plain.heard('zombieAttack',b)[0].p
  assert.equal(hit.amount,12+Math.floor(7*b.seed));assert.ok(!('heavy' in hit)&&!('knockback' in hit))
})

// ---- Stalkers ----
test('A stalker creeps round the side in a crouch and breaks cover once the player looks away',()=>{
  const {s,put,run,heard,look}=valley(),a=put('stalker',0,-27)
  s.lit=true
  // Looking its way, but not straight at it.
  look(a,.75)
  run(.4)
  assert.equal(a.stalking,true)
  const from=bearing(a,s),start=gap(a,s)
  let speed=0
  run(5,()=>{look(a,.75);speed=max(speed,a.speed);assert.ok(a.stalking)})
  assert.equal(a.crouched,1)
  assert.ok(abs(degrees(turned(bearing(a,s)-from)))>10,'moves round: '+degrees(turned(bearing(a,s)-from)))
  assert.ok(gap(a,s)>11&&gap(a,s)<=start+1)
  assert.ok(abs(degrees(a.flank))>=54.9&&abs(degrees(a.flank))<=85.1)
  const top=(1.61+a.seed*1.31)*a.hustle
  assert.ok(speed<top*.66,'slow: '+speed)
  assert.equal(heard('stalkerHiss').length,0);assert.equal(heard('zombieGrowl').length,0,'and quiet')
  look(a,PI)
  run(.5)
  const [hiss]=heard('stalkerHiss',a)
  assert.ok(hiss&&Number.isFinite(hiss.p.x+hiss.p.y+hiss.p.z))
  assert.equal(a.stalking,false)
  const before=gap(a,s)
  let fastest=0
  run(3,()=>{fastest=max(fastest,a.speed)})
  assert.ok(fastest>top*1.2,'sprints: '+fastest+' over '+top)
  assert.ok(before-gap(a,s)>7);assert.ok(a.crouched<.05)
  assert.equal(heard('stalkerHiss').length,1)
})

test('A stalker caught in the light freezes or ducks aside, and one within reach attacks at once',()=>{
  let held=0,ducked=0
  for(let i=0;i<8;i++){
    const {s,put,run,look,heard}=valley(),a=put('stalker',0,-22,{seed:i/8})
    s.torchLit=true;look(a,.8);run(1.5+i*.21,()=>look(a,.8))
    assert.ok(a.stalking&&!a.freeze)
    look(a);run(.25,()=>look(a))
    assert.ok(a.freeze>.9&&a.freeze<=2.2,'for '+a.freeze)
    run(.35,()=>look(a))
    const at=[a.x,a.z],from=gap(a,s)
    run(.5,()=>look(a))
    const moved=hypot(a.x-at[0],a.z-at[1])
    assert.ok(a.stalking&&a.crouched>.95&&heard('stalkerHiss').length===0)
    assert.ok(moved<.5,'moved '+moved)
    if(a.duck){ducked++;assert.ok(gap(a,s)>from-.1,'not closer')}
    else{held++;assert.ok(moved<.06)}
  }
  assert.ok(held&&ducked,held+' froze, '+ducked+' ducked')
  // Being stared at in the dark, without a light, tells the player nothing.
  const dark=valley(),b=dark.put('stalker',0,-18)
  dark.look(b);dark.run(1.6,()=>dark.look(b))
  assert.ok(b.stalking&&!b.freeze)
  // Walking up to it is a mistake.
  const {s,put,run,look,heard}=valley(),a=put('stalker',0,-20)
  s.lit=true;look(a,.8);run(1,()=>look(a,.8));assert.ok(a.stalking)
  s.z=a.z+9;s.x=a.x;run(.4,()=>look(a))
  assert.ok(!a.stalking&&heard('stalkerHiss',a).length===1)
})

test('A stalker in a lit street by day simply gives chase',()=>{
  const {s,put,run,look}=valley({weather:noon})
  Object.assign(s,{x:-120,z:-140,sprint:1})
  const a=put('stalker',-120,-162)
  look(a,.8);run(1,()=>look(a,.8))
  assert.ok(a.sees&&!a.stalking)
})

// ---- Howlers ----
test('A howler stops to scream, is heard by the valley and sends the others after the player',()=>{
  const {s,put,run,heard,eco}=valley(),a=put('howler',0,-24)
  s.lit=true
  const near=[put('standard',30,-70),put('standard',-40,-60)],far=put('standard',60,-110),busy=put('brute',12,-80,{migrant:3})
  eco.marchTarget=i=>i===3?{x:12,z:-80,behavior:'march'}:null
  const still=[a.x,a.z],shriek=[]
  let noise=null
  run(1.6,()=>{
    shriek.push(a.shriek)
    if(a.shriek)assert.ok(hypot(a.x-still[0],a.z-still[1])<.3,'it stands still')
    noise??=eco.noises.find(n=>n.kind==='howlerShriek')??null
  })
  const top=max(...shriek)
  assert.ok(top>.95&&top<=1);assert.equal(shriek.at(-1),0)
  const length=shriek.filter(Boolean).length/60
  assert.ok(abs(length-1.35)<.06,length+' s')
  const howls=heard('zombieHowl',a)
  assert.equal(howls.length,1);assert.ok(hypot(howls[0].p.x-still[0],howls[0].p.z-still[1])<.3)
  assert.deepEqual([noise.x,noise.z,noise.radius,noise.priority],[howls[0].p.x,howls[0].p.z,85,7])
  for(const o of near){
    assert.ok(o.pursuit&&o.alert>0,'rallied')
    assert.ok(hypot(o.targetX-s.x,o.targetZ-s.z)<.5,'to the player, not to the howler')
  }
  assert.ok(!far.tracking);assert.ok(!busy.tracking,'a pack on the road has its own way to go')
  const [b]=near,left=gap(b,s)
  run(6);assert.ok(gap(b,s)<left-8,'and they come')
  // Once in eighteen seconds at most.
  s.x=a.x;s.z=a.z+20;run(8)
  assert.equal(heard('zombieHowl',a).length,1)
  s.x=a.x;s.z=a.z+20;run(4,()=>{s.x=a.x;s.z=a.z+20})
  assert.equal(heard('zombieHowl',a).length,2)
})

test('Howlers see further, but not from every distance worth a scream',()=>{
  const spot=(role,d)=>{
    const v=valley();v.s.lamp=false
    const a=v.put(role,0,-d);v.run(.5)
    return a
  }
  assert.ok(!spot('standard',25).sees);assert.ok(spot('howler',25).sees)
  const close=spot('howler',9)
  assert.ok(close.sees&&!close.howl)
  // A shove shuts it up before the others hear anything.
  const {infected,put,run,heard}=valley(),a=put('howler',0,-20)
  run(.6,()=>a.howl>0?false:undefined);assert.ok(a.howl>0)
  infected.stagger(a,0,-1);run(2)
  assert.equal(heard('zombieHowl').length,0);assert.equal(a.shriek,0)
})

test('The shriek is a sound like any other, by name, and stays out of the survey',()=>{
  const {radius,priority,duration,lure}=NOISE_PROFILES.howlerShriek
  assert.deepEqual([radius,priority,duration,lure],[85,7,5,false])
  assert.ok(!Object.keys(NOISE_PROFILES).includes('howlerShriek'))
  const eco=createEcology()
  eco.emitNoise('howlerShriek',10,0)
  assert.equal(eco.strongestNoiseNear(80,0)?.kind,'howlerShriek')
  const again=createEcology();again.load(JSON.parse(JSON.stringify(eco.save())))
  assert.equal(again.noises[0].kind,'howlerShriek')
  eco.updateNoises(5.1);assert.equal(eco.noises.length,0)
})

// ---- Packs ----
test('A pack fans out on both sides of its leader instead of queueing up',()=>{
  const {s,put,run}=valley()
  s.lit=true
  const pack=[0,1,2,3,4].map(i=>put('standard',i*.05,-15-i*1.6,{seed:.5}))
  const spread=()=>{const l=bearing(pack[0],s);return pack.map(a=>degrees(turned(bearing(a,s)-l)))}
  assert.ok(spread().every(n=>abs(n)<1),'they start in single file')
  run(.5)
  assert.equal(pack[0].flank,0)
  assert.deepEqual(pack.slice(1).map(a=>Math.round(degrees(a.flank))),[42,-42,65,-65])
  const ways=pack.slice(1).map(a=>[a.wayX,a.wayZ])
  for(let i=0;i<ways.length;i++)for(let j=0;j<i;j++)assert.ok(hypot(ways[i][0]-ways[j][0],ways[i][1]-ways[j][1])>1)
  let widest=0
  run(5.5,()=>{
    const at=spread()
    widest=max(widest,max(...at)-min(...at))
  })
  assert.ok(widest>60,'an arc of '+widest)
  const sides=pack.slice(1).map(a=>Math.sign(turned(bearing(a,s)-bearing(pack[0],s))))
  assert.ok(sides.includes(1)&&sides.includes(-1))
  run(3.5);assert.ok(pack.filter(a=>gap(a,s)<3).length>=3,'and they still arrive')
  // Alone there is nobody to go round.
  const one=valley(),a=one.put('standard',0,-15)
  one.run(2.5);assert.ok(!a.flank&&abs(a.x)<.05)
})

test('Nobody walks into a wall to get round the side',()=>{
  const {s,put,run,wall,heard}=valley()
  s.lit=true
  wall(-1.7,-10,.1,9);wall(1.7,-10,.1,9)
  const pack=[0,1,2].map(i=>put('standard',0,-14-i*1.4))
  run(11,()=>{for(const a of pack)if(a.z< -2&&a.z> -19)assert.ok(abs(a.x)<1.35,'in the alley')})
  assert.ok(heard('zombieAttack').length>0)
})

// ---- Fire ----
test('Fire makes them circle for a moment before they come in. A brute walks straight through',()=>{
  const approach=(role,prepare)=>{
    const v=valley(),a=v.put(role,0,-9),{s}=v
    prepare(v)
    let first=0,longest=0,near=9,far=0,arc=0,from=null,again=0
    v.run(9,()=>{
      if(a.hesitate>0){
        first||=s.survived;from??=bearing(a,s)
        longest=max(longest,a.hesitate)
        if(s.survived-first>.9&&s.survived-first<1.4){near=min(near,gap(a,s));far=max(far,gap(a,s))}
        arc=max(arc,abs(turned(bearing(a,s)-from)))
        if(s.survived-first>3)again++
        assert.ok(!(a.attack>0),'no lunge while it hangs back')
      }
    })
    const bite=v.heard('zombieAttack',a)[0]
    return {a,first,longest,near,far,arc,again,bite:bite?.time??Infinity}
  }
  const plain=approach('standard',()=>{})
  assert.equal(plain.first,0)
  const fires={
    torch:({s})=>{s.torchLit=true},
    flare:({s,eco})=>eco.emitNoise('flare',.4,.3,{key:'flare:1',duration:30}),
    campfire:({s})=>{s.build={activeEmitters:()=>({fires:[{x:1,y:2,z:.8}],generators:[],floodlights:[]})}}
  }
  for(const [name,light] of Object.entries(fires)){
    const shy=approach('standard',light)
    assert.ok(shy.first>0,name+' gives it pause')
    assert.ok(shy.longest>1.3&&shy.longest<=2.4,name+' for '+shy.longest)
    assert.ok(shy.near>2.6&&shy.far<5.6,name+' at '+shy.near+' to '+shy.far)
    assert.ok(degrees(shy.arc)>8,name+' round by '+degrees(shy.arc))
    assert.ok(shy.bite>plain.bite+.7&&shy.bite<Infinity,name+': then it comes in')
    assert.equal(shy.again,0,name+': not twice within eight seconds')
    const bold=approach('brute',light)
    assert.equal(bold.first,0,'a brute minds no '+name);assert.ok(bold.bite<Infinity)
  }
  // Holding a torch in its face from the start does not keep it from biting.
  const v=valley();v.s.torchLit=true
  const a=v.put('standard',0,-1.2);v.run(1.5)
  assert.ok(v.heard('zombieAttack',a).length>0)
})

// ---- Searching ----
test('Out of sight, they go to where the player was last seen and look about before giving up',()=>{
  const {s,put,run,wall,events}=valley(),a=put('standard',0,-14)
  s.lit=true;run(1);assert.ok(a.sees&&a.pursuit)
  // Slip behind a long wall and stay there without a sound.
  wall(0,6,30,.1)
  Object.assign(s,{z:7.4,crouch:1,lit:false})
  run(.3)
  assert.ok(!a.sees&&a.tracking)
  assert.deepEqual([a.lastSeenX,a.lastSeenZ],[0,7.4])
  // Say it was over here, where there is room to stand.
  a.lastSeenZ=0;assert.equal(a.searchTime,5)
  let began=0,ended=0,most=0,least=0,moved=0,at=null,turns=0,last=0
  run(16,()=>{
    if(a.searching){
      if(!began){began=s.survived;at=[a.x,a.z];assert.ok(hypot(a.x,a.z)<1.85,'on the spot')}
      const off=turned(a.yaw-a.searchYaw)
      if(off*last<0)turns++
      last=off||last
      most=max(most,off);least=min(least,off);moved=max(moved,hypot(a.x-at[0],a.z-at[1]))
    }else if(began)ended||=s.survived
  })
  assert.ok(began,'it searches')
  assert.ok(abs(ended-began-4.5)<.1,'for '+(ended-began)+' s')
  assert.ok(abs(most-1.1)<.05&&abs(least+1.1)<.05,least+' to '+most);assert.ok(turns>=2)
  assert.ok(moved<.4)
  assert.ok(!a.pursuit&&!a.tracking&&!a.searching&&a.alert===0,'and gives up')
  assert.ok(events.every(e=>e.type!=='zombieAttack'))
})

test('Somebody found during the search is chased again at once',()=>{
  const {s,put,run,wall,heard}=valley(),a=put('standard',0,-14)
  s.lit=true;run(1)
  wall(0,6,30,.1);Object.assign(s,{z:7.4,crouch:1});run(.3);a.lastSeenZ=0
  run(12,()=>a.searching?false:undefined)
  assert.ok(a.searching)
  run(.6);Object.assign(s,{x:3,z:4,crouch:0});run(.4)
  assert.ok(!a.searching&&!a.tracking&&a.sees&&a.pursuit)
  run(5);assert.ok(heard('zombieAttack',a).length>0)
})

test('A flare still makes them forget whoever they were looking for',()=>{
  const {s,put,run,wall,eco}=valley(),a=put('standard',0,-14)
  s.lit=true;run(1)
  wall(0,6,30,.1);Object.assign(s,{z:7.4,crouch:1,lit:false});run(.3);a.lastSeenZ=0
  assert.ok(a.tracking)
  eco.emitNoise('flare',-22,-16,{key:'flare:9',duration:30});run(.4)
  assert.ok(!a.tracking&&hypot(a.targetX+22,a.targetZ+16)<2.5)
})

test('A fresh body is worth one look, an old one is not',()=>{
  const {s,put,run}=valley()
  Object.assign(s,{x:0,z:60,crouch:1})
  const a=put('standard',0,-10),body=put('standard',7,-13)
  Object.assign(body,{alive:false,deadFor:4,health:0})
  run(.4)
  assert.ok(a.alert>1.5&&a.pursuit);assert.deepEqual([a.targetX,a.targetZ],[body.x,body.z])
  const from=gap(a,body)
  run(2.4)
  assert.ok(gap(a,body)<from-.8);assert.equal(a.alert,0)
  run(3);assert.equal(a.alert,0,'only once')
  const old=valley();Object.assign(old.s,{x:0,z:60,crouch:1})
  const b=old.put('standard',0,-10)
  Object.assign(old.put('standard',7,-13),{alive:false,deadFor:46,health:0})
  Object.assign(old.put('standard',-9,-20),{alive:false,deadFor:2,health:0})
  old.run(1);assert.ok(!(b.alert>0))
})

// ---- Stagger ----
test('A shove cancels the attack, throws the body back and keeps it from walking or striking',()=>{
  for(const mode of ['classic','survival']){
    const {infected,put,run,heard}=valley({mode}),a=put('standard',0,-1.2)
    run(2,()=>a.attack>.1&&a.attack<.4?false:undefined)
    assert.ok(a.attack>0)
    const bites=heard('zombieAttack').length,z=a.z
    a.attackDoor={}
    assert.equal(infected.stagger(a,0,-1,1.5,1.1),true)
    assert.deepEqual([a.stagger,a.attack,a.attackDoor,a.reaction],[1.5,0,null,1])
    assert.ok(a.hurt>=.35&&a.rest>=1.85)
    assert.ok(a.pushX===0&&abs(a.pushZ+1.1*3.8)<1e-9)
    const [told]=heard('zombieStagger',a)
    assert.ok(told&&Number.isFinite(told.p.x+told.p.y+told.p.z))
    let last=a.z,step=1
    run(.3,()=>{
      const moved=last-a.z
      assert.ok(moved>=-1e-9&&moved<=step+1e-9,'slower and slower')
      last=a.z;step=moved||step
    })
    const slid=z-a.z
    assert.ok(slid>.45&&slid<.75,mode+' slid '+slid)
    assert.equal(a.pushFor,0)
    const at=a.z
    run(1.15,()=>{assert.ok(!a.attack&&a.stagger>0);assert.ok(a.z<=at+1e-6,'no step forward')})
    assert.equal(heard('zombieAttack').length,bites)
    run(3);assert.ok(!a.stagger&&heard('zombieAttack').length>bites,'and then it is back')
  }
})

test('Nobody is knocked through a wall, off the edge of the land or back to life',()=>{
  const {infected,put,run,wall}=valley(),a=put('standard',0,-2)
  wall(0,-2.9,6,.1)
  for(const force of [1.1,4,50]){
    Object.assign(a,{x:0,z:-2.2});infected.stagger(a,0,-1,1.5,force)
    run(.4,()=>assert.ok(a.z>-2.52,'at '+a.z))
  }
  // Slides along it instead.
  Object.assign(a,{x:0,z:-2.4});infected.stagger(a,.7,-.7);run(.4)
  assert.ok(a.x>.2&&a.z>-2.52)
  assert.equal(infected.stagger(a,NaN,0),false);assert.equal(infected.stagger(null,0,1),false);assert.equal(infected.stagger(a,1,0,0),false)
  a.stagger=0;infected.stagger(a,0,0,1.2)
  assert.ok(a.stagger===1.2&&a.pushFor===0&&Number.isFinite(a.pushX))
  infected.damage(chest(a),500);assert.equal(infected.stagger(a,0,1),false)
  const cliff=valley({height:(x,z)=>z<-4?-3:2}),b=cliff.put('standard',0,-3.6)
  cliff.infected.stagger(b,0,-1,1.5,4);cliff.run(.4)
  assert.ok(b.z>=-4.01&&b.y>1.9)
})

test('A staggered body takes hits cleanly and a numbered counter multiplies them',()=>{
  const {infected,put}=valley(),a=put('brute',0,-3)
  infected.stagger(a,0,-1,2)
  infected.damage(chest(a),40)
  assert.equal(a.health,200);assert.equal(a.stagger,2);assert.ok(a.rest>=2.35&&a.hurt>=.35,'a jab does not shorten it')
  infected.damage(chest(a,{counter:2,heavy:true}),40);assert.equal(a.health,120)
  infected.damage(chest(a,{counter:true}),20);assert.equal(a.health,100,'a flag leaves the sum to the caller')
  a.stagger=0
  infected.damage(chest(a,{counter:2}),20);assert.equal(a.health,80,'no opening, no bonus')
  // A shove can ride along with the hit or come alone.
  infected.damage(chest(a,{stagger:1.2,push:[.8,0]}),10)
  assert.equal(a.health,70);assert.equal(a.stagger,1.2);assert.ok(abs(a.pushX-.8*3.8)<1e-9)
  a.stagger=0
  assert.equal(infected.damage(chest(a,{stagger:.9,push:[0,1.1]}),0),false)
  assert.equal(a.health,70);assert.equal(a.stagger,.9);assert.ok(abs(a.pushZ-1.1*3.8)<1e-9)
})

// ---- Squads ----
function pair(){
  const host=valley(),guest=valley(),{link}=guest.infected
  link.remote=true
  const sync=()=>link.receive(host.infected.link.report(host.s,[host.s]),[guest.s])
  // What the host makes of a packed hit, see `hit` in coop.js.
  link.send=data=>{
    const {a,p,d,n,w}=JSON.parse(JSON.stringify(data)),at=k=>({x:k[0],y:k[1],z:k[2]})
    host.infected.damage({object:host.actors[a],...at(p),normal:at(d),weapon:w,...unpackShove(JSON.parse(JSON.stringify(data)))},n)
  }
  return {host,guest,sync,twin:a=>guest.actors[a.id]}
}

test('Guests see the same parts, health and moods as the host, and hear each cry once',()=>{
  const {host,guest,sync,twin}=pair()
  const brute=host.put('brute',3,-9),howler=host.put('howler',-3,-9),stalker=host.put('stalker',0,-20)
  sync()
  for(const a of host.actors.filter(a=>twin(a).net)){
    const b=twin(a)
    assert.equal(b.role,a.role);assert.equal(b.maxHealth,a.maxHealth);assert.equal(b.health,a.health)
  }
  assert.equal(twin(brute).health,240)
  brute.health=171.3;sync();assert.equal(twin(brute).health,172)
  // Even when the guest took it for somebody else.
  castRole(twin(brute),'standard');twin(brute).health=100;sync()
  assert.deepEqual([twin(brute).role,twin(brute).maxHealth,twin(brute).health],['brute',240,172]);assert.ok(twin(brute).scale>1.17)

  howler.shriek=.2;sync();assert.ok(abs(twin(howler).shriek-.2)<.07)
  assert.equal(guest.heard('zombieHowl').length,0)
  howler.shriek=1;twin(howler).shriek=0;sync();sync()
  assert.equal(twin(howler).shriek,1);assert.equal(guest.heard('zombieHowl').length,1)
  howler.shriek=0;sync();assert.equal(twin(howler).shriek,0)

  Object.assign(stalker,{stalking:true,pursuit:true});sync();assert.equal(twin(stalker).stalking,true)
  guest.run(1);assert.equal(twin(stalker).crouched,1)
  Object.assign(stalker,{stalking:false,ambush:5});sync();sync()
  assert.equal(twin(stalker).stalking,false);assert.equal(guest.heard('stalkerHiss').length,1)
  stalker.ambush=0;stalker.hesitate=1;sync();assert.ok(twin(stalker).hesitate>0)
  stalker.hesitate=0;stalker.searching=true;sync();assert.ok(!twin(stalker).hesitate&&twin(stalker).searching)

  host.infected.stagger(brute,0,-1,1.5);sync();sync()
  assert.ok(twin(brute).stagger>0&&twin(brute).attack===0);assert.equal(guest.heard('zombieStagger').length,1)
  brute.stagger=0;sync();guest.run(.4);assert.ok(!twin(brute).stagger)
  // The dead are not in the middle of anything.
  Object.assign(howler,{shriek:.8});host.infected.damage(chest(howler),500);sync()
  assert.ok(!twin(howler).alive&&!twin(howler).shriek)
})

test('A guest can shove one too: at once on their own screen, and then for everybody',()=>{
  const {host,guest,sync,twin}=pair(),a=host.put('standard',0,-3)
  sync();guest.run(.2)
  const b=twin(a),z=b.z
  assert.equal(guest.infected.stagger(b,0,-1,1.4,1.1),true)
  assert.ok(b.stagger===1.4&&guest.heard('zombieStagger').length===1)
  assert.ok(abs(a.stagger-1.4)<1e-9&&abs(a.pushZ+1.1*3.8)<1e-9,'the host has it')
  assert.equal(host.heard('zombieStagger',a).length,1)
  // An older report must not stand it up again.
  a.stagger=0;sync();assert.ok(b.stagger>1);a.stagger=1.4
  for(let i=0;i<18;i++){host.run(1/60);guest.run(1/60);if(i%5===4)sync()}
  assert.ok(z-b.z>.4,'it stumbles back');assert.ok(abs(a.z-b.z)<.15,a.z+' / '+b.z)
  assert.equal(guest.heard('zombieStagger').length,1)
  // With damage in the same blow, and on a brute.
  const c=host.put('brute',6,-3);sync()
  guest.infected.damage(chest(twin(c),{normal:{x:0,y:0,z:1},stagger:1,push:[0,-1],weapon:'knife'}),30)
  assert.ok(twin(c).stagger===1&&c.stagger===1&&c.health===210&&twin(c).health===210)
  // A light hit does not stop it on either side.
  Object.assign(c,{stagger:0,attack:.2,hurt:0});Object.assign(twin(c),{stagger:0,attack:.2,hurt:0,heldUntil:0})
  guest.infected.damage(chest(twin(c),{normal:{x:0,y:0,z:1},weapon:'ak'}),40)
  assert.deepEqual([c.attack,twin(c).attack,c.hurt,twin(c).hurt],[.2,.2,0,0])
})

test('Only a sound shove is unpacked, and reports of the wrong size are refused',()=>{
  const a={id:0,life:1,x:0,y:2,z:0,alive:true,health:240,maxHealth:240,role:'brute',yaw:0}
  const plain=JSON.parse(JSON.stringify(packHit({object:a},20)))
  assert.ok(!('s' in plain)&&!('k' in plain));assert.deepEqual(unpackShove(plain),{})
  const packed=JSON.parse(JSON.stringify(packHit({object:a,stagger:1.5,push:[1.1,0]},20)))
  assert.deepEqual(unpackShove(packed),{stagger:1.5,push:[1.1,0]})
  for(const bad of [null,{},{s:-1},{s:'9'},{s:NaN}])assert.deepEqual(unpackShove(bad),{})
  assert.deepEqual(unpackShove({s:900,k:[1e9,0]}),{stagger:6,push:[4,0]})
  assert.deepEqual(unpackShove({s:1,k:['x',1]}),{stagger:1,push:[0,0]})
  const host=createLink({actors:[a]}),copy={},guest=createLink({actors:[copy],activate(){},emit(){},touch(){}})
  const bytes=host.report(a)
  assert.equal(bytes.length,4+18)
  guest.receive(bytes.slice(0,-1));assert.ok(!copy.net)
  guest.receive(bytes);assert.deepEqual([copy.role,copy.maxHealth,copy.health],['brute',240,240])
})
