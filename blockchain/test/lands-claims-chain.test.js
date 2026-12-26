// Lands claimed on a chain of version 8 with the chain's own budgets (blockchain/CONTRACT.md row 12a): a World that begins with no land; three nodes agree on every lot, the box beside them that is given the same
// lots holds the same keys, one node replays all and one goes on from a snapshot taken while a claim waits for its lot. And strangers that crowd the program while a claim waits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519, hash } from '../src/crypto.js';
import { parseCanon } from '../src/canon.js';
import { lotOf } from '../src/messages.js';
import { CLAIMS, Lands } from '../game/lands.js';
import { setupOf } from '../game/situations.mjs';
import { gameWorld } from './lands-build.js';
import { landsBench, lateNodes, settled } from './lands-programs.js';
import { claimNumbers } from './lands-claims.js';
import { TEXTS } from './lands-war.js';

const J = JSON.stringify;
/** A chain and a box with the same empty World; block(asks) makes one of [participant, program, entry, input] in both and compares the answers. */
async function twoWorlds(people, claim, name) {
  const { world, owners } = gameWorld(8, 0), input = setupOf(world, owners, 1, undefined, { work: true, build: true }), lands = claimNumbers(claim);
  const B = await landsBench(ed25519, { texts: TEXTS, input, name, people }), box = new Lands(TEXTS); B.lands = lands;
  assert.equal(box.setup(input, { lands, ticks: 10 }).ending, 0);
  const made = await B.make(people - 1); assert.deepEqual(made.flatMap((b) => b.reasons).filter((r) => r !== 0), []);
  box.begunAt(B.a.head.height); B.reader.known();
  const block = async (asks) => {
    for (const [i, program, entry, x] of asks) await B.call(i, program, entry, x);
    const b = await B.block(), text = parseCanon(await B.a.blockText(b.height));
    box.lot = (m) => { if (text.draw === undefined) throw new Error('the block carries no draw'); return lotOf(text.draw, CLAIMS, m); };
    box.block(); assert.equal(box.height, b.height);
    assert.equal('draw' in text, box.applied.some((m) => m.to === CLAIMS), 'a block that draws a lot carries its draw, and no other');
    const answers = b.block.orders.map((o) => { const r = box.call(o.program, o.entry, JSON.parse(o.input), o.signer); return r.ending === 0; });
    assert.deepEqual(b.reasons.map((r) => r === 0), answers, 'block ' + b.height); B.reader.known(); return b;
  };
  const same = () => {
    const all = JSON.parse(B.a.snapshotText()).pairs, of = (pairs) => pairs.filter(([k]) => /^chain\.(claims|wild)\//.test(k) && k !== 'chain.wild/by').map(([k, v]) => [k, v.replace(/"by":\d+/g, '"by":0')]);
    assert.deepEqual(of(all), of([...box.state.pairs()].sort((a, b) => (a[0] < b[0] ? -1 : 1))));
    for (const p of box.owners.keys()) assert.equal(hash(settled(B.pairs(p).length ? B.pairs(p) : [['turn', '{}']])), hash(settled(box.pairs(p).length ? box.pairs(p) : [['turn', '{}']])), 'land ' + p);
  };
  return { B, box, block, same };
}

test('eight participants claim, begin, rename and play a World that began empty: three nodes and the box agree, and so do one that replays it and one from a snapshot taken while a claim waits', { timeout: 100000 }, async (t) => {
  const { B, box, block, same } = await twoWorlds(10, { every: 3 }, 'erafaber-lands-claims'), who = (i) => B.pub(i), plot = (i) => B.reader.read(`${CLAIMS}/of/${who(i)}`), names = ['Ana', 'ana', '', 'a'.repeat(19) + '\u{1f600}', '"},{"x":1', '__proto__', 'Zé  \t', 'Player 3'];
  let snapshot = null, half = 0, refused = 0, orders = 0;
  for (let n = 0; n < 60; n++) {
    const asks = [];
    for (let i = 0; i < 8; i++) {
      const p = plot(i);
      if (p === null) { asks.push([i, CLAIMS, 'claim', { name: names[i] }]); continue; }
      asks.push([i, 'chain.land.' + who(i), 'turn', {}]);
      if (B.reader.begun(p) && n % 8 === i) { const u = B.reader.own(p, 'units'), trees = Object.entries(B.reader.kept(p)).filter(([, x]) => x.kind === 'tree' && x.amount > 0); asks.push([i, 'chain.land.' + who(i), 'order', { units: u.map((x) => x.id), order: { type: 'gather', nodeId: trees[0][0] } }]); orders++; }
      if (n % 20 === 2 * i) asks.push([i, CLAIMS, 'rename', { player: 'Bob', name: 'Land of <b>' + i, description: 'x\u0007y\u2028', color: '#ABCDE' + i }]);
    }
    const b = await block(asks); refused += b.reasons.filter((r) => r !== 0).length;
    if (snapshot === null && n > 10 && B.reader.claims().waits !== null) { snapshot = B.a.snapshotText(); half = b.height; }
    if (n % 10 === 9) same();
  }
  t.diagnostic(J({ height: B.a.head.height, half, refused, orders, plots: [...B.reader.owners.keys()], names: B.reader.read(CLAIMS + '/names') }));
  assert.equal(B.reader.owners.size, 8); assert.ok([...B.reader.owners.keys()].every((p) => B.reader.begun(p) && B.reader.own(p, 'turn').t > 100)); assert.ok(orders > 20 && refused > 20);
  assert.equal(new Set(B.reader.read(CLAIMS + '/names').filter(Boolean).map((x) => x.toLowerCase())).size, 8);
  assert.ok(snapshot !== null); await lateNodes(ed25519, B, snapshot, half); assert.deepEqual(B.checks.filter((c) => !c.ok), []);
  assert.equal(new Set(B.nodes.map((n) => n.head.hash)).size, 1);
});

test('strangers crowd chain.claims with orders to refuse: a claim that waits is drawn all the same, and each of theirs is cheap', { timeout: 100000 }, async (t) => {
  const { B, block } = await twoWorlds(26, { every: 3 }, 'erafaber-lands-claims-crowd'), left = [];
  let b = await block([...Array(24).keys()].map((i) => [i, CLAIMS, 'claim', { name: 'N' + i }])); assert.equal(b.reasons.filter((r) => r === 0).length, 1, 'one claim a time');
  const first = b.block.orders[b.reasons.indexOf(0)].signer; assert.equal(B.reader.claims().waits.who, first);
  for (let n = 0; n < 4; n++) { b = await block([...Array(24).keys()].flatMap((i) => [[i, CLAIMS, 'claim', { name: 'M' }], [i, CLAIMS, 'rename', { name: 'M' }], [i, CLAIMS, 'again', {}]])); left.push(b.reasons.filter((r) => r === 0).length); if (n === 0) assert.equal(typeof B.reader.read(`${CLAIMS}/of/${first}`), 'number'); }
  t.diagnostic(J(left)); assert.ok(left.reduce((n, x) => n + x, 0) >= 2, 'the next opening is used in its block');
});
