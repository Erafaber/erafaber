// The carry-over under attack (CHECK.md P3): programs that use attempt(), calls between programs, the store,
// allowances, the path search, fuel(), memory, real out-of-fuel; each run once with run() and
// again given its budget q fuel at a time with start()/step(q). Plain module: Node and a browser worker.
const rep = (s, n) => s.repeat(n);
const CALLEE = `
entry fn bump(x) { let k = join(["c/", x.i], ""); let h = read(k); if h == null { h = 0; } write(k, h + 1); if x.i % 3 == 0 { fail("third"); } return {i: x.i, h: h, l: [x.i, x.i * 2, "${rep('s', 20)}"]}; }
entry fn take(x) { let left = consume("gold", x.n); write(join(["t/", x.n], ""), left); if x.n % 2 == 1 { fail("odd"); } return left; }
fn dd(d) { if d == 0 { return fuel() % 7; } return dd(d - 1) + 1; }
entry fn deep(x) { return dd(x.d); }
fn main(input) { return 0; }`;
const REACH_C = { read: ['c/*', 't/*'], write: ['c/*', 't/*'] };
const PROGS = {
  attempts: `fn main(input) {
    let out = []; let r = {};
    for i in range(0, input.n) {
      let a = attempt("callee:bump", {i: i});
      if a.ok { push(out, a.value.h); r[join(["k", i, "${rep('z', 12)}"], "")] = a.value.l; } else { push(out, -1); }
      let b = attempt("callee:take", {n: i % 5});
      if b.ok { push(out, b.value); } else { push(out, b.reason); }
      if fuel() % 2 == 0 { write(join(["m/", i], ""), out); }
    }
    return {out: out, keys: keys(r), f: fuel() % 1000, s: sort(keys(r))};
  }`,
  deep: `fn rec(n) { if n == 0 { return fuel() % 11; } return rec(n - 1) + 1; }
  fn main(input) { let t = 0; for i in range(0, input.n) { t = t + rec(150) + call("callee:deep", {d: 40}); } return t; }`,
  path: `fn main(input) {
    let g = {key: "g/", cols: 64, rows: 64, tile: 16, per: 8, bits: 5};
    let out = [];
    for i in range(0, input.n) {
      let w = 20 + i * 4; if w > 63 { w = 63; }
      let p = path(g, {from: [1, 1], to: [w, w - 3], unit: 1, win: [0, 0, w, w], smooth: 4, max: 100000});
      push(out, [p.found, p.fuel, len(p.pts), p.cut]);
      let q = path(g, {from: [2, 60], to: [60, 2], unit: 1, win: [0, 0, 63, 63], max: 100000, fuel: 900 + i * 37});
      push(out, [q.found, q.fuel, q.cut, q.exp]);
    }
    return out;
  }`,
  records: `fn main(input) {
    let r = {}; let l = [];
    for j in range(0, 17) { write(join(["w/", j], ""), {e: j}); }
    for i in range(0, input.n) {
      r[join(["${rep('q', 14)}", 1000 - i], "")] = {a: i, b: [i, i], c: {d: i}};
      push(l, join(["x", i * 7 % 13, "${rep('y', 20)}"], ""));
      let s = {e: 1, f: 2, g: 3};
      s.h = i; s[join(["n", i], "")] = l;
      write(join(["w/", i % 17], ""), s);
      let back = read(join(["w/", (i + 3) % 17], ""));
      push(l, join(["b", len(back)], ""));
    }
    let ks = keys(r);
    return {n: len(ks), first: ks[0], j: join(sort(l), ","), z: slice(join(l, ""), 3, 40), f: fuel()};
  }`,
  dec: `fn main(input) { let a = [4503599627370496, 52]; let b = [6755399441055744, 60]; let c = [0, 0]; let out = [];
    for i in range(0, input.n) { c = fadd(c, a); c = fsub(c, b); if fcmp(c, a) > 0 { push(out, c); } c = fadd(c, [4503599627370496 + i, 40]); }
    return [c, len(out), fuel() % 97]; }`,
  oom: `fn main(input) { let l = []; while true { push(l, [1, 2, 3, fuel()]); } return 0; }`,
  oof: `fn main(input) { let x = 0; let r = {}; while true { x = x + 1; r[join(["k", x % 50], "")] = x; write("a", x); } return x; }`,
  fueldecide: `fn main(input) { let n = 0; while fuel() > 3000 { n = n + 1; let k = join(["f/", n % 9], ""); let v = read(k); if v == null { v = 0; } write(k, v + n); } return [n, fuel()]; }`,
};
const gridStore = () => { const s = {}; for (let z = 0; z < 64; z++) for (let tc = 0; tc < 4; tc++) { const ints = []; for (let i = 0; i < 2; i++) { let v = 0; for (let j = 7; j >= 0; j--) { const x = tc * 16 + i * 8 + j; const c = (z === 30 && x < 55) || (x === 40 && z > 35) ? 1 : 0; v = v * 32 + c; } ints.push(v); } s['g/' + (z * 4 + tc)] = '[' + ints.join(',') + ']'; } return s; };
const CASES = [
  { p: 'attempts', n: 12, fuel: 400000 }, { p: "attempts", n: 40, fuel: 30000 }, { p: "attempts", n: 40, fuel: 400000 },
  { p: 'deep', n: 6, fuel: 300000 }, { p: 'path', n: 6, fuel: 400000 }, { p: 'path', n: 6, fuel: 25000 },
  { p: 'records', n: 60, fuel: 400000 }, { p: 'dec', n: 300, fuel: 200000 },
  { p: 'oom', n: 0, fuel: 10000000, memory: 200000 }, { p: 'oof', n: 0, fuel: 60000 }, { p: 'fueldecide', n: 0, fuel: 120000 },
];
export const _dbg = { PROGS, CALLEE, CASES, gridStore, REACH_C };
export async function resumeAttack({ base = '', qs = [1, 2, 3, 5, 7, 13, 64, 257, 1000, 4096] }) {
  const box = await import(base + '/src/box.js');
  const callee = box.compile(CALLEE, 4);
  if (!callee.ok) throw new Error('callee: ' + callee.text);
  const rows = [];
  for (const c of CASES) {
    const comp = box.compile(PROGS[c.p], 4);
    if (!comp.ok) throw new Error(c.p + ': ' + comp.text + ' line ' + comp.line);
    const opts = () => ({ fuel: c.fuel, memory: c.memory || 33554432, store: { ...gridStore(), 'c/1': '5' }, reach: { read: ['*'], write: ['*'] }, signer: 'ann', owner: 'ann', name: 'top',
      programs: { callee: { program: callee.program, reach: REACH_C, owner: 'bob' } }, allowances: [{ program: 'callee', thing: 'gold', amount: 23 }] });
    const one = box.run(comp.program, JSON.stringify({ n: c.n }), opts());
    const row = { case: c.p + ' n=' + c.n + ' fuel=' + c.fuel, ending: one.name, fuel: one.fuel, differ: [], slices: {} };
    for (const q of c.p === 'oom' ? [1000, 4096, 65536] : qs) {
      const h = box.start(comp.program, JSON.stringify({ n: c.n }), opts());
      let r = h.step ? h.step(q) : h, k = 1;
      while (r.suspended) { r = h.step(q); k++; }
      row.slices[q] = k;
      const same = r.ending === one.ending && r.fuel === one.fuel && r.result === one.result && r.digest === one.digest && JSON.stringify(r.writes) === JSON.stringify(one.writes) && r.memory === one.memory;
      if (!same) row.differ.push({ q, ending: r.name, fuel: r.fuel, result: (r.result || '').slice(0, 80), one: (one.result || '').slice(0, 80), memory: [r.memory, one.memory], text: r.text });
    }
    rows.push(row);
  }
  return rows;
}
