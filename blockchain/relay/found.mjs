// Founds a World that people share, once (blockchain/CONTRACT.md, "Row 12c5b"): writes FILE, which the relay is started with and the page's build carries, and gives a relay the World's first copy, which only its founder can bring.
//
//   node blockchain/relay/found.mjs --out FILE (--key FILE | --new-key FILE) [--relay URL] [--build test|rich]     a new World; with --relay it also brings the first copy
//   node blockchain/relay/found.mjs --world FILE --key FILE --relay URL                                             the first copy of a World founded before
//   node blockchain/relay/found.mjs --world FILE --module OUT.js                                                    the genesis as the module the relay on Cloudflare imports (genesis.js)
//     --out, --world  {build, founder, genesis, seed, t0} (tab/pin.js): nothing in it is secret. A file that is there already is not written over
//     --key           the founder's key, as fill.mjs reads it: 64 hex digits, or JSON with them as `seed`; only its owner may be able to read it. It is never printed, nor sent
//     --new-key       a new key, written there, for its owner alone (mode 600). KEEP IT: only it can fill a relay that has lost everything (fill.mjs)
//     --relay         ws://127.0.0.1:7787, wss://.../relay
// THE FIRST COPY is of block 60. The World's seconds are counted from two minutes before it was founded, so the founder can write those sixty blocks at once, a second each by the World's own count; it signs the copy, waits until the relay holds it, and ends. It keeps
// nothing and holds no land: from there on whoever comes first writes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { genesisHash } from '../src/chain.js';
import { ed25519 } from '../src/crypto.js';
import { KEEPERS } from '../src/limits.js';
import { Node } from '../src/node.js';
import { genesisIn, worldData } from '../tab/data.mjs';
import { BUILDS, begins } from '../tab/pin.js';
import { connected } from './client.js';
import { codec } from './codec-node.js';
import { keyIn } from './fill.mjs';

/** Ms before its founding from which a World's seconds are counted. */
const BEFORE = 2 * KEEPERS.point * 1000;
const hex = (n) => Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(n))).toString('hex'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A key in a new file, for its owner alone. */
export async function newKey(file, crypto = ed25519) { const seed = hex(32); fs.writeFileSync(file, seed + '\n', { flag: 'wx', mode: 0o600 }); return crypto.signer(seed); }
/** The pin of a World that begins now. */
export function founding({ build = 'game', data = worldData(build), founder, now = Date.now(), seed = hex(32) }) { const t0 = now - BEFORE, { genesis } = begins({ data, founder, seed, t0 }); return { pin: { build, founder, genesis: genesisHash(genesis), seed, t0 }, genesis }; }
/** The World's first blocks, written by its founder up to the first point: a node that holds them. */
export async function begun({ clock = () => Date.now(), crypto = ed25519, genesis, signer }) {
  const node = await Node.create({ clock, crypto, genesis, signer }), room = Math.floor((clock() - node.params.t0) / 1000);
  if (signer.pub !== node.params.author) throw new Error('the key is not that of this World\'s founder');
  if (room < KEEPERS.point) throw new Error('the World is too young: its first copy is of its second ' + KEEPERS.point + ', and it is in second ' + room);
  while (node.head.height < KEEPERS.point) { const r = await node.author({ at: node.head.height + 1 }); if (!r.ok) throw new Error('block ' + (node.head.height + 1) + ' cannot be written: ' + r.why); }
  await node.mark(KEEPERS.point); return node;
}
/** Brings the first copy to the shelf `shelf(node)` of a relay (client.js) that holds none: {height, had: it held one already}. */
export async function firstCopy({ node, shelf }) {
  const now = await shelf.read(); if (now.line.length > 0) return { had: true, height: now.line[0].height };
  const r = await shelf.put(await node.copy(KEEPERS.point)); if (!(r.line?.length > 0)) throw new Error('the relay did not take the first copy: ' + (r.why ?? 'it says nothing'));
  return { had: false, height: r.line[0].height };
}
/** The same over a WebSocket, tried again while the relay is not there yet. */
export async function bring({ genesis, signer, tries = 120, url }) {
  const node = await begun({ genesis, signer }), link = connected({ codec, node: () => node, signer, slowest: 1000, url });
  try { for (let k = 0; ; k++) { try { return await firstCopy({ node, shelf: link.shelf }); } catch (e) { if (k >= tries || !/connected|answer/.test(e.message)) throw e; await sleep(250); } } } finally { link.close(); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const of = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; }, out = of('--out'), world = of('--world'), key = of('--key'), fresh = of('--new-key'), url = of('--relay'), module = of('--module'), build = of('--build') ?? 'game';
  const use = 'found: --out FILE (--key FILE | --new-key FILE) [--relay URL], or --world FILE (--key FILE --relay URL | --module OUT.js)'; let code = 1;
  const fine = BUILDS.includes(build) && (out === undefined) !== (world === undefined) && (out !== undefined ? (key === undefined) !== (fresh === undefined) && module === undefined : fresh === undefined && (module !== undefined || (key !== undefined && url !== undefined)));
  if (!fine) { console.error(use); process.exit(2); }
  try {
    if (out !== undefined && fs.existsSync(out)) throw new Error('there is a World in ' + out + ' already: a World is founded once');
    if (module !== undefined) { const g = genesisIn(world); fs.writeFileSync(module, '// written by blockchain/relay/found.mjs from ' + path.basename(world) + '\nexport const GENESIS = ' + JSON.stringify(g) + ';\n'); console.log('The genesis of the World ' + genesisHash(g).slice(0, 12) + ' is in ' + module + '.'); }
    const signer = key !== undefined ? await keyIn(key) : fresh !== undefined ? await newKey(fresh) : null; let genesis = null;
    if (out !== undefined) { const f = founding({ build, founder: signer.pub }); ({ genesis } = f); fs.writeFileSync(out, JSON.stringify(f.pin, null, 2) + '\n', { flag: 'wx' }); console.log('The World ' + f.pin.genesis.slice(0, 12) + ' is founded: ' + out + '. The key of its founder is in ' + (key ?? fresh) + ': keep it, and show it to nobody.'); }
    if (url !== undefined) { genesis ??= genesisIn(world); const r = await bring({ genesis, signer, url }); console.log(r.had ? 'The relay holds the World already: its last copy is of block ' + r.height + '.' : 'The relay holds the first copy, of block ' + r.height + ': the World is open.'); }
    code = 0;
  } catch (e) { console.error('found: ' + e.message); }
  process.exit(code);
}
