// REAL test: one World that three play over the chain's relay on Cloudflare's local engine (blockchain/relay/worker.js; blockchain/CONTRACT.md, "Row 12c5b"): `wrangler dev --local` (cloud/dev.mjs), nothing sent to an account. The pages are the World's module
// in Node (blockchain/test/shared-live.js) with the page's own link over real sockets, stamps of the real work. Run it when blockchain/tab/, blockchain/relay/, client/relay-link.js, cloud/worker.js or cloud/dev.mjs change (`npm run test:real`).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bring, founding } from '../../blockchain/relay/found.mjs';
import { startWorkerRelay } from '../../blockchain/relay/worker-dev.mjs';
import { ed25519 } from '../../blockchain/src/crypto.js';
import { genesisIn, worldData } from '../../blockchain/tab/data.mjs';
import { LivePage, sleep, until } from '../../blockchain/test/shared-live.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-chain-world-')), open = new Set();
after(async () => { for (const x of open) await x.close(); fs.rmSync(tmp, { force: true, recursive: true }); });

test('three in one World over the Worker: founded, each with a land, an order and a word of one at the others, the Worker stopped and started, and somebody who comes then', { timeout: 170000 }, async (t) => {
  const data = worldData('test'), founder = await ed25519.signer('5'.repeat(64)), { pin } = founding({ build: 'test', founder: founder.pub }), file = path.join(tmp, 'world.json'); fs.writeFileSync(file, JSON.stringify(pin)); const genesis = genesisIn(file), state = path.join(tmp, 'state'), ms = {};
  let relay = await startWorkerRelay({ genesis, state }); open.add(relay); const { url } = relay, { port } = new URL(url), said = await bring({ genesis, signer: founder, url }); t.diagnostic(JSON.stringify(said ?? null));
  const pages = [], come = async (name) => { const p = await LivePage.make({ data, name, pin, url }); pages.push(p); open.add(p); await p.open(); ms[name] = { shown: await until(name + ' in the World', () => p.told !== null && p.told.coming === '', 40000) }; ms[name].land = ms[name].shown + await until('a land for ' + name, () => p.plot !== null, 60000); return p; };
  /** All have the same block at one height, and hear one another. */
  const one = async (most) => until('all in one World', () => { const h = Math.min(...pages.map((p) => p.info.height)); return h > 0 && new Set(pages.map((p) => p.node.hashAt(h))).size === 1 && pages.every((p) => p.info.phase === 'live' && p.told.away === '' && p.told.others === pages.length - 1); }, most);
  const A = await come('Ana'), [B, C] = await Promise.all([come('Bea'), come('Cy')]); assert.equal(new Set(pages.map((p) => p.plot)).size, 3); ms.one = await one(30000);
  // (a land begins some blocks after it was claimed: until then an order is answered with "try again", and the Worker below would stop before that)
  ms.begun = await until('every land begun', () => pages.every((p) => pages.every((q) => p.world.player.seat.page.world.reader.begun(q.plot))), 60000);
  // an order of one, seen by the others; a word
  const put = async (who, others, name) => { const from = Date.now(), n = who.tool('set_land_info', { description: name }), seen = await until('the order at the others', () => others.every((p) => p.node.last.hash === who.node.last.hash && who.node.last.height > 0 && who.answers.size > 0), 20000); const r = await n; assert.ok(r.ok, r.error); return Math.max(seen, Date.now() - from); };
  ms.order = await put(A, [B, C], 'by the river'); A.world.take({ t: 'chat', text: 'hello <b>you</b>' }); await until('the word', () => [B, C].every((p) => p.said.some((m) => m.kind === 'chat' && m.name === 'Ana' && m.text === 'hello <b>you</b>')), 5000);
  // the Worker stops: said by all; it starts again on what it kept
  const plots = pages.map((p) => p.plot); await relay.close(); open.delete(relay); ms.told = await until('told that it is away', () => pages.every((p) => p.told.away !== ''), 30000); assert.match(A.told.away, /does not answer/); await sleep(3000);
  relay = await startWorkerRelay({ genesis, port: Number(port), state }); open.add(relay); ms.back = await one(60000); assert.deepEqual(pages.map((p) => p.plot), plots); ms.after = await put(B, [A, C], 'by the hill');
  const D = await come('Dan'); assert.ok(!plots.includes(D.plot)); await one(30000); C.close(); open.delete(C); pages.splice(2, 1); const at = A.info.height; await until('the World goes on without who left', () => A.info.height >= at + 5 && D.info.height >= at + 5, 30000); t.diagnostic(JSON.stringify(ms));
});
