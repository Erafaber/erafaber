// THE NOTICES of the game (sim/world.js _notice) for the player of a land that is a program: "Your land is under attack!", who died and of what, what a land lacks (README.md, "Notices"). Nothing of them is in the state
// and no program knows them: they are read out of what the land's keys said after two consecutive blocks. A pure module, without DOM and without Node: a page, an AI's helper and a test use the same.
//
//   let memory = {};                                                        the pauses, a page's own: lost with it, and then a notice may come once more
//   const before = reader.told(plot);                                       lands.js LandsReader.told, of a node's state after a block
//   ... the next block ...
//   const r = noticesOf({ memory, before, after: reader.told(plot), orders });   memory = r.memory; r.list: [{key, text, tick}, ...]
//
// orders: the land's own of that block with what they answered, [{entry, input, result, lost}, ...]: who was recruited is no wanderer, and the notice of a refund without room answers one. lost: what chain.build's
// reading `lost` said of it when it was signed (lands.js Lands.lost), for an order that takes parts or a station down; absent: not told.
// name(id, kind): what a unit is called (unitName). A text may hold what other players wrote only where a goods' or a unit's name stands, and both come from the game's own lists.
import { NOTICES as N } from './lands-numbers.js';

/** What a unit is called: the game draws a name for each, a land's unit has it from its number ("u7.312"), the same for everybody who looks. kind: 'settler', 'animal', 'ballista'. */
export function unitName(id, kind = 'settler') { const list = N.unitNames[kind] || [N.units[kind] || kind]; return list[Number(id.slice(id.lastIndexOf('.') + 1).replace('u', '')) % list.length]; }
/** "10 iron, 2 iron ore" (sim/units.js bagNames). */
export const goodsText = (bag) => Object.keys(bag).map((k) => `${bag[k]} ${N.goods[k] || k}`).join(', ');

const fill = (text, by) => text.replace(/\$\{([^}]*)\}/g, (all, k) => (k in by ? by[k] : all));
/** What a stock can work with: 0 hands, 1 stone tools, 2 iron ones. */
const tierOf = (goods) => Math.max(0, ...Object.keys(goods).filter((k) => goods[k] > 0).map((k) => N.tools[k] || 0));

/** before and after may be null (no land, or it has not begun): then nothing is told. A block missed between them makes a notice late, never false. */
export function noticesOf({ memory = {}, before, after, orders = [], name = unitName }) {
  // (a malformed order was refused and tells nothing; the page's own memory may be lost)
  memory = memory || {}; orders = (orders || []).filter((o) => o && o.input);
  const muted = { ...(memory.muted || {}) }, list = [], given = new Set(), born = new Set();
  const say = (key, by = {}, { tick = after.t, pause = N.pause.usual, id = key } = {}) => { if (tick < (muted[id] ?? -Infinity)) return; muted[id] = tick + pause; list.push({ key: id, text: fill(N.texts[key], by), tick }); };
  for (const o of orders) {
    if (o.entry === 'order') for (const id of Array.isArray(o.input.units) ? o.input.units : []) given.add(id);
    if (o.entry === 'build' && o.result && o.input.type === 'recruit') born.add(o.result.id);
  }
  const next = () => ({ given: [...given], muted });
  if (!before || !after) return { list, memory: next() };
  const was = new Map(before.units.map((u) => [u.id, u])), told = new Set([...given, ...(memory.given || [])]), u_ = (u) => ({ 'u.name': name(u.id, u.kind) });

  for (const o of orders) if (o.entry === 'build' && o.result && o.lost && Object.keys(o.lost).length) say('refund-full', {}, { pause: N.pause.short });
  // who died, in the order of the ticks: a land keeps its last eight
  const known = new Set(before.dead.map((d) => d[0] + ' ' + d[1]));
  for (const [tick, id, cause] of after.dead) if (!known.has(tick + ' ' + id)) {
    const kind = (was.get(id) || { kind: 'settler' }).kind; say('death', { ...u_({ id, kind }), 'UNITS[u.kind].name': N.units[kind], how: cause ? N.texts['how-' + cause] : '', advice: cause ? N.texts['advice-' + cause] : '' }, { id: 'death:' + id, tick });
  }
  // blows on what stands or walks on its ground, and what raiders took
  const raids = after.raids.filter((r) => r.height > before.height), first = raids[0];
  if (first) say('raided', { 'bagNames(items)': goodsText(first.goods) }, { pause: N.pause.short });
  const struck = after.units.some((u) => { const o = was.get(u.id); return o && u.home && u.foe > o.foe; }) || after.dead.some((d) => !known.has(d[0] + ' ' + d[1]) && !d[2] && (was.get(d[1]) || { home: false }).home) || after.standing < before.standing;
  if (after.hit > before.hit && (struck || !first)) say('attacked');

  const food = N.nofood, hungry = (u, o) => u.wait[0] > (o ? o.wait[0] : 0) && u.wait[0] > before.t && u.wait[0] <= after.t + food;
  const thirsty = (u, o) => (u.care === 'drink' && (!o || o.care !== 'drink')) || u.wait[1] > Math.max(o ? o.wait[1] : 0, before.t);
  for (const u of after.units) {
    const o = was.get(u.id), order = o && !told.has(u.id) ? o.order : null, ended = (...to) => to.includes(u.order.type);
    if (hungry(u, o)) say('no-food', {}, { pause: N.pause.land });
    if (!after.water && thirsty(u, o)) say('no-water', {}, { pause: N.pause.land });
    if (u.care === 'collapse' && (!o || o.care !== 'collapse')) say('collapse', u_(u), { id: 'collapse:' + u.id, pause: N.pause.unit });
    if (!after.truce && (u.needs[0] === 0 || u.needs[1] === 0) && u.needs.length > 1) { const thirst = u.needs[1] === 0 && !(u.needs[0] === 0 && N.harm[0] >= N.harm[1]); say(thirst ? 'dying-thirst' : 'dying-hunger', u_(u), { id: 'dying:' + u.id, pause: N.pause.unit }); }
    if (u.state === 'full') say('full');
    if (!o) { if (u.kind === 'settler' && !born.has(u.id) && !before.units.some((x) => x.kind === 'settler')) say('wanderer', u_(u), { id: 'wanderer:' + u.id }); continue; }
    if (!order || order.type === u.order.type) continue;
    if (order.type === 'attack' && ended('idle') && after.truces.includes(order.plot)) say('truce-target');
    // (a raider with nothing yet; one that walks home with its goods ends its raid so)
    if (order.type === 'raid' && ended('home', 'idle') && !o.loaded && after.truces.includes(order.plot)) say('truce-raid');
    if (order.type === 'gather' && ended('idle', 'home')) {
      const n = before.nodes[order.node]; if (!n || !(n.amount > 0)) continue;
      if (n.own && n.plot !== after.plot && after.truces.includes(n.plot)) say('truce-node');
      else if (tierOf(after.goods) < N.needs[n.kind]) say('tool', { 'def.name': N.nodes[n.kind] }, { id: 'tool:' + n.kind });
    }
  }
  return { list, memory: next() };
}
