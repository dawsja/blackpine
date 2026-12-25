import * as T from 'three'
import {snowCover} from './winter.js'
import {onDeck} from './footing.js'

// A moving 32 m square of compressed snow. Single-channel height samples
// stay aligned with the ground when the window moves, even on a slope.
const {abs,min,max,round,sin,cos,hypot}=Math
const scale=32,size=1024,half=size/2
export function snowTracks(land){
  const field=new Uint8Array(size*size),center=new T.Vector2()
  const feet=new WeakMap()
  const texture=new T.DataTexture(field,size,size,T.RedFormat)
  texture.magFilter=texture.minFilter=T.LinearFilter
  texture.needsUpdate=true
  let vehicle=null,lastX,lastZ,lastYaw,side=1,next=0,last=0,live=false
  let minX=size,minY=size,maxX=-1,maxY=-1
  function clearBounds(){minX=size;minY=size;maxX=-1;maxY=-1}
  function reset(){
    if(live){field.fill(0);texture.needsUpdate=true}
    live=false;clearBounds();vehicle=null;next=last=0;side=1
  }
  function follow(x,z){
    if(abs(x-center.x)<6&&abs(z-center.y)<6)return
    const dx=round(x-center.x)*scale,dz=round(z-center.y)*scale
    center.set(center.x+dx/scale,center.y+dz/scale)
    if(!live)return
    if(abs(dx)>=size||abs(dz)>=size){
      field.fill(0);live=false;clearBounds()
    }else{
      const d=dx+dz*size
      field.copyWithin(max(0,-d),max(0,d))
      if(dz>0)field.fill(0,(size-dz)*size)
      if(dz<0)field.fill(0,0,-dz*size)
      if(dx)for(let j=0;j<size;j++){
        const k=j*size+(dx>0?size-dx:0)
        field.fill(0,k,k+abs(dx))
      }
      minX=max(0,minX-dx);maxX=min(size-1,maxX-dx)
      minY=max(0,minY-dz);maxY=min(size-1,maxY-dz)
      if(minX>maxX||minY>maxY){live=false;clearBounds()}
    }
    texture.needsUpdate=true
  }
  function stamp(x,z,yaw,wheel,depth){
    const u=(x-center.x)*scale+half-.5,v=(z-center.y)*scale+half-.5
    const c=cos(yaw),s=sin(yaw),r=wheel?5:7
    const a=round(u),b=round(v)
    if(a<r||a>=size-r||b<r||b>=size-r)return
    for(let j=b-r;j<=b+r;j++)for(let i=a-r;i<=a+r;i++){
      const across=abs((i-u)*c-(j-v)*s),along=(i-u)*s+(j-v)*c
      let amount
      if(wheel){
        if(across>4.2||abs(along)>1.74)continue
        amount=across<.48||abs(across-2.44)<.45?.56:.92
        if(abs(along)-across*.29>.53)amount*=.6
      }else{
        // The toe and heel press deeper than the flexible arch.
        const toe=(across/2.33)**2+((along+2.05)/3.79)**2
        const heel=(across/1.99)**2+((along-3.28)/2.18)**2
        const sole=min(toe,heel)
        if(sole>1.25)continue
        amount=min(1,(1.25-sole)*1.81)*(abs(along%2)<.55?.74:1)
      }
      const k=j*size+i
      field[k]=max(field[k],round(amount*depth))
    }
    if(a-r<minX)minX=a-r
    if(a+r>maxX)maxX=a+r
    if(b-r<minY)minY=b-r
    if(b+r>maxY)maxY=b+r
    texture.needsUpdate=live=true
  }
  function step(s,landing=false,actor=null){
    const {x,z,yaw,y}=actor??s
    if(!actor)side=-side
    const from=actor?y:y-1.68+.53*(s.crouch??0)
    if(snowCover(x,z)<.19||abs(from-land.height(x,z))>.4||onDeck(land,x,z,from))return
    if(!actor)follow(x,z)
    const foot=actor?-(feet.get(actor)??1):side
    if(actor)feet.set(actor,foot)
    for(const f of landing?[-1,1]:[foot]){
      const dx=f*(landing?.169:.101)
      stamp(x+cos(yaw)*dx,z-sin(yaw)*dx,yaw+(actor?Math.PI:0)-.1*f,false,actor?180:landing?255:218)
    }
  }
  function update(s){
    const car=s.vehicle,{x,z}=car??s
    if(snowCover(x,z)<.12){vehicle=null;return}
    follow(x,z)
    if(live&&s.time>=next){
      const amount=min(255,round((s.time-last)*(3+11*(s.weather?.rain??0))))
      if(amount>0&&maxX>=minX&&maxY>=minY){
        let nMinX=size,nMinY=size,nMaxX=-1,nMaxY=-1,changed=false
        for(let j=minY;j<=maxY;j++){
          const row=j*size
          for(let i=minX;i<=maxX;i++){
            const k=row+i,v=field[k]
            if(!v)continue
            changed=true
            const nv=v>amount?v-amount:0
            field[k]=nv
            if(nv){
              if(i<nMinX)nMinX=i;if(i>nMaxX)nMaxX=i
              if(j<nMinY)nMinY=j;if(j>nMaxY)nMaxY=j
            }
          }
        }
        if(nMaxX<0){live=false;clearBounds()}
        else{minX=nMinX;minY=nMinY;maxX=nMaxX;maxY=nMaxY}
        if(changed)texture.needsUpdate=true
      }
    }
    if(s.time>=next){last=s.time;next=s.time+1}
    if(!car){vehicle=null;return}
    const dist=hypot(x-lastX,z-lastZ)
    if(vehicle===car&&dist<.14)return
    if(vehicle===car&&dist<5&&!onDeck(land,x,z,car.y)){
      const n=Math.ceil(dist*12),turn=car.yaw-lastYaw
      for(let j=1;j<=n;j++){
        const t=j/n,yaw=lastYaw+turn*t,c=cos(yaw),sn=sin(yaw)
        const a=lastX+(x-lastX)*t+sn*1.08,b=lastZ+(z-lastZ)*t+c*1.08
        for(const dx of [-.71,.71])stamp(a+c*dx,b-sn*dx,yaw,true,car.brake?255:210)
      }
    }
    vehicle=car;lastX=x;lastZ=z;lastYaw=car.yaw
  }
  return {texture,center,step,update,reset}
}
