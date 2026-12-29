// Runs of the World that stopped it, parted it or undid too much of it under one rule or another before it was as it is (blockchain/CONTRACT.md, "Row 12c2"; the small model of NOTES.md): the cases of keepers-holes.test.js, each a job
// of its own on a thread (job-pool.mjs). At every second the guard of keepers-sim.js looks at what must hold: one chain within two minutes, 240 blocks lost at most, 120 above the last copy read, never stopped.
import { Sim, told, world } from './keepers-sim.js';
import './shelf-sim.js';
import { Gang, blockLine, falseCopy, giveFalse, say } from './keepers-liars.js';
import { forged, order, person, quickCrypto } from './keepers-bench.js';
import { canon } from '../src/canon.js';
import { blockHash, readBlock } from '../src/chain.js';
import { hash } from '../src/crypto.js';
import { Node } from '../src/node.js';
import { serveJobs } from './job-pool.mjs';

/** The shelf of the case being run: 'runs' the blocks (blockchain/relay/) or only 'counts' marks. */
let kind = 'runs';
const secondOf = (S) => Math.round((S.now - S.W.genesis.t0) / 1000), to = (S, second) => S.run((second - secondOf(S)) * 1000);
/** `n` lands, all in from the first second on (or `there`), and what happens to them: [second, fn] in order; until: the last second. out: what is told of it at the end. */
async function lives(name, n, happens, until, { there = Array.from({ length: n }, (_, i) => i), still, ...opts } = {}, out = async () => ({})) {
  const S = await new Sim({ every: 7000, guard: still === undefined ? true : { still }, seed: 'hole ' + name, shelf: kind, ...opts }).found(n), kept = new Map(), H = { S, close: (...who) => { for (const i of who) kept.set(i, S.leave(i).storage); }, kept, open: async (...who) => { for (const i of who) await S.join(i, { storage: kept.get(i) }); } };
  await H.open(...there); for (const [second, fn] of happens(H)) { await to(S, second); await fn(); }
  await to(S, until); const xs = [...S.live.values()];
  return { heads: S.heads().map((h) => h.height), line: S.shelf.line.map((e) => e.height), one: xs.length === 0 || S.one(), phases: xs.map((x) => x.keeper.info.phase), undone: Math.max(0, ...xs.map((x) => told(x, 'branch').reduce((a, e) => Math.max(a, e.blocks), 0))), why: S.shelf.log.map((l) => l.why), worst: S.guard.worst, wrong: S.wrong, ...await out(H) };
}
const away = (H, ...who) => { H.S.shelf.away = new Set(who); };
/** The relay carries the link and the shelf alike: for these lands it is away, each alone. */
const relay = (H, rest, ...who) => { away(H, ...who); if (who.length === 0) H.S.heal(); else H.S.cut([rest, ...who.map((i) => [i])]); };

const claim = { entry: 'claim', input: '0', kind: 'call', program: 'chain.register' };
/**
 * A land comes back after ten minutes while one that lies keeps it: what it holds of the World follows the land's old head no more (the one honest land there opened its page anew and holds the blocks from a copy on), and the liar has
 * a branch of its own that does. how: 'nothing', 'unasked' (a block of it every 2.5 s, not asked for), 'asked' (it says that head, and answers each question with one block of it after 2.4 s) or 'prompt' (at once). {live: seconds until it lives, or null}.
 */
async function fed(how) {
  const S = await world(2, { every: 8000, lands: 3, seed: 'fed' }), G = await Gang.make(S, [2], { alive: true }); await S.run(130000); const gone = S.leave(1), h0 = gone.node.head.height, Z = S.W.people[2]; await S.run(600000);
  const zn = await Node.create({ crypto: quickCrypto, genesis: S.W.genesis, signer: Z }); for (let h = 1; h <= h0; h++) await zn.receive(await G.node.block(h));
  S.leave(0); await S.join(0, { fresh: true }); await S.run(40000);
  const x = await S.join(1, { storage: gone.storage }), from = S.now, own = async () => { const prev = zn.last, r = await zn.author({ at: prev.at + zn.waitOf(Z.pub) }); return { line: blockLine(r, prev.hash, Z.pub, zn.last.at), text: r.text }; };
  if (how === 'unasked') { const feed = async () => { const b = await own(); S.send(2, x.pub, say('block', b.line, b.text)); S.clock.add(feed, 2500); }; S.clock.add(feed, 500); }
  if (how === 'asked' || how === 'prompt') {
    for (let k = 0; k < 520; k++) await own(); const head = () => ({ at: zn.last.at, hash: zn.last.hash, height: zn.last.height }), hello = () => { S.send(2, x.pub, say('head', head())); S.clock.add(hello, 2000); }; hello();
    G.asked = (i, who, kind, rest) => { if (kind !== 'ask' || who !== x.pub) return; const { id, from: list } = JSON.parse(rest[0]), at = list.find(([h, y]) => zn.hashAt(h) === y); if (at === undefined || at[0] >= zn.last.height) return;
      S.clock.add(async () => S.send(2, x.pub, say('page', { after: at[0], head: head(), id, last: [at[0] + 1, zn.hashAt(at[0] + 1)], marks: [], more: true }, await zn.block(at[0] + 1))), how === 'asked' ? 2400 : 1); };
  }
  const took = await S.until(() => x.keeper.info.phase === 'live', 300000); void from; return { live: took < 0 ? null : took / 1000, moved: told(x, 'missed').length, one: S.one([x, S.live.get(0)]) };
}

const CASES = {
  // 1. land 0 plays all along; land 1 closes its page at 50 s; land 2 opens at 140 s and closes at 170 s: no land that marked a point needs another's mark for the World to go on
  closings: () => lives('closings', 3, (H) => [[50, () => H.close(1)], [140, () => H.open(2)], [170, () => H.close(2)]], 900, { there: [0, 1] }),
  // 2. the relay away for three lands from 15 s for 200 s, each writing alone; there again for land 0 at 215 s, for the others at 235 s: nobody changes the World over and over
  swapping: () => lives('swapping', 3, (H) => [[15, () => relay(H, [], 0, 1, 2)], [215, () => relay(H, [0], 1, 2)], [235, () => relay(H, [])]], 1100, {}, ({ S }) => ({ moved: [0, 1, 2].map((i) => S.live.get(i).keeper.stats.moved) })),
  // 3. two lands and one cut apart at 100 s with the shelf away for all, each side to the limit; the shelf comes back for the one first, the link at 310 s, and the other two find it one after the other
  branches: () => lives('branches', 3, (H) => [[20, () => away(H, 'all')], [100, () => H.S.cut([[0, 1], [2]])], [280, () => away(H, 0, 1)], [310, () => { away(H, 1); H.S.heal(); }], [345, () => away(H)]], 1500),
  // 4. the loss is bounded: 0 and 1 cut from 2, 3 and 4; the shelf there for the ones, then for the others
  most: () => lives('most', 5, (H) => [[20, () => { H.S.cut([[0, 1], [2, 3, 4]]); away(H, 2, 3, 4); }], [150, () => away(H, 0, 1, 2, 3, 4)], [155, () => away(H, 0, 1)], [600, () => { away(H); H.S.heal(); }]], 1000),
  // 5. a true copy put again, with a mark that came later: it takes nothing back
  again: () => lives('again', 3, (H) => [[125, async () => { H.copy = await H.S.live.get(0).node.copy(60); }], [150, () => H.close(2)], [200, () => H.close(0, 1)], [300, async () => { const was = H.S.shelf.line.map((e) => e.hash); H.said = await H.S.shelf.give(H.copy, 'anybody'); H.same = JSON.stringify(H.S.shelf.line.map((e) => e.hash)) === JSON.stringify(was); }], [400, () => H.open(2)], [500, () => H.open(0)]], 900, {}, ({ said, same }) => ({ said: said.why, same })),
  // 7. an old line, given in half of the readings all along: a number lower than one read is not looked at
  old: () => lives('old', 3, (H) => [[30, () => { H.S.shelf.old = 0.5; }], [300, () => H.close(1)], [420, () => H.open(1)]], 900),
  // the shelf slow, and losing one answer of three after it took the copy
  lossy: () => lives('lossy', 4, (H) => [[30, () => { H.S.shelf.lose = 0.35; H.S.shelf.delay = [500, 6000]; }], [200, () => H.close(1, 2)], [390, () => H.open(1)], [460, () => H.open(2)]], 1000),
  // 8. a false copy each time one can be put, in the first second it can, by a key without a land, for five minutes: the four who live never leave their World
  slowLiar: () => lives('slow liar', 4, (H) => { H.lies = []; return [[70, async () => { H.thief = await person(77); }], ...Array.from({ length: 300 }, (_, k) => [71 + k, async () => { const c = H.S.shelf.lies.has(H.S.shelf.line[0].hash) ? null : await falseCopy(H.S, [H.thief]); if (c !== null) H.lies.push((await H.S.shelf.give(c, 'thief')).why); }])]; }, 700, {}, ({ S, lies }) => ({ gone: !S.shelf.line.some((e) => S.shelf.lies.has(e.hash)), lies, missed: [...S.live.values()].reduce((n, x) => n + told(x, 'missed').length, 0), open: S.guard.open })),
  // everybody away for ten minutes and back: a key without a land puts several copies one on the other in one instant, with the seconds nobody used
  stacked: ({ copies, n, up }) => lives(['stacked', copies, n, up].join(' '), n, (H) => { const all = Array.from({ length: n }, (_, i) => i); return [[207, () => H.close(...all)], [807, () => H.open(...all)], [835, async () => { H.was = H.S.live.get(0).node.head; H.what = giveFalse(H.S, [await person(77)], { copies, lands: [(await person(77)).pub], up }); }]]; }, 1300, {},
    ({ S, was, what }) => ({ holds: [...S.live.values()].every((x) => x.node.hashAt(was.height) === was.hash && x.node.last.holders.includes(x.pub)), missed: [...S.live.values()].reduce((k, x) => k + told(x, 'missed').length, 0), open: S.guard.open, said: what.all })),
  // the lands away, and two without one: the one that writes never marks a block and never puts a copy. (its blocks are no honest land's, so the guard does not count them as the World going on)
  unmarked: () => lives('unmarked 8', 2, (H) => [[3, async () => { const { S } = H, give = S.shelf.give.bind(S.shelf); S.shelf.give = (c, by) => (by === 31 ? Promise.resolve(null) : give(c, by)); H.x = await S.join(30, { who: await person(382) }); H.x.quiet = true; const m = await S.join(31, { who: await person(381) }); m.quiet = true; m.liar = true; m.node.mark = async () => null; H.m = m; }],
    [4000, async () => { H.at = [H.x.node.head.height, H.S.shelf.line[0].height]; H.by = (await H.S.blocks(H.x)).filter((b) => b.height % 60 === 0).map((b) => b.author === H.m.pub); H.said = await H.x.keeper.order(claim); }]], 4300, { orders: false, still: 1e9, there: [] }, ({ S, at, by, said, x }) => ({ at, by, claimed: said.ok && x.node.last.holders.includes(x.pub), one: true })),
  // the founder begins, the shelf goes away at once, it writes up to the limit; its page is opened again and the shelf answers
  begun: () => lives('begun', 0, (H) => [[3, async () => { H.S.W.first = []; await H.S.join(9, { who: H.S.W.founder }); }], [30, () => away(H, 'all')], [140, async () => { const { storage } = H.S.leave(9); await H.S.join(9, { storage, who: H.S.W.founder }); }], [160, () => away(H)]], 500, { boot: true, orders: false }),
  // keys without a land that name themselves holders in false copies and sign blocks a thousand seconds ahead while one is the last: no land takes its clock for wrong by them, and the World goes on at its pace
  votes: () => lives('votes', 3, (H) => [[5, async () => { H.S.shelf.delay = [1500, 3000]; H.who = []; for (let i = 0; i < 5; i++) { const p = await person(800 + i); H.who.push(p); H.S.liars.set(100 + i, { i: 100 + i, keeper: { take: () => '' }, pub: p.pub }); } }],
    ...Array.from({ length: 300 }, (_, k) => [100 + k, async () => {
      const { S, who } = H, second = secondOf(S), text = await S.live.get(0).node.block(S.live.get(0).node.head.height); if (!S.shelf.lies.has(S.shelf.line[0].hash)) { const c = await falseCopy(S, who, { lands: who.map((p) => p.pub) }); if (c !== null && (await S.shelf.give(c, 'keys')).took) H.took = (H.took ?? 0) + 1; }
      for (const [i, p] of who.entries()) { const t = await forged(text, (b) => ({ at: second + 1000, height: b.height + 1, orders: [], receipts: [] }), p), b = readBlock(t, 9).block; S.send(100 + i, null, say('block', { at: b.at, by: p.pub, hash: blockHash(b), height: b.height, prev: b.prev }, t)); }
    }]), [420, () => { H.at = H.S.live.get(0).node.head.height; }]], 600, {}, ({ S, at, took }) => ({ clock: [...S.live.values()].map((x) => told(x, 'clock').length + Math.abs(x.keeper.info.clockWrong)), grew: S.live.get(0).node.head.height - at, took })),
  fed: ({ how }) => fed(how),
  // one land writes one term of its own as slowly as nobody takes over from, each block of the second after its last, so that the chain's seconds fall two minutes behind, and closes its page; two minutes later a false copy of a key without
  // a land: nobody's clock is said to be wrong, the World is at its pace from the next writer on, and nobody who lives is moved
  slowTerm: ({ n }) => lives('slow term ' + n, n, (H) => [[300, () => { H.end = null; H.first = null; const L = H.S.live.get(n - 1), { node } = L, author = node.author.bind(node); let last = 0;
    node.author = async (o) => { const f = node.last, mine = f.author === L.pub && node.waitOf(L.pub) === 1; if (H.end !== null || (H.first === null && f.author === L.pub)) return author(o); if (mine && H.S.now - last < 2990) return { ok: false, why: 'slow' }; const r = await author({ ...o, at: mine ? f.at + 1 : o.at }); if (r.ok) { last = H.S.now; H.first ??= r.height; } return r; }; }],
    ...Array.from({ length: 1000 }, (_, k) => [301 + k, async () => { const { S } = H, f = S.live.get(0).node.last, at = secondOf(S);
      if (H.end === null) { if (H.first !== null && f.height > H.first + 30 && f.author !== S.W.pub(n - 1)) { H.end = { at, height: f.height, late: at - H.before }; H.close(n - 1); } else H.before = f.at; } else if (at === H.end.at + 120) { H.grew = f.height - H.end.height; H.what = giveFalse(S, [await person(77)], { lands: [(await person(77)).pub] }); } }])], 1700, {},
    ({ S, end, first, grew, what }) => ({ clock: [...S.live.values()].map((x) => told(x, 'clock').length), end, first, grew, holds: [...S.live.values()].every((x) => x.node.last.holders.includes(x.pub)), missed: [...S.live.values()].reduce((k, x) => k + told(x, 'missed').length, 0), said: what?.why })),
  // two of four close, and at once a false copy, in which nobody but the thief holds a land: gone within two minutes, and it moves nobody who lives
  closed: ({ none }) => lives('closed ' + none, 4, (H) => [[70, async () => { H.thief = await person(77); }], [125, () => { H.close(2, 3); H.what = giveFalse(H.S, [H.thief], { lands: none ? null : [H.thief.pub] }); }], [420, () => H.open(2, 3)]], 600, {}, ({ S, what }) => ({ gone: S.shelf.log.find((l) => l.why === 'contests')?.when / 1000 - S.shelf.log.find((l) => l.by === 'a liar')?.when / 1000, missed: [0, 1].reduce((n, i) => n + told(S.live.get(i), 'missed').length, 0), said: what.why })),
  // who opens its page while a false copy is the last takes it (it is told by whom it is vouched), and is back in the World within two minutes of its going
  opened: () => lives('opened', 3, (H) => [[70, async () => { H.thief = await person(77); }], [90, () => H.close(2)], [118, () => { away(H, 0, 1); giveFalse(H.S, [H.thief]); }], [126, () => H.open(2)], [160, () => { H.took = H.S.shelf.lies.has(H.S.live.get(2).node.hashAt(120) ?? ''); away(H); }]], 500, {}, ({ S, took }) => ({ back: told(S.live.get(2), 'missed')[1]?.when / 1000, gone: S.shelf.log.find((l) => l.why === 'contests')?.when / 1000, missed: [0, 1, 2].map((i) => told(S.live.get(i), 'missed').length), took })),
  // "What it does not close": all have closed, and any key puts what it likes; whoever comes takes it
  alone: () => lives('alone', 2, (H) => [[130, () => H.close(0, 1)], [140, async () => { H.thief = await person(77); H.what = giveFalse(H.S, [H.thief], { lands: [H.thief.pub] }); }], [300, () => H.open(0)]], 500, {}, ({ S, what }) => ({ open: S.guard.open, said: what.why, text: told(S.live.get(0), 'missed')[0]?.text, gone: told(S.live.get(0), 'missed')[0]?.gone })),
  // the shelf emptied at 600 s, with the founder away: those who live see it at their next reading, stop and wait; the founder, whose chain is above the first point, puts nothing by itself
  emptied: () => lives('emptied', 3, (H) => [[300, () => H.S.shelf.empty()], [700, () => { H.S.orders = false; return H.S.join(9, { who: H.S.W.founder }); }]], 900, { still: 1e9 }, ({ S }) => ({ told: [0, 1, 2, 9].map((i) => told(S.live.get(i), 'waiting').at(-1)?.text) })),
  // one plays alone for twenty minutes and closes; another holder comes a while after, then the first again
  evening: () => lives('evening', 2, (H) => [[1245, () => H.close(0)], [1500, () => H.open(1)], [2000, () => H.open(0)]], 2600, { there: [0] }),
  // two who alternate every three minutes, the one closing ten seconds after the other came, or before
  alternate: ({ gap }) => lives('alternate ' + gap, 2, (H) => Array.from({ length: 9 }, (_, k) => [180 * (k + 1), k % 2 === 0 ? 1 : 0]).flatMap(([t, i]) => (gap ? [[t - 10, () => H.close(1 - i)], [t, () => H.open(i)]] : [[t, () => H.open(i)], [t + 10, () => H.close(1 - i)]])), 1900, { there: [0] }),
  // the relay away for all for five minutes
  outage: () => lives('outage', 3, (H) => [[200, () => relay(H, [], 0, 1, 2)], [500, () => relay(H, [])]], 1200, {}, ({ S }) => ({ offline: [0, 1, 2].map((i) => told(S.live.get(i), 'offline').map((e) => e.over)) })),
  // the same, and in the second it is over, before anybody lives again, any key puts what it likes ("What it does not close")
  outageLiar: () => lives('outage and a liar', 3, (H) => [[200, () => relay(H, [], 0, 1, 2)], [400, async () => { relay(H, []); H.what = giveFalse(H.S, [await person(77)]); }]], 700, {}, ({ S, what }) => ({ false: [0, 1, 2].map((i) => S.shelf.lies.has(S.live.get(i).node.hashAt(what.copy.height))), open: S.guard.open, said: what.why })),
  // all the holders leave; a visitor without a land stays, another comes and claims one
  visitor: () => lives('visitor', 3, (H) => [[30, async () => { (await H.S.join(20, { fresh: true, who: await person(60) })).quiet = true; }], [130, () => H.close(0, 1, 2)], [900, async () => { await H.S.join(21, { fresh: true, who: await person(61) }); H.S.live.get(21).quiet = true; }], [930, async () => { H.claim = await H.S.live.get(21).keeper.order({ entry: 'claim', input: '0', kind: 'call', program: 'chain.register' }); }], [1000, () => H.open(0)]], 1300, {}, ({ S, claim }) => ({ holds: claim.ok && S.live.get(0).node.last.holders.includes(S.live.get(21).pub) })),
  // five of six close at once
  mostClose: () => lives('most close', 6, (H) => [[125, () => H.close(1, 2, 3, 4, 5)]], 900),
  // one that is there and never marks, beside one that plays
  noMark: () => lives('no mark', 2, (H) => [[1, () => { H.S.live.get(1).node.mark = async () => null; }]], 900),
  // the link cut for twenty minutes between lands that all reach the shelf: one side plays alone and loses about two minutes every two minutes; one World, and no more than that is lost
  linkOnly: ({ a, b }) => lives('link only ' + a + b, a + b, (H) => [[100, () => H.S.cut([Array.from({ length: a }, (_, i) => i), Array.from({ length: b }, (_, i) => a + i)])], [1300, () => H.S.heal()]], 1500, {}, ({ S }) => ({ missed: [...S.live.values()].map((x) => told(x, 'missed').length) })),
  // the page of a land given up while it was away: it is told, and may claim again
  given: () => lives('given up', 2, (H) => [[60, () => H.close(1)], [70, async () => { H.S.live.get(0).keeper.take(H.S.W.founder.pub, 'order\n' + canon(await order(await person(900), H.S.W.gh, 1, 'out', H.S.W.pub(1)))); }], [4000, () => H.open(1)], [4030, () => { H.was = H.S.live.get(1).node.last.holders.length; return H.S.live.get(1).keeper.order({ entry: 'claim', input: '0', kind: 'call', program: 'chain.register' }); }]], 4100, {}, ({ S, was }) => ({ gone: told(S.live.get(1), 'missed')[0]?.gone, holders: [was, S.live.get(1).node.last.holders.length], text: told(S.live.get(1), 'missed')[0]?.text })),
};
serveJobs(({ name, shelf = 'runs', ...more }) => { kind = shelf; return CASES[name](more); });
