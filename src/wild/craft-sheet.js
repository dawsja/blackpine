import {canvas} from './mesh.js'
import {rng} from './land.js'
import {key} from './bindings.js'
import {carriedAxe,goods,logCount} from './inventory.js'
import {guns} from './simulation.js'
import {recipeSlots,craftButton,closeButton,backButton,prevButton,nextButton,discoveredRecipes,recipeNeeds} from './crafting.js'
import {gunAmmo,recipes,recipeById,recipeCategories,recipeYield,snowNeeded} from './survival-catalog.js'
import {finishPaper,line,stamp} from './paper-print.js'
import plate from './textures/crafting.webp?inline'
import timber from './textures/planks.webp?inline'

const ink='#22352e',rust='#973a25',rule='#574f397b',green='#24583d',cream='#fff1ce'
const W=2304,H=1536
function text(g,str,x,y,size,color=ink,align='left',limit=1100,type='"Barlow Condensed"'){
  g.font='600 '+size+'px '+type+', sans-serif'
  g.textAlign=align;g.textBaseline='middle';g.fillStyle=color
  g.fillText(str,x,y,limit)
}
function note(g,str,x,y,elbow,px,py){
  g.font='italic 43px Georgia, serif';g.fillStyle=rust;g.textAlign=x<elbow?'left':'right'
  g.fillText(str,x,y-31,Math.abs(elbow-x))
  line(g,x,y,elbow,y,rust,3);line(g,elbow,y,px,py,rust,3)
  g.beginPath();g.arc(px,py,8,0,2*Math.PI);g.fill()
  g.strokeStyle=cream;g.lineWidth=3;g.stroke()
}
const specimens={
  axe:[0,0,0,1032,1024],stick:[0,1032,0,472,621],rock:[0,1100,622,404,344],
  wood:[1,0,0,1072,1024],log:[1,1074,150,462,746]
}
function illustration(g,images,id,cx,cy,w,h){
  const recipe=recipeById.get(id)
  if(recipe?.category==='arms')id=recipe.output
  if(!specimens[id])return drawing(g,id,cx,cy,w,h)
  const [page,x,y,sw,sh]=specimens[id],img=images[page],scale=Math.min(w/sw,h/sh)
  if(!img.naturalWidth)return
  g.save();g.globalCompositeOperation='multiply'
  g.drawImage(img,x,y,sw,sh,cx-sw*scale/2,cy-sh*scale/2,sw*scale,sh*scale)
  g.restore()
}
// Plates share a 400 by 300 drawing board. The ink contours, transparent
// colour washes and clipped nib strokes all pick up the actual paper below.
const pen='#382f23',ochre='#d7a360',bark='#b7804d',flax='#e1c382',linen='#fffce9'
const iron='#a5afb0',steel='#68716d',leaf='#8a9a60',umber='#a65d3d',lake='#a9ced5'
const {sin,cos,PI}=Math
function engraver(g,small){
  const random=rng(614),nib=small?3.2:2.1
  const path=d=>typeof d==='string'?new Path2D(d):d
  // A pale, dry highlight and a second wash at the turning edge give
  // cylindrical parts some volume even where the hatching is sparse.
  function wash(x,y,u,v,...inks){
    const value=g.createLinearGradient(x,y,u,v)
    inks.forEach((ink,i)=>value.addColorStop(i/(inks.length-1),ink))
    return value
  }
  function stroke(d,w=nib,c=pen){
    g.strokeStyle=c;g.lineWidth=w;g.stroke(path(d))
  }
  function fill(d,c,hatch=false,w=nib){
    const p=path(d)
    g.fillStyle=c;g.fill(p)
    if(hatch&&!small){
      // A broken edge to each stroke, like setting the pen down on a tooth
      // of the paper. Cross the darkest faces a second time.
      g.save();g.clip(p)
      g.beginPath()
      for(let x=-410;x<470;x+=5+random()*2){
        g.moveTo(x+random(),360)
        g.quadraticCurveTo(x+138,156+random()*9,x+305,-42)
      }
      g.lineWidth=.86;g.strokeStyle='#47322587';g.stroke()
      if(hatch===2){
        g.beginPath()
        for(let x=-30;x<720;x+=6){g.moveTo(x,332);g.lineTo(x-238,-25)}
        g.lineWidth=.8;g.strokeStyle='#34281f99';g.stroke()
      }
      g.restore()
    }
    if(w)stroke(p,w)
  }
  function oval(x,y,w,h,c,hatch=false,angle=0,weight=nib){
    const p=new Path2D();p.ellipse(x,y,w,h,angle,0,PI*2)
    if(c)fill(p,c,hatch,weight)
    else stroke(p,weight)
  }
  const at=(x,y,a,k,draw)=>{
    g.save();g.translate(x,y);g.rotate(a);g.scale(k,k);draw();g.restore()
  }
  function cord(d,w=9,c=flax,twist=true){
    stroke(d,w+3.4);stroke(d,w,c)
    if(twist){g.setLineDash([1.7,w*.62]);stroke(d,w-1,'#654023b0');g.setLineDash([])}
    g.save();g.translate(0,-w*.21);stroke(d,w*.22,'#fff5c9b3');g.restore()
  }
  function letter(str,x,y,size,color,width,italic=false){
    g.save()
    g.font=italic?'italic '+size+'px Georgia,serif':'bold '+size+'px "Barlow Condensed",sans-serif'
    g.fillStyle=color;g.textAlign='center';g.textBaseline='middle';g.fillText(str,x,y,width)
    g.restore()
  }
  return {fill,stroke,oval,cord,at,random,small,wash,letter}
}

function coil(e,id){
  const {at,cord,stroke}=e
  const wire=id==='wire',width=wire?5:12,colour=wire?iron:id==='rope'?bark:flax
  at(190,148,-.35,1,()=>{
    for(let i=0;i<7;i++){
      const loop=new Path2D()
      loop.ellipse(0,i*6-20,143-2*i,73+sin(i)*6,i*.019,0,2*PI)
      cord(loop,width,colour,!wire)
    }
    for(const x of [-125,127])for(let j=-1;j<=1;j++)
      cord('M'+(x+j*9)+' -50 q-14 40 -3 98',7,wire?steel:'#b5824d',false)
  })
  cord('M268 195 Q195 266 295 255 C357 248 316 185 372 191',width,colour,!wire)
  if(!wire)for(let i=0;i<8;i++)stroke('M368 191 q12 '+(i-4)+' 22 '+(i*3-11),1.3)
}
function sprig({stroke,oval,fill,at,random},flowers=true){
  // Yarrow florets on a divided stem and rows of opposite leaflets.
  stroke('M0 82 Q8 14 -9 -85',5)
  stroke('M-1 81 Q7 14 -10 -85',3,leaf)
  for(const d of [-1,1])for(let i=0;i<5;i++){
    at(1-i,49-i*23,d*(1.22-i*.103),1-i*.075,()=>{
      fill('M0 0 Q-20 -39 0 -86 Q20 -37 0 0Z',i%2?leaf:'#b6b674',true,1.5)
      stroke('M0 -3 L0 -77',1.6)
      if(flowers)for(let j=1;j<=6;j++)stroke('M0 '+(-j*10)+' l'+(d*7)+' -11',.8)
    })
  }
  if(flowers)for(let j=-2;j<=2;j++){
    stroke('M-5 -49 L'+(j*17)+' '+(-91+j*j*4),1.5)
    for(let i=0;i<8;i++)oval(j*17+random()*20-10,-97+j*j*4+random()*15,4,4,linen,false,0,1)
  }
}
function stones({at,fill,stroke},id){
  const c=id==='resin'?ochre:id==='salt'?linen:steel
  for(const [x,y,a,k] of [[-54,-22,.4,1],[36,-29,-.47,.88],[29,31,.4,.94],[-63,51,-.1,.67]]){
    at(x,y,a,k,()=>{
      fill('M-54 -22 L-26 -49 24 -42 53 -10 32 36 -27 48 -56 17Z',c,true)
      fill('M-54 -22 L-7 -17 24 -42 -26 -49Z',id==='resin'?'#ffdc7f':id==='salt'?linen:iron)
      fill('M-7 -17 L-18 18 32 36 53 -10Z',id==='resin'?bark:id==='salt'?'#e1e4db':'#433e35',2)
      stroke('M-43 -13 L-34 6 M-26 34 L-50 13',3,linen)
    })
  }
}
function gauze({fill,stroke,at}){
  for(let j=2;j>=0;j--)at(0,j*10,j*.034,1,()=>{
    fill('M-117 -47 L25 -88 116 -3 98 12 112 19 -30 80 -122 -18Z',linen,true)
    fill('M-117 -47 L-29 55 116 -3 25 -88Z',linen)
    stroke('M-104 -46 L-26 44 91 -3 M-34 -63 Q-22 -44 -11 -42 M69 -35 L33 -41',1.4)
  })
}
function bandage(e,tape=false){
  const {fill,stroke,oval,at}=e,c=tape?iron:linen
  at(186,142,-.19,1,()=>{
    fill('M-92 13 C-191 41 -102 103 -173 93 L-89 126 Q-40 139 33 57Z',c,true)
    fill('M-174 93 Q-55 99 25 52 L-27 22 Q-83 45 -165 42Z',c)
    for(let i=0;i<7;i++)stroke('M'+(-161+i*9)+' 46 l21 47',1,'#726d59')
    const roll=e.wash(0,-68,13,82,c,linen,c,tape?steel:'#cfc4a9',tape?'#525a59':'#a4987f')
    fill('M-104 5 Q-98 -63 -32 -71 L92 -79 Q169 -51 133 66 L12 85 Q-110 88 -104 5Z',roll,true)
    fill('M-96 -17 Q-78 -72 -29 -71 L91 -78 104 -29 Q-7 -8 -96 -17Z',c,false,0)
    for(let j=0;j<7;j++)stroke('M-85 '+(13+8*j)+' q68 -4 143 '+(-10-j),1)
    oval(90,0,65,81,c,true)
    for(let i=0;i<7;i++)oval(90-i*.9,0,60-i*5,76-i*6,null,false,0,i%2?1:2)
    oval(83,0,27,34,tape?linen:'#b2a78d',2)
    stroke('M82 -31 Q56 -1 79 32',3)
    if(!tape)for(let j=0;j<11;j++)stroke('M'+(-96+j*11)+' -42 q-9 51 10 104',.85,'#7b674faa')
  })
}
function dressing(e){
  const {at,cord}=e
  at(172,153,.11,1.23,()=>gauze(e))
  at(290,140,.55,1.23,()=>sprig(e))
  at(152,123,-.36,.61,()=>stones(e,'resin'))
  cord('M63 147 Q164 195 260 208 L243 228',7)
  cord('M69 155 Q166 205 257 201',6)
  cord('M132 185 C171 147 153 144 132 185 C112 236 69 185 132 185 L188 249',6)
}

function torch(e){
  const {fill,stroke,at,wash}=e
  at(184,168,-.62,1,()=>{
    fill('M-164 -12 Q-4 -7 119 -22 L122 14 Q-3 9 -163 15 L-170 5Z',wash(0,-12,0,15,bark,flax,ochre,'#92502e'),true)
    stroke('M-157 -3 Q-122 3 -88 0 M-40 3 L19 -2 M-143 11 Q-78 6 -71 9 M-22 8 Q-15 6 17 9',.86)
    stroke('M-158 -6 Q-39 5 62 -7 M-122 8 Q-54 14 19 3 M-85 -8 l17 11 16 -2',1.6)
    fill('M52 -35 Q93 -58 168 -35 L183 -14 177 31 152 43 65 33Z',umber,2)
    for(let i=0;i<8;i++)at(52+i*15,0,-.31+sin(i)*.21,.72+.26*sin(i*.42),()=>{
      const folds=wash(0,-46,0,44,umber,ochre,i%3?flax:bark,ochre,'#82462e')
      fill('M-5 -47 Q15 -51 26 -42 Q14 0 23 47 L-2 43 Q3 -12 -5 -47Z',folds,true)
      stroke('M0 -44 Q12 -21 4 12 M18 40 L14 -3',1.4)
    })
    fill('M72 -40 Q88 -55 109 -44 Q152 -61 176 -32 L182 -6 Q169 4 170 17 Q160 21 158 -14 Q143 -27 126 -16 Q117 -9 111 16 Q99 26 99 -7 L93 -25Z',wash(132,-46,128,13,ochre,'#b66527','#7c401f'),true)
    stroke('M105 -23 Q109 -36 147 -37 M159 -30 L168 -20',3,'#ffe395')
  })
}
function bow(e){
  const {fill,stroke,cord,at}=e
  stroke('M42 261 L381 67',2)
  stroke('M45 264 L383 69',.9)
  fill('M38 267 Q52 246 53 215 C63 131 118 107 165 80 Q252 19 315 49 Q355 67 383 61 L380 70 Q350 74 311 60 C246 43 222 70 178 96 Q78 145 66 205 Q60 250 43 270Z',ochre,true,3)
  stroke('M47 256 Q56 236 58 213 C73 114 152 104 204 64 Q261 33 314 54 L367 66',1.4)
  at(165,91,-.55,1,()=>{
    for(let i=-4;i<=4;i++)cord('M'+(i*7)+' -10 l3 21',7,i%3?umber:flax,false)
  })
  for(const [x,y] of [[48,252],[365,65]])at(x,y,x>60?0:-1.14,.7,()=>{
    for(let i=0;i<4;i++)cord('M'+(i*5)+' -7 l-1 13',4,flax,false)
  })
}
function vane({fill,stroke},h=1){
  fill('M-1 0 Q-16 -37 -78 -27 L-103 -32 -86 -13 -96 -15 -78 0Z',h<0?iron:flax,true)
  fill('M0 0 Q-32 26 -78 20 L-90 2 -69 -2Z',h<0?steel:umber,true)
  for(let i=0;i<11;i++)stroke('M'+(-12-6*i)+' -1 l-13 -19 m13 22 l-9 17',1)
  stroke('M-107 0 L24 0',3)
}
function arrows(e){
  const {fill,stroke,cord,at}=e
  for(let i=2;i>=0;i--)at(200,147+i*13,-.53+i*.113,1-i*.083,()=>{
    cord('M-183 0 L132 0',9,ochre,false)
    at(-71,0,0,1,()=>vane(e,i===1?-1:1))
    fill('M108 -6 L121 -17 128 -13 139 -21 142 -16 164 -12 202 0 161 11 145 16 134 14 125 19 118 9 110 8Z',iron,true)
    fill('M128 1 L156 -4 199 0 163 11 125 19Z',steel,true)
    stroke('M143 -13 L153 -4 142 11 M170 -7 L162 2 167 9',2)
    cord('M97 0 H126',14,flax)
  })
}
function trap(e){
  const {fill,stroke,oval,cord,at,random}=e
  fill('M281 262 L288 38 314 31 323 54 321 101 301 120 320 130 313 259 298 280Z',bark,true)
  fill('M288 38 L314 31 323 54 298 61Z',flax)
  stroke('M298 60 L295 105 300 120 M304 149 L299 245 M289 147 L288 206',1.8)
  for(let i=0;i<6;i++)cord('M283 '+(64+6*i)+' l38 7',5,iron,false)
  cord('M305 114 Q262 105 213 81 Q126 39 107 76',7,ochre,false)
  cord('M304 82 Q272 72 238 116 L182 83',4,iron,false)
  oval(133,161,87,99,null,false,.46,5)
  oval(132,163,84,96,null,false,.46,1.2)
  at(180,80,.55,1,()=>{
    for(let i=-2;i<=2;i++)cord('M'+(i*5)+' -6 l0 13',4,iron,false)
  })
  for(let i=0;i<77;i++){
    const x=41+318*random(),y=245+29*random()
    stroke('M'+x+' '+y+' q8 -4 '+(random()*36-19)+' '+(-4-random()**3*31),1.1)
  }
}
function rod(e){
  const {fill,stroke,oval,cord}=e
  fill('M22 246 C112 112 231 22 348 48 L346 53 Q206 30 39 260Z',ochre,true)
  cord('M29 254 L92 179',18,bark)
  cord('M99 191 L112 208',8,steel,false)
  oval(130,211,29,34,iron,true,-.5)
  oval(124,207,21,26,linen,true,-.5)
  oval(124,207,10,12,bark)
  cord('M124 207 L103 237',5,steel,false);oval(101,238,6,5,pen)
  for(const [x,y,a] of [[86,183,.68],[155,114,.85],[232,67,1.19],[287,49,1.43],[340,50,1.7]]){
    e.at(x,y,a,1,()=>{cord('M-8 0 H6',8,umber);oval(10,0,5,4,linen)})
  }
  stroke('M126 207 L166 119 237 76 290 58 349 51 Q324 111 338 198',1.8)
  oval(338,200,5,6,null)
  cord('M338 205 Q350 268 320 254 Q303 248 314 223',4,steel,false)
  fill('M307 234 L315 216 318 235 314 230Z',pen)
}
function cloak({fill,stroke,oval,cord,random,wash}){
  fill('M179 28 Q196 16 237 31 L298 64 358 237 327 246 314 271 260 257 217 280 162 251 87 269 45 244 93 70Z',umber,2)
  fill('M95 67 L170 35 Q185 26 224 35 L279 61 312 178 346 231 292 238 268 258 226 243 199 256 174 175 145 238 89 252 52 230Z',
    wash(77,126,307,149,bark,ochre,flax,bark,umber,ochre,bark),true)
  fill('M129 103 Q119 167 85 218 L105 202 Q116 174 129 103 M134 211 L160 119 152 190Z','#74422b75',true,0)
  fill('M218 51 C205 115 183 152 207 248 L226 243 256 250 235 177 247 105Z',bark,true)
  fill('M92 69 L168 24 Q193 13 241 32 L293 60 258 93 218 75 201 97 166 86 141 102Z',bark,2)
  oval(201,43,46,15,'#725038',true,.09)
  for(let i=0;i<119;i++){
    const x=109+164*random(),y=72-20*(1-Math.abs(x-196)/110)+11*random()
    stroke('M'+x+' '+y+' l'+(random()*9-5)+' '+(6+random()*18),1.5,i%3?flax:pen)
  }
  for(let i=0;i<5;i++){
    const x=208-i*5,y=81+i*15
    for(const d of [-1,1])oval(x+d*12,y,3,4,pen)
    cord('M'+(x-11)+' '+y+' l21 15',3)
    cord('M'+(x+11)+' '+y+' l-20 15',3)
  }
  stroke('M127 102 Q119 168 86 217 L78 225 M135 208 L161 119 M250 120 L274 211 M316 243 L300 248',2)
}

function bottle({stroke,fill,oval},clean){
  fill('M-29 -110 H29 V-71 Q30 -59 55 -45 L60 -29 V99 Q54 124 0 124 Q-51 124 -60 99 V-29 L-55 -45 Q-30 -59 -29 -71Z',linen)
  fill('M-52 -8 Q0 9 52 -8 V97 Q45 117 0 116 Q-45 117 -52 97Z',clean?lake:'#9ca780',true)
  oval(0,-8,52,9,clean?'#d3e5e0':'#c9cca9')
  if(!clean)for(let j=0;j<19;j++)oval(42*sin(j*17),67+32*cos(j*4),2,2,pen)
  for(const y of [13,28,69,83])stroke('M-50 '+y+' q48 17 100 0',2)
  stroke('M-35 -38 V94',7,linen)
  fill('M-35 -114 Q0 -103 35 -114 V-87 Q0 -75 -35 -87Z',steel,true)
  oval(0,-114,35,8,iron)
}
function filter(e){
  const {fill,stroke,oval,at}=e
  at(305,100,.58,.74,()=>bottle(e,false))
  fill('M53 91 Q141 55 239 92 L150 192 135 194Z',linen,true)
  fill('M59 93 Q105 91 155 191 L144 202 123 165 85 146Z','#d5cdb2',true)
  oval(145,94,96,25,linen)
  oval(145,96,83,16,steel,true)
  at(146,91,0,.45,()=>stones(e,'charcoal'))
  stroke('M332 39 Q274 10 211 77 L213 59 M211 77 L228 73',2)
  fill('M87 229 Q136 253 206 229 L198 270 Q151 293 97 271Z',iron,true)
  oval(147,228,60,13,lake)
  for(const [x,y] of [[145,201],[152,216],[253,67]]){
    fill('M'+x+' '+y+' q8 13 0 13 q-8 0 0 -13Z',lake)
  }
}
function steam({stroke,at},x,y){
  for(let i=0;i<3;i++)at(x+i*34,y+sin(i)*8,0,.85+i*.11,()=>{
    stroke('M0 0 C-34 -29 26 -32 -3 -72 M7 -19 Q22 -30 11 -49',1.8,'#5d635b')
  })
}
function pot(e,id){
  const {fill,stroke,oval,at,cord,random}=e,stew=id==='stew',snow=id==='meltSnow'
  cord('M81 152 C36 -14 320 -41 317 149',5,iron,false)
  const tin=e.wash(77,139,327,130,steel,iron,'#e0e4d7',iron,iron,steel,'#454b48',iron)
  fill('M71 130 Q81 165 82 229 C88 282 312 286 319 227 L329 130Z',tin,true,3)
  fill('M254 155 L325 139 315 229 Q308 251 256 258Z',steel,2,0)
  fill('M103 148 Q111 197 111 233 L139 246 135 163Z','#fffce9a1',false,0)
  stroke('M153 182 L155 239 M160 192 V225 M94 182 L99 217 M179 238 l14 -4 M217 206 l8 -5 M283 189 l16 -6',1.2,'#4b453b98')
  stroke('M85 223 C103 271 299 272 316 224 M75 141 C83 191 317 199 326 139',2)
  for(const d of [-1,1]){
    const x=200+d*115
    oval(x,166,14,20,steel);oval(x,165,7,8,linen)
    cord('M'+(x+d*8)+' 162 l'+(d*24)+' -14 l'+(-d*9)+' -47',5,iron,false)
  }
  oval(200,129,130,42,linen,true)
  oval(200,129,123,35,steel,true)
  if(id==='cookpot')return
  oval(200,138,112,25,stew?'#cc874e':lake)
  if(snow){
    fill('M94 133 L108 96 122 101 146 71 164 77 183 46 216 51 240 78 269 80 306 135 Q258 164 92 136Z',linen)
    fill('M202 55 L225 103 218 122 244 110 278 137 306 135 270 80 240 78 215 51Z','#d8e7e8',true)
    stroke('M129 113 L155 90 173 105 M151 71 L163 84 M174 135 L215 117 M210 89 L189 107',1.6)
  }else if(stew){
    for(let i=0;i<14;i++)at(197+86*sin(i*4.4),133+14*cos(i*1.8),i*.41,.7+random()*.55,()=>{
      fill('M-13 -10 L14 -8 18 6 2 11 -17 4Z',i%3?umber:leaf,true,1.5)
    })
    at(306,88,.94,.87,()=>sprig(e))
    steam(e,141,92)
  }else{
    for(let i=0;i<42;i++)oval(195+91*cos(i*2.44),130+16*sin(i*7),2+random()*8,2+random()*4,linen,false,0,1.35)
    steam(e,145,99)
    at(308,63,.27,.81,()=>{
      oval(0,0,98,23,iron,true);oval(0,-8,90,18,linen,true)
      fill('M-20 -10 V-29 Q0 -41 20 -29 V-10 H11 V-21 H-11 V-10Z',steel)
    })
  }
  for(let j=0;j<5;j++)stroke('M'+(131+j*33)+' 288 l3 -11',2.4,rust)
}
function coals(e){
  for(let i=0;i<8;i++)e.at(88+i*32,233+sin(i*3)*8,.4*sin(i*2),.29,()=>stones(e,i%3?'charcoal':'resin'))
  for(let i=0;i<39;i++)e.stroke('M'+(65+e.random()*273)+' '+(238+e.random()*33)+' l-15 4',1)
}
function venison({fill,stroke,wash}){
  fill('M-124 9 Q-121 -69 -32 -70 C46 -70 127 -50 124 1 Q123 51 46 58 L-52 69 Q-124 75 -124 9Z',umber,true,3)
  fill('M-124 -3 C-125 -116 155 -72 121 0 Q105 32 23 28 Q-125 65 -124 -3Z',flax)
  fill('M-109 -12 Q-99 -60 -36 -59 C5 -53 131 -52 107 -3 Q75 6 33 17 Q-111 48 -109 -12Z',
    wash(-82,-62,16,34,umber,'#dc976b','#bd7256','#83452d'),true)
  stroke('M-74 -47 Q-21 -27 -28 13 M-46 -29 L-55 9 M34 -52 Q46 -24 79 -4',4,'#f6ddaf')
  stroke('M-109 32 Q-92 63 4 37 M-79 56 L-43 51',1.6)
}
function rabbit({fill,stroke,oval,at,wash}){
  fill('M-87 -29 C-51 -72 -7 -29 30 -48 Q106 -62 109 9 Q76 65 9 40 C-53 32 -118 71 -87 -29Z',
    wash(0,-48,8,48,umber,ochre,flax,bark,'#74442a'),true,3)
  for(const [x,y,a,k] of [[55,-9,-.72,1],[37,13,1.03,.96],[-61,-10,-2.47,.8],[-70,9,2.74,.71]]){
    at(x,y,a,k,()=>{
      fill('M0 -16 Q23 -42 55 -9 L95 -4 94 5 53 5 Q5 52 0 -16Z',wash(23,-26,25,24,bark,ochre,bark,umber),true)
      oval(95,-3,7,6,linen);oval(95,4,7,5,linen)
      stroke('M7 -10 Q21 -26 44 -8',3,flax)
    })
  }
  for(let i=0;i<5;i++)stroke('M'+(-46+i*15)+' -25 q17 15 2 43',2.7,umber)
}
function roast(e,id){
  const {at,cord,stroke}=e
  coals(e)
  if(id==='cookRabbit'){
    for(const x of [56,339]){
      cord('M'+x+' 233 l4 -106 -12 -41 M'+(x+4)+' 127 l20 -34',9,bark,false)
    }
    cord('M18 104 L384 133',9,ochre,false)
    at(197,116,.085,.91,()=>rabbit(e))
  }else{
    for(let i=0;i<10;i++)cord('M'+(61+i*27)+' 201 l44 -97',4,steel,false)
    cord('M58 199 H312 M104 109 H356',7,steel,false)
    at(207,130,-.12,1.09,()=>{
      venison(e)
      for(let j=0;j<6;j++)stroke('M'+(-92+j*33)+' -38 l-10 48',5,'#693c2a')
    })
    steam(e,171,74)
  }
}
function trout({fill,stroke,oval,random,wash},split){
  fill('M-81 -33 Q-70 -66 -38 -67 L-1 -34 M-65 33 L-44 63 3 37 M20 39 L30 67 66 38',ochre,true)
  fill('M-146 -9 L-194 -46 Q-175 1 -192 47 L-143 12 C-100 26 -1 66 110 35 Q161 31 185 3 L167 1 181 -6 C110 -61 14 -61 -146 -9Z',
    wash(0,-42,6,24,'#586960','#83977d',iron,'#d5a481',linen),true,3)
  fill('M-144 5 Q13 24 103 3 L158 5 183 4 Q166 24 105 34 C3 58 -85 24 -144 5Z',linen,true,1)
  stroke('M96 -40 Q138 -16 103 35 M111 -36 Q141 -10 118 27 M120 3 L168 1 M124 10 Q148 16 167 3',2)
  oval(147,-12,9,8,flax);oval(148,-13,4,5,pen)
  if(split){
    fill('M-123 0 Q-8 -52 95 -27 Q118 -5 89 24 Q7 48 -123 0Z','#d59b73',true)
    for(let i=0;i<19;i++){
      const x=91-i*10
      stroke('M'+x+' 0 q-30 -13 -24 -27 M'+x+' 0 q-33 13 -26 26',2,linen)
    }
    stroke('M90 0 H-119',4,flax)
  }else{
    for(let j=0;j<5;j++)for(let i=0;i<15;i++){
      const x=i*13-92,y=9*j-31+Math.max(0,-x*.2)
      if(random()>.67)oval(x,y,2.6,1.9,pen,false,0,1)
      else stroke('M'+x+' '+y+' q-10 4 1 7',1.3)
    }
    fill('M101 4 Q68 6 50 30 Q89 25 101 4Z',ochre,true)
  }
  for(let i=-3;i<=3;i++)stroke('M-147 1 L-178 '+i*10,1.3)
}
function fishPlate(e,salted){
  const {at,fill,stroke,random,oval}=e
  at(197,153,-.27,.92,()=>{
    if(salted){
      fill('M-180 -69 L177 -85 195 106 -155 107Z',flax,true)
      for(let i=0;i<5;i++)stroke('M'+(-172+i*74)+' -69 l18 170',1.4)
    }else{
      fill('M-176 -10 L-132 -45 98 -71 171 -41 202 36 125 110 -107 115 -182 69Z',steel,true)
      fill('M-176 -10 L-115 -59 119 -76 178 -30 161 44 65 84 -127 69 -182 43Z',iron,true)
      stroke('M-180 50 L-109 93 72 99 181 54 M131 89 L160 73',1.4)
    }
    trout(e,salted)
    if(salted)for(let i=0;i<90;i++)oval(-120+245*random(),-45+115*random(),2+2*random(),3,linen,false,0,1)
  })
  if(!salted)steam(e,153,81)
}
function jerky(e){
  const {at,stroke,fill,oval,cord,random}=e
  cord('M17 33 Q199 99 383 29',9)
  for(let i=0;i<6;i++)at(75+i*51,61-((i-2.5)**2)*2.3,sin(i*3.1+.8)*.12,.88+.16*cos(i*5),()=>{
    fill('M-14 11 L5 8 14 31 11 58 20 93 13 129 18 161 2 196 -11 199 -23 166 -12 138 -18 94 -11 65 -19 29Z',i%2?'#944e33':umber,2)
    for(let j=0;j<6;j++)stroke('M'+(random()*21-12)+' 25 q10 38 0 61 t3 93',1.3,j%2?pen:flax)
    oval(-4,21,5,4,pen)
    cord('M-4 20 C-29 3 3 -29 6 -5',4,iron,false)
  })
  steam(e,96,289)
}
function patch({fill,stroke,oval,cord,at,wash}){
  at(200,154,-.4,1,()=>{
    fill('M-158 -47 L164 -47 Q198 0 163 46 L-158 45Z',wash(0,-47,0,46,steel,iron,steel,'#42483f','#646456'),2)
    oval(-158,0,29,46,iron,true);oval(-158,0,19,34,'#494843',2)
    stroke('M-136 -34 H149 M-142 -27 H149',2,linen)
    for(let i=-4;i<=4;i++)cord('M'+(i*16)+' -48 q28 42 -3 95',14,iron,false)
    for(const x of [-104,86]){
      fill('M'+x+' -52 h21 q26 43 0 104 h-21 q27 -55 0 -104Z',linen,true)
      for(let j=0;j<6;j++)stroke('M'+(x+9+sin(j*.54)*4)+' '+(-30+j*11)+' h11',2.3)
      fill('M'+(x-2)+' -42 h35 v16 h-35Z',iron,true)
      oval(x,-34,6,8,flax);stroke('M'+(x-2)+' -38 l4 8',2)
    }
    cord('M-57 -48 Q-19 3 7 46 M-10 -47 Q3 5 44 47',6,bark)
    fill('M23 19 Q55 7 51 -45 L106 76 68 95Z',iron,true)
  })
  at(305,221,.18,.37,()=>{oval(0,0,137,92,iron,true);oval(0,-12,82,45,linen,true)})
}

// Workbench plates. The same small studies reappear on the materials list
// and beside the assembled objects, at the scale of the current impression.
const blued='#475458',enamel='#b43c27',pine='#3c624b'
function hinge({at,fill,stroke,oval,cord}){
  at(178,145,-.29,1,()=>{
    fill('M-135 -93 H119 L130 -84 V92 H-133Z',iron,true)
    for(const s of [-1,1])for(const y of [-54,52]){
      oval(s*81,y,18,18,steel);oval(s*81,y,11,11,linen)
    }
    for(let j=-2;j<=2;j++)cord('M0 '+(j*39-17)+' v34',26,j%2?iron:steel,false)
  })
  for(let i=0;i<2;i++)at(283+58*i,141,.19+.16*i,1,()=>{
    fill('M-5 -71 H6 L4 96 0 113 -5 96Z',iron,true)
    oval(0,-71,18,7,steel)
  })
}
function spring({at,oval,stroke},x,y,n,k){
  at(x,y,0,k,()=>{
    stroke('M-4 0 h'+(n*7+6),3,steel)
    for(let i=0;i<n;i++){
      oval(i*7,0,4,12,null,false,-.25,3)
      stroke('M'+(i*7-2)+' -10 l5 17',1.7,linen)
    }
  })
}
function mechanism(e){
  const {at,fill,stroke,oval,cord,wash}=e
  at(196,148,-.19,.95,()=>{
    fill('M-174 -109 L174 -103 181 107 -181 112Z','#b39964',true)
    stroke('M-165 -98 L165 -95 171 98 -171 103Z',4,flax)
    fill('M-151 -76 H73 L91 -62 H146 V-25 H75 L58 -13 H-153Z',wash(0,-79,0,-14,blued,iron,steel,blued),2)
    fill('M-109 -61 H40 V-33 H-109Z',blued)
    stroke('M-97 -53 H33 M-144 -70 H67',3,linen)
    for(const x of [79,114,137])cord('M'+x+' -64 v40',8,iron,false)
    for(const x of [-133,55])oval(x,-46,7,7,iron)
    spring(e,-141,28,20,1.3)
    cord('M63 10 L141 12 Q155 82 112 82 Q48 90 63 10Z',13,blued,false)
    cord('M91 12 Q81 47 107 57',9,steel,false)
    for(const x of [-140,-43])cord('M'+x+' 73 h69',9,blued,false)
  })
}
function powder(e){
  const {fill,stroke,oval,letter,wash,random}=e
  fill('M109 75 L125 58 263 57 288 71 283 244 265 258 123 256 107 242Z',wash(110,0,285,0,umber,'#e97942',enamel,rust),true)
  fill('M264 79 L289 70 284 244 265 258Z',rust,2)
  fill('M109 74 L131 52 263 51 288 71 265 82 129 82Z',steel,true)
  for(const y of [85,220]){
    fill('M109 '+y+' l155 3 22 -9 v21 l-23 9 -155 -5Z',blued,true)
    stroke('M117 '+(y+4)+' l142 3',1.7,iron)
  }
  fill('M201 61 V29 H265 V60 Q247 75 201 61Z',wash(199,0,264,0,ochre,linen,flax,bark),true)
  for(let i=0;i<13;i++)stroke('M'+(204+i*4.7)+' 34 v26',1.4)
  oval(233,29,32,9,flax);oval(233,29,24,6,ochre,false,0,1)
  fill('M121 115 L254 117 252 211 120 208Z',pen)
  stroke('M126 120 L249 122 247 206 125 203Z',1.3,flax)
  letter('SMOKELESS',187,139,22,linen,109)
  letter('POWDER',187,169,38,linen,112)
  letter('RIFLE   •   KEEP DRY',187,193,12,flax,106)
  // A little scatter on the bench, with the lacquered scoop laid beside it.
  for(let i=0;i<115;i++){
    const x=random()+random()-1,y=random()
    oval(86+x*68,256-y*(1-Math.abs(x))*38,1+random()*3,1.6,i%5?blued:iron,false,random()*3,.6)
  }
  fill('M256 250 L271 224 370 153 Q379 156 374 165 L288 240 274 262Z',bark,true)
  oval(245,253,44,20,ochre,true,-.28);oval(243,249,39,15,steel,true,-.28)
  for(let i=0;i<68;i++)oval(243+sin(i*13)*29,249+cos(i*5)*7-sin(i*13)*6,2,1,pen,false,i,1)
}
// Study a cartridge from its base upward. Spent cases have an open mouth,
// a shell has ribbed lacquer and the hunting and service rounds differ in
// profile, tip colour and the length of the shoulder.
function cartridge(e,id){
  const {fill,stroke,oval,wash}=e
  const shot=id==='ammo12g',short=id==='ammo45'||id==='ammo9',spent=id==='brass'
  const gilding=wash(-19,0,20,0,bark,flax,linen,ochre,'#986034')
  if(shot){
    fill('M-22 -4 L-24 -117 H24 L22 -4Z',wash(-23,0,23,0,rust,'#eb8054',enamel,rust),true)
    for(let i=-3;i<=3;i++)stroke('M'+(i*6)+' -111 v77',1.6,i<0?'#ffb17c':rust)
    oval(0,-117,24,7,enamel)
    for(let i=0;i<8;i++)stroke('M0 -117 l'+(22*sin(i*PI/4))+' '+(6*cos(i*PI/4)),1)
    fill('M-23 -32 Q0 -25 23 -32 V-5 L26 -3 V3 Q0 11 -26 3 V-3 L-23 -5Z',gilding,true)
  }else{
    const casing=id==='ammo762'?wash(-19,0,20,0,umber,'#edaf76','#bc744c',rust):gilding
    if(!spent){
      fill(short?'M-17 -50 V-70 Q-16 -96 0 -96 Q16 -96 17 -70 V-50Z':
        'M-10 -94 L-10 -121 Q-8 -141 0 -156 Q8 -141 10 -121 V-94Z',wash(-13,0,14,0,rust,'#f6bd87',umber,rust),true)
      if(id==='ammo556')fill('M-6 -139 L0 -156 6 -139 Q0 -136 -6 -139Z',pine)
      if(id==='ammo45')oval(0,-93,8,3,pen)
    }
    fill(short?'M-20 -3 V-63 Q0 -57 20 -63 V-3Z':
      'M-19 -3 L-17 -82 -11 -92 -11 -108 Q0 -104 11 -108 V-92 L17 -82 19 -3Z',casing,true)
    if(spent)oval(0,-108,11,4,pen)
    if(!short)stroke('M-16 -82 Q0 -76 16 -82 M-10 -93 Q0 -89 10 -93',1.2)
    stroke('M-10 -14 V-51',2.1,linen)
    fill('M-19 -10 Q0 -5 19 -10 L16 -5 20 -3 V3 Q0 10 -20 3 V-3 L-16 -5Z',casing)
  }
  stroke('M-19 -3 Q0 2 19 -3',1.3)
}
function cases(e){
  const {fill,at,cord,oval,wash}=e
  fill('M57 185 Q27 183 43 112 L59 53 Q118 16 233 50 L266 96 246 171 218 191Z',wash(0,45,0,190,leaf,steel,blued),true)
  fill('M48 108 L58 52 Q127 30 238 52 L252 107 Q171 137 48 108Z','#838365',true)
  fill('M118 42 H156 V135 H119Z',blued,true);oval(137,109,9,9,ochre)
  cord('M250 95 Q338 46 313 109 L262 181',6,flax)
  for(const [x,y,a,k] of [[265,189,.21,1],[333,205,-.23,1.1],[102,231,.24,.96],[129,259,1.1,1.06],[317,250,-1.12,.89]]){
    at(x,y,a,k,()=>cartridge(e,'brass'))
  }
}

function ammunition(e,id){
  const {at,fill,stroke,oval,wash,cord,letter}=e
  const round=(x,y,a,k)=>at(x,y,a,k,()=>cartridge(e,id))
  if(id==='ammo45'){
    // Cutaway corner of the sleeve, with a separate end-on headstamp.
    fill('M44 106 L104 58 272 62 214 110Z',flax,true)
    fill('M214 110 L272 62 271 149 214 203Z',bark,2)
    fill('M44 106 L214 110 214 203 44 201Z',wash(48,111,211,194,flax,ochre,bark),true)
    fill('M44 179 L214 181 271 132 V150 L214 204 44 202Z',pen)
    fill('M133 107 L178 72 258 74 215 110Z',blued)
    for(let j=0;j<2;j++)for(let i=0;i<3;i++){
      const x=187+i*24-j*18,y=76+j*17
      oval(x,y,12,9,ochre);oval(x,y-2,8,6,umber);oval(x,y-3,4,3,pen)
    }
    stroke('M57 118 L201 120 M57 170 L202 172',1.8)
    letter('.45 ACP',131,146,52,pen,140)
    letter('SERVICE   /   PISTOL',130,191,13,linen,128)
    oval(134,239,29,29,ochre);oval(134,239,24,24,flax)
    oval(134,239,12,12,bark);oval(134,239,9,9,iron)
    letter('45',134,222,11,pen,21);letter('ACP',134,257,11,pen,25)
    round(263,221,.045,1.05);round(323,236,-.07,1.22)
  }else if(id==='ammo9'){
    const navy='#385673'
    fill('M27 126 L99 75 287 83 225 128Z','#7294ab',true)
    fill('M221 127 L287 83 286 161 222 204Z',navy,2)
    fill('M196 194 L270 146 367 150 296 206Z',steel,true)
    for(let i=0;i<4;i++)round(247+i*24,182,-.04,.62)
    fill('M217 182 H337 L367 157 V183 L335 206 H217Z',iron,true)
    fill('M27 125 L225 127 V206 L28 202Z',wash(30,122,128,214,navy,'#273c58'),true)
    fill('M42 202 V126 L112 76 138 77 71 126 V202Z',iron,true)
    stroke('M77 201 V127 L146 78 M88 185 H211',2,linen)
    letter('9mm',150,156,62,linen,119);letter('9 × 19    ·    FMJ',151,195,13,linen,119)
    round(220,247,1.51,1.25)
  }else if(id==='ammo12g'){
    fill('M52 64 L94 35 252 44 216 74Z','#db7351',true)
    fill('M215 73 L252 44 252 193 214 226Z',rust,2)
    fill('M52 64 L216 73 215 226 54 218Z',wash(49,65,205,224,'#d95d39',enamel,rust),true)
    fill('M53 113 L216 119 251 90 V165 L215 192 53 186Z',linen,true)
    stroke('M52 81 L216 89 251 60 M215 118 V192 M53 209 L214 217',2)
    stroke('M59 84 L205 92 M62 200 L205 205',1.4,flax)
    at(135,151,.045,1,()=>{
      letter('NORTH SOUND',0,-48,21,linen,142);letter('12 GA',0,0,64,rust,142)
      letter('00   •   BUCKSHOT',0,58,15,linen,138)
    })
    round(269,204,.02,.92);round(327,240,-.06,1.05);round(117,248,1.45,1.09)
  }else if(id==='ammo762'){
    fill('M44 91 Q45 81 62 76 L123 47 Q137 41 158 43 L358 51 Q375 53 370 74 L364 147 313 182 Q309 188 292 189 L51 177 Q39 174 40 162Z',pine,2)
    fill('M49 90 Q40 78 72 72 L131 46 Q140 42 156 43 L359 50 Q382 53 363 67 L305 101Z',leaf,true)
    fill('M43 88 L308 99 307 186 42 175Z','#596039',true)
    stroke('M45 97 L306 109 370 67 M44 169 L307 179 363 142',3,flax)
    for(const [x,y] of [[74,91],[261,97]])at(x,y,.04,1,()=>{
      fill('M-13 83 V0 L58 -49 H84 L13 0 V83Z',bark,true)
      for(const j of [-5,5])cord('M'+j+' 84 V0 l70 -48',5,flax)
    })
    oval(188,67,22,9,iron);oval(188,67,14,5,pine);cord('M210 67 l38 2',6,iron,false)
    at(168,140,.04,1,()=>{
      letter('7.62×39',0,-4,48,'#ffdc78',143)
      letter('36  –  74',0,24,13,flax,93)
    })
    for(let i=0;i<3;i++)round(58+i*62,205+i*29,1.53-i*.078,1.02)
  }else if(id==='ammo556'){
    fill('M43 93 L211 93 246 69 V206 L207 236 H43Z',pine,2)
    fill('M43 94 H210 V236 H43Z',wash(46,102,204,225,leaf,'#505932'),true)
    fill('M38 82 L73 56 H251 L215 83Z',leaf,true)
    fill('M38 82 H215 L251 56 V80 L215 108 H38Z','#465737',true)
    cord('M105 67 V39 Q105 26 116 26 H165 Q178 26 178 40 V67',8,steel,false)
    cord('M115 26 H166',13,blued,false)
    fill('M222 103 L241 89 243 149 223 164Z',iron,true)
    stroke('M52 118 V223 H200 V118 M38 89 H213 L248 64',1.7,flax)
    letter('N A T O     /     M855',126,139,16,linen,132)
    letter('5.56',126,177,65,'#ffe47c',132)
    letter('5.56 × 45 mm',126,211,16,linen,132)
    for(let i=0;i<4;i++)round(250+i*33,237-i*3,.07,.85)
    fill('M229 221 L366 207 369 236 230 249Z',iron,true)
    stroke('M239 228 L360 216 M240 239 L362 226',1.8)
  }else{
    fill('M74 70 L333 67 344 180 66 181Z',pine,true)
    fill('M83 78 L324 77 332 168 76 173Z',linen,true)
    fill('M37 198 L67 168 346 167 370 197 V249 H38Z',pine,2)
    for(let i=0;i<5;i++){
      const x=87+i*57
      oval(x,189,26,10,pen);round(x,187,0,1.03)
    }
    fill('M38 197 H369 V252 H38Z',wash(40,195,40,253,pine,'#254738'),true)
    fill('M72 201 H335 V247 H72Z',linen)
    letter('.308 WIN',204,223,48,pine,201)
    for(const x of [57,352])at(x,230,0,1,()=>fill('M0 -21 L-8 -6 H-4 L-11 5 H-2 V11 H2 V5 H11 L4 -6 H8Z',flax))
  }
}

// Separate the moving piece from each side elevation, as in the notebook
// on the bench. The dotted register lines stay much lighter than the nib.
function elevation(e,id){
  const {fill,stroke,oval,at,cord,letter,wash}=e
  const body=wash(0,108,0,160,iron,steel,blued,'#303b3c')
  const timber=wash(0,125,0,187,ochre,bark,umber,'#783e29')
  const rod=(d,w,c=steel)=>cord(d,w,c,false)
  function register(x,y,length){
    for(let i=0;i<length;i+=7)stroke('M'+x+' '+(y+i)+' v3',1.1,'#805e48')
  }
  function guard(x,y,k){
    at(x,y,0,k,()=>{
      stroke('M-20 0 Q-18 18 -11 18 H12 Q20 18 20 0',3.4)
      stroke('M-3 0 Q-6 10 2 12',3)
    })
  }
  function pins(points){
    for(const [x,y] of points){
      oval(x,y,2.7,2.7,iron,false,0,1.35)
      stroke('M'+(x-1.2)+' '+(y+1)+' l2.5 -2',.9)
    }
  }
  function bolt(x,y,k){
    at(x,y,0,k,()=>{
      fill('M-48 -8 H15 L22 -4 H49 V5 H21 L17 9 H-49Z',iron,true)
      fill('M-52 -10 H-39 V10 H-52Z',blued,true)
      stroke('M-32 3 H10 M33 -4 V5 M42 -4 V5',1.6)
      stroke('M-37 -5 H9',1.6,linen)
      pins([[-27,0],[16,0]])
    })
  }
  if(id==='usp'){
    // The detached slide leaves the hooked guard and grip visible below.
    fill('M89 62 L102 48 H314 L330 58 V101 H91Z',wash(0,49,0,102,iron,steel,blued),true)
    fill('M91 87 H330 V101 H91Z',blued,true)
    fill('M162 52 H231 V70 H157Z',pen)
    stroke('M167 58 H226 M138 82 H320',2,iron)
    fill('M104 48 V39 H124 L129 48Z M305 48 V40 H315 V48Z',blued)
    for(let i=0;i<8;i++)stroke('M'+(99+i*5)+' 80 l6 -21',2)
    letter('USP    .45',272,69,14,linen,74)
    register(98,107,53);register(325,107,52)
    rod('M207 142 H309',5,iron);spring(e,211,142,18,.75)
    fill('M77 156 L98 147 119 163 H313 V188 H226 L208 200 H157 L135 268 64 265 L91 191 85 176 70 173Z',steel,true)
    fill('M102 194 L145 198 126 259 74 258Z',blued,2)
    fill('M62 260 L134 264 137 275 58 272Z',blued,true)
    stroke('M96 169 H303 M232 180 H309 M101 202 L85 249',1.6,iron)
    stroke('M156 195 Q151 222 168 224 H218 L226 188 M181 197 Q171 211 192 215',5)
    rod('M130 178 H172',6,blued)
    pins([[108,178],[153,177],[202,185]])
    return
  }
  const hunting=id==='scout',pump=id==='shotgun',ak=id==='ak',smg=id==='mp5'
  if(hunting||pump||ak){
    fill('M20 139 Q48 138 77 132 L97 137 133 129 147 151 Q120 151 100 162 L92 155 Q74 159 60 172 L22 186Z',timber,true)
    fill('M17 138 L24 137 26 186 18 188Z',blued,true)
    stroke('M30 149 Q49 148 78 141 L94 144 M31 155 Q71 146 80 148 M35 170 Q51 165 58 156',1.2,'#78452e')
    oval(50,154,10,3,null,false,-.3,1.1)
  }
  if(hunting||pump){
    rod('M190 135 H372',pump?10:7,blued)
    fill('M125 123 H225 L232 140 225 155 H133 L115 142Z',body,true)
    fill('M159 129 H214 V140 H153Z',pen)
    stroke('M164 132 H208',1.7,iron)
    pins([[138,138],[147,148],[218,147]])
    guard(159,155,.75)
    if(pump){
      rod('M228 151 H352',8,steel)
      fill('M244 139 H320 V162 H244Z',timber,true)
      for(let j=0;j<11;j++)stroke('M'+(250+j*6)+' 142 v18',2)
      fill('M183 155 H220 L228 206 187 208Z',blued,2)
      stroke('M190 164 L193 199 M197 164 L200 199 M204 164 L207 199 M211 164 L214 199',1.8,iron)
      stroke('M373 130 V140 M365 128 l-3 -6',3)
      rod('M199 86 H306',4,iron)
      bolt(165,86,.74);register(132,97,23);register(302,93,29)
    }else{
      fill('M90 149 Q108 134 129 141 L146 148 H308 Q304 164 262 164 L134 161 Q127 170 102 172Z',timber,true)
      stroke('M158 155 Q241 159 290 154',1.3)
      fill('M186 162 H222 L219 181 H188Z',blued,true)
      // Bell, eyepiece, capped turrets and two rings.
      fill('M111 92 H145 L157 98 H226 L247 89 H267 V116 H247 L226 109 H157 L145 115 H111Z',body,true)
      for(const x of [162,216])fill('M'+x+' 95 h9 v28 h-9Z',steel,true)
      rod('M190 93 V85',10,blued);oval(190,104,7,7,steel,true)
      stroke('M116 93 V114 M120 93 V114 M259 90 V114 M263 90 V114',1.8)
      rod('M149 137 l-15 20',4,iron);oval(132,160,6,5,blued)
      bolt(180,53,.94);register(153,66,21);register(212,66,22)
    }
    return
  }
  // Service long arms. A curved box magazine, a narrow double column, and
  // a ribbed straight well give the three silhouettes different weight.
  if(ak){
    rod('M207 131 H372',7,blued)
    fill('M135 130 L144 108 209 107 222 114 227 130Z',body,true)
    fill('M124 125 H231 V151 L196 157 H124Z',body,true)
    fill('M121 153 H153 L138 207 112 201 122 183 125 163Z',timber,2)
    fill('M190 153 H226 Q225 190 263 205 L247 235 Q190 214 190 153Z',blued,true)
    for(let i=0;i<4;i++)stroke('M'+(196+i*7)+' 159 q4 '+(43-4*i)+' '+(50-3.5*i)+' '+(67-i*6),1.6,iron)
    stroke('M193 164 H224 M241 231 L259 202',2.4)
    rod('M228 111 H294 L314 131',7,steel)
    fill('M222 105 H269 Q285 108 283 121 H222Z M226 125 H294 L286 150 H232Z',timber,true)
    stroke('M239 135 L276 134 M238 141 H264 M229 113 H264',1.6,rust)
    fill('M345 127 L356 104 H362 V135 H342Z',blued,true)
    rod('M362 131 H378',11,steel)
    stroke('M148 119 H209 M151 140 L208 128 L213 132 151 145Z',1.8,iron)
    pins([[134,134],[148,138],[167,148],[211,137],[220,137]])
    guard(168,155,.93)
    bolt(171,66,.88);rod('M216 66 H304',4,iron);register(134,81,35);register(286,75,27)
  }else if(smg){
    rod('M30 134 H153',9,steel)
    fill('M24 111 L41 113 47 155 41 191 26 193 30 154Z',blued,true)
    fill('M100 113 H261 L283 145 241 155 H106Z',body,true)
    fill('M127 148 H172 L162 165 145 223 109 213 119 194 131 158Z',blued,2)
    fill('M212 152 H237 Q238 203 270 228 L248 247 Q217 217 212 152Z',steel,true)
    stroke('M220 161 Q221 205 248 236 M230 161 Q234 200 257 225',2,blued)
    rod('M238 131 H365',9,blued);rod('M249 113 H328',6,steel)
    fill('M251 120 L325 124 317 151 245 165Z',blued,2)
    stroke('M258 127 H312 M254 154 L302 145 M109 125 H221 M110 131 H205',1.6,iron)
    oval(328,109,10,10,null,false,0,3);rod('M329 119 V132',6)
    rod('M114 114 V103',11,blued);rod('M266 112 v-9 l-10 -1',4)
    pins([[117,142],[161,147],[237,140],[307,134]])
    guard(190,155,1.03)
    bolt(146,75,.78);spring(e,194,75,20,.78);register(121,88,18);register(292,87,17)
  }else{
    rod('M34 127 H152',14,steel)
    fill('M20 114 H105 V140 L75 148 29 192 21 191Z',blued,2)
    fill('M30 148 L69 146 32 176Z',iron,true)
    stroke('M17 112 L19 192 M27 127 H88',3)
    fill('M125 110 H230 L241 141 228 166 197 165 190 152 130 151Z',body,true)
    fill('M139 150 H169 L143 213 116 203 132 164Z',blued,2)
    fill('M197 163 H226 L239 222 205 230Z',steel,true)
    for(const x of [202,209,216,223])stroke('M'+x+' 171 l9 45',1.6,blued)
    fill('M140 111 L149 89 H206 L221 111 H211 L201 98 H155 L151 111Z',blued,true)
    rod('M226 129 H375',7,blued);rod('M364 129 H381',10,steel)
    fill('M229 115 L301 118 V140 L229 145Z',blued,true)
    for(let i=0;i<11;i++)rod('M'+(235+i*6)+' 119 v20',2.4,steel)
    stroke('M300 128 L309 101 324 128Z M310 101 V96',3.4)
    fill('M165 119 H211 V129 H165Z',pen)
    stroke('M168 122 H205 M141 136 H172',1.7,iron)
    pins([[134,124],[150,144],[183,141],[221,135]])
    guard(176,152,.84)
    bolt(195,58,.9);register(151,70,15);register(229,71,34)
  }
}

function ingredient(e,id){
  const {fill,stroke,oval,at}=e
  switch(id){
    case 'resin':case 'salt':case 'charcoal':stones(e,id);break
    case 'cloth':gauze(e);break
    case 'herbs':at(0,20,.48,1.19,()=>sprig(e));break
    case 'fiber':
      for(let j=-6;j<=6;j++)
        stroke('M'+(-102+4*j)+' '+(98+j*4)+' Q'+(j*12)+' 34 '+(114+6*j)+' '+(-99+5*j),5,j%2?bark:leaf)
      for(let i=0;i<4;i++)e.cord('M'+(-36+i*6)+' 1 l48 41',8,flax)
      break
    case 'feather':at(85,-87,-.73,2.08,()=>vane(e,-1));break
    case 'hide':
      fill('M-48 -105 L0 -76 54 -105 120 -61 74 -8 88 48 136 75 67 114 -5 85 -79 111 -134 62 -90 17 -87 -22 -131 -74Z',ochre,true)
      stroke('M-90 -68 Q-56 -25 -62 37 M-6 -53 L13 57 M70 76 Q42 42 54 -9',4)
      break
    case 'fish':at(0,0,-.42,.99,()=>trout(e,false));break
    case 'venison':at(0,0,-.21,1.19,()=>venison(e));break
    case 'rabbit':at(0,0,-.15,.95,()=>rabbit(e));break
    case 'cleanWater':case 'dirtyWater':bottle(e,id==='cleanWater');break
    case 'purifyTab':
      at(-10,-7,.27,1,()=>{
        fill('M-72 -112 H72 V112 H-72Z',iron,true)
        for(const x of [-33,33])for(const y of [-68,0,68]){
          oval(x,y,28,28,steel);oval(x-3,y-4,24,24,linen)
          stroke('M'+(x-16)+' '+(y-17)+' l26 24',2)
        }
      })
      break
    case 'metal':
      for(let i=0;i<3;i++)at(0,i*38-32,-.43,1,()=>{
        fill('M-127 -38 H106 L136 15 131 29 H-99Z',iron,true)
        fill('M-127 -38 L-95 15 H136 V30 H-95 L-127 -21Z',steel,true)
        oval(-75,-10,13,8,pen);oval(84,-10,13,8,pen)
      })
      break
  }
}
let drawingBoard
function drawing(paper,id,cx,cy,w,h){
  // Pull the whole illustration as one impression. Multiplying every
  // stroke separately would show the grill through the roast and turn
  // the overlapping strands on the coil black.
  if(!drawingBoard){
    drawingBoard=document.createElement('canvas')
    drawingBoard.width=1200;drawingBoard.height=900
  }
  const g=drawingBoard.getContext('2d'),scale=Math.min(w/400,h/300),k=Math.min(3,Math.ceil(2*scale))
  g.clearRect(0,0,400*k+3,300*k+3);g.save();g.scale(k,k)
  g.lineCap='round';g.lineJoin='round'
  const e=engraver(g,w<250)
  switch(id){
    case 'twine':case 'wire':case 'rope':coil(e,id);break
    case 'torch':torch(e);break
    case 'bandage':case 'tape':bandage(e,id==='tape');break
    case 'poultice':dressing(e);break
    case 'bow':bow(e);break
    case 'arrow':arrows(e);break
    case 'snare':trap(e);break
    case 'fishingRod':rod(e);break
    case 'hideWrap':cloak(e);break
    case 'filterWater':filter(e);break
    case 'cookpot':case 'boilWater':case 'meltSnow':case 'stew':pot(e,id);break
    case 'cookVenison':case 'cookRabbit':roast(e,id);break
    case 'cookFish':case 'saltedFish':fishPlate(e,id==='saltedFish');break
    case 'jerky':jerky(e);break
    case 'repairKit':case 'parts':patch(e);break
    case 'hardware':hinge(e);break
    case 'gunParts':mechanism(e);break
    case 'brass':cases(e);break
    case 'gunpowder':powder(e);break
    case 'ammo45':case 'ammo9':case 'ammo12g':case 'ammo762':case 'ammo556':case 'ammo308':ammunition(e,id);break
    case 'usp':case 'shotgun':case 'scout':case 'mp5':case 'ak':case 'carbine':elevation(e,id);break
    default:e.at(200,150,0,1,()=>ingredient(e,id))
  }
  g.restore()
  paper.save();paper.globalCompositeOperation='multiply';paper.globalAlpha=.93
  paper.drawImage(drawingBoard,0,0,400*k,300*k,cx-200*scale,cy-150*scale,400*scale,300*scale)
  paper.restore()
}
// Tip positions in drawing coordinates, in catalog order. The lower tip
// takes its leader from the foot of the page to avoid crossing the subject.
const tips={
  twine:[[92,118],[248,54],[369,191]],torch:[[300,49],[95,231],[232,143]],
  bandage:[[64,218],[274,132],[177,80]],poultice:[[318,82],[124,99],[145,191]],
  bow:[[365,65],[163,92],[248,144]],arrow:[[63,221],[349,63],[207,144]],
  snare:[[81,84],[299,119],[295,251]],fishingRod:[[321,254],[289,52],[345,53]],
  hideWrap:[[142,70],[206,101],[268,255]],filterWater:[[149,84],[131,174],[294,71]],
  boilWater:[[147,119],[328,63],[254,201]],meltSnow:[[179,60],[113,140],[258,202]],
  cookVenison:[[132,239],[162,104],[295,111]],cookRabbit:[[48,106],[282,85],[246,160]],
  cookFish:[[102,203],[278,215],[273,120]],jerky:[[79,111],[130,249],[335,122]],
  stew:[[131,134],[322,67],[249,244]],saltedFish:[[124,168],[236,135],[292,210]],
  repairKit:[[65,180],[183,104],[266,132]],
  gunpowder:[[81,237],[133,91],[237,41]],load45:[[134,239],[268,155],[317,144]],
  load9:[[270,166],[123,98],[335,239]],load12g:[[157,244],[184,80],[320,118]],
  load762:[[65,205],[211,258],[291,241]],load556:[[289,140],[116,98],[337,224]],
  load308:[[144,147],[258,63],[352,226]],
  craftUsp:[[134,86],[263,146],[105,246]],craftShotgun:[[265,138],[83,159],[202,196]],
  craftScout:[[211,53],[310,136],[201,174]],craftMp5:[[162,127],[247,76],[254,219]],
  craftAk:[[148,138],[273,113],[237,220]],craftCarbine:[[230,124],[307,108],[225,210]]
}
const number=i=>String(i).padStart(2,'0')
const folio=id=>number(recipes.findIndex(r=>r.id===id)+1)
function grid(g,images,page){
  const slots=page?.slots??recipeSlots
  const tabs=page?.tabs??[]
  g.font='600 34px "Barlow Condensed", sans-serif'
  const typeSize=Math.min(34,...tabs.map(t=>34*(t.w-12)/g.measureText(t.name).width))
  for(const {x,y,w,h,name,category} of tabs){
    const current=category===page.category,color=current?rust:ink
    if(x>tabs[0].x)line(g,x-3,y+7,x-3,y+h-8,rule,1.6)
    if(current){
      g.fillStyle='#9c452421';g.fillRect(x,y,w,h)
      line(g,x+4,y+h-3,x+w-6,y+h-4,rust,4)
    }
    text(g,name,x+w/2,y+h*.48,typeSize,color,'center',w-12)
  }
  for(const {x,y,w,h,recipe:id} of slots){
    // Empty leaves stay blank apart from the printer's registration marks.
    if(!id){
      for(const a of [x,x+w])for(const b of [y,y+h]){
        line(g,a,b,a+(a===x?34:-34),b,rule,2);line(g,a,b,a,b+(b===y?34:-34),rule,2)
      }
      continue
    }
    g.strokeStyle=green;g.lineWidth=3;g.strokeRect(x,y,w,h)
    g.fillStyle='#fff9dc49';g.fillRect(x+4,y+4,w-8,h-8)
    text(g,folio(id),x+25,y+41,40,green)
    illustration(g,images,id,x+w/2,y+218,w-84,376)
    line(g,x+21,y+h-94,x+w-21,y+h-94,rule,2)
    text(g,recipeById.get(id).name,x+28,y+h-46,54,ink,'left',w-129,'Georgia')
    const mid=y+h-46,end=x+w-35
    line(g,end-50,mid,end,mid,green,5)
    for(const dir of [-1,1])line(g,end-20,mid+dir*19,end,mid,green,5)
  }
  if(!slots.some(a=>a.recipe)){
    text(g,'No entries yet',707,660,76,ink,'center',1000,'Georgia')
    text(g,'Gather materials or read field notes to learn new recipes.',707,778,47,green,'center',1090)
  }
}

function specimen(g,images,r){
  const {id,notes}=r
  if(id==='wood'||id==='axe'){
    illustration(g,images,id,702,792,1084,1076)
    const anchors=id==='wood'?[[165,481,522,654,603],[1256,968,1013,913,895],[1063,1229,836,517,1199]]:
      [[1245,497,965,742,646],[189,905,383,459,788],[406,1215,742,991,1142]]
    anchors.forEach((a,i)=>note(g,notes[i],...a))
    return
  }
  illustration(g,images,id,702,790,1080,810)
  const leaders=tips[id].map(([x,y],i)=>({x:162+x*2.7,y:385+y*2.7,str:notes[i]}))
  leaders.sort((a,b)=>b.y-a.y)
  const [bottom,...top]=leaders
  top.sort((a,b)=>a.x-b.x)
  for(const [i,{x,y,str}] of [...top,bottom].entries()){
    const lower=i===2,left=lower?x>702:i===0
    g.font='italic 43px Georgia, serif'
    const length=Math.min(536,g.measureText(str).width+11)
    const start=left?128:1277,elbow=start+(left?length:-length)
    note(g,str,start,lower?1282:352,elbow,x,y)
  }
}

function badges(g,list){
  let x=1439
  for(const [name,ok] of list){
    const c=ok?green:rust,w=name==='WORKBENCH'?352:210
    g.save();g.translate(x,500);g.rotate(x===1439?-.027:.013)
    g.strokeStyle=c;g.lineWidth=3.5;g.strokeRect(0,0,w,62)
    g.lineWidth=1;g.strokeRect(6,6,w-12,50)
    text(g,'NEEDS '+name,w/2,32,36,c,'center',w-20)
    g.restore();x+=w+18
  }
}
function requirements(s,r,rows){
  if(!r||!(r.needsFire||r.needsWorkbench||r.needsSnow||r.needsTool==='cookpot'))return []
  const env=s.craftContext?.()??{},list=[]
  if(r.needsFire)list.push(['FIRE',!!env.nearFire])
  if(r.needsWorkbench)list.push(['WORKBENCH',!!env.nearWorkbench])
  if(r.needsSnow)list.push(['SNOW',env.snowCover>snowNeeded])
  if(r.needsTool==='cookpot')list.push(['POT',rows.some(row=>row.tool&&row.have)])
  return list
}
function onHand(s,page){
  const ids=new Set()
  for(const slot of page.slots){
    if(!slot.recipe)continue
    const r=recipeById.get(slot.recipe)
    for(const list of [r.ingredients,...r.altIngredients??[]])for(const id of Object.keys(list))ids.add(id)
    if(r.needsTool)ids.add(r.needsTool)
  }
  return [...ids].map(id=>({id,name:id==='axe'?'Axes':goods[id].name,have:id==='log'?logCount(s):
    id==='axe'?s.bag.count('axe')+s.bag.count('hatchet')+s.bag.count('modernAxe'):s.bag.count(id)}))
}
function materials(g,images,r,rows,needs,yieldCount){
  const left=1441,right=2168
  if(r){
    text(g,r.name,left,311,88,ink,'left',741,'Georgia')
    const summary=r.id==='wood'?'One log yields '+yieldCount+' planks.':r.summary
    g.font='600 41px Barlow, sans-serif'
    const lines=['']
    for(const word of summary.split(' ')){
      const str=(lines.at(-1)+' '+word).trim()
      if(lines.length===1&&g.measureText(str).width>730)lines.push(word)
      else lines[lines.length-1]=str
    }
    for(const [i,str] of lines.entries())text(g,str,left,(lines.length===1?423:399)+i*49,41,ink,'left',734,'Barlow')
    if(needs.length)badges(g,needs)
    else text(g,'YIELD   × '+yieldCount+'      /      '+r.time+' SEC',left,530,38,green)
  }else{
    text(g,'On hand',left,322,96,ink,'left',727,'Georgia')
    if(!rows.length){
      text(g,'No materials listed.',left,473,47,green)
      return
    }
  }
  const top=r?652:475
  text(g,r?r.needsTool?'MATERIALS & TOOL':'MATERIALS':'PACK & SHOULDER',left,top-42,40,rust)
  text(g,r?'HAVE  /  NEED':'COUNT',right,top-42,38,rust,'right')
  line(g,left,top,right,top,rule,3)
  for(const {id,name,tool,y,pitch} of rows){
    const photo=tool&&r?.needsTool==='axe'?'axe':id
    illustration(g,images,photo,1510,y,Math.min(159,pitch*1.17),pitch*.87)
    const subtitle=tool?'Reusable tool':id==='log'?'Pack or shoulder':id==='stick'?'Dry and forked':id==='rock'?'Pale quartz vein':''
    const caption=r&&pitch>=146&&subtitle
    text(g,name,1615,y-(caption?26:0),Math.min(55,pitch*.48),ink,'left',r?284:393)
    if(caption)text(g,subtitle,1616,y+35,35,green,'left',291)
    line(g,left,y+pitch/2,right,y+pitch/2,rule,2)
  }
}
function manual(g,images,grain,{page,r,rows,needs,yieldCount,found}){
  const wash=g.createRadialGradient(1030,690,200,1088,750,1450)
  wash.addColorStop(0,'#f6edd2');wash.addColorStop(.86,'#e4d7b6');wash.addColorStop(1,'#c4ab80')
  g.fillStyle=wash;g.fillRect(0,0,W,H)
  g.strokeStyle=ink;g.lineWidth=3;g.strokeRect(46,44,2212,1448)
  line(g,46,203,2258,203,ink,4);line(g,46,215,2258,215,ink)
  line(g,46,1364,2258,1364,ink,3);line(g,1350,215,1350,1364,rule,3)
  stamp(g,151,124,ink)
  text(g,'FIELD CRAFTING',239,119,90,ink,'left',570)
  text(g,'BLACKPINE   /   SURVIVAL MANUAL',1817,125,41,ink,'right',531)
  if(page){
    text(g,found+' DISCOVERED   /   '+(recipes.length-found)+' UNKNOWN',1043,125,34,green,'center',402)
    line(g,1867,82,1867,166,ink,3)
    const tab=recipeCategories.find(c=>c.id===page.category)
    text(g,r?'PLATE   '+folio(r.id):tab.name,2058,124,46,rust,'center',345)
  }
  for(let x=104;x<1330;x+=54)line(g,x,266,x,1330,'#4a756223',1.6)
  for(let y=271;y<=1330;y+=54)line(g,104,y,1292,y,'#4a756223',1.6)
  if(r)specimen(g,images,r)
  else grid(g,images,page)
  if(page)materials(g,images,r,rows,needs,yieldCount)
  else for(const [i,id] of ['stick','rock','log'].entries())illustration(g,images,id,1805,404+i*360,333,314)
  g.drawImage(grain,0,0)
}

function tally(g,rows,index){
  for(const {have,need,y} of rows){
    if(index){text(g,String(have),2157,y,53,ink,'right',188);continue}
    const ok=have>=need,c=ok?green:rust
    text(g,have+'  /  '+need,2090,y,52,c,'right',165)
    if(ok){
      line(g,2114,y,2130,y+15,c,8);line(g,2130,y+15,2161,y-24,c,8)
    }else line(g,2122,y,2157,y,c,7)
  }
}
const progressWords={
  axe:['Shaping handle','Fitting stone','Binding head'],wood:['Scoring bark','Splitting log','Trimming edges'],
  twine:'Twisting fiber',torch:'Wrapping wick',bandage:'Rolling cloth',poultice:'Grinding herbs',
  bow:'Bending stave',arrow:'Fletching arrows',snare:'Setting trigger',fishingRod:'Tying line',hideWrap:'Lacing hides',
  filterWater:'Filtering water',boilWater:'Boiling water',meltSnow:'Melting snow',cookVenison:'Roasting venison',
  cookRabbit:'Turning spit',cookFish:'Grilling fish',stew:'Simmering stew',saltedFish:'Packing in salt',
  jerky:'Smoking meat',repairKit:'Binding patch',gunpowder:'Packing powder',
  load45:'Loading .45 ACP',load9:'Loading 9×19mm',load12g:'Packing shotshells',
  load762:'Loading 7.62×39mm',load556:'Loading 5.56×45mm',load308:'Loading .308 Win',
  craftUsp:'Fitting slide',craftShotgun:'Fitting stock',craftScout:'Fitting bolt',
  craftMp5:'Fitting spring',craftAk:'Setting rivets',craftCarbine:'Fitting barrel'
}
function actionInk(g,r,choice,progress,status,tool,focus){
  const {x,y,w,h}=craftButton,mid=y+h/2
  if(progress!=null){
    const stages=progressWords[r.id],percent=Math.floor(progress*100)
    g.fillStyle=ink;g.fillRect(x,y,w,h)
    g.fillStyle='#deb063';g.fillRect(x,y+h-13,w*progress,13)
    text(g,Array.isArray(stages)?stages[Math.min(2,Math.floor(progress*3))]:stages,x+40,mid-5,55,cream,'left',w-254)
    text(g,percent+'%',x+w-70,mid-5,49,cream,'right')
  }else if(!r&&choice||r&&(status==='ready'||status==='owned'&&r.id==='axe')){
    g.fillStyle=focus?green:ink;g.fillRect(x,y,w,h)
    g.strokeStyle='#ecd9a477';g.lineWidth=2;g.strokeRect(x+9,y+9,w-18,h-18)
    const label=!r?choice.name:r.id==='wood'?'Split log':r.id==='axe'?tool?'Equip '+goods[tool].name:'Craft & equip':
      r.category==='food'||r.category==='arms'&&r.id!=='gunpowder'?r.name:'Craft '+r.name.toLowerCase()
    text(g,label,x+47,mid,61,cream,'left',408)
    text(g,'[Enter]',x+w-72,mid,43,cream,'right')
  }else{
    g.fillStyle='#6959391e';g.fillRect(x,y,w,h)
    g.lineWidth=3;g.strokeStyle=rule;g.strokeRect(x,y,w,h)
    const message=!r?'No recipes recorded':{
      missing:r.id==='wood'?'Need a pine log':'Missing materials',tool:r.needsTool==='axe'?'Need an axe':'Need '+goods[r.needsTool]?.name.toLowerCase(),
      fire:'Stand beside a fire',workbench:'Stand at a workbench',snow:'Find clean snow',
      full:'Free a slot in your pack',owned:r.gun?'Already on your rig':'Already in your pack',equipped:'Already equipped',loaded:'Put down your logs first'
    }[status]
    text(g,message,x+w/2,mid,51,rust,'center',w-102)
  }
}
function footerInk(g,page,r,hover,status,stock,rows,yieldCount){
  const working=page.progress!=null
  if(!r){
    const turn=page.leaves>1
    if(turn){
      for(const a of [prevButton,nextButton]){
        const c=hover===a?rust:ink,x=a.x+a.w/2
        text(g,a.turn<0?'‹ Prev':'Next ›',x,1424,47,c,'center',a.w-12)
      }
      line(g,248,1394,248,1454,rule,2)
      text(g,'Page '+(page.leaf+1)+' of '+page.leaves,477,1424,42,rust)
    }
    text(g,'Click a drawing or scroll and press Enter.',turn?745:112,1424,43,ink,'left',turn?1002:1550,'Barlow')
  }else{
    const c=hover?.back?rust:ink,x=backButton.x+39
    line(g,x,1424,x+45,1424,c,5)
    for(const dir of [-1,1])line(g,x,1424,x+18,1424+dir*18,c,5)
    text(g,'All recipes',x+74,1424,49,c)
    line(g,440,1391,440,1459,rule,3)
    const alt=r.altIngredients?.[0]
    const other=alt&&(Object.keys(r.ingredients).every(id=>rows.some(row=>row.id===id))?alt:r.ingredients)
    const output=guns[r.output]?.name??goods[r.output].name
    const tip=working?'Right-click to cancel and keep your materials.':
      r.gun?(page.made?'Restored '+output:r.time+' seconds   ·   '+output)+'   ·   Loads '+goods[gunAmmo[r.output]].name+' only.':
      page.made?'Made '+page.made+'   ·   '+output+'   ·   '+stock+' in your pack.':
      status==='full'?'Drop or store an item to make room.':
      status==='loaded'?'You need both hands free.':
      r.id==='wood'&&status==='tool'?'Make a stone axe under All recipes.':
      r.id==='wood'&&status==='missing'?'Lift a log or take one from storage.':
      r.id==='wood'?'Your axe stays in your pack.    Planks on hand   '+stock:
      r.id==='axe'&&status==='missing'?'['+key('use')+']   Gather sticks and rocks from the ground.':
      other?'Or use '+Object.entries(other).map(([id,n])=>n+' × '+goods[id].name.toLowerCase()).join(' and ')+'.':
      (r.needsFire||r.needsWorkbench?'Makes '+yieldCount+'   ·   '+r.time+' seconds   ·   ':'')+
      output+'   ·   '+stock+' in your pack.'
    text(g,tip,497,1424,43,ink,'left',1260,'Barlow')
  }
  text(g,'['+key('axe')+']   '+(working?'Cancel':'Close'),closeButton.x+closeButton.w-46,1424,49,hover?.exit?rust:ink,'right',360)
}

// Keep one full-size local sheet. Changing a tally, turning the cursor or
// advancing a timed task only uploads the corresponding small ink layer.
export function craftSheet(print){
  const images=[plate,timber].map(src=>{const img=new Image();img.src=src;return img})
  let current,publicPage,grain,counts,action,footer,lastPage,lastCounts,lastAction,lastFooter
  function fibres(){
    if(!grain){
      grain=document.createElement('canvas');grain.width=W;grain.height=H
      finishPaper(grain.getContext('2d'),rng(725))
    }
    return grain
  }
  function layer(x,y,w,h){
    const t=canvas(w,h,()=>{})
    print(t,x,y,w,h)
    return ()=>{
      const g=t.image.getContext('2d')
      g.setTransform(1,0,0,1,-x,-y);g.clearRect(x,y,w,h);t.needsUpdate=true
      return g
    }
  }
  function update(s){
    // Leave the last print intact as the paper folds away.
    const page=s.crafting
    if(!page.open&&current)return current
    const {recipe,progress,slots}=page,r=recipeById.get(recipe),hover=page.hover()
    const choice=slots.some(a=>a.recipe===page.choice)?recipeById.get(page.choice):null
    const status=r?page.status():null,tool=carriedAxe(s.bag)
    const rows=r?recipeNeeds(s,recipe):onHand(s,page),needs=requirements(s,r,rows)
    const pitch=r?Math.min(232,476/rows.length):Math.min(158,650/rows.length)
    for(const [i,row] of rows.entries()){
      row.pitch=pitch;row.y=(r?652:475)+pitch*(i+.5)
    }
    const found=discoveredRecipes(s).length,yieldCount=r?recipeYield(s,recipe):0
    const layout=[recipe,page.category,...slots.map(a=>a.recipe),found,yieldCount,...rows.map(a=>a.id),...needs,
      images[0].naturalWidth,images[1].naturalWidth].join('/')
    if(layout!==lastPage){
      current??=canvas(W,H,()=>{})
      manual(current.image.getContext('2d'),images,fibres(),{page,r,rows,needs,yieldCount,found})
      current.needsUpdate=true;lastPage=layout
    }
    const totals=[layout,...rows.map(row=>row.have)].join('/')
    if(totals!==lastCounts){
      counts??=layer(1893,478,300,658)
      tally(counts(),rows,!r)
      lastCounts=totals
    }
    const working=progress!=null,focus=hover?.craft||!!hover?.recipe
    const state=[recipe,choice?.id,status,tool,working?Math.floor(progress*100):-1,focus].join('/')
    if(state!==lastAction){
      const {x,y,w,h}=craftButton
      action??=layer(x-6,y-6,w+12,h+12)
      actionInk(action(),r,choice,progress,status,tool,focus)
      lastAction=state
    }
    const stock=r&&!r.gun?s.bag.count(r.output):0
    const hint=[layout,page.leaf,page.leaves,status,page.made,stock,working,hover?.exit,hover?.back,hover?.turn,key('use'),key('axe')].join('/')
    if(hint!==lastFooter){
      footer??=layer(69,1370,2170,116)
      footerInk(footer(),page,r,hover,status,stock,rows,yieldCount)
      lastFooter=hint
    }
    return current
  }
  function squadPage(){
    // A common edition with the two starter plates. No cursor, inventory,
    // discovery count, active recipe or pencil marks leave the local rig.
    if(images.some(img=>!img.naturalWidth))return null
    return publicPage??=canvas(576,384,g=>{
      g.scale(.25,.25)
      manual(g,images,fibres(),{})
    })
  }
  return {update,squadPage}
}
