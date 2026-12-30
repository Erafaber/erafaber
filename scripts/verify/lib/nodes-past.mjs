// The World of scenarios/world.mjs before the scenario: two hours of it, written at once. Lea played alone and left after AWAY blocks; the World was kept at block FIRST; somebody else, Mo, took it from there an hour and a half later, claimed a land, and left it at block SAVED, some seconds after it was kept once more, at block LAST.
//   past({ dirs: {lea, mo}, now })   {copies: of FIRST to LAST, as the shelf takes them, founder: a signer, genesis, mo, lea: {plot, seed}, node: one that holds it all, pin}; what each page had saved is in the folders
import fs from 'node:fs';
import path from 'node:path';
import { genesisHash } from '../../../blockchain/src/chain.js';
import { connected } from '../../../blockchain/relay/client.js';
import { codec } from '../../../blockchain/relay/codec-node.js';
import { MemoryStorage, Node } from '../../../blockchain/src/node.js';
import { under } from '../../../blockchain/tab/store.js';
import { sleep } from './check.mjs';
import { Play, SEED, runs, seedOf } from './nodes-play.mjs';

export const AWAY = 100, FIRST = 120, LAST = 240, SAVED = 262, HOURS = 2;
const KEPT = [FIRST, 180, LAST]; // (kept once a minute, as a World is)
const PAUSE = 5400; // seconds in which nobody was there

/** A folder as the storage a page keeps its World in (blockchain/tab/store.js): what was written is there after the process is killed. */
export class Folder {
  constructor(dir) { this.dir = dir; fs.mkdirSync(dir, { recursive: true }); }
  #file(name) { return path.join(this.dir, encodeURIComponent(name)); }
  async get(name) { try { return fs.readFileSync(this.#file(name), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return undefined; throw e; } }
  async put(name, text) { const f = this.#file(name); fs.writeFileSync(f + '~', text); fs.renameSync(f + '~', f); }
  async delete(name) { fs.rmSync(this.#file(name), { force: true }); }
  async list(prefix) { return fs.readdirSync(this.dir).filter((n) => !n.endsWith('~')).map(decodeURIComponent).filter((n) => n.startsWith(prefix)).sort(); }
}
const saved = async (storage, dir, gh) => { const to = under(new Folder(dir), `shared/${gh}/node/`); for (const name of await storage.list('')) await to.put(name, await storage.get(name)); };

export async function past({ dirs, now }) {
  const t0 = now - HOURS * 3600000, P = await Play.begin({ build: 'test', names: ['Lea', 'Mo'], t0 }), [lea, mo] = P.people, claims = async (p) => { const a = await P.ask(p, { name: p.name, t: 'join' }); if (!a.ok) throw new Error(a.error); };
  mo.here = false; await claims(lea); while (P.height < AWAY) await P.block(); await saved(P.storage, dirs.lea, P.gh); lea.here = false;
  while (P.height < FIRST) await P.block(); const first = await P.node.copy(FIRST);
  // whoever comes takes the copy, and holds no block before it
  const storage = new MemoryStorage(), node = await Node.create({ genesis: P.genesis, signer: mo.who, storage }), c = await node.copyOf(first); if (!c.ok) throw new Error('the first copy is refused: ' + c.why); await node.takeCopy(c); await node.settle({ hash: c.hash, height: c.height });
  P.pause = PAUSE; mo.here = true; P.sits(mo); await claims(mo); while (P.height < SAVED) await P.block();
  const r = await runs(node, P.texts.slice(FIRST)); if (r.bad) throw new Error('the past is refused: ' + JSON.stringify(r.bad)); await saved(storage, dirs.mo, P.gh);
  return { copies: await Promise.all(KEPT.map((h) => P.node.copy(h))), founder: P.founder, genesis: P.genesis, lea: { plot: lea.seat.page.plot, seed: seedOf(0) }, mo: { plot: mo.seat.page.plot, seed: seedOf(1) }, node: P.node, pin: { build: 'test', founder: P.founder.pub, genesis: genesisHash(P.genesis), seed: SEED, t0 }, texts: P.texts };
}
/** The founder brings the copies to the relay at `url`: why each was not taken, '' when it was. */
export async function brings(W, url) {
  const link = connected({ codec, node: () => W.node, signer: W.founder, slowest: 1000, url }), said = [];
  try { for (let k = 0; ; k++) { try { await link.shelf.read(); break; } catch (e) { if (k >= 100) throw e; await sleep(100); } } for (const c of W.copies) { const r = await link.shelf.put(c); said.push(r.why ?? ''); } return said; } finally { link.close(); }
}
