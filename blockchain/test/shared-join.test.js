// Several people in one World (blockchain/CONTRACT.md, "Row 12c5b", "What must hold"), in simulated time: coming in, playing, leaving and coming back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { founding } from '../relay/found.mjs';
import { sha256 } from '../src/sha256.js';
import { LAND_NUMBERS } from '../game/lands-numbers.js';
import { CHAT } from '../tab/shared.js';
import { DATA, Group, RICH, Page, Place } from './shared-lib.js';

const J = JSON.stringify;
/** `n` people, each with a land. */
async function people(n, o) { const G = await Group.make(o), pages = []; for (let k = 1; k <= n; k++) { const p = await G.open(k); await G.settle(p, 'P' + k); pages.push(p); } return { G, pages }; }

test('three come in one after the other and each gets a land; an order in one is seen in the others within 3 s; chat goes to who is there, under the name of the land', async () => {
  const G = await Group.make({ data: RICH, seed: 'three' }), pages = []; await G.run(5000);
  for (const [key, name] of [[1, 'Ada'], [2, 'Bob'], [3, 'Cleo']]) {
    const p = await G.open(key), came = await G.until(() => p.live, 20); assert.ok(came < 12, 'within ' + came + ' s'); const said = p.told.filter((e) => e.type === 'shared').map((e) => e.coming); assert.notEqual(said[0], '', 'told how far it is from the first moment'); assert.equal(said.at(-1), ''); if (key === 1) assert.equal(new Set(said).size, 3, 'with nobody there, also that the World is here and others are asked for'); assert.equal(p.page.length, 0, 'nothing is shown before it joins');
    pages.push(p); await G.settle(p, name); await G.run(2000);
  }
  assert.equal(new Set(pages.map((p) => p.plot)).size, 3); await G.same();
  for (const p of pages) { const had = pages.map((q) => q.parts(p.plot).length), r = await p.build(3); assert.ok(r.ok, r.error); const s = await G.until(() => pages.every((q, i) => q.parts(p.plot).length === had[i] + 3), 3); assert.ok(s <= 3); }
  await G.same(); assert.deepEqual(pages.map((p) => p.shared.others), [2, 2, 2]);
  const [a, b, c] = pages; a.world.take({ t: 'chat', text: '  hello\u202e <b>all</b>\u0007 ' + 'x'.repeat(300) }); await G.run(500);
  for (const p of pages) { const said = p.of('event').filter((m) => m.kind === 'chat'); assert.equal(said.length, 1); assert.equal(said[0].name, 'Ada'); assert.match(said[0].text, /^hello  <b>all<\/b> {2}x+$/); assert.equal(said[0].text.length, 200); }
  b.world.take({ t: 'chat', text: 'one' }); b.world.take({ t: 'chat', text: 'two' }); await G.run(500); assert.deepEqual(c.of('event').filter((m) => m.kind === 'chat').map((m) => m.text).slice(1), ['one']); assert.deepEqual(b.of('error').map((m) => m.message), ['Slow down with the chat.']);
  // the pace is a wait, not an end: after it the next line goes
  await G.run(CHAT.gap); b.world.take({ t: 'chat', text: 'three' }); await G.run(500); assert.deepEqual(c.of('event').filter((m) => m.kind === 'chat').map((m) => m.text).slice(1), ['one', 'three']); assert.equal(b.of('error').length, 1);
  assert.deepEqual(pages.map((p) => p.world.stats().wrong), [null, null, null]); G.close();
});

test('whichever page is closed, the others go on; its land stays, and it comes back within ten seconds', async (t) => {
  for (const who of [0, 1, 2]) {
    const { G, pages } = await people(3, { data: RICH, seed: 'leaves' }); await G.run(4000); const p = pages[who], plot = p.plot, r = await p.build(2); assert.ok(r.ok); await G.run(1500); const others = pages.filter((q) => q !== p), { height } = p.node.head; p.close();
    await G.run(60000); assert.ok(others[0].node.head.height >= height + 30, 'the World went on by ' + (others[0].node.head.height - height)); await G.same(); const built = await others[0].build(1); assert.ok(built.ok, built.error);
    await p.open(); const s = await G.until(() => p.live, 20); t.diagnostic(`${who}: back after ${s} s`); assert.ok(s < 11); p.world.join('P' + p.key); await G.run(3000); assert.equal(p.plot, plot); assert.equal(p.parts(plot).length, 2); await G.same(); assert.equal(new Set(pages.map((q) => q.plot)).size, 3); assert.ok(p.told.every((e) => e.type !== 'aside')); G.close();
  }
});

test('all close and one opens again: the World goes on from his own last block, and he is told how long it stood; who opens first after hours with nothing of his own takes the last copy', async (t) => {
  const { G, pages } = await people(3, { data: RICH, seed: 'sleep' }), [a, b, c] = pages; await G.run(70000); const r = await c.build(4); assert.ok(r.ok); await G.run(2500); const { hash, height } = c.node.head, plot = c.plot; for (const p of pages) p.close();
  await G.run(3 * 3600000); await c.open(); c.world.join('P3'); await G.until(() => c.live, 20); assert.equal(c.node.hashAt(height), hash); await G.run(3000); assert.ok(c.node.head.height > height); assert.equal(c.parts(c.plot).length, 4); assert.ok(c.lines.some((x) => /the World stood still for 3 hours/.test(x)), J(c.lines)); assert.equal(c.shared.others, 0);
  await a.open(); a.world.join('P1'); await G.until(() => a.live, 20); await G.run(65000); await G.same(); assert.equal(a.parts(c.plot).length, 4); assert.ok(G.place.took.at(-1).height > height); c.close(); a.close(); await G.run(7200000);
  const d = await G.open(4); d.world.join('Dan'); const slow = await G.settle(d, 'Dan', 150); t.diagnostic('a land after ' + slow + ' s with nobody else there'); assert.ok(d.lines.some((x) => /so the World goes on slowly until yours is there/.test(x)), J(d.lines)); assert.ok(!d.lines.some((x) => /look at get_land/i.test(x))); assert.ok(d.node.head.height > height); assert.equal(d.parts(plot).length, 4, 'what a copy held is there');
  await b.open(); b.world.join('P2'); await G.until(() => b.live, 30); await G.run(3000); await G.same(); assert.notEqual(b.plot, d.plot); G.close();
});

/** What is told as a notice is told to who sees the World: after the first welcome. */
const after = (p, text) => { const at = p.page.findIndex(({ m }) => m.t === 'event' && m.kind === 'notice' && text.test(m.text)), seen = p.page.findIndex(({ m }) => m.t === 'welcome'); return seen >= 0 && at > seen; };

test('back on a slow line after a minute and more: his page holds the World back while the relay\'s last copy is ahead of it, never shows the one he left as if it were now, and says how far it has got', async (t) => {
  const delay = 900; for (const seed of ['thin', 'thin 2']) {
    const { G, pages: [a, b] } = await people(2, { seed }); await G.run(65000); a.close(); const { height } = b.node.head; await G.until(() => b.node.head.height > height + 72 && b.info.copy.height > height + 10, 200); G.place.delay = delay; await a.open(); a.world.join('P1'); const early = [];
    const s = await G.until(() => { if (a.info.copy !== null && a.node.head.height < a.info.copy.height && a.shared?.coming === '') early.push([a.node.head.height, a.info.copy.height]); return a.live; }, 90);
    assert.deepEqual(early, [], seed + ': the World shown before this page was at the last copy'); assert.ok(a.told.some((e) => e.type === 'shared' && /^Catching up with the World: \d+%/.test(e.coming)), J(a.told.filter((e) => e.type === 'shared').map((e) => e.coming))); assert.ok(after(a, /^You are back: your computer ran/), J(a.lines)); t.diagnostic(`${delay} ms each way: with them after ${s} s`); await G.run(5000); await G.same([a, b]); G.close();
  }
});

test('back after writing a block that nobody else has: he is told how far it has got and that he is back, as whoever comes back is; what the others wrote stands', async () => {
  for (const [seed, away] of [['own 1', 60], ['own 2', 300]]) {
    // (his last messages of the rooms reach nobody, so that block is his alone)
    const { G, pages: [a, b] } = await people(2, { seed }); await G.run(65000); G.place.mute.add(a.address); const own = () => b.node.hashAt(a.node.head.height) !== a.node.head.hash;
    await G.until(own, 90); assert.ok(own(), seed); const { hash, height } = a.node.head; a.close(); G.place.mute.clear(); await G.until(() => b.node.head.height > height + away && b.info.copy.height > height + 10, 900); assert.notEqual(b.node.hashAt(height), hash, seed + ': the others went on without it');
    G.place.delay = 900; await a.open(); a.world.join('P1'); await G.until(() => a.live, 90); await G.run(5000); await G.same(); const said = a.told.filter((e) => e.type === 'shared');
    assert.ok(said.some((e) => /^Catching up with the World: \d+%/.test(e.coming) && e.share > 0), seed + ' ' + J(said.map((e) => e.coming))); const back = a.lines.filter((x) => /^You are back: your computer ran the \d+ blocks you missed/.test(x)); assert.equal(back.length, 1, seed + ' ' + J(a.lines)); assert.ok(Math.abs(Number(back[0].match(/\d+/)[0]) - (b.node.head.height - height)) < 20, back[0]); assert.ok(after(a, /^You are back/)); G.close();
  }
});

test('away for longer than the blocks that are kept: he comes back by the last copy, and is told what that means for what the page counts', async () => {
  const { G, pages: [a, b] } = await people(2, { seed: 'long' }); await G.run(65000); a.close(); await G.run(3700000); await a.open(); a.world.join('P1'); const s = await G.until(() => a.live, 40); await G.run(3000);
  assert.ok(a.lines.some((x) => /did not run the last .*What this page counts/.test(x)), J(a.lines)); assert.ok(after(a, /did not run the last/), 'told to who sees the World'); assert.ok(s < 20); await G.same([a, b]); assert.notEqual(a.plot, null); G.close();
});

test('a page of another World, valid and of the same programs, takes nothing from this relay and gives it nothing: it says that the two do not belong together; so does one that had its land when the relay serves another World', async () => {
  const { G, pages: [a] } = await people(2, { data: RICH, seed: 'stray' }), other = founding({ data: RICH, founder: G.founder.pub, now: G.clock.now, seed: sha256('another seed') }), says = /do not belong together/; await G.run(65000); assert.notEqual(other.pin.genesis, G.pin.genesis);
  // a newcomer, and nothing of the relay's World in his browser
  const s = new Page(G, 7); s.pin = other.pin; await s.open(); s.world.join('Stray'); for (let k = 0; k < 40; k++) { await G.run(5000); if (k > 0) assert.match(s.shared.coming, says); assert.equal(s.node.head.height, 0); }
  assert.deepEqual([s.plot, s.of('welcome').length, s.of('state').length], [null, 0, 0]); assert.match((await s.tool('get_land')).error, says); assert.ok(![...s.storage.all.keys()].some((k) => /\/(block|point)\//.test(k)), J([...s.storage.all.keys()])); assert.deepEqual(G.place.refused, {}); s.close();
  // whoever has a land in the World that was kept here goes on with nothing, nor alone, and has it all when his World is kept here again
  const { plot } = a, place = G.place, { height } = a.node.head; G.place = await new Place({ clock: G.clock, genesis: other.genesis, seed: 'other place' }).start(); await G.place.first(G.founder); a.close(); await a.open(); a.world.join('P1'); await G.run(200000); assert.match(a.shared.coming + a.shared.away, says); assert.ok(a.node.head.height <= height + 1); assert.equal(a.of('welcome').length, 0);
  a.close(); G.place.stop(); G.place = place; await a.open(); a.world.join('P1'); await G.until(() => a.live, 20); await G.run(10000); assert.equal(a.plot, plot); await G.same(); G.close();
});

test('whose clock differs from the others\' by 8 s or by 30 s sees the World as soon as anybody: coming back, and coming for the first time while no land is free', async () => {
  const shown = async (G, p, name) => { p.world.join(name); return G.until(() => p.of('welcome').length > 0, 12); };
  for (const skew of [-30000, -8000, 8000, 30000]) {
    const G = await Group.make({ seed: 'clocks' + skew }), a = await G.open(1), b = G.page(2); b.skew = skew; await G.settle(a, 'Ada'); await b.open(); await G.settle(b, 'Bob'); await G.run(30000);
    for (const p of [a, b]) { p.close(); await G.run(20000); await p.open(); await shown(G, p, 'P' + p.key); assert.equal(p.warned, ''); await G.run(3000); assert.ok(p.of('welcome').at(-1).you.plotId !== null); } G.close();
  }
  // in a World whose numbers have a wait of ten minutes between two new lands (the game's have none)
  const G = await Group.make({ data: { ...DATA, lands: { claim: { ...LAND_NUMBERS.claim, every: 600 } } }, seed: 'no land' }), a = await G.open(1); await G.settle(a, 'Ada', 90); await G.run(20000); const c = G.page(2); c.skew = 30000; await c.open(); await shown(G, c, 'Cleo'); await G.run(20000); assert.equal(c.plot, null); assert.equal(c.of('welcome')[0].you.watching, true); assert.notEqual(c.shared.land, ''); await G.same(); G.close();
});

test('another genesis pinned, or programs that were changed, join nothing: the page is told in plain words, nothing is stored and nobody is asked', async () => {
  const G = await Group.make({ seed: 'apart' });
  for (const [pin, data] of [[{ ...G.pin, genesis: 'ab'.repeat(32) }, G.data], [{ ...G.pin, seed: 'cd'.repeat(32) }, G.data], [{ ...G.pin, t0: G.pin.t0 + 1 }, G.data], [G.pin, { ...G.data, texts: { ...G.data.texts, land: G.data.texts.land + '\n// changed\n' } }], [G.pin, DATA], [{ genesis: G.pin.genesis }, G.data]]) {
    const p = new Page(G, 7, { data }); p.data = data; p.pin = pin; await assert.rejects(p.open(), /do not belong together/); assert.equal(p.storage.all.size, 0); await G.run(3000); assert.equal(G.place.sockets.size, 0);
  }
  G.close();
});
