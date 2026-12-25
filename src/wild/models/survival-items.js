import * as T from 'three'
import {masonry,finishId as m} from '../urban-batch.js'
import {canvas} from '../mesh.js'
import {wear} from '../textures/wear.js'
import {rng} from '../land.js'
import {lathe,cushion} from './fittings.js'
import {jerry} from './containers.js'

const {PI,sin,cos,abs,pow,max,min}=Math,tau=2*PI,sides=[-1,1]
const steel=0xa5aaa5,bright=0xe0ded1,iron=0x454947,rubber=0x272927,brass=0xc59b59
const oak=0xc08a51,hemp=0xb89b68,flax=0xe3c990,cream=0xe6d8b7,red=0xc34127,olive=0x69704c
const plain=30,cloth=m.cloth,rust=m.rust
const diagonal=(a=.67)=>[1.32,.06,a,'ZXY']

// +Y is the tabletop normal, +Z faces the player on a shelf. Turn flat
// tools face-on before rotating the handles diagonally across the pouch.
export const survivalPose={
  rope:[1.13,.13,-.24],cloth:[.91,-.14,.15],resin:[.78,.32,0],fiber:diagonal(.85),
  feather:diagonal(.92),hide:[.71,-.35,.41,'ZXY'],bone:diagonal(),tape:[.78,.12,.09],
  wire:[1.15,.17,0],battery:[.34,-.24,-.09],bottle:[.12,-.16,.07],canteen:[.18,-.33,-.11],
  tarp:[.9,-.26,.16],charcoal:[.74,.23,.3],salt:[.18,-.08,-.08],seeds:[1.39,.08,-.14],
  jerrycan:[.22,-.37,.09],parts:[1.08,-.06,-.26],herbs:diagonal(.91),twine:[1.16,.03,.37],
  ammo45:[.48,-.32,-.04],ammo9:[.56,-.19,.08],ammo12g:[.24,-.24,-.04],
  ammo762:[.63,-.25,.07],ammo556:[.22,-.25,.03],ammo308:[.28,-.2,-.035],
  gunParts:[1.18,-.05,-.26],gunpowder:[.21,-.36,-.06],brass:[.83,.21,-.18],
  flare:diagonal(1.24),arrow:diagonal(.88),fish:diagonal(.47),cookedVenison:[1.12,-.15,.21],
  cookedRabbit:[1.14,.14,-.28],cookedFish:[1.18,-.04,.42],jerky:diagonal(1.06),
  saltedFish:[1.24,.06,-.53],stew:[.84,-.22,.07],dirtyWater:[.08,.11,-.07],
  cleanWater:[.13,-.1,.04],purifyTab:[1.37,.11,.24],bandage:[.87,-.32,.35],
  poultice:[1.09,-.16,-.23],cookpot:[.45,-.29,.06],modernAxe:diagonal(.73),
  chainsaw:[.35,-.29,.48,'ZXY'],shovel:diagonal(.8),headlamp:[.55,-.29,-.1],
  radio:[.16,-.28,-.18],binoculars:[.78,.32,-.19],boltcutters:diagonal(.77),
  climbing:[1.19,-.06,.28],torch:diagonal(.81),bow:diagonal(.69),fishingRod:diagonal(.78),
  snare:[1.36,-.04,.38],oilskin:[1.05,-.18,.12],hideWrap:[1.03,.18,-.14],
  parka:[1.09,-.17,.09],note:[1.42,.06,.15]
}
export const SURVIVAL_ITEM_IDS=Object.keys(survivalPose)

// Offsets are fractions of the projected width, height and depth in gear-view.
const upright=[[[0,0,0]],[[-.5,0,0],[.5,.05,-.12]],[[-.94,0,-.16],[0,.04,.1],[.94,0,-.16]]]
const layered=[[[0,0,0]],[[0,-.2,.1],[.07,.24,-.32]],[[0,-.36,.21],[-.06,.02,-.16],[.06,.4,-.55]]]
const fan=[[[0,0,0]],[[-.2,.04,0],[.2,-.04,-.15]],[[-.37,.07,-.17],[0,0,.14],[.37,-.07,-.17]]]
export const survivalStacks={
  bottle:upright,cleanWater:upright,dirtyWater:upright,salt:upright,battery:upright,
  flare:fan,arrow:fan,jerky:fan,feather:fan,herbs:fan,fiber:fan,
  bandage:layered,cloth:layered,hide:layered,seeds:layered,fish:layered,
  rope:layered,twine:layered,wire:layered,tape:layered,parts:layered,tarp:layered,
  bone:fan,charcoal:layered,resin:layered,snare:layered,stew:upright,
  cookedVenison:layered,cookedRabbit:layered,cookedFish:layered,saltedFish:layered,
  poultice:layered,purifyTab:layered,gunParts:layered,gunpowder:upright,brass:fan,
  ammo45:layered,ammo9:layered,ammo12g:layered,ammo762:layered,ammo556:layered,ammo308:layered
}

// Continuous cable sections with a parallel-transport frame. The dark
// diagonal flecks rotate around the laid strands, even at tight bends.
function cord(k,points,r,c,tile=plain,n=points.length*3,closed=false,braid=0){
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),closed)
  const {normals,binormals}=path.computeFrenetFrames(n,closed),centers=path.getSpacedPoints(n)
  k.grid(n,6,tile,c,(u,v,i)=>{
    const a=v*tau,b=normals[i],d=binormals[i],p=centers[i]
    const twist=cos(3*a-braid*tau*u),w=braid?r*(1+.064*twist):r
    const j=w*cos(a),h=w*sin(a)
    return [p.x+j*b.x+h*d.x,p.y+j*b.y+h*d.y,p.z+j*b.z+h*d.z,braid?.86+.23*twist:1]
  },true)
}
function loop(k,x,y,z,a,b,r,c,axis='y',tile=plain,n=20,twist=0){
  const points=Array.from({length:12},(_,i)=>{
    const u=a*cos(i*PI/6),v=b*sin(i*PI/6)
    return axis==='y'?[x+u,y,z+v]:axis==='x'?[x,y+u,z+v]:[x+u,y+v,z]
  })
  cord(k,points,r,c,tile,n,true,twist)
}

// Horizontal sections, [x, centre y, centre z, half height, half width].
// Tint each side independently for sapwood, nap and the belly of a fish.
function loft(k,rows,c,tile=plain,n=12,shade=()=>1){
  const at=(u,j)=>{
    const [x,y,z,h,d]=rows[j],a=tau*u
    return [x,y+h*cos(a),z+d*sin(a)]
  }
  k.grid(n,rows.length-1,tile,c,(u,v,i,j)=>[...at(u,j),shade(tau*u,v),v,u])
  for(const j of [0,rows.length-1])k.face(Array.from({length:n},(_,i)=>[
    ...at(i/n,j),.5+.48*cos(tau*i/n),.5+.48*sin(tau*i/n)
  ]),tile,c,!j)
}
// A cut profile lying on its side. Non-convex returns (jaws, tail fins)
// and variable thickness at cutting edges share the same cheek outline.
function blade(k,rim,y,h,c,edge=iron,tile=plain){
  const outline=rim.map(([x,z])=>new T.Vector2(x,z))
  if(T.ShapeUtils.isClockWise(outline)){outline.reverse();rim=rim.toReversed()}
  const triangles=T.ShapeUtils.triangulateShape(outline,[])
  const bounds=new T.Box2().setFromPoints(outline),size=bounds.getSize(new T.Vector2())
  const side=s=>rim.map(([x,z,t=h])=>[x,y+s*t,z,(x-bounds.min.x)/size.x,(z-bounds.min.y)/size.y])
  const top=side(1),base=side(-1)
  for(const indices of triangles){
    k.face(indices.map(i=>top[i]),tile,c,true)
    k.face(indices.map(i=>base[i]),tile,c)
  }
  for(let i=0;i<rim.length;i++){
    const j=(i+1)%rim.length
    k.panel(base[i],top[i],top[j],base[j],tile,edge)
  }
}
function stud(k,x,y,z,r,c){
  lathe(k,x,y,z,[[0,r],[r*.33,r],[r*.49,r*.72],[r*.5,r*.03]],c,plain,8)
}
function band(k,x,y,z,h,d,c=hemp,power=.64){
  const round=a=>Math.sign(a)*pow(abs(a),power)
  for(const s of sides)cord(k,Array.from({length:16},(_,j)=>{
    const a=j*PI/8
    return [x+s*.003,y+h*round(cos(a)),z+d*round(sin(a))]
  }),.0033,c,cloth,16,true)
  k.pipe([x-.009,y+h,z-.012],[x+.009,y+h+.002,z+.011],.004,c,5)
}

// Printed paper is the only opaque part outside the district atlas.
// Browser templates share each print. The underlying paper and tins
// remain complete solids when there is no DOM in the simulation.
const inks=new Map()
// Full-bleed labels. Leave the large type nearly the height of the panel so
// even a small mip level keeps each box's colour blocking and numeral shape.
const cartonLabels={
  ammo45:['.45 ACP','SERVICE  /  PISTOL','230 GR    •    JHP','#eab555','#1e1f1e'],
  ammo9:['9mm','9 × 19   /   PARABELLUM','124 GR    •    FMJ','#203e64','#f3f6f8'],
  ammo12g:['12 GA','NORTH SOUND','00   •   BUCKSHOT','#ffebbf','#96231c'],
  ammo762:['7.62×39','ЛОТ     36  –  74','123 GR    •    FMJ','#394927','#ffda65'],
  ammo556:['5.56','N A T O     ⊕     M855','5.56 × 45 mm    •    BALL','#313c28','#ffdf60'],
  ammo308:['.308 WIN','PINE  RIDGE','180 GR    •    HUNTING','#f9ebc8','#16442f'],
  gunpowder:['POWDER','SMOKELESS','RIFLE    /    KEEP DRY','#201f1c','#ffeac4']
}
function cartonInk(g,id,rect,text){
  const [name,head,foot,paper,dye]=cartonLabels[id],military=id==='ammo556'||id==='ammo762'
  rect(paper,0,0,384,384)
  if(military){
    // Bridges interrupt the stencil, leaving the painted steel visible.
    text(head,54,43,dye)
    text(name,267,260,dye,'900 1em Arial')
    for(const x of [92,277])rect(paper,x,68,4,208)
    rect(dye,16,291,352,6)
    text(foot,356,43,dye)
  }else{
    const accent=id==='gunpowder'?'#b43020':dye
    rect(accent,0,0,384,75);rect(accent,0,308,384,76)
    const reverse=id==='gunpowder'?dye:paper
    text(head,56,id==='gunpowder'?60:id==='ammo308'?38:45,reverse)
    text(name,264,206,dye,id==='ammo308'?'bold 1em Georgia':'900 1em Arial')
    text(foot,363,46,reverse)
    for(const y of [85,292])rect(dye,10,y,364,5)
    if(id==='ammo308')for(const x of [29,355]){
      g.fillStyle=paper
      for(let j=0;j<3;j++){
        g.beginPath();g.moveTo(x,4+j*13);g.lineTo(x-12-j*4,32+j*13);g.lineTo(x+12+j*4,32+j*13);g.fill()
      }
      rect(paper,x-3,54,6,13)
    }
  }
}
function ink(id){
  if(inks.has(id))return inks.get(id)
  const map=canvas(384,384,(g,w,h)=>{
    const random=rng(339),green='#355741',navy='#254558',brick='#a53825'
    const rect=(c,...p)=>{g.fillStyle=c;g.fillRect(...p)}
    const text=(s,y,size,c,font='bold 1em Arial')=>{
      g.fillStyle=c;g.font=font.replace('1em',size+'px');g.fillText(s,w/2,y,w-30)
    }
    rect('#e9d9b5',0,0,w,h)
    g.textAlign='center'
    if(cartonLabels[id])cartonInk(g,id,rect,text)
    else if(id==='note'){
      for(let y=55;y<h;y+=32)rect('#8eafb2',0,y,w,1.4)
      rect('#bd7265',39,0,1.5,h)
      g.translate(10,2);g.rotate(-.033)
      for(const [i,s] of ['24  NOV.','The tide is turning.','Bring the nets up','before first light.','See you at the pier.','— M.'].entries()){
        text(s,56+i*48,i?31:26,'#3c4547','italic 1em "Segoe Print", cursive')
      }
      rect('#77553444',186,0,4,h);rect('#fff4ce88',190,0,4,h)
    }else if(id==='seeds'){
      rect(green,0,0,w,80);text('CEDAR BEND',57,48,'#f4eac6')
      for(let i=-2;i<=2;i++){
        g.fillStyle=i%2?green:'#768144';g.beginPath()
        g.ellipse(192+i*38,162,25,67,i*.6,0,tau);g.fill()
      }
      rect('#66501e',184,137,16,45)
      for(let i=-2;i<=2;i++){
        g.fillStyle=i%2?'#c05b24':'#e68a28';g.beginPath()
        g.ellipse(192+i*33,219,31,57-i*i*3,i*.16,0,tau);g.fill()
      }
      text('GARDEN MIX',331,44,green);text('BEANS  •  KALE  •  SQUASH',367,24,brick)
    }else{
      const [name,sub,c]={
        salt:['SALT','COARSE   /   400 g',navy],battery:['D  /  LR20','ALKALINE   •   1.5 V',brick],
        chainsaw:['BP  46','BLACKPINE  •  46 cc','#302f29'],radio:['CH   16','VHF   •   MARINE',green],
        purifyTab:['AQUA','WATER TABS',navy],flare:['FLARE','SIGNAL   /   15 MIN',brick]
      }[id]
      rect(c,0,8,w,76);rect(c,0,h-83,w,76);rect(c,0,97,w,5);rect(c,0,282,w,5)
      text('NORTH  SOUND',63,39,'#fff6dd');text(name,242,132,c);text(sub,353,35,'#fff6dd')
    }
    for(let j=0;j<5200;j++)rect('#594a3229',random()*w,random()*h,random()*3,random()*4)
  })
  const material=new T.MeshStandardMaterial({map,bumpMap:wear().cloth,bumpScale:.18,roughness:.81})
  inks.set(id,material)
  return material
}
function print(root,id,x,y,z,w,h,top=false,r=0){
  if(typeof document==='undefined')return
  const g=r?new T.CylinderGeometry(r,r,h,20,1,true,-w/(2*r),w/r):new T.PlaneGeometry(w,h,id==='note'?16:1,1)
  if(id==='note'){
    const p=g.attributes.position
    for(let i=0;i<p.count;i++)p.setZ(i,noteFold(p.getX(i)))
    g.computeVertexNormals()
  }
  if(top)g.rotateX(-PI/2)
  g.translate(x,y,z)
  const mesh=new T.Mesh(g,ink(id))
  mesh.name=id+' · print';mesh.receiveShadow=true
  root.add(mesh)
}

// Front, back and lid share a single printed mesh. The upward-facing copy
// matters when looking down at floor loot. Keep these outside the city atlas.
function cartonPrint(root,id,...faces){
  if(typeof document==='undefined')return
  const p=[],normals=[],uv=[],indices=[]
  for(const [x,y,z,w,h,face] of faces){
    const start=p.length/3,top=face==='top',s=face==='back'?-1:1
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      const up=(v-.5)*h
      p.push(x+s*(u-.5)*w,y+(top?0:up),z-(top?up:0))
      uv.push(u*65535,v*65535);normals.push(0,top?127:0,top?0:s*127)
    }
    indices.push(start,start+1,start+2,start,start+2,start+3)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('normal',new T.Int8BufferAttribute(normals,3,true))
  g.setAttribute('uv',new T.Uint16BufferAttribute(uv,2,true))
  g.setAttribute('color',new T.Uint8BufferAttribute(new Uint8Array(p.length).fill(255),3,true))
  g.setIndex(indices);g.computeBoundingSphere()
  const mesh=new T.Mesh(g,ink(id))
  mesh.name=id+' · print';mesh.receiveShadow=true
  root.add(mesh)
}

function coil(k,id){
  const alpine=id==='climbing',wire=id==='wire',thin=id==='twine'
  const scale=thin?.52:wire?.77:alpine?1.18:1
  const r=scale*(wire?.0038:thin?.006:.0095),w=scale*(alpine?.15:.123),d=scale*(alpine?.084:thin?.064:.099)
  const tint=alpine?0xd5692f:wire?steel:thin?flax:0xc09a60
  const rows=wire?5:thin?4:3
  for(let j=0;j<rows;j++)for(let i=0;i<2;i++){
    const a=w-2*r*i,b=d-2*r*i
    loop(k,0,r*(1+j*1.89),0,a,b,r,(i+j)%3===2?(wire?0x747c7a:alpine?0xe99b51:hemp):tint,
      'y',wire?plain:cloth,wire?26:48,wire?0:13)
  }
  const mid=r*(1+(rows-1)*.945)
  if(thin){
    // Wind the fine line as a skein with a single contrasting whipping.
    for(let i=-2;i<=2;i++)loop(k,i*.004,mid,0,mid,d+r,.0023,0x81472d,'x',cloth,16)
  }else for(const s of sides)for(let i=-1;i<=1;i++){
    loop(k,i*r*.82,mid,s*(d-r),r*1.97,mid,r*.43,wire?iron:alpine?0x354e55:0x795236,'x',cloth,12)
  }
  cord(k,[[w,mid,0],[w*.93,mid*.5,d*.45],[w*.7,r,d*.99],[w*.22,r,d*1.34],[-w*.11,r,d*1.32]],r,tint,wire?plain:cloth,22,false,wire?0:7)
  if(!alpine)return
  // Forged D with a screw gate, lying over two eyed pitons.
  for(let i=0;i<2;i++){
    const z=(i-.5)*.034
    loop(k,-.062,.024,z,.017,.014,.005,steel)
    k.pipe([-.048,.024,z],[.089,.018,z*.63],.009,iron,7,.002,rust)
    k.box(-.041,.011,z,.016,.022,.026,steel)
  }
  cord(k,[[.038,.04,.075],[.06,.052,.03],[.128,.068,.032],[.146,.062,.056],
    [.129,.049,.083],[.064,.029,.107],[.037,.032,.098]],.0073,bright,plain,24,true)
  k.pipe([.041,.039,.077],[.059,.052,.031],.007,steel,8)
  k.pipe([.047,.043,.062],[.055,.049,.041],.011,brass,9)
}
function sheaf(k,id){
  const feather=id==='feather',herb=id==='herbs',n=feather?4:herb?6:13
  for(let j=0;j<n;j++){
    const s=2*j/(n-1)-1,z=s*(feather?.078:.047),x=.099+.032*cos(j*4),h=.016+.009*sin(j*5)
    const stem=feather?cream:herb?0x68733b:j%2?0x999353:hemp
    const pt=t=>[t*(x+.127)-.127,h+.008*sin(PI*t),z*(feather?t-.21:t*t)+.005*sin(j+t*5)]
    cord(k,[pt(0),pt(.34),pt(.65),pt(1)],feather?.0019:.0027,stem,cloth,9)
    if(feather){
      for(const a of sides)k.grid(16,2,cloth,j%2?0xb19c7c:0x6b5a45,(u,v,i)=>{
        const [px,y,pz]=pt(.23+u*.77)
        const w=pow(sin(PI*u),.57)*(.018+.003*a)*(i===5||i===13?.5:1)
        return [px+.019*v*sin(u*PI),y-.004*v,pz+a*(.0008+w*v),
          (.97-.26*v)*(i%4===1?.63:1)+(i>14?.35:0)]
      },a>0)
    }else if(herb){
      for(let i=0;i<6;i++){
        const [px,y,pz]=pt(.48+.085*i),a=i%2?1:-1
        k.grid(4,2,cloth,[0x668143,0x52683c,0x89964d][(i+j)%3],(u,v)=>[
          px+.037*u,y+.012*sin(u*2)+v*.002,pz+a*.026*u+.014*(v-.5)*sin(u*PI),v===.5?1.25:.84
        ],true)
      }
    }else{
      // Bent blades retain the alternating green and dry edges of the rush.
      k.grid(7,1,cloth,stem,(t,v)=>{const p=pt(t);p[2]+=(v-.5)*.01;return [...p,.76+.28*v]},true)
    }
  }
  band(k,-.069,.019,0,.015,.019)
  if(!herb&&!feather)band(k,.017,.021,0,.017,.028,0x716349)
}
function pelt(k){
  const w=.184,r=.071
  loft(k,[[-w,r,0,.061,.072],[-.161,r,0,.069,.077],[-.105,r,0,.064,.07],
    [0,r,.005,.075,.077],[.111,r,0,.066,.067],[w,r,0,.072,.075]],0x915531,cloth,20,
    (a,t)=>.86+.13*sin(4*a+7*t)+.1*sin(11*a))
  for(const s of sides){
    const spiral=Array.from({length:26},(_,i)=>{
      const a=i*.64,d=.009+.00213*i
      return [s*(w+.002),r+cos(a)*d,sin(a)*d]
    })
    cord(k,spiral,.0045,0xd39a61,cloth,41)
    band(k,s*.11,r,0,.074,.079,flax,.89)
  }
  k.grid(18,6,cloth,0xa6754a,(u,v)=>[
    (u-.5)*.365,r+.072*cos(v*1.81)+.006*sin(11*u),.076*sin(v*1.81)+.011*sin(21*u)*v,.86+.13*v
  ],true)
}
function scraps(k,id){
  const resin=id==='resin',random=rng(92)
  for(let i=0;i<7;i++){
    const a=i*2.45,r=(resin?.025:.037)*(1+random()*.32),d=i<5?r*1.52:r*.68
    const x=sin(a)*d,z=cos(a)*d,y=i<5?0:r*.93
    const tint=(resin?[0xb95513,0xe09227,0x9e4511]:[0x343632,0x292b2b,0x47443d])[i%3]
    const rings=[.68,1,.84,.39].map((scale,j)=>Array.from({length:7},(_,q)=>{
      const angle=q*tau/7+.1*j,f=r*scale*(.78+.44*random())
      return [x+f*sin(angle),y+r*(j*.45+(j?.22*random():0)),z+f*cos(angle)]
    }))
    for(let j=1;j<4;j++)for(let q=0;q<7;q++){
      const a=rings[j-1],b=rings[j],v=(q+1)%7
      k.panel(a[q],a[v],b[v],b[q],resin?m.glass:m.bark,tint,.52+.45*random(),.8+.36*random())
    }
    k.face(rings[3],resin?m.glass:m.bark,resin?0xffbd4c:0x5f5b53)
    if(!resin)k.pipe(rings[1][0],rings[3][1],.002,0x797469,4,.0004)
  }
}
function bone(k){
  loft(k,[[-.122,.031,0,.022,.023],[-.1,.031,0,.028,.025],[-.079,.028,0,.016,.018],
    [-.02,.022,.005,.012,.013],[.051,.023,.004,.014,.014],[.101,.03,0,.026,.024],
    [.126,.032,0,.022,.021]],0xdfcda7,m.pine,12,(a,t)=>.84+.14*cos(a)+.09*sin(8*t))
  for(const s of sides)for(const a of sides)lathe(k,s*.116,.003,a*.015,
    [[0,.008],[.008,.019],[.024,.025],[.042,.022],[.054,.013],[.056,.001]],a<0?0xcab691:cream,cloth,10)
}
function roll(k,id){
  const tape=id==='tape',r=tape?.063:.045,h=tape?.05:.083,d=tape?.039:.012,c=tape?steel:cream
  lathe(k,0,0,0,[[0,d],[0,r-.003],[.002,r],[h-.002,r],[h,r-.002],[h,d]],c,tape?plain:cloth,28)
  lathe(k,0,0,0,[[h,d+.001],[h,d-.002],[0,d-.002],[0,d+.001]],tape?0xb48958:hemp,cloth,26)
  for(let j=1;j<=4;j++){
    const a=d+(r-d)*j/5
    lathe(k,0,h+.0002,0,[[0,a],[0,a-.0007]],tape?0x82837c:0xccbd9f,plain,24)
  }
  // A dog-eared tab and a loose, folded end of gauze.
  const end=tape?.037:.106
  for(const back of [true,false])k.grid(8,4,tape?plain:cloth,c,(u,v)=>[
    end*u,r*.04+v*(h-.003),r+.008*sin(5*u)+.003*sin(11*v)*u,1-.15*u
  ],back)
  if(!tape){
    lathe(k,0,.026,0,[[0,r+.0008],[.031,r+.0008]],0xece6cb,cloth,26)
    k.wall(0,.038,r+.002,.027,.008,plain,red)
    k.wall(0,.029,r+.0022,.009,.026,plain,red)
  }
}
function battery(k,root){
  for(const s of sides){
    const x=s*.018
    lathe(k,x,0,0,[[0,.015],[.002,.017],[.057,.017],[.06,.015],[.06,.001]],rubber,plain,16)
    lathe(k,x,.041,0,[[0,.0172],[.016,.0172],[.019,.014],[.019,.006]],0xd17937,plain,16)
    lathe(k,x,.059,0,[[0,.006],[.003,.005],[.003,.0002]],bright)
    for(const y of [.006,.036])lathe(k,x,y,0,[[0,.0173],[.002,.0173]],steel)
  }
  lathe(k,0,.009,0,[[0,.0355,.0175],[.025,.0355,.0175]],0x976044,cloth,16,.24)
  print(root,'battery',0,.0215,.0177,.056,.025)
}
function glassBottle(k,root,id){
  const empty=id==='bottle',dirty=id==='dirtyWater',shell=masonry()
  const profile=[[0,.033],[.006,.04],[.016,.041],[.166,.041],[.182,.038],[.2,.022],
    [.209,.017],[.234,.017],[.236,.02],[.242,.02],[.242,.014],[.212,.014]]
  lathe(shell,0,0,0,profile,0xb7ddd4,plain,24)
  const glass=new T.MeshStandardMaterial({vertexColors:true,transparent:true,opacity:empty?.46:.29,
    depthWrite:false,roughness:.14,metalness:.14,side:T.DoubleSide})
  glass.forceSinglePass=true
  shell.finish(root,glass,'Blown glass',false)
  for(const y of [.009,.018,.157])loop(k,0,y,0,.04,.04,.0018,0x92b9ae,'y',m.glass,24)
  loop(k,0,.24,0,.017,.017,.003,0xbcd7c8,'y',m.glass)
  if(empty)return
  const level=dirty?.144:.178
  lathe(k,0,.004,0,[[0,.032],[.009,.038],[level,.038],[level-.002,.035],[level-.003,.0001]],
    dirty?0x967132:0x68aec8,m.glass,24)
  if(dirty)lathe(k,0,.006,0,[[0,.036],[.008,.039],[.019,.039]],0x655325,m.rust,18)
  const c=dirty?0x80402c:0x27537a
  lathe(k,0,.228,0,[[0,.021],[.022,.021],[.025,.019],[.025,.001]],c,plain,20)
  for(let i=0;i<16;i++){
    const x=.021*sin(i*PI/8),z=.021*cos(i*PI/8)
    k.pipe([x,.232,z],[x,.248,z],.0014,c,4)
  }
  lathe(k,0,.083,0,[[0,.0415],[.032,.0415]],dirty?0xa7804b:0xd8e6dc,cloth,24)
  if(dirty)for(const a of sides)k.pipe([a*.009,.09,.042],[-a*.009,.108,.042],.0028,red)
  else{
    k.pipe([-.01,.099,.042],[-.003,.092,.042],.0027,0x31698b)
    k.pipe([-.003,.092,.042],[.012,.107,.042],.0027,0x31698b)
  }
}
function canteen(k){
  lathe(k,0,0,0,[[0,.051,.035],[.014,.069,.045],[.046,.076,.048],[.152,.075,.048],
    [.182,.066,.043],[.204,.032,.024],[.21,.021,.021]],olive,plain,20,.57)
  lathe(k,0,.013,0,[[0,.071,.046],[.019,.077,.049],[.128,.078,.05],[.146,.076,.049]],0x646445,cloth,20,.51)
  for(const a of sides){
    const x=.046*a
    cord(k,[[x,.012,.041],[x,.141,.048],[x,.187,.034],[x,.196,0],[x,.187,-.034],[x,.025,-.045]],.006,hemp,cloth,18)
    stud(k,x,.187,0,.009,brass)
  }
  lathe(k,0,.204,0,[[0,.022],[.008,.022],[.009,.027],[.037,.027],[.04,.023],[.04,.001]],rubber,plain,16)
  for(let i=0;i<9;i++){
    const t=i/8
    loop(k,.022+.056*t,.218-.046*sin(t*2.04),.014+.018*t,.006,i%2?.0027:.006,.0015,steel,'z',plain,10)
  }
}

function parts(k){
  k.box(0,0,0,.325,.011,.204,iron,rust)
  for(const s of sides){
    k.box(s*.16,.01,0,.008,.062,.208,0x657978,rust)
    k.box(0,.01,s*.1,.32,.062,.008,0x788987,rust)
    k.box(s*.16,.071,0,.014,.005,.21,steel)
    k.box(0,.071,s*.1,.33,.005,.014,steel)
    k.box(s*.119,.018,.105,.019,.042,.006,brass)
  }
  for(let i=0;i<3;i++)loop(k,-.067,.023+i*.014,0,.073,.069,.008,rubber)
  for(const s of sides){
    const x=.092+s*.027
    k.box(x,.012,-.051,.049,.058,.058,rubber)
    for(const a of sides)k.box(x+a*.012,.07,-.051,.008,.016,.003,brass)
  }
  k.box(.01,.009,0,.005,.052,.199,steel)
  loop(k,-.112,.083,.031,.023,.023,.007,steel)
  blade(k,[[-.094,.02],[.078,.02],[.11,-.003],[.14,.009],[.108,.018],[.108,.044],
    [.14,.057],[.11,.065],[.078,.042],[-.094,.042]],.082,.006,bright)
  k.box(-.003,.088,.031,.142,.002,.009,steel)
}
function paper(k,w,d,c=cream){
  k.box(0,0,0,w*.97,.004,d*.97,c,cloth)
  k.grid(16,10,cloth,c,(u,v)=>{
    const a=u*2-1,b=v*2-1,t=sin(17*a+5*b)*sin(11*b+3*a)
    return [w*.5*a,.005+(.006+.004*t)*(a**8+b**8)+.001*t,-d*.5*b,.91+t*.11]
  })
}
const noteFold=x=>.004*(1-Math.min(1,abs(x)*60))+.002*sin(46*x)
function packet(k,root,id){
  const note=id==='note',tab=id==='purifyTab',w=note?.146:tab?.079:.112,d=note?.116:tab?.123:.155
  if(tab){
    k.box(0,0,0,w,.003,d,bright)
    for(const s of sides)for(let i=0;i<4;i++){
      const z=-.021+i*.022
      lathe(k,s*.017,.003,z,[[0,.011],[.003,.01],[.006,.007],[.006,.001]],0xf5ead5,m.glass)
      k.box(s*.017,.003,z+.011,.031,.0006,.0008,steel)
    }
    print(root,id,0,.0035,-.047,w*.95,.026,true)
  }else{
    k.box(0,0,0,w,.003,d,0xc0ad89,cloth)
    if(note){
      k.grid(16,1,cloth,cream,(u,v)=>[(u-.5)*w,.006+noteFold((u-.5)*w),(.5-v)*d])
      print(root,id,0,.0064,0,w,d,true)
      blade(k,[[w*.5,d*.49],[w*.5-.027,d*.49],[w*.5,d*.49-.03]],.009,.0006,0xd4bf92)
    }else{
      cushion(k,0,.001,0,w,.012,d-.009,cream,1)
      for(const s of sides)k.box(0,.002,s*(d*.5-.005),w,.004,.009,hemp,cloth)
      print(root,id,0,.014,0,w*.9,d*.83,true)
    }
  }
}
function arrows(k){
  // The pouch itself fans the stack. One pickup is one complete arrow.
  const collar=(a,b,r,c,r2=r,tile=plain)=>k.pipe([a,0,0],[b,0,0],r,c,10,r2,tile)
  collar(-.37,.32,.0079,0xe3aa68,.0086,m.pine)
  collar(-.383,-.366,.009,cream)
  collar(.305,.33,.01,iron)
  collar(.313,.319,.0105,bright)
  collar(.33,.38,.009,steel,.0005)
  for(const d of sides){
    blade(k,[[.312,d*.025,.0003],[.382,0,.0003],[.33,0]],0,.002,bright,steel)
    blade(k,[[.317,d*.019],[.372,0],[.331,0]],0,.0023,iron)
  }
  for(let j=0;j<3;j++)for(const back of [true,false]){
    k.grid(14,3,cloth,j?0xdbb588:0xc63420,(u,v,h)=>{
      const a=j*tau/3+.29*(u-.5)
      const r=.007+.024*v*(1-u**1.49)*(1-Math.exp(-26*u))**.48
      return [-.35+.118*u-.009*v*sin(u*PI),r*sin(a),r*cos(a),(.76+.36*v)*(j&&h%4<2?.34:1)]
    },back)
  }
  for(const t of [-.358,-.234])collar(t,t+.011,.01,flax)
  for(const [t,c] of [[-.371,red],[-.222,iron],[-.215,cream],[-.208,red],[-.201,cream],[-.194,iron]])collar(t,t+.007,.009,c)
}
function fish(k,salted){
  paper(k,.407,.163,salted?0xb39569:0xd4c397)
  const y=.035
  // Tapered peduncle and forked tail, silver flank turning to a dark back.
  blade(k,[[-.121,0],[-.193,-.045],[-.173,-.004],[-.196,.041]],y,.003,0x576565,iron)
  blade(k,[[-.065,-.021],[-.048,-.064],[.006,-.041],[.021,-.035]],y,.002,0x394e51)
  loft(k,[[-.15,y,0,.007,.01],[-.132,y,0,.01,.013],[-.088,y,0,.019,.028],
    [0,y,0,.029,.046],[.067,y,0,.026,.043],[.115,y,0,.021,.035],[.164,y,.004,.014,.021],
    [.185,y,.006,.003,.006]],salted?0xbb9d74:0x9db7b5,m.glass,20,a=>.72+.58*sin(a))
  cord(k,[[.114,.055,-.022],[.099,.059,.003],[.117,.05,.028]],.0024,0x623e36)
  stud(k,.147,.05,-.004,.008,brass);stud(k,.147,.054,-.004,.005,rubber)
  k.pipe([.157,.047,.014],[.181,.039,.009],.0015,iron)
  blade(k,[[.076,-.004],[.043,.024],[.091,.018]],.061,.001,0x637171)
  for(let j=0;j<24;j++){
    const x=-.088+.0073*j,z=-.012+.009*sin(j*7)
    stud(k,x,.062-.01*(x/.09)**2-abs(z)*.26,z,.0016,iron)
  }
  if(salted){
    for(const a of sides){
      k.grid(8,8,cloth,a>0?0xdec89b:0xbda576,(u,v)=>[(u-.5)*.18+.014*a*v,
        .008+(.062+a*.0018)*sin(1.6*v),a*(.077*cos(1.65*v)-.005*v),.76+.22*v+.08*cos(15*u)],a<0)
      band(k,.053*a,.035,0,.038,.075)
    }
    for(let j=0;j<13;j++)stud(k,.108+.025*sin(j),.054,.003+.017*cos(j*7),.0023,cream)
  }
}
function roast(k,id){
  const fillet=id==='cookedFish',rabbit=id==='cookedRabbit'
  const w=rabbit?.077:fillet?.131:.101,d=fillet?.049:.065
  paper(k,w*2.56,d*2.54)
  const tint=fillet?0xd77842:rabbit?0xc77e42:0x883e23
  if(rabbit){
    k.pipe([.03,.025,0],[.101,.025,-.037],.011,cream,8,.007)
    for(const a of sides)stud(k,.095,.022,-.037+a*.006,.012,cream)
  }
  const edge=(u,s)=>d*(1-.6*u**4+.13*sin(5*u+s))*(rabbit?.74-.54*u:fillet?.74+.24*u:1)*s
  const surface=(u,v)=>[w*u,.013+.029*(1-.31*u*u-.46*v*v)+.002*cos(7*u+v),edge(u,Math.sign(v))*abs(v)]
  k.grid(20,10,cloth,tint,(u,v)=>[...surface(2*u-1,1-2*v),.91+.11*sin(26*u+12*v)+.07*sin(51*v)])
  for(const s of sides){
    k.grid(20,3,cloth,s<0?0x6d3522:fillet?0x8c7860:0xd69e66,(u,v)=>{
      const [x,y,z]=surface(2*u-1,s)
      return [x,.006+(y-.006)*v,z*(.91+.12*sin(2*v)),.63+.33*v]
    },s<0)
    k.grid(10,1,cloth,0x954826,(u,v)=>{
      const [x,y,z]=surface(s,2*u-1)
      return [x,.006+(y-.006)*v,z,.64+.31*v]
    },s>0)
  }
  for(let i=-3;i<=(rabbit?2:3);i++){
    const pts=Array.from({length:7},(_,j)=>{
      const v=(j-3)*.27,[x,y,z]=surface(i*.233+v*.145,v)
      return [x,y+.0004,z]
    })
    cord(k,pts,.0029,i%2?0x472217:0x5f301c,cloth,9)
  }
}
function jerky(k){
  for(let j=-2;j<=2;j++){
    const y=j%2?.023:.011,z=j*.016
    const rows=Array.from({length:10},(_,i)=>[
      (i-4.5)*(.022+.003*cos(j)),y+.005*sin(i+j*7),z+.006*cos(i+j),.006+.002*sin(7*i+j),.01+.003*sin(i*9+j)
    ])
    loft(k,rows,j%2?0x70351e:0x54231a,m.bark,8,a=>.9+.15*cos(a))
    cord(k,rows.map(([x,h,u])=>[x,h+.006,u]),.0015,0xbb7846,cloth,12)
  }
  for(const x of [-.042,.042])band(k,x,.017,0,.018,.046,flax)
}
function pot(k,stew){
  const r=stew?.101:.138,h=stew?.071:.148,c=stew?0x48717a:0x393b39
  lathe(k,0,0,0,[[0,.73*r],[.01,.85*r],[h*.8,r],[h,r],[h,.94*r],[h*.69,.92*r]],
    c,stew?plain:rust,24)
  loop(k,0,h,0,r,r,.005,stew?cream:0x626461,'y',plain,28)
  if(stew){
    lathe(k,0,h-.011,0,[[0,r*.96],[.003,r*.84],[.003,.0001]],0xa54e1e,m.glass,24)
    const random=rng(195)
    for(let i=0;i<26;i++){
      const t=i*2.4+.36*random(),d=.016*Math.sqrt(i)+.007*random(),r=.004+.011*random()
      lathe(k,d*cos(t),h-.011,d*sin(t),[[0,r],[.006,r*.92,r*.69],[.009,r*.52,r*.44],[.009,.001]],
        [0xe78630,0x6a3622,0xe3b869,0x619248][i%4],cloth,7,i%2?.37:.83)
    }
    loop(k,.119,.04,0,.028,.023,.005,c,'z')
  }else{
    lathe(k,0,h,0,[[0,r],[.011,r+.003],[.016,r*.94],[.032,.068],[.034,.001]],iron,rust,26)
    loop(k,0,h+.026,0,.096,.096,.002,steel)
    lathe(k,0,h+.032,0,[[0,.018],[.014,.011],[.021,.028],[.03,.028],[.033,.001]],rubber)
    for(const s of sides){
      k.pipe([s*.128,.124,0],[s*.156,.124,0],.011,steel,8)
      loop(k,s*.144,.134,0,.015,.012,.005,iron,'x')
    }
    cord(k,Array.from({length:11},(_,i)=>[.15*cos(i*PI/10),.124+.177*sin(i*PI/10),.014*sin(i*PI/10)]),.0047,steel)
    k.pipe([-.043,.298,.014],[.043,.298,.014],.009,rubber,9)
  }
}

function axe(k){
  const sections=[[-.33,.025,.054,.018,.026],[-.319,.025,.051,.023,.029],[-.283,.025,.039,.019,.021],
    [-.172,.026,.009,.017,.021],[-.038,.026,-.004,.016,.024],[.089,.026,.002,.018,.025],
    [.201,.026,.021,.019,.028],[.259,.026,.024,.019,.024],[.309,.026,.024,.019,.024]]
  loft(k,sections,0xd69b5e,m.pine,16,(a,t)=>.91+.08*cos(4*a)-.22*(t<.37))
  for(let i=0;i<6;i++){
    const x=-.286+i*.014,z=.039-.27*(x+.283)
    loop(k,x,.026,z,.019,.022,.0029,i===5?red:0x533d2f,'x',cloth,12)
  }
  const rim=[[.202,.093],[.202,.006],[.176,-.063,.013],[.157,-.093,.009],[.304,-.108,.009],
    [.288,-.033,.019],[.281,.014],[.282,.093]]
  blade(k,rim,.03,.029,0x464d50,0x303332,rust)
  blade(k,[[.157,-.093],[.139,-.114,.001],[.208,-.128,.001],[.299,-.13,.001],[.304,-.108]],
    .03,.009,bright,steel)
  blade(k,[[.156,-.101],[.153,-.096],[.301,-.111],[.302,-.117]],.036,.001,steel)
  k.box(.242,.059,.076,.079,.002,.015,0x777e77)
  k.pipe([.229,.06,.027],[.259,.06,.027],.002,brass)
}
function saw(k,root){
  // The chain follows both flats and the rounded nose of the guide bar.
  const y=.088,z=.064
  const nose=(i,r)=>[.363+r*sin(PI*i/12),y+r*cos(PI*i/12),z]
  k.box(.189,y-.041,z,.35,.082,.014,steel)
  k.face(Array.from({length:13},(_,i)=>nose(i,.041).map((v,j)=>j===2?v+.007:v)),plain,steel,true)
  k.face(Array.from({length:13},(_,i)=>nose(i,.041).map((v,j)=>j===2?v-.007:v)),plain,steel)
  for(let i=0;i<12;i++)k.pipe(nose(i,.042),nose(i+1,.042),.006,iron,6)
  for(let i=1;i<12;i+=2)k.pipe(nose(i,.04),nose(i,.051),.005,bright,4)
  for(const s of sides){
    const v=y+s*.042
    k.pipe([.022,v,z],[.363,v,z],.006,iron,6)
    for(let i=0;i<16;i++){
      const x=.058+.0195*i
      k.box(x,v-.003+s*.004,z,.011,.009,.015,i%2?iron:bright)
    }
  }
  for(const s of sides)k.box(.221,.085,z+s*.007,.168,.005,.002,iron)
  k.pipe([.356,y,.071],[.356,y,.074],.008,iron,10)
  lathe(k,-.115,0,0,[[0,.116,.072],[.012,.138,.084],[.075,.139,.086],[.149,.132,.081],
    [.179,.114,.072],[.184,.001,.001]],0xe75c22,plain,24,.26)
  lathe(k,-.108,.164,-.003,[[0,.1,.079],[.049,.084,.071],[.054,.001,.001]],0xf6792e,plain,16,.27)
  k.box(-.057,.035,.08,.167,.109,.042,0xe96b28)
  k.box(-.19,.025,.079,.096,.129,.031,iron,rust)
  for(let j=0;j<7;j++)k.box(-.19,.041+j*.014,.097,.079,.006,.006,rubber)
  for(const x of [-.086,-.033]){
    k.pipe([x,.057,.098],[x,.057,.111],.01,steel,6)
    k.pipe([x,.057,.111],[x,.057,.112],.008,bright,6,.0003)
  }
  print(root,'chainsaw',-.058,.109,.1016,.118,.042)
  // Rear throttle, lockout and wrap-around anti-vibration grip.
  cord(k,[[-.209,.021,0],[-.35,.018,0],[-.383,.039,0],[-.363,.087,0],[-.293,.144,0],[-.205,.15,0]],.017,rubber)
  k.pipe([-.347,.105,0],[-.278,.152,0],.019,iron,10)
  k.pipe([-.296,.122,0],[-.252,.092,0],.009,red)
  cord(k,[[-.153,.022,-.075],[-.129,.061,-.115],[-.089,.215,-.121],[-.085,.26,-.083],
    [-.085,.26,.092],[-.095,.23,.121],[-.11,.123,.12],[-.118,.094,.085]],.014,rubber,plain,28)
  k.box(.004,.155,-.009,.014,.098,.18,iron)
  for(let i=0;i<5;i++)k.box(.012,.185+i*.013,0,.006,.005,.159,rubber)
  stud(k,-.177,.214,-.018,.025,rubber)
  for(let j=0;j<4;j++)k.box(-.088+j*.021,.215,0,.009,.005,.106,iron)
}
function shovel(k){
  k.pipe([-.443,.03,0],[.267,.03,0],.017,oak,12,.021,m.pine)
  for(const a of sides){
    cord(k,[[-.413,.03,0],[-.476,.03,.047*a],[-.504,.03,.061*a],[-.559,.03,.059*a]],.01,iron,plain,12)
    k.pipe([.261,.052,.019*a],[.261,.052,.092*a],.008,steel,8)
  }
  k.pipe([-.56,.03,-.068],[-.56,.03,.068],.018,0x9b5d31,10,.018,m.pine)
  for(const [x,l] of [[-.454,.06],[.183,.13]])k.pipe([x,.03,0],[x+l,.03,0],.023,iron,10,.02,rust)
  // A pressed central rib, rolled tread and burnished cutting point.
  const pt=(u,v)=>{
    const w=.102*(1-.987*u**3.8),a=2*v-1
    return [.26+.297*u,.012+.036*(a*a)*(1-u)+.029*u**4+.021*(1-abs(a))**6*(1-u),w*a]
  }
  for(const back of [false,true]){
    k.grid(12,10,rust,0x7e8582,(u,v)=>{
      const [x,y,z]=pt(u,v)
      return [x,y-(back?.004:0),z,.76+.24*u]
    },!back)
  }
  for(const v of [0,1])cord(k,Array.from({length:7},(_,i)=>pt(.39+i*.61/6,v)),.003,bright,plain,12)
}
function lamp(k){
  for(const flip of [false,true])k.grid(32,4,cloth,0x4c5347,(u,v)=>{
    const a=u*tau
    return [.085*sin(a),.014+.037*v+.01*cos(a),.099*cos(a),v===.5?1.51:.86]
  },flip)
  k.box(.061,.013,-.061,.04,.042,.027,iron)
  k.box(0,.008,.096,.096,.061,.03,0xc96a2f)
  k.box(0,.014,.118,.085,.05,.025,rubber)
  for(const [z,r,c] of [[.131,.026,iron],[.139,.024,bright],[.144,.021,rubber],[.148,.018,0xa1c9d7],[.151,.008,cream]]){
    k.pipe([0,.039,z-.008],[0,.039,z],r,c,18)
    k.pipe([0,.039,z],[0,.039,z+.001],r,c,18,.0001,c===0xa1c9d7?m.glass:plain)
  }
  stud(k,-.024,.069,.098,.009,rubber)
}
function radio(k,root){
  lathe(k,0,0,0,[[0,.034,.022],[.009,.04,.026],[.15,.04,.026],[.163,.035,.024],
    [.164,.001,.001]],0x606845,plain,20,.25)
  for(const s of sides){
    const x=.037*s
    k.box(x,.012,.016,.01,.141,.016,rubber)
    for(const h of [.018,.14])k.pipe([x,h,.024],[x,h,.028],.003,steel,6,.001)
  }
  k.box(0,.034,.025,.06,.059,.004,rubber)
  for(let j=0;j<8;j++)k.box(0,.038+.007*j,.027,.054-.0007*(j-4)**2,.003,.004,olive)
  k.box(0,.101,.026,.058,.036,.005,rubber)
  k.wall(0,.106,.029,.052,.025,m.glass,0x9fb493)
  print(root,'radio',0,.1185,.0295,.051,.025)
  for(let i=-1;i<=1;i++)k.box(i*.018,.013,.026,.014,.01,.005,i===1?red:iron)
  k.box(-.042,.097,0,.008,.038,.022,rubber)
  for(const x of [-.004,.023])lathe(k,x,.16,0,[[0,.011],[.02,.01],[.022,.001]],rubber,plain,10)
  lathe(k,-.026,.162,-.006,[[0,.008],[.025,.008],[.034,.004],[.161,.002],[.166,.0002]],iron)
  k.box(0,.031,-.03,.024,.113,.009,rubber)
}
function binoculars(k){
  for(const s of sides){
    const x=.047*s,y=.041
    const rows=[[-.086,.021],[-.079,.026],[-.059,.026],[-.057,.022],[-.032,.025],
      [-.017,.035],[.033,.038],[.048,.041],[.092,.041]]
    for(let i=1;i<rows.length;i++){
      const [z,r]=rows[i-1],[t,d]=rows[i]
      k.pipe([x,y,z],[x,y,t],r,i===3||i===7?iron:rubber,18,d)
    }
    for(const z of [-.068,.06,.073,.089])loop(k,x,y,z,z<0?.026:.041,z<0?.026:.041,.002,iron,'z')
    for(const v of sides){
      const z=v<0?-.086:.092,r=v<0?.021:.041
      k.pipe([x,y,z],[x,y,z+.001*v],r,iron,18,.84*r)
      k.pipe([x,y,z+.001*v],[x,y,z+.005*v],r*.84,0x477789,18,.0002,m.glass)
      if(v>0)k.pipe([x-.013,y+.012,z+.004],[x-.013,y+.012,z+.005],.006,0xbcded9,9,.0001)
    }
    k.box(.021*s,.034,-.005,.047,.023,.05,iron)
  }
  k.pipe([0,.058,-.057],[0,.058,.026],.014,iron,14)
  for(let j=0;j<6;j++)k.pipe([0,.058,-.043+j*.005],[0,.058,-.04+j*.005],.019,rubber,14)
  cord(k,[[-.077,.042,0],[-.104,.016,-.052],[-.057,.006,-.138],[.044,.007,-.124],[.096,.013,-.08],[.078,.04,.003]],.005,0x574936,cloth,30)
}
function cutters(k){
  for(const a of sides){
    const pt=t=>[-.362+t*.545,.023,a*(.103-.077*t)]
    k.pipe(pt(0),pt(1),.012,red,10)
    k.pipe(pt(0),pt(.301),.018,rubber,10,.017)
    for(let i=0;i<6;i++)k.pipe(pt(.021+.04*i),pt(.034+.04*i),.0184,iron,10)
    k.pipe(pt(.88),pt(1.08),.016,steel,8)
    const jaw=[[.174,.03],[.223,.049],[.281,.043],[.367,.017],[.377,.003],
      [.309,.005],[.281,.019],[.234,.011],[.195,.01]].map(([x,z])=>[x,a*z])
    blade(k,jaw,.023,.012,0x555b59,iron,rust)
    blade(k,[[.298,.009*a],[.371,.003*a],[.356,.014*a],[.298,.02*a]],.035,.001,bright)
    for(const x of [.211,.274])stud(k,x,.042,.026*a,.013,steel)
  }
  for(const x of [.211,.274])k.box(x,.035,0,.034,.009,.087,iron,rust)
  k.pipe([.09,.02,-.039],[.09,.02,0],.008,iron)
}
function bow(k){
  const y=.029
  // The belly, pistol grip and cut-in sight window, lying on the right cheek.
  const rows=[[-.215,0,-.021,.022,.011],[-.177,0,-.019,.024,.021],[-.121,0,-.016,.021,.026],
    [-.075,0,.003,.019,.034],[-.051,0,.004,.018,.026],[.008,0,-.003,.015,.02],
    [.023,0,-.002,.017,.023],[.036,0,-.003,.023,.031],[.043,0,-.005,.024,.032],
    [.046,-.016,-.005,.011,.031],[.093,-.016,-.013,.011,.028],[.131,-.014,-.02,.013,.024],
    [.15,-.003,-.022,.021,.022],[.17,0,-.021,.023,.02],[.215,0,-.021,.022,.011]]
    .map(([x,h,z,r,d])=>[x,y+h,z,r,d])
  loft(k,rows,0xa1552d,m.pine,16,a=>.94+.17*cos(4*a))
  const stave=[[.19,-.02,.022,.013]]
  for(let i=1;i<=30;i++){
    const [x,z]=stave.at(-1),t=(i-.5)/30
    const a=.148+.434*sin(.84*PI*t)-1.32*max(0,(t-.68)/.32)**1.65
    stave.push([x+.02*cos(a),z+.02*sin(a),.022-.014*t**1.9,.009+.005*(1-t)**2])
  }
  const [span,belly]=stave[26],string=belly+.014
  for(const s of sides){
    cord(k,rows.map(([x,h,z,r,d])=>[x,h+.88*r,z+s*.46*d]),.0028,flax,m.pine,38)
    const limb=stave.map(([x,z,w,d])=>[x*s,y,z,w,d])
    if(s<0)limb.reverse()
    loft(k,limb,0xc1753b,m.pine,12,a=>abs(sin(a))>.7?.53:1)
    cord(k,limb.map(([x,h,z,r])=>[x,h+r,z]),.0026,flax,m.pine,38)
    const tip=stave.slice(-5).map(([x,z,w,d])=>[x*s,y,z,w+.001,d+.0018])
    loft(k,s>0?tip:tip.reverse(),rubber,plain,10)
    const end=stave.at(-2)
    loop(k,s*end[0],y,end[1],.011,.012,.003,hemp,'x',cloth)
    cord(k,stave.slice(26,30).map(([x,z])=>[x*s,y,z+.014]),.0062,flax,cloth,10)
    k.pipe([.189*s,y,-.031],[.189*s,y,-.003],.017,iron,14)
    k.pipe([.189*s,y,-.003],[.189*s,y,.001],.013,steel,14,.011)
    k.pipe([.189*s,y,.001],[.189*s,y,.003],.006,rubber,6)
    for(let i=0;i<3;i++)loop(k,(.511+.006*i)*s,y,string,.011,.012,.003,0x806044,'x',cloth,9)
  }
  // The whole bow projects to about 60 pixels in a 720p supply pouch.
  k.pipe([-span,y,string],[span,y,string],.0069,0xffe9b4,8)
  k.pipe([-.042,y,string],[.142,y,string],.0076,0xc69458,8)
  k.pipe([.05,y,string],[.056,y,string],.008,brass,8)
  for(let i=0;i<9;i++){
    const t=i/8,x=-.073+i*.011,r=.022-.003*t,z=.004-.007*t
    loft(k,[[x,y,z,r,r+.01-.008*t],[x+.011,y,z,r,r+.008-.008*t]],i%3?0x633c27:0x875332,cloth,12)
  }
}
function rod(k){
  const y=.051
  k.pipe([-.716,y,0],[.732,y,0],.009,iron,9,.002)
  for(const [x,t,r] of [[-.735,-.689,.022],[-.69,-.517,.018],[-.516,-.409,.013],[-.408,-.337,.017]]){
    k.pipe([x,y,0],[t,y,0],r,r===.018||r===.017?hemp:rubber,10,r,r===.018?m.pine:plain)
  }
  k.pipe([-.469,y,0],[-.469,y,.064],.009,iron,7)
  for(const [x,r,c] of [[-.51,.038,iron],[-.482,.045,steel],[-.454,.039,0x6d8475],[-.426,.044,brass]]){
    k.pipe([x,y,.078],[x+.028,y,.078],r,c,16)
  }
  k.pipe([-.398,y,.078],[-.394,y,.078],.044,iron,16,.001)
  k.pipe([-.5,y+.036,.078],[-.46,y+.069,.108],.005,steel)
  k.pipe([-.46,y+.069,.108],[-.46,y+.083,.108],.01,rubber)
  let prev=[-.406,y,.102]
  for(const x of [-.21,.061,.281,.471,.615,.73]){
    const r=.009-.006*x,z=r*2.46
    k.pipe([x-.012,y,0],[x+.012,y,0],r,red,8)
    k.pipe([x-.01,y,0],[x,y,z-r],.002,steel)
    loop(k,x,y,z,r,r,.0018,bright,'x',plain,10)
    k.pipe(prev,[x,y,z],.00094,cream,4)
    prev=[x,y,z]
  }
}

function folds(k,id){
  const tarp=id==='tarp',rag=id==='cloth',wrap=id==='poultice',r=wrap?.087:rag?.123:.182
  const d=wrap?.113:rag?.169:.25,h=wrap?.019:rag?.016:.032
  const colors=tarp?[0x445643,0x39576c,0x3a7192]:wrap?[0x677344,0xb98b40,0x738249]:[0xaa9276,0xbaad93,0xcebea0]
  for(let i=0;i<3;i++){
    k.place(.004*cos(i*7),.005*sin(i*4),(i-1)*.03)
    cushion(k,0,h*.87*i,0,r*2,h,d,colors[i],3*i)
  }
  k.place(0,0)
  const y=2.63*h
  cord(k,[[-r*.89,y-.002,d*.39],[-r*.37,y,d*.411],[r*.35,y+.002,d*.402],[r*.9,y,d*.38]],.002,colors[0],cloth)
  if(rag){
    for(let j=0;j<5;j++)lathe(k,.049+.019*cos(13*j),y-.001,.013+.017*sin(21*j),
      [[0,.014,.009],[.002,.001,.001]],j%2?0x88634a:0xad8a65,cloth,9)
    for(let j=0;j<10;j++){
      const x=-.076+j*.006
      k.pipe([x,y-.002,.076],[x+.002,y-.014,.092+.006*cos(j)],.0015,hemp,4)
    }
  }else if(tarp){
    for(const a of sides){
      k.box(a*.094,0,0,.025,y+.003,d+.005,0x484736,cloth)
      k.box(a*.094,y+.003,.041,.033,.005,.039,iron)
      k.box(a*.094,y+.008,.041,.017,.002,.029,hemp)
      loop(k,a*.148,y-.001,.064,.01,.01,.0025,brass)
      stud(k,a*.148,y-.003,.064,.008,iron)
    }
  }else{
    band(k,0,y/2,0,y*.55,d*.54,flax)
    loop(k,0,y*.5,0,r,y*.56,.003,flax,'z',cloth)
    for(const a of sides)blade(k,[[.002,0],[a*.026,-.026],[a*.061,-.021],[a*.023,-.007]],y+.004,.001,0x526838,olive,cloth)
  }
}
function garment(k,id){
  const shell=id==='oilskin',fur=id==='hideWrap'
  const c=shell?0xdca432:fur?0x925433:0x396173,lining=shell?0x534535:fur?0xb99670:0x253d48
  const y=shell?.093:fur?.132:.142,top=y+(shell?.008:fur?.013:.023)
  cushion(k,0,0,0,.377,y*.67,.39,lining,6)
  cushion(k,0,y*.39,0,.385,y*.57,.386,c,1)
  if(fur){
    // Uneven overlapping flaps fastened with horn toggles. Follow the
    // split from the throat diagonally across the folded cloak.
    const seam=v=>[.1*v-.048+.013*sin(v*6),.14+.009*sin(v*7),.173-.236*v]
    for(const s of sides)k.grid(12,16,cloth,s>0?0x9c6038:0x824b30,(u,v)=>{
      const [x,h,z]=seam(v),wave=.008*sin(16*u+6*v)
      return [x*(1-u)+s*(.189+wave)*u,h-.076*u**4+wave+.005*s,z+.012*u*cos(18*u),.86+.14*sin(15*u+v)]
    },s<0)
    cord(k,Array.from({length:12},(_,i)=>seam(i/11)),.009,lining,cloth,24)
    for(const v of [.22,.54,.84]){
      const [x,h,z]=seam(v)
      cord(k,[[x-.065,h-.012,z],[x-.038,h+.018,z],[x+.026,h+.018,z],[x+.059,h,z-.008]],.005,0x5a3629,cloth,10)
      k.pipe([x+.034,h+.019,z-.026],[x+.021,h+.019,z+.022],.008,cream,8,.005)
    }
  }else if(!shell){
    // Baffled down, pinched at each stitched channel.
    for(let i=-2;i<=2;i++)cushion(k,0,y*.73,i*.072,.37,.055,.085,i%2?c:0x426c7b,i)
  }else{
    k.grid(20,13,cloth,c,(u,v)=>{
      const q=u*2-1,t=cos(q*17+v*3)*sin(v*15+q*5)
      return [q*(.176+.006*t),y*(.95-.17*q**6)+.005*t,(.5-v)*.365,.94+.05*t]
    })
  }
  if(!fur)for(const a of sides){
    // Sleeves turned inward, ribbed cuffs, flapped hand pockets.
    const path=[[-.188,.066,.111,.042,.062],[-.163,.084,.113,.051,.063],
      [-.113,y+.013,.125,.047,.056],[-.052,y+.019,.14,.037,.044],[-.028,y+.02,.143,.032,.043]]
    const rows=path.map(([x,...p])=>[x*a,...p])
    loft(k,a>0?rows:rows.reverse(),c,cloth,14,(angle,t)=>.93+.07*cos(4*angle+21*t))
    for(let j=0;j<4;j++)loop(k,a*(.032+.006*j),y+.018,.143,.034,.045,.0037,lining,'x',cloth,14)
    cushion(k,a*.098,top-.01,-.008,.114,.023,.077,c,a)
    k.box(a*.098,top+.012,-.033,.094,.002,.005,lining,cloth)
    stud(k,a*.098,top+.013,-.015,.0055,brass)
  }
  if(!fur){
    k.box(0,y*.79,-.018,.018,top-y*.79,.259,lining,cloth)
    for(let i=0;i<8;i++)stud(k,0,top,-.077+i*.024,.0039,brass)
  }
  // Hood opening and the rolled facing cast a real shadow into the neck.
  cushion(k,0,y*.68,-.129,.203,.068,.153,lining,2)
  const edge=Array.from({length:17},(_,i)=>{
    const a=.54+i*(tau-1.08)/16
    return [.104*sin(a),top+.028-.022*cos(a),-.13+.085*cos(a)]
  })
  cord(k,edge,fur?.027:.017,fur?0xd5b581:c,cloth,30)
  if(!shell){
    k.grid(64,10,cloth,fur?0xe4c290:0xc5b295,(u,v,i)=>{
      const a=.54+u*(tau-1.08),b=v*tau
      const nap=sin(i*7+b*3)*cos(i*.7-b*5),r=(fur?.035:.024)+nap*.007
      return [(.104+r*cos(b))*sin(a),top+.028-.022*cos(a)+r*sin(b),
        -.13+(.085+r*cos(b))*cos(a),.85+nap*.29]
    })
  }else for(const s of sides){
    cord(k,[[s*.052,top+.019,-.063],[s*.042,top+.014,-.023],[s*.055,top+.018,.028]],.003,cream,cloth,10)
    stud(k,s*.055,top+.018,.028,.006,lining)
  }
}
function torch(k){
  k.pipe([-.289,.041,.004],[.156,.041,-.004],.017,0x896440,10,.024,m.bark)
  for(let j=0;j<10;j++){
    const x=.111+j*.018,r=.026+.016*sin(j*.32)
    k.pipe([x,.042,0],[x+.021,.042,0],r,j%3?0x5d381f:0xb5712c,12,r+.003,cloth)
    loop(k,x,.042,0,r,r,.003,0xd19243,'x',cloth,14)
  }
  k.pipe([.288,.042,0],[.314,.042,0],.031,0x402e23,10,.002,m.bark)
}
function snare(k){
  loop(k,.024,.012,0,.129,.093,.0031,steel,'y',plain,32)
  loop(k,-.104,.013,0,.012,.01,.0034,iron,'y')
  cord(k,[[-.103,.014,0],[-.148,.006,.041],[-.195,.007,.01],[-.165,.024,-.016]],.0027,steel)
  k.pipe([-.178,.017,-.094],[-.147,.018,.069],.016,oak,9,.011,m.bark)
  for(let j=0;j<5;j++)loop(k,-.164,.017,-.018+j*.005,.016,.016,.0025,steel,'z',plain,12)
}
function flare(k,root){
  k.pipe([-.141,.02,0],[.125,.02,0],.017,red,16,.017,cloth)
  for(const [x,l,c] of [[-.153,.021,rubber],[.056,.012,cream],[.079,.007,cream],[.116,.036,0x992722]]){
    k.pipe([x,.02,0],[x+l,.02,0],.02,c,16)
  }
  k.pipe([.152,.02,0],[.155,.02,0],.02,0x8e3027,16,.001)
  k.pipe([-.153,.02,0],[-.155,.02,0],.02,rubber,16,.001)
  print(root,'flare',-.016,.0371,0,.114,.026,true)
}
function salt(k,root){
  lathe(k,0,0,0,[[0,.042],[.004,.044],[.129,.044],[.133,.042],[.133,.001]],0x345574,plain,24)
  for(const h of [.004,.131])loop(k,0,h,0,.043,.043,.003,steel,'y',plain,24)
  stud(k,0,.133,.014,.019,steel)
  for(let j=-1;j<=1;j++)stud(k,j*.009,.142,.014,.0026,iron)
  print(root,'salt',0,.067,0,.123,.089,false,.0446)
}

// Turn a case around its own axis. Radii and stations are fractions of its
// width and length. Bright longitudinal streaks catch light on small brass
// even when all the metal shares the district's matte pickup material.
function round(k,x,y,z,r,h,kind,tilt=0,yaw=0){
  const copper=0xc27342,gold=kind==='762'?0xb96d43:0xe0b355
  const c=cos(tilt),s=sin(tilt)
  k.place(x,z,yaw*2/PI,y)
  function spin(color,profile,n=10){
    k.grid(n,profile.length-1,plain,color,(u,v,i,j)=>{
      const [t,d,l=1]=profile[j],a=u*tau,b=r*d*sin(a)
      return [h*t*s+b*c,h*t*c-b*s,r*d*cos(a),l*(.94+.29*cos(a*3-.6)+.13*sin(a))]
    })
  }
  const shell=kind==='12g',pistol=kind==='45'||kind==='9',spent=kind==='spent'
  spin(gold,[[0,.32],[0,1],[.049,1],[.055,.78,.52],[.093,.8,.55],[.106,.94],[shell?.32:.14,.94]])
  spin(steel,[[.003,.001],[0,.32]],8)
  if(shell){
    spin(0xcd3528,[[.32,.9,.69],[.34,.94],[.95,.94],[1,.86],[1,.64,.72],[.98,.01,.52]],16)
    for(let i=0;i<8;i++)spin(0xed523b,[[.39+i*.076,.94],[.405+i*.076,.964],[.422+i*.076,.94,.76]],16)
  }else if(pistol){
    spin(gold,[[.14,.94],[.72,.93],[.74,.87,.7]])
    spin(copper,[[.74,.84],[.88,.8],[.975,.6],[1,.37],[.98,.32,.42],[.93,.01,.15]])
  }else{
    const shoulder=spent?.8:kind==='762'?.55:.62,neck=spent?1:.76
    spin(gold,[[.14,.94],[shoulder,kind==='762'?.76:.86],[shoulder+.07,.58,1.18],[neck,.57]])
    if(spent){
      spin(0xf0ca76,[[1,.57],[1,.43],[.87,.39,.12],[.84,.001,.05]])
    }else{
      spin(copper,[[.76,.54],[.85,.49],[.94,.29],[1,.02]])
      if(kind==='556')spin(0x76b44d,[[.9,.41],[.957,.29],[1.01,.02]])
    }
  }
  k.place(0,0)
}
function serviceCarton(k,root){
  const ochre=0xc89a45,black=0x1e1f1e
  k.box(0,0,0,.211,.096,.176,ochre)
  k.box(0,.004,0,.213,.022,.178,black)
  k.box(0,.096,0,.208,.009,.173,black)
  // L-shaped sleeve pulled back over the corner of a black cell tray.
  k.box(-.044,.105,0,.126,.034,.179,ochre)
  k.box(.063,.105,-.046,.088,.034,.087,ochre)
  k.box(.019,.137,-.046,.004,.003,.088,black)
  k.box(-.106,.105,0,.007,.038,.18,flax)
  for(const x of [.042,.083])for(const z of [.019,.062]){
    round(k,x,.104,z,.019,.049,'45')
    k.box(x,.105,z+.021,.041,.016,.003,black)
  }
  cartonPrint(root,'ammo45',[0,.061,.0887,.2,.068],[0,.061,-.0887,.2,.068,'back'],[-.044,.1396,0,.117,.12,'top'])
}
function pistolTray(k,root){
  const blue=0x264666,silver=0xc5d3da
  k.box(-.051,0,0,.245,.089,.143,blue)
  k.box(-.139,.002,0,.024,.088,.145,silver)
  k.box(-.119,.002,0,.005,.088,.145,silver)
  k.box(.122,.004,0,.103,.026,.14,silver)
  k.box(.122,.03,0,.103,.005,.137,0x26303b)
  for(const s of sides)k.box(.122,.015,s*.069,.103,.04,.005,silver)
  k.box(.173,.004,0,.006,.054,.144,blue)
  for(let i=0;i<4;i++)round(k,.17,.051,(i-1.5)*.032,.015,.098,'9',PI/2,PI)
  cartonPrint(root,'ammo9',[-.022,.045,.0722,.178,.078],[-.022,.045,-.0722,.178,.078,'back'],[-.022,.0901,0,.178,.125,'top'])
}
function buckshot(k,root){
  const crimson=0x9e2a21,wax=0xe8dcb8
  k.box(-.036,0,0,.209,.204,.158,crimson)
  k.box(-.036,.037,0,.211,.103,.161,wax)
  k.box(-.036,.015,0,.211,.006,.16,wax)
  k.box(-.036,.182,0,.21,.008,.16,0x621c16)
  k.box(-.036,.19,0,.216,.027,.165,0xbd3424)
  for(const d of sides)k.box(-.036,.206,.081*d,.074,.008,.005,wax)
  // Two high brass hulls and one on its side with the rolled mouth exposed.
  round(k,.104,0,-.039,.031,.159,'12g')
  round(k,.112,0,.029,.031,.156,'12g',.12)
  round(k,-.068,.031,.118,.031,.163,'12g',PI/2,-.06)
  cartonPrint(root,'ammo12g',[-.036,.089,.0812,.203,.1],[-.036,.089,-.0812,.203,.1,'back'],[-.036,.2177,0,.181,.127,'top'])
}
function fieldPack(k,root){
  const drab=0x465836,rim=0x748052,kraft=0x8f7a56
  // Rolled seams, key tab and two bindings over a pressed steel tin.
  lathe(k,0,0,0,[[0,.165,.088],[.006,.18,.099],[.015,.178,.097],[.117,.178,.097],
    [.121,.181,.1],[.131,.181,.1],[.132,.17,.088],[.132,.001,.001]],drab,plain,32,.19)
  for(const y of [.007,.125])lathe(k,0,y,0,[[0,.181,.1],[.006,.182,.101],[.009,.177,.096]],rim,plain,32,.19)
  for(const d of sides){
    const x=.135*d
    k.box(x,.001,0,.036,.134,.201,kraft,cloth)
    for(const j of sides)band(k,x+.009*j,.068,0,.07,.103,0xd9bb80,.17)
  }
  loop(k,-.071,.142,-.068,.029,.013,.004,steel)
  k.box(-.027,.139,-.068,.052,.005,.009,steel)
  k.box(.005,.133,-.068,.016,.016,.021,iron)
  for(let i=0;i<3;i++)round(k,-.087+.009*i,.014,.119+.031*i,.014,.174,'762',PI/2,.07-.065*i)
  cartonPrint(root,'ammo762',[0,.066,.098,.223,.092],[0,.066,-.098,.223,.092,'back'],[0,.133,0,.207,.103,'top'])
}
function natoCan(k,root){
  const paint=0x3e4732,edge=0x747c51,clip=0x848769
  k.box(-.032,0,0,.25,.185,.149,paint)
  k.box(-.032,.004,0,.253,.012,.153,edge)
  k.box(-.032,.177,0,.256,.009,.155,rubber)
  k.box(-.032,.186,0,.264,.032,.16,paint)
  k.box(-.032,.214,0,.267,.008,.162,edge)
  for(const s of sides){
    k.box(-.032+s*.112,.017,0,.01,.159,.153,edge)
    k.box(-.032+s*.065,.222,0,.036,.012,.041,iron)
    k.pipe([-.154,.187,s*.049],[-.154,.187,s*.072],.012,steel,8)
  }
  cord(k,[[-.1,.225,0],[-.099,.268,0],[-.079,.284,0],[.014,.284,0],[.035,.271,0],[.036,.225,0]],.008,edge,plain,18)
  k.pipe([-.076,.284,0],[.013,.284,0],.012,0x363b29,10)
  k.box(.099,.123,0,.012,.085,.074,clip)
  k.box(.108,.111,0,.008,.087,.045,paint)
  k.pipe([.111,.192,-.04],[.111,.192,.04],.009,steel,8)
  // A clip tucked under the side latch, with its green tips above the lid.
  k.box(.112,.055,.015,.043,.018,.074,iron)
  k.place(.143,.026,.28)
  k.box(0,.055,0,.035,.021,.15,iron)
  k.box(.017,.064,0,.006,.017,.15,clip)
  k.place(0,0)
  for(let j=-2;j<=2;j++)round(k,.143+j*.012,.073,.026+j*.027,.0136,.177,'556',.12)
  cartonPrint(root,'ammo556',[-.032,.097,.0753,.205,.129],[-.032,.097,-.0753,.205,.129,'back'])
}
function huntingBox(k,root){
  const pine=0x244933,ivory=0xf2e2b8
  k.box(0,0,0,.304,.084,.141,pine)
  k.box(0,.007,0,.307,.008,.144,ivory)
  k.box(0,.084,0,.307,.01,.144,ivory)
  k.box(0,.094,0,.297,.008,.131,0x162f23)
  for(const x of [-.115,.115])k.pipe([x-.025,.096,-.074],[x+.025,.096,-.074],.012,brass,10)
  // The deep cream lid stands open behind five individual slotted wells.
  k.box(0,.091,-.083,.309,.143,.021,pine)
  k.box(0,.102,-.071,.291,.123,.01,ivory)
  k.box(0,.222,-.082,.314,.012,.033,ivory)
  k.box(0,.231,-.082,.042,.012,.015,brass)
  for(let i=-2;i<=2;i++){
    const x=i*.057
    k.box(x,.102,0,.053,.013,.086,0x456749)
    stud(k,x,.114,0,.026,rubber)
    round(k,x,.114,0,.021,.183,'308')
  }
  cartonPrint(root,'ammo308',[0,.05,.0713,.267,.063],[0,.159,-.094,.276,.111,'back'])
}

function shopMat(k){
  const canvas=0x887751,blue=0x37454b,polish=0xc5c6ba
  k.box(0,0,0,.367,.013,.238,0x51442f,cloth)
  k.box(0,.012,0,.356,.004,.227,canvas,cloth)
  for(const s of sides){
    k.box(0,.016,s*.107,.348,.007,.008,hemp,cloth)
    k.box(s*.171,.016,0,.008,.007,.211,hemp,cloth)
    for(const j of sides){
      stud(k,j*.155,.016,s*.09,.009,brass)
      stud(k,j*.155,.02,s*.09,.005,rubber)
    }
  }
  // Blued carrier with a milled recess and bright bearing surfaces.
  k.box(-.036,.016,-.046,.214,.049,.062,blue)
  k.box(-.043,.065,-.046,.117,.003,.034,0x172125)
  k.box(-.037,.068,-.046,.071,.003,.011,iron)
  for(const d of sides)k.box(-.039,.065,-.046+.024*d,.197,.005,.005,steel)
  for(const x of [-.124,.041])stud(k,x,.065,-.046,.009,steel)
  loft(k,[[.063,.04,-.046,.023,.023],[.083,.04,-.046,.023,.023],[.087,.04,-.046,.014,.014],
    [.135,.04,-.046,.014,.014],[.138,.04,-.046,.023,.023],[.154,.04,-.046,.023,.023]],blue)
  for(const x of [.085,.126,.14])k.pipe([x,.04,-.046],[x+.006,.04,-.046],.018,polish,10)
  // Coil is a single continuous helix. The guide is visible through it.
  k.pipe([-.15,.031,.025],[.036,.031,.025],.004,blue,8)
  cord(k,Array.from({length:85},(_,i)=>[-.146+i*.00212,.032+.013*cos(i*PI/3),.025+.013*sin(i*PI/3)]),
    .0028,polish,plain,112)
  for(const x of [-.15,.033])k.pipe([x,.032,.025],[x+.006,.032,.025],.017,iron,10)
  cord(k,[[.055,.025,.011],[.059,.025,.065],[.085,.025,.08],[.128,.025,.074],
    [.144,.025,.056],[.142,.025,.009],[.098,.025,.005]],.008,blue,plain,24,true)
  cord(k,[[.094,.025,.004],[.094,.025,.036],[.115,.025,.055]],.005,steel)
  for(const x of [-.13,-.055]){
    k.pipe([x,.022,.074],[x+.06,.022,.074],.006,blue,8)
    k.pipe([x,.022,.074],[x+.008,.022,.074],.009,polish,8)
  }
}
function powderTin(k,root){
  const enamel=0xa32920,black=0x222220
  // Flat cheeks on an eight-sided pressed tin. Rolled lips catch the light.
  function pressed(y,h,w,d,color){
    const rim=[[-w+.023,-d],[w-.023,-d],[w,-d+.019],[w,d-.019],
      [w-.023,d],[-w+.023,d],[-w,d-.019],[-w,-d+.019]]
    blade(k,rim,y+h/2,h/2,color,color)
  }
  pressed(0,.012,.102,.063,black)
  pressed(.012,.221,.099,.06,enamel)
  pressed(.026,.023,.1,.061,black)
  pressed(.189,.026,.1,.061,black)
  pressed(.231,.009,.102,.063,steel)
  pressed(.24,.009,.099,.06,black)
  for(const s of sides)for(const y of [.056,.18]){
    k.box(0,y,s*.06,.143,.004,.004,0xe45c38)
  }
  lathe(k,.04,.249,0,[[0,.046],[.012,.033],[.02,.033],[.022,.039],[.049,.039],[.052,.035],[.052,.001]],brass,plain,24)
  for(let i=0;i<24;i++){
    const x=.04+.039*sin(i*PI/12),z=.039*cos(i*PI/12)
    k.pipe([x,.272,z],[x,.296,z],.0027,0xe9c26b,5)
  }
  loop(k,.04,.301,0,.029,.029,.002,0x977039)
  cartonPrint(root,'gunpowder',[0,.119,.0608,.147,.111],[0,.119,-.0608,.147,.111,'back'])
}
function rangePouch(k){
  const duck=0x474639
  cushion(k,-.055,0,-.034,.215,.082,.149,duck)
  cushion(k,-.055,.05,-.064,.219,.032,.103,0x686546,1,-.017)
  loop(k,-.053,.047,.039,.094,.031,.007,0x282b25,'z',cloth,22)
  k.box(-.056,.084,-.06,.035,.007,.094,0x393d32,cloth)
  stud(k,-.056,.091,-.032,.009,brass)
  cord(k,[[.02,.051,.055],[.089,.023,.04],[.142,.005,-.005],[.128,.006,-.044]],.004,hemp)
  for(const [x,z,a] of [[-.16,.094,.15],[-.052,.139,.71],[.038,.14,.91],[.079,.041,-.57],[.124,.122,.59]]){
    round(k,x,.018,z,.017,.086,'spent',PI/2,a)
  }
  round(k,.092,0,-.038,.018,.09,'spent')
  round(k,.134,0,-.062,.018,.084,'spent')
  round(k,-.008,.045,.021,.017,.084,'spent',1.84,-1.38)
}

export function survivalItemModel(id,material){
  const root=new T.Group(),k=masonry()
  root.name=id
  switch(id){
    case 'rope':case 'twine':case 'wire':case 'climbing':coil(k,id);break
    case 'fiber':case 'herbs':case 'feather':sheaf(k,id);break
    case 'hide':pelt(k);break
    case 'bone':bone(k);break
    case 'resin':case 'charcoal':scraps(k,id);break
    case 'tape':case 'bandage':roll(k,id);break
    case 'battery':battery(k,root);break
    case 'bottle':case 'dirtyWater':case 'cleanWater':glassBottle(k,root,id);break
    case 'canteen':canteen(k);break
    case 'tarp':case 'cloth':case 'poultice':folds(k,id);break
    case 'salt':salt(k,root);break
    case 'seeds':case 'note':case 'purifyTab':packet(k,root,id);break
    case 'jerrycan':
      jerry(k,0,0,0,0xbd3b24)
      k.pipe([-.123,.423,0],[-.183,.493,0],.021,iron,10,.017,rust)
      k.pipe([-.177,.486,0],[-.191,.502,0],.022,steel,10,.021)
      break
    case 'parts':parts(k);break
    case 'ammo45':serviceCarton(k,root);break
    case 'ammo9':pistolTray(k,root);break
    case 'ammo12g':buckshot(k,root);break
    case 'ammo762':fieldPack(k,root);break
    case 'ammo556':natoCan(k,root);break
    case 'ammo308':huntingBox(k,root);break
    case 'gunParts':shopMat(k);break
    case 'gunpowder':powderTin(k,root);break
    case 'brass':rangePouch(k);break
    case 'flare':flare(k,root);break
    case 'arrow':arrows(k);break
    case 'fish':case 'saltedFish':fish(k,id==='saltedFish');break
    case 'cookedFish':case 'cookedRabbit':case 'cookedVenison':roast(k,id);break
    case 'jerky':jerky(k);break
    case 'stew':case 'cookpot':pot(k,id==='stew');break
    case 'modernAxe':axe(k);break
    case 'chainsaw':saw(k,root);break
    case 'shovel':shovel(k);break
    case 'headlamp':lamp(k);break
    case 'radio':radio(k,root);break
    case 'binoculars':binoculars(k);break
    case 'boltcutters':cutters(k);break
    case 'torch':torch(k);break
    case 'bow':bow(k);break
    case 'fishingRod':rod(k);break
    case 'snare':snare(k);break
    case 'oilskin':case 'hideWrap':case 'parka':garment(k,id);break
    default:throw Error('Unknown survival item '+id)
  }
  k.finish(root,material??new T.MeshStandardMaterial({vertexColors:true,roughness:.79}),id)
  // Bake contact into the vertices. Gear-view resets the root's position,
  // and pickups clone the template with static child transforms.
  const bounds=new T.Box3().setFromObject(root)
  for(const part of root.children)part.geometry.translate(0,-bounds.min.y,0)
  return root
}
