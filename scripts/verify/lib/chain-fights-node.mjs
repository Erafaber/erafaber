// A Node worker thread of scenarios/chain-fights.mjs: some parts of lib/chain-fights-probe.mjs (the code Chromium's workers run) on
// Node's own blockchain/, beside the others. Given workerData {parts, inputs}; posts {ok: true, fights} or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as load from '../../../blockchain/game/load.js';
import * as programs from '../../../blockchain/test/lands-programs.js';
import * as links from '../../../blockchain/test/link-programs.js';
import * as rules from '../../../blockchain/test/rules-scenario.js';
import { fightsProbe } from './chain-fights-probe.mjs';

try {
  parentPort.postMessage({ ok: true, fights: await fightsProbe({ crypto, Node, MemoryStorage, lands, load, programs, links, rules }, workerData.inputs, workerData.parts) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
