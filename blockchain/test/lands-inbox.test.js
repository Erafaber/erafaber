// The lands on chain version 8 (blockchain/CONTRACT.md row 9d2): a land hears the copies of its own rule and nobody else. A
// land in a fight and one at peace, while the programs of hundreds of other owners write to them, or a few write what costs
// all a message brings only to be read, are block by block the lands they are without; with `from` taken out of LAND_INBOX
// they are not. Everybody has a copy of chain.land, for nothing: a copy whose participant has no land sends no message,
// whoever calls it and whatever it is asked, nor does the rule under its own name. The allies of a
// land are named, being lands: a few of them hold no blow back, all 22 for some blocks (figures: blockchain/game/README.md).
// What the list does not close is shown too: programs that write to themselves fill the block's fuel for messages, and blows wait.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { REASON_V2 } from '../src/box.js';
import { LAND, LAND_INBOX } from '../game/lands.js';
import { landsBench, OPEN_INBOX } from './lands-programs.js';
import { warInput } from './lands-record.mjs';
import { mine6 } from './link-programs.js';
import { crowdInput, walls } from './lands-war.js';

const TEXTS = warInput().texts, V = 6, A = 7;
const SPAM = { source: 'entry fn go(x) { let out = []; for i in range(0, x.n) { push(out, send(x.to, x.v, null)); } return out; }\nfn main(x) { return 0; }\n', reach: {} };
const long = Array.from({ length: 8000 }, () => 1); // read, it costs more than a message to a land brings
const mail = (b) => b.block.messages || { lost: [], refused: [], runs: [] };

/** Lands 6 and 7 of n settlers; in the war 7's stand by 6's, armed. */
function scene(n, war) {
  const x = crowdInput(n, war ? [V, A] : [V]), side = x.num.world.plot + x.num.world.wild, seen = new Map();
  return war ? { ...x, units: x.units.map((u) => {
    const p = u[3], i = seen.get(p) || 0, v = [...u];
    seen.set(p, i + 1); v[7] = 2;
    if (p === A) { v[4] = (V % 5) * side + x.num.world.wild + 60000 + i * 8000; v[5] = Math.floor(V / 5) * side + x.num.world.wild + 60000; }
    return v;
  }) } : x;
}
/** `blocks` blocks of a scene; flood: {each, value} what each of the `owners` strangers' programs sends land 6 in every block. What the lands hold after each, and what land 6 heard. */
async function played({ war, flood = null, owners, blocks, inbox = LAND_INBOX }) {
  const B = await landsBench(ed25519, { texts: TEXTS, input: scene(war ? 3 : 12, war), people: owners + 4, count: 1, name: 'erafaber-lands-inbox', inbox }), lands = war ? [V, A] : [V];
  await B.make(2);
  for (let i = 3; i < 3 + owners; i++) await B.order(B.p(i), mine6('spam', SPAM));
  await B.block();
  if (war) await B.ask(A, 'order', { units: B.reader.own(A, 'units').map((u) => u.id), order: { type: 'attack', target: { kind: 'unit', id: B.reader.own(V, 'units')[0].id, plotId: V } } });
  else { const trees = Object.entries(B.reader.own(V, 'nodes')).filter(([, k]) => k.own && k.kind === 'tree').map(([id]) => id); await B.ask(V, 'order', { units: B.reader.own(V, 'units').map((u) => u.id), order: { type: 'gather', nodeId: trees[0] } }); }
  await B.block();
  const out = [], sent = [];
  for (let n = 0; n < blocks; n++) {
    if (flood) for (let i = 3; i < 3 + owners; i++) await B.call(i, B.pub(i) + '.spam', 'go', { n: flood.each, to: B.name(V), v: flood.value });
    await B.turns();
    const b = await B.block(), m = mail(b);
    out.push([...lands.map((p) => B.pairs(p)), m.runs.filter((r) => r.to === B.name(V))]);
    sent.push(m.refused.filter((x) => x.to === B.name(V) && x.reason === R.notNamed).length);
  }
  assert.deepEqual(B.checks, []);
  return { out, sent, left: B.reader.own(V, 'units').length };
}

const FLOODS = { 'one value a block of 300 owners': [300, { each: 1, value: 1 }], 'long values of 6 owners, four each': [6, { each: 4, value: long }] };
for (const [what, [owners, flood]] of Object.entries(FLOODS)) test(`under ${what}, a land in a fight and a land of 12 at peace are block by block, key by key, the lands they are without them`, { timeout: 60000 }, async () => {
  for (const [war, blocks] of [[true, 6], [false, 10]]) {
    const calm = await played({ war, owners, blocks }), storm = await played({ war, owners, blocks, flood });
    for (let n = 0; n < blocks; n++) assert.deepEqual(storm.out[n], calm.out[n], `${war ? 'the fight' : 'peace'}, block ${n}`);
    assert.deepEqual([calm.sent, storm.sent], [Array(blocks).fill(0), Array(blocks).fill(owners * flood.each)]);
    if (war) assert.ok(storm.left < 3, 'the blow arrives: ' + storm.left);
  }
});

test('without `from` in the lands\' inbox the same floods do reach them: the fight is delayed, and the land at peace burns the fuel of five messages in every block', { timeout: 60000 }, async () => {
  const [[many, one], [few, much]] = Object.values(FLOODS), war = { war: true, owners: many, blocks: 6, inbox: OPEN_INBOX }, peace = { war: false, owners: few, blocks: 10, inbox: OPEN_INBOX };
  const calm = await played(war), storm = await played({ ...war, flood: one });
  assert.ok(calm.left < 3 && storm.left === 3, 'settlers left: ' + calm.left + ', ' + storm.left);
  const burnt = (await played({ ...peace, flood: much })).out.map((x) => x.at(-1).reduce((s, r) => s + r.fuel, 0));
  assert.deepEqual(burnt, [0, ...Array(9).fill(LAND_INBOX.queue * (LAND_INBOX.fuel + 100))]);
  assert.deepEqual((await played(peace)).out.map((x) => x.at(-1)), Array(10).fill([]));
});

test('a copy of chain.land whose participant has no land sends no message, and neither does the rule under its own name: every entry of the text, called by its owner, by the owner of a land and by a program, before the World is made and after', { timeout: 60000 }, async () => {
  const B = await landsBench(ed25519, { texts: TEXTS, input: scene(3, true), people: 5, count: 1, name: 'erafaber-lands-landless' });
  const unit = B.input.units.find((u) => u[3] === V)[0], none = 3, copy = LAND + '.' + B.pub(none), HAND = { source: 'entry fn go(x) { return attempt(x.to, x.v); }\nfn main(x) { return 0; }\n', reach: {} };
  const inputs = [{}, null, 0, 1, [], 'x', { block: 1 }, { units: [unit], order: { type: 'attack', target: { kind: 'unit', id: unit, plotId: V } } }, { units: [unit], order: { type: 'raid', plotId: V } }, { recipe: 'stone_tools', times: 1 }, { unitId: unit, item: 'stone_tools' }, [[0, unit, 'x', 1, 1, 1]], [[3, unit, 1, 1]], [[1, 1, 1]]];
  const said = [], round = async () => {
    const list = [];
    for (const to of [copy, LAND]) for (const e of ENTRIES) for (const x of inputs) for (const [i, by] of [[none, null], [0, null], [none, 'hand'], [4, 'hand']]) list.push([to, e, x, i, by]);
    for (const [to, e, x, i, by] of list) { if (by) await B.call(i, B.pub(i) + '.hand', 'go', { to: to + ':' + e, v: x }); else await B.call(i, to, e, x); }
    while (B.a.queueLength > 0) said.push(await B.block());
    said.push(await B.block());
    return list.length;
  };
  const ENTRIES = [...TEXTS.land.matchAll(/^entry fn (\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(ENTRIES, ['hits', 'turn', 'order', 'craft', 'equip']);
  for (const i of [none, 4]) await B.order(B.p(i), mine6('hand', HAND));
  await B.block();
  const asked = await round();
  await B.make(2);
  await round();
  const orders = said.flatMap((b) => b.block.receipts);
  assert.equal(orders.length, 2 * asked);
  // the text ran and refused each, but for what an order or a program may ask of any entry: none was turned away for a name or an entry that is not there
  assert.deepEqual([...new Set(orders.map((r) => r.reason))].sort(), [0, REASON_V2.failed]);
  assert.deepEqual([said.flatMap((b) => [...mail(b).refused, ...mail(b).runs, ...mail(b).lost]), (await B.a.messages(B.name(V))).count], [[], 0]);
  const keys = JSON.parse(B.a.snapshotText()).pairs.map(([k]) => k).filter((k) => k.includes(copy));
  assert.deepEqual(keys, [], 'and it keeps nothing');
  // the text sends in one place, within a turn, which such a copy never gets to
  assert.equal(TEXTS.land.match(/\bsend\(/g).length, 1);
  assert.deepEqual(B.checks, []);
});

/** Land 7 attacks one settler of land 6 while `allies` other lands of three strike land 6's walls with bare hands to fill its inbox: the block it dies in, the most messages heard in a block, how many of 7's were refused. */
async function shielded(allies) {
  const others = Array.from({ length: 25 }, (_, p) => p).filter((p) => p !== 12 && p !== V && p !== A).slice(0, allies), base = crowdInput(3, [V, A, ...others]), wild = base.num.world.wild, side = base.num.world.plot + wild;
  const ox = (V % 5) * side, oz = Math.floor(V / 5) * side, parts = walls(6000, 6000, (k) => (k * 37000) % 360000, 9300).filter((q) => q[2] > 325000), seen = new Map();
  const units = base.units.map((u) => {
    const p = u[3], i = seen.get(p) || 0, v = [...u];
    seen.set(p, i + 1);
    if (p === A) { v[7] = 2; v[4] = ox + wild + 60000 + i * 8000; v[5] = oz + wild + 60000; } else if (p !== V) { v[7] = 0; v[4] = ox + wild + 10000 + ((p * 37 + i * 13) % 220) * 1000; v[5] = oz + 315000; }
    return v;
  });
  const input = { ...base, units, plots: base.plots.filter((q) => q.p !== V).concat([{ p: V, pa: parts.map((q) => [q[0], q[1] + ox, q[2] + oz, ...q.slice(3)]), st: [] }]).sort((a, b) => a.p - b.p) };
  const B = await landsBench(ed25519, { texts: TEXTS, input, people: allies + 3, count: 1, name: 'erafaber-lands-allies' });
  await B.make(allies + 2);
  for (const p of others) for (const [i, f] of B.reader.unitsOf(p).entries()) {
    const near = parts.reduce((best, q) => { const d = Math.hypot(q[1] + ox - f.x, q[2] + oz - f.z); return best === null || d < best[0] ? [d, q[0]] : best; }, null);
    await B.ask(p, 'order', { units: [B.reader.own(p, 'units')[i].id], order: { type: 'attack', target: { kind: 'part', id: near[1], plotId: V } } });
  }
  for (let n = 0; n < 7; n++) { await B.turns(); await B.block(); }
  const id = B.reader.own(V, 'units')[0].id;
  await B.ask(A, 'order', { units: B.reader.own(A, 'units').map((u) => u.id), order: { type: 'attack', target: { kind: 'unit', id, plotId: V } } });
  await B.block();
  let most = 0, refused = 0;
  for (let n = 0; n < 40; n++) {
    await B.turns();
    const m = mail(await B.block());
    most = Math.max(most, m.runs.filter((r) => r.to === B.name(V)).reduce((s, r) => s + r.count, 0));
    refused += m.refused.filter((r) => r.from === B.name(A)).length;
    if (!B.reader.own(V, 'units').some((u) => u.id === id)) return { died: n, most, refused };
  }
  return { died: null, most, refused };
}

test('the lands allied with one that is attacked: four fill no place that a blow needs, since each has one before any has two; all 22 delay the kill, and it comes', { timeout: 60000 }, async () => {
  const alone = await shielded(0), four = await shielded(4), all = await shielded(22);
  console.log('one settler attacked, dead in block', alone.died, 'alone,', four.died, 'with four allies,', all.died, 'with 22:', JSON.stringify(all));
  assert.deepEqual([four.died, four.refused], [alone.died, 0]);
  assert.ok(alone.died !== null && four.most >= 3, 'the allies do write: ' + four.most);
  assert.ok(all.died !== null && all.most === LAND_INBOX.queue && all.refused > 0);
});

/** Land 7 attacks the settlers of land 6 for `blocks` blocks, while `count` programs of one owner, which is no land, write to themselves what burns `fuel` a message, 30 a block and `before` blocks ahead: the blocks in which land 6 heard, its settlers after each, and what was refused of 7's. */
async function crowdedOut(count, { before = 0, blocks, fuel = 240000 }) {
  const B = await landsBench(ed25519, { texts: TEXTS, input: scene(3, true), people: 4, count: 1, name: 'erafaber-lands-lane' }), heard = [], left = [], refused = [], runs = [];
  await B.make(2);
  for (let i = 0; i < count; i++) await B.order(B.p(3), mine6('sink' + i, { source: `entry fn take(x) { while fuel() > 3000 { } return ${i}; }\nentry fn go(x) { return send(self(), 0, null); }\nfn main(x) { return 0; }\n`, reach: {}, inbox: { entry: 'take', fuel, queue: 1000, sender: 1000, from: ['{self}'] } }));
  while (B.a.queueLength > 0) await B.block();
  await B.block();
  let next = 0;
  const fill = async () => { for (let k = 0; k < Math.min(30, count); k++) await B.call(3, B.pub(3) + '.sink' + (next++ % count), 'go', {}); };
  const aim = () => B.ask(A, 'order', { units: B.reader.own(A, 'units').map((u) => u.id), order: { type: 'attack', target: { kind: 'unit', id: B.reader.own(V, 'units')[0].id, plotId: V } } });
  for (let n = 0; n < before; n++) { await fill(); await B.block(); }
  await aim();
  await B.block();
  for (let n = 0; n < blocks; n++) {
    await B.turns();
    await fill();
    const m = mail(await B.block()), was = left.length ? left.at(-1) : 3;
    if (m.runs.some((r) => r.to === B.name(V))) heard.push(n);
    runs.push(m.runs.filter((r) => r.to !== B.name(V)).length);
    refused.push(...m.refused.filter((r) => r.from === B.name(A)));
    left.push(B.reader.own(V, 'units').length);
    if (left.at(-1) < was && left.at(-1) > 0) await aim();
  }
  assert.deepEqual(B.checks, []);
  return { heard, left, refused: refused.length, runs };
}

// What the list does not close (BACKLOG.md, "A block's fuel for messages"; blockchain/CONTRACT.md, Open, "Delivery 6"). When this test fails
// because blows are no longer held back, the documents that say so are to be corrected with it: game/README.md "What an owner gains by standing still".
test('the list keeps strangers out of a land\'s inbox, not out of the block\'s fuel for messages: programs of one owner that write to themselves hold every blow back, longer the more they are', { timeout: 60000 }, async () => {
  const calm = await crowdedOut(0, { blocks: 6 }), cheap = await crowdedOut(96, { before: 10, blocks: 6, fuel: 24000 }), some = await crowdedOut(96, { before: 10, blocks: 20 }), more = await crowdedOut(192, { before: 18, blocks: 30 });
  console.log('blocks in which the attacked land heard: none,', calm.heard.join(' '), '| 96 programs,', some.heard.join(' '), '| 192,', more.heard.join(' '));
  assert.ok(calm.heard[0] === 1 && calm.left.at(-1) < 3, 'without them the blows arrive');
  assert.deepEqual([cheap.heard, cheap.left], [calm.heard, calm.left], 'nor do messages of little fuel, as many, hold them back');
  for (const [n, r] of [[96, some], [192, more]]) {
    // 16 of these messages fill the block's 4,000,000, and the groups take turns: a land's comes once in n / 16 blocks
    assert.ok(r.runs.every((k) => k >= 16), 'the fuel for messages is full in every block: ' + r.runs);
    assert.ok(r.heard.length >= 2 && r.heard.slice(1).every((h, i) => h - r.heard[i] >= n / 16 - 1), n + ' programs: ' + r.heard);
    assert.ok(r.left.at(-1) < 3, 'held back, not lost');
    assert.equal(r.refused, 0, 'the attacker is told nothing: its message waits');
  }
  assert.ok(more.heard[0] > some.heard[0] && some.heard[0] > calm.heard[0]);
});
