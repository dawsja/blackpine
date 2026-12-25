// Rebuild the surveyor's plates from the same cuts as the finished
// buildings. All projection, hidden line removal and hatching is offline.
import {chromium} from 'playwright'
import {writeFileSync} from 'node:fs'
import {Vector3,Box3} from 'three'
import {kinds,piece} from '../build-grid.js'
import {pattern} from '../build-craft.js'

const w=432,h=288,scale=3,W=w*scale,H=h*scale
function drawing(kind,tier){
  const p=piece(kind,0,0,0,0,tier)
  p.ground=kind==='foundation'
  const {main,moves}=pattern(p,{height:()=>-1.13},1)
  // Arrange the shutters, trap and gates a little ajar so the hinge
  // and opening can both be read in a three-quarter elevation.
  const geometries=[main]
  for(const m of moves){
    if(m.axis==='level')continue
    if(m.axis==='z')m.geometry.rotateZ(m.angle*.74)
    else m.geometry.rotateY(m.angle*(kind==='window'?.68:.16))
    geometries.push(m.geometry.translate(m.x,m.y,m.z))
  }
  const stairs=['stairs','ramp'].includes(kind)
  const tilt=p.type==='FLOOR'||kind==='flat'?.5:stairs?.29:kind==='fire'?.65:.35
  const angle=stairs?-.96:p.type==='WALL'||kind==='ladder'?-.46:-.67
  const bounds=new Box3(),v=new Vector3()
  for(const g of geometries){
    g.rotateY(angle);g.rotateX(tilt);g.computeBoundingBox()
    bounds.union(g.boundingBox)
  }
  const size=bounds.getSize(v),k=Math.min((W-40)/size.x,(H-38)/size.y)
  const centre=bounds.getCenter(v)
  const depth=new Float32Array(W*H).fill(-1e6),shade=new Float32Array(W*H)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3()
  const sun=new Vector3(-.48,-.78,.4)
  for(const g of geometries){
    g.translate(-centre.x,-centre.y,-centre.z).scale(k,-k,k).translate(W/2,H/2,0)
    const pos=g.attributes.position,idx=g.index.array
    for(let i=0;i<idx.length;i+=3){
      a.fromBufferAttribute(pos,idx[i]);b.fromBufferAttribute(pos,idx[i+1]);c.fromBufferAttribute(pos,idx[i+2])
      const l=Math.floor(Math.min(a.x,b.x,c.x)),r=Math.ceil(Math.max(a.x,b.x,c.x))
      const t=Math.floor(Math.min(a.y,b.y,c.y)),d=Math.ceil(Math.max(a.y,b.y,c.y))
      b.sub(a);c.sub(a)
      normal.crossVectors(b,c)
      if(Math.abs(normal.z)<.0001)continue
      const f=1/normal.z,light=Math.abs(normal.normalize().dot(sun))
      for(let y=t;y<=d;y++)for(let x=l;x<=r;x++){
        const dx=x-a.x,dy=y-a.y
        const u=(dx*c.y-dy*c.x)*f,v=(dy*b.x-dx*b.y)*f
        if(u<0||v<0||u+v>1)continue
        const z=a.z+b.z*u+c.z*v,j=y*W+x
        if(z>depth[j]){depth[j]=z;shade[j]=light}
      }
    }
    g.dispose()
  }
  const data=Buffer.alloc(w*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let ink=0
    for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){
      const X=x*scale+dx,Y=y*scale+dy,i=Y*W+X,z=depth[i]
      if(z===-1e6)continue
      const value=shade[i]
      const discontinuity=z-Math.min(depth[i-4],depth[i+4],depth[i-W*4],depth[i+W*4])
      if(discontinuity>90){ink+=255;continue}
      const edge=Math.max(Math.abs(depth[i-3]+depth[i+3]-2*z),Math.abs(depth[i-3*W]+depth[i+3*W]-2*z))
      if(edge>3.6||Math.abs(shade[i+3]-value)>.22||Math.abs(shade[i+3*W]-value)>.22){ink+=207;continue}
      const hatch=(X+Y*2+Math.sin(Y*.02)*2)%34<5
      ink+=12+value*43+(hatch?88*(1-value*.8):0)
    }
    data[y*w+x]=Math.min(255,Math.round(ink/(scale*scale)))
  }
  return data.toString('base64')
}
const drawings=[1,2,3].flatMap(tier=>kinds.map(k=>drawing(k,tier)))
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  const maps=await page.evaluate(({drawings,w,h})=>{
    const ctx=document.createElement('canvas').getContext('2d')
    const save=quality=>ctx.canvas.toDataURL('image/webp',quality).split(',')[1]
    ctx.canvas.width=w*6;ctx.canvas.height=h*Math.ceil(drawings.length/6)
    const img=ctx.createImageData(w,h)
    for(const [i,s] of drawings.entries()){
      const raw=atob(s)
      for(let j=0;j<raw.length;j++){
        const v=raw.charCodeAt(j)
        img.data[j*4]=v*.94;img.data[j*4+1]=img.data[j*4+2]=v;img.data[j*4+3]=255
      }
      ctx.putImageData(img,i%6*w,Math.floor(i/6)*h)
    }
    const atlas=save(.82)
    // Handmade cyanotype with tide marks along the seams, old fold
    // scars, exposed fibres and a slightly worn edge.
    ctx.canvas.width=1536;ctx.canvas.height=1024
    const page=ctx.createImageData(1536,1024)
    let seed=90446
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
    const {sin,min,abs,exp}=Math
    const grain=Float32Array.from({length:65536},()=>random()-.5)
    const shade=(x,y,k)=>grain[((x/k&255)+256*(y/k&255))]
    for(let y=0;y<1024;y++)for(let x=0;x<1536;x++){
      const j=(y*1536+x)*4
      const u=x+sin(y/27)*.79+sin(y/6.4)*.49+random()*1.32
      const v=y+sin(x/28)*.82+random()*1.26
      const edge=min(x,1535-x,y,1023-y)
      const fold=min(abs(u-512),abs(u-1024),abs(v-512))
      const stain=6*sin(x/151+y/278)+2*sin(x/57-y/94)+1.76*sin(x*.032+y*.075)
      const bleach=exp(-edge/12)*(109*random()+15)+exp(-fold/1.7)*(random()*144+22)
      const lint=shade(x,y,3)*13+shade(x,y,9)*7+(random()-.5)*29
      const fade=lint+bleach+stain+18*exp(-fold/12)-12*exp(-fold/32)
      page.data[j]=14+fade*.91;page.data[j+1]=58+fade;page.data[j+2]=93+fade;page.data[j+3]=255
    }
    ctx.putImageData(page,0,0)
    for(let i=0;i<1536;i+=22){
      ctx.fillStyle=i%110?'#a9efff18':'#a9efff35'
      ctx.fillRect(i,0,1,1024);ctx.fillRect(0,i,1536,1)
    }
    return [atlas,save(.71)]
  },{drawings,w,h})
  for(const [i,file] of ['plan-plates','plan-paper'].entries()){
    const bytes=Buffer.from(maps[i],'base64')
    writeFileSync(new URL(file+'.webp',import.meta.url),bytes)
    console.log(file,bytes.length)
  }
}finally{await browser.close()}
