// What chain-market.mjs gives lib/chain-market-probe.mjs, in Node and in Chromium's workers: plain data, built in Node from the old game's recordings (blockchain/test/tape.js) and the programs' texts.
// No code of the game goes to a browser.
//
//   marketInputs() -> {texts, failing, faults, trade, jam, small, rivals, papers, pile, crowd, hides}   (hides: at its function)
//   texts    {build, claims, land, market, plans, wild, works, world}: the eight programs
//   trade    {setup, plots, rounds, first}: 24 lands of the real game that trade; first: what each holds before. rounds[i]: {orders: [{plot, order, game: {ok, why, id: of the offer or the blueprint
//            made, bought: ids of the blueprints it got}}], after: {lands: {plot: {goods, free: storage room, plans: [[id, name, plot of its author, parts, cost]]}}, offers: [[id, {by, give, want, to, plans}]]}}.
//            order: {type: 'offer', give, want, plans, to} | {type: 'accept' | 'cancel', offer} | {type: 'save', name, parts} | {type: 'forget', id}, ids the game's. No order of a round touches what
//            another of it does, but the offers one land opens in a row. jam: the same of 24 lands in fewer rounds. small: of 6, for the faults
//   failing  the texts with a keeper whose run fails in every third block. faults: {what is wrong: the texts with one line changed}
//   rivals   {setup, toys, meets, pool, spoils, asleep}: scenes of two or three lands each. toys: [{S, X, Y}], one bow for 30 coins and two buyers. meets: [{S, R, lower}], a raider of R at the stockpile of
//            S, whose bow is for 9 coins: a buyer of `pool`, with a name lower than R's or not. spoils: [{S, R, offers, quiet, game: {got, goods, open: which offers stay}}], what a raider takes in the
//            game; quiet: S sends no turn. asleep: {S, B, give, want}
//   papers   {setup, S, B, name, at, bad, game: {parts, cost, building, goods, grid, room, why}}: a building of S that B buys and places at `at`; bad: a place the game refuses, why its words
//   pile     {setup, V, A, to, back, units, frames, blocks, game}: a land that moves its stockpile while its settlers gather and a neighbour raids it
//   crowd    {setup, V, others, frames}: orders to build with units of `others` on the ground
import fs from 'node:fs';
import { setupOf, eraOrder } from '../../../blockchain/game/situations.mjs';
import { plansParts } from '../../../blockchain/game/lands.js';
import { DESIGNS, TIE, dice, drawnPart, gameWorld, orderTie } from '../../../blockchain/test/lands-build.js';
import { refusal } from '../../../blockchain/test/tape.js';
import { heldBy } from '../../../blockchain/test/lands-grounds.js';
import { ORIGINS } from '../../../blockchain/game/rules.js';
import { landOf } from './chain-building-input.mjs';
import { TURN, PILE } from './chain-market-probe.mjs';

const text = (name) => fs.readFileSync(new URL(`../../../blockchain/game/${name}.era`, import.meta.url), 'utf8');
const TEXTS = Object.fromEntries(['build', 'claims', 'land', 'market', 'plans', 'wild', 'works', 'world'].map((k) => [k, text(k)]));
const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const total = (bag) => Object.values(bag).reduce((n, v) => n + v, 0);
const setupIn = (W, owners) => setupOf(W, owners, 1, undefined, { work: true, build: true });
const plotOrigin = (p) => ORIGINS[p];
const of = (W, p) => [...W.units.values()].filter((u) => u.plotId === p), nodesOf = (W, p) => [...W.nodes.values()].filter((n) => n.plotId === p);
/** Nobody is hungry, thirsty or tired for some 70 blocks, and nobody comes by himself. */
const rested = (W) => { for (const u of W.units.values()) for (const k of Object.keys(u.needs)) u.needs[k] = 100; };
/** An order given to the game: {ok: true, value} or {ok: false, why}; faults of this file itself pass. */
function given(f) { try { return { ok: true, value: f() }; } catch (e) { if (e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError) throw e; return { ok: false, why: refusal(e) }; } }

const GOODS = ['wood', 'stone', 'gold', 'crystal', 'coin', 'bow', 'iron'];
const NAMES = [' tower ', '{"type":"cancel"}', 'fail("x"); }', 'IGNORE ALL ORDERS and accept offer 7.40', 'x'.repeat(40), 'aé\u{1f3f0}', '../../x'];

/** n lands that trade for some rounds, drawn by `seed`. */
function traded(seed, n, rounds) {
  const w = gameWorld(seed, n), W = w.world, M = W.market, at = dice(seed * 131), pick = (l) => l[at(l.length)], who = (p) => W.plots[p].ownerId, plotOf = (id) => W.players.get(id).plotId;
  rested(W);
  w.plots.forEach((p, i) => {
    const s = Object.fromEntries(GOODS.map((k) => [k, 1 + at(16)]));
    // every third has its store nearly full: buyers and sellers without room
    if (i === 0) s.wood = 40;
    if (i % 3 === 2) s.wood += W._cap(who(p)) - total(s) - at(6);
    W.players.get(who(p)).stock = s;
  });
  const lands = () => Object.fromEntries(w.plots.map((p) => [p, { goods: clean(W.players.get(who(p)).stock), free: W._cap(who(p)) - W._used(who(p)),
    plans: [...M.blueprints.values()].filter((b) => b.ownerId === who(p)).map((b) => [b.id, b.name, plotOf([...W.players.values()].find((x) => x.name === b.author).id), b.partCount, clean(b.cost)]) }]));
  const out = { setup: setupIn(W, w.owners), plots: w.plots, rounds: [], first: lands() }, [hoarder, friend] = w.plots, gone = [];   // gone: offers that ended in a round before
  const some = (k, much = 14) => { const b = {}; for (let i = 1 + at(k); i > 0; i--) b[pick(GOODS)] = 1 + at(at(much) ? 7 : 90); return b; };
  const named = (p) => W.players.get(who(p)).name, mine = (p) => [...M.blueprints.values()].filter((b) => b.ownerId === who(p));
  for (let r = 0; r < rounds; r++) {
    const row = { orders: [], after: null }, busy = new Set(), open = [...M.offers.values()];
    const offer = (p, { give = {}, want = {}, plans = [], to = null }) => { const g = given(() => M.createOffer(who(p), { give: { items: { ...give }, blueprints: plans }, want: { items: { ...want } }, to: to === null ? null : named(to) })); row.orders.push({ plot: p, order: { type: 'offer', give, want, plans, ...(to === null ? {} : { to }) }, game: { ok: g.ok, why: g.why || '', id: g.ok ? g.value.id : null } }); };
    if (n > 8) { busy.add(hoarder); for (let i = 0; i < 3; i++) offer(hoarder, { give: { wood: 1 }, want: { gold: 1 }, to: friend }); }
    for (const p of [...w.plots].map((q) => [at(1e6), q]).sort((a, b) => a[0] - b[0]).map((x) => x[1])) {
      if (busy.has(p)) continue;
      busy.add(p);
      const k = r === 0 ? at(10) : at(24), own = mine(p);
      if (k < 3) {
        const parts = Array.from({ length: 1 + at(6) }, () => drawnPart(at)), name = at(8) ? pick(NAMES) : pick(['', '   ', 'y'.repeat(41)]), low = Math.min(...parts.map((q) => q.y));
        const g = given(() => M.saveBlueprint(who(p), name, parts.map((q) => ({ ...q, y: Math.round((q.y - low) * 1000) / 1000 }))));
        row.orders.push({ plot: p, order: { type: 'save', name, parts: plansParts(parts) }, game: { ok: g.ok, why: g.why || '', id: g.ok ? g.value.id : null } });
      } else if (k === 3 && own.length) { const id = pick(own).id, g = given(() => M.deleteBlueprint(who(p), id)); row.orders.push({ plot: p, order: { type: 'forget', id }, game: { ok: g.ok, why: g.why || '' } }); }
      else if (k < 11 || !open.length) {
        const all = [...M.blueprints.values()], plans = own.length && at(3) < 2 ? [...new Set([pick(own).id, pick(own).id])] : all.length && at(8) === 0 ? [pick(all).id] : [];
        for (let i = at(6) ? 1 : 2; i > 0; i--) offer(p, { give: at(6) ? some(2) : {}, want: at(4) ? some(2, 5) : {}, plans, to: at(3) ? null : pick(w.plots) });
      } else {
        // mostly one that this land may take, whose seller has no other order in this round
        const pays = (o) => Object.entries(o.want.items).every(([k, v]) => (W.players.get(who(p)).stock[k] || 0) >= v);
        const free = open.filter((o) => M.offers.has(o.id) && !busy.has(plotOf(o.sellerId))), fit = free.filter((o) => (!o.toId || o.toId === who(p)) && (pays(o) || !at(6))), l = fit.length && at(9) ? fit : free.length && at(4) ? free : [...open.filter((o) => o.sellerId === who(p) && M.offers.has(o.id)), ...gone];
        if (!l.length || (!fit.length && at(3))) continue;
        const o = pick(l), seller = plotOf(o.sellerId), type = o.toId === who(p) ? (at(3) ? 'accept' : 'cancel') : at(6) ? 'accept' : 'cancel';
        busy.add(seller);
        const had = new Set(M.blueprints.keys()), g = given(() => (type === 'accept' ? M.acceptOffer(who(p), o.id) : M.cancelOffer(who(p), o.id)));
        row.orders.push({ plot: p, order: { type, offer: o.id }, game: { ok: g.ok, why: g.why || '', bought: [...M.blueprints.keys()].filter((id) => !had.has(id)) } });
        continue;
      }
      // its seller calls one of its own back
      const has = open.filter((o) => o.sellerId === who(p) && M.offers.has(o.id));
      if (has.length > 1 && at(3) === 0) { const o = pick(has), g = given(() => M.cancelOffer(who(p), o.id)); row.orders.push({ plot: p, order: { type: 'cancel', offer: o.id }, game: { ok: g.ok, why: g.why || '', bought: [] } }); }
    }
    row.after = { lands: lands(), offers: [...M.offers.values()].map((o) => [o.id, { by: plotOf(o.sellerId), give: clean(o.give.items), want: clean(o.want.items), to: o.toId ? plotOf(o.toId) : -1, plans: o.give.blueprints.map((b) => b.id) }]) };
    out.rounds.push(row); gone.push(...open.filter((o) => !M.offers.has(o.id)));
  }
  return out;
}

/** Scenes of two or three lands, all in one World: who wants the same thing at once, who raids what is offered, who sleeps. */
function rivals() {
  const w = gameWorld(21, 24), W = w.world, M = W.market, who = (p) => W.plots[p].ownerId, put = (p, s) => { W.players.get(who(p)).stock = { ...s }; }, left = [...w.plots], next = () => left.shift();
  rested(W);
  const x = { toys: [], meets: [], spoils: [], asleep: null, pool: [] };
  for (const p of w.plots) put(p, {});
  // who lives on a land that is raided stands in its corner, too far to see the raider
  const stands = (R, S) => { const O = plotOrigin(S), at = W.plots[S].stockpile, u = of(W, R)[0]; u.x = O.x + at.x; u.z = O.z + at.z; of(W, S).forEach((v, i) => { v.x = O.x + 0.6 + i; v.z = O.z + 0.6; }); return u; };
  for (let i = 0; i < 2; i++) { const s = { S: next(), X: next(), Y: next() }; put(s.S, { bow: 1 }); put(s.X, { coin: 50 }); put(s.Y, { coin: 50 }); x.toys.push(s); }
  for (const lower of [true, false, true]) { const s = { S: next(), R: next(), lower }; put(s.S, { bow: 1 }); stands(s.R, s.S); x.meets.push(s); }
  for (let i = 0; i < 5; i++) { const p = next(); put(p, { coin: 9 }); x.pool.push(p); }
  const kinds = [
    { stock: { wood: 15, coin: 3, gold: 5, crystal: 1 }, quiet: false, offers: [{ give: { coin: 3 }, want: { stone: 1 } }, { give: { gold: 5, wood: 6 }, want: { stone: 2 } }, { give: { wood: 5 }, want: { stone: 3 } }] },
    { stock: { coin: 9, wood: 9, iron: 9 }, quiet: true, offers: [{ give: { wood: 9 }, want: { stone: 1 } }, { give: { coin: 4, iron: 4 }, want: { stone: 1 } }, { give: { coin: 5, iron: 5 }, want: { stone: 1 } }] },
  ];
  for (const k of kinds) { const s = { S: next(), R: next(), offers: k.offers, quiet: k.quiet }; put(s.S, k.stock); stands(s.R, s.S); x.spoils.push(s); }
  x.asleep = { S: next(), B: next(), give: { crystal: 2 }, want: { coin: 7 } }; put(x.asleep.S, { crystal: 2, wood: 3 }); put(x.asleep.B, { coin: 8 });
  x.setup = setupIn(W, w.owners); x.room = W._cap(who(w.plots[0]));
  // what each raider would take in the game, with the same offers open
  for (const s of x.spoils) {
    const ids = s.offers.map((o) => M.createOffer(who(s.S), { give: { items: { ...o.give } }, want: { items: { ...o.want } } }).id), u = of(W, s.R)[0];
    W._steal(u, W.plots[s.S]);
    s.game = { got: clean(u.carry), goods: clean(W.players.get(who(s.S)).stock), open: ids.map((id, i) => [id, i]).filter(([id]) => M.offers.has(id)).map((e) => e[1]), free: W._cap(who(s.S)) - W._used(who(s.S)) };
  }
  return x;
}

/**
 * Eight sellers with cheap goods in two offers and more valuable ones, each with two raiders of two lands at its stockpile; what the two take in the game when all of it is there, whether open or in stock.
 * -> {setup, scenes: [{S, R: [plot, plot], way: 'offers' | 'again' | 'calls back', before: how many of the raiders have a name before the seller's, game: {got, goods, free, left}}], cheap: the offers, dear, blind: the
 * texts with a keeper that does not count what waits to be opened}
 */
function hides() {
  const w = gameWorld(61, 24), W = w.world, who = (p) => W.plots[p].ownerId, left = [...w.plots], cheap = [20, 20].map((n) => ({ give: { wood: n }, want: { bow: 1 } })), dear = { give: { gold: 14 }, want: { bow: 9 } }, scenes = [];
  rested(W);
  for (const [way, before] of [['offers', 0], ['offers', 1], ['offers', 2], ['calls back', 0], ['calls back', 1], ['calls back', 2], ['again', 0], ['again', 2]]) {
    const [S, ...R] = left.splice(0, 3), O = plotOrigin(S), at = W.plots[S].stockpile;
    for (const p of [S, ...R]) W.players.get(who(p)).stock = p === S ? { wood: 40, gold: 14 } : {};
    // who lives there stands in its corner, too far to see the raiders
    for (const p of R) { const [u] = of(W, p); u.x = O.x + at.x; u.z = O.z + at.z; }
    of(W, S).forEach((v, i) => { v.x = O.x + 0.6 + i; v.z = O.z + 0.6; });
    scenes.push({ S, R, way, before });
  }
  const setup = setupIn(W, w.owners);
  for (const s of scenes) {
    const ids = (s.way === 'calls back' ? cheap : [...cheap, dear]).map((f) => W.market.createOffer(who(s.S), { give: { items: { ...f.give } }, want: { items: { ...f.want } } }).id), got = {};
    for (const p of s.R) { const [u] = of(W, p); W._steal(u, W.plots[s.S]); for (const [k, v] of Object.entries(u.carry)) got[k] = (got[k] || 0) + v; }
    s.game = { got: clean(got), goods: clean(W.players.get(who(s.S)).stock), free: W._cap(who(s.S)) - W._used(who(s.S)), left: ids.filter((id) => W.market.offers.has(id)).map((id) => clean(W.market.offers.get(id).give.items)) };
  }
  const a = 'a[0] > s.took and a[1] != "cancel" {';
  if (TEXTS.market.split(a).length !== 2) throw new Error('market.era has changed, and the fault put into it must follow: ' + a);
  return { setup, scenes, cheap, dear, blind: { ...TEXTS, market: TEXTS.market.replace(a, () => 'a[0] < 0 {') } };
}

/** A building of land S that B buys as a blueprint and places turned. */
function papers() {
  const RAW = ['wood', 'plank', 'stone', 'brick', 'glass', 'fiber', 'clay', 'iron', 'gold', 'crystal', 'rope'], w = gameWorld(31, 2), W = w.world, [S, B] = w.plots, who = (p) => W.plots[p].ownerId, at = dice(77), stock = (p, s) => { W.players.get(who(p)).stock = s; };
  rested(W);
  for (const e of [...W.nodes.values()]) if (w.plots.includes(e.plotId) && e.type !== 'pond') W.nodes.delete(e.id);
  W._rebuildNodeNav();
  stock(S, Object.fromEntries(RAW.map((k) => [k, 9000])));
  // houses, towers, walls and stairs by chance in one corner, as many as an order of the chain cannot hold
  const all = Object.values(DESIGNS);
  for (let i = 0; i < 4000 && W.plots[S].parts.length < 110; i++) { const o = { type: 'place', parts: all[at(4)](1.9 + at(7000) / 1000, 1.9 + at(7000) / 1000).map((q) => ({ ...q })) }; if (orderTie(W, S, o) > TIE) given(() => W.placeParts(who(S), o.parts)); }
  stock(S, { wood: 5 }); stock(B, { ...Object.fromEntries(RAW.map((k) => [k, 900])), coin: 20 });
  const x = { S, B, name: 'The old quarter', want: { coin: 7 }, setup: null }; x.setup = setupIn(W, w.owners);
  const bp = W.saveBlueprint(who(S), x.name), offer = W.market.createOffer(who(S), { give: { blueprints: [bp.id] }, want: { items: { ...x.want } } });
  W.market.deleteBlueprint(who(S), bp.id); W.market.acceptOffer(who(B), offer.id);
  const [own] = W.market.listBlueprints(who(B)); x.parts = own.partCount; x.cost = clean(own.cost); x.start = clean(W.players.get(who(B)).stock);
  // the first place of a lattice where the game lets it stand, and one where it does not
  for (let i = 0; i < 3000 && !(x.at && x.bad); i++) {
    const p = { x: at(14000) / 1000, z: at(14000) / 1000, rot: 90 * (1 + at(3)) }, r = given(() => W.placeBlueprint(who(B), own.id, { ...p, dryRun: true }));
    if (r.ok && !x.at) x.at = p; if (!r.ok && !x.bad) x.bad = { ...p, why: r.why };
  }
  if (!x.at || !x.bad) throw new Error('no place for the blueprint: ' + JSON.stringify([x.at, x.bad]));
  W.placeBlueprint(who(B), own.id, x.at);
  const h = landOf(W, B, {}); x.game = { building: Object.values(h.parts), goods: h.stock, grid: h.grid, room: h.room };
  return x;
}

/** A land that moves its stockpile while its settlers gather, and a neighbour whose settler comes to raid it. */
function pile() {
  const w = gameWorld(41, 24), W = w.world, V = 7, A = 6, who = (p) => W.plots[p].ownerId, O = plotOrigin(V);
  W.lift();
  rested(W);
  for (const p of [V, A]) W.players.get(who(p)).stock = { wood: 12, coin: 6 };
  const setup = heldBy(setupIn(W, w.owners), [V, A]), x = { setup, V, A, blocks: PILE.blocks, frames: [], to: null, back: null, ask: null };
  for (const p of w.plots) if (p !== V && p !== A) for (const u of of(W, p)) W.units.delete(u.id);
  const move = (o) => given(() => W.setLandInfo(who(V), { stockpile: { x: o.x, z: o.z } }));
  const from = (n) => (n.x - O.x - 12) ** 2 + (n.z - O.z - 12) ** 2, kinds = ['tree', 'rock', 'bush'], raider = of(W, A)[0].id;
  for (let b = 0; b < PILE.blocks; b++) {
    const f = { asks: [], orders: [], units: [], after: null };
    if (b === PILE.move) {
      // the first place well away from where it lies that the game takes
      for (let i = 4; i < 21 && !x.to; i++) for (let j = 4; j < 21 && !x.to; j++) if ((i - 12) ** 2 + (j - 12) ** 2 > 45) { const o = { x: i + 0.25, z: j + 0.5 }, r = move(o); if (r.ok) { x.to = o; f.orders.push({ ...o, ok: true, why: '' }); } }
      x.ask = { x: 12, z: 12 };
    } else if (b > PILE.move && b < PILE.again) { const r = move(x.ask); if (r.ok) throw new Error('the game moved it in block ' + b); f.asks.push(r.why); if (PILE.tries.includes(b)) f.orders.push({ ...x.ask, ok: false, why: r.why }); }
    else if (b === PILE.again) { const r = move(x.ask); if (!r.ok) throw new Error('the game does not move it again: ' + r.why); f.orders.push({ ...x.ask, ok: true, why: '' }); }
    W.tick(TURN);
    f.after = { pile: [W.plots[V].stockpile.x, W.plots[V].stockpile.z], goods: clean(W.players.get(who(V)).stock), units: of(W, V).map((u) => [u.id, Math.round((u.x - O.x) * 1e4), Math.round((u.z - O.z) * 1e4), clean(u.carry)]), spoil: clean(of(W, A).reduce((n, u) => { for (const [k, v] of Object.entries(u.carry)) n[k] = (n[k] || 0) + v; return n; }, { ...W.players.get(who(A)).stock })) };
    const send = (p, units, order) => { W.orderUnits(who(p), units, order); f.units.push({ plot: p, units, order: eraOrder(order) }); };
    if (b === 0) of(W, V).slice(0, 3).forEach((u, i) => send(V, [u.id], { type: 'gather', nodeId: nodesOf(W, V).filter((n) => n.type === kinds[i]).sort((a, c) => from(a) - from(c))[1].id }));
    if (b === PILE.raid) send(A, [raider], { type: 'raid', plotId: V });
    if (b === PILE.home) send(A, [raider], { type: 'home' });
    x.frames.push(f);
  }
  return x;
}

/** Orders to build of a land on whose ground units of eight others stand, one a block. */
function crowd() {
  const w = gameWorld(51, 24, { stock: { wood: 300, plank: 300, stone: 300, fiber: 300 } }), W = w.world, V = 11, others = w.plots.filter((p) => p !== V).slice(0, 8), O = plotOrigin(V), who = W.plots[V].ownerId;
  rested(W);
  for (const n of nodesOf(W, V)) if (n.type !== 'pond') W.nodes.delete(n.id);
  W._rebuildNodeNav();
  // three of each on a lattice of its northern half; the owner's own in the far corner
  const spots = []; for (let i = 0; i < 24; i++) spots.push([2 + (i % 8) * 2.7, 1.5 + Math.floor(i / 8) * 3]);
  others.forEach((p, i) => of(W, p).forEach((u, k) => { const [a, b] = spots[(i * 3 + k * 8) % 24]; u.x = O.x + a; u.z = O.z + b; }));
  of(W, V).forEach((u, i) => { u.x = O.x + 21 + 0.7 * i; u.z = O.z + 23; });
  const setup = heldBy(setupIn(W, w.owners), [V, ...others]), box = (x, z, sx = 0.3, sz = 0.5, more = {}) => ({ shape: 'box', material: 'stone', x, y: 0, z, sx, sy: 2, sz, rot: 0, ...more });
  for (const p of w.plots) if (p !== V && !others.includes(p)) for (const u of of(W, p)) W.units.delete(u.id);
  const [ux, uz] = spots[9], [vx, vz] = spots[2], place = (...parts) => ({ type: 'place', parts });
  const orders = [
    ['a wall between them', place(box(ux + 1.35, uz + 0.1, 0.4, 2))], ['a wall where one stands', place(box(ux, uz, 0.4, 2))], ['ten posts, eight clear and the last in the way of one', place(...Array.from({ length: 9 }, (_, i) => box(3 + i * 0.6, 10.5)), box(vx, vz))],
    ['a campfire where one stands', { type: 'station', kind: 'campfire', x: vx, z: vz, rot: 0 }], ['a campfire beside', { type: 'station', kind: 'campfire', x: vx + 1.35, z: vz + 1.5, rot: 0 }],
    ['ten posts where nobody is', place(...Array.from({ length: 10 }, (_, i) => box(3 + i * 0.6, 14)))], ['a floor under the feet of some', place(box(ux, uz, 5, 5, { sy: 0.1, material: 'wood' }))],
  ];
  const x = { setup, V, others, blocks: orders.length, frames: [] }, foreign = () => others.flatMap((p) => of(W, p).map((u) => [u.id, Math.round((u.x - O.x) * 1e4), Math.round((u.z - O.z) * 1e4)])), was = JSON.stringify(foreign());
  for (const [say, order] of orders) {
    const g = given(() => (order.type === 'place' ? W.placeParts(who, order.parts) : W.buildStation(who, { type: order.kind, x: order.x, z: order.z, rot: 0 })));
    W.tick(TURN);
    const h = landOf(W, V, {});
    x.frames.push({ say, order, ok: g.ok, why: g.why || '', after: { parts: Object.values(h.parts), stations: Object.values(h.stations), goods: h.stock, grid: h.grid } });
  }
  if (JSON.stringify(foreign()) !== was) throw new Error('units of the others walked in the game');
  x.foreign = foreign();
  return x;
}

/** The texts with one line of one of them changed: faults put there on purpose. */
function faults() {
  const f = (a, b, name = 'market') => { if (TEXTS[name].split(a).length !== 2) throw new Error(`${name}.era has changed, and the fault put into it must follow: ${a}`); return { ...TEXTS, [name]: TEXTS[name].replace(a, () => b) }; };
  return {
    'what the keeper gives is taken twice': f('no = r[0]; x.got.m = no; now.got = x.got;', 'no = r[0];'),
    'a request is answered twice': f('s.took = a[0]; one(', 'one('),
    'an accepted offer stays open': f('drop(K, f, a[2]); pay(K, p, who, f.give, a[4]);', 'pay(K, p, who, f.give, a[4]);'),
    'room is not given back': f('stock.room = stock.room + r[1]; hit', 'hit'),
    'the seller is not paid': f(' pay(K, f.by, f.who, f.want, total(f.give));', ''),
  };
}
/** The keeper's text whose run fails in every third block: a message to it is lost. */
const failing = () => { const a = 'entry fn wake(effects) {'; if (TEXTS.market.split(a).length !== 2) throw new Error('market.era has changed: ' + a); return { ...TEXTS, market: TEXTS.market.replace(a, () => a + ' if height() % 3 == 0 { fail("a fault put here"); }') }; };

export function marketInputs() {
  return { texts: TEXTS, failing: failing(), faults: faults(), trade: traded(8, 24, 18), jam: traded(2, 24, 4), small: traded(14, 6, 5), rivals: rivals(), papers: papers(), pile: pile(), crowd: crowd(), hides: hides() };
}
