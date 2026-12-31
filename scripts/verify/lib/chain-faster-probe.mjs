// What scenarios/chain-terrain.mjs asks of the box's kept readings and of its SHA-256 (delivery "chain-faster", blockchain/CONTRACT.md row 12d: blockchain/src/values.js reading(), sha256.js), the same code in Node (chain-faster-node.mjs) and in workers
// of Chromium on the files of a built site (chain-faster-worker.mjs). M: the modules; parts:
//   replay(M, world)    the blocks written after the copy, on a node opened from it, three times in one process: `fresh`, nothing read before; `warm`, on what the first kept; `thrown`, everything kept thrown out before every THROW_EVERY-th block
//                       -> {kept: entries before each time, thrown: times it was thrown out, heads: {fresh, warm, thrown}: '<hash> <state digest>' after each block}
//   values(M)           PROGRAMS run on values read for the first time, read before, and thrown out since, whole and on every budget of fuel -> {runs: {name: {fresh, warm, thrown}}, after, budgets, thrown}
//   sums(M)             SHA-256 of SUMS, whole and split between head and text -> {whole, splits: [wrong], refused}
//   begins(M, pin, data)   the genesis of the pinned World -> {genesis, other: of another seed, taken for the pinned one?}
const THROW_EVERY = 4, SWEEP_THROWN = 25;

/** Every length around the padding's edges, and one long enough for every buffer. */
export const SUMS = [0, 1, 54, 55, 56, 57, 63, 64, 65, 111, 112, 119, 120, 121, 127, 128, 129, 1000003];
/** `n` characters from 0 to 255, the same in every engine. */
export function bytes(n) { const out = []; let s = 7 + n, part = ''; for (let i = 0; i < n; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; part += String.fromCharCode((s >>> 8) & 255); if (part.length === 4096) { out.push(part); part = ''; } } return out.join('') + part; }

export const DEEP = { list: [1, { in: [{ a: 1, b: [2, 3] }, []], z: null }, 'text of some length'], n: 7, who: 'x' };
export const STORE = { rec: '{"k":[1,2,3],"name":"a longer name than that"}', same: JSON.stringify(DEEP), thing: JSON.stringify(DEEP) };
const CHANGES = 'v.n = 8; v.aa = [1]; v.zz = {}; v.list[0] = "other"; push(v.list, v.n); let r = v.list[1]; r["in"][0].b[1] = 99; push(r["in"][0].b, "more"); r["in"][0].c = true; r["new"] = 1; push(r["in"][1], 5); r.z = 0;';
/** What CHANGES make of DEEP. */
export const CHANGED = { aa: [1], list: ['other', { in: [{ a: 1, b: [2, 99, 'more'], c: true }, [5]], new: 1, z: 0 }, 'text of some length', 8], n: 8, who: 'x', zz: {} };
/** changed: reads, changes all of it, reads it again, and another key of the same text. written: what it changed is written, changed on, and read back. passed: given to another program, which changes it and what it reads itself. */
export const PROGRAMS = {
  changed: `fn main(input) { let v = read("thing"); ${CHANGES} return [v, read("thing"), read("same")]; }`,
  passed: 'fn main(input) { let v = read("thing"); let w = call("p", v); w.list[2] = "mine"; return [v, w, read("thing")]; }',
  written: `fn main(input) { let v = read("thing"); ${CHANGES} write("out", v); v.n = 9; push(v.aa, 2); let o = read("out"); o.n = 10; return [v.n, len(v.aa), o.n, read("out"), read("thing")]; }`,
};
const CALLED = 'fn main(input) { let x = read("thing"); x.list[0] = "theirs"; x.n = input.n + 1; input.list[0] = "theirs"; push(input.list[1]["in"], 4); return input; }';
const ALL = { read: ['*'], write: ['*'] };

/** What the box does to throw out all it kept: a program reads other large values, half as much again as may be kept. gone(): whether a text read before is not there any more. */
function thrower({ box, limits, values }) {
  const size = 65000, n = Math.ceil(1.5 * limits.READINGS.chars / size) + 1, store = {}; for (let i = 0; i < n; i++) store['k/' + (1000 + i)] = '"' + 'w'.repeat(size) + (1000 + i) + '"';
  const p = box.compile('fn main(input) { let n = 0; for k in scan("k/", null, 40) { n = n + len(read(k)); } return n; }', 2), s = new box.MemoryStore(store), MARK = '[1,"a mark"]';
  return () => { const was = values.reading(MARK), r = box.run(p.program, 'null', { reach: ALL, store: s, version: 2 }); if (r.result !== String(n * (size + 4))) throw new Error('the large values: ' + r.text); return values.reading(MARK) !== was; };
}

export async function replay(M, w) {
  const { Node, values } = M, throwOut = thrower(M), out = { heads: {}, kept: {}, thrown: 0 };
  for (const way of ['fresh', 'warm', 'thrown']) {
    out.kept[way] = values.readingsKept().entries; const heads = out.heads[way] = [], node = await Node.create({ genesis: w.genesis }), c = await node.copyOf({ block: w.copy.block, marks: [], state: w.copy.state }); if (!c.ok) throw new Error(way + ': the copy: ' + JSON.stringify(c).slice(0, 200));
    await node.takeCopy(c); await node.settle({ hash: c.hash, height: c.height });
    for (const [i, t] of w.texts.entries()) { if (way === 'thrown' && i % THROW_EVERY === 0 && throwOut()) out.thrown++; const r = await node.receive(t); if (!r.ok) throw new Error(`${way}: block ${i + 1} after the copy: ${JSON.stringify(r).slice(0, 200)}`); heads.push(node.head.hash + ' ' + node.head.state); }
  }
  return out;
}
export const throwsOf = (blocks) => Math.ceil(blocks / THROW_EVERY);

export function values(M) {
  const { box, values: V } = M, throwOut = thrower(M), out = { after: {}, budgets: {}, runs: {}, thrown: true };
  const go = (p, more = {}) => box.run(p, 'null', { programs: { p: { reach: ALL, source: CALLED } }, reach: ALL, store: new box.MemoryStore(STORE), version: 2, ...more }), reader = box.compile('fn main(input) { return [read("rec"), read("same"), read("thing")]; }', 2).program;
  for (const [name, source] of Object.entries(PROGRAMS)) {
    const c = box.compile(source, 2); if (!c.ok) throw new Error(name + ': ' + c.text); const p = c.program;
    V.forgetReadings(); const fresh = go(p), warm = go(p); out.thrown = throwOut() && out.thrown; const thrown = go(p); out.runs[name] = { fresh, thrown, warm }; out.after[name] = go(reader).result;
    // on every budget: the same ending, reason, fuel, memory, result, writes and digest, first time, second time, and (some of them) after all was thrown out
    const lines = [], other = []; for (let fuel = 0; fuel <= fresh.fuel; fuel++) {
      V.forgetReadings(); const a = JSON.stringify(go(p, { fuel })), b = JSON.stringify(go(p, { fuel })); let same = a === b; if (fuel % SWEEP_THROWN === 0) { throwOut(); same = JSON.stringify(go(p, { fuel })) === a && same; } if (!same) other.push(fuel); lines.push(a);
    }
    out.budgets[name] = { digest: M.sha.sha256(lines.join('\n')), kinds: [...new Set(lines.map((l) => JSON.parse(l).ending))].length, of: lines.length, other };
  }
  return out;
}

export function sums({ sha: { hashPair, hashTexts, hexOf, sha256 } }) {
  const whole = {}, splits = []; for (const n of SUMS) { const t = bytes(n); whole[n] = sha256(t); for (const p of n > 200 ? [1, 55, 64, 119, n - 1] : Array.from({ length: n + 1 }, (_, i) => i)) if (sha256(t.slice(p), t.slice(0, p)) !== whole[n]) splits.push(`${p} of ${n}`); }
  let refused = 0; for (const n of [1, 64, 65]) for (const i of [0, n - 1]) { try { sha256('x'.repeat(i) + '\u0100' + 'x'.repeat(n - 1 - i)); } catch { refused++; } }
  // those of the digest tree: two digests side by side, and twenty one after another
  const words = new Int32Array(24), leaves = Array.from({ length: 20 }, (_, i) => whole[SUMS[i % SUMS.length]]); hashTexts(leaves.slice(0, 1), words, 0); hashTexts(leaves, words, 1); const pair = hexOf(words, 0) + hexOf(words, 1); hashPair(words, 0, words, 2);
  return { refused, splits, tree: { list: hexOf(words, 1), one: hexOf(words, 0), pair, pairSum: hexOf(words, 2) }, treeOf: leaves, whole };
}

export function begins({ chain, pin: { begins: make, pinned } }, pin, data) {
  const b = pinned(pin, data), seed = pin.seed.replace(/^./, (c) => (c === '0' ? '1' : '0')); return { genesis: b === null ? null : chain.genesisHash(b.genesis), made: chain.genesisHash(make({ data, founder: pin.founder, seed: pin.seed, t0: pin.t0 }).genesis), otherIsNot: pinned({ ...pin, seed }, data) === null };
}

/** One worker's or thread's work. ask: {world} | {pin, data}. */
export async function fasterProbe(M, ask) { const from = performance.now(), r = ask.world ? await replay(M, ask.world) : { begins: begins(M, ask.pin, ask.data), sums: sums(M), values: values(M) }; return { ...r, ms: Math.round(performance.now() - from) }; }
