// (3) Building: a hut with a gate through placeParts (dry run, then for real); support, height
// and cost rejections; removing a pillar collapses what rests on it.
import { Report, stable } from '../lib/check.mjs';
import { newWorld, stockOf, give, clearNodes, box } from '../lib/sim.mjs';
import { partCost, partMaxHp, bagTotal, PART } from '../../../server/rules.js';

export const name = 'building';
export const description = 'hut with gate via placeParts (dry run then real), support/height/cost rejections, collapse';

/** A 4x4 hut centred at (cx, cz): four walls, a gate in the front wall and a wedge roof. */
export function hutParts(cx, cz) {
  const W = 4, H = 1.9, T = 0.3;
  const wall = (x, z, sx, sz, extra = {}) => box(x, 0, z, sx, H, sz, extra);
  return [
    wall(cx, cz - W / 2, W, T),                       // back
    wall(cx - W / 2, cz, T, W - T),                   // left
    wall(cx + W / 2, cz, T, W - T),                   // right
    wall(cx - 1.4, cz + W / 2, 1.2, T),               // front left
    wall(cx + 1.4, cz + W / 2, 1.2, T),               // front right
    wall(cx, cz + W / 2, 1.6, 0.15, { material: 'plank', gate: true }),
    { shape: 'wedge', material: 'plank', x: cx, y: H, z: cz, sx: W + 0.3, sy: 1.2, sz: W + 0.3 },   // roof on the walls
  ];
}

export async function run() {
  const r = new Report();
  const { w, players: [a] } = newWorld(7);
  clearNodes(w, a);
  const stock = stockOf(w, a);
  const parts = () => w.getPlot(a.plotId).parts;
  const snap = () => stable(stock);
  const hut = hutParts(6, 6);
  const expected = {};
  for (const p of hut) expected[p.material] = (expected[p.material] || 0) + partCost(p);

  // Dry run without the materials: priced, missing reported, nothing changes.
  let before = snap();
  const dry0 = r.succeeds('dry run with too little material', () => w.placeParts(a.id, hut, { dryRun: true }));
  r.equal('dry run cost = sum of partCost', dry0?.cost, expected);
  r.ok('dry run reports what is missing', dry0 && bagTotal(dry0.missing) > 0, dry0?.missing);
  r.equal('dry run placed nothing', dry0?.placed, 0);
  r.equal('stock unchanged by a dry run', snap(), before);
  r.throws('real placement without the materials is refused', () => w.placeParts(a.id, hut));
  r.equal('refusal placed no part', parts().length, 0);
  r.equal('refusal kept the stock', snap(), before);

  // With the materials: dry run says nothing missing, real call charges exactly that.
  give(w, a, expected);
  before = { ...stock };
  const dry = w.placeParts(a.id, hut, { dryRun: true });
  r.equal('dry run with materials: nothing missing', dry.missing, {});
  const real = r.succeeds('place the hut for real', () => w.placeParts(a.id, hut));
  r.equal('parts placed', real?.placed, hut.length);
  r.equal('parts on the plot', parts().length, hut.length);
  const spent = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(stock)])) { const d = (before[k] || 0) - (stock[k] || 0); if (d) spent[k] = d; }
  r.equal('stock charged = dry run cost', spent, dry.cost);
  const gate = parts().find((p) => p.gate);
  r.ok('the gate is stored as a gate', !!gate);
  r.equal('gate hp = partMaxHp (reinforced)', gate?.maxHp, gate && partMaxHp(gate));
  r.ok('the roof rests on the walls (y > 0 accepted)', parts().some((p) => p.shape === 'wedge' && p.y > 1));

  // Rejections. Everything is a dry run on top of the hut, and must throw.
  give(w, a, { wood: 40 });
  r.throws('floating part (no support) is refused', () => w.placeParts(a.id, [box(18, 2, 18, 1, 1, 1)], { dryRun: true }));
  r.throws(`part just above SUPPORT_GAP is refused`, () => w.placeParts(a.id, [box(18, 0, 18, 1, 1, 1), box(18, 1 + PART.SUPPORT_GAP + 0.05, 18, 1, 1, 1)], { dryRun: true }));
  r.throws('wood above its MAX_TOP is refused', () => w.placeParts(a.id, [box(18, 0, 18, 0.3, 7, 0.3)], { dryRun: true }));
  r.throws('part outside the land is refused', () => w.placeParts(a.id, [box(23.9, 0, 5, 1, 1, 1)], { dryRun: true }));
  r.throws('part on the stockpile spot is refused', () => w.placeParts(a.id, [box(12, 0, 12, 1, 1, 1)], { dryRun: true }));
  before = snap();
  const count = parts().length;
  r.throws('too expensive (stone the land does not have) is refused', () => w.placeParts(a.id, [box(18, 0, 18, 3, 3, 3, { material: 'stone' })]));
  r.throws('atomic: one bad part in a batch refuses all', () => w.placeParts(a.id, [box(18, 0, 18, 1, 1, 1), box(20, 4, 20, 1, 1, 1)]));
  r.equal('rejections placed nothing', parts().length, count);
  r.equal('rejections charged nothing', snap(), before);

  // Collapse: pillar + slab + block on the slab; removing the pillar drops the rest.
  give(w, a, { wood: 60 });
  const tower = r.succeeds('pillar, slab and block placed', () => w.placeParts(a.id, [box(18, 0, 18, 1, 2, 1), box(18, 2, 18, 3, 0.2, 3), box(18, 2.2, 18, 1, 1, 1)]));
  const n0 = parts().length;
  const woodBefore = stock.wood || 0;
  const rm = r.succeeds('remove the pillar', () => w.removeParts(a.id, { ids: [tower.ids[0]] }));
  r.equal('removed', rm?.removed, 1);
  r.equal('collapsed (slab and block)', rm?.collapsed, 2);
  r.equal('parts left', parts().length, n0 - 3);
  r.ok('removal refunded wood', (stock.wood || 0) > woodBefore, `wood ${woodBefore} -> ${stock.wood}`);

  r.metric('hutCost', expected);
  r.metric('gateHp', gate?.maxHp);
  r.metric('parts', parts().length);
  return r.result();
}
