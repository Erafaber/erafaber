// The checks of scenarios/chain-box.mjs part 10 (delivery `chain-box-paths`) on what lib/chain-paths-probe.mjs gives,
// the same for every engine; node: Node's run to agree with (null in Node, where the answers are also checked against
// the grids themselves). Node only, never served.
import { pathCases, pathValid, GENERATED, LINES } from './chain-paths-probe.mjs';

/** The largest unit of a path's points the contract states (delivery chain-game-work, A1: was 1,048,576). */
const LARGEST_UNIT = 65536;

const MIN_VALIDATED = 15;     // generated grids whose unsmoothed path is checked cell by cell (and its cost, when found)
const short = (x) => { const s = JSON.stringify(x); return s && s.length > 400 ? s.slice(0, 397) + '...' : s; };
const cellsOf = (pts, U) => { const out = []; for (let i = 0; i < pts.length; i += 2) out.push([Math.floor(pts[i] / U), Math.floor(pts[i + 1] / U)]); return out; };

export function pathsChecks(r, E, x, node, { ENDING, REASON, REASON_V2, CHAIN_REASON, PRICES_V3, WORST_V3 }) {
  const cases = pathCases();
  r.equal(`${E}: path cases run (${GENERATED} of them generated grids)`, x.cases.length, cases.length);
  const twice = x.cases.filter((c) => JSON.stringify(c.runs[0]) !== JSON.stringify(c.runs[1])).map((c) => c.id);
  r.ok(`${E}: every path case run again gives the same ending, reason, fuel, memory, result and digest`, twice.length === 0, short(twice));
  if (node) {
    const differ = x.cases.filter((c, i) => !node.cases[i] || JSON.stringify(c.runs[0]) !== JSON.stringify(node.cases[i].runs[0])).map((c) => c.id);
    r.ok(`${E}: every path case (an unreachable goal, a maze, a gate, the line, cuts, out of fuel, ${GENERATED} generated grids) = Node's: the same path, cells expanded, found, cut, fuel, memory and digest`, differ.length === 0 && x.cases.length === node.cases.length, short(differ));
    r.equal(`${E}: earlier versions and the built-in's name = Node's`, x.versions, node.versions);
    r.equal(`${E}: the chains of version 2 and 3 (receipts, fuel, heads) = Node's`, x.chain, node.chain);
  } else {
    const ans = (i) => { const run = x.cases[i].runs[0]; return run.ending === ENDING.ok ? JSON.parse(run.result) : null; };
    const by = (kind) => cases.map((c, i) => [c, i]).filter(([c]) => c.kind === kind);
    // the unreachable goal: every cell of the 96 x 96 window but the ring and what it holds expanded, the path to the nearest
    for (const [c, i] of by('unreachable')) {
      const a = ans(i), last = a && cellsOf(a.pts.slice(-2), c.a.unit)[0];
      r.ok(`Node: "${c.id}": not found, not cut, ${96 * 96 - 25} cells expanded (all but the ring of 16 and its 9), the path to a nearest cell`,
        a && !a.found && !a.cut && a.exp === 96 * 96 - 25 && [[80, 77], [77, 80], [83, 80], [80, 83]].some((p) => p[0] === last[0] && p[1] === last[1]), short(a && { found: a.found, cut: a.cut, exp: a.exp, last }));
    }
    const mz = by('maze').map(([c, i]) => [c, ans(i)]);
    r.ok('Node: the maze: found, a path of at least 2,000 waypoints as it is, the same with weight 0, fewer once smoothed', mz.every(([, a]) => a && a.found && !a.cut) && mz[0][1].pts.length >= 4000 && mz[2][1].pts.length === mz[0][1].pts.length && mz[1][1].pts.length < mz[0][1].pts.length / 10,
      short(mz.map(([c, a]) => [c.id, a && [a.found, a.cut, a.exp, a.pts.length / 2]])));
    const [gp, gs] = by('gate').map(([c, i]) => [c, ans(i)]);
    const through = (g, cell) => !!g[1] && cellsOf(g[1].pts, g[0].a.unit).some((p) => p[0] === cell[0] && p[1] === cell[1]);
    r.ok('Node: the gate of land 3: its walker goes through it (16, 8), another goes round by the gap (16, 0) and expands more cells', gp[1] && gs[1] && gp[1].found && gs[1].found && through(gp, [16, 8]) && !through(gs, [16, 8]) && through(gs, [16, 0]) && gs[1].exp > gp[1].exp,
      short([gp[1] && [gp[1].exp, gp[1].pts.length], gs[1] && [gs[1].exp, gs[1].pts.length]]));
    const [lc, li] = by('line')[0], la = ans(li);
    r.ok('Node: the open field: the straight line holds (line true, nothing expanded, the waypoint `to`)', la && la.line && la.found && la.exp === 0 && JSON.stringify(la.pts) === JSON.stringify(lc.a.to), short(la));
    const ma = ans(by('max')[0][1]);
    r.ok('Node: cut at its most cells: cut, 10 expanded, not found', ma && ma.cut && ma.exp === 10 && !ma.found, short(ma && [ma.cut, ma.exp, ma.found]));
    const [oc, oi] = by('own')[0], oa = ans(oi);
    r.ok(`Node: cut at its own fuel: cut, at most the fixed price ${PRICES_V3.path} + ${oc.a.fuel} spent, cells expanded and the path so far`, oa && oa.cut && oa.fuel <= PRICES_V3.path + oc.a.fuel && oa.exp > 0 && oa.pts.length >= 2, short(oa && [oa.cut, oa.fuel, oa.exp, oa.pts.length]));
    const [fc, fi] = by('outOfFuel')[0], fr = x.cases[fi].runs[0];
    r.equal('Node: the run out of fuel in the middle of a search: [ending, fuel, result]', [fr.ending, fr.fuel, fr.result], [ENDING.outOfFuel, fc.fuel, '']);
    // the generated grids: every run ok; each unsmoothed path a walk of the window (and the least cost when found)
    const gen = by('generated');
    const notOk = gen.filter(([, i]) => x.cases[i].runs[0].ending !== ENDING.ok).map(([c]) => c.id);
    r.ok(`Node: every generated grid's search ends ok`, notOk.length === 0, short(notOk));
    let validated = 0, costChecked = 0;
    const wrong = [];
    for (const [c, i] of gen) {
      const a = ans(i);
      if (!a || c.a.smooth || a.line) continue;
      validated++;
      if (a.found && (c.a.cost || [0, 0, 1000])[2] <= 1000) costChecked++;
      const why = pathValid(c, a);
      if (why) wrong.push(c.id + ': ' + why);
    }
    r.atLeast('Node: generated grids whose path is checked cell by cell against the grid (neighbours, walkable, no corner cut, the goal, unreachable only when it is)', validated, MIN_VALIDATED);
    r.equal('Node: generated paths that are not a walk of the window, or found at more than the least cost', wrong, []);
    r.metric('nodePathsGenerated', { validated, costChecked, found: gen.filter(([, i]) => ans(i) && ans(i).found).length, cut: gen.filter(([, i]) => ans(i) && ans(i).cut).length, line: gen.filter(([, i]) => ans(i) && ans(i).line).length });
    // earlier versions
    const v = x.versions;
    r.equal(`Node: a program naming path compiled in Era versions 1 and 2 is refused (${REASON.unknownName}); in version 3 it compiles`, [v.v1, v.v2, v.v3[0]], [[false, REASON.unknownName], [false, REASON.unknownName], true]);
    r.equal(`Node: a program compiled in version 3 run as version 2 is refused (${REASON_V2.versionUnknown})`, v.v3AsV2, [ENDING.refused, REASON_V2.versionUnknown]);
    r.equal('Node: in version 2 path stays a name a program may take for its own function (result 5)', v.ownName.slice(0, 2), [ENDING.ok, '5']);
    const ch = x.chain;
    r.ok('Node: a genesis of chain version 2 seeding a program of Era version 3 is refused', ch.seedV2 !== 'accepted', ch.seedV2);
    r.equal(`Node: chain version 2: Era versions [2]; installing an Era 3 program refused ${CHAIN_REASON.eraUnknown}, an Era 2 one ok; calls of it refused ${CHAIN_REASON.noName} (not installed), the Era 2 program ok`,
      [ch.v2.eras, ch.v2.installs, ch.v2.calls.map((c) => c.slice(0, 2))], [[2], [[ENDING.refused, CHAIN_REASON.eraUnknown], [0, 0]], [[ENDING.refused, CHAIN_REASON.noName], [ENDING.refused, CHAIN_REASON.noName], [ENDING.refused, CHAIN_REASON.noName], [0, 0]]]);
    r.equal('Node: chain version 3 (Era versions [2, 3]): both installs ok, three searches and the Era 2 program ok', [ch.v3.era, ch.v3.eras, ch.v3.installs, ch.v3.calls.map((c) => c.slice(0, 2))], [3, [2, 3], [[0, 0], [0, 0]], [[0, 0], [0, 0], [0, 0], [0, 0]]]);
    r.equal('Node: the Era 2 program costs the same fuel on chain version 2 and 3', ch.v3.calls[3][2], ch.v2.calls[3][2]);
  }
  for (const k of ['v2', 'v3']) r.ok(`${E}: chain version ${k.slice(1)}: three nodes agree on every block, no order refused at the queue`, x.chain[k] && x.chain[k].disagree === 0 && x.chain[k].refusedAtQueue === 0, short(x.chain[k]));
  // the line of sight, exact (delivery chain-game-work, A1): lines past cell corners by d = 0, ±1, ±2 at the largest unit
  const L = x.lines;
  if (!L) r.ok(`${E}: the line of sight's cases ran`, false, 'no lines');
  else {
    r.equal(`${E}: the largest unit of a path's points (LIMITS_V3.unit, every product of a line below 2^52)`, L.unit, LARGEST_UNIT);
    r.equal(`${E}: line-of-sight questions at the largest unit (${LINES} lines past a corner, each open and with either cell beside the corner blocked)`, L.rows.length, 3 * LINES);
    const wrong = L.rows.filter((w) => w.run.ending !== ENDING.ok || JSON.parse(w.run.result).line !== w.expect).map((w) => w.id + ': ' + (w.run.ending === ENDING.ok ? 'line ' + JSON.parse(w.run.result).line : 'ending ' + w.run.ending + ' ' + w.run.text));
    r.ok(`${E}: every line of sight near a cell corner at the largest unit ends ok and holds exactly when the exact (BigInt) reference says so`, wrong.length === 0, short(wrong));
    const sides = new Map();
    for (const w of L.rows.filter((q) => q.blocked)) { const k = w.id.split(' blocked')[0]; sides.set(k, [...(sides.get(k) || []), w]); }
    const notSharp = [...sides].filter(([, ws]) => ws.filter((w) => w.touched).length !== (ws[0].d === 0 ? 2 : 1)).map(([k]) => k);
    r.ok(`${E}: the lines are sharp: through a corner (d 0) the reference touches both cells beside it, past it by 1 or 2 exactly one`, notSharp.length === 0 && sides.size === LINES, short(notSharp));
    r.ok(`${E}: a question at the largest unit + 1 is refused (${L.over.text})`, L.over.ending !== ENDING.ok && /unit/.test(L.over.text), short(L.over));
    if (node) r.ok(`${E}: every line-of-sight answer and its fuel, memory and digest = Node's, and the refusal above the largest unit`, JSON.stringify(L) === JSON.stringify(node.lines), short(L.rows.filter((w, i) => !node.lines || JSON.stringify(w) !== JSON.stringify(node.lines.rows[i])).map((w) => w.id)));
  }
  // the price: the price test's rule on the path search's adversarial grids
  const p = x.price;
  if (!p) { r.ok(`${E}: the path search's price was measured`, false, 'no price'); return; }
  r.equal(`${E}: the path search's adversarial price cases measured (WORST_V3)`, p.rows.map((w) => w.id), WORST_V3.map((w) => w.id));
  for (const w of ['walled off', 'maze', '262,144']) r.ok(`${E}: among them "${w}"`, p.rows.some((x2) => x2.of === 'PATH' && x2.id.includes(w)));
  const worst = p.rows.reduce((a, b) => (b.ratio > a.ratio ? b : a), p.rows[0]);
  const over = p.rows.filter((w) => !(w.ratio <= p.factor)).map((w) => `${w.id}: ${w.ratio.toFixed(2)}`);
  r.ok(`${E}: the worst time a unit of fuel of the path search within PRICE_FACTOR ${p.factor} of the ordinary time a unit (worst "${worst.id}" ${worst.ratio.toFixed(2)} times)`, over.length === 0 && p.ordinary > 0, short(over));
  r.metric(`${E.split(' ')[0].toLowerCase()}PathPrice`, { ordinaryNs: +p.ordinary.toFixed(2), worst: worst.id, worstRatio: +worst.ratio.toFixed(2), ratios: p.rows.map((w) => +w.ratio.toFixed(2)), ms: p.ms });
}
