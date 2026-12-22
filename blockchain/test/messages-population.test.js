// Populations of small programs that read, purely call and message each other on a chain of version 5
// (blockchain/CONTRACT.md row 9a): nothing a run gives depends on what other programs did earlier in the same block, so
// the state digest after every block is the same whatever the order of the orders within it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '../src/crypto.js';
import { signOrder } from '../src/chain.js';
import { lcg } from './samples.js';
import { installMine, messageBench } from './message-programs.js';

const PROGRAMS = 100, BLOCKS = 5;
/** Each keeps one number, `at`: what it reads, what pure calls give and each message it applies are folded in, in order. */
const CELL = {
  source: `fn fold(h, v) { return (h * 31 + v) % 1000003; }
fn at(p) { return join([p, "/at"], ""); }
fn mine() { let k = at(self()); if exists(k) { return read(k); } return 1; }
view fn seen(x) { let s = 0; for i in range(0, len(x)) { let k = at(x[i]); if exists(k) { s = fold(s, read(k)); } } return fold(s, mine()); }
entry fn turn(x) {
  let h = mine();
  for i in range(0, len(x.reads)) { let k = at(x.reads[i]); if exists(k) { h = fold(h, read(k)); } }
  write(at(self()), h);
  for i in range(0, len(x.calls)) { h = fold(h, call(join([x.calls[i], ":seen"], ""), x.reads)); }
  let r = attempt(join([x.calls[0], ":turn"], ""), x);
  h = fold(h, r.reason);
  for i in range(0, len(x.sends)) { h = fold(h, send(x.sends[i], h, null)); }
  h = fold(h, len(sent(x.ask).state));
  write(at(self()), h);
  return h;
}
entry fn take(v) { write(at(self()), fold(fold(mine(), v), len(stamp().from) + stamp().number)); if v % 7 == 0 { fail("not this one"); } return 0; }
fn main(x) { return 0; }
`,
  reach: { read: ['*'], write: ['{self}/at'] },
  inbox: { entry: 'take', fuel: 1000, queue: 4, sender: 2 },
};

async function play(seed, order) {
  const B = await messageBench(ed25519, { name: 'population ' + seed, people: PROGRAMS, count: 1 });
  const random = lcg(seed), other = (i) => B.pub((i + 1 + random() % (PROGRAMS - 1)) % PROGRAMS) + '.cell';
  const shuffle = lcg(1000 + order);
  for (let i = 0; i < PROGRAMS; i++) await B.order(B.p(i), installMine('cell', CELL));
  await B.block();
  const digests = [], said = { applied: 0, lost: 0, refused: 0 };
  for (let h = 0; h < BLOCKS; h++) {
    const list = [];
    for (let i = 0; i < PROGRAMS; i++) {
      const pick = () => other(i), turn = { ask: 1 + h, calls: [pick(), pick()], reads: [pick(), pick(), pick()], sends: [pick(), pick(), pick()] };
      list.push(await signOrder(B.p(i), B.gh, await B.a.nextSeq(B.pub(i)), { kind: 'call', program: B.pub(i) + '.cell', entry: 'turn', input: JSON.stringify(turn) }));
    }
    if (order === 1) list.reverse();
    else if (order > 1) for (let i = list.length - 1; i > 0; i--) { const j = shuffle() % (i + 1); [list[i], list[j]] = [list[j], list[i]]; }
    for (const o of list) assert.equal((await B.a.submit(o)).ok, true);
    const b = await B.block();
    assert.ok(b.reasons.length === PROGRAMS && b.reasons.every((r) => r === 0), 'block ' + b.height + ': ' + b.reasons.filter((r) => r).join());
    digests.push(B.a.head.state);
    const m = b.block.messages;
    said.refused += m.refused.length; said.lost += m.lost.length; said.applied += m.runs.reduce((s, r) => s + r.count, 0) - m.lost.length;
  }
  return { digests, said, hash: B.a.head.hash };
}

for (const seed of [1, 2, 3]) {
  test(`a population of ${PROGRAMS} programs, seed ${seed}: the same state digest after each of ${BLOCKS} blocks in four orders of their orders`, { timeout: 60000 }, async () => {
    const first = await play(seed, 0);
    assert.ok(first.said.applied > 500 && first.said.lost > 20 && first.said.refused > 5, 'messages of every fate: ' + JSON.stringify(first.said));
    for (const order of [1, 2, 3]) {
      const r = await play(seed, order);
      assert.deepEqual(r.digests, first.digests, 'order ' + order);
      assert.deepEqual(r.said, first.said);
      assert.notEqual(r.hash, first.hash, 'the blocks do differ');
    }
  });
}
