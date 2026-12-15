// What the chain-box scenario runs on the box (blockchain/src/), the same module in Node and in a
// browser page. It imports nothing: the box's run() and sha256() and the vectors' helpers are
// passed in. Everything a tampered run needs is captured here at load, so replacing host
// functions (tamper()) changes only what the box itself would see.
//
//   calls(sets, files, sourceOf, inputOf) -> [{label, source, input, budget}]: one per run of the vectors
//   fingerprints(calls, run, sha256)      -> one line per call: label, ending, reason, fuel, result bytes, digest,
//                                            and for Era version 2 the keys written and deleted with their value bytes
//   fingerprintsAsync(calls, runOne, sha256)   the same through runOne (a worker), in order
//   compare(got, want)                     -> {count, differing, first: [{at, got, want}]}
//   tamper(set)                            -> restore(): replaces host functions (STATED or LIKE)
//   storeChecks(calls, run, MemoryStore)   -> all or nothing on a real store object (version 2 calls)
//   writesChecksAsync(calls, runOne)       -> the same through runOne (store as data): no writes unless ok

const ArrayOf = Array;
const RESULT_INLINE = 200;   // results longer than this are fingerprinted by length and SHA-256

/** One call per run: a batch vector gives one call per input. */
export function calls(sets, files, sourceOf, inputOf) {
  const out = [];
  for (const [file, vectors] of sets) {
    for (let k = 0; k < vectors.length; k++) {
      const v = vectors[k];
      const source = sourceOf(v, files);
      if (v.batch) for (let i = 0; i < v.inputs.length; i++) out.push({ label: file + '#' + k + ' ' + v.id + ' input ' + i, source, input: v.inputs[i], budget: v.budget });
      else out.push({ label: file + '#' + k + ' ' + v.id, source, input: inputOf(v), budget: v.budget, storeAfter: v.storeAfter });
    }
  }
  return out;
}

/** The keys written and deleted, each with its value bytes, as one text (no host function of tamper()). */
function writesOf(writes, sha256) {
  let t = '';
  for (let i = 0; i < writes.length; i++) {
    const k = writes[i][0], v = writes[i][1];
    t += k.length + ':' + k + (v === null ? ' -' : ' ' + v.length + ':' + v) + '\n';
  }
  return writes.length + (t.length <= RESULT_INLINE ? ' "' + t + '"' : ' ' + t.length + ':' + sha256(t));
}

function line(label, r, sha256) {
  const res = r.result.length <= RESULT_INLINE ? '"' + r.result + '"' : r.result.length + ':' + sha256(r.result);
  const w = r.writes === undefined ? '' : ' writes ' + writesOf(r.writes, sha256);
  return label + ' | ending ' + r.ending + ' reason ' + r.reason + ' fuel ' + r.fuel + ' result ' + res + w + ' digest ' + r.digest;
}

/** Runs every call directly; uses no host function a tamper() set replaces. */
export function fingerprints(list, run, sha256) {
  const out = new ArrayOf(list.length);
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    out[i] = line(c.label, run(c.source, c.input, c.budget), sha256);
  }
  return out;
}

/** Runs every call through runOne (source, input, budget) -> Promise of the box's ending, one at a time. */
export async function fingerprintsAsync(list, runOne, sha256) {
  const out = new ArrayOf(list.length);
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    out[i] = line(c.label, await runOne(c.source, c.input, c.budget), sha256);
  }
  return out;
}

export function compare(got, want) {
  const first = [];
  let differing = 0;
  const n = got.length > want.length ? got.length : want.length;
  for (let i = 0; i < n; i++) {
    if (got[i] !== want[i]) { differing++; if (first.length < 3) first[first.length] = { at: i, got: got[i], want: want[i] }; }
  }
  return { count: got.length, expected: want.length, differing, first };
}

function reverseInPlace(a) {
  for (let i = 0, j = a.length - 1; i < j; i++, j--) { const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

/**
 * The host functions a page's script replaces after the box was created. STATED: those the
 * delivery names (Map.prototype.get, Array.prototype.sort, JSON.stringify) and their neighbours.
 * LIKE: the others a box written in plain JavaScript would reach for ("and the like").
 * Each replacement gives a wrong answer without throwing.
 */
export const STATED = [
  [() => Map.prototype, 'get', function () { return undefined; }],
  [() => Map.prototype, 'set', function () { return this; }],
  [() => Map.prototype, 'has', function () { return false; }],
  [() => Array.prototype, 'sort', function () { return reverseInPlace(this); }],
  [() => JSON, 'stringify', function () { return '"tampered"'; }],
  [() => JSON, 'parse', function () { return 0; }],
];
export const LIKE = [
  [() => String.prototype, 'slice', function () { return 'x'; }],
  [() => String.prototype, 'charCodeAt', function () { return 0; }],
  [() => String.prototype, 'indexOf', function () { return -1; }],
  [() => String, 'fromCharCode', function () { return 'x'; }],
  [() => Array.prototype, 'slice', function () { return []; }],
  [() => Array.prototype, 'join', function () { return 'x'; }],
  [() => Array.prototype, 'push', function () { return 0; }],
  [() => Array.prototype, 'indexOf', function () { return -1; }],
  [() => Array, 'isArray', function () { return false; }],
  [() => Object, 'keys', function () { return []; }],
  [() => Object, 'freeze', function (o) { return o; }],
  [() => Math, 'clz32', function () { return 0; }],
  [() => Function.prototype, 'call', function () { return undefined; }],
  [() => Function.prototype, 'apply', function () { return undefined; }],
  [() => Function.prototype, 'bind', function () { return function () { return undefined; }; }],
];

/** Replaces every function of `set`; returns restore(), which puts the originals back. */
export function tamper(set) {
  const saved = new ArrayOf(set.length);
  for (let i = 0; i < set.length; i++) {
    const [holder, key, fake] = set[i];
    const h = holder();
    saved[i] = [h, key, h[key]];
    h[key] = fake;
  }
  return function restore() { for (let i = saved.length - 1; i >= 0; i--) saved[i][0][saved[i][1]] = saved[i][2]; };
}

/** True when the replacements of STATED are in force (so a tampered run really ran tampered). */
export function statedInForce() {
  const m = new Map();
  m.set('k', 1);
  return m.get('k') === undefined && [1, 2, 3].sort()[0] === 3 && JSON.stringify({ a: 1 }) === '"tampered"';
}
/** True when the replacements of LIKE are in force. */
export function likeInForce() {
  return 'abc'.slice(1) === 'x' && [1, 2].join(',') === 'x' && Math.clz32(1) === 0 && [].push(1) === 0;
}

const isV2 = (c) => c.budget !== undefined && c.budget !== null && c.budget.version === 2;
const pairsText = (rec) => JSON.stringify(Object.keys(rec).sort().map((k) => [k, rec[k]]));

/**
 * All or nothing on a real store object: every version 2 call runs with a MemoryStore made from
 * the vector's store before, wrapped so that every put and delete the box makes is counted. A run
 * that did not end ok must leave the store byte-identical (no put, no delete, no writes); a run
 * that ended ok must leave exactly the vector's storeAfter, one put or delete per write.
 * Runs untampered (it uses JSON and Object.keys).
 */
export function storeChecks(list, run, MemoryStore) {
  const out = { runs: 0, notOk: 0, ok: 0, notOkChanged: 0, okWrong: 0, first: [] };
  for (const c of list) {
    if (!isV2(c)) continue;
    const before = c.budget.store || {};
    const mem = new MemoryStore(before);
    const beforeText = pairsText(mem.data());
    let changes = 0;
    const rec = {
      get: (k) => mem.get(k),
      scan: (p, a, n) => mem.scan(p, a, n),
      put: (k, v) => { changes++; mem.put(k, v); },
      delete: (k) => { changes++; mem.delete(k); },
    };
    const r = run(c.source, c.input, { ...c.budget, store: rec });
    const afterText = pairsText(mem.data());
    out.runs++;
    if (r.ending !== 0) {
      out.notOk++;
      if (afterText !== beforeText || changes !== 0 || r.writes.length !== 0) {
        out.notOkChanged++;
        if (out.first.length < 3) out.first.push({ label: c.label, ending: r.ending, changes, writes: r.writes.length, before: beforeText.slice(0, 200), after: afterText.slice(0, 200) });
      }
    } else {
      out.ok++;
      const want = c.storeAfter === undefined ? undefined : pairsText(c.storeAfter);
      if (afterText !== want || changes !== r.writes.length) {
        out.okWrong++;
        if (out.first.length < 3) out.first.push({ label: c.label, ending: r.ending, changes, writes: r.writes.length, want: String(want).slice(0, 200), after: afterText.slice(0, 200) });
      }
    }
  }
  return out;
}

/** Through runOne (the store goes as data, as to a worker): a version 2 run that did not end ok gives no writes. */
export async function writesChecksAsync(list, runOne) {
  const out = { runs: 0, notOk: 0, notOkWithWrites: 0, missing: 0, first: [] };
  for (const c of list) {
    if (!isV2(c)) continue;
    const r = await runOne(c.source, c.input, c.budget);
    out.runs++;
    if (!Array.isArray(r.writes)) { out.missing++; if (out.first.length < 3) out.first.push({ label: c.label, writes: typeof r.writes }); continue; }
    if (r.ending !== 0) {
      out.notOk++;
      if (r.writes.length !== 0) { out.notOkWithWrites++; if (out.first.length < 3) out.first.push({ label: c.label, ending: r.ending, writes: r.writes.length }); }
    }
  }
  return out;
}
