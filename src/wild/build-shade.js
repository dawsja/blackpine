// Soft indirect occlusion at the soil, support posts and floor junctions.
// This pass uses the same 16 m ownership as the solid mesh. Only topology
// changes affect it, so HP, water, and moving leaves cost no geometry work.
import * as T from 'three'
import {key,edgeKey} from './build-grid.js'
const {abs,min,max,floor,exp}=Math
const bucket=(x,z)=>floor(x/16)+'/'+floor(z/16)
export function createBuildShade(scene,land){
  const chunks=new Map(),dirty=new Set(),decks=new Map()
  const material=new T.MeshBasicMaterial({transparent:true,depthWrite:false,vertexColors:true,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
  function topology(p,add){
    if(p.type==='FLOOR'||p.ground){
      const id=bucket(p.x,p.z)
      let list=decks.get(id)
      if(!list&&add)decks.set(id,list=new Set())
      if(add)list.add(p)
      else list?.delete(p)
      if(!list?.size)decks.delete(id)
    }
    for(const x of [-2,0,2])for(const z of [-2,0,2])dirty.add(bucket(p.x+x,p.z+z))
  }
  function dispose(id){
    const m=chunks.get(id)
    if(m){m.removeFromParent();m.geometry.dispose();chunks.delete(id)}
  }
  function update(slots){
    for(const id of dirty){
      dispose(id)
      const list=decks.get(id)
      if(!list)continue
      const pos=[],color=[],index=[]
      function patch(x,z,rx,rz,n,level,density){
        const first=pos.length/3
        for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
          const u=(i*2/n-1)*rx,v=(j*2/n-1)*rz
          pos.push(x+u,(level??land.height(x+u,z+v))+.012,z+v)
          color.push(0,0,0,Math.round(255*min(.82,max(0,density(u,v)))))
          if(i*j){
            const k=first+j*(n+1)+i
            index.push(k-n-2,k-1,k-n-1,k-1,k,k-n-1)
          }
        }
      }
      for(const p of list){
        if(p.ground){
          const strength=.51/(1+max(0,p.y-land.height(p.x,p.z)-.25)*.81)
          const u=p.halfX+.68,v=p.halfZ+.68
          patch(p.x,p.z,u,v,14,null,(a,b)=>strength*min(1,(u-abs(a))/1.23)*min(1,(v-abs(b))/1.23))
          if(p.kind==='foundation')for(const x of [-1.3,1.3])for(const z of [-1.3,1.3]){
            patch(p.x+x,p.z+z,.44,.44,6,null,(a,b)=>.68*max(0,1-(a*a+b*b)*5.3)**2)
          }
        }
        if(p.type!=='FLOOR'||p.kind==='hatch')continue
        const core=slots.get(key(p.gx,p.gy,p.gz,'CORE'))
        const edges=[0,1,2,3].map(q=>slots.get(edgeKey(p.gx,p.gy,p.gz,q)))
        if(!core?.built&&!edges.some(w=>w?.built))continue
        patch(p.x,p.z,1.5,1.5,16,p.y,(a,b)=>{
          let intensity=0
          for(let i=0;i<4;i++){
            const w=edges[i]
            if(!w?.built||w.kind==='door'&&abs(i%2?b:a)<.57)continue
            intensity+=.64*exp(-max(0,1.393-[b,a,-b,-a][i])*6.5)
          }
          if(core?.built){
            const dx=max(0,abs(a)-core.halfX*.87),dz=max(0,abs(b)-core.halfZ*.87)
            intensity+=.57*exp(-32*(dx*dx+dz*dz))
          }
          return intensity
        })
      }
      if(!index.length)continue
      const geo=new T.BufferGeometry()
      geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
      geo.setAttribute('color',new T.Uint8BufferAttribute(color,4,true))
      geo.setIndex(index);geo.computeBoundingSphere()
      const mesh=new T.Mesh(geo,material)
      mesh.name='Foundation contact shade'
      mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false
      mesh.renderOrder=-2;mesh.userData.shotSurface=false
      chunks.set(id,mesh);scene.add(mesh)
    }
    dirty.clear()
  }
  function reset(){for(const id of chunks.keys())dispose(id);dirty.clear();decks.clear()}
  return {topology,update,reset}
}
