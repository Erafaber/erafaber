// Digests and measurements, the same code in Node and in a browser. Plain ES module.
import { compile, run, receipt } from './box.js';
import { digestRuns, P1_INPUT, p2Input, p3Input, jsCraft, jsNeeds, jsPath, canonicalJs } from './samples.js';

async function sha256(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** One row per run: what happened, the fuel, and SHA-256 of the receipt (result + fuel). */
export async function digests(sources) {
  const rows = [];
  for (const d of digestRuns(sources)) {
    const c = compile(d.source !== undefined ? d.source : sources[d.file]);
    let text, outcome, fuel = 0, detail = '';
    if (!c.ok) { text = `compile error|${c.line}|${c.detail}`; outcome = 'compile error'; detail = `line ${c.line}: ${c.detail}`; } else {
      const r = run(c.program, d.input, { fuel: d.fuel, memory: d.memory });
      text = receipt(r); outcome = r.ok ? 'ok' : r.error; fuel = r.fuel;
      detail = r.ok ? (r.out.length > 90 ? r.out.slice(0, 90) + '...' : r.out) : (r.detail ? `line ${r.line}: ${r.detail}` : `line ${r.line}`);
    }
    rows.push({ id: d.id, outcome, fuel, detail, digest: await sha256(text) });
  }
  return rows;
}

const now = () => globalThis.performance.now();

/** Calls of fn per second: the best of `rounds` rounds of at least `ms` milliseconds each. */
function rate(fn, ms, rounds) {
  let best = 0, sink = 0;
  for (let i = 0; i < 200; i++) sink += fn().length | 0; // warm up
  for (let r = 0; r < rounds; r++) {
    let n = 0, batch = 16;
    const t0 = now();
    let t = t0;
    while (t - t0 < ms) { for (let i = 0; i < batch; i++) sink += fn().length | 0; n += batch; t = now(); }
    const per = n / ((t - t0) / 1000);
    if (per > best) best = per;
  }
  return { perSecond: best, sink };
}

export function measure(sources, ms = 400, rounds = 5) {
  const prog = (f) => compile(sources[f]).program;
  const p1 = prog('p1-craft.era'), p2 = prog('p2-needs.era'), p3 = prog('p3-path.era'), p4 = prog('p4-runaway.era');
  const in2 = p2Input(12), in2k = p2Input(1000), in3 = p3Input(false);
  const out = {};
  const pair = (name, program, input, js) => {
    const r = run(program, input, { fuel: 100000000 });
    if (!r.ok) throw new Error(name + ': ' + r.error);
    if (canonicalJs(js(input)) !== r.out) throw new Error(name + ': the box and plain JavaScript disagree');
    const box = rate(() => run(program, input, { fuel: 100000000 }).out, ms, rounds).perSecond;
    const jsCanon = rate(() => canonicalJs(js(input)), ms, rounds).perSecond; // same work: result as canonical text
    const jsJson = rate(() => JSON.stringify(js(input)), ms, rounds).perSecond; // result as JSON text
    out[name] = { fuel: r.fuel, box, jsCanon, jsJson, stepsPerSecond: box * r.fuel, overCanon: jsCanon / box, overJson: jsJson / box };
  };
  pair('P1 craft', p1, P1_INPUT, jsCraft);
  pair('P2 needs N=12', p2, in2, jsNeeds);
  pair('P2 needs N=1000', p2, in2k, jsNeeds);
  pair('P3 path 64x64', p3, in3, jsPath);
  // P4: pure instruction speed, no input or output to speak of
  const fuel4 = 2000000;
  const r4 = rate(() => (run(p4, {}, { fuel: fuel4 }).error), Math.max(ms, 400), rounds).perSecond;
  out['P4 runaway'] = { fuel: fuel4, box: r4, stepsPerSecond: r4 * fuel4 };
  // compile time of P1 (a node compiles a program once and keeps the bytecode)
  out['compile P1'] = { box: rate(() => String(compile(sources['p1-craft.era']).program.instructions), ms, 2).perSecond };
  return out;
}

export async function all(sources, ms, rounds) {
  return { digests: await digests(sources), measures: measure(sources, ms, rounds) };
}
