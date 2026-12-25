import * as T from 'three'

// The climate pass aims the shoulder lamp and headlights. Use that same
// spotlight at the brow so the two beams never add together.
const redLED=0xff3624,whiteLED=0xfff5e4
export function headlamp(s,camera,beam){
  const mode=s.survival?.headlampMode
  if(s.phase!=='ground')return
  // Turning off a red LED must not reveal the automatic white beam as
  // its brightness decays. An unequipped lamp still follows the sun.
  if(mode==='off'&&s.survival.wornHead==='headlamp'&&s.lamp===false){
    beam.intensity=0;s.lit=false
    return
  }
  if(mode!=='white'&&mode!=='red')return
  const red=mode==='red'
  beam.color.setHex(red?redLED:whiteLED)
  beam.intensity=14.4*(red?.45:1)
  beam.distance=34*(red?.4:1)
  beam.angle=.48;beam.penumbra=.78;beam.decay=1.07
  beam.position.copy(camera.position)
  beam.position.y+=.075
  camera.getWorldDirection(beam.target.position).multiplyScalar(17).add(beam.position)
  beam.target.position.y-=.91
  s.lit=true
}

// The panorama on the horizon was exposed for display. Recover a wider
// light range for reflections, including a broad bright sky and the much
// softer light coming back from the ground. Prefiltered by Three once.
function reflectionMap(environment){
  const image=environment.image,{width:w,height:h}=image
  const rgb=image.getContext('2d').getImageData(0,0,w,h).data
  const pixels=new Uint16Array(w*h*4),half=T.DataUtils.toHalfFloat
  const linear=Array.from({length:256},(_,i)=>new T.Color().setRGB(i/255,i/255,i/255,T.SRGBColorSpace).r)
  for(let y=0;y<h;y++){
    const elevation=(.5-y/h)*Math.PI
    const sky=T.MathUtils.smoothstep(elevation,-.08,.56)
    const ground=T.MathUtils.smoothstep(-elevation,0,.8)
    for(let x=0;x<w;x++){
      const i=(y*w+x)*4,o=((h-1-y)*w+x)*4
      const azimuth=x*Math.PI*2/w
      const light=1.03+sky*1.63
      const opening=Math.exp(-(((elevation-.51-.14*Math.cos(azimuth*3))/.18)**2))
      const spill=opening*(.38+.29*Math.sin(azimuth*4))+.031
      pixels[o]=half(linear[rgb[i]]*light*1.11+spill+.081*ground)
      pixels[o+1]=half(linear[rgb[i+1]]*light+spill*1.01+.073*ground)
      pixels[o+2]=half(linear[rgb[i+2]]*light*.9+spill*1.01+.055*ground)
      pixels[o+3]=half(1)
    }
  }
  const map=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.HalfFloatType)
  map.mapping=T.EquirectangularReflectionMapping
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// The hand camera has its own near plane and clears the world depth buffer.
// Its shadows handle glove contact. Projecting view-space fragments into
// the existing sun atlas also lets leaves, trunks and roofs shade the rig.
export function fieldLighting(scene,materials,world){
  const atlas={value:null},toShadow={value:new T.Matrix4()},enabled={value:0}
  const inverse=new T.Quaternion(),direction=new T.Vector3()
  const direct='getDirectionalLightInfo( directionalLight, directLight );'
  const lights=T.ShaderChunk.lights_fragment_begin.replace(direct,direct+`
      #if UNROLLED_LOOP_INDEX == 0
        directLight.color *= fieldSun;
      #endif
  `)
  if(world)for(const mat of Object.values(materials)){
    if(!mat.isMeshStandardMaterial)continue
    mat.customProgramCacheKey=()=> 'blackpine-forest-light-v1'
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{fieldAtlas:atlas,toFieldShadow:toShadow,underCanopy:enabled})
      shader.fragmentShader=`
        uniform highp sampler2DShadow fieldAtlas;
        uniform mat4 toFieldShadow;
        uniform float underCanopy;
      `+shader.fragmentShader
        .replace('#include <lights_fragment_begin>',`
          float fieldSun = 1.0;
          if (underCanopy > 0.5) {
            vec3 q = (toFieldShadow * vec4(-vViewPosition, 1.)).xyz;
            // Four bilinear comparison taps soften the edges of the leaf masks.
            vec2 s = vec2(.68, .31) / vec2(textureSize(fieldAtlas,0));
            vec2 r = vec2(-s.y, s.x);
            q.z -= .00018;
            fieldSun = .25 * (
              texture(fieldAtlas, vec3(q.xy+s,q.z)) + texture(fieldAtlas,vec3(q.xy-s,q.z)) +
              texture(fieldAtlas, vec3(q.xy+r,q.z)) + texture(fieldAtlas,vec3(q.xy-r,q.z))
            );
          }
          ${lights}
        `)
        .replace('#include <aomap_fragment>',`
          #include <aomap_fragment>
          reflectedLight.indirectDiffuse *= mix(vec3(.76,.81,.86),vec3(1.),fieldSun);
          reflectedLight.indirectSpecular *= .74+.26*fieldSun;
        `)
    }
  }
  const flightMap=scene.environment
  const outsideMap=world?reflectionMap(world.environment):flightMap
  let rimMode
  function update(state,sun,fill,rim){
    const {phase='ground',pitch=0,yaw=0}=state
    const onFoot=phase==='ground'
    const cabin=phase==='cabin'||(phase==='fall'&&!state.cutaway&&state.phaseTime<.21)
    if(world)inverse.copy(world.camera.quaternion).invert()
    else inverse.setFromEuler(tempAngles.set(pitch,yaw,0,'YXZ')).invert()
    direction.set(-.55,.48,-.68).normalize().applyQuaternion(inverse)
    sun.position.copy(sun.target.position).addScaledVector(direction,1.22)
    fill.position.set(0,1,0).applyQuaternion(inverse)
    if(onFoot||cabin){
      // The world panorama remains stationary as the player turns. Keep
      // broad cool light on the coated surfaces where the sun is occluded.
      scene.environment=outsideMap
      scene.environmentRotation.setFromQuaternion(inverse)
      scene.environmentIntensity=cabin?.79:.91
      sun.intensity=cabin?1.22:3.46
      fill.intensity=cabin?1.56:1.87
      rim.position.set(-.58,.42,.81)
      rim.intensity=cabin?.88:.79
    }else{
      const azimuth=.68-yaw
      sun.position.set(-Math.sin(azimuth),.57,-Math.cos(azimuth)).applyAxisAngle(xAxis,-pitch).add(sun.target.position)
      scene.environment=flightMap
      scene.environmentRotation.set(0,0,0)
      scene.environmentIntensity=1
      sun.intensity=3.42
      fill.position.set(0,1,0)
      fill.intensity=2.02
      rim.position.set(-.38,.27,.74)
      rim.intensity=1.08
    }
    if(world?.fill&&state.weather){
      const {day,cloud}=state.weather
      direction.subVectors(world.sun.position,world.sun.target.position).normalize().applyQuaternion(inverse)
      sun.position.copy(sun.target.position).addScaledVector(direction,1.22)
      sun.color.copy(world.sun.color);sun.intensity=world.sun.intensity*(cabin?.42:1)
      fill.color.copy(world.fill.color);fill.groundColor.copy(world.fill.groundColor)
      fill.intensity=world.fill.intensity*1.1
      rim.intensity*=.12+.88*day
      scene.environmentIntensity*=(.086+.914*day)*(1-.48*cloud)
    }
    // A little of the light catches the gloves and the back of the sights.
    const mode=onFoot&&state.survival?.headlampMode
    if(mode!==rimMode){
      rimMode=mode
      rim.color.setHex(mode==='red'?redLED:mode==='white'?whiteLED:0xe5eaff)
    }
    if(mode==='white'||mode==='red')rim.intensity+=mode==='red'?.18:.4
    enabled.value=+(onFoot&&!!world)
  }
  const tempAngles=new T.Euler(),xAxis=new T.Vector3(1,0,0)
  function bind(){
    if(!world||!world.sun?.shadow?.map)return
    const {shadow}=world.sun
    atlas.value=shadow.map.depthTexture
    toShadow.value.multiplyMatrices(shadow.matrix,world.camera.matrixWorld)
  }
  return {update,bind}
}
