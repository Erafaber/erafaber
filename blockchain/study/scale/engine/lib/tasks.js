// The study's measurements, each a function of plain data that answers plain data: the same in Node and in a
// browser's worker (bench-worker.js). run.mjs gives them their inputs (the game's text and setups) and prints.
import { sha256 } from '../../../../src/box.js';
import { ordinaryCases, WORST, WORST_V2, WORST_V3 } from '../../../../test/price-cases.js';
import { P1_INPUT, p2Input, p3Input } from '../../../../test/samples.js';
import { programsOf } from '../../../../game/load.js';
import { runVectors } from '../../../../test/vectors.js';
import { engines } from './engines.js';
import { workCase, median } from './world.js';
import { kernelRun, kernelSource } from './kernel.js';
import { withDoubles, withFuel } from './variants.js';
import { Unsupported, stats as wasmStats, probeBytes, intBenchBytes } from './wasmgen.js';
import { stats as jsStats } from './jsgen.js';

const now = () => performance.now();
const spreadOf = (xs) => { const s = [...xs].sort((a, b) => a - b); return { median: s[s.length >> 1], least: s[0], most: s[s.length - 1] }; };
/** The game's text for a label: 'today' game.era; 'doubles', 'fuel', 'both' its variants (Era version 4). */
function gameOf(text, variant) {
  const { game, land } = programsOf(text);
  if (!variant) return { game, land, era: 3 };
  return { game: variant === 'doubles' ? withDoubles(game) : variant === 'fuel' ? withFuel(game) : withFuel(withDoubles(game)), land, era: 4 };
}

/** The game's tick on engines: rows {engine, variant, lands, n, fuel (median a block), ms (median a block), ns (spread over reps), trace}. */
export function tick({ game, setups, rows, reps = 3, ticks = 200, share = 10000000 }) {
  const out = [];
  for (const { engine, variant = '', lands, n } of rows) {
    const box = engines[engine](), g = gameOf(game, variant);
    const ns = [], ms = [];
    let r = null, first = 0;
    for (let i = 0; i < reps; i++) {
      r = workCase({ box, game: g.game, land: g.land, era: g.era, setup: setups[lands], n, ticks, share });
      const fuel = r.runs.reduce((a, x) => a + x.fuel, 0), t = r.runs.reduce((a, x) => a + x.ms, 0);
      ns.push(t * 1e6 / fuel); ms.push(median(r.runs.map((x) => x.ms)));
      if (i === 0) first = r.runs[0].ms;
    }
    out.push({ engine, variant, lands, n, fuel: median(r.runs.map((x) => x.fuel)), worstFuel: Math.max(...r.runs.map((x) => x.fuel)), ms: spreadOf(ms), ns: spreadOf(ns), firstBlockMs: first, trace: sha256(r.trace), ended: r.runs.every((x) => x.ending === 0 && x.done === n) });
  }
  return out;
}

/** The arithmetic kernel on engines: {engine, fuel, result, digest, ns}. */
export function kernel({ game, names, turns = 60, reps = 9 }) {
  return names.map((engine) => { const r = kernelRun(engines[engine](), game, turns, reps); return { engine, fuel: r.fuel, result: r.result, digest: r.digest, ms: r.ms, ns: r.ns }; });
}

// ---------------------------------------------------------------- the price test's question, for a candidate
const rep = (s, n) => { let o = ''; for (let i = 0; i < n; i++) o += s; return o; };
const loop = (body, pre = '') => `fn main(input) { ${pre} while true { ${body} } return 0; }`;
/** Cases the price test does not have, found by the study (each names what it is after). */
export const FOUND = [
  // work the engine's own compiler cannot make fast: one loop over the largest function a source holds
  { of: 'large function', id: 'a loop of 3,800 statements in one function (the largest a source holds)', source: loop(rep('n = abs(n) + 1; ', 3800), 'let n = 5;') },
  { of: 'large function', id: 'a loop of 1,300 comparisons and jumps in one function', source: loop(rep('if n < 0 { n = 0 - n; } n = n + 1; ', 1300), 'let n = 5;') },
  // kinds that change at every turn (an engine that guesses the kind of a register must guess again)
  { of: 'changing kinds', id: 'a variable that is an integer, a string, a list, a record, a boolean in turn', source: loop('x = 1; y = x == 1; x = "a"; y = x == "a"; x = [1]; n = len(x); x = {a: 1}; n = x.a; x = true; y = x and y; x = null; y = x == null;', 'let x = 0; let y = true; let n = 0;') },
  { of: 'changing kinds', id: 'one field read on records of 24 shapes in turn', source: 'fn main(input) { let l = [' + Array.from({ length: 24 }, (_, i) => '{' + Array.from({ length: i + 1 }, (_, j) => 'f' + (j * 7 + i) % 29 + 'k' + j + ': ' + j).join(', ') + ', v: ' + i + '}').join(', ') + ']; let s = 0; while true { for r in l { s = (s + r.v) % 1000; } } return s; }' },
  { of: 'changing kinds', id: 'integers that cross 2^31 and 2^53 / 2 at every turn', source: loop('x = x * 65536; x = x * 32768; x = x / 2147483648; y = x + 4503599627370496; y = y - 4503599627370495;', 'let x = 3; let y = 0;') },
  // many small functions called once each a turn
  { of: 'many functions', id: '400 functions called in turn', source: Array.from({ length: 400 }, (_, i) => `fn f${i}(a) { return a + ${i}; }`).join('\n') + '\n' + loop(Array.from({ length: 400 }, (_, i) => `x = f${i}(x) % 1000;`).join(' '), 'let x = 1;') },
];
/** A straight program of `count` statements, another one for every k: run once each, nothing in it runs twice. */
const straight = (count, k) => 'fn main(input) { let n = ' + (k + 1) + '; ' + rep('n = abs(n - 7) + 3; ', count) + ' return n; }';

function perUnit(box, c, ms, rounds) {
  const c0 = box.compile(c.source, c.version || 1);
  if (!c0.ok) throw new Error(c.id + ': ' + c0.text);
  const p = c0.program, input = c.input ? c.input() : 'null';
  const budget = { fuel: c.fuel || 2000000, ...(c.options ? c.options() : {}) };
  const first = box.run(p, input, budget);
  if (first.ending === 5) throw new Error(c.id + ': refused, ' + first.text);
  for (let i = 0; i < 3; i++) box.run(p, input, budget);
  let best = Infinity;
  for (let r = 0; r < rounds; r++) {
    let fuel = 0, n = 0;
    const t0 = now();
    let t = t0;
    do { fuel += box.run(p, input, budget).fuel; n++; t = now(); } while (t - t0 < ms || n < 2);
    const ns = ((t - t0) * 1e6) / fuel;
    if (ns < best) best = ns;
  }
  return { id: c.id, of: c.of || 'ordinary', ns: best, fuel: first.fuel, ending: first.name };
}
/**
 * The price test on a box (blockchain/test/price-measure.js, with the box as a parameter): the ordinary time of a unit
 * (the median of the samples), every worst case's time of a unit and its ratio, the cases the study found, and the
 * cold cases (a program's first run in this engine: nothing of it was run before). A case the engine does not
 * cover is counted in `skipped`.
 */
export function price({ engine, files, game, ms = 30, rounds = 3, extra = [], only = null }) {
  const box = engines[engine]();
  const kernelNs = game ? kernelRun(box, game, 60, 7).ns : 0;
  const samples = { p1: files.p1, p2: files.p2, p3: files.p3, p4: files.p4, p1Input: JSON.stringify(P1_INPUT), p2Input12: JSON.stringify(p2Input(12)), p2Input1000: JSON.stringify(p2Input(1000)), p3Input: JSON.stringify(p3Input(false)) };
  const safe = (c) => { try { return perUnit(box, c, ms, rounds); } catch (e) { if (e instanceof Unsupported) return null; throw e; } };
  const ord = () => ordinaryCases(samples).map(safe).filter((x) => x !== null);
  const before = ord();
  let cases = [...WORST, ...WORST_V2, ...WORST_V3, ...FOUND, ...extra];
  if (only !== null) cases = cases.filter((c) => only.includes(c.of));
  const rows = [];
  let skipped = 0;
  for (const c of cases) { const r = safe(c); if (r === null) skipped++; else rows.push({ ...r, c }); }
  const after = ord();
  const ordinaryRows = before.map((b, i) => (after[i] && after[i].ns < b.ns ? after[i] : b));
  const sorted = ordinaryRows.map((r) => r.ns).sort((x, y) => x - y);
  // the engine that does not cover the samples is compared with its own time on the arithmetic kernel
  const ordinary = sorted.length ? sorted[(sorted.length - 1) >> 1] : kernelNs;
  for (const row of rows) { // a case far above is measured again, longer: load only ever adds time
    if (ordinary && row.ns / ordinary > 3) { const again = safe({ ...row.c }); if (again && again.ns < row.ns) row.ns = again.ns; }
    delete row.c;
    row.ratio = ordinary ? row.ns / ordinary : 0;
  }
  // cold: 24 programs of 2,000 statements, each compiled and run once; and 200 small programs run once
  const cold = [];
  for (const [id, count, copies] of [['a program of 2,000 statements run once (each of 24 another program)', 2000, 24], ['a program of 20 statements run once (each of 200 another program)', 20, 200]]) {
    try {
      const programs = [];
      for (let k = 0; k < copies; k++) programs.push(box.compile(straight(count, k), 1).program);
      let fuel = 0;
      const t0 = now();
      for (const p of programs) fuel += box.run(p, 'null', { fuel: 2000000 }).fuel;
      const first = (now() - t0) * 1e6 / fuel;
      const t1 = now();
      for (const p of programs) box.run(p, 'null', { fuel: 2000000 });
      cold.push({ id, fuel: fuel / copies, ns: first, again: (now() - t1) * 1e6 / fuel, ratio: ordinary ? first / ordinary : 0 });
    } catch (e) { if (!(e instanceof Unsupported)) throw e; }
  }
  rows.sort((a, b) => b.ns - a.ns);
  return { engine, ordinary, kernelNs, ordinaryRows, cases: rows.length, skipped, worst: rows.slice(0, 12), cold, all: rows.map((r) => [r.of, r.id, +r.ns.toFixed(2)]) };
}

// ---------------------------------------------------------------- a frame's load
/** How an item is drawn at a tick: where, how large, which colour. Integers only; the same text for every engine. */
const VIEW = `
fn shade(c, l) { return (c / 65536 * l / 100) * 65536 + (c / 256 % 256 * l / 100) * 256 + c % 256 * l / 100; }
fn item(i, t) {
  let x = (i * 7919) % 192000;
  let z = (i * 104729) % 192000;
  let phase = (t * 37 + i * 11) % 360;
  let bob = phase * (360 - phase) / 81;
  let hp = 30 + (i * 13) % 71;
  let c = 4500036;
  if hp < 50 { c = shade(13395507, 40 + hp); } else { c = shade(c, hp); }
  let size = 800 + i % 5 * 100;
  if (i + t) % 40 < 20 { size = size + (i + t) % 20 * 4; } else { size = size + (20 - (i + t) % 20) * 4; }
  return [x, bob, z, size, c];
}`;
/** One call an item: the item's number in, a number out (the five packed), so that every engine covers it. */
const VIEW_ONE = VIEW + '\nfn main(i) { let v = item(i, 1234); return (v[0] + v[1] + v[2]) % 1000 * 1000000 + v[3] * 100 + v[4] % 100; }';
/** One call a frame: n items in a loop. */
const VIEW_ALL = VIEW + '\nfn main(n) { let s = 0; for i in range(0, n) { let v = item(i, 1234); s = (s + v[0] + v[1] + v[2] + v[3] + v[4]) % 1000000007; } return s; }';
/** One call a frame, the items given as records and drawn as records (text in, text out, as a view of the game would). */
const VIEW_RECORDS = VIEW + '\nfn main(input) { let out = []; for u in input.units { let v = item(u.id, input.t); push(out, {c: v[4], id: u.id, s: v[3], x: u.x + v[0] % 7, y: v[1], z: u.z}); } return out; }';
export function frame({ names, items = [500, 2000, 10000], frames = 7 }) {
  const out = [];
  for (const engine of names) {
    const box = engines[engine]();
    const row = { engine, one: {}, all: {}, records: {} };
    const timeOf = (f) => { const t = []; for (let k = 0; k < frames; k++) { const t0 = now(); f(); t.push(now() - t0); } return spreadOf(t); };
    try {
      const one = box.compile(VIEW_ONE, 1).program, all = box.compile(VIEW_ALL, 1).program;
      for (let i = 0; i < 2000; i++) box.run(one, '' + i, { fuel: 10000 });
      for (const n of items) {
        let fuel = 0;
        row.one[n] = timeOf(() => { fuel = 0; for (let i = 0; i < n; i++) fuel += box.run(one, '' + i, { fuel: 10000 }).fuel; });
        row.one[n].fuel = fuel;
        const r = box.run(all, '' + n, { fuel: 10000000 });
        row.all[n] = timeOf(() => box.run(all, '' + n, { fuel: 10000000 }));
        row.all[n].fuel = r.fuel; row.all[n].ending = r.ending; row.all[n].digest = r.digest;
      }
    } catch (e) { if (!(e instanceof Unsupported)) throw e; row.one = null; }
    try {
      const rec = box.compile(VIEW_RECORDS, 1).program;
      for (const n of items) {
        const units = []; for (let i = 0; i < n; i++) units.push({ id: i, x: (i * 7919) % 192000, z: (i * 104729) % 192000 });
        const input = JSON.stringify({ t: 1234, units });
        const r = box.run(rec, input, { fuel: 10000000 });
        row.records[n] = timeOf(() => box.run(rec, input, { fuel: 10000000 }));
        row.records[n].fuel = r.fuel; row.records[n].ending = r.ending; row.records[n].digest = r.digest;
      }
    } catch (e) { if (!(e instanceof Unsupported)) throw e; row.records = null; }
    out.push(row);
  }
  return out;
}

// ---------------------------------------------------------------- the host's stack
/** The deepest calls the language allows with the largest frames it allows: must end as today's machine ends it. */
export function stack({ names }) {
  const params = Array.from({ length: 16 }, (_, i) => 'p' + i).join(', ');
  const lets = Array.from({ length: 216 }, (_, i) => `let v${i} = ${i ? 'v' + (i - 1) : 'p0'} + 1;`).join(' ');
  const big = `fn deep(${params}) { ${lets} if p0 == 0 { return v215; } return deep(p0 - 1, ${Array.from({ length: 15 }, (_, i) => 'v' + (i * 15)).join(', ')}) + v100; }\nfn main(n) { return deep(n, ${Array.from({ length: 15 }, () => '0').join(', ')}); }`;
  const nested = 'fn deep(n) { if n == 0 { return 0; } return ' + rep('(1 + ', 50) + 'deep(n - 1)' + rep(')', 50) + '; }\nfn main(n) { return deep(n); }';
  const out = [];
  const ref = engines.today();
  for (const engine of names) {
    const box = engines[engine]();
    const mid = `fn deep(n, a, b) { ${Array.from({ length: 36 }, (_, i) => `let v${i} = ${i ? 'v' + (i - 1) : 'n'} + 1;`).join(' ')} if n == 0 { return v35; } return deep(n - 1, v3, v7) + v20; }\nfn main(n) { return deep(n, 0, 0); }`;
    for (const [id, source] of [['16 parameters and about 250 registers a call', big], ['about 45 registers a call (the largest that stays in locals)', mid], ['inside an expression nested 50 deep', nested]]) {
      for (const depth of [199, 200]) {
        const want = ref.run(ref.compile(source, 1).program, '' + depth, {});
        let got;
        try { const r = box.run(box.compile(source, 1).program, '' + depth, {}); got = r.digest === want.digest ? 'as today (' + r.name + ')' : 'DIFFERS: ' + r.name + ' fuel ' + r.fuel + ' against ' + want.name + ' fuel ' + want.fuel; } catch (e) { got = 'HOST ERROR: ' + String(e && e.message || e).slice(0, 80); }
        out.push({ engine, id, depth, got });
      }
    }
  }
  // how far the host's own stack goes with frames like these: a JavaScript function of 256 locals, a WebAssembly one
  const probe = {};
  /** The deepest f(d) that returns, between 200 and a million (f fails above some depth). */
  const deepest = (f) => { let lo = 0, hi = 1000000; try { f(200); lo = 200; } catch (e) { return 0; } while (hi - lo > lo / 50) { const mid = Math.floor((lo + hi) / 2); try { f(mid); lo = mid; } catch (e) { hi = mid; } } return lo; };
  try {
    const make = (locals) => new Function('"use strict"; return function f(n, ' + Array.from({ length: 15 }, (_, i) => 'p' + i).join(',') + ') { let ' + Array.from({ length: locals - 16 }, (_, i) => 'v' + i + ' = n + ' + i).join(', ') + '; if (n === 0) return v9; return f(n - 1, ' + Array.from({ length: 15 }, (_, i) => 'v' + i).join(',') + ') + v10 + v20; }')();
    probe.js = deepest(make(256));
    probe.jsSmall = deepest(make(48));
  } catch (e) { probe.js = 'not allowed here: ' + String(e && e.message || e).slice(0, 60); }
  try {
    const f = new WebAssembly.Instance(new WebAssembly.Module(probeBytes(256)), {}).exports.f;
    probe.wasm = deepest(f);
    const g = new WebAssembly.Instance(new WebAssembly.Module(probeBytes(8)), {}).exports.f;
    probe.wasmSmall = deepest(g);
  } catch (e) { probe.wasm = 'not allowed here: ' + String(e && e.message || e).slice(0, 60); }
  return { rows: out, probe };
}

// ---------------------------------------------------------------- compiling
/** The time and size of compiling the game's tick, and the largest programs a source holds, on each candidate. */
export function compiling({ game }) {
  const { game: tickText } = programsOf(game);
  const out = {};
  const t0 = now();
  const today = engines.today();
  const p = today.compile(tickText, 3);
  out.era = { ms: now() - t0, instructions: p.program.instructions, chars: tickText.length };
  // the JavaScript candidate: the text is made and evaluated at the first run; the first block pays the engine's own compiling
  const js = engines.js();
  const c0 = jsStats.chars, m0 = jsStats.ms;
  const pj = js.compile(tickText, 3).program;
  const t1 = now();
  js.run(pj, 'null', { fuel: 1000, version: 3 });
  out.js = { ms: jsStats.ms - m0, chars: jsStats.chars - c0, firstRunMs: now() - t1 };
  // the largest programs of the covered part, on both: 4,000 statements in one function; 400 functions
  out.large = [];
  for (const [id, source] of [['3,000 statements in one function', 'fn main(n) { ' + rep('n = abs(n - 7) + 3; ', 3000) + ' return n; }'], ['the arithmetic kernel', kernelSource(game)]]) {
    const row = { id, chars: source.length };
    const a = now(); const pt = today.compile(source, 1).program; row.eraMs = now() - a; row.instructions = pt.instructions;
    for (const name of ['js', 'wasm']) {
      const box = engines[name](), st = name === 'js' ? jsStats : wasmStats, s0 = { ...st };
      const prog = box.compile(source, 1).program;
      const b = now(); const r = box.run(prog, '1', { fuel: 10000000 }); row[name] = { firstRunMs: now() - b, makeMs: st.ms - s0.ms, size: name === 'js' ? st.chars - s0.chars : st.bytes - s0.bytes, ending: r.name };
      const c = now(); box.run(prog, '1', { fuel: 10000000 }); row[name].secondRunMs = now() - c;
    }
    out.large.push(row);
  }
  return out;
}

/** Every conformance vector of blockchain/test/vectors on engines: {engine, count, failures}. */
export async function vectors({ names, sets, files }) {
  const out = [];
  for (const engine of names) { const box = engines[engine](); const r = await runVectors(sets, files, async (source, input, budget) => box.run(source, input, budget)); out.push({ engine, count: r.count, failures: r.failures.slice(0, 5), differ: r.failures.length }); }
  return out;
}

/** The price of the built-in doubles (the study's Era version 4): the time of a unit of loops that only call them, beside the same loop on the Era functions. */
export function doubles({ game, names = ['c', 'js-c'] }) {
  const pre = 'let a = [7036874417766400, 46]; let b = [5629499534213120, 59]; let c = [4503599627370497, 46]; let x = a; let n = 0;';
  const cases = [
    ['fsub, fadd, fcmp: a need and its rate (the general case)', loop('x = fsub(a, b); x = fadd(a, b); n = fcmp(a, b);', pre), 4],
    ['fsub of nearly equal doubles (the result made a double again)', loop('x = fsub(c, a); x = fsub(a, c);', pre), 4],
    ['fadd of doubles of one size', loop('x = fadd(a, c);', pre), 4],
    ['the same three by the Era functions of game.era (today)', kernelSource(game).split('fn main(input)')[0] + 'fn main(input) { let P = [1]; for i in range(0, 52) { push(P, P[i] * 2); } let w = {P: P}; ' + pre + ' while true { x = dsub(w, a, b); x = dadd(w, a, b); n = dcmp(a, b); } return 0; }', 3],
  ];
  const out = [];
  for (const engine of names) for (const [id, source, version] of cases) {
    const box = engines[engine]();
    const r = perUnit(box, { id, source, version, fuel: 2000000 }, 30, 3);
    out.push({ engine, id, ns: r.ns, ending: r.ending });
  }
  return out;
}

/** What the integer check costs in WebAssembly (wasmgen.js intBenchBytes): ns a turn of four operations, three ways. */
export function integers({ turns = 20000000 }) {
  const x = new WebAssembly.Instance(new WebAssembly.Module(intBenchBytes()), {}).exports, out = {};
  for (const k of ['f64', 'i64', 'raw']) { x[k](100000); let best = Infinity, r = 0; for (let i = 0; i < 5; i++) { const t0 = now(); r = x[k](turns); const ms = now() - t0; if (ms < best) best = ms; } out[k] = { ns: best * 1e6 / turns, result: r }; }
  return out;
}

export const TASKS = { tick, kernel, price, frame, stack, compiling, integers, doubles, vectors };
