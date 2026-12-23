// A Node worker thread of scenarios/chain-inbox.mjs. Given workerData {which: 'work' | 'war', commit}: one recorded scenario of the lands
// as that commit had them (lib/chain-lands-old.mjs), on today's chain: version 7, the inbox the lands had there, no list of senders; posts
// {ok: true, summary: {height, hash, state, heads, failed}}. Given {parts}: these parts of lib/chain-inbox-probe.mjs, the code Chromium's
// workers run; posts {ok: true, inbox}. Or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as scenario from '../../../blockchain/test/inbox-scenario.js';
import * as programs from '../../../blockchain/test/link-programs.js';
import * as copies from '../../../blockchain/test/copy-programs.js';
import * as senders from '../../../blockchain/test/message-programs.js';
import * as rules from '../../../blockchain/test/rules-scenario.js';
import * as apart from '../../../blockchain/test/apart.js';
import { inboxProbe } from './chain-inbox-probe.mjs';
import { recordedOf, headOf, failedOf } from './chain-lands-old.mjs';

try {
  if (workerData.parts) parentPort.postMessage({ ok: true, inbox: await inboxProbe({ chain, crypto, Node, MemoryStorage, scenario, programs, copies, senders, rules, apart }, workerData.parts) });
  else {
    const { r } = await recordedOf(workerData.commit, workerData.which), [height, hash, state, heads] = headOf(r);
    parentPort.postMessage({ ok: true, summary: { height, hash, state, heads, failed: failedOf(r), chain: r.bench.genesis.chain } });
  }
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
