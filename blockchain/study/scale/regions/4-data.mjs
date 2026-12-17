// node blockchain/study/scale/regions/4-data.mjs
// What must travel (REPORT.md, "4"), measured on the game's programs as the chain keeps their state (canonical text,
// one byte a character: canon.js writes ASCII only): the size of a region's state by family of key; what a block of
// 10 ticks reads (what a juror that holds nothing must be handed to run it again), what it writes (what a node that
// follows the region must be sent if it does not run it), and the block's calls (what a node that runs it needs);
// each also deflated (node:zlib, level 9). On regions of 1, 4, 9 lands of 10 working settlers and the whole test
// World, and on recorded situations (the whole World: guard-raid, busy, raid-work).
import zlib from 'node:zlib';
import fs from 'node:fs';
import { GameWorld } from '../../../game/load.js';
import { situation, setupOf, record, ownerName } from '../../../game/situations.mjs';
import { fixtureFile } from '../../../game/record.mjs';
import { GAME, regionSetup, median, worst, f0, machine } from './lib.mjs';

const gz = (text) => zlib.deflateSync(Buffer.from(text), { level: 9 }).length;
const N = 10;
const landsOf = (setup) => setup.owners.map((o, p) => (o ? p : -1)).filter((p) => p >= 0);
const family = (k) => (k.startsWith('game/n/') ? 'the walk grid (game/n/*: the whole test World\'s, 3,072 tiles, in every region here)' : k.startsWith('game/u/') ? 'units (game/u/*)' : k.startsWith('game/b/') ? 'parts and stations (game/b/*)' : k.startsWith('game/s/') ? 'stocks (game/s/*)' : k.startsWith('game/r/') || k === 'game/ni' || k === 'game/wt' || k === 'game/nodes' ? 'nodes, water (game/r/*, ni, wt, nodes)' : k === 'game/num' ? 'the game\'s numbers (game/num: the same everywhere)' : 'the rest (cfg, lands, lim, shots, loot, queue)');

/** Runs blocks of N ticks; `calls(g, block, tick)` gives the block's calls as [entry, ...args]. Counts what each block read, wrote and was called with. */
function follow(setup, ticks, calls, share = 10000000) {
  const g = new GameWorld({ game: GAME, share });
  if (g.setup({ ...setup, n: N, share }).ending !== 0) throw new Error('setup');
  // every read of the state by a run, counted on this world's store (the box reads through it)
  const st = g.state, get = st.get.bind(st);
  let reads = null;
  st.get = (k) => { const v = get(k); if (reads) reads.set(k, v === undefined ? '' : v); return v; };
  const blocks = [];
  const fam = {};
  for (const [k, v] of st.pairs()) { const f = family(k); fam[f] = fam[f] || { keys: 0, chars: 0 }; fam[f].keys++; fam[f].chars += k.length + v.length; }
  const whole = [...st.pairs()].map(([k, v]) => k + ' ' + v).join('\n');
  for (let b = 1, tick = 0; tick < ticks; b++, tick += N) {
    reads = new Map();
    const cs = calls(g, b, tick);
    let callText = '';
    for (const c of cs) { callText += JSON.stringify(c) + '\n'; if (c[0] === 'order') g.order(c[1], c[2], c[3], c[4]); else g.craft(c[1], c[2], c[3], c[4]); }
    const r = g.tick(b);
    if (r.ending !== 0) throw new Error('a block ended ' + r.ending);
    const readText = [...reads].map(([k, v]) => k + ' ' + v).join('\n');
    blocks.push({ read: readText.length, readGz: gz(readText), readKeys: reads.size, write: r.chars, writeKeys: r.keys, calls: callText.length, nCalls: cs.length });
    reads = null;
  }
  return { blocks, fam, state: whole.length, stateGz: gz(whole), units: g.units().size };
}

/** The working plan of measure-core.js (workIdle), as calls. */
function workCalls(setup) {
  const kinds = ['tree', 'rock', 'bush', 'reeds'];
  return (g, block, tick) => {
    const out = [];
    for (const p of landsOf(setup)) {
      const nodes = (setup.rs || []).filter((r) => r[7] === p && kinds.includes(r[2]));
      const idle = (g.read('game/u/' + p) || []).filter((u) => u.o.t === 'idle' && u.k === 'settler' && u.hp[0] > 0);
      idle.forEach((u, i) => { if (nodes.length) out.push(['order', p, [u.id], { type: 'gather', nodeId: nodes[(i * 5 + block) % nodes.length][0] }, setup.owners[p]]); });
      if (tick % 50 === 0) out.push(['craft', p, 'stone_tools', 1, setup.owners[p]]);
    }
    return out;
  };
}
const replayCalls = (orders) => (g, block, tick) => orders.filter((o) => o.tick >= tick - N + 1 && o.tick <= tick && o.units).map((o) => ['order', o.plot, o.units, o.order, ownerName(o.plot)]);

console.log(machine());
console.log('\nA. Regions of 10 working settlers a land, 10 ticks a block, 200 ticks (bytes; "deflated" by zlib level 9)');
console.log('| lands | units | the state: bytes (deflated) | of it the region\'s own (units, parts, stocks, nodes, the rest) | a block READS: keys, bytes, median / worst (deflated, median) | a block WRITES: keys, bytes, median / worst | its calls in the 20 blocks: count, bytes |');
console.log('|---|---|---|---|---|---|---|');
const fams = {};
for (const lands of [1, 4, 9, 24]) {
  const setup = regionSetup(10, lands);
  const r = follow(setup, 200, workCalls(setup));
  fams[lands] = r.fam;
  const own = Object.entries(r.fam).filter(([f]) => !/walk grid|numbers/.test(f)).reduce((a, [, v]) => a + v.chars, 0);
  const B = r.blocks;
  console.log(`| ${lands} | ${r.units} | ${f0(r.state)} (${f0(r.stateGz)}) | ${f0(own)} | ${f0(median(B.map((x) => x.readKeys)))}, ${f0(median(B.map((x) => x.read)))} / ${f0(worst(B.map((x) => x.read)))} (${f0(median(B.map((x) => x.readGz)))}) | ${f0(median(B.map((x) => x.writeKeys)))}, ${f0(median(B.map((x) => x.write)))} / ${f0(worst(B.map((x) => x.write)))} | ${f0(B.reduce((a, x) => a + x.nCalls, 0))}, ${f0(B.reduce((a, x) => a + x.calls, 0))} |`);
}
console.log('\nthe state by family (bytes), regions of 1 / 4 / 9 / 24 lands:');
for (const f of Object.keys(fams[24])) console.log(`  ${f}: ${[1, 4, 9, 24].map((l) => f0((fams[l][f] || { chars: 0 }).chars)).join(' / ')}`);

console.log('\nB. Recorded situations, the whole test World (24 lands of 3 settlers), 10 ticks a block');
console.log('| situation | ticks | the state: bytes (deflated) | a block READS: bytes, median / worst | a block WRITES: keys, bytes, median / worst | calls in all: count, bytes |');
console.log('|---|---|---|---|---|---|');
for (const name of ['guard-raid', 'busy', 'raid-work']) {
  const s = situation(name);
  const setup = setupOf(s.world, s.owners, 1, undefined, { work: !!s.work });
  const fx = fs.existsSync(fixtureFile(name)) ? JSON.parse(fs.readFileSync(fixtureFile(name), 'utf8')) : record(name);
  const r = follow(setup, fx.ticks, replayCalls(fx.orders));
  const B = r.blocks;
  console.log(`| ${name} | ${fx.ticks} | ${f0(r.state)} (${f0(r.stateGz)}) | ${f0(median(B.map((x) => x.read)))} / ${f0(worst(B.map((x) => x.read)))} | ${f0(median(B.map((x) => x.writeKeys)))}, ${f0(median(B.map((x) => x.write)))} / ${f0(worst(B.map((x) => x.write)))} | ${f0(B.reduce((a, x) => a + x.nCalls, 0))}, ${f0(B.reduce((a, x) => a + x.calls, 0))} |`);
}
