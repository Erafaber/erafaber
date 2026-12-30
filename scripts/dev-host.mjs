// npm start: the game on this computer. One World that goes on for as long as its folder is kept: founded the first time, and the same one, with every land in it, each time after that. Serves the page (blockchain/tab/site.mjs) and its relay, at
// /relay, on one port of 127.0.0.1. Two profiles of a browser at that address play together; the AI helper links with --dev-origins (helper/index.js).
//   npm start [-- --test [--rich]]
//     PORT       3000 when not given
//     DATA_DIR   the World's folder, data/world when not given (data/world-test, data/world-rich): world.json, which World it is; founder.key, its founder's key; shelf/, what the relay keeps; site/, the page, made again at each start
//     --test     a World to try things in: what a key without a land does for each message costs next to nothing, so whoever comes has a land sooner. --rich: each land begins with goods for a town
//   const host = await startDevHost({ dir, port, build, log })     host.url, host.port, host.pin, host.relay; await host.close(). An error in plain words when it cannot start
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FileStore } from '../blockchain/relay/files.js';
import { bring, founding, newKey } from '../blockchain/relay/found.mjs';
import { keyIn } from '../blockchain/relay/fill.mjs';
import { noted } from '../blockchain/relay/node-relay.mjs';
import { genesisIn } from '../blockchain/tab/data.mjs';
import { isPin } from '../blockchain/tab/pin.js';
import { serveShared } from '../blockchain/tab/serve.mjs';
import { buildSite } from '../blockchain/tab/site.mjs';
import { ROOT } from './site-graph.mjs';

/** The work of a key without a land for each stamp, in a World for tests. */
const EASY = 8;
const KIND = { game: '', rich: ' --test --rich', test: ' --test' };

/** The World of a folder: {genesis, pin, signer: its founder, or null when the key is not there}. build: what it is founded as when there is none. */
export async function worldIn(dir, build) {
  const file = path.join(dir, 'world.json'), key = path.join(dir, 'founder.key');
  // before anything is written: a folder of the repository that git does not ignore would hold the founder's key
  if (((dir + path.sep).startsWith(ROOT + path.sep) && !dir.startsWith(path.join(ROOT, 'data') + path.sep)) || (ROOT + path.sep).startsWith(dir + path.sep)) throw new Error(`a World is not kept in ${dir}: inside this repository only in a folder of data/. Give a folder of its own there, or one outside`);
  // (site/ is emptied at each start: one that was there before the World is somebody's)
  if (!fs.existsSync(file) && fs.existsSync(path.join(dir, 'site'))) throw new Error(`${path.join(dir, 'site')} is there and no World beside it: give a folder of its own`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(dir, { recursive: true }); const signer = fs.existsSync(key) ? await keyIn(key) : await newKey(key);
    fs.writeFileSync(file, JSON.stringify(founding({ build, founder: signer.pub }).pin, null, 2) + '\n', { flag: 'wx' });
  }
  let pin, genesis; try { pin = JSON.parse(fs.readFileSync(file, 'utf8')); if (!isPin(pin)) throw new Error('it is not what a World\'s founding writes'); genesis = genesisIn(file); } catch (e) { throw new Error(`the World in ${file} does not open: ${e.message}. It stays as it is; another folder begins another World`); }
  if (pin.build !== build) throw new Error(`the World in ${file} was founded ${pin.build === 'game' ? 'for players: start it without --test' : `for tests (${pin.build}): start it with${KIND[pin.build]}`}, or give another folder`);
  return { genesis, pin, signer: fs.existsSync(key) ? await keyIn(key) : null };
}

export async function startDevHost({ build = 'game', dir, log = console.log, port = 3000 }) {
  const { genesis, pin, signer } = await worldIn(dir, build), bits = build === 'game' ? {} : { bits: EASY }, site = path.join(dir, 'site');
  // the relay first: with the port and the folder it holds what another one must not have too, before the page is written again
  const host = await serveShared({ dir: site, genesis, make: () => buildSite({ ...bits, out: site, pin }), note: noted(log), port, storage: new FileStore(path.join(dir, 'shelf')), ...bits }).catch((e) => { throw new Error(e.code === 'EADDRINUSE' ? `port ${port} is taken by another program. Another one: PORT=${port + 1} npm start` : e.message); });
  try {
    if (host.relay.desk.info.line.length === 0) { if (signer === null) throw new Error(`the relay in ${path.join(dir, 'shelf')} holds no World yet, and ${path.join(dir, 'founder.key')}, the key that brings its first copy, is not there`); await bring({ genesis, signer, url: host.ws }); }
  } catch (e) { await host.close(); throw e; }
  return { ...host, pin, port: host.relay.port };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2), fail = (text) => { console.error('npm start: ' + text); process.exit(1); }; for (const a of args) if (!['--rich', '--test'].includes(a)) fail(`${a} is not known here: npm start [-- --test [--rich]], with PORT and DATA_DIR in the environment`);
  if (args.includes('--rich') && !args.includes('--test')) fail('--rich is for a World with --test'); const build = args.includes('--rich') ? 'rich' : args.includes('--test') ? 'test' : 'game', port = Number(process.env.PORT || 3000); if (!Number.isInteger(port) || port < 0 || port > 65535) fail('PORT is a number of a port');
  const dir = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data', build === 'game' ? 'world' : 'world-' + build));
  try {
    const known = fs.existsSync(path.join(dir, 'world.json')), host = await startDevHost({ build, dir, port }), stop = () => host.close().then(() => process.exit(0)); process.on('SIGINT', stop); process.on('SIGTERM', stop);
    console.log(`The World ${host.pin.genesis.slice(0, 12)} ${known ? 'goes on' : 'is founded'}${build === 'game' ? '' : ' (for tests)'}, in ${path.relative(process.cwd(), dir) || '.'}\nTo play: ${host.url} in Chrome, Edge, Brave or Opera; two profiles of the browser play together. Ctrl+C ends it, and the same command goes on with the same World. What was done in the last minute or so before a page was closed, a land just given too, may be lost if others play on before that player returns`);
  } catch (e) { fail(e.message); }
}
