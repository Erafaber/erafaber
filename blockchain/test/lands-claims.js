// What the tests of claimed lands share (blockchain/CONTRACT.md row 12a): an empty World, claims given and followed, and a random play of a World in which lands are claimed
// beside others at work, at war and gathering, with everything counted at every block.
import assert from 'node:assert/strict';
import { setupOf } from '../game/situations.mjs';
import { sha256 } from '../src/sha256.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { toD } from '../game/numbers.mjs';
import { CLAIMS, Lands, WILD } from '../game/lands.js';
import { NODES } from '../../sim/rules.js';
import { plotOrigin } from '../../sim/config.js';
import { Pair, gameWorld } from './lands-build.js';
import { TEXTS, bagOf, destroyed, dice, goodsOf, less, plus } from './lands-war.js';
import { NodeCount, abroadInput } from './lands-grounds.js';
import { frameOf, regionOf } from '../game/load.js';
import { Claims } from './lands-rivals.js';

const J = JSON.stringify;
/** The i-th participant without a land at the beginning: 64 hexadecimal digits. */
export const newcomer = (i) => (0xa000 + i).toString(16).repeat(16);
/** LAND_NUMBERS with other numbers of a claim. */
export const claimNumbers = (changed) => ({ claim: { ...LAND_NUMBERS.claim, ...changed } });
/** A World of the game with n lands, of which all begin at chain.world's setup, in the box: {g, world, owners}. */
export function worldOf(seed, n, { texts = TEXTS, ticks = 10, claim = {}, num = (x) => x } = {}) {
  const { world, owners } = gameWorld(seed, n), g = new Lands(texts), x = setupOf(world, owners, 1, undefined, { work: true, build: true });
  const r = g.setup({ ...x, num: num(x.num) }, { lands: claimNumbers(claim), ticks });
  if (r.ending !== 0) throw new Error(`${r.text} (line ${r.line})`);
  return { g, world, owners };
}
/** The plot of a participant, null for none. */
export const plotOf = (g, who) => g.read(`${CLAIMS}/of/${who}`);
/** A claim given now and drawn in the next block: the plot, or an error. */
export function claimed(g, who, name = '') {
  const r = g.claim(who, { name }); if (r.ending !== 0) throw new Error(r.text);
  g.block(); const m = g.applied.find((a) => a.to === CLAIMS); if (!m || m.ending !== 0) throw new Error('the lot: ' + (m && m.text));
  return plotOf(g, who);
}
/** The first two turns of a claimed land, which begin it. Other lands' turns: others(). */
export function begins(g, p, others = () => {}) {
  for (const last of [false, true]) { g.block(); others(); const r = g.turn(p); if (r.ending !== 0 || r.result.begun !== last) throw new Error(`plot ${p}: ${r.text || J(r.result)} (line ${r.line})`); }
}

/** A lot that draws plot p of those free now (claims.era lot: a plot that is closing keeps its last holder's name). rest: the digits that scatter the land. */
export function drawOf(g, p, rest = '5'.repeat(52)) {
  const free = g.read(`${CLAIMS}/names`).map((o, q) => [o, q]).filter(([o, q]) => o === '' && q !== LAND_NUMBERS.claim.crater).map(([, q]) => q), i = free.indexOf(p);
  if (i < 0) throw new Error('nobody can draw plot ' + p); return i.toString(16).padStart(12, '0') + rest;
}
/** Lands of n settlers, those beside `plot` alone, all of them at the nodes of the wild near it, with few goods left in each: claiming's `given`. claim: the block in which the plot is asked for; call: the first for a turn of it. */
export function besideWild(plot, { n = 8, few = 5, claim = 0, call = 4 } = {}) {
  const some = [plot - 1, plot + 1, plot - 5, plot + 5].filter((q) => q >= 0 && q < 25 && q !== 12 && Math.abs((q % 5) - (plot % 5)) <= 1);
  const { setup, orders } = abroadInput(n, { some, at: () => [plot], few }), num = setup.num, { x, z } = frameOf(num, plot), w = num.world, on = (r) => r[3] >= x + w.wild && r[4] >= z + w.wild && r[3] <= x + w.wild + w.plot && r[4] <= z + w.wild + w.plot;
  // (the game's World of 24 lands has nodes of its own on every ground: those of the plot that is claimed later are none, and who was sent there goes to the wild)
  const rs = setup.rs.filter((r) => !on(r)), wild = rs.filter((r) => regionOf(num, r[3], r[4]) === plot && num.nt[r[2]].g && r[5] > 0), all = new Map(rs.map((r) => [r[0], r])), units = new Map(setup.units.map((u) => [u[0], u]));
  orders.forEach((o, i) => { if (all.has(o.order.nodeId)) return; const r = wild[i % wild.length], u = [...units.get(o.units[0])]; [u[4], u[5]] = [r[3] + 13000, r[4]]; units.set(u[0], u); o.order = { ...o.order, nodeId: r[0] }; });
  return { call, claim, orders, plot, setup: { ...setup, rs, units: setup.units.map((u) => units.get(u[0])) } };
}
function crowded({ setup }, { texts, claim }) {
  const g = new Lands(texts), r = g.setup(setup, { lands: claimNumbers(claim), ticks: 10 }); if (r.ending !== 0) throw new Error(r.text); return { g };
}

const fx = (v) => Math.round(v * 1e4);
/**
 * A Pair whose lands were all claimed: in the box a World without a land, in which each land of the game's World is claimed on the plot it has there; then the game's own starting nodes and settlers are moved to where the
 * lot scattered those of the box (the same kinds, as many), and stocks and needs are the game's. Both at tick 0.
 */
export function claimedPair({ world, owners, texts = TEXTS }) {
  const plots = owners.map((o, p) => (o ? p : -1)).filter((p) => p >= 0), own = (n) => plots.includes(n.plotId);
  const empty = Object.assign(Object.create(world), { nodes: new Map([...world.nodes].filter(([, n]) => !own(n))), units: new Map(), plots: world.plots.map((p) => ({ ...p, ownerId: null })) });
  const P = new Pair({ world: empty, owners: owners.map(() => ''), texts, lands: claimNumbers({ every: 1 }) }), g = P.g; P.world = world;
  for (const [i, p] of plots.entries()) { g.lot = (m) => drawOf(g, p, sha256(m.number + ' ' + p).slice(12)); if (claimed(g, newcomer(i)) !== p) throw new Error('another plot than ' + p); g.block(); }
  for (const last of [false, true]) { for (const p of plots) { const r = g.turn(p); if (r.ending !== 0 || r.result.begun !== last) throw new Error(r.text || J(r.result)); } g.block(); }
  for (const p of plots) {
    const O = plotOrigin(p), e = g.num.world.wild, nodes = Object.entries(g.own(p, 'nodes')).filter(([, n]) => n.own).sort((a, b) => a[1].n - b[1].n), theirs = [...world.nodes.values()].filter((n) => n.plotId === p);
    if (J(theirs.map((n) => [n.type, n.amount])) !== J(nodes.map(([, n]) => [n.kind, n.amount]))) throw new Error('other nodes than the game\'s: ' + J(nodes.map(([, n]) => n.kind)));
    theirs.forEach((n, i) => { const [id, m] = nodes[i]; P.map.set(n.id, id); n.x = O.x + (m.x - e) / 1e4; n.z = O.z + (m.z - e) / 1e4; });
    const mine = g.own(p, 'units'), us = [...world.units.values()].filter((u) => u.plotId === p); if (us.length !== mine.length) throw new Error('other settlers');
    us.forEach((u, i) => { P.map.set(u.id, mine[i].id); u.x = O.x + (mine[i].x - e) / 1e4; u.z = O.z + (mine[i].z - e) / 1e4; });
    g.put(p, 'units', mine.map((m, i) => ({ ...m, needs: ['hunger', 'thirst', 'energy'].map((k) => toD(us[i].needs[k])) }))); P.stock(p, world.players.get(world.plots[p].ownerId).stock);
  }
  world._rebuildNodeNav(); for (const p of plots) world._rebuildPlotIndex(p);
  g.block(); return P;
}

/**
 * RANDOM PLAY. lands: how many the World begins with; people: who want one; blocks; fate: [refused, lost, late] of ten messages. Every land sends its units to gather, raid and strike about it; newcomers claim,
 * again and again and while they may not; strangers say lost claims again and ask lands that have not begun for turns; some who claimed come late or never; names change. After the messages of every block and after its
 * turns every node has one keeper and what it gave is there, every good is counted, no plot and no name has two holders. make: another World than one by orders (lands-terrain.js madeWorld). -> {bad: the first thing wrong or null, seen, g}
 */
export function claiming(seed, { texts = TEXTS, lands = 6, people = 12, blocks = 90, fate = [0, 0, 0], every = 4, window = 5, given = null, make = worldOf } = {}) {
  const roll = dice(seed), few = (num) => ({ ...num, nt: Object.fromEntries(Object.entries(num.nt).map(([k, n]) => [k, n.rg > 0 ? { ...n, rg: 151 } : n])) });
  const { g } = given ? crowded(given, { texts, claim: { every, window } }) : make(seed, lands, { texts, claim: { every, window }, num: few }), P = g.num.world.plots;
  const seen = { claimed: 0, refused: 0, begun: 0, calls: 0, renamed: 0, handed: 0, half: 0, owed: 0, visited: 0, again: 0, never: 0, dead: 0, orders: 0, messages: {} };
  const people_ = Array.from({ length: people }, (_, i) => newcomer(i)), lazy = new Map(), asleep = new Map(), named = new Map();
  if (!given) for (const p of g.owners.keys()) { g.put(p, 'stock', { goods: { iron_tools: 1, bow: 1 }, room: 5000 }); g.put(p, 'units', g.own(p, 'units').map((u) => ({ ...u, needs: u.needs.map(() => toD(100)), weapon: roll(3) ? 0 : 1 }))); }
  // every node holds little, so that many are empty or growing when a land takes them over
  if (!given) for (let p = 0; p < P; p++) { const list = Object.fromEntries(Object.entries(g.kept(p) || {}).map(([id, n]) => [id, n.amount > 0 ? { ...n, amount: Math.min(n.max, 1 + roll(5)) } : n])); if (g.owners.has(p)) g.put(p, 'nodes', list); else if (g.kept(p)) g.state.apply([[`${WILD}/${p}/nodes`, J(list)]]); }
  g.block();
  if (fate.some((n) => n > 0)) g.fate = (m) => { const n = roll(10), [a, b, c] = fate, what = n < a ? 'refused' : n < a + b ? 'lost' : n < a + b + c ? 'late' : 'applied'; seen.messages[what] = (seen.messages[what] || 0) + 1; if (m.to === CLAIMS && what !== 'applied') seen.messages.lot = (seen.messages.lot || 0) + 1; return what; };
  const count = new NodeCount(g), claims = new Claims(g), here = () => [...g.owners.keys()].filter((p) => g.begun(p)), drawn = new Set(g.owners.keys());
  const units = () => new Map(here().flatMap((p) => g.own(p, 'units').map((u) => [u.id, bagOf(g, u)])));
  let want = goodsOf(g);
  const step = (f) => {
    const was = units(), had = new Map([...Array(P).keys()].map((p) => [p, g.begun(p)])), before = new Map([...Array(P).keys()].filter((p) => !had.get(p)).map((p) => [p, { nodes: g.kept(p) || {}, got: Object.fromEntries([...g.owners.keys()].map((q) => [q, g.begun(q) ? (g.own(q, 'got') || {})[p] || 0 : 0])), owed: Object.fromEntries([...g.owners.keys()].map((q) => [q, g.read(`${WILD}/${p}/owed/${q}`)])) }])), bad = [];
    f();
    for (const p of g.owners.keys()) if (!drawn.has(p)) { drawn.add(p); plus(want, g.read(`${CLAIMS}/land/${p}`).stock.goods); }
    for (const p of had.keys()) if (!had.get(p) && g.begun(p)) {
      // the hand-over: the same nodes with the same goods, and what was granted
      const now = g.own(p, 'nodes'), own = g.read(`${CLAIMS}/land/${p}`).nodes, o = before.get(p); seen.handed++;
      for (const [id, n] of Object.entries(o.nodes)) {
        const m = now[id]; if (!m) { bad.push(`${id} was not handed over`); continue; }
        const ripe = n.amount === 0 && n.by > 0 && g.height >= n.by;
        if (m.amount !== (ripe ? m.max : n.amount) || (!ripe && n.amount === 0 && (m.by !== n.by || n.by > 0 && m.regrow <= g.own(p, 'turn').t))) bad.push(`${id}: ${J(n)} became ${J(m)}`);
        if (n.amount < n.max) seen.half++;
        // (the count goes on from what the new keeper says)
        if (ripe) { count.empty.set(id, null); count.grown++; } const w = count.was.get(id); count.was.set(id, { ...w, amount: m.amount, by: m.by, regrow: m.regrow });
      }
      // (what its taker has taken before stays behind)
      for (const [q, all] of Object.entries(o.owed)) { const rest = (all || []).filter((x) => x[0] > (o.got[q] || 0)), l = rest.length ? rest : null; if (l) seen.owed++; if (J(l) !== J(g.own(p, 'owed/' + q))) bad.push(`owed/${q} of ${p}: ${J(l)} became ${J(g.own(p, 'owed/' + q))}`); }
      for (const [id, n] of Object.entries(own)) { if (now[id] === undefined || o.nodes[id]) bad.push(id + ' is new and was there'); count.was.set(id, { ...n, plot: p }); count.empty.set(id, null); }
      if (Object.keys(now).length !== g.own(p, 'land').nodes) bad.push(`plot ${p} counts ${g.own(p, 'land').nodes} nodes of ${Object.keys(now).length}`);
      const f = 120000; for (const q of here()) if (q !== p) for (const u of g.own(q, 'units')) { const x = u.x + (q % 5 - p % 5) * 360000, z = u.z + (Math.floor(q / 5) - Math.floor(p / 5)) * 360000; if (x >= f && z >= f && x < 3 * f && z < 3 * f) seen.visited++; }
    }
    const now = units(), dead = [...was.keys()].filter((id) => !now.has(id)), c = count.next(new Set()); bad.push(...c.bad); seen.dead += dead.length;
    want = less(plus({ ...want }, c.given), destroyed(g, dead.map((id) => was.get(id))));
    const have = goodsOf(g); if (J(have) !== J(want)) bad.push(J({ more: less(have, want) }));
    const names = g.read(`${CLAIMS}/names`), all = g.read(`${CLAIMS}/holders`);
    for (const p of names.keys()) if ((names[p] === '') !== (all[p] === '') || (all[p] !== '' && plotOf(g, all[p]) !== p)) bad.push(`plot ${p}: ${all[p]} ${names[p]}`);
    if (new Set(names.filter(Boolean).map((n) => n.toLowerCase())).size !== names.filter(Boolean).length) bad.push('two of one name: ' + J(names));
    return bad.length ? J({ block: g.height, bad }) : null;
  };
  const near = (p) => { const l = Array.from({ length: P }, (_, q) => q).filter((q) => Math.abs((q % 5) - (p % 5)) + Math.abs(Math.floor(q / 5) - Math.floor(p / 5)) <= 1); const soon = l.filter((q) => q !== p && g.owners.has(q) && !g.begun(q)); return soon.length && roll(3) ? soon[roll(soon.length)] : l[roll(l.length)]; };
  if (given) for (const o of given.orders) { const r = g.call(g.name(o.plot), 'order', { units: o.units, order: o.order }, g.owners.get(o.plot)); if (r.ending !== 0) throw new Error(r.text); }
  for (let b = 0; b < blocks; b++) {
    if (given && b === given.claim) { g.lot = () => drawOf(g, given.plot); const r = g.claim(newcomer(0)); if (r.ending !== 0) throw new Error(r.text); }
    for (const p of here()) for (const u of g.own(p, 'units')) if ((u.order.type === 'idle' && roll(2)) || roll(40) === 0) {
      const q = near(p), foes = q !== p && g.begun(q) ? g.own(q, 'units') : [], n = roll(12), list = Object.entries(g.kept(q) || {}).filter(([, x]) => x.kind !== 'pond');
      const order = n === 0 && foes.length ? { type: 'raid', plotId: q } : n === 1 && foes.length ? { type: 'attack', target: { kind: 'unit', id: foes[roll(foes.length)].id, plotId: q } } : n === 2 || !list.length ? { type: 'home' } : { type: 'gather', nodeId: list[roll(list.length)][0], plotId: q };
      if (g.call(g.name(p), 'order', { units: [u.id], order }, g.owners.get(p)).ending === 0) seen.orders++;
    }
    let bad = step(() => g.block()); if (bad) return { bad, seen, g };
    bad = step(() => {
      if (!given) for (const who of people_) if (roll(4) === 0) { const r = g.claim(who, { name: ['', 'Ana', 'ana ', 'BOB', ' b\tob', 'Player 3'][roll(6)] }); if (r.ending === 0) { seen.claimed++; if (roll(5) === 0) lazy.set(who, roll(2) ? Infinity : b + 6 + roll(25)); } else seen.refused++; }
      if (roll(3) === 0) if (g.call(CLAIMS, 'again', {}, newcomer(999)).ending === 0) seen.again++;
      for (const [p, who] of g.owners) {
        if (roll(60) === 0) asleep.set(p, b + 3 + roll(20));
        if (!g.begun(p)) { const by = given ? (b >= given.call ? who : null) : (lazy.get(who) || 0) > b ? (roll(40) ? null : newcomer(998)) : roll(8) === 0 ? who : null; if (!by) continue; const r = g.call(g.name(p), 'turn', {}, by); if (by !== who) { assert.match(r.text, /obeys only its participant/); continue; } assert.equal(r.ending, 0, r.text + ' ' + r.line); if (r.result.begun) seen.begun++; else seen.calls++; continue; }
        if ((asleep.get(p) || 0) > b) continue;
        const r = g.turn(p); assert.equal(r.ending, 0, r.text + ' ' + r.line);
        if (roll(30) === 0) { const x = { player: ['Ana', 'bob', 'Zed 2'][roll(3)], ...(roll(2) ? { name: 'A land', color: '#A0b1C2' } : {}) }, h = named.get(p), t = g.rename(p, x); if (t.ending === 0) { seen.renamed++; if (h !== undefined && g.height < h + 60) throw new Error('renamed too soon'); named.set(p, g.height); } }
      }
    }); if (bad) return { bad, seen, g };
    bad = claims.next(); if (bad.length) return { bad: J({ block: g.height, bad }), seen, g };
  }
  seen.never = g.owners.size - here().length;
  return { bad: null, seen, g };
}
