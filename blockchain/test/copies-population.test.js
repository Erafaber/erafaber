// Groups run apart and everything in one run give one World with copies of a rule in the population (blockchain/CONTRACT.md
// row 9b2): 60 copies of one rule and 40 programs of their players' own, of the same text, on a chain of version 7, read, purely
// call, message, link, call along links and use one another's slots. A new version of the rule, voted before, comes into force
// in one of the blocks. Every block is done again whole, in another order of its groups, and each group alone (population.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { GROUPS } from '../src/limits.js';
import { copyName } from '../src/registry.js';
import { linkBench, mine6, rule6 } from './link-programs.js';
import { yes } from './rules-scenario.js';
import { seedOf } from './copy-programs.js';
import { CELL, runPopulation } from './population.js';

const COPIES = 60, PROGRAMS = 100, BLOCKS = 7;
const RULE = { ...CELL, name: 'cell', copies: true }, NEXT = { ...RULE, source: CELL.source.replace('h * 31', 'h * 37') };

for (const seed of [1, 2, 3]) {
  test(`a population of ${COPIES} copies of a rule and ${PROGRAMS - COPIES} programs, seed ${seed}: each of ${BLOCKS} blocks gives one digest whole, in other orders of its groups, and each group alone, a new version of the rule coming into force among them`, { timeout: 60000 }, async (t) => {
    const B = await linkBench(ed25519, { name: 'copies ' + seed, people: PROGRAMS, count: 1, day: 4, seeds: [seedOf(RULE)], chain: 7 });
    const name = (i) => (i % 5 < 3 ? copyName('cell', B.pub(i)) : B.pub(i) + '.cell'), all = Array.from({ length: PROGRAMS }, (_, i) => i);
    assert.equal(all.filter((i) => name(i).startsWith('chain.')).length, COPIES);
    const settle = async (n) => { while (n > 0) { const b = await B.block(); assert.ok(b.reasons.every((r) => r === 0), b.reasons.join()); n -= b.reasons.length; } };
    for (const i of all) await B.order(B.p(i), name(i).startsWith('chain.') ? { kind: 'call', program: name(i), input: '{"height": 0}' } : mine6('cell', CELL));
    await settle(PROGRAMS);
    await B.order(B.p(0), rule6(NEXT));
    await settle(1);
    for (const i of all) await B.order(B.p(i), yes(1));
    await settle(PROGRAMS);
    const from = B.a.head.height + 1, at = (await B.a.proposal(1)).at;
    const said = await runPopulation(B, { count: PROGRAMS, blocks: BLOCKS, seed, name });
    assert.ok(at > from && at < B.a.head.height, 'in force at ' + at + ', of the blocks ' + from + ' to ' + B.a.head.height);
    assert.deepEqual((await B.a.versions(name(0))).map((v) => v.state), ['retired', 'in force']);
    t.diagnostic(JSON.stringify(said));
    assert.ok(said.largest <= GROUPS.programs && said.largest > 8 && said.grouped > 40 && said.work > 10, JSON.stringify(said));
    for (const k of ['applied', 'lost', 'accepted', 'refused', 'closed', 'stood', 'waited']) assert.ok(said[k] > 0, k + ': ' + JSON.stringify(said));
  });
}
