// The inputs of the five samples, the same logic written as plain JavaScript (the baseline of
// the measurements), and the list of runs whose digests are compared between engines.
// Plain ES module, no imports: the same file in Node and in a browser.

export const SAMPLE_FILES = ['p1-craft.era', 'p2-needs.era', 'p3-path.era', 'p4-runaway.era', 'p5-hostile.era'];

export const P1_INPUT = {
  stock: { wood: 40, stone: 12, fiber: 9, plank: 3, clay: 0, brick: 5 },
  recipe: { in: { wood: 2, fiber: 1 }, out: { plank: 3 } },
  times: 4,
  cap: 200,
};
export const P1_MISSING = { ...P1_INPUT, times: 30 };
export const P1_CAP = { ...P1_INPUT, cap: 60 };

/** Integer generator (no Math.random): the same numbers on every engine. */
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s >>> 8; };
}

export function p2Input(n) {
  const next = lcg(n);
  const units = [];
  for (let i = 0; i < n; i++) units.push({ hunger: next() % 12, thirst: next() % 100, energy: next() % 100, hp: 1 + next() % 100 });
  return { units, rates: { hunger: 3, thirst: 5, energy: 2, starve: 4 } };
}

/** A 64x64 grid, about 22% walls, both corners free. `blocked` walls off the far corner. */
export function p3Input(blocked) {
  const w = 64, h = 64, next = lcg(64);
  const grid = [];
  for (let i = 0; i < w * h; i++) grid.push(next() % 100 < 22 ? 1 : 0);
  grid[0] = 0; grid[w * h - 1] = 0;
  if (blocked) { grid[w * h - 2] = 1; grid[w * h - 1 - w] = 1; }
  return { w, h, grid };
}

// ---- the same logic as plain JavaScript

export function jsCraft(input) {
  const { stock, recipe, times } = input;
  if (times < 1) return { ok: false, reason: 'times' };
  const missing = {};
  for (const item of Object.keys(recipe.in).sort()) {
    const need = recipe.in[item] * times, have = stock[item] || 0;
    if (have < need) missing[item] = need - have;
  }
  if (Object.keys(missing).length > 0) return { ok: false, reason: 'missing', missing };
  const next = { ...stock };
  for (const item of Object.keys(recipe.in)) next[item] -= recipe.in[item] * times;
  for (const item of Object.keys(recipe.out)) next[item] = (next[item] || 0) + recipe.out[item] * times;
  let total = 0;
  for (const item of Object.keys(next)) total += next[item];
  if (total > input.cap) return { ok: false, reason: 'cap', over: total - input.cap };
  return { ok: true, stock: next };
}

export function jsNeeds(input) {
  const rates = input.rates, after = [];
  for (const unit of input.units) {
    const hunger = Math.max(unit.hunger - rates.hunger, 0);
    const thirst = Math.max(unit.thirst - rates.thirst, 0);
    const energy = Math.max(unit.energy - rates.energy, 0);
    let hp = unit.hp;
    if (hunger === 0) hp = Math.max(hp - rates.starve, 0);
    after.push({ hunger, thirst, energy, hp });
  }
  return after;
}

export function jsPath(input) {
  const { w, h, grid } = input, cells = w * h;
  if (grid.length !== cells || cells < 1) return -1;
  if (grid[0] === 1 || grid[cells - 1] === 1) return -1;
  const dist = new Array(cells).fill(-1), queue = new Array(cells).fill(0);
  let head = 0, tail = 1;
  dist[0] = 0;
  const visit = (cell, d) => { if (grid[cell] === 0 && dist[cell] === -1) { dist[cell] = d; queue[tail++] = cell; } };
  while (head < tail) {
    const cell = queue[head++];
    if (cell === cells - 1) return dist[cell];
    const x = cell % w, y = (cell - x) / w, d = dist[cell] + 1;
    if (x > 0) visit(cell - 1, d);
    if (x < w - 1) visit(cell + 1, d);
    if (y > 0) visit(cell - w, d);
    if (y < h - 1) visit(cell + w, d);
  }
  return -1;
}

/** Canonical text of a plain JS value, the same text the box writes (keys sorted). */
export function canonicalJs(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalJs).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonicalJs(v[k])).join(',') + '}';
}

/** Splits p5-hostile.era into its sections: [{name, source}]. */
export function hostileSections(text) {
  const out = [];
  for (const part of text.split(/^--- /m).slice(1)) {
    const nl = part.indexOf('\n');
    out.push({ name: part.slice(0, nl).trim(), source: part.slice(nl + 1) });
  }
  return out;
}

/**
 * Every run whose digest is compared between engines: [{id, file|source, input, fuel, memory}].
 * `sources` maps a file name to its text.
 */
export function digestRuns(sources) {
  const runs = [
    { id: 'P1 craft', file: 'p1-craft.era', input: P1_INPUT },
    { id: 'P1 craft, missing', file: 'p1-craft.era', input: P1_MISSING },
    { id: 'P1 craft, over cap', file: 'p1-craft.era', input: P1_CAP },
    { id: 'P2 needs, N=12', file: 'p2-needs.era', input: p2Input(12) },
    { id: 'P2 needs, N=1000', file: 'p2-needs.era', input: p2Input(1000) },
    { id: 'P3 path', file: 'p3-path.era', input: p3Input(false) },
    { id: 'P3 path, blocked', file: 'p3-path.era', input: p3Input(true) },
    { id: 'P3 path, fuel 50000', file: 'p3-path.era', input: p3Input(false), fuel: 50000 },
    { id: 'P4 runaway, fuel 1000000', file: 'p4-runaway.era', input: {}, fuel: 1000000 },
    { id: 'P4 runaway, fuel 777', file: 'p4-runaway.era', input: {}, fuel: 777 },
  ];
  for (const s of hostileSections(sources['p5-hostile.era'])) runs.push({ id: 'P5 ' + s.name, source: s.source, input: { seed: 7 }, ...(HOSTILE_LIMITS[s.name] || {}) });
  return runs;
}

/** The P5 runs that do not use the default budget (1 000 000 units of fuel, 1 048 576 cells). */
export const HOSTILE_LIMITS = { 'allocation-loop': { fuel: 100000000 } };

/** What each P5 attempt must end as: 'compile' (cannot be written), or the error of its run, or 'ok'. */
export const HOSTILE_EXPECT = {
  'global-object': 'compile', 'global-window-field': 'compile', eval: 'compile', 'function-constructor': 'compile',
  'constructor-constructor': 'fault', 'record-constructor': 'fault', 'proto-read': 'fault', 'proto-pollution': 'ok',
  'function-as-value': 'compile', 'builtin-as-value': 'compile',
  clock: 'compile', 'clock-date': 'compile', randomness: 'compile', 'randomness-math': 'compile',
  'huge-allocation': 'out of fuel', 'allocation-loop': 'out of memory', 'allocation-doubling': 'fault',
  'deep-recursion': 'too deep', 'mutual-recursion': 'too deep', 'deep-value': 'fault', 'cyclic-value': 'fault',
  'growing-loop': 'ok', 'loop-variable-reset': 'ok', 'key-order': 'ok',
  'float-literal': 'compile', 'float-exponent': 'compile', 'division-result': 'ok', 'division-by-zero': 'fault',
  'nan-by-zero-modulo': 'fault', 'minus-zero': 'ok', 'overflow-multiply': 'fault', 'overflow-add': 'fault',
  'overflow-loop': 'fault', 'big-literal': 'compile', 'type-confusion': 'fault', truthiness: 'fault',
  'missing-return-path': 'ok', shadowing: 'compile', 'deep-source': 'compile', 'string-growth': 'fault',
  'output-flood': 'fault',
};
