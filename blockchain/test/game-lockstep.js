// The second part's replays (blockchain/game/README.md, "The reference"): the game (sim/, headless) and the Era
// programs run side by side on the same situation and the same orders, compared at every tick. Every land is compared
// in full (its units alive, each unit's position within POSITION_ERROR, state, order, care, what it carries, its
// needs and health as the game's doubles, exactly, the unit that hit it last, its path and its goal; the land's stock,
// its storage and its stations; its nodes' goods; its units' deaths, by whom and of what), the wild nodes and the loot while no land has parted.
// A land parts from the comparison at its first difference only for one of the causes README.md lists for movement,
// each checked here: (path) a unit of the land, at the game's position and with the game's goal, holds another path
// (exact ties of path cost broken on integers, or a search the expansion budget puts in another tick); (reach) a unit
// of the land, at the game's position at the tick before, stood within POSITION_ERROR of a distance the game decides
// at (an arrival, a reach). Any other first difference fails. What parted, when and why is returned.
import { GameWorld, doubleOf, regionOf } from '../game/load.js';
import { CRATER_PLOT } from '../../sim/config.js';
import { situation, setupOf, ownerName, GAME_SHARE, eraOrder, NUM, LANDS } from '../game/situations.mjs';
import { storageCap } from '../../sim/rules.js';
export { sx as scaled, clean };

/** The stated error of a position (README.md, "The scale"): 0.01 of a world unit, in the scale. */
export const POSITION_ERROR = 100;
const D = NUM.scale.pos;
const NEED = ['hunger', 'thirst', 'energy'];
const clean = (bag) => Object.fromEntries(Object.entries(bag).filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sx = (v) => Math.round(v * D);
/** The distances (scale) the game decides arrivals and reaches at: the numbers of game/num that are lengths. */
const THRESHOLDS = (() => {
  const t = [...Object.values(NUM.near), NUM.hv.reach, NUM.hv.near, ...Object.values(NUM.need.rc), ...Object.values(NUM.need.nr), NUM.loot.pick, NUM.slack, NUM.aggro, NUM.repl];
  for (const a of NUM.atk) for (const k of Object.values(NUM.units)) t.push(a.rng + k.r);
  return [...new Set(t)].filter((x) => x > 0);
})();

/** The points (world units) a game unit's next decisions measure distances to. */
function targetsOf(W, u) {
  const out = [W._stockpileWorld(u.plotId)];
  const o = u.order;
  if (o.type === 'move' || o.type === 'guard') out.push({ x: o.x, z: o.z });
  if (o.type === 'raid') out.push(W._stockpileWorld(o.plotId));
  if (o.type === 'gather' && W.nodes.get(o.nodeId)) out.push(W.nodes.get(o.nodeId));
  if (u._goal) out.push(u._goal);
  if (u._care) { const gl = W._careGoal(u, u._care); if (gl) out.push(gl); }
  for (const l of W.loot) out.push(l);
  return out;
}
const nearThreshold = (gx, gz, pts) => pts.some((p) => { const d = Math.hypot(gx - sx(p.x), gz - sx(p.z)); return THRESHOLDS.some((t) => Math.abs(d - t) <= POSITION_ERROR); });

/**
 * Runs the situation `name` in the game and in the programs (the text of game.era) side by side.
 * → {parted: [[tick, land, cause, what differed]], ticks, fuel: [a run's fuel], counted, worst, kills, states, cares,
 *    crafts: {ok, refused}, orders: {ok, refused}, compared: unit-ticks compared}
 */
export function lockstep(name, { game, share = GAME_SHARE, one = false, make = () => new GameWorld({ game, share }), lifted = false, only = LANDS, fail = (m) => { throw new Error(m); } } = {}) {
  const s = situation(name), W = s.world;
  // make: the World beside the game, the programs of row 9 or others that answer the same (game/lands.js). lifted: the
  // game's own limit of path searches a tick lifted (each land has its own). only: the lands the World beside the game has
  // (the game always has them all), so that threads may share a long situation
  const g = make();
  if (lifted) { const paths = W._processPaths; W._processPaths = function () { do paths.call(this); while (this._pathQueue.length); }; }
  // one: the whole World run as one group (its limit of path searches a tick the World's, as the game's): for the
  // situations where more than 16 units of the World ask for a path in one tick (game-regions.test.js shows the regions
  // give the one group's results with that limit lifted on both sides)
  const num = one ? { ...NUM, region: { ...NUM.region, one: true } } : NUM;
  const input = { ...setupOf(W, s.owners, 1, share, { work: true }), num };
  if (only.length < LANDS.length) input.owners = input.owners.map((o, p) => (only.includes(p) ? o : ''));
  const su = g.setup(input);
  if (su.ending !== 0) fail(`${name}: the setup ended ${su.ending}: ${su.text}`);
  const out = { parted: [], ticks: s.ticks, fuel: [], counted: [], worst: 0, kills: [], states: new Set(), cares: new Set(), crafts: { ok: 0, refused: 0 }, orders: { ok: 0, refused: 0 }, compared: 0, groups: 0 };
  const parted = new Set();
  let gameKills = [];
  const plotOf = new Map([...W.units.values()].map((u) => [u.id, u.plotId]));
  W.on('event', (e) => { if (e.kind === 'kill') gameKills.push([e.unitId, e.byPlotId ?? null, e.cause ?? null]); });
  let prev = new Map(); // unit id -> {gx, gz, ex, ez, pts} at the tick before
  for (let t = 0; t <= s.ticks; t++) {
    let eraKills = [];
    if (t > 0) {
      W.tick(1);
      const r = g.tick(t);
      if (r.ending !== 0) fail(`${name} tick ${t}: the run ended ${r.ending}: ${r.text} (line ${r.line})`);
      // every group's run within its count and its share (k shares of a region), no read outside its group
      for (const x of r.runs) if (!(x.fuel <= x.f && x.f <= x.share)) fail(`${name} tick ${t}: a run of ${x.rs}: ${x.fuel} fuel, counted ${x.f}, share ${x.share}`);
      if (r.result.miss !== 0) fail(`${name} tick ${t}: a run read outside its group`);
      if (r.result.ok !== 1) fail(`${name} tick ${t}: the run ended ${r.result.ok} ticks`);
      out.fuel.push(r.fuel);
      out.counted.push(r.runs.reduce((n, x) => n + x.f, 0));
      out.groups = Math.max(out.groups, ...r.runs.map((x) => x.rs.length));
      eraKills = r.result.ev.filter((e) => e[0] === 'kill').map((e) => [e[1], e[2], e[3] ?? null]);
      for (const k of gameKills) out.kills.push([t, ...k]);
    }
    // the comparison, a land at a time
    const E = g.units();
    const now = new Map();
    const byPlot = new Map();
    for (const u of W.units.values()) { if (!byPlot.has(u.plotId)) byPlot.set(u.plotId, []); byPlot.get(u.plotId).push(u); }
    for (const p of only) {
      if (parted.has(p)) continue;
      const diffs = [];
      const gameUs = byPlot.get(p) || [];
      const eraAlive = [...E.values()].filter((u) => u.p === p && u.hp[0] > 0).map((u) => u.id).sort();
      if (!same(eraAlive, gameUs.map((u) => u.id).sort())) diffs.push(['alive', eraAlive, gameUs.map((u) => u.id).sort()]);
      const kg = gameKills.filter((k) => plotOf.get(k[0]) === p), ke = eraKills.filter((k) => plotOf.get(k[0]) === p);
      if (!same(kg, ke)) diffs.push(['kills', ke, kg]);
      for (const u of gameUs) {
        const e = E.get(u.id);
        if (!e) continue;
        const gx = sx(u.x), gz = sx(u.z), d = Math.hypot(e.x - gx, e.z - gz);
        out.worst = Math.max(out.worst, d);
        out.compared++;
        out.states.add(u.state);
        if (u._care) out.cares.add(u._care.kind);
        const ec = e.cr && e.cr.k ? e.cr.k : null, gc = u._care ? u._care.kind : null;
        const gpath = (u._path || []).flatMap((q) => [sx(q.x), sx(q.z)]), ggoal = u._goal ? [sx(u._goal.x), sx(u._goal.z)] : [];
        const f = [];
        if (d > POSITION_ERROR) f.push('position');
        if (e.s !== u.state) f.push('state');
        if (e.o.t !== u.order.type) f.push('order');
        if (ec !== gc) f.push('care');
        if (!same(clean(e.cy), clean(u.carry))) f.push('carry');
        if (!same(e.nd.map(doubleOf), NEED.filter((k) => k in u.needs).map((k) => u.needs[k]))) f.push('needs');
        if (doubleOf(e.hp) !== u.hp) f.push('health');
        if (e.ri !== u._retId) f.push('hit by');
        const pathDiff = e.pa.length !== gpath.length || e.pa.some((v, i) => Math.abs(v - gpath[i]) > POSITION_ERROR);
        const goalSame = e.g.length === ggoal.length && e.g.every((v, i) => Math.abs(v - ggoal[i]) <= POSITION_ERROR);
        if (pathDiff) f.push('path');
        if (!goalSame) f.push('goal');
        if (f.length) diffs.push([u.id, f, { era: [e.x, e.z, e.s, e.o.t, ec, e.cy], game: [gx, gz, u.state, u.order.type, gc, u.carry] }]);
        now.set(u.id, { gx, gz, ex: e.x, ez: e.z, pts: targetsOf(W, u), path: pathDiff && goalSame });
      }
      const player = [...W.players.values()].find((x) => x.plotId === p);
      const er = g.stock(p), es = er.s;
      if (!same(clean(es), clean(player.stock))) diffs.push(['stock', es, clean(player.stock)]);
      // the storage: the game's storageCap of the land's stations as they are now (a crate destroyed lowers it)
      if (er.c !== storageCap(W.plots[p].stations)) diffs.push(['storage', er.c, storageCap(W.plots[p].stations)]);
      const est = g.stations(p).map((x) => x.id).sort(), gst = W.plots[p].stations.map((x) => x.id).sort();
      if (!same(est, gst)) diffs.push(['stations', est, gst]);
      if (diffs.length) {
        // the cause, for every unit that differs: its path (planned at the start of a tick and walked in it: the
        // positions agreed at the tick before, the goal is the game's), or a reach it was within the position error of
        // at the tick before; what else of the land differs (its stock, a death) follows from one of them in that tick
        const causes = [];
        for (const df of diffs) {
          if (!prev.has(df[0]) && !now.has(df[0])) continue;
          const n = now.get(df[0]), b = prev.get(df[0]);
          const before = b && Math.hypot(b.ex - b.gx, b.ez - b.gz) <= POSITION_ERROR;
          if (before && n && n.path) causes.push('path ' + df[0]);
          else if (before && nearThreshold(b.gx, b.gz, b.pts)) causes.push('reach ' + df[0]);
          else fail(`${name} tick ${t}: land ${p}, unit ${df[0]} differs from the game for no listed cause: ${JSON.stringify(diffs).slice(0, 1500)}`);
        }
        if (!causes.length) fail(`${name} tick ${t}: land ${p} differs from the game while its units agree: ${JSON.stringify(diffs).slice(0, 1500)}`);
        parted.add(p);
        out.parted.push([t, p, causes.join(', '), JSON.stringify(diffs).slice(0, 300)]);
      }
    }
    // the nodes of every land not parted and of the wild, and the loot while no land has parted
    const era = new Map();
    for (const n of g.nodes()) era.set(n.i, n.a === 0 && n.rg > 0 && t >= n.rg ? n.m : n.a);
    for (const n of W.nodes.values()) {
      if (n.plotId !== null && parted.has(n.plotId)) continue;
      if (n.plotId === null && parted.size) continue;
      if (n.plotId !== null && !only.includes(n.plotId) && n.plotId !== CRATER_PLOT) continue;
      if (era.get(n.id) !== n.amount) fail(`${name} tick ${t}: node ${n.id} (plot ${n.plotId}) holds ${era.get(n.id)}, the game ${n.amount}`);
    }
    if (!parted.size) {
      const el = g.loot(), gl = only.length < LANDS.length ? W.loot.filter((l) => only.includes(regionOf(NUM, sx(l.x), sx(l.z)))) : W.loot;
      if (el.length !== gl.length || el.some((l, i) => !same(clean(l.i), clean(gl[i].items)) || Math.hypot(l.x - sx(gl[i].x), l.z - sx(gl[i].z)) > POSITION_ERROR)) fail(`${name} tick ${t}: the loot differs: ${JSON.stringify(el)} / ${JSON.stringify(gl.map((l) => [l.x, l.z, l.items]))}`);
    }
    prev = now;
    gameKills = [];
    if (t === s.ticks) break;
    // the orders of the tick, given to both: each refused or taken alike
    for (const o of s.orders(W, t)) {
      const owner = W.plots[o.plot].ownerId, who = ownerName(o.plot);
      if (!only.includes(o.plot)) {
        try { if (o.craft) W.craft(owner, o.craft.recipe, o.craft.times); else if (o.equip) W.equipUnit(owner, o.equip.unit, o.equip.weapon); else W.orderUnits(owner, o.units, o.order); } catch { /* refused by the game */ }
        continue;
      }
      let okGame = true, r;
      if (o.craft) {
        try { W.craft(owner, o.craft.recipe, o.craft.times); } catch { okGame = false; }
        r = g.craft(o.plot, o.craft.recipe, o.craft.times, who);
        out.crafts[okGame ? 'ok' : 'refused']++;
      } else if (o.equip) {
        try { W.equipUnit(owner, o.equip.unit, o.equip.weapon); } catch { okGame = false; }
        r = g.equip(o.plot, o.equip.unit, o.equip.weapon, who);
      } else {
        let gr;
        try { gr = W.orderUnits(owner, o.units, o.order); } catch { okGame = false; }
        r = g.order(o.plot, o.units, eraOrder(o.order), who);
        if (okGame && r.ending === 0 && r.result.ordered !== gr.ordered) fail(`${name} order at ${t}: ${r.result.ordered} units took it, the game ${gr.ordered}`);
        out.orders[okGame ? 'ok' : 'refused']++;
      }
      if (okGame !== (r.ending === 0)) fail(`${name} order at ${t} (${JSON.stringify(o).slice(0, 160)}): the programs ${r.ending === 0 ? 'took' : 'refused (' + r.text + ')'} it, the game ${okGame ? 'took' : 'refused'} it`);
    }
  }
  out.g = g;
  out.world = W;
  return out;
}
