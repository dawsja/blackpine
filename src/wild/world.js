import {baked} from './bake.js'
import {keepAtlas} from './infected-atlas.js'
import {keepFatigues} from './camo.js'
import {createFires} from './fires.js'
import {createShelters} from './shelters.js'
import {cordon} from './cordon.js'
import {createCabins} from './cabins.js'
import {createSupplies} from './supplies.js'
import {createFieldMap} from './field-map.js'
import wildlifeModel from './models/wildlife.bin?url&inline'
import {readAnimals} from './animal-model.js'
import {createWildlife} from './wildlife.js'
import {createInfected} from './infected.js'
import {createFleet} from './fleet.js'
import {createSettlements} from './settlements.js'
import {createLandmarks} from './landmarks.js'
import {createWorldContent,LANDMARKS} from './world-content.js'
import {ridgeName} from './winter.js'
import {masonry,finishId} from './urban-batch.js'
import {createBallistics} from './ballistics.js'
import {createHarvest} from './harvest.js'
import {createBuilding} from './building.js'
import {createBuildMesh} from './build-mesh.js'
import {impactPool} from './impacts.js'
import {createStones} from './stones.js'
import {createCamps} from './camps.js'
import * as T from 'three'
import {createLand,clamp,lerp,smooth} from './land.js'
import {loadLandscape,sky,createTerrain} from './terrain.js'
import {createClimate} from './atmosphere.js'
import {createRain} from './rain.js'
import {createForest} from './forest.js'
import {createAircraft} from './aircraft.js'
import {createArms} from './arms.js'
import {headlamp} from './weapon-light.js'
import {createGear} from './gear.js'
import {createGearView} from './gear-view.js'
import {createBody} from './player-body.js'
import {Expedition,SpatialGrid,craftAt} from './simulation.js'
import {createSurvivors,createStudio} from './survivors.js'
import {lens as halo} from './survivor-props.js'
import {createLaptop} from './laptop-view.js'
import {makeLens} from './lens.js'
import {createParticles,kinds} from './particles.js'
import {createWake} from './wake.js'
import {createTrail} from './trail.js'
const {sin,cos,exp,max,min}=Math
const noop=()=>{},none=[]
// A teammate doing nothing, to warm up their materials before the jump.
const stand={name:'',yaw:0,pitch:0,vx:0,vy:0,vz:0,phase:'ground',phaseTime:9,time:3,down:false,reviving:false,grounded:true,
  crouch:0,sprint:0,aim:0,move:0,inspect:0,draw:1,mapProgress:0,packProgress:0,lean:0,swimming:false,swimBlend:0,swimPhase:0,
  swimSpeed:0,swimSprint:0,waterDepth:0,open:0,brakeL:0,brakeR:0,roll:0,dive:0,weapon:'ak',slots:['ak',null,'usp','knife'],worn:'assault',
  reload:-1,fireAge:9,secondary:false,bob:0,lastStep:0,health:100,lamp:true,vehicle:null,seat:0,survived:0,kills:0}
function freezeStatic(root){
  root.updateMatrixWorld(true)
  root.traverse(o=>{
    o.matrixAutoUpdate=false
    o.matrixWorldNeedsUpdate=false
    o.updateMatrixWorld=noop
  })
}
export async function createWorld(canvas,options,onSound,loading,app,uiSound){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:false,antialias:false,depth:false,stencil:false})
  renderer.autoClear=false
  renderer.info.autoReset=false
  renderer.debug.checkShaderErrors=false
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(69,1,.065,4850)
  scene.fog=new T.FogExp2(0x8297a7,.0011)
  const space=new SpatialGrid(),lens=makeLens(renderer)
  const sun=new T.DirectionalLight(0xffe5c0,3.46)
  const fill=new T.HemisphereLight(0xe0efff,0x9f947a,1.7)
  scene.add(sun,sun.target,fill)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.type=T.PCFShadowMap
  const shadow=sun.shadow
  shadow.mapSize.setScalar(2048)
  shadow.normalBias=.055;shadow.bias=-.00016
  Object.assign(shadow.camera,{left:-57,right:57,bottom:-57,top:57,near:1,far:265})
  shadow.camera.updateProjectionMatrix()
  sun.castShadow=true
  shadow.radius=1.35
  const freezeRange=(from,skip)=>{
    for(let i=from;i<scene.children.length;i++){
      const o=scene.children[i]
      if(skip?.has(o))continue
      freezeStatic(o)
    }
  }
  const screen=loading||(()=>{})
  screen('Surveying terrain')
  const assets=loadLandscape()
  const animals=fetch(wildlifeModel).then(r=>r.arrayBuffer()).then(readAnimals)
  const land=createLand()
  land.decks=space
  const canopy=createForest(scene,land)
  // Overlap synchronous aircraft & camp mesh construction with async texture decoding.
  const aircraft=await createAircraft(scene)
  const nCamps=scene.children.length
  const camps=await createCamps(scene,land,space)
  freezeRange(nCamps)
  const maps=await assets,dome=sky(scene,maps)
  screen('Building forest')
  const forest=await canopy
  const nTerrain=scene.children.length
  const terrain=createTerrain(scene,land,maps,forest.trunks,forest.crowns)
  freezeRange(nTerrain)
  for(const tree of forest.trunks)space.add(tree)
  screen('Preparing aircraft')
  const cloth=await baked.cloth
  if(cloth)keepFatigues(cloth)
  const arms=await createArms(aircraft.rig,{camera,sun,fill,environment:scene.environment})
  const nStones=scene.children.length
  const stones=createStones(scene,land,maps,space)
  freezeRange(nStones)
  const nSettle=scene.children.length
  const settlements=await createSettlements(scene,land,space,maps,forest)
  const doorSet=new Set(settlements.doors.map(d=>d.group))
  freezeRange(nSettle,doorSet)
  screen('Preparing the resistance drop')
  const nFires=scene.children.length
  const fires=createFires(scene,settlements.fires)
  for(let i=nFires;i<scene.children.length;i++)if(scene.children[i].isMesh)freezeStatic(scene.children[i])
  const nCordon=scene.children.length
  cordon(scene,land,settlements.mat)
  freezeRange(nCordon)
  const landmarks=createLandmarks(scene,land,space,settlements,{maps})
  settlements.doors.push(...landmarks.doors)
  settlements.footprints.push(...landmarks.footprints)
  const nCabins=scene.children.length
  const cabins=createCabins(scene,land,space,settlements)
  // Cabin construction sorts the valley before the ridge. Keep the original
  // door indices in save files, with the new entries at the end.
  settlements.doors.sort((a,b)=>+landmarks.doors.includes(a)-landmarks.doors.includes(b))
  settlements.snow.finish()
  for(const d of settlements.doors)doorSet.add(d.group)
  freezeRange(nCabins,doorSet)
  const nSupplies=scene.children.length
  const supplies=createSupplies(scene,land,space,settlements,cabins,arms)
  for(let i=nSupplies;i<scene.children.length;i++)if(scene.children[i].name==='Resistance caches')freezeStatic(scene.children[i])
  const fieldMap=createFieldMap(land,settlements,forest,arms.driver,scene.environment)
  const {helicopter,chute}=aircraft
  const particles=createParticles(scene,maps),dust=impactPool(scene,particles)
  const wake=createWake(land,terrain,particles),trail=createTrail(land,particles,terrain.tracks)
  const state=new Expedition(land,space,(event,hit)=>{
    onSound?.(event,state,hit)
    wake.event(event,state,hit);trail.event(event,state,hit)
    // In a squad the bite may be meant for somebody else, and every kill
    // belongs to whoever made it.
    const {team}=state
    if(event==='zombieAttack'&&(!team||hit.target===state))state.zombieHit(hit)
    if(event==='zombieDeath'){if(!team||team.host&&!hit.by)state.kills++;state.recount()}
    team?.event(event,hit)
    if(event==='horde')state.tell('Horde approaching   /   Wave '+hit.wave,5)
    if(event==='arrowHit'&&hit?.surface!=='flesh')arrows.embed(state.arrows.at(-1))
    if((event==='shot'||event==='pellet'||event==='strike')&&hit&&hit.surface!=='flesh')mark(hit,state.axe??state.weapon)
  },{worldMode:options.worldMode??'survival'})
  const mark=(hit,weapon)=>{dust.burst(hit,weapon);hit.object?.onHit?.(hit,weapon)}
  const eye=new T.Vector3(),front=new T.Vector3(),murk=new T.Color(.012,.115,.125)
  state.fleet=createFleet(scene,land,space,{...arms.driver,masonry:settlements.mat})
  // Skip per-frame matrix traversals on parked vehicles and hidden aircraft/chute
  // subtrees while guaranteeing exact updates whenever active/moved. (Doors are
  // frozen directly in urban-doors.js and update explicitly on swing/barricade.)
  for(const [at,car] of state.fleet.cars.entries()){
    const r=car.model.root,origRoot=r.updateMatrixWorld
    let lx=NaN,ly=NaN,lz=NaN,ry=NaN,wasActive=true
    r.updateMatrixWorld=function(force){
      const active=state.vehicle?.model===car.model||state.fleet.cars[at].active
      if(force||active||wasActive||this.position.x!==lx||this.position.y!==ly||this.position.z!==lz||this.rotation.y!==ry){
        lx=this.position.x;ly=this.position.y;lz=this.position.z;ry=this.rotation.y;wasActive=active
        origRoot.call(this,force)
      }
    }
    const patch=car.patch,origPatch=patch.updateMatrixWorld
    patch.updateMatrixWorld=function(force){if(force)origPatch.call(this,true)}
  }
  for(const craft of [helicopter,chute]){
    const origCraft=craft.updateMatrixWorld
    craft.updateMatrixWorld=function(force){if(force||this.visible)origCraft.call(this,force)}
  }
  Object.assign(state,{forest,supplies,settlements,cabins,doors:settlements.doors,
    shelters:createShelters(scene,land,settlements,cabins)})
  // Keep base, stash and stove IDs stable too. The two named landmarks
  // would otherwise be numbered ahead of every building on Pine Ridge.
  const homes=state.shelters.buildings
  homes.sort((a,b)=>Number(!!a.landmark)-Number(!!b.landmark))
  homes.forEach((b,id)=>{
    if(b.landmark)b.name=LANDMARKS[b.landmark].name
    else if(b.id!==id&&!b.cabin)b.name=ridgeName+' '+(id+1)
    b.id=id
  })
  // Projects already emit a positioned projectRestored event. The restore
  // hook also runs on save loads and squad updates, which should be silent.
  state.worldContent=createWorldContent(supplies.seed,{land,emit:(...a)=>state.emit(...a),
    onRestore(){state.shadowAt=state.time+.08}})
  // Fit the container colliders and attach their instanced meshes before
  // navigation is built and the scene is submitted for shader compilation.
  landmarks.update(0,state,state.worldContent)
  const skins=await baked.atlas
  if(skins)keepAtlas(skins)
  const gear=createGear(state,{close:()=>gear.close?.(),sound:name=>onSound?.(name,state)})
  const body=createBody(scene,land)
  const kit=createGearView(arms.driver,supplies.model,scene.environment,gear)
  const pickup=arms.pickup
  const survivors=createSurvivors(scene,land,{pickup,tools:supplies.model,wing:aircraft.wingFor,mat:settlements.mat,squadPage:fieldMap.squadPage})
  const studio=createStudio({pickup,environment:scene.environment})
  // The scenes in scripts/ have no menu, and so no laptop.
  const laptop=app&&createLaptop(arms.driver,{environment:scene.environment,land,app,studio,sound:uiSound})
  const seed=()=>Math.floor(Math.random()*0x7fffffff)
  state.weatherSeed=seed()
  const nClimate=scene.children.length
  const climate=createClimate(scene,camera,sun,fill,maps,forest,state)
  const beam=scene.children.find((o,i)=>i>=nClimate&&o.isSpotLight)
  const nWeather=scene.children.length,rain=createRain(scene,land,state)
  const precipitation=scene.children.slice(nWeather),stoneFog=new T.Color(.008,.011,.014)
  const sunVector=maps.air.keyDir.value
  state.infected=createInfected(scene,land,space,state.emit,particles,{mode:state.worldMode,seed:state.weatherSeed})
  state.setWorldMode(options.worldMode??'survival')
  state.recount()
  state.ballistics=createBallistics(scene,land,space,forest)
  const construction=createBuildMesh(scene,land,settlements.mat,rain,fires,renderer)
  state.build=createBuilding(state,{scene,mesh:construction,burst:hit=>dust.burst(hit)})
  state.harvest=createHarvest(state,scene,dust.clearTree)
  state.wildlife=createWildlife(state,{scene,models:await animals,particles})
  const lights=fieldLights(scene,state,particles),arrows=arrowFlight(scene,settlements.mat),snares=snareField(scene,supplies)
  const heat=heatSignatures(scene,state,lights,renderer,lens)
  state.chutePose=new T.Matrix4()
  state.sightline=()=>({origin:camera.position,axis:camera.getWorldDirection(front)})
  let oldX=Infinity,oldZ=Infinity,activeShadow=false,driver=null,lying=0,optics=0,thermal=0,fade=0
  const toward=new T.Vector3()
  // Look over the shoulder of a teammate, from in front of any wall.
  function follow(s){
    const subject=s.team?.watching,far=subject?.vehicle?6.4:2.9
    camera.rotation.set(max(-1.2,min(1,s.pitch)),s.yaw,0,'YXZ')
    camera.getWorldDirection(toward).negate()
    eye.set(s.x,s.y+(subject?.vehicle?.8:subject?.down?-.7:.24),s.z)
    const wall=state.ballistics(eye,toward)
    camera.position.copy(eye).addScaledVector(toward,max(.4,min(far,(wall?.distance??99)-.28)))
    camera.position.y=max(camera.position.y,land.height(camera.position.x,camera.position.z)+.25)
  }
  function resize(){
    const aspect=innerWidth/innerHeight
    const factor=Math.min(2,devicePixelRatio)*options.scale/100
    const w=Math.round(innerWidth*factor),h=Math.round(innerHeight*factor)
    renderer.setSize(w,h,false)
    lens.resize(w,h,options.quality)
    camera.aspect=aspect;camera.updateProjectionMatrix()
    arms.resize(aspect)
    oldX=Infinity
  }
  resize()
  // `real` keeps the laptop moving while the valley itself stands still.
  function draw(dt,real=dt){
    const s=state,lost=s.phase==='lost',t=s.time,q=options.quality
    const ground=s.phase==='ground',cabin=s.phase==='cabin',flying=s.phase==='fall'
    const cave=ground?(s.mineDepth||0):0
    const motion=options.motion
    const alpha=!lost&&!s.vehicle&&s.renderAlpha!==undefined&&s.prevX!==undefined?s.renderAlpha:1
    const sx=alpha<1?s.prevX+(s.x-s.prevX)*alpha:s.x
    const sy=alpha<1?s.prevY+(s.y-s.prevY)*alpha:s.y
    const sz=alpha<1?s.prevZ+(s.z-s.prevZ)*alpha:s.z
    const sRoll=alpha<1&&s.prevRoll!==undefined?s.prevRoll+(s.roll-s.prevRoll)*alpha:s.roll
    const sLean=alpha<1&&s.prevLean!==undefined?s.prevLean+(s.lean-s.prevLean)*alpha:s.lean
    const sBob=alpha<1&&s.prevBob!==undefined?s.prevBob+(s.bob-s.prevBob)*alpha:s.bob
    const swim=ground?(s.swimBlend||0):0
    const field=s.vehicle?max(70,options.fov):options.fov+(flying?6+7*motion*s.dive:ground?s.sprint*3+s.swimSprint*2.2:0)-s.aim*(s.weapon==='scout'?options.fov-17:25)
    const glass=ground&&s.binocularsActive&&!s.mapOpen&&!s.packOpen&&!s.mapProgress&&!s.packProgress?1:0
    optics+=(glass-optics)*(1-exp(-dt*16))
    if(Math.abs(glass-optics)<.0001)optics=glass
    thermal=glass&&!!s.binocularsThermal&&!s.laptopOpen&&!s.desk&&!laptop?.progress?min(1,thermal+dt/.12):0
    const infrared=optics>.01&&thermal>.01
    const fov=s.fov=field+(19-field)*optics
    if(Math.abs(fov-camera.fov)>.005){camera.fov=fov;camera.updateProjectionMatrix()}
    const landing=exp(-s.landAge*8)*sin(s.landAge*15)
    const jolt=s.phase==='chute'?exp(-Math.abs(s.phaseTime-.65)*3)*sin(s.phaseTime*6):0
    const settle=s.move*cos(sBob*2-1.12)
    const bounce=motion*(-(.016+.006*s.sprint)*settle+.005*sin(t*2.2)+.15*jolt-.36*landing)
    const vib=cabin?(.0014*sin(t*138.4)+.0011*sin(t*48.2))*motion:0
    // Gentle camera buoyancy & stroke surge synced to ocean swell and swimming cadence.
    const swellY=swim>.001?wake.level(sx,sz,t):0
    const swimHeave=swim*motion*(.44*swellY+.024*sin(s.swimPhase)*(1-.45*s.swimSprint)+.02*s.swimSurge)
    const swimFwd=swim*motion*.046*s.swimSurge
    const swimDip=ground?(s.plungeDip||0)+(s.swimming?s.crouch*.32:0):0
    eye.set(
      sx-.19*sLean*cos(s.yaw)-sin(s.yaw)*swimFwd,
      sy-swimDip+bounce+swimHeave+vib,
      sz+.19*sLean*sin(s.yaw)-cos(s.yaw)*swimFwd
    )
    camera.position.copy(eye)
    if(s.ladder){
      const step=s.ladder.cycle*Math.PI,dx=.029*sin(step)*motion
      camera.position.x+=cos(s.ladder.yaw)*dx;camera.position.z-=sin(s.ladder.yaw)*dx
      camera.position.y+=.022*motion*sin(2*step)
    }
    const swimPitch=swim*(.018*s.swimSurge-.014*cos(s.swimPhase)*s.swimSpeed*(1-s.swimSprint))
    const swimCrawlRoll=swim*.046*s.swimSprint*sin(s.swimPhase)
    const pitch=s.pitch+s.recoil+motion*(.003*settle-.09*landing+.115*jolt+.002*cos(t*2.11)+swimPitch)+vib
    const bank=.011*sin(t*.77)
    const roll=sLean*.107+motion*(sRoll+s.move*.008*cos(sBob)+swimCrawlRoll+(cabin?bank:.008*sin(t))*(1-s.aim))
    // Eyes go down to the gear, but not off the horizon entirely.
    const down=smooth(0,.7,s.packProgress)*.24*max(0,min(1,(s.pitch+1.2)/.6))
    // Follow the hands into the crouch. Keep the player's actual sightline
    // independent so turning away still cancels dressing.
    let tilt=0,pan=0
    if(s.skinning){
      const {animal:a,time,duration}=s.skinning
      const f=smooth(.03,.4,time)*smooth(duration,duration-.33,time)
      const dx=eye.x-a.x,dz=eye.z-a.z
      const facing=Math.atan2(dx,dz)-s.yaw
      pan=f*Math.atan2(sin(facing),cos(facing))
      tilt=f*(Math.atan2(a.y+(a.deer?.29:.119)-eye.y,Math.hypot(dx,dz))+.131-s.pitch)
    }
    camera.rotation.set(pitch-down+tilt+(s.camPunchX||0)*motion,s.yaw+s.sideKick+pan+(s.camPunchY||0)*motion,
      roll+(s.camPunchRoll||0)*motion,'YXZ')
    // Wounded: the view sinks to the ground and tips over.
    lying+=((s.down?1:0)-lying)*(1-exp(-dt*(s.down?5.5:3.6)))
    if(lying>.002){
      const drop=smooth(0,1,lying)
      camera.position.y-=1.24*drop;eye.y=camera.position.y
      camera.rotation.z+=(.42+.03*sin(t*.8))*drop;camera.rotation.x+=.13*drop+.012*sin(t*1.3)*drop
    }else lying=0
    if(lost)follow(s)
    state.fleet.update(s,camera,motion)
    if(driver!==s.vehicle){driver=s.vehicle;oldX=Infinity}
    camera.updateMatrixWorld()
    // It waits until the last of the squad has jumped.
    const craft=s.team?.craft(),hover=cabin||!!craft?.hover
    const elapsed=t-(craft?.left??s.exitTime)
    helicopter.visible=hover||elapsed<18
    if(helicopter.visible){
      if(hover){
        craftAt(t,helicopter.position)
        helicopter.rotation.set(.006*sin(t*1.05),0,bank,'YXZ')
      }else{
        helicopter.position.set((craft?.x??s.jumpX)+.52*elapsed+.99*elapsed**2,254+elapsed*.91,(craft?.z??s.jumpZ)+elapsed**1.68)
        helicopter.rotation.set(0,-.37*smooth(0,7,elapsed),-.116*smooth(0,5,elapsed),'YXZ')
      }
    }
    const wing=flying&&s.cutaway?s.releaseOpen*(1-smooth(0,.21,s.phaseTime)):s.open
    if(wing>.003||chute.visible){
      chute.position.copy(eye)
      chute.rotation.set(0,s.yaw,sRoll*.53,'YXZ')
      chute.updateMatrixWorld()
      s.chutePose.multiplyMatrices(camera.matrixWorldInverse,chute.matrixWorld)
    }
    if(helicopter.visible||chute.visible||wing>.003)aircraft.update(t,wing,s.brakeL,s.brakeR)
    dome.position.copy(camera.position)
    // A passenger sees the driver's switch, without losing their own setting.
    const lamp=s.lamp
    if(driver&&s.seat>0)s.lamp=s.team?.crew?.[driver.crew[0]]?.lit??driver.lights
    const moved=climate.update()
    // Climate rewrites these values on every draw, even at a frozen
    // clock. At the portal the multiplier returns to one for this weather.
    if(cave>.01){
      const dark=smooth(.18,.92,cave)
      sun.intensity*=1-.995*dark
      fill.intensity*=1-.97*dark
      scene.environmentIntensity*=1-.96*dark
      maps.air.bounce.value.multiplyScalar(1-.985*dark)
      maps.air.beam.value.multiplyScalar(1-.995*dark)
      scene.fog.color.lerp(stoneFog,dark)
      scene.fog.density=lerp(scene.fog.density,.048,dark)
    }
    if(driver){
      // The fleet reads lit on the next physics tick to charge the battery
      // for the actual headlights. An empty battery cannot power the beam.
      s.lit=(!driver.consumeFuel||driver.battery>0)&&(s.lamp??s.lit)
      if(!s.seat)driver.lights=s.lit
      if(!s.lit)beam.intensity=0
      s.lamp=lamp
    }else headlamp(s,camera,beam)
    // Below the surface the haze becomes the water itself. Every material and
    // the sky already share this fog, so nothing else has to change.
    const depth=ground&&s.waterDepth>.3?wake.level(s.x,s.z,t)-camera.position.y:-1
    s.under=depth>0?min(1,depth*14):0
    if(s.under){
      scene.fog.color.copy(murk).multiply(maps.air.bounce.value)
      scene.fog.density=.19
    }
    s.build.tick()
    construction.update(s,dt,camera)
    s.harvest.update(dt,camera)
    if(cave>.35)for(const layer of precipitation)layer.visible=false
    else rain(camera,t,q)
    terrain.update(camera,t,q,s.weather.wind)
    forest.update(camera,t,q)
    camps.update(camera,t)
    settlements.update?.(camera,t)
    landmarks.update(t,camera,state.worldContent)
    fires(s)
    cabins.update(s)
    s.shelters.update(s)
    supplies.update(s)
    lights.update(dt,t,camera)
    arrows.update(s)
    snares.update(s,camera.position)
    state.infected.update(s,camera,q)
    state.wildlife.view.update(s,camera,q)
    if(s.shadowAt&&t>=s.shadowAt){renderer.shadowMap.needsUpdate=true;s.shadowAt=0}
    stones.update(camera,t,q)
    const sdx=s.x-oldX,sdz=s.z-oldZ
    if((ground||driver||s.altitude<34)&&(!activeShadow||moved||sdx*sdx+sdz*sdz>144)){
      activeShadow=true;oldX=s.x;oldZ=s.z
      sun.target.position.set(s.x,land.height(s.x,s.z),s.z)
      sun.position.copy(sun.target.position).addScaledVector(sunVector,132)
      renderer.shadowMap.needsUpdate=true
    }else if(oldX===Infinity||cabin&&activeShadow||moved&&!activeShadow){
      activeShadow=false;oldX=0;sun.target.position.set(0,0,0)
      sun.position.copy(sunVector).multiplyScalar(132)
      renderer.shadowMap.needsUpdate=true
    }
    wake.update(s,dt,camera);trail.update(s,dt);particles.update(t)
    survivors.update(s.team?.views??none,camera,t,q)
    if(!driver&&!lost)arms.update(dt,s,lights.nearestFlare)
    body.update(s,camera,dt)
    // Update scene world matrices once per frame across reflection, mirror and main passes.
    scene.matrixWorldAutoUpdate=true
    scene.updateMatrixWorld()
    scene.matrixWorldAutoUpdate=false
    renderer.info.reset()
    const shadowDue=renderer.shadowMap.needsUpdate
    let reflected=false
    if(s.time>.04||(driver&&!lost)){
      terrain.setCoarse(true)
      try{
        reflected=s.time>.04?terrain.reflect(renderer,camera,t,q,s,shadowDue):false
        if(driver&&!lost)driver.model.mirrors(renderer,camera,t,q,reflected)
      }finally{
        terrain.setCoarse(false)
      }
    }
    renderer.setRenderTarget(infrared?lens.thermalFrame:lens.target)
    renderer.clear()
    body.show(true)
    renderer.render(scene,camera)
    body.show(false)
    if(infrared)heat.draw(camera)
    scene.matrixWorldAutoUpdate=true
    const away=max(s.mapProgress,s.packProgress,(s.tend||0)*.3,lying*.4,optics,laptop?.progress??0)
    if(!driver&&!lost&&!infrared&&away<.215)arms.render(renderer,q,smooth(0,.215,away))
    kit.render(renderer,s,camera.aspect,dt)
    if(s.mapProgress>0)fieldMap.render(renderer,s,camera.aspect)
    if(laptop){laptop.render(renderer,lens,s,camera.aspect,real,options.lens);s.desk=laptop.progress}
    const glare=max(0,camera.getWorldDirection(front).dot(maps.air.solar.value))**9*sun.intensity/3.52*s.weather.day
    // Use elapsed frame time here. The valley clock may advance hours in
    // seconds. Let the coast show between casting off and coming alongside.
    const trip=s.transit
    const shade=s.sleeping?1:!trip?0:trip.kind==='skiff'?
      .18+.79*smooth(1.3,.32,min(trip.time,trip.duration-trip.time)):.22
    fade+=(shade-fade)*(1-exp(-dt*(shade>fade?7:4.5)))
    if(fade<.0001)fade=0
    renderer.toneMappingExposure=(1-fade*(1-(laptop?.progress??0)))**2
    lens.show(s,glare,options.lens,infrared?thermal:0)
  }
  async function prepare(){
    // Precompile all scenes (world, arms, fieldMap, gear-view, studio, laptop) in one
    // parallel KHR_parallel_shader_compile batch before warming dynamic passes.
    screen('Preparing flight')
    const s=state,q=options.quality
    const nextFrame=()=>new Promise(r=>requestAnimationFrame(r))
    await Promise.all(['600 40px "Barlow Condensed"','500 24px Barlow','600 24px Barlow']
      .map(f=>document.fonts?.load?.(f).catch(()=>{})))
    Object.assign(s,{phase:'ground',phaseTime:2,time:3,x:0,z:7,y:land.height(0,7)+1.68,pitch:-.22,altitude:0,open:0,grounded:true,swimming:false,weapon:'ak',fireAge:0})
    camera.position.set(0,s.y,7);camera.rotation.set(-.22,0,0,'YXZ');camera.updateMatrixWorld()
    climate.update()
    landmarks.update(s.time,camera,s.worldContent)
    rain(camera,3,q);terrain.update(camera,3,q);forest.update(camera,3,q);stones.update(camera,3,q);supplies.update(s)
    // Attach all runtime-toggled material owners before parallel compileAsync:
    // scout pickup (MeshPhysicalMaterial wood+glass), driver morph hands, mirror glass, and ak in arms.
    const scoutPickup=arms.pickup('scout'),clearSample=construction.prepare()
    if(scoutPickup)scene.add(scoutPickup)
    const car=state.fleet.cars[0]
    Object.assign(s,{x:car.x,y:car.y+1.5,z:car.z})
    state.fleet.enter(s)
    state.fleet.update(s,camera,0);camera.updateMatrixWorld()
    car.model.mirrors.attach?.()
    survivors.update(['male','female'].map((look,id)=>({...stand,id,look,mapProgress:id,reading:!!id,
      x:car.x+3+id,y:car.y+1.68,z:car.z-5})),camera,3,q)
    arms.update(.016,{...s,phase:'ground',weapon:'ak',fireAge:0})
    scene.updateMatrixWorld(true)
    if(laptop?.prepare)await laptop.build()
    // Bind lens.target so compileAsync targets the linear FBO shader variant (not swapchain sRGB).
    const jobs=[]
    const submit=job=>{if(job)jobs.push(Promise.resolve(job))}
    renderer.setRenderTarget(lens.target)
    submit(renderer.compileAsync?renderer.compileAsync(scene,camera):renderer.compile(scene,camera))
    submit(lens.prepareThermal())
    submit(heat.prepare(camera,q))
    renderer.setRenderTarget(lens.target)
    submit(arms.prepare?arms.prepare(renderer,s):(renderer.compileAsync?renderer.compileAsync(arms.scene,arms.camera):renderer.compile(arms.scene,arms.camera)))
    if(fieldMap.prepare){renderer.setRenderTarget(lens.target);submit(fieldMap.prepare(renderer))}
    if(kit.prepare){renderer.setRenderTarget(lens.target);submit(kit.prepare(renderer))}
    if(studio.prepare)submit(studio.prepare(renderer))
    if(laptop?.prepare){renderer.setRenderTarget(lens.target);submit(laptop.prepare(renderer))}
    await Promise.all(jobs)
    renderer.setRenderTarget(lens.target)
    if(scoutPickup)scoutPickup.removeFromParent()
    car.model.mirrors.detach?.()
    survivors.reset()
    state.fleet.reset()
    s.vehicle=null;s.seat=0;driver=null;oldX=Infinity
    // Warm ground shadow pass, dust, ak + usp + knife arms, lens (and fieldMap fallback).
    Object.assign(s,{phase:'ground',phaseTime:2,time:3,x:0,z:7,y:land.height(0,7)+1.68,pitch:-.22,altitude:0,open:0,weapon:'ak',fireAge:0})
    dust.burst({x:0,y:s.y-.24,z:s.z-1,surface:'stone',normal:new T.Vector3(0,0,1),distance:1})
    draw(.016)
    clearSample()
    // The first raindrop near the coast starts the ripple solver. Step it
    // once at zero amplitude here so entering the sump cannot compile it.
    maps.water.update(renderer,s.time,s.x,s.z,true)
    maps.water.disturb(s.x,s.z,.1,0)
    maps.water.update(renderer,s.time+.02,s.x,s.z,true)
    renderer.setRenderTarget(lens.target)
    s.fireAge=9;s.weapon='usp';arms.update(.4,s);arms.render(renderer,q,0)
    s.weapon='knife';arms.update(.016,s);arms.render(renderer,q,0)
    if(!fieldMap.prepare){s.mapProgress=1;fieldMap.render(renderer,s,camera.aspect);s.mapProgress=0}
    screen('Packing supplies')
    // Sew the gear and show it once with one of everything.
    if(!kit.prepare)kit.build()
    s.worn='ruck';s.bag.resize(35)
    for(const id of ['med','food','water','ammo','wood'])s.bag.add(id,2)
    for(const list of [['ak','shotgun','usp'],['mp5','scout','usp'],['carbine','mp5','usp']]){
      s.slots.splice(0,3,...list);s.packProgress=1;renderer.setRenderTarget(lens.target);kit.render(renderer,s,camera.aspect,.016)
    }
    s.packProgress=0;kit.reset()
    if(laptop){
      screen('Starting the field terminal')
      if(!laptop.prepare)await laptop.build()
      // Dress four people, so that the first look at the squad does not stall.
      studio.draw(renderer,{width:640,height:640,figures:['male','female','male','female'].map((look,i)=>({look,x:i-1.5,yaw:0,weapon:['ak','shotgun','carbine','mp5'][i],pose:'stand'}))})
      // Alone, a figure is shown in full detail.
      for(const look of ['female','male'])studio.draw(renderer,{width:640,height:700,figures:[{look,x:0,yaw:0,weapon:'ak',pose:'stand'}]})
      renderer.setRenderTarget(lens.target);laptop.open('home',{instant:true})
      laptop.render(renderer,lens,s,camera.aspect,.016,options.lens)
      laptop.reset()
    }
    // Prime cabin, freefall hands, and canopy/risers passes.
    for(const [phase,z,altitude,pitch,open] of [
      ['cabin',174,231,-.245,0],['fall',154,156,-.71,0],['chute',121,95,.95,1],['chute',121,95,-.1,.4]
    ]){
      Object.assign(s,{phase,phaseTime:2,time:3,x:0,z,y:land.height(0,z)+altitude,pitch,altitude,open})
      // The hands need a moment to reach the lines before those are drawn.
      if(phase==='chute')arms.update(.4,s)
      draw(.4)
    }
    await nextFrame()
    restart()
  }
  function restart(lootSeed){
    terrain.tracks.reset()
    state.infected.reset();settlements.reset();supplies.reset(lootSeed)
    kit.reset()
    // Expedition.resetValley resets worldContent with the new supplies.seed.
    state.reset()
    if(state.worldContent.containers.squadSize!==1)state.worldContent.setSquad(1)
    landmarks.reset?.()
    landmarks.update(0,state,state.worldContent)
    state.weatherSeed=seed();state.fleet.reset();dust.reset();particles.reset();wake.reset()
    lights.reset();arrows.reset();snares.reset();survivors.reset()
    driver=null;oldX=Infinity;activeShadow=false;lying=optics=thermal=fade=0
    renderer.toneMappingExposure=1
    camera.fov=state.fov=options.fov;camera.updateProjectionMatrix()
    state.lit=false;beam.intensity=0;state.under=0
  }
  return {lens,state,gear,kit,laptop,survivors,studio,mark,renderer,draw,prepare,resize,restart,camera,land,scene,forest,space,rain,construction,landmarks}
}

// Borrow the live poses and geometry without changing world materials, layers
// or visibility. The second framebuffer shares the first one's opaque depth.
function heatSignatures(world,s,lights,renderer,lens){
  const scene=new T.Scene(),copies=new WeakMap(),materials=new WeakMap()
  scene.matrixWorldAutoUpdate=false
  const infected=world.children.filter(o=>o.isInstancedMesh&&o.geometry.attributes.survivor)
  const alive=new Float32Array(s.infected.actors.length)
  const flames=world.getObjectByName('Engine flames')
  const fire=new T.ShaderMaterial({
    uniforms:flames.material.uniforms,vertexShader:flames.material.vertexShader,
    transparent:true,depthWrite:false,blending:T.CustomBlending,
    blendEquation:T.MaxEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    fragmentShader:`
      varying vec2 tc;
      varying float age,d,alpha;
      uniform sampler2D puff;
      void main(){
        float flame=texture2D(puff,tc).a*alpha*(1.-smoothstep(116.,251.,d));
        float power=smoothstep(.035,.48,flame);
        gl_FragColor=vec4(power,power,0.,1.);
      }`
  })
  function skin(source,temperature){
    const original=source.material
    let material=materials.get(original)
    if(material)return material
    // The crowd fetches a row from a bone texture, animals have their own
    // joint palette, and teammates use native skinning. Keep all three
    // vertex paths identical to the depth pass, including the current LOD.
    const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:''}
    original.onBeforeCompile(shader,renderer)
    let cull=''
    if(source.isInstancedMesh){
      shader.uniforms.alive={value:alive}
      shader.vertexShader='uniform float alive['+alive.length+'];\n'+shader.vertexShader
      cull='if(alive[int(survivor.x)]<.5)gl_Position=vec4(2.,2.,2.,1.);'
    }
    // Both human rigs label exposed skin, leather and hair in layer.x.
    // Keep faces and hands warm, boots and insulated equipment cooler.
    const surface=source.isInstancedMesh||source.isSkinnedMesh?`
        int kind=int(layer.x+.5);
        warmth=.018*smoothstep(.35,1.18,position.y)-.023;
        if(kind==0||kind==5)warmth=.057;
        if(kind==3||kind==4||kind==8||kind==12)warmth=-.066;
        if(kind==2||kind==9)warmth-=.023;`:`
        warmth=bind.x>=6.?-.027:.014;
        if(bind.w==4.||bind.w==5.)warmth=.064;
        if(bind.w==8.)warmth=-.085;`
    shader.vertexShader='varying float warmth;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',surface+'\n#include <project_vertex>\n'+cull)
    shader.uniforms.temperature={value:temperature}
    shader.fragmentShader=`
      uniform float temperature;
      varying float warmth;
      varying vec3 vNormal,vViewPosition;
      void main(){
        float facing=abs(dot(normalize(vNormal),normalize(vViewPosition)));
        float core=smoothstep(.1,.99,facing);
        gl_FragColor=vec4(temperature+warmth-.052*(1.-core),.25+.75*core,0.,1.);
      }`
    material=new T.ShaderMaterial({...shader,vertexColors:true,side:T.DoubleSide,depthWrite:false})
    materials.set(original,material)
    original.addEventListener('dispose',()=>material.dispose())
    return material
  }
  function add(source,material){
    let copy=copies.get(source)
    if(!copy){
      copy=source.clone(false)
      copy.material=material
      copy.matrixWorld=source.matrixWorld
      if(source.isInstancedMesh)copy.instanceMatrix=source.instanceMatrix
      copies.set(source,copy)
    }
    copy.visible=true
    copy.geometry=source.geometry
    if(source.isInstancedMesh)copy.count=source.count
    scene.add(copy)
    return copy
  }
  // The falloff follows the actual bonnet and grille, and the firebox
  // glows through its iron bars. Only flare tips and generator motors
  // need small extra volumes as they sit inside larger prop batches.
  function incandescent(field){
    return new T.ShaderMaterial({depthWrite:false,
      vertexShader:`
        varying vec3 offset;
        void main(){
          vec3 transformed=position;
          #include <project_vertex>
          offset=${field};
        }`,
      fragmentShader:`
        varying vec3 offset;
        void main(){
          float d=dot(offset,offset);
          if(d>1.45)discard;
          float heat=(1.-.32*smoothstep(.06,1.1,d))*(1.-smoothstep(.96,1.45,d));
          gl_FragColor=vec4(heat,heat,0.,1.);
        }`
    })
  }
  const hood=incandescent('(position-vec3(0.,.988,-1.29))/vec3(.69,.424,.82)')
  const grate=incandescent('position*vec3(4.2,7.8,1.)')
  const core=incandescent('vec3(normalize(normalMatrix*normal).xy,0.)')
  const sphere=new T.SphereGeometry(1,16,10),local=new T.Matrix4(),pool=[]
  let next=0
  function hot(x,y,z,w,h,d,parent){
    const mesh=pool[next]??=new T.Mesh(sphere,core)
    next++
    mesh.matrixWorld.makeScale(w,h,d).setPosition(x,y,z)
    if(parent)mesh.matrixWorld.premultiply(parent)
    scene.add(mesh)
  }
  function collect(warm=false){
    scene.clear()
    if(flames.visible)add(flames,fire)
    for(const a of s.infected.actors)alive[a.id]=a.alive&&a.visible?1:0
    for(const batch of infected)if(warm||batch.visible&&batch.count)add(batch,skin(batch,.78))
    const {view,actors}=s.wildlife
    if(view.group.visible)for(const root of view.group.children){
      if(!root.visible)continue
      // Each animal keeps its view for life. Only the vertical component
      // of its world position changes when the hooves meet uneven ground.
      const mesh=root.children[0],m=root.matrix.elements
      const animal=copies.get(mesh)?.userData.animal??actors.find(a=>a.x===m[12]&&a.z===m[14])
      if(!mesh.visible||!animal?.alive||animal.taken)continue
      add(mesh,skin(mesh,.74)).userData.animal=animal
    }
    // The crew renderer hides lost and disconnected players at group level.
    if(warm||s.team?.views?.length)for(const group of world.children){
      const mesh=group.children[0]
      if(group.visible&&mesh?.visible&&mesh.isSkinnedMesh&&mesh.name==='Teammate')add(mesh,skin(mesh,.88))
    }
    next=0
    for(const f of lights.flares)if(f.body.visible&&f.power>0){
      const r=.062*f.power
      hot(f.at.x,f.at.y,f.at.z,r,r*1.45,r)
    }
    if(warm||lights.grate.visible)add(lights.grate,grate)
    for(const p of s.build.activeEmitters().generators){
      local.makeRotationY(Math.atan2(p.nx,p.nz)).setPosition(p.x,p.y,p.z)
      hot(-.17,.34,0,.31,.24,.37,local)
    }
    for(const car of s.fleet.cars){
      const {root}=car.model
      if(!(warm&&car===s.fleet.cars[0])&&!(car.running&&root.visible))continue
      for(const panel of root.children)
        if(panel.name==='Bodywork'&&panel.visible&&!panel.material.transparent)add(panel,hood)
    }
    if(warm&&!next)hot(0,0,0,1,1,1)
  }
  function prepare(camera,quality){
    // Animal views are made lazily. Sight one for the shader batch without
    // moving a real animal or the player's camera.
    const {view,actors}=s.wildlife,a=actors[0]
    if(a){
      const eye=new T.PerspectiveCamera()
      eye.position.set(a.x,a.y+.6,a.z+4);eye.updateMatrixWorld()
      view.update(s,eye,quality)
    }
    collect(true)
    view.update(s,camera,quality)
    renderer.setRenderTarget(lens.thermalTarget)
    return renderer.compileAsync?renderer.compileAsync(scene,camera):renderer.compile(scene,camera)
  }
  function draw(camera){
    collect()
    renderer.setRenderTarget(lens.thermalTarget)
    renderer.clear(true,false,false)
    renderer.render(scene,camera)
    renderer.setRenderTarget(lens.thermalFrame)
  }
  return {prepare,draw}
}

// Keep the light count constant through the warm-up, reflections and main
// pass. More burning sticks add glowing props, never more shader variants.
function fieldLights(scene,s,particles){
  const hot=new T.SphereGeometry(.031,8,6)
  const coal=new T.MeshBasicMaterial({color:new T.Color(9,.39,.065)})
  const spark=new T.Color(0xff6032),smoke=new T.Color(0xce9e91)
  const flares=Array.from({length:16},()=>{
    const body=s.supplies.model({id:'flare'}),tip=new T.Mesh(hot,coal),glow=halo()
    body.name='Road flare';body.visible=false
    tip.position.set(.157,.02,0)
    glow.name='Flare glow';glow.visible=true;glow.material.color.setRGB(6,.072,.023)
    tip.add(glow);body.add(tip);scene.add(body)
    return {body,tip,glow,at:new T.Vector3(),distance:0,power:0,until:0}
  })
  const red=[new T.PointLight(0xff2616,0,17,1.67),new T.PointLight(0xff2616,0,17,1.67)]
  const hearth=new T.PointLight(0xff8838,0,8,1.6)
  const torch=new T.PointLight(0xff8432,0,14.5,1.6)
  const amber=new T.Color(0xff963e),orange=new T.Color(0xff7727)
  const reach=new T.Ray(),wall=new T.Box3(),point=new T.Vector3()
  torch.name='Resin torch'
  function firelight(camera,t){
    if(!s.torchLit||s.phase!=='ground'||s.vehicle||s.down){torch.intensity=0;return}
    const eye=camera.position
    reach.origin.copy(eye)
    reach.direction.set(-.26,-.09,-.44).applyQuaternion(camera.quaternion)
    let d=reach.direction.length()
    reach.direction.normalize()
    // The walking grid pads each cell by .3 m, enough to cover both
    // ends of the torch's short reach from its midpoint.
    reach.at(d*.5,point)
    for(const o of s.space.near(point.x,point.z)??none){
      if(o.roofOnly)continue
      const w=o.halfX??o.r,h=o.halfZ??o.r
      wall.min.set(o.x-w,o.y,o.z-h)
      wall.max.set(o.x+w,o.y+o.h,o.z+h)
      if(reach.intersectBox(wall,point))d=min(d,max(0,eye.distanceTo(point)-.09))
    }
    reach.at(d,torch.position)
    const flame=.5*sin(12.7*t+.6*sin(3.7*t))+.31*sin(22*t)+.19*sin(39*t+.4)
    torch.intensity=13.65+2.15*flame
    torch.color.copy(orange).lerp(amber,.5+.35*flame+.15*sin(7.1*t))
  }
  // Bake the grate behind each stove's iron bars and the point just in
  // front of its latch. The nearest fire casts light into the room.
  const cabins=s.shelters.buildings.filter(b=>s.stoveOf(b)).map(b=>{
    const p=s.stoveOf(b),{nx,nz}=b.door
    const plate=new T.Matrix4().makeRotationY(Math.atan2(nx,nz))
    plate.setPosition(p.x+.397*nx,b.y+.53,p.z+.397*nz)
    return {id:b.id,plate,at:new T.Vector3(p.x+.59*nx,b.y+.57,p.z+.59*nz)}
  })
  // Share the instanced shader variant with the powered station lamps.
  const fire=new T.Color(),grate=new T.InstancedMesh(new T.PlaneGeometry(.405,.212),
    new T.MeshBasicMaterial({toneMapped:false}),cabins.length)
  grate.setColorAt(0,fire)
  grate.instanceMatrix.setUsage(T.DynamicDrawUsage)
  grate.instanceColor.setUsage(T.DynamicDrawUsage)
  grate.frustumCulled=false;grate.count=0
  const flood=new T.SpotLight(0xfff3de,0,27,.83,.38,1.67)
  hearth.name='Wood stove';grate.name='Firebox';grate.visible=false
  flood.name='Halogen floodlight'
  scene.add(...red,hearth,torch,grate,flood,flood.target)
  let shown=0
  function illuminate(light,flare){
    if(!flare){light.intensity=0;return}
    light.position.copy(flare.at)
    light.position.y+=.16
    light.intensity=42*flare.power*smooth(48**2,23**2,flare.distance)
  }
  function update(dt,t,camera){
    const eye=camera.position
    firelight(camera,t)
    let n=0,first=null,second=null
    for(let i=s.activeFlares.length-1;i>=0&&n<flares.length;i--){
      const f=s.activeFlares[i]
      if(f.left<=0||eye.distanceToSquared(f)>260**2)continue
      const row=flares[n++],{body,tip,glow,at}=row
      const turn=f.spin??0,spin=f.vx||f.vy||f.vz?turn:0
      body.visible=true;body.position.set(f.x,f.y-.02,f.z)
      body.rotation.set(0,turn*.37,spin,'YXZ')
      at.copy(tip.position).applyQuaternion(body.quaternion).add(body.position)
      const pulse=.93+.086*sin(t*37+f.x)+.057*sin(t*81+f.z)
      const power=row.power=pulse*smooth(0,.9,f.left)
      row.distance=eye.distanceToSquared(at)
      tip.scale.setScalar(.75+.25*power)
      glow.scale.setScalar(.78*power);glow.material.opacity=power
      if(!first||row.distance<first.distance){second=first;first=row}
      else if(!second||row.distance<second.distance)second=row
      // Emit on a time budget, independent of the monitor's refresh rate.
      if(row.distance<75**2&&dt>0){
        row.until-=min(.1,dt)
        while(row.until<=0){
          row.until+=.055
          const r=Math.random
          particles.emit(kinds.spark,at.x,at.y,at.z,r()*2-1,.8+r()*2,r()*2-1,.19+r()*.18,.022,spark,1.7,6.8,4*power)
          particles.emit(kinds.smoke,at.x,at.y+.03,at.z,.25+s.weather.wind*.8,.66+r()*.44,r()*.36,1.65,.47,smoke,.45,-.19,power)
        }
      }
    }
    for(let i=n;i<shown;i++)flares[i].body.visible=false
    shown=n
    illuminate(red[0],first);illuminate(red[1],second)

    let lit=0,range=18**2
    hearth.intensity=0
    if(s.stoves.size)for(let i=0;i<cabins.length;i++){
      const {id,plate,at}=cabins[i]
      if(!s.stoves.get(id)?.lit)continue
      const d=eye.distanceToSquared(at)
      if(d>52**2)continue
      const flicker=.91+.073*sin(t*12.7+id)+.05*sin(t*29.3)+.034*sin(t*3.1)
      grate.setMatrixAt(lit,plate)
      grate.setColorAt(lit++,fire.setRGB(2.7*flicker,.39*flicker,.031))
      if(d<range){
        range=d
        hearth.position.copy(at)
        hearth.intensity=7.2*flicker*smooth(18**2,10**2,d)
      }
    }
    grate.count=lit;grate.visible=lit>0
    if(lit)grate.instanceMatrix.needsUpdate=grate.instanceColor.needsUpdate=true

    const lamps=s.build?.activeEmitters?.().floodlights??none
    let closest=null
    range=44**2
    for(let i=0;i<lamps.length;i++){
      const p=lamps[i],d=eye.distanceToSquared(p)
      if(d<range){range=d;closest=p}
    }
    if(closest){
      const {x,y,z,nx,nz,tier}=closest
      flood.position.set(x+.21*nx,y+1.944+.224*tier,z+.21*nz)
      flood.target.position.set(x+6*nx,y,z+6*nz)
      flood.intensity=158*smooth(44**2,28**2,range)
    }else flood.intensity=0
  }
  function reset(){
    for(const f of flares){f.body.visible=false;f.until=0}
    shown=grate.count=0;grate.visible=false
    red[0].intensity=red[1].intensity=hearth.intensity=torch.intensity=flood.intensity=0
  }
  return {update,reset,flares,grate,nearestFlare:red[0]}
}

// The inventory model is a tied bundle. A loosed arrow is a single shaft,
// with its origin at the steel point and the fletching trailing along -X.
function arrowFlight(scene,mat){
  const k=masonry()
  k.pipe([-.648,0,0],[-.04,0,0],.005,0xc08a51,7,.005,finishId.pine)
  k.pipe([-.064,0,0],[0,0,0],.013,0xa5aaa5,5,.0005)
  k.pipe([-.65,0,0],[-.617,0,0],.006,0xc34127)
  for(const sign of [-1,1])k.box(-.586,-.001,.009*sign,.083,.002,.017,sign>0?0xc34127:0xe6d8b7,finishId.cloth)
  const slots=Array.from({length:16},()=>({shot:null,drop:null,pinned:false}))
  const geometry=k.finish(new T.Group(),mat,'Arrow shaft',false).geometry
  const mesh=new T.InstancedMesh(geometry,mat,slots.length)
  mesh.name='Arrows';mesh.visible=false;mesh.count=0;mesh.frustumCulled=false;mesh.receiveShadow=true
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  const axis=new T.Vector3(1,0,0),v=new T.Vector3(),q=new T.Quaternion(),pose=new T.Matrix4()
  let last=null,impact=null,next=0
  function update(s){
    const {arrows,time,supplies:{dropped}}=s
    if(!arrows.length&&!mesh.count)return
    if(arrows.length&&arrows.at(-1)!==last){
      for(let i=arrows.lastIndexOf(last)+1;i<arrows.length;i++){
        const slot=slots[next],shot=last=arrows[i]
        next=(next+1)%slots.length
        slot.shot=shot;slot.pinned=impact===shot;slot.drop=null
        // Use the real pickup as the lifetime of an embedded shaft.
        for(let j=dropped.length-1;j>=0;j--){
          const d=dropped[j]
          if(d.born===shot.at&&d.item?.id==='arrow'){slot.drop=d;break}
        }
      }
    }
    let n=0
    for(let i=0;i<slots.length;i++){
      const slot=slots[i],a=slot.shot
      if(!a)continue
      const drop=slot.drop,age=time-a.at
      v.subVectors(a.to,a)
      const flight=max(.04,v.length()/58),u=clamp(age/flight)
      if(drop&&(!dropped.includes(drop)||drop.item?.id!=='arrow')||
        !(slot.pinned&&drop)&&u===1&&!arrows.includes(a)){
        slot.shot=slot.drop=null;continue
      }
      if(drop?.mesh)drop.mesh.visible=false
      // Compensate gravity to hit the surveyed point. Pitch follows the
      // tangent so the tail rises as the point begins to fall.
      const arc=4.905*flight*flight
      const x=a.x+v.x*u,y=a.y+v.y*u+(arc*u-.09)*(1-u),z=a.z+v.z*u
      v.y+=arc*(1-2*u)+.09
      q.setFromUnitVectors(axis,v.normalize())
      pose.makeRotationFromQuaternion(q).setPosition(x,y,z)
      mesh.setMatrixAt(n++,pose)
    }
    mesh.count=n;mesh.visible=n>0
    if(n)mesh.instanceMatrix.needsUpdate=true
  }
  function reset(){
    last=impact=null;next=mesh.count=0;mesh.visible=false
    for(const slot of slots)slot.shot=slot.drop=null
  }
  return {update,reset,embed(shot){impact=shot}}
}

function snareField(scene,supplies){
  const pool=Array.from({length:12},()=>{
    const mesh=supplies.model({id:'snare'})
    mesh.name='Set snare';mesh.visible=false
    scene.add(mesh)
    return mesh
  })
  let shown=0
  function update(s,eye){
    const list=s.snares
    if(!list?.length&&!shown)return
    let n=0
    for(let i=0;i<(list?.length??0)&&n<pool.length;i++){
      const sn=list[i],dx=sn.x-eye.x,dz=sn.z-eye.z
      if(dx*dx+dz*dz>64*64)continue
      const m=pool[n++]
      m.visible=true
      m.position.set(sn.x,sn.y,sn.z)
      m.rotation.set(0,(sn.id||i)*1.37,sn.caught?.28:0)
    }
    for(let i=n;i<shown;i++)pool[i].visible=false
    shown=n
  }
  function reset(){
    for(let i=0;i<shown;i++)pool[i].visible=false
    shown=0
  }
  return {update,reset}
}
