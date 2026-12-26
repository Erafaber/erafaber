// The game and lands side by side, and the notices of both (blockchain/CONTRACT.md row 12a): the game's as it says them, the lands' read out of their keys block by block (game/notices.js).
import assert from 'node:assert/strict';
import { SITUATIONS, WORK_SITUATIONS, eraOrder, groundSituation, setupOf, situation } from '../game/situations.mjs';
import { Lands } from '../game/lands.js';
import { noticesOf } from '../game/notices.js';
import { heldBy } from './lands-grounds.js';
import { TEXTS } from './lands-war.js';

export const TRUCE = 3;
/** What a player is told of the land of each plot, block by block: orders(plot, entry, input, run) as they are given, then next() after the turns of a block -> [[plot, key, text, tick], ...]. */
export class Watch {
  constructor(g, name) { this.g = g; this.name = name; this.memory = new Map(); this.before = this.#all(); this.given = new Map(); }
  #all() { return new Map([...this.g.owners.keys()].map((p) => [p, this.g.told(p, this.g.height)])); }
  orders(p, entry, input, run, lost = undefined) { if (run.ending === 0) this.given.set(p, [...(this.given.get(p) || []), { entry, input, lost, result: run.result }]); return run; }
  next() {
    const now = this.#all(), out = [];
    for (const [p, after] of now) { const r = noticesOf({ after, before: this.before.get(p) || null, memory: this.memory.get(p), name: this.name, orders: this.given.get(p) || [] }); this.memory.set(p, r.memory); for (const n of r.list) out.push([p, n.key, n.text, n.tick]); }
    this.before = now; this.given.clear(); return out;
  }
}
/** A situation in both, T ticks a block -> {game, lands: [[plot, key, text, tick], ...]}. s: one of its own, as situations.mjs gives them (lands: the plots held; truce: {plot, from}; both(k, W, g, watch): what is done to both at tick k). */
export function toldOf(name, { T = 10, s = null } = {}) {
  s = s || ([...SITUATIONS, ...WORK_SITUATIONS].includes(name) ? situation(name) : groundSituation(name)); const W = s.world, g = new Lands(TEXTS), game = [], lands = [], all = setupOf(W, s.owners, 1, undefined, { work: true, build: !!s.build });
  const su = g.setup(s.lands ? heldBy(all, s.lands) : all, { ticks: T, lands: { truce: TRUCE } }); if (su.ending !== 0) throw new Error(su.text); g.begunAt(g.height);
  const plots = [...g.owners.keys()], names = new Map([...W.units.values()].map((u) => [u.id, u.name])), watch = new Watch(g, (id, kind) => names.get(id) || kind + '?'), notice = W._notice;
  W._notice = function (id, key, text, pause = 20) { const n = this._noticeAt.get(id + ':' + key), p = [...this.players.values()].find((x) => x.id === id); if (p && plots.includes(p.plotId) && !(n !== undefined && this.time < n)) game.push([p.plotId, key, text, this.tickCount]); return notice.call(this, id, key, text, pause); };
  for (let t = 0; t < s.ticks; t += T) {
    const away = s.truce && t >= s.truce.from ? s.truce.plot : -1;
    for (let k = t; k < t + T; k++) {
      if (s.both) s.both(k, W, g, watch);
      for (const o of s.orders(W, k)) {
        const who = W.plots[o.plot].ownerId, x = o.order && eraOrder(o.order, s.lands ? W : null);
        try { if (o.craft) W.craft(who, o.craft.recipe, o.craft.times); else if (o.equip) W.equipUnit(who, o.equip.unit, o.equip.weapon); else W.orderUnits(who, o.units, o.order); } catch { /* refused in both, or the lands' own rules say otherwise: other tests */ }
        if (o.craft) g.craft(o.plot, o.craft.recipe, o.craft.times); else if (o.equip) g.equip(o.plot, o.equip.unit, o.equip.weapon); else watch.orders(o.plot, 'order', { order: x, units: o.units }, g.order(o.plot, o.units, x));
      }
      if (s.truce && k === s.truce.from + (TRUCE - 1) * T) { const p = W.players.get(W.plots[s.truce.plot].ownerId); W.setOnline(p.id, false); p.offlineAt = -1e6; }
      W.tick(1);
    }
    g.block(); for (const p of plots) { if (p === away) continue; const r = g.turn(p); if (r.ending !== 0) throw new Error(`${name} tick ${t}: ${r.text} (line ${r.line})`); }
    lands.push(...watch.next());
  }
  return { game, lands, g, W };
}
/** The two lists matched: {same: [[plot, key, text, the lands' tick less the game's]], none: of the game with none here, more: here alone}. Of one key and plot, in order. */
export function matched({ game, lands }) {
  const left = [...lands], same = [], none = [];
  for (const n of game) { const i = left.findIndex((m) => m[0] === n[0] && m[1] === n[1]); if (i < 0) { none.push(n); continue; } same.push([n[0], n[1], n[2] === left[i][2] ? n[2] : `${n[2]} | ${left[i][2]}`, left[i][3] - n[3]]); left.splice(i, 1); }
  return { more: left, none, same };
}

export const kinds = (l) => l.map((n) => [n[0], n[1].split(':')[0]]);
/** Nothing different but the time, which is at most a block (and what a message brings, two) late. */
export const alike = (m, late = 20) => { for (const [p, key, text, d] of m.same) { assert.ok(!text.includes(' | '), text); assert.ok(d <= late && d >= -10, JSON.stringify([p, key, d])); } };
/** The recorded situations of work and of gathering abroad, and the notices each of them shows; which file plays those of work, the longest alone. */
export const RECORDED = { gather: [], craft: [], hunger: ['death', 'dying', 'no-food'], 'raid-work': ['attacked', 'death', 'raided'], ruin: ['attacked', 'full'], long: ['full'], abroad: [], crater: [], wilds: [], last: [], bush: [], struck: ['death'], truce: ['truce-node'] };
export const PARTS = [['gather', 'craft', 'hunger', 'raid-work', 'ruin'], ['long']];
/** One of them beside the game: every notice of the game, with its text and its pauses. */
export function recorded(name, t) {
  const m = matched(toldOf(name)); alike(m); t.diagnostic(`${name}: ${m.same.length} the same, of the game alone ${JSON.stringify(kinds(m.none))}, here alone ${JSON.stringify(kinds(m.more))}`);
  // `hunger`: its order of tick 3 is taken in the next block here, and the settler lay down first: it never fell
  assert.deepEqual([kinds(m.none), m.more], name === 'hunger' ? [[[9, 'collapse']], []] : [[], []], name); assert.deepEqual([...new Set(m.same.map((n) => n[1].split(':')[0]))].sort(), RECORDED[name], name);
}
