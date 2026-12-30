// What every build of the site is made with (scripts/build-old-site.mjs: the old game's; site.mjs beside the World's modules: the new World's): the modules that the page and its workers reach, each found; the headers; and what holds of every file.
// An error is thrown in plain words: the build's command prints it and ends.
//   walkPage({html, place, roots})     from the page's module scripts, its import map and `roots`: {inline: the texts of its inline scripts, seen: Set of URLs}
//                                      place(url) -> the file that is served at url, written there if it was not yet; it throws when there is none
//   vendorSource(url)                  the file of node_modules that is served at url, or null
//   headersFile({connect, inline, note})     the text of _headers. connect: what connect-src names beside 'self' and the helper's ports on this computer
//   checkFiles(dir)                    no file names WebRTC's peer connection
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const rel = (p) => path.relative(ROOT, p);
// Bare import-map prefixes/names served from node_modules, same URLs as server/index.js.
// Add an entry here when the client starts importing another browser dependency.
const VENDOR = [
  { url: '/vendor/three/', dir: 'node_modules/three/build/' },
  { url: '/vendor/three-addons/', dir: 'node_modules/three/examples/jsm/' },
  // Schnorr signatures over secp256k1 for the relay link's Nostr events (client/relay-crypto.js
  // imports it by this absolute path, so workers can load it too: they see no import map)
  { url: '/vendor/noble-secp256k1/', dir: 'node_modules/@noble/secp256k1/' },
];
// The peer connection's name, never written out here either (this file is not in dist/, but the
// pattern keeps the rule simple: the name appears nowhere the build produces). Prefixed aliases match too.
const WEBRTC_NAME = new RegExp(['RTC', 'Peer', 'Connection'].join(''), 'i');

export function listFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p)); else if (e.isFile()) out.push(p);
  }
  return out;
}
export function copy(src, dst) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }

export function vendorSource(url) {
  const v = VENDOR.find((x) => url.startsWith(x.url));
  if (!v) return null;
  const src = path.join(ROOT, v.dir, url.slice(v.url.length));
  if (!fs.existsSync(src)) throw new Error(`${url}: ${rel(src)} does not exist (run npm install)`);
  return src;
}

// Static import specifiers of an ES module (import/export ... from 'x', import 'x', import('x')).
// JSDoc blocks (/** ... */) are skipped: libraries show usage examples there (import ... from 'pkg').
function specifiers(source) {
  const code = source.replace(/\/\*\*[\s\S]*?\*\//g, '');
  const re = /(?:^|[;\s}])(?:import|export)\s*(?:[\w*${}\s,]*?\s*from\s*)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  const out = new Set();
  for (let m; (m = re.exec(code));) out.add(m[1] || m[2]);
  return [...out];
}
// Module workers a module starts: new Worker(new URL('./x.js', import.meta.url), ...). Workers do
// not see the page's import map, so their graph may only use relative or absolute paths.
function workerEntries(code) {
  const re = /new\s+(?:Shared)?Worker\s*\(\s*new\s+URL\s*\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g;
  return [...code.matchAll(re)].map((m) => m[1]);
}

/** roots: URLs of modules that a worker of the page loads by a name the walk does not see ({worker: true}), or that the page does. */
export function walkPage({ html, place, roots = [] }) {
  const mapMatch = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  const importMap = mapMatch ? JSON.parse(mapMatch[1]).imports || {} : {};
  const inWorker = new Set();   // module URLs reached from a worker entry
  function resolveSpec(spec, fromUrl) {
    if (/^[a-z]+:/i.test(spec)) throw new Error(`${fromUrl} imports an absolute URL (${spec}); the CSP only allows self`);
    if (spec.startsWith('/')) return spec;
    if (spec.startsWith('./') || spec.startsWith('../')) return new URL(spec, `http://x${fromUrl}`).pathname;
    if (inWorker.has(fromUrl)) throw new Error(`${fromUrl} runs in a worker and imports "${spec}": workers do not see the import map, use a relative path`);
    if (importMap[spec]) return importMap[spec];
    const prefix = Object.keys(importMap).filter((k) => k.endsWith('/') && spec.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    if (prefix) return importMap[prefix] + spec.slice(prefix.length);
    throw new Error(`${fromUrl} imports "${spec}", which is not in the import map of index.html`);
  }
  const seen = new Set();
  const queue = [...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)].map((m) => m[1]);
  if (!queue.length) throw new Error('index.html has no module script');
  for (const url of Object.values(importMap)) if (!url.endsWith('/')) queue.push(url);
  for (const { url, worker } of roots) { if (worker) inWorker.add(url); queue.push(url); }
  while (queue.length) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const file = place(url);
    if (!/\.m?js$/.test(url)) continue;
    const code = fs.readFileSync(file, 'utf8');
    for (const spec of specifiers(code)) {
      const dep = resolveSpec(spec, url);
      if (inWorker.has(url)) inWorker.add(dep);
      queue.push(dep);
    }
    for (const spec of workerEntries(code)) {
      if (!spec.startsWith('./') && !spec.startsWith('../')) throw new Error(`${url} starts a worker from "${spec}"; use a relative path`);
      const entry = new URL(spec, `http://x${url}`).pathname;
      inWorker.add(entry);
      queue.push(entry);
    }
  }
  return { inline: [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]), seen };
}

// _headers (Workers static assets, the same format as Cloudflare Pages): every matching rule
// applies, in file order; a header set by several is joined with ", ".
export function headersFile({ connect = [], inline, note = 'generated by scripts/build-site.mjs' }) {
  const hash = (s) => `'sha256-${crypto.createHash('sha256').update(s, 'utf8').digest('base64')}'`;
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${inline.map(hash).join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",          // the HUD builds markup with style="" attributes
    "img-src 'self' data: blob:",
    // the relays of site-config.js, and the AI helper on this computer (client/ai-link.js); no blanket wss:
    `connect-src 'self' ${connect.join(' ')}${connect.length ? ' ' : ''}ws://127.0.0.1:* ws://localhost:*`,
    "worker-src 'self'",                          // the host worker is a same-origin file
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const headers = `# ${note}
/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/
  Cache-Control: no-cache

/index.html
  Cache-Control: no-cache

/vendor/*
  Cache-Control: no-cache
`;
  // the limits of Workers static assets: 100 rules, 2000 characters a line (a longer CSP would be dropped)
  const lines = headers.split('\n');
  const rules = lines.filter((l) => /^\S/.test(l) && !l.startsWith('#')).length;
  const long = lines.find((l) => l.length > 2000);
  if (rules > 100) throw new Error(`_headers has ${rules} rules; Workers static assets take at most 100`);
  if (long) throw new Error(`_headers has a line of ${long.length} characters; Workers static assets take at most 2000 (${long.slice(0, 60)}...)`);
  return headers;
}

// no WebRTC: the peer connection's name must not appear in any file of the site (third-party files,
// the guard and _headers included)
export function checkFiles(dir) {
  for (const f of listFiles(dir)) {
    if (WEBRTC_NAME.test(fs.readFileSync(f, 'latin1'))) throw new Error(`${rel(f)} names WebRTC's peer connection: WebRTC must not be used (docs/DESIGN.md "The network")`);
  }
}
