// (cloud) The Worker that is published (cloud/wrangler.jsonc: blockchain/relay/worker.js on cloud/relay.js), on Cloudflare's local engine, with the site of a World for tests: what its relay answers and refuses, and two players over it. Its files, one by one, are chain-site's.
//   WITHOUT A BROWSER   the strict headers on every answer that is not a file; what it says of itself (NIP-11); no controls for tests; what the socket refuses; the budgets by address (an IPv4, the same one written as IPv6, two hosts of one /64), of keys new to the World and of connections
//   IN CHROMIUM         two players, each in a browser and at an address of her own: messages through /relay on the page's own origin, once and in order; the Worker stopped and started under them, joined again without a reload, the World's clock right across it; a
//                       newcomer's first contact with the published work; no request or socket to anywhere else
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { roomsOf } from '../../../blockchain/relay/wire.js';
import { playersLimits } from '../../../blockchain/relay/limits.js';
import { CLOUD, RELAY_PATH, WORKER_HEADERS } from '../../../cloud/relay-config.js';
import { RELAY_PROTO } from '../../../net/relay-proto.js';
import { WORK } from '../../../net/relay-work.js';
import { pinOf, workerHost } from '../lib/chain-site-lib.mjs';
import { Report, engineOn, sleep } from '../lib/check.mjs';
import { LIMITED, dial, event, junk, openRoomOf, refusals, siteOf, stamps, until } from '../lib/wire-ask.mjs';
import { heard, hears, joined, left, linkOf, openLink, plain, players, prepare, say, talk, work } from '../lib/wire-page.mjs';
import { tap } from '../lib/wire-tap.mjs';

export const name = 'cloud';
export const description = 'The published Worker on its local engine: headers of its answers, NIP-11, what the socket refuses, the budgets by address, of new keys and of connections; two players in Chromium over its relay, which is stopped and started; a newcomer\'s first contact';

// thresholds
const LAND_MS = 60000;        // from the click to a land (as chain-world)
const JOIN_MS = 8000;         // a link is open and listens
const DELIVER_MS = 5000;      // ten messages are there
const WORST_MS = 2000;        // ... and none took longer
const DOWN_MS = 4000;         // the page says that the relay is gone
const RECONNECT_MS = 15000;   // it is back, and so is the link
const N = 10;                 // messages each way
const WORK_MS = 30000;        // a newcomer's proof of work
const KNOCK_MS = 5000;        // the keeper hears her
const PACE = 0.10;            // the World's seconds against the clock's, this far from 1
const BLOCKS = 0.15;          // ... and its blocks
const PACE_MS = 30000;        // ... over so long at the least
const MORE_KEYS = 5;          // new keys beyond what the World takes at once
const ROOM = 'verify:cloud';

/** What the Worker answers that is not one of the site's files. */
async function answers(r, h, L) {
  const at = new URL(RELAY_PATH, h.url), ask = async (url, o = {}) => { const a = await fetch(url, { redirect: 'manual', ...o }); return { body: await a.text(), headers: Object.fromEntries(a.headers), status: a.status }; };
  const [plainly, info, post, below, control, none] = await Promise.all([ask(at), ask(at, { headers: { Accept: 'application/nostr+json' } }), ask(at, { body: 'x', method: 'POST' }), ask(at + '/x'), ask(new URL('/__test/world/world/state', h.url)), ask(new URL('/nothing/here', h.url))]);
  r.equal('without an upgrade, with a POST, below its path, the controls for tests, and what is no file', [plainly, post, below, control, none].map((a) => a.status), [426, 405, 404, 404, 404]); r.ok('... it says in words that it is a relay', /This is a relay/.test(plainly.body), plainly);
  const said = JSON.parse(info.body); r.equal('what it says of itself (NIP-11): the most that a message has, and subscriptions', [info.status, said.limitation?.max_message_length, said.limitation?.max_subscriptions], [200, L.maxMessageBytes, L.maxSubscriptions]);
  const other = await dial(at.href.replace('http', 'ws'), { address: '198.51.100.99', by: 'header', origin: 'https://other.example' }), all = { 'a page of another site': { headers: other.headers ?? {} }, below, control, info, none, plainly, post };
  r.equal('answers without the strict headers of a Worker', Object.entries(all).flatMap(([k, a]) => Object.entries(WORKER_HEADERS).filter(([n, v]) => a.headers[n.toLowerCase()] !== v).map(([n]) => `${k}: ${n}: ${a.headers[n.toLowerCase()]}`)), []);
}

/** What it takes from one address, and from all together. */
async function budgets(r, { bits, gid, limits: L, spent, url }) {
  const room = await openRoomOf(gid), open = [], to = async (address) => { const s = await dial(url, { address, by: 'header' }); open.push(s); return s; }, one = async (address) => (await (await to(address)).asks(await junk(gid, room, bits, 1)))[0], pow = (x) => /^pow: /.test(x);
  try {
    r.equal('the same IPv4 address, written as an IPv6 one, has the same budget', await one('::ffff:' + spent), LIMITED); const first = await (await to('2001:db8:1:1::1')).asks(await junk(gid, room, bits, L.openBurst));
    r.equal(`an IPv6 host: messages for the open room that are looked at, of ${L.openBurst}`, first.filter(pow).length, L.openBurst); r.equal('... another host of its /64 has the same budget', await one('2001:db8:1:1:ffff::2'), LIMITED); const far = await one('2001:db8:1:2::1'); r.ok('... a host of another /64 has its own', pow(far), far);

    const { burst, perSecond } = L.worldNewKeys, n = burst + MORE_KEYS, watch = await to('198.51.100.60'), keys = await stamps(gid, room, bits, n); watch.say(JSON.stringify(['REQ', 'w', { [`#${RELAY_PROTO.TAG}`]: [room], kinds: [RELAY_PROTO.KIND], limit: 0 }])); await until(() => watch.got.some((m) => m[0] === 'EOSE'));
    const each = await Promise.all(keys.map(async (k) => ({ ...k, e: await event(room, k.key, { stamp: k.stamp }) }))), five = await Promise.all([1, 2, 3, 4, 5].map((i) => to(`203.0.113.${i}`))), groups = five.map((_, i) => each.filter((_, k) => k % 5 === i)), from = Date.now();
    const said = (await Promise.all(five.map((s, i) => s.asks(groups[i].map((x) => x.e))))).flat(), refill = Math.ceil((Date.now() - from) / 1000 * perSecond), taken = groups.flat().filter((_, k) => said[k] === true);
    r.ok(`${n} new keys at once, each with its work done, from five addresses: ${burst} are taken, and what comes free meanwhile`, taken.length >= burst && taken.length <= Math.min(n - 1, burst + refill), { refill, taken: taken.length }); r.equal('... the others are told that it is the World\'s limit', [...new Set(said.filter((x) => x !== true))], ['rate-limited: too many new keys in open rooms of this World']);
    const again = await event(room, taken[0].key, { stamp: taken[0].stamp }); r.equal('... a key that was taken before is heard all the same', await five[0].asks([again]), [true]); const came = () => watch.got.filter((m) => m[0] === 'EVENT').map((m) => m[2].id); await until(() => came().length > taken.length);
    r.ok('who listens in the open room got what was taken, once, and nothing else', [...came()].sort().join() === [...taken.map((x) => x.e.id), again.id].sort().join(), { came: came().length, taken: taken.length });

    const most = CLOUD.maxConnectionsPerSource, many = await Promise.all(Array.from({ length: most }, () => to('198.51.100.70'))), more = await to('198.51.100.70'), else_ = await to('198.51.100.71');
    r.equal(`connections from one address: open of ${most}, and what the next is told`, [many.filter((s) => s.open).length, more.open, more.status], [most, false, 429]); r.ok('... another address is let in', else_.open, else_.status);
  } finally { for (const s of open) s.close(); }
}

async function played(r, { all, h, people, shot, taps, tmp }) {
  const gid = pinOf(h).genesis, m = r.metric('ms', {}), T0 = Date.now(), lap = (k) => { m[k] = Date.now() - T0; }, [A, B] = await players(h, { all, genesis: gid, landMs: LAND_MS, people, taps, tmp }), two = [A, B]; lap('lands');
  const who = ({ land, transport }) => ({ land, transport: transport.pub }), P = (t) => `through the Worker: ${t}`, o = { a: A, b: B, n: N, name: 'main', room: ROOM, within: DELIVER_MS, worst: WORST_MS };
  await Promise.all([[A, B], [B, A]].map(([p, q]) => openLink(p.page, 'main', { accept: [who(q.key)], rooms: [ROOM] }))); r.ok(`both links open and listen within ${JOIN_MS} ms`, (await Promise.all(two.map((p) => joined(p.page, 'main', JOIN_MS)))).every(Boolean), await Promise.all(two.map((p) => linkOf(p.page, 'main')))); await talk(r, P, { ...o, tag: '' });

  // the Worker stopped and started under them
  const seen = () => A.page.evaluate(async () => { const { at, height } = await window.__game.local.stats(); return [Date.now(), at, height]; }), from = await seen(); for (const p of two) { p.expected = true; await p.page.evaluate(() => { window.__same = true; }); }
  await h.stop(); r.ok('the Worker is stopped: its port is closed', await fetch(h.url).then(() => false, () => true)); r.ok(`... both links say so within ${DOWN_MS} ms`, (await Promise.all(two.map((p) => left(p.page, 'main', DOWN_MS)))).every(Boolean)); await h.start(); const back = Date.now();
  r.ok(`... started: they are in their room again within ${RECONNECT_MS} ms`, (await Promise.all(two.map((p) => joined(p.page, 'main', RECONNECT_MS)))).every(Boolean)); m.again = Date.now() - back; await talk(r, (t) => `after the Worker came back: ${t}`, { ...o, tag: '2' }); r.equal('... pages that were loaded anew', (await Promise.all(two.map((p) => p.page.evaluate(() => window.__same ?? false)))).filter((x) => !x).length, 0); lap('back');
  r.ok('... and the World in both pages has the others again', (await Promise.all(two.map((p) => p.until(() => { const s = window.__game.local.info.shared; return s.away === '' && s.others >= 1; }, null, 60000)))).every(Boolean), await Promise.all(two.map((p) => p.page.evaluate(() => window.__game.local.info.shared)))); for (const p of two) p.expected = false;

  // a newcomer
  const t = await tap(Number(new URL(h.url).port), '127.0.1.3'); taps.push(t); const C = await plain(A.browser.browser, t.url, 'Cleo', all); C.key = await prepare(C.page, gid); const open = roomsOf(gid).open, doors = await Promise.all([A, C].map((p) => openLink(p.page, 'door', { open })));
  r.equal('keeper and newcomer ask for the published work: bits', doors.map((d) => d.bits), [WORK.BITS, WORK.BITS]); r.ok('... and listen in the World\'s open room', (await Promise.all([A, C].map((p) => joined(p.page, 'door', JOIN_MS)))).every(Boolean)); m.work = await work(C.page, 'door', open, WORK_MS); r.ok(`the newcomer's proof of work within ${WORK_MS} ms`, m.work.bits >= WORK.BITS, m.work);
  await say(C.page, 'door', open, 'knock', 1); r.ok(`her knock is heard by the keeper within ${KNOCK_MS} ms`, await hears(A.page, 'door', 'knock', 1, KNOCK_MS), await linkOf(A.page, 'door')); const knocks = await heard(A.page, 'door', 'knock'), { relay } = await linkOf(C.page, 'door'); r.ok('... once, as a stranger\'s, from her land\'s key, over the Worker', knocks.length === 1 && knocks[0].stranger === true && knocks[0].land === C.key.land && knocks[0].relay === A.url.replace('http', 'ws') + 'relay', knocks); r.ok('... which took her work and refused nothing', relay.accepted >= 1 && relay.refused === 0, relay); lap('newcomer');

  // the World's clock, across all of it
  let now = await seen(); while (now[0] - from[0] < PACE_MS) { await sleep(500); now = await seen(); } const [pace, blocks] = [1, 2].map((i) => (now[i] - from[i]) / ((now[0] - from[0]) / 1000)); m.pace = { blocks, seconds: pace }; r.ok(`the World's seconds for each of the clock's, across the stop: within ${PACE} of 1`, Math.abs(pace - 1) <= PACE, { from, now, pace }); r.ok(`... blocks for each of the clock's seconds: within ${BLOCKS} of 1`, Math.abs(blocks - 1) <= BLOCKS, { blocks, from, now });
  const [height, shown] = await A.page.evaluate(() => [window.__game.chain.height, Number(document.querySelector('[data-testid="chain-height"]').textContent.replace(/\D/g, ''))]); r.atMost('the World time on the screen, away from it', Math.abs(height - shown), 1); r.equal('alarms and warnings on the pages', (await Promise.all(two.flatMap((p) => ['tab-warn', 'shared-away', 'chain-alarm'].map((id) => p.count(id))))).filter(Boolean), []);

  await shot(A); all.csp.push(...await C.page.evaluate(() => window.__csp)); await Promise.all(two.map((p) => p.close())); r.equal('console errors, page errors and failed requests', all.problems.slice(0, 10), []); r.equal('what the page\'s policy forbade', all.csp, []); r.equal('requests and sockets to anywhere but the Worker', all.outside.slice(0, 5), []);
  r.equal('sockets of the World\'s workers to anything but its relay', all.sockets.filter(([n, to]) => to !== two.find((p) => p.name === n).url.replace('http', 'ws') + 'relay'), []);
}

export async function run(ctx) {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-cloud-')), h = workerHost(path.join(tmp, 'world')), all = { csp: [], outside: [], problems: [], sockets: [] }, people = [], taps = [];
  const shot = async (p) => { if (p?.page && ctx.outDir) { fs.mkdirSync(ctx.outDir, { recursive: true }); await p.page.screenshot({ path: path.join(ctx.outDir, `cloud-${p.name}.png`) }).catch(() => {}); } };
  try {
    await h.start(); const gid = pinOf(h).genesis, site = await siteOf(h.url), bits = site.relayWork.bits, limits = await playersLimits(gid, bits), url = h.url.replace('http', 'ws') + 'relay'; r.equal('the site: its relays, and the work it asks for, as published', [site.relays, bits], [{ own: [RELAY_PATH], reserve: [] }, WORK.BITS]);
    await answers(r, h, limits); const spent = await refusals(r, (t) => `the socket: ${t}`, { base: h.url.slice(0, -1), bits, by: 'header', code: 403, from: (n) => `198.51.100.${n}`, gid, url }); await budgets(r, { bits, gid, limits, spent, url });
    if (ctx.browser !== false && engineOn('chromium')) await played(r, { all, h, people, shot, taps, tmp }).catch(async (e) => { r.ok('played to its end', false, String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); for (const p of people) await shot(p); });
  } finally { await Promise.all(people.map((p) => p.gone())); await Promise.all(taps.map((t) => t.close())); await h.stop().catch(() => {}); fs.rmSync(tmp, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 }); }
  return r.result();
}
