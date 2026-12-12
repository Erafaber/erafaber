import { McpServer } from '@modelcontextprotocol/server';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import * as z from 'zod/v4';
import { CONFIG, plotOrigin, plotAt } from './config.js';
import {
  RULES, MATERIALS, PART_MATERIALS, SHAPES, PART, MAX_TOP, NODES, STATIONS, RECIPES, UNITS, START, WEAPONS, NEEDS, NEED_KINDS,
  bagMissing, bagText, bagTotal, toolTier, storageCap,
} from './rules.js';
import { isSolidPart, STOCKPILE_MOVE } from './world.js';
import { isWaterNode, isPublicWater, ORDER_HOLD_S } from './needs.js';

const GAME = 'Mundo IA';   // working title, kept in one constant
const S = CONFIG.PLOT_SIZE;
const MAX_ITEM = 100000;

const ITEM_IDS = Object.keys(MATERIALS);
const SHAPE_IDS = Object.keys(SHAPES);
const STATION_IDS = Object.keys(STATIONS);
const RECIPE_IDS = Object.keys(RECIPES);
const NODE_IDS = Object.keys(NODES);

const BED_SPEEDUP = Math.round((NEEDS.energy.bedRecoverPerS / NEEDS.energy.groundRecoverPerS) * 10) / 10;

const INSTRUCTIONS = `You are the land manager AI of one human player in "${GAME}", a browser top-down strategy game. The player controls a LAND (a fixed ${S}x${S} plot), not a character. You are the player's builder, quartermaster and trader: you design and build structures out of free-form parts, run the economy, command settlers and trade, while the human watches and decides what they want. Other players' AIs do the same on their own lands. You can only act on YOUR land (plus reading the public world and the market).

START: always call get_land first (state, stock, what can be crafted/built right now and what is missing) and get_rules once (all numbers: costs, recipes, shapes, strengths). Then act, and report to the human in plain language what you did and what they should do next.

COORDINATES: tools that edit the land use LOCAL coordinates: x and z from 0 to ${S}, origin at the land's corner, y is up (0 = ground). Defaults: stockpile at (12,12). Units, nodes in get_world and orders use WORLD coordinates (x,z 0..${CONFIG.GRID * S + (CONFIG.GRID + 1) * CONFIG.WILD}); get_land shows your own nodes and units in local coordinates and tells you the land origin so you can convert (world = local + origin). order_units takes world coordinates.

PARTS (no blocks): a part is {shape, material, x, y, z, sx, sy, sz, rot, gate?, color?}. shapes: ${SHAPE_IDS.join(', ')}. materials: ${PART_MATERIALS.join(', ')}. (x,y,z) is the bottom-centre of the bounding box, sx/sy/sz its size (${PART.MIN_SIZE}..${PART.MAX_SIZE}), rot the yaw in degrees. Placement is atomic: if one part is invalid or unaffordable the whole call fails and nothing is placed (up to ${PART.MAX_PER_CALL} parts per call, ${PART.MAX_PER_PLOT} per land).
COST: every part costs real materials from the stockpile, proportional to VOLUME (about ${PART.UNITS_PER_M3} units per cubic unit, times the shape's fill). So build THIN walls (0.3-0.5 thick), hollow rooms, and few big parts instead of many small ones. A solid 4x3x4 block is hugely more expensive than four thin walls and a roof. Removing a part refunds ${PART.REFUND * 100}%. Always price a design first with place_parts dry_run=true: it returns the exact cost and what is missing without changing anything.
SUPPORT AND HEIGHT: a part must lie fully inside the land, rest on the ground (y <= 0.05) or on top of another part (its y within ${PART.SUPPORT_GAP} of the top of a part whose footprint it overlaps; earlier parts of the same call count). Only flat tops (box, cylinder) hold a part anywhere over them: a wedge holds only along its high edge, and a cone, pyramid or sphere only a part centred on its tip. Each material has a maximum top height y+sy (${Object.entries(MAX_TOP).map(([k, v]) => `${k} ${v}`).join(', ')}): tall buildings need stronger materials. If you remove or lose a part, whatever rested only on it collapses. A part blocks units and shots only if it overlaps heights 0.25..1.6, so floors and roofs above that do not block, and walls do.
GATES: a part with gate=true is a door: your own units walk through it, everyone else is blocked. Every enclosed area that your settlers must use needs a gate (make it a thin part at least 1.5 wide and 1.8 tall). NEVER wall in the stockpile (default 12,12) or your own settlers without a gate: they could not deliver goods or leave. Keep trees, rocks and stations in mind: they also block movement and compete for the same small ground.

ECONOMY AND PROGRESSION: there are no levels. What the land can do depends only on what exists on it. Settlers gather from nodes (trees, rocks, bushes, reeds, clay, sand; coal and iron veins need tools; gold and crystal need iron tools and live in the central crater and wild strips). Order them with order_units {type:'gather', node_id}. Chain: hand-made stone tools -> workbench (planks, rope, bow) -> kiln (bricks, charcoal) -> furnace (glass, iron, coins) -> iron tools. Tools and weapons are items in the stockpile: all settlers use the best tool in stock. The stockpile has a total capacity (crates raise it); deliveries that do not fit stay in the settlers' hands. get_land lists exactly what you can craft now and what is missing for the rest. If materials are missing, do not guess: tell the human what is missing and order settlers to gather it (or trade for it on the market). Plant trees (plant_tree) if wood runs short; remove_node frees ground.
NEEDS (hunger, thirst, tiredness): settlers get hungry, thirsty and tired; guard dogs get hungry and thirsty; ballistas need nothing. Needs drop faster while units work. Units look after themselves (no order needed): when a need gets low they stop, eat food from the stockpile, drink at a pond or well, or sleep (in a free bed, ${BED_SPEEDUP}x faster than on the ground by the stockpile), then resume the same order. Low needs make units slow; at 0 hunger or thirst they lose health and DIE; at 0 energy they collapse asleep wherever they are. So, as the land manager: 1) keep food in stock: gather from fruit bushes and plant more with plant_bush (cost ${bagText(START.PLANT_BUSH_COST)}); recruiting costs food too; 2) keep a water source on the land: it starts with a pond, which can only be removed once the land has a well; 3) build beds (one settler per bed) so settlers rest faster; 4) do not send thirsty, hungry or tired units on long expeditions or raids: away from the land they only turn back when a need is very low, and foreign lands' water is never used (wild and crater ponds are). get_land shows every unit's needs and a "problems" list: act on it and tell the human.
UNITS: settlers need housing (a free bed or the base housing) and food to recruit. Equip a settler with a bow or crossbow from stock to make it a soldier; dogs guard the land; ballistas never move. Orders: idle, move, gather, guard, attack, raid, home. Armed idle settlers, dogs and ballistas defend your land automatically. Death is permanent.
LANDS AT WAR: a raid walks to another land's stockpile and steals up to what the unit carries (goods escrowed in that land's market offers included); walls block it (attack a part to break through). get_world lists, for every other land, its stockpile in world coordinates and the solid parts and stations around it (ids, positions, hp) to use as attack targets, plus the foreign units on or near your land. A land whose owner has been offline for a minute is in truce (cannot be hurt or raided). Do not start wars the human did not ask for.
TRADE: anything can be traded (materials, tools, weapons, coins, blueprints). market_offer escrows what you give; market_accept swaps atomically. save_blueprint stores a design (parts relative to their bounding corner) and place_blueprint reuses it (costs materials like any parts); list_blueprints shows yours.

WORKFLOW: 1) get_land, get_rules. 2) Decide with the human what to build; use dry_run to price it. 3) Build in a few big calls (place_parts takes many parts). 4) Check get_land again. 5) Errors come back as tool errors with the exact reason or missing materials: read them, fix the input and retry. You are limited to a few requests per second.`;

// ---------- schemas ----------

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'color must look like #aa33cc');
const coord = z.number().min(0).max(S);
const pos = z.number().min(-1000).max(1000);
const item = z.enum(ITEM_IDS);
const bag = (label) => z.partialRecord(item, z.number().int().min(1).max(MAX_ITEM)).describe(label);
const size = z.number().min(PART.MIN_SIZE).max(PART.MAX_SIZE);
const id = z.string().min(1).max(64);

const partShape = {
  shape: z.enum(SHAPE_IDS).describe('box, cylinder (axis y), cone (tip up), sphere, wedge (ramp: full height at -z edge), pyramid'),
  material: z.enum(PART_MATERIALS),
  x: coord.describe(`Local x of the bounding box bottom-centre (0..${S})`),
  y: z.number().min(0).max(30).describe('Local y of the bottom (0 = ground)'),
  z: coord.describe(`Local z of the bounding box bottom-centre (0..${S})`),
  sx: size, sy: size, sz: size,
  rot: z.number().min(-360).max(360).optional().describe('Yaw in degrees (default 0)'),
  gate: z.boolean().optional().describe('A door: your own units pass, others are blocked'),
  color: hex.nullable().optional().describe('Optional paint (free)'),
};
const partSchema = z.strictObject(partShape);

const targetSchema = z.strictObject({
  kind: z.enum(['unit', 'part', 'station']),
  id,
  plot_id: z.number().int().min(0).max(CONFIG.GRID * CONFIG.GRID - 1).optional().describe('Land that owns the part/station'),
});
const orderSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('idle') }),
  z.strictObject({ type: z.literal('home') }).describe('go home and idle'),
  z.strictObject({ type: z.literal('move'), x: pos, z: pos }).describe('WORLD coordinates'),
  z.strictObject({ type: z.literal('guard'), x: pos, z: pos }).describe('WORLD coordinates'),
  z.strictObject({ type: z.literal('gather'), node_id: id }).describe('node id from get_land or get_world; any node in the world works except ponds (water is drunk, not gathered)'),
  z.strictObject({ type: z.literal('attack'), target: targetSchema }),
  z.strictObject({ type: z.literal('raid'), plot_id: z.number().int().min(0).max(CONFIG.GRID * CONFIG.GRID - 1) }).describe('steal from that land\'s stockpile'),
]);

function toWorldOrder(o) {
  switch (o.type) {
    case 'gather': return { type: 'gather', nodeId: o.node_id };
    case 'raid': return { type: 'raid', plotId: o.plot_id };
    case 'attack': {
      const t = { kind: o.target.kind, id: o.target.id };
      if (o.target.plot_id !== undefined) t.plotId = o.target.plot_id;
      return { type: 'attack', target: t };
    }
    default: return o;
  }
}

// ---------- helpers ----------

const text = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj) }] });
const fail = (msg) => ({ isError: true, content: [{ type: 'text', text: String(msg) }] });
const r1 = (n) => Math.round(n * 10) / 10;

function strip(plot) {
  const { parts, ...rest } = plot;
  return { ...rest, partCount: parts?.length ?? 0 };
}

function cleanPart(p) {
  const o = { ...p };
  if (o.rot === undefined) o.rot = 0;
  if (o.gate === undefined) o.gate = false;
  if (o.color === undefined) o.color = null;
  return o;
}

function stationDefs() {
  return Object.fromEntries(Object.entries(STATIONS).map(([k, s]) => [k, { size: s.size, max: s.max, cost: s.cost }]));
}

/** What the land can craft/build/recruit right now and what is missing, derived from RULES. */
export function analyze(stock, stations, units, housing) {
  const have = new Set(stations.map((s) => s.type));
  const canCraft = [], cannotCraft = [];
  for (const [name, r] of Object.entries(RECIPES)) {
    const missing = bagMissing(stock, r.in);
    const needsStation = r.station && !have.has(r.station) ? r.station : null;
    if (!needsStation && !Object.keys(missing).length) {
      let times = Infinity;
      for (const k in r.in) times = Math.min(times, Math.floor((stock[k] || 0) / r.in[k]));
      canCraft.push({ recipe: name, in: r.in, out: r.out, max_times: times });
    } else {
      const e = { recipe: name, in: r.in, out: r.out };
      if (needsStation) e.needs_station = needsStation;
      if (Object.keys(missing).length) e.missing = missing;
      cannotCraft.push(e);
    }
  }
  const canBuild = [], cannotBuild = [];
  for (const [type, s] of Object.entries(STATIONS)) {
    const count = stations.filter((x) => x.type === type).length;
    const missing = bagMissing(stock, s.cost);
    const e = { type, cost: s.cost, size: s.size, have: count, max: s.max };
    if (count >= s.max) { e.blocked = 'at max'; cannotBuild.push(e); }
    else if (Object.keys(missing).length) { e.missing = missing; cannotBuild.push(e); }
    else canBuild.push(e);
  }
  const count = units.filter((u) => u.kind === 'settler').length;
  const total = units.length;
  const recruit = {};
  for (const kind of ['settler', 'animal', 'ballista']) {
    const missing = bagMissing(stock, UNITS[kind].cost);
    const why = [];
    if (total >= UNITS.MAX_PER_LAND) why.push(`land is at the unit limit (${UNITS.MAX_PER_LAND})`);
    if (kind === 'settler' && count >= housing) why.push(`no free housing (${count}/${housing}); build a bed`);
    recruit[kind] = { cost: UNITS[kind].cost, can_now: !why.length && !Object.keys(missing).length };
    if (Object.keys(missing).length) recruit[kind].missing = missing;
    if (why.length) recruit[kind].blocked = why;
  }
  return { can_craft_now: canCraft, cannot_craft_yet: cannotCraft, can_build_now: canBuild, cannot_build_yet: cannotBuild, recruit };
}

const DEFENCE_R = 8;        // get_world: parts/stations within this distance of a stockpile
const DEFENCE_MAX = 40;     // ... at most this many per land (nearest first)
const NEAR_LAND = 12;       // get_world: foreign units within this distance of your land

/** get_world payload (exported for tests). World coordinates throughout. */
export function worldOverview(world, player) {
  const st = world.staticState();
  const mine = player.plotId;
  const lands = st.plots.map((p) => {
    const o = plotOrigin(p.id);
    const e = { id: p.id, owner: p.ownerName ?? null, name: p.name, era: p.era, truce: !!p.truce,
      origin: o, parts: p.parts?.length ?? 0, stations: p.stations?.length ?? 0 };
    if (!p.ownerId || p.id === mine) return e;
    const sp = { x: o.x + p.stockpile.x, z: o.z + p.stockpile.z };
    e.stockpile_world = { x: r1(sp.x), z: r1(sp.z) };
    const near = [];
    for (const q of p.parts || []) {
      if (!isSolidPart(q)) continue;
      const d = Math.hypot(o.x + q.x - sp.x, o.z + q.z - sp.z) - Math.max(q.sx, q.sz) / 2;
      if (d <= DEFENCE_R) near.push({ d, v: { kind: 'part', id: q.id, plot_id: p.id, shape: q.shape, material: q.material, x: r1(o.x + q.x), z: r1(o.z + q.z),
        sx: q.sx, sz: q.sz, rot: q.rot, gate: !!q.gate, hp: Math.ceil(q.hp), maxHp: q.maxHp } });
    }
    for (const s of p.stations || []) {
      const d = Math.hypot(o.x + s.x - sp.x, o.z + s.z - sp.z);
      if (d <= DEFENCE_R + 2) near.push({ d, v: { kind: 'station', id: s.id, plot_id: p.id, type: s.type, x: r1(o.x + s.x), z: r1(o.z + s.z), hp: Math.ceil(s.hp) } });
    }
    near.sort((a, b) => a.d - b.d);
    e.defences = near.slice(0, DEFENCE_MAX).map((n) => n.v);
    if (near.length > DEFENCE_MAX) e.defences_truncated = near.length - DEFENCE_MAX;
    return e;
  });
  const o = plotOrigin(mine);
  const S2 = S + NEAR_LAND;
  const foreign = world.dynamicState().units.filter((u) => u.plotId !== mine
    && u.x >= o.x - NEAR_LAND && u.x <= o.x + S2 && u.z >= o.z - NEAR_LAND && u.z <= o.z + S2)
    .map((u) => ({ kind: 'unit', id: u.id, unit_kind: u.kind, plot_id: u.plotId, owner: st.plots[u.plotId]?.ownerName ?? null,
      x: r1(u.x), z: r1(u.z), hp: u.hp, maxHp: u.maxHp, weapon: u.weapon ?? null, state: u.state, on_your_land: plotAt(u.x, u.z) === mine }));
  return {
    you: { plotId: mine },
    lands,
    foreign_units_near_you: foreign,
    nodes: st.nodes.filter((n) => (n.plotId === null || n.plotId === undefined) && n.amount > 0)
      .map((n) => ({ id: n.id, type: n.type, x: r1(n.x), z: r1(n.z), amount: n.amount })),
    offers: world.market.listOffers(),
  };
}

const unitView = (u, o) => ({
  id: u.id, kind: u.kind, name: u.name, x: r1(u.x - o.x), z: r1(u.z - o.z), hp: Math.round(u.hp), maxHp: u.maxHp,
  weapon: u.weapon ?? null, carry: u.carry, order: u.order, state: u.state, needs: u.needs ?? {},
});

const NEED_WORDS = { hunger: 'hungry', thirst: 'thirsty', energy: 'tired' };

/** get_land "needs" block: water sources, food, beds and plain-language problems (exported for tests). */
export function needsReport(world, plot, units, stock) {
  const o = plotOrigin(plot.id);
  const water = [];
  for (const n of world.nodes.values()) if (n.plotId === plot.id && isWaterNode(n)) water.push({ kind: 'pond', id: n.id, x: r1(n.x - o.x), z: r1(n.z - o.z) });
  for (const st of plot.stations) if (STATIONS[st.type]?.water) water.push({ kind: st.type, id: st.id, x: st.x, z: st.z });
  const sp = { x: o.x + plot.stockpile.x, z: o.z + plot.stockpile.z };
  let wild = null;
  for (const n of world.nodes.values()) {
    if (!isPublicWater(n)) continue;
    const d = Math.hypot(n.x - sp.x, n.z - sp.z);
    if (!wild || d < wild.distance_from_stockpile) wild = { id: n.id, world_x: r1(n.x), world_z: r1(n.z), distance_from_stockpile: r1(d) };
  }
  const bushes = [...world.nodes.values()].filter((n) => n.plotId === plot.id && NODES[n.type]?.gives === 'food');
  const own = units.filter((u) => u.plotId === plot.id);
  const eaters = own.filter((u) => (NEED_KINDS[u.kind] || []).includes('hunger'));
  const sleepers = own.filter((u) => (NEED_KINDS[u.kind] || []).includes('energy'));
  const beds = plot.stations.filter((s) => s.type === 'bed').length;
  const food = stock.food || 0;
  const problems = [], advice = [];
  if (!food) problems.push(`no food in stock: hungry units cannot eat and will starve. Gather from fruit bushes (order gather on a bush)${bushes.length ? '' : ' after planting some with plant_bush'} or trade for food`);
  else if (food < eaters.length * 3) problems.push(`food is low (${food} in stock for ${eaters.length} units that eat): gather more from fruit bushes`);
  if (!bushes.length) problems.push(`no fruit bushes on the land: food cannot be renewed. plant_bush (cost ${bagText(START.PLANT_BUSH_COST)})`);
  if (!water.length) problems.push(`no water source on the land: thirsty settlers must walk to the nearest wild pond${wild ? ` (world ${wild.world_x}, ${wild.world_z}, ${wild.distance_from_stockpile} from your stockpile)` : ''} and guard dogs cannot drink at all. Build a well (cost ${bagText(STATIONS.well.cost)})`);
  if (sleepers.length > beds) advice.push(`${sleepers.length} settlers and ${beds} bed${beds === 1 ? '' : 's'}: a settler without a free bed sleeps on the ground and rests ${BED_SPEEDUP}x slower. Build beds (cost ${bagText(STATIONS.bed.cost)})`);
  for (const u of own) {
    const nd = u.needs || {};
    if (nd.hunger <= 0) problems.push(`${u.name} (${u.id}) is starving and losing health`);
    if (nd.thirst <= 0) problems.push(`${u.name} (${u.id}) is dying of thirst and losing health`);
    if (nd.energy <= 0) problems.push(`${u.name} (${u.id}) collapsed from exhaustion`);
    const low = Object.keys(nd).filter((k) => nd[k] > 0 && nd[k] < NEEDS.LOW_AT);
    if (low.length) problems.push(`${u.name} (${u.id}) is very ${low.map((k) => NEED_WORDS[k]).join(' and ')}: slower until it recovers`);
    if (plotAt(u.x, u.z) !== plot.id && Object.keys(nd).some((k) => nd[k] <= NEEDS[k].seekAt)) {
      problems.push(`${u.name} (${u.id}) is away from the land with a low need: order it home if it is far from water and food`);
    }
  }
  return {
    water_sources: water,
    nearest_wild_pond: wild,
    food_in_stock: food,
    fruit_bushes: bushes.map((n) => ({ id: n.id, x: r1(n.x - o.x), z: r1(n.z - o.z), amount: n.amount, max: n.max })),
    beds,
    advice,
    problems,
  };
}

function buildServer(world, player) {
  const server = new McpServer({ name: 'mundo-ia', version: '2.0.0' }, { instructions: INSTRUCTIONS });
  const pid = player.id;
  const tool = (name, description, shape, fn) => {
    // strictObject: unknown fields (e.g. plotId) are validation errors
    server.registerTool(name, { description, inputSchema: z.strictObject(shape) }, async (args) => {
      try { world.touch(pid); return text(await fn(args ?? {})); } catch (e) { return fail(e?.message || e); }
    });
  };

  tool('get_land',
    'Full state of YOUR land: stock and capacity, tool tier, housing, units with orders and needs (hunger, thirst, energy: 100 = fine, 0 = empty), stations, your nodes, water sources and food (needs), a "problems" list (no food in stock, no water source, starving units...), part count, blueprints, stats, and a derived list of what can be crafted/built/recruited right now and exactly what is missing for the rest. Call this first and after every batch of changes. include_parts=true also lists every part (can be large). Coordinates are local to the land.',
    { include_parts: z.boolean().optional() },
    ({ include_parts }) => {
      const plot = world.getPlot(player.plotId);
      const land = world.landState(pid);
      const o = plotOrigin(plot.id);
      const st = world.staticState();
      const tier = land.toolTier ?? toolTier(land.stock);
      const units = world.dynamicState().units.filter((u) => u.plotId === plot.id || u.ownerId === pid);
      const nodes = st.nodes.filter((n) => n.plotId === plot.id).map((n) => {
        const d = NODES[n.type] || {};
        const e = { id: n.id, type: n.type, gives: d.gives, x: r1(n.x - o.x), z: r1(n.z - o.z), amount: n.amount, max: n.max };
        if ((d.tool || 0) > tier) e.needs_tool_tier = d.tool;
        if (d.water) e.water = true;   // a pond: units drink here; it cannot be gathered
        return e;
      });
      const out = {
        land: { id: plot.id, name: plot.name, description: plot.description, color: plot.color, era: plot.era, truce: plot.truce,
          origin_world: o, size: S, stockpile: plot.stockpile },
        stock: land.stock, used: land.used ?? bagTotal(land.stock), cap: land.cap ?? storageCap(plot.stations),
        escrow: land.escrow ?? {},
        tool_tier: tier, housing: land.housing,
        units: units.map((u) => unitView(u, o)), unit_count: units.length, unit_max: UNITS.MAX_PER_LAND,
        stations: plot.stations, nodes,
        part_count: plot.parts.length, part_max: PART.MAX_PER_PLOT,
        blueprints: land.blueprints, stats: land.stats,
        ...analyze(land.stock, plot.stations, units, land.housing ?? UNITS.BASE_HOUSING),
      };
      out.housing_info = `settlers ${units.filter((u) => u.kind === 'settler').length}/${land.housing}`;
      // needs: 100 = satisfied, 0 = empty (see get_rules notes.needs)
      const report = needsReport(world, plot, units, land.stock);
      out.problems = report.problems;
      delete report.problems;
      out.needs = report;
      if (include_parts) out.parts = plot.parts;
      return out;
    });

  tool('get_rules',
    'All game rules as data (RULES: materials, shapes, part limits, strengths, max heights, nodes, stations, recipes, units, weapons) plus short explanations. Call once at the start.',
    {},
    () => ({
      rules: RULES,
      notes: {
        coordinates: `Land editing uses local coordinates 0..${S}; units/nodes/orders use world coordinates. world = local + land.origin_world.`,
        part_cost: `cost = max(1, ceil(sx*sy*sz*SHAPES[shape].fill*${PART.UNITS_PER_M3})) units of the part's material. HP = STRENGTH[material] * max(cost, ceil(largest face area * sqrt(thickness * ${PART.HP_MIN_THICKNESS}) * fill * ${PART.UNITS_PER_M3})): thin walls are cheap and not paper, but thicker walls are clearly stronger (a 0.1 wall has about half the HP of a 0.5 wall). Refund ${PART.REFUND * 100}% on removal.`,
        support: `y <= 0.05, or y within ${PART.SUPPORT_GAP} of the top of an overlapping part. Box and cylinder tops hold anything over them; a wedge holds only along its high edge; the top of a cone, pyramid or sphere is a point, so a part resting on it must be centred on it. y+sy must be <= MAX_TOP[material].`,
        solid: `A part blocks units/shots only if its span overlaps (${PART.SOLID_MIN_Y}, ${PART.SOLID_MAX_Y}).`,
        harvest: 'A settler takes 1 unit every HARVEST.intervalS(toolTier, node.tool) seconds; the land needs toolTier >= node.tool. Depleted nodes regrow.',
        tools: 'Tools (stone_tools, iron_tools) are items in the stockpile; the best one counts. Weapons (bow, crossbow) are items equipped onto a settler.',
        housing: `A settler needs housing: count < ${UNITS.BASE_HOUSING} + beds. Max ${UNITS.MAX_PER_LAND} units per land.`,
        truce: `A land whose owner was offline for ${RULES.TRUCE.OFFLINE_S}s cannot be damaged or raided.`,
        crafting: 'Instant; needs the station on the land (if any), the inputs in stock and room in the stockpile for the outputs.',
        orders: 'idle, home, move{x,z}, guard{x,z}, gather{node_id} (on an empty fruit bush with none ripe nearby the settler waits by it until it regrows; other emptied nodes end the order), attack{target:{kind,id,plot_id?}}, raid{plot_id}. World coordinates.',
        needs: `NEEDS / NEED_KINDS: settlers have hunger, thirst and energy; guard dogs hunger and thirst; ballistas none. Each goes from 100 (fine) to 0 and drops by decayPerS per second (x${NEEDS.WORK_MULT} while harvesting, hauling or fighting). New units start at ${NEEDS.START}. On its own land a unit looks after a need when it reaches seekAt; away from its land only at abroadAt. It interrupts its order and afterwards resumes the same order. Hunger: walks to the stockpile and eats 1 food every ${NEEDS.hunger.eatS}s (+${NEEDS.hunger.perFood} each) until >= 90; with no food in stock it keeps working hungry. Thirst: walks to the nearest pond or well of its land, or a wild or crater pond, and drinks for ${NEEDS.thirst.drinkS}s (back to 100); foreign lands' water is never used. Energy: sleeps in a free bed (one settler per bed, +${r1(NEEDS.energy.bedRecoverPerS)}/s) or on the ground by the stockpile (+${r1(NEEDS.energy.groundRecoverPerS)}/s) until ${NEEDS.energy.wakeAt}; at 0 it collapses where it stands for ${NEEDS.energy.zeroSleepS}s and can be attacked. Below ${NEEDS.LOW_AT} each low need multiplies speed by ${NEEDS.LOW_SPEED} and work/attack rate by ${NEEDS.LOW_WORK}. At 0 hunger a unit loses ${NEEDS.hunger.zeroDamagePerS} hp/s, at 0 thirst ${NEEDS.thirst.zeroDamagePerS} hp/s, does not heal and can die. A unit with an attack order (or defending itself) finishes the fight first unless hunger or thirst is at 0. A sleeper wakes up when thirst or hunger gets low; your order interrupts eating, drinking or sleeping at once (needs then wait ${ORDER_HOLD_S}s unless one is at 0). Needs are frozen while the land is in truce.`,
        water: 'Every land starts with one pond (node type "pond": walkable, never runs dry, cannot be gathered). A pond can be removed only when the land has a well (station "well", also a water source), and the last well only while the land still has a pond. Wild strips and the crater have ponds too.',
        food: `Food comes from fruit bushes (node "bush"). plant_bush plants one (cost ${bagText(START.PLANT_BUSH_COST)}); it bears fruit after NODES.bush.regrowS seconds.`,
        starting_land: { nodes: START.NODES, stock: START.STOCK, settlers: START.SETTLERS },
        planting: { tree: START.PLANT_TREE_COST, bush: START.PLANT_BUSH_COST },
        weapon_tiers: WEAPONS,
      },
    }));

  tool('get_world',
    'Read-only overview of the world: every land (owner, name, era, truce, part count; for other owned lands also the stockpile and the solid parts and stations around it, with ids and world positions, to use as attack/raid targets), foreign units on or near your land, public nodes in the wild strips and the crater (world coordinates, not depleted), and open market offers.',
    {},
    () => worldOverview(world, player));

  tool('place_parts',
    `Place free-form parts on your land, atomically (all or nothing), up to ${PART.MAX_PER_CALL} per call. Each costs material from the stockpile by volume. dry_run=true prices the design and reports what is missing without changing anything. Returns {placed, cost, missing, ids}. Local coordinates.`,
    { parts: z.array(partSchema).min(1).max(PART.MAX_PER_CALL), dry_run: z.boolean().optional() },
    ({ parts, dry_run }) => world.placeParts(pid, parts.map(cleanPart), { dryRun: !!dry_run }));

  tool('remove_parts',
    `Remove parts (refund ${PART.REFUND * 100}%); parts left unsupported collapse too. Give ids and/or a box (local coordinates; removes parts whose bounding box centre lies inside it).`,
    { ids: z.array(id).min(1).max(PART.MAX_PER_PLOT).optional(),
      box: z.strictObject({ x1: coord, z1: coord, x2: coord, z2: coord, y1: z.number().min(0).max(30).optional(), y2: z.number().min(0).max(30).optional() }).optional() },
    ({ ids, box }) => {
      if (!ids && !box) throw new Error('Give ids and/or box');
      const a = {};
      if (ids) a.ids = ids;
      if (box) a.box = Object.fromEntries(Object.entries(box).filter(([, v]) => v !== undefined));
      return world.removeParts(pid, a);
    });

  tool('build_station',
    `Build a station (cost from the stockpile, max per land, footprint must be free and inside the land). Types: ${STATION_IDS.map((k) => `${k} ${STATIONS[k].size.join('x')}`).join(', ')}. x,z = local centre; rot 0|90|180|270. sign takes text (<=80 chars).`,
    { type: z.enum(STATION_IDS), x: coord, z: coord, rot: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
      text: z.string().max(80).optional() },
    (a) => world.buildStation(pid, { type: a.type, x: a.x, z: a.z, rot: a.rot ?? 0, ...(a.text !== undefined ? { text: a.text } : {}) }));

  tool('remove_station', 'Remove one of your stations by id (refund). The last well cannot be removed while the land has no pond (it needs a water source).', { station_id: id }, ({ station_id }) => world.removeStation(pid, station_id));

  tool('craft',
    `Craft instantly: needs the recipe's station on the land (if any), inputs in stock and room for the outputs. Recipes: ${RECIPE_IDS.join(', ')}. get_land shows which are possible now.`,
    { recipe: z.enum(RECIPE_IDS), times: z.number().int().min(1).max(1000).optional() },
    ({ recipe, times }) => world.craft(pid, recipe, times ?? 1));

  tool('recruit',
    `Recruit a unit: settler (${bagText(UNITS.settler.cost)}, needs housing), animal = guard dog (${bagText(UNITS.animal.cost)}), ballista (${bagText(UNITS.ballista.cost)}). Optional local x,z spawn point.`,
    { kind: z.enum(['settler', 'animal', 'ballista']), x: coord.optional(), z: coord.optional() },
    ({ kind, x, z: zz }) => world.recruit(pid, kind, x !== undefined && zz !== undefined ? { x, z: zz } : {}));

  tool('dismiss_unit', 'Dismiss one of your units for good.', { unit_id: id }, ({ unit_id }) => world.dismissUnit(pid, unit_id));

  tool('equip_unit',
    'Equip a settler with a bow or crossbow taken from the stockpile (the old weapon goes back to stock), or null to unequip.',
    { unit_id: id, weapon: z.enum(['bow', 'crossbow']).nullable() },
    ({ unit_id, weapon }) => world.equipUnit(pid, unit_id, weapon));

  tool('order_units',
    'Give the same order to some of your units. Orders: idle, home, move{x,z}, guard{x,z}, gather{node_id}, attack{target:{kind:unit|part|station,id,plot_id?}}, raid{plot_id}. x,z are WORLD coordinates.',
    { unit_ids: z.array(id).min(1).max(UNITS.MAX_PER_LAND), order: orderSchema },
    ({ unit_ids, order }) => world.orderUnits(pid, unit_ids, toWorldOrder(order)));

  tool('plant_tree', `Plant a tree on your land (cost ${bagText(START.PLANT_TREE_COST)}; at most ${START.MAX_NODES_PER_PLOT} nodes per land). Local x,z.`,
    { x: coord, z: coord }, ({ x, z: zz }) => world.plantTree(pid, { x, z: zz }));

  tool('plant_bush', `Plant a fruit bush on your land (cost ${bagText(START.PLANT_BUSH_COST)}): the renewable source of food. It bears ${NODES.bush.amount} food ${NODES.bush.regrowS}s after planting and regrows after every harvest. Same spacing rules as trees; at most ${START.MAX_NODES_PER_PLOT} nodes per land. Local x,z.`,
    { x: coord, z: coord }, ({ x, z: zz }) => world.plantBush(pid, { x, z: zz }));

  tool('remove_node', 'Remove a node on your land for good (frees the ground). Node id from get_land. A pond (water) can only be removed when the land has a well.', { node_id: id }, ({ node_id }) => world.removeNode(pid, node_id));

  tool('set_land_info',
    `Set the land name (<=40 chars), description (<=300), banner color (#rrggbb; your units wear it) and/or stockpile spot (local x,z; where settlers deliver; keep it reachable). Moving the stockpile is refused while foreign units are on or within ${STOCKPILE_MOVE.FOREIGN_NEAR} of your land, for ${STOCKPILE_MOVE.AFTER_ATTACK_S} s after your land was attacked or raided, and within ${STOCKPILE_MOVE.COOLDOWN_S} s of the previous move: choose the spot once, when it is calm.`,
    { name: z.string().min(1).max(40).optional(), description: z.string().max(300).optional(), color: hex.optional(),
      stockpile: z.strictObject({ x: coord, z: coord }).optional() },
    (a) => strip(world.setLandInfo(pid, a)));

  tool('save_blueprint',
    'Save a design as a blueprint (parts relative to their bounding corner): the whole land, or only the given part ids. Blueprints can be reused with place_blueprint and sold on the market.',
    { name: z.string().min(1).max(60), part_ids: z.array(id).min(1).max(PART.MAX_PER_PLOT).optional() },
    ({ name, part_ids }) => world.saveBlueprint(pid, name, part_ids ?? null));

  tool('list_blueprints', 'List your blueprints (id, name, author, partCount, cost).', {}, () => world.market.listBlueprints(pid));

  tool('place_blueprint',
    'Place a blueprint you own at local x,z (its bounding corner), rotated by a multiple of 90 degrees. Costs materials like any parts. dry_run=true only prices it.',
    { blueprint_id: id, x: coord, z: coord, rot: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(), dry_run: z.boolean().optional() },
    ({ blueprint_id, x, z: zz, rot, dry_run }) => world.placeBlueprint(pid, blueprint_id, { x, z: zz, rot: rot ?? 0, dryRun: !!dry_run }));

  tool('market_list', 'List open market offers (yours and others\'): what is given, what is wanted, and whether it is addressed to a specific player.', {},
    () => ({ offers: world.market.listOffers() }));

  tool('market_offer',
    'Create an offer; what you give is taken out of your stock into escrow (it still takes room in your storage and can be stolen by raiders, which cancels the offer). give?: {items?, blueprints?: [blueprint ids]} (omit for a pure request), want: {items?}, to?: player name (private offer; a gift needs "to"). Max 20 open offers.',
    { give: z.strictObject({ items: bag('items to give').optional(), blueprints: z.array(id).max(20).optional() }).optional()
      .describe('omit (or {}) for a pure request: you only say what you want'),
      want: z.strictObject({ items: bag('items wanted').optional() }).optional(),
      to: z.string().min(1).max(40).optional() },
    ({ give, want, to }) => {
      const a = { give: give ?? {}, want: want ?? {} };
      if (to) a.to = to;
      return world.market.createOffer(pid, a);
    });

  tool('market_accept', 'Accept an open offer: atomic swap; needs the wanted items in stock and room in both stockpiles.', { offer_id: id },
    ({ offer_id }) => world.market.acceptOffer(pid, offer_id));

  tool('market_cancel', 'Cancel your own offer (or decline one addressed to you); escrow is refunded.', { offer_id: id },
    ({ offer_id }) => world.market.cancelOffer(pid, offer_id));

  return server;
}

function getToken(req) {
  const h = req.headers?.authorization;
  const m = typeof h === 'string' && /^Bearer\s+(.+)$/i.exec(h);
  if (m) return m[1].trim();
  const q = req.query?.token ?? new URL(req.url, 'http://x').searchParams.get('token');
  return typeof q === 'string' ? q : null;
}

// Per-token rate limit (token bucket): every edit is rebroadcast to all clients, so looping calls must not flood the server.
const RATE_BURST = 20;
const RATE_PER_S = 10;
const buckets = new Map(); // playerId -> { tokens, at }
function takeToken(playerId, cost = 1, now = Date.now()) {
  let b = buckets.get(playerId);
  if (!b) { b = { tokens: RATE_BURST, at: now }; buckets.set(playerId, b); }
  b.tokens = Math.min(RATE_BURST, b.tokens + ((now - b.at) / 1000) * RATE_PER_S);
  b.at = now;
  if (buckets.size > 1000) for (const [id, x] of buckets) if (now - x.at > 10000) buckets.delete(id);
  if (b.tokens < cost) return false;
  b.tokens -= cost;
  return true;
}

const UNAUTHORIZED = { error: 'Missing or invalid token. Send "Authorization: Bearer <token>" (the token is shown in the game under "Conectar minha IA").' };
function playerFor(world, req) {
  const token = getToken(req);
  return token ? world.getPlayerByToken(token) : null;
}

// Middleware to run before express.json: rejects without a valid token without reading or parsing the body.
export function requireMcpToken(world) {
  return (req, res, next) => {
    if (playerFor(world, req)) return next();
    res.status(401).json(UNAUTHORIZED);
  };
}

export async function handleMcpRequest(world, req, res) {
  const player = playerFor(world, req);
  if (!player) {
    res.status(401).json(UNAUTHORIZED);
    return;
  }
  // A JSON-RPC batch costs one token per message, otherwise a single POST could make 100 edits.
  const cost = Array.isArray(req.body) ? Math.max(1, req.body.length) : 1;
  if (cost > RATE_BURST) {
    res.status(400).json({ jsonrpc: '2.0', error: { code: -32600, message: `JSON-RPC batch too large: at most ${RATE_BURST} messages per request (each one counts against the rate limit of ${RATE_PER_S} per second).` }, id: null });
    return;
  }
  if (!takeToken(player.id, cost)) {
    res.status(429).set('Retry-After', String(Math.ceil(cost / RATE_PER_S))).json({ jsonrpc: '2.0', error: { code: -32000, message: `Rate limit: at most ${RATE_PER_S} requests (or batch messages) per second per token. Wait a moment, then use fewer, larger calls (place_parts takes up to 200 parts).` }, id: Array.isArray(req.body) ? null : (req.body?.id ?? null) });
    return;
  }
  const server = buildServer(world, player);
  const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close?.(); server.close?.(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
  }
}
