import {bakeAtlas} from './infected-atlas.js'
import {bakeFatigues} from './camo.js'
import {allScape} from './scape-audio.js'
import {waterClipNames,renderWaterSample} from './water-audio.js'

// In the order the loader needs them.
const cloth=bakeFatigues()
postMessage({name:'cloth',data:cloth},[cloth.color.buffer,cloth.relief.buffer])
const atlas=bakeAtlas()
postMessage({name:'atlas',data:atlas},[atlas.relief.buffer,atlas.marks.buffer])
const clips={scape:allScape(),water:waterClipNames.map(n=>[n,renderWaterSample(n)])}
postMessage({name:'clips',data:clips},[...clips.scape,...clips.water].map(c=>c[1].buffer))
close()
