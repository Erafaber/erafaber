// The numbers of the game that movement and combat need, as integers of the scale of blockchain/game/README.md,
// generated from the game itself: sim/rules.js and sim/config.js (imported), and the few constants of
// sim/units.js, sim/nav.js and sim/world.js that those modules keep to themselves (read from their source text,
// each by a pattern that must match exactly; a change of the game that moves one fails here, never silently).
// A tool and a test may import this file; nothing in blockchain/src does. The Era programs never hold a number of
// the game: setup writes this record into the state (game/num) and they read it there.
//
//   node blockchain/game/numbers.mjs            writes blockchain/game/numbers.json
//   node blockchain/game/numbers.mjs --check    fails unless numbers.json is what the game gives now
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, WORLD_SIZE, CRATER_PLOT } from '../../sim/config.js';
import { UNITS, WEAPONS, RAID, STATIONS, PART } from '../../sim/rules.js';
import { TICK_DT } from '../../sim/world.js';
import { PATH_EXPAND_BUDGET } from '../../sim/units.js';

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
export const ERA = Object.freeze({ tile: 48, perInt: 8, margin: 24, cap: 4000, pathPart: 80, pathMin: 20, searchFuel: 2000, callFuel: 400, freeFuel: 60, keep: 16 });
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
 */
export const FUEL = Object.freeze({
  run: 12000, save: 3000, plot: 300, unit: 400, unitW: 400, point: 12, shot: 400, shotW: 400, pq: 60, at: 30,
  tick: 2000, tickU: 120, uTick: 600, combat: 200, move: 300, strike: 250, resolve: 150, hit: 150, fire: 400,
  walk: 500, foeFix: 60, foe: 40, stn: 150, rayFix: 300, ray: 120, solid: 100,
  solidIx: 150, blk: 400, blkPart: 300, blkIx: 8, blkW: 300, blkWPart: 300, blkWIx: 6, blkNd: 60, tile: 250, tileW: 250,
  shotT: 600, shotScan: 40, sub: 400, dst: 3000, dPart: 300, dIx: 40, dCell: 20, cell: 150, node: 60, rfix: 300, rcell: 150, ev: 150,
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
/** The game's private constants and inline numbers that movement and combat use. */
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
    hitPad: found('units.js', /UNITS\[f\.kind\]\.radius \+ ([\d.]+)\)/),
    boxPad: found('units.js', /pointInBox\(s\.x, s\.z, this\._targetBox\(t\), ([\d.]+)\)/),
    lifeExtra: found('units.js', /_left: w\.range \+ ([\d.]+) \+ flee/),
    fleeExtra: found('units.js', /UNITS\[t\.unit\.kind\]\.speed \* \(w\.range \+ ([\d.]+)\)\) \/ w\.speed/),
    ballistaReach: found('units.js', /u\.kind === 'ballista' \? this\._weaponOf\(u\)\.range \+ ([\d.]+) : Infinity/),
    inflate: found('nav.js', /setGroup\(groupId, shapes, inflate = ([\d.]+)\)/),
    w: found('nav.js', /const W = ([\d.]+);/),
    solidGrid: found('world.js', /const SOLID_GRID = (\d+);/),
  };
}

/** v times scale, which must be a whole number (else the scale cannot hold the game's number exactly). */
function exact(v, scale, what) {
  const x = v * scale, r = Math.round(x);
  if (Math.abs(x - r) > 1e-7) throw new Error(`numbers: ${what} = ${v} is not a whole number of 1/${scale}`);
  return r;
}
// The game counts time in seconds of floats, a tick at a time (TICK_DT); the chain counts ticks. Each duration is
// the number of ticks the game's own float sequence takes, so the two count the same ticks (README.md, "Time").
/** Ticks until a countdown set to `s` and lowered by TICK_DT each tick is <= 0 (cooldowns, repath, trap). */
export function countDown(s) { let t = s, k = 0; do { t -= TICK_DT; k++; } while (!(t <= 0) && k < 1e6); return k; }
/** Ticks until a count from 0 raised by TICK_DT each tick is > `s` (stuck). */
export function countUp(s) { let t = 0, k = 0; do { t += TICK_DT; k++; } while (!(t > s) && k < 1e6); return k; }
/** Sub-steps a shot lives: its flight `left` lowered by travel / steps each sub-step until <= 0. */
export function lifeOf(left, speed, steps) { const travel = speed * TICK_DT; let l = left, k = 0; do { l -= travel / steps; k++; } while (!(l <= 0) && k < 1e6); return k; }

/** The record setup writes into game/num. */
export function gameNumbers() {
  const P = privateNumbers(), D = SCALE.pos, H = SCALE.hp, hz = CONFIG.TICK_HZ;
  const cells = Math.ceil(WORLD_SIZE / CONFIG.NAV_CELL - 1e-9);
  if (cells % ERA.tile !== 0 || ERA.tile % ERA.perInt !== 0) throw new Error('numbers: the walk grid does not divide into tiles');
  const perTick = (speed, what) => exact(speed / hz, D, what);
  const kinds = ['settler', 'animal', 'ballista'];
  // attack profiles: 0..2 a settler's weapon by tier, 3 the guard dog, 4 the ballista
  const profiles = [...WEAPONS.map((w) => ({ name: 'weapon ' + w.tier, ...w })), { name: 'animal', ...UNITS.animal.attack }, { name: 'ballista', ...UNITS.ballista.attack }];
  const atk = profiles.map((a) => {
    const speed = a.speed || 0, travel = speed * TICK_DT, steps = speed > 0 ? Math.max(1, Math.ceil(travel / P.shotStep)) : 0;
    const life = {};
    if (speed > 0) {
      for (const k of kinds) life[k] = lifeOf(a.range + P.lifeExtra + (UNITS[k].speed * (a.range + P.fleeExtra)) / speed, speed, steps);
      life.thing = lifeOf(a.range + P.lifeExtra + 0, speed, steps);
    }
    return { cd: countDown(a.cooldownS), dmg: exact(a.damage, H, a.name + ' damage'), lf: life, rng: exact(a.range, D, a.name + ' range'), spd: perTick(speed, a.name + ' speed'), stp: steps, vs: exact(a.vsParts ?? 1, 1000, a.name + ' vsParts') };
  });
  const units = {};
  for (const k of kinds) {
    const u = UNITS[k];
    units[k] = { atk: k === 'settler' ? -1 : k === 'animal' ? 3 : 4, carry: u.carry, hit: exact(u.radius + P.hitPad, D, k + ' hit radius'), hp: exact(u.hp, H, k + ' hp'), r: exact(u.radius, D, k + ' radius'), step: perTick(u.speed, k + ' speed') };
  }
  const stations = {};
  for (const [t, s] of Object.entries(STATIONS)) {
    stations[t] = {
      hl: s.heal ? [exact(s.heal.radius, D, t + ' heal radius'), exact(s.heal.perS / hz, H, t + ' heal')] : [],
      hp: exact(s.hp, H, t + ' hp'), so: s.solid !== false,
      sx: exact(s.size[0], D, t + ' size'), sz: exact(s.size[2], D, t + ' size'),
      tr: s.trap ? [exact(s.trap.damage, H, t + ' trap damage'), countDown(s.trap.cooldownS)] : [],
    };
  }
  const step = CONFIG.PLOT_SIZE + CONFIG.WILD;
  return {
    aggro: exact(UNITS.AGGRO, D, 'AGGRO'),
    atk,
    ballistaExtra: exact(P.ballistaReach, D, 'ballista reach beyond its range'),
    fuel: { ...FUEL },
    maxUnits: UNITS.MAX_PER_LAND,
    nav: {
      budget: PATH_EXPAND_BUDGET, callFuel: ERA.callFuel, cap: ERA.cap, cell: exact(CONFIG.NAV_CELL, D, 'NAV_CELL'), cells, d2: Math.round((Math.SQRT2 - 1) * SCALE.cost),
      diag: Math.round(Math.SQRT2 * SCALE.cost), freeFuel: ERA.freeFuel, inflate: exact(P.inflate, D, 'inflate'), keep: ERA.keep, margin: ERA.margin, max: P.pathMaxExpand,
      pathMin: ERA.pathMin, pathPart: ERA.pathPart, perTick: P.pathsPerTick, searchFuel: ERA.searchFuel, row: cells / ERA.tile, tiles: (cells / ERA.tile) * cells, unit: SCALE.cost, w: exact(P.w, 1000, 'W'),
    },
    near: {
      deliver: exact(RAID.REACH - P.deliverLess, D, 'deliver'), guard: exact(P.guardNear, D, 'guard near'), guardAt: exact(P.guardAt, D, 'guard at'),
      move: exact(P.moveNear, D, 'move near'), reach: exact(RAID.REACH, D, 'RAID.REACH'),
    },
    regen: exact(UNITS.HOME_REGEN / hz, H, 'HOME_REGEN'),
    repath: countDown(P.repathS),
    retaliate: countDown(P.retaliateS),
    scale: { ...SCALE },
    shot: { pad: exact(P.boxPad, D, 'box pad'), step: exact(P.shotStep, D, 'SHOT_STEP') },
    slack: exact(P.goalSlack, D, 'GOAL_SLACK'),
    solid: { cells: Math.ceil(CONFIG.PLOT_SIZE / P.solidGrid), grid: exact(P.solidGrid, D, 'SOLID_GRID'), maxY: exact(PART.SOLID_MAX_Y, D, 'SOLID_MAX_Y'), minY: exact(PART.SOLID_MIN_Y, D, 'SOLID_MIN_Y') },
    stations,
    stuck: countUp(P.stuckS),
    tick: { hz },
    units,
    world: { crater: CRATER_PLOT, grid: CONFIG.GRID, plot: exact(CONFIG.PLOT_SIZE, D, 'PLOT_SIZE'), plots: CONFIG.GRID * CONFIG.GRID, size: exact(WORLD_SIZE, D, 'WORLD_SIZE'), step: exact(step, D, 'plot step'), wild: exact(CONFIG.WILD, D, 'WILD') },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = JSON.stringify(gameNumbers(), null, 1) + '\n';
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(NUMBERS_FILE) ? fs.readFileSync(NUMBERS_FILE, 'utf8') : '';
    if (now !== text) { console.log('numbers.json is not what the game gives now: run node blockchain/game/numbers.mjs'); process.exitCode = 1; } else console.log('numbers.json is what the game gives');
  } else { fs.writeFileSync(NUMBERS_FILE, text); console.log('wrote ' + NUMBERS_FILE); }
}
