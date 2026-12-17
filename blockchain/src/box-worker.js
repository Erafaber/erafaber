// The box in a worker of its own: a page starts it with
//   new Worker(new URL('blockchain/src/box-worker.js', base), { type: 'module' })
// and no script of the page runs in the worker's realm, so none can change the host functions the
// box uses. In Node the same box runs directly: import box.js.
//
// Messages, page -> worker:
//   {id, op: 'run', source, input, budget}   source: Era text; input: JSON text; budget: the options
//                                            of run() (box.js): {fuel, memory}, and for version 2
//                                            {version, store, reach, programs, caller, owner, name, entry},
//                                            the store and the table of programs as data; or absent
//   {id, op: 'compile', source, version}
// Replies, worker -> page:
//   {id, ending, name, reason, fuel, memory, result, digest, text, line, writes?}   for 'run'
//   {id, ok, bounded, instructions, entries, views} or {id, ok: false, ending, reason, text, line}   for 'compile'
//   {id, defect: message}   the box itself failed: never a result of the program
// The worker keeps the programs it compiled, by version and source text, so a program run again
// is not compiled again (at most KEEP of them, none longer than LIMITS.source).

import { compile, run, VERSION, VERSIONS, LIMITS } from './box.js';

const KEEP = 256;
const compiled = new Map();

function programOf(source, version) {
  if (source.length > LIMITS.source || (version !== 1 && version !== 2 && version !== 3)) return compile(source, version); // refused: never kept
  const key = version + ':' + source;
  let c = compiled.get(key);
  if (c === undefined) {
    c = compile(source, version);
    if (compiled.size >= KEEP) compiled.clear();
    compiled.set(key, c);
  }
  return c;
}
const versionOf = (options) => (options && options.version !== undefined ? options.version : 1);

self.onmessage = (event) => {
  const m = event.data || {};
  try {
    if (m.op === 'compile') {
      const c = programOf(m.source, m.version === undefined ? 1 : m.version);
      self.postMessage(c.ok ? { id: m.id, ok: true, bounded: c.program.bounded, instructions: c.program.instructions, entries: c.program.entries, views: c.program.views }
        : { id: m.id, ok: false, ending: c.ending, reason: c.reason, text: c.text, line: c.line });
    } else if (m.op === 'run') {
      const c = typeof m.source === 'string' ? programOf(m.source, versionOf(m.budget)) : null;
      const r = c && c.ok ? run(c.program, m.input, m.budget) : run(m.source, m.input, m.budget);
      self.postMessage({ id: m.id, ...r });
    } else if (m.op === 'version') {
      self.postMessage({ id: m.id, version: VERSION, versions: VERSIONS });
    } else {
      self.postMessage({ id: m.id, defect: 'unknown op' });
    }
  } catch (e) {
    self.postMessage({ id: m.id, defect: String(e && e.message) });
  }
};
