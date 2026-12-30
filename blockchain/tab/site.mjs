// The site of a World: the page, its workers, the World's own modules and texts, and nothing else (blockchain/CONTRACT.md, "Row 12c6b"). One code for the published site (scripts/build-site.mjs), the development host (scripts/dev-host.mjs) and the
// builds to try a World (build.mjs). No bundler: each file is copied from where it lies, as the page reaches it. The same inputs give the same bytes.
//   const { files, modules } = await buildSite({ out, pin, build, bits })      a folder of its own, emptied first; an error in plain words when it cannot be made
//     pin     the World that several people share (pin.js); without it the page keeps one of its own in the browser, of the numbers `build` ('game', 'test', 'rich')
//     bits    the work of a key without a land for each stamp: another than the relay's own only for a World to try, whose relay is given the same
// In the folder: client/ at the root, net/ beside it, world/ (this folder's modules each where it lies beside the others here, and world.json: the programs' texts, the numbers, the charter), vendor/, site-config.js, _headers. With a pin also
// genesis.js, the World's genesis, for the relay's Worker (cloud/wrangler.jsonc), and .assetsignore, which keeps it from the files that the Worker serves: the page makes its genesis itself.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORK } from '../../net/relay-work.js';
import { ROOT, checkFiles, copy, headersFile, listFiles, vendorSource, walkPage } from '../../scripts/site-graph.mjs';
import { worldData } from './data.mjs';
import { pinned } from './pin.js';

const CHAIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FOR_TESTS = 'A SITE FOR TESTS: NEVER TO BE PUBLISHED, nor shown to a player';

/** Why a folder may not be emptied for a build, or null. */
export function notAFolder(out) {
  if (out === ROOT || CHAIN.startsWith(out + path.sep) || ROOT.startsWith(out + path.sep)) return '--out is a folder of its own';
  const played = out.startsWith(path.join(ROOT, 'data') + path.sep) && path.basename(out) === 'site'; // (scripts/dev-host.mjs)
  if (out.startsWith(ROOT + path.sep) && !played && !(out + path.sep).startsWith(path.join(ROOT, 'dist') + path.sep)) return '--out is emptied first: inside the repository it is dist/ or a folder in it';
  return null;
}
/** The file of a URL of the site: vendor/ from node_modules, world/ from this folder (not its tests), net/, and client/ at the root. */
function sourceOf(url) {
  const name = decodeURIComponent(url).slice(1), [top, ...rest] = name.split('/');
  if (top === 'vendor') { const src = vendorSource(url); if (src === null) throw new Error(`${url} is no file of a library that the site uses`); return src; }
  if (top === 'world') { if (rest[0] === 'test') throw new Error(`${url} is a test's`); return path.join(CHAIN, ...rest); }
  return top === 'net' ? path.join(ROOT, 'net', ...rest) : path.join(ROOT, 'client', name);
}

export async function buildSite({ bits = WORK.BITS, build = 'game', out, pin = null }) {
  const no = notAFolder(out); if (no !== null) throw new Error(no); const kind = pin?.build ?? build, test = kind !== 'game', data = worldData(kind);
  const genesis = pin === null ? null : pinned(pin, data)?.genesis; if (genesis === undefined) throw new Error(`the programs of this folder are not those of the World ${String(pin.genesis).slice(0, 12)}: it was founded with another version of the game`);
  const entry = `world/tab/${test && pin === null ? 'neighbours' : 'world'}.js`, world = { data: './world/world.json', module: './' + entry, ...(pin === null ? {} : { shared: pin }) }, put = (name, text) => { const to = path.join(out, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); };
  fs.rmSync(out, { force: true, recursive: true }); fs.mkdirSync(out, { recursive: true });

  // 1. the configuration, in the place of client/site-config.js
  put('site-config.js', `// written by blockchain/tab/site.mjs: ${test ? FOR_TESTS : pin === null ? 'the page plays a World that this browser alone keeps' : 'the page plays the one World that everybody shares'}\nexport const SITE = ${JSON.stringify({ mode: 'chain', relays: { own: pin === null ? [] : ['/relay'], reserve: [] }, relayWork: { bits }, world }, null, 2)};\n`);

  // 2. what the page and its workers reach, each file copied when it is reached. The World's module is named in the configuration alone
  const html = fs.readFileSync(path.join(ROOT, 'client/index.html'), 'utf8'), at = (url) => path.join(out, decodeURIComponent(url).slice(1));
  const place = (url) => {
    const to = at(url); if (fs.existsSync(to)) return to; const from = sourceOf(url); if (!fs.existsSync(from) || !fs.statSync(from).isFile()) throw new Error(`${url} is imported and not there`);
    if (!url.startsWith('/vendor/') && /\.m?js$/.test(url) && /\beval\s*\(|\bnew Function\b/.test(fs.readFileSync(from, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''))) throw new Error(`${url} makes code from text, which the page's headers forbid`);
    copy(from, to); return to;
  };
  copy(path.join(ROOT, 'client/index.html'), path.join(out, 'index.html'));
  for (const [, url] of html.matchAll(/<link[^>]*\bhref="(\/[^"]+)"/g)) place(url);
  const { inline, seen } = walkPage({ html, place, roots: [{ url: '/' + entry, worker: true }] });

  // 3. the programs' texts, the numbers and the charter, in one file; the genesis, for the relay
  put('world/world.json', JSON.stringify({ charter: data.charter, lands: data.lands, num: data.num, texts: data.texts }));
  if (pin !== null) { put('genesis.js', `// written by blockchain/tab/site.mjs, for the relay (cloud/worker.js)${test ? ': ' + FOR_TESTS : ''}\nexport const GENESIS = ${JSON.stringify(genesis)};\n`); put('.assetsignore', 'genesis.js\n'); }

  // 4. the headers, which allow the page its own origin and the AI's helper on this computer alone; and what holds of every file
  put('_headers', headersFile({ inline, note: 'written by blockchain/tab/site.mjs' + (test ? ': ' + FOR_TESTS : '') })); checkFiles(out);
  return { files: listFiles(out).length, modules: seen.size, test };
}
