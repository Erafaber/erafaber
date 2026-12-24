// A Node worker thread of scenarios/chain-lands.mjs. Given workerData {parts, inputs}: some parts of lib/chain-lands-probe.mjs, the code
// Chromium's workers run, on Node's own blockchain/; posts {ok: true, lands}. Given {which: 'work' | 'war', commit}: that commit's own lands in its own recorded
// scenario on today's chain (lib/chain-lands-old.mjs); posts {ok: true, record, head, failed, read}, read: what lib/chain-lands-needs-probe.mjs `watching`
// notes of every land after every block. Or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import { StateStore } from '../../../blockchain/src/state-store.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as core from '../../../blockchain/game/lands-core.js';
import * as load from '../../../blockchain/game/load.js';
import * as programs from '../../../blockchain/test/lands-programs.js';
import * as links from '../../../blockchain/test/link-programs.js';
import * as rules from '../../../blockchain/test/rules-scenario.js';
import { landsProbe } from './chain-lands-probe.mjs';
import { watching } from './chain-lands-needs-probe.mjs';
import { recordedOf, headOf, failedOf } from './chain-lands-old.mjs';

try {
  if (workerData.parts) parentPort.postMessage({ ok: true, lands: await landsProbe({ chain, crypto, Node, MemoryStorage, StateStore, lands, core, load, programs, links, rules }, workerData.inputs, workerData.parts) });
  else {
    const read = [], war = workerData.which === 'war';
    const got = await recordedOf(workerData.commit, workerData.which, { late: !war, ...(war ? { on: { count: 2 } } : {}), watch: (Bench) => watching(Bench, lands, crypto.hash, read) });
    parentPort.postMessage({ ok: true, record: got.record, head: headOf(got.r), failed: failedOf(got.r), read });
  }
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
