// Comparison study of the three box prototypes (../own-language, ../wasm, ../js-subset).
// One way to call each candidate, so that the same attack or measurement runs on all three.
// Plain ES module, the same file in Node and in a browser page. Study code: nothing imports it
// from outside blockchain/study/compare/.
import * as A from '../own-language/box.js';
import * as B from '../wasm/box.js';
import * as C from '../js-subset/box.js';

export const CANDIDATES = ['own-language', 'wasm', 'js-subset'];

/**
 * prepare(candidate, source) -> { refused: text } or { call(input, {fuel, mem, depth}) }.
 * call returns { outcome, fuel, text } where text is what a node would hash (result or failure).
 * A box that throws is not caught here: the caller records it as a host failure.
 */
export async function prepare(candidate, source) {
  if (candidate === 'own-language') {
    const c = A.compile(source);
    if (!c.ok) return { refused: c.detail };
    return { call: (input, o = {}) => {
      const r = A.run(c.program, input === undefined ? null : input, { fuel: o.fuel, memory: o.mem });
      return { outcome: r.ok ? 'ok' : r.error, fuel: r.fuel, text: r.ok ? r.out : r.detail };
    } };
  }
  if (candidate === 'wasm') {
    let box;
    try { box = await B.Box.load(source); } catch (e) { if (/^box: /.test(e.message)) return { refused: e.message }; throw e; }
    return { call: (input, o = {}) => {
      const r = box.run(input === undefined ? 0 : input, o.fuel === undefined ? 1000000 : o.fuel, o.mem === undefined ? B.MEM_BYTES : o.mem);
      return { outcome: r.ok ? 'ok' : r.err, fuel: r.fuel, text: r.ok ? r.out : '' };
    } };
  }
  let p;
  try { p = C.compile(source); } catch (e) { if (e instanceof C.BoxSyntaxError) return { refused: e.message }; throw e; }
  return { call: (input, o = {}) => {
    const r = p.run(input === undefined ? null : input, { fuel: o.fuel, mem: o.mem, depth: o.depth });
    return { outcome: r.status, fuel: r.fuel, text: r.output === null ? r.error : r.output };
  } };
}

export async function sha256(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Integer generator (no Math.random): the same numbers on every engine. */
export function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s >>> 8; };
}

const short = (s) => { s = String(s); return s.length > 700 ? s.slice(0, 80) + '... (' + s.length + ' characters)' : s; };

/**
 * Runs one case { candidate, name, source, input?, fuel?, mem?, depth?, run? } and returns a row
 * (`load(name)` gives the text of a file, by its path from this folder, to a case that asks).
 * { candidate, name, outcome, fuel, detail, digest, ms, info }. `digest` covers outcome, fuel and
 * the full text; `ms` and `info` are measurements and are not part of it.
 */
export async function runCase(c, load) {
  const row = { candidate: c.candidate, name: c.name, outcome: '', fuel: 0, detail: '', digest: '', ms: 0, info: c.note || '' };
  const t0 = globalThis.performance.now();
  let text = '', phase = 'compiling';
  try {
    if (c.run) {
      const r = await c.run({ prepare, lcg, load });
      row.outcome = r.outcome; row.fuel = r.fuel || 0; text = r.text === undefined ? '' : r.text; if (r.info) row.info = r.info;
    } else {
      const p = await prepare(c.candidate, typeof c.source === 'function' ? c.source() : c.source);
      if (p.refused !== undefined) { row.outcome = 'refused'; text = p.refused; } else {
        const input = c.input ? c.input() : undefined; // no input: null, or 0 for candidate B, which has no null
        const t1 = globalThis.performance.now();
        phase = 'running';
        const r = p.call(input, { fuel: c.fuel, mem: c.mem, depth: c.depth });
        row.runMs = globalThis.performance.now() - t1;
        row.outcome = r.outcome; row.fuel = r.fuel; text = r.text;
      }
    }
  } catch (e) {
    // The box threw: a node could not turn this call into a result. The class is kept, and the
    // message apart, because engines word their messages differently.
    row.outcome = 'HOST THREW ' + (e && e.name);
    row.info = (row.info ? row.info + '; ' : '') + (c.run ? '' : 'thrown while ' + phase + ': ') + short(e && e.message);
    text = '';
  }
  row.ms = globalThis.performance.now() - t0;
  row.detail = short(text);
  row.length = text.length;
  row.digest = await sha256(row.outcome + '\n' + row.fuel + '\n' + (text.length > 20000000 ? 'length ' + text.length : text));
  return row;
}
