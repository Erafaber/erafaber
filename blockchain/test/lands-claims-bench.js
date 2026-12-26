// A chain of version 8 with lands that are claimed, and the box beside it that is given the same lots and the same orders: shared by lands-claims-chain.test.js and lands-absent-chain.test.js.
import assert from 'node:assert/strict';
import { ed25519, hash } from '../src/crypto.js';
import { parseCanon } from '../src/canon.js';
import { lotOf } from '../src/messages.js';
import { CLAIMS, Lands } from '../game/lands.js';
import { setupOf } from '../game/situations.mjs';
import { gameWorld } from './lands-build.js';
import { landsBench, settled } from './lands-programs.js';
import { claimNumbers } from './lands-claims.js';
import { TEXTS } from './lands-war.js';

/** A chain and a box with the same World, empty or with `held` lands, whose holders are the first participants; block(asks) makes one of [participant, program, entry, input] in both and compares the answers. */
export async function twoWorlds(people, claim, name, { held = 0, num = (x) => x } = {}) {
  const { world, owners } = gameWorld(8, held), first = setupOf(world, owners, 1, undefined, { work: true, build: true }), input = { ...first, num: num(first.num) }, lands = claimNumbers(claim);
  const B = await landsBench(ed25519, { texts: TEXTS, input, name, people }), box = new Lands(TEXTS); B.lands = lands;
  assert.equal(box.setup(input, { lands, owner: (p) => B.pub(B.of(p)), ticks: 10 }).ending, 0);
  const made = await B.make(people - 1); assert.deepEqual(made.flatMap((b) => b.reasons).filter((r) => r !== 0), []);
  box.begunAt(B.a.head.height, B.reader.read(CLAIMS + '/open')); B.reader.known();
  const block = async (asks) => {
    for (const [i, program, entry, x] of asks) await B.call(i, program, entry, x);
    const b = await B.block(), text = parseCanon(await B.a.blockText(b.height));
    box.lot = (m) => { if (text.draw === undefined) throw new Error('the block carries no draw'); return lotOf(text.draw, CLAIMS, m); };
    box.block(); assert.equal(box.height, b.height);
    assert.equal('draw' in text, box.applied.some((m) => m.to === CLAIMS), 'a block that draws a lot carries its draw, and no other');
    const answers = b.block.orders.map((o) => { const r = box.call(o.program, o.entry, JSON.parse(o.input), o.signer); return r.ending === 0; });
    assert.deepEqual(b.reasons.map((r) => r === 0), answers, 'block ' + b.height); B.reader.known(); return b;
  };
  const same = () => {
    const all = JSON.parse(B.a.snapshotText()).pairs, of = (pairs) => pairs.filter(([k]) => /^chain\.(claims|market|plans\.[0-9a-f]+|wild)\//.test(k) && k !== 'chain.wild/by').map(([k, v]) => [k, v.replace(/"by":\d+/g, '"by":0')]);
    assert.deepEqual(of(all), of([...box.state.pairs()].sort((a, b) => (a[0] < b[0] ? -1 : 1))));
    for (const p of box.owners.keys()) assert.equal(hash(settled(B.pairs(p).length ? B.pairs(p) : [['turn', '{}']])), hash(settled(box.pairs(p).length ? box.pairs(p) : [['turn', '{}']])), 'land ' + p);
  };
  return { B, box, block, same };
}
