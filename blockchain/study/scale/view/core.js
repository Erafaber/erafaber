// The measurements that must run in every engine (REPORT.md, parts 1 and 5), the same file in Node and in a browser's
// worker (worker.js): the view programs of views.era and the ground of ground.era run in the box exactly as a node
// would run a reading entry (blockchain/src/box.js run: the chain's limits, a compiled program, the entry named).
// Nothing here is consensus work: a view never runs in a block. Imports blockchain/src only.
import { run, compile, LIMITS_V3 } from '../../../src/box.js';
import { canon, parseCanon } from '../../../src/canon.js';

const now = () => performance.now();
export function lcg(seed) { let s = seed % 2147483648 || 1; return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; }
export const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

/** views.era holds several programs, split at the lines "// ==== name". */
export function programsOf(text) {
  const out = {};
  const parts = text.split(/^\/\/ ==== (\w+)$/m);
  for (let i = 1; i < parts.length; i += 2) out[parts[i]] = parts[i + 1];
  return out;
}
export function compiled(source, what) {
  const c = compile(source, 3);
  if (!c.ok) throw new Error(`${what} is refused: ${c.reason} ${c.text} (line ${c.line})`);
  return c.program;
}
const OPTS = { version: 3, fuel: LIMITS_V3.fuel, memory: LIMITS_V3.memory, signer: 'viewer', caller: 'viewer', owner: 'chain' };
export function runView(program, entry, inputText, extra) {
  const r = run(program, inputText, { ...OPTS, entry, ...extra });
  if (r.ending !== 0) throw new Error(`a view ended ${r.ending} ${r.reason} ${r.text}`);
  return r;
}

// ---------------------------------------------------------------- the items a frame draws (states as game.era keeps them)

const D = (v) => { // the game's double [m, k] = m / 2^k of v thousandths (m from 2^52 below 2^53)
  let m = v / 1000, k = 0;
  if (m <= 0) return [0, 0];
  while (m < 2 ** 52) { m *= 2; k++; }
  return [m, k];
};
const GOODS = ['wood', 'stone', 'food', 'fiber'];
const STATES = ['idle', 'walking', 'walking', 'harvesting', 'hauling', 'fighting', 'sleeping', 'guarding'];
export function settlerState(i, rnd) {
  const x = 100000 + Math.floor(rnd() * 1700000), z = 100000 + Math.floor(rnd() * 1700000);
  const s = STATES[i % STATES.length];
  const moving = s === 'walking' || s === 'hauling';
  const pa = moving ? [[x + 20000, z + 5000], [x + 40000, z - 30000], [x + 90000, z - 30000]] : [];
  const cy = {};
  if (i % 3 === 0) cy[GOODS[i % 4]] = 1 + (i % 9);
  if (i % 7 === 0) cy[GOODS[(i + 1) % 4]] = 2;
  const hp = i % 5 === 0 ? 20000 + (i % 37) * 1000 : 60000;
  return {
    cc: [0, 0, 0], cd: 0, ch: 0, cr: {}, cy, g: [], hp: D(hp), hv: [0, 0], id: 'u' + (500 + i), k: 'settler', n: 500 + i,
    nd: [D(31000 + (i % 15) * 1000), D(33000 + (i % 13) * 1000), D(17000 + (i % 11) * 1000)], o: { t: moving ? 'move' : 'idle' }, p: i % 25,
    pa, ph: null, pi: 0, pq: false, pr: false, rc: 0, ri: null, rt: 0, s, st: 0, tc: 0, w: i % 4 === 0 ? 1 + (i % 2) : 0, x, z,
  };
}
export const ITEMS = {
  settler: (i, rnd, ph) => ({ mhp: 60000, ph, u: settlerState(i, rnd) }),
  tree: (i, rnd) => ({ a: i % 9, i: 'n' + i, m: 8, n: i, p: -1, rg: 0, t: 'tree', x: Math.floor(rnd() * 1900000), z: Math.floor(rnd() * 1900000) }),
  wall: (i, rnd) => ({ n: i, pa: ['p' + i, Math.floor(rnd() * 1900000), Math.floor(rnd() * 1900000), 40000, 4000, 0, 25000, (i % 4) * 90000, 100000 - (i % 5) * 22000, 100000, i % 17 === 0] }),
  station: (i, rnd, ph) => ({ busy: i % 3 !== 0, ph, st: ['s' + i, ['workbench', 'kiln', 'furnace', 'crate'][i % 4], Math.floor(rnd() * 1900000), Math.floor(rnd() * 1900000), (i % 4) * 90000, 200000] }),
};
/** The entries measured: every frame (the phase is in the input) or only when the item's state changes. */
export const ENTRIES = [
  ['settler', 'view', 'every frame'], ['settler', 'scene', 'on change'], ['settler', 'view', 'every frame; handed only the fields it reads', true], ['tree', 'view', 'on change'], ['wall', 'view', 'on change'],
  ['station', 'view', 'every frame'], ['station', 'scene', 'on change'], ['empty', 'view', 'the floor: state in, nothing out'], ['echo', 'view', 'the floor: state in, a record of its size out'],
];

// the settler's view written again in plain JavaScript on integers, giving the same value (checked below): what a
// compiled engine could reach at the very best for this program, the state's text taken in and the scene's text given back
const tdiv = (a, b) => Math.trunc(a / b);
function isqrt(n) { if (n < 2) return n; let x = n, y = tdiv(x + 1, 2); while (y < x) { x = y; y = tdiv(x + tdiv(n, x), 2); } return x; }
function milli(d) {
  if (d[0] === 0) return 0;
  let k = d[1], m = d[0];
  if (k > 20) { m = tdiv(m, 2 ** (k - 20)); k = 20; }
  return tdiv(m * 1000, 2 ** k);
}
function tri(ph, per, amp) { const t = ph % per, h = tdiv(per, 2); return t < h ? tdiv((4 * t - per) * amp, per) : tdiv((3 * per - 4 * t) * amp, per); }
const part = (s, x, y, z, sx, sy, sz, c) => ({ c, d: [sx, sy, sz], p: [x, y, z], s });
export function settlerNative(input, posed = true) {
  const u = input.u, x = u.x, z = u.z, out = [];
  let fx = 0, fz = 1000, moving = false;
  if (u.pi < u.pa.length) {
    const w = u.pa[u.pi], dx = w[0] - x, dz = w[1] - z, l = isqrt(dx * dx + dz * dz);
    if (l > 0) { fx = tdiv(dx * 1000, l); fz = tdiv(dz * 1000, l); moving = true; }
  }
  const skin = 14263200, cloth = 3368601 + (u.p * 2654435 % 64) * 65536 + (u.p * 40503 % 96) * 256;
  const hp = milli(u.hp), down = hp <= 0 || u.s === 'collapsed' || u.s === 'sleeping';
  const body = part('cylinder', x, 3500, z, 3600, 5500, 2400, cloth);
  body.f = [fx, fz];
  const head = part('sphere', x, 9000, z, 2600, 2600, 2600, skin);
  if (down) { body.d = [3600, 2400, 5500]; body.p = [x, 0, z]; head.p = [x - fx * 4, 0, z - fz * 4]; out.push(body, head); return out; }
  out.push(body, head);
  let per = 8, amp = 0;
  if (moving) amp = 1400;
  if (u.s === 'harvesting' || u.s === 'fighting') { amp = 900; per = 6; }
  for (const side of [-1, 1]) {
    const ox = tdiv(-fz * 900 * side, 1000), oz = tdiv(fx * 900 * side, 1000);
    const leg = part('box', x + ox, 0, z + oz, 1100, 3500, 1100, 4473924), arm = part('box', x + ox * 2, 4800, z + oz * 2, 800, 3200, 800, skin);
    if (amp > 0) {
      if (posed) {
        const sw = tri(input.ph + tdiv((side + 1) * per, 4), per, amp);
        leg.p = [x + ox + tdiv(fx * sw, 1000), 0, z + oz + tdiv(fz * sw, 1000)];
        arm.p = [x + ox * 2 - tdiv(fx * sw, 1000), 4800, z + oz * 2 - tdiv(fz * sw, 1000)];
      } else {
        leg.a = { k: 'swing', amp, per, at: tdiv((side + 1) * per, 4), f: [fx, fz] };
        arm.a = { k: 'swing', amp: -amp, per, at: tdiv((side + 1) * per, 4), f: [fx, fz] };
      }
    }
    out.push(leg, arm);
  }
  let h = 4200;
  for (const kind of Object.keys(u.cy).sort()) {
    const n = u.cy[kind];
    if (n > 0) {
      const c = kind === 'stone' ? 8421504 : kind === 'food' ? 13382451 : kind === 'fiber' ? 10145074 : 9127187;
      const sz = 1200 + Math.min(n, 20) * 90;
      out.push(part('box', x - fx * 2, h, z - fz * 2, sz, sz, sz, c));
      h += sz;
    }
  }
  if (u.w > 0) { const bow = part('box', x + fx * 2, 5200, z + fz * 2, 400, 4200 + u.w * 600, 400, 6045747); bow.f = [fx, fz]; out.push(bow); }
  if (hp < input.mhp) {
    const wide = tdiv(6000 * hp, input.mhp);
    out.push(part('box', x, 12500, z, 6000, 500, 300, 3355443), part('box', x - tdiv(6000 - wide, 2), 12500, z, wide, 500, 320, 3394611));
  }
  return out;
}

/**
 * Part 1: the time to run the views of N items. {views: text of views.era, sizes, reps} ->
 * {rows: [{kind, entry, when, n, ms: [a rep each], fuel (an item, mean), in, out (characters an item, mean), records (an item, mean)}],
 *  native: {n, msParse: [...], msText: [...]}, batch: {n, per, ms: [...], fuel}, cache: {n, ms: [...]}, same: the native twin gives the box's values}
 */
export function measureFrame({ views, sizes, reps }) {
  const src = programsOf(views), prog = {};
  for (const k of Object.keys(src)) prog[k] = compiled(src[k], k);
  const rows = [];
  // slim: the unit cut down to the fields views.era's settler reads (what a view that declares its fields would be handed)
  const slimOf = (v) => ({ mhp: v.mhp, ph: v.ph, u: Object.fromEntries(['cy', 'hp', 'p', 'pa', 'pi', 's', 'w', 'x', 'z'].map((k) => [k, v.u[k]])) });
  const inputsOf = (kind, n, slim = false) => { const rnd = lcg(11); const make = ITEMS[kind === 'empty' || kind === 'echo' ? 'settler' : kind]; return Array.from({ length: n }, (_, i) => { const v = make(i, rnd, 3 + (i % 5)); return canon(slim ? slimOf(v) : v); }); };
  // warm every entry up first (an engine's first thousands of runs are its slowest: a tab that draws is warm)
  for (const [kind, entry] of ENTRIES) for (const t of inputsOf(kind, 300)) runView(prog[kind], entry, t);
  for (const [kind, entry, when, slim] of ENTRIES) {
    for (const n of sizes) {
      const inputs = inputsOf(kind, n, !!slim);
      const ms = [];
      let fuel = 0, out = 0, records = 0;
      for (let r = 0; r < reps; r++) {
        fuel = 0; out = 0;
        const t0 = now();
        for (let i = 0; i < n; i++) { const res = runView(prog[kind], entry, inputs[i]); fuel += res.fuel; out += res.result.length; }
        ms.push(now() - t0);
      }
      for (let i = 0; i < Math.min(n, 500); i++) { const v = parseCanon(runView(prog[kind], entry, inputs[i]).result); records += Array.isArray(v) ? v.length : 1; }
      rows.push({ kind, entry: entry + (slim ? ', slim' : ''), when, n, ms, fuel: fuel / n, in: inputs.reduce((a, t) => a + t.length, 0) / n, out: out / n, records: records / Math.min(n, 500) });
    }
  }
  // the native twin of the settler's view: the same values (checked on 2,000 items, both entries)
  const N = sizes[sizes.length - 1];
  const inputs = inputsOf('settler', N);
  let same = true;
  for (let i = 0; i < Math.min(N, 2000); i++) {
    if (canon(settlerNative(parseCanon(inputs[i]), true)) !== runView(prog.settler, 'view', inputs[i]).result) same = false;
    if (canon(settlerNative(parseCanon(inputs[i]), false)) !== runView(prog.settler, 'scene', inputs[i]).result) same = false;
  }
  const native = { n: N, msText: [], msJson: [], msValue: [] };
  const values = inputs.map((t) => parseCanon(t));
  for (let r = 0; r < reps; r++) {
    let t0 = now(), sink = 0;
    for (let i = 0; i < N; i++) sink += canon(settlerNative(parseCanon(inputs[i]))).length; // text in, text out, as the box
    native.msText.push(now() - t0);
    t0 = now();
    for (let i = 0; i < N; i++) sink += JSON.stringify(settlerNative(JSON.parse(inputs[i]))).length; // the engine's own JSON instead of the chain's canonical text
    native.msJson.push(now() - t0);
    t0 = now();
    for (let i = 0; i < N; i++) sink += settlerNative(values[i]).length; // values in, values out: what a screen needs
    native.msValue.push(now() - t0);
    if (sink < 0) throw new Error('never');
  }
  // many units in one run (settler:many), 100 a run
  const per = 100, batch = { n: N, per, ms: [], fuel: 0 };
  const groups = [];
  for (let i = 0; i < N; i += per) groups.push(canon({ mhp: 60000, ph: 3, us: values.slice(i, i + per).map((v) => v.u) }));
  for (let r = 0; r < reps; r++) {
    batch.fuel = 0;
    const t0 = now();
    for (const g of groups) batch.fuel += runView(prog.settler, 'many', g).fuel;
    batch.ms.push(now() - t0);
  }
  batch.fuel /= N;
  // the cache: N items looked up by id, the state's text compared with the one the scene was made from
  const cache = new Map(inputs.map((t, i) => ['u' + i, { text: t, scene: values[i] }]));
  const fresh = inputs.map((t) => (' ' + t).slice(1)); // other strings of the same text, as a block's values would be
  const cms = [];
  for (let r = 0; r < reps; r++) {
    let hits = 0;
    const t0 = now();
    for (let i = 0; i < N; i++) { const e = cache.get('u' + i); if (e.text === fresh[i]) hits++; }
    cms.push(now() - t0);
    if (hits !== N) throw new Error('cache');
  }
  // playing the scenes made on change: every frame the screen moves the parts that carry `a` (a swing here) by itself
  const scenes = inputs.map((t) => parseCanon(runView(prog.settler, 'scene', t).result));
  const pms = [];
  let parts = 0;
  for (let r = 0; r < reps; r++) {
    let sink = 0;
    parts = 0;
    const t0 = now();
    for (let i = 0; i < N; i++) for (const p of scenes[i]) {
      parts++;
      if (p.a) { const sw = tri(r + 3 + p.a.at, p.a.per, p.a.amp); sink += p.p[0] + sw * p.a.f[0] / 1000 + p.p[2] + sw * p.a.f[1] / 1000; } else sink += p.p[0];
    }
    pms.push(now() - t0);
    if (Number.isNaN(sink)) throw new Error('play');
  }
  return { rows, native, batch, cache: { n: N, ms: cms }, play: { n: N, parts, ms: pms }, same };
}

// ---------------------------------------------------------------- part 5: the ground

/** The ground of ground.era in plain JavaScript on integers: the same values (checked by measureGround). */
const P = 2147483647;
const gh = (ix, iz, seed) => ((((ix % P) * 48271 % P) + ((iz % P) * 69621 % P) + seed * 40503) % P * 16807 % P) % 1024;
function gnoise(x, z, c, seed) {
  const ix = tdiv(x, c), iz = tdiv(z, c), fx = x % c, fz = z % c;
  const top = gh(ix, iz, seed) * (c - fx) + gh(ix + 1, iz, seed) * fx, bot = gh(ix, iz + 1, seed) * (c - fx) + gh(ix + 1, iz + 1, seed) * fx;
  return tdiv(top * (c - fz) + bot * fz, c * c);
}
function gheight(d, x0, z0, x, z) {
  let cx = tdiv(x - x0, 22500), cz = tdiv(z - z0, 22500);
  if (cx > 15) cx = 15;
  if (cz > 15) cz = 15;
  const fx = x - x0 - cx * 22500, fz = z - z0 - cz * 22500, i = cz * 17 + cx;
  const top = d[i] * (22500 - fx) + d[i + 1] * fx, bot = d[i + 17] * (22500 - fx) + d[i + 18] * fx;
  const base = tdiv(top * (22500 - fz) + bot * fz, 50625000);
  const detail = gnoise(x, z, 80000, 1) * 4 + gnoise(x, z, 20000, 2) * 2 + gnoise(x, z, 5000, 3);
  return base + tdiv((detail - 3580) * 100, 3069);
}
function gkind(h, x, z) {
  if (h < 0) return 0;
  if (h < 60) return 1;
  if (h > 30000) return 5;
  const wet = gnoise(x, z, 240000, 7), rough = gnoise(x, z, 30000, 9);
  if (rough > 800 || h > 20000) return 4;
  return wet > 520 ? 3 : 2;
}
export function groundNative(d, q) {
  const x0 = tdiv(q.x0, 360000) * 360000, z0 = tdiv(q.z0, 360000) * 360000, h = new Array(q.n * q.n), k = new Array(q.n * q.n);
  for (let j = 0, o = 0; j < q.n; j++) for (let i = 0; i < q.n; i++, o++) { const x = q.x0 + i * q.step, z = q.z0 + j * q.step; h[o] = gheight(d, x0, z0, x, z); k[o] = gkind(h[o], x, z); }
  return { h, k };
}
/** A tile of data: 17 x 17 heights in decimetres, a slope with a hill (from a seed). */
export function groundTile(seed) {
  const rnd = lcg(seed), d = [];
  for (let j = 0; j < 17; j++) for (let i = 0; i < 17; i++) d.push(-40 + i * 9 + j * 4 + Math.floor(rnd() * 30) + (Math.abs(i - 9) + Math.abs(j - 6) < 4 ? 120 : 0));
  return d;
}
/**
 * Part 5: the ground of a region's grid in one run, and a point a run. {ground: text of ground.era, grids: [[n, step]], reps, points}
 * -> {rows: [{n, step, fuel, ms: [...], msNative: [...], out, same}], point: {n, fuel, ms: [...]}}
 * The region is far from the origin (planet coordinates near 4e11), where the integers are largest.
 */
export function measureGround({ ground, grids, reps, points }) {
  const prog = compiled(ground, 'ground.era');
  const tx = 1000003, tz = 500009, d = groundTile(5);
  const store = { [`ground/t/${tx}_${tz}`]: canon(d) };
  const extra = { store, reach: { read: ['ground/*'], write: [] }, name: 'chain.ground' };
  const rows = [];
  for (let w = 0; w < 30; w++) runView(prog, 'grid', canon({ n: 17, step: 22500, x0: tx * 360000, z0: tz * 360000 }), extra);
  for (const [n, step] of grids) {
    const q = { n, step, x0: tx * 360000, z0: tz * 360000 }, text = canon(q), ms = [], msNative = [];
    let res = null, nat = null;
    for (let r = 0; r < reps; r++) {
      let t0 = now();
      res = runView(prog, 'grid', text, extra);
      ms.push(now() - t0);
      t0 = now();
      for (let k = 0; k < 20; k++) nat = groundNative(d, q);
      msNative.push((now() - t0) / 20);
    }
    rows.push({ n, step, fuel: res.fuel, ms, msNative, out: res.result.length, same: canon(nat) === res.result });
  }
  const rnd = lcg(3), asks = Array.from({ length: points }, () => canon({ x: tx * 360000 + Math.floor(rnd() * 359999), z: tz * 360000 + Math.floor(rnd() * 359999) }));
  const point = { n: points, fuel: 0, ms: [] };
  for (let r = 0; r < reps; r++) {
    point.fuel = 0;
    const t0 = now();
    for (const a of asks) point.fuel += runView(prog, 'at', a, extra).fuel;
    point.ms.push(now() - t0);
  }
  point.fuel /= points;
  return { rows, point };
}
