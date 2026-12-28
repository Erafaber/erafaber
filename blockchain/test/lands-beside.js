// The game and the chain side by side at the hands of their players (blockchain/CONTRACT.md, "Row 12c3"): a World of sim/ behind its own GameHost, which speaks the protocol of SPEC.md, and the same World as
// programs, each land played by a Seat. The same call goes to both; what they answer, every message they send and the state both pages show are compared, ids mapped. What differs is a line of
// game/differences.js or a fault. Node only: it reads the game.
import assert from 'node:assert/strict';
import { World } from '../../sim/world.js';
import { GameHost } from '../../sim/host.js';
import { setupOf } from '../game/situations.mjs';
import { DIFFERENCES, SAID } from '../game/differences.js';
import { Lands } from '../game/lands.js';
import { frameOf } from '../game/load.js';
import { Mirror } from '../game/page.js';
import { Seat } from '../game/seat.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { claimNumbers, newcomer } from './lands-claims.js';
import { shown, wellMade } from './lands-page.js';
import { drawnCall } from './lands-seat.js';
import { TEXTS, dice } from './lands-war.js';

const J = JSON.stringify, copy = (v) => (v === undefined ? null : JSON.parse(J(v))), isObj = (v) => v !== null && typeof v === 'object';
export const PUBS = (i) => 'key-of-land-' + i;

/** Two values compared field by field: [[path, here, in the game], ...]; numbers the same to a hundredth, which is how fine the page draws. */
export function apart(here, game, path = '') {
  if (typeof here === 'number' && typeof game === 'number') return Math.abs(here - game) <= 0.0101 ? [] : [[path, here, game]];
  if (!isObj(here) || !isObj(game)) return here === game ? [] : [[path, here, game]];
  if (Array.isArray(here) !== Array.isArray(game)) return [[path, here, game]];
  if (Array.isArray(here) && here.every((x) => isObj(x) && 'id' in x) && game.every((x) => isObj(x) && 'id' in x)) { const by = (l) => Object.fromEntries(l.map((x) => ['#' + x.id, x])); here = by(here); game = by(game); }
  if (Array.isArray(here) && here.length !== game.length) return [[path + '.length', here.length, game.length, here, game]];
  return [...new Set([...Object.keys(here), ...Object.keys(game)])].flatMap((k) => (k in here && k in game ? apart(here[k], game[k], `${path}.${k}`) : [[`${path}.${k}`, k in here ? here[k] : 'missing', k in game ? game[k] : 'missing']]));
}

/** A text with "..." for whatever stands there. */
export const pattern = (text) => new RegExp('^' + text.split('...').map((s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('.*') + '$', 's');
/** Which line of game/differences.js a field that differs belongs to: (path, here, in the game, where, the two) => is it that? */
export const FIELDS = {
  secret: (path, here) => path === '.you.aiSecret' && here === null,
  names: (path, here, game, where, B) => /\.name$/.test(path) && /units|recruit|equip/.test(where + path) && typeof here === 'string' && typeof game === 'string',
  spot: (path, here, game, where, B) => (where === 'answer recruit' && /^\.[xz]$/.test(path) && Math.abs(here - game) < 12) || (B.recruits > 0 && /units|equip_unit/.test(where + path) && /\.(x|z|state|order\.\w+)$/.test(path) && [...B.recruited].some((id) => (where === 'answer equip_unit' ? B.last : path).includes('#' + id + '.'))),
  target: (path, here, game) => /order\.target\.plotId$/.test(path) && Number.isInteger(here) && game === 'missing',
  seller: (path, here, game, where, B) => /\.(sellerName|to|author)(\.untrusted_text)?$/.test(path) && B.joined > 0,
  rules: (path, here, game, where) => where === 'answer get_rules' && (/^\.notes\./.test(path) || path === '.rules.TRUCE.OFFLINE_S'),
  angle: (path, here, game) => /\.angle$/.test(path) && typeof here === 'number' && typeof game === 'number',
  needs: (path, here, game, where) => where === 'messages' && /\.needs\.\w+$/.test(path) && Math.abs(here - game) <= 5,
  regrows: (path, here, game) => /regrows_in_s$/.test(path) && Math.abs(here - game) === 1,
  ways: (path, here, game, where, B) => B.abroad === true && /(\.[xz]|\.state|\.angle)$/.test(path) && /units|equip|foreign/.test(where + path),
  twice: (path, here, game, where, B) => B.twice === true && /\.(partCount|cost\.\w+)$/.test(path) && here < game,
  created: (path, here, game) => /\.createdAt$/.test(path) && Number.isInteger(here) && typeof game === 'number',
};
/** Which line says that one takes what the other refuses. */
export const TAKEN = {
  unknown: (name, here, game, what) => what.t !== undefined && here.error === 'Unknown command.' && game.result === null,
  held: (name, here, game) => name === 'place_blueprint' && here.ok && /^parts\[\d+\] is not supported/.test(game.error),
};

export class Beside {
  /** world: a World of the game whose lands are held; ticks: of a block; rename: blocks between two changes of names. */
  constructor(world, { ticks = 10, rename = 1, truce = 100000, texts = TEXTS } = {}) {
    this.W = world; this.map = new Map(); this.made = new Set(); this.shownLines = new Set(); this.count = { calls: 0, messages: 0, ok: 0, refused: 0 }; this.kinds = new Map(); this.bad = []; this.ticks = ticks;
    this.plots = world.plots.filter((p) => p.ownerId).map((p) => p.id); const names = Object.fromEntries(this.plots.map((p) => [p, world.plots[p].ownerName])), who = (p) => newcomer(p), owners = world.plots.map((p) => (p.ownerId ? 'land' + p.id : ''));
    const g = this.g = new Lands(texts), r = g.setup(setupOf(world, owners, 1, undefined, { work: true, build: true }), { lands: { ...LAND_NUMBERS, truce, ...claimNumbers({ rename }) }, names, owner: who, ticks }); if (r.ending !== 0) throw new Error(`setup: ${r.text} (line ${r.line})`);
    g.block(); for (const p of this.plots) this.map.set(world.plots[p].ownerId, who(p));
    this.host = new GameHost({ world, limits: { floodPerSecond: 1e9, joinsPerMinutePerKey: 1e9, maxMsgPerSecond: 1e9, toolBurst: 1e9 } }); this.now = 0; this.hashes = 0;
    this.sides = this.plots.map((p) => ({ asked: new Map(), chain: new Mirror(), game: new Mirror(), got: [], p, papers: new Map(), seat: new Seat({ fate: (a, n) => g.fateOf(a, n), get: (k) => g.state.get(k), texts: g, who: who(p) }), who: who(p) }));
  }
  static async of(world, opts = {}) {
    const B = new Beside(world, opts);
    for (const s of B.sides) { const pl = world.players.get(world.plots[s.p].ownerId); s.conn = B.host.open({ close() {}, send: (m) => B.#sent(s, copy(m)) }); await B.host.receive(s.conn, { name: pl.name, pub: pl.pub, t: 'join' }); s.chain.take(copy(s.seat.open({ genesis: 'g', hash: '', height: B.g.height }))); s.game.events = []; }
    return B;
  }
  #sent(s, m) { if (m.t === 'toolResult' || m.t === 'error') s.reply = m; else { s.got.push(m); s.game.take([m]); } }
  side(p) { return this.sides.find((s) => s.p === p); }
  /** What the game says, with the chain's ids. */
  mapped(v) {
    if (typeof v === 'string') return this.map.get(v) ?? v.replace(/\b(?:unit|part|station|node|Node|Unit|Part|Station|Offer|Target \w+) "?([a-z]+\d+)"?|\b[a-z]\d+\b/g, (m, id) => (id ? m.replace(id, this.map.get(id) || id) : this.map.get(m) || m));
    if (Array.isArray(v)) return v.map((x) => this.mapped(x)); return isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.mapped(x)])) : v;
  }
  /** The other way: a call as the game gets it, with its ids. */
  // (blueprints are counted by each player)
  back(v, s = null) { const to = this.to || (this.to = new Map()); if (to.size !== this.map.size) { to.clear(); for (const [a, b] of this.map) to.set(b, a); } if (typeof v === 'string') return /^\d+$/.test(v) ? (s && s.papers.get(v)) ?? v : to.get(v) ?? v; if (Array.isArray(v)) return v.map((x) => this.back(x, s)); return isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.back(x, s)])) : v; }
  /** Which ids of the two answers are the same thing. */
  #pair(here, game) {
    if (Array.isArray(here) && Array.isArray(game)) { here.forEach((x, i) => this.#pair(x, game[i])); return; }
    if (!isObj(here) || !isObj(game)) return;
    if (typeof here.id === 'string' && typeof game.id === 'string' && here.id !== game.id && !this.map.has(game.id)) { this.map.set(game.id, here.id); this.made.add(here.id); }
    if (Array.isArray(here.ids) && Array.isArray(game.ids)) here.ids.forEach((id, i) => { if (typeof game.ids[i] === 'string') { this.map.set(game.ids[i], id); this.made.add(id); } });
  }
  /** What differs, less what game/differences.js says; the lines used are kept. where: 'state', 'answer <tool>', 'event'. */
  left(where, list) { return list.filter((d) => { const line = Object.keys(FIELDS).find((id) => FIELDS[id](d[0], d[1], d[2], where, this)); if (line) this.shownLines.add(line); return !line; }); }
  /** A block: every seat signs and hears; turns: do the lands take theirs, and the game its ticks? (Lands that stand still seem silent, and another's seat would ask for their turn: not here.) */
  block(turns = false, more = () => {}) {
    const g = this.g, orders = [], signed = []; for (const s of this.sides) { const n = s.seat.next(this.now); this.#answers(s, n.answers); for (const o of n.orders) if (o.entry !== 'turn' || (turns && o.program === g.name(s.p))) signed.push([s, o]); else s.seat.dropped(o.key, this.now); }
    g.block(); this.now += 1;
    for (const [s, o] of signed) { const hash = 'o' + ++this.hashes; s.seat.signed(o.key, hash); const r = g.call(o.program, o.entry, o.input, s.who); if (o.entry === 'turn' && r.ending !== 0) throw new Error(`the turn of ${s.p}: ${r.text}`); orders.push({ ending: r.ending, hash, reason: r.reason, result: r.result === null ? '' : J(r.result), signer: s.who, text: r.text || '' }); }
    more(); if (turns) for (let i = 0; i < this.ticks; i++) this.host.advance(1);
    for (const s of this.sides) { const r = s.seat.heard({ hash: 'h' + g.height, height: g.height, kind: 'block', orders }, this.now); for (const m of [...r.states, ...r.messages]) if (m) { this.count.messages++; wellMade(m, s.who); } s.chain.take(copy(r.states)).take(copy(r.messages)); s.told = r; this.#answers(s, r.answers); if (s.seat.lastError) throw s.seat.lastError; }
  }
  #answers(s, list) { for (const a of list) { assert.ok(s.asked.has(a.id), 'answered once'); s.asked.set(a.id, a); } }
  // ---- what a test changes in both at once: the goods of a land, where a unit stands, a blow it had, its player gone
  goods(p, bag) { const pl = this.W.players.get(this.W.plots[p].ownerId); pl.stock = { ...bag }; this.W._landChanged(pl.id); this.g.put(p, 'stock', { ...this.g.own(p, 'stock'), goods: { ...bag } }); this.#seen(); }
  move(p, id, to) { const o = this.W.origins[to], u = this.W.units.get(this.back(id)), f = frameOf(this.g.num, p), x = o.x + 12, z = o.z + 14.5; Object.assign(u, { x, z }); this.g.put(p, 'units', this.g.own(p, 'units').map((v) => (v.id === id ? { ...v, x: Math.round(x * 1e4) - f.x, z: Math.round(z * 1e4) - f.z } : v))); this.#seen(); }
  struck(p) { this.W.players.get(this.W.plots[p].ownerId).attackedAt = this.W.time; this.g.put(p, 'spent', { ...this.g.own(p, 'spent'), hit: this.g.own(p, 'turn').t }); this.#seen(); }
  away(p) { this.W.plots[p].truce = true; this.g.put(p, 'pace', { ...this.g.own(p, 'pace'), awake: this.g.height - 1e7 }); this.#seen(); }
  #seen() { for (const s of this.sides) s.chain.take(copy(s.seat.open({ genesis: 'g', hash: '', height: this.g.height }))); }
  /** One call of plot p's player to both, till the chain has answered: {here, game, words}. */
  ask(p, what, { most = 25 } = {}) {
    const s = this.side(p), id = 'c' + ++this.count.calls; s.reply = null; for (const b of this.W.market.blueprints.values()) if (b.ownerId === this.W.plots[p].ownerId && this.map.has(b.id)) s.papers.set(this.map.get(b.id), b.id); const inGame = this.back(what, s); if (what.t === 'join') { const pl = this.W.players.get(this.W.plots[p].ownerId); this.W.join(what.name, pl.pub); } else this.host.receive(s.conn, 'tool' in inGame ? { args: inGame.args, id, name: inGame.tool, t: 'tool' } : inGame);
    let game = s.reply === null ? { ok: true, result: null } : s.reply.t === 'error' ? { ok: false, error: s.reply.message } : { ok: s.reply.ok, ...(s.reply.ok ? { result: s.reply.result } : { error: s.reply.error }) }; game = copy(game);
    s.asked.set(id, null); this.#answers(s, s.seat.call(id, copy(what), this.now)); for (let i = 0; s.asked.get(id) === null; i++) { if (i > most) throw new Error('no answer: ' + J(what).slice(0, 300)); this.block(false); }
    const here = copy(s.asked.get(id)); if (this.answer && here.ok) here.result = this.answer(here.result); s.asked.delete(id); delete here.id; if (here.ok && game.ok && 'tool' in what && what.tool !== 'place_blueprint') this.#pair(here.result, game.result);
    if (here.ok && game.ok) this.#news(s); if (here.ok && /recruit/.test(what.tool || what.t)) this.recruits = (this.recruits || 0) + 1; this.recruited = new Set([...this.made].filter((x) => x.startsWith('u'))); this.last = here.ok && what.tool === 'equip_unit' ? `#${here.result.id}.` : ''; if (what.t === 'join') this.joined = 1; if (what.tool === 'save_blueprint' && Array.isArray(what.args.part_ids) && new Set(what.args.part_ids).size < what.args.part_ids.length) this.twice = true; this.count[here.ok ? 'ok' : 'refused']++; const kind = 'tool' in what ? what.tool : '/' + what.t; if (!this.kinds.has(kind)) this.kinds.set(kind, [0, 0]); this.kinds.get(kind)[here.ok ? 0 : 1]++;
    return { game: this.mapped(game), here, what };
  }
  /** What a command made has an id too: found in the state of both. */
  #news(s) {
    const pair = (here, game) => { const known = new Set(this.map.values()), a = here.filter((x) => !known.has(x.id) && !game.some((y) => y.id === x.id)), b = game.filter((y) => !this.map.has(y.id) && !here.some((x) => x.id === y.id)); if (a.length !== b.length) return; const far = (x, y) => ['x', 'y', 'z', 'sx', 'sy', 'sz'].reduce((n, k) => n + Math.abs((x[k] || 0) - (y[k] || 0)), x.material === y.material && x.color === y.color ? 0 : 9); for (const x of a) { const i = x.shape ? b.reduce((m, y, j) => (far(x, y) < far(x, b[m]) ? j : m), 0) : 0; const [y] = b.splice(i, 1); this.map.set(y.id, x.id); this.made.add(x.id); } };
    const c = s.chain, g = new Mirror().take([{ t: 'welcome', land: this.W.landState(this.W.plots[s.p].ownerId), offers: this.W.market.listOffers(), rules: null, world: this.W.staticState(), you: null }, { full: true, t: 'state', ...this.W.dynamicState() }]), mine = (l) => [...l.values()].filter((x) => x.plotId === s.p);
    pair(c.plots[s.p].stations, g.plots[s.p].stations); pair(c.plots[s.p].parts, g.plots[s.p].parts); pair(mine(c.units), mine(g.units)); pair(mine(c.nodes), mine(g.nodes)); pair(c.offers, g.offers); pair(c.loot, g.loot); if (c.land && g.land) pair(c.land.blueprints, g.land.blueprints);
  }
  /** Compares the two answers of ask(); [] or what is wrong. */
  judged({ here, game, what }) {
    const name = 'tool' in what ? what.tool : '/' + what.t;
    if (here.ok !== game.ok) { const line = Object.keys(TAKEN).find((id) => TAKEN[id](name, here, game, what, this)); if (line) { this.shownLines.add(line); return []; } return [[`${name} taken`, here.ok || here.error, game.ok || game.error, what]]; }
    if (!here.ok) { const parts = [here, game].map((x) => /^parts\[(\d+)\]/.exec(x.error)); if (parts.every(Boolean) && (what.args.parts?.length ?? 2) > 1 && parts[0][1] !== parts[1][1]) { this.shownLines.add('several'); return []; } const plain = (t) => t.replace(/parts\[\d+\]/g, 'parts[]'); if (name === 'place_blueprint' && here.error !== game.error && plain(here.error) === plain(game.error)) { this.shownLines.add('several'); return []; } const same = (t) => t.replace(/(?:\d+ [a-z_]+)(?:, \d+ [a-z_]+)+/g, (l) => l.split(', ').sort().join(', ')); if (same(here.error) === same(game.error)) return []; const line = SAID.find((x) => pattern(x.game).test(game.error) && pattern(x.chain).test(here.error)); if (line) { this.shownLines.add('said ' + line.id); return []; } return [[`${name} says`, here.error, game.error, what]]; }
    // (a command answers nothing in the game, and the chain more than that)
    if (!('tool' in what)) return [];
    return this.left('answer ' + name, apart(here.result, game.result)).map((d) => [name + d[0], ...d.slice(1), what]);
  }
  /** What the two pages show of plot p's player that is not the same. fresh: the game's state as who comes now is shown it, for a game that has not ticked sends no `state`. */
  differs(p, { fresh = true } = {}) {
    const s = this.side(p), who = this.W.plots[p].ownerId, now = () => new Mirror().take(copy([{ land: this.W.landState(who), offers: this.W.market.listOffers(), rules: null, t: 'welcome', world: this.W.staticState(), you: s.game.you }, { full: true, t: 'state', ...this.W.dynamicState() }]));
    return this.left(fresh ? 'state' : 'messages', apart(copy(shown(s.chain)), this.mapped(copy(shown(fresh ? now() : s.game)))));
  }
  /** A unit that walks to the same goal by another of two ways as long, as rounding will have it, or that is at its goal a tick sooner (README.md, "Beside the game"): from there on the two Worlds part. */
  parted() {
    return this.plots.some((p) => { const f = frameOf(this.g.num, p); return this.g.own(p, 'units').some((e) => { const u = this.W.units.get(this.back(e.id)); if (u && u._goal && e.goal.length === 0 && Math.abs(u.x - u._goal.x) + Math.abs(u.z - u._goal.z) <= 0.01) return true; if (!u || !u._goal || !u._path) return false; const at = (q) => [Math.round(q.x * 1e4) - f.x, Math.round(q.z * 1e4) - f.z], near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 100); return near(at(u._goal), e.goal) && !near(u._path.slice(u._pathIdx).flatMap(at), e.path.slice(2 * e.leg)); }); });
  }
  /** The events both sent since the last look, matched by kind and what they say. */
  events(p) { const s = this.side(p), a = s.chain.events, b = this.mapped(copy(s.game.events)); s.chain.events = []; s.game.events = []; return { game: b, here: a }; }
}
/** Faults put in on purpose, which the comparison must find: a field that is missing, a wrong unit, a mark of other players' text forgotten, an event twice. */
export const FAULTS = {
  event: (B) => { for (const s of B.sides) { const P = s.seat.page, block = P.block.bind(P); P.block = (x) => { const r = block(x); return { ...r, messages: [...r.messages, ...r.messages.filter((m) => m.t === 'event')] }; }; } },
  field: (B) => { for (const s of B.sides) { const V = s.seat.page.world, plot = V.plot.bind(V); V.plot = (p) => { const { truce, ...rest } = plot(p); return rest; }; } },
  mark: (B) => { const bare = (v) => (Array.isArray(v) ? v.map(bare) : isObj(v) ? ('untrusted_text' in v ? v.untrusted_text : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, bare(x)]))) : v); B.answer = (a) => bare(a); },
  measure: (B) => { for (const s of B.sides) { const V = s.seat.page.world, stations = V.stations.bind(V); V.stations = (p) => stations(p).map((x) => ({ ...x, hp: x.hp * 1000 })); } },
};
const GOODS = { bow: 2, brick: 20, clay: 9, coin: 5, crossbow: 1, crystal: 9, fiber: 30, food: 20, glass: 10, gold: 9, iron: 10, iron_tools: 1, plank: 30, rope: 10, stone: 20, wood: 30 };
/** One World in which the players of three lands ask what comes to them, drawn from a seed: -> {bad: [...], calls, turns, kinds: {name: [taken, refused]}, lines: of game/differences.js that were needed, told: events both sent}. */
export async function compared(seed, { calls = 100, fault = null } = {}) {
  const B = await Beside.of(atHand(seed, 3, seed % 3 ? GOODS : null)), rnd = dice(seed * 77), bad = [], out = (what, list) => { for (const d of list) bad.push([what, ...d]); }; let turns = 0, told = 0, n = 0, parted = false; if (fault) FAULTS[fault](B);
  const V = (p) => B.side(p).seat.page.world, last = (l) => JSON.stringify(l.map((e) => [e.kind, e.text || e.name || e.plotId || '', e.items || 0]).sort());
  // units are sent about on their own land, where both walk the same way; one that leaves it ends the comparison tick by tick, and the calls go on in a World that stands still
  const call = (p) => { const w = drawnCall(rnd, B.side(p).seat, ['Land 0', 'Land 1', 'land 2']), o = w.tool === 'order_units' ? w.args.order : w.t === 'order' ? w.order : null; if (!isObj(o)) return w; const at = V(p).origin(p), out = ['raid', 'attack'].includes(o.type); if (out && rnd(3)) return call(p); if (o.type === 'move' || o.type === 'guard') { o.x = at.x + 0.5 + rnd(230) / 10; o.z = at.z + 0.5 + rnd(230) / 10; } if (out || (o.type === 'gather' && !V(p).nodes(p).has(o.node_id))) B.abroad = true; return w; };
  try {
    for (const p of B.plots) out('at first', B.differs(p));
    for (; n < calls && !bad.length && !parted; n++) {
      const p = B.plots[rnd(3)], what = call(p), r = B.ask(p, what), trade = /market/.test(what.tool || what.t) && r.here.ok && /accept|cancel|offer/.test(JSON.stringify(what)); out('answer', B.judged(r)); if (bad.length) break;
      // (goods of a trade come with the turns of the lands)
      if (trade) { if (B.abroad) break; } else if (r.here.ok) out(JSON.stringify(what).slice(0, 300), B.differs(p)); if (r.here.ok !== r.game.ok || B.twice) break;
      if (!B.abroad && (trade || rnd(12) === 0)) for (let i = trade ? 2 : 1; i > 0; i--) { B.block(true); turns++; for (const q of B.plots) { const e = B.events(q); told += e.here.length; if (last(e.here) !== last(e.game)) bad.push(['events', e.here, e.game]); if (B.parted()) { parted = true; break; } if (i === 1) { out('after a turn', B.differs(q)); out('from the messages', B.differs(q, { fresh: false })); } } }
    }
  } catch (e) { if (!fault) throw e; bad.push([e.message]); }
  return { bad, calls: n, kinds: Object.fromEntries(B.kinds), lines: [...B.shownLines], parted, seed, told, turns };
}
/** A World of the game with lands that hold these goods, all their players at hand. */
export function atHand(seed, n, stock) { const W = new World({ seed }); for (let i = 0; i < n; i++) { const p = W.join('Land ' + i, PUBS(i)); W.setOnline(p.id, true); if (stock) { p.stock = { ...stock }; W._landChanged(p.id); } } return W; }
