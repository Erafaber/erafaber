// Era version 4 (delivery chain-era-v4; blockchain/CONTRACT.md, "Versions of the box"; LANGUAGE.md): fuel() is the
// budget less what the run has spent, at every point and on every budget; the decimals fcmp, fadd and fsub give what
// the host's IEEE 754 doubles give, on 100,000 pairs across binades and on the edges of a binade, in integers only;
// chains: version 3 refuses a program of Era version 4, version 4 runs one on three nodes that agree. The vectors
// (era4.json, sweeps on every budget included) run in Node here and in Chromium by engines.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, run, ENDING } from '../src/box.js';
import { Node, MemoryStorage } from '../src/node.js';
import { makeGenesis, genesisHash, signOrder, chainParams, CHAIN } from '../src/chain.js';
import { CHAIN_REASON } from '../src/registry.js';
import { ed25519, hash } from '../src/crypto.js';
import { canon } from '../src/canon.js';

const P52 = 2 ** 52, P53 = 2 ** 53;
/** A positive double as the decimal [m, k] it is exactly (m in [2^52, 2^53)); 0 as [0, 0]. */
function toD(x) {
  if (x === 0) return [0, 0];
  let m = x, k = 0;
  while (m < P52) { m *= 2; k++; }
  while (m >= P53) { m /= 2; k--; }
  return [m, k];
}
const fromD = (d) => (d[0] === 0 ? 0 : d[0] * 2 ** -d[1]);

test('fuel() is the budget less what the run spent: on every budget the same reads, shifted by the budget', () => {
  const p = compile('fn main(input) { let l = []; let s = 0; for i in range(0, 30) { push(l, fuel()); s = s + i * i; if s % 3 == 0 { push(l, fuel()); } } return l; }', 4).program;
  const full = run(p, 'null', { version: 4, fuel: 100000 });
  assert.equal(full.ending, ENDING.ok);
  const base = JSON.parse(full.result), need = full.fuel;
  // each read is lower than the one before by the instructions between them: a fixed program, fixed differences
  for (let i = 1; i < base.length; i++) assert.ok(base[i] < base[i - 1]);
  let lastOut = -1, firstOk = Infinity, ok = 0;
  for (let budget = 0; budget <= need + 400; budget++) {
    const r = run(p, 'null', { version: 4, fuel: budget });
    if (r.ending === ENDING.outOfFuel) { lastOut = budget; continue; }
    ok++;
    firstOk = Math.min(firstOk, budget);
    assert.equal(r.ending, ENDING.ok, 'budget ' + budget);
    // the same work on every budget that holds it; only the result's characters (the numbers read) differ
    assert.equal(r.fuel - r.result.length, need - full.result.length, 'budget ' + budget + ': the same work');
    const got = JSON.parse(r.result);
    assert.deepEqual(got.map((v, i) => v - base[i]), base.map(() => budget - 100000), 'budget ' + budget + ': every read moves with the budget');
  }
  assert.ok(lastOut >= 0 && lastOut < firstOk && ok === need + 400 - lastOut, 'out of fuel below a budget, ok from it on');
  // the first read of main: the budget less the call's price, the input's copy and its own unit
  const first = run(compile('fn main(input) { return fuel(); }', 4).program, 'null', { version: 4, fuel: 1000 });
  const nothing = run(compile('fn main(input) { return 0; }', 4).program, 'null', { version: 4, fuel: 1000 });
  // `return 0` spends LOADK, RET and the result "0" written (3 a value and 1 a character): what is left is the call's
  // price and the input's copy, spent before fuel() is read; then fuel() pays its own unit
  assert.equal(Number(first.result), 1000 - (nothing.fuel - 2 - 4) - 1);
});

test('the decimals give what IEEE 754 doubles give: 100,000 pairs and the edges of a binade, a new list each', () => {
  const p = compile('fn main(input) { let out = []; for q in input { push(out, [fadd(q[0], q[1]), fsub(q[0], q[1]), fcmp(q[0], q[1])]); } return out; }', 4).program;
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = () => {
    const r = rnd();
    if (r < 0.05) return 0;
    if (r < 0.2) return Math.floor(rnd() * 1000) + 1;
    if (r < 0.6) return (1 + rnd()) * 2 ** (Math.floor(rnd() * 120) - 60);
    return (1 + rnd()) * 2 ** (Math.floor(rnd() * 8) - 4);
  };
  const pairs = [];
  while (pairs.length < 100000) {
    const x = pick();
    let y = pick();
    const r = rnd();
    if (r < 0.15 && x > 0) y = x * (1 - 2 ** -Math.floor(rnd() * 54)); // nearly equal: the borrows and the ties
    else if (r < 0.25 && x > 0) y = x * 2 ** -Math.floor(rnd() * 56); // shifts of 0 to 55 bits
    else if (r < 0.3) y = x;
    pairs.push([x, y]);
  }
  for (let e = -40; e <= 40; e += 7) for (const m1 of [1, 1 + 2 ** -52, 2 - 2 ** -52, 1.5, 1.75]) for (const m2 of [1, 1 + 2 ** -52, 2 - 2 ** -52, 1.25]) for (const sh of [0, 1, 2, 51, 52, 53, 54, 55]) pairs.push([2 ** e * m1, 2 ** e * m2 * 2 ** -sh], [2 ** e * m2 * 2 ** -sh, 2 ** e * m1]);
  let checked = 0;
  for (let at = 0; at < pairs.length; at += 4000) {
    const part = pairs.slice(at, at + 4000);
    const r = run(p, JSON.stringify(part.map(([x, y]) => [toD(x), toD(y)])), { version: 4 });
    assert.equal(r.ending, ENDING.ok, r.text);
    JSON.parse(r.result).forEach(([s, d, c], i) => {
      const [x, y] = part[i];
      assert.equal(fromD(s), x + y, `fadd ${x} ${y}`);
      assert.equal(fromD(d), Math.max(0, x - y), `fsub ${x} ${y}`);
      assert.equal(c, x < y ? -1 : x > y ? 1 : 0, `fcmp ${x} ${y}`);
      for (const v of [s, d]) assert.ok(v[0] === 0 ? v[1] === 0 || v === s : v[0] >= P52 && v[0] < P53, 'a decimal made is normalized');
      checked++;
    });
  }
  assert.ok(checked > 100000);
  // a new list: changing what fadd gave changes neither argument, even when one of them is zero
  const r = run('fn main(input) { let a = [0, 0]; let b = input; let c = fadd(a, b); c[0] = 1; let d = fsub(b, a); d[1] = 0; return [a, b]; }', JSON.stringify([P52, 52]), { version: 4 });
  assert.equal(r.result, '[[0,0],[4503599627370496,52]]');
});

test('chains: version 3 refuses a program of Era version 4; on version 4 three nodes agree on its runs', async () => {
  const key = await ed25519.signer(hash('era 4 test author'));
  const charter = 'The charter of the era 4 test chain.\n';
  // (a list is never compared with ==, even with null: the count of sums says whether one is kept)
  const src = 'fn main(input) { let me = signer(); let kn = join([me, "/n"], ""); let n = read(kn); if n == null { n = 0; } let s = [0, 0]; if n > 0 { s = read(join([me, "/sum"], "")); } let t = fadd(s, input); write(join([me, "/sum"], ""), t); write(kn, n + 1); return [t, fcmp(t, s), fuel() > 0]; }';
  const reach = { read: ['{owner}/*'], write: ['{owner}/*'] };
  assert.throws(() => makeGenesis('e', key.pub, [{ era: 4, name: 'e', reach: { read: [], write: [] }, source: 'fn main(input) { return fuel(); }' }], { chain: 3, day: 5, charter }), /language version the chain runs/);
  assert.deepEqual(chainParams(makeGenesis('e', key.pub, [], { chain: 3, day: 5, charter })).eras, [2, 3]);
  assert.deepEqual(chainParams(makeGenesis('e', key.pub, [], { chain: 4, day: 5, charter })).eras, [2, 3, 4]);
  for (const [chain, ending, reason] of [[3, ENDING.refused, CHAIN_REASON.eraUnknown], [4, ENDING.ok, 0]]) {
    const genesis = makeGenesis('era4-' + chain, key.pub, [], { chain, day: 5, charter });
    assert.equal(genesis.era, chain === 4 ? CHAIN.era4 : CHAIN.era3);
    const nodes = [await Node.create({ genesis, signer: key, crypto: ed25519, storage: new MemoryStorage() }), await Node.create({ genesis, crypto: ed25519 }), await Node.create({ genesis, crypto: ed25519 })];
    const gh = genesisHash(genesis);
    const submit = async (fields) => { const o = await signOrder(key, gh, await nodes[0].nextSeq(key.pub), fields); const s = await nodes[0].submit(o); assert.ok(s.ok, s.why); };
    const block = async () => {
      const b = await nodes[0].author();
      for (const n of nodes.slice(1)) assert.ok((await n.receive(b.text)).ok);
      assert.ok(nodes.every((n) => n.head.hash === nodes[0].head.hash && n.head.state === nodes[0].head.state), 'the three nodes agree');
      return JSON.parse(b.text);
    };
    await submit({ kind: 'install', name: 'sum', size: 'mine', era: 4, source: src, reach });
    const b1 = await block();
    assert.deepEqual([b1.receipts[0].ending, b1.receipts[0].reason], [ending, reason], 'chain ' + chain + ': the install');
    if (chain !== 4) continue;
    for (const d of [[P52, 52], [P52 + 1, 53], [3 * 2 ** 51, 60]]) await submit({ kind: 'call', program: key.pub + '.sum', input: canon(d) });
    const b2 = await block();
    assert.deepEqual(b2.receipts.map((x) => x.ending), [0, 0, 0], 'three sums on the chain');
  }
});
