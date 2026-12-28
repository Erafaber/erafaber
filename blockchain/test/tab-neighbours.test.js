// The neighbours of a build for tests (blockchain/tab/neighbours.js): in simulated time they take the World from the shelf, claim lands, trade and fight with the player of the tab, by the commands and tools of SPEC.md alone; and they are
// there again, under their keys, after the page was opened anew.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openWorld } from '../tab/neighbours.js';
import { Browser, RICH } from './tab-lib.js';

const J = JSON.stringify;
/** The browser of tab-lib.js with the World opened by the module of the tests. */
class Among extends Browser {
  opener = openWorld;
  async ask(q, most = 60) { let r = null; this.world.beside.ask(q).then((x) => { r = x; }); await this.until(() => r !== null, most); return r; }
  /** Until neighbour i holds a land that has begun. */
  async lives(i, most = 120) { for (let s = 0; s < most; s++) { const n = (await this.ask({ do: 'list' }))[i]; if (n.begun) return n; await this.run(1000); } throw new Error('neighbour ' + i + ' has no land: ' + J(await this.ask({ do: 'list' }))); }
}

test('two neighbours come to a World of one tab, claim, trade and fight; opened again they are the same and it goes on', { timeout: 100000 }, async (t) => {
  const B = new Among({ data: RICH }); let w = await B.open(); await B.settle('Ada'); const from = B.clock.now; assert.deepEqual(await B.ask({ do: 'list' }), []);
  await B.run(50000); const [bo, cy] = [await B.ask({ do: 'make', name: 'Bo' }), await B.ask({ do: 'make', name: 'Cy' })]; assert.notEqual(bo.pub, cy.pub); const b = await B.lives(0), c = await B.lives(1); t.diagnostic(`both hold a land ${(B.clock.now - from) / 1000} s after the player's began`); assert.equal(new Set([b.plot, c.plot, B.mirror.you.plotId]).size, 3);
  assert.deepEqual([b.name, b.pub], ['Bo', bo.pub]); assert.equal(B.mirror.plots[b.plot].ownerName, 'Bo'); await B.run(3000); const heads = async () => { let all; for (let i = 0; i < 12; i++) { await B.run(150); all = [w.node.head, ...await B.ask({ do: 'list' })].map((x) => x.hash); if (new Set(all).size === 1) break; } return all; }; /* (a block is on its way for some milliseconds) */ assert.equal(new Set(await heads()).size, 1, 'one chain');
  // a trade
  const offer = await B.ask({ do: 'call', i: 0, what: { args: { give: { items: { wood: 5 } }, want: { items: { stone: 3 } } }, tool: 'market_offer' } }); assert.ok(offer.ok, offer.error); await B.run(2500); assert.equal(B.mirror.offers.length, 1); const stone = B.mirror.land.stock.stone, took = await B.tool('market_accept', { offer_id: offer.result.id }); assert.ok(took.ok, took.error); await B.run(4000); assert.equal(B.mirror.land.stock.stone, stone - 3);
  // a fight: armed, then sent at one of his
  const world = await B.tool('get_world'), mine = [...B.mirror.units.values()].filter((u) => u.ownerId === B.mirror.you.id); assert.equal(world.result.lands.filter((l) => l.owner).length, 3);
  const land = await B.ask({ do: 'call', i: 0, what: { args: {}, tool: 'get_land' } }), prey = land.result.units[0].id; w.take({ order: { target: { id: prey, kind: 'unit', plotId: b.plot }, type: 'attack' }, t: 'order', unitIds: mine.map((u) => u.id) }); await B.until(() => B.mirror.events.some((e) => e.kind === 'hit'), 150); await B.until(() => B.mirror.events.some((e) => e.kind === 'kill'), 120); assert.deepEqual(B.of('error'), []);
  // one goes away, and is given a truce in time; the World goes on without it
  assert.deepEqual(await B.ask({ do: 'away', i: 1, on: true }), { away: true }); const h = w.node.head.height; await B.run(40000); assert.ok(w.node.head.height > h + 25, 'the World goes on: ' + (w.node.head.height - h)); await B.ask({ do: 'away', i: 1, on: false }); await B.run(25000); assert.equal(new Set(await heads()).size, 1);
  for (const n of await B.ask({ do: 'list' })) assert.equal(n.wrong, null); assert.equal(w.stats().wrong, null);
  const was = w.node.head.height; B.close(); w = await B.open(); w.join('Ada'); assert.ok(w.node.head.height >= was); const on = await B.until(() => w.node.head.height > was, 12); t.diagnostic(`it goes on ${on} s after it was opened again`); assert.deepEqual((await B.ask({ do: 'list' })).map((n) => [n.name, n.pub]), [['Bo', bo.pub], ['Cy', cy.pub]]); await B.lives(0); await B.lives(1); await B.run(3000); assert.equal(new Set(await heads()).size, 1); assert.equal((await B.ask({ do: 'world' })).holders, 3); B.close();
});
