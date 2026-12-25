// Everything a survivor carries, as a grid of stacks. The grid is the only
// record. Totals such as "how many boards" are read from it and written
// through it, so reloading, crafting and saving cannot disagree with it.
import {survivalGoods} from './survival-catalog.js'

const {min,max}=Math
export const goods={
  med:{name:'Field dressing',stack:3,verb:'Use dressing'},
  food:{name:'Canned rations',stack:3,verb:'Eat'},
  water:{name:'Drinking water',stack:3,verb:'Drink'},
  ammo:{name:'Ammunition',stack:60},
  wood:{name:'Timber planks',stack:4},
  metal:{name:'Scrap steel',stack:4},
  hardware:{name:'Nails & hinges',stack:20},
  hatchet:{name:'Felling hatchet',stack:1},
  stick:{name:'Stick',stack:8},
  rock:{name:'Rock',stack:6},
  axe:{name:'Stone axe',stack:1},
  venison:{name:'Venison',stack:3,verb:'Eat',nutrition:45},
  rabbit:{name:'Rabbit meat',stack:3,verb:'Eat',nutrition:35},
  // Keep the old wood ID for finished boards in saves and building receipts.
  log:{name:'Pine log',stack:1},
  // Part of the literal, so `kinds` below lists every one of them. A sort
  // only keeps what `kinds` knows about.
  ...survivalGoods
}
// Anything that fells a tree. A saw cannot split a log for boards, so the
// two searches are separate.
export const isAxe=id=>id==='axe'||id==='hatchet'||id==='modernAxe'||id==='chainsaw'
const splitters=['modernAxe','hatchet','axe'],choppers=['modernAxe','chainsaw','hatchet','axe']
export const carriedAxe=bag=>splitters.find(id=>bag.count(id)>0)??null
export const carriedChopper=bag=>choppers.find(id=>bag.count(id)>0)??null
export const axeRecipe={stick:2,rock:1}
export function axeProgress(bag){
  return Math.min(axeRecipe.stick,bag.count('stick'))+'/'+axeRecipe.stick+' sticks  ·  '+
    Math.min(axeRecipe.rock,bag.count('rock'))+'/'+axeRecipe.rock+' rock'
}
// Match remove()'s back-to-front order, including any overflow cells.
// A full pack can take the output if an ingredient frees a real pocket.
function freesPocket(bag,id,n){
  for(let i=bag.cells.length-1;i>=0&&n>0;i--){
    const c=bag.cells[i]
    if(c?.id!==id)continue
    n-=c.count
    if(i<bag.size)return n>=0
  }
  return false
}
export function axeStatus(bag){
  if(carriedAxe(bag))return 'owned'
  if(bag.count('stick')<axeRecipe.stick||bag.count('rock')<axeRecipe.rock)return 'missing'
  return bag.room('axe')||freesPocket(bag,'stick',axeRecipe.stick)||freesPocket(bag,'rock',axeRecipe.rock)?'ready':'full'
}
export function craftAxe(bag){
  if(axeStatus(bag)!=='ready')return false
  return exchange(bag,axeRecipe,'axe',1)
}
export const planksPerLog=2
export const planksForAxe=id=>goods[id]?.planksPerLog??planksPerLog
export const logCount=s=>s.logs+s.bag.count('log')
export function plankStatus(s){
  if(!logCount(s))return 'missing'
  const axe=carriedAxe(s.bag)
  if(!axe)return 'tool'
  return s.bag.room('wood')>=planksForAxe(axe)||freesPocket(s.bag,'log',1)?'ready':'full'
}
export function splitLog(s){
  if(plankStatus(s)!=='ready')return false
  // Use the shoulder first unless unpacking a log is what makes room.
  const planks=planksForAxe(carriedAxe(s.bag)),shoulder=s.logs>0&&s.bag.room('wood')>=planks
  if(!exchange(s.bag,shoulder?{}:{log:1},'wood',planks))return false
  if(shoulder)s.logs--
  return true
}
function exchange(bag,ingredients,id,count){
  const attempt=createStore(bag.size)
  attempt.load(bag.save())
  for(const [input,n] of Object.entries(ingredients))if(attempt.remove(input,n))return false
  if(attempt.add(id,count))return false
  bag.load(attempt.save())
  return true
}
export const kinds=Object.keys(goods)
// Pockets are always there. A backpack adds rows below them.
export const columns=5,pockets=10
export const backpacks={
  daypack:{name:'Daypack',cells:10},
  assault:{name:'Assault pack',cells:15},
  ruck:{name:'Expedition ruck',cells:25}
}
export const cargoSize={jeep:10,wagon:15,pickup:25,trailer:20}

// Fuel travels in the cell that holds it, as `litres`. A can without the
// field is full, which is how one is found, and a bottle without it is empty.
// Only a part-used can or a filled bottle therefore needs the extra field.
export const fuelHeld={jerrycan:goods.jerrycan.container.capacity,bottle:1}
const tidy=n=>Math.round(n*1000)/1000
export const litresIn=c=>c&&fuelHeld[c.id]?c.litres??(c.id==='jerrycan'?fuelHeld.jerrycan*c.count:0):0
function setLitres(c,n){
  const most=fuelHeld[c.id]*c.count
  n=tidy(min(most,max(0,Number(n)||0)))
  if(n===(c.id==='jerrycan'?most:0))delete c.litres
  else c.litres=n
}
// Take `n` of a stack away. Empty bottles go first and full ones stay.
function lift(c,n){
  const left=fuelHeld[c.id]?min(litresIn(c),fuelHeld[c.id]*(c.count-n)):0,fuel=litresIn(c)-left
  c.count-=n
  if(fuelHeld[c.id]&&c.count)setLitres(c,left)
  return fuel
}
const copy=c=>c.litres===undefined?{id:c.id,count:c.count}:{id:c.id,count:c.count,litres:c.litres}
function valid(c){
  if(!c||!goods[c.id]||!(c.count>0))return null
  const cell={id:c.id,count:Math.floor(c.count)}
  if(fuelHeld[c.id]&&c.litres!==undefined)setLitres(cell,c.litres)
  return cell
}
export const fuelCarried=bag=>tidy(bag.cells.reduce((n,c)=>n+litresIn(c),0))
export const fuelRoom=bag=>tidy(bag.cells.reduce((n,c)=>n+(c&&fuelHeld[c.id]?fuelHeld[c.id]*c.count-litresIn(c):0),0))
// Bottles and the emptiest cans are poured out first, so what is left is in
// as few containers as possible. Both return the litres that moved.
const vessels=(bag,d)=>bag.cells.filter(c=>c&&fuelHeld[c.id])
  .sort((a,b)=>(fuelHeld[a.id]-fuelHeld[b.id]||litresIn(a)-litresIn(b))*d)
export function drawFuel(bag,litres=Infinity){
  let moved=0
  for(const c of vessels(bag,1)){
    const n=min(litresIn(c),litres-moved)
    if(n>0){setLitres(c,litresIn(c)-n);moved+=n}
  }
  return tidy(moved)
}
export function pourFuel(bag,litres){
  let moved=0
  for(const c of vessels(bag,-1)){
    const n=min(fuelHeld[c.id]*c.count-litresIn(c),litres-moved)
    if(n>0){setLitres(c,litresIn(c)+n);moved+=n}
  }
  return tidy(moved)
}

export function createStore(size,{grow=false,fixed=false}={}){
  let cells=Array(size).fill(null)
  const store={
    get cells(){return cells},
    get size(){return size},
    count(id){let n=0;for(const c of cells)if(c?.id===id)n+=c.count;return n},
    room(id){
      if(grow)return Infinity
      let n=0
      for(let i=0;i<size;i++){const c=cells[i];n+=!c?goods[id].stack:c.id===id?max(0,goods[id].stack-c.count):0}
      return n
    },
    // Fill started stacks first, then empty places. Returns what did not fit.
    // `litres` is the fuel inside what is being added.
    add(id,n,litres){
      const {stack}=goods[id],holds=fuelHeld[id]
      const fill=(c,k,before)=>{
        if(!holds||litres===undefined)return
        const part=min(litres,holds*k)
        setLitres(c,before+part);litres-=part
      }
      for(const c of cells){
        if(n<=0)return 0
        if(c?.id===id&&c.count<stack){
          const k=min(n,stack-c.count),before=litresIn(c)
          c.count+=k;n-=k;fill(c,k,before)
        }
      }
      for(let i=0;n>0;i++){
        if(i>=size){
          if(!grow)break
          size+=columns
        }
        while(cells.length<size)cells.push(null)
        if(!cells[i]){const k=min(n,stack);cells[i]={id,count:k};n-=k;fill(cells[i],k,0)}
      }
      return n
    },
    remove(id,n){
      // From the end, so the stacks a player arranged first last longest.
      for(let i=cells.length-1;i>=0&&n>0;i--){
        const c=cells[i]
        if(c?.id!==id)continue
        const k=min(n,c.count)
        lift(c,k);n-=k
        if(!c.count)cells[i]=null
      }
      trim()
      return n
    },
    // Internal bookkeeping must never lose items. Anything over the limit
    // is kept as an extra place that disappears once it has been emptied.
    set(id,n){
      n=max(0,Math.floor(n)||0)
      const now=store.count(id)
      if(n<now)store.remove(id,now-n)
      else if(n>now){
        let left=store.add(id,n-now)
        while(left>0&&!fixed){const k=min(left,goods[id].stack);cells.push({id,count:k});left-=k}
      }
    },
    resize(n){size=n;while(cells.length<n)cells.push(null);trim()},
    // Merge every kind into full stacks, kinds together, largest stack first.
    sort(){
      const totals=kinds.map(id=>[id,store.count(id)])
      const fuel=drawFuel(store)
      cells=Array(size).fill(null)
      for(const [id,n] of totals)store.set(id,n)
      drawFuel(store);pourFuel(store,fuel)
    },
    load(list){
      cells=(Array.isArray(list)?list:[]).map(valid)
      if(fixed){
        cells.length=min(size,cells.length)
        for(const c of cells)if(c)lift(c,max(0,c.count-goods[c.id].stack))
      }
      while(cells.length<size)cells.push(null)
      trim()
    },
    save:()=>cells.map(c=>c&&copy(c))
  }
  function trim(){while(cells.length>size&&!cells.at(-1))cells.pop()}
  store.trim=trim
  // Looks and compares like a plain record of counts.
  const counts={}
  // Preserve the legacy enumerable pack record. The save and network formats
  // use the full grid and new materials are available as live totals too.
  for(const id of kinds)if(id!=='ammo')
    Object.defineProperty(counts,id,{enumerable:['med','food','water','wood'].includes(id),
      get:()=>store.count(id),set:n=>store.set(id,n)})
  store.counts=counts
  return store
}

// A base keeps growing. A vehicle has a fixed number of cargo cells.
export function createStash(saved,capacity){
  const store=createStore(capacity??columns*4,{grow:capacity==null,fixed:capacity!=null}),stash={}
  Object.defineProperties(stash,{
    store:{value:store},
    pack:{enumerable:true,get:()=>store.counts},
    reserve:{enumerable:true,get:()=>store.count('ammo'),set:n=>store.set('ammo',n)},
    slots:{enumerable:true,writable:true,value:[0,1,2].map(i=>saved?.slots?.[i]??null)},
    cells:{enumerable:true,get:()=>store.save()}
  })
  if(Array.isArray(saved?.cells)){
    if(capacity==null)store.resize(max(columns*4,Math.ceil(saved.cells.length/columns)*columns))
    store.load(saved.cells)
  }else if(saved){
    for(const [id,n] of Object.entries(saved.pack??{}))if(goods[id])store.set(id,n)
    store.set('ammo',saved.reserve)
  }
  return stash
}

// Move `amount` from one place to another. Same kinds merge, a whole stack
// trades places with a different one, and a part needs an empty place.
export function shift(from,i,to,j,amount=Infinity){
  const a=from.cells[i],b=to.cells[j]
  if(!a||from===to&&i===j||j>=to.cells.length)return false
  const n=min(a.count,max(1,amount)),{stack}=goods[a.id]
  if(b&&b.id===a.id){
    const k=min(n,stack-b.count)
    if(k<=0)return false
    const held=litresIn(b),fuel=lift(a,k)
    b.count+=k
    if(fuelHeld[b.id])setLitres(b,held+fuel)
  }else if(!b){
    if(n===a.count){to.cells[j]=a;from.cells[i]=null}
    else{
      const fuel=lift(a,n),part=to.cells[j]={id:a.id,count:n}
      if(fuelHeld[a.id])setLitres(part,fuel)
    }
  }else{
    if(n<a.count)return false
    to.cells[j]=a;from.cells[i]=b
  }
  if(a.count<=0)from.cells[i]=null
  from.trim();to.trim()
  return true
}
// Send a stack across without choosing a place for it.
export function send(from,i,to,amount=Infinity){
  const a=from.cells[i]
  if(!a)return 0
  // A can is only lifted once there is room, so its fuel is never split.
  const n=min(a.count,amount,fuelHeld[a.id]?to.room(a.id):Infinity)
  const moved=n>0?n-to.add(a.id,n,lift(a,n)):0
  a.count+=max(0,n)-moved
  if(!a.count)from.cells[i]=null
  from.trim()
  return moved
}
