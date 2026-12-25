import * as T from 'three'
import {pattern,fireVent} from './build-craft.js'
import {key,directions,cost} from './build-grid.js'
import {STATION_KINDS} from './models/homestead-stations.js'

const noop=()=>{},size=16
const covers=p=>p.type==='FLOOR'||p.type==='ROOF'||p.kind==='ramp'||p.kind==='stairs'
const valid=0xf8fbf2,blocked=0xff3624
const slot=p=>Math.floor(p.x/size)+','+Math.floor(p.z/size)
const turn=p=>[p.nz,p.nx]
const wear=p=>p.built?Math.floor(4*(1-p.hp/p.maxHp)):0
const groundCut=p=>p.ground&&!STATION_KINDS.includes(p.kind)
const hearth=kind=>kind==='fire'||kind==='campfire'||kind==='smoker'
// Barrels store a fraction. The larger cistern reports actual litres.
const waterLevel=p=>T.MathUtils.clamp((p.water||0)/(p.waterCap||1),0,1)

// Chalk linework follows the real cuts, including stilts. The low-opacity
// deposited plans remain distinguishable from the active blueprint.
function chalk(preview){
  return new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color(preview?valid:0x98d9ec)},intensity:{value:preview?.78:.47}},
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      varying vec3 pos,face;
      void main(){
        pos=position;
        face=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 pos,face;
      uniform vec3 tint;
      uniform float intensity;
      void main(){
        vec3 n=normalize(face),eye=normalize(cameraPosition-pos);
        float rim=pow(1.-abs(dot(n,eye)),2.);
        vec3 d=abs(fract(pos*vec3(2.,2.85714286,2.)+.5)-.5);
        vec3 strokes=(1.-smoothstep(vec3(.002),vec3(.006)+fwidth(d),d))*(1.-abs(n));
        float line=max(strokes.x,max(strokes.y,strokes.z));
        float shade=.41+.24*max(0.,dot(n,normalize(vec3(.22,.9,.42))))+.32*line;
        gl_FragColor=vec4(tint*shade,(.124+.46*rim+.61*line)*intensity);
      }`
  })
}

// Source cuts are compact masonry buffers in local space. Copy directly
// into one indexed draw per material in a 16 m block, preserving the
// normalized atlas attributes. Keep ownership by triangle interval rather
// than choosing a wall by proximity when a bullet hits a shared corner.
function assemble(items,material,name,plans){
  let count=0,total=0
  for(const {geo} of items){
    count+=geo.attributes.position.count
    total+=geo.index.count
  }
  const pos=new Float32Array(3*count),normal=new Int8Array(3*count)
  const color=plans?null:new Uint8Array(3*count),uv=plans?null:new Uint16Array(2*count)
  const index=count>65535?new Uint32Array(total):new Uint16Array(total)
  const spans=[]
  let vertex=0,ix=0
  for(const {rec,geo,move} of items){
    const {p}=rec,[c,s]=turn(p)
    const x=p.x+(move?c*move.x+s*move.z:0),z=p.z+(move?c*move.z-s*move.x:0),y=p.y+(move?.y??0)
    const attr=geo.attributes,a=attr.position.array,b=attr.normal.array,rgb=attr.color.array
    const base=vertex*3
    if(!plans){
      color.set(rgb,base)
      uv.set(attr.uv.array,vertex*2)
    }
    for(let i=0;i<a.length;i+=3){
      const j=base+i
      pos[j]=x+c*a[i]+s*a[i+2];pos[j+1]=y+a[i+1];pos[j+2]=z+c*a[i+2]-s*a[i]
      normal[j]=c*b[i]+s*b[i+2];normal[j+1]=b[i+1];normal[j+2]=c*b[i+2]-s*b[i]
      if(rec.damage){
        const shade=1-rec.damage*(.1+.05*Math.sin(a[i+1]*34+a[i]*3))
        color[j]*=shade;color[j+1]*=shade;color[j+2]*=shade
      }
    }
    const indices=geo.index.array
    for(let i=0;i<indices.length;i++)index[ix++]=indices[i]+vertex
    vertex+=attr.position.count
    if(!plans&&rec.built)spans.push({end:ix/3,rec})
  }
  const g=new T.BufferGeometry()
  g.setIndex(new T.BufferAttribute(index,1))
  g.setAttribute('position',new T.BufferAttribute(pos,3))
  g.setAttribute('normal',new T.BufferAttribute(normal,3,true))
  if(!plans){
    g.setAttribute('color',new T.BufferAttribute(color,3,true))
    g.setAttribute('uv',new T.BufferAttribute(uv,2,true))
    // Paid courses come last. They cast shadows, but the walking grid
    // and ballistic index only gain the piece when the plan completes.
    g.userData.surfaceFaces=spans.at(-1)?.end??0
  }
  g.computeBoundingSphere()
  const mesh=new T.Mesh(g,material)
  mesh.name=name
  mesh.matrixAutoUpdate=false
  mesh.updateMatrixWorld=noop
  if(plans){
    mesh.renderOrder=12
    mesh.raycast=noop
    mesh.userData.shotSurface=false
  }else{
    mesh.castShadow=mesh.receiveShadow=true
    mesh.userData.shotSurface='wood'
    mesh.userData.buildAt=face=>{
      let a=0,b=spans.length
      while(a<b){
        const m=(a+b)>>1
        if(face<spans[m].end)b=m
        else a=m+1
      }
      return spans[a]?.rec.p
    }
  }
  return mesh
}
function parts(rec,plans){
  const list=[{rec,geo:rec.kit.main}]
  if(plans)for(const move of rec.kit.moves){
    if(move.axis!=='level')list.push({rec,move,geo:move.geometry})
  }
  return list
}
const paidWood=p=>p.paid?.wood||0
function signature(p){return [p.kind,p.q,p.tier,p.x,p.y,p.z,+p.ground,p.built?p.notches||0:paidWood(p)].join('/')}

// Clip the local stock before batching. Most cuts fall exactly between
// courses. Only longer members (jambs, braces, roof boards) need new
// vertices, with their atlas coordinates interpolated along the cut.
function below(geo,axis,limit){
  const attr=geo.attributes,indices=geo.index.array,pos=attr.position.array
  const distance=i=>pos[3*i+axis]-limit
  const kept=[],map=new Map(),index=[]
  function vertex(i,j=i,t=0){
    if(i===j&&map.has(i))return map.get(i)
    const n=kept.length
    kept.push({i,j,t})
    if(i===j)map.set(i,n)
    return n
  }
  const face=[]
  for(let k=0;k<indices.length;k+=3){
    face.length=0
    let a=indices[k+2],da=distance(a)
    for(let n=k;n<k+3;n++){
      const b=indices[n],db=distance(b)
      if(da*db<0)face.push(vertex(a,b,da/(da-db)))
      if(db<=0)face.push(vertex(b))
      a=b;da=db
    }
    for(let j=2;j<face.length;j++)index.push(face[0],face[j-1],face[j])
  }
  if(!index.length)return null
  const g=new T.BufferGeometry()
  for(const [name,{array,itemSize,normalized}] of Object.entries(attr)){
    const data=new array.constructor(kept.length*itemSize)
    let at=0
    for(const {i,j,t} of kept)for(let k=0;k<itemSize;k++){
      const a=array[i*itemSize+k]
      data[at++]=a+(array[j*itemSize+k]-a)*t
    }
    g.setAttribute(name,new T.BufferAttribute(data,itemSize,normalized))
  }
  return g.setIndex(index)
}
function courses(rec){
  const {p,wood}=rec,fill=T.MathUtils.clamp(wood/Math.max(1,cost(p.kind,p.tier).wood||0),0,1)
  const deck=p.type==='FLOOR'||p.type==='ROOF'
  const line=deck?3*fill-1.5:p.h*fill
  const out=[]
  for(const part of parts(rec,true)){
    const base=part.move?.[deck?'z':'y']??0
    const geo=fill===1?part.geo:below(part.geo,deck?2:1,Math.fround(line-base))
    if(geo)out.push({...part,geo})
  }
  return out
}

// A hewn log has a single quad from end to end on each facet. Insert
// shoulders and a recessed, splintered bed across the two exposed faces.
// Keep the original grain continuous right up to the edges of the cut.
function carved(geo,cuts){
  const {position,color,uv}=geo.attributes,ix=geo.index.array
  const pos=[...position.array],rgb=[...color.array],tex=[...uv.array],index=[]
  const low=1.4,high=low+cuts*2.8/12
  const profile=[[-.56,0,1],[-.526,0,2.2],[-.49,.42,1.85],[-.46,1,.35],[0,1,.5],
    [.46,1,.35],[.49,.42,1.85],[.526,0,2.2],[.56,0,1]]
  function split(i,j,x,depth,light){
    const y=position.getY(i),edge=Math.min(1,Math.max(0,Math.min(y-low,high-y)*14))
    const chip=Math.sin(y*97+x*31)
    x+=.023*chip
    const t=(x-position.getX(i))/(position.getX(j)-position.getX(i))
    const mix=(a,b)=>a+(b-a)*t
    const z=mix(position.getZ(i),position.getZ(j))
    const id=pos.length/3
    pos.push(x,y,z*(1-depth*edge*(.22+.23*cuts+.05*chip)))
    tex.push(mix(uv.array[i*2],uv.array[j*2]),mix(uv.array[i*2+1],uv.array[j*2+1]))
    // Pale torn fibres on the two lips catch the light against the dark bed.
    const shade=1+edge*(light-1+.09*chip),fibre=edge*Math.max(0,light-1)*(.8+.2*chip)
    for(let k=0;k<3;k++)rgb.push(Math.min(255,mix(color.array[3*i+k],color.array[3*j+k])*shade+fibre*(54-11*k)))
    return id
  }
  for(let n=0;n<ix.length;){
    const a=ix[n],b=ix[n+1],c=ix[n+2],d=ix[n+5]
    const y=(position.getY(a)+position.getY(b))*.5
    if(y>low&&y<high&&position.getX(a)<-1&&position.getX(c)>1&&ix[n+3]===a&&ix[n+4]===c){
      let u=a,v=b
      for(const [x,depth,light] of profile){
        const w=split(b,c,x,depth,light),r=split(a,d,x,depth,light)
        index.push(u,v,w,u,w,r);u=r;v=w
      }
      index.push(u,v,c,u,c,d);n+=6
    }else{index.push(a,b,c);n+=3}
  }
  const g=new T.BufferGeometry().setIndex(index)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Uint8BufferAttribute(rgb,3,true))
  g.setAttribute('uv',new T.Uint16BufferAttribute(tex,2,true))
  g.computeVertexNormals()
  g.setAttribute('normal',new T.BufferAttribute(Int8Array.from(g.attributes.normal.array,v=>Math.round(127*v)),3,true))
  return g
}

// At an exposed corner the log tails interlock. Butt the ends flush
// against finished jambs, steel channels or a continuous wall instead.
const rough=p=>p?.built&&p.tier===1&&p.type==='WALL'&&['wall','door','window','half'].includes(p.kind)
function adjacent(p,build,visit){
  if(!p)return
  const pieces=build.slots??build.pieces,y=p.gy
  if(p.type==='ROOF'||p.type==='FLOOR'){
    for(let side=0;side<4;side++){
      const [x,z]=directions[(p.q+side)%4]
      const roof=pieces.get(key(p.gx+x,y,p.gz+z,'ROOF'))
      const deck=pieces.get(key(p.gx+x,y,p.gz+z,'FLOOR'))
      if(roof?.built)visit(roof,side)
      else if(deck?.built)visit(deck,side)
    }
    return
  }
  if(!p.built||p.type!=='WALL'&&p.type!=='PILLAR')return
  const half=p.kind==='gate'?3:p.kind==='pillar'?0:1.5
  for(const side of half?[-1,1]:[0]){
    const x=Math.round((p.x+side*half*p.nz)/3),z=Math.round((p.z-side*half*p.nx)/3)
    for(const id of [key(x,y,z,'WALL_N'),key(x-1,y,z,'WALL_N'),key(x,y,z,'WALL_W'),
      key(x,y,z-1,'WALL_W'),key(x,y,z,'PILLAR')]){
      const neighbor=pieces.get(id)
      if(neighbor?.built&&neighbor!==p)visit(neighbor,side)
    }
  }
}
function endCuts(p,build){
  if(p.type==='ROOF'){
    let flush=0
    adjacent(p,build,(_,side)=>{flush|=1<<side})
    return flush
  }
  let left=0,right=0
  if(rough(p))adjacent(p,build,(neighbor,side)=>{
    const cut=neighbor.kind==='pillar'?2:neighbor.slot===p.slot?1:neighbor.tier>1?2:0
    if(side<0)left=Math.max(left,cut)
    else right=Math.max(right,cut)
  })
  return left+4*right
}

export function createBuildMesh(scene,land,mat,rain,fires,renderer){
  const dirtyIds=new Set(),records=new Map(),chunks=new Map(),templates=new Map()
  const plans=chalk(false),placement=chalk(true)
  const animated=new Set(),vents=new Map(),stations=new Set(),pending=new Set()
  let ghost,selected='',trace,refreshFire=false,refreshShadow=false,lamps
  function kit(p,joints=0){
    // Ground cuts must be sampled anew. All other patterns have a small
    // bounded variant set and are safe to share across sites and chunks.
    const variant=Math.abs(p.gx*71+p.gz*43+p.gy*13)%4
    if(groundCut(p))return pattern(p,land,variant,joints)
    const id=[p.kind,p.tier,STATION_KINDS.includes(p.kind)?0:p.q%2,variant,joints].join('/')
    if(!templates.has(id))templates.set(id,pattern(p,land,variant,joints))
    return templates.get(id)
  }
  function refresh(){
    if(renderer?.shadowMap)renderer.shadowMap.needsUpdate=true
  }
  // The warm-up scene has no plans yet. A chalk swatch under the terrain
  // also primes the untextured shadow pass used by exposed granite.
  function prepare(){
    const sample=new T.Mesh(new T.PlaneGeometry(),plans)
    sample.position.y=-1
    sample.castShadow=true
    scene.add(sample)
    return ()=>remove(sample)
  }
  function remove(mesh,shared=false){
    if(!mesh)return
    if(mesh.userData.shotSurface)trace?.remove?.(mesh)
    mesh.removeFromParent()
    if(!shared)mesh.geometry.dispose()
  }
  function pose(rec,w=waterLevel(rec.p)){
    for(const {m,base,move} of rec.mobile){
      if(move.axis==='level'){
        m.visible=w>.0001
        m.matrix.makeTranslation(0,w*(rec.kind==='cistern'?1.066:.98),0)
      }else{
        const t=rec.progress,u=t*t*(3-2*t)*move.angle
        if(move.axis==='y')m.matrix.makeRotationY(u)
        else m.matrix.makeRotationZ(u)
      }
      m.matrix.premultiply(base)
      m.matrixWorld.copy(m.matrix)
    }
    rec.water=w
  }
  function attach(rec){
    const {p}=rec
    rec.progress=p.open?1:0
    if(p.kind==='smoker'){rec.strips=p.drying?.length??0;rec.hold=0}
    rec.mobile=[]
    for(const move of rec.kit.moves){
      const m=new T.Mesh(move.geometry,mat)
      const [c,s]=turn(p),base=new T.Matrix4().makeRotationY(p.q*Math.PI*.5)
      base.setPosition(p.x+c*move.x+s*move.z,p.y+move.y,p.z+c*move.z-s*move.x)
      m.name='Built '+p.kind+(move.axis==='level'?' water':' leaf')
      m.matrixAutoUpdate=false
      m.matrixWorldAutoUpdate=false
      m.updateMatrixWorld=noop
      m.userData.build=p
      scene.add(m)
      rec.mobile.push({m,base,move})
      if(move.axis!=='level'){
        m.castShadow=m.receiveShadow=true
        m.userData.shotSurface=p.tier===3?'metal':'wood'
        trace?.add?.(m,m.userData.shotSurface)
      }
    }
    pose(rec)
    rec.level=rec.kit.moves.some(m=>m.axis==='level')
    if(rec.level)animated.add(rec)
  }
  function detach(rec){
    pending.delete(rec)
    stations.delete(rec)
    if(vents.delete(rec.p.id))refreshFire=true
    if(!rec.mobile)return
    for(const {m} of rec.mobile)remove(m,!rec.unique)
    animated.delete(rec)
  }
  // The voltmeter, the two tubes behind a floodlight's grille and the
  // smoker's draft slots share one unlit draw, even in a large settlement.
  const transform=new T.Matrix4(),colour=new T.Color()
  function signals(time,dt){
    let count=0
    function glow(p,x,y,z,w,h,ink,power){
      // At most seven vents per stove. Grow before writing the first
      // instance so none of the previous frame's matrices need copying.
      if(!count&&(!lamps||lamps.instanceMatrix.count<stations.size*7)){
        const old=lamps
        lamps=new T.InstancedMesh(old?.geometry??new T.PlaneGeometry(),
          old?.material??new T.MeshBasicMaterial({toneMapped:false}),Math.max(16,stations.size*10))
        lamps.name='Station pilot lights'
        lamps.frustumCulled=false;lamps.raycast=noop;lamps.userData.shotSurface=false
        lamps.instanceMatrix.setUsage(T.DynamicDrawUsage)
        if(old){old.removeFromParent();old.dispose()}
        scene.add(lamps)
      }
      const {nx,nz}=p
      transform.set(nz*w,0,nx,p.x+nz*x+nx*z, 0,h,0,p.y+y, -nx*w,0,nz,p.z+nz*z-nx*x, 0,0,0,1)
      lamps.setMatrixAt(count,transform)
      lamps.setColorAt(count++,colour.setHex(ink).multiplyScalar(power))
    }
    for(const rec of stations){
      const {p,kind}=rec
      if(hearth(kind)){
        const lit=kind==='fire'||(p.lit??p.smoking??(p.fuel==null||p.fuel>0))
        if(lit!==vents.has(p.id)){
          if(lit)vents.set(p.id,fireVent(p))
          else vents.delete(p.id)
          refreshFire=true
        }
        if(kind==='smoker'){
          // Loading or lifting a strip swings the door out and then shut.
          // Station inventory changes don't dirty the static chunk.
          const strips=p.drying?.length??0
          rec.hold=strips===rec.strips?Math.max(0,rec.hold-dt):1.1
          rec.strips=strips
          const open=p.open||rec.hold>0
          if(rec.open!==open){rec.open=open;animated.add(rec)}
          if(lit)for(let i=-3;i<=3;i++)
            glow(p,i*.071,.317,.397,.031,.094,0xff742a,.54+.21*Math.sin(time*13+i)+.1*Math.cos(time*31))
        }
      }else if(kind==='generator'&&p.running){
        glow(p,.156,.427,.275,.111,.053,0xb5eb95,.78+.06*Math.sin(time*37))
      }else if(kind==='floodlight'&&p.powered){
        for(const side of [-1,1])glow(p,.307*side,1.944+.224*p.tier,.129,.322,.217,0xffefd1,1.6)
      }
    }
    if(lamps){
      lamps.count=count;lamps.visible=count>0
      if(count)lamps.instanceMatrix.needsUpdate=lamps.instanceColor.needsUpdate=true
    }
    if(refreshFire){fires?.setBuilt?.([...vents.values()]);refreshFire=false}
  }
  function replace(chunk,solid){
    const key=solid?'solid':'plan'
    remove(chunk[key])
    const partsList=[]
    for(const rec of chunk.list)if(rec.built===solid)partsList.push(...parts(rec,!solid))
    if(solid)for(const rec of chunk.list)if(rec.courses)partsList.push(...rec.courses)
    if(!partsList.length){chunk[key]=null;return}
    const mesh=chunk[key]=assemble(partsList,solid?mat:plans,solid?'Built structures':'Construction plans',!solid)
    scene.add(mesh)
    if(solid&&mesh.geometry.userData.surfaceFaces)trace?.add?.(mesh,'wood')
  }
  function flush(s){
    const edits=new Set(),rects=new Map()
    const check=p=>{if(rough(p)||p.type==='ROOF')dirtyIds.add(p.id)}
    for(const id of [...dirtyIds]){
      const p=s.build.pieces.get(id),prior=records.get(id)?.p
      adjacent(p,s.build,check)
      if(prior!==p)adjacent(prior,s.build,check)
    }
    function touch(rec){
      const {p,chunk,built}=rec
      if(built||rec.courses){
        chunk.structure=true
        refreshShadow=true
        if(built&&covers(p))rects.set(p.x+','+p.z,p)
      }
      if(!built)chunk.outlines=true
      edits.add(chunk)
    }
    for(const id of dirtyIds){
      const p=s.build.pieces.get(id),old=records.get(id)
      const key=p&&signature(p),joints=p&&endCuts(p,s.build)
      if(old&&p&&old.key===key&&old.built===p.built&&old.joints===joints){
        old.p=p
        if(old.mobile){
          for(const {m} of old.mobile)m.userData.build=p
          if(p.open!==old.open){
            if(p.kind==='hatch')rects.set(p.x+','+p.z,p)
            old.open=p.open
            animated.add(old)
          }
        }
        if(old.damage!==wear(p)){old.damage=wear(p);touch(old)}
        continue
      }
      if(old){
        touch(old)
        old.chunk.list.delete(old)
        detach(old)
        records.delete(id)
      }
      if(!p)continue
      const address=slot(p)
      let chunk=chunks.get(address)
      if(!chunk)chunks.set(address,chunk={address,list:new Set()})
      const rec={p,key,joints,chunk,kind:p.kind,built:p.built,open:p.open,unique:groundCut(p),damage:wear(p),kit:kit(p,joints)}
      if(!p.built){
        pending.add(rec)
        rec.wood=paidWood(p)
        if(rec.wood)rec.courses=courses(rec)
      }else if(p.kind==='wall'&&p.tier===1&&p.notches){
        rec.kit={...rec.kit,main:carved(rec.kit.main,p.notches)}
      }
      records.set(id,rec)
      chunk.list.add(rec)
      touch(rec)
      if(p.built){
        if(rec.kit.moves.length)attach(rec)
        if(hearth(p.kind)||p.kind==='generator'||p.kind==='floodlight')stations.add(rec)
      }
    }
    dirtyIds.clear()
    for(const chunk of edits){
      if(chunk.structure)replace(chunk,true)
      if(chunk.outlines)replace(chunk,false)
      chunk.structure=chunk.outlines=false
      if(!chunk.list.size)chunks.delete(chunk.address)
    }
    for(const {x,z} of rects.values())rain?.cover?.repaint(x,z)
    if(refreshShadow){refresh();refreshShadow=false}
  }
  function show(p,build){
    const joints=p?endCuts(p,build):0
    const key=p?signature(p)+'/'+joints:''
    if(key!==selected){
      remove(ghost)
      ghost=null;selected=key
      if(p){
        ghost=assemble(parts({p,kit:kit(p,joints)},true),placement,'Placement preview',true)
        ghost.renderOrder=13
        scene.add(ghost)
      }
    }
    if(ghost)placement.uniforms.tint.value.setHex(p.reason?blocked:valid)
  }
  function update(s,dt){
    // Partial payments (including squad deltas) can replace paid without
    // issuing a topology notification. Watch only outstanding plans.
    for(const rec of pending)if(rec.wood!==paidWood(rec.p))dirtyIds.add(rec.p.id)
    if(dirtyIds.size){
      trace=s.ballistics
      flush(s)
    }
    if(stations.size||refreshFire||lamps?.visible)signals(s.time??0,dt)
    for(const rec of animated){
      const {p}=rec
      if(rec.level){
        const level=waterLevel(p)
        if(level!==rec.water)pose(rec,p.kind==='cistern'?T.MathUtils.clamp(level,rec.water-dt*3,rec.water+dt*3):level)
        continue
      }
      const target=rec.open?1:0
      if(target===rec.progress){animated.delete(rec);continue}
      const delta=dt/(p.kind==='gate'?.6:.36)
      rec.progress=target?Math.min(1,rec.progress+delta):Math.max(0,rec.progress-delta)
      pose(rec)
      if(rec.progress===target){
        animated.delete(rec)
        if(!s.shadowAt)refresh()
      }
    }
    show(s.build.active&&s.build.ghost,s.build)
  }
  function reset(){
    for(const rec of records.values())detach(rec)
    for(const chunk of chunks.values()){
      remove(chunk.solid)
      remove(chunk.plan)
    }
    if(refreshFire)fires?.setBuilt?.([])
    refreshFire=false
    if(lamps){remove(lamps);lamps.material.dispose();lamps.dispose();lamps=null}
    if(records.size){rain?.cover?.reset();refresh()}
    records.clear();chunks.clear();dirtyIds.clear();vents.clear()
    for(const kit of templates.values())for(const part of kit.moves)part.geometry.dispose()
    templates.clear()
    show(null)
  }
  return {dirty:p=>dirtyIds.add(p.id),reset,update,prepare,chunks}
}
