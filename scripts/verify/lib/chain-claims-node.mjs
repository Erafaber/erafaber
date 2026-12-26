// A Node worker thread of scenarios/chain-claims.mjs. Given workerData {parts, inputs}: some parts of lib/chain-claims-probe.mjs, the code Chromium's workers run, on
// Node's own blockchain/; posts {ok: true, claims}. Given {plays: [claiming's arguments, ...]}: random Worlds with claims in the box (blockchain/test/lands-claims.js, which reads the
// real game: Node alone; beside: besideWild's, a crowd at the nodes near `plot`, which is claimed and calls for them in the block `call`); posts {ok: true, plays: [{seed, bad, seen}]}. Or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as canon from '../../../blockchain/src/canon.js';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import * as messages from '../../../blockchain/src/messages.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as load from '../../../blockchain/game/load.js';
import * as notices from '../../../blockchain/game/notices.js';
import * as numbers from '../../../blockchain/game/lands-numbers.js';
import * as programs from '../../../blockchain/test/lands-programs.js';
import * as links from '../../../blockchain/test/link-programs.js';
import { claimsProbe } from './chain-claims-probe.mjs';

try {
  if (workerData.plays) {
    const { claiming, besideWild } = await import('../../../blockchain/test/lands-claims.js');
    parentPort.postMessage({ ok: true, plays: workerData.plays.map(([seed, { beside, ...opts }]) => { const { bad, seen } = claiming(seed, beside ? { ...opts, blocks: beside.call + 14, given: besideWild(beside.plot, beside) } : opts); return { seed, bad, seen }; }) });
  } else parentPort.postMessage({ ok: true, claims: await claimsProbe({ canon, chain, crypto, messages, Node, MemoryStorage, lands, load, notices, numbers, programs, links }, workerData.inputs, workerData.parts) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
