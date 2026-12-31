// What scenarios/chain-site.mjs asks of the site: its two hosts as they are started (the command behind `npm start`, and the Worker on Cloudflare's local engine), every file as a browser is given it, what must not be given, the builds that are refused, and a
// browser that was in the old World.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTestWorld } from '../../../cloud/dev.mjs';
import { command, files, serving } from './chain-world-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

// ---------------------------------------------------------------- the two hosts

/** scripts/dev-host.mjs with --test, which `npm start` runs, on a port and a folder of its own. start(): also again, on the same ones; stop(): as Ctrl+C. */
export function devHost(dir, port) {
  let on = null; const h = {
    dir, label: 'npm start', site: path.join(dir, 'site'), url: `http://127.0.0.1:${port}/`,
    async start() { const was = [process.env.PORT, process.env.DATA_DIR]; Object.assign(process.env, { DATA_DIR: dir, PORT: String(port) }); let s; try { s = serving(/To play:/, 'scripts/dev-host.mjs', '--test'); } finally { ['PORT', 'DATA_DIR'].forEach((k, i) => { if (was[i] === undefined) delete process.env[k]; else process.env[k] = was[i]; }); } on = await s; h.said = on.text(); },
    async stop() { const x = on; on = null; await x?.stop(); },
  };
  return h;
}
/** cloud/worker.js with the site that scripts/build-site.mjs made of a World for tests, by `wrangler dev --local`. */
export function workerHost(dir) {
  let on = null, port = 0; const h = { dir, label: 'Worker', site: path.join(dir, 'site'), url: null, async start() { on = await startTestWorld({ dir, port }); port = on.port; h.url = on.url + '/'; }, async stop() { const x = on; on = null; await x?.close(); } };
  return h;
}
export const pinOf = (h) => JSON.parse(fs.readFileSync(path.join(h.dir, 'world.json'), 'utf8'));

// ---------------------------------------------------------------- what they give

const KIND = { '.css': /^text\/css\b/, '.html': /^text\/html\b/, '.js': /^(text|application)\/javascript\b/, '.json': /^application\/json\b/ };
/** The rules of a _headers: [{at: matches a path, headers: [[name, value]]}]; every rule that matches counts, the values of one name joined. */
const rulesOf = (text) => { const out = []; for (const line of text.split('\n')) { if (line.trim() === '' || line.startsWith('#')) continue; if (line[0] === ' ') { const [, k, v] = /^\s+([^:]+):\s*(.*)$/.exec(line); out.at(-1).headers.push([k.toLowerCase(), v]); } else { const s = line.trim(); out.push({ at: s.endsWith('*') ? (p) => p.startsWith(s.slice(0, -1)) : (p) => p === s, headers: [] }); } } return out; };
/** The files that the host keeps for itself. */
const OWN = ['.assetsignore', '_headers', 'genesis.js'];
/** Every file of the site as a browser is given it. → {bad: what is not as it should be, kinds: files by extension, rules} */
export async function served(h) {
  const rules = rulesOf(fs.readFileSync(path.join(h.site, '_headers'), 'utf8')), bad = [], kinds = {};
  for (const f of files(h.site).filter((f) => !OWN.includes(f))) {
    const at = f === 'index.html' ? '/' : '/' + f, ext = path.extname(f), a = await fetch(new URL(at, h.url), { redirect: 'manual' }), body = Buffer.from(await a.arrayBuffer()), want = {};
    for (const r of rules) if (r.at(at)) for (const [k, v] of r.headers) want[k] = want[k] === undefined ? v : `${want[k]}, ${v}`;
    kinds[ext] = (kinds[ext] ?? 0) + 1; if (a.status !== 200) bad.push(`${at}: ${a.status}`); if (!body.equals(fs.readFileSync(path.join(h.site, f)))) bad.push(`${at}: other bytes`); if (!KIND[ext]?.test(a.headers.get('content-type') ?? '')) bad.push(`${at}: ${a.headers.get('content-type')}`);
    for (const [k, v] of Object.entries(want)) if (a.headers.get(k) !== v) bad.push(`${at}: ${k}: ${a.headers.get(k)}`);
  }
  return { bad, kinds, rules: rules.length };
}
/** The status of a path as it is written, dots and all. */
const raw = (url, at) => new Promise((done, fail) => { const { hostname, port } = new URL(url); http.get({ hostname, path: at, port }, (a) => { a.resume(); a.on('end', () => done(a.statusCode)); }).on('error', fail); });
/** Paths of `list` that are answered with anything but "not there": 404, or, of a way out of the folder, a refusal. */
export async function given(h, list) { const out = []; for (const at of list) { const code = await raw(h.url, at); if (code !== 404 && !(at.includes('..') && code >= 400 && code < 500)) out.push(`${at}: ${code}`); } return out; }
/** What a host has beside the site, or the old game's server answered. */
export const NOT_THERE = [...OWN.map((f) => '/' + f), '/founder.key', '/world.json', '/shelf/', '/state/', '/../founder.key', '/../world.json', '/%2e%2e/founder.key', '/api/health', '/mcp', '/package.json', '/cloud/worker.js', '/helper/index.js', '/world/test/tape.js'];
/** What the page may reach by its policy: {name: [sources]}. */
export const policyOf = async (h) => Object.fromEntries(((await fetch(h.url)).headers.get('content-security-policy') ?? '').split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));

// ---------------------------------------------------------------- the builds

const build = (...a) => command('scripts/build-site.mjs', ...a);
/** The site's build asked for what it must refuse, and for a World's site twice. dev: a host whose World is there. */
export async function builds(r, { dev, tmp }) {
  // a copy of what the build needs, in which no World is founded, for the repository has one some day
  const tree = path.join(tmp, 'tree'), none = path.join(tmp, 'none'), pin = path.join(dev.dir, 'world.json');
  for (const d of ['blockchain/game', 'blockchain/relay', 'blockchain/src', 'blockchain/tab', 'blockchain/CHARTER.md', 'client', 'net', 'scripts', 'package.json']) fs.cpSync(path.join(ROOT, d), path.join(tree, d), { filter: (s) => !['.wrangler', 'node_modules', 'verify'].includes(path.basename(s)) && !path.basename(s).startsWith('erafaber-identity'), recursive: true });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(tree, 'node_modules'), 'dir');
  const [no, test, one, two, full] = await Promise.all([command(path.join(tree, 'scripts/build-site.mjs'), '--out', none), build('--world', pin, '--out', path.join(tmp, 'refused')), build('--world', pin, '--test', '--work-bits', '8', '--out', path.join(tmp, 'one')), build('--world', pin, '--test', '--work-bits', '8', '--out', path.join(tmp, 'two')), build('--world', pin, '--test', '--out', path.join(tmp, 'full'))]);
  r.ok('the build without a founded World ends with exit 1, in one line that says so and names the command', no.code === 1 && /no World is founded yet/.test(no.text) && /node blockchain\/relay\/found\.mjs --out cloud\/world\.json --new-key/.test(no.text) && no.text.trim().split('\n').length === 1, no); r.equal('... and writes no site', fs.existsSync(none), false);
  r.ok('a World for tests without --test is refused: never published', test.code === 1 && /founded for tests/.test(test.text) && /never published/.test(test.text) && test.text.trim().split('\n').length === 1, test); r.equal('... and writes no site', fs.existsSync(path.join(tmp, 'refused')), false);
  r.ok('with --test it is built, and says that it is never to be published', [one, two, full].every((x) => x.code === 0 && /NEVER TO BE PUBLISHED/.test(x.text)), [one, two, full]);
  const same = (a, b) => { const [x, y] = [files(a), files(b)]; return [...new Set([...x, ...y])].filter((f) => !x.includes(f) || !y.includes(f) || !fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f)))); };
  r.equal('files that differ between two builds of one World', same(path.join(tmp, 'one'), path.join(tmp, 'two')), []); r.equal('files of what npm start serves that differ from build-site.mjs\'s', same(path.join(tmp, 'one'), dev.site), []); r.equal('files that the work asked for changes', same(path.join(tmp, 'one'), path.join(tmp, 'full')), ['site-config.js']);
}

// ---------------------------------------------------------------- a browser that was in the old World

/** Such a browser, recorded (it says itself how): `served`: files that the old site had and the new one has not; `databases`, `localStorage`. */
export const OLD = JSON.parse(fs.readFileSync(new URL('./old-world-browser.json', import.meta.url), 'utf8'));
/** In the page: puts all of it into this browser, at the page's address. A key that could not be taken out has another in its place. */
export const putOld = (page) => page.evaluate(async ({ databases, localStorage: flags }) => {
  const bytes = (hex) => Uint8Array.from(hex.match(/../g), (x) => parseInt(x, 16));
  const alive = async (v) => {
    if (Array.isArray(v)) return Promise.all(v.map(alive)); if (v === null || typeof v !== 'object') return v;
    if (v.$key) { const { algorithm, extractable, type, usages } = v.$key; if (v.pkcs8) return crypto.subtle.importKey('pkcs8', bytes(v.pkcs8), algorithm, extractable, usages); if (v.raw) return crypto.subtle.importKey('raw', bytes(v.raw), algorithm, extractable, usages); return (await crypto.subtle.generateKey(algorithm, extractable, ['sign', 'verify']))[type + 'Key']; }
    const out = {}; for (const [k, x] of Object.entries(v)) out[k] = await alive(x); return out;
  };
  for (const [name, { stores, version }] of Object.entries(databases)) {
    const all = {}; for (const [s, { records }] of Object.entries(stores)) all[s] = await Promise.all(records.map(async ([k, v]) => [k, await alive(v)]));   // (first: a transaction does not wait for a key)
    const db = await new Promise((done, fail) => { const q = indexedDB.open(name, version); q.onupgradeneeded = () => { for (const [s, { autoIncrement, keyPath }] of Object.entries(stores)) q.result.createObjectStore(s, { autoIncrement, keyPath }); }; q.onsuccess = () => done(q.result); q.onerror = () => fail(q.error); });
    await new Promise((done, fail) => { const t = db.transaction(Object.keys(all), 'readwrite'); t.oncomplete = done; t.onabort = () => fail(t.error); for (const [s, list] of Object.entries(all)) for (const [k, v] of list) stores[s].keyPath === null ? t.objectStore(s).put(v, k) : t.objectStore(s).put(v); }); db.close();
  }
  for (const [k, v] of Object.entries(flags)) localStorage.setItem(k, v);
}, OLD);
/** In the page: what this browser keeps: {databases: {name: {store: records}}, flags: localStorage}. Makes nothing. */
export const kept = (page) => page.evaluate(async () => {
  const databases = {}; for (const { name } of await indexedDB.databases()) databases[name] = await new Promise((done, fail) => { const q = indexedDB.open(name); q.onerror = () => fail(q.error); q.onsuccess = async () => { const db = q.result, out = {}; for (const s of db.objectStoreNames) out[s] = await new Promise((ok) => { const c = db.transaction(s).objectStore(s).count(); c.onsuccess = () => ok(c.result); c.onerror = () => ok(-1); }); db.close(); done(out); }; });
  return { databases, flags: { ...localStorage } };
});
