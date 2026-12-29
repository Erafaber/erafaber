// What a node of chain version 9 holds does not grow with the World's age (blockchain/CONTRACT.md, "Row 12c2"): the heap of a process after two, three and four times the blocks a storage
// keeps, and after several times the characters it may hold. Alone in its process and with nothing beside it (package.json test:chain).
import test from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { KEEPERS } from '../src/limits.js';
import { MemoryStorage, Node } from '../src/node.js';
import { Lands9, order, quickCrypto } from './keepers-bench.js';

v8.setFlagsFromString('--expose-gc'); const gc = vm.runInNewContext('gc');
const heap = async () => { for (let i = 0; i < 3; i++) { gc(); await new Promise((r) => { setImmediate(r); }); } return process.memoryUsage().heapUsed; };
/** A storage that holds only what is needed to say how much it would hold: a real one is on a disk. */
class Disk extends MemoryStorage { names = new Map(); big = new Map(); async put(n, t) { this.names.set(n, t.length); if (n.startsWith('block/')) return; this.big.set(n, t); } async get(n) { return this.big.get(n); } async delete(n) { this.names.delete(n); this.big.delete(n); } async list(p) { return [...this.names.keys()].filter((k) => k.startsWith(p)).sort(); } chars(p) { let c = 0; for (const [n, l] of this.names) if (n.startsWith(p)) c += l; return c; } }

test('14,400 blocks: four times what a storage keeps; the heap and the storage stand still from the second time on', { timeout: 115000 }, async (t) => {
  const W = await Lands9.make(6, { nodes: 0 }), disk = new Disk(); W.nodes = [await W.join(0, { storage: disk })]; const n = W.nodes[0], rows = [];
  for (let k = 1; k <= 4 * KEEPERS.kept; k++) {
    if (k % 2 === 0) for (let i = 0; i < 5; i++) await W.add(i);
    assert.ok((await n.author()).ok);
    if (n.head.height % 30 === 0) await n.mark(n.head.height);
    if (k % KEEPERS.kept === 0) rows.push({ heap: await heap(), files: disk.names.size, chars: disk.chars('block/'), states: disk.chars('point/'), ...n.sizes });
  }
  t.diagnostic(JSON.stringify(rows.map((r) => ({ MB: (r.heap / 1048576).toFixed(1), files: r.files, facts: r.facts, points: r.points, undo: r.undo, texts: r.texts, blocks: r.blocks }))));
  const last = rows.at(-1);
  assert.ok(last.facts <= KEEPERS.back + KEEPERS.point + 1 && last.undo <= KEEPERS.undo && last.points <= KEEPERS.back / KEEPERS.point + 1 && last.texts <= KEEPERS.texts && last.blocks <= KEEPERS.kept + KEEPERS.point && last.saved <= 5);
  assert.ok(last.files <= KEEPERS.kept + KEEPERS.point + 10, last.files + ' texts in the storage');
  // (the orders whose signatures it remembers fill up after 16,384 of them, in the second round)
  assert.ok(last.heap - rows[1].heap < 4 * 1048576, 'the heap grew ' + ((last.heap - rows[1].heap) / 1048576).toFixed(1) + ' MB from the 7,200th block to the 14,400th');
  assert.equal(n.held.to - n.held.from + 1, last.blocks);
});

test('blocks of 240,000 characters: 200 million characters pass through a storage that keeps 64 Mi, and through a memory that keeps 8 Mi of them', { timeout: 115000 }, async (t) => {
  const W = await Lands9.make(3, { nodes: 0 }), disk = new Disk(); W.nodes = [await W.join(0, { storage: disk })]; const n = W.nodes[0]; let passed = 0; const seqs = [2, 2, 2], rows = [];
  for (let k = 0; k < 825; k++) {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const r = await n.submit(await order(W.people[i], W.gh, seqs[i]++, 'add', String.fromCharCode(97 + (k % 26)).repeat(40000))); assert.ok(r.ok, JSON.stringify(r)); }
    const r = await n.author(); assert.ok(r.ok); passed += r.text.length;
    if (k % 275 === 274) rows.push({ heap: await heap(), chars: disk.chars('block/'), ...n.sizes });
  }
  t.diagnostic(JSON.stringify({ passed, rows: rows.map((r) => ({ MB: (r.heap / 1048576).toFixed(1), chars: r.chars, blocks: r.blocks, textChars: r.textChars })) }));
  assert.ok(passed > 2.8 * KEEPERS.keptChars); for (const r of rows) assert.ok(r.textChars <= KEEPERS.textChars && r.chars <= KEEPERS.keptChars * 1.27, JSON.stringify(r));
  assert.ok(rows[2].heap - rows[1].heap < 8 * 1048576);
});
