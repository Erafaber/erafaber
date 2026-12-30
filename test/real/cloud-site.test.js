// REAL test: the site and its relay as they are published (cloud/wrangler.jsonc, cloud/worker.js) on Cloudflare's local engine: `wrangler dev --local` (cloud/dev.mjs startTestWorld), nothing sent to an account. The site of a World for tests, its page with its headers, what is
// not served, a land claimed over the site's own /relay, and the Worker stopped and started on the same storage. Run it when cloud/, blockchain/relay/ or scripts/build-site.mjs change (`npm run test:real`).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startCloudDev, startTestWorld } from '../../cloud/dev.mjs';
import { worldData } from '../../blockchain/tab/data.mjs';
import { LivePage, until } from '../../blockchain/test/shared-live.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-cloud-site-')), open = new Set();
after(async () => { for (const x of open) await x.close(); fs.rmSync(tmp, { force: true, recursive: true }); });
const start = async (port = 0) => { const dev = await startTestWorld({ dir: path.join(tmp, 'world'), port }); open.add(dev); return dev; }, stop = async (x) => { open.delete(x); await x.close(); };

test('the Worker with the site of a World: the page and its headers, the relay on the same origin, a land, and the same World after a new start', { timeout: 110000 }, async () => {
  let dev = await start(); const { pin } = dev, page = await fetch(dev.url + '/'); assert.equal(page.status, 200); assert.match(await page.text(), /Enter the World/); assert.match(page.headers.get('content-security-policy'), /connect-src 'self' ws:\/\/127\.0\.0\.1:\* ws:\/\/localhost:\*;/); assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  const conf = await (await fetch(dev.url + '/site-config.js')).text(); assert.ok(conf.includes(pin.genesis)); assert.match(conf, /NEVER TO BE PUBLISHED/); for (const f of ['/genesis.js', '/.assetsignore', '/_headers', '/founder.key', '/world.json', '/sim/config.js']) assert.equal((await fetch(dev.url + f)).status, 404, f);
  assert.equal((await fetch(dev.url + '/relay')).status, 426); assert.ok(dev.brought, 'the founder brought the first copy');
  // (the pages stamp with the full work of WORK.BITS, as the site of dist/ does: the Worker takes nothing less)
  const url = dev.url.replace('http:', 'ws:') + '/relay', data = worldData('test'), A = await LivePage.make({ data, name: 'Ana', pin, url }); open.add(A); await A.open(); await until('a land', () => A.plot !== null, 60000); const { plot } = A;
  // stopped and started under Ana's open page, which plays on; who comes then sees her land
  await stop(dev); dev = await start(dev.port); assert.deepEqual(dev.pin, pin); assert.equal((await fetch(dev.url + '/')).status, 200);
  const B = await LivePage.make({ data, name: 'Bea', pin, url }); open.add(B); await B.open(); await until('Bea in the World', () => B.told !== null && B.told.coming === '', 40000); await until('Ana\'s land, by its name', () => B.nameOf(A.signer.pub) === 'Ana', 30000); assert.equal(A.plot, plot); await until('both on one block', () => A.node.head.hash === B.node.head.hash, 15000); await stop(B); await stop(A); await stop(dev);
});

test('the way back with the new World\'s site still in the folder: the old Worker does not start, and says which command was left out', { timeout: 90000 }, async () => {
  const old = await startCloudDev({ build: false, old: true, readyMs: 8000, siteDir: path.join(tmp, 'world/site') }).catch((e) => e); if (!(old instanceof Error)) { open.add(old); assert.notEqual((await fetch(old.url + '/relay')).status, 426); assert.match(old.log(), /build:site -- --old/); await stop(old); } else assert.match(old.message, /build:site -- --old/);
});
