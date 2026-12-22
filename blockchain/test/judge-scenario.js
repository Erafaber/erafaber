// The proof of delivery 4 (blockchain/CONTRACT.md, "Proposals and validators"): a recorded
// scenario of three nodes in memory, joined by a link, on a chain whose genesis installs the seed
// ledger. Participants enrol as validators, delegate their votes, propose new things and judge
// them with scripted judges (runValidator), block after block; every node runs every block and the
// three agree on every block hash and state digest. What happens, in order (proposal numbers):
//   #1 board: proposed with nobody enrolled: home only (its author calls it, another's order and
//      another's program calling it are refused 218, a view by another too); #2 counter: with one
//      validator besides the author: home only.
//   Two validators besides the author: #3 pair, a jury of the two (no draw), both correct, one up and
//      one down, a number of each direction: each takes the value least favourable to the author;
//      #4 pair2, one approves and one refuses: refused; #5 pair3, both approve: in force.
//   Five validators: #6 board proposed again by its author: three drawn (the block carries a draw),
//      the three approve in one block (3 of 3), two of them correcting: the median; then the board
//      in force writes into other owners' inboxes (its reach is several owners' keys), which the same
//      program of mine cannot (303); a note longer than the approved number fails. #7 wall, by a
//      participant who is not enrolled, drawn in the same block as #6 (the second draw of the block):
//      approve and refuse, then a correction: 2 of 3, the two approving values, the least
//      favourable. #8 spam: two refusals with their texts: refused, its texts readable; a vote after
//      the decision (a later block) refused 321. Every refused vote: not on the jury 318, the author
//      319, a second vote 320, a number not declared 322, no such proposal 317. #9 relay depends on
//      what it holds (a seed, a thing in force); proposals that depend on what is not held (a thing
//      home only, a name that is not there): 315; refused at once: a reach of "~" keys (216), a
//      program that does not compile (104); none of them takes a number.
//   #10 note: its first juror delegates its votes to a key of its own (with the key's consent): the
//      key votes for it through runValidator; the key's other orders are refused 312, a vote without
//      `for` too; a second delegation 311, a delegation to an enrolled key 313; after the withdrawal
//      the key's votes are refused 312.
//   #11 tenth, by a participant who is not enrolled: jury of three among five; the two not drawn leave,
//      and a juror leaves after being drawn (it keeps its seat: its vote counts). A replacement before
//      a day: 323. A day in blocks passes (JUDGE.day empty blocks); with nobody else eligible: 324;
//      three enrol: the two silent seats are drawn again among them (a draw), the new jurors approve.
//   #12 board version 2, proposed by a participant who is not its author: approved, the version in
//      force replaced and retired; versions() reads both.
// The day: only the author makes the JUDGE.day empty blocks; the two other nodes, whose state is
// then the author's (an empty block changes no key: checked), are loaded from the author's snapshot
// and check every block after it. Plain ES module, the same in Node and in a browser.
//
//   const r = await judgeScenario(crypto)   {head, blocks, checks: [{what, ok, got, want}], draws, nodes}

import { Node, MemoryStorage } from '../src/node.js';
import { signOrder, makeGenesis, genesisHash, consentText, readBlock, CHAIN_REASON as R } from '../src/chain.js';
import { canon } from '../src/canon.js';
import { hash } from '../src/crypto.js';
import { JUDGE } from '../src/limits.js';
import { REASON_V2 } from '../src/box.js';
import { runValidator } from '../src/validator.js';
import { LEDGER } from './chain-ledger.js';
import { MemoryLink } from './chain-link.js';

export const JUDGE_CHAIN = 'erafaber-judge-test';
export const PEOPLE = 8;

/** The things of the scenario: their sources, reaches and declared numbers. */
export const BOARD = {
  name: 'board',
  source: `// thing.board: notes left in another participant's inbox, <to>/inbox/<sender>.
// numbers: max, the longest note (a higher max favours the author).
entry fn send(input) {
  if len(input.text) > get(numbers(), "max", 0) { fail("a note is longer than the board allows"); }
  write(join([input.to, "/inbox/", signer()], ""), input.text);
  return {sent: true};
}
// a note of the signer's in the board's own keys (input.owner: the board's owner, its reach proves it)
entry fn note(input) {
  write(join([input.owner, "/notes/", signer()], ""), input.text);
  return {noted: true};
}
view fn limits(x) { return numbers(); }
fn main(input) { return null; }
`,
  reach: { write: ['{input.to}/inbox/*', '{owner}/notes/*'] },
  numbers: [{ favours: 'higher', name: 'max', value: 280 }],
};
export const BOARD2 = { ...BOARD, source: BOARD.source.replace('fn main(input) { return null; }', 'fn main(input) { return {version: 2}; }') };
export const COUNTER = {
  name: 'counter',
  source: 'entry fn bump(x) {\n  let k = join([x.owner, "/count"], "");\n  let v = read(k);\n  if v == null { v = 0; }\n  write(k, v + numbers().step);\n  return v + numbers().step;\n}\nfn main(x) { return 0; }\n',
  reach: { write: ['{owner}/count'] },
  numbers: [{ favours: 'higher', name: 'step', value: 1 }],
};
/** A thing of one main: `body` its statements. */
export const small = (name, body, numbers) => ({ name, source: 'fn main(x) { ' + body + ' }\n', reach: {}, numbers });
export const PAIR = small('pair', 'return numbers();', [{ favours: 'higher', name: 'rate', value: 100 }, { favours: 'lower', name: 'fee', value: 10 }]);
export const PAIR2 = small('pair2', 'return 2;');
export const PAIR3 = small('pair3', 'return 3;', [{ favours: 'lower', name: 'cost', value: 7 }]);
export const WALL = small('wall', 'return numbers().cost;', [{ favours: 'lower', name: 'cost', value: 5 }]);
export const SPAM = small('spam', 'return "spam";');
export const NOTE = small('note', 'return "note";');
export const TENTH = small('tenth', 'return 10;');
export const RELAY = { name: 'relay', source: 'fn main(x) { return call("thing.board:limits", 0); }\n', reach: {}, depends: ['chain.ledger', 'thing.board'] };
/** A program of mine of participant 1 that calls the home-only counter. */
export const CALLER = { source: 'fn main(x) { return call("thing.counter:bump", {owner: x.owner}); }\n', reach: {} };

/** One text of a value for a comparison: keys sorted, undefined written as such. */
const shown = (v) => (v === undefined ? 'undefined' : Array.isArray(v) ? '[' + v.map(shown).join(',') + ']' : v !== null && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + shown(v[k])).join(',') + '}' : JSON.stringify(v));

/** The fields of a proposal of the thing p ({name, source, reach, numbers?, depends?}). */
export const propose = (p, extra = {}) => {
  const f = { kind: 'propose', name: p.name, era: 2, source: p.source, ...extra };
  if (Object.keys(p.reach).length) f.reach = p.reach;
  if (p.numbers) f.numbers = p.numbers;
  if (p.depends) f.depends = p.depends;
  return f;
};

export async function judgeKeys(crypto, n = PEOPLE, authorSeed = 'erafaber-judge-author') {
  const author = await crypto.signer(hash(authorSeed));
  const people = [];
  for (let i = 0; i < n; i++) people.push(await crypto.signer(hash('erafaber-judge-participant:' + i)));
  const delegates = [await crypto.signer(hash('erafaber-judge-delegate:0')), await crypto.signer(hash('erafaber-judge-delegate:1'))];
  return { author, people, delegates };
}
export const judgeGenesis = (author) => makeGenesis(JUDGE_CHAIN, author.pub, [LEDGER]);

/**
 * A chain of three nodes and what drives it: orders signed with each key's next sequence number,
 * blocks authored by the first node and checked by the others.
 */
export class Bench {
  constructor(crypto, keys, nodes, link, genesis, storage) {
    this.crypto = crypto; this.keys = keys; this.nodes = nodes; this.link = link; this.genesis = genesis;
    this.storage = storage; // the author's
    this.gh = genesisHash(genesis);
    this.seq = new Map();
    this.checks = [];
    this.blocks = 0;
    this.draws = [];
    this.heads = [];
    this.adapt = null; // a function of an order's fields: how a scenario of an earlier chain is played on a newer one (upgrade5.test.js)
  }
  static async create(crypto, keys = null) {
    keys = keys || await judgeKeys(crypto);
    const genesis = judgeGenesis(keys.author);
    const storage = new MemoryStorage();
    const a = await Node.create({ genesis, signer: keys.author, crypto, storage });
    const b = await Node.create({ genesis, crypto }), c = await Node.create({ genesis, crypto });
    return new Bench(crypto, keys, [a, b, c], new MemoryLink().join(a).join(b).join(c), genesis, storage);
  }
  get a() { return this.nodes[0]; }
  p(i) { return this.keys.people[i]; }
  pub(i) { return this.keys.people[i].pub; }
  check(what, got, want) { const ok = shown(got) === shown(want); this.checks.push({ what, ok, got, want }); return ok; }
  /** Signs (with the signer's next sequence number, as the author's node counts it) and submits; throws when the queue refuses. */
  async order(signer, fields) {
    const r = await this.offer(signer, fields);
    if (!r.ok) throw new Error('the queue refused an order of the scenario: ' + r.why + ' ' + (r.text || '') + ' ' + canon(fields).slice(0, 200));
    return r;
  }
  /** Signs and submits; the queue's answer. */
  async offer(signer, fields) {
    const o = await signOrder(signer, this.gh, await this.a.nextSeq(signer.pub), this.adapt === null ? fields : this.adapt(fields));
    return this.a.submit(o);
  }
  /** The next block: authored by the first node, checked by the others; they must agree. Its receipts' reasons. */
  async block() {
    const r = await this.a.author();
    const answers = await this.link.publish(this.a, r.text);
    const b = readBlock(r.text).block;
    const heads = this.nodes.map((n) => n.head);
    const agree = answers.every((x) => x.ok) && heads.every((h) => h.hash === heads[0].hash && h.state === heads[0].state);
    if (!agree) this.check('the three nodes agree on block ' + r.height, answers.map((x) => x.ok ? 'ok' : x.why + ' ' + (x.text || '')), answers.map(() => 'ok'));
    this.blocks++;
    this.heads.push(heads[0].hash + ' ' + heads[0].state);
    if (b.draw !== undefined) this.draws.push(r.height);
    return { height: r.height, reasons: b.receipts.map((x) => x.reason), endings: b.receipts.map((x) => x.ending), draw: b.draw !== undefined, block: b };
  }
  /** A judge that answers from a table by proposal number (null: no vote now). */
  static judge(table) { return (p) => (table[p.proposal] === undefined ? null : table[p.proposal]); }
  /** Each named validator votes through runValidator with its table. */
  async votes(list) {
    const out = [];
    for (const [signer, table] of list) out.push(...await runValidator(this.a, signer, Bench.judge(table)));
    return out;
  }
  call(i, program, entry, input) { const f = { kind: 'call', program, input: JSON.stringify(input) }; if (entry !== 'main') f.entry = entry; return this.order(this.p(i), f); }
}

/** What engines.mjs and judge-record.mjs compare: {height, hash, state, heads (the hash of every block's "hash state"), failed: the checks that failed}. */
export async function judgeSummary(crypto) {
  const r = await judgeScenario(crypto);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) };
}

/** The recorded scenario; `day`: how many empty blocks make the day (JUDGE.day: the chain's). */
export async function judgeScenario(crypto, { day = JUDGE.day } = {}) {
  const B = await Bench.create(crypto);
  const P = (i) => B.p(i), pub = (i) => B.pub(i);
  const enrol = (i, on = true) => B.order(P(i), { kind: 'enrol', on });
  const juryOf = async (n) => (await B.a.proposal(n)).jury.map((s) => s.validator);
  const index = (who) => B.keys.people.findIndex((k) => k.pub === who);

  // #1 board, home only with nobody enrolled
  await B.order(P(0), propose(BOARD));
  let b = await B.block();
  B.check('#1 board with nobody enrolled is home only', [b.reasons, (await B.a.proposal(1)).state], [[0], 'home only']);
  await B.call(0, 'thing.board', 'note', { owner: pub(0), text: 'mine' });
  await B.call(1, 'thing.board', 'note', { owner: pub(1), text: 'yours?' });
  await B.order(P(1), { kind: 'install', name: 'caller', size: 'mine', era: 2, source: CALLER.source });
  await enrol(1);
  b = await B.block();
  B.check('home only: its author\'s order runs it (within the author\'s part), another\'s is refused 218', b.reasons, [0, REASON_V2.homeOnly, 0, 0]);
  B.check('home only: the note is in the author\'s own keys', B.a.read(pub(0) + '/notes/' + pub(0)), '"mine"');
  B.check('home only: a view by another is refused 218, by its author it reads the declared numbers', [(await B.a.view('thing.board', 'limits', '0', pub(1))).reason, (await B.a.view('thing.board', 'limits', '0', pub(0))).result], [REASON_V2.homeOnly, '{"max":280}']);

  // #2 counter, home only with one validator besides its author
  await B.order(P(0), propose(COUNTER));
  b = await B.block();
  B.check('#2 counter with one validator besides its author is home only', [b.reasons, (await B.a.proposal(2)).state, (await B.a.proposal(2)).jury], [[0], 'home only', []]);
  await B.call(0, pub(1) + '.caller', 'main', { owner: pub(0) });
  await B.call(1, pub(1) + '.caller', 'main', { owner: pub(1) });
  b = await B.block();
  B.check('home only through another program: the author\'s order runs it, another\'s faults 218', [b.endings, b.reasons, B.a.read(pub(0) + '/count')], [[0, 1], [0, REASON_V2.homeOnly], '1']);

  // a jury of two: exactly two validators besides the author
  await enrol(2);
  b = await B.block();
  await B.order(P(0), propose(PAIR));
  await B.order(P(0), propose(PAIR2));
  await B.order(P(0), propose(PAIR3));
  b = await B.block();
  const two = [pub(1), pub(2)].sort();
  B.check('#3 to #5 with two validators besides the author: a jury of the two, nothing drawn', [b.reasons, b.draw, (await juryOf(3)).sort(), (await juryOf(4)).sort(), (await juryOf(5)).sort()], [[0, 0, 0], false, two, two, two]);
  const sent = await B.votes([
    [P(1), { 3: { verdict: 'correct', numbers: [{ name: 'rate', value: 90 }, { name: 'fee', value: 8 }] }, 4: { verdict: 'approve' }, 5: { verdict: 'approve' } }],
    [P(2), { 3: { verdict: 'correct', numbers: [{ name: 'rate', value: 110 }, { name: 'fee', value: 12 }] }, 4: { verdict: 'refuse', missing: 'pair2 returns 2 and says nothing of what it is for' }, 5: { verdict: 'approve' } }],
  ]);
  B.check('runValidator sends one vote a waiting proposal', sent.map((x) => [x.proposal, x.ok]), [[3, true], [4, true], [5, true], [3, true], [4, true], [5, true]]);
  B.check('runValidator does not send again what is in the queue', await runValidator(B.a, P(1), () => ({ verdict: 'approve' })), []);
  b = await B.block();
  const p3 = await B.a.proposal(3), p4 = await B.a.proposal(4), p5 = await B.a.proposal(5);
  B.check('jury of two, a correction in each direction: each number the value least favourable to the author', [p3.state, p3.approved, (await B.a.versions('thing.pair'))[0].numbers], ['approved', [{ name: 'rate', value: 90 }, { name: 'fee', value: 12 }], { fee: 12, rate: 90 }]);
  B.check('jury of two with one refusal: refused, its text kept', [p4.state, p4.jury.map((s) => s.vote.missing).filter(Boolean), await B.a.versions('thing.pair2')], ['refused', ['pair2 returns 2 and says nothing of what it is for'], null]);
  B.check('jury of two approving: in force with the declared numbers', [p5.state, p5.approved], ['approved', [{ name: 'cost', value: 7 }]]);
  await B.call(3, 'thing.pair', 'main', 0);
  b = await B.block();
  B.check('a thing in force is callable by every participant', b.reasons, [0]);

  // five validators: juries of three drawn
  for (const i of [3, 4, 5]) await enrol(i);
  b = await B.block();
  await B.order(P(0), propose(BOARD));
  await B.order(P(6), propose(WALL));
  b = await B.block();
  const j6 = await juryOf(6), j7 = await juryOf(7);
  B.check('#6 board proposed again and #7 wall: three drawn each, the block carries its draw', [b.reasons, b.draw, j6.length, j7.length, j6.includes(pub(0)), j7.includes(pub(6))], [[0, 0], true, 3, 3, false, false]);
  // #6: the three approve in one block, two correcting max: the median
  await B.votes([[P(index(j6[0])), { 6: { verdict: 'approve' } }], [P(index(j6[1])), { 6: { verdict: 'correct', numbers: [{ name: 'max', value: 240 }] } }], [P(index(j6[2])), { 6: { verdict: 'correct', numbers: [{ name: 'max', value: 250 }] } }]]);
  // #7: one approves, one refuses
  await B.votes([[P(index(j7[0])), { 7: { verdict: 'approve' } }], [P(index(j7[1])), { 7: { verdict: 'refuse', missing: 'what is the wall for?' } }]]);
  b = await B.block();
  const p6 = await B.a.proposal(6);
  B.check('#6 approved 3 of 3 in one block: max is the median of 280, 240 and 250', [b.reasons, p6.state, p6.jury.map((s) => s.vote.verdict), p6.approved], [[0, 0, 0, 0, 0], 'approved', ['approve', 'correct', 'correct'], [{ name: 'max', value: 250 }]]);
  B.check('#7 waits: one approval, one refusal', (await B.a.proposal(7)).state, 'waiting');
  B.check('the board in force for everyone, with the approved number', (await B.a.view('thing.board', 'limits', '0', pub(5))).result, '{"max":250}');
  // the board writes into other owners' inboxes: no program of mine can
  await B.call(1, 'thing.board', 'send', { to: pub(2), text: 'hello from 1' });
  await B.call(3, 'thing.board', 'send', { to: pub(4), text: 'hello from 3' });
  await B.call(5, 'thing.board', 'send', { to: pub(1), text: 'x'.repeat(251) });
  await B.order(P(1), { kind: 'install', name: 'board', size: 'mine', era: 2, source: BOARD.source, reach: BOARD.reach });
  await B.votes([[P(index(j7[2])), { 7: { verdict: 'correct', numbers: [{ name: 'cost', value: 9 }] } }]]);
  b = await B.block();
  B.check('the board writes into two other owners\' inboxes; a note longer than the approved max fails; the same program of mine is refused 303', [b.reasons, B.a.read(pub(2) + '/inbox/' + pub(1)), B.a.read(pub(4) + '/inbox/' + pub(3)), B.a.read(pub(1) + '/inbox/' + pub(5))], [[0, 0, REASON_V2.failed, R.reachNotMine, 0], '"hello from 1"', '"hello from 3"', undefined]);
  const p7 = await B.a.proposal(7);
  B.check('#7 approved 2 of 3: cost is the less favourable to the author of the two approving values', [p7.state, p7.approved, (await B.a.versions('thing.wall'))[0].author], ['approved', [{ name: 'cost', value: 9 }], pub(6)]);

  // #8 spam: refused by two, with their texts; a vote after the decision; every refused vote
  await B.order(P(7), propose(SPAM));
  b = await B.block();
  const j8 = await juryOf(8);
  await B.votes([[P(index(j8[0])), { 8: { verdict: 'refuse', missing: 'it does nothing but say spam' } }], [P(index(j8[1])), { 8: { verdict: 'refuse', missing: 'no use to anyone' } }]]);
  const outsider = [1, 2, 3, 4, 5].find((i) => !j8.includes(pub(i)));
  await B.order(P(outsider), { kind: 'vote', proposal: 8, verdict: 'approve' });
  await B.order(P(7), { kind: 'vote', proposal: 8, verdict: 'approve' });
  await B.order(P(index(j8[0])), { kind: 'vote', proposal: 8, verdict: 'approve' });
  await B.order(P(index(j8[2])), { kind: 'vote', proposal: 8, verdict: 'correct', numbers: [{ name: 'nothing', value: 1 }] });
  await B.order(P(1), { kind: 'vote', proposal: 99, verdict: 'approve' });
  b = await B.block();
  B.check('refused votes: not on the jury 318, by the author 319, a second vote 320, a number not declared 322, no such proposal 317', b.reasons, [0, 0, R.notOnJury, R.ownProposal, R.votedAlready, R.notDeclared, R.noProposal]);
  await B.order(P(index(j8[2])), { kind: 'vote', proposal: 8, verdict: 'approve' });
  b = await B.block();
  const p8 = await B.a.proposal(8);
  B.check('#8 refused 2 of 3, its texts kept for its author; a vote in a later block refused 321', [p8.state, p8.jury.filter((s) => s.vote).map((s) => s.vote.missing), b.reasons], ['refused', ['it does nothing but say spam', 'no use to anyone'], [R.decided]]);

  // dependencies, and proposals refused at once
  await B.order(P(4), propose(RELAY));
  await B.order(P(0), propose({ ...small('bad', 'return 0;'), depends: ['thing.counter'] }));
  await B.order(P(0), propose({ ...small('bad', 'return 0;'), depends: ['thing.nothing'] }));
  await B.order(P(0), propose({ ...small('peek', 'return 0;'), reach: { read: ['~prop/*'] } }));
  await B.order(P(0), propose(small('broken', 'return (;')));
  b = await B.block();
  B.check('dependencies held (a seed, a thing in force) and not (a thing home only, no such name): 315; a reach of ~ keys 216; a program that does not compile 104', b.reasons, [0, R.notHeld, R.notHeld, REASON_V2.hiddenKey, REASON_V2.syntax]);
  const relay = (await B.a.proposal(9));
  B.check('#9 relay records the ids of what it depends on', relay.depends.map((d) => d.name), ['chain.ledger', 'thing.board']);
  const w9 = (await B.a.waiting(relay.jury[0].validator)).find((x) => x.proposal === 9);
  B.check('what a validator reads: source, reach, numbers, dependencies with their ids and sources, the author, the block of the draw', [w9.source === RELAY.source, w9.author, w9.depends.map((d) => [d.name, d.source === LEDGER.source || d.source === BOARD.source]), w9.drawn, w9.jury], [true, pub(4), [['chain.ledger', true], ['thing.board', true]], b.height, 3]);

  // #10 note: its first juror delegates its votes
  await B.order(P(6), propose(NOTE));
  b = await B.block();
  const j10 = await juryOf(10), J = P(index(j10[0])), D = B.keys.delegates[0], E = B.keys.delegates[1];
  const delegateTo = async (from, key) => B.order(from, { kind: 'delegate', key: key.pub, consent: await key.sign(consentText(B.gh, from.pub, await B.a.nextSeq(from.pub))) });
  const unconsented = await B.offer(J, { kind: 'delegate', key: E.pub, consent: await E.sign(consentText(B.gh, J.pub, 999)) });
  B.check('a delegation without the key\'s consent to it is no order', unconsented, { ok: false, why: 'signature' });
  await delegateTo(J, D);
  b = await B.block();
  await delegateTo(J, E);
  await delegateTo(P(7), P(index(j10[1])));
  b = await B.block();
  B.check('a second delegation 311; a delegation to an enrolled key 313', b.reasons, [R.hasDelegate, R.badDelegate]);
  const viaKey = await B.a.waiting(D.pub);
  B.check('the delegated key reads its participant\'s waiting proposals', [viaKey.map((x) => x.proposal).includes(10), viaKey.every((x) => x.for === J.pub)], [true, true]);
  B.check('the same list as its participant\'s', viaKey, await B.a.waiting(J.pub));
  const byKey = await runValidator(B.a, D, Bench.judge({ 9: { verdict: 'approve' }, 10: { verdict: 'approve' } }));
  await B.order(D, { kind: 'install', name: 'x', size: 'mine', era: 2, source: 'fn main(x) { return 0; }' });
  await B.order(D, { kind: 'vote', proposal: 10, verdict: 'approve' });
  b = await B.block();
  B.check('the delegated key votes for its participant; its other orders and a vote without for are refused 312', [byKey.every((x) => x.ok), b.reasons.slice(-2), (await B.a.proposal(10)).jury[0].vote.by], [true, [R.votesOnly, R.votesOnly], D.pub]);
  await B.order(J, { kind: 'revoke' });
  b = await B.block();
  const left = (await B.a.waiting(J.pub)).map((x) => x.proposal);
  await B.order(D, { kind: 'vote', proposal: left.length ? left[0] : 10, verdict: 'approve', for: J.pub });
  b = await B.block();
  B.check('after the withdrawal the key\'s vote is refused 312', b.reasons, [R.votesOnly]);
  B.check('validator(): the withdrawal undone both ways', [await B.a.validator(J.pub), await B.a.validator(D.pub)], [{ delegate: null, delegateOf: null, enrolled: true }, { delegate: null, delegateOf: null, enrolled: false }]);

  // #11 tenth: replacement after a day of silence, and none when nobody else is eligible
  await B.order(P(7), propose(TENTH));
  b = await B.block();
  const j11 = await juryOf(11), drawn = b.height;
  const spare = [1, 2, 3, 4, 5].filter((i) => !j11.includes(pub(i)));
  for (const i of spare) await enrol(i, false);
  await enrol(index(j11[0]), false);
  await B.order(P(7), { kind: 'replace', proposal: 11 });
  b = await B.block();
  B.check('the two not drawn and a juror leave; a replacement before a day: 323', b.reasons, [0, 0, 0, R.notADay]);
  await B.votes([[P(index(j11[0])), { 11: { verdict: 'approve' } }]]);
  b = await B.block();
  B.check('a juror who left after the draw keeps its seat: its vote counts', [(await B.a.proposal(11)).jury[0].vote.verdict, (await B.a.validator(j11[0])).enrolled], ['approve', false]);
  // a day passes: the author alone makes the empty blocks; the others take its snapshot
  const st = B.nodes.map((n) => n.head.state);
  for (let i = 0; i < day; i++) await B.a.author();
  B.check('a day of empty blocks changes no key', B.a.head.state, st[0]);
  const snap = B.a.snapshotText();
  for (let k = 1; k < 3; k++) {
    const storage = new MemoryStorage();
    await storage.put('snapshot', snap);
    const n = await Node.load({ genesis: B.genesis, crypto, storage });
    B.check('node ' + k + ' loads the author\'s snapshot after the day: the state it had', n.head.state, st[k]);
    B.nodes[k] = n;
  }
  B.link.nodes = B.nodes;
  B.check('a day in blocks has passed since the draw', B.a.head.height - drawn >= JUDGE.day || day < JUDGE.day, true);
  await B.order(P(7), { kind: 'replace', proposal: 11 });
  b = await B.block();
  B.check('a day later, nobody else eligible: no replacement, 324', b.reasons, [R.nobodyElse]);
  for (const i of [6, ...spare]) await enrol(i);
  b = await B.block();
  await B.order(P(0), { kind: 'replace', proposal: 11 });
  b = await B.block();
  const p11 = await B.a.proposal(11), fresh = p11.jury.slice(1).map((s) => s.validator);
  B.check('a day later with three others eligible: the two silent seats drawn again among them (a draw), the juror who voted kept', [b.reasons, b.draw, p11.jury[0].validator, fresh.every((v) => [6, ...spare].map(pub).includes(v)), p11.jury.slice(1).every((s) => s.drawn === b.height)], [[0], true, j11[0], true, true]);
  await B.votes(fresh.map((v) => [P(index(v)), { 11: { verdict: 'approve' } }]));
  b = await B.block();
  B.check('the new jurors decide #11', (await B.a.proposal(11)).state, 'approved');

  // #12 board version 2, by a participant who is not its author
  await B.order(P(5), propose(BOARD2));
  b = await B.block();
  const j12 = await juryOf(12);
  await B.votes(j12.slice(0, 2).map((v) => [P(index(v)), { 12: { verdict: 'approve' } }]));
  b = await B.block();
  const vs = await B.a.versions('thing.board');
  B.check('#12 a new version by another author: in force, the one it replaces retired', [(await B.a.proposal(12)).state, vs.map((v) => [v.version, v.state, v.author])], ['approved', [[1, 'retired', pub(0)], [2, 'in force', pub(5)]]]);
  await B.call(2, 'thing.board', 'main', 0);
  b = await B.block();
  B.check('a call by name runs the version in force', b.reasons, [0]);

  return { head: B.a.head, blocks: B.blocks, checks: B.checks, draws: B.draws, heads: B.heads, bench: B };
}
