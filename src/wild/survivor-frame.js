import * as T from 'three'

// The skeleton both survivors are sewn around, in metres facing +Z with the
// left hand at +X. Arms are bound half raised, so the cloth under them is
// neither stretched nor creased in the poses that matter.
export const bones={},parent=[],names=[]
const add=(name,up)=>{bones[name]=names.length;names.push(name);parent.push(up===undefined?-1:bones[up])}
add('hips');add('spine','hips');add('chest','spine');add('neck','chest');add('head','neck')
for(const s of ['L','R']){add('lid'+s,'head');add('eye'+s,'head')}
export const digits=['thumb','index','middle','ring','little']
for(const s of ['L','R']){
  add('clav'+s,'chest');add('arm'+s,'clav'+s);add('roll'+s,'arm'+s);add('fore'+s,'roll'+s);add('twist'+s,'fore'+s);add('hand'+s,'fore'+s)
  for(const d of digits)for(let i=0;i<3;i++)add(d+i+s,i?d+(i-1)+s:'hand'+s)
}
for(const s of ['L','R']){add('thigh'+s,'hips');add('shin'+s,'thigh'+s);add('foot'+s,'shin'+s);add('toe'+s,'foot'+s)}
// Corrective bones rotate halfway through the hinge. Cloth on the outside
// of a bent joint can follow its curve instead of shrinking into the joint.
for(const s of ['L','R']){add('elbow'+s,'roll'+s);add('kneecap'+s,'thigh'+s)}
export const count=names.length

// Glove frame in centimetres: fingers +X, back of the hand +Y, thumb +Z.
// Roots and lengths of the three bones of every finger.
export const fingers={
  thumb:{at:[2.3,-.75,2.5],dir:[.72,-.17,.67],out:[-.44,.66,.61],long:[3.9,3.0,2.5],thick:[1.42,1.2,1.08]},
  index:{at:[8.7,.2,2.75],dir:[1,-.03,.06],long:[4.5,2.65,2.25],thick:[1.16,1.06,.95]},
  middle:{at:[9.05,.35,.75],dir:[1,-.05,.0],long:[4.95,3,2.35],thick:[1.18,1.08,.96]},
  ring:{at:[8.6,.22,-1.2],dir:[1,-.08,-.055],long:[4.6,2.8,2.3],thick:[1.12,1.02,.92]},
  little:{at:[7.8,-.05,-3],dir:[1,-.12,-.13],long:[3.6,2.1,2.05],thick:[1.02,.93,.84]}
}
const V=T.Vector3
export const plans={
  male:{eye:[0,1.7,.014],scale:1,hand:.0101,tall:1.815,
    hips:[0,.965,0],spine:[0,1.075,-.004],chest:[0,1.235,-.014],neck:[0,1.512,-.036],head:[0,1.644,.004],
    clav:[.022,1.47,.012],arm:[.188,1.447,-.014],upper:.292,lower:.262,
    thigh:[.094,.93,0],shin:[.1,.508,.008],foot:[.106,.09,-.014],toe:[.118,.032,.108]},
  female:{eye:[0,1.605,.016],scale:.925,hand:.0089,tall:1.712,
    hips:[0,.915,0],spine:[0,1.02,-.002],chest:[0,1.165,-.014],neck:[0,1.424,-.032],head:[0,1.553,.008],
    clav:[.02,1.39,.008],arm:[.159,1.368,-.014],upper:.268,lower:.236,
    thigh:[.091,.882,-.002],shin:[.089,.482,.008],foot:[.093,.086,-.012],toe:[.104,.031,.1]}
}
// How the left hand hangs in the bound pose. The right one is its mirror.
export const armLine=new V(.655,-.752,.07).normalize()
export const foreLine=new V(.63,-.765,.135).normalize()
export function handBasis(){
  const x=foreLine.clone(),z=new V(0,.1,1),y=new V().crossVectors(z,x).normalize()
  return [x,y,z.crossVectors(x,y)]
}
export function skeleton(look){
  const p=plans[look],at=[]
  const put=(name,v)=>{at[bones[name]]=v instanceof V?v:new V(...v)}
  for(const n of ['hips','spine','chest','neck','head'])put(n,p[n])
  const [hx,hy,hz]=handBasis()
  for(const s of ['L','R']){
    const k=s==='L'?1:-1,side=v=>{const q=v instanceof V?v.clone():new V(...v);q.x*=k;return q}
    const e=eyeOf(look)
    put('lid'+s,side(e));put('eye'+s,side(e))
    put('clav'+s,side(p.clav));put('arm'+s,side(p.arm))
    const elbow=new V(...p.arm).addScaledVector(armLine,p.upper),wrist=elbow.clone().addScaledVector(foreLine,p.lower)
    put('roll'+s,side(new V(...p.arm).addScaledVector(armLine,p.upper*.5)))
    put('fore'+s,side(elbow));put('twist'+s,side(elbow.clone().addScaledVector(foreLine,p.lower*.55)));put('hand'+s,side(wrist))
    for(const d of digits){
      const f=fingers[d],dir=new V(...f.dir).normalize(),q=new V(...f.at)
      for(let i=0;i<3;i++){
        put(d+i+s,side(wrist.clone().addScaledVector(hx,q.x*p.hand).addScaledVector(hy,q.y*p.hand).addScaledVector(hz,q.z*p.hand)))
        q.addScaledVector(dir,f.long[i])
      }
    }
    for(const n of ['thigh','shin','foot','toe'])put(n+s,side(p[n]))
    put('elbow'+s,side(elbow));put('kneecap'+s,side(p.shin))
  }
  return at
}
// Centre of the left eyeball in the body and its size.
export const eyeball={male:[.0316,-.00055,.0688,.014],female:[.0308,-.00025,.0624,.01345]}
export function eyeOf(look){
  const [x,y,z]=eyeball[look],e=plans[look].eye
  return [x+e[0],y+e[1],z+e[2]]
}

// Two fixed bone lengths and a direction for the knee or elbow to bend.
// Scratch vectors belong to the rig and are reused for every limb.
export function createLimbSolver(){
  const V=T.Vector3,{abs,sqrt,max,min}=Math
  const axis=new V(),pole=new V(),joint=new V(),end=new V(),u1=new V(),u2=new V(),hinge=new V()
  const out=new V(),back=new V()
  function limb2(S,target,A,B,poleDir,arm=null){
    axis.subVectors(target,S)
    const L=min(max(axis.length(),abs(A-B)+.02),(A+B)*.9985)
    if(axis.lengthSq()<1e-10)axis.set(0,-1,0)
    axis.normalize()
    pole.copy(poleDir).addScaledVector(axis,-poleDir.dot(axis))
    if(pole.lengthSq()<1e-6){
      if(abs(axis.z)<.95)pole.set(0,0,1).addScaledVector(axis,-axis.z)
      else pole.set(0,1,0).addScaledVector(axis,-axis.y)
    }
    pole.normalize()
    const a=(A*A+L*L-B*B)/(2*L),h=sqrt(max(0,A*A-a*a))
    if(arm&&arm.weight>0){
      // The elbow can swivel on a circle normal to the shoulder-to-wrist
      // line. Choose the point with the wanted clearance from the rib cage,
      // always on the down/back arc, even when the wrist crosses the body.
      const along=arm.right.dot(axis)
      out.copy(arm.right).addScaledVector(axis,-along)
      const width=out.length()
      if(width>.02){
        out.divideScalar(width)
        back.crossVectors(out,axis)
        const x=(arm.offset-a*along)/(h*width)
        const sideways=max(-.94,min(.94,x))
        back.multiplyScalar(sqrt(1-sideways*sideways)).addScaledVector(out,sideways)
        pole.lerp(back,arm.weight*min(1,width*4)).normalize()
      }
    }
    joint.copy(S).addScaledVector(axis,a).addScaledVector(pole,h);end.copy(S).addScaledVector(axis,L)
    u1.subVectors(joint,S).normalize();u2.subVectors(end,joint).normalize();hinge.crossVectors(pole,axis).normalize()
  }
  return {limb2,joint,end,u1,u2,hinge}
}
