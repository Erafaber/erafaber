// Timing of one case on one copy of the box, the same in Node and in a browser: blockchain/test/price-measure.js's
// method (a whole call is timed, the input copied in, the program, the result written out and its digest; each case
// keeps the smallest time a unit of several rounds, since load only ever adds time), with the box given by `base`
// (lib/make-box.mjs) instead of blockchain/src.
//
//   const box = await boxOf(base)
//   perUnit(box, c, ms, rounds)       -> {id, of, ns (a unit of fuel), fuel, nsRun (a run), ending, runs}
//   ordinary(box, samples, ms, rounds)-> {ns: the median of the five samples, rows}
//   priceRun({ base, samples, ms, rounds, only })  every case of blockchain/test/price-cases.js: {ordinary, rows: [... ratio]}
import { ordinaryCases, WORST, WORST_V2, WORST_V3, WORST_V4, REPRICED_IN_V4 } from '../../../test/price-cases.js';

const now = () => globalThis.performance.now();
export async function boxOf(base = '') { return import(base + '/src/box.js'); }

export function perUnit(box, c, ms = 30, rounds = 3) {
  const c0 = box.compile(c.source, c.version || 1);
  if (!c0.ok) throw new Error(c.id + ': ' + c0.text);
  const p = c0.program, input = c.input ? c.input() : 'null';
  const budget = { fuel: c.fuel || 2000000, ...(c.options ? c.options() : {}) };
  const first = box.run(p, input, budget);
  if (first.ending === 5) throw new Error(c.id + ': refused, ' + first.text);
  for (let i = 0; i < 3; i++) box.run(p, input, budget);
  let best = Infinity, runs = 0, bestRun = Infinity;
  for (let r = 0; r < rounds; r++) {
    let fuel = 0, n = 0;
    const t0 = now();
    let t = t0;
    do { fuel += box.run(p, input, budget).fuel; n++; t = now(); } while (t - t0 < ms || n < 2);
    runs += n;
    const ns = ((t - t0) * 1e6) / fuel;
    if (ns < best) { best = ns; bestRun = ((t - t0) * 1e6) / n; }
  }
  return { id: c.id, of: c.of || 'ordinary', version: c.version || 1, ns: best, fuel: first.fuel, nsRun: bestRun, ending: first.name, runs };
}

export function ordinary(box, samples, ms = 30, rounds = 3) {
  const rows = ordinaryCases(samples).map((c) => perUnit(box, c, ms, rounds));
  const sorted = rows.map((r) => r.ns).sort((x, y) => x - y);
  return { ns: sorted[(sorted.length - 1) >> 1], rows };
}

/** The price test's measurement on a copy of the box: every worst case with its ratio to the ordinary time a unit. */
export async function priceRun({ base = '', samples, ms = 30, rounds = 3, only = null }) {
  const box = await boxOf(base);
  const before = ordinary(box, samples, ms, rounds);
  let cases = [...WORST, ...WORST_V2, ...WORST_V3, ...WORST_V4];
  if (only) cases = cases.filter((c) => only.some((o) => c.id.includes(o) || c.of === o));
  const rows = cases.map((c) => perUnit(box, c, ms, rounds));
  const after = ordinary(box, samples, ms, rounds);
  const ordRows = before.rows.map((b, i) => (after.rows[i].ns < b.ns ? after.rows[i] : b));
  const sorted = ordRows.map((r) => r.ns).sort((x, y) => x - y);
  const ord = sorted[(sorted.length - 1) >> 1];
  for (const r of rows) { r.ratio = r.ns / ord; r.repriced = REPRICED_IN_V4.includes(r.id); }
  return { ordinary: ord, ordinaryRows: ordRows, rows };
}

/** The ordinary time a unit on a copy of the box (for a browser's call). */
export async function ordinaryRun({ base = '', samples, ms = 30, rounds = 3 }) { return ordinary(await boxOf(base), samples, ms, rounds); }

/**
 * The short form of the price test for a slowed machine (3-slow.mjs): the ordinary samples, the worst cases named
 * (`ids`: exact ids of price-cases.js), and one of the game's cases (its time a unit of fuel spent, from block `warm` on).
 */
export async function slowRun({ base = '', samples, ids, ms = 30, rounds = 3, game = null, gameBase = null, warm = 5 }) {
  const box = await boxOf(base);
  const before = ordinary(box, samples, ms, rounds);
  const all = [...WORST, ...WORST_V2, ...WORST_V3, ...WORST_V4];
  const rows = ids.map((id) => { const c = all.find((x) => x.id === id); if (!c) throw new Error('slowRun: no case ' + id); return perUnit(box, c, ms, rounds); });
  const after = ordinary(box, samples, ms, rounds);
  const ordRows = before.rows.map((b, i) => (after.rows[i].ns < b.ns ? after.rows[i] : b));
  const sorted = ordRows.map((r) => r.ns).sort((x, y) => x - y);
  const ord = sorted[(sorted.length - 1) >> 1];
  for (const r of rows) r.ratio = r.ns / ord;
  let g = null;
  if (game) {
    const { runCase } = await import('./game-run.js');
    const r = await runCase({ base: gameBase === null ? base : gameBase, c: game.c, game: game.text || null });
    const bl = r.blocks.slice(warm);
    const msOf = bl.map((b) => b.runs.reduce((n, x) => n + x.ms + x.msApply, 0)).sort((a, b) => a - b), fuelOf = bl.map((b) => b.fuel).sort((a, b) => a - b);
    g = { ms: msOf[msOf.length >> 1], fuel: fuelOf[fuelOf.length >> 1] };
    g.ns = g.ms * 1e6 / g.fuel;
  }
  return { ordinary: ord, ordinaryRows: ordRows, rows, game: g };
}
