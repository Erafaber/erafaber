// The price of finding the next group of a part (blockchain/CONTRACT.md row 9d3): with thousands of receivers waiting in one part of
// a block's fuel for messages and a few in the other, whichever is which, no step looks through the other's, so a second node checks the
// block within PRICE_FACTOR of the ordinary time per unit of the fuel the block counts. As links-price.test.js: the smallest time of several blocks counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_FACTOR } from '../src/box.js';
import { MESSAGES_V6 } from '../src/limits.js';
import { ed25519, hash } from '../src/crypto.js';
import { copyName } from '../src/registry.js';
import { linkBench, mine6 } from './link-programs.js';
import { node, ruleSeed, runsOf, ofRule } from './parts-programs.js';
import { ordinaryCases } from './price-cases.js';
import { perUnit, samplesOf } from './price-measure.js';
import { programFiles } from './build-vectors.mjs';

const ordinary = () => { const l = ordinaryCases(samplesOf(programFiles())).map((c) => perUnit(c).ns).sort((a, b) => a - b); return l[(l.length - 1) >> 1]; };
const SAY = { source: 'entry fn go(names) { for n in names { send(n, {}, null); } return 0; }\nfn main(x) { return 0; }\n', reach: {} };

for (const many of ['rules', 'others']) test(`thousands of receivers waiting among the ${many === 'rules' ? 'copies of a rule' : 'programs of players'}, a few in the other part: at most the factor times the ordinary time per unit`, { timeout: 100000 }, async () => {
  const ns = ordinary(), PEOPLE = 20, EACH = 260, FEW = 20;
  const B = await linkBench(ed25519, { people: PEOPLE, count: 2, chain: 8, seeds: [ruleSeed('light', 120)] });
  const lists = Array.from({ length: PEOPLE }, () => []), light = (p, i) => node(p + ' ' + i, 120), all = Array.from({ length: PEOPLE }, (_, p) => p);
  for (const p of all) await B.order(B.p(p), mine6('say', SAY));
  // a copy is there for any participant, one that never signed an order too
  for (const p of all) for (let i = 0; i < EACH; i++) if (many === 'rules') lists[p].push(copyName('light', hash(p + ' ' + i))); else { const n = 'r' + i; lists[p].push(B.pub(p) + '.' + n); await B.order(B.p(p), mine6(n, light(p, i))); }
  const few = Array.from({ length: FEW }, (_, i) => (many === 'rules' ? B.pub(0) + '.few' + i : copyName('light', hash('few ' + i))));
  if (many === 'rules') for (let i = 0; i < FEW; i++) await B.order(B.p(0), mine6('few' + i, light('few', i)));
  while (B.a.queueLength > 0) await B.a.author();
  while (B.nodes[1].head.height < B.a.head.height) await B.nodes[1].receive(await B.a.blockText(B.nodes[1].head.height + 1));
  let best = Infinity, seen = null;
  for (let k = 0; k < 3; k++) {
    for (const p of all) await B.call(p, B.pub(p) + '.say', 'go', p === 0 ? [...lists[p], ...few] : lists[p]);
    assert.ok((await B.block()).reasons.every((r) => r === 0));
    const r = await B.a.author(), t0 = performance.now(), ok = await B.nodes[1].receive(r.text), t = (performance.now() - t0) * 1e6, b = { block: JSON.parse(r.text) };
    assert.equal(ok.ok, true, ok.why);
    const runs = runsOf(b), fuel = runs.reduce((n, x) => n + x.fuel + MESSAGES_V6.turn + x.count * MESSAGES_V6.each, 0), left = [lists, few].map((l) => l.flat()).map((l) => l.length - runs.filter((x) => l.includes(x.to)).length);
    seen = { runs: runs.length, rules: runs.filter((x) => ofRule(x.to)).length, 'still waiting, many and few': left };
    assert.ok(runs.length > 2500 && left[0] > 1000 && left[1] === 0, JSON.stringify(seen));
    best = Math.min(best, t / fuel);
    while ((await B.block()).block.messages !== undefined);
  }
  console.log(`many among the ${many}: ${JSON.stringify(seen)}, ${(best / ns).toFixed(2)} times the ordinary time per unit (${ns.toFixed(2)} ns)`);
  assert.ok(best / ns <= PRICE_FACTOR, (best / ns).toFixed(2) + ' times');
});
