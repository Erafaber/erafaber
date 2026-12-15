// The real AI helper as an AI client runs it, and the steps the scenarios that drive it share (`helper`,
// `ai-world`): spawn `node helper/index.js` (MCP as newline-delimited JSON-RPC on stdio), fill the rest
// of its port range with WebSocket servers that are not helpers, wait for the page's scan to settle,
// read the page's private key (to prove it never crosses the link), record what the page seals.
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const RANGE = Array.from({ length: 10 }, (_, i) => 47800 + i);   // helper/link.js DEFAULT_PORTS, client/ai-link.js
export const CALL_MS = 10000;   // an MCP call answers within this (unless the call says otherwise)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The real helper as an AI client starts it: stdio MCP (newline-delimited JSON-RPC), logs on stderr.
 * h.rpc(method, params, ms), h.call(tool, args, ms) → {isError, text, json}; h.answers: how many
 * responses came for each request id (an answer given twice shows here).
 */
export function spawnHelper(label, { range = RANGE } = {}) {
  // --dev-origins: the scenarios serve the game from http://127.0.0.1 (the published helper refuses local pages)
  const child = spawn(process.execPath, [path.join(ROOT, 'helper/index.js'), '--ports', `${range[0]}-${range.at(-1)}`, '--dev-origins'], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
  const h = { label, child, stderr: '', port: null, waiting: new Map(), answers: new Map(), id: 0, exited: null };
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
      if (m.id !== undefined) h.answers.set(m.id, (h.answers.get(m.id) || 0) + 1);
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
  h.lastId = () => h.id;
  h.rpc = (method, params = {}, ms = CALL_MS) => new Promise((resolve) => {
    const n = ++h.id;
    const t = setTimeout(() => { h.waiting.delete(n); resolve({ error: { message: `no answer to ${method} within ${ms} ms` }, rpcId: n, timedOut: true }); }, ms);
    h.waiting.set(n, (m) => { clearTimeout(t); resolve({ ...m, rpcId: n }); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
  });
  h.notify = (method, params = {}) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  /** tools/call → { isError, text, json, rpcId, timedOut? } */
  h.call = async (tool, args = {}, ms = CALL_MS) => {
    const r = await h.rpc('tools/call', { name: tool, arguments: args }, ms);
    if (r.error) return { isError: true, protocol: true, text: String(r.error.message), json: null, rpcId: r.rpcId, timedOut: !!r.timedOut };
    const text = r.result?.content?.map((c) => c.text || '').join('\n') ?? '';
    let json = null;
    if (!r.result?.isError) try { json = JSON.parse(text); } catch { /* text */ }
    return { isError: !!r.result?.isError, text, json, rpcId: r.rpcId };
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
export async function waitRangeFree(ms, range = RANGE) {
  const free = (p) => new Promise((res) => {
    const s = net.createServer();
    s.once('error', () => res(false));
    s.listen(p, '127.0.0.1', () => s.close(() => res(true)));
  });
  const t0 = Date.now();
  for (;;) {
    const busy = [];
    for (const p of range) if (!(await free(p))) busy.push(p);
    if (!busy.length || Date.now() - t0 >= ms) return { ms: Date.now() - t0, busy };
    await sleep(500);
  }
}

/** A WebSocket server on a port of the range that is not a helper (it greets as another app). */
export function impostor(port) {
  return new Promise((resolve) => {
    const wss = new WebSocketServer({ host: '127.0.0.1', port });
    wss.once('error', (err) => resolve({ port, error: err.code || err.message }));
    wss.once('listening', () => {
      wss.on('connection', (ws) => { ws.on('error', () => {}); ws.send(JSON.stringify({ t: 'hello', v: 1, app: 'something-else' })); });
      resolve({ port, wss });
    });
  });
}

/**
 * Waits until the page's scan has settled (every socket it still holds greeted as a helper), as
 * the seconds a player takes to tell the AI the code. Firefox opens one WebSocket to an address at
 * a time, so without this a quick pair makes the page close sockets that are still connecting,
 * which Firefox logs as console errors. → ms waited
 */
export const scanSettled = async (page, ms = 8000) => {
  const t0 = Date.now();
  await page.waitForFunction(() => [...(window.__game.aiLink?.socks?.values() || [])].every((x) => x.helper), null, { timeout: ms }).catch(() => {});
  return Date.now() - t0;
};

/** A code of the same form that differs from `code` in every character. */
export const otherCode = (code) => code.replace(/[A-Z0-9]/g, (c) => (c === 'Z' ? 'Y' : 'Z'));

/** The private key of this browser's identity as PKCS8 hex (to prove it never crosses the link). */
export const privateKeyHex = (page) => page.evaluate(() => new Promise((resolve) => {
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

/** Wraps Channel.prototype.seal in the page (the module instance its AiLink uses): window.__sealed gets each plaintext. → true or the error */
export const recordSealed = (page) => page.evaluate(async () => {
  const m = await import('/link-crypto.js');
  if (m.Channel.prototype.__recorded) return true;
  const seal = m.Channel.prototype.seal;
  window.__sealed = window.__sealed || [];
  m.Channel.prototype.seal = function (obj) { window.__sealed.push(JSON.stringify(obj)); return seal.call(this, obj); };
  m.Channel.prototype.__recorded = true;
  return true;
}).catch((e) => String(e));
