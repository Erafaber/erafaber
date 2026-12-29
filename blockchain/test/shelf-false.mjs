// False copies of the World where nobody can contest them (blockchain/CONTRACT.md, "Row 12c2", "What it does not close"; "Row 12c5a"): the cases of shelf-false.test.js, each a job of its own on a thread (job-pool.mjs). Every one is played on the
// shelf that only counts marks (`counts`), which takes the copy and gives the lands to its maker, and on the relay's, which runs the blocks (`runs`). The copies stand on the World's true blocks, with one lie at the end (keepers-liars.js falseRow).
import { Sim, told } from './keepers-sim.js';
import './shelf-sim.js';
import { falseRow } from './keepers-liars.js';
import { person } from './keepers-bench.js';
import { serveJobs } from './job-pool.mjs';

const secondOf = (S) => Math.round((S.now - S.W.genesis.t0) / 1000);
async function begin(name, shelf, n, lands = n) {
  const S = await new Sim({ every: 7000, guard: { still: 1e9 }, seed: 'false ' + name, shelf }).found(lands), kept = new Map();
  const H = { S, close: (...who) => { for (const i of who) kept.set(i, S.leave(i).storage); }, open: async (...who) => { for (const i of who) await S.join(i, { storage: kept.get(i) }); }, to: (second) => S.run((second - secondOf(S)) * 1000) };
  for (let i = 0; i < n; i++) await S.join(i);
  return H;
}
/** Gives such a copy in the first second it can be, for `most` seconds, looked at every `step`. */
async function given(S, who, how, most = 300, step = 1) { for (let k = 0; k < most; k += step) { const c = await falseRow(S, who, how); if (c !== null) { const r = await S.shelf.give(c, 'a liar'); return { c, second: secondOf(S), why: r.why }; } await S.run(1000 * step); } return { c: null, why: 'never' }; }
/** What came of it: whose World each land is in, who was moved by the lie, and what the relay said of the block it refused. */
async function out(H, g, more = {}) {
  const { S } = H, xs = [...S.live.values()].filter((x) => !x.liar), lie = (x) => g.c !== null && x.node.hashAt(g.c.height) === g.c.hash;
  return { false: xs.map(lie), holds: xs.map((x) => x.node.last.holders.includes(x.pub)), line: S.shelf.line.some((e) => e.hash === g.c?.hash), moved: S.guard.falsely, one: S.one(xs), refusal: S.shelf.desk?.lastRefusal?.why ?? null, turn: g.c?.turn, why: g.why, wrong: S.wrong, ...more };
}
const CASES = {
  // all have closed their pages; `keys` people without a land are there, one writes on (a block in 25 s, as anybody may who holds no land) and puts the lie, marked by all
  night: async ({ keys = 1, lie, shelf }) => {
    const H = await begin(['night', keys, lie].join(' '), shelf, 2), { S } = H, who = await Promise.all(Array.from({ length: keys }, (_, i) => person(300 + i))); await H.to(130); H.close(0, 1); await S.run(5000);
    const g = await given(S, who, { lands: who.map((p) => p.pub), lie }, 2400, 60); await S.run(20000); await H.open(0); await S.run(60000); await H.open(1); await S.run(120000); return out(H, g);
  },
  // the relay was away for all for five minutes; in the second it is over, before anybody lives again
  outage: async ({ lie, shelf }) => {
    const H = await begin('outage ' + lie, shelf, 3), { S } = H, who = [await person(77)]; await H.to(200); S.shelf.away = new Set(['all']); S.cut([[], [0], [1], [2]]); await H.to(500); S.shelf.away = new Set(); S.heal();
    const g = await given(S, who, { lands: [who[0].pub], lie }, 5); await S.run(200000); return out(H, g);
  },
  // a land cut off from the others, who put copies its chain does not hold; they close, and at once, while it does not hold the last copy, another land that nobody saw there puts a lie on it (out of its turn: the lie is not the only one)
  cut: async ({ lie, shelf }) => {
    const H = await begin('cut ' + lie, shelf, 3, 4), { S } = H, who = [S.W.people[3]]; await H.to(100); S.cut([[0], [1, 2]]); await H.to(130); H.close(1, 2);
    const g = await given(S, who, { lands: [who[0].pub], lie }); await S.run(200000); S.heal(); await H.open(1, 2); await S.run(60000); return out(H, g);
  },
  // a lying land, in a term of its own that goes on after a pause, writes as slowly as nobody takes over from: its next point is minutes away for the others, and it puts one of its own at once
  slow: async ({ lie, n = 4, shelf }) => {
    const H = await begin(['slow', n, lie].join(' '), shelf, n), { S } = H, L = S.live.get(n - 1), { node } = L, author = node.author.bind(node); let last = 0, pause = false, first = null;
    node.author = async (o) => {
      const f = node.last, mine = f.author === L.pub && node.waitOf(L.pub) === 1; if (secondOf(S) < 100) return author(o); if (pause || (mine && S.now - last < 2990)) return { ok: false, why: 'slow' };
      const r = await author({ ...o, at: mine ? f.at + 1 : o.at }); if (r.ok) { last = S.now; if (!mine) first ??= r.height; } return r;
    };
    L.liar = true; const others = Array.from({ length: n - 1 }, (_, i) => i); while (first === null || node.head.height < first + 2) await S.run(200);
    pause = true; H.close(...others); await S.run(100000); pause = false; await H.open(...others); await S.run(20000);
    const g = await given(S, [S.W.people[n - 1]], { lands: [L.pub], lie }), late = secondOf(S) - node.last.at; await S.run(200000); S.leave(n - 1); await S.run(120000); return out(H, g, { late });
  },
};
serveJobs(({ name, ...more }) => CASES[name](more));
