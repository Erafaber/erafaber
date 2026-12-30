// Who speaks to a relay from Node, by the protocol's own messages (net/relay-proto.js) and not through the page's link, so that it can say what an honest page never would: from an address of its own, with work, without it or with made-up work.
//   dial(url, {address, by, origin})     by: 'socket': the address the connection comes from (the relay of npm start); 'header': the one that Cloudflare's engine is told (CF-Connecting-IP)
import crypto from 'node:crypto';
import { WebSocket } from 'ws';
import { newTransportKey, signEvent } from '../../../client/relay-crypto.js';
import { roomIdOf } from '../../../cloud/relay-config.js';
import { playersLimits } from '../../../blockchain/relay/limits.js';
import { roomsOf } from '../../../blockchain/relay/wire.js';
import { runJobs } from '../../../blockchain/test/job-pool.mjs';
import { RELAY_PROTO } from '../../../net/relay-proto.js';
import { landCommit, solveWork, stampTag, workBits, workWindow } from '../../../net/relay-work.js';
import { sleep } from './check.mjs';

const ANSWER_MS = 8000;   // the relay answers a burst within this
export const hex = (n) => crypto.randomBytes(n).toString('hex');
export const seconds = () => Math.floor(Date.now() / 1000);
export async function until(fn, ms = ANSWER_MS) { const end = Date.now() + ms; for (;;) { const x = fn(); if (x) return x; if (Date.now() > end) return false; await sleep(20); } }

/** A socket once it is open or refused: {open, status, headers, got: what came, send(...), answers(events): [true | why not | null], close()} */
export function dial(url, { address = null, by = 'socket', origin = null } = {}) {
  const ws = new WebSocket(url, { ...(address === null ? {} : by === 'socket' ? { localAddress: address } : { headers: { 'CF-Connecting-IP': address } }), ...(origin === null ? {} : { origin }) }), s = { got: [], headers: null, open: false, status: null };
  s.close = () => ws.terminate(); s.say = (text) => ws.send(text); s.send = (events) => { for (const e of events) ws.send(JSON.stringify(['EVENT', e])); };
  s.answers = async (events) => { const of = (e) => s.got.find((m) => m[0] === 'OK' && m[1] === e.id); await until(() => events.every(of)); return events.map((e) => { const m = of(e); return m === undefined ? null : m[2] === true ? true : m[3]; }); };
  s.asks = async (events) => { s.send(events); return s.answers(events); };
  return new Promise((done) => {
    const timer = setTimeout(() => done(s), ANSWER_MS), end = () => { clearTimeout(timer); done(s); };
    ws.on('message', (d) => s.got.push(JSON.parse(String(d)))); ws.on('error', end); ws.once('open', () => { s.open = true; end(); }); ws.once('unexpected-response', (q, a) => { s.status = a.statusCode; s.headers = a.headers; q.destroy(); end(); });
  });
}

/** An event into a room. stamp: of `stamps`; tag: any other */
export const event = async (room, key, { kind = RELAY_PROTO.KIND, stamp = null, text = 'event ' + hex(8) } = {}) => signEvent({ content: text, created_at: seconds(), kind, tags: [[RELAY_PROTO.TAG, room], ...(stamp === null ? [] : [stampTag(stamp)])] }, key);
/** Work that was not done: a stamp of chance, below `bits`. */
export function madeUp(gid, room, key, bits) { let s; do s = { lc: hex(32), nonce: hex(8), window: workWindow(seconds()) }; while (workBits(gid, room, key.pub, s.lc, s.window, s.nonce) >= bits); return s; }
/** Work that was done, but less than `bits`. */
export async function tooLittle(gid, room, key, bits) { const lc = landCommit(gid, room, hex(32)), window = workWindow(seconds()); for (;;) { const s = await solveWork({ bits: Math.max(1, bits - 9), genesis: gid, lc, roomId: room, sliceMs: Infinity, tp: key.pub, window }); if (s.bits < bits) return { lc, nonce: s.nonce, window }; } }
/** n new keys, each with its work for `room` done: [{key, stamp}]. On threads: it is a second of one core for each. */
export async function stamps(gid, room, bits, n) {
  const window = workWindow(seconds()), all = await Promise.all(Array.from({ length: n }, async () => ({ key: await newTransportKey(), lc: landCommit(gid, room, hex(32)) })));
  const found = await runJobs(new URL('./wire-stamp-jobs.mjs', import.meta.url), all.map(({ key, lc }) => ({ bits, genesis: gid, lc, roomId: room, tp: key.pub, window }))); return all.map(({ key, lc }, i) => ({ key, stamp: { lc, nonce: found[i].nonce, window } }));
}
/** What a relay says to an address that has no messages of the open room left. */
export const LIMITED = 'rate-limited: too many open-room events from this address';
export const openRoomOf = (gid) => roomIdOf(roomsOf(gid).open);
/** The site's configuration as the page is given it (site-config.js). */
export const siteOf = async (base) => (await import('data:text/javascript,' + encodeURIComponent(await (await fetch(new URL('site-config.js', base))).text()))).SITE;

/**
 * What a relay of the World refuses, whoever asks. bits: the work that the site's pages do; code: how it refuses a page of another site; from(n): an address of its own, not used before.
 * → an address that has no messages of the open room left
 */
export async function refusals(r, P, { base, bits, by, code, from, gid, url }) {
  const L = await playersLimits(gid, bits), room = await openRoomOf(gid), to = (n, more = {}) => dial(url, { address: from(n), by, ...more }), key = await newTransportKey(), all = [];
  const reasons = (list) => list.map((x) => (x === true ? 'accepted' : x === null ? 'no answer' : x.startsWith('pow: ') ? 'pow' : x)), count = (list, what) => list.filter((x) => x === what).length;
  try {
    const [other, same, none] = await Promise.all([to(1, { origin: 'https://other.example' }), to(2, { origin: base }), to(3)]); all.push(other, same, none);
    r.equal(P('a page of another site, open in the same browser: refused with'), [other.open, other.status], [false, code]); r.ok(P('... the site\'s own page and a program are let in'), same.open && none.open, [same.status, none.status]);

    // what is not the protocol, or not the game's
    const stored = await event(hex(32), key, { kind: 1 }), kind = await event(hex(32), key, { kind: RELAY_PROTO.KIND + 1 }), long = await event(hex(32), key, { text: 'y'.repeat(L.maxMessageBytes) }); same.say('hello'); same.say(JSON.stringify(['AUTH', 'x'])); same.send([long]); const [one, two] = await same.asks([stored, kind]), notices = same.got.filter((m) => m[0] === 'NOTICE').map((m) => m[1]);
    r.ok(P(`what is no message, one of an unknown kind and one over ${L.maxMessageBytes} bytes: each answered in words`), [/^invalid: not JSON/, /^invalid: unknown message type AUTH/, new RegExp(`^invalid: message larger than ${L.maxMessageBytes} bytes`)].every((x) => notices.some((n) => x.test(n))), notices);
    r.ok(P('an event that a relay would have to keep is refused'), /^blocked: only ephemeral/.test(one), one); r.ok(P('... and one of a kind that is not the game\'s'), /^blocked: kind not relayed here/.test(two), two);
    const forged = { ...await event(hex(32), key), content: 'another text' }; r.equal(P('an event whose text was changed after it was signed is refused'), await none.asks([forged]), ['invalid: bad id or signature']);

    // the open room: who listens there gets what was accepted and nothing else
    const watch = await to(4); all.push(watch); watch.say(JSON.stringify(['REQ', 'w', { [`#${RELAY_PROTO.TAG}`]: [room], kinds: [RELAY_PROTO.KIND], limit: 0 }])); r.ok(P('who listens in the World\'s open room is told that it does'), await until(() => watch.got.some((m) => m[0] === 'EOSE')), watch.got);
    const junk = await Promise.all(Array.from({ length: L.openBurst + 2 }, async (_, i) => { const k = await newTransportKey(); return event(room, k, i % 2 ? { stamp: madeUp(gid, room, k, bits) } : {}); })), full = await to(5); all.push(full); const said = reasons(await full.asks(junk));
    r.equal(P('messages for the open room without work, or with made-up work, that were taken'), count(said, 'accepted'), 0); r.equal(P(`${L.openBurst + 2} of them at once from one address: ${L.openBurst} looked at, the others refused for their pace`), { limited: count(said, LIMITED), pow: count(said, 'pow') }, { limited: 2, pow: L.openBurst });
    r.equal(P('... whose message in another room, which needs no work, is taken'), await full.asks([await event(hex(32), key)]), [true]);
    const weak = await to(6), k = await newTransportKey(), [why] = await weak.asks([await event(room, k, { stamp: await tooLittle(gid, room, k, bits) })]); all.push(weak); r.ok(P(`work of fewer bits than the ${bits} that the site's pages do is refused`), new RegExp(`^pow: \\d+ bits of work, ${bits} needed`).test(why), why);
    r.equal(P('what of all that came to who listens there'), watch.got.filter((m) => m[0] === 'EVENT').length, 0);
    return from(5);
  } finally { for (const s of all) s.close(); }
}

/** n events for a room of new keys, two in three without work and one with made-up work. */
export async function junk(gid, room, bits, n) { const out = []; for (let i = 0; i < n; i++) { const k = await newTransportKey(); out.push(await event(room, k, { stamp: i % 3 === 2 ? madeUp(gid, room, k, bits) : null, text: `junk ${i} ` + 'J'.repeat(200) })); } return out; }
/** Junk for the World's open room from one address, `rate` a second without pause until stop(). answers(): what the relay said to it so far, {reason: how many} */
export async function flood({ address, bits, by, gid, rate = 50, room, url }) {
  // (what the relay refused may be said again: a few hundred go round and round)
  const pool = await junk(gid, room, bits, 600), s = await dial(url, { address, by }); let n = 0; const timer = setInterval(() => { for (let k = 0; k < rate / 10; k++, n++) s.send([pool[n % pool.length]]); }, 100);
  return { answers() { const out = { accepted: 0, limited: 0, other: 0, pow: 0 }; for (const m of s.got) if (m[0] === 'OK') out[m[2] ? 'accepted' : m[3] === LIMITED ? 'limited' : m[3].startsWith('pow: ') ? 'pow' : 'other']++; return out; }, stop() { clearInterval(timer); s.close(); } };
}
