// Names (blockchain/CONTRACT.md row 12a): a player's as the old game (tape.js) cleans it and makes it the only one, a land's name, description and colour with the refusals of setLandInfo; that they are data whatever they
// hold; and what a reader tells by them: offers, blueprints' authors, settlers' names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, refusal } from './tape.js';
import { CLAIMS } from '../game/lands.js';
import { unitName } from '../game/notices.js';
import { LAND_NUMBERS, NOTICES } from '../game/lands-numbers.js';
import { dice, TEXTS, withFault } from './lands-war.js';
import { begins, claimed, newcomer, worldOf } from './lands-claims.js';

const J = JSON.stringify, N = LAND_NUMBERS.names;
const LETTERS = ['a', 'B', 'ana', 'Ana', 'ANA ', '  ', '\t', '\n', '\u0000', '\u007f', '\u00a0', '\u2028', '\ufeff', '\u3000', 'É', 'ß', 'İ', '\u{1f600}', '\ud83d', '"', '\\', '{', '/', '<b>', '2', ' 2', '0123456789', 'w'.repeat(9), '__proto__', '\u0085', '\u200b'];
const drawn = (at, n) => Array.from({ length: 1 + at(n) }, () => LETTERS[at(LETTERS.length)]).join('');

test('24 players named by chance and named again: the same names as in the game, cleaned, cut and numbered as it does', () => {
  for (const seed of [1, 2, 3]) {
    const at = dice(seed), { g } = worldOf(2, 0, { claim: { every: 0, rename: 0 } }), W = new World({ seed }), plots = [], ids = [];
    const pick = () => { for (;;) { const s = at(3) ? ['Ana', 'ana', 'ANA', 'Ana 2', 'a very long name indeed', 'A VERY LONG NAME INDEED!'][at(6)] : drawn(at, 6); if (s.length <= N.raw) return s; } };
    for (let i = 0; i < 24; i++) {
      let name = pick(); while (!W.join || J(name.replace(/[\u0000-\u001f\u007f]/g, '').trim()) === '""') name = pick(); // eslint-disable-line no-control-regex
      plots.push(claimed(g, newcomer(i), name)); ids.push(W.join(name, 'key-of-player-' + i)); g.block();
      assert.deepEqual(plots.map((p) => g.player(p)), ids.map((p) => p.name), J(name));
    }
    for (let k = 0; k < 150; k++) {
      const i = at(24), name = pick(), r = g.rename(plots[i], { player: name }), clean = name.replace(/[\u0000-\u001f\u007f]/g, '').trim() !== ''; W.join(name, 'key-of-player-' + i); // eslint-disable-line no-control-regex
      assert.equal(r.ending === 0, clean, J(name) + r.text); if (!clean) assert.equal(r.text, 'Invalid name.'); g.block();
      assert.deepEqual(plots.map((p) => g.player(p)), ids.map((p) => p.name), J(name)); assert.equal(g.plotOf(g.player(plots[i]).replace(/[a-z]/g, (c) => c.toUpperCase())), g.player(plots[i]) === '' ? -1 : plots[i]);
    }
  }
});

test('a land\'s name, description and colour: taken, cut and refused with the game\'s words, all or nothing, once in so many blocks', () => {
  const { g } = worldOf(2, 0, { claim: { rename: 0 } }), W = new World({ seed: 1 }), pl = W.join('Ana', 'key-of-player-1'), p = claimed(g, newcomer(0), 'Ana'), at = dice(5); g.block();
  assert.deepEqual([g.info(p).name, g.info(p).description], [W.plots[pl.plotId].name, W.plots[pl.plotId].description || '']);
  W.plots[pl.plotId].color = g.info(p).color; // another plot, another colour to begin with
  const cases = [{ name: 'x'.repeat(40) }, { name: 'x'.repeat(41) }, { name: ' ' + 'x'.repeat(40) + '\t' }, { name: '' }, { name: '\u0007 \n' }, { description: '' }, { description: 'a\nb\u0000c' }, { description: 'd'.repeat(300) }, { description: 'd'.repeat(301) },
    { color: '#aBcDe0' }, { color: '#12345' }, { color: '#12345g' }, { color: 'red' }, { color: ' #123456' }, { color: '#１23456' }, { name: 'good', color: 'bad' }, { name: 'good', description: 'd'.repeat(301) }];
  for (let i = 0; i < 120; i++) cases.push({ ...(at(2) ? { name: drawn(at, 12) } : {}), ...(at(2) ? { description: drawn(at, 40) } : { color: '#0' + drawn(at, 3) }) });
  let refused = 0;
  for (const x of cases) {
    let want = ''; try { W.setLandInfo(pl.id, x); } catch (e) { want = refusal(e); } const r = g.rename(p, x), q = W.plots[pl.plotId], i = (g.block(), g.info(p));
    if (want.startsWith('color')) assert.match(r.text, /^color must be a colour like "#ff8800" \(got "/); else assert.equal(r.text, want, J(x)); if (want) refused++;
    assert.deepEqual([i.name, i.description, i.color], [q.name, q.description || '', q.color], J(x));
  }
  assert.ok(refused > 10);
  assert.equal(g.rename(p, {}).text, 'say what to change: player, name, description or color'); assert.match(g.rename(p, { name: 'x' }, newcomer(5)).text, /hold no land/);
  // what is no text is refused, and changes nothing; one so long that nobody means it is not looked through
  const was = g.info(p); for (const x of [{ name: 5 }, { name: {} }, { player: ['a'] }, { player: 7 }, { description: { a: 1 } }, { color: 1 }, { color: [] }, { name: 'ok', color: null, player: true }]) assert.notEqual(g.rename(p, x).ending, 0, J(x));
  const long = g.rename(p, { description: 'a'.repeat(60000) }); assert.match(long.text, /description is too long \(60000 chars, max 300\)/); g.block(); assert.deepEqual(g.info(p), was);
  const { g: h } = worldOf(2, 0), q = claimed(h, newcomer(0)); h.block(); assert.equal(h.rename(q, { player: 'One' }).ending, 0); const from = h.height;
  for (let i = 0; i < 60; i++) { assert.equal(h.rename(q, { player: 'Two' }).text, `Names change once in 60 blocks; yours again at block ${from + 60}.`); h.block(); } assert.equal(h.rename(q, { player: 'Two' }).ending, 0);
});

test('no name reaches a key or breaks a reader; a claim\'s name is made the only one when its lot is drawn; names tell offers, authors and settlers', () => {
  const { g } = worldOf(2, 0, { claim: { every: 0 } }), odd = ['chain.world/by', '__proto__', '","x":"', 'a/b', '\ud83d'];
  const keys = () => [...g.state.pairs()].map(([k]) => k), plots = odd.map((n, i) => { const p = claimed(g, newcomer(i), n); g.block(); return p; });
  for (const n of odd.filter((x) => x !== 'chain.world/by')) assert.ok(!keys().some((k) => k.includes(n)), J(n)); assert.deepEqual(plots.map((p) => g.player(p)), odd);
  // two claims of one name: who is drawn later has the number
  assert.equal(g.claim(newcomer(8), { name: 'Late' }).ending, 0); assert.equal(g.rename(plots[0], { player: 'late' }).ending, 0); g.block(); assert.equal(g.playerOf(newcomer(8)), 'Late 2');
  assert.equal(g.call(CLAIMS, 'plan', { name: 'LATE', who: newcomer(9) }, null).result.name, 'LATE 3'); assert.equal(g.call(CLAIMS, 'plan', { name: 'LATE', who: newcomer(8) }, null).result.why, 'This key already has a land.');
  for (const p of plots.slice(0, 2)) begins(g, p);
  const [a, b] = plots; g.block(); g.turn(a); g.turn(b); assert.equal(g.trade(a, { type: 'offer', give: { wood: 2 }, want: { stone: 1 }, to: b }).ending, 0); for (let i = 0; i < 3; i++) { g.block(); g.turn(a); g.turn(b); }
  assert.deepEqual(g.offers({ to: '__PROTO__' }).map((o) => [o.seller, o.buyer]), [['late', '__proto__']]); assert.equal(g.offers({ of: 'LATE' }).length, 1); assert.equal(g.offers({ of: 'nobody' }).length, 0);
  assert.equal(g.playerOf(newcomer(1)), '__proto__'); assert.equal(g.playerOf(newcomer(20)), '');
  const us = g.own(a, 'units').map((u) => unitName(u.id, u.kind)); assert.equal(new Set(us).size, 3); assert.ok(us.every((n) => NOTICES.unitNames.settler.includes(n)), J(us)); assert.ok(NOTICES.unitNames.animal.includes(unitName('u3.7', 'animal')));
});

test('a fault in the names is found', () => {
  for (const [a, b] of [['let name = base; let n = 2;', 'let name = base; let n = 3;'], ['if gap { push(out, " "); gap = false; }', 'if gap { gap = false; }'], ['let to = min(N.stem, N.max - len(after));', 'let to = N.max - len(after);']]) {
    const { g } = worldOf(2, 0, { texts: withFault(a, b, 'claims'), claim: { every: 0 } }), W = new World({ seed: 1 }), bad = [];
    for (const [i, name] of ['a b  cdefghijklmnopqrstuvwxyz', 'A B cdefghijklmnopqrs', 'x', 'X'].entries()) { const p = claimed(g, newcomer(i), name); g.block(); if (g.player(p) !== W.join(name, 'key-of-player-' + i).name) bad.push(name); }
    assert.ok(bad.length > 0, a);
  }
  assert.ok(TEXTS.claims.length < 63000);
});
