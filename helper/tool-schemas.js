// zod argument schemas of the game tools, made of the World's own numbers and names
// (blockchain/game/rules.js, which also says each tool's shape as JSON Schema: test/tool-schemas.test.js
// holds the two together). Used by the helper, and by the old game's server through
// server/tool-schemas.js: every schema is a strict object, so unknown fields (e.g. plotId) are
// validation errors before anything is sent to the tab.
//
//   TOOL_SCHEMAS  { [toolName]: zod raw shape }      (z.strictObject(shape) is the input schema)
//   inputSchema(name) → z.strictObject(TOOL_SCHEMAS[name])
import * as z from 'zod/v4';
/** The tools' names and descriptions, and what the AI is told first. */
export { INSTRUCTIONS, TOOLS } from '../blockchain/game/game-rules.js';
import { CONFIG, MATERIALS, MAX_ITEM, PART_MATERIALS, SHAPES, PART, STATIONS, RECIPES, UNITS } from '../blockchain/game/rules.js';

const S = CONFIG.PLOT_SIZE;
const ITEM_IDS = Object.keys(MATERIALS);
const SHAPE_IDS = Object.keys(SHAPES);
const STATION_IDS = Object.keys(STATIONS);
const RECIPE_IDS = Object.keys(RECIPES);

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'color must look like #aa33cc');
const coord = z.number().min(0).max(S);
const pos = z.number().min(-1000).max(1000);
const item = z.enum(ITEM_IDS);
const bag = (label) => z.partialRecord(item, z.number().int().min(1).max(MAX_ITEM)).describe(label);
const size = z.number().min(PART.MIN_SIZE).max(PART.MAX_SIZE);
const id = z.string().min(1).max(64);
const plotId = z.number().int().min(0).max(CONFIG.GRID * CONFIG.GRID - 1);
const rot90 = z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]);

const partSchema = z.strictObject({
  shape: z.enum(SHAPE_IDS).describe('box, cylinder (axis y), cone (tip up), sphere, wedge (ramp: full height at -z edge), pyramid'),
  material: z.enum(PART_MATERIALS),
  x: coord.describe(`Local x of the bounding box bottom-centre (0..${S})`),
  y: z.number().min(0).max(30).describe('Local y of the bottom (0 = ground)'),
  z: coord.describe(`Local z of the bounding box bottom-centre (0..${S})`),
  sx: size, sy: size, sz: size,
  rot: z.number().min(-360).max(360).optional().describe('Yaw in degrees (default 0)'),
  gate: z.boolean().optional().describe('A door: your own units pass, others are blocked'),
  color: hex.nullable().optional().describe('Optional paint (free)'),
});

const targetSchema = z.strictObject({
  kind: z.enum(['unit', 'part', 'station']),
  id,
  plot_id: plotId.optional().describe('Land that owns the part/station'),
});
const orderSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('idle') }),
  z.strictObject({ type: z.literal('home') }).describe('go home and idle'),
  z.strictObject({ type: z.literal('move'), x: pos, z: pos }).describe('WORLD coordinates'),
  z.strictObject({ type: z.literal('guard'), x: pos, z: pos }).describe('WORLD coordinates'),
  z.strictObject({ type: z.literal('gather'), node_id: id }).describe('node id from get_land or get_world; any node in the world works except ponds (water is drunk, not gathered)'),
  z.strictObject({ type: z.literal('attack'), target: targetSchema }),
  z.strictObject({ type: z.literal('raid'), plot_id: plotId }).describe('steal from that land\'s stockpile'),
]);

export const TOOL_SCHEMAS = {
  get_land: { include_parts: z.boolean().optional() },
  get_rules: {},
  get_world: {},
  place_parts: { parts: z.array(partSchema).min(1).max(PART.MAX_PER_CALL), dry_run: z.boolean().optional() },
  remove_parts: {
    ids: z.array(id).min(1).max(PART.MAX_PER_PLOT).optional(),
    box: z.strictObject({ x1: coord, z1: coord, x2: coord, z2: coord, y1: z.number().min(0).max(30).optional(), y2: z.number().min(0).max(30).optional() }).optional(),
  },
  build_station: { type: z.enum(STATION_IDS), x: coord, z: coord, rot: rot90.optional(), text: z.string().max(80).optional() },
  remove_station: { station_id: id },
  craft: { recipe: z.enum(RECIPE_IDS), times: z.number().int().min(1).max(1000).optional() },
  recruit: { kind: z.enum(['settler', 'animal', 'ballista']), x: coord.optional(), z: coord.optional() },
  dismiss_unit: { unit_id: id },
  equip_unit: { unit_id: id, weapon: z.enum(['bow', 'crossbow']).nullable() },
  order_units: { unit_ids: z.array(id).min(1).max(UNITS.MAX_PER_LAND), order: orderSchema },
  plant_tree: { x: coord, z: coord },
  plant_bush: { x: coord, z: coord },
  remove_node: { node_id: id },
  set_land_info: {
    name: z.string().min(1).max(40).optional(), description: z.string().max(300).optional(), color: hex.optional(),
    stockpile: z.strictObject({ x: coord, z: coord }).optional(),
  },
  save_blueprint: { name: z.string().min(1).max(60), part_ids: z.array(id).min(1).max(PART.MAX_PER_PLOT).optional() },
  list_blueprints: {},
  place_blueprint: { blueprint_id: id, x: coord, z: coord, rot: rot90.optional(), dry_run: z.boolean().optional() },
  market_list: {},
  market_offer: {
    give: z.strictObject({ items: bag('items to give').optional(), blueprints: z.array(id).max(20).optional() }).optional()
      .describe('omit (or {}) for a pure request: you only say what you want'),
    want: z.strictObject({ items: bag('items wanted').optional() }).optional(),
    to: z.string().min(1).max(40).optional(),
  },
  market_accept: { offer_id: id },
  market_cancel: { offer_id: id },
};

/** The input schema of one tool (a strict object: unknown fields fail validation). */
export function inputSchema(name) {
  if (!Object.hasOwn(TOOL_SCHEMAS, name)) throw new Error(`No schema for tool ${name}`);
  return z.strictObject(TOOL_SCHEMAS[name]);
}
