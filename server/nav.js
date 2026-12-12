// NavGrid: obstacle grid + A* pathfinding. Pure module, no game knowledge (contract in SPEC.md).
//
// World coordinates start at (0,0); cell (cx,cz) covers [cx*cell,(cx+1)*cell) and is indexed
// cz*N+cx. A cell is "covered" by a shape when its centre lies inside the shape grown by `inflate`.
// Rotation follows three.js `rotation.y` (degrees): the local +x axis maps to world (cos, -sin).
//
// Cell state is kept as counters so removing one group never unblocks a cell another group still
// covers: `solid[i]` counts non-gate shapes, `gate[i]` counts gate shapes of any owner and
// `gateBy[owner][i]` counts the gate shapes of that owner. A cell with solid 0 is passable for
// `owner` when every gate covering it belongs to that owner (gateBy[owner][i] === gate[i]).

import { cosSinDeg } from './world-geom.js';

const SQRT2 = Math.SQRT2;

export class NavGrid {
  constructor({ size, cell = 0.5 }) {
    this.size = size;
    this.cell = cell;
    this.inv = 1 / cell;
    this.n = Math.ceil(size / cell - 1e-9);
    const total = this.n * this.n;
    this.solid = new Uint16Array(total);
    this.gate = new Uint16Array(total);
    this.gateBy = new Map();          // String(owner) -> Uint16Array(total), allocated lazily
    this.groups = new Map();          // groupId -> { solid: Int32Array, gates: [[ownerKey, Int32Array]] }
    // Reusable search buffers (generation counters instead of clearing).
    this.g = new Float32Array(total);
    this.parent = new Int32Array(total);
    this.seen = new Uint32Array(total);
    this.closed = new Uint32Array(total);
    this.gen = 0;
    this.heapF = new Float64Array(4096);
    this.heapN = new Int32Array(4096);
    this.heapSize = 0;
  }

  // ---------------------------------------------------------------- obstacles

  setGroup(groupId, shapes, inflate = 0.3) {
    this._removeGroup(groupId);
    if (!shapes || shapes.length === 0) return;
    const solidCells = [];
    const gateCells = new Map();      // ownerKey -> number[]
    for (const s of shapes) {
      if (!s) continue;
      let target = solidCells;
      let ownerKey = null;
      if (s.gateOf !== undefined && s.gateOf !== null) {
        ownerKey = String(s.gateOf);
        target = gateCells.get(ownerKey);
        if (!target) gateCells.set(ownerKey, (target = []));
      }
      this._rasterize(s, inflate, target);
    }
    const entry = { solid: Int32Array.from(solidCells), gates: [] };
    for (const c of solidCells) this.solid[c]++;
    for (const [ownerKey, cells] of gateCells) {
      const arr = Int32Array.from(cells);
      let by = this.gateBy.get(ownerKey);
      if (!by) this.gateBy.set(ownerKey, (by = new Uint16Array(this.n * this.n)));
      for (const c of arr) { this.gate[c]++; by[c]++; }
      entry.gates.push([ownerKey, arr]);
    }
    this.groups.set(groupId, entry);
  }

  _removeGroup(groupId) {
    const entry = this.groups.get(groupId);
    if (!entry) return;
    for (const c of entry.solid) this.solid[c]--;
    for (const [ownerKey, arr] of entry.gates) {
      const by = this.gateBy.get(ownerKey);
      for (const c of arr) { this.gate[c]--; by[c]--; }
    }
    this.groups.delete(groupId);
  }

  _rasterize(s, inflate, out) {
    const n = this.n, cell = this.cell, inv = this.inv;
    const before = out.length;
    let minX, maxX, minZ, maxZ;
    let hx = 0, hz = 0, cos = 1, sin = 0, r2 = 0;
    if (s.type === 'circle') {
      const r = s.r + inflate;
      r2 = r * r;
      minX = s.x - r; maxX = s.x + r; minZ = s.z - r; maxZ = s.z + r;
    } else {
      hx = s.hx + inflate; hz = s.hz + inflate;
      ({ c: cos, s: sin } = cosSinDeg(s.rot || 0));
      const ex = Math.abs(cos) * hx + Math.abs(sin) * hz;
      const ez = Math.abs(sin) * hx + Math.abs(cos) * hz;
      minX = s.x - ex; maxX = s.x + ex; minZ = s.z - ez; maxZ = s.z + ez;
    }
    // Cells whose centre ((c+0.5)*cell) lies in [min,max].
    const cx0 = Math.max(0, Math.ceil(minX * inv - 0.5));
    const cx1 = Math.min(n - 1, Math.floor(maxX * inv - 0.5));
    const cz0 = Math.max(0, Math.ceil(minZ * inv - 0.5));
    const cz1 = Math.min(n - 1, Math.floor(maxZ * inv - 0.5));
    for (let cz = cz0; cz <= cz1; cz++) {
      const pz = (cz + 0.5) * cell - s.z;
      for (let cx = cx0; cx <= cx1; cx++) {
        const px = (cx + 0.5) * cell - s.x;
        let inside;
        if (s.type === 'circle') inside = px * px + pz * pz <= r2;
        else {
          const lx = px * cos - pz * sin;
          const lz = px * sin + pz * cos;
          inside = lx <= hx && lx >= -hx && lz <= hz && lz >= -hz;
        }
        if (inside) out.push(cz * n + cx);
      }
    }
    // A shape too small to contain a cell centre still blocks the cell it stands in.
    if (out.length === before) {
      const cx = Math.floor(s.x * inv), cz = Math.floor(s.z * inv);
      if (cx >= 0 && cx < n && cz >= 0 && cz < n) out.push(cz * n + cx);
    }
  }

  // ---------------------------------------------------------------- queries

  _owner(passGatesOf) {
    if (passGatesOf === null || passGatesOf === undefined) return null;
    return this.gateBy.get(String(passGatesOf)) || null;
  }

  _free(i, by) {
    if (this.solid[i] !== 0) return false;
    const g = this.gate[i];
    return g === 0 || (by !== null && by[i] === g);
  }

  _cellFree(cx, cz, by) {
    const n = this.n;
    if (cx < 0 || cz < 0 || cx >= n || cz >= n) return false;
    return this._free(cz * n + cx, by);
  }

  isBlocked(x, z, passGatesOf = null) {
    const cx = Math.floor(x * this.inv), cz = Math.floor(z * this.inv);
    return !this._cellFree(cx, cz, this._owner(passGatesOf));
  }

  lineClear(x1, z1, x2, z2, passGatesOf = null) {
    return this._lineClear(x1, z1, x2, z2, this._owner(passGatesOf));
  }

  // Grid traversal visiting every cell the segment touches (a corner hit checks both side cells).
  _lineClear(x1, z1, x2, z2, by) {
    const inv = this.inv;
    const ax = x1 * inv, az = z1 * inv, bx = x2 * inv, bz = z2 * inv;
    let cx = Math.floor(ax), cz = Math.floor(az);
    const ex = Math.floor(bx), ez = Math.floor(bz);
    if (!this._cellFree(cx, cz, by)) return false;
    if (cx === ex && cz === ez) return true;
    const dx = bx - ax, dz = bz - az;
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tx = dx === 0 ? Infinity : (dx > 0 ? cx + 1 - ax : ax - cx) * tdx;
    let tz = dz === 0 ? Infinity : (dz > 0 ? cz + 1 - az : az - cz) * tdz;
    const limit = Math.abs(ex - cx) + Math.abs(ez - cz);
    for (let step = 0; step < limit && (cx !== ex || cz !== ez); step++) {
      const diff = tx - tz;
      if (Math.abs(diff) < 1e-9 && dx !== 0 && dz !== 0) {
        // Passing exactly through a corner: both side cells and the diagonal one must be free.
        if (!this._cellFree(cx + sx, cz, by) || !this._cellFree(cx, cz + sz, by)) return false;
        cx += sx; cz += sz; tx += tdx; tz += tdz;
      } else if (diff < 0) { cx += sx; tx += tdx; }
      else { cz += sz; tz += tdz; }
      if (!this._cellFree(cx, cz, by)) return false;
    }
    return true;
  }

  // Closest free point to (x,z): the point itself when free, else the centre of the nearest free cell.
  nearestFree(x, z, passGatesOf = null) {
    return this._nearestFree(x, z, this._owner(passGatesOf));
  }

  _nearestFree(x, z, by) {
    const n = this.n, cell = this.cell, inv = this.inv;
    const max = this.size - 1e-6;
    const px = Math.min(Math.max(x, 0), max), pz = Math.min(Math.max(z, 0), max);
    const c0x = Math.min(n - 1, Math.floor(px * inv)), c0z = Math.min(n - 1, Math.floor(pz * inv));
    if (x === px && z === pz && this._free(c0z * n + c0x, by)) return { x, z };
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= n; r++) {
      // Every cell of ring r+1 is at least r*cell away; stop once the best candidate is closer.
      if (best >= 0 && r > 0) {
        const minD = (r - 1) * cell;
        if (minD * minD > bestD) break;
      }
      const xa = c0x - r, xb = c0x + r, za = c0z - r, zb = c0z + r;
      for (let cz = Math.max(za, 0); cz <= Math.min(zb, n - 1); cz++) {
        const edgeRow = cz === za || cz === zb;
        const step = edgeRow ? 1 : Math.max(1, xb - xa);
        for (let cx = xa; cx <= xb; cx += step) {
          if (cx < 0 || cx >= n || !this._free(cz * n + cx, by)) continue;
          const ddx = (cx + 0.5) * cell - px, ddz = (cz + 0.5) * cell - pz;
          const d = ddx * ddx + ddz * ddz;
          if (d < bestD) { bestD = d; best = cz * n + cx; }
        }
      }
    }
    if (best < 0) return { x: px, z: pz };
    return { x: ((best % n) + 0.5) * cell, z: (Math.floor(best / n) + 0.5) * cell };
  }

  // ---------------------------------------------------------------- pathfinding

  // Result `points` are the waypoints to walk, excluding `from` and ending at the final point
  // (`to` itself when reached). It always holds at least one point.
  findPath(from, to, { passGatesOf = null, maxExpand = 30000 } = {}) {
    const n = this.n, cell = this.cell, inv = this.inv;
    const by = this._owner(passGatesOf);

    const startPt = this._nearestFree(from.x, from.z, by);
    const sx = Math.floor(startPt.x * inv), sz = Math.floor(startPt.z * inv);
    const toBlocked = this.isBlocked(to.x, to.z, passGatesOf);
    const goalPt = toBlocked ? this._nearestFree(to.x, to.z, by) : to;
    const gx = Math.floor(goalPt.x * inv), gz = Math.floor(goalPt.z * inv);
    const start = sz * n + sx, goal = gz * n + gx;

    // Straight line: no search needed.
    if (!toBlocked && this._lineClear(from.x, from.z, to.x, to.z, by)) {
      return { points: [{ x: to.x, z: to.z }], reached: true, expanded: 0 };
    }

    if (++this.gen >= 0xfffffff0) { this.seen.fill(0); this.closed.fill(0); this.gen = 1; }
    const gen = this.gen, g = this.g, parent = this.parent, seen = this.seen, closed = this.closed;
    const solid = this.solid, gate = this.gate;
    this.heapSize = 0;

    const D2 = SQRT2 - 1;
    const hOf = (cx, cz) => {
      const dx = Math.abs(cx - gx), dz = Math.abs(cz - gz);
      return dx > dz ? dx + D2 * dz : dz + D2 * dx;
    };
    const W = 1.001;                 // tiny tie-break towards the goal: fewer expansions

    g[start] = 0; parent[start] = -1; seen[start] = gen;
    this._push(W * hOf(sx, sz), start);
    let best = start, bestH = hOf(sx, sz), bestG = 0;
    let expanded = 0, found = false;

    while (this.heapSize > 0) {
      const cur = this._pop();
      if (closed[cur] === gen) continue;
      closed[cur] = gen;
      if (cur === goal) { found = true; best = cur; break; }
      const cx = cur % n, cz = (cur - cx) / n;
      const gc = g[cur];
      const hc = hOf(cx, cz);
      if (hc < bestH - 1e-9 || (hc <= bestH + 1e-9 && gc < bestG)) { best = cur; bestH = hc; bestG = gc; }
      if (++expanded > maxExpand) break;

      const west = cx > 0, east = cx < n - 1, north = cz > 0, south = cz < n - 1;
      for (let k = 0; k < 8; k++) {
        let dx, dz;
        switch (k) {
          case 0: dx = 1; dz = 0; break;
          case 1: dx = -1; dz = 0; break;
          case 2: dx = 0; dz = 1; break;
          case 3: dx = 0; dz = -1; break;
          case 4: dx = 1; dz = 1; break;
          case 5: dx = 1; dz = -1; break;
          case 6: dx = -1; dz = 1; break;
          default: dx = -1; dz = -1;
        }
        if (dx > 0 ? !east : dx < 0 ? !west : false) continue;
        if (dz > 0 ? !south : dz < 0 ? !north : false) continue;
        const nx = cx + dx, nz = cz + dz;
        const ni = nz * n + nx;
        if (closed[ni] === gen) continue;
        if (solid[ni] !== 0) continue;
        const gt = gate[ni];
        if (gt !== 0 && (by === null || by[ni] !== gt)) continue;
        let step = 1;
        if (dx !== 0 && dz !== 0) {   // no corner cutting
          const a = cz * n + nx, b = nz * n + cx;
          if (solid[a] !== 0 || solid[b] !== 0) continue;
          const ga = gate[a], gb = gate[b];
          if (ga !== 0 && (by === null || by[a] !== ga)) continue;
          if (gb !== 0 && (by === null || by[b] !== gb)) continue;
          step = SQRT2;
        }
        const ng = gc + step;
        if (seen[ni] === gen && ng >= g[ni]) continue;
        seen[ni] = gen; g[ni] = ng; parent[ni] = cur;
        this._push(ng + W * hOf(nx, nz), ni);
      }
    }

    // Rebuild the cell path (reversed), then smooth.
    const cells = [];
    for (let c = best; c !== -1; c = parent[c]) cells.push(c);
    cells.reverse();
    const reached = found && !toBlocked;
    const pts = [{ x: from.x, z: from.z }];
    const fromInStart = Math.floor(from.x * inv) === sx && Math.floor(from.z * inv) === sz;
    for (let i = fromInStart ? 1 : 0; i < cells.length; i++) {
      const c = cells[i];
      pts.push({ x: ((c % n) + 0.5) * cell, z: (Math.floor(c / n) + 0.5) * cell });
    }
    if (reached) {
      if (pts.length > 1) pts[pts.length - 1] = { x: to.x, z: to.z };   // goal cell centre -> exact `to`
      else pts.push({ x: to.x, z: to.z });
    } else if (pts.length === 1) {
      pts.push({ x: startPt.x, z: startPt.z });                          // nowhere to go
    }
    return { points: this._smooth(pts, by), reached, expanded };
  }

  _smooth(pts, by) {
    if (pts.length <= 2) return pts.slice(1);
    const out = [];
    let i = 0;
    const last = pts.length - 1;
    while (i < last) {
      let next = i + 1, lastOk = i + 1;
      for (let j = i + 2; j <= last && j - lastOk <= 12; j++) {
        if (this._lineClear(pts[i].x, pts[i].z, pts[j].x, pts[j].z, by)) { next = j; lastOk = j; }
      }
      out.push(pts[next]);
      i = next;
    }
    return out;
  }

  // ---------------------------------------------------------------- binary heap

  _push(f, node) {
    if (this.heapSize === this.heapF.length) {
      const nf = new Float64Array(this.heapSize * 2); nf.set(this.heapF); this.heapF = nf;
      const nn = new Int32Array(this.heapSize * 2); nn.set(this.heapN); this.heapN = nn;
    }
    const hf = this.heapF, hn = this.heapN;
    let i = this.heapSize++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hf[p] <= f) break;
      hf[i] = hf[p]; hn[i] = hn[p];
      i = p;
    }
    hf[i] = f; hn[i] = node;
  }

  _pop() {
    const hf = this.heapF, hn = this.heapN;
    const top = hn[0];
    const size = --this.heapSize;
    if (size > 0) {
      const f = hf[size], node = hn[size];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= size) break;
        if (c + 1 < size && hf[c + 1] < hf[c]) c++;
        if (hf[c] >= f) break;
        hf[i] = hf[c]; hn[i] = hn[c];
        i = c;
      }
      hf[i] = f; hn[i] = node;
    }
    return top;
  }
}
