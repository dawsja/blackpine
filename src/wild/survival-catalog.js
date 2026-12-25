// What the valley can be turned into: materials, meals, tools and clothing,
// and the recipes that connect them. Inventory spreads these goods into its
// own table, so this module must not import anything from the game.

export const goodsCategories={
  material:'Materials',food:'Food',water:'Water',aid:'Medicine',
  tool:'Tools',hunting:'Hunting',clothing:'Clothing'
}
// `warmth` is the comfort of a hot meal, `fuel` is seconds on a campfire and
// `rawRisk` is how hard it hits the stomach (true is the usual dose).
// `coldResist` and `rainResist` are the share of the weather kept out.
export const survivalGoods={
  rope:{name:'Marine rope',stack:4,category:'material',desc:'Tarred three-strand line off the docks. Holds a load wet or dry.'},
  cloth:{name:'Cloth rags',stack:8,category:'material',fuel:15,desc:'Torn sheets and shirts. Good for dressings, wicks and filters.'},
  resin:{name:'Pine resin',stack:6,category:'material',fuel:45,desc:'Sticky amber from a scored trunk. Burns hot and seals wounds.'},
  fiber:{name:'Plant fiber',stack:10,category:'material',fuel:10,desc:'Stripped nettle and bark. Twist three strands into twine.'},
  feather:{name:'Feathers',stack:12,category:'material',desc:'Stiff wing feathers for fletching.'},
  hide:{name:'Deer hide',stack:3,category:'material',desc:'Scraped and heavy. The wind does not get through it.'},
  bone:{name:'Bone',stack:6,category:'material',desc:'Dense leg bone. Carve it into arrowheads or a fishhook.'},
  tape:{name:'Duct tape',stack:4,category:'material',desc:'Half a roll. Fixes most things for a while.'},
  wire:{name:'Wire coil',stack:6,category:'material',desc:'Soft steel fence wire. Bends by hand and holds its shape.'},
  battery:{name:'Batteries',stack:6,category:'material',desc:'Loose cells for a headlamp or a radio.'},
  bottle:{name:'Empty bottle',stack:4,category:'material',container:{holds:'water',capacity:1},desc:'Clear plastic with a good cap. Fill it at the creek.'},
  canteen:{name:'Field canteen',stack:1,category:'water',container:{holds:'water',capacity:4},desc:'Steel canteen in a felt cover. Carries four drinks.'},
  tarp:{name:'Tarp',stack:2,category:'material',desc:'Blue woven sheet with brass eyelets. Sheds rain.'},
  charcoal:{name:'Charcoal',stack:8,category:'material',fuel:150,desc:'Light, black and clean burning. Also takes the taste out of water.'},
  salt:{name:'Sea salt',stack:6,category:'material',desc:'Coarse grey salt from the headland. Keeps fish for a week.'},
  seeds:{name:'Seed packet',stack:6,category:'material',desc:'Beans, squash and kale. Sow in turned soil.'},
  jerrycan:{name:'Fuel can',stack:1,category:'tool',container:{holds:'fuel',capacity:20},desc:'Twenty litres when full. Feeds vehicles, saws and generators.'},
  parts:{name:'Spare parts',stack:4,category:'material',desc:'Clamps, belts and a patched hose. Enough for one repair.'},
  herbs:{name:'Wild herbs',stack:8,category:'aid',desc:'Yarrow and pine tips. Bitter, and good for a wound or a pot.'},
  twine:{name:'Plant twine',stack:6,category:'material',fuel:12,desc:'Hand-laid cord. Two lengths do the work of one rope.'},
  flare:{name:'Road flare',stack:4,category:'tool',desc:'Burns ~35 s; lures infected away.'},
  arrow:{name:'Field arrow',stack:12,category:'hunting',desc:'Split shaft, stone or bone point, three feathers. Often recoverable.'},
  // Every firearm takes one of these and nothing else. `caliberFor` names it.
  ammo45:{name:'.45 ACP',stack:36,category:'hunting',caliberFor:'usp',desc:'Heavy pistol cartridges for the USP .45.'},
  ammo9:{name:'9×19mm',stack:50,category:'hunting',caliberFor:'mp5',desc:'Parabellum rounds for the MP5A3.'},
  ammo12g:{name:'12 Gauge',stack:18,category:'hunting',caliberFor:'shotgun',desc:'00 buckshot shells for the M590 Mag-Fed.'},
  ammo762:{name:'7.62×39mm',stack:45,category:'hunting',caliberFor:'ak',desc:'Intermediate rifle rounds for the AK-47.'},
  ammo556:{name:'5.56×45mm',stack:45,category:'hunting',caliberFor:'carbine',desc:'High-velocity NATO rounds for the M4A1.'},
  ammo308:{name:'.308 Win',stack:20,category:'hunting',caliberFor:'scout',desc:'Full-power hunting cartridges for the M700 Scout.'},
  gunParts:{name:'Firearm parts',stack:4,category:'material',desc:'Trigger group, springs and bolt carrier. Restore firearms at a workbench.'},
  gunpowder:{name:'Rifle powder',stack:8,category:'material',desc:'Smokeless propellant and primers. Keep dry for hand-loading.'},
  brass:{name:'Spent brass',stack:24,category:'material',desc:'Salvaged cartridge cases. Resize and reload at a workbench.'},

  fish:{name:'Raw trout',stack:3,verb:'Eat',category:'food',nutrition:32,rawRisk:true,spoilDays:1.2,desc:'Cold and bright from the creek. Cook it first.'},
  cookedVenison:{name:'Roasted venison',stack:3,verb:'Eat',category:'food',nutrition:55,warmth:.18,spoilDays:1.8,desc:'Seared over coals. Warms the hands and the stomach.'},
  cookedRabbit:{name:'Roasted rabbit',stack:3,verb:'Eat',category:'food',nutrition:42,warmth:.14,spoilDays:1.8,desc:'Lean, crisp at the edges.'},
  cookedFish:{name:'Grilled fish',stack:3,verb:'Eat',category:'food',nutrition:40,warmth:.12,spoilDays:1.6,desc:'Skin side down until it flakes.'},
  jerky:{name:'Dried jerky',stack:6,verb:'Eat',category:'food',nutrition:38,hydration:-5,spoilDays:8,desc:'Tough smoked strips. Travels well. Drink with it.'},
  saltedFish:{name:'Salted fish',stack:4,verb:'Eat',category:'food',nutrition:42,hydration:-6,spoilDays:7,desc:'Packed in sea salt. Keeps for a week and leaves you thirsty.'},
  stew:{name:'Venison stew',stack:2,verb:'Eat',category:'food',nutrition:72,hydration:35,warmth:.35,spoilDays:2,desc:'Thick, hot and salted with herbs. The best meal in the valley.'},
  dirtyWater:{name:'Creek water',stack:3,verb:'Drink',category:'water',hydration:40,rawRisk:true,desc:'Clear enough to fool you. Boil or filter it.'},
  cleanWater:{name:'Boiled water',stack:3,verb:'Drink',category:'water',hydration:60,desc:'Safe to drink.'},
  purifyTab:{name:'Water tablets',stack:8,category:'water',desc:'One tablet makes one bottle safe. Tastes of a swimming pool.'},
  bandage:{name:'Cloth bandage',stack:4,verb:'Use bandage',category:'aid',heal:25,desc:'Clean strips, tightly rolled.'},
  poultice:{name:'Resin poultice',stack:4,verb:'Use poultice',category:'aid',heal:32,curesSickness:true,desc:'Herbs bound in warm resin. Draws a fever and closes a cut.'},

  cookpot:{name:'Cooking pot',stack:1,category:'tool',tool:'cookpot',desc:'Dented steel with a wire handle. Boils water and makes stew.'},
  modernAxe:{name:'Modern felling axe',stack:1,category:'tool',tool:'axe',axeTier:2,planksPerLog:3,chopPower:2,desc:'Forged head on a fibreglass haft. Wastes less of every log.'},
  chainsaw:{name:'Chainsaw',stack:1,category:'tool',tool:'chainsaw',axeTier:3,chopPower:3,fuelUse:true,desc:'Drops a pine in seconds. Drinks fuel and wakes the valley.'},
  shovel:{name:'Field shovel',stack:1,category:'tool',tool:'shovel',desc:'Folding steel blade. Turns soil and opens buried caches.'},
  headlamp:{name:'Headlamp',stack:1,verb:'Wear',category:'tool',tool:'headlamp',wearable:'head',desc:'White for the trail, red for a quiet camp.'},
  radio:{name:'Field radio',stack:1,category:'tool',tool:'radio',desc:'Handheld set. Turn the dial until somebody answers.'},
  binoculars:{name:'Binoculars',stack:1,category:'tool',tool:'binoculars',desc:'Seven by fifty. Read a town before you walk into it.'},
  boltcutters:{name:'Bolt cutters',stack:1,category:'tool',tool:'boltcutters',desc:'Long handles, chipped jaws. Opens chains and padlocks.'},
  climbing:{name:'Climbing rig',stack:1,category:'tool',tool:'climbing',desc:'Harness, slings and a rack of old steel. For fixed lines.'},
  torch:{name:'Resin torch',stack:1,category:'tool',tool:'torch',desc:'A wrapped head soaked in resin. Lights the way and starts fires.'},
  bow:{name:'Hunting bow',stack:1,category:'hunting',tool:'bow',desc:'Quiet at forty paces. Needs arrows.'},
  fishingRod:{name:'Fishing rod',stack:1,category:'hunting',tool:'fishingRod',desc:'Springy sapling with a wire or carved bone hook.'},
  snare:{name:'Rabbit snare',stack:3,category:'hunting',tool:'snare',desc:'A noose on a bent stake. Set it on a run and come back later.'},
  oilskin:{name:'Oilskin raincoat',stack:1,verb:'Wear',category:'clothing',wearable:'outer',rainResist:.85,coldResist:.25,desc:'Waxed deck coat. Keeps the rain out and little else.'},
  hideWrap:{name:'Hide cloak',stack:1,verb:'Wear',category:'clothing',wearable:'outer',rainResist:.25,coldResist:.65,desc:'Two hides laced at the shoulder. Warm until it soaks through.'},
  parka:{name:'Alpine parka',stack:1,verb:'Wear',category:'clothing',wearable:'outer',rainResist:.55,coldResist:.95,desc:'Down-filled ridge patrol issue. Made for Pine Ridge.'}
}
// What each firearm is chambered for. Classic runs still share one pool of
// plain `ammo`, which no firearm takes in a survival run.
export const gunAmmo={usp:'ammo45',mp5:'ammo9',shotgun:'ammo12g',ak:'ammo762',carbine:'ammo556',scout:'ammo308'}
export const caliberAmmoIds=Object.values(gunAmmo)
export const ammoForGun=id=>gunAmmo[id]??null
export const gunForAmmo=id=>Object.entries(gunAmmo).find(([,a])=>a===id)?.[0]??null
export const isCaliberAmmo=id=>caliberAmmoIds.includes(id)

// Classic runs eat raw meat without consequences. These only apply on top of
// the existing goods once a survival run asks for them.
export const rawMeatMeta={
  venison:{rawRisk:.45,spoilDays:1.2,survivalOnly:true},
  rabbit:{rawRisk:.45,spoilDays:1.2,survivalOnly:true}
}
const usualRisk=.45
export function rawRisk(id){
  const risk=survivalGoods[id]?.rawRisk??rawMeatMeta[id]?.rawRisk??0
  return risk===true?usualRisk:risk
}
// Everything that rots, with its shelf life in game days.
export const shelfLife=new Map(Object.entries({...survivalGoods,...rawMeatMeta})
  .filter(([,item])=>item.spoilDays).map(([id,item])=>[id,item.spoilDays]))

export const recipeCategories=[
  {id:'tools',name:'Tools & Timber'},
  {id:'camp',name:'Camp & Fire'},
  {id:'food',name:'Cooking & Water'},
  {id:'gear',name:'Hunting & Gear'},
  {id:'arms',name:'Arms & Ammo'},
  {id:'aid',name:'Warmth & Aid'}
]
// Each entry of altIngredients is a complete substitute list. `needsTool` is
// carried and kept. `unique` recipes stop at one, like the stone axe.
// `notes` are the three handwritten callouts on the drawing. A `gun` recipe
// makes an empty firearm, which goes to a weapon slot and never to the bag.
export const recipes=[
  {id:'axe',output:'axe',count:1,category:'tools',name:'Stone axe',summary:'Three swings fell a standing tree.',time:2,
    ingredients:{stick:2,rock:1},unique:true,starter:true,discoverFrom:['stick','rock'],
    notes:['Cord lashing','Flint edge','Wrapped grip']},
  {id:'wood',output:'wood',count:2,category:'tools',name:'Timber planks',summary:'One log yields two planks, or three under a modern axe.',time:2,
    ingredients:{log:1},needsTool:'axe',starter:true,discoverFrom:['log'],
    notes:['Split along grain','Hewn edge','End grain']},
  {id:'twine',output:'twine',count:1,category:'camp',name:'Plant twine',summary:'Three strands of fiber, twisted against each other.',time:1.5,
    ingredients:{fiber:3},discoverFrom:['fiber'],
    notes:['Twist away from you','Lay the strands back','Whip both ends']},
  {id:'torch',output:'torch',count:1,category:'camp',name:'Resin torch',summary:'Light to carry, and a flame to start a fire.',time:2.5,
    ingredients:{stick:1,cloth:1,resin:1},discoverFrom:['resin'],
    notes:['Resin soaked wrap','Leave a hand of bare wood','Tuck the loose end']},
  {id:'bandage',output:'bandage',count:1,category:'aid',name:'Cloth bandage',summary:'Closes a wound until something better turns up.',time:1.5,
    ingredients:{cloth:2},discoverFrom:['cloth'],
    notes:['Folded pad','Roll it tight','Cleanest side in']},
  {id:'poultice',output:'poultice',count:1,category:'aid',name:'Resin poultice',summary:'Heals, and settles a bad stomach.',time:3,
    ingredients:{cloth:1,resin:1,herbs:1},discoverFrom:['resin','herbs'],
    notes:['Crushed yarrow','Warm resin, not hot','Bind overnight']},
  {id:'bow',output:'bow',count:1,category:'gear',name:'Hunting bow',summary:'Takes game without waking the valley.',time:5,
    ingredients:{stick:2,rope:1},altIngredients:[{stick:2,twine:2}],unique:true,discoverFrom:['stick','rope','twine'],
    notes:['Notched tips','Leave the belly thick','Unstring when wet']},
  {id:'arrow',output:'arrow',count:4,category:'gear',name:'Field arrows',summary:'One straight stick with stone or bone makes four arrows.',time:3,
    ingredients:{stick:1,rock:1,feather:1},altIngredients:[{stick:1,bone:1,feather:1}],discoverFrom:['stick','feather','bow','bone'],
    notes:['Three vanes','Stone or bone point','Straighten over heat']},
  {id:'snare',output:'snare',count:1,category:'gear',name:'Rabbit snare',summary:'Set it on a run and check it later.',time:2.5,
    ingredients:{stick:2,wire:1},altIngredients:[{stick:2,twine:1}],discoverFrom:['wire','twine'],
    notes:['Fist-wide noose','Trigger notch','Stake it deep']},
  {id:'fishingRod',output:'fishingRod',count:1,category:'gear',name:'Fishing rod',summary:'For the creek and the end of the pier.',time:3.5,
    ingredients:{stick:2,twine:1,wire:1},altIngredients:[{stick:2,twine:1,bone:1}],unique:true,discoverFrom:['twine','wire','bone'],
    notes:['Wire or carved bone hook','Green tip bends','Line tied twice']},
  {id:'hideWrap',output:'hideWrap',count:1,category:'aid',name:'Hide cloak',summary:'Turns the wind on Pine Ridge.',time:6,
    ingredients:{hide:2,rope:1},altIngredients:[{hide:2,twine:2}],unique:true,discoverFrom:['hide','rope'],
    notes:['Hair side in','Laced shoulder','Hangs past the knee']},
  {id:'filterWater',output:'cleanWater',count:1,category:'food',name:'Purify water',summary:'Strain through charcoal and cloth, or drop in a tablet.',time:2.5,
    ingredients:{dirtyWater:1,charcoal:1,cloth:1},altIngredients:[{dirtyWater:1,purifyTab:1}],discoverFrom:['dirtyWater','charcoal','purifyTab'],
    notes:['Crushed charcoal','Two folds of cloth','Pour it slowly']},
  {id:'boilWater',output:'cleanWater',count:1,category:'food',name:'Boil water',summary:'A rolling boil over a fire or stove.',time:4,
    ingredients:{dirtyWater:1},needsTool:'cookpot',needsFire:true,discoverFrom:['dirtyWater','cookpot'],
    notes:['Rolling boil','Lid keeps ash out','Let it settle']},
  {id:'meltSnow',output:'cleanWater',count:1,category:'food',name:'Melt snow',summary:'Clean snow from the ridge, a potful at a time.',time:5,
    ingredients:{},needsTool:'cookpot',needsFire:true,needsSnow:true,discoverFrom:['cookpot'],
    notes:['Only white snow','Start with a splash','Packs down to a third']},
  {id:'cookVenison',output:'cookedVenison',count:1,category:'food',name:'Roast venison',summary:'Hot food keeps the cold off for a while.',time:4,
    ingredients:{venison:1},needsFire:true,discoverFrom:['venison'],
    notes:['Over coals, not flame','Turn it once','Rest it off the heat']},
  {id:'cookRabbit',output:'cookedRabbit',count:1,category:'food',name:'Roast rabbit',summary:'Quick to cook and quick to eat.',time:3,
    ingredients:{rabbit:1},needsFire:true,discoverFrom:['rabbit'],
    notes:['Green-wood spit','Legs take longest','Clear juices']},
  {id:'cookFish',output:'cookedFish',count:1,category:'food',name:'Grill fish',summary:'Done when it flakes from the bone.',time:3,
    ingredients:{fish:1},needsFire:true,discoverFrom:['fish'],
    notes:['Skin side down','Flat hot stone','Flakes when done']},
  {id:'stew',output:'stew',count:1,category:'food',name:'Venison stew',summary:'Food, water and warmth from one pot.',time:6,
    ingredients:{venison:1,cleanWater:1,herbs:1},needsTool:'cookpot',needsFire:true,discoverFrom:['cookpot','herbs'],
    notes:['Brown the meat first','Herbs go in last','Low simmer']},
  {id:'saltedFish',output:'saltedFish',count:1,category:'food',name:'Salt fish',summary:'Keeps for a week in any weather.',time:3,
    ingredients:{fish:1,salt:1},discoverFrom:['salt','fish'],
    notes:['Split down the back','Salt every fold','Press it flat']},
  {id:'jerky',output:'jerky',count:1,category:'food',name:'Dry meat',summary:'Hang strips on a rope line in the smoke.',time:6,
    ingredients:{venison:1},altIngredients:[{rabbit:1}],needsTool:'rope',needsFire:true,discoverFrom:['rope'],
    notes:['Cut with the grain','Smoke, not flame','Snaps when ready']},
  {id:'repairKit',output:'parts',count:1,category:'tools',name:'Field repair patch',summary:'Bench-made parts for vehicles and machines.',time:5,
    ingredients:{metal:1,tape:1,wire:1},needsWorkbench:true,discoverFrom:['tape','wire'],
    notes:['File the burrs off','Wire before tape','Fits most hoses']},
  {id:'gunpowder',output:'gunpowder',count:2,category:'arms',name:'Rifle powder',summary:'Propellant and primers for the loading bench.',time:4,
    ingredients:{charcoal:2,salt:1,hardware:2},needsWorkbench:true,discoverFrom:['charcoal','brass','gunParts','gunpowder'],
    notes:['Grind charcoal fine','Keep dry off stove','Store in sealed tin']},
  {id:'load45',output:'ammo45',count:6,category:'arms',name:'Hand-load .45 ACP',summary:'Six rounds for the USP .45.',time:3.5,
    ingredients:{brass:3,gunpowder:1,metal:1},needsWorkbench:true,discoverFrom:['brass','gunpowder','ammo45'],
    notes:['Seat primer flush','Measure charge twice','Crimp heavy slug']},
  {id:'load9',output:'ammo9',count:8,category:'arms',name:'Hand-load 9×19mm',summary:'Eight rounds for the MP5A3.',time:3.5,
    ingredients:{brass:4,gunpowder:2,metal:1},needsWorkbench:true,discoverFrom:['brass','gunpowder','ammo9'],
    notes:['Resize tapered case','Light fast powder','Check overall length']},
  {id:'load12g',output:'ammo12g',count:4,category:'arms',name:'Hand-load 12 Gauge',summary:'Four shells for the M590 Mag-Fed.',time:4,
    ingredients:{brass:2,gunpowder:1,hardware:2},needsWorkbench:true,discoverFrom:['brass','gunpowder','ammo12g'],
    notes:['Wad over powder','Nine pellets buckshot','Roll crimp the mouth']},
  {id:'load762',output:'ammo762',count:6,category:'arms',name:'Hand-load 7.62×39mm',summary:'Six rounds for the AK-47.',time:4,
    ingredients:{brass:4,gunpowder:2,metal:1},needsWorkbench:true,discoverFrom:['brass','gunpowder','ammo762'],
    notes:['Full-length resize','Heavy tapered case','Crimp for semi-auto']},
  {id:'load556',output:'ammo556',count:6,category:'arms',name:'Hand-load 5.56×45mm',summary:'Six rounds for the M4A1.',time:4,
    ingredients:{brass:4,gunpowder:2,metal:1},needsWorkbench:true,discoverFrom:['brass','gunpowder','ammo556'],
    notes:['Trim neck to spec','Fine ball powder','Check headspace']},
  {id:'load308',output:'ammo308',count:4,category:'arms',name:'Hand-load .308 Win',summary:'Four rounds for the M700 Scout.',time:4.5,
    ingredients:{brass:4,gunpowder:2,metal:1},needsWorkbench:true,discoverFrom:['brass','gunpowder','ammo308'],
    notes:['Weigh every charge','Seat bullet concentric','Zero at 100 paces']},
  {id:'craftUsp',output:'usp',gun:true,count:1,category:'arms',name:'Restore USP .45',summary:'A sidearm from a box of worn parts. Comes off the bench empty.',time:8,
    ingredients:{gunParts:2,metal:2,hardware:4,parts:1},needsWorkbench:true,unique:true,discoverFrom:['gunParts'],
    notes:['Lap slide rails','Fit recoil spring','Loads .45 ACP only']},
  {id:'craftShotgun',output:'shotgun',gun:true,count:1,category:'arms',name:'Restore M590 Mag-Fed',summary:'New timber on an old receiver. Comes off the bench empty.',time:9,
    ingredients:{gunParts:3,wood:2,metal:2,hardware:6,parts:1},needsWorkbench:true,unique:true,discoverFrom:['gunParts'],
    notes:['Polish action bars','Bed timber stock','Loads 12 Gauge only']},
  {id:'craftScout',output:'scout',gun:true,count:1,category:'arms',name:'Restore M700 Scout',summary:'One careful shot at a time. Comes off the bench empty.',time:10,
    ingredients:{gunParts:4,wood:2,metal:3,hardware:6,parts:2},needsWorkbench:true,unique:true,discoverFrom:['gunParts'],
    notes:['Lap bolt lugs','Free-float barrel','Loads .308 Win only']},
  {id:'craftMp5',output:'mp5',gun:true,count:1,category:'arms',name:'Restore MP5A3',summary:'Fussy to fit, steady to fire. Comes off the bench empty.',time:10,
    ingredients:{gunParts:4,metal:3,hardware:8,parts:2,wire:1},needsWorkbench:true,unique:true,discoverFrom:['gunParts'],
    notes:['Check roller lock','Fit tension spring','Loads 9×19mm only']},
  {id:'craftAk',output:'ak',gun:true,count:1,category:'arms',name:'Restore AK-47',summary:'Loose tolerances and a lot of rivets. Comes off the bench empty.',time:11,
    ingredients:{gunParts:5,wood:2,metal:4,hardware:8,parts:2},needsWorkbench:true,unique:true,discoverFrom:['gunParts'],
    notes:['Rivet trunnion pins','Clear gas tube','Loads 7.62×39mm only']},
  {id:'craftCarbine',output:'carbine',gun:true,count:1,category:'arms',name:'Restore M4A1',summary:'The most parts of any of them. Comes off the bench empty.',time:12,
    ingredients:{gunParts:6,metal:4,hardware:10,parts:3,wire:2},needsWorkbench:true,unique:true,discoverFrom:['gunParts'],
    notes:['Torque barrel nut','Align gas block','Loads 5.56×45mm only']}
]
export const recipeById=new Map(recipes.map(r=>[r.id,r]))
export const starterRecipes=recipes.filter(r=>r.starter).map(r=>r.id)
export const snowNeeded=.25

const knows=(known,id)=>recipeById.get(id).starter||(known instanceof Set?known.has(id):!!known?.includes(id))
// Handling a material for the first time is what teaches its recipes.
// Reads `known` only. The survival state adds what comes back.
export function discoverRecipesFor(itemId,known=starterRecipes){
  return recipes.filter(r=>r.discoverFrom.includes(itemId)&&!knows(known,r.id)).map(r=>r.id)
}

// The best tool comes first. The two older axes keep the order in which the
// inventory looks for them. A chainsaw fells trees but does not split logs.
const tools=new Map()
for(const [id,{tool}] of Object.entries(survivalGoods))if(tool)tools.set(tool,[...tools.get(tool)??[],id])
tools.get('axe').push('axe','hatchet')
const toolKinds=tool=>tools.get(tool)??[tool]
export const carriedTool=(bag,tool)=>toolKinds(tool).find(id=>bag.count(id)>0)??null

const lists=r=>[r.ingredients,...r.altIngredients??[]]
// A catalog lookup lists every use. The gear menu supplies the survivor's
// discoveries to show only recipes they can already turn to.
export function recipesUsing(itemId,known){
  return recipes.filter(r=>(known===undefined||knows(known,r.id))&&
    (lists(r).some(list=>list[itemId])||!!r.needsTool&&toolKinds(r.needsTool).includes(itemId)))
}
export function recipeYield(s,recipeId){
  const r=recipeById.get(recipeId)
  if(!r)return 0
  return r.id==='wood'&&survivalGoods[carriedTool(s.bag,'axe')]?.planksPerLog||r.count
}

// Match the store's back-to-front removal, including any overflow cells.
// One emptied pocket always holds a whole batch, so it is enough to find one.
function freesPocket(bag,id,n){
  for(let i=bag.cells.length-1;i>=0&&n>0;i--){
    const c=bag.cells[i]
    if(c?.id!==id)continue
    n-=c.count
    if(i<bag.size)return n>=0
  }
  return false
}
const onHand=(s,id)=>s.bag.count(id)+(id==='log'?s.logs||0:0)
// What to take, and whether the result fits afterwards. Logs come off the
// shoulder first unless unpacking one is what makes the room.
function plan(s,r,list){
  // A finished firearm goes to its slot, so the bag has no say in it.
  const room=!!r.gun||s.bag.room(r.output)>=recipeYield(s,r.id)
  const shoulder=room?Math.min(s.logs||0,list.log??0):0
  const take=Object.entries(list).map(([id,n])=>[id,id==='log'?n-shoulder:n])
  return {list,shoulder,take,fits:room||take.some(([id,n])=>freesPocket(s.bag,id,n))}
}
// Prefer the printed ingredients, but not when only a substitute would fit.
function choose(s,r){
  const plans=lists(r).filter(list=>Object.entries(list).every(([id,n])=>onHand(s,id)>=n)).map(list=>plan(s,r,list))
  return plans.find(p=>p.fits)??plans[0]??null
}
// The ingredient list the sheet should tick off right now.
export function recipeIngredients(s,recipeId){
  const r=recipeById.get(recipeId)
  return r?choose(s,r)?.list??r.ingredients:null
}
// `context` describes where the player stands: nearFire, nearWorkbench and
// snowCover. An unknown recipe has no status.
export function recipeStatus(s,recipeId,context={}){
  const r=recipeById.get(recipeId)
  if(!r)return null
  // Splitting a log is the one job that starts with it on the shoulder.
  if(s.logs&&!r.ingredients.log)return 'loaded'
  if(r.gun){
    if(s.slots?.includes(r.output))return 'owned'
  }else if(r.unique){
    const axe=r.output==='axe'
    if(axe?s.axe:s.weapon===r.output||s.survival?.wornOuter===r.output)return 'equipped'
    if(axe?carriedTool(s.bag,'axe'):s.bag.count(r.output))return 'owned'
  }
  const chosen=choose(s,r)
  if(!chosen)return 'missing'
  if(r.needsTool&&!carriedTool(s.bag,r.needsTool))return 'tool'
  if(r.needsFire&&!context.nearFire)return 'fire'
  if(r.needsWorkbench&&!context.nearWorkbench)return 'workbench'
  if(r.needsSnow&&!(context.snowCover>snowNeeded))return 'snow'
  return chosen.fits?'ready':'full'
}
// Nothing is reserved while a recipe is in progress. The bag may have changed
// since then, so check again and commit all of it or none of it.
export function craftRecipe(s,recipeId,context={}){
  const status=recipeStatus(s,recipeId,context)
  if(status!=='ready')return {ok:false,status}
  const r=recipeById.get(recipeId),count=recipeYield(s,recipeId),{take,shoulder}=choose(s,r)
  const before=s.bag.save()
  let done=false
  try{
    done=take.every(([id,n])=>!s.bag.remove(id,n))&&(!!r.gun||!s.bag.add(r.output,count))
  }finally{if(!done)s.bag.load(before)}
  if(!done)return {ok:false,status:'full'}
  if(shoulder)s.logs-=shoulder
  if(r.gun){
    // It comes off the bench empty. A gun that had its slot is set down
    // with whatever is still in the magazine.
    const swap=s.receive({id:r.output,count:0})
    if(swap)s.supplies?.drop?.(s,swap)
    const caliber=gunAmmo[r.output]
    if(s.learn)s.learn(caliber)
    else s.survival?.discover?.(caliber)
    return {ok:true,output:r.output,count:1,gun:true}
  }
  return {ok:true,output:r.output,count}
}
