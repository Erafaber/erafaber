// A Node worker thread of scenarios/chain-building.mjs. Given workerData {parts, inputs}: some parts of lib/chain-building-probe.mjs, the code Chromium's workers
// run, on Node's own blockchain/; posts {ok: true, building} or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import { StateStore } from '../../../blockchain/src/state-store.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as load from '../../../blockchain/game/load.js';
import * as numbers from '../../../blockchain/game/lands-numbers.js';
import * as programs from '../../../blockchain/test/lands-programs.js';
import * as links from '../../../blockchain/test/link-programs.js';
import { buildingProbe } from './chain-building-probe.mjs';

try {
  parentPort.postMessage({ ok: true, building: await buildingProbe({ chain, crypto, Node, MemoryStorage, StateStore, lands, load, numbers, programs, links }, workerData.inputs, workerData.parts) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
