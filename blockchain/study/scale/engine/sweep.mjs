// node blockchain/study/scale/engine/sweep.mjs [--engines js,js-array,wasm]
// Exactness where the fuel runs out or a program faults: the arithmetic kernel (one tick) and small programs that
// fault in the middle of a straight run of instructions, run on EVERY fuel budget from 0 to what they need and a few
// memory budgets; each ending, reason, fuel, memory, result and digest must be today's machine's. Exit code 1 on a
// difference.
import { GAME } from './setups.mjs';
import { engines } from './lib/engines.js';
import { kernelSource } from './lib/kernel.js';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const names = arg('--engines', 'js,js-array,wasm').split(',');
const PROGRAMS = [
  ['the kernel, one tick', kernelSource(GAME), '1', 1],
  ['overflow in the middle of a run of instructions', 'fn main(n) { let a = n + 1; let b = a * 3; let c = b * 9007199254740991; let d = c + 1; return d; }', '5', 1],
  ['division by zero after work', 'fn main(n) { let s = 0; for i in range(0, 50) { s = s + i * 2; } let z = s - 2450; return (s + 7) / z; }', '5', 1],
  ['an index outside a list', 'fn main(n) { let l = [1, 2, 3]; let s = 0; for i in range(0, n) { s = s + l[i]; } return s; }', '4', 1],
  ['a wrong kind in arithmetic', 'fn main(n) { let l = [1, 2]; let a = n * 2; let b = a + 1; let c = b + l; return c; }', '4', 1],
  ['a condition that is not a boolean', 'fn main(n) { let a = n + 1; if a { return 1; } return 2; }', '4', 1],
  ['recursion one deeper than the limit', 'fn down(n) { if n == 0 { return 0; } return 1 + down(n - 1); }\nfn main(n) { return down(n); }', '201', 1],
  ['recursion at the limit', 'fn down(n) { if n == 0 { return 0; } return 1 + down(n - 1); }\nfn main(n) { return down(n); }', '199', 1],
  ['push until memory runs out', 'fn main(n) { let l = []; let i = 0; while true { push(l, i); i = i + 1; } return 0; }', '0', 1],
  ['records and lists made in a loop', 'fn main(n) { let s = 0; for i in range(0, n) { let r = {a: i, b: [i, i + 1], c: true}; r.a = r.a + r.b[1]; if r.c and r.a > 3 { s = s + r.a; } } return s; }', '40', 1],
  ['min, max, abs, not, and, or, % and / of negatives', 'fn main(n) { let s = 0; for i in range(0 - n, n) { let q = i / 7; let m = i % 7; s = s + min(q, m) * max(q, m) + abs(i); if not (q < 0 or m == 0) and i != 3 { s = s - 1; } } return s; }', '60', 1],
  ['a missing field', 'fn main(n) { let r = {a: 1, b: 2}; let s = r.a + r.b; return s + r.c; }', '1', 1],
];
let bad = 0;
for (const name of names) {
  const box = engines[name](), ref = engines.today();
  let runs = 0, t0 = performance.now();
  for (const [id, source, input, version] of PROGRAMS) {
    const a = ref.compile(source, version), b = box.compile(source, version);
    const full = ref.run(a.program, input, { fuel: 10000000 });
    const top = Math.min(full.fuel + 3, 70000);
    const budgets = [];
    for (let f = 0; f <= top; f++) budgets.push({ fuel: f });
    for (const memory of [0, 100, 255, 256, 448, 1000, 5000, 33554432]) budgets.push({ fuel: 200000, memory });
    for (const o of budgets) {
      const x = ref.run(a.program, input, o), y = box.run(b.program, input, o);
      runs++;
      if (x.ending !== y.ending || x.reason !== y.reason || x.fuel !== y.fuel || x.memory !== y.memory || x.result !== y.result || x.digest !== y.digest) {
        if (bad < 12) console.log(`  ${name}, "${id}", budget ${JSON.stringify(o)}: today ${x.name} ${x.reason} fuel ${x.fuel} memory ${x.memory} "${x.result}"; ${name} ${y.name} ${y.reason} fuel ${y.fuel} memory ${y.memory} "${y.result}"`);
        bad++;
      }
    }
  }
  console.log(`${name}: ${runs} runs on every budget of ${PROGRAMS.length} programs, ${bad} differ, ${Math.round(performance.now() - t0)} ms`);
}
process.exit(bad ? 1 : 0);
