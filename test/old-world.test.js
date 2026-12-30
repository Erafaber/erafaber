// Who was there before (client/old-world.js): what counts as the old World in a browser, and that deleting it touches nothing else, the key least of all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

test('the names are those the old modules use, and the key\'s database is none of them', () => {
  assert.match(code('world-store.js'), new RegExp(`'${OLD_DATABASES[0]}'`)); assert.match(code('idb-storage.js'), new RegExp(`'${OLD_DATABASES[1]}'`)); const net = code('net.js') + code('old-transport.js') + code('old-page.js'); for (const k of OLD_FLAGS) assert.ok(net.includes(k.slice('erafaber.'.length)), k);
  const key = /indexedDB\.open\(\s*(['"\w.]+)/.exec(code('identity.js'))[1], name = key.startsWith("'") ? key.slice(1, -1) : new RegExp(`${key}\\s*=\\s*'([^']+)'`).exec(code('identity.js'))[1]; assert.equal(name, 'erafaber'); assert.ok(!OLD_DATABASES.includes(name));
});
