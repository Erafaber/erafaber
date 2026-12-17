// The cases of section 6 (calls between programs), the same in Node and in a browser: what one call costs in fuel
// (exact: the difference of two runs that make a different number of calls) and in time (a loop of calls, the best of
// rounds, less the same loop with a function of the caller's own program in the call's place).
//
//   callsRun({ base, ms, rounds }) -> [{id, chars: of the value, fuel: of one call, ns: of one call, fuelFn, nsFn}]
import { boxOf } from './bench.js';
import { UNIT } from './kinds.js';

const now = () => globalThis.performance.now();
const GROUP_INPUT = '{"g0":"0","mb":4000000,"rel":[],"rs":[0],"sh":410000,"t":31}';
const many = (n) => '[' + Array.from({ length: n }, () => UNIT).join(',') + ']';
/** The declared reach of the game's chain.region (blockchain/game/load.js REGION_REACH): 28 read and 25 write patterns, 25 of each with a placeholder. */
const SLOTS = Array.from({ length: 25 }, (_, i) => 'g' + i);
const REGION_REACH = { read: ['game/cfg', 'game/lim', 'game/tn', ...SLOTS.map((s) => `game/{input.${s}}/*`)].sort(), write: SLOTS.map((s) => `game/{input.${s}}/*`).sort() };
const RET0 = 'fn main(input) { return 0; }', ECHO = 'fn main(input) { return input; }';
const loopOf = (body, n) => `fn f(v) { return 0; }\nfn g(v) { return v; }\nfn main(input) { let x = 0; for i in range(0, ${n}) { ${body} } return 0; }`;

export const CALLS = [
  { id: 'the smallest: an integer in, an integer back', input: '1', callee: RET0, fn: 'f' },
  { id: 'a group\'s input in (61 characters), an integer back', input: GROUP_INPUT, callee: RET0, fn: 'f' },
  { id: 'the same, the callee declaring chain.region\'s reach (53 patterns, 50 with a placeholder)', input: GROUP_INPUT, callee: RET0, fn: 'f', reach: REGION_REACH },
  { id: 'a unit in (524 characters), an integer back', input: UNIT, callee: RET0, fn: 'f' },
  { id: 'a unit in, the unit back', input: UNIT, callee: ECHO, fn: 'g' },
  { id: '10 units in (5,251 characters), the 10 back', input: many(10), callee: ECHO, fn: 'g' },
  { id: '100 units in (52,501 characters), the 100 back', input: many(100), callee: ECHO, fn: 'g' },
];

function timeOf(box, source, input, options, ms, rounds) {
  const p = box.compile(source, 4).program;
  const o = { fuel: 10000000, ...options };
  const first = box.run(p, input, o);
  if (first.ending !== 0) throw new Error('calls: ' + first.name + ' ' + first.text);
  for (let i = 0; i < 3; i++) box.run(p, input, o);
  let best = Infinity;
  for (let r = 0; r < rounds; r++) {
    let n = 0;
    const t0 = now();
    let t = t0;
    do { box.run(p, input, o); n++; t = now(); } while (t - t0 < ms || n < 2);
    const each = (t - t0) * 1e6 / n;
    if (each < best) best = each;
  }
  return { ns: best, fuel: first.fuel };
}

export async function callsRun({ base = '', ms = 40, rounds = 3 }) {
  const box = await boxOf(base);
  const out = [];
  for (const c of CALLS) {
    const N = c.input.length > 20000 ? 8 : c.input.length > 2000 ? 40 : 400;
    const programs = { p: { source: c.callee, era: 4, ...(c.reach ? { reach: c.reach } : {}) } };
    const call = (n) => timeOf(box, loopOf('x = call("p", input);', n), c.input, { programs }, ms, rounds);
    const own = (n) => timeOf(box, loopOf(`x = ${c.fn}(input);`, n), c.input, {}, ms, rounds);
    const c1 = call(N), c2 = call(2 * N), f1 = own(N), f2 = own(2 * N);
    out.push({ id: c.id, chars: c.input.length, fuel: (c2.fuel - c1.fuel) / N, ns: (c2.ns - c1.ns) / N, fuelFn: (f2.fuel - f1.fuel) / N, nsFn: (f2.ns - f1.ns) / N });
  }
  // the depth: a chain of 200 programs, each calling the next (the limit of calls inside one another)
  const t = {};
  for (let i = 0; i < 198; i++) t['p' + i] = { source: `fn main(input) { return call("p${i + 1}", input); }`, era: 4 };
  t.p198 = { source: RET0, era: 4 };
  const deep = timeOf(box, 'fn main(input) { return call("p0", 1); }', '1', { programs: t }, ms, rounds);
  out.push({ id: 'a chain of 200 programs, each calling the next (the depth limit): a call of it', chars: 1, fuel: deep.fuel / 199, ns: deep.ns / 199, fuelFn: null, nsFn: null });
  return out;
}
