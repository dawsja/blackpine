import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {Kit,canvas} from './mesh.js'
import {fatigues} from './camo.js'

// Local procedural textures. Shared coordinates on every meshed part allow a
// hairline scratch to continue across neighbouring pieces of the same finish.
const {cos,sin,PI,abs,imul}=Math
const INV32=1/4294967296
const LUT_N=4096,LUT_M=LUT_N-1,LUT_Q=LUT_N>>2,LUT_K=LUT_N/(2*PI),LUT_BIAS=1048576
const SIN_LUT=new Float32Array(LUT_N)
for(let i=0;i<LUT_N;i++)SIN_LUT[i]=sin(i*(2*PI/LUT_N))
let s=93519
function rnd(){s=(imul(1664525,s)+1013904223)>>>0;return s*INV32}
function repeat(map){
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.anisotropy=8
  return map
}
function grain(kind){
  const n=kind==='wood'||kind==='steel'?1024:512
  const soft=kind==='leather'||kind==='polymer'||kind==='rubber'
  const invN=PI*2/n
  return repeat(canvas(n,n,(c,w,h)=>{
    const pix=c.createImageData(w,h),d=pix.data
    let seed=s
    if(kind==='wood'){
      const uArr=new Float32Array(n),s3u=new Float32Array(n),c3u=new Float32Array(n)
      const su=new Float32Array(n),cu=new Float32Array(n),s5u=new Float32Array(n),c5u=new Float32Array(n)
      const s8u=new Float32Array(n),c8u=new Float32Array(n),c4u=new Float32Array(n),s4u=new Float32Array(n)
      for(let i=0;i<n;i++){
        const u=i*invN
        uArr[i]=u;s3u[i]=sin(3*u);c3u[i]=cos(3*u);su[i]=sin(u);cu[i]=cos(u)
        s5u[i]=sin(5*u);c5u[i]=cos(5*u);s8u[i]=sin(8*u);c8u[i]=cos(8*u)
        c4u[i]=cos(4*u);s4u[i]=sin(4*u)
      }
      for(let j=0,k=0;j<h;j++){
        seed=(imul(1664525,seed)+1013904223)>>>0
        const layer=seed*INV32*6
        const v=j*invN,sv=sin(v),cv=cos(v),s3v=sin(3*v),c3v=cos(3*v)
        const s2v=sin(2*v),c2v=cos(2*v),s12v=sin(12*v),c12v=cos(12*v),s13v=sin(13*v),c13v=cos(13*v)
        for(let i=0;i<w;i++){
          const y=v+.038*(s3u[i]*cv+c3u[i]*sv)+.085*(cu[i]*c3v+su[i]*s3v)+.011*(s5u[i]*c2v+c5u[i]*s2v)+.004*(c8u[i]*c12v+s8u[i]*s12v)
          const yK=y*LUT_K+LUT_BIAS
          const s9y=SIN_LUT[(y*9*LUT_K+LUT_BIAS)&LUT_M]
          const wave=SIN_LUT[((y*19+s9y+.64*(c4u[i]*c13v-s4u[i]*s13v))*LUT_K+LUT_BIAS)&LUT_M]
          const y16=(y*16*LUT_K+LUT_BIAS)&LUT_M
          const vein=SIN_LUT[((y*153+.55*(c8u[i]*SIN_LUT[(y16+LUT_Q)&LUT_M]-s8u[i]*SIN_LUT[y16]))*LUT_K+LUT_BIAS)&LUT_M]
          const y12=(y*12*LUT_K+LUT_BIAS)&LUT_M
          const streak=SIN_LUT[((y*46+s3u[i]*SIN_LUT[(y12+LUT_Q)&LUT_M]+c3u[i]*SIN_LUT[y12])*LUT_K+LUT_BIAS)&LUT_M]
          seed=(imul(1664525,seed)+1013904223)>>>0
          const aw=abs(wave),w2=aw*aw,w4=w2*w2,w8=w4*w4,pow19=w8*w8*w2*aw
          const t=211+layer+seed*INV32*16+wave*8+vein*10+streak*6+SIN_LUT[(yK*5)&LUT_M]*7-25*pow19
          d[k++]=t;d[k++]=t*.971+wave*9;d[k++]=t*.921+wave*19;d[k++]=255
        }
      }
    }else if(kind==='twill'){
      const s3u=new Float32Array(n),c3u=new Float32Array(n)
      for(let i=0;i<n;i++){const u=i*invN;s3u[i]=sin(3*u);c3u[i]=cos(3*u)}
      for(let j=0,k=0;j<h;j++){
        seed=(imul(1664525,seed)+1013904223)>>>0
        const v=j*invN,sv=1.7*sin(2*v),sSv=sin(sv),cSv=cos(sv),v2=2*v,flip=(j>>5)&1
        for(let i=0;i<w;i++){
          const wIdx=(i+(flip?j:-j))&3,warp=wIdx===0?1:wIdx===2?-1:0
          const worn=(s3u[i]*cSv+c3u[i]*sSv)*SIN_LUT[((v2+1.3*s3u[i])*LUT_K+LUT_BIAS)&LUT_M]
          const sIdx=(j+warp)&3,weft=sIdx===1?1:sIdx===3?-1:0
          seed=(imul(1664525,seed)+1013904223)>>>0
          const t=216+seed*INV32*31+warp*20+weft*14+worn*11
          d[k++]=t;d[k++]=t;d[k++]=t;d[k++]=255
        }
      }
    }else if(soft){
      const s7u=new Float32Array(n),c7u=new Float32Array(n)
      for(let i=0;i<n;i++){const u=i*invN;s7u[i]=sin(7*u);c7u[i]=cos(7*u)}
      for(let j=0,k=0;j<h;j++){
        seed=(imul(1664525,seed)+1013904223)>>>0
        const sv=sin(7*j*invN),sSv=sin(sv),cSv=cos(sv)
        for(let i=0;i<w;i++){
          seed=(imul(1664525,seed)+1013904223)>>>0
          const t=209+46*seed*INV32+(s7u[i]*cSv+c7u[i]*sSv)*2
          d[k++]=t;d[k++]=t;d[k++]=t;d[k++]=255
        }
      }
    }else{
      const s3u=new Float32Array(n),c3u=new Float32Array(n)
      for(let i=0;i<n;i++){const u=i*invN;s3u[i]=sin(3*u);c3u[i]=cos(3*u)}
      for(let j=0,k=0;j<h;j++){
        seed=(imul(1664525,seed)+1013904223)>>>0
        const layer=seed*INV32*6,v=j*invN,sv=sin(v),cv=cos(v),v12=12*v
        for(let i=0;i<w;i++){
          seed=(imul(1664525,seed)+1013904223)>>>0
          const t=222+layer+seed*INV32*18+SIN_LUT[((v12+s3u[i]*cv+c3u[i]*sv)*LUT_K+LUT_BIAS+LUT_Q)&LUT_M]*4
          d[k++]=t;d[k++]=t;d[k++]=t;d[k++]=255
        }
      }
    }
    s=seed
    c.putImageData(pix,0,0)
    if(soft){
      if(kind==='leather'){
        // Pebbled grain and irregular creases in the palm panels.
        for(let i=0;i<6800;i++){
          const x=rnd()*n,y=rnd()*n
          c.fillStyle=i%2?'#211f2332':'#fffbe122'
          c.beginPath();c.ellipse(x,y,1+rnd()*4,.5+rnd()*1.6,.48*sin(x*.04)+.14*rnd(),0,2*PI);c.fill()
        }
        for(let i=0;i<175;i++){
          const x=rnd()*n,y=rnd()*n,l=5+rnd()**3*114
          c.strokeStyle='#1d130d21';c.lineWidth=.46+rnd()
          c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+l*.41,y-9*rnd(),x+l,y+5*rnd());c.stroke()
        }
      }
      return
    }
    const wood=kind==='wood'
    for(let i=0;i<(wood?280:120);i++){
      const x=rnd()*w,y=rnd()*h,r=9+rnd()*84
      c.save();c.translate(x,y)
      if(wood)c.scale(2.5,.18)
      const field=c.createRadialGradient(0,0,0,0,0,r)
      field.addColorStop(0,wood?'#2c14094c':kind==='steel'?(i%3?'#231b161a':'#9a815018'):i%3?'#231b1640':'#9a815031')
      field.addColorStop(1,'#231b1600')
      c.fillStyle=field;c.fillRect(-r,-r,r*2,r*2)
      c.restore()
    }
    if(kind==='twill')return
    for(let i=0;i<4250;i++){
      const x=rnd()*w,y=rnd()*h,l=2+rnd()**6*74,a=(rnd()-.5)*(wood?.28:1.8)
      c.strokeStyle=i%3?'#231b162f':'#fff9ce78';c.lineWidth=rnd()*1.5
      c.beginPath();c.moveTo(x,y);c.lineTo(x+l,y+a*l);c.stroke()
      c.fillStyle='#15140948';c.fillRect(x,y,rnd()*2.8,rnd()*1.68)
    }
  }))
}
export function finishes(){
  s=93519
  const {print,weave}=fatigues(),steel=grain('steel'),wood=grain('wood'),cloth=grain('twill')
  // Keep roughness in linear space so that wear doesn't turn into chrome.
  const brushed=steel.clone()
  brushed.colorSpace=T.NoColorSpace; brushed.needsUpdate=true
  const pbr=(map,metalness,roughness,bumpScale,envMapIntensity=.42)=>new T.MeshStandardMaterial({
    vertexColors:true,map,roughnessMap:map===steel?brushed:null,bumpMap:map,bumpScale,metalness,roughness,envMapIntensity
  })
  return {
    metal:pbr(steel,.65,.53,.006,.85),
    plastic:pbr(grain('polymer'),.045,.64,.012,.32),
    wood:new T.MeshPhysicalMaterial({vertexColors:true,map:wood,bumpMap:wood,bumpScale:.0051,
      metalness:0,roughness:.53,clearcoat:.25,clearcoatRoughness:.41}),
    cloth:pbr(cloth,0,.91,.019,.27),
    leather:pbr(grain('leather'),0,.67,.016,.36),
    rubber:pbr(grain('rubber'),0,.81,.011,.25),
    camo:new T.MeshStandardMaterial({vertexColors:true,map:print,bumpMap:weave,bumpScale:.35,metalness:0,roughness:.94,envMapIntensity:.2}),
    glow:new T.MeshBasicMaterial({vertexColors:true})
  }
}
export class Factory extends Kit{
  add(geom,color,pos,rot,type='metal'){
    super.add(geom,color,pos,rot,type)
    const list=this.parts[type],attrs=list[list.length-1].attributes
    const pa=attrs.position.array,na=attrs.normal.array,ca=attrs.color.array,ua=attrs.uv.array
    const count=attrs.position.count
    const isMetal=type==='metal',isPlastic=type==='plastic'
    const coating=isMetal?1.49:isPlastic?1.1:1
    const f=type==='wood'?.047:isMetal?.069:type==='camo'?.039:.1
    for(let i=0,k=0,j=0;i<count;i++,k+=3,j+=2){
      const x=pa[k],y=pa[k+1],z=pa[k+2]
      const gSum=abs(na[k])+abs(na[k+1])+abs(na[k+2])-1
      const glint=gSum>0?Math.min(.082,gSum*.17):0
      let finish=0
      if(isMetal){const sv=sin(x*31+y*73+z*18),s2=sv*sv;finish=.37+.57*s2*s2}
      else if(isPlastic)finish=.15
      const wear=glint*finish*.77
      ca[k]=ca[k]*coating+wear
      ca[k+1]=ca[k+1]*coating+wear
      ca[k+2]=ca[k+2]*coating+wear
      ua[j]=(x+z*.62)*f
      ua[j+1]=(y-z*.83)*f
    }
  }
}
export function tag(group,copy,x,y,z,w,h,side='left',color='#c6c1ac'){
  tags(group,[[copy,x,y,z,w,h,side,color]])
}
// Pack all engravings on one weapon part into a single atlas & merged mesh.
const _tagMat=new T.Matrix4(),_tagRot=new T.Euler()
export function tags(group,items){
  if(!items.length)return
  const pad=8
  let totalH=pad
  const rows=items.map(it=>{
    const [copy,x,y,z,w,h,side='left',color='#c6c1ac']=it
    const rh=Math.max(52,Math.floor(512*h/w)),y0=totalH
    totalH+=rh+pad
    return {copy,x,y,z,w,h,side,color,rh,y0}
  })
  const map=canvas(512,totalH,(c,a)=>{
    c.textBaseline='middle';c.textAlign='center'
    for(const r of rows){
      c.font='bold '+(r.rh*.91)+'px Consolas,monospace'
      c.fillStyle=r.color
      c.fillText(r.copy,a*.5,r.y0+r.rh*.53,a)
      for(let i=0;i<1100;i++)c.clearRect(rnd()*a,r.y0+rnd()*r.rh,rnd()*1.8,rnd()*1.7)
    }
  })
  const geos=[]
  for(const r of rows){
    const g=new T.PlaneGeometry(r.w,r.h)
    const uv=g.attributes.uv,vTop=1-r.y0/totalH,vBot=1-(r.y0+r.rh)/totalH
    for(let i=0;i<uv.count;i++)uv.setY(i,uv.getY(i)>.5?vTop:vBot)
    if(r.side==='left')_tagRot.set(0,PI,0)
    else if(r.side==='back')_tagRot.set(0,-PI/2,0)
    else if(r.side==='top')_tagRot.set(-PI/2,0,PI/2)
    else _tagRot.set(0,0,0)
    _tagMat.makeRotationFromEuler(_tagRot)
    _tagMat.setPosition(r.x,r.y,r.z)
    g.applyMatrix4(_tagMat)
    geos.push(g)
  }
  const merged=geos.length>1?mergeGeometries(geos,false):geos[0]
  if(geos.length>1)for(const g of geos)g.dispose()
  const m=new T.Mesh(merged,new T.MeshStandardMaterial({
    map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,opacity:.82
  }))
  group.add(m)
}
export function fieldDome(){
  // Low-frequency outdoor reflection source for the close, independently
  // rendered arms camera. The thin overhead opening gives worn steel a rim.
  const m=canvas(512,256,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    for(const [p,col] of [[0,'#859abb'],[.27,'#dce7f9'],[.42,'#a3af95'],[.52,'#524a3a'],[1,'#211c17']])g.addColorStop(p,col)
    c.fillStyle=g;c.fillRect(0,0,w,h)
    for(let i=0;i<116;i++){
      c.fillStyle=i%3?'#303530b9':'#575642e1'
      c.fillRect(rnd()*w,60+rnd()*62,2+rnd()*20,30+rnd()*44)
    }
  })
  m.mapping=T.EquirectangularReflectionMapping
  return m
}
