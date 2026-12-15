// Serves dist/ with the headers of dist/_headers, as Cloudflare's Workers static assets do for the
// published site (cloud/wrangler.jsonc): every matching rule applies, a repeated header is joined with
// ", ", _headers itself is never served. Plain node:http.
//   node scripts/serve-site.mjs [--port 4173] [--dir dist] [--host 127.0.0.1] [--relay]
// Listens on 127.0.0.1 by default (--host 0.0.0.0 to show it to the LAN); --port 0 picks a free port.
// --relay: also a relay at /relay on the same origin (RelayCore with the dev relay's limits, the
// socket's address as the source), standing in for the relay function of the Worker, which the
// built page lists first (SITE.relays.own = ["/relay"]). Without it /relay answers nothing and the
// page uses the reserve, as when the relay function is down. The Worker itself, locally:
// npm run cloud:dev (cloud/README.md).
// --relay also makes this a local TEST site of the World (delivery one-world): /site-config.js is served
// with `worldFounding: true` (with no pin a tab may found the World, as a build with --dev-founding
// writes it) and without the public reserve relays (a reserve on this machine is kept), so two tabs here
// join one local World and nothing of it reaches the public relays. --dev-founding does the same without
// --relay; --no-dev-founding serves dist/site-config.js as it is.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', process.env.PORT || 4173));
const DIR = path.resolve(ROOT, arg('dir', 'dist'));
const HOST = arg('host', '127.0.0.1');
if (!fs.existsSync(path.join(DIR, 'index.html'))) { console.error('serve-site: dist/ is not built (npm run build:site)'); process.exit(1); }

const rules = [];
let cur = null;
for (const line of fs.readFileSync(path.join(DIR, '_headers'), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (/^\S/.test(line)) { cur = { pattern: line.trim(), headers: [] }; rules.push(cur); }
  else if (cur) { const i = line.indexOf(':'); cur.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); }
}
// the dev/test switch (above): site-config.js rewritten once at start
const devFounding = (process.argv.includes('--relay') || process.argv.includes('--dev-founding')) && !process.argv.includes('--no-dev-founding');
let devConfig = null;
if (devFounding) {
  const { SITE } = await import(pathToFileURL(path.join(DIR, 'site-config.js')).href);
  const loopback = (u) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname); } catch { return false; } };
  const site = { ...SITE, worldBlock1: null, worldFounding: true, relays: { own: SITE.relays?.own || [], reserve: (SITE.relays?.reserve || []).filter(loopback) } };
  // no relay left: the page would fall back to the public relays (siteRelays) with founding on; never
  if (!site.relays.own.length && !site.relays.reserve.length) { console.error('serve-site: --relay / --dev-founding on a build with no own relay and only public reserve relays: no relay at all for a test World (build without --no-own-relay)'); process.exit(1); }
  devConfig = `// served by scripts/serve-site.mjs (--relay / --dev-founding): a local TEST site of the World; never publish it\nexport const SITE = ${JSON.stringify(site, null, 2)};\n`;
}
const toRe = (p) => new RegExp('^' + p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
for (const r of rules) r.re = toRe(r.pattern);

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' }); res.end('bad request'); return;   // a malformed escape
  }
  let file = path.join(DIR, url === '/' ? 'index.html' : url);
  if (!file.startsWith(DIR + path.sep) || path.basename(file) === '_headers' || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return;
  }
  const h = {};
  for (const r of rules) if (r.re.test(url)) for (const [k, v] of r.headers) h[k] = h[k] ? `${h[k]}, ${v}` : v;
  h['Content-Type'] = TYPES[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, h);
  if (devConfig && url === '/site-config.js') { res.end(devConfig); return; }
  fs.createReadStream(file).pipe(res);
});
let relayNote = '';
if (process.argv.includes('--relay')) {
  const { WebSocketServer } = await import('ws');
  const { RelayCore, RELAY_LIMITS } = await import('../sim/relay-proto.js');
  const { schnorrVerify } = await import('./dev-relay.mjs');
  const core = new RelayCore({ schnorrVerify, now: () => Date.now() });
  const wss = new WebSocketServer({ noServer: true, maxPayload: RELAY_LIMITS.maxMessageBytes + 1024 });
  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname !== '/relay') { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const id = core.open((t) => { if (ws.readyState === 1) ws.send(t); }, () => ws.close(1008, 'too many invalid events'), { source: String(req.socket.remoteAddress || 'unknown') });
      ws.on('message', (d, bin) => core.receive(id, bin ? d : d.toString('utf8')));
      ws.on('close', () => core.closed(id));
      ws.on('error', () => {});
    });
  });
  relayNote = ', relay at /relay';
}
if (devConfig) relayNote += ', a local test World: a tab may found it, no public reserve';
server.listen(PORT, HOST, () => console.log(`serve-site: http://${HOST.includes(':') ? `[${HOST}]` : HOST}:${server.address().port}/ (${path.relative(ROOT, DIR) || '.'}${relayNote})`));
