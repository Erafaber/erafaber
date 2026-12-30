// The page of a shared World and its relay on one port (scripts/dev-host.mjs): the built site with the headers of its _headers, as Cloudflare gives them (scripts/serve-site.mjs does it for the site alone), and /relay beside it. For playing a World on this computer.
//   const s = await serveShared({ dir, genesis, port, storage, note, bits, make })     s.url: http://127.0.0.1:PORT/; s.relay (relay/node-relay.mjs); await s.close()
//     make     writes the site into dir, once the port and the storage are this one's: a second host that finds them taken does not touch the first one's page
import fs from 'node:fs';
import path from 'node:path';
import { startShelfRelay } from '../relay/node-relay.mjs';

const TYPES = { '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.mjs': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
/** Answers a request with a file of `dir`; every rule of its _headers that matches applies. The Worker's own files (.assetsignore) are not served. */
export function pageOf(dir) {
  const root = path.resolve(dir), rules = []; let cur = null;
  for (const line of fs.readFileSync(path.join(root, '_headers'), 'utf8').split('\n')) { if (!line.trim() || line.startsWith('#')) continue; if (/^\S/.test(line)) { cur = { headers: [], re: new RegExp('^' + line.trim().split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$') }; rules.push(cur); } else if (cur !== null) { const i = line.indexOf(':'); cur.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); } }
  const own = new Set(['_headers', '.assetsignore']); try { for (const line of fs.readFileSync(path.join(root, '.assetsignore'), 'utf8').split('\n')) if (line.trim()) own.add(line.trim()); } catch { /* none is kept back */ }
  const no = (res, code, text) => { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(text); };
  return (req, res) => {
    let url; try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { no(res, 400, 'bad request'); return; }
    const file = path.join(root, url === '/' ? 'index.html' : url); if (!file.startsWith(root + path.sep) || own.has(path.relative(root, file)) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { no(res, 404, 'not found'); return; }
    const h = {}; for (const r of rules) if (r.re.test(url)) for (const [k, v] of r.headers) h[k] = h[k] ? `${h[k]}, ${v}` : v;
    h['Content-Type'] = TYPES[path.extname(file)] || 'application/octet-stream'; res.writeHead(200, h); fs.createReadStream(file).pipe(res);
  };
}
export async function serveShared({ dir, make = null, port = 0, ...relay }) {
  let page = make === null ? pageOf(dir) : null; const wait = (res) => { res.writeHead(503, { 'Content-Type': 'text/plain', 'Retry-After': '1' }); res.end('The page is being made: ask again in a second.\n'); };
  const r = await startShelfRelay({ ...relay, page: (req, res) => { if (page === null) wait(res); else page(req, res); }, path: '/relay', port }); if (make !== null) { try { await make(); page = pageOf(dir); } catch (e) { await r.close(); throw e; } }
  return { close: () => r.close(), relay: r, url: `http://127.0.0.1:${r.port}/`, ws: r.url + '/relay' };
}
