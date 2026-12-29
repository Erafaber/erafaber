// One random life of a World that several people share (shared-random.test.js), by its seed: people come, build, talk, close and open their pages, lose their connection, play from two computers; the relay is killed and started again; strangers write. What must hold is looked at every second.
//   node blockchain/test/shared-random.mjs FROM TO     the seeds one after the other, with what each did
import { fileURLToPath } from 'node:url';
import { serveJobs } from './job-pool.mjs';
import { dice } from './keepers-sim.js';
import { isMainThread } from 'node:worker_threads';
import { Group, QUICK, RICH, Stranger } from './shared-lib.js';

/** Seconds two pages that hear each other and the relay may be on chains of their own (KEEPERS.contest, and the look at it). */
const APART = 130;
export async function life(seed, { more = null, say = () => {} } = {}) {
  const rnd = dice('shared ' + seed), pick = (l) => l[Math.floor(rnd() * l.length)], G = await Group.make({ data: seed % 3 === 0 ? RICH : QUICK, seed: 'life ' + seed }), wrong = [], T = G.clock.now, at = () => Math.round((G.clock.now - T) / 1000), did = {}, plots = new Map(), built = new Map(); let down = 0, apart = 0, most = 0, stood = 0, last = 0, n = 0, slowest = 0;
  const fault = (text) => { wrong.push(`${at()} s: ${text}`); }, joins = new Map(), pages = [], cut = new Map();
  const come = async (key, address) => { const p = G.page(key, { address }); pages.push(p); if (rnd() < 0.2) p.skew = Math.floor((rnd() - 0.5) * 20000); await p.open(); p.world.join('P' + key); joins.set(p, at()); };
  await come(1, 'one'); const steps = 90 + Math.floor(rnd() * 60);
  const look = () => {
    const there = pages.filter((p) => p.world !== null && p.live && p.shared.away === '' && !p.shared.elsewhere && G.place.up && !cut.has(p.address)), h = Math.min(...there.map((p) => p.node.head.height)), one = new Set(there.map((p) => p.node.hashAt(h) ?? 'none')).size <= 1; apart = one ? 0 : apart + 1; most = Math.max(most, apart); if (apart === APART) fault(`${there.map((p) => p.address + ' ' + p.node.head.height)} are on chains of their own since ${APART} s`);
    const top = Math.max(0, ...there.map((p) => p.node.head.height)); if (there.some((p) => p.plot !== null) && top <= last) stood++; else stood = 0; last = Math.max(last, top); if (stood === 150) fault('the World stands still with people in it');
    for (const p of there) { for (const m of [p.world.stats().wrong]) if (m !== null) fault(p.address + ': ' + m); if (p.plot !== null) { const was = plots.get(p.key); if (was === undefined) plots.set(p.key, p.plot); } }
    // one key plays from one page
    for (const key of new Set(pages.map((p) => p.key))) { const l = there.filter((p) => p.key === key); if (l.length > 1) { const k = 'two ' + key; joins.set(k, (joins.get(k) ?? 0) + 1); if (joins.get(k) === 45) fault('key ' + key + ' plays from two pages'); } else joins.delete('two ' + key); }
  };
  const run = async (s) => { for (let i = 0; i < s; i++) { await G.clock.run(1000); look(); } };
  for (let k = 0; k < steps && wrong.length === 0; k++) {
    await run(1 + Math.floor(rnd() * 5)); const open = pages.filter((p) => p.world !== null), closed = pages.filter((p) => p.world === null), x = rnd(); let what = null;
    if (x < 0.1 && pages.length < 6) { what = 'come'; await come(pages.length + 1, 'page ' + pages.length); }
    else if (x < 0.13 && open.length > 0 && !pages.some((p) => p.address.startsWith('twin'))) { what = 'twin'; await come(pick(open).key, 'twin ' + k); }
    else if (x < 0.22 && open.length > 1) { what = 'close'; const p = pick(open); p.close(); cut.delete(p.address); G.place.cut.delete(p.address); }
    else if (x < 0.34 && closed.length > 0) { what = 'open'; const p = pick(closed); await p.open(); p.world.join('P' + p.key); }
    else if (x < 0.37 && G.place.up) { what = 'kill'; G.place.stop(); down = k + 1 + Math.floor(rnd() * 25); }
    else if (x < 0.42 && open.length > 1) { what = 'cut'; const p = pick(open); cut.set(p.address, k + 1 + Math.floor(rnd() * 30)); G.place.cut.add(p.address); if (rnd() < 0.5) for (const s of [...G.place.sockets]) if (s.who === p.address) s.end(); }
    else if (x < 0.45) { what = 'stranger'; const s = await new Stranger(G, 90 + k).open(); for (let i = 0; i < 5; i++) await s.say({ head: [at(), 'ab'.repeat(32), 5000], here: await s.here(), m: ['order\n{}'] }); if (rnd() < 0.5) s.close(); }
    else if (x < 0.75 && open.length > 0) { what = 'build'; const p = pick(open.filter((q) => q.live && q.plot !== null && q.world.player.seat.page.world.reader.begun(q.plot)).concat(null)); if (p !== null) { try { const id = 'n' + n++; const { many } = await import('./lands-seat.js'); p.world.take({ args: { parts: many({ seat: p.world.player.seat }, 1) }, id, name: 'place_parts', t: 'tool' }); built.set(id, { p, when: at() }); } catch (e) { if (!/no more free ground/.test(e.message)) throw e; } } }
    else if (x < 0.8 && open.length > 0) { what = 'talk'; pick(open).world.take({ t: 'chat', text: 'hello ' + k }); }
    else if (x < 0.85) { const p = open.find((q) => q.shared.elsewhere); if (p !== undefined) { what = 'again'; p.world.again(); } }
    if (what !== null) { did[what] = (did[what] || 0) + 1; say(at(), what); }
    if (!G.place.up && k >= down) { did.start = (did.start || 0) + 1; await G.place.start(); say(at(), 'start'); } for (const [a, until] of cut) if (k >= until) { cut.delete(a); G.place.cut.delete(a); }
  }
  if (!G.place.up) await G.place.start(); G.place.cut.clear(); cut.clear(); for (const p of pages) if (p.world === null && !p.address.startsWith('twin') && !pages.some((q) => q !== p && q.key === p.key && q.world !== null)) { await p.open(); p.world.join('P' + p.key); }
  // (whose later page was closed is asked by nobody else: its player takes the land back)
  await run(20); for (const p of pages) if (p.world !== null && p.shared.elsewhere && !pages.some((q) => q.key === p.key && q.world !== null && !q.shared.elsewhere)) p.world.again();
  await run(200); const there = pages.filter((p) => !p.shared.elsewhere && p.world !== null);
  if (wrong.length === 0) {
    // (the pages whose land is played elsewhere show the same World)
    try { await G.same(pages.filter((p) => p.world !== null)); } catch (e) { fault(e.message); } for (const p of there) { if (!p.live || p.shared.away !== '') fault(p.address + ' is not in it: ' + p.info.phase + ' ' + p.shared.away + p.shared.coming); if (p.plot === null) fault(p.address + ' has no land: ' + p.shared.land); if (p.shared.others !== there.length - 1) fault(`${p.address} hears ${p.shared.others} of ${there.length - 1}`); }
    if (new Set(there.map((p) => p.plot)).size !== there.length) fault('two have one land'); if (new Set(there.map((p) => p.key)).size !== new Set(pages.map((p) => p.key)).size) fault('a key plays nowhere');
    for (const [id, { p }] of built) if (p.world !== null && p.page.some((x) => x.m.t === 'welcome') && !p.of('toolResult').some((m) => m.id === id) && p.page[0].when < T) fault(id + ' was not answered');
  }
  const top = there[0]?.node.head.height ?? 0, r = { did, ...(typeof more === 'function' ? more(pages, G) : {}), height: top, most, people: pages.length, refused: G.place.refused, seconds: at(), seed, slowest, wrong }; G.close(); return r;
}
if (!isMainThread) serveJobs((seed) => life(seed));
else if (process.argv[1] === fileURLToPath(import.meta.url)) { for (let s = Number(process.argv[2]); s < Number(process.argv[3]); s++) { const t = Date.now(), r = await life(s, { say: process.argv[4] === 'say' ? console.log : undefined }); console.log(JSON.stringify(r), Date.now() - t); } process.exit(); }
