// Candidate B keeps one WebAssembly instance, with 16 MiB of linear memory, per loaded program.
// How many can a node hold? Loads `n` instances of the craft sample and keeps them; runs the
// first `runs` of them once each (a run wipes, and so touches, the whole 16 MiB the first time).
import { Box, compile } from '../wasm/box.js';
import { P1, input1 } from '../wasm/programs.js';

export async function instances(n, runs) {
  const prog = compile(P1);
  const kept = [];
  const t0 = performance.now();
  let failed = null;
  for (let i = 0; i < n; i++) {
    try { kept.push(await Box.load(prog)); } catch (e) { failed = { at: i, error: e.name + ': ' + String(e.message).slice(0, 120) }; break; }
  }
  const loadMs = performance.now() - t0;
  let ran = 0, runFailed = null;
  const t1 = performance.now();
  for (let i = 0; i < Math.min(runs, kept.length); i++) {
    try { if (kept[i].run(input1(), 100000).ok) ran++; } catch (e) { runFailed = { at: i, error: e.name + ': ' + String(e.message).slice(0, 120) }; break; }
  }
  return { asked: n, loaded: kept.length, failed, loadMsEach: loadMs / Math.max(1, kept.length), ran, runFailed, firstRunMsEach: (performance.now() - t1) / Math.max(1, ran) };
}
