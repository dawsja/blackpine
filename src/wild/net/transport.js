// The way out for main.js: other computers, or other tabs with ?net=local.
import {peerTransport} from './transport-peer.js'
import {localTransport} from './transport-local.js'

export const pickTransport=(search=globalThis.location?.search??'')=>
  new URLSearchParams(search).get('net')==='local'?localTransport():peerTransport()
