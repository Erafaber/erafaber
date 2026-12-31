// The page's side of the AI link (client/ai-link.js AiLink) as its player sees it: which ports it looks at and when, what
// becomes of the calls when the page's World is made again, and when the "AI linked" button says that a call was answered.
// On a virtual clock (test/lib/sim-clock.js) with sockets in memory (test/lib/mem-ws.js). What it refuses of a helper that
// lies is in test/helper.test.js; the helper itself in test/real/helper.test.js. SPEC.md "The AI helper".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Table, many, seated } from '../blockchain/test/lands-seat.js';
import { PART } from '../blockchain/game/rules.js';
import { AiLink, FIRST_PORT_WAIT_MS, HOST_MAX_CHARS, REST_AFTER_MS } from '../client/ai-link.js';
import { LINK_PROTOCOL, randomB64, startPake } from '../client/link-crypto.js';
import { inputSchema } from '../helper/tool-schemas.js';
import { DEFAULT_LIMITS } from '../net/limits.js';
import { MemPorts } from './lib/mem-ws.js';
import { SimClock } from './lib/sim-clock.js';

/** A test on a virtual clock: S.until(cond, ms, what) and S.sleep(ms) drive it, in virtual ms. */
function simTest(name, fn) {
  test(name, { timeout: 60_000 }, async () => {
    const clock = new SimClock({ seed: `ai-link:${name}` });
    try {
      await fn({ clock, now: clock.now, ports: new MemPorts(clock), sleep: (ms) => clock.run(clock.sleep(ms)), until: (cond, maxMs, what) => clock.run(cond, { maxMs, what }) });
    } finally { clock.close(); }
  });
}

const greeting = (nonce) => JSON.stringify({ t: 'hello', v: LINK_PROTOCOL, app: 'erafaber-helper', version: 'x', nonce });

/** A helper on a port in memory that knows the code the page shows: H.pair(code), H.confirm(), H.tool(id, name, args), H.result(id). */
function memHelper(ports, port) {
  const H = { chan: null, conn: null, opened: [] };
  ports.listen(port, (ws) => {
    const c = { msgs: [], nonce: randomB64(), ws };
    H.conn = c;
    ws.on('message', async (d) => {
      const m = JSON.parse(String(d));
      if (m.t === 's' && H.chan) { H.opened.push(await H.chan.open(m)); return; }
      c.msgs.push(m);
    });
    ws.send(greeting(c.nonce));
  });
  H.pair = async (code) => {
    const offer = H.conn.msgs.filter((m) => m.t === 'offer').at(-1);
    const pake = await startPake('helper', code, H.conn.nonce, offer.salt);
    H.keys = await pake.finish(offer.y);
    H.conn.ws.send(JSON.stringify({ t: 'prove', salt: offer.salt, y: pake.y, mac: H.keys.helperMac }));
  };
  H.confirm = async () => { H.chan = H.keys.channel('helper'); H.conn.ws.send(await H.chan.seal({ t: 'paired', client: 'Test AI' })); };
  H.tool = async (id, name, args = {}) => H.conn.ws.send(await H.chan.seal({ t: 'tool', id, name, args }));
  H.result = (id) => H.opened.find((m) => m.t === 'result' && m.id === id);
  return H;
}
/** Pairs the page with the helper, as a player does by telling his AI the code. */
async function paired(S, H, page) {
  await S.until(() => page.state === 'waiting' && H.conn?.msgs.some((m) => m.t === 'offer'), 5000, 'the page offers its code');
  await H.pair(page.code);
  await S.until(() => H.conn.msgs.some((m) => m.t === 'proof'), 5000, 'the page proves back');
  await H.confirm();
  await S.until(() => page.state === 'linked', 5000, 'linked');
}

simTest('the page\'s AI link stays paired when the page\'s World is made again: a call in flight fails with a retryable error, later calls work', async (S) => {
  const H = memHelper(S.ports, 47950);
  // the page's World: a land's seat, whose orders wait for the next block; `there` is whether the page has a World now
  let T = seated(5, 1), there = true, blocks = true;
  const asked = new Map();
  const page = new AiLink({
    makeSocket: (url) => S.ports.socket(url), now: S.now, ports: () => [47950],
    send: (m) => { if (!there) return false; asked.set(T.call(T.seats[0], { args: m.args, tool: m.name }), m.id); return true; },
    unavailable: () => (there ? null : 'The World is being opened. Try again in a few seconds.'),
  });
  const beat = S.clock.timers.setInterval(() => {
    if (blocks) T.block();
    for (const [mine, id] of asked) { const a = T.seats[0].had.get(mine); if (a) { asked.delete(mine); page.onToolResult({ ...a, id }); } }
  }, 100);
  const wall = () => ({ parts: many(T.seats[0], 3) }), stands = () => T.seats[0].seat.page.world.parts(T.seats[0].seat.page.plot).length;
  page.start();
  await paired(S, H, page);
  await H.tool('h1', 'place_parts', wall());
  await S.until(() => H.result('h1'), 10000, 'answered through the link');
  assert.equal(H.result('h1').ok, true, H.result('h1').error);
  assert.equal(stands(), 3);
  // no block comes, so the call stays in flight; then the World is closed and made again
  blocks = false;
  await H.tool('h2', 'place_parts', wall());
  await S.sleep(1000);
  assert.equal(H.result('h2'), undefined, 'in flight');
  there = false;
  asked.clear();
  page.hostDown();
  await S.until(() => H.result('h2'), 2000, 'the call in flight is answered');
  assert.equal(H.result('h2').ok, false);
  assert.match(H.result('h2').error, /being made again .* may still be applied/);
  await H.tool('h3', 'get_land');
  await S.until(() => H.result('h3'), 2000, 'a call meanwhile is answered at once');
  assert.equal(H.result('h3').ok, false);
  assert.match(H.result('h3').error, /being opened\. Try again/, 'with what the page says of it');
  assert.equal(page.state, 'linked', 'still paired');
  T = seated(6, 1); assert.ok(T instanceof Table);
  there = blocks = true;
  await H.tool('h4', 'place_parts', wall());
  await S.until(() => H.result('h4'), 5000, 'answered by the new World');
  assert.equal(H.result('h4').ok, true, H.result('h4').error);
  assert.equal(stands(), 3);
  assert.equal(page.state, 'linked');
  assert.equal(H.opened.filter((m) => m.t === 'result').length, 4, 'each call was answered once');
  S.clock.timers.clearInterval(beat);
  page.unlink();
});

simTest('the largest calls the schemas allow (200 parts of the longest numbers, 600 ids of the longest) reach the page\'s host whole, and within what it takes; a larger one is refused with what to do', async (S) => {
  const H = memHelper(S.ports, 47950), got = [];
  const page = new AiLink({ makeSocket: (url) => S.ports.socket(url), now: S.now, ports: () => [47950], send: (m) => { got.push(m); page.onToolResult({ id: m.id, ok: true, result: {} }); return true; } });
  page.start();
  await paired(S, H, page);
  // no number is written longer than these, within what the schema lets by
  const long = { color: '#aabbcc', gate: false, material: 'crystal', rot: -359.99999999999994, shape: 'cylinder', sx: 0.10000000000000002, sy: 11.999999999999998, sz: 0.30000000000000004, x: 23.000000000000004, y: 29.999999999999996, z: 0.10000000000000002 };
  const calls = { place_parts: { dry_run: false, parts: Array(PART.MAX_PER_CALL).fill(long) }, remove_parts: { ids: Array(PART.MAX_PER_PLOT).fill('p'.repeat(64)) } };
  for (const [name, args] of Object.entries(calls)) {
    assert.deepEqual(inputSchema(name).parse(args), args, `${name}: the schema takes it`);
    await H.tool(name, name, args);
    await S.until(() => H.result(name), 5000, name);
    assert.equal(H.result(name).ok, true, H.result(name).error);
    const m = got.at(-1), text = JSON.stringify(m);
    assert.deepEqual(m.args, args, 'whole');
    assert.ok(text.startsWith('{"t":"tool"') && text.length > 40000 && text.length <= DEFAULT_LIMITS.maxToolMessageChars, `${name}: ${text.length} characters`);
  }
  assert.throws(() => inputSchema('place_parts').parse({ parts: Array(PART.MAX_PER_CALL + 1).fill(long) }));
  assert.equal(HOST_MAX_CHARS, DEFAULT_LIMITS.maxToolMessageChars, 'the page and its host have one bound');
  await H.tool('large', 'save_blueprint', { name: 'x'.repeat(HOST_MAX_CHARS) });
  await S.until(() => H.result('large'), 5000, 'the refusal');
  assert.match(H.result('large').error, /too large .* split it into smaller calls/);
  assert.equal(got.length, 2, 'and the host is not sent it: that would close the page\'s connection');
  page.unlink();
});

simTest('the pairing scan tries the port that last paired alone first; the rest of the range follows (at once when nothing answers there)', async (S) => {
  const range = [47960, 47961, 47962, 47963];
  const H = memHelper(S.ports, 47962);
  const store = (v) => ({ v, sets: [], get() { return this.v; }, set(p) { this.v = p; this.sets.push(p); } });
  const opened = [];
  const make = (lastPort) => new AiLink({
    send: () => true, ports: () => range, now: S.now, lastPort,
    makeSocket: (url) => { opened.push({ port: Number(new URL(url).port), at: S.now() }); return S.ports.socket(url); },
  });
  // the helper is on the port that last paired: no other port is opened while the player pairs
  const last = store(47962);
  let page = make(last);
  const t0 = S.now();
  page.start();
  await S.until(() => page.state === 'waiting' && H.conn?.msgs.some((m) => m.t === 'offer'), 5000, 'the code is offered to the helper');
  assert.deepEqual(opened.map((o) => o.port), [47962], 'only the port that last paired');
  await S.sleep(REST_AFTER_MS - 1000 - (S.now() - t0));
  assert.deepEqual(opened.map((o) => o.port), [47962], `the rest waits ${REST_AFTER_MS} ms`);
  await S.until(() => opened.length === range.length, 3000, 'then the rest of the range is scanned too (a second helper is still found)');
  assert.deepEqual(opened.map((o) => o.port).sort(), [...range].sort(), 'every port once');
  await paired(S, H, page);
  assert.deepEqual(last.sets, [47962], 'the port is kept for the next search');
  page.unlink();
  // nothing on the port that last paired: the rest at once (within a few ms), and the helper is found
  opened.length = 0;
  page = make(store(47960));
  const t1 = S.now();
  page.start();
  await S.until(() => page.state === 'waiting', 5000, 'the helper is found');
  assert.equal(opened[0].port, 47960, 'the remembered port first');
  assert.deepEqual(opened.slice(1).map((o) => o.port), [47961, 47962, 47963], 'then the rest, in the range\'s order');
  assert.ok(opened[1].at - t1 < 100, `the rest right after it failed (${opened[1].at - t1} ms)`);
  page.unlink();
  // no remembered port: the whole range at once
  opened.length = 0;
  page = make(store(null));
  page.start();
  await S.until(() => page.state === 'waiting', 5000, 'found');
  assert.deepEqual(opened.map((o) => o.port), range);
  assert.ok(opened.every((o) => o.at === opened[0].at), 'in one scan');
  page.unlink();
  // a connect that stays pending on the remembered port does not hold the rest back
  opened.length = 0;
  page = new AiLink({
    send: () => true, ports: () => range, now: S.now, lastPort: store(47961),
    makeSocket: (url) => { const port = Number(new URL(url).port); opened.push({ port, at: S.now() }); return port === 47961 ? { readyState: 0, close() {}, send() {} } : S.ports.socket(url); },
  });
  const t2 = S.now();
  page.start();
  await S.until(() => page.state === 'waiting', 5000, 'found past a pending connect');
  assert.ok(opened[1].at - t2 >= FIRST_PORT_WAIT_MS && opened[1].at - t2 < FIRST_PORT_WAIT_MS + 100, `the rest after ${FIRST_PORT_WAIT_MS} ms`);
  page.unlink();
});

simTest('the pairing scan: a helper on the port that last paired greets and goes away; one scan chain follows (the rest timer does not start a second)', async (S) => {
  const range = [47960, 47961, 47962, 47963];
  const srv = S.ports.listen(47962, (ws) => ws.send(greeting(randomB64())));
  const opened = [];
  const page = new AiLink({
    send: () => true, ports: () => range, now: S.now, lastPort: { get: () => 47962, set() {} },
    makeSocket: (url) => { opened.push({ port: Number(new URL(url).port), at: S.now() }); return S.ports.socket(url); },
  });
  const t0 = S.now();
  page.start();
  await S.until(() => page.state === 'waiting', 5000, 'the helper on the remembered port greets');
  await S.sleep(2000 - (S.now() - t0));
  srv.close();   // the helper quits
  await S.sleep(40000);
  const at = opened.filter((o) => o.port === 47960).map((o) => o.at - t0);
  const gaps = at.slice(1).map((v, i) => v - at[i]);
  assert.ok(at.length >= 3, `the search goes on (${at})`);
  assert.ok(gaps.every((g, i) => i === 0 || g >= gaps[i - 1]), `one chain, each wait as long as the one before or longer (scans at ${at.join(' ')} ms)`);
  page.unlink();
});

test('the AI indicator counts from the answer: a call in flight has no answeredAt; the answer, a timeout or a refusal sets it', () => {
  let now = 1000;
  const seen = [];
  const page = new AiLink({ send: () => true, makeSocket: () => { throw new Error('no sockets in this test'); }, ports: () => [], now: () => now, lastPort: { get: () => null, set() {} } });
  page.onCall = (c) => seen.push({ ...c });
  page._reply = () => {};
  page.state = 'linked';
  page._tool({}, { t: 'tool', id: 'a', name: 'order_units', args: {} });
  assert.deepEqual(page.view().lastCall, { name: 'order_units', at: 1000 }, 'in flight: no answer yet (the button shows "working…")');
  now = 2200;   // its block holds it about a second later
  assert.equal(page.onToolResult({ id: 'ai:1', ok: true, result: {} }), true);
  assert.deepEqual(page.view().lastCall, { name: 'order_units', at: 1000, answeredAt: 2200 }, 'the time counts from here');
  assert.deepEqual(seen.map((c) => c.answeredAt ?? null), [null, 2200], 'drawn at once on the answer too');
  // an older call's answer does not move the newer one's
  now = 3000;
  page._tool({}, { t: 'tool', id: 'b', name: 'get_land', args: {} });
  page._tool({}, { t: 'tool', id: 'c', name: 'craft', args: {} });
  now = 3500;
  page.onToolResult({ id: 'ai:2', ok: true, result: {} });
  assert.equal(page.view().lastCall.name, 'craft');
  assert.equal(page.view().lastCall.answeredAt, undefined, 'craft still in flight');
  // the game connection goes away: the calls in flight are answered (retryable), the indicator too
  now = 4000;
  page.hostDown();
  assert.equal(page.view().lastCall.answeredAt, 4000);
  // refused at once (no game connection): answered at once
  page.send = () => false;
  now = 5000;
  page._tool({}, { t: 'tool', id: 'd', name: 'get_rules', args: {} });
  assert.deepEqual(page.view().lastCall, { name: 'get_rules', at: 5000, answeredAt: 5000 });
  for (const p of page.pending.values()) clearTimeout(p.timer);
  page.pending.clear();
  page.unlink();
  assert.equal(page.view().lastCall, null);
});
