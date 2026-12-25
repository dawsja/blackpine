import * as T from 'three'

// A half resolution planar view of the shore. The old capture ran six times a
// second and stopped entirely while the player stood still. This one follows
// every step, and a tighter field of view pays for the extra captures.
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}

export function waterReflection(scene,water,boxes){
  const target=new T.WebGLRenderTarget(960,540,{stencilBuffer:false,type:T.HalfFloatType,
    minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true})
  const mirror=new T.PerspectiveCamera(80,16/9,.14,3200)
  const plane=new T.Plane(),size=new T.Vector2()
  const point=new T.Vector3(),prior=new T.Vector3(1e6,0,0),dir=new T.Vector3(),oldDir=new T.Vector3()
  const clip=new T.Vector4(),q=new T.Vector4(),matrix=new T.Matrix4()
  const savedVis=[]
  let previous=-1e5
  const uniforms=water.material.uniforms
  uniforms.reflected={value:target.texture}
  uniforms.mirrorMatrix={value:matrix}
  uniforms.strength={value:0}
  function off(){uniforms.strength.value=0;previous=-1e5;return false}
  return (renderer,camera,t,quality,shadowDue=false)=>{
    const p=camera.position
    if(quality==='fast'||p.y>90||p.y<.12)return off()
    let nearSq=1e18
    for(let i=0;i<boxes.length&&nearSq>0;i++){
      const b=boxes[i],lo=b.min,hi=b.max
      const dx=p.x<lo.x?lo.x-p.x:p.x>hi.x?p.x-hi.x:0
      const dy=p.y<lo.y?lo.y-p.y:p.y>hi.y?p.y-hi.y:0
      const dz=p.z<lo.z?lo.z-p.z:p.z>hi.z?p.z-hi.z:0
      const d2=dx*dx+dy*dy+dz*dz
      if(d2<nearSq)nearSq=d2
    }
    const near=Math.sqrt(nearSq)
    // Fade with distance so the shoreline never pops as the player walks up.
    const strength=(1-smooth(85,125,near))*(1-smooth(64,90,p.y))
    if(strength<=0)return off()
    camera.getWorldDirection(dir)
    if(dir.y<-.985||p.y>.5&&dir.y>Math.sin(camera.fov*Math.PI/360*1.2))return off()
    uniforms.strength.value=strength
    const age=t-previous,moved=p.distanceToSquared(prior),turned=1-dir.dot(oldDir)
    const still=moved<4e-5&&turned<2e-6
    // Stagger non-stale reflection captures off sun-shadow update frames to avoid double spikes.
    if(shadowDue&&age>=0&&age<.25)return false
    // The water shader follows rays, so a capture a few frames old is exact
    // for a turning head and very close for a walking one.
    const wait=quality==='ultra'?(still?1/16:moved<.012&&turned<.0016?1/30:1/48):still?1/12:moved<.012&&turned<.0016?1/24:1/36
    if(age>=0&&age<wait)return false
    previous=t;prior.copy(p);oldDir.copy(dir)
    renderer.getDrawingBufferSize(size)
    const scale=quality==='ultra'?.66:.5,w=Math.min(1440,Math.round(size.x*scale)),h=Math.round(w*size.y/size.x)
    if(target.width!==w||target.height!==h)target.setSize(w,h)
    mirror.fov=Math.min(104,camera.fov+(quality==='ultra'?12:16));mirror.aspect=camera.aspect
    mirror.position.set(p.x,-p.y,p.z)
    mirror.up.set(0,1,0)
    point.copy(dir);point.y*=-1
    mirror.lookAt(point.add(mirror.position))
    mirror.updateMatrixWorld()
    mirror.updateProjectionMatrix()
    matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
    // Oblique near plane clips geometry under the water in the mirrored view.
    plane.normal.set(0,1,0);plane.constant=.04
    plane.applyMatrix4(mirror.matrixWorldInverse)
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant)
    const proj=mirror.projectionMatrix,e=proj.elements
    q.set(Math.sign(clip.x)/e[0],Math.sign(clip.y)/e[5],-1,(1+e[10])/e[14])
    clip.multiplyScalar(2/clip.dot(q))
    e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+1;e[14]=clip.w
    mirror.projectionMatrixInverse.copy(proj).invert()
    const priorTarget=renderer.getRenderTarget(),update=renderer.shadowMap.needsUpdate
    const hide=scene.userData.reflectHide
    savedVis.length=0
    if(hide)for(let i=0;i<hide.length;i++){
      const o=hide[i]
      if(o.visible){savedVis.push(o);o.visible=false}
    }
    water.visible=false
    renderer.shadowMap.needsUpdate=false
    try{
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene,mirror)
    }finally{
      for(let i=0;i<savedVis.length;i++)savedVis[i].visible=true
      savedVis.length=0
      water.visible=true
      renderer.shadowMap.needsUpdate=update
      renderer.setRenderTarget(priorTarget)
    }
    return true
  }
}
