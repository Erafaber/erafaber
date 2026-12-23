// The measurement of the lands (measure-lands.mjs, MEASURE.md "A land as a program"), the same in Node and in a browser's worker: lands
// working in the box as copies of chain.land (lands.js), the plan of measure-core.js's working worlds: each block, after the turns, a
// land sends its idle settlers to gather at a tree, rock, bush or reeds of its own, and every 50 ticks it makes stone tools.
import { Lands, LAND } from './lands.js';

const KINDS = ['tree', 'rock', 'bush', 'reeds'];
/**
 * land.era with what each piece of a turn uses in its answer, m: {load, orders, search, tick, end}. how: 'max', the most one of the turn's
 * searches and ticks used; '+', all of them together. The fuel of a turn grows by the reckoning itself, some hundreds.
 */
export function withPieces(text, how) {
  const put = (a, b) => { if (text.split(a).length !== 2) throw new Error('land.era has changed: ' + a); text = text.replace(a, () => b); };
  const more = (k, v) => `w.m.${k} = ${how === 'max' ? `max(w.m.${k}, ${v})` : `w.m.${k} + ${v}`};`;
  put('for u in w.units { tickUnit(w, u); }', 'let f0 = fuel(); for u in w.units { tickUnit(w, u); }');
  put('  if len(w.dead) > deaths {', `  ${more('tick', 'f0 - fuel()')}\n  if len(w.dead) > deaths {`);
  put('w.cells = w.cells + search(w, u);', `let f1 = fuel(); w.cells = w.cells + search(w, u); ${more('search', 'f1 - fuel()')}`);
  put('      takeOrders(w);', '      let f2 = fuel(); takeOrders(w); w.m.orders = f2 - fuel();');
  put('  w.stop = f -', '  w.m = {end: 0, load: 0, orders: 0, search: 0, tick: 0}; w.stop = f -');
  put('  let done = 0;', '  w.m.load = f - fuel();\n  let done = 0;');
  put('  save(w, last, done);', '  let f3 = fuel(); save(w, last, done); w.m.end = f3 - fuel();');
  put('return {dead: w.dead, hits: w.hits, t: last.t + done, ticks: done};', 'return {dead: w.dead, hits: w.hits, m: w.m, t: last.t + done, ticks: done};');
  return text;
}

const size = (pairs) => pairs.reduce((n, [k, v]) => n + k.length + (v === null ? 0 : v.length), 0);

/**
 * case: {name, land, world (the programs' texts), setup, ticks (a turn's), blocks}
 * → {turns: [{plot, fuel, ms, ticks, readKeys, readChars, keys, chars, memory, m}], blocks: [ms], orders: {count, fuel, worst}, crafts: {count, fuel},
 *    begin: a land's first turn, refused: orders, late: turns of fewer ticks, state: land 0's {keys, chars, names, gridKeys, gridChars, units}}
 */
export function landsCase(c) {
  const g = new Lands({ land: c.land, world: c.world });
  const su = g.setup(c.setup, { ticks: c.ticks });
  if (su.ending !== 0) throw new Error(`${c.name}: the setup ended ${su.ending}: ${su.text}`);
  const out = { name: c.name, turns: [], blocks: [], begin: su.fuel, orders: { count: 0, fuel: 0, worst: 0 }, crafts: { count: 0, fuel: 0 }, refused: 0, late: 0 };
  const nodes = new Map([...g.owners.keys()].map((p) => [p, (c.setup.rs || []).filter((r) => r[7] === p && KINDS.includes(r[2])).map((r) => r[0])]));
  for (let b = 1; b <= c.blocks; b++) {
    for (const p of g.owners.keys()) {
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
      out.turns.push({ plot: x.rs[0], fuel: x.fuel, ms: x.ms, ticks: x.ticks, readKeys: x.reads.keys, readChars: x.reads.chars, keys: x.writes.length, chars: size(x.writes), memory: x.memory, m: x.result.m });
    }
    out.blocks.push(ms);
  }
  const pairs = g.pairs([...g.owners.keys()][0]), grid = pairs.filter(([k]) => k.startsWith('grid/'));
  const name = LAND.length + 1 + 64 + 1;
  out.state = { keys: pairs.length, chars: size(pairs), names: pairs.length * name, gridKeys: grid.length, gridChars: size(grid), units: pairs.find(([k]) => k === 'units')[1].length };
  return out;
}
