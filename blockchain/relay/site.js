// What cloud/worker.js reads of a site's configuration (`erafaber-site-config`), for the chain's relay: its World is that of the chain's genesis. The id made of these fields names the relay's object, and is what the stamps of its open rooms are made for.
import { GENESIS } from 'erafaber-chain-genesis';
import { genesisHash } from '../src/chain.js';

export const SITE = Object.freeze({ genesis: GENESIS === null ? { rules: '0'.repeat(64), seed: 0, t0: 0 } : { rules: genesisHash(GENESIS), seed: 0, t0: GENESIS.t0 }, relayOpenRooms: [] });
