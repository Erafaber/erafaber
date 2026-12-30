// Runs the blocks of a play again in a worker of Chromium, on the chain's modules as they are in blockchain/src (scenarios/chain.mjs): inChromium({genesis, texts}) gives what lib/nodes-replay.mjs says of them, with the engine's version, the page's errors and what else was
// asked of the server; or {error}.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './chain-chromium.mjs';

const LIB = path.dirname(fileURLToPath(import.meta.url)), SRC = path.resolve(LIB, '../../../blockchain/src'), MS = 60000;

async function served(play) {
  const body = JSON.stringify(play), refused = [], srv = http.createServer((q, res) => {
    const rel = new URL(q.url, 'http://x').pathname, send = (type, text) => { res.writeHead(200, { 'cache-control': 'no-store', 'content-type': type }); res.end(text); }, m = /^\/src\/([a-z0-9-]+\.js)$/.exec(rel), file = m && path.join(SRC, m[1]);
    if (rel === '/') send('text/html', '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>chain</title>'); else if (rel === '/play.json') send('application/json', body); else if (rel === '/nodes-replay.mjs') send('text/javascript', fs.readFileSync(path.join(LIB, 'nodes-replay.mjs')));
    else if (file && fs.existsSync(file)) send('text/javascript', fs.readFileSync(file)); else { refused.push(rel); res.writeHead(404); res.end(); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); return { base: `http://127.0.0.1:${srv.address().port}`, refused, srv };
}
const inPage = (ms) => new Promise((resolve) => { const w = new Worker('/nodes-replay.mjs', { type: 'module' }), done = (x) => { clearTimeout(t); w.terminate(); resolve(x); }, t = setTimeout(() => done({ error: `no answer within ${ms} ms` }), ms); w.onmessage = (e) => done(e.data); w.onerror = (e) => done({ error: 'the worker failed: ' + e.message }); });

export async function inChromium(play) {
  let browser = null, s = null;
  try {
    const pw = await import('playwright-core'), errors = []; s = await served(play); browser = (await launch(pw.chromium)).browser; const page = await browser.newPage(); page.setDefaultTimeout(MS + 10000);
    page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto(s.base + '/'); const x = await page.evaluate(inPage, MS); return x.error ? x : { ...x, errors, refused: s.refused, version: browser.version() };
  } catch (e) { return { error: String(e?.message ?? e).split('\n')[0] }; } finally { await browser?.close().catch(() => {}); if (s) await new Promise((r) => { s.srv.close(r); s.srv.closeAllConnections(); }); }
}
