// THE 23 TOOLS OF THE PLAYER'S AI ON THE CHAIN (README.md, "The page and the player's AI"): the names, the shapes of the arguments (server/tool-schemas.js) and the fields of the answers are the game's (sim/tools.js);
// their descriptions, the INSTRUCTIONS and get_rules, as numbers.mjs writes them, say what is true here. A pure module, nothing of sim/.
//
//   TOOLS              [{name, description}]; INSTRUCTIONS: what teaches an AI the game
//   callTool(c, name, args) -> {answer} | {job, view}      c: orders.js; view: makes the answer out of what the job gives; throws a Refused
//
// TEXT OF OTHER PLAYERS (names of players, lands and blueprints) leaves here only as {untrusted_text}: playerText.
import { act, ready, Refused } from './orders.js';
import { GAME, INSTRUCTIONS, NOTES, RULES, TOOLS } from './game-rules.js';
import { bagText } from './words.js';

export { INSTRUCTIONS, TOOLS };
const { PART, STATIONS, NODES, RECIPES, UNITS, NEEDS, NEED_KINDS, START } = RULES, T = GAME.texts, L = GAME.land;
const r1 = (n) => Math.round(n * 10) / 10, isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), no = (text) => { throw new Refused(text); }, apart = (x, z) => Math.sqrt(x * x + z * z);
const lacks = (goods, cost) => Object.fromEntries(Object.entries(cost).map(([k, n]) => [k, n - (goods[k] || 0)]).filter(([, n]) => n > 0)), some = (bag) => Object.keys(bag).length > 0;

// controls, zero-width and bidirectional formatting characters, line and paragraph separators, variation selectors and tag characters (sim/tools.js UNSAFE)
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffb\u{e0000}-\u{e0fff}]/gu;
/** A string a player wrote, marked for the AI; anything that is no string is null. */
export const playerText = (v, max) => (typeof v === 'string' ? { [GAME.untrusted]: v.replace(UNSAFE, ' ').slice(0, max) } : null);
const paperView = (b) => ({ ...b, name: playerText(b.name, T.blueprint), ...(b.author !== undefined ? { author: playerText(b.author, T.player) } : {}) });
const offerView = (o) => ({ ...o, sellerName: playerText(o.sellerName, T.player), to: playerText(o.to, T.player), give: { ...o.give, blueprints: o.give.blueprints.map(paperView) } });
const strip = ({ parts, ...rest }) => ({ ...rest, partCount: parts.length });

/** What the land can craft, build and recruit now, and what is missing for the rest. */
function analyze(stock, stations, units, housing) {
  const have = (type) => stations.filter((s) => s.type === type).length, out = { can_craft_now: [], cannot_craft_yet: [], can_build_now: [], cannot_build_yet: [], recruit: {} };
  for (const [recipe, r] of Object.entries(RECIPES)) {
    const missing = lacks(stock, r.in), needs = r.station && !have(r.station);
    if (!needs && !some(missing)) out.can_craft_now.push({ recipe, in: r.in, out: r.out, max_times: Math.min(...Object.entries(r.in).map(([k, n]) => Math.floor((stock[k] || 0) / n))) });
    else out.cannot_craft_yet.push({ recipe, in: r.in, out: r.out, ...(needs ? { needs_station: r.station } : {}), ...(some(missing) ? { missing } : {}) });
  }
  for (const [type, s] of Object.entries(STATIONS)) { const missing = lacks(stock, s.cost), e = { type, cost: s.cost, size: s.size, have: have(type), max: s.max }; if (e.have >= s.max) out.cannot_build_yet.push({ ...e, blocked: 'at max' }); else if (some(missing)) out.cannot_build_yet.push({ ...e, missing }); else out.can_build_now.push(e); }
  const settlers = units.filter((u) => u.kind === 'settler').length;
  for (const kind of ['settler', 'animal', 'ballista']) {
    const missing = lacks(stock, UNITS[kind].cost), why = []; if (units.length >= UNITS.MAX_PER_LAND) why.push(`land is at the unit limit (${UNITS.MAX_PER_LAND})`); if (kind === 'settler' && settlers >= housing) why.push(`no free housing (${settlers}/${housing}); build a bed`);
    out.recruit[kind] = { cost: UNITS[kind].cost, can_now: !why.length && !some(missing), ...(some(missing) ? { missing } : {}), ...(why.length ? { blocked: why } : {}) };
  }
  return out;
}

const plotAt = (x, z) => { const step = L + GAME.wild, i = Math.floor((x - GAME.wild) / step), k = Math.floor((z - GAME.wild) / step), fx = x - GAME.wild - i * step, fz = z - GAME.wild - k * step; return i < 0 || k < 0 || i >= GAME.grid || k >= GAME.grid || fx > L || fz > L ? null : k * GAME.grid + i; };

/** Everything in World coordinates: the lands, whom to beware of, nodes, offers. */
function getWorld(c) {
  const { V } = c, all = Array.from({ length: GAME.grid ** 2 }, (_, p) => V.plot(p)), o = c.p === null ? null : V.origin(c.p), { far, most, near } = GAME.defence;
  const lands = all.map((p) => {
    const at = V.origin(p.id), e = { id: p.id, owner: playerText(p.ownerName, T.player), name: playerText(p.name, T.land), era: p.era, truce: p.truce, origin: at, parts: p.parts.length, stations: p.stations.length }; if (!p.ownerId || p.id === c.p) return e;
    const x = at.x + p.stockpile.x, z = at.z + p.stockpile.z, round = [];
    for (const q of p.parts) { if (!(q.y < PART.SOLID_MAX_Y && q.y + q.sy > PART.SOLID_MIN_Y)) continue; const d = apart(at.x + q.x - x, at.z + q.z - z) - Math.max(q.sx, q.sz) / 2; if (d <= far) round.push({ d, v: { kind: 'part', id: q.id, plot_id: p.id, shape: q.shape, material: q.material, x: r1(at.x + q.x), z: r1(at.z + q.z), sx: q.sx, sz: q.sz, rot: q.rot, gate: q.gate, hp: Math.ceil(q.hp), maxHp: q.maxHp } }); }
    for (const s of p.stations) { const d = apart(at.x + s.x - x, at.z + s.z - z); if (d <= far + 2) round.push({ d, v: { kind: 'station', id: s.id, plot_id: p.id, type: s.type, x: r1(at.x + s.x), z: r1(at.z + s.z), hp: Math.ceil(s.hp) } }); }
    round.sort((a, b) => a.d - b.d); return { ...e, stockpile_world: { x: r1(x), z: r1(z) }, defences: round.slice(0, most).map((n) => n.v), ...(round.length > most ? { defences_truncated: round.length - most } : {}) };
  });
  const beside = (v, from) => v >= from - near && v <= from + L + near, units = o === null ? [] : [...V.owners.keys()].filter((p) => p !== c.p).flatMap((p) => V.units(p)).filter((u) => beside(u.x, o.x) && beside(u.z, o.z));
  return {
    you: { plotId: c.p }, lands,
    foreign_units_near_you: units.map((u) => ({ kind: 'unit', id: u.id, unit_kind: u.kind, plot_id: u.plotId, owner: playerText(all[u.plotId].ownerName, T.player), x: r1(u.x), z: r1(u.z), hp: u.hp, maxHp: u.maxHp, weapon: u.weapon, state: u.state, on_your_land: plotAt(u.x, u.z) === c.p })),
    nodes: all.flatMap((p) => [...V.nodes(p.id).values()]).filter((n) => n.plotId === null && n.amount > 0).map((n) => ({ id: n.id, type: n.type, x: r1(n.x), z: r1(n.z), amount: n.amount })), offers: V.offers().map(offerView),
  };
}

const HUNGRY = { hunger: 'hungry', thirst: 'thirsty', energy: 'tired' }, FOOD_A_MINUTE = (NEEDS.hunger.decayPerS * NEEDS.WORK_MULT * 60) / NEEDS.hunger.perFood, SOFTER = Math.round((NEEDS.energy.bedRecoverPerS / NEEDS.energy.groundRecoverPerS) * 10) / 10;
/** Water, food, beds and what is wrong, in plain words (sim/tools.js needsReport). */
function needsOf(c, plot, units, stock, room) {
  const { V } = c, o = V.origin(c.p), nodes = [...V.nodes(c.p).values()].filter((n) => n.plotId === c.p), sp = { x: o.x + plot.stockpile.x, z: o.z + plot.stockpile.z };
  const water = [...nodes.filter((n) => NODES[n.type].water).map((n) => ({ kind: 'pond', id: n.id, x: r1(n.x - o.x), z: r1(n.z - o.z) })), ...plot.stations.filter((s) => STATIONS[s.type].water).map((s) => ({ kind: s.type, id: s.id, x: s.x, z: s.z }))];
  let wild = null;
  for (let p = 0; p < GAME.grid ** 2; p++) for (const n of V.nodes(p).values()) if (NODES[n.type].water && (n.plotId === null || n.plotId === GAME.crater)) { const d = apart(n.x - sp.x, n.z - sp.z); if (!wild || d < wild.distance_from_stockpile) wild = { id: n.id, world_x: r1(n.x), world_z: r1(n.z), distance_from_stockpile: r1(d) }; }
  const bushes = nodes.filter((n) => NODES[n.type].gives === 'food'), eaters = units.filter((u) => NEED_KINDS[u.kind].includes('hunger')), sleepers = units.filter((u) => NEED_KINDS[u.kind].includes('energy')), beds = plot.stations.filter((s) => s.type === 'bed').length, food = stock.food || 0, problems = [], advice = [];
  const free = room.cap - room.used, noRoom = free < UNITS.settler.carry, full = noRoom ? `the stockpile is ${free <= 0 ? 'full' : 'nearly full'} (${room.used} of ${room.cap})` : '', makeRoom = 'make room first (craft or build with what is in stock, build a crate, or trade materials away) and stop gathering materials the land does not need now';
  if (!food) problems.push(`no food in stock: hungry units cannot eat and will starve. Gather from fruit bushes (order gather on a bush)${bushes.length ? '' : ' after planting some with plant_bush'} or trade for food${noRoom ? `; ${full}, so no food can come in: ${makeRoom}` : ''}`);
  else if (food < eaters.length * 3) problems.push(`food is low (${food} in stock for ${eaters.length} units that eat): gather more from fruit bushes`);
  if (food && noRoom && eaters.length) { const min = Math.floor(food / (eaters.length * FOOD_A_MINUTE)); if (min < GAME.foodWarn) problems.push(`${full} while food runs low: ${food} food lasts about ${min} min for ${eaters.length} unit${eaters.length === 1 ? '' : 's'} that eat, and gatherers cannot bring more in. Before anyone starves, ${makeRoom}`); }
  if (!bushes.length) problems.push(`no fruit bushes on the land: food cannot be renewed. plant_bush (cost ${bagText(START.PLANT_BUSH_COST)})`);
  if (!water.length) problems.push(`no water source on the land: thirsty settlers must walk to the nearest wild pond${wild ? ` (world ${wild.world_x}, ${wild.world_z}, ${wild.distance_from_stockpile} from your stockpile)` : ''} and guard dogs cannot drink at all. Build a well (cost ${bagText(STATIONS.well.cost)})`);
  if (sleepers.length > beds) advice.push(`${sleepers.length} settlers and ${beds} bed${beds === 1 ? '' : 's'}: a settler without a free bed sleeps on the ground and rests ${SOFTER}x slower. Build beds (cost ${bagText(STATIONS.bed.cost)})`);
  for (const u of units) {
    const nd = u.needs, who = `${u.name} (${u.id})`, low = Object.keys(nd).filter((k) => nd[k] > 0 && nd[k] < NEEDS.LOW_AT);
    if (nd.hunger <= 0) problems.push(`${who} is starving and losing health`); if (nd.thirst <= 0) problems.push(`${who} is dying of thirst and losing health`); if (nd.energy <= 0) problems.push(`${who} collapsed from exhaustion`);
    if (low.length) problems.push(`${who} is very ${low.map((k) => HUNGRY[k]).join(' and ')}: slower until it recovers`);
    if (plotAt(u.x, u.z) !== c.p && Object.keys(nd).some((k) => nd[k] <= NEEDS[k].seekAt)) problems.push(`${who} is away from the land with a low need: order it home if it is far from water and food`);
  }
  return { problems, needs: { water_sources: water, nearest_wild_pond: wild, food_in_stock: food, fruit_bushes: bushes.map((n) => { const s = V.regrows(c.p, n.id); return { id: n.id, x: r1(n.x - o.x), z: r1(n.z - o.z), amount: n.amount, max: n.max, ...(s === null ? {} : { regrows_in_s: s }) }; }), beds, advice } };
}

function getLand(c, { include_parts } = {}) {
  const { V } = c, plot = V.plot(c.p), land = V.land(c.p, c.stats), o = V.origin(c.p), units = V.units(c.p), settlers = units.filter((u) => u.kind === 'settler').length, { problems, needs } = needsOf(c, plot, units, land.stock, land);
  const nodes = [...V.nodes(c.p).values()].filter((n) => n.plotId === c.p).map((n) => { const d = NODES[n.type]; return { id: n.id, type: n.type, gives: d.gives, x: r1(n.x - o.x), z: r1(n.z - o.z), amount: n.amount, max: n.max, ...((d.tool || 0) > land.toolTier ? { needs_tool_tier: d.tool } : {}), ...(d.water ? { water: true } : {}) }; });
  return {
    land: { id: plot.id, name: plot.name, description: plot.description, color: plot.color, era: plot.era, truce: plot.truce, origin_world: o, size: L, stockpile: plot.stockpile }, stock: land.stock, used: land.used, cap: land.cap, escrow: land.escrow, tool_tier: land.toolTier, housing: land.housing,
    units: units.map((u) => ({ id: u.id, kind: u.kind, name: u.name, x: r1(u.x - o.x), z: r1(u.z - o.z), hp: u.hp, maxHp: u.maxHp, weapon: u.weapon, carry: u.carry, order: u.order, state: u.state, needs: u.needs })), unit_count: units.length, unit_max: UNITS.MAX_PER_LAND, stations: plot.stations, nodes,
    part_count: plot.parts.length, part_max: PART.MAX_PER_PLOT, blueprints: land.blueprints.map(paperView), stats: land.stats, ...analyze(land.stock, plot.stations, units, land.housing), housing_info: `settlers ${settlers}/${land.housing}`, problems, needs, ...(include_parts ? { parts: plot.parts } : {}),
  };
}

const order = (o) => (o.type === 'gather' ? { type: o.type, nodeId: o.node_id } : o.type === 'raid' ? { type: o.type, plotId: o.plot_id } : o.type === 'attack' ? { type: o.type, target: { kind: o.target.kind, id: o.target.id, ...(o.target.plot_id !== undefined ? { plotId: o.target.plot_id } : {}) } } : o);
const same = (v) => v, has = (v) => v !== undefined && v !== null;
/** The five that read, which a land that has not begun may call too; and the three of them that say nothing of the caller's land, which who holds none may. */
const READS = {
  get_land: getLand, get_rules: () => ({ rules: RULES, notes: NOTES }), get_world: getWorld, market_list: (c) => ({ offers: c.V.offers().map(offerView) }),
  // (as the game lists them, which names who holds them too)
  list_blueprints: (c) => c.V.land(c.p, c.stats).blueprints.map(({ id, name, author, partCount, cost }) => paperView({ id, name, author, ownerId: c.who, partCount, cost })),
};
const ANYBODY = ['get_rules', 'get_world', 'market_list'];
/** The others: (c, args) -> [what of orders.js, its arguments, what makes the answer]. */
const DOES = {
  place_parts: ({ parts, dry_run }) => ['placeParts', [{ parts: Array.isArray(parts) ? parts.map((p) => Object.fromEntries(Object.entries(p ?? {}).filter(([, v]) => v !== undefined))) : parts, dryRun: !!dry_run }]],
  remove_parts: ({ ids, box }) => { if (!ids && !box) no('Give ids and/or box'); if (box && !isObj(box)) no('box must be {x1, z1, x2, z2, y1?, y2?}'); return ['removeParts', [{ ...(ids ? { ids } : {}), ...(box ? { box } : {}) }]]; },
  build_station: (a) => ['buildStation', [a]], remove_station: (a) => ['removeStation', [a.station_id]], craft: (a) => ['craft', [a.recipe, a.times ?? 1]], recruit: ({ kind, x, z }) => ['recruit', [kind, has(x) && has(z) ? { x, z } : {}]],
  dismiss_unit: (a) => ['dismiss', [a.unit_id]], equip_unit: (a) => ['equip', [a.unit_id, a.weapon]],
  order_units: (a) => { if (!isObj(a.order)) no('order must be an object such as {type: "idle"}'); if (a.order.type === 'attack' && !isObj(a.order.target)) no('attack needs target: {kind, id, plot_id?}'); return ['orderUnits', [a.unit_ids, order(a.order)]]; },
  plant_tree: (a) => ['plant', ['tree', a]], plant_bush: (a) => ['plant', ['bush', a]], remove_node: (a) => ['removeNode', [a.node_id]], set_land_info: (a) => ['setLandInfo', [a], strip], save_blueprint: (a) => ['saveBlueprint', [a.name, a.part_ids ?? null], paperView],
  place_blueprint: (a) => ['placeBlueprint', [a.blueprint_id, { x: a.x, z: a.z, rot: a.rot ?? 0, dryRun: !!a.dry_run }]],
  market_offer: (a) => ['createOffer', [{ give: a.give ?? {}, want: a.want ?? {}, ...(a.to ? { to: a.to } : {}) }], offerView], market_accept: (a) => ['acceptOffer', [a.offer_id], offerView], market_cancel: (a) => ['cancelOffer', [a.offer_id], offerView],
};
export function callTool(c, name, args) {
  if (typeof name !== 'string' || !(Object.hasOwn(READS, name) || Object.hasOwn(DOES, name))) no(`Unknown tool ${JSON.stringify(typeof name === 'string' ? name.slice(0, 40) : name)}`);
  if (args === undefined || args === null) args = {}; if (!isObj(args)) no('Tool arguments must be an object');
  if (Object.hasOwn(READS, name)) { if (c.p === null && !ANYBODY.includes(name)) ready(c); return { answer: READS[name](c, args) }; }
  ready(c); const [what, of, view = same] = DOES[name](args), r = act(c, what, of); return r.job ? { job: r.job, view } : { answer: view(r.answer) };
}
