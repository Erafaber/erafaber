// The place that joins the players goes away and comes back (blockchain/CONTRACT.md, "Row 12c5b", "When the place that joins them is away"), and nodes that are cut off, in simulated time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fillText } from '../relay/wire.js';
import { Group, RICH } from './shared-lib.js';

const J = JSON.stringify;
async function people(n, o) { const G = await Group.make(o), pages = []; for (let k = 1; k <= n; k++) { const p = await G.open(k); await G.settle(p, 'P' + k); pages.push(p); } return { G, pages }; }
const plots = (pages) => J(pages.map((p) => p.plot));

test('the relay is killed and started again on what it kept: told within 30 s, orders are refused in plain words once the page may not write, told when it is back, no reload, nobody\'s land changes', async (t) => {
  const { G, pages } = await people(3, { data: RICH, seed: 'killed' }); await G.run(40000); const was = plots(pages), [a, b] = pages; G.place.stop();
  const s = await G.until(() => pages.every((p) => /does not answer/.test(p.shared.away)), 30); t.diagnostic(`told after ${s} s`); const { height } = a.node.head;
  await G.until(() => pages.every((p) => p.info.phase === 'offline'), 400); for (const p of pages) assert.match(p.shared.away, /no order can be given until it is back/); const top = Math.max(...pages.map((p) => p.node.head.height)), copy = G.place.took.at(-1).height; assert.ok(top <= copy + 120, `${top}, ${copy}`); assert.ok(top >= height);
  const no = await a.build(1); assert.equal(no.ok, false); assert.match(no.error, /does not answer.*Nothing was done/); assert.ok((await a.tool('get_land')).ok, 'what is there can still be looked at'); a.world.take({ t: 'chat', text: 'anybody?' }); await G.run(300); assert.match(a.of('error').at(-1).message, /Nobody can hear you now/);
  await G.run(120000); assert.ok(Math.max(...pages.map((p) => p.node.head.height)) === top, 'it stands still'); await G.place.start(); const back = await G.until(() => pages.every((p) => p.live && p.shared.away === ''), 90); t.diagnostic(`all back ${back} s after it`); assert.ok(pages.every((p) => p.lines.some((x) => /with the World again/.test(x))));
  await G.run(5000); await G.same(); assert.equal(plots(pages), was); const yes = await b.build(2); assert.ok(yes.ok, yes.error); await G.until(() => pages.every((p) => p.parts(b.plot).length === 2), 5); await G.run(70000); await G.same(); assert.ok(G.place.took.at(-1).height > copy); assert.deepEqual(pages.map((p) => p.world.stats().wrong), [null, null, null]); G.close();
});

test('the relay comes back within a minute: the World went on in each page alone, and they are together again', async () => {
  const { G, pages } = await people(3, { data: RICH, seed: 'short' }); await G.run(20000); const was = plots(pages); G.place.stop(); await G.run(45000); await G.place.start(); await G.until(() => pages.every((p) => p.live && p.shared.away === ''), 60); await G.run(20000); await G.same(); assert.equal(plots(pages), was); assert.ok(pages.every((p) => p.shared.others === 2)); G.close();
});

test('a driver that begins anew while the relay is away (the computer slept, or the land changed pages): once the relay is there again the page plays, and says no more that it waits', async () => {
  const { G, pages } = await people(2, { data: RICH, seed: 'anew' }), [a] = pages; await G.run(20000); G.place.stop(); await G.until(() => pages.every((p) => p.info.phase === 'offline'), 400); assert.match(a.shared.away, /no order can be given until it is back/);
  a.world.player.keeper.wake(); await G.run(2000); await G.place.start(); await G.until(() => pages.every((p) => p.live && p.shared.away === ''), 90); await G.run(5000); const r = await a.build(1); assert.ok(r.ok, r.error); await G.same(); G.close();
});

test('the relay lost all it kept: the pages say so and wait, and go on when it is filled', async () => {
  const { G, pages } = await people(2, { seed: 'lost' }); await G.run(65000); const was = plots(pages), node = pages[0].node, shelf = async (fn) => { const { SocketShelf } = await import('../relay/client.js'), { codec } = await import('../relay/codec-node.js'); let guest = null, r; const c = new SocketShelf({ codec, node: () => node, send: (x) => { guest.hear(x); }, signer: G.founder }); guest = G.place.desk.guest((x) => c.hear(x)); fn(c).then((x) => { r = x; }, (e) => { r = e; }); await G.until(() => r !== undefined); return r; }, last = await shelf((c) => c.last()); last.height = node.hashAt(120) === last.hash ? 120 : 60; G.place.stop(); G.place.storage.m.clear(); await G.run(5000); await G.place.start(); await G.run(400000);
  for (const p of pages) { assert.notEqual(p.shared.away + p.warned, '', J(p.told.slice(-3))); const no = await p.build(1); assert.equal(no.ok, false); }
  // whoever runs it puts back what it kept (fill.mjs does it with a copy)
  const { line, number } = G.place.desk.info; assert.equal(line.length, 0); const say = { hash: last.hash, height: last.height, number }, r = await shelf(async (c) => c.fill(say, await G.founder.sign(fillText(G.pin.genesis, say)), last.body)); assert.equal(r.why, undefined, J(r)); await G.until(() => pages.every((p) => p.live && p.shared.away === '' && p.warned === ''), 90); await G.run(5000); await G.same(); assert.equal(plots(pages), was); assert.ok((await pages[0].build(1)).ok); G.close();
});

test('a page alone cut off from the relay says so and never that all is well; the others go on; when it is joined again it takes the World of the others', async (t) => {
  const { G, pages } = await people(3, { data: RICH, seed: 'cut' }); await G.run(70000); const was = plots(pages), [a, b, c] = pages; G.place.cut.add(a.address); for (const s of [...G.place.sockets]) if (s.who === a.address) s.end();
  const s = await G.until(() => a.shared.away !== '', 30); t.diagnostic(`told after ${s} s`); for (let k = 0; k < 20; k++) { await G.run(15000); assert.notEqual(a.shared.away, ''); } assert.ok(b.node.head.height > a.node.head.height); await G.same([b, c]); assert.equal(b.shared.away, '');
  G.place.cut.clear(); await G.until(() => a.live && a.shared.away === '', 90); await G.run(5000); await G.same(); assert.equal(plots(pages), was); G.close();
});

test('a connection that stands still without closing is given up and opened again', async () => {
  const { G, pages } = await people(2, { seed: 'still' }); await G.run(20000); const [a] = pages; G.place.cut.add(a.address); await G.until(() => a.shared.away !== '', 30); const { opened } = a.world.stats().shared.traffic; await G.run(30000); G.place.cut.clear(); await G.until(() => a.live && a.shared.away === '', 60); assert.ok(a.world.stats().shared.traffic.opened > opened); await G.run(5000); await G.same(); G.close();
});

test('messages of the players that are not passed on: a page whose words nobody hears is not told that others are with it, and the World is one again after', async () => {
  const { G, pages } = await people(2, { seed: 'mute' }); await G.run(30000); const [a, b] = pages; for (const p of pages) G.place.mute.add(p.address); await G.run(120000); for (const p of pages) assert.equal(p.shared.others, 0); G.place.mute.clear(); await G.run(150000); await G.same([a, b]); assert.deepEqual(pages.map((p) => p.shared.others), [1, 1]); G.close();
});
