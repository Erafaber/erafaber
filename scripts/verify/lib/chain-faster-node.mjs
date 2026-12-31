// A Node worker thread of scenarios/chain-terrain.mjs (lib/chain-faster.mjs). workerData {make: {blocks, kind, lands}, file}: writes a World of lands that play into `file` (blockchain/test/shelf-world.mjs) and posts {ok, found: {from, heads: '<hash>
// <state digest>' of each block as its writer wrote it, orders}}. {file}: the World in it replayed, or {pin}: the values, the sums and the pinned genesis, by lib/chain-faster-probe.mjs, the code Chromium's workers run; posts {ok, found}. Or {ok: false, error}.
import fs from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import * as box from '../../../blockchain/src/box.js';
import * as chain from '../../../blockchain/src/chain.js';
import * as limits from '../../../blockchain/src/limits.js';
import * as sha from '../../../blockchain/src/sha256.js';
import * as values from '../../../blockchain/src/values.js';
import { Node } from '../../../blockchain/src/node.js';
import * as pin from '../../../blockchain/tab/pin.js';
import { worldData } from '../../../blockchain/tab/data.mjs';
import { fasterProbe } from './chain-faster-probe.mjs';

try {
  const d = workerData; let found;
  if (d.make) {
    const { playedWorld } = await import('../../../blockchain/test/shelf-world.mjs'), w = await playedWorld(d.make); fs.writeFileSync(d.file, JSON.stringify({ copy: w.copy, genesis: w.genesis, texts: w.texts }));
    found = { from: w.from, heads: w.texts.map((t) => { const { block } = chain.readBlock(t, 9); return chain.blockHash(block) + ' ' + block.state; }), orders: w.orders }; if (found.heads.at(-1) !== w.head.hash + ' ' + w.head.state) throw new Error('the last block is not the writer\'s head');
  } else found = await fasterProbe({ Node, box, chain, limits, pin, sha, values }, d.file ? { world: JSON.parse(fs.readFileSync(d.file, 'utf8')) } : { data: worldData(d.pin.build), pin: d.pin });
  parentPort.postMessage({ found, ok: true });
} catch (e) { parentPort.postMessage({ error: String((e && e.stack) || e), ok: false }); }
