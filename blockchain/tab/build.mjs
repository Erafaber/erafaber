// Builds the page of a World to try it (blockchain/README.md, "The World in a tab" and "Several people in one World"). The published site is `npm run build:site` and the game on one's own computer `npm start`: the same code (site.mjs, scripts/dev-host.mjs).
//   node blockchain/tab/build.mjs --out DIR [--serve [--port N]] [--test [--rich]]         the page of a World that one browser keeps alone
//   node blockchain/tab/build.mjs --out DIR --shared FILE [--test]                         the page of the one World that FILE names (relay/found.mjs), which several people share
//   node blockchain/tab/build.mjs --out DIR --shared --serve [--port N] [--test [--rich]]  founds one in DIR, once, and serves its page and its relay (scripts/dev-host.mjs says what is in DIR)
// --serve: on 127.0.0.1, port 4174 unless --port says another.
// --test: a build for tests, never to be shown to a player: a land opens at every block, and where one browser keeps the World alone neighbours can be put beside the player (neighbours.js). --rich: each land begins with goods for a town and the room for them.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from '../../scripts/site-graph.mjs';
import { isPin } from './pin.js';
import { buildSite, notAFolder } from './site.mjs';

const args = process.argv.slice(2), fail = (text) => { console.error('build of the World in a tab: ' + text); process.exit(1); }, flag = (name) => args.includes(name), given = (name, other) => (flag(name) ? args[args.indexOf(name) + 1] : other);
const to = given('--out'), test = flag('--test'), port = Number(given('--port', 4174)); if (!to || to.startsWith('--')) fail('--out DIR is needed'); if (flag('--rich') && !test) fail('--rich is for a build with --test'); if (!Number.isInteger(port) || port < 0 || port > 65535) fail('--port is a number');
const shared = flag('--shared'), named = shared && given('--shared') !== undefined && !given('--shared').startsWith('--') ? path.resolve(given('--shared')) : null, tried = shared && named === null; if (tried && !flag('--serve')) fail('--shared needs the FILE of a World (blockchain/relay/found.mjs), or --serve to try one here'); if (named !== null && flag('--serve')) fail('--shared FILE makes the page alone: a World to try here is --shared --serve');
const out = path.resolve(to), build = flag('--rich') ? 'rich' : test ? 'test' : 'game', no = notAFolder(tried ? path.join(out, 'site') : out); if (no !== null) fail(no); const ends = (end) => { process.on('SIGINT', end); process.on('SIGTERM', end); };

if (tried) {
  const { startDevHost } = await import('../../scripts/dev-host.mjs');
  try { const host = await startDevHost({ build, dir: out, port }); console.log(`To play: ${host.url} in two profiles of the browser (Ctrl+C ends it; what was played stays in ${path.relative(process.cwd(), out) || '.'})`); ends(() => host.close().then(() => process.exit(0))); } catch (e) { fail(e.message); }
} else {
  let pin = null;
  if (shared) {
    try { pin = JSON.parse(fs.readFileSync(named, 'utf8')); if (!isPin(pin)) throw new Error('is not what relay/found.mjs writes'); } catch (e) { fail(named + ': ' + e.message); }
    if ((pin.build !== 'game') !== test) fail(`the World in ${named} was founded ${pin.build === 'game' ? 'for players: build its page without --test' : `for tests (${pin.build}): build its page with --test`}`);
  }
  try { const { modules } = await buildSite({ build, out, pin }); console.log(`the World ${pin === null ? 'in a tab' : pin.genesis.slice(0, 12)}: ${modules} modules in ${path.relative(process.cwd(), out) || out}${test ? ' (a build for tests)' : ''}`); } catch (e) { fail(e.message); }
  if (flag('--serve')) { const child = spawn(process.execPath, [path.join(ROOT, 'scripts/serve-site.mjs'), '--dir', out, '--port', String(port)], { stdio: ['ignore', 'inherit', 'inherit'] }), end = () => child.kill(); ends(end); process.on('exit', end); child.on('exit', (code) => process.exit(code ?? 0)); }
}
