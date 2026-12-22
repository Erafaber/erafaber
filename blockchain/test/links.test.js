// The proof of row 9b on a chain (blockchain/CONTRACT.md, "The World in groups of programs"; src/links.js, src/groups.js):
// the recorded scenario of links-scenario.js, its head in links-head.json; Era version 6 alone and what a declaration may
// say; a link in both directions, re-entry, which version runs, a program replaced, retired or home only, allowances;
// slots; the ceiling of programs on graphs that try to pass it; the checker's stranger. The budget is in
// links-budget.test.js, the attacks in links-attacks.test.js, groups run apart in links-population.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ed25519, hash } from '../src/crypto.js';
import { canon } from '../src/canon.js';
import { makeGenesis, genesisShape, orderShape, signOrder, CHAIN_REASON as R } from '../src/chain.js';
import { REASON_V2 } from '../src/box.js';
import { GROUPS, LINKS } from '../src/limits.js';
import { StateStore } from '../src/state-store.js';
import { faberSeed } from '../src/faber.js';
import { Registry, KEY, programId, seed } from '../src/registry.js';
import { linksScenario } from './links-scenario.js';
import { MEMBER, POST, HAND, linkBench, mine6, thing6, rule6 } from './link-programs.js';
import { Apart, groupsOf } from './apart.js';
import { settleLinks } from '../src/links.js';
import { lcg } from './samples.js';

const J = (v) => JSON.stringify(v);
const quiet = async (B, n) => { let b; for (let i = 0; i < n; i++) b = await B.block(); return b; };
const good = async (B) => { const b = await B.block(); assert.ok(b.reasons.every((r) => r === 0), 'block ' + b.height + ': ' + b.reasons); return b; };
/** Members m of p0 .. p(n-1), in their places, with what each asks of whom: [[i, [j, ...]], ...]; the links stand when it returns. */
async function joined(B, n, asks = []) {
  for (let i = 0; i < n; i++) await B.install(i);
  await good(B);
  for (const [i, list] of asks) await B.ask(i, list.map((j) => B.name(j)));
  await good(B);
  const b = await good(B);
  assert.equal(B.linksOf(b).stand.length, asks.reduce((s, a) => s + a[1].length, 0));
}

test('the recorded scenario: asks let in and refused, a chain of calls along links, a call refused that goes as a message, closes, disuse, a wait for room, a budget, slots; three nodes agree on every block, late ones reach the same head; its head is the recorded one', { timeout: 60000 }, async () => {
  const r = await linksScenario(ed25519);
  assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.what + ': got ' + J(c.got) + ', want ' + J(c.want)), []);
  assert.ok(r.checks.length >= 26, r.checks.length + ' checks');
  const record = JSON.parse(fs.readFileSync(new URL('./links-head.json', import.meta.url), 'utf8'));
  assert.deepEqual([r.head.height, r.head.hash, r.head.state, hash(r.heads.join('\n'))], [record.height, record.hash, record.state, record.heads], 'the recorded head (links-record.mjs)');
});

test('chain version 6: programs of Era version 6 alone, seeds too (306); what a declaration of links and of slots may not say; the budgets of a genesis', async () => {
  const B = await linkBench(ed25519, { people: 2, count: 2 });
  const TAKE = 'entry fn take(x) { return true; }\nview fn see(x) { return 1; }\nfn main(x) { return 0; }\n', reach = { read: ['*'], write: ['{self}/*'] }, links = { entry: 'take', fuel: 200 };
  const slot = (write, read = []) => ({ source: TAKE, reach, entries: { take: { read, write } } });
  const bad = [
    ...[1, 2, 3, 4, 5].map((era) => [{ ...mine6('a', { source: TAKE, reach: {} }), era }, R.eraUnknown]),
    [mine6('a', { source: TAKE, reach, links: { ...links, entry: 'none' } }), R.badLinks], [mine6('a', { source: TAKE, reach, links: { ...links, entry: 'see' } }), R.badLinks],
    [mine6('a', { source: TAKE, reach, links: { ...links, fuel: 0 } }), R.badLinks], [mine6('a', { source: TAKE, reach, links: { ...links, fuel: LINKS.most + 1 } }), R.badLinks],
    [mine6('a', slot(['{self}/box/{slot}/*', '{self}/all'])), R.badSlots], [mine6('a', slot(['{self}/box/{slot}/*', '{self}/box/in/{slot}/*'])), R.badSlots],
    [mine6('a', slot([1, 2, 3, 4, 5].map((n) => '{self}/b' + n + '/{slot}/*'))), R.badSlots],
    [mine6('a', { source: TAKE, reach: { write: ['{self}/box/{slot}/*'] } }), REASON_V2.reachInvalid],
    [mine6('a', slot(['box/{slot}/*'])), REASON_V2.reachInvalid],
  ];
  const got = [];
  for (const [f] of bad) await B.order(B.p(0), f);
  got.push(...(await B.block()).reasons);
  assert.deepEqual(got.map((r, i) => [i, r]), bad.map(([, r], i) => [i, r]));
  const genesis = (seeds, opts) => makeGenesis('x', B.pub(0), [faberSeed(6), ...seeds], { chain: 6, day: 2, charter: 'x', ...opts });
  assert.equal(genesisShape(genesis([seed('a', TAKE, reach, 6, { links })])), '');
  assert.notEqual(genesisShape({ ...genesis([]), seeds: [{ ...faberSeed(5) }] }), '');
  for (const opts of [{ programFuel: 1000 }, { groupFuel: 400000 }, { programFuel: 600000, groupFuel: 500000 }]) assert.throws(() => { const why = genesisShape(genesis([], opts)); if (why) throw new Error(why); }, J(opts));
  assert.throws(() => makeGenesis('x', B.pub(0), [faberSeed(5)], { chain: 5, day: 2, charter: 'x', programFuel: 600000 }), /version 6/);
  // the order that closes: its shape, and on no older chain
  const o = { kind: 'unlink', signer: B.pub(0), seq: 1, name: 'a', with: B.pub(1) + '.b', sig: 'a'.repeat(128) };
  assert.equal(orderShape(o, 6, true), '');
  assert.notEqual(orderShape(o, 5, true), '');
  for (const x of [{ name: 1 }, { with: 'b' }, { with: B.pub(1) + '.b@1' }, { more: 1 }]) assert.notEqual(orderShape({ ...o, ...x }, 6, true), '', J(x));
});

test('one link serves calls in both directions; a program that runs is not entered again (212); an ask can be withdrawn; who asked and who was asked close with the same right', async () => {
  const B = await linkBench(ed25519, { people: 6, count: 2 }), m = (i) => B.name(i), sum = (i, j) => B.json(m(i) + '/sum/' + (typeof j === 'number' ? m(j) : j));
  await joined(B, 6, [[0, [1]], [2, [3]], [4, [5]]]);
  await B.call(0, m(0), 'add', { n: 1, on: [m(1)] });
  await B.call(1, m(1), 'add', { n: 10, on: [m(0)] });
  await B.call(2, m(2), 'add', { n: 1, on: [m(3), m(2)] });
  await good(B);
  assert.deepEqual([sum(1, 0), sum(0, 1)], [1, 10], 'both ways');
  assert.deepEqual([sum(3, 2), sum(2, 3), (await B.a.sent(m(3), 1)) === null], [1, null, true], 'm3 could not go back into m2, and 212 is no reason to send');
  // both ask each other in one block: one ask waits, the other is refused; the one that waits is withdrawn
  await B.ask(1, [m(2)]);
  await B.ask(2, [m(1)]);
  let b = await good(B);
  assert.deepEqual(B.linksOf(b).refused.map((x) => x.reason), [R.linkedAlready]);
  const first = m(1) < m(2) ? 1 : 2;
  await B.call(first, m(first), 'close', m(3 - first));
  b = await good(B);
  // its rule was asked at the start of this very block: the link is closed as it would have begun to stand
  assert.deepEqual([B.linksOf(b).stand, B.linksOf(b).closed.length, await B.state(1, 2)], [[], 1, 'none']);
  await B.ask(first, [m(3 - first)]);
  await B.call(first, m(first), 'close', m(3 - first));
  b = await good(B);
  assert.deepEqual([B.linksOf(b).refused.map((x) => x.reason), await B.state(first, 3 - first)], [[R.closedBySide], 'none'], 'asked and closed in one block: nobody is asked');
  // the asker closes one, the asked the other, by a call and by an order
  await B.call(0, m(0), 'close', m(1));
  await B.call(3, m(3), 'close', m(2));
  await B.order(B.p(5), { kind: 'unlink', name: 'm', with: m(4) });
  b = await good(B);
  assert.deepEqual([B.linksOf(b).closed.length, B.linksOf(b).closed.every((x) => x.reason === R.closedBySide), await B.state(0, 1), await B.state(2, 3), await B.state(4, 5)], [3, true, 'none', 'none', 'none']);
  assert.deepEqual(B.checks, []);
});

test('the version of a callee is the last block\'s: an install by its owner in the same block changes nothing; the link is between names, so it stands for the new one; a retired program is called no more (217) and its link closes by disuse', async () => {
  const B = await linkBench(ed25519, { people: 3, count: 2 }), m = (i) => B.name(i), sum = (i, j) => B.json(m(i) + '/sum/' + m(j));
  await joined(B, 3, [[0, [1, 2]]]);
  const NEW = { ...MEMBER, source: MEMBER.source.replace('have(k, 0) + x.n', 'have(k, 0) + 100 * x.n') };
  await B.install(1, NEW);
  await B.call(0, m(0), 'add', { n: 1, on: [m(1)] });
  await good(B);
  assert.equal(sum(1, 0), 1, 'the version of the block\'s start');
  await B.call(0, m(0), 'add', { n: 1, on: [m(1)] });
  await good(B);
  assert.deepEqual([sum(1, 0), await B.state(0, 1)], [101, 'stands'], 'then the new one, along the same link');
  assert.deepEqual(B.checks, []);
  // a thing that m0 is linked with, in the state as a jury and a review would leave it: in force it is called live; retired,
  // the call is refused (217) though the link stands (its disuse will close it); home only, it runs under another name,
  // which no link joins (219)
  const store = StateStore.fromPairs(JSON.parse(B.a.snapshotText()).pairs), registry = new Registry(store, [6], { faber: true }), h = B.a.head.height + 1, apart = new Apart(B.genesis);
  const SAYS = { source: 'entry fn go(x) { let r = attempt(x, {n: 1}); let why = 0; if not r.ok { why = r.reason; } write(join([self(), "/last"], ""), [r.ok, why]); return 0; }\nfn main(x) { return 0; }\n', reach: { write: ['{self}/*'] } };
  const says = B.name(0, 'says'), beside = { inbox: MEMBER.inbox, links: MEMBER.links }, id = programId(6, { read: MEMBER.reach.read, write: MEMBER.reach.write }, MEMBER.source, beside);
  const order = [await signOrder(B.p(0), B.gh, await B.a.nextSeq(B.pub(0)), mine6('says', SAYS)), await signOrder(B.p(0), B.gh, 1 + await B.a.nextSeq(B.pub(0)), { kind: 'call', program: says, entry: 'go', input: J('thing.t:add') })];
  store.apply(registry.thingRecordWrites(id, 6, { read: MEMBER.reach.read, write: MEMBER.reach.write }, MEMBER.source, beside));
  store.apply([['~live/' + says + '/thing.t', '0'], ['~live/thing.t/' + says, '0'], ['~link/' + [says, 'thing.t'].sort().join('/'), canon({ at: h, from: says, look: h + LINKS.idle, most: 16, used: h })], ['~group/' + [says, 'thing.t'].sort()[0], canon([says, 'thing.t'].sort())]]);
  for (const x of [says, 'thing.t']) store.apply([['~in/' + x, canon([says, 'thing.t'].sort()[0])]]);
  store.apply(registry.placeThing(id, 't', B.pub(0), {}, false));
  const after = () => { const r = apart.whole(store.pairs(), h, order); assert.deepEqual(r.receipts.map((x) => x.reason), [0, 0]); return [JSON.parse(r.read(says + '/last')), r.read('thing.t/sum/' + says), r.read('~live/thing.t/' + says)]; };
  assert.deepEqual(after(), [[true, 0], '1', '0']);
  const now = JSON.parse(store.get(KEY.state('thing', id)));
  store.apply([[KEY.state('thing', id), canon({ ...now, state: 'retired' })]]);
  assert.deepEqual(after(), [[false, REASON_V2.retired], undefined, '0']);
  store.apply([[KEY.state('thing', id), canon({ ...now, state: 'home only' })]]);
  assert.deepEqual(after(), [[false, REASON_V2.noLink], undefined, '0']);
});

test('a home only version asks nobody and nobody asks it; chain.faber accepts no link; what the signer allowed is consumed by the program it names, called along a link', async () => {
  const PAYER = { source: 'entry fn buy(x) { return call(x.to, x.n); }\nentry fn ask(n) { return link(n); }\nfn main(x) { return 0; }\n', reach: {} };
  const SHOP = { source: 'entry fn sell(n) { consume("gold", n); let k = join([self(), "/sold"], ""); let s = 0; if exists(k) { s = read(k); } write(k, s + n); return s + n; }\nentry fn yes(x) { return true; }\nfn main(x) { return 0; }\n', reach: { write: ['{self}/*'] }, links: { entry: 'yes', fuel: 300 } };
  // a version home only runs as "home.<author>.<name>": what it asks is refused, and no name reaches it
  const store = new StateStore(), home = 'home.' + 'a'.repeat(64) + '.t';
  const none = settleLinks(store, new Registry(store, [6]), 5, { accepted: [], closes: [], used: [], asks: [{ from: home, fuel: 200, number: 1, to: 'thing.x' }, { from: 'thing.x', fuel: 0, number: 1, to: home }] }, null);
  assert.deepEqual([none.admitted, none.refused.map((x) => x.reason)], [[], [R.noLinks, R.noLinks]]);
  const B = await linkBench(ed25519, { people: 3, count: 2 }), pay = B.pub(0) + '.pay', shop = B.pub(1) + '.shop';
  await B.order(B.p(0), mine6('pay', PAYER));
  await B.order(B.p(1), mine6('shop', SHOP));
  await good(B);
  await B.call(0, pay, 'ask', shop);
  await B.call(0, pay, 'ask', 'chain.faber');
  let b = await good(B);
  assert.deepEqual(B.linksOf(b).refused.map((x) => [x.to, x.reason]), [['chain.faber', R.noLinks]]);
  await good(B);
  const buy = (allow) => B.order(B.p(0), { kind: 'call', program: pay, entry: 'buy', input: J({ n: 3, to: shop + ':sell' }), ...(allow ? { allow } : {}) });
  await buy(null);
  await buy([{ program: pay, thing: 'gold', amount: 5 }]);
  await buy([{ program: shop, thing: 'gold', amount: 5 }]);
  b = await B.block();
  assert.deepEqual([b.reasons, B.json(shop + '/sold')], [[REASON_V2.beyondAllowance, REASON_V2.beyondAllowance, 0], 3]);
  assert.deepEqual(B.checks, []);
});

test('slots: a caller\'s place is written live without a link, by programs and by participants; the program sees them a block later and a version that moves its places still guards the old ones; no caller reaches another\'s', async () => {
  const B = await linkBench(ed25519, { people: 5, count: 2 }), post = B.name(0, 'post'), hand = (i) => B.name(i, 'hand'), letters = (who) => { const r = B.json(post + '/box/' + who + '/letters'); return r && r.list; };
  await B.install(0, POST, 'post');
  for (const i of [1, 2, 3]) await B.install(i, HAND, 'hand');
  await good(B);
  for (const i of [1, 2, 3]) await B.call(i, hand(i), 'go', [[post + ':put', i], [post + ':put', 10 * i], [post + ':got', 0]]);
  await B.call(4, post, 'put', 100); // a participant's own order: its slot is under its key
  await B.call(0, post, 'take', [hand(1), hand(2), hand(3), B.pub(4)]);
  let b = await good(B);
  assert.deepEqual([[1, 2, 3].map((i) => letters(hand(i))), letters(B.pub(4)), await B.view(post, 'got')], [[[1, 10], [2, 20], [3, 30]], [100], 0]);
  assert.equal(b.block.links, undefined, 'no link, no group');
  assert.deepEqual((await B.a.links(post)).group, [post]);
  await B.call(0, post, 'take', [hand(1), hand(2), hand(3), B.pub(4)]);
  await good(B);
  assert.equal(await B.view(post, 'got'), 166);
  // a new version that keeps its slots elsewhere and tries to write the old ones: they are still its callers'
  const MOVED = {
    source: POST.source.replace('"/box/"', '"/new/"').replace('fn main(x) { return 0; }', 'entry fn grab(who) { write(join([self(), "/box/", who, "/letters"], ""), 0); return 0; }\nfn main(x) { return 0; }'),
    reach: POST.reach, entries: { put: { read: ['{self}/taken/{slot}'], write: ['{self}/new/{slot}/*'] } },
  };
  await B.install(0, MOVED, 'post');
  await B.call(0, post, 'grab', hand(2));
  await B.call(1, hand(1), 'go', [[post + ':put', 5]]);
  b = await B.block();
  assert.deepEqual([b.reasons, letters(hand(1)), B.json(post + '/new/' + hand(1) + '/letters'), letters(hand(2))], [[0, REASON_V2.outsideReach, 0], [5], null, [2, 20]], 'the version of the block\'s start took it, in its place, which the new one may not write yet');
  // from the next block nobody writes the old place live any more: it is the program's own, to clear
  await B.call(1, hand(1), 'go', [[post + ':put', 6]]);
  await B.call(0, post, 'grab', hand(2));
  b = await B.block();
  assert.deepEqual([b.reasons, letters(hand(1)), B.json(post + '/new/' + hand(1) + '/letters').list, B.json(post + '/box/' + hand(2) + '/letters')], [[0, 0], [5], [6], 0]);
  assert.deepEqual(B.checks, []);
});

/** Members in the state alone, linked as a graph says, block after block: the settling of links on a store, its books checked. */
test('no group passes the ceiling, on graphs that try to: a clique, a random graph, a power law; every order of the asks gives groups the links themselves show', { timeout: 60000 }, async () => {
  const N = 48, shapes = {
    clique: () => { const e = []; for (let i = 0; i < 24; i++) for (let j = i + 1; j < 24; j++) e.push([i, j]); return e; },
    random: (next) => Array.from({ length: 120 }, () => [next() % N, next() % N]).filter(([a, b]) => a !== b),
    'power law': (next) => { const ends = [0, 1], e = [[0, 1]]; for (let i = 2; i < N; i++) for (let k = 0; k < 2; k++) { const j = ends[next() % ends.length]; if (j !== i) { e.push([i, j]); ends.push(i, j); } } return e; },
  };
  const B = await linkBench(ed25519, { people: N, count: 1, name: 'graphs' }), names = [];
  for (const [k, shape] of Object.keys(shapes).entries()) { for (let i = 0; i < N; i++) await B.install(i, { ...MEMBER, source: MEMBER.source + '// ' + k + '\n' }, 'g' + k); names.push([k, shape]); }
  await quiet(B, 3);
  const largest = {}, next = lcg(7);
  for (const [k, shape] of names) {
    let most = 0, waits = 0, stood = 0;
    const edges = shapes[shape](next), at = (i) => B.name(i, 'g' + k);
    for (const part of [edges.filter((_, i) => i % 2 === 0), edges.filter((_, i) => i % 2 === 1)]) {
      const by = new Map();
      for (const [i, j] of part) { if (!by.has(i)) by.set(i, []); by.get(i).push(at(j)); }
      for (const [i, list] of by) await B.ask(i, list, 'g' + k);
      for (let h = 0; h < 3; h++) {
        const l = B.linksOf(await B.block());
        waits += l.wait.length; stood += l.stand.length;
        const groups = groupsOf(StateStore.fromPairs(JSON.parse(B.a.snapshotText()).pairs)).filter((g) => g[0].endsWith('.g' + k));
        most = Math.max(most, 0, ...groups.map((g) => g.length));
        assert.ok(groups.every((g) => g.length <= GROUPS.programs), shape);
      }
    }
    largest[shape] = [most, stood, waits];
    assert.ok(most >= GROUPS.programs - 2 && waits > 0, shape + ': ' + J(largest[shape]));
  }
  console.log('the largest group, links that stood, links that waited: ' + J(largest));
});

/**
 * The checker's stranger (blockchain/study/programs/CHECK.md): 16 groups of 8 whose members call one of them in every block,
 * and one more program that asks that member of each of 15. Gives, for each block, how many of the 105 mates (15 groups of 7,
 * the member that let the stranger in apart) could make their call of the block.
 */
async function stranger({ rule, newest, close }) {
  const G = 16, N = 8, B = await linkBench(ed25519, { people: G * N + 1, count: 1, name: 'the stranger ' + rule + newest });
  const id = (g, i) => g * N + i, me = G * N, m = (i) => B.name(i);
  for (let i = 0; i <= me; i++) await B.install(i);
  await quiet(B, 2);
  if (rule === 'mates') for (let g = 0; g < G; g++) for (let i = 0; i < N; i++) await B.call(id(g, i), m(id(g, i)), 'rule', { rule, mates: Array.from({ length: N }, (_, j) => m(id(g, j))).filter((x) => x !== m(id(g, i))) });
  const linkOf = (i) => (i % N === 0 ? [] : [m(i - (i % N)), ...(i % N + 1 < N ? [m(i + 1)] : [])]); // the member that will let the stranger in, and the next mate
  const link = async () => { for (let i = 0; i < G * N; i++) if (i % N) await B.ask(i, linkOf(i)); };
  const strange = () => B.ask(me, Array.from({ length: G - 1 }, (_, g) => m(id(g, 0))));
  if (newest) { await link(); await quiet(B, 2); await strange(); } else { await strange(); await quiet(B, 2); await link(); }
  const out = [], step = async () => {
    const got = (i) => B.json(m(i - (i % N)) + '/sum/' + m(i)) || 0, before = [];
    for (let i = 0; i < G * N; i++) { if (i % N) await B.call(i, m(i), 'add', { n: 1, on: [m(i - (i % N))] }); before.push(got(i)); }
    if (newest === false || (await B.a.links(m(me))).stands.length) await B.call(me, m(me), 'add', { n: 1, on: (await B.a.links(m(me))).stands.slice(0, 1) });
    await B.block();
    let lost = 0;
    for (let i = 0; i < (G - 1) * N; i++) if (i % N !== 0 && got(i) === before[i]) lost++;
    return lost;
  };
  await quiet(B, 2);
  for (let h = 0; h < 2; h++) out.push(await step());
  const stands = (await B.a.links(m(me))).stands.length;
  if (close) {
    // the member that let it in closes, and each mate whose link was refused for want of room asks again, in the same block
    for (let g = 0; g < G - 1; g++) await B.order(B.p(id(g, 0)), { kind: 'unlink', name: 'm', with: m(me) });
    for (let i = 0; i < (G - 1) * N; i++) if (i % N && (await B.state(i, i - (i % N))) === 'none') await B.ask(i, [m(i - (i % N))]);
    for (let h = 0; h < 4; h++) out.push(await step());
  }
  return { lost: out, stands };
}
test('the checker\'s stranger: its links the newest, none of the 105 mates computes anything else; its links the oldest, a rule that looks at its mates keeps all 105, and without one closing the link repairs them', { timeout: 120000 }, async () => {
  const newest = await stranger({ rule: 'true', newest: true });
  assert.deepEqual(newest.lost, [0, 0]);
  const guarded = await stranger({ rule: 'mates', newest: false });
  assert.deepEqual(guarded.lost, [0, 0]);
  const open = await stranger({ rule: 'true', newest: false, close: true });
  assert.deepEqual(open.lost.slice(0, 2), [105, 105], 'without a rule all the mates lose their calls');
  assert.deepEqual(open.lost.slice(-2), [0, 0], 'and closing gives them back: ' + J(open.lost));
  console.log(`the stranger: links the newest, mates that lost a call in each block ${J(newest.lost)} (it holds ${newest.stands} links); the oldest with a rule ${J(guarded.lost)} (${guarded.stands}); the oldest without ${J(open.lost.slice(0, 2))}, its links closed in the next block: ${J(open.lost.slice(2))}`);
});
