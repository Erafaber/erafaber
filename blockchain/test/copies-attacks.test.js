// Attacks on a rule with copies, on a chain of version 7 (blockchain/CONTRACT.md row 9b2): a copy's name taken or imitated;
// an owner that would change the text of its copy; a participant that would close another's links or spend what is another's
// of a budget; strangers whose refused orders come first; and a block's work that would grow with the number of copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519, hash } from '../src/crypto.js';
import { CHAIN_REASON as R, chainParams, genesisShape, makeGenesis, orderShape, runOrder, signOrder } from '../src/chain.js';
import { REASON_V2, ENDING } from '../src/box.js';
import { faberSeed } from '../src/faber.js';
import { Registry, copyName, homeName, parseName, seed } from '../src/registry.js';
import { Meter, ownerOf } from '../src/groups.js';
import { StateStore } from '../src/state-store.js';
import { blockStart } from '../src/rules.js';
import { settle } from '../src/messages.js';
import { HAND, mine6, rule6, thing6 } from './link-programs.js';
import { yes } from './rules-scenario.js';
import { Apart } from './apart.js';
import { LAND, RULE, copyBench, landWith, seedOf } from './copy-programs.js';

const J = (v) => JSON.stringify(v);
const good = async (B) => { const b = await B.block(); assert.ok(b.endings.every((r) => r === ENDING.ok), 'block ' + b.height + ': ' + b.endings + '; ' + b.reasons); return b; };
const ONE = { name: 'one', source: 'entry fn turn(x) { write(join([self(), "/t"], ""), height()); return 0; }\nfn main(x) { return 0; }\n', reach: { read: ['*'], write: ['{self}/*'] } };

test('nobody takes or imitates a copy\'s name: no install, thing, rule, seed, home only thing or allowance has one; a name of that form that is no copy is no program for an order (304), a call (211), a message (363) or an ask (370)', async () => {
  const B = await copyBench(ed25519, { people: 3, count: 2, seeds: [seedOf(LAND), seedOf(ONE)] }), me = B.pub(0), other = B.pub(1);
  // to install or propose under such a name
  for (const f of [mine6('land.' + me, ONE), mine6(B.land(0), ONE), thing6({ ...ONE, name: 'land.' + me }), rule6({ ...ONE, name: 'land.' + me }), rule6({ ...ONE, name: B.land(0) })]) await B.order(B.p(0), f);
  await B.order(B.p(0), mine6('a', { ...ONE, reach: { write: [B.land(0) + '/*'] } }));
  await B.order(B.p(0), mine6('a', { ...ONE, reach: { write: [RULE + '/*'] } }));
  await B.order(B.p(0), mine6('hand', HAND));
  await B.order(B.p(1), mine6('land', { ...LAND, copies: undefined })); // the same text, as a program of p1's: another name
  let b = await B.block();
  assert.deepEqual(b.reasons, [R.badName, R.badName, R.badName, R.notActive, R.notActive, R.writesOthers, R.writesOthers, 0, 0]);
  await B.order(B.p(0), rule6({ ...ONE, name: 'land.' + me }));
  assert.deepEqual((await B.block()).reasons, [R.badName]);
  // copies is a rule's and a seed's word, never with every, and of chain version 7
  const signed = { signer: me, seq: 1, sig: 'a'.repeat(128) }, shape = (f, v = 7) => orderShape({ ...f, ...signed }, v, true);
  assert.equal(shape(rule6(LAND)), '');
  for (const f of [mine6('land', LAND), thing6(LAND), rule6(LAND, true), rule6({ ...LAND, copies: 1 }), { ...rule6(LAND), copies: false }]) assert.notEqual(shape(f), '', J(f).slice(-60));
  for (const v of [2, 5, 6]) assert.notEqual(shape(rule6(LAND), v), '');
  const genesis = (seeds, chain = 7) => genesisShape({ ...makeGenesis('x', me, [faberSeed(6)], { chain, day: 2, charter: 'x' }), seeds: [faberSeed(6), ...seeds] });
  assert.equal(genesis([seedOf(LAND)]), '');
  assert.throws(() => makeGenesis('x', me, [seedOf(LAND)], { chain: 6, day: 2, charter: 'x' }), /seed program/);
  for (const s of [{ ...seedOf(ONE), name: 'land.' + me }, { ...seedOf(LAND), every: true }, { ...seedOf(LAND), copies: false }, { ...seedOf(LAND), era: 5 }]) assert.notEqual(genesis([s]), '', J(Object.keys(s)));
  assert.notEqual(genesis([seedOf(LAND)], 6), '');
  assert.notEqual(genesisShape({ ...makeGenesis('x', me, [], { chain: 7, day: 2, charter: 'x' }), seeds: [{ ...faberSeed(6), copies: true }] }), '', 'chain.faber has no copies');
  // names of that form that are no copy
  const upper = RULE + '.' + me.toUpperCase(), bad = [RULE + '.' + me.slice(1), upper === B.land(0) ? RULE + '.' + 'A'.repeat(64) : upper, RULE + '.' + 'f'.repeat(64), B.land(0) + '.x', RULE + '.', 'chain.one.' + me, 'chain.none.' + me, 'chain.faber.' + me, 'thing.land.' + me];
  const allow = (program, v = 7) => shape({ kind: 'call', program: RULE, input: '0', allow: [{ amount: 1, program, thing: 'wood' }] }, v), close = (w, v = 7) => shape({ kind: 'unlink', name: RULE, with: w }, v);
  assert.deepEqual([allow(B.land(1)), close(B.land(1))], ['', '']);
  for (const [i, x] of bad.entries()) {
    if (![5, 6, 7].includes(i)) { assert.notEqual(allow(x), '', x); assert.notEqual(close(x), '', x); } // the form alone is not the registry's word
    await B.order(B.p(0), { kind: 'call', program: x, entry: 'turn', input: '0' });
    await B.order(B.p(0), { kind: 'call', program: B.name(0, 'hand'), entry: 'go', input: J([[x + ':turn', 0]]) });
  }
  for (const v of [5, 6]) assert.notEqual(allow(B.land(1), v), '', 'before version 7 no program has such a name');
  assert.notEqual(shape({ ...rule6(LAND), depends: [B.land(0)] }), '');
  assert.notEqual(shape({ kind: 'review', program: B.land(0) }), '');
  b = await B.block();
  assert.deepEqual(b.reasons, bad.flatMap(() => [R.noName, 0]));
  await B.order(B.p(0), mine6('says', { source: 'entry fn go(x) { let out = []; for n in x { let r = attempt(join([n, ":turn"], ""), 0); if r.ok { push(out, 0); } else { push(out, r.reason); } } write(join([self(), "/said"], ""), out); return 0; }\nentry fn send_all(x) { for n in x { send(n, 1, null); link(n); } return 0; }\nfn main(x) { return 0; }\n', reach: { write: ['{self}/*'] } }));
  await B.call(0, B.name(0, 'says'), 'go', bad); await B.call(0, B.name(0, 'says'), 'send_all', bad);
  b = await good(B);
  assert.deepEqual(B.json(B.name(0, 'says') + '/said'), bad.map(() => REASON_V2.noProgram));
  assert.deepEqual(b.block.messages.refused.map((x) => [x.to, x.reason]), bad.map((x) => [x, R.noInbox]));
  assert.deepEqual(B.linksOf(b).refused.map((x) => [x.to, x.reason]), bad.map((x) => [x, R.noLinks]));
  // p1's program of the same text and p1 itself are not taken for a land: the text looks at the name the chain gives
  await B.call(1, B.name(1, 'land'), 'turn', null);
  await B.call(1, B.land(0), 'given', 5);
  assert.deepEqual((await B.block()).reasons, [REASON_V2.failed, REASON_V2.failed]);
  assert.deepEqual([(await B.a.versions(B.land(1))).length, await B.a.versions('chain.one.' + other), B.at(0)], [1, null, null]);
  assert.deepEqual(B.checks, []);
});

test('no key of one program is under the name of another: a rule, rules of like names, copies, a participant\'s, a thing, a thing home only', async () => {
  const pubs = []; for (const s of ['1', '2']) pubs.push((await ed25519.signer(hash('keys ' + s))).pub);
  const rules = ['land', 'lan', 'land2', 'land-', pubs[0]], names = [];
  for (const r of rules) { names.push('chain.' + r, 'thing.' + r, ...pubs.flatMap((p) => [copyName(r, p), p + '.' + r, homeName(p, r)])); }
  assert.equal(new Set(names).size, names.length, 'no two are one');
  for (const a of names) {
    for (const b of names) if (a !== b) assert.ok(!(b + '/x').startsWith(a + '/'), a + ' reaches ' + b);
    const n = parseName(a, true);
    assert.deepEqual(n === null ? null : n.copy === undefined ? n.owner + '.' + n.name : copyName(n.name, n.copy), a.startsWith('home.') ? null : a);
    assert.equal(parseName(a) === null, a.startsWith('home.') || (n !== null && n.copy !== undefined), 'and no older chain reads a copy\'s name');
  }
  assert.deepEqual([copyName('land', pubs[0]), RULE, pubs[1] + '.land', 'thing.land', homeName(pubs[1], 'land')].map(ownerOf), [pubs[0], null, pubs[1], null, pubs[1]]);
});

test('the owner of a copy has the first lane of its budget and closes its links, and no more: it installs, retires, pins and proposes nothing for its copy alone; another participant is a stranger', { timeout: 60000 }, async () => {
  const B = await copyBench(ed25519, { people: 5, count: 2 }), l = (i) => B.land(i);
  for (const i of [0, 1, 2, 3, 4]) await B.turn(i);
  await good(B);
  await B.join(0, 1);
  await good(B); await good(B);
  const first = (await B.a.versions(RULE))[0].id, TEXT = landWith([['wood: 2}', 'wood: 1000}']]);
  for (const name of [RULE, l(0)]) { await B.order(B.p(0), { kind: 'retire', name, version: 1 }); await B.order(B.p(0), mine6(name, { ...TEXT, copies: undefined })); }
  await B.order(B.p(2), { kind: 'unlink', name: RULE, with: l(0) });
  await B.order(B.p(2), { kind: 'unlink', name: l(0), with: l(1) });
  await B.order(B.p(2), { kind: 'unlink', name: 'land', with: l(1) });
  await B.order(B.p(2), { kind: 'unlink', name: 'chain.none', with: l(1) });
  await B.order(B.p(2), { kind: 'unlink', name: 'chain.faber', with: l(1) });
  await B.order(B.p(0), rule6({ ...LAND, source: LAND.source + '// a rule of one program\n', copies: undefined }));
  await B.order(B.p(0), rule6(TEXT)); // it may propose, as anyone: for every copy, and all vote
  let b = await B.block();
  assert.deepEqual(b.reasons, [R.badName, R.badName, R.badName, R.badName, R.nothingToClose, R.badName, R.noName, R.noName, R.noName, R.copiesDiffer, 0]);
  assert.equal((await B.a.link(l(0), l(1))).state, 'stands');
  for (const i of [0, 1, 2, 3, 4]) await B.order(B.p(i), yes(1));
  await good(B);
  await good(B); await good(B);
  // the version replaced is retired for its owner too, by id and by number
  await B.order(B.p(0), { kind: 'call', program: l(0), id: first, entry: 'turn', input: 'null' });
  await B.order(B.p(0), mine6('hand', HAND));
  await B.turn(0);
  await B.call(0, B.name(0, 'hand'), 'go', [[l(0) + '@1:turn', null]]);
  b = await B.block();
  assert.deepEqual([b.reasons, B.at(0).wood], [[REASON_V2.retired, 0, 0, 0], 1002]);
  // the lanes: a copy's owner and its partner's are of the house, others are not; the rule itself has no owner
  const state = StateStore.fromPairs(JSON.parse(B.a.snapshotText()).pairs), meter = new Meter(state, chainParams(B.genesis)), lane = (name, i) => meter.laneOf(meter.of(name), B.pub(i));
  assert.deepEqual([lane(l(0), 0), lane(l(0), 1), lane(l(0), 2), lane(l(2), 2), lane(l(2), 0), lane(l(3), 2)], [null, null, 'others', null, 'others', 'others']);
  assert.deepEqual([lane(RULE, 0), meter.of(l(0)).whole, meter.of(l(2)).whole], [null, 1000000, 500000]);
  // the owner of the side that was asked closes it
  await B.order(B.p(1), { kind: 'unlink', name: RULE, with: l(0) });
  await good(B);
  assert.equal((await B.a.link(l(0), l(1))).state, 'none');
  assert.deepEqual(B.checks, []);
});

/** The text of the probe of 2026-12-22 (NOTES.md): one land, whose owner's node gives it its turn; the turn is real work. */
const WORKER = (owner) => ({
  name: 'worker',
  source: `fn key(k) { return join([self(), "/", k], ""); }
entry fn turn(n) { if caller() != ${owner} { fail("only its owner"); } let i = 0; while i < n { i = i + 1; } write(key("t"), i); return i; }
fn main(x) { return 0; }
`,
  reach: { read: ['*'], write: ['{self}/*'] },
});

test('five strangers whose orders a copy refuses, each with a long input and each first, take no turn from its owner: 12 of 12 (of one program of the chain they take turns)', { timeout: 60000 }, async () => {
  const junk = Array.from({ length: 20000 }, () => 1), taken = [];
  for (const copies of [true, false]) {
    const me = (await copyBench(ed25519, { people: 6, count: 1 })).pub(0);
    const p = { ...WORKER(copies ? 'slice(self(), len(self()) - 64, len(self()))' : J(me)), ...(copies ? { copies: true } : {}) };
    const B = await copyBench(ed25519, { people: 6, count: 1, seeds: [seedOf(p)] }), P = copies ? copyName('worker', me) : 'chain.worker';
    let turns = 0;
    for (let h = 0; h < 12; h++) {
      for (let s = 1; s <= 5; s++) await B.call(s, P, 'turn', junk);
      await B.call(0, P, 'turn', 60000);
      const { block } = await B.block();
      block.orders.forEach((o, i) => { if (o.signer === me && block.receipts[i].ending === ENDING.ok) turns++; });
    }
    taken.push(turns);
  }
  assert.equal(taken[0], 12);
  assert.ok(taken[1] < 12, 'the attack is real: ' + taken[1] + ' of 12');
  console.log(`five strangers send junk: a copy's owner takes ${taken[0]} turns of 12, the player of a land that is one program of the chain ${taken[1]}`);
});

test('a stranger who asks for the turn first, with less than it needs, changes nothing, and the owner\'s turn of the same block goes on; two turns asked in one block are one', { timeout: 60000 }, async () => {
  // a land that anyone may wake, and whose turn is more than the quarter of its budget strangers have
  const OPEN = landWith([['  if not mayWake(caller()) { fail("a stranger wakes no land"); }\n', ''], ['  let r = rates();', '  let i = 0; while i < 70000 { i = i + 1; }\n  let r = rates();']]);
  const B = await copyBench(ed25519, { people: 3, count: 2, seeds: [seedOf(OPEN)] }), none = JSON.parse(B.a.snapshotText()).pairs;
  let first = null;
  for (let h = 1; h <= 6; h++) {
    await B.turn(1, 0); await B.turn(0); await B.turn(0);
    const { block } = await B.block();
    assert.deepEqual(block.orders.map((o, i) => [o.signer, block.receipts[i].ending]).filter(([s]) => s === B.pub(0)).map((x) => x[1]), [0, 0], 'block ' + h);
    assert.deepEqual([B.at(0).turns, B.at(0).wood], [h, 2 * h]);
    if (first === null) first = block;
  }
  // an author that takes the stranger's order all the same, before the owner's: it ends for want of fuel, and changes nothing
  const mine = first.orders.filter((o) => o.signer === B.pub(0)), C = await copyBench(ed25519, { people: 3, count: 1, seeds: [seedOf(OPEN)] }), strange = await signOrder(C.p(1), C.gh, 1, { kind: 'call', program: C.land(0), entry: 'turn', input: 'null' });
  const apart = new Apart(C.genesis), read = (r) => JSON.parse(r.read(C.land(0) + '/land'));
  const alone = apart.whole(none, 1, [strange]), all = apart.whole(none, 1, [strange, ...mine]);
  assert.deepEqual([alone.receipts.map((r) => r.ending), alone.read(C.land(0) + '/land')], [[ENDING.outOfFuel], undefined]);
  assert.deepEqual([all.receipts.map((r) => r.ending), read(all).turns], [[ENDING.outOfFuel, 0, 0], 1]);
  assert.deepEqual(B.checks, []);
});

const TURN_WORK = (n) => ['  let r = rates();', `  let i = 0; while i < ${n} { i = i + 1; }\n  let r = rates();`];

test('a land links only with those its owner named: one that asks uninvited is refused, wakes nobody and spends nothing of its budget, 12 turns of 12 (were it let in, it would take turns); dropped, a mate does not come back', { timeout: 60000 }, async () => {
  const junk = { junk: Array.from({ length: 370000 }, () => 1) }, taken = [];
  for (const open of [false, true]) {
    const p = landWith([TURN_WORK(20000), ...(open ? [['among(mates(), x.from)', 'isLand(x.from)']] : [])]);
    const B = await copyBench(ed25519, { people: 3, count: 1, seeds: [seedOf(p)] }), [V, A, C] = [0, 1, 2], l = (i) => B.land(i), end = async (i, j) => (await B.a.link(l(i), l(j))).state;
    await B.go(A, { link: [l(V), l(C)] });
    // the rule for links called by an order, with whatever it says, writes nothing
    for (const from of [l(A), l(V)]) await B.call(A, l(V), 'let_in', { brings: 1, from, room: 9, size: 1 });
    await good(B); await good(B);
    assert.deepEqual([await end(A, V), B.json(l(V) + '/mates')], [open ? 'stands' : 'none', null]);
    // C sleeps: the turn of A, linked or not, is not its own unless it was let in
    await B.turn(A); await good(B);
    assert.equal(B.at(C) === null, !open);
    let turns = 0;
    for (let h = 0; h < 12; h++) {
      const was = B.at(V)?.turns ?? 0;
      await B.call(A, l(A), 'go', junk); await B.turn(V);
      await B.block();
      if ((B.at(V)?.turns ?? 0) > was) turns++;
    }
    taken.push(turns);
    if (open) continue;
    // named, it is let in, however often it asks its name is there once; dropped, it is a stranger again
    for (let n = 0; n < 3; n++) {
      await B.go(V, { mate: [l(A), l(A)] }); await B.go(A, { link: [l(V)] });
      await B.block(); await B.block(); await B.block();
      assert.deepEqual([await end(A, V), B.json(l(V) + '/mates')], ['stands', [l(A)]], 'time ' + n);
      await B.go(V, { unlink: [l(A)] });
      await good(B);
      assert.deepEqual([await end(A, V), B.json(l(V) + '/mates')], ['none', []]);
    }
    await B.go(A, { link: [l(V)] });
    await good(B); await good(B);
    assert.equal(await end(A, V), 'none');
  }
  assert.equal(taken[0], 12);
  assert.ok(taken[1] < 12, 'the attack is real: ' + taken[1] + ' of 12');
  console.log(`a land that asks for a link and burns fuel: uninvited the other has ${taken[0]} turns of 12, let in ${taken[1]}`);
});

test('lands whose turns do not all fit in the budget of their group: a turn gives a mate\'s only while a whole one fits, so no order ends for want of fuel and every land goes on', { timeout: 60000 }, async (t) => {
  const B = await copyBench(ed25519, { people: 4, count: 1, seeds: [seedOf(landWith([TURN_WORK(190000)]))] }), all = [0, 1, 2, 3], BLOCKS = 12;
  for (const i of all) await B.turn(i);
  const alone = (await good(B)).block.receipts.map((r) => r.fuel);
  assert.ok(alone.every((f) => f > 375000 && f < 500000), 'each fits alone: ' + alone);
  for (const [i, j] of [[0, 1], [2, 1], [3, 2]]) await B.join(i, j);
  await good(B); await good(B);
  assert.equal((await B.a.links(B.land(0))).group.length, 4);
  const from = all.map((i) => B.at(i).turns), ends = [];
  for (let h = 0; h < BLOCKS; h++) { for (const i of all) await B.turn(i); ends.push(...(await B.block()).endings); }
  const got = all.map((i) => B.at(i).turns - from[i]);
  t.diagnostic('turns of ' + BLOCKS + ', by land: ' + got + '; the group\'s budget holds three a block');
  assert.ok(ends.length > 0 && ends.every((e) => e === ENDING.ok), ends.join());
  assert.ok(got.every((n) => n >= BLOCKS / 4) && got.reduce((a, b) => a + b) > 2 * BLOCKS, 'slower, none stopped: ' + got.join());
});

test('a call, a message and an ask to a copy of one who never acted cost their sender what they cost to any other, and leave nothing but what waits, paid for; a refused call leaves nothing', async () => {
  const B = await copyBench(ed25519, { people: 5, count: 2 }), l = (i) => B.land(i), nobody = l(4);
  for (const i of [0, 1, 2]) await B.turn(i);
  await good(B);
  const about = (name) => JSON.parse(B.a.snapshotText()).pairs.filter(([k, v]) => k.includes(name) || v.includes(name)).map(([k]) => k);
  const run = async (i, x) => { await B.go(i, x); const b = await good(B); return b.block.receipts[0].fuel; };
  const fuel = [];
  for (const [i, to] of [[1, l(2)], [0, nobody]]) fuel.push([await run(i, { send: [[to, 1]] }), await run(i, { link: [to] })]);
  assert.deepEqual(fuel[0], fuel[1], 'a message and an ask');
  const { block } = await good(B);
  assert.deepEqual([block.links.answers.map((x) => [x.from, x.to, x.reason]), B.json(nobody + '/told/' + l(0))], [[[l(0), nobody, R.linkRefused]], 2], 'it applied the message, and its own rule answered the ask: it is as any copy, whose owner named nobody');
  const never = RULE + '.' + (await ed25519.signer(hash('never acted'))).pub;
  await B.call(1, never, 'turn', null);
  assert.deepEqual([(await B.block()).reasons, about(never)], [[REASON_V2.failed], []]);
  assert.deepEqual([await B.a.messages(never), (await B.a.links(never)).group, await B.view(never, 'look')], [{ count: 0, first: [] }, [never], { colour: 'green', land: { at: 0, food: 100, turns: 0, wood: 0 } }]);
  assert.deepEqual(B.checks, []);
});

test('what a block does for a new version of the rule, and for one turn, does not grow with the copies: the same keys read with 10 and with 1,000', { timeout: 60000 }, async (t) => {
  const B = await copyBench(ed25519, { people: 4, count: 1 }), l = (i) => B.land(i), P = chainParams(B.genesis);
  for (const i of [0, 1, 2, 3]) await B.turn(i);
  await good(B);
  await B.join(0, 1);
  await B.order(B.p(3), rule6(landWith([['wood: 2}', 'wood: 3}']])));
  await good(B);
  for (const i of [0, 1, 2, 3]) await B.order(B.p(i), yes(1));
  await good(B);
  await B.turn(0); await B.go(0, { send: [[l(2), 1]] });
  await good(B);
  // the state before the block in which the version comes into force: more copies as l0 and l1 are, linked two by two
  const pairs = JSON.parse(B.a.snapshotText()).pairs, mine = pairs.filter(([k]) => (k.includes(l(0)) || k.includes(l(1))) && !k.includes(l(2)) && !k.startsWith('~out/') && !k.startsWith('~sent/'));
  assert.ok(mine.some(([k]) => k.startsWith('~live/')) && mine.some(([k]) => k.startsWith(l(1) + '/')));
  const h = B.a.head.height + 1, orders = [], reads = [];
  await B.turn(0);
  { const r = await B.a.author(); orders.push(...JSON.parse(r.text).orders); }
  for (const copies of [10, 1000]) {
    const all = new Map(pairs), [lo, hi] = B.pub(0) < B.pub(1) ? [B.pub(0), B.pub(1)] : [B.pub(1), B.pub(0)];
    for (let n = 0; n < (copies - 4) / 2; n++) {
      const [x, y] = [hash('copy a ' + n), hash('copy b ' + n)].sort(), as = (s) => s.replaceAll(lo, '<lo>').replaceAll(hi, '<hi>').replaceAll('<lo>', x).replaceAll('<hi>', y);
      for (const [k, v] of mine) all.set(as(k), as(v));
    }
    const state = StateStore.fromPairs([...all].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    state.keepPrevious();
    let read = 0;
    for (const s of [state, state.previous]) {
      const get = s.get.bind(s), scan = s.scan.bind(s);
      s.get = (k) => { read++; return get(k); };
      s.scan = (...a) => { const out = scan(...a); read += 1 + out.length; return out; };
    }
    const registry = new Registry(state, P.eras, { faber: P.faber, copies: P.copies });
    state.begin();
    const start = blockStart(state, registry, P, h), at = [read];
    for (const o of orders) { const r = runOrder(state, registry, o, { height: h, params: P, active: start.active, meter: start.meter }); assert.equal(r.receipt.ending, 0); state.apply(r.writes); r.take(); if (r.messages) start.mail.outbox.push(...r.messages); }
    at.push(read);
    settle(state, registry, h, start.mail);
    at.push(read);
    assert.equal(JSON.parse(state.get(l(0) + '/land')).wood, 7, 'the new version ran');
    assert.equal([...all.keys()].filter((k) => k.startsWith(RULE + '.') && k.endsWith('/land')).length, copies);
    reads.push(at);
  }
  assert.deepEqual(reads[0], reads[1]);
  t.diagnostic('keys read by the start of the block, then with one turn of two linked copies, then with its end: ' + J(reads[1]));
});
