// What the chain-box scenario runs on the box (blockchain/src/), the same module in Node and in a
// browser page. It imports nothing: the box's run() and sha256() and the vectors' helpers are
// passed in. Everything a tampered run needs is captured here at load, so replacing host
// functions (tamper()) changes only what the box itself would see.
//
//   calls(sets, files, sourceOf, inputOf) -> [{label, source, input, budget}]: one per run of the vectors
//   fingerprints(calls, run, sha256)      -> one line per call: label, ending, reason, fuel, result bytes, digest
//   fingerprintsAsync(calls, runOne, sha256)   the same through runOne (a worker), in order
//   compare(got, want)                     -> {count, differing, first: [{at, got, want}]}
//   tamper(set)                            -> restore(): replaces host functions (STATED or LIKE)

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
      else out.push({ label: file + '#' + k + ' ' + v.id, source, input: inputOf(v), budget: v.budget });
    }
  }
  return out;
}

function line(label, r, sha256) {
  const res = r.result.length <= RESULT_INLINE ? '"' + r.result + '"' : r.result.length + ':' + sha256(r.result);
  return label + ' | ending ' + r.ending + ' reason ' + r.reason + ' fuel ' + r.fuel + ' result ' + res + ' digest ' + r.digest;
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
