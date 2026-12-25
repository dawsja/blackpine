import {smooth,clamp} from './land.js'

// The skull every civilian shares, as an egg-shaped sheet around the vertical
// axis. Features are heights above this sheet. The baked relief and the mesh
// read the same function, so painted lids always sit on sculpted ones.
const {sin,cos,abs,exp,min,max,PI,asin}=Math

// v, y at the front, how far the back is raised, centre z, half width, depths
// ahead of and behind the centre. The jaw climbs towards the ears.
const rows=[
  [0,1.56,.045,.03,.036,.03,.036],[.05,1.54,.055,.032,.044,.05,.046],
  [.1,1.5335,.058,.032,.05,.068,.052],[.16,1.54,.052,.028,.055,.079,.06],
  [.26,1.557,.04,.022,.06,.084,.07],[.38,1.577,.026,.017,.064,.088,.08],
  [.5,1.604,.012,.013,.068,.091,.089],[.61,1.635,.003,.011,.072,.093,.097],
  [.71,1.664,0,.01,.0745,.094,.102],[.8,1.697,0,.008,.076,.096,.103],
  [.87,1.728,0,.005,.073,.089,.098],[.925,1.753,0,.003,.062,.074,.084],
  [.965,1.77,0,.002,.043,.051,.06],[.99,1.7785,0,.001,.018,.021,.025],
  [1,1.78,0,.001,.0006,.0006,.0006]
]
function row(v,out){
  let i=1
  while(i<rows.length-1&&rows[i][0]<v)i++
  const a=rows[i-1],b=rows[i],z=rows[max(0,i-2)],c=rows[min(rows.length-1,i+1)]
  const span=b[0]-a[0],t=clamp((v-a[0])/span),t2=t*t,t3=t2*t
  for(let k=1;k<7;k++){
    // Hermite with finite-difference tangents for unevenly spaced rows.
    const m0=i>1?(b[k]-z[k])/(b[0]-z[0])*span:b[k]-a[k]
    const m1=i<rows.length-1?(c[k]-a[k])/(c[0]-a[0])*span:b[k]-a[k]
    out[k-1]=(2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*m0+(3*t2-2*t3)*b[k]+(t3-t2)*m1
  }
  return out
}
// Half of the sheet's width covers the face, where the detail is.
export const angleAt=u=>{const k=2*u-1;return PI*(.5*k+.5*k*k*k)}
export function uAt(a){
  let lo=0,hi=1
  for(let i=0;i<22;i++){const m=(lo+hi)/2;if(angleAt(m)<a)lo=m;else hi=m}
  return (lo+hi)/2
}
const scratch=[]
export function headPoint(a,v,out=[]){
  const [y,lift,z,w,front,back]=row(v,scratch),c=cos(a)
  out[0]=sin(a)*w
  out[1]=y+lift*(1-c)*.5
  out[2]=z+c*(c>0?front:back)
  return out
}
const probe=[]
export function vAt(a,y){
  let lo=.09,hi=1
  for(let i=0;i<20;i++){const m=(lo+hi)/2;headPoint(a,m,probe);if(probe[1]<y)lo=m;else hi=m}
  return (lo+hi)/2
}
// Face coordinates in metres to an angle: x across, for |x| under 7 cm.
export const across=x=>asin(clamp(x/.0745,-1,1))

// The older face has lost part of its upper lip and shows the gum.
export const lipTop=(x,old)=>1.5738+.0072*max(0,1-(x/.0265)**2)+(old?.0085*exp(-(((x-.0125)/.0082)**2)):0)
export const lipLow=x=>1.5732-.0068*max(0,1-(x/.0265)**2)
export function mouthDepth(x,y,old){
  if(abs(x)>.0268)return 0
  return smooth(lipTop(x,old)+.0009,lipTop(x,old)-.0014,y)*smooth(lipLow(x)-.0009,lipLow(x)+.0014,y)*smooth(.0268,.0235,abs(x))
}
// How much of a point follows the jaw. Sharp inside the lips, soft at the cheeks.
export function jawWeight(x,y,z){
  const side=smooth(.017,.05,abs(x)),half=.0024+.026*side,mid=1.5735+.021*side
  return (1-smooth(mid-half,mid+half,y))*smooth(-.03,.035,z)
}

const both=0
// centre x y z, spread x y z, height in metres, side
const shape=[
  [.032,1.6565,.1,.0155,.0105,.05,-.0128,both],[.0155,1.658,.1,.0055,.0085,.05,-.0055,both],
  [.0325,1.656,.1,.0112,.0082,.05,.0088,both],
  [.031,1.6758,.1,.019,.0058,.05,.0056,both],[.011,1.673,.1,.0085,.006,.05,.0032,both],
  [.053,1.6725,.08,.01,.0085,.04,.0042,both],
  [.0124,1.6108,.1,.0048,.006,.05,.0082,both],[.0064,1.6052,.1,.0034,.0026,.05,-.0066,both],
  [.05,1.6385,.08,.0155,.0092,.035,.0058,both],[.033,1.6425,.1,.0115,.0032,.05,.0014,both],
  [.046,1.603,.08,.0135,.017,.035,-.0085,both],[0,1.5785,.1,.026,.019,.05,.0056,both],
  [0,1.5945,.1,.0028,.0058,.05,-.0014,both],[0,1.5588,.1,.016,.0042,.05,-.0034,both],
  [0,1.5452,.1,.016,.0088,.05,.0078,both],[.069,1.683,.045,.013,.018,.028,-.006,both],
  [.062,1.585,.03,.012,.018,.02,.0024,both],[.026,1.712,.1,.018,.013,.05,.0022,both],
  [.0275,1.5485,.09,.011,.0075,.04,-.0022,both]
]
const older=[
  [.031,1.677,.1,.019,.005,.05,.0022,both],[.046,1.606,.08,.013,.015,.035,-.0042,both],
  [.05,1.639,.08,.014,.007,.035,.0018,both],[.028,1.588,.09,.009,.011,.04,-.0024,both],
  [.036,1.637,.1,.011,.0035,.05,.0014,both]
]
// Relief on a face as metres above the sheet, for a point on the sheet.
export function sculpt(x,y,z,old){
  let h=0
  const ax=abs(x)
  const add=f=>{
    const dy=(y-f[1])/f[4]
    if(dy>2.6||dy<-2.6)return
    const dx=(ax-f[0])/f[3],dz=(z-f[2])/f[5],d=dx*dx+dy*dy+dz*dz
    if(d<7)h+=f[6]*exp(-d)
  }
  for(const f of shape)add(f)
  if(old)for(const f of older)add(f)
  if(z<.05)return h
  if(ax<.03&&y>1.6&&y<1.69){
    const k=smooth(1.666,1.6155,y),wide=.0056+.0042*k
    h+=(.0065+.0172*k**1.15)*smooth(1.6035,1.6118,y)*(1-smooth(1.661,1.684,y))*exp(-((ax/wide)**2.4))
  }
  if(ax<.031&&y>1.555&&y<1.6){
    const open=max(0,1-(x/.0298)**2)
    h+=.0036*open**.6*exp(-(((y-lipTop(x,old)-.0031)/.003)**2))+
      .0028*open**.6*exp(-(((y-lipLow(x)+.0034)/.0034)**2))
    h-=.0195*mouthDepth(x,y,old)
  }
  return h
}
