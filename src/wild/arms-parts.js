import * as T from 'three'
const ink=0x191919,oxide=0x353638,steel=0x4b5050,PI=Math.PI
export function stud(k,x,y,z,r=.31){
  const s=Math.sign(z)
  k.tube(ink,x,y,z,r*1.13,.12,'x',19)
  k.tube(steel,x,y,z+.08*s,r,.13,'x',18,.87*r)
  k.tube(ink,x,y,z+.156*s,r*.47,.024,'x',6)
}
export function hoop(k,x,y,r,t,angle=2*PI){
  const g=new T.TorusGeometry(r,t,10,40,angle)
  g.rotateZ(PI*.5+(2*PI-angle)*.5)
  k.add(g,oxide,[x,y,0],[0,-PI/2,0])
}
export function trigger(k,x=0,y=0){
  k.plate(ink,.79,[[x+2,y-3.1],[x+3,y-3.1],[x+2.87,y-4.4],[x+3.4,y-5.5],[x+4.17,y-5.97],[x+3.21,y-5.95],[x+2.23,y-5.1]],0,.08)
  k.block(oxide,x+4.32,y-6.43,0,5.68,.29,1.53)
  k.block(oxide,x+7.03,y-4.71,0,.39,3.74,1.58,.08,'metal',-.08)
}
