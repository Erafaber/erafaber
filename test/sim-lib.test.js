// The simulated time and network that the tests of the relay link and of the AI link stand on (test/lib/sim-clock.js,
// test/lib/sim-net.js), by themselves: what they put in the place of the real thing answers as the real thing does, a seed
// gives one history, and a clock that is closed gives back what it took.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomFromName, transportKeyFrom } from '../client/relay-crypto.js';
import { toHex } from '../net/auth.js';
import { sha256Sync } from '../net/relay-work.js';
import { SimClock } from './lib/sim-clock.js';
import { SimNet, sendDrift } from './lib/sim-net.js';

const PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex'), ED = { name: 'Ed25519' };
/** A land's key from a seed: {pub, sign}. The same seed, the same signatures. */
async function landKey(seed) {
  const subtle = globalThis.crypto.subtle, priv = await subtle.importKey('pkcs8', Buffer.concat([PKCS8_ED25519, sha256Sync(`land:${seed}`)]), ED, true, ['sign']), { x } = await subtle.exportKey('jwk', priv);
  return { pub: Buffer.from(x, 'base64url').toString('hex'), sign: async (bytes) => toHex(new Uint8Array(await subtle.sign(ED, priv, bytes))) };
}

test('determinism: the same seed gives the same history (every delivery between three links) twice in one process', async (t) => {
  const once = async (seed) => {
    const clock = new SimClock({ seed }), net = new SimNet(clock, { seed }), links = [], heard = [];
    try {
      const own = net.relay('wss://own.sim'), who = [];
      for (const name of ['A', 'B', 'C']) who.push({ land: await clock.run(landKey(name)), name, transport: await clock.run(transportKeyFrom(toHex(sha256Sync(`transport:${name}`)))) });
      const accept = who.map((w) => ({ land: w.land.pub, transport: w.transport.pub }));
      for (const w of who) {
        const e = net.endpoint(w.name), l = new e.RelayLink({ accept, genesis: 'a1'.repeat(32), land: w.land, limits: e.linkLimits, now: clock.now, onDrop: (d) => heard.push(`${w.name} drops ${d.reason}`), onMessage: (m) => heard.push(`${w.name} hears ${Buffer.from(m.data ?? m.bytes ?? '').length} of ${who.find((x) => x.land.pub === m.land).name}`), provider: e.relayProvider({ own: [own.url] }), transport: w.transport });
        links.push(l); await clock.run(l.join('talk')); await clock.run(l.join('hello', { open: true }));
      }
      await clock.run(() => links.every((l) => l.stats().relays.some((r) => r.subscribed)), { maxMs: 10000, what: 'subscriptions' });
      for (let i = 0; i < 6; i++) { const l = links[i % 3]; await clock.run(l.send(i % 2 ? 'hello' : 'talk', 'x'.repeat(10 + 9000 * i))); if (i === 2) own.dropClients(); if (i === 3) { net.cut('B'); await clock.advance(3000); net.restore('B'); } await clock.advance(700); }
      await clock.advance(30000);
      return { digest: clock.digest(), heard, lines: clock.trace.length };
    } finally { for (const l of links) l.close(); clock.close(); }
  };
  const a = await once('one'), b = await once('one'), c = await once('two');
  t.diagnostic(`trace ${a.lines} lines, digest ${a.digest.slice(0, 16)}; ${a.heard.join('; ')}`);
  assert.ok(a.heard.length >= 6 && a.lines >= 8, JSON.stringify(a));
  assert.deepEqual(b.heard, a.heard, 'the same words in the same order');
  assert.equal(b.digest, a.digest, 'at the same virtual times');
  assert.notEqual(c.digest, a.digest, 'another seed, another history');
});

test('the fast WebCrypto path gives WebCrypto\'s bytes (digests, Ed25519 keys, signatures and checks, room keys, AES-GCM)', async () => {
  const hex = (b) => Buffer.from(b).toString('hex');
  const run = async (fastCrypto) => {
    const clock = new SimClock({ fastCrypto });
    try {
      const subtle = globalThis.crypto.subtle;
      const data = new TextEncoder().encode('erafaber: one World');
      const out = { digest: hex(await subtle.digest('SHA-256', data)) };
      const land = await landKey('fast path');
      out.pub = land.pub;
      out.sig = await land.sign(data);
      const pub = await subtle.importKey('raw', Buffer.from(land.pub, 'hex'), ED, false, ['verify']);
      out.good = await subtle.verify(ED, pub, Buffer.from(out.sig, 'hex'), data);
      out.bad = await subtle.verify(ED, pub, Buffer.from(out.sig, 'hex'), new TextEncoder().encode('another text'));
      out.short = await subtle.verify(ED, pub, Buffer.from(out.sig.slice(0, 100), 'hex'), data);
      const room = await roomFromName('erafaber:world:test');
      out.room = room.id;
      const iv = new Uint8Array(12).fill(7);
      const ad = new TextEncoder().encode(room.id);
      const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ad }, room.key, data));
      out.ct = hex(ct);
      out.pt = new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: ad }, room.key, ct));
      ct[3] ^= 1;
      out.tampered = await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: ad }, room.key, ct).then(() => 'opened', (err) => err.name);
      await clock.settle();
      out.fast = clock.stats.fastOps;
      return out;
    } finally { clock.close(); }
  };
  const slow = await run(false);
  const fast = await run(true);
  assert.equal(slow.fast, 0);
  assert.ok(fast.fast >= 8, `the fast path was taken (${fast.fast} calls)`);
  for (const o of [slow, fast]) delete o.fast;
  assert.deepEqual(fast, slow);
  assert.equal(slow.good, true);
  assert.equal(slow.bad, false);
  assert.equal(slow.short, false);
  assert.equal(slow.tampered, 'OperationError');
});

test('SimLink._send is RelayLink._send but for the transport signature (the copy has not drifted)', () => {
  assert.equal(sendDrift(), null);
});

test('an open clock makes the global timers and random bytes virtual, and gives them back when closed', async () => {
  const real = { setTimeout: globalThis.setTimeout, setInterval: globalThis.setInterval, getRandomValues: globalThis.crypto.getRandomValues };
  const draw = async (seed) => {
    const clock = new SimClock({ seed });
    try {
      const fired = [];
      setTimeout(() => fired.push(`a@${clock.elapsed}`), 5000);
      const iv = setInterval(() => fired.push(`b@${clock.elapsed}`), 2000);
      setTimeout((x) => fired.push(`${x}@${clock.elapsed}`), 5000, 'c');
      await clock.advance(6000);
      clearInterval(iv);
      await clock.advance(10000);
      return { fired, bytes: Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(16))).toString('hex'), elapsed: clock.elapsed };
    } finally { clock.close(); }
  };
  const t0 = performance.now();
  const a = await draw('one'), b = await draw('one'), c = await draw('two');
  assert.ok(performance.now() - t0 < 2000, 'virtual seconds, not real ones');
  assert.deepEqual(a.fired, ['b@2000', 'b@4000', 'a@5000', 'c@5000', 'b@6000']);
  assert.equal(a.elapsed, 16000);
  assert.equal(a.bytes, b.bytes, 'the same seed, the same bytes');
  assert.notEqual(a.bytes, c.bytes);
  assert.equal(globalThis.setTimeout, real.setTimeout);
  assert.equal(globalThis.setInterval, real.setInterval);
  assert.equal(globalThis.crypto.getRandomValues, real.getRandomValues);
});
