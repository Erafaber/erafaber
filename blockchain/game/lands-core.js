// The measurement of the lands (measure-lands.mjs, MEASURE.md "A land as a program"), the same in Node and in a browser's worker: lands
// working in the box as copies of chain.land (lands.js), the plan of measure-core.js's working worlds: each block, after the turns, a
// land sends its idle settlers to gather at a tree, rock, bush or reeds of its own, and every 50 ticks it makes stone tools.
import { Lands, LAND } from './lands.js';

const KINDS = ['tree', 'rock', 'bush', 'reeds'];
/**
 * land.era with what each piece of a turn uses in its answer, m: {load, orders, search, unit (a unit's tick), war (one of a unit that may fight or is
 * abroad), shot, post, bear (what others did), end}. how: 'max', the most one of the turn's pieces used; '+', all of them together. The fuel of a turn
 * grows by the reckoning itself, some hundreds. The lines that are only a comment go: they use no fuel, and a source holds 65,536 characters.
 */
export function withPieces(source, how) {
  let text = source.replace(/^\s*\/\/.*\n/gm, '');
  const put = (a, b) => { if (text.split(a).length !== 2) throw new Error('land.era has changed: ' + a); text = text.replace(a, () => b); };
  const more = (k, v) => `w.m.${k} = ${how === 'max' ? `max(w.m.${k}, ${v})` : `w.m.${k} + ${v}`};`;
  put('      tickUnit(w, u);\n', `      let f0 = fuel(); tickUnit(w, u); if all { ${more('unit', 'f0 - fuel()')} } else { ${more('war', 'f0 - fuel()')} }\n`);
  put('if fly(w, s) { push(left, s); }', `let f4 = fuel(); if fly(w, s) { push(left, s); } ${more('shot', 'f4 - fuel()')}`);
  put('let cells = search(w, u, most);', `let f1 = fuel(); let cells = search(w, u, most); ${more('search', 'f1 - fuel()')}`);
  put('      takeOrders(w);', '      let f2 = fuel(); takeOrders(w); w.m.orders = f2 - fuel();');
  put('  w.stop = f - most;', '  w.said = 0; w.m = {bear: 0, end: 0, load: 0, orders: 0, post: 0, search: 0, shot: 0, unit: 0, war: 0}; w.stop = f - most;');
  put('  let done = 0;', '  w.m.load = f - fuel() - w.m.bear - w.said;\n  let done = 0;');
  put('if had > 0 { suffer(w); }', 'let f5 = fuel(); if had > 0 { suffer(w); } w.m.bear = f5 - fuel();');
  put('  for a in world("letters", {', '  let f6 = fuel();\n  for a in world("letters", {');
  put('    to.e = a[3];\n', `    to.e = a[3]; w.said = w.said + f6 - fuel(); ${more('post', 'f6 - fuel()')} f6 = fuel();\n`);
  put('  pace.did = pace.did + done;', '  let f3 = fuel(); pace.did = pace.did + done;');
  put('return {dead: w.dead, hits: w.hits, t: last.t + done, ticks: done};', 'w.m.end = f3 - fuel(); return {dead: w.dead, hits: w.hits, m: w.m, t: last.t + done, ticks: done};');
  return text;
}

const size = (pairs) => pairs.reduce((n, [k, v]) => n + k.length + (v === null ? 0 : v.length), 0);

/**
 * case: {name, land, world, wild, build (the programs' texts), setup, ticks (a turn's), blocks, orders: [{tick, plot, units, order}], absent: every settler is sent to work, again whenever it
 * is idle; plan: 'idle': none is ever sent, 'once': each is sent to a node of its land with goods, before the first block and never again}
 * → {turns: [{plot, fuel, ms, ticks, readKeys, readChars, keys, chars, memory, m}], blocks: [ms], orders: {count, fuel, worst}, crafts: {count, fuel},
 *    begin: a land's first turn, refused: orders, late: turns of fewer ticks, state: land 0's {keys, chars, names, gridKeys, gridChars, units}}
 */
export function landsCase(c) {
  const g = new Lands({ build: c.build, land: c.land, world: c.world, wild: c.wild });
  const su = g.setup(c.setup, { ticks: c.ticks });
  if (su.ending !== 0) throw new Error(`${c.name}: the setup ended ${su.ending}: ${su.text}`);
  const out = { name: c.name, turns: [], blocks: [], begin: su.fuel, orders: { count: 0, fuel: 0, worst: 0 }, crafts: { count: 0, fuel: 0 }, refused: 0, late: 0 };
  const nodes = new Map([...g.owners.keys()].map((p) => [p, (c.setup.rs || []).filter((r) => r[7] === p && KINDS.includes(r[2])).map((r) => r[0])]));
  for (let b = 1; b <= c.blocks; b++) {
    if (c.orders) for (const o of c.orders.filter((x) => Math.floor(x.tick / c.ticks) === b - 1)) {
      const r = g.order(o.plot, o.units, o.order);
      out.orders.count++; out.orders.fuel += r.fuel; out.orders.worst = Math.max(out.orders.worst, r.fuel);
      if (r.ending !== 0) out.refused++;
    }
    else if (c.plan) {
      if (c.plan === 'once' && b === 1) for (const p of g.owners.keys()) {
        const list = Object.entries(g.own(p, 'nodes')).filter(([, n]) => n.own && KINDS.slice(0, 3).includes(n.kind) && n.amount > 0).map(([id]) => id);
        g.own(p, 'units').forEach((u, i) => { const r = g.order(p, [u.id], { type: 'gather', nodeId: list[i % list.length] }); out.orders.count++; out.orders.fuel += r.fuel; out.orders.worst = Math.max(out.orders.worst, r.fuel); if (r.ending !== 0) out.refused++; });
      }
    } else for (const p of g.owners.keys()) {
      const idle = g.own(p, 'units').filter((u) => u.order.type === 'idle' && u.kind === 'settler'), list = nodes.get(p);
      idle.forEach((u, i) => {
        const r = g.order(p, [u.id], { type: 'gather', nodeId: list[(i * 5 + b) % list.length] });
        out.orders.count++; out.orders.fuel += r.fuel; out.orders.worst = Math.max(out.orders.worst, r.fuel);
        if (r.ending !== 0) out.refused++;
      });
      if (((b - 1) * c.ticks) % 50 === 0) { const r = g.craft(p, 'stone_tools', 1); out.crafts.count++; out.crafts.fuel += r.fuel; }
    }
    // the orders above were of the block before: the turns of this one take them
    const r = g.tick();
    if (r.ending !== 0) throw new Error(`${c.name} block ${b}: ${r.ending} ${r.text} (line ${r.line})`);
    let ms = 0;
    for (const x of r.runs) {
      ms += x.ms;
      if (x.ticks !== c.ticks) out.late++;
      out.turns.push({ plot: x.rs[0], fuel: x.fuel, ms: x.ms, ticks: x.ticks, readKeys: x.reads.keys, readChars: x.reads.chars, keys: x.writes.length, chars: size(x.writes), memory: x.memory, m: x.result.m || {} });
    }
    out.blocks.push(ms);
  }
  const pairs = g.pairs([...g.owners.keys()][0]), grid = pairs.filter(([k]) => k.startsWith('grid/'));
  const name = LAND.length + 1 + 64 + 1;
  out.state = { keys: pairs.length, chars: size(pairs), names: pairs.length * name, gridKeys: grid.length, gridChars: size(grid), units: pairs.find(([k]) => k === 'units')[1].length };
  return out;
}
