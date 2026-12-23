// A Node worker thread of scenarios/chain-inbox.mjs: one recorded scenario of the lands (blockchain/test/lands-programs.js) played on
// chain version 7 with the inbox the lands had there, no list of senders. Given workerData {which: 'work' | 'war'}; posts
// {ok: true, summary: {height, hash, state, heads, failed}} or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { landsScenario, landsSummary, warScenario, OPEN_INBOX } from '../../../blockchain/test/lands-programs.js';
import { landsInput, warInput } from '../../../blockchain/test/lands-record.mjs';

try {
  const war = workerData.which === 'war';
  parentPort.postMessage({ ok: true, summary: await landsSummary(ed25519, { ...(war ? warInput() : landsInput()), on: { chain: 7, inbox: OPEN_INBOX } }, war ? warScenario : landsScenario) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
