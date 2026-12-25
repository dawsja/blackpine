// Facts about a squad that the menus, the network and the world all share.
// Computers only play together when they run the same version.
export const version='2.2'
export const maxPlayers=4
export const looks=['male','female']
// One colour per place in the squad: armbands, name tags, map arrows, roster.
export const colours=['#ffcf82','#8acbda','#f18c70','#a5d08b']
export const callsigns=['Alder','Birch','Cedar','Rook','Finch','Heron','Flint','Ridge','Sable','Tully','Wren','Marlow']
export const longestName=14
// Names come from other computers, so they are cut to size and stripped of
// anything that is not a plain printable character.
export function cleanName(text,fallback='Survivor'){
  const name=String(text??'').normalize('NFC').replace(/[^\p{L}\p{N} ._'-]/gu,'').replace(/\s+/g,' ').trim()
  return [...name].slice(0,longestName).join('').trim()||fallback
}
export const cleanLook=look=>looks.includes(look)?look:looks[0]
