// A Node worker thread of scenarios/chain-grounds.mjs. Given workerData {parts, inputs}: some parts of lib/chain-grounds-probe.mjs, the code
// Chromium's workers run, on Node's own blockchain/; posts {ok: true, grounds}. Given {which: 'work' | 'war', commit}: a recorded scenario of the
// lands, today's (commit null) or that commit's own (lib/chain-lands-old.mjs); posts {ok: true, record, head, failed, end}, end: what the lands hold at
// the end, {"<plot> <what>": the hash of its text}. Or {ok: false, error}.
import fs from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import * as chain from '../../../blockchain/src/chain.js';
import * as crypto from '../../../blockchain/src/crypto.js';
import { Node, MemoryStorage } from '../../../blockchain/src/node.js';
import { StateStore } from '../../../blockchain/src/state-store.js';
import * as lands from '../../../blockchain/game/lands.js';
import * as programs from '../../../blockchain/test/lands-programs.js';
import * as links from '../../../blockchain/test/link-programs.js';
import { groundsProbe } from './chain-grounds-probe.mjs';
import { recordedOf, headOf, failedOf } from './chain-lands-old.mjs';
import { since } from './chain-lands-needs-probe.mjs';
import { stable } from './check.mjs';

/** The blocks that nodes and heaps name are counted from the last one: since delivery chain-claims a World's setup takes a block more. Units, stocks, nodes, stations, parts, heaps and walk grids of every land of a bench, and chain.world's grids and parts. */
function endOf(B) {
  const g = B.reader, out = {}, put = (k, v) => { out[k] = crypto.hash(stable(v)); };
  for (const p of B.plots) {
    for (const u of g.own(p, 'units')) if (u.dug.length) throw new Error('a unit that digs abroad in a recorded scenario');
    for (const k of ['units', 'nodes', 'stock', 'stations', 'parts', 'loot']) put(`${p} ${k}`, k === 'nodes' || k === 'loot' ? since(k, g.own(p, k) || [], B.a.head.height) : g.own(p, k));
    put(p + ' grid', B.pairs(p).filter(([k]) => /^(solid|over)\//.test(k)));
  }
  // (what a land began with is chain.claims's since delivery chain-claims, chain.world's before)
  put('the World\'s grids and parts', JSON.parse(B.a.snapshotText()).pairs.map(([k, v]) => [/^chain\.(?:world|claims)\/((?:solid|over|parts)\/.*)$/.exec(k)?.[1], v]).filter(([k]) => k).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  return out;
}

try {
  if (workerData.parts) parentPort.postMessage({ ok: true, grounds: await groundsProbe({ chain, crypto, Node, MemoryStorage, StateStore, lands, programs, links }, workerData.inputs, workerData.parts) });
  else {
    const war = workerData.which === 'war';
    let got;
    if (workerData.commit) got = await recordedOf(workerData.commit, workerData.which);
    else {
      const records = await import('../../../blockchain/test/lands-record.mjs');
      got = { record: JSON.parse(fs.readFileSync(war ? records.WAR_HEAD : records.HEAD, 'utf8')), r: await (war ? programs.warScenario : programs.landsScenario)(crypto.ed25519, war ? records.warInput() : records.landsInput()) };
    }
    parentPort.postMessage({ ok: true, record: got.record, head: headOf(got.r), failed: failedOf(got.r), end: endOf(got.r.bench) });
  }
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.stack) || e) });
}
