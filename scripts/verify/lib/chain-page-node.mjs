// A Node worker thread of scenarios/chain-page.mjs. Given workerData {inputs}: lib/chain-page-probe.mjs, the code Chromium's worker runs, on Node's own blockchain/; posts {ok: true, page}. Given {plays: [[kind, seed,
// options], ...]}: random Worlds of the builder's own benches with other seeds than its tests (blockchain/test/lands-seat.js played, lands-beside.js compared, which reads the real game: Node alone); posts
// {ok: true, plays: [{kind, seed, ...what they give}]}. Or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as canon from '../../../blockchain/src/canon.js';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node } from '../../../blockchain/src/node.js';
import * as genesis from '../../../blockchain/game/world-genesis.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as page from '../../../blockchain/game/page.js';
import * as rules from '../../../blockchain/game/game-rules.js';
import * as seat from '../../../blockchain/game/seat.js';
import { pageProbe } from './chain-page-probe.mjs';

try {
  if (workerData.plays) {
    const { compared } = await import('../../../blockchain/test/lands-beside.js'), { played } = await import('../../../blockchain/test/lands-seat.js'), plays = [];
    for (const [kind, seed, opts] of workerData.plays) plays.push({ kind, seed, ...(kind === 'beside' ? await compared(seed, opts) : played(seed, opts)) });
    parentPort.postMessage({ ok: true, plays });
  } else parentPort.postMessage({ ok: true, page: await pageProbe({ canon, chain, crypto, genesis, lands, page, rules, seat, Node }, workerData.inputs) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
