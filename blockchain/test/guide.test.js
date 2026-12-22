// The two guides say what is true on a chain of version 6 (LANGUAGE.md, CHAIN.md): the example CHAIN.md begins with runs as
// it is written; the program an AI would write from the guide links, falls back to a message, refuses a stranger and
// keeps slots; and the figures the guides give are the ones in force.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ed25519 } from '../src/crypto.js';
import { compile, run, REASON_V2 } from '../src/box.js';
import { CHAIN_REASON as R } from '../src/chain.js';
import { GROUPS, LINKS, LIMITS_V6 } from '../src/limits.js';
import { PRICES_V6 } from '../src/prices.js';
import { linkBench, mine6 } from './link-programs.js';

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

test('the figures and the codes the guides give are the ones in force', () => {
  const lang = flat('LANGUAGE.md'), chain = flat('CHAIN.md');
  for (const w of ['link(name)', 'unlink(name)', 'linked(name)', 'height()', '{slot}', '"waits"', '"stands"', 'give and compare height()', 'at most ' + GROUPS.programs + ' programs', n(GROUPS.own) + ' fuel for each program', n(GROUPS.fuel) + ' at most',
    'for ' + LINKS.idle + ' blocks closes itself', 'At most ' + LINKS.per + ' links, ' + LINKS.waits + ' of them waiting', LINKS.asks + ' asks wait 372', 'At most ' + LIMITS_V6.slots + ' places', 'asks (1/' + GROUPS.asks + ')', 'strangers\' orders (1/' + GROUPS.others + ')',
    'THE SENDER PAYS ' + n(PRICES_V6.send), 'unlink ' + n(PRICES_V6.unlink), 'link ' + n(PRICES_V6.ask + PRICES_V6.open), '+ ' + PRICES_V6.along + ' along a link', 'linked ' + PRICES_V6.linked]) assert.ok(lang.includes(w), w);
  for (const code of [R.noLinks, R.linkedAlready, R.tooManyAsks, R.tooManyLinks, R.linkRefused, R.badSlots, R.badLinks, R.groupSpent, R.closedBySide, R.closedByDisuse, R.nothingToClose, REASON_V2.slotOnly]) assert.ok(new RegExp('\\b' + code + '\\b').test(lang), 'LANGUAGE.md: ' + code);
  for (const w of ['{kind: "unlink"', 'links: {entry, fuel}', '(to ' + n(LINKS.most) + ')', 'programFuel (' + n(GROUPS.own), 'groupFuel (' + n(GROUPS.fuel), 'node.link(a, b)', 'node.links(name)', 'faberSeed(6)', 'by message or by a slot for each caller']) assert.ok(chain.includes(w), 'CHAIN.md: ' + w);
});
