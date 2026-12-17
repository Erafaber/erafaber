// node blockchain/study/scale/regions/3-raid.mjs [raid-work | guard-raid | busy ...] [--share N] [--verbose]
// The raid across a border on the game's real programs (REPORT.md, "3"). The recorded situation is run three ways,
// every way with the unchanged game.era in the chain's box (blockchain/game/load.js GameWorld):
//   one world    today: one state, every land in one run (the reference);
//   handoff      the World cut into regions, each a state and a run of its own (its own set of nodes); a unit or a
//                shot belongs to the region it stands in and, at the end of the tick in which it crosses the border,
//                leaves that region's state and enters the neighbour's as a message; nothing else crosses;
//   merge        the same regions, but two of them are run as one (by both sets of nodes) from the moment a hostile
//                order (raid, attack) of a land of one names something of the other, until twenty quiet ticks.
// After every tick every unit of the World (wherever it stands) is compared, whole record, with the reference; at the
// end the kills, every land's stock, the nodes' goods, the parts and stations. The game's own recording (sim/) is
// compared too: its kills. Prints the first difference with its cause as far as the harness can tell, and the fuel
// each region's run spent (what a node of that region runs).
//
// What the harness does that a real chain of regions would do by messages: it moves the records of units and shots
// from one state to the next, routes an order to the region where its units stand, and (merge) joins and parts two
// states. Each region's state here also holds a copy of the World's unchanging things (the walk grid, parts, nodes):
// only the region whose ground it is ever changes them, and only that copy is compared.
import { GameWorld } from '../../../game/load.js';
import { canon, parseCanon } from '../../../src/canon.js';
import { situation, setupOf, record, ownerName, NUM } from '../../../game/situations.mjs';
import { GAME, f0, arg } from './lib.mjs';

const W = NUM.world;
const SHARE = Number(arg('--share', '10000000'));
const verbose = process.argv.includes('--verbose');
const colOf = (p) => p % W.grid, rowOf = (p) => Math.floor(p / W.grid);
const clamp = (v) => Math.min(W.grid - 1, Math.max(0, v));

/** A cut of the World into bands of columns or rows; the border `mid` the wild strip between two lands, or at its `edge`
 * (the program's own cells: the strip belongs to the land before it). */
function partition({ by, bands, border = 'mid' }) {
  if (by === 'cell') {
    // every land's cell a region of its own (25 regions, the crater's included)
    const ax = (v) => clamp(Math.floor((v - (border === 'mid' ? W.wild / 2 : W.wild)) / W.step));
    return { count: W.plots, by, bands: [], border, ofPoint: (x, z) => ax(z) * W.grid + ax(x), ofPlot: (p) => p, name: (i) => 'land ' + i };
  }
  const bandOf = new Map();
  bands.forEach((b, i) => b.forEach((c) => bandOf.set(c, i)));
  const axis = (v) => clamp(Math.floor((v - (border === 'mid' ? W.wild / 2 : W.wild)) / W.step));
  return {
    count: bands.length, by, bands, border,
    ofPoint: (x, z) => bandOf.get(axis(by === 'col' ? x : z)),
    ofPlot: (p) => bandOf.get(by === 'col' ? colOf(p) : rowOf(p)),
    name: (i) => `${by}s ${bands[i].join(',')}`,
  };
}
const put = (g, key, value) => g.state.apply([[key, canon(value)]]);
const byN = (a, b) => a.n - b.n;

class Regions {
  constructor({ setup, part, mode }) {
    this.part = part; this.mode = mode; this.setup = setup;
    this.groups = []; // {g, regions: Set, quiet}
    this.pristine = null;
    this.moved = { units: 0, shots: 0, chars: 0 };
    this.merges = [];
    for (let r = 0; r < part.count; r++) {
      const g = new GameWorld({ game: GAME, share: SHARE });
      const su = g.setup(setup);
      if (su.ending !== 0) throw new Error('setup: ' + su.text);
      if (!this.pristine) this.pristine = new Map([...g.state.pairs()].filter(([k]) => k.startsWith('game/n/')));
      for (let p = 0; p < W.plots; p++) if (setup.owners[p]) put(g, 'game/u/' + p, g.read('game/u/' + p).filter((u) => part.ofPoint(u.x, u.z) === r));
      this.groups.push({ g, regions: new Set([r]), quiet: 0 });
    }
  }
  groupOf(region) { return this.groups.find((G) => G.regions.has(region)); }
  groupAt(x, z) { return this.groupOf(this.part.ofPoint(x, z)); }
  groupOfUnit(id, plot) { return this.groups.find((G) => (G.g.read('game/u/' + plot) || []).some((u) => u.id === id)); }
  /** One tick of every group's own run; then what crossed a border changes state. */
  tick(t) {
    const out = { fuel: [], kills: [] };
    for (const G of this.groups) {
      const r = G.g.tick(t);
      if (r.ending !== 0 || r.result.ok !== 1) throw new Error(`tick ${t}, ${[...G.regions]}: ended ${r.ending} ${r.text}, ${r.result && r.result.ok} ticks`);
      out.fuel.push({ regions: [...G.regions], fuel: r.fuel });
      for (const e of r.result.ev) if (e[0] === 'kill') out.kills.push([t, ...e.slice(1)]);
    }
    this.handoff(t);
    if (this.mode === 'merge') this.settle(t);
    out.sizes = this.groups.map((G) => G.regions.size);
    return out;
  }
  handoff(t) {
    const inbox = new Map(this.groups.map((G) => [G, { units: new Map(), pq: [], shots: [] }]));
    for (const G of this.groups) {
      const leaving = new Set();
      for (let p = 0; p < W.plots; p++) {
        if (!this.setup.owners[p]) continue;
        const us = G.g.read('game/u/' + p), stay = [];
        for (const u of us) {
          const to = this.groupAt(u.x, u.z);
          if (to === G) { stay.push(u); continue; }
          const box = inbox.get(to);
          if (!box.units.has(p)) box.units.set(p, []);
          box.units.get(p).push(u);
          if (u.pq) { leaving.add(u.id); box.pq.push(u.id); }
          this.moved.units++; this.moved.chars += canon(u).length;
          if (verbose) console.log(`  tick ${t}: unit ${u.id} of land ${p} crosses from ${[...G.regions]} to ${[...to.regions]}`);
        }
        if (stay.length !== us.length) put(G.g, 'game/u/' + p, stay);
      }
      if (leaving.size) put(G.g, 'game/pq', G.g.read('game/pq').filter((id) => !leaving.has(id)));
      const shots = G.g.read('game/shots');
      const keep = shots.filter((s) => this.groupAt(s.x, s.z) === G);
      if (keep.length !== shots.length) {
        for (const s of shots) { const to = this.groupAt(s.x, s.z); if (to !== G) { inbox.get(to).shots.push(s); this.moved.shots++; this.moved.chars += canon(s).length; } }
        put(G.g, 'game/shots', keep);
      }
    }
    for (const [G, box] of inbox) {
      for (const [p, us] of box.units) put(G.g, 'game/u/' + p, [...G.g.read('game/u/' + p), ...us].sort(byN));
      if (box.pq.length) put(G.g, 'game/pq', [...G.g.read('game/pq'), ...box.pq]);
      if (box.shots.length) put(G.g, 'game/shots', [...G.g.read('game/shots'), ...box.shots]);
    }
  }
  /** Two groups become one state and one run: each brings what is its own (the units and shots standing in it, the
   * stock, parts and nodes of its ground, the walk grid where it changed). */
  merge(A, B, t, why) {
    const g = new GameWorld({ game: GAME, share: SHARE });
    g.state.apply([...A.g.state.pairs()].map(([k, v]) => [k, v]));
    for (let p = 0; p < W.plots; p++) {
      if (this.setup.owners[p]) put(g, 'game/u/' + p, [...A.g.read('game/u/' + p), ...B.g.read('game/u/' + p)].sort(byN));
      if (B.regions.has(this.part.ofPlot(p))) for (const k of ['game/s/' + p, 'game/b/' + p, 'game/r/' + p]) { const v = B.g.state.get(k); if (v !== undefined) g.state.apply([[k, v]]); }
    }
    for (const k of ['game/shots', 'game/loot', 'game/pq']) put(g, k, [...A.g.read(k), ...B.g.read(k)]);
    for (const [k, v0] of this.pristine) {
      const a = A.g.state.get(k), b = B.g.state.get(k);
      if (b !== v0) { if (a !== v0 && a !== b) throw new Error('merge: both regions changed walk tile ' + k); g.state.apply([[k, b]]); }
    }
    const ca = A.g.read('game/cfg'), cb = B.g.read('game/cfg');
    if (ca.t !== cb.t) throw new Error('merge: the regions are at different ticks');
    put(g, 'game/cfg', { ...ca, wk: ca.wk + cb.wk });
    const M = { g, regions: new Set([...A.regions, ...B.regions]), quiet: 0 };
    this.groups = this.groups.filter((G) => G !== A && G !== B).concat([M]);
    this.merges.push({ tick: t, what: 'merge', regions: [...M.regions], why });
    return M;
  }
  /** A merged group parts again into its regions after twenty quiet ticks: no hostile order, no shot, every unit home. */
  settle(t) {
    for (const G of [...this.groups]) {
      if (G.regions.size < 2) continue;
      let quiet = G.g.read('game/shots').length === 0;
      for (let p = 0; quiet && p < W.plots; p++) for (const u of (this.setup.owners[p] ? G.g.read('game/u/' + p) : [])) {
        if (u.o.t === 'raid' || u.o.t === 'attack' || (u.ri !== null && u.rt > 0) || this.part.ofPoint(u.x, u.z) !== this.part.ofPlot(u.p)) { quiet = false; break; }
      }
      G.quiet = quiet ? G.quiet + 1 : 0;
      if (G.quiet < 20) continue;
      const pairs = [...G.g.state.pairs()].map(([k, v]) => [k, v]);
      const parts = [];
      for (const r of G.regions) {
        const g = new GameWorld({ game: GAME, share: SHARE });
        g.state.apply(pairs);
        const here = new Set();
        for (let p = 0; p < W.plots; p++) if (this.setup.owners[p]) { const us = g.read('game/u/' + p).filter((u) => this.part.ofPoint(u.x, u.z) === r); us.forEach((u) => here.add(u.id)); put(g, 'game/u/' + p, us); }
        put(g, 'game/pq', g.read('game/pq').filter((id) => here.has(id)));
        put(g, 'game/loot', g.read('game/loot').filter((l) => this.part.ofPoint(l.x, l.z) === r));
        parts.push({ g, regions: new Set([r]), quiet: 0 });
      }
      this.groups = this.groups.filter((X) => X !== G).concat(parts);
      this.merges.push({ tick: t, what: 'part', regions: [...G.regions] });
    }
  }
  /** An order goes to the region where its units stand; a craft or a weapon to the land's own region. */
  order(o, t) {
    const who = ownerName(o.plot), home = () => this.groupOf(this.part.ofPlot(o.plot));
    if (o.craft) return [home().g.craft(o.plot, o.craft.recipe, o.craft.times, who)];
    if (o.equip) return [(this.groupOfUnit(o.equip.unit, o.plot) || home()).g.equip(o.plot, o.equip.unit, o.equip.weapon, who)];
    if (this.mode === 'merge' && (o.order.type === 'raid' || o.order.type === 'attack')) {
      const tp = o.order.type === 'raid' ? o.order.plotId : o.order.target.plotId;
      if (tp !== undefined && tp !== null) {
        let T = this.groupOf(this.part.ofPlot(tp));
        for (const id of o.units) { const G = this.groupOfUnit(id, o.plot); if (G && G !== T) T = this.merge(G, T, t, `${o.order.type} by land ${o.plot} on land ${tp}`); }
      }
    }
    const by = new Map();
    for (const id of o.units) { const G = this.groupOfUnit(id, o.plot); if (!G) continue; if (!by.has(G)) by.set(G, []); by.get(G).push(id); }
    return [...by].map(([G, ids]) => G.g.order(o.plot, ids, o.order, who));
  }
  units() {
    const out = new Map();
    for (const G of this.groups) for (let p = 0; p < W.plots; p++) for (const u of (this.setup.owners[p] ? G.g.read('game/u/' + p) : [])) { if (out.has(u.id)) throw new Error('unit ' + u.id + ' is in two regions'); out.set(u.id, u); }
    return out;
  }
  /** What a region owns of the ground, read from the region it belongs to. */
  ground(p) { const g = this.groupOf(this.part.ofPlot(p)).g; return { s: g.state.get('game/s/' + p), b: g.state.get('game/b/' + p), r: g.state.get('game/r/' + p) }; }
}

function fieldsDiffer(a, b) { return Object.keys({ ...a, ...b }).filter((k) => canon(a[k] === undefined ? null : a[k]) !== canon(b[k] === undefined ? null : b[k])); }

function runCase(name, part, mode) {
  const s = situation(name);
  const setup = setupOf(s.world, s.owners, 1, SHARE, { work: !!s.work });
  // --free-paths: the game's limit of path searches a tick (16, and 40,000 cells, for the whole World) lifted in both
  // ways of running, to show which differences come from that limit alone
  if (process.argv.includes('--free-paths')) setup.num = { ...setup.num, nav: { ...setup.num.nav, perTick: 100000, budget: 100000000 } };
  const ref = new GameWorld({ game: GAME, share: SHARE });
  if (ref.setup(setup).ending !== 0) throw new Error('reference setup');
  const R = new Regions({ setup, part, mode });
  const rec = runCase.rec.get(name) || record(name);
  runCase.rec.set(name, rec);
  const out = { name, mode, border: part.border, first: null, unitTicks: 0, differing: 0, refFuel: 0, sumFuel: 0, byRegion: {}, worstGroup: 0, refKills: [], kills: [], causes: new Map() };
  for (let t = 0; t <= rec.ticks; t++) {
    if (t > 0) {
      const r = ref.tick(t);
      out.refFuel += r.fuel;
      for (const e of r.result.ev) if (e[0] === 'kill') out.refKills.push([t, ...e.slice(1)]);
      const q = R.tick(t);
      for (const f of q.fuel) { out.sumFuel += f.fuel; out.worstGroup = Math.max(out.worstGroup, f.fuel); const key = f.regions.sort().map((i) => part.name(i)).join(' + '); out.byRegion[key] = out.byRegion[key] || { fuel: 0, ticks: 0, worst: 0 }; out.byRegion[key].fuel += f.fuel; out.byRegion[key].ticks++; out.byRegion[key].worst = Math.max(out.byRegion[key].worst, f.fuel); }
      out.kills.push(...q.kills);
      out.largest = Math.max(out.largest || 0, ...q.sizes);
      // the regions a land's node runs with its own, summed over the regions and the ticks
      out.together = (out.together || 0) + q.sizes.reduce((a, n) => a + n * n, 0);
      const a = ref.units(), b = R.units();
      for (const [id, u] of a) {
        out.unitTicks++;
        const v = b.get(id);
        if (v && canon(u) === canon(v)) continue;
        out.differing++;
        if (!out.causes.has(id)) {
          const fields = v ? fieldsDiffer(u, v) : ['missing'];
          const here = part.ofPoint(u.x, u.z), home = part.ofPlot(u.p);
          out.causes.set(id, { tick: t, fields, land: u.p, stands: part.name(here), home: part.name(home), ref: v ? Object.fromEntries(fields.map((k) => [k, u[k]])) : null, got: v ? Object.fromEntries(fields.map((k) => [k, v[k]])) : null });
        }
        if (out.first === null) out.first = t;
      }
    }
    if (t === rec.ticks) break;
    for (const o of rec.orders.filter((x) => x.tick === t)) {
      const who = ownerName(o.plot);
      const r1 = o.craft ? ref.craft(o.plot, o.craft.recipe, o.craft.times, who) : o.equip ? ref.equip(o.plot, o.equip.unit, o.equip.weapon, who) : ref.order(o.plot, o.units, o.order, who);
      const r2 = R.order(o, t);
      if ((r1.ending === 0) !== r2.every((x) => x.ending === 0) && verbose) console.log(`  tick ${t}: an order ended ${r1.ending} in one world and ${r2.map((x) => x.ending)} in the regions`);
    }
  }
  // the end: every land's stock, parts and nodes, read where they belong
  out.ground = [];
  for (let p = 0; p < W.plots; p++) {
    const g = R.ground(p);
    for (const [k, key] of [['s', 'game/s/'], ['b', 'game/b/'], ['r', 'game/r/']]) if (g[k] !== ref.state.get(key + p)) out.ground.push(key + p);
  }
  out.sameKills = canon(out.kills.slice().sort()) === canon(out.refKills.slice().sort());
  const gk = rec.kills.map((k) => k.slice(0, 3)), ek = out.kills.map((k) => k.slice(0, 3));
  out.gameKills = canon(gk) === canon(ek);
  out.refGameKills = canon(gk) === canon(out.refKills.map((k) => k.slice(0, 3)));
  out.moved = R.moved; out.merges = R.merges; out.ticks = rec.ticks; out.nKills = out.refKills.length;
  return out;
}
runCase.rec = new Map();

// each situation with the cut that puts its two lands in two regions (three regions in all: the third is far)
const CUTS = {
  'raid-work': { by: 'col', bands: [[0, 1], [2, 3], [4]], lands: 'raiders of land 14 (cols 4) on land 13 (cols 2,3)' },
  'guard-raid': { by: 'row', bands: [[0], [1, 2], [3, 4]], lands: 'raiders of land 2 (rows 0) on land 7 (rows 1,2)' },
  ruin: { by: 'col', bands: [[0, 1], [2, 3], [4]], lands: 'crossbows of land 14 (cols 4) on the crates and the well of land 13 (cols 2,3)' },
  ballista: { by: 'col', bands: [[0], [1], [2, 3, 4]], lands: 'archers of land 7 (cols 2,3,4) on a wall of land 6 (cols 1), its ballista shooting back' },
  dying: { by: 'col', bands: [[0], [1], [2, 3, 4]], lands: 'hunters of land 16 (cols 1) on the settlers of land 17 (cols 2,3,4)' },
  busy: { by: 'col', bands: [[0, 1], [2, 3], [4]], lands: 'every land raiding, guarding or attacking its east neighbour' },
};
// --cells: every land's cell a region of its own, merged while they fight: how far a fight spreads
if (process.argv.includes('--cells')) {
  for (const name of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
    const r = runCase(name, partition({ by: 'cell' }), 'merge');
    const same = r.first === null && r.sameKills && r.ground.length === 0;
    console.log(`\n== ${name}, every land a region of its own (25), merged while they fight: ${same ? 'THE SAME as one world' : 'DIFFERS from one world'} (${f0(r.unitTicks - r.differing)} of ${f0(r.unitTicks)} unit-ticks equal${r.first === null ? '' : ', first difference at tick ' + r.first}; kills (${r.nKills}) ${r.sameKills ? 'equal' : 'differ'}; ground ${r.ground.length ? 'differs in ' + r.ground.join(', ') : 'equal'})`);
    console.log(`   merges and partings: ${r.merges.length}; the largest group run as one: ${r.largest} lands' regions; a land's node runs on average ${(r.together / (r.ticks * W.plots)).toFixed(2)} regions (1.00: its own alone; 25: the whole World)`);
    console.log(`   crossed a border between groups: ${r.moved.units} units, ${r.moved.shots} shots`);
    for (const m of r.merges.slice(0, 12)) console.log(`   tick ${m.tick}: ${m.what} ${m.regions.join(' + ')}${m.why ? ' (' + m.why + ')' : ''}`);
    if (r.merges.length > 12) console.log(`   ... ${r.merges.length - 12} more`);
    let shown = 0;
    for (const [id, c] of r.causes) { if (shown++ >= 3) break; console.log(`   unit ${id} (land ${c.land}, standing in ${c.stands}) first differs at tick ${c.tick} in ${c.fields.join(', ')}: one world ${JSON.stringify(c.ref).slice(0, 200)} / regions ${JSON.stringify(c.got).slice(0, 200)}`); }
  }
  process.exit(0);
}
const names = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--share'));
const t0 = performance.now();
for (const name of names.length ? names : ['raid-work', 'guard-raid']) {
  const cutOf = CUTS[name];
  if (!cutOf) { console.log(`${name}: no cut is written for it (${Object.keys(CUTS).join(', ')})`); continue; }
  console.log(`\n== ${name}: ${cutOf.lands}; three regions: ${cutOf.bands.map((b) => `${cutOf.by}s ${b.join(',')}`).join(' | ')}`);
  for (const [mode, border] of [['handoff', 'mid'], ['handoff', 'edge'], ['merge', 'mid']]) {
    const r = runCase(name, partition({ ...cutOf, border }), mode);
    const same = r.first === null && r.sameKills && r.ground.length === 0;
    console.log(`-- ${mode}, the border ${border === 'mid' ? 'in the middle of the wild strip' : 'at the edge of the land after it'}: ${same ? 'THE SAME as one world' : 'DIFFERS from one world'}`);
    console.log(`   every unit after every tick: ${f0(r.unitTicks - r.differing)} of ${f0(r.unitTicks)} unit-ticks equal${r.first === null ? '' : `, the first difference at tick ${r.first}`}; kills (${r.nKills}) ${r.sameKills ? 'equal' : 'DIFFER'}; the game's own kills (sim/) ${r.gameKills ? 'equal' : 'differ'} (one world against the game: ${r.refGameKills ? 'equal' : 'differ'}); stock, parts and nodes at the end: ${r.ground.length ? 'differ in ' + r.ground.join(', ') : 'equal for all 25 plots'}`);
    console.log(`   crossed a border: ${r.moved.units} units, ${r.moved.shots} shots, ${f0(r.moved.chars)} characters in all${r.merges.length ? '; ' + r.merges.map((m) => `tick ${m.tick}: ${m.what} ${m.regions.map((i) => cutOf.by + 's ' + cutOf.bands[i].join(',')).join(' + ')}${m.why ? ' (' + m.why + ')' : ''}`).join('; ') : ''}`);
    console.log(`   fuel of ${r.ticks} ticks: one world ${f0(r.refFuel)}; the regions together ${f0(r.sumFuel)}; ${Object.entries(r.byRegion).map(([k, v]) => `[${k}] ${f0(v.fuel / v.ticks)} a tick over ${v.ticks} ticks (worst ${f0(v.worst)})`).join('; ')}`);
    let shown = 0;
    for (const [id, c] of r.causes) { if (shown++ >= 4) { console.log(`   ... and ${r.causes.size - 4} more units`); break; } console.log(`   unit ${id} (land ${c.land}, home ${c.home}, standing in ${c.stands}) first differs at tick ${c.tick} in ${c.fields.join(', ')}: one world ${JSON.stringify(c.ref).slice(0, 220)} / regions ${JSON.stringify(c.got).slice(0, 220)}`); }
  }
}
console.log(`\n(${Math.round(performance.now() - t0)} ms)`);
