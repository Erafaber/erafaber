// Asks out at several nodes at once (blockchain/CONTRACT.md row 11c): a visitor's unit asks for what it dug at a tree the draw has parted, and digs at the next tree while the keeper answers.
// In a grove where every tree holds little, with messages that come at once, late, again or never: what becomes of the asks of a unit that dies, is ordered away or home, is sent to raid, turns to a
// need, picks up a heap or comes home full, of a land that stops its turns, and of a turn that goes on in the same block. In every block every piece of wood is counted, an ask is granted once and
// not after twenty blocks, an answer ends its own ask alone, and no unit has more than a load (Claims, lands-rivals.js). And planted faults, which these checks see.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toD } from '../game/numbers.mjs';
import { frameOf } from '../game/load.js';
import { TEXTS, bagOf, destroyed, dice, goodsOf, less, place, plus, tell, withFault } from './lands-war.js';
import { NodeCount } from './lands-grounds.js';
import { Claims, match } from './lands-rivals.js';

const J = JSON.stringify, KEEPER = 6, VISITOR = 7;
const FATES = {
  'all heard at once': () => null,
  'two in three late': (roll) => () => (roll(3) ? 'late' : 'applied'),
  'a third refused, a third lost': (roll) => () => ['refused', 'lost', 'applied'][roll(3)],
};
/** What happens to the visitor's unit u with asks out, once: (g, u, n) => nothing. */
const HAPPENS = {
  nothing: () => {},
  'it dies': (g, u) => { const r = tell(g, VISITOR, g.name(KEEPER), [[0, u.id, g.own(KEEPER, 'units')[0].id, 0, 1000, g.height, 0]], 1e6); assert.equal(r.ending, 0, r.text); },
  'ordered away': (g, u) => order(g, u, { type: 'idle' }),
  'ordered home': (g, u) => order(g, u, { type: 'home' }),
  'sent to raid': (g, u) => order(g, u, { type: 'raid', plotId: KEEPER }),
  'hungry and tired': (g, u) => g.put(VISITOR, 'units', g.own(VISITOR, 'units').map((v) => (v.id === u.id ? { ...v, needs: v.needs.map(() => toD(1)) } : v))),
  'a heap at its feet': (g, u) => { g.put(VISITOR, 'loot', [{ goods: { stone: 30 }, id: 'u900000', until: g.own(VISITOR, 'turn').t + 5000, x: u.x, z: u.z }]); },
  'its land stops for thirty blocks': () => 30,
  'its land stops for ever': () => 1e9,
};
function order(g, u, o) { const r = g.order(VISITOR, [u.id], o); assert.equal(r.ending, 0, r.text); }

/** Three settlers of the visitor beside three of the keeper in its grove, `amount` in every tree; what: of HAPPENS, to the first unit with `asks` out; twice: strangers begin every turn, and its land goes on. again: turns so begun and gone on with, by plot; held: claims dug in the stranger's part of a turn at a node where the other land digs too. */
function grove({ what = 'nothing', fate = null, texts = TEXTS, amount = 3, asks = 2, start = 1, twice = false, blocks = 44, keeper = KEEPER } = {}) {
  const out = { bad: [], happened: null, seen: null, again: { [KEEPER]: 0, [VISITOR]: 0 }, held: 0, carried: 0, wood: 0 }, stop = { from: null, to: 0 };
  let claims = null, count = null, want = 0, was = null, rivals = {}, begun = [];
  const nodes = (g) => ({ [KEEPER]: Object.keys((g.own(VISITOR, 'digs') || { by: {} }).by), [VISITOR]: Object.keys((g.own(KEEPER, 'digs') || { by: {} }).by) });
  const open = (g, p) => new Map(g.own(p, 'units').flatMap((u) => u.dug.filter((d) => d[3] === 0).map((d) => [u.id + ' ' + d[1], [u.id, d[1], d[2]]])));
  const wood = (g) => goodsOf(g).wood || 0, units = (g) => new Map([KEEPER, VISITOR].flatMap((p) => g.own(p, 'units').map((u) => [u.id, bagOf(g, u)])));
  const r = match({ keeper, kind: 'tree', amount, more: true, sides: [{ plot: KEEPER, n: 3 }, { plot: VISITOR, n: 3 }], start, blocks, texts, fate, game: false,
    turn: (p, n, g) => {
      if (p === VISITOR && stop.from !== null && n < stop.to) return false;
      if (twice && n > 0) { const by = p === VISITOR ? KEEPER : VISITOR, before = open(g, p), q = g.call(g.name(p), 'turn', {}, g.owners.get(by), 125000);
        assert.equal(q.ending, 0, q.text);
        // what the stranger's part dug where the other land had dug: a claim till the draw of the next block, whatever the land's own part does
        if (q.result.ticks > 0) { if (q.result.ticks < 10) out.again[p]++; for (const [k, c] of open(g, p)) { const had = (before.get(k) || [0, 0, 0])[2]; if (c[2] > had && rivals[p].includes(c[1])) { begun.push([p, ...c, c[2] - had]); out.held++; } } } }
      return true;
    },
    each: (g, W, n) => {
      if (n < -1) return;
      if (n === -1) {
        // one of the keeper's stands on the visitor's ground, so that it may call its turns too
        if (twice) { const a = frameOf(g.num, KEEPER), b = frameOf(g.num, VISITOR), l = g.own(KEEPER, 'units'); place(g, KEEPER, [...l.slice(0, 3), { ...l.at(-1), x: b.x - a.x + 130000, z: b.z - a.z + 130000 }]); place(g, VISITOR, g.own(VISITOR, 'units').slice(0, 3)); }
        claims = new Claims(g); count = new NodeCount(g); want = wood(g); was = units(g); rivals = nodes(g); return;
      }
      const now = units(g), { given, bad } = count.next(), dead = [...was.keys()].filter((id) => !now.has(id));
      want += given.wood || 0; want -= destroyed(g, dead.map((id) => was.get(id))).wood || 0;
      if (wood(g) !== want) bad.push(`${wood(g)} wood, not ${want}`);
      bad.push(...claims.next());
      for (const [p, id, node, had, fresh] of begun) {
        const u = g.own(p, 'units').find((v) => v.id === id), d = u && u.dug.find((x) => x[1] === node), say = `${id}: ${had} of ${node}, dug in the part of its turn that a stranger began, `; if (!u) continue;
        if (!(d && d[3] === 0 && d[2] >= had)) { bad.push(say + 'settled before the draw: ' + J(u.dug)); continue; }
        const said = ((g.own(p, 'digs') || { by: {} }).by[node] || []).find((c) => c[0] === id && c[2] === 0); if (!said || said[3] < fresh) bad.push(say + `not said to be new (${fresh}): ${J(said)}`);
      }
      begun = []; rivals = nodes(g);
      if (bad.length) out.bad.push(J([g.height, bad]));
      was = now;
      const u = g.own(VISITOR, 'units').find((v) => v.hp[0] > 0 && v.dug.filter((d) => d[3] > 0).length >= asks);
      if (out.happened !== null || !u || n < 1) return;
      out.happened = { block: n, unit: u.id, dug: u.dug }; const k = HAPPENS[what](g, u, n); if (k) { stop.from = n; stop.to = n + 1 + k; }
      was = units(g); want = wood(g);
    } });
  out.bad.push(...r.bad); out.seen = claims.seen; out.g = r.g; out.land = r.land;
  return out;
}

for (const [say, make] of Object.entries(FATES)) test(`a unit with asks out${say === 'all heard at once' ? '' : ' at two trees'}, messages ${say}: whatever becomes of it, no wood is lost or made, and what was asked for is granted once or never`, { timeout: 60000 }, (t) => {
  const said = {};
  for (const [i, what] of Object.keys(HAPPENS).entries()) {
    const r = grove({ what, fate: make(dice(40 + i)), start: 1 + i, asks: say === 'all heard at once' ? 1 : 2, ...(what.endsWith('thirty blocks') ? { blocks: 66 } : {}) });
    assert.deepEqual(r.bad, [], what);
    assert.ok(r.happened, what + ': no unit had so many asks out');
    const u = r.g.own(VISITOR, 'units').find((v) => v.id === r.happened.unit);
    said[what] = [r.land[KEEPER], r.land[VISITOR], r.seen.granted, r.seen.several];
    if (what === 'it dies') assert.equal(u, undefined);
    // an ask is forgotten after twenty blocks, answered or not, but by a land that does nothing
    else if (what !== 'its land stops for ever') for (const d of u.dug) assert.ok(d[3] === 0 || r.g.height - d[3] <= 21, `${what}: ${J(u.dug)}`);
    if (what === 'a heap at its feet') assert.ok(goodsOf(r.g).stone >= 30 && (r.g.own(VISITOR, 'loot') || []).reduce((n, h) => n + (h.goods.stone || 0), 0) < 30, 'it picked some up');
    if (what === 'ordered home') assert.ok(u.order.type === 'idle' && u.dug.length === 0 && !u.carry.wood, 'it came home, and rests');
  }
  t.diagnostic(J(said));
});

test('a turn that a stranger begins and the land goes on with in the same block: the same counts, for the keeper and for the visitor', { timeout: 60000 }, (t) => {
  for (const [say, make] of Object.entries(FATES)) for (const start of [1, 6]) {
    const r = grove({ twice: true, fate: make(dice(7 + start)), start });
    t.diagnostic(J({ say, again: r.again, held: r.held, land: r.land, seen: r.seen }));
    assert.deepEqual(r.bad, [], say);
    assert.ok(r.again[KEEPER] >= 15 && r.again[VISITOR] >= 15, 'turns that a stranger began and the land went on with: ' + J(r.again)); assert.ok(r.held >= 5, 'claims dug in the stranger\'s part beside a rival: ' + r.held);
  }
  // a turn that goes on settles again what its first part dug, or forgets that it is new
  for (const texts of [withFault('if not again { claimed(w, v); } else {', 'claimed(w, v); if again {'), withFault('if d[3] == 0 { w.fresh[v.id] = d[2]; }', 'if d[3] == 0 { d[2] = d[2]; }')]) {
    let seen = []; for (let start = 1; start <= 6 && !seen.length; start++) seen = grove({ twice: true, texts, start }).bad; assert.match(seen.join(), /settled before the draw|not said to be new/);
  }
});

test('the checks see faults put there on purpose: an answer that ends every ask of its unit, a load that does not count what is asked for, an ask that its unit forgets, one said again after its answer and granted twice', { timeout: 60000 }, () => {
  const late = FATES['two in three late'], sees = (texts, like, o = {}) => { let seen = []; for (let start = 1; start <= 6 && !seen.length; start++) seen = grove({ texts, fate: late(dice(start)), start, ...o }).bad; assert.match(seen.join(), like); };
  sees(withFault('else { lose(v, f[1]); }', 'else { v.dug = []; }'), /was not heard|holds|granted/);
  sees(withFault('load = load + c[2]; asked', 'asked'), /holds/);
  sees(withFault('fn lose(u, id) { let l = []; for d in u.dug { if d[1] != id {', 'fn lose(u, id) { let l = []; for d in u.dug { if d[1] != id and d[3] == 0 {'), /was not heard|holds|granted/);
  sees(withFault('else if is[i] != "applied" { if ask', 'else if ask or is[i] != "applied" { if ask', 'world'), /granted/);
});
