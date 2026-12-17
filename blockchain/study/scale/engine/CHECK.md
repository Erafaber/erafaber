# Check of front 2, the engine (`REPORT.md`)

Checked on 2026-12-17 on the same machine (24-core WSL2, Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0 through
Playwright). The machine was quiet (load under 1) while I measured. Each command was run once unless it says otherwise.
My probes are in `/tmp/claude-1000/s/369626842398/scratchpad/scale-engine/` (`adv-price.mjs`, `ff-history.mjs`,
`jit-attack.mjs`). I changed nothing in the author's files. The tracked tree is clean: `git status` shows only
untracked folders under `blockchain/study/scale/` (this front's, and the `regions/` and `view/` fronts').

## 1. The report's commands, run again

| Command | Report | Mine | Verdict |
|---|---|---|---|
| `conform.mjs js`, `c`, `js-c` | 10,355 runs, 0 differ | 10,355 runs, 0 differ, in order and in reverse, for each | reproduces |
| `sweep.mjs` | 145,543 budget runs, 0 differ (js, js-array, wasm) | the same, 0 differ (2 min 26 s) | reproduces |
| `run.mjs vectors --engines chromium,firefox` | 0 differ | 0 differ in both | reproduces |
| `run.mjs policy` | `script-src 'self'`: EvalError and CompileError; with `'wasm-unsafe-eval'`: WebAssembly allowed, `new Function` still not | the same, page and worker, both browsers | reproduces |
| `run.mjs kernel` (today / B / A, ns a unit) | Node 8.00 / 2.41 / 0.72; Chromium 8.44 / 2.12 / 0.70; Firefox 11.1 / 2.85 / 0.95 | 8.23 / 2.55 / 0.73; 8.85 / 2.12 / 0.70; 11.1 / 2.85 / 0.95 | reproduces. The Firefox figure for A rests on 3 ms read on a 1 ms clock (±33 %) |
| `run.mjs tick` on w(b): Node and Chromium | today 15.9 / 15.4, B 12.4 / 11.0 | today 16.2 / 17.4, B 12.8 / 11.5 | reproduces |
| `run.mjs tick` on w(b): **Firefox** | today 64.6 ns (221 ms a block), B 22.6 (61 ms) | **today 26.2 ns (90 ms a block)** when w(b) runs first in the worker; 64.9 ns (228 ms) when the author's `--lands 3,10` order runs w(a) first. B 22.6 either way | **depends on what ran before** (section 2) |
| Trace digests | `80820c6dcd35` (game.era), `7aa18ed3ae48` (doubles), identical in the three engines | the same digests, the same fuel a block in the three engines | reproduces |
| `count.mjs --lands 10 --n 10` | 8.5M, 4.25M, 3.75M→4.0M; world the same | exactly the same numbers, row for row | reproduces |
| `profile.mjs --lands 10 --n 10` | field read 28.6 %, store read 7.4 %, … | the same fuel to the unit | reproduces (fuel cannot move) |
| `split.mjs --lands 10 --n 10` and `--n 1` (Node) | 71/28/1, 56/43/1, 41/54/5, 29/65/6 % | 71/28/1, 55/44/0, 41/54/5, 30/65/5 % | reproduces. Node only, and the lands' orders are counted in it |
| `run.mjs price` (today, the worst case) | Node 106 (7.7×), Chromium 60.0 (4.7×), Firefox 71.5 (2.4×), the long-key `has` | Node 107 (7.9×), Chromium 60.4 (4.7×), **Firefox 95.0 (3.2×), a different case**: "integers that cross 2^31", then two large-function cases at 86 and 85 | Node and Chromium reproduce. Firefox: the worst work without the long key is 3.2×, not 2.1× |
| peak memory, `tick.mjs --engines today` / `js` | 302 / 697 MB | 323 / 679 MB | reproduces |
| `run.mjs frame`, `compiling`, `stack`, `integers` | the report's tables | within the same ranges, and the same ranking. Stack: js-locals fails at 199 in Node and Chromium, Firefox ok; A with 256 locals reaches 237 deep in Chromium | reproduces |

## 2. Today's interpreter in Firefox is slower or faster depending on what ran before it

These timings use `run.mjs tick` and `ff-history.mjs`, Firefox only, w(b), today's box:
- In a fresh worker, w(b) first: 26.2, 29.7 and 30.1 ns a unit in three runs.
- The same worker after w(a): 53.5 to 64.9 ns a unit, and it **stays** there (55.8 and 55.6 on two more w(b) runs).
- Node and Chromium do not move like this.
- The price test's ordinary moves with it (31.9 to 41.0 ns), so its ratio fell (2.6× to 2.0×). The rule's own time doubled.

What this does to the report:
- The report's 64.6 ns is the slow state. A long-lived tab probably ends up there, so 64.6 is a cautious number to plan on. But the report presents it as fixed ("Firefox within 3 % in one run").
- "A Firefox tab is 4 times slower than Chrome" holds only in the slow state. Fresh, it is 1.6 to 1.9 times.
- "B is 3.6 times faster in Firefox" is 1.45 times against a fresh interpreter.
- Recommendation 5 ("find out why Firefox costs 64.6") is half answered already: Firefox's compiler gets into a slow state after a second world's shapes. The work itself is not slower there.
- Every Firefox share in the report (1.55M, 3.87M, 4.05M, the 4, 8, 21 and 24 lands) moves about 2 times with this state.

## 3. Attacks on the conclusions

1. **Long keys in other operations** (`adv-price.mjs`, Node, ordinary 13.3). Done with a key that V8 keeps two-byte: a slice of a two-byte parent, whose characters are all Latin-1.
   - `has(r, x)` and `r[x]` with a 60,000-character key: 53.5 and 53.8 ns a unit, **4.0 times**, on cases the price test does not have.
   - `==` and `compare` of the same strings: 1.0 times. A sort of mixed strings: 2.2 times.
   - Both lookup cases go through `lookupFuel`, so the proposed new price covers them. Factor 4 survives only if that new price is applied to every lookup, not to `has` alone.
2. **The margin in Firefox.** Firefox's worst without the long key came out at 3.2 in my run and 2.1 in the author's. "Factor 4 with a quarter of room" therefore has 25 % of room in Firefox, inside the spread between two runs. That is too thin to set a consensus number on one desktop.
3. **A heavier region: w(c), 24 lands of 30 settlers** (`run.mjs tick --engines node --lands 30`).
   - At 10 ticks a block, blocks **do not end** on the box's largest share (10M), even with the tighter count (9.3M median fuel).
   - With the tighter count and the doubles they end, at 8.0M. That is twice what the report's best Firefox margin allows (4.05M).
   - At one tick a block, a tick is 1.9M fuel.
   - The report names w(c) as not measured. It confirms "nothing reaches a thousand", and also that the 24-land result does not reach 30 settlers.
4. **A program just under B's cut** (`jit-attack.mjs`): 31 functions of about 256 instructions each, 59,523 characters.
   - It brings B's process to **640 to 680 MB** against 80 MB on today's box, from one program. A: 160 to 195 MB.
   - B's first 40M units run at 10.3 ns against today's 6.9 (branchy code 14.2 against 8.3). Only after about 400M units does it reach 1.4 ns.
   - This unmetered host memory strengthens "reject B". A's memory is unmeasured in the report and is about 2 times today's here.
5. **The bound "an engine with free instructions gives at most 1.7 to 3.4 times"** is derived from the Node split only. In Firefox the author's own B made the block 3.6 times faster, above that "at most". The bound holds in Node. Firefox has no split. The "at most 2.8 times for A" is the same derivation and is not a ceiling in Firefox either.
6. **A node coming back after a week** (derived from the tick ms; not in the report). Replaying 604,800 blocks of w(b) takes 9.4 h in Node (55.6 ms a block), 9.1 h in Chromium and 37 h in a slow-state Firefox tab (221 ms); B takes 6 to 10 h. Catching up is bound by the engine's speed more than the margin is. A faster engine helps here, but no candidate makes a week's catch-up short: that needs state snapshots (another front).
7. **Three players only.** Trivially within every share. Nothing to reverse.
8. **A colluding jury.** Not run. Engine choice per node is not consensus. A node whose compiled engine is wrong simply disagrees with the digest, so this is a liveness risk for that node, not a safety risk for the chain, provided `sweep.mjs`-style exactness gates the engine.

## 4. Measured and derived

- The derived shares check out arithmetically:
  - 1e9 / (64.6 × 10) = 1.55M
  - 1e9 / (17.2 × 4) = 14.5M
  - 6.29M / 8.5M × 24 = 17 lands
  - 4.05M / 4.0M × 24 = 24 lands
  - 1000 / (2 × 55.6) × 24 = 216 lands
- They assume the need grows linearly with lands, which is stated.
- Small inconsistencies in the report:
  - The plain lines give a first run as "500 to 800 times" and "7,000 to 12,000 ns"; the table gives 170 to 842 times and 2,728 to 12,155 ns.
  - Plain line 3 ("another 20 % off the fuel") is true of fuel, but alone the doubles leave the needed share at 8.5M (`count.mjs`). With the tighter count they take it from 4.25M to 4.0M (6 %), not 20 %.
- Determinism: I saw identical fuel and trace digests in Node, Chromium and Firefox for today's box, B and the doubles, and 0 differences on the vectors in all three, and on every budget in Node. Exactness on every budget (`sweep.mjs`) was not run in the browsers, by me or the author.

## 5. Settled decisions

- No settled text is broken without being named. CONTRACT allows a WebAssembly engine (decision 1) and new versions of language and prices.
- The report names as changes: Era version 4 with `fuel()`, a new price list and a factor of 4 (CONTRACT: "at most 20"), and `'wasm-unsafe-eval'` in the site's policy.
- One consequence of `fuel()` is not named: a program's *results* then depend on the fuel count itself. Any future engine or optimisation must reproduce fuel to the unit, inside a run and not only at its end. Today that is required of the total; with `fuel()` it is required of every point a program reads it. The study's B does this (`js-c` trace identical).

## 6. The plain opening lines

A maintainer can act on lines 2, 3, 6, 7 and 10: what to do first, what to reject, the order. Lines 1, 5, 8 and 9 hold with the limits above:
- Line 8 ("Firefox 4 times slower") and line 4 ("Firefox with almost no room") rest on a Firefox state that moves 2 times. That uncertainty should be stated there.
- Line 4's "fit" holds only for w(b): w(c) does not fit any engine's margin.
- The tables support the ranking. The decimal precision of the Firefox column is not supported.
