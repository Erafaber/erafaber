// Conformance vectors: how a vector is written, made into a call and checked. The same module in
// Node and in a browser. The vectors themselves are the JSON files of blockchain/test/vectors/.
//
// A vector is {id, note?, source | sourceFile | sourceParts, input | inputParts, budget?, then the
// expected ending: ending, reason, fuel, result | (resultLength, resultSha256), digest, storeAfter?}.
//   sourceParts / inputParts: [[text, times], ...], joined (for sources and inputs too large to write out)
//   budget: the options of run() as the caller passes them (absent: the chain's limits, version 1):
//     {fuel, memory}, and for Era version 2 {version: 2, store, reach, programs, caller, owner,
//     name, entry}: store is the store's content before the run (a record of key -> value text),
//     programs the table of programs as data (box.js tableOf). The options travel as one value, so
//     every runner (Node, a worker, the chain-box scenario) passes them on unchanged.
//   storeAfter (version 2): the store's content after the run, as a record; the digest covers
//     the keys written and deleted with their value bytes
//   messages (version 5): what the run sent, when it sent something; used (version 6): the links it called along
//   ending, reason: the numeric codes; fuel: the fuel used; result: the exact result text
//   digest: the box's digest of the run (version, codes, fuel, result bytes)
// A batch vector runs one program on many inputs: {id, batch: true, source, inputs: [text...],
// budget?, expect: [[ending, reason, fuel, result], ...], digest: SHA-256 of the runs' digests
// joined by "\n"}.
// A sweep vector (Era version 4, era4.json) runs one program on one input on EVERY fuel budget from..to: {id,
// sweep: [from, to], source, input?, budget (the fuel of each run is the sweep's), counts: {ending code: runs},
// last: [ending, reason, fuel, result] of the largest budget, digest: SHA-256 of the runs' digests joined by "\n"}.
// A program that reads fuel() depends on the count at every point it reads it: this proves it in each engine.

import { sha256 } from '../src/box.js';

export const VECTOR_FILES = ['samples.json', 'attacks.json', 'faults.json', 'language.json', 'state.json', 'paths.json', 'era4.json', 'era5.json', 'era6.json'];

/** Runs a sweep vector (or its definition with `sweep: [from, to]`) on every budget: {count, counts, last, digest}. */
export async function sweepRuns(v, source, runOne) {
  const digests = [], counts = {};
  let last = null;
  for (let f = v.sweep[0]; f <= v.sweep[1]; f++) {
    const r = await runOne(source, inputOf(v), { ...(v.budget || {}), fuel: f });
    digests.push(r.digest);
    counts[r.ending] = (counts[r.ending] || 0) + 1;
    last = [r.ending, r.reason, r.fuel, r.result];
  }
  return { count: digests.length, counts, last, digest: sha256(digests.join('\n')) };
}
export const RESULT_INLINE = 4096; // results longer than this are kept as their length and SHA-256

const joinParts = (parts) => { let out = ''; for (const [text, times] of parts) for (let i = 0; i < times; i++) out += text; return out; };

/** The source text of a vector; `files` maps a sourceFile name to its text. */
export function sourceOf(v, files) {
  if (v.sourceParts) return joinParts(v.sourceParts);
  if (v.sourceFile) {
    if (files[v.sourceFile] === undefined) throw new Error(v.id + ': missing file ' + v.sourceFile);
    return files[v.sourceFile];
  }
  return v.source;
}
export const inputOf = (v) => (v.inputParts ? joinParts(v.inputParts) : v.input === undefined ? 'null' : v.input);

/** The store after a run of version 2: the vector's store before, and the run's writes. */
export function storeAfter(v, r) {
  const before = v.budget && v.budget.store ? v.budget.store : {};
  const m = new Map();
  for (const k of Object.keys(before)) m.set(k, before[k]);
  for (const [k, text] of r.writes) { if (text === null) m.delete(k); else m.set(k, text); }
  const out = {};
  for (const k of [...m.keys()].sort()) out[k] = m.get(k);
  return out;
}
/** A store's content as one comparable text: its pairs in key order. */
const storeText = (s) => (s === undefined ? undefined : JSON.stringify(Object.keys(s).sort().map((k) => [k, s[k]])));

/** What a run gave, written as a vector expects it (v: the vector, for the store before). */
export function observed(r, v = {}) {
  const o = { ending: r.ending, reason: r.reason, fuel: r.fuel };
  if (r.result.length > RESULT_INLINE) { o.resultLength = r.result.length; o.resultSha256 = sha256(r.result); } else o.result = r.result;
  o.digest = r.digest;
  if (r.writes !== undefined) o.storeAfter = storeAfter(v, r);
  if (r.messages !== undefined && r.messages.length) o.messages = r.messages; // Era version 5: what it sent
  if (r.used !== undefined && r.used.length) o.used = r.used; // Era version 6: the links it called along
  return o;
}

/** Differences between a vector's expectation and a run's observation: [] when they agree. */
export function differences(v, o) {
  const out = [];
  for (const k of ['ending', 'reason', 'fuel', 'result', 'resultLength', 'resultSha256', 'digest']) {
    if (v[k] === undefined && o[k] === undefined) continue;
    if (v[k] !== o[k]) out.push(k + ': expected ' + short(v[k]) + ', got ' + short(o[k]));
  }
  if (JSON.stringify(v.messages) !== JSON.stringify(o.messages)) out.push('messages: expected ' + short(v.messages) + ', got ' + short(o.messages));
  if (JSON.stringify(v.used) !== JSON.stringify(o.used)) out.push('used: expected ' + short(v.used) + ', got ' + short(o.used));
  if (storeText(v.storeAfter) !== storeText(o.storeAfter)) out.push('storeAfter: expected ' + short(v.storeAfter) + ', got ' + short(o.storeAfter));
  return out;
}
const short = (x) => { const s = JSON.stringify(x); return s === undefined ? 'nothing' : s.length > 120 ? s.slice(0, 117) + '...' : s; };

/**
 * Runs every vector with `runOne(source, input, budget)` (which returns the box's ending, perhaps
 * from a worker) and returns [{file, id, differences}] for those that disagree, and the count.
 */
export async function runVectors(sets, files, runOne) {
  const failures = [];
  let count = 0, budgets = 0;
  for (const [file, vectors] of sets) {
    for (const v of vectors) {
      const source = sourceOf(v, files);
      if (v.sweep) {
        // counted as one run (a vector), as a runner that makes one call a vector counts it; its budgets apart
        const s = await sweepRuns(v, source, runOne);
        count++;
        budgets += s.count;
        const diffs = [];
        if (JSON.stringify(s.counts) !== JSON.stringify(v.counts)) diffs.push('endings of the sweep: expected ' + short(v.counts) + ', got ' + short(s.counts));
        if (JSON.stringify(s.last) !== JSON.stringify(v.last)) diffs.push('the largest budget: expected ' + short(v.last) + ', got ' + short(s.last));
        if (s.digest !== v.digest) diffs.push('digest of the sweep: expected ' + v.digest + ', got ' + s.digest);
        if (diffs.length) failures.push({ file, id: v.id, differences: diffs });
        continue;
      }
      if (v.batch) {
        const digests = [];
        const diffs = [];
        for (let i = 0; i < v.inputs.length; i++) {
          const r = await runOne(source, v.inputs[i], v.budget);
          count++;
          digests.push(r.digest);
          const want = v.expect[i], got = [r.ending, r.reason, r.fuel, r.result];
          if (want.join('\u0000') !== got.join('\u0000') && diffs.length < 3) diffs.push('input ' + i + ': expected ' + short(want) + ', got ' + short(got));
        }
        const d = sha256(digests.join('\n'));
        if (d !== v.digest) diffs.push('digest of the batch: expected ' + v.digest + ', got ' + d);
        if (diffs.length) failures.push({ file, id: v.id, differences: diffs });
        continue;
      }
      const r = await runOne(source, inputOf(v), v.budget);
      count++;
      const diffs = differences(v, observed(r, v));
      if (diffs.length) failures.push({ file, id: v.id, differences: diffs });
    }
  }
  return { count, failures, budgets };
}
