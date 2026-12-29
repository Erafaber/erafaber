// The limits of the players' messages on the chain's relay, the same in Node (node-relay.mjs) and on Cloudflare (worker.js): those of the published relay (cloud/relay-config.js), for this World's stamps and its one open room (wire.js roomsOf).
import { cloudLimits, roomIdOf } from '../../cloud/relay-config.js';
import { WORK } from '../../sim/relay-work.js';
import { roomsOf } from './wire.js';

/** chain: the World's genesis hash; bits: the work a key without a land does for each stamp. */
export async function playersLimits(chain, bits = WORK.BITS) { return cloudLimits({ bits, genesis: chain, openRooms: [await roomIdOf(roomsOf(chain).open)] }); }
