// Liars and strangers for the World node's tests on simulated time (test/lib/sim-world.js): the
// helpers of the former test/world-node.test.js (forgedSnapshot, liarSnapshot, turnLiar, liesNotKept,
// strangerRosters) on the virtual clock, with keys from the test's seed. Same behaviour, same
// messages; their timers are the clock's, their random bytes the clock's seeded ones.
import { World } from '../../sim/world.js';
import * as chain from '../../sim/chain.js';
import { worldPolicy } from '../../sim/world-chain.js';
import { worldRooms } from '../../sim/world-node.js';
import { setRulesVersion } from '../../sim/rule-versions.js';
import { GENESIS, live } from './sim-world.js';

/** 32 random bytes as hex (the clock's seeded getRandomValues while a clock is open). */
export const rndHex = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * A stranger's fabricated World (a key never registered on the victims' chain): its own block 1 and a
 * self-consistent snapshot at height `h` that names every victim land with a huge sequence number.
 * → {S: {land, transport}, first, snap}
 */
export async function forgedSnapshot(W, gid, victims, h, name = 'forger') {
  const S = await W.keys(name);
  const policy = worldPolicy({ testOnly: { termBlocks: 1000, landIntervalTicks: 10 } });
  const F = await W.run(chain.ChainNode.create({ world: new World({ seed: GENESIS.seed }), genesis: GENESIS, policy, keeper: S.land, landSigner: (pub, bytes) => S.land.sign(bytes), makeWorld: () => new World({ seed: GENESIS.seed }) }));
  await W.run(F.submit(S.land.pub, 'claim', { name: 'EVIL', tp: S.transport.pub }));
  while (F.head.height < 3) { F.step(); await W.run(F.sealed()); }
  const first = F.blocks[0];
  const seqs = new Map(F.seqs);
  for (const v of victims) seqs.set(v, 2 ** 40);
  const tick = Math.max(F.world.tickCount, Math.floor((W.now() - GENESIS.t0) / 100) - 50);
  F.world.tickCount = tick;
  const state = await W.run(chain.stateDigest(F.world, seqs));
  const body = { v: 1, g: gid, h, prev: 'ab'.repeat(32), from: tick - 10, to: tick, rules: F.versionAt(h), keeper: S.land.pub, cmds: [], state };
  const text = chain.blockText(body);
  const block = { ...body, hash: await W.run(chain.sha256Hex(text)), sig: await W.run(S.land.sign(new TextEncoder().encode(text))) };
  return { S, first, snap: { t: 'snap', block, base: { height: h, tick, seqs: Object.fromEntries(seqs), rules: body.rules, snapshot: JSON.stringify(F.world.snapshot({ secrets: false })) }, blocks: [] } };
}

/**
 * What a registered land that lies can make with its own key: a fabricated snapshot for victim `v` that
 * states the pin and holds together (block S signed by the liar, the state digest right): the victim's
 * own world with every other land renamed, every land but the liar unregistered, the liar the keeper,
 * sequence numbers + 1000, five blocks ahead, and `kept` (the liar says it keeps none of v's blocks).
 */
export async function liarSnapshot(L, v) {
  const c = v.chain;
  const h = c.head.height + 5;
  const world = new World({ seed: GENESIS.seed });
  world.loadState(JSON.parse(JSON.stringify(c.world.snapshot({ secrets: false }))));
  for (const p of world.players.values()) if (p.pub && p.pub !== L.me) p.name = 'PWNED';
  const seqs = new Map(c.seqs);
  for (const k of [...seqs.keys()]) if (k.startsWith('~tp:') && k !== `~tp:${L.me}`) seqs.delete(k);
  seqs.set('~w', { ...seqs.get('~w'), keeper: L.me, term: h, pool: [L.me] });
  for (const [k, x] of seqs) if (/^[0-9a-f]{64}$/.test(k)) seqs.set(k, x + 1000);
  const tick = c.world.tickCount + 40;
  world.tickCount = tick;
  const text = JSON.stringify(world.snapshot({ secrets: false }));
  const w2 = new World({ seed: GENESIS.seed });
  w2.loadState(JSON.parse(text));
  setRulesVersion(w2, c.versionAt(h));
  const state = await chain.stateDigest(w2, seqs);
  const body = { v: 1, g: L.gid, h, prev: rndHex(), from: tick - 10, to: tick, rules: c.versionAt(h), keeper: L.me, cmds: [], state };
  const bt = chain.blockText(body);
  const block = { ...body, hash: await chain.sha256Hex(bt), sig: await L.land.sign(new TextEncoder().encode(bt)) };
  return { t: 'snap', block, base: { height: h, tick, seqs: Object.fromEntries(seqs), rules: body.rules, snapshot: text }, blocks: [], first: null, kept: h };
}

/**
 * Turns node `L` (a registered land) into a liar: it stops running (no real block), publishes every
 * 0.4 s a block it signs that follows nothing the victims hold (two above their head, a made-up prev:
 * a "gap") and answers every request for blocks with liarSnapshot. → {answered, stop()}
 */
export function turnLiar(W, L, victims) {
  L.timers.clearInterval(L.pulse);
  const rooms = worldRooms(L.gid);
  const st = { answered: 0 };
  const byLand = new Map(victims.map((v) => [v.me, v]));
  L._onRequest = (msg, from) => {
    const v = byLand.get(from.land);
    if (!v || !live(v) || (msg.to !== L.me && msg.to !== null)) return;
    liarSnapshot(L, v).then((snap) => { st.answered++; return L._sendTo(from.land, snap); }).catch(() => {});
  };
  const timer = W.clock.timers.setInterval(async () => {
    const vs = victims.filter(live);
    if (!vs.length) return;
    const top = Math.max(...vs.map((v) => v.chain.head.height));
    const tick = Math.max(...vs.map((v) => v.chain.world.tickCount)) + 20;
    const body = { v: 1, g: L.gid, h: top + 2, prev: rndHex(), from: tick, to: tick + 10, rules: vs[0].chain.versionAt(top + 2), keeper: L.me, cmds: [], state: rndHex() };
    const bt = chain.blockText(body);
    const b = { ...body, hash: await chain.sha256Hex(bt), sig: await L.land.sign(new TextEncoder().encode(bt)) };
    L.links.primary?.send(rooms.main, JSON.stringify({ t: 'block', b })).catch(() => {});
  }, 400);
  st.stop = () => W.clock.timers.clearInterval(timer);
  return st;
}

/**
 * A registered land that lies to nodes that hold a chain: every request for blocks after a locator is
 * answered `notKept` (it says it keeps none of their blocks, whatever it holds), followed (snapshot: true)
 * by a snapshot it fabricates (liarSnapshot), unasked. Requests without a locator (new nodes) are
 * answered as before. → {notKept, snaps}
 */
export function liesNotKept(L, { snapshot = true } = {}) {
  const st = { notKept: 0, snaps: 0 };
  const orig = L._onRequest.bind(L);
  L._onRequest = (msg, from) => {
    if (!Array.isArray(msg.loc) || !live(L) || (msg.to !== L.me && !(msg.to === null && L.chain.isKeeper))) return orig(msg, from);
    const c = L.chain;
    st.notKept++;
    L._nack(from.land, { re: 'blocks', why: 'notKept', kept: c.head.height, head: { h: c.head.height, hash: c.head.hash, tick: c.head.tick }, b1: L._block1(), block: null });
    if (snapshot) liarSnapshot(L, { chain: c }).then((snap) => { st.snaps++; return L._sendTo(from.land, snap); }).catch(() => {});
  };
  return st;
}

/**
 * `n` stranger keys (never registered on any chain) that each send, every `everyMs`, a roster of the pinned
 * World with a head far above any (the pin is public: anyone can state it), staggered so one arrives every
 * everyMs / n. notKept: each also answers every request for blocks or a snapshot addressed to it with a
 * `notKept` (it keeps none of the asker's blocks; anyone can sign one). Their links use the relays of
 * the World (`relays`, default W's); hears (default: notKept) false: they read nothing (`asked` stays 0).
 * → {sent, asked, nacks, keys, links, stop()}
 */
export async function strangerRosters(W, pin, n, everyMs, { notKept = false, relays = undefined, prefix = 'stranger', hears = notKept } = {}) {
  const st = { sent: 0, asked: 0, nacks: 0, keys: [], links: [], timers: [] };
  for (let i = 0; i < n; i++) {
    const onMessage = async (m, S) => {
      let msg;
      try { msg = JSON.parse(typeof m.data === 'string' ? m.data : new TextDecoder().decode(m.data)); } catch { return; }
      if (!((msg.t === 'syncReq' || msg.t === 'need') && msg.to === S.land.pub)) return;
      st.asked++;
      if (!notKept) return;
      const room = S.rooms.sync(m.land);
      await S.link.join(room);
      st.nacks++;
      S.link.send(room, JSON.stringify({ t: 'nack', re: 'blocks', why: 'notKept', kept: 9000000, head: { h: 9000000 + st.sent, hash: rndHex(), tick: 1 }, b1: pin, block: null })).catch(() => {});
    };
    // hears: false: keys that only talk drop what they are sent unread (it costs the test nothing)
    const S = await W.stranger(`${prefix}-${i}`, { onMessage, hears, ...(relays ? { relays } : {}) });
    st.keys.push(S.land.pub);
    st.links.push(S.link);
    await W.until(() => S.link.stats().relays.some((r) => r.subscribed), 5000, 'the stranger is subscribed');
    const send = () => { st.sent++; S.send(S.rooms.open, { t: 'roster', to: null, head: { h: 9000000 + st.sent, hash: rndHex(), tick: 1 }, b1: pin, keeper: S.land.pub, lands: [] }); };
    st.timers.push(W.clock.timers.setTimeout(() => { send(); st.timers.push(W.clock.timers.setInterval(send, everyMs)); }, Math.floor((i * everyMs) / n)));
  }
  st.stop = () => { for (const x of st.timers) W.clock.timers.clearInterval(x); };
  return st;
}
