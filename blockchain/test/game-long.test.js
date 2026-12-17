// Delivery 7, second part (blockchain/game/README.md, "The reference"): 24 lands all working for a long run, 3,000
// ticks (five minutes of the game), since needs and stocks drift slowly: gathering wood, stone, food and fiber,
// hauling, eating, drinking, sleeping, the stockpiles filling up, stone tools crafted now and then. Replayed beside the
// game tick by tick (game-lockstep.js: every land compared in full at every tick until it parts for a listed cause).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lockstep } from './game-lockstep.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const GAME = fs.readFileSync(path.join(here, '..', 'game', 'game.era'), 'utf8');
/** The lands the long run may part from the comparison, measured: 2 of 24 (land 17 at tick 402, a path of equal
 * cost; land 23 at tick 581, a reach decided within the position error). */
export const PARTED_LONG = 2;

test('24 lands all working for 3,000 ticks, replayed beside the game: stocks, needs, health and goods exact', () => {
  // 72 settlers ask for a path at once: the World run as one group, its limit of path searches the game's
  // (game-regions.test.js: the regions give the one group's results with that limit lifted on both sides)
  const r = lockstep('long', { game: GAME, one: true });
  assert.ok(r.parted.length <= PARTED_LONG, `lands parted: ${JSON.stringify(r.parted)}`);
  for (const p of r.parted) assert.match(p[2], /^(path|reach) /);
  for (const st of ['harvesting', 'hauling', 'eating', 'drinking', 'sleeping', 'full']) assert.ok(r.states.has(st), st);
  for (const c of ['eat', 'drink', 'sleep']) assert.ok(r.cares.has(c), c);
  assert.ok(r.crafts.ok > 0 && r.crafts.refused > 0, `stone tools made and refused: ${JSON.stringify(r.crafts)}`);
  assert.ok(r.compared >= 0.9 * 72 * 3000, `nearly every unit compared at every tick (${r.compared})`);
  // the count of every run above what it spent (game-lockstep.js asserts it at each tick): its largest part
  const ratio = Math.max(...r.fuel.map((f, i) => f / r.counted[i]));
  assert.ok(ratio <= 1, 'a run spends at most its count');
});
