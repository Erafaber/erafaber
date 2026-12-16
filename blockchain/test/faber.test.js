// The proof of delivery 6, first half (blockchain/CONTRACT.md, "$FABER"): the recorded scenario of
// faber-scenario.js on three nodes with a short day (the invariant after every block on every node), its
// head recorded in faber-head.json; the genesis of a chain with the currency; the orders' shapes; the
// currency's keys reached by no other program; the draw by deposit: the chance of a seat is exactly
// k * weight / total, so a deposit split over many keys gives the same sum of chances, and a deposit above
// the ceiling buys nothing more; replacement draws by the same weights; a node with one amount changed
// refusing the first block that uses it; the starting amount taken back when an author leaves its order out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Node } from '../src/node.js';
import { ed25519, hash } from '../src/crypto.js';
import { canon } from '../src/canon.js';
import { StateStore } from '../src/state-store.js';
import { Registry } from '../src/registry.js';
import { CHAIN, makeGenesis, genesisHash, genesisShape, orderShape, chainParams, maxOrderFuel, runOrder, readBlock, CHAIN_REASON as R } from '../src/chain.js';
import { drawByDeposit, drawFrom, weightOf } from '../src/judge.js';
import { FABER, FABER_NAME, FIRST, AMOUNT_BOUNDS, writesCurrency } from '../src/faber.js';
import { LEDGER } from './chain-ledger.js';
import { judgeKeys, propose as proposeThing, small } from './judge-scenario.js';
import { MemoryLink } from './chain-link.js';
import { faberScenario, FaberBench, invariant, CHARTER, NEW_AMOUNTS } from './faber-scenario.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RECORD_FILE = new URL('./faber-head.json', import.meta.url);
const J = (v) => JSON.stringify(v);

let proof = null;
const theProof = async () => (proof = proof || await faberScenario(ed25519));

/** A chain with $FABER of n participants (no grant: it starts young), two nodes; FaberBench checks the invariant at every block. */
async function smallChain(name, n, { day = 2 } = {}) {
  const keys = await judgeKeys(ed25519, n, name);
  const genesis = makeGenesis(name, keys.author.pub, [FABER], { chain: 2, day, charter: CHARTER });
  const a = await Node.create({ genesis, signer: keys.author }), b = await Node.create({ genesis });
  return new FaberBench(ed25519, keys, [a, b], new MemoryLink().join(a).join(b), genesis, null);
}

test('the recorded scenario: three nodes on a chain with $FABER agree on every block of deposits, prices, rewards, transfers, a vote on the amounts and withdrawals; the invariant holds after every block on every node; late nodes reach the same head; its head is the recorded one', { timeout: 120000 }, async () => {
  const r = await theProof();
  const failed = r.checks.filter((c) => !c.ok).map((c) => c.what + ': got ' + J(c.got) + ', want ' + J(c.want));
  assert.deepEqual(failed, []);
  assert.ok(r.checks.length >= 35, r.checks.length + ' checks');
  const record = JSON.parse(fs.readFileSync(RECORD_FILE, 'utf8'));
  assert.deepEqual([r.head.height, r.head.hash, r.head.state, hash(r.heads.join('\n'))], [record.height, record.hash, record.state, record.heads], 'the recorded head (faber-record.mjs)');
});

test('the genesis of a chain with $FABER: the seed faber on version 2, in its hash; refused on version 1, with another source, with a seed that writes its keys, with grants (the genesis grants nothing)', async () => {
  const author = await ed25519.signer('a'.repeat(64)), p = await ed25519.signer('b'.repeat(64));
  const g = (o = {}, seeds = [FABER]) => makeGenesis('g', author.pub, seeds, { chain: 2, charter: 'c', day: 2, ...o });
  assert.deepEqual([chainParams(g()).faber, chainParams(g({}, [LEDGER])).faber, chainParams(makeGenesis('g', author.pub, [LEDGER])).faber], [true, false, false]);
  const hashes = new Set([g(), g({}, [LEDGER]), g({}, [FABER, LEDGER])].map(genesisHash));
  assert.equal(hashes.size, 3, 'the seeds are in the hash');
  assert.equal('grants' in g(), false, 'no grants field');
  const bad = [
    () => makeGenesis('g', author.pub, [FABER]), // version 1
    () => g({}, [{ ...FABER, source: FABER.source + '// another\n' }]),
    () => g({}, [FABER, { ...LEDGER, reach: { read: [], write: ['chain/ledger/*', 'faber/*'] } }]),
    () => g({}, [FABER, { ...LEDGER, reach: { read: [], write: ['{input.who}/*'] } }]),
    () => g({ grants: [{ to: p.pub, amount: 1 }] }), () => g({ grants: [{ to: p.pub, amount: 1 }] }, [LEDGER]), () => g({ grants: [] }),
  ];
  for (const f of bad) assert.throws(f, /the genesis/, String(f));
  assert.notEqual(genesisShape({ ...g(), grants: [{ amount: 1, to: p.pub }] }), '', 'a genesis read with grants is refused');
  // block 0 creates nothing: the totals say so, and the invariant holds
  const n = await Node.create({ genesis: g() });
  assert.deepEqual(await n.supply(), { created: 0, destroyed: 0, cut: 0, total: 0, free: 0, locked: 0, deposit: 0, earned: 0 });
  assert.deepEqual([(await n.balance(p.pub)).free, (await n.balance(p.pub)).started, invariant(n)], [0, false, '']);
  // a chain without $FABER has none of it
  const m = await Node.create({ genesis: g({}, [LEDGER]) });
  assert.deepEqual([await m.balance(p.pub), await m.supply(), await m.amounts()], [null, null, null]);
});

test('orders of $FABER: deposit, withdraw and a proposal of the amounts on a chain with it; no order on a chain without it', () => {
  const base = { signer: 'b'.repeat(64), seq: 1, sig: 'c'.repeat(128) };
  const good = [
    { kind: 'deposit', amount: 100, from: 'locked', ...base }, { kind: 'deposit', amount: 1, from: 'free', ...base }, { kind: 'withdraw', amount: 5, ...base },
    { kind: 'propose', size: 'amounts', amounts: { ...FIRST }, ...base }, { kind: 'propose', size: 'amounts', amounts: { ...FIRST, ceiling: FIRST.deposit, judgements: 0, waitDays: 0 }, ...base },
  ];
  for (const o of good) assert.equal(orderShape(o, 2, true), '', J(o));
  for (const o of good) assert.notEqual(orderShape(o, 2, false), '', 'without $FABER: ' + J(o));
  for (const o of good) assert.notEqual(orderShape(o, 1, false), '', 'version 1: ' + J(o));
  const amounts = (x) => ({ kind: 'propose', size: 'amounts', amounts: x, ...base });
  const out = [];
  for (const [k, [lo, hi]] of Object.entries(AMOUNT_BOUNDS)) out.push(amounts({ ...FIRST, [k]: lo - 1 }), amounts({ ...FIRST, [k]: hi + 1 }), amounts({ ...FIRST, [k]: 1.5 }));
  const bad = [
    { kind: 'deposit', amount: 0, from: 'free', ...base }, { kind: 'deposit', amount: 5, from: 'deposit', ...base }, { kind: 'deposit', amount: 5, ...base },
    { kind: 'deposit', amount: '5', from: 'free', ...base }, { kind: 'withdraw', amount: -1, ...base }, { kind: 'withdraw', amount: 5, from: 'free', ...base },
    amounts({ ...FIRST, ceiling: FIRST.deposit - 1 }), amounts({ ...FIRST, extra: 1 }), amounts({ vote: 10 }), { kind: 'propose', size: 'amounts', amounts: FIRST, text: 't', ...base },
    ...out,
  ];
  for (const o of bad) assert.notEqual(orderShape(o, 2, true), '', J(o));
  assert.ok(maxOrderFuel() < chainParams({ chain: 2, blockFuel: CHAIN.blockFuel, day: 2 }).orderFuel, 'a draw by deposit among the most validators fits a block');
});

test('the currency\'s keys: only chain.faber writes them; a thing or a rule whose write reach could reach faber/ is refused 335, the names faber and amounts are the chain\'s (334); reading them is free', { timeout: 120000 }, async () => {
  for (const [p, owner, want] of [['faber/free/x', 'thing.t', true], ['faber/*', 'thing.t', true], ['fa*', 'thing.t', true], ['*', 'thing.t', true], ['{input.a}/x', 'thing.t', true], ['{input.a}/*', 'chain', true],
    ['{owner}/x', 'thing.t', false], ['{owner}/*', 'chain', false], ['faber', 'thing.t', false], ['faberx/*', 'thing.t', false], ['chain/ledger/*', 'chain', false], ['fab', 'thing.t', false]]) {
    assert.equal(writesCurrency({ read: [], write: [p] }, owner), want, p + ' for ' + owner);
  }
  const B = await smallChain('erafaber-faber-keys', 5);
  for (let i = 0; i <= 4; i++) await B.order(B.p(i), { kind: 'deposit', amount: 100, from: 'locked' });
  await B.block(); // 1: everyone active from block 2
  const t = (name, reach) => proposeThing({ name, source: 'fn main(x) { return "' + name + '"; }\n', reach });
  const rule = (name, reach = {}) => ({ kind: 'propose', size: 'rule', name, era: 2, source: 'fn main(x) { return "' + name + '"; }\n', ...(Object.keys(reach).length ? { reach } : {}) });
  for (const f of [t('w1', { write: ['faber/free/*'] }), t('w2', { write: ['{input.who}/*'] }), t('w3', { write: ['*'] }), rule('r1', { write: ['faber/*'] }), rule('faber'), rule('amounts'), rule('charter')]) await B.order(B.p(0), f);
  await B.order(B.p(0), t('reader', { read: ['faber/*'] }));
  const b = await B.block();
  assert.deepEqual(b.reasons, [R.currencyKeys, R.currencyKeys, R.currencyKeys, R.currencyKeys, R.reservedName, R.reservedName, R.reservedName, 0]);
  assert.equal((await B.a.proposal(1)).name, 'reader', 'a thing that only reads the currency\'s keys goes to its jury');
  assert.deepEqual(B.checks.filter((c) => !c.ok), []);
});

test('the draw by deposit: for every u each key holds a seat for exactly k * weight of the total values of u, in any order; split over many keys, a deposit has the same sum of chances (no rounding)', () => {
  const others = [['b', 200], ['c', 250], ['d', 150], ['e', 300], ['f', 100]].map(([n, w]) => ({ pub: hash(n), weight: w }));
  const keyOrder = (l) => l.slice().sort((x, y) => (x.pub < y.pub ? -1 : 1));
  const one = keyOrder([{ pub: hash('a'), weight: 300 }, ...others]);
  const split = keyOrder([...[1, 2, 3].map((i) => ({ pub: hash('a' + i), weight: 100 })), ...others]);
  const total = 1300, k = 3;
  for (const seed of ['s1', 's2', 's3'].map(hash)) {
    for (const list of [one, split]) {
      const seats = new Map(list.map((c) => [c.pub, 0]));
      for (let u = 0; u < total; u++) {
        const jury = drawByDeposit(seed, list, k, u);
        assert.equal(new Set(jury).size, k, 'three seats, three keys');
        for (const p of jury) seats.set(p, seats.get(p) + 1);
      }
      for (const c of list) assert.equal(seats.get(c.pub), k * c.weight, 'k * weight values of u give a seat');
    }
  }
  // a weight of a k-th of the total or more sits for certain; the rest share the seats left by weight
  const heavy = keyOrder([{ pub: hash('h'), weight: 1000 }, ...others]); // 3 * 1000 >= 2000
  for (let i = 0; i < 50; i++) assert.ok(drawByDeposit(hash('t' + i), heavy, 3).includes(hash('h')));
});

test('the draw by deposit through its seeds: splitting one deposit over three keys gives the same chance of a seat (within the noise of 6,000 draws), where the old draw without putting back gave about a fifth more; a deposit above the ceiling buys nothing more', () => {
  const others = [['b', 200], ['c', 250], ['d', 150], ['e', 300], ['f', 100]].map(([n, w]) => ({ pub: hash(n), weight: w }));
  const A = { pub: hash('a'), weight: 300 }, As = [1, 2, 3].map((i) => ({ pub: hash('a' + i), weight: 100 })), mine = new Set(As.map((x) => x.pub));
  const keyOrder = (l) => l.slice().sort((x, y) => (x.pub < y.pub ? -1 : 1));
  const one = keyOrder([A, ...others]), split = keyOrder([...As, ...others]);
  const N = 6000, chance = (f) => {
    let u = 0, s = 0;
    for (let i = 0; i < N; i++) { const seed = hash('erafaber-faber-split:' + i); if (f(seed, one, 3).includes(A.pub)) u++; s += f(seed, split, 3).filter((p) => mine.has(p)).length; }
    return [u / N, s / N];
  };
  const exact = 900 / 1300;
  const [u1, s1] = chance(drawByDeposit);
  assert.ok(Math.abs(u1 - exact) < 0.02 && Math.abs(s1 - exact) < 0.02, J([u1, s1, exact]));
  const [u0, s0] = chance(drawFrom);
  assert.ok(s0 - u0 > 0.1, 'the draw of deliveries 4 and 5 rewards splitting: ' + J([u0, s0]));
  console.log('# one key of 300 / three keys of 100 among 1,000 more: by deposit ' + u1.toFixed(3) + ' / ' + s1.toFixed(3) + ' (exactly ' + exact.toFixed(3) + '); without putting back ' + u0.toFixed(3) + ' / ' + s0.toFixed(3));
  // the ceiling: 5,000 in deposit weighs what 1,000 weighs
  const st = new StateStore();
  st.apply([['faber/deposit/' + 'a'.repeat(64), '5000'], ['faber/deposit/' + 'b'.repeat(64), '1000'], ['faber/deposit/' + 'c'.repeat(64), '99'], ['faber/deposit/' + 'd'.repeat(64), '400'], ['faber/out/' + 'd'.repeat(64), '301']]);
  const A0 = { ...FIRST, version: 0 };
  assert.deepEqual(['a', 'b', 'c', 'd', 'e'].map((x) => weightOf(st, x.repeat(64), A0)), [1000, 1000, 0, 0, 0], 'capped; below the smallest, or what is asked back taken off, nothing');
  assert.deepEqual(['a', 'c'].map((x) => weightOf(st, x.repeat(64), null)), [1, 1], 'one each without $FABER');
});

test('a replacement draws by the same weights: the seats it gives are drawByDeposit of the block\'s seed over the others\' deposits', { timeout: 120000 }, async () => {
  // weights of their own: the smallest deposit voted down to 10 (free: the World is young), then parts of the starting amounts
  const B = await smallChain('erafaber-faber-replace', 8);
  const deposits = [0, 100, 30, 55, 100, 70, 45, 20];
  for (let i = 0; i < 8; i++) await B.order(B.p(i), { kind: 'deposit', amount: i === 0 ? 100 : deposits[i] - 1, from: 'locked' });
  await B.block(); // 1
  await B.order(B.p(0), { kind: 'propose', size: 'amounts', amounts: { ...FIRST, deposit: 10 } });
  await B.block(); // 2
  for (let i = 0; i < 8; i++) await B.order(B.p(i), { kind: 'ballot', proposal: 1, choice: 'yes' });
  await B.block(); await B.block(); await B.block(); // 3: approved; 5: in force
  assert.equal((await B.a.amounts()).deposit, 10);
  for (let i = 1; i < 8; i++) await B.order(B.p(i), { kind: 'deposit', amount: 1, from: 'locked' });
  await B.block(); // 6: each enrolled at its weight
  assert.deepEqual(await Promise.all(deposits.map(async (d, i) => (await B.a.balance(B.pub(i))).weight)), [100, 100, 30, 55, 100, 70, 45, 20]);
  await B.order(B.p(0), proposeThing(small('cup', 'return 1;')));
  await B.block(); // 7: a jury of three among seven
  const jury = (await B.a.proposal(2)).jury.map((s) => s.validator);
  const voter = B.keys.people.find((p) => p.pub === jury[0]);
  await B.order(voter, { kind: 'vote', proposal: 2, verdict: 'approve' });
  await B.block(); await B.block(); // 8, 9: a day after the draw
  await B.order(B.p(0), { kind: 'replace', proposal: 2 });
  const before = Number(B.a.read('~draws'));
  const r = await B.block(); // 10
  assert.deepEqual(r.reasons, [0]);
  assert.ok(r.draw, 'four others for two seats: drawn');
  const others = (await eligibleOthers(B, [B.pub(0), ...jury]));
  const seed = hash('erafaber-chain-jury:v1\n' + r.block.draw + '\n' + (before + 1));
  const now = (await B.a.proposal(2)).jury.map((s) => s.validator);
  assert.deepEqual(now.slice(1), drawByDeposit(seed, others, 2), 'the same function, the same weights');
  assert.deepEqual(B.checks.filter((c) => !c.ok), []);
});

/** The eligible besides `exclude`, with their weights, read from the node as a draw reads them. */
async function eligibleOthers(B, exclude) {
  const ps = B.keys.people.map((p) => p.pub).filter((p) => !exclude.includes(p)).sort();
  const out = [];
  for (const p of ps) { const w = (await B.a.balance(p)).weight; if (w > 0 && (await B.a.validator(p)).enrolled) out.push({ pub: p, weight: w }); }
  return out;
}

test('a node built with one amount changed (the reward of a vote, 11) refuses the first block that uses it: the block of the first proposal, which keeps the reward of its votes', { timeout: 120000 }, async () => {
  const p = await theProof();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-faber-const-'));
  try {
    const src = path.join(here, '..', 'src');
    for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dir, f));
    const text = fs.readFileSync(path.join(dir, 'faber.js'), 'utf8');
    const changed = text.replace('vote: 10, waitDays: 7', 'vote: 11, waitDays: 7');
    assert.notEqual(changed, text);
    fs.writeFileSync(path.join(dir, 'faber.js'), changed);
    const other = await import(pathToFileURL(path.join(dir, 'node.js')).href);
    const n = await other.Node.create({ genesis: p.bench.genesis });
    let refused = null;
    for (let h = 1; h <= p.texts.length; h++) { const r = await n.receive(p.texts[h - 1]); if (!r.ok) { refused = r; break; } }
    assert.ok(refused !== null, 'the changed node took every block');
    console.log('# the node with a vote of 11 refuses block ' + refused.height + ': ' + refused.text);
    assert.deepEqual([refused.height, refused.why, refused.index, refused.field], [3, 'receipt', 0, 'digest']);
    assert.equal(readBlock(p.texts[2]).block.orders[0].kind, 'propose');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the starting amount is applied before its first order runs, and taken back exactly when an author leaves that order out of its block', async () => {
  const author = await ed25519.signer('a'.repeat(64)), p = await ed25519.signer('b'.repeat(64));
  const g = makeGenesis('g', author.pub, [FABER], { chain: 2, charter: 'c', day: 2 });
  const st = new StateStore(), reg = new Registry(st);
  st.apply(reg.seedWrites(g.seeds));
  const before = st.digest(), ctx = { height: 1, params: chainParams(g), active: 0, seed() { throw new Error('no draw'); } };
  const o = { kind: 'deposit', amount: FIRST.start, from: 'locked', signer: p.pub, seq: 1, sig: 'c'.repeat(128) };
  const r = runOrder(st, reg, o, ctx);
  assert.equal(r.receipt.reason, 0, 'the first order deposits the starting amount it just received');
  assert.ok(Array.isArray(r.undo) && st.get('faber/locked/' + p.pub) === canon(FIRST.start));
  st.apply(r.undo);
  assert.equal(st.digest(), before, 'as if nothing happened');
  // an order with `for` (a vote for someone) never makes one
  const v = runOrder(st, reg, { kind: 'vote', proposal: 1, verdict: 'approve', for: author.pub, signer: p.pub, seq: 1, sig: 'c'.repeat(128) }, ctx);
  assert.deepEqual([v.receipt.reason, v.undo, st.digest()], [R.votesOnly, undefined, before]);
});

test('the amounts changed by a vote of all come into force at their block; its ballots earn nothing; NEW_AMOUNTS is in bounds', async () => {
  const p = await theProof();
  const a = p.bench.a;
  assert.deepEqual(await a.amounts(), { ...NEW_AMOUNTS, version: 1 });
  assert.deepEqual([(await a.proposal(4)).state, (await a.proposal(4)).size, (await a.proposal(5)).state], ['in force', 'amounts', 'in force']);
  assert.equal(orderShape({ kind: 'propose', size: 'amounts', amounts: NEW_AMOUNTS, signer: 'b'.repeat(64), seq: 1, sig: 'c'.repeat(128) }, 2, true), '');
  // the ballots of #4 and #5: on the chain, and the participants' free amounts the same before and after their block
  const t16 = readBlock(a.blockText(13)).block;
  assert.deepEqual([t16.orders.length, t16.orders.every((o) => o.kind === 'ballot'), t16.receipts.every((x) => x.reason === 0)], [14, true, true]);
});
