// The same measurement for the three candidates: the SAME inputs (candidate A's sample inputs),
// the same clock loop, one candidate after the other on one thread. A "call" is everything a
// node does for one order once the program is compiled: copy the input in, run, write the
// canonical result. Plain ES module, the same file in Node and in a browser.
import { prepare } from './lib.js';
import { P1_INPUT, p2Input, p3Input, jsCraft, jsNeeds, jsPath, canonicalJs } from '../own-language/samples.js';
import * as WP from '../wasm/programs.js';

const now = () => globalThis.performance.now();
function rate(fn, ms = 300, rounds = 3) {
  let best = 0, sink = 0;
  const w = now(); while (now() - w < 150) sink += fn();
  for (let r = 0; r < rounds; r++) {
    let n = 0, t = now();
    const t0 = t;
    while (t - t0 < ms) { for (let i = 0; i < 8; i++) sink += fn(); n += 8; t = now(); }
    best = Math.max(best, n / ((t - t0) / 1000));
  }
  return best + (sink === -1 ? 1 : 0);
}

const SOURCES = {
  'own-language': async (load) => ({ p1: await load('../own-language/programs/p1-craft.era'), p2: await load('../own-language/programs/p2-needs.era'), p3: await load('../own-language/programs/p3-path.era'), p4: await load('../own-language/programs/p4-runaway.era') }),
  wasm: async () => ({ p1: WP.P1, p2: WP.P2, p3: WP.P3, p4: WP.P4 }),
  'js-subset': async (load) => ({ p1: await load('../js-subset/programs/p1-craft.box.js'), p2: await load('../js-subset/programs/p2-needs.box.js'), p3: await load('../js-subset/programs/p3-path.box.js'), p4: await load('../js-subset/programs/p4-runaway.box.js') }),
};

export async function speed(load, candidates = Object.keys(SOURCES)) {
  const grid = p3Input(false);
  const inputs = { p1: P1_INPUT, p2_12: p2Input(12), p2_1000: p2Input(1000), p3: grid };
  const out = { plain: {} };
  const plainFns = { p1: jsCraft, p2_12: jsNeeds, p2_1000: jsNeeds, p3: jsPath };
  for (const k of Object.keys(inputs)) {
    out.plain[k] = { text: rate(() => canonicalJs(plainFns[k](inputs[k])).length), json: rate(() => JSON.stringify(plainFns[k](inputs[k])).length), answer: canonicalJs(plainFns[k](inputs[k])) };
  }
  for (const candidate of candidates) {
    const src = await SOURCES[candidate](load);
    const res = {};
    for (const k of Object.keys(inputs)) {
      const p = await prepare(candidate, src[k.slice(0, 2)]);
      const input = candidate === 'js-subset' && k === 'p3' ? { size: grid.w, grid: grid.grid } : inputs[k];
      const one = p.call(input, { fuel: 100000000 });
      // candidate B writes ok as 1/0 and candidates word a refusal differently: compare the data
      const norm = (t) => t.replace(/"ok":(true|1)/, '"ok":1');
      res[k] = { outcome: one.outcome, fuel: one.fuel, sameAnswer: norm(one.text) === norm(out.plain[k].answer), calls: rate(() => p.call(input, { fuel: 100000000 }).fuel) };
      res[k].fuelPerSecond = res[k].calls * one.fuel;
    }
    const p4 = await prepare(candidate, src.p4);
    const fuel4 = candidate === 'wasm' ? 20000000 : 2000000;
    res.p4 = { fuel: fuel4, fuelPerSecond: rate(() => p4.call(undefined, { fuel: fuel4 }).fuel, 300, 3) * fuel4 };
    out[candidate] = res;
  }
  for (const k of Object.keys(out.plain)) delete out.plain[k].answer;
  return out;
}
