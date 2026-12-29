// Keys that hold no land and mean harm (blockchain/CONTRACT.md, "Row 12c5b", "What must hold"), in simulated time: they change nothing and stop nobody, and somebody who comes meanwhile gets his land.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCanon, canon } from '../src/canon.js';
import { blockHash } from '../src/chain.js';
import { codec } from '../relay/codec-node.js';
import { SocketShelf } from '../relay/client.js';
import { toBase64 } from '../relay/wire.js';
import { quickSig } from './keepers-bench.js';
import { Group, RICH, Stranger } from './shared-lib.js';

async function people(n, o) { const G = await Group.make(o), pages = []; for (let k = 1; k <= n; k++) { const p = await G.open(k); await G.settle(p, 'P' + k); pages.push(p); } return { G, pages }; }

test('ten strangers who never stop writing into the rooms: the World goes on, nothing they say is shown, and somebody who comes meanwhile gets his land', async (t) => {
  const { G, pages } = await people(2, { data: RICH, seed: 'flood' }), [a, b] = pages, all = []; await G.run(10000); for (let k = 0; k < 10; k++) all.push(await new Stranger(G, 50 + k).open());
  const bomb = 'z' + toBase64(await codec.pack('{"m":["' + '0'.repeat(3500000) + '"]}')), high = { at: 100, hash: 'ab'.repeat(32), height: 9000 }, { height } = a.node.head; let n = 0;
  const words = async (s, i) => {
    const here = await s.here(), text = (x) => 'block\n' + canon({ ...high, by: s.me.pub, prev: a.node.head.hash }) + '\n' + x;
    return [{ here, m: ['hi\n' + canon(high)] }, { ask: 1, here }, { head: [100, 'cd'.repeat(32), 9000 + i], here }, { here, to: [[a.world.node.signerPub ?? a.world.player.me.pub, 'ask\n' + canon({ from: [[0, G.pin.genesis]], id: i }), true]] }, { here, m: ['order\n' + 'x'.repeat(3000)] }, { here, m: [text('{"a":1}')] }, bomb, 'a{"here":', 'zAAAA', { chat: ['I am P1'], here },
      { here, list: [[a.world.player.me.pub, 'ee'.repeat(32), G.clock.now + 5, quickSig(s.me.pub, 'no')], [b.world.player.me.pub, 'ee'.repeat(32), G.clock.now + 5, quickSig(b.world.player.me.pub, 'other')]] }, { here: [s.R.transport, 1e15, quickSig(a.world.player.me.pub, 'x')], m: Array(300).fill('head\n{}') }][i % 12];
  };
  let stop = false; const flood = async (s) => { if (stop || s.G.clock.now < 0) return; await s.say(await words(s, n), n % 5 === 0 ? s.names.all : n % 7 === 0 ? s.names.to(a.world.player.me.pub) : s.names.open); n++; G.clock.add(() => flood(s), 400); }; for (const s of all) flood(s);
  await G.run(30000); assert.ok(a.node.head.height >= height + 25, a.node.head.height + ' after ' + height); await G.same(); const c = await G.open(3), came = await G.until(() => c.live, 40), land = await G.settle(c, 'Cleo', 90); t.diagnostic(`${n} messages; came after ${came} s, a land after ${land} s more`);
  const r = await c.build(1); assert.ok(r.ok, r.error); await G.run(60000); await G.same(); stop = true; for (const p of [a, b, c]) { assert.equal(p.of('event').filter((m) => m.kind === 'chat').length, 0); assert.equal(p.shared.others, 2); assert.equal(p.world.stats().wrong, null); assert.equal(p.world.player.keeper.stats.threw, 0); assert.ok(p.world.player.keeper.remembered.strangers <= 32); }
  assert.equal(a.shared.elsewhere, false); G.close();
});

test('false blocks and false copies: none is taken, by the relay or by a page, and nobody waits for it', async () => {
  const { G, pages } = await people(2, { seed: 'false' }), [a, b] = pages, s = await new Stranger(G, 66).open(); await G.run(20000); let guest = null; const shelf = new SocketShelf({ codec, node: () => a.node, send: (x) => guest.hear(x), signer: s.me }); guest = G.place.desk.guest((x) => shelf.hear(x)); const { height } = a.node.head, was = a.node.head.hash, said = [];
  for (let k = 0; k < 40; k++) {
    const { line } = G.place.desk.info, [last] = line, texts = []; for (let h = last.height + 1; h <= Math.min(a.node.head.height, last.height + 60); h++) texts.push(await a.node.block(h));
    // a block of the World's with another state, or another writer; the same signed by the stranger; and one that follows the head
    const x = { ...parseCanon(texts.at(-1)) }; if (k % 3 === 0) x.state = 'ab'.repeat(32); else if (k % 3 === 1) x.author = s.me.pub; else x.at += 5; const text = canon(x), hash = blockHash(x), line1 = { at: x.at, by: x.author, hash, height: x.height, prev: x.prev };
    await s.say({ head: [x.at, hash, x.height], here: await s.here(), m: ['block\n' + canon(line1) + '\n' + text] });
    if (k % 4 === 0 && texts.length > 0) shelf.give({ block: x, from: [last.height, last.hash], hash, marks: [], texts: [...texts.slice(0, -1), text] }).then((r) => said.push(r.why ?? 'taken'), (e) => said.push(e.message));
    await G.run(3000);
  }
  assert.ok(said.length > 5 && !said.includes('taken'), said.join(', ')); assert.ok(a.node.head.height >= height + 110, `${height} ${a.node.head.height}`); assert.equal(a.node.hashAt(height), was); await G.same(); const r = await b.build(1); assert.ok(r.ok, r.error); assert.deepEqual(pages.map((p) => p.shared.away), ['', '']); G.close();
});
