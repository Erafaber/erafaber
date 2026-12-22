// The measurement of the price test: the time per unit of fuel of every case of price-cases.js
// (versions 1 and 2), the same code in Node and in a browser. A whole call is timed (the input copied in, the program,
// the result written out and its digest), because that is what a node spends for the fuel.
//
// Stable on a loaded machine: load only ever adds time, so each case keeps the smallest time per
// unit of several rounds (each round at least `ms` long); the ordinary time is measured the same
// way, before and after the worst cases, and its smallest value is used. A case over the factor is
// measured again, up to `retries` times, before it counts as a failure.

import { compile, run, PRICE_FACTOR, MemoryStore, declareReach } from '../src/box.js';
import { TRADE_REACH } from './vector-defs.js';
import { ordinaryCases, WORST, WORST_V2, WORST_V3, WORST_V4, WORST_V5, WORST_V6, REPRICED_IN_V4 } from './price-cases.js';
import { P1_INPUT, p2Input, p3Input } from './samples.js';

/** The samples the ordinary time is measured on, from the texts of the vectors' programs. */
export function samplesOf(files) {
  return {
    p1: files['programs/p1-craft.era'], p2: files['programs/p2-needs.era'], p3: files['programs/p3-path.era'], p4: files['programs/p4-runaway.era'],
    p1Input: JSON.stringify(P1_INPUT), p2Input12: JSON.stringify(p2Input(12)), p2Input1000: JSON.stringify(p2Input(1000)), p3Input: JSON.stringify(p3Input(false)),
  };
}

const now = () => globalThis.performance.now();

/** Nanoseconds per unit of one case: the smallest over `rounds` rounds of at least `ms` each. */
export function perUnit(c, ms = 30, rounds = 3) {
  const c0 = compile(c.source, c.version || 1);
  if (!c0.ok) throw new Error(c.id + ': ' + c0.text);
  const p = c0.program, input = c.input ? c.input() : 'null';
  // version 2: the options are made once; a run that does not end ok leaves its store as it was
  const budget = { fuel: c.fuel || 2000000, ...(c.options ? c.options() : {}) };
  const first = run(p, input, budget);
  if (first.ending === 5) throw new Error(c.id + ': refused, ' + first.text);
  for (let i = 0; i < 3; i++) run(p, input, budget); // warm up
  let best = Infinity, runs = 0;
  for (let r = 0; r < rounds; r++) {
    let fuel = 0, n = 0;
    const t0 = now();
    let t = t0;
    do { fuel += run(p, input, budget).fuel; n++; t = now(); } while (t - t0 < ms || n < 2);
    runs += n;
    const ns = ((t - t0) * 1e6) / fuel;
    if (ns < best) best = ns;
  }
  return { id: c.id, of: c.of || 'ordinary', ns: best, fuel: first.fuel, ending: first.name, runs };
}

/**
 * The whole test. Returns {ordinary, factor, rows, worst, worstV4, passed}: `ordinary` is the median time
 * per unit of the samples, every row of WORST has its ratio to it, `passed` is true when every
 * ratio is at most PRICE_FACTOR (after the retries); `worstV4` is the worst row of the work a program of
 * Era version 4 can do (every row but those of earlier versions whose price version 4 changed: REPRICED_IN_V4).
 */
export function priceTest(samples, { ms = 30, rounds = 3, retries = 2 } = {}) {
  const ordinaryRound = () => ordinaryCases(samples).map((c) => perUnit(c, ms, rounds));
  const before = ordinaryRound();
  const rows = [...WORST, ...WORST_V2, ...WORST_V3, ...WORST_V4, ...WORST_V5, ...WORST_V6].map((c) => ({ case: c, ...perUnit(c, ms, rounds) }));
  const after = ordinaryRound();
  const ordinaryRows = before.map((b, i) => (after[i].ns < b.ns ? after[i] : b));
  const sorted = ordinaryRows.map((r) => r.ns).sort((x, y) => x - y);
  const ordinary = sorted[(sorted.length - 1) >> 1];
  for (const row of rows) {
    for (let k = 0; k < retries && row.ns / ordinary > PRICE_FACTOR; k++) {
      const again = perUnit(row.case, ms * 2, rounds + 2);
      if (again.ns < row.ns) row.ns = again.ns;
    }
    row.ratio = row.ns / ordinary;
    delete row.case;
  }
  const worst = rows.reduce((w, r) => (r.ratio > w.ratio ? r : w), rows[0]);
  const v4 = rows.filter((r) => !REPRICED_IN_V4.includes(r.id));
  const worstV4 = v4.reduce((w, r) => (r.ratio > w.ratio ? r : w), v4[0]);
  return { ordinary, ordinaryRows, factor: PRICE_FACTOR, rows, worst, worstV4, passed: rows.every((r) => r.ratio <= PRICE_FACTOR) };
}

/** Calls a second of the samples (the study's inputs), each the best of `rounds` rounds of `ms`: a whole call, text in, result and digest out. */
export function speed(files, { ms = 300, rounds = 5 } = {}) {
  const s = samplesOf(files);
  const out = {};
  for (const [id, source, input] of [['P1 craft', s.p1, s.p1Input], ['P2 needs, 12 units', s.p2, s.p2Input12], ['P2 needs, 1000 units', s.p2, s.p2Input1000], ['P3 path', s.p3, s.p3Input]]) {
    const p = compile(source).program;
    for (let i = 0; i < 50; i++) run(p, input);
    let best = 0;
    for (let r = 0; r < rounds; r++) {
      let n = 0;
      const t0 = now();
      let t = t0;
      while (t - t0 < ms) { run(p, input); n++; t = now(); }
      const perSecond = n / ((t - t0) / 1000);
      if (perSecond > best) best = perSecond;
    }
    out[id] = { callsPerSecond: best, fuel: run(p, input).fuel };
  }
  // Era version 2: a trade (two reads and two writes for each party), run by the host and called
  // by another program; the two directions alternate, so every call ends ok and is applied
  const T = files['programs/trade.era'];
  const trade = compile(T, 2).program, reach = declareReach(TRADE_REACH).reach;
  const store = new MemoryStore({ 'goods/alice/wood': '100000', 'goods/bob/wood': '100000', 'coins/alice': '100000', 'coins/bob': '100000' });
  const inputs = [JSON.stringify({ seller: 'alice', buyer: 'bob', item: 'wood', amount: 3, price: 2 }), JSON.stringify({ seller: 'bob', buyer: 'alice', item: 'wood', amount: 3, price: 2 })];
  const market = compile('fn main(input) { return call("trade", input); }', 2).program;
  const programs = { trade: { program: trade, reach: TRADE_REACH } };
  for (const [id, p, options] of [['trade', trade, { store, reach }], ['trade called by another program', market, { store, reach: { write: ['goods/*', 'coins/*'] }, programs }]]) {
    let k = 0;
    const one = () => { const r = run(p, inputs[k & 1], options); k++; if (r.ending !== 0) throw new Error(id + ': ' + r.name + ' ' + r.text); return r; };
    for (let i = 0; i < 50; i++) one();
    let best = 0;
    for (let r = 0; r < rounds; r++) {
      let n = 0;
      const t0 = now();
      let t = t0;
      while (t - t0 < ms) { one(); n++; t = now(); }
      const perSecond = n / ((t - t0) / 1000);
      if (perSecond > best) best = perSecond;
    }
    out[id] = { callsPerSecond: best, fuel: one().fuel };
  }
  return out;
}
