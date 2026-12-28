// Builds the page of the game on a World of the chain that one tab keeps (blockchain/CONTRACT.md, "Row 12c4"; blockchain/README.md, "The World in a tab").
//   node blockchain/tab/build.mjs --out DIR [--serve [--port N]] [--test [--rich]]
// It runs the site's build as it is (scripts/build-site.mjs --out DIR) and adds to it, under DIR/world/: the chain's modules that the World in the tab reaches, each where it lies beside the others here, and world.json with the
// programs' texts, the game's numbers and the charter. Then it writes that build's site-config.js again, with mode 'chain' and where the module and the texts are. The headers stay those of the site: no eval, no new host.
// --serve: serves it (scripts/serve-site.mjs) on 127.0.0.1, port 4174 unless --port says another. The published site is npm run build:site and holds nothing of this.
// --test: a build for tests, never to be shown to a player: a land opens at every block, and neighbours can be put beside the player (neighbours.js). --rich: each land begins with goods for a town and the room for them.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LAND_NUMBERS } from '../game/lands-numbers.js';

const CHAIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), ROOT = path.dirname(CHAIN), args = process.argv.slice(2);
const fail = (text) => { console.error('build of the World in a tab: ' + text); process.exit(1); }, flag = (name) => args.includes(name), given = (name, other) => (flag(name) ? args[args.indexOf(name) + 1] : other);
const out = given('--out'), test = flag('--test'), port = Number(given('--port', 4174)); if (!out || out.startsWith('--')) fail('--out DIR is needed'); if (flag('--rich') && !test) fail('--rich is for a build with --test'); if (!Number.isInteger(port) || port < 0 || port > 65535) fail('--port is a number');
const OUT = path.resolve(out), WORLD = path.join(OUT, 'world'); if (OUT === ROOT || CHAIN.startsWith(OUT + path.sep) || ROOT.startsWith(OUT + path.sep)) fail('--out is a folder of its own'); if (OUT.startsWith(ROOT + path.sep) && !(OUT + path.sep).startsWith(path.join(ROOT, 'dist') + path.sep)) fail('--out is emptied first: inside the repository it is dist/ or a folder in it');

// 1. the site, as it is
const site = spawnSync(process.execPath, [path.join(ROOT, 'scripts/build-site.mjs'), '--out', OUT], { stdio: ['ignore', 'inherit', 'inherit'] }); if (site.status !== 0) fail('the site was not built');
if (fs.existsSync(WORLD)) fail('the site has a folder world/ of its own');

// 2. the modules the World in the tab reaches, each found and nothing from outside this folder (what is only told in a comment is no import)
const entry = `tab/${test ? 'neighbours' : 'world'}.js`, open = [entry], seen = new Set();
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
const read = (name) => fs.readFileSync(path.join(CHAIN, name), 'utf8'), texts = Object.fromEntries(['build', 'claims', 'land', 'market', 'plans', 'terrain', 'wild', 'works', 'world'].map((k) => [k, read(`game/${k}.era`)])), num = JSON.parse(read('game/numbers.json'));
const RICH = { brick: 60, coin: 40, fiber: 80, food: 150, glass: 40, gold: 30, iron: 60, plank: 200, rope: 40, stone: 300, wood: 900 }, lands = test ? { claim: { ...LAND_NUMBERS.claim, every: 1, ...(flag('--rich') ? { stock: RICH } : {}) } } : {};
if (flag('--rich')) num.store.base = 3000;
fs.writeFileSync(path.join(WORLD, 'world.json'), JSON.stringify({ charter: read('CHARTER.md'), lands, num, texts }));

// 4. this build's configuration
const config = path.join(OUT, 'site-config.js'), { SITE } = await import(pathToFileURL(config).href); if (SITE.mode !== 'static') fail('the site\'s build is not a static one');
fs.writeFileSync(config, `// written by the build of the World in a tab: ${test ? 'A BUILD FOR TESTS, never to be shown to a player' : 'the page plays a World that this browser alone keeps'}\nexport const SITE = ${JSON.stringify({ ...SITE, mode: 'chain', world: { data: './world/world.json', module: './world/' + entry } }, null, 2)};\n`);

// 5. what the site's build promises of every file holds of these too
const rtc = new RegExp(['RTC', 'Peer', 'Connection'].join(''), 'i'); for (const name of [...seen, 'world.json']) if (rtc.test(fs.readFileSync(path.join(WORLD, name), 'utf8'))) fail(name + ' names WebRTC\'s peer connection');
console.log(`the World in a tab: ${seen.size} modules and world.json in ${path.join(out, 'world')}${test ? ' (a build for tests)' : ''}`);

if (flag('--serve')) {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts/serve-site.mjs'), '--dir', OUT, '--port', String(port)], { stdio: ['ignore', 'inherit', 'inherit'] }), end = () => child.kill();
  process.on('SIGINT', end); process.on('SIGTERM', end); process.on('exit', end); child.on('exit', (code) => process.exit(code ?? 0));
}
