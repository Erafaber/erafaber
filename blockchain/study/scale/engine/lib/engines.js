// The engines the study compares, each a box {compile, run} (boxx.js): today's machine and the candidates.
import { execute as today } from '../../../../src/machine.js';
import { makeBox } from './boxx.js';
import { makeExecute, extend } from './jsgen.js';
import { fcmp, fadd, fsub } from './doubles.js';
import { InternWorld } from './intern.js';
import { execute as wasm } from './wasmgen.js';
import { Program } from '../../../../src/box.js';
import { compileSource, CompileError } from './compile-c.js';
import { execute as machineC } from './machine-c.js';

/** The study's Era version 4 (make-c.mjs): its compiler as a box's compile(), and its programs' parts. */
export const compileC = (source, version = 1) => {
  try { const parts = compileSource(source, version); return { ok: true, program: Object.freeze({ parts, version: parts.version, instructions: parts.instructions }) }; } catch (e) {
    if (!(e instanceof CompileError)) throw e;
    return { ok: false, ending: 5, reason: e.reason, text: e.text, line: e.line };
  }
};
// the study's Era version 4 on the JavaScript candidate: fuel() anywhere in a segment (the units of the instructions
// after it are still to be spent: ref), the doubles each the last of their segment (they charge fuel of their own)
extend((op, a, b, c, r, k, ref) => {
  if (op === 87) return `${r(a)} = W.fuel + ${ref};`;
  if (op === 88) return `{ if (2 > W.fuel) throw oof(W); W.fuel -= 2; ${r(a)} = X.fcmp(${r(b)}, ${r(c)}); }`;
  if (op === 89 || op === 90) return `{ if (5 > W.fuel) throw oof(W); W.fuel -= 5; W.mem += 256; if (W.mem > W.memBudget) { W.mem -= 256; throw oom(W, 0); } ${r(a)} = X.${op === 89 ? 'fadd' : 'fsub'}(${r(b)}, ${r(c)}); }`;
  throw new Error('box defect: an instruction the compiler does not have');
}, { fcmp, fadd, fsub }, [88, 89, 90]);
const partsC = (p) => (p !== null && typeof p === 'object' && p.parts !== undefined ? p.parts : Program.parts(p));

export const engines = {
  today: () => makeBox(today),
  js: () => makeBox(makeExecute({ ic: true })),
  'today+names': () => makeBox(today, { WorldClass: InternWorld }),
  'js+names': () => makeBox(makeExecute({ ic: true }), { WorldClass: InternWorld }),
  wasm: () => makeBox(wasm),
  c: () => makeBox(machineC, { compileFn: compileC, partsOf: partsC }),
  'js-c': () => makeBox(makeExecute(), { compileFn: compileC, partsOf: partsC }),
  'js-noic': () => makeBox(makeExecute({ ic: false })),
  'js-array': () => makeBox(makeExecute({ big: 0 })),
  'js-locals': () => makeBox(makeExecute({ maxFrame: 256 })), // the first prototype: every register a local (the host's stack is passed)
};
// tuning: js:BIG:CHUNK (the size above which a function is cut into chunks, and the size of a chunk)
export function tuned(name) { const [, big, chunkSize] = name.split(':'); return makeBox(makeExecute({ big: +big, chunkSize: +chunkSize })); }
