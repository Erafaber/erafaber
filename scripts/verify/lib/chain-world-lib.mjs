// What scenarios/chain-world.mjs plays with: the commands of blockchain/ started as whoever runs a World starts them, the page of another build in front of a relay, and players: each a context of a Chromium of its own, as on several computers (in one Chromium they would draw one after another: the third page then stood for 25 s).
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { execFile, fork, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pageOf } from '../../../blockchain/tab/serve.mjs';
import { calm, DRAW_EVERY_MS } from './calm-scene.mjs';
import { chromiumPath, eyes, hasLand, isVisible, landOf, startChromium, stats, until, visible } from './chain-tab-browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** A command that ends: {code, text: all it printed}. */
export const command = (...args) => new Promise((done) => { execFile(process.execPath, args, { cwd: ROOT }, (e, out, err) => done({ code: e ? e.code ?? 1 : 0, text: out + err })); });
export const freePort = () => new Promise((done, fail) => { const s = net.createServer(); s.once('error', fail); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });
export const files = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).split(path.sep).join('/')])).sort();

/** A command that stays: once it prints what `ready` looks for. {pid, ms, text(), kill(): with no word before, stop(): as Ctrl+C} */
export function serving(ready, ...args) {
  const from = Date.now(), child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }); let text = '', gone = false; const ended = new Promise((r) => child.once('exit', () => { gone = true; r(); })), end = async (sign) => { if (!gone) child.kill(sign); await ended; };
  return new Promise((done, fail) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); fail(new Error('did not start: ' + args[0] + ': ' + text.slice(-400))); }, 30000);
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { text += d; if (ready.test(text)) { clearTimeout(timer); done({ kill: () => end('SIGKILL'), ms: Date.now() - from, pid: child.pid, stop: () => end('SIGINT'), text: () => text }); } });
    ended.then(() => { clearTimeout(timer); fail(new Error('ended: ' + args[0] + ': ' + text.slice(-400))); });
  });
}
/** The page in `dir` on a port of its own, with its own _headers, and /relay beside it: every byte goes to the relay on port `relay`, as one origin would have both. asked: connections to it. */
export async function front(dir, relay) {
  const f = { asked: 0 }, server = http.createServer(pageOf(dir)), open = new Set(), keep = (s) => { open.add(s); s.on('close', () => open.delete(s)); s.on('error', () => s.destroy()); };
  server.on('connection', keep);
  server.on('upgrade', (req, sock, head) => {
    f.asked++; if (req.url !== '/relay') { sock.destroy(); return; }
    const up = net.connect(relay, '127.0.0.1', () => { const h = []; for (let i = 0; i < req.rawHeaders.length; i += 2) h.push(req.rawHeaders[i] + ': ' + req.rawHeaders[i + 1]); up.write(`${req.method} ${req.url} HTTP/1.1\r\n${h.join('\r\n')}\r\n\r\n`); if (head.length > 0) up.write(head); sock.pipe(up).pipe(sock); });
    keep(up); up.on('close', () => sock.destroy()); sock.on('close', () => up.destroy());
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  return Object.assign(f, { close: () => new Promise((done) => { server.close(() => done()); for (const s of open) s.destroy(); }), url: `http://127.0.0.1:${server.address().port}/` });
}
/** A way of its own to the server on port `to`, page and relay: each connection comes to it from `address`, as that of another computer (the relay counts what comes from one address, and all contexts of one machine have the same). {close(), url} */
export async function computer(to, address) {
  const open = new Set(), keep = (s) => { open.add(s); s.on('close', () => open.delete(s)); s.on('error', () => s.destroy()); }, server = net.createServer((a) => { const b = net.connect({ host: '127.0.0.1', localAddress: address, port: to }); keep(a); keep(b); a.on('close', () => b.destroy()); b.on('close', () => a.destroy()); a.pipe(b).pipe(a); });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); }); return { close: () => new Promise((done) => { server.close(() => done()); for (const s of open) s.destroy(); }), url: `http://127.0.0.1:${server.address().port}/` };
}
/** chain-world-strangers.mjs. ask(what): its answer, or an error. */
export function strangers(file, url, ana, bits) {
  const child = fork(path.join(ROOT, 'scripts/verify/lib/chain-world-strangers.mjs'), [file, url, ana, String(bits)], { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] }), waits = new Map(); let err = '', gone = false; child.stderr.on('data', (d) => { err += d; });
  child.on('message', (m) => { const w = waits.get(m.done); waits.delete(m.done); if (m.error) w?.fail(new Error(m.error)); else w?.done(m); }); child.on('exit', () => { gone = true; for (const w of waits.values()) w.fail(new Error('the strangers ended: ' + err.slice(-400))); });
  return { ask: (what) => (gone ? Promise.reject(new Error('the strangers ended: ' + err.slice(-400))) : new Promise((done, fail) => { waits.set(what, { done, fail }); child.send({ do: what }); })), kill: () => { if (!gone) child.kill('SIGKILL'); } };
}

// ---------------------------------------------------------------- players

/** Before the page's own scripts, after eyes(): what the join screen said (it has no data-testid), and when something that is looked for was first there. The blur behind the panels, a third of what a page costs the processor that draws it, is left out. */
function ears() {
  const plain = new CSSStyleSheet(); plain.replaceSync('* { backdrop-filter: none !important }'); document.adoptedStyleSheets = [plain];
  let game; const { get, set } = Object.getOwnPropertyDescriptor(window, '__game'); window.__said = [];
  Object.defineProperty(window, '__game', { configurable: true, get, set(g) { set(g); game = g; const own = g.hud.loginError.bind(g.hud); g.hud.loginError = (text, kind) => { window.__said.push(text); return own(text, kind); }; } });
  /** The moment (this computer's clock) from which fn(arg) is true: window.__when[name]. */
  window.__when = {}; window.__await = (name, text, arg) => { const fn = new Function('return ' + text)(); delete window.__when[name]; const t = setInterval(() => { if (game && fn(arg)) { window.__when[name] = Date.now(); clearInterval(t); } }, 25); };
}

/** ms until the page's own code runs, on a machine that does much else. */
const READY_MS = 45000;
/** One player: a browser and a context of its own (its storage, its key), and its page, which can be closed and opened again. */
export class Person {
  page = null; expected = false; land = null;
  /** all: {problems, outside, sockets, csp}, lists shared by all; origins: those its page may ask. */
  static async make({ all, dir, name, origins, url }) {
    const p = new Person(); Object.assign(p, { all, name, origins, url }); p.browser = await startChromium({ apart: false, dir, exe: chromiumPath(), told() {} }); p.context = await p.browser.browser.newContext({ acceptDownloads: true, viewport: { height: 860, width: 1400 } });
    await p.context.addInitScript(eyes); await p.context.addInitScript(ears); await p.context.addInitScript(calm, DRAW_EVERY_MS); return p;
  }
  /** The browser and all it holds. */
  gone() { this.page = null; return this.browser.close(); }
  /** Opens the page. */
  async open() {
    const p = await this.context.newPage(), { all } = this, say = (t) => { if (this.page === p && !(this.expected && /ERR_CONNECTION|WebSocket/.test(t))) all.problems.push(`${this.name} ${t}`); }; this.page = p; p.setDefaultTimeout(8000);
    const ask = (url, what) => { const u = new URL(url); if (/^(https?|wss?):$/.test(u.protocol) && !this.origins.some((o) => u.host === new URL(o).host) && !(u.hostname === '127.0.0.1' && u.port >= 47800 && u.port <= 47809)) all.outside.push(`${this.name} ${what} ${url}`); };
    p.on('console', (e) => { if (e.type() === 'error' || /content[- ]security[- ]policy/i.test(e.text())) say(`console: ${e.text()}`); }); p.on('pageerror', (e) => say(`pageerror: ${e.message}`)); p.on('requestfailed', (q) => say(`failed: ${q.url()} ${q.failure()?.errorText || ''}`));
    p.on('response', (a) => { if (a.status() >= 400) say(`HTTP ${a.status()}: ${a.url()}`); }); p.on('request', (q) => ask(q.url(), 'request')); p.on('websocket', (s) => ask(s.url(), 'socket of the page'));
    // the World's worker has the one socket to the relay: seen through the browser's own protocol, the worker held until it is looked at
    const cdp = await this.context.newCDPSession(p); let n = 0;
    cdp.on('Target.attachedToTarget', ({ sessionId, targetInfo, waitingForDebugger }) => { const tell = (method, params = {}) => cdp.send('Target.sendMessageToTarget', { message: JSON.stringify({ id: ++n, method, params }), sessionId }).catch(() => {}); if (targetInfo.type === 'worker') tell('Network.enable'); if (waitingForDebugger) tell('Runtime.runIfWaitingForDebugger'); });
    cdp.on('Target.receivedMessageFromTarget', ({ message }) => { const m = JSON.parse(message); if (m.method === 'Network.webSocketCreated') { all.sockets.push([this.name, m.params.url]); ask(m.params.url, 'socket of a worker'); } else if (m.method === 'Network.requestWillBeSent') ask(m.params.request.url, 'request of a worker'); });
    await cdp.send('Target.setAutoAttach', { autoAttach: true, flatten: false, waitForDebuggerOnStart: true });
    await p.goto(this.url, { timeout: READY_MS, waitUntil: 'load' }); if (!await until(p, () => !!window.__game, null, READY_MS)) throw new Error(this.name + ': the page did not begin'); return p;
  }
  /** What the page saw of itself, kept, and the page closed. */
  async close() { const p = this.page; if (p === null) return; this.all.csp.push(...await p.evaluate(() => window.__csp).catch(() => [])); this.log = await this.heads().catch(() => this.log); this.page = null; await p.close(); }
  async enter(name) { await visible(this.page, 'join-name').fill(name); this.clicked = Date.now(); await visible(this.page, 'start-local-world').click(); }
  hasLand(ms) { return hasLand(this.page, ms); }
  async see() { return landOf(this.page); }
  stats() { return stats(this.page); }
  until(fn, arg, ms) { return until(this.page, fn, arg, ms); }
  shows(id, ms = 8000) { return isVisible(this.page, id, ms); }
  text(id) { return visible(this.page, id).first().textContent({ timeout: 2000 }).catch(() => ''); }
  count(id) { return visible(this.page, id).count(); }
  /** From now on: when is fn(arg) true in the page? `since` later: ms since then, or null when it was not within `ms`. */
  async awaits(name, fn, arg) { await this.page.evaluate(([name, text, arg]) => window.__await(name, text, arg), [name, fn.toString(), arg]); }
  async since(name, from, ms) { return await this.until((n) => window.__when[n] !== undefined, name, ms) ? (await this.page.evaluate((n) => window.__when[n], name)) - from : null; }
  /** A tool as the player's AI calls it: its answer. */
  async tool(name, args, ms = 20000) { const id = 'v' + Math.random(); await this.page.evaluate(([id, name, args]) => window.__game.net.send({ args, id, name, t: 'tool' }), [id, name, args]); const is = await this.until((id) => window.__log.some((l) => l.k === 'toolResult' && l.m.id === id), id, ms); return is ? this.page.evaluate((id) => window.__log.find((l) => l.k === 'toolResult' && l.m.id === id).m, id) : { error: 'no answer', ok: false }; }
  /** Height -> the hash of the block there, as the page was told last. */
  heads() { return this.page.evaluate(() => Object.fromEntries(window.__log.filter((l) => l.k === 'chain' && l.m.hash).map((l) => [l.m.height, l.m.hash]))); }
  height() { return this.page.evaluate(() => window.__game.chain.height); }
  events() { return this.page.evaluate(() => window.__log.filter((l) => l.k === 'event').map((l) => l.m)); }
}
