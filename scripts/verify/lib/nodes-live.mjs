// The players of scenarios/world.mjs from outside: each a process (lib/nodes-page.mjs) that is started, asked, killed and started again on its folder.
import { fork } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from './check.mjs';

const PAGE = fileURLToPath(new URL('./nodes-page.mjs', import.meta.url)), ANSWER = 30000;
export const hex = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('hex');
/** Waits until fn() gives something: ms it took, or null after `most`. */
export async function until(fn, most, every = 60) { const from = Date.now(); for (;;) { if (await fn()) return Date.now() - from; if (Date.now() - from > most) return null; await sleep(every); } }

export class Players {
  all = []; #n = 0;
  constructor({ dir, pin, url }) { Object.assign(this, { dir, pin, url }); }
  /** Another player: his folder and address are his own. */
  one(name, { seed = hex(32) } = {}) { const i = this.#n++, p = new Player(this, { address: `10.0.0.${i + 1}`, dir: path.join(this.dir, name.toLowerCase()), name, seed }); this.all.push(p); return p; }
  get up() { return this.all.filter((p) => p.up); }
  close() { for (const p of this.all) p.kill(); }
}
export class Player {
  #asked = new Map(); #n = 0; child = null; pub = null; sent = []; #opened = 0; // sent: what became of the orders of its pages that are closed
  constructor(of, more) { this.of = of; Object.assign(this, more); }
  get up() { return this.child !== null; }
  /** The page is opened, on what its folder holds. */
  async open() {
    const { pin, url } = this.of, { address, dir, name, seed } = this, row = 4 * this.#opened++, child = fork(PAGE, [JSON.stringify({ address, dir, name, pin, row, seed, url })], { execArgv: [], stdio: ['ignore', 'pipe', 'pipe', 'ipc'] }); this.child = child; this.said = '';
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { this.said = (this.said + d).slice(-4000); });
    const ready = new Promise((done, fail) => { child.on('message', (m) => { if (m.ready) { this.pub = m.pub; done(); return; } this.#asked.get(m.id)?.(m); this.#asked.delete(m.id); }); child.once('exit', (code) => { if (this.child === child) this.child = null; for (const f of this.#asked.values()) f({ error: 'the process ended' }); this.#asked.clear(); fail(new Error(`${name}'s process ended (${code}): ${this.said.slice(-800)}`)); }); });
    await ready; return this;
  }
  async ask(op, x = {}) {
    if (this.child === null) throw new Error(`${this.name}: no process (${this.said.slice(-300)})`); const id = ++this.#n;
    const r = await new Promise((done) => { const t = setTimeout(() => done({ error: `no answer to ${op}` }), ANSWER); this.#asked.set(id, (m) => { clearTimeout(t); done(m); }); this.child.send({ id, op, ...x }, () => {}); });
    if (r.error) throw new Error(`${this.name}: ${r.error}`); delete r.id; return r;
  }
  state() { return this.ask('state'); }
  /** Orders without a pause no more; those under way have their answers. */
  async quiet() { await this.ask('pump', { on: false }); await until(async () => (await this.ask('sent')).waits === 0, 50000); await this.#keep(); }
  async #keep() { this.sent.push(...(await this.ask('sent', { all: true })).sent); }
  /** Killed in the midst of all: what it held in memory is gone. */
  async dies() { const n = this.sent.length; await this.#keep(); for (const s of this.sent.slice(n)) s.dead = s.ok === undefined; this.kill(); }
  kill() { const c = this.child; this.child = null; c?.kill('SIGKILL'); }
  async leave() { const r = await this.ask('leave'); this.child = null; return r; }
}
/** Are all of them live in one World: does each hear all the others, and have all the same block at a height all hold? */
export async function together(players) {
  const s = await Promise.all(players.map((p) => p.state())); if (!s.every((x) => x.phase === 'live' && x.away === '' && x.coming === '' && x.land !== null && x.others === players.length - 1)) return false;
  const last = await Promise.all(players.map(async (p) => (await p.ask('blocks', { after: Math.min(...s.map((x) => x.height)) - 1 })).blocks[0])); return last.every((b) => b !== undefined && b[1] === last[0][1]);
}
