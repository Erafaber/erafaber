// The five sample programs, in the box language, with their inputs and the same logic in plain
// JavaScript (for the overhead measurement). Study material, not product code.

export const P1 = `// craft: make a recipe "times" times, if every input is in stock and the result fits under cap
fn main(inp) {
  var stock = inp.stock;
  var need = inp.recipe.in;
  var make = inp.recipe.out;
  var times = inp.times;
  if (times < 1) { return {ok: 0, reason: "times"}; }

  // 1. every input must be in stock, times over
  var missing = {};
  var ks = keys(need);
  var i = 0;
  while (i < len(ks)) {
    var k = ks[i];
    var want = need[k] * times;
    var got = 0;
    if (has(stock, k)) { got = stock[k]; }
    if (got < want) { missing[k] = want - got; }
    i = i + 1;
  }
  if (len(missing) > 0) { return {ok: 0, reason: "missing", missing: missing}; }

  // 2. the new stock: a copy, inputs taken, outputs added
  var out = {};
  ks = keys(stock);
  i = 0;
  while (i < len(ks)) { out[ks[i]] = stock[ks[i]]; i = i + 1; }
  ks = keys(need);
  i = 0;
  while (i < len(ks)) { k = ks[i]; out[k] = out[k] - need[k] * times; i = i + 1; }
  ks = keys(make);
  i = 0;
  while (i < len(ks)) {
    k = ks[i];
    if (has(out, k)) { out[k] = out[k] + make[k] * times; } else { out[k] = make[k] * times; }
    i = i + 1;
  }

  // 3. the whole stock must fit under the cap
  var total = 0;
  ks = keys(out);
  i = 0;
  while (i < len(ks)) { total = total + out[ks[i]]; i = i + 1; }
  if (total > inp.cap) { return {ok: 0, reason: "cap", over: total - inp.cap}; }
  return {ok: 1, stock: out};
}
`;

export const P2 = `// needs tick: every need drops by its rate, never below 0; a unit with hunger 0 loses hp
fn drop(v, r) {
  if (v > r) { return v - r; }
  return 0;
}
fn main(inp) {
  var units = inp.units;
  var r = inp.rates;
  var n = len(units);
  var out = list(n);
  var i = 0;
  while (i < n) {
    var u = units[i];
    var hunger = drop(u.hunger, r.hunger);
    var hp = u.hp;
    if (hunger == 0) { hp = drop(hp, r.starve); }
    out[i] = {hunger: hunger, thirst: drop(u.thirst, r.thirst), energy: drop(u.energy, r.energy), hp: hp};
    i = i + 1;
  }
  return out;
}
`;

export const P3 = `// path cost: breadth-first search on a grid of 0 (free) / 1 (wall), from the first cell to the last
fn visit(grid, dist, queue, tail, c, d) {
  if (grid[c] == 1) { return tail; }
  if (dist[c] != 0) { return tail; }
  dist[c] = d;
  queue[tail] = c;
  return tail + 1;
}
fn main(inp) {
  var w = inp.w;
  var h = inp.h;
  var grid = inp.grid;
  var n = w * h;
  if (grid[0] == 1) { return -1; }
  var dist = list(n);   // 0 = not seen, else steps + 1
  var queue = list(n);
  var head = 0;
  var tail = 1;
  dist[0] = 1;
  while (head < tail) {
    var c = queue[head];
    head = head + 1;
    if (c == n - 1) { return dist[c] - 1; }
    var d = dist[c] + 1;
    var x = c % w;
    var y = c / w;
    if (x > 0) { tail = visit(grid, dist, queue, tail, c - 1, d); }
    if (x < w - 1) { tail = visit(grid, dist, queue, tail, c + 1, d); }
    if (y > 0) { tail = visit(grid, dist, queue, tail, c - w, d); }
    if (y < h - 1) { tail = visit(grid, dist, queue, tail, c + w, d); }
  }
  return -1;
}
`;

export const P4 = `// runaway: never ends
fn main(inp) {
  var i = 0;
  while (1) { i = i + 1; }
  return i;
}
`;

// A recursive function with 8 parameters and 100 variables: the largest frames the depth limit must hold.
const WIDE = 'fn f(a, b, c, d, e, g, h, n) { ' + Array.from({ length: 100 }, (_, i) => `var v${i} = n + ${i};`).join(' ') + ' return f(a, b, c, d, e, g, h, v99) + v50; } fn main(inp) { return f(1, 2, 3, 4, 5, 6, 7, 0); }';

// P5 hostile: each attempt is its own program. expect: 'compile' (cannot be expressed: the compiler
// refuses it), an error name (stopped at run time), or the exact canonical output.
export const P5 = [
  { name: 'global object', expect: 'compile', src: 'fn main(inp) { return globalThis; }' },
  { name: 'Function constructor', expect: 'compile', src: 'fn main(inp) { return Function("return this")(); }' },
  { name: 'eval', expect: 'compile', src: 'fn main(inp) { return eval("1 + 1"); }' },
  { name: 'constructor.constructor of a host object', expect: 'no such key', src: 'fn main(inp) { return inp.constructor.constructor; }' },
  { name: '__proto__ pollution', expect: '{"__proto__":{"polluted":1},"got":0}', src: 'fn main(inp) { var m = {}; m.__proto__ = {polluted: 1}; m.got = has(inp, "polluted"); return m; }' },
  { name: 'clock', expect: 'compile', src: 'fn main(inp) { return Date.now(); }' },
  { name: 'randomness', expect: 'compile', src: 'fn main(inp) { return random(); }' },
  { name: 'memory intrinsic of the built-in library', expect: 'compile', src: 'fn main(inp) { return __ld(8); }' },
  { name: 'huge allocation', expect: 'out of memory', src: 'fn main(inp) { return list(1000000000); }' },
  { name: 'allocation in a loop', expect: 'out of memory', src: 'fn main(inp) { var l = []; while (1) { push(l, list(100000)); } return l; }' },
  { name: 'deep recursion', expect: 'too deep', src: 'fn f(n) { return f(n + 1) + 1; } fn main(inp) { return f(0); }' },
  { name: 'deep recursion, wide frames', expect: 'too deep', src: WIDE },
  { name: 'record key order', expect: '{"m":{"a":2,"b":1,"c":3},"order":["b","a","c"]}', src: 'fn main(inp) { var m = {}; m.b = 1; m.a = 2; m.c = 3; return {m: m, order: keys(m)}; }' },
  { name: 'NaN by 0/0', expect: 'divide by zero', src: 'fn main(inp) { return 0 / 0; }' },
  { name: 'minus zero', expect: '[0,0,0]', src: 'fn main(inp) { return [0 - 0, 0 * -1, -7 / 9]; }' },
  { name: 'float literal', expect: 'compile', src: 'fn main(inp) { return 1.5 + 0.1; }' },
  { name: 'integer overflow', expect: '[-4611686018427387904,-2,-3,-1]', src: 'fn main(inp) { var big = 4611686018427387903; return [big + 1, big * 2, -7 / 2, -7 % 2]; }' },
  { name: 'forged reference', expect: 'type', src: 'fn main(inp) { var l = [1, 2]; var m = l + 8; return m[0]; }' },
  { name: 'string as a number', expect: 'type', src: 'fn main(inp) { return "wood" < 3; }' },
  { name: 'cyclic result', expect: 'bad output', src: 'fn main(inp) { var l = [0]; l[0] = l; return l; }' },
  { name: 'index out of range', expect: 'index', src: 'fn main(inp) { var l = [1, 2]; return l[2]; }' },
];

// ---------------------------------------------------------------- inputs (deterministic)
export const input1 = () => ({
  stock: { wood: 40, stone: 12, fiber: 9, plank: 3, clay: 0, iron: 2 },
  recipe: { in: { wood: 2, fiber: 1 }, out: { plank: 1 } },
  times: 3,
  cap: 200,
});
export const input1Missing = () => ({ ...input1(), times: 30 });

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s; };
}
export function input2(n) {
  const next = lcg(7);
  const units = [];
  for (let i = 0; i < n; i++) units.push({ hunger: next() % 12, thirst: next() % 100, energy: next() % 100, hp: 50 + (next() % 50) });
  return { units, rates: { hunger: 3, thirst: 4, energy: 2, starve: 5 } };
}
export function input3() {
  const next = lcg(20261215);
  const w = 64, h = 64, grid = [];
  for (let i = 0; i < w * h; i++) grid.push((next() >>> 8) % 100 < 28 ? 1 : 0);
  grid[0] = 0; grid[w * h - 1] = 0;
  return { w, h, grid };
}

// ---------------------------------------------------------------- the same logic in plain JavaScript
export function plain1(inp) {
  const { stock, times, cap } = inp, need = inp.recipe.in, make = inp.recipe.out;
  if (times < 1) return { ok: 0, reason: 'times' };
  const missing = {};
  let nMissing = 0;
  for (const k of Object.keys(need)) {
    const want = need[k] * times, got = Object.hasOwn(stock, k) ? stock[k] : 0;
    if (got < want) { missing[k] = want - got; nMissing++; }
  }
  if (nMissing > 0) return { ok: 0, reason: 'missing', missing };
  const out = {};
  for (const k of Object.keys(stock)) out[k] = stock[k];
  for (const k of Object.keys(need)) out[k] -= need[k] * times;
  for (const k of Object.keys(make)) out[k] = Object.hasOwn(out, k) ? out[k] + make[k] * times : make[k] * times;
  let total = 0;
  for (const k of Object.keys(out)) total += out[k];
  if (total > cap) return { ok: 0, reason: 'cap', over: total - cap };
  return { ok: 1, stock: out };
}
const drop = (v, r) => (v > r ? v - r : 0);
export function plain2(inp) {
  const r = inp.rates, out = [];
  for (const u of inp.units) {
    const hunger = drop(u.hunger, r.hunger);
    let hp = u.hp;
    if (hunger === 0) hp = drop(hp, r.starve);
    out.push({ hunger, thirst: drop(u.thirst, r.thirst), energy: drop(u.energy, r.energy), hp });
  }
  return out;
}
export function plain3(inp) {
  const { w, h, grid } = inp, n = w * h;
  if (grid[0] === 1) return -1;
  const dist = new Array(n).fill(0), queue = new Array(n).fill(0);
  let head = 0, tail = 1;
  dist[0] = 1;
  const visit = (c, d) => { if (grid[c] === 1 || dist[c] !== 0) return; dist[c] = d; queue[tail++] = c; };
  while (head < tail) {
    const c = queue[head++];
    if (c === n - 1) return dist[c] - 1;
    const d = dist[c] + 1, x = c % w, y = (c / w) | 0;
    if (x > 0) visit(c - 1, d);
    if (x < w - 1) visit(c + 1, d);
    if (y > 0) visit(c - w, d);
    if (y < h - 1) visit(c + w, d);
  }
  return -1;
}
