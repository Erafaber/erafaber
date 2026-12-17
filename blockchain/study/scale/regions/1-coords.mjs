// node blockchain/study/scale/regions/1-coords.mjs [--side 72]
// Positions local to a region (REPORT.md, "1"): the largest value of every kind of product the game's maths makes
// (blockchain/game/game.era and the box's path search, blockchain/src/paths.js), computed exactly (BigInt) from the
// game's own numbers (blockchain/game/numbers.json), for a planet in one frame and for a region of `side` world units
// whose programs see their own region and its 8 neighbours in the region's frame (coordinates from -side to 2 side).
// "derived": nothing here is timed; every bound is arithmetic on numbers read from the game.
import fs from 'node:fs';
import path from 'node:path';
import { chainRoot, arg } from './lib.mjs';

const NUM = JSON.parse(fs.readFileSync(path.join(chainRoot, 'game', 'numbers.json'), 'utf8'));
const { LIMITS_V3 } = await import('../../../src/limits.js');
const MAX = 2n ** 53n - 1n;
const POS = BigInt(NUM.scale.pos), TRIG = BigInt(NUM.scale.trig), CELL = BigInt(NUM.nav.cell);
const n = (x) => x.toLocaleString('en-US');
const rngMax = BigInt(Math.max(...NUM.atk.map((a) => a.rng)) + NUM.ballistaExtra + Math.max(...Object.values(NUM.units).map((k) => k.r)));
const spdMax = BigInt(Math.max(...NUM.atk.map((a) => a.spd)));
const stepMax = BigInt(Math.max(...Object.values(NUM.units).map((k) => k.step)));

/** The products, for coordinates whose differences reach `span` (in the scale: 1/10,000 of a unit), and a walk grid of `cells` a side. */
function products(span, cells) {
  return [
    ['the square of a distance, d2 = dx*dx + dz*dz (game.era d2, fire, tickShots; isqrt of it)', 2n * span * span],
    ['a part\'s or station\'s box turned: (px - b.x) * cos, cos in 1/100,000,000 (game.era local, closest, inBox)', 2n * span * TRIG],
    ['a line of fire stepped: (x2 - x1) * i, i up to the steps of the longest range (game.era rayBlocker)', span * (rngMax / BigInt(NUM.shot.step) + 2n)],
    ['a shot\'s step: vx * speed (game.era tickShots)', span * spdMax],
    ['a walk\'s step: dx * step (game.era moveToward)', span * stepMax],
    ['the path search\'s line of sight: bx * adz, each at most cells * unit (paths.js line; unit = a cell in the scale)', cells * CELL * cells * CELL],
    ['a path\'s cost: cells of the largest window * the diagonal * 1001 (f = 1000 g + 1001 h)', BigInt(LIMITS_V3.window) * BigInt(NUM.nav.diag) * 1001n * 2n],
  ];
}
function table(title, span, cells) {
  console.log(`\n${title}`);
  console.log('| product | largest value | of 2^53 - 1 | |');
  console.log('|---|---|---|---|');
  let ok = true;
  for (const [what, v] of products(span, cells)) {
    const fits = v <= MAX;
    ok = ok && fits;
    console.log(`| ${what} | ${n(v)} | ${v <= MAX ? (Number(v * 1000000n / MAX) / 10000).toFixed(4) + ' %' : n(v / MAX) + ' times'} | ${fits ? 'fits' : '**OVERFLOWS (a fault in the box, never a wrong number)**'} |`);
  }
  return ok;
}
const today = BigInt(NUM.world.size);
table(`Today: the test World, ${n(today / POS)} units a side, one frame (cells of the walk grid: ${NUM.nav.cells})`, today, BigInt(NUM.nav.cells));
// the planet in one frame: a unit taken as a metre (the scale of a unit against a metre is open in docs/DESIGN.md)
const EARTH = 40075017n;
table(`The planet in ONE frame, a unit taken as a metre: ${n(EARTH)} units round the equator`, EARTH * POS, EARTH * 2n);
const side = BigInt(arg('--side', '72'));
const zone = BigInt(Math.ceil(Number(rngMax) / Number(POS))) + BigInt(NUM.nav.margin) * CELL / POS;
const cells = (side + 2n * zone) * POS / CELL;
const ok = table(`A region of ${n(side)} units a side, positions local to it, its programs seeing the 8 neighbours in its frame (differences up to ${n(2n * side)} units); its walk grid with a border zone of ${n(zone)} units (the longest reach ${Number(rngMax) / Number(POS)} and the path margin of ${NUM.nav.margin} cells): ${n(cells)} cells a side`, 2n * side * POS, cells);
console.log(`\nthe region's walk grid: ${n(cells)} x ${n(cells)} = ${n(cells * cells)} cells; the box's path search takes at most ${n(LIMITS_V3.grid)} cells and ${n(LIMITS_V3.side)} a side: ${cells * cells <= BigInt(LIMITS_V3.grid) && cells <= BigInt(LIMITS_V3.side) ? 'fits' : 'DOES NOT FIT'}`);

// the largest region each limit allows (the 8 neighbours seen in its frame: differences up to 2 sides)
const isqrt = (v) => { let x = BigInt(Math.floor(Math.sqrt(Number(v)))); while (x * x > v) x--; while ((x + 1n) * (x + 1n) <= v) x++; return x; };
const byD2 = isqrt(MAX / 2n) / (2n * POS), byTrig = MAX / (2n * TRIG) / (2n * POS);
const gridSide = isqrt(BigInt(LIMITS_V3.grid)), byGrid = gridSide * CELL / POS - 2n * zone;
console.log(`\nthe largest side of a region each limit allows (units): the square of a distance ${n(byD2)}; the turned box ${n(byTrig)}; the path search's grid of ${n(LIMITS_V3.grid)} cells (square, ${n(gridSide)} a side, less the border zone) ${n(byGrid)}`);
console.log(`so a region of up to ${n(byGrid < byD2 ? byGrid : byD2)} units a side keeps every product exact under Era version 3 as it is; the test World's cell of a land (${(NUM.world.step / NUM.scale.pos)} units) fits ${n((byGrid < byD2 ? byGrid : byD2) / BigInt(NUM.world.step / NUM.scale.pos))} times in that side`);

// naming: a quadtree on the faces of a cube; how many levels reach one region, and the bits of a region's name
const face = EARTH / 4n; // a face of the cube spans a quarter of the equator
let level = 0n, s = face;
while (s > side) { s = (s + 1n) / 2n; level++; }
console.log(`\na name: face (6) + ${n(level)} levels of quarters (a face of ${n(face)} units halved ${n(level)} times reaches ${n(s)} units): ${n(3n + 2n * level)} bits, one integer below 2^53; regions on the planet at that level: ${n(6n * 4n ** level)} (most of them never touched: sea, ice, and land nobody reached)`);
process.exitCode = ok ? 0 : 1;
