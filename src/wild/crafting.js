import {axeProgress,axeStatus,carriedAxe,craftAxe,goods,logCount,plankStatus,planksForAxe,splitLog} from './inventory.js'
import {carriedTool,craftRecipe,gunAmmo,recipeById,recipeCategories,recipeIngredients,recipeStatus,recipes,starterRecipes} from './survival-catalog.js'
import {paperCursor} from './field-paper.js'
import {key} from './bindings.js'

export const craftButton={craft:true,x:1456,y:1168,w:700,h:142}
export const closeButton={exit:true,x:1830,y:1374,w:394,h:106}
export const backButton={back:true,x:68,y:1374,w:358,h:106}
// The two halves of the space under the grid. Back is only on a recipe.
export const prevButton={turn:-1,x:68,y:1374,w:172,h:106}
export const nextButton={turn:1,x:254,y:1374,w:172,h:106}
// Between the double rule under the title and the first row of drawings.
// Six tabs share the width of the grid, from x=88 to just short of 1312.
export const categoryTabs=recipeCategories.map(({id,name},i)=>({category:id,name,x:88+i*204,y:218,w:198,h:42}))
const places=Array.from({length:4},(_,i)=>({x:88+i%2*620,y:263+Math.floor(i/2)*536,w:602,h:517}))
const slotsFor=ids=>places.map((place,i)=>({recipe:ids[i],...place}))
// The first sheet of a new survivor. The page itself keeps live `slots`.
export const recipeSlots=slotsFor(starterRecipes)
const detailAreas=[craftButton,closeButton,backButton]
export const craftTime=2

// Discovered recipes of one tab, or of every tab in the order they are shown.
export function discoveredRecipes(s,category){
  const known=s.survival?.discovered??starterRecipes,has=known instanceof Set?id=>known.has(id):id=>known.includes(id)
  const tabs=category?[category]:recipeCategories.map(c=>c.id)
  return tabs.flatMap(tab=>recipes.filter(r=>r.category===tab&&(r.starter||has(r.id))).map(r=>r.id))
}
const nowhere={nearFire:false,nearWorkbench:false,snowCover:0}
const context=s=>s.craftContext?.()??nowhere
// What the sheet ticks off: materials first, then the tool that is kept.
export function recipeNeeds(s,id){
  const r=recipeById.get(id)
  if(!r)return []
  const rows=Object.entries(recipeIngredients(s,id)).map(([item,need])=>
    ({id:item,name:goods[item].name,need,have:item==='log'?logCount(s):s.bag.count(item)}))
  if(r.needsTool){
    const tool=carriedTool(s.bag,r.needsTool)
    rows.push({id:tool??r.needsTool,name:r.needsTool==='axe'?'Axe':goods[r.needsTool].name,need:1,have:tool?1:0,tool:true})
  }
  return rows
}
// Cooking is heard while it is on the fire, everything else once it is done.
const cooking={cookVenison:'meatSizzle',cookRabbit:'meatSizzle',cookFish:'meatSizzle',jerky:'meatSizzle',
  boilWater:'potBoil',meltSnow:'potBoil',stew:'potBoil'}
const finishing={bandage:'clothRip',poultice:'clothRip',torch:'clothRip',hideWrap:'clothRip',filterWater:'waterPour'}
// Bench work rings of steel. A restored firearm ends with its action closing.
const finish=r=>finishing[r.id]??(r.gun?'chamber':r.category==='arms'?'wrenchRepair':'build')
const gunName=r=>r.name.replace(/^Restore /,'')
const hints={ready:'Press Enter to craft.',missing:'Missing materials.',full:'Free a slot in your pack.',
  owned:'You already carry one.',equipped:'Already in use.',loaded:'Put down your logs first.',
  fire:'Stand beside a fire or stove.',workbench:'Stand at a workbench.',snow:'Needs clean snow underfoot.'}

export function craftingPage(s){
  let known=0
  const page=Object.assign(paperCursor(s),{
    areas:[],slots:recipeSlots,tabs:categoryTabs,category:'tools',leaf:0,leaves:1,
    recipe:null,choice:'axe',progress:null,made:0,
    // Lay out one leaf of the open tab.
    lay(category=page.category,leaf=page.leaf){
      const ids=discoveredRecipes(s,category)
      known=discoveredRecipes(s).length
      page.category=category
      page.leaves=Math.max(1,Math.ceil(ids.length/places.length))
      page.leaf=Math.max(0,Math.min(page.leaves-1,leaf))
      page.slots=slotsFor(ids.slice(page.leaf*places.length,(page.leaf+1)*places.length))
      page.areas=[...page.slots,...categoryTabs,...page.leaves>1?[prevButton,nextButton]:[],craftButton,closeButton]
    },
    centre(id=logCount(s)&&carriedAxe(s.bag)?'wood':'axe'){
      const {category}=recipeById.get(id)
      page.recipe=null;page.made=0
      page.lay(category,Math.floor(Math.max(0,discoveredRecipes(s,category).indexOf(id))/places.length))
      const slot=page.slots.find(a=>a.recipe===id)??page.slots[0]
      page.point(slot.x+slot.w*.87,slot.y+slot.h*.62)
    },
    onPoint(area){
      if(area?.recipe)page.choice=area.recipe
    },
    // Runs on into the next tab, so the wheel reaches every known recipe.
    cycle(d){
      if(page.recipe)return
      const ids=discoveredRecipes(s),at=ids.indexOf(page.choice)
      page.centre(ids[at<0?0:(at+d+ids.length)%ids.length])
      s.emit('card')
    },
    browse(category){
      page.lay(category,0)
      if(page.slots[0].recipe)page.choice=page.slots[0].recipe
      s.emit('card')
    },
    turn(d){
      if(page.recipe||page.leaves<2)return
      page.lay(page.category,(page.leaf+d+page.leaves)%page.leaves)
      page.choice=page.slots[0].recipe
      s.emit('card')
    },
    select(id){
      if(!page.open||page.progress!==null||!discoveredRecipes(s).includes(id))return
      page.recipe=page.choice=id;page.category=recipeById.get(id).category
      page.areas=detailAreas;page.made=0;s.emit('card')
    },
    status(id=page.recipe??page.choice){
      if(id==='wood')return plankStatus(s)
      if(id!=='axe')return recipeStatus(s,id,context(s))
      if(s.logs)return 'loaded'
      // A saw in the hands does not split logs, so an axe is still worth making.
      if(s.axe&&s.axe!=='chainsaw')return 'equipped'
      return axeStatus(s.bag)
    },
    needs:(id=page.recipe??page.choice)=>recipeNeeds(s,id),
    cancel(){page.progress=null},
    words(){
      const {id,name,summary}=page.definition
      if(!page.recipe){
        const tab=recipeCategories.find(c=>c.id===page.category).name
        if(!page.slots[0].recipe)return 'Crafting. '+tab+'. Nothing here yet. Pick up new materials to learn their recipes.'
        return 'Crafting. '+(id==='wood'||id==='axe'?goods[id].name:tab+'. '+name)+
          '. Scroll to browse. Press Enter for the recipe, '+key('axe')+' to close.'
      }
      if(id==='wood'){
        const hint=page.progress!==null?'Splitting. Press '+key('axe')+' to cancel.':
          {ready:'Press Enter to split one log.',missing:'Take a pine log.',tool:'Carry an axe.',full:'Free a slot in your pack.'}[page.status()]
        return 'Timber planks. One log makes '+planksForAxe(carriedAxe(s.bag))+' planks. Logs on hand '+logCount(s)+'. Planks in pack '+s.pack.wood+'. '+hint
      }
      if(id==='axe'){
        const hint=page.progress!==null?'Crafting. Press '+key('axe')+' to cancel.':
          {ready:'Press Enter to craft and equip.',full:'Free a slot in your pack.',
            missing:'Missing materials.',owned:'Press Enter to equip.',equipped:'Axe equipped.',
            loaded:'Put down your logs first.'}[page.status()]
        return 'Stone axe. '+axeProgress(s.bag)+'. '+hint
      }
      const status=page.status(),{needsTool}=page.definition
      const hint=page.progress!==null?'Working. Press '+key('axe')+' to cancel.':
        status==='tool'?'Needs '+goods[needsTool].name.toLowerCase()+'.':hints[status]
      const caliber=page.definition.gun?' Loads '+goods[gunAmmo[page.definition.output]].name+' only.':''
      return name+'. '+summary+caliber+' '+page.needs().map(n=>n.name+' '+n.have+'/'+n.need).join('  ·  ')+'. '+hint
    },
    press(k){
      if(!page.open)return
      const area=page.hover()
      if(k==='Aim'||k==='Fire'&&area?.back&&s.mapProgress>=.96){
        if(page.recipe&&(page.progress===null||k==='Fire')){page.cancel();page.centre(page.recipe);s.emit('card')}
        else s.paper.close()
        return
      }
      if(s.mapProgress<.96)return
      if(k==='Fire'&&area?.exit){s.paper.close();return}
      if(!page.recipe){
        if(k==='Fire'&&area?.category)page.browse(area.category)
        else if(k==='Fire'&&area?.turn)page.turn(area.turn)
        else if(k==='Enter'||k==='Fire'&&area?.craft){
          // An empty tab has nothing chosen, whatever was chosen before it.
          if(page.slots.some(a=>a.recipe===page.choice))page.select(page.choice)
        }else if(k==='Fire'&&area?.recipe)page.select(area.recipe)
        return
      }
      if(k!=='Enter'&&!(k==='Fire'&&area?.craft))return
      if(page.progress!==null)return
      const status=page.status()
      if(page.recipe==='axe'&&status==='owned'){
        const id=carriedAxe(s.bag)
        s.paper.close();s.drawAxe(id)
        return
      }
      if(status!=='ready')return
      page.progress=0
      s.emit('card')
      if(cooking[page.recipe])s.emit(cooking[page.recipe])
    },
    step(dt){
      if(s.swimBlend>.08||s.logs&&page.recipe&&page.recipe!=='wood'&&page.progress!==null){s.paper.close();return}
      // A squadmate can hand something over while the index is open.
      if(!page.recipe&&discoveredRecipes(s).length!==known)page.lay()
      if(page.progress===null)return
      page.progress+=dt/page.duration
      if(page.progress<1-1e-9)return
      // No reservations. A squad update can change the bag while the
      // sheet is open, so commit against the live grid only at completion.
      const id=page.recipe
      if(id==='axe'){
        if(!craftAxe(s.bag)){page.cancel();return}
        s.paper.close()
        s.emit('build')
        s.drawAxe('axe',true)
        return
      }
      page.cancel()
      if(id==='wood'){
        const planks=planksForAxe(carriedAxe(s.bag))
        if(splitLog(s)){
          page.made+=planks
          s.emit('build')
          s.tell('Crafted  ·  Timber planks × '+planks)
        }
        return
      }
      const made=craftRecipe(s,id,context(s))
      if(!made.ok)return
      page.made+=made.count
      const r=recipeById.get(id)
      if(!cooking[id])s.emit(finish(r))
      if(made.gun){
        s.tell('Restored '+gunName(r)+'   ·   Load '+goods[gunAmmo[made.output]].name,3.4)
        return
      }
      // What was made can teach the next thing, as a bow does its arrows.
      // Survival announces it in its own way where it can.
      const learned=s.learn?(s.learn(made.output),[]):s.survival?.discover?.(made.output)??[]
      s.tell('Crafted  ·  '+goods[made.output].name+(made.count>1?' × '+made.count:'')+
        (learned.length?'   ·   New recipe  ·  '+learned.map(n=>recipeById.get(n).name).join(', '):''),learned.length?3.4:2.3)
    }
  })
  Object.defineProperties(page,{
    definition:{get:()=>recipeById.get(page.recipe??page.choice)},
    duration:{get:()=>starterRecipes.includes(page.definition.id)?craftTime:page.definition.time}
  })
  page.lay()
  return page
}
