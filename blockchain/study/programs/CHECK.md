# Check of the study "The World organized by programs"

The independent check of `REPORT.md` and its scripts, 2026-12-17. The checker did not write the study. Nothing
outside this file was changed. Every probe ran in a copy of the study in the session scratchpad (the copy's
`lib/make-box.mjs` points `CHAIN` at the real `blockchain/`; its results and box copies are written in the copy).
Same machine as the report (Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium 159.0.8154.6). One measurement at a time.

## The verdicts, in short

| # | Claim | Verdict |
|---|---|---|
| 1 | Same World where the model says so; Node = Chromium in 420 of 420 | **Holds.** Rerun: the digest table matches byte for byte; 420 of 420 |
| 2 | Reads and messages never join | **Holds, by construction** (`isLink` makes them no link). Shapes table matches |
| 3 | The proposal as stated does not scale on `village` | **Holds.** 246 / 843 / 8,960 again. The baseline is not made worse by the clock (probe A) |
| 4a | Pure calls on the last block's data: 246 to 91 | **Holds** |
| 4b | Shared hubs by message or split by key: 91 to 12 | **Holds, with a limit.** One run a block for a hub's messages breaks on the box's input limit, and one bad message voids the whole run (probes C, D) |
| 4c | A ceiling of 16, past it a call goes as a message | **Holds for size and fuel. Does not hold as a cost-free rule.** A stranger who links to one member changes the outcome of programs that accepted nothing (probe B). The sim turns a call into a message by changing the plan; a real program cannot (section 3) |
| 4d | Links that close by themselves help only when calls are rare | **Holds** |
| 5 | At 10,000: 5,370 groups, largest 16, 1,086,535 fuel, 17 % | **Holds on `village`.** **Does not hold** for one popular market: the derived "about 17,000 messages a block" is wrong. The box's input limit stops it at about 14,000 small messages, or 3,800 of the `bazaar` size. Past that, every message of that block is lost (probes D, H) |
| 6 | The cost of one interaction | **Fuel holds exactly. Small-call times do not reproduce.** Pure call 7.5 µs became 13.8 µs. Today's writing call 20.6 µs became 4.7 µs. The 10,000-character rows hold within 5 % |
| 7 | Ingredients (opened once; no text at calls) | **Holds.** Fuel and bytes match. Limit: a third of a `storeR` turn is building the key's text, not the store (probe I) |
| 8 | Over budget, only the group slows; carry-over is the only way a long run ends | **Holds, by construction.** Groups touch each other only through stale reads and messages, so no other group can wait. Carry-over is modelled as a debt: the run ends at once and its writes show at once |
| 9 | Hostile programs | **Numbers hold. Two claims do not.** "The sender pays" is never applied with one run a block (identical figures). Even where it is applied, the victim's node still does the work. A flood costs the victim more than the attacker (probe E) |
| 10 | Bookkeeping: 40 fuel a program, 365 a link | **Holds** (book table identical). The 17,000-message derivation does not (see 5) |
| 11 | Mix sensitivity | **Holds as reported.** One more flip found: one market most programs trade on (probe H) |
| 12 | Three gaps in Era | **Gap 1 confirmed** (probe J). Gaps 2 and 3 confirmed by reading `lib/era.js`. Gap 2 is what makes probe C trivial |
| - | Timing noise "1 to 3 % in Node" | **Does not hold.** Rows of `models` moved up to 9 % (4d: 77.6 to 84.3 ms). The proposal at 1,000 moved 7 % (245 to 263 ms, so 213 % became 229 % of the second). Differences of a few µs moved by up to 16 µs |
| - | Determinism from the seed | **Holds.** Every fuel, count, byte and digest cell of all 13 result files is the same in the rerun: 5,633 cells, 0 different. 6 of 6 cases run twice in one process also match (probe K) |

## 1. Reruns

All 13 commands of the report ran in the copy, one after the other (`--json`). Wall times were 101, 12, 81, 10, 53,
54, 26, 7, 4, 30, 80, 5 and 2 s, all under 2 minutes. A script compared every table cell with `results/*.txt`,
leaving out the columns that are times:

| File | Cells compared | Different | Time cells left out |
|---|---|---|---|
| book | 84 | 0 | 12 |
| budget | 224 | 0 | 0 |
| calls | 228 | 0 | 133 |
| equal | 390 | 0 | 30 (digests; the table is also identical by `diff`) |
| hostile | 252 | 0 | 14 |
| improve | 688 | 0 | 0 |
| mix | 1,620 | 0 | 108 |
| models | 228 | 0 | 108 |
| nodes | 96 | 0 | 12 |
| resume | 35 | 0 | 0 |
| scale | 432 | 0 | 288 |
| shapes | 792 | 0 | 0 |
| work | 264 | 0 | 220 |

Times, the author's run against the checker's (measured, Node):

| Row | Author | Checker |
|---|---|---|
| `models` 1 today, ms a block | 82.0 | 78.7 |
| `models` 3 proposal | 64.2 | 61.3 |
| `models` 4c text kept | 65.3 | 69.0 |
| `models` 4d opened every run | 77.6 | 84.3 |
| `scale` 1,000, proposal (of the second) | 245.4 ms (213 %) | 263.2 ms (229 %) |
| `scale` 10,000, today | 3,108 ms | 3,113 ms |
| `scale` 10,000, 5e | 2,482 ms (17 %) | 2,407 ms (17 %) |
| `calls` pure call, nothing carried, proposal µs | 7.5 | 13.8 |
| `calls` writing call, nothing carried, today µs | 20.6 | 4.7 |
| `calls` 10,000 characters, today / proposal µs | 283.8 / 60.3 | 269.6 / 58.5 |
| `calls` chain of 150, proposal µs | 649 | 666 |

So the times of whole blocks and of large values reproduce within about 10 %. The times of one small call are
noise. In finding 6 only the fuel column of the first four rows can be relied on.

Arithmetic checked (derived from the report's own measured numbers): 3,916,926 / 4,421,459 = 0.886 (11 % less fuel).
980,549 at 16 ns at the factor 10 = 15.7 %. 6,812,047 at 14 ns = 95 %. (7,730,369 − 3,930,578) / 10,282 = 370 units
a message. 1,376 × 78 = 107,328 characters a block. 32.9 M to 4.7 M on `bazaar` (32,876,713 to 4,699,645, seed 1).
"Opened once" on `bazaar`: 33,266,575 / 49,622,776 = 0.67. All correct. Small slip: the bookkeeping section says
"a message costs 515 units". The `book` sweep it cites prints 512 (515 is the `calls` table's measure).

## 2. Probes

The probes are `probe.mjs`, `toy.mjs`, `storecheck.mjs` and `nullcheck.mjs`, set out in full in the appendix. They run
in a copy of the study: copy `run.mjs` and `lib/` to a scratch directory, in `lib/make-box.mjs` set
`CHAIN = '/home/gerson/erafaber/blockchain'`, link `node_modules` to the repository's, and run `node probe.mjs NAME`.
Fuel and structure only, no timing. Each probe takes under 30 s (`bigmarket` took 25.5 s, the others a few seconds).

### A. Is "by geography" made worse than it is? (measured, `probe.mjs geo`)

Rerun with the clock, price list and market kept on the common chain (a link to them joins nobody), as the last
delivery built it:

| Programs | Geography as the study | Geography, globals on the common chain | Proposal | 5e |
|---|---|---|---|---|
| 300 | 1 group of 303 | 1 group of 303 (the same digest) | 38, largest 246 | 167, largest 16 |
| 1,000 | 1 of 1,003 | 1 of 1,003 (the same digest) | 109, largest 843 | 553, largest 16 |

The grid of neighbours who read each other already joins everything. The clock is not what makes geography one group.
The comparison is fair on this point.

### B. A squatter under the ceiling changes programs that accepted nothing (measured, `probe.mjs squat`)

16 cliques of 8 programs make writing calls to each other (act 0.5, 10 turns a block, 5 blocks). One more program,
with the lowest name, asks the first member of each of 15 cliques for a live link, and they accept. The other 7 of
each clique never deal with it.

| Model | Largest group: without / with the squatter | Calls sent as messages in 5 blocks: without / with | Clique mates never linked to it whose final state differs | The untouched 16th clique |
|---|---|---|---|---|
| 5b, no ceiling | 8 / 121 | 0 / 0 | 0 of 105 | 0 of 7 |
| 5e, at most 16 | 8 / 16 | 0 / **5,260** (1,052 a block) | **105 of 105** | 0 of 7 |

The squatter takes the 15 free places in its group first. Every link from a clique mate to its member then passes 16
and does not stand, so each of their calls becomes a message, one block late. 105 programs that accepted nothing
compute something different. With no ceiling they are only pulled into a big group and compute the same thing.

The report rejected option 2(b) for pure calls because "what a program computes depends on who else is linked".
The ceiling brings that same flaw back for writing calls. Ordering links by age (rule 7) does not help. A squatter
who links early holds the places for as long as it uses its links.

A juror of a clique mate's group also needs to know which of its links were refused. That depends on links in
another group, so the World's list of standing links must be chain state handed to every juror.

### C. One poisoned message voids a block's batch (measured, `probe.mjs poison`)

`village` with its market written by message, 100 programs, model 5b with one run a block for messages (5c), 8
blocks. Each block, one message to the market whose `to` names another program. `take()` writes `d/<to>/u/...`,
which is outside the market's reach, so the run faults (209). A sender can always do this. No built-in gives a
program its own name (gap 2), so the receiver must trust the `to` field.

| Messages | Poison | Honest messages the market applied | Lost in runs that faulted | The market's slots at the end |
|---|---|---|---|---|
| one run a block | no | 112 | 0 | 9 |
| one run a block | **one a block** | **0** | **120** (8 runs, fault 209) | **0** |
| one run a message | no | 112 | 0 | 9 |
| one run a message | one a block | 112 | 8 (only the poisoned ones) | 9 |

One message a block shuts down a hub that applies a block's messages in one run, and it costs the sender nothing.
The rule needs per-message isolation inside the run: a message that faults is undone alone. The box has no such
thing. The sim also counts the messages of a faulted run as delivered: they count in the delay figures and are not
put back in the queue. No other sweep has faults on that path, so no other figure is touched.

### D. Where one run a block for a hub's messages stops (measured, `probe.mjs hub`)

A hub that every program messages, 10 turns a block, every turn, 3 blocks:

| Senders | Payload | Messages a block | One run a block | Largest input | One run a message |
|---|---|---|---|---|---|
| 500 | 0 | 5,000 | all applied (2,047,419 fuel for 10,000, 205 a message) | 375,022 | all (355 a message) |
| 1,000 | 0 | 10,000 | all applied | 750,022 | all |
| 1,400 | 0 | 14,000 | **14,000 lost: the input is over 1,048,576 characters (ending 5:122)** | 1,050,022 | all (9,937,200 fuel) |
| 300 | 200 | 3,000 | all applied | 825,022 | all |
| 500 | 200 | 5,000 | **every message lost, 2 blocks of 2** | 1,375,022 | all |

So the claim "a hub by message holds to about 17,000 messages a block" (derived from fuel only) does not hold. The
box's input limit stops one run a block at about 14,000 messages of 75 characters, or about 3,800 of 275. Past that,
all of that block's messages are lost, not just the extra ones. One run a message has no such limit, but at 355 a
message it fills the second at the factor 10 near 17,600 (derived: 6,250,000 / 355).

### E. A flood: attacker against victim (measured, `probe.mjs flood`, `probe.mjs floodbase`)

The report's flood case (40 messages a turn, 100 programs, budget 150,000), the fuel of the two programs' own
groups over 10 blocks. The victim spends 231,165 without a flood.

| Rule | Attacker's fuel | Victim's fuel | Victim's extra / attacker's | Victim's speed | Attacker's speed |
|---|---|---|---|---|---|
| nothing | 665,094 | 1,374,035 | 1.72 | 38 % | 100 % |
| one run a block | 665,094 | 949,610 | 1.08 | 100 % | 100 % |
| one run a block + the sender pays | 665,094 | 949,610 | 1.08 | 100 % | 100 % |
| the sender pays (a run a message) | 399,295 | 1,058,303 | 1.07 | 100 % | 60 % |

- **The victim always spends more than the attacker** (1.07 to 1.72 times its extra). Sending is cheap: about 166
  units a message in the result, against 180 to 286 to apply it.
- **"The sender pays" protects the victim's turns, not its node.** The work is still done by the victim's group (4.6
  times its normal fuel), so its producer and its jurors still carry it.
- **"Sender pays" combined with "one run a block" (rule 5 of the recommended model) was never measured.**
  `sim.js` calls `recvAll` with payer −1, so the switch does nothing there (identical figures). It is also not
  defined: one run for many senders has no split of its fuel by sender.

### F. A stale read, a delayed message, and goods (a toy of the rules, `toy.mjs`; reasoning made executable, not the box)

- **Goods carried in a message can be spent twice.** A hostile seller with 1 sword sends "a sword" to two buyers in
  one block. Each buyer checks the seller's stock by a read, which is one block old and shows 1. Result: 2 swords
  made, and the seller still has 1. A receiver cannot check a message against its sender's state.
- **Safe only when the goods' owner is one program.** With an items program that owns every sword, a transfer is a
  message to it, applied live in order. Result: B1 1, B2 0, S 0, answers `ok B1`, `refused B2`. Under rule 1, goods
  that can change hands must therefore be owned by an items or market program. That program is a hub every trade
  messages, so the limit of probe D bounds the World's trade. A swap (coins for a sword) becomes 2 blocks through
  that hub, or a live link.
- **A price read, then a trade at another price.** A market raises its price every block. A buyer reads it and sends
  a buy order. The buyer saw 130, and 140 was in force when the order was applied. An order acts on a state 2 blocks
  after the one it was based on: the read is one block old and the message one block late. A message must carry its
  own limit, such as "at most 130". The report does not state that rule.

### G. Collapse into one group

The report's own `shapes` already shows the collapse: a random graph with 2 or more live links a program, or any
program everyone calls, makes one group. Probe B shows it again: one squatter with 15 accepted links merges 15
cliques into one group of 121 under 5b. Under 5e no collapse is possible by construction. The price is probe B.

### H. A plausible mix that flips "the node's work stays flat" (measured, `probe.mjs bigmarket`)

`bazaar` with its market used by more programs, 3 blocks:

| Programs | Market users | Model | Largest group | Busiest node | Messages the market applied | Lost |
|---|---|---|---|---|---|---|
| 300 | 0.5 | 5d | 171 | 20,217,487 | 594 | 0 |
| 300 | 0.5 | 5e | 16 | 5,056,673 | 545 | 0 |
| 3,000 | 0.5 | 5d | **1,423** | **156,698,169** | 5,718 | 0 |
| 3,000 | 0.5 | 5e | 16 | 6,571,456 | 5,690 | 0 |
| 3,000 | 1.0 | 5d | 1,423 | 157,200,707 | **0** | **11,359** |
| 3,000 | 1.0 | 5e | 16 | 5,909,853 | **0** | **11,311** |

- **5d does not stay flat on `bazaar`.** Its largest group grows with the World (171, then 1,423).
- **5e keeps the busiest node flat, but the market stops working** once most programs use it. Every block's batch is
  over the input limit, and not one message is applied. The busiest-node figure hides this, because a refused run
  is cheap.
- **The same can happen to `village`.** Its market handed 112,023 characters at 10,000 programs with 1 user in 10
  (`scale`). At 1 user in 1 that is about 1.1 million, over the limit (derived).

### I. Do the synthetic programs spend their fuel as they claim? (measured, `storecheck.mjs`, today's box)

A `storeR` turn of 40 reads of 8 small keys costs 4,992. The same loop with the key text built but no read costs
2,272, and the loop alone 552. So about 34 % of a "store read" program is text work, about 55 % is the store, and 11
% is the loop. The kinds are what they say, but `storeR` and `storeW` are a third text. Opening data once saves 29 %
of the reads themselves, not the 14 % the `work` table shows for the whole turn. `dear`, `path`, `quad` and `arith`
are what they say (read in `lib/era.js`).

### J. `read(k) == null` (measured, `nullcheck.mjs`)

On a key that holds a record: fault 205. On an integer: ok. On a missing key: ok, null. Gap 1 is confirmed.

### K. Determinism (measured, `probe.mjs det`)

`village` and `bazaar`, 200 programs, seed 2, under proposal, 5e and today, each built and run twice in one process.
Fuel, groups, sizes, busiest node, bytes, jury and messages, and the digest: the same in 6 of 6. No `Math.random`, and
no clock outside timings (read in `gen.js` and `sim.js`). The message number `seq` depends on the order groups run
in, and the digest rightly leaves it out.

## 3. Things found by reading the code

- **The ceiling's "a call goes as a message" is done by the host, not the program.** `sim.js` (`runGroup`) removes
  the refused call from the plan and adds a message. The program never sees the difference. A real program writes
  `let v = call(...)` and uses `v` in the same run, and a message has no return value. So rule 7 needs one of two
  things: the call faults (211) and every program handles that with `attempt`, or the language gains a "call or
  send" form. "Every program keeps 100 % of its turns, nothing faults" (section 5 E) holds only because the host
  rewrites the plan. A demoted call also loses its chain (`ch`).
- **Carry-over in the sweeps is a debt.** The run ends at once with the whole fuel, and the debt is paid in later
  blocks. The report says this ("writes show when it starts"). The 214-of-214 `resume` check is separate and real.
- **"Today and the proposal equal when only calls, 6 of 6"**: 3 of the 6 are the population with no interaction, so
  3 cases carry the claim.
- **A hub split by key sees its own shared keys stale inside `put`.** Its reach only names the slot. Splitting by key
  therefore works only for hubs with no shared state, which the report says ("one count for all cannot be split").
- **What a juror is handed** (`open + stale + inChars`) leaves out the programs' texts, proofs of the values read,
  proofs that the keys read as missing are missing, the standing links (see B), and a suspended run's state.

## 4. Each improvement on other mixes, and what it breaks

| Improvement | Other mixes and seeds | What it breaks |
|---|---|---|
| Pure calls on the last block's data | Holds on all 9 (mix table identical) | A program never sees this block's state of a program it asks. It needs a live link for that |
| Shared hubs by message | 12 to 15 on `village`; 161 to 171 on `bazaar` (not enough); 1,423 at 3,000 `bazaar` | Probes C, D, H: one run a block breaks on the input limit and on one bad message |
| Split by key | Works only for hubs with no shared count (209 otherwise) | A real market keeps stock, so it cannot be split |
| Ceiling of 16 | 16 on all 9; busiest node 0.09 to 0.17 of today's | Probe B: action at a distance; not transparent to programs (section 3); 388 to 451 calls a block late on `bazaar` |
| One run a block for messages | 5 to 19 % less fuel | Probe C: one poisoned message voids it. "The sender pays" cannot be applied to it as built |
| Links that close | Grid only | Nothing measured broke |

## 5. What could not be checked

- Real programs, a network, a real jury, a second machine (as the report says).
- The `live` box under attack: its unpaid first copy and its lack of a `scan` over new keys were not probed.
- Chromium timings of the probes (the probes are Node only and untimed). The Chromium figures of the rerun were
  compared for fuel and digests only (420 of 420).
- Whether per-message isolation inside one run (the fix for probe C) can be built cheaply in the box.
- The real prices players would pay for links (the report did not measure them either).

## Appendix: the probes, in full

`probe.mjs` (in the copy of the study, next to `run.mjs`):

```js
// The checker's probes. Node only; fuel and structure only (no timing). node probe.mjs NAME
import './lib/box-live.mjs';
import { ensure, CHAIN } from './lib/make-box.mjs';
import { population } from './lib/gen.js';
import { Sim, measure, modelOf } from './lib/sim.js';
import { MIX } from './lib/mixes.js';

const today = await import(CHAIN + '/src/box.js');
const live = await import(ensure('live') + '/src/box.js');
const boxes = { today, live };
const advised = (mix) => ({ ...mix, globals: (mix.globals || []).map((g) => (g.type === 'write' && g.shared ? { ...g, type: 'msg' } : g)) });
const BB = { base: 'better', batch: true, name: 'better+batch' };
const pick = (r) => ({ fuel: r.fuel, groups: r.groups, sizeMax: r.sizeMax, nodeMax: r.nodeMax, demoted: r.demoted, faults: r.faults, endings: r.endings, speed: r.speed, slowest: r.slowest, victim: r.victimSpeed, hostile: r.hostileSpeed, sent: r.sent, backlog: r.backlog, juryMax: r.juryMax, digest: r.digest.state });
const P = {};

P.geo = () => {
  const orig = Sim.prototype.isLink;
  for (const n of [300, 1000]) {
    const pop = population({ n, S: 10, seed: 1, ...MIX.village });
    for (const [label, model, common] of [['geo, as the study', 'geo', false], ['geo, globals on the common chain', 'geo', true], ['proposal', 'proposal', false], ['5e capped', 'capped', false]]) {
      Sim.prototype.isLink = common ? function (e) { if (e.to < this.pop.G) return false; return orig.call(this, e); } : orig;
      const r = measure(pop, model, boxes, { blocks: 3, warm: 1 });
      console.log(n, label, JSON.stringify(pick(r)));
    }
  }
  Sim.prototype.isLink = orig;
};

function squatPop(withSquat, cliques = 16) {
  const pop = population({ n: cliques * 8, S: 10, seed: 1, shape: 'clique', size: 8, inter: { write: 1 }, act: 0.5, mix: { const: 1 }, trig: { step: 1 }, globals: [{ role: 'squat', type: 'write', users: 0, kind: 'const' }] });
  if (withSquat) for (let c = 0; c < 15; c++) pop.edges[0].push({ to: pop.G + c * 8, type: 'write', chain: [], j: pop.edges[0].length });
  return pop;
}
P.squat = () => {
  for (const model of ['better', 'capped']) {
    const A = new Sim(squatPop(false), model, boxes), B = new Sim(squatPop(true), model, boxes);
    let dA = 0, dB = 0, lA = 0, lB = 0;
    for (let b = 0; b < 5; b++) { const ra = A.runBlock(), rb = B.runBlock(); dA += ra.demoted; dB += rb.demoted; lA = Math.max(lA, ra.sizeMax); lB = Math.max(lB, rb.sizeMax); }
    const pop = B.pop; let mates = 0, changed = 0, far = 0, farChanged = 0;
    for (let i = 1; i < pop.n; i++) {
      const k = 'd/' + pop.progs[i].name + '/s', loc = i - pop.G;
      if (loc % 8 === 0) continue; // a member that accepted the squatter
      const same = A.store.get(k) === B.store.get(k);
      if (loc >= 120) { far++; if (!same) farChanged++; } else { mates++; if (!same) changed++; }
    }
    console.log(model, JSON.stringify({ largestWithout: lA, largestWith: lB, demotedWithout: dA, demotedWith: dB, matesNotLinkedToSquatter: mates, theirStateChanged: changed, untouchedClique: far, itsStateChanged: farChanged }));
  }
};

P.poison = () => {
  for (const batch of [true, false]) for (const poison of [false, true]) {
    const pop = population({ n: 100, S: 10, seed: 1, ...advised(MIX.village) });
    const market = pop.progs.find((p) => p.role === 'market').id, att = pop.G + 50;
    const sim = new Sim(pop, { base: 'better', batch, name: 'x' }, boxes);
    const okRuns = { n: 0 }, origRun = sim.run.bind(sim);
    sim.run = (gd, id, entry, input, fuel) => { const r = origRun(gd, id, entry, input, fuel); if (id === market && (entry === 'recv' || entry === 'recvAll')) { if (r.ending === 0) okRuns.n += entry === 'recvAll' ? JSON.parse(input).ms.length : 1; else okRuns.lostRuns = (okRuns.lostRuns || 0) + 1, okRuns.lost = (okRuns.lost || 0) + (entry === 'recvAll' ? JSON.parse(input).ms.length : 1); } return r; };
    let faults = {};
    for (let b = 0; b < 8; b++) {
      if (poison) { let q = sim.inbox.get(market); if (!q) { q = []; sim.inbox.set(market, q); } q.push({ sent: b - 1, from: att, seq: sim.seq++, to: market, text: JSON.stringify({ to: pop.progs[pop.G + 1].name, from: pop.progs[att].name, sh: pop.progs[att].name, a: 1, pl: '', mk: 0, id: b }) }); }
      const r = sim.runBlock();
      for (const k of Object.keys(r.endings)) faults[k] = (faults[k] || 0) + r.endings[k];
    }
    const slots = sim.store.pairs().filter(([k]) => k.startsWith('d/' + pop.progs[market].name + '/u/')).length;
    console.log(JSON.stringify({ batch, poison, messagesAppliedToMarket: okRuns.n, lostInFaultedRuns: okRuns.lost || 0, faultedRuns: okRuns.lostRuns || 0, marketSlots: slots, endings: faults }));
  }
};

P.hub = () => {
  for (const [n, pl] of [[500, 0], [1000, 0], [1400, 0], [300, 200], [500, 200]]) {
    const pop = population({ n, S: 10, seed: 1, shape: 'isolated', mix: { const: 1 }, trig: { step: 1 }, act: 1, pl, globals: [{ role: 'hub', type: 'msg', users: 1, kind: 'const', trig: 'call' }] });
    for (const batch of [true, false]) {
      const sim = new Sim(pop, { base: 'better', batch, name: 'x' }, boxes);
      let applied = 0, lost = 0, chars = 0, sent = 0, hubFuel = 0;
      const origRun = sim.run.bind(sim);
      sim.run = (gd, id, entry, input, fuel) => { const r = origRun(gd, id, entry, input, fuel); if (id === 0 && entry.startsWith('recv')) { const k = entry === 'recvAll' ? JSON.parse(input).ms.length : 1; if (r.ending === 0) applied += k; else lost += k; chars = Math.max(chars, input.length); hubFuel += r.fuel; } return r; };
      const ends = {};
      for (let b = 0; b < 3; b++) { const r = sim.runBlock(); sent += r.sent; for (const k of Object.keys(r.endings)) ends[k] = (ends[k] || 0) + r.endings[k]; }
      console.log(JSON.stringify({ senders: n, payload: pl, batch, sentIn3Blocks: sent, appliedByHub: applied, lostInFaultedRuns: lost, largestInput: chars, hubFuel, endings: ends }));
    }
  }
};

P.flood = () => {
  const base = { n: 100, S: 10, seed: 1, ...advised(MIX.village) };
  for (const [label, model] of [['batch', { base: 'better', batch: true, budget: 150000 }], ['batch + senderPays', { base: 'better', batch: true, senderPays: true, budget: 150000 }], ['senderPays', { base: 'better', senderPays: true, budget: 150000 }], ['nothing', { base: 'better', budget: 150000 }]]) {
    for (const flood of [0, 40]) {
      const pop = population({ ...base, hostile: flood ? { flood } : {} });
      const sim = new Sim(pop, { name: label, ...model }, boxes);
      const by = new Float64Array(pop.n), orig = sim.runGroup.bind(sim);
      sim.runGroup = (ids, b, out) => { const G = orig(ids, b, out); for (const id of ids) if (ids.length === 1) by[id] += G.fuel; return G; };
      for (let b = 0; b < 10; b++) sim.runBlock();
      const fl = pop.progs.find((p) => p.hostile === 'flood'), vi = pop.progs.find((p) => p.role === 'victim');
      const turns = (p) => (p ? sim.steps[p.id] / 100 : null);
      console.log(label, 'flood', flood, JSON.stringify({ attackerFuel10: fl ? by[fl.id] : 0, victimId: vi ? vi.id : null, victimFuel10: vi ? by[vi.id] : null, victimSpeed: turns(vi), attackerSpeed: turns(fl), debtLeft: fl ? sim.debt[fl.id] : 0 }));
    }
  }
};
P.floodbase = () => {
  const base = { n: 100, S: 10, seed: 1, ...advised(MIX.village) };
  const pv = population({ ...base, hostile: { flood: 40 } });
  const vid = pv.progs.find((p) => p.role === 'victim').id;
  const pop = population({ ...base });
  const sim = new Sim(pop, { base: 'better', batch: true, budget: 150000 }, boxes);
  const by = new Float64Array(pop.n), orig = sim.runGroup.bind(sim);
  sim.runGroup = (ids, b, out) => { const G = orig(ids, b, out); if (ids.length === 1) by[ids[0]] += G.fuel; return G; };
  for (let b = 0; b < 10; b++) sim.runBlock();
  console.log('victim', vid, 'fuel in 10 blocks with no flood', by[vid], 'group size alone?', sim.gid[vid] === vid);
};

P.bigmarket = () => {
  for (const [n, users] of [[300, 0.5], [3000, 0.5], [3000, 1]]) {
    const mix = { ...MIX.bazaar, globals: [{ role: 'market', type: 'write', users, kind: 'const', shared: true, trig: 'call' }, MIX.bazaar.globals[1]] };
    const pop = population({ n, S: 10, seed: 1, ...mix });
    for (const [label, model, p] of [['5d', BB, advised(mix)], ['5e', 'capped', mix]]) {
      const pp = p === mix ? pop : population({ n, S: 10, seed: 1, ...p });
      const sim = new Sim(pp, model, boxes);
      const mk = pp.progs.find((x) => x.role === 'market').id;
      let applied = 0, lost = 0, largest = 0; const origRun = sim.run.bind(sim);
      sim.run = (gd, id, entry, input, fuel) => { const r = origRun(gd, id, entry, input, fuel); if (id === mk && entry.startsWith('recv')) { const k = entry === 'recvAll' ? JSON.parse(input).ms.length : 1; if (r.ending === 0) applied += k; else lost += k; largest = Math.max(largest, input.length); } return r; };
      const ends = {}; let nodeMax = 0, sizeMax = 0;
      for (let b = 0; b < 3; b++) { const r = sim.runBlock(); nodeMax = Math.max(nodeMax, r.nodeMax); sizeMax = Math.max(sizeMax, r.sizeMax); for (const k of Object.keys(r.endings)) ends[k] = (ends[k] || 0) + r.endings[k]; }
      console.log(JSON.stringify({ n, users, label, sizeMax, nodeMax, marketApplied: applied, marketLost: lost, largestInput: largest, endings: ends }));
    }
  }
};

P.det = () => {
  for (const mix of ['village', 'bazaar']) for (const m of ['proposal', 'capped', 'today']) {
    const a = measure(population({ n: 200, S: 10, seed: 2, ...MIX[mix] }), m, boxes, { blocks: 3 });
    const b = measure(population({ n: 200, S: 10, seed: 2, ...MIX[mix] }), m, boxes, { blocks: 3 });
    const same = ['fuel', 'groups', 'sizeMax', 'nodeMax', 'read', 'wrote', 'juryMax', 'sent'].every((k) => a[k] === b[k]) && a.digest.state === b.digest.state;
    console.log(mix, m, same ? 'same' : 'DIFFER', a.fuel, a.digest.state);
  }
};

const name = process.argv[2];
if (!P[name]) { console.log('probes: ' + Object.keys(P).join(', ')); process.exit(1); }
await P[name]();
```

`toy.mjs` (plain JavaScript, the rules only):

```js
function world() {
  const store = new Map(), inbox = [], outbox = [];
  return {
    store, inbox,
    block(progs) {
      const ms = inbox.splice(0).sort((a, b) => a.b - b.b || (a.from < b.from ? -1 : a.from > b.from ? 1 : 0) || a.n - b.n);
      const own = new Map(store);
      const ctx = (me) => ({ mine: (k) => own.get(me + '/' + k), set: (k, v) => own.set(me + '/' + k, v), read: (p, k) => store.get(p + '/' + k), send: (to, v) => outbox.push({ to, from: me, v, n: outbox.length }) });
      for (const m of ms) progs[m.to].recv(ctx(m.to), m.from, m.v);
      for (const name of Object.keys(progs).sort()) progs[name].step(ctx(name));
      for (const [k, v] of own) store.set(k, v);
      const b = this.b = (this.b || 0) + 1;
      for (const m of outbox.splice(0)) inbox.push({ ...m, b });
    },
  };
}
{ // 1. goods in a message, checked by a stale read
  const w = world(); w.store.set('S/swords', 1); let sent = false;
  const buyer = { step() {}, recv(c, from, v) { if (v.give === 'sword' && w.store.get(from + '/swords') >= 1) c.set('swords', (c.mine('swords') || 0) + 1); } };
  const progs = { S: { step(c) { if (!sent) { c.send('B1', { give: 'sword' }); c.send('B2', { give: 'sword' }); sent = true; } }, recv() {} }, B1: buyer, B2: buyer };
  for (let i = 0; i < 3; i++) w.block(progs);
  console.log('swords made', (w.store.get('B1/swords') || 0) + (w.store.get('B2/swords') || 0), 'seller still has', w.store.get('S/swords'));
}
{ // 1b. the swords owned by an items program
  const w = world(); w.store.set('I/S', 1); let sent = false; const log = [];
  const items = { step() {}, recv(c, from, v) { const have = c.mine(from) || 0; if (have >= 1) { c.set(from, have - 1); c.set(v.to, (c.mine(v.to) || 0) + 1); c.send(from, { ok: v.to }); } else c.send(from, { refused: v.to }); } };
  const progs = { I: items, S: { step(c) { if (!sent) { c.send('I', { to: 'B1' }); c.send('I', { to: 'B2' }); sent = true; } }, recv(c, f, v) { log.push(JSON.stringify(v) + '@' + w.b); } }, B1: { step() {}, recv() {} }, B2: { step() {}, recv() {} } };
  for (let i = 0; i < 4; i++) w.block(progs);
  console.log('B1', w.store.get('I/B1') || 0, 'B2', w.store.get('I/B2') || 0, 'S', w.store.get('I/S'), log.join(' '));
}
{ // 2. a price read, then a trade at another price
  const w = world(); w.store.set('M/price', 100); const fills = [];
  const progs = { M: { step(c) { c.set('price', c.mine('price') + 10); }, recv(c, from, v) { fills.push({ paid: v.pay, inForce: c.mine('price') }); } },
    B: { step(c) { if (w.b === 3) c.send('M', { pay: c.read('M', 'price') }); }, recv() {} } };
  for (let i = 0; i < 6; i++) w.block(progs);
  console.log('price seen', fills[0].paid, 'in force when applied', fills[0].inForce);
}
```

Printed: `swords made 2 seller still has 1`; `B1 1 B2 0 S 0 {"ok":"B1"}@2 {"refused":"B2"}@2`;
`price seen 130 in force when applied 140`.

`storecheck.mjs` (today's box; 8 keys `d/p00001/k/i` holding `{"l":[i,i,i,i],"v":i}`; input `{me: "p00001", w: 40, nk: 8}`;
the `HEAD` of `lib/era.js`):

```
read:     fn main(x) { let t = 0; for i in range(0, x.w) { let v = read(key(x.me, join(["k/", i % x.nk], ""))); t = fold(t, v.v + len(v.l)); } return t; }   -> 4,992
keysOnly: fn main(x) { let t = 0; for i in range(0, x.w) { let k = key(x.me, join(["k/", i % x.nk], "")); t = fold(t, len(k)); } return t; }                 -> 2,272
empty:    fn main(x) { let t = 0; for i in range(0, x.w) { t = fold(t, i); } return t; }                                                                     -> 552
```

`nullcheck.mjs`: `fn main(x) { let v = read(x.k); if v == null { return 0; } return 1; }` on a key that holds
`{"x":1}` ends 1:205; on `5` it gives 1; on a missing key it gives 0.

The comparison of the rerun with `results/*.txt` parsed every Markdown table of both files. It compared every cell
except the columns whose header names a time (ms, ns a unit, microseconds, of the second, fits).
