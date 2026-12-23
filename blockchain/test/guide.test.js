// The two guides say what is true on a chain of version 8 (LANGUAGE.md, CHAIN.md): the example CHAIN.md begins with runs as
// it is written; the program an AI would write from the guide links, falls back to a message, refuses a stranger and
// keeps slots; one with copies tells a true copy and its owner; a reserve kept as the guide says is kept; a new version that changes what a key means loses nothing; and the figures the guides give are the ones in force.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ed25519 } from '../src/crypto.js';
import { compile, run, REASON_V2 } from '../src/box.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { GROUPS, LINKS, LIMITS_V6, MESSAGES, PARTS, SENDERS } from '../src/limits.js';
import { PRICES_V6 } from '../src/prices.js';
import { copyName } from '../src/registry.js';
import { linkBench, mine6, rule6 } from './link-programs.js';
import { yes } from './rules-scenario.js';
import { copyBench, seedOf } from './copy-programs.js';

const file = (name) => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const flat = (name) => file(name).replace(/\s+/g, ' ');
const n = (x) => x.toLocaleString('en-US');

test('the example under TO START in CHAIN.md runs as it is written, and gives what it says', async () => {
  const text = file('CHAIN.md'), from = text.indexOf('TO START'), lines = text.slice(from).split('\n').slice(1);
  const code = lines.slice(0, lines.findIndex((l) => !l.startsWith('    ')));
  assert.ok(code.length >= 10 && code[0].includes('import'));
  const root = new URL('../', import.meta.url);
  const last = code.pop(), want = last.slice(last.lastIndexOf("'", last.length - 2) + 1, -1);
  const script = [...code.map((l) => l.replaceAll("from './", `from '${root}`).replace("'CHARTER.md'", `new URL('CHARTER.md', '${root}')`)), 'export default ' + last.trim() + '\n'].join('\n');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-guide-'));
  try {
    fs.writeFileSync(path.join(dir, 'start.mjs'), script);
    assert.equal((await import(pathToFileURL(path.join(dir, 'start.mjs')).href)).default, want);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('programs written from LANGUAGE.md: its rule for links lets friends in and keeps strangers out, its call falls back to a message, its slots are taken by a mark', async () => {
  const text = file('LANGUAGE.md'), line = (start) => { const l = text.split('\n').find((x) => x.trim().startsWith(start)); assert.ok(l, start); return l.trim().split('      //')[0]; };
  const MILL = {
    source: `${line('entry fn let_in(x)')}
entry fn friends(x) { if caller() != slice(self(), 0, 64) { fail("owner only"); } write(join([self(), "/friends"], ""), x); return 0; }
entry fn grind(x) { let k = join([self(), "/n"], ""); let n = 0; if exists(k) { n = read(k); } write(k, n + x); return n + x; }
fn main(x) { return 0; }
`, reach: { write: ['{self}/*'] }, inbox: { entry: 'grind', fuel: 1500, queue: 10, sender: 2 }, links: { entry: 'let_in', fuel: 700 },
  };
  const B = await linkBench(ed25519, { people: 3, count: 2 }), mill = B.name(0, 'mill');
  const FARM = { source: `entry fn ask(x) { return link("${mill}"); }\nentry fn work(x) { ${line('let r = attempt("thing.mill:grind"').replaceAll('thing.mill', mill)} return 0; }\nfn main(x) { return 0; }\n`, reach: {} };
  assert.equal(compile(MILL.source, 6).ok, true);
  await B.order(B.p(0), mine6('mill', MILL));
  for (const i of [1, 2]) await B.order(B.p(i), mine6('farm', { ...FARM }));
  await B.call(0, mill, 'friends', { [B.name(1, 'farm')]: true });
  assert.deepEqual((await B.block()).reasons, [0, 0, 0, 0]);
  for (const i of [1, 2]) await B.call(i, B.name(i, 'farm'), 'ask', 0);
  await B.block();
  assert.deepEqual(B.linksOf(await B.block()).answers.map((x) => [x.from, x.reason]).sort(), [[B.name(1, 'farm'), 0], [B.name(2, 'farm'), R.linkRefused]].sort());
  // the same rule of a program that never wrote a list of friends: it answers, it does not fault; and lets anyone in when its own are there
  const bare = compile(MILL.source, 6).program, asked = (size) => { const r = run(bare, JSON.stringify({ from: 'b.farm', brings: 1, size, room: 16 - size }), { name: 'a.mill', reach: MILL.reach, entry: 'let_in', fuel: MILL.links.fuel }); return [r.ending, r.result]; };
  assert.deepEqual([asked(1), asked(4)], [[0, 'false'], [0, 'true']]);
  for (const i of [1, 2]) await B.call(i, B.name(i, 'farm'), 'work', 0);
  await B.block();
  assert.equal(B.json(mill + '/n'), 3, 'the friend, live');
  await B.block();
  assert.equal(B.json(mill + '/n'), 6, 'the stranger, by message a block later');
  // the declaration of slots the guide shows is one the chain takes
  const entries = JSON.parse(/entries (\{"put":.*?\}\})\./.exec(text.replace(/\s+/g, ' '))[1]);
  await B.order(B.p(0), mine6('post', { source: 'entry fn put(x) { write(join([self(), "/box/", caller(), "/x"], ""), x); return exists(join([self(), "/taken/", caller()], "")); }\nfn main(x) { return 0; }\n', reach: { write: ['{self}/*'] }, entries }));
  assert.deepEqual((await B.block()).reasons, [0]);
  await B.call(2, B.name(0, 'post'), 'put', 5);
  assert.deepEqual([(await B.block()).reasons, B.json(B.name(0, 'post') + '/box/' + B.pub(2) + '/x')], [[0], 5]);
  assert.deepEqual(B.checks, []);
});

test('programs written from LANGUAGE.md with copies: a copy knows its owner and another true copy, a reserve is kept by the fuel used, and by what fuel() shows it is not', async () => {
  const text = flat('LANGUAGE.md'), isLand = file('LANGUAGE.md').split('\n').find((l) => l.trim().startsWith('fn isLand(p)')).trim(), owner = 'slice(self(), len(self()) - 64, len(self()))';
  assert.ok(text.includes("A copy's OWNER is " + owner + ', in the rule itself a fault: ask isLand(self()) first') && text.includes('let f = fuel(); first'));
  const LAND = { name: 'land', copies: true, reach: { read: ['*'], write: ['{self}/*'] }, source: `${isLand}
entry fn who(x) { write(join([self(), "/who/", caller()], ""), {caller: isLand(caller()), owner: caller() == ${owner}, self: isLand(self())}); return 0; }
view fn is(x) { let out = []; for p in x { push(out, isLand(p)); } return out; }
fn main(x) { return 0; }
` };
  const WORK = (test) => ({ reach: { write: ['{self}/*'] }, source: `entry fn work(x) { let f = fuel(); let n = 0; while ${test} { n = n + 1; } write(join([self(), "/n"], ""), n); return n; }\nfn main(x) { return 0; }\n` });
  const B = await copyBench(ed25519, { people: 2, count: 2, seeds: [seedOf(LAND)] }), at = (i) => copyName('land', B.pub(i));
  assert.deepEqual((await B.view(at(0), 'is', [at(0), at(1), 'chain.land', B.name(0, 'land'), B.pub(0), 'thing.land'])), [true, true, false, false, false, false]);
  await B.order(B.p(0), mine6('asks', { reach: {}, source: `entry fn go(x) { return call("${at(0)}:is", [caller(), self()]); }\nfn main(x) { return 0; }\n` }));
  await B.order(B.p(0), mine6('used', WORK('f - fuel() < 450000')));
  await B.order(B.p(0), mine6('shown', WORK('fuel() > 50000')));
  assert.deepEqual((await B.block()).reasons, [0, 0, 0]);
  await B.call(0, at(0), 'who', null); await B.call(1, at(0), 'who', null); await B.call(1, 'chain.land', 'who', null);
  await B.call(0, B.name(0, 'used'), 'work', null); await B.call(0, B.name(0, 'shown'), 'work', null);
  const { block } = await B.block(), of = (i) => block.receipts[block.orders.findIndex((o) => o.program === B.name(0, i))];
  assert.deepEqual([of('used').ending, of('shown').ending, B.json(B.name(0, 'shown') + '/n')], [0, 2, null]);
  assert.ok(B.json(B.name(0, 'used') + '/n') > 0);
  assert.deepEqual([at(0) + '/who/' + B.pub(0), at(0) + '/who/' + B.pub(1), 'chain.land/who/' + B.pub(1)].map((k) => B.json(k)), [{ caller: false, owner: true, self: true }, { caller: false, owner: false, self: true }, null], 'the rule itself has no owner: the guide says to ask isLand(self()) first');
  assert.deepEqual(B.checks, []);
});

/** A store of wood each participant has: `load` what it reads, `put` the record it writes, `sold` and `bought` the amount an input says. */
const STORE = ({ load, put, sold, bought, pass }) => ({
  name: 'store', copies: true, reach: { write: ['{self}/*'] }, links: { entry: 'let_in', fuel: 700 },
  source: `fn k() { return join([self(), "/s"], ""); }
fn load() { let s = {wood: 100}; if exists(k()) { s = read(k()); } ${load} }
fn keep(n) { write(k(), ${put}); return n; }
entry fn touch(x) { return keep(load()); }
entry fn sell(x) { return keep(load() - ${sold}); }
entry fn buy(x) { call(join([x.of, ":sell"], ""), ${pass}); return keep(load() + ${bought}); }
entry fn ask(p) { return link(p); }
entry fn let_in(x) { return true; }
fn main(x) { return 0; }
`,
});
const UNITS = STORE({ load: 'return s.wood;', put: '{wood: n}', sold: 'x.n', bought: 'x.n', pass: '{n: x.n}' });
const TENTHS = STORE({ load: 'if has(s, "tenths") { return s.tenths; } return s.wood * 10;', put: '{tenths: n}', sold: 'x.n', bought: 'x.n', pass: '{n: x.n}' });

test('a new version runs everywhere from the start of its block, as both guides say: one that changes what a key and a value mean, reading what the old text wrote, loses nothing between two linked copies, in one vote', async () => {
  assert.ok(flat('LANGUAGE.md').includes('from the start of one block every copy runs the new one, in orders, messages and calls alike') && flat('LANGUAGE.md').includes('the new one must read both'));
  assert.ok(flat('CHAIN.md').includes('IN FORCE one day after the approval, in orders, messages and calls alike'));
  /** The wood of two linked stores, in tenths, after p0 bought of p1 in the block each version came into force. */
  const play = async (steps) => {
    const B = await copyBench(ed25519, { people: 3, count: 2, seeds: [seedOf(UNITS)] }), at = (i) => copyName('store', B.pub(i)), sums = [];
    const good = async () => { const b = await B.block(); assert.deepEqual(b.reasons, b.reasons.map(() => 0)); };
    for (const i of [0, 1, 2]) await B.call(i, at(i), 'touch', null);
    await B.call(0, at(0), 'ask', at(1));
    await good(); await good();
    for (const [n, [p, x, touched]] of steps.entries()) {
      await B.order(B.p(2), rule6(p)); await good();
      for (const i of [0, 1, 2]) await B.order(B.p(i), yes(n + 1));
      await good();
      const from = (await B.a.proposal(n + 1)).at;
      while (B.a.head.height + 1 < from) await good();
      if (touched) await B.call(1, at(1), 'touch', null); // its record is of the new text already
      await B.call(0, at(0), 'buy', { of: at(1), ...x });
      await good();
      assert.equal((await B.a.proposal(n + 1)).state, 'in force');
      sums.push([0, 1].reduce((s, i) => { const r = B.json(at(i) + '/s'); return s + (r.tenths ?? r.wood * 10); }, 0));
    }
    assert.deepEqual(B.checks, []);
    return sums;
  };
  for (const touched of [false, true]) assert.deepEqual(await play([[TENTHS, { n: 10 }, touched]]), [2000], 'p1 gives 10 tenths, p0 takes 10 tenths');
});

test('the figures and the codes the guides give are the ones in force', () => {
  const lang = flat('LANGUAGE.md'), chain = flat('CHAIN.md');
  for (const w of ['link(name)', 'unlink(name)', 'linked(name)', 'height()', '{slot}', '"waits"', '"stands"', 'give and compare height()', '"from": ["chain.land.*"]: of these alone', 'others ' + R.notNamed, 'at most ' + GROUPS.programs + ' programs', n(GROUPS.own) + ' fuel for each program', n(GROUPS.fuel) + ' at most',
    'for ' + LINKS.idle + ' blocks closes itself', 'At most ' + LINKS.per + ' links, ' + LINKS.waits + ' of them waiting', LINKS.asks + ' asks wait 372', 'At most ' + LIMITS_V6.slots + ' places', 'asks (1/' + GROUPS.asks + ')', 'strangers\' orders (1/' + GROUPS.others + ')',
    'links closed after ' + LINKS.idle + ' blocks', 'only while ' + n(GROUPS.own) + ' more fit', 'let in only lands your owner named', 'THE SENDER PAYS ' + n(PRICES_V6.send), 'unlink ' + n(PRICES_V6.unlink), 'link ' + n(PRICES_V6.ask + PRICES_V6.open), '+ ' + PRICES_V6.along + ' along a link', 'linked ' + PRICES_V6.linked]) assert.ok(lang.includes(w), w);
  for (const code of [R.noLinks, R.linkedAlready, R.tooManyAsks, R.tooManyLinks, R.linkRefused, R.badSlots, R.badLinks, R.groupSpent, R.closedBySide, R.closedByDisuse, R.nothingToClose, REASON_V2.slotOnly]) assert.ok(new RegExp('\\b' + code + '\\b').test(lang), 'LANGUAGE.md: ' + code);
  for (const w of ['{kind: "unlink"', 'links: {entry, fuel}', '(to ' + n(LINKS.most) + ')', 'programFuel (' + n(GROUPS.own), 'groupFuel (' + n(GROUPS.fuel), 'node.link(a, b)', 'node.links(name)', 'faberSeed(6)', 'copies?: true', 'chain: 8', '(' + n(MESSAGES.fuel) + ' fuel: ' + { 2: 'half' }[PARTS.rules] + ' first for groups made only of rules and their copies', 'The price is back if the thing changed, else destroyed','from?}', '1 to ' + SENDERS.from + ' full names', '["chain.land.*"]', 'refused (' + R.notNamed + ') before they take a place or fuel', 'is as safe as what that text sends', '(' + R.copiesDiffer + ')', 'copy: a participant', 'by message or by a slot for each caller']) assert.ok(chain.includes(w), 'CHAIN.md: ' + w);
});
