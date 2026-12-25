import {compassBearing} from './bearing.js'
import {exhausted,freezing} from './survival-state.js'

const points=['N','NE','E','SE','S','SW','W','NW']
const compassName=heading=>points[Math.round(heading/45)%8]
const emptyViews=[]

// One small tab above the gauges. Give an immediate threat to warmth
// precedence over the reminder that the receiver is on.
function condition(body){
  if(!body)return ''
  if(body.survivalMode!==false){
    if(body.cold>freezing)return 'FREEZING'
    if(body.sickness>.35)return 'SICK'
    if(body.wetness>.75)return 'SOAKED'
    if(body.fatigue>exhausted)return 'EXHAUSTED'
    if(body.cold>.45)return 'CHILLY'
  }
  return body.radioOn?'RADIO':''
}

// One stationary field of fine scuffs, shared by the paint on the gauges.
// Keep legibility independent of the render resolution and camera grain.
function scuffs(){
  const sheet=document.createElement('canvas')
  sheet.width=320;sheet.height=124
  const c=sheet.getContext('2d')
  let seed=223
  const next=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  for(let i=0;i<4300;i++){
    c.fillStyle='rgba(30,25,16,'+next()*.46+')'
    c.fillRect(next()*320,next()*124,.65+next()**6*3.8,.45+next()*1.3)
  }
  return 'url('+sheet.toDataURL()+')'
}

export function fieldInstruments(root){
  const mates=root.querySelector('#mates'),marks=[]
  const compass=root.querySelector('#compass'),tape=root.querySelector('#tape')
  const readout=root.querySelector('#bearing'),vitals=root.querySelector('#vitals')
  const meters=Array.from(vitals.children,el=>({
    el,key:el.dataset.stat,value:el.querySelector('b'),fill:el.querySelector('i'),last:-1
  }))
  root.style.setProperty('--scuffs',scuffs())
  const tab=document.createElement('span')
  tab.hidden=true
  tab.setAttribute('role','status')
  tab.style.cssText='position:absolute;bottom:calc(100% + .6em);left:0;padding:.28em .7em .28em .58em;'+
    'background:var(--scuffs),#10140fd9;color:var(--chalk);border-left:2px solid #f18c70;'+
    'font-size:.96em;letter-spacing:.1em;clip-path:polygon(0 0,100% 0,100% 72%,calc(100% - .4em) 100%,0 100%)'
  vitals.append(tab)
  let lastCondition=''
  // Duplicate the ends of the dial so rotating through north is seamless.
  const interval=15,margin=5,count=360/interval+2*margin+1
  for(let i=-margin;i<count-margin;i++){
    const degree=(i*interval+360)%360
    const tick=document.createElement('span')
    if(degree%45===0){
      tick.className=degree?'cardinal':'cardinal north'
      const label=document.createElement('b')
      label.textContent=points[degree/45]
      tick.append(label)
    }else tick.textContent=degree
    tape.append(tick)
  }
  let lastAngle=-1,lastLabel=-1
  function turn(state){
    if(root.hidden)return
    const heading=compassBearing(state)
    const views=state.team?.views??emptyViews
    if(views.length||marks.length)bearings(state,views,heading)
    const qAngle=Math.round(heading*100)
    if(lastAngle===qAngle)return
    lastAngle=qAngle
    tape.style.transform='translate3d('+(-100*(margin+heading/interval)/count)+'%,0,0)'
    const label=Math.round(heading)%360
    if(label===lastLabel)return
    lastLabel=label
    const text=String(label).padStart(3,'0')+'°'
    readout.textContent=text
    compass.setAttribute('aria-label','Compass '+compassName(label)+' '+text)
  }
  // One coloured mark per teammate, on the same scale as the dial.
  function bearings(state,views,heading){
    while(marks.length<views.length){
      const el=document.createElement('i')
      mates.append(el)
      marks.push({el,tx:'',bg:'',down:false})
    }
    const colours=state.team?.colours
    for(let i=0;i<marks.length;i++){
      const m=marks[i],el=m.el,v=views[i],seen=!!v?.latest&&v.phase!=='lost'&&v.phase!=='cabin'
      if(el.hidden===seen)el.hidden=!seen
      if(!seen)continue
      let off=compassBearing({yaw:Math.atan2(state.x-v.x,state.z-v.z)})-heading
      off-=360*Math.round(off/360)
      // Teammates behind you wait at the end of the scale.
      off=Math.max(-52,Math.min(52,off))
      const tx='translate3d('+(off/interval*4.5).toFixed(2)+'em,0,0)'
      if(m.tx!==tx){el.style.transform=m.tx=tx}
      const bg=colours[v.id]
      if(m.bg!==bg){el.style.background=m.bg=bg}
      const down=!!v.down
      if(m.down!==down){el.classList.toggle('down',down);m.down=down}
    }
  }
  function refresh(state,show){
    if(root.hidden===show)root.hidden=!show
    if(!show)return
    const landed=state.phase==='ground'||!!state.vehicle
    if(vitals.hidden===landed)vitals.hidden=!landed
    if(!landed)return
    const word=condition(state.survival)
    if(word!==lastCondition){
      tab.textContent=lastCondition=word
      tab.style.borderLeftColor=word==='RADIO'?'var(--brass)':'#f18c70'
      tab.hidden=!word
    }
    for(const meter of meters){
      const n=Math.min(100,Math.max(0,Math.ceil(state[meter.key])))
      if(n===meter.last)continue
      meter.el.setAttribute('aria-valuenow',n)
      meter.el.classList.toggle('low',n<=25)
      meter.value.textContent=n
      meter.fill.style.transform='scaleX('+n/100+')'
      meter.last=n
    }
  }
  return {turn,refresh}
}
