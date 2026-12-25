// What is underfoot at a point. Terrain, raised paving and every timber deck
// answer through here, so boots, tyres, shadows and dust share one floor.
const {abs,hypot}=Math
// The tallest step a pursuer climbs without a ramp. The bandstand is .64 m.
export const stepUp=.7
const above=(o,x,z)=>o.deck&&abs(x-o.x)<=o.halfX&&abs(z-o.z)<=o.halfZ
export const deckTop=(o,x,z)=>o.roofAt?o.roofAt(x,z):o.y+o.h

// `from` is the level the body stands on now. A deck far overhead is a roof
// from there, not a floor. Leave it out to ask about the open ground.
export function floorAt(land,x,z,from,reach=stepUp){
  let h=land.height(x,z)+(land.roadOffset?.(x,z)??0)
  if(from===undefined)return h
  const decks=land.decks
  if(!decks)return h
  const near=decks.nearDecks?decks.nearDecks(x,z):decks.near(x,z)
  if(near)for(let k=0;k<near.length;k++){
    const o=near[k]
    if(!above(o,x,z))continue
    const top=deckTop(o,x,z)
    if(top>h&&top<=from+reach)h=top
  }
  return h
}
// The deck being stood on, or null on open ground.
export function deckUnder(land,x,z,from){
  const decks=land.decks
  if(!decks)return null
  const near=decks.nearDecks?decks.nearDecks(x,z):decks.near(x,z)
  // Shop floors and stages can sit only a few centimetres above a paved
  // lot. Use the surface closest to the soles regardless of insertion order.
  let closest=null,gap=.3
  if(near)for(let k=0;k<near.length;k++){
    const o=near[k]
    if(!above(o,x,z))continue
    const distance=abs(deckTop(o,x,z)-from)
    if(distance<gap){gap=distance;closest=o}
  }
  return closest
}
export const onDeck=(land,x,z,from)=>!!deckUnder(land,x,z,from)

// Level an upright body would stand on, or NaN where a deck leaves too little
// room to stand. `near` is the collision list for this cell.
export function levelIn(near,ground,x,z,from,headroom=1.72){
  let y=ground,covered=false
  for(let k=0;k<near.length;k++){
    const o=near[k]
    if(!above(o,x,z))continue
    covered=true
    if(from===undefined)continue
    const top=deckTop(o,x,z)
    if(top>y&&top<=from+stepUp)y=top
  }
  if(covered)for(let k=0;k<near.length;k++){
    const o=near[k]
    if(!above(o,x,z))continue
    const top=deckTop(o,x,z)
    if(top>y+.02&&top-.16<y+headroom)return NaN
  }
  return y
}
// Does a sight line from height a to height b cut through a floor here?
export function floorBetween(near,x,z,a,b){
  const lo=a<b?a:b,hi=a<b?b:a
  for(let k=0;k<near.length;k++){
    const o=near[k]
    if(!above(o,x,z))continue
    const top=deckTop(o,x,z)
    if(lo<=top&&hi>=top-.16)return true
  }
  return false
}

// Decks over a beach or the sea have only a few ways up. When pursuer and
// target are on different levels, pick the stairs that make the shortest trip
// and return the next point to walk to.
export function passage(space,a,x,z,level){
  const map=space.passages
  if(!map)return null
  if(map.built?.length&&abs(level-a.y)>1.15){
    // Pick the first flight that moves us toward the requested story.
    // Once on its slope keep the far lip as the goal until we step off.
    const up=level>a.y
    let best=Infinity,next=null
    for(const link of map.built){
      const p=link.piece
      if(abs(x-p.x)>19||abs(z-p.z)>19)continue
      const near=up?link.a:link.b,far=up?link.b:link.a
      const on=abs(a.x-p.x)<=1.5&&abs(a.z-p.z)<=1.5&&a.y>=p.y-.3&&a.y<=p.y+3
      if(!on&&abs(a.y-near.y)>.83)continue
      const dist=hypot(a.x-near.x,a.z-near.z)
      const cost=on?0:dist+hypot(far.x-x,far.z-z)
      if(cost>=best)continue
      best=cost
      next=on||dist<.65?far:near
    }
    if(next)return next
  }
  const from=map.zoneAt(a.x,a.z,a.y),to=map.zoneAt(x,z,level)
  if(!from||!to||from===to)return null
  let bestNear=null,bestFar=null,found=false,score=Infinity
  const toA=to.a||null,toB=to.b||null
  const links=map.links,linkCount=links.length
  function follow(zone,px,pz,length,firstNear,firstFar,hasFirst,used){
    if(length>=score)return
    if(toA){
      let matched=false
      if(toA.zone===zone){
        matched=true
        const total=length+hypot(toA.x-px,toA.z-pz)+hypot(x-toA.x,z-toA.z)
        if(total<score){score=total;found=true;bestNear=hasFirst?firstNear:toA;bestFar=hasFirst?firstFar:null}
      }
      if(toB.zone===zone){
        matched=true
        const total=length+hypot(toB.x-px,toB.z-pz)+hypot(x-toB.x,z-toB.z)
        if(total<score){score=total;found=true;bestNear=hasFirst?firstNear:toB;bestFar=hasFirst?firstFar:null}
      }
      if(matched)return
    }else if(zone===to){
      const total=length+hypot(x-px,z-pz)
      if(total<score){score=total;found=hasFirst;bestNear=firstNear;bestFar=firstFar}
      return
    }
    for(let i=0;i<linkCount;i++){
      if(used&(1<<i))continue
      const link=links[i]
      const flip=link.b.zone===zone
      if(!flip&&link.a.zone!==zone)continue
      const near=flip?link.b:link.a,far=flip?link.a:link.b
      follow(far.zone,far.x,far.z,length+hypot(near.x-px,near.z-pz)+hypot(far.x-near.x,far.z-near.z),
        hasFirst?firstNear:near,hasFirst?firstFar:far,true,used|(1<<i))
    }
  }
  if(from.a){
    // Already on the stairs. Carry on to whichever end is the better one.
    const own=1<<links.indexOf(from)
    const ea=from.a,eb=from.b
    follow(ea.zone,ea.x,ea.z,hypot(ea.x-a.x,ea.z-a.z),null,ea,true,own)
    follow(eb.zone,eb.x,eb.z,hypot(eb.x-a.x,eb.z-a.z),null,eb,true,own)
  }else follow(from,a.x,a.z,0,null,null,false,0)
  if(!found)return null
  if(bestNear&&hypot(bestNear.x-a.x,bestNear.z-a.z)>.8)return bestNear
  return bestFar
}
