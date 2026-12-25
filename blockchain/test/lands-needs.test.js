// Needs and timers as values at a tick (blockchain/CONTRACT.md row 10; game/README.md, "Needs and timers"): the jump over many ticks in the lands' own text beside the
// game's rule and beside one subtraction after another; what a land's keys say of its needs at every tick beside the game, through chain.world `needs` and through
// lands.js; and the first tick at which a need is looked at again beside a land that looks at every tick. Each count sees a fault put in the text on purpose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEEDS } from '../../sim/rules.js';
import { CRATER_PLOT } from '../../sim/config.js';
import { TICK_DT } from '../../sim/world.js';
import { Lands, WORLD, later } from '../game/lands.js';
import { LANDS, NUM } from '../game/situations.mjs';
import { fromD, toD } from '../game/numbers.mjs';
import { lockstep } from './game-lockstep.js';
import { settled } from './lands-programs.js';
import { TEXTS, besieged, dice, place, tell, withFault } from './lands-war.js';

const J = JSON.stringify, KINDS = ['hunger', 'thirst', 'energy'], LAST = 20000;
/** The game's own steps (sim/needs.js _tickNeeds, _tickCare), a tick each. */
const falls = [1, NEEDS.WORK_MULT].flatMap((mult) => KINDS.map((k) => ({ c: NEEDS[k].decayPerS * mult * TICK_DT, up: false, step: (v) => Math.max(0, v - NEEDS[k].decayPerS * mult * TICK_DT) })));
const rises = [NEEDS.energy.groundRecoverPerS, NEEDS.energy.bedRecoverPerS].map((r) => ({ c: r * TICK_DT, up: true, step: (v) => v + r * TICK_DT }));
/** Texts of land.era and of world.era with a view that answers a list of jumps: [x, c, n, up, c2, n2, up2]. */
const jumping = (texts, of) => ({ ...texts, [of]: texts[of] + '\nview fn jumps(x) { let out = []; for q in x.list { push(out, glide(glide(q[0], q[1], q[2], q[3]), q[4], q[5], q[6])); } return out; }\n' });
const sorts = (rate) => (a, b) => rate(a) - rate(b);

/** Runs of 20,000 ticks at two rates one after the other, each read at `reads` ticks: what the text answers beside the steps. -> how many were compared and how many parted. */
function jumps(texts, of, { random, reads, seed = 1 }) {
  const roll = dice(seed), g = new Lands(jumping(texts, of)), all = [...falls, ...rises], runs = [];
  const start = () => { const v = 1 + roll(1e6) / 1e4 + roll(1e9) / 1e14; return roll(3) ? v : v / 2 ** roll(12); };
  // edges: powers of two and their neighbours, zero, whole numbers of falls, the lines of the game, the least there is of a need. Ties: a rise over a power of two whose
  // first step there falls between two doubles, where the next rounds the other way
  const tied = Array.from({ length: 12 }, (_, i) => 0.16332851601349532 + i * 2 ** -55);
  const near = (v) => [v, v + v * 2 ** -52, v - v * 2 ** -53];
  const built = [0, ...tied, ...[0.0009765625, 0.0078125, 0.25, 1, 2, 4, 8, 16, 32, 64].flatMap(near), ...[100, NEEDS.LOW_AT, NEEDS.energy.wakeAt].flatMap(near), ...falls.flatMap((f) => [f.c, 2 * f.c, 3 * f.c, 1000 * f.c, f.c / 2])];
  for (const a of all) for (const b of all) for (const v of built) runs.push([v, a, b, roll(3) ? roll(400) : roll(LAST)]);
  for (let i = 0; i < random; i++) runs.push([start(), all[roll(all.length)], all[roll(all.length)], roll(2) ? roll(LAST) : roll(200)]);
  let count = 0, parted = 0, list = [], want = [], fuel = 0, jump = 0, stopped = '';
  const flush = () => { if (!list.length) return; const r = g.call('chain.' + of, 'jumps', { list }, 'anyone', 1e7); if (r.ending !== 0) { stopped = r.text; parted += list.length; } else r.result.forEach((d, i) => { count++; if (fromD(d) !== want[i]) parted++; }); fuel += r.fuel; list = []; want = []; };
  for (const [v0, a, b, turn] of runs) {
    const at = [...new Set([0, 1, 2, 3, 4, turn, turn + 1, turn + 2, LAST, ...Array.from({ length: reads }, () => roll(LAST + 1))])].filter((n) => n <= LAST).sort(sorts((n) => n));
    let v = v0, i = 0;
    for (let n = 0; i < at.length; n++) {
      if (n === at[i]) {
        list.push([toD(v0), toD(a.c), Math.min(n, turn), a.up, toD(b.c), Math.max(0, n - turn), b.up]); want.push(v); i++;
        if (later(later(v0, a.c, Math.min(n, turn), a.up), b.c, Math.max(0, n - turn), b.up) !== v) jump++;
      }
      v = (n < turn ? a : b).step(v);
    }
    if (list.length > 1000) flush();
  }
  flush();
  return { count, parted, jump, fuel, stopped };
}

test('the jump of the lands and of chain.world is the game\'s steps one by one, to the last bit: 64 pairs of rates, ties, powers of two, zero, 0 to 20,000 ticks', { timeout: 60000 }, (t) => {
  for (const [i, k] of KINDS.entries()) for (const w of [0, 1]) assert.equal(fromD(NUM.need.dec[i][w]), falls[3 * w + i].c, k);
  assert.deepEqual([fromD(NUM.need.gnd), fromD(NUM.need.bed)], rises.map((r) => r.c));
  const land = jumps(TEXTS, 'land', { random: 4000, reads: 22 }), world = jumps(TEXTS, 'world', { random: 300, reads: 10, seed: 2 });
  t.diagnostic(J({ land, world }));
  assert.ok(land.count > 200000, 'compared ' + land.count);
  assert.deepEqual([land.parted, land.jump, world.parted, world.jump], [0, 0, 0, 0], land.stopped + world.stopped);
});

test('the count of the jump sees a fault: one step too many before a power of two, a tie taken for even', { timeout: 60000 }, () => {
  for (const [a, b] of [['let j = min(n, (end - b[0]) / d);', 'let j = min(n, (end - b[0]) / d + 1);'], ['if b[0] > 0 and a[1] == b[1] and (a[1] == x[1] or not up) {', 'if b[0] > 0 and a[1] == b[1] {'], ['  if n < 1 { return x; }\n  if up {', '  if n < 1 and n > 1 { return x; }\n  if up {']]) {
    assert.ok(jumps(withFault(a, b), 'land', { random: 0, reads: 4 }).parted > 0, a);
  }
});

/** The lands of a situation, whose needs are said by chain.world `needs`: what others read of a land is what the last block left, so it is asked at the start of the next. */
class Asked extends Lands {
  asked = 0; written = 0; turns = 0; next = 0; asleep = 0; #ask = null; #kept = new Map();
  tick(t) {
    const r = super.tick(t);
    for (const p of this.owners.keys()) { const text = this.state.get(this.name(p) + '/units'); this.turns++; if (this.#kept.get(p) !== text) { this.written++; this.#kept.set(p, text); } }
    return r;
  }
  block() {
    super.block();
    if (this.height % 21 === 5) for (const p of this.owners.keys()) for (const far of [0, 700]) {
      const turn = this.own(p, 'turn'); if (turn === null) continue;
      const r = this.call(WORLD, 'needs', { plot: p, ...(far ? { t: turn.t + far } : {}) }, null), said = this.needs(p, far ? turn.t + far : null);
      assert.equal(r.ending, 0, r.text); assert.deepEqual(r.result, said); this.asked++;
      for (const u of Object.values(said.units)) if (!far) { assert.ok(u.due === 0 || u.due > turn.t, 'a due tick is one to come'); this.next = Math.max(this.next, u.due - turn.t); }
    }
  }
  own(p, k) { const v = super.own(p, k); if (k !== 'units' || !v) return v; const said = this.needs(p).units; return v.map((u) => ({ ...u, needs: said[u.id].needs })); }
}
test('at every tick of the game\'s own situations the keys of a land say its needs: chain.world `needs` and lands.js, though most ticks write no unit', { timeout: 60000 }, (t) => {
  const seen = {}, cares = new Set();
  for (const [name, only] of [['hunger', LANDS.slice(0, 8)], ['gather', LANDS.slice(0, 5)], ['craft', LANDS.slice(0, 5)]]) {
    let g; const r = lockstep(name, { make: () => (g = new Asked(TEXTS)), lifted: true, only });
    for (const c of r.cares) cares.add(c);
    seen[name] = { compared: r.compared, parted: r.parted.length, asked: g.asked, written: g.written, turns: g.turns, next: g.next, states: [...r.states].sort().join(' ') };
    assert.ok(g.asked > 20 && g.written < g.turns * (name === 'hunger' ? 0.3 : 0.95) && g.next > 100, name + J(seen));
  }
  t.diagnostic(J(seen)); t.diagnostic([...cares].sort().join(' '));
  assert.ok(['drink', 'eat', 'sleep'].every((c) => cares.has(c)) && /harvesting/.test(seen.gather.states), J(seen));
});

test('what chain.world `needs` answers: nothing for a plot nobody holds, no tick that is past, and a cost that a tick far away does not raise', { timeout: 60000 }, (t) => {
  const { g, V } = besieged({ n: 12, some: [6, 7], at: () => null }), now = g.own(V, 'turn').t, ask = (x) => g.call(WORLD, 'needs', x, null);
  assert.deepEqual(ask({ plot: 5 }).result, {}); assert.deepEqual(ask({ plot: CRATER_PLOT }).result, {});
  assert.match(ask({ plot: V, t: now - 1 }).text, /past/);
  // needs at their most binades: a little more than powers of two on the way down from 100; awake, asleep on the ground, in a bed. Asked in the block after: a view sees the last block's keys
  const sleep = (bed) => ({ ...g.own(V, 'units')[0].care, away: false, bed, bite: [0, 0], blocked: 0, doing: now, from: [], kind: 'sleep', need: 2, on: true, station: bed ? 'a bed' : '', time: now, wild: false, x: 0, z: 0 });
  const cost = ['awake', 'ground', 'bed'].map((how) => {
    g.put(V, 'units', g.own(V, 'units').map((u, i) => ({ ...u, at: now, care: how === 'awake' ? {} : sleep(how === 'bed'), needs: [100, 99.9 - i, 0.5 * i].map(toD) }))); g.block();
    return [0, 10, 1000, 100000, 2 ** 40, 2 ** 52].map((n) => { const x = ask({ plot: V, t: now + n }); assert.deepEqual(x.result, g.needs(V, now + n), how + ' ' + n); return x; });
  });
  t.diagnostic(J(cost.map((l) => l.map((x) => x.fuel))));
  assert.ok(Math.max(...cost.flat().map((x) => x.fuel)) <= 80000);
  assert.deepEqual(cost.map((l) => Object.values(l.at(-1).result.units)[0].needs), [[[0, 0], [0, 0], [0, 0]], [[0, 0], [0, 0], toD(100)], [[0, 0], [0, 0], toD(100)]]);
});

test('chain.world `needs` and lands.js say the same of a unit killed by a message (nothing), and in the middle of a tick, of units that have done it and of those that have not', { timeout: 60000 }, () => {
  const { g, V, A } = besieged({ n: 12, some: [6, 7], at: () => null }), ask = () => g.call(WORLD, 'needs', { plot: V }, null).result, [dead, ...rest] = g.own(V, 'units').map((u) => u.id);
  for (let n = 1, k = 0; k < 40 && g.read(g.name(V) + '/seen').some((u) => u.id === dead); k++) { const r = tell(g, V, g.name(A ?? 7), [[0, dead, 'x', 4, 5, g.height, 0]], n++); assert.equal(r.ending, 0, r.text); g.block(); }
  assert.ok(g.read(g.name(V) + '/units').some((u) => u.id === dead), 'its land had no turn since: it is still in `units`');
  assert.deepEqual([ask(), Object.keys(ask().units).sort()], [g.needs(V), rest.sort()]);
  // turns of as little fuel as end within a tick
  let middle = 0;
  g.put(V, 'units', g.own(V, 'units').map((u, i) => ({ ...u, again: 100000 + i, needs: [90 - i, 80, 70].map(toD), order: { type: 'move', x: 130000 + 9000 * i, z: 340000 }, ready: 100000, wait: [100000, 100001, 0] })));
  for (let k = 0; k < 60; k++) {
    g.block(); const r = g.turn(V, { fuel: 105000 + 3000 * (k % 30) }); assert.equal(r.ending, 0, r.text); g.block();
    const turn = g.own(V, 'turn'); if (turn.middle && turn.after > 0) middle++;
    assert.deepEqual(ask(), g.needs(V), 'turn ' + k);
  }
  assert.ok(middle > 3, 'turns cut within a tick: ' + middle);
});

/**
 * Two lands of twelve whose units change what they do at random, a tick a block: one with land.era, one that looks at every unit's needs at every tick. The same at every tick,
 * or [the tick at which they part]. {parted, ticks, looks: how often the first found a unit due, acts: how often a unit's care or low needs changed then}
 */
function due(texts, seed, ticks) {
  const always = withFault('  let F = w.need.fix; let c = u.care;', '  if w.need.low[1] > 0 { return; }\n  let F = w.need.fix; let c = u.care;');
  const lands = [texts, always].map((x) => besieged({ n: 12, V: 6, some: [6], texts: x, ticks: 1, weapon: 0 }).g), roll = dice(seed), nodes = Object.keys(lands[0].own(6, 'nodes'));
  const lines = [25, 35, 20, 40, 15, 60, 0.3, 90], at = Array.from({ length: 12 }, () => KINDS.map(() => toD(roll(5) ? lines[roll(lines.length)] + roll(100) / 25 : 100 - roll(50))));
  for (const g of lands) place(g, 6, g.own(6, 'units').map((u, i) => ({ ...u, needs: at[i] })));
  let looks = 0, acts = 0, before = null;
  for (let t = 0; t < ticks; t++) {
    if (roll(12) === 0) {
      const units = lands[0].own(6, 'units').filter(() => roll(4) === 0).map((u) => u.id), kind = roll(5);
      const order = [{ type: 'home' }, { type: 'idle' }, { type: 'gather', nodeId: nodes[roll(nodes.length)] }, { type: 'move', x: 150000 + roll(180) * 1000, z: 150000 + roll(180) * 1000 }, { type: 'guard', x: 90000 + roll(300) * 1000, z: 200000 }][kind];
      const r = lands.map((g) => { g.block(); return units.length ? g.order(6, units, order).ending : 0; });
      assert.equal(r[0], r[1]);
    } else for (const g of lands) g.block();
    const was = lands[0].needs(6);
    for (const g of lands) { const r = g.turn(6); assert.equal(r.ending, 0, r.text); }
    const [a, b] = lands.map((g) => settled(g.pairs(6)));
    if (a !== b) return { parted: t, looks, acts };
    const now = new Map(lands[0].own(6, 'units').map((u) => [u.id, J([u.care.kind, u.care.on, u.low])]));
    if (before) for (const [id, k] of now) { const u = was.units[id]; if (u && u.due === was.t + 1) looks++; if (k !== before.get(id)) acts++; }
    before = now;
  }
  return { parted: null, looks, acts };
}

test('a need is looked at no later than the rule that looks at every tick acts: units that change what they do at random, the same at every tick', { timeout: 60000 }, (t) => {
  const all = [1, 2, 3, 4].map((seed) => due(TEXTS, seed, 420));
  t.diagnostic(J(all));
  assert.ok(all.every((x) => x.parted === null && x.acts > 20), J(all));
});

test('the comparison sees a due tick that is late: by three ticks, for a unit abroad, for a wait that ends', { timeout: 60000 }, () => {
  for (const [a, b] of [['(d - 9999) / s + 1)', '(d - 9999) / s + 4)'], ['if u.home { line = F.seek; }', 'line = F.ab;'], ['max(u.wait[j], u.hold)', 'max(u.wait[j], u.hold + 40)']]) {
    assert.ok([1, 2, 3, 4].some((seed) => due(withFault(a, b), seed, 420).parted !== null), a);
  }
});
