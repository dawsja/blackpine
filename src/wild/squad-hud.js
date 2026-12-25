import {bleedTime,tendTime} from './simulation.js'
import {kbd} from './bindings.js'
import {colours} from './squad.js'

// Who is with you and how they are doing, plus the bar for helping somebody
// up. Text from other players only ever goes in as text.
const {hypot,ceil,max,min,round}=Math
const seats=['Driving','Front seat','Back seat','Back seat']
const put=(el,text)=>{if(el.textContent!==text)el.textContent=text}
const hide=(el,on)=>{if(el.hidden!==on)el.hidden=on}

export function squadHud(root){
  const list=root.querySelector('#squad'),aid=root.querySelector('#aid')
  const title=aid.querySelector('b'),note=aid.querySelector('span'),bar=aid.querySelector('i')
  const rows=[1,2,3].map(()=>{
    const row=document.createElement('div'),name=document.createElement('b'),state=document.createElement('span'),track=document.createElement('div'),fill=document.createElement('i')
    track.className='track';track.append(fill);row.append(name,state,track);row.hidden=true
    list.append(row)
    return {row,name,state,fill,mate:'',fillQ:-1,cls:''}
  })
  let aidUrgent=false,aidBarQ=-1
  function condition(s,v){
    if(v.away)return 'Reconnecting'
    if(!v.latest)return 'Joining'
    if(v.phase==='lost')return 'Lost'
    if(v.down)return 'Down   '+ceil(v.bleed)
    if(v.phase==='cabin')return 'Helicopter'
    if(v.phase==='fall'||v.phase==='chute')return 'In the air'
    if(v.phase==='drive'&&v.vehicle!==s.vehicle)return seats[v.seat]
    if(v.phase==='drive')return 'With you'
    return round(hypot(v.x-s.x,v.z-s.z))+' m'
  }
  // `show` is the player's choice. Help prompts only make way for the laptop.
  function refresh(s,show,covered=false){
    const {team}=s
    hide(list,!team||!show||covered)
    let head='',line='',part=0,urgent=false
    if(team){
      for(let i=0;i<rows.length;i++){
        const r=rows[i],v=team.views[i]
        hide(r.row,!v)
        if(!v)continue
        put(r.name,v.name);put(r.state,condition(s,v))
        const mate=colours[v.id]
        if(r.mate!==mate){r.row.style.setProperty('--mate',mate);r.mate=mate}
        const frac=v.down?v.bleed/bleedTime:v.phase==='lost'?0:v.health/100
        const q=round(frac*1000)
        if(r.fillQ!==q){r.fill.style.transform='scaleX('+(q/1000)+')';r.fillQ=q}
        const cls=v.down?'down':v.phase==='lost'||v.away?'gone':''
        if(r.cls!==cls){r.row.className=r.cls=cls}
      }
      const mate=s.phase==='ground'&&!s.down&&s.tending===null?team.reach(s):null,helper=s.down?team.helped():null
      if(s.phase==='lost'){
        const wait=max(0,ceil(s.returnAt-s.time)),v=team.watching
        head=wait?'Next helicopter in '+wait+' s':'Boarding'
        line=v?'Watching '+v.name+(team.views.length>1?'   ·   '+kbd('deploy')+'Next teammate':''):''
        part=1-wait/40
      }else if(s.down){
        urgent=!helper
        head=helper?helper.name+' is helping you up':'You are down'
        line=helper?'':'Wait for a teammate   ·   Hold '+kbd('jump')+'to give up'
        part=helper?helper.tend:s.yielding?s.yielding/1.5:s.bleed/bleedTime
      }else if(s.tending!==null){
        head='Helping '+(team.crew[s.tending]?.name??'')
        line='Stay close';part=s.tended/tendTime
      }else if(mate){head=mate.name+' is down';line=kbd('use')+'Help them up';part=mate.bleed/bleedTime;urgent=true}
    }
    hide(aid,!head||covered)
    if(!head||covered)return
    put(title,head)
    if(aidUrgent!==urgent){aid.classList.toggle('urgent',urgent);aidUrgent=urgent}
    if(note.dataset.line!==line){
      // Only the key caps are markup. A teammate's name goes in as text.
      note.dataset.line=line
      note.replaceChildren(...line.split(/(<kbd>.*?<\/kbd>)/).filter(Boolean).map(t=>{
        if(!t.startsWith('<kbd>'))return t
        const k=document.createElement('kbd');k.innerHTML=t.slice(5,-6);return k
      }))
    }
    const bq=round(min(1,max(0,part))*1000)
    if(aidBarQ!==bq){bar.style.transform='scaleX('+(bq/1000)+')';aidBarQ=bq}
  }
  return {refresh}
}
