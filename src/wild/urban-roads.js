// Surveyed blocks remain useful for sizing lots. Only the centre streets
// run through. Outer frontages stop at the quay, green and mill sidings.
export const districts=[
  {xs:[-218,-175,-130,-88,-54],zs:[-233,-190,-146,-104,-61],y:5,ring:5.8,exits:'ES',
    omit:[30,33,3],runs:[[-215,-57],[-215,-54],[-215,-57],[-230,-64],[-230,-61],[-230,-64]],
    edge:[[-215,-104],[-215,-230],[-88,-230],[-57,-190],[-57,-104],[-88,-64],[-175,-64],[-215,-104]]},
  {xs:[96,124,155,192,222],zs:[-147,-117,-85,-54,-25],y:19,ring:4.8,exits:'WS',
    omit:[0,3,32,33],runs:[[107.375,218.4],[96,220],[100,192],[-136,-30],[-145,-25],[-144,-54]],
    edge:[[100,-85],[96,-104],[124,-136],[155,-145],[192,-144],[218,-140],[220,-85],[192,-54],[155,-28],[124,-30],[100,-54],[100,-85]]},
  {xs:[103,129,158,184,213],zs:[154,179,207,233,260],y:19,ring:0,exits:'WN',
    omit:[3,33],runs:[[129,184],[103,184],[129,184],[179,233],[154,233],[179,233]],
    edge:[[107,159],[129,179]],siding:[[184,179],[210,202],[184,207]]},
  {xs:[390,418,446,474,502],zs:[16,44,72,100,128],y:35,ring:0,exits:'NESW',alpine:true,
    omit:[0,3,30,33],runs:[[394,474],[390,502],[418,498],[20,100],[16,128],[44,124]],
    edge:[[394,44],[391,43],[390,40],[391,37],[411,17],[414,16],[417,17],[418,20]],
    siding:[[474,124],[475,127],[478,128],[481,127],[501,107],[502,104],[501,101],[498,100]]}
]
const faded=0xc8c3ae,yellow=0xbca770
const {abs,max,min}=Math
// Signed setbacks for the cut-back lots, also used by forest and map.
export const portDistance=(x,z)=>max(abs(x+136)-82,abs(z+147)-86,(x-z-149)*.707,(x+z+146)*.707,(z-x-119)*.707)
export const creekDistance=(x,z)=>max(abs(x-159)-63,abs(z+86)-61,(-x-z-10)*.707,(z-x+149)*.707,(x+z-150)*.707)
export const millDistance=(x,z)=>max(abs(x-158)-55,abs(z-207)-53,(z-x-136)*.707,(x+z-451)*.707)
export const ridgeDistance=(x,z)=>max(abs(x-446)-56,abs(z-72)-56,(abs(x-446)+abs(z-72)-90)*.707)
export const townDistance=(x,z)=>min(portDistance(x,z),creekDistance(x,z),millDistance(x,z),ridgeDistance(x,z))
export function halfWidth(district,k){
  return k===2?3.58:district.y===5?3.14:2.55
}
function routeSegments(district){
  const {xs,zs,ring,runs,edge}=district
  const segments=[]
  const road=(horizontal,offset,width,start,end,k)=>{
    const half=width*.5
    segments.push({horizontal,width,half,start,end,sStart:start-half,sEnd:end+half,offset,k,
      x1:horizontal?start:offset,x2:horizontal?end:offset,
      z1:horizontal?offset:start,z2:horizontal?offset:end,
      elevation:.005})
  }
  for(const horizontal of [true,false]){
    const cross=horizontal?zs:xs
    for(let k=1;k<4;k++){
      road(horizontal,cross[k],2*halfWidth(district,k),...runs[(horizontal?0:3)+k-1],k)
    }
  }
  for(const path of [edge,district.siding??[]])for(let i=1;i<path.length;i++){
    const [x1,z1]=path[i-1],[x2,z2]=path[i],width=ring||4.7
    if(x1===x2)road(false,x1,width,min(z1,z2),max(z1,z2),0)
    else if(z1===z2)road(true,z1,width,min(x1,x2),max(x1,x2),0)
    else{
      const half=width*.5,dx=x2-x1,dz=z2-z1
      segments.push({x1,z1,x2,z2,width,half,half2:half*half,dx,dz,invLen2:1/(dx*dx+dz*dz),
        xMin:min(x1,x2)-half,xMax:max(x1,x2)+half,zMin:min(z1,z2)-half,zMax:max(z1,z2)+half,
        k:0,diagonal:true,elevation:.005})
    }
  }
  return segments
}
export const roads=districts.flatMap(d=>{
  d.segments=routeSegments(d)
  d.xMin=d.xs[0]-3.6;d.xMax=d.xs[4]+3.6
  d.zMin=d.zs[0]-3.6;d.zMax=d.zs[4]+3.6
  const mask=new Uint8Array(40)
  for(let i=0;i<d.omit.length;i++)mask[d.omit[i]]=1
  d.omitMask=mask
  return d.segments
})
export function settlementRoadOffset(x,z){
  for(let di=0;di<districts.length;di++){
    const d=districts[di]
    if(x<d.xMin||x>d.xMax||z<d.zMin||z>d.zMax)continue
    const {xs,zs,y,segments}=d
    let result=0
    for(let si=0;si<segments.length;si++){
      const s=segments[si]
      if(s.diagonal){
        if(x<s.xMin||x>s.xMax||z<s.zMin||z>s.zMax)continue
        const rx=x-s.x1,rz=z-s.z1
        let t=(rx*s.dx+rz*s.dz)*s.invLen2
        if(t<0)t=0;else if(t>1)t=1
        const px=rx-t*s.dx,pz=rz-t*s.dz
        if(px*px+pz*pz<s.half2)return s.elevation
        continue
      }
      const along=s.horizontal?x:z,side=s.horizontal?z:x
      if(along>=s.sStart&&along<=s.sEnd&&abs(side-s.offset)<s.half){
        if(s.elevation>result)result=s.elevation
      }
    }
    if(result||y!==5||portDistance(x,z)>0)return result
    // Lots left open to the trees have no slab.
    let ix=3,iz=3
    while(ix&&x<xs[ix])ix--
    while(iz&&z<zs[iz])iz--
    return d.omitMask[10*ix+iz]?0:.129
  }
  return 0
}

export function pave(streets,district){
  function paint(x,z,w,d,c){
    // A chipped leading edge breaks up the perfect crosswalk silhouette.
    streets.grid(3,1,1,c,(u,v,i,j)=>{
      const wear=.5+.46*Math.sin(73*x+z+i*24+j*5)
      return [x+(u-.5)*w+.018*wear,.009,z+(.5-v)*(d-.035*wear),.6+.49*wear,u*.37,v*.092]
    })
  }
  // Paving is part of the terrain. Only crosswalks, paint and access
  // covers are drawn here. Horizontal and vertical strips never stack.
  const {segments,y}=district,town=y!==5
  for(const s of segments){
    const {start,end,k,offset,width,horizontal}=s
    if(k===0)continue
    const w=width*.5
    streets.place(horizontal?0:offset,horizontal?offset:0,horizontal?0:3)
    const lines=segments.filter(a=>!a.diagonal&&horizontal!==a.horizontal&&a.offset>=start&&a.offset<=end&&offset>=a.start&&offset<=a.end).sort((a,b)=>a.offset-b.offset)
    const cuts=[{offset:start,width:0,border:true},...lines,{offset:end,width:0,border:true}]
    for(let i=0;i+1<cuts.length;i++){
      const a=cuts[i],b=cuts[i+1]
      const p=a.border?a.offset:a.offset+a.width*.5+(a.k?2.87:.36)
      const r=b.border?b.offset:b.offset-b.width*.5-(b.k?2.87:.36)
      if(r-p<1)continue
      const center=(p+r)*.5
      if(k===2){
        for(const side of [-1,1]){
          streets.flat(center,.009,side*3.02,r-p,.117,30,faded)
        }
        // Match the world-space phase of the highway's broken line.
        for(let j=Math.floor(p*.128);j<Math.ceil(r*.128);j++){
          const a=max(p,(j+.42)/.128),b=min(r,(j+1)/.128)
          if(b-a>.015)streets.flat((a+b)*.5,.009,0,b-a,.129,30,yellow)
        }
      }else if(!town){
        for(let u=p;u<r-2;u+=5.9)streets.flat(u+.99,.009,0,2,.074,30,faded)
      }
      if((!town||k===2)&&r-p>4){
        const crossings=[]
        if(a.k)crossings.push(p-1.47)
        if(b.k)crossings.push(r+1.47)
        for(const at of crossings){
          for(let v=-w+.7;v<w-.3;v+=.84)paint(at,v,1.59,.379,faded)
        }
      }
      if(!town||k===1){
        streets.flat(center,.007,-1.42,.72,.72,31)
        const side=w-.368
        streets.flat(center+.89,.008,side,.812,.383,30,0x2f302b)
        for(let j=-5;j<=5;j++)streets.flat(center+.89+j*.071,.011,side,.032,.342,30,0x79776a)
        for(const s of [-1,1])streets.flat(center+.89,.011,side+s*.174,.811,.036,30,0x898276)
      }
    }
  }
}
