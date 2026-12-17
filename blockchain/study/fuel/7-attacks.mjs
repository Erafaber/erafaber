// node blockchain/study/fuel/7-attacks.mjs --part prices|resume|slow|plan|soft [--engines node,chromium] [--boxes today,cand,cand2] [--sets names,text,calls]
// The attacks of the independent check (CHECK.md), kept here so that each can be run again, and what was built
// after it. One part at a time (they time things); each under 2 minutes.
//   prices  the price cases the check added (lib/attacks.js): on today's box, on the candidate list (cand) and on the
//           candidate with the compiler's names and strings made again as strings of their own (cand2). Times the
//           ordinary unit; a case moves by up to 10 % between runs. About 50 s for one engine and three boxes.
//   resume  carry-over by the box against 11 hostile programs (lib/attack-resume.js), each in one run and in slices of
//           1 to 4,096: on resume0 (as first written) and on resume (the path search's window recorded at the start
//           of every instruction). Counts only, no timing. About 20 s.
//   slow    does a region over its budget slow the others? Land 0 with --big settlers (10, 12, 15), land 13 with 1,
//           two groups, a budget a block for each region, charged what it spent. Then the smallest budget on which
//           land 0 alone ends its 10 ticks in every block but the first. Counts only. About 60 s.
//   plan    the fuel and time of the plan runs of a block (chain.game plan), which sections 2, 5c and 7 leave out.
//   soft    the checkpoint's roll-back: what a run keeps after a commit when it ends by each limit.
import { pathToFileURL } from 'node:url';
import { ensure } from './lib/variants.mjs';
import { urlOf } from './lib/make-box.mjs';
import { samples } from './lib/samples.mjs';
import { attackRun } from './lib/attacks.js';
import { resumeAttack } from './lib/attack-resume.js';
import { cases, GAME, spread, f0, f2 } from './lib/game-cases.mjs';
import { runCase } from './lib/game-run.js';
import { withChromium, machine, arg } from './lib/browser.mjs';
import { crowd, setupOf } from '../../game/situations.mjs';
import { regionOf } from '../../game/load.js';

const part = arg('--part', 'prices'), engines = arg('--engines', 'node,chromium').split(',');
const fileBase = (v) => pathToFileURL(ensure(v)).href;

if (part === 'prices') {
  const boxes = arg('--boxes', 'today,cand,cand2').split(','), sets = arg('--sets', 'names,text').split(',');
  const S = samples(), table = new Map();
  const take = (eng, v, r) => { const ord = Math.min(r.o1, r.o2); console.log(`${eng}, box ${v}: ordinary ${ord.toFixed(1)} ns (before ${r.o1.toFixed(1)}, after ${r.o2.toFixed(1)})`); for (const x of r.rows) { if (!table.has(x.id)) table.set(x.id, {}); table.get(x.id)[eng + ' ' + v] = (x.ns / ord).toFixed(2); } };
  for (const v of boxes) {
    if (engines.includes('node')) take('node', v, await attackRun({ base: v === 'today' ? pathToFileURL(ensure(v)).href : fileBase(v), samples: S, sets }));
    if (engines.includes('chromium')) { ensure(v); await withChromium({}, async (call) => take('chromium', v, await call('/study/fuel/lib/attacks.js', 'attackRun', { base: urlOf(v), samples: S, sets }))); }
  }
  const cols = boxes.flatMap((v) => engines.map((e) => e + ' ' + v));
  console.log('\ntimes the ordinary unit:\n| case | ' + boxes.map((v) => v + ': ' + engines.join(' / ')).join(' | ') + ' |\n|---|' + boxes.map(() => '---|').join(''));
  for (const [id, r] of table) console.log(`| ${id} | ${boxes.map((v) => engines.map((e) => r[e + ' ' + v]).join(' / ')).join(' | ')} |`);
  void cols;
}

if (part === 'resume') {
  const show = (eng, v, rows) => { console.log(`== ${eng}, ${v}: ${rows.filter((r) => !r.differ.length).length} of ${rows.length} programs the same in one run and in every slicing`); for (const r of rows) console.log(`${r.differ.length ? 'DIFFERS' : 'same   '} ${r.case}: ${r.ending}, fuel ${f0(r.fuel)}${r.differ.length ? '; in slices of ' + r.differ.map((d) => `${d.q}: fuel ${f0(d.fuel)}, memory ${f0(d.memory[0])} against ${f0(d.memory[1])}`).join('; ') : ''}`); };
  for (const v of ['resume0', 'resume']) {
    if (engines.includes('node')) show('node', v, await resumeAttack({ base: fileBase(v) }));
    if (engines.includes('chromium')) { ensure(v); await withChromium({}, async (call) => show('chromium', v, await call('/study/fuel/lib/attack-resume.js', 'resumeAttack', { base: urlOf(v) }))); }
  }
}

if (part === 'slow') {
  const { GameWorld } = await import(fileBase('plain') + '/game/load.js');
  const A = 0, B = 13, kinds = ['tree', 'rock', 'bush', 'reeds'];
  function setupFor(big, share, lands, small = 1) {
    const s = crowd(big, { work: true });
    const full = setupOf(s.world, s.owners, 1, share, { work: true });
    const keep = new Set(lands), out = { ...full };
    let nb = 0;
    out.owners = full.owners.map((o, p) => (keep.has(p) ? o : ''));
    out.units = full.units.filter((u) => u[3] === A || (keep.has(u[3]) && u[3] === B && nb++ < small));
    out.plots = full.plots.filter((pl) => keep.has(pl.p));
    out.nodes = full.nodes.filter((n) => keep.has(regionOf(full.num, n[0], n[1])));
    out.rs = full.rs.filter((r) => keep.has(regionOf(full.num, r[3], r[4])));
    out.stock = full.stock.map((st, p) => (keep.has(p) ? st : {}));
    return out;
  }
  /** The schedule of lib/game-run.js (5c), copied, with each region's own tick read at the end. */
  function run(setup, lands, share, budget, blocks = 10) {
    const g = new GameWorld({ game: GAME, mode: 'regions' });
    const su = g.setup({ ...setup, n: 10, share });
    if (su.ending !== 0) return { refused: su.text };
    const workIdle = (block) => { for (const p of lands) { const nodes = setup.rs.filter((r) => r[7] === p && kinds.includes(r[2])); const idle = [...g.units().values()].filter((u) => u.p === p && u.o.t === 'idle' && u.k === 'settler' && u.hp[0] > 0).sort((a, b) => a.n - b.n); idle.forEach((u, i) => { if (nodes.length) g.order(p, [u.id], { type: 'gather', nodeId: nodes[(i * 5 + block) % nodes.length][0] }, setup.owners[p]); }); } };
    let tick = 0; const per = [], spentBy = {};
    for (let b = 1; b <= blocks; b++) {
      const of = new Map(); let done = 0;
      for (let k = 0; k < 10; k++) {
        if (tick % 10 === 0) workIdle(tick / 10 + 1);
        const w = g.planRun(true).result; let ended = true;
        for (const gr of w.gs) {
          if (g.read(`game/${gr.rs[0]}/c`).t > w.t) continue;
          const n = gr.rs.length, sh = Math.min(g.num.region.cap, n * g.read('game/cfg').sh);
          const used = gr.rs.reduce((a, r) => a + (of.get(r) || 0), 0);
          if (used + sh > budget * n) { ended = false; continue; }
          const r = g.groupTick(gr.rs, w.t + 1, gr.rel);
          for (const x of gr.rs) { of.set(x, (of.get(x) || 0) + r.fuel / n); spentBy[x] = (spentBy[x] || 0) + r.fuel / n; }
          if (!r.result.done) ended = false;
        }
        if (ended) { g.planRun(false); tick++; done++; } else break;
      }
      per.push(done);
    }
    return { per, ticks: tick, regions: lands.map((r) => ({ r, t: g.read(`game/${r}/c`).t, fuel: Math.round((spentBy[r] || 0) / blocks) })) };
  }
  const bigs = arg('--big', '10,12,15').split(',').map(Number);
  console.log('== does a region over its budget slow the others? land 0 with N settlers working, land 13 with 1, two groups; a budget a block for each region, a run charged what it spent; 10 blocks of 10 ticks');
  console.log('| land 0 | the share (a run\'s most) | the budget of a region | the World\'s ticks in 10 blocks | region 0: its tick, fuel a block | region 13 (1 settler): its tick, fuel a block |\n|---|---|---|---|---|---|');
  const shareOf = { 10: 410000, 12: 450000, 15: 500000 };
  for (const big of bigs) {
    const share = Number(arg('--share', shareOf[big] || 500000)), setup = setupFor(big, share, [A, B]);
    for (const budget of big === 10 ? [2000000, 920000, 600000] : [920000]) {
      const r = run(setup, [A, B], share, budget);
      if (r.refused) { console.log(`| ${big} settlers | ${f0(share)} | ${f0(budget)} | the setup refuses the share: ${r.refused} | | |`); continue; }
      console.log(`| ${big} settlers | ${f0(share)} | ${f0(budget)} | ${r.ticks} | ${r.regions[0].t}, ${f0(r.regions[0].fuel)} | ${r.regions[1].t}, ${f0(r.regions[1].fuel)} |`);
    }
  }
  console.log('\nthe smallest budget of a region\'s block on which land 0 alone ends its 10 ticks in every block but the first (20 blocks, steps of 10,000):');
  for (const big of bigs) {
    const share = Number(arg('--share', shareOf[big] || 500000)), setup = setupFor(big, share, [A]);
    const first = run(setup, [A], share, 10000000, 20);
    if (first.refused) { console.log(`${big} settlers, share ${f0(share)}: the setup refuses the share: ${first.refused}`); continue; }
    if (!first.per.slice(1).every((x) => x === 10)) { console.log(`${big} settlers, share ${f0(share)}: a tick does not end in one run on this share (ticks a block ${first.per.join(' ')})`); continue; }
    let lo = share, hi = 3000000;
    while (hi - lo > 10000) { const mid = Math.round((lo + hi) / 20000) * 10000; if (run(setup, [A], share, mid, 20).per.slice(1).every((x) => x === 10)) hi = mid; else lo = mid; }
    console.log(`${big} settlers, share ${f0(share)}: ${f0(hi)}; fuel spent a block ${f0(first.regions[0].fuel)}`);
  }
}

if (part === 'plan') {
  const cs = cases({ blocks: 20 });
  console.log('== the plan runs of a block (chain.game plan, each on 10,000,000), against its group runs; today\'s box, Node, from block 2 on, one run');
  console.log('| case | plan runs a block | their fuel a block: median (worst) | the group runs\' fuel a block: median | plan ms / group ms a block |\n|---|---|---|---|---|');
  for (const k of ['one', 'wb', 'gr']) {
    const r = await runCase({ base: fileBase('plain'), c: cs[k], game: GAME });
    const bl = r.blocks.slice(1);
    const pf = spread(bl.map((b) => b.planFuel)), gf = spread(bl.map((b) => b.fuel)), pm = spread(bl.map((b) => b.planMs)), gm = spread(bl.map((b) => b.runs.reduce((n, x) => n + x.ms + x.msApply, 0)));
    console.log(`| ${cs[k].name} | ${spread(bl.map((b) => b.plans)).median} | ${f0(pf.median)} (${f0(pf.worst)}) | ${f0(gf.median)} | ${f2(pm.median)} / ${f2(gm.median)} |`);
  }
}

if (part === 'soft') {
  const box = await import(fileBase('soft') + '/src/box.js');
  const callee = box.compile(`entry fn put(x) { write(join(["c/", x], ""), x); let l = consume("gold", 1); return l; }
entry fn tryc(x) { commit(); return 0; }
fn main(input) { return 0; }`, 4);
  if (!callee.ok) throw new Error(callee.text);
  const progs = { callee: { program: callee.program, reach: { read: ['c/*'], write: ['c/*'] }, owner: 'bob' } };
  const run = (src, fuel, extra = {}) => { const c = box.compile(src, 4); if (!c.ok) throw new Error(c.text + ' ' + c.line); return box.run(c.program, 'null', { fuel, memory: 33554432, store: {}, reach: { read: ['*'], write: ['*'] }, signer: 'ann', owner: 'ann', name: 'top', programs: progs, allowances: [{ program: 'callee', thing: 'gold', amount: 5 }], ...extra }); };
  const show = (label, r) => console.log(`${label}: ends "${r.name}" (reason ${r.reason}), fuel ${f0(r.fuel)}, keeps ${JSON.stringify((r.writes || []).map((w) => w[0]))}${r.text ? ', ' + r.text : ''}`);
  show('a call that writes, write a, commit, a call that writes, write b, an endless loop', run('fn main(input) { call("callee:put", 1); write("a", 1); commit(); call("callee:put", 2); write("b", 2); while true { } return 0; }', 5000));
  show('write a, commit, attempt of a callee that commits', run('fn main(input) { write("a", 1); commit(); let r = attempt("callee:tryc", 0); write("b", r.ok); while true { } return 0; }', 5000));
  show('a call that consumes, commit, two more that consume, an endless loop', run('fn main(input) { let a = call("callee:put", 1); commit(); let b = call("callee:put", 2); let c = call("callee:put", 3); write("left", c); while true { } return 0; }', 6000));
  show('write a, commit, push until memory runs out', run('fn main(input) { write("a", 1); commit(); let l = []; while true { push(l, [1, 2, 3]); } return 0; }', 10000000, { memory: 100000 }));
  show('write a, commit, endless recursion', run('fn r(n) { return r(n + 1); } fn main(input) { write("a", 1); commit(); return r(0); }', 1000000));
  show('write a, commit, fail()', run('fn main(input) { write("a", 1); commit(); fail("x"); return 0; }', 100000));
  show('a first piece above the share', run('fn main(input) { let p = read("p"); if p == null { p = 0; } let x = 0; for i in range(0, 4000) { x = x + i; } write("p", p + 1); commit(); return p; }', 3000));
}
console.log('\nmachine: ' + machine());
