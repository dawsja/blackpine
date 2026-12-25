import {solid,egg,march,slope,settle,smooth,clamp,lerp} from './survivor-sculpt.js'
import {gridNormals,lying,strand,knit} from './survivor-sew.js'
import {faceOf,beardMask,lashRoot,lidWeight,browLine,hairLine,capLine,swap} from './survivor-head.js'
import {plans,bones} from './survivor-frame.js'

// Everything that grows or sits on the two heads: brows, lashes, his short
// beard under a rolled watch cap, her hair pulled back into a bun.
const {sin,cos,abs,exp,max,min,PI,hypot,sqrt,atan2}=Math
const tau=2*PI
const tint={male:[.07,.045,.028],female:[.1,.05,.025]}

// The same numbers on every machine, so a face never changes between runs.
function dice(seed){let s=seed;return ()=>{s=(s*16807)%2147483647;return s/2147483647}}
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k]
const unit=a=>{const l=hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l]}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]

export function hair(shop,look,fine=true,{masked=false}={}){
  if(masked&&!fine)return shop.index.length
  const D=n=>fine?n:Math.max(4,Math.round(n*.34))
  const [ox,oy,oz]=plans[look].eye,f=faceOf(look),man=look==='male',base=tint[look]
  const place=p=>[p[0]+ox,p[1]+oy,p[2]+oz]
  // One hair: a narrow blade along its points, facing away from the skin.
  function blade(points,n,wide,colour,bone=bones.head,ao=1,seed=0,root=1){
    const last=points.length-1
    let a=-1,b=-1
    for(let i=0;i<=last;i++){
      const along=unit(add(points[min(last,i+1)],points[max(0,i-1)],-1)),side=unit(cross(along,n)),w=wide*(1-(i/last)**1.6)*(i?1:root)*.5
      const no=unit(add(n,along,-dot(n,along))),run=lying(along),shade=ao*lerp(.55,1,i/last),v=i/last
      if(i===last){
        const t=shop.vertex(place(points[i]),no,bone,colour,strand,shade,1,.15,seed,v,run)
        shop.face(a,b,t)
        return
      }
      const c=shop.vertex(place(add(points[i],side,-w)),no,bone,colour,strand,shade,1,.15,seed,v,run)
      const d=shop.vertex(place(add(points[i],side,w)),no,bone,colour,strand,shade,1,.15,seed+.08,v,run)
      if(i){shop.face(a,b,c);shop.face(b,d,c)}
      a=c;b=d
    }
  }
  // Her bun sits high on the back of the head, so it shows from the front.
  const bun=[0,.0985,-.079],c0=[0,.022,-.012]
  const vary=(r,k=.35)=>{const s=1-k+2*k*r();return base.map(c=>c*s)}

  if(!masked){
    if(man)cap();else tied()
  }
  // From here on only fine strands, which are left out at a distance.
  const from=shop.mark()[1]
  if(!fine)return from
  const left=shop.mark()
  brows();lashes()
  shop.mirror(...left,swap)
  if(!masked){
    if(man){beard();stubble()}else wisps()
  }
  return from

  function brows(){
    const r=dice(man?77:191),n=man?300:210
    for(let i=0;i<n;i++){
      const t=(i+r())/n,[x,y,h]=browLine(look,t),o=(r()+r()-1)*.55
      const p=march(f,[x+(r()-.5)*.0012,y+o*h,.03],[0,0,1],.09),q=slope(f,p)
      // Hairs stand up at the nose, then lie down and outwards, and from the
      // peak on the upper ones point down.
      const up=lerp(man?1.1:.85,-.38,smooth(0,.55,t))-o*1.1*smooth(.25,.7,t)+(r()-.5)*.45
      let d=[cos(up),sin(up),0];d=unit(add(d,q,-dot(d,q)))
      const l=(man?.0092:.0074)*lerp(.75,1,r())*lerp(1,.72,smooth(.7,1,t))
      const a=add(p,q,-.0002),b=add(add(p,d,l*.5),q,.0011),c=add(add(p,d,l),q,.0004+.0004*r())
      blade([a,b,c],unit(add(q,d,.2)),man?.00048:.0004,vary(r).map((e,i)=>e*1.25+[.02,.013,.008][i]),bones.head,.95,r()*50)
    }
  }
  function lashes(){
    const r=dice(man?13:29)
    const n=man?46:58
    for(const up of [true,false])for(let i=0;i<(up?n:n*.6);i++){
      const t=(i+.5+(r()-.5)*.6)/(up?n:n*.6),a=up?.06+t*2.75:tau-.12-t*2.5,out=smooth(2.2,.4,up?a:tau-a)
      const long=(up?man?.0058:.0094:man?.0028:.0036)*lerp(.72,1,r())*lerp(.62,1,smooth(0,.35,t)*0+out),s=up?1:-1
      const o=lashRoot(look,up,.94-.84*t),lean=(cos(a)*.55+(r()-.5)*.22)
      const p1=[o[0]+lean*long*.35,o[1]+s*long*(up?.02:.16),o[2]+long*.5],p2=[o[0]+lean*long*.8,o[1]+s*long*(up?.42:.42),o[2]+long*.82]
      const amount=lidWeight(look,...o)
      blade([o,p1,p2],[0,up?.5:-.4,.8],up?.00031:.00022,[.012,.008,.006],[bones.lidL,amount,bones.head,1-amount],.8,r()*50)
    }
  }
  // Hairs over a part of the head: `put` says where one may grow and how.
  function sprinkle(n,seed,shoot,grow){
    const r=dice(seed)
    for(let i=0,k=0;k<n&&i<n*8;i++){
      const [o,d,far]=shoot(r),guess=add(o,d,far*.72),chance=grow.maybe(guess)
      if(r()>chance)continue
      const p=march(f,o,d,far),m=grow.mask(p)
      if(r()>m)continue
      k++
      const q=slope(f,p);grow.plant(p,q,m,r)
    }
  }
  function beard(){
    sprinkle(5200,4711,r=>{
      const a=(r()*2-1)*1.75,y=lerp(-.128,-.012,r()),d=[sin(a),0,cos(a)]
      return [[0,y,-.004-.1*max(0,-.06-y)],d,.13]
    },{maybe:()=>1,mask:p=>beardMask(...p),plant(p,q,m,r){
      // Down and a little forward on the cheeks, straight down on the chin.
      let d=unit([p[0]*2+(r()-.5)*1.1,-1,.35*smooth(.03,.06,abs(p[0]))+(r()-.5)*.5]);d=unit(add(add(d,q,-dot(d,q)),q,.34))
      const l=.0056*lerp(.5,1,r())*lerp(.45,1,m),k=smooth(.6,1,r())*.6
      const c=vary(r).map((e,i)=>e*1.05+.004+k*[.035,.02,.011][i])
      blade([add(p,q,-.0003),add(add(p,d,l*.55),q,.0002),add(add(p,d,l),q,-.0006)],q,.00042,c,p[1]<-.1?[bones.head,1]:bones.head,.95,r()*50)
    }})
  }
  function stubble(){
    // Cropped hair between the edge of the cap and the hairline.
    sprinkle(3000,99,r=>{
      const a=(r()<.5?-1:1)*lerp(1.2,PI,r()),y=lerp(-.075,.03,r())
      return [[0,y,-.02],[sin(a),0,cos(a)],.15]
    },{maybe:()=>1,mask:p=>hairLine(look,...p)*(p[1]<capLine(p)+.006?1:0),plant(p,q,m,r){
      let d=unit([(r()-.5)*.5,-1,-.35]);d=unit(add(add(d,q,-dot(d,q)),q,.3))
      const l=.0085*lerp(.6,1,r())*lerp(.5,1,m)
      blade([add(p,q,-.0002),add(p,d,l*.55),add(add(p,d,l),q,-.0012)],q,.00055,vary(r).map((e,i)=>e*1.2+.012),bones.head,.95,r()*50)
    }})
  }

  // Rolled knit cap: up inside the brim, round the roll, over the crown.
  function cap(){
    const v=(...p)=>p.map(k=>k*.001)
    const skull=solid([['add',egg(v(0,33,-4),v(76.5,81,99)),.001],['add',egg(v(0,44,36),v(55,41,58)),.022],['push',v(0,112,-34),v(46,20,46),.006]])
    const nu=D(72),points=[]
    // [height over the edge, distance from the head] of every row, in mm.
    const rows=[[6,-12],[1.5,-2],[-.6,2.8],[0,5],[2.5,6.6],[8,7.3],[16,7.6],[24,7.6],[32,7.3],[38.5,6.8],[41.5,5.6],[42,3.6],[40.5,2.7]]
    for(const [h,o] of rows)points.push(ring((c,s,p)=>h*.001,o*.001))
    const top=[]
    for(let j=1;j<=D(13);j++)top.push(j/D(13))
    function ring(h,o){
      const row=[]
      for(let i=0;i<=nu;i++){
        const a=i/nu*tau
        let p=[sin(a)*.08,.02,cos(a)*.1]
        for(let k=0;k<4;k++){
          const y=capLine(p)+h()+.0012*sin(a*3+1)+.0008*sin(a*7)
          p=march(skull,[0,y,-.004],[sin(a),0,cos(a)],.14)
        }
        const q=slope(skull,p),flat=unit([q[0],q[1]*.25,q[2]])
        row.push(add(p,flat,o))
      }
      return row
    }
    // The crown runs to one point a little behind the top.
    const edge=points.at(-1),peak=[0,.03,-.012]
    for(const t of top){
      points.push(edge.map((e,i)=>{
        const a=i/nu*tau,s=[e[0]-peak[0],e[1]-peak[1],e[2]-peak[2]],flat=hypot(s[0],s[2]),el=atan2(s[1],flat),g=lerp(el,PI/2,t)
        const d=[s[0]/flat*cos(g),sin(g),s[2]/flat*cos(g)],p=march(skull,peak,d,.15),q=slope(skull,p)
        const sag=.0026+.0016*sin(a*5+t*4)*sin(t*PI)+.004*smooth(.3,.8,t)*(.6+.4*cos(a+PI))
        return add(p,q,sag)
      }))
    }
    const normal=gridNormals(points,{wrap:true})
    const v0=[0]
    for(let j=1;j<points.length;j++)v0.push(v0[j-1]+hypot(...add(points[j][5],points[j-1][5],-1)))
    shop.grid(points.map(r=>r.map(place)),normal,(_,q,i,j)=>{
      const n=rows.length,c=[.034,.036,.031],ao=j<3?[.2,.35,.7][j]:j===n-2?.6:j===n-1?.42:j===n?.55:j===n+1?.8:1
      return [bones.head,c,knit,ao,1,j<n-1?1:0,i/nu*96,v0[j]*100]
    },{flip:false})
  }

  // Her hair lies in long lines from the hairline to a bun at the back.
  function tied(){
    const nu=D(120),rows=D(22)
    const r=dice(5),lump=Array.from({length:nu+1},(_,i)=>i===nu?0:r())
    lump[nu]=lump[0]
    const back=unit(add(bun,c0,-1))
    // Around the axis from the face to the bun.
    const points=[],e1=[1,0,0],e2=unit(cross(back,e1))
    const root=a=>{
      // Walk from the bun forwards until the hairline is crossed.
      const s=[cos(a)*e1[0]+sin(a)*e2[0],cos(a)*e1[1]+sin(a)*e2[1],cos(a)*e1[2]+sin(a)*e2[2]]
      let lo=.3,hi=2.9
      const at=g=>march(f,c0,add(back.map(e=>e*cos(g)),s,sin(g)),.15)
      for(let g=.4;g<2.9;g+=.06)if(hairLine(look,...at(g))<.5){hi=g;lo=g-.06;break}
      for(let k=0;k<9;k++){const m=(lo+hi)/2;if(hairLine(look,...at(m))<.5)hi=m;else lo=m}
      return [s,lo]
    }
    const roots=Array.from({length:nu},(_,i)=>root(i/nu*tau))
    for(let j=0;j<=rows;j++){
      const t=j/rows,row=[]
      for(let i=0;i<=nu;i++){
        const [s,g0]=roots[i%nu],g=lerp(g0+.004-.012*lump[i],.16,t**.9),d=add(back.map(e=>e*cos(g)),s,sin(g))
        const p=march(f,c0,d,.15),q=slope(f,p)
        // Thicker with every hair that joins, with grooves where the comb went.
        // Behind the ear it lies flat, or the ear would drown in it.
        const by=1-.85*exp(-(((p[1]-.002)/.026)**2+((p[2]+.006)/.026)**2))
        // Pulled up loosely it stands off the skull, most of all in front.
        const rise=lerp(.55,1,smooth(-.05,.03,p[1])),front=smooth(.0,.06,p[2])*smooth(.03,.07,p[1])*sin(PI*min(1,t*2.2))
        const thick=(lerp(.0003,.0125,smooth(-.05,.3,t))*rise+.0035*front)*by+.0016*(lump[i]-.5)*smooth(.02,.3,t)*by+.0011*sin(i/nu*tau*17+2*sin(t*3+i))*smooth(.05,.3,t)*by+.002*smooth(.7,1,t)
        row.push(add(p,q,thick))
      }
      points.push(row)
    }
    const normal=gridNormals(points,{wrap:true,flip:true})
    shop.grid(points.map(r=>r.map(place)),normal,(_,q,i,j)=>{
      const t=j/rows,s=.8+.4*lump[i]
      return [bones.head,base.map(e=>e*s*lerp(.95,1.1,smooth(0,.3,t))),strand,lerp(.86,1,smooth(0,.12,t))*lerp(1,.45,smooth(.8,1,t)),1,.7,i/nu*150,t,lying(add(points[min(rows,j+1)][i],points[max(0,j-1)][i],-1))]
    },{flip:true})
    locks()
    // The bun: a rope of hair coiled once and a half around itself.
    const coil=[],n=D(84),m=D(14),colour=[]
    for(let i=0;i<=n;i++){
      const t=i/n,a=t*tau*1.72+.6,R=lerp(.027,.0065,smooth(.45,1,t)),w=lerp(.014,.0162,sin(t*PI))*lerp(1,.75,smooth(.85,1,t))*lerp(.55,1,smooth(0,.1,t))
      const mid=add(add(add(bun,back,.001+.0165*t),e1,cos(a)*R),e2,sin(a)*R*1.05)
      const along=unit(add(add(e1.map(e=>-e*sin(a)),e2,cos(a)),back,.12)),out=unit(add(e1.map(e=>e*cos(a)),e2,sin(a))),up=cross(along,out)
      const row=[],col=[]
      for(let k=0;k<=m;k++){
        const b=k/m*tau,twist=b+t*7,e=w*(1+.07*cos(twist*4)+.05*sin(twist*7))
        row.push(add(add(mid,out,cos(b)*e),up,sin(b)*e));col.push(.8+.3*cos(twist*4))
      }
      coil.push(row);colour.push(col)
    }
    const nn=gridNormals(coil,{wrap:true,flip:false}),c1=coil[n>>2],o1=c1.reduce((a,p)=>add(a,p,1/c1.length),[0,0,0]),sign=dot(nn[n>>2][1],add(c1[1],o1,-1))>0
    if(!sign)for(const row of nn)for(const q of row){q[0]*=-1;q[1]*=-1;q[2]*=-1}
    shop.grid(coil.map(r=>r.map(place)),nn,(p,q,i,j)=>{
      const deep=smooth(.0,.022,dot(add(coil[j][i],bun,-1),back))
      return [bones.head,base.map(e=>e*colour[j][i]),strand,lerp(.35,1,deep),1,.7,i/m*46,j/n*4,lying(add(coil[min(n,j+1)][i],coil[max(0,j-1)][i],-1))]
    },{flip:!sign})
    // A plain band holds it.
    const band=[]
    for(let j=0;j<=6;j++){
      const b=j/6*PI*1.1-.2,row=[]
      for(let i=0;i<=28;i++){
        const a=i/28*tau,R=.0265+.0045*sin(b)
        row.push(add(add(add(bun,back,-.0075+.0045*cos(b)),e1,cos(a)*R),e2,sin(a)*R))
      }
      band.push(row)
    }
    shop.grid(band.map(r=>r.map(place)),gridNormals(band,{wrap:true,flip:false}),(_,q,i,j)=>[bones.head,[.02,.02,.018],knit,.7,1,0,i*3,j],{})
  }
  // Hair that was too short for the bun: swept across the forehead from a
  // parting on her left, then loose past the temples to the jaw. Points in
  // millimetres, the last number is the distance from the skin.
  function locks(){
    const right=[[20,103,-4,3],[19,102,20,8],[14,97,42,11],[1,89,62,12.5],[-15,79,74,11.5],[-36,64,69,10],[-54,46,59,7],[-62,21,46,5],[-67,-9,38,7],[-62,-33,32,9],[-61,-57,33,10],[-60,-73,41,12]]
    const left=[[16,103,-4,3],[21,101,18,8],[27,94,38,11.5],[36,82,52,12.5],[46,66,58,10.5],[55,46,53,8],[63,20,43,7],[66,-7,36,8],[63,-32,33,10],[56,-54,37,10],[51,-68,42,8]]
    // [out, up, back, shorter by, width, how thick] next to those lines.
    const strew=(side,s,list)=>list.forEach(([o,u,b,cut,w,flat],k)=>lock(side.slice(0,side.length-cut).map(([x,y,z,d],i)=>{
      const e=i/side.length;return [x+s*o*(.4+e),y+u*(.5+e),z-b*(.3+e),i<2?d:max(1.5,d*(1-.51*e)+o*.17+(k%3-1)*1.35)]
    }),w,flat,7+k*12+(s>0?100:0)))
    strew(right,-1,[[0,4,0,2,.013,.21],[3,6,4,1,.011,.26],[-3,1,-3,2,.007,.21],[6,8,11,3,.008,.25],[-5,-5,-8,3,.0011,.39],[2,-2,3,0,.0009,.4],[-2,4,-3,1,.0012,.29]])
    strew(left,1,[[0,0,0,2,.0074,.34],[4,3,8,1,.005,.32],[-4,-5,-6,3,.0032,.38],[7,8,15,3,.004,.32],[2,2,4,1,.0011,.32]])
  }
  function path(pts,t){
    const q=t*(pts.length-1),i=min(pts.length-2,Math.floor(q)),u=q-i,at=k=>pts[clamp(k,0,pts.length-1)],[a,b,c,d]=[at(i-1),at(i),at(i+1),at(i+2)]
    const p=[0,1,2,3].map(e=>.5*(2*b[e]+(c[e]-a[e])*u+(2*a[e]-5*b[e]+4*c[e]-d[e])*u*u+(3*b[e]-a[e]-3*c[e]+d[e])*u*u*u)*.001)
    const s=settle(f,p.slice(0,3),8,.03);return add(s,slope(f,s),p[3])
  }
  function lock(pts,wide,flat,seed){
    const n=D(30),m=D(10),r=dice(seed),tone=Array.from({length:m+1},()=>.49+.46*r()),line=Array.from({length:n+1},(_,i)=>path(pts,i/n)),out=[]
    tone[m]=tone[0]
    // Hair does not follow every dent of the face.
    for(let k=0;k<(fine?5:1);k++)for(let i=1,a=line[0];i<n;i++){const b=line[i];line[i]=b.map((e,c)=>e*.5+(a[c]+line[i+1][c])*.25);a=b}
    for(let i=0;i<=n;i++){
      const t=i/n,along=unit(add(line[min(n,i+1)],line[max(0,i-1)],-1)),q=slope(f,line[i]),no=unit(add(q,along,-dot(q,along))),side=cross(along,no)
      const w=max(.00008,wide*.5*lerp(.06,1,smooth(.12,.5,t))*(1-t**2.6)**.75),h=max(.00008,w*flat*lerp(1,1.5,t)),row=[]
      for(let k=0;k<=m;k++){const a=k/m*tau,e=1+.13*cos(a*5+seed+t*4);row.push(add(add(line[i],side,cos(a)*w*e),no,sin(a)*h*e))}
      out.push(row)
    }
    // Loose hairs come away from each lock along slightly different arcs.
    if(fine&&wide>.003)for(let j=0;j<18;j++){
      const dir=r()>.5?1:-1,start=3+Math.floor(r()*6),end=n-Math.floor(r()*4)
      const path=[],shift=(.001+r()*.006)*dir,drift=r()*tau
      for(let i=start;i<=end;i+=2){
        const t=(i-start)/(end-start),edge=out[i][dir>0?0:m/2]
        const d=unit(add(edge,line[i],-1)),a=shift*sin(PI*t)+.0011*sin(6*t+drift)
        path.push(add(add(edge,d,a),slope(f,line[i]),.00075+.00085*sin(PI*t)))
      }
      blade(path,slope(f,line[n>>1]),.00016+.00021*r(),vary(r,.5),bones.head,.85,r()*50,.35)
    }
    const no=gridNormals(out,{wrap:true}),j=n>>1,turned=dot(no[j][1],add(out[j][1],line[j],-1))<0
    if(turned)for(const row of no)for(const q of row){q[0]*=-1;q[1]*=-1;q[2]*=-1}
    shop.grid(out.map(row=>row.map(place)),no,(_,q,i,j)=>[bones.head,base.map(e=>e*tone[i]*lerp(.62,1.1,smooth(.04,.4,j/n))),strand,lerp(.7,1,smooth(0,.15,j/n))*lerp(.55,1,.5+.5*sin(i/m*tau)),1,.22,i/m*wide*2600,j/n*3,lying(add(line[min(n,j+1)],line[max(0,j-1)],-1))],{flip:turned})
  }
  function wisps(){
    // Short new hair along the hairline, laid back over the edge of the shell.
    const r=dice(8)
    sprinkle(1700,31,r=>{
      const a=(r()*2-1)*2.4,el=lerp(-.55,1.15,r()),d=[sin(a)*cos(el),sin(el),cos(a)*cos(el)]
      return [[0,.022,-.012],d,.15]
    },{maybe:()=>1,mask:p=>{const h=hairLine(look,...p);return h<.62?h*(1-h)*4:0},plant(p,q,m,r){
      let d=unit(add(add(bun,p,-1),[r()-.5,r()-.5,r()-.5],.035));d=unit(add(d,q,-dot(d,q)))
      const l=lerp(.009,.021,r()),over=.0003+.0013*r()
      // They lie on the shell, which rises quickly behind the hairline.
      const lift=s=>.0125*(smooth(-.05,.3,(s/.15)**.9)-.05)+over
      blade([add(p,q,.0001),add(add(p,d,l*.35),q,lift(l*.35)),add(add(p,d,l*.7),q,lift(l*.7)),add(add(p,d,l),q,lift(l)-.0004)],q,.0005,vary(r,.3).map(e=>e*.92),bones.head,1,r()*50,.25)
    }})
    // A few long ones have come loose at the temples and the nape.
    for(const s of [1,-1])for(let i=0;i<11;i++){
      const back=i>6,z=back?-.066-.02*r():.034-.012*r(),y=back?-.032-.012*r():.034-.014*r(),p=march(f,[0,y,back?-.02:0],unit([s,0,z/.07]),.13),q=slope(f,p),l=lerp(.022,.05,r())*(back?.7:1)
      const pts=[add(p,q,-.0003)]
      for(let k=1;k<=5;k++){const t=k/5;pts.push([p[0]+q[0]*(.0035*sin(t*2.6)+.0012)+s*.002*t*r(),p[1]-l*t,p[2]-.012*t*t*(back?-.2:1)+.0035*sin(t*4+i)])}
      const field=pts.map(e=>{const d=f(...e);return d<.001?add(e,slope(f,e),.0014-d):e})
      blade(field,q,.0005,vary(r,.3),bones.head,1,r()*50)
    }
  }
}
