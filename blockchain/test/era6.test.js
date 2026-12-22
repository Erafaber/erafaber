// Era version 6 (blockchain/CONTRACT.md row 9b, "Versions of the box"; LANGUAGE.md) in the box alone: what it has that
// version 5 has not; which store a run is answered from for each key, slots included, against a model; what a pure call
// can learn; what an ask, a call along a link, a slot call and a close cost; and what era6.json holds. The vectors run
// in Node here (vectors.test.js) and in Chromium by engines.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, run, ENDING, REASON, REASON_V2, VERSION, VERSIONS } from '../src/box.js';
import { PRICES_V5, PRICES_V6 } from '../src/prices.js';
import { LINKS } from '../src/limits.js';
import { lcg } from './samples.js';

const OWN = { read: ['*'], write: ['{self}/*'] };
const six = (source, input = 'null', o = {}) => run(source, input, { version: 6, name: 'a.p', reach: OWN, ...o });

test('version 6 is the newest; version 5 has none of its built-ins, and it keeps every price of version 5 but send()\'s', () => {
  assert.deepEqual([VERSION, VERSIONS.at(-1)], [6, 6]);
  for (const call of ['link("b.q")', 'unlink("b.q")', 'linked("b.q")', 'height()']) {
    assert.equal(compile(`fn main(x) { return ${call}; }`, 5).reason, REASON.unknownName, call);
    assert.equal(compile(`fn main(x) { return ${call}; }`, 6).ok, true, call);
  }
  for (const k of Object.keys(PRICES_V5)) if (!['version', 'send'].includes(k)) assert.equal(PRICES_V6[k], PRICES_V5[k], k);
});

const SLOTTED = `entry fn put(x) { return look(x); }
entry fn work(x) { return look(x); }
fn look(x) {
  let out = [];
  for q in x.scans { push(out, scan(q[0], q[1], q[2])); }
  for k in x.keys { if exists(k) { push(out, read(k)); } else { push(out, null); } }
  return out;
}
fn main(x) { return 0; }
`;
test('which store answers for each key, against a model: a slot entry sees its caller\'s slot live and all else as the last block left it; the program sees everything of its own live but the slots', () => {
  const next = lcg(6), names = ['a.p', 'a.pp', 'b.q', 'c'], entries = { put: { read: ['*'], write: ['{self}/box/{slot}/*', '{self}/desk/{slot}/*'] } };
  const all = [];
  for (const p of ['box', 'desk', 'boxes', 'a']) for (const n of names) for (const k of ['1', '2/3', '9']) all.push(['f.b', p, n, k].join('/'));
  for (const k of ['f.b/box', 'f.b/z', 'f.b/box/', 'f.bb/box/a.p/1', 'a.p/box/a.p/1', 'z']) all.push(k);
  const caller = `entry fn go(x) { return call("f.b:put", x); }\nfn main(x) { return 0; }\n`;
  let differ = 0;
  for (let round = 0; round < 60; round++) {
    const store = {}, before = {};
    for (const k of all) { const w = next() % 4; if (w & 1) store[k] = String(next() % 1000); if (w & 2) before[k] = String(next() % 1000); }
    const slotOf = (k, who) => ['f.b/box/', 'f.b/desk/'].some((p) => k.startsWith(who === null ? p : p + who + '/'));
    const views = { slot: (k) => (slotOf(k, 'a.p') ? store[k] : before[k]), own: (k) => (k.startsWith('f.b/') && !slotOf(k, null) ? store[k] : before[k]) };
    const prefixes = ['f.b/', 'f.b/b', 'f.b/box/', 'f.b/box/a.p', 'f.b/box/a.p/', 'f.b/box/b.q/', 'f.b/desk/', 'f.', '', 'z'];
    const scans = Array.from({ length: 12 }, () => { const p = prefixes[next() % prefixes.length], from = all[next() % all.length]; return [p, next() % 2 && from.startsWith(p) ? from : null, 1 + next() % 30]; });
    const x = { keys: all, scans };
    const programs = { 'f.b': { era: 6, reach: OWN, entries, source: SLOTTED } };
    const model = (view) => [...scans.map(([p, a, n]) => all.filter((k) => view(k) !== undefined && k.startsWith(p) && (a === null || k > a)).sort((u, v) => (u < v ? -1 : 1)).slice(0, n)), ...all.map((k) => (view(k) === undefined ? null : Number(view(k))))];
    const bySlot = six(caller, JSON.stringify(x), { entry: 'go', programs, store, before }), own = six(SLOTTED, JSON.stringify(x), { name: 'f.b', entry: 'work', entries, store, before });
    assert.equal(bySlot.ending, ENDING.ok, bySlot.text);
    assert.equal(own.ending, ENDING.ok, own.text);
    assert.deepEqual(JSON.parse(bySlot.result), model(views.slot), 'a slot entry, round ' + round);
    assert.deepEqual(JSON.parse(own.result), model(views.own), 'the program itself, round ' + round);
    if (bySlot.result !== own.result) differ++;
  }
  assert.ok(differ > 50);
});

test('a pure call learns the block\'s number and the callee\'s own links, nothing of who else is in a group; linked() tells a program of its own links alone', () => {
  const programs = { 'b.q': { era: 6, reach: OWN, source: 'view fn see(x) { return [height(), linked("a.p"), linked("c.r"), linked("d.s")]; } fn main(x) { return 0; }' } };
  const r = six('fn main(x) { return [call("b.q:see", 0), linked("b.q"), linked("c.r")]; }', 'null', { programs, height: 9, links: { 'a.p b.q': 'stands', 'b.q c.r': 'stands' } });
  assert.equal(r.result, '[[9,"stands","stands","none"],"stands","none"]');
});

test('the fuel of an ask, an acceptance, a call along a link, a slot call and a close, beside the study\'s 365 for opening a link', () => {
  const Q = 'entry fn add(x) { return x; } entry fn put(x) { let k = join([self(), "/box/", caller()], ""); return x; } entry fn yes(x) { return true; } fn main(x) { return 0; }';
  const entries = { put: { read: [], write: ['{self}/box/{slot}/*'] } };
  const programs = { 'ownr.q': { era: 6, reach: OWN, entries, links: { fuel: 200 }, source: Q }, 'ownr.r': { era: 6, reach: OWN, source: Q } };
  const o = { name: 'ownr.p', programs, links: { 'ownr.p ownr.q': 'stands' } };
  const fuel = (body) => { const r = six(`fn main(x) { ${body} return 0; }`, 'null', o); assert.equal(r.ending, ENDING.ok, r.text); return r.fuel; };
  const more = (body) => fuel(body + body) - fuel(body);
  const accept = six(Q, '{"brings":1,"from":"ownr.p","room":15,"size":1}', { name: 'ownr.q', entry: 'yes' });
  const got = {
    ask: more('link("ownr.q");'), 'ask that no rule can answer': more('link("ownr.r");'), accept: accept.fuel, along: more('call("ownr.q:add", 1);'), slot: more('call("ownr.q:put", 1);'), close: more('unlink("ownr.q");'),
    'linked()': more('linked("ownr.q");'),
  };
  // an ask pays for all that may follow it: the deciding, the link's keys and the groups found again twice
  assert.ok(got.ask >= PRICES_V6.ask + PRICES_V6.open + 200, 'the ask: ' + got.ask);
  assert.ok(got.along < 500 && got.slot < 500 && got.close >= PRICES_V6.unlink, JSON.stringify(got));
  assert.ok(LINKS.each >= PRICES_V6.open);
  console.log('fuel, version 6: ' + Object.entries(got).map(([k, v]) => k + ' ' + v).join(', ') + ' (the study: 365 to open a link)');
});

test('era6.json holds what version 6 adds: links read, asked and closed, calls along them, who sends, slots, the block\'s number', () => {
  const era6 = JSON.parse(fs.readFileSync(new URL('./vectors/era6.json', import.meta.url), 'utf8'));
  assert.ok(era6.length >= 47, era6.length + ' vectors');
  for (const w of ['linked()', 'height()', 'version 5 has no link', 'a chain of calls along links', 'a link that waits does not serve', 'not entered again', 'spends its caller\'s fuel', 'its own: its name, its numbers', 'only that', 'slot entry needs no link', 'no other caller\'s slot', 'as the last block left them', 'a participant has a slot']) assert.ok(era6.some((v) => v.id.includes(w)), w);
  const reasons = new Set(era6.map((v) => v.reason));
  for (const r of [REASON_V2.noLink, REASON_V2.slotOnly, REASON_V2.outsideReach, REASON_V2.beyondAllowance, REASON_V2.viewWrites, REASON_V2.reachInvalid]) assert.ok(reasons.has(r), 'reason ' + r);
  assert.ok(era6.some((v) => v.used && v.used.length === 2) && era6.some((v) => v.messages && v.messages.some((m) => m.kind === 'ask')));
});
