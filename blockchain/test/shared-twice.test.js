// One key on two computers (blockchain/CONTRACT.md, "Row 12c5b", "One key on two computers"), in simulated time: the later one has the land, the other says so and does nothing until its player asks for it back; no order is applied twice and none is lost without a word.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canon, parseCanon } from '../src/canon.js';
import { signOrder } from '../src/chain.js';
import { many } from './lands-seat.js';
import { person } from './keepers-bench.js';
import { dice } from './keepers-sim.js';
import { Group, RICH } from './shared-lib.js';

const J = JSON.stringify;
/** Asks for one part after another without waiting, and counts what was said of each. */
function builder(G, p, spots) { const said = new Map(); let n = 0; return { said, ask() { const id = p.address + ' ' + n++; said.set(id, null); p.world.take({ args: { parts: [spots.shift()] }, id, name: 'place_parts', t: 'tool' }); }, look() { for (const m of p.of('toolResult')) if (said.has(m.id)) said.set(m.id, m); } }; }
const stand = (p, plot) => p.world.player.seat.page.world.parts(plot).length;

test('the same key in two browsers: the later one has the land, the first says that it is played elsewhere and gives no order; asked for, the land comes back; every order is applied once or refused in words', async (t) => {
  const G = await Group.make({ data: RICH, seed: 'twice' }), o = await G.open(2); await G.settle(o, 'Other'); const a = await G.open(1, { address: 'home' }); await G.settle(a, 'Ada'); await G.run(3000); const { plot } = a, spots = many({ seat: a.world.player.seat }, 60), A = builder(G, a, spots);
  for (let k = 0; k < 5; k++) { A.ask(); await G.run(1000); } const b = await G.open(1, { address: 'away' }); b.world.join('Ada'); const B = builder(G, b, spots); for (let k = 0; k < 8 && !a.shared.elsewhere; k++) { A.ask(); await G.run(1000); }
  const s = await G.until(() => a.shared.elsewhere, 20); assert.equal(b.shared.elsewhere, false); await G.until(() => b.live, 30); await G.run(2000); assert.equal(b.plot, plot); assert.equal(a.info.phase, 'watching'); const { written } = a.world.player.keeper.stats; for (let k = 0; k < 6; k++) { A.ask(); B.ask(); await G.run(1000); } await G.run(25000);
  const count = (X) => { X.look(); const l = [...X.said.values()]; assert.ok(l.every((m) => m !== null), 'each is answered'); for (const m of l) if (!m.ok) assert.ok(!/undefined|chain\./.test(m.error), m.error); return l.filter((m) => m.ok).length; };
  const done = count(A) + count(B), unsure = [...A.said.values()].filter((m) => !m.ok && /may still be applied/.test(m.error)).length, made = stand(o, plot); t.diagnostic(`${made} parts stand; ${done} answered as done, ${unsure} may have been`); assert.ok(made >= done && made <= done + unsure, `${made} made, ${done} said`); assert.equal([...B.said.values()].filter((m) => m.ok).length, 6); assert.ok([...A.said.values()].slice(-6).every((m) => /being played on another computer/.test(m.error))); await G.same([o, b]);
  // (it goes on seeing the World, what the other page does in it too, and writes none of it)
  await G.same([o, a, b]); assert.ok(a.node.head.height >= o.node.head.height - 2); assert.equal(stand(a, plot), made); assert.equal(a.world.player.keeper.stats.written, written); a.world.again(); const back = await G.until(() => b.shared.elsewhere, 20); assert.equal(a.shared.elsewhere, false); await G.until(() => a.live, 30); t.diagnostic(`told after ${s} s, and ${back} s`); await G.run(20000); assert.equal(a.shared.elsewhere, false); assert.equal(b.shared.elsewhere, true); const r = await a.build(1); assert.ok(r.ok, r.error); assert.equal(a.plot, plot); await G.same([o, a]); assert.equal(o.shared.others, 1); G.close();
});

test('the page that lost the land goes on showing the World as it is, whether others are there or only the page that has the land; and says so when it cannot', async () => {
  for (const others of [1, 0]) {
    const G = await Group.make({ data: RICH, seed: 'watch' + others }), there = []; if (others) { const o = await G.open(2); await G.settle(o, 'Other'); there.push(o); }
    const a = await G.open(1, { address: 'home' }); await G.settle(a, 'Ada', 150); await G.run(3000); const b = await G.open(1, { address: 'away' }); b.world.join('Ada'); await G.until(() => a.shared.elsewhere, 20); await G.until(() => b.live, 30); await G.run(3000); there.push(a, b);
    const { written } = a.world.player.keeper.stats, { plot } = b, was = a.parts(plot).length, shown = a.of('state').length, { opened } = a.world.stats().shared.traffic; assert.ok((await b.build(2)).ok); await G.until(() => a.parts(plot).length === was + 2, 3);
    for (let i = 0; i < 90; i++) { await G.run(1000); await G.same(there); assert.ok(b.node.head.height - a.node.head.height <= 3, `${b.node.head.height} there, ${a.node.head.height} here`); } assert.ok(a.of('state').length > shown + 60);
    if (others) { there[0].world.take({ t: 'chat', text: 'hello' }); await G.run(500); assert.equal(a.of('event').filter((m) => m.kind === 'chat').at(-1)?.text, 'hello'); }
    // the other page closed: this one takes nothing by itself, and keeps its connection
    b.close(); await G.run(120000); assert.equal(a.shared.elsewhere, true); assert.equal(a.world.player.keeper.stats.written, written); assert.equal(a.world.stats().shared.traffic.opened, opened); if (others) await G.same([there[0], a]);
    G.place.stop(); await G.until(() => /does not answer.*as it was/.test(a.shared.away), 30); await G.place.start(); await G.until(() => a.shared.away === '', 60); a.world.again(); await G.until(() => a.info.phase === 'live', 30); const r = await a.build(1); assert.ok(r.ok, r.error); assert.equal(a.plot, plot); G.close();
  }
});

test('the page that lost the land goes on though its words in the open room are lost: the others name it to the one that has the land, and with nobody else there it says them again', async () => {
  for (const others of [1, 0]) {
    const G = await Group.make({ data: RICH, seed: 'unheard' + others }), there = []; if (others) { const o = await G.open(2); await G.settle(o, 'Other'); there.push(o); } const a = await G.open(1, { address: 'home' }); await G.settle(a, 'Ada', 150); await G.run(3000);
    let lost = 0; const till = G.clock.now + 45000;
    G.place.drop = (m, room, who) => { if (m.open !== true || who !== 'home' || G.clock.now > till) return false; lost++; return true; };
    const b = await G.open(1, { address: 'away' }); b.world.join('Ada'); await G.until(() => a.shared.elsewhere, 20); await G.until(() => b.live, 30); if (!others) await G.run(75000); await G.run(12000); assert.ok(lost > 0);
    for (let i = 0; i < 30; i++) { await G.run(1000); assert.ok(b.node.head.height - a.node.head.height <= 3, `${others} there: ${b.node.head.height} there, ${a.node.head.height} here`); } await G.same([...there, a, b]); G.close();
  }
});

test('several browsers behind one address, whose words in the open room are few: the page that lost the land keeps up with the one that has it, whichever land wrote the blocks it lacks', async () => {
  // (lives of a search in which it stood still for good: it asked the other lands, which do not hear it, or its twin was ahead and had written nothing since it last said where it was)
  for (const seed of ['tw2', 'tw42', 'tw46', 'tw49']) {
    const G = await Group.make({ data: RICH, seed }), open = async (k, name, i = k) => { const p = await G.open(k, { address: 'house/' + i }); p.world.join(name); return p; }, rnd = dice('tw ' + seed.slice(2)), some = (n) => Math.floor(rnd() * n);
    const a = await open(1, 'Ada'); await G.until(() => a.plot !== null && a.live, 90); const all = [a, await open(2, 'Bea'), await open(3, 'Cy')]; await G.until(() => all.every((p) => p.live && p.plot !== null), 150);
    if (rnd() < 0.5) { G.place.stop(); await G.run(3000 + some(9000)); await G.place.start(); await G.until(() => all.every((p) => p.live && p.shared.away === ''), 120); } await G.run(some(60000)); const w = await G.open(9, { address: 'house/9' }); await G.run(some(8000)); w.close();
    const b = await open(1, 'Ada', 7); await G.until(() => a.shared.elsewhere, 40); await G.until(() => b.live, 60); let behind = 0; for (let i = 0; i < 90; i++) { await G.run(1000); behind = b.node.head.height - a.node.head.height > 3 ? behind + 1 : 0; assert.ok(behind <= 12, `${seed}, ${i} s: ${b.node.head.height} there, ${a.node.head.height} here`); } await G.same([a, b]); G.close();
  }
});

test('an order that the page losing the land gave in the last moment, and only the page that takes it back heard, reaches the others too: they can hold none of the orders after it before', async () => {
  for (const when of ['before', 'after']) {
    const G = await Group.make({ data: RICH, seed: 'between ' + when }), o = await G.open(2); await G.settle(o, 'Other'); const a = await G.open(1, { address: 'home' }); await G.settle(a, 'Ada'); await G.run(3000); const b = await G.open(1, { address: 'away' }); b.world.join('Ada'); await G.until(() => a.shared.elsewhere, 20); await G.until(() => b.live, 30); await G.run(5000);
    // (what the page that has the land signs by itself, as its last word: nobody but the other page of the key hears it)
    const last = async () => { const N = a.node, me = await person(1); let like = null; for (let h = N.head.height; like === null; h--) like = parseCanon(await N.block(h)).orders.find((x) => x.signer === me.pub && x.kind === 'call') ?? null; const { entry, input, kind, program } = like, { next } = N.seqs(me.pub); a.world.player.keeper.take('f'.repeat(64), 'order\n' + canon(await signOrder(me, N.genesisHash, next, { entry, input, kind, program }))); await a.world.player.keeper.idle(); assert.equal(N.seqs(me.pub).next, next + 1, 'its node holds it'); };
    b.close(); await G.run(3000); if (when === 'before') await last(); a.world.again(); await G.until(() => a.live, 60); if (when === 'after') await last();
    const from = G.clock.now, was = o.parts(a.plot).length, r = await a.build(1); assert.ok(r.ok, r.error); await G.until(() => o.parts(a.plot).length === was + 1, 5); assert.ok(G.clock.now - from < 12000, `${when}: ${(G.clock.now - from) / 1000} s`); await G.same([o, a]); G.close();
  }
});

test('whatever their clocks say, the one that came later has the land, and only one of them plays', async () => {
  for (const [home, away] of [[0, 0], [20000, -20000], [-20000, 20000]]) {
    const G = await Group.make({ seed: 'skew' + home }), o = await G.open(2); await G.settle(o, 'Other'); const a = G.page(1, { address: 'home' }); a.skew = home; await a.open(); await G.settle(a, 'Ada'); await G.run(30000); const b = G.page(1, { address: 'away' }); b.skew = away; await b.open(); b.world.join('Ada'); await G.run(40000);
    assert.deepEqual([a.shared.elsewhere, b.shared.elsewhere], [true, false], J([home, away])); await G.run(60000); assert.deepEqual([a.shared.elsewhere, b.shared.elsewhere], [true, false]); assert.equal(b.info.phase, 'live'); await G.same([o, b]); a.world.again(); await G.run(30000); assert.deepEqual([a.shared.elsewhere, b.shared.elsewhere], [false, true], J([home, away])); G.close();
  }
});

test('his page loses the relay, he plays the land on another computer and closes that again: his page, back, is told at once that the land was played elsewhere, and what he orders after taking it back stands', async () => {
  // late: the relay began again and his page finds it later than all; cut: his page lost it first, and the relay began again only after the other computer was closed: it comes back together with the others
  for (const [what, seed] of [['late', 0], ['late', 6], ['cut', 1], ['cut', 6]]) {
    const G = await Group.make({ data: RICH, seed: 'gone ' + what + seed }), pages = []; for (let k = 1; k <= 3; k++) { const p = await G.open(k, { address: 'house/' + k }); await G.settle(p, 'P' + k, 200); pages.push(p); } await G.run(125000 + 1000 * seed); const [a, b] = pages, { plot } = a, one = () => { const h = Math.min(...pages.map((p) => p.node.head.height)); return new Set(pages.map((p) => p.node.hashAt(h))).size === 1; };
    if (what === 'late') G.place.stop(); G.place.cut.add(a.address); for (const s of [...G.place.sockets]) if (s.who === a.address) s.end(); await G.run(3000 + 1000 * seed); if (what === 'late') await G.place.start();
    const c = await G.open(1, { address: 'away' }); c.world.join('P1'); await G.until(() => c.live && c.plot === plot, 100); await G.run(20000); c.close(); if (what === 'cut') { G.place.stop(); await G.run(4000); } G.place.cut.clear(); if (what === 'cut') await G.place.start();
    await G.until(() => a.world.stats().shared.connected, 60); const told = await G.until(() => a.shared.elsewhere, 30); assert.ok(told <= 12, `${what} ${seed}: told after ${told} s`); a.world.again(); await G.until(() => a.live && one() && a.shared.away === '', 30); const had = b.parts(plot).length; for (let i = 0; i < 4; i++) { const r = await a.build(); assert.ok(r.ok, r.error); await G.run(2000); } await G.run(5000); await G.same(); assert.equal(b.parts(plot).length, had + 4); G.close();
  }
});

test('both open at once; and one that reloads while the other waits: one has the land, never both and never none', async () => {
  const G = await Group.make({ seed: 'once' }), o = await G.open(2); await G.settle(o, 'Other'); const a = G.page(1, { address: 'home' }), b = G.page(1, { address: 'away' }); await Promise.all([a.open(), b.open()]); a.world.join('Ada'); b.world.join('Ada'); await G.run(60000); const one = () => [a, b].filter((p) => p.world !== null && !p.shared.elsewhere); assert.equal(one().length, 1); assert.equal(one()[0].info.phase, 'live');
  const [x] = one(), y = x === a ? b : a; assert.equal(y.shared.coming, '', 'the one that has it not shows the World all the same, with the way to take the land back'); assert.ok(y.of('welcome').length > 0); assert.equal(y.shared.elsewhere, true); y.close(); await G.run(3000); await y.open(); y.world.join('Ada'); await G.run(60000); assert.deepEqual(one(), [y]); y.close(); await G.run(20000); assert.equal(x.shared.elsewhere, true, 'it does not take it by itself'); x.world.again(); await G.run(20000); assert.equal(x.info.phase, 'live'); assert.ok(x.plot !== null); await G.same([o, x]); G.close();
});
