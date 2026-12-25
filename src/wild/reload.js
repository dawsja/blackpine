import {MathUtils} from 'three'
const {smoothstep}=MathUtils
const envelope=(t,a,b,c,d)=>smoothstep(t,a,b)*(1-smoothstep(t,c,d))

// Time on the normalized reload clip at which the magazine stops moving.
// The equipment sound and the small impulse of the hands use this same cue.
export const seatTime={ak:.713,usp:.702,mp5:.684,shotgun:.718,carbine:.707,scout:.698}

export function placeMagazine(mag,id,t){
  if(id==='usp'){
    // Track the oblique channel in the grip exactly. Only swing out towards
    // the support hand once the upper edge has cleared the bottom rim.
    const down=20.2*envelope(t,.216,.43,.468,seatTime.usp)
    const clear=smoothstep(down,10.25,20.2)
    mag.rotation.set(0,0,.096*clear)
    mag.position.set(-.144*down-1.65*clear,-down,-5.2*clear)
  }else if(id!=='ak'){
    const down=envelope(t,.219,.421,.469,seatTime[id])
    const clear=smoothstep(down,.196,.97)
    const offset=id==='mp5'?-.084:id==='shotgun'?.086:.033
    mag.rotation.set(clear*.125,clear*.13,offset*clear)
    mag.position.set(clear*.74,-down*(id==='scout'?19:24),-4.86*clear)
  }else{
    // The front corner stays on the lip while the heel swings free. Use
    // T(pivot) R T(-pivot) so the rotation never orbits the gun origin.
    const travel=envelope(t,.268,.436,.468,.647)
    const tilt=.195*envelope(t,.213,.284,.629,seatTime.ak)+.052*travel
    const s=Math.sin(tilt),k=1-Math.cos(tilt)
    const free=smoothstep(travel,.12,1)
    mag.rotation.set(0,0,tilt)
    mag.position.set(15.12*k-3.55*s+1.4*free,-3.55*k-15.12*s-24*travel-4*free,-4.75*free)
  }
}
