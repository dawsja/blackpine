import {cost,kinds} from './build-grid.js'
import {paperCursor} from './field-paper.js'

// Hit areas use the unfolded map's paper coordinates. Keep the table
// independent of the renderer so a click can resolve between frames.
export const chapters=[
  ['Structure',['foundation','floor','hatch','pillar','stairs','ramp']],
  ['Walls & access',['wall','door','window','half','rail','ladder']],
  ['Roofing',['flat','shed','gable','corner']],
  ['Camp & defense',['crate','bench','fire','barrel','spikes','gate']],
  ['Homestead',['campfire','leanto','bunk','dryingRack','smoker','cistern','garden','workbench','generator','floodlight','alarm']]
]
const chapterOf=kind=>chapters.findIndex(([,list])=>list.includes(kind))
// The chapter order is for browsing only. Saves and network messages
// always use the original indices in kinds.
export const planOrder=chapters.flatMap(([,list])=>list)
export function planAreas(chapter){
  // A long chapter gets a third column. The drawings keep their proportions.
  const list=chapters[chapter][1],across=list.length>6?3:2,h=1080/Math.ceil(list.length/across)
  const w=across===2?703:470,pitch=across===2?727:480,tab=1440/chapters.length
  return [
    ...chapters.map(([name],i)=>({tab:i,name,x:64+tab*i,y:163,w:tab-8,h:116})),
    ...list.map((kind,i)=>({kind,x:60+i%across*pitch,y:300+Math.floor(i/across)*h,w,h:h-10})),
    ...[1,2,3].map((tier,i)=>({tier,x:1590,y:704+87*i,w:627,h:84})),
    {place:true,x:1590,y:1244,w:582,h:115},
    {exit:true,x:1952,y:1394,w:294,h:101}
  ]
}
const layouts=chapters.map((_,i)=>planAreas(i))
const names={wood:['plank','planks'],stick:['stick','sticks'],rock:['rock','rocks'],battery:['battery','batteries'],
  parts:['spare part','spare parts'],rope:['rope','ropes'],tarp:['tarp','tarps']}
export const materialName=(id,n=2)=>names[id]?.[+(n!==1)]??id
export function stock(s,id){return s.bag.count(id)}
export const bill=(s,kind,tier)=>Object.entries(cost(kind,tier)).map(([id,need])=>({id,need,have:stock(s,id)}))

export function planBook(s,b){
  let candidate=null,at=0
  const book=Object.assign(paperCursor(s),{choose,onPoint,press,centre,step})
  Object.defineProperties(book,{
    switching:{get:()=>s.paper.switching},
    page:{get:()=>chapterOf(b.kind)},areas:{get:()=>layouts[book.page]}
  })
  function centre(){
    candidate=null
    const a=book.areas.find(a=>a.kind===b.kind)
    book.x=a.x+a.w*.8;book.y=a.y+a.h*.54
  }
  function choose(){
    if(!book.open)return
    s.paper.close()
    b.active=true;b.offset=0
  }
  function onPoint(area){
    const kind=area?.kind
    // Traversing another diagram on the way to the materials column
    // should not instantly replace the intended piece. Clicks are immediate.
    if(candidate!==kind){candidate=kind;at=s.time+.125}
  }
  function step(){
    if(candidate&&s.time>=at){b.index=kinds.indexOf(candidate);candidate=null}
  }
  function press(k){
    if(k==='KeyV'||k==='Aim'){s.paper.close();return}
    if(k==='Enter'){choose();return}
    if(k==='KeyY'){b.tier=b.tier%3+1;s.emit('card');return}
    if(k==='KeyU'||k==='KeyJ'||k==='KeyX'){
      // The maintenance shortcuts still work while looking at an existing build.
      choose();b.press(k);return
    }
    if(k!=='Fire'||s.mapProgress<.94)return
    const a=book.hover()
    if(!a)return
    if(a.exit)s.paper.close()
    else if(a.tier){b.tier=a.tier;s.emit('card')}
    else if(a.tab!=null){b.index=kinds.indexOf(chapters[a.tab][1][0]);s.emit('card')}
    else{
      if(a.kind)b.index=kinds.indexOf(a.kind)
      choose()
    }
  }
  return book
}
