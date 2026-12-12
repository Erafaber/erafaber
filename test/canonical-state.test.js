// Stage 1 review fixes: a world restored with loadState(snapshot()) must equal the running one
// (names, rotations), name matching must not depend on the engine's Unicode tables, and the
// idle-land reclaim is a rule run inside tick() with thresholds that are part of the state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, RECLAIM } from '../sim/world.js';
import { Rng, trimWs, trimEndWs, collapseWs, asciiLower } from '../sim/world-geom.js';
import { memoryStorage } from '../sim/storage.js';
import { CONFIG } from '../sim/config.js';

const box = (x, y, z, sx, sy, sz, extra = {}) => ({ shape: 'box', material: 'wood', x, y, z, sx, sy, sz, ...extra });
function clearNodes(w, p) {
  for (const n of [...w.nodes.values()]) if (n.plotId === p.plotId) { if (n.type === 'pond') w.nodes.delete(n.id); else w.removeNode(p.id, n.id); }
}
/** loadState(JSON round trip of snapshot()) into a fresh world with another seed. */
function reload(w) {
  const copy = new World({ seed: w.seed + 77 });
  copy.loadState(JSON.parse(JSON.stringify(w.snapshot())));
  return copy;
}
const names = (w) => [...w.players.values()].map((p) => p.name);
const isCanonical = (n) => n.length >= 1 && n.length <= 20 && n === trimWs(n) && !/ {2}/.test(n) && collapseWs(n) === n;

// characters that stress canonical names: spaces of several kinds, ASCII and non-ASCII case pairs
const ALPHABET = ['a', 'A', 'b', 'B', ' ', ' ', '\t', ' ', '　', ' ', 'ɤ', 'Ɤ', 'é', 'É', 'ß', '1', '\u0001'];
function randomName(rng) {
  const len = rng.int(26);
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[rng.int(ALPHABET.length)];
  // half of them: 19 letters then a space, so the 20-char cut ends on a space; or 16 + space (the "x 2" suffix case)
  const k = rng.int(4);
  if (k === 0) s = `${'a'.repeat(19)} ${s}`;
  else if (k === 1) s = `${'a'.repeat(16)} ${s}`;
  return s;
}

test('property: names stay canonical and loadState(snapshot()) keeps names and the state hash', () => {
  const rng = new Rng(2024);
  for (let trial = 0; trial < 60; trial++) {
    const w = new World({ seed: 1 + trial });
    const players = [];
    for (let i = 0; i < 2 + rng.int(5); i++) {
      // duplicates on purpose: the same random base twice gives a numbered name
      const base = randomName(rng);
      players.push(w.join(base, `key-${players.length}`));
      if (rng.int(2)) players.push(w.join(base, `key-${players.length}`));
    }
    // renames through the public key
    for (const p of players) if (rng.int(3) === 0) w.join(randomName(rng), p.pub);
    for (const p of w.players.values()) {
      assert.ok(isCanonical(p.name), `canonical name ${JSON.stringify(p.name)} (trial ${trial})`);
      assert.equal(w.plots[p.plotId].ownerName, p.name);
    }
    w.tick(3);
    const copy = reload(w);
    assert.deepEqual(names(copy), names(w), `names survive a reload (trial ${trial})`);
    assert.equal(copy.stateHash(), w.stateHash(), `hash after reload (trial ${trial})`);
    // the same name lookups in both, also with extra spaces and other ASCII case
    for (const n of names(w)) {
      for (const q of [n, `${n} `, ` ${n.toUpperCase()}`, `${n}　`]) {
        assert.equal(copy.findPlayerByName(q)?.id ?? null, w.findPlayerByName(q)?.id ?? null, `lookup ${JSON.stringify(q)}`);
      }
      assert.ok(w.findPlayerByName(`${n} `), `a trailing space still finds ${JSON.stringify(n)}`);
    }
    w.tick(2); copy.tick(2);
    assert.equal(copy.stateHash(), w.stateHash(), `hash after reload and ticks (trial ${trial})`);
  }
});

test('the review cases: trailing space at the cut, double space before a number, gifts by name', () => {
  const w = new World({ seed: 3 });
  const a = w.join(`${'a'.repeat(19)} bcd`);
  assert.equal(a.name, 'a'.repeat(19));
  const b1 = w.join('aaaaaaaaaaaaaaaa bbb');
  const b2 = w.join('aaaaaaaaaaaaaaaa bbb');
  assert.equal(b1.name, 'aaaaaaaaaaaaaaaa bbb');
  assert.equal(b2.name, 'aaaaaaaaaaaaaaaa 2', 'one space before the number');
  w.players.get(b1.id).stock.wood = 5;
  // addressed with the trailing space the old code stored: works in the running world
  const offer = w.market.createOffer(b1.id, { give: { items: { wood: 1 } }, want: {}, to: `${'a'.repeat(19)} ` });
  assert.equal(offer.to, 'a'.repeat(19));
  const copy = reload(w);
  assert.deepEqual(names(copy), names(w));
  assert.equal(copy.stateHash(), w.stateHash());
  // _uniqueName gives the same answer in both worlds
  assert.equal(copy.join('AAAAAAAAAAAAAAAA BBB').name, w.join('AAAAAAAAAAAAAAAA BBB').name);
  assert.equal(copy.stateHash(), w.stateHash());
});

test('a non-canonical saved name is cleaned on load; a canonical one is kept verbatim', () => {
  const w = new World({ seed: 4 });
  const p = w.join('Ana');
  const snap = JSON.parse(JSON.stringify(w.snapshot()));
  snap.players[0].name = '  Ana   Maria\t';
  const c1 = new World({ seed: 4 }); c1.loadState(snap);
  assert.equal(c1.players.get(p.id).name, 'Ana Maria');
  assert.equal(c1.plots[p.plotId].ownerName, 'Ana Maria');
  snap.players[0].name = '';
  const c2 = new World({ seed: 4 }); c2.loadState(snap);
  assert.equal(c2.players.get(p.id).name, 'Player');
});

test('name matching folds ASCII case only: non-ASCII case pairs never collide (same on every Unicode version)', () => {
  assert.equal(asciiLower('ÀBɤꟋZ'), 'ÀbɤꟋz');
  assert.equal(trimWs('　  a b \t'), 'a b');
  assert.equal(trimEndWs(' a '), ' a');
  assert.equal(trimWs('\u0085a'), '\u0085a', 'U+0085 is not ECMAScript white space');
  const w = new World({ seed: 5 });
  const small = w.join('ɤ');                     // ɤ
  const big = w.join('Ɤ');                       // Ɤ (Unicode 16 lowercases it to ɤ)
  assert.equal(big.name, 'Ɤ', 'no collision, whatever the engine\'s Unicode version');
  assert.equal(w.findPlayerByName('Ɤ').id, big.id);
  assert.equal(w.findPlayerByName('ɤ').id, small.id);
  const e1 = w.join('é'), e2 = w.join('É');
  assert.equal(e2.name, 'É', 'Latin-1 case pairs are distinct names too');
  assert.notEqual(e1.id, e2.id);
  const ana = w.join('Ana');
  assert.equal(w.join('ANA').name, 'ANA 2', 'ASCII case still collides');
  assert.equal(w.findPlayerByName(' aNa ').id, ana.id);
});

test('part rotations that round to 360 are stored as 0 and survive a reload', () => {
  const w = new World({ seed: 6 });
  const p = w.join('Ana');
  clearNodes(w, p);
  w.players.get(p.id).stock.wood = 100;
  const rots = [-0.0004, 359.9997, 359.9995, -0.0005, 719.9999, -360.0001, 359.9994, 0.0004, -3600];
  const res = w.placeParts(p.id, rots.map((rot, i) => box(2 + i * 2, 0, 4, 1, 1, 1, { rot })));
  assert.equal(res.placed, rots.length);
  const stored = w.plots[p.plotId].parts.map((q) => q.rot);
  for (const r of stored) assert.ok(r >= 0 && r < 360, `rot ${r} in [0, 360)`);
  assert.deepEqual(stored, [0, 0, 0, 0, 0, 0, 359.999, 0, 0]);
  const copy = reload(w);
  assert.deepEqual(copy.plots[p.plotId].parts.map((q) => q.rot), stored);
  assert.equal(copy.stateHash(), w.stateHash());
});

test('property: any rotation is stored in [0, 360) and reloads unchanged', () => {
  const rng = new Rng(77);
  const w = new World({ seed: 7 });
  const p = w.join('Ana');
  clearNodes(w, p);
  w.players.get(p.id).stock.wood = 1000;
  const near = [0, 360, -360, 720, 90, 180, 270];
  const parts = [];
  for (let i = 0; i < 100; i++) {
    const x = 1.5 + (i % 10) * 2.2, z = 1.5 + Math.floor(i / 10) * 2.2;
    if (Math.abs(x - 12) < 3 && Math.abs(z - 12) < 3) continue;   // the stockpile spot
    const rot = rng.int(2) ? near[rng.int(near.length)] + (rng.next() - 0.5) * 0.002 : (rng.next() - 0.5) * 7200;
    parts.push(box(x, 0, z, 0.5, 0.5, 0.5, { rot }));
  }
  assert.equal(w.placeParts(p.id, parts).placed, parts.length);
  for (const q of w.plots[p.plotId].parts) assert.ok(q.rot >= 0 && q.rot < 360, `rot ${q.rot}`);
  const copy = reload(w);
  assert.deepEqual(copy.plots[p.plotId].parts.map((q) => q.rot), w.plots[p.plotId].parts.map((q) => q.rot));
  assert.equal(copy.stateHash(), w.stateHash());
});

test('idle-land reclaim runs inside tick() with the thresholds in world.reclaimRules', () => {
  const minute = 60 * CONFIG.TICK_HZ;
  assert.equal(RECLAIM.EVERY_TICKS, minute);
  const w = new World({ seed: 8 });
  assert.deepEqual(w.reclaimRules, { emptyMs: RECLAIM.EMPTY_MS, builtMs: RECLAIM.BUILT_MS });
  const a = w.join('Ana'), b = w.join('Beto');
  w.setReclaimRules({ emptyMs: 2 * 60000 });
  assert.deepEqual(w.reclaimRules, { emptyMs: 2 * 60000, builtMs: RECLAIM.BUILT_MS }, 'a missing threshold is kept');
  assert.throws(() => w.setReclaimRules(null));
  w.setOnline(a.id, false);
  const freed = [];
  w.on('plot', (plot) => freed.push(plot.id));
  w.tick(2 * minute);
  assert.ok(w.players.has(a.id), 'not away for more than 2 minutes yet at a reclaim tick');
  w.tick(minute);
  assert.ok(!w.players.has(a.id), 'freed by tick() alone, no host call');
  assert.equal(w.plots[a.plotId].ownerId, null);
  assert.ok(w.players.has(b.id), 'an online player is kept');
  assert.ok(freed.includes(a.plotId), 'the freed land is announced');
});

test('reclaim rules are state: hashed, saved, and kept by a loaded save', () => {
  const w = new World({ seed: 9, reclaim: { emptyMs: 3 * 60000, builtMs: 0 } });
  assert.deepEqual(w.reclaimRules, { emptyMs: 3 * 60000, builtMs: 0 });
  const h = w.stateHash();
  const storage = memoryStorage();
  w.storage = storage;
  w.join('Ana');
  w.save();
  // a node constructed with other defaults loads the saved rules, so both reclaim alike
  const other = new World({ seed: 9, storage, reclaim: { emptyMs: 99 * 60000 } });
  assert.equal(other.load(), true);
  assert.deepEqual(other.reclaimRules, w.reclaimRules);
  assert.equal(other.stateHash(), w.stateHash());
  w.setReclaimRules({ emptyMs: 60000 });
  assert.notEqual(w.stateHash(), other.stateHash(), 'the thresholds are part of the hash');
  const fresh = new World({ seed: 9 });
  assert.notEqual(fresh.stateHash(), h, 'different constructor thresholds give a different hash');
  // an older save without the field gets the constructor's thresholds
  const snap = JSON.parse(JSON.stringify(w.snapshot()));
  delete snap.reclaim;
  const old = new World({ seed: 9, reclaim: { emptyMs: 1234 } });
  old.loadState(snap);
  assert.deepEqual(old.reclaimRules, { emptyMs: 1234, builtMs: RECLAIM.BUILT_MS });
});

test('two nodes that only call tick() agree on reclaim (same inputs, same hashes)', () => {
  const run = () => {
    const w = new World({ seed: 10 });
    const a = w.join('Ana'); w.join('Beto');
    w.setReclaimRules({ emptyMs: 60000 });
    w.setOnline(a.id, false);
    const hashes = [];
    for (let i = 0; i < 4; i++) { w.tick(RECLAIM.EVERY_TICKS); hashes.push(w.stateHash()); }
    return { hashes, players: w.players.size };
  };
  const x = run(), y = run();
  assert.deepEqual(y, x);
  assert.equal(x.players, 1);
});
