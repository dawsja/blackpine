// Observe the same 8 m collision cells and 16 m plant tiles used by the
// moving vehicle. The audio tick runs independently of physics, so include
// the hull's travel since the last observation in the contact window.
const {abs,sin,cos,max,min,hypot,sign}=Math
const clamp=n=>max(0,min(1,n))
const groundId='grass'
const CROWN_BASE=[4.6,8.4,2.7,11.1,6]

export function createBrushProbe(){
  const visited=new Set(),cells=new Set()
  const bed={left:0,right:0}
  let car=null,prevX=0,prevZ=0,prevImpact=0,impactAt=0
  let seen=new Set(),touching=new Set()
  return function probe(state,now,hit){
    const next=state.vehicle
    bed.left=bed.right=0
    if(next!==car){
      car=next
      seen.clear();touching.clear()
      prevImpact=impactAt=0
      if(car){prevX=car.x;prevZ=car.z}
    }
    if(!car)return bed
    const {x,z,y,yaw,speed}=car
    const velocity=abs(speed)
    const travel=hypot(x-prevX,z-prevZ)
    const force=car.impact||0
    const collision=force>1.35&&force>prevImpact+.54&&now>=impactAt
    prevImpact=force;prevX=x;prevZ=z
    if(!collision&&(velocity<.22||travel<.0001))return bed
    const c=cos(yaw),s=sin(yaw),dir=sign(speed)||1
    const retreat=min(2,travel)
    const pace=clamp(velocity/15)
    const volume=clamp(velocity*.38)*(.22+.78*Math.sqrt(pace))
    // Only the new leading edge produces a strike. Keep both halves of
    // the car in the overlap set until the rear bumper clears the plant.
    const halfWidth=car.kind==='pickup'?.975:.881
    const halfLength=car.kind==='jeep'?1.91:2.08
    const old=seen;seen=touching;touching=old;touching.clear()
    let closest=Infinity,trunk=null,branch=null,twig=null,shrub=null
    let branchPower=0,twigPower=0,shrubPower=0
    cells.clear();visited.clear()
    for(let i=-8;i<=8;i+=8)for(let j=-8;j<=8;j+=8){
      const list=state.space?.near(x+i,z+j)
      if(!list||cells.has(list))continue
      cells.add(list)
      for(const tree of list){
        if(!tree.width||!tree.r||tree.birch===undefined||visited.has(tree))continue
        visited.add(tree)
        const dx=tree.x-x,dz=tree.z-z
        const u=abs(dx*c-dz*s),v=(dx*s+dz*c-.093)*dir
        const edge=hypot(max(0,u-halfWidth),max(0,abs(v)-halfLength))
        if(edge-tree.r<closest){closest=edge-tree.r;trunk=tree}
        if(!volume||edge>5.9)continue
        // Short trees, low-crowned spruce and uphill roads bring live
        // foliage down to the glass. Taller trees have bare lower limbs.
        const crownBase=CROWN_BASE[tree.type]*tree.h*.05
        const low=clamp((y+2.4-tree.y-crownBase+tree.width*1.36)/1.67)
        const span=tree.width*(1.01+1.94*low)
        const dist=hypot(max(0,u-halfWidth),max(0,-v-halfLength,v-halfLength-retreat))
        if(dist>=span)continue
        touching.add(tree)
        if(seen.has(tree)||v>1)continue
        const strength=volume*(.48+.52*clamp((span-dist+retreat)/.81))*(.71+.29*low)
        if(strength>branchPower){branch=tree;branchPower=strength}
      }
    }
    if(collision&&closest<.19){
      hit('trunk',trunk,clamp(force/12),pace)
      impactAt=now+.41
    }else if(branch)hit('branch',branch,branchPower,pace)
    if(!state.forest?.groundAt||!volume)return bed
    cells.clear()
    for(let i=-5;i<=5;i+=10)for(let j=-5;j<=5;j+=10){
      const tile=state.forest.groundAt(x+i,z+j)
      if(!tile||cells.has(tile))continue
      cells.add(tile)
      for(const p of tile){
        const dx=p.x-x,dz=p.z-z
        if(abs(dx)>5||abs(dz)>5)continue
        const u=dx*c-dz*s,v=(dx*s+dz*c)*dir
        const lateral=abs(u)
        if(p.id===groundId){
          if(lateral<1.06&&abs(v)<1.49&&p.h>.55)bed[u>0?'right':'left']+=p.h*.129
          continue
        }
        if(p.id==='sticks'){
          // Cross the front wheel line, not the bumper, for a dry snap.
          if(abs(lateral-.71)>.18+p.w*.49||v<-1.27-retreat||v>1.29)continue
          touching.add(p)
          const level=volume*(.52+.32*p.w)
          if(!seen.has(p)&&v<0&&level>twigPower){twig=p;twigPower=level}
          continue
        }
        const radius=(p.id==='shrub'?.87:.59)*p.w
        if(lateral>halfWidth+radius||v<-halfLength-radius||v>halfLength+radius)continue
        touching.add(p)
        if(v>.6||seen.has(p)||p.h<.54)continue
        const level=volume*clamp(p.h*.73)*clamp(halfWidth+radius-lateral+.1)
        if(level>shrubPower){shrub=p;shrubPower=level}
      }
    }
    if(twig)hit('twig',twig,twigPower,pace)
    if(shrub&&!branch)hit('shrub',shrub,shrubPower,pace)
    bed.left=clamp(bed.left)*volume
    bed.right=clamp(bed.right)*volume
    return bed
  }
}
