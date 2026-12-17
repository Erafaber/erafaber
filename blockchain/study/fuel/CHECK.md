# Check of the fuel study (REPORT.md and its scripts)

An independent check, 2026-12-17, by someone who did not write the study. Same machine as the report
(AMD Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium 159.0.8154.6). Firefox was not measured. Nothing
outside this file was changed in the repository. Every script of the report ran in a copy of this
folder in the session scratchpad (the scripts rebuild `gen/` and some write files), with `src`,
`game`, `test` and `sim` linked to the real ones. Only one timing ran at a time.

Each number below says **measured** (and how to rerun it) or **derived** (and from what).

## Verdicts, the refuted and limited claims first

| # | Claim of the report | Verdict | In short |
|---|---|---|---|
| C1 | 5c: when a region's work does not fit, "that group's game time runs slower. The other groups do not see it" | **Does not hold** in the prototype | A region of 1 settler is held to the slow region's speed: 41 ticks against 40 in 10 blocks. The World's plan moves every group one tick at a time (probe P4). |
| C2 | 3: the candidate list brings the dearest work to "1.5 to 2.0 times the ordinary" | **Does not hold** | With only one-byte text, a field read `r.f` whose name has 13 or more characters costs 4.65 to 5.23 times the ordinary on the candidate. On today's list it is 2.2 to 2.9 (probe P1). |
| C3 | 3: the dearest work today is 2.9 to 3.6 times the ordinary; text costs at most 1.13 / 1.39 | **Does not hold** as an upper bound | `compare()` of a slice of a wide input: 3.61 to 4.13. `sort()` of such slices: 2.94 to 4.15 (probe P2). Still under 10, but above the proposed price ratio of 4. |
| C4 | 5b: carry-over by the box gives the same fuel, result and state | **Holds for the game's runs, not in general** | A program that calls `path()` gives a different fuel, result and memory when a slice ends on the path instruction's own unit. Node and Chromium give the same wrong answer. A one-line fix removes it (probe P3). |
| C5 | 2 and 7: one land needs 920,000 a block; own region plus a jury of 3 takes 64 % / 69 % of the second | **Holds, with a limit** | Reproduced exactly. But the block counts leave out the plan runs: 114,540 more fuel a block (+22 %) and 3.3 ms (measured). |
| C6 | 5c: slower is not different: the same state as at full speed after the same ticks | **Holds, with a limit** | Reproduced. But the orders are given at fixed ticks of game time. On a chain they come at blocks, so a slowed region gets them at other ticks. |
| C7 | 5a: the checkpoint's shares for the game (67,037 / 116,059 / 245,931) | **Holds as derived, and is optimistic** | Derived from fuel traces, as the report says. The derivation spreads the write-back over the pieces and adds 80 a piece. A piece that writes the units it changed pays for them each time. Pieces cut and done again are left out of "about 633,000". |
| C8 | 4: throttle 2, 4 and 6 left the ratio at 3.2 to 3.5 | **Holds; says nothing** | Reproduced: 3.22 to 3.38. The throttle stretches all work alike, so the ratio cannot move. The report says this itself. |
| C9 | 4: the proposed price ratio of 4 (times 2.5 = 10) | **Holds, with a limit** | C3 already reaches 4.15 (Chromium). The ratio 4 has no margin left on today's list, and C2 breaks the 2.5 for the candidate. |
| C10 | 2: the default numbers do not fit together (a block of 20,000,000 is 2.8 s at the factor 10) | Holds | Arithmetic checked. |
| C11 | 2: the gap is 39 times: 5 × 2.93 × 2.66 | Holds | 5 × 2.93 × 2.66 = 38.96. One small inconsistency, in section E below. |
| C12 | 2: prices do not overcharge the game (its unit 16 to 21 ns, the ordinary 13 to 14) | Holds | Game unit 16.0 to 20.8 ns. Ordinary 12.8 to 16.0 ns across my runs. |
| C13 | 3: a program of Era 2 or 3 keeps the old prices: 7.67 (Node), 4.17 (Chromium) | Holds | 7.19 and 3.76 (measured, within the noise). |
| C14 | 3: the candidate cuts the game's fuel to 0.87 (0.95 guard-raid), the game holds the same, its box is 10 to 14 % slower | Holds | Exact fuel. On 10,000,000: 12 % and 11 % slower. One noisy row: 11.8 against 20.2 ms. |
| C15 | 5a: checkpoint toy, same digests in Node and Chromium, 6.5 % more fuel | Holds | Reproduced exactly. Hostile roll-back probes found no trace left (P5). |
| C16 | 5b: the game's ticks in slices: 3,499 of 3,499 (Node), 100 of 100 (Chromium), no time cost | Holds (see C4) | Reproduced, 9.07 / 9.02 ms against 10.5 / 9.38. |
| C17 | 5d: a limit by time gives different states | Holds | 123 and 130 ticks in Node, 67 in Chromium: three states. |
| C18 | 6: the costs of calls; calls are 0.4 to 3 % of the game's fuel; only the 10,000,000 of a call binds | Holds | 141 fuel and 1.10 µs; 2,418 fuel and 31.8 µs; 2.05 µs by value; w(b) on one chain ends 1 tick a block. Calls with large or wide values are overcharged (0.5 to 0.75 times the ordinary, P6). |
| C19 | 4: busy memory slows the game more than the ordinary unit | Holds | Ordinary 1.96 times slower, the game 3.37 times (its unit 2.79 times the ordinary). The report said 1.77 and 2.76. |
| C20 | 7: ten runs a block cost 2.9 to 3.3 times the fuel and 2.9 to 4.1 times the time | Holds | 2.93 and 3.29 the fuel; 2.80 and 4.10 the time. |
| C21 | 4: a node measures itself in under a second | Holds | 523 to 648 ms; 13.4 to 13.5 ns in one process. Across processes the ordinary moved 12.8 to 16.0 ns. |
| C22 | 4: no compilers: 12 to 28 times slower, ratio 4.5 to 7.2 | **Could not check** | Those lines take about 4 minutes each, over the 2 minutes allowed. |

## A. The report's commands, run again

All from the root of the copy, one at a time.

| Command | Time | What I got (measured) | Against the report |
|---|---|---|---|
| `node blockchain/study/fuel/1-waste.mjs` | 97 s | The fuel is the same in every cell. Ms a block, Node: 8.93 / 206.9 / 9.13. Chromium: 10.2 / 206.4 / 8.90. Ordinary 13.4 / 12.8 ns. Before the regions: 3.19 and 50.5 ms. | Fuel identical. Times within 3 % (Node) and 3 % (Chromium). |
| `node blockchain/study/fuel/2-prices.mjs --all` | 136 s | Ordinary 14.8 (Node) and 16.0 (Chromium). Worst of version 4: 2.77 / 2.86, a 16-character sliced key. Old versions: 7.19 / 3.76. | The worst ratio is a little lower because the ordinary is higher in this run. The worst ns, 41.0 / 45.7, match. |
| `node blockchain/study/fuel/2-prices.mjs --box cand --all --game` | 155 s | Worst 1.68 / 1.67 (path walled off). The game: 452,013 / 11,236,754 / 419,907, "the same" in all six rows. | Matches. C2 is about cases the price test does not have. |
| `node blockchain/study/fuel/3-slow.mjs --lines throttle,memory` | 225 s | Throttle 1 / 2 / 4 / 6: worst 3.38 / 3.22 / 3.38 / 3.32, slowed 1 / 2.11 / 4.05 / 6.23 times. Busy memory: ordinary 25.8 ns (1.96 times), worst 2.92, the game 71.8 ns (2.79). | Matches C8 and C19. Over 2 minutes. The `engine` and `node` lines were not run. |
| `node blockchain/study/fuel/4-apply.mjs` | 49 s | Every count of 5a, 5b and 5c is the same, including 920,000. 5d: 123 / 130 / 67. | Matches. |
| `node blockchain/study/fuel/5-calls.mjs` | 20 s | 141 fuel, 1.10 / 0.81 µs; 2,418 fuel, 31.8 / 30.0 µs; by value 2.05 / 1.82 µs; 18,461 (3.10 %) and 6,146 (0.38 %). | Within 7 %. |
| `node blockchain/study/fuel/6-steps.mjs` | 1 s | The same output as `results/steps.txt`, byte for byte. | |

How noisy the timings are: a price case moved by up to 10 % between my runs, the same as the report says. The ordinary unit moved 12.8 to 16.0 ns between processes. Each probe below ran once in each engine. The findings of P1 and P2 showed up in two separate runs, within 8 %.

## B. The probes that matter, written out

Setup for every probe: a copy of this folder at `$S/w/blockchain/study/fuel` (with `gen/` removed),
`$S/w/blockchain/{src,game,test}`, `$S/w/sim` and `$S/w/node_modules` linked to the real ones. A
case is timed with the study's own `lib/bench.js` `perUnit` (the smallest of 3 rounds of 30 ms, a
whole run). The ordinary unit is the study's `ordinary()` before and after the cases (the smaller
one is used). Cases are Era version 4. `loop(body, pre)` is
`fn main(input) { pre while true { body } return 0; }`. `x8(s)` is `s` written 8 times.

### P1. The candidate's hole: a field name of 13 characters or more (C2)

The compiler keeps every name as a slice of the source text (`compile.js` line 92, `sliceText`).
The host keeps a slice of 13 characters or more as a view of the source. The candidate lowers the
fixed part of a key compared from 80 to 32, on the grounds that "narrow" removes slices. But
"narrow" is applied only to `slice()` and to inputs with a wide character, never to the program's
own constants.

    input  {"r": {"kkkkkkkkkk100000": 0, ..., "kkkkkkkkkk107999": 7999}}   (8,000 keys, all ASCII)
    source loop(x8("x = r.kkkkkkkkkk104000; "), "let r = input.r; let x = 0;")     fuel 4,000,000

Measured, times the ordinary unit (Node / Chromium):

| Case | Today | Candidate |
|---|---|---|
| `r.f`, a name of 16, a record of 100 keys from a one-byte input | 2.18 / 2.52 | **4.65 / 4.71** |
| the same, 8,000 keys | 2.34 / 2.70 | **4.81 / 5.23** |
| the same, the record's keys from an input with a wide character | 2.85 / 2.94 | 4.02 / 3.92 |
| the same, the record built by the program (joined keys) | 1.91 / 1.97 | 3.86 / 3.88 |
| `r["kkkkkkkkkk104000"]`, a string literal, 8,000 keys | 2.13 / 2.57 | 4.30 / 4.43 |
| `r.f`, a name of 12 (below the host's slice length) | 0.50 / 0.54 | 1.01 / 1.03 |
| `has(r, x)`, x a joined key of 16 | 2.29 / 2.33 | 1.11 / 0.96 |

So the candidate's own fix for one slow compare reopens it, with no wide character at all. The fix
would be to make the compiler's constants strings of their own too. It is not built here.

### P2. Today's text kind: `compare()` and `sort()` of slices of a wide input (C3)

The price test's text cases are all one width (`price-cases.js` lines 205 to 219). None mixes a
slice of a two-byte text with a one-byte string.

    input  {"a": "kkkk...k" (40) + "\u0101", "b": "kkkk...k" (40)}
    source loop(x8("x = compare(s, t); "), "let s = slice(input.a, 0, 31); let t = slice(input.b, 0, 31); let x = 0;")

    input  {"a": 4,100 pseudo-random letters a..z + "\u0101"}
    source fn main(input) { let l = []; for i in range(0, 4000) { push(l, slice(input.a, i, i + 13)); }
             let x = []; while true { x = sort(l); } return 0; }                        fuel 10,000,000

Measured, times the ordinary unit (Node / Chromium), today's box:

| Case | Today | Candidate |
|---|---|---|
| compare ×8, slices of 13 / 20 / 31 | 3.61 / 3.65, 3.75 / 3.83, **4.13 / 4.06** | 0.93 to 1.22 |
| compare ×8, two slices of two wide inputs, equal | 4.09 / 4.05 | 0.99 / 1.22 |
| `==` ×8, a slice of 31 | 1.87 (Node) | 0.81 |
| sort of 4,000 slices of 13 / 16 / 31 | **3.89 / 4.15**, 3.65 / 4.03, 2.94 / 3.23 | 1.34 to 1.72 |
| sort, half slices of a wide input and half of a one-byte input | 3.23 / 3.60 | 1.23 / 1.28 |

`compare` charges `len >> 5` for strings under 32 characters, which is nothing, and the host compares
twice (`<` then `===`). `sort` charges about 0.4 fuel a compare. The candidate fixes both, because
`slice()` is narrowed there.

Other attacks that found nothing above 1.3 times the ordinary, measured: decimals at k = ±2^40 with
the largest mantissas (0.68 to 1.13); a read of an absent sliced key against an overlay of 4,096 keys
sharing 10 or 994 characters (0.22 to 0.56); calls with 200 wide strings, with a record of 500 long
keys from a wide input, or with a list nested 63 deep (0.51 to 0.75); a joined one-byte key looked up
in a record from a wide input (1.87 to 2.33 today, 0.58 to 1.11 on the candidate). I did not try
hostile path grids beyond the price test's walled-off cases.

### P3. Carry-over: a path search cut at its own unit (C4)

The machine stores, for the path instruction, the run's largest window as it was when the
instruction "began" (`pcAt`). But `pcAt` is set inside the PATH case, after the instruction's unit
was charged. A slice that ends on that unit (`if (fuel === 0) throw ...` at the top of the loop)
suspends with a stale `pcAt`: 0 in a fresh `execute`, or the value from an earlier search. On resume
the run pays the window again and charges its memory again.

The program (version 4; store: a 64 × 64 grid in tiles of 16, 8 cells of 5 bits an integer, a wall
at z = 30 for x < 55 and at x = 40 for z > 35):

    fn main(input) {
      let g = {key: "g/", cols: 64, rows: 64, tile: 16, per: 8, bits: 5};
      let out = [];
      for i in range(0, input.n) {
        let w = 20 + i * 4; if w > 63 { w = 63; }
        let p = path(g, {from: [1, 1], to: [w, w - 3], unit: 1, win: [0, 0, w, w], smooth: 4, max: 100000});
        push(out, [p.found, p.fuel, len(p.pts), p.cut]);
        let q = path(g, {from: [2, 60], to: [60, 2], unit: 1, win: [0, 0, 63, 63], max: 100000, fuel: 900 + i * 37});
        push(out, [q.found, q.fuel, q.cut, q.exp]);
      }
      return out;
    }

with input `{"n": 6}`, fuel 400,000, run once with `run()` and again with the resume box's
`start()` and `step(q)`. Measured, Node and Chromium alike:

| | One run | Slices of 1 / 2 / 3 / 5 / 7 | Slices of 13 and up |
|---|---|---|---|
| fuel | 50,914 | 49,387 / 51,071 / 51,119 / 50,680 / 50,736 | 50,914 |
| the second search of tick 2 | `[false,1114,true,1]` | `[false,200,true,0]` (cut at once: its budget paid the window again) | the same as one run |
| memory | 496,850 | 821,682 to 1,667,410 | 496,850 |

With fuel 25,000 the ending and the fuel match (out of fuel) but the memory differs. Fix, tried in a
copy of `gen/resume`: take `pcAt = w.pathCells; phAt = w.pathHeap` with `fuelAt` at the start of
every instruction. All 11 hostile programs then give the same ending, fuel, result, digest, writes
and memory at slices of 1, 2, 3, 5, 7, 13, 64, 257, 1,000 and 4,096.

The other 9 hostile programs were the same in both engines before the fix: `attempt()` of a callee
that writes, consumes and fails; 200 calls deep within and between programs; record growth, `keys`,
`sort`, `join`, `slice`, store reads and writes; decimals; out of memory; out of fuel; a loop driven
by `fuel()`. That is what the report's own lesson predicted ("everything the box keeps outside the
registers must be put back too"). The game's slices hit the case only rarely, so 3,499 of 3,499
is no evidence against it.

### P4. A slowed region slows the World (C1, and the attack asked for)

The schedule of `lib/game-run.js`, copied, with each region's own tick read at the end. Two lands of
w(b)'s world, land 0 with 10 settlers working and land 13 with 1, in two groups. A budget a block for
each region, charged what it spent, 10 blocks.

| Land 0 | Budget a region | World's ticks a block | Region 0: tick, fuel a block | Region 13 (1 settler): tick, fuel a block |
|---|---|---|---|---|
| 10 settlers, share 410,000 | 2,000,000 | 10 | 100, 517,291 | 100, 154,438 |
| 10 settlers, share 410,000 | 920,000 | 10 | 100 | 100 |
| 10 settlers, share 410,000 | 600,000 | 4 | 40, 209,657 | **41**, 63,983 |
| 15 settlers, share 500,000 | 920,000 | 6 to 7 | 64, 457,187 | **65**, 101,586 |

Region 13 spends 64,000 of its 600,000 and still runs at 40 %. The cause is in the prototype: the
World's plan (`chain.game plan`) gives one tick `w.t` to every group. A group that is done waits
until every group has ended that tick.

**How one player slows another on purpose, and what it costs him** (measured above): 15 settlers in
one land instead of 10 slow every land of the World to 64 % at the study's 920,000. The cost is 5
more settlers, and his own game slows just as much. With the regions joined (D6) or without, every
player's game time is the slowest region's. Taking more units is bounded only by the World's
share: `setup` refuses a share below what one run may need (15 settlers need 480,952). That limits
one region's tick, not its block.

**What a juror would have to know**: more than "the group's block, its orders and the budget" (5c).
Whether region 13 runs tick t + 1 depends on whether every other group ended tick t. So it depends
on their fuel counts too, or on a digest of them that the juror trusts. Independent clocks for
regions are the regions' design: the report already names it ("two regions whose clocks differ must
agree a tick before they join"). The claim "the other groups do not see it" needs that design. It
is not true of what was built.

### P5. The checkpoint's roll-back (C15)

The soft box, Node, one run each (`writes` as the box gives them):

| Program | Ending | Kept |
|---|---|---|
| `call` (writes `c/1`), `write a`, `commit()`, `call` (writes `c/2`), `write b`, endless loop | cut, 5,000 | `a`, `c/1` |
| `write a`, `commit()`, `attempt` of a callee that commits | cut | `a` (the callee's commit is a fault, 208) |
| a call that consumes, `commit()`, two more calls that consume, endless loop | cut, 6,000 | `c/1` |
| `write a`, `commit()`, push until memory runs out | cut (reason 3) | `a` |
| `write a`, `commit()`, endless recursion | too deep: nothing kept | |
| `write a`, `commit()`, `fail()` | fault: nothing kept | |
| a first piece costlier than the share, every run | out of fuel, nothing, forever | |

No rolled-back piece left a store write, a callee's write or an allowance consumed. `fuel()` read
before the roll-back is the same on every machine, so a choice made on it does not split the nodes.
Two things to know. First, "too deep" is a limit like fuel and memory, but it keeps nothing after a
commit. Second, a program whose first piece is above the share never moves, as the report says for
the toy on 2,000. The prototype keeps `cLeft` (the allowances at the commit) and never uses it.
That is harmless, because the allowances die with the run.

### P6. The plan runs left out of the block (C5)

`runCase` on today's box (plain copy), from block 2 on, Node, one run: a block's plan runs (11 runs of
`chain.game plan`, each on 10,000,000) against its group runs:

| Case | Plan runs: fuel a block, median (worst) | Group runs: fuel a block | Plan ms / group ms |
|---|---|---|---|
| one land of 10 | 114,540 (114,754) | 520,538 | 3.26 / 11.11 |
| w(b) | 157,427 (169,302) | 12,961,736 | 3.64 / 211.0 |
| guard-raid | 22,461 (22,552) | 439,742 | 0.52 / 9.56 |

Sections 2, 5c and 7 count the group runs only. If each of the 4 regions of "own region plus a jury
of 3" needs its plan too, step 1 is 4 × (920,000 + 114,540) = 4,138,160 a second, 71.7 % of
5,768,987 (derived), not 64 %. Who runs the plan and what it may cost is the regions' design. The
point is that the room it takes is not counted.

## C. The throttling stand-in (C8)

`Emulation.setCPUThrottlingRate` stops the page's main thread for part of every stretch of time.
Every instruction is stretched by the same factor, so worst / ordinary cannot change. It did not
change: 3.38, 3.22, 3.38, 3.32 at 1, 2, 4, 6 (measured). It does not behave like a slower machine for
the ratio that matters. A slower processor has a different balance of compute, cache and memory, and
the busy-memory line shows that balance does move the game: its unit goes from 1.62 to 2.79 times
the ordinary (measured). The throttle line is a check that the harness works, not evidence. The
report says so in section 4. Its plain-words list (point 4) and the summary still present it as
evidence.

## D. Settled decisions

None of the recommendations changes a settled decision without saying so. Points to know:

- **D9** (the factor stays 10, then not below 5): the "two numbers" proposal keeps the product 10.
  It changes what is tested: the price test against 4, and a new rule that admits or refuses a node
  at 35 ns. Section 8, question 3 asks it as a decision, so it is not silent. P2 shows the ratio 4
  is already reached on today's list.
- **D8** ("no limits on what fits inside a land"): a budget a block for each region is a new limit
  on a land's work. The report puts it as "slower, not refused", which matches CONTRACT.md (row 8:
  "at N ticks a block a run may end fewer"). But P4 shows that in the prototype one land past the
  budget slows every land. Question 1 should name D8.
- **"Versions of the box"** (a chain admits Era 2, 3, 4): question 4 asks it. P1 adds that old
  versions keep the pad of 32, so a name of 13 characters or more there is about 4.7 times the
  ordinary (derived from P1's candidate figures, which use that pad).
- **D1, D2** (own region and a jury of 3, every block): used as decided.

## E. The arithmetic

Checked line by line, against `results/*.json` and my runs:

- Section 1: 20,000,000 × 13.9 ns = 0.278 s; × 3.15 = 0.876 s; × 10 = 2.78 s. A second at the factor 10: 1e9 / 139 = 7.19 million (Node), 1e9 / 144 = 6.94 million (Chromium). All hold.
- Section 2, "the table that adds up": 1,000 / (2 × 9.11) = 54.9; / 5 = 11.0; / (1,539,615 / 525,530 = 2.93) = 3.75; / (4,100,000 / 1,539,615 = 2.66) = 1.41 = 5,768,987 / 4,100,000. It does multiply out exactly. **One inconsistency**: the derivation's "spent" is 525,530, but the table above prints 521,994 (1,539,615 / 521,994 = 2.95). This is 0.7 %, from a different window of blocks. w(b): 56,133,752 / 12,870,997 = 4.36; 151,200,000 / 56,133,752 = 2.69. guard-raid: 5 × 2.90 × 14.4 = 209, against 53.7 / 0.26 = 207 (rounding).
- Section 2c: 16.5 / 13.3 = 1.24, 21.2 / 13.3 = 1.59. Writes overcharged: 16.3 / 9.8 = 1.66, 19.6 / 11.5 = 1.70. Reach: 2.9, 2.5. Reads: 1.21, 1.08. All hold.
- Section 2d: 521,994 / 178,195 = 2.93; 12,870,997 / 3,914,167 = 3.29; 4,100,000 / 400,000 = 10.3; 151,200,000 / 5,000,000 = 30.2. All hold.
- Section 5c: the speeds are from measured tick counts. Reproduced.
- Section 6: 31.9 / 2.02 = 15.8, "16 times". 2,418 / 144 = 16.8 and 2,418 / 134 = 18.0, "16 to 22" for the whole set. Both hold.
- Section 7: 4 × 4,100,000 = 16,400,000 (284 %, 309 %); 4 × 920,000 = 3,680,000 (63.8 %, 69.3 %); 4 × 632,860 = 2,531,440 (43.9 %); × 0.868 = 2,198,195 (38.1 %). w(b) step 1: 15,626,469 + 630,000 = 16,256,469. "Step 1 is 4.5 times": 16.4 / 3.68 = 4.46. All hold. Step 3's 2,531,440 assumes no fuel paid twice (see C7).
- Section 5e: 4,000,000 / 16,000,000 = 25 %. Holds.

## F. What I could not check

- The `engine` and `node` lines of `3-slow.mjs` (no compilers): about 4 minutes each.
- A second machine. Everything in section 4 and here is this one desktop.
- The game rewritten in pieces for `commit()`: neither the report nor I built it.
- Whether a slowed group could keep its own clock: that needs the regions' design.
- Hostile path grids beyond the price test's walled-off cases. Prices on the WebAssembly engine.
- The time split by kind of work in Chromium.

The probe scripts were in the session scratchpad: `probe/prices.mjs`, `probe/run2.mjs` to
`run4.mjs` with `lib/xprobe.js` to `xprobe3.js` (P1, P2, the attacks that found nothing),
`lib/xresume.js` and `probe/resume.mjs`, `probe/resumefix.mjs` (P3), `probe/slow.mjs` (P4),
`probe/soft.mjs` (P5), `probe/plan.mjs` (P6), `probe/selftime.mjs` (C21). Each runs in under 2
minutes except `run2.mjs` and `run3.mjs` in both engines (about 3 minutes each). The cases they
measure are written out above.
