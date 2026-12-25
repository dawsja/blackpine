// Build the two heads from MakeHuman's CC0 HM08 topology and morph targets.
// Download instructions and identifiers in src/wild/models/operators.md.
// Only the two facial UV regions and head/neck geometry ship with the game.
import {MeshoptSimplifier} from 'three/addons/libs/meshopt_simplifier.module.js'
import {deflateSync} from 'node:zlib'
import {chromium} from 'playwright'
import {smooth,lerp,clamp} from '../src/wild/land.js'
import fs from 'node:fs'
import os from 'node:os'
const cache=os.tmpdir()+'/pineOperators/'
fs.mkdirSync(cache,{recursive:true})
const rev='a8bc2d54ff0ac92e78ff71431b1023eda42bf482'
const url='https://raw.githubusercontent.com/makehumancommunity/makehuman/'+rev+'/makehuman/data/'
async function get(path){
  const to=cache+path.split('/').pop()
  if(fs.existsSync(to))return
  const r=await fetch(url+path)
  if(!r.ok)throw Error(path)
  fs.writeFileSync(to,await r.text())
}
await get('3dobjs/base.obj')
for(const look of ['male','female'])await Promise.all(['caucasian','asian','african','universal'].map(k=>
  get('targets/macrodetails/'+k+'-'+look+'-young'+(k==='universal'?'-averagemuscle-averageweight':'')+'.target')))
const read=f=>fs.readFileSync(cache+f,'utf8').split(/\r?\n/)
const base=[],uv=[],faces=[],joints={}
let group
for(const l of read('base.obj')){
 const [tag,...a]=l.trim().split(/\s+/)
 if(tag==='v')base.push(a.map(Number))
 if(tag==='vt')uv.push(a.map(Number))
 if(tag==='g')group=a[0]
 if(tag==='f'){
   const f=a.map(s=>s.split('/').map(n=>n-1))
   if(group==='body')faces.push(f)
   if(group?.startsWith('joint-'))for(const [i] of f)(joints[group]??=new Set()).add(i)
 }
}
const avg=(arr)=>arr[0].map((_,i)=>arr.reduce((sum,t)=>sum+t[i],0)/arr.length)
function sculpt(look){
 const p=base.map(v=>v.slice())
 function morph(name,t){for(const l of read(name+'.target'))if(/^\d/.test(l)){
  const [i,...off]=l.trim().split(/\s+/).map(Number)
  off.forEach((x,j)=>p[i][j]+=x*t)
 }}
 const man=look==='male'
 morph('caucasian-'+look+'-young',man?.84:.68)
 morph('asian-'+look+'-young',man?.08:.24)
 morph('african-'+look+'-young',.08)
 morph('universal-'+look+'-young-averagemuscle-averageweight',1)
 const joint=n=>avg([...joints['joint-'+n]].map(i=>p[i]))
 const [x,y,z]=joint('l-eye')
 // Shape the brow, zygoma, nasal bridge, mental eminence and jaw separately.
 // Work in millimetres relative to the eye joint before seating the neck.
 const q=p.map(([a,b,c])=>{
   const X=a*100,Y=(b-y)*100,Z=(c-z)*100,u=Math.abs(X)
   const g=(xx,yy,w,h)=>Math.exp(-(((u-xx)/w)**2+((Y-yy)/h)**2))*smooth(-42,5,Z)
   const orbit=g(30,0,21,15),cheek=g(40,-23,26,18),arch=g(24,14,26,9),tip=g(0,-32,14,15)
   const jaw=g(44,-68,32,29),chin=g(0,-96,27,16),out=Math.sign(X)
   const neck=smooth(-92,-174,Y),back=smooth(0,-142,Z)*(1-neck)
   const half=man?1:.99
   let x=X*half+out*(orbit*(man?1.5:2.3)+cheek*(man?1.7:2.8)+jaw*(man?3.4:1.3)+chin*(man?1.3:-.4))
   let y1=Y*(Y>0?1.025:man?.97:1.035)+orbit*(man?1.6:.4)+tip*(man?.6:-1.6)+arch*(man?-.8:1.2)
   let z1=Z+(man?67:61)+back*(man?5:-1)+cheek*(man?1.7:2.4)+arch*(man?1.1:-1.6)+tip*(man?1.9:-.8)+chin*(man?1.5:-.5)
   // The collar closes over the neck, avoiding a second set of bare shoulders.
   const k=clamp((Y+102)/-100)
   z1+=neck*(man?6:11)
   const radius=Math.hypot(x,z1+25+15*k),tight=Math.min(1,(man?62:50)/Math.max(1,radius))
   const taper=lerp(1,tight,smooth(-88,-162,Y))
   return [x*taper,y1,(z1+25+15*k)*taper-25-15*k]
 })
 return {p:q,joint,center:[x*100,y*100,z*100]}
}

// One Catmull-Clark pass with face-varying UVs at atlas seams.
function subdivide(pos,F){
 const verts=pos.map(()=>({edges:[],faces:[]})),edges=new Map(),out=[]
 const rows=F.map(face=>{
   const ids=face.map(([i])=>i),m=pos.push(avg(ids.map(i=>pos[i])))-1
   const edge=ids.map((a,i)=>{
     const b=ids[(i+1)%4],id=Math.min(a,b)*65536+Math.max(a,b)
     if(!edges.has(id)){
       const mid=avg([pos[a],pos[b]]),e={a,b,mid,id:pos.push(mid)-1,faces:[]}
       edges.set(id,e);verts[a].edges.push(e);verts[b].edges.push(e)
     }
     verts[a].faces.push(pos[m])
     const e=edges.get(id);e.faces.push(pos[m]);return e
   })
   return {face,m,edge}
 })
 for(const e of edges.values())if(e.faces.length===2)pos[e.id]=avg([pos[e.a],pos[e.b],...e.faces])
 verts.forEach(({edges,faces},i)=>{
   const n=edges.length
   if(n!==faces.length||!n)return
   const F=avg(faces),E=avg(edges.map(e=>e.mid))
   pos[i]=pos[i].map((v,j)=>(F[j]+2*E[j]+(n-3)*v)/n)
 })
 for(const {face,m,edge} of rows){
   const c=avg(face.map(([i,t])=>uv[t]))
   const mid=face.map(([,t],i)=>avg([uv[t],uv[face[(i+1)%4][1]]]))
   for(let i=0;i<4;i++){
     const prev=(i+3)%4,[v,t]=face[i]
     out.push([[v,uv[t]],[edge[i].id,mid[i]],[m,c],[edge[prev].id,mid[prev]]])
   }
 }
 return out
}
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d]
const unit=v=>{const r=Math.hypot(...v)||1;return v.map(x=>x/r)}
const dot=(v,n)=>v[0]*n[0]+v[1]*n[1]+v[2]*n[2]
// Integrate cosine-weighted visibility over evenly spaced directions. Each
// orthographic depth buffer contributes to both the folds and the cavities.
function shadows(points,triangles,no){
 const shade=points.map(()=>[0,0]),n=448,depth=new Float32Array(n*n)
 const img=points.map(()=>[0,0,0])
 for(let j=0;j<72;j++){
   const t=j*2.399963,z=(j+.5)/36-1,r=Math.sqrt(1-z*z)
   const d=[Math.cos(t)*r,z,Math.sin(t)*r],u=unit(cross(d,[0,1,0])),v=cross(d,u)
   depth.fill(-Infinity)
   points.forEach((p,i)=>{img[i][0]=dot(p,u)+224;img[i][1]=dot(p,v)+224;img[i][2]=dot(p,d)})
   for(const face of triangles){
     const [a,b,c]=face,[x,y,w]=img[a],[X,Y,W]=img[b],[l,m,h]=img[c]
     const dx=X-x,dy=Y-y,ex=l-x,ey=m-y,k=1/(dx*ey-dy*ex)
     if(!Number.isFinite(k))continue
     const lo=Math.ceil(Math.min(x,X,l)),hi=Math.max(x,X,l),bottom=Math.ceil(Math.min(y,Y,m)),top=Math.max(y,Y,m)
     for(let sy=bottom;sy<=top;sy++)for(let sx=lo;sx<=hi;sx++){
       const s=((sx-x)*ey-(sy-y)*ex)*k,t=(dx*(sy-y)-dy*(sx-x))*k
       if(s<0||t<0||s+t>1)continue
       const i=sx+n*sy
       depth[i]=Math.max(depth[i],w+s*(W-w)+t*(h-w))
     }
   }
   for(let i=0;i<points.length;i++){
     const k=dot(no[i],d)
     if(k<=0)continue
     const [x,y,w]=img[i],delta=depth[Math.round(x)+n*Math.round(y)]-w
     shade[i][0]+=k*(1-smooth(1,2,delta)*.95);shade[i][1]+=k
   }
 }
 return shade.map(([s,n])=>clamp(s/(n||1),.08,1))
}

// The outer eyelid loop supplies the lash roots and the moving lid boundary.
const upper=[6847,6844,6841,6838,6785,6784,6790,6793,6796,6799,6802]
const lower=[6856,6837,6834,6831,6828,6825,6820,6817,6814,6811,6808]
const flat=a=>a.flat()
const compact=b=>deflateSync(b,{level:9}).toString('base64')
function build(look){
 const {p}=sculpt(look)
 const mask=faces.filter(f=>f.every(([i])=>p[i][1]>-215&&Math.abs(base[i][0])<1.2))
 const cells=subdivide(p,mask)
 const ids=[...new Set(flat(cells).map(([v])=>v))],points=ids.map(i=>p[i]),map=new Map(ids.map((id,i)=>[id,i]))
 const indices=[],triangles=[],vertices=[],lookup=new Map(),no=points.map(()=>[0,0,0])
 for(const cell of cells){
   const rows=cell.map(([v,[u,w]])=>{
     const i=map.get(v),key=i+'_'+Math.round(u*8192)+'_'+Math.round(w*8192)
     if(!lookup.has(key))lookup.set(key,vertices.push([i,u,w])-1)
     return lookup.get(key)
   })
   for(const t of [[0,1,2],[0,2,3]]){
     const tri=t.map(k=>rows[k]),abc=tri.map(j=>vertices[j][0]),[a,b,c]=abc.map(i=>points[i])
     const q=unit(cross(sub(b,a),sub(c,a)))
     for(const j of abc)for(let k=0;k<3;k++)no[j][k]+=q[k]
     triangles.push(abc);indices.push(...tri)
   }
 }
 const normals=no.map(unit),ao=shadows(points,triangles,normals)
 const positions=Float32Array.from(vertices.flatMap(([i])=>points[i]))
 const far=MeshoptSimplifier.simplify(Uint32Array.from(indices),positions,3,2400,.075)[0]
 // Sixteen bytes per vertex. Space in 1/100 mm, texture in 1/65535 units.
 const data=Buffer.alloc(vertices.length*16)
 vertices.forEach(([i,u,w],j)=>{
   const offset=j*16
   for(let k=0;k<3;k++){
     data.writeInt16LE(Math.round(points[i][k]*100),offset+2*k)
     data.writeInt8(Math.round(normals[i][k]*127),offset+6+k)
   }
   data.writeUInt8(Math.round(255*ao[i]),offset+9)
   data.writeUInt16LE(Math.round(65535*u),offset+10)
   data.writeUInt16LE(Math.round(65535*w),offset+12)
 })
 const lashes=[upper,lower].map(list=>list.map(i=>p[i].map(k=>Math.round(k*100))))
 const pack=list=>compact(Buffer.from(new Uint16Array(list).buffer))
 console.log(look,vertices.length,indices.length/3,far.length/3)
 return {data:compact(data),full:pack(indices),far:pack(far),lashes}
}
await MeshoptSimplifier.ready
const heads={male:build('male'),female:build('female')}
fs.writeFileSync('src/wild/models/operators.json',JSON.stringify(heads)+'\n')
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage()
 const urls=['toigo_light_skin_male_bronze/young_lightskinned_male_diffuse_Bronze.png','onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png'].map(path=>fs.readFileSync(cache+'skins/'+path,'base64'))
 const bytes=await page.evaluate(async data=>{
   const c=document.createElement('canvas');c.width=c.height=1536
   const ctx=c.getContext('2d')
   for(let i=0;i<2;i++){
     const pic=new Image()
     pic.src='data:image/png;base64,'+data[i];await pic.decode()
     ctx.drawImage(pic,.6*pic.width,.15*pic.height,.4*pic.width,.72*pic.height,768*i,0,768,1536)
   }
   return c.toDataURL('image/webp',.94).split(',')[1]
 },urls)
 fs.writeFileSync('src/wild/textures/operators.webp',Buffer.from(bytes,'base64'))
}finally{await browser.close()}
