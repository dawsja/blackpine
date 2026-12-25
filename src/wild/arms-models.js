import {ak} from './ak-model.js'
import {usp} from './hk-models.js'
import {fieldGuns} from './weapon-longarms.js'
export function loadArsenal(mats){return {ak:ak(mats),usp:usp(mats),...fieldGuns(mats)}}
