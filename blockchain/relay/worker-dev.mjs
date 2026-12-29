// The chain's relay as it runs on Cloudflare (worker.js), on this computer alone (blockchain/README.md, "The World's relay"): `wrangler dev --local`, as cloud/dev.mjs starts it. Nothing is published.
//   node blockchain/relay/worker-dev.mjs --genesis FILE [--port 8788] [--state FOLDER]     FILE: found.mjs's; FOLDER: where what it keeps stays when it stops (without it: nowhere)
//   const relay = await startWorkerRelay({genesis, port, state})     relay.url: ws://127.0.0.1:PORT/relay; await relay.close()
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startCloudDev } from '../../cloud/dev.mjs';
import { genesisHash } from '../src/chain.js';
import { genesisIn } from '../tab/data.mjs';

export async function startWorkerRelay({ genesis, port = 0, state }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-chain-worker-')), file = path.join(tmp, 'genesis.mjs'); fs.writeFileSync(file, 'export const GENESIS = ' + JSON.stringify(genesis) + ';\n');
  const end = () => fs.rmSync(tmp, { force: true, recursive: true });
  try { const dev = await startCloudDev({ port, worker: { alias: { 'erafaber-chain-genesis': file }, config: fileURLToPath(new URL('./wrangler.jsonc', import.meta.url)), ...(state === undefined ? {} : { state: path.resolve(state) }) } }); return { ...dev, close: async () => { await dev.close(); end(); }, url: dev.url.replace(/^http/, 'ws').replace(/\/$/, '') + '/relay' }; } catch (e) { end(); throw e; }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const of = (name, other) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : other; }, file = of('--genesis'); if (file === undefined) { console.error('worker-dev: --genesis FILE [--port 8788] [--state FOLDER]'); process.exit(2); }
  try { const genesis = genesisIn(file), relay = await startWorkerRelay({ genesis, port: Number(of('--port', 8788)), state: of('--state') }), stop = () => relay.close().then(() => process.exit(0)); console.log('The World ' + genesisHash(genesis).slice(0, 12) + ' at ' + relay.url); process.on('SIGINT', stop); process.on('SIGTERM', stop); } catch (e) { console.error('worker-dev: ' + e.message); process.exit(1); }
}
