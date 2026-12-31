// Who was there before (client/old-world.js): what counts as the old World in a browser, and that deleting it touches nothing else, the key least of all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as identity from '../client/identity.js';
import { OLD_DATABASES, OLD_FLAGS, SOLO, TOLD, deleteOldWorld, hasOldWorld, hasSoloWorld } from '../client/old-world.js';

const code = (f) => fs.readFileSync(new URL('../client/' + f, import.meta.url), 'utf8');
const box = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, keys: () => [...m.keys()].sort(), removeItem: (k) => { m.delete(k); } }; };
const has = (names, flags) => hasOldWorld({ databases: async () => names.map((name) => ({ name, version: 1 })), store: box(flags) });
/** A browser's deletion: {done, blocked, error}, answered as the event that comes. */
const remover = (how, asked = []) => (name) => { const r = {}; asked.push(name); queueMicrotask(() => { const x = how[name] ?? 'done'; if (x === 'done') r.onsuccess(); else if (x === 'error') { r.error = new Error('no room'); r.onerror(); } else { r.onblocked(); if (x === 'late') setTimeout(() => r.onsuccess(), 5); } }); return r; };

test('the old World\'s databases or one of its flags make a browser one that was there; the new page\'s own do not', async () => {
  assert.equal(await has([], {}), false); assert.equal(await has(['erafaber', 'erafaber-tab'], { 'erafaber.helpSeen': '1', 'erafaber.joined': '1', 'erafaber.name': 'Ana' }), false, 'the key and the new page\'s store');
  for (const d of OLD_DATABASES) assert.equal(await has(['erafaber', d], {}), true, d); assert.equal(await has([], { 'erafaber.worldJoined': '1' }), true); assert.equal(await has([], { 'erafaber.worldJoined': '0' }), false); assert.equal(await has([], { 'erafaber.localWorld': 'abc' }), true); assert.equal(await has([], { 'erafaber.token': 'abc' }), true);
});

test('deleted: those databases and those flags, and nothing else', async () => {
  const asked = [], store = box({ 'erafaber.exported': 'x', 'erafaber.helpSeen': '1', 'erafaber.localWorld': 'abc', 'erafaber.name': 'Ana', 'erafaber.token': 't', 'erafaber.worldJoined': '1', [TOLD]: '1' });
  assert.equal(await deleteOldWorld({ remove: remover({}, asked), store }), true); assert.deepEqual(asked, ['erafaber-world', 'erafaber-worlds']); assert.deepEqual(store.keys(), ['erafaber.exported', 'erafaber.helpSeen', 'erafaber.name', TOLD].sort());
});

test('a solo world of an earlier version goes with it, and only who has one is told so before the button is pressed', async () => {
  const solo = (names, flags) => hasSoloWorld({ databases: async () => names.map((name) => ({ name, version: 1 })), store: box(flags) });
  assert.equal(await solo(['erafaber', 'erafaber-world'], { 'erafaber.worldJoined': '1' }), false); assert.equal(await solo(['erafaber-worlds'], {}), true); assert.equal(await solo([], { 'erafaber.localWorld': 'abc' }), true);
  assert.match(SOLO, /solo world .*deletes both/); assert.match(code('old-world.js'), /if \(await hasSoloWorld\(\)\) say\(/);
});

test('another tab that holds it open is waited for a moment, and said; an error is an error', async () => {
  assert.equal(await deleteOldWorld({ remove: remover({ 'erafaber-world': 'late' }), store: box(), waitMs: 1000 }), true); assert.equal(await deleteOldWorld({ remove: remover({ 'erafaber-world': 'blocked' }), store: box(), waitMs: 5 }), false);
  await assert.rejects(deleteOldWorld({ remove: remover({ 'erafaber-worlds': 'error' }), store: box() }), /no room/);
});

test('the names are those that a browser of the old World holds, and the key\'s database is none of them', async () => {
  // such a browser, recorded from the old site itself (it says how)
  const { databases, localStorage: kept } = JSON.parse(fs.readFileSync(new URL('../scripts/verify/lib/old-world-browser.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(databases).sort(), ['erafaber', ...OLD_DATABASES].sort()); for (const [name, { stores }] of Object.entries(databases)) assert.ok(Object.values(stores).some((s) => s.records.length > 0), name + ' holds something');
  // (the token is a server's, of a land played before the site was one: no browser of the site has it)
  assert.deepEqual(OLD_FLAGS.filter((k) => !(k in kept)), ['erafaber.token']); assert.equal(await has(Object.keys(databases), kept), true); assert.equal(await has([], kept), true); assert.equal(await hasSoloWorld({ databases: async () => [], store: box(kept) }), true);
  // deleted from it: all of the old World, and nothing of the key or of what the new page goes on using
  const asked = [], store = box(kept); assert.equal(await deleteOldWorld({ remove: remover({}, asked), store }), true); assert.deepEqual(asked.sort(), Object.keys(databases).filter((n) => n !== 'erafaber').sort()); assert.deepEqual(store.keys(), Object.keys(kept).filter((k) => !OLD_FLAGS.includes(k)).sort()); assert.equal(await has(['erafaber'], Object.fromEntries(store.keys().map((k) => [k, kept[k]]))), false);
  // and its key is one that this page reads: the same database, store and record
  assert.match(databases.erafaber.stores.identity.records.find(([k]) => k === 'pair')[1].pub, /^[0-9a-f]{64}$/); assert.match(code('identity.js'), /'pair'/); assert.equal(typeof identity.storedPublicKey, 'function');
  const key = /indexedDB\.open\(\s*(['"\w.]+)/.exec(code('identity.js'))[1], name = key.startsWith("'") ? key.slice(1, -1) : new RegExp(`${key}\\s*=\\s*'([^']+)'`).exec(code('identity.js'))[1]; assert.equal(name, 'erafaber'); assert.ok(!OLD_DATABASES.includes(name));
});
