// One job of the study: populations run under models, in this engine. Plain module: Node and a browser worker.
//   job({bases: {today, live}, cases: [{label, params, model, blocks, warm, calib, reverse}]}) -> [{label, ...figures}]
// bases: where each box is ('' or a URL path in a browser; a directory in Node). calib: the model is run first with no
// budget and charged what it spends, and each program's dearest run there is its share (the account by share).
import { population } from './gen.js';
import { measure, modelOf } from './sim.js';

const loaded = new Map();
async function boxAt(base) { if (!loaded.has(base)) loaded.set(base, await import(base + '/src/box.js')); return loaded.get(base); }

export async function job({ bases, cases }) {
  const boxes = { today: await boxAt(bases.today), live: await boxAt(bases.live) };
  const pops = new Map(), out = [];
  for (const c of cases) {
    const pk = JSON.stringify(c.params);
    if (!pops.has(pk)) { pops.clear(); pops.set(pk, population(c.params)); }
    const pop = pops.get(pk), M = modelOf(c.model);
    let share = null;
    if (c.calib) share = measure(pop, { ...M, account: 'spent', carry: true, budget: Infinity, cap: Infinity }, boxes, { blocks: c.blocks, warm: c.warm }).share;
    const r = measure(pop, M, boxes, { blocks: c.blocks === undefined ? 6 : c.blocks, warm: c.warm === undefined ? 1 : c.warm, share, reverse: !!c.reverse });
    delete r.share;
    out.push({ label: c.label, model: M.name || c.label, ...r });
  }
  return out;
}
