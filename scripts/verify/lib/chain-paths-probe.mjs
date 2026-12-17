// The path search built into the box (delivery `chain-box-paths`, Era version 3, blockchain/src/paths.js, LANGUAGE.md
// `path`), shared by scenarios/chain-box.mjs part 10 (Node) and lib/chain-paths-worker.mjs (a worker of Chromium and of
// Firefox). Imports nothing: the modules are passed in (Node's files or the served /src/ and /test/), so the same code
// runs in every engine.
//
//   pathCases(gridStore)            the grids and questions (an unreachable goal, a maze, a gate, generated grids...)
//   pathsProbe({box, gridStore, chain, Node, MemoryStorage, crypto, canon, registry, price}) -> what the scenario compares
//     price: {perUnit, ordinaryCases, WORST_V3, samples} or null (no price measured)
//   pathValid(c, answer)            Node only: an unsmoothed path is a walk of the window and, found, of the least cost
//
// Every number of the grids comes from an integer generator (Math.imul): no float decides a case.

export const MAIN = 'fn main(input) { return path(input.g, input.a); }';
const GRID = (cols, rows, tile = 16, per = 8, bits = 5) => ({ key: 'g/', cols, rows, tile, per, bits });
const READ = { read: ['g/*'] };

/** The walled goal: a ring of solid cells two cells round (gx, gz). */
const ring = (gx, gz) => (x, z) => (Math.max(Math.abs(x - gx), Math.abs(z - gz)) === 2 ? 1 : 0);
/** A maze: every odd row a wall open at one end, the other end at the next wall (the longest path there is). */
const maze = (cols) => (x, z) => (z % 2 === 1 && x !== (z % 4 === 1 ? cols - 1 : 0) ? 1 : 0);
/** A wall down column 16 with a gate of land 3 (2 + 3) at row 8 and a gap at row 0. */
const gated = (x, z) => (x === 16 ? (z === 8 ? 5 : z === 0 ? 0 : 1) : 0);

function gen(seed) {
  let s = seed >>> 0;
  return (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n; };
}
const pick = (r, l) => l[r(l.length)];

/** A generated grid: a random tile shape, walls and gates, window, points, cost, line and smoothing. */
function generated(seed) {
  const r = gen(seed * 7919 + 17);
  const tile = pick(r, [1, 2, 4, 8, 16]), per = pick(r, [1, 2, 4, 8].filter((p) => tile % p === 0)), bits = pick(r, [2, 3, 5]);
  const cols = tile * (1 + r(Math.max(1, Math.floor(40 / tile)))), rows = 4 + r(36);
  const density = 10 + r(35), vals = [];
  for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) { const u = r(100); vals.push(u < density ? 1 : u < density + 6 ? 2 + r(2) : 0); }
  const cell = (x, z) => vals[z * cols + x];
  const unit = pick(r, [2, 10, 20, 5000]);
  const x0 = r(Math.floor(cols / 3) + 1), z0 = r(Math.floor(rows / 3) + 1), x1 = x0 + r(cols - x0), z1 = z0 + r(rows - z0);
  const inWin = () => [(x0 + r(x1 - x0 + 1)) * unit + r(unit), (z0 + r(z1 - z0 + 1)) * unit + r(unit)];
  const a = { from: inWin(), to: r(10) < 8 ? inWin() : [r(cols * unit), r(rows * unit)], unit, win: [x0, z0, x1, z1], max: r(10) < 2 ? r(30) : 5000 };
  if (r(10) < 7) a.pass = r(2) ? [0, 2] : [0];
  if (r(2)) a.cost = pick(r, [[1000000, 1414214, 1000], [1000000, 1414214, 1001], [10, 14, 0], [7, 10, 2500], [5, 5, 1000]]);
  if (r(2)) a.line = true;
  if (r(2)) a.smooth = pick(r, [1, 4, 12, 64]);
  return { id: 'generated grid ' + seed, kind: 'generated', g: GRID(cols, rows, tile, per, bits), cell, a };
}

/** The cases: {id, kind, g, cell, a, fuel?}. The store of each is gridStore of its cells (price-cases.js). */
export function pathCases() {
  const out = [];
  const add = (c) => out.push(c);
  // the goal walled off: every cell of the window but the ring and what it holds expanded, the path to the nearest
  add({ id: 'unreachable: the goal walled off, a window of 96 x 96', kind: 'unreachable', g: GRID(96, 96), cell: ring(80, 80), a: { from: [10, 10], to: [1610, 1610], unit: 20, win: [0, 0, 95, 95], max: 9216 } });
  add({ id: 'unreachable, smoothed 12 ahead, the line tried first', kind: 'unreachable', g: GRID(96, 96), cell: ring(80, 80), a: { from: [10, 10], to: [1610, 1610], unit: 20, win: [0, 0, 95, 95], max: 9216, smooth: 12, line: true } });
  // a maze of 64 x 64: a path of about 2,000 cells, as it is and smoothed
  add({ id: 'maze of 64 x 64, every cell centre', kind: 'maze', g: GRID(64, 64), cell: maze(64), a: { from: [1, 1], to: [1, 125], unit: 2, win: [0, 0, 63, 63], max: 4096 } });
  add({ id: 'maze of 64 x 64, smoothed 16 ahead', kind: 'maze', g: GRID(64, 64), cell: maze(64), a: { from: [1, 1], to: [1, 125], unit: 2, win: [0, 0, 63, 63], max: 4096, smooth: 16 } });
  add({ id: 'maze of 64 x 64, weight 0 (a search by cost alone)', kind: 'maze', g: GRID(64, 64), cell: maze(64), a: { from: [1, 1], to: [1, 125], unit: 2, win: [0, 0, 63, 63], max: 4096, cost: [1000000, 1414214, 0] } });
  // a gate: open to its land's walker, shut to another (round by the gap)
  add({ id: 'gate of land 3 passed (pass [0, 5])', kind: 'gate', g: GRID(32, 16), cell: gated, a: { from: [100, 170], to: [540, 170], unit: 20, win: [0, 0, 31, 15], max: 512, pass: [0, 5] } });
  add({ id: 'gate of land 3 shut to another walker', kind: 'gate', g: GRID(32, 16), cell: gated, a: { from: [100, 170], to: [540, 170], unit: 20, win: [0, 0, 31, 15], max: 512 } });
  // the straight line holds; cut at its most cells; cut at its own fuel; the run out of fuel in the middle
  add({ id: 'an open field: the straight line holds', kind: 'line', g: GRID(64, 64), cell: () => 0, a: { from: [5, 5], to: [1201, 1001], unit: 20, win: [0, 0, 63, 63], max: 4096, line: true } });
  add({ id: 'cut at its most cells (max 10)', kind: 'max', g: GRID(96, 96), cell: ring(80, 80), a: { from: [10, 10], to: [1610, 1610], unit: 20, win: [0, 0, 95, 95], max: 10 } });
  add({ id: 'cut at its own fuel (6,000) in the middle of the search', kind: 'own', g: GRID(96, 96), cell: ring(80, 80), a: { from: [10, 10], to: [1610, 1610], unit: 20, win: [0, 0, 95, 95], max: 9216, fuel: 6000 } });
  add({ id: 'the run out of fuel in the middle of a search (3,000)', kind: 'outOfFuel', g: GRID(96, 96), cell: ring(80, 80), fuel: 3000, a: { from: [10, 10], to: [1610, 1610], unit: 20, win: [0, 0, 95, 95], max: 9216 } });
  for (let s = 1; s <= GENERATED; s++) add(generated(s));
  return out;
}
export const GENERATED = 48;

/** One run's fingerprint: everything that must be the same in every engine. */
const print = (x) => ({ ending: x.ending, reason: x.reason, fuel: x.fuel, memory: x.memory, result: x.result, digest: x.digest, text: x.text || '' });

/** Every case run twice (the second on a fresh copy of its store): [first, second]. */
export function runCases({ box, gridStore }) {
  const p = box.compile(MAIN, 3);
  if (!p.ok) throw new Error('the probe\'s program does not compile in version 3: ' + p.text);
  const out = [];
  for (const c of pathCases()) {
    const data = gridStore({ ...c.g, cell: c.cell });
    const input = JSON.stringify({ g: c.g, a: c.a });
    const opts = () => ({ version: 3, store: { ...data }, reach: READ, ...(c.fuel ? { fuel: c.fuel } : {}) });
    out.push({ id: c.id, kind: c.kind, runs: [print(box.run(p.program, input, opts())), print(box.run(p.program, input, opts()))] });
  }
  return out;
}

/** Programs of an earlier version cannot name the built-in; a version 2 program may take the name for its own. */
export function versionsProbe({ box }) {
  const v = (n) => { const c = box.compile(MAIN, n); return [c.ok, c.reason]; };
  const own = box.compile('fn path(a, b) { return a + b; }\nfn main(input) { return path(2, 3); }', 2);
  const ownRun = own.ok ? box.run(own.program, 'null', { version: 2 }) : null;
  // a program compiled in version 3 run as version 2 is refused
  const p3 = box.compile(MAIN, 3);
  const asV2 = box.run(p3.program, 'null', { version: 2 });
  return { v1: v(1), v2: v(2), v3: v(3), ownName: own.ok ? [ownRun.ending, ownRun.result, ownRun.fuel] : [own.ok, own.reason], v3AsV2: [asV2.ending, asV2.reason] };
}

/** Chains: version 2 refuses an Era 3 program (306) and a genesis seeding one; version 3 runs searches on three nodes that agree. */
export async function chainProbe({ chain, Node, MemoryStorage, crypto, canon }) {
  const key = await crypto.ed25519.signer(crypto.hash('erafaber verify chain-box paths author'));
  const charter = 'The charter of the chain-box path chain.\n';
  // a program of the signer that walls a row of its own grid off and searches it
  const src = 'fn main(input) { let me = signer(); write(join([me, "/g/1"], ""), [1, 1]); return path({key: join([me, "/g/"], ""), cols: 16, rows: 4, tile: 16, per: 8, bits: 5}, input); }';
  const reach = { read: ['{owner}/*'], write: ['{owner}/*'] };
  const out = {};
  try { chain.makeGenesis('p', key.pub, [{ era: 3, name: 'p', reach: { read: [], write: [] }, source: 'fn main(input) { return 0; }' }], { chain: 2, day: 5, charter }); out.seedV2 = 'accepted'; } catch (e) { out.seedV2 = String(e.message); }
  for (const version of [2, 3]) {
    const genesis = chain.makeGenesis('chain-box-paths-' + version, key.pub, [], { chain: version, day: 5, charter });
    const nodes = [await Node.create({ genesis, signer: key, crypto: crypto.ed25519, storage: new MemoryStorage() }), await Node.create({ genesis, crypto: crypto.ed25519 }), await Node.create({ genesis, crypto: crypto.ed25519 })];
    const gh = chain.genesisHash(genesis);
    let disagree = 0, refusedAtQueue = 0;
    const submit = async (fields) => { const o = await chain.signOrder(key, gh, await nodes[0].nextSeq(key.pub), fields); const s = await nodes[0].submit(o); if (!s.ok) refusedAtQueue++; };
    const block = async () => {
      const b = await nodes[0].author();
      for (const n of nodes.slice(1)) if (!(await n.receive(b.text)).ok) disagree++;
      if (!nodes.every((n) => n.head.hash === nodes[0].head.hash && n.head.state === nodes[0].head.state)) disagree++;
      return JSON.parse(b.text);
    };
    await submit({ kind: 'install', name: 'walk', size: 'mine', era: 3, source: src, reach });
    // a program of Era version 2 that names its own function path: runs as before on either chain
    await submit({ kind: 'install', name: 'old', size: 'mine', era: 2, source: 'fn path(a, b) { return a + b; }\nfn main(input) { return path(input, 1); }', reach: { read: [], write: [] } });
    const b1 = await block();
    for (const to of [[150, 5], [150, 35], [5, 35]]) await submit({ kind: 'call', program: key.pub + '.walk', input: canon.canon({ from: [5, 5], to, unit: 10, win: [0, 0, 15, 3], max: 100, line: true, smooth: 4 }) });
    await submit({ kind: 'call', program: key.pub + '.old', input: '41' });
    const b2 = await block();
    out['v' + version] = {
      era: genesis.era, eras: chain.chainParams(genesis).eras, refusedAtQueue, disagree,
      installs: b1.receipts.map((x) => [x.ending, x.reason]), calls: b2.receipts.map((x) => [x.ending, x.reason, x.fuel]),
      head: { height: nodes[0].head.height, hash: nodes[0].head.hash, state: nodes[0].head.state },
    };
  }
  return out;
}

/**
 * The price test's rule (blockchain/test/price-measure.js priceTest) on the path search's adversarial cases (price-cases.js
 * WORST_V3): the ordinary time a unit, the median of the samples measured before and after (the smaller of each), every
 * case's smallest time a unit over its rounds, a case over the factor measured again (twice the time, more rounds) up to
 * `retries` times; its ratio to the ordinary time.
 */
export function pathPrice({ perUnit, ordinaryCases, WORST_V3, samples, factor, ms = 30, rounds = 3, retries = 2 }) {
  const t0 = performance.now();
  const ordinaryRound = () => ordinaryCases(samples).map((c) => perUnit(c, ms, rounds));
  const before = ordinaryRound();
  const rows = WORST_V3.map((c) => ({ case: c, ...perUnit(c, ms, rounds) }));
  const after = ordinaryRound();
  const sorted = before.map((b, i) => Math.min(b.ns, after[i].ns)).sort((x, y) => x - y);
  const ordinary = sorted[(sorted.length - 1) >> 1];
  for (const row of rows) {
    for (let k = 0; k < retries && row.ns / ordinary > factor; k++) {
      const again = perUnit(row.case, ms * 2, rounds + 2);
      if (again.ns < row.ns) row.ns = again.ns;
    }
    row.ratio = row.ns / ordinary;
    delete row.case;
  }
  return { ordinary, factor, rows: rows.map((x) => ({ id: x.id, of: x.of, ns: x.ns, ratio: x.ratio, fuel: x.fuel, ending: x.ending })), ms: Math.round(performance.now() - t0) };
}

// ---------------------------------------------------------------- the line of sight, exact (delivery chain-game-work, A1)
/** The cells paths.js line() visits from a to b (points in 1/U of a cell), in BigInt: the exact reference (a corner
 * passed exactly visits both side cells). The same steps as blockchain/test/paths.test.js exactCells. */
export function exactCells(ax, az, bx2, bz2, U) {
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
/** The line grid: 4,096 x 256 cells (the most a grid holds), a window of 4,096 x 64 (the most a window holds). */
export const LINE_GRID = { key: 'g/', cols: 4096, rows: 256, tile: 64, per: 8, bits: 1 };
const LZ0 = 96, LINE_WIN = [0, LZ0, 4095, LZ0 + 63];
export const LINES = 40;
const egcd = (p, q) => { let [r0, r1, s0, s1, t0, t1] = [p, q, 1n, 0n, 0n, 1n]; while (r1 !== 0n) { const k = r0 / r1; [r0, r1] = [r1, r0 - k * r1]; [s0, s1] = [s1, s0 - k * s1]; [t0, t1] = [t1, t0 - k * t1]; } return [r0, s0, t0]; };
/** A line from a that passes the corner (X, Z) with P * dz - Q * dx = d (P, Q from a to the corner): at the corner's
 * cell the step decides by exactly d (0: through the corner), its other end beyond the corner; null if none. */
function nearCorner(u, X, Z, ax, az, d) {
  const P = BigInt(X * u - ax), Q = BigInt(Z * u - az), [g, sp, tq] = egcd(P, Q), D = BigInt(d);
  if (D % g !== 0n) return null;
  const x0 = -tq * D / g, y0 = sp * D / g, stx = P / g, sty = Q / g;
  let k = (P + 1n - x0) / stx;
  while (x0 + k * stx <= P) k++;
  const x = x0 + k * stx, y = y0 + k * sty;
  if (y <= Q || x >= 2n * P || P * y - Q * x !== D) return null;
  return [[ax, az], [ax + Number(x), az + Number(y)]];
}
/** The lines at unit U (integer generator): [{a, b, X, Z, d}], d cycling 0, 1, -1, 2, -2. */
export function lineCases(U, n = LINES) {
  const r = gen(2025);
  const out = [];
  while (out.length < n) {
    const X = 400 + r(1600), Z = LZ0 + 4 + r(26), d = [0, 1, -1, 2, -2][out.length % 5];
    const ax = r(X - 200) * U + r(U), az = (LZ0 + 1 + r(Z - LZ0 - 2)) * U + r(U);
    const l = nearCorner(U, X, Z, ax, az, d);
    if (l && l[1][1] < (LZ0 + 64) * U) out.push({ a: l[0], b: l[1], X, Z, d });
  }
  return out;
}
/** The store of the line grid with one cell blocked (tiles of 64 x 1, 8 numbers of 8 cells; a missing tile is open). */
const oneCell = (c) => ({ ['g/' + (c[1] * 64 + Math.floor(c[0] / 64))]: '[' + Array.from({ length: 8 }, (_, i) => (i === Math.floor((c[0] % 64) / 8) ? 2 ** (c[0] % 8) : 0)).join(',') + ']' });
/**
 * Each line at the largest unit (box LIMITS_V3.unit) asked with `line: true, max: 0` three times: open, and with each
 * of the two cells beside the corner blocked; `expect` is the exact reference's (the line holds unless it touches the
 * blocked cell). Then one question at the largest unit + 1 (refused). In every engine: the same answers and fuel.
 */
export function runLines({ box }) {
  const U = box.LIMITS_V3.unit;
  const p = box.compile(MAIN, 3);
  const ask = (a, b, unit, blocked) => {
    const input = JSON.stringify({ g: LINE_GRID, a: { from: a, to: b, unit, win: LINE_WIN, max: 0, line: true } });
    return print(box.run(p.program, input, { version: 3, store: blocked ? oneCell(blocked) : {}, reach: READ }));
  };
  const out = [];
  for (const [i, l] of lineCases(U).entries()) {
    const touched = new Set(exactCells(l.a[0], l.a[1], l.b[0], l.b[1], U).map((c) => c.join(',')));
    for (const blocked of [null, [l.X, l.Z - 1], [l.X - 1, l.Z]]) {
      out.push({ id: `line ${i} (d ${l.d})` + (blocked ? ' blocked ' + blocked.join(',') : ' open'), d: l.d, blocked, touched: blocked ? touched.has(blocked.join(',')) : false, expect: !(blocked && touched.has(blocked.join(','))), run: ask(l.a, l.b, U, blocked) });
    }
  }
  const l0 = lineCases(U, 1)[0];
  const over = ask(l0.a, l0.b, U + 1, null);
  return { unit: U, rows: out, over };
}

export async function pathsProbe(m) {
  const t0 = performance.now();
  const cases = runCases(m);
  const casesMs = Math.round(performance.now() - t0);
  const versions = versionsProbe(m);
  const chain = await chainProbe(m);
  const lines = runLines(m);
  const price = m.price ? pathPrice({ ...m.price, factor: m.box.PRICE_FACTOR }) : null;
  return { cases, casesMs, versions, chain, lines, price, ms: Math.round(performance.now() - t0) };
}

/**
 * Node only: an answer without smoothing nor the line is a walk from the start cell through walkable cells of the
 * window, eight neighbours, no corner cut; found, it ends in the goal cell, and when the estimate is not weighed above
 * its cost (weight <= 1000) its cost is the least there is (Dijkstra over the window).
 */
export function pathValid(c, ans) {
  const a = c.a, U = a.unit, [x0, z0, x1, z1] = a.win, pass = new Set(a.pass || [0]);
  const [S, D, W] = a.cost || [1000000, 1414214, 1000];
  const walk = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && pass.has(c.cell(x, z));
  const cellOf = (x, z) => [Math.floor(x / U), Math.floor(z / U)];
  const st = a.start || cellOf(a.from[0], a.from[1]), gl = a.goal || cellOf(a.to[0], a.to[1]);
  const cells = [st];
  for (let i = 0; i < ans.pts.length; i += 2) cells.push(cellOf(ans.pts[i], ans.pts[i + 1]));
  if (cells.length > 1 && cells[1][0] === st[0] && cells[1][1] === st[1]) cells.splice(1, 1);   // [from] or the start's own centre
  let cost = 0;
  for (let i = 1; i < cells.length; i++) {
    const [px, pz] = cells[i - 1], [cx, cz] = cells[i], dx = cx - px, dz = cz - pz;
    if (Math.abs(dx) > 1 || Math.abs(dz) > 1 || (dx === 0 && dz === 0)) return 'step ' + i + ' is not to a neighbour: ' + JSON.stringify([cells[i - 1], cells[i]]);
    if (!walk(cx, cz)) return 'step ' + i + ' into a cell it may not walk ' + JSON.stringify(cells[i]);
    if (dx && dz && (!walk(cx, pz) || !walk(px, cz))) return 'step ' + i + ' cuts a corner';
    cost += dx && dz ? D : S;
  }
  const last = cells[cells.length - 1];
  if (ans.found && (last[0] !== gl[0] || last[1] !== gl[1])) return 'found, but the path ends in ' + JSON.stringify(last);
  if (ans.found && W <= 1000) {
    const least = leastCost(walk, st, gl, S, D);
    if (least !== cost) return 'its cost ' + cost + ', the least ' + least;
  }
  if (!ans.found && !ans.cut && Number.isFinite(leastCost(walk, st, gl, S, D))) return 'not found nor cut, yet the goal can be reached';
  return null;
}
function leastCost(walk, st, gl, S, D) {
  const dist = new Map([[st.join(','), 0]]), done = new Set();
  for (;;) {
    let bk = null, bd = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && d < bd) { bk = k; bd = d; }
    if (bk === null) return Infinity;
    if (bk === gl.join(',')) return bd;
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
