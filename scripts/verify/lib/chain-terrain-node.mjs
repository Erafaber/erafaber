// A Node worker thread of scenarios/chain-terrain.mjs. Given workerData {parts, inputs}: some parts of lib/chain-terrain-probe.mjs, the code Chromium's workers run, on Node's own blockchain/; posts
// {ok: true, terrain}. Given {plays: [[kind, seed, options], ...]}: random play of Worlds that made themselves, in the box (blockchain/test/lands-claims.js claiming, lands-absent.js absences, which read the
// real game: Node alone); posts {ok: true, plays: [{seed, bad, seen}]}. Or {ok: false, error}.
import { parentPort, workerData } from 'node:worker_threads';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import * as faber from '../../../blockchain/src/faber.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import * as genesis from '../../../blockchain/game/world-genesis.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as numbers from '../../../blockchain/game/lands-numbers.js';
import * as judge from '../../../blockchain/test/judge-scenario.js';
import * as link from '../../../blockchain/test/chain-link.js';
import * as links from '../../../blockchain/test/link-programs.js';
import * as programs from '../../../blockchain/test/lands-programs.js';
import { terrainProbe } from './chain-terrain-probe.mjs';

try {
  if (workerData.plays) {
    const { claiming } = await import('../../../blockchain/test/lands-claims.js'), { absences } = await import('../../../blockchain/test/lands-absent.js'), { madeWorld } = await import('../../../blockchain/test/lands-terrain.js');
    parentPort.postMessage({ ok: true, plays: workerData.plays.map(([kind, seed, opts]) => { const { bad, seen } = (kind === 'claims' ? claiming : absences)(seed, { ...opts, make: madeWorld }); return { seed, bad, seen }; }) });
  } else parentPort.postMessage({ ok: true, terrain: await terrainProbe({ chain, crypto, faber, Node, MemoryStorage, genesis, lands, numbers, judge, link, links, programs }, workerData.inputs, workerData.parts) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
