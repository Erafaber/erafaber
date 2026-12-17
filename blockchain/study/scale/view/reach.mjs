// node blockchain/study/scale/view/reach.mjs [raid-work gather busy]
// Part 3 of REPORT.md: what must reach whoever looks. On the recorded situations run at 10 ticks a block: the bytes
// of the state by kind of key (what a viewer needs of it and what it does not), the bytes to load a region, and the
// bytes a block to follow 1, 9 and 25 regions (a region here is a plot with the wild strips beside it, the cell of
// game/r/<k>), sent three ways: the changed keys whole as the chain keeps them; the changed fields of the changed
// units and nodes only; the changed fields a view reads only (the look). Raw characters and deflated (node:zlib, level 6).
import zlib from 'node:zlib';
import { gameTicks, eraBlocks, stats, NUM } from './replay.mjs';
import { parseCanon, canon } from '../../../src/canon.js';

const N = 10;
const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const z = (text) => (text.length ? zlib.deflateSync(Buffer.from(text), { level: 6 }).length : 0);
const f0 = (x) => Math.round(x).toLocaleString('en-US');
const G = NUM.world.grid;
const around = (p, r) => { const out = []; const c = p % G, w = Math.floor(p / G); for (let j = w - r; j <= w + r; j++) for (let i = c - r; i <= c + r; i++) if (i >= 0 && j >= 0 && i < G && j < G) out.push(j * G + i); return out; };
// the kinds of key: [pattern, name, does whoever only looks need it, why]
const KINDS = [
  [/^game\/n\/\d+$/, 'the walk grid (game/n/<k>)', false, 'made from the parts and the nodes; needed only to run the rule (a path)'],
  [/^game\/r\/\d+$/, 'a region\'s nodes with their goods (game/r/<k>)', true, 'drawn: trees, rocks, bushes, ponds, veins'],
  [/^game\/u\/\d+$/, 'a land\'s units (game/u/<plot>)', true, 'drawn'],
  [/^game\/b\/\d+$/, 'a land\'s parts and stations (game/b/<plot>)', true, 'drawn'],
  [/^game\/s\/\d+$/, 'a land\'s stock (game/s/<plot>)', true, 'the stockpile\'s heap, the owner\'s panel'],
  [/^game\/nodes$/, 'the blocking nodes (game/nodes)', false, 'a copy of the nodes for the walk grid'],
  [/^game\/ni$/, 'node -> region (game/ni)', false, 'an index for the rule'],
  [/^game\/num$/, 'the numbers (game/num)', true, 'once: sizes, full health; never changes'],
  [/^game\/(lands|wt)$/, 'owners, stockpiles, water (game/lands, game/wt)', true, 'once (water is for the rule; lands drawn)'],
  [/^game\/(shots|loot)$/, 'shots and loot (game/shots, game/loot)', true, 'drawn; one key for the world today'],
  [/./, 'the rest (cfg, lim, at, pq, ready)', false, 'the rule\'s own'],
];
const kindOf = (k) => KINDS.findIndex(([re]) => re.test(k));
// the fields of a unit a view reads (views.era settler): where it is and faces, its look; never its needs or timers
const LOOK = ['x', 'z', 's', 'cy', 'w', 'k', 'p', 'pa', 'pi'];
const lookOf = (u) => { const o = { hp: u.hp[0] === 0 ? 0 : Math.ceil(u.hp[0] * 2 ** -u.hp[1] / 6) }; for (const k of LOOK) o[k] = u[k]; return o; }; // health in steps (a bar of ten)
// the fields that change the shape of what is drawn when where it is and faces is left to the screen (the state's x, z and track)
const shapeOf = (u) => ({ hp: u.hp[0] === 0 ? 0 : Math.ceil(u.hp[0] * 2 ** -u.hp[1] / 6), s: u.s, cy: u.cy, w: u.w, k: u.k, mv: u.pi < u.pa.length / 2 });
function delta(before, after, pick, idOf = (u) => u.id) {
  const out = [];
  const old = new Map((before || []).map((u) => [idOf(u), u]));
  for (const u of after) {
    const a = pick(u), b = old.has(idOf(u)) ? pick(old.get(idOf(u))) : {};
    const d = {};
    for (const k of Object.keys(a)) if (canon(a[k]) !== canon(b[k] === undefined ? null : b[k])) d[k] = a[k];
    old.delete(idOf(u));
    if (Object.keys(d).length) out.push({ id: idOf(u), ...d });
  }
  for (const id of old.keys()) out.push({ id, gone: true });
  return out;
}

for (const name of names.length ? names : ['raid-work', 'gather']) {
  const game = gameTicks(name);
  const perBlock = []; // {plot -> {whole, fields, look, unitsChanged, lookChanged}} a block, and the world's keys
  const run = eraBlocks(name, N, game.orders, game.ticks, (g, b, tick, before) => {
    const row = { plots: new Map(), world: '', other: 0, grid: 0 };
    const at = (p) => { if (!row.plots.has(p)) row.plots.set(p, { whole: '', fields: [], look: [], units: 0, changed: 0, looked: 0, shaped: 0 }); return row.plots.get(p); };
    for (const [k, v] of g.state.pairs()) {
      if (before.get(k) === v) continue;
      const kind = kindOf(k), m = /^game\/([urbs])\/(\d+)$/.exec(k);
      if (m) {
        const e = at(Number(m[2]));
        e.whole += k + v;
        if (m[1] === 'u') {
          const now = parseCanon(v), was = before.has(k) ? parseCanon(before.get(k)) : [];
          const d1 = delta(was, now, (u) => u), d2 = delta(was, now, lookOf);
          e.fields.push(...d1); e.look.push(...d2); e.units += now.length; e.changed += d1.length; e.looked += d2.length; e.shaped += delta(was, now, shapeOf).length;
        } else if (m[1] === 'r') { // a region's nodes: the changed fields of the changed nodes (the look: its amount, never the tick it grows again)
          const now = parseCanon(v), was = before.has(k) ? parseCanon(before.get(k)) : [];
          e.fields.push(...delta(was, now, (n) => n, (n) => n.i)); e.look.push(...delta(was, now, (n) => ({ a: n.a, m: n.m, t: n.t, x: n.x, z: n.z }), (n) => n.i));
        } else { e.fields.push([k, v]); e.look.push([k, v]); } // parts, stations, stock: the key whole (they are small here: building is not in these programs yet)
      } else if (KINDS[kind][2]) row.world += k + v;
      else if (kind === 0) row.grid += k.length + v.length;
      else row.other += k.length + v.length;
    }
    perBlock.push(row);
  });
  const g = run.g;
  console.log(`\n${name}: ${game.ticks} ticks at ${N} ticks a block, ${run.states[0].size} units on ${new Set([...run.states[0].values()].map((u) => u.p)).size} lands`);
  // ---- the state by kind
  const by = KINDS.map(() => ({ keys: 0, chars: 0, text: '' }));
  for (const [k, v] of g.state.pairs()) { const e = by[kindOf(k)]; e.keys++; e.chars += k.length + v.length; e.text += k + v; }
  const total = by.reduce((a, e) => a + e.chars, 0);
  console.log('| keys of the state (at the end of the run) | keys | characters | of the state | deflated | whoever looks needs it |');
  console.log('|---|---|---|---|---|---|');
  KINDS.forEach(([, label, need, why], i) => console.log(`| ${label} | ${f0(by[i].keys)} | ${f0(by[i].chars)} | ${(by[i].chars / total * 100).toFixed(1)} % | ${f0(z(by[i].text))} | ${need ? 'yes' : 'no'}: ${why} |`));
  const needed = by.reduce((a, e, i) => a + (KINDS[i][2] ? e.chars : 0), 0);
  console.log(`the whole state: ${f0(total)} characters in ${f0(g.state.size)} keys; what whoever looks needs of it: ${f0(needed)} (${(needed / total * 100).toFixed(1)} %)`);
  // ---- to load a region
  const regionText = (p) => ['u', 'b', 's', 'r'].map((c) => { const k = `game/${c}/${p}`, v = g.state.get(k); return v ? k + v : ''; }).join('');
  const lands = [...new Set([...run.states[0].values()].map((u) => u.p))].sort((a, b) => a - b);
  const loads = lands.map((p) => regionText(p).length), loadsZ = lands.map((p) => z(regionText(p)));
  const once = by[7].chars + by[8].chars, onceZ = z(by[7].text + by[8].text);
  console.log(`to load one region (its units, parts, stock, nodes): median ${f0(stats(loads).median)} characters (${f0(Math.min(...loads))} to ${f0(Math.max(...loads))}), deflated ${f0(stats(loadsZ).median)}; once for the world: ${f0(once)} (deflated ${f0(onceZ)}); a region's share of the walk grid, not needed to look: ${f0(by[0].chars / 25)} characters in ${f0(by[0].keys / 25)} keys`);
  const SETS = [around(13, 0), around(13, 1), around(12, 2)]; // land 13 alone, the 3 x 3 around it, the 5 x 5 (the whole world of today)
  for (const all of SETS) { const t = all.map(regionText).join(''); console.log(`  to load ${all.length} region${all.length > 1 ? 's' : ''} (${all.filter((p) => lands.includes(p)).length} owned): ${f0(t.length)} characters, deflated ${f0(z(t))}`); }
  // ---- to follow regions, a block
  console.log('| regions followed (land 13, the 3 x 3 around it, the 5 x 5) | units in them | the changed keys whole: characters a block, median / most | deflated | changed fields of changed units | deflated | the look only | deflated | units changed a block | units whose look changed a block | units whose shape changed (its place left to the screen) |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const set of SETS) {
    const w = [], wz = [], fl = [], fz = [], lk = [], lz = [], ch = [], lc = [], sc = [];
    let units = 0;
    for (const row of perBlock) {
      let whole = row.world, fields = [], look = [], c = 0, l = 0, sh = 0;
      units = 0;
      for (const p of set) { const e = row.plots.get(p); if (!e) continue; whole += e.whole; fields.push(...e.fields); look.push(...e.look); c += e.changed; l += e.looked; sh += e.shaped; units += e.units; }
      const ft = fields.length ? JSON.stringify(fields) : '', lt = look.length ? JSON.stringify(look) : '';
      w.push(whole.length); wz.push(z(whole)); fl.push(ft.length + row.world.length); fz.push(z(ft + row.world)); lk.push(lt.length + row.world.length); lz.push(z(lt + row.world)); ch.push(c); lc.push(l); sc.push(sh);
    }
    const mm = (xs) => `${f0(stats(xs).median)} / ${f0(stats(xs).max)}`;
    console.log(`| ${set.length} | ${units} | ${mm(w)} | ${mm(wz)} | ${mm(fl)} | ${mm(fz)} | ${mm(lk)} | ${mm(lz)} | ${mm(ch)} | ${mm(lc)} (mean ${stats(lc).mean.toFixed(2)}) | ${mm(sc)} (mean ${stats(sc).mean.toFixed(2)}) |`);
  }
  const grid = perBlock.map((r) => r.grid), other = perBlock.map((r) => r.other);
  console.log(`also written a block and not needed to look: the walk grid ${f0(stats(grid).mean)} characters (mean; most ${f0(stats(grid).max)}), the rule's own keys ${f0(stats(other).mean)}`);
}
