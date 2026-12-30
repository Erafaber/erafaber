// (relay) The page's link to the relay (client/relay-link.js, client/relay-crypto.js, net/) over the relay of npm start (blockchain/relay/node-relay.mjs), in a World for tests: two players in Chromium, each in a browser and at an address of her own, open links of
// the page's own modules beside the World's, and speak in rooms of the scenario; what goes over each one's socket is read on its way (lib/wire-tap.mjs).
//   WITHOUT A BROWSER   what the relay refuses whoever asks: a page of another site, what is not the protocol, events to keep, junk for the World's open room; the build refuses sources that name WebRTC's peer connection
//   MESSAGES            both ways, each once, in order, from the key of who said it; a stranger who listens in is not heard; nothing readable on the way; a relay that gives everything twice; 1.4 MB in pieces
//   THE RELAY AWAY      told in time, joined again without a reload, and the messages go on
//   FIRST CONTACT       a newcomer's proof of work beside a page that stays smooth, and her knock heard by the keeper of the room while junk pours at the relay and, past it, at the keeper
//   NO WEBRTC           in the page, in the World's worker; no socket to anywhere but the relay
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { roomsOf } from '../../../blockchain/relay/wire.js';
import { verifyEventSig } from '../../../client/relay-crypto.js';
import { RELAY_PATH, roomIdOf } from '../../../cloud/relay-config.js';
import { RELAY_PROTO } from '../../../net/relay-proto.js';
import { WORK } from '../../../net/relay-work.js';
import { devHost, pinOf } from '../lib/chain-site-lib.mjs';
import { until } from '../lib/chain-tab-browser.mjs';
import { freePort } from '../lib/chain-world-lib.mjs';
import { Report, engineOn, sleep } from '../lib/check.mjs';
import { flood, junk, refusals, siteOf } from '../lib/wire-ask.mjs';
import { builds } from '../lib/wire-build.mjs';
import { PEER, heard, hears, joined, left, linkOf, openLink, plain, players, prepare, say, saySome, speed, talk, webrtcIn, work, worldLink } from '../lib/wire-page.mjs';
import { messages, tap } from '../lib/wire-tap.mjs';

export const name = 'relay';
export const description = 'The page\'s link to the relay of npm start: messages sealed, signed, once and in order, strangers not heard, a big payload in pieces, the relay gone and back, first contact by proof of work in a flood, no WebRTC, what relay and build refuse';

// thresholds
const LAND_MS = 60000;        // from the click to a land (as chain-world)
const JOIN_MS = 8000;         // a link is open and listens
const DELIVER_MS = 5000;      // ten messages are there
const WORST_MS = 2000;        // ... and none took longer
const DOWN_MS = 4000;         // the page says that the relay is gone
const RECONNECT_MS = 15000;   // it is back, and so is the link
const BIG = 1400000;          // letters: as many as the state of a World had
const BIG_MS = 20000;
const N = 10;                 // messages each way
const WORK_MS = 30000;        // a newcomer's proof of work
const GAP_MS = 100;           // the page's own thread stands still no longer meanwhile
const SEARCH_MS = 5000;       // the search on average at the published difficulty
const KNOCK_MS = 5000;        // the keeper hears the newcomer, in the flood
const OWN_MS = 40000;         // the relay takes the lands' copy, and the World's link says whose it is
const JUNK = 50;              // of a flood, a second

const FIELDS = ['content', 'created_at', 'id', 'kind', 'pubkey', 'sig', 'tags'];
const ROOM = 'verify:one', OTHER = 'verify:two';

async function played(r, { all, dev, people, shot, site, taps, tmp }) {
  const gid = pinOf(dev).genesis, m = r.metric('ms', {}), T0 = Date.now(), lap = (k) => { m[k] = Date.now() - T0; }, [A, B] = await players(dev, { all, genesis: gid, landMs: LAND_MS, people, taps, tmp }); lap('lands');
  const t = await tap(Number(new URL(dev.url).port), '127.0.1.3'); taps.push(t); const C = await plain(A.browser.browser, t.url, 'Cleo', all); C.tap = t; C.url = t.url; C.key = await prepare(C.page, gid); const three = [A, B, C], keys = three.map((p) => p.key);
  const who = ({ land, transport }) => ({ land, transport: transport.pub });

  // who they are, and what the browser has of WebRTC
  r.equal('three players: land keys and transport keys that are the same', 6 - new Set(keys.flatMap((k) => [k.land, k.transport.pub])).size, 0);
  for (const p of [A, B]) { r.equal(`${p.name}: names of WebRTC left in the page`, await webrtcIn(p.page), []); const w = p.page.workers().find((x) => x.url().endsWith('/tab-host.js')); r.equal(`${p.name}: ... and in the World's worker`, w ? await webrtcIn(w) : 'no such worker', []); r.equal(`${p.name}: ... both say so, and the page that it took the peer connection away`, await p.page.evaluate(async (peer) => [window.__game.webrtc.gone && window.__game.webrtc.removed.includes(peer), (await window.__game.local.stats()).webrtc.gone], PEER), [true, true]); }

  // messages, and a stranger in the room
  await openLink(A.page, 'main', { accept: [who(B.key)], rooms: [ROOM] }); await openLink(B.page, 'main', { accept: [who(A.key)], rooms: [ROOM, OTHER] }); await openLink(C.page, 'main', { accept: [who(A.key)], rooms: [ROOM] });
  r.ok(`three links open and listen within ${JOIN_MS} ms`, (await Promise.all(three.map((p) => joined(p.page, 'main', JOIN_MS)))).every(Boolean), await Promise.all(three.map((p) => linkOf(p.page, 'main'))));
  const P = (t) => `messages: ${t}`, o = { n: N, name: 'main', room: ROOM, within: DELIVER_MS, worst: WORST_MS }; await Promise.all([say(C.page, 'main', ROOM, 'c', N), say(B.page, 'main', OTHER, 'other', N)]); m.worst = await talk(r, P, { ...o, a: A, b: B, tag: '' });
  r.ok('the stranger who accepts Ana hears her: he was in the room', await hears(C.page, 'main', 'a', N, DELIVER_MS)); r.equal('messages of the stranger that the two heard', (await Promise.all([A, B].map((p) => heard(p.page, 'main', 'c')))).flat().length, 0);
  r.equal('... that the relay even gave to them', [A, B].map((p) => messages(p.tap, 'page', 'EVENT').filter((x) => x[2].pubkey === C.key.transport.pub).length), [0, 0]); r.equal('Ana hears of another room, and each of her own words', [(await heard(A.page, 'main', 'other')).length, (await heard(A.page, 'main', 'a')).length, (await heard(B.page, 'main', 'b')).length], [0, 0, 0]);
  const s = await Promise.all([A, B].map((p) => linkOf(p.page, 'main'))); r.ok('each link says of its relay: all it sent taken, none refused, how long the way is', s.every((x, i) => x.relay.accepted >= N * (i + 1) && x.relay.refused === 0 && x.provider === 'relay' && !x.usingReserve) && s.every((x) => x.land && x.transport) && s.every((x) => Number.isFinite(x.relay.echoMedianMs) && x.relay.echoSamples > 0), s);

  // what went over the wire
  const said = messages(A.tap, 'relay', 'EVENT').map((x) => x[1]).filter((e) => e.pubkey === A.key.transport.pub), room = await roomIdOf(ROOM), signed = await Promise.all(said.map((e) => verifyEventSig(e))), plainly = [A.key.land, B.key.land, ROOM, '"tag"', '"sent"'];
  r.atLeast('events of Ana\'s link on the wire', said.length, N); r.equal('... with a field more or less, of another kind, with another tag than the room\'s number, or a signature that is not its transport key\'s', said.filter((e, i) => Object.keys(e).sort().join() !== FIELDS.join() || e.kind !== RELAY_PROTO.KIND || JSON.stringify(e.tags) !== JSON.stringify([[RELAY_PROTO.TAG, room]]) || !signed[i]).length, 0);
  const readable = (e) => [e.content, Buffer.from(e.content, 'base64').toString('latin1')].some((x) => plainly.some((w) => x.includes(w))); r.equal('... in which a key, the room\'s name or a word can be read', said.filter(readable).length, 0);
  const asks = messages(A.tap, 'relay', 'REQ').filter((x) => x.slice(2).some((f) => f[`#${RELAY_PROTO.TAG}`]?.includes(room))); r.ok('she asks the relay for the rooms she is in, from her own key and those she accepts, and for nothing kept', asks.length > 0 && asks.every((x) => x.slice(2).every((f) => f.kinds?.join() === String(RELAY_PROTO.KIND) && f.limit === 0 && [...f.authors ?? []].sort().join() === [A.key.transport.pub, B.key.transport.pub].sort().join())), asks);

  // a relay that gives everything twice; a big payload
  A.tap.twice = true; await talk(r, (t) => `a relay that gives all twice: ${t}`, { ...o, a: A, b: B, tag: '2' }); A.tap.twice = false; r.atLeast('... copies that Ana\'s link put aside', (await linkOf(A.page, 'main')).counts.duplicates, N);
  const from = Date.now(), big = await saySome(A.page, 'main', ROOM, BIG); r.equal(`${BIG} letters go in pieces of ${RELAY_PROTO.PIECE_BYTES}`, big.parts, Math.ceil(BIG / RELAY_PROTO.PIECE_BYTES)); const there = await until(B.page, (n) => window.__v.links.main.heard.some((x) => x.length === n && x.hash), BIG, BIG_MS); m.big = Date.now() - from;
  const got = (await heard(B.page, 'main')).filter((x) => x.length === BIG); r.ok(`... and are whole at Bea's within ${BIG_MS} ms, once`, there && got.length === 1 && got[0].hash === big.hash && got[0].parts === big.parts, got); r.equal('... payloads told as incomplete', (await linkOf(B.page, 'main')).incomplete, 0); lap('messages');

  // the relay goes and comes back
  for (const p of three) p.expected = true; await dev.stop(); r.ok(`the relay stopped: the links say so within ${DOWN_MS} ms`, (await Promise.all(three.map((p) => left(p.page, 'main', DOWN_MS)))).every(Boolean)); await dev.start(); const back = Date.now();
  r.ok(`... started: they are in their rooms again within ${RECONNECT_MS} ms, by themselves`, (await Promise.all(three.map((p) => joined(p.page, 'main', RECONNECT_MS)))).every(Boolean)); m.again = Date.now() - back; for (const p of three) p.expected = false; await talk(r, (t) => `after the relay came back: ${t}`, { ...o, a: A, b: B, tag: '3' });
  r.equal('what the two links dropped of all this honest traffic', (await Promise.all([A, B].map((p) => linkOf(p.page, 'main')))).map((x) => Object.entries(x.dropped).filter(([, n]) => n > 0)), [[], []]); lap('back');

  // first contact, in a flood: junk at the relay from one address, and junk that a bad relay gives the keeper all the same
  // (the two do and ask for the work of the published game, more than a World for tests)
  const open = roomsOf(gid).open, id = await roomIdOf(open), bits = site.relayWork.bits; r.equal('a link asks for the work that the site says', s.map((x) => x.work.bits), [bits, bits]); await Promise.all([A, C].map((p) => openLink(p.page, 'door', { bits: WORK.BITS, open })));
  r.ok('keeper and newcomer listen in the World\'s open room', (await Promise.all([A, C].map((p) => joined(p.page, 'door', JOIN_MS)))).every(Boolean)); const ask = messages(A.tap, 'relay', 'REQ').filter((x) => x.slice(2).some((f) => f[`#${RELAY_PROTO.TAG}`]?.includes(id))).at(-1), pour = await junk(gid, id, bits, JUNK * 8);
  const f = await flood({ address: '127.0.0.9', bits, by: 'socket', gid, rate: JUNK, room: id, url: dev.url.replace('http', 'ws') + 'relay' }); let given = 0; const timer = setInterval(() => { for (let k = 0; k < JUNK / 10 && given < pour.length; k++) A.tap.give(ask.conn, JSON.stringify(['EVENT', ask[1], pour[given++]])); }, 100);
  try {
    const w = await work(C.page, 'door', open, WORK_MS); m.work = w; r.ok(`the newcomer's proof of work, ${WORK.BITS} bits, within ${WORK_MS} ms`, w.bits >= WORK.BITS, w); r.atMost('... the page\'s own thread stood still meanwhile for ms', w.gapMs ?? NaN, GAP_MS);
    await until(A.page, () => window.__v.links.door.link.stats().dropped.noWork >= 50, null, KNOCK_MS); await say(C.page, 'door', open, 'knock', 1); r.ok(`her knock is heard by the keeper within ${KNOCK_MS} ms, in the flood`, await hears(A.page, 'door', 'knock', 1, KNOCK_MS), await linkOf(A.page, 'door')); for (let i = 0; i < 100 && f.answers().limited < 50; i++) await sleep(50);
  } finally { clearInterval(timer); m.flood = f.answers(); f.stop(); }
  const [knock, ...more] = await heard(A.page, 'door', 'knock'), keeper = await linkOf(A.page, 'door'), newcomer = await linkOf(C.page, 'door'), foreign = await heard(A.page, 'door'); r.metric('keeper', { counts: keeper.counts, dropped: keeper.dropped });
  r.ok('... once, as a stranger\'s, from her land\'s key', knock?.stranger === true && knock.land === C.key.land && more.length === 0, [knock, more]); r.atLeast('junk that the keeper dropped for its missing work', keeper.dropped.noWork ?? 0, 50); r.equal('... that it opened beside what others said with their work done', keeper.counts.unsealed - foreign.length, 0);
  r.ok('... it looked at the work of each event once at the most', keeper.counts.workChecked <= keeper.counts.received, keeper.counts); r.equal('... and ran out of no budget', keeper.dropped.tooFast ?? 0, 0); r.equal('the newcomer searched once', newcomer.counts.workSolved, 1);
  r.ok('the relay took none of the junk, and held its address to its pace', m.flood.accepted === 0 && m.flood.other === 0 && m.flood.pow > 0 && m.flood.limited >= 50, m.flood);
  const first = messages(C.tap, 'relay', 'EVENT').map((x) => x[1]).filter((e) => e.tags.some((x) => x[0] === WORK.TAG)); r.ok('her event says room and work in the clear, and nothing else', first.length === 1 && first[0].tags.length === 2 && first[0].tags[0][1] === id && first[0].tags[1].length === 4, first);
  const rate = await speed(C.page); m.tries = rate; r.atMost(`the search for the ${WORK.BITS} bits of the published game, on average ms`, Math.round(1000 * 2 ** WORK.BITS / rate), SEARCH_MS); lap('first contact');

  // the World's own link: it says whose it is once the land stands in the copy that the relay has
  const own = []; for (const p of [A, B]) { for (const end = Date.now() + OWN_MS; await worldLink(p.tap, gid) === null && Date.now() < end;) await sleep(250); own.push(await worldLink(p.tap, gid)); } r.equal('the World\'s own link, in its worker, says by a signature that it is the player\'s', own.map((x) => [x?.key, x?.signed]), [A, B].map((p) => [p.key.land, true]));
  r.equal('... and what it says to the others is signed by the key that it named there: events of other keys', [A, B].map((p, i) => messages(p.tap, 'relay', 'EVENT').filter((e) => e.conn === own[i]?.conn && e[1].pubkey !== own[i].transport).length), [0, 0]); r.equal('... players of whom no event with that key was seen there', [A, B].filter((p, i) => !messages(p.tap, 'relay', 'EVENT').some((e) => e.conn === own[i]?.conn && e[1].pubkey === own[i].transport)).map((p) => p.name), []);

  // what the page's policy allows, and nothing went wrong
  C.expected = true; const no = await C.page.evaluate(async (port) => { const n = window.__csp.length; try { new WebSocket(`ws://127.0.0.2:${port}/relay`); } catch { /* told by the event */ } for (let i = 0; i < 100 && window.__csp.length === n; i++) await new Promise((r) => setTimeout(r, 20)); return window.__csp.slice(n); }, new URL(C.url).port);
  r.ok('a socket to a host that the page\'s policy does not name is forbidden', no.length === 1 && /^connect-src ws:\/\/127\.0\.0\.2/.test(no[0]), no); await shot(A); all.csp.push(...(await C.page.evaluate(() => window.__csp)).filter((x) => !no.includes(x))); await Promise.all([A, B].map((p) => p.close()));
  r.equal('console errors, page errors and failed requests', all.problems.slice(0, 10), []); r.equal('what the page\'s policy forbade beside it', all.csp, []); r.equal('requests and sockets to anywhere but the page\'s origin', all.outside.filter((x) => !x.includes('127.0.0.2')).slice(0, 5), []);
  const wrong = [A, B].flatMap((p) => all.sockets.filter(([n, to]) => n === p.name && to !== p.url.replace('http', 'ws') + 'relay')); r.equal('sockets of the World\'s workers to anything but the relay', wrong, []); r.equal('players whose sockets to it were not seen', three.filter((p) => p.tap.sockets === 0).map((p) => p.name), []);
}

export async function run(ctx) {
  const r = new Report(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-relay-')), dev = devHost(path.join(tmp, 'world'), await freePort()), all = { csp: [], outside: [], problems: [], sockets: [] }, people = [], taps = [];
  const shot = async (p) => { if (p?.page && ctx.outDir) { fs.mkdirSync(ctx.outDir, { recursive: true }); await p.page.screenshot({ path: path.join(ctx.outDir, `relay-${p.name}.png`) }).catch(() => {}); } };
  try {
    await dev.start(); const site = await siteOf(dev.url), pin = pinOf(dev); r.equal('the relays that the site names', site.relays, { own: [RELAY_PATH], reserve: [] });
    await refusals(r, (t) => `npm start: ${t}`, { base: dev.url.slice(0, -1), bits: site.relayWork.bits, by: 'socket', code: 401, from: (n) => `127.0.0.${10 + n}`, gid: pin.genesis, url: dev.url.replace('http', 'ws') + 'relay' });
    const built = builds(r, { pin: path.join(dev.dir, 'world.json'), site: dev.site, tmp }); built.catch(() => {});
    if (ctx.browser !== false && engineOn('chromium')) { await built; await played(r, { all, dev, people, shot, site, taps, tmp }).catch(async (e) => { r.ok('played to its end', false, String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); for (const p of people) await shot(p); }); }
    await built;
  } finally { await Promise.all(people.map((p) => p.gone())); await Promise.all(taps.map((t) => t.close())); await dev.stop().catch(() => {}); fs.rmSync(tmp, { force: true, maxRetries: 5, recursive: true, retryDelay: 200 }); }
  return r.result();
}
