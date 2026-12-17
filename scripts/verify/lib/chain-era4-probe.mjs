// Era version 4 (delivery `chain-era-v4`: fuel(), the decimals fcmp, fadd, fsub built in, the long-key price, chain
// version 4), shared by scenarios/chain-box.mjs part 11 (Node) and lib/chain-era4-worker.mjs (a worker of Chromium):
// the same code on the same modules, so the scenario compares what each engine gives. Nothing here reads a clock but
// the price measurement, which is the price test's own rule (pathPrice of chain-paths-probe.mjs on WORST_V4).
//
//   era4Probe({box, chain, Node, MemoryStorage, crypto, canon, era3Decimals, price}) -> what the scenario compares
//
// (a) fuel() read at several points: each program of FUEL_PROGRAMS returns only the numbers fuel() gave; it runs on its
//     least budget that ends ok (found by bisection), one less, a few more and the limit; at every budget the reads move
//     by the budget, exactly.
// (b) the decimals: the Era functions game.era had in Era version 3 (dnorm, dcmp, dadd, dsub, read from git by the
//     scenario: `era3Decimals`), run as a version 3 program, and the built-ins of version 4 on the same pairs of
//     decimals (the edges of a binade, every shift that rounds, zeros, the domain's exponents, generated ones): the
//     same results; and both against the host's IEEE 754 doubles where the double is a normal one.
// (c) chains of version 3 and 4 (three nodes each, a fixed test key): a genesis of version 3 seeding an Era 4 program
//     refused; an Era 4 program installed on chain 3 refused 306 and its call 304; on chain 4 the Era 4, Era 3 and Era 2
//     programs installed and called, the Era 3 and Era 2 calls costing what they cost on chain 3.
export const T52 = 4503599627370496, MX53 = 9007199254740991, KMAX = 1099511627776;
const LONG = 'q'.repeat(2000);

/** Programs that return the numbers fuel() gave, nothing else (each with its budget's other fields). */
export const FUEL_PROGRAMS = [
  { id: 'straight line, then a loop', source: 'fn main(input) { let a = fuel(); let b = fuel(); let s = 0; for i in range(0, 10) { s = s + i; } return [a, b, fuel()]; }' },
  { id: 'every turn of a loop with a branch', source: 'fn main(input) { let l = []; let s = 0; for i in range(0, 25) { push(l, fuel()); s = s + i * i; if s % 3 == 0 { push(l, fuel()); } } return l; }' },
  // (a callee's result comes back as its text, priced by its characters: the callee gives its read as a number of ten
  // digits on every budget, so what the call costs does not depend on the budget)
  { id: 'in a callee, and after a callee that faults under attempt', source: 'fn main(input) { let a = fuel(); let b = call("p", [1, 2]) - 1000000000; let c = attempt("q", 0); return [a, b, fuel()]; }',
    budget: { programs: { p: { source: 'fn main(input) { return fuel() + 1000000000; }', era: 4 }, q: { source: 'fn main(input) { let s = 0; for i in range(0, 30) { s = s + i; } return s / 0; }', era: 4 } } } },
  { id: 'between store writes, reads, a scan and a delete', source: 'fn main(input) { write("k/a", [1, 2, 3]); let a = fuel(); let v = read("k/a"); let b = fuel(); let l = scan("k/", null, 10); let c = fuel(); delete("k/b"); return [a, b, c, fuel()]; }',
    budget: { store: { 'k/b': '{"x":1}' }, reach: { write: ['k/*'] } } },
  { id: '120 calls deep and back', source: 'fn down(n) { if n == 0 { return fuel(); } return down(n - 1); }\nfn main(input) { let a = fuel(); let b = down(120); return [a, b, fuel()]; }' },
  { id: 'around decimals and a lookup of a key of 2,000 characters', source: `fn main(input) { let a = fuel(); let d = fadd([${T52}, 52], [${T52 + 1}, 60]); let b = fuel(); let h = has(input, "${LONG}"); let c = fuel(); let e = fsub(d, [${T52}, 63]); return [a, b, c, fuel()]; }`, input: JSON.stringify({ [LONG]: 1 }) },
];
const LIMIT = 10000000;
const ADD = [1, 13, 1000];

/** (a): each program on its least budget that ends ok, one less, a few more and the limit. */
export function fuelReads({ box }) {
  const out = [];
  for (const p of FUEL_PROGRAMS) {
    const program = box.compile(p.source, 4);
    if (!program.ok) { out.push({ id: p.id, compiled: false, text: program.text }); continue; }
    const at = (fuel) => box.run(program.program, p.input || 'null', { version: 4, ...(p.budget || {}), fuel });
    const pick = (r, fuel) => ({ budget: fuel, ending: r.ending, reason: r.reason, fuel: r.fuel, result: r.result, digest: r.digest });
    let lo = 0, hi = LIMIT;   // at(hi) ends ok, at(lo) not
    if (at(hi).ending !== 0) { out.push({ id: p.id, compiled: true, limitNotOk: pick(at(hi), hi) }); continue; }
    while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (at(mid).ending === 0) hi = mid; else lo = mid; }
    const runs = [hi - 1, hi, ...ADD.map((a) => hi + a), LIMIT].map((f) => pick(at(f), f));
    out.push({ id: p.id, compiled: true, least: hi, runs });
  }
  return out;
}

/** The pairs of decimals [m, k] both forms are given: integers only, the same in every engine. */
export function decimalPairs() {
  let s = 12345;
  const r26 = () => { s = (s * 1103515245 + 12345) % 2147483648; return s % 67108864; };
  const mant = () => T52 + r26() * 67108864 + r26();
  const M = [0, T52, T52 + 1, T52 + 2, T52 + 3, 3 * 2 ** 51, 3 * 2 ** 51 + 1, MX53 - 1, MX53, T52 + 12345, mant(), mant(), mant()];
  const S = [0, 1, 2, 3, 51, 52, 53, 54, 55, 56, 60];
  const pairs = [];
  for (const k0 of [52, -30]) for (const ma of M) for (const mb of M) for (const sh of S) {
    const a = [ma, ma === 0 ? 0 : k0], b = [mb, mb === 0 ? 0 : k0 + sh];
    pairs.push([a, b], [b, a]);
  }
  for (let i = 0; i < 2000; i++) {
    const k = (r26() % 160) - 60, sh = r26() % 64;
    pairs.push([[mant(), k], [mant(), k + sh]], [[mant(), k + sh], [mant(), k]]);
  }
  // the domain's exponents
  for (const k of [KMAX, -KMAX]) pairs.push([[T52, k], [T52, k]], [[MX53, k], [T52 + 1, k]], [[0, 0], [T52, k]], [[T52, k], [0, k]]);
  pairs.push([[T52, KMAX], [T52, -KMAX]], [[T52, -KMAX], [T52, KMAX]]);
  return pairs;
}
const BATCH = 1000;

/** (b): the Era functions of version 3 and the built-ins of version 4 on decimalPairs(), and the host's doubles. */
export function decimals({ box, era3Decimals }) {
  const v3src = era3Decimals + '\nfn main(input) { let P = [1]; for i in range(1, 53) { push(P, P[i - 1] * 2); } let w = {P: P}; let out = []; for q in input { push(out, [dadd(w, q[0], q[1]), dsub(w, q[0], q[1]), dcmp(q[0], q[1])]); } return out; }';
  const v4src = 'fn main(input) { let out = []; for q in input { push(out, [fadd(q[0], q[1]), fsub(q[0], q[1]), fcmp(q[0], q[1])]); } return out; }';
  const c3 = box.compile(v3src, 3), c4 = box.compile(v4src, 4);
  const out = { compiled: [c3.ok, c4.ok], text: [c3.text || '', c4.text || ''], pairs: 0, differ: [], notOk: [], fuel3: 0, fuel4: 0, host: 0, hostDiffer: [], digests: [] };
  if (!c3.ok || !c4.ok) return out;
  const pairs = decimalPairs();
  out.pairs = pairs.length;
  const fromD = (d) => (d[0] === 0 ? 0 : d[0] * 2 ** -d[1]);
  const normal = (d) => d[0] === 0 || (52 - d[1] > -1000 && 52 - d[1] < 1000);
  for (let at = 0; at < pairs.length; at += BATCH) {
    const part = pairs.slice(at, at + BATCH), input = JSON.stringify(part);
    const r3 = box.run(c3.program, input, { version: 3 }), r4 = box.run(c4.program, input, { version: 4 });
    out.digests.push([r3.digest, r4.digest]);
    if (r3.ending !== 0 || r4.ending !== 0) { out.notOk.push([at, r3.ending, r3.text, r4.ending, r4.text]); continue; }
    out.fuel3 += r3.fuel; out.fuel4 += r4.fuel;
    const a3 = JSON.parse(r3.result), a4 = JSON.parse(r4.result);
    part.forEach(([x, y], i) => {
      if (JSON.stringify(a3[i]) !== JSON.stringify(a4[i])) { if (out.differ.length < 5) out.differ.push({ x, y, era3: a3[i], era4: a4[i] }); else out.differ.push(null); }
      if (!normal(x) || !normal(y)) return;
      out.host++;
      const hx = fromD(x), hy = fromD(y), [s, d, c] = a4[i];
      if (fromD(s) !== hx + hy || fromD(d) !== Math.max(0, hx - hy) || c !== (hx < hy ? -1 : hx > hy ? 1 : 0)) { if (out.hostDiffer.length < 5) out.hostDiffer.push({ x, y, got: a4[i] }); }
    });
  }
  out.differCount = out.differ.length;
  out.differ = out.differ.filter(Boolean);
  return out;
}

/** (c): chains of version 3 and 4. */
export async function chainProbe({ chain, Node, MemoryStorage, crypto, canon }) {
  const key = await crypto.ed25519.signer(crypto.hash('erafaber verify chain-box era 4 author'));
  const charter = 'The charter of the chain-box era 4 chain.\n';
  const mine = { read: ['{owner}/*'], write: ['{owner}/*'] }, none = { read: [], write: [] };
  const out = {};
  try { chain.makeGenesis('e', key.pub, [{ era: 4, name: 'e', reach: none, source: 'fn main(input) { return fuel(); }' }], { chain: 3, day: 5, charter }); out.seedV3 = 'accepted'; } catch (e) { out.seedV3 = String(e.message); }
  try { chain.makeGenesis('e', key.pub, [{ era: 4, name: 'e', reach: none, source: 'fn main(input) { return fuel(); }' }], { chain: 4, day: 5, charter }); out.seedV4 = 'accepted'; } catch (e) { out.seedV4 = String(e.message); }
  // (a list is never compared with ==, even with null: the count of sums says whether one is kept)
  const four = `fn main(input) { let a = fuel(); let me = signer(); let k = join([me, "/sum"], ""); let kn = join([me, "/n"], ""); let n = read(kn); if n == null { n = 0; } let s = [0, 0]; if n > 0 { s = read(k); } let t = fadd(s, input); write(k, t); write(kn, n + 1); return [t, fcmp(t, s), a - fuel()]; }`;
  const three = 'fn main(input) { let r = {}; r[input] = 1; return [has(r, input), get(r, input, 0)]; }';
  const two = 'fn main(input) { let r = {}; r[input] = 2; return has(r, input); }';
  for (const version of [3, 4]) {
    const genesis = chain.makeGenesis('chain-box-era4-' + version, key.pub, [], { chain: version, day: 5, charter });
    const nodes = [await Node.create({ genesis, signer: key, crypto: crypto.ed25519, storage: new MemoryStorage() }), await Node.create({ genesis, crypto: crypto.ed25519 }), await Node.create({ genesis, crypto: crypto.ed25519 })];
    const gh = chain.genesisHash(genesis);
    let disagree = 0, refusedAtQueue = 0;
    const submit = async (fields) => { const o = await chain.signOrder(key, gh, await nodes[0].nextSeq(key.pub), fields); const s = await nodes[0].submit(o); if (!s.ok) refusedAtQueue++; };
    const block = async () => {
      const b = await nodes[0].author();
      for (const n of nodes.slice(1)) if (!(await n.receive(b.text)).ok) disagree++;
      if (!nodes.every((n) => n.head.hash === nodes[0].head.hash && n.head.state === nodes[0].head.state)) disagree++;
      return JSON.parse(b.text);
    };
    await submit({ kind: 'install', name: 'four', size: 'mine', era: 4, source: four, reach: mine });
    await submit({ kind: 'install', name: 'three', size: 'mine', era: 3, source: three, reach: none });
    await submit({ kind: 'install', name: 'two', size: 'mine', era: 2, source: two, reach: none });
    const b1 = await block();
    for (const d of [[T52, 52], [T52 + 1, 53], [3 * 2 ** 51, 60]]) await submit({ kind: 'call', program: key.pub + '.four', input: canon.canon(d) });
    await submit({ kind: 'call', program: key.pub + '.three', input: canon.canon(LONG) });
    await submit({ kind: 'call', program: key.pub + '.two', input: canon.canon(LONG) });
    const b2 = await block();
    out['v' + version] = {
      era: genesis.era, eras: chain.chainParams(genesis).eras, refusedAtQueue, disagree,
      installs: b1.receipts.map((x) => [x.ending, x.reason]), calls: b2.receipts.map((x) => [x.ending, x.reason, x.fuel]),
      head: { height: nodes[0].head.height, hash: nodes[0].head.hash, state: nodes[0].head.state },
    };
  }
  return out;
}

/** Everything, in the order the worker runs it (the price last, alone). */
export async function era4Probe(m) {
  const t0 = performance.now();
  const reads = fuelReads(m);
  const dec = decimals(m);
  const chains = await chainProbe(m);
  const ms = Math.round(performance.now() - t0);
  const price = m.price ? m.price.pathPrice({ ...m.price, WORST_V3: m.price.WORST_V4 }) : null;
  return { reads, decimals: dec, chains, price, ms, totalMs: Math.round(performance.now() - t0) };
}
