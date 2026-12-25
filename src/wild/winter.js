import {heightRaster,noise,side,smooth,span,step} from './land.js'
export {ridgeCabins} from './land.js'

export const ridgeName='Pine Ridge'
// Keep save indices for the original towns, cabins and their contents.
// All new addresses are east of the last legacy cabin (x = 330).
export const ridgeSite=p=>p.x>350
export const valleyFirst=(a,b)=>Number(ridgeSite(a))-Number(ridgeSite(b))

// Sample the freezing level in metres of elevation. The coastal headland
// loses its cover to sea air, while the south spur holds snow farther
// downhill. Bend those bands with the grain of the hills, then break up
// the thaw with smaller drifts in the woods.
function accumulation(x,z,h){
  const u=x+35*noise(x*.012,z*.011)+8*noise(x*.05,z*.03)
  const v=z+24*noise(z*.012+4,x*.019)+7*noise(z*.041,x*.04)
  const lowlands=31-11*smooth(306,406,x)+18*smooth(349,207,x)
  const coast=23.5*smooth(-105,-210,v)
  const southernSlope=20*smooth(110,206,v)+Math.max(0,z-236)*.265+19*smooth(229,392,v)
  const escarpment=.44*Math.max(0,u-510)+10*smooth(482,589,u)
  const spur=22*smooth(200,267,v)*smooth(350,285,v)*smooth(450,287,x)
  const valley=9*smooth(-95,-10,v)*smooth(49,1,v)*smooth(358,279,x)
  const northRidge=11*smooth(-163,-102,v)*smooth(-36,-83,v)*smooth(407,270,x)
  const saddle=11*smooth(79,122,v)*smooth(161,115,v)*smooth(386,302,x)
  const level=lowlands+coast+southernSlope+escarpment+valley-spur-northRidge-saddle
  const drift=11*noise(u*.011+11,v*.012+17)+5*noise(u*.026,v*.022-3)
    +2.6*noise(x*.067,z*.058)+1.1*noise(x*.15,z*.17)
  const lee=17*noise((u+.62*v)*.016-3,(v-.65*u)*.018)*smooth(389,290,x)
  const shelter=1-.45*smooth(333,372,x)*smooth(456,402,x)
  return smooth(-7.5,7.5,h-level+drift*shelter+lee)
}

// One byte at each terrain vertex on the eastern slopes. The west, north
// and south margins are already bare. No shape is clipped to these bounds.
const west=190,north=-336,south=488
const width=(span-west)/step+1,height=(south-north)/step+1
let raster
export function snowRaster(){
  if(raster)return raster
  const values=heightRaster(),data=new Uint8Array(width*height)
  const bands=new Uint16Array(data.length)
  for(let j=0;j<height;j++){
    const z=north+j*step,row=(z+span)/step*side+(west+span)/step
    for(let i=0;i<width;i++){
      data[j*width+i]=Math.round(255*accumulation(west+i*step,z,values[row+i]))
    }
  }
  // A 14 m moving average keeps weather and tyre grip changes gradual
  // even on cliffs and road cuts. Only the east rim touches the snow.
  const radius=3,area=(2*radius+1)**2
  for(let row=0;row<data.length;row+=width){
    let sum=0
    for(let i=-radius;i<width;i++){
      sum+=data[row+Math.min(width-1,i+radius)]
      if(i>radius)sum-=data[row+i-radius-1]
      if(i>=0)bands[row+i]=sum
    }
  }
  for(let k=radius*width;k<data.length-radius*width;k++){
    let sum=0
    for(let j=-radius;j<=radius;j++)sum+=bands[k+j*width]
    data[k]=Math.round(sum/area)
  }
  return raster={data,width,height,step,west,north}
}

// Keep the map, precipitation, traction and tracks in agreement with the
// linearly filtered mask on the trees, rocks and distant slopes.
export function snowCover(x,z){
  if(!(x>west&&z>north&&z<south))return 0
  const data=(raster??snowRaster()).data
  const u=(Math.min(x,span)-west)/step,v=(z-north)/step
  const i=Math.min(u|0,width-2),j=v|0,s=u-i,t=v-j,k=j*width+i
  const a=data[k]+s*(data[k+1]-data[k])
  const b=data[k+width]+s*(data[k+width+1]-data[k+width])
  return (a+(b-a)*t)/255
}
