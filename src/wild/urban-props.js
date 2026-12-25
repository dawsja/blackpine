// Worn timber benches, litter bins and old newspaper boxes. Keep the
// approaches to shops clear, with matching collision for larger objects.
import {finishId as mat} from './urban-batch.js'
const black=0x292c28,steel=0x525754,timber=0x825f47
export function streetFurniture(k,space,{x,y,z,ix,iz,w,d,sign,front,town,mill}){
  const street=z+sign*(d*.5-1.29)
  const side=ix===1?-1:1
  const offset=Math.min(w*.225,5.28)
  function place(a,halfX,halfZ,h){
    k.place(a,street,front)
    space.add({x:a,y,z:street,h,halfX,halfZ,noRoof:true,r:Math.hypot(halfX,halfZ),surface:'metal'})
  }
  if(!town||ix===2){
    place(x+side*offset,1.11,.351,1.08)
    for(const s of [-1,1]){
      const a=s*.85
      for(const j of [-1,1]){
        k.pipe([a,.129,j*.258],[a,.612,j*.198],.046,steel)
        k.box(a,.127,.262*j,.18,.031,.131,black)
      }
      k.pipe([a,.42,-.221],[a,1.161,-.344],.038,steel)
      k.pipe([a,.51,.209],[a,.806,.198],.028,steel)
      k.pipe([a,.81,.218],[a,.81,-.264],.033,steel)
    }
    for(let j=0;j<5;j++){
      k.box(0,.553,j*.113-.2,2.161,.061,.107,j%2?0xab8159:0x9b744f,mat.pine)
      if(j<4)k.box(0,.671+j*.117,-.225-j*.021,2.161,.109,.049,0x9c724f,mat.pine)
    }
    for(const s of [-1,1]){
      for(let j=0;j<4;j++)k.pipe([s*.85,.724+j*.117,-.205-j*.021],[s*.85,.724+j*.117,-.184-j*.021],.014,steel)
      k.pipe([s*.85,.808,-.249],[s*.85,1.042,-.294],.027,steel)
    }
    // A small folded newspaper has blown open on the slats.
    k.box(.271,.616,-.021,.427,.021,.294,0xc4bcb0)
    for(const i of [-1,1])for(let j=0;j<8;j++)k.flat(.271+i*.094,.640,.034-j*.017,.139,.009,30,0x646660)
    k.flat(.271,.64,.078,.351,.038,30,0x505050)
    k.place(0,0)
  }
  const a=x-side*offset
  if(mill||iz===2){
    place(a,.361,.36,1.08)
    k.pipe([0,.137,0],[0,1.04,0],.307,black,12,.321)
    for(let j=0;j<12;j++){
      const t=j*Math.PI/6
      const x=.315*Math.cos(t),z=.315*Math.sin(t)
      k.pipe([x,.21,z],[x,1.042,z],.043,timber,5)
    }
    for(const h of [.19,.92])k.pipe([0,h,0],[0,h+.054,0],.356,steel,16)
    k.pipe([0,1.041,0],[0,1.123,0],.372,steel,16,.341)
    k.pipe([0,1.122,0],[0,1.139,0],.239,0x141918,16)
  }else{
    place(a,.62,.296,1.16)
    for(const s of [-1,1]){
      const c=s<0?0x83513a:0x466064,px=s*.291
      k.box(px,.134,0,.487,.53,.465,c,mat.rust)
      k.box(px,.583,0,.547,.673,.525,c,mat.rust)
      k.box(px,.682,.268,.451,.419,.03,black)
      k.wall(px,.719,.292,.384,.29,30,0xc5bca9)
      k.wall(px,.947,.303,.361,.038,30,black)
      k.wall(px,.781,.303,.167,.112,mat.print,0xd5c9af)
      for(let j=0;j<7;j++)k.wall(px+.143,.77+j*.021,.303,.083,.009,30,steel)
      k.box(px,1.142,.289,.391,.031,.072,black)
      k.box(px,1.239,0,.574,.059,.579,steel)
    }
  }
  // Flattened and weather-stained receipts at the edge of the curb.
  k.place(0,0)
  for(let i=0;i<8;i++){
    const lane=x+w*.278*Math.cos(i*13.19+ix)
    k.flat(lane,(town?mill?.122:.137:.139)+i*.001,street+sign*(.53+.28*Math.sin(6.9*i)),.107+i*.014,.14,5,0xb0a99b)
  }
}
