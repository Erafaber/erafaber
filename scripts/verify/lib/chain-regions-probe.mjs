// The recorded situations by region (delivery chain-game-regions, blockchain/CONTRACT.md row 9; blockchain/game/README.md
// "Regions"), shared by scenarios/chain-game.mjs (Node) and lib/chain-game-worker.mjs (a worker of Chromium): each
// situation's fixture replayed on load.js GameWorld in its default mode (a node that runs the regions apart: each tick
// planned by chain.game, then every group's tick a run of its own on k shares of a region), and what the scenario checks
// of the state by region. Imports nothing: the modules are passed in, so the same code runs in every engine.
//
//   regionsProbe({GameWorld, GameReader, digestOfPairs, frameOf, regionOf, sha256, game, cases}) -> [per case, below]
//   case: {name, setup, ticks, orders: [{tick, plot, units, order}], snapTicks: [tick]}
//
// Per case: every run of every tick (ending ok, its fuel within what it counted and that within its share, no read
// outside its group); at every tick and after every order, which regions' digests changed (each digest computed from
// that region's pairs alone, grouped here by key) against the regions of the tick's runs and the order's land; at every
// snapshot tick the units alive (world coordinates, health in thousandths, state, order, last hit by), each region's
// digest handed only its own pairs (a fresh GameReader of them) against the World's reader, the World's digest made again
// from the regions' digests, every key's form and owner, and every stored position against its region's frame.

/** The World's own keys (not a region's): the numbers, the largest sizes, the progress, the index. */
export const OWN_KEYS = ['game/cfg', 'game/fl', 'game/lim', 'game/ni', 'game/num', 'game/ready', 'game/tn', 'game/w'];
/** The forms of a region's keys: its progress, frame, summary, stock, limits, parts; one key a unit, node, station,
 * shot, heap of loot; the walk grid's tiles of its frame. */
const REGION_KEY = /^game\/(\d+)\/(c|f|j|k|m|p|u\/[^/]+|d\/[^/]+|t\/[^/]+|h\/[^/]+|l\/[^/]+|n\/\d+)$/;
const REGION_OF_KEY = /^game\/(\d+)\//;
const bad = (list, x) => { if (list.length < 6) list.push(x); };

export function regionsProbe({ GameWorld, GameReader, digestOfPairs, frameOf, regionOf, sha256, game, cases }) {
  return cases.map((c) => one({ GameWorld, GameReader, digestOfPairs, frameOf, regionOf, sha256, game }, c));
}

function one({ GameWorld, GameReader, digestOfPairs, frameOf, regionOf, sha256, game }, c) {
  const t0 = performance.now();
  const g = new GameWorld({ game });
  const su = g.setup(c.setup);
  if (su.ending !== 0) return { name: c.name, setup: [su.ending, su.text] };
  const num = g.num, R = num.world.plots, W = num.world.plot + 2 * num.world.wild;
  const FC = W / num.nav.cell, TILES = FC * FC / num.nav.tile;
  /** Every region's pairs, grouped by key, sorted, and its digest from them alone. */
  const byRegion = () => {
    const by = Array.from({ length: R }, () => []);
    for (const kv of g.state.pairs()) { const m = REGION_OF_KEY.exec(kv[0]); if (m) by[Number(m[1])].push(kv); }
    for (const ps of by) ps.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return by;
  };
  const digestsOf = (by) => by.map((ps, r) => digestOfPairs('erafaber-region:v1\n' + r, ps));
  const out = {
    name: c.name, ticks: c.ticks, setup: [0, ''], runsBad: [], notWhole: [], orders: [], kills: [], destroyed: [], snaps: [],
    largest: 0, runs: 0, outsideRuns: [], outsideOrder: [], changedByTicks: 0, unchangedRegionTicks: 0, craterChanged: 0,
    alone: [], world: [], keys: [], owners: [], positions: [], tiles: { most: 0, count: 0 }, regionChars: 0, worldChars: 0,
  };
  const byTick = new Map();
  for (const o of c.orders) { if (!byTick.has(o.tick)) byTick.set(o.tick, []); byTick.get(o.tick).push(o); }
  const snapTicks = new Set(c.snapTicks);
  const fuelLines = [], digestLines = [];
  let before = digestsOf(byRegion());
  for (let t = 0; t <= c.ticks; t++) {
    if (t > 0) {
      const r = g.tick(t);
      if (r.ending !== 0) bad(out.runsBad, [t, 'tick', r.ending, r.text, r.line]);
      if (r.result && r.result.ok !== 1) bad(out.notWhole, [t, r.result.ok]);
      const ran = new Set();
      for (const x of r.runs) {
        out.runs++;
        out.largest = Math.max(out.largest, x.rs.length);
        for (const q of x.rs) ran.add(q);
        if (!(x.ending === 0 && x.fuel <= x.f && x.f <= x.share && x.miss === 0)) bad(out.runsBad, [t, x.rs, x.ending, x.fuel, x.f, x.share, x.miss, x.text]);
        fuelLines.push(`${t} ${x.rs.join('.')} ${x.ending} ${x.fuel} ${x.f} ${x.share}`);
      }
      if (r.result) for (const e of r.result.ev) (e[0] === 'kill' ? out.kills : out.destroyed).push([t, e[1], e[2]]);
      const by = byRegion(), now = digestsOf(by);
      now.forEach((d, q) => {
        if (d === before[q]) { out.unchangedRegionTicks++; return; }
        out.changedByTicks++;
        if (q === num.world.crater) out.craterChanged++;
        if (!ran.has(q)) bad(out.outsideRuns, [t, q]);
      });
      before = now;
      digestLines.push(now.join(','));
      if (snapTicks.has(t)) look(t, by);
    } else if (snapTicks.has(0)) look(0, byRegion());
    for (const o of byTick.get(t) || []) {
      const r = g.order(o.plot, o.units, o.order, c.setup.owners[o.plot] || 'land' + o.plot);
      out.orders.push([t, r.ending, r.result ? r.result.ordered : null, r.result ? r.result.waits : null]);
      const now = digestsOf(byRegion());
      now.forEach((d, q) => { if (d !== before[q] && q !== o.plot) bad(out.outsideOrder, [t, o.plot, q]); });
      before = now;
    }
  }
  function look(t, by) {
    const us = g.units();
    out.snaps.push([t, [...us.values()].filter((u) => u.hp[0] > 0).sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((u) => [u.id, u.x, u.z, Math.round((u.hp[0] === 0 ? 0 : u.hp[0] * 2 ** -u.hp[1]) * num.scale.hp), u.s, u.o.t, u.ri])]);
    // each region's digest from its own pairs alone (a reader that holds nothing else), and the World's from them
    const own = [...g.state.pairs()].filter(([k]) => !REGION_OF_KEY.test(k)).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const ds = [];
    for (let q = 0; q < R; q++) {
      const m = new Map(by[q]);
      const d = new GameReader((k) => m.get(k), () => by[q]).regionDigest(q);
      ds.push(d);
      if (d !== g.regionDigest(q)) bad(out.alone, [t, q]);
    }
    const world = sha256('erafaber-world:v1\n' + [digestOfPairs('erafaber-world-own:v1', own), ...ds].join('\n'));
    if (world !== g.worldDigest()) bad(out.world, [t]);
    // the keys: the World's own are its numbers, sizes, progress and index; every other key is a region's, of a form
    // of its own, a unit under its land's region, a node and a heap under the region whose ground holds it
    for (const [k] of own) if (!OWN_KEYS.includes(k)) bad(out.keys, [t, k]);
    const unitAt = new Map();
    let chars = 0;
    for (let q = 0; q < R; q++) {
      const f = frameOf(num, q);
      let tiles = 0;
      for (const [k, v] of by[q]) {
        chars += k.length + v.length;
        const m = REGION_KEY.exec(k);
        if (!m) { bad(out.keys, [t, k]); continue; }
        const kind = m[2][0];
        if (kind === 'n') { tiles++; const i = Number(m[2].slice(2)); if (!(i < TILES)) bad(out.keys, [t, k, 'tile beyond the frame']); continue; }
        if (!'udthl'.includes(kind) || m[2].length < 2) continue;
        const e = JSON.parse(v), id = m[2].slice(2);
        if (kind === 'u') {
          if (e.id !== id || e.p !== q) bad(out.owners, [t, k, e.id, e.p]);
          if (unitAt.has(e.id)) bad(out.owners, [t, k, 'also in', unitAt.get(e.id)]);
          unitAt.set(e.id, k);
        }
        if ((kind === 'd' || kind === 'l') && regionOf(num, e.x + f.x, e.z + f.z) !== q) bad(out.owners, [t, k, e.x, e.z]);
        // positions local to the region's frame: its own things within it, a unit or shot within the frame and its
        // neighbours seen from it (study 1-coords.mjs: coordinates from -side to 2 sides)
        const lo = kind === 'u' || kind === 'h' ? -W : 0, hi = kind === 'u' || kind === 'h' ? 2 * W : W;
        if (!(e.x >= lo && e.x <= hi && e.z >= lo && e.z <= hi)) bad(out.positions, [t, k, e.x, e.z]);
      }
      out.tiles.most = Math.max(out.tiles.most, tiles);
      out.tiles.count = TILES;
      out.regionChars = Math.max(out.regionChars, by[q].reduce((n, [k, v]) => n + k.length + v.length, 0));
    }
    if (unitAt.size !== us.size) bad(out.owners, [t, 'unit keys', unitAt.size, 'units', us.size]);
    out.worldChars = chars;
  }
  out.fuelHash = sha256(fuelLines.join('\n'));
  out.digestHash = sha256(digestLines.join('\n'));
  out.regionDigests = digestsOf(byRegion());
  out.worldDigest = g.worldDigest();
  out.stateDigest = g.digest();
  out.fuel = fuelLines.length;
  out.ms = Math.round(performance.now() - t0);
  return out;
}
