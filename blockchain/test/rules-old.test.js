// The numbers and texts of blockchain/game/rules.js against the game that ran before the chain (sim/), export by export: every one is made here again out of sim/ and compared whole, so that none is left unlooked at.
// This file goes with sim/ (blockchain/CONTRACT.md, "Row 12c6", 12c6d): after that rules.js is the only home, and there is nothing to agree with.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as z from 'zod/v4';
import * as HERE from '../game/rules.js';
import * as CONFIGS from '../../sim/config.js';
import * as RULES from '../../sim/rules.js';
import { LAND_COLORS, RECLAIM, STOCKPILE_MOVE, TICK_DT, World, landColor } from '../../sim/world.js';
import { FOOD_WARN_MIN, INSTRUCTIONS, MAX_ITEM, TEXT_MAX, TOOLS, UNTRUSTED, callTool } from '../../sim/tools.js';
import { trimWs } from '../../sim/world-geom.js';
import { MARKET } from '../../sim/market.js';
import { PATH_EXPAND_BUDGET } from '../../sim/units.js';
import { ORDER_HOLD_S } from '../../sim/needs.js';
import { inputSchema } from '../../server/tool-schemas.js';

const { CONFIG, CRATER_PLOT, WORLD_SIZE, plotOrigin } = CONFIGS, hz = CONFIG.TICK_HZ;
const source = Object.fromEntries(['units', 'needs', 'nav', 'world', 'market', 'world-chain', 'tools', 'rules'].map((f) => [f, fs.readFileSync(new URL(`../../sim/${f}.js`, import.meta.url), 'utf8')]));
/** The text a pattern finds in a module's source: once, or always the same. */
function text(file, re) {
  const all = [...new Set([...source[file].matchAll(new RegExp(re, 'g'))].map((m) => m[1]))];
  assert.equal(all.length, 1, `sim/${file}.js gives ${all.length} answers for ${re}`); return all[0];
}
const num = (file, re) => Number(text(file, re)), list = (file, re) => JSON.parse(text(file, re).replace(/'/g, '"').replace(/,\s*\]$/, ']'));
const plain = (x) => JSON.parse(JSON.stringify(x)), chars = Array.from({ length: 65536 }, (_, i) => String.fromCharCode(i));

/** Every export of rules.js, made out of sim/. */
function old() {
  const u = 'units', n = 'needs', w = 'world', c = 'world-chain', said = (file, key) => text(file, new RegExp(`'${key}', '([^']+)'`));
  const strip = String.raw`const W = CONFIG\.WILD, step = PS \+ W, m = ([\d.]+), out = \[\];`, free = ({ id, public: _, ...plot }) => plain(plot), world = new World({ storage: null });
  const origins = Array.from({ length: CONFIG.GRID ** 2 }, (_, p) => { const { x, z: zz } = plotOrigin(p); return { x, z: zz }; });
  const shape = (name) => { const { $schema, ...s } = z.toJSONSchema(inputSchema(name)); return plain(s); };
  return {
    CONFIG: plain(CONFIG), CRATER_PLOT, WORLD_SIZE, TICK_DT, ORIGINS: origins,
    ...Object.fromEntries(['MATERIALS', 'WEAPONS', 'PART_MATERIALS', 'SHAPES', 'PART', 'STRENGTH', 'MAX_TOP', 'NODES', 'START', 'WILD', 'UNITS', 'NEEDS', 'NEED_KINDS', 'RAID', 'TRUCE', 'STATIONS', 'STORAGE', 'RECIPES'].map((k) => [k, plain(RULES[k])])),
    HARVEST: { ...plain(RULES.HARVEST), FASTER: num('rules', /return this\.BASE_INTERVAL_S \/ \(1 \+ ([\d.]+) \* Math\.max\(0, toolTier - nodeTool\)\);/) },
    MARKET: plain(MARKET), ERAS: [...text('rules', /export function eraOf\([^)]*\) \{([\s\S]*?)\n\}/).matchAll(/'([A-Z][a-z]+(?: Age)?)'/g)].map((m) => m[1]),
    LAND_COLORS: [...LAND_COLORS], EMPTY_PLOT: free(world.plots[0]), EMPTY_CRATER: free(world.plots[CRATER_PLOT]),
    INNER: {
      pathsPerTick: num(u, /const PATHS_PER_TICK = (\d+);/), pathMaxExpand: num(u, /const PATH_MAX_EXPAND = (\d+);/), pathBudget: PATH_EXPAND_BUDGET, repathS: num(u, /const REPATH_S = ([\d.]+);/), stuckS: num(u, /const STUCK_RETRY_S = ([\d.]+);/),
      goalSlack: num(u, /const GOAL_SLACK = ([\d.]+);/), inflate: num('nav', /setGroup\(groupId, shapes, inflate = ([\d.]+)\)/), w: num('nav', /const W = ([\d.]+);/), retaliateS: num(u, /const RETALIATE_S = ([\d.]+);/), shotStep: num(u, /const SHOT_STEP = ([\d.]+);/),
      hitPad: num(u, /UNITS\[f\.kind\]\.radius \+ ([\d.]+)\)/), boxPad: num(u, /pointInBox\(s\.x, s\.z, this\._targetBox\(t\), ([\d.]+)\)/), lifeExtra: num(u, /_left: w\.range \+ ([\d.]+) \+ flee/), fleeExtra: num(u, /UNITS\[t\.unit\.kind\]\.speed \* \(w\.range \+ ([\d.]+)\)\) \/ w\.speed/),
      ballistaReach: num(u, /u\.kind === 'ballista' \? this\._weaponOf\(u\)\.range \+ ([\d.]+) : Infinity/), moveNear: num(u, /case 'move': \{\s*const r = this\._moveToward\(u, o\.x, o\.z, ([\d.]+), dt\);/),
      guardAt: num(u, /if \(dist\(u\.x, u\.z, o\.x, o\.z\) <= ([\d.]+) \|\| UNITS\[u\.kind\]\.speed <= 0\) \{ u\.state = 'guarding'/), guardNear: num(u, /const r = this\._moveToward\(u, o\.x, o\.z, ([\d.]+), dt\);\s*u\.state = r === 'stuck' \? 'blocked' : r === 'arrived' \? 'guarding'/),
      deliverLess: num(u, /this\._moveToward\(u, sp\.x, sp\.z, RAID\.REACH - ([\d.]+), dt\)/), harvestLess: num(u, /this\._moveToward\(u, node\.x, node\.z, HARVEST\.REACH - ([\d.]+), dt\)/), lootPick: num(u, /const LOOT_PICK_R = ([\d.]+);/), replaceNode: num(u, /const REPLACE_NODE_R = ([\d.]+);/),
      solidGrid: num(w, /const SOLID_GRID = (\d+);/), craftMax: num(w, /times < 1 \|\| times > (\d+)\) fail\('times must be an integer/), orderHoldS: ORDER_HOLD_S, eatUntil: num(n, /const EAT_UNTIL = ([\d.]+);/), careMaxS: num(n, /const CARE_MAX_S = ([\d.]+);/),
      careRetryS: num(n, /const CARE_RETRY_S = ([\d.]+);/), careStuckS: num(n, /const CARE_STUCK_S = ([\d.]+);/), noFoodS: num(n, /const NO_FOOD_RETRY_S = ([\d.]+);/), bedReach: num(n, /const BED_REACH = ([\d.]+);/), groundMore: num(n, /const GROUND_REACH = RAID\.REACH \+ ([\d.]+);/),
      careLess: num(n, /Math\.max\(0, c\.reach - ([\d.]+)\)/), careOrder: list(n, /const CARE_ORDER = (\[[^\]]*\]);/), workStates: list(n, /const WORK_STATES = new Set\((\[[^\]]*\])\);/),
    },
    AWAY: { OFFLINE_S: num(c, /OFFLINE_TICKS: (\d+) \* HZ,/), EMPTY_S: RECLAIM.EMPTY_MS / 1000, BUILT_S: RECLAIM.BUILT_MS / 1000, EVERY_S: RECLAIM.EVERY_TICKS / hz },
    CLAIM: { EVERY_S: num(c, /LAND_INTERVAL_TICKS: (\d+) \* HZ,/), MARGIN: num(w, /START\.NODES, \{ x0: o\.x \+ ([\d.]+), x1/), CLEAR: num(w, /dist\(x, z, sp\.x, sp\.z\) < ([\d.]+)\);/), SETTLER_OUT: num(u, /const a = this\.rng\.next\(\) \* TAU, r = ([\d.]+) \+ this\.rng\.next\(\);/) },
    SCATTER: { SPACING: num(w, /const NODE_SPACING = ([\d.]+);/), TRIES: num(w, /attempt < (\d+); attempt\+\+/), STRIP_MARGIN: num(w, new RegExp(strip)), CRATER_MARGIN: num(w, /return \{ x0: o\.x \+ ([\d.]+), x1: o\.x \+ PS - [\d.]+, z0/) },
    BUILDING: {
      NODE_FOOT: num(w, /const NODE_MIN_R = ([\d.]+);/), GROUND_EPS: num(w, /const GROUND_EPS = ([\d.]+);/), STOCKPILE_R: num(w, /const STOCKPILE_R = ([\d.]+);/), POINT_SUPPORT_R: num(w, /const POINT_SUPPORT_R = ([\d.]+);/), WEDGE_RIDGE: num(w, /const WEDGE_RIDGE = ([\d.]+);/),
      PLANT_NEAR: num(w, /d < Math\.max\(([\d.]+), nodeFootR/), PLANT_RIM: num(w, /num\(x, ([\d.]+), PS - [\d.]+, 'x'\);/), PLANT_GIRTH: num(w, /PLANT_SPACING = 2 \* \(NODES\.tree\.radius \+ ([\d.]+)\)/), PLANT_WAY: num(w, /PLANT_SPACING = 2 \* \(NODES\.tree\.radius \+ [\d.]+\) \+ ([\d.]+);/),
      SIGN_TEXT: num(w, /st\.text = given\(text\) \? str\(text, (\d+), 'text'\)/),
    },
    STOCKPILE_MOVE: plain(STOCKPILE_MOVE),
    NAMES: {
      PLAYER: num(w, /const NAME_MAX = (\d+);/), STEM: num(w, /Math\.min\((\d+), NAME_MAX - suffix\.length\)/), RAW: num(c, /a\.name\.length > (\d+)/), LAND: num(w, /str\(name, (\d+), 'name'\)/), DESCRIPTION: num(w, /str\(description, (\d+), 'description'\)/),
      BLANK: chars.filter((x) => trimWs(x) === '').join(''), CONTROL: chars.filter((x) => new RegExp(`[${text(w, /\/\[(\\u0000-\\u001f\\u007f)\]\/g/)}]`).test(x)).join(''),
    },
    DEFENCE: { FAR: num('tools', /const DEFENCE_R = (\d+);/), MOST: num('tools', /const DEFENCE_MAX = (\d+);/), NEAR_LAND: num('tools', /const NEAR_LAND = (\d+);/) }, FOOD_WARN_MIN, MAX_ITEM,
    NOTICE_S: { usual: num(w, /_notice\(playerId, key, text, cooldownS = (\d+)\)/), short: num(w, /'refund-full', '[^']+', (\d+)\)/), land: num(n, /const NOTICE_S = (\d+);/), unit: num(n, /const DYING_NOTICE_S = (\d+);/) },
    NOTICE_TEXTS: {
      'advice-hunger': text(u, /const advice = cause === 'hunger' \? '([^']+)'/), 'advice-thirst': text(u, /const advice = .* : cause === 'thirst' \? '([^']+)'/), attacked: said(u, 'attacked'), collapse: text(n, /`collapse:\$\{u\.id\}`, `([^`]+)`/), death: text(u, /`death:\$\{u\.id\}`, `([^`]+)`/),
      'dying-hunger': text(n, /`dying:\$\{u\.id\}`, cause === 'thirst' \? `[^`]+` : `([^`]+)`/), 'dying-thirst': text(n, /`dying:\$\{u\.id\}`, cause === 'thirst' \? `([^`]+)`/), full: said(u, 'full'), 'how-hunger': text(u, /const how = cause === 'hunger' \? '([^']+)'/),
      'how-thirst': text(u, /const how = .* : cause === 'thirst' \? '([^']+)'/), 'no-food': said(n, 'no-food'), 'no-water': said(n, 'no-water'), raided: text(u, /'raided', `([^`]+)`, 5\)/), 'refund-full': said(w, 'refund-full'), tool: text(u, /`tool:\$\{node\.type\}`, `([^`]+)`/),
      'truce-node': said(u, 'truce-node'), 'truce-raid': said(u, 'truce-raid'), 'truce-target': said(u, 'truce-target'), wanderer: text(u, /`wanderer:\$\{u\.id\}`, `([^`]+)`/),
    },
    UNIT_NAMES: { settler: list(u, /const SETTLER_NAMES = (\[[^\]]+\]);/), animal: list(u, /const DOG_NAMES = (\[[^\]]+\]);/) },
    UNTRUSTED, TEXT_MAX: plain(TEXT_MAX), INSTRUCTIONS, NOTES: plain(callTool({ players: new Map([['a', {}]]), touch() {} }, 'a', 'get_rules', {}).notes),
    TOOLS: TOOLS.map((t) => ({ name: t.name, description: t.description, input: shape(t.name) })),
  };
}

const OLD = old();
test('rules.js holds what the old game held, no table more and none less', () => { assert.deepEqual(Object.keys(HERE).sort(), Object.keys(OLD).sort()); assert.equal(HERE.CONFIG.GRID ** 2 - 1, HERE.LAND_COLORS.length); });
/** What was changed on purpose since, by the maintainer: {table: {name: [the old game's, now]}}. No wait between two new lands (2026-12-30). */
const CHANGED = { CLAIM: { EVERY_S: [600, 0] } };
for (const name of Object.keys(OLD)) test(`rules.js and the old game agree: ${name}`, () => {
  const now = plain(HERE[name]); for (const [k, [was, is]] of Object.entries(CHANGED[name] ?? {})) { assert.deepEqual([OLD[name][k], now[k]], [was, is], k); now[k] = was; }
  assert.deepEqual(now, OLD[name]);
  assert.equal(JSON.stringify(now), JSON.stringify(OLD[name]), 'in the same order'); // (what is made of them is compared as text)
});
test('what is worked out from more than one of them: the banner of a plot, how long a unit of a node takes, where the nodes of the crater and the strips lie', () => {
  for (let p = 0; p < 25; p++) assert.equal(HERE.LAND_COLORS[(p > HERE.CRATER_PLOT ? p - 1 : p) % HERE.LAND_COLORS.length], landColor(p));
  for (let tool = 0; tool < 3; tool++) for (let node = 0; node < 3; node++) assert.equal(HERE.HARVEST.BASE_INTERVAL_S / (1 + HERE.HARVEST.FASTER * Math.max(0, tool - node)), RULES.HARVEST.intervalS(tool, node));
  const e = HERE.SCATTER.CRATER_MARGIN, m = HERE.CLAIM.MARGIN;
  assert.equal(text('world', /_craterRect\(\) \{\s*const o = this\.origins\[CRATER_PLOT\];\s*return \{ (.*) \};/), `x0: o.x + ${e}, x1: o.x + PS - ${e}, z0: o.z + ${e}, z1: o.z + PS - ${e}`);
  assert.equal(text('world', /const placed = this\._scatter\(START\.NODES, \{ (x0: o\.x \+ [\d.]+, x1: o\.x \+ PS - [\d.]+, z0: o\.z \+ [\d.]+, z1: o\.z \+ PS - [\d.]+) \}/), `x0: o.x + ${m}, x1: o.x + PS - ${m}, z0: o.z + ${m}, z1: o.z + PS - ${m}`);
  assert.deepEqual(text('world', /_wildStrips\(\) \{([\s\S]*?)\n {2}\}/).match(/out\.push\((.*)\);/g), ['out.push({ x0: a * step + m, x1: a * step + W - m, z0: W + b * step + m, z1: W + b * step + PS - m });', 'out.push({ x0: W + b * step + m, x1: W + b * step + PS - m, z0: a * step + m, z1: a * step + W - m });']);
  text('world', /if \((s\.shape === 'cone' \|\| s\.shape === 'pyramid' \|\| s\.shape === 'sphere')\)/); // (what holds on its tip alone)
  assert.equal(num('rules', /export function bagValidate\(bag, \{ max = (\d+),/), HERE.MAX_ITEM);
});
