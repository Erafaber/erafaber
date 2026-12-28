// The numbers of the game that the programs need, as integers of the scale of blockchain/game/README.md, generated
// from the game itself: sim/rules.js and sim/config.js (imported), and the few constants of sim/units.js,
// sim/needs.js, sim/nav.js and sim/world.js that those modules keep to themselves (read from their source text, each
// by a pattern that must match exactly; a change of the game that moves one fails here, never silently). A tool and a
// test may import this file; nothing in blockchain/src does. The Era programs never hold a number of the game: setup
// writes this record into the state (game/num) and they read it there.
//
//   node blockchain/game/numbers.mjs            writes blockchain/game/numbers.json, lands-numbers.js (landNumbers) and game-rules.js (gameRules)
//   node blockchain/game/numbers.mjs --check    fails unless the three are what the game gives now
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, WORLD_SIZE, CRATER_PLOT } from '../../sim/config.js';
import { UNITS, WEAPONS, RAID, STATIONS, PART, NEEDS, NEED_KINDS, NODES, HARVEST, MATERIALS, RECIPES, STORAGE, TRUCE, SHAPES, STRENGTH, MAX_TOP, START, WILD } from '../../sim/rules.js';
import * as SIM_RULES from '../../sim/rules.js';
import { RECLAIM, STOCKPILE_MOVE, TICK_DT, World, landColor } from '../../sim/world.js';
import { FOOD_WARN_MIN, INSTRUCTIONS, MAX_ITEM, TEXT_MAX, TOOLS, UNTRUSTED, callTool } from '../../sim/tools.js';
import { trimWs } from '../../sim/world-geom.js';
import { MARKET } from '../../sim/market.js';
import { PATH_EXPAND_BUDGET } from '../../sim/units.js';
import { ORDER_HOLD_S } from '../../sim/needs.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SIM = path.join(here, '..', '..', 'sim');
export const NUMBERS_FILE = path.join(here, 'numbers.json');

/** The scale of every quantity (README.md): positions and lengths, health, cos and sin, path costs. */
export const SCALE = Object.freeze({ pos: 10000, hp: 1000, trig: 100000000, cost: 1000000 });
/**
 * The Era version's own numbers, not the game's: the walk grid's tile (cells a key), the search window, and the
 * bounds of path work by fuel (README.md, "Paths"): a search expands at most `cap` cells (the game: 40,000), and a
 * run spends on paths at most `pathPart` of 100 of the rule's share. Since Era version 3 the box searches (path):
 * a run's path work pays what the box's search spends (it never spends more than it is given: the search is cut
 * there), its fixed price (`callFuel`, a bound above PRICES_V3.path), the Era work around it (`searchFuel`), each
 * tile of the walk grid the Era side reads (FUEL.tile) and each cell looked at for the nearest free point
 * (`freeFuel`); a path keeps at most `keep` waypoints. Before Era version 3 (delivery chain-game-move) the Era
 * search was counted at searchFuel 25,000, cellFuel 1,200 a cell expanded, stepFuel 100 a cell a line of sight
 * crossed and allocFuel 3 a cell of a larger window. The rest of a run is counted too (README.md, "The fuel of a
 * run"): `FUEL` gives a stated bound of each piece of work of the tick, of reading the state and of writing it back;
 * game.test.js checks that the count is above the fuel every run spends, and that no order makes a run end out of
 * fuel.
 */
export const ERA = Object.freeze({ tile: 24, perInt: 8, margin: 24, cap: 4000, pathPart: 80, pathMin: 20, searchFuel: 2000, callFuel: 400, freeFuel: 60, keep: 16 });
/**
 * The World by region (delivery chain-game-regions, README.md "Regions"), the chain's own numbers: `ceiling` the most
 * regions (lands) one group may join by an order (an order that would pass it waits; the study's margin holds about
 * 9 lands of 10 in one run, blockchain/study/scale/regions/REPORT.md "3"); `slack` the cells a search's start or goal
 * may move to the nearest free cell beyond its window; `res` the fuel the rule keeps back around each call of a group's
 * tick on one chain; `mem` the memory the rule's one run there gives its calls of a group's tick, by stated bounds of a
 * call (`memFix` and, for each region of the group, `memReg` and `memUnit` a unit; measured 148,434 for a region with
 * nothing to tick, 187,706 with 3 settlers, 1,768,574 for the 25 regions of 72 units, MEASURE.md "Regions"): a run's
 * memory is its calls' together, 33,554,432 at the most, and the rest is left to what grows with the fuel spent (tiles,
 * a search's rows, the largest window of its searches). `cap` the most fuel a group's share is (k shares of a region
 * for a group of k, at most cap: below the box's 10,000,000 of a call and the test chain's rule share, whose run begins
 * a group only when its fuel left holds the group's whole share, so that a block holds several ticks of the World as
 * one group, game-work.test.js) and `grid` the memory a group's searches may take for their copied windows (busy's
 * copies need more than 2,000,000 to keep its reference): both the same on a node and on one chain, so that a group's
 * tick is a function of its regions' keys and these numbers alone; the rule begins a group only when the memory left
 * holds its stated bound and `grid` whole (mem 14,000,000, up from 10,000,000, so that a block still holds 3 ticks of
 * the World as one group). The radii of the joining come from the game's numbers.
 */
export const REGION = Object.freeze({ ceiling: 9, slack: 8, res: 20000, mem: 14000000, memFix: 150000, memReg: 60000, memUnit: 20000, memRow: 800, memTile: 500, cap: 8000000, grid: 4000000 });
/**
 * The stated bounds of the fuel of a run's work outside the path searches (game.era, "the fuel of a run"): run and
 * save the fixed work of a run and of its writing back; plot a land's units read and written; unit, unitW a unit
 * read, written; point an integer of a path read, or written; shot, shotW a shot read, written; pq an entry of the
 * path queue read and written; at a unit's place in the tick in progress read and written; tick, tickU a tick's
 * own work, fixed and a unit; uTick a unit's tick outside what is counted apart; combat its defence, guard and
 * retaliation looked at; move a walk towards a point, fixed; strike a target looked at (in range, in sight); resolve
 * an order's or a shot's target found; hit a damage done; fire a shot made; walk a step of a walk along a path;
 * foeFix, foe a search for the nearest foe and a unit it looks at; stn a station looked at (healing, traps); rayFix,
 * ray a line of fire and a step of it; solid, solidIx a point tested against the parts and a part of its index
 * cell; blk, blkPart, blkIx a land's parts read: fixed, a part or station, an entry or cell of its solid index;
 * blkW, blkWPart, blkWIx the same written; blkNd a node near the land kept with its parts, read or written; tile, tileW a tile of the walk grid read, written; shotT, shotScan, sub a
 * shot's tick, a unit it looks at, a sub-step; dst, dPart, dIx, dCell a part destroyed, a part or station of its
 * land, an entry and a cell of the solid index made again; cell a cell of the walk grid cleared; node a node
 * looked at; rfix, rcell a shape put on the walk grid and a cell it covers; ev an event of the result.
 * The second part (work and needs): unit, unitW now bound a unit with its needs and health (the game's doubles),
 * unitC, unitWC a care under way, and unitI, unitWI each kind of goods it carries; need a unit's needs and their timers decayed
 * (and its death of hunger or thirst); care a tick of looking after a need; plan a need's care planned, wtr a source
 * of water and bed a bed or a unit looked at for it; gat a tick of gathering; nscan a node looked at for one that
 * replaces a node run out; rg, rgN a region of nodes read: fixed, a node; rgW, rgWN written; stk, stkI a land's stock
 * read: fixed, an item; stkW, stkWI written; bag, bagI goods taken from a bag (one sort) or a bag made again: fixed,
 * an item; loot, ltS a pick of loot and a heap looked at; lt, ltI the loot read: fixed, a heap; ltW, ltWI written;
 * drop a heap dropped at a death; leave a unit getting up from a bed (its nearest free point); wt, wtI the sources
 * of water read: fixed, a source.
 * By region (chain-game-regions): a unit, a shot, a heap, a node, a station is a key of its own, so each is read and
 * written with a key's access; grp, grpW a region of a group read (its frame, its progress, its keys scanned) and
 * written back (its progress, its summary); nds what a unit or a shot needs next worked out; cpy a row of a search grid
 * copied from the frames (a write and its delete) and cpyT a tile of it (read from its frame, copied into the row;
 * measured at most 692 of 1,000 of cpy 800 and cpyT 600 a copy in busy, 506 in guard-raid: NOTES.md); join, joinW a region's summary
 * joined into the groups of a tick and a waiting order looked at (on one chain, held before the rule plans).
 */
export const FUEL = Object.freeze({
  run: 12000, save: 3000, plot: 300, unit: 900, unitW: 1200, unitC: 190, unitWC: 260, unitI: 12, unitWI: 16, point: 12, shot: 700, shotW: 700, pq: 60, at: 30,
  tick: 2000, tickU: 120, uTick: 600, combat: 200, move: 300, strike: 250, resolve: 150, hit: 150, fire: 400,
  walk: 500, foeFix: 60, foe: 40, stn: 150, rayFix: 300, ray: 120, solid: 100,
  solidIx: 150, blk: 800, blkPart: 400, blkIx: 8, blkW: 500, blkWPart: 300, blkWIx: 6, blkNd: 60, tile: 350, tileW: 350,
  shotT: 600, shotScan: 40, sub: 400, dst: 3000, dPart: 300, dIx: 40, dCell: 20, cell: 150, node: 60, rfix: 300, rcell: 150, ev: 150,
  need: 700, care: 600, plan: 300, wtr: 40, bed: 40, gat: 800, nscan: 80, rg: 150, rgN: 350, rgW: 150, rgWN: 400,
  stk: 150, stkI: 25, stkW: 150, stkWI: 25, bag: 250, bagI: 40, loot: 150, ltS: 40, lt: 80, ltI: 350, ltW: 80, ltWI: 400,
  grp: 4000, grpW: 4000, cpy: 1000, cpyT: 600, join: 400, joinW: 120, nds: 9000,
  drop: 300, leave: 3000, wt: 150, wtI: 50,
});

const source = (file) => fs.readFileSync(path.join(SIM, file), 'utf8');
/** The number a pattern finds in a module's source: every match must give the same one, and there must be one. */
function found(file, re) {
  const text = source(file), all = [...text.matchAll(new RegExp(re, 'g'))];
  if (all.length === 0) throw new Error(`numbers: ${file} no longer has ${re}`);
  const vals = [...new Set(all.map((m) => m[1]))];
  if (vals.length !== 1) throw new Error(`numbers: ${file} gives ${vals.join(', ')} for ${re}`);
  return Number(vals[0]);
}
/** The text a pattern finds (once or always the same). */
function foundText(file, re) {
  const text = source(file), all = [...text.matchAll(new RegExp(re, 'g'))];
  if (all.length === 0) throw new Error(`numbers: ${file} no longer has ${re}`);
  const vals = [...new Set(all.map((m) => m[1]))];
  if (vals.length !== 1) throw new Error(`numbers: ${file} gives several for ${re}`);
  return vals[0];
}
/** The game's private constants and inline numbers that the programs use. */
export function privateNumbers() {
  return {
    pathsPerTick: found('units.js', /const PATHS_PER_TICK = (\d+);/),
    pathMaxExpand: found('units.js', /const PATH_MAX_EXPAND = (\d+);/),
    repathS: found('units.js', /const REPATH_S = ([\d.]+);/),
    stuckS: found('units.js', /const STUCK_RETRY_S = ([\d.]+);/),
    goalSlack: found('units.js', /const GOAL_SLACK = ([\d.]+);/),
    retaliateS: found('units.js', /const RETALIATE_S = ([\d.]+);/),
    shotStep: found('units.js', /const SHOT_STEP = ([\d.]+);/),
    moveNear: found('units.js', /case 'move': \{\s*const r = this\._moveToward\(u, o\.x, o\.z, ([\d.]+), dt\);/),
    guardAt: found('units.js', /if \(dist\(u\.x, u\.z, o\.x, o\.z\) <= ([\d.]+) \|\| UNITS\[u\.kind\]\.speed <= 0\) \{ u\.state = 'guarding'/),
    guardNear: found('units.js', /const r = this\._moveToward\(u, o\.x, o\.z, ([\d.]+), dt\);\s*u\.state = r === 'stuck' \? 'blocked' : r === 'arrived' \? 'guarding'/),
    deliverLess: found('units.js', /this\._moveToward\(u, sp\.x, sp\.z, RAID\.REACH - ([\d.]+), dt\)/),
    harvestLess: found('units.js', /this\._moveToward\(u, node\.x, node\.z, HARVEST\.REACH - ([\d.]+), dt\)/),
    hitPad: found('units.js', /UNITS\[f\.kind\]\.radius \+ ([\d.]+)\)/),
    boxPad: found('units.js', /pointInBox\(s\.x, s\.z, this\._targetBox\(t\), ([\d.]+)\)/),
    lifeExtra: found('units.js', /_left: w\.range \+ ([\d.]+) \+ flee/),
    fleeExtra: found('units.js', /UNITS\[t\.unit\.kind\]\.speed \* \(w\.range \+ ([\d.]+)\)\) \/ w\.speed/),
    ballistaReach: found('units.js', /u\.kind === 'ballista' \? this\._weaponOf\(u\)\.range \+ ([\d.]+) : Infinity/),
    lootPick: found('units.js', /const LOOT_PICK_R = ([\d.]+);/),
    replaceNode: found('units.js', /const REPLACE_NODE_R = ([\d.]+);/),
    inflate: found('nav.js', /setGroup\(groupId, shapes, inflate = ([\d.]+)\)/),
    w: found('nav.js', /const W = ([\d.]+);/),
    solidGrid: found('world.js', /const SOLID_GRID = (\d+);/),
    craftMax: found('world.js', /times < 1 \|\| times > (\d+)\) fail\('times must be an integer/),
    eatUntil: found('needs.js', /const EAT_UNTIL = ([\d.]+);/),
    careMaxS: found('needs.js', /const CARE_MAX_S = ([\d.]+);/),
    careRetryS: found('needs.js', /const CARE_RETRY_S = ([\d.]+);/),
    careStuckS: found('needs.js', /const CARE_STUCK_S = ([\d.]+);/),
    noFoodS: found('needs.js', /const NO_FOOD_RETRY_S = ([\d.]+);/),
    bedReach: found('needs.js', /const BED_REACH = ([\d.]+);/),
    groundMore: found('needs.js', /const GROUND_REACH = RAID\.REACH \+ ([\d.]+);/),
    careLess: found('needs.js', /Math\.max\(0, c\.reach - ([\d.]+)\)/),
    careOrder: JSON.parse(foundText('needs.js', /const CARE_ORDER = (\[[^\]]*\]);/).replace(/'/g, '"')),
    workStates: JSON.parse(foundText('needs.js', /const WORK_STATES = new Set\((\[[^\]]*\])\);/).replace(/'/g, '"')),
  };
}

/** v times scale, which must be a whole number (else the scale cannot hold the game's number exactly). */
function exact(v, scale, what) {
  const x = v * scale, r = Math.round(x);
  if (Math.abs(x - r) > 1e-7) throw new Error(`numbers: ${what} = ${v} is not a whole number of 1/${scale}`);
  return r;
}
// The game counts time in seconds of floats, a tick at a time (TICK_DT); the chain counts ticks. Each duration is
// the number of ticks its own float sequence takes, so the two count the same ticks (README.md, "Time").
/** Ticks until a countdown set to `s` and lowered by TICK_DT each tick is <= 0 (cooldowns, repath, trap). */
export function countDown(s) { let t = s, k = 0; do { t -= TICK_DT; k++; } while (!(t <= 0) && k < 1e6); return k; }
/** Ticks until a count from 0 raised by TICK_DT each tick is > `s` (stuck). */
export function countUp(s) { let t = 0, k = 0; do { t += TICK_DT; k++; } while (!(t > s) && k < 1e6); return k; }
/** Ticks until a count from 0 raised by TICK_DT each tick is >= `s` (drinking, sleeping where it fell). */
export function countReach(s) { let t = 0, k = 0; do { t += TICK_DT; k++; } while (!(t >= s) && k < 1e6); return k; }
/** Sub-steps a shot lives: its flight `left` lowered by travel / steps each sub-step until <= 0. */
export function lifeOf(left, speed, steps) { const travel = speed * TICK_DT; let l = left, k = 0; do { l -= travel / steps; k++; } while (!(l <= 0) && k < 1e6); return k; }

// ---------------------------------------------------------------- the game's floats as the programs keep them
// A quantity the game keeps in a float and compares with thresholds (needs, health, the time of a harvest, the time
// of a meal) is kept by the programs as that very double, exactly: [m, k], the value m / 2^k with m from 2^52 below
// 2^53 (0 is [0, 0]); game.era adds and subtracts them with the rounding of IEEE 754 (to the nearest, ties to even),
// in integers (README.md, "The scale").
const T52 = 2 ** 52;
/** The double x >= 0 as [m, k] (exact: only multiplications by 2). */
export function toD(x) {
  if (!(x >= 0) || !Number.isFinite(x)) throw new Error('numbers: a double of the programs is finite and not negative: ' + x);
  if (x === 0) return [0, 0];
  let m = x, k = 0;
  while (m < T52) { m *= 2; k++; }
  while (m >= 2 * T52) { m /= 2; k--; }
  return [m, k];
}
/** The double [m, k] stands for (exact). */
export const fromD = (d) => (d[0] === 0 ? 0 : d[0] * 2 ** -d[1]);

/**
 * The joining's numbers (game/num region): the half sides, in the scale, of the squares whose regions a unit's or a
 * shot's next tick may read. pos: where it stands (a step of the fastest kind, the loot it picks, a cell); guard: a
 * guard's watch around its post (the aggro radius, a foe's step, a cell); reach: a retaliation's beyond the unit's own
 * range (the ballista's extra, the largest radius, a step, a cell); node: the nodes looked at for one that replaces a
 * node run out (its radius and a cell). With REGION: the ceiling, a search's slack, the rule's reserve; one: false (true
 * runs the whole World as one group: the tests' reference).
 */
function regionNumbers(units, P, D) {
  const cell = Math.round(CONFIG.NAV_CELL * D);
  const step = Math.max(...Object.values(units).map((k) => k.step));
  const rmax = Math.max(...Object.values(units).map((k) => k.r));
  return {
    cap: REGION.cap, ceiling: REGION.ceiling, grid: REGION.grid, guard: Math.round(UNITS.AGGRO * D) + step + cell, node: Math.round(P.replaceNode * D) + cell, one: false,
    mem: REGION.mem, memFix: REGION.memFix, memReg: REGION.memReg, memRow: REGION.memRow, memTile: REGION.memTile, memUnit: REGION.memUnit,
    pos: step + Math.round(P.lootPick * D) + cell, reach: Math.round(P.ballistaReach * D) + rmax + step + cell, res: REGION.res, slack: REGION.slack * cell,
  };
}

/** The record setup writes into game/num. */
export function gameNumbers() {
  const P = privateNumbers(), D = SCALE.pos, H = SCALE.hp, hz = CONFIG.TICK_HZ, dt = TICK_DT;
  const cells = Math.ceil(WORLD_SIZE / CONFIG.NAV_CELL - 1e-9);
  if (cells % ERA.tile !== 0 || ERA.tile % ERA.perInt !== 0) throw new Error('numbers: the walk grid does not divide into tiles');
  const perTick = (speed, what) => exact(speed / hz, D, what);
  const kinds = ['settler', 'animal', 'ballista'];
  const NEED = ['hunger', 'thirst', 'energy'];
  for (const k of kinds) if (NEED_KINDS[k].some((n, i) => n !== NEED[i])) throw new Error('numbers: the needs of a kind are not the first of hunger, thirst, energy');
  // the multipliers of low needs (sim/needs.js _needMult): repeated products, as the game makes them
  const speedOf = [1], workOf = [1];
  for (let j = 1; j <= NEED.length; j++) { speedOf.push(speedOf[j - 1] * NEEDS.LOW_SPEED); workOf.push(workOf[j - 1] * NEEDS.LOW_WORK); }
  // attack profiles: 0..2 a settler's weapon by tier, 3 the guard dog, 4 the ballista
  const profiles = [...WEAPONS.map((w) => ({ name: 'weapon ' + w.tier, ...w })), { name: 'animal', ...UNITS.animal.attack }, { name: 'ballista', ...UNITS.ballista.attack }];
  const atk = profiles.map((a) => {
    const speed = a.speed || 0, travel = speed * TICK_DT, steps = speed > 0 ? Math.max(1, Math.ceil(travel / P.shotStep)) : 0;
    const life = {};
    if (speed > 0) {
      for (const k of kinds) life[k] = lifeOf(a.range + P.lifeExtra + (UNITS[k].speed * (a.range + P.fleeExtra)) / speed, speed, steps);
      life.thing = lifeOf(a.range + P.lifeExtra + 0, speed, steps);
    }
    return { cd: countDown(a.cooldownS), cj: workOf.map((w) => countDown(a.cooldownS / w)), dd: toD(a.damage), dmg: exact(a.damage, H, a.name + ' damage'), lf: life, rng: exact(a.range, D, a.name + ' range'), spd: perTick(speed, a.name + ' speed'), stp: steps, vs: exact(a.vsParts ?? 1, 1000, a.name + ' vsParts') };
  });
  const units = {};
  for (const k of kinds) {
    const u = UNITS[k];
    units[k] = {
      atk: k === 'settler' ? -1 : k === 'animal' ? 3 : 4, carry: u.carry, hd: toD(u.hp), hit: exact(u.radius + P.hitPad, D, k + ' hit radius'), hp: exact(u.hp, H, k + ' hp'),
      nk: NEED_KINDS[k].length, r: exact(u.radius, D, k + ' radius'), sj: speedOf.map((m) => Math.round(u.speed * m * dt * D)), step: perTick(u.speed, k + ' speed'),
    };
  }
  const healers = Object.entries(STATIONS).filter(([, s]) => s.heal);
  if (healers.length !== 1) throw new Error('numbers: one kind of station heals (the programs count them)');
  const stations = {};
  for (const [t, s] of Object.entries(STATIONS)) {
    stations[t] = {
      hl: s.heal ? [exact(s.heal.radius, D, t + ' heal radius'), exact(s.heal.perS / hz, H, t + ' heal')] : [],
      hp: exact(s.hp, H, t + ' hp'), so: s.solid !== false,
      sx: exact(s.size[0], D, t + ' size'), sz: exact(s.size[2], D, t + ' size'),
      tr: s.trap ? [exact(s.trap.damage, H, t + ' trap damage'), countDown(s.trap.cooldownS), toD(s.trap.damage)] : [],
      wa: !!s.water,
    };
  }
  // healing a tick at home with n healing stations in reach: (HOME_REGEN + perS + perS ...) * dt, as the game sums it
  const heal = [];
  { let h = UNITS.HOME_REGEN; for (let n = 0; n <= healers[0][1].max; n++) { heal.push(toD(h * dt)); h += healers[0][1].heal.perS; } }
  const step = CONFIG.PLOT_SIZE + CONFIG.WILD;
  const fx = (v) => Math.round(v * D);
  const nt = {};
  for (const [t, n] of Object.entries(NODES)) nt[t] = { a: n.amount, fd: n.gives === 'food' && n.regrowS > 0, g: n.gives || '', rg: n.regrowS > 0 ? countDown(n.regrowS) : 0, tl: n.tool, wa: !!n.water };
  const mat = {};
  for (const [k, m] of Object.entries(MATERIALS)) mat[k] = [m.tier, m.tool || 0, m.weapon || 0];
  const wpn = [''];
  for (const w of WEAPONS.slice(1)) { if (MATERIALS[w.id]?.weapon !== w.tier) throw new Error('numbers: a weapon item is not its tier'); wpn.push(w.id); }
  const rec = {};
  for (const [k, r] of Object.entries(RECIPES)) rec[k] = { i: { ...r.in }, o: { ...r.out }, s: r.station || '' };
  const careReach = { eat: RAID.REACH, drink: NEEDS.thirst.reach, bed: P.bedReach, gnd: RAID.REACH + P.groundMore };
  const rc = {}, nr = {};
  for (const [k, r] of Object.entries(careReach)) { rc[k] = fx(r); nr[k] = fx(Math.max(0, r - P.careLess)); }
  const order = P.careOrder.map((n) => NEED.indexOf(n));
  if (order.some((i) => i < 0) || order.length !== NEED.length) throw new Error('numbers: the care order names a need the programs do not know');
  return {
    aggro: exact(UNITS.AGGRO, D, 'AGGRO'),
    atk,
    ballistaExtra: exact(P.ballistaReach, D, 'ballista reach beyond its range'),
    craftMax: P.craftMax,
    dbl: { p2: Array.from({ length: 53 }, (_, i) => 2 ** i) },
    fuel: { ...FUEL },
    hv: { inc: workOf.map((w) => toD(dt * w)), iv: [0, 1, 2].map((d) => toD(HARVEST.intervalS(d, 0))), near: fx(HARVEST.REACH - P.harvestLess), reach: fx(HARVEST.REACH) },
    loot: { drop: exact(UNITS.DEATH_DROP, 1000, 'DEATH_DROP'), pick: fx(P.lootPick), ttl: countDown(UNITS.LOOT_TTL_S) },
    mat,
    maxUnits: UNITS.MAX_PER_LAND,
    nav: {
      budget: PATH_EXPAND_BUDGET, callFuel: ERA.callFuel, cap: ERA.cap, cell: exact(CONFIG.NAV_CELL, D, 'NAV_CELL'), cells, d2: Math.round((Math.SQRT2 - 1) * SCALE.cost),
      diag: Math.round(Math.SQRT2 * SCALE.cost), freeFuel: ERA.freeFuel, inflate: exact(P.inflate, D, 'inflate'), keep: ERA.keep, margin: ERA.margin, max: P.pathMaxExpand,
      pathMin: ERA.pathMin, pathPart: ERA.pathPart, per: ERA.perInt, perTick: P.pathsPerTick, searchFuel: ERA.searchFuel, tile: ERA.tile, unit: SCALE.cost, w: exact(P.w, 1000, 'W'),
    },
    region: regionNumbers(units, P, D),
    near: {
      deliver: exact(RAID.REACH - P.deliverLess, D, 'deliver'), guard: exact(P.guardNear, D, 'guard near'), guardAt: exact(P.guardAt, D, 'guard at'),
      move: exact(P.moveNear, D, 'move near'), reach: exact(RAID.REACH, D, 'RAID.REACH'),
    },
    need: {
      ab: NEED.map((n) => toD(NEEDS[n].abroadAt)), bed: toD(NEEDS.energy.bedRecoverPerS * dt),
      dec: NEED.map((n) => [toD(NEEDS[n].decayPerS * 1 * dt), toD(NEEDS[n].decayPerS * NEEDS.WORK_MULT * dt)]),
      drink: countReach(NEEDS.thirst.drinkS), dt: toD(dt), eat: toD(NEEDS.hunger.eatS), fall: countReach(NEEDS.energy.zeroSleepS), food: toD(NEEDS.hunger.perFood),
      full: toD(100), gnd: toD(NEEDS.energy.groundRecoverPerS * dt), heal, hold: countDown(ORDER_HOLD_S), low: toD(NEEDS.LOW_AT),
      maxT: countUp(P.careMaxS), nofood: countDown(P.noFoodS), nr, order, rc, retry: countDown(P.careRetryS),
      seek: NEED.map((n) => toD(NEEDS[n].seekAt)), start: toD(NEEDS.START), stuck: countUp(P.careStuckS), until: toD(P.eatUntil), wake: toD(NEEDS.energy.wakeAt),
      work: [...P.workStates].sort(), zero: ['hunger', 'thirst'].map((n) => toD(NEEDS[n].zeroDamagePerS * dt)), zr: ['hunger', 'thirst'].map((n) => exact(NEEDS[n].zeroDamagePerS, 1000, n + ' zero damage')),
    },
    nt,
    rec,
    regen: exact(UNITS.HOME_REGEN / hz, H, 'HOME_REGEN'),
    repath: countDown(P.repathS),
    repl: fx(P.replaceNode),
    retaliate: countDown(P.retaliateS),
    scale: { ...SCALE },
    shot: { pad: exact(P.boxPad, D, 'box pad'), step: exact(P.shotStep, D, 'SHOT_STEP') },
    slack: exact(P.goalSlack, D, 'GOAL_SLACK'),
    solid: { cells: Math.ceil(CONFIG.PLOT_SIZE / P.solidGrid), grid: exact(P.solidGrid, D, 'SOLID_GRID'), maxY: exact(PART.SOLID_MAX_Y, D, 'SOLID_MAX_Y'), minY: exact(PART.SOLID_MIN_Y, D, 'SOLID_MIN_Y') },
    stations,
    store: { base: STORAGE.BASE, crate: STORAGE.PER_CRATE },
    stuck: countUp(P.stuckS),
    tick: { hz },
    units,
    world: { crater: CRATER_PLOT, grid: CONFIG.GRID, plot: exact(CONFIG.PLOT_SIZE, D, 'PLOT_SIZE'), plots: CONFIG.GRID * CONFIG.GRID, size: exact(WORLD_SIZE, D, 'WORLD_SIZE'), step: exact(step, D, 'plot step'), wild: exact(CONFIG.WILD, D, 'WILD') },
    wpn,
  };
}

/**
 * The numbers only the lands of row 9d need (land.era), apart from numbers.json, whose text row 9's recorded digests hold whole.
 * truce: the blocks (one a second) without a turn asked by its participant after which a land is in truce, the game's own two waits
 * one after the other: a silent land goes offline (world-chain.js OFFLINE_TICKS), and offline it enters truce (rules.js TRUCE.OFFLINE_S).
 */
export function landNumbers() {
  const all = buildNumbers(), only = (keys) => Object.fromEntries(keys.map((k) => [k, all[k]]));
  // three keys of chain.world, each read by what needs it: what falls is worked at in messages of 24,000, and most orders place parts
  const fall = ['cell', 'edge', 'gap', 'gate', 'girth', 'ground', 'per', 'point', 'refund', 'ridge', 'shape', 'side', 'square', 'squares'];
  const place = ['cells', 'call', 'eps', 'foot', 'gone', 'highest', 'lands', 'least', 'longest', 'parts', 'pile', 'radius', 'settle', 'solidFrom', 'solidTo', 'step', 'strength', 'top'];
  const kinds = ['crate', 'crew', 'grow', 'house', 'near', 'nodes', 'pileHit', 'pileNear', 'pileWait', 'plant', 'rad', 'rim', 'space', 'st', 'start', 'ttl', 'units', 'weapons', 'wet', 'words'];
  return { build: only([...fall, ...place]), claim: claimNumbers(), fall: only(fall), kinds: only(kinds), names: nameNumbers(), trade: tradeNumbers(), truce: Math.ceil(found('world-chain.js', /OFFLINE_TICKS: (\d+) \* HZ,/) + TRUCE.OFFLINE_S), wander: all.wander };
}
/**
 * The bounds of an order to build (blockchain/game/README.md, "Building"), the chain's own: `settle` what of its fuel (land.era `build`) may go into what fell before; `call` and `gone` the parts one order places and takes down; `cells` the
 * rows and cells of the walk grid that the solid parts of one order may stand on (`place` counts them before it does anything dear).
 */
export const BUILD = Object.freeze({ settle: 60000, call: 40, gone: 60, cells: 1600 });
/**
 * The bounds of trade (blockchain/game/README.md, "The market"), the chain's own: `asks` the requests of a land that may wait for the keeper; `ask` the fuel that must be
 * left to begin one of each kind, the most it can cost with what it writes at the run's end, and beside it, for what the run did before, `seat` for each other land, `gift` for each record, `line` for each offer
 * and record listed, `kind` for each kind of goods that a raid still has to reckon with or to write and `owe` for each load of its raiders (a message holds 24,000: one accept or cancel of the dearest kind, or several offers; no land's requests cost the others more); `order` what an
 * order to trade needs of its land's, `more` one after another in the same block; `rest` what a raid leaves to write its
 * end with; `untaken` the blueprints a land may have bought and not taken.
 */
export const TRADE = Object.freeze({ ask: Object.freeze({ accept: 14300, cancel: 9200, offer: 3200 }), asks: 4, drop: 150, gift: 600, kind: 30, line: 36, look: 3000, more: 24000, order: 76000, other: 8500, owe: 220, raid: 5500, rest: 2500, seat: 3000, untaken: 6 });
/** What chain.market and chain.plans need of the game (chain.world/trade): how many offers and blueprints, and how large. `each`: the most of one kind in a bag. */
function tradeNumbers() {
  const M = MARKET, step = CONFIG.PLOT_SIZE + CONFIG.WILD, each = found('rules.js', /export function bagValidate\(bag, \{ max = (\d+),/);
  return { ...TRADE, each, grid: CONFIG.GRID, step: exact(step, SCALE.pos, 'plot step'), plots: CONFIG.GRID ** 2, name: M.NAME_MAX, offer: M.MAX_BLUEPRINTS_PER_OFFER, offers: M.MAX_OFFERS_PER_PLAYER, one: PART.MAX_PER_PLOT, parts: M.MAX_STORED_PARTS, plans: M.MAX_BLUEPRINTS_PER_PLAYER };
}
/**
 * The bounds of claims (blockchain/game/README.md, "A land is claimed"), the chain's own: `all` the most places a scattering tries for all its nodes together, so that the dearest lot is within its
 * message's fuel (the game: 80 for each, which stays; a million lots drawn at random needed 59 at the most), `patience` the blocks for which a claim whose message was lost keeps its place, `rename` the blocks between two changes of names, `window` the blocks for which
 * chain.wild grants nothing of a plot whose land is about to begin (and as many again before it may ask for that a second time).
 * `AWAY`, of a land given up (README.md, "A land is given up"): `sends` the messages chain.claims sends a block at most, `stay` the blocks a plot stays closed after its land has: nothing said to that land lives longer.
 */
export const CLAIM = Object.freeze({ all: 90, patience: 20, rename: 60, window: 5 });
export const AWAY = Object.freeze({ sends: 4, stay: 20 });
/** How a claimed land begins (sim/world.js _claim, _scatter; sim/units.js _spawnUnit) and when one opens (sim/world-chain.js claimProblem), chain.world/claim: lengths in 1/10,000. */
function claimNumbers() {
  const D = SCALE.pos, world = 'world.js', units = 'units.js', chain = 'world-chain.js', half = CONFIG.PLOT_SIZE / 2;
  if (foundText(world, /const placed = this\._scatter\(START\.NODES, \{ (x0: o\.x \+ [\d.]+, x1: o\.x \+ PS - [\d.]+, z0: o\.z \+ [\d.]+, z1: o\.z \+ PS - [\d.]+) \}/) !== 'x0: o.x + 1.5, x1: o.x + PS - 1.5, z0: o.z + 1.5, z1: o.z + PS - 1.5') throw new Error('numbers: where a claimed land has its nodes has changed');
  // a settler of claims.era whose place a node covers stands at the least distance from the stockpile, where none may be (the game looks for the nearest free place)
  const clear = found(world, /dist\(x, z, sp\.x, sp\.z\) < ([\d.]+)\);/), out = found(units, /const a = this\.rng\.next\(\) \* TAU, r = ([\d.]+) \+ this\.rng\.next\(\);/), wide = Math.max(...Object.keys(START.NODES).map((k) => NODES[k].radius || 0));
  if (out + wide + found('nav.js', /setGroup\(groupId, shapes, inflate = ([\d.]+)\)/) + CONFIG.NAV_CELL * Math.SQRT1_2 > clear) throw new Error('numbers: a new settler could stand on a node');
  return {
    // a land given up (sim/world.js RECLAIM), in blocks of a second: without a turn for more than `empty` when nothing is built on it, `built` when something is; looked at once in `every`
    ...CLAIM, away: { ...AWAY, built: RECLAIM.BUILT_MS / 1000, empty: RECLAIM.EMPTY_MS / 1000, every: RECLAIM.EVERY_TICKS / CONFIG.TICK_HZ },
    clear: exact(clear, D, 'how far from the stockpile'), colors: Array.from({ length: CONFIG.GRID ** 2 }, (_, p) => landColor(p)), crater: CRATER_PLOT,
    every: found(chain, /LAND_INTERVAL_TICKS: (\d+) \* HZ,/), hp: toD(UNITS.settler.hp), lands: CONFIG.GRID ** 2 - 1, margin: exact(found(world, /START\.NODES, \{ x0: o\.x \+ ([\d.]+), x1/), D, 'margin'), needs: NEED_KINDS.settler.map(() => toD(NEEDS.START)),
    // [kind, how many, how much each holds, the radius that blocks the way, is it water?]
    nodes: Object.entries(START.NODES).map(([k, n]) => [k, n, NODES[k].amount || 0, exact(NODES[k].radius || 0, D, k + ' radius'), !!NODES[k].water]),
    out: [exact(out, D, 'the least a new settler stands from the stockpile'), D], pile: exact(half, D, 'stockpile'),
    settlers: START.SETTLERS, spacing: exact(found(world, /const NODE_SPACING = ([\d.]+);/), D, 'NODE_SPACING'), stock: { ...START.STOCK }, tries: found(world, /attempt < (\d+); attempt\+\+/),
  };
}
/** The nodes of the wild and of the crater (sim/world.js _generateWild, _wildStrips, _craterRect, _scatter), of chain.terrain: lengths in 1/10,000; nodes as claimNumbers has them. */
function wildNumbers() {
  const D = SCALE.pos, world = 'world.js', lines = (o) => Object.entries(o).map(([k, n]) => [k, n, NODES[k].amount || 0, exact(NODES[k].radius || 0, D, k + ' radius'), !!NODES[k].water]);
  const crater = foundText(world, /_craterRect\(\) \{\s*const o = this\.origins\[CRATER_PLOT\];\s*return \{ (.*) \};/), e = found(world, /return \{ x0: o\.x \+ ([\d.]+), x1: o\.x \+ PS - [\d.]+, z0/);
  if (crater !== `x0: o.x + ${e}, x1: o.x + PS - ${e}, z0: o.z + ${e}, z1: o.z + PS - ${e}`) throw new Error('numbers: where the crater has its nodes has changed');
  const strips = foundText(world, /_wildStrips\(\) \{([\s\S]*?)\n {2}\}/).match(/out\.push\((.*)\);/g) || [];
  if (strips.join('\n') !== 'out.push({ x0: a * step + m, x1: a * step + W - m, z0: W + b * step + m, z1: W + b * step + PS - m });\nout.push({ x0: W + b * step + m, x1: W + b * step + PS - m, z0: a * step + m, z1: a * step + W - m });') throw new Error('numbers: where the strips of the wild lie has changed');
  const spacing = found(world, /const NODE_SPACING = ([\d.]+);/), margin = found(world, /const W = CONFIG\.WILD, step = PS \+ W, m = ([\d.]+), out = \[\];/);
  // (what chain.terrain rests on: no strip reaches another, nor the crater, and what blocks the way in one reaches no other plot's frame)
  const wide = Math.max(...Object.values(NODES).map((n) => n.radius || 0)) + found('nav.js', /setGroup\(groupId, shapes, inflate = ([\d.]+)\)/);
  if (2 * margin * Math.SQRT2 < spacing || margin + e < spacing || Math.min(margin, e) < wide) throw new Error('numbers: the strips of the wild and the crater lie too near each other');
  return { crater: { margin: exact(e, D, 'the margin of the crater'), nodes: lines(WILD.CRATER) }, spacing: exact(spacing, D, 'NODE_SPACING'), strip: { margin: exact(margin, D, 'the margin of a strip'), nodes: lines(WILD.PER_STRIP) }, tries: found(world, /attempt < (\d+); attempt\+\+/) };
}
/** What names are (sim/world.js cleanName, _uniqueName, setLandInfo), chain.world/names: the characters it leaves out, those it takes for a space, and the lengths. */
function nameNumbers() {
  const world = 'world.js', all = Array.from({ length: 65536 }, (_, i) => String.fromCharCode(i)), control = (c) => /[\u0000-\u001f\u007f]/.test(c); // eslint-disable-line no-control-regex
  const same = [...new Set([...source(world).matchAll(/\/\[(\\u0000-\\u001f\\u007f)\]\/g/g)].map((m) => m[1]))];
  if (same.length !== 1) throw new Error('numbers: the characters a name may not have are written otherwise');
  return { blank: all.filter((c) => trimWs(c) === '').join(''), control: all.filter(control).join(''), description: found(world, /str\(description, (\d+), 'description'\)/), land: found(world, /str\(name, (\d+), 'name'\)/), max: found(world, /const NAME_MAX = (\d+);/), raw: found('world-chain.js', /a\.name\.length > (\d+)/), stem: found(world, /Math\.min\((\d+), NAME_MAX - suffix\.length\)/) };
}
/** What chain.build needs of the game (blockchain/game/build.era; chain.world/build), lengths in 1/10,000, health in thousandths. */
function buildNumbers() {
  const D = SCALE.pos, H = SCALE.hp, world = 'world.js', hz = CONFIG.TICK_HZ, each = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v, k)]));
  const shapes = { cone: 2, pyramid: 2, sphere: 2, wedge: 1 }, footMin = found(world, /const NODE_MIN_R = ([\d.]+);/), grid = found(world, /const SOLID_GRID = (\d+);/);
  if (foundText(world, /if \((s\.shape === 'cone' \|\| s\.shape === 'pyramid' \|\| s\.shape === 'sphere')\)/) === '') throw new Error('numbers: what holds a part has changed');
  return {
    ...BUILD,
    cell: exact(CONFIG.NAV_CELL, D, 'NAV_CELL'), crate: STORAGE.PER_CRATE, crew: UNITS.MAX_PER_LAND, edge: exact(CONFIG.WILD, D, 'WILD'), eps: exact(found(world, /const GROUND_EPS = ([\d.]+);/), D, 'GROUND_EPS'),
    foot: each(NODES, (n, k) => exact(Math.max(footMin, n.radius || 0, (n.size || 0) / 2), D, k + ' foot')), gap: exact(PART.SUPPORT_GAP, D, 'SUPPORT_GAP'), gate: PART.GATE_HP_MULT,
    girth: exact(found('nav.js', /setGroup\(groupId, shapes, inflate = ([\d.]+)\)/), D, 'inflate'), ground: exact(CONFIG.PLOT_SIZE, D, 'PLOT_SIZE'),
    grow: { bush: [countDown(NODES.bush.regrowS), NODES.bush.amount], tree: [countDown(NODES.tree.regrowS), NODES.tree.amount] }, highest: exact(Math.max(...Object.values(MAX_TOP)), D, 'MAX_Y'), house: UNITS.BASE_HOUSING,
    lands: CONFIG.GRID, least: exact(PART.MIN_SIZE, D, 'MIN_SIZE'), longest: exact(PART.MAX_SIZE, D, 'MAX_SIZE'), near: exact(found(world, /d < Math\.max\(([\d.]+), nodeFootR/), D, 'the nearest a plant stands'), nodes: START.MAX_NODES_PER_PLOT,
    parts: PART.MAX_PER_PLOT, per: PART.UNITS_PER_M3, pile: exact(found(world, /const STOCKPILE_R = ([\d.]+);/), D, 'STOCKPILE_R'),
    pileHit: STOCKPILE_MOVE.AFTER_ATTACK_S * hz, pileNear: exact(STOCKPILE_MOVE.FOREIGN_NEAR, D, 'FOREIGN_NEAR'), pileWait: STOCKPILE_MOVE.COOLDOWN_S * hz, radius: Object.fromEntries(['animal', 'ballista', 'settler'].map((k) => [k, exact(UNITS[k].radius, D, k + ' radius')])), plant: { bush: START.PLANT_BUSH_COST, tree: START.PLANT_TREE_COST },
    point: exact(found(world, /const POINT_SUPPORT_R = ([\d.]+);/), D, 'POINT_SUPPORT_R'), rad: each(NODES, (n, k) => exact(n.radius || 0, D, k + ' radius')), refund: exact(PART.REFUND, 1000, 'REFUND'),
    ridge: exact(found(world, /const WEDGE_RIDGE = ([\d.]+);/), D, 'WEDGE_RIDGE'), rim: exact(found(world, /num\(x, ([\d.]+), PS - [\d.]+, 'x'\);/), D, 'how far from the edge a plant stands'),
    shape: each(SHAPES, (s, k) => [exact(s.fill, 1000, k + ' fill'), shapes[k] || 0]), side: Math.round((CONFIG.PLOT_SIZE + 2 * CONFIG.WILD) / CONFIG.NAV_CELL), solidFrom: exact(PART.SOLID_MIN_Y, D, 'SOLID_MIN_Y'), solidTo: exact(PART.SOLID_MAX_Y, D, 'SOLID_MAX_Y'),
    space: exact(2 * (NODES.tree.radius + found(world, /PLANT_SPACING = 2 \* \(NODES\.tree\.radius \+ ([\d.]+)\)/)) + found(world, /PLANT_SPACING = 2 \* \(NODES\.tree\.radius \+ [\d.]+\) \+ ([\d.]+);/), D, 'PLANT_SPACING'),
    square: exact(grid, D, 'SOLID_GRID'), squares: Math.ceil(CONFIG.PLOT_SIZE / grid),
    st: each(STATIONS, (s, k) => ({ cost: s.cost, hl: s.heal ? [exact(s.heal.radius, D, k + ' heal radius')] : [], hp: exact(s.hp, H, k + ' hp'), max: s.max, so: s.solid !== false, sx: exact(s.size[0], D, k + ' size'), sz: exact(s.size[2], D, k + ' size'), tr: s.trap ? [exact(s.trap.damage, H, k + ' trap damage'), countDown(s.trap.cooldownS), toD(s.trap.damage)] : [], wa: !!s.water })),
    start: toD(NEEDS.START), step: exact(CONFIG.PLOT_SIZE + CONFIG.WILD, D, 'plot step'), strength: { ...STRENGTH }, top: each(MAX_TOP, (v, k) => exact(v, D, k + ' top')), ttl: countDown(UNITS.LOOT_TTL_S),
    units: each(Object.fromEntries(['animal', 'ballista', 'settler'].map((k) => [k, UNITS[k]])), (u, k) => ({ cost: u.cost, hd: toD(u.hp), nk: NEED_KINDS[k].length, r: exact(u.radius, D, k + ' radius'), step: Math.ceil(u.speed / hz * D) })),
    wander: countReach(UNITS.WANDERER_S), weapons: ['', ...WEAPONS.slice(1).map((w) => w.id)], wet: each(NODES, (n) => !!n.water), words: found(world, /st\.text = given\(text\) \? str\(text, (\d+), 'text'\)/),
  };
}
/** What notices.js says and when (sim/world.js _notice, sim/needs.js, sim/units.js): the game's texts with their `${}`, the pauses in ticks, and the names they hold. No program reads any of it. */
function noticeNumbers() {
  const hz = CONFIG.TICK_HZ, needs = 'needs.js', units = 'units.js', world = 'world.js', lower = (t) => t.charAt(0).toLowerCase() + t.slice(1), each = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v, k)]));
  const names = (re) => foundText(units, re).split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean), plain = (file, key) => foundText(file, new RegExp(`'${key}', '([^']+)'`));
  return {
    goods: each(MATERIALS, (m) => lower(m.name)), harm: ['hunger', 'thirst'].map((k) => NEEDS[k].zeroDamagePerS), needs: each(NODES, (n) => n.tool || 0), nodes: each(NODES, (n) => n.name), nofood: gameNumbers().need.nofood,
    pause: { land: found(needs, /const NOTICE_S = (\d+);/) * hz, short: found(world, /'refund-full', '[^']+', (\d+)\)/) * hz, unit: found(needs, /const DYING_NOTICE_S = (\d+);/) * hz, usual: found(world, /_notice\(playerId, key, text, cooldownS = (\d+)\)/) * hz },
    texts: {
      'advice-hunger': foundText(units, /const advice = cause === 'hunger' \? '([^']+)'/), 'advice-thirst': foundText(units, /const advice = .* : cause === 'thirst' \? '([^']+)'/), attacked: plain(units, 'attacked'), collapse: foundText(needs, /`collapse:\$\{u\.id\}`, `([^`]+)`/),
      death: foundText(units, /`death:\$\{u\.id\}`, `([^`]+)`/), 'dying-hunger': foundText(needs, /`dying:\$\{u\.id\}`, cause === 'thirst' \? `[^`]+` : `([^`]+)`/), 'dying-thirst': foundText(needs, /`dying:\$\{u\.id\}`, cause === 'thirst' \? `([^`]+)`/), full: plain(units, 'full'),
      'how-hunger': foundText(units, /const how = cause === 'hunger' \? '([^']+)'/), 'how-thirst': foundText(units, /const how = .* : cause === 'thirst' \? '([^']+)'/), 'no-food': plain(needs, 'no-food'), 'no-water': plain(needs, 'no-water'), raided: foundText(units, /'raided', `([^`]+)`, 5\)/), 'refund-full': plain(world, 'refund-full'),
      tool: foundText(units, /`tool:\$\{node\.type\}`, `([^`]+)`/), 'truce-node': plain(units, 'truce-node'), 'truce-raid': plain(units, 'truce-raid'), 'truce-target': plain(units, 'truce-target'), wanderer: foundText(units, /`wanderer:\$\{u\.id\}`, `([^`]+)`/),
    },
    tools: Object.fromEntries(Object.entries(MATERIALS).filter(([, m]) => m.tool).map(([k, m]) => [k, m.tool])), unitNames: { animal: names(/const DOG_NAMES = \[([^\]]+)\];/), settler: names(/const SETTLER_NAMES = \[([^\]]+)\];/) }, units: each(UNITS, (u) => u.name),
  };
}
/**
 * What the player's AI is told of the game (sim/tools.js: INSTRUCTIONS, the tools' descriptions, the notes of get_rules) where it is not so on the chain: [old, new], each old text found exactly once in
 * the text it is of or the making fails, so that a change of the game's words is looked at here. numbers: LAND_NUMBERS.
 */
const CHAIN_WORDS = ({ call, truce, rename, empty, built, wait }) => ({
  INSTRUCTIONS: [
    ['Placement is atomic: if one part is invalid or unaffordable the whole call fails and nothing is placed (up to 200 parts per call, 600 per land).', `A call is tried whole before anything is built: if one part is invalid or unaffordable the whole call fails and nothing is placed (up to 200 parts per call, 600 per land). The World takes at most ${call} parts of a land in a block, so a larger call is built a piece a second and answered after the last; if something in the way stops a later piece, the error says what stands and what does not.`],
    ['A land whose owner has been offline for a minute is in truce (cannot be hurt or raided).', `A land lives by its player's browser tab: after ${truce} s without it the land is in truce (cannot be hurt or raided, and it stands still). After ${empty} minutes without it a land with no buildings is given up for good, and one with buildings after ${built} days.`],
    ['market_offer escrows what you give; market_accept swaps atomically.', 'market_offer escrows what you give; market_accept swaps all or nothing; both are answered some two seconds later, when the market has decided, and what a trade brings is in stock a second after that.'],
    ['Check get_land again.', 'Check get_land again once the last call was answered.'],
    ['A call that changes your land is a signed order of the land, answered once the World\'s next block holds it (about a second); read-only calls answer at once.', `A call that changes your land is a signed order of the land: it takes effect with the World's next block and is answered then (about a second); read-only calls and dry runs answer at once. Orders to units are taken up a block later. If no block took a call within ${wait} s the answer says so, and whether it may still be applied: look with get_land before you repeat it.`],
    ['The World pauses while nobody with a land has it open, and a call may then fail with the reason and when to try again: do what the error says.', 'The World pauses while nobody has it open.'],
    ['Several calls sent at once are answered together in the next block; fewer, larger calls are better (place_parts takes 200 parts).', 'Several calls sent at once are done in the order you sent them, as many a block as the land has room for; fewer, larger calls are better (place_parts takes 200 parts).'],
  ],
  place_parts: [['atomically (all or nothing), up to 200 per call.', `up to 200 per call: all are tried first, and if one does not go nothing is placed.`], ['In the World the answer comes about a second later (one block); a dry run answers at once.', `The answer comes with the World's next block, about a second later, and about a second later still for each further ${call} parts: if something stops a later piece the error says what stands. A dry run answers at once.`]],
  remove_parts: [['parts left unsupported collapse too.', 'parts left unsupported collapse too (in the seconds after).']],
  craft: [['Craft instantly: needs', 'Craft (done with the next block): needs']],
  order_units: [['x,z are WORLD coordinates.', 'x,z are WORLD coordinates. The units take it up a second after the answer. gather: any node get_land or get_world lists.']],
  set_land_info: [['banner color (#rrggbb; your units wear it)', `banner color (#rrggbb; your units wear it): these three change once in ${rename} s,`]],
  place_blueprint: [['Costs materials like any parts.', `Costs materials like any parts; more than ${call} parts are built a piece a second, as with place_parts.`]],
  market_offer: [['which cancels the offer).', 'which cancels the offer). Answered when the market has decided, some two seconds later.']],
  market_accept: [['Accept an open offer: atomic swap;', 'Accept an open offer: all or nothing, answered when the market has decided, some two seconds later;']],
  get_world: [['In the World the other lands', 'The other lands']],
  notes: {
    truce: [['A land whose owner was offline for 60s cannot be damaged or raided.', `A land that its player's tab has not kept for ${truce}s cannot be damaged or raided, and stands still. After ${empty} minutes without it a land with no buildings is given up, one with buildings after ${built} days.`]],
    crafting: [['Instant; needs', 'Done with the next block; needs']],
    orders: [['idle, home,', 'Taken up a second after the answer: idle, home,']],
    needs: [['your order interrupts eating, drinking or sleeping at once', 'your order interrupts eating, drinking or sleeping when it is taken up']],
  },
});
/** The game as a page and a player's AI have it (game-rules.js): RULES, sizes, limits, the plot nobody holds, the eras, the tools' names and words. What the chain has otherwise is put in: when a truce begins, and CHAIN_WORDS. */
function gameRules() {
  const L = landNumbers(), hz = CONFIG.TICK_HZ, { call } = L.build, truce = L.truce, wait = 20, words = CHAIN_WORDS({ call, truce, rename: L.claim.rename, empty: L.claim.away.empty / 60, built: L.claim.away.built / 86400, wait });
  const said = (what, text, list = []) => list.reduce((t, [a, b]) => { if (t.split(a).length !== 2) throw new Error(`the game's words have changed (${what}): ${a}`); return t.replace(a, () => b); }, text);
  const world = new World({ storage: null }), plain = ({ id, public: p, ...plot }) => plot, tools = TOOLS.map((t) => ({ name: t.name, description: said(t.name, t.description, words[t.name]) }));
  const notes = callTool({ players: new Map([['a', {}]]), touch() {} }, 'a', 'get_rules', {}).notes, eras = foundText('rules.js', /export function eraOf\([^)]*\) \{([\s\S]*?)\n\}/);
  for (const [k, list] of Object.entries(words.notes)) notes[k] = said('notes.' + k, notes[k], list);
  return {
    ERAS: [...eras.matchAll(/'([A-Z][a-z]+(?: Age)?)'/g)].map((m) => m[1]), INSTRUCTIONS: said('INSTRUCTIONS', INSTRUCTIONS, words.INSTRUCTIONS), MARKET, NOTES: notes, RULES: { ...JSON.parse(JSON.stringify(SIM_RULES.RULES)), TRUCE: { ...TRUCE, OFFLINE_S: truce } }, TOOLS: tools,
    GAME: { crater: CRATER_PLOT, defence: { far: found('tools.js', /const DEFENCE_R = (\d+);/), most: found('tools.js', /const DEFENCE_MAX = (\d+);/), near: found('tools.js', /const NEAR_LAND = (\d+);/) }, empty: plain(world.plots[0]), emptyCrater: plain(world.plots[CRATER_PLOT]), foodWarn: FOOD_WARN_MIN, ground: found('world.js', /const GROUND_EPS = ([\d.]+);/), grid: CONFIG.GRID, hz, item: MAX_ITEM, land: CONFIG.PLOT_SIZE, name: found('world.js', /const NAME_MAX = (\d+);/), pile: found('world.js', /const STOCKPILE_R = ([\d.]+);/), tall: Math.max(...Object.values(MAX_TOP)), texts: { ...TEXT_MAX }, untrusted: UNTRUSTED, wait, wild: CONFIG.WILD, world: WORLD_SIZE },
  };
}
export const GAME_RULES_FILE = path.join(here, 'game-rules.js');
const rulesText = () => `// Made by numbers.mjs gameRules() from sim/: the game as a page and a player's AI have it (page.js, orders.js, tools.js). A module, so that a browser's worker reads it too.\n${Object.entries(gameRules()).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `export const ${k} = ${plainText(v)};\n`).join('')}`;
export const LAND_NUMBERS_FILE = path.join(here, 'lands-numbers.js');
const plainText = (x) => JSON.stringify(x).replace(/[^ -~]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const landText = () => `// Made by numbers.mjs landNumbers() from sim/: the numbers only chain.land needs. A module, so that a browser's worker reads it too.\nexport const LAND_NUMBERS = Object.freeze(${plainText(landNumbers())});\n// The nodes of the wild and of the crater (wildNumbers), of chain.terrain.\nexport const WILD_NUMBERS = Object.freeze(${plainText(wildNumbers())});\n// And what notices.js says (noticeNumbers).\nexport const NOTICES = Object.freeze(${plainText(noticeNumbers())});\n`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = JSON.stringify(gameNumbers(), null, 1) + '\n';
  for (const [file, more] of [[LAND_NUMBERS_FILE, landText()], [GAME_RULES_FILE, rulesText()]]) {
    if (!process.argv.includes('--check')) { fs.writeFileSync(file, more); continue; }
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (old !== more) { console.log(path.basename(file) + ' is not what the game gives now: run node blockchain/game/numbers.mjs'); process.exitCode = 1; }
  }
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(NUMBERS_FILE) ? fs.readFileSync(NUMBERS_FILE, 'utf8') : '';
    if (now !== text) { console.log('numbers.json is not what the game gives now: run node blockchain/game/numbers.mjs'); process.exitCode = 1; } else console.log('numbers.json is what the game gives');
  } else { fs.writeFileSync(NUMBERS_FILE, text); console.log('wrote ' + NUMBERS_FILE); }
}
