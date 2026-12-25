import * as T from 'three'
import {clamp,noise,rng} from './land.js'

const {cos,sin,sqrt,min,max,round,abs}=Math

// Keep the health cue on the camera, below the HUD. Stowing the map or
// closing the laptop reveals the same drops that were there before.
export function injuryLevel(s){
  if(s.phase!=='ground'&&s.phase!=='drive')return 0
  return clamp(1-(s.health??100)*.01)
}

// A single exposure map for the glass. R is fluid thickness, G is the
// amount of health lost when a bead appears, BA is its surface slope.
// Work in pixels so drops stay round on different aspect ratios.
export function injuryMap(aspect){
  const w=round(768*clamp(aspect,.55,2.5)),h=768
  const pixels=new Uint8Array(w*h*4),random=rng(140927)
  const scale=min(w,h)/768
  const scatter=()=>random()+random()+random()-1.5
  function dab(x,y,r,l,angle,depth,loss,rough=0){
    const c=cos(angle),s=sin(angle)
    const dx=abs(r*c)+abs(l*s)+1,dy=abs(r*s)+abs(l*c)+1
    const right=min(w-1,round(x+dx)),bottom=min(h-1,round(y+dy))
    const ox=max(0,round(x-dx)),oy=max(0,round(y-dy))
    const thin=depth<.22
    for(let j=oy;j<=bottom;j++)for(let i=ox;i<=right;i++){
      const u=((i-x)*c+(j-y)*s)/r,v=((j-y)*c-(i-x)*s)/l
      let t=1-u*u-v*v
      if(rough)t+=rough*(noise(i*.16,j*.16)+.43*noise(i*.53,j*.53))
      if(t<=0)continue
      const k=(j*w+i)*4
      const amount=round(depth*255*(thin?t*t:sqrt(min(1,t))))
      if(amount<=pixels[k])continue
      pixels[k]=amount
      pixels[k+1]=round(clamp(loss)*amount)
    }
  }
  // A splash leaves a dense centre, an irregular fringe and a fan of
  // smaller beads travelling further along the direction of impact.
  function splash(u,v,r,angle,loss,run=0,stretch=1){
    const x=u*w,y=v*h,c=cos(angle),s=sin(angle)
    r*=scale
    const weight=.62+.33*random(),width=r/sqrt(stretch)
    dab(x,y,r*3.8*stretch,r*2.9,angle,.115,loss,.24)
    dab(x,y,r*stretch,width,angle,weight,loss,.24)
    for(let j=0;j<15;j++){
      const a=random()*Math.PI*2,d=.66+random()*.68,size=width*(.12+.4*random())
      const along=cos(a)*r*stretch*d,side=sin(a)*width*d
      dab(x+c*along-s*side,y+s*along+c*side,size*(1+random()*stretch),size,
        angle+a*.28,weight*(.42+.55*random()),loss,.22)
    }
    for(let j=0;j<92;j++){
      const t=random(),along=r*(scatter()*2.2+t*t*9)*sqrt(stretch),side=r*scatter()*(2.5+3*t)
      const radius=scale*.79+r*(.022+.465*random()**4)*(1-.74*t)
      const streak=random()**5*2.72
      dab(x+along*c-side*s,y+along*s+side*c,radius*(1+streak),radius,
        angle+.53*scatter(),.27+.73*random(),max(.008,loss+.17*scatter()),radius>4?.12:0)
    }
    // Capillary trails narrow below the impact. Fluid collects at the tip.
    if(run){
      const length=run*scale,wander=scatter()
      for(let d=0;d<=length;d++){
        const t=d/length,offset=r*(.10*sin(4*t)+.077*sin((9+7*loss)*t)+wander*.53*t)
        const radius=max(1,r*(.103+.27*(1-t)**9+.030*cos(t*27)+.153*t**13))
        dab(x+offset,y+d,radius,radius*1.28,0,.48+.13*cos(t*14)+.29*t**9,loss+.075*t)
      }
    }
  }
  // Stagger the clusters along the edges. Even at zero health the sights
  // and the space around a target remain clean.
  splash(.033,.33,12,.28,.015,0,1.82)
  splash(.926,.844,8,-2.35,.087,0,1.3)
  splash(.801,.018,16,2.41,.173,54,1.25)
  splash(.116,.98,21,-1.09,.247,0,1.84)
  splash(.978,.453,14,-2.84,.314,73)
  splash(.204,.052,9,1.26,.378,0,2.2)
  splash(.006,.649,25,-.51,.451,98,1.17)
  splash(.64,.994,12,-2.08,.51,0,1.73)
  splash(.936,.138,21,2.85,.569,109,1.94)
  splash(.398,.004,13,1.82,.651,68,1.24)
  splash(.114,.515,7,-.79,.698)
  splash(.997,.713,34,-2.74,.745,0,1.32)
  splash(.016,.038,32,.74,.798,143,1.75)
  splash(.351,.952,13,-1.75,.86,0,1.22)
  splash(.744,.093,7,2.22,.905,0,2.13)

  const row=w*4
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const k=(j*w+i)*4
    const a=pixels[k]
    if(!a){pixels[k+2]=pixels[k+3]=128;continue}
    const x=(i?pixels[k-4]:a)-(i<w-1?pixels[k+4]:a)
    const y=(j?pixels[k-row]:a)-(j<h-1?pixels[k+row]:a)
    pixels[k+2]=128+round(clamp(x*.79,-127,127))
    pixels[k+3]=128+round(clamp(y*.79,-127,127))
  }
  const tex=new T.DataTexture(pixels,w,h)
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.name='Blood on lens'
  tex.needsUpdate=true
  return tex
}
