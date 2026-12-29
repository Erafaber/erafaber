// Random lives of a World (blockchain/CONTRACT.md, "Row 12c2"): lands fall, come back, are cut apart, hear badly, have wrong clocks, the shelf is away, slow, forgetful or behind, and one or two lands
// lie; what must hold is looked at every second (keepers-sim.js Guard), and when all is well again at the end. One seed is one life, the same every time it is run.
//   node blockchain/test/keepers-random.mjs [--seeds N] [--first N] [--minutes N] [--pace N] [--more | --lies] [--quiet]     over every core; says each seed that failed and why
// --pace: how much slower things happen (1: every 3 to 28 s). With 15 and some hours lands are alone, away and cut apart for longer than a branch goes back or the
// storage holds, all of them may be away, and somebody who holds no land comes and goes.
// --more: lives of another kind (coming): players who know only the genesis come in at any time, also with everybody away, and claim lands, also while the network is cut; whole groups close and others open; nobody lies.
// --lies: lives in which somebody who holds no land puts false copies at any time, several on one another where the seconds allow it, also just after all were away together.
// The shelf is the relay's, which runs the blocks (shelf-sim.js); with ERAFABER_SHELF=counts the one that only counts marks. On the first the false copies are of two kinds: made up whole, and standing on the true blocks with one lie at the end.
// keepers-random.test.js and keepers-coming.test.js run a few of them on every run of the suite.
import { SHELF, Sim, dice, turnFaults } from './keepers-sim.js';
import './shelf-sim.js';
import { Gang, claimSilence, falseRow, giveFalse, outOfTurn, poison, putCopy, undone, wrongBlock } from './keepers-liars.js';
import { isMainThread } from 'node:worker_threads';
import { THREADS, runJobs, serveJobs } from './job-pool.mjs';
import { person } from './keepers-bench.js';

/** Something happens to the shelf, or to the relay that carries the link and the shelf alike: away for some or for all, or slow, losing answers, giving an old line. ms: how long, at most. */
function shelfEvent(S, rnd, pick, names, say) {
  const some = () => names.filter(() => rnd() < 0.5), kind = pick(4), who = kind === 0 ? ['all'] : some();
  if (kind <= 1) { S.shelf.away = new Set(who); say('the shelf is away for ' + who); return; }
  if (kind === 2) { S.shelf.away = new Set(who); if (S.sides === null) S.cut([names.filter((i) => !who.includes(i)), ...who.map((i) => [i])]); say('the relay is away for ' + who); return; }
  S.shelf.delay = [20, 200 + pick(8000)]; S.shelf.lose = rnd() * 0.4; S.shelf.old = rnd() < 0.5 ? rnd() * 0.4 : 0; say('the shelf: ' + [S.shelf.delay[1], S.shelf.lose.toFixed(2), S.shelf.old.toFixed(2)]);
}
const shelfWell = (S) => { S.shelf.away.clear(); S.shelf.delay = [20, 120]; S.shelf.lose = 0; S.shelf.old = 0; };

/**
 * All is mended and everybody there. One chain, within two minutes of the first copy only one of theirs holds, and that copy within a minute; it goes on, the turns kept, no order lost without a word, none twice.
 */
async function mended(S, xs, left) {
  // a false copy that is the last is gone within two minutes, while a land lives that held one at the copy before
  S.mended = true; const faults = [], lie = () => S.shelf.line.length > 0 && S.shelf.lies.has(S.shelf.line[0].hash); if (await S.until(() => S.guard.open || !lie(), 120000) < 0) faults.push('a false copy stays the last');
  if (S.guard.open) return { faults: S.wrong, took: 0 };
  // (one chain, and the one of the last copy: while a copy nobody there holds is the last, whoever opened its page just now goes to it, and comes back within the two minutes that follow; seed 130040)
  const took = await S.until(() => S.one(xs) && xs[0].node.hashAt(S.shelf.line[0].height) === S.shelf.line[0].hash, 180000);
  if (took < 0) faults.push('no one chain: ' + xs.map((x) => x.i + ' ' + x.keeper.info.phase + ' ' + x.node.head.height + ' ' + x.node.head.hash.slice(0, 6)).join(', '));
  // (heads less than three blocks apart may still be two branches: one chain for good at the next milestone but one)
  S.orders = false; await S.until(() => xs.every((x) => x.keeper.info.waiting === 0), 60000); await S.run(60000);
  if (!S.one(xs)) faults.push('no longer one chain');
  const from = xs[0].node.head.height; await S.run(30000); if (xs[0].node.head.height < from + 2) faults.push('it stands still at ' + from);
  faults.push(...S.wrong.slice(0, 5));
  if (faults.length === 0) {
    const whole = xs.find((y) => y.node.held.from <= 1);
    faults.push(...(await S.orderFaults(whole ?? xs[0], 20000, left)).slice(0, 5));
    if (whole !== undefined && !left) faults.push(...turnFaults(await S.blocks(whole), whole.node.last.holders, S.W.founder.pub).slice(0, 5));
  }
  for (const x of xs) if (x.keeper.stats.threw > 0) faults.push('a message threw: ' + x.keeper.lastError.stack);
  for (const x of xs) if (x.tells.some((e) => e.type === 'trouble')) faults.push('trouble: ' + x.tells.find((e) => e.type === 'trouble').error.stack);
  return { faults, took };
}

/** One life: {seed, faults: [text], did: [what happened], heads, undone, blocks, worst: the guard's}. */
export async function life(seed, minutes = 8, pace = 1, lying = false, shelf = SHELF.kind) {
  const rnd = dice('life ' + seed), pick = (n) => Math.floor(rnd() * n), did = [], count = 3 + pick(5), liars = rnd() < 0.5 && count >= 4 ? 1 + pick(Math.floor((count - 1) / 2)) : 0;
  const S = await new Sim({ every: 3000 + pick(9000), guard: true, seed: 'life ' + seed, shelf }).found(count), honest = Array.from({ length: count - liars }, (_, i) => i), all = Array.from({ length: count }, (_, i) => i);
  const kept = new Map(), say = (x) => did.push(((S.now - S.W.genesis.t0) / 1000).toFixed(0) + ' ' + x), second = () => Math.floor((S.now - S.W.genesis.t0) / 1000);
  const G = liars > 0 ? await Gang.make(S, all.slice(honest.length)) : null, thief = await person(77);
  for (const i of all) await S.join(i, { off: rnd() < 0.3 ? pick(16000) - 8000 : 0 });
  await S.run(40000);
  const end = S.now + minutes * 60000, copies = lying || liars > 0 || rnd() < 0.3; // who holds no land lies in some lives where no land does
  // of those who held a land at the last copy, more honest ones are there and reach the shelf than the gang has: else the gang may do what it likes (CONTRACT.md, "What it does not close")
  const outweighed = () => { const held = new Set(S.shelf.line[0].holders); return honest.filter((i) => S.live.has(i) && held.has(S.live.get(i).pub) && !S.shelf.gone(i) && S.live.get(i).keeper.info.phase === 'live').length > liars; };
  const lies = dice('lies ' + seed); // (of its own, so that the lives kept in the tests stay as they were)
  let lied = 0, guest = null; const rows = [];
  const falsely = () => { giveFalse(S, [thief], { lands: rnd() < 0.5 ? [thief.pub] : null, only: () => !S.mended && outweighed(), ...(lies() < 0.5 ? {} : { copies: 2 + Math.floor(3 * lies()), up: lies() < 0.7 ? 120 : 60 }) }); say('a false copy as soon as one can be, and perhaps more on it');
    // and on the shelf that runs the blocks one that stands on the true ones, with one lie at its end
    if (S.kind === 'runs') { const lie = ['state', 'receipt', 'order'][Math.floor(3 * lies())], go = async (n) => { if (n === 0 || S.mended || !outweighed()) return; const c = S.shelf.line.length === 0 ? null : await falseRow(S, [thief], { lands: lies() < 0.5 ? [thief.pub] : null, lie }); if (c === null) { S.clock.add(() => go(n - 1), 5000); return; } rows.push((await S.shelf.give(c, 'a liar')).why); }; S.clock.add(() => go(20), 1); }
  };
  while (S.now < end) {
    if (lying && lies() < 0.1) { const on = [...S.live.keys()]; for (const k of on) kept.set(k, S.leave(k).storage); await S.run(30000 + Math.floor(600000 * lies())); for (const k of on) await S.join(k, { storage: kept.get(k) }); say('all were away'); await S.run(Math.floor(30000 * lies())); }
    if (lying && lies() < 0.4 && outweighed()) falsely();
    const what = pick(15), i = honest[pick(honest.length)];
    if (pace > 1 && rnd() < 0.15) { if (S.live.has(50)) { guest = S.leave(50).storage; say('the visitor leaves'); } else { await S.join(50, { fresh: guest === null, storage: guest ?? undefined, who: await person(50) }); say('a visitor'); } }
    if (what <= 2 && S.live.has(i) && (S.live.size > 1 || pace > 1)) { kept.set(i, S.leave(i).storage); say('leaves ' + i); }
    else if (what <= 5 && !S.live.has(i)) { await S.join(i, { storage: kept.get(i) }); say('back ' + i); }
    else if (what === 6 && S.sides === null) { const g = [[], []]; for (const k of all) g[pick(2)].push(k); if (rnd() < 0.2) g.push([g[0].pop() ?? g[1].pop()]); S.cut(g); say('cut ' + JSON.stringify(g)); }
    else if (what === 7 || what === 6) { S.heal(); say('heal'); }
    else if (what === 8) { S.loss = rnd() * 0.3; S.twice = rnd() * 0.3; S.delay = [20, 200 + pick(3000)]; say('noise ' + S.loss.toFixed(2)); }
    else if (what === 9) { S.loss = 0; S.twice = 0; S.delay = [20, 120]; }
    else if (what === 10 && S.live.has(i)) { S.live.get(i).off = rnd() < 0.2 ? pick(400000) - 200000 : pick(12000) - 6000; say('clock ' + i + ' ' + S.live.get(i).off); }
    else if (what === 11 && G !== null && lied < 3) {
      lied++;
      const kind = pick(5);
      if (kind === 0 && !G.secret) { G.part(); say('parts at ' + G.fork); }
      else if (G.secret && !G.shown) { G.shown = true; say('shows'); await G.build(second() + pick(50)); if (rnd() < 0.4) { const p = await poison(G); p.show(); G.again = p.show; } else await G.show(); }
      else if (!G.secret && kind === 1) { await outOfTurn(S, G); say('out of turn'); }
      else if (!G.secret && kind === 2) { await claimSilence(S, G); say('claims a silence'); }
      else if (!G.secret && kind === 3) { const x = await wrongBlock(G, 0, { at: second() + 300 }); S.send(G.who[0], null, ['block', JSON.stringify(x.line), x.text].join('\n')); say('from the future'); }
      else if (kind === 4) { for (const k of G.who) if (S.live.has(k)) { S.live.get(k).node.hear = async () => ({ ok: true }); } say('leaves marks out'); }
    }
    else if (what === 12) shelfEvent(S, rnd, pick, all, say);
    else if (what === 13) { shelfWell(S); say('the shelf is well'); }
    else if (what === 14 && copies && outweighed()) {
      if (G !== null && G.secret) { await G.build(second() - 1); const r = await putCopy(G); say('the gang gives its copy: ' + r?.why); }
      else falsely();
    }
    if (G !== null && G.again) G.again();
    await S.run(pace * (3000 + pick(25000)));
    if (S.guard.open) return { blocks: 0, copies: S.shelf.lies.size, did, falsely: S.guard.falsely, faults: S.wrong, heads: [], lands: count, liars, open: true, rows, seed, took: 0, undone: 0, worst: S.guard.worst };
  }
  // and all is well again
  S.heal(); S.loss = 0; S.twice = 0; S.delay = [20, 120]; S.liars.clear(); shelfWell(S); if (S.live.has(50)) S.live.get(50).off = 0;
  for (const i of all) { if (!S.live.has(i)) await S.join(i, { storage: kept.get(i) }); S.live.get(i).off = 0; }
  say('all are there: ' + S.heads().map((h) => h.height));
  const xs = [...S.live.values()], { faults, took } = await mended(S, xs, false);
  return { blocks: xs[0].node.head.height, copies: S.shelf.lies.size, did, falsely: S.guard.falsely, faults, heads: S.heads().map((h) => h.height), lands: count, liars, open: S.guard.open, rows, seed, took, undone: undone(S).seconds, worst: S.guard.worst };
}

/** One life of comings and goings: as life(). */
export async function coming(seed, minutes, pace, lying = false, shelf = SHELF.kind) {
  const rnd = dice('coming ' + seed), pick = (n) => Math.floor(rnd() * n), did = [], count = 1 + pick(4), S = await new Sim({ every: 5000 + pick(9000), guard: true, seed: 'coming ' + seed, shelf }).found(count), kept = new Map(), people = new Map(), names = Array.from({ length: count }, (_, i) => i);
  const say = (x) => did.push(((S.now - S.W.genesis.t0) / 1000).toFixed(0) + ' ' + x), call = (entry) => ({ entry, input: '0', kind: 'call', program: 'chain.register' }), who = async (i) => people.get(i) ?? person(i);
  const sides = () => { if (S.sides !== null) for (const i of names) if (!S.sides.has(i)) S.sides.set(i, pick(2)); }, open = async (i) => { sides(); await S.join(i, i < count ? { storage: kept.get(i) } : { fresh: !kept.has(i), storage: kept.get(i), who: await who(i) }); S.live.get(i).quiet = i >= 200; }, close = (i) => { kept.set(i, S.leave(i).storage); };
  people.set(200, S.W.founder); for (let i = 0; i < count; i++) await S.join(i); await S.run(60000);
  const claims = new Set(), end = S.now + minutes * 60000;
  while (S.now < end) {
    const what = pick(12), on = [...S.live.keys()], off = names.filter((i) => !S.live.has(i));
    if (what <= 1 && names.length < count + 5) { const i = 100 + names.length; names.push(i); await open(i); say('new ' + i); if (rnd() < 0.75) claims.add(i); }
    else if (what === 2) { if (!names.includes(200)) names.push(200); if (S.live.has(200)) close(200); else await open(200); say('the founder'); }
    else if (what === 3 && on.length > 0) { const i = on[pick(on.length)]; close(i); say('leaves ' + i); }
    else if (what <= 5 && off.length > 0) { const i = off[pick(off.length)]; await open(i); say('back ' + i); }
    else if (what === 6) { for (const i of on) close(i); for (const i of names) if (rnd() < 0.5) await open(i); say('others: ' + [...S.live.keys()]); }
    else if (what === 7) { const g = [[], []]; for (const i of names) g[pick(2)].push(i); S.cut(g); say('cut ' + JSON.stringify(g)); }
    else if (what === 8) { S.heal(); say('heal'); }
    else if (what === 9) { shelfEvent(S, rnd, pick, names, say); sides(); }
    else if (what === 10) { shelfWell(S); say('the shelf is well'); }
    await S.run(30000); for (const i of claims) if (S.live.has(i) && S.live.get(i).keeper.info.phase === 'live') { const r = await S.live.get(i).keeper.order(call('claim')); if (r.ok) { claims.delete(i); say('claims ' + i); } }
    await S.run(pace * (3000 + pick(25000)));
  }
  S.heal(); shelfWell(S); for (const i of names) if (!S.live.has(i)) await open(i); if (S.live.has(200) === false) { names.push(200); await open(200); } say('all are there: ' + S.heads().map((h) => h.height));
  const xs = [...S.live.values()], { faults, took } = await mended(S, xs, true);
  return { blocks: xs[0].node.head.height, copies: 0, did, falsely: S.guard.falsely, faults, heads: S.heads().map((h) => h.height), lands: xs[0].node.last.holders.length, liars: 0, seed, took, undone: 0, worst: S.guard.worst };
}

if (!isMainThread) serveJobs(({ lying = false, minutes, more = false, pace, seed, shelf }) => (more ? coming : life)(seed, minutes, pace, lying, shelf).catch((e) => { throw new Error('seed ' + seed + ': ' + ((e && e.stack) || e)); }));
/** The worst of many lives, for the log. */
export const worstOf = (r) => Object.fromEntries(['above', 'apart', 'left', 'lost', 'still', 'turned'].map((k) => { const x = r.reduce((a, b) => (b.worst[k] > a.worst[k] ? b : a)); return [k, [x.worst[k], x.seed]]; }));
const [, file, ...args] = process.argv;
if (isMainThread && file !== undefined && import.meta.url.endsWith('/' + file.split('/').pop())) {
  const of = (name, d) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : d), n = of('--seeds', 100), first = of('--first', 1), t = performance.now();
  const r = await runJobs(new URL(import.meta.url), Array.from({ length: n }, (_, i) => ({ lying: args.includes('--lies'), minutes: of('--minutes', 8), more: args.includes('--more'), pace: of('--pace', 1), seed: first + i })), { threads: of('--threads', THREADS) }), bad = r.filter((x) => x.faults.length > 0);
  for (const x of bad) { console.log('SEED ' + x.seed + ' lands ' + x.lands + ' liars ' + x.liars + ' heads ' + x.heads.join() + '\n  ' + x.faults.join('\n  ')); if (!args.includes('--quiet')) console.log('  did: ' + x.did.join('; ')); }
  console.log(JSON.stringify({ blocks: r.reduce((a, x) => a + x.blocks, 0), copies: r.reduce((a, x) => a + x.copies, 0), failed: bad.map((x) => x.seed), falsely: r.reduce((a, x) => a + x.falsely, 0), liars: r.filter((x) => x.liars > 0).length, open: r.filter((x) => x.open).map((x) => x.seed), ran: r.length, rows: r.flatMap((x) => x.rows ?? []).reduce((a, w) => ({ ...a, [w]: (a[w] ?? 0) + 1 }), {}), seconds: Math.round((performance.now() - t) / 1000), slowest: Math.max(...r.map((x) => x.took)), worst: worstOf(r) }));
}
