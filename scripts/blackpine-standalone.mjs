import {readFileSync,writeFileSync} from 'node:fs'
const read=path=>readFileSync('dist/'+path,'utf8')
const mime={svg:'image/svg+xml',webp:'image/webp',jpg:'image/jpeg',png:'image/png',woff2:'font/woff2',woff:'font/woff',wav:'audio/wav',mp3:'audio/mpeg'}
const inline=source=>source.replace(/\/assets\/([\w.-]+\.(?:webp|jpg|png|woff2?|svg|wav|mp3))/g,(_,asset)=>{
  const bytes=readFileSync('dist/assets/'+asset)
  return 'data:'+mime[asset.split('.').at(-1)]+';base64,'+bytes.toString('base64')
})
const notices=['three','@fontsource/barlow','@fontsource/barlow-condensed','peerjs','peerjs-js-binarypack','sdp','@msgpack/msgpack','eventemitter3']
  .map(name=>name+'\n'+readFileSync('node_modules/'+name+'/LICENSE','utf8'))
notices.push('webrtc-adapter\n'+readFileSync('node_modules/webrtc-adapter/LICENSE.md','utf8'))
notices.push(readFileSync('src/wild/trees/SOURCES.md','utf8'))
for(const dir of ['','braking/','infected/','field/','brush/','snow/'])notices.push(readFileSync('src/wild/audio/'+dir+'SOURCES.md','utf8'))
notices.push(readFileSync('src/wild/urban/SOURCES.md','utf8'))
notices.push(readFileSync('src/wild/models/operators.md','utf8'))
notices.push('Landscape textures and Gamrig sky photograph from Poly Haven, CC0. https://polyhaven.com/license')
const html=read('index.html')
  .replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/,(_,file)=>'<style>'+inline(read(file))+'</style>')
  .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/,(_,file)=>
    '<script type="module">'+inline(read(file)).replaceAll('</script','<\\/script')+'</script>')
  .replace('</body>',()=>'<template id="notices">'+notices.join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template></body>')
if(/(?:src|href)="\/|url\(\/|["']\/assets\//.test(html))throw Error('Unresolved asset reference')
writeFileSync('Blackpine.html',html)
console.log('Blackpine.html ready • '+(Buffer.byteLength(html)/1048576).toFixed(1)+' MiB')
