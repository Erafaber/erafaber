// (building) A hut with a gate, first as a dry run and then for real: what it costs is what the rules say and what the stock pays; support, height, place and price are refused, one bad part refuses all; a pillar taken
// away brings down what rests on it. One land of the chain in memory, by the AI's tools; every refusal is asked of the page and of the program itself, by an order the key signs past the page (lib/rules-world.mjs).
import { Report } from '../lib/check.mjs';
import { MAX_TOP, PART, box, costOf, partMaxHp } from '../lib/rules-numbers.mjs';
import { RulesWorld, refused, taken, tool } from '../lib/rules-world.mjs';

export const name = 'building';
export const description = 'hut with gate by place_parts (dry run then real), support/height/cost rejections, collapse';

/** A 4x4 hut centred at (cx, cz): four walls, a gate in the front wall and a wedge roof. */
export function hutParts(cx, cz) {
  const W = 4, H = 1.9, T = 0.3, wall = (x, z, sx, sz, more = {}) => box(x, 0, z, sx, H, sz, more);
  return [
    wall(cx, cz - W / 2, W, T), wall(cx - W / 2, cz, T, W - T), wall(cx + W / 2, cz, T, W - T), wall(cx - 1.4, cz + W / 2, 1.2, T), wall(cx + 1.4, cz + W / 2, 1.2, T),
    wall(cx, cz + W / 2, 1.6, 0.15, { gate: true, material: 'plank' }), { material: 'plank', shape: 'wedge', sx: W + 0.3, sy: 1.2, sz: W + 0.3, x: cx, y: H, z: cz },   // the roof, on the walls
  ];
}

export async function run() {
  const r = new Report(), w = new RulesWorld({ seed: 7 }), [a] = w.players; a.clear();
  const parts = () => a.land({ include_parts: true }).parts, stock = () => a.land().stock, place = (list, dry = false) => tool('place_parts', { parts: list, ...(dry ? { dry_run: true } : {}) }), signed = (list) => (g) => g.build(a.plot, { parts: list, type: 'place' });
  const hut = hutParts(6, 6), cost = costOf(hut);

  // a dry run without the materials: a price, what is missing, and nothing changed
  let before = stock(); const dry0 = taken(r, 'dry run with too little material', a, place(hut, true)); r.equal('dry run cost = sum of partCost', dry0?.cost, cost);
  r.equal('dry run reports what is missing', dry0?.missing, Object.fromEntries(Object.entries(cost).map(([k, n]) => [k, n - (before[k] ?? 0)]))); r.equal('dry run placed nothing', [dry0?.placed, parts().length], [0, 0]); r.equal('stock unchanged by a dry run', stock(), before);
  refused(r, 'real placement without the materials is refused', a, place(hut), /missing .*plank/, signed(hut)); r.equal('refusal placed no part', parts().length, 0); r.equal('refusal kept the stock', stock(), before);

  // with them: exactly that price
  a.goods(cost); before = stock(); r.equal('dry run with materials: nothing missing', a.must(place(hut, true)).missing, {});
  const real = taken(r, 'place the hut for real', a, place(hut)), now = stock(); r.equal('parts placed', real?.placed, hut.length); r.equal('parts on the plot', [parts().length, a.ground.parts.length], [hut.length, hut.length]);
  r.equal('stock charged = dry run cost', Object.fromEntries(Object.keys(before).map((k) => [k, before[k] - (now[k] ?? 0)]).filter(([, n]) => n)), dry0?.cost);
  const shape = (p) => ['shape', 'material', 'x', 'y', 'z', 'sx', 'sy', 'sz', 'gate'].map((k) => p[k] ?? false); r.equal('every part stands as it was asked for', real?.ids.map((id) => shape(a.ground.parts.find((p) => p.id === id))), hut.map(shape));
  const gate = a.ground.parts.find((p) => p.gate); r.ok('the gate is stored as a gate', gate?.material === 'plank', gate); r.equal('gate hp = partMaxHp (reinforced)', [gate?.hp, gate?.maxHp], Array(2).fill(partMaxHp(hut.find((p) => p.gate))));
  r.equal('every part has the health of its size and material', a.ground.parts.filter((p) => p.maxHp !== partMaxHp(p)).map((p) => [p.id, p.maxHp, partMaxHp(p)]), []);
  r.ok('the roof rests on the walls (y > 0 accepted)', parts().some((p) => p.shape === 'wedge' && p.y > 1), parts());

  // what is refused
  a.goods({ wood: 40 }); before = stock(); const count = parts().length, no = (text, list, words, dry = true) => refused(r, text, a, place(list, dry), words, signed(list)), foot = box(18, 0, 18, 1, 1, 1);
  no('floating part (no support) is refused', [box(18, 2, 18, 1, 1, 1)], /not supported/); no('part just above SUPPORT_GAP is refused', [foot, box(18, 1 + PART.SUPPORT_GAP + 0.05, 18, 1, 1, 1)], /parts\[1\] is not supported/);
  { const a_ = a.ask(place([foot, box(18, 1 + PART.SUPPORT_GAP - 0.05, 18, 1, 1, 1)], true)); r.ok('... and one just below it is held', a_.ok, a_.error); }
  no('wood above its MAX_TOP is refused', [box(18, 0, 18, 0.3, MAX_TOP.wood + 1, 0.3)], /too tall for wood/); no('part outside the land is refused', [box(23.9, 0, 5, 1, 1, 1)], /sticks out of the land/);
  no('part on the stockpile spot is refused', [box(12, 0, 12, 1, 1, 1)], /stockpile/); no('too expensive (stone the land does not have) is refused', [box(18, 0, 18, 3, 3, 3, { material: 'stone' })], /missing \d+ stone/, false);
  no('atomic: one bad part in a batch refuses all', [foot, box(20, 4, 20, 1, 1, 1)], /parts\[1\] is not supported/, false);
  r.equal('rejections placed nothing', parts().length, count); r.equal('rejections charged nothing', stock(), before);

  // a pillar, a slab on it and a block on the slab: without the pillar the rest falls
  a.goods({ wood: 60 }); const list = [box(18, 0, 18, 1, 2, 1), box(18, 2, 18, 3, 0.2, 3), box(18, 2.2, 18, 1, 1, 1)], tower = taken(r, 'pillar, slab and block placed', a, place(list)), all = parts().map((p) => p.id), wood = stock().wood;
  const down = taken(r, 'remove the pillar', a, tool('remove_parts', { ids: tower.ids.slice(0, 1) })); w.run(10); r.equal('removed', down?.removed, 1); r.equal('collapsed (slab and block)', down?.collapsed, 2);
  r.equal('parts left', parts().map((p) => p.id), all.filter((id) => !tower.ids.includes(id))); r.equal('what fell is what the answer names', [...(down?.collapsedIds ?? [])].sort(), tower.ids.slice(1).sort());
  const back = Math.floor(costOf(list).wood * PART.REFUND); r.equal('removal refunded wood', [stock().wood - wood, down?.refund], [back, { wood: back }]);
  r.metric('hutCost', cost); r.metric('gateHp', gate?.maxHp); r.metric('parts', parts().length); return r.result();
}
