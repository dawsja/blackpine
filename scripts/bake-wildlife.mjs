// Offline asset build. Reuse the full-resolution wildlife study as the source
// of the sculpt, colour, occlusion and comb direction, in a neutral bind pose.
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {MeshoptSimplifier as M} from 'three/addons/libs/meshopt_simplifier.module.js'
import {animal} from '../qa/wildlife/wildlife.js'
const html=readFileSync('qa/wildlife/Blackpine-Wildlife.html','utf8')
const tmp=mkdtempSync(join(tmpdir(),'bp-paws-'))
execFileSync(process.execPath,['make.mjs',tmp,'--split'],{cwd:'qa/wildlife',stdio:'inherit'})
await M.ready
const round=Math.round,byte=v=>Math.min(255,Math.max(0,round(v*255)))
function bake(group,far){
  const tris=[],points=[]
  for(const mesh of group.children){
    const g=mesh.geometry,{flow,part}=g.userData,idx=g.index.array,n=idx.length/3
    if(far&&n<=2200&&part!==5&&part!==4&&part!==7)continue
    const goal=part===7?162:part===1?300:part===2||part===3?710:part===4?200:part===5?290:
      n>20000?14600:n>=2800?504:n>=2000?43:n>=500?110:n>=100?40:14
    const {position,normal,color}=g.attributes
    const [sub]=M.simplifyWithAttributes(idx,position.array,3,normal.array,3,[.003,.003,.003],
      null,3*Math.min(n,Math.floor(far?goal*.145:goal)),.5)
    if(!sub.length)continue
    const [map,count]=M.compactMesh(sub)
    const off=points.length
    for(const ix of sub)tris.push(ix+off)
    for(let j=0;j<map.length;j++){
      if(map[j]>=count)continue
      const p=Buffer.alloc(18)
      for(let k=0;k<3;k++){
        p.writeInt16LE(round(position.array[3*j+k]*180),2*k)
        p.writeInt8(round(127*normal.array[3*j+k]),k+6)
        p[k+9]=byte(Math.sqrt(color.array[3*j+k]))
        if(flow)p.writeInt8(round(Math.min(127,Math.max(-127,flow[j*5+k]*62))),k+13)
      }
      p[12]=part
      if(flow){p[16]=Math.min(255,round(flow[j*5+3]*70));p[17]=byte(flow[j*5+4])}
      points[off+map[j]]=p
    }
  }
  if(points.length>65535)throw Error('Mesh overflows 16 bit indices')
  const index=Buffer.from(Uint16Array.from(tris).buffer)
  console.log(group.name,far?'distance':'near',points.length,tris.length/3)
  const header=Buffer.alloc(8)
  header.writeUInt32LE(points.length);header.writeUInt32LE(tris.length,4)
  return Buffer.concat([header,...points,index])
}
const meshes=[]
for(const name of ['buck','rabbit']){
  const packed=name==='rabbit'?readFileSync(join(tmp,'rabbit.gz'),'base64'):html.split('id="'+name+'">')[1].split('<')[0]
  const group=await animal(name==='buck',null,0,packed)
  meshes.push(bake(group,false),bake(group,true))
}
const bytes=gzipSync(Buffer.concat(meshes),{level:9})
writeFileSync('src/wild/models/wildlife.bin',bytes)
console.log('Packed bytes',bytes.length)

