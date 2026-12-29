// Builds the page of the game on a World of the chain that one tab keeps (blockchain/CONTRACT.md, "Row 12c4"; blockchain/README.md, "The World in a tab").
//   node blockchain/tab/build.mjs --out DIR [--serve [--port N]] [--test [--rich]]
//   node blockchain/tab/build.mjs --out DIR --shared FILE [--test]                       the page of the one World that FILE names (relay/found.mjs), which several people share
//   node blockchain/tab/build.mjs --out DIR --shared --serve [--port N] [--test [--rich]]   to try one here (blockchain/README.md, "To try it")
// It runs the site's build as it is (scripts/build-site.mjs --out DIR) and adds to it, under DIR/world/: the chain's modules that the World in the tab reaches, each where it lies beside the others here, and world.json with the
// programs' texts, the game's numbers and the charter. Then it writes that build's site-config.js again, with mode 'chain' and where the module and the texts are. The headers stay those of the site: no eval, no new host.
// --serve: serves it (scripts/serve-site.mjs) on 127.0.0.1, port 4174 unless --port says another. The published site is npm run build:site and holds nothing of this.
// --shared FILE: the page carries that World's pin, and what these programs give has to be that World, else nothing is built. It finds the others at /relay on the site's own origin alone: no public relay is in its configuration.
// --shared --serve: everything is in DIR: world.json, a World founded for this (once: when it is there already it goes on), founder.key, its founder's key, shelf/, what the relay keeps, and site/, the page. Serves the page and /relay on one port (tab/serve.mjs).
//   Two profiles of a browser at that address play together. With --test the stamps of keys without a land cost next to nothing.
// --test: a build for tests, never to be shown to a player: a land opens at every block, and neighbours can be put beside the player (neighbours.js). --rich: each land begins with goods for a town and the room for them.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { genesisIn, worldData } from './data.mjs';
import { isPin } from './pin.js';

const CHAIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), ROOT = path.dirname(CHAIN), args = process.argv.slice(2);
const fail = (text) => { console.error('build of the World in a tab: ' + text); process.exit(1); }, flag = (name) => args.includes(name), given = (name, other) => (flag(name) ? args[args.indexOf(name) + 1] : other);
const out = given('--out'), test = flag('--test'), port = Number(given('--port', 4174)); if (!out || out.startsWith('--')) fail('--out DIR is needed'); if (flag('--rich') && !test) fail('--rich is for a build with --test'); if (!Number.isInteger(port) || port < 0 || port > 65535) fail('--port is a number');
// a World to try is founded before its page is built
const shared = flag('--shared'), named = shared && given('--shared') !== undefined && !given('--shared').startsWith('--') ? path.resolve(given('--shared')) : null, tried = shared && named === null; if (tried && !flag('--serve')) fail('--shared needs the FILE of a World (blockchain/relay/found.mjs), or --serve to try one here'); if (named !== null && flag('--serve')) fail('--shared FILE makes the page alone: a World to try here is --shared --serve');
const OUT = tried ? path.join(path.resolve(out), 'site') : path.resolve(out), WORLD = path.join(OUT, 'world'); if (OUT === ROOT || CHAIN.startsWith(OUT + path.sep) || ROOT.startsWith(OUT + path.sep)) fail('--out is a folder of its own'); if (OUT.startsWith(ROOT + path.sep) && !(OUT + path.sep).startsWith(path.join(ROOT, 'dist') + path.sep)) fail('--out is emptied first: inside the repository it is dist/ or a folder in it');

const FILE = tried ? path.join(path.dirname(OUT), 'world.json') : named, KEY = path.join(path.dirname(OUT), 'founder.key'), STAMP = { bits: 8 }; let pin = null, genesis = null;
if (tried && !fs.existsSync(FILE)) {
  const { founding, newKey } = await import('../relay/found.mjs'), { keyIn } = await import('../relay/fill.mjs'); fs.mkdirSync(path.dirname(OUT), { recursive: true }); const signer = fs.existsSync(KEY) ? await keyIn(KEY) : await newKey(KEY);
  fs.writeFileSync(FILE, JSON.stringify(founding({ build: flag('--rich') ? 'rich' : test ? 'test' : 'game', founder: signer.pub }).pin, null, 2) + '\n', { flag: 'wx' });
}
if (shared) {
  try { pin = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (!isPin(pin)) throw new Error('is not what relay/found.mjs writes'); genesis = genesisIn(FILE); } catch (e) { fail(FILE + ': ' + e.message); }
  if ((pin.build !== 'game') !== test || (pin.build === 'rich') !== flag('--rich') && tried) fail(`the World in ${FILE} was founded ${pin.build === 'game' ? 'for players: build its page without --test' : `for tests (${pin.build}): build its page with --test${tried && pin.build === 'rich' ? ' --rich' : ''}`}${tried ? ', or give another --out' : ''}`);
}

// 1. the site, as it is
const site = spawnSync(process.execPath, [path.join(ROOT, 'scripts/build-site.mjs'), '--out', OUT], { stdio: ['ignore', 'inherit', 'inherit'] }); if (site.status !== 0) fail('the site was not built');
if (fs.existsSync(WORLD)) fail('the site has a folder world/ of its own');

// 2. the modules the World in the tab reaches, each found and nothing from outside this folder (what is only told in a comment is no import)
const entry = `tab/${test && !shared ? 'neighbours' : 'world'}.js`, open = [entry], seen = new Set();
while (open.length > 0) {
  const name = open.pop(); if (seen.has(name)) continue; seen.add(name); const from = path.join(CHAIN, name); if (!fs.existsSync(from)) fail(name + ' is imported and not there'); const text = fs.readFileSync(from, 'utf8'), code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const m of code.matchAll(/(?:^|[;\s}])(?:import|export)\s*(?:[\w*${}\s,]*?\s*from\s*)?['"]([^'"\n]+)['"]|\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g)) {
    const spec = m[1] ?? m[2]; if (!/^\.\.?\//.test(spec)) fail(`${name} imports "${spec}": a browser's worker finds relative paths alone`);
    const to = path.relative(CHAIN, path.resolve(path.dirname(from), spec)).split(path.sep).join('/'); if (to.startsWith('..') || to.startsWith('test/')) fail(`${name} imports ${spec}, which is not of the chain`); open.push(to);
  }
  if (/\beval\s*\(|\bnew Function\b/.test(code)) fail(name + ' makes code from text, which the page\'s headers forbid');
  fs.mkdirSync(path.dirname(path.join(WORLD, name)), { recursive: true }); fs.writeFileSync(path.join(WORLD, name), text);
}

// 3. the programs' texts, the numbers and the charter, in one file
const { charter, lands, num, texts } = worldData(pin !== null ? pin.build : flag('--rich') ? 'rich' : test ? 'test' : 'game'); fs.writeFileSync(path.join(WORLD, 'world.json'), JSON.stringify({ charter, lands, num, texts }));

// 4. this build's configuration
const config = path.join(OUT, 'site-config.js'), { SITE } = await import(pathToFileURL(config).href); if (SITE.mode !== 'static') fail('the site\'s build is not a static one');
fs.writeFileSync(config, `// written by the build of the World in a tab: ${test ? 'A BUILD FOR TESTS, never to be shown to a player' : shared ? 'the page plays the one World that everybody shares' : 'the page plays a World that this browser alone keeps'}\nexport const SITE = ${JSON.stringify({ ...SITE, mode: 'chain', ...(shared ? { relays: { own: ['/relay'], reserve: [] } } : {}), ...(tried && test ? { relayWork: STAMP } : {}), world: { data: './world/world.json', module: './world/' + entry, ...(shared ? { shared: pin } : {}) } }, null, 2)};\n`);

// 5. what the site's build promises of every file holds of these too
const rtc = new RegExp(['RTC', 'Peer', 'Connection'].join(''), 'i'); for (const name of [...seen, 'world.json']) if (rtc.test(fs.readFileSync(path.join(WORLD, name), 'utf8'))) fail(name + ' names WebRTC\'s peer connection');
console.log(`the World ${shared ? pin.genesis.slice(0, 12) : 'in a tab'}: ${seen.size} modules and world.json in ${path.relative(process.cwd(), WORLD) || WORLD}${test ? ' (a build for tests)' : ''}`);

if (tried) {
  const [{ serveShared }, { FileStore }, { bring }, { keyIn }, { noted }] = await Promise.all([import('./serve.mjs'), import('../relay/files.js'), import('../relay/found.mjs'), import('../relay/fill.mjs'), import('../relay/node-relay.mjs')]);
  let s; try { s = await serveShared({ dir: OUT, genesis, note: noted((text) => console.log(text)), port, storage: new FileStore(path.join(path.dirname(OUT), 'shelf')), ...(test ? STAMP : {}) }); } catch (e) { fail(e.message); }
  if (s.relay.desk.info.line.length === 0 && fs.existsSync(KEY)) await bring({ genesis, signer: await keyIn(KEY), url: s.ws });
  console.log(`To play: ${s.url} in two profiles of the browser (Ctrl+C ends it; what was played stays in ${path.relative(process.cwd(), path.dirname(OUT)) || '.'})`); const end = () => s.close().then(() => process.exit(0)); process.on('SIGINT', end); process.on('SIGTERM', end);
} else if (flag('--serve')) {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts/serve-site.mjs'), '--dir', OUT, '--port', String(port)], { stdio: ['ignore', 'inherit', 'inherit'] }), end = () => child.kill();
  process.on('SIGINT', end); process.on('SIGTERM', end); process.on('exit', end); child.on('exit', (code) => process.exit(code ?? 0));
}
