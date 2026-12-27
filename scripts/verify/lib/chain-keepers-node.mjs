// A Node worker thread of scenarios/chain-keepers.mjs. Given workerData {parts, inputs}: some parts of lib/chain-keepers-probe.mjs, the code Chromium's workers run, on Node's own blockchain/; posts
// {ok: true, keepers} or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as canon from '../../../blockchain/src/canon.js';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as genesis from '../../../blockchain/game/world-genesis.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as bench from '../../../blockchain/test/keepers-bench.js';
import * as liars from '../../../blockchain/test/keepers-liars.js';
import * as shelf from '../../../blockchain/src/shelf.js';
import * as sim from '../../../blockchain/test/keepers-sim.js';
import { keepersProbe } from './chain-keepers-probe.mjs';

try {
  parentPort.postMessage({ ok: true, keepers: await keepersProbe({ bench, canon, chain, crypto, genesis, lands, liars, shelf, sim, Node, MemoryStorage }, workerData.inputs, workerData.parts) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
