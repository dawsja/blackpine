import {bindings,key} from './bindings.js'
import {paperCursor} from './field-paper.js'
import {cabins,noise,rng} from './land.js'
import {canvas} from './mesh.js'
import {finishPaper,line,stamp} from './paper-print.js'
import {ruralRoads} from './road-network.js'
import {recipeById} from './survival-catalog.js'
import {roads} from './urban-roads.js'

// Issued before the jump. This sheet never occupies a container or unlocks a clue.
function dropLines(){
  const use=key('use'),craft=key('axe'),mark=key('fire')
  return [
    'No free firearms in landing caches or cabins. Gather sticks, stones, rope or fiber, and feathers.',
    '['+craft+'] Make a stone axe, a hunting bow and arrows. Twist fiber into twine if you’re short of rope.',
    '['+use+'] Search drawers, lockers, trunks and toolboxes. ['+key('notes')+'] Review field notes and clues.',
    '['+key('pack')+'] Right-click binoculars to peer. ['+key('toss')+'] Toggle FLIR thermal view. ['+(mark==='Left mouse'?'LMB':mark)+'] Mark landmarks on your map ['+key('map')+'].',
    '['+key('sprint')+'+'+use+'] Refuel or repair vehicles, or siphon fuel from wrecks. ['+use+'] Hitch at the trailer tongue.',
    '['+key('build')+'] Build a workbench. Strip spare guns for parts and break down wrong-caliber ammo. ['+craft+'] Arms & Ammo — hand-load the right caliber or restore a gun.',
    'Keep fires and torches low after dark. Tune your field radio for storm and migration warnings.'
  ]
}
export const DROP_BRIEFING={
  id:'dropBriefing',style:'memo',title:'VALLEY DROP — FIRST DAY CHECKLIST',author:'Ops Dispatch',date:'Drop 07',
  mapMarks:[],unlocksRecipes:[],lines:dropLines()
}
bindings.onChange(()=>{DROP_BRIEFING.lines=dropLines()})

// Both the ink and paperCursor use these unfolded coordinates. Leave the
// outer edge of the navigation row clear for the player's right thumb.
export const markButton={mark:true,x:1596,y:604,w:644,h:124}
export const prevButton={prev:true,x:1596,y:1176,w:286,h:119}
export const nextButton={next:true,x:1910,y:1176,w:286,h:119}
export const closeButton={exit:true,x:1596,y:1336,w:644,h:116}

// The survey grid starts at (-400, -400). North is decreasing world Z.
function grid({x,z}){
  const column=Math.floor((x+400)/100),row=Math.floor((z+400)/100)
  return column>=0&&column<10&&row>=0&&row<8?'ABCDEFGHIJ'[column]+(row+1):Math.round(x)+' / '+Math.round(z)
}
const recipeName=id=>recipeById.get(id)?.name??id.replace(/[-_]/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase())
function pencilState(page){
  if(!page.activeNote?.mapMarks?.length)return 'none'
  if(page.marked)return 'marked'
  return page.mapFull?'full':'ready'
}

export function notePage(s){
  // Survival assigns its own numeric pin IDs. Compare saved places by
  // position and kind, including when a player has erased one since reading.
  const known=mark=>s.survival?.mark
    ?s.survival.mapMarks.some(m=>m.x===mark.x&&m.z===mark.z&&m.kind===(mark.kind??'note'))
    :s.mapMarks?.some(m=>m.id===mark.id)
  const canRead=()=>s.phase==='ground'&&!s.down&&!s.vehicle&&!s.ladder&&!s.swimming&&(s.swimBlend??0)<=.08
  let queued=false,fullAt=-1
  const page=Object.assign(paperCursor(s),{
    areas:[markButton,prevButton,nextButton,closeButton],activeNote:null,collection:[],
    centre(){
      queued=false
      page.activeNote??=page.collection.at(-1)??null
      page.point(1565,666)
    },
    openNote(note){
      if(!note||!canRead())return false
      const found=page.collection.find(n=>n.id===note.id)
      if(!found){
        s.survival?.readNote?.(note.id)
        for(const id of new Set(note.unlocksRecipes)){
          if(s.survival?.discovered?.has(id)||page.collection.some(n=>n.unlocksRecipes?.includes(id)))continue
          s.unlockRecipe?.(id)
          s.survival?.discovered?.add(id)
        }
        page.collection.push(note)
      }
      const previous=page.activeNote
      page.activeNote=found??note
      if(!page.open){
        // Toggling the pending sheet a second time would cancel the switch.
        if(!queued||!s.paper.switching)s.paper.toggle(page)
        queued=s.paper.switching
      }else if(previous!==page.activeNote){page.centre();s.emit('card')}
      return true
    },
    cycle(d){
      const n=page.collection.length
      if(!page.open||n<2||!d)return
      page.activeNote=page.collection[(page.collection.indexOf(page.activeNote)+Math.sign(d)+n)%n]
      s.emit('card')
    },
    press(code){
      if(!page.open)return
      if(code==='Aim'||code==='Mouse2'||code==='Escape'){s.paper.close();return}
      if(code==='ArrowLeft'||code==='WheelUp'||code==='Previous')return page.cycle(-1)
      if(code==='ArrowRight'||code==='WheelDown'||code==='Next')return page.cycle(1)
      if(s.mapProgress<.96)return
      const area=page.hover(),click=code==='Fire'||code==='Mouse0'
      if(click&&area?.exit){s.paper.close();return}
      if(click&&(area?.prev||area?.next))return page.cycle(area.prev?-1:1)
      if(code!=='KeyE'&&code!=='Enter'&&!(click&&area?.mark))return
      if(pencilState(page)!=='ready'){
        if(code==='KeyE')s.paper.close()
        return
      }
      let added=false
      for(const mark of page.activeNote.mapMarks){
        if(known(mark))continue
        if(s.survival?.mark){
          if(!s.survival.mark(mark)){fullAt=s.survival.mapMarks.length;break}
        }else (s.mapMarks??=[]).push({...mark})
        added=true
      }
      if(added)s.emit('card')
    },
    // Keep the selection and its ink intact during the downward fold.
    cancel(){queued=false},
    step(dt){if(page.open&&!canRead())s.paper.close()},
    words(){
      const note=page.activeNote
      if(!note)return 'No field notes collected.'
      const marks=note.mapMarks??[],recipes=note.unlocksRecipes??[],count=page.collection.length
      const state=pencilState(page)
      return ['Field note '+(page.collection.indexOf(note)+1)+' of '+count+'.',note.title,note.date,note.author,
        ...note.lines,...marks.map(m=>m.label+' ('+grid(m)+').'),
        state==='ready'?'Press '+key('use')+' to pencil onto the field map.':
          state==='marked'?'Marked on the field map.':state==='full'?'Field map full.':'',
        recipes.length?'Recipes sketched. '+recipes.map(recipeName).join(', ')+'.':'',
        count>1?'Scroll or use the left and right arrows to turn pages.':'',
        (state==='ready'?'Press Esc':'Press Esc, '+key('use'))+' or right-click to fold away.'].filter(Boolean).join(' ')
    }
  })
  // Shared clues and restored marks should also check off this note.
  Object.defineProperties(page,{
    marked:{get(){
      const marks=page.activeNote?.mapMarks
      return !!marks?.length&&marks.every(known)
    }},
    mapFull:{get:()=>s.survival?.mapMarks?.length===fullAt}
  })
  return page
}

const W=2304,H=1536,seam=1536
const ink='#23352f',green='#255138',red='#993825',rule='#5b523b89',cream='#fff1cf',pen='#21394c'
const label='600 %px "Barlow Condensed", Arial, sans-serif',hand='italic %px Georgia, serif'
const serif='bold %px Georgia, serif',type='bold %px "Courier New", monospace'
function write(g,str,x,y,size,color=ink,limit=1300,face=label,align='left'){
  g.font=face.replace('%',size);g.textBaseline='middle';g.textAlign=align
  g.fillStyle=color;g.fillText(str,x,y,limit)
}
function box(g,x,y,w,h,color=ink,width=3){
  g.lineWidth=width;g.strokeStyle=color;g.strokeRect(x,y,w,h)
}
function dot(g,x,y,r,color){
  g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill()
}
function check(g,x,y,color){
  line(g,x-17,y-5,x-6,y+11,color,6);line(g,x-6,y+11,x+25,y-23,color,6)
  line(g,x-3,y+12,x+26,y-18,color,2)
}
function wash(g,x,y,r,center,edge){
  const gradient=g.createRadialGradient(x,y,0,x,y,r)
  gradient.addColorStop(0,center);gradient.addColorStop(1,edge)
  return gradient
}
function tilt(g,x,y,angle){
  g.save();g.translate(x,y);g.rotate(angle);g.translate(-x,-y)
}

// Keep the author's hard line breaks and blanks. Wrap long entries to the
// available stock first, then tighten the leading for dense documents.
function layout(g,lines,face,size,w,h,leading){
  let rows
  do{
    g.font=face.replace('%',size);rows=[]
    for(const entry of lines){
      let row='',first=true
      for(const word of entry.split(' ')){
        const next=row?row+' '+word:word
        if(row&&g.measureText(next).width>w){
          rows.push({text:row,first});first=false;row=word
        }else row=next
      }
      rows.push({text:row,first})
    }
    if(rows.length*size*1.3<=h||size<=33)break
    size-=3
  }while(true)
  const gap=Math.min(leading,h/Math.max(1,rows.length))
  return {rows,gap,size:Math.min(size,gap*.77)}
}
function handwriting(g,random,lines,x,y,w,h,maxSize,gap,ticks=false){
  const block=layout(g,lines,hand,maxSize,w,h,gap)
  for(let i=0;i<h;i+=block.gap)line(g,50,y+i+block.gap*.83,1486,y+i+block.gap*.83,'#456f894d',2.5)
  for(const [i,{text,first}] of block.rows.entries()){
    if(!text)continue
    const left=x+random()*12,mid=y+(i+.5)*block.gap
    tilt(g,left,mid,(random()-.57)*.013)
    write(g,text,left,mid,block.size,pen,w,hand)
    g.restore()
    if(ticks&&first&&i%3===0){
      line(g,x-92,mid+13,x-60,mid-14,'#46432eb8',4)
      line(g,x-80,mid+16,x-61,mid-3,'#46432e83',3)
    }
  }
}
function coffee(g,random,x,y){
  const stain=wash(g,x,y,202,'#7a441610','#994f0c00')
  stain.addColorStop(.82,'#7a380816');stain.addColorStop(.88,'#7d470839')
  dot(g,x,y,202,stain)
  for(let i=0;i<640;i++){
    const t=random()*Math.PI*2,r=171+random()*13+4*Math.sin(7*t)
    if(t>3&&t<3.64)continue
    dot(g,x+r*Math.cos(t),y+r*Math.sin(t),1+random()*5,'#773d0715')
  }
  for(let i=0;i<24;i++)dot(g,x-151-random()*112,y+random()*140,2+random()**3*18,'#8b460e24')
}

function notebook(g,n,random){
  coffee(g,random,1265,1183)
  for(const x of [183,193])line(g,x,44,x,1488,'#a849378c',2.6)
  for(const y of [246,773,1285]){
    dot(g,99,y+3,20,'#fff9e4');dot(g,99,y,19,'#786242');dot(g,100,y+4,15,'#bfaa80')
  }
  line(g,50,293,1486,293,'#456f896b',3)
  write(g,n.date,1408,119,47,pen,773,hand,'right')
  write(g,n.title,232,219,84,pen,1184,hand)
  handwriting(g,random,n.lines,230,298,1180,1002,58,91,true)
  tilt(g,1274,1375,-.046)
  write(g,n.author,1395,1374,65,pen,911,hand,'right')
  line(g,1128,1421,1420,1410,pen,3)
  g.restore()
}

function workorder(g,n,random){
  const carbon='#26454a'
  for(const x of [76,1459]){
    for(let y=86;y<1478;y+=56){
      dot(g,x,y+2,11,'#fff6db');dot(g,x,y,10,'#9a8964')
    }
  }
  for(const x of [106,1430])line(g,x,51,x,1483,'#44686d65')
  for(const [x,y] of [[1274,1210],[235,131]]){
    tilt(g,x,y,-.43)
    for(let i=0;i<62;i++){
      const v=y+random()*113
      line(g,x-125*random(),v,x+117*random(),v+7,'#3a32230b',random()*12)
    }
    g.restore()
  }
  write(g,'CEDAR BEND TIMBER CO.',151,125,78,carbon,861)
  write(g,'MAINTENANCE WORK ORDER',154,219,54,carbon,845)
  tilt(g,1223,174,-.077)
  box(g,1044,92,351,161,red,6);box(g,1055,103,329,139,red,2)
  write(g,'PRIORITY',1220,139,54,red,312,label,'center')
  line(g,1072,172,1367,172,red,3)
  write(g,'PARTS HOLD',1220,205,45,red,312,label,'center')
  g.restore()
  box(g,144,300,1248,1058,carbon,4)
  for(const y of [421,529,600])line(g,144,y,1392,y,carbon,3)
  line(g,923,421,923,529,carbon,3)
  write(g,'JOB',172,361,39,carbon)
  write(g,n.title,289,364,57,carbon,1056,type)
  write(g,'ISSUED BY',172,475,35,carbon)
  write(g,n.author,350,476,45,pen,545,hand)
  write(g,'DATE',949,475,35,carbon)
  write(g,n.date,1052,477,39,carbon,309,type)
  g.fillStyle='#355e6727';g.fillRect(146,530,1244,68)
  write(g,'OK',200,563,37,carbon,80,label,'center')
  write(g,'WORK REQUESTED   /   MATERIALS',277,563,37,carbon)
  line(g,252,529,252,1358,carbon,3)
  const {rows,size,gap}=layout(g,n.lines,label,51,1072,758,95)
  for(let i=1;i*gap<757;i++)line(g,144,600+i*gap,1392,600+i*gap,'#31576266')
  for(const [i,{text,first}] of rows.entries()){
    const y=600+(i+.5)*gap
    write(g,text,280,y+2,size,'#273c4b44',1072)
    write(g,text,278,y,size,pen,1072)
    if(first&&text&&gap>42){
      box(g,182,y-16,32,32,carbon,2)
      if(i<2)check(g,200,y,pen)
    }
  }
  write(g,'SHOP COPY',148,1417,42,carbon)
  write(g,'KEEP WITH EQUIPMENT',1390,1417,36,carbon,800,label,'right')
}

function briefing(g,n){
  stamp(g,192,160,red)
  write(g,'RESISTANCE / ZONE 07',283,125,61,red,1105,type)
  write(g,n.author,284,203,46,ink,810,type)
  write(g,n.date,1392,203,46,ink,310,type,'right')
  for(const y of [260,270,380,1425])line(g,140,y,1392,y,ink,3)
  write(g,n.title,142,326,68,ink,1250)
  const {rows,size,gap}=layout(g,n.lines,label,48,1184,1000,79)
  for(const [i,{text,first}] of rows.entries()){
    const y=400+(i+.5)*gap
    if(first){
      if(i)line(g,140,y-gap/2,1392,y-gap/2,rule,2)
      box(g,146,y-16,32,32,red)
    }
    write(g,text,209,y,size,ink,1184)
  }
}

function memorandum(g,n,random){
  stamp(g,192,160,red)
  write(g,'RESISTANCE / ZONE 07',283,125,61,red,1105,type)
  write(g,'QUARANTINE MEMORANDUM',284,203,46,ink,1105,type)
  for(const y of [267,277,560,1368])line(g,140,y,1392,y,ink,3)
  write(g,'FROM',142,342,42,ink,185,type)
  write(g,n.author,328,342,44,ink,557,type)
  write(g,'DATE',920,342,42,ink,154,type)
  write(g,n.date,1082,342,42,ink,307,type)
  write(g,'TO',142,419,42,ink,185,type)
  // Redact routing information only. Never cover the player's clues.
  for(const [x,w] of [[328,322],[666,180],[865,69]]){
    tilt(g,x,417,random()*.019-.009)
    g.fillStyle='#2d2c23';g.fillRect(x,395,w,44)
    line(g,x-4,403,x+w+3,398,ink,9);g.restore()
  }
  write(g,'RE',142,498,42,ink,180,type)
  write(g,n.title,328,498,51,ink,1059,type)
  line(g,323,534,1385,534,ink)
  const {rows,size,gap}=layout(g,n.lines,type,46,1235,752,77)
  for(const [i,{text}] of rows.entries()){
    const y=589+(i+.5)*gap
    tilt(g,157,y,(random()-.5)*.008)
    write(g,text,149+8*random(),y,size,i%3===1?'#33342d':'#212d29',1235,type)
    if(i===rows.length-1)line(g,151,y+size*.64,151+Math.min(g.measureText(text).width,1235),y+size*.64,red,3)
    g.restore()
  }
  write(g,'RESTRICTED',143,1421,40,red,520,type)
  write(g,'FIELD COPY   /   07',1392,1421,36,ink,746,type,'right')
}

// Crop the survey around the clues. Trace contours on a small local height
// grid so reading a clipping never has to wait for the large atlas to bake.
function survey(g,marks,land){
  const bounds=marks.length?marks:[{x:0,z:0}]
  const xs=bounds.map(m=>m.x),zs=bounds.map(m=>m.z)
  const left=Math.min(...xs),top=Math.min(...zs),w=Math.max(...xs)-left,h=Math.max(...zs)-top
  const scale=Math.min(4.3,829/Math.max(1,w),360/Math.max(1,h))
  const ox=837-(left+w/2)*scale,oy=565-(top+h/2)*scale
  const X=x=>ox+x*scale,Y=z=>oy+z*scale
  const heights=[],step=12
  for(let y=192;y<=936;y+=step){
    const row=[]
    for(let x=72;x<=1476;x+=step){
      const u=(x-ox)/scale,v=(y-oy)/scale
      const a=land?.height?land.height(u,v):18+16*noise(u*.013,v*.013)+4*noise(u*.035,v*.035)
      row.push(a)
      if(a<0){g.fillStyle='#96b6b0';g.fillRect(x-6,y-6,step,step)}
    }
    heights.push(row)
  }
  for(let level=0;level<=90;level+=scale<2?5:2.5){
    g.beginPath()
    for(let j=1;j<heights.length;j++)for(let i=1;i<heights[j].length;i++){
      const a=heights[j-1][i-1],b=heights[j-1][i],c=heights[j][i],d=heights[j][i-1]
      if(level<Math.min(a,b,c,d)||level>=Math.max(a,b,c,d))continue
      const x=72+(i-1)*step,y=192+(j-1)*step
      let penDown=false
      function cross(u,v){
        if(penDown)g.lineTo(u,v);else g.moveTo(u,v)
        penDown=!penDown
      }
      if((a>level)!==(b>level))cross(x+step*(level-a)/(b-a),y)
      if((b>level)!==(c>level))cross(x+step,y+step*(level-b)/(c-b))
      if((d>level)!==(c>level))cross(x+step*(level-d)/(c-d),y+step)
      if((a>level)!==(d>level))cross(x,y+step*(level-a)/(d-a))
    }
    g.strokeStyle=level?'#84663aac':'#456e75';g.lineWidth=level%10?1.9:3.6;g.stroke()
  }
  for(const edge of [true,false]){
    g.lineWidth=edge?15:9;g.strokeStyle=edge?'#75613e':'#fff0c7';g.beginPath()
    for(const r of ruralRoads)if(!r.dirt){
      for(const [i,[x,z]] of r.points.entries())i?g.lineTo(X(x),Y(z)):g.moveTo(X(x),Y(z))
    }
    for(const r of roads){g.moveTo(X(r.x1),Y(r.z1));g.lineTo(X(r.x2),Y(r.z2))}
    g.stroke()
  }
  g.setLineDash([13,9])
  for(const r of ruralRoads)if(r.dirt){
    g.beginPath()
    for(const [x,z] of r.points)g.lineTo(X(x),Y(z))
    g.strokeStyle='#745538';g.lineWidth=5;g.stroke()
  }
  g.setLineDash([])
  for(const {x,z} of cabins){
    g.fillStyle=ink;g.fillRect(X(x)-9,Y(z)-9,18,18)
    box(g,X(x)-11,Y(z)-11,22,22,cream)
  }
  for(let i=-400;i<=600;i+=100){
    line(g,X(i),190,X(i),940,'#24393760',2.5)
    line(g,70,Y(i),1480,Y(i),'#24393760',2.5)
  }
  for(const mark of marks){
    const x=X(mark.x),y=Y(mark.z)
    tilt(g,x,y,-.22)
    for(let j=0;j<2;j++){
      g.beginPath()
      for(let t=-.3;t<6.64;t+=.08)g.lineTo(x+Math.cos(t)*(86+6*j+4*Math.sin(3*t)),y+Math.sin(t)*(62-6*j)+j*8)
      g.strokeStyle='#a22619dd';g.lineWidth=j?4:9;g.stroke()
    }
    dot(g,x,y,8,red)
    g.restore()
  }
  dot(g,232,375,91,'#fff4d9df')
  write(g,'N',232,320,39,ink,70,serif,'center')
  g.beginPath();g.moveTo(232,343);g.lineTo(259,437);g.lineTo(232,415);g.lineTo(205,437)
  g.fillStyle=ink;g.fill()
}

function clipping(g,n,random,land){
  for(let i=75;i<1490;i+=44){
    line(g,51,i,1486,i,'#446c7538')
    line(g,i,50,i,1486,'#446c7538')
  }
  const marks=n.mapMarks??[]
  write(g,n.title,121,140,73,pen,890,hand)
  const grids=[...new Set(marks.map(grid))]
  write(g,grids.length?'GRID '+grids.join(' / '):'FIELD SURVEY 07',1415,143,49,red,377,label,'right')
  tilt(g,768,565,-.021)
  g.beginPath()
  for(let x=111;x<=1426;x+=9)g.lineTo(x,236-16*random()+6*Math.sin(.037*x))
  for(let y=232;y<=906;y+=8)g.lineTo(1424+random()*20,y)
  for(let x=1424;x>=108;x-=7)g.lineTo(x,890+random()*23+7*Math.sin(.027*x))
  for(let y=895;y>=236;y-=10)g.lineTo(113-random()*15,y)
  g.closePath()
  g.save();g.shadowOffsetY=11;g.shadowBlur=19;g.shadowColor='#382a18a3'
  g.fillStyle='#d7dab0';g.fill();g.restore()
  g.strokeStyle='#fff5d8';g.lineWidth=13;g.stroke()
  g.clip()
  survey(g,marks,land)
  g.restore()
  // Metal shank, cast shadow and the rounded head of the map pin.
  dot(g,677,270,54,wash(g,677,270,54,'#271506b0','#27150600'))
  line(g,663,265,650,237,ink,10)
  dot(g,648,233,30,'#602418')
  dot(g,646,228,27,wash(g,636,218,37,'#ef8e68','#941f17'))
  dot(g,635,218,6,cream)
  handwriting(g,random,n.lines,131,957,1262,371,53,74)
  write(g,n.author,132,1407,54,pen,819,hand)
  write(g,n.date,1408,1406,43,ink,430,hand,'right')
}

const stationery={
  memo:[briefing,'#efdcad','#c59c63',-.006],
  handwritten:[notebook,'#f8ebc2','#d9be86',-.012],
  workorder:[workorder,'#e2ebdc','#b4c7b8',.007],
  typewriter:[memorandum,'#efdcad','#c59c63',-.006],
  clipping:[clipping,'#f0eed9','#d3cdb1',.01]
}
function documentPrint(g,n,land){
  const [draw,light,shade,angle]=stationery[n.style]??stationery.handwritten
  tilt(g,768,768,angle)
  g.save();g.shadowBlur=24;g.shadowColor='#34291499';g.shadowOffsetX=5;g.shadowOffsetY=11
  g.fillStyle=wash(g,730,682,1100,light,shade);g.fillRect(48,44,1440,1444)
  g.restore()
  line(g,49,44,1487,44,'#fff4d4a1',4)
  line(g,49,1489,1487,1489,'#3c261038',4)
  draw(g,n,rng(337),land)
  g.restore()
}
function stock(g,x,n,land){
  g.fillStyle=wash(g,1095,690,1460,'#fbf0d5','#c8b18b');g.fillRect(x,0,W-x,H)
  if(!x)documentPrint(g,n,land)
  stamp(g,1650,123,green)
  write(g,'Field journal',1730,119,73,ink,504,serif)
  line(g,1596,252,2240,252,green,4);line(g,1596,263,2240,263,green)
  for(const y of [1150,1315,1470])line(g,1596,y,2240,y,rule,3)
}
function pencil(g,x,y){
  tilt(g,x,y,-.81)
  g.fillStyle=red;g.fillRect(x-18,y-10,54,20)
  line(g,x-17,y-5,x+34,y-5,'#fbb783b3',3)
  g.beginPath();g.moveTo(x-18,y-10);g.lineTo(x-40,y);g.lineTo(x-18,y+10)
  g.fillStyle='#a77a40';g.fill();line(g,x-40,y,x-31,y,ink,5)
  line(g,x+26,y-10,x+26,y+10,cream,3)
  g.restore()
}

// A small woodcut on the journal stock shows through when there are no
// recipe slips or survey references tucked into this part of the page.
function valley(g){
  const random=rng(819)
  for(let j=0;j<3;j++){
    g.beginPath();g.moveTo(1597,1054)
    for(let x=0;x<=640;x+=4){
      const ridge=943+40*j+Math.sin(.018*x+j)*34+noise(x*.029,4*j)*25+random()*8
      g.lineTo(1597+x,ridge-80*Math.exp(-(((x-360)/95)**2)))
    }
    g.lineTo(2237,1054);g.fillStyle=['#bcb69a','#8b9980','#4d6b56'][j];g.fill()
  }
  g.fillStyle=ink
  for(let i=0;i<70;i++){
    const x=1609+random()*615,h=(57+random()*154)*Math.abs((x-1917)/314)+21
    for(let k=0;k<5;k++){
      const y=1054-h*(1-k*.16),w=h*(.06+.02*k)
      g.beginPath();g.moveTo(x,y);g.lineTo(x-w,y+h*.36);g.lineTo(x+w,y+h*.36);g.fill()
    }
  }
  write(g,'B L A C K P I N E    V A L L E Y',1918,1095,34,green,609,label,'center')
}
function journal(g,page){
  const n=page.activeNote,marks=n.mapMarks??[],recipes=n.unlocksRecipes??[]
  const index=page.collection.indexOf(n)+1
  write(g,'COLLECTED NOTES  ('+index+' / '+page.collection.length+')',1600,207,42,green,638)
  if(marks.length||!recipes.length){
    pencil(g,1634,333)
    write(g,'MAP MARKS',1693,332,48,red)
    const gap=Math.min(102,213/Math.max(1,marks.length))
    for(const [i,m] of marks.entries()){
      const y=369+gap*(i+.5)
      write(g,grid(m),1604,y,Math.min(46,gap*.66),red,97,type)
      write(g,m.label,1723,y,Math.min(54,gap*.71),ink,503)
      line(g,1596,y+gap/2,2240,y+gap/2,rule)
    }
    if(!marks.length){
      for(const y of [470,565,660])line(g,1596,y,2240,y,rule)
      write(g,'No locations marked.',1613,434,48,pen,618,hand)
    }
  }
  if(recipes.length){
    const start=marks.length?836:333
    write(g,'RECIPES SKETCHED',1598,start,47,green,620)
    const gap=Math.min(89,(marks.length?254:318)/recipes.length)
    for(const [i,id] of recipes.entries()){
      const y=start+41+(i+.5)*gap
      box(g,1600,y-gap*.4,632,gap*.8,green,2.5)
      check(g,1646,y,green)
      write(g,recipeName(id),1701,y,Math.min(48,gap*.61),ink,510)
    }
  }
  if(!marks.length||!recipes.length)valley(g)
}
function controls(g,hover,multiple,state,use){
  if(state!=='none'){
    const {x,y,w,h}=markButton
    if(state==='full'){
      box(g,x,y,w,h,red,4)
      write(g,'FIELD MAP FULL',x+w/2,y+h/2,47,red,w-68,label,'center')
    }else if(state==='marked'){
      box(g,x,y,w,h,green,4);check(g,x+58,y+h/2,green)
      write(g,'PENCILED ON FIELD MAP',x+112,y+h/2,47,green,w-146)
    }else{
      g.fillStyle=hover===markButton?red:ink;g.fillRect(x,y,w,h)
      box(g,x+9,y+9,w-18,h-18,'#f6ecd573',2)
      write(g,'PENCIL ONTO FIELD MAP',x+33,y+h/2,46,cream,461)
      write(g,'['+use+']',x+w-37,y+h/2,43,cream,102,label,'right')
    }
  }
  for(const a of [prevButton,nextButton]){
    const dir=a.prev?-1:1,y=a.y+a.h/2,x=a.x+(a.prev?35:a.w-35)
    const color=!multiple?'#71695098':a===hover?red:ink
    line(g,x,y,x-56*dir,y,color,5)
    for(const d of [-1,1])line(g,x,y,x-21*dir,y+d*21,color,5)
    write(g,a.prev?'Prev':'Next',a.x+a.w/2-dir*30,y,55,color,155,label,'center')
  }
  line(g,1896,1201,1896,1270,rule)
  const color=hover===closeButton?red:ink
  write(g,'Fold away',1613,1394,55,color,243)
  write(g,'[Esc / RMB'+(state==='ready'?'':' / '+use)+']',2222,1394,42,color,345,label,'right')
}

export function noteSheet(){
  let texture,grain,lastNote,lastLines,lastCount,lastHover,lastState,lastUse,publicPage
  // Reuse the transparent fibres and crease shadows across page turns.
  // Cursor feedback only needs the narrow journal strip under the buttons.
  function weather(g,x){
    if(!grain){
      grain=document.createElement('canvas');grain.width=W;grain.height=H
      finishPaper(grain.getContext('2d'),rng(247))
    }
    g.drawImage(grain,x,0,W-x,H,x,0,W-x,H)
  }
  function update(s){
    const page=s.notePage,n=page?.activeNote
    if(typeof document==='undefined'||!n)return null
    if(texture&&page.open===false)return texture
    const count=page.collection.length,state=pencilState(page),use=key('use')
    let hover=page.hover()
    if(hover?.mark&&state!=='ready'||count<2&&(hover?.prev||hover?.next))hover=undefined
    const x=n===lastNote&&n.lines===lastLines?seam:0
    if(x&&count===lastCount&&hover===lastHover&&state===lastState&&use===lastUse)return texture
    texture??=canvas(W,H,()=>{})
    const g=texture.image.getContext('2d')
    stock(g,x,n,s.land)
    journal(g,page)
    controls(g,hover,count>1,state,use)
    weather(g,x)
    lastNote=n;lastLines=n.lines;lastCount=count
    lastHover=hover;lastState=state;lastUse=use
    texture.needsUpdate=true
    return texture
  }
  function squadPage(){
    if(typeof document==='undefined')return null
    // One anonymous folded print for all observers, independent of local
    // discoveries, map locations, controls and cursor.
    return publicPage??=canvas(576,384,g=>{
      g.scale(.25,.25)
      stock(g,0,{style:'handwritten',title:'Blackpine Valley',date:'',author:'',lines:[]})
      const random=rng(407)
      for(let j=0;j<9;j++){
        const end=718+random()*641
        g.beginPath()
        for(let x=238;x<end;x+=11)g.lineTo(x,355+91*j-28*random()+8*Math.sin(x*.01))
        g.lineWidth=5;g.strokeStyle=pen;g.stroke()
      }
      valley(g)
      weather(g,0)
    })
  }
  return {update,squadPage}
}
