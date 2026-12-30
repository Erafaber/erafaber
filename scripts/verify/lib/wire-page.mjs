// The page's own link to the relay (client/relay-link.js, the module that the site serves), opened by a scenario in rooms of its own in a page that plays: what one page says there and another hears, message by message.
// Beside it the World's own link of the same page, by what it says on its way: worldLink(). And a page of the site that does not play: plain().
import path from 'node:path';
import { thereText } from '../../../blockchain/relay/wire.js';
import { ed25519 } from '../../../blockchain/src/crypto.js';
import { isVisible, until, visible } from './chain-tab-browser.mjs';
import { Person } from './chain-world-lib.mjs';
import { messages, tap } from './wire-tap.mjs';

/** Ana and Bea, each in a browser and at an address of her own, with a land each in the World of host h. taps, people: lists where they are put as soon as they are there, for whoever closes them. → [Ana, Bea], .key of prepare() */
export async function players(h, { all, genesis, landMs, people, taps, tmp }) {
  const two = await Promise.all(['Ana', 'Bea'].map(async (name, i) => { const t = await tap(Number(new URL(h.url).port), `127.0.1.${i + 1}`); taps.push(t); const p = await Person.make({ all, dir: path.join(tmp, name), name, origins: [t.url], url: t.url }); people.push(p); p.tap = t; await p.open(); return p; }));
  await Promise.all(two.map(async (p) => { await p.enter(p.name); if (!await p.hasLand(landMs)) throw new Error('no land for ' + p.name); }));
  for (const p of two) { if (await isVisible(p.page, 'key-warning', 500)) await visible(p.page, 'key-later').click(); p.key = await prepare(p.page, genesis); }
  return two;
}

/** A document of the site that is not the game (its modules, its policy), in a context of its own: another player's browser. all: the lists of chain-world-lib's Person */
export async function plain(browser, url, name, all) {
  const context = await browser.newContext(), page = await context.newPage(), p = { expected: false, name, page }, say = (t) => { if (!p.expected) all.problems.push(`${name} ${t}`); }; await context.route('**/favicon.ico', (q) => q.fulfill({ body: '', status: 204 }));
  await context.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`)); });
  page.on('console', (e) => { if (e.type() === 'error') say(`console: ${e.text()}`); }); page.on('pageerror', (e) => say(`pageerror: ${e.message}`)); const ask = (u, what) => { if (/^(https?|wss?):/.test(u) && new URL(u).host !== new URL(url).host) all.outside.push(`${name} ${what} ${u}`); }; page.on('request', (q) => ask(q.url(), 'request')); page.on('websocket', (s) => ask(s.url(), 'socket'));
  await page.goto(url + 'site-config.js', { waitUntil: 'load' }); return p;
}
/** How the World of a page has said to its relay whose it is: {conn, key, signed: over this connection and by that key, transport: the key its messages are signed with}, the last time; or null. */
export async function worldLink(t, genesis) {
  const here = messages(t, 'relay', 'here').at(-1); if (here === undefined) return null; const [, , key, sig, stated] = here;
  return { conn: here.conn, key, signed: (await Promise.all(messages(t, 'page', 'line').filter((m) => m.conn === here.conn).map((m) => ed25519.verify(key, sig, thereText(genesis, m[2]?.you))))).includes(true), transport: stated?.[0] ?? null };
}

/** → {land: the public key of the player of this browser, transport: a new transport key, whole} */
export const prepare = (page, genesis) => page.evaluate(async (genesis) => {
  const [link, crypt, id, { SITE }] = await Promise.all(['/relay-link.js', '/relay-crypto.js', '/identity.js', '/site-config.js'].map((f) => import(f))), land = await id.publicKeyHex(), transport = await crypt.newTransportKey(), own = new URL(SITE.relays.own[0], location.href); own.protocol = own.protocol === 'https:' ? 'wss:' : 'ws:';
  window.__v = { SITE, crypt, genesis, id, land, link, links: {}, transport, url: own.href }; return { land, transport };
}, genesis);
/** Opens the link `name` over the site's one relay. accept: [{land, transport}]; rooms: names; open: a room where strangers are heard; bits: the work asked for there, else what the site says. → {bits, transport} */
export const openLink = (page, name, { accept = [], bits = null, open = null, rooms = [] }) => page.evaluate(async ({ accept, bits, name, open, rooms }) => {
  const v = window.__v, x = { drops: [], heard: [], incomplete: 0, transport: open === null ? v.transport : await v.crypt.newTransportKey() }, hex = (b) => Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, '0')).join(''); v.links[name] = x;
  x.link = new v.link.RelayLink({ accept, genesis: v.genesis, land: { pub: v.land, sign: v.id.sign }, limits: { ...v.link.siteWork(v.SITE), ...(bits === null ? {} : { workBits: bits }) }, provider: v.link.relayProvider({ own: [v.url] }), transport: x.transport, onDrop: (d) => x.drops.push(d), onIncomplete: () => { x.incomplete++; },
    onMessage: (m) => { const { data, land, parts, relay, room, seq, stranger, transport } = m, e = { at: Date.now(), land, length: data.length, parts, relay, room, seq, stranger, transport }; x.heard.push(e); if (data.length < 4096) { try { e.body = JSON.parse(data); } catch { /* the World's own, in its open room */ } } else crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)).then((h) => { e.hash = hex(h); }); } });
  for (const r of rooms) await x.link.join(r); if (open !== null) await x.link.join(open, { open: true }); return { bits: x.link.stats().work.bits, transport: x.transport.pub };
}, { accept, bits, name, open, rooms });
export const closeLink = (page, name) => page.evaluate((name) => { window.__v.links[name].link.close(); }, name);
/** What the link says of itself, its one relay as `relay`. */
export const linkOf = (page, name) => page.evaluate((name) => { const x = window.__v.links[name], s = JSON.parse(JSON.stringify(x.link.stats())); return { ...s, incomplete: x.incomplete, relay: s.relays[0] }; }, name);
export const joined = (page, name, ms) => until(page, (name) => window.__v.links[name].link.stats().relays.every((x) => x.connected && x.subscribed), name, ms);
export const left = (page, name, ms) => until(page, (name) => window.__v.links[name].link.stats().relays.every((x) => !x.connected), name, ms);

/** Says n messages {i, sent, tag} in a room. */
export const say = (page, name, room, tag, n) => page.evaluate(async ({ n, name, room, tag }) => { for (let i = 0; i < n; i++) await window.__v.links[name].link.send(room, JSON.stringify({ i, sent: Date.now(), tag })); }, { n, name, room, tag });
/** Says `size` letters. → {hash, parts} */
export const saySome = (page, name, room, size) => page.evaluate(async ({ name, room, size }) => {
  const a = new Uint8Array(size); let x = 12345; for (let i = 0; i < size; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; a[i] = 97 + ((x >>> 16) % 26); } const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a)), (b) => b.toString(16).padStart(2, '0')).join('');
  const { parts } = await window.__v.links[name].link.send(room, new TextDecoder().decode(a)); return { hash, parts };
}, { name, room, size });
/** Until n messages of `tag` were heard. */
export const hears = (page, name, tag, n, ms) => until(page, ({ n, name, tag }) => window.__v.links[name].heard.filter((m) => m.body?.tag === tag).length >= n, { n, name, tag }, ms);
export const heard = (page, name, tag = null) => page.evaluate(({ name, tag }) => window.__v.links[name].heard.filter((m) => tag === null || m.body?.tag === tag), { name, tag });

/** The proof of work for the open room, while a timer looks how long the page's own thread stands still. → {bits, gapMs, ms, tries} or {error} */
export const work = (page, name, room, most) => page.evaluate(async ({ most, name, room }) => {
  let last = performance.now(), gap = 0; const from = last, look = () => { const t = performance.now(); gap = Math.max(gap, t - last); last = t; }, timer = setInterval(look, 5);
  try { const s = await Promise.race([window.__v.links[name].link.prepare(room), new Promise((_, no) => setTimeout(() => no(new Error('it takes too long')), most))]); look(); return { bits: s.bits, gapMs: Math.round(gap), ms: Math.round(last - from), tries: s.tries }; } catch (e) { return { error: String(e.message || e) }; } finally { clearInterval(timer); }
}, { most, name, room });
/** Attempts a second of the search in this browser's worker, over 12 short ones. */
export const speed = (page) => page.evaluate(async () => { const v = window.__v, solve = v.link.workerSolver(); let ms = 0, tries = 0; for (let i = 0; i < 12; i++) { const x = await solve({ bits: 18, genesis: v.genesis, lc: 'cd'.repeat(32), maxMs: 60000, roomId: 'ab'.repeat(32), tp: v.transport.pub, window: i }); ms += x.ms; tries += x.tries; } return Math.round(1000 * tries / Math.max(1, ms)); });

/** Names of WebRTC that a page or a worker still has, and whether the peer connection is among them. (Its name stands in no file of the project.) */
export const webrtcIn = (where) => where.evaluate((peer) => [...Object.getOwnPropertyNames(globalThis).filter((n) => /^(webkit|moz)?RTC[A-Z]/.test(n) && globalThis[n] !== undefined), ...[peer, 'webkit' + peer, 'moz' + peer].filter((n) => typeof globalThis[n] !== 'undefined')], PEER);
export const PEER = ['RTC', 'Peer', 'Connection'].join('');

/** A burst between two pages, both ways, on their links `name` in `room`: every message heard once, in order, from the key of who said it, over the relay at each one's own address, in time. → the ms of the slowest */
export async function talk(r, P, { a, b, n, name, room, tag, within, worst }) {
  await Promise.all([say(a.page, name, room, 'a' + tag, n), say(b.page, name, room, 'b' + tag, n)]); const all = [...Array(n).keys()], late = [];
  for (const [from, to, t] of [[a, b, 'a' + tag], [b, a, 'b' + tag]]) {
    const came = await hears(to.page, name, t, n, within), list = await heard(to.page, name, t); late.push(...list.map((m) => m.at - m.body.sent)); r.ok(P(`${to.name} hears ${from.name}'s ${n} messages within ${within} ms`), came, list.length); r.equal(P(`${to.name}: each once and in order`), list.map((m) => m.body.i), all);
    r.equal(P(`${to.name}: messages by another key, of another room or over another way than the relay of the page's own address`), list.filter((m) => m.land !== from.key.land || m.transport !== from.key.transport.pub || m.room !== room || m.relay !== to.url.replace('http', 'ws') + 'relay').length, 0);
  }
  const ms = late.length ? Math.max(...late) : NaN; r.atMost(P('the slowest message of them ms'), ms, worst); return ms;
}
