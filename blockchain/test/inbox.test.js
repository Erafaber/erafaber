// An inbox that says who may write to it (blockchain/CONTRACT.md row 9d2), chain version 8: the recorded scenario of
// inbox-scenario.js, its head in inbox-head.json; what a list may hold, and what is refused, on versions 7 and 8; which
// names an item takes, against the same rule written another way, and on the chain against names made to look like the
// named ones; a list that changes in the block a message is sent in; the block's draw; and an inbox flooded by hundreds
// of messages a block of programs it does not name, whose every block is what it is without them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ed25519, hash } from '../src/crypto.js';
import { CHAIN_REASON as R, blockHash, blockSigText, drawText, genesisShape, makeGenesis } from '../src/chain.js';
import { canon, parseCanon } from '../src/canon.js';
import { SENDERS } from '../src/limits.js';
import { faberSeed } from '../src/faber.js';
import { copyName } from '../src/registry.js';
import { takes } from '../src/reach.js';
import { linkBench, mine6, rule6, thing6 } from './link-programs.js';
import { SENDER } from './message-programs.js';
import { copyBench, seedOf } from './copy-programs.js';
import { desk, inboxScenario } from './inbox-scenario.js';

const J = (v) => JSON.stringify(v);
const mail = (b) => b.block.messages || { lost: [], refused: [], runs: [] };
const FAN = { ...SENDER, name: 'fan', copies: true };
/** The program with a text of its own: the chain takes the same text and declaration once. */
const apart = (p, note) => ({ ...p, source: p.source + '// ' + note + '\n' });

test('the recorded scenario: refused before places, the draw among the named, a list changed by an install and by a vote with messages waiting; three nodes agree on every block, and one from the snapshot of each height reaches the same head: the recorded one', { timeout: 60000 }, async () => {
  const r = await inboxScenario(ed25519);
  assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.what + ': got ' + J(c.got) + ', want ' + J(c.want)), []);
  assert.ok(r.checks.length >= 24 && r.bench.genesis.chain === 8, r.checks.length + ' checks');
  const record = JSON.parse(fs.readFileSync(new URL('./inbox-head.json', import.meta.url), 'utf8'));
  assert.deepEqual([r.head.height, r.head.hash, r.head.state, hash(r.heads.join('\n'))], [record.height, record.hash, record.state, record.heads], 'the recorded head (inbox-record.mjs)');
});

test('what a list may hold: names of programs and their beginnings up to a dot and *, each once, 1 to 16, {owner} only where the program has one; version 7 knows no such field', async () => {
  const B = await linkBench(ed25519, { people: 3, count: 2, chain: 8, day: 50 }), key = B.pub(2), long = 'n'.repeat(64);
  for (const i of [0, 1, 2]) await B.order(B.p(i), { kind: 'deposit', amount: 100, from: 'locked' });
  await B.block();
  let n = 0;
  const KINDS = { mine: (from) => mine6('m', desk(from)), rule: (from) => rule6({ ...apart(desk(from), 'r' + n), name: 'r' + n++ }), copies: (from) => rule6({ ...apart(desk(from), 'c' + n), name: 'c' + n++, copies: true }) };
  const at = async (from, kind = 'mine', i = 0) => { const r = await B.offer(B.p(i), KINDS[kind](from)); assert.equal(r.ok, true, r.text); return (await B.block()).reasons[0]; };
  const many = (k) => Array.from({ length: k }, (_, i) => 'thing.t' + i);
  for (const from of [['chain.*'], ['chain.land.*'], ['chain.land'], ['chain.land.' + key], ['thing.*'], ['thing.x'], ['home.*'], ['home.' + key + '.*'], ['home.' + key + '.x'], [key + '.*'], [key + '.x'], ['{self}'], ['{owner}.*'], ['{owner}.x'], ['chain.land.{owner}'], ['home.{owner}.*'], ['home.{owner}.x'],
    ['chain.*', 'chain.land.*'], many(SENDERS.from), ['chain.' + long + '.' + key]]) assert.equal(await at(from), 0, J(from));
  assert.equal(('chain.' + long + '.' + key).length, SENDERS.name);
  for (const from of [[], ['*'], [''], ['.*'], ['chain.land*'], ['chain'], ['chain.'], ['chain..*'], ['chain.*.*'], ['chain.land.*.x'], ['chain.land.x'], ['chain.land.' + key + '.*'], ['chain.*.' + key], ['thing.x.*'], ['thing.x.y'], ['home'], ['home.x'], ['home.' + key], ['home.x.*'], ['~sys.*'], ['~sys'], ['x.*'], ['x.y'], [key], [key.toUpperCase() + '.x'], [key.slice(1) + '.x'],
    ['{self}.*'], ['{self}*'], ['{owner}'], ['{caller}.x'], ['{slot}'], ['thing.{owner}'], ['chain.{owner}'], ['chain.{owner}.*'], ['chain.land', 'chain.land'], many(SENDERS.from + 1), ['thing.' + long + 'n'], ['thing.' + 'n'.repeat(5000)], ['thing.a b'], ['thing.\u00e9']]) assert.equal(await at(from), R.badInbox, J(from).slice(0, 200));
  for (const [i, from] of [['{owner}.*'], ['chain.land.{owner}'], ['home.{owner}.x']].entries()) assert.deepEqual([await at(from, 'rule', i), await at(from, 'copies', i)], [R.badInbox, 0], J(from));
  assert.equal(await at(['{self}'], 'rule', 1), 0);
  // the canonical order, whatever the order of the order
  assert.equal(await at(['thing.b', 'chain.*', 'thing.a', '{self}']), 0);
  assert.deepEqual((await B.a.versions(B.name(0))).at(-1).inbox, { entry: 'take', from: ['chain.*', 'thing.a', 'thing.b', '{self}'], fuel: 2000, queue: 50, sender: 20 });
  // no list of strings: no order
  for (const from of [null, 'chain.*', {}, [1], [['chain.*']], [null]]) { const r = await B.offer(B.p(0), mine6('m', desk(from === null ? undefined : from, 0, { from }))); assert.deepEqual([r.ok, r.why], [false, 'shape'], J(from)); }
  // another mistake in the inbox: the text names `from` among its fields
  for (const more of [{ form: ['chain.*'] }, { from: ['chain.*'], extra: 1 }]) { const r = await B.offer(B.p(0), mine6('m', desk(null, 0, more))); assert.deepEqual([r.ok, r.why], [false, 'shape']); assert.match(r.text, /inbox is \{entry, fuel, queue, sender, from\?\}/); }
  // versions 6 and 7: a field like any other they do not know
  for (const chain of [6, 7]) {
    const old = await linkBench(ed25519, { people: 2, count: 1, chain }), said = [];
    for (const inbox of [{ from: ['chain.*'] }, { form: ['chain.*'] }]) { const r = await old.offer(old.p(0), mine6('m', desk(null, 0, inbox))); said.push([r.ok, r.why, r.text]); }
    assert.deepEqual([said[0][0], said[0]], [false, said[1]]);
  }
  // a seed: the same, and its list already in order
  const g = (seeds, chain = 8) => makeGenesis('x', key, [faberSeed(6), ...seeds], { chain, day: 2, charter: 'c' }), seed = (from) => seedOf({ ...desk(from), name: 'd' });
  const made = g([seed(['thing.b', 'chain.*'])]);
  assert.deepEqual(made.seeds[1].inbox.from, ['chain.*', 'thing.b']);
  assert.throws(() => g([seed(['chain.*'])], 7), /seed program/);
  for (const from of [['thing.b', 'chain.*'], [], ['chain.*', 'chain.*'], ['chain.d*'], 'chain.*']) { const x = structuredClone(made); x.seeds[1].inbox.from = from; assert.notEqual(genesisShape(x), '', J(from)); }
  assert.equal(genesisShape(made), '');
  assert.deepEqual(B.checks, []);
});

test('whom a list takes, for every kind of name: as the same rule written with whole strings', () => {
  const a = 'a'.repeat(64), b = 'b'.repeat(64);
  const names = ['chain.land', 'chain.land.' + a, 'chain.land.' + b, 'chain.lands', 'chain.lands.' + a, 'chain.lan.' + a, 'chain.x', 'thing.x', 'thing.xy', 'thing.land', 'home.' + a + '.x', 'home.' + b + '.x', a + '.x', a + '.xy', b + '.x', a + '.land', 'chain.' + a, 'thing.' + a];
  const items = ['chain.*', 'chain.land.*', 'chain.land', 'chain.land.' + a, 'thing.*', 'thing.x', 'home.*', 'home.' + a + '.*', 'home.' + a + '.x', a + '.*', a + '.x', '{self}', '{owner}.*', '{owner}.x', 'chain.land.{owner}', 'home.{owner}.*', 'home.{owner}.x'];
  const ownerOf = (n) => { const p = n.split('.'); return p[0] === 'thing' || p[0] === 'home' ? null : p[0] === 'chain' ? (p.length === 3 ? p[2] : null) : p[0]; };
  const want = (item, to, from) => { const o = ownerOf(to); if (item.includes('{owner}') && o === null) return false; const s = item.replace('{self}', to).replace('{owner}', o); return s.endsWith('*') ? from.startsWith(s.slice(0, -1)) : from === s; };
  let yes = 0;
  for (const item of items) for (const to of names) for (const from of names) { assert.equal(takes([item], to, from), want(item, to, from), [item, to, from].join(' ')); if (want(item, to, from)) yes++; }
  assert.ok(yes > 300, String(yes));
  assert.equal(takes(['thing.x', 'chain.land.*'], 'thing.x', 'chain.land.' + a), true);
  assert.equal(takes([], 'thing.x', 'thing.x'), false);
});

test('names made to look like the named ones take no place: a participant\'s own program, a thing home only, a rule whose name begins alike, the rule under its own name; no field of a value counts', async () => {
  const B = await copyBench(ed25519, { people: 5, chain: 8, count: 2, seeds: ['land', 'lands', 'lan'].map((n) => seedOf({ ...apart(FAN, n), name: n })) }), box = B.name(0, 'box'), me = B.pub(1);
  await B.order(B.p(0), mine6('box', desk(['chain.land.*'])));
  await B.order(B.p(1), mine6('land', SENDER));
  await B.order(B.p(1), thing6({ ...SENDER, name: 'land' })); // nobody is a validator yet: it is home only at once
  await B.block();
  assert.equal((await B.a.proposal(1)).state, 'home only');
  const like = [me + '.land', 'home.' + me + '.land', 'chain.land', copyName('lan', me), copyName('lands', me)], real = [copyName('land', me), copyName('land', B.pub(2))];
  for (const from of [...like, ...real]) await B.call(1, from.startsWith('home.') ? 'thing.land' : from, 'send_all', [[box, 1, 1], [box, { from: real[0], stamp: { from: real[0] } }, 1]]);
  let b = await B.block();
  assert.deepEqual(b.reasons, Array(7).fill(0));
  assert.deepEqual([mail(b).refused.map((x) => [x.from, x.reason]).sort(), (await B.a.messages(box)).first.map((x) => x.from).sort()], [like.flatMap((x) => [[x, R.notNamed], [x, R.notNamed]]).sort(), real.flatMap((x) => [x, x]).sort()]);
  b = await B.block();
  assert.deepEqual([mail(b).runs.length, B.json(box + '/by/' + real[1])], [1, 1], 'its number is counted, and the value that is none fails alone');
  assert.deepEqual(B.checks, []);
});

test('the list counts as the block ends: a message sent before its receiver names its sender, or stops naming it, in the same block is refused (382), one to a program that had no inbox as ever (363)', async () => {
  const B = await linkBench(ed25519, { people: 3, count: 2, chain: 8 }), to = (n) => B.name(0, n), s = B.name(1, 's');
  await B.order(B.p(1), mine6('s', SENDER));
  await B.order(B.p(0), mine6('opens', desk(['chain.*'])));
  await B.order(B.p(0), mine6('closes', desk([s])));
  await B.order(B.p(0), mine6('starts', { ...SENDER }));
  await B.block();
  const send = () => B.call(1, s, 'send_all', ['opens', 'closes', 'starts', 'new'].map((n) => [to(n), 1, 1]));
  await send();
  await B.order(B.p(0), mine6('opens', apart(desk([s]), 'opens')));
  await B.order(B.p(0), mine6('closes', apart(desk(['chain.*']), 'closes')));
  for (const n of ['starts', 'new']) await B.order(B.p(0), mine6(n, apart(desk([s]), n)));
  let b = await B.block();
  const reasons = (x) => mail(x).refused.map((m) => [m.to, m.reason]);
  assert.deepEqual([b.reasons, reasons(b)], [[0, 0, 0, 0, 0], [[to('opens'), R.notNamed], [to('closes'), R.notNamed], [to('starts'), R.noInbox], [to('new'), R.noInbox]]]);
  await send();
  b = await B.block();
  assert.deepEqual(reasons(b), [[to('closes'), R.notNamed]]);
  assert.deepEqual(B.checks, []);
});

/** Six copies of a rule write twice a block each to an inbox of three places; `flood` strangers' orders send it as many messages besides. */
async function flooded(from, flood) {
  const STRANGERS = 60, EACH = 6, B = await copyBench(ed25519, { name: 'erafaber-flood-test', people: 7 + STRANGERS, chain: 8, count: 2, day: 100, seeds: [seedOf(FAN)] }), box = B.name(0, 'box'), out = [];
  await B.order(B.p(0), mine6('box', desk(from, 0, { queue: 3, sender: 2 })));
  for (let i = 7; i < 7 + STRANGERS; i++) await B.order(B.p(i), mine6('s', SENDER));
  await B.block();
  for (let n = 0; n < 8; n++) {
    if (flood) for (let i = 7; i < 7 + STRANGERS; i++) await B.call(i, B.name(i, 's'), 'send_all', [[box, n, EACH]]);
    // an owner's program that is not named must not take its named one's turn
    if (flood && n === 0) await B.order(B.p(1), mine6('s', SENDER));
    if (flood && n > 0) await B.call(1, B.name(1, 's'), 'send_all', [[box, 1, 5]]);
    for (let i = 1; i < 7; i++) await B.call(i, copyName('fan', B.pub(i)), 'send_all', [[box, 100 * n + i, 2]]);
    const b = await B.block(), m = mail(b);
    assert.ok(b.reasons.every((r) => r === 0), String(b.reasons));
    out.push({
      runs: m.runs, lost: m.lost, draw: b.block.draw, count: (await B.a.messages(box)).count, waits: (await B.a.messages(box)).first.map((x) => [x.from, x.number, x.value]),
      refused: m.refused.filter((x) => x.from.startsWith('chain.')), strangers: m.refused.filter((x) => !x.from.startsWith('chain.')).map((x) => x.reason),
      keys: JSON.parse(B.a.snapshotText()).pairs.filter(([k]) => k.startsWith(box + '/')),
    });
  }
  assert.deepEqual(B.checks, []);
  return out;
}

test('an inbox that names its senders under 360 messages a block of 60 other owners: its runs, its queue, whom the draw gives its places, what it spends and what it holds are, block by block, those of the same chain without them', { timeout: 60000 }, async () => {
  const NAMED = ['chain.fan.*'], calm = await flooded(NAMED, false), storm = await flooded(NAMED, true), first = new Set();
  for (const [n, s] of storm.entries()) {
    assert.deepEqual({ ...s, strangers: [] }, calm[n], 'block ' + n);
    assert.ok(s.strangers.length >= 360 && s.strangers.every((r) => r === R.notNamed));
    assert.equal(s.count, 3);
    first.add(s.waits.map((x) => x[0]).sort().join());
  }
  assert.ok(first.size > 3, 'the places go round: ' + first.size);
  // the same inbox without its list: the flood takes places
  const open = await flooded(null, true);
  assert.ok(open.some((s) => s.waits.some((x) => !x[0].startsWith('chain.'))));
});

test('the draw of a full inbox is the block\'s: a block that hides it, brings another or brings one nothing drew is refused by every node', async () => {
  const B = await copyBench(ed25519, { people: 6, chain: 8, count: 2, seeds: [seedOf(FAN)] }), box = B.name(0, 'box');
  await B.order(B.p(0), mine6('box', desk(['chain.fan.*'], 0, { queue: 2 })));
  await B.block();
  const signed = async (b) => { b.sig = await B.keys.author.sign(blockSigText(blockHash(b))); return canon(b); }, node = B.nodes[1];
  const forged = async (text, change) => { const b = parseCanon(text); await change(b); const r = await node.receive(await signed(b)); return [r.ok, r.why]; };
  for (let i = 1; i < 6; i++) await B.call(i, copyName('fan', B.pub(i)), 'send_all', [[box, 1, 1]]);
  let made = await B.a.author();
  assert.notEqual(parseCanon(made.text).draw, undefined);
  assert.deepEqual(await forged(made.text, (b) => { delete b.draw; }), [false, 'draw']);
  assert.deepEqual(await forged(made.text, async (b) => { b.draw = await B.keys.author.sign(drawText(B.gh, b.height + 1)); }), [false, 'draw']);
  assert.equal((await node.receive(made.text)).ok, true);
  await B.call(1, copyName('fan', B.pub(1)), 'send_all', [[box, 1, 1]]);
  made = await B.a.author();
  assert.equal(parseCanon(made.text).draw, undefined, 'a place for all: nothing is drawn');
  assert.deepEqual(await forged(made.text, async (b) => { b.draw = await B.keys.author.sign(drawText(B.gh, b.height)); }), [false, 'draw']);
  assert.equal((await node.receive(made.text)).ok, true);
});
