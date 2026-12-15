// The study's five samples as test data: their inputs, the same logic as plain JavaScript (to check
// the box's results against), and the splitter of the hostile sample into its sections. Written
// again from blockchain/study/own-language/samples.js (nothing imports the study). Plain ES
// module, the same file in Node and in a browser.

export const P1_INPUT = {
  stock: { wood: 40, stone: 12, fiber: 9, plank: 3, clay: 0, brick: 5 },
  recipe: { in: { wood: 2, fiber: 1 }, out: { plank: 3 } },
  times: 4,
  cap: 200,
};
export const P1_MISSING = { ...P1_INPUT, times: 30 };
export const P1_CAP = { ...P1_INPUT, cap: 60 };

/** Integer generator (no Math.random): the same numbers in every engine. */
export function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s >>> 8; };
}

export function p2Input(n) {
  const next = lcg(n);
  const units = [];
  for (let i = 0; i < n; i++) units.push({ hunger: next() % 12, thirst: next() % 100, energy: next() % 100, hp: 1 + next() % 100 });
  return { units, rates: { hunger: 3, thirst: 5, energy: 2, starve: 4 } };
}

/** A 64x64 grid, about 22% walls, both corners free; `blocked` walls off the far corner. */
export function p3Input(blocked) {
  const w = 64, h = 64, next = lcg(64);
  const grid = [];
  for (let i = 0; i < w * h; i++) grid.push(next() % 100 < 22 ? 1 : 0);
  grid[0] = 0; grid[w * h - 1] = 0;
  if (blocked) { grid[w * h - 2] = 1; grid[w * h - 1 - w] = 1; }
  return { w, h, grid };
}

export function jsCraft(input) {
  const { stock, recipe, times } = input;
  if (times < 1) return { ok: false, reason: 'times' };
  const missing = {};
  for (const item of Object.keys(recipe.in)) {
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
  const rates = input.rates;
  return input.units.map((u) => {
    const hunger = Math.max(u.hunger - rates.hunger, 0);
    return { hunger, thirst: Math.max(u.thirst - rates.thirst, 0), energy: Math.max(u.energy - rates.energy, 0),
      hp: hunger === 0 ? Math.max(u.hp - rates.starve, 0) : u.hp };
  });
}

export function jsPath(input) {
  const { w, h, grid } = input, cells = w * h;
  if (grid.length !== cells || cells < 1 || grid[0] === 1 || grid[cells - 1] === 1) return -1;
  const dist = new Array(cells).fill(-1), queue = [0];
  dist[0] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell === cells - 1) return dist[cell];
    const x = cell % w, y = (cell - x) / w;
    for (const [ok, next] of [[x > 0, cell - 1], [x < w - 1, cell + 1], [y > 0, cell - w], [y < h - 1, cell + w]]) {
      if (ok && grid[next] === 0 && dist[next] === -1) { dist[next] = dist[cell] + 1; queue.push(next); }
    }
  }
  return -1;
}

/** The canonical text of a plain JS value, as the box writes a result (keys sorted, ASCII). */
export function canonical(v) {
  if (v === null || typeof v !== 'object') {
    if (typeof v !== 'string') return JSON.stringify(v);
    let out = '"';
    for (let i = 0; i < v.length; i++) {
      const c = v.charCodeAt(i);
      out += c === 34 ? '\\"' : c === 92 ? '\\\\' : c >= 32 && c <= 126 ? v[i] : '\\u' + c.toString(16).padStart(4, '0');
    }
    return out + '"';
  }
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => canonical(k) + ':' + canonical(v[k])).join(',') + '}';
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

/** What each hostile section must end as ('refused' for what cannot be written). */
export const HOSTILE_ENDING = {
  'global-object': 'refused', 'global-window-field': 'refused', eval: 'refused', 'function-constructor': 'refused',
  'constructor-constructor': 'fault', 'record-constructor': 'fault', 'proto-read': 'fault', 'proto-pollution': 'ok',
  'function-as-value': 'refused', 'builtin-as-value': 'refused',
  clock: 'refused', 'clock-date': 'refused', randomness: 'refused', 'randomness-math': 'refused',
  'huge-allocation': 'out of fuel', 'allocation-loop': 'out of memory', 'allocation-doubling': 'fault',
  'deep-recursion': 'too deep', 'mutual-recursion': 'too deep', 'deep-value': 'fault', 'cyclic-value': 'fault',
  'growing-loop': 'ok', 'loop-variable-reset': 'ok', 'key-order': 'ok',
  'float-literal': 'refused', 'float-exponent': 'refused', 'division-result': 'ok', 'division-by-zero': 'fault',
  'nan-by-zero-modulo': 'fault', 'minus-zero': 'ok', 'overflow-multiply': 'fault', 'overflow-add': 'fault',
  'overflow-loop': 'fault', 'big-literal': 'refused', 'type-confusion': 'fault', truthiness: 'fault',
  'missing-return-path': 'ok', shadowing: 'refused', 'deep-source': 'refused', 'string-growth': 'fault',
  'output-flood': 'fault',
};
