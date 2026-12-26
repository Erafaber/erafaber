// Lands at war on a chain of version 8 with the budgets of the chain (blockchain/CONTRACT.md row 9d): the recorded scenario of 24 lands (lands-programs.js
// warScenario), the same with the orders of each block in another order, a land under the worst that others can do at once, and a vote that changes
// the lands' text with blows and grants on their way. The two lands that strangers' programs write to are played twice: as the lands declare their inbox, where
// no such message has a place (row 9d2), and with `from` taken out of it, where they burn all it may take, the worst that its five places can ever cost. The same attacks one by one, in the box: lands-siege.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ed25519, hash } from '../src/crypto.js';
import { Lands, LAND_INBOX } from '../game/lands.js';
import { doubleOf } from '../game/load.js';
import { landsBench, landsSummary, newLand, settled, warScenario, OPEN_INBOX } from './lands-programs.js';
import { warInput, WAR_HEAD } from './lands-record.mjs';
import { CHAIN_REASON as R } from '../src/chain.js';
import { yes } from './rules-scenario.js';
import { mine6 } from './link-programs.js';
import { Ledger, crowdInput, destroyed, goodsOf, bagOf, less, walls } from './lands-war.js';

const WAR = warInput();
let first = null; // the lands at the end, for the test after

test('24 lands fight and raid at once for 30 blocks: three nodes agree, the chain does what the box does, all goods are there at every block, late nodes reach the same head: the recorded one', { timeout: 100000 }, async () => {
  let all = null, had = new Map(), dead = 0, taken = 0;
  const each = (B) => {
    const g = B.reader, now = goodsOf(g), units = new Map(B.plots.flatMap((p) => g.own(p, 'units').map((u) => [u.id, bagOf(g, u)])));
    const gone = [...had].filter(([id]) => !units.has(id));
    dead += gone.length;
    taken = Math.max(taken, B.plots.reduce((n, p) => n + Object.keys(g.own(p, 'got') || {}).length, 0));
    if (all !== null) assert.deepEqual(now, less(all, destroyed(g, gone.map(([, b]) => b))), 'block ' + B.a.head.height);
    all = now; had = units;
  };
  const r = await landsSummary(ed25519, WAR, async (c, x) => { first = await warScenario(c, { ...x, each }); return first; });
  assert.deepEqual(r.failed, []);
  console.log(`the war: ${first.said} messages applied, ${dead} units dead, ${taken} lands took goods, ${first.foes} turns an enemy asked for`);
  assert.ok(first.said > 100 && dead >= 15 && taken >= 2 && first.foes >= 1);
  const old = JSON.parse(fs.readFileSync(WAR_HEAD, 'utf8'));
  assert.deepEqual([r.height, r.hash, r.state, r.heads], [old.height, old.hash, old.state, old.heads]);
});

test('the orders of each block in another order give the same lands', { timeout: 60000 }, async () => {
  if (first === null) first = await warScenario(ed25519, { ...WAR, count: 1, late: false }); // run alone
  const r = await warScenario(ed25519, { ...WAR, turned: 11, count: 1, late: false });
  assert.deepEqual(r.checks.filter((c) => !c.ok), []);
  assert.notEqual(r.head.hash, first.head.hash);
  for (const p of r.bench.plots) assert.equal(hash(settled(r.bench.pairs(p))), hash(settled(first.bench.pairs(p))), 'land ' + p);
});

/** A program that sends a value, x.n times, to each program its order names. */
const SPAM = { source: 'entry fn go(x) { let out = []; for to in x.to { for i in range(0, x.n) { push(out, send(to, x.v, null)); } } return out; }\nentry fn fate(n) { return sent(n); }\nfn main(x) { return 0; }\n', reach: {} };
/** The World of \`crowd\` with the settlers of every land but V already on V's ground, armed. */
function siegeInput(n, V, some = null, parts = []) {
  const x = crowdInput(n, some), side = x.num.world.plot + x.num.world.wild, count = new Map();
  const at = (v, i) => v + (i ? Math.floor(V / 5) : V % 5) * side;
  return { ...x, plots: x.plots.filter((q) => q.p !== V).concat(parts.length ? [{ p: V, pa: parts.map((q) => [q[0], at(q[1], 0), at(q[2], 1), ...q.slice(3)]), st: [] }] : []).sort((a, b) => a.p - b.p), units: x.units.map((u) => {
    const p = u[3], i = count.get(p) || 0, v = [...u];
    count.set(p, i + 1);
    v[7] = 2;
    if (p !== V) { v[4] = (V % 5) * side + x.num.world.wild + 10000 + ((p * 37 + i * 13) % 220) * 1000; v[5] = Math.floor(V / 5) * side + x.num.world.wild + 10000 + ((p * 53 + i * 29) % 220) * 1000; }
    return v;
  }) };
}

// what fills an order's input, and what a program sends four times in one order: values that cost all a message brings only to be read, so that it ends before `hits` runs
const junk = Array.from({ length: 20000 }, () => 1), long = Array.from({ length: 8000 }, () => 1), BURNT = LAND_INBOX.fuel + 100;
/** How a block's orders for `entry` ended ([ending, reason, signer]), and the fuel of each message a land read in it. */
const answers = (b, entry) => b.block.orders.flatMap((o, i) => (o.entry === entry ? [[b.block.receipts[i].ending, b.block.receipts[i].reason, o.signer]] : []));
const heard = (b, name) => (b.block.messages ? b.block.messages.runs : []).filter((r) => r.to === name).map((r) => { assert.equal(r.count, 1); return r.fuel; });

/** How a test names its land's inbox, and the list a run is made with. */
const INBOXES = [['as the lands declare it', LAND_INBOX], ['without `from`', OPEN_INBOX]];
/** The messages of a block to a land refused because their sender is not named. */
const unnamed = (b, name) => (b.block.messages ? b.block.messages.refused : []).filter((r) => r.to === name && r.reason === R.notNamed).length;

for (const [how, inbox] of INBOXES) test(`an inbox ${how}: a land of 12 at peace that three strangers\' programs fill with messages and three strangers with orders does its ticks, its participant's turn in every block; what its inbox takes of them is ${inbox.from ? 'nothing' : 'all it can, burnt in every block'}`, { timeout: 60000 }, async () => {
  const V = 6, B = await landsBench(ed25519, { texts: WAR.texts, input: crowdInput(12, [V]), people: 9, count: 1, name: 'erafaber-lands-peace', inbox }), name = B.name(V), spam = [2, 3, 4];
  await B.make(1);
  for (const i of spam) await B.order(B.p(i), mine6('spam', SPAM));
  assert.ok((await B.block()).reasons.every((r) => r === 0));
  const nodes = Object.entries(B.reader.own(V, 'nodes')).filter(([, k]) => k.own && ['tree', 'rock', 'bush', 'reeds'].includes(k.kind)).map(([id]) => id), did = [], burnt = [];
  for (let n = 0; n < 30; n++) {
    const t = B.tick(V);
    for (let i = 5; i < 8; i++) await B.ask(V, 'turn', junk, i);
    for (const i of spam) await B.call(i, B.pub(i) + '.spam', 'go', { n: 4, to: [name], v: long });
    await B.ask(V, 'turn', {});
    const idle = B.reader.own(V, 'units').filter((u) => u.order.type === 'idle').map((u) => u.id);
    if (idle.length && n % 4 === 0) await B.ask(V, 'order', { units: idle, order: { type: 'gather', nodeId: nodes[n % nodes.length] } });
    const b = await B.block();
    assert.deepEqual(answers(b, 'go').map(([e, r]) => [e, r]), [[0, 0], [0, 0], [0, 0]], 'the programs send');
    assert.deepEqual(answers(b, 'turn').filter(([, , who]) => who === B.pub(0)).map(([e, r]) => [e, r]), [[0, 0]], `block ${n}: its participant's turn`);
    did.push(B.tick(V) - t); burnt.push(heard(b, name));
    assert.equal(unnamed(b, name), inbox.from ? 12 : 0);
  }
  console.log(`at peace under strangers' messages and orders: ticks ${did.join(' ')}`);
  for (const [n, l] of burnt.entries()) if (n > 0) assert.deepEqual(l, Array(LAND_INBOX.queue).fill(BURNT).slice(0, inbox.from ? 0 : undefined), 'block ' + n);
  assert.ok(did.reduce((a, k) => a + k, 0) >= 280, 'of 300 ticks: ' + did);
  assert.deepEqual(B.checks, []);
});

/**
 * The worst that can be done to a land at once, for 16 blocks: 23 lands of 12 settlers on its ground, its queue filled with long messages of programs, strangers' orders that
 * fill their quarter. draw: a line more in chain.world's text, so that the places of an inbox open to all are drawn otherwise. -> what was seen, by block:
 * own: its participant's turns that ended well, did: ticks, mail: messages heard, burnt: those that ended before they were heard; and left: its settlers at the end,
 * lost: the health they lost, the dead all of theirs, full: that of one.
 */
async function worst(inbox, draw = '') {
  const V = 6, walled = walls(6000, 6000, (k) => (k * 37000) % 360000, 9300), texts = draw === '' ? WAR.texts : { ...WAR.texts, world: WAR.texts.world + `\n// ${draw}\n` };
  const B = await landsBench(ed25519, { texts, input: siegeInput(12, V, null, walled), people: 40, count: 1, name: 'erafaber-lands-siege', inbox }), name = B.name(V);
  await B.make(24);
  // sixteen programs of as many owners, one of them the besieged land's own participant, who would keep the blows out
  const spam = [B.of(V), ...Array.from({ length: 15 }, (_, i) => 25 + i)].map((i) => [i, 'spam']);
  for (const [i, n] of spam) await B.order(B.p(i), mine6(n, SPAM));
  const set = await B.block();
  assert.ok(set.reasons.every((r) => r === 0), String(set.reasons));
  const theirs = B.reader.own(V, 'units').map((u) => u.id), health = () => B.reader.own(V, 'units').reduce((a, u) => a + doubleOf(u.hp), 0), then = health();
  // a third of the lands at its settlers, the rest at its walls: it is hit for as long as it can be
  for (const p of B.plots) if (p !== V) await B.ask(p, 'order', { units: B.reader.own(p, 'units').map((u) => u.id), order: { type: 'attack', target: p % 3 ? { kind: 'part', id: walled[(p * 41) % 600][0], plotId: V } : { kind: 'unit', id: theirs[p % 12], plotId: V } } });
  const did = [], mail = [], own = [];
  for (let n = 0; n < 16; n++) {
    const t = B.tick(V);
    for (let i = 0; i < 5; i++) await B.ask(V, 'turn', junk, 25 + i);
    for (const [i, s] of spam) await B.call(i, B.pub(i) + '.' + s, 'go', { n: 4, to: [name], v: long });
    await B.turns();
    const b = await B.block();
    assert.ok(answers(b, 'go').length > 0 && answers(b, 'go').every(([e, r]) => e === 0 && r === 0), 'the programs send: ' + JSON.stringify(answers(b, 'go')));
    did.push(B.tick(V) - t); mail.push(heard(b, name)); own.push(answers(b, 'turn').filter(([e, , who]) => who === B.pub(B.of(V)) && e === 0).length);
  }
  const burnt = mail.map((l) => l.filter((f) => f === BURNT).length), left = B.reader.own(V, 'units').length, full = then / theirs.length, lost = then - health();
  console.log(`the land besieged${draw && ', ' + draw}: ticks ${did.join(' ')}; its participant's turns ${own.join(' ')}; messages a block ${mail.map((l) => l.length).join(' ')}, burnt before they are heard ${burnt.join(' ')}; settlers left ${left} of 12, health lost ${lost.toFixed(1)}`);
  assert.ok(did.reduce((a, k) => a + k, 0) >= 48, 'ticks: ' + did);
  assert.deepEqual(B.checks, []);
  return { burnt, did, full, left, lost, mail, own };
}

// A turn does what fits and the next goes on, so a block may end in the middle of a tick: in about one of twenty draws of the inbox's places one block of 16 has no whole tick, never two in a row
// (NOTES.md, "Blockchain: a fair part": 200 draws of two texts). One draw says nothing of that, and any change of a text is another one: four are played.
const DRAWS = ['', 'another draw', 'a third draw', 'a fourth draw'];
test('the worst that can be done to a land at once, its inbox as the lands declare it: its participant\'s turn in every block, in none of four draws two blocks in a row without a tick, and what is said to it arrives', { timeout: 100000 }, async () => {
  const ticks = [];
  for (const draw of DRAWS) {
    const { burnt, did, left, mail, own } = await worst(LAND_INBOX, draw);
    ticks.push(did);
    // the attack is what it says: every place of the inbox taken in every block, by lands alone
    assert.ok(mail.slice(2).every((l) => l.length === LAND_INBOX.queue), 'messages: ' + mail.map((l) => l.length)); // the lands' first blows are heard in the third
    assert.deepEqual(burnt, burnt.map(() => 0));
    assert.deepEqual(own, own.map(() => 1), 'its participant\'s turn is in every block');
    assert.ok(did.every((k, i) => k >= 1 || did[i + 1] !== 0), 'ticks: ' + did);
    assert.ok(left < 12, 'the blows arrive');
  }
  assert.ok(ticks.flat().filter((k) => k === 0).length <= 2, 'blocks without a tick: ' + ticks.join(' | '));
});

// An inbox no land has: the chain keeps such messages out since row 9d2. Messages burnt before they are heard are in no count of the land's, so one turn may end out of fuel; the
// next is careful, and a careful one may stop in the middle of a tick. Whether it happens in 16 blocks hangs on who draws the places of the inbox, so it is played with several draws, and what is asked is
// what the land promises in each: never two turns lost in a row, and a whole tick in every three blocks (NOTES.md, "Blockchain: rivals at one node": over 240 draws).
test('the worst that can be done to a land at once, its inbox open to all (`from` taken out): in none of four draws two blocks in a row without its participant\'s turn or three without a tick, and what is said to it arrives', { timeout: 100000 }, async () => {
  const seen = [], idle = (l, n) => l.some((_, i) => i + n <= l.length && l.slice(i, i + n).every((k) => k === 0)); // n blocks in a row with none
  for (const draw of DRAWS) {
    const r = await worst(OPEN_INBOX, draw);
    seen.push(r);
    // every place taken, more than one in five by what burns all it brought
    assert.ok(r.mail.slice(1).every((l) => l.length === LAND_INBOX.queue), 'messages: ' + r.mail.map((l) => l.length));
    assert.ok(r.burnt.reduce((a, k) => a + k, 0) > r.burnt.length, 'burnt: ' + r.burnt);
    assert.ok(!idle(r.own, 2), 'its participant\'s turns: ' + r.own);
    assert.ok(!idle(r.did, 3), 'ticks: ' + r.did);
    assert.ok(r.lost >= r.full, 'the blows arrive: ' + r.lost);
  }
  assert.equal(new Set(seen.map((r) => JSON.stringify(r.burnt))).size, 4, 'four draws');
  assert.ok(seen[0].left < 12, 'and kill: ' + seen[0].left); // the draw of the texts as they are; in others the same blows may fall on more settlers and kill none
});

test('a vote changes the lands\' text with blows and grants on their way: none is lost or doubled, and the lands fight on under the new one', { timeout: 60000 }, async () => {
  const some = [6, 7, 8, 11], input = siegeInput(12, 6, some), line = '  u.work = fadd(u.work, H.inc[u.low]);\n', NEXT = WAR.texts.land.replace(line, () => line + line), B = await landsBench(ed25519, { texts: WAR.texts, input, people: 5, name: 'erafaber-lands-war-vote' }), box = new Lands(WAR.texts);
  assert.notEqual(NEXT, WAR.texts.land);
  assert.equal(box.setup(input, { ticks: 10 }).ending, 0);
  await B.make(4);
  box.begunAt(B.a.head.height);
  const ids = (p) => box.own(p, 'units').map((u) => u.id), ledger = new Ledger(box);
  let changed = null, all = goodsOf(box), onWay = null;
  await B.order(B.p(4), newLand(NEXT));
  for (let n = 1; n <= 30; n++) {
    if (n === 4) for (let i = 0; i < 5; i++) await B.order(B.p(i), yes(1));
    const before = box.waiting.flatMap((m) => JSON.parse(m.value).map((e) => e[0])), was = new Map(some.flatMap((p) => box.own(p, 'units').map((u) => [u.id, bagOf(box, u)])));
    const owed = some.flatMap((p) => some.flatMap((q) => (box.own(p, 'owed/' + q) || []).filter((o) => o[0] > ((box.own(q, 'got') || {})[p] || 0)))).length;
    ledger.heard(() => box.block());
    // 7 raids, 8 and 11 strike, 6 strikes back
    for (const [p, q] of [[7, 6], [8, 6], [11, 6], [6, 7]]) if (n % 3 === 1 && ids(p).length && ids(q).length) {
      const order = p === 7 ? { type: 'raid', plotId: 6 } : { type: 'attack', target: { kind: 'unit', id: ids(q)[n % ids(q).length], plotId: q } }, units = p === 7 ? ids(p) : ids(p).slice(0, 4);
      await B.ask(p, 'order', { units, order });
      box.call(box.name(p), 'order', { units, order }, box.owners.get(p));
    }
    await B.turns();
    const b = await B.block();
    if (changed === null && (await B.a.versions(B.name(6))).findIndex((v) => v.state === 'in force') === 1) { changed = b.height; onWay = { blows: before.filter((k) => k === 0).length, asks: before.filter((k) => k === 3).length, owed }; box.replace(NEXT); }
    const runs = some.map((p) => ({ result: box.turn(p).result }));
    ledger.said({ runs });
    for (const p of some) assert.equal(settled(B.pairs(p)), settled(box.pairs(p)), `block ${b.height}: land ${p}`);
    const now = goodsOf(B.reader), left = new Set(some.flatMap((p) => ids(p)));
    assert.deepEqual(now, less(all, destroyed(box, [...was].filter(([id]) => !left.has(id)).map(([, x]) => x))), 'block ' + b.height);
    all = now;
  }
  console.log(`the vote: in force at block ${changed}, on their way then ${JSON.stringify(onWay)}; ${ledger.applied} blows applied of ${ledger.said_}`);
  assert.ok(changed !== null && changed < B.a.head.height - 5 && onWay.blows > 0 && onWay.asks + onWay.owed > 0);
  assert.deepEqual([ledger.wrong, B.checks], [[], []]);
});
