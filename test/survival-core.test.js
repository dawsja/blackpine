import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {axeStatus,createStore,goods,plankStatus} from '../src/wild/inventory.js'
import {dayLength,weatherAt} from '../src/wild/weather.js'
import {carriedTool,craftRecipe,discoverRecipesFor,goodsCategories,gunAmmo,rawMeatMeta,rawRisk,recipeById,recipeCategories,
  recipeIngredients,recipes,recipeStatus,recipesUsing,recipeYield,shelfLife,starterRecipes,survivalGoods} from '../src/wild/survival-catalog.js'
import {applySleep,canSleep,chillAt,createPerishables,createSurvivalState,exertion,exhausted,exposureSummary,freezing,
  sleepStatus,survivalDrainRates,survivalModifiers} from '../src/wild/survival-state.js'

// Stores look stack sizes up in the inventory's own table.
Object.assign(goods,survivalGoods)

const dry={day:1,night:0,rain:0,cloud:0,wind:.25}
const storm={day:1,night:0,rain:1,cloud:1,wind:.8}
const night={day:0,night:1,rain:0,cloud:.1,wind:.3}
const ridge={weather:dry,snowCover:1},ridgeNight={weather:night,snowCover:1}
function kit(counts={},size=20){
  const bag=createStore(size)
  for(const [id,n] of Object.entries(counts))bag.set(id,n)
  return {bag,logs:0,axe:null,weapon:'knife'}
}
const held=s=>Object.fromEntries([...new Set(s.bag.cells.filter(Boolean).map(c=>c.id))].sort().map(id=>[id,s.bag.count(id)]))
// Step at a coarse, steady rate and add up any harm from the cold.
function live(state,seconds,env,dt=.25){
  let hurt=0
  for(let i=0;i<Math.round(seconds/dt);i++)hurt+=state.step(dt,env)
  return hurt
}
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,a+' is not close to '+b)

test('Every new item has a name, a stack size, a category and a description',()=>{
  const ids=['rope','cloth','resin','fiber','feather','hide','bone','tape','wire','battery','bottle','canteen','tarp','charcoal','salt','seeds','jerrycan','parts','herbs','twine','flare','arrow',
    'ammo45','ammo9','ammo12g','ammo762','ammo556','ammo308','gunParts','gunpowder','brass',
    'fish','cookedVenison','cookedRabbit','cookedFish','jerky','saltedFish','stew','dirtyWater','cleanWater','purifyTab','bandage','poultice',
    'cookpot','modernAxe','chainsaw','shovel','headlamp','radio','binoculars','boltcutters','climbing','torch','bow','fishingRod','snare','oilskin','hideWrap','parka']
  assert.deepEqual(Object.keys(survivalGoods).sort(),ids.sort())
  for(const [id,item] of Object.entries(survivalGoods)){
    assert.ok(item.name&&item.desc,id)
    assert.ok(Number.isInteger(item.stack)&&item.stack>0,id)
    assert.ok(goodsCategories[item.category],id)
    if(item.wearable)assert.ok(['outer','head'].includes(item.wearable),id)
    if(item.nutrition||item.hydration||item.heal)assert.ok(item.verb,id)
    for(const k of ['rainResist','coldResist'])if(k in item)assert.ok(item[k]>0&&item[k]<1,id)
  }
  const stacks={rope:4,cloth:8,fiber:10,feather:12,canteen:1,arrow:12,fish:3,jerky:6,stew:2,purifyTab:8,snare:3,parka:1}
  for(const [id,n] of Object.entries(stacks))assert.equal(survivalGoods[id].stack,n,id)
  assert.deepEqual([shelfLife.get('venison'),shelfLife.get('rabbit'),shelfLife.get('jerky')],[1.2,1.2,8])
  assert.equal(shelfLife.has('rope'),false)
  assert.equal(rawRisk('venison'),rawMeatMeta.venison.rawRisk)
  assert.ok(rawRisk('fish')>0&&rawRisk('dirtyWater')>0);assert.equal(rawRisk('cookedFish'),0)
})

test('Every recipe can be drawn, filed under a tab, discovered and made from real items',()=>{
  assert.deepEqual(recipes.slice(0,2).map(r=>r.id),['axe','wood'])
  assert.deepEqual(starterRecipes,['axe','wood'])
  assert.equal(recipeById.size,recipes.length)
  const tabs=recipeCategories.map(c=>c.id)
  assert.deepEqual(tabs,['tools','camp','food','gear','arms','aid'])
  for(const tab of tabs)assert.ok(recipes.some(r=>r.category===tab),tab)
  for(const r of recipes){
    assert.ok(tabs.includes(r.category),r.id)
    // One free pocket always has to be enough for a batch. A firearm goes to
    // a weapon slot instead.
    if(r.gun)assert.ok(gunAmmo[r.output]&&!goods[r.output]&&r.count===1&&r.unique&&r.needsWorkbench,r.id)
    else assert.ok(goods[r.output]&&r.count>0&&r.count<=goods[r.output].stack,r.id)
    assert.ok(r.name&&r.summary&&r.time>0,r.id)
    assert.equal(r.notes.length,3,r.id);assert.ok(r.notes.every(n=>n&&n.length<=26),r.id)
    for(const list of [r.ingredients,...r.altIngredients??[]])for(const [id,n] of Object.entries(list)){
      assert.ok(goods[id],r.id+' needs '+id);assert.ok(n>0&&n<=99);assert.notEqual(id,r.output)
    }
    assert.ok(r.discoverFrom.length&&r.discoverFrom.every(id=>goods[id]),r.id)
  }
  assert.equal(recipeYield(kit({modernAxe:1}),'wood'),3)
  assert.ok(3<=goods.wood.stack)
})

test('The catalog imports nothing, so the inventory can spread it into its own table',()=>{
  assert.doesNotMatch(readFileSync(new URL('../src/wild/survival-catalog.js',import.meta.url),'utf8'),/^import\b/m)
})

test('Touching a material teaches its recipes once',()=>{
  const known=new Set(starterRecipes)
  assert.deepEqual(discoverRecipesFor('rope',known).sort(),['bow','hideWrap','jerky'])
  assert.deepEqual(discoverRecipesFor('resin',known).sort(),['poultice','torch'])
  assert.equal(known.size,2,'looking does not teach')
  assert.deepEqual(discoverRecipesFor('stick',new Set()),['bow','arrow'],'starters are never news')
  assert.deepEqual(discoverRecipesFor('bone',known),['arrow','fishingRod'])

  const state=createSurvivalState()
  assert.deepEqual(state.discover('rope').sort(),['bow','hideWrap','jerky'])
  assert.deepEqual(state.discover('rope'),[])
  // Hide shares the cloak with rope, and twine shares the bow.
  assert.deepEqual(state.discover('hide'),[])
  assert.deepEqual(state.discover('twine').sort(),['fishingRod','snare'])
  const batch=state.discover(['resin','herbs','resin'])
  assert.equal(new Set(batch).size,batch.length);assert.ok(batch.includes('stew'))
  // Everything can be learned from something found in the valley.
  state.discover(Object.keys(goods))
  assert.equal(state.discovered.size,recipes.length)
})

test('View recipe lists known uses, including substitutes and tools',()=>{
  const ids=(id,known)=>recipesUsing(id,known).map(r=>r.id)
  assert.deepEqual(ids('stick',starterRecipes),['axe'])
  assert.deepEqual(ids('hatchet'),['wood']);assert.deepEqual(ids('modernAxe'),['wood'])
  assert.deepEqual(ids('twine',new Set(['bow'])),['bow'])
  assert.deepEqual(ids('cookpot',['boilWater','stew']),['boilWater','stew'])
  assert.deepEqual(ids('cookpot',starterRecipes),[])
})

test('Axe and plank recipes agree with the original inventory rules',()=>{
  const cases=[{},{stick:2},{stick:2,rock:1},{axe:1},{hatchet:1},{log:1},{log:1,axe:1},{log:2,hatchet:1,wood:3}]
  for(const counts of cases)for(const size of [2,3,20])for(const logs of [0,1,2]){
    const s=kit(counts,size);s.logs=logs
    const label=JSON.stringify({counts,size,logs})
    assert.equal(recipeStatus(s,'wood'),plankStatus(s),label)
    assert.equal(recipeStatus(s,'axe'),logs?'loaded':axeStatus(s.bag),label)
  }
  const s=kit({axe:1});s.axe='axe'
  assert.equal(recipeStatus(s,'axe'),'equipped')
  assert.equal(recipeStatus(s,'nothing'),null);assert.equal(craftRecipe(s,'nothing').ok,false)
})

test('Crafting spends exactly what is printed and nothing when it fails',()=>{
  const s=kit({stick:3,rock:2,feather:1})
  assert.deepEqual(craftRecipe(s,'arrow'),{ok:true,output:'arrow',count:4})
  assert.deepEqual(held(s),{arrow:4,rock:1,stick:2})
  const before=s.bag.save()
  assert.deepEqual(craftRecipe(s,'arrow'),{ok:false,status:'missing'})
  assert.deepEqual(s.bag.save(),before)
  assert.equal(craftRecipe(s,'axe').output,'axe')
  assert.deepEqual(held(s),{arrow:4,axe:1})
  // Both hands are needed for anything except splitting the log itself.
  const carrying=kit({cloth:2});carrying.logs=1
  assert.equal(recipeStatus(carrying,'bandage'),'loaded')
})

test('Twine stands in for rope, but only when rope is short or would not fit',()=>{
  for(const [id,rest,output] of [['bow',{stick:2},'bow'],['hideWrap',{hide:2},'hideWrap']]){
    const both=kit({...rest,rope:1,twine:2})
    assert.deepEqual(recipeIngredients(both,id),{...rest,rope:1})
    assert.ok(craftRecipe(both,id).ok);assert.deepEqual(held(both),{[output]:1,twine:2})
    assert.equal(recipeStatus(both,id),'owned')
    const cord=kit({...rest,twine:2})
    assert.ok(craftRecipe(cord,id).ok);assert.deepEqual(held(cord),{[output]:1})
    assert.equal(recipeStatus(kit({...rest,twine:1}),id),'missing')
  }
  const snare=kit({stick:2,twine:1})
  assert.ok(craftRecipe(snare,'snare').ok)
  const tight=kit({stick:3,rope:2,twine:2},3)
  assert.deepEqual(recipeIngredients(tight,'bow'),{stick:2,twine:2})
  assert.ok(craftRecipe(tight,'bow').ok);assert.deepEqual(held(tight),{bow:1,rope:2,stick:1})
})

test('A modern axe gets three planks from a log, on the shoulder or in the pack',()=>{
  const s=kit({log:1,hatchet:1})
  assert.equal(craftRecipe(s,'wood').count,2)
  const modern=kit({log:1,axe:1,modernAxe:1});modern.logs=1
  assert.equal(carriedTool(modern.bag,'axe'),'modernAxe')
  assert.deepEqual(craftRecipe(modern,'wood'),{ok:true,output:'wood',count:3})
  assert.equal(modern.logs,0);assert.equal(modern.bag.count('log'),1)
  assert.equal(craftRecipe(modern,'wood').count,3)
  assert.equal(modern.bag.count('wood'),6);assert.equal(modern.bag.count('log'),0)
  assert.equal(recipeStatus(modern,'wood'),'missing')
  // A saw fells trees. It does not split them.
  assert.equal(recipeStatus(kit({log:1,chainsaw:1}),'wood'),'tool')
  // Room for two boards is not room for three.
  const tight=kit({modernAxe:1,wood:2},2);tight.logs=1
  assert.equal(recipeStatus(tight,'wood'),'full')
  assert.equal(craftRecipe(tight,'wood').ok,false);assert.equal(tight.logs,1)
})

test('Fire, pot, bench and snow are checked in the order they are asked for',()=>{
  const water=kit({dirtyWater:1})
  assert.equal(recipeStatus(water,'boilWater',{nearFire:true}),'tool')
  water.bag.add('cookpot',1)
  assert.equal(recipeStatus(water,'boilWater'),'fire')
  assert.ok(craftRecipe(water,'boilWater',{nearFire:true}).ok)
  assert.deepEqual(held(water),{cleanWater:1,cookpot:1})
  assert.equal(recipeStatus(water,'meltSnow',{nearFire:true,snowCover:.25}),'snow')
  assert.ok(craftRecipe(water,'meltSnow',{nearFire:true,snowCover:.6}).ok)
  assert.equal(water.bag.count('cleanWater'),2)

  const bench=kit({metal:1,tape:1,wire:1})
  assert.equal(recipeStatus(bench,'repairKit',{nearFire:true}),'workbench')
  assert.equal(craftRecipe(bench,'repairKit',{nearWorkbench:true}).output,'parts')
  const cook=kit({venison:2,cleanWater:1,herbs:1,cookpot:1,rope:1})
  assert.equal(recipeStatus(cook,'cookVenison'),'fire')
  assert.ok(craftRecipe(cook,'stew',{nearFire:true}).ok)
  // The drying line is used, not used up.
  assert.ok(craftRecipe(cook,'jerky',{nearFire:true}).ok)
  assert.deepEqual(held(cook),{cookpot:1,jerky:1,rope:1,stew:1})
  const tablet=kit({dirtyWater:1,purifyTab:2})
  assert.ok(craftRecipe(tablet,'filterWater').ok)
  assert.deepEqual(held(tablet),{cleanWater:1,purifyTab:1})
})

test('A full pack can still craft when an ingredient empties a real pocket',()=>{
  const s=kit({cloth:2,rock:6},2)
  assert.equal(s.bag.room('bandage'),0)
  assert.ok(craftRecipe(s,'bandage').ok);assert.deepEqual(held(s),{bandage:1,rock:6})
  const full=kit({cloth:3,rock:6},2),before=full.bag.save()
  assert.equal(recipeStatus(full,'bandage'),'full')
  assert.deepEqual(craftRecipe(full,'bandage'),{ok:false,status:'full'})
  assert.deepEqual(full.bag.save(),before)
  // Emptying an overflow place does not make a pocket.
  const over=kit({},1);over.bag.load([{id:'rock',count:6},{id:'cloth',count:2}])
  assert.equal(recipeStatus(over,'bandage'),'full')
})

test('Clothing already worn is not offered again',()=>{
  const s=kit({hide:2,rope:1});s.survival=createSurvivalState()
  assert.equal(recipeStatus(s,'hideWrap'),'ready')
  s.survival.wear('hideWrap')
  assert.equal(recipeStatus(s,'hideWrap'),'equipped')
})

test('Rain soaks through, a raincoat slows it down and a roof stops it',()=>{
  const bare=createSurvivalState(),coat=createSurvivalState(),hut=createSurvivalState(),jeep=createSurvivalState(),swim=createSurvivalState()
  assert.equal(coat.wear('oilskin'),null)
  live(bare,90,{weather:storm});live(coat,90,{weather:storm})
  live(hut,90,{weather:storm,indoors:true});live(jeep,90,{weather:storm,vehicle:true})
  assert.equal(bare.wetness,1);assert.equal(exposureSummary(bare).wetLabel,'Soaked')
  assert.ok(coat.wetness>.1&&coat.wetness<.25,String(coat.wetness))
  assert.equal(hut.wetness,0);assert.equal(jeep.wetness,0)
  // A coat is no help in the river.
  swim.wear('oilskin');live(swim,4,{weather:dry,swimming:true})
  assert.equal(swim.wetness,1)
})

test('A stove dries clothes in about 25 seconds, sunshine in minutes',()=>{
  const time=env=>{
    const state=createSurvivalState();state.wetness=1
    let t=0
    while(state.wetness>.02&&t<4000){state.step(.25,env);t+=.25}
    return t
  }
  const stove=time({weather:storm,indoors:true,nearFire:true}),campfire=time({weather:dry,nearFire:true})
  const sun=time({weather:dry}),dark=time({weather:night})
  assert.ok(stove>18&&stove<28,'stove '+stove);assert.ok(campfire>18&&campfire<28,'campfire '+campfire)
  assert.ok(sun>200&&sun<400,'sun '+sun);assert.ok(dark>sun*2,'night '+dark)
  // Heat fades with distance when the caller knows it.
  assert.ok(time({weather:dry,heat:.4})>campfire*1.5)
})

test('Pine Ridge freezes the unprepared, while a cloak or parka holds',()=>{
  const states=Object.fromEntries(['none','oilskin','hideWrap','parka'].map(id=>{
    const state=createSurvivalState();if(id!=='none')state.wear(id)
    return [id,{state,hurt:live(state,600,ridgeNight)}]
  }))
  assert.ok(states.none.state.cold>freezing);assert.ok(states.none.hurt>0)
  assert.equal(exposureSummary(states.none.state).coldLabel,'Freezing')
  for(const id of ['hideWrap','parka']){
    assert.ok(states[id].state.cold<freezing,id);assert.equal(states[id].hurt,0,id)
  }
  assert.ok(states.parka.state.cold<states.hideWrap.state.cold&&states.hideWrap.state.cold<states.oilskin.state.cold)
  assert.ok(states.none.state.cold>states.oilskin.state.cold)
  // The valley floor is comfortable by day and only cool by night.
  const valley=createSurvivalState();live(valley,900,{weather:dry})
  assert.equal(exposureSummary(valley).coldLabel,'Warm')
  live(valley,900,{weather:night});assert.equal(exposureSummary(valley).coldLabel,'Cool')
})

test('Cold follows wetness, wind and night, and shelter, heat and hot food answer it',()=>{
  const state=createSurvivalState(),base=chillAt(state,ridge)
  assert.ok(chillAt(state,ridgeNight)>base)
  assert.ok(chillAt(state,{...ridge,weather:storm})>base)
  assert.ok(chillAt(state,{...ridge,indoors:true})<base*.6)
  assert.equal(chillAt(state,{...ridge,nearFire:true}),0)
  state.consume('stew');assert.ok(state.warmthBuff>200)
  assert.ok(chillAt(state,ridge)<base-.2)
  state.warmthBuff=0;state.wetness=1;assert.ok(chillAt(state,{weather:night})>chillAt(createSurvivalState(),{weather:night})+.3)
  // A soaked parka keeps out less than a dry one.
  const parka=createSurvivalState();parka.wear('parka')
  const worn=chillAt(parka,ridge);parka.wetness=1
  assert.ok(chillAt(parka,ridge)-worn>.3)
})

test('Freezing hurts lightly after a warning, saps stamina, and a fire ends it',()=>{
  const state=createSurvivalState();state.cold=.95
  const env={weather:storm,snowCover:1}
  assert.equal(live(state,19,env),0)
  const minute=live(state,60,env)
  assert.ok(minute>=12&&minute<=26,String(minute))
  assert.ok(survivalModifiers(state).staminaMax<.8);assert.ok(survivalModifiers(state).aimSway>0)
  assert.match(exposureSummary(state).warnings[0],/Freezing/)
  live(state,40,{...env,nearFire:true})
  assert.ok(state.cold<.2,String(state.cold))
  assert.deepEqual(exposureSummary(state).warnings.filter(w=>/Freezing/.test(w)),[])
  // Warming up starts the grace period over.
  state.cold=.95;assert.equal(live(state,19,env),0)
})

test('The result does not depend on the frame rate',()=>{
  const a=createSurvivalState(),b=createSurvivalState(),env={weather:storm,snowCover:.8}
  const x=live(a,120,env,1/240),y=live(b,120,env,1/30)
  for(const k of ['wetness','cold','fatigue'])near(a[k],b[k],.004)
  assert.ok(Math.abs(x-y)<=3)
  const real=createSurvivalState()
  for(let t=0,w={};t<dayLength;t+=.5)real.step(.5,{weather:weatherAt(t,725,w),snowCover:0})
  for(const k of ['wetness','cold','fatigue'])assert.ok(real[k]>=0&&real[k]<=1,k)
})

test('A long day ends in exhaustion, and a night in bed clears it',()=>{
  const state=createSurvivalState(),hard=createSurvivalState()
  live(state,dayLength*.5,{weather:dry});live(hard,dayLength*.5,{weather:dry,effort:1})
  assert.ok(state.fatigue>.45&&state.fatigue<.55);assert.ok(hard.fatigue>exhausted)
  assert.equal(exposureSummary(hard).fatigueLabel,'Exhausted')
  assert.ok(survivalModifiers(hard).staminaRecovery<1&&survivalModifiers(hard).aimSway>0)
  assert.deepEqual(survivalModifiers(state),{staminaMax:1,staminaRecovery:1,aimSway:0,shiver:0})

  const s={phase:'ground',survival:hard,time:500,survived:480,hunger:80,hydration:70,team:null}
  const bed={bed:true,claimed:true}
  assert.ok(canSleep(s,bed))
  assert.equal(sleepStatus(s,{bed:true}),'bed');assert.equal(sleepStatus(s,{nearFire:true}),'bed')
  assert.equal(sleepStatus(s,{...bed,threat:true}),'danger')
  assert.equal(sleepStatus({...s,vehicle:{}},bed),'busy')
  hard.cold=.8;assert.equal(sleepStatus(s,bed),'cold');assert.ok(canSleep(s,{...bed,nearFire:true}))
  const night=applySleep(s,8)
  near(night.seconds,dayLength/3);near(s.time,500+dayLength/3)
  assert.equal(s.survived,480,'the horde clock does not jump')
  assert.equal(hard.fatigue,0);assert.equal(hard.cold,0)
  assert.equal(exposureSummary(hard).fatigueLabel,'Rested')
  assert.ok(s.hunger<80&&s.hunger>60&&s.hydration<70&&s.hydration>50)
  assert.equal(sleepStatus(s,bed),'rested');assert.equal(canSleep(s,bed),false)
})

test('A breach cuts sleep short, and a squad rests without moving the clock',()=>{
  const tired=()=>{const v=createSurvivalState();v.fatigue=1;v.cold=.5;return v}
  const woken={survival:tired(),time:0,hunger:90,hydration:90},slept={survival:tired(),time:0,hunger:90,hydration:90}
  assert.equal(applySleep(woken,3,true).interrupted,true);applySleep(slept,3)
  near(woken.time,dayLength/8);assert.ok(woken.survival.fatigue>slept.survival.fatigue&&woken.survival.fatigue<1)
  const s={phase:'ground',team:{},survival:tired(),time:44,hunger:90,hydration:90}
  assert.ok(canSleep(s,{nearFire:true}))
  assert.deepEqual(applySleep(s),{hours:8,seconds:0,rest:true,interrupted:false})
  assert.equal(s.survival.fatigue,0);assert.deepEqual([s.time,s.hunger,s.hydration],[44,90,90])
  assert.equal(applySleep(s,NaN).hours,0)
})

test('Raw meat and creek water make a survivor sick. Medicine or time cures it',()=>{
  for(const id of ['venison','rabbit','fish','dirtyWater']){
    const state=createSurvivalState()
    assert.equal(state.consume(id).sickened,true,id)
    assert.ok(state.sickness>.35);assert.equal(exposureSummary(state).sickLabel,'Sick')
    assert.ok(survivalModifiers(state).staminaMax<1)
    assert.ok(survivalDrainRates(state,0).hydration>survivalDrainRates(createSurvivalState(),0).hydration)
  }
  for(const id of ['poultice','med']){
    const state=createSurvivalState();state.consume('venison')
    const effect=state.consume(id)
    assert.ok(effect.cured&&effect.heal>0);assert.equal(state.sickness,0)
  }
  const state=createSurvivalState();state.consume('venison');state.consume('bandage')
  assert.ok(state.sickness>0,'a bandage is not medicine')
  live(state,dayLength*.3,{weather:dry});assert.equal(state.sickness,0)
  const cooked=state.consume('cookedVenison')
  assert.deepEqual(cooked,{nutrition:55,hydration:0,heal:0,sickened:false,cured:false})
  assert.ok(state.warmthBuff>0)
  assert.deepEqual([state.consume('food').nutrition,state.consume('water').hydration,state.consume('jerky').hydration],[55,55,-5])
})

test('Calm survivors last days, hard work costs more, and classic rates are untouched',()=>{
  const state=createSurvivalState()
  const calm={...survivalDrainRates(state,0)}
  near(100/calm.hunger/60,36,.1);near(100/calm.hydration/60,29.7,.1)
  const run=survivalDrainRates(state,1)
  assert.ok(run.hunger>calm.hunger*2&&run.hydration>calm.hydration*2)
  state.cold=.95;assert.ok(survivalDrainRates(state,0).hunger>calm.hunger*1.5)
  for(const effort of [0,.5,1])assert.deepEqual(survivalDrainRates(state,effort,false),{hunger:.071+.04*effort,hydration:.105+.08*effort})
  assert.deepEqual(survivalDrainRates({},0),{hunger:.071,hydration:.105})
  assert.equal(exertion({}),0);assert.equal(exertion({sprint:1}),1)
  assert.equal(exertion({axe:'axe',fireAge:.2}),.85)
  assert.ok(exertion({logs:2,move:1})>exertion({logs:1,move:1})&&exertion({logs:1,move:1})>0)
})

test('A classic run never notices the weather or raw meat',()=>{
  const state=createSurvivalState({survivalMode:false})
  assert.equal(live(state,600,{weather:storm,snowCover:1,swimming:true}),0)
  assert.equal(state.consume('venison').sickened,false)
  assert.deepEqual([state.wetness,state.cold,state.fatigue,state.sickness],[0,0,0,0])
  const bag=createStore(5);bag.add('venison',3)
  state.spoil(0,[{store:bag}]);assert.deepEqual(state.spoil(dayLength*9,[{store:bag}]),[])
  assert.equal(bag.count('venison'),3)
})

test('Meat turns after a day, and lasts twice as long in the snow',()=>{
  const p=createPerishables(),warm=createStore(5),snow=createStore(5),chest=createStore(5)
  for(const bag of [warm,snow,chest])bag.add('venison',2)
  const places=[{key:'warm',store:warm},{key:'snow',store:snow,snowCover:.6},{key:'chest',store:chest,cold:true}]
  p.update(0,places);assert.equal(p.freshness('venison','warm'),1)
  assert.deepEqual(p.update(1.1,places),[])
  near(p.freshness('venison','warm'),1-1.1/1.2);near(p.freshness('venison','snow'),1-.55/1.2)
  assert.deepEqual(p.update(1.25,places),[{key:'warm',id:'venison',count:2}])
  assert.equal(warm.count('venison'),0);assert.equal(p.freshness('venison','warm'),null)
  assert.deepEqual(p.update(2.3,places),[])
  assert.deepEqual(p.update(2.45,places).map(x=>x.key),['snow','chest'])
  // Light snow is not cold enough.
  const thaw=createStore(5);thaw.add('fish',1)
  p.update(3,[{store:thaw,snowCover:.35}])
  assert.equal(p.update(4.3,[{store:thaw,snowCover:.35}]).length,1)
})

test('Food keeps its age when it is moved, and the oldest is eaten first',()=>{
  const p=createPerishables(),bag=createStore(5),chest=createStore(5)
  const places=[{store:bag},{key:'chest',store:chest}]
  bag.add('rabbit',2);p.update(0,places)
  p.update(.8,places)
  bag.remove('rabbit',2);chest.add('rabbit',2);p.update(.8,places)
  near(p.freshness('rabbit','chest'),1-.8/1.2);assert.equal(p.freshness('rabbit'),null)
  chest.add('rabbit',1);p.update(.9,places)
  chest.remove('rabbit',2);p.update(1,places)
  near(p.freshness('rabbit','chest'),1-.1/1.2,1e-9)
  // Cooking starts a new clock, and unrelated goods are never touched.
  bag.add('cookedRabbit',1);bag.add('rope',4);p.update(1,places)
  assert.equal(p.freshness('cookedRabbit'),1)
  assert.deepEqual(p.update(30,places).map(x=>x.id).sort(),['cookedRabbit','rabbit'])
  assert.equal(bag.count('rope'),4)
})

test('Clothing, headlamp, radio, notes and map marks',()=>{
  const state=createSurvivalState()
  assert.equal(state.cycleHeadlamp(),'off','no lamp to switch on')
  assert.equal(state.wear('headlamp'),null)
  assert.deepEqual([1,2,3].map(()=>state.cycleHeadlamp()),['white','red','off'])
  state.cycleHeadlamp();assert.equal(state.takeOff('head'),'headlamp');assert.equal(state.headlampMode,'off')
  assert.equal(state.wear('oilskin'),null);assert.equal(state.wear('parka'),'oilskin')
  assert.equal(state.wear('rope'),false);assert.equal(state.wornOuter,'parka')
  assert.equal(state.tune(151.625),151.625);assert.equal(state.tune(999),174);assert.equal(state.tune('x'),174)
  assert.equal(state.readNote('lookout'),true);assert.equal(state.readNote('lookout'),false)
  const a=state.mark({x:4,z:-9,label:'Cache',kind:'loot'}),b=state.mark({x:1,z:1})
  assert.notEqual(a.id,b.id);assert.equal(state.mark({x:NaN,z:0}),null)
  assert.ok(state.unmark(a.id));assert.equal(state.unmark(a.id),false);assert.deepEqual(state.mapMarks,[b])
  // The next helicopter brings a fresh body with the same knowledge.
  state.discover('rope');state.fatigue=.9;state.resetBody()
  assert.ok(state.fatigue===0&&!state.wornOuter&&state.discovered.has('bow')&&state.notesRead.has('lookout'))
  state.reset();assert.deepEqual([...state.discovered],starterRecipes);assert.equal(state.mapMarks.length,0)
})

test('A save survives JSON and carries on exactly where it left off',()=>{
  const state=createSurvivalState(),bag=createStore(5);bag.add('fish',2)
  state.wear('hideWrap');state.wear('headlamp');state.cycleHeadlamp();state.cycleHeadlamp()
  state.discover(['resin','rope']);state.readNote('mill');state.mark({x:12,z:-40,label:'Creek ford',kind:'water'})
  state.radioOn=true;state.tune(155.5);state.consume('dirtyWater');state.consume('stew')
  live(state,200,{weather:storm,snowCover:1});state.spoil(0,[{store:bag}]);state.spoil(400,[{store:bag}])
  const data=JSON.parse(JSON.stringify(state.save())),copy=createSurvivalState({data})
  assert.deepEqual(copy.save(),state.save())
  assert.equal(copy.headlampMode,'red');assert.ok(copy.discovered instanceof Set&&copy.notesRead.has('mill'))
  for(const s of [state,copy])live(s,60,ridgeNight)
  assert.deepEqual(copy.save(),state.save())
  assert.equal(copy.perishables.freshness('fish'),state.perishables.freshness('fish'))
  // Later changes to the copy stay out of the saved data.
  copy.mapMarks[0].label='x';assert.equal(data.mapMarks[0].label,'Creek ford')
  const classic=createSurvivalState({survivalMode:false})
  assert.equal(createSurvivalState({data:classic.save()}).survivalMode,false)
})

test('Old and damaged saves load as a healthy survivor',()=>{
  const blank=createSurvivalState().save()
  for(const data of [undefined,null,0,'x',[],{},{health:80,hunger:50}])
    assert.deepEqual(createSurvivalState({data}).save(),blank)
  assert.equal(createSurvivalState({survivalMode:false,data:{}}).survivalMode,false)
  const bad=createSurvivalState({data:{
    survivalMode:'yes',wetness:NaN,cold:'0.9',fatigue:Infinity,sickness:{},warmthBuff:-4,shivered:1e9,
    wornOuter:'headlamp',wornHead:'constructor',headlampMode:'white',radioOn:1,radioFreq:null,
    discovered:['axe','nope',3,'torch','torch'],notesRead:[1,null,'mill'],
    mapMarks:[null,{x:'4',z:1},{id:7,x:1,z:2,label:9},{id:7,x:3,z:4,label:'a'.repeat(99),kind:'camp'}],
    perishables:{bag:{day:'soon',stock:{fish:[[1,0]]}},chest:null,shed:{day:1,stock:{fish:[[2,.5],[-1,0],['3',1],null],rope:[[4,0]],constructor:[[1,1]],stew:5}}}
  }})
  assert.deepEqual(blank,{...bad.save(),discovered:blank.discovered,notesRead:[],mapMarks:[],perishables:{},shivered:0})
  assert.deepEqual([...bad.discovered],['axe','wood','torch']);assert.deepEqual([...bad.notesRead],['mill'])
  assert.equal(bad.mapMarks.length,2);assert.equal(new Set(bad.mapMarks.map(m=>m.id)).size,2)
  assert.ok(bad.mapMarks.every(m=>typeof m.label==='string'&&m.label.length<=32))
  assert.deepEqual(bad.save().perishables,{shed:{day:1,stock:{fish:[[2,.5]]}}})
  const big=createSurvivalState({data:{wetness:7,cold:-2,mapMarks:Array.from({length:500},()=>({x:0,z:0}))}})
  assert.deepEqual([big.wetness,big.cold],[1,0]);assert.ok(big.mapMarks.length<=40)
  assert.ok(Number.isFinite(live(bad,30,ridge)));assert.ok(Number.isFinite(bad.cold+bad.wetness))
  // Loading twice leaves nothing behind from the first run.
  bad.load(null);assert.deepEqual(bad.save(),blank)
})
