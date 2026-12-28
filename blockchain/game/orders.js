// COMMANDS AND TOOLS AS ORDERS (README.md, "The page and the player's AI"): what a player or his AI asks of his land, checked as the game checks it (sim/world.js, units.js, market.js, commands.js) and in its words,
// and made into the orders of the land's key that do it: program, entry and input in the chain's units. A pure module: no DOM, no clock, nothing of sim/.
//
//   act(c, what, args) -> {answer} | {job}      what: a name of ACTIONS; throws a Refused, whose message is for the player
//   command(c, message) -> the same             a WebSocket command of SPEC.md, {t, ...}
//   c: {V: page.js WorldView, A: lands.js Asking at the next block, p: the plot or null, who: the participant, height: of the head, stats: the reader's counts}
//
// A JOB does one call in as many orders as it takes, one a block. seat.js drives it:
//   job.step(c)        {order: {program, entry, input}, fuel} to sign now, asked first and its effects left in c.A | {wait: why, in words} | {answer}; throws a Refused
//   job.took(r, c)     its order stood in a block with the answer r (an entry's result): null when it goes on | {answer}
//   job.failed(r, c)   its order was refused in a block, r {ending, reason, text}: null when it is tried again; throws a Refused
//   job.look(c)        only of a job that waits for something the block after decides: null | {answer}; throws a Refused
//   job.partly()       what stands of it already, in words, '' when nothing
//   job.stands(c)      the same after a branch or a copy, from the state and not from what was counted: {text, same: is all that was done still so?}
//   (c in took: before, the orders of this seat that the same block took before it)
//   job.keep()         of a job of several orders alone: what of it must outlive the page, as data, once the order that step gave is about to be signed; null when that order is all there is
//   again(c, kept, taken) -> {job, answer?}    the same job from that data, on a state in which no order of the time before waits any more: whether the last order stood is read from the state. taken: a Set for all the jobs
//                      of one time, of the parts that were found to be one's; throws a Refused. kept.sent (seat.js): had it an order signed? Without one nothing is in doubt
import { CLAIMS, PLANS, heldFirst, landOrder, turnedParts } from './lands.js';
import { GAME, MARKET, RULES } from './game-rules.js';
import { bagOf, toolTier } from './page.js';
import { bagText, passing, said, tooLarge, wordsOf } from './words.js';

/** A refusal: its message is what the player reads. */
export class Refused extends Error {}
const no = (text) => { throw new Refused(text); };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), given = (v) => v !== undefined && v !== null, list = (o) => Object.keys(o).join(', '), own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const r3 = (v) => Math.round(v * 1000) / 1000 + 0, J = JSON.stringify, L = GAME.land;
const { PART, SHAPES, STATIONS, NODES, RECIPES, UNITS, START } = RULES, PAINT = /^#[0-9a-fA-F]{6}$/, FIELDS = ['shape', 'material', 'x', 'y', 'z', 'sx', 'sy', 'sz', 'rot', 'gate', 'color'];
/** Parts an order places and takes down at most (chain.build). */
const PLACES = 40, TAKES = 60;
const num = (v, min, max, label) => (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max ? no(`${label} must be a number from ${min} to ${max} (got ${J(v)})`) : v + 0);
/** A text as the game keeps one: control characters are blanks, none at an end. */
function str(v, most, label) { if (typeof v !== 'string') no(`${label} must be a string`); const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim(); return s.length > most ? no(`${label} is too long (${s.length} chars, max ${most})`) : s; }
const hex = (v, label) => (typeof v !== 'string' || !PAINT.test(v) ? no(`${label} must be a colour like "#ff8800" (got ${J(v)})`) : v.toLowerCase());
const lacks = (goods, cost) => Object.fromEntries(Object.entries(cost).map(([k, n]) => [k, n - (goods[k] || 0)]).filter(([, n]) => n > 0)), some = (bag) => Object.keys(bag).length > 0, plus = (to, bag) => { for (const [k, n] of Object.entries(bag || {})) to[k] = (to[k] || 0) + n; return to; };
/** The land as the orders before this one in the block leave it: its goods. */
const goodsOf = (c) => bagOf(c.A.own(c.p, 'stock').goods);
/** What the storage holds with the goods in open offers. */
const total = (goods) => Object.values(goods).reduce((n, v) => n + v, 0), roomOf = (c) => { const { cap, escrow } = c.V.land(c.p, {}), held = total(escrow); return { cap, escrow: held, used: total(goodsOf(c)) + held }; };
const land = (c) => c.A.name(c.p);
/** The number of the last thing the land made: a part placed from now on has a higher one in its id. */
const madeOf = (c) => (c.V.reader.own(c.p, 'made') || { i: 0 }).i, numberOf = (id) => Number(id.split('.')[1]);

/** An order asked first, on the state of the head with the orders before it in this block. */
function asked(c, order, more = {}) {
  const r = c.A.call(order.program, order.entry, order.input, c.who);
  if (r.ending === 0) return { order, fuel: r.fuel, said: r.result };
  if (passing(r)) return { wait: wordsOf(r, { height: c.height + 1, ...more }), large: tooLarge(r) };
  return { refused: wordsOf(r, { height: c.height + 1, ...more }), large: tooLarge(r) };
}
/** A call that is one order: {program, entry, input}; done(result, c): the answer. */
class One {
  constructor(order, done) { this.order = order; this.done = done; }
  step(c) { const r = asked(c, this.order); return r.refused ? no(r.refused) : r; }
  took(r, c) { return { answer: this.done(r, c) }; }
  failed(r, c) { return passing(r) ? null : no(wordsOf(r, { height: c.height })); }
  look() { return null; }
  partly() { return ''; }
  stands() { return { same: true, text: '' }; }
}
const build = (c, input, done) => ({ job: new One({ program: land(c), entry: 'build', input: landOrder(c.V.reader.num, input) }, done) });

// ---- parts

/** One part, checked and rounded as the game does (sim/world.js _validPart). */
function part(raw, i) {
  const at = `parts[${i}]`; if (!isObj(raw)) no(`${at} must be an object`);
  for (const k of Object.keys(raw)) if (!FIELDS.includes(k) && given(raw[k])) no(`${at}: unknown field "${k}". Allowed: ${FIELDS.join(', ')}`);
  if (!own(SHAPES, raw.shape)) no(`${at}.shape must be one of: ${list(SHAPES)} (got ${J(raw.shape)})`);
  if (!RULES.PART_MATERIALS.includes(raw.material)) no(`${at}.material must be one of: ${RULES.PART_MATERIALS.join(', ')} (got ${J(raw.material)})`);
  const p = { shape: raw.shape, material: raw.material, x: r3(num(raw.x, 0, L, `${at}.x`)), y: r3(num(raw.y, 0, GAME.tall, `${at}.y`)), z: r3(num(raw.z, 0, L, `${at}.z`)) };
  for (const k of ['sx', 'sy', 'sz']) p[k] = r3(num(raw[k], PART.MIN_SIZE, PART.MAX_SIZE, `${at}.${k}`));
  p.rot = r3((((given(raw.rot) ? num(raw.rot, -3600, 3600, `${at}.rot`) : 0) % 360) + 360) % 360) % 360;
  if (given(raw.gate) && typeof raw.gate !== 'boolean') no(`${at}.gate must be true or false`);
  return { ...p, gate: !!raw.gate, color: given(raw.color) ? hex(raw.color, `${at}.color`) : null };
}
/**
 * All the parts of a call tried whole, block after block, with goods enough: {pieces: [{parts, index}], cost} | {wait} ; throws a Refused with the first refusal. index: the place of each part in the call.
 * Between two pieces the land's turn is not played, only its time (Asking.next): what others do meanwhile no trial can tell.
 */
function tried(c, parts, index) {
  const B = c.A.over(), pieces = [], cost = {}; let n = PLACES;
  B.goods(c.p, { ...Object.fromEntries(RULES.PART_MATERIALS.map((k) => [k, 1e9])) }, 1e12); B.state.settle();
  for (let i = 0; i < parts.length;) {
    const at = index.slice(i, i + n), piece = parts.slice(i, i + n), from = at;
    let r = B.plan(c.p, { type: 'place', parts: piece });
    if (r.ending === 0) { piece.forEach((p, j) => { if (r.result.said.on[j] >= 0) piece[j] = { ...p, on: r.result.said.on[j] }; }); r = B.build(c.p, { type: 'place', parts: piece }); }
    if (r.ending !== 0) {
      if (tooLarge(r) && piece.length > 1) { n = Math.max(1, Math.floor(piece.length * 0.75)); continue; }
      const text = wordsOf(r, { from, height: B.height }); if (passing(r)) return { wait: text }; no(text);
    }
    pieces.push({ parts: piece, index: at }); plus(cost, r.result.cost); i += piece.length; n = Math.min(PLACES, n + 3); B.next(c.p);
  }
  return { cost, pieces };
}
/** What tells one part from another, but for its id; what it costs (sim/rules.js partCost). */
const lookOf = (p) => J([p.shape, p.material, ...[p.x, p.y, p.z, p.sx, p.sy, p.sz, p.rot].map((v) => Math.round(v * 1e3)), p.gate, p.color]);
const priceOf = (p) => ({ [p.material]: Math.max(1, Math.ceil(p.sx * p.sy * p.sz * SHAPES[p.shape].fill * PART.UNITS_PER_M3)) * (p.gate ? PART.GATE_HP_MULT : 1) });
const tooDear = (missing, cost) => no(`Not enough materials: missing ${bagText(missing)} (total cost ${bagText(cost)}). Gather or craft the missing materials, or make the design thinner`);
class Place {
  constructor(parts, index) { this.parts = parts; this.index = index; this.pieces = null; this.ids = []; this.cost = {}; this.placed = 0; this.held = 0; this.had = new Set(); this.mark = 0; }
  step(c) {
    if (this.pieces === null) { const t = tried(c, this.parts, this.index); if (t.wait) return t; const missing = lacks(goodsOf(c), t.cost); if (some(missing)) tooDear(missing, t.cost); this.pieces = t.pieces; this.had = new Set(c.V.parts(c.p).map((q) => q.id + lookOf(q))); }
    this.mark = madeOf(c); const [first] = this.pieces, input = landOrder(c.V.reader.num, { type: 'place', parts: first.parts }), r = asked(c, { program: land(c), entry: 'build', input }, { from: first.index });
    if (r.refused && !(r.large && first.parts.length > 1)) return this.#stop(r.refused);
    if (r.large && ++this.held > 2) this.#halve(); return r.refused ? { wait: r.refused } : r;
  }
  took(r) {
    const { index } = this.pieces.shift(); this.held = 0; r.ids.forEach((id, j) => { this.ids[index[j]] = id; }); plus(this.cost, r.cost); this.placed += r.placed;
    return this.pieces.length ? null : { answer: { placed: this.placed, cost: this.cost, missing: {}, ids: this.ids } };
  }
  keep() {
    if (this.pieces === null || (this.placed === 0 && this.pieces.length < 2)) return null; const { cost, ids, index, mark, parts, placed } = this;
    return { cost, cuts: this.pieces.map((x) => x.parts.length), do: 'place', ids, index, mark, on: this.pieces.flatMap((x) => x.parts.map((p) => p.on ?? null)), parts, placed };
  }
  /** (pieces are cut from the parts in their order, so those left are the last ones) */
  static again(c, k, taken) {
    const job = new Place(k.parts, k.index); let i = k.parts.length - k.on.length, n = 0; job.ids = k.ids.map((id) => id ?? undefined); job.cost = k.cost; job.placed = k.placed;
    job.pieces = k.cuts.map((cut) => { const from = i; i += cut; return { index: k.index.slice(from, i), parts: k.parts.slice(from, i).map((p) => { const on = k.on[n++]; return on === null ? p : { ...p, on }; }) }; });
    // an order places all its parts or none: one of them there, made since, says that it stood (if one was signed: else they are of another call, or of the piece before)
    const all = c.V.parts(c.p), there = new Map(); for (const q of all) if (numberOf(q.id) > k.mark && !taken.has(q.id)) { const look = lookOf(q); there.set(look, [...(there.get(look) || []), q.id]); }
    const { parts } = job.pieces[0], ids = parts.map((p) => (there.get(lookOf(p)) || []).shift()), stood = k.sent && ids.some(Boolean); let r = null;
    if (stood) { const cost = {}; for (const p of parts) plus(cost, priceOf(p)); for (const id of ids) taken.add(id); r = job.took({ cost, ids, placed: parts.length }); }
    const mine = new Set(job.ids); job.had = new Set(all.filter((q) => !mine.has(q.id)).map((q) => q.id + lookOf(q))); return { job, ...r };
  }
  /** The parts of the call that are on the land, by their looks: on another branch the same part may have another id, and its id be another part's. */
  stands(c) {
    const was = this.placed, there = new Map(); for (const q of c.V.parts(c.p)) { const k = lookOf(q); if (!this.had.has(q.id + k)) there.set(k, [...(there.get(k) || []), q.id]); }
    this.ids = []; this.cost = {}; this.placed = 0;
    this.parts.forEach((p, i) => { const id = (there.get(lookOf(p)) || []).shift(); if (id) { this.ids[this.index[i]] = id; plus(this.cost, priceOf(p)); this.placed++; } });
    return { same: this.placed >= was, text: this.partly() };
  }
  /** There was less fuel for it than when it was tried: the piece in two. */
  #halve() { const [{ parts, index }] = this.pieces, n = Math.ceil(parts.length / 2); if (parts.length > 1) this.pieces.splice(0, 1, { parts: parts.slice(0, n), index: index.slice(0, n) }, { parts: parts.slice(n), index: index.slice(n) }); this.held = 0; }
  failed(r, c) { if (tooLarge(r) && this.pieces[0].parts.length > 1) { this.#halve(); return null; } return passing(r) ? null : this.#stop(wordsOf(r, { from: this.pieces[0].index, height: c.height })); }
  #stop(text) { const done = this.partly(); return no(done ? `${done} The rest was refused: ${text}` : text); }
  look() { return null; }
  partly() { return this.placed ? `${this.placed < this.parts.length ? `Only ${this.placed} of` : 'All'} ${this.parts.length} parts were placed and stand, at a cost of ${bagText(this.cost)} (ids: ${this.ids.filter(Boolean).join(', ')}). Nothing was taken back; removing them gives half of it back.` : ''; }
}
function placeParts(c, { parts, dryRun = false, index = null }) {
  if (!Array.isArray(parts) || parts.length === 0) no('parts must be a non-empty array');
  if (index === null && parts.length > PART.MAX_PER_CALL) no(`At most ${PART.MAX_PER_CALL} parts per call (got ${parts.length})`);
  const have = c.V.parts(c.p).length; if (have + parts.length > PART.MAX_PER_PLOT) no(`Too many parts: the land has ${have} and the limit is ${PART.MAX_PER_PLOT} (${PART.MAX_PER_PLOT - have} left)`);
  const clean = parts.map((p, i) => part(p, i)), at = index || clean.map((_, i) => i);
  if (!dryRun) return { job: new Place(clean, at) };
  const t = tried(c, clean, at); if (t.wait) no(t.wait);
  return { answer: { placed: 0, cost: t.cost, missing: lacks(goodsOf(c), t.cost), ids: [], dryRun: true, count: clean.length } };
}

/** Parts taken down, as many an order as the land can look through; what fell with them is what the land's own plan says (chain.build plan). */
class Remove {
  constructor(ids) { this.all = ids; this.left = [...ids]; this.n = TAKES; this.down = 0; this.fell = []; this.refund = {}; this.lost = {}; }
  step(c) {
    // (what an earlier piece brought down is gone already)
    this.left = this.left.filter((id) => c.V.placeOf(c.p, id) >= 0); if (!this.left.length) return this.#done();
    for (;;) {
      const now = this.left.slice(0, this.n), order = { type: 'remove', parts: now.map((id) => [c.V.placeOf(c.p, id), id]) }, plan = c.A.plan(c.p, order), lost = plan.ending === 0 ? c.A.lost(c.p, order) : null, r = asked(c, { program: land(c), entry: 'build', input: order });
      if (r.large && now.length > 1) { this.n = Math.ceil(now.length / 2); continue; }
      if (r.refused) return this.#stop(r.refused);
      if (r.wait) return r;
      this.piece = { now, falls: plan.ending === 0 ? plan.result.falls.map((f) => f[1]) : [], goods: plan.ending === 0 ? plan.result.goods : {}, lost: lost && lost.ending === 0 ? lost.result : {} }; return { ...r, lost: this.piece.lost };
    }
  }
  took() {
    const { now, falls, goods, lost } = this.piece, down = new Set(now); this.down += now.length; plus(this.refund, goods); plus(this.lost, lost); this.left = this.left.filter((id) => !down.has(id)); this.n = Math.min(TAKES, this.n * 2);
    for (const id of falls) if (!this.fell.includes(id)) this.fell.push(id);
    return this.left.length ? null : this.#done();
  }
  keep() { const { all, down, fell, left, lost, n, piece, refund } = this; return down > 0 || left.length > piece.now.length ? { all, do: 'remove', down, fell, left, lost, n, piece, refund } : null; }
  static again(c, { do: _, ...k }) { const job = Object.assign(new Remove(k.all), k), { now } = k.piece; return { job, ...(k.left.includes(now[0]) && now.every((id) => c.V.placeOf(c.p, id) < 0) ? job.took() : null) }; }
  #done() { const sel = new Set(this.all), fell = this.fell.filter((id) => !sel.has(id)); return { answer: { removed: this.all.length, collapsed: fell.length, refund: bagOf(this.refund), collapsedIds: fell, ...(some(bagOf(this.lost)) ? { lostNoStorage: bagOf(this.lost) } : {}) } }; }
  failed(r, c) { if (tooLarge(r)) { this.n = Math.ceil(this.piece.now.length / 2); if (this.piece.now.length > 1) return null; } return passing(r) ? null : this.#stop(wordsOf(r, { height: c.height })); }
  #stop(text) { const done = this.partly(); return no(done ? `${done} The rest was refused: ${text}` : text); }
  look() { return null; }
  partly() { return this.down ? `Only ${this.down} of ${this.all.length} parts were removed, with a refund of ${bagText(bagOf(this.refund))}.` : ''; }
  stands(c) { const there = new Set(c.V.parts(c.p).map((q) => q.id)), left = new Set(this.left), n = this.all.filter((id) => !there.has(id)).length; return { same: this.all.every((id) => left.has(id) || !there.has(id)), text: n ? `${n} of the ${this.all.length} parts are not on your land now.` : '' }; }
}
function removeParts(c, { ids, box } = {}) {
  if (!given(ids) && !given(box)) no('Give ids (array of part ids) and/or box {x1, z1, x2, z2, y1?, y2?}');
  const all = c.V.parts(c.p), sel = new Set();
  if (given(ids)) { if (!Array.isArray(ids) || ids.length > PART.MAX_PER_PLOT) no('ids must be an array of part ids'); const mine = new Set(all.map((p) => p.id)); for (const id of ids) { if (!mine.has(id)) no(`Part "${id}" is not on your land`); sel.add(id); } }
  if (given(box)) {
    if (!isObj(box)) no('box must be an object {x1, z1, x2, z2, y1?, y2?}');
    const [x1, x2, z1, z2] = ['x1', 'x2', 'z1', 'z2'].map((k) => num(box[k], -1, L + 1, 'box.' + k)), y1 = given(box.y1) ? num(box.y1, -1, 100, 'box.y1') : -Infinity, y2 = given(box.y2) ? num(box.y2, -1, 100, 'box.y2') : Infinity, within = (v, a, b) => v >= Math.min(a, b) && v <= Math.max(a, b);
    for (const p of all) if (within(p.x, x1, x2) && within(p.z, z1, z2) && within(p.y + p.sy / 2, y1, y2)) sel.add(p.id);
  }
  return sel.size ? { job: new Remove(all.filter((p) => sel.has(p.id)).map((p) => p.id)) } : no('No parts matched');
}

// ---- stations, nodes, work, units

const quarter = (rot) => (!given(rot) ? 0 : [0, 90, 180, 270].includes(rot) ? rot + 0 : no('rot must be 0, 90, 180 or 270'));
function buildStation(c, { type, x, z, rot, text } = {}) {
  if (!own(STATIONS, type)) no(`type must be one of: ${list(STATIONS)} (got ${J(type)})`);
  const def = STATIONS[type], s = { type, x: r3(num(x, 0, L, 'x')), z: r3(num(z, 0, L, 'z')), rot: quarter(rot) }; if (given(text) && type !== 'sign') no('Only a sign takes text');
  const have = c.V.stations(c.p).filter((o) => o.type === type).length; if (have >= def.max) no(`Your land already has ${have} ${type} (max ${def.max})`);
  const words = type === 'sign' ? { text: given(text) ? str(text, 80, 'text') : '' } : {};
  return build(c, { type: 'station', kind: type, x: s.x, z: s.z, rot: s.rot, ...words }, (r) => ({ id: r.id, ...s, hp: def.hp, ...words }));
}
/** What an order that takes something down gives back, asked of the land's own plan before it is signed. */
class Down extends One {
  step(c) { const { input } = this.order, plan = c.A.plan(c.p, input), lost = c.A.lost(c.p, input), r = super.step(c); this.back = { refund: plan.ending === 0 ? bagOf(plan.result.goods) : {}, lost: lost.ending === 0 ? bagOf(lost.result) : {} }; return { ...r, lost: this.back.lost }; }
  took(r) { return { answer: { removed: r.removed, refund: this.back.refund, ...(some(this.back.lost) ? { lostNoStorage: this.back.lost } : {}) } }; }
}
function removeStation(c, id) {
  if (!c.V.stations(c.p).some((s) => s.id === id)) no(`Station "${id}" is not on your land`);
  return { job: new Down({ program: land(c), entry: 'build', input: { type: 'unstation', id } }) };
}
function plant(c, type, { x, z } = {}) {
  num(x, 0.5, L - 0.5, 'x'); num(z, 0.5, L - 0.5, 'z'); const count = [...c.V.nodes(c.p).values()].filter((n) => n.plotId === c.p).length; if (count >= START.MAX_NODES_PER_PLOT) no(`Your land already has ${count} nodes (max ${START.MAX_NODES_PER_PLOT}); remove one first`);
  const o = c.V.origin(c.p), most = NODES[type].amount; return build(c, { type: 'plant', kind: type, x, z }, (r, d) => d.V.nodes(c.p).get(r.id) || { id: r.id, type, x: o.x + x, z: o.z + z, amount: 0, max: most, plotId: c.p, planted: true });
}
function removeNode(c, id) {
  const n = c.V.nodes(c.p).get(id); if (!n || n.plotId !== c.p) no(`Node "${id}" is not on your land`);
  return build(c, { type: 'unplant', id }, () => ({ removed: id }));
}
function craft(c, recipe, times = 1) {
  if (!own(RECIPES, recipe)) no(`Unknown recipe ${J(recipe)}. Valid: ${list(RECIPES)}`); if (!given(times)) times = 1; if (!Number.isInteger(times) || times < 1 || times > 1000) no('times must be an integer from 1 to 1000');
  const r = RECIPES[recipe], cost = Object.fromEntries(Object.entries(r.in).map(([k, n]) => [k, n * times])); if (r.station && !c.V.stations(c.p).some((s) => s.type === r.station)) no(`${recipe} needs a ${r.station} on your land (build_station type "${r.station}")`);
  const missing = lacks(goodsOf(c), cost); if (some(missing)) no(`Not enough materials to craft ${recipe} x${times}: missing ${bagText(missing)} (needs ${bagText(cost)})`);
  const room = roomOf(c), made = Object.fromEntries(Object.entries(r.out).map(([k, n]) => [k, n * times])), more = total(made) - total(cost); if (more > 0 && room.used + more > room.cap) no(`Not enough storage: the stockpile would hold ${room.used + more} of ${room.cap}${room.escrow ? ` (${room.escrow} of it in escrow in your market offers)` : ''}. Build crates or use materials first`);
  return { job: new One({ program: land(c), entry: 'craft', input: { recipe, times } }, (a) => ({ made: a.made })) };
}
const mine = (c, id) => c.V.units(c.p).find((u) => u.id === String(id)) || no(`Unit "${id}" is not one of your units`);
function recruit(c, kind, { x, z } = {}) {
  if (!['settler', 'animal', 'ballista'].includes(kind)) no('kind must be settler, animal or ballista');
  const n = c.V.units(c.p).length, cost = UNITS[kind].cost; if (n >= UNITS.MAX_PER_LAND) no(`Your land already has ${n} units (max ${UNITS.MAX_PER_LAND})`);
  const missing = lacks(goodsOf(c), cost), beds = UNITS.BASE_HOUSING + c.V.stations(c.p).filter((s) => s.type === 'bed').length, settlers = c.V.units(c.p).filter((u) => u.kind === 'settler').length;
  if (kind === 'settler' && settlers >= beds) no(`No free housing: ${settlers} settlers for ${beds} places. Build a bed (cost ${bagText(STATIONS.bed.cost)}) to house one more`);
  if (some(missing)) no(`Not enough materials to recruit a ${kind}: missing ${bagText(missing)} (cost ${bagText(cost)})`);
  const at = given(x) || given(z); if (at) for (const [v, k] of [[x, 'x'], [z, 'z']]) if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > L) no(`${k} must be a number from 0 to ${L}`);
  // (the far edge itself is ground of the wild to a land's grid)
  const inside = (v) => Math.min(v, L - 1e-4); return build(c, { type: 'recruit', kind, ...(at ? { x: inside(x), z: inside(z) } : {}) }, (r, d) => d.V.units(c.p).find((u) => u.id === r.id) || { id: r.id, kind });
}
const dismiss = (c, id) => { mine(c, id); return build(c, { type: 'dismiss', id: String(id) }, (r) => ({ dismissed: r.dismissed })); };
function equip(c, id, weapon) {
  const u = mine(c, id); if (u.kind !== 'settler') no('Only settlers can use weapons'); if (weapon === undefined) weapon = null; if (weapon !== null && weapon !== 'bow' && weapon !== 'crossbow') no('weapon must be "bow", "crossbow" or null');
  if (u.weapon === weapon) return { answer: u };
  const o = c.V.origin(c.p); if (u.x < o.x || u.z < o.z || u.x > o.x + L || u.z > o.z + L) no(`${u.name} must be on your land to change weapons (order it home first)`);
  const room = roomOf(c); if (!weapon && room.cap - room.used < 1) no(`Not enough storage to put the ${u.weapon} back in the stockpile; build crates or use materials first`);
  if (weapon && !(goodsOf(c)[weapon] > 0)) no(`No ${weapon} in stock (craft one: recipe "${weapon}")`);
  return { job: new One({ program: land(c), entry: 'equip', input: { unit: u.id, weapon } }, (r, d) => d.V.units(c.p).find((v) => v.id === u.id) || { ...u, weapon }) };
}

const ORDERS = ['idle', 'move', 'gather', 'guard', 'attack', 'raid', 'home'];
/** An order as the page and the tools give it, checked: with places as the land counts them. */
function unitOrder(c, order) {
  if (!isObj(order)) no('order must be an object like {"type": "idle"}');
  const t = order.type, R = c.V.reader, coord = (k) => { const v = order[k]; if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > GAME.world) no(`order.${k} must be a world coordinate from 0 to ${GAME.world}`); return Math.min(Math.round(v * 1e4), GAME.world * 1e4 - 1); };
  if (!ORDERS.includes(t)) no(`order.type must be one of: ${ORDERS.join(', ')}`);
  if (t === 'move' || t === 'guard') { const o = c.V.origin(c.p), w = GAME.wild; return { type: t, x: coord('x') - (o.x - w) * 1e4, z: coord('z') - (o.z - w) * 1e4 }; }
  const away = (p, text) => { if (R.truce(p, c.height)) no(text); };
  if (t === 'gather') {
    if (typeof order.nodeId !== 'string') no('order.nodeId must be a node id');
    const p = c.V.plotOfNode(order.nodeId); if (p < 0) no(`Node "${order.nodeId}" not found`); const n = c.V.nodes(p).get(order.nodeId), def = NODES[n.type]; if (!def.gives) no(`Node "${n.id}" is a ${n.type} (water): it cannot be gathered. Units drink from ponds and wells by themselves when thirsty`);
    const tier = toolTier(goodsOf(c)); if (tier < def.tool) no(`Harvesting ${def.name.toLowerCase()} (${n.type}) needs tool tier ${def.tool}; your land has ${tier}. Craft ${def.tool >= 2 ? 'iron tools (iron_tools)' : 'stone tools (stone_tools)'} first`);
    if (n.plotId !== null && n.plotId !== c.p && R.owners.has(n.plotId)) away(n.plotId, 'That land is in truce: its nodes cannot be harvested now');
    return { type: t, nodeId: n.id, ...(p === c.p ? {} : { plotId: p }) };
  }
  if (t === 'raid') {
    const p = order.plotId, last = GAME.grid ** 2 - 1; if (!Number.isInteger(p) || p < 0 || p > last) no(`order.plotId must be a land id from 0 to ${last}`);
    if (p === c.p) no('You cannot raid your own land'); if (!R.owners.has(p)) no(`Land ${p} has no owner`); away(p, `Land ${p} is in truce (its owner is away) and cannot be raided now`); return { type: t, plotId: p };
  }
  if (t !== 'attack') return { type: t };
  const g = order.target; if (!isObj(g) || !['unit', 'part', 'station'].includes(g.kind) || typeof g.id !== 'string') no('order.target must be {kind: "unit"|"part"|"station", id, plotId?}');
  if (given(g.plotId) && !Number.isInteger(g.plotId)) no('order.target.plotId must be an integer');
  const p = c.V.plotOfThing(g.kind, g.id); if (p < 0 || (g.kind !== 'unit' && given(g.plotId) && g.plotId !== p)) no(`Target ${g.kind} "${g.id}" not found`);
  if (p === c.p) no('You cannot attack your own land or units'); away(p, 'That target is protected by truce (its owner is away)'); return { type: t, target: { id: g.id, kind: g.kind, plotId: p } };
}
/** Why a unit of a kind is left out of an order that others take (sim/units.js _cannotTake). */
const leftOut = (kind, t) => (kind === 'ballista' ? 'a ballista never moves' : t === 'gather' || t === 'raid' ? `a ${kind} cannot carry anything` : 'a guard dog never leaves its land');
function orderUnits(c, unitIds, order) {
  if (!Array.isArray(unitIds) || unitIds.length === 0) no('unitIds must be a non-empty array'); if (unitIds.length > 100) no('Too many unit ids');
  const units = [...new Set(unitIds.map(String))].map((id) => mine(c, id)), o = unitOrder(c, order), kinds = new Map(units.map((u) => [u.id, u.kind])), skipped = (ids) => ids.map((id) => ({ id, reason: leftOut(kinds.get(id), o.type) }));
  const cannot = (u) => (u.kind === 'ballista' && !['idle', 'guard', 'attack'].includes(o.type)) || ((o.type === 'gather' || o.type === 'raid') && !(UNITS[u.kind].carry > 0)); if (units.every(cannot)) no(`No unit could take this order: ${skipped(units.map((u) => u.id)).map((s) => `${s.id}: ${s.reason}`).join('; ')}`);
  return { job: new One({ program: land(c), entry: 'order', input: { units: units.map((u) => u.id), order: o } }, (r) => ({ ordered: r.ordered, skipped: skipped(r.skipped) })) };
}

// ---- the land's names, its stockpile, and a land of one's own

const rename = (input) => ({ program: CLAIMS, entry: 'rename', input });
/** Several orders one after another, one a block, tried together first: steps [{order, says: what stands once it is done, is(c): does it?}]; done(c): the answer. */
class Chain {
  constructor(steps, done, args) { this.args = args; this.all = [...steps]; this.steps = steps; this.done = done; this.did = []; this.whole = steps.length < 2; }
  step(c) {
    if (!this.whole) { const B = c.A.over(); for (const s of this.steps) { const r = asked({ ...c, A: B }, s.order); if (r.refused) no(r.refused); if (r.wait) return r; } this.whole = true; }
    const r = asked(c, this.steps[0].order); return r.refused ? this.#stop(r.refused) : r;
  }
  took(r, c) { this.did.push(this.steps.shift().says); return this.steps.length ? null : { answer: this.done(c) }; }
  failed(r, c) { return passing(r) ? null : this.#stop(wordsOf(r, { height: c.height })); }
  #stop(text) { const done = this.partly(); return no(done ? `${done} The rest was refused: ${text}` : text); }
  keep() { return this.all.length > 1 ? { args: this.args, do: 'info', says: this.all.map((s) => s.says) } : null; }
  /** What is so already is no step any more. */
  static again(c, k) {
    const r = setLandInfo(c, k.args); if (!r.job) return r; const { job } = r, left = job.all.map((s) => s.says), done = k.says.filter((s) => !left.includes(s)); job.did = [...done]; job.all.unshift(...done.map((says) => ({ is: () => true, says }))); return { job };
  }
  look() { return null; }
  partly(did = this.did) { return did.length ? `${did.length < this.all.length ? 'Only part' : 'All'} of it was done: ${did.join(' and ')}.` : ''; }
  stands(c) { const did = this.all.filter((s) => s.is(c)).map((s) => s.says); return { same: this.did.every((s) => did.includes(s)), text: this.partly(did) }; }
}
function setLandInfo(c, args = {}) {
  const { name, description, color, stockpile } = args;
  const names = {}, steps = [];
  if (given(name)) { names.name = str(name, 40, 'name'); if (!names.name) no('name must not be empty'); } if (given(description)) names.description = str(description, 300, 'description'); if (given(color)) names.color = hex(color, 'color');
  if (given(stockpile)) {
    if (!isObj(stockpile)) no('stockpile must be {x, z} (local)'); const at = Object.fromEntries(['x', 'z'].map((k) => [k, r3(num(stockpile[k], GAME.pile, L - GAME.pile, 'stockpile.' + k))])), was = c.V.plot(c.p).stockpile;
    if (at.x !== was.x || at.z !== was.z) steps.push({ is: (d) => { const now = d.V.plot(d.p).stockpile; return now.x === at.x && now.z === at.z; }, order: { program: land(c), entry: 'build', input: landOrder(c.V.reader.num, { type: 'pile', ...at }) }, says: `the stockpile was moved to (${at.x}, ${at.z})` });
  }
  // (names that are as they were need no order, and the land's one change a minute is not spent on them)
  const named = (d) => { const is = d.V.reader.info(d.p); return Object.entries(names).every(([k, v]) => is[k] === v); }; if (!named(c)) steps.push({ is: named, order: rename(names), says: 'the names were changed' });
  return steps.length ? { job: new Chain(steps, (d) => d.V.plot(c.p), args) } : { answer: c.V.plot(c.p) };
}
/** A player's name as the game cleans it (sim/world.js cleanName). */
export const cleanName = (name) => (typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, GAME.name).trimEnd() : '');
const holder = (c) => ({ playerId: c.who, plotId: c.V.reader.read(`${CLAIMS}/of/${c.who}`), name: c.V.reader.playerOf(c.who) });
/** A claim: the order, then the plot that is drawn a block later. */
class Claim extends One {
  took() { this.waits = true; return null; }
  look(c) { return this.waits && holder(c).plotId !== null ? { answer: holder(c) } : null; }
  step(c) { return this.waits ? { wait: 'Your claim is on its way: your land is not drawn yet.' } : super.step(c); }
  partly() { return this.waits ? 'Your claim was taken.' : ''; }
}
/** Whoever comes: claims a land, or changes the player's name when it holds one and brings another. */
function join(c, { name } = {}) {
  const clean = cleanName(name), input = clean ? { name: clean } : {};
  if (holder(c).plotId === null) return { job: new Claim({ program: CLAIMS, entry: 'claim', input }) };
  return !clean || clean === holder(c).name ? { answer: holder(c) } : { job: new One(rename({ player: clean }), (r, d) => holder(d)) };
}

// ---- blueprints and the market

const paper = (c, id) => (own(c.V.reader.blueprints(c.p), id) ? Number(id) : no(`Blueprint "${id}" not found in your collection`));
const plans = (c, entry, input, done) => ({ job: new One({ program: `${PLANS}.${c.who}`, entry, input }, done) });
function saveBlueprint(c, name, partIds = null) {
  let parts = c.V.parts(c.p);
  if (given(partIds)) { if (!Array.isArray(partIds) || !partIds.length) no('part_ids must be a non-empty array'); const by = new Map(parts.map((p) => [p.id, p])); parts = [...new Set(partIds)].map((id) => by.get(id) || no(`Part "${id}" is not on your land`)); }
  if (!parts.length) no('Your land has no parts to save');
  const n = typeof name === 'string' ? name.trim() : ''; if (!n) no('name must not be empty'); if (n.length > MARKET.NAME_MAX) no(`name must have at most ${MARKET.NAME_MAX} characters`);
  return plans(c, 'save', { name: n, ...(given(partIds) ? { places: parts.map((p) => [c.V.placeOf(c.p, p.id), p.id]) } : {}) }, (r) => ({ id: String(r.id), name: n, author: c.V.reader.player(c.p), partCount: r.parts, cost: r.cost }));
}
function placeBlueprint(c, id, { x, z, rot, dryRun = false } = {}) {
  const bp = c.V.reader.blueprint(c.p, paper(c, id)); num(x, 0, L, 'x'); num(z, 0, L, 'z'); rot = quarter(rot);
  const parts = turnedParts(bp, { x, z, rot }); parts.forEach((p, i) => { if (p.x < 0 || p.x > L || p.z < 0 || p.z > L) no(`The blueprint does not fit at (${x}, ${z}) with rot ${rot}: parts[${i}] would be at (${p.x}, ${p.z})`); });
  // what holds a part goes before it, so that any first few stand by themselves
  const line = heldFirst(parts); return placeParts(c, { parts: line, index: line.map((p) => parts.indexOf(p)), dryRun });
}

/** A bag of goods, checked (sim/rules.js bagValidate). */
function bag(v, label) {
  if (!isObj(v)) no(`${label} must be an object like {"wood": 5}`);
  for (const [k, n] of Object.entries(v)) { if (!own(RULES.MATERIALS, k)) no(`${label}: unknown item "${k}". Valid: ${list(RULES.MATERIALS)}`); if (!Number.isInteger(n) || n < 1 || n > GAME.item) no(`${label}: "${k}" must be an integer from 1 to ${GAME.item}`); }
  return { ...v };
}
/**
 * An order to trade, which the keeper of the market decides a block later: what it said of it stands among the last twelve things. It names the offer, not the order; but it answers a land's requests in their order,
 * one line each. So of the lines about this offer after the block that took the order, as many are passed over as requests on the same offer went before it and had no answer yet.
 */
class Trade {
  constructor(input, view) { this.input = input; this.view = view; this.at = 0; this.id = ''; this.skip = 0; }
  step(c) { if (this.at) return { wait: this.partly() }; const r = asked(c, { program: land(c), entry: 'trade', input: this.input }); return r.refused ? no(r.refused) : r; }
  took(r, c) {
    this.at = c.height; this.id = r.offer || this.input.offer; const older = c.V.reader.dealings(c.p).asks.filter((a) => a[2] === this.id && a[0] < 10 * this.at).length; // (a request's number: ten times its block, and on)
    this.skip = older + c.before.filter((o) => o.entry === 'trade' && o.input.offer === this.id).length; return null;
  }
  failed(r, c) { return passing(r) ? null : no(wordsOf(r, { height: c.height })); }
  look(c) {
    if (!this.at) return null;
    const e = c.V.reader.dealings(c.p).said.filter(([h, id]) => h > this.at && id === this.id)[this.skip]; if (!e) return null;
    if (!['open', 'accepted', 'cancelled', 'declined'].includes(e[2])) no(said(e[2], { height: c.height }) || 'The market refused it: look at market_list and try again');
    return { answer: this.view({ id: this.id, at: e[0] }, c) };
  }
  partly() { return this.at ? 'The market has your order and has not answered it yet.' : ''; }
  stands() { return { same: true, text: '' }; }
}
function createOffer(c, spec) {
  if (!isObj(spec)) no('offer must be an object');
  const give = spec.give ?? {}, want = spec.want ?? {}; if (!isObj(give)) no('give must be an object like {"items": {...}, "blueprints": [...]}'); const items = bag(give.items ?? {}, 'give.items'), ids = give.blueprints ?? [];
  if (!Array.isArray(ids) || ids.length > MARKET.MAX_BLUEPRINTS_PER_OFFER || ids.some((v) => typeof v !== 'string')) no(`give.blueprints must be an array of up to ${MARKET.MAX_BLUEPRINTS_PER_OFFER} blueprint ids`);
  if (new Set(ids).size !== ids.length) no('give.blueprints has duplicate ids'); if (!isObj(want)) no('want must be an object like {"items": {...}}'); const price = bag(want.items ?? {}, 'want.items');
  if (!some(items) && !ids.length && !some(price)) no('An offer needs something in give or in want');
  let to = -1; if (given(spec.to) && spec.to !== '') { if (typeof spec.to !== 'string') no('to must be a player name'); to = c.V.reader.plotOf(spec.to.trim()); if (to < 0) no(`Player ${J(spec.to)} not found`); if (to === c.p) no('You cannot make an offer to yourself'); } else if (!some(price)) no('A gift (empty want) must be directed to a player with "to"');
  const papers = ids.map((id) => paper(c, id)), missing = lacks(goodsOf(c), items); if (some(missing)) no(`Not enough stock to escrow: missing ${bagText(missing)}`);
  const R = c.V.reader, sizes = R.blueprints(c.p);
  return { job: new Trade({ type: 'offer', give: items, want: price, plans: papers, ...(to < 0 ? {} : { to }) }, ({ id, at }, d) => d.V.offer(id) || d.V.offerView({ id, at, by: c.p, who: c.who, give: items, want: price, plans: papers, parts: papers.map((n) => sizes[n].parts), to, seller: d.V.reader.player(c.p), buyer: to < 0 ? '' : d.V.reader.player(to) })) };
}
const offered = (c, id) => (typeof id === 'string' && /^\d+\.\d+$/.test(id) && c.V.offer(id)) || no(`Offer "${id}" not found (it may have been accepted or cancelled)`);
const deal = (type) => (c, id) => { const o = offered(c, id); return { job: new Trade({ type, offer: id }, () => o) }; };

/** What a call may do to the World: by name, (c, ...the arguments of the game's own function). */
export const ACTIONS = { join, placeParts, removeParts, buildStation, removeStation, plant, removeNode, craft, recruit, dismiss, equip, orderUnits, setLandInfo, saveBlueprint, placeBlueprint, createOffer, acceptOffer: deal('accept'), cancelOffer: deal('cancel') };
export const act = (c, what, args) => ACTIONS[what](c, ...args);
const AGAIN = { info: Chain, place: Place, remove: Remove };
export const again = (c, kept, taken) => (own(AGAIN, kept?.do) ? AGAIN[kept.do].again(c, kept, taken) : no('What was kept of it cannot be read. Look at get_land to see what stands.'));

/** Has the caller a land to order? */
export function ready(c) {
  if (c.p !== null && c.V.reader.begun(c.p)) return;
  if (c.p !== null) no('Your land is being prepared: it begins within a few seconds. Try again then.');
  const gone = c.V.reader.gaveUp(c.who); no(gone ? `Your land was given up: it had been without you too long. ${gone.clearing ? 'You can claim another one in a minute.' : 'You can claim another one.'}` : 'You hold no land in the World yet: claim one first (the player does it on the page).');
}

const text = (v, max = 64) => (typeof v === 'string' && v.length <= max ? v : null), need = (v, what) => (v === null || v === undefined ? no(`Invalid field: ${what}.`) : v);
const COMMANDS = {
  order: (c, m) => { if (!Array.isArray(m.unitIds) || m.unitIds.length > 100 || !m.unitIds.every((x) => typeof x === 'string' || typeof x === 'number')) no('Invalid field: unitIds.'); if (!isObj(m.order)) no('Invalid field: order.'); return orderUnits(c, m.unitIds, m.order); },
  craft: (c, m) => { const times = m.times === undefined ? 1 : m.times; if (!Number.isInteger(times) || times < 1 || times > 1000) no('Invalid quantity.'); return craft(c, need(text(m.recipe), 'recipe'), times); },
  recruit: (c, m) => recruit(c, need(text(m.kind), 'kind')),
  equip: (c, m) => { if (m.weapon !== null && text(m.weapon) === null) no('Invalid field: weapon.'); return equip(c, need(m.unitId, 'unitId'), m.weapon); },
  station: (c, m) => { if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) no('Invalid position.'); return buildStation(c, { type: need(text(m.type), 'type'), x: m.x, z: m.z, rot: Number.isFinite(m.rot) ? m.rot : 0, ...(typeof m.text === 'string' ? { text: m.text.slice(0, 200) } : {}) }); },
  removeStation: (c, m) => removeStation(c, need(m.id, 'id')),
  dismiss: (c, m) => dismiss(c, need(m.unitId, 'unitId')),
  market: (c, m) => {
    if (m.op === 'offer') { if (!isObj(m.give) && !isObj(m.want)) no('The offer is empty.'); return createOffer(c, { give: isObj(m.give) ? m.give : {}, want: isObj(m.want) ? m.want : {}, ...(typeof m.to === 'string' && m.to ? { to: m.to.slice(0, 40) } : {}) }); }
    if (m.op !== 'accept' && m.op !== 'cancel') no('Invalid market operation.'); return ACTIONS[m.op + 'Offer'](c, need(text(m.offerId ?? m.id), 'offerId'));
  },
};
/** A command of the page: {t: 'join' | 'order' | 'craft' | ..., ...}. */
export function command(c, m) {
  if (!isObj(m)) no('Invalid command.'); if (m.t === 'join') return join(c, { name: m.name });
  if (typeof m.t !== 'string' || !Object.hasOwn(COMMANDS, m.t)) no('Unknown command.'); ready(c); return COMMANDS[m.t](c, m);
}
