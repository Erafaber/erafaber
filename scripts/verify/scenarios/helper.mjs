// (10) The AI helper end to end (stage 2 "ai-helper"): an AI client reaches a game tab of the
// static site through the stdio helper, paired by a code the page shows.
//
// Builds and serves the static site (as `site` does), spawns TWO real helpers
// (`node helper/index.js`, MCP as newline-delimited JSON-RPC over stdio, exactly as an AI client
// launches it) on 127.0.0.1:47800-47809, and fills every other port of that range with a WebSocket
// server that is not a helper (the page must refuse it), so the page's scan meets no closed port
// and the run can demand zero console errors. Then, in Chromium (required) and Firefox (when
// cached), each in a fresh context:
//   start a world in the tab; MCP initialize and tools/list before pairing (equal, tool by tool,
//   to the Node host's /mcp tools/list: name, description, input schema; plus `pair`); a game tool
//   before pairing answers "pair first"; Connect my AI → ai-link-start → ai-pair-code (data-testid);
//   the page offered its code to both helpers; a wrong code is refused; the right code pairs
//   (ai-link-state data-state=linked); a second use of the code (same helper, other helper) is
//   refused; get_land = the land the page shows (plot, stock, units); craft stone_tools and
//   order_units change what the page shows; bad arguments (wrong type, extra field) are refused
//   with a clear error and change nothing; a page from another origin (http://127.0.0.2) cannot
//   open the helper's socket, nor can a Node socket with a foreign Origin or a non-loopback Host;
//   while paired a second tab is refused; ai-unlink makes the next call fail saying it was
//   unlinked, ai-link-start shows a NEW code, the old one is refused and the new one pairs again;
//   closing the tab makes the next call fail saying the tab closed. What the page sent to the
//   helpers is only pairing steps (`offer`, `proof`, `nack`) and sealed frames (`s`), never the
//   pairing code, the private key or the AI secret, nor does the plaintext of any sealed frame
//   (recorded by wrapping Channel.prototype.seal in the page); the code never appears in the
//   helpers' stderr. Before the click, SQUAT silent connections with a forged Origin hold every slot
//   of helper A: the page still links to it (the oldest gives way with 4429). Zero console errors,
//   page errors, failed requests and CSP violations in the game tab.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { Report } from '../lib/check.mjs';
import { launch } from './browser.mjs';
import { buildSite, serveSite } from './site.mjs';
import { enterAndFound } from '../lib/world-page.mjs';
import { liveServer, wsClient, mcpCall } from '../lib/live.mjs';
import { TOOLS } from '../../../sim/tools.js';
import { verifyCommand } from '../../../sim/chain.js';

export const name = 'helper';
export const description = 'AI helper: two stdio helpers + static site; pair by code from the page, tools = Node host, forward, origin refusal, unlink; Chromium + Firefox';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const VIEWPORT = { width: 1400, height: 860 };
const RANGE = Array.from({ length: 10 }, (_, i) => 47800 + i);   // helper/link.js DEFAULT_PORTS, client/ai-link.js
// thresholds
const FIND_MS = 15000;       // the page shows a pairing code within this after ai-link-start
const LINK_MS = 5000;        // the page shows `linked` within this after pair succeeds
const PAGE_SHOWS_MS = 5000;  // a tool's effect shows in the page within this
const CALL_MS = 10000;       // an MCP call answers within this
const RANGE_WAIT_MS = 10000;
const SETTLE_MS = 8000;      // at most this long for the page's scan to settle before pairing (a human reads the code)
const BULK_PARTS = 200;      // one place_parts call through the helper: the schema's maximum
const SQUAT = 4;             // helper/link.js MAX_TABS: silent connections that hold every slot of helper A

const visible = (page, id) => page.getByTestId(id).filter({ visible: true });
const isVisible = (page, id, timeout = 8000) => visible(page, id).first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);
const inGame = (page, timeout = 20000) => page.waitForFunction(() => window.__game?.me?.id != null && !!window.__game?.land
  && !document.getElementById('hud')?.classList.contains('hidden'), null, { timeout }).then(() => true, () => false);
const linkState = (page) => page.getByTestId('ai-link-state').getAttribute('data-state').catch(() => null);
const waitState = (page, state, timeout) => page.waitForFunction((s) => document.querySelector('[data-testid="ai-link-state"]')?.dataset.state === s, state, { timeout }).then(() => true, () => false);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What the page shows of my land: plot, stock, my units with their orders. */
const pageLand = (page) => page.evaluate(() => {
  const g = window.__game;
  if (!g || g.me.id == null) return null;
  const units = [...g.units.latest.units.values()].filter((u) => u.ownerId === g.me.id)
    .map((u) => ({ id: u.id, kind: u.kind, order: u.order || null }));
  return { id: g.me.id, plotId: g.me.plotId, stock: { ...(g.land?.stock || {}) }, units, aiSecret: g.me.aiSecret || null };
});

/** The real helper as an AI client starts it: stdio MCP (newline-delimited JSON-RPC), logs on stderr. */
function spawnHelper(label) {
  // --dev-origins: the scenario serves the game from http://127.0.0.1 (the published helper refuses local pages)
  const child = spawn(process.execPath, [path.join(ROOT, 'helper/index.js'), '--ports', `${RANGE[0]}-${RANGE.at(-1)}`, '--dev-origins'], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
  const h = { label, child, stderr: '', port: null, waiting: new Map(), id: 0, exited: null };
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let m;
      try { m = JSON.parse(line); } catch { h.stdoutJunk = (h.stdoutJunk || '') + line + '\n'; continue; }
      const w = h.waiting.get(m.id);
      if (w) { h.waiting.delete(m.id); w(m); }
    }
  });
  child.stderr.on('data', (d) => { h.stderr += d; });
  child.on('exit', (code) => { h.exited = code; });
  h.ready = new Promise((resolve, reject) => {
    const t0 = Date.now();
    const poll = setInterval(() => {
      const m = /listening for the game tab on 127\.0\.0\.1:(\d+)/.exec(h.stderr);
      if (m) { clearInterval(poll); h.port = Number(m[1]); resolve(h.port); }
      else if (h.exited != null || Date.now() - t0 > 10000) { clearInterval(poll); reject(new Error(`${label} did not start: ${h.stderr.slice(0, 300)}`)); }
    }, 20);
  });
  h.rpc = (method, params = {}) => new Promise((resolve) => {
    const n = ++h.id;
    const t = setTimeout(() => { h.waiting.delete(n); resolve({ error: { message: `no answer to ${method} within ${CALL_MS} ms` } }); }, CALL_MS);
    h.waiting.set(n, (m) => { clearTimeout(t); resolve(m); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
  });
  h.notify = (method, params = {}) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  /** tools/call → { isError, text, json } */
  h.call = async (tool, args = {}) => {
    const r = await h.rpc('tools/call', { name: tool, arguments: args });
    if (r.error) return { isError: true, protocol: true, text: String(r.error.message), json: null };
    const text = r.result?.content?.map((c) => c.text || '').join('\n') ?? '';
    let json = null;
    if (!r.result?.isError) try { json = JSON.parse(text); } catch { /* text */ }
    return { isError: !!r.result?.isError, text, json };
  };
  h.stop = () => new Promise((resolve) => {
    if (h.exited != null) return resolve();
    child.once('exit', () => resolve());
    child.stdin.end();   // the AI client closing stdin ends the helper
    setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 3000).unref();
  });
  return h;
}

/** Waits until every port of RANGE can be bound on 127.0.0.1 (or `ms` passes). → { ms, busy } */
async function waitRangeFree(ms) {
  const free = (p) => new Promise((res) => {
    const s = net.createServer();
    s.once('error', () => res(false));
    s.listen(p, '127.0.0.1', () => s.close(() => res(true)));
  });
  const t0 = Date.now();
  for (;;) {
    const busy = [];
    for (const p of RANGE) if (!(await free(p))) busy.push(p);
    if (!busy.length || Date.now() - t0 >= ms) return { ms: Date.now() - t0, busy };
    await sleep(500);
  }
}

/** A WebSocket server on a port of the range that is not a helper (it greets as another app). */
function impostor(port) {
  return new Promise((resolve) => {
    const wss = new WebSocketServer({ host: '127.0.0.1', port });
    wss.once('error', (err) => resolve({ port, error: err.code || err.message }));
    wss.once('listening', () => {
      wss.on('connection', (ws) => { ws.on('error', () => {}); ws.send(JSON.stringify({ t: 'hello', v: 1, app: 'something-else' })); });
      resolve({ port, wss });
    });
  });
}

/** Opens a WebSocket from Node with chosen headers. → 'open' | 'HTTP <status>' | error code */
function rawSocket(port, headers) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers });
    const done = (v) => { try { ws.terminate(); } catch {} resolve(v); };
    ws.on('open', () => {
      // a helper refusing a second tab closes at once (4409): report the close code
      ws.once('close', (code) => resolve(`closed ${code}`));
      setTimeout(() => done('open'), 1500);
    });
    ws.on('unexpected-response', (_req, res) => done(`HTTP ${res.statusCode}`));
    ws.on('error', (e) => done(e.code || e.message));
  });
}

/**
 * `count` silent connections to a helper with a forged Origin (a local program holding its slots).
 * → { codes: close code per socket (null while open), close() }
 */
async function squat(port, origin, count) {
  const socks = [];
  for (let i = 0; i < count; i++) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { Origin: origin } });
    const s = { ws, code: null };
    ws.on('close', (code) => { s.code = code; });
    ws.on('error', () => {});
    await new Promise((res) => { ws.once('open', res); ws.once('error', res); ws.once('unexpected-response', res); });
    socks.push(s);
  }
  return { codes: () => socks.map((s) => s.code), close: () => { for (const s of socks) try { s.ws.terminate(); } catch {} } };
}

/** A page of another site (http://127.0.0.2:<port>, not an allowed origin) that tries to open the helper's socket. */
function foreignSite() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<!doctype html><title>not the game</title><p>other site</p>');
    });
    srv.once('error', (err) => resolve({ error: err.code || err.message }));
    srv.listen(0, '127.0.0.2', () => resolve({ srv, base: `http://127.0.0.2:${srv.address().port}` }));
  });
}
const tryFromPage = (page, port) => page.evaluate((p) => new Promise((resolve) => {
  const out = { opened: false, messages: [], closeCode: null };
  let ws;
  try { ws = new WebSocket(`ws://127.0.0.1:${p}`); } catch (e) { resolve({ ...out, threw: String(e) }); return; }
  ws.onopen = () => { out.opened = true; try { ws.send(JSON.stringify({ t: 'offer', salt: 'AAAAAAAAAAAAAAAAAAAAAA' })); ws.send(JSON.stringify({ t: 'result', id: 'h1', ok: true, result: {} })); } catch {} };
  ws.onmessage = (e) => out.messages.push(String(e.data).slice(0, 100));
  ws.onclose = (e) => { out.closeCode = e.code; resolve(out); };
  setTimeout(() => resolve(out), 4000);
}), port);

/**
 * Waits until the page's scan has settled (every socket it still holds greeted as a helper), as
 * the seconds a player takes to tell the AI the code. Firefox opens one WebSocket to an address at
 * a time, so without this a quick pair makes the page close sockets that are still connecting,
 * which Firefox logs as console errors. → ms waited
 */
const scanSettled = async (page) => {
  const t0 = Date.now();
  await page.waitForFunction(() => [...(window.__game.aiLink?.socks?.values() || [])].every((x) => x.helper), null, { timeout: SETTLE_MS }).catch(() => {});
  return Date.now() - t0;
};

/** A code of the same form that differs from `code` in every character. */
const otherCode = (code) => code.replace(/[A-Z0-9]/g, (c) => (c === 'Z' ? 'Y' : 'Z'));

/** The private key of this browser's identity as PKCS8 hex (to prove it never crosses the link). */
const privateKeyHex = (page) => page.evaluate(() => new Promise((resolve) => {
  const req = indexedDB.open('erafaber', 1);
  req.onerror = () => resolve(null);
  req.onsuccess = () => {
    try {
      const tx = req.result.transaction('identity', 'readonly');
      const get = tx.objectStore('identity').get('pair');
      get.onsuccess = async () => {
        try {
          const bytes = new Uint8Array(await crypto.subtle.exportKey('pkcs8', get.result.priv));
          resolve([...bytes].map((b) => b.toString(16).padStart(2, '0')).join(''));
        } catch { resolve(null); }
      };
      get.onerror = () => resolve(null);
    } catch { resolve(null); }
  };
}));

/** The Node host's tools/list over HTTP MCP (server/mcp.js): what the helper must match. */
async function nodeHostTools() {
  const srv = await liveServer();
  const c = wsClient(srv.base, `HelperRef${Date.now() % 10000}`);
  try {
    const w = await c.join();
    await mcpCall(srv.base, w.you.aiSecret, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'erafaber-verify', version: '1' } });
    const list = await mcpCall(srv.base, w.you.aiSecret, 'tools/list');
    return list.body?.result?.tools || [];
  } finally { c.close(); }
}
const toolKey = (t) => JSON.stringify({ name: t.name, description: t.description, inputSchema: t.inputSchema });

/** One engine: the whole pairing and tool flow. */
async function playHelper(r, engine, browser, base, helpers, hostTools, outDir, foreign, foreignPorts = []) {
  const P = (s) => `${engine}: ${s}`;
  const [A, B] = helpers;
  const m = {};
  r.metric(engine, m);
  const problems = [];
  const framesToHelpers = [];   // { url, text } the game page sent to ws://127.0.0.1:*
  const shotDir = path.join(outDir, `helper-${engine}`);
  fs.mkdirSync(shotDir, { recursive: true });
  let n = 0;
  const shot = (page, label) => page.screenshot({ path: path.join(shotDir, `${String(++n).padStart(2, '0')}-${label}.png`) }).catch(() => {});

  // ---- MCP before pairing: initialize, tools/list (= Node host), game tool says "pair first" ----
  const clientName = `Verify AI ${engine}`;
  for (const h of helpers) {
    const init = await h.rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: `${clientName}${h === B ? ' B' : ''}`, version: '1' } });
    if (engine === 'chromium') {
      r.equal(`${h.label}: initialize server name`, init.result?.serverInfo?.name, 'erafaber');
      r.ok(`${h.label}: instructions tell the AI to pair`, /pair/i.test(init.result?.instructions || ''), (init.result?.instructions || '').slice(0, 120));
    }
    h.notify('notifications/initialized');
  }
  if (engine === 'chromium') {
    const list = await A.rpc('tools/list');
    const tools = list.result?.tools || [];
    const byName = new Map(tools.map((t) => [t.name, t]));
    m.helperTools = tools.length;
    m.hostTools = hostTools.length;
    r.ok('tools/list works before pairing and includes pair', byName.has('pair'), tools.map((t) => t.name).join(','));
    const missing = hostTools.filter((t) => !byName.has(t.name)).map((t) => t.name);
    r.ok('tools/list has every tool the Node host lists', hostTools.length >= TOOLS.length && missing.length === 0, `host ${hostTools.length}, missing ${missing.join(',')}`);
    const differ = hostTools.filter((t) => byName.has(t.name) && toolKey(byName.get(t.name)) !== toolKey(t)).map((t) => t.name);
    r.ok('each tool has the same description and input schema as on the Node host', differ.length === 0, `differ: ${differ.join(',')}`);
    const extra = tools.filter((t) => t.name !== 'pair' && !hostTools.some((h) => h.name === t.name)).map((t) => t.name);
    r.equal('helper lists no tool beyond the Node host\'s and pair', extra, []);
  }
  const early = await A.call('get_land');
  r.ok(P('a game tool before pairing answers an error asking to pair'), early.isError && /pair/i.test(early.text), early.text.slice(0, 160));

  const context = await browser.newContext({ viewport: VIEWPORT });
  await context.addInitScript(() => {
    try { localStorage.setItem('erafaber.helpSeen', '1'); } catch {}
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('console', (msg) => {
    const t = msg.text();
    if (msg.type() === 'error') {
      const port = /ws:\/\/127\.0\.0\.1:(\d+)/.exec(t)?.[1];
      if (port && foreignPorts.includes(Number(port))) { (m.ignored ||= []).push(t.slice(0, 160)); return; }
      problems.push(`console: ${t}`);
    }
    else if (/content[- ]security[- ]policy/i.test(t)) problems.push(`csp: ${t}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (req) => problems.push(`requestfailed: ${req.url()} ${req.failure()?.errorText || ''}`));
  page.on('response', (res) => { if (res.status() >= 400) problems.push(`HTTP ${res.status()}: ${res.url()}`); });
  page.on('worker', (w) => w.on?.('console', (msg) => { if (msg.type() === 'error') problems.push(`worker console: ${msg.text()}`); }));
  page.on('websocket', (ws) => {
    // the helpers' ports only (the World's relay of serve-site --relay is on 127.0.0.1 too)
    if (!/^ws:\/\/127\.0\.0\.1:/.test(ws.url()) || !RANGE.includes(Number(new URL(ws.url()).port))) return;
    ws.on('framesent', (f) => framesToHelpers.push({ url: ws.url(), text: String(f.payload) }));
  });
  let tabOpen = true;
  try {
    // ---- a world in the tab ----
    await page.goto(base + '/', { waitUntil: 'load' });
    // the site has only the World (one-world): this dev site (--dev-founding, serve-site --relay) lets the tab found it
    const entered = await enterAndFound(page, `Ai${engine.slice(0, 2)}`);
    const joined = entered.ok && await inGame(page);
    r.ok(P('in game after start-local-world and world-found (the tab founds the World and plays its land)'), joined, entered);
    if (!joined) { await shot(page, 'join-failed'); return; }
    if (await isVisible(page, 'key-later', 3000)) await visible(page, 'key-later').click();

    // ---- a local program holds every slot of helper A before the player clicks (it must give way) ----
    const squatters = await squat(A.port, base, SQUAT);
    // ---- the plaintext inside the sealed frames, to check no secret is sealed into a frame either ----
    const hooked = await page.evaluate(async () => {
      const m = await import('/link-crypto.js');   // the same module instance the page's AiLink uses
      const seal = m.Channel.prototype.seal;
      window.__sealed = [];
      m.Channel.prototype.seal = function (obj) { window.__sealed.push(JSON.stringify(obj)); return seal.call(this, obj); };
      return true;
    }).catch((e) => String(e));
    r.equal(P('the sealed-frame recorder is installed'), hooked, true);

    // ---- Connect my AI → Link my AI → pairing code ----
    await page.getByTestId('btn-connect-ai').click();
    r.ok(P('ai-local shown in a local world'), await isVisible(page, 'ai-local', 3000));
    r.equal(P('ai-link-state starts off'), await linkState(page), 'off');
    r.equal(P('no pairing code before linking'), await visible(page, 'ai-pair-code').count(), 0);
    const tFind = Date.now();
    await visible(page, 'ai-link-start').click();
    const waiting = await waitState(page, 'waiting', FIND_MS);
    m.findMs = Date.now() - tFind;
    r.ok(P(`the page finds the helpers and shows a code within ${FIND_MS / 1000} s`), waiting, { state: await linkState(page), ms: m.findMs });
    if (!waiting) { await shot(page, 'no-helper'); return; }
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="ai-pair-code"]').length && /\S/.test(document.querySelector('[data-testid="ai-pair-code"]').textContent), null, { timeout: 3000 }).catch(() => {});
    const code = (await visible(page, 'ai-pair-code').first().textContent().catch(() => '') || '').trim();
    m.codeForm = code.replace(/[A-Z0-9]/g, 'X');
    r.ok(P('ai-pair-code shows a code of the form ABCD-EFGH'), /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code), code);
    r.ok(P('ai-unlink (Cancel) shown while waiting'), await isVisible(page, 'ai-unlink', 2000));
    await sleep(300);   // let the offers reach both helpers
    const offeredTo = new Set(framesToHelpers.filter((f) => /"t":"offer"/.test(f.text)).map((f) => Number(new URL(f.url).port)));
    m.offeredTo = [...offeredTo];
    r.ok(P('the page offered its code to both helpers (two helpers on one machine)'), offeredTo.has(A.port) && offeredTo.has(B.port), m.offeredTo);
    r.ok(P('the page offered nothing to the non-helper servers of the range'), [...offeredTo].every((p) => p === A.port || p === B.port || foreignPorts.includes(p)), m.offeredTo);
    await shot(page, 'code');

    // ---- wrong code, right code ----
    m.settleMs = [await scanSettled(page)];
    const wrong = await A.call('pair', { code: otherCode(code) });
    r.ok(P('a wrong code is refused'), wrong.isError && /wrong|expired/i.test(wrong.text), wrong.text.slice(0, 160));
    r.equal(P('still waiting after a wrong code'), await linkState(page), 'waiting');
    const ok = await A.call('pair', { code: code.toLowerCase() });
    r.ok(P('the right code pairs (case and dash do not matter)'), !ok.isError && ok.json?.paired === true, ok.text.slice(0, 160));
    r.ok(P('pair results never echo the code'), ![wrong.text, ok.text].some((t) => t.toUpperCase().replace(/-/g, '').includes(code.replace('-', ''))));
    const linked = await waitState(page, 'linked', LINK_MS);
    r.ok(P(`ai-link-state becomes linked within ${LINK_MS / 1000} s`), linked, await linkState(page));
    m.squatCodes = squatters.codes();
    r.ok(P(`the page linked to helper A although ${SQUAT} silent connections held its slots (the oldest gave way: 4429)`), linked && m.squatCodes.includes(4429), m.squatCodes);
    squatters.close();
    r.equal(P('the page knows the AI client by name'), await page.evaluate(() => window.__game.aiLink?.client), clientName);
    r.equal(P('ai-pair-code hidden once linked'), await visible(page, 'ai-pair-code').count(), 0);
    r.ok(P('ai-unlink shown once linked'), await isVisible(page, 'ai-unlink', 2000));
    r.equal(P('ai-link-start hidden once linked'), await visible(page, 'ai-link-start').count(), 0);
    await shot(page, 'linked');
    const again = await A.call('pair', { code });
    r.ok(P('a second use of the code on the same helper is refused'), again.isError, again.text.slice(0, 160));
    const onB = await B.call('pair', { code });
    r.ok(P('the code is refused by the other helper (the page dropped it)'), onB.isError, onB.text.slice(0, 160));
    const bLand = await B.call('get_land');
    r.ok(P('the other helper still cannot play'), bLand.isError && /pair/i.test(bLand.text), bLand.text.slice(0, 120));

    // ---- get_land = what the page shows ----
    const before = await pageLand(page);
    const land = await A.call('get_land');
    const after = await pageLand(page);
    r.ok(P('get_land through the helper answers'), !land.isError && land.json?.land, land.text.slice(0, 160));
    const g = land.json || {};
    r.equal(P('get_land: same plot as the page'), g.land?.id, before.plotId);
    const items = new Set([...Object.keys(before.stock), ...Object.keys(after.stock), ...Object.keys(g.stock || {})]);
    const stockOff = [...items].filter((k) => {
      const v = g.stock?.[k] || 0, a = before.stock[k] || 0, b = after.stock[k] || 0;
      return v < Math.min(a, b) || v > Math.max(a, b);
    });
    m.stock = { page: before.stock, helper: g.stock };
    r.ok(P('get_land: same stock as the page'), Object.keys(g.stock || {}).length > 0 && stockOff.length === 0, { differ: stockOff, page: before.stock, helper: g.stock });
    const helperUnits = (g.units || []).map((u) => u.id).sort();
    const pageUnits = before.units.map((u) => u.id).sort();
    r.equal(P('get_land: same units as the page'), helperUnits, pageUnits);

    // ---- a real action shows in the page: craft, then an order ----
    const tools0 = before.stock.stone_tools || 0;
    const craft = await A.call('craft', { recipe: 'stone_tools' });
    r.ok(P('craft stone_tools through the helper'), !craft.isError, craft.text.slice(0, 160));
    const shows = await page.waitForFunction((n0) => (window.__game.land?.stock?.stone_tools || 0) === n0 + 1, tools0, { timeout: PAGE_SHOWS_MS }).then(() => true, () => false);
    r.ok(P(`the page's stockpile shows the crafted stone_tools within ${PAGE_SHOWS_MS / 1000} s`), shows, { before: tools0, after: (await pageLand(page)).stock.stone_tools });
    // stage 2 chain-core: the AI's tool call is a command of the land, signed by its key, in the chain
    {
      const pub = await page.evaluate(() => window.__game.account?.pub || null);
      let found = null;
      for (const t0 = Date.now(); !found && Date.now() - t0 < 5000;) {   // in a block once the open one is cut (1 s)
        const exp = await page.evaluate(() => window.__game.chain.exportBlocks());
        for (const b of exp?.blocks || []) {
          const e = b.cmds.find((x) => x.c?.k === 'tool' && x.c.a?.name === 'craft' && x.c.a.args?.recipe === 'stone_tools');
          if (e) { found = { h: b.h, land: e.c.land, sigOk: await verifyCommand(e.c, e.s, exp.id) }; break; }
        }
        if (!found) await sleep(400);
      }
      m.toolCommand = found;
      r.ok(P('the helper\'s craft call is in the exported blocks as a tool command signed by this land\'s key'), !!found && found.sigOk && found.land === pub, found || 'not found');
    }
    const settler = (g.units || []).find((u) => u.kind === 'settler');
    const tree = (g.nodes || []).find((x) => x.type === 'tree' && x.amount > 0);
    if (settler && tree) {
      const ord = await A.call('order_units', { unit_ids: [settler.id], order: { type: 'gather', node_id: tree.id } });
      r.ok(P('order_units gather through the helper'), !ord.isError, ord.text.slice(0, 160));
      const showsOrder = await page.waitForFunction(([u, t]) => {
        const x = window.__game.units.latest.units.get(u);
        return x?.order?.type === 'gather' && x.order.nodeId === t;
      }, [settler.id, tree.id], { timeout: PAGE_SHOWS_MS }).then(() => true, () => false);
      r.ok(P('the page shows the settler\'s new gather order'), showsOrder, (await pageLand(page)).units.find((u) => u.id === settler.id));
    } else r.ok(P('get_land lists a settler and a tree'), false, { settler, tree });

    // ---- a large call the schema allows (place_parts takes up to PART.MAX_PER_CALL = 200 parts, as
    // the tool's description tells the AI) is forwarded to the game, as on the Node host ----
    const bulk = Array.from({ length: BULK_PARTS }, (_, i) => ({ shape: 'box', material: 'wood', x: 1.25 + (i % 20) * 1.1, y: 0, z: 1.25 + Math.floor(i / 20) * 2.2, sx: 0.4, sy: 0.4, sz: 0.4, rot: 12.5 }));
    const big = await A.call('place_parts', { parts: bulk, dry_run: true });
    m.bulk = { parts: BULK_PARTS, chars: JSON.stringify({ parts: bulk, dry_run: true }).length, isError: big.isError, text: big.text.slice(0, 200) };
    r.ok(P(`place_parts dry run with ${BULK_PARTS} parts (schema max 200) reaches the game, not refused for size`), !/too large|validation/i.test(big.text) && (!big.isError || /parts\[\d+\]/.test(big.text)), m.bulk);
    r.equal(P('the page stays linked after the large call'), await linkState(page), 'linked');

    // ---- bad arguments: refused clearly, nothing changes ----
    const s0 = (await pageLand(page)).stock;
    const bad1 = await A.call('craft', { recipe: 123 });
    r.ok(P('craft with a number as recipe is refused with a clear error'), bad1.isError && /recipe|invalid|validation|expected/i.test(bad1.text), bad1.text.slice(0, 200));
    const bad2 = await A.call('craft', { recipe: 'stone_tools', plot_id: 1 });
    r.ok(P('an extra argument (plot_id) is refused with a clear error'), bad2.isError && /plot_id|unrecognized|invalid|validation/i.test(bad2.text), bad2.text.slice(0, 200));
    await sleep(500);
    r.equal(P('refused calls changed nothing (stone_tools)'), (await pageLand(page)).stock.stone_tools || 0, s0.stone_tools || 0);
    const unknown = await A.rpc('tools/call', { name: 'delete_world', arguments: {} });
    r.ok(P('an unknown tool is refused'), !!unknown.error || unknown.result?.isError === true, JSON.stringify(unknown).slice(0, 160));

    // ---- other origins cannot connect; a second tab cannot take a paired helper ----
    const evil = await rawSocket(A.port, { Origin: 'https://evil.example' });
    r.equal(P('a socket with a foreign Origin is refused (paired helper)'), evil, 'HTTP 403');
    const evilB = await rawSocket(B.port, { Origin: 'http://localhost.evil.example' });
    r.equal(P('a look-alike Origin is refused (unpaired helper)'), evilB, 'HTTP 403');
    const noOrigin = await rawSocket(B.port, {});
    r.equal(P('a socket with no Origin is refused'), noOrigin, 'HTTP 403');
    const rebind = await rawSocket(B.port, { Origin: base, Host: 'evil.example' });
    r.equal(P('a socket with a non-loopback Host is refused'), rebind, 'HTTP 403');
    const second = await rawSocket(A.port, { Origin: base });
    r.equal(P('while paired, a second tab is closed (4409)'), second, 'closed 4409');
    if (foreign.base) {
      const fctx = await browser.newContext();
      try {
        const fp = await fctx.newPage();
        await fp.goto(foreign.base + '/', { waitUntil: 'load' });
        const fa = await tryFromPage(fp, A.port);
        const fb = await tryFromPage(fp, B.port);
        m.foreignPage = { paired: fa, unpaired: fb };
        r.ok(P('a page from another origin (127.0.0.2) cannot open the paired helper\'s socket'), !fa.opened && fa.messages.length === 0, fa);
        r.ok(P('a page from another origin cannot open an unpaired helper\'s socket'), !fb.opened && fb.messages.length === 0, fb);
        // the refusal is the helper's Origin check (not a browser rule): it logged that origin
        const said = `refused a connection from origin "${foreign.base}"`;
        r.ok(P('both helpers logged refusing that origin'), A.stderr.includes(said) && B.stderr.includes(said), said);
      } finally { await fctx.close().catch(() => {}); }
    } else r.ok(P('a page of another origin served on 127.0.0.2'), false, foreign.error);
    const still = await A.call('get_land');
    r.ok(P('the paired link still works after the refused attempts'), !still.isError && still.json?.land?.id === before.plotId, still.text.slice(0, 120));
    r.equal(P('the page is still linked'), await linkState(page), 'linked');

    // ---- unlink, then pair again with a new code ----
    await visible(page, 'ai-unlink').click();
    r.ok(P('ai-unlink: state off'), await waitState(page, 'off', 3000), await linkState(page));
    await sleep(300);
    const afterUnlink = await A.call('get_land');
    r.ok(P('after unlink the next call fails saying the player unlinked'), afterUnlink.isError && /unlink/i.test(afterUnlink.text), afterUnlink.text.slice(0, 160));
    await visible(page, 'ai-link-start').click();
    const waiting2 = await waitState(page, 'waiting', FIND_MS);
    r.ok(P('ai-link-start after unlink shows a code again'), waiting2, await linkState(page));
    const code2 = (await visible(page, 'ai-pair-code').first().textContent().catch(() => '') || '').trim();
    r.ok(P('the new code differs from the used one'), /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code2) && code2 !== code, { code2Form: code2.replace(/[A-Z0-9]/g, 'X'), same: code2 === code });
    m.settleMs.push(await scanSettled(page));
    const old = await A.call('pair', { code });
    r.ok(P('the used code is refused after unlink'), old.isError, old.text.slice(0, 160));
    const ok2 = await A.call('pair', { code: code2 });
    r.ok(P('the new code pairs again'), !ok2.isError && ok2.json?.paired === true, ok2.text.slice(0, 160));
    r.ok(P('linked again'), await waitState(page, 'linked', LINK_MS), await linkState(page));
    const land2 = await A.call('get_land');
    r.ok(P('get_land works after pairing again'), !land2.isError && land2.json?.land?.id === before.plotId, land2.text.slice(0, 120));

    // ---- nothing secret crossed the link; the code never reached a log ----
    const secrets = { aiSecret: before.aiSecret, privateKey: await privateKeyHex(page) };
    m.frames = framesToHelpers.length;
    const kinds = [...new Set(framesToHelpers.map((f) => { try { return JSON.parse(f.text).t; } catch { return '(not JSON)'; } }))];
    m.frameKinds = kinds;
    r.ok(P('the page sent the helpers only pairing steps and sealed frames'), kinds.length > 0 && kinds.every((k) => ['offer', 'proof', 'nack', 's'].includes(k)) && kinds.includes('s'), kinds);
    const codeSent = framesToHelpers.some((f) => [code, code2].some((c) => f.text.toUpperCase().includes(c.replace('-', ''))));
    r.ok(P('no frame to a helper carries a pairing code'), !codeSent);
    r.ok(P('the private key could be read for the check'), !!secrets.privateKey && secrets.privateKey.length >= 64);
    const leaked = Object.entries(secrets).filter(([, v]) => v && framesToHelpers.some((f) => f.text.includes(v))).map(([k]) => k);
    r.equal(P('no frame to a helper carries the private key or the AI secret'), leaked, []);
    // the frames after pairing are sealed, so the check above cannot see inside them: check what was sealed
    const sealed = await page.evaluate(() => window.__sealed || []).catch(() => []);
    m.sealedFrames = sealed.length;
    r.ok(P('the recorder saw the sealed results'), sealed.some((x) => x.includes('"t":"result"')), sealed.length);
    const sealedLeak = Object.entries(secrets).filter(([, v]) => v && sealed.some((x) => x.includes(v))).map(([k]) => k);
    if ([code, code2].some((c) => sealed.some((x) => x.toUpperCase().includes(c.replace('-', ''))))) sealedLeak.push('pairing code');
    r.equal(P('no sealed frame (plaintext) carries the private key, the AI secret or a pairing code'), sealedLeak, []);
    const logs = A.stderr + B.stderr;
    r.ok(P('neither pairing code appears in the helpers\' stderr'), ![code, code2].some((c) => logs.toUpperCase().replace(/-/g, '').includes(c.replace('-', ''))));
    await shot(page, 'linked-again');

    // ---- the tab closes: the next call fails clearly ----
    const csp = await page.evaluate(() => window.__csp || []).catch(() => []);
    m.csp = csp;
    await context.close();
    tabOpen = false;
    await sleep(300);
    const gone = await A.call('get_land');
    r.ok(P('after the tab closes the next call fails saying the tab closed'), gone.isError && /closed|lost/i.test(gone.text), gone.text.slice(0, 160));
    m.problems = problems.slice(0, 15);
    r.equal(P('console errors, page errors, failed requests'), problems.length, 0);
    r.equal(P('CSP violations'), csp.length + problems.filter((p) => /^csp: /.test(p)).length, 0);
  } finally {
    if (tabOpen) {
      m.problems = problems.slice(0, 15);
      await context.close().catch(() => {});
    }
  }
}

export async function run(ctx) {
  const r = new Report();
  let pw;
  try { pw = await import('playwright-core'); } catch (e) {
    r.ok('playwright-core is installed (npm install)', false, e.message);
    return r.result();
  }
  const outDir = ctx?.outDir || path.join(os.tmpdir(), 'erafaber-verify');
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-helper-site-'));
  let srv = null;
  const helpers = [];
  let fillers = [];
  let foreign = {};
  try {
    try { buildSite(dist, ['--dev-founding']); } catch (e) {
      r.ok('build:site into a temporary folder', false, String(e.stderr || e.message).slice(0, 400));
      return r.result();
    }
    srv = await serveSite(dist, 0, ['--relay']);
    r.metric('base', srv.base);
    const hostTools = await nodeHostTools();
    r.atLeast('the Node host lists its tools over /mcp', hostTools.length, TOOLS.length);

    // a helper another process runs (a player, a previous run) may hold a port for a while: wait for the range
    const waited = await waitRangeFree(RANGE_WAIT_MS);
    r.metric('rangeWaitMs', waited.ms);
    if (waited.busy.length) r.metric('rangeBusyAtStart', waited.busy);
    // two real helpers, then the rest of the range filled with non-helpers
    for (const label of ['helper A', 'helper B']) {
      const h = spawnHelper(label);
      helpers.push(h);
      try { await h.ready; } catch (e) { r.ok(`${label} starts and prints its port`, false, e.message); return r.result(); }
    }
    const [A, B] = helpers;
    r.metric('helpers', { A: A.port, B: B.port });
    r.ok('two helpers on one machine listen on two ports of 47800-47809', RANGE.includes(A.port) && RANGE.includes(B.port) && A.port !== B.port, { A: A.port, B: B.port });
    fillers = await Promise.all(RANGE.filter((p) => p !== A.port && p !== B.port).map(impostor));
    // A port another program holds (say a helper a player started) is left alone: only the WebSocket
    // console error of that exact port is then not counted, and it is reported in metrics.foreignPorts.
    const foreignPorts = fillers.filter((f) => f.error).map((f) => f.port);
    r.metric('foreignPorts', foreignPorts);
    r.ok('the rest of 47800-47809 holds non-helper servers (or another program)', fillers.filter((f) => f.wss).length + foreignPorts.length === RANGE.length - 2);
    // the helper listens on loopback only
    const lan = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
    if (lan) {
      const res = await new Promise((resolve) => {
        const s = net.connect({ host: lan, port: A.port });
        s.once('connect', () => { s.destroy(); resolve('connected'); });
        s.once('error', (e) => resolve(e.code));
        setTimeout(() => { s.destroy(); resolve('timeout'); }, 2000);
      });
      r.ok(`the helper is not reachable on the LAN address ${lan}`, res !== 'connected', res);
    } else r.metric('lan', 'no non-loopback IPv4 interface: skipped the LAN check');
    foreign = await foreignSite();

    const engines = [];
    r.metric('engines', engines);
    let chromium = null;
    try { chromium = await launch(pw.chromium); } catch (e) { r.ok('a cached Chromium starts', false, e.message); }
    if (chromium) {
      engines.push(`chromium ${chromium.browser.version()}`);
      try { await playHelper(r, 'chromium', chromium.browser, srv.base, helpers, hostTools, outDir, foreign, r.metrics.foreignPorts); } finally { await chromium.browser.close(); }
    }
    let firefox = null;
    try { firefox = await pw.firefox.launch({ headless: true }); } catch (e) { r.metric('firefox', `skipped: ${String(e.message).split('\n')[0]}`); }
    if (firefox) {
      engines.push(`firefox ${firefox.version()}`);
      try { await playHelper(r, 'firefox', firefox, srv.base, helpers, hostTools, outDir, foreign, r.metrics.foreignPorts); } finally { await firefox.close(); }
    }
    r.ok('the helpers wrote nothing but JSON-RPC on stdout', !helpers.some((h) => h.stdoutJunk), helpers.map((h) => (h.stdoutJunk || '').slice(0, 100)).join(' | '));
    r.ok('the helpers are still running', helpers.every((h) => h.exited == null), helpers.map((h) => h.exited));
  } finally {
    for (const h of helpers) await h.stop();
    if (helpers.length) r.ok('each helper exits (code 0) when the AI client closes its stdin', helpers.every((h) => h.exited === 0), helpers.map((h) => h.exited));
    for (const f of fillers) f.wss?.close();
    foreign.srv?.close();
    srv?.child.kill();
    fs.rmSync(dist, { recursive: true, force: true });
  }
  return r.result();
}
