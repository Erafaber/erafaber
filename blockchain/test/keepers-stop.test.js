// A computer that is stopped while something is under way (src/keeper.js, stop; blockchain/CONTRACT.md, "Row 12c2"), in simulated time (keepers-sim.js): whatever the driver was waiting for, of its node, its storage or the shelf, it stays
// stopped until start(), says and sends nothing more, and writes nothing but what was half written; and started again, at once or later, it lives in the World as any other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from '../src/node.js';
import { settled, told, world } from './keepers-sim.js';
import './shelf-sim.js';

const call = (entry = 'add') => ({ entry, input: '1', kind: 'call', program: 'chain.register' }), own = async (s) => { const out = {}; for (const n of await s.list('own/')) out[n] = await s.get(n); return JSON.stringify(out); };
/** A storage that says what it is asked before it does it. */
class Heard extends MemoryStorage { said = () => {}; async get(n) { this.said('get ' + n.split('/')[0]); return super.get(n); } async list(p) { this.said('list ' + p); return super.list(p); } async put(n, t) { this.said('put ' + n.split('/')[0]); return super.put(n, t); } async delete(n) { this.said('delete ' + n.split('/')[0]); return super.delete(n); } }
const NODE = ['author', 'block', 'checkOrder', 'copy', 'copyOf', 'goTo', 'hear', 'mark', 'receive', 'settle', 'signedBlock', 'submit', 'takeCopy', 'tryBranch', 'weigh'];

/** Land 1 of two, whose driver is stopped in the \`at\`-th call of \`what\` (a method of its node, 'step' of a branch it runs, or the storage's) once \`arm()\` was called. */
async function made(seed, what, at) {
  const S = await world(2, { every: 5000, ms: 95000, seed: 'stop ' + seed }), kept = S.leave(1).storage, storage = new Heard(); for (const n of await kept.list('')) await storage.put(n, await kept.get(n));
  const H = { S, armed: false, n: 0, sent: 0, stopped: null }, x = await S.join(1, { start: false, storage }); H.x = x;
  const hit = (name) => { if (!H.armed || name !== what || H.stopped !== null || ++H.n < at) return; x.keeper.stop(); H.stopped = { told: x.tells.length, when: S.now }; H.then?.(); };
  for (const m of NODE) { const f = x.node[m].bind(x.node); x.node[m] = (...a) => { const p = f(...a); hit(m); return m !== 'tryBranch' ? p : p.then((run) => { if (run !== null) { const { step } = run; run.step = (n) => { const q = step(n); hit('step'); return q; }; } return run; }); }; }
  storage.said = hit; S.watch = (from, to, kind) => { if (from === 1 && H.stopped !== null && !H.again && kind !== 'hi') H.sent++; return true; }; return H;
}
const STORIES = {
  /** It lives, writes, marks, puts copies, answers and gives orders. */
  async lives(H) { const { S, x } = H; x.keeper.start(); await S.run(12000); H.armed = true; const order = async () => { if (H.stopped !== null) return; H.given.push(await x.keeper.order(call('note'))); }; for (let k = 0; k < 40 && H.stopped === null; k++) { order(); await S.run(5000); } },
  /** Its link and the shelf were cut for a while: it goes to the others' branch. */
  async branch(H) { const { S, x } = H; x.keeper.start(); await S.run(12000); S.cut([[0], [1]]); await S.run(45000); H.armed = true; S.heal(); await S.run(20000); },
  /** It was away and nobody gives it blocks: it takes the last copy, with orders of its own that wait. */
  async copy(H) { const { S, x } = H; await S.run(200000); const f = S.watch; S.watch = (from, to, kind) => f(from, to, kind) && !(H.stopped === null && to === 1 && (kind === 'block' || kind === 'page')); H.armed = true; x.keeper.start(); await S.run(35000); },
};
const CASES = [['lives', 'receive', 3], ['lives', 'author', 2], ['lives', 'mark', 1], ['lives', 'hear', 1], ['lives', 'copy', 1], ['lives', 'submit', 2], ['lives', 'put own', 1], ['lives', 'put block', 5], ['lives', 'put chain', 1],
  ['branch', 'weigh', 1], ['branch', 'tryBranch', 1], ['branch', 'step', 1], ['branch', 'goTo', 1], ['branch', 'put chain', 1], ['copy', 'list own/', 1], ['copy', 'get own', 2], ['copy', 'copyOf', 1], ['copy', 'takeCopy', 1], ['copy', 'put point', 1], ['copy', 'settle', 1]];

for (const again of [false, true]) {
  test('stopped in the middle of each thing it waits for (' + CASES.length + ' of them)' + (again ? ' and started again in the same moment: what was under way does nothing more, and it comes back as any other' : ': it stays stopped, says, sends and writes nothing more, and lives again when it is started'), { timeout: 60000 }, async () => {
    for (const [story, what, at] of CASES) {
      const name = story + ', ' + what + ' ' + at, H = await made(name, what, at), { S, x } = H; H.given = []; if (again) H.then = () => { x.keeper.start(); S.clock.add(() => { H.again = true; H.said = x.tells.slice(H.stopped.told).map((e) => e.type).filter((k) => k !== 'order'); }, 15); };
      await STORIES[story](H); assert.ok(H.stopped !== null, name + ': never came to it');
      if (!again) {
        await S.run(1000); assert.equal(x.keeper.info.phase, 'stopped', name); const was = [await own(x.storage), x.node.head.hash]; await S.run(40000);
        assert.deepEqual([x.keeper.info.phase, x.tells.length, H.sent, ...[await own(x.storage), x.node.head.hash]], ['stopped', H.stopped.told, 0, ...was], name); assert.equal(x.keeper.take(S.live.get(0).pub, 'hi\n{}'), 'stopped');
        x.keeper.wake(); assert.equal(x.keeper.info.phase, 'stopped', name + ': woken'); H.again = true; x.keeper.start(); assert.equal(x.keeper.info.phase, 'listening', name);
      }
      // (nothing of the shelf's can have come 15 ms after: what is said or sent by then is of what was under way; that a block holds an order is said by the start itself)
      else { await S.run(20); assert.deepEqual([H.sent, H.said], [0, []], name); }
      await S.run(45000); assert.ok(told(x, 'live').some((e) => e.when > H.stopped.when - S.W.genesis.t0), name + ': it came back'); assert.deepEqual([x.keeper.info.phase, S.one(), told(x, 'trouble').length, x.keeper.stats.threw], ['live', true, 0, 0], name);
      // every order it was told is given is in the World, once, and it was told so; what it kept before is not lost to a storage read half way
      const r = await x.keeper.order(call('note')); assert.ok(r.ok, name + ': ' + r.why); for (const g of H.given) assert.ok(g.ok || g.why === 'stopped' || g.why === 'behind', name); const { faults } = await settled(S); assert.deepEqual(faults, [], name);
      for (const g of [...H.given, r]) if (g.ok) assert.deepEqual([x.node.heldAs(g.seq), told(x, 'order').filter((e) => e.hash === g.hash && e.what === 'held').length], [g.hash, 1], name + ': order ' + g.seq);
    }
  });
}

test('stopped by whoever is told: in the middle of saying that its shelf answers again it does not wake, and nothing more is said', async () => {
  const S = await world(2, { ms: 95000, seed: 'told' }), x = S.live.get(0); S.shelf.away = new Set([0]); S.cut([[0], [1]]); await S.run(200000); assert.equal(x.keeper.info.phase, 'offline');
  const say = S.hearTell.bind(S); S.hearTell = (y, e) => { say(y, e); if (y === x && e.type === 'offline' && e.over) x.keeper.stop(); }; S.shelf.away = new Set(); S.heal(); await S.run(30000);
  assert.equal(x.keeper.info.phase, 'stopped'); assert.equal(x.tells.at(-1).type, 'offline'); x.keeper.start(); await S.run(45000); assert.equal(x.keeper.info.phase, 'live'); assert.ok(S.one());
});
