// The two parts of a block's fuel for messages (blockchain/CONTRACT.md row 9d3; src/messages.js THE TWO PARTS), chain version 8:
// half goes first to the rules of all and their copies, the other half at least to all other programs, and what one does not use the
// other has. The smallest messageFuel a genesis names; lending both ways; 24 lands with full inboxes beside a player's programs; which
// groups are of which part, and who can pull whom out of the rules'; and that every node, one that replays and one from a snapshot goes on
// where both parts were cut, and refuses a block whose author served them otherwise. Turns and bounds: mail-turns.test.js. Lands in a fight: lands-inbox.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { Node, MemoryStorage } from '../src/node.js';
import { CHAIN_REASON as R, blockHash, blockSigText, blockText, genesisShape } from '../src/chain.js';
import { MESSAGES, PARTS } from '../src/limits.js';
import { copyName } from '../src/registry.js';
import { linkBench, mine6 } from './link-programs.js';
import { node, ruleSeed, runsOf, answersOf, took, at, ofRule, DEAR, BURN, LEAST, Traffic, trafficSeeds } from './parts-programs.js';
import { Apart } from './apart.js';
import { dice, crowdInput, TEXTS } from './lands-war.js';
import { landsBench, landSeeds, OPEN_INBOX } from './lands-programs.js';

test('a genesis of version 8 names a messageFuel that holds the dearest message in each part; one of version 7 what it always had to', async () => {
  const of = async (chain) => (await linkBench(ed25519, { people: 1, count: 1, chain })).genesis, one = LEAST / 2, bad = (g, messageFuel) => genesisShape({ ...g, messageFuel }) !== '';
  const seven = await of(7), eight = await of(8);
  assert.deepEqual([bad(seven, one - 1), bad(seven, one), bad(eight, LEAST - 1), bad(eight, LEAST)], [true, false, true, false]);
  assert.ok(MESSAGES.fuel >= LEAST && PARTS.rules === 2);
});

test('lending both ways: with nothing of the others waiting the rules have the whole fuel of a block, with nothing of the rules the others; with both, half each', { timeout: 60000 }, async () => {
  const N = 24, B = await linkBench(ed25519, { people: N, count: 2, chain: 8, seeds: [ruleSeed('dear', DEAR)] });
  const rules = Array.from({ length: N }, (_, i) => [i, copyName('dear', B.pub(i))]), mine = Array.from({ length: N }, (_, i) => [i, B.name(i)]);
  for (let i = 0; i < N; i++) await B.install(i, node('m', DEAR));
  await B.block();
  const seen = {};
  for (const [what, names] of [['rules', [rules]], ['others', [mine]], ['both', [rules, mine]]]) {
    // the first blocks of messages are applied while the last orders come: what is looked at has all of its programs waiting
    for (const n of names) for (const [i, name] of n) await B.call(i, name, 'go', { send: [[name, BURN, 1]] });
    await B.block();
    for (const n of names) for (const [i, name] of n) await B.call(i, name, 'go', { send: [[name, BURN, 1]] });
    const b = await B.block();
    seen[what] = [took(b, ofRule), took(b, (n) => !ofRule(n))];
    while ((await B.block()).block.messages !== undefined || B.a.queueLength > 0);
    assert.equal(at(B), null, 'nothing is cut, nothing is kept');
  }
  const F = MESSAGES.fuel, dearest = DEAR + 1000;
  assert.ok(seen.rules[0] > F - dearest && seen.rules[1] === 0, JSON.stringify(seen));
  assert.ok(seen.others[1] > F - dearest && seen.others[0] === 0, JSON.stringify(seen));
  for (const x of seen.both) assert.ok(x > F / 2 - dearest && x < F / 2 + dearest, JSON.stringify(seen));
  assert.deepEqual(B.checks, []);
});

test('24 lands whose inboxes are full to the last place, more than the rules\' half holds, leave a player\'s programs that have messages waiting their half', { timeout: 60000 }, async () => {
  const SPAM = { source: 'entry fn go(x) { for to in x.to { send(to, x.v, null); } return 0; }\nfn main(x) { return 0; }\n', reach: {} }, FROM = 18, OWN = 30, long = Array.from({ length: 8000 }, () => 1);
  // an inbox open to all, so that strangers can fill it: lands alone say two messages a turn each, which never fills a half (game/README.md)
  const B = await landsBench(ed25519, { texts: TEXTS, input: crowdInput(3), people: 24 + FROM + 2, count: 1, name: 'erafaber-parts-lands', inbox: OPEN_INBOX });
  await B.make(24);
  // 42's programs take the messages of 43's: a program that sent them itself would spend on it what its group has for applying them
  const list = Array.from({ length: OWN }, (_, k) => k), mine = (k) => B.pub(42) + '.m' + k;
  for (let i = 24; i < 24 + FROM; i++) await B.order(B.p(i), mine6('spam', SPAM));
  for (const k of list) { await B.order(B.p(42), mine6('m' + k, node('m' + k, DEAR))); await B.order(B.p(43), mine6('m' + k, node('from ' + k, 1000))); }
  await B.block();
  for (let n = 0; n < 3; n++) { for (const k of list) await B.call(43, B.pub(43) + '.m' + k, 'go', { send: [[mine(k), BURN, 1]] }); await B.block(); }
  const lands = B.plots.map((p) => B.name(p)), shares = [];
  for (let n = 0; n < 4; n++) {
    for (let i = 0; i < FROM; i++) await B.call(24 + i, B.pub(24 + i) + '.spam', 'go', { to: lands.slice((i % 6) * 4, (i % 6) * 4 + 4), v: long });
    await B.turns();
    const b = await B.block();
    shares.push([took(b, ofRule), took(b, (x) => !ofRule(x)), new Set(runsOf(b).filter((r) => !ofRule(r.to)).map((r) => r.to)).size, at(B).rules.length]);
  }
  console.log('fuel of messages, lands and a player\'s programs, and how many of these heard:', JSON.stringify(shares));
  assert.ok(shares[0][0] === 0 && shares[0][2] === 16, 'with nothing for the lands they have it all: ' + JSON.stringify(shares));
  for (const [lands, own, heard, cut] of shares.slice(1)) assert.ok(own > MESSAGES.fuel / 2 - DEAR && heard === 8 && lands > MESSAGES.fuel / 2 - DEAR - 500000 && cut === 1, JSON.stringify(shares));
  assert.deepEqual(B.checks, []);
});

test('which part a group is of: a copy that a stranger\'s program is linked with waits its turn among the others\' programs, its own messages alone waiting; a copy linked with a copy does not, and one whose rule takes no link can be pulled out by nobody', { timeout: 60000 }, async () => {
  const N = 40, B = await linkBench(ed25519, { people: N + 6, count: 2, chain: 8, seeds: [ruleSeed('open', 3000), ruleSeed('shut', 3000, { links: undefined })] });
  const open = (i) => copyName('open', B.pub(i)), shut = (i) => copyName('shut', B.pub(i)), s = N + 5, all = Array.from({ length: N }, (_, i) => 6 + i).filter((i) => i !== s);
  for (const i of [...all, 1, s]) await B.install(i, node('m', i === 1 ? 3000 : DEAR));
  for (const i of all) await B.order(B.p(i), mine6('f', node('f', 1000)));
  await B.block();
  await B.call(1, B.name(1), 'go', { link: [open(0), shut(0)] });
  await B.call(2, open(2), 'go', { link: [open(3)] });
  const asked = await B.block();
  assert.deepEqual([asked.block.links.refused.map((x) => [x.to, x.reason]), answersOf(await B.block()).map((x) => [x.to, x.reason]).sort()], [[[shut(0), R.noLinks]], [[open(0), 0], [open(3), 0]].sort()]);
  assert.ok(!TEXTS.land.includes('link(') && landSeeds(TEXTS)[0].links === undefined, 'a land takes no link and asks for none');
  // the others' part filled for some blocks; then one message to each: who hears when
  for (let k = 0; k < 3; k++) { for (const i of all) await B.call(i, B.name(i, 'f'), 'go', { send: [[B.name(i), BURN, 1]] }); await B.block(); }
  const to = [open(0), open(2), open(4), shut(0)], heard = new Map();
  await B.call(s, B.name(s), 'go', { send: to.map((x) => [x, {}, 1]) });
  await B.block();
  for (let n = 1; heard.size < to.length && n < 20; n++) for (const r of runsOf(await B.block())) if (to.includes(r.to) && !heard.has(r.to)) heard.set(r.to, n);
  assert.deepEqual([heard.get(open(2)), heard.get(open(4)), heard.get(shut(0))], [1, 1, 1]);
  assert.ok(heard.get(open(0)) > 1, 'the one linked with a stranger\'s: in block ' + heard.get(open(0)));
  assert.deepEqual(B.checks, []);
});

test('three nodes agree while both parts are cut in block after block; a node that replays every block and one from the snapshot of each such block go on alike; a block whose author served the groups in the order of version 7 is refused', { timeout: 60000 }, async () => {
  const B = await linkBench(ed25519, { name: 'parts nodes', people: 9, count: 3, chain: 8, seeds: trafficSeeds(), messageFuel: LEAST }), T = await new Traffic(B, 9, dice(7)).begin(), shots = [];
  let forged = 0;
  for (let n = 0; n < 20; n++) {
    const kept = at(B), snapshot = B.a.snapshotText();
    if (kept !== null && kept.others !== null && kept.rules.length > 0) shots.push([B.a.head.height, snapshot]);
    if (n === 12) {
      // the same block as another author would make it, every record and digest true to that order: only the order is another
      const other = new Apart(B.genesis), good = new Apart(B.genesis), pairs = JSON.parse(snapshot).pairs, height = B.a.head.height + 1, own = JSON.parse((await B.a.author()).text);
      other.params = { ...other.params, version: 7 };
      for (const [x, ok] of [[good, true], [other, false]]) {
        const w = x.whole(pairs, height, []), b = { ...own, state: w.state };
        for (const k of ['messages', 'links']) if (w.ends[k] === undefined) delete b[k]; else b[k] = w.ends[k];
        delete b.sig;
        b.sig = await B.keys.author.sign(blockSigText(blockHash(b)));
        const r = await B.nodes[ok ? 2 : 1].receive(blockText(b));
        assert.deepEqual([r.ok, r.ok ? undefined : r.why], ok ? [true, undefined] : [false, 'messages'], r.text);
        if (!ok) { forged = b.messages.runs.length; assert.equal((await B.nodes[1].receive(blockText(own))).ok, true); }
      }
    } else await T.block();
  }
  assert.ok(shots.length >= 6 && forged > 0, shots.length + ' ' + forged);
  assert.equal(new Set(B.nodes.map((x) => x.head.hash)).size, 1);
  const texts = [];
  for (let h = 1; h <= B.a.head.height; h++) texts.push(await B.a.blockText(h));
  for (const [height, snapshot] of [[0, null], ...shots]) {
    const storage = new MemoryStorage();
    if (snapshot !== null) await storage.put('snapshot', snapshot);
    const late = snapshot === null ? await Node.create({ genesis: B.genesis, crypto: ed25519 }) : await Node.load({ genesis: B.genesis, crypto: ed25519, storage });
    for (const t of texts.slice(height)) { const r = await late.receive(t); assert.equal(r.ok, true, 'from block ' + height + ': ' + r.why + ' ' + r.text); }
    assert.deepEqual([late.head.hash, late.head.state], [B.a.head.hash, B.a.head.state]);
  }
  assert.deepEqual(B.checks, []);
});
