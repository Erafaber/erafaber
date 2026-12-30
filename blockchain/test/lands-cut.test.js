// Building in two programs (blockchain/CONTRACT.md row 11b): chain.build has the parts and what falls, chain.works the rest. What both need stands in both, the same text; and beside the
// text before the cut (row 11a, 4843430, as git has it) every order, plan, fall and piece of upkeep ends alike and leaves every key of every land alike, but for what this row added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { BUILD_TEXTS, Pair, dice, drawnOrder, falling, gameWorld } from './lands-build.js';
import { TEXTS, tell } from './lands-war.js';
import { refusal } from './tape.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';

const BEFORE = '4843430', J = JSON.stringify;
const before = (name) => execFileSync('git', ['show', `${BEFORE}:blockchain/game/${name}.era`], { cwd: new URL('.', import.meta.url), encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'ignore'] });
/** The programs before this row; null in a clone that does not hold that commit. */
function oldTexts() { try { return Object.fromEntries(['build', 'land', 'wild', 'world'].map((k) => [k, before(k)])); } catch { return null; } }
/** The functions of a text by name, each as it stands. */
function functions(text) {
  const out = new Map(); let name = null, lines = [];
  for (const l of text.split('\n')) {
    const m = /^(?:view |entry )?fn (\w+)\(/.exec(l);
    if (m) { name = m[1]; lines = []; }
    if (name) lines.push(l);
    if (name && (l === '}' || (m && l.endsWith('}') && l.split('{').length === l.split('}').length))) { out.set(name, lines.join('\n')); name = null; }
  }
  return out;
}

test('what the two halves of building share is the same text in both', () => {
  const a = functions(BUILD_TEXTS.build), b = functions(BUILD_TEXTS.works), both = [...a.keys()].filter((k) => b.has(k)), own = new Set(['decide', 'main', 'order', 'plan', 'tend']);
  assert.ok(both.length > 40, J(both));
  for (const k of both) if (!own.has(k)) assert.equal(a.get(k), b.get(k), k);
  // the room the next rows find (README.md, "What is left")
  const left = Object.fromEntries(Object.entries(BUILD_TEXTS).map(([k, t]) => [k, 65536 - t.length])); assert.ok(left.build >= 8000 && left.land >= 500 && left.world >= 2500, J(left));
});

// (row 12a: a land claimed at play begins with the grid that setup makes, by the same rule in two programs)
test('what chain.claims and chain.world share to lay a land is the same text in both', () => {
  const a = functions(TEXTS.claims), b = functions(TEXTS.world), both = [...a.keys()].filter((k) => b.has(k)), own = new Set(['main', 'maker', 'plan', 'seal']);
  assert.ok(['blocks', 'circles', 'cover', 'extent', 'gridOf', 'inRow', 'partOf', 'stationOf'].every((k) => both.includes(k)), J(both)); for (const k of both) if (!own.has(k)) assert.equal(a.get(k), b.get(k), k);
});

/** A land's keys, but what this row added or what counts fuel: `spent`. */
const keysOf = (g, p) => g.pairs(p).filter(([k]) => k !== 'spent').map(([k, v]) => [k, v]);
test('random orders, plans, blows, falls and a settler come by itself: every answer and every key as with the text before the cut', { timeout: 60000 }, (t) => {
  const old = oldTexts(); if (!old) return t.skip('this clone does not hold ' + BEFORE);
  const count = { orders: 0, refused: 0, plans: 0, blows: 0, falls: 0, waits: 0, wanderers: 0, pieces: 0 }, kinds = {};
  for (const seed of [1, 2, 3, 4]) {
    const stock = Object.fromEntries(['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal', 'rope', 'food'].map((k) => [k, 900]));
    const make = (texts, lands) => new Pair({ ...gameWorld(seed, 3, { stock }), lands, texts, ticks: 10 }), a = make(old, { build: { ...LAND_NUMBERS.build, guests: 4 } }), b = make(BUILD_TEXTS, {}), at = dice(seed * 77), plots = [...b.g.owners.keys()], cut = new Set(), struck = new Set(); let empty = false;
    const same = (what, x, y) => assert.equal(x, y, `seed ${seed}: ${what}`), both = (f) => [f(a.g), f(b.g)], says = (r) => J([r.ending, r.text, r.result]);
    for (let n = 0; n < 130; n++) {
      for (const p of plots) {
        // a land whose settlers were all sent away: one comes by itself
        const o = seed === 4 && p === plots[0] ? { type: 'dismiss', id: (b.g.own(p, 'units')[0] || { id: 'none' }).id } : drawnOrder(b.world, p, at); if (!o || at(3)) continue;
        const spot = (g, id) => [(g.own(p, 'parts') || []).findIndex((x) => x[0] === id && x[7] > 0), id], stands = (b.g.own(p, 'parts') || []).filter((x) => x[7] > 0);
        const order = o.type === 'remove' ? { type: 'remove', parts: [spot(b.g, o.ids[0])] } : o.type === 'dismiss' || o.type === 'unplant' || o.type === 'unstation' ? { type: o.type, id: b.id(o.id) } : o;
        if (o.type === 'remove' && order.parts[0][0] < 0 && stands.length) order.parts = [spot(b.g, stands[at(stands.length)][0])];
        if (at(2)) { const [x, y] = both((g) => g.plan(p, order)); same('plan ' + J(order), says(x), says(y)); count.plans++; }
        const [x, y] = both((g) => g.build(p, order)); same(J(order), says(x), says(y)); count.orders++; if (x.ending) count.refused++; kinds[o.type] = (kinds[o.type] || 0) + 1;
        // the game's World has it too, so that what is drawn next fits what stands
        if (!y.ending) try { b.give = null; if (o.type === 'place') { const r = b.world.placeParts(b.owner(p), o.parts); r.ids.forEach((id, i) => b.map.set(id, y.result.ids[i])); } if (o.type === 'station') { const r = b.world.buildStation(b.owner(p), { type: o.kind, x: o.x, z: o.z, rot: o.rot }); b.map.set(r.id, y.result.id); } } catch (e) { refusal(e); /* the game's own stock and places differ by now */ }
      }
      if (at(4) === 0) {
        const p = plots[at(3)], q = plots.find((e) => e !== p), parts = (b.g.own(p, 'parts') || []).map((e, i) => [i, e]).filter(([, e]) => e[7] > 0);
        // (in a block of its own: on the chain a message is applied before any turn of its block)
        if (parts.length) { both((g) => g.block()); const [i, e] = parts[at(parts.length)]; const [x, y] = both((g) => tell(g, p, g.name(q), [[1, e[0], 'x', 4, 900, g.height, i]], 1000 + n)); same('a blow', says(x), says(y)); count.blows++; struck.add(p); }
      }
      const fell = plots.filter((p) => Object.keys(b.g.own(p, 'fall') || {}).length).length; count.falls += fell;
      // the pieces a fall is done in are others since (NOTES.md, row 11b: a message that brings a blow and a fall): what falls is let end in both, and then all is compared
      let k = 0; do { const [x, y] = both((g) => g.tick()); same('the turns of block ' + b.g.height, J([x.ending, x.text, x.result]), J([y.ending, y.text, y.result])); } while (++k < 20 && [a.g, b.g].some((g) => plots.some((p) => falling(g, p) || (g.own(p, 'due') || []).length))); count.waits += k - 1;
      // one that came by itself: there is a settler again where there was none
      if (seed === 4) { const some = b.g.own(plots[0], 'units').length > 0; if (some && empty) count.wanderers++; empty = !some; }
      for (const p of plots) {
        const l = new Map(keysOf(a.g, p)), m = new Map(keysOf(b.g, p));
        // ground cleared row by row with the fuel that is left: an order that costs some units less leaves a turn some more, and the row it gets to may be the next one; what is left to do is the same
        const row = (t) => (t || '').replace(/(\[5,\[[^\]]*\],[12],)-?\d+,(true|false)\]/g, '$1]'), rows = l.get('due') !== m.get('due') && row(l.get('due')) === row(m.get('due'));
        if (rows) { count.pieces++; cut.add(p); for (const x of [l, m]) for (const k of [...x.keys()]) if (/^(due|over\/|grid\/)/.test(k)) x.delete(k); }
        // (and the turn says which rows it wrote)
        if (cut.has(p)) for (const x of [l, m]) x.set('turn', x.get('turn').replace(/"(grid|over)\/\d+",?/g, ''));
        // of what a blow brought down more is done in the turn by now, and less in the message: a turn says which keys it wrote, and quiet ones after it say the same
        if (l.get('turn') === m.get('turn')) struck.delete(p); if (struck.has(p)) for (const x of [l, m]) x.set('turn', x.get('turn').replace(/"wrote":\[[^\]]*\]/, ''));
        for (const k of new Set([...l.keys(), ...m.keys()])) same(`key ${k} of land ${p} after block ${b.g.height}`, l.get(k) || '', m.get(k) || '');
      }
    }
  }
  t.diagnostic(J({ ...count, kinds }));
  assert.ok(count.orders > 400 && count.refused > 50 && count.plans > 150 && count.blows > 50 && count.falls > 5 && count.wanderers > 0 && count.pieces < 10, J(count));
});
