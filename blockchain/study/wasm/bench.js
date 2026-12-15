// Measurements and digests of the study; the same file runs in Node and in a browser page.
import { Box, compile } from './box.js';
import * as P from './programs.js';

const FUEL = 10000000;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

/** One row per sample: the result, the fuel charged and SHA-256(result + "\n" + fuel). */
export async function digests() {
  const samples = [
    ['P1 craft', P.P1, P.input1(), FUEL],
    ['P1 craft, refused', P.P1, P.input1Missing(), FUEL],
    ['P2 needs N=12', P.P2, P.input2(12), FUEL],
    ['P2 needs N=1000', P.P2, P.input2(1000), FUEL],
    ['P3 path 64x64', P.P3, P.input3(), FUEL],
    ['P4 runaway, fuel 1000000', P.P4, 0, 1000000],
    ['P4 runaway, fuel 777777', P.P4, 0, 777777],
    ['P2 N=1000, fuel 50000', P.P2, P.input2(1000), 50000],
    ...P.P5.map((h) => ['P5 ' + h.name, h.src, { a: 1 }, FUEL]),
  ];
  const rows = [];
  for (const [name, src, input, fuel] of samples) {
    let text, used = 0;
    try {
      const r = (await Box.load(src)).run(input, fuel);
      text = r.ok ? r.out : '!' + r.err;
      used = r.fuel;
    } catch (e) {
      if (!/^box: /.test(e.message)) throw e;
      text = '!compile';
    }
    rows.push({ name, result: text.length > 60 ? text.slice(0, 57) + '...' : text, fuel: used, digest: await sha(text + '\n' + used) });
  }
  return rows;
}

let sink = 0;
function rate(fn, ms) {
  const now = () => performance.now();
  let t0 = now();
  while (now() - t0 < ms / 3) sink += fn(); // warm up
  let n = 0, t;
  t0 = now();
  do { sink += fn(); n++; t = now(); } while (t - t0 < ms);
  return n / ((t - t0) / 1000);
}

/** Calls per second of each sample in the box and as plain JavaScript, and fuel units per second. */
export async function perf(ms = 600) {
  const out = {};
  const cases = [
    ['p1', P.P1, P.input1(), P.plain1],
    ['p2_12', P.P2, P.input2(12), P.plain2],
    ['p2_1000', P.P2, P.input2(1000), P.plain2],
    ['p3', P.P3, P.input3(), P.plain3],
  ];
  for (const [key, src, input, plain] of cases) {
    const box = await Box.load(src);
    const fuel = box.run(input, FUEL).fuel;
    const boxRate = rate(() => box.run(input, FUEL).out.length, ms);
    const plainRate = rate(() => (plain(input) === null ? 0 : 1), ms);
    const plainTextRate = rate(() => JSON.stringify(plain(input)).length, ms);
    out[key] = { fuel, box: boxRate, plain: plainRate, plainText: plainTextRate, fuelPerSec: fuel * boxRate };
  }
  const p4 = await Box.load(P.P4);
  out.p4 = { fuel: FUEL, box: rate(() => p4.run(0, FUEL).fuel, ms) };
  out.p4.fuelPerSec = out.p4.box * FUEL;
  // compile + instantiate, per program
  let t0 = performance.now(), n = 0;
  while (performance.now() - t0 < ms) { compile(P.P1); n++; }
  out.compileMs = (performance.now() - t0) / n;
  t0 = performance.now(); n = 0;
  const prog = compile(P.P1);
  while (performance.now() - t0 < ms) { await Box.load(prog); n++; }
  out.instantiateMs = (performance.now() - t0) / n;
  out.sink = sink > 0;
  return out;
}

export async function runAll(ms) {
  return { digests: await digests(), perf: await perf(ms) };
}
