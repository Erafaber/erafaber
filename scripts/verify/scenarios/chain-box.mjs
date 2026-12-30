// (17) The box of the blockchain folder (delivery "chain-box", blockchain/CONTRACT.md delivery 1:
// blockchain/src/, Era version 1). No game code is involved; blockchain/ is served read-only.
//   1. Node: every conformance vector of blockchain/test/vectors/ runs, in its order and in reverse,
//      and agrees with the vector's expected ending, reason, fuel, result bytes and digest. The
//      three faults found in the study's candidate A (A1 to A3) are among them with their endings.
//   2. Node, a worker thread: the box is imported, then Map, Array.prototype.sort, JSON and the like
//      are replaced; every vector runs again and gives the same fingerprints (ending, reason, fuel,
//      result bytes, digest) as untampered.
//   3. Chromium and Firefox (cached, never downloaded), one page each: every vector through
//      blockchain/src/box-worker.js (the box in a worker of its own), in both orders, against the
//      vectors' expectations and against Node's fingerprints, call by call. Then the page imports
//      the box itself, replaces Map.prototype.get/set/has, Array.prototype.sort and JSON.stringify/
//      parse after the box was created, and runs every vector on the page and through the worker:
//      the fingerprints must not change; the same with the wider set of lib/box-probe.mjs LIKE.
//   4. Endless loops through the worker: 12 calls of programs that never end by themselves; each
//      ends "out of fuel" with the chain's whole fuel and Node's digest, while the page's main
//      thread keeps running (timer ticks inside every call, no long gap) and answers Playwright.
//   5. Era version 2 (delivery "chain-state", blockchain/CONTRACT.md delivery 2): the vectors of
//      state.json carry a store (before, and expected after), reach, a table of programs and an
//      entry; their fingerprints also cover the keys written and deleted with their value bytes.
//      All or nothing on a real store object (Node and each page): a run that did not end ok makes
//      no put or delete and leaves the store byte-identical; a run that ended ok leaves exactly
//      the vector's store after. Through each worker: no writes unless ok. The delivery's proof
//      vectors are present. Version 1 is untouched: every vector file of delivery 1 (VECTORS_REF)
//      is byte-identical in the working tree.
//   6. The chain of blocks (delivery "chain-blocks", blockchain/CONTRACT.md delivery 3): Node authors
//      the 1,000 blocks of blockchain/test/chain-scenario.js (24 participants with fixed test keys)
//      and its head must be the recorded one (blockchain/test/chain-head.json, hash and state digest).
//      Then in Node, and in a worker of Chromium and of Firefox (lib/chain-blocks-worker.mjs), a
//      fresh node replays those 1,000 block texts: every block is accepted, every block's hash and
//      state digest equal the author's, and the head equals the record. Before block TAMPER_AT it is
//      offered that block with one byte changed (an order, a receipt, the previous hash, the state
//      digest; as relayed, and re-signed by the author): each is refused for its reason and changes
//      nothing. A node built from a copy of blockchain/src with the price sortItem one more accepts
//      every block before the first that sorts (the first successful call of the ranker) and refuses
//      that one, naming the receipt of that call and the field fuel. Then, on a small chain of its
//      own (lib/chain-blocks-probe.mjs allowanceProbe), the review's attack: Mallory's game calls her
//      helper by name and she replaces the helper before Alice's calls are in a block; Alice ends with
//      all her coins but the allowance she wrote. An order whose allowances were changed after it was
//      signed is refused at the queue and, in a block re-signed by the author, by the checker.
//      The third run (blockchain/CONTRACT.md, the last two bullets of "What a program may do with what
//      is another's"): the 1,000 blocks hold installs that keep and that retire, retire orders and
//      calls of retired versions refused (217); and on small chains of their own (registryProbe) a
//      replaced version not kept is refused by id and through @1 and takes nothing, a kept one is still
//      callable until its owner retires it, and programs naming the chain's own records (~ keys,
//      seeds included, through a placeholder) end in fault 216 with the store unchanged.
//   7. Proposals and validators (delivery "chain-validators", blockchain/CONTRACT.md delivery 4): the
//      recorded judgement scenario of blockchain/test/judge-scenario.js (three nodes in memory, a real
//      day in blocks; lib/chain-judge-probe.mjs, the same code in Node and in a worker of Chromium and
//      of Firefox, lib/chain-judge-worker.mjs) ends on the recorded head (judge-head.json: height,
//      hash, state digest, the hash of every block's hash and state) with none of its own checks
//      failing; every proposal ends as JUDGED states it, worked out here from the contract's rules
//      (home only, a jury of two, 3 of 3 with a median, 2 of 3 with the least favourable of two,
//      refusals with their texts, votes by a delegated key, a replacement a day later, a new version
//      by another author); the three nodes keep the same proposals; the juries, draws, votes and
//      approved numbers are, field by field, Node's in each browser. A fresh node replays the blocks
//      before the day to the author's digests; the first block that draws, its draw removed, signed by
//      another or for another height (re-signed by the author) or changed as relayed, is refused.
//   8. A rule of all (delivery "chain-rules", blockchain/CONTRACT.md delivery 5, chain version 2): the
//      recorded scenario of blockchain/test/rules-scenario.js (three nodes in memory on a chain whose
//      genesis fixes a day of 5 blocks; lib/chain-rules-probe.mjs, the same code in Node and in a worker
//      of Chromium and of Firefox, lib/chain-rules-worker.mjs) ends on the recorded head
//      (rules-head.json) with none of its own checks failing; every vote of all ends as RULED states it;
//      a fresh node replays every block, and what it reads after each (who is active and how many, the
//      open votes, the rules run at every block, the version in force of each rule, the charter's
//      version, each block's record of the rules that ran) agrees with a model worked out here from the
//      block texts alone and the contract's rules (rulesModel: active = an order in the last 7 days of
//      blocks, its participant for a delegated key, none for an order refused 312; the electorate fixed
//      at the proposal's block; approved at the first block where yes is more than 2/3 of it, else
//      refused 3 days after the proposal; in force one day after the end; the rules that run at every
//      block by name, each within its share); a late node from a snapshot taken between an approval and
//      its coming into force reaches the same end; the first block that runs rules, its record changed,
//      is refused; a node built with RULES.delayDays 2 refuses the first block that approves. Every
//      field equal to Node's in each browser.
//   9. $FABER (delivery "chain-faber", blockchain/CONTRACT.md delivery 6, first half): the recorded
//      scenario of blockchain/test/faber-scenario.js (three nodes in memory on a chain of version 2 with
//      the seed faber, a day of 2 blocks, a genesis that grants nothing (delivery chain-review: free
//      proposals while what the World has earned is under `young`, delivery chain-upgrades); lib/chain-faber-probe.mjs, the same code
//      in Node and in a worker of Chromium and of Firefox, lib/chain-faber-worker.mjs) ends on the
//      recorded head (faber-head.json) with none of its own checks failing and its three nodes on the
//      same balances; a fresh node replays every block, and what it reads after each (every key's
//      balance, the supply, the amounts, every proposal's price, reward, jury and votes) agrees with a
//      model worked out here from the block texts and the contract's rules (faberModel): the sum of
//      every key's free, locked and deposited amounts is the chain's created - destroyed - cut after every
//      block (nothing is cut here), and each kind's sum its total; a block creates the starting amount once for each key whose
//      first order it holds (a delegated key's never) and the reward of every vote counted in a judgement
//      it concludes (the reward kept by the proposal), and destroys the price of every proposal that
//      enters it (a jury's seats x the seat price in force, three seats for a vote of all, nothing at
//      home; nothing while what the World has earned, created - destroyed - cut - the starting amounts, is under `young`); a key's locked money (locked and the deposit's locked part) never moves but at its start
//      and at once when its counted votes reach the judgements in force; the weight is the deposit less
//      what is asked back, 0 below the smallest deposit, at most the ceiling; a withdrawal waits its
//      days and pays its free part first; every jury of three drawn is the draw by deposit recomputed
//      here from the block's draw and the weights before it (drawModel, written from judge.js's
//      statement); the amounts in force are the vote's from its block of coming into force. A late node
//      from a snapshot during a withdrawal; a node with FIRST.seat 11 refuses the first block whose
//      proposal pays, one with FIRST.waitDays 8 takes every block (no withdrawal is asked under the
//      first amounts: what a withdrawal waits is the amounts in force). The draw by deposit over every
//      u: k x weight seats for each key, one deposit split over three keys holds exactly the seats it
//      held whole, a key of a k-th of the weight or more sits always; a deposit of 3,000 (a starting
//      amount raised to 3,000 by a vote of all) weighs the ceiling (1,000). Every field equal to Node's in
//      each browser. The review, the cut and planted judgements (delivery chain-review) are chain-money's.
//  10. The path search built into the box (delivery chain-box-paths, Era version 3, chain version 3):
//      lib/chain-paths-probe.mjs in Node and in a worker of Chromium and of Firefox (lib/chain-paths-worker.mjs,
//      alone on the page once the other workers are done): grids of the store searched twice each (the goal walled
//      off, a maze as it is, smoothed and by cost alone, a gate open to its land and shut to another, the straight
//      line, cut at its most cells and at its own fuel, the run out of fuel in the middle, generated grids), the same
//      path, cells expanded, fuel, memory and digest in every engine; in Node each unsmoothed generated path checked
//      cell by cell against its grid and, found, against the least cost (Dijkstra); earlier versions cannot name it,
//      chain version 2 refuses an Era 3 program (306), version 3 runs searches on three nodes that agree, with the
//      same heads in every engine; the exact line of sight (delivery chain-game-work, A1: LIMITS_V3.unit 65,536):
//      40 lines that pass a cell corner by d = 0, ±1, ±2 at the largest unit on a 4,096 x 256 grid, open and with each
//      cell beside the corner blocked, each answer the exact BigInt reference's and the same with its fuel in every
//      engine, and a question at the largest unit + 1 refused; and the price test's rule (price-measure.js priceTest) on the adversarial grids of
//      price-cases.js WORST_V3 in each engine: the worst time a unit of fuel within PRICE_FACTOR of the ordinary one.
//  11. Era version 4 (delivery chain-era-v4: fuel(), the decimals built in, the long-key price, chain version 4):
//      era4.json's vectors (sweeps over every fuel budget among them) run in parts 1 and 3 with the others; here
//      lib/chain-era4-probe.mjs in Node and in a worker of Chromium (lib/chain-era4-worker.mjs, alone on the page after
//      part 10): fuel() read at several points of six programs on their least budget, one less, a few more and the
//      limit, every read moving by exactly the budget; fadd, fsub and fcmp against the Era functions game.era had in
//      version 3 (read from git at ERA3_REF) on more than 11,000 pairs of decimals and against the host's doubles;
//      chain version 3 refusing Era 4 (306, 304), chain version 4 running Era 2, 3 and 4 with the Era 2 and 3 calls at
//      their fuel of chain 3; the price test's rule on WORST_V4. Versions 1 to 3 untouched: every vector file but
//      era4.json and every recorded head of blockchain/test byte-identical to ERA3_REF.
// Since delivery chain-era-v4 the chain runs on Chromium-family browsers only (blockchain/CONTRACT.md, "The World in
// regions"): the browser parts run in Chromium, never Firefox.
// No other speed is checked here: the whole price test is in npm run test:chain.
import { pathsChecks } from '../lib/chain-paths-checks.mjs';
import { era4Checks } from '../lib/chain-era4-checks.mjs';
import { WORST_V4 } from '../../../blockchain/test/price-cases.js';
import { WORST_V3 } from '../../../blockchain/test/price-cases.js';
import * as boxMod from '../../../blockchain/src/box.js';
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Report, engineOn, stable } from '../lib/check.mjs';
import { run as boxRun, sha256, ENDING, REASON, LIMITS, MemoryStore, PRICES_V2 } from '../../../blockchain/src/box.js';
import { VECTOR_FILES, sourceOf, inputOf, runVectors } from '../../../blockchain/test/vectors.js';
import { Node as ChainNode } from '../../../blockchain/src/node.js';
import * as chainMod from '../../../blockchain/src/chain.js';
import * as canonMod from '../../../blockchain/src/canon.js';
import * as cryptoMod from '../../../blockchain/src/crypto.js';
import * as scenarioMod from '../../../blockchain/test/chain-scenario.js';
import * as ledgerMod from '../../../blockchain/test/chain-ledger.js';
import * as registryMod from '../../../blockchain/src/registry.js';
import { fullName } from '../../../blockchain/src/registry.js';
import { calls, fingerprints, compare, storeChecks } from '../lib/box-probe.mjs';
import { replayProbe, priceProbe, allowanceProbe, registryProbe, headsDigest } from '../lib/chain-blocks-probe.mjs';
import { REASON_V2 } from '../../../blockchain/src/box.js';
import { JUDGE } from '../../../blockchain/src/limits.js';
import { MemoryStorage } from '../../../blockchain/src/node.js';
import * as rulesScenarioMod from '../../../blockchain/test/rules-scenario.js';
import { RULES } from '../../../blockchain/src/limits.js';
import { rulesProbe, RULES_AT, SNAP_AT, RULE_NAMES } from '../lib/chain-rules-probe.mjs';
import * as faberScenarioMod from '../../../blockchain/test/faber-scenario.js';
import * as faberMod from '../../../blockchain/src/faber.js';
import * as judgeSrcMod from '../../../blockchain/src/judge.js';
import { faberProbe, drawModel, SNAP_AT as FABER_SNAP_AT, DRAW_SETS, DRAW_K, DRAW_SEEDS, CEILING_GRANTS, CEILING_START } from '../lib/chain-faber-probe.mjs';
import { launch } from '../lib/chain-chromium.mjs';

export const name = 'chain-box';
export const description = 'The box and the chain (blockchain/src, Era v1 to v4, delivery 3): Era v4 (fuel() read at several points on several budgets, moving by exactly the budget; fadd, fsub, fcmp equal to the Era functions game.era had and to IEEE doubles on 11,000 pairs; chain 3 refusing it, chain 4 running Era 2, 3 and 4 at their fuel; its price within the factor) in Node and Chromium, v1 to v3 vectors and recorded heads byte-identical; the path search built into the box (Era v3) on an unreachable goal, a maze, a gate and generated grids with the same path, cells expanded and fuel in Node and Chromium, refused in earlier versions and on chain version 2, its price within the factor in each engine; every vector, stores included, in Node and Chromium workers, all or nothing on a store, v1 vectors untouched, tampered host functions, endless loops; 1,000 recorded blocks replayed to the recorded head in each engine, tampered blocks refused, a changed price refused; Mallory\'s replaced helper costs Alice only her allowance, changed allowances refused; retired versions refused, kept ones callable until retired, programs naming the chain\'s own records fault with the store unchanged; the recorded judgement (proposals, draws, votes, corrections, refusals, juries of two, home only, a replacement after a day, a delegated key) to the recorded head with the same juries and approved numbers in each engine, changed draws refused; a rule of all on a short-day chain (votes approved early and refused on time, exactly 2/3 not enough, rules in force a day later, rules run at every block, out of fuel and faulting, the charter replaced, late nodes) to the recorded head with the same electorates, counts and activation blocks in each engine, against a model from the block texts; $FABER on a short-day chain (starting amounts, deposits, the draw by deposit, paid proposals, rewards, a freed starting amount, a withdrawal, the amounts changed by a vote) to the recorded head with the same balances and totals in each engine, created - destroyed = every balance after every block, against a model from the block texts; a split deposit holds the same seats, the ceiling caps a deposit\'s weight';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const BOX = path.join(ROOT, 'blockchain');
const VDIR = path.join(BOX, 'test', 'vectors');
const PROBE = path.join(HERE, '..', 'lib', 'box-probe.mjs');
const CHAIN_PROBE = path.join(HERE, '..', 'lib', 'chain-blocks-probe.mjs');
const CHAIN_WORKER = path.join(HERE, '..', 'lib', 'chain-blocks-worker.mjs');
const CHAIN_RECORD = path.join(BOX, 'test', 'chain-head.json');
const JUDGE_PROBE = path.join(HERE, '..', 'lib', 'chain-judge-probe.mjs');
const JUDGE_WORKER = path.join(HERE, '..', 'lib', 'chain-judge-worker.mjs');
const RULES_PROBE = path.join(HERE, '..', 'lib', 'chain-rules-probe.mjs');
const RULES_WORKER = path.join(HERE, '..', 'lib', 'chain-rules-worker.mjs');
const FABER_PROBE = path.join(HERE, '..', 'lib', 'chain-faber-probe.mjs');
const FABER_WORKER = path.join(HERE, '..', 'lib', 'chain-faber-worker.mjs');

const MIN_VECTORS = 196;          // the delivery's count: the suite must not silently lose vectors
const MIN_V1_VECTORS = 196;       // version 1 (delivery chain-box): samples, attacks, faults, language
const MIN_V2_VECTORS = 130;       // version 2 (deliveries chain-state and chain-blocks): state.json
const MIN_V2_RUNS = 127;          // of them, those run in version 2 (the others test version 1 and an unknown version)
const MIN_V2_NOT_OK = 70;         // version 2 runs that do not end ok, each checked for all or nothing
const VECTORS_REF = '9492732';    // the commit of delivery 1 (the box): its vector files must stay byte-identical
// delivery chain-era-v4: the last commit with Era version 3 the newest (the scale study); its vector files (all but
// era4.json), its recorded heads and game.era's Era functions of the decimals (dnorm, dcmp, dadd, dsub) are read from it
const ERA3_REF = 'f7a4d10';
const ERA4_FILE = 'era4.json';
const MIN_ERA4_VECTORS = 63, MIN_ERA4_SWEEPS = 8, MIN_ERA4_BUDGETS = 9000;   // the builder's 63 vectors, 8 sweeps, 9,214 runs
const RECORDED_HEADS = ['chain-head.json', 'judge-head.json', 'rules-head.json', 'faber-head.json', 'review-head.json', 'upgrade-head.json'];
const BROWSERS = ['chromium'];    // the chain's engines: Chromium-family only since delivery chain-era-v4 (Firefox is not a node of the World)
const ERA4_WORKER_MS = 60000;     // a browser worker's fuel reads, decimals, chains and price measurement, at most
const V1_FILES = ['samples.json', 'attacks.json', 'faults.json', 'language.json'];
// the delivery's proof (blockchain/CONTRACT.md, delivery 2): [id prefix, ending, reason]
const PROOF = [
  ['trade: 4 wood for 20 coins, both sides change', ENDING.ok, REASON.none],
  ['trade fails: the seller lacks the goods, the store is unchanged', ENDING.fault, 214],
  ['trade fails: the buyer lacks the coins', ENDING.fault, 214],
  ['trade with a reach that lacks the buyer\'s coins: a write outside reach is a fault', ENDING.fault, 209],
  ['reach: a write where only reading is declared is a fault', ENDING.fault, 209],
  // corrected by delivery 3 (blockchain/CONTRACT.md, "What a program may do with what is another's"): a callee acts within its own reach
  ['a market that may write only goods calls trade: trade writes the coins within its own reach', ENDING.ok, REASON.none],
  ['reach: refused, {caller} is not a placeholder', ENDING.refused, 114],
  ['a program that may write all coins gains nothing by calling trade', ENDING.fault, 209],
  ['fuel passes through calls: a callee that loops for ever', ENDING.outOfFuel, REASON.none],
  ['depth passes through calls: 201 calls between programs inside one another end too deep', ENDING.tooDeep, REASON.none],
  ['call: a name that does not resolve is a fault', ENDING.fault, 211],
  ['call: recursion between programs is a fault', ENDING.fault, 212],
  ['entries: a reading entry that writes is refused', ENDING.refused, 112],
  ['entries: a reading entry calling a writing entry is a fault', ENDING.fault, 210],
  // delivery 3: who signed and who called, and allowances
  ['signer() and caller(): the signer at every depth; a callee\'s caller is the calling program\'s name', ENDING.ok, REASON.none],
  ['allowances: two programs given allowances of the same thing each consume their own', ENDING.ok, REASON.none],
  ['allowances: consume of more than is left is a fault (215)', ENDING.fault, 215],
  ['allowances: consumed once: the second consume finds what is left', ENDING.ok, REASON.none],
  ['allowances: a program with none consumes nothing', ENDING.ok, REASON.none],
  ['allowances: a call that consumed and failed under attempt gives it back', ENDING.ok, REASON.none],
  ['allowances: a reading entry that consumes is refused', ENDING.refused, 112],
];
// part 6, the chain of blocks (delivery 3's proof: blockchain/CONTRACT.md)
const CHAIN_BLOCKS = 1000;        // blocks authored and replayed in each engine
const MIN_CHAIN_SIGNERS = 20;     // participants that signed orders in the blocks
const MIN_CHAIN_ORDERS = 10000;   // orders in the 1,000 blocks
const CHAIN_ENDINGS = [ENDING.ok, ENDING.fault, ENDING.outOfFuel, ENDING.refused];   // each among the receipts
const TAMPER_AT = 500;            // the block offered with one byte changed before it is taken
const TAMPER_VARIANTS = 8;        // 4 changes, as relayed and re-signed by the author
// allowanceProbe (lib/chain-blocks-probe.mjs): Alice's coins from the ledger, what she allows the ledger
// while Mallory's helper takes every coin, the queue's changed copies of her order, her later allowance
const ALLOWANCE = { coins: 1000, allowed: 5, queueChanges: 5, later: 3 };
// registryProbe (lib/chain-blocks-probe.mjs): till holds 800 coins, safe 100; Mallory's calls of the kept safe
// take 10 by id and 20 through @1, then 5 through @1 before Bob retires it
const REGISTRY = { till: 800, safe: 100, keptTaken: 30, beforeRetire: 5, hiddenTries: 7 };
const CHAIN_WORKER_MS = 120000;   // a browser worker's replay, tampering and price node, at most
// part 7, proposals and validators (delivery 4's proof: blockchain/test/judge-scenario.js)
const JUDGE_RECORD = path.join(BOX, 'test', 'judge-head.json');
const JUDGE_WORKER_MS = 90000;    // a browser worker's run of the judgement scenario (a day of blocks included), at most
const JUDGE_MIN_CHECKS = 42;      // the scenario's own checks: it must not silently lose some
const JUDGE_MIN_REPLAYED = 25;    // blocks before the day a fresh node replays (#11's first vote is in block 25)
// what every proposal must end as, from the contract's rules applied to the scenario's inputs:
// [number, thing, author, state, jury size, approved numbers (null: none)]
const JUDGED = [
  [1, 'board', 'p0', 'home only', 0, null],       // nobody enrolled
  [2, 'counter', 'p0', 'home only', 0, null],     // one validator besides the author
  // a jury of two: rate (higher favours the author) corrected to 90 and 110 takes 90, fee (lower) to 8 and 12 takes 12
  [3, 'pair', 'p0', 'approved', 2, [{ name: 'rate', value: 90 }, { name: 'fee', value: 12 }]],
  [4, 'pair2', 'p0', 'refused', 2, null],         // one approve, one refuse
  [5, 'pair3', 'p0', 'approved', 2, [{ name: 'cost', value: 7 }]],
  [6, 'board', 'p0', 'approved', 3, [{ name: 'max', value: 250 }]],   // 3 of 3: the median of 280 (approve), 240, 250
  [7, 'wall', 'p6', 'approved', 3, [{ name: 'cost', value: 9 }]],     // 2 of 3: of 5 (approve) and 9, lower favours: 9
  [8, 'spam', 'p7', 'refused', 3, null],          // two refusals with their texts
  [9, 'relay', 'p4', 'waiting', 3, null],         // one vote, by a delegated key
  [10, 'note', 'p6', 'waiting', 3, null],         // one vote, by a delegated key
  [11, 'tenth', 'p7', 'approved', 3, []],         // two silent seats replaced a day later
  [12, 'board', 'p5', 'approved', 3, [{ name: 'max', value: 280 }]],  // version 2 by another author
];
// part 8, a rule of all (delivery 5's proof: blockchain/test/rules-scenario.js)
const RULES_RECORD = path.join(BOX, 'test', 'rules-head.json');
const RULES_WORKER_MS = 60000;    // a browser worker's run of the scenario, its replay, the late node, the tampering and the changed delay, at most
const RULES_MIN_CHECKS = 34;      // the scenario's own checks: it must not silently lose some
const RULES_BLOCKS = 76;          // blocks of the recorded scenario
const CONTRACT_DAYS = { activeDays: 7, voteDays: 3, delayDays: 1 };   // blockchain/CONTRACT.md delivery 5: active for 7 days, a vote of 3, in force 1 day after
const CONTRACT_DAY = 86400;       // a day in blocks when a genesis names none (a block a second)
const SHORT_DAY = 5;              // the scenario's genesis: a day of 5 blocks (window 35, vote 15, delay 5)
// what every vote must end as, from the contract's rules applied to the scenario's inputs:
// [number, name, size, author, state, electorate, yes, no, decided, in force at]
const RULED = [
  [1, 'ledger', 'rule', 'p0', 'in force', 7, 6, 0, 4, 9],       // 7 claimed at block 1; the 5th yes (block 4) is more than 2/3 of 7; 4 + a day
  [2, 'weather', 'rule', 'p1', 'in force', 9, 7, 0, 11, 16],    // p0..p7 and p9 active at block 10; 7 of 9
  [3, 'spin', 'rule', 'p2', 'in force', 9, 7, 0, 11, 16],       // (its version retired by #9 at 66)
  [4, 'fault', 'rule', 'p3', 'in force', 9, 7, 0, 11, 16],
  [5, 'cup', null, 'p6', 'home only', null, null, null, null, null],   // a thing: a jury's proposal, not a vote of all
  [6, 'charter', 'charter', 'p0', 'in force', 6, 5, 0, 61, 66],  // p0..p5 active at block 60 (p9 left the window at 41); a delegated key's yes among the five
  [7, 'quiet', 'rule', 'p1', 'refused', 6, 4, 0, 75, null],      // exactly 2/3 (4 of 6) is not enough: refused at 60 + 3 days
  [8, 'little', 'rule', 'p2', 'refused', 6, 1, 1, 75, null],
  [9, 'spin', 'rule', 'p3', 'in force', 6, 5, 0, 61, 66],        // spin version 2, no longer run at every block
];
const RULES_EVERY = { fault: ENDING.fault, spin: ENDING.outOfFuel, weather: ENDING.ok };   // how each rule that runs at every block ends, every time
// part 9, $FABER (delivery 6, first half: blockchain/test/faber-scenario.js)
const FABER_RECORD = path.join(BOX, 'test', 'faber-head.json');
const FABER_WORKER_MS = 60000;    // a browser worker's run of the scenario, its replay, the late node, the changed copies, the draws and the ceiling chain, at most
const FABER_MIN_CHECKS = 37;      // the scenario's own checks: it must not silently lose some
const FABER_BLOCKS = 38;          // blocks of the recorded scenario (recorded again by delivery chain-review: its genesis grants nothing)
const FABER_DAY = 2;              // the scenario's genesis: a day of 2 blocks (a withdrawal waits 7 days = 14 blocks)
const FABER_PROPOSALS = 9;        // proposals of the scenario (#4 the amounts, #5 a rule)
const YOUNG_COPY = 40;            // FIRST.young of a third changed copy of blockchain/src (/src-young/): the World young only under 40 free $FABER
// docs/DESIGN.md "$FABER: validating is the mining" and blockchain/CONTRACT.md delivery 6 (both halves): the first amounts
const CONTRACT_AMOUNTS = { ceiling: 1000, cut: 20, deposit: 100, judgements: 10, plant: 10, seat: 10, start: 100, vote: 10, waitDays: 7, young: 1000 };const JUDGE_TEXTS = { 4:['pair2 returns 2 and says nothing of what it is for'], 8: ['it does nothing but say spam', 'no use to anyone'] };
const LOOP_CALLS = 12;           // endless-loop calls through the worker (two programs, 6 each)
const TICK_INSIDE_MS = 20;        // a call that long must see a main-thread timer tick while it runs
const MAX_GAP_MS = 150;           // longest pause of the page's main thread while the loops run
const RTT_MS = 1000;              // a Playwright round trip while the loops run
const ENDLESS = [   // neither allocates, so both can only end out of fuel
  'fn main(input) {\n  let n = 0;\n  while true {\n    n = n + 1;\n  }\n  return n;\n}\n',
  'fn step(x, k) {\n  return (x + k) % 1000;\n}\n\nfn main(input) {\n  let n = 0;\n  while true {\n    n = step(n, 7);\n  }\n  return n;\n}\n',
];
// the three faults of candidate A (blockchain/study/REPORT.md): the ending and reason each vector must expect
const FAULTS = [
  ['A1 ', ENDING.outOfFuel, REASON.none],
  ['A2 ', ENDING.outOfMemory, REASON.none],
  ['A3 ', ENDING.refused, REASON.budget],
];

const programFiles = () => {
  const files = {};
  for (const f of fs.readdirSync(path.join(VDIR, 'programs')).sort()) files['programs/' + f] = fs.readFileSync(path.join(VDIR, 'programs', f), 'utf8');
  return files;
};
const short = (x) => { const s = JSON.stringify(x); return s && s.length > 400 ? s.slice(0, 397) + '...' : s; };

/** Serves blockchain/src and blockchain/test read-only, the probe module and an empty page, on a port the system picks. */
async function staticServer(files, chain = {}) {
  const allowed = /^\/(src|test)\/[A-Za-z0-9._/-]+\.(js|mjs|json|era)$/;
  const srv = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rel === '/page.html') return send('text/html', '<!doctype html><meta charset="utf-8"><title>chain-box</title>');
    if (rel === '/probe.mjs') return send('text/javascript', fs.readFileSync(PROBE));
    if (rel === '/programs.json') return send('application/json', JSON.stringify(files));
    if (rel === '/chain-blocks-probe.mjs') return send('text/javascript', fs.readFileSync(CHAIN_PROBE));
    if (rel === '/chain-blocks-worker.mjs') return send('text/javascript', fs.readFileSync(CHAIN_WORKER));
    if (rel === '/chain-judge-probe.mjs') return send('text/javascript', fs.readFileSync(JUDGE_PROBE));
    if (rel === '/chain-judge-worker.mjs') return send('text/javascript', fs.readFileSync(JUDGE_WORKER));
    if (rel === '/blocks.json' && chain.blocksJson) return send('application/json', chain.blocksJson);
    if (rel === '/chain-rules-probe.mjs') return send('text/javascript', fs.readFileSync(RULES_PROBE));
    if (rel === '/chain-rules-worker.mjs') return send('text/javascript', fs.readFileSync(RULES_WORKER));
    if (rel === '/chain-faber-probe.mjs') return send('text/javascript', fs.readFileSync(FABER_PROBE));
    if (rel === '/chain-faber-worker.mjs') return send('text/javascript', fs.readFileSync(FABER_WORKER));
    if (/^\/chain-(paths|era4)-(probe|worker|checks)\.mjs$/.test(rel) && rel !== '/chain-paths-checks.mjs') return send('text/javascript', fs.readFileSync(path.join(HERE, '..', 'lib', rel.slice(1))));
    // the copies of blockchain/src with one price changed (/src-price/), with RULES.delayDays 2 (/src-delay/),
    // with FIRST.seat 11 (/src-seat/), with FIRST.waitDays 8 (/src-wait/) and with FIRST.young YOUNG_COPY (/src-young/)
    const pm = /^\/src-(price|delay|seat|wait|young)\/([A-Za-z0-9_-]+\.js)$/.exec(rel);
    const copyDir = pm && { price: chain.priceDir, delay: chain.delayDir, seat: chain.seatDir, wait: chain.waitDir, young: chain.youngDir }[pm[1]];
    if (pm && copyDir) {
      const f = path.join(copyDir, pm[2]);
      if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
      return send('text/javascript', fs.readFileSync(f));
    }
    const file = path.join(BOX, rel);
    if (!allowed.test(rel) || rel.includes('..') || !file.startsWith(BOX + path.sep) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    send(rel.endsWith('.json') ? 'application/json' : rel.endsWith('.era') ? 'text/plain; charset=utf-8' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

/** In the page: the vectors through the worker, then the box on the page with host functions replaced. */
async function pageVectors({ nodeFp }) {
  const box = await import('/src/box.js');          // the box is created here, before any tampering
  const probe = await import('/probe.mjs');
  const V = await import('/test/vectors.js');
  const files = await (await fetch('/programs.json')).json();
  const sets = [];
  for (const f of V.VECTOR_FILES) sets.push([f, await (await fetch('/test/vectors/' + f)).json()]);
  const list = probe.calls(sets, files, V.sourceOf, V.inputOf);
  const worker = new Worker('/src/box-worker.js', { type: 'module' });
  let pending = null, next = 0;
  worker.onmessage = (e) => { const p = pending; pending = null; if (p) p(e.data); };
  worker.onerror = (e) => { const p = pending; pending = null; if (p) p({ defect: 'worker error: ' + (e.message || 'unknown') }); };
  const runOne = (source, input, budget) => new Promise((resolve, reject) => {
    const id = ++next;
    pending = (m) => (m.defect ? reject(new Error(m.defect)) : m.id !== id ? reject(new Error('reply ' + m.id + ' to call ' + id)) : resolve(m));
    worker.postMessage({ id, op: 'run', source, input, budget });
  });
  window.__boxRunOne = runOne;   // the loops of pageLoops use the same worker
  const out = { calls: list.length };
  const t0 = performance.now();
  const exp = await V.runVectors(sets, files, runOne);
  out.expectation = { count: exp.count, failing: exp.failures.length, first: exp.failures.slice(0, 3) };
  const reversed = [];
  for (let i = list.length - 1; i >= 0; i--) reversed.push(list[i]);
  const rev = await probe.fingerprintsAsync(reversed, runOne, box.sha256);
  rev.reverse();
  out.workerReverse = probe.compare(rev, nodeFp);
  out.workerForward = probe.compare(await probe.fingerprintsAsync(list, runOne, box.sha256), nodeFp);
  out.workerMs = Math.round(performance.now() - t0);
  out.mainClean = probe.compare(probe.fingerprints(list, box.run, box.sha256), nodeFp);
  out.store = probe.storeChecks(list, box.run, box.MemoryStore);
  out.workerWrites = await probe.writesChecksAsync(list, runOne);

  let fp, inForce, restore = probe.tamper(probe.STATED);
  try { inForce = probe.statedInForce(); fp = probe.fingerprints(list, box.run, box.sha256); } finally { restore(); }
  out.mainStated = { ...probe.compare(fp, nodeFp), inForce };
  restore = probe.tamper([...probe.STATED, ...probe.LIKE]);
  try { inForce = probe.likeInForce(); fp = probe.fingerprints(list, box.run, box.sha256); } finally { restore(); }
  out.mainLike = { ...probe.compare(fp, nodeFp), inForce };
  restore = probe.tamper(probe.STATED);
  try { inForce = probe.statedInForce(); fp = await probe.fingerprintsAsync(list, runOne, box.sha256); } finally { restore(); }
  out.workerStated = { ...probe.compare(fp, nodeFp), inForce };
  out.restored = !probe.statedInForce() && !probe.likeInForce();
  return out;
}

/** In the page: starts the endless loops through the worker and keeps a main-thread timer ticking. */
function pageLoopsStart({ sources, n }) {
  window.__loopsDone = false;
  window.__loops = (async () => {
    const ticks = [];
    let running = true;
    const tick = () => { ticks.push(performance.now()); if (running) setTimeout(tick, 0); };
    tick();
    const runs = [];
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const src = sources[i % sources.length];
      const a = performance.now(), k = ticks.length;
      let r;
      try { r = await window.__boxRunOne(src, 'null', undefined); } catch (e) { r = { defect: String(e.message) }; }
      const b = performance.now();
      const inside = ticks.filter((t) => t > a && t < b).length;
      runs.push({ program: i % sources.length, ms: Math.round(b - a), ticksInside: inside, ticksSeen: ticks.length - k, ending: r.ending, reason: r.reason, fuel: r.fuel, digest: r.digest, defect: r.defect });
    }
    const t1 = performance.now();
    running = false;
    let maxGap = 0;
    const within = ticks.filter((t) => t >= t0 && t <= t1);
    for (let i = 1; i < within.length; i++) maxGap = Math.max(maxGap, within[i] - within[i - 1]);
    if (within.length) maxGap = Math.max(maxGap, within[0] - t0, t1 - within[within.length - 1]);
    window.__loopsDone = true;
    return { runs, totalMs: Math.round(t1 - t0), ticks: within.length, maxGapMs: Math.round(maxGap) };
  })();
  return true;
}

/** Node's side of parts 7, 10 and 11 on a thread of its own (lib/chain-box-node.mjs): {judge, paths, era4}, or {failed}. */
const nodeThread = (workerData) => new Promise((resolve) => {
  const w = new Worker(path.join(HERE, '..', 'lib', 'chain-box-node.mjs'), { workerData });
  w.once('message', (m) => { resolve(m); w.terminate(); });
  w.once('error', (e) => resolve({ failed: String(e?.stack || e) }));
});
/** The answer of one part of the thread: its value, or its error thrown. */
const valueOf = (answers, part) => {
  const a = answers.failed ? { error: answers.failed } : answers[part];
  if (a.error) throw new Error(a.error);
  return a.value;
};
/** The Era functions of the decimals that version 4 replaced, from game.era at ERA3_REF ('' when they are not there). */
function era3DecimalsText() {
  const g = execFileSync('git', ['show', `${ERA3_REF}:blockchain/game/game.era`], { cwd: ROOT, encoding: 'utf8' });
  const a = g.indexOf('fn dnorm('), b = g.indexOf('fn ctx(');
  return a > 0 && b > a ? g.slice(a, b).replace(/\n\/\/ -{10,}[^\n]*\n/g, '\n') : '';
}

export async function run(ctx) {
  const r = new Report();
  const log = ctx?.log || console.log;
  // parts 7, 10 and 11 in Node: started now, beside the parts of this thread; read and checked in their places below
  let era3Decimals = '';
  try { era3Decimals = era3DecimalsText(); } catch { /* git does not know the commit: part 11 checks it */ }
  const thread = nodeThread({ era3Decimals });

  // ---- 1. Node: the vectors against their expectations, both orders ----
  const files = programFiles();
  const sets = VECTOR_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(VDIR, f), 'utf8'))]);
  const vectorCount = sets.reduce((s, [, vs]) => s + vs.length, 0);
  r.metric('vectors', Object.fromEntries(sets.map(([f, vs]) => [f, vs.length])));
  r.atLeast('conformance vectors in blockchain/test/vectors', vectorCount, MIN_VECTORS);
  const faults = Object.fromEntries(sets)['faults.json'] || [];
  for (const [prefix, ending, reason] of FAULTS) {
    const v = faults.find((x) => x.id.startsWith(prefix));
    r.ok(`faults.json has ${prefix.trim()} expecting ending ${ending} reason ${reason}`, v && v.ending === ending && v.reason === reason, v ? `${v.id}: ending ${v.ending} reason ${v.reason}` : 'missing');
  }
  const runOne = async (s, i, b) => boxRun(s, i, b);
  let t0 = performance.now();
  const fwd = await runVectors(sets, files, runOne);
  const bwd = await runVectors(sets.map(([f, vs]) => [f, [...vs].reverse()]).reverse(), files, runOne);
  r.metric('nodeVectorMs', Math.round(performance.now() - t0));
  r.metric('runsPerOrder', fwd.count);
  r.equal('Node: vectors that differ from their expectation (in order)', fwd.failures.length, 0);
  if (fwd.failures.length) r.metric('nodeFailures', fwd.failures.slice(0, 5));
  r.equal('Node: vectors that differ from their expectation (reverse order)', bwd.failures.length, 0);
  const list = calls(sets, files, sourceOf, inputOf);
  const nodeFp = fingerprints(list, boxRun, sha256);
  r.equal('every run of the vectors has a fingerprint', nodeFp.length, fwd.count);

  // ---- 5. Era version 2: the vectors of state.json, the proof, all or nothing, version 1 untouched ----
  const byFile = Object.fromEntries(sets);
  const v1Count = V1_FILES.reduce((n, f) => n + (byFile[f] || []).length, 0);
  const v2 = byFile['state.json'] || [];
  r.atLeast('version 1 vectors (samples, attacks, faults, language)', v1Count, MIN_V1_VECTORS);
  r.atLeast('version 2 vectors (state.json)', v2.length, MIN_V2_VECTORS);
  r.ok('every state.json vector run in version 2 that ends ok states its store after', v2.filter((v) => v.budget && v.budget.version === 2 && v.ending === ENDING.ok).every((v) => v.storeAfter !== undefined),
    short(v2.filter((v) => v.budget && v.budget.version === 2 && v.ending === ENDING.ok && v.storeAfter === undefined).map((v) => v.id)));
  for (const [prefix, ending, reason] of PROOF) {
    const v = v2.find((x) => x.id.startsWith(prefix));
    r.ok(`state.json has "${prefix}" expecting ending ${ending} reason ${reason}`, v && v.ending === ending && v.reason === reason, v ? `ending ${v.ending} reason ${v.reason}` : 'missing');
  }
  const tradeFails = v2.filter((v) => v.id.startsWith('trade fails: the seller lacks') || v.id.startsWith('trade fails: the buyer lacks'));
  r.ok('the two failing trades (no goods; no coins) expect the store after equal to the store before', tradeFails.length === 2 && tradeFails.every((v) => JSON.stringify(Object.entries(v.storeAfter || {}).sort()) === JSON.stringify(Object.entries(v.budget.store || {}).sort())), short(tradeFails.map((v) => v.id)));
  t0 = performance.now();
  const st = storeChecks(list, boxRun, MemoryStore);
  r.atLeast('Node: version 2 fingerprints that cover the keys written and deleted', nodeFp.filter((x) => x.includes(' writes ')).length, MIN_V2_RUNS);
  r.metric('nodeStore', { ...st, ms: Math.round(performance.now() - t0) });
  r.atLeast('Node: version 2 runs on a real store object', st.runs, MIN_V2_RUNS);
  r.atLeast('Node: version 2 runs that do not end ok (each checked for all or nothing)', st.notOk, MIN_V2_NOT_OK);
  r.equal('Node: runs that did not end ok and changed the store (a put, a delete, a write, or other bytes)', st.notOkChanged, 0);
  r.equal('Node: runs that ended ok whose store differs from storeAfter (or puts and deletes != writes)', st.okWrong, 0);
  if (st.first.length) r.metric('nodeStoreFirst', st.first);
  // version 1 untouched: every vector file of delivery 1, byte for byte, against git
  let refFiles = [];
  try {
    refFiles = execFileSync('git', ['ls-tree', '-r', '--name-only', VECTORS_REF, '--', 'blockchain/test/vectors'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch (e) { r.ok(`git knows ${VECTORS_REF} (delivery 1)`, false, String(e.message).split('\n')[0]); }
  if (refFiles.length) {
    const changed = [];
    for (const f of refFiles) {
      const old = execFileSync('git', ['show', `${VECTORS_REF}:${f}`], { cwd: ROOT, maxBuffer: 1 << 28 });
      const now = path.join(ROOT, f);
      if (!fs.existsSync(now) || !fs.readFileSync(now).equals(old)) changed.push(f);
    }
    r.metric('v1VectorFiles', refFiles.length);
    r.ok(`every vector file of delivery 1 (${VECTORS_REF}) is there, byte-identical (${V1_FILES.join(', ')}, programs/)`, changed.length === 0 && V1_FILES.every((f) => refFiles.includes('blockchain/test/vectors/' + f)), short(changed));
  }

  // ---- 2. Node: host functions replaced after the box was created ----
  const tampered = await new Promise((resolve) => {
    const w = new Worker(path.join(HERE, '..', 'lib', 'box-probe-node.mjs'), { workerData: { vectorsDir: VDIR } });
    w.once('message', (m) => { resolve(m); w.terminate(); });
    w.once('error', (e) => resolve({ error: String(e?.stack || e) }));
  });
  if (tampered.error) r.ok('Node tamper worker ran', false, tampered.error);
  else {
    r.ok('Node: Map.prototype.get, Array.prototype.sort, JSON.stringify... replaced while the tampered runs ran', tampered.statedInForce);
    r.ok('Node: the wider set (slice, join, push, call, clz32...) replaced while its runs ran', tampered.likeInForce);
    for (const k of ['clean', 'stated', 'like']) {
      const c = compare(tampered[k], nodeFp);
      r.ok(`Node worker thread, ${k === 'clean' ? 'untampered' : `${k} host functions replaced`}: same fingerprints for all ${nodeFp.length} runs`, c.differing === 0 && c.count === nodeFp.length, c);
    }
  }

  // the endless loops in Node: what the browsers must give
  const loopNode = ENDLESS.map((s) => boxRun(s, 'null'));
  loopNode.forEach((x, i) => r.ok(`Node: endless loop ${i + 1} ends out of fuel with the whole fuel`, x.ending === ENDING.outOfFuel && x.reason === REASON.none && x.fuel === LIMITS.fuel, `${x.name} ${x.reason} fuel ${x.fuel}`));

  // ---- 6. the chain of blocks, in Node: authored, against the record, replayed, tampered, a changed price ----
  const chain = await chainNode(r, log);

  // ---- 7. proposals and validators, in Node ----
  let judgeNode = null;
  try {
    const judgeRecord = JSON.parse(fs.readFileSync(JUDGE_RECORD, 'utf8'));
    judgeNode = valueOf(await thread, 'judge');
    r.metric('nodeJudge', { ms: judgeNode.ms, scenarioMs: judgeNode.scenarioMs, replayMs: judgeNode.replayMs, height: judgeNode.head.height, draws: judgeNode.draws, checks: judgeNode.checks });
    judgeChecks(r, 'Node', judgeNode, null, judgeRecord);
    log(`judge: ${judgeNode.head.height} blocks, ${judgeNode.proposals.length} proposals, head ${judgeNode.head.hash.slice(0, 16)}`);
    judgeNode.record = judgeRecord;
  } catch (e) {
    r.ok('Node: the proposals and validators part ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }

  // ---- 8. a rule of all, in Node ----
  const rules = await rulesNode(r, log);

  // ---- 9. $FABER, in Node ----
  const faber = await faberNode(r, log);

  // ---- 10. the path search built into the box (Era version 3), in Node ----
  const pathMods = { ENDING, REASON, REASON_V2, CHAIN_REASON: registryMod.CHAIN_REASON, PRICES_V3: boxMod.PRICES_V3, WORST_V3 };
  const PATHS_WORKER_MS = 90000;    // a browser worker's cases, chains and price measurement, at most
  let pathsNode = null;
  try {
    pathsNode = valueOf(await thread, 'paths');
    r.metric('nodePaths', { ms: pathsNode.ms, casesMs: pathsNode.casesMs, priceMs: pathsNode.price.ms });
    pathsChecks(r, 'Node', pathsNode, null, pathMods);
    log(`paths: ${pathsNode.cases.length} cases, chain 3 head ${pathsNode.chain.v3.head.hash.slice(0, 16)}, price ${pathsNode.price.ms} ms`);
  } catch (e) {
    r.ok('Node: the path search part ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }

  // ---- 11. Era version 4 (delivery chain-era-v4), in Node ----
  const era4Mods = { ENDING, CHAIN_REASON: registryMod.CHAIN_REASON, PRICE_FACTOR: boxMod.PRICE_FACTOR, WORST_V4 };
  const e4 = byFile[ERA4_FILE] || [];
  r.atLeast(`version 4 vectors (${ERA4_FILE})`, e4.length, MIN_ERA4_VECTORS);
  r.atLeast(`${ERA4_FILE}: sweep vectors (one program on every fuel budget of a range)`, e4.filter((v) => v.sweep).length, MIN_ERA4_SWEEPS);
  r.atLeast('Node: runs of the sweep vectors (every budget, each against its sweep\'s digest)', fwd.budgets, MIN_ERA4_BUDGETS);
  r.ok(`${ERA4_FILE}: every vector runs at version 4 but those that show what version 3 refuses or keeps`, e4.every((v) => (v.budget && v.budget.version) === 4 || /version 3/.test(v.id)), short(e4.filter((v) => (v.budget && v.budget.version) !== 4 && !/version 3/.test(v.id)).map((v) => v.id)));
  try {
    const sameAsRef = (rel) => { const old = execFileSync('git', ['show', `${ERA3_REF}:${rel}`], { cwd: ROOT, maxBuffer: 1 << 28 }); const now = path.join(ROOT, rel); return fs.existsSync(now) && fs.readFileSync(now).equals(old); };
    const older = execFileSync('git', ['ls-tree', '-r', '--name-only', ERA3_REF, '--', 'blockchain/test/vectors'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
    const changed = older.filter((f) => !sameAsRef(f));
    r.ok(`versions 1 to 3 untouched: every vector file of ${ERA3_REF} (${older.length}, paths.json and state.json among them; all but ${ERA4_FILE}) byte-identical`, older.length >= 7 && older.some((f) => f.endsWith('/paths.json')) && changed.length === 0, short(changed));
    const heads = RECORDED_HEADS.filter((f) => !sameAsRef('blockchain/test/' + f));
    r.ok(`every recorded head of blockchain/test (${RECORDED_HEADS.join(', ')}) byte-identical to ${ERA3_REF}`, heads.length === 0, short(heads));
    r.ok(`game.era of ${ERA3_REF} holds the Era functions of the decimals (dnorm, dcmp, dadd, dsub)`, ['fn dnorm(', 'fn dcmp(', 'fn dadd(', 'fn dsub('].every((f) => era3Decimals.includes(f)));
  } catch (e) { r.ok(`git knows ${ERA3_REF} (the last commit of Era version 3)`, false, String(e.message).split('\n')[0]); }
  let era4Node = null;
  try {
    era4Node = valueOf(await thread, 'era4');
    r.metric('nodeEra4', { ms: era4Node.ms, totalMs: era4Node.totalMs, pairs: era4Node.decimals.pairs, fuel3: era4Node.decimals.fuel3, fuel4: era4Node.decimals.fuel4, worstPrice: era4Node.price && Math.max(...era4Node.price.rows.map((q) => q.ratio)) });
    era4Checks(r, 'Node', era4Node, null, era4Mods);
    log(`era 4: ${era4Node.reads.length} fuel() programs, ${era4Node.decimals.pairs} pairs of decimals, chain 4 head ${era4Node.chains.v4.head.hash.slice(0, 16)}, ${era4Node.totalMs} ms`);
  } catch (e) {
    r.ok('Node: the Era version 4 part ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }
  const cleanup = () => { for (const d of [chain.priceDir, rules.delayDir, faber.seatDir, faber.waitDir, faber.youngDir]) if (d) fs.rmSync(d, { recursive: true, force: true }); };

  // ---- 3, 4 and 6. Chromium and Firefox ----
  if (ctx?.browser === false) { cleanup(); r.metric('engines', 'skipped (--no-browser)'); return r.result(); }
  let pw;
  try { pw = await import('playwright-core'); } catch (e) { cleanup(); r.ok('playwright-core is installed', false, e.message); return r.result(); }
  const { srv, base } = await staticServer(files, { blocksJson: chain.texts ? JSON.stringify(chain.texts) : null, priceDir: chain.priceDir, delayDir: rules.delayDir, seatDir: faber.seatDir, waitDir: faber.waitDir, youngDir: faber.youngDir });
  const engines = {};
  r.metric('engines', engines);
  try {
    for (const engine of BROWSERS) {
      if (!engineOn(engine)) { engines[engine] = 'not run (--engine)'; continue; }
      let browser;
      try { browser = (await launch(pw[engine])).browser; } catch (e) {
        r.ok(`a cached ${engine} starts`, false, String(e.message).split('\n')[0]);
        continue;
      }
      engines[engine] = `${engine} ${browser.version()}`;
      log(engines[engine]);
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(60000);
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });
        await page.goto(`${base}/page.html`);
        t0 = performance.now();
        const p = await page.evaluate(pageVectors, { nodeFp });
        r.metric(`${engine}VectorsMs`, Math.round(performance.now() - t0));
        r.metric(`${engine}WorkerMs`, p.workerMs);
        const E = engine;
        r.ok(`${E} worker: every vector agrees with its expectation (ending, reason, fuel, result, digest)`, p.expectation.failing === 0 && p.expectation.count === fwd.count, p.expectation);
        r.ok(`${E} worker: fingerprints equal Node's, call by call (in order)`, p.workerForward.differing === 0 && p.workerForward.count === nodeFp.length, p.workerForward);
        r.ok(`${E} worker: fingerprints equal Node's, call by call (reverse order)`, p.workerReverse.differing === 0 && p.workerReverse.count === nodeFp.length, p.workerReverse);
        r.ok(`${E} page, box imported directly: fingerprints equal Node's`, p.mainClean.differing === 0 && p.mainClean.count === nodeFp.length, p.mainClean);
        r.ok(`${E} page, box imported directly, real store object: runs that did not end ok leave it byte-identical (no put, no delete, no writes)`, p.store.notOkChanged === 0 && p.store.notOk === st.notOk && p.store.runs === st.runs, short(p.store));
        r.ok(`${E} page, real store object: runs that ended ok leave exactly the vector's store after`, p.store.okWrong === 0 && p.store.ok === st.ok, short(p.store));
        r.ok(`${E} worker: every version 2 run gives its writes, and none unless it ended ok`, p.workerWrites.missing === 0 && p.workerWrites.notOkWithWrites === 0 && p.workerWrites.runs === st.runs && p.workerWrites.notOk === st.notOk, short(p.workerWrites));
        r.ok(`${E} page: Map.prototype.get, Array.prototype.sort, JSON.stringify replaced after the box was created`, p.mainStated.inForce && p.workerStated.inForce);
        r.ok(`${E} page, those replaced: the box on the page gives the same fingerprints (no digest changes)`, p.mainStated.differing === 0 && p.mainStated.count === nodeFp.length, p.mainStated);
        r.ok(`${E} page, those replaced: the box in its worker gives the same fingerprints`, p.workerStated.differing === 0 && p.workerStated.count === nodeFp.length, p.workerStated);
        r.ok(`${E} page: the wider set (slice, join, push, call, clz32...) replaced too`, p.mainLike.inForce);
        r.ok(`${E} page, the wider set replaced: the box on the page gives the same fingerprints`, p.mainLike.differing === 0 && p.mainLike.count === nodeFp.length, p.mainLike);
        r.ok(`${E} page: the host functions were put back`, p.restored);

        // ---- 4. endless loops through the worker ----
        await page.evaluate(pageLoopsStart, { sources: ENDLESS, n: LOOP_CALLS });
        const a = performance.now();
        const during = await page.evaluate(() => ({ done: window.__loopsDone, x: 1 + 1 }));
        const rtt = performance.now() - a;
        const L = await page.evaluate(() => window.__loops);
        r.metric(`${engine}Loops`, { totalMs: L.totalMs, ticks: L.ticks, maxGapMs: L.maxGapMs, callMs: L.runs.map((x) => x.ms), ticksInside: L.runs.map((x) => x.ticksInside) });
        r.equal(`${E}: endless-loop calls made`, L.runs.length, LOOP_CALLS);
        const bad = L.runs.filter((x) => x.defect || x.ending !== ENDING.outOfFuel || x.reason !== REASON.none || x.fuel !== LIMITS.fuel || x.digest !== loopNode[x.program].digest);
        r.ok(`${E} worker: every endless loop ends out of fuel (code ${ENDING.outOfFuel}) with fuel ${LIMITS.fuel} and Node's digest`, bad.length === 0, short(bad.slice(0, 3)));
        r.ok(`${E}: Playwright's round trip answered while the loops ran (within ${RTT_MS} ms)`, during.done === false && during.x === 2 && rtt <= RTT_MS, `done ${during.done}, ${Math.round(rtt)} ms`);
        const blind = L.runs.filter((x) => x.ms >= TICK_INSIDE_MS && x.ticksInside < 1);
        r.ok(`${E}: every endless-loop call of ${TICK_INSIDE_MS} ms or more saw the page's timer tick while it ran`, blind.length === 0 && L.runs.some((x) => x.ms >= TICK_INSIDE_MS), short(L.runs.map((x) => `${x.ms} ms ${x.ticksInside} ticks`)));
        r.atMost(`${E}: longest pause of the page's main thread during the loops (ms)`, L.maxGapMs, MAX_GAP_MS);

        // ---- 7. proposals and validators in a worker of the page, beside part 6's worker ----
        const t0j = performance.now();
        const judgeRun = page.evaluate(pageWorker, { url: '/chain-judge-worker.mjs', message: {}, ms: JUDGE_WORKER_MS })
          .then((x) => ({ ...x, totalMs: Math.round(performance.now() - t0j) }), (e) => ({ ok: false, error: String(e?.message || e) }));
        // ---- 8. a rule of all in a worker of the page, beside parts 6 and 7 ----
        const rulesRun = page.evaluate(pageWorker, { url: '/chain-rules-worker.mjs', message: {}, ms: RULES_WORKER_MS })
          .then((x) => ({ ...x, totalMs: Math.round(performance.now() - t0j) }), (e) => ({ ok: false, error: String(e?.message || e) }));
        // ---- 9. $FABER in a worker of the page, beside parts 6, 7 and 8 ----
        const faberRun = page.evaluate(pageWorker, { url: '/chain-faber-worker.mjs', message: {}, ms: FABER_WORKER_MS })
          .then((x) => ({ ...x, totalMs: Math.round(performance.now() - t0j) }), (e) => ({ ok: false, error: String(e?.message || e) }));
        // ---- 6. the chain of blocks in a worker of the page ----
        if (!chain.texts) r.ok(`${E}: the chain's blocks were authored in Node to replay here`, false, 'Node did not author them');
        else {
          t0 = performance.now();
          const w = await page.evaluate(pageWorker, { url: '/chain-blocks-worker.mjs', message: { tamperAt: TAMPER_AT, first: chain.first, allowance: ALLOWANCE }, ms: CHAIN_WORKER_MS });
          r.metric(`${engine}Chain`, w.ok ? { fetchMs: w.fetchMs, replayMs: w.replay.ms, priceMs: w.price.ms, totalMs: Math.round(performance.now() - t0) } : w.error);
          if (!w.ok) r.ok(`${E} chain worker ran to the end`, false, String(w.error).split('\n').slice(0, 3).join(' | '));
          else {
            chainChecks(r, `${E} worker`, w.replay, w.price, chain);
            allowanceChecks(r, `${E} worker`, w.allowances, chain.allowances);
            registryChecks(r, `${E} worker`, w.registry, chain.registry);
          }
        }
        const j = await judgeRun;
        r.metric(`${engine}Judge`, j.ok ? { ms: j.judge.ms, scenarioMs: j.judge.scenarioMs, totalMs: j.totalMs } : j.error);
        if (!j.ok) r.ok(`${E} judgement worker ran to the end`, false, String(j.error).split('\n').slice(0, 3).join(' | '));
        else if (!judgeNode) r.ok(`${E}: Node ran the judgement scenario to compare with`, false, 'Node did not');
        else judgeChecks(r, `${E} worker`, j.judge, judgeNode, judgeNode.record);
        const ru = await rulesRun;
        r.metric(`${engine}Rules`, ru.ok ? { ms: ru.rules.ms, scenarioMs: ru.rules.scenarioMs, replayMs: ru.rules.replayMs, totalMs: ru.totalMs } : ru.error);
        if (!ru.ok) r.ok(`${E} rule-of-all worker ran to the end`, false, String(ru.error).split('\n').slice(0, 3).join(' | '));
        else if (!rules.node) r.ok(`${E}: Node ran the rule-of-all scenario to compare with`, false, 'Node did not');
        else rulesChecks(r, `${E} worker`, ru.rules, rules.node, rules.record, rules.model);
        const fa = await faberRun;
        r.metric(`${engine}Faber`, fa.ok ? { ms: fa.faber.ms, scenarioMs: fa.faber.scenarioMs, replayMs: fa.faber.replayMs, drawMs: fa.faber.draw.ms, totalMs: fa.totalMs } : fa.error);
        if (!fa.ok) r.ok(`${E} $FABER worker ran to the end`, false, String(fa.error).split('\n').slice(0, 3).join(' | '));
        else if (!faber.node) r.ok(`${E}: Node ran the $FABER scenario to compare with`, false, 'Node did not');
        else faberChecks(r, `${E} worker`, fa.faber, faber.node, faber.record, faber.model);
        // ---- 10. the path search in a worker of its own, alone on the page (it measures its price) ----
        const pa = await page.evaluate(pageWorker, { url: '/chain-paths-worker.mjs', message: {}, ms: PATHS_WORKER_MS });
        r.metric(`${engine}Paths`, pa.ok ? { ms: pa.paths.ms, casesMs: pa.paths.casesMs, priceMs: pa.paths.price && pa.paths.price.ms } : pa.error);
        if (!pa.ok) r.ok(`${E} path search worker ran to the end`, false, String(pa.error).split('\n').slice(0, 3).join(' | '));
        else if (!pathsNode) r.ok(`${E}: Node ran the path search part to compare with`, false, 'Node did not');
        else pathsChecks(r, `${E} worker`, pa.paths, pathsNode, pathMods);
        // ---- 11. Era version 4 in a worker of its own, alone on the page after part 10 (it measures its price) ----
        const e4w = await page.evaluate(pageWorker, { url: '/chain-era4-worker.mjs', message: { era3Decimals }, ms: ERA4_WORKER_MS });
        r.metric(`${engine}Era4`, e4w.ok ? { ms: e4w.era4.ms, totalMs: e4w.era4.totalMs, worstPrice: e4w.era4.price && Math.max(...e4w.era4.price.rows.map((q) => q.ratio)) } : e4w.error);
        if (!e4w.ok) r.ok(`${E} Era version 4 worker ran to the end`, false, String(e4w.error).split('\n').slice(0, 3).join(' | '));
        else if (!era4Node) r.ok(`${E}: Node ran the Era version 4 part to compare with`, false, 'Node did not');
        else era4Checks(r, `${E} worker`, e4w.era4, era4Node, era4Mods);
        r.equal(`${E}: no page errors`, errs, []);
      } catch (e) {
        r.ok(`${engine} part ran to the end`, false, String(e?.message || e).split('\n')[0]);
      } finally { await browser.close().catch(() => {}); }
    }
  } finally { await new Promise((res) => srv.close(res)); cleanup(); }
  return r.result();
}

/** In the page: a module worker of its own (lib/chain-blocks-worker.mjs, lib/chain-judge-worker.mjs) given `message`, at most `ms`. */
function pageWorker({ url, message, ms }) {
  return new Promise((resolve) => {
    const w = new Worker(url, { type: 'module' });
    const done = (x) => { clearTimeout(timer); w.terminate(); resolve(x); };
    const timer = setTimeout(() => done({ ok: false, error: `no answer within ${ms} ms` }), ms);
    w.onmessage = (e) => done(e.data);
    w.onerror = (e) => done({ ok: false, error: 'worker error: ' + (e.message || 'unknown') });
    w.postMessage(message);
  });
}

/** The checks of judgeProbe (lib/chain-judge-probe.mjs), the same for every engine; node: Node's run, to agree with (null in Node). */
function judgeChecks(r, E, x, node, record) {
  r.equal(`${E}: the judgement scenario's own checks (at least ${JUDGE_MIN_CHECKS}) that fail`, { checks: x.checks >= JUDGE_MIN_CHECKS ? 'enough' : x.checks, failed: x.failed }, { checks: 'enough', failed: [] });
  r.equal(`${E}: the judgement scenario ends on the recorded head (judge-head.json: height, hash, state digest, every block's hash and state)`, [x.head.height, x.head.hash, x.head.state, x.heads], [record.height, record.hash, record.state, record.heads]);
  r.ok(`${E}: the three nodes keep the same proposals and end on the same head`, x.nodesAgree === true);
  r.equal(`${E}: proposals made`, x.proposals.length, JUDGED.length);
  // every proposal as the contract's rules say it ends
  const got = x.proposals.map((p, i) => [i + 1, p.name, p.author, p.state, p.jury.length, p.approved]);
  r.equal(`${E}: every proposal's thing, author, state, jury size and approved numbers (home only, juries of two, 3 of 3 with the median, 2 of 3 with the least favourable of two, refusals)`, JSON.stringify(got), JSON.stringify(JUDGED));
  const bad = [];
  x.proposals.forEach((p, i) => {
    const seats = p.jury.map((s) => s.v);
    if (seats.includes(p.author) || new Set(seats).size !== seats.length) bad.push(`#${i + 1} jury ${seats} (author ${p.author})`);
    if (p.jury.some((s) => s.vote && (s.vote.block < s.drawn || (p.decided !== null && s.vote.block > p.decided)))) bad.push(`#${i + 1} a vote outside its seat's time`);
  });
  r.ok(`${E}: no jury holds its proposal's author or a validator twice; every vote counted lies between its seat's draw and the decision`, bad.length === 0, short(bad));
  const P = (n) => x.proposals[n - 1] || { jury: [] };
  r.ok(`${E}: juries of two (#3 to #5) are p1 and p2 with nothing drawn; juries of three (#6, #7) drawn in a block carrying a draw`,
    [3, 4, 5].every((n) => P(n).jury.map((s) => s.v).sort().join() === 'p1,p2' && !x.draws.includes(P(n).block)) && [6, 7].every((n) => x.draws.includes(P(n).block) && P(n).jury.every((s) => s.drawn === P(n).block)),
    short({ draws: x.draws, juries: [3, 4, 5, 6, 7].map((n) => [n, P(n).block, P(n).jury.map((s) => s.v + '@' + s.drawn)]) }));
  r.equal(`${E}: #6 decided 3 of 3 (approve, correct 240, correct 250) in one block`, P(6).jury.map((s) => [s.vote && s.vote.verdict, s.vote && s.vote.numbers, s.vote && s.vote.block === P(6).decided]), [['approve', null, true], ['correct', [{ name: 'max', value: 240 }], true], ['correct', [{ name: 'max', value: 250 }], true]]);
  r.equal(`${E}: the texts of what is missing kept for the refused proposals' authors`, { 4: P(4).jury.map((s) => s.vote && s.vote.missing).filter(Boolean), 8: P(8).jury.map((s) => s.vote && s.vote.missing).filter(Boolean) }, JUDGE_TEXTS);
  r.equal(`${E}: #9 and #10: their first juror's vote signed by its delegated key d0 for it`, [P(9).jury[0] && P(9).jury[0].vote && P(9).jury[0].vote.by, P(10).jury[0] && P(10).jury[0].vote && P(10).jury[0].vote.by], ['d0', 'd0']);
  const p11 = P(11), seats11 = p11.jury.map((s) => s.drawn);
  r.ok(`${E}: #11: the juror who voted keeps the seat drawn at block ${p11.block}; the two silent seats drawn again at least a day (${JUDGE.day} blocks) later, in a block carrying a draw`,
    seats11.length === 3 && seats11[0] === p11.block && seats11[1] === seats11[2] && seats11[1] - p11.block >= JUDGE.day && x.draws.includes(seats11[1]) && p11.jury.every((s) => s.vote && s.vote.verdict === 'approve'), short(p11.jury));
  const v = x.versions;
  r.equal(`${E}: the things in force with the approved numbers (readable by any reader); the board's version 1 retired by version 2 of another author; home only and refused ones as they are`,
    JSON.stringify(['board', 'counter', 'pair', 'pair2', 'pair3', 'wall', 'spam', 'tenth'].map((t) => [t, v[t] && v[t].map((y) => [y.version, y.state, y.author, y.numbers])])),
    JSON.stringify([['board', [[1, 'retired', 'p0', { max: 250 }], [2, 'in force', 'p5', { max: 280 }]]], ['counter', [[1, 'home only', 'p0', { step: 1 }]]], ['pair', [[1, 'in force', 'p0', { fee: 12, rate: 90 }]]], ['pair2', null], ['pair3', [[1, 'in force', 'p0', { cost: 7 }]]], ['wall', [[1, 'in force', 'p6', { cost: 9 }]]], ['spam', null], ['tenth', [[1, 'in force', 'p7', {}]]]]));
  r.equal(`${E}: a view of the board in force reads its approved numbers`, x.views.boardLimits, '{"max":280}');
  r.ok(`${E}: a fresh node replays the ${JUDGE_MIN_REPLAYED}+ blocks before the day to the author's hash and state digest at each`, x.replay.replayed >= JUDGE_MIN_REPLAYED && x.replay.refused === null && x.replay.differs === null, short(x.replay));
  const T = x.drawTamper, tb = (T.tries || []).filter((t) => !t.changed || t.ok || t.why !== t.expect);
  r.ok(`${E}: block ${T.height}, the first that draws, offered with its draw removed, signed by another, for another height (re-signed by the author: "draw") and changed as relayed ("signature"): each refused, the head kept`,
    (T.tries || []).length === 4 && tb.length === 0 && T.headKept === true, short(tb.length ? tb : T));
  r.ok(`${E}: then the block as made is taken and draws the same juries (#${(T.proposals || []).join(', #')})`, T.genuine === true && T.jurySame === true && (T.proposals || []).length >= 1, short(T));
  if (node) {
    const pick = (y) => JSON.stringify([y.head, y.heads, y.draws, y.proposals, y.versions, y.views, y.validators, y.replay, y.drawTamper.tries]);
    r.equal(`${E}: juries, draws, votes, approved numbers, versions and validators, field by field, as in Node`, pick(x), pick(node));
  }
}

/** Part 8 in Node: the contract's constants, the copy of blockchain/src with RULES.delayDays 2, the probe, the model from the block texts. */
async function rulesNode(r, log) {
  const out = { node: null, record: null, model: null, delayDir: null };
  try {
    out.record = JSON.parse(fs.readFileSync(RULES_RECORD, 'utf8'));
    r.equal(`the recorded head of a rule of all (blockchain/test/rules-head.json) is of ${RULES_BLOCKS} blocks`, out.record.height, RULES_BLOCKS);
    r.equal('the lengths of time in days are the contract\'s (active 7 days, a vote 3, in force 1 day after) and a day is 86,400 blocks when a genesis names none',
      [RULES.activeDays, RULES.voteDays, RULES.delayDays, RULES.day], [CONTRACT_DAYS.activeDays, CONTRACT_DAYS.voteDays, CONTRACT_DAYS.delayDays, CONTRACT_DAY]);
    r.ok('the rules that run at every block: their shares fit in the fuel set aside, which leaves the orders most of a block', RULES.share * RULES.every <= RULES.fuel && RULES.fuel < chainMod.CHAIN.blockFuel / 2, short({ share: RULES.share, every: RULES.every, fuel: RULES.fuel, block: chainMod.CHAIN.blockFuel }));
    const someone = await cryptoMod.ed25519.signer(cryptoMod.hash('erafaber-verify-chain-rules-genesis'));
    const gs = [rulesScenarioMod.rulesGenesis(someone, SHORT_DAY), rulesScenarioMod.rulesGenesis(someone, SHORT_DAY + 1), chainMod.makeGenesis(rulesScenarioMod.RULES_CHAIN, someone.pub, [ledgerMod.LEDGER], { chain: 2, charter: rulesScenarioMod.CHARTER_1 })];
    r.equal('the day is in the genesis and its hash: days of 5 and 6 blocks and the default give three chains; the default is the contract\'s day',
      [new Set(gs.map(chainMod.genesisHash)).size, gs.map((g) => g.day), gs.map((g) => chainMod.chainParams(g).window)], [3, [SHORT_DAY, SHORT_DAY + 1, CONTRACT_DAY], [SHORT_DAY, SHORT_DAY + 1, CONTRACT_DAY].map((d) => d * CONTRACT_DAYS.activeDays)]);

    // the copy of blockchain/src with RULES.delayDays one more, for Node and for the browsers
    out.delayDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-verify-chain-delay-'));
    const src = path.join(BOX, 'src');
    for (const f of fs.readdirSync(src)) if (f.endsWith('.js')) fs.copyFileSync(path.join(src, f), path.join(out.delayDir, f));
    const limits = fs.readFileSync(path.join(out.delayDir, 'limits.js'), 'utf8');
    const was = 'delayDays: ' + RULES.delayDays + ',', changed = limits.replace(was, 'delayDays: ' + (RULES.delayDays + 1) + ',');
    r.ok(`the copy of blockchain/src has RULES.delayDays ${RULES.delayDays + 1} (once) instead of ${RULES.delayDays}`, changed !== limits && limits.split(was).length === 2);
    fs.writeFileSync(path.join(out.delayDir, 'limits.js'), changed);
    const DelayNode = (await import(pathToFileURL(path.join(out.delayDir, 'node.js')).href)).Node;
    r.equal('the changed copy\'s limits have the changed delay', (await import(pathToFileURL(path.join(out.delayDir, 'limits.js')).href)).RULES.delayDays, RULES.delayDays + 1);

    const x = await rulesProbe({ Node: ChainNode, MemoryStorage, chain: chainMod, canon: canonMod, crypto: cryptoMod, scenario: rulesScenarioMod, DelayNode });
    r.metric('nodeRules', { ms: x.ms, scenarioMs: x.scenarioMs, replayMs: x.replayMs, height: x.head.height, checks: x.checks });
    const P = { window: CONTRACT_DAYS.activeDays * SHORT_DAY, vote: CONTRACT_DAYS.voteDays * SHORT_DAY, delay: CONTRACT_DAYS.delayDays * SHORT_DAY };
    out.model = rulesModel(x.blockTexts, x.who, P);
    r.metric('rulesModel', { votes: out.model.votes, refused333: out.model.notInElectorate, firstApproval: out.model.firstApproval });
    rulesChecks(r, 'Node', x, null, out.record, out.model);
    log(`rules: ${x.head.height} blocks, ${x.proposals.length} proposals, head ${x.head.hash.slice(0, 16)}`);
    delete x.blockTexts; delete x.who;
    out.node = x;
  } catch (e) {
    r.ok('Node: the rule-of-all part ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }
  return out;
}

/**
 * What the contract's rules give from the block texts alone (nothing of the node's state): who is
 * active after each block, every vote of all (electorate, yes, no, decision, the block it comes into
 * force at), the version in force of each rule, the rules that run at every block, the charter's
 * version and the open votes at every height, and the ballots that break the electorate.
 * P: {window, vote, delay} in blocks; who: participant -> role.
 */
function rulesModel(texts, who, P) {
  const blocks = texts.map((t) => chainMod.readBlock(t).block), H = blocks.length;
  const actors = [new Set()], props = [];
  for (const b of blocks) {
    const s = new Set();
    b.orders.forEach((o, i) => {
      const rc = b.receipts[i];
      // an order counts for its participant (a delegated key's for the one it votes for), one refused 312 for no one
      if (rc.reason !== chainMod.CHAIN_REASON.votesOnly) s.add(o.for !== undefined ? o.for : o.signer);
      if (o.kind === 'propose' && rc.ending === ENDING.ok) props.push({ n: props.length + 1, block: b.height, size: o.size === undefined ? null : o.size, name: o.size === 'charter' ? 'charter' : o.name, every: o.every === true });
    });
    actors.push(s);
  }
  const activeAt = (h) => { const s = new Set(); for (let k = Math.max(1, h - P.window); k <= Math.min(h - 1, H); k++) for (const x of actors[k]) s.add(x); return s; };
  const votes = [], problems = [];
  let notInElectorate = 0;
  for (const p of props) {
    if (p.size === null) continue;
    const E = activeAt(p.block), ends = p.block + P.vote, perBlock = new Map(), voted = new Set();
    let yes = 0, no = 0;
    for (const b of blocks) b.orders.forEach((o, i) => {
      if (o.kind !== 'ballot' || o.proposal !== p.n) return;
      const rc = b.receipts[i], actor = o.for !== undefined ? o.for : o.signer;
      if (rc.reason === chainMod.CHAIN_REASON.notInElectorate) { notInElectorate++; if (E.has(actor)) problems.push(`#${p.n} block ${b.height}: ${who[actor]} refused as outside the electorate, but active at block ${p.block}`); }
      if (rc.ending !== ENDING.ok) return;
      if (!E.has(actor)) problems.push(`#${p.n} block ${b.height}: a ballot of ${who[actor]} taken, not active at block ${p.block}`);
      if (voted.has(actor)) problems.push(`#${p.n} block ${b.height}: a second ballot of ${who[actor]} taken`);
      voted.add(actor);
      if (o.choice === 'yes') { yes++; perBlock.set(b.height, (perBlock.get(b.height) || 0) + 1); } else no++;
      p.lastBallot = b.height;
    });
    let decided = null, approved = false, cum = 0;
    for (let d = p.block; d < ends && d <= H; d++) { cum += perBlock.get(d) || 0; if (3 * cum > 2 * E.size) { decided = d; approved = true; break; } }
    if (!approved && H >= ends) decided = ends;
    if (p.lastBallot !== undefined && decided !== null && p.lastBallot > decided) problems.push(`#${p.n}: a ballot taken at block ${p.lastBallot}, after the end at ${decided}`);
    const at = approved ? decided + P.delay : null;
    votes.push({ n: p.n, name: p.name, size: p.size, every: p.every, block: p.block, electorate: E.size, yes, no, decided, at, approved,
      state: approved ? (at <= H ? 'in force' : 'approved') : decided !== null ? 'refused' : 'open' });
  }
  const atH = (h) => {
    const versions = {}, every = [];
    for (const full of RULE_NAMES) {
      const nm = full.replace(/^chain\./, '');
      const inForce = votes.filter((v) => v.size === 'rule' && v.name === nm && v.approved && v.at <= h);
      const n = (nm === 'ledger' ? 1 : 0) + inForce.length;   // chain.ledger is a seed of the genesis
      versions[full] = n === 0 ? null : n;
      if (inForce.length && inForce[inForce.length - 1].every) every.push(nm);
    }
    every.sort();
    const open = votes.filter((v) => v.block <= h && !(v.decided !== null && !v.approved && v.decided <= h) && !(v.approved && v.at <= h)).map((v) => v.n);
    const charter = 1 + votes.filter((v) => v.size === 'charter' && v.approved && v.at <= h).length;
    const act = activeAt(h + 1);
    return { count: act.size, active: [...act].map((p) => who[p]).sort(), versions, every, open, charter };
  };
  const series = [];
  for (let h = 1; h <= H; h++) series.push({ h, ...atH(h) });
  const firstApproval = Math.min(...votes.filter((v) => v.approved).map((v) => v.decided));
  return { votes, series, problems, notInElectorate, firstApproval };
}

/** The checks of rulesProbe (lib/chain-rules-probe.mjs), the same for every engine; node: Node's run, to agree with (null in Node); model: rulesModel of Node's blocks. */
function rulesChecks(r, E, x, node, record, model) {
  r.equal(`${E}: the rule-of-all scenario's own checks (at least ${RULES_MIN_CHECKS}) that fail`, { checks: x.checks >= RULES_MIN_CHECKS ? 'enough' : x.checks, failed: x.failed }, { checks: 'enough', failed: [] });
  r.equal(`${E}: the rule-of-all scenario ends on the recorded head (rules-head.json: height, hash, state digest, every block's hash and state)`, [x.head.height, x.head.hash, x.head.state, x.heads], [record.height, record.hash, record.state, record.heads]);
  r.equal(`${E}: the chain's genesis fixes a day of ${SHORT_DAY} blocks: active for ${CONTRACT_DAYS.activeDays} days, a vote of ${CONTRACT_DAYS.voteDays}, in force ${CONTRACT_DAYS.delayDays} day after (in blocks)`,
    [x.genesis.chain, x.genesis.day, x.params.day, x.params.window, x.params.vote, x.params.delay], [2, SHORT_DAY, SHORT_DAY, CONTRACT_DAYS.activeDays * SHORT_DAY, CONTRACT_DAYS.voteDays * SHORT_DAY, CONTRACT_DAYS.delayDays * SHORT_DAY]);
  r.ok(`${E}: the three nodes keep the same votes and end on the same head`, x.nodesAgree === true);
  const got = x.proposals.map((p, i) => [i + 1, p.name, p.size, p.author, p.state, p.electorate, p.yes, p.no, p.decided, p.at]);
  r.equal(`${E}: every vote's name, size, author, state, electorate, yes, no, end and block in force (approved early, refused on time, exactly 2/3 not enough, a jury's thing apart)`, JSON.stringify(got), JSON.stringify(RULED));
  const mv = model.votes.map((v) => [v.n, v.name, v.size, v.state, v.electorate, v.yes, v.no, v.decided, v.at]);
  const nv = x.proposals.map((p, i) => [i + 1, p.name, p.size, p.state, p.electorate, p.yes, p.no, p.decided, p.at]).filter((v) => v[2] !== null);
  r.equal(`${E}: every vote of all as the model from the block texts gives it (electorate = the active at its block, yes and no of the ballots taken, the first block with more than 2/3 yes, else ${CONTRACT_DAYS.voteDays} days; in force a day after)`, JSON.stringify(nv), JSON.stringify(mv));
  r.equal(`${E}: no ballot taken from outside the electorate, twice or after the end, none refused 333 from inside it`, model.problems, []);
  r.atLeast(`${E}: ballots refused as outside the electorate (one active only after the proposal, one never active, one no longer active)`, model.notInElectorate, 3);
  r.equal(`${E}: a fresh node replays every block, at each the author's hash and state digest, ending on the same votes, rules, charter and active set`, x.replay, { refused: null, differs: null, end: true });
  r.equal(`${E}: blocks read after by the fresh node`, x.series.length, RULES_BLOCKS);
  const bad = [];
  x.series.forEach((y, i) => {
    const m = model.series[i];
    if (!m || canonMod.canon([y.h, y.count, y.active]) !== canonMod.canon([m.h, m.count, m.active]) || y.count !== y.listCount) bad.push({ h: y.h, node: [y.count, y.listCount, y.active], model: m && [m.count, m.active] });
  });
  r.equal(`${E}: after every block, the count and the set of the active (node.active, node.activeList) are the model's (an order in the last ${CONTRACT_DAYS.activeDays * SHORT_DAY} blocks)`, bad.slice(0, 3), []);
  r.ok(`${E}: the count of the active moves (up and down) in the scenario`, new Set(x.series.map((y) => y.count)).size >= 4, short(x.series.map((y) => y.count)));
  const later = (y) => JSON.stringify([y.h, y.open, y.every, y.charter, y.versions]);
  r.equal(`${E}: after every block, the open votes, the rules that run at every block, the charter's version and each rule's version in force are the model's`,
    x.series.map((y, i) => [later(y), model.series[i] ? later(model.series[i]) : null]).filter(([a, b]) => a !== b).slice(0, 2), []);
  // the blocks where something came into force, read from the fresh node
  const changes = [];
  for (let i = 1; i < x.series.length; i++) {
    const a = x.series[i - 1], b = x.series[i];
    for (const n of RULE_NAMES) if (a.versions[n] !== b.versions[n]) changes.push([b.h, n, b.versions[n]]);
    if (a.charter !== b.charter) changes.push([b.h, 'charter', b.charter]);
  }
  r.equal(`${E}: the blocks things came into force at, exactly a day after their vote ended (ledger 2 at 9; weather, spin and fault at 16; the charter 2 and spin 2 at 66)`, changes,
    [[9, 'chain.ledger', 2], [16, 'chain.weather', 1], [16, 'chain.spin', 1], [16, 'chain.fault', 1], [66, 'chain.spin', 2], [66, 'charter', 2]]);
  // the rules that ran at the start of each block
  const ranBad = [], everyBad = [];
  let weatherOk = 0;
  x.series.forEach((y, i) => {
    const names = y.ran.map((z) => z[0]), fuel = y.ran.reduce((s, z) => s + z[3], 0);
    if (JSON.stringify(names) !== JSON.stringify(model.series[i].every)) everyBad.push({ h: y.h, ran: names, model: model.series[i].every });
    if (names.length > RULES.every || fuel > RULES.fuel || y.ran.some((z) => z[3] > RULES.share)) ranBad.push({ h: y.h, ran: y.ran });
    for (const [name, ending, , f] of y.ran) {
      if (ending !== RULES_EVERY[name] || (name === 'spin' && f !== RULES.share)) ranBad.push({ h: y.h, name, ending, fuel: f });
      if (name === 'weather' && ending === ENDING.ok) weatherOk++;
    }
  });
  r.equal(`${E}: every block's record names the rules in force that run at every block, by name (from ${RULES_AT}: fault, spin, weather; from 66: fault, weather)`, everyBad.slice(0, 3), []);
  r.equal(`${E}: in every record fault faults, spin runs out of its share (${RULES.share}) and weather ends ok; at most ${RULES.every} rules, each within its share, together within ${RULES.fuel}`, ranBad.slice(0, 3), []);
  r.equal(`${E}: what the rules wrote: the weather counter is the blocks it ran in (${RULES_BLOCKS - RULES_AT + 1}), its value that of the last block; nothing of the faulting or the out-of-fuel rule kept`,
    [x.reads.weatherBlocks, x.reads.weatherNow, x.reads.spinAt, x.reads.faultAt, weatherOk], [String(RULES_BLOCKS - RULES_AT + 1), canonMod.canon({ height: RULES_BLOCKS, rain: (RULES_BLOCKS * 7) % 10 }), null, null, RULES_BLOCKS - RULES_AT + 1]);
  r.equal(`${E}: a late node loaded from the snapshot of block ${SNAP_AT} (approved, not yet in force) and the blocks after reaches the same head, votes, rules, charter and active set`, x.late, { from: SNAP_AT, refused: null, same: true, loadedAt: SNAP_AT });
  const T = x.tamper, tb = T.tries.filter((t) => !t.changed || t.ok || t.why !== t.expect);
  r.ok(`${E}: block ${RULES_AT}, the first that runs rules, offered with its record changed (a fuel, an ending, the order, removed; re-signed by the author: "rules") and a digest changed as relayed ("signature"): each refused, the head kept, then the block as made taken`,
    T.tries.length === 5 && tb.length === 0 && T.headKept === true && T.genuine === true, short(tb.length ? tb : T));
  r.equal(`${E}: a node with RULES.delayDays ${RULES.delayDays + 1} takes the blocks before the first approval and refuses that block (${model.firstApproval}) on its receipt`,
    x.delay && [x.delay.refused && x.delay.refused.height, x.delay.refused && x.delay.refused.why, x.delay.headHeight], [model.firstApproval, 'receipt', model.firstApproval - 1]);
  if (node) {
    const pick = (y) => JSON.stringify([y.head, y.heads, y.params, y.proposals, y.series, y.replay, y.late, y.tamper.tries, y.delay, y.reads, y.texts]);
    r.equal(`${E}: block texts, votes, electorates, counts, the active, activation blocks and the rules' records, field by field, as in Node`, pick(x), pick(node));
  }
}

/** Part 9 in Node: the contract's first amounts, the copies of blockchain/src with FIRST.seat 11 and FIRST.waitDays 8, the probe, the model from the block texts. */
async function faberNode(r, log) {
  const out = { node: null, record: null, model: null, seatDir: null, waitDir: null, youngDir: null };
  try {
    out.record = JSON.parse(fs.readFileSync(FABER_RECORD, 'utf8'));
    r.equal(`the recorded head of $FABER (blockchain/test/faber-head.json) is of ${FABER_BLOCKS} blocks`, out.record.height, FABER_BLOCKS);
    const F = faberMod.FIRST;
    r.equal('the first amounts of blockchain/src/faber.js are the contract\'s (a valid vote 10, a seat 10, the smallest deposit 100, the starting amount 100, the ceiling 1,000, 10 judgements, 7 days, a cut 20, planting 1 in 10, young 1,000)', { ...F }, CONTRACT_AMOUNTS);
    const src = path.join(BOX, 'src');
    const copy = (prefix, was, now) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
      for (const f of fs.readdirSync(src)) if (f.endsWith('.js')) fs.copyFileSync(path.join(src, f), path.join(dir, f));
      const text = fs.readFileSync(path.join(dir, 'faber.js'), 'utf8'), changed = text.replace(was, now);
      r.ok(`the copy of blockchain/src has "${now}" (once) instead of "${was}" in faber.js`, changed !== text && text.split(was).length === 2);
      fs.writeFileSync(path.join(dir, 'faber.js'), changed);
      return dir;
    };
    out.seatDir = copy('erafaber-verify-faber-seat-', 'seat: ' + F.seat + ',', 'seat: ' + (F.seat + 1) + ',');
    out.waitDir = copy('erafaber-verify-faber-wait-', 'waitDays: ' + F.waitDays + ',', 'waitDays: ' + (F.waitDays + 1) + ',');
    out.youngDir = copy('erafaber-verify-faber-young-', 'young: ' + F.young + ' }', 'young: ' + YOUNG_COPY + ' }');
    const imp = (dir, f) => import(pathToFileURL(path.join(dir, f)).href);
    r.equal('the changed copies\' first amounts: a seat one more, a withdrawal a day longer, young ' + YOUNG_COPY, [(await imp(out.seatDir, 'faber.js')).FIRST.seat, (await imp(out.waitDir, 'faber.js')).FIRST.waitDays, (await imp(out.youngDir, 'faber.js')).FIRST.young], [F.seat + 1, F.waitDays + 1, YOUNG_COPY]);
    const SeatNode = (await imp(out.seatDir, 'node.js')).Node, WaitNode = (await imp(out.waitDir, 'node.js')).Node, YoungNode = (await imp(out.youngDir, 'node.js')).Node;
    const x = await faberProbe({ Node: ChainNode, MemoryStorage, chain: chainMod, canon: canonMod, crypto: cryptoMod, scenario: faberScenarioMod, faber: faberMod, judge: judgeSrcMod, SeatNode, WaitNode, YoungNode });
    r.metric('nodeFaber', { ms: x.ms, scenarioMs: x.scenarioMs, replayMs: x.replayMs, drawMs: x.draw.ms, height: x.head.height, checks: x.checks });
    out.model = faberModel(x);
    r.metric('faberModel', { starts: out.model.starters.flat().length, draws: out.model.juries.length, delegated: out.model.delegated });
    faberChecks(r, 'Node', x, null, out.record, out.model);
    log(`faber: ${x.head.height} blocks, head ${x.head.hash.slice(0, 16)}, supply ${JSON.stringify(x.series.at(-1).supply)}`);
    delete x.blockTexts; delete x.who;
    out.node = x;
  } catch (e) {
    r.ok('Node: the $FABER part ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }
  return out;
}

/**
 * What the block texts give, with the contract's rules (Node's run, which has the texts and the keys):
 * every block's orders by role with their reasons; the keys whose starting amount each block must create
 * (a key's first order with no `for`, not a key delegated for votes); the juries of three recomputed:
 * for every proposal whose block drew once (~draws one more) and no order before it in the block changes
 * a weight, the seed SHA-256("erafaber-chain-jury:v1\n" + the block's draw + "\n" + the count of draws),
 * the candidates every enrolled key of weight above 0 before the block but the author, in key order,
 * drawn by drawModel.
 */
function faberModel(x) {
  const S = x.series, roleOf = (p) => (p === undefined ? null : x.who[p] || (p === x.authorPub ? 'author' : 'other'));
  const pubOf = Object.fromEntries(Object.entries(x.who).map(([p, k]) => [k, p]));
  const blocks = [], seen = new Set(), delegated = new Set(), starters = [[]];
  x.blockTexts.forEach((t, i) => {
    const b = chainMod.readBlock(t).block, st = [];
    const orders = b.orders.map((o, j) => ({ kind: o.kind, size: o.size === undefined ? null : o.size, signer: roleOf(o.signer), for: o.for === undefined ? null : roleOf(o.for), reason: b.receipts[j].reason, amounts: o.amounts || null, amount: o.amount === undefined ? null : o.amount }));
    b.orders.forEach((o, j) => {
      const s = orders[j].signer;
      if (o.for === undefined && !delegated.has(s) && !seen.has(s)) { seen.add(s); st.push(s); }
      if (o.kind === 'delegate' && b.receipts[j].reason === 0) delegated.add(roleOf(o.key));
    });
    blocks.push({ h: i + 1, draw: b.draw === undefined ? null : b.draw, orders });
    starters.push(st);
  });
  const juries = [], skipped = [];
  for (let h = 1; h < S.length; h++) {
    if (S[h].draws - S[h - 1].draws !== 1) continue;
    const p = S[h].props.find((q) => q && q.jury && q.block === h && q.jury.some((s) => s[1] === h));
    const M = blocks[h - 1];
    const at = p ? M.orders.findIndex((o) => o.kind === 'propose' && o.size === null && o.signer === p.author && o.reason === 0) : -1;
    if (!p || at < 0 || M.orders.slice(0, at).some((o) => ['deposit', 'withdraw', 'enrol'].includes(o.kind)) || M.draw === null) { skipped.push(h); continue; }
    const cands = [];
    x.roles.forEach((k, i) => { if (k !== p.author && S[h - 1].enrolled[i] && S[h - 1].bal[i].weight > 0) cands.push({ pub: pubOf[k], weight: S[h - 1].bal[i].weight }); });
    cands.sort((a, b) => (a.pub < b.pub ? -1 : 1));
    const seed = cryptoMod.hash('erafaber-chain-jury:v1\n' + M.draw + '\n' + (S[h - 1].draws + 1));
    const want = drawModel(cryptoMod.hash, seed, cands, DRAW_K).map(roleOf).sort();
    juries.push({ h, proposal: S[h].props.indexOf(p) + 1, candidates: cands.length, got: p.jury.filter((s) => s[1] === h).map((s) => s[0]).sort(), want });
  }
  return { blocks, starters, delegated: [...delegated], juries, skipped };
}

/** The checks of faberProbe (lib/chain-faber-probe.mjs), the same for every engine; node: Node's run, to agree with (null in Node); model: faberModel of Node's blocks. */
function faberChecks(r, E, x, node, record, model) {
  const S = x.series, R = chainMod.CHAIN_REASON, K = x.roles, ix = (k) => K.indexOf(k);
  r.equal(`${E}: the $FABER scenario's own checks (at least ${FABER_MIN_CHECKS}) that fail`, { checks: x.checks >= FABER_MIN_CHECKS ? 'enough' : x.checks, failed: x.failed }, { checks: 'enough', failed: [] });
  r.equal(`${E}: the $FABER scenario ends on the recorded head (faber-head.json: height, hash, state digest, every block's hash and state)`, [x.head.height, x.head.hash, x.head.state, x.heads], [record.height, record.hash, record.state, record.heads]);
  r.ok(`${E}: its three nodes end on the same head, balances of every key, supply, amounts and proposals`, x.nodesAgree === true);
  r.equal(`${E}: the genesis: chain version 2, a day of ${FABER_DAY} blocks, the seed faber, no grants (delivery chain-review); the node's params have $FABER`,
    [x.genesis.chain, x.genesis.day, x.genesis.seeds.includes('faber'), x.genesis.grants, x.params.faber, x.params.day], [2, FABER_DAY, true, null, true, FABER_DAY]);
  r.equal(`${E}: a fresh node replays the ${FABER_BLOCKS} blocks, at each the author's hash and state digest, ending on the same balances, supply, amounts and proposals`, [x.replay, S.length], [{ refused: null, differs: null, end: true }, FABER_BLOCKS + 1]);
  r.equal(`${E}: a late node loaded from the snapshot of block ${FABER_SNAP_AT} (two withdrawals waiting, a deposit made meanwhile) and the blocks after reaches the same end`, x.late, { from: FABER_SNAP_AT, loadedAt: FABER_SNAP_AT, refused: null, same: true });

  // the invariant, on the fresh node's reads, after every block
  const sum = (s, k) => s.bal.reduce((a, b) => a + b[k], 0);
  const inv = S.filter((s) => { const f = sum(s, 'free'), l = sum(s, 'locked'), d = sum(s, 'deposit'), t = s.supply; return t.total !== t.created - t.destroyed - t.cut || t.cut !== 0 || f + l + d !== t.total || f !== t.free || l !== t.locked || d !== t.deposit; })
    .map((s) => ({ h: s.h, supply: s.supply, free: sum(s, 'free'), locked: sum(s, 'locked'), deposit: sum(s, 'deposit') }));
  r.equal(`${E}: after every block (0 to ${FABER_BLOCKS}) created - destroyed - cut is the sum of every key's free, locked and deposited $FABER (node.balance), and each kind's sum is the chain's total of it; nothing cut (no review here)`, inv.slice(0, 3), []);
  r.equal(`${E}: at block 0 no $FABER exists (the genesis grants nothing), nothing is earned, and the amounts in force are the contract's first ones (version 0)`, [S[0].supply, S[0].amounts], [{ created: 0, destroyed: 0, cut: 0, total: 0, free: 0, locked: 0, deposit: 0, earned: 0 }, { ...CONTRACT_AMOUNTS, version: 0 }]);
  // what the World has earned (delivery chain-upgrades, 0a): created - destroyed - cut - the starting amounts created, after every block
  if (model) {
    let starts = 0;
    const earnedBad = [];
    S.forEach((s, h) => { if (h > 0) starts += s.amounts.start * model.starters[h].length; const t = s.supply; if (t.earned !== t.created - t.destroyed - t.cut - starts) earnedBad.push({ h, supply: t, starts }); });
    r.equal(`${E}: after every block what the World has earned (node.supply().earned) is created - destroyed - cut - the starting amounts created: deposits, withdrawals and transfers move nothing of it`, earnedBad.slice(0, 3), []);
  }
  const firstFree = S.findIndex((s) => s.supply.free > 0);
  r.ok(`${E}: the first free $FABER of the chain is the reward of votes (block ${firstFree}): the blocks before it hold only starting amounts, all locked or in deposit`, firstFree > 0 && S.slice(0, firstFree).every((s) => s.supply.free === 0 && s.supply.created === s.supply.locked + s.supply.deposit) && S[firstFree].supply.free === S[firstFree].bal.reduce((a, b, i) => a + b.earned - S[firstFree - 1].bal[i].earned, 0), short(S.slice(0, firstFree + 1).map((s) => s.supply)));
  const neg = [];
  S.forEach((s) => s.bal.forEach((b, i) => { for (const k of ['free', 'locked', 'deposit', 'depositLocked', 'withdrawing']) if (!Number.isSafeInteger(b[k]) || b[k] < 0) neg.push([s.h, K[i], k, b[k]]); if (b.depositLocked > b.deposit || b.withdrawing > b.deposit) neg.push([s.h, K[i], 'deposit below its parts']); }));
  r.equal(`${E}: every amount of every key after every block a whole number, none below 0, a deposit never less than its locked part or what is asked back`, neg.slice(0, 3), []);
  r.equal(`${E}: the delegated keys hold nothing and never had a starting amount`, S.filter((s) => s.bal.slice(10).some((b) => b.free || b.locked || b.deposit || b.started || b.earned)).map((s) => s.h), []);

  // the amounts in force: the first, then each approved vote's from its block of coming into force
  const amountVotes = S.at(-1).props.filter((p) => p && p.size === 'amounts' && p.state === 'in force').sort((a, b) => a.at - b.at);
  const amountsBad = [];
  for (const s of S) {
    const v = amountVotes.filter((p) => p.at <= s.h), want = v.length ? { ...v.at(-1).amounts, version: v.length } : { ...CONTRACT_AMOUNTS, version: 0 };
    if (stable(s.amounts) !== stable(want)) amountsBad.push({ h: s.h, got: s.amounts, want });
  }
  r.equal(`${E}: the amounts in force after every block: the first until the vote's block of coming into force (${amountVotes.map((p) => p.at).join(', ')}), then the vote's (vote ${amountVotes.map((p) => p.amounts.vote).join(', ')}, judgements ${amountVotes.map((p) => p.amounts.judgements).join(', ')})`, [amountVotes.length, amountsBad.slice(0, 2)], [1, []]);

  // what each block creates and destroys
  const voted = (p) => p.jury.filter((s) => s[2] !== null).length;
  const flows = [];
  if (model) {
    for (let h = 1; h < S.length; h++) {
      const cur = S[h], prev = S[h - 1], A = cur.amounts;
      const entered = cur.props.filter((p) => p && p.block === h), concluded = cur.props.filter((p) => p && p.jury && p.decided === h);
      const want = { created: A.start * model.starters[h].length + concluded.reduce((a, p) => a + voted(p) * p.reward, 0), destroyed: entered.reduce((a, p) => a + p.price, 0) };
      const got = { created: cur.supply.created - prev.supply.created, destroyed: cur.supply.destroyed - prev.supply.destroyed };
      if (got.created !== want.created || got.destroyed !== want.destroyed) flows.push({ h, got, want, starters: model.starters[h] });
    }
    r.equal(`${E}: each block creates the starting amount for every key whose first order it holds (no \`for\`, not a delegated key) and the reward of every vote counted in the judgements it concludes, and destroys the price of every proposal entering it; nothing else`, flows.slice(0, 3), []);
    const started = [];
    for (let h = 1; h < S.length; h++) K.forEach((k, i) => { if (S[h].bal[i].started !== S[h - 1].bal[i].started && !model.starters[h].includes(k)) started.push([h, k]); if (model.starters[h].includes(k) && (S[h - 1].bal[i].started || !S[h].bal[i].started)) started.push([h, k, 'not started here']); });
    r.equal(`${E}: a key's starting amount comes once, at the block of its first order (refused orders too); the delegated key ${model.delegated.join(', ')} never`, [started, model.starters.flat().sort()], [[], K.slice(0, 10).sort()]);
  }

  // price and reward of each proposal, by the amounts in force when it entered
  const priced = [];
  S.at(-1).props.forEach((p, i) => {
    if (!p) return;
    const e = S[p.block], A = e.amounts, at = e.props[i];
    const want = p.size !== 'thing' ? [3 * A.seat, null] : at.state === 'home only' ? [0, A.vote] : [at.jury.length * A.seat, A.vote];
    // young (delivery chain-upgrades, 0a): nothing while what the World has earned is under `young`; under it before and after its block: nothing; at or above both: the full price; else one of the two (it moves inside the block)
    const fb = S[p.block - 1].supply.earned, fa = e.supply.earned, young = fb < A.young && fa < A.young, old = fb >= A.young && fa >= A.young;
    const ok = young ? p.price === 0 : old ? p.price === want[0] : p.price === 0 || p.price === want[0];
    if (!ok || p.reward !== want[1] || at.price !== p.price) priced.push({ n: i + 1, size: p.size, state: at.state, jury: at.jury && at.jury.length, earned: [fb, fa], young: A.young, got: [p.price, p.reward], want });
  });
  r.equal(`${E}: every proposal's price is a seat's price in force at its block for each seat drawn (nothing at home), three seats for a vote of all, nothing when what the World has earned is under young before and after its block; its reward the vote's in force at its block (none for a vote of all)`, priced, []);
  const pricedProps = S.at(-1).props.filter((p) => p && p.state !== 'home only');
  r.ok(`${E}: proposals free while the World is young (what it has earned under young) and paid after it`, pricedProps.some((p) => p.price === 0 && S[p.block - 1].supply.earned < S[p.block].amounts.young) && pricedProps.some((p) => p.price > 0 && S[p.block - 1].supply.earned >= S[p.block].amounts.young), short(pricedProps.map((p) => [p.name, p.block, p.price, S[p.block - 1].supply.earned, S[p.block].amounts.young])));
  const across = S.at(-1).props.filter((p) => p && p.jury && p.decided && S[p.block].amounts.version !== S[p.decided].amounts.version);
  r.ok(`${E}: a judgement open across the change of the amounts pays its votes the reward in force when its proposal entered`, across.length >= 1 && across.every((p) => p.reward === S[p.block].amounts.vote && p.reward !== S[p.decided].amounts.vote), short(across.map((p) => [p.name, p.block, p.decided, p.reward])));

  // each key's rewards, counted votes, locked money, freeing, weight
  const keyBad = [];
  for (let h = 1; h < S.length; h++) {
    const cur = S[h], prev = S[h - 1], A = cur.amounts;
    const concluded = cur.props.filter((p) => p && p.jury && p.decided === h);
    K.forEach((k, i) => {
      const b = cur.bal[i], a = prev.bal[i];
      const seats = concluded.flatMap((p) => p.jury.filter((s) => s[0] === k && s[2] !== null).map(() => p.reward));
      if (b.earned - a.earned !== seats.reduce((x, y) => x + y, 0) || b.judged - a.judged !== seats.length) keyBad.push([h, k, 'reward', b.earned - a.earned, seats]);
      const L0 = a.locked + a.depositLocked, L1 = b.locked + b.depositLocked;
      const flips = !a.freed && b.freed, mustFlip = !a.freed && b.judged > a.judged && b.judged >= A.judgements;
      if (flips !== mustFlip) keyBad.push([h, k, 'freed', b.freed, b.judged, A.judgements]);
      const start = model ? model.starters[h].includes(k) : !a.started && b.started;
      const wantL = flips ? 0 : start ? L0 + A.start : L0;
      if (L1 !== wantL) keyBad.push([h, k, 'locked', L0, L1, wantL]);
      const toFree = b.freed || !b.started ? 0 : Math.max(0, A.judgements - b.judged);
      if (b.toFree !== toFree) keyBad.push([h, k, 'toFree', b.toFree, toFree]);
      const w = b.deposit - b.withdrawing, weight = w < A.deposit ? 0 : Math.min(w, A.ceiling);
      if (b.weight !== weight) keyBad.push([h, k, 'weight', b.weight, weight]);
    });
  }
  r.equal(`${E}: after every block, every key: its earnings and counted votes grow by its seats' votes in the judgements concluded (the proposal's reward each); its locked money (locked + the deposit's locked part) moves only at its start (+ the starting amount) and when its counted votes reach the judgements in force (all of it freed, at once); the judgements still missing; its weight is the deposit less what is asked back, 0 below the smallest deposit, at most the ceiling`, keyBad.slice(0, 4), []);
  const freedAt = K.map((k, i) => S.findIndex((s) => s.bal[i].freed)).filter((h) => h > 0);
  const flat = [];
  if (model) model.blocks.forEach((M) => M.orders.forEach((o) => flat.push({ h: M.h, ...o })));
  const p7 = model ? flat.filter((o) => o.signer === 'p7') : null;
  // (the scenario recorded again by delivery chain-review has p7 transfer and pay by allowance; its proposal refused for want of the price is p0's and p9's, below)
  if (model) r.ok(`${E}: p7, with only its locked starting amount, is refused a transfer and a payment by allowance (${REASON_V2.failed}); its 100 stays locked`, p7.length >= 2 && p7.every((o) => o.reason === REASON_V2.failed && o.kind === 'call') && S.at(-1).bal[ix('p7')].locked === CONTRACT_AMOUNTS.start && S.every((s) => s.bal[ix('p7')].free === 0), short(p7));

  // withdrawals: asked, waiting their days, paid back (its free part first)
  const asks = [], wBad = [];
  K.forEach((k, i) => {
    for (let h = 1; h < S.length; h++) {
      const a = S[h - 1].bal[i], b = S[h].bal[i];
      if (a.withdrawing !== 0 || b.withdrawing === 0) continue;
      const w = b.withdrawing, due = h + S[h].amounts.waitDays * FABER_DAY;
      asks.push([k, h, w, b.due]);
      if (b.due !== due) wBad.push([k, h, 'due', b.due, due]);
      for (let g = h + 1; g < Math.min(due, S.length); g++) if (S[g].bal[i].withdrawing !== w || S[g].bal[i].deposit < S[g - 1].bal[i].deposit) wBad.push([k, g, 'paid before its day']);
      if (due < S.length) {
        const p = S[due - 1].bal[i], q = S[due].bal[i], pay = Math.min(w, p.deposit), pf = Math.min(pay, p.deposit - p.depositLocked), earned = q.earned - p.earned;
        if (q.withdrawing !== 0 || q.due !== 0 || p.deposit - q.deposit !== pay || q.free - p.free - earned !== pf || q.locked - p.locked !== pay - pf) wBad.push([k, due, 'payback', p, q]);
      } else wBad.push([k, h, 'its day is after the last block']);
    }
  });
  const byKey = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]);
  const accepted = (model ? flat.filter((o) => o.kind === 'withdraw' && o.reason === 0).map((o) => [o.signer, o.h, o.amount]) : asks.map((a) => a.slice(0, 3))).sort(byKey);
  r.equal(`${E}: every withdrawal accepted (${short(accepted)}) waits the days in force at its block (x ${FABER_DAY} blocks), counts for nothing in the weight meanwhile, and is paid back at the start of its block: what is left, the deposit's free part first, the rest locked again`, [asks.map((a) => a.slice(0, 3)).sort(byKey), wBad.slice(0, 3)], [accepted, []]);

  // juries: drawn among the enrolled of weight above 0, never the author; recomputed from the block's draw
  const seatBad = [];
  S.at(-1).props.forEach((p, n) => { if (p && p.jury) for (const s of p.jury) { const i = ix(s[0]), d = S[s[1]]; if (s[0] === p.author || i < 0 || !(d.enrolled[i] || S[s[1] - 1].enrolled[i]) || (d.bal[i].weight === 0 && S[s[1] - 1].bal[i].weight === 0)) seatBad.push([n + 1, s]); } });
  r.equal(`${E}: every seat of every jury is a key enrolled with a weight above 0 at its draw, never the proposal's author (p6, at 99, never sits)`, [seatBad, S.at(-1).props.some((p) => p && p.jury && p.jury.some((s) => s[0] === 'p6'))], [[], false]);
  if (model) {
    const drawBlocks = S.filter((s, h) => h > 0 && s.draws > S[h - 1].draws).map((s) => s.h);
    r.equal(`${E}: every jury of three drawn (blocks ${drawBlocks.join(', ')}) is the draw by deposit recomputed from the block's draw, the count of draws and the weights before the block (drawModel)`,
      [model.skipped, model.juries.map((j) => j.h), model.juries.filter((j) => j.got.join() !== j.want.join())], [[], drawBlocks, []]);
  }

  // refused for want of free $FABER
  if (model) {
    const short336 = flat.filter((o) => o.kind === 'propose' && o.reason === R.noFunds);
    r.ok(`${E}: a proposal whose author lacks the price is refused (${R.noFunds}) with nothing taken: ${short336.map((o) => o.signer + '@' + o.h).join(', ')}`, short336.length >= 2 && short336.every((o) => S[o.h - 1].bal[ix(o.signer)].free < 3 * S[o.h].amounts.seat), short(short336));
    const proposed = flat.filter((o) => o.kind === 'propose' && o.reason === 0).length;
    r.equal(`${E}: one proposal record for each proposal accepted (${FABER_PROPOSALS})`, [proposed, S.at(-1).props.filter(Boolean).length], [FABER_PROPOSALS, FABER_PROPOSALS]);
  }

  // what the scenario must have held for the checks above to mean something
  const P = S.at(-1).props.filter(Boolean);
  const cover = {
    juriesOfThree: P.filter((p) => p.jury && p.jury.length === 3).length, juryOfTwo: P.filter((p) => p.jury && p.jury.length === 2).length,
    home: P.filter((p) => p.state === 'home only' && p.price === 0).length, votesOfAll: P.filter((p) => p.size !== 'thing').length,
    silentSeats: P.filter((p) => p.jury && p.decided && p.jury.some((s) => s[2] === null)).length, replaced: P.filter((p) => p.jury && p.jury.some((s) => s[1] > p.block)).length,
    freed: freedAt.length > 0, withdrawals: asks.length, delegatedVote: P.some((p) => p.jury && p.jury.some((s) => s[3] !== null && s[3] !== s[0])),
  };
  r.equal(`${E}: the scenario holds juries of three, a jury of two, a proposal at home, two votes of all, a silent seat, a replaced seat, a freed starting amount, three withdrawals and a delegated key's vote`, cover,
    { juriesOfThree: 5, juryOfTwo: 1, home: 1, votesOfAll: 2, silentSeats: 1, replaced: 1, freed: true, withdrawals: 3, delegatedVote: true });

  // a node with one amount changed
  let seatFirst = null, waitFirst = null, youngFirst = null;
  for (let h = 1; h < S.length && seatFirst === null; h++) if (S[h].amounts.version === 0 && S[h].props.some((p) => p && p.block === h && p.price > 0)) seatFirst = h;
  for (let h = 1; h < S.length && waitFirst === null; h++) if (S[h].amounts.version === 0 && S[h].bal.some((b, i) => b.withdrawing > 0 && S[h - 1].bal[i].withdrawing === 0)) waitFirst = h;
  // FIRST.young YOUNG_COPY: the first block, under the first amounts, where a proposal of a jury enters with what the World has earned at or above it (it would be paid, or refused for want of the price)
  for (let h = 1; h < S.length && youngFirst === null; h++) if (S[h].amounts.version === 0 && S[h - 1].supply.earned >= YOUNG_COPY && S[h].props.some((p) => p && p.block === h && p.state !== 'home only')) youngFirst = h;
  const c = x.changed || {};
  r.equal(`${E}: a node with FIRST.seat ${CONTRACT_AMOUNTS.seat + 1} ${seatFirst === null ? 'takes every block: no proposal is paid under the first amounts (free while the World is young)' : 'takes the blocks before the first that prices a proposal and refuses that block (' + seatFirst + ') on its receipt'}`,
    c.seat && [c.seat.refused && c.seat.refused.height, c.seat.refused && c.seat.refused.why, c.seat.headHeight], seatFirst === null ? [null, null, FABER_BLOCKS] : [seatFirst, 'receipt', seatFirst - 1]);
  r.ok(`${E}: the first amounts give a block where young decides a price (a node with FIRST.young ${YOUNG_COPY} must disagree there)`, youngFirst !== null, short(S.map((s) => s.supply.earned)));
  r.equal(`${E}: a node with FIRST.young ${YOUNG_COPY} takes the blocks before the first where a proposal enters with what the World has earned at or above ${YOUNG_COPY} under the first amounts and refuses that block (${youngFirst}) on its receipt`,
    c.young && [c.young.refused && c.young.refused.height, c.young.refused && c.young.refused.why, c.young.headHeight], [youngFirst, 'receipt', youngFirst === null ? null : youngFirst - 1]);
  r.equal(`${E}: a node with FIRST.waitDays ${CONTRACT_AMOUNTS.waitDays + 1} ${waitFirst === null ? 'takes every block: no withdrawal is asked while the first amounts are in force (a withdrawal waits the days in force)' : 'refuses block ' + waitFirst + ', the first withdrawal under the first amounts'}`,
    c.wait && [c.wait.refused && c.wait.refused.height, c.wait.headHeight], waitFirst === null ? [null, FABER_BLOCKS] : [waitFirst, waitFirst - 1]);

  // the draw by deposit over every u
  const D = x.draw, w = (set) => Object.fromEntries(DRAW_SETS[set].map(([k, v]) => [k, v]));
  const exact = (set, left) => D.counts[set].range === D.counts[set].total && D.counts[set].per.every((cnt) => Object.entries(cnt).every(([k, n]) => n === left * w(set)[k]));
  r.equal(`${E}: judge.js's draw by deposit gives the seats drawModel (written from its statement) gives, for every u of ${DRAW_SEEDS} seeds and ${D.real.n} seeds drawn as the chain draws; ${DRAW_K} different keys each time`, [D.modelDiffers, D.real.differs, D.notK, D.twice], [0, 0, 0, 0]);
  r.ok(`${E}: over every u, each key holds exactly ${DRAW_K} x its weight seats (a chance of ${DRAW_K} x weight / total, no rounding)`, exact('A', DRAW_K) && exact('B', DRAW_K), short([D.counts.A.per[0], D.counts.B.per[0]]));
  const split = D.counts.A.per.map((a, i) => { const b = D.counts.B.per[i]; return [a.x, b.x1 + b.x2 + b.x3, ['k1', 'k2', 'k3', 'k4', 'k5'].every((k) => a[k] === b[k])]; });
  r.equal(`${E}: one deposit of 300 split over three keys of 100 holds, for every seed, exactly the seats it held whole (rounding 0), and every other key's seats are unchanged`, split, D.counts.A.per.map(() => [DRAW_K * 300, DRAW_K * 300, true]));
  const C = D.counts.C, cw = w('C');
  r.ok(`${E}: a key of a ${DRAW_K}-th of the weight or more (700 of 1,800) sits for every u; the others share the ${DRAW_K - 1} seats left by weight`, C.per.every((cnt) => cnt.y === C.range && ['k1', 'k2', 'k3', 'k5'].every((k) => cnt[k] === (DRAW_K - 1) * cw[k])), short(C.per[0]));
  const Q = x.ceiling, F = CONTRACT_AMOUNTS;
  const dep = CEILING_GRANTS.reduce((a, b) => a + b, 0), made = F.start + 3 * CEILING_START;
  r.equal(`${E}: the ceiling chain grants nothing; a vote of all, free while young, puts a starting amount of ${CEILING_START} in force`, [Q.genesisGrants, Q.genesisSupply, Q.vote.state, Q.vote.price, Q.vote.start, Q.beforeSupply], [null, { created: 0, destroyed: 0, cut: 0, total: 0, free: 0, locked: 0, deposit: 0, earned: 0 }, 'in force', 0, CEILING_START, { created: F.start, destroyed: 0, cut: 0, total: F.start, free: 0, locked: 0, deposit: F.start, earned: 0 }]);
  r.equal(`${E}: deposits of ${CEILING_GRANTS.join(', ')} weigh ${CEILING_GRANTS.map((g) => Math.min(g, F.ceiling)).join(', ')}: above the ceiling a deposit buys nothing more; each enrolled; the supply the voter's and three starting amounts of ${CEILING_START}`,
    [Q.reasons, Q.balances.map((b) => [b.deposit, b.weight, b.locked]), Q.enrolled, Q.supply],
    [[0, 0, 0], CEILING_GRANTS.map((g) => [g, Math.min(g, F.ceiling), CEILING_START - g]), [true, true, true], { created: made, destroyed: 0, cut: 0, total: made, free: 0, locked: 3 * CEILING_START - dep, deposit: dep + F.start, earned: 0 }]);

  if (node) {
    const pick = (y) => JSON.stringify([y.head, y.heads, y.params, y.genesis, y.series, y.replay, y.late, y.changed, y.draw.counts, y.draw.real, y.ceiling, y.texts]);
    r.equal(`${E}: block texts, every key's balance after every block, the supply, the amounts, prices, rewards, juries, the draws and the ceiling chain, field by field, as in Node`, pick(x), pick(node));
  }
}

/** The checks of a replay and of the node with a changed price, the same for every engine. */
function chainChecks(r, E, rep, price, chain) {
  r.equal(`${E}: a fresh node accepts every one of the ${CHAIN_BLOCKS} recorded blocks`, { accepted: rep.accepted, firstRefused: rep.firstRefused }, { accepted: CHAIN_BLOCKS, firstRefused: null });
  r.ok(`${E}: replayed, the hash and state digest of every block equal the author's`, rep.headsDigest === chain.headsDigest, `${rep.headsDigest} vs ${chain.headsDigest}`);
  r.equal(`${E}: replayed, the head (height, hash, state digest) is the recorded one`, [rep.head.height, rep.head.hash, rep.head.state], [chain.record.blocks, chain.record.hash, chain.record.state]);
  const bad = rep.tamper.filter((x) => !x.changed || x.ok || x.why !== x.expect);
  r.ok(`${E}: block ${TAMPER_AT} with one byte changed (an order, a receipt, the previous hash, the state digest; as relayed and re-signed) is refused, each for its reason`,
    rep.tamper.length === TAMPER_VARIANTS && bad.length === 0, short(bad.length ? bad : rep.tamper.map((x) => x.why)));
  r.ok(`${E}: the refused copies of block ${TAMPER_AT} changed nothing (the head kept), and the block itself was then taken`, rep.tamperHeadKept === true && rep.accepted >= TAMPER_AT, `head kept ${rep.tamperHeadKept}, accepted ${rep.accepted}`);
  const f = price.refused;
  r.ok(`${E}: a node with sortItem ${PRICES_V2.sortItem + 1} accepts the ${chain.first - 1} blocks before the first that sorts`, price.accepted === chain.first - 1 && price.head.hash === chain.heads[chain.first - 2].split(' ')[0], `accepted ${price.accepted}, head ${price.head.height}`);
  r.ok(`${E}: that node refuses block ${chain.first}, naming receipt ${chain.firstIndex} and its fuel (more than recorded)`,
    !!f && f.height === chain.first && f.why === 'receipt' && f.index === chain.firstIndex && f.field === 'fuel' && f.got > f.expected, short(f));
}

/** The checks of allowanceProbe (Mallory's game; allowances changed after signing), the same for every engine; node: Node's run, to agree with. */
function allowanceChecks(r, E, x, node) {
  const M = x.mallory, kept = ALLOWANCE.coins - ALLOWANCE.allowed;
  r.ok(`${E}: Mallory's game: every order was queued, and the checker node took every block`, M.submitRefused.length === 0 && x.checkerRefused === null && M.headsAgree, short({ refused: M.submitRefused, checker: x.checkerRefused }));
  r.equal(`${E}: Mallory's game: the helper replaced twice (3 versions), and the call with ${ALLOWANCE.allowed} allowed while the helper takes every coin ends fault 215 taking nothing`,
    [M.helperVersions, M.blocks[1] && M.blocks[1].receipts[1], M.blocks[1] && M.blocks[1].alice], [3, [ENDING.fault, 215], ALLOWANCE.coins]);
  r.equal(`${E}: Mallory's game: Alice ends with ${kept} of ${ALLOWANCE.coins} coins (all but the ${ALLOWANCE.allowed} she allowed; nothing without an allowance or with one to the helper), on the author and the checker`,
    [M.alice, M.aliceChecker, M.mallory], [kept, kept, ALLOWANCE.coins + ALLOWANCE.allowed]);
  const bad = x.tamper.filter((t) => t.ok || t.why !== t.expect || (t.expect === 'order' && (t.index !== x.goodIndex || t.text !== 'the signature')));
  r.ok(`${E}: an order whose allowances were changed after signing is refused (${ALLOWANCE.queueChanges} changes at the queue "signature"; in a block re-signed by the author "order", as relayed "signature")`,
    x.tamper.length === ALLOWANCE.queueChanges + 2 && bad.length === 0 && x.goodIndex >= 0, short(bad.length ? bad : x.tamper.map((t) => t.why)));
  r.ok(`${E}: the changed blocks changed nothing; the genuine one was then taken, and its ${ALLOWANCE.later} allowed cost Alice ${ALLOWANCE.later} more`,
    x.tamperHeadKept === true && x.genuineTaken === true && x.afterAlice === kept - ALLOWANCE.later, short({ kept: x.tamperHeadKept, taken: x.genuineTaken, alice: x.afterAlice, receipt: x.afterReceipt }));
  if (node && node !== x) r.equal(`${E}: Mallory's game, block by block, as in Node`, JSON.stringify(M.blocks), JSON.stringify(node.mallory.blocks));
}

/** The checks of registryProbe (retired and kept versions; the chain's own records), the same for every engine; node: Node's run. */
function registryChecks(r, E, x, node) {
  const R = x.retired, X = x.hidden, F = ENDING.fault, N = REASON_V2.retired, K = REASON_V2.hiddenKey;
  const allOk = (rs) => rs.every((c) => c[0] === ENDING.ok && c[1] === REASON.none);
  r.ok(`${E}: retired versions: every order queued, every block taken by the checker, the heads agree`, R.refusedAtQueue.length === 0 && R.checkerRefused === null && R.headsAgree && allOk(R.setup), short({ q: R.refusedAtQueue, c: R.checkerRefused, setup: R.setup }));
  r.equal(`${E}: a version replaced without keep is retired, one replaced with keep is kept ("replaced")`, R.states, ['retired', 'replaced']);
  r.equal(`${E}: Mallory's calls of the retired till: by id refused ${N}, through @1 from her program a fault ${N}; by name the version in force (refuses her, 214)`,
    R.retiredCalls, [[ENDING.refused, N], [F, N], [F, 214]]);
  r.ok(`${E}: those calls took nothing (till ${REGISTRY.till}, Mallory 0) and changed no key but Mallory's sequence number`,
    R.retiredCoins[0] === REGISTRY.till && R.retiredCoins[1] === 0 && R.retiredChanged.length === 1 && R.retiredChanged[0] === R.seqKey, short({ coins: R.retiredCoins, changed: R.retiredChanged }));
  r.ok(`${E}: the retired version's source stays in the registry, and a view of it by id is refused ${N}`, R.sourceKept === true && R.retiredView === N, short({ source: R.sourceKept, view: R.retiredView }));
  r.ok(`${E}: the kept safe is still callable by id and through @1 (Mallory takes ${REGISTRY.keptTaken})`, allOk(R.keptCalls) && R.keptCalls.length === 2 && R.keptCoins[0] === REGISTRY.safe - REGISTRY.keptTaken && R.keptCoins[1] === REGISTRY.keptTaken, short({ r: R.keptCalls, coins: R.keptCoins }));
  r.equal(`${E}: one block: a call through @1 runs, Bob retires the kept version, then the calls through @1 (fault ${N}) and by id (refused ${N})`,
    R.retireBlock, [[ENDING.ok, REASON.none], [ENDING.ok, REASON.none], [F, N], [ENDING.refused, N]]);
  const left = REGISTRY.safe - REGISTRY.keptTaken - REGISTRY.beforeRetire;
  r.ok(`${E}: after the retirement only the call before it took coins (safe ${left}) and the version is retired`, R.afterRetireCoins[0] === left && R.afterRetireCoins[1] === REGISTRY.keptTaken + REGISTRY.beforeRetire && R.keptState === 'retired', short({ coins: R.afterRetireCoins, state: R.keptState }));
  r.ok(`${E}: a retired version is never brought back: installing it again and retiring it again are refused ${N}; the name keeps version 2 in force`,
    JSON.stringify(R.again) === JSON.stringify([[ENDING.refused, N], [ENDING.refused, N]]) && R.byName.id === R.v2 && R.byName.versions === 2, short({ again: R.again, name: R.byName }));
  r.ok(`${E}: chain's own records: every order queued, every block taken by the checker, the heads agree`, X.refusedAtQueue.length === 0 && X.checkerRefused === null && X.headsAgree && allOk(X.setup), short({ q: X.refusedAtQueue, c: X.checkerRefused, setup: X.setup }));
  const bad = X.tries.filter((t) => t.receipt[0] !== F || t.receipt[1] !== K);
  r.ok(`${E}: a seed of reach {input.p}/* given "~seq" (write, read, delete, scan) and "~name/chain", and a seed of reach * writing "~seq/..." and reading "~prog": each a fault ${K}`, X.tries.length === REGISTRY.hiddenTries && bad.length === 0, short(bad.length ? bad : X.tries));
  r.ok(`${E}: those ${REGISTRY.hiddenTries} calls changed no key but the signer's sequence number; the victim's stays ${X.victimSeqBefore} and its old order is still a replay`,
    X.changed.length === 1 && X.changed[0] === X.signerSeqKey && X.victimSeqBefore === '3' && X.victimSeqAfter === '3' && X.replay === 'replay', short({ changed: X.changed, before: X.victimSeqBefore, after: X.victimSeqAfter, replay: X.replay }));
  r.ok(`${E}: the same probe on an ordinary prefix writes (the control)`, X.control.receipt[0] === ENDING.ok && X.control.value === '0', short(X.control));
  r.ok(`${E}: a view scanning every key shows none beginning with "~"; a scan of "~" is ${K}`, X.scanAll.ending === ENDING.ok && X.scanAll.count > 0 && X.scanAll.hidden === 0 && X.scanHidden === K, short({ all: X.scanAll, hidden: X.scanHidden }));
  if (node && node !== x) r.equal(`${E}: retired versions and the chain's own records, receipt by receipt, as in Node`, JSON.stringify([R.setup, R.retiredCalls, R.keptCalls, R.retireBlock, R.again, X.tries]), JSON.stringify([node.retired.setup, node.retired.retiredCalls, node.retired.keptCalls, node.retired.retireBlock, node.retired.again, node.hidden.tries]));
}

/** Part 6 in Node: authors the 1,000 blocks, checks them against the record, replays them, tampers, and the changed price. */
async function chainNode(r, log) {
  const out = { texts: null, priceDir: null };
  try {
    out.record = JSON.parse(fs.readFileSync(CHAIN_RECORD, 'utf8'));
    r.equal('the recorded chain head (blockchain/test/chain-head.json) is of 1,000 blocks', out.record.blocks, CHAIN_BLOCKS);
    // authored by one node, as chain-record.mjs does
    let t0 = performance.now();
    const k = await scenarioMod.testKeys(cryptoMod.ed25519), sc = new scenarioMod.Scenario(k.participants, scenarioMod.testChain(k.author));
    const author = await ChainNode.create({ genesis: scenarioMod.testGenesis(k.author), signer: k.author, crypto: cryptoMod.ed25519 });
    const texts = [], heads = [], seen = { replay: 0, gap: 0, view: 0, shape: 0 };
    for (let h = 1; h <= CHAIN_BLOCKS; h++) {
      const s = await scenarioMod.submitBatch(author, await sc.batch(h));
      for (const x in s) seen[x] += s[x];
      const b = await author.author();
      texts.push(b.text); heads.push(b.hash + ' ' + author.head.state);
    }
    r.metric('chainAuthorMs', Math.round(performance.now() - t0));
    r.equal('Node: the 1,000 blocks authored give the recorded head (height, hash, state digest)', [author.head.height, author.head.hash, author.head.state], [out.record.blocks, out.record.hash, out.record.state]);
    // what the blocks carry
    const signers = new Set(), endings = {}, third = { keep: 0, replaceRetire: 0, retire: {}, retiredCalls: 0 };
    const installed = new Set();
    let orders = 0, first = null, firstIndex = -1;
    const ranker = fullName(k.participants[5].pub, 'ranker');
    for (let h = 1; h <= texts.length; h++) {
      const blk = chainMod.readBlock(texts[h - 1]).block;
      blk.orders.forEach((o, i) => {
        orders++; signers.add(o.signer);
        endings[blk.receipts[i].ending] = (endings[blk.receipts[i].ending] || 0) + 1;
        if (first === null && o.kind === 'call' && o.program === ranker && blk.receipts[i].ending === ENDING.ok) { first = h; firstIndex = i; }
        const rc = blk.receipts[i];
        if (o.kind === 'install' && rc.ending === ENDING.ok) {
          const nm = o.signer + '.' + o.name;
          if (installed.has(nm)) { if (o.keep === true) third.keep++; else third.replaceRetire++; }
          installed.add(nm);
        }
        if (o.kind === 'retire') third.retire[rc.reason] = (third.retire[rc.reason] || 0) + 1;
        if (o.kind === 'call' && rc.reason === REASON_V2.retired && (rc.ending === ENDING.refused || rc.ending === ENDING.fault)) third.retiredCalls++;
      });
    }
    r.metric('chainBlocks', { orders, signers: signers.size, endings, refusedAtQueue: seen, bytes: texts.reduce((n, t) => n + t.length, 0), first, firstIndex });
    r.atLeast('Node: participants that signed orders in the blocks', signers.size, MIN_CHAIN_SIGNERS);
    r.atLeast('Node: orders in the 1,000 blocks', orders, MIN_CHAIN_ORDERS);
    r.ok(`Node: the receipts include the endings ${CHAIN_ENDINGS.join(', ')} (ok, fault, out of fuel, refused)`, CHAIN_ENDINGS.every((e) => endings[e] > 0), short(endings));
    r.ok('Node: replays, gaps and calls of views were refused at the queue', seen.replay > 0 && seen.gap > 0 && seen.view > 0, short(seen));
    r.metric('chainThirdRun', third);
    r.ok('Node: the 1,000 blocks hold replacing installs that keep the old version and that retire it', third.keep > 0 && third.replaceRetire > 0, short(third));
    r.ok(`Node: the 1,000 blocks hold retire orders that retire a kept version (ok) and ones refused (${REASON_V2.retired} retired already, 308 the version in force)`, third.retire[0] > 0 && third.retire[REASON_V2.retired] > 0 && third.retire[308] > 0, short(third.retire));
    r.ok(`Node: the 1,000 blocks hold calls of retired versions, refused or a fault ${REASON_V2.retired}`, third.retiredCalls > 0, short(third));
    r.ok(`Node: a block sorts (a call of the ranker that ends ok), first at or after block ${scenarioMod.SORT_FROM}`, first !== null && first >= scenarioMod.SORT_FROM, `first ${first}`);
    Object.assign(out, { texts, heads, headsDigest: headsDigest(cryptoMod.hash, heads), first, firstIndex });

    // the copy of blockchain/src with sortItem one more, for Node and for the browsers
    out.priceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'erafaber-verify-chain-price-'));
    const src = path.join(BOX, 'src');
    for (const f of fs.readdirSync(src)) if (f.endsWith('.js')) fs.copyFileSync(path.join(src, f), path.join(out.priceDir, f));
    const prices = fs.readFileSync(path.join(out.priceDir, 'prices.js'), 'utf8');
    const changed = prices.replace('sortItem: ' + PRICES_V2.sortItem + ',', 'sortItem: ' + (PRICES_V2.sortItem + 1) + ',');
    r.ok(`the copy of blockchain/src has sortItem ${PRICES_V2.sortItem + 1} (once) instead of ${PRICES_V2.sortItem}`, changed !== prices && changed.split('sortItem: ').length === prices.split('sortItem: ').length);
    fs.writeFileSync(path.join(out.priceDir, 'prices.js'), changed);
    const PriceNode = (await import(pathToFileURL(path.join(out.priceDir, 'node.js')).href)).Node;
    const priceBox = await import(pathToFileURL(path.join(out.priceDir, 'box.js')).href);
    r.equal('the changed copy\'s box has the changed price', priceBox.PRICES_V2.sortItem, PRICES_V2.sortItem + 1);

    const m = { Node: ChainNode, chain: chainMod, canon: canonMod, crypto: cryptoMod, scenario: scenarioMod, ledger: ledgerMod, registry: registryMod };
    t0 = performance.now();
    const rep = await replayProbe(m, texts, { tamperAt: TAMPER_AT });
    const price = await priceProbe(PriceNode, m, texts, first);
    r.metric('nodeChain', { replayMs: rep.ms, priceMs: price.ms, totalMs: Math.round(performance.now() - t0) });
    chainChecks(r, 'Node', rep, price, out);
    out.allowances = await allowanceProbe(m, ALLOWANCE);
    r.metric('nodeAllowances', { ms: out.allowances.ms, alice: out.allowances.mallory.alice, blocks: out.allowances.mallory.blocks.map((b) => b.receipts) });
    allowanceChecks(r, 'Node', out.allowances, out.allowances);
    out.registry = await registryProbe(m);
    r.metric('nodeRegistry', { ms: out.registry.ms });
    registryChecks(r, 'Node', out.registry, out.registry);
    log(`chain: ${texts.length} blocks, ${orders} orders, head ${author.head.hash.slice(0, 16)}`);
  } catch (e) {
    r.ok('Node: the chain part ran to the end', false, String(e?.stack || e).split('\n').slice(0, 3).join(' | '));
  }
  return out;
}
