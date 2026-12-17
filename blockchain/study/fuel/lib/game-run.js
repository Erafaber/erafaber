// The game's working cases run by region, the same in Node and in a browser (lib/browser.mjs): one node running every
// region (the loader's GameWorld, mode 'regions': each tick planned, then each group's tick a run of its own), with
// what the study needs of each run. Nothing here changes the game's programs or the box: `base` names the copy of the
// box and loader to run on (lib/make-box.mjs: '' or a variant's folder).
//
//   runCase({ base, c, collect })   c: {name, setup, n (ticks a block), blocks, share, plan: 'working' | 'replay' | 'idle',
//                                      orders, mode: 'regions' | 'chain', ruleShare}
//                                   collect: {split: the fuel and time of each kind of work (variant count),
//                                             trace: the fuel left at every fuel() of every run (variant count)}
//   -> {name, units, blocks: [{ms, fuel, planFuel, planMs, runs: [{t, rs, fuel, f, share, ms, msApply, memory, rk, rc, wk, wc}]}], split, trace}
//   schedule({ base, c, budget, reserve, worlds })   the pooled schedule of 5c (4-apply.mjs)
const now = () => performance.now();

const landsOf = (setup) => setup.owners.map((o, p) => (o ? p : -1)).filter((p) => p >= 0);
/** blockchain/game/measure-core.js workIdle: each land sends its idle settlers to gather, and crafts every 50 ticks. */
function workIdle(g, setup, block, tick) {
  const kinds = ['tree', 'rock', 'bush', 'reeds'];
  let fuel = 0, count = 0;
  for (const p of landsOf(setup)) {
    const nodes = (setup.rs || []).filter((r) => r[7] === p && kinds.includes(r[2]));
    const idle = [...g.units().values()].filter((u) => u.p === p && u.o.t === 'idle' && u.k === 'settler' && u.hp[0] > 0).sort((a, b) => a.n - b.n);
    idle.forEach((u, i) => {
      if (!nodes.length) return;
      const r = g.order(p, [u.id], { type: 'gather', nodeId: nodes[(i * 5 + block) % nodes.length][0] }, setup.owners[p]);
      fuel += r.fuel; count++;
    });
    if (tick % 50 === 0) { const r = g.craft(p, 'stone_tools', 1, setup.owners[p]); fuel += r.fuel; count++; }
  }
  return { fuel, count };
}
const ordersBy = (orders) => { const m = new Map(); for (const o of orders || []) { if (!m.has(o.tick)) m.set(o.tick, []); m.get(o.tick).push(o); } return m; };
const runRow = (x) => ({ t: x.t, rs: x.rs, fuel: x.fuel, f: x.f, share: x.share, ms: x.ms, msApply: x.msApply, memory: x.memory, done: x.done, ending: x.ending, rk: x.reads ? x.reads.keys : 0, rc: x.reads ? x.reads.chars : 0, wk: x.keys, wc: x.chars });

async function world(base, c, game) {
  const { GameWorld } = await import(base + '/game/load.js');
  const text = game || await (await fetch(base + '/game/game.era')).text();
  const g = new GameWorld({ game: text, mode: c.mode || 'regions', share: c.ruleShare });
  const su = g.setup({ ...c.setup, n: c.n, share: c.share });
  if (su.ending !== 0) throw new Error(c.name + ': the setup ended ' + su.ending + ' ' + su.text);
  return { g, units: su.result.units };
}
function giveOrders(g, c, byTick, b, tick) {
  if (c.plan === 'working') return workIdle(g, c.setup, b, tick);
  const out = { fuel: 0, count: 0 };
  if (c.plan === 'replay') for (let t = tick - c.n + 1; t <= tick; t++) for (const o of byTick.get(t) || []) { const r = g.order(o.plot, o.units, o.order, c.setup.owners[o.plot]); out.fuel += r.fuel; out.count++; }
  return out;
}

export async function runCase({ base = '', c, collect = {}, game = null }) {
  const { g, units } = await world(base, c, game);
  const S = globalThis.__FS;
  if ((collect.split || collect.trace) && !S) throw new Error('collect needs the variant count');
  const byTick = ordersBy(c.orders), blocks = [], trace = [];
  const split = { fuel: {}, ns: {}, n: {} };
  let tick = 0;
  for (let b = 1; b <= c.blocks; b++) {
    const ord = giveOrders(g, c, byTick, b, tick);
    if (S) { S.on = !!collect.split; S.fuel = {}; S.ns = {}; S.n = {}; S.trace = collect.trace ? [] : null; }
    const t0 = now(), r = g.tick(b), ms = now() - t0;
    if (S) {
      S.on = false;
      if (collect.split && (b > 1 || c.n === 1)) for (const k of ['fuel', 'ns', 'n']) for (const cat of Object.keys(S[k])) split[k][cat] = (split[k][cat] || 0) + S[k][cat];
      if (collect.trace) trace.push(S.trace);
      S.trace = null;
    }
    const plans = r.plans || [];
    blocks.push({
      ms, fuel: r.fuel, ending: r.ending, ok: r.result ? r.result.ok : 0, orderFuel: ord.fuel, orders: ord.count,
      planFuel: plans.reduce((n, p) => n + p.fuel, 0), planMs: plans.reduce((n, p) => n + p.ms + p.msApply, 0), plans: plans.length,
      runs: r.runs.map(runRow), memory: r.memory,
    });
    tick += c.n;
  }
  // what the game holds at the end, without the numbers its ticks keep of their own fuel (a region's progress c.wk):
  // every unit and node, each land's stock
  const { sha256 } = await import(base + '/src/sha256.js');
  const lands = c.setup.owners.map((o, p) => (o ? p : -1)).filter((p) => p >= 0);
  const holds = sha256(JSON.stringify([[...g.units().values()].sort((x, y) => x.n - y.n), g.nodes(), lands.map((p) => g.stock(p))]));
  return { name: c.name, n: c.n, share: c.share, units, blocks, split: collect.split ? split : null, trace: collect.trace ? trace : null, state: g.sizeOf(''), holds };
}

/**
 * The pooled schedule (5c of the report): `worlds` copies of the case on one node (a node's own region and those it is
 * drawn to check), a budget of fuel a block. A group's run begins only when what was spent and the run's whole share
 * (its most) are within the budget, and it is charged what it spent. A world's next tick begins when its last one
 * ended; a tick the budget cannot end goes on at the next block (the groups done are kept: game/w, as on one chain),
 * so that world's game time runs slower and nothing is refused. Every decision reads fuel counts only.
 *   perRegion true:  `budget` is a region's own, a block: a group of k regions has k of them, and each of its regions
 *                    is charged a k-th of what the group's run spent. Nothing a group does depends on another group:
 *                    whoever runs the group again (a juror) finds the same ticks.
 *   perRegion false: `budget` is the node's, one pool for every region it runs (one node running a whole World).
 *   additive:        today's reading instead: a run is charged its whole share.
 * -> {blocks: [{spent, charged, runs, ticks: [ticks ended by each world], waited}], ticks, wanted, digest}
 */
export async function schedule({ base, c, budget, worlds = 1, additive = false, perRegion = false, game = null }) {
  const ws = [];
  for (let i = 0; i < worlds; i++) ws.push((await world(base, c, game)).g);
  const byTick = ordersBy(c.orders), blocks = [];
  const tickOf = ws.map(() => 0), given = ws.map(() => 0);
  let ms = 0, largest = 0;
  for (let b = 1; b <= c.blocks; b++) {
    const row = { spent: 0, charged: 0, runs: 0, ticks: ws.map(() => 0), ms: 0, waited: 0 };
    const of = ws.map(() => new Map()), open = ws.map(() => true);
    for (let k = 0; k < c.n && open.some((x) => x); k++) {
      for (let i = 0; i < ws.length; i++) {
        if (!open[i]) continue;
        const g = ws[i];
        // the orders of the block this world's game time has reached (a land's calls, counted apart as in MEASURE.md)
        if (tickOf[i] % c.n === 0 && given[i] <= tickOf[i]) { giveOrders(g, c, byTick, tickOf[i] / c.n + 1, tickOf[i]); given[i] = tickOf[i] + 1; }
        const t0 = now();
        const p = g.planRun(true);
        if (p.ending !== 0) throw new Error('plan: ' + p.text);
        const w = p.result;
        let ended = true;
        for (const gr of w.gs) {
          if (g.read(`game/${gr.rs[0]}/c`).t > w.t) continue;
          const n = gr.rs.length, share = Math.min(g.num.region.cap, n * g.read('game/cfg').sh);
          if (n > largest) largest = n;
          const used = perRegion ? gr.rs.reduce((a, r) => a + (of[i].get(r) || 0), 0) : row.charged;
          if (used + share > (perRegion ? budget * n : budget)) { ended = false; row.waited++; if (!perRegion) { open.fill(false); break; } continue; }
          const r = g.groupTick(gr.rs, w.t + 1, gr.rel);
          if (r.ending !== 0) throw new Error('a group\'s run ended ' + r.ending + ' ' + r.text);
          const charge = additive ? share : r.fuel;
          row.spent += r.fuel; row.charged += charge; row.runs++;
          for (const x of gr.rs) of[i].set(x, (of[i].get(x) || 0) + charge / n);
          if (!r.result.done) ended = false;
        }
        if (ended) { g.planRun(false); tickOf[i]++; row.ticks[i]++; } else open[i] = false;
        row.ms += now() - t0;
      }
    }
    ms += row.ms;
    blocks.push(row);
  }
  // the worlds' states: the whole (the chain's digest), and without game/w, the rule's own note of the tick it has planned
  // (this schedule plans a tick before it finds that it does not fit, so that note depends on where a block stopped)
  const { sha256 } = await import(base + '/src/sha256.js');
  const but = ws.map((g) => sha256(JSON.stringify(g.state.pairs().filter(([k]) => k !== 'game/w')))).join(' ');
  return { name: c.name, budget, worlds, additive, perRegion, blocks, ticks: tickOf, wanted: c.blocks * c.n, ms, largest, digest: ws.map((g) => g.digest()).join(' '), game: but };
}

/**
 * 5d of the report: the same block limited by the time measured on the machine instead of by fuel. Each block runs
 * the world's ticks until `limitMs` have passed on this machine's clock (at most n). -> {ticks: [ticks ended a block], digest}
 */
export async function timeLimited({ base, c, limitMs, game = null }) {
  const g = (await world(base, c, game)).g;
  const byTick = ordersBy(c.orders), ticks = [];
  let tick = 0;
  for (let b = 1; b <= c.blocks; b++) {
    if (tick % c.n === 0) giveOrders(g, c, byTick, tick / c.n + 1, tick);
    const t0 = now();
    let done = 0;
    while (done < c.n && now() - t0 < limitMs) {
      const w = g.planRun(true).result;
      for (const gr of w.gs) { if (g.read(`game/${gr.rs[0]}/c`).t > w.t) continue; g.groupTick(gr.rs, w.t + 1, gr.rel); }
      g.planRun(false);
      done++; tick++;
    }
    ticks.push(done);
  }
  return { ticks, total: tick, digest: g.digest() };
}

/**
 * 5b of the report, on the game's own programs (variant resume): the case run twice, world A each group's tick in
 * one run, world B the same tick given its share `q` fuel at a time (suspended and resumed by the box). -> {runs,
 * same: runs with the same fuel, digest and result, slices, equal: the two states' digests, sizes of the suspended runs}
 */
export async function sliced({ base, c, q, game = null }) {
  const A = (await world(base, c, game)).g, B = (await world(base, c, game)).g;
  const byTick = ordersBy(c.orders), sizes = [];
  let runs = 0, same = 0, slices = 0, tick = 0, msA = 0, msB = 0;
  for (let b = 1; b <= c.blocks; b++) {
    giveOrders(A, c, byTick, b, tick); giveOrders(B, c, byTick, b, tick);
    for (let k = 0; k < c.n; k++) {
      const last = [];
      const wa = A.planRun(true).result;
      for (const gr of wa.gs) { if (A.read(`game/${gr.rs[0]}/c`).t > wa.t) continue; const r = A.groupTick(gr.rs, wa.t + 1, gr.rel); msA += r.ms; last.push(r); }
      A.planRun(false);
      const wb = B.planRun(true).result;
      let i = 0;
      for (const gr of wb.gs) {
        if (B.read(`game/${gr.rs[0]}/c`).t > wb.t) continue;
        const r = B.groupTickSliced(gr.rs, wb.t + 1, gr.rel, q, sizes), a = last[i++];
        runs++; slices += r.slices; msB += r.ms;
        if (a && r.ending === 0 && r.fuel === a.fuel && JSON.stringify(r.result) === JSON.stringify(a.result)) same++;
      }
      B.planRun(false);
    }
    tick += c.n;
  }
  const s = sizes.filter(Boolean), med = (xs) => { const y = [...xs].sort((u, v) => u - v); return y.length ? y[y.length >> 1] : 0; };
  return {
    q, runs, same, slices, equal: A.digest() === B.digest(), msA, msB,
    suspended: s.length, chars: { median: med(s.map((x) => x.chars)), worst: Math.max(0, ...s.map((x) => x.chars)) }, objects: Math.max(0, ...s.map((x) => x.objects)), shared: Math.max(0, ...s.map((x) => x.shared)),
    writeChars: Math.max(0, ...s.map((x) => x.writeChars)), depth: Math.max(0, ...s.map((x) => x.depth)), registers: Math.max(0, ...s.map((x) => x.registers)),
  };
}
