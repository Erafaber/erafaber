// THE PAGE (README.md, "The page and the player's AI"): the state of a World of lands as the messages the game's page already reads (SPEC.md, "Data model" and "WebSocket protocol"), and what changed between
// two blocks as the same messages. A pure module, the same in Node and in a browser's worker: no DOM, no clock, nothing random, nothing of the game (sim/). It reads a World by get(key) alone, so a node of a
// chain and the box (lands.js) serve alike.
//
//   const page = new Page({ get: (k) => node.read(k), who: pub, memory });   who: the participant who looks, null: a stranger. memory: what page.memory gave before, or nothing
//   page.open({ height, hash, genesis })                -> [welcome, a full state, chain]: whoever comes, and after every break
//   page.block({ height, hash, orders, mine })          -> { states: ten, one a tick, null where nothing changed; messages: plot, nodes, hp, land, market, event, chain }, after each block the node took on its head
//       orders: what the block's orders answered (node.listen), or nothing; mine: the reader's own orders of that block [{entry, input, result, lost}] (seat.js), which only notices need.
//       A block missed (height is not the next): { states: [], messages: page.open(...) }. After a branch or a copy (node.listen says so) call page.open.
//   page.memory                                          what the chain does not keep and the reader counted: a value to save as JSON
//   page.view, page.world, page.plot                     the state now, {plots, ground, units, shots, loot, offers, land, ...}; its reader (WorldView); the plot the reader holds, or null: read only
//
// The page shows the block it holds and never a guess: a unit's way within a block is the one the land wrote down (lands.js drawn), all else of a unit changes at the block's end.
import { CLAIMS, LandsReader, MARKET, PLANS, WORLD, drawn, readUnit, tickOf } from './lands.js';
import { ERAS, GAME, RULES } from './game-rules.js';
import { noticesOf, unitName } from './notices.js';
import { frameOf } from './load.js';

const NONE = Object.freeze([]), NEEDS = ['hunger', 'thirst', 'energy'], NO_STATS = { kills: 0, losses: 0, raided: 0, stolen: 0 };
/** What the memory may hold of each kind, so that a page's own store stays small. */
const KEEP = { angles: 400, muted: 400, given: 100 };
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, double = ([m, k]) => m * 2 ** -k, same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const plus = (to, bag) => { for (const [k, n] of Object.entries(bag || {})) to[k] = (to[k] || 0) + n; return to; }, total = (bag) => Object.values(bag || {}).reduce((n, v) => n + v, 0);
export const bagOf = (goods) => Object.fromEntries(Object.entries(goods || {}).filter(([, n]) => n > 0));
/** 0, 90, 180 or 270 of a station as the land keeps it, its cosine and sine. */
const turnOf = (s) => (s.c > 0 ? 0 : s.s > 0 ? 90 : s.c < 0 ? 180 : 270);
export const toolTier = (goods) => Math.max(0, ...Object.keys(goods || {}).filter((k) => goods[k] > 0).map((k) => RULES.MATERIALS[k]?.tool || 0));
/** The era of a land by its stations and tools (sim/rules.js eraOf). */
function eraOf(stations, tool) { const has = (t) => stations.some((s) => s.type === t); return has('furnace') ? ERAS[0] : has('kiln') ? ERAS[1] : has('workbench') ? ERAS[2] : tool >= 1 ? ERAS[3] : ERAS[4]; }

/** The reader of the lands, each key's text turned into a value once while it stays the same. */
class Held extends LandsReader {
  #texts = new Map();
  constructor(get) { super(null, get, new Map()); }
  read(key) {
    const text = this.get(key), was = this.#texts.get(key); if (was !== undefined && was[0] === text) return was[1];
    if (this.#texts.size > 20000) this.#texts.clear();
    const value = text === undefined || text === null ? null : JSON.parse(text); this.#texts.set(key, [text, value]); return value;
  }
}

/** What a World shows, read from its keys: each piece made anew only when a key it comes from has another text. The same objects come again while nothing changed, so nobody may write into them. */
export class WorldView {
  #made = new Map();
  constructor(get) { this.reader = new Held(get); this.height = 0; }
  /** Looks at the state as it is now, of block `height`. */
  look(height) { this.reader.known(); this.height = height; return this; }
  /** fn(...of) under a name, made again when one of `of` is another value. */
  #once(name, of, fn) { const was = this.#made.get(name); if (was !== undefined && was.of.length === of.length && was.of.every((v, i) => v === of[i])) return was.value; const value = fn(...of); this.#made.set(name, { of, value }); return value; }
  get owners() { return this.reader.owners; }
  origin(p) { const n = GAME.grid, step = GAME.land + GAME.wild; return { x: GAME.wild + (p % n) * step, z: GAME.wild + Math.floor(p / n) * step }; }
  /** The land's record: its own once it has begun, else as it will begin. */
  #land(p, k) { const R = this.reader; return R.begun(p) ? R.read(R.name(p) + '/' + k) : (R.read(`${CLAIMS}/land/${p}`) || {})[k]; }
  parts(p) {
    const R = this.reader, n = (this.#land(p, 'land') || { parts: 0 }).parts, all = [], edge = R.num.world.wild;
    for (let c = 0; 5 * c < n; c++) all.push(this.#once(`parts ${p} ${c}`, [R.own(p, 'parts/' + c), R.own(p, 'form/' + c)], (five, form) => (five || []).flatMap((q, i) => (q[7] <= 0 ? [] : [{
      id: q[0], shape: form[i][2], material: form[i][3], x: (q[1] - edge) / 1e4, y: form[i][0] / 1e4, z: (q[2] - edge) / 1e4, sx: (2 * q[3]) / 1e4, sy: form[i][1] / 1e4, sz: (2 * q[4]) / 1e4, rot: form[i][4] / 1e3, gate: q[9], color: form[i][5] || null, hp: q[7] / 1e3, maxHp: q[8] / 1e3,
    }]))));
    for (let c = Math.ceil(n / 5); this.#made.delete(`parts ${p} ${c}`); c++);
    return this.#once('parts ' + p, all, (...lists) => lists.flat());
  }
  /** Where part `id` stands in the land's list, which an order that takes it down names; -1. */
  placeOf(p, id) { const n = (this.#land(p, 'land') || { parts: 0 }).parts; for (let c = 0; 5 * c < n; c++) { const i = (this.reader.own(p, 'parts/' + c) || []).findIndex((q) => q[0] === id && q[7] > 0); if (i >= 0) return 5 * c + i; } return -1; }
  /** The plot whose keeper has node `id`; that of the land whose unit, part or station `id` is; -1. (An id begins with the plot of the land that made it.) */
  plotOfNode(id) { for (let p = 0; p < this.reader.num.world.plots; p++) if (this.nodes(p).has(id)) return p; return -1; }
  plotOfThing(kind, id) { for (const p of this.owners.keys()) if ((kind === 'unit' ? this.units(p) : kind === 'part' ? this.parts(p) : this.stations(p)).some((x) => x.id === id)) return p; return -1; }
  stations(p) {
    const R = this.reader, edge = R.num.world.wild;
    return this.#once('stations ' + p, [this.#land(p, 'stations') || null, R.begun(p) ? R.read(R.name(p) + '/signs') : null], (list, signs) => (list || []).map((s) => ({ id: s.id, type: s.type, x: (s.x - edge) / 1e4, z: (s.z - edge) / 1e4, rot: turnOf(s), hp: s.hp / 1e3, ...(s.type === 'sign' ? { text: (signs || {})[s.id] ?? '' } : {}) })));
  }
  goods(p) { return (this.#land(p, 'stock') || { goods: {} }).goods; }
  /** A plot as everybody sees it; one nobody holds, or whose land is being given up, is empty ground. */
  plot(p) {
    const R = this.reader, who = R.owners.get(p), crater = p === GAME.crater;
    if (who === undefined) return this.#once('plot ' + p, [null], () => ({ id: p, ...structuredClone(crater ? GAME.emptyCrater : GAME.empty), public: crater }));
    const info = R.info(p), stations = this.stations(p), land = this.#land(p, 'land'), edge = R.num.world.wild;
    return this.#once('plot ' + p, [who, R.player(p), info, land.stockpile, this.parts(p), stations, R.truce(p, this.height), eraOf(stations, toolTier(this.goods(p)))], (ownerId, ownerName, names, pile, parts, st, truce, era) => ({
      id: p, ownerId, ownerName, name: names.name, description: names.description, color: names.color, stockpile: { x: (pile[0] - edge) / 1e4, z: (pile[1] - edge) / 1e4 }, parts, stations: st, truce, era, public: false }));
  }
  /** The nodes that plot p's keeper has: Map(id -> node). Which of them have grown again since anybody looked is reckoned as their keeper would (land.era `ripe`). */
  nodes(p) {
    const R = this.reader, at = R.keeping(p), t = R.begun(p) ? R.own(p, 'turn').t : -1, waiting = !R.begun(p) && R.owners.has(p) ? R.read(`${CLAIMS}/land/${p}`) : null, was = at.startsWith('chain.land.') && !R.begun(p);
    const taken = R.read(at + 'taken'), all = R.read(at + 'nodes'), ripe = (n) => n.amount === 0 && n.regrow > 0 && ((t >= 0 && t >= n.regrow) || (n.by > 0 && this.height >= n.by));
    // (a look at the ticks is worth it only while something grows)
    const grows = Object.entries(all || {}).map(([id, n]) => ({ id, n, k: (taken || {})[id] })).filter(({ n, k }) => (k ? k[0] : n.amount) === 0 && ripe({ amount: 0, by: k ? k[2] || 0 : n.by || 0, regrow: k ? k[1] || 0 : n.regrow })).map((x) => x.id).join();
    return this.#once('nodes ' + p, [all, taken, waiting, was, grows], (list, took, begins) => {
      const out = new Map(), f = frameOf(R.num, p), W = R.num.world, ready = new Set(grows.split(','));
      const put = (id, n) => { const k = (took || {})[id], amount = ready.has(id) ? n.max : k ? k[0] : n.amount, inside = n.x >= W.wild && n.z >= W.wild && n.x <= W.wild + W.plot && n.z <= W.wild + W.plot; out.set(id, { id, type: n.kind, x: (n.x + f.x) / 1e4, z: (n.z + f.z) / 1e4, amount, max: n.max, plotId: n.own ? p : p === GAME.crater && inside ? p : null, planted: n.sown !== undefined }); };
      for (const [id, n] of Object.entries(list || {})) if (!(was && n.own)) put(id, n);
      for (const [id, n] of Object.entries((begins || { nodes: {} }).nodes)) if (n.own && !out.has(id)) put(id, n);
      return out;
    });
  }
  /** A unit's order as the page's client and the tools read it. */
  order(p, o) {
    const f = frameOf(this.reader.num, p);
    if (o.type === 'move' || o.type === 'guard') return { type: o.type, x: (o.x + f.x) / 1e4, z: (o.z + f.z) / 1e4 };
    if (o.type === 'gather') return { type: o.type, nodeId: o.node };
    if (o.type === 'raid') return { type: o.type, plotId: o.plotId };
    return o.type === 'attack' ? { type: o.type, target: { kind: o.target.kind, id: o.target.id, plotId: o.target.plotId } } : { type: o.type };
  }
  /** The units of plot p's land, without the angle, which only who watches knows; of one that has not begun, where they will begin. An order that was given and waits for the land's next turn is shown as the unit's, as in the game. */
  units(p) {
    const R = this.reader, own = R.begun(p), at = own ? R.name(p) + '/' : '', begins = own ? null : R.read(`${CLAIMS}/land/${p}`); if (!own && !begins) return NONE;
    return this.#once('units ' + p, [R.owners.get(p), own ? R.read(at + 'seen') : begins.seen, own ? R.read(at + 'units') : begins.units, own ? R.read(at + 'turn') : begins, own ? R.read(at + 'given') : null], (who, seen, units, turn, given) => {
      const f = frameOf(R.num, p), kept = new Map(units.map((u) => [u.id, u]));
      return seen.filter((s) => s.hp[0] > 0).map((s) => {
        const k = kept.get(s.id), u = readUnit(k, tickOf(turn, k)), next = ((given || {})[s.id] || []).at(-1), hd = RULES.UNITS[s.kind].hp;
        return { id: s.id, kind: s.kind, plotId: p, ownerId: who, name: unitName(s.id, s.kind), x: r2((s.x + f.x) / 1e4), z: r2((s.z + f.z) / 1e4), angle: 0, hp: Math.ceil(double(s.hp)), maxHp: hd, weapon: s.weapon > 0 ? R.num.wpn[s.weapon] : null, carry: bagOf(s.carry), order: this.order(p, next ? next.order : u.order), state: u.state, needs: Object.fromEntries(RULES.NEED_KINDS[s.kind].map((n) => [n, Math.ceil(double(u.needs[NEEDS.indexOf(n)]))])) };
      });
    });
  }
  /** The shots in the air: a unit has one at a time. */
  shots(p) { const R = this.reader; if (!R.begun(p)) return []; const f = frameOf(R.num, p); return (R.read(R.name(p) + '/shots') || []).map((s, i, all) => ({ id: 'sh' + s.by + (all.findIndex((x) => x.by === s.by) < i ? '.' + i : ''), x: r2((s.x + f.x) / 1e4), z: r2((s.z + f.z) / 1e4), ownerPlotId: p })); }
  loot(p) { const R = this.reader; if (!R.begun(p)) return []; const f = frameOf(R.num, p), t = R.own(p, 'turn').t; return (R.own(p, 'loot') || []).filter((l) => l.until >= t && total(l.goods) > 0).map((l) => ({ id: `l${p}.${l.id}`, x: r2((l.x + f.x) / 1e4), z: r2((l.z + f.z) / 1e4), items: bagOf(l.goods) })); }
  /** A blueprint's {name, parts, cost} in the collection of a participant, though it was forgotten since. */
  paper(who, n) { const R = this.reader, l = (R.read(`${PLANS}.${who}/list`) || {})[n]; if (l) return l; const b = R.read(`${PLANS}.${who}/bp/${n}`); return b ? { author: b.author, cost: b.cost, name: b.name, parts: b.parts.length } : { author: who, cost: {}, name: '', parts: 0 }; }
  offer(id) { const R = this.reader, o = R.read(`${MARKET}/offer/${id}`); return o === null ? null : this.offerView({ id, ...o, seller: R.player(o.by), buyer: o.to < 0 ? '' : R.player(o.to) }); }
  offerView(o) { return { id: o.id, sellerId: o.who, sellerName: o.seller, give: { items: bagOf(o.give), blueprints: o.plans.map((n, i) => { const b = this.paper(o.who, n); return { id: String(n), name: b.name, partCount: o.parts[i], cost: b.cost }; }) }, want: { items: bagOf(o.want) }, to: o.to < 0 ? null : o.buyer, createdAt: o.at }; }
  offers() { return this.reader.offers().map((o) => this.offerView(o)); }
  /** What only who holds plot p sees: his `land`; stats: the reader's counts. */
  land(p, stats) {
    const R = this.reader; if (!R.owners.has(p)) return null;
    const goods = bagOf(this.goods(p)), st = this.stations(p), cap = RULES.STORAGE.BASE + RULES.STORAGE.PER_CRATE * st.filter((s) => s.type === 'crate').length, escrow = {};
    if (R.begun(p)) { for (const o of R.offers({ of: p })) plus(escrow, o.give); for (const a of R.dealings(p).asks) plus(escrow, a[1] === 'offer' ? a[2] : a[1] === 'accept' ? a[3] : {}); }
    return { stock: goods, cap, used: total(goods) + total(escrow), escrow, toolTier: toolTier(goods), housing: RULES.UNITS.BASE_HOUSING + st.filter((s) => s.type === 'bed').length,
      blueprints: Object.entries(R.blueprints(p)).map(([n, b]) => ({ id: n, name: b.name, author: R.playerOf(b.author) || '?', partCount: b.parts, cost: b.cost })), stats: { ...stats } };
  }
  /** Seconds until an empty node bears again, null when nobody waits for that. */
  regrows(p, id) {
    const R = this.reader, at = R.keeping(p), n = (R.read(at + 'nodes') || {})[id], k = (R.read(at + 'taken') || {})[id]; if (!n) return null;
    const regrow = k ? k[1] || 0 : n.regrow || 0; if ((k ? k[0] : n.amount) > 0 || regrow === 0 || !R.begun(p)) return null;
    return Math.max(0, Math.ceil((regrow - 1 - R.own(p, 'turn').t) / GAME.hz));   // (the last of the ticks is the one at which it bears)
  }
}

export class Page {
  #view; #who; #now = null; #height = 0; #hash = ''; #genesis = null;
  constructor({ get, who = null, memory = null }) { this.#view = new WorldView(get); this.#who = who; const m = memory && typeof memory === 'object' ? memory : {}; this.kept = { angles: { ...m.angles }, gone: m.gone ?? 0, notices: m.notices || {}, stats: { ...NO_STATS, ...m.stats } }; }
  /** What the reader counted and nobody else knows: counts of the player's stats since it first watched, the way units look, the pauses of its notices, the last giving up it told of. */
  get memory() { return { angles: { ...this.kept.angles }, gone: this.kept.gone, notices: this.kept.notices, stats: { ...this.kept.stats } }; }
  get world() { return this.#view; }
  get view() { return this.#now; }
  get height() { return this.#height; }
  /** The plot the reader holds, or null. */
  get plot() { return this.#now === null ? null : this.#now.mine; }
  /** Reads the World as it is. */
  #read(height) {
    const V = this.#view.look(height), R = V.reader, all = Array.from({ length: R.num.world.plots }, (_, p) => p), held = [...R.owners.keys()].sort((a, b) => a - b), mine = this.#who === null ? null : R.read(`${CLAIMS}/of/${this.#who}`), was = this.#now;
    const now = { height, mine, plots: all.map((p) => V.plot(p)), ground: all.map((p) => V.nodes(p)), crews: new Map(held.map((p) => [p, V.units(p)])), scenes: new Map(held.filter((p) => R.begun(p)).map((p) => [p, R.scene(p)])), spent: new Map(held.map((p) => [p, (R.begun(p) && R.own(p, 'spent')) || { hit: 0 }])), awake: new Map(held.map((p) => [p, this.#awake(p)])) };
    now.shots = held.flatMap((p) => V.shots(p)); now.loot = held.flatMap((p) => V.loot(p)); now.offers = V.offers();
    if (was !== null && same(was.offers, now.offers)) now.offers = was.offers;
    now.told = mine === null ? null : R.told(mine, height);
    now.units = held.flatMap((p) => now.crews.get(p));
    return now;
  }
  /** The last block in which the land's own participant took a turn; of one that has not begun the block it was claimed in. */
  #awake(p) { const R = this.#view.reader; return R.begun(p) ? R.own(p, 'pace').awake : 0; }
  #landNow(now) { return now.mine === null ? null : this.#view.land(now.mine, this.kept.stats); }
  #angled(u) { const a = this.kept.angles[u.id]; return a === undefined ? u : { ...u, angle: a }; }
  #chain() { return { t: 'chain', height: this.#height, hash: this.#hash }; }
  /** Everything as it is now: for who comes, after a block that was missed, a copy, another branch. What happened meanwhile is not told, for nobody saw it; but that the reader's land was given up is. */
  open({ height, hash = '', genesis = this.#genesis } = {}) {
    this.#genesis = genesis; this.#height = height; this.#hash = hash;
    const now = this.#now = this.#read(height); this.#tidy(now); now.land = this.#landNow(now);
    return [this.#welcome(now), this.#full(now), { ...this.#chain(), ...(genesis === null ? {} : { genesis }), alarms: 0 }, ...this.#gone()];
  }
  #welcome(now) { return { t: 'welcome', you: { id: this.#who, plotId: now.mine, aiSecret: null }, rules: RULES, world: { worldSize: GAME.world, plots: now.plots, nodes: now.ground.flatMap((g) => [...g.values()]) }, land: now.land, offers: now.offers }; }
  #full(now) { return { t: 'state', full: true, units: now.units.map((u) => this.#angled(u)), shots: now.shots, loot: now.loot }; }
  /** Says once to who lost a land why. */
  #gone() {
    const c = this.#who === null || this.#now.mine !== null ? null : this.#view.reader.gaveUp(this.#who); if (c === null || c.at <= this.kept.gone) return [];
    this.kept.gone = c.at; return [{ t: 'event', kind: 'notice', playerId: this.#who, text: goneText(c) }];
  }
  /** The memory keeps nothing of units that are no more nor of pauses that are over. */
  #tidy(now) {
    const alive = new Set(now.units.map((u) => u.id)), k = this.kept, t = now.told ? now.told.t : null;
    k.angles = Object.fromEntries(Object.entries(k.angles).filter(([id]) => alive.has(id)).slice(-KEEP.angles));
    const { muted = {}, given = [] } = k.notices; k.notices = { given: given.slice(-KEEP.given), muted: Object.fromEntries(Object.entries(muted).filter(([, until]) => t === null || until > t).sort((a, b) => a[1] - b[1]).slice(-KEEP.muted)) };
  }

  /** What a block changed. */
  block({ height, hash = '', orders = [], mine = [] }) {
    const was = this.#now;
    if (was === null || height !== was.height + 1) return { states: [], messages: this.open({ height, hash }) };
    this.#height = height; this.#hash = hash;
    const now = this.#now = this.#read(height), messages = [], events = [], R = this.#view.reader;
    const states = this.#states(was, now, events);
    const { hp, plots } = this.#plots(was, now);
    for (const p of plots) messages.push({ t: 'plot', plot: now.plots[p] });
    const nodes = []; now.ground.forEach((g, p) => { const old = was.ground[p]; if (g === old) return; for (const [id, n] of g) if (!same(n, old.get(id))) nodes.push(n); for (const id of old.keys()) if (!g.has(id)) nodes.push({ id, removed: true }); });
    // (a node that only changed its keeper is the same node)
    const kept = new Map(nodes.filter((n) => !n.removed).map((n) => [n.id, n])), changed = nodes.filter((n) => (n.removed ? !now.ground.some((g) => g.has(n.id)) : !was.ground.some((g) => same(g.get(n.id), n)) || kept.get(n.id) !== n));
    if (changed.length) messages.push({ t: 'nodes', nodes: changed });
    if (hp.length) messages.push({ t: 'hp', hp });
    this.#blows(was, now, orders, events);
    this.#people(was, now, events);
    if (this.#who !== null && now.mine !== null) for (const n of this.#notices(was, now, mine)) events.push({ kind: 'notice', playerId: this.#who, text: n.text });
    now.land = this.#landNow(now); if (now.mine !== null && !same(now.land, was.land)) messages.push({ t: 'land', land: now.land });
    if (now.offers !== was.offers) messages.push({ t: 'market', offers: now.offers });
    for (const e of events) messages.push({ t: 'event', ...e });
    this.#tidy(now);
    // whose land it is was said in `welcome` alone: it is said again when the reader has come to one, or lost it
    if (now.mine !== was.mine) return { states: [], messages: [this.#welcome(now), this.#full(now), ...messages.filter((m) => m.t === 'event'), ...this.#gone(), this.#chain()] };
    return { states, messages: [...messages, ...this.#gone(), this.#chain()] };
  }
  /** The ten states between two blocks. */
  #states(was, now, events) {
    const R = this.#view.reader, ticks = GAME.hz, ways = new Map(), old = new Map(was.units.map((u) => [u.id, u])), fresh = new Map(now.units.map((u) => [u.id, u])), aim = this.#aims(now, fresh), angles = this.kept.angles, out = [], flights = this.#flights(was, now, events);
    for (const [p, a] of now.scenes) { const b = was.scenes.get(p); if (b === undefined || a === b) continue; const same2 = ['seen', 'turn', 'track'].every((k) => a[k] === b[k]); if (!same2) ways.set(p, { d: drawn({ before: b, after: a, height: now.height }), f: frameOf(R.num, p) }); }
    const at = new Map(was.units.map((u) => [u.id, [u.x, u.z, angles[u.id] ?? 0]])); let shotsWas = was.shots, there = new Set(old.keys());
    for (let i = 1; i <= ticks; i++) {
      const last = i === ticks, units = [], moves = [], gone = [];
      for (const u of was.units) {
        if (!there.has(u.id)) continue;
        const way = ways.get(u.plotId), one = way && way.d.units.get(u.id), f = fresh.get(u.id), before = at.get(u.id);
        const spot = last ? f && [f.x, f.z] : one ? one.at(way.d.from + ((way.d.to - way.d.from) * i) / ticks) : !now.crews.has(u.plotId) ? null : [];
        if (!spot) { gone.push(u.id); there.delete(u.id); continue; }
        const [x, z] = last ? spot : spot.length ? [r2((spot[0] + way.f.x) / 1e4), r2((spot[1] + way.f.z) / 1e4)] : before, dx = x - before[0], dz = z - before[1];
        const eye = last ? aim.get(u.id) : undefined, angle = eye ? r2(Math.atan2(eye[1] - z, eye[0] - x)) : Math.abs(dx) + Math.abs(dz) > 0.015 ? r2(Math.atan2(dz, dx)) : before[2];
        const moved = dx !== 0 || dz !== 0 || angle !== before[2]; at.set(u.id, [x, z, angle]);
        if (!last) { if (moved) moves.push([u.id, x, z, angle, u.hp, u.state]); continue; }
        angles[u.id] = angle; const v = angle === 0 ? f : { ...f, angle };
        if (sigOf(u) !== sigOf(f)) { units.push(v); continue; }
        const needs = Object.fromEntries(Object.entries(f.needs).filter(([k, n]) => u.needs[k] !== n)), some = Object.keys(needs).length > 0;
        if (moved || some || u.hp !== f.hp || u.state !== f.state) moves.push(some ? [u.id, x, z, angle, f.hp, f.state, needs] : [u.id, x, z, angle, f.hp, f.state]);
      }
      if (last) for (const u of now.units) if (!old.has(u.id)) { const e = aim.get(u.id); if (e) angles[u.id] = r2(Math.atan2(e[1] - u.z, e[0] - u.x)); units.push(this.#angled(u)); }
      const shots = last ? now.shots : flights(i), loot = last ? now.loot : was.loot, more = !same(shots, shotsWas) || (last && !same(now.loot, was.loot));
      out.push(units.length + moves.length + gone.length > 0 || more ? { t: 'state', units, moves, gone, shots, loot } : null); shotsWas = shots;
    }
    return out;
  }
  /** What units look at while they strike or work: a foe, or the node they harvest. */
  #aims(now, fresh) {
    const R = this.#view.reader, out = new Map();
    for (const [p, s] of now.scenes) {
      const f = frameOf(R.num, p), foes = new Map(s.seen.map((u) => [u.id, u.foe]));
      for (const u of s.units) {
        const foe = foes.get(u.id), o = u.order, on = u.state === 'fighting' ? (o.type === 'attack' && o.target.kind === 'unit' ? fresh.get(o.target.id) : foe && foe.id ? fresh.get(foe.id) : null) : null;
        if (on) out.set(u.id, [on.x, on.z]); else if (u.state === 'harvesting' && o.type === 'gather') { const n = now.ground[o.plot ?? p]?.get(o.node); if (n) out.set(u.id, [n.x, n.z]); } else if (u.state === 'fighting' && u.pick && fresh.get(u.pick)) { const v = fresh.get(u.pick); out.set(u.id, [v.x, v.z]); }
      }
    }
    return out;
  }
  /** Who was struck in the block: [{unit, by, plot, tick, from, to}], from what each unit keeps of who struck it last. */
  #struck(was, now) {
    const R = this.#view.reader, stay = R.num.retaliate, out = [];
    for (const [p, s] of now.scenes) {
      const b = was.scenes.get(p); if (b === undefined) continue; const old = new Map(b.seen.map((u) => [u.id, u])), dead = new Map((s.dead || []).map((d) => [d[1], d])), from = b.turn.t, to = s.turn.t;
      for (const u of b.seen) if (!s.seen.some((v) => v.id === u.id) && dead.has(u.id)) { const d = dead.get(u.id); if (!d[2]) out.push({ by: d[3], from, plot: d[4], tick: d[0], to, unit: u.id }); }
      for (const u of s.seen) { const o = old.get(u.id); if (o && u.foe.id && (u.foe.until || 0) > (o.foe.until || 0)) out.push({ by: u.foe.id, from, plot: u.foe.plot, tick: u.foe.until - stay, to, unit: u.id }); }
    }
    return out;
  }
  /** The shots of the ticks within the block: those that were in the air go on, and one that struck a unit is drawn on its last way to it. -> (i) => shots */
  #flights(was, now, events) {
    const R = this.#view.reader, ticks = GAME.hz, places = new Map([...was.units, ...now.units].map((u) => [u.id, u])), hits = this.#struck(was, now), all = [], step = new Map();
    for (const h of hits) {
      const v = places.get(h.unit), u = places.get(h.by), lost = was.units.find((x) => x.id === h.unit), left = now.units.find((x) => x.id === h.unit), i = h.to > h.from ? Math.min(ticks, Math.max(1, Math.ceil(((h.tick - h.from) * ticks) / (h.to - h.from)))) : ticks;
      events.push({ kind: 'hit', x: v.x, z: v.z, amount: Math.max(1, lost ? lost.hp - (left ? left.hp : 0) : 1) });
      if (!u) continue; const w = u.kind === 'settler' ? RULES.WEAPONS.find((x) => x.id === u.weapon) || RULES.WEAPONS[0] : RULES.UNITS[u.kind].attack; if (!w || !(w.speed > 0)) continue;
      const id = 'sh' + u.id, a = was.shots.find((x) => x.id === id) || u, n = Math.max(1, Math.ceil((Math.sqrt((a.x - v.x) ** 2 + (a.z - v.z) ** 2) * GAME.hz) / w.speed));
      // (a blow on another land is told a block after it fell: its shot is drawn from the block's begin)
      const end = Math.min(ticks, a === u ? Math.max(i, n + 1) : n); all.push({ from: end - n, i: end, id, plot: u.plotId, u: a, v });
    }
    // one still flying at the block's end, or flying since the last: straight from where it was seen
    for (const s of was.shots) if (!all.some((a) => a.id === s.id)) step.set(s.id, { s, e: now.shots.find((x) => x.id === s.id) });
    return (i) => [
      ...[...step.values()].filter(({ e }) => e).map(({ s, e }) => ({ ...s, x: r2(s.x + ((e.x - s.x) * i) / ticks), z: r2(s.z + ((e.z - s.z) * i) / ticks) })),
      ...all.filter((a) => i > a.from && i < a.i).map((a) => { const k = (i - a.from) / (a.i - a.from); return { id: a.id, x: r2(a.u.x + (a.v.x - a.u.x) * k), z: r2(a.u.z + (a.v.z - a.u.z) * k), ownerPlotId: a.plot }; }),
    ];
  }
  /** Which plots changed, and what only lost health. */
  #plots(was, now) {
    const hp = [], plots = [];
    now.plots.forEach((plot, p) => {
      const o = was.plots[p]; if (o === plot) return; const small = [];
      const alike = ['parts', 'stations'].every((k) => o[k] === plot[k] || (o[k].length === plot[k].length && o[k].every((a, i) => { const b = plot[k][i]; if (a === b) return true; if (a.id !== b.id || !same({ ...a, hp: 0 }, { ...b, hp: 0 })) return false; if (a.hp !== b.hp) small.push([p, b.id, b.hp]); return true; })));
      if (!alike || !same({ ...o, parts: 0, stations: 0 }, { ...plot, parts: 0, stations: 0 })) plots.push(p); else hp.push(...small);
    });
    return { hp, plots };
  }
  /** Blows on what stands, who died, who raided whom: the events of the block and what they add to the reader's counts. */
  #blows(was, now, orders, events) {
    const R = this.#view.reader, stats = this.kept.stats, me = now.mine;
    for (const [p, plot] of now.plots.entries()) {
      const o = was.plots[p]; if (plot.ownerId === null || o.ownerId !== plot.ownerId) continue;
      const struck = now.spent.get(p).hit > (was.spent.get(p) || { hit: 0 }).hit, at = this.#view.origin(p), own = orders.some((x) => x.signer === plot.ownerId && x.ending === 0 && /"removed":/.test(x.result || ''));
      for (const [what, k] of [['part', 'parts'], ['station', 'stations']]) {
        if (o[k] === plot[k]) continue; const left = new Map(plot[k].map((x) => [x.id, x])), lost = o[k].filter((x) => !left.has(x.id));
        for (const x of o[k]) { const n = left.get(x.id); if (n && n.hp < x.hp) events.push({ kind: 'hit', x: r3(at.x + x.x), z: r3(at.z + x.z), amount: r3(x.hp - n.hp) }); }
        if (!struck || own || !lost.length) continue;
        // which fell by a blow: what somebody was sent against, or else the one that had the least health left; the others fell with it, and of those the game does not tell
        const sent = was.units.filter((u) => u.plotId !== p && u.order.type === 'attack' && u.order.target.plotId === p), aimed = lost.filter((x) => sent.some((u) => u.order.target.id === x.id)), fell = aimed.length ? aimed : [lost.reduce((a, b) => (b.hp < a.hp ? b : a))];
        for (const x of fell) { const by = sent.find((u) => u.order.target.id === x.id) || sent[0]; events.push({ kind: 'hit', x: r3(at.x + x.x), z: r3(at.z + x.z), amount: r3(x.hp) }, { kind: 'destroyed', plotId: p, what, byPlotId: by ? by.plotId : null }); }
      }
      if (struck) for (const r of R.raidsOf(p).filter((x) => x.height > was.height)) { events.push({ kind: 'raid', fromPlotId: r.q, toPlotId: p, items: r.goods }); if (p === me) stats.raided += total(r.goods); if (r.q === me) stats.stolen += total(r.goods); }
    }
    for (const [p, s] of now.scenes) {
      const b = was.scenes.get(p); if (b === undefined || s.dead === b.dead) continue; const known = new Set((b.dead || []).map((d) => d[0] + ' ' + d[1]));
      for (const [tick, id, cause, , by] of s.dead || []) if (!known.has(tick + ' ' + id)) {
        const u = was.units.find((x) => x.id === id); events.push({ kind: 'kill', unitId: id, unitName: u ? u.name : unitName(id), plotId: p, byPlotId: by < 0 ? null : by, cause: cause || null });
        if (p === me) stats.losses++; if (by === me && by !== p) stats.kills++;
      }
    }
  }
  /** Who came, who went, whose land entered a truce or left one. A player is there while its land takes turns of its own; it is gone when it missed half of what brings the truce. */
  #people(was, now, events) {
    const R = this.#view.reader, half = R.read(WORLD + '/war').truce / 2;
    for (const [p, plot] of now.plots.entries()) {
      const o = was.plots[p], who = plot.ownerId; if (who === null) continue; const id = { playerId: who, name: plot.ownerName };
      if (o.ownerId !== who) { events.push({ kind: 'join', ...id }); continue; }
      const away = (v) => v.awake.get(p) > 0 && v.height - v.awake.get(p) >= half; if (away(now) !== away(was)) events.push({ kind: away(now) ? 'leave' : 'join', ...id });
      if (plot.truce !== o.truce) events.push({ kind: 'truce', plotId: p, on: plot.truce });
    }
  }
  #notices(was, now, mine) { const r = noticesOf({ memory: this.kept.notices, before: was.mine === now.mine ? was.told : null, after: now.told, orders: mine }); this.kept.notices = r.memory; return r.list; }
}
const sigOf = (u) => JSON.stringify([u.kind, u.plotId, u.ownerId, u.name, u.maxHp, u.weapon, u.carry, u.order]);
const spell = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, lasted = (s) => (s < 120 ? spell(s, 'second') : s < 7200 ? spell(Math.floor(s / 60), 'minute') : s < 172800 ? spell(Math.floor(s / 3600), 'hour') : spell(Math.floor(s / 86400), 'day'));
/** What a player whose land was given up is told. c: LandsReader.gaveUp. */
export const goneText = (c) => `Your land was given up: it had been without you for ${lasted(c.away)}. Its units, goods and buildings are gone. ${c.clearing ? 'You can claim another one in a minute.' : 'You can claim another one.'}`;

/**
 * What a page's client does with these messages (client/units.js and client/main.js), for tests, tools and an AI's helper without a page: take(messages) keeps {you, plots, nodes, units, shots, loot, offers, land, height}.
 */
export class Mirror {
  constructor() { this.units = new Map(); this.nodes = new Map(); this.plots = []; this.events = []; this.land = null; this.offers = []; this.shots = []; this.loot = []; }
  take(messages) {
    for (const m of messages) {
      if (m === null) continue;
      if (m.t === 'welcome') { this.you = m.you; this.rules = m.rules; this.plots = m.world.plots; this.nodes = new Map(m.world.nodes.map((n) => [n.id, n])); this.land = m.land; this.offers = m.offers; this.units = new Map(); }
      if (m.t === 'state') {
        const out = m.full ? new Map() : this.units; for (const id of m.gone || []) out.delete(id); for (const u of m.units) out.set(u.id, u);
        for (const [id, x, z, angle, hp, state, needs] of m.moves || []) { const u = out.get(id); if (u) out.set(id, { ...u, x, z, angle, hp, state, ...(needs ? { needs: { ...u.needs, ...needs } } : {}) }); }
        this.units = out; this.shots = m.shots; this.loot = m.loot;
      }
      if (m.t === 'plot') { this.plots = [...this.plots]; this.plots[m.plot.id] = m.plot; }
      if (m.t === 'nodes') for (const n of m.nodes) if (n.removed) this.nodes.delete(n.id); else this.nodes.set(n.id, n);
      if (m.t === 'hp') { this.plots = [...this.plots]; for (const [p, id, hp] of m.hp) { const set = (l) => l.map((x) => (x.id === id ? { ...x, hp } : x)); this.plots[p] = { ...this.plots[p], parts: set(this.plots[p].parts), stations: set(this.plots[p].stations) }; } }
      if (m.t === 'land') this.land = m.land;
      if (m.t === 'market') this.offers = m.offers;
      if (m.t === 'event') this.events.push(m);
      if (m.t === 'chain') this.height = m.height;
    }
    return this;
  }
}
