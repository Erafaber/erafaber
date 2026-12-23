// A Node worker thread of scenarios/chain-inbox.mjs. Given workerData {which: 'work' | 'war'}: one recorded scenario of the lands
// (blockchain/test/lands-programs.js) played on chain version 7 with the inbox the lands had there, no list of senders; posts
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
import { landsScenario, landsSummary, warScenario, OPEN_INBOX } from '../../../blockchain/test/lands-programs.js';
import { landsInput, warInput } from '../../../blockchain/test/lands-record.mjs';

try {
  if (workerData.parts) parentPort.postMessage({ ok: true, inbox: await inboxProbe({ chain, crypto, Node, MemoryStorage, scenario, programs, copies, senders, rules, apart }, workerData.parts) });
  else {
    const war = workerData.which === 'war';
    parentPort.postMessage({ ok: true, summary: await landsSummary(crypto.ed25519, { ...(war ? warInput() : landsInput()), on: { chain: 7, inbox: OPEN_INBOX } }, war ? warScenario : landsScenario) });
  }
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
