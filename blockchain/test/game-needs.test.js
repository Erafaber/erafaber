// Delivery 7, second part (blockchain/game/README.md): the settlers' needs, a raid on gatherers, and the run's count
// of its work with the new orders. Replayed beside the game tick by tick (game-lockstep.js): a land left without food
// whose settlers weaken and die of hunger, settlers eating, drinking at their pond, sleeping on the ground, in a bed
// and where they fell; gathering interrupted by a raid (goods stolen and carried home, a gatherer killed and its load
// dropped as loot). The stress of the new orders: every land gathering at far nodes or ordered where it cannot go, and
// crafting at the most a craft makes, on the chain's default share and on the floor setup states for the world: every
// run ends ok, within its count, and carries the tick on. Since chain-game-regions every land is a region of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plotOrigin } from '../../sim/config.js';
import { situation, setupOf, ownerName, LANDS } from '../game/situations.mjs';
import { GameWorld } from '../game/load.js';
import { RULES } from '../src/limits.js';
import { lockstep } from './game-lockstep.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const GAME = fs.readFileSync(path.join(here, '..', 'game', 'game.era'), 'utf8');
const NUM = JSON.parse(fs.readFileSync(path.join(here, '..', 'game', 'numbers.json'), 'utf8'));
/** The lands these replays may part from the comparison (game-lockstep.js), measured: none. */
export const PARTED = { hunger: 0, 'raid-work': 0, ruin: 0 };

test('needs: hunger kills a land left without food; eating, drinking, sleeping on the ground, in a bed and where it fell', () => {
  const r = lockstep('hunger', { game: GAME });
  assert.equal(r.parted.length, PARTED.hunger, JSON.stringify(r.parted));
  const hunger = r.kills.filter((k) => k[3] === 'hunger');
  assert.ok(hunger.length >= 2 && hunger.every((k) => k[2] === null), `settlers died of hunger, killed by no land: ${JSON.stringify(r.kills)}`);
  for (const c of ['eat', 'drink', 'sleep', 'collapse']) assert.ok(r.cares.has(c), 'a care of kind ' + c);
  for (const st of ['eating', 'drinking', 'sleeping']) assert.ok(r.states.has(st), st);
  // the starving land's settlers are the game's, and its stock had no food
  assert.deepEqual([...r.g.units().values()].filter((u) => u.p === 6 && u.hp[0] > 0).map((u) => u.id).sort(), [...r.world.units.values()].filter((u) => u.plotId === 6).map((u) => u.id).sort());
  assert.ok(!(r.g.stock(6).s.food > 0));
});

test('gathering interrupted by a raid: goods stolen and carried home, a gatherer killed and its load dropped as loot', () => {
  const r = lockstep('raid-work', { game: GAME });
  assert.equal(r.parted.length, PARTED['raid-work'], JSON.stringify(r.parted));
  assert.ok(r.kills.some((k) => k[2] === 14), 'a gatherer of land 13 killed by land 14');
  for (const st of ['raiding', 'hauling', 'harvesting', 'fighting']) assert.ok(r.states.has(st), st);
  assert.ok(r.groups >= 2, 'the raid joins land 14 and land 13');
  const s0 = situation('raid-work').world, before = [...s0.players.values()].find((p) => p.plotId === 14).stock;
  const after = r.g.stock(14).s;
  assert.ok(Object.keys(after).some((k) => (after[k] || 0) > (before[k] || 0)), `land 14 brought goods home: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
});

test('a land\'s crates and well destroyed: its storage falls with its crates, its thirsty settlers drink elsewhere', () => {
  // game-lockstep.js compares every tick each land's storage (the game's storageCap of its stations as they are) and
  // stations; a delivery or a craft beyond the smaller storage, or a drink planned at the gone well, differs at once
  const r = lockstep('ruin', { game: GAME });
  assert.equal(r.parted.length, PARTED.ruin, JSON.stringify(r.parted));
  const st = r.g.stations(13).map((x) => x.ty);
  assert.ok(!st.includes('crate') && !st.includes('well') && st.includes('workbench'), `land 13's crates and well destroyed: ${st}`);
  assert.equal(r.g.stock(13).c, NUM.store.base, 'no crate left: the base storage');
  assert.ok(r.crafts.refused >= 1, 'a craft refused for the smaller storage');
  assert.ok(r.cares.has('drink') && r.states.has('drinking'), 'settlers drank after the well was gone');
  assert.deepEqual(r.g.water(13).o.filter((s) => s[0] === 1).length, 1, 'the water list still names the gone well (it is skipped when planned)');
});

/** Where a tick stands: [the last tick every region ended, the group in progress, its part, its next unit or shot]. */
const progress = (g) => g.progress();
const after = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
/** The floor setup states for a situation's world with its goods: what one run of a region may need at the most, or
 * (rule) what the rule's one run on one chain may need, every region's floor. */
const floorOf = (s, n, rule = false) => {
  const g = new GameWorld({ game: GAME, mode: rule ? 'chain' : 'regions', share: 1 });
  const r = g.setup(setupOf(s.world, s.owners, n, rule ? 10 * RULES.share : 1, { work: true }));
  return Number(/may need (\d+)/.exec(r.text)[1]);
};

/**
 * Every 30 ticks every land's settlers are sent to gather at the node of their kind farthest from them in the world
 * (searches cut at their window, walks that stop and ask again), or where they cannot go (`unreachable`, or the far
 * corner of the world), and every land crafts the most stone tools a craft may make, and one: each run must end ok,
 * spend at most its count, count at most its share, and carry the tick on. An order whose regions would pass the
 * ceiling waits. `rule`: on one chain, the rule's one run on that share (a region's share the default).
 */
function stress(s, n, share, runs, unreachable, rule = 0) {
  const g = new GameWorld({ game: GAME, mode: rule ? 'chain' : 'regions', share: rule || 1 });
  const su = g.setup(setupOf(s.world, s.owners, n, share, { work: true }));
  assert.equal(su.ending, 0, `share ${share}: ${su.text}`);
  const nodes = g.nodes().filter((nd) => nd.t === 'tree' || nd.t === 'rock');
  let at = progress(g), split = 0, searched = 0;
  for (let b = 1; b <= runs; b++) {
    const t = (b - 1) * n;
    if (t % 30 < n) {
      for (const p of LANDS) {
        const us = [...g.units().values()].filter((u) => u.p === p && u.k === 'settler' && u.hp[0] > 0);
        us.forEach((u, i) => {
          let order = { type: 'move', ...unreachable };
          if ((p + i) % 2 === 0 || p === 8) {
            const far = nodes.reduce((a, nd) => ((nd.x - u.x) ** 2 + (nd.z - u.z) ** 2 > (a.x - u.x) ** 2 + (a.z - u.z) ** 2 ? nd : a), nodes[0]);
            order = { type: 'gather', nodeId: far.i };
          }
          assert.equal(g.order(p, [u.id], order, ownerName(p)).ending, 0);
        });
        const c = g.craft(p, 'stone_tools', NUM.craftMax, ownerName(p));
        assert.ok(c.ending === 0 || /not enough/.test(c.text), c.text);
        g.craft(p, 'stone_tools', 1, ownerName(p));
      }
    }
    const r = g.tick(b), where = `n ${n}, share ${share}, run ${b}`;
    assert.equal(r.ending, 0, `${where}: ${r.text} (line ${r.line})`);
    if (rule) assert.ok(r.fuel <= rule, `${where}: ${r.fuel} fuel, the rule's share ${rule}`);
    else for (const x of r.runs) assert.ok(x.fuel <= x.f && x.f <= x.share, `${where}: a run of ${x.rs}: ${x.fuel} fuel, counted ${x.f}, share ${x.share}`);
    assert.equal(r.result.miss, 0, `${where}: a run read outside its group`);
    const now = progress(g);
    assert.ok(after(now, at), `${where}: the tick went on (${at} then ${now})`);
    at = now;
    if (r.result.ok < n) split++;
    searched += r.result.pn;
  }
  assert.ok(searched > runs / 2, `share ${share}: the units kept searching (${searched})`);
  return { split };
}

test('no new order makes a run end out of fuel or stops the world: far and unreachable nodes, crafts at the most, on the default share and on the floor', () => {
  // 24 lands with their goods (the gather situation's world): on the chain's default share, a tick a block
  const gw = situation('gather');
  assert.ok(floorOf(gw, 1) <= RULES.share, 'a region of the world of 24 lands of 3 settlers fits the chain\'s default share');
  stress(gw, 1, RULES.share, 60, { x: 1919999, z: 1919999 });
  // the gate world with its goods (plot 8 walled, a gate only land 8 passes): a region on its floor, a tick a block;
  // on one chain on the rule's floor at 10 ticks a block (ticks go on across runs); a region at 10 ticks a block on ten
  // times the default share
  const s = situation('gate'), floor = floorOf(s, 1), rule = floorOf(s, 10, true);
  const o = plotOrigin(8), enclosed = { x: Math.round((o.x + 12) * NUM.scale.pos), z: Math.round((o.z + 9) * NUM.scale.pos) };
  stress(s, 1, floor, 60, enclosed);
  const onFloor = stress(situation('gate'), 10, 10 * RULES.share, 12, enclosed, rule);
  assert.ok(onFloor.split > 0, `on the rule's floor (${rule}) ticks go on across runs`);
  stress(situation('gate'), 10, 10 * RULES.share, 8, enclosed);
});
