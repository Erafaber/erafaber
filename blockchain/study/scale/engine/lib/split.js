// Where the time of a run goes: an engine wrapped so that the time inside execute() and, of it, the time inside the
// World's own methods (the store read and written, the path search, text) are added up apart. What is left of
// execute() is the engine running instructions; what is left of the run is the walls (the input read, the result
// written, the digest of the writes). The clock is read twice a World call (a few thousand a tick).
import { World } from '../../../../src/state.js';
import { makeBox } from './boxx.js';

export const clock = { execute: 0, world: 0, calls: 0, by: {} };
export function reset() { clock.execute = 0; clock.world = 0; clock.calls = 0; clock.by = {}; }
const METHODS = ['get', 'put', 'del', 'scan', 'join', 'slice', 'compare', 'sort', 'signerNow', 'callerNow', 'allowance', 'consume', 'numbersNow', 'path', 'begin', 'enter', 'leave'];
class TimedWorld extends World {}
for (const m of METHODS) {
  const f = World.prototype[m];
  TimedWorld.prototype[m] = function (a, b, c, d) {
    const t0 = performance.now();
    try { return f.call(this, a, b, c, d); } finally { const dt = performance.now() - t0; clock.world += dt; clock.calls++; clock.by[m] = (clock.by[m] || 0) + dt; }
  };
}
export function timedBox(execute, options = {}) {
  const timed = (p, input, fuel, memory, budget, w, fn) => { const t0 = performance.now(); try { return execute(p, input, fuel, memory, budget, w, fn); } finally { clock.execute += performance.now() - t0; } };
  return makeBox(timed, { ...options, WorldClass: options.WorldClass || TimedWorld });
}
