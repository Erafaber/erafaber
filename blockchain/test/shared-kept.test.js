// The key by which the others know a page's connection (blockchain/tab/shared.js, "WHAT IS KEPT"): with a new one at every start, whoever comes back is a stranger to those who are there, and his first words count among those of strangers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, RICH } from './shared-lib.js';

test('the key of a page\'s connection is kept with the World: the same when the page is opened again, a new one where what was kept is damaged, another on another computer; and it is no key of the player', async () => {
  const G = await Group.make({ data: RICH, seed: 'kept' }), made = new Map(), rooms = G.place.rooms.bind(G.place);
  // what each page is given of its connection when it opens
  G.place.rooms = (who) => { const make = rooms(who); return async (o) => { const R = await make(o); made.set(who, R); return R; }; };
  const a = await G.open(1); await G.settle(a, 'Ada'); const b = await G.open(2); await G.settle(b, 'Bob');
  const key = (p) => made.get(p.address).secret, slot = (p) => [...p.storage.all.keys()].filter((k) => k.endsWith('/rooms')), first = key(a), [name, ...more] = slot(a);
  const { pub } = a.world.player.me, said = made.get(a.address).transport; assert.match(first, /^[0-9a-f]{64}$/); assert.deepEqual(more, []); assert.ok(name.includes(pub), 'one a player: ' + name); assert.equal(a.storage.all.get(name), first); assert.notEqual(key(b), first); assert.notEqual(first, pub);
  a.close(); await G.run(70000); await a.open(); a.world.join('Ada'); await G.until(() => a.live, 20); assert.equal(key(a), first); assert.equal(made.get(a.address).transport, said, 'and so the others know it'); const r = await a.build(1); assert.ok(r.ok, r.error); await G.same();
  a.close(); a.storage.all.set(name, 'zz' + first.slice(2)); await G.run(5000); await a.open(); a.world.join('Ada'); await G.until(() => a.live, 20); assert.match(key(a), /^[0-9a-f]{64}$/); assert.notEqual(key(a), first); assert.equal(a.storage.all.get(name), key(a), 'and that one is kept'); await G.same(); G.close();
});
