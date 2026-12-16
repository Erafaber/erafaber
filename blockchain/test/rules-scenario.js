// The proof of delivery 5 (blockchain/CONTRACT.md, "A rule of all"): a recorded scenario of three
// nodes in memory, joined by a link, on a chain of version 2 whose day is DAY blocks (so the active
// window is 35 blocks, a vote 15 and the delay 5), its genesis holding the seed ledger and a charter.
// Every node runs every block and the three agree on every block hash and state digest. In order:
//   block 1: p0..p5 and p9 claim coins: 7 active from block 2.
//   #1 (block 2) chain.ledger version 2 (the seed replaced; it adds a view `version`), by p0; electorate 7.
//      p6 claims in the same block: active only after it, its ballot refused 333 and the count stays 7.
//      Block 3: four yes; p7 (never active) 333, a second ballot 320, a jury's vote for it 332. Block 4: the
//      fifth yes approves it (more than 2/3 of 7), a sixth in the same block counts; block 5: a ballot after
//      the end 321. In force at block 9 exactly (4 + one day): at block 8 the old version answers, at 9 the
//      new one, reading the balances the old one wrote, the old version retired.
//   #2 weather, #3 spin, #4 fault (block 10): rules that run at every block, by p1, p2, p3; a second
//      proposal of weather 327, a proposal by p8 (not active) 326, one that does not compile 104, and #5,
//      a thing (a jury's proposal: home only), whose ballot is refused 331. Approved at block 11 by 7 of 9,
//      in force at 16: from then every block starts with fault (it faults: nothing kept), spin (out of
//      fuel: nothing kept) and weather (a counter and a weather value that p1's program of mine reads),
//      each with its ending, reason and fuel in the block's record.
//   Block 50: p0..p5 act again (p5 delegates its votes to a key); 51: a delegation to an active key 313.
//   #6 the charter, #7 quiet, #8 little, #9 spin version 2 (it no longer runs at every block), block 60,
//      electorate 6 (p9, active until block 40, is not counted; its ballot is refused 333). Block 61: the
//      charter approved by five, one of them the delegated key; quiet gets exactly 2/3 (4 of 6); little
//      one yes; spin 2 approved. 62: the delegation withdrawn; 63: the key's ballot refused 312. At 66 the
//      charter is version 2 and spin stops running; at 75 quiet and little end refused on time.
//   Late nodes: one that ran nothing replays every block, and two loaded from the author's snapshots
//   (block 3, in the middle of #1; block 61, in the middle of #6 to #9) take the blocks after: each
//   reaches the same head, the same votes (electorate, counts, activation block) and the same rules.
// Plain ES module, the same in Node and in a browser.
//
//   const r = await rulesScenario(crypto)   {head, blocks, checks: [{what, ok, got, want}], heads, bench, texts}

import { Node, MemoryStorage } from '../src/node.js';
import { makeGenesis, consentText, CHAIN_REASON as R } from '../src/chain.js';
import { canon } from '../src/canon.js';
import { hash } from '../src/crypto.js';
import { REASON_V2, ENDING } from '../src/box.js';
import { LEDGER, LEDGER_SOURCE, LEDGER_REACH, LEDGER_NAME, COIN, balanceKey } from './chain-ledger.js';
import { MemoryLink } from './chain-link.js';
import { Bench, judgeKeys, propose as proposeThing, small } from './judge-scenario.js';

export const RULES_CHAIN = 'erafaber-rules-test';
export const DAY = 5;
export const PEOPLE = 10;
export const CHARTER_1 = 'The charter of the test chain, version 1: approve what is possible in reality.\n';
export const CHARTER_2 = 'The charter of the test chain, version 2: approve what is possible in reality, and refuse a rule that takes from anyone.\n';

/** The rules of the scenario. */
export const LEDGER2 = { name: 'ledger', source: LEDGER_SOURCE.replace('view fn main(x)', '// version 2: tells its version\nview fn version(x) { return 2; }\nview fn main(x)'), reach: LEDGER_REACH };
export const WEATHER = {
  name: 'weather',
  source: `// chain.weather: a small weather value of the world, set by the chain at the start of every block.
fn main(x) {
  if signer() != "chain" { fail("only the chain sets the weather"); }
  let n = read("chain/weather/blocks");
  if n == null { n = 0; }
  write("chain/weather/blocks", n + 1);
  write("chain/weather/now", {height: x.height, rain: (x.height * 7) % 10});
  return n + 1;
}
view fn now(x) { return read("chain/weather/now"); }
`,
  reach: { write: ['chain/weather/*'] },
  every: true,
};
export const SPIN = { name: 'spin', source: 'fn main(x) {\n  write("chain/spin/at", x.height);\n  let i = 0;\n  while true { i = i + 1; }\n}\n', reach: { write: ['chain/spin/*'] }, every: true };
export const SPIN2 = { name: 'spin', source: 'fn main(x) { return 0; }\n// spin version 2: it does nothing, and does not run at every block\n', reach: {} };
export const FAULT = { name: 'fault', source: 'fn main(x) {\n  write("chain/fault/at", x.height);\n  fail("a rule that faults");\n}\n', reach: { write: ['chain/fault/*'] }, every: true };
export const QUIET = { name: 'quiet', source: 'fn main(x) { return "quiet"; }\n', reach: {} };
export const LITTLE = { name: 'little', source: 'fn main(x) { return "little"; }\n', reach: {} };
/** A program of mine that reads the weather through the rule's view. */
export const UMBRELLA = { source: 'fn main(x) {\n  let w = call("chain.weather:now", 0);\n  write(join([x.owner, "/umbrella"], ""), w.rain > 5);\n  return w;\n}\n', reach: { write: ['{owner}/*'] } };

/** The fields of a proposal of the rule r ({name, source, reach, every?, depends?}). */
export const proposeRule = (r) => {
  const f = { kind: 'propose', size: 'rule', name: r.name, era: 2, source: r.source };
  if (Object.keys(r.reach).length) f.reach = r.reach;
  if (r.every) f.every = true;
  if (r.depends) f.depends = r.depends;
  return f;
};
export const proposeCharter = (text) => ({ kind: 'propose', size: 'charter', text });
export const yes = (n, extra = {}) => ({ kind: 'ballot', proposal: n, choice: 'yes', ...extra });
export const no = (n, extra = {}) => ({ kind: 'ballot', proposal: n, choice: 'no', ...extra });

export const rulesGenesis = (author, day = DAY) => makeGenesis(RULES_CHAIN, author.pub, [LEDGER], { chain: 2, day, charter: CHARTER_1 });

/** Three nodes on a chain of version 2 (Bench of judge-scenario.js), a fourth that runs nothing until asked. */
export async function rulesBench(crypto, day = DAY) {
  const keys = await judgeKeys(crypto, PEOPLE, 'erafaber-rules-author');
  const genesis = rulesGenesis(keys.author, day);
  const storage = new MemoryStorage();
  const a = await Node.create({ genesis, signer: keys.author, crypto, storage });
  const b = await Node.create({ genesis, crypto }), c = await Node.create({ genesis, crypto });
  return new Bench(crypto, keys, [a, b, c], new MemoryLink().join(a).join(b).join(c), genesis, storage);
}

/** The votes of all as a node keeps them, for comparing nodes: proposal records 1 .. n. */
export async function votesOf(node, n) {
  const out = [];
  for (let k = 1; k <= n; k++) out.push(await node.proposal(k));
  return out;
}

/** What engines.mjs and rules-record.mjs compare: {height, hash, state, heads, checks, failed}. */
export async function rulesSummary(crypto) {
  const r = await rulesScenario(crypto);
  return { height: r.head.height, hash: r.head.hash, state: r.head.state, heads: hash(r.heads.join('\n')), checks: r.checks.length, failed: r.checks.filter((c) => !c.ok).map((c) => c.what) };
}

export async function rulesScenario(crypto) {
  const B = await rulesBench(crypto);
  const P = (i) => B.p(i), pub = (i) => B.pub(i), a = B.a;
  const D = B.keys.delegates[0];
  const claim = (i) => B.call(i, LEDGER_NAME, 'claim', {});
  const rule = (i, r) => B.order(P(i), proposeRule(r));
  const ballot = (i, f) => B.order(P(i), f);
  const until = async (h) => { while (a.head.height < h - 1) await B.block(); }; // the next block is h
  const coins = (who) => Number(a.read(balanceKey(who, COIN)) || 0);
  const snaps = {};
  const versionsOf = async (name) => (await a.versions(name)).map((v) => [v.version, v.state]);

  // block 1: seven claim coins
  for (const i of [0, 1, 2, 3, 4, 5, 9]) await claim(i);
  let b = await B.block();
  B.check('block 1: nobody is active at it; seven are at block 2', [(await a.active()).count, (await a.activeList()).participants], [7, [0, 1, 2, 3, 4, 5, 9].map(pub).sort()]);

  // #1: chain.ledger version 2, electorate 7; p6 becomes active in the same block
  const seedId = (await a.versions(LEDGER_NAME))[0].id;
  await rule(0, LEDGER2);
  await claim(6);
  b = await B.block();
  let p1 = await a.proposal(1);
  B.check('#1 chain.ledger version 2 by an active participant: open, electorate 7 (the count at its block), ends a vote later, replaces the seed', [b.reasons, p1.state, p1.electorate, p1.ends, p1.replaces, p1.size, p1.name], [[0, 0], 'open', 7, 2 + 3 * DAY, seedId, 'rule', 'ledger']);
  B.check('p6, active from block 3, makes the count 8 but not the electorate', [(await a.active()).count, (await a.active(pub(6))).active, (await a.proposal(1)).electorate], [8, true, 7]);
  snaps.three = a.snapshotText();

  // block 3: four yes; refused ballots
  for (const i of [0, 1, 2, 3]) await ballot(i, yes(1));
  await ballot(6, yes(1));
  await ballot(1, no(1));
  await B.order(P(2), { kind: 'vote', proposal: 1, verdict: 'approve' });
  await ballot(7, yes(1));
  b = await B.block();
  B.check('block 3: four yes; refused: active only after the proposal 333, a second ballot 320, a jury\'s vote for a vote of all 332, never active 333', b.reasons, [0, 0, 0, 0, R.notInElectorate, R.votedAlready, R.notAJury, R.notInElectorate]);
  p1 = await a.proposal(1);
  B.check('four yes of seven is not more than 2/3: open', [p1.state, p1.yes, p1.no], ['open', 4, 0]);
  B.check('what p6 and p5 read: p5 has the ballot to answer, p6 none', [(await a.ballots(pub(5))).map((x) => [x.proposal, x.name, x.replaces.id === seedId, x.source === LEDGER2.source]), await a.ballots(pub(6))], [[[1, LEDGER_NAME, true, true]], []]);

  // block 4: the fifth yes approves; a sixth in the same block counts
  await ballot(4, yes(1));
  await ballot(5, yes(1));
  b = await B.block();
  p1 = await a.proposal(1);
  B.check('block 4: approved by the fifth yes (more than 2/3 of 7), in force at 4 + a day; the sixth yes of that block counts', [b.reasons, p1.state, p1.decided, p1.at, p1.yes], [[0, 0], 'approved', 4, 4 + DAY, 6]);
  await ballot(9, yes(1));
  b = await B.block();
  B.check('block 5: a ballot after the end 321', b.reasons, [R.decided]);

  // until block 8 the version in force before answers
  await until(9);
  B.check('at block 8 the seed is still in force: its view version does not exist', [await versionsOf(LEDGER_NAME), (await a.view(LEDGER_NAME, 'version', '0')).reason], [[[1, 'in force']], REASON_V2.noEntry]);
  b = await B.block();
  B.check('at block 9, exactly a day after the vote ended: version 2 in force, the seed retired; one vote a name is free again', [b.height, await versionsOf(LEDGER_NAME), (await a.view(LEDGER_NAME, 'version', '0')).result, (await a.proposal(1)).state, (await a.rules()).open], [9, [[1, 'retired'], [2, 'in force']], '2', 'in force', []]);
  B.check('the new ledger reads the balances the old one wrote', (await a.view(LEDGER_NAME, 'balance', JSON.stringify({ holder: pub(1), thing: COIN }))).result, '1000');

  // block 10: rules that run at every block, and proposals refused at once
  await rule(1, WEATHER);
  await rule(2, SPIN);
  await rule(3, FAULT);
  await rule(4, { ...WEATHER, source: WEATHER.source + '// another weather\n' });
  await rule(8, QUIET);
  await rule(5, { name: 'broken', source: 'fn main(x) { return (; }\n', reach: {} });
  await B.order(P(6), proposeThing(small('cup', 'return 1;')));
  await B.call(1, LEDGER_NAME, 'move', { to: pub(2), thing: COIN, amount: 50 });
  b = await B.block();
  B.check('block 10: three rules proposed; a second vote on weather 327, a proposal by one never active 326, one that does not compile 104; a thing; a move through the new ledger', b.reasons, [0, 0, 0, R.voteOpen, R.notActive, REASON_V2.syntax, 0, 0]);
  B.check('electorate 9 (p0..p7 and p9); the move took the old balances on', [(await a.proposal(2)).electorate, coins(pub(1)), coins(pub(2))], [9, 950, 1050]);
  // block 11: 7 of 9 approve the three; a ballot for the thing (a jury's proposal) 331
  for (const n of [2, 3, 4]) for (const i of [0, 1, 2, 3, 4, 5, 6]) await ballot(i, yes(n));
  await ballot(7, yes(5));
  await B.order(P(1), { kind: 'install', name: 'umbrella', size: 'mine', era: 2, source: UMBRELLA.source, reach: UMBRELLA.reach });
  b = await B.block();
  B.check('block 11: 21 ballots; a ballot for a jury\'s proposal 331', [b.reasons.filter((x) => x === 0).length, b.reasons[21]], [22, R.notAVoteOfAll]);
  const approved = [];
  for (const n of [2, 3, 4]) { const p = await a.proposal(n); approved.push([p.state, p.yes, p.at]); }
  B.check('weather, spin and fault approved by 7 of 9, in force at 16', approved, [['approved', 7, 16], ['approved', 7, 16], ['approved', 7, 16]]);
  await until(16);
  B.check('block 15 ran no rule by itself', [b.block.rules, a.read('chain/weather/now')], [undefined, undefined]);
  b = await B.block();
  const rec16 = b.block.rules || [];
  B.check('block 16 starts with the three rules in force, by name: fault faults, spin runs out of its share of fuel, weather ends ok', rec16.map((x) => [x.name, x.ending, x.reason]), [['fault', ENDING.fault, REASON_V2.failed], ['spin', ENDING.outOfFuel, 0], ['weather', ENDING.ok, 0]]);
  B.check('spin used its share exactly; nothing of fault or spin is kept; weather wrote', [rec16[1] && rec16[1].fuel, a.read('chain/spin/at'), a.read('chain/fault/at'), a.read('chain/weather/now'), a.read('chain/weather/blocks')], [500000, undefined, undefined, canon({ height: 16, rain: (16 * 7) % 10 }), '1']);
  B.check('the rules that run at every block, as the node reads them', (await a.rules()).every, ['fault', 'spin', 'weather']);
  await B.call(1, pub(1) + '.umbrella', 'main', { owner: pub(1) });
  b = await B.block();
  B.check('block 17: a program of mine reads the weather the rule set at the start of the block', [b.reasons, a.read(pub(1) + '/umbrella'), a.read('chain/weather/blocks'), (b.block.rules || []).length], [[0], (17 * 7) % 10 > 5 ? 'true' : 'false', '2', 3]);

  // block 50: six act again; p5 delegates its votes to a fresh key
  await until(50);
  for (const i of [0, 1, 2, 3, 4, 5]) await B.call(i, LEDGER_NAME, 'move', { to: pub(0), thing: COIN, amount: 1 });
  await B.order(P(5), { kind: 'delegate', key: D.pub, consent: await D.sign(consentText(B.gh, pub(5), await a.nextSeq(pub(5)))) });
  b = await B.block();
  await B.order(P(4), { kind: 'delegate', key: pub(3), consent: await P(3).sign(consentText(B.gh, pub(4), await a.nextSeq(pub(4)))) });
  b = await B.block();
  B.check('blocks 50 and 51: the delegation to a fresh key is taken; one to an active key is refused 313', [b.reasons, (await a.validator(pub(5))).delegate], [[R.badDelegate], D.pub]);

  // block 60: electorate 6; p9 is no longer active
  await until(60);
  B.check('at block 60 the active are p0..p5 (p9 last acted at block 5)', [(await a.activeList()).participants, (await a.active(pub(9))).active], [[0, 1, 2, 3, 4, 5].map(pub).sort(), false]);
  await B.order(P(0), proposeCharter(CHARTER_2));
  await rule(1, QUIET);
  await rule(2, LITTLE);
  await rule(3, SPIN2);
  b = await B.block();
  B.check('block 60: the charter, quiet, little and spin version 2 proposed; electorate 6', [b.reasons, ...(await votesOf(a, 9)).slice(5).map((p) => [p.name, p.size, p.electorate])], [[0, 0, 0, 0], ['charter', 'charter', 6], ['quiet', 'rule', 6], ['little', 'rule', 6], ['spin', 'rule', 6]]);
  const viaKey = await a.ballots(D.pub);
  B.check('the delegated key reads its participant\'s ballots to answer, the charter with the text it replaces', [viaKey.map((x) => [x.proposal, x.for === pub(5)]), viaKey[0].text, viaKey[0].replaces.text], [[[6, true], [7, true], [8, true], [9, true]], CHARTER_2, CHARTER_1]);
  for (const i of [0, 1, 2, 3]) await ballot(i, yes(6));
  await B.order(D, yes(6, { for: pub(5) }));
  await ballot(9, yes(6));
  for (const i of [0, 1, 2, 3]) await ballot(i, yes(7));
  await ballot(0, yes(8));
  await ballot(1, no(8));
  for (const i of [0, 1, 2, 3, 4]) await ballot(i, yes(9));
  b = await B.block();
  snaps.sixtyOne = a.snapshotText();
  const [p6, p7, p8, p9] = (await votesOf(a, 9)).slice(5);
  B.check('block 61: an inactive participant\'s ballot refused 333 and not counted', [b.reasons.filter((x) => x !== 0), p6.electorate], [[R.notInElectorate], 6]);
  B.check('the charter approved by five of six, one of them by the delegated key; quiet has exactly 2/3 (4 of 6): open; little one yes; spin 2 approved', [[p6.state, p6.yes, p6.at], [p7.state, p7.yes], [p8.state, p8.yes, p8.no], [p9.state, p9.at], await a.ballot(6, pub(5))], [['approved', 5, 61 + DAY], ['open', 4], ['open', 1, 1], ['approved', 61 + DAY], { block: 61, by: D.pub, choice: 'yes' }]);
  await B.order(P(5), { kind: 'revoke' });
  b = await B.block();
  await B.order(D, yes(7, { for: pub(5) }));
  b = await B.block();
  B.check('block 63: after the withdrawal the key\'s ballot is refused 312', b.reasons, [R.votesOnly]);
  await until(66);
  B.check('at block 65 the charter is version 1, spin still runs', [(await a.charter()).version, (await a.rules()).every], [1, ['fault', 'spin', 'weather']]);
  b = await B.block();
  B.check('at block 66 the charter is version 2 and spin version 2 is in force, running no more', [await a.charter(), (await a.rules()).every, (b.block.rules || []).map((x) => x.name), await versionsOf('chain.spin')], [{ text: CHARTER_2, version: 2 }, ['fault', 'weather'], ['fault', 'weather'], [[1, 'retired'], [2, 'in force']]]);
  await until(75);
  B.check('at block 74 quiet and little are open', [(await a.proposal(7)).state, (await a.proposal(8)).state], ['open', 'open']);
  b = await B.block();
  B.check('at block 75, a vote after the proposal: quiet (exactly 2/3) and little end refused; nothing is open', [(await a.proposal(7)).state, (await a.proposal(7)).decided, (await a.proposal(8)).state, (await a.rules()).open, await a.versions('chain.quiet')], ['refused', 75, 'refused', [], null]);
  await B.call(2, LEDGER_NAME, 'move', { to: pub(3), thing: COIN, amount: 5 });
  b = await B.block();

  // late nodes: from every block, and from the snapshots of blocks 3 and 61 followed by the blocks after
  const texts = [];
  for (let h = 1; h <= a.head.height; h++) texts.push(a.blockText(h));
  const want = canon([a.head, await votesOf(a, 9), await a.rules(), await a.charter(), await a.activeList()]);
  const lateFrom = async (snap) => {
    let n;
    if (snap === null) n = await Node.create({ genesis: B.genesis, crypto });
    else { const s = new MemoryStorage(); await s.put('snapshot', snap); n = await Node.load({ genesis: B.genesis, crypto, storage: s }); }
    for (let h = n.head.height + 1; h <= texts.length; h++) { const r = await n.receive(texts[h - 1]); if (!r.ok) return 'refused block ' + h + ': ' + r.why; }
    return canon([n.head, await votesOf(n, 9), await n.rules(), await n.charter(), await n.activeList()]);
  };
  B.check('a node that missed every vote replays the blocks to the same head, votes, rules and active set', await lateFrom(null), want);
  B.check('a node loaded from the snapshot of block 3 (the middle of #1) and the blocks after: the same', await lateFrom(snaps.three), want);
  B.check('a node loaded from the snapshot of block 61 (the middle of #6 to #9) and the blocks after: the same', await lateFrom(snaps.sixtyOne), want);

  return { head: a.head, blocks: B.blocks, checks: B.checks, heads: B.heads, bench: B, texts };
}
