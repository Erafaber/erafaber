// The lands on chain version 8 (blockchain/CONTRACT.md row 9d2): a land hears the copies of its own rule and nobody else. A
// land in a fight and one at peace, while the programs of hundreds of other owners write to them, or a few write what costs
// all a message brings only to be read, are block by block the lands they are without; with `from` taken out of LAND_INBOX
// they are not. Everybody has a copy of chain.land, for nothing: a copy whose participant has no land sends no message,
// whoever calls it and whatever it is asked, nor does the rule under its own name. The allies of a
// land are named, being lands: a few of them hold no blow back, all 22 for some blocks (figures: blockchain/game/README.md).
// What the list does not close the two parts of the block's fuel for messages do (row 9d3): the messages of programs kept busy, of one owner or of
// many, or of copies of a rule of all that anyone may write to, fill what they may and move nothing of a fight; on version 7 they hold it back.
// Nor do the orders of one owner, however many wait: an author takes the first of every participant before the second of any when a block cannot
// hold them all (row 9d4; order-turns.test.js); on version 7 they fill whole blocks and shut the lands out (the last two tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { REASON_V2 } from '../src/box.js';
import { MESSAGES } from '../src/limits.js';
import { LAND, LAND_INBOX } from '../game/lands.js';
import { landsBench, OPEN_INBOX } from './lands-programs.js';
import { warInput } from './lands-record.mjs';
import { copyName } from '../src/registry.js';
import { mine6 } from './link-programs.js';
import { node, ruleSeed, ofRule, took, BURN, DEAR } from './parts-programs.js';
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
  const inputs = [{}, null, 0, 1, [], 'x', { block: 1 }, { units: [unit], order: { type: 'attack', target: { kind: 'unit', id: unit, plotId: V } } }, { units: [unit], order: { type: 'raid', plotId: V } }, { recipe: 'stone_tools', times: 1 }, { unitId: unit, item: 'stone_tools' }, [[0, unit, 'x', 1, 1, 1]], [[3, unit, 1, 1]], [[1, 1, 1]], { type: 'offer', give: { wood: 1 }, want: { wood: 2 } }, { type: 'accept', offer: '6.1' }];
  const said = [], round = async () => {
    const list = [];
    for (const to of [copy, LAND]) for (const e of ENTRIES) for (const x of inputs) for (const [i, by] of [[none, null], [0, null], [none, 'hand'], [4, 'hand']]) list.push([to, e, x, i, by]);
    for (const [to, e, x, i, by] of list) { if (by) await B.call(i, B.pub(i) + '.hand', 'go', { to: to + ':' + e, v: x }); else await B.call(i, to, e, x); }
    while (B.a.queueLength > 0) said.push(await B.block());
    said.push(await B.block());
    return list.length;
  };
  const ENTRIES = [...TEXTS.land.matchAll(/^entry fn (\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(ENTRIES, ['hits', 'collapse', 'turn', 'order', 'build', 'trade', 'craft', 'equip']);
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
  // the text sends in two places, within a turn and after an order that the market's rule answered, and such a copy gets to neither
  assert.equal(TEXTS.land.match(/\bsend\(/g).length, 2);
  assert.deepEqual(B.checks, []);
});

/** Land 7 attacks one settler of land 6 while `allies` other lands of three strike land 6's walls with bare hands to fill its inbox: the block it dies in, the most messages heard in a block, how many of 7's were refused. */
async function shielded(allies, world = '') {
  const others = Array.from({ length: 25 }, (_, p) => p).filter((p) => p !== 12 && p !== V && p !== A).slice(0, allies), base = crowdInput(3, [V, A, ...others]), wild = base.num.world.wild, side = base.num.world.plot + wild;
  const ox = (V % 5) * side, oz = Math.floor(V / 5) * side, parts = walls(6000, 6000, (k) => (k * 37000) % 360000, 9300).filter((q) => q[2] > 325000), seen = new Map();
  const units = base.units.map((u) => {
    const p = u[3], i = seen.get(p) || 0, v = [...u];
    seen.set(p, i + 1);
    if (p === A) { v[7] = 2; v[4] = ox + wild + 60000 + i * 8000; v[5] = oz + wild + 60000; } else if (p !== V) { v[7] = 0; v[4] = ox + wild + 10000 + ((p * 37 + i * 13) % 220) * 1000; v[5] = oz + 315000; }
    return v;
  });
  const input = { ...base, units, plots: base.plots.filter((q) => q.p !== V).concat([{ p: V, pa: parts.map((q) => [q[0], q[1] + ox, q[2] + oz, ...q.slice(3)]), st: [] }]).sort((a, b) => a.p - b.p) };
  const B = await landsBench(ed25519, { texts: TEXTS, input, people: allies + 3, count: 1, name: 'erafaber-lands-allies' + world });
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
  const alone = await shielded(0), four = await shielded(4);
  // whose message finds the last place is drawn from the block's digest, which any change of a program's text moves: in one World in ten or so all of 7's find one. So four Worlds
  const worlds = []; for (const w of ['', '-2', '-3', '-4']) worlds.push(await shielded(22, w));
  console.log('one settler attacked, dead in block', alone.died, 'alone,', four.died, 'with four allies,', worlds.map((w) => w.died), 'with 22:', JSON.stringify(worlds));
  assert.deepEqual([four.died, four.refused], [alone.died, 0]);
  assert.ok(alone.died !== null && four.most >= 3, 'the allies do write: ' + four.most);
  for (const all of worlds) assert.ok(all.died !== null && all.died >= alone.died && all.most === LAND_INBOX.queue, JSON.stringify(all));
  assert.ok(worlds.some((all) => all.died > alone.died && all.refused > 0), JSON.stringify(worlds));
});

/**
 * Land 7 attacks the settlers of land 6 for `blocks` blocks, while `count` programs that are no land's are sent what burns `fuel` a message, 30 a block and
 * `before` blocks ahead. of: "one" owner's programs, "many" owners', or the copies "many" participants have of a rule of all whose inbox is open ("rule"). feed: false: the
 * same programs, silent. self: they are told to write to themselves; an order of a program whose message was applied in the same block may wait for its budget, and
 * then such orders pile up until they fill a block's orders. Otherwise others of the same owners feed them, and no order waits. The blocks in which land 6 heard, its settlers and all that both lands hold after each, what was refused of 7's, what the messages of others took,
 * and the orders of each block: how many of the two lands' participants, the fuel of all, how many were left waiting.
 */
async function crowdedOut(count, { of = 'one', feed = true, self = false, before = 0, blocks, fuel = DEAR, on = {} }) {
  const one = of === 'one', B = await landsBench(ed25519, { texts: TEXTS, input: scene(3, true), people: 3 + (one ? 1 : count), count: 1, name: 'erafaber-lands-lane', seeds: of === 'rule' ? [ruleSeed('sink', fuel)] : [], ...on });
  const heard = [], left = [], lands = [], refused = [], runs = [], others = [], orders = [], from = on.chain === 7 ? {} : { from: ['{owner}.*'] }, FEED = 30;
  await B.make(2);
  const who = (i) => (one ? 3 : 3 + i), name = (i) => (of === 'rule' ? copyName('sink', B.pub(who(i))) : B.pub(who(i)) + '.sink' + (one ? i : ''));
  if (of !== 'rule') for (let i = 0; i < count; i++) await B.order(B.p(who(i)), mine6('sink' + (one ? i : ''), { source: `entry fn take(x) { while fuel() > 3000 { } return ${i}; }\n${self ? 'entry fn go(x) { return send(self(), 0, null); }\n' : ''}fn main(x) { return 0; }\n`, reach: {}, inbox: { entry: 'take', fuel, queue: 1000, sender: 1000, ...from } }));
  if (count && !self) for (let k = 0; k < (one ? FEED : count); k++) await B.order(B.p(who(k)), mine6('feed' + k, node('feed ' + k, 1000)));
  while (B.a.queueLength > 0) await B.block();
  await B.block();
  let next = 0;
  const fill = async () => { if (feed) for (let k = 0; k < Math.min(FEED, count); k++) { const i = next++ % count; if (self) await B.call(who(i), name(i), 'go', of === 'rule' ? { send: [[name(i), BURN, 1]] } : 0); else await B.call(who(i), B.pub(who(i)) + '.feed' + (one ? k : i), 'go', { send: [[name(i), BURN, 1]] }); } };
  const aim = () => B.ask(A, 'order', { units: B.reader.own(A, 'units').map((u) => u.id), order: { type: 'attack', target: { kind: 'unit', id: B.reader.own(V, 'units')[0].id, plotId: V } } });
  for (let n = 0; n < before; n++) { await fill(); await B.block(); }
  await aim();
  await B.block();
  for (let n = 0; n < blocks; n++) {
    await B.turns();
    await fill();
    const b = await B.block(), m = mail(b), was = left.length ? left.at(-1) : 3;
    if (m.runs.some((r) => r.to === B.name(V))) heard.push(n);
    runs.push(m.runs.filter((r) => r.to !== B.name(V)).length);
    others.push([took(b, (x) => ofRule(x) && !x.startsWith(LAND + '.')), took(b, (x) => !ofRule(x))]);
    refused.push(...m.refused.filter((r) => r.from === B.name(A)));
    orders.push([b.block.orders.filter((o) => [V, A].some((p) => o.signer === B.pub(B.of(p)))).length, b.block.fuel, B.a.queueLength]);
    left.push(B.reader.own(V, 'units').length);
    lands.push([V, A].map((p) => B.pairs(p)));
    if (left.at(-1) < was && left.at(-1) > 0) await aim();
  }
  assert.deepEqual(B.checks, []);
  return { heard, left, lands, refused: refused.length, runs, others, orders };
}

// Until row 9d3 this test held the opposite: with 96 of these programs the land heard in blocks 2, 8 and 14, with 192 in 12 and 23. Until row 9d4 they were fed by others: told to write to
// themselves, their owner's orders held the blows back.
test('programs that write to themselves, of one owner or of many, and copies of a rule of all whose dear inbox is open to anyone fill what they may of the block\'s fuel for messages, and the attacked land hears and its settlers die in the same blocks as without them, key by key the same two lands', { timeout: 60000 }, async () => {
  const F = MESSAGES.fuel;
  for (const [count, of, before] of [[96, 'one', 10], [192, 'one', 18], [192, 'many', 18], [96, 'rule', 10]]) {
    const what = count + ' programs, ' + of, calm = await crowdedOut(count, { of, self: true, feed: false, before, blocks: 10 }), storm = await crowdedOut(count, { of, self: true, before, blocks: 10 });
    console.log(what + ': heard in blocks', storm.heard.join(' '), '| settlers left', storm.left.join(''), '| fuel of the others\' messages, at least', Math.min(...storm.others.map(([a, b]) => a + b)));
    assert.ok(calm.heard[0] === 1 && calm.left.at(-1) === 0 && calm.others.every(([a, b]) => a + b === 0), 'without them the blows arrive: ' + calm.left);
    assert.deepEqual([storm.heard, storm.left, storm.refused], [calm.heard, calm.left, 0], what);
    for (let n = 0; n < 10; n++) assert.deepEqual(storm.lands[n], calm.lands[n], what + ', block ' + n);
    // the flood is real: in every block it has all but what the lands took, less than one more message of its would need
    assert.ok(storm.runs.every((k) => k >= 15) && storm.others.every(([a, b]) => a + b > F - 2 * DEAR), what + ': ' + storm.runs);
  }
});

test('on chain version 7, whose fuel for messages has no parts, the same programs of one owner hold every blow back, longer the more they are', { timeout: 60000 }, async () => {
  const on = { chain: 7, inbox: OPEN_INBOX }, calm = await crowdedOut(0, { blocks: 6, on }), cheap = await crowdedOut(96, { before: 12, blocks: 6, fuel: 24000, on }), some = await crowdedOut(96, { before: 12, blocks: 20, on }), more = await crowdedOut(192, { before: 18, blocks: 26, on });
  console.log('version 7, blocks in which the attacked land heard: none,', calm.heard.join(' '), '| 96 programs,', some.heard.join(' '), '| 192,', more.heard.join(' '));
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

/** The blocks of a crowdedOut in which no order of the two lands was taken, though orders waited: [their number, the least fuel of one]. */
const shutOut = (r) => { const x = r.orders.filter(([mine, , wait]) => mine === 0 && wait > 0); return [x.length, Math.min(...x.map(([, fuel]) => fuel))]; };
const SELF = { self: true, before: 18, blocks: 10 }, ONE_MORE = 500000; // what one more order of the flood may need

// Until row 9d4 this test held the opposite, on version 8: three blocks with no turn of a land, and the kill of block 4 in block 7.
test('192 programs of one owner told by orders to write to themselves change no key of either land: their owner\'s orders pile up and fill whole blocks, and every order of the lands is taken in the block it is taken in without them', { timeout: 60000 }, async () => {
  const calm = await crowdedOut(192, { ...SELF, feed: false }), storm = await crowdedOut(192, SELF), mine = (r) => r.orders.map(([n]) => n);
  console.log('192 that write to themselves: heard in blocks', storm.heard.join(' '), '| settlers left', storm.left.join(''), '| orders [of the lands, fuel of all, left waiting]', JSON.stringify(storm.orders));
  assert.ok(calm.left.at(-1) === 0 && calm.orders.every(([n, , wait]) => n >= 2 && wait === 0), JSON.stringify(calm.orders));
  assert.deepEqual([storm.heard, storm.left, storm.refused, mine(storm)], [calm.heard, calm.left, 0, mine(calm)]);
  for (let n = 0; n < SELF.blocks; n++) assert.deepEqual(storm.lands[n], calm.lands[n], 'block ' + n);
  // the flood is real: orders of its wait after every block, and three blocks at least are as good as full
  assert.ok(storm.orders.every(([, , wait]) => wait > 0) && storm.orders.filter(([, fuel]) => fuel > 16000000 - ONE_MORE).length >= 3, JSON.stringify(storm.orders));
  assert.ok(storm.runs.every((k) => k >= 15), storm.runs.join(' '));
});

test('on chain version 7, whose authors take orders as they came, the same orders fill whole blocks in which no turn of a land finds room', { timeout: 60000 }, async () => {
  const on = { chain: 7, inbox: OPEN_INBOX }, calm = await crowdedOut(192, { ...SELF, feed: false, on }), storm = await crowdedOut(192, { ...SELF, on }), [shut, least] = shutOut(storm);
  console.log('version 7: orders [of the lands, fuel of all, left waiting]', JSON.stringify(storm.orders), '| settlers left', storm.left.join(''), 'and without them', calm.left.join(''));
  assert.deepEqual([shutOut(calm)[0], calm.left.at(-1)], [0, 0]);
  assert.ok(shut >= 2 && least > 16000000 - ONE_MORE, JSON.stringify(storm.orders));
  assert.ok(storm.left.at(-1) > 0, 'the settlers live longer: ' + storm.left);
});
