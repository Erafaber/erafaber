// What the tests of the page, the tools and the seat share (blockchain/CONTRACT.md, "Row 12c3").
import assert from 'node:assert/strict';
import { Lands } from '../game/lands.js';
import { Mirror, Page } from '../game/page.js';

const sorted = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
/** What a page shows, in one order: of a Mirror that took the messages, and of a page that reads the state fresh. */
export const shown = (m) => ({ land: m.land, loot: m.loot, nodes: sorted(m.nodes.values()), offers: m.offers, plots: m.plots, shots: m.shots, units: sorted(m.units.values()), you: m.you });

/** A page followed block after block with what a client makes of its messages beside it: after every block the two are compared with a page that reads the same state anew. */
export class Followed {
  constructor(get, who, { genesis = 'g', memory = null } = {}) { this.get = get; this.who = who; this.page = new Page({ get, who, memory }); this.mirror = new Mirror(); this.genesis = genesis; this.last = null; this.chars = []; }
  open(height, hash = 'h' + height) { this.last = { states: [], messages: this.page.open({ height, hash, genesis: this.genesis }) }; return this.#take(height); }
  block(height, more = {}) { this.last = this.page.block({ height, hash: 'h' + height, ...more }); return this.#take(height); }
  #take(height) {
    const { states, messages } = this.last; assert.ok(states.length === 0 || states.length === 10); for (const m of [...states, ...messages]) if (m !== null) wellMade(m, this.who);
    this.chars.push(states.concat(messages).reduce((n, m) => n + (m === null ? 0 : JSON.stringify(m).length), 0));
    this.mirror.take(JSON.parse(JSON.stringify(states))).take(JSON.parse(JSON.stringify(messages)));
    const fresh = new Mirror().take(JSON.parse(JSON.stringify(new Page({ get: this.get, who: this.who, memory: JSON.parse(JSON.stringify(this.page.memory)) }).open({ height, hash: 'h' + height }))));
    assert.deepEqual(shown(this.mirror), shown(fresh), `block ${height}: what the messages gave is what the state says`); assert.equal(this.mirror.height, height);
    return this.last;
  }
}

/** What run() plays on a bench (Lands), with pages that follow it: of who holds the first land, the last, and nobody. seen(page, g), after each block. -> the pages */
export function watched(run, seen = () => {}) {
  const block = Lands.prototype.block, all = []; let error = null; const by = new Map();
  Lands.prototype.block = function (...a) {
    if (this.owners.size > 0 && error === null) try {
      if (!by.has(this)) { const o = [...this.owners.values()], l = [o[0], o.at(-1), null].map((who) => new Followed((k) => this.state.get(k), who)); by.set(this, l); all.push(...l); for (const f of l) f.open(this.height); } else for (const f of by.get(this)) { f.block(this.height); seen(f, this); }
    } catch (e) { error = e; }
    return block.apply(this, a);
  };
  try { run(); } finally { Lands.prototype.block = block; }
  if (error !== null) throw error; return all;
}

const num = (v) => typeof v === 'number' && Number.isFinite(v), text = (v) => typeof v === 'string', whole = Number.isInteger, bag = (b) => b && typeof b === 'object' && Object.values(b).every((n) => whole(n) && n > 0), maybe = (f) => (v) => v === null || f(v), yes = (v) => typeof v === 'boolean';
const list = (f) => (v) => Array.isArray(v) && v.every(f), WHO = (v) => text(v) && v.length === 64;
const PLAN = { id: text, name: text, partCount: whole, cost: bag }, BLUEPRINT = { ...PLAN, author: text }, order = (o) => ({ idle: ['type'], home: ['type'], move: ['type', 'x', 'z'], guard: ['type', 'x', 'z'], gather: ['nodeId', 'type'], raid: ['plotId', 'type'], attack: ['target', 'type'] })[o.type]?.join() === Object.keys(o).sort().join();
/** The shapes of SPEC.md "Data model": every field and no other. */
export const SHAPES = {
  part: { id: text, shape: text, material: text, x: num, y: num, z: num, sx: num, sy: num, sz: num, rot: num, gate: yes, color: maybe((c) => /^#[0-9a-f]{6}$/.test(c)), hp: num, maxHp: num },
  node: { id: text, type: text, x: num, z: num, amount: whole, max: whole, plotId: maybe(whole), planted: yes },
  unit: { id: text, kind: text, plotId: whole, ownerId: WHO, name: text, x: num, z: num, angle: num, hp: whole, maxHp: whole, weapon: maybe(text), carry: bag, order, state: (s) => ['idle', 'walking', 'harvesting', 'fighting', 'guarding', 'eating', 'drinking', 'sleeping', 'waiting', 'full', 'blocked', 'hauling', 'raiding'].includes(s), needs: (n) => Object.values(n).every((v) => whole(v) && v >= 0 && v <= 100) },
  shot: { id: text, x: num, z: num, ownerPlotId: whole }, loot: { id: text, x: num, z: num, items: bag },
  land: { stock: bag, cap: whole, used: whole, escrow: bag, toolTier: whole, housing: whole, blueprints: list((b) => fits(b, BLUEPRINT)), stats: (s) => Object.keys(s).sort().join() === 'kills,losses,raided,stolen' },
  offer: { id: text, sellerId: WHO, sellerName: text, give: (g) => bag(g.items) && g.blueprints.every((b) => fits(b, PLAN)), want: (w) => bag(w.items), to: maybe(text), createdAt: num },
};
SHAPES.station = { id: text, type: text, x: num, z: num, rot: num, hp: num };
SHAPES.plot = { id: whole, ownerId: maybe(WHO), ownerName: maybe(text), name: text, description: text, color: (c) => /^#[0-9a-fA-F]{6}$/.test(c), stockpile: (s) => num(s.x) && num(s.z), parts: list((p) => fits(p, SHAPES.part)), stations: list((s) => fits(s, s.type === 'sign' ? { ...SHAPES.station, text } : SHAPES.station)), truce: yes, era: text, public: yes };
/** '' or the field that is wrong. */
export function wrongIn(o, shape) { if (o === null || typeof o !== 'object') return 'no record'; for (const k of Object.keys(o)) if (!(k in shape)) return 'too much: ' + k; for (const [k, f] of Object.entries(shape)) if (!(k in o)) return 'missing: ' + k; else if (!f(o[k])) return `${k}: ${JSON.stringify(o[k])}`; return ''; }
const fits = (o, shape) => { const w = wrongIn(o, shape); if (w) throw new Error(`${w} in ${JSON.stringify(o)}`); return true; };
const EVENTS = { kill: { unitId: text, unitName: text, plotId: whole, byPlotId: maybe(whole), cause: maybe(text) }, hit: { x: num, z: num, amount: num }, raid: { fromPlotId: whole, toPlotId: whole, items: bag }, destroyed: { plotId: whole, what: text, byPlotId: maybe(whole) }, notice: { playerId: WHO, text }, join: { playerId: WHO, name: text }, leave: { playerId: WHO, name: text }, truce: { plotId: whole, on: yes } };
const many = (k) => list((x) => fits(x, SHAPES[k]));
const MESSAGES = {
  welcome: { you: (y) => Object.keys(y).join() === 'id,plotId,aiSecret' && y.aiSecret === null, rules: (r) => !!r.MATERIALS, world: (w) => w.worldSize === 192 && w.plots.length === 25 && many('plot')(w.plots) && many('node')(w.nodes), land: maybe((l) => fits(l, SHAPES.land)), offers: many('offer') },
  plot: { plot: (p) => fits(p, SHAPES.plot) }, nodes: { nodes: list((n) => (n.removed ? Object.keys(n).join() === 'id,removed' : fits(n, SHAPES.node))) }, hp: { hp: list((h) => whole(h[0]) && text(h[1]) && num(h[2]) && h.length === 3) }, land: { land: (l) => fits(l, SHAPES.land) }, market: { offers: many('offer') },
};
export function wellMade(m, who) {
  const { t, ...o } = m; let shape = MESSAGES[t];
  if (t === 'state') shape = { ...(o.full ? { full: yes } : { moves: list((v) => v.length >= 6 && v.length <= 7 && num(v[1]) && num(v[2]) && num(v[3]) && whole(v[4]) && text(v[5])), gone: list(text) }), units: many('unit'), shots: many('shot'), loot: many('loot') };
  if (t === 'event') { shape = { kind: text, ...EVENTS[o.kind] }; if (o.kind === 'notice') assert.equal(o.playerId, who, 'a notice is its player\'s alone'); }
  if (t === 'chain') shape = { height: whole, hash: text, ...('genesis' in o ? { genesis: text, alarms: whole } : {}) };
  assert.ok(shape, 'a message ' + t); assert.equal(wrongIn(o, shape), '', JSON.stringify(m).slice(0, 300));
}
