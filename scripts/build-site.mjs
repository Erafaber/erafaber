// Builds the static site into dist/: client/ (at the root), sim/, the browser dependencies
// under vendor/, site-config.js (mode 'static': the page hosts its world in a worker instead of
// looking for a game server, see client/site.js) and _headers for Cloudflare Pages. No bundler.
// Deterministic: same inputs, same bytes. Fails (exit 1) if a module the page or one of its
// workers loads is missing from dist/, or if the name of WebRTC's peer connection appears in any
// file of dist/ (docs/DESIGN.md "The network": WebRTC is never used; client/no-webrtc.js removes it).
//
// Relays (client/relay-link.js, NOTES.md "Relay link"): site-config.js gets `relays: {own, reserve}`
// and the CSP's connect-src lists exactly their hosts (plus the AI helper's loopback ports).
// own: the project's relay function (empty until delivery cloud-relay), reserve: public relays
// (DEFAULT_RELAYS.reserve in client/relay-link.js). Override with --own-relay URL / --reserve-relay URL
// (repeatable; --reserve-relay replaces the default list) or ERAFABER_OWN_RELAYS /
// ERAFABER_RESERVE_RELAYS (comma lists). wss:// URLs only, ws:// only to a loopback address.
// The proof of work of open rooms (sim/relay-work.js; NOTES.md "Proof of work"): site-config.js gets
// `relayWork: {bits}`, the fixed difficulty, the same for every tab (WORK.BITS unless --work-bits N or
// ERAFABER_WORK_BITS say otherwise); the page reads it with siteWork(SITE).
//   node scripts/build-site.mjs [--out dir] [--own-relay wss://...] [--reserve-relay wss://...] [--work-bits 21]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.indexOf('--out');
const OUT = path.resolve(outArg > 0 ? process.argv[outArg + 1] : path.join(ROOT, 'dist'));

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

const fail = (msg) => { console.error(`build-site: ${msg}`); process.exit(1); };
const rel = (p) => path.relative(ROOT, p);

function listFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p)); else if (e.isFile()) out.push(p);
  }
  return out;
}
function copy(src, dst) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }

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

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 1. client/ at the root, sim/ next to it
for (const d of ['client', 'sim']) {
  if (!fs.existsSync(path.join(ROOT, d))) fail(`missing ${d}/`);
  for (const f of listFiles(path.join(ROOT, d))) {
    const sub = path.relative(path.join(ROOT, d), f);
    copy(f, path.join(OUT, d === 'client' ? sub : path.join(d, sub)));
  }
}
// the static site has no game server: say so to the page (client/site.js). The genesis constants
// of the chain (seed, t0, rules version id) come from client/site-config.js, the one source.
const { SITE: SOURCE_SITE } = await import(new URL('../client/site-config.js', import.meta.url).href);
const g = SOURCE_SITE.genesis;
if (!g || !Number.isSafeInteger(g.seed) || !Number.isSafeInteger(g.t0) || !/^[0-9a-f]{64}$/.test(g.rules)) fail('client/site-config.js: bad genesis constants');
// the relays: own first, then the public reserve
const { DEFAULT_RELAYS } = await import(new URL('../client/relay-link.js', import.meta.url).href);
const argList = (name) => process.argv.flatMap((a, i) => (a === name && process.argv[i + 1] ? [process.argv[i + 1]] : []));
const envList = (name) => (process.env[name] || '').split(',').map((x) => x.trim()).filter(Boolean);
const pick = (cli, env, dflt) => (cli.length ? cli : env.length ? env : dflt);
const relays = {
  own: pick(argList('--own-relay'), envList('ERAFABER_OWN_RELAYS'), SOURCE_SITE.relays?.own || DEFAULT_RELAYS.own),
  reserve: pick(argList('--reserve-relay'), envList('ERAFABER_RESERVE_RELAYS'), SOURCE_SITE.relays?.reserve || DEFAULT_RELAYS.reserve),
};
function relayOrigin(u) {
  let url;
  try { url = new URL(u); } catch { return fail(`bad relay URL ${u}`); }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && loopback)) fail(`relay ${u}: wss:// only (ws:// only to a loopback address)`);
  if (url.username || url.password || url.search || url.hash) fail(`relay ${u}: no credentials, query or fragment`);
  return `${url.protocol}//${url.host}`;
}
const relayOrigins = [...new Set([...relays.own, ...relays.reserve].map(relayOrigin))];
// the proof of work of open rooms
const { WORK } = await import(new URL('../sim/relay-work.js', import.meta.url).href);
const relayWork = { bits: WORK.BITS };
{
  const v = argList('--work-bits')[0] ?? process.env.ERAFABER_WORK_BITS ?? SOURCE_SITE.relayWork?.bits;
  if (v !== undefined && v !== null && v !== '') {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 40) fail('--work-bits: an integer from 1 to 40');
    relayWork.bits = n;
  }
}
fs.writeFileSync(path.join(OUT, 'site-config.js'), `// written by scripts/build-site.mjs: this is the static site (no game server)
export const SITE = {
  mode: 'static',
  genesis: { seed: ${g.seed}, t0: ${g.t0}, rules: '${g.rules}' },
  relays: ${JSON.stringify(relays)},
  relayWork: ${JSON.stringify(relayWork)},
};
`);
const indexPath = path.join(OUT, 'index.html');
if (!fs.existsSync(indexPath)) fail('client/index.html is missing');
const html = fs.readFileSync(indexPath, 'utf8');

// 2. the import map of the page
const mapMatch = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
const importMap = mapMatch ? JSON.parse(mapMatch[1]).imports || {} : {};

// 3. walk the module graph from the page's module scripts; copy vendor files as they are reached
const distPath = (url) => path.join(OUT, decodeURIComponent(url.replace(/^\//, '')));
function vendorSource(url) {
  const v = VENDOR.find((x) => url.startsWith(x.url));
  return v ? path.join(ROOT, v.dir, url.slice(v.url.length)) : null;
}
const inWorker = new Set();   // module URLs reached from a worker entry
function resolveSpec(spec, fromUrl) {
  if (/^[a-z]+:/i.test(spec)) fail(`${fromUrl} imports an absolute URL (${spec}); the CSP only allows self`);
  if (spec.startsWith('/')) return spec;
  if (spec.startsWith('./') || spec.startsWith('../')) return new URL(spec, `http://x${fromUrl}`).pathname;
  if (inWorker.has(fromUrl)) fail(`${fromUrl} runs in a worker and imports "${spec}": workers do not see the import map, use a relative path`);
  if (importMap[spec]) return importMap[spec];
  const prefix = Object.keys(importMap).filter((k) => k.endsWith('/') && spec.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  if (prefix) return importMap[prefix] + spec.slice(prefix.length);
  return fail(`${fromUrl} imports "${spec}", which is not in the import map of index.html`);
}
const seen = new Set();
const queue = [...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)].map((m) => m[1]);
if (!queue.length) fail('index.html has no module script');
for (const url of Object.values(importMap)) if (!url.endsWith('/')) queue.push(url);
while (queue.length) {
  const url = queue.shift();
  if (seen.has(url)) continue;
  seen.add(url);
  const dst = distPath(url);
  const src = vendorSource(url);
  if (src) {
    if (!fs.existsSync(src)) fail(`${url}: ${rel(src)} does not exist (run npm install)`);
    if (!fs.existsSync(dst)) copy(src, dst);
  }
  if (!fs.existsSync(dst)) fail(`${url} is imported but missing from dist/`);
  if (!/\.m?js$/.test(url)) continue;
  const code = fs.readFileSync(dst, 'utf8');
  for (const spec of specifiers(code)) {
    const dep = resolveSpec(spec, url);
    if (inWorker.has(url)) inWorker.add(dep);
    queue.push(dep);
  }
  for (const spec of workerEntries(code)) {
    if (!spec.startsWith('./') && !spec.startsWith('../')) fail(`${url} starts a worker from "${spec}"; use a relative path`);
    const entry = new URL(spec, `http://x${url}`).pathname;
    inWorker.add(entry);
    queue.push(entry);
  }
}

// 4. _headers (Cloudflare Pages): later matching rules add to earlier ones; duplicates are joined.
const hash = (s) => `'sha256-${crypto.createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const csp = [
  "default-src 'self'",
  `script-src 'self' ${inline.map(hash).join(' ')}`.trim(),
  "style-src 'self' 'unsafe-inline'",          // the HUD builds markup with style="" attributes
  "img-src 'self' data: blob:",
  // the relays of site-config.js, and the AI helper on this computer (client/ai-link.js); no blanket wss:
  `connect-src 'self' ${relayOrigins.join(' ')}${relayOrigins.length ? ' ' : ''}ws://127.0.0.1:* ws://localhost:*`,
  "worker-src 'self'",                          // the host worker is a same-origin file
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
const headers = `# generated by scripts/build-site.mjs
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
fs.writeFileSync(path.join(OUT, '_headers'), headers);

// 5. no WebRTC: the peer connection's name must not appear in any file of dist/ (third-party files,
// the guard and _headers included)
for (const f of listFiles(OUT)) {
  if (WEBRTC_NAME.test(fs.readFileSync(f, 'latin1'))) fail(`${rel(f)} names WebRTC's peer connection: WebRTC must not be used (docs/DESIGN.md "The network")`);
}

const n = listFiles(OUT).length;
console.log(`build-site: ${n} files in ${rel(OUT) || '.'} (${seen.size} modules checked, ${inline.length} inline script hash, relays: ${relays.own.length} own, ${relays.reserve.length} reserve, no WebRTC)`);
