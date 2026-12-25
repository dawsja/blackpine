import * as T from 'three'
import {canvas} from './mesh.js'

const W=2304,H=1536
export function line(g,a,b,c,d,color,width=2){
  g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.lineWidth=width;g.strokeStyle=color;g.stroke()
}
export function stamp(g,x,y,ink){
  g.save();g.translate(x,y)
  g.strokeStyle=ink;g.lineWidth=4;g.beginPath();g.arc(0,0,46,0,Math.PI*2);g.stroke()
  for(const [X,Y,k] of [[-22,-20,.58],[21,-16,.62],[0,-38,1]]){
    for(let i=0;i<3;i++){
      const h=Y+15*i*k,r=(10+4*i)*k
      g.beginPath();g.moveTo(X,h);g.lineTo(X-r,h+28*k);g.lineTo(X+r,h+28*k)
      g.fillStyle=ink;g.fill()
    }
    line(g,X,Y+48*k,X,Y+66*k,ink,6)
  }
  g.restore()
}

export function finishPaper(g,random){
  const lightFibres=new Float32Array(44500*4),darkFibres=new Float32Array(44500*4)
  for(let i=0,li=0,di=0;i<89000;i++){
    const dst=i&1?darkFibres:lightFibres
    const off=i&1?di:li
    dst[off]=random()*W;dst[off+1]=random()*H;dst[off+2]=1+random()*5;dst[off+3]=1+random()
    if(i&1)di+=4;else li+=4
  }
  for(const [color,buf] of [['#fff6dd1e',lightFibres],['#45270d14',darkFibres]]){
    g.fillStyle=color
    for(let b=0;b<buf.length;b+=8000){
      const end=Math.min(buf.length,b+8000)
      g.beginPath()
      for(let p=b;p<end;p+=4)g.rect(buf[p],buf[p+1],buf[p+2],buf[p+3])
      g.fill()
    }
  }
  for(const x of [0,768,1536,W]){
    const l=g.createLinearGradient(x-62,0,x+62,0)
    for(const [t,col] of [[0,'#351f0600'],[.41,'#37200924'],[.495,'#35271255'],[.51,'#fff4d55c'],[1,'#fff4d500']])l.addColorStop(t,col)
    g.fillStyle=l;g.fillRect(x-62,0,124,H)
  }
  for(const y of [0,H/2,H]){
    line(g,0,y,W,y,'#442b1733',5);line(g,0,y+5,W,y+5,'#ffffec66',3)
  }
}

export function paperPointer(book){
  const pointer=new T.Mesh(new T.PlaneGeometry(.022,.022),new T.MeshBasicMaterial({
    transparent:true,depthTest:false,depthWrite:false,map:canvas(96,96,g=>{
      g.beginPath();g.moveTo(12,8);g.lineTo(18,80);g.lineTo(34,62)
      g.lineTo(49,90);g.lineTo(62,83);g.lineTo(47,55);g.lineTo(75,52);g.closePath()
      g.fillStyle='#fff8d2';g.fill();g.strokeStyle='#12222d';g.lineWidth=6;g.stroke()
    })
  }))
  pointer.visible=false;pointer.renderOrder=10;book.add(pointer)
  return s=>{
    const page=s.paper.active
    pointer.visible=s.mapProgress>.96&&!!page
    if(pointer.visible)pointer.position.set((page.x-1152+26)/3200,(768-page.y-28)/3200,.006)
  }
}
