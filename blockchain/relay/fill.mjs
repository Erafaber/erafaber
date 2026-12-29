// A lost shelf filled again, by the maintainer alone (blockchain/CONTRACT.md, "Row 12c5a"): makes the statement that names a copy of the World, signs it with the key of the genesis's author, and gives the relay the copy.
//
//   node blockchain/relay/fill.mjs --relay URL --genesis FILE --key FILE (--copy FILE | --storage FOLDER)
//     --relay     where the relay is: ws://127.0.0.1:7787, wss://.../relay
//     --genesis   the World: the FILE of found.mjs, or its whole genesis, JSON
//     --key       the file with the author's key: its seed, 64 hex digits, or JSON with that as `seed`. Only its owner may be able to read it. The key is never printed, nor sent
//     --copy      a copy, JSON: {block, state}
//     --storage   the folder of a Node relay's shelf (its last copy), or of a node (the last point it holds): files.js
// The statement names the World, the copy's height and hash, and the number the empty shelf has now: it is good once, there. A shelf that holds a copy takes none.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openToOthers } from '../agent/key.js';
import { canon, parseCanon } from '../src/canon.js';
import { chainParams, genesisHash } from '../src/chain.js';
import { ed25519 } from '../src/crypto.js';
import { KEEPERS } from '../src/limits.js';
import { Node } from '../src/node.js';
import { readCopy } from '../src/shelf.js';
import { SHELF } from './bounds.js';
import { connected } from './client.js';
import { codec } from './codec-node.js';
import { FileStore } from './files.js';
import { fillText } from './wire.js';

/** The key in a file, which others may not read. No message of an error says what the file holds. */
export async function keyIn(file, crypto = ed25519) {
  const st = fs.lstatSync(file); if (!st.isFile()) throw new Error('the key ' + file + ' is not a plain file');
  if (openToOthers(st)) throw new Error('the key ' + file + ' may be read by others: make it readable by you only (chmod 600 ' + file + ')');
  let seed = fs.readFileSync(file, 'utf8').trim(); if (seed.startsWith('{')) { try { ({ seed } = JSON.parse(seed)); } catch { seed = null; } }
  if (typeof seed !== 'string' || !/^[0-9a-f]{64}$/.test(seed)) throw new Error('the file ' + file + ' holds no key');
  return crypto.signer(seed);
}
/** A folder that is only read: what is written over it, or deleted, is so for this process alone. The node that keeps it may be running. */
class Read {
  #gone = new Set(); #new = new Map(); #store;
  constructor(store) { this.#store = store; }
  async get(name) { return this.#new.has(name) ? this.#new.get(name) : this.#gone.has(name) ? undefined : this.#store.get(name); }
  async put(name, value) { this.#new.set(name, value); }
  async delete(name) { this.#new.delete(name); this.#gone.add(name); }
  async list(prefix) { return [...new Set([...(await this.#store.list(prefix)).filter((x) => !this.#gone.has(x)), ...[...this.#new.keys()].filter((x) => x.startsWith(prefix))])].sort(); }
}
/** The copy a folder holds: {block, state}, or null. */
export async function copyIn(dir, genesis, crypto = ed25519) {
  const store = new FileStore(dir), text = await store.get('shelf'), x = text === undefined ? null : parseCanon(text);
  if (x !== null && x.chain !== genesisHash(genesis)) throw new Error('the folder ' + dir + ' holds the shelf of another World');
  if (x !== null && x.line?.length > 0) { const body = await store.get('copy/' + x.line[0].hash), t = body === undefined ? null : await codec.unpack(body, SHELF.copyChars); return t === null ? null : { block: t.slice(0, t.indexOf('\n')), state: t.slice(t.indexOf('\n') + 1) }; }
  const kept = await store.get('chain'), chain = kept === undefined ? null : parseCanon(kept); if (chain === null) return null;
  // a node that went over to another branch keeps its state at that moment, which is of no point: it is opened from the last point before it, and runs the blocks since
  const seen = new Read(store), points = (chain.points ?? []).filter((p) => p.height % KEEPERS.point === 0); if (points.length > 0) await seen.put('chain', canon({ ...chain, points }));
  const node = await Node.load({ crypto, genesis, storage: seen }); for (let h = node.head.height - (node.head.height % KEEPERS.point); h > 0; h -= KEEPERS.point) { const c = node.keeps(h) ? await node.copy(h) : null; if (c !== null) return { block: c.block, state: c.state }; }
  return null;
}
/** Gives the empty shelf `shelf` (client.js) this copy: {height, line, number}, or {why}. */
export async function fillShelf({ copy, crypto = ed25519, genesis, shelf, signer }) {
  const chain = genesisHash(genesis), params = chainParams(genesis); if (signer.pub !== params.author) return { why: 'the key is not that of the author of this genesis' };
  const c = await readCopy({ block: copy.block, marks: [], state: copy.state }, { chain, crypto, params }); if (!c.ok) return { why: 'the copy is not one of this World, whole: ' + c.why };
  const now = await shelf.read(); if (now.line.length > 0) return { why: 'the shelf is not empty: it holds block ' + now.line[0].height };
  const statement = { hash: c.hash, height: c.height, number: now.number }, r = await shelf.fill(statement, await signer.sign(fillText(chain, statement)), await codec.pack(copy.block + '\n' + copy.state));
  return r.why === undefined ? { height: c.height, line: r.line, number: r.number } : { why: 'the relay refused it: ' + r.why };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const of = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; }, url = of('--relay'), file = of('--genesis'), key = of('--key'), from = of('--copy'), dir = of('--storage');
  if ([url, file, key].includes(undefined) || (from === undefined) === (dir === undefined)) { console.error('fill: --relay URL --genesis FILE --key FILE (--copy FILE | --storage FOLDER)'); process.exit(2); }
  let link = null, code = 1;
  try {
    const { genesisIn } = await import('../tab/data.mjs'), genesis = genesisIn(file), signer = await keyIn(key), copy = dir === undefined ? JSON.parse(fs.readFileSync(from, 'utf8')) : await copyIn(dir, genesis);
    if (typeof copy?.block !== 'string' || typeof copy.state !== 'string') throw new Error('there is no copy of the World in ' + (dir ?? from));
    link = connected({ codec, node: () => ({ genesisHash: genesisHash(genesis) }), signer, slowest: 1000, url }); let r = null;
    for (let k = 0; k < 120 && r === null; k++) { try { r = await fillShelf({ copy, genesis, shelf: link.shelf, signer }); } catch (e) { if (k === 119 || !/connected|answer/.test(e.message)) throw e; await new Promise((x) => setTimeout(x, 250)); } }
    if (r.why === undefined) { console.log('The shelf holds block ' + r.height + ' of the World ' + genesisHash(genesis).slice(0, 12) + '; its number is ' + r.number + '.'); code = 0; } else console.error('fill: ' + r.why);
  } catch (e) { console.error('fill: ' + e.message); }
  link?.close(); process.exit(code);
}
