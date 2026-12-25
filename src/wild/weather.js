import {smooth,clamp} from './land.js'

export const dayLength=18*60
const {sin,cos,PI,floor,max,min}=Math
const dawnOffset=8.25

// The calendar and fronts are functions of saved game time. Resuming a run
// in a clearing shower restores the same cloud cover and wet road surface.
function randomAt(n,seed){
  let v=(Math.imul(n,0x9e3779b1)^seed)>>>0
  v=Math.imul(v^(v>>>16),0x85ebca6b)
  v=Math.imul(v^(v>>>13),0xc2b2ae35)
  return ((v^(v>>>16))>>>0)/4294967296
}
const pad=v=>String(v).padStart(2,'0')
export function weatherAt(time,seed=1,w={}){
  const hour=(dawnOffset+time*24/dayLength)%24
  const minutes=floor(hour*60+1e-7)%1440
  if(minutes!==w.minutes)w.clock=pad(floor(minutes/60))+':'+pad(minutes%60)
  w.minutes=minutes
  w.hour=hour
  const a=(hour-6)*PI/12
  w.elevation=.167+.79*sin(a)
  w.azimuth=PI/2-a
  w.day=smooth(-.145,.242,w.elevation)
  w.dusk=(1-smooth(.018,.34,Math.abs(w.elevation)))*smooth(-.18,-.014,w.elevation)
  w.night=1-smooth(-.23,-.064,w.elevation)
  // Fronts form and dissipate independently of the sun. A cell can cross
  // the window boundary, so evaluate its predecessor during the dry-down.
  const window=397,slot=floor(time/window)
  let cloud=0,rain=0,wet=0
  for(let i=max(0,slot-1);i<=slot;i++){
    const base=i*13
    const start=window*i+88+randomAt(base,seed)*(i?133:77)
    const duration=74+randomAt(base+1,seed)*75
    const age=time-start,left=duration-age
    const cover=smooth(-66,8,age)*smooth(-92,3,left)
    cloud=max(cloud,cover)
    const cells=.875+.065*sin(time*.149)+.06*sin(time*.317+cos(time*.11))
    const intensity=.65+.35*randomAt(base+2,seed)
    rain=max(rain,smooth(0,25,age)*smooth(0,33,left)*cells*intensity)
    wet=max(wet,smooth(3,49,age)*smooth(-137,10,left))
  }
  w.cloud=clamp(cloud+(.045+.041*sin(time*.026)+.028*cos(time*.061))*(1-cloud))
  w.rain=rain
  w.wet=wet
  // Lightning belongs to the clock too: a strike, how long ago, how far off.
  const n=floor(time/6.1),at=n*6.1+4*randomAt(n*5+1,seed^0x5bd1),age=time-at
  if(age>=0&&randomAt(n*5+2,seed^0x5bd1)<.62*smooth(.5,.86,rain)){
    w.strike=n;w.strikeAge=age;w.strikeRange=260+2300*randomAt(n*5+3,seed^0x5bd1)
    const again=age-.11-.06*randomAt(n*5+4,seed)
    w.flash=(Math.exp(-age*15)+(again>0?.8*Math.exp(-again*9):0))*(1-w.strikeRange/3400)
    if(w.flash<.004)w.flash=0
  }else{w.flash=0;w.strike??=-1}
  w.wind=min(1,(.26+.58*cloud)*(.93+.17*sin(time*.19)+.085*cos(time*.53)))
  return w
}
