// The path search built into the box, Era version 3 (blockchain/src/paths.js; LANGUAGE.md, path): against a plain
// search written here over many generated grids (the same waypoints, cells expanded, found and cut; the cost of an
// unsmoothed path the least there is when the estimate is not weighed above its cost), the same result and fuel
// when run again, out of fuel in the middle, its own fuel as a bound, the memory of a window charged once a run,
// shapes refused with their stated errors, no path in versions 1 and 2, and chains: version 2 refuses a program of
// Era version 3, version 3 runs one on three nodes that agree. The game's recorded battle on a chain of version 3
// (three nodes) is in game.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, run, ENDING, REASON, REASON_V2, PRICES_V3, LIMITS_V3 } from '../src/box.js';
import { gridStore } from './price-cases.js';
import { Node, MemoryStorage } from '../src/node.js';
import { makeGenesis, genesisHash, signOrder, chainParams, CHAIN } from '../src/chain.js';
import { CHAIN_REASON } from '../src/registry.js';
import { ed25519, hash } from '../src/crypto.js';
import { canon } from '../src/canon.js';

const MAIN = compile('fn main(input) { return path(input.g, input.a); }', 3).program;
/** The box's answer for grid g (data), question a, the store of the cells. */
const boxPath = (g, a, store, extra = {}) => run(MAIN, JSON.stringify({ g, a }), { version: 3, store, reach: { read: [g.key + '*'] }, ...extra });

// ---------------------------------------------------------------- the plain search (the reference)
function reference(cell, g, a) {
  const U = a.unit, [x0, z0, x1, z1] = a.win, cellOf = (p) => [Math.floor(p[0] / U), Math.floor(p[1] / U)];
  const pass = new Set(a.pass || [0]);
  const [S, D, W] = a.cost || [1000000, 1414214, 1000];
  const walk = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && pass.has(cell(x, z));
  const clear = (ax, az, bx, bz) => { // every cell the segment touches, both side cells at an exact corner
    let [cx, cz] = cellOf([ax, az]);
    const [ex, ez] = cellOf([bx, bz]);
    if (!walk(cx, cz)) return false;
    const dx = bx - ax, dz = bz - az, sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    let tx = dx > 0 ? (cx + 1) * U - ax : ax - cx * U, tz = dz > 0 ? (cz + 1) * U - az : az - cz * U;
    const limit = Math.abs(ex - cx) + Math.abs(ez - cz);
    for (let n = 0; n < limit && (cx !== ex || cz !== ez); n++) {
      const d = dx === 0 ? 1 : dz === 0 ? -1 : tx * Math.abs(dz) - tz * Math.abs(dx);
      if (d === 0) { if (!walk(cx + sx, cz) || !walk(cx, cz + sz)) return false; cx += sx; cz += sz; tx += U; tz += U; }
      else if (d < 0) { cx += sx; tx += U; } else { cz += sz; tz += U; }
      if (!walk(cx, cz)) return false;
    }
    return true;
  };
  const [fcx, fcz] = cellOf(a.from), [tcx, tcz] = cellOf(a.to), st = a.start || [fcx, fcz], gl = a.goal || [tcx, tcz];
  if (a.line && clear(a.from[0], a.from[1], a.to[0], a.to[1])) return { pts: [...a.to], found: true, exp: 0, cut: false, line: true };
  const h = (x, z) => { const dx = Math.abs(x - gl[0]), dz = Math.abs(z - gl[1]); return Math.max(dx, dz) * S + Math.min(dx, dz) * (D - S); };
  const key = (x, z) => z * 10000 + x;
  const g0 = new Map(), parent = new Map(), closed = new Set(), heap = [];
  const push = (f, n) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= f) break; heap[i] = heap[p]; i = p; } heap[i] = [f, n]; };
  const pop = () => { const top = heap[0][1], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
  const s0 = key(st[0], st[1]);
  g0.set(s0, 0); parent.set(s0, -1); push(W * h(st[0], st[1]), s0);
  let best = s0, bestH = h(st[0], st[1]), bestG = 0, exp = 0, found = false, cut = false;
  while (heap.length) {
    const cur = pop();
    if (closed.has(cur)) continue;
    closed.add(cur);
    if (cur === key(gl[0], gl[1])) { found = true; best = cur; break; }
    const cx = cur % 10000, cz = Math.floor(cur / 10000), gc = g0.get(cur), hc = h(cx, cz);
    if (hc < bestH || (hc === bestH && gc < bestG)) { best = cur; bestH = hc; bestG = gc; }
    if (exp >= a.max) { cut = true; break; }
    exp++;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = cx + dx, nz = cz + dz, nk = key(nx, nz);
      if (closed.has(nk) || !walk(nx, nz)) continue;
      if (dx && dz && (!walk(nx, cz) || !walk(cx, nz))) continue;
      const ng = gc + (dx && dz ? D : S);
      if (g0.has(nk) && ng >= g0.get(nk)) continue;
      g0.set(nk, ng); parent.set(nk, cur); push(1000 * ng + W * h(nx, nz), nk);
    }
  }
  const cells = [];
  for (let c = best; c !== -1; c = parent.get(c)) cells.unshift(c);
  const pts = [[...a.from]];
  for (const c of fcx === st[0] && fcz === st[1] ? cells.slice(1) : cells) pts.push([(c % 10000) * U + Math.floor(U / 2), Math.floor(c / 10000) * U + Math.floor(U / 2)]);
  const toLast = found && tcx === gl[0] && tcz === gl[1];
  if (toLast) { if (pts.length > 1) pts[pts.length - 1] = [...a.to]; else pts.push([...a.to]); } else if (pts.length === 1) pts.push([...a.from]);
  let out = pts.slice(1);
  if (a.smooth && pts.length > 2) {
    out = [];
    for (let i = 0; i < pts.length - 1;) {
      let next = i + 1, lastOk = i + 1;
      for (let j = i + 2; j < pts.length && j - lastOk <= a.smooth; j++) if (clear(pts[i][0], pts[i][1], pts[j][0], pts[j][1])) { next = j; lastOk = j; }
      out.push(pts[next]); i = next;
    }
  }
  return { pts: out.flat(), found, exp, cut, line: false, cells: cells.map((c) => [c % 10000, Math.floor(c / 10000)]) };
}
/** The least cost from the start cell to every cell of the window (Dijkstra, no estimate). */
function leastCost(cell, a, to) {
  const [x0, z0, x1, z1] = a.win, pass = new Set(a.pass || [0]), [S, D] = a.cost || [1000000, 1414214];
  const walk = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && pass.has(cell(x, z));
  const st = a.start || [Math.floor(a.from[0] / a.unit), Math.floor(a.from[1] / a.unit)];
  const dist = new Map([[st.join(','), 0]]), done = new Set();
  for (;;) {
    let bk = null, bd = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && d < bd) { bk = k; bd = d; }
    if (bk === null) return Infinity;
    if (bk === to.join(',')) return bd;
    done.add(bk);
    const [cx, cz] = bk.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = cx + dx, nz = cz + dz;
      if (!walk(nx, nz) || (dx && dz && (!walk(nx, cz) || !walk(cx, nz)))) continue;
      const k = nx + ',' + nz, nd = bd + (dx && dz ? D : S);
      if (!dist.has(k) || nd < dist.get(k)) dist.set(k, nd);
    }
  }
}

// ---------------------------------------------------------------- generated grids
function lcg(seed) { let s = seed; return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; }
const pick = (r, l) => l[Math.floor(r() * l.length)];
function generated(seed) {
  const r = lcg(seed);
  const tile = pick(r, [1, 2, 4, 8, 16]), per = pick(r, [1, 2, 4, 8].filter((p) => tile % p === 0)), bits = pick(r, [2, 3, 5]);
  const cols = tile * (1 + Math.floor(r() * Math.max(1, 40 / tile))), rows = 4 + Math.floor(r() * 36);
  const density = 0.1 + r() * 0.35, values = new Map();
  for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) { const u = r(); values.set(x + ',' + z, u < density ? 1 : u < density + 0.06 ? 2 + Math.floor(r() * 2) : 0); }
  const cell = (x, z) => values.get(x + ',' + z);
  const unit = pick(r, [2, 10, 20, 5000]);
  const x0 = Math.floor(r() * cols / 3), z0 = Math.floor(r() * rows / 3), x1 = x0 + Math.floor(r() * (cols - x0)), z1 = z0 + Math.floor(r() * (rows - z0));
  const inWin = () => [(x0 + Math.floor(r() * (x1 - x0 + 1))) * unit + Math.floor(r() * unit), (z0 + Math.floor(r() * (z1 - z0 + 1))) * unit + Math.floor(r() * unit)];
  const a = { from: inWin(), to: r() < 0.8 ? inWin() : [Math.floor(r() * cols * unit), Math.floor(r() * rows * unit)], unit, win: [x0, z0, x1, z1], max: r() < 0.2 ? Math.floor(r() * 30) : 5000 };
  if (r() < 0.7) a.pass = r() < 0.5 ? [0, 2] : [0];
  if (r() < 0.5) a.cost = pick(r, [[1000000, 1414214, 1000], [1000000, 1414214, 1001], [10, 14, 0], [7, 10, 2500], [5, 5, 1000]]);
  if (r() < 0.5) a.line = true;
  if (r() < 0.5) a.smooth = pick(r, [1, 4, 12, 64]);
  const g = { key: 'g/', cols, rows, tile, per, bits };
  return { g, a, cell, store: gridStore({ cols, rows, tile, per, bits, cell }) };
}

test('the box\'s search gives the plain search\'s waypoints on 300 generated grids, and the least cost when the estimate is not weighed above it', () => {
  let found = 0, cut = 0, lines = 0, smoothed = 0, optimal = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const { g, a, cell, store } = generated(seed);
    const r = boxPath(g, a, store);
    assert.equal(r.ending, ENDING.ok, `grid ${seed}: ${r.text}`);
    const got = JSON.parse(r.result), want = reference(cell, g, a);
    assert.deepEqual([got.pts, got.found, got.exp, got.cut, got.line], [want.pts, want.found, want.exp, want.cut, want.line], `grid ${seed}: ${JSON.stringify(a)}`);
    assert.ok(got.fuel <= r.fuel, `grid ${seed}: the call's fuel is part of the run's`);
    found += got.found; cut += got.cut; lines += got.line; smoothed += a.smooth ? 1 : 0;
    // the cost of the cells walked: the least there is, when the weight of the estimate is at most its cost (1000)
    const W = (a.cost || [0, 0, 1000])[2];
    if (want.found && !want.line && W <= 1000) {
      const S = (a.cost || [1000000])[0], D = (a.cost || [0, 1414214])[1];
      let c = 0;
      for (let i = 1; i < want.cells.length; i++) c += want.cells[i][0] !== want.cells[i - 1][0] && want.cells[i][1] !== want.cells[i - 1][1] ? D : S;
      assert.equal(c, leastCost(cell, a, a.goal || [Math.floor(a.to[0] / a.unit), Math.floor(a.to[1] / a.unit)]), `grid ${seed}: the least cost`);
      optimal++;
    }
  }
  assert.ok(found > 60 && cut >= 15 && lines >= 10 && smoothed > 100 && optimal > 30, `the grids cover every case: ${found} found, ${cut} cut, ${lines} lines, ${smoothed} smoothed, ${optimal} costs checked`);
});

const WALLED = { g: { key: 'g/', cols: 64, rows: 64, tile: 16, per: 8, bits: 5 }, cell: (x, z) => (Math.max(Math.abs(x - 50), Math.abs(z - 50)) === 2 ? 1 : 0) };
WALLED.store = gridStore({ ...WALLED.g, cell: WALLED.cell });
WALLED.a = { from: [10, 10], to: [1001, 1001], unit: 20, win: [0, 0, 63, 63], max: 5000, smooth: 12 };

test('run again: the same ending, result, fuel and digest; the run out of fuel in the middle changes nothing; its own fuel bounds the call', () => {
  const r1 = boxPath(WALLED.g, WALLED.a, WALLED.store), r2 = boxPath(WALLED.g, WALLED.a, { ...WALLED.store });
  assert.equal(r1.ending, ENDING.ok);
  assert.deepEqual([r2.ending, r2.result, r2.fuel, r2.digest], [r1.ending, r1.result, r1.fuel, r1.digest]);
  const full = JSON.parse(r1.result);
  assert.ok(full.exp > 4000 && !full.found && !full.cut, 'every cell of the window but the wall and the goal expanded');
  // out of fuel half way: every unit of the budget used, no result, the store as it was
  const half = Math.floor(r1.fuel / 2);
  const store = { ...WALLED.store, 'w/x': '1' };
  const r3 = run(compile('fn main(input) { write("w/x", 2); return path(input.g, input.a); }', 3).program, JSON.stringify({ g: WALLED.g, a: WALLED.a }), { version: 3, fuel: half, store, reach: { read: ['g/*'], write: ['w/*'] } });
  assert.deepEqual([r3.ending, r3.fuel, r3.result], [ENDING.outOfFuel, half, '']);
  assert.equal(store['w/x'], '1', 'nothing written');
  // the call's own fuel: never more than the fixed price and it, the best path found so far, cut
  for (const own of [0, 100, 1000, 5000, 20000]) {
    const r = JSON.parse(boxPath(WALLED.g, { ...WALLED.a, fuel: own }, WALLED.store).result);
    assert.ok(r.fuel <= PRICES_V3.path + own && r.cut, `fuel ${own}: spent ${r.fuel}, cut ${r.cut}`);
    if (own >= 5000) assert.ok(r.exp > 0 && r.pts.length >= 2, `fuel ${own}: a path so far`);
  }
});

test('memory: a run pays for its largest window once, and a window it cannot hold ends it out of memory', () => {
  const two = compile('fn main(input) { let a = path(input.g, input.a); let b = path(input.g, input.a); return [len(a.pts), len(b.pts)]; }', 3).program;
  const one = compile('fn main(input) { let a = path(input.g, input.a); return [len(a.pts), len(a.pts)]; }', 3).program;
  const opts = { version: 3, store: WALLED.store, reach: { read: ['g/*'] } }, input = JSON.stringify({ g: WALLED.g, a: WALLED.a });
  const m1 = run(one, input, opts), m2 = run(two, input, opts);
  const window = 64 * 64 * PRICES_V3.pathCellMem;
  assert.ok(m1.memory > window && m2.memory - m1.memory < window / 2, `one search ${m1.memory}, two ${m2.memory}: the window once`);
  const r = run(one, input, { ...opts, memory: window - 1 });
  assert.equal(r.ending, ENDING.outOfMemory);
  assert.equal(LIMITS_V3.window, 262144);
});

test('shapes refused with a stated error; versions 1 and 2 have no path', () => {
  const g = { key: 'g/', cols: 8, rows: 8, tile: 8, per: 8, bits: 5 }, a = { from: [1, 1], to: [15, 15], unit: 2, win: [0, 0, 7, 7], max: 64 };
  const cases = [
    [g, { ...a, win: [0, 0, 8, 7] }, REASON.badArgument, /win is \[x0, z0, x1, z1\]/],
    [g, { ...a, from: [1] }, REASON.wrongKind, /from is a list of 2 integers/],
    [g, { ...a, more: 1 }, REASON.badArgument, /the question has no field more/],
    [{ ...g, bits: 9 }, a, REASON.badArgument, /grid\.bits is from 1 to 8/],
    [{ ...g, tile: 3 }, a, REASON.badArgument, /a tile divides the columns/],
    [g, { ...a, cost: [10, 30, 0] }, REASON.badArgument, /cost is \[straight/],
    [g, { ...a, pass: [0, 32] }, REASON.badArgument, /a value of pass is from 0 below 2\^5/],
    [g, { ...a, to: [16, 1] }, REASON.badArgument, /from and to are points inside the grid/],
    [{ ...g, cols: 4096, rows: 4096, tile: 8 }, a, REASON.badArgument, /at most 1048576 cells/],
  ];
  for (const [gg, aa, reason, text] of cases) {
    const r = boxPath(gg, aa, {});
    assert.deepEqual([r.ending, r.reason], [ENDING.fault, reason], JSON.stringify([gg, aa]));
    assert.match(r.text, text);
  }
  const bad = boxPath(g, a, { 'g/0': '[1,2]' });
  assert.deepEqual([bad.ending, bad.reason], [ENDING.fault, REASON.badArgument]);
  assert.match(bad.text, /the tile 'g\/0' is not a list of 1 integers/);
  for (const v of [1, 2]) {
    const c = compile('fn main(input) { return path(input.g, input.a); }', v);
    assert.deepEqual([c.ok, c.reason], [false, REASON.unknownName], 'version ' + v);
  }
  assert.equal(compile('fn path(a, b) { return 0; }\nfn main(input) { return 0; }', 2).ok, true, 'in version 2 path is a name a program may take');
});

test('chains: version 2 refuses a program of Era version 3; on version 3 three nodes agree on its searches', async () => {
  const key = await ed25519.signer(hash('paths test author'));
  const charter = 'The charter of the path test chain.\n';
  // a program of mine that walls a row of its own grid off and searches it
  const src = 'fn main(input) { let me = signer(); write(join([me, "/g/1"], ""), [1, 1]); return path({key: join([me, "/g/"], ""), cols: 16, rows: 4, tile: 16, per: 8, bits: 5}, input); }';
  const reach = { read: ['{owner}/*'], write: ['{owner}/*'] };
  assert.throws(() => makeGenesis('p', key.pub, [{ era: 3, name: 'p', reach: { read: [], write: [] }, source: 'fn main(input) { return 0; }' }], { chain: 2, day: 5, charter }), /language version the chain runs/);
  assert.deepEqual(chainParams(makeGenesis('p', key.pub, [], { chain: 2, day: 5, charter })).eras, [2]);
  for (const [chain, ending, reason] of [[2, ENDING.refused, CHAIN_REASON.eraUnknown], [3, ENDING.ok, 0]]) {
    const genesis = makeGenesis('paths-' + chain, key.pub, [], { chain, day: 5, charter });
    assert.equal(genesis.era, chain === 3 ? CHAIN.era3 : CHAIN.era);
    const nodes = [await Node.create({ genesis, signer: key, crypto: ed25519, storage: new MemoryStorage() }), await Node.create({ genesis, crypto: ed25519 }), await Node.create({ genesis, crypto: ed25519 })];
    const gh = genesisHash(genesis);
    const submit = async (fields) => { const o = await signOrder(key, gh, await nodes[0].nextSeq(key.pub), fields); const s = await nodes[0].submit(o); assert.ok(s.ok, s.why); };
    const block = async () => {
      const b = await nodes[0].author();
      for (const n of nodes.slice(1)) assert.ok((await n.receive(b.text)).ok);
      assert.ok(nodes.every((n) => n.head.hash === nodes[0].head.hash && n.head.state === nodes[0].head.state), 'the three nodes agree');
      return JSON.parse(b.text);
    };
    await submit({ kind: 'install', name: 'walk', size: 'mine', era: 3, source: src, reach });
    const b1 = await block();
    assert.deepEqual([b1.receipts[0].ending, b1.receipts[0].reason], [ending, reason], 'chain ' + chain + ': the install');
    if (chain !== 3) continue;
    for (const to of [[150, 5], [150, 35], [5, 35]]) await submit({ kind: 'call', program: key.pub + '.walk', input: canon({ from: [5, 5], to, unit: 10, win: [0, 0, 15, 3], max: 100, line: true, smooth: 4 }) });
    const b2 = await block();
    assert.deepEqual(b2.receipts.map((x) => x.ending), [0, 0, 0], 'three searches on the chain');
  }
});

// ---------------------------------------------------------------- the line of sight, exact (delivery chain-game-work)
/** The cells line() of paths.js visits from a to b (units of 1/U of a cell), in BigInt: the exact reference. */
function exactCells(ax, az, bx2, bz2, U) {
  const B = BigInt, u = B(U), a = [B(ax), B(az)], b = [B(bx2), B(bz2)];
  let cx = a[0] / u, cz = a[1] / u;
  const ex = b[0] / u, ez = b[1] / u, out = [[Number(cx), Number(cz)]];
  if (cx === ex && cz === ez) return out;
  const dx = b[0] - a[0], dz = b[1] - a[1], sx = dx > 0n ? 1n : -1n, sz = dz > 0n ? 1n : -1n;
  const adx = dx < 0n ? -dx : dx, adz = dz < 0n ? -dz : dz;
  let bx = dx > 0n ? (cx + 1n) * u - a[0] : a[0] - cx * u, bz = dz > 0n ? (cz + 1n) * u - a[1] : a[1] - cz * u;
  const limit = (ex > cx ? ex - cx : cx - ex) + (ez > cz ? ez - cz : cz - ez);
  for (let step = 0n; step < limit && (cx !== ex || cz !== ez); step++) {
    const d = adx === 0n ? 1n : adz === 0n ? -1n : bx * adz - bz * adx;
    if (d === 0n) { out.push([Number(cx + sx), Number(cz)], [Number(cx), Number(cz + sz)]); cx += sx; cz += sz; bx += u; bz += u; } else if (d < 0n) { cx += sx; bx += u; } else { cz += sz; bz += u; }
    out.push([Number(cx), Number(cz)]);
  }
  return out;
}
/** The same steps in Numbers (paths.js before this delivery, at any unit): its decisions round once a product passes 2^53. */
function numberCells(ax, az, bx2, bz2, U) {
  let cx = Math.floor(ax / U), cz = Math.floor(az / U);
  const ex = Math.floor(bx2 / U), ez = Math.floor(bz2 / U), out = [[cx, cz]];
  const dx = bx2 - ax, dz = bz2 - az, sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, adx = Math.abs(dx), adz = Math.abs(dz);
  let bx = dx > 0 ? (cx + 1) * U - ax : ax - cx * U, bz = dz > 0 ? (cz + 1) * U - az : az - cz * U;
  const limit = Math.abs(ex - cx) + Math.abs(ez - cz);
  for (let step = 0; step < limit && (cx !== ex || cz !== ez); step++) {
    const d = adx === 0 ? 1 : adz === 0 ? -1 : bx * adz - bz * adx;
    if (d === 0) { out.push([cx + sx, cz], [cx, cz + sz]); cx += sx; cz += sz; bx += U; bz += U; } else if (d < 0) { cx += sx; bx += U; } else { cz += sz; bz += U; }
    out.push([cx, cz]);
  }
  return out;
}

test('a line of sight is exact at the largest unit: lines past cell corners against a BigInt reference', () => {
  const U = LIMITS_V3.unit;
  assert.equal(U, 65536, 'the largest unit (limits.js): every product of a line below 2^52');
  // a grid of 4,096 x 256 cells (the most cells a grid holds), its window 4,096 x 64 (the most a window holds)
  const g = { key: 'g/', cols: 4096, rows: 256, tile: 64, per: 8, bits: 1 }, Z0 = 96, win = [0, Z0, 4095, Z0 + 63];
  let s = 2025;
  const rnd = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
  // a line from a that passes the corner (X, Z) of cells with P * adz - Q * adx = d (P, Q from a to the corner): the
  // step at the corner's cell decides by exactly d, the least a line can miss a corner by (d = 0: through it), and its
  // other end beyond the corner (the extended Euclid, in BigInt)
  const egcd = (p, q) => { let [r0, r1, s0, s1, t0, t1] = [p, q, 1n, 0n, 0n, 1n]; while (r1 !== 0n) { const k = r0 / r1; [r0, r1] = [r1, r0 - k * r1]; [s0, s1] = [s1, s0 - k * s1]; [t0, t1] = [t1, t0 - k * t1]; } return [r0, s0, t0]; };
  const nearCorner = (u, X, Z, ax, az, d) => {
    const P = BigInt(X * u - ax), Q = BigInt(Z * u - az), [gg, sp, tq] = egcd(P, Q), D = BigInt(d);
    if (D % gg !== 0n) return null;
    // P * y - Q * x = d: y = sp * d / g + k * Q / g, x = -tq * d / g + k * P / g, x just beyond P
    const x0 = -tq * D / gg, y0 = sp * D / gg, sx = P / gg, sy = Q / gg;
    let k = (P + 1n - x0) / sx;
    while (x0 + k * sx <= P) k++;
    const x = x0 + k * sx, y = y0 + k * sy;
    if (y <= Q || x >= 2n * P || P * y - Q * x !== D) return null;
    return [[ax, az], [ax + Number(x), az + Number(y)]];
  };
  const lines = (u, n) => {
    const out = [];
    while (out.length < n) {
      const X = 400 + rnd(1600), Z = Z0 + 4 + rnd(26), ax = rnd(X - 200) * u + rnd(u), az = (Z0 + 1 + rnd(Z - Z0 - 2)) * u + rnd(u);
      const l = nearCorner(u, X, Z, ax, az, [0, 1, -1, 2, -2][out.length % 5]);
      if (l && l[1][1] < (Z0 + 64) * u) out.push(l);
    }
    return out;
  };
  const cases = lines(U, 120);
  const store = (cell) => ({ ['g/' + (cell[1] * 64 + Math.floor(cell[0] / 64))]: '[' + Array.from({ length: 8 }, (_, i) => (i === Math.floor((cell[0] % 64) / 8) ? 2 ** (cell[0] % 8) : 0)).join(',') + ']' });
  const held = (a, b, blockedCell) => {
    const r = boxPath(g, { from: a, to: b, unit: U, win, max: 0, line: true }, blockedCell ? store(blockedCell) : {});
    assert.equal(r.ending, ENDING.ok, r.text);
    return JSON.parse(r.result).line;
  };
  let wrongBefore = 0;
  for (const [a, b] of cases) {
    const cells = exactCells(a[0], a[1], b[0], b[1], U), seen = new Set(cells.map((c) => c.join(',')));
    assert.equal(held(a, b, null), true, 'an open line holds');
    // a cell the exact line touches, blocked, stops it; the cell beside it across the line's path does not
    const k = 1 + rnd(cells.length - 2), c = cells[k];
    assert.equal(held(a, b, c), false, `the line ${a} -> ${b} touches ${c}`);
    const side = [[c[0], c[1] + 1], [c[0], c[1] - 1], [c[0] + 1, c[1]], [c[0] - 1, c[1]]].find((q) => !seen.has(q.join(',')) && q[1] >= win[1] && q[1] <= win[3]);
    if (side) assert.equal(held(a, b, side), true, `the line ${a} -> ${b} misses ${side}`);
  }
  // the same kind of lines at the unit before (1,048,576): the Number products pass 2^53 and some decisions round
  for (const [a, b] of lines(U * 16, 120)) if (JSON.stringify(numberCells(a[0], a[1], b[0], b[1], U * 16)) !== JSON.stringify(exactCells(a[0], a[1], b[0], b[1], U * 16))) wrongBefore++;
  assert.ok(wrongBefore > 0, `at the unit before (1,048,576) the Number products misjudge some of these lines (${wrongBefore} of 120)`);
  // and at the largest unit now they never do
  for (const [a, b] of cases) assert.deepEqual(numberCells(a[0], a[1], b[0], b[1], U), exactCells(a[0], a[1], b[0], b[1], U));
});
