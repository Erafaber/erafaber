// DETERMINISM of recursion, candidate C. Its interpreter recurses on the host's stack and limits
// recursion by "units" (the sum over the call stack of each function's tree depth; limit 2,500).
// The author measured one shape (a body 100 minus signs deep: host overflow at 9,116 units in
// Node). Here other shapes are tried, each 100 deep around the recursive call, to look for one
// whose host frames are larger per unit. With the default limit every shape must end "too deep" with
// the same fuel everywhere (that is the digest). `info` gives, for each shape, the smallest depth
// limit at which the host's stack ends before the box's limit: a figure under 2,500 would mean
// that a program within the default limit overflows the host. stack-worker.js runs probe() in a Worker, whose stack may be smaller.
import { compile, BoxSyntaxError } from '../../js-subset/box.js';

// Each shape is a function of n, the nesting around the recursive call; probe() takes the deepest
// of 100, 55 and 35 that the grammar accepts (some shapes cost two levels of nesting each).
const wrap = (open, close) => (n) => `function f(n) { return ${open.repeat(n)}f(n + 1)${close.repeat(n)}; }`;
const nest = (open, close) => (n) => { let s = 'return f(n + 1);'; for (let i = n; i > 0; i--) s = open(i) + ' ' + s + ' ' + close; return `function f(n) { ${s} return 0; }`; };
export const SHAPES = {
  'shallow': () => 'function f(n) { return f(n + 1); }',
  'minus signs': wrap('0 - (', ')'),
  'array literals': wrap('[', ']'),
  'array spreads': wrap('[...', ']'),
  'record literals': wrap('{a: ', '}'),
  'record spreads': wrap('{...', '}'),
  'computed keys': wrap('{["k"]: ', '}'),
  'ternaries': wrap('true ? (', ') : 0'),
  'slice calls': wrap('slice(', ', 0, 0)'),
  'min calls': wrap('min(0, ', ')'),
  'index reads': wrap('[0, 0][', ']'),
  'not signs': wrap('!(', ')'),
  'and chain': wrap('true && (', ')'),
  'if blocks': nest(() => 'if (true) {', '}'),
  'while blocks': nest(() => 'while (true) {', '}'),
  'for-of blocks': nest((i) => `for (const x${i} of [0]) {`, '}'),
  'for blocks': nest((i) => `for (let i${i} = 0; i${i} < 1; i${i}++) {`, '}'),
  'compound assignment': (n) => `function f(n) { const a = [0]; a[0] += ${'0 - ('.repeat(n)}f(n + 1)${')'.repeat(n)}; return 0; }`,
};
const MAIN = '\nfunction main(input) { return f(0); }';

/** For each shape: fuel and status with the default limits, and the units the host held without them. */
export function probe() {
  const out = {};
  for (const [name, make] of Object.entries(SHAPES)) {
    let p = null, n = 0;
    for (n of [100, 55, 35]) { try { p = compile(make(n) + MAIN); break; } catch (e) { if (!(e instanceof BoxSyntaxError)) throw e; } }
    if (!p) { out[name] = { kept: 'refused', keptFuel: 0, free: 'refused', units: null }; continue; }
    const big = { fuel: 1000000000, mem: 1000000000000 };
    const kept = p.run(null, {});
    // the smallest depth limit at which the host's stack ends before the box's own limit does
    const overflows = (limit) => p.run(null, { ...big, depth: limit }).status === 'host error';
    let lo = 1000, hi = 400000;
    if (overflows(lo)) hi = lo; else if (!overflows(hi)) lo = hi;
    while (hi - lo > 50) { const mid = (lo + hi) >> 1; if (overflows(mid)) hi = mid; else lo = mid; }
    out[name] = { n, kept: kept.status, keptFuel: kept.fuel, units: hi };
  }
  return out;
}

export default {
  id: '07-host-stack', kind: 'determinism',
  cases: [{ candidate: 'js-subset', name: '18 recursion shapes, each 100 deep, default limits', run: async () => {
    const r = probe();
    const names = Object.keys(r);
    const worst = names.filter((n) => r[n].units !== null).sort((x, y) => r[x].units - r[y].units)[0];
    const bad = names.filter((n) => r[n].kept !== 'too deep');
    return {
      outcome: bad.length ? 'NOT "too deep": ' + bad.map((n) => n + '=' + r[n].kept).join(', ') : 'too deep, all shapes',
      fuel: names.reduce((s, n) => s + r[n].keptFuel, 0),
      text: names.map((n) => `${n}:${r[n].kept}:${r[n].keptFuel}`).join(' | '),
      info: `depth limit at which the host stack ends first (the box's limit is 2500): lowest ${r[worst].units} (${worst}); all: ` + names.map((n) => `${n} ${r[n].units}`).join(', '),
    };
  } }],
};
