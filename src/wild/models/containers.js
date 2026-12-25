import {finishId as mat} from '../urban-batch.js'
import {lathe} from './fittings.js'

const steel=0x918a78,black=0x373b34
export function drum(k,x,y,z,c){
  const bands=[[0,.265],[.014,.303],[.035,.305],[.042,.29],[.26,.29],
    [.27,.304],[.292,.304],[.303,.29],[.591,.29],[.602,.304],[.627,.304],
    [.637,.29],[.861,.29],[.877,.304],[.895,.304],[.895,.276],[.877,.274],[.877,.001]]
  lathe(k,x,y,z,bands,c,mat.rust,18)
  for(const h of [.014,.28,.61,.881])lathe(k,x,y+h,z,[[0,.306],[.013,.306]],steel,30,18)
  for(const a of [-1,1]){
    const p=x+a*.182,r=a<0?.031:.053
    lathe(k,p,y+.874,z,[[0,r],[.023,r],[.023,r*.67],[.019,.001]],black,30,8)
  }
  k.wall(x,y+.431,z+.296,.216,.07,mat.diesel)
}
export function jerry(k,x,y,z,c=0x777e51){
  lathe(k,x,y,z,[[0,.149,.057],[.015,.174,.079],[.058,.176,.081],
    [.357,.176,.081],[.386,.165,.074],[.409,.126,.058],[.411,.001,.001]],c,mat.rust,16,.23)
  for(const a of [-1,1]){
    const t=z+a*.082
    for(const s of [-1,1])k.pipe([x-.122,y+.21-.126*s,t],[x+.122,y+.21+.126*s,t],.009,c,5)
    k.box(x,y+.164,t,.097,.086,.016,c)
  }
  for(let j=-1;j<=1;j++){
    const b=z+j*.041
    k.pipe([x-.043,y+.394,b],[x-.029,y+.468,b],.013,c)
    k.pipe([x-.029,y+.468,b],[x+.117,y+.468,b],.014,c)
    k.pipe([x+.117,y+.468,b],[x+.151,y+.385,b],.014,c)
  }
  lathe(k,x-.116,y+.399,z,[[0,.036],[.021,.045],[.044,.044],[.044,.001]],black,30,10)
  k.box(x-.124,y+.442,z,.092,.011,.031,steel)
  k.wall(x,y+.17,z+.095,.146,.063,mat.diesel)
}
