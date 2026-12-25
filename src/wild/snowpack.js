import * as T from 'three'
import {noise,rng,smooth} from './land.js'
import {junctions,ruralRoads} from './road-network.js'
import {ridgeName,snowCover} from './winter.js'
import {masonry,finishId} from './urban-batch.js'
import {canvas} from './mesh.js'

const {abs,min,max,cos,sin,PI,hypot,ceil}=Math

// A single batch of actual snow volumes. The roofs are described by the
// same eave and ridge coordinates used to construct the building shells.
export function snowpack(scene,land,space,maps,mat){
  const pos=[],uv=[],colors=[],index=[],random=rng(87045)
  const trim=masonry()
  function grid(nx,nz,sample){
    const step=nx+1
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
      const [x,y,z,shade=1,soil=0]=sample(i,j)
      const k=pos.length/3
      pos.push(x,y,z);uv.push((x+.21*y)/2.27,(z+.34*y)/2.27)
      colors.push(shade*(1.27-soil*.26),shade*(1.41-soil*.52),shade*(1.62-soil*.82))
      if(i&&j)index.push(k-step-1,k-1,k,k-step-1,k,k-step)
    }
  }
  function roof(x,y,z,q,w,d,rise=0,depth=.174){
    const a=cos(q*PI/2),b=sin(q*PI/2)
    const m=max(4,2*ceil(w*.68))+2,n=max(4,2*ceil(d*.63))+2
    const coord=(i,n,span)=>i===0?-span/2-.028:i===n?span/2+.028:((i-1)/(n-2)-.5)*(span-.07)
    grid(m,n,(i,j)=>{
      const u=coord(i,m,w),v=coord(j,n,d)
      const px=x+a*u+b*v,pz=z-b*u+a*v
      const edge=min(i,j,m-i,n-j),lip=edge===0
      const base=y+rise*(1-2*abs(u)/w)
      const h=depth*(.98+.26*noise(px*.83,pz*.83)+.22*noise(px*.27,pz*.34))
      return [px,base+(lip?-.018:h*(edge===1?.73:1)),pz,lip?.58:.97+h*.22]
    })
    if(!rise)return
    // Small groups of icicles under the two drip edges. Keep the
    // exposed fascia, gutters and gable trim visible beneath the snow.
    trim.place(x,z,q,y)
    for(const side of [-1,1]){
      const u=side*w*.49
      for(let i=0;i<3;i++){
        const v=(random()-.5)*(d-1)
        for(let j=0;j<6;j++){
          const t=v+(j-2.5)*.119
          trim.pipe([u,-.02,t],[u,-.18-random()**2*.48,t],.032,0xc9dee8,5,.004)
        }
      }
    }
  }
  // Drifts taper into the ground at driveways, cross streets and the
  // thaw line. Brown road grit is confined to the plough-facing edge.
  function drift(path,width,height,side,base){
    const rows=path.map(([x,z],i)=>{
      const [a,b]=path[max(0,i-1)],[c,d]=path[min(path.length-1,i+1)]
      const len=hypot(c-a,d-b),dx=(b-d)/len,dz=(c-a)/len
      const t=min(i,path.length-i-1)
      const grit=noise(x*.57+side*17,z*.57)
      // A plough leaves a bank only once enough snow has settled. Sample
      // the two verges separately as the road climbs across the thaw.
      const distance=width*side,depth=snowCover(x+distance*dx,z+distance*dz)
      let fill=smooth(0,2,t)*smooth(.26,.81,depth+.075*grit)
      if(base===undefined)for(const [u,v] of junctions)fill*=smooth(5.6,10,hypot(u-x,v-z))
      return {x,z,dx,dz,fill,grit}
    })
    grid(rows.length-1,6,(i,j)=>{
      const {x,z,dx,dz,fill,grit}=rows[i]
      const t=j/3-1
      const distance=width*side+t*(.72+.23*grit)+.14*grit
      const px=x+distance*dx,pz=z+distance*dz
      const lump=noise(px*1.92,pz*1.92)
      const top=height*(1+.41*grit+.26*lump)*fill*(1-t*t)
      const h=(base??land.height(px,pz))+top-.047
      return [px,h,pz,.92+.15*lump-.28*abs(t),smooth(.16,.9,-t*side)*.81]
    })
  }
  for(const road of ruralRoads){
    if(!['pass','coast','ridge'].includes(road.id))continue
    const path=road.points.filter(p=>p[0]>=318),line=[path[0]]
    for(let i=1;i<path.length;i++){
      const [x,z]=path[i-1],[a,b]=path[i],n=ceil(hypot(a-x,b-z)/.77)
      for(let j=1;j<=n;j++)line.push([x+(a-x)*j/n,z+(b-z)*j/n])
    }
    for(const s of [-1,1]){
      drift(line,(road.width??7.16)/2+.57,.31,s)
      for(let i=12;i<line.length-4;i+=26){
        const [x,z]=line[i],[a,b]=line[i+1],k=4.98*s/hypot(a-x,b-z)
        if(junctions.some(([u,v])=>hypot(x-u,z-v)<10))continue
        const px=x-(b-z)*k,pz=z+(a-x)*k,y=land.height(px,pz)
        trim.place(px,pz,0,y)
        trim.pipe([0,-.11,0],[0,1.37,0],.031,0xc05a2f,6)
        for(const h of [.82,1.14])trim.pipe([0,h,0],[0,h+.141,0],.035,0xe7e1c7,6)
      }
    }
  }
  // Short ridges between cleared crossings in the town centre.
  for(const sign of [-1,1])for(const bank of [-1,1]){
    const strip=Array.from({length:26},(_,i)=>sign*(7+i*.57))
    drift(strip.map(t=>[446+t,72]),3.96,.39,bank,35.034)
    drift(strip.map(t=>[446,72+t]),3.96,.36,bank,35.034)
  }
  function finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(index);g.computeVertexNormals()
    pos.length=uv.length=colors.length=index.length=0
    const crust=new T.MeshStandardMaterial({map:maps.snow,normalMap:maps.snowN,normalScale:new T.Vector2(.71,.71),
      vertexColors:true,roughness:.93})
    const mesh=new T.Mesh(g,crust)
    mesh.name='Rooftop snow and plough banks'
    mesh.castShadow=mesh.receiveShadow=true;mesh.userData.shotSurface='soil'
    ;(scene.userData.mirrorHide??=[]).push(mesh)
    scene.add(mesh)
    const stakes=trim.finish(scene,mat,'Ice and snow stakes')
    stakes.userData.shotSurface='wood'
    ;(scene.userData.mirrorHide??=[]).push(stakes)
  }
  // Westbound traffic sees the timber backing. The enamel face greets
  // drivers climbing out of the valley, just before the loop turnoff.
  const x=357,z=78.6,y=land.height(x,z)
  trim.place(x,z,3,y)
  for(const s of [-1,1]){
    trim.box(s*1.07,-.49,0,.15,3.17,.15,0x78624d,finishId.pine)
    space.add({x,y,z:z+s*1.07,r:.109,h:2.64,surface:'wood'})
  }
  trim.box(0,1.15,0,3.27,1.46,.17,0x57493b,finishId.pine)
  const sign=canvas(1024,448,g=>{
    g.fillStyle='#24463b';g.fillRect(0,0,1024,448)
    g.fillStyle=g.strokeStyle='#f3e7c9';g.lineWidth=9;g.strokeRect(17,17,990,414)
    g.textAlign='center';g.font='bold 146px Georgia';g.fillText(ridgeName,512,195)
    g.fillRect(72,238,880,5)
    g.font='bold 67px Arial';g.fillText('←   CABINS      TOWN   ↑',512,356)
    for(let i=0;i<6300;i++){
      g.fillStyle=i%2?'#b5956b62':'#16191366'
      g.fillRect(random()*1024,random()*448,1+random()*5,1+random()**6*25)
    }
    for(const u of [51,973])for(const v of [55,393]){
      g.fillStyle='#645540';g.beginPath();g.arc(u,v,10,0,PI*2);g.fill()
    }
  })
  const face=new T.Mesh(new T.PlaneGeometry(3.21,1.4),new T.MeshStandardMaterial({map:sign,roughness:.64}))
  face.rotation.y=-PI/2;face.position.set(x-.092,y+1.88,z);face.receiveShadow=true
  face.userData.shotSurface='metal';scene.add(face)
  roof(x,y+2.61,z,3,3.31,.28,0,.096)
  return {roof,finish}
}
