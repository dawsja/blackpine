// Join codes: six characters that survive being read out over the phone. Of
// every pair that looks or reads alike (0 O, 8 B, 5 S, 4 A, U V ...) only one is
// ever used, and the other is accepted when somebody types it.
export const alphabet='BCDFGHJKMNPRSTVWXYZ3479'
export const length=6
const twins=new Map([...'0D OD QD 8B 6G 5S 2Z UV A4 E3'.split(' ')].map(p=>[p[0],p[1]]))

export function create(){
  // Bytes past the last whole multiple are thrown away, so no letter is likelier.
  const fair=256-256%alphabet.length,bytes=new Uint8Array(24)
  let code=''
  while(code.length<length)
    for(const b of crypto.getRandomValues(bytes))
      if(b<fair&&code.length<length)code+=alphabet[b%alphabet.length]
  return code
}
export const normalise=text=>[...String(text??'').slice(0,200).normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'')]
  .map(c=>twins.get(c)??c).join('')
export const valid=code=>typeof code==='string'&&code.length===length&&[...code].every(c=>alphabet.includes(c))
// The name a host is known by at the matchmaking server. The number goes up when
// old and new versions of the game must not find each other at all.
export const peerId=code=>'blackpine-valley-1-'+code
