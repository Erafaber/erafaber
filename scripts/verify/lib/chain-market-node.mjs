// A Node worker thread of scenarios/chain-market.mjs. Given workerData {parts, inputs}: some parts of lib/chain-market-probe.mjs, the code Chromium's workers
// run, on Node's own blockchain/; posts {ok: true, market} or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import * as registry from '../../../blockchain/src/registry.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import { StateStore } from '../../../blockchain/src/state-store.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as load from '../../../blockchain/game/load.js';
import * as programs from '../../../blockchain/test/lands-programs.js';
import * as links from '../../../blockchain/test/link-programs.js';
import { marketProbe } from './chain-market-probe.mjs';

try {
  parentPort.postMessage({ ok: true, market: await marketProbe({ chain, crypto, Node, MemoryStorage, StateStore, registry, lands, load, programs, links }, workerData.inputs, workerData.parts) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
