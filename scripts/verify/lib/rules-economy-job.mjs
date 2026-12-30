// A thread of scenarios/economy.mjs: one land of its own World, its three settlers sent once to gather and then left alone. job {kind, minutes, plan, seed}; kind: 'alone' the World as it is; 'needs' its nodes without
// an end and a storage without one, so that neither hides what care costs; 'still' the same in a World whose needs do not fall.
import { serveJobs } from '../../../blockchain/test/job-pool.mjs';
import { NUM, RulesWorld, dist, order } from './rules-world.mjs';

/** A fall of 2^-38 a tick in the place of each need's own: after half an hour a need is where it was. */
const STILL = { ...NUM, need: { ...NUM.need, dec: NUM.need.dec.map((d) => d.map(() => [2 ** 52, 90])) } };
const ENDLESS = 1e6;

serveJobs(({ kind, minutes, plan, seed }) => {
  const w = new RulesWorld({ fast: true, num: kind === 'still' ? STILL : NUM, seed }), [p] = w.players, crew = p.units(), names = new Map(crew.map((u) => [u.id, u.name]));
  if (kind !== 'alone') {
    w.g.put(p.plot, 'nodes', Object.fromEntries(Object.entries(w.g.own(p.plot, 'nodes')).map(([id, n]) => [id, n.kind === 'tree' || n.kind === 'rock' ? { ...n, amount: ENDLESS, max: ENDLESS } : n])));
    p.stock(p.stockNow, 10 * ENDLESS);
  }
  const start = p.stockNow, pile = { x: p.origin.x + p.ground.stockpile.x, z: p.origin.z + p.ground.stockpile.z }, sent = new Set();
  plan.forEach((type, i) => { const n = p.nodes(type).filter((x) => !sent.has(x.id)).sort((a, b) => dist(a, pile) - dist(b, pile))[0]; sent.add(n.id); p.must(order([crew[i]], { node_id: n.id, type: 'gather' })); });
  let least = 100, idle = null, harvesting = 0; const from = w.now, trips = new Map();
  w.run(minutes * 60, () => {
    const now = p.units(); for (const u of now) { if (u.state === 'harvesting') harvesting++; least = Math.min(least, ...Object.values(u.needs)); if (/drink|eat|sleep/.test(u.state)) trips.set(u.state, (trips.get(u.state) ?? 0) + 1); }
    if (idle === null && now.every((u) => u.order.type === 'idle')) idle = w.now - from; return false;
  });
  const { stock } = p.land(), got = ['wood', 'stone'].reduce((n, k) => n + (stock[k] ?? 0) - start[k], 0);
  return { alive: p.units().filter((u) => names.has(u.id)).length, deaths: p.shown.events.filter((e) => e.kind === 'kill').map((e) => `${e.unitName}: ${e.cause}`), food: stock.food ?? 0, got, harvesting, idle, least, seconds: w.now - from, states: [...trips] };
});
