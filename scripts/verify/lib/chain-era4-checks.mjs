// The checks of chain-box.mjs part 11 (delivery chain-era-v4) on what lib/chain-era4-probe.mjs gives, in Node and in
// each browser's worker (there also against Node's). `m`: {ENDING, CHAIN_REASON, PRICE_FACTOR, WORST_V4}.
import { stable } from './check.mjs';
import { FUEL_PROGRAMS } from './chain-era4-probe.mjs';

const LIMIT = 10000000;
const MIN_PAIRS = 11000;   // decimalPairs(): 2 x 13 x 13 x 11 x 2 of the edges, 4,000 generated, 10 at the domain's exponents
const short = (x) => { const s = JSON.stringify(x); return s && s.length > 400 ? s.slice(0, 397) + '...' : s; };

export function era4Checks(r, E, x, node, m) {
  const { ENDING, CHAIN_REASON, PRICE_FACTOR, WORST_V4 } = m;
  // (a) fuel() at several points, on several budgets
  r.equal(`${E}: fuel() programs run (each compiled at version 4)`, x.reads.map((p) => [p.id, p.compiled]), FUEL_PROGRAMS.map((p) => [p.id, true]));
  const wrong = [];
  for (const p of x.reads) {
    if (!p.runs) { wrong.push([p.id, 'no runs', p.limitNotOk || p.text]); continue; }
    const [below, ...oks] = p.runs, top = oks.at(-1), base = top.result ? JSON.parse(top.result) : [];
    if (below.ending !== ENDING.outOfFuel || below.fuel !== below.budget) wrong.push([p.id, 'one below the least budget', below]);
    if (base.length < 3) wrong.push([p.id, 'fewer than 3 reads', base]);
    for (const q of oks) {
      if (q.ending !== ENDING.ok) { wrong.push([p.id, q.budget, 'not ok', q.ending, q.reason]); continue; }
      const got = JSON.parse(q.result);
      if (got.length !== base.length || got.some((v, i) => v - base[i] !== q.budget - LIMIT)) wrong.push([p.id, q.budget, 'reads not moved by the budget', got]);
      if (got.some((v, i) => i > 0 && v >= got[i - 1])) wrong.push([p.id, q.budget, 'reads not falling', got]);
      if (q.fuel > q.budget) wrong.push([p.id, q.budget, 'spent more than the budget', q.fuel]);
      if (got[0] >= q.budget || got.at(-1) < 0) wrong.push([p.id, q.budget, 'a read outside 0..budget', got]);
    }
    if (oks[0].budget !== p.least || oks[0].fuel !== p.least) wrong.push([p.id, 'the least budget is not spent whole', oks[0]]);
  }
  r.ok(`${E}: fuel() read at several points of ${FUEL_PROGRAMS.length} programs (a loop, a callee and an attempt that faults, store reads and writes, 120 calls deep, decimals and a long key): one below each one's least budget ends out of fuel with the whole budget spent, the least budget ends ok spending all of it, and on it, 1, 13 and 1,000 more and the limit every read moves by exactly the budget, falling within a run`, wrong.length === 0, short(wrong.slice(0, 3)));
  // (b) the decimals against the Era functions of version 3 they replace, and the host's doubles
  const d = x.decimals;
  r.equal(`${E}: the Era functions of version 3 (dadd, dsub, dcmp of game.era) compile at version 3 and the built-ins at version 4`, d.compiled, [true, true]);
  r.atLeast(`${E}: pairs of decimals given to both (the edges of a binade, every shift that rounds, zeros, the domain's exponents, generated ones)`, d.pairs, MIN_PAIRS);
  r.equal(`${E}: runs of the pairs that did not end ok`, d.notOk, []);
  r.equal(`${E}: pairs where fadd, fsub or fcmp differ from the Era functions of version 3`, [d.differCount, d.differ], [0, []]);
  r.atLeast(`${E}: pairs also checked against the host's IEEE 754 doubles (both normal)`, d.host, MIN_PAIRS - 20);
  r.equal(`${E}: pairs where the built-ins differ from the host's doubles (a + b, max(0, a - b), the order)`, d.hostDiffer, []);
  r.below(`${E}: the built-ins' fuel on the pairs, under the Era functions'`, d.fuel4, d.fuel3);
  // (c) chains of version 3 and 4
  const c = x.chains, ok = [0, 0];
  r.ok(`${E}: a genesis of chain version 3 seeding an Era 4 program is refused, one of version 4 is accepted`, c.seedV3 !== 'accepted' && c.seedV4 === 'accepted', short([c.seedV3, c.seedV4]));
  r.equal(`${E}: chain version 3 (Era versions [2, 3]): the Era 4 install refused 306, its three calls refused 304, the Era 3 and Era 2 programs installed and called ok`,
    [c.v3.era, c.v3.eras, c.v3.installs, c.v3.calls.map((q) => q.slice(0, 2))], [3, [2, 3], [[ENDING.refused, CHAIN_REASON.eraUnknown], ok, ok], [...Array(3).fill([ENDING.refused, CHAIN_REASON.noName]), ok, ok]]);
  r.equal(`${E}: chain version 4 (Era versions [2, 3, 4]): the three installs ok, the three sums of the Era 4 program and the Era 3 and Era 2 calls ok`,
    [c.v4.era, c.v4.eras, c.v4.installs, c.v4.calls.map((q) => q.slice(0, 2))], [4, [2, 3, 4], [ok, ok, ok], Array(5).fill(ok)]);
  r.equal(`${E}: the Era 3 and Era 2 programs (a key of 2,000 characters looked up) cost the same fuel on chain version 3 and 4`, c.v4.calls.slice(3).map((q) => q[2]), c.v3.calls.slice(3).map((q) => q[2]));
  r.equal(`${E}: the three nodes of each chain agree on every block, nothing refused at the queue`, [c.v3.disagree, c.v3.refusedAtQueue, c.v4.disagree, c.v4.refusedAtQueue], [0, 0, 0, 0]);
  // the price test's rule on WORST_V4
  if (x.price) {
    const over = x.price.rows.filter((q) => !(q.ratio <= PRICE_FACTOR));
    r.equal(`${E}: the ${WORST_V4.length} WORST_V4 cases measured (fuel(), the decimals, the long keys at version 2 and 4)`, x.price.rows.map((q) => q.id), WORST_V4.map((q) => q.id));
    r.equal(`${E}: WORST_V4 cases whose time a unit of fuel is over PRICE_FACTOR (${PRICE_FACTOR}) times the ordinary one`, over.map((q) => [q.id, +q.ratio.toFixed(2)]), []);
  } else r.ok(`${E}: the WORST_V4 price measured`, false, 'no price');
  if (node) {
    r.equal(`${E}: the fuel() reads, endings, fuel and digests of every budget = Node's`, stable(x.reads), stable(node.reads));
    r.equal(`${E}: the decimals' digests of every batch (Era 3 functions and built-ins) and their fuel = Node's`, [x.decimals.digests, x.decimals.fuel3, x.decimals.fuel4], [node.decimals.digests, node.decimals.fuel3, node.decimals.fuel4]);
    r.equal(`${E}: the chains' receipts (ending, reason, fuel) and heads = Node's`, stable(x.chains), stable(node.chains));
  }
}
