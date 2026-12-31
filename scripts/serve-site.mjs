// Serves dist/ with the headers of dist/_headers, as Cloudflare's Workers static assets do for the
// published site (cloud/wrangler.jsonc): every matching rule applies, a repeated header is joined with
// ", ", _headers itself is never served. Plain node:http.
//   node scripts/serve-site.mjs [--port 4173] [--dir dist] [--host 127.0.0.1]
// Listens on 127.0.0.1 by default (--host 0.0.0.0 to show it to the LAN); --port 0 picks a free port.
// The files alone: /relay answers nothing here, so a page of the World that everybody shares waits for the
// others. With its relay: npm start (scripts/dev-host.mjs), or the Worker itself, npm run cloud:dev (cloud/README.md).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (text) => { console.error(`serve-site: ${text}`); process.exit(1); };
const given = { dir: 'dist', host: '127.0.0.1', port: process.env.PORT || '4173' };
for (let i = 2; i < process.argv.length; i += 2) {
  const name = process.argv[i].replace(/^--/, ''), value = process.argv[i + 1];
  if (!process.argv[i].startsWith('--') || !Object.hasOwn(given, name)) fail(`${process.argv[i]} is not known here: --port N, --dir DIR, --host ADDRESS`);
  if (value === undefined || value.startsWith('--')) fail(`--${name} needs a value`);
  given[name] = value;
}
const PORT = Number(given.port), DIR = path.resolve(ROOT, given.dir), HOST = given.host;
if (!Number.isInteger(PORT) || PORT < 0 || PORT > 65535) fail(`--port: a port from 0 to 65535, not ${given.port}`);
if (!fs.existsSync(path.join(DIR, 'index.html'))) fail(`there is no site in ${given.dir} (npm run build:site)`);

const rules = [];
let cur = null;
for (const line of fs.readFileSync(path.join(DIR, '_headers'), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (/^\S/.test(line)) { cur = { pattern: line.trim(), headers: [] }; rules.push(cur); }
  else if (cur) { const i = line.indexOf(':'); cur.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); }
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
  fs.createReadStream(file).pipe(res);
});
server.listen(PORT, HOST, () => console.log(`serve-site: http://${HOST.includes(':') ? `[${HOST}]` : HOST}:${server.address().port}/ (${path.relative(ROOT, DIR) || '.'})`));
