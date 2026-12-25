import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Mesh,MeshBasicMaterial,Scene} from 'three'
import {Expedition,SpatialGrid,squad} from './helpers/coop-squad.mjs'
import {clearing} from './helpers/construction.mjs'
import {createBallistics} from '../src/wild/ballistics.js'
import {createBindings,createControls} from '../src/wild/bindings.js'
import {createBuilding} from '../src/wild/building.js'
import {createHarvest} from '../src/wild/harvest.js'
import {cost,maxHealth,piece} from '../src/wild/build-grid.js'
import {createLand} from '../src/wild/land.js'
import {DEEP_MINE_BOUNDS,LANDMARKS,LOCKS,MINE_NOTES,NOTES,SCARCE,createContainers,createWorldContent,
  mineDepthAt,openContainer,readNote,startSearch} from '../src/wild/world-content.js'

const near=(a,b,e=1e-6,text)=>assert.ok(Math.abs(a-b)<=e,(text??'')+' '+a+' is not '+b)

// ---- Somebody with a knife, and whoever they are up against ----
function body(x,z,more){return {x,y:2,z,scale:1,alive:true,drawn:true,health:1e4,...more}}
function fighter(actors=[],{mode='classic',axe}={}){
  const events=[],hits=[],pushed=[]
  const s=new Expedition({height:()=>2},new SpatialGrid(),(name,value)=>events.push([name,value]),{worldMode:mode})
  Object.assign(s,{phase:'ground',x:0,y:3.68,z:0,yaw:0,pitch:0,grounded:true,altitude:0})
  s.infected={actors,step(){},reset(){},setMode(){},
    trace(o,v,limit){
      let best=null
      for(const a of actors){
        if(!a.alive)continue
        const x=a.x-o.x,y=a.y+1.32*a.scale-o.y,z=a.z-o.z,d=Math.hypot(x,y,z)
        if(d<=limit&&(x*v.x+y*v.y+z*v.z)/d>.96&&!(best?.distance<d))best={object:a,distance:d,x:a.x,y:a.y+1.3,z:a.z}
      }
      return best
    },
    damage(hit,n){hits.push([hit.object,n]);hit.object.health-=n;return hit.object.health<=0&&!(hit.object.alive=false)},
    stagger(...args){pushed.push(args);return true}}
  if(axe){s.bag.add(axe,1);s.drawAxe(axe)}
  s.draw=1
  const run=t=>s.step(t),heard=name=>events.filter(e=>e[0]===name).map(e=>e[1])
  // What bindings.js does for a mouse button.
  const down=()=>{s.trigger=s.tap=true},up=()=>{s.trigger=false}
  const hold=t=>{down();run(t);up()}
  const block=()=>{s.ads=true;run(.3)}
  return {s,events,hits,pushed,run,heard,down,up,hold,block}
}

// ------------------------------------------------------------- the guard

test('A raised guard takes 78% of a blow from the front and costs stamina',()=>{
  const a=body(0,-1),{s,block,heard}=fighter([a])
  assert.equal(s.blocking,false);assert.equal(s.shoveAge,10)
  block()
  assert.ok(s.blocking&&s.blockBlend>.98)
  assert.equal(s.parryWindow,0,'the moment for a parry has passed')
  s.stamina=1
  s.zombieHit({actor:a,amount:50})
  assert.equal(s.health,89);near(s.stamina,.84)
  assert.ok(s.blocking,'the guard stays up');assert.ok(s.hitstop>0&&s.camPunchY<0&&s.camPunchRoll)
  assert.equal(heard('meleeBlock').length,1);assert.equal(heard('meleeBlock')[0].heavy,false)
  // Something bigger gets more through and tires the arms faster.
  s.stamina=1;s.zombieHit({actor:a,amount:50,heavy:true})
  assert.equal(s.health,69);near(s.stamina,.72);assert.ok(heard('meleeBlock')[1].heavy)
  s.ads=false;s.step(.4)
  assert.ok(!s.blocking&&s.blockBlend<.01)
  s.zombieHit({actor:a,amount:9});assert.equal(s.health,60)
})

test('Nobody blocks what comes from behind, and only the infected can be blocked',()=>{
  const back=body(0,1),side=body(1,0),{s,block,heard}=fighter([back,side])
  block()
  s.zombieHit({actor:back,amount:10});assert.equal(s.health,90)
  s.zombieHit({actor:side,amount:10});assert.equal(s.health,80)
  assert.equal(heard('meleeBlock').length,0)
  s.wound(10,'cold');assert.equal(s.health,70)
  // Until the caller says who it was, the blow counts as one from in front.
  s.wound(50);assert.equal(s.health,59)
})

test('A guard with no strength left in it breaks, and comes back with the breath',()=>{
  for(const mode of ['classic','survival']){
    const a=body(0,-1),{s,run,block}=fighter([a],{mode})
    block()
    s.stamina=.12
    s.zombieHit({actor:a,amount:50})
    assert.equal(s.health,89,'the last block still counts');assert.equal(s.stamina,0)
    assert.ok(s.winded&&!s.blocking)
    run(.05);assert.equal(s.blocking,false,'though the button is still held')
    s.zombieHit({actor:a,amount:9});assert.equal(s.health,80)
    // A classic run has no other use for stamina. Sprinting stays free there.
    s.ads=false;s.keys.add('KeyW');s.keys.add('ShiftLeft');run(.5)
    assert.equal(s.sprint>.9,mode==='classic',mode)
    s.keys.clear();s.ads=true
    run(mode==='classic'?.7:3.2)
    assert.ok(!s.winded&&s.blocking,mode)
  }
})

test('Classic arms recover .22 a second. Only a blade or a one-handed axe can guard',()=>{
  const {s,run,block}=fighter()
  s.stamina=.3;run(1);near(s.stamina,.52,1e-3);run(3);assert.equal(s.stamina,1)
  block();assert.ok(s.blocking)
  for(const [name,set,undo] of [['wading in',{swimming:true},{swimming:false,swimBlend:0}],['logs',{logs:1},{logs:0,stow:0}],
    ['a jump',{grounded:false,y:9},{grounded:true,y:3.68}],['the pack',{packProgress:.5},{packProgress:0}]]){
    s.ads=true;Object.assign(s,set);s.guard(1/240);assert.equal(s.blocking,false,name)
    Object.assign(s,undo);s.ads=true;s.guard(1/240);assert.equal(s.blocking,true,name)
  }
  s.bag.add('chainsaw',1);s.drawAxe('chainsaw');s.draw=1;s.ads=true;run(.1);assert.equal(s.blocking,false)
  s.bag.add('hatchet',1);s.drawAxe('hatchet');s.ads=true;run(.1);assert.ok(s.blocking)
  // An aim that was left toggled on from a gun is not a raised guard.
  s.slots[0]='ak';s.equip('ak');s.ads=true;run(.6);assert.equal(s.blocking,false)
  s.equip('knife');run(.6);assert.equal(s.blocking,false)
})

// ------------------------------------------------------------- the parry

test('A guard raised in the last quarter of a second parries, throws them back and opens a counter',()=>{
  const a=body(0,-1.2),{s,run,hits,pushed,heard,down,up}=fighter([a])
  s.ads=true;run(1/240);near(s.parryWindow,.24);near(s.parryCooldown,.52)
  run(.15)
  s.zombieHit({actor:a,amount:50,heavy:true,knockback:1})
  assert.equal(s.health,100);assert.equal(s.hurt,0)
  assert.equal(s.parryFlash,1);near(s.hitstop,.055);assert.equal(s.parryWindow,0)
  near(s.counterUntil,s.time+2);assert.deepEqual([s.vx,s.vz],[0,0])
  assert.equal(s.stamina,1,'a parry costs nothing')
  assert.equal(pushed.length,1)
  const [who,x,z,time,force]=pushed[0]
  assert.equal(who,a);near(x,0);near(z,-1);assert.deepEqual([time,force],[1.9,1.45])
  assert.equal(heard('meleeParry')[0].actor,a);assert.equal(heard('meleeBlock').length,0)
  // The next hit is worth half as much again, and only the next.
  s.ads=false;run(.1)
  down();up();run(.6);down();up();run(.6)
  assert.deepEqual(hits.map(h=>h[1]),[57*1.5,57])
  run(1);assert.equal(s.parryFlash,0)
})

test('A late, repeated or misdirected parry is no parry',()=>{
  const front=body(0,-1),back=body(0,1),{s,run,pushed}=fighter([front,back])
  s.ads=true;run(.26);assert.equal(s.parryWindow,0)
  s.zombieHit({actor:front,amount:50});assert.equal(s.health,89,'a block instead')
  // Tapping the button does not keep the window open.
  s.ads=false;run(.02);s.ads=true;run(.02);assert.equal(s.parryWindow,0)
  s.ads=false;run(.4);s.ads=true;run(.02);assert.ok(s.parryWindow>.2)
  s.zombieHit({actor:back,amount:9});assert.equal(s.health,80);assert.ok(s.parryWindow>.2)
  assert.equal(pushed.length,0)
  // A brute gives less ground. A counter that is never made runs out.
  front.role='brute';s.zombieHit({actor:front,amount:30,heavy:true})
  assert.equal(pushed[0][3],1.35);assert.equal(s.health,80)
  run(2.05);assert.ok(s.time>s.counterUntil)
})

test('A slam that is not blocked drives the player back, but not far',()=>{
  const a=body(0,-1,{role:'brute'}),{s,run}=fighter([a])
  s.zombieHit({actor:a,amount:22,heavy:true,knockback:1})
  assert.equal(s.health,78);assert.ok(s.vz>3&&s.camPunchY<0&&s.camPunchRoll)
  run(1);assert.ok(s.z>.25&&s.z<.6,'pushed '+s.z)
  assert.ok(Math.abs(s.camPunchY)<1e-4&&Math.abs(s.camPunchRoll)<1e-4,'the view settles')
})

// ------------------------------------------------------------- the shove

test('A press behind the guard shoves everything in front, and only that',()=>{
  const front=body(.3,-1.5),flank=body(1.6,-1),far=body(0,-2.6),back=body(0,1.2),dead=body(0,-1,{alive:false}),above=body(0,-1,{y:6})
  const {s,run,hits,pushed,heard,down,up,block}=fighter([front,flank,far,back,dead,above])
  block();s.stamina=1
  down();run(1/240);up()
  assert.deepEqual(pushed.map(p=>p[0]),[front,flank])
  for(const [a,x,z,time,force] of pushed){
    near(Math.hypot(x,z),1);assert.ok(x*a.x+z*a.z>0,'away from the player')
    assert.deepEqual([time,force],[1.25,1.3])
  }
  assert.equal(heard('meleeShove').length,1);assert.ok(s.shoveAge<.01&&s.camPunchY>0);assert.ok(s.stamina>=.85&&s.stamina<.86)
  assert.ok(s.blocking,'the guard is never dropped')
  // Not again until the arms are back, and not without the strength for it.
  run(.3);down();run(1/240);up();assert.equal(heard('meleeShove').length,1)
  run(.4);down();run(1/240);up();assert.equal(heard('meleeShove').length,2)
  run(.7);s.stamina=.1;down();run(1/240);up();assert.equal(heard('meleeShove').length,2)
  assert.equal(hits.length,0);assert.equal(heard('slash').length,0,'none of it was a swing')
  // Holding the button through the guard does not swing on the way out.
  s.stamina=1;down();run(.1);s.ads=false;run(.8);assert.equal(heard('slash').length,0)
  up();run(.05);down();up();run(.02);assert.equal(heard('slash').length,1)
})

test('A shove does not reach through a wall',()=>{
  const {s,pushed,block,down,run}=fighter([body(0,-1.5)])
  s.space.add({x:0,y:2,z:-.9,halfX:2,halfZ:.1,h:3,r:2,surface:'wood'})
  block();down();run(1/240)
  assert.equal(pushed.length,0);assert.ok(s.shoveAge<.01)
})

// ------------------------------------------------------ swings and charge

test('A click swings at once. Three in a row go round, and a pause starts again',()=>{
  const {s,run,hits,heard,down,up}=fighter([body(0,-1.2)])
  const click=()=>{down();up();run(1/240);return s.meleeCombo}
  const seen=[]
  for(let i=0;i<4;i++){seen.push(click());assert.ok(s.fireAge<.01,'no wait');run(.6)}
  assert.deepEqual(seen,[0,1,2,0])
  assert.deepEqual(hits.map(h=>h[1]),[57,57,57,57]);assert.equal(heard('meleeHeavy').length,0)
  assert.equal(click(),1);run(1.3);assert.equal(s.meleeCombo,0);assert.equal(click(),0)
  run(.6);assert.equal(click(),1)
  s.bag.add('axe',1);s.drawAxe('axe');assert.equal(s.meleeCombo,0)
})

test('Light swings tire the arms in a fight but never stop, and cost nothing on timber',()=>{
  const {s,run,hits,down,up}=fighter([body(0,-1.2)],{mode:'survival'})
  s.stamina=1;down();up();run(1/240);near(s.stamina,.94,.001);run(.6)
  s.stamina=.03
  for(let i=0;i<3;i++){down();up();run(.6)}
  assert.equal(hits.length,4);assert.ok(!s.winded)
  s.infected.actors[0].alive=false;s.stamina=.5
  down();up();run(1/240);assert.ok(s.stamina>=.5)
})

test('Holding the button winds up a heavy cleave, which lands harder, further and staggers',()=>{
  for(const [axe,amount] of [[undefined,57*1.85],['axe',125]]){
    const a=body(0,-1.85),{s,run,hits,pushed,heard,down,up}=fighter([a],{axe})
    down();run(.15);assert.equal(s.charge,0);assert.equal(heard('slash').length,0,'nothing yet')
    run(.22);near(s.charge,.5,.02)
    run(.25);assert.equal(s.charge,1);run(1);assert.equal(s.charge,1,'held for as long as it takes')
    assert.equal(heard('slash').length,0)
    s.stamina=1;up();run(1/240)
    assert.ok(s.heavySwing);assert.equal(s.charge,0);near(s.stamina,.78,.002)
    assert.equal(heard('meleeHeavy').length,1);near(heard('meleeHeavy')[0].charge,1)
    run(.35)
    assert.equal(hits.length,1);near(hits[0][1],amount)
    assert.deepEqual(pushed[0].slice(3),[1.35,1.15]);near(pushed[0][2],-1)
    assert.equal(heard('slash').length,1,'one swing for one press')
    // A light one from the same spot falls short.
    run(1);down();up();run(.5);assert.equal(heard('slash').length,2);assert.equal(hits.length,1);assert.equal(s.heavySwing,false)
  }
})

test('A short or a tired hold is only a light swing, and the guard calls a charge off',()=>{
  const {s,run,hits,heard,hold,down,up}=fighter([body(0,-1.2)])
  hold(.25);run(.6);assert.deepEqual(hits.map(h=>h[1]),[57])
  s.stamina=.01;hold(.4);assert.ok(s.stamina<.14);run(.6)
  assert.deepEqual(hits.map(h=>h[1]),[57,57]);assert.equal(heard('meleeHeavy').length,0)
  s.stamina=1;down();run(.4);assert.ok(s.charge>.4);s.ads=true;run(.05);assert.equal(s.charge,0);assert.ok(s.blocking)
  up();run(.1);s.ads=false;run(.6);assert.equal(hits.length,2)
  // So does opening the pack, or changing hands.
  down();run(.4);s.press('Tab');run(.05);assert.equal(s.charge,0);s.keys.delete('Tab');up();run(1.2);assert.equal(hits.length,2)
  down();run(.4);s.bag.add('axe',1);s.drawAxe('axe');assert.equal(s.charge,0)
})

test('The blade hangs in what it hits while the player walks on',()=>{
  const {s,run,down,up,heard}=fighter([body(0,-1.2)])
  down();up();run(.15);assert.equal(heard('strike').length,1)
  assert.ok(s.hitstop>0&&s.hitstop<=.032);assert.ok(s.camPunchRoll&&s.camPunchY<0)
  const age=s.fireAge,left=s.hitstop
  s.keys.add('KeyW')
  const z=s.z;s.step(1/60)
  near(s.fireAge-age,.12/60,.0002);assert.ok(s.z<z);assert.ok(s.hitstop<left)
  run(.6);assert.equal(s.hitstop,0)
  // Each swing of the three drags the view its own way.
  const pull=[]
  s.keys.clear();s.z=0;run(1.3)
  for(let i=0;i<3;i++){down();up();while(heard('strike').length<2+i)run(1/240);pull.push(Math.sign(s.camPunchRoll));run(.6)}
  assert.deepEqual(pull,[-1,1,-1])
})

test('What was already bound to the buttons still works',()=>{
  const {s,run,hits,heard}=fighter([body(0,-1.2)])
  s.stab=true;run(.25);assert.deepEqual(hits.map(h=>h[1]),[103])
  run(.8)
  // A trigger held without ever being pressed keeps swinging.
  s.trigger=true;run(1.5);assert.equal(heard('slash').length,4)
})

// ---------------------------------------------------------------- co-op

const timber=v=>{
  const s=v.s
  s.forest={trunks:[]};s.space.wrecks=[]
  s.harvest=createHarvest(s);s.build=createBuilding(s)
}
function crew(n=2){
  const group=squad(n)
  group.all.forEach((v,i)=>{timber(v);group.land(v,28.6,30+i)})
  group.quiet();group.run(.5)
  return {...group,players:group.all.map(v=>v.s)}
}

test('A guest parries on their own screen and the host moves the body, once',()=>{
  const {all,players:[a,b],run,quiet}=crew(3),pushes=[],[,,third]=all
  // world.js passes the whole blow on. The shared harness only knows its amount.
  const emit=b.emit
  b.emit=(name,hit)=>name==='zombieAttack'?hit.target===b&&b.zombieHit(hit):emit(name,hit)
  const x=a.infected.actors[0],y=b.infected.actors[0],stagger=a.infected.stagger
  a.infected.stagger=(...args)=>{pushes.push(args);return stagger(...args)}
  const damage=a.infected.damage
  a.infected.damage=(hit,n,by)=>{if(hit.stagger>0)pushes.push([hit.object,...hit.push,hit.stagger]);return damage(hit,n,by)}
  quiet();Object.assign(x,{alive:true,x:b.x,z:b.z-1.3,y:2,homeX:b.x,homeZ:b.z-1.3,targetX:b.x,targetZ:b.z-1.3});run(.3)
  b.health=100;b.ads=true;run(.1);assert.ok(b.parryWindow>0)
  a.emit('zombieAttack',{x:x.x,y:3.4,z:x.z,actor:x,amount:22,target:a.team.crew[1],heavy:true,knockback:1})
  run(.075);assert.equal(b.parryFlash>0,true);assert.equal(b.health,100)
  assert.ok(y.stagger>0,'seen at once by the one who did it')
  run(.2)
  assert.equal(pushes.length,1);assert.equal(pushes[0][0],x);assert.ok(x.stagger>0)
  assert.ok(third.heard.includes('meleeParry'),'and heard by the others')
  // Unanswered, the weight of the blow arrives with it.
  b.ads=false;run(.5);b.vz=0
  a.emit('zombieAttack',{x:x.x,y:3.4,z:x.z,actor:x,amount:22,target:a.team.crew[1],heavy:true,knockback:1})
  let fastest=0;run(.1,()=>{fastest=Math.max(fastest,Math.hypot(b.vx,b.vz))})
  assert.equal(b.health,78);assert.ok(fastest>1,'pushed at '+fastest)
})

test('The host ignores a shove from across the valley',()=>{
  const {all,players:[a,b],run,quiet,net}=crew(),x=a.infected.actors[0]
  quiet();run(.2);x.stagger=0
  net.list[1].send('hit',{a:x.id,l:x.life,n:0,p:[x.x,x.y,x.z],d:[0,0,1],s:1.9,k:[0,-1.4]});run(.2)
  assert.ok(Math.hypot(b.x-x.x,b.z-x.z)>50);assert.equal(x.stagger,0);assert.ok(all.length)
})

// ------------------------------------------------- logs into a blueprint

function yard(){
  const c=clearing(),{s}=c
  s.forest={trunks:[]};s.harvest=createHarvest(s)
  return c
}

test('A log on the shoulder goes straight into a plan, worth two planks',()=>{
  const c=yard(),{s,b,events,tap,tick}=c
  c.make('foundation')
  const plan=piece('wall',0,3,0,0,1);assert.ok(b.place(plan),s.message)
  const p=b.pieces.get(plan.id);assert.equal(cost('wall',1).wood,4)
  b.focus=()=>p
  s.logs=2;s.bag.set('wood',3)
  assert.match(b.prompt(p),/Place pine log \(\+2 wood\)/);assert.match(b.prompt(p),/2 wood|2 planks/i)
  assert.ok(b.feed(p));assert.equal(s.logs,1);assert.equal(p.paid.wood,2);assert.ok(!p.built)
  assert.equal(s.bag.count('wood'),3,'the pack is not touched while there is a log')
  assert.equal(events.filter(e=>e[0]==='logSnap').length,1)
  assert.ok(b.feed(p));assert.equal(s.logs,0);assert.ok(p.built);assert.equal(p.hp,p.maxHp);assert.equal(p.paid.wood,4)
  assert.equal(b.prompt(p),'');tick(.01);assert.ok(tap)
})

test('E snaps the log in, before it is thrown, packed or set down',()=>{
  const c=yard(),{s,b,tap,events}=c
  c.make('foundation')
  const p=(()=>{const a=piece('wall',0,3,0,0,1);assert.ok(b.place(a),s.message);return b.pieces.get(a.id)})()
  // Stand back and look straight at the middle of it.
  Object.assign(s,{x:p.x+p.nx*2.4,z:p.z+p.nz*2.4,y:p.y+1.68,yaw:Math.atan2(p.nx,p.nz),pitch:-.1,logs:1})
  assert.equal(b.focus(),p)
  tap('KeyE');assert.equal(s.logs,0);assert.equal(p.paid.wood,2);assert.equal(events.filter(e=>e[0]==='logSnap').length,1)
  assert.equal(s.harvest.logs.size,0)
})

test('The last plank takes only what is missing, and an unsupported plan takes nothing',()=>{
  const c=yard(),{s,b}=c
  c.make('foundation')
  const a=piece('window',0,3,0,0,1);assert.ok(b.place(a));const p=b.pieces.get(a.id)
  s.logs=2
  b.feed(p);assert.match(b.prompt(p),/\+1 wood/);b.feed(p)
  assert.ok(p.built);assert.equal(p.paid.wood,3);assert.equal(s.logs,0)
  // A plan can stand on another plan, but nobody can build it yet.
  const lower=piece('wall',0,3,0,1,1),slab=piece('foundation',3,3,0),upper=piece('wall',3,3,0,0,1)
  for(const plan of [lower,slab,upper])assert.ok(b.place(plan),s.message)
  s.logs=1;assert.equal(b.feed(b.pieces.get(upper.id)),false);assert.equal(s.logs,1);assert.match(s.message,/support first/)
  // What the network may ask for is no more than a log can give.
  const id=lower.id,q=b.pieces.get(id)
  for(const arg of [{paid:{wood:3},log:true,tier:1},{paid:{wood:0},log:true,tier:1},{paid:{wood:1.5},log:true,tier:1},
    {paid:{wood:2},log:'yes',tier:1},{paid:{metal:1},log:true,tier:1},{log:true,tier:1},{paid:{wood:2},tier:1},{paid:{wood:2},log:true,tier:2}])
    assert.equal(b.action('feed',id,arg),false,JSON.stringify(arg))
  assert.deepEqual(q.paid,{})
})

test('A refused log comes back as a log',()=>{
  const c=yard(),{s,b}=c
  c.make('foundation')
  const a=piece('wall',0,3,0,0,1);b.place(a);const p=b.pieces.get(a.id)
  p.paid={wood:2};s.logs=1
  c.space.add({x:p.x,y:p.y,z:p.z,halfX:1,halfZ:1,h:2,r:1,surface:'metal'})
  const wood=s.bag.count('wood'),ok=b.feed(p)
  if(!ok){assert.equal(s.logs,1);assert.equal(s.bag.count('wood'),wood)}
  b.reject('feed',p.id,{paid:{wood:2},log:true});assert.equal(s.bag.count('wood'),wood);assert.equal(s.logs,ok?1:2)
})

test('A guest feeds a log into a shared plan',()=>{
  const {players:[a,b],run,all}=crew(),plan=piece('foundation',10,3,10,0)
  assert.ok(a.build.place(plan),a.message);run(.3)
  const mine=b.build.pieces.get(plan.id),theirs=a.build.pieces.get(plan.id);assert.ok(mine)
  b.logs=2;assert.ok(b.build.feed(mine));assert.equal(b.logs,1);run(.4)
  assert.equal(theirs.paid.wood,2);assert.equal(b.build.pieces.get(plan.id).paid.wood,2)
  assert.ok(all[1].told.includes('logSnap'));assert.ok(all[0].heard.includes('logSnap'))
  // The host has taken the plan down in the meantime.
  a.build.reset();assert.ok(b.build.feed(mine));assert.equal(b.logs,0);run(.4);assert.equal(b.logs,1)
})

// ---------------------------------------------------- splitting a log

test('An axe splits a log where it lies: two swings of stone, one of steel',()=>{
  for(const [axe,swings] of [['axe',2],['hatchet',1],['modernAxe',1]]){
    const f=fighter([],{axe}),{s,run,heard,down,up}=f
    s.forest={trunks:[]};s.harvest=createHarvest(s);s.pitch=-.85
    s.harvest.apply([['l',4,[0,2,-1.2,Math.PI/2]]])
    assert.match(s.harvest.prompt(),/Split into planks/)
    down();up();run(.8)
    if(swings===2){
      assert.equal(s.message,'Splitting log · 1 / 2');assert.equal(s.harvest.logs.size,1);assert.equal(s.bag.count('wood'),0)
      assert.equal(heard('chopAxe').length,1);down();up();run(.8)
    }
    assert.equal(s.harvest.logs.size,0,axe);assert.equal(s.bag.count('wood'),2)
    assert.equal(heard('logSnap').length,1);assert.equal(s.harvest.logChops.size,0)
    assert.deepEqual(s.harvest.drain().at(-1),['l',4,null])
    assert.equal(s.harvest.chopLog(),false)
  }
})

test('Only an axe pointed at the log will do, and a full pack leaves planks beside it',()=>{
  const {s,run,down,up}=fighter([]),left=[]
  s.forest={trunks:[]};s.harvest=createHarvest(s);s.supplies={leave:(p,item)=>left.push([p,item]),reset(){}}
  s.harvest.apply([['l',4,[0,2,-1.2,Math.PI/2]]]);s.pitch=-.85
  assert.doesNotMatch(s.harvest.prompt(),/Split/);down();up();run(.7);assert.equal(s.harvest.logs.size,1,'a knife does nothing')
  s.bag.add('hatchet',1);s.drawAxe('hatchet');s.draw=1
  s.pitch=.2;assert.equal(s.harvest.chopLog(),false,'looking over it');s.pitch=-.85
  s.yaw=Math.PI;assert.equal(s.harvest.chopLog(),false,'or away');s.yaw=0
  s.logs=1;assert.equal(s.harvest.chopLog(),false);s.logs=0
  s.harvest.apply([['l',8,[0,2,-3.4,Math.PI/2]],['l',4,null]]);s.pitch=-.5
  assert.equal(s.harvest.chopLog(),false,'out of reach')
  s.harvest.apply([['l',8,null],['l',4,[0,2,-1.2,Math.PI/2]]]);s.pitch=-.85
  while(s.bag.room('hardware'))s.bag.add('hardware',1)
  assert.equal(s.bag.room('wood'),0)
  down();up();run(.5)
  assert.equal(s.harvest.logs.size,0);assert.deepEqual(left.map(l=>l[1]),[{id:'wood',count:2}]);near(left[0][0].z,-1.2)
})

test('The saw needs fuel to split a log, half as much as for a tree',()=>{
  const {s,run}=fighter([],{axe:'chainsaw'})
  s.forest={trunks:[]};s.harvest=createHarvest(s);s.harvest.apply([['l',4,[0,2,-1.2,0]]]);s.pitch=-.85
  s.trigger=true;run(.4);assert.equal(s.harvest.logs.size,1);assert.match(s.message,/dry/)
  s.bag.add('jerrycan',1);const before=s.fuelLitres();run(.8);s.trigger=false
  assert.equal(s.harvest.logs.size,0);near(before-s.fuelLitres(),.125,1e-3)
})

test('Two people cannot split the same log twice, and the host checks for the axe',()=>{
  const {players:[a,b],run,all}=crew()
  a.harvest.placeLog();run(.5)
  const [log]=b.harvest.logs.values();assert.ok(log)
  assert.equal(a.harvest.action('split',log.id,'hatchet',1),false,'no axe in hand')
  Object.assign(b,{x:log.x,z:log.z+1.2,yaw:0,pitch:-.85});b.bag.add('axe',1);b.drawAxe('axe');b.draw=1;run(.3)
  assert.ok(b.harvest.chopLog());run(.3);assert.equal(a.harvest.logs.size,1);assert.equal(b.message,'Splitting log · 1 / 2')
  assert.ok(b.harvest.chopLog());assert.ok(b.harvest.chopLog(),'a second swing before the answer');run(.4)
  assert.equal(a.harvest.logs.size,0);assert.equal(b.harvest.logs.size,0)
  assert.equal(b.bag.count('wood'),2);assert.equal(a.bag.count('wood'),0)
  assert.ok(all[0].heard.includes('logSnap'))
})

// ---------------------------------------------------- a window in a wall

test('Three swings of an axe open a window in a plank wall and give a plank back',()=>{
  const c=yard(),{s,b,events}=c
  c.make('foundation');const p=c.make('wall'),id=p.id,wood=s.bag.count('wood')
  p.hp=170;s.bag.add('axe',1)
  for(let i=1;i<3;i++){
    assert.ok(b.notch(p,'axe'));assert.equal(p.notches,i);assert.equal(p.kind,'wall');assert.equal(s.message,'Carving window · '+i+' / 3')
  }
  assert.equal(p.hp,170,'carving is not damage')
  const row=JSON.parse(JSON.stringify(b.save())).find(r=>r[0]===id);assert.equal(row[20],2)
  b.load([row]);const q=b.pieces.get(id);assert.equal(q.notches,2)
  assert.ok(b.notch(q,'axe'));const w=b.pieces.get(id)
  assert.deepEqual([w.kind,w.name,w.notches,w.built,w.tier],['window','Window',0,true,1])
  assert.equal(w.maxHp,maxHealth('window',1));assert.equal(w.hp,w.maxHp)
  assert.equal(s.bag.count('wood'),wood+1);assert.equal(s.message,'Window carved · Plank +1')
  assert.equal(events.filter(e=>e[0]==='wallChop').length,3)
  // It is a window like any other: it opens, it is saved, and taking it down
  // does not hand out the same plank twice.
  assert.ok(b.action('toggle',id,{open:false}));assert.ok(b.pieces.get(id).open)
  assert.equal(b.save().find(r=>r[0]===id).length<=18,true)
  assert.deepEqual(b.action('demolish',id),{mats:{wood:3,metal:0,hardware:0}})
})

test('Anything but a plank wall under an axe is left as it is',()=>{
  const c=yard(),{s,b}=c
  c.make('foundation');const p=c.make('wall')
  assert.equal(b.notch(p,null),false);assert.equal(b.notch(p,'knife'),false);assert.equal(b.action('notch',p.id,{axe:'knife'}),false)
  assert.equal(b.notch(p,'chainsaw'),false);assert.match(s.message,/dry/)
  for(const tier of [2,3]){
    p.tier=tier
    assert.equal(b.notch(p,'hatchet'),false);assert.equal(b.action('notch',p.id,{axe:'hatchet'}),false)
  }
  p.tier=1
  const half=c.make('half',0,3,0,1);assert.equal(b.notch(half,'hatchet'),false);assert.equal(b.action('notch',half.id,{axe:'hatchet'}),false)
  const plan=piece('wall',0,3,0,2,1);assert.ok(b.place(plan),s.message);assert.equal(b.notch(b.pieces.get(plan.id),'hatchet'),false)
  s.x+=6;assert.equal(b.action('notch',p.id,{axe:'hatchet'}),false,'too far away');s.x-=6
  assert.ok(!p.notches);assert.equal(p.kind,'wall')
  // A hatchet needs two swings. Mending or facing the wall closes the cuts.
  b.notch(p,'hatchet');assert.equal(p.notches,2)
  assert.ok(b.action('repair',p.id,{paid:{wood:1}}));assert.equal(p.notches,0)
  b.notch(p,'hatchet');assert.ok(b.action('upgrade',p.id,{paid:cost('wall',2),tier:1}));assert.equal(p.notches,0);assert.equal(p.tier,2)
})

test('Swinging the axe carves, and the knife still only scratches',()=>{
  const c=yard(),{s,b}=c
  c.make('foundation');const p=c.make('wall')
  Object.assign(s,{x:p.x+p.nx*1.2,z:p.z+p.nz*1.2,y:p.y+1.68,yaw:Math.atan2(p.nx,p.nz),pitch:-.1,draw:1})
  // Shots and blades find a piece by the mesh that was drawn for it.
  const scene=new Scene(),mesh=new Mesh(new BoxGeometry(2*p.halfX,p.h,2*p.halfZ),new MeshBasicMaterial())
  mesh.position.set(p.x,p.y+p.h/2,p.z);Object.assign(mesh.userData,{build:p,shotSurface:'wood'});scene.add(mesh);scene.updateMatrixWorld(true)
  s.ballistics=createBallistics(scene,c.land,c.space)
  const swing=()=>{s.trigger=s.tap=true;s.trigger=false;c.tick(.8)}
  swing();assert.equal(p.hp,p.maxHp-11);assert.ok(!p.notches)
  s.bag.add('axe',1);s.drawAxe('axe');s.draw=1
  for(let i=0;i<3;i++)swing()
  assert.equal(b.pieces.get(p.id).kind,'window')
})

test('A guest carves the host\'s wall, and everybody ends up with the same window',()=>{
  const {players:[a,b],run,all}=crew(),make=k=>{
    const plan=piece(k,10,3,10,0);assert.ok(a.build.place(plan),a.message)
    a.bag.add('wood',cost(k,1).wood);const p=a.build.pieces.get(plan.id)
    while(!p.built)assert.ok(a.build.feed(p),a.message)
    return p
  }
  make('foundation');const id=make('wall').id;run(.4)
  assert.equal(a.build.action('notch',id,{axe:'hatchet'},1),false,'the host sees no axe in their hands')
  Object.assign(b,{x:a.build.pieces.get(id).x,z:a.build.pieces.get(id).z+1.5});b.bag.add('axe',1);b.drawAxe('axe');b.draw=1;run(.3)
  for(let i=1;i<=3;i++){
    assert.ok(b.build.notch(b.build.pieces.get(id),'axe'));run(.3)
    if(i<3)assert.deepEqual([a.build.pieces.get(id).notches,b.build.pieces.get(id).notches],[i,i])
  }
  for(const s of [a,b])assert.deepEqual([s.build.pieces.get(id).kind,s.build.pieces.get(id).built,s.build.pieces.get(id).hp],['window',true,135])
  assert.equal(b.bag.count('wood'),1);assert.equal(b.message,'Window carved · Plank +1');assert.ok(all[0].heard.includes('wallChop'))
})

// ------------------------------------------------------------- the mine

const {x:mx,z:mz}=LANDMARKS.driftMine
const depth=(u,v,floor=1.4)=>mineDepthAt(mx+u,floor+1.68,mz+v)

test('The light goes by degrees down the adit and is gone in every deep chamber',()=>{
  assert.equal(depth(0,.8),0);near(depth(0,-13.2),.42)
  let last=0
  for(let v=0;v>=-13.8;v-=.2){const d=depth(0,v);assert.ok(d>=last&&d-last<.012);last=d}
  near(depth(2.1,-8.8),.42);near(depth(6,-8.8),1)
  for(const [name,u,v,floor] of [['turntable',5.3,-21.9],['sump',-5,-30.5,.65],['stope',1.2,-46],['mezzanine',6.4,-46,4.2],['magazine',0,-60.5],['desk',7.8,-16.5]])
    assert.ok(depth(u,v,floor)>.999,name)
  // No step in the light anywhere along the way in.
  const path=[[0,0],[0,-8.8],[4.8,-8.8],[4.8,-12],[3.5,-12],[3.5,-15],[5.3,-22],[4.2,-31],[1.2,-46],[0,-60]]
  last=0
  for(let i=1;i<path.length;i++){
    const [a,b]=[path[i-1],path[i]],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.05)
    for(let j=0;j<=n;j++){
      const d=depth(a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n)
      assert.ok(Math.abs(d-last)<.03,'a step of '+(d-last)+' near '+a);last=d
    }
  }
  for(const c of Object.values(DEEP_MINE_BOUNDS.chambers))assert.ok(mineDepthAt(mx+c.x,c.y+1.68,mz+c.z)>.75)
})

test('Beside, above and in front of the mine it is an ordinary day',()=>{
  for(const [u,v] of [[0,3],[12,-20],[-12,-30],[0,-67],[-6,-5],[5,-3],[60,0]])assert.equal(depth(u,v),0,u+' '+v)
  // On top of the bluff, directly over the adit, the sump and the stope.
  for(const [u,v,y] of [[0,-6,8.4],[-6,-30,10.8],[0,-42,12.7],[3,-60,10.2],[-10,-6,6.1]])assert.equal(mineDepthAt(mx+u,y,mz+v),0,y+'')
  assert.equal(mineDepthAt(mx,-2,mz-20),0);assert.equal(mineDepthAt(NaN,2,2),0);assert.equal(mineDepthAt(0,2,0),0)
})

test('Deep in the mine a survivor is out of the weather',()=>{
  const {s}=fighter([],{mode:'survival'})
  s.home=()=>null
  Object.assign(s,{x:mx,z:mz+3});assert.equal(s.mineDepth,0);const outside=s.exposure().indoors
  Object.assign(s,{x:mx+5.3,z:mz-21.9,y:3.08});assert.equal(s.mineDepth,1);assert.equal(s.exposure().indoors,true)
  s.space.ceiling=()=>Infinity;assert.equal(s.exposure().indoors,true);Object.assign(s,{x:mx,z:mz+3})
  assert.equal(s.exposure().indoors,false);assert.equal(typeof outside,'boolean')
})

const land=createLand()
test('Four new containers lie in the deep chambers and the first three stay put',()=>{
  const store=createContainers(5,{land}),deep=['mine.foremanDesk','mine.sumpChest','mine.stopeCache','mine.magazine']
  for(const id of ['mine.locker','mine.toolbox','mine.crate'])assert.ok(store.get(id)&&!store.get(id).lock,id)
  for(const id of deep){
    const b=store.get(id);assert.ok(b&&b.prop,id);assert.ok(depth(b.x-mx,b.z-mz)>.9,id+' is in the dark')
    assert.equal(store.near(b.x+.5,b.z,2.2,b.y+.9),b,id+' can be reached')
  }
  const has=(id,...want)=>{for(const w of want)assert.ok(store.get(id).items.some(i=>i.id===w),id+' holds '+w)}
  has('mine.foremanDesk','flare','gunpowder');has('mine.sumpChest','battery','gunParts','med')
  has('mine.stopeCache','brass','flare');has('mine.magazine','gunpowder','brass','gunParts','flare')
  assert.equal(store.get('mine.foremanDesk').name,"Foreman's blasting desk")
  // Nothing the valley only has one or two of is hidden down there.
  for(let seed=1;seed<60;seed++)for(const id of deep)
    for(const i of createContainers(seed,{land}).get(id).items)assert.ok(!SCARCE.some(t=>t.id===i.id),seed+' '+id+' '+i.id)
})

test('The magazine needs bolt cutters and answers like any other padlock',()=>{
  const store=createContainers(5,{land}),box=store.get('mine.magazine'),heard=[]
  const player=(...ids)=>({bag:{count:id=>+ids.includes(id)},emit:name=>heard.push(name)})
  assert.equal(LOCKS[box.lock].tool,LOCKS.padlock.tool);assert.equal(LOCKS[box.lock].noise,LOCKS.padlock.noise)
  assert.equal(startSearch(box,player()).needs,'boltcutters');assert.equal(openContainer(box,player('shovel')).ok,false);assert.equal(heard.length,0)
  const r=openContainer(box,player('boltcutters'));assert.ok(r.ok);assert.deepEqual(heard,['cutLock'])
  assert.equal(r.note.id,'magazine_manifest')
})

test('Three pages in the mine are read, kept, saved and shared like the rest',()=>{
  assert.deepEqual(MINE_NOTES.map(n=>[n.id,n.at]),
    [['mine_collapse','mine.foremanDesk'],['sump_warning','mine.sumpChest'],['magazine_manifest','mine.magazine']])
  const host=createWorldContent(5,{land}),guest=createWorldContent(5,{land}),player={bag:{count:()=>1}}
  for(const n of MINE_NOTES){
    assert.ok(!NOTES.some(o=>o.id===n.id))
    const page=readNote(n.id);assert.ok(page.title&&page.author&&page.date&&page.mapMarks.length)
    assert.ok(page.lines.length>=2&&page.lines.length<=5);for(const l of page.lines)assert.ok(l.length<=64,l)
    assert.equal(host.open(host.containers.get(n.at),player).note.id,n.id);assert.ok(host.notesRead.has(n.id))
  }
  const words=id=>readNote(id).lines.join(' ')
  assert.match(words('mine_collapse'),/Cross-cut.*lamps.*flares.*North Magazine.*Bolt cutters/i)
  assert.match(words('sump_warning'),/pump.*West gallery.*crawls.*lantern beam/i)
  assert.match(words('magazine_manifest'),/powder.*brass.*rifles.*evacuation/i)
  guest.apply(JSON.parse(JSON.stringify(host.delta())));assert.deepEqual([...guest.notesRead],[...host.notesRead])
  const back=createWorldContent(9,{land});assert.ok(back.load(JSON.parse(JSON.stringify(host.save()))));assert.equal(back.notesRead.size,3)
})

// ----------------------------------------------- the guard on the mouse

// The same fighter behind real buttons, with and without Toggle Aim.
function buttons(actors,{toggleAim,...more}={}){
  const f=fighter(actors,more),keys=createBindings(),c=createControls(keys,{toggleAim})
  return {...f,c,keys,press:code=>c.press(f.s,code),release:code=>c.release(f.s,code),tap:code=>c.tap(f.s,code)}
}
const eachAim=fn=>{for(const toggleAim of [false,true])fn(toggleAim,'toggle aim '+toggleAim)}

test('Right mouse holds a guard up with any one-handed blade and lets it down again, toggle or not',()=>{
  eachAim((toggleAim,text)=>{
    for(const axe of [undefined,'hatchet','axe']){
      const a=body(0,-1),{s,run,heard,press,release}=buttons([a],{axe,toggleAim}),why=text+', '+(axe??'knife')
      for(let i=0;i<3;i++){
        press('Mouse2');assert.ok(s.ads&&!s.stab,why)
        run(1/240);assert.ok(s.blocking,why);near(s.parryWindow,.24,1e-6,why)
        run(1);assert.ok(s.blocking&&s.blockBlend>.98,why);assert.equal(s.parryWindow,0,why)
        s.health=100;s.stamina=1
        s.zombieHit({actor:a,amount:50});assert.equal(s.health,89,why)
        release('Mouse2');assert.equal(s.ads,false,why)
        run(.4);assert.ok(!s.blocking&&s.blockBlend<.01,why)
      }
      assert.equal(heard('meleeBlock').length,3,why);assert.equal(heard('slash').length,0,why+': no stab')
    }
  })
})

test('A quick press of right mouse parries, even when it is already up again',()=>{
  eachAim((toggleAim,text)=>{
    const a=body(0,-1),{s,run,pushed,heard,press,release}=buttons([a],{toggleAim})
    press('Mouse2');run(.08);release('Mouse2');run(.05)
    assert.ok(!s.blocking&&s.parryWindow>0,text)
    s.zombieHit({actor:a,amount:50})
    assert.equal(s.health,100,text);assert.equal(heard('meleeParry').length,1,text);assert.equal(pushed.length,1,text)
    assert.equal(s.ads,false,text)
    // Drumming on the button does not keep the moment open.
    press('Mouse2');run(.02);assert.ok(s.blocking,text);assert.equal(s.parryWindow,0,text)
    release('Mouse2')
  })
})

test('Left mouse behind a held right mouse shoves, and swings again once the guard is down',()=>{
  eachAim((toggleAim,text)=>{
    const a=body(0,-1.2),{s,run,hits,pushed,heard,press,release}=buttons([a],{toggleAim})
    press('Mouse2');run(.3)
    press('Mouse0');run(1/240);release('Mouse0')
    assert.equal(heard('meleeShove').length,1,text);assert.deepEqual(pushed.map(p=>p[0]),[a],text)
    assert.ok(s.ads&&s.blocking,text+': the guard stays up')
    run(.7)
    // Both buttons together, with right mouse the first to come up.
    press('Mouse0');run(.1);assert.equal(heard('meleeShove').length,2,text)
    release('Mouse2');run(.8);assert.ok(!s.blocking&&!s.ads,text)
    release('Mouse0');run(.1);assert.equal(heard('slash').length,0,text);assert.equal(hits.length,0,text)
    press('Mouse0');release('Mouse0');run(.4)
    assert.equal(heard('slash').length,1,text);assert.deepEqual(hits.map(h=>h[1]),[57],text)
    // Pressed within the same frame it is still a shove.
    run(.6);press('Mouse2');press('Mouse0');run(1/240)
    assert.equal(heard('meleeShove').length,3,text);assert.equal(heard('slash').length,1,text)
    release('Mouse0');release('Mouse2')
  })
})

test('Right mouse still lets a bow down, lowers the binoculars and leaves the saw without a guard',()=>{
  eachAim((toggleAim,text)=>{
    const {s,run,heard,press,release}=buttons([],{toggleAim})
    s.bag.add('bow',1);s.bag.add('arrow',3);assert.ok(s.readyBow());s.draw=1
    press('Mouse0');run(.2);assert.ok(s.pull>0,text)
    press('Mouse2');assert.ok(s.stab&&!s.ads,text)
    run(.3);assert.equal(s.pull,0,text);assert.equal(heard('bowCancel').length,1,text);assert.equal(s.bag.count('arrow'),3,text)
    assert.ok(!s.blocking,text)
    release('Mouse2');release('Mouse0');assert.equal(s.ads,false,text)
    s.bag.add('binoculars',1);s.equip('knife');s.draw=1
    assert.ok(s.peer());press('Mouse2');run(.3)
    assert.ok(!s.binocularsActive&&!s.blocking&&!s.ads,text+': that press only lowers the glass')
    assert.equal(heard('slash').length,0,text)
    release('Mouse2');press('Mouse2');run(.05);assert.ok(s.blocking,text)
    release('Mouse2');run(.05);assert.ok(!s.blocking,text)
    s.bag.add('chainsaw',1);s.drawAxe('chainsaw');s.draw=1
    press('Mouse2');assert.ok(s.stab&&!s.ads,text);run(.05);assert.ok(!s.blocking,text);release('Mouse2')
  })
})

test('Changing weapons with right mouse down never leaves the sights or a guard behind',()=>{
  eachAim((toggleAim,text)=>{
    const {s,c,run,press,release,tap}=buttons([],{toggleAim});s.slots[0]='ak'
    // From the knife to a gun: held for as long as the button is, then gone.
    press('Mouse2');run(.1);assert.ok(s.blocking,text)
    tap('Digit1');assert.equal(s.weapon,'ak');run(.6);assert.ok(!s.blocking,text)
    release('Mouse2');run(.1);assert.equal(s.ads,false,text)
    // The gun keeps its own way of aiming.
    press('Mouse2');release('Mouse2');assert.equal(s.ads,toggleAim,text)
    if(toggleAim){press('Mouse2');release('Mouse2');assert.equal(s.ads,false,text)}
    // From a gun to the knife, let go during and after the change.
    for(const wait of [0,.8]){
      press('Mouse2');run(.1);assert.ok(s.ads,text)
      tap('Digit4');assert.equal(s.weapon,'knife');run(wait);release('Mouse2')
      run(.6);assert.ok(!s.ads&&!s.blocking,text)
      press('Mouse2');run(.1);assert.ok(s.blocking,text)
      release('Mouse2');run(.1);assert.ok(!s.ads&&!s.blocking,text)
      tap('Digit1');run(.6)
    }
    // Toggled sights do not become a guard either.
    press('Mouse2');release('Mouse2');tap('Digit4');run(.6);assert.ok(!s.ads&&!s.blocking,text)
    // Opening the pack forgets the button, so it has to drop the guard as well.
    press('Mouse2');press('Mouse0');press('KeyW');run(.1);assert.ok(s.blocking,text)
    c.settle(s);assert.ok(!s.ads&&!s.trigger&&s.keys.has('KeyW'),text)
    run(.1);assert.ok(!s.blocking,text)
    release('Mouse2');release('Mouse0');release('KeyW');assert.ok(!s.ads&&!s.keys.size,text)
    // None of that is remembered by the next gun.
    tap('Digit1');run(.6);press('Mouse2');release('Mouse2');assert.equal(s.ads,toggleAim,text)
  })
})

test('Aim on another key guards the same way, and on the wheel, which cannot be held, it stabs',()=>{
  eachAim((toggleAim,text)=>{
    const {s,keys,run,hits,press,release,tap}=buttons([body(0,-1.2)],{toggleAim})
    keys.assign('aim',1,'KeyZ')
    press('Mouse2');press('KeyZ');release('Mouse2');run(.1);assert.ok(s.blocking,text+': one of the two is still down')
    release('KeyZ');run(.1);assert.ok(!s.ads&&!s.blocking,text)
    keys.assign('aim',1,'WheelUp')
    tap('WheelUp');assert.ok(s.stab&&!s.ads,text)
    run(.25);assert.deepEqual(hits.map(h=>h[1]),[103],text)
    // Behind a guard that is already up it does nothing.
    run(.8);press('Mouse2');run(.1);tap('WheelUp');assert.ok(s.ads&&!s.stab,text)
    run(.3);assert.ok(s.blocking,text);assert.equal(hits.length,1,text)
    release('Mouse2');run(.1);assert.ok(!s.blocking,text)
  })
})
