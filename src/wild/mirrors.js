import * as T from 'three'

// The two circular wing mirrors and the centre glass cover different
// angular windows on one rear-facing image. Store actual view rays so the
// outer windows can be rectified without stretching objects at the edges.
const aspect=16/7,half=.55
function glass(texture){
  const pos=[],rays=[],edges=[],indices=[]
  for(const side of [-1,0,1]){
    const a=side*.449,s=Math.sin(a),c=Math.cos(a),first=pos.length/3
    function vertex(x,y){
      const dx=x*(side?.317:.47)
      if(side)pos.push(.9*side+x*.0765,1.5+y*.0765,-.4106)
      else pos.push(x*.1177,1.765+y*.0302,-.2161)
      rays.push(-s-dx*c,side?y*.317-.056:y*.123+.018,-c+dx*s)
      edges.push(x,y,Math.abs(side))
    }
    vertex(0,0)
    const n=side?28:4
    for(let i=0;i<n;i++){
      const t=Math.PI*2*i/n
      if(side)vertex(Math.cos(t),Math.sin(t))
      else vertex(i===0||i===3?-1:1,i<2?-1:1)
      indices.push(first,first+1+i,first+1+(i+1)%n)
    }
  }
  const g=new T.BufferGeometry()
  for(const [name,data] of Object.entries({position:pos,viewRay:rays,edge:edges})){
    g.setAttribute(name,new T.Float32BufferAttribute(data,3))
  }
  g.setIndex(indices)
  const m=new T.ShaderMaterial({
    uniforms:{rear:{value:texture},rotate:{value:new T.Matrix3()},extent:{value:new T.Vector2(half*aspect,half)},
      driverEye:{value:new T.Vector3()}},
    vertexShader:`
      attribute vec3 viewRay,edge;
      uniform mat3 rotate;
      uniform vec3 driverEye;
      varying vec3 direction,rim;
      void main(){
        direction=rotate*viewRay;
        rim=edge;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        if(distance(cameraPosition,driverEye)>.36)gl_Position=vec4(3.,3.,3.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D rear;
      uniform vec2 extent;
      varying vec3 direction,rim;
      void main(){
        vec2 uv=.5-.5*direction.xy/(direction.z*extent);
        vec3 view=texture2D(rear,uv).rgb;
        float radius=mix(max(abs(rim.x),abs(rim.y)),length(rim.xy),rim.z);
        float bezel=smoothstep(.87,1.,radius);
        gl_FragColor=vec4((view*vec3(.82,.89,.91)+vec3(.011,.015,.018))*(1.-.31*bezel),1.);
      }`
  })
  const mesh=new T.Mesh(g,m)
  mesh.name='Silvered rear and wing mirrors'
  return mesh
}

function sharedView(scene){
  const target=new T.WebGLRenderTarget(640,280,{
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false,stencilBuffer:false
  })
  const capture=new T.PerspectiveCamera(2*Math.atan(half)*180/Math.PI,aspect,.12,260)
  const facing=new T.Quaternion().setFromEuler(new T.Euler(-.073,Math.PI,0,'YXZ'))
  const screen=glass(target.texture),uniforms=screen.material.uniforms
  const current=new T.Quaternion(),delta=new T.Quaternion(),rotation=new T.Matrix4()
  const last=new T.Quaternion(),clip=new T.Frustum(),bounds=new T.Sphere()
  const savedVis=[]
  let previous=-1e6,lastUnit=0
  function render(root,renderer,cam,time,quality,defer=false){
    const changed=screen.parent!==root
    if(changed){root.add(screen);screen.updateMatrixWorld(true)}
    uniforms.driverEye.value.copy(cam.position)
    root.updateWorldMatrix(true,false)
    clip.setFromProjectionMatrix(rotation.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
    // Do not pay for a second scene render while looking at the dashboard
    // or turning far enough to look over the driver's shoulder.
    let seen=false
    for(const side of [-1,0,1]){
      bounds.center.set(.9*side,side?1.5:1.765,side?-.411:-.216).applyMatrix4(root.matrixWorld)
      bounds.radius=side?.077:.124
      if(clip.intersectsSphere(bounds)){seen=true;break}
    }
    if(!seen){screen.visible=false;return}
    const stale=!screen.visible||changed||time<previous
    screen.visible=true
    current.setFromRotationMatrix(root.matrixWorld).multiply(facing)
    const hz=quality==='fast'?12:quality==='ultra'?16:14
    if(stale||(!defer&&(time-previous>=1/hz||current.angleTo(last)>.115))){
      const unit=quality==='fast'?28:quality==='ultra'?56:40
      if(unit!==lastUnit){lastUnit=unit;target.setSize(unit*16,unit*7)}
      capture.position.set(0,1.56,.44).applyMatrix4(root.matrixWorld)
      capture.quaternion.copy(current)
      capture.updateMatrixWorld()
      capture.matrixWorldInverse.copy(capture.matrixWorld).invert()
      const visible=root.visible,prior=renderer.getRenderTarget(),shadow=renderer.shadowMap.needsUpdate
      savedVis.length=0
      // `riders` are the figures sitting in this vehicle. They would float in
      // the glass, right in front of the capture, once the body is hidden.
      for(const hide of [scene.userData.mirrorHide,root.userData.riders])if(hide)for(let i=0;i<hide.length;i++){
        const o=hide[i]
        if(o.visible){savedVis.push(o);o.visible=false}
      }
      const restoreWater=scene.userData.waterForMirror?.(capture,renderer,time)
      // Hide the driver, the entire vehicle and the glass sampling this
      // texture. Never trigger a shadow update for a partial scene.
      root.visible=false
      renderer.shadowMap.needsUpdate=false
      try{
        renderer.setRenderTarget(target)
        renderer.clear()
        renderer.render(scene,capture)
      }finally{
        restoreWater?.()
        for(let i=0;i<savedVis.length;i++)savedVis[i].visible=true
        savedVis.length=0
        root.visible=visible
        renderer.shadowMap.needsUpdate=shadow
        renderer.setRenderTarget(prior)
      }
      previous=time
      last.copy(current)
    }
    // Correct for rotation every display frame using only the most recent
    // capture. There is no history blend that could leave double images.
    delta.copy(last).invert().multiply(current)
    uniforms.rotate.value.setFromMatrix4(rotation.makeRotationFromQuaternion(delta))
  }
  render.attach=root=>{if(screen.parent!==root){root.add(screen);screen.updateMatrixWorld(true)}screen.visible=true}
  render.detach=()=>{screen.visible=false;screen.removeFromParent();previous=-1e6}
  return render
}

const views=new WeakMap()
export function jeepMirrors(scene,root){
  if(!views.has(scene))views.set(scene,sharedView(scene))
  const render=views.get(scene)
  const fn=(renderer,cam,t,quality,defer)=>render(root,renderer,cam,t,quality,defer)
  fn.attach=()=>render.attach(root)
  fn.detach=render.detach
  return fn
}
