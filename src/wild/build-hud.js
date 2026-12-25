import {kbd,cap} from './bindings.js'
import {tiers,catalog} from './build-grid.js'
import {bill,materialName,planOrder} from './build-plans.js'
import {missing} from './building.js'
import {landing} from './build-physics.js'

const dot=' &nbsp; · &nbsp; '
export function builderHint(s){
  const b=s.build
  if(b.book?.open||s.mapProgress>0)return ''
  if(s.ladder){
    const p=b.pieces.get(s.ladder.id),top=p&&landing(p,b.slots)
    return kbd('forward','back')+'Climb'+dot+kbd('use')+(top?.hatch&&!top.deck.open?'Open hatch':'Release')+dot+kbd('jump')+'Jump off'
  }
  const p=b.focus()
  if(p&&!p.built&&!b.active){
    const due=missing(p),need=Object.entries(due).filter(([,n])=>n>0)
      .map(([id,n])=>n+' '+materialName(id,n))
    const rest=need.length?(need.length>2?'<br>':dot)+'Still needed  '+need.join(' · '):''
    if(s.logs>0&&due.wood>0)return kbd('use')+'Place pine log (+'+Math.min(due.wood,2)+' wood)'+rest
    return kbd('use')+'Hold to build '+p.name+rest
  }
  if(b.active)return kbd('fire')+'Place plan'+dot+kbd('reload')+'Rotate'+dot+kbd('lower','raise')+'Height'+dot+kbd('build')+'Plans'+dot+kbd('aim')+'Cancel'
  if(!p||s.aim>.35)return ''
  if(p.kind==='door'){
    if(p.door.broken)return kbd('build')+'Build mode'+dot+kbd('repair')+'Repair latch'
    return kbd('use')+(p.open?'Close door':p.door.boards?'Remove plank':'Open door')+(p.open?'':dot+kbd('board')+'Reinforce '+p.door.boards+'/3')
  }
  if(p.kind==='ladder')return kbd('use')+'Climb ladder'
  if(b.below(p))return kbd('sprint','use')+'Descend ladder'+dot+kbd('use')+'Close hatch'
  if(p.stash)return kbd('use')+'Open '+p.name+(p===s.base?'':dot+kbd('base')+'Claim base')
  if(p.kind==='barrel')return (p.water>=.25?kbd('use')+'Drink'+dot:'')+'Rain collector · '+Math.floor(p.water*100)+'%'
  if(['gate','window','hatch'].includes(p.kind))return kbd('use')+(p.open?'Close ':'Open ')+(p.kind==='window'?'shutters':p.kind)
  if(p.hp<p.maxHp)return kbd('build')+'Build mode'+dot+kbd('repair')+'Repair '+p.name
  if(p.kind==='wall'&&p.tier===1&&s.axe&&!s.logs&&!s.blocking)return kbd('fire')+'Carve window ('+(p.notches||0)+'/3)'
  return ''
}

// Render only when the choice, inventory or validity changes. The center of
// the view stays clear for the chalk outline and the sighting point.
export function builderPanel(root){
  const panel=document.createElement('section')
  panel.id='construction';panel.hidden=true;root.append(panel)
  let last=''
  return function update(s,visible){
    const b=s.build,g=b.ghost
    const p=visible&&b.size&&!s.ladder&&!s.mapProgress?b.focus():null
    const pending=p&&!p.built&&!b.active
    const on=!!(visible&&(pending||b.active&&g))
    if(panel.hidden===on)panel.hidden=!on
    if(!on)return
    if(pending){
      const items=bill(s,p.kind,p.tier)
      const supplies=items.map(({id,have,need})=>{
        const paid=p.paid[id]||0,logs=id==='wood'?s.logs||0:0
        const stock=logs?logs+(logs===1?' log':' logs')+(have?' + '+have+' '+materialName(id,have):''):have+' on hand'
        return '<div class="delivery"><span>'+materialName(id,need)+' &nbsp; <b>'+paid+' / '+need+'</b></span>'+
          '<span class="'+(have+2*logs+paid<need?'invalid':'')+'">'+(paid===need?'Done':stock)+'</span></div>'+
          (items.length>2?'':'<div class="tally">'+'<i></i>'.repeat(paid)+'<i class="empty"></i>'.repeat(need-paid)+'</div>')
      }).join('')
      const text='<small>Pending plan</small><strong>'+p.name+'</strong><div>'+tiers[p.tier]+'</div>'+
        '<div class="grade">'+supplies+'</div>'
      if(last!==text)panel.innerHTML=last=text
      return
    }
    const index=planOrder.indexOf(b.kind),n=planOrder.length
    const side=i=>catalog[planOrder[(index+i+n)%n]][0]
    const supplies=bill(s,g.kind,g.tier).map(({id,have,need})=>{
      return '<div class="delivery">'+materialName(id,need)+' <b'+(have<need?' class="invalid"':'')+'>'+have+' / '+need+'</b></div>'
    }).join('')
    const text='<small>Construction &nbsp; '+String(index+1).padStart(2,'0')+' / '+n+'</small>'+
      '<div class="neighbor">'+cap('previous')+' &nbsp; '+side(-1)+'</div><strong>'+g.name+'</strong>'+
      '<div class="neighbor">'+cap('next')+' &nbsp; '+side(1)+'</div>'+
      '<div class="grade">'+kbd('tier')+tiers[g.tier]+' &nbsp; / &nbsp; '+['S','E','N','W'][g.q]+'</div>'+
      '<div>'+supplies+'</div>'+
      (g.reason?'<div class="invalid">'+g.reason+'</div>':'<div>Support '+g.support+'% &nbsp; · &nbsp; '+g.y.toFixed(1)+' m</div>')+
      (p?'<div class="target">'+p.name+(p.built?' &nbsp; '+p.hp+' / '+p.maxHp+' HP':' &nbsp; Plan')+'<br>'+
        (p.built?(p.tier<3?kbd('upgrade')+'Upgrade &nbsp; ':'')+kbd('repair')+'Repair &nbsp; ':'')+kbd('demolish')+'Remove</div>':'')
    if(last!==text)panel.innerHTML=last=text
  }
}
