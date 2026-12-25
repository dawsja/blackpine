// The keyboard of the field laptop: where every key is and what is printed on
// it. The model draws from this list and the gloves press from it. Units are
// centimetres on the deck, x to the right, z towards the player from the hinge.
export const pitch=1.9,rowDepth=1.3,firstRow=1.7,shortRow=.76
const f=n=>Array.from({length:n},(_,i)=>['F'+(i+1),1,'F'+(i+1)])
const letters=text=>[...text].map(c=>[c,1,'Key'+c])
const rows=[
  [['Esc',1,'Escape'],...f(12),['PrtSc',1,'PrintScreen'],['Del',1,'Delete']],
  [['`',1,'Backquote','~'],...[...'1234567890'].map((c,i)=>[c,1,'Digit'+c,'!@#$%^&*()'[i]]),['-',1,'Minus','_'],['=',1,'Equal','+'],['Backspace',2,'Backspace']],
  [['Tab',1.5,'Tab'],...letters('QWERTYUIOP'),['[',1,'BracketLeft','{'],[']',1,'BracketRight','}'],['\\',1.5,'Backslash','|']],
  [['Caps',1.75,'CapsLock'],...letters('ASDFGHJKL'),[';',1,'Semicolon',':'],["'",1,'Quote','"'],['Enter',2.25,'Enter']],
  [['Shift',2.25,'ShiftLeft'],...letters('ZXCVBNM'),[',',1,'Comma','<'],['.',1,'Period','>'],['/',1,'Slash','?'],['Shift',1.75,'ShiftRight'],['↑',1,'ArrowUp']],
  [['Ctrl',1.25,'ControlLeft'],['Fn',1,'Fn'],['Alt',1.25,'AltLeft'],['',6,'Space'],['Alt',1.25,'AltRight'],['Ctrl',1.25,'ControlRight'],['←',1,'ArrowLeft'],['↓',1,'ArrowDown'],['→',1,'ArrowRight']]
]
export const keys=[]
rows.forEach((row,j)=>{
  let u=-7.5
  const depth=j?rowDepth:shortRow,z=firstRow+(j?shortRow+(j-.5)*rowDepth:shortRow/2)
  for(const [label,w,code,upper=''] of row){
    keys.push({i:keys.length,label,upper,code,w,row:j,depth,x:(u+w/2)*pitch,z})
    u+=w
  }
})
export const keysEnd=firstRow+shortRow+5*rowDepth
const byCode=new Map(keys.map(k=>[k.code,k]))
const typed=new Map()
for(const k of keys){
  if(k.label.length===1)typed.set(k.label.toLowerCase(),k)
  if(k.upper)typed.set(k.upper,k)
}
typed.set(' ',byCode.get('Space'))
// The key for a typed character or a KeyboardEvent code. Letters the board
// does not have land on a neighbour, so an accent is still a key press.
const plain=c=>c.normalize('NFD')[0].toLowerCase()
export const keyFor=c=>!c?null:byCode.get(c)??typed.get(c)??typed.get(c.toLowerCase())??typed.get(plain(c))??null

// Trackpad and its two buttons, just below the keys.
export const pad={x:0,z:11.32,w:8.2,h:3.3}
export const padButtons={z:13.46,h:.82,w:4.02}
export const deckHalf=16.8,deckFront=21.6
