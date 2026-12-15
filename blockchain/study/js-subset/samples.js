// The five samples of the study: their inputs, the same logic as plain JavaScript (for the
// overhead figure), the digest table and the speed measurements. Runs unchanged in Node and in a
// browser; `load(name)` returns the text of a file of programs/.
import { compile, runSource, canonical } from './box.js';
import { HOSTILE } from './programs/p5-hostile.js';

export const FILES = { P1: 'p1-craft.box.js', P2: 'p2-needs.box.js', P3: 'p3-path.box.js', P4: 'p4-runaway.box.js' };

// ---- inputs (built with integer arithmetic only, so they are the same everywhere)
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s >>> 8; };
}
export function craftInput() {
  return { stock: { wood: 40, stone: 12, fiber: 9, plank: 3, clay: 0, iron: 2 }, recipe: { in: { wood: 2, fiber: 1 }, out: { plank: 3 } }, times: 4, cap: 200 };
}
export function needsInput(n) {
  const rnd = lcg(7);
  const units = [];
  for (let i = 0; i < n; i++) units.push({ hunger: rnd() % 20, thirst: rnd() % 100, energy: rnd() % 100, hp: 1 + rnd() % 100 });
  return { units, rates: { hunger: 3, thirst: 5, energy: 2, starve: 4 } };
}
export function gridInput(seed, blocked) {
  const size = 64, rnd = lcg(seed), grid = [];
  for (let i = 0; i < size * size; i++) grid.push(rnd() % 100 < 30 ? 1 : 0);
  grid[0] = 0; grid[size * size - 1] = 0;
  if (blocked) for (let x = 0; x < size; x++) grid[32 * size + x] = 1;
  return { size, grid };
}
// the first seed whose grid has a path, found with the plain search below
export function openGridInput() {
  for (let seed = 1; ; seed++) { const g = gridInput(seed, false); if (plain.P3(g) > 0) return g; }
}

// ---- the same logic as plain JavaScript
export const plain = {
  P1(input) {
    const { stock, recipe, times } = input;
    if (!Number.isInteger(times) || times < 1) return { ok: false, reason: 'times must be a whole number of 1 or more' };
    const missing = {};
    let short = false;
    for (const item of Object.keys(recipe.in).sort()) {
      const need = recipe.in[item] * times;
      const have = Object.hasOwn(stock, item) ? stock[item] : 0;
      if (have < need) { missing[item] = need - have; short = true; }
    }
    if (short) return { ok: false, reason: 'missing', missing };
    const next = { ...stock };
    for (const item of Object.keys(recipe.in).sort()) next[item] = next[item] - recipe.in[item] * times;
    for (const item of Object.keys(recipe.out).sort()) next[item] = (Object.hasOwn(next, item) ? next[item] : 0) + recipe.out[item] * times;
    let total = 0;
    for (const item of Object.keys(next).sort()) total += next[item];
    if (total > input.cap) return { ok: false, reason: 'over cap', over: total - input.cap };
    return { ok: true, stock: next };
  },
  P2(input) {
    const rates = input.rates, out = [];
    const drop = (value, rate) => Math.max(value - rate, 0);
    for (const unit of input.units) {
      const hunger = drop(unit.hunger, rates.hunger);
      const thirst = drop(unit.thirst, rates.thirst);
      const energy = drop(unit.energy, rates.energy);
      let hp = unit.hp;
      if (hunger === 0) hp = drop(hp, rates.starve);
      out.push({ hunger, thirst, energy, hp });
    }
    return out;
  },
  P3(input) {
    const size = input.size, grid = input.grid, cells = size * size, goal = cells - 1;
    if (grid.length !== cells || grid[0] !== 0 || grid[goal] !== 0) return -1;
    const dist = new Array(cells).fill(-1), queue = new Array(cells).fill(0);
    let head = 0, tail = 1;
    dist[0] = 0;
    while (head < tail) {
      const at = queue[head]; head += 1;
      if (at === goal) return dist[at];
      const x = at % size, d = dist[at] + 1;
      if (x > 0 && grid[at - 1] === 0 && dist[at - 1] === -1) { dist[at - 1] = d; queue[tail] = at - 1; tail += 1; }
      if (x < size - 1 && grid[at + 1] === 0 && dist[at + 1] === -1) { dist[at + 1] = d; queue[tail] = at + 1; tail += 1; }
      if (at >= size && grid[at - size] === 0 && dist[at - size] === -1) { dist[at - size] = d; queue[tail] = at - size; tail += 1; }
      if (at + size < cells && grid[at + size] === 0 && dist[at + size] === -1) { dist[at + size] = d; queue[tail] = at + size; tail += 1; }
    }
    return -1;
  },
};

// ---- digests
export async function sha256(text) {
  const bytes = new TextEncoder().encode(text);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  let hex = '';
  for (const b of hash) hex += (b < 16 ? '0' : '') + b.toString(16);
  return hex;
}
// what is hashed: the status, the fuel charged, and the canonical output (or the error text)
export const digestText = (r) => `${r.status}\n${r.fuel}\n${r.output === null ? r.error : r.output}`;

export function cases() {
  const over = craftInput(); over.cap = 50;
  const lack = craftInput(); lack.times = 30;
  return [
    { name: 'P1 craft', file: FILES.P1, input: craftInput(), fuel: 10000, plain: plain.P1 },
    { name: 'P1 craft, missing', file: FILES.P1, input: lack, fuel: 10000, plain: plain.P1 },
    { name: 'P1 craft, over cap', file: FILES.P1, input: over, fuel: 10000, plain: plain.P1 },
    { name: 'P2 needs, N=12', file: FILES.P2, input: needsInput(12), fuel: 10000, plain: plain.P2 },
    { name: 'P2 needs, N=1000', file: FILES.P2, input: needsInput(1000), fuel: 1000000, plain: plain.P2 },
    { name: 'P3 path, open grid', file: FILES.P3, input: openGridInput(), fuel: 5000000, plain: plain.P3 },
    { name: 'P3 path, blocked grid', file: FILES.P3, input: gridInput(3, true), fuel: 5000000, plain: plain.P3 },
    { name: 'P4 runaway, fuel 1000000', file: FILES.P4, input: null, fuel: 1000000 },
    { name: 'P4 runaway, fuel 12345', file: FILES.P4, input: null, fuel: 12345 },
  ];
}

export async function digests(load) {
  const rows = [];
  for (const c of cases()) {
    const r = runSource(await load(c.file), c.input, { fuel: c.fuel });
    const row = { name: c.name, status: r.status, fuel: r.fuel, mem: r.mem, digest: await sha256(digestText(r)), output: r.output === null ? r.error : r.output.slice(0, 120) };
    if (c.plain) row.matchesPlain = r.output === canonical(c.plain(c.input));
    rows.push(row);
  }
  return rows;
}

export async function hostile() {
  const rows = [];
  for (const h of HOSTILE) {
    const r = runSource(h.source, h.input === undefined ? null : h.input, { fuel: h.fuel || 100000, mem: 100000 });
    rows.push({ name: h.name, expect: h.expect, status: r.status, fuel: r.fuel, digest: await sha256(digestText(r)), detail: (r.output === null ? r.error : r.output).slice(0, 110) });
  }
  // the host is untouched after all of them
  const probe = {};
  rows.push({ name: 'host check: Object.prototype and Array.prototype have no new key', expect: 'ok', status: probe.polluted === undefined && [].polluted === undefined && Object.keys(Object.prototype).length === 0 ? 'ok' : 'POLLUTED', fuel: 0, digest: '', detail: '' });
  return rows;
}

// fuel is exact: with F units the program ends, with F - 1 it is out of fuel
export async function exactness(load) {
  const out = [];
  for (const c of cases().filter((x) => x.plain)) {
    const program = compile(await load(c.file));
    const full = program.run(c.input, { fuel: c.fuel });
    const same = program.run(c.input, { fuel: full.fuel });
    const less = program.run(c.input, { fuel: full.fuel - 1 });
    out.push({ name: c.name, fuel: full.fuel, okAtF: same.status === 'ok' && same.output === full.output && same.fuel === full.fuel, outAtFminus1: less.status === 'out of fuel' && less.fuel === full.fuel - 1 });
  }
  return out;
}

// how deep the host itself can go, with the box's own depth limit taken away (evidence for why
// the limit exists: this figure is different in every engine)
export function hostStackProbe() {
  const probe = (name, f, unitsPerCall, fuelPerCall) => {
    const src = f + '\nfunction main(input) { return f(0); }';
    const free = runSource(src, null, { fuel: 100000000, depth: 1000000000 });
    const kept = runSource(src, null, { fuel: 100000000 });
    return { name, withoutLimit: free.status, hostCallsReached: Math.floor(free.fuel / fuelPerCall), hostUnitsReached: Math.floor(free.fuel / fuelPerCall) * unitsPerCall,
      withLimit: kept.status, limitCalls: Math.floor(2500 / unitsPerCall), limitFuel: kept.fuel };
  };
  // a shallow body (weight 6: block, return, call, +, n) and a body 100 operators deep (weight 106)
  return [
    probe('shallow body', 'function f(n) { return f(n + 1); }', 6, 3),
    probe('body 100 operators deep', 'function f(n) { return ' + '0 - ('.repeat(100) + 'f(n + 1)' + ')'.repeat(100) + '; }', 106, 103),
  ];
}

// ---- speed (the harness may read a clock; a program cannot)
function perSecond(fn, ms) {
  const now = () => performance.now();
  let t0 = now();
  while (now() - t0 < 300) fn(); // warm up
  let calls = 0, batch = 1;
  t0 = now();
  let t = t0;
  while (t - t0 < ms) {
    for (let i = 0; i < batch; i++) fn();
    calls += batch;
    const t1 = now();
    if (t1 - t < 5 && batch < 1 << 20) batch *= 2;
    t = t1;
  }
  return calls / ((t - t0) / 1000);
}

export async function bench(load, ms = 1000) {
  const rows = [];
  const all = cases();
  for (const name of ['P1 craft', 'P2 needs, N=12', 'P2 needs, N=1000', 'P3 path, open grid']) {
    const c = all.find((x) => x.name === name);
    const source = await load(c.file);
    const program = compile(source);
    const one = program.run(c.input, { fuel: c.fuel });
    let sink = 0;
    const box = perSecond(() => { sink += program.run(c.input, { fuel: c.fuel }).fuel; }, ms);
    // plain JavaScript doing the same work: the logic, then the result as canonical JSON text
    const js = perSecond(() => { sink += canonical(c.plain(c.input)).length; }, ms);
    const jsLogic = perSecond(() => { const v = c.plain(c.input); sink += typeof v === 'number' ? v : 1; }, ms);
    const compiles = perSecond(() => { sink += compile(source).functions.length; }, Math.min(ms, 500));
    rows.push({ name, fuel: one.fuel, boxCallsPerSec: box, fuelPerSec: box * one.fuel, plainCallsPerSec: js, plainLogicCallsPerSec: jsLogic, overhead: js / box, overheadLogicOnly: jsLogic / box, compilesPerSec: compiles, sink: sink > 0 });
  }
  // the bare cost of a step: the endless loop
  const p4 = compile(await load(FILES.P4));
  const t0 = performance.now();
  const r = p4.run(null, { fuel: 20000000 });
  rows.push({ name: 'P4 runaway, 20 million fuel', fuel: r.fuel, fuelPerSec: r.fuel / ((performance.now() - t0) / 1000) });
  return rows;
}

export async function runAll(load, ms) {
  return { digests: await digests(load), hostile: await hostile(), exactness: await exactness(load), hostStack: hostStackProbe(), bench: await bench(load, ms) };
}
