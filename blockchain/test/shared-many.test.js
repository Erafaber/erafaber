// Many people who come to a shared World at the same moment (blockchain/CONTRACT.md, "Row 12c5b"): all are strangers to one another and claim at once, and what each may say in the open room is little (tab/players.js LINK).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from './shared-lib.js';

test('ten people who have never been here come in the same seconds: each has a land of its own within two minutes, in one World', async (t) => {
  const G = await Group.make({ seed: 'ten at once' }), from = G.clock.now, pages = Array.from({ length: 10 }, (_, i) => G.page('n' + i));
  for (const [i, p] of pages.entries()) { p.open().then(() => p.world.join('P' + i)); await G.run(200); }
  await G.until(() => pages.every((p) => p.world && p.plot !== null), 120); t.diagnostic('all have a land after ' + (G.clock.now - from) / 1000 + ' s'); assert.equal(new Set(pages.map((p) => p.plot)).size, 10);
  await G.run(5000); await G.same(); assert.deepEqual(pages.map((p) => p.shared.others), pages.map(() => 9)); assert.deepEqual(pages.map((p) => p.world.stats().wrong), pages.map(() => null)); G.close();
});
