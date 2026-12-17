// The path search built into the box, Era version 3: path(grid, ask) (blockchain/LANGUAGE.md). A program
// names a grid kept in the store and asks for a path on it; the box searches it (A* on the cells, eight
// neighbours, no corner cut), optionally tries the straight line first and smooths the path found, and
// gives back {cut, exp, found, fuel, line, pts}. Integers only, the same in every engine: f = 1000 g +
// weight h (h the octile distance in the same costs), and the open set is a binary heap whose every step is
// fixed here, the game's own (sim/nav.js): a push moves an entry up while its parent's f is larger, a pop
// puts the last entry at the top and moves it down to the smaller child (the right one only when its f is
// smaller) while that child's f is smaller. Of entries of equal f the heap gives the one these steps give
// (a function of the pushes alone): a total order such as (f, order of pushes) or (f, cell) leaves the
// game's results on its recorded start, whose units go round obstacles either way at exactly equal cost
// (NOTES.md). No float, no Map, no host sort, no iteration of an object.
//
// THE GRID (a record): {key, cols, rows, tile, per, bits}. Cell (x, z), 0 <= x < cols, 0 <= z < rows, is
// in the tile k = z * (cols / tile) + x / tile, kept under the key `key` followed by k in decimal; a tile is
// `tile` cells of one row, a list of tile / per integers, integer i holding cells i * per .. i * per + per
// - 1, each `bits` bits, the first the lowest (value = (n / 2^(bits * j)) % 2^bits). An absent key is a
// tile of zeros. Tiles are read as read() reads a key (the reach, the run's own writes, the price).
// THE QUESTION (a record): from, to: points [x, z] in units of 1/unit of a cell inside the grid; win: the
// window [x0, z0, x1, z1] of cells the search and its lines of sight may look at (a cell outside it is
// not walkable); max: the most cells expanded; and optionally start, goal: cells [x, z] (from's and to's
// cells), pass: the values walkable (a list, [0]), cost: [straight, diagonal, weight in thousandths]
// ([1000000, 1414214, 1000]), line: try the straight line from -> to first (false), smooth: look ahead
// that many waypoints for a straight line (0: none), fuel: the most this call may spend beyond its fixed
// price (PRICES_V3.path, always charged; none: as far as the run's fuel goes).
// THE ANSWER: pts the waypoints after from, [x, z, ...] (cell centres; the last is `to` when the goal was
// found and to is in the goal cell; [from] when nowhere to go; [] when nothing could be paid); found (the
// goal cell was reached, or the straight line held: line true); exp the cells expanded; cut (the search
// stopped at max cells or at its fuel, or its smoothing at its fuel); fuel what the call spent.
//
// MEMORY: the buffers of a window and of the open set are kept by the box between calls and grown by
// doubling (at most LIMITS_V3.window cells and 1 + 8 times as many entries); a run is charged the memory
// of the largest window and open set its own searches used (prices.js PRICES_V3), never twice.

import { LIMITS_V3 as L, LIMITS } from './limits.js';
import { ENDING, REASON_V2 as REASON } from './codes.js';
import { PRICES_V3 as P, listMemory, recordMemory } from './prices.js';
import { Rec, find, Stop, newArray } from './values.js';
import { isArray, Int32, Float64, Bytes, joinParts } from './capture.js';

const kindName = (v) => (v === null ? 'null' : typeof v === 'number' ? 'an integer' : typeof v === 'string' ? 'a string'
  : typeof v === 'boolean' ? 'a boolean' : isArray(v) ? 'a list' : 'a record');
const wrongKind = (what, v) => new Stop(ENDING.fault, REASON.wrongKind, 'path: ' + what + ', found ' + kindName(v));
const bad = (text) => new Stop(ENDING.fault, REASON.badArgument, 'path: ' + text);

/** 2^0 .. 2^52, exact. */
const POW = [];
for (let i = 0, p = 1; i <= 52; i++, p *= 2) POW[i] = p;
const GRID_FIELDS = ['bits', 'cols', 'key', 'per', 'rows', 'tile'];
const ASK_FIELDS = ['cost', 'from', 'fuel', 'goal', 'line', 'max', 'pass', 'smooth', 'start', 'to', 'unit', 'win'];
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const CUT = -1;

// ---------------------------------------------------------------- the buffers, kept between calls
// window cell i: G its cost from the start, PAR its parent (-1 the start), SEEN / CLOSED marked with the
// search's number, CODE its value once read (CGEN), and the tiles of the window's rows (TARR, TGEN)
let cap = 0, G, PAR, SEEN, CLOSED, CODE, CGEN, TGEN, TARR;
let hcap = 0, HF, HN; // the open set: f and the cell
let gen = 0;
const PASS = new Bytes(256);

function grow(cells) {
  let n = cap === 0 ? 1024 : cap;
  while (n < cells) n *= 2;
  G = new Float64(n); PAR = new Int32(n); SEEN = new Int32(n); CLOSED = new Int32(n);
  CODE = new Bytes(n); CGEN = new Int32(n); TGEN = new Int32(n); TARR = newArray(n);
  for (let i = 0; i < n; i++) TARR[i] = null;
  cap = n; gen = 0;
}
function growHeap(need) {
  let n = hcap === 0 ? 1024 : hcap;
  while (n < need) n *= 2;
  const f = new Float64(n), c = new Int32(n);
  for (let i = 0; i < hcap; i++) { f[i] = HF[i]; c[i] = HN[i]; }
  HF = f; HN = c; hcap = n;
}

// ---------------------------------------------------------------- one call (the box is never entered twice)
let W = null, budget = 0, spent = 0, reserve = 0;
let gkey = '', tile = 0, per = 0, bits = 0, mask = 0, ints = 0, top = 0, tilesRow = 0;
let x0 = 0, z0 = 0, x1 = 0, z1 = 0, ww = 0, tc0 = 0, tcols = 0, unit = 0;
let hs = 0;

/** Charges n when this call's own budget holds it (the waypoints still to pay kept apart): false when not (cut). */
function pay(n) {
  if (spent + n + reserve > budget) return false;
  W.charge(n);
  spent += n;
  return true;
}

/** The tile k: its list, null when the key is absent, undefined when its read could not be paid. */
function readTile(k) {
  const key = gkey + k;
  const t = W.readPaid(key, pay);
  if (t === undefined || t === null) return t;
  if (!isArray(t) || t.length !== ints) throw bad("the tile '" + key + "' is not a list of " + ints + ' integers');
  for (let i = 0; i < ints; i++) {
    const n = t[i];
    if (typeof n !== 'number' || n < 0 || n >= top) throw bad("the tile '" + key + "' holds a value that is not an integer from 0 below 2^" + (per * bits));
  }
  return t;
}

/** Can a walker step into cell (cx, cz)? 1 yes, 0 no (outside the window, or not a value it passes), CUT. */
function free(cx, cz) {
  if (cx < x0 || cx > x1 || cz < z0 || cz > z1) return 0;
  const i = (cz - z0) * ww + (cx - x0);
  if (CGEN[i] === gen) return PASS[CODE[i]];
  const o = cx % tile, tc = (cx - o) / tile, ti = (cz - z0) * tcols + (tc - tc0);
  let t;
  if (TGEN[ti] === gen) t = TARR[ti];
  else {
    t = readTile(cz * tilesRow + tc);
    if (t === undefined) return CUT;
    TGEN[ti] = gen; TARR[ti] = t;
  }
  let v = 0;
  if (t !== null) {
    const j = o % per, n = t[(o - j) / per], s = POW[bits * j];
    v = ((n - n % s) / s) % mask;
  }
  CGEN[i] = gen; CODE[i] = v;
  return PASS[v];
}

/**
 * Every cell the segment touches is walkable (a corner passed exactly needs both side cells): 1, 0, or CUT. Each step
 * compares bx * adz with bz * adx: within LIMITS_V3 (unit, grid) both products are below 2^52, so the comparison is
 * exact in every engine and equal to the one of 64-bit integers.
 */
function line(ax, az, bx2, bz2) {
  if (!pay(P.pathLine)) return CUT;
  const U = unit;
  let cx = (ax - ax % U) / U, cz = (az - az % U) / U;
  const ex = (bx2 - bx2 % U) / U, ez = (bz2 - bz2 % U) / U;
  let f = free(cx, cz);
  if (f !== 1) return f;
  if (cx === ex && cz === ez) return 1;
  const dx = bx2 - ax, dz = bz2 - az, sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const adx = dx < 0 ? -dx : dx, adz = dz < 0 ? -dz : dz;
  let bx = dx > 0 ? (cx + 1) * U - ax : ax - cx * U;
  let bz = dz > 0 ? (cz + 1) * U - az : az - cz * U;
  const limit = (ex > cx ? ex - cx : cx - ex) + (ez > cz ? ez - cz : cz - ez);
  for (let step = 0; step < limit && (cx !== ex || cz !== ez); step++) {
    if (!pay(P.pathStep)) return CUT;
    const d = adx === 0 ? 1 : adz === 0 ? -1 : bx * adz - bz * adx;
    if (d === 0) {
      f = free(cx + sx, cz); if (f !== 1) return f;
      f = free(cx, cz + sz); if (f !== 1) return f;
      cx += sx; cz += sz; bx += U; bz += U;
    } else if (d < 0) { cx += sx; bx += U; } else { cz += sz; bz += U; }
    f = free(cx, cz);
    if (f !== 1) return f;
  }
  return 1;
}

function push(f, node) {
  if (hs + 1 > W.pathHeap) { W.alloc(P.pathHeapMem); W.pathHeap = hs + 1; }
  if (hs >= hcap) growHeap(hs + 1);
  let i = hs++;
  while (i > 0) {
    const pp = (i - 1) >> 1;
    if (HF[pp] <= f) break;
    HF[i] = HF[pp]; HN[i] = HN[pp];
    i = pp;
  }
  HF[i] = f; HN[i] = node;
}
function pop() {
  const first = HN[0], size = --hs;
  if (size > 0) {
    const f = HF[size], node = HN[size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= size) break;
      if (c + 1 < size && HF[c + 1] < HF[c]) c++;
      if (HF[c] >= f) break;
      HF[i] = HF[c]; HN[i] = HN[c];
      i = c;
    }
    HF[i] = f; HN[i] = node;
  }
  return first;
}

// ---------------------------------------------------------------- the arguments
const field = (r, name) => { const i = find(r.k, name); return i < 0 ? undefined : r.v[i]; };
const isInt = (v) => typeof v === 'number';
function ints2(v, what, n) {
  if (!isArray(v) || v.length !== n) throw wrongKind(what + ' is a list of ' + n + ' integers', v);
  for (let i = 0; i < n; i++) if (!isInt(v[i])) throw wrongKind(what + ' is a list of ' + n + ' integers', v[i]);
  return v;
}
function only(r, names, what) {
  if (!(r instanceof Rec)) throw wrongKind(what + ' is a record', r);
  for (let i = 0; i < r.k.length; i++) if (find(names, r.k[i]) < 0) throw bad(what + ' has no field ' + r.k[i] + ' (its fields: ' + joinParts(names, ', ') + ')');
}
function whole(r, name, lo, hi, what) {
  const v = field(r, name);
  if (!isInt(v)) throw wrongKind(what + '.' + name + ' is an integer', v);
  if (v < lo || v > hi) throw bad(what + '.' + name + ' is from ' + lo + ' to ' + hi + ', not ' + v);
  return v;
}

/** path(grid, ask) for the run whose World is w: the answer, a record. */
export function pathSearch(w, grid, ask) {
  only(grid, GRID_FIELDS, 'the grid');
  only(ask, ASK_FIELDS, 'the question');
  const key = field(grid, 'key');
  if (typeof key !== 'string') throw wrongKind('the grid\'s key is a string', key);
  if (key.length < 1 || key.length > L.key - 8) throw bad('the grid\'s key is 1 to ' + (L.key - 8) + ' characters');
  const cols = whole(grid, 'cols', 1, L.side, 'grid'), rows = whole(grid, 'rows', 1, L.side, 'grid');
  if (cols * rows > L.grid) throw bad('a grid has at most ' + L.grid + ' cells');
  const t = whole(grid, 'tile', 1, cols, 'grid'), pe = whole(grid, 'per', 1, 52, 'grid'), bi = whole(grid, 'bits', 1, 8, 'grid');
  if (cols % t !== 0 || t % pe !== 0 || pe * bi > 52) throw bad('a tile divides the columns, an integer\'s cells divide a tile, and per x bits is at most 52');
  const U = whole(ask, 'unit', 1, L.unit, 'question');
  const from = ints2(field(ask, 'from'), 'from', 2), to = ints2(field(ask, 'to'), 'to', 2);
  const outside = (pt) => pt[0] < 0 || pt[1] < 0 || pt[0] >= cols * U || pt[1] >= rows * U;
  if (outside(from) || outside(to)) throw bad('from and to are points inside the grid (0 to ' + (cols * U - 1) + ', 0 to ' + (rows * U - 1) + ')');
  const win = ints2(field(ask, 'win'), 'win', 4);
  if (win[0] < 0 || win[1] < 0 || win[0] > win[2] || win[1] > win[3] || win[2] >= cols || win[3] >= rows) throw bad('win is [x0, z0, x1, z1], cells of the grid, x0 <= x1 and z0 <= z1');
  const cells = (win[2] - win[0] + 1) * (win[3] - win[1] + 1);
  if (cells > L.window) throw bad('a window has at most ' + L.window + ' cells');
  const max = whole(ask, 'max', 0, L.window, 'question');
  const fcx = (from[0] - from[0] % U) / U, fcz = (from[1] - from[1] % U) / U;
  const tcx = (to[0] - to[0] % U) / U, tcz = (to[1] - to[1] % U) / U;
  const st = field(ask, 'start') === undefined ? [fcx, fcz] : ints2(field(ask, 'start'), 'start', 2);
  if (st[0] < win[0] || st[0] > win[2] || st[1] < win[1] || st[1] > win[3]) throw bad('the start cell is inside the window');
  const gl = field(ask, 'goal') === undefined ? [tcx, tcz] : ints2(field(ask, 'goal'), 'goal', 2);
  if (gl[0] < 0 || gl[1] < 0 || gl[0] >= cols || gl[1] >= rows) throw bad('the goal cell is a cell of the grid');
  const pass = field(ask, 'pass') === undefined ? [0] : field(ask, 'pass');
  if (!isArray(pass)) throw wrongKind('pass is a list of cell values', pass);
  if (pass.length > L.pass) throw bad('pass names at most ' + L.pass + ' values');
  for (let i = 0; i < pass.length; i++) {
    if (!isInt(pass[i])) throw wrongKind('pass is a list of cell values', pass[i]);
    if (pass[i] < 0 || pass[i] >= POW[bi]) throw bad('a value of pass is from 0 below 2^' + bi);
  }
  const cost = field(ask, 'cost') === undefined ? [1000000, 1414214, 1000] : ints2(field(ask, 'cost'), 'cost', 3);
  if (cost[0] < 1 || cost[0] > L.cost || cost[1] < cost[0] || cost[1] > 2 * cost[0] || cost[1] > L.cost || cost[2] < 0 || cost[2] > L.weight) throw bad('cost is [straight 1 to ' + L.cost + ', diagonal from straight to twice it, weight 0 to ' + L.weight + ']');
  const ln = field(ask, 'line') === undefined ? false : field(ask, 'line');
  if (typeof ln !== 'boolean') throw wrongKind('line is a boolean', ln);
  const smooth = field(ask, 'smooth') === undefined ? 0 : whole(ask, 'smooth', 0, L.smooth, 'question');
  const own = field(ask, 'fuel') === undefined ? -1 : whole(ask, 'fuel', 0, LIMITS.fuel, 'question');

  // the call's state
  W = w; budget = own < 0 ? Infinity : P.path + own; spent = 0; reserve = 0;
  w.charge(P.path); spent = P.path;
  try {
    return search(w, cols, rows, t, pe, bi, key, U, from, to, win, cells, max, st, gl, pass, cost, ln, smooth, fcx, fcz, tcx, tcz);
  } finally { W = null; }
}

function answer(w, cut, exp, found, ln, pts) {
  w.alloc(recordMemory(6) + listMemory(pts.length));
  // a record of its own (a program may add fields to it)
  return new Rec(['cut', 'exp', 'found', 'fuel', 'line', 'pts'], [cut, exp, found, spent, ln, pts]);
}

function search(w, cols, rows, t, pe, bi, key, U, from, to, win, cells, max, st, gl, pass, cost, ln, smooth, fcx, fcz, tcx, tcz) {
  gkey = key; tile = t; per = pe; bits = bi; mask = POW[bi]; ints = t / pe; top = POW[pe * bi]; tilesRow = cols / t;
  x0 = win[0]; z0 = win[1]; x1 = win[2]; z1 = win[3]; ww = x1 - x0 + 1; unit = U;
  tc0 = (x0 - x0 % t) / t; tcols = (x1 - x1 % t) / t - tc0 + 1;
  // the window: a run pays for the largest it has used (its buffers), once
  if (cells > w.pathCells) {
    if (!pay((cells - w.pathCells) >> P.pathGrowShift)) return answer(w, true, 0, false, false, []);
    w.alloc((cells - w.pathCells) * P.pathCellMem);
    w.pathCells = cells;
  }
  if (cells > cap) grow(cells);
  if (++gen >= 1073741824) { for (let i = 0; i < cap; i++) { SEEN[i] = 0; CLOSED[i] = 0; CGEN[i] = 0; TGEN[i] = 0; } gen = 1; }
  for (let i = 0; i < mask; i++) PASS[i] = 0;
  for (let i = 0; i < pass.length; i++) PASS[pass[i]] = 1;

  // the straight line first
  if (ln) {
    const r = line(from[0], from[1], to[0], to[1]);
    if (r === CUT) return answer(w, true, 0, false, false, []);
    if (r === 1) {
      if (!pay(P.pathPoint)) return answer(w, true, 0, false, false, []);
      return answer(w, false, 0, true, true, [to[0], to[1]]);
    }
  }

  // A* on the window
  const S = cost[0], D2 = cost[1] - cost[0], WT = cost[2];
  const gx = gl[0], gz = gl[1];
  const h = (cx, cz) => { const dx = cx > gx ? cx - gx : gx - cx, dz = cz > gz ? cz - gz : gz - cz; return dx > dz ? dx * S + D2 * dz : dz * S + D2 * dx; };
  const start = (st[1] - z0) * ww + (st[0] - x0);
  const goal = gx >= x0 && gx <= x1 && gz >= z0 && gz <= z1 ? (gz - z0) * ww + (gx - x0) : -1;
  hs = 0;
  reserve = 3 * P.pathPoint; // the waypoints: at most one a cell closed, and two more
  G[start] = 0; PAR[start] = -1; SEEN[start] = gen;
  const h0 = h(st[0], st[1]);
  push(WT * h0, start);
  let best = start, bestH = h0, bestG = 0, exp = 0, found = false, cut = false;
  search: while (hs > 0) {
    if (!pay(P.pathPop)) { cut = true; break; }
    const cur = pop();
    if (CLOSED[cur] === gen) continue;
    CLOSED[cur] = gen;
    if (cur === goal) { found = true; best = cur; break; }
    const ox = cur % ww, cx = ox + x0, cz = (cur - ox) / ww + z0;
    const gc = G[cur], hc = h(cx, cz);
    if (hc < bestH || (hc === bestH && gc < bestG)) { best = cur; bestH = hc; bestG = gc; }
    if (exp >= max) { cut = true; break; }
    reserve += P.pathPoint;
    if (!pay(P.pathCell)) { cut = true; break; }
    exp++;
    for (let k = 0; k < 8; k++) {
      const ddx = DX[k], ddz = DZ[k], nx = cx + ddx, nz = cz + ddz;
      if (nx < x0 || nx > x1 || nz < z0 || nz > z1) continue;
      const ni = cur + ddz * ww + ddx;
      if (CLOSED[ni] === gen) continue;
      let c = free(nx, nz);
      if (c === CUT) { cut = true; break search; }
      if (c === 0) continue;
      let step = S;
      if (ddx !== 0 && ddz !== 0) {
        c = free(nx, cz);
        if (c === CUT) { cut = true; break search; }
        if (c === 0) continue;
        c = free(cx, nz);
        if (c === CUT) { cut = true; break search; }
        if (c === 0) continue;
        step = cost[1];
      }
      const ng = gc + step;
      if (SEEN[ni] === gen && ng >= G[ni]) continue;
      SEEN[ni] = gen; G[ni] = ng; PAR[ni] = cur;
      push(1000 * ng + WT * h(nx, nz), ni);
    }
  }
  reserve = 0;

  // the waypoints: from, the centres of the cells from the start (but the start when from is in it) to the
  // best cell, the last one `to` when the goal was found and to is in it; [from] when nowhere to go
  let n = 0;
  for (let c = best; c !== -1; c = PAR[c]) n++;
  const skip = fcx === st[0] && fcz === st[1] ? 1 : 0;
  const toLast = found && tcx === gx && tcz === gz;
  let count = 1 + n - skip;
  if (count === 1) count = 2;
  pay(count * P.pathPoint); // within the reserve: always held
  const raw = newArray(2 * count);
  raw[0] = from[0]; raw[1] = from[1];
  let at = 2 * count - 2;
  if (n - skip === 0) { raw[2] = toLast ? to[0] : from[0]; raw[3] = toLast ? to[1] : from[1]; } else {
    let c = best, first = true;
    for (let i = 0; i < n - skip; i++) {
      const ox = c % ww;
      if (first && toLast) { raw[at] = to[0]; raw[at + 1] = to[1]; } else { raw[at] = (ox + x0) * U + (U - U % 2) / 2; raw[at + 1] = ((c - ox) / ww + z0) * U + (U - U % 2) / 2; }
      first = false;
      at -= 2;
      c = PAR[c];
    }
  }
  w.alloc(listMemory(2 * count));

  // smoothing: each waypoint the farthest of the next `smooth` it sees in a straight line; a line the
  // call's fuel cannot pay ends it, the rest of the waypoints as they are
  const np = count;
  let pts;
  if (smooth === 0 || np <= 2) {
    pts = newArray(2 * np - 2);
    for (let i = 2; i < 2 * np; i++) pts[i - 2] = raw[i];
  } else {
    pts = [];
    let i = 0, stopped = false;
    const last = np - 1;
    while (i < last) {
      let next = i + 1, lastOk = i + 1;
      if (!stopped) {
        for (let j = i + 2; j <= last && j - lastOk <= smooth; j++) {
          const r = line(raw[2 * i], raw[2 * i + 1], raw[2 * j], raw[2 * j + 1]);
          if (r === CUT) { stopped = true; cut = true; break; }
          if (r === 1) { next = j; lastOk = j; }
        }
      }
      pts[pts.length] = raw[2 * next]; pts[pts.length] = raw[2 * next + 1];
      i = next;
    }
  }
  return answer(w, cut, exp, found, false, pts);
}
