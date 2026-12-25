import * as T from 'three'

// The top half holds eight seamless surfaces. Below it are individual
// window bays, appliance panels, doors and a strip of hand-lettered signs.
const scale=[2.15,4.4,6.7,3.35,3,2.9,3.4,4.8]
const charts=Array.from({length:76},(_,i)=>{
  // Separate translucent atlas used on the weathering batch.
  if(i>=60)return [(i%4)*.25+.001,1-Math.floor((i-56)/4)*.25+.001,.248,.248]
  let v=i
  if(i>=40)v=Math.floor((i-40)/4)+35
  const w=i<8?1024:512,h=i>=40?128:w
  let x=v<8?v%4*1024:(v-8)%8*512
  let y=v<8?Math.floor(v/4)*1024:2048+Math.floor((v-8)/8)*512
  if(i>=40)y+=(i-40)%4*128
  const margin=i<8?1.4:i>=40?5:4
  return [(x+margin)/4096,1-(y+h-margin)/4096,(w-2*margin)/4096,(h-2*margin)/4096]
})
// Charts below 60 retain the district layout, 60–75 are decay overlays.
// The new patches occupy redundant storefront and door slots.
export const finishId={bark:22,pine:23,rings:76,cloth:77,rug:78,plaid:79,rust:80,glass:81,
  print:82,diesel:83,ranger:84,warning:85,plate:86}
for(const [x,y] of [[0,3072],[256,3072],[0,3328],[256,3328],[512,3072],[768,3072],[768,3328]])
  charts.push([(x+4)/4096,1-(y+252)/4096,248/4096,248/4096])
for(let i=0;i<4;i++)charts.push([516/4096,1-(3389+i*64)/4096,248/4096,58/4096])
// Four redundant window variants are now salt-streaked decking and
// enamel signs. Keep the old indices valid for randomly selected panes.
finishId.deck=charts.push(charts[19])-1
charts[19]=charts[17];charts[14]=charts[12];charts[15]=charts[13]
charts[10]=charts[8]
for(const [i,id] of ['shirley','wren','pnw','sound','fuel','coastGuard','trawl','yacht'].entries()){
  finishId[id]=charts.push([1028/4096,1-(2109+i*64)/4096,504/4096,58/4096])-1
}
for(const [i,id] of ['tickets','ring','chowder','arcade','bait','pier','guard','tackle',
  'market','clinic','diner','motel','mill','scales','memorial','general'].entries()){
  finishId[id]=charts.push([(3076+(i>>3)*512)/4096,1-(2109+(i%8)*64)/4096,504/4096,58/4096])-1
}
const palette=new Map()
const color=c=>{
  if(!palette.has(c))palette.set(c,new T.Color(c))
  return palette.get(c)
}
export function masonry(){
  const pos=[],uv=[],col=[],main=[],detail=[]
  let tri=main,hdr=false
  function nearby(fn){
    const prior=tri
    tri=detail;fn();tri=prior
  }
  let cx=0,cz=0,a=1,b=0,base=0
  function place(x,z,q=0,y=0){
    cx=x;cz=z;base=y
    if(Number.isInteger(q)){a=[1,0,-1,0][q&3];b=[0,1,0,-1][q&3]}
    else{a=Math.cos(q*Math.PI/2);b=Math.sin(q*Math.PI/2)}
  }
  function vertex(x,y,z,c,l){
    pos.push(cx+a*x+b*z,y+base,cz-b*x+a*z)
    if(c.r>1||c.g>1||c.b>1)hdr=true
    col.push(c.r*l,c.g*l,c.b*l)
  }
  function panel(p,q,r,s,mat,c,shade=1,bright=1,tx=1,ty=1){
    const k=pos.length/3,[u,v,w,h]=charts[mat],t=color(c)
    vertex(p[0],p[1],p[2],t,shade);vertex(q[0],q[1],q[2],t,shade)
    vertex(r[0],r[1],r[2],t,bright);vertex(s[0],s[1],s[2],t,bright)
    uv.push(u,v,u+w*tx,v,u+w*tx,v+h*ty,u,v+h*ty)
    tri.push(k,k+1,k+2,k,k+2,k+3)
  }
  // Indexed cloth, curved mouldings and lathed parts. The callback may
  // supply baked contact shading and custom UVs in chart-local coordinates.
  function grid(nx,ny,m,c,point,reverse=false){
    const [u,v,w,h]=charts[m],t=color(c),stride=nx+1
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const [x,y,z,l=1,du=i/nx,dv=j/ny]=point(i/nx,j/ny,i,j)
      const k=pos.length/3
      vertex(x,y,z,t,l)
      uv.push(u+w*du,v+h*dv)
      if(i&&j){
        const a=k-stride-1
        if(reverse)tri.push(a,k,a+1,a,k-1,k)
        else tri.push(a,a+1,k,a,k,k-1)
      }
    }
  }
  function face(points,m,c,reverse=false){
    const [u,v,w,h]=charts[m],t=color(c),k=pos.length/3
    for(let i=0;i<points.length;i++){
      const [x,y,z,s=.5,r=.5,l=1]=points[i]
      vertex(x,y,z,t,l);uv.push(u+w*s,v+h*r)
      if(i>1)tri.push(k,k+i-(reverse?0:1),k+i-(reverse?1:0))
    }
  }
  function octagon(x,y,z,r,m,c){
    // Use one radial fan rather than alpha-cutting a rectangular sheet.
    // Both the contact surface and its shadow follow the eight flat edges.
    const rim=[],tau=Math.PI*2,outer=r/Math.cos(tau/16)
    for(let i=0;i<8;i++){
      const angle=tau*(i+.5)/8
      rim.push([outer*Math.cos(angle),outer*Math.sin(angle)])
    }
    for(const side of [1,-1]){
      const offset=pos.length/3,[u,v,w,h]=charts[side>0?m:30]
      const tone=color(side>0?c:0x676b65)
      for(const [dx,dy] of rim){
        vertex(x+dx,y+dy,z+.014*side,tone,1)
        uv.push(u+w*(.5+dx/(2*r)),v+h*(.5+dy/(2*r)))
      }
      for(let i=1;i<7;i++){
        if(side>0)tri.push(offset,offset+i,offset+i+1)
        else tri.push(offset,offset+i+1,offset+i)
      }
    }
    for(let i=0;i<8;i++){
      const [ax,ay]=rim[i],[bx,by]=rim[(i+1)%8]
      panel([x+ax,y+ay,z-.014],[x+bx,y+by,z-.014],[x+bx,y+by,z+.014],[x+ax,y+ay,z+.014],30,0xa9aba4)
    }
  }
  // Reuse photographed materials at a consistent world scale. Unlike
  // repeating an entire chart, this allows all bays to share one draw.
  function plane(p,d,e,w,h,m,c,lo=1,hi=1){
    const unit=scale[m]||Infinity
    const nx=Math.max(1,Math.round(w/unit)),ny=Math.max(1,Math.round(h/unit))
    function at(i,j){
      const u=i/nx,v=j/ny
      return [p[0]+d[0]*u+e[0]*v,p[1]+d[1]*u+e[1]*v,p[2]+d[2]*u+e[2]*v]
    }
    for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
      panel(at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1),m,c,
        lo+(hi-lo)*j/ny,lo+(hi-lo)*(j+1)/ny,
        scale[m]?Math.min(1,w/(nx*unit)):1,scale[m]?Math.min(1,h/(ny*unit)):1)
    }
  }
  function wall(x,y,z,w,h,m,c=0xffffff,lo=1,hi=1){
    plane([x-w/2,y,z],[w,0,0],[0,h,0],w,h,m,c,lo,hi)
  }
  function flat(x,y,z,w,d,m,c=0xffffff){
    plane([x-w/2,y,z+d/2],[w,0,0],[0,0,-d],w,d,m,c)
  }
  // Most of the district is small, untiled joinery. Write a face directly
  // into the shared buffers without allocating four vectors and a plane.
  function quad(x,y,z,dx,dz,h,depth,m,t,lo,tx=1,ty=1){
    const chart=charts[m],k=pos.length/3,u=chart[0],v=chart[1],r=u+chart[2]*tx,b=v+chart[3]*ty
    vertex(x,y,z,t,lo);vertex(x+dx,y,z+dz,t,lo)
    vertex(x+dx,y+h,z+dz+depth,t,1);vertex(x,y+h,z+depth,t,1)
    uv.push(u,v,r,v,r,b,u,b)
    tri.push(k,k+1,k+2,k,k+2,k+3)
  }
  function box(x,y,z,w,h,d,c,m=30,roof=m,lo=.73){
    const l=x-w/2,r=l+w,f=z+d/2,t=f-d
    if(m!==finishId.pine&&roof===m&&(!scale[m]||Math.max(w,h,d)<=scale[m])){
      const t0=color(c),unit=scale[m],u=unit?w/unit:1,v=unit?h/unit:1,q=unit?d/unit:1
      quad(l,y,f,w,0,h,0,m,t0,lo,u,v);quad(r,y,t,-w,0,h,0,m,t0,lo,u,v)
      quad(r,y,f,0,-d,h,0,m,t0,lo,q,v);quad(l,y,t,0,d,h,0,m,t0,lo,q,v)
      quad(l,y+h,f,w,0,0,-d,m,t0,1,u,q)
      if(y>.29)quad(l,y,t,w,0,0,d,m,t0,.54,u,q)
      return
    }
    // Run grain along the longest dimension of each cut, with varied
    // offsets for adjacent boards. Keep the UVs inside one chart.
    if(m===finishId.pine){
      const phase=Math.abs(x*7.37+y*3.81+z*4.56)%1
      function board(p,q,r,s,dx,dy,bottom=lo){
        const turn=dy>dx,sw=Math.min(.99,Math.max(dx,dy)*.57),sh=Math.min(.98,Math.min(dx,dy)*.72)
        const u=phase*(1-sw),v=(1-phase)*(1-sh)
        const [a,b,e,g]=charts[m],k=pos.length/3,tone=color(c)
        vertex(...p,tone,bottom);vertex(...q,tone,bottom);vertex(...r,tone,1);vertex(...s,tone,1)
        const u0=a+u*e,u1=u0+sw*e,v0=b+v*g,v1=v0+sh*g
        if(turn)uv.push(u0,v1,u0,v0,u1,v0,u1,v1)
        else uv.push(u0,v0,u1,v0,u1,v1,u0,v1)
        tri.push(k,k+1,k+2,k,k+2,k+3)
      }
      const o=y+h
      board([l,y,f],[r,y,f],[r,o,f],[l,o,f],w,h)
      board([r,y,t],[l,y,t],[l,o,t],[r,o,t],w,h)
      board([r,y,f],[r,y,t],[r,o,t],[r,o,f],d,h)
      board([l,y,t],[l,y,f],[l,o,f],[l,o,t],d,h)
      board([l,o,f],[r,o,f],[r,o,t],[l,o,t],w,d,.96)
      if(y>.18)panel([l,y,t],[r,y,t],[r,y,f],[l,y,f],m,c,.49,.49)
      return
    }
    wall(x,y,f,w,h,m,c,lo)
    plane([r,y,t],[-w,0,0],[0,h,0],w,h,m,c,lo)
    plane([r,y,f],[0,0,-d],[0,h,0],d,h,m,c,lo)
    plane([l,y,t],[0,0,d],[0,h,0],d,h,m,c,lo)
    flat(x,y+h,z,w,d,roof,c)
    if(y>.29)panel([l,y,t],[r,y,t],[r,y,f],[l,y,f],30,c,.45,.45)
  }
  function pipe(start,end,r,c,n=6,r2=r,m=30){
    const v=new T.Vector3(...end).sub(new T.Vector3(...start)).normalize()
    const u=new T.Vector3(1,0,0)
    if(Math.abs(v.x)>.91)u.set(0,0,1)
    u.cross(v).normalize()
    const w=new T.Vector3().crossVectors(v,u)
    function ring(p,j,radius){
      const ang=2*Math.PI*j/n,s=Math.cos(ang)*radius,t=Math.sin(ang)*radius
      return [p[0]+u.x*s+w.x*t,p[1]+u.y*s+w.y*t,p[2]+u.z*s+w.z*t]
    }
    const cap=r>.11?[]:null
    for(let j=0;j<n;j++){
      const p=ring(start,j,r),q=ring(start,j+1,r),s=ring(end,j,r2),t=ring(end,j+1,r2)
      panel(p,q,t,s,m,c,.77,1)
      if(cap)cap.push([...s,.5+.48*Math.cos(2*Math.PI*j/n),.5+.48*Math.sin(2*Math.PI*j/n)])
    }
    if(cap)face(cap,m,c)
  }
  function finish(group,mat,name,cast=true){
    if(!pos.length)return
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    // Keep positions at full precision for the ballistic trace. Normalized
    // UVs retain 16 sub-texel steps on the 4K atlas. Lamp colours exceed 1.
    if(hdr)geo.setAttribute('color',new T.Float32BufferAttribute(col,3))
    else{
      const rgb=new Uint8Array(col.length)
      for(let i=0;i<col.length;i++)rgb[i]=Math.min(255,col[i]*255+.5)
      geo.setAttribute('color',new T.BufferAttribute(rgb,3,true))
    }
    const tex=new Uint16Array(uv.length)
    for(let i=0;i<uv.length;i++)tex[i]=Math.min(65535,Math.max(0,uv[i]*65535+.5))
    geo.setAttribute('uv',new T.BufferAttribute(tex,2,true))
    const count=main.length
    for(let i=0;i<detail.length;i++)main.push(detail[i])
    geo.userData.farCount=count
    geo.setIndex(main)
    shadeGeometry(geo)
    const mesh=new T.Mesh(geo,mat)
    mesh.name=name;mesh.castShadow=cast;mesh.receiveShadow=true
    mesh.matrixAutoUpdate=false
    group.add(mesh)
    return mesh
  }
  return {place,nearby,grid,face,box,pipe,plane,panel,wall,flat,octagon,finish}
}

// Flat panels have independent vertices, and the cloth grids share theirs.
// Accumulate area-weighted normals before packing each normal.
function shadeGeometry(g){
  const p=g.attributes.position.array,ix=g.index.array,n=new Float32Array(p.length)
  for(let i=0;i<ix.length;i+=3){
    const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
    const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
    n[a]+=nx;n[a+1]+=ny;n[a+2]+=nz
    n[b]+=nx;n[b+1]+=ny;n[b+2]+=nz
    n[c]+=nx;n[c+1]+=ny;n[c+2]+=nz
  }
  const normal=new Int8Array(p.length)
  for(let i=0;i<n.length;i+=3){
    const x=n[i],y=n[i+1],z=n[i+2],d=1/(Math.sqrt(x*x+y*y+z*z)||1)
    normal[i]=Math.round(x*d*127);normal[i+1]=Math.round(y*d*127);normal[i+2]=Math.round(z*d*127)
  }
  g.setAttribute('normal',new T.BufferAttribute(normal,3,true))
  g.computeBoundingSphere()
}
