// The proof of delivery 3 (blockchain/CONTRACT.md): the registry, signed orders and blocks. Three
// nodes joined by a link in memory run 1,000 blocks of installs and calls from 24 participants and
// agree on every block hash and state digest; a fourth node started from nothing replays them to the
// same head; a node loaded from a snapshot at block 500 reaches the same head; a node built with one
// changed price refuses the first block that uses it and says which receipt differed; a block with
// one byte changed is refused by every node; the head is the one recorded (the same in Node,
// Chromium and Firefox: engines.mjs). No time passes anywhere: the test steps the nodes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Node, MemoryStorage, fixedAuthor } from '../src/node.js';
import { ed25519, hash } from '../src/crypto.js';
import { canon, parseCanon } from '../src/canon.js';
import { CHAIN, readBlock, blockHash, blockSigText, signOrder, makeGenesis, genesisHash, orderFuelOf, maxOrderFuel, runOrder, Registry } from '../src/chain.js';
import { fullName, programId, KEY, SEED_OWNER, seed } from '../src/registry.js';
import { StateStore, BUCKETS } from '../src/state-store.js';
import { declareReach, PRICES_V2, REASON_V2, compile, run } from '../src/box.js';
import { MemoryLink } from './chain-link.js';
import { testKeys, testGenesis, testChain, Scenario, submitBatch, goods, BLOCKS, SORT_FROM, SPINS, DOUBLE_SPIN, SHOP_ID, SHOP2_ID, PARTICIPANTS, OWNERS } from './chain-scenario.js';
import { signatureCases, signatureFailures } from './signature-cases.js';
import { MILL, SHOP, SHOP2, BAD_INSTALLS, install, retire } from './chain-programs.js';
import { LEDGER, LEDGER_NAME, LEDGER_SOURCE, LEDGER_REACH, COIN, balanceKey, allowCoins } from './chain-ledger.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const RECORD = JSON.parse(fs.readFileSync(path.join(here, 'chain-head.json'), 'utf8'));
const J = (v) => JSON.stringify(v);
/** A program of mine that does nothing much: for the tests of orders, blocks and storage. */
const NOTE = { source: 'fn main(x) { return 1; }\n', reach: { write: ['{owner}/note/*'] } };

/** Changes the one character of text at `at` to the next of `pool` (hex digits, or decimal ones). */
function oneByte(text, at, pool = '0123456789abcdef') {
  const i = pool.indexOf(text[at]);
  assert.ok(i >= 0, 'a character of the pool at ' + at);
  return text.slice(0, at) + pool[(i + 1) % pool.length] + text.slice(at + 1);
}
/** The block of `text` changed by `change` and signed again by the author. */
async function resigned(text, author, change) {
  const b = parseCanon(text);
  change(b);
  b.sig = await author.sign(blockSigText(blockHash(b)));
  return canon(b);
}

// ---------------------------------------------------------------- the run of 1,000 blocks, once

let proof = null;
function theProof() { if (proof === null) proof = runProof(); return proof; }

async function runProof() {
  const k = await testKeys(ed25519), sc = new Scenario(k.participants, testChain(k.author)), genesis = testGenesis(k.author);
  const storageB = new MemoryStorage();
  const a = await Node.create({ genesis, signer: k.author });
  const b = await Node.create({ genesis, storage: storageB });
  const c = await Node.create({ genesis });
  const link = new MemoryLink().join(a).join(b).join(c);
  const seen = { replay: 0, gap: 0, view: 0, shape: 0 }, waited = [], heads = [];
  let snapshot = null, maxBlock = 0, sumBlock = 0, orders = 0;
  const t0 = performance.now();
  for (let h = 1; h <= BLOCKS; h++) {
    const s = await submitBatch(a, await sc.batch(h));
    for (const w in s) seen[w] += s[w];
    const r = await a.author();
    if (r.left) waited.push({ height: h, left: r.left, fuel: r.fuel });
    const answers = await link.publish(a, r.text);
    for (const x of answers) if (!x.ok) throw new Error('block ' + h + ' refused: ' + J(x));
    if (b.head.hash !== a.head.hash || c.head.hash !== a.head.hash || b.head.state !== a.head.state || c.head.state !== a.head.state) throw new Error('the nodes differ at block ' + h);
    heads.push([r.hash, a.head.state]);
    maxBlock = Math.max(maxBlock, r.text.length); sumBlock += r.text.length; orders += r.orders;
    if (h === 500) snapshot = await b.saveSnapshot();
  }
  // what is left in the queue goes in the blocks after, until it is empty
  const ms = performance.now() - t0;
  return { k, sc, genesis, a, b, c, link, storageB, seen, waited, heads, snapshot, maxBlock, sumBlock, orders, ms };
}

test('three nodes joined by a link agree on every block hash and state digest of 1,000 blocks from 24 participants', { timeout: 600000 }, async () => {
  const p = await theProof();
  assert.equal(p.a.head.height, BLOCKS);
  assert.equal(p.heads.length, BLOCKS);
  assert.equal(new Set(p.heads.map((x) => x[0])).size, BLOCKS);
  assert.ok(PARTICIPANTS >= 20);
  // what the blocks hold: every ending, refused installs and calls, replays, gaps and views refused at the queue
  const endings = {}, reasons = {}, kinds = {}, made = {}, byProgram = {}, byId = {};
  let claims = 0, signers = new Set();
  const pubs = p.k.participants.map((x) => x.pub);
  for (let h = 1; h <= BLOCKS; h++) {
    const blk = readBlock(p.a.blockText(h)).block;
    blk.orders.forEach((o, i) => {
      const r = blk.receipts[i];
      endings[r.ending] = (endings[r.ending] || 0) + 1;
      reasons[r.reason] = (reasons[r.reason] || 0) + 1;
      const what = o.kind !== 'call' ? o.kind : (o.program === LEDGER_NAME ? 'ledger' : o.program.slice(65)) + ':' + (o.entry || 'main');
      kinds[what] = (kinds[what] || 0) + 1;
      (byProgram[what] = byProgram[what] || {})[r.reason] = (byProgram[what][r.reason] || 0) + 1;
      signers.add(o.signer);
      if (o.id === SHOP_ID) byId[r.reason] = (byId[r.reason] || 0) + 1;
      if (r.ending !== 0 || o.kind !== 'call') return;
      if (what === 'ledger:claim') claims++;
      if (what === 'mill:main') { const x = JSON.parse(o.input); const t = goods(x.owner, x.item); made[t] = (made[t] || 0) + x.amount; }
    });
  }
  console.log('# 1,000 blocks: ' + p.orders + ' orders, endings ' + J(endings) + ', reasons ' + J(reasons) + ', refused at the queue ' + J(p.seen) + ', ' + (p.ms / 1000).toFixed(1) + ' s');
  console.log('# by program and entry, reasons: ' + J(byProgram));
  assert.equal(signers.size, PARTICIPANTS);
  for (const e of [0, 1, 2, 3, 5]) assert.ok(endings[e] > 0, 'an ending ' + e);
  for (const r of [209, 214, 215, 217, 104, 112, 113, 114, 124, 301, 302, 303, 304, 305, 306, 307, 308]) assert.ok(reasons[r] > 0, 'a reason ' + r);
  // a retired first shop: refused by its id in an order (217), a fault through shop@1 from the relay (217); kept ones still sell
  assert.ok(byProgram['shop:sell'][217] > 0 && byProgram['relay:main'][217] > 0 && byProgram['relay:main'][0] > 0, J([byProgram['shop:sell'], byProgram['relay:main']]));
  // retire orders: kept versions retired (ok), the version in force (308), one retired already (217), none (305)
  for (const r of [0, 217, 305, 308]) assert.ok(byProgram.retire[r] > 0, 'retire ' + r + ' ' + J(byProgram.retire));
  assert.ok(byId[0] > 0 && byId[217] > 0, 'sales by the first shop\'s id: kept (ok), retired (217) ' + J(byId));
  for (const w of ['replay', 'gap', 'view', 'shape']) assert.ok(p.seen[w] > 0, w);
  assert.ok(kinds['shop:sell'] > 1000 && kinds['broker:main'] > 200 && kinds['ledger:move'] > 1000 && kinds.install > 100, J(kinds));
  // sales and the broker's purchases end ok within the allowance, and beyond it are faults that take nothing (215)
  for (const k of ['shop:sell', 'broker:main', 'grab:main']) assert.ok(byProgram[k][0] > 20 && byProgram[k][215] > 20, k + ' ' + J(byProgram[k]));
  // grab never takes another participant's coins (214), snoop never writes the signer's keys (209: but its owner's own)
  assert.ok(byProgram['grab:main'][214] > 20 && byProgram['snoop:main'][209] > 20, J([byProgram['grab:main'], byProgram['snoop:main']]));
  // runs out of fuel at the call's limit: the block of two waited for the next
  assert.equal(endings[2], SPINS.length + 1);
  const w = p.waited.find((x) => x.height === DOUBLE_SPIN);
  assert.ok(w && w.left > 0 && w.fuel <= CHAIN.blockFuel, J(p.waited));
  // the ledger: every thing is only moved; coins are what the claims made, goods what the mills made
  const pairs = parseCanon(p.a.snapshotText()).pairs, totals = {};
  for (const [key, value] of pairs) {
    const m = /^chain\/ledger\/(\d+)\//.exec(key);
    if (!m) continue;
    const thing = key.slice(m[0].length + Number(m[1]) + 1);
    totals[thing] = (totals[thing] || 0) + Number(value);
  }
  assert.equal(claims, PARTICIPANTS);
  assert.equal(totals[COIN], 1000 * claims);
  for (const t of Object.keys({ ...totals, ...made })) if (t !== COIN) assert.equal(totals[t], made[t], t);
  assert.ok(Object.keys(made).length === PARTICIPANTS * 3);
  // no program of mine wrote outside its owner's part: every key of the state is the chain's, a participant's own, or the ledger's
  for (const [key] of pairs) assert.ok(key.startsWith('~') || key.startsWith('chain/') || pubs.includes(key.slice(0, 64)) && key[64] === '/', key);
  // the registry: a replaced shop is retired, or kept when its install said so until its owner retired it; its source stays
  const states = { kept: 0, retired: 0 };
  p.k.participants.forEach((x, i) => {
    if (!p.sc.replaced[i]) { assert.equal(parseCanon(p.a.read(KEY.state(x.pub, SHOP_ID))).state, 'in force'); return; }
    states[p.sc.first[i]]++;
    assert.deepEqual(parseCanon(p.a.read(KEY.name(x.pub, 'shop'))), { id: SHOP2_ID, versions: 2 });
    assert.equal(parseCanon(p.a.read(KEY.version(x.pub, 'shop', 1))), SHOP_ID);
    assert.equal(parseCanon(p.a.read(KEY.state(x.pub, SHOP_ID))).state, p.sc.first[i] === 'kept' ? 'replaced' : 'retired');
    assert.equal(parseCanon(p.a.read(KEY.state(x.pub, SHOP2_ID))).state, 'in force');
    assert.equal(parseCanon(p.a.read(KEY.program(x.pub, SHOP_ID))).source, SHOP.source);
  });
  console.log('# first shops replaced: ' + J(states) + ' at block ' + BLOCKS);
  assert.ok(states.kept > 0 && states.retired > 0, J(states));
  // sizes
  console.log('# blocks: ' + Math.round(p.sumBlock / BLOCKS) + ' characters on average, ' + p.maxBlock + ' at most; snapshot at 500: ' + p.snapshot.characters + ' characters; saved state at 1,000 (snapshot 500 + 500 blocks): ' + p.storageB.size() + '; ' + p.a.stateSize + ' keys');
});

test('the head is the recorded one (the same 1,000 blocks give it in Node, Chromium and Firefox: engines.mjs)', { timeout: 600000 }, async () => {
  const p = await theProof();
  assert.equal(RECORD.blocks, BLOCKS);
  assert.deepEqual([p.a.head.height, p.a.head.hash, p.a.head.state], [RECORD.blocks, RECORD.hash, RECORD.state]);
});

test('a fourth node started from nothing replays the 1,000 blocks to the same head', { timeout: 600000 }, async () => {
  const p = await theProof();
  const d = await Node.create({ genesis: p.genesis });
  for (let h = 1; h <= BLOCKS; h++) {
    const r = await d.receive(p.a.blockText(h));
    assert.ok(r.ok, J(r));
    assert.equal(r.hash, p.heads[h - 1][0]);
    assert.equal(d.head.state, p.heads[h - 1][1]);
  }
  assert.deepEqual(d.head, p.a.head);
  p.link.join(d);
});

test('a node loaded from a snapshot at block 500 and the blocks after it reaches the same head', { timeout: 600000 }, async () => {
  const p = await theProof();
  assert.equal(p.snapshot.height, 500);
  const names = await p.storageB.list('');
  assert.ok(names.includes('snapshot') && !names.includes('block/000000000500') && names.includes('block/000000000501'));
  const e = await Node.load({ genesis: p.genesis, storage: p.storageB });
  assert.deepEqual(e.head, p.a.head);
  assert.deepEqual(e.held, { from: 501, to: 1000 });
  assert.equal(e.blockText(500), undefined);
  // a damaged snapshot is not loaded
  const bad = new MemoryStorage();
  const snap = await p.storageB.get('snapshot');
  assert.ok(snap.includes('/chain:coin","'));
  await bad.put('snapshot', snap.replace('/chain:coin","', '/chain:coin","1'));
  await assert.rejects(Node.load({ genesis: p.genesis, storage: bad }));
  p.link.join(e);
});

test('a node built with one changed price refuses the first block that uses that price, and says which receipt differed', { timeout: 600000 }, async () => {
  const p = await theProof();
  // the box built again with sortItem (the price of sort, used only by the ranker) one more
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-chain-price-'));
  try {
    const src = path.join(here, '..', 'src');
    for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dir, f));
    const prices = fs.readFileSync(path.join(dir, 'prices.js'), 'utf8');
    const changed = prices.replace('sortItem: ' + PRICES_V2.sortItem + ',', 'sortItem: ' + (PRICES_V2.sortItem + 1) + ',');
    assert.notEqual(changed, prices);
    fs.writeFileSync(path.join(dir, 'prices.js'), changed);
    const other = await import(pathToFileURL(path.join(dir, 'node.js')).href);
    const f = await other.Node.create({ genesis: p.genesis });
    // the first block that calls the ranker (the one program that sorts), and its first such order
    let first = null, index = -1;
    for (let h = 1; h <= BLOCKS && first === null; h++) {
      const blk = readBlock(p.a.blockText(h)).block;
      index = blk.orders.findIndex((o, i) => o.kind === 'call' && o.program === fullName(p.k.participants[5].pub, 'ranker') && blk.receipts[i].ending === 0);
      if (index >= 0) first = h;
    }
    assert.ok(first >= SORT_FROM, 'the ranker is first called at ' + first);
    let refused = null;
    for (let h = 1; h <= first; h++) {
      const r = await f.receive(p.a.blockText(h));
      if (!r.ok) { refused = r; break; }
    }
    assert.ok(refused !== null, 'the changed node accepted the block that sorts');
    console.log('# the node with sortItem ' + (PRICES_V2.sortItem + 1) + ' refuses block ' + refused.height + ': ' + refused.text + ' (expected ' + refused.expected + ', got ' + refused.got + ')');
    assert.deepEqual([refused.height, refused.why, refused.index, refused.field], [first, 'receipt', index, 'fuel']);
    assert.ok(refused.got > refused.expected);
    assert.equal(f.head.height, first - 1);
    assert.equal(f.head.hash, p.heads[first - 2][0]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a block with one byte changed (an order, a receipt, the previous hash, the state digest) is refused by every node, and changes nothing', { timeout: 600000 }, async () => {
  const p = await theProof();
  // the replay node and the snapshot node joined the link: four nodes at the head besides the author
  const others = p.link.nodes.filter((n) => n !== p.a);
  assert.equal(others.length, 4);
  await submitBatch(p.a, await p.sc.batch(BLOCKS + 1));
  const good = (await p.a.author()).text;
  const before = others.map((n) => J(n.head));
  const at = (needle, from = 0) => { const i = good.indexOf(needle, from); assert.ok(i >= 0, needle); return i + needle.length; };
  const seqAt = at('"seq":'); let seqEnd = seqAt; while (/[0-9]/.test(good[seqEnd + 1])) seqEnd++;
  const variants = [
    ['an order', oneByte(good, seqEnd, '0123456789'), 'signature'],
    ['a receipt', oneByte(good, at('"receipts":[{"digest":"')), 'signature'],
    ['the previous hash', oneByte(good, at('"prev":"')), 'previous hash'],
    ['the state digest', oneByte(good, at('"state":"', at('"sig":"', at('"receipts":'))) + 3), 'signature'],
    ['a space', good.replace('","', '", "'), 'text'],
  ];
  // the same changes, the block signed again by the author: the checks by running find them
  variants.push(['an order, signed again', await resigned(good, p.k.author, (b) => { b.orders[0].seq += 1; }), 'order']);
  variants.push(['a receipt, signed again', await resigned(good, p.k.author, (b) => { b.receipts[0].fuel += 1; b.fuel += 1; }), 'receipt']);
  variants.push(['a receipt digest, signed again', await resigned(good, p.k.author, (b) => { b.receipts[0].digest = hash('x'); }), 'receipt']);
  variants.push(['the previous hash, signed again', await resigned(good, p.k.author, (b) => { b.prev = hash('x'); }), 'previous hash']);
  variants.push(['the state digest, signed again', await resigned(good, p.k.author, (b) => { b.state = hash('x'); }), 'state digest']);
  variants.push(['the fuel, signed again', await resigned(good, p.k.author, (b) => { b.fuel += 1; }), 'fuel']);
  variants.push(['a replayed order, signed again', await resigned(good, p.k.author, (b) => { b.orders[0] = readBlock(p.a.blockText(BLOCKS)).block.orders[0]; }), 'order']);
  variants.push(['another author', await (async () => { const x = parseCanon(good); const s = p.k.participants[0]; x.author = s.pub; x.sig = await s.sign(blockSigText(blockHash(x))); return canon(x); })(), 'author']);
  // a call of a view, signed by its participant with their next sequence number: refused because it is a view
  const viewer = p.k.participants[1], next = parseCanon(p.b.read(KEY.seq(viewer.pub))) + 1;
  const view = await signOrder(viewer, p.a.genesisHash, next, { kind: 'call', program: fullName(p.k.participants[2].pub, 'shop'), entry: 'quote', input: '{}' });
  variants.push(['a call of a view, signed again', await resigned(good, p.k.author, (b) => { b.orders[0] = view; }), 'order']);
  for (const [what, text, why] of variants) {
    assert.notEqual(text, good, what);
    for (const n of others) {
      const r = await n.receive(text);
      assert.equal(r.ok, false, what);
      assert.equal(r.why, why, what + ': ' + J(r));
    }
  }
  assert.deepEqual(others.map((n) => J(n.head)), before);
  // the block as it was is taken by every node
  for (const n of others) assert.ok((await n.receive(good)).ok);
  assert.ok(others.every((n) => n.head.hash === p.a.head.hash && n.head.state === p.a.head.state));
});

// ---------------------------------------------------------------- the parts, one at a time

test('a participant is an Ed25519 key: fixed test keys, deterministic signatures, a changed byte does not verify', async () => {
  const s = await ed25519.signer(hash('a fixed key'));
  assert.match(s.pub, /^[0-9a-f]{64}$/);
  const again = await ed25519.signer(hash('a fixed key'));
  assert.equal(again.pub, s.pub);
  const sig = await s.sign('hello');
  assert.equal(await again.sign('hello'), sig);
  assert.ok(await ed25519.verify(s.pub, sig, 'hello'));
  assert.equal(await ed25519.verify(s.pub, sig, 'hellp'), false);
  assert.equal(await ed25519.verify(s.pub, sig.slice(0, -1) + (sig.endsWith('0') ? '1' : '0'), 'hello'), false);
  assert.equal(await ed25519.verify('zz', sig, 'hello'), false);
  const g = await ed25519.generate();
  assert.ok(await ed25519.verify(g.pub, await g.sign('x'), 'x'));
});

test('canonical text: one value has one text, and only that text is read', () => {
  assert.equal(canon({ b: [1, 'é', null, true], a: -3 }), '{"a":-3,"b":[1,"\\u00e9",null,true]}');
  assert.deepEqual(parseCanon('{"a":-3,"b":[1,"\\u00e9",null,true]}'), { a: -3, b: [1, 'é', null, true] });
  for (const t of ['{"b":1,"a":2}', '{"a":1,"a":1}', '{"a": 1}', '{"a":1.5}', '{"a":-0}', '"\\u00E9"', '"\\/"', '"é"', '01', '{"a":1e3}', '[1,]', '']) assert.equal(parseCanon(t), null, t);
  assert.throws(() => canon({ a: 0.5 }));
  assert.throws(() => canon({ a: undefined }));
});

test('the state digest is a function of the keys and values, kept up without hashing the whole store', () => {
  const s = new StateStore(), ref = new Map();
  let x = 7;
  const rnd = (n) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
  for (let i = 0; i < 20000; i++) { const k = 'p/' + rnd(8000); if (rnd(4) === 0) { s.apply([[k, null]]); ref.delete(k); } else { s.apply([[k, '' + i]]); ref.set(k, '' + i); } }
  const d = s.digest();
  const pairs = [...ref].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  assert.equal(StateStore.fromPairs(pairs.reverse()).digest(), d); // whatever the order the keys came in
  assert.deepEqual(s.pairs(), pairs.reverse());
  // a block of 50 writes hashes 50 leaves, at most 50 buckets and 12 nodes above each, not the store
  const w0 = { ...s.work };
  s.begin();
  const writes = [];
  for (let i = 0; i < 50; i++) writes.push(['p/' + rnd(8000), 'v' + i]);
  s.apply(writes);
  const d2 = s.digest();
  assert.notEqual(d2, d);
  const w = { leaves: s.work.leaves - w0.leaves, buckets: s.work.buckets - w0.buckets, nodes: s.work.nodes - w0.nodes };
  assert.ok(w.leaves <= 50 && w.buckets <= 50 && w.nodes <= 50 * 12, J(w));
  // rolled back: the digest as it was
  s.rollback();
  assert.equal(s.digest(), d);
  assert.equal(new StateStore().digest(), StateStore.fromPairs([]).digest());
  assert.equal(BUCKETS, 4096);
  // one value changed, or one key more: another digest
  assert.notEqual(StateStore.fromPairs([['a', '1']]).digest(), StateStore.fromPairs([['a', '2']]).digest());
  assert.notEqual(StateStore.fromPairs([['a', '1']]).digest(), StateStore.fromPairs([['a', '1'], ['b', '1']]).digest());
});

/** A chain of one author and one checker, with the given participants' keys. */
async function small(n = 3) {
  const author = await ed25519.signer(hash('small author'));
  const ps = [];
  for (let i = 0; i < n; i++) ps.push(await ed25519.signer(hash('small ' + i)));
  const genesis = testGenesis(author, 'small');
  const a = await Node.create({ genesis, signer: author }), b = await Node.create({ genesis });
  const seq = ps.map(() => 1);
  const chain = genesisHash(genesis);
  const order = (i, fields) => signOrder(ps[i], chain, seq[i]++, fields);
  const block = async () => { const r = await a.author(); const c = await b.receive(r.text); assert.ok(c.ok, J(c)); return readBlock(r.text).block; };
  const put = async (o) => { const r = await a.submit(o); assert.ok(r.ok, J(r)); };
  /** A call of owner's program by name (or fixed id), with allowances when given. */
  const call = (i, owner, name, entry, input, allow, id) => order(i, { kind: 'call', program: owner === LEDGER_NAME ? LEDGER_NAME : fullName(owner.pub, name), ...(entry === 'main' ? {} : { entry }), input: JSON.stringify(input), ...(allow ? { allow } : {}), ...(id ? { id } : {}) });
  const ledger = (i, entry, input, allow) => call(i, LEDGER_NAME, null, entry, input, allow);
  const coins = (p) => Number(a.read(balanceKey(p.pub || p, COIN)) || 0);
  return { author, ps, genesis, chain, a, b, seq, order, block, put, call, ledger, coins };
}

test('the registry: a program\'s id is the hash of its version, source and reach; names keep the replaced ids; installs are refused for what they break', async () => {
  const s = await small(2);
  const [p0, p1] = s.ps;
  await s.put(await s.order(0, install('mill', MILL)));
  await s.put(await s.order(0, install('mill', MILL))); // the same again: refused 307
  await s.put(await s.order(0, install('mill2', MILL))); // the same id under another name: refused 307
  for (const b of BAD_INSTALLS) await s.put(await s.order(1, { kind: 'install', ...b.fields }));
  const blk = await s.block();
  assert.deepEqual(blk.receipts.map((r) => [r.ending, r.reason]), [[0, 0], [5, 307], [5, 307], ...BAD_INSTALLS.map((b) => [5, b.reason])]);
  const id = programId(2, declareReach(MILL.reach).reach, MILL.source);
  assert.deepEqual(parseCanon(s.a.read(KEY.name(p0.pub, 'mill'))), { id, versions: 1 });
  assert.equal(parseCanon(s.a.read(KEY.version(p0.pub, 'mill', 1))), id);
  const rec = parseCanon(s.a.read(KEY.program(p0.pub, id)));
  assert.deepEqual([rec.era, rec.name, rec.owner, rec.size, rec.source], [2, 'mill', p0.pub, 'mine', MILL.source]);
  assert.deepEqual(parseCanon(s.a.read(KEY.state(p0.pub, id))), { name: 'mill', state: 'in force' });
  assert.equal(s.a.read(KEY.seq(p1.pub)), '' + BAD_INSTALLS.length);
  // the id does not depend on who installs it, and changes with the reach
  assert.notEqual(programId(2, declareReach({ write: ['{owner}/other/*'] }).reach, MILL.source), id);
  // replaced: the old id is kept; a call by name runs the one in force, a call with a fixed id the one named
  await s.put(await s.order(1, install('mill', MILL)));
  await s.put(await s.order(0, install('shop', SHOP)));
  await s.block();
  await s.put(await s.call(0, p0, 'mill', 'main', { owner: p0.pub, item: 'wood', amount: 50 }));
  await s.put(await s.ledger(0, 'move', { to: fullName(p0.pub, 'shop'), thing: goods(p0.pub, 'wood'), amount: 10 }));
  await s.put(await s.call(0, p0, 'shop', 'setprice', { me: p0.pub, item: 'wood', price: 3 }));
  await s.put(await s.ledger(1, 'claim', {}));
  await s.put(await s.order(0, install('shop', SHOP2, true))); // keep: the first shop stays callable
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [0, 0, 0, 0, 0]);
  // a call of another participant's program by name takes the version in force (a fee of 1); a fixed id the one named
  const sell = { seller: p0.pub, item: 'wood', amount: 2 };
  await s.put(await s.call(1, p0, 'shop', 'sell', sell, allowCoins(7)));
  await s.put(await s.call(1, p0, 'shop', 'sell', sell, allowCoins(6), SHOP_ID));
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [0, 0]);
  assert.deepEqual(parseCanon(s.a.read(KEY.name(p0.pub, 'shop'))), { id: SHOP2_ID, versions: 2 });
  assert.deepEqual(new Registry({ get: (k) => s.a.read(k) }).ids(p0.pub, 'shop'), [SHOP_ID, SHOP2_ID]);
  assert.equal(parseCanon(s.a.read(KEY.state(p0.pub, SHOP_ID))).state, 'replaced');
  // 1,000 coins, 2 * 3 + 1, then 2 * 3: 987 left with the buyer, 13 with the seller; 4 wood bought, 6 in the shop, 40 with its owner
  assert.deepEqual([s.coins(p1), s.coins(p0)], [987, 13]);
  assert.equal(s.a.read(balanceKey(p1.pub, goods(p0.pub, 'wood'))), '4');
  assert.equal(s.a.read(balanceKey(fullName(p0.pub, 'shop'), goods(p0.pub, 'wood'))), '6');
  assert.equal(s.a.read(balanceKey(p0.pub, goods(p0.pub, 'wood'))), '40');
  // a view is answered locally; a call of it is no order
  const q = await s.a.view(fullName(p0.pub, 'shop'), 'quote', JSON.stringify({ seller: p0.pub, item: 'wood' }));
  assert.deepEqual([q.ending, q.result], [0, '3']);
  assert.equal((await s.a.view(LEDGER_NAME, 'balance', J({ holder: p1.pub, thing: COIN }), p1.pub)).result, '987');
  assert.equal((await s.a.view(LEDGER_NAME, 'claim', '{}')).reason, REASON_V2.noEntry);
  assert.equal((await s.a.view(LEDGER_NAME, 'balance', '{}', '~name')).reason, REASON_V2.contextInvalid); // a view's caller is a participant or none
  const v = await s.a.submit(await signOrder(s.ps[1], s.chain, s.seq[1], { kind: 'call', program: fullName(p0.pub, 'shop'), id: SHOP2_ID, entry: 'quote', input: '{}' }));
  assert.equal(v.why, 'view');
});

test('a replaced version is retired unless its owner keeps it: Mallory\'s calls of Bob\'s replaced till by id and through @1 are refused and take nothing; kept, they work until Bob retires it; retired is for ever', async () => {
  const s = await small(2);
  const [bob, mal] = s.ps, till = fullName(bob.pub, 'till'), safe = fullName(bob.pub, 'safe');
  const pay = (dir) => `write(join([x.owner, "/${dir}/paid"], ""), x.n); return call("${LEDGER_NAME}:move", {to: signer(), thing: "${COIN}", amount: x.n});`;
  const V1 = (dir) => ({ source: `fn main(x) { ${pay(dir)} }\n`, reach: { write: ['{owner}/' + dir + '/*'] } }); // gives to anyone
  const V2 = (dir) => ({ source: `fn main(x) { if caller() != x.owner { fail("only the owner"); } ${pay(dir)} }\n`, reach: { write: ['{owner}/' + dir + '/*'] } });
  await s.put(await s.order(0, install('till', V1('till'))));
  await s.put(await s.ledger(0, 'claim', {}));
  await s.put(await s.ledger(0, 'move', { to: till, thing: COIN, amount: 800 }));
  await s.put(await s.order(0, install('till', V2('till')))); // replaces v1: retired
  await s.put(await s.order(1, install('via', { source: `fn main(x) { return call(join([x.to, "@1"], ""), x); }\n`, reach: {} })));
  await s.put(await s.order(1, install('try', { source: `fn main(x) { return attempt(join([x.to, "@1"], ""), x); }\n`, reach: {} })));
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [0, 0, 0, 0, 0, 0]);
  const v1 = parseCanon(s.a.read(KEY.version(bob.pub, 'till', 1)));
  assert.equal(parseCanon(s.a.read(KEY.state(bob.pub, v1))).state, 'retired');
  await s.put(await s.call(1, bob, 'till', 'main', { owner: bob.pub, n: 100 })); // by name: v2, refused by its rule
  await s.put(await s.call(1, bob, 'till', 'main', { owner: bob.pub, n: 300 }, null, v1)); // v1 by its id: refused, nothing ran
  await s.put(await s.call(1, mal, 'via', 'main', { to: till, owner: bob.pub, n: 500 })); // v1 through @1 from a program: a fault
  await s.put(await s.call(1, mal, 'try', 'main', { to: till, owner: bob.pub, n: 500 })); // under attempt: {ok: false, reason: 217}
  let blk = await s.block();
  assert.deepEqual(blk.receipts.map((r) => [r.ending, r.reason]), [[1, 214], [5, REASON_V2.retired], [1, REASON_V2.retired], [0, 0]]);
  assert.deepEqual([s.coins(till), s.coins(mal)], [800, 0]);
  assert.equal(s.a.read(bob.pub + '/till/paid'), undefined);
  assert.deepEqual((await s.a.view(till, 'main', '{}', null, v1)).reason, REASON_V2.retired);
  // its source stays in the registry, to be read; it is never installed again, nor retired twice
  assert.equal(parseCanon(s.a.read(KEY.program(bob.pub, v1))).source, V1('till').source);
  await s.put(await s.order(0, install('till', V1('till'))));
  await s.put(await s.order(0, retire('till', 1)));
  await s.put(await s.order(0, retire('till', 2))); // the version in force: 308
  await s.put(await s.order(0, retire('till', 3))); // none: 305
  await s.put(await s.order(0, retire('nothing', 1))); // no such name of Bob's: 304
  await s.put(await s.order(1, retire('till', 1))); // Mallory has no till: 304
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [REASON_V2.retired, REASON_V2.retired, 308, 305, 304, 304]);
  assert.deepEqual(parseCanon(s.a.read(KEY.name(bob.pub, 'till'))), { id: parseCanon(s.a.read(KEY.version(bob.pub, 'till', 2))), versions: 2 });
  // kept: Bob's safe v1 is replaced with keep, so it still pays anyone by id and through @1
  await s.put(await s.order(0, install('safe', V1('safe'))));
  await s.put(await s.ledger(0, 'move', { to: safe, thing: COIN, amount: 100 }));
  await s.put(await s.order(0, install('safe', V2('safe'), true)));
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [0, 0, 0]);
  const k1 = parseCanon(s.a.read(KEY.version(bob.pub, 'safe', 1)));
  assert.equal(parseCanon(s.a.read(KEY.state(bob.pub, k1))).state, 'replaced');
  await s.put(await s.call(1, bob, 'safe', 'main', { owner: bob.pub, n: 10 }, null, k1));
  await s.put(await s.call(1, mal, 'via', 'main', { to: safe, owner: bob.pub, n: 20 }));
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [0, 0]);
  assert.deepEqual([s.coins(safe), s.coins(mal)], [70, 30]); // both signed by Mallory: 10 by the id, 20 through @1
  // in one block: a call through @1, then Bob retires it, then the same calls: the first ran on what was in force
  // when it ran (orders are applied in order), the later ones are refused
  await s.put(await s.call(1, mal, 'via', 'main', { to: safe, owner: bob.pub, n: 5 }));
  await s.put(await s.order(0, retire('safe', 1)));
  await s.put(await s.call(1, mal, 'via', 'main', { to: safe, owner: bob.pub, n: 5 }));
  await s.put(await s.call(1, bob, 'safe', 'main', { owner: bob.pub, n: 5 }, null, k1));
  blk = await s.block();
  assert.deepEqual(blk.receipts.map((r) => [r.ending, r.reason]), [[0, 0], [0, 0], [1, REASON_V2.retired], [5, REASON_V2.retired]]);
  assert.deepEqual([s.coins(safe), s.coins(mal)], [65, 35]);
  assert.equal(parseCanon(s.a.read(KEY.state(bob.pub, k1))).state, 'retired');
  // a call by name still takes the version in force; a retire order pays the order's own fuel
  assert.equal(blk.receipts[1].fuel, orderFuelOf(blk.orders[1]));
  await s.put(await s.call(0, bob, 'safe', 'main', { owner: bob.pub, n: 5 }));
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [0]);
  // keep is true or absent, a retire order names a version from 1: anything else is no order
  for (const f of [{ ...install('x', NOTE), keep: false }, { ...install('x', NOTE), keep: 1 }, retire('safe', 0), retire('safe', '1'), { ...retire('safe', 1), id: k1 }]) {
    assert.equal((await s.a.submit(await signOrder(s.ps[0], s.chain, s.seq[0], f))).why, 'shape', J(f));
  }
});

test('no program reaches the chain\'s own records: a seed whose reach is {input.p}/* given "~seq" faults (216) and changes nothing; a bare * never shows them; a ~ pattern is refused at install and in a genesis', async () => {
  const author = await ed25519.signer(hash('hidden author'));
  const PROBE = seed('probe', 'fn main(x) { write(join([x.p, "/", x.who], ""), 0); return 0; }\nentry fn look(x) { return read(join([x.p, "/", x.who], "")); }\nentry fn wipe(x) { delete(join([x.p, "/", x.who], "")); return 0; }\nentry fn walk(x) { return scan(join([x.p, "/"], ""), null, 10); }\n', { write: ['{input.p}/*'] });
  const ALL = seed('all', 'entry fn put(x) { write(x.k, 1); return 0; }\nentry fn look(x) { return read(x.k); }\nview fn names(x) { return scan(x.p, x.after, x.n); }\nfn main(x) { return 0; }\n', { write: ['*'] });
  const genesis = makeGenesis('hidden', author.pub, [LEDGER, PROBE, ALL]);
  const a = await Node.create({ genesis, signer: author }), b = await Node.create({ genesis });
  const ps = [await ed25519.signer(hash('hidden 0')), await ed25519.signer(hash('hidden 1'))];
  const chain = genesisHash(genesis), seq = [1, 1];
  const order = (i, fields) => signOrder(ps[i], chain, seq[i]++, fields);
  const call = (i, name, entry, input) => order(i, { kind: 'call', program: 'chain.' + name, ...(entry === 'main' ? {} : { entry }), input: J(input) });
  const block = async () => { const r = await a.author(); assert.ok((await b.receive(r.text)).ok); return readBlock(r.text).block; };
  // participant 1 has used three sequence numbers
  for (let i = 0; i < 3; i++) assert.ok((await a.submit(await order(1, install('n' + i, NOTE)))).ok);
  await block();
  assert.equal(a.read(KEY.seq(ps[1].pub)), '3');
  const who = ps[1].pub, before = a.head.state;
  const tries = [
    [call(0, 'probe', 'main', { p: '~seq', who }), 1, 216], // the review's probe: set participant 1's sequence back to 0
    [call(0, 'probe', 'look', { p: '~seq', who }), 1, 216],
    [call(0, 'probe', 'wipe', { p: '~seq', who }), 1, 216],
    [call(0, 'probe', 'walk', { p: '~seq', who }), 1, 216],
    [call(0, 'probe', 'main', { p: '~name/chain', who: 'ledger' }), 1, 216],
    [call(0, 'all', 'put', { k: '~seq/' + who }), 1, 216],
    [call(0, 'all', 'look', { k: '~prog' }), 1, 216],
    [call(0, 'all', 'put', { k: 'z' }), 0, 0],
    [call(0, 'all', 'put', { k: 'é' }), 0, 0], // a key that sorts after every ~ key
    [call(0, 'probe', 'main', { p: 'x', who }), 0, 0],
  ];
  for (const [o] of tries) assert.ok((await a.submit(await o)).ok);
  const blk = await block();
  assert.deepEqual(blk.receipts.map((r) => [r.ending, r.reason]), tries.map((t) => [t[1], t[2]]));
  assert.notEqual(a.head.state, before);
  assert.equal(a.read(KEY.seq(ps[1].pub)), '3'); // unchanged: a replay of an old sequence number is still refused
  assert.equal((await a.submit(await signOrder(ps[1], chain, 1, install('again', NOTE)))).why, 'replay');
  assert.equal(a.read('x/' + who), '0');
  // a scan of a shorter prefix passes over them, in one batch or across the store's batches, and is not charged for them
  const keys = JSON.parse((await a.view('chain.all', 'names', J({ p: '', after: null, n: 1000 }))).result);
  assert.ok(keys.length > 0 && keys.every((k) => !k.startsWith('~')), J(keys));
  assert.deepEqual(keys.slice(-2), ['z', 'é']);
  const one = await a.view('chain.all', 'names', J({ p: '', after: 'z', n: 1 }));
  assert.equal(one.result, '["\\u00e9"]');
  assert.equal((await a.view('chain.all', 'names', J({ p: '', after: '~', n: 5 }))).result, '["\\u00e9"]');
  assert.equal((await a.view('chain.all', 'names', J({ p: '~', after: null, n: 5 }))).reason, 216);
  // the keys passed over cost nothing: the same scan on a store without them costs the same fuel
  // (a store given hidden honours scan's bound `before`: the box asks below the hidden keys, then past them)
  const bare = { get: () => undefined, scan: (p, after, n, before = null) => ((after === null || after < 'é') && (before === null || 'é' < before) ? ['é'] : []).slice(0, n) };
  const plain = run(compile(ALL.source, 2).program, J({ p: '', after: 'z', n: 1 }), { version: 2, entry: 'names', store: bare, reach: ALL.reach, hidden: '~' });
  assert.deepEqual([plain.result, plain.fuel], [one.result, one.fuel]);
  // declared: refused for a program of mine (216 before 303) and in a genesis
  assert.ok((await a.submit(await order(0, install('peek', { source: 'fn main(x) { return 0; }\n', reach: { read: ['~seq/*'] } })))).ok);
  assert.deepEqual((await block()).receipts.map((r) => r.reason), [216]);
  assert.throws(() => makeGenesis('x', author.pub, [seed('peek', 'fn main(x) { return 0; }\n', { read: ['~seq/*'] })]), /chain's own keys/);
  assert.throws(() => makeGenesis('x', author.pub, [seed('peek', 'fn main(x) { return 0; }\n', { write: ['~*'] })]), /chain's own keys/);
});

test('a shop sells only what it holds, to the signer, paid within the allowance; only its owner sets its prices; the ledger takes from no one else', async () => {
  const s = await small(3);
  const [o, b, m] = s.ps;
  for (let i = 0; i < 3; i++) { await s.put(await s.order(i, install('mill', MILL))); await s.put(await s.order(i, install('shop', SHOP))); await s.put(await s.ledger(i, 'claim', {})); }
  await s.block();
  await s.put(await s.call(0, o, 'mill', 'main', { owner: o.pub, item: 'wood', amount: 10 }));
  await s.put(await s.ledger(0, 'move', { to: fullName(o.pub, 'shop'), thing: goods(o.pub, 'wood'), amount: 10 }));
  await s.put(await s.call(0, o, 'shop', 'setprice', { me: o.pub, item: 'wood', price: 5 }));
  await s.block();
  const wood = goods(o.pub, 'wood');
  const tries = [
    [s.call(2, o, 'shop', 'setprice', { me: o.pub, item: 'wood', price: 1 }), 214], // m sets o's price: m is not o
    [s.call(2, o, 'shop', 'setprice', { me: m.pub, item: 'wood', price: 1 }), 209], // m's price in o's shop: outside its reach
    [s.call(2, m, 'shop', 'sell', { seller: o.pub, item: 'wood', amount: 1 }, allowCoins(100)), 209], // through m's own shop: o's price is outside it
    [s.call(2, o, 'mill', 'main', { owner: o.pub, item: 'wood', amount: 1 }), 214], // o's mill run by m
    [s.call(2, o, 'mill', 'main', { owner: m.pub, item: 'wood', amount: 1 }), 209], // m's goods through o's mill
    [s.call(1, o, 'shop', 'sell', { seller: o.pub, item: 'wood', amount: 11 }, allowCoins(100)), 214], // more than the shop holds
    [s.call(1, o, 'shop', 'sell', { seller: o.pub, item: 'wood', amount: 3 }, allowCoins(14)), 215], // 15 coins, 14 allowed
    [s.call(1, o, 'shop', 'sell', { seller: o.pub, item: 'wood', amount: 3 }), 215], // nothing allowed
    [s.call(1, o, 'shop', 'sell', { seller: o.pub, item: 'wood', amount: 3 }, [{ amount: 100, program: fullName(o.pub, 'shop'), thing: COIN }]), 215], // allowed to the shop, not to the ledger
    [s.call(1, o, 'shop', 'sell', { seller: o.pub, item: 'wood', amount: 3 }, allowCoins(15)), 0], // the sale
    [s.ledger(1, 'move', { from: o.pub, to: b.pub, thing: COIN, amount: 1 }), 214], // b moves o's coins
    [s.ledger(1, 'move', { from: fullName(o.pub, 'shop'), to: b.pub, thing: wood, amount: 1 }, allowCoins(5)), 214], // b moves the shop's goods
    [s.ledger(1, 'make', { word: 'coin', amount: 5, to: b.pub }), 0], // b makes "<b>:coin", never chain:coin
  ];
  for (const [o2] of tries) await s.put(await o2);
  const blk = await s.block();
  assert.deepEqual(blk.receipts.map((r) => r.reason), tries.map((t) => t[1]));
  assert.deepEqual([s.coins(b), s.coins(o), s.coins(m)], [985, 1015, 1000]);
  assert.equal(s.a.read(balanceKey(b.pub, wood)), '3');
  assert.equal(s.a.read(balanceKey(fullName(o.pub, 'shop'), wood)), '7');
  assert.equal(s.a.read(balanceKey(b.pub, b.pub + ':coin')), '5');
});

test('orders: a bad signature, a replay, a gap, a wrong shape are refused at the queue and change nothing', async () => {
  const s = await small(1);
  const o1 = await s.order(0, install('note', NOTE));
  const forged = { ...o1, source: o1.source + ' ' };
  const before = J(s.a.head);
  assert.equal((await s.a.submit(forged)).why, 'signature');
  assert.equal((await s.a.submit({ ...o1, extra: 1 })).why, 'shape');
  assert.equal((await s.a.submit({ ...o1, seq: 0 })).why, 'shape');
  assert.equal((await s.a.submit({ ...o1, kind: 'vote' })).why, 'shape');
  const o3 = await signOrder(s.ps[0], s.chain, 3, install('mill', MILL));
  assert.equal((await s.a.submit(o3)).why, 'gap');
  await s.put(o1);
  assert.equal((await s.a.submit(o1)).why, 'replay');
  assert.equal(s.a.queueLength, 1);
  assert.equal(J(s.a.head), before);
  await s.block();
  assert.equal((await s.a.submit(o1)).why, 'replay');
  assert.equal((await s.a.submit(o3)).why, 'gap');
  // an order signed by another participant is not theirs
  const other = await ed25519.signer(hash('another'));
  const stolen = { ...(await signOrder(other, s.chain, 2, install('mill', MILL))), signer: s.ps[0].pub };
  assert.equal((await s.a.submit(stolen)).why, 'signature');
});

test('a block\'s fuel: the author stops when the next order would pass it, and the order waits for the next block', async () => {
  const s = await small(1);
  await s.put(await s.order(0, install('spin', { source: 'fn main(x) { while true { } return 0; }', reach: {} })));
  await s.block();
  for (let i = 0; i < 3; i++) await s.put(await s.order(0, { kind: 'call', program: fullName(s.ps[0].pub, 'spin'), input: '{}' }));
  const b1 = await s.block();
  assert.equal(b1.orders.length, 1);
  assert.deepEqual([b1.receipts[0].ending, b1.receipts[0].fuel], [2, orderFuelOf(b1.orders[0]) + CHAIN.callFuel]);
  assert.ok(b1.receipts[0].fuel > CHAIN.orderFuel + CHAIN.callFuel);
  assert.ok(b1.fuel + b1.receipts[0].fuel > CHAIN.blockFuel);
  assert.equal(s.a.queueLength, 2);
  assert.equal((await s.block()).orders.length, 1);
  assert.equal((await s.block()).orders.length, 1);
  assert.equal(s.a.queueLength, 0);
});

test('the author is behind an interface: a node checks that the author of each height signed', async () => {
  const s = await small(1);
  const other = await ed25519.signer(hash('not the author'));
  const n = await Node.create({ genesis: s.genesis, signer: other });
  await assert.rejects(n.author(), /not the author/);
  const n2 = await Node.create({ genesis: s.genesis, signer: other, authority: fixedAuthor(other.pub) });
  const r = await n2.author();
  assert.equal((await s.b.receive(r.text)).why, 'author');
});

// ---------------------------------------------------------------- what the review of delivery 3 found

test('signatures: the chain\'s verify gives one answer in every engine (keys and R of small order, points written twice, S at L, keys of mixed order)', async () => {
  const cases = await signatureCases(ed25519);
  assert.ok(cases.length >= 25 && cases.some((c) => c.expect) && cases.some((c) => !c.expect));
  assert.deepEqual(await signatureFailures(ed25519), []);
  // the neutral key "signs" anything in Chromium and Firefox: it is no participant, so no order of it is taken or kept
  const s = await small(1);
  const ID = '01' + '00'.repeat(31);
  const forged = { kind: 'install', name: 'x', size: 'mine', era: 2, source: 'fn main(x) { return 0; }', signer: ID, seq: 1, sig: ID + '00'.repeat(32) };
  assert.equal((await s.a.submit(forged)).why, 'shape');
  const good = (await s.a.author()).text;
  const bad = await resigned(good, s.author, (b) => { b.orders = [forged]; b.receipts = [{ digest: hash('x'), ending: 0, fuel: 0, reason: 0 }]; });
  const r = await s.b.receive(bad);
  assert.deepEqual([r.ok, r.why, r.index], [false, 'order', 0]);
  assert.equal(await ed25519.verify(ID, ID + '00'.repeat(32), 'anything'), false);
});

test('an order is signed for one chain: the same order on another chain is refused for its signature', async () => {
  const s = await small(1);
  const o = await s.order(0, install('note', NOTE));
  await s.put(o);
  await s.block();
  const other = await Node.create({ genesis: makeGenesis('another', s.author.pub), signer: s.author });
  assert.notEqual(other.genesisHash, s.a.genesisHash);
  assert.equal((await other.submit(o)).why, 'signature');
  // nor in a block of that chain, signed by its author
  const empty = (await other.author()).text;
  const withIt = await resigned(empty, s.author, (b) => { b.orders = [o]; b.receipts = [readBlock(s.a.blockText(1)).block.receipts[0]]; });
  const checker = await Node.create({ genesis: makeGenesis('another', s.author.pub) });
  assert.ok((await checker.receive(empty)).ok);
  const two = await resigned(withIt, s.author, (b) => { b.height = 2; b.prev = checker.head.hash; });
  assert.deepEqual([(await checker.receive(two)).why, (await checker.receive(two)).text], ['order', 'the signature']);
});

test('no order can pass a block\'s fuel: an install of the longest text is taken, refused, and the queue goes on', async () => {
  assert.ok(maxOrderFuel() < CHAIN.blockFuel, maxOrderFuel() + ' < ' + CHAIN.blockFuel);
  const s = await small(2);
  const huge = { kind: 'install', name: 'huge', size: 'mine', era: 2, source: 'x'.repeat(5000000) };
  const o = await s.order(0, huge);
  await s.put(o);
  await s.put(await s.order(1, install('note', NOTE)));
  const blk = await s.block();
  assert.equal(blk.orders.length, 2);
  assert.deepEqual([blk.receipts[0].ending, blk.receipts[0].reason], [5, REASON_V2.sourceTooLong]);
  assert.ok(blk.receipts[0].fuel <= maxOrderFuel() && blk.receipts[0].fuel < CHAIN.blockFuel / 2, '' + blk.receipts[0].fuel);
  assert.deepEqual([blk.receipts[1].ending, s.a.queueLength], [0, 0]);
  // an order longer than an order may be is no order, at the queue and in a block
  const long = await s.order(0, { kind: 'call', program: fullName(s.ps[0].pub, 'none'), input: 'x'.repeat(CHAIN.orderText) });
  assert.equal((await s.a.submit(long)).why, 'too long');
  s.seq[0]--;
  const good = (await s.a.author()).text;
  const bad = await resigned(good, s.author, (b) => { b.orders = [long]; b.receipts = [{ digest: hash('x'), ending: 5, fuel: 1, reason: 304 }]; b.fuel = 1; });
  const r = await s.b.receive(bad);
  assert.deepEqual([r.ok, r.why, r.index, r.text], [false, 'order', 0, 'longer than an order may be']);
});

test('a name with thousands of versions costs what a new name costs: its records stay small, an install writes a few small keys', async () => {
  const st = new StateStore(), reg = new Registry(st), owner = (await ed25519.signer(hash('many versions'))).pub;
  const src = (i) => 'fn main(x) { return ' + (i % 2) + '; }\n';
  const sizes = [];
  let seq = 0;
  const one = (name, i) => {
    // keep: the version replaced stays callable, so the other source can be brought back next
    const o = { kind: 'install', name, size: 'mine', era: 2, source: src(i), keep: true, signer: owner, seq: ++seq, sig: '0'.repeat(128) };
    const r = runOrder(st, reg, o);
    assert.equal(r.receipt.ending, 0, 'install ' + i);
    st.apply(r.writes);
    return r;
  };
  for (let i = 0; i < 3000; i++) {
    const r = one('many', i);
    if (i === 2 || i === 2999) sizes.push({ fuel: r.receipt.fuel, keys: r.writes.length, chars: r.writes.reduce((n, w) => n + w[0].length + (w[1] || '').length, 0) });
  }
  // the 3,000th install writes what the 3rd did (both install again a program already recorded), and pays the same
  assert.deepEqual(sizes[1].keys, sizes[0].keys);
  assert.ok(sizes[1].chars <= sizes[0].chars + 12 && sizes[1].fuel <= sizes[0].fuel + 2, J(sizes)); // but the digits of the version and of the sequence number
  const rec = st.get(KEY.name(owner, 'many'));
  assert.ok(rec.length < 100, rec);
  assert.deepEqual(parseCanon(rec).versions, 3000);
  // finding it by name, by version and by id reads a few small keys
  let read = 0;
  const counting = new Registry({ get: (k) => { const v = st.get(k); read += k.length + (v ? v.length : 0); return v; }, scan: () => [] });
  counting.compiled = reg.compiled;
  for (const [id, version] of [[null, 0], [null, 1], [null, 2999], [reg.find(fullName(owner, 'many'), null, 1).id, 0]]) {
    read = 0;
    const f = counting.find(fullName(owner, 'many'), id, version);
    assert.equal(f.reason, undefined);
    assert.ok(read < 600, 'read ' + read + ' characters');
  }
});

test('a node does one thing at a time: a snapshot while a block is made, while a block is received, and one block received twice at once', async () => {
  // a storage that answers after a few turns of the event loop's queue of promises, as IndexedDB or a file does
  class SlowStorage extends MemoryStorage {
    async get(n) { await turns(); return super.get(n); }
    async put(n, t) { await turns(); return super.put(n, t); }
    async delete(n) { await turns(); return super.delete(n); }
    async list(p) { await turns(); return super.list(p); }
  }
  const turns = async () => { for (let i = 0; i < 5; i++) await null; };
  const s = await small(1);
  const store = new SlowStorage();
  const a = await Node.create({ genesis: s.genesis, signer: s.author, storage: store });
  await a.submit(await s.order(0, install('note', NOTE)));
  // (1) a snapshot asked while the block is being made: the snapshot is of a head, and the storage loads
  const made = a.author(), snap = a.saveSnapshot();
  const [m, sn] = await Promise.all([made, snap]);
  assert.equal(sn.height, m.height);
  const loaded = await Node.load({ genesis: s.genesis, storage: store });
  assert.deepEqual(loaded.head, a.head);
  // (2) a snapshot racing a block received: no block after the snapshot is deleted
  const store2 = new SlowStorage();
  const b = await Node.create({ genesis: s.genesis, storage: store2 });
  assert.ok((await b.receive(a.blockText(1))).ok);
  await a.submit(await s.order(0, install('mill', MILL)));
  const t2 = (await a.author()).text;
  const [sv, rv] = await Promise.all([b.saveSnapshot(), b.receive(t2)]);
  assert.deepEqual([sv.height, rv.ok], [1, true]);
  assert.deepEqual(await store2.list(''), ['block/000000000002', 'snapshot', 'tally']); // tally: the count of seats beside the snapshot (participation)
  assert.deepEqual((await Node.load({ genesis: s.genesis, storage: store2 })).head, a.head);
  // (3) one block received twice at once: taken once
  const t3 = (await a.author()).text;
  const c = await Node.create({ genesis: s.genesis });
  for (const t of [a.blockText(1), t2]) assert.ok((await c.receive(t)).ok);
  const both = await Promise.all([c.receive(t3), c.receive(t3)]);
  assert.deepEqual(both.map((x) => x.ok), [true, true]);
  assert.equal(both[1].known, true);
  assert.deepEqual([c.head.height, c.held], [3, { from: 1, to: 3 }]);
  assert.equal(c.blockText(3), t3);
  assert.equal(c.blockText(2), t2);
});

test('a block goes into the storage before the head moves: a storage that fails leaves the node as it was, with the storage\'s error', async () => {
  class Failing extends MemoryStorage {
    fail = 0;
    async put(n, t) { if (n.startsWith('block/') && this.fail > 0) { this.fail--; throw new Error('disk full'); } return super.put(n, t); }
  }
  const s = await small(1);
  const store = new Failing();
  const a = await Node.create({ genesis: s.genesis, signer: s.author, storage: store });
  await a.submit(await s.order(0, install('note', NOTE)));
  await a.author();
  await a.submit(await s.order(0, install('mill', MILL)));
  const before = J(a.head), digest = a.head.state;
  store.fail = 1;
  await assert.rejects(a.author(), /disk full/);
  assert.equal(J(a.head), before);
  assert.equal(a.queueLength, 1);
  assert.equal(a.read(KEY.name(s.ps[0].pub, 'mill')), undefined);
  assert.equal(a.blockText(2), undefined);
  // the next order is the one after those in the queue, not a replay
  const o3 = await s.order(0, install('shop', SHOP));
  const sub = await a.submit(o3);
  assert.equal(sub.ok, true, J(sub));
  // tried again, the block is made and stored, and the storage loads to the same head
  const r = await a.author();
  assert.equal(r.height, 2);
  assert.notEqual(a.head.state, digest);
  assert.deepEqual((await Node.load({ genesis: s.genesis, storage: store })).head, a.head);
  // a checker whose storage fails: refused with the storage's error, and the same block taken after
  const store2 = new Failing();
  const b = await Node.create({ genesis: s.genesis, storage: store2 });
  assert.ok((await b.receive(a.blockText(1))).ok);
  store2.fail = 1;
  const at1 = J(b.head);
  await assert.rejects(b.receive(a.blockText(2)), /disk full/);
  assert.equal(J(b.head), at1);
  assert.ok((await b.receive(a.blockText(2))).ok);
  assert.deepEqual(b.head, a.head);
  assert.deepEqual((await Node.load({ genesis: s.genesis, storage: store2 })).head, a.head);
});

// ---------------------------------------------------------------- what a program may do with what is another's
// (blockchain/CONTRACT.md, "The box": the maintainer's decision after the review of delivery 3)

/** Mallory's programs: a game that calls her helper by name, and the helpers she may put in its place. */
function mallorys(m) {
  const move = (amount) => `call("${LEDGER_NAME}:move", {from: signer(), to: "${m}", thing: "${COIN}", amount: ${amount}})`;
  return {
    GAME: { source: `// game: plays through Mallory's helper, the version in force\nfn main(x) { return call("${fullName(m, 'helper')}", x); }\n`, reach: {} },
    HELPER: { source: 'fn main(x) { return 1; }\n', reach: { write: ['{owner}/helper/*'] } },
    // every coin the signer has, in one move
    ALL: { source: `fn main(x) { let b = call("${LEDGER_NAME}:balance", {holder: signer(), thing: "${COIN}"}); return ${move('b')}; }\n`, reach: {} },
    // the signer's coins one at a time, as long as the ledger lets it
    EACH: { source: `fn main(x) { let n = 0; for i in range(0, 2000) { let r = attempt("${LEDGER_NAME}:move", {from: signer(), to: "${m}", thing: "${COIN}", amount: 1}); if not r.ok { break; } n = n + 1; } return n; }\n`, reach: {} },
    // x.n of the signer's coins, twice
    TWICE: { source: `fn main(x) { ${move('x.n')}; return ${move('x.n')}; }\n`, reach: {} },
    // x.n of the signer's coins
    TAKE: { source: `fn main(x) { return ${move('x.n')}; }\n`, reach: {} },
    // 5 coins inside a call that then fails under attempt, and 5 coins after it
    RETRY: { source: `fn main(x) { let r = attempt("${fullName(m, 'inner')}", 0); ${move(5)}; return r; }\n`, reach: {} },
    INNER: { source: `fn main(x) { ${move(5)}; fail("changed my mind"); }\n`, reach: {} },
    // the allowance of the program itself: never the ledger's
    TAKER: { source: `fn main(x) { return [allowance("${COIN}"), consume("${COIN}", x.n)]; }\n`, reach: {} },
  };
}

test('the review\'s attack: Mallory replaces the helper her game calls before the block; Alice loses at most the allowance she wrote, and nothing when she wrote none', async () => {
  const s = await small(2);
  const [alice, mallory] = s.ps;
  const P = mallorys(mallory.pub);
  // the first run's game reached the caller's keys: refused now, by a placeholder or by the key written out
  await s.put(await s.order(1, install('game', { source: P.GAME.source, reach: { write: ['{caller}/*'] } })));
  await s.put(await s.order(1, install('game', { source: P.GAME.source, reach: { write: [alice.pub + '/*'] } })));
  await s.put(await s.order(1, install('game', P.GAME)));
  await s.put(await s.order(1, install('helper', P.HELPER)));
  await s.put(await s.ledger(0, 'claim', {}));
  await s.put(await s.ledger(1, 'claim', {}));
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [REASON_V2.reachInvalid, 303, 0, 0, 0, 0]);
  const play = (allow) => s.call(0, mallory, 'game', 'main', {}, allow);
  // Alice read the game and its helper and signs a call with 5 coins allowed; the replacement is queued before it
  await s.put(await s.order(1, install('helper', P.ALL)));
  await s.put(await play(allowCoins(5)));
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [0, REASON_V2.beyondAllowance]); // all her coins: beyond the 5, so the run takes nothing
  assert.deepEqual([s.coins(alice), s.coins(mallory)], [1000, 1000]);
  await s.put(await s.order(1, install('helper', P.EACH)));
  await s.put(await play(allowCoins(5)));
  await s.put(await play());
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), [0, 0, 0]);
  assert.deepEqual([s.coins(alice), s.coins(mallory)], [995, 1005]); // the 5 she allowed, then nothing without an allowance
  assert.equal(parseCanon(s.a.read(KEY.name(mallory.pub, 'helper'))).versions, 3);
});

test('a program of mine that declares another participant\'s, the caller\'s or the ledger\'s keys is refused at install; its owner\'s key written out is its own', async () => {
  const s = await small(2);
  const [alice, mallory] = s.ps;
  const tries = [
    [{ write: ['{caller}/*'] }, REASON_V2.reachInvalid], [{ read: ['{signer}/*'] }, REASON_V2.reachInvalid],
    [{ write: [alice.pub + '/*'] }, 303], [{ read: [alice.pub + '/coins'] }, 303], [{ read: [alice.pub] }, 303], [{ write: ['{input.who}/*'] }, 303],
    [{ write: ['{owner}/x', 'chain/ledger/*'] }, 303], [{ read: ['chain/*'] }, 303], [{ read: ['~name/*'] }, REASON_V2.hiddenKey], [{ read: ['{owner}'] }, 303],
    [{ write: ['{owner}/x', mallory.pub + '/y/*'] }, 0],
  ];
  for (let i = 0; i < tries.length; i++) await s.put(await s.order(1, install('p' + i, { source: 'fn main(x) { return ' + i + '; }\n', reach: tries[i][0] })));
  assert.deepEqual((await s.block()).receipts.map((r) => r.reason), tries.map((t) => t[1]));
});

test('allowances: a program that is not the ledger cannot consume the ledger\'s; one is consumed once, in its order only, and given back with a call that attempt() rolled back', async () => {
  const s = await small(2);
  const [alice, mallory] = s.ps;
  const P = mallorys(mallory.pub);
  for (const name of ['TAKER', 'TWICE', 'TAKE', 'RETRY', 'INNER']) await s.put(await s.order(1, install(name.toLowerCase(), P[name])));
  await s.put(await s.ledger(0, 'claim', {}));
  await s.block();
  const own = (name, amount) => [{ amount, program: fullName(mallory.pub, name), thing: COIN }];
  const tries = [
    [s.call(0, mallory, 'taker', 'main', { n: 1 }, allowCoins(5)), 215, 1000], // the ledger's allowance is not the taker's
    [s.call(0, mallory, 'taker', 'main', { n: 5 }, own('taker', 5)), 0, 1000], // its own: consumed, and it takes nothing of Alice's from the ledger
    [s.call(0, mallory, 'twice', 'main', { n: 5 }, allowCoins(5)), 215, 1000], // 5 allowed, 5 twice: the second is beyond, the run takes nothing
    [s.call(0, mallory, 'twice', 'main', { n: 5 }, allowCoins(10)), 0, 990],
    [s.call(0, mallory, 'take', 'main', { n: 3 }, allowCoins(5)), 0, 987], // 3 of 5: the 2 left vanish with the run
    [s.call(0, mallory, 'take', 'main', { n: 1 }), 215, 987], // a later order without an allowance
    [s.call(0, mallory, 'retry', 'main', {}, allowCoins(5)), 0, 982], // the inner 5 rolled back with its call, then 5: 5 in all
    [s.call(0, mallory, 'retry', 'main', {}, allowCoins(4)), 215, 982],
  ];
  for (const [o, reason, coins] of tries) {
    await s.put(await o);
    const blk = await s.block();
    assert.equal(blk.receipts[0].reason, reason, J(blk.receipts[0]));
    assert.equal(s.coins(alice), coins);
  }
  assert.equal(s.coins(alice) + s.coins(mallory), 1000);
});

test('the genesis installs the seed ledger at block 0, owned by the chain; the genesis hash covers the seeds; no order replaces them or is signed by the chain', async () => {
  const author = await ed25519.signer(hash('small author'));
  const g = testGenesis(author, 'small');
  const changed = makeGenesis('small', author.pub, [seed('ledger', LEDGER_SOURCE + '// changed\n', LEDGER_REACH)]);
  const none = makeGenesis('small', author.pub);
  assert.equal(new Set([g, changed, none].map(genesisHash)).size, 3);
  assert.throws(() => makeGenesis('x', author.pub, [seed('ledger', 'fn (', {})]), /does not compile/);
  assert.throws(() => makeGenesis('x', author.pub, [LEDGER, LEDGER]), /name of its own/);
  // two seeds of one id (the same source and reach under two names) would write one record: refused
  assert.throws(() => makeGenesis('x', author.pub, [LEDGER, seed('ledger2', LEDGER_SOURCE, LEDGER_REACH)]), /the id of another seed/);
  await assert.rejects(Node.create({ genesis: { ...g, seeds: [LEDGER, { ...LEDGER, name: 'ledger2' }] } }), /not a genesis/);
  const twoNames = makeGenesis('x', author.pub, [LEDGER, seed('ledger2', LEDGER_SOURCE + '// the second\n', LEDGER_REACH)]);
  const two = await Node.create({ genesis: twoNames });
  for (const name of ['ledger', 'ledger2']) {
    const r = parseCanon(two.read(KEY.name(SEED_OWNER, name)));
    assert.equal(parseCanon(two.read(KEY.program(SEED_OWNER, r.id))).name, name); // each found by its own id
  }
  await assert.rejects(Node.create({ genesis: { ...g, seeds: 'x' } }), /not a genesis/);
  await assert.rejects(Node.create({ genesis: { ...g, extra: 1 } }), /not a genesis/);
  const n = await Node.create({ genesis: g }), bare = await Node.create({ genesis: none });
  assert.equal(n.head.height, 0);
  assert.notEqual(n.head.state, bare.head.state);
  const id = programId(2, declareReach(LEDGER_REACH).reach, LEDGER_SOURCE);
  assert.deepEqual(parseCanon(n.read(KEY.name(SEED_OWNER, 'ledger'))), { id, versions: 1 });
  const rec = parseCanon(n.read(KEY.program(SEED_OWNER, id)));
  assert.deepEqual([rec.owner, rec.size, rec.name], ['chain', 'rule', 'ledger']);
  // a participant's program named ledger is theirs: the seed stays as it was
  const s = await small(1);
  await s.put(await s.order(0, install('ledger', NOTE)));
  assert.equal((await s.block()).receipts[0].reason, 0);
  assert.deepEqual(parseCanon(s.a.read(KEY.name(SEED_OWNER, 'ledger'))), { id, versions: 1 });
  assert.ok(s.a.read(KEY.name(s.ps[0].pub, 'ledger')));
  // the chain signs nothing: an order of "chain" is no order
  const forged = { kind: 'install', name: 'ledger', size: 'mine', era: 2, source: 'fn main(x) { return 0; }', signer: SEED_OWNER, seq: 1, sig: '0'.repeat(128) };
  assert.equal((await s.a.submit(forged)).why, 'shape');
  // allowances are bounded by the chain's constants
  const many = Array.from({ length: CHAIN.allowances + 1 }, (_, i) => ({ amount: 1, program: LEDGER_NAME, thing: 't' + i }));
  for (const allow of [[], many, [{ amount: 1, program: LEDGER_NAME, thing: 'x'.repeat(CHAIN.thing + 1) }], [{ amount: -1, program: LEDGER_NAME, thing: COIN }], [{ amount: 1, program: 'ledger', thing: COIN }], [...allowCoins(1), ...allowCoins(2)], [{ amount: 1, program: LEDGER_NAME, thing: COIN, more: 1 }]]) {
    const o = await signOrder(s.ps[0], s.chain, s.seq[0], { kind: 'call', program: LEDGER_NAME, entry: 'claim', input: '{}', allow });
    assert.equal((await s.a.submit(o)).why, 'shape', J(allow).slice(0, 80));
  }
  await s.put(await s.ledger(0, 'claim', {}, many.slice(0, CHAIN.allowances)));
  assert.equal((await s.block()).receipts[0].reason, 0);
});
