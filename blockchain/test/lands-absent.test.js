// A land given up (blockchain/CONTRACT.md row 12b): who is away and when, beside the game's own rule; what a participant that comes back is told; and each thing that can be under way when a land is given up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RECLAIM } from '../../sim/world.js';
import { CONFIG } from '../../sim/config.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { AWAY, CLAIMS, LAND, MARKET, PLANS, WILD, away, begins, claimed, dice, drawOf, leftOf, newcomer, plotOf, sated, untilFree, worldOf } from './lands-absent.js';
import { Pair, gameWorld } from './lands-build.js';
import { claimNumbers } from './lands-claims.js';
import { goodsOf } from './lands-war.js';

const J = JSON.stringify, ok = (r) => { assert.equal(r.ending, 0, `${r.text} (line ${r.line})`); return r.result; }, no = (r, text) => { assert.notEqual(r.ending, 0); assert.match(r.text, text); };
const RICH = { bow: 1, coin: 40, iron_tools: 1, plank: 200, stone: 200, wood: 400 };
/** A World in the box with n lands, a claim a block and short absences; all plots and the first, which goes away. */
function scene(n, { seed = 3, times = {}, stock = RICH } = {}) {
  const { g } = worldOf(seed, n, { claim: away(times), num: sated }), plots = [...g.owners.keys()];
  if (stock) for (const p of plots) g.put(p, 'stock', { goods: stock, room: 5000 });
  g.block(); return { g, plots, p: plots[0], who: g.owners.get(plots[0]) };
}
const landName = (who) => LAND + '.' + who;
/** Blocks in which the others have their turns, until f() is true. */
function until(g, others, f, most = 200) { for (let n = 0; n < most; n++) { g.block(); if (f()) return n; for (const q of others()) if (g.owners.has(q)) ok(g.turn(q)); } throw new Error('it never came'); }

test('the numbers are the game\'s, in blocks of a second', () => {
  assert.deepEqual([AWAY.empty, AWAY.built, AWAY.every], [RECLAIM.EMPTY_MS / 1000, RECLAIM.BUILT_MS / 1000, RECLAIM.EVERY_TICKS / CONFIG.TICK_HZ]);
  assert.deepEqual([AWAY.empty, AWAY.built, AWAY.every, AWAY.stay], [1800, 604800, 60, 20]);
});

test('the same absences free the same lands as in the game, in the same minute', { timeout: 60000 }, () => {
  const w = gameWorld(5, 10, { stock: { fiber: 50, plank: 50, stone: 100, wood: 100 } }), T = new Pair({ ...w, ticks: 10, lands: claimNumbers(away({ empty: 90, built: 240, every: 60 })) }), g = T.g, W = T.world, roll = dice(9);
  W.setReclaimRules({ emptyMs: 90000, builtMs: 240000 });
  const goes = new Map(w.plots.map((p, i) => [p, i === 9 ? Infinity : 5 + roll(200)])), built = new Set(w.plots.filter((_, i) => i % 3 === 0)), freed = new Map(), closed = new Map();
  for (const [i, p] of [...built].entries()) {
    let r; for (let x = 3; x < 22; x++) { r = T.give(p, i % 2 ? { type: 'station', kind: 'bed', x, z: 5 } : { type: 'place', parts: [{ shape: 'box', material: 'wood', x, y: 0, z: 5, sx: 1, sy: 1, sz: 1, rot: 0 }] }); assert.equal(!!r.here.refused, !!r.game.refused); if (!r.here.refused) break; }
    assert.ok(!r.here.refused, J(r.here));
  }
  for (let b = 1; b <= 560; b++) {
    for (const [p, at] of goes) if (at === b) W.setOnline(W.plots[p].ownerId, false);
    W.tick(10); g.block(); for (const p of g.owners.keys()) if (goes.get(p) > b) ok(g.turn(p));
    for (const p of w.plots) { if (!W.plots[p].ownerId && !freed.has(p)) freed.set(p, b); if (!g.owners.has(p) && !closed.has(p)) closed.set(p, b); }
  }
  assert.deepEqual([...closed.keys()].sort((a, b) => a - b), [...freed.keys()].sort((a, b) => a - b)); assert.equal(freed.size, 9);
  for (const [p, b] of freed) assert.ok(Math.abs(closed.get(p) - b) <= 60, `plot ${p}: ${closed.get(p)}, in the game ${b}`);
  // (and never before their time)
  for (const [p, b] of closed) assert.ok(b - goes.get(p) >= (built.has(p) ? 240 : 90), `plot ${p} left at ${goes.get(p)} and was given up at ${b}`);
});

test('a turn in time keeps a land; an enemy\'s turn, a refused order and another land\'s doings do not', () => {
  const { g, plots, p, who } = scene(3, { times: { empty: 10, every: 1 } }), [, q, r] = plots; let last = g.own(p, 'pace').awake;
  // one turn in ten blocks
  for (let b = 0; b < 60; b++) { g.block(); ok(g.turn(q)); if (g.height - last === 10) { ok(g.turn(p)); last = g.height; } assert.equal(g.owners.get(p), who); if (!g.owners.has(r)) break; }
  assert.ok(!g.owners.has(r), 'the one that is away is given up');
  // an order that is refused, and one that is not, are no turn; nor is the turn that an enemy asks for
  const at = g.height; for (let b = 0; g.owners.has(p) && b < 30; b++) { g.block(); ok(g.turn(q)); if (!g.owners.has(p)) break; no(g.order(p, ['u0'], { type: 'home' }), /./); const e = g.call(g.name(p), 'turn', {}, g.owners.get(q)); if (e.ending === 0) assert.ok(e.result.ticks >= 0); }
  assert.ok(!g.owners.has(p)); const c = g.closing().find((x) => x.plot === p); assert.equal(c.at - last, 11, J([c, last, at]));
});

test('a land whose walls and stations were all broken is an empty one', () => {
  for (const left of [false, true]) {
    const { g, p, plots } = scene(2, { times: { empty: 10, built: 60, every: 1 } }), next = () => { g.block(); for (const q of plots) ok(g.turn(q)); }; let made = 0, bed = -1; g.put(p, 'stock', { goods: { ...RICH, fiber: 99 }, room: 5000 });
    for (let i = 0; i < 40 && made < 7; i++) { next(); if (g.build(p, { type: 'place', parts: [{ shape: 'box', material: 'wood', x: 2 + 2 * (i % 10), y: 0, z: 3 + 4 * Math.floor(i / 10), sx: 1, sy: 1, sz: 1, rot: 0 }] }).ending === 0) made++; }
    for (let x = 2; x < 22 && bed; x++) { next(); bed = g.build(p, { type: 'station', kind: 'bed', x, z: 21, rot: 0 }).ending; } assert.ok(made === 7 && bed === 0); next();
    // broken as a blow breaks them: a part keeps its place with no health, a station leaves the list
    for (let c = 0; c < 2; c++) g.put(p, 'parts/' + c, g.own(p, 'parts/' + c).map((a, i) => (left && 5 * c + i === 6 ? a : a.map((v, k) => (k === 7 ? 0 : v))))); g.put(p, 'stations', []); assert.equal(g.own(p, 'land').stations, 1);
    const n = until(g, () => plots.slice(1), () => !g.owners.has(p)); assert.ok(left ? n > 55 : n < 15, String(n));
  }
});

test('a block in which nobody is due costs next to nothing, and a look at 24 lands little', () => {
  const { g } = scene(24, { times: { empty: 1800, built: 604800, every: 60 }, stock: null }), fuel = [];
  for (let b = 0; b < 130; b++) { g.block(); fuel.push(g.ruled.fuel); }
  const looks = fuel.filter((f) => f > 1000); assert.ok(fuel.filter((f) => f <= 600).length >= 126, J(fuel)); assert.ok(looks.length >= 2 && looks.every((f) => f < 60000), J(looks));
});

test('what a participant is told that comes back too late, and that it may claim again when its old land is cleared away', () => {
  const { g, p, who } = scene(2), other = [...g.owners.keys()].find((q) => q !== p), others = () => [other];
  until(g, others, () => !g.owners.has(p)); const at = g.height;
  assert.deepEqual(g.gaveUp(who), { plot: p, at, away: g.closing()[0].away, clearing: true });
  g.block(); g.block(); const t = ok(g.call(landName(who), 'turn', {}, who)); assert.equal(t.begun, false); assert.match(t.why, new RegExp(`your land was given up in block ${at}, after \\d+ blocks without a turn of yours`));
  no(g.claim(who), new RegExp(`Your land was given up in block ${at}`)); no(g.call(landName(who), 'order', { units: [], order: { type: 'home' } }, who), /your land has not begun/); no(g.call(CLAIMS, 'rename', { name: 'mine' }, who), /./); no(g.call(`${PLANS}.${who}`, 'save', { name: 'a', parts: [] }, who), /only who holds a land/);
  const n = untilFree(g, p, { turns: others }); assert.ok(g.height - at > AWAY.stay && n < 40, String(n)); assert.deepEqual(leftOf(g, who, p), []);
  assert.deepEqual(g.gaveUp(who), { plot: p, at, away: g.gaveUp(who).away, clearing: false });
  // long after it is told the same; somebody who never had a land is not
  for (let b = 0; b < 30; b++) { g.block(); ok(g.turn(other)); } assert.equal(ok(g.call(landName(who), 'turn', {}, who)).why, t.why); assert.equal(ok(g.call(landName(newcomer(8)), 'turn', {}, newcomer(8))).why, 'chain.claims gives this participant no land');
  g.block(); g.lot = () => drawOf(g, p); assert.equal(claimed(g, who), p); assert.equal(g.gaveUp(who), null); begins(g, p); assert.ok(g.begun(p));
});

test('its own turn, orders, offer and names in the block of the decision and after: nothing of them reaches anybody', () => {
  const { g, p, who, plots } = scene(3), others = () => plots.slice(1), [, q] = plots; until(g, others, () => !g.owners.has(p));
  // the block of the decision: what it does still counts for itself alone
  const mine = (e, x = {}) => g.call(landName(who), e, x, who), left = goodsOf(g); ok(mine('trade', { type: 'offer', give: { wood: 5 }, want: {}, to: q })); ok(mine('turn')); no(g.call(CLAIMS, 'rename', { name: 'Still mine' }, who), /you hold no land/);
  assert.deepEqual(goodsOf(g), left);
  for (let b = 0; g.read(CLAIMS + '/names')[p] !== '' && b < 60; b++) { for (const o of others()) ok(g.turn(o)); g.block(); mine('turn'); mine('trade', { type: 'offer', give: { wood: 1 }, want: {}, to: q }); assert.equal(g.offers().length, 0); }
  assert.equal(g.own(q, 'stock').goods.wood, RICH.wood); assert.deepEqual(leftOf(g, who, p), []); assert.equal(g.read(`${CLAIMS}/info/${p}`), null);
});

test('a claimed land that never begins is given up from its last call on, and one that begins in the very block of the decision ends all the same', () => {
  for (const late of [false, true]) {
    const { g, plots } = scene(1, { times: { empty: 14 } }), who = newcomer(1), p = claimed(g, who), others = () => plots, call = () => g.call(landName(who), 'turn', {}, who); const from = g.height;
    if (late) for (let b = 0; b < 7; b++) { g.block(); ok(g.turn(plots[0])); }
    if (late) ok(call()); const since = late ? g.height : from;
    until(g, others, () => !g.owners.has(p)); assert.ok(g.height - since > 14 && g.height - since <= 19, J([g.height, since]));
    // (its call was too long ago to begin it now; the decision stands whatever it answers)
    const t = call(); assert.equal(t.ending, 0, t.text); untilFree(g, p, { turns: others }); assert.deepEqual(leftOf(g, who, p), []); assert.equal(plotOf(g, who), null);
  }
  // a second call just in time for the block of the decision
  const { g, plots } = scene(1, { times: { empty: 10 } }), who = newcomer(2), p = claimed(g, who), call = () => ok(g.call(landName(who), 'turn', {}, who)); let begun = false;
  while ((g.height + 2) % 5) { g.block(); ok(g.turn(plots[0])); } g.block(); call();
  // (its call is made to look eleven blocks old, but not too old to be followed)
  const b0 = g.read(landName(who) + '/begin'); g.state.apply([[landName(who) + '/begin', J({ ...b0, at: g.height - 10 })], [`${CLAIMS}/from/${p}`, '-20'], [`${CLAIMS}/open`, '-20']]); g.block(); assert.ok(!g.owners.has(p)); begun = call().begun; assert.equal(begun, true);
  until(g, () => plots, () => !g.owners.has(p)); untilFree(g, p, { turns: () => plots }); assert.deepEqual(leftOf(g, who, p), []);
});

test('offers: its own end with their goods, those addressed to it go back whole, what was sold stays, and an accept that comes too late is paid back', () => {
  const { g, plots, p, who } = scene(3), [, q, r] = plots, others = () => [q, r], goods = (x) => g.own(x, 'stock').goods; let wood = goods(q).wood;
  const mine = ok(g.trade(p, { type: 'offer', give: { stone: 7 }, want: { wood: 3 } })).offer, to = ok(g.trade(q, { type: 'offer', give: { wood: 9 }, want: { coin: 1 }, to: p })).offer, open = ok(g.trade(q, { type: 'offer', give: { wood: 4 }, want: { coin: 1 } })).offer;
  assert.equal(goods(q).wood, wood - 13); g.block(); for (const x of plots) ok(g.turn(x)); assert.equal(g.offers().length, 3);
  until(g, others, () => !g.owners.has(p));
  // accepted in the block of the decision: the seller is not there any more when the keeper hears of it
  const before = goods(r).wood; ok(g.trade(r, { type: 'accept', offer: mine })); assert.equal(goods(r).wood, before - 3); no(g.trade(q, { type: 'offer', give: { wood: 1 }, want: {}, to: 99 }), /no such plot/);
  g.block(); for (const x of others()) ok(g.turn(x)); no(g.trade(r, { type: 'accept', offer: mine }), /given up|no such offer/); no(g.trade(q, { type: 'offer', give: { wood: 1 }, want: {}, to: p }), /nobody holds the plot/);
  for (let b = 0; b < 12; b++) { g.block(); for (const x of others()) ok(g.turn(x)); }
  assert.equal(goods(r).wood, before); assert.equal(goods(r).stone, RICH.stone); assert.equal(goods(q).wood, wood - 4); assert.deepEqual(g.offers().map((o) => o.id), [open]); assert.ok(!g.offers().some((o) => o.id === to)); assert.match(J(g.dealings(q).said), /given up/); assert.equal(g.own(q, 'stock').room, 5000 - 4);
});

test('an offer addressed to a land and asked before it was given up opens for nobody: not for the next holder of the plot either', () => {
  const { g, plots, p } = scene(2), q = plots[1], others = () => [q]; g.fate = (m) => (m.to === MARKET && m.from.startsWith(LAND) ? 'late' : 'applied');
  until(g, others, () => (g.height + 1) % 5 === 0 && g.height > 8); const wood = g.own(q, 'stock').goods.wood; if (g.owners.has(p)) ok(g.trade(q, { type: 'offer', give: { wood: 9 }, want: {}, to: p })); until(g, others, () => !g.owners.has(p));
  untilFree(g, p, { turns: others }); g.lot = () => drawOf(g, p); const who = newcomer(3); assert.equal(claimed(g, who), p); begins(g, p, () => ok(g.turn(q)));
  g.fate = null; for (let b = 0; b < 8; b++) { g.block(); ok(g.turn(p)); ok(g.turn(q)); }
  assert.equal(g.offers().length, 0); assert.equal(g.own(q, 'stock').goods.wood, wood); assert.equal(g.dealings(p).came.length, 0);
});

test('a raid on its way does not go on to the next holder of the plot, nor do units at a node of its ground', () => {
  const { g, plots, p } = scene(2), q = plots[1], others = () => [q], [u, v] = g.own(q, 'units').map((x) => x.id), own = Object.entries(g.own(p, 'nodes')).find(([, n]) => n.own && n.kind !== 'pond')[0];
  ok(g.order(q, [u], { type: 'raid', plotId: p })); ok(g.order(q, [v], { type: 'gather', nodeId: own, plotId: p }));
  // (its land has no turn till the next one holds the plot: then it looks for the first time)
  for (let b = 0; b < 90 && g.read(CLAIMS + '/names')[p] !== ''; b++) { g.state.apply([[g.name(q) + '/pace', J({ ...g.own(q, 'pace'), awake: g.height })]]); g.block(); }
  assert.ok(g.owners.has(q)); g.lot = () => drawOf(g, p); assert.equal(claimed(g, newcomer(4)), p); begins(g, p); g.block(); ok(g.turn(p)); ok(g.turn(q)); for (let b = 0; b < 4; b++) { g.block(); ok(g.turn(p)); ok(g.turn(q)); }
  const by = new Map(g.own(q, 'units').map((x) => [x.id, x.order.type])); assert.ok(['home', 'idle'].includes(by.get(u)), by.get(u)); assert.ok(by.get(v) !== 'gather' || g.own(q, 'units').find((x) => x.id === v).order.node !== own);
  // and a raid that is ordered now does go there
  ok(g.order(q, [u], { type: 'raid', plotId: p })); g.block(); ok(g.turn(p)); ok(g.turn(q)); assert.equal(g.own(q, 'units').find((x) => x.id === u).order.type, 'raid');
});

test('whoever attacks a wall, a station or a settler of a land that is given up goes on having turns: the order ends and the next one is done', () => {
  for (const kind of ['part', 'station', 'unit']) {
    const { g, plots, p } = scene(2, { times: { empty: 6, built: 6 }, stock: { ...RICH, fiber: 20 } }), q = plots[1], [u] = g.own(q, 'units').map((x) => x.id), unit = () => g.own(q, 'units').find((x) => x.id === u);
    ok(g.build(p, { type: 'place', parts: [{ shape: 'box', material: 'stone', x: 5, y: 0, z: 5, sx: 1, sy: 1, sz: 1, rot: 0 }] })); ok(g.build(p, { type: 'station', kind: 'bed', x: 8, z: 8, rot: 0 })); g.put(q, 'units', g.own(q, 'units').map((x) => ({ ...x, weapon: 1 })));
    const id = kind === 'part' ? g.own(p, 'parts')[0][0] : kind === 'station' ? g.own(p, 'stations')[0].id : g.own(p, 'units')[0].id; g.block(); ok(g.order(q, [u], { type: 'attack', target: { kind, id, plotId: p } }));
    until(g, () => [q], () => !g.owners.has(p)); assert.equal(unit().order.type, 'attack', kind); untilFree(g, p, { turns: () => [q] }); assert.equal(unit().order.type, 'idle', kind); assert.equal(g.own(q, 'pace').awake, g.height, kind);
    ok(g.order(q, [u], { type: 'move', x: 3, z: 3 })); g.block(); ok(g.turn(q)); assert.equal(unit().order.type, 'move', kind);
  }
});

test('a settler that digs at a tree of the wild a closing land kept, and one on its way there, keep their orders and carry the same goods home as if nobody had left', { timeout: 60000 }, () => {
  // the same World twice: in one the land is given up, in the other its holder is as long away and keeps it
  const play = (empty, first) => {
    const { g, plots } = scene(8, { times: { empty, every: 1 }, stock: { iron_tools: 1 } }), S = g.num.world.step, far = (p, q, n) => { const [x, z] = g.own(q, 'land').stockpile; return Math.hypot(n.x + ((p % 5) - (q % 5)) * S - x, n.z + (Math.floor(p / 5) - Math.floor(q / 5)) * S - z); };
    const trees = plots.flatMap((p) => Object.entries(g.own(p, 'nodes')).filter(([, n]) => !n.own && n.kind === 'tree' && n.amount === n.max).flatMap(([id, n]) => plots.filter((q) => q !== p).map((q) => [far(p, q, n), p, q, id])));
    const [, p, q, id] = trees.sort((a, b) => a[0] - b[0])[0], us = g.own(q, 'units').slice(0, 2).map((u) => u.id), rows = [];
    for (let b = 1; b <= 75; b++) {
      g.block(); us.forEach((u, k) => { if (b === first + 5 * k) ok(g.order(q, [u], { type: 'gather', nodeId: id, plotId: p })); }); for (const x of g.owners.keys()) if (x !== p) ok(g.turn(x));
      rows.push({ held: g.owners.has(p), back: g.read(`${WILD}/back/${p}`)?.[1] === 25, wood: g.own(q, 'stock').goods.wood || 0, units: us.map((u) => { const v = g.own(q, 'units').find((w) => w.id === u); return { order: v.order.type, node: v.order.node === id, state: v.state, dug: v.dug.length > 0 }; }) });
    }
    return rows;
  };
  const seen = { digging: 0, walking: 0, waited: 0 };
  for (const first of [28, 31, 34]) {
    const here = play(40, first), kept = play(5000, first), at = here.findIndex((r) => !r.held); assert.ok(at > first && kept.every((r) => r.held)); const back = here.findIndex((r) => r.back); assert.ok(back > at && !kept.at(-1).back);
    for (const u of here[at].units) if (u.order === 'gather' && u.node) { if (u.dug || u.state === 'harvesting') seen.digging++; else if (u.state === 'walking') seen.walking++; }
    for (const [k, u] of here[at].units.entries()) if (u.order === 'gather' && u.node) for (let i = at; i <= back + 1; i++) { assert.equal(here[i].units[k].order, 'gather', J([first, k, i, here[i]])); if (here[i].units[k].state === 'waiting') seen.waited++; }
    assert.equal(here.at(-1).wood, kept.at(-1).wood, J([first, here.at(-1), kept.at(-1)]));
  }
  assert.ok(seen.digging > 0 && seen.walking > 0 && seen.waited > 0, J(seen));
});

test('what the land granted and was not taken yet is taken from chain.wild afterwards, once', () => {
  const { g, plots, p, who } = scene(2), q = plots[1], [id, n] = Object.entries(g.own(p, 'nodes')).find(([, x]) => !x.own && x.kind === 'tree'), u = g.own(q, 'units')[0].id;
  g.state.apply([[`${landName(who)}/owed/${q}`, J([[g.height, u, { wood: 5 }, n.x, n.z, id]])]]); const had = goodsOf(g).wood; g.block();
  const keep = () => g.state.apply([[g.name(q) + '/pace', J({ ...g.own(q, 'pace'), awake: g.height })]]);
  for (let b = 0; b < 60 && g.read(`${WILD}/back/${p}`)?.[1] !== 25; b++) { keep(); g.block(); }
  assert.equal(g.read(`${landName(who)}/turn`), null); assert.equal(goodsOf(g).wood, had - RICH.wood); assert.deepEqual(g.read(`${WILD}/${p}/owed/${q}`).map((o) => o[2]), [{ wood: 5 }]);
  const load = () => (g.own(q, 'units').find((x) => x.id === u).carry.wood || 0) + g.own(q, 'stock').goods.wood; const was = load();
  for (let b = 0; b < 6; b++) { g.block(); ok(g.turn(q)); } assert.equal(goodsOf(g).wood, had - RICH.wood); assert.ok(load() >= was, J([load(), was]));
});

test('a claim that waits for its lot while a plot closes gets another; the free plot is drawn only once all is gone', () => {
  const { g } = scene(24, { stock: null }), all = [...g.owners.keys()], p = all[3], others = () => all.filter((q) => q !== p); no(g.claim(newcomer(1)), /World is full/);
  until(g, others, () => !g.owners.has(p)); let n = 0;
  while (g.read(CLAIMS + '/names')[p] !== '') { no(g.claim(newcomer(1)), /World is full/); g.block(); n++; for (const q of others()) if (g.owners.has(q)) ok(g.turn(q)); }
  assert.ok(n > AWAY.stay); assert.equal(claimed(g, newcomer(1)), p);
});

test('two lands side by side and then all 24 at once: every plot is free again', { timeout: 60000 }, () => {
  const { g } = scene(24, { stock: null, times: { every: 5, empty: 10 } }), held = new Map(g.owners), n = [...held.keys()], pair = [n[0], n.find((q) => q === n[0] + 1) ?? n[1]];
  for (let b = 0; pair.some((p) => g.read(CLAIMS + '/names')[p] !== ''); b++) { assert.ok(b < 80); g.block(); for (const q of g.owners.keys()) if (!pair.includes(q)) ok(g.turn(q)); }
  for (const p of pair) assert.deepEqual(leftOf(g, held.get(p), p), []); assert.equal(g.owners.size, 22);
  let b = 0; while (g.owners.size || g.closing().length) { assert.ok(b++ < 160); g.block(); assert.equal(g.ruled.ending, 0, g.ruled.text); assert.ok(g.ruled.fuel < 440000); }
  for (const [p, who] of held) assert.deepEqual(leftOf(g, who, p), []);
  assert.equal(g.read(CLAIMS + '/count'), 24); const p = claimed(g, newcomer(5)); begins(g, p); assert.ok(g.begun(p));
});
