import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NavGrid } from '../server/nav.js';

const SIZE = 192;
const mk = () => new NavGrid({ size: SIZE, cell: 0.5 });
const wall = (x, z, hx, hz, rot = 0, extra = {}) => ({ type: 'obb', x, z, hx, hz, rot, ...extra });

function pathLength(from, res) {
  let len = 0, p = from;
  for (const q of res.points) { len += Math.hypot(q.x - p.x, q.z - p.z); p = q; }
  return len;
}

// Every segment of the path must be walkable.
function assertWalkable(nav, from, res, pass = null) {
  let p = from;
  for (const q of res.points) {
    assert.ok(nav.lineClear(p.x, p.z, q.x, q.z, pass), `segment (${p.x},${p.z})->(${q.x},${q.z}) is blocked`);
    p = q;
  }
}

test('straight path in an empty world', () => {
  const nav = mk();
  const r = nav.findPath({ x: 10, z: 10 }, { x: 100, z: 60 });
  assert.equal(r.reached, true);
  assert.deepEqual(r.points, [{ x: 100, z: 60 }]);
});

test('start equal to target', () => {
  const nav = mk();
  const r = nav.findPath({ x: 10, z: 10 }, { x: 10.1, z: 10.1 });
  assert.equal(r.reached, true);
  assert.equal(r.points.length, 1);
});

test('path around a rotated wall', () => {
  const nav = mk();
  nav.setGroup('plot:1', [wall(50, 50, 10, 0.5, 30)]);
  const from = { x: 35, z: 50 }, to = { x: 65, z: 50 };
  assert.equal(nav.lineClear(from.x, from.z, to.x, to.z), false);
  const r = nav.findPath(from, to);
  assert.equal(r.reached, true);
  assert.ok(r.points.length >= 2, 'needs a detour');
  assert.deepEqual(r.points[r.points.length - 1], to);
  assertWalkable(nav, from, r);
  const direct = Math.hypot(30, 0);
  assert.ok(pathLength(from, r) < direct * 1.5, 'detour should be reasonably short');
});

test('rotation follows three.js yaw (local +x maps to world (cos,-sin))', () => {
  const nav = mk();
  nav.setGroup('a', [wall(50, 50, 10, 0.5, 90)]);       // long axis becomes world z
  assert.equal(nav.isBlocked(50, 58), true);
  assert.equal(nav.isBlocked(58, 50), false);
  nav.setGroup('b', [wall(100, 50, 10, 0.5, 45)]);
  assert.equal(nav.isBlocked(100 + 5, 50 - 5), true);    // local +x = world (+x, -z)
  assert.equal(nav.isBlocked(100 + 5, 50 + 5), false);
});

test('thin diagonal wall does not leak', () => {
  const nav = mk();
  nav.setGroup('w', [wall(96, 96, 30, 0.05, 45)]);
  for (let t = -25; t <= 25; t += 0.37) {
    const x = 96 + t * Math.SQRT1_2, z = 96 - t * Math.SQRT1_2;
    assert.equal(nav.isBlocked(x, z), true);
  }
  const r = nav.findPath({ x: 90, z: 96 }, { x: 102, z: 96 });
  assert.equal(r.reached, true);
  assertWalkable(nav, { x: 90, z: 96 }, r);
  assert.ok(pathLength({ x: 90, z: 96 }, r) > 12.5, 'must detour around the wall');
});

test('gate is passable only for its owner', () => {
  const nav = mk();
  // Closed ring around plot 3 with a gate on the west side.
  nav.setGroup('plot:3', [
    wall(50, 40, 10, 0.5), wall(50, 60, 10, 0.5), wall(60, 50, 0.5, 10),
    wall(40, 56, 0.5, 5), wall(40, 44, 0.5, 5),                      // west wall with a hole at z 49..51
    { type: 'obb', x: 40, z: 50, hx: 0.5, hz: 1.0, rot: 0, gateOf: 3 },
  ], 0.1);
  assert.equal(nav.isBlocked(40, 50), true);
  assert.equal(nav.isBlocked(40, 50, 3), false);
  assert.equal(nav.isBlocked(40, 50, 4), true);
  assert.equal(nav.isBlocked(40, 50, '3'), false);

  const out = { x: 30, z: 50 }, inside = { x: 50, z: 50 };
  const owner = nav.findPath(out, inside, { passGatesOf: 3 });
  assert.equal(owner.reached, true);
  assertWalkable(nav, out, owner, 3);
  assert.equal(nav.lineClear(30, 50, 50, 50, 3), true);
  assert.equal(nav.lineClear(30, 50, 50, 50, 4), false);
  assert.equal(nav.lineClear(30, 50, 50, 50), false);

  const stranger = nav.findPath(out, inside, { passGatesOf: 4 });
  assert.equal(stranger.reached, false);
  const nobody = nav.findPath(out, inside);
  assert.equal(nobody.reached, false);
});

test('a solid shape over a gate keeps it closed; gate cells covered by two owners are closed for both', () => {
  const nav = mk();
  nav.setGroup('g1', [{ type: 'circle', x: 20, z: 20, r: 1, gateOf: 1 }]);
  nav.setGroup('g2', [{ type: 'circle', x: 20.5, z: 20, r: 1, gateOf: 2 }]);
  assert.equal(nav.isBlocked(20.2, 20, 1), true);
  assert.equal(nav.isBlocked(20.2, 20, 2), true);
  assert.equal(nav.isBlocked(18.8, 20, 1), false);
  nav.setGroup('s', [{ type: 'circle', x: 18.8, z: 20, r: 0.2 }]);
  assert.equal(nav.isBlocked(18.8, 20, 1), true);
});

test('unreachable target returns the closest reachable point with reached:false', () => {
  const nav = mk();
  // Closed box (no gate) around the target.
  nav.setGroup('box', [wall(100, 90, 8, 0.5), wall(100, 110, 8, 0.5), wall(92, 100, 0.5, 10), wall(108, 100, 0.5, 10)]);
  const from = { x: 60, z: 100 }, to = { x: 100, z: 100 };
  const r = nav.findPath(from, to);
  assert.equal(r.reached, false);
  assert.ok(r.points.length >= 1);
  const end = r.points[r.points.length - 1];
  assert.equal(nav.isBlocked(end.x, end.z), false);
  assert.ok(end.x < 93 || end.x > 107 || end.z < 91 || end.z > 109, 'stays outside the box');
  assert.ok(Math.hypot(end.x - to.x, end.z - to.z) < 12, `ends near the box (${end.x},${end.z})`);
  assertWalkable(nav, from, r);
});

test('target inside an obstacle leads next to it with reached:false', () => {
  const nav = mk();
  nav.setGroup('nodes', [{ type: 'circle', x: 70, z: 70, r: 0.8 }]);
  const r = nav.findPath({ x: 50, z: 70 }, { x: 70, z: 70 });
  assert.equal(r.reached, false);
  const end = r.points[r.points.length - 1];
  assert.equal(nav.isBlocked(end.x, end.z), false);
  assert.ok(Math.hypot(end.x - 70, end.z - 70) < 2.5);
});

test('maxExpand budget returns a partial path towards the target', () => {
  const nav = mk();
  nav.setGroup('wall', [wall(100, 96, 0.5, 60)]);
  const from = { x: 80, z: 96 }, to = { x: 120, z: 96 };
  const r = nav.findPath(from, to, { maxExpand: 200 });
  assert.equal(r.reached, false);
  assert.ok(r.points.length >= 1);
  const full = nav.findPath(from, to);
  assert.equal(full.reached, true);
});

test('start inside an obstacle still finds a path', () => {
  const nav = mk();
  nav.setGroup('b', [wall(50, 50, 3, 3)]);
  const r = nav.findPath({ x: 50, z: 50 }, { x: 80, z: 80 });
  assert.equal(r.reached, true);
  assert.deepEqual(r.points[r.points.length - 1], { x: 80, z: 80 });
});

test('no corner cutting between diagonal obstacles', () => {
  const nav = mk();
  // Two squares touching at a corner: cells (19,19)-(20,20) style diagonal seam.
  nav.setGroup('d', [wall(49.75, 49.75, 0.25, 0.25), wall(50.25, 50.25, 0.25, 0.25)], 0);
  assert.equal(nav.isBlocked(49.75, 49.75), true);
  assert.equal(nav.isBlocked(50.25, 50.25), true);
  assert.equal(nav.lineClear(49.4, 50.6, 50.6, 49.4), false, 'cannot squeeze through the seam');
  const r = nav.findPath({ x: 48, z: 52 }, { x: 52, z: 48 });
  assert.equal(r.reached, true);
  assertWalkable(nav, { x: 48, z: 52 }, r);
});

test('setGroup replacement frees the old cells', () => {
  const nav = mk();
  nav.setGroup('plot:7', [wall(30, 30, 5, 5)]);
  assert.equal(nav.isBlocked(30, 30), true);
  nav.setGroup('plot:7', [wall(60, 60, 2, 2)]);
  assert.equal(nav.isBlocked(30, 30), false);
  assert.equal(nav.isBlocked(60, 60), true);
  nav.setGroup('plot:7', []);
  assert.equal(nav.isBlocked(60, 60), false);
});

test('overlapping groups: removing one does not unblock the other', () => {
  const nav = mk();
  nav.setGroup('a', [wall(40, 40, 5, 5)]);
  nav.setGroup('b', [wall(43, 40, 5, 5)]);
  assert.equal(nav.isBlocked(36, 40), true);
  assert.equal(nav.isBlocked(46, 40), true);
  nav.setGroup('a', []);
  assert.equal(nav.isBlocked(36, 40), false);   // only 'a' covered it
  assert.equal(nav.isBlocked(42, 40), true);    // 'b' still covers the former overlap
  nav.setGroup('b', []);
  assert.equal(nav.isBlocked(42, 40), false);
  // Gates tracked per owner and group too.
  nav.setGroup('p1', [{ type: 'circle', x: 20, z: 20, r: 2, gateOf: 1 }]);
  nav.setGroup('p2', [{ type: 'circle', x: 20, z: 20, r: 2, gateOf: 2 }]);
  nav.setGroup('p2', []);
  assert.equal(nav.isBlocked(20, 20, 1), false);
  assert.equal(nav.isBlocked(20, 20, 2), true);
  assert.equal(nav.isBlocked(20, 20), true);
});

test('lineClear', () => {
  const nav = mk();
  nav.setGroup('w', [wall(50, 50, 0.5, 10)], 0.1);
  assert.equal(nav.lineClear(40, 50, 60, 50), false);
  assert.equal(nav.lineClear(40, 30, 60, 30), true);
  assert.equal(nav.lineClear(40, 50, 45, 50), true);
  assert.equal(nav.lineClear(60, 50, 40, 50), false);        // symmetric
  assert.equal(nav.lineClear(40, 41, 60, 59), false);        // diagonal crossing
  assert.equal(nav.lineClear(10, 10, 10, 10), true);
  assert.equal(nav.lineClear(50, 50, 51, 50), false);        // starts inside
  assert.equal(nav.lineClear(-5, 10, 10, 10), false);        // leaves the world
});

test('nearestFree', () => {
  const nav = mk();
  nav.setGroup('b', [wall(50, 50, 4, 4)], 0);
  assert.deepEqual(nav.nearestFree(10, 10), { x: 10, z: 10 });
  const p = nav.nearestFree(50, 50);
  assert.equal(nav.isBlocked(p.x, p.z), false);
  assert.ok(Math.hypot(p.x - 50, p.z - 50) <= 4.8);
  const q = nav.nearestFree(53, 50);                       // closer to the east face
  assert.ok(q.x > 53.9 && q.x < 55 && Math.abs(q.z - 50) < 0.6, `${q.x},${q.z}`);
  const out = nav.nearestFree(-10, 20);                    // outside the world
  assert.equal(nav.isBlocked(out.x, out.z), false);
  assert.ok(out.x >= 0 && out.x < 1);
  // Gate-aware.
  nav.setGroup('g', [{ type: 'circle', x: 20, z: 20, r: 1, gateOf: 5 }], 0);
  assert.notDeepEqual(nav.nearestFree(20, 20), { x: 20, z: 20 });
  assert.deepEqual(nav.nearestFree(20, 20, 5), { x: 20, z: 20 });
});

test('world bounds are blocked', () => {
  const nav = mk();
  assert.equal(nav.isBlocked(-0.1, 10), true);
  assert.equal(nav.isBlocked(10, -0.1), true);
  assert.equal(nav.isBlocked(SIZE, 10), true);
  assert.equal(nav.isBlocked(10, SIZE + 1), true);
  assert.equal(nav.isBlocked(0.1, 0.1), false);
  assert.equal(nav.isBlocked(SIZE - 0.1, SIZE - 0.1), false);
  // Obstacles hanging over the edge are clipped, not an error.
  nav.setGroup('edge', [wall(0, 0, 5, 5), { type: 'circle', x: SIZE, z: SIZE, r: 4 }]);
  assert.equal(nav.isBlocked(2, 2), true);
  assert.equal(nav.isBlocked(SIZE - 2, SIZE - 2), true);
  // Target outside the world: path leads to the closest edge point.
  const r = nav.findPath({ x: 100, z: 100 }, { x: 100, z: SIZE + 20 });
  assert.equal(r.reached, false);
  const end = r.points[r.points.length - 1];
  assert.ok(end.z > SIZE - 1 && end.z < SIZE);
});

test('timing: 200 long searches on an obstacle-rich grid', () => {
  const nav = mk();
  // Deterministic pseudo-random obstacles: trees, rocks and walls across the whole map.
  let seed = 12345;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let g = 0; g < 25; g++) {
    const shapes = [];
    for (let k = 0; k < 40; k++) {
      const x = rnd() * SIZE, z = rnd() * SIZE;
      if (rnd() < 0.5) shapes.push({ type: 'circle', x, z, r: 0.4 + rnd() });
      else shapes.push(wall(x, z, 1 + rnd() * 6, 0.2 + rnd() * 0.4, rnd() * 360));
    }
    nav.setGroup(`g${g}`, shapes);
  }
  const free = () => {
    for (;;) { const p = { x: rnd() * SIZE, z: rnd() * SIZE }; if (!nav.isBlocked(p.x, p.z)) return p; }
  };
  const t0 = performance.now();
  let reached = 0;
  for (let i = 0; i < 200; i++) {
    const a = free(), b = free();
    const r = nav.findPath(a, b);
    assert.ok(r.points.length >= 1);
    if (r.reached) reached++;
  }
  const ms = performance.now() - t0;
  assert.ok(reached > 150, `most searches reach the target (${reached}/200)`);
  assert.ok(ms < 1000, `200 searches took ${ms.toFixed(0)} ms`);

  // setGroup only touches its own cells: 1000 replacements must be far below a full-grid clear each.
  const t1 = performance.now();
  for (let i = 0; i < 1000; i++) nav.setGroup('plot:1', [wall(30 + (i % 7), 30, 5, 0.5, i)]);
  assert.ok(performance.now() - t1 < 500);
});
