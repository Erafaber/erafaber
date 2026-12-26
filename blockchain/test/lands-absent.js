// What the tests of lands given up share (blockchain/CONTRACT.md row 12b): short absences, what must be left of a land and of its plot when it is over, and a random play of a World in which lands trade, build,
// raid and dig beside lands that close at random and are claimed again, with everything counted at every block.
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { CLAIMS, LAND, Lands, MARKET, PLANS, WILD, plansParts } from '../game/lands.js';
import { claimed, begins, drawOf, newcomer, plotOf, worldOf } from './lands-claims.js';
import { TEXTS, bagOf, destroyed, dice, goodsOf, less, plus } from './lands-war.js';
import { NodeCount } from './lands-grounds.js';
import { Claims } from './lands-rivals.js';

export { CLAIMS, LAND, MARKET, PLANS, WILD, Lands, begins, claimed, dice, drawOf, newcomer, plotOf, worldOf };
const J = JSON.stringify;
export const AWAY = LAND_NUMBERS.claim.away;
/** The numbers of a claim with a claim every block, and short absences: 10 blocks for an empty land, 40 for a built one, looked at every 5. */
export const away = (x = {}) => ({ every: 1, away: { ...AWAY, built: 40, empty: 10, every: 5, ...x } });
/** Needs fall by 2^-30 a tick, so nobody eats and every good can be counted. */
export const sated = (num) => ({ ...num, need: { ...num.need, dec: num.need.dec.map((l) => l.map(() => [2 ** 52, 82])) } });

/** What is left of a participant without a land, and of a plot that is free: [] when only what the entry names is there. */
export function leftOf(g, who, p) {
  const keys = [...g.state.pairs()].map(([k]) => k), bad = keys.filter((k) => k.startsWith(`${LAND}.${who}/`) || (k.startsWith(CLAIMS + '/') && k.endsWith('/' + who)));
  const texts = keys.filter((k) => k.startsWith(`${PLANS}.${who}/`)).map((k) => k.slice(PLANS.length + 66));
  if (texts.some((k) => k !== 'gone' && k !== 'made' && !k.startsWith('bp/')) || (texts.length > 0 && !(g.read(CLAIMS + '/papers') || {})[who])) bad.push(...texts);
  if (p !== null) { const of = new RegExp(`^(${CLAIMS}|${MARKET})/[a-z]+/${p}([/.]|$)`), stays = [`${CLAIMS}/last/${p}`, `${MARKET}/shut/${p}`]; bad.push(...keys.filter((k) => of.test(k) && !stays.includes(k))); }
  return bad;
}
/** Blocks with these lands' turns until plot p is free: how many. each(block): before the turns. */
export function untilFree(g, p, { turns = () => [...g.owners.keys()], most = 400, each = () => {} } = {}) {
  for (let n = 1; n <= most; n++) { g.block(); if (g.ruled && g.ruled.ending !== 0) throw new Error('chain.claims: ' + g.ruled.text + ' line ' + g.ruled.line); each(n); for (const q of turns()) { const r = g.turn(q); if (r.ending !== 0) throw new Error(`plot ${q}: ${r.text} line ${r.line}`); } if (!g.owners.has(p) && g.read(CLAIMS + '/names')[p] === '') return n; }
  throw new Error(`plot ${p} is not free after ${most} blocks: ${J(g.read(`${CLAIMS}/closing/${p}`))}`);
}

/**
 * RANDOM PLAY. lands: how many the World begins with; people: who else wants one; fate: [refused, lost, late] of ten messages; miss: of ten blocks those in which chain.claims has no room. Everybody goes away
 * now and then (begun: called with the World as it begins), for a while or until his land is given up, comes back at any moment of it and claims again. siege: walls and stations are attacked too, most of all
 * those of who is away. make: another World than one by orders (lands-terrain.js madeWorld). -> {bad: the first thing wrong or null, seen, g}
 */
export function absences(seed, { texts = TEXTS, lands = 8, people = 6, blocks = 160, fate = [0, 0, 0], miss = 0, times = {}, few = 5, siege = false, begun = () => {}, make = worldOf } = {}) {
  const roll = dice(seed * 7 + 3), num = (n) => sated({ ...n, nt: Object.fromEntries(Object.entries(n.nt).map(([k, x]) => [k, x.rg > 0 ? { ...x, rg: 151 } : x])) });
  const { g } = make(seed, lands, { texts, claim: { ...away(times), window: 5 }, num }), P = g.num.world.plots, seen = { closed: 0, freed: 0, again: 0, reused: 0, begun: 0, refusedTurns: 0, lateTurns: 0, offers: 0, accepted: 0, back: 0, raided: 0, built: 0, plans: 0, bought: 0, papers: 0, orders: 0, dead: 0, owedLater: 0, unbegun: 0, foes: 0, sieges: 0, lapsed: 0, most: 0, messages: {} };
  const rich = { iron_tools: 1, bow: 1, wood: 220, plank: 120, stone: 120, fiber: 60, food: 60, coin: 30 };
  for (const p of g.owners.keys()) { g.put(p, 'stock', { goods: rich, room: 5000 }); g.put(p, 'units', g.own(p, 'units').map((u) => ({ ...u, weapon: roll(3) ? 0 : 1 }))); }
  for (let p = 0; p < P; p++) { const list = Object.fromEntries(Object.entries(g.kept(p) || {}).map(([id, n]) => [id, n.amount > 0 ? { ...n, amount: Math.min(n.max, 1 + roll(few)) } : n])); if (g.owners.has(p)) g.put(p, 'nodes', list); else if (g.kept(p)) g.state.apply([[`${WILD}/${p}/nodes`, J(list)]]); }
  begun(g); g.block();
  if (fate.some((n) => n > 0)) g.fate = (m) => { const n = roll(10), [a, b, c] = fate, what = n < a ? 'refused' : n < a + b ? 'lost' : n < a + b + c ? 'late' : 'applied'; seen.messages[what] = (seen.messages[what] || 0) + 1; return what; };
  if (miss > 0) g.miss = () => roll(10) < miss;

  // the lands that are given up and not closed yet still live by themselves: they are counted till they close
  const alive = new Map(), view = (f, without = null) => { const o = g.owners; g.owners = new Map([...o, ...alive].filter(([p]) => p !== without)); try { return f(); } finally { g.owners = o; } };
  const all = (without = null) => view(() => goodsOf(g), without), count = new NodeCount(g), claims = new Claims(g), here = () => [...g.owners.keys()].filter((p) => g.begun(p));
  const units = () => view(() => new Map([...g.owners.keys()].filter((p) => g.begun(p)).flatMap((p) => g.own(p, 'units').map((u) => [u.id, { bag: bagOf(g, u), plot: p }]))));
  // (a heap whose time is over goes with its goods, as in the game)
  const heaps = () => view(() => new Map([...g.owners.keys()].filter((p) => g.begun(p)).flatMap((p) => (g.own(p, 'loot') || []).map((h) => [p + ' ' + h.id, { p, ...h }]))));
  let want = all(), bad = [];
  const asleep = new Map(), back = new Map(), holders = new Map(g.owners), had = new Map(), people_ = [...g.owners.values(), ...Array.from({ length: people }, (_, i) => newcomer(i))], ended = new Set();
  // (a number is given once: nothing of a land may have the name of what an earlier one on that plot had)
  const used = new Set(), names = (p) => view(() => [...(g.begun(p) ? g.own(p, 'units').map((u) => u.id) : []), ...Object.entries(g.kept(p) || {}).filter(([, n]) => n.own).map(([id]) => id)]);
  const close = (p, before) => { alive.delete(p); want = less(want, less(before, all())); for (const [id, n] of count.was) if (n.plot === p && n.own) { count.was.delete(id); count.empty.delete(id); } ended.add(p); };
  // (every run of a program passes here: the moment a land closes, and what is there just before)
  const call = g.call.bind(g);
  g.call = (name, entry, input, who, fuel, message) => {
    const p = entry === 'hits' && message && message.from === CLAIMS ? [...alive].find(([, w]) => name === `${LAND}.${w}`) : undefined, open = p && g.read(name + '/turn') !== null, was = open ? all() : null; if (open) for (const id of names(p[0])) used.add(id);
    const r = call(name, entry, input, who, fuel, message); if (open && g.read(name + '/turn') === null) close(p[0], was); return r;
  };
  const decided = (before) => {
    for (const c of g.closing()) if (!had.has(c.plot)) {
      had.set(c.plot, c); seen.closed++; alive.set(c.plot, c.who); holders.delete(c.plot);
      if (g.read(`${LAND}.${c.who}/turn`) === null) seen.unbegun++;
      if (before.get(c.plot) !== c.who) bad.push(`plot ${c.plot} closes and was not ${c.who}'s`);
    }
  };
  const look = (known = new Set()) => {
    const c = view(() => count.next(known)); bad.push(...c.bad); want = plus({ ...want }, c.given);
    const have = all(); if (J(have) !== J(less(want, {}))) bad.push(J({ more: less(have, want) }));
    const names = g.read(`${CLAIMS}/names`), who = g.read(`${CLAIMS}/holders`), closing = new Set(g.closing().map((x) => x.plot));
    for (const p of names.keys()) if ((who[p] !== '' && (names[p] === '' || plotOf(g, who[p]) !== p)) || (who[p] === '' && names[p] !== '' && !closing.has(p))) bad.push(`plot ${p}: ${who[p]} ${names[p]}`);
    const low = names.filter(Boolean).map((n) => n.toLowerCase()); if (new Set(low).size !== low.length || new Set(who.filter(Boolean)).size !== who.filter(Boolean).length) bad.push('two of one name or key');
    return bad.length ? J({ block: g.height, bad }) : null;
  };
  const step = (f) => {
    const was = units(), lay = heaps(); f(); const lie = heaps(); for (const [k, h] of lay) if (!lie.has(k) && (g.begun(h.p) || alive.has(h.p)) && view(() => g.own(h.p, 'turn')).t >= h.until) { seen.lapsed++; want = less(want, h.goods); }
    const now = units(), there = view(() => new Set(g.owners.keys())), dead = [...was].filter(([id, u]) => !now.has(id) && there.has(u.plot)); seen.dead += dead.length; want = less(want, destroyed(g, dead.map(([, u]) => u.bag))); return look();
  };
  const drawn = () => { for (const [p, who] of g.owners) if (holders.get(p) !== who) { holders.set(p, who); plus(want, g.read(`${CLAIMS}/land/${p}`).stock.goods); if (had.has(p)) bad.push(`plot ${p} was drawn while it closes`); if (g.read(`${CLAIMS}/last/${p}`)) seen.reused++; } };
  const freed = () => {
    for (const [p, c] of had) if (g.read(`${CLAIMS}/closing/${p}`) === null) {
      had.delete(p); seen.freed++; const left = leftOf(g, c.who, g.owners.has(p) ? null : p); if (left.length) bad.push('left: ' + J(left.slice(0, 12))); if (g.height - c.at <= AWAY.stay) bad.push(`plot ${p} is free too soon`); seen.most = Math.max(seen.most, g.height - c.at);
      if ((g.read(CLAIMS + '/papers') || {})[c.who]) seen.papers++; if (!ended.delete(p)) bad.push(`plot ${p} is free and its land never closed`);
    }
  };
  // nodes go from one keeper to the other: the same ones with the same goods, or grown again meanwhile (then the count goes on from there), and what was granted of them
  const kept = (p) => ({ at: g.keeping(p), nodes: g.kept(p) || {}, owed: Array.from({ length: P }, (_, q) => J(g.read(`${g.keeping(p)}owed/${q}`))) });
  const handed = (p, was, { own = false } = {}) => {
    const now = kept(p), ids = new Set(Object.keys(now.nodes));
    for (const [id, n] of Object.entries(was.nodes)) {
      const m = now.nodes[id]; if (!m) { bad.push(id + ' was not handed over'); continue; } ids.delete(id); const ripe = n.amount === 0 && n.by > 0 && g.height >= n.by;
      if (m.amount !== (ripe && own ? m.max : n.amount) || (m.amount === 0 && m.by !== n.by)) bad.push(`${id}: ${J(n)} became ${J(m)}`);
      if (ripe && m.amount > 0) { count.empty.set(id, null); count.grown++; } const w = count.was.get(id); if (w) count.was.set(id, { ...w, amount: m.amount, by: m.by, regrow: m.regrow });
    }
    for (const id of ids) { if (!own || !now.nodes[id].own) bad.push(id + ' came from nowhere'); if (count.was.has(id)) bad.push(id + ' was there before'); count.was.set(id, { ...now.nodes[id], plot: p }); count.empty.set(id, null); }
    if (!own) for (const [q] of g.owners) if (g.begun(q) && (JSON.parse(now.owed[q]) || []).some((o) => o[0] > ((g.own(q, 'got') || {})[p] || 0))) seen.owedLater++;
    now.owed.forEach((l, q) => { if (l !== was.owed[q] && !own) bad.push(`owed/${q} of ${p}: ${was.owed[q]} became ${l}`); });
  };
  const mine = (p, f) => { const others = all(p), r = f(); if (J(all(p)) !== J(others)) bad.push('an order of one land changed the goods of others'); want = all(); return r; };
  const near = (p) => { const l = Array.from({ length: P }, (_, q) => q).filter((q) => Math.abs((q % 5) - (p % 5)) + Math.abs(Math.floor(q / 5) - Math.floor(p / 5)) <= 1), soon = l.filter((q) => q !== p && (had.has(q) || asleep.has(q))); return soon.length && roll(2) ? soon[roll(soon.length)] : l[roll(l.length)]; };
  const orders = (p, who) => {
    const name = `${LAND}.${who}`, ask = (entry, x) => call(name, entry, x, who);
    for (const u of g.own(p, 'units')) if ((u.order.type === 'idle' && roll(2)) || roll(40) === 0) {
      const q = near(p), foes = q !== p && g.begun(q) ? g.own(q, 'units') : [], n = roll(12), list = Object.entries(g.kept(q) || {}).filter(([, x]) => x.kind !== 'pond');
      const order = n < 2 && foes.length ? { type: 'raid', plotId: q } : n === 2 && foes.length ? { type: 'attack', target: { kind: 'unit', id: foes[roll(foes.length)].id, plotId: q } } : n === 3 || !list.length ? { type: 'home' } : { type: 'gather', nodeId: list[roll(list.length)][0], plotId: q };
      if (ask('order', { units: [u.id], order }).ending === 0) { seen.orders++; if (order.type === 'raid') seen.raided++; }
    }
    if (siege) for (const u of g.own(p, 'units')) if (u.weapon > 0 && roll(12) === 0) {
      const l = [...g.owners.keys()].filter((q) => q !== p && g.begun(q)).map((q) => [q, [...g.own(q, 'parts').filter((a) => a[7] > 0).map((a) => ['part', a[0]]), ...g.own(q, 'stations').map((s) => ['station', s.id])]]).filter(([, x]) => x.length), soon = l.filter(([q]) => asleep.has(q)), [q, x] = (soon.length && roll(4) ? soon : l)[roll((soon.length && roll(4) ? soon : l).length || 1)] || [];
      if (q === undefined) continue; const [kind, id] = x[roll(x.length)]; if (ask('order', { units: [u.id], order: { type: 'attack', target: { kind, id, plotId: q } } }).ending === 0) seen.sieges++;
    }
    const n = roll(14), goods = g.own(p, 'stock').goods, names = Object.keys(goods).filter((k) => goods[k] > 2), bag = () => (names.length ? { [names[roll(names.length)]]: 1 + roll(3) } : { wood: 1 }), at = () => 2 + roll(20);
    if (n === 0) { const others = [...g.owners.keys()].filter((q) => q !== p), to = roll(2) && others.length ? { to: others[roll(others.length)] } : {}, ids = Object.keys(g.blueprints(p)).map(Number); const r = g.trade(p, { type: 'offer', give: bag(), want: roll(3) ? bag() : {}, plans: ids.length && !to.to ? [ids[roll(ids.length)]] : [], ...to }); if (r.ending === 0) seen.offers++; }
    if (n === 1 || n === 2) { const l = g.offers({ to: p, open: true }), o = l[roll(l.length || 1)]; if (o && g.trade(p, { type: roll(5) ? 'accept' : 'cancel', offer: o.id }).ending === 0) seen.accepted++; }
    if (n === 3) mine(p, () => { const ids = new Set(Object.keys(g.own(p, 'nodes'))), k = roll(6), o = k < 2 ? { type: 'place', parts: [{ shape: 'box', material: 'wood', x: at(), y: 0, z: at(), sx: 1, sy: 1, sz: 1, rot: 0 }] } : k === 2 ? { type: 'station', kind: ['bed', 'crate', 'campfire'][roll(3)], x: at(), z: at(), rot: 0 } : k === 3 ? { type: 'plant', kind: 'bush', x: at(), z: at() } : k === 4 ? { type: 'recruit', kind: 'settler' } : { type: 'unplant', id: Object.entries(g.own(p, 'nodes')).filter(([, x]) => x.own).map(([id]) => id)[0] || 'none' };
      if (call(name, 'build', buildOf(g, o), who).ending === 0) seen.built++; const now = new Set(Object.keys(g.own(p, 'nodes'))); view(() => count.next(new Set([...ids, ...now].filter((id) => !(ids.has(id) && now.has(id)))))); });
    if (n === 4) { const k = roll(4), ids = Object.keys(g.blueprints(p)).map(Number); const r = k < 2 ? g.plans(p, 'save', { name: 'a plan', parts: plansParts([{ shape: 'box', material: 'wood', x: 1, y: 0, z: 1, sx: 1 + roll(3), sy: 1, sz: 1 }]) }) : k === 2 && ids.length ? g.plans(p, 'forget', { id: ids[roll(ids.length)] }) : g.plans(p, 'take'); if (r.ending === 0) seen.plans++; }
    if (n === 5 && g.bought(p).length) { const t = g.plans(p, 'take'); if (t.ending === 0) { seen.bought++; if (t.result.lost.length) bad.push('a blueprint that was paid for is gone: ' + J(t.result.lost)); } }
  };

  for (let b = 0; b < blocks; b++) {
    const before = new Map(g.owners), were = new Map([...had.keys()].map((p) => [p, kept(p)])); let r = null;
    r = step(() => { g.block(); if (g.ruled && g.ruled.ending !== 0) bad.push(`chain.claims: ${g.ruled.text} (line ${g.ruled.line})`); drawn(); decided(before); for (const [p, was] of were) if (was.at !== g.keeping(p) && was.at.startsWith(LAND)) { seen.back++; handed(p, was); } freed(); }); if (r) return { bad: r, seen, g };
    r = step(() => {
      // who was away too long comes back while it closes: its turn, its orders and a claim
      for (const c of g.closing()) if (roll(3) === 0) {
        const name = `${LAND}.${c.who}`, t = call(name, 'turn', {}, c.who); if (t.ending === 0 && t.result.begun !== false) seen.lateTurns++; else seen.refusedTurns++;
        if (!alive.has(c.plot) && t.ending !== 0) bad.push('a closed land answers with a fault: ' + t.text); if (roll(2)) call(name, 'order', { units: [], order: { type: 'home' } }, c.who); if (roll(2)) call(name, 'collapse', {}, newcomer(999));
        const s = g.claim(c.who); if (s.ending === 0 && g.height > c.at) bad.push('it claims while its old land closes'); if (call(CLAIMS, 'rename', { name: 'mine' }, c.who).ending === 0 && g.height > c.at) bad.push('it renames a land that is given up');
      }
      for (const c of g.closing()) if (alive.has(c.plot) && c.at === g.height && g.read(`${LAND}.${c.who}/turn`) === null) { const was = view(() => goodsOf(g)); close(c.plot, was); }
      // an enemy asks for the turn of a land whose own participant is away, given up or not
      for (const [p, who] of [...[...g.owners].filter(([p]) => asleep.has(p)), ...alive]) if (roll(3) === 0) { const near_ = here().filter((q) => q !== p), q = near_[roll(near_.length || 1)]; if (q !== undefined && call(`${LAND}.${who}`, 'turn', {}, g.owners.get(q), 125000).ending === 0) seen.foes++; }
    }); if (r) return { bad: r, seen, g };
    for (const [p, who] of g.owners) {
      if (!asleep.has(p) && roll(45) === 0) asleep.set(p, roll(3) ? Infinity : b + 3 + roll(15)); if ((asleep.get(p) || 0) > b) continue; asleep.delete(p);
      if (!g.begun(p)) { if (roll(3) === 0) { const was = kept(p), t = g.call(g.name(p), 'turn', {}, who); if (t.ending !== 0) bad.push(`a beginning: ${t.text} line ${t.line}`); else if (t.result.begun) { seen.begun++; handed(p, was, { own: true }); for (const id of names(p)) if (used.has(id)) bad.push(id + ' has the name of what was there before'); } } continue; }
      if (roll(3)) orders(p, who); if (bad.length) return { bad: J({ block: g.height, bad }), seen, g };
    }
    r = step(() => { for (const p of here()) if (!asleep.has(p)) { const t = g.turn(p); if (t.ending !== 0 && !/one turn a block/.test(t.text)) bad.push(`the turn of ${p}: ${t.text} line ${t.line}`); } }); if (r) return { bad: r, seen, g };
    for (const p of asleep.keys()) if (!g.owners.has(p)) asleep.delete(p);
    for (const who of people_) if (roll(6) === 0 && plotOf(g, who) === null && !back.has(who)) { const gone = g.gaveUp(who), s = g.claim(who, { name: ['', 'Ana', 'BOB'][roll(3)] }); if (s.ending === 0 && gone) { seen.again++; if (gone.clearing) bad.push('a claim while it closes'); } }
    r = claims.next(); if (r.length) return { bad: J({ block: g.height, bad: r }), seen, g };
  }
  return { bad: null, seen, g };
}
import { landOrder } from '../game/lands.js';
const buildOf = (g, o) => landOrder(g.num, o);
