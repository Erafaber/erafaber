// The box in a worker of its own: a page starts it with
//   new Worker(new URL('blockchain/src/box-worker.js', base), { type: 'module' })
// and no script of the page runs in the worker's realm, so none can change the host functions the
// box uses. In Node the same box runs directly: import box.js.
//
// Messages, page -> worker:
//   {id, op: 'run', source, input, budget}   source: Era text; input: JSON text; budget: {fuel, memory} or absent
//   {id, op: 'compile', source}
// Replies, worker -> page:
//   {id, ending, name, reason, fuel, memory, result, digest, text, line}        for 'run'
//   {id, ok, bounded, instructions} or {id, ok: false, ending, reason, text, line}   for 'compile'
//   {id, defect: message}   the box itself failed: never a result of the program
// The worker keeps the programs it compiled, by source text, so a program run again is not
// compiled again (at most KEEP of them, none longer than LIMITS.source).

import { compile, run, VERSION, LIMITS } from './box.js';

const KEEP = 256;
const compiled = new Map();

function programOf(source) {
  if (source.length > LIMITS.source) return compile(source); // refused: never kept
  let c = compiled.get(source);
  if (c === undefined) {
    c = compile(source);
    if (compiled.size >= KEEP) compiled.clear();
    compiled.set(source, c);
  }
  return c;
}

self.onmessage = (event) => {
  const m = event.data || {};
  try {
    if (m.op === 'compile') {
      const c = programOf(m.source);
      self.postMessage(c.ok ? { id: m.id, ok: true, bounded: c.program.bounded, instructions: c.program.instructions }
        : { id: m.id, ok: false, ending: c.ending, reason: c.reason, text: c.text, line: c.line });
    } else if (m.op === 'run') {
      const c = typeof m.source === 'string' ? programOf(m.source) : null;
      const r = c && c.ok ? run(c.program, m.input, m.budget) : run(m.source, m.input, m.budget);
      self.postMessage({ id: m.id, ...r });
    } else if (m.op === 'version') {
      self.postMessage({ id: m.id, version: VERSION });
    } else {
      self.postMessage({ id: m.id, defect: 'unknown op' });
    }
  } catch (e) {
    self.postMessage({ id: m.id, defect: String(e && e.message) });
  }
};
