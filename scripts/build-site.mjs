// Builds the static site into dist/: the page of the one World that everybody shares, and the genesis that the relay's Worker reads (cloud/wrangler.jsonc). What it holds and how: blockchain/tab/site.mjs. No bundler; the same inputs, the same bytes.
//   node scripts/build-site.mjs [--world FILE] [--out DIR]     FILE: the World's pin, cloud/world.json unless another is named. Without it no site is built: the World is founded first, once (cloud/README.md)
//   node scripts/build-site.mjs --world FILE --test --out DIR [--work-bits N]     the site of a World for tests, never to be published: such a World is refused without --test, and a World for players with it; and it goes nowhere into dist/, the folder that is published. --work-bits: for a relay that asks as little (scripts/dev-host.mjs --test); the Worker asks the full work, and people whose page stamps less do not hear each other there
//   node scripts/build-site.mjs --old [...]                     the old game's site, for the scenarios and tests that play it (scripts/build-old-site.mjs)
// Exit 1, and one line that says why, when it cannot be built: a file that is missing, a name of WebRTC, code made from text, a World of another version of the game.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, rel } from './site-graph.mjs';

const fail = (text) => { console.error('build-site: ' + text); process.exit(1); };
const args = process.argv.slice(2), given = (name, other) => { const i = args.indexOf(name); if (i < 0) return other; if (args[i + 1] === undefined || args[i + 1].startsWith('--')) fail(name + ' needs a value'); return args[i + 1]; };

async function site() {
  const [{ FOR_TESTS, buildSite }, { isPin }, { WORK }] = await Promise.all([import('../blockchain/tab/site.mjs'), import('../blockchain/tab/pin.js'), import('../net/relay-work.js')]);
  for (const a of args) if (a.startsWith('--') && !['--out', '--test', '--work-bits', '--world'].includes(a)) fail(`${a} is not known here (the old game's site: --old)`);
  const file = path.resolve(given('--world', path.join(ROOT, 'cloud/world.json'))), out = path.resolve(given('--out', path.join(ROOT, 'dist'))), test = args.includes('--test'), bits = Number(given('--work-bits', WORK.BITS));
  if (!fs.existsSync(file)) fail(args.includes('--world') ? `there is no ${file}`
    : 'no World is founded yet: cloud/world.json is not there, and a site is built for one World alone. The maintainer founds it, once, with a key kept outside this repository: node blockchain/relay/found.mjs --out cloud/world.json --new-key FILE (cloud/README.md). To play here now: npm start');
  let pin; try { pin = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { fail(`${file} cannot be read: ${e.message}`); }
  if (!isPin(pin)) fail(`${file} is not what blockchain/relay/found.mjs writes`);
  if (pin.build !== 'game' && !test) fail(`the World in ${file} was founded for tests (${pin.build}): it is never published. To build its site all the same, for tests: --test`);
  if (pin.build === 'game' && test) fail(`the World in ${file} was founded for players: build its site without --test`);
  if (test && (out + path.sep).startsWith(path.join(ROOT, 'dist') + path.sep)) fail('a site for tests is not built in dist/, the folder that is published: --out DIR, outside this repository');
  if (!Number.isInteger(bits) || bits < 1 || bits > 40) fail('--work-bits: an integer from 1 to 40'); if (bits !== WORK.BITS && !test) fail('--work-bits is for a site with --test: the relay asks every World for players the same');
  const { files, modules } = await buildSite({ bits, out, pin });
  console.log(`build-site: ${files} files in ${rel(out) || '.'}, ${modules} modules: ${test ? `the World ${pin.genesis.slice(0, 12)}, founded for tests. ${FOR_TESTS}` : `the site of the World ${pin.genesis.slice(0, 12)}, founded for players`}`);
}
try { await (args.includes('--old') ? import('./build-old-site.mjs') : site()); } catch (e) { fail(e.message); }
