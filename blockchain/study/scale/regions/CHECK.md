# Check of "Regions: who computes what" (REPORT.md beside this file)

By the checker of the "regions" front. I edited nothing of the author's files. All reruns ran on a
copy of `blockchain/`, `sim/` and `package.json` in the session scratchpad, so the author's
`results/` stayed untouched. Probes are throwaway files in
`/tmp/claude-1000/s/369626842398/scratchpad/scale-regions/repo/blockchain/study/scale/regions/probe-*.mjs`;
the two that matter most are written out at the end so they can be rerun.
Machine: the same as the author's (Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium 159.0.8154.6,
Firefox 155.0), 2026-12-17, load average 0.5 to 1.9 during my runs. Another front was measuring at
the same time.

## For the maintainer, in plain words

1. Every command in the report reruns and gives the same results. Fuel, digests, bytes, the
   jury tables and the six raid comparisons are identical. Times are within 2 to 8 %.
2. One claim is wrong: "small regions help Firefox by themselves". Firefox gets about twice as
   slow (28 to 60 billionths of a second for each unit of fuel) after a few hundred blocks of
   running, whatever the size of the region. A real tab runs for hours, so the slow figure is
   the normal one. At that speed a Firefox tab can hold its own land and one more. The
   recommended jury of 3 (own land + 3) does not fit in Firefox.
3. The jury's protection holds only if the producer cannot pick its jury's random seed. If it can
   try about 30 seeds (for example by writing the block itself), it gets an all-friendly jury of
   3 in 0.1 s and never pays a cut. The report must state where the seed comes from.
4. "Join two regions on a hostile order" can be dodged. Send raiders with a plain "move" order at
   guards posted near the land's edge, and the fight differs from today's game, measured. The
   border zone the report lists as future work is required, not optional.
5. The rest holds: the ceiling of one-run-for-everyone (about 28 lands), regions that do not grow
   with the number of players in Node and Chromium, exact idle needs (also on 147,840 cases I
   built to break it), and the coordinate bounds.

## 1. Reruns (every command of the report)

| command | result |
|---|---|
| `1-coords.mjs` | identical output |
| `2-jury.mjs` | identical except the timing line (all three accomplices 1,131 of 40,000, same as the author) |
| `3-raid.mjs` | identical (raid-work and guard-raid, 3 ways each) |
| `3-raid.mjs --cells raid-work guard-raid ruin ballista dying` | identical |
| `3-raid.mjs --cells busy` / `--free-paths` | identical (8,560 of 19,584; then 19,600 of 19,600) |
| `4-data.mjs` | identical bytes |
| `5-idle.mjs` | fuel identical (105,739 / 377,353 / 830,938 against 301 / 316 / 341); ms within 1 to 7 % (Firefox 0.03 against 0.05 ms on the 1-land idle block, which is the 1 ms clock) |
| `6-cost.mjs --out <scratch>` | fuel, shares, counts, keys and bytes identical in all three engines; juror digest and fuel equal to the producer's on 12 of 12 blocks a case in all three engines |
| `7-table.mjs` (on the author's file and on mine) | same verdicts; signed digest 0.185 / 0.189 ms against 0.195 |

Milliseconds of a block (median of 3), mine against the report's: Node 3.19 / 10.9 / 23.7 / 64.8
(report 3.25 / 10.7 / 23.7 / 62.5); Chromium 4.30 / 10.6 / 22.3 / 59.7 (4.10 / 10.4 / 22.3 / 58.5);
Firefox 5 / 17 / 35 / 191 (6 / 17 / 37 / 207). By the margin: 10 / 3 / 1 regions in Node and
Chromium, 6 / 2 / 1 in Firefox, the same as the report. Every number reproduces in size and in
ranking.

## 2. Attacks

**A. Firefox over a long run (reverses claim 3 and plain line 9; limits claims 5 and 6).**
Measured, the probes below, one worker:
- 40 one-land runs in a row (`probe-ff.mjs --seq 1x40`). Firefox: 28 to 38 ns for each unit for
  runs 1 to 26, then 80, 68, 66, then 59 to 63 to the end. Chromium: 16 to 18 throughout (one 41).
- One world of one land run for 2,000 blocks without a new world (`probe-long.mjs --ticks 20000`),
  ns for each unit by windows of 50 blocks. Firefox: 35 29 29 28 27 28, then **50 56 58 ... 60 62
  61 63 60** to block 2,000. A second run of 800 blocks shows the same jump at block 300.
  Chromium (800 blocks): 38 25 19 17 16 15 15 20 21 16 ... 15. Node: 40 17 16 ... 16.
- The 24-land region alone in a fresh worker (`6-cost.mjs --engines firefox --lands 24`):
  **96 ms, 27.6 ns** (and 97 ms, 27.9 ns in a second order). With `--lands 24,1,4` the 1-land and
  4-land regions that come after it cost **57.5 and 58.7 ns** (10 and 36 ms a block). With six
  repetitions of 24: from 95 to 226 ms.

So the report's "59 to 62 ns on the 24-land run, 27 to 29 on 4 and 9" comes from the order of the
runs: the 24 come last in the same worker. The cost depends on how long the worker has run, not
on the region's size. Every Firefox time in the report is a fresh-worker time, valid for about the
first 300 blocks (5 minutes). In a long-running tab the slow figure applies. Derived from the
report's own table: 1,686,274 fuel a second fits 2 one-land regions. The recommended "own + 3
jurors" (2,280,000) is **above** the margin. A raided Firefox node (own land, joined attacker,
jury) is further above. The cause is not found (it is the box under SpiderMonkey, not the game,
which is the same in all three).

**B. Grinding the jury's seed (limits claim 8 and the recommendation "k = 3, 26 cuts").** The
deterrent assumes each try is drawn blind. CONTRACT.md's draw is the block author's signature
(deterministic in ed25519) and the count of draws. A producer that authors the block, or can
shift the count, knows its jury beforehand. Measured with the chain's `drawByDeposit`
(`probe-grind.mjs`, 20 trials each): seeds to try until all seats are accomplices, with 1/3 of
the deposit colluding:

| validators | k | seeds tried (median / max) | time |
|---|---|---|---|
| 30 | 3 | 40 / 108 | 2 ms |
| 3,000 | 3 | 32 / 71 | 118 ms |
| 3,000 | 5 | 160 / 835 | 0.85 s |
| 3,000 | 7 | 1,150 / 6,177 | 6.4 s |

Unpublished tries cost no cut. The design holds only if the seed comes from data that neither the
producer nor its accomplices can choose or know in advance (for example a later block by a party
drawn apart). The report does not specify it.

**C. A raid sent as a plain move (limits claims 9 and 10 and the rule "join on a hostile
order").** `probe-raid.mjs --cells guard-raid --guard-shift 25000 [--move]`: every land is a
region, the recommended border sits mid-strip, and land 7's guard posts are moved 2.5 units nearer
its north edge (a legal post).
- With the raid order the regions join, and the result is **the same** (27,922 of 27,922).
- With the same raiders sent by `move` there is no join, and the result **differs from tick 42**:
  26,782 of 27,922; the guards u525 and u526 stay `guarding` instead of fighting, and the kills
  differ. With the author's posts and `--move` the result is the same, and with `--edge --move`
  it differs from tick 49.

An attacker can choose a move order to avoid the join and be seen late. The border zone (or
joining on armed units near a border) is required for correctness.

**D. A heavier region in a fight (no reversal).** In the cell runs the worst tick of one joined
pair is 83,266 fuel (guard-raid, land 2 + land 7), 62,762 (dying) and 48,071 (raid-work). That
fits Node's margin, but not Firefox's slow figure together with the node's own land and its jury.

**E. Adversarial doubles for the lazy needs (holds).** `probe-ties.mjs`: 147,840 cases built to
hit ties of the rounding (rates of k + 1/2 ulp), values just above powers of two, tiny and huge
rates, n from 1 to 20,000. **0 differ** from JavaScript's subtractions, and the box never ended
early.

**F. Three players and a node back after a week (derived, no reversal).** With 3 players every
node runs all 3, as today (1,040,000 share: holds). Catching up one working land for a week from
its calls: 604,800 blocks x 3.2 ms = 33 min in Node, about 98 min in Firefox at 60 ns
(162,369 x 60 ns = 9.7 ms a block). Checking a flat list of digests for that week at 3,000 players
takes another 98 min (9.8 ms a second x 604,800 s). The tree is needed for that too. Who ran the
region while its player was away is still the report's open point.

## 3. Measured and derived

- The "measured" items are measured; I reran every one.
- "65 % of a working land's fuel is the idle part" (claim 12) does not follow.
  105,739 / 162,369 is the tick of idle settlers. The lazy rule removes it only while every unit
  is idle, and working settlers still walk and tick. The share a working land can save is not
  measured.
- Plain line 2 ("3 to 6 thousandths of a second") is the producer's work alone. With the jury of
  3 it is 13 ms in Node and about 24 ms in fresh Firefox, about twice that in Firefox after 5
  minutes.
- Claim 12's bit-for-bit checks (the jump against doubles, the comparison beside the tick) run in
  Node only. In the browsers only the cost is run. The fuel is identical, which is consistent with
  determinism, but the browsers did not compare values.
- Determinism checked by running: fuel, the juror's digests, shares and bytes are identical in
  Node, Chromium and Firefox (6-cost, 5-idle).

## 4. Scope and settled design

- `git status`: only `?? blockchain/study/scale/` is untracked, and `git diff --stat` is empty.
  Nothing tracked was changed.
- The report names changes to DESIGN.md (7 x 7 cells; 9 checkers, nearest lands, dual quorum) and
  to CONTRACT.md ("every node runs the block"; rules at every block). The quotes exist
  (DESIGN.md lines 96 and 101-102, CONTRACT.md line 131).
- Two changes are not named as changes:
  - "the cut for a false digest should be the whole deposit": CONTRACT's cut is 20.
  - "jurors of a run need no AI": this is listed under "not changed", but it adds validators
    that are not AIs.
- Not named either: a seed rule for juries of runs (B).

## 5. Do the plain lines hold, can a non-programmer act on them

Lines 1, 4, 5, 8, 10 and 11 are supported by the tables. Line 2 omits the jury's work. Line 3's
"caught unless every juror is its accomplice" needs the seed condition (B). Line 6 is true for a
fully idle land only. Line 7 is supported. **Line 9 is wrong** (A).

The recommendation is still the right direction for Node and Chromium. For Firefox tabs it needs a
faster box, a tighter count, or a smaller jury. The maintainer can act on the lines, but should
add: "Firefox, in practice, holds 2 one-land regions", "the jury seed must not be chosen by the
producer", "border zone required".

## Rerun the two decisive probes

The files are in the scratchpad copy named at the top. They import `./lib.mjs` and `./core.js`
of this folder, so a copy placed beside them runs. Their sources are inlined here as text so that
they survive a cleanup.

```js
// probe-long.mjs: node probe-long.mjs --ticks 20000 --engines firefox
import { GAME, regionSetup, inBrowsers, arg } from './lib.mjs';
const lands = Number(arg('--lands', '1')), ticks = Number(arg('--ticks', '8000'));
const cases = [{ name: 'long', setup: regionSetup(10, lands), n: 10, ticks, plan: 'working', share: 10000000, sample: 0 }];
const br = await inBrowsers(arg('--engines', 'firefox').split(','), { cases });
for (const [e, r] of Object.entries(br)) { const runs = r.cases[0].runs, w = [];
  for (let i = 0; i < runs.length; i += 50) { const s = runs.slice(i, i + 50); w.push((s.reduce((a, x) => a + x.ms, 0) * 1e6 / s.reduce((a, x) => a + x.fuel, 0)).toFixed(0)); }
  console.log(e, 'ns a unit by 50 blocks:', w.join(' ')); }
```

```js
// probe-grind.mjs (needs ../../../src/judge.js): seeds tried until all k seats collude
import { drawByDeposit } from '../../../src/judge.js';
const M = 3000, D = 1000, k = 3;
const cands = Array.from({ length: M }, (_, i) => ({ pub: (i < D ? 'bad' : 'good') + String(i).padStart(6, '0'), weight: 100 }));
let n = 0; while (!drawByDeposit('grind ' + n, cands, k).every((p) => p.startsWith('bad'))) n++;
console.log('tries', n + 1);
```
