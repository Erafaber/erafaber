// (world) One World that several people play over the Worker (`wrangler dev --local`: nothing leaves this computer), each on a computer of his own: a process, an address, a folder that outlives it (lib/nodes-live.mjs; lib/nodes-page.mjs runs the page's World there, without a browser). The
// World is two hours old when it begins (lib/nodes-past.mjs): Lea played alone and left, Mo came later and left too. Asked in real time (blockchain/CONTRACT.md, "Row 12c6c"):
//   - who comes before anything is kept waits and writes nothing; Mo goes on from what his computer saved; Ana, Bea and Cy each get a land of their own, by lot; Lea, whose blocks nobody holds any more, takes the last copy, is told so and keeps her land;
//   - Lea puts a false copy on the relay (lib/nodes-lie.mjs): refused; Dan comes then and is in the honest World;
//   - three times the writer's process is killed: another writes within the silence the rules ask; who was killed is back by the blocks he missed;
//   - everybody leaves, and one alone goes on from the block that was the last; the others come back to her;
//   - the Worker is stopped and started: everybody says so, and it is one World again;
//   - through all that, orders of everybody without a pause: each that was answered is in the chain, once; one chain on all; a block a second, none ahead of the clock.
// The same with pages in browsers, strangers and an AI is chain-world's; who writes when, cuts and absences in simulated time are chain-keepers'; the relay's shelf by itself is chain-shelf's.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startWorkerRelay } from '../../../blockchain/relay/worker-dev.mjs';
import { drawText, readBlock } from '../../../blockchain/src/chain.js';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { KEEPERS } from '../../../blockchain/src/limits.js';
import { CONFIG } from '../../../blockchain/game/rules.js';
import { Report } from '../lib/check.mjs';
import { askers, keptAt, lieAtNextPoint } from '../lib/nodes-lie.mjs';
import { Players, together, until } from '../lib/nodes-live.mjs';
import { AWAY, HOURS, LAST, SAVED, brings, past } from '../lib/nodes-past.mjs';

export const name = 'world';
export const description = 'One World over the Worker on its local engine, played by six processes: who comes before it is kept waits; lands by lot; a land\'s false copy refused; the writer killed and replaced three times; one who was away for two hours; all gone and one back; the Worker stopped and started; orders each once all the while, one chain on all.';

const LIVE_MS = 40000;        // from opening a page to the World: 8 s of listening, the copy, the blocks since; and a land
const TAKE_OVER_MS = 2500;    // beside the seconds the chain asks: the way of the blocks, a machine whose cores are taken
const TOLD_MS = 12000;        // the Worker is stopped: a page knows after the pings it misses
const BACK_MS = 15000;        // one comes back to nobody: 8 s of listening, and her own blocks
const AGAIN_MS = 20000;       // the Worker is started again: each link's own pause, at most, and the blocks since
const KEPT_MS = 60000;        // the relay takes no copy of a World before its first minute
const SETTLED_MS = 20000;
const EDGE = CONFIG.WILD * 10000; // a land counts its places from the wild strip beside it, in 1/10,000
const WAITED_MS = 4000, KILLS = 3, MIN_CHANGES = 3, MIN_ORDERS = 150;
const short = (x) => String(x?.stack ?? x).split('\n').slice(0, 3).join(' | '), min = (l) => Math.min(...l), max = (l) => Math.max(...l);

/** What all hold, as one chain: {blocks: [height, hash, the one before, second, writer, ms at which the first of them held it, places] in order, forks: heights at which two hold different blocks, compared, texts}. */
async function chainOf(players) {
  const by = new Map(), forks = new Set(), texts = new Map(); let compared = 0;
  for (const p of players) {
    for (const b of (await p.ask('blocks')).blocks) { const had = by.get(b[0]); if (had === undefined) by.set(b[0], b); else { compared++; if (had[1] !== b[1]) forks.add(b[0]); if (b[5] !== null && (had[5] === null || b[5] < had[5])) had[5] = b[5]; } }
    for (const t of (await p.ask('texts')).texts) { const b = readBlock(t, 9).block; if (!texts.has(b.height)) texts.set(b.height, b); }
  }
  return { blocks: [...by.values()].sort((a, b) => a[0] - b[0]), compared, forks: [...forks], texts };
}

/** Who of these players wrote the last two blocks that all of them hold; null while they hold different ones, or two wrote them. */
async function writing(players) {
  const h = min(await Promise.all(players.map(async (p) => (await p.ask('height')).height))), two = await Promise.all(players.map(async (p) => (await p.ask('blocks', { after: h - 2 })).blocks.slice(0, 2))), [a, b] = two[0];
  return b !== undefined && a[4] === b[4] && two.every((l) => l[1]?.[1] === b[1]) ? players.find((p) => p.pub === b[4]) ?? null : null;
}

export async function run() {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-nodes-')); let relay = null, T = null;
  const begun = Date.now(), at = {}, lap = (what) => { at[what] = Math.round((Date.now() - begun) / 100) / 10; };
  try {
    const W = await past({ dirs: { lea: path.join(tmp, 'lea'), mo: path.join(tmp, 'mo') }, now: Date.now() }), state = path.join(tmp, 'state');
    relay = await startWorkerRelay({ genesis: W.genesis, state }); const { port, url } = relay; T = new Players({ dir: tmp, pin: W.pin, url }); lap('worker');
    const live = (p, most = LIVE_MS) => until(async () => { const s = await p.state(); return s.phase === 'live' && s.coming === '' && s.land !== null; }, most), everybody = () => Promise.all(T.up.map((p) => p.state()));
    const oneWorld = async (what, most = LIVE_MS) => r.ok(what, await until(() => together(T.up), most) !== null, (await everybody()).map((s) => [s.phase, s.height, s.others, s.away, s.coming]));

    // before anything is kept
    const ana = await T.one('Ana').open(); await until(async () => { const s = await ana.state(); return /waits/.test(s.coming ?? '') && s.since >= WAITED_MS; }, 15000); const early = await ana.state(); r.metric('sentWhileWaiting', [early.sends, early.since]);
    r.equal('nothing is kept yet: who comes then waits: [phase, blocks held, blocks written, land]', [early.phase, early.height, early.wrote, early.land], ['listening', 0, 0, null]); r.ok('... and is told so', /^Nothing of this World is kept yet/.test(early.coming), early.coming); r.atMost('... messages of hers to the relay: some to begin, and at most one in two seconds', early.sends, 6 + early.since / 2000);
    r.equal('the founder brings the World\'s copies to the relay: why any was refused', (await brings(W, url)).filter(Boolean), []);

    // Mo goes on; three come, and Lea is back
    const mo = await T.one('Mo', { seed: W.mo.seed }).open(); r.atMost('who was there last goes on after ms', await live(mo), LIVE_MS); const m = await mo.state(); lap('Mo');
    r.equal('... from the block his computer had saved, which is above the last copy, on his land', [m.loaded, m.land], [{ hash: W.node.hashAt(SAVED), height: SAVED }, W.mo.plot]);
    const [bea, cy] = [T.one('Bea'), T.one('Cy')], lea = T.one('Lea', { seed: W.lea.seed }); await Promise.all([bea, cy, lea].map((p) => p.open()));
    for (const p of [ana, bea, cy, lea]) r.atMost(`${p.name}: in the World, with a land, after ms`, await live(p), LIVE_MS);
    await oneWorld('the five hear one another and have one chain'); const five = await everybody(); lap('five');
    r.equal('different lands of the five', new Set(five.map((s) => s.land)).size, 5); r.equal(`lands taken, of ${CONFIG.MAX_PLAYERS}, by each one's own World`, five.map((s) => s.holders.length), five.map(() => 5));
    const back = await lea.state();
    r.equal(`Lea was away for ${HOURS} hours, and nobody holds the blocks after her last: [that one, is the first she holds now after the last copy, her land]`, [back.loaded.height, back.first >= LAST, back.land], [AWAY, true, W.lea.plot]);
    r.ok('... she is told that her computer did not run what she missed', back.events.includes('missed') && back.lines.some((x) => x.startsWith(`Your computer did not run the last ${HOURS} hours of the World`)), back.lines);
    r.atMost('the lands of all five have begun after ms', await until(async () => (await everybody()).every((s) => s.begun), LIVE_MS), LIVE_MS); const pumps = (on) => Promise.all(T.up.map((p) => p.ask('pump', { on }))); await pumps(true); lap('orders');

    // a land gets a lie ready: the relay takes no copy before a minute after the last
    const signers = new Map(await Promise.all(T.all.map(async (p) => [p.pub, await ed25519.signer(p.seed)]))), liar = { genesis: W.pin.genesis, url, who: signers.get(lea.pub) };
    const textsTo = async (after, height) => { for (const p of T.up) try { if ((await p.ask('height')).height >= height) { const l = (await p.ask('texts', { after })).texts; if (l.length >= height - after && readBlock(l[0], 9).block.height === after + 1) return l.slice(0, height - after); } } catch { /* killed meanwhile */ } return null; };
    const told = lieAtNextPoint({ ...liar, signers, textsTo }).catch((e) => ({ why: short(e) }));

    // the writer is killed, and the next, and the next
    const backs = [];
    for (let k = 1; k <= KILLS; k++) {
      const stay = () => T.up.filter((p) => !backs.some((b) => b.p === p)); let killed = null; await until(async () => { killed = await writing(stay()); return killed !== null; }, SETTLED_MS);
      if (killed === null) { r.ok(`kill ${k}: somebody writes two blocks that all hold`, false); break; }
      const was = await killed.state(), others = stay().filter((p) => p !== killed); await killed.dies(); let next = null;
      await until(async () => { const l = (await others[0].ask('blocks', { after: was.height - 3 })).blocks, i = l.findLastIndex((b) => b[4] === killed.pub) + 1; next = i < 1 || i >= l.length || l[i][5] === null || l[i - 1][5] === null ? null : { by: T.all.find((p) => p.pub === l[i][4])?.name, ms: l[i][5] - l[i - 1][5], s: l[i][3] - l[i - 1][3] }; return next !== null; }, SETTLED_MS);
      r.ok(`kill ${k}, of the writer's process: another land writes, ${KEEPERS.silence} to ${KEEPERS.silence + k} s after its last block: one more for each that is gone and would be before it`, next !== null && next.s >= KEEPERS.silence && next.s <= KEEPERS.silence + k, next); r.atMost(`kill ${k}: ... by the clock, after ms`, next?.ms ?? NaN, (KEEPERS.silence + k) * 1000 + TAKE_OVER_MS);
      await killed.open(); backs.push({ ms: live(killed), p: killed, was });
    }
    const from = Date.now(); for (const [k, { ms, p, was }] of backs.entries()) {
      r.atMost(`kill ${k + 1}: the process, started again on its folder, is in the World after ms`, await ms, LIVE_MS); const s = await p.state();
      r.equal(`kill ${k + 1}: ... on the same land, by the blocks it missed and not by a copy, from a block it had held`, [s.land, s.events.includes('missed'), s.loaded.height > SAVED && s.loaded.height <= was.height + 2], [was.land, false, true]);
    }
    // the lie, and who comes then
    const lie = await told; lap('lie'); r.equal('a land puts a copy whose last block says another state than its orders give, signed by its writer: the relay refuses it', lie.why, 'false');
    const dan = await T.one('Dan').open(), comes = live(dan); r.equal('... the relay\'s copy of that height is the true block', await keptAt({ ...liar, height: lie.height, most: KEPT_MS }), lie.true);
    r.atMost('Dan, who came just after the lie: in the World, with a land, after ms', await comes, LIVE_MS); await oneWorld('the six hear one another and have one chain'); lap('six');
    r.equal('Dan has the true block of the height that was lied about, or began after it; his land is nobody else\'s', [(await dan.ask('blocks')).blocks.find((b) => b[0] === lie.height)?.[1] ?? lie.true, five.some((s) => s.land === dan.land)], [lie.true, false]);
    const lands = (await everybody()).map((s) => s.land);

    /** Everybody's orders are answered, and two blocks more are at all. */
    const settled = async () => { await Promise.all(T.up.map((p) => p.quiet())); const top = max((await everybody()).map((s) => s.height)) + 2; await until(async () => (await everybody()).every((s) => s.height >= top), SETTLED_MS); };
    // everybody leaves; one is back alone, then the others
    const till = Date.now(); await settled(); r.equal('orders of whoever was there that had no answer, or were not done', T.all.flatMap((p) => p.sent.filter((s) => !s.ok && !s.dead).map((s) => [p.name, s.text ?? 'no answer'])), []); const before = await chainOf(T.up), left = new Map(await Promise.all(T.up.map(async (p) => [p, await p.leave()]))), head = left.get(bea); lap('left');
    await bea.open(); r.atMost('everybody left, and one comes back: alone in the World after ms', await live(bea, BACK_MS), BACK_MS); await until(async () => (await bea.ask('height')).height >= head.height + 3, SETTLED_MS); const alone = await bea.state(), more = (await bea.ask('blocks', { after: head.height - 1 })).blocks;
    r.equal('... from the block that was her last, with no copy; the next one follows it', [alone.loaded, alone.events.includes('missed'), more[0]?.[1], more[1]?.[2]], [head, false, head.hash, head.hash]); r.atLeast('... blocks she wrote since', more.filter((b) => b[4] === bea.pub).length, 3); lap('alone');
    await Promise.all(T.up.length === 1 ? T.all.filter((p) => p !== bea).map((p) => p.open()) : []); await oneWorld('the others come back to her: all hear one another and have one chain'); lap('all');

    // the Worker stops and starts
    await until(async () => (await everybody()).every((s) => s.begun), LIVE_MS); await pumps(true); const { height } = await ana.ask('height'); await until(async () => (await ana.ask('height')).height >= height + 3, SETTLED_MS);
    await relay.close(); relay = null; r.atMost('the Worker is stopped: everybody says that it does not answer after ms', await until(async () => (await everybody()).every((s) => /does not answer/.test(s.away)), TOLD_MS), TOLD_MS); lap('stopped');
    relay = await startWorkerRelay({ genesis: W.genesis, port, state }); await oneWorld('it is started again on its port and what it kept: all hear one another and have one chain', AGAIN_MS); lap('back');
    r.equal('... each on his land', (await everybody()).map((s) => s.land), lands); r.equal('... and all six ask it for the World again, and give it theirs', new Set(await askers({ ...liar, many: T.up.length, most: SETTLED_MS })).size, T.up.length); await settled(); lap('answered');

    // what became of it all
    const now = await chainOf(T.up), chain = [...before.blocks.filter((b) => b[0] < now.blocks[0][0]), ...now.blocks], tops = (await everybody()).map((s) => s.height), sure = min(tops) - 2;
    r.equal('heights at which two of them hold different blocks', [...before.forks.filter((h) => h < now.blocks[0][0]), ...now.forks].filter((h) => h <= sure), []); r.metric('compared', before.compared + now.compared);
    r.equal('blocks that do not follow the one before them', chain.filter((b, i) => i > 0 && b[2] !== chain[i - 1][1]).map((b) => b[0]), []);
    const sent = T.all.flatMap((p) => p.sent.map((s) => ({ key: `${p.pub} ${s.at}`, name: p.name, ...s }))), places = new Map(); for (const b of chain) for (const [who, x, z] of b[6]) { const k = `${who} ${x - EDGE} ${z - EDGE}`; places.set(k, (places.get(k) ?? 0) + 1); }
    r.equal('orders of all that had no answer at all', sent.filter((s) => s.ok === undefined && !s.dead).map((s) => [s.name, s.at]), []); r.metric('orders', { given: sent.length, not: [...new Set(sent.filter((s) => s.ok === false).map((s) => s.text))], unanswered: sent.filter((s) => s.ok === undefined || s.ok === null).length });
    r.atLeast('orders given while writers changed, all left and the Worker was away, and answered as done', sent.filter((s) => s.ok).length, MIN_ORDERS);
    r.equal('... that are in no block of the chain all have', sent.filter((s) => s.ok && !places.has(s.key)).map((s) => [s.name, s.at]), []); r.equal('orders in two blocks', [...places].filter(([, n]) => n !== 1), []);
    const lived = chain.filter((b) => b[0] > SAVED); r.metric('writers', lived.reduce((l, b) => { const n = T.all.find((p) => p.pub === b[4])?.name ?? '?'; if (l.at(-1)?.[0] === n) l.at(-1)[1]++; else l.push([n, 1]); return l; }, []));
    r.atLeast('times the writer changed', lived.filter((b, i) => i > 0 && b[4] !== lived[i - 1][4]).length, MIN_CHANGES); r.atLeast('lands that wrote', new Set(lived.map((b) => b[4])).size, 3);
    const quiet = before.blocks.filter((b) => b[5] !== null && b[5] >= from && b[5] < till), rate = (quiet.length - 1) / ((quiet.at(-1)[5] - quiet[0][5]) / 1000);
    r.ok('blocks a second while nobody is killed: 0.8 to 1.3', rate >= 0.8 && rate <= 1.3, rate); r.atMost('... how far the World is behind the clock at most, s', max(quiet.map((b) => (b[5] - W.pin.t0) / 1000 - b[3])), 4);
    r.equal('blocks of a second that had not come yet when somebody held them', chain.filter((b) => b[5] !== null && W.pin.t0 + b[3] * 1000 > b[5] + 50).map((b) => b[0]), []);
    const texts = new Map([...before.texts, ...now.texts]), claims = [...texts.values()].filter((b) => b.height > SAVED).flatMap((b) => b.orders.filter((x, k) => x.entry === 'claim' && b.receipts[k].ending === 0).map(() => texts.get(b.height + 1)));
    r.equal('claims in the chain since, and those whose lot carries the signature of who wrote the block after', [claims.length, (await Promise.all(claims.map((b) => b?.draw !== undefined && ed25519.verify(b.author, b.draw, drawText(W.pin.genesis, b.height))))).filter(Boolean).length], [4, 4]);
  } catch (e) { r.ok('the scenario goes to its end', false, short(e) + ' ' + JSON.stringify(at)); } finally { T?.close(); await relay?.close(); fs.rmSync(tmp, { force: true, recursive: true }); }
  r.metric('at', at); return r.result();
}
