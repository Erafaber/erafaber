// (1) Economy: a fresh land's three settlers gather for 30 game minutes with no help.
// Nobody may die, on several seeds, and looking after hunger, thirst and tiredness must cost
// less than 35% of what the same settlers deliver with their needs frozen.
import { Report } from '../lib/check.mjs';
import { newWorld, advance, unitsOf, nodesOn, stockOf, dist } from '../lib/sim.mjs';

export const name = 'economy';
export const description = 'three settlers gather 30 game minutes alone: nobody dies, self-care < 35% of output';

const SEEDS = [1, 2, 3, 7, 11];
const MINUTES = 30;
const PLAN = ['tree', 'tree', 'rock'];   // nobody picks fruit: the starting food must carry them
const MAX_SELF_CARE = 0.35;

/** Orders the three starting settlers to gather the nearest nodes of the plan's types. */
function startGathering(w, p) {
  const settlers = unitsOf(w, p);
  const sp = w._stockpileWorld(p.plotId);
  const used = new Set();
  PLAN.forEach((type, i) => {
    const node = nodesOn(w, p.plotId, type).filter((n) => !used.has(n.id)).sort((a, b) => dist(a, sp) - dist(b, sp))[0]
      || nodesOn(w, p.plotId, type)[0];
    used.add(node.id);
    w.orderUnits(p.id, [settlers[i].id], { type: 'gather', nodeId: node.id });
  });
  return settlers;
}

/** The real thing: no help at all. */
function survival(seed) {
  const { w, players: [p], events } = newWorld(seed);
  const settlers = startGathering(w, p);
  const start = { ...stockOf(w, p) };
  let minNeed = 100, allIdleAt = null;
  advance(w, MINUTES * 60, (t) => {
    for (const u of settlers) if (w.units.has(u.id)) for (const k in u.needs) minNeed = Math.min(minNeed, u.needs[k]);
    if (allIdleAt === null && settlers.every((u) => u.order?.type === 'idle')) allIdleAt = Math.round(t);
  });
  const stock = stockOf(w, p);
  const gathered = ((stock.wood || 0) - start.wood) + ((stock.stone || 0) - start.stone);
  return {
    seed,
    alive: settlers.filter((u) => w.units.has(u.id)).length,
    deaths: events.filter((e) => e.kind === 'kill').map((e) => `${e.t}s ${e.unitName} (${e.cause || 'killed'})`),
    minNeed: Math.round(minNeed),
    gathered,
    foodLeft: stock.food || 0,
    allIdleAtS: allIdleAt,   // nearby nodes all depleted at once: gatherers stop (by design, measured only)
  };
}

/**
 * Output with needs on vs. frozen. Nodes never run out and the gathered wood and stone are taken
 * out of the pile as they arrive, so depletion and the storage cap do not hide the cost of care.
 */
function output(seed, frozen) {
  const { w, players: [p] } = newWorld(seed);
  if (frozen) w._decayNeeds = () => false;
  for (const n of nodesOn(w, p.plotId)) if (n.type === 'tree' || n.type === 'rock') { n.amount = 1e6; n.max = 1e6; }
  startGathering(w, p);
  const stock = stockOf(w, p);
  const base = { wood: stock.wood || 0, stone: stock.stone || 0 };
  let out = 0;
  advance(w, MINUTES * 60, () => {
    for (const k of ['wood', 'stone']) {
      const extra = (stock[k] || 0) - base[k];
      if (extra > 0) { out += extra; stock[k] = base[k]; }
    }
  });
  return out;
}

export async function run() {
  const r = new Report();
  const rows = [];
  for (const seed of SEEDS) {
    const s = survival(seed);
    const withNeeds = output(seed, false);
    const frozen = output(seed, true);
    const selfCare = frozen > 0 ? 1 - withNeeds / frozen : 1;
    rows.push({ ...s, output: withNeeds, outputFrozen: frozen, selfCarePct: +(100 * selfCare).toFixed(1) });
    r.equal(`seed ${seed}: settlers alive after ${MINUTES} min`, s.alive, 3);
    if (s.deaths.length) r.ok(`seed ${seed}: no deaths`, false, s.deaths.join('; '));
    r.atLeast(`seed ${seed}: wood+stone gathered`, s.gathered, 1);
    r.below(`seed ${seed}: self-care share of output`, +selfCare.toFixed(3), MAX_SELF_CARE);
  }
  r.metric('seeds', rows);
  r.metric('worstSelfCarePct', Math.max(...rows.map((x) => x.selfCarePct)));
  r.metric('minNeed', Math.min(...rows.map((x) => x.minNeed)));
  return r.result();
}
