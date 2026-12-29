// Who comes into a World in which others are, and hears none of them yet (blockchain/CONTRACT.md, "Row 12c5b"), in simulated time: he waits and is told why, and neither writes nor claims; he waits for nobody where nobody is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { thereText } from '../relay/wire.js';
import { person } from './keepers-bench.js';
import { Group, RICH, house, one } from './shared-lib.js';

const WAITS = /^Others are in the World now, but this page does not hear them yet\. It waits/;
/** A connection to the relay that says it is the land of `key`, signed by `by`, and asks the line every ten seconds. */
async function claims(G, key, by = key) {
  const me = await person(key), signer = await person(by); let guest = null, id = 1; const heard = [];
  guest = G.place.desk.guest((t) => { const m = JSON.parse(t); heard.push(m); if (m[1] === 1) me && signer.sign(thereText(G.pin.genesis, m[2].you)).then((sig) => guest.hear(JSON.stringify(['here', ++id, me.pub, sig, ['ab'.repeat(32), 1, 'cd'.repeat(64)]]))); });
  const ask = () => { guest.hear(JSON.stringify(['read', id === 1 ? 1 : ++id, 1])); G.clock.add(ask, 10000); }; ask(); await G.run(500); return heard;
}

test('a newcomer whose words in the open room are lost while others play: he neither writes nor claims a land, is told why he waits, and no order of his is taken; once he hears them he is with them and gets a land', async (t) => {
  const { G, pages } = await house(3, { seed: 'lost words' }); await G.run(125000); let deaf = true; G.place.drop = (m) => deaf && m.open === true;
  const d = await G.open(9, { address: 'house/9' }); d.world.join('Dan');
  await G.run(12000); for (let i = 0; i < 60; i++) { await G.run(1000); assert.equal(d.plot, null); assert.equal(d.info.phase, 'listening'); assert.equal(d.info.unmet, 'there'); assert.match(d.shared.coming + d.shared.away, WAITS); assert.equal(d.world.player.keeper.stats.written, 0); assert.ok(one([...pages, d])); }
  const r = await d.tool('set_land_info', { name: 'Dan' }, 5); assert.equal(r.ok, false); assert.match(r.error, /does not hear yet those who are in the World, and until it does no order can be given\. Nothing was done/); const look = await d.tool('get_world', {}, 5); assert.ok(look.ok, look.error);
  deaf = false; const heard = await G.until(() => d.live, 90), s = await G.settle(d, 'Dan', 120); t.diagnostic(`with them ${heard} s after his words pass again, his land ${s} s later`); assert.equal(d.shared.away, ''); await G.run(2000); await G.same(); assert.ok(pages.every((p) => p.plot !== d.plot && p.shared.others === 3)); assert.equal(d.world.stats().wrong, null); G.close();
});

test('in a World so young that its last copy names no land yet, whoever takes part is waited for as well: he plays in no World of his own and claims no land that another has', async () => {
  const { G, pages } = await house(2, { seed: 'young' }); assert.deepEqual(G.place.desk.info.line.map((x) => x.holders.length), [0]); G.place.drop = (m) => m.open === true; const d = await G.open(9, { address: 'house/9' }); d.world.join('Dan');
  await G.run(12000); for (let i = 0; i < 20; i++) { await G.run(1000); assert.equal(d.info.phase, 'listening'); assert.equal(d.info.unmet, 'there'); assert.equal(d.plot, null); } assert.equal(d.world.player.keeper.stats.written, 0);
  G.place.drop = null; await G.settle(d, 'Dan', 120); await G.run(2000); await G.same(); assert.equal(new Set([...pages, d].map((p) => p.plot)).size, 3); G.close();
  // (and who comes second into a World just founded is not held up by it)
  const N = await Group.make({ data: RICH, seed: 'second' }), a = await N.open(1); await N.settle(a, 'Ada'); const b = await N.open(2), s = await N.settle(b, 'Ben'); assert.ok(s < 20, s + ' s'); await N.same(); N.close();
});

test('his words in the open room take long to get there, for others behind the same address have said much: a question on its way is not said again, and what he may say is left for his claim', async () => {
  const { G } = await house(3, { seed: 'slow words' }); await G.run(125000); G.place.drop = (m) => (m.open === true ? 14000 : false); const d = await G.open(9, { address: 'other' }); d.world.join('Dan');
  const s = await G.settle(d, 'Dan', 120); assert.ok(s < 75, s + ' s'); const { open } = d.world.stats().shared.link; assert.ok(open <= 7, open + ' words in the open room'); await G.same(); G.close();
});

test('three of one house come at once to a fourth, and their words in the open room are more than the relay takes: none says anything again while a word of his is still on its way, and each has his land within a minute', async (t) => {
  const lands = []; for (const seed of ['three 2', 'three 3', 'three 8']) {
    const G = await Group.make({ data: RICH, seed }); G.place.again = true; const a = await G.open(1, { address: 'house/1' }); await G.settle(a, 'Ana', 200); const from = G.clock.now, refused = G.place.refused.open ?? 0, come = []; for (const k of [2, 3, 4]) { const p = await G.open(k, { address: 'house/' + k }); p.world.join('P' + k); come.push(p); }
    await G.until(() => come.every((p) => p.live && p.plot !== null), 200); const s = Math.round((G.clock.now - from) / 1000); lands.push(s); assert.ok(s <= 60, s + ' s'); assert.ok(G.place.refused.open - refused <= 20, G.place.refused.open + ' refused'); for (const p of come) assert.ok(p.world.stats().shared.link.open <= 8); await G.run(3000); await G.same(); G.close();
  }
  t.diagnostic('the last land after ' + lands.join(', ') + ' s');
});

test('the land he asks closes at that moment, and others are there: he asks another soon, though his words may be slow', async () => {
  for (const seed of ['asked 1', 'asked 2']) {
    const { G, pages } = await house(4, { seed }); await G.run(125000); let hit = null; const pubs = new Map(); for (const p of pages) pubs.set((await person(p.key)).pub, p); G.place.drop = (m, room, who) => { const x = who === 'house/9' && m.data[0] === 'a' ? JSON.parse(m.data.slice(1)) : {}, to = hit === null ? (x.to ?? []).find((t) => t[1].startsWith('ask')) : undefined; if (to !== undefined) { hit = to[0]; G.clock.add(() => pubs.get(hit).close(), 0); } return to !== undefined; };
    const d = await G.open(9, { address: 'house/9' }); d.world.join('Dan'); const s = await G.until(() => d.live, 90); assert.notEqual(hit, null); assert.ok(s < 16, s + ' s'); G.close();
  }
});

test('a World just founded, and a key without a land that takes part and says nothing: who comes first waits three quarters of a minute for it, no more', async () => {
  const G = await Group.make({ data: RICH, seed: 'young silent' }); await claims(G, 70); const a = await G.open(1), s = await G.until(() => a.info.phase === 'live', 90); assert.ok(s > 40 && s < 60, s + ' s'); G.close();
});

test('one who hears none of them for all that time goes on after two and a half minutes, and is told that others are there and that what he orders may not stand', async () => {
  const { G, pages } = await house(2, { seed: 'deaf' }); await G.run(125000); G.place.mute.add('house/1'); G.place.mute.add('house/2'); const d = await G.open(9, { address: 'house/9' }); d.world.join('Dan');
  const s = await G.until(() => d.info.phase === 'live', 200); assert.ok(s > 140 && s < 175, s + ' s'); await G.run(25000); assert.match(d.shared.away, /Others are in the World now, but this page does not hear them: what you order now may not stand/);
  G.place.mute.clear(); await G.until(() => one([...pages, d]) && d.shared.away === '' && pages.every((p) => p.live), 200); await G.run(1000); await G.same(); G.close();
});

test('nobody is waited for where nobody is: in a World everybody left just now, in one that sleeps, and when only the page of another computer with the same key or somebody without a land is there', async () => {
  for (const [what, away] of [['just now', 5000], ['asleep', 3600000]]) { const { G, pages } = await house(2, { seed: 'left ' + what }); await G.run(65000); for (const p of pages) p.close(); await G.run(away); const p = pages[0]; await p.open(); p.world.join('P1'); const s = await G.until(() => p.live, 60); assert.ok(s < 12, `${what}: ${s} s`); G.close(); }
  const { G, pages } = await house(1, { seed: 'twin' }); await G.run(65000); const [a] = pages, b = await G.open(1, { address: 'away' }); b.world.join('P1'); assert.ok(await G.until(() => b.live, 60) < 12); await G.until(() => a.shared.elsewhere, 20); b.close(); a.close(); await G.run(1000);
  // (a key without a land, one that says it is a land and cannot sign for it, and a land that asks no more: none of them counts)
  const free = await claims(G, 70), false1 = await claims(G, 1, 70); await G.run(1000); assert.equal(free.at(-1)[0], 'line'); assert.equal(false1.at(-1)[0], 'line'); const c = await G.open(9, { address: 'c' }); assert.equal(c.info.unmet, ''); assert.ok(await G.until(() => c.live, 60) < 12); G.close();
});

test('a land that is connected and says nothing to the others holds up who comes for two and a half minutes at most; one that stopped asking counts no more', async () => {
  const { G, pages } = await house(2, { seed: 'silent' }); await G.run(65000); for (const p of pages) p.close(); await G.run(1000); await claims(G, 2); const [a] = pages; await a.open(); a.world.join('P1'); const s = await G.until(() => a.info.phase === 'live', 200); assert.ok(s > 140 && s < 175, s + ' s'); a.close(); G.close();
});
