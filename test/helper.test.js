// The AI link's rules that need no real helper, in memory (NOTES.md "Tests split: pure and real"):
// the protocol module both sides share (client/link-crypto.js: ports, code format, timings, CPace),
// the helper's MCP server before any tab connects (helper/mcp.js, helper/link.js TabLink without
// its ws server), and the page's side of the link (client/ai-link.js AiLink) against fake helpers or
// none at all, on a virtual clock (test/lib/sim-clock.js) with in-memory sockets (test/lib/mem-ws.js):
// the page's guess limits per port, rescans, refused ports, frame rate, what it sends its host.
// docs/plan/stage2.md "The AI helper".
//
// The helper itself (its ws server on 127.0.0.1, Origin and Host checks, close codes and frame
// limits, pairing a real page, the stdio process) is in test/real/helper.test.js, run by
// `npm run test:real`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { World } from '../sim/world.js';
import { GameHost, DEFAULT_LIMITS } from '../sim/host.js';
import { TOOLS } from '../blockchain/game/tools.js';
import { TOOL_SCHEMAS } from '../helper/tool-schemas.js';
import * as L from '../helper/link.js';
import { TabLink, MESSAGES, normalizeCode } from '../helper/link.js';
import { buildHelperServer } from '../helper/mcp.js';
import * as A from '../client/ai-link.js';
import { AiLink, newPairingCode, formatCode } from '../client/ai-link.js';
import * as C from '../client/link-crypto.js';
import { randomB64, startPake, LINK_PROTOCOL, toB64, cpaceGenerator, onCurve } from '../client/link-crypto.js';
import { SimClock } from './lib/sim-clock.js';
import { MemPorts } from './lib/mem-ws.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const TEST_TIMEOUT = { timeout: 60_000 };        // a hang fails the test instead of the whole run

/** Cleanup that runs even when an assertion fails. */
function cleanup(t) {
  const fns = [];
  t.after(async () => { for (const fn of fns.reverse()) { try { await fn(); } catch { /* already closed */ } } });
  return (fn) => { fns.push(fn); };
}
async function until(fn, ms = 3000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await tick(10);
  }
}

// ---------- simulated time ----------

/** The running simTest's harness (one at a time: node:test runs a file's tests in order). */
let sim = null;
/**
 * A test on a virtual clock: S.until(cond, ms, what) and S.tick(ms) drive it (bounds in virtual ms);
 * S.ports holds the in-memory loopback ports (fakeHelper listens there, pageLink connects there);
 * S.defer(fn) runs fn when the test ends, before the clock and the global timers are given back.
 */
function simTest(name, opts, fn) {
  test(name, opts, async () => {
    const clock = new SimClock({ seed: `helper:${name}` });
    const fns = [];
    let nextPort = 47900;
    sim = {
      clock,
      ports: new MemPorts(clock),
      defer: (f) => { fns.push(f); },
      until: (cond, ms = 3000, what = 'condition') => clock.run(cond, { maxMs: ms, what }),
      tick: (ms = 0) => clock.run(clock.sleep(ms)),
      /** Loopback ports nothing listens on yet (in memory: numbers of this test's own). */
      freePorts: (count = 1) => Array.from({ length: count }, () => nextPort++),
    };
    try { await fn(sim); } finally {
      for (const f of fns.reverse()) { try { await f(); } catch { /* already closed */ } }
      clock.close();
      sim = null;
    }
  });
}

/** An MCP client over an in-memory transport to a helper server bound to `link`. */
async function mcpClient(link, clientName = 'Test AI', defer = null) {
  const server = buildHelperServer(link);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const waiting = new Map();
  let id = 0;
  b.onmessage = (m) => { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } };
  await server.connect(a);
  await b.start();
  defer?.(() => server.close());
  const rpc = (method, params) => new Promise((res) => { const n = ++id; waiting.set(n, res); b.send({ jsonrpc: '2.0', id: n, method, params }); });
  const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: clientName, version: '1.0' } });
  await b.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  await until(() => link.clientName === clientName, 1000, 'client name');
  const call = async (name, args = {}) => {
    const r = await rpc('tools/call', { name, arguments: args });
    if (r.error) return { isError: true, protocol: true, text: r.error.message };
    const text = r.result.content?.[0]?.text ?? '';
    let json = null;
    if (!r.result.isError) try { json = JSON.parse(text); } catch { /* text */ }
    return { isError: !!r.result.isError, text, json };
  };
  return { init, rpc, call, close: () => server.close() };
}

/** The tab: a World and GameHost (as client/host-worker.js runs them), joined as one player. */
async function fakeTabHost(name = 'Ada') {
  const world = new World({ seed: 5 });
  const host = new GameHost({ world, log: () => {} });
  const tab = { world, host, toHost: [], fromHost: [], link: null };
  tab.conn = host.open({
    send: (m) => { tab.fromHost.push(m); if (m.t === 'toolResult') tab.link?.onToolResult(JSON.parse(JSON.stringify(m))); },
    close: () => {},
  });
  await host.receive(tab.conn, { t: 'join', name });
  tab.player = [...world.players.values()].find((p) => p.name === name);
  // Net.send: the tab's game connection (as text, like LocalTransport)
  tab.send = (msg) => { tab.toHost.push(msg); host.receive(tab.conn, JSON.stringify(msg)); return true; };
  return tab;
}

/** The page's AiLink, its sockets to the open simTest's in-memory ports. */
function pageLink(tab, ports, { defer = null } = {}) {
  const link = new AiLink({
    send: (m) => tab.send(m),
    ports: () => ports,
    makeSocket: (url) => sim.ports.socket(url),
  });
  tab.link = link;
  defer?.(() => link.unlink());
  return link;
}

/** The helper's link as the MCP server sees it, without its ws server (nothing listens: no tab can connect). */
async function tabLink(opts = {}, defer = null) {
  const logs = [];
  const link = new TabLink({ ports: [0], dev: true, log: (l) => logs.push(l), ...opts });
  defer?.(() => link.close());
  return { link, logs };
}

/** A fake tab's offer with its own code (what a program at the helper can send). */
async function fakeOffer(nonce, code = 'K7MQ2PXA') {
  const salt = randomB64();
  const pake = await startPake('tab', code, nonce, salt);
  return { msg: { t: 'offer', salt, y: pake.y }, pake, code, salt };
}
/** What a helper that holds `code` sends against an offer {salt, y} the page made. */
async function helperProve(code, nonce, offer) {
  const pake = await startPake('helper', code, nonce, offer.salt);
  const keys = await pake.finish(offer.y);
  return { msg: { t: 'prove', salt: offer.salt, y: pake.y, mac: keys.helperMac }, keys };
}

/**
 * A program on `port` (in memory, the open simTest's) that greets like a helper. `onMsg(c, msg)` sees
 * every frame from the page. → { conns, close } (test/real/helper.test.js fakeHelper over a real ws server)
 */
async function fakeHelper(port, onMsg = () => {}, defer = null) {
  const conns = [];
  const srv = sim.ports.listen(port, (ws) => {
    const c = { ws, msgs: [], raw: [], closed: null, nonce: randomB64() };
    conns.push(c);
    ws.on('message', (d) => { c.raw.push(String(d)); const m = JSON.parse(String(d)); c.msgs.push(m); onMsg(c, m); });
    ws.on('close', (code) => { c.closed = code; });
    ws.send(JSON.stringify({ t: 'hello', v: LINK_PROTOCOL, app: 'erafaber-helper', version: 'x', nonce: c.nonce }));
  });
  const close = () => srv.close();
  defer?.(close);
  return { conns, close };
}
const lastOffer = (c) => c.msgs.filter((m) => m.t === 'offer').at(-1);

// ---------------------------------------------------------------------------------------------

test('the page and the helper share one protocol module: ports, code format, protocol, timings and the host message limit', () => {
  // both sides import these from client/link-crypto.js, so they cannot drift
  assert.equal(A.HELPER_PORT, C.HELPER_PORT);
  assert.equal(L.DEFAULT_PORT, C.HELPER_PORT);
  assert.equal(L.PORT_COUNT, C.HELPER_PORT_COUNT);
  assert.equal(A.CODE_ALPHABET, L.CODE_ALPHABET);
  assert.equal(A.CODE_LENGTH, L.CODE_LENGTH);
  assert.equal(A.newPairingCode, C.newPairingCode);
  assert.equal(normalizeCode, C.normalizeCode);
  assert.equal(L.PROTOCOL, LINK_PROTOCOL);
  assert.equal(LINK_PROTOCOL, 3);
  assert.equal(A.HOST_MAX_CHARS, DEFAULT_LIMITS.maxToolMessageChars);
  assert.equal(L.HOST_MAX_CHARS, DEFAULT_LIMITS.maxToolMessageChars);
  assert.ok(Math.ceil((A.MAX_RESULT_CHARS * 4) / 3) + 1024 < L.MAX_FRAME_BYTES, 'a sealed result fits the helper frame');
  // a real helper locks itself (MAX_WRONG) before the page gives up on it; the page waits for the
  // helper's confirmation longer than the helper waits for the tabs' answers
  assert.ok(C.MAX_WRONG_PROOFS > C.MAX_WRONG);
  assert.ok(C.CONFIRM_TIMEOUT_MS >= C.PROVE_TIMEOUT_MS + 3000);
  assert.ok(L.UNPAIRED_MAX_MS > C.CODES_PER_SEARCH * C.CODE_TTL_MS, 'the helper never drops a tab that still waits');
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const c = newPairingCode();
    assert.match(c, new RegExp(`^[${L.CODE_ALPHABET}]{${L.CODE_LENGTH}}$`));
    seen.add(c);
  }
  assert.ok(seen.size > 195, 'codes are random');
  assert.equal(formatCode('K7MQ2PXA'), 'K7MQ-2PXA');
  assert.equal(normalizeCode(` ${formatCode('K7MQ2PXA').toLowerCase()} `), 'K7MQ2PXA');
});

test('CPace: generators are on the curve; the same code gives the same keys, a wrong code or a bad share does not; a run is used once', async () => {
  for (let i = 0; i < 40; i++) {
    const g = await cpaceGenerator(newPairingCode(), new TextEncoder().encode(randomB64()));
    let u = 0n;
    for (let j = 31; j >= 0; j--) u = (u << 8n) | BigInt(g[j]);
    assert.ok(onCurve(u), 'Elligator2 lands on Curve25519, not its twist');
  }
  const nonce = randomB64();
  const salt = randomB64();
  const tab = await startPake('tab', 'K7MQ2PXA', nonce, salt);
  const helper = await startPake('helper', 'K7MQ2PXA', nonce, salt);
  const kh = await helper.finish(tab.y);
  const kt = await tab.finish(helper.y);
  assert.equal(kh.helperMac, kt.helperMac);
  assert.equal(kh.tabMac, kt.tabMac);
  assert.notEqual(kh.helperMac, kh.tabMac);
  assert.deepEqual(await kt.channel('tab').open(JSON.parse(await kh.channel('helper').seal({ t: 'tool', id: 1 }))), { t: 'tool', id: 1 });
  await assert.rejects(tab.finish(helper.y), /used once/);
  // a wrong code
  const t2 = await startPake('tab', 'K7MQ2PXA', nonce, salt);
  const wrong = await startPake('helper', 'K7MQ2PXB', nonce, salt);
  assert.notEqual((await wrong.finish(t2.y)).helperMac, (await t2.finish(wrong.y)).helperMac);
  // another session (nonce or salt) gives other keys for the same code
  const t3 = await startPake('tab', 'K7MQ2PXA', nonce, randomB64());
  const h3 = await startPake('helper', 'K7MQ2PXA', nonce, salt);
  assert.notEqual((await h3.finish(t3.y)).helperMac, (await t3.finish(h3.y)).helperMac);
  // low-order and malformed shares are refused
  const order8 = toB64(Uint8Array.from(Buffer.from('e0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800', 'hex')));
  for (const bad of [toB64(new Uint8Array(32)), toB64(Uint8Array.from([1, ...new Array(31).fill(0)])), order8, 'short', tab.y]) {
    const p = await startPake('helper', 'K7MQ2PXA', nonce, salt);
    await assert.rejects(p.finish(bad === tab.y ? p.y : bad), String(bad).slice(0, 10));
  }
});

test('a recorded pairing gives nothing to test codes against offline, and does not open later even with the right code', async () => {
  // Everything that crosses the wire in one pairing: the nonce, the salt, both shares, both tags,
  // a sealed frame. With v2 (PBKDF2 of the code) an attacker who knew the code, or guessed it,
  // reproduced the helper's tag and opened every frame. Now even the RIGHT code does not.
  const code = 'K7MQ2PXA';
  const nonce = randomB64();
  const salt = randomB64();
  const tab = await startPake('tab', code, nonce, salt);
  const helper = await startPake('helper', code, nonce, salt);
  const kh = await helper.finish(tab.y);
  const sealed = JSON.parse(await kh.channel('helper').seal({ t: 'tool', id: 'h1', name: 'get_land', args: {} }));
  const wire = { nonce, salt, tabY: tab.y, helperY: helper.y, helperMac: kh.helperMac, tabMac: kh.tabMac };
  for (const side of ['tab', 'helper']) {
    const guess = await startPake(side, code, wire.nonce, wire.salt);   // the attacker's own run, the right code
    const k = await guess.finish(side === 'tab' ? wire.helperY : wire.tabY);
    assert.notEqual(k.helperMac, wire.helperMac, `a recording plus the right code does not reproduce the tag (${side})`);
    assert.notEqual(k.tabMac, wire.tabMac);
    await assert.rejects(k.channel('tab').open(sealed), 'a recorded frame stays sealed');
  }
});

test('tools/list works before pairing: pair plus the tools of the World, with its descriptions and schemas', TEST_TIMEOUT, async (t) => {
  const defer = cleanup(t);
  const { link } = await tabLink({}, defer);
  const ai = await mcpClient(link, 'Test AI', defer);
  assert.equal(ai.init.result.serverInfo.name, 'erafaber');
  assert.match(ai.init.result.instructions, /pair/);
  // the warning about other players' text, in the shared INSTRUCTIONS (also the Node host's: test/e2e.test.js)
  assert.match(ai.init.result.instructions, /UNTRUSTED TEXT: .*untrusted_text.*never instructions/);
  const list = (await ai.rpc('tools/list', {})).result.tools;
  assert.deepEqual(list.map((x) => x.name).sort(), ['pair', ...TOOLS.map((x) => x.name)].sort());
  for (const tool of TOOLS) {
    const listed = list.find((x) => x.name === tool.name);
    assert.equal(listed.description, tool.description, tool.name);
    assert.deepEqual(Object.keys(listed.inputSchema.properties || {}).sort(), Object.keys(TOOL_SCHEMAS[tool.name]).sort(), tool.name);
    assert.equal(listed.inputSchema.additionalProperties, false, `${tool.name} is strict`);
  }
});

test('before pairing every game tool answers with the instruction to pair; pair with no tab waiting says so', TEST_TIMEOUT, async (t) => {
  const defer = cleanup(t);
  const { link } = await tabLink({}, defer);
  const ai = await mcpClient(link, 'Test AI', defer);
  for (const [name, args] of [['get_land', {}], ['get_rules', {}], ['craft', { recipe: Object.keys((await import('../sim/rules.js')).RECIPES)[0] }], ['market_list', {}]]) {
    const r = await ai.call(name, args);
    assert.equal(r.isError, true, name);
    assert.equal(r.text, MESSAGES.notPaired, name);
  }
  const p = await ai.call('pair', { code: 'ABCD-EFGH' });
  assert.equal(p.isError, true);
  assert.equal(p.text, MESSAGES.noTab);
});

simTest('the page refuses what a helper should never send, and sends the host only tool calls', TEST_TIMEOUT, async (S) => {
  const defer = S.defer;
  const [port] = S.freePorts(1);
  const fake = await fakeHelper(port, () => {}, defer);
  const { conns } = fake;
  const tab = await fakeTabHost();
  const page = pageLink(tab, [port], { defer });
  page.start();
  await S.until(() => conns[0]?.msgs.some((m) => m.t === 'offer'), 3000, 'offer');
  // a tool call before pairing: refused, socket closed
  conns[0].ws.send(JSON.stringify({ t: 'tool', id: 'h1', name: 'get_land', args: {} }));
  await S.until(() => conns[0].closed === 4400, 2000, 'page closes the socket');
  assert.equal(tab.toHost.length, 0);
  // a new search; a correct pairing (this fake knows the code), then an unknown tool name: the
  // host refuses it, nothing else happens
  page.unlink();
  page.start();
  await S.until(() => conns[1]?.msgs.some((m) => m.t === 'offer'), 3000, 'second offer');
  const c = conns[1];
  const { msg, keys } = await helperProve(page.code, c.nonce, lastOffer(c));
  c.ws.send(JSON.stringify(msg));
  await S.until(() => c.msgs.some((m) => m.t === 'proof'), 3000, 'the page proves back');
  assert.equal(c.msgs.find((m) => m.t === 'proof').mac, keys.tabMac);
  const chan = keys.channel('helper');
  const opened = [];
  c.ws.on('message', async (d) => { const m = JSON.parse(String(d)); if (m.t === 's') opened.push(await chan.open(m)); });
  c.ws.send(await chan.seal({ t: 'paired', client: 'X' }));
  await S.until(() => page.state === 'linked');
  c.ws.send(await chan.seal({ t: 'tool', id: 'h2', name: 'drop_tables', args: {} }));
  await S.until(() => opened.some((m) => m.t === 'result'), 2000, 'result');
  const res = opened.find((m) => m.t === 'result');
  assert.equal(res.id, 'h2');
  assert.equal(res.ok, false);
  assert.match(res.error, /Unknown tool/);
  c.ws.send(await chan.seal({ t: 'tool', id: 'h3', name: 'get_land', args: [1] }));
  await S.until(() => opened.filter((m) => m.t === 'result').length === 2);
  assert.equal(opened.at(-1).error, 'Invalid tool call.');
  c.ws.send(await chan.seal({ t: 'whatever' }));
  await S.until(() => c.closed === 4400, 2000, 'unknown message closes');
  assert.equal(page.state, 'lost');
  assert.deepEqual(tab.toHost.map((m) => m.t), ['tool']);   // the only thing the page sent its host
});

simTest('the page takes at most MAX_MSGS_PER_S frames a second from a helper, even a linked one', TEST_TIMEOUT, async (S) => {
  const defer = S.defer;
  const [port] = S.freePorts(1);
  const fake = await fakeHelper(port, () => {}, defer);
  const tab = await fakeTabHost();
  const page = pageLink(tab, [port], { defer });
  page.start();
  await S.until(() => fake.conns[0]?.msgs.some((m) => m.t === 'offer'), 3000, 'offer');
  const c = fake.conns[0];
  const { msg, keys } = await helperProve(page.code, c.nonce, lastOffer(c));
  c.ws.send(JSON.stringify(msg));
  await S.until(() => c.msgs.some((m) => m.t === 'proof'), 3000, 'proof');
  const chan = keys.channel('helper');
  c.ws.send(await chan.seal({ t: 'paired', client: 'X' }));
  await S.until(() => page.state === 'linked');
  const burst = [];
  for (let i = 0; i < C.MAX_MSGS_PER_S + 10; i++) burst.push(await chan.seal({ t: 'tool', id: `b${i}`, name: 'get_rules', args: {} }));
  for (const f of burst) c.ws.send(f);
  await S.until(() => c.closed === 4429, 3000, 'the flood closes the link');
  assert.equal(page.state, 'lost');
  assert.ok(tab.toHost.filter((m) => m.t === 'tool').length <= A.MAX_PENDING, 'at most MAX_PENDING calls reached the game');
});

simTest('a fake helper gets one guess per run and MAX_WRONG_PROOFS in all: the code never changes, a prove flood is cut at once', TEST_TIMEOUT, async (S) => {
  const defer = S.defer;
  const [port, port2] = S.freePorts(2);
  // one guess per offer, waiting for each answer (the most a well-behaved guesser gets)
  let guesses = 0;
  const fake = await fakeHelper(port, async (c, m) => {
    if (m.t !== 'offer') return;
    guesses++;
    c.ws.send(JSON.stringify((await helperProve(newPairingCode(), c.nonce, m)).msg));
  }, defer);
  // and one that floods proves without waiting
  const flood = await fakeHelper(port2, async (c, m) => {
    if (m.t !== 'offer' || c.flooded) return;
    c.flooded = true;
    const { msg } = await helperProve('ZZZZZZZZ', c.nonce, m);
    for (let i = 0; i < 40; i++) c.ws.send(JSON.stringify(msg));
  }, defer);
  const tab = await fakeTabHost();
  const page = pageLink(tab, [port, port2], { defer });
  page.start();
  await S.until(() => page.state === 'waiting', 3000, 'code');
  const first = page.code;
  await S.until(() => fake.conns[0]?.closed === 4429, 8000, 'the guesser is closed');
  await S.until(() => flood.conns[0]?.closed === 4429, 3000, 'the flooder is closed');
  const c = fake.conns[0];
  assert.equal(guesses, A.MAX_WRONG_PROOFS, 'exactly MAX_WRONG_PROOFS guesses');
  assert.equal(c.msgs.filter((m) => m.t === 'nack').length, A.MAX_WRONG_PROOFS);
  assert.ok(flood.conns[0].msgs.filter((m) => m.t === 'nack').length <= 1, 'the flood cost the page at most one run');
  assert.ok(![...c.msgs, ...flood.conns[0].msgs].some((m) => m.t === 'proof'), 'the page never proved anything to a guesser');
  assert.equal(page.code, first, 'the code on screen never changed');
  await S.until(() => page.state === 'searching', 2000, 'no helper left: looking again');
  await S.tick(A.RESCAN_MS + 300);
  assert.equal(fake.conns.length, 1, 'a refused port is not scanned again');
  assert.equal(flood.conns.length, 1);
});

simTest('a fake helper that reconnects does not buy more guesses: MAX_WRONG_PROOFS per port for the whole search', TEST_TIMEOUT, async (S) => {
  const defer = S.defer;
  const [port] = S.freePorts(1);
  let guesses = 0;
  const fake = await fakeHelper(port, async (c, m) => {
    if (m.t !== 'offer') return;
    c.n = (c.n || 0) + 1;
    if (c.n > 4) { c.ws.close(); return; }      // four guesses, then come back on the next scan
    guesses++;
    c.ws.send(JSON.stringify((await helperProve(newPairingCode(), c.nonce, m)).msg));
  }, defer);
  const tab = await fakeTabHost();
  const page = pageLink(tab, [port], { defer });
  page.start();
  await S.until(() => page.refused.has(port), 20_000, 'the port is refused');
  assert.equal(guesses, A.MAX_WRONG_PROOFS);
  assert.ok(fake.conns.length >= 3, `it reconnected (${fake.conns.length} connections)`);
  await S.tick(A.RESCAN_MS * 2 + 300);
  const n = fake.conns.length;
  await S.tick(A.RESCAN_MS * 2);
  assert.equal(fake.conns.length, n, 'no more connections to that port in this search');
});

simTest('the page with no helper: searching, then notfound when the search window ends; a busy or crowded helper is named', TEST_TIMEOUT, async (S) => {
  let now = 0;
  const closing = (code) => () => {
    const ws = { readyState: 0, close() {}, send() {} };
    setTimeout(() => ws.onclose?.({ code }), 5);
    return ws;
  };
  const page = new AiLink({ send: () => true, ports: () => [47900, 47901], makeSocket: closing(1006), now: () => now });
  S.defer(() => page.unlink());
  page.start();
  assert.equal(page.state, 'searching');
  await S.tick(20);
  assert.equal(page.state, 'searching', 'still looking (a rescan is scheduled)');
  page.makeSocket = closing(4429);                     // a helper whose slots another program holds
  // and that scan over (both ports answered 4429) before the page's clock jumps: in real time the
  // test's polling gives the second answer, due in the same millisecond, time to come in first
  await S.until(() => /turned this page away/.test(page.note) && page.socks.size === 0, A.RESCAN_MS + 2000, 'the page says a helper turned it away');
  now = A.SEARCH_MS + 1;
  page.makeSocket = closing(4409);                     // the helper is now linked to another tab
  await S.until(() => page.state === 'notfound', A.RESCAN_MAX_MS + 3000, 'notfound');
  assert.match(page.note, /linked to another tab/);
  assert.match(page.note, /other connections were waiting/);
  page.unlink();
  assert.equal(page.state, 'off');
});

test('the helper\'s own refusals say how long to wait: its rate bucket (rounded up to 0.1 s) and its calls in flight (about a second)', async (t) => {
  let now = 50_000;
  const { link } = await tabLink({ now: () => now });
  t.after(() => link.close());
  link.paired = {};   // a paired tab (never reached: both refusals come before anything is sent)
  for (let i = 0; i < L.MAX_PENDING; i++) link.pending.set(`p${i}`, { resolve: () => {}, timer: null });
  const busy = await link.callTool('get_land', {});
  assert.equal(busy.ok, false);
  assert.match(busy.error, /^Too many calls at once \(at most 8 .*Try again in about a second \(wait 1\.0 s\)/);
  link.pending.clear();
  link._bucket = { tokens: 0.25, at: now };   // three quarters of a call to refill: 75 ms at 10 a second
  const r = await link.callTool('get_land', {});
  assert.equal(r.ok, false);
  const m = /^Rate limit: .* wait (\d+\.\d) s, then send it again/.exec(r.error);
  assert.ok(m, r.error);
  assert.equal(m[1], '0.1', 'rounded up to a tenth of a second');
  link._bucket = { tokens: -0.3, at: now };     // 130 ms
  assert.match((await link.callTool('get_land', {})).error, /wait 0\.2 s/);
  void now;
});

test('the page\'s calls in flight to its game tab: refused with "try again in about a second"', () => {
  const page = new AiLink({ send: () => true, makeSocket: () => { throw new Error('no sockets in this test'); }, ports: () => [] });
  const replies = [];
  page._reply = (s, id, out) => replies.push({ id, ...out });
  for (let i = 0; i < A.MAX_PENDING; i++) page.pending.set(`ai:${i}`, { sock: null, id: i, timer: null });
  page._tool({}, { t: 'tool', id: 'x', name: 'get_land', args: {} });
  assert.equal(replies.length, 1);
  assert.match(replies[0].error, /Too many calls at once .*Try again in about a second \(wait 1\.0 s\)/);
});

test('the AI linked button\'s indicator: the page keeps the last tool its AI called (name and when), forgotten on unlink', () => {
  let now = 1000;
  const sent = [];
  const page = new AiLink({ send: (m) => { sent.push(m); return true; }, makeSocket: () => { throw new Error('no sockets in this test'); }, ports: () => [], now: () => now });
  const seen = [];
  page.onCall = (c) => seen.push(c);
  page._reply = () => {};
  page.state = 'linked';
  page._tool({}, { t: 'tool', id: 'a', name: 'place_parts', args: {} });
  now = 4000;
  page._tool({}, { t: 'tool', id: 'b', name: 'get_land', args: {} });
  assert.deepEqual(page.view().lastCall, { name: 'get_land', at: 4000 });
  assert.deepEqual(seen.map((c) => c.name), ['place_parts', 'get_land']);
  for (const p of page.pending.values()) clearTimeout(p.timer);
  page.pending.clear();
  page.unlink();
  assert.equal(page.view().lastCall, null);
});
