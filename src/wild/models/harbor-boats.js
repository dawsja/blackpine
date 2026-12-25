import {masonry,finishId as m} from '../urban-batch.js'
import {red,cream,sea,iron,tar,ring,solid} from './quayside.js'
import {waveHeight} from '../waves.js'

const {sin,cos,PI}=Math
const rail=0xb9bab2,line=0x574d40,oak=0xb99667,navy=0x334955

// Loft all seams from the same station table. The outer planks turn
// over the rail, return inside and meet the sole. Each strake wraps the
// square stern with outward-facing triangles. Both sides converge at the
// stem, including below the waterline where waves expose the forefoot.
function hull(k,length,beam,freeboard,paint,type){
  const small=type==='skiff',fishing=type==='trawler',half=length*.5
  const n=32,sole=small?.26:fishing?.78:.82
  function station(t,s,h,w){
    const stern=fishing?.84:small?.71:.65
    const breadth=1-(1-stern)*Math.max(0,1-t*2.5)**2
    const entry=Math.max(0,(t-.55)/.45)
    const x=s*w*beam*.5*breadth*(1-entry**(fishing?2.16:1.68))
    const y=freeboard*(1+.36*t**4-.061*sin(PI*t))*h
    return [x,y,length*(t-.5)-length*(1-h)*.057*t**4]
  }
  const planks=small?6:4
  const bands=[[-.82,.12],[-.49,.61,0x6e3025],[-.16,.834,0x873d2c],[.13,.909,tar],[.204,.926,cream]]
  for(let i=1;i<=planks;i++)bands.push([.204+.726*i/planks,.926+.074*i/planks,paint])
  bands.push([.948,1.027,iron],[1.018,1.027,small?woodBrown:navy],[1.052,1.01,cream],
    [1.052,.926,oak],[.97,.926,woodBrown],[sole,small?.83:.91,small?0xb39773:0xa29e88])
  const end=(i,s,j)=>station(i/n,s,bands[j][0],bands[j][1])
  for(let j=1;j<bands.length;j++){
    const tile=small||j>=bands.length-3?m.pine:m.rust,tint=bands[j][2]
    for(const s of [-1,1]){
      // Split long planks into four UV islands to preserve the grain.
      for(let i=0;i<n;i+=8)k.grid(8,1,tile,tint,(u,v,a,b)=>[
        ...end(i+a,s,j-1+b),.81+.17*v+.04*cos((i+a)*1.71)
      ],s>0)
    }
    k.panel(end(0,1,j-1),end(0,-1,j-1),end(0,-1,j),end(0,1,j),tile,tint,.79,.98)
  }
  const top=bands.length-3
  for(const s of [-1,1]){
    for(let i=0;i<n;i++){
      const p=end(i,s,top),q=end(i+1,s,top)
      if(!small){
        const up=(a,h)=>[a[0],a[1]+h,a[2]]
        if(i%4===0){
          k.pipe(p,up(p,.66),.031,rail,6)
          k.pipe(p,up(p,.078),.054,iron,6)
        }
        for(const h of [.31,.66])k.pipe(up(p,h),up(q,h),.024,rail,5)
      }else if(i%3===1){
        k.pipe(end(i,s,top+2),p,.034,woodBrown,5,.043,m.pine)
      }
    }
    const reg=fishing?m.trawl:small?m.pnw:m.yacht
    // Numbers follow the curve of each bow, legible on both sides.
    k.grid(6,1,reg,0xffffff,(u,v)=>station(.725+s*(.5-u)*.115,s,.459+.324*v,.998))
    if(!small)for(const i of [5,16,27]){
      const p=end(i,s,top),x=p[0]+s*.187
      const h=p[1]-.183
      k.pipe([p[0],p[1]+.33,p[2]],[x,h,p[2]],.019,line,4)
      k.pipe([x,h,p[2]],[x,h-.12,p[2]],.057,navy,9,.13)
      k.pipe([x,h-.12,p[2]],[x,h-.58,p[2]],.13,cream,10,.127,m.cloth)
      k.pipe([x,h-.58,p[2]],[x,h-.661,p[2]],.127,navy,9,.045)
    }
    // Four low fairleads with two horns on a cast flange.
    for(const i of [3,25]){
      const [x,y,z]=end(i,s,top)
      k.box(x,y,z,.112,.028,.39,iron,m.rust)
      for(const a of [-1,1])k.pipe([x,y,z+.064*a],[x,y+.111,z+.096*a],.027,rail)
      k.pipe([x,y+.112,z-.196],[x,y+.112,z+.196],.026,rail)
    }
  }
  const last=bands.length-1
  for(let i=0;i<n;i+=8){
    k.grid(8,8,m.deck,oak,(u,v,a,b)=>[...end(i+b,u*2-1,last),.76+.24*sin(PI*u),v,u],true)
  }
  k.grid(1,n,m.rust,0x70291d,(u,v,a,b)=>end(b,u*2-1,0))
  k.pipe(station(1,0,-.82,0),station(1,0,1.07,0),small?.036:.071,small?oak:iron,8)
  if(!small){
    const [x,y,z]=end(0,1,top)
    for(const s of [-1,1]){
      const side=x*s
      for(const dy of [.31,.66])k.pipe([side,y+dy,z],[s*.49,y+dy,z],.026,rail)
      k.pipe([s*.49,y,z],[s*.49,y+.66,z],.032,rail)
      k.pipe([s*.267,y+.21,z],[s*.267,-.09,z-.24],.027,rail)
    }
    for(let i=0;i<5;i++)k.pipe([-.267,y+.041-i*.233,z-.04-i*.041],[.267,y+.041-i*.233,z-.04-i*.041],.029,rail)
    k.place(0,0,2)
    k.wall(fishing?1.03:.613,freeboard*.398,half+.013,fishing?1.25:.611,freeboard*.257,fishing?m.shirley:m.wren)
    k.place(0,0)
  }else skiffFittings(k,half,station)
  return [end(3,1,top),end(25,1,top)]
}

function skiffFittings(k,half,station){
  for(const u of [.16,.45,.71]){
    const [w,y,z]=station(u,1,.74,.91)
    k.box(0,y,z,w*2,.078,.337,oak,m.pine)
    for(const s of [-1,1]){
      k.box(s*w*.82,.1,z,.071,y-.09,.247,woodBrown,m.pine)
      for(const a of [-1,1])k.pipe([s*w*.8,y+.071,z+a*.116],[s*w*.8,y+.083,z+a*.116],.014,iron)
    }
  }
  for(const s of [-1,1]){
    k.pipe([s*.24,.522,-1.73],[s*.45,.55,.841],.032,oak,7,.038,m.pine)
    k.pipe([s*.24,.522,-1.73],[s*.253,.526,-1.51],.037,woodBrown,7)
    for(const rev of [false,true])k.grid(4,6,m.pine,oak,(u,v)=>[s*(.45-.151*v)+(.056+.161*sin(v*2.51))*(u-.5),.55+.035*sin(u*PI),.84+.68*v],rev)
  }
  // Portable tank, carrying handle, screw cap and fuel hose.
  k.box(.351,.172,-1.97,.398,.21,.359,red,m.rust)
  k.box(.351,.378,-1.97,.313,.049,.332,red)
  k.pipe([.463,.398,-1.912],[.463,.469,-1.912],.056,tar,8)
  k.flat(.331,.429,-2,.171,.084,m.fuel)
  k.pipe([.241,.384,-1.94],[.051,.409,-2.44],.014,tar)
  // Outboard leg and a tapered, rounded cowling.
  k.box(0,.19,-half,.46,.31,.21,iron,m.rust)
  k.pipe([0,-.35,-half-.22],[0,.61,-half-.18],.083,iron,7,.135)
  const rows=[[.48,.14,.16],[.61,.209,.32],[.712,.221,.355],[.763,.218,.354],[.919,.209,.312],[.967,.165,.268],[.993,0,0]]
  for(let j=1;j<rows.length;j++){
    k.grid(14,1,m.rust,j===3?red:navy,(u,v,i,b)=>{
      const [y,w,d]=rows[j-1+b],a=-u*2*PI
      return [w*cos(a),y,-half-.21+d*sin(a)]
    })
  }
  k.pipe([0,.58,-half],[-.33,.58,.62-half],.027,iron)
  k.pipe([-.31,.58,.6-half],[-.432,.58,.87-half],.038,tar)
  k.pipe([0,-.17,-half-.12],[0,-.17,-half-.51],.079,iron,8,.043)
  for(let j=0;j<3;j++){
    const a=2*PI*j/3
    k.pipe([0,-.17,-half-.46],[.18*cos(a),-.17+.18*sin(a),-half-.456],.032,rail,5,.048)
  }
  coil(k,-.069,.208,1.211,.163)
}
function coil(k,x,y,z,r){
  for(let i=0;i<32;i++){
    const p=j=>[x+(r-.0016*j)*cos(j*.57),y+.001*j,z+(r-.0016*j)*sin(j*.57)]
    k.pipe(p(i),p(i+1),.015,0xb7a682,4)
  }
}
const woodBrown=0x896348
// Each station of the pilothouse is an octagon. The raked windows
// share their corner posts and there is a continuous brow over the glass.
function house(k,rows,paneIndex,c){
  function corner(i,j){
    const [y,w,d,z,ch]=rows[j],points=[[-w,d-ch],[ch-w,d],[w-ch,d],[w,d-ch],[w,ch-d],[w-ch,-d],[ch-w,-d],[-w,ch-d]]
    const p=points[i%8]
    return [p[0],y,p[1]+z]
  }
  for(let j=1;j<rows.length;j++){
    for(let i=0;i<8;i++){
      const p=corner(i,j-1),q=corner(i+1,j-1),r=corner(i+1,j),a=corner(i,j)
      const pane=j===paneIndex
      k.panel(p,q,r,a,pane?m.glass:j===1?5:m.rust,pane?0x90b5be:j===2?c:cream,pane?.43:.69,pane?1.18:1)
      if(pane){
        const n=i%2?i===1||i===5?3:4:1
        for(let b=0;b<n;b++){
          const f=b/n
          k.pipe(p.map((v,l)=>v+(q[l]-v)*f),a.map((v,l)=>v+(r[l]-v)*f),.049,cream,6)
        }
      }
      k.pipe(a,r,pane?.061:.037,j===1?iron:c,6)
    }
  }
  const j=rows.length-1
  k.face(Array.from({length:8},(_,i)=>{
    const [x,y,z]=corner(i,j)
    return [x,y,z,.5+x/(2*rows[j][1]),.5+(z-rows[j][3])/(2*rows[j][2])]
  }),6,cream)
}
function trawler(k){
  const leads=hull(k,13.6,4.64,1.26,sea,'trawler')
  house(k,[[.83,1.51,2.01,.91,.48],[2.11,1.48,1.99,.91,.43],[2.24,1.51,2.04,.91,.46],
    [3.36,1.67,2.18,.91,.54],[3.43,1.86,2.41,.91,.61],[3.56,1.85,2.4,.91,.61]],3,red)
  for(const s of [-1,1]){
    k.place(0,.91,s)
    for(const x of [-.95,.05,1.05]){
      k.pipe([x,1.727,1.46],[x,1.727,1.559],.203,iron,16,.191,m.rust)
      k.pipe([x,1.727,1.555],[x,1.727,1.575],.153,navy,14)
      for(let j=0;j<8;j++){
        const a=PI*j*.25,v=x+.171*cos(a),h=1.727+.171*sin(a)
        k.pipe([v,h,1.559],[v,h,1.573],.014,rail,5)
      }
    }
    k.wall(.27,1.936,1.508,1.277,.242,m.shirley)
  }
  k.place(0,0,2)
  k.box(.423,.951,1.129,.845,1.97,.078,iron,m.rust)
  k.wall(.423,1.014,1.177,.775,1.86,26)
  k.box(.423,2.029,1.21,.523,.586,.067,navy,m.glass)
  k.pipe([.157,1.73,1.19],[.351,1.73,1.19],.027,rail)
  ring(k,-.546,1.81,1.277,.324)
  k.place(0,0)
  for(const s of [-1,1]){
    k.pipe([s*1.46,3.61,-.81],[s*1.46,3.61,2.68],.043,iron)
    k.pipe([s*.31,2.31,3.019],[s*.924,3.12,3.137],.026,tar,5)
    k.pipe([s*.924,3.12,3.137],[s*.405,2.974,3.124],.021,tar,4)
    k.pipe([s*1.33,3.56,2.69],[s*1.33,3.789,2.69],.099,s>0?red:sea,8)
    k.pipe([s*1.04,3.57,2.31],[s*1.04,3.77,2.31],.056,iron)
    k.pipe([s*1.04,3.79,2.26],[s*1.04,3.79,2.53],.135,iron,10,.167)
    k.pipe([s*1.04,3.79,2.531],[s*1.04,3.79,2.541],.139,cream,10)
    for(let i=0;i<5;i++)k.box(s*.681,1.39+i*.116,2.944,.463,.071,.084,iron,m.rust)
    // Deck lockers with inset lids and straps.
    k.box(s*1.323,1.01,-2.26,.78,.544,1.08,0x7b8073,6)
    k.box(s*1.323,1.543,-2.26,.82,.076,1.131,cream,m.rust)
    for(const a of [-1,1])k.box(s*1.323,1.616,-2.26+a*.32,.839,.033,.074,tar)
  }
  k.wall(0,1.615,2.934,.806,.24,m.trawl)
  // Foredeck winch, rope and anchor roller.
  k.box(0,1.024,4.53,.858,.235,1.13,sea,6)
  k.pipe([0,1.21,4.53],[0,1.55,4.53],.208,iron,10,.144,m.rust)
  k.pipe([0,1.54,4.53],[0,1.63,4.53],.237,rail,12)
  k.pipe([0,1.39,4.57],[0,1.689,6.81],.031,line)
  coil(k,.73,1.139,4.26,.272)
  k.pipe([0,3.54,1],[0,8.42,.68],.11,cream,8,.058,m.rust)
  for(const y of [5.3,6.8,7.71]){
    const r=(10-y)*.37
    k.pipe([-r,y,.83],[r,y,.83],.046,iron)
    for(const s of [-1,1]){
      k.pipe([s*r,y,.83],[s*1.19,3.56,2.92],.014,line,4)
      k.pipe([s*r,y,.83],[s*r,y+.17,.83],.076,s<0?red:sea,6)
    }
  }
  k.pipe([0,4.88,.91],[0,5.29,.91],.49,cream,16,.51)
  k.pipe([0,4.91,.91],[0,4.856,.91],.492,iron,16,.423)
  k.pipe([1,3.52,-.39],[1,4.93,-.39],.259,iron,10,.21,m.rust)
  k.pipe([1,4.87,-.39],[1,5.08,-.67],.214,tar,10)
  // Stern A-frame, tackle, capstan and net drums.
  for(const s of [-1,1]){
    k.pipe([s*1.68,1,-4.8],[s*1.21,5.48,-5.3],.111,0xba8842,7,.098,m.rust)
    k.pipe([s*1.68,1,-2.73],[s*1.29,4.34,-5.17],.074,cream)
    k.pipe([s*1.21,5.48,-5.3],[0,7.61,.73],.022,line)
    k.pipe([s*1.11,1.03,-3.77],[s*1.11,1.85,-3.77],.1,iron)
  }
  k.pipe([-1.33,5.48,-5.31],[1.33,5.48,-5.31],.114,0xba8842)
  k.pipe([1.13,1.81,-3.77],[-1.13,1.81,-3.77],.136,iron,10)
  for(const s of [-1,1]){
    k.pipe([s*.811,1.81,-3.77],[s*.924,1.81,-3.77],.747,woodBrown,16,.728,m.rust)
    for(let i=0;i<10;i++){
      const a=i*PI/5,y=1.81+.56*cos(a),z=-3.77+.56*sin(a)
      k.pipe([s*.92,y,z],[s*.944,y,z],.039,iron,5)
    }
  }
  k.pipe([-.84,1.81,-3.77],[.84,1.81,-3.77],.578,navy,16)
  for(let i=-10;i<10;i++)k.pipe([i*.082,1.81,-3.77],[i*.082+.084,1.81,-3.77],.59,i%2?sea:0x395555,14,.584,m.cloth)
  for(const x of [-.16,.16])k.pipe([x,1.83,-4.21],[x,5.47,-5.31],.019,line)
  return leads
}
function sloop(k){
  const leads=hull(k,9.8,3.18,.89,cream,'sloop')
  house(k,[[.625,1.042,1.86,.199,.506],[.964,.957,1.8,.2,.491],[1.017,.966,1.811,.2,.49],
    [1.319,.828,1.694,.2,.451],[1.398,.907,1.75,.2,.49]],3,navy)
  // Companionway, sliding hatch, teak rails, cockpit seats and wheel.
  k.place(0,0,2)
  k.box(0,.758,1.655,.764,.642,.083,woodBrown,m.pine)
  for(let j=0;j<5;j++)k.box(0,.809+j*.11,1.704,.681,.099,.038,oak,m.pine)
  k.box(0,1.387,1.173,.871,.082,1.043,woodBrown,m.pine)
  k.flat(0,1.474,1.178,.701,.893,m.glass,navy)
  k.place(0,0)
  k.pipe([0,.691,-3.21],[0,1.406,-3.21],.119,cream,10,.092)
  k.pipe([0,1.36,-3.18],[0,1.36,-3.414],.079,iron,9)
  const rim=i=>[.319*cos(i*PI/10),1.36+.319*sin(i*PI/10),-3.396]
  for(let j=0;j<20;j++){
    k.pipe(rim(j),rim(j+1),.023,woodBrown,6)
    if(j%4===0)k.pipe(rim(j),[0,1.36,-3.396],.014,rail,4)
  }
  k.box(0,.651,-4.139,1.69,.268,.484,cream,5)
  k.box(0,.91,-4.139,1.74,.066,.491,oak,m.pine)
  coil(k,.19,.839,2.64,.221)
  for(const s of [-1,1]){
    k.box(s*.903,.67,-2.85,.437,.28,1.911,cream,5)
    for(let i=-1;i<=1;i++)k.box(s*.903+.14*i,.948,-2.85,.13,.071,1.95,oak,m.pine)
    k.pipe([s*.681,1.46,-1.136],[s*.681,1.46,1.586],.028,woodBrown)
    for(const z of [-1.1,0,1.42])k.pipe([s*.681,1.38,z],[s*.681,1.46,z],.025,iron)
    for(const z of [-.92,.2,1.32]){
      k.pipe([s*.854,1.162,z],[s*.945,1.162,z],.107,navy,12)
      k.pipe([s*.943,1.162,z],[s*.961,1.162,z],.082,iron,12)
    }
    k.pipe([s*1.202,.743,-2.204],[s*1.202,1.126,-2.204],.087,iron,8)
    k.pipe([s*1.202,1.109,-2.204],[s*1.202,1.169,-2.204],.114,rail,8)
    k.pipe([s*1.202,1.116,-2.204],[0,2.37,-3.667],.014,line,4)
    k.pipe([0,12.54,.68],[s*1.49,.92,.19],.019,iron,4)
    k.pipe([0,7.47,.68],[s*1.44,.93,-.93],.012,iron,4)
    k.pipe([0,7.47,.68],[s*.99,7.47,.68],.043,rail)
    k.pipe([s*.99,7.47,.68],[s*1.47,.92,.32],.013,iron,4)
  }
  k.pipe([0,1.38,.68],[0,12.75,.68],.101,rail,8,.046)
  k.pipe([0,2.52,.68],[0,2.36,-3.71],.073,oak,8)
  k.pipe([0,12.51,.68],[0,1.21,4.83],.025,iron)
  k.pipe([0,11.96,.88],[0,1.367,4.774],.045,cream,8,.121,m.cloth)
  for(let j=0;j<9;j++){
    const z=.88+j*.439,y=11.96-j*1.194
    k.pipe([0,y,z],[0,y-.076,z+.028],.052+j*.009,navy,7)
  }
  k.pipe([0,12.51,.68],[0,1.02,-4.49],.019,iron)
  k.pipe([0,10.91,.68],[0,2.36,-3.71],.014,line)
  for(let j=0;j<18;j++){
    const z=.56-.23*j
    k.pipe([0,2.7,z],[0,2.68,z-.238],.211-.004*j,j%4?navy:cream,8,.173-.004*j,m.cloth)
  }
  for(const flip of [false,true])k.grid(7,1,m.cloth,red,(u,v)=>[.22*sin(6*u),12.7-.49*v*(1-u)-u*.24,.68-u*1.89],flip)
  return leads
}
export function moorings(scene,space,mat,dock){
  const vessels=[]
  for(const [x,z,type,side] of [[-311,176,'trawler',1],[-304.2,175,'sloop',-1],[-298.6,171,'skiff',1],[-289.4,178,'skiff',-1],[-275.4,174,'skiff',-1]]){
    const k=masonry(),small=type==='skiff',big=type==='trawler'
    const leads=small?hull(k,4.84,1.77,.54,x<-295?red:x<-280?navy:sea,type):big?trawler(k):sloop(k)
    const boat=k.finish(scene,mat,'Moored '+type)
    boat.userData.shotSurface=big?'metal':'wood'
    const phase=vessels.length*1.82,len=small?4.84:big?13.6:9.8,w=small?1.75:big?4.64:3.18
    // Contacts follow the narrowing bow, leaving clear water in each slip.
    for(let i=0;i<5;i++)solid(space,x,-.68,z+len*(i-2)/5,w*[.79,.98,.96,.84,.42][i],big?2:small?1.21:1.61,len*.2)
    dock.place(x,z)
    for(const [dx,h,dz] of leads){
      const pierX=small?1.4:big?3:2.2
      const cleat=Math.max(0,Math.min(5,Math.round((z+dz-169)/3.04)))
      const p=t=>[-side*(dx+(pierX-dx)*t),(h+.058)*(1-t)+.862*t-.47*t*(1-t),dz+(169+cleat*3.04-z-dz)*t]
      for(let i=0;i<6;i++)dock.pipe(p(i/6),p((i+1)/6),.025,woodBrown,5)
    }
    vessels.push((time,visible)=>{
      boat.visible=visible
      if(!visible)return
      // Ride the same swell that is drawn around the hull. A long keel and a
      // wide beam average it out, and the mooring lines limit the yaw.
      const reach=len*.36,beam=w*.5,t=time*1.19+phase
      const bow=waveHeight(x,z+reach,time),stern=waveHeight(x,z-reach,time)
      const port=waveHeight(x-beam,z,time),starboard=waveHeight(x+beam,z,time)
      boat.position.set(x,(bow+stern+port+starboard)*(small?.24:.19),z)
      boat.rotation.set((stern-bow)/(2*reach)*(small?.95:.7),.016*sin(t*.31),(starboard-port)/(2*beam)*(small?.8:.45)+.006*sin(t*1.3))
      boat.updateMatrix();boat.matrixWorld.copy(boat.matrix)
    })
  }
  const update=(t,visible=true)=>{for(const move of vessels)move(t,visible)}
  update(0)
  return update
}
