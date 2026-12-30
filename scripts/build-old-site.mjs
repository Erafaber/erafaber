// Builds the OLD game's static site (scripts/build-site.mjs --old), for the scenarios and tests that play it, until it goes: client/ (at the root), net/, sim/, the browser dependencies
// under vendor/, site-config.js (mode 'static': the page hosts its world in a worker instead of
// looking for a game server, see client/site.js) and _headers. No bundler. dist/ is the assets
// directory of the project on Cloudflare Workers (cloud/wrangler.old.jsonc): Workers static assets
// apply _headers to every file they serve (at most 100 rules, lines of at most 2000 characters:
// checked here) and never serve _headers itself; scripts/serve-site.mjs does the same locally.
// Deterministic: same inputs, same bytes. Fails (exit 1) if a module the page or one of its
// workers loads is missing from dist/, or if the name of WebRTC's peer connection appears in any
// file of dist/ (docs/DESIGN.md "The network": WebRTC is never used; client/no-webrtc.js removes it).
//
// Relays (client/old-relays.js, NOTES.md "Relay link"): site-config.js gets `relays: {own, reserve}`
// and the CSP's connect-src lists exactly their hosts (plus the AI helper's loopback ports).
// own: the project's relay function, by default the path "/relay" on the site's own origin
// (OWN_RELAY_PATH = cloud/relay-config.js RELAY_PATH; the page resolves it to ws(s)://<its host>/relay, and
// connect-src 'self' covers it, so it adds no host), then reserve: public relays
// (DEFAULT_RELAYS.reserve in client/old-relays.js). Override with --own-relay URL / --reserve-relay URL
// (repeatable; --reserve-relay replaces the default list) or ERAFABER_OWN_RELAYS /
// ERAFABER_RESERVE_RELAYS (comma lists); --no-own-relay (or ERAFABER_OWN_RELAYS=none) for a site with
// the reserve only. wss:// URLs only, ws:// only to a loopback address, or a path on the site's own
// origin ("/relay").
// The pin of the World's block 1 (SITE.worldBlock1, null until the World is founded) is copied too.
// The World's open rooms (SITE.relayOpenRooms in client/site-config.js: room names, "{genesis}" for
// the World's genesis id) are copied into site-config.js too: the relay function reads them there.
// The proof of work of open rooms (net/relay-work.js; NOTES.md "Proof of work"): site-config.js gets
// `relayWork: {bits}`, the fixed difficulty, the same for every tab (WORK.BITS unless --work-bits N or
// ERAFABER_WORK_BITS say otherwise); the page reads it with siteWork(SITE).
// Founding (delivery one-world; NOTES.md "One World on the site"): with no pin the page never founds the
// World by itself; it offers "found the World" only when site-config.js says `worldFounding: true`.
// --dev-founding (or ERAFABER_DEV_FOUNDING=1) writes that: a DEV or TEST site, never to publish (the
// build says so). Such a build also leaves out the public reserve relays unless --reserve-relay (or
// ERAFABER_RESERVE_RELAYS) names relays, so a World founded for development never reaches the public
// relays, where other tabs of the site's genesis would meet it. A production build writes `worldFounding: false`.
//   node scripts/build-site.mjs --old [--out dir] [--own-relay wss://... | --no-own-relay] [--reserve-relay wss://...] [--work-bits 21] [--dev-founding]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, checkFiles, copy, headersFile, listFiles, rel, vendorSource, walkPage } from './site-graph.mjs';

const outArg = process.argv.indexOf('--out');
const OUT = path.resolve(outArg > 0 ? process.argv[outArg + 1] : path.join(ROOT, 'dist'));

const fail = (msg) => { console.error(`build-site: ${msg}`); process.exit(1); };
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 1. client/ at the root, net/ and sim/ next to it
for (const d of ['client', 'net', 'sim']) {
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
// the pin of the World's block 1: copied as it is into a production build. A DEV/TEST site (--dev-founding)
// gets none: it is a World of its own, founded by a tab, never the published World.
const sourceBlock1 = SOURCE_SITE.worldBlock1 ?? null;
if (sourceBlock1 !== null && !(typeof sourceBlock1 === 'string' && /^[0-9a-f]{64}$/.test(sourceBlock1))) fail('client/site-config.js: worldBlock1 is the hash of block 1 (64 hex) or null');
// the relays: own first, then the public reserve
const { DEFAULT_RELAYS } = await import(new URL('../client/old-relays.js', import.meta.url).href);
const argList = (name) => process.argv.flatMap((a, i) => (a === name && process.argv[i + 1] ? [process.argv[i + 1]] : []));
const envList = (name) => (process.env[name] || '').split(',').map((x) => x.trim()).filter(Boolean);
const pick = (cli, env, dflt) => (cli.length ? cli : env.length ? env : dflt);
// the project's relay function on the site's own origin: cloud/relay-config.js RELAY_PATH (written out
// here: the build needs nothing outside client/, net/, sim/ and scripts/; test/cloud-config.test.js and test/real/cloud.test.js check they agree)
const OWN_RELAY_PATH = '/relay';
// --no-own-relay (or ERAFABER_OWN_RELAYS=none): a site with the reserve only (tests of the reserve)
const noOwn = process.argv.includes('--no-own-relay') || process.env.ERAFABER_OWN_RELAYS === 'none';
if (noOwn && argList('--own-relay').length) fail('--no-own-relay and --own-relay exclude each other');
// the dev/test switch: a tab may found the World (with no pin); the public reserve left out unless named
const devFounding = process.argv.includes('--dev-founding') || process.env.ERAFABER_DEV_FOUNDING === '1';
const worldBlock1 = devFounding ? null : sourceBlock1;
const relays = {
  own: noOwn ? [] : pick(argList('--own-relay'), envList('ERAFABER_OWN_RELAYS'), SOURCE_SITE.relays?.own || [OWN_RELAY_PATH]),
  reserve: pick(argList('--reserve-relay'), envList('ERAFABER_RESERVE_RELAYS'), devFounding ? [] : (SOURCE_SITE.relays?.reserve || DEFAULT_RELAYS.reserve)),
};
if (relays.own.length + relays.reserve.length === 0) fail('no relay at all: give --own-relay or --reserve-relay');
function relayOrigin(u) {
  // a path on the site's own origin: connect-src 'self' covers it (no host to add)
  if (u.startsWith('/')) {
    if (u.startsWith('//') || /[?#\s\\]/.test(u)) fail(`relay ${u}: a path on this site's origin, without query or fragment`);
    return null;
  }
  let url;
  try { url = new URL(u); } catch { return fail(`bad relay URL ${u}`); }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && loopback)) fail(`relay ${u}: wss:// only (ws:// only to a loopback address)`);
  if (url.username || url.password || url.search || url.hash) fail(`relay ${u}: no credentials, query or fragment`);
  return `${url.protocol}//${url.host}`;
}
const relayOrigins = [...new Set([...relays.own, ...relays.reserve].map(relayOrigin).filter(Boolean))];
// the World's open rooms, for the relay function (room names; "{genesis}" = the World's genesis id)
const openRooms = SOURCE_SITE.relayOpenRooms ?? [];
if (!Array.isArray(openRooms) || !openRooms.every((n) => typeof n === 'string' && n.length > 0 && n.length <= 512)) fail('client/site-config.js: relayOpenRooms must be a list of room names');
// the proof of work of open rooms
const { WORK } = await import(new URL('../net/relay-work.js', import.meta.url).href);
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
  worldBlock1: ${JSON.stringify(worldBlock1)},
  worldFounding: ${devFounding ? 'true,   // a DEV/TEST site (--dev-founding): a tab may found the World; never publish this build' : 'false,'}
  relays: ${JSON.stringify(relays)},
  relayWork: ${JSON.stringify(relayWork)},
  relayOpenRooms: ${JSON.stringify(openRooms)},
};
`);
const indexPath = path.join(OUT, 'index.html');
if (!fs.existsSync(indexPath)) fail('client/index.html is missing');
const html = fs.readFileSync(indexPath, 'utf8');

// 2. the module graph from the page's module scripts, and from the old page's own module, which client/main.js loads by a name the walk does not see; vendor files are copied as they are reached
const distPath = (url) => path.join(OUT, decodeURIComponent(url.replace(/^\//, '')));
function place(url) {
  const dst = distPath(url), src = vendorSource(url);
  if (src && !fs.existsSync(dst)) copy(src, dst);
  if (!fs.existsSync(dst)) throw new Error(`${url} is imported but missing from dist/`);
  return dst;
}
const { inline, seen } = walkPage({ html, place, roots: [{ url: '/old-page.js' }] });

// 3. the headers, and what holds of every file
fs.writeFileSync(path.join(OUT, '_headers'), headersFile({ connect: relayOrigins, inline }));
checkFiles(OUT);

const n = listFiles(OUT).length;
console.log(`build-site: ${n} files in ${rel(OUT) || '.'} (${seen.size} modules checked, ${inline.length} inline script hash, relays: ${relays.own.join(' ') || 'no'} own, ${relays.reserve.length} reserve, no WebRTC)`);
if (devFounding) console.log('build-site: a DEV/TEST site (--dev-founding): a tab may found the World while block 1 is not pinned. Never publish this build.');
