# The fuel limit: what it is for, how its numbers are set, how to use it best

> The scripts of this study are not here any more: they ran the first game program, `game/game.era`, which is gone. They ran at commit `ba0c109`, where they can be read and run (`git show ba0c109:blockchain/study/fuel/2-prices.mjs`). Its results are kept as they were measured, and so is what it says of files that are gone.

A study, 2026-12-17, in its final form: written, then checked by an independent agent
(`CHECK.md`), then corrected. Where the check measured something else, the check's figure stands
here. Section 10 lists every claim it refuted or limited. It changes nothing outside this folder.
Every number is **measured** (a script here printed it; the command is named) or **derived** (from
measured numbers, named). One machine: AMD Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium
159.0.8154.6. Firefox was not measured (it is not a node of the World on the chain). The study is
about the limit only. Where the best use of it depends on regions, juries or the engine, one line
says so and stops.

## For the maintainer, in plain words

1. **The limit does two jobs, and only one of them costs room.** Fuel makes every run end, and end
   at the same point on every machine. Nothing else can do that, and it costs almost nothing. The
   room is lost in the second job: promising that a second's work fits in a second.
2. **Today a node counts what each run may use at the most, for every run.** A region of one land
   of 10 reserves 4,100,000 a second and spends 522,000. Counting what runs spend, and keeping
   room for one run only, the same region needs 920,000 (measured, and the check got the same).
   Own region plus a jury of 3 then takes 72 to 78 % of the second at the factor 10, where today
   it takes 292 to 318 %. Nothing changes in the box or in the game's programs for this. (The
   first draft said 64 to 69 %. It left out the runs that plan each tick: 22 % more fuel.)
3. **When work goes over the budget, game time slows by fuel alone. But as the game is built, it
   slows for the whole World, not for that region.** The check measured it: a land of 1 settler
   was held to 40 % speed by a land that was over its budget. So the budget must hold the fullest
   land. Measured: 1,030,000 for a land of 12 settlers working, the most a land may own. Then own
   region plus a jury of 3 takes 79 to 86 %. A region that slows alone needs its own clock: that
   is the regions' design, not this study.
4. **The factor 10 holds two different things, and less room than the first draft said.** How
   wrong a price can be, and how slow a machine may be. The check found dearer work than the
   price test knows: comparing and sorting pieces of a text with a character above 255 takes 3.5
   to 4.3 times the ordinary unit. So 10 today is 4.3 times 2.3: it admits a machine 2.3 times
   slower than this desktop. Proposal: two numbers, 5 times 2, the same 10 as decided, each with
   its own test. A node can measure itself in 0.5 to 0.65 s.
5. **Two holes in the factor today.** A program written in an older version of the language keeps
   the older prices: its dearest work is 7.2 to 7.7 times the ordinary. And a browser running
   without its compilers is 12 to 28 times slower (the author's measurement; the check could not
   run it): it cannot be a node.
6. **The prices do not overcharge the game.** Its own unit takes 16 to 21 ns, the ordinary 13 to
   16. The corrected list of the first draft had a hole: a field name of 13 characters or more
   cost 4.6 to 5.2 times the ordinary on it. A second copy closes it (every text the box takes in
   is made again as a string of its own): the check's cases are at most 1.7 times, the price
   test's at most 2.1, the game's fuel is down 13 % and its time is today's. That copy was not
   attacked again. Worth taking with the next version of the language, not by itself.
7. **Programs can stop reserving the worst case.** Two ways were built. A checkpoint: the box
   keeps what a program finished and undoes the piece that did not fit. Or the box carries the run
   over to the next block by itself. The check broke the second with a path search cut at one
   exact unit; it is fixed here, and 11 of 11 hostile programs and 3,499 of 3,499 of the game's
   runs now give the same fuel, result and memory in slices as in one run. On top of line 2 either
   way gains at best 1.4 times (derived, and the check calls it optimistic). Carry-over takes the
   limit out of the programs' sight. It still needs a suspended run written as text another
   machine can take over: not built.
8. **A limit by time on the machine's own clock is out.** At 8 ms a block the same machine ended
   128 ticks in one run and 125 in the next (123 and 130 in the check), Chromium 66 or 67. Three
   honest runs, three different worlds.
9. **A call between programs costs what its values cost as text.** The smallest call: 141 fuel,
   1.0 microsecond. A unit there and back: 2,418 fuel, 32 microseconds, 94 % of it writing the
   value as text and reading it twice. Copied as a value it takes 2.0 microseconds. In the game
   calls are 0.4 to 3 % of the fuel. One limit on calls binds today: the 10,000,000 of a single
   call.
10. **The largest loss found is not the limit's.** Ten runs a block instead of one cost 2.9 to
    3.3 times the fuel and 2.8 to 4.1 times the time. That is the regions' design, not this study.
11. **Today's default numbers do not fit together.** A block of 20,000,000 at the factor 10 is
    2.8 seconds on this machine. Nothing ties the fuel of a block to the second (section 8,
    question 6).
12. **Recommended order:** count what is spent, with a budget a block for each region that holds
    the fullest land; the factor as two numbers, the check's cases added to the price test, and
    new programs in the newest version only; then, in the next version of the language, carry-over
    or the checkpoint, values that cross a call without text, and the corrected prices. The
    decisions that are yours are in section 8.

## 1. What the limit must guarantee, and what each number is for

The properties, each with what breaks without it:

| | Property | Without it |
|---|---|---|
| P1 | **A run ends.** | A program that loops stops a node for good. |
| P2 | **Every honest machine ends it at the same point**, and reads the same fuel left at every instruction (since version 4 a program may decide by `fuel()`). | Nodes disagree on the state. |
| P3 | **A block's work fits its second on the slowest machine admitted.** | The chain falls behind real time on slow machines. Not a disagreement: a delay. |
| P4 | **One program cannot take another's room.** | A heavy rule or call starves the others of the block. |
| P5 | **Work that does not fit is not lost and does not stop the world.** | A rule out of fuel changes nothing, and the next block starts from the same state: stopped for good (`rules.js blockStart`). |
| P6 | **Checking costs what running cost.** A juror or a late node re-runs with the same count. | Checking a block could cost more than making it. |

P1, P2 and P6 need fuel and are met by any finite limit. P3, P4 and P5 are where the numbers are
chosen, and where the room goes.

| Number | Serves | Where it came from | Does it bind today? |
|---|---|---|---|
| A call: 10,000,000 (`LIMITS.fuel`) | P1; P4 (a block holds two) | Chosen round with version 1 of the box ("the study's values are the start", CONTRACT.md). Not derived from a time. | **Yes.** A rule's share cannot pass it (`fuelShape`), so a group's share is capped at 8,000,000. On one chain w(b) ends 1 tick a block in its first blocks (measured, section 6). |
| A block: 20,000,000 (`CHAIN.blockFuel`) | P3, P4 | Chosen: "two calls at the call's limit" (`chain.js`). Not derived from the second. | Not in any test. In time: 0.28 s of ordinary work, 1.2 s at the dearest work measured, **2.8 s at the factor 10** (derived, below). |
| Rules: 4,000,000 (`RULES.fuel`) | P4 | Derived: 8 rules times a share. Set aside whether used or not: orders keep 16,000,000. | Reserved every block. No test fills it. |
| A share: 500,000 (`RULES.share`) | P1, P4 | Derived: 4,000,000 / 8. Chosen round. | **Yes**, for the game: guard-raid gives the game's results from 800,000 a region (MEASURE.md); the game's tests name their own. |
| The factor: 10 (`PRICE_FACTOR`) | P3 | Chosen. The contract said "at most 20"; delivery 1 set 10; the maintainer kept 10 until a second machine is measured, then not below 5 (D9). | As a test, never: the dearest work measured is 3.5 to 4.3 times the ordinary (7.2 to 7.7 for a program of versions 1 to 3). As a planning number, **yes**: it sets what a node may be given. |
| The tick's reserves: what writing back may cost (`w.res`), the most of one item (`itemMax`), a region's floor, `region.res` 20,000, `region.cap` 8,000,000 | P5 | Derived by hand: stated bounds from the largest sizes (`numbers.mjs` FUEL, `game.era` seal). | **Yes.** They are the share: 410,000 (one land), 630,000 (w(b)), 800,000 (guard-raid). |

**Today's numbers in time** (derived by `node blockchain/study/fuel/6-steps.mjs`: fuel times the
time of a unit measured by `2-prices.mjs`; "the price test's dearest" is 3.15 in Node and 3.01 in
Chromium in that run):

| Engine | Ordinary unit | A call of 10,000,000: ordinary / at the price test's dearest / at the factor 10 | A block of 20,000,000 | The game test chain's block of 100,000,000 |
|---|---|---|---|---|
| Node | 13.9 ns | 0.14 / 0.44 / 1.39 s | 0.28 / 0.87 / 2.78 s | 1.39 / 4.37 / 13.9 s |
| Chromium | 14.4 ns | 0.14 / 0.43 / 1.44 s | 0.29 / 0.87 / 2.88 s | 1.44 / 4.33 / 14.4 s |

At the 4.3 the check's cases reach, a block of 20,000,000 is 1.2 s (derived: 20,000,000 times
13.9 ns times 4.3). A second holds 6,900,000 to 7,200,000 units at the factor 10 on the ordinary
unit (derived). So one call at its limit already passes the second at the factor, and the default
block is 2.8 times too large for it. The numbers were each chosen round; P3 was never used to set
them.

## 2. Where today's use of the limit leaves room unused

Measured by `node blockchain/study/fuel/1-waste.mjs` (about 100 s). The game's cases run by region
(`blockchain/game/load.js`, each tick a run of its own), each on the share MEASURE.md found it
needs. "Reserved" is the share. "Counted" is what the run itself says it needed: what it spent
and what it still kept back at its end. "Spent" is the fuel used. Fuel is the same in both
engines, and the check got every fuel count the same. Times are medians over the blocks of the
median of 3 repetitions; between repetitions the one-land case moved 9.00 to 9.53 ms in Node and
9.80 to 10.4 in Chromium, the others under 2 %; the check's run was within 3 %. One land alone is
10 short runs a block and the host's code is still warming for 20 blocks: its times are from
block 21 on.

| Case | Runs a block | A run of one region: reserved / counted (median, worst) / spent (median, worst) | A block: reserved / counted / spent (median, worst) | ms a block, Node / Chromium | ns a unit spent, Node / Chromium |
|---|---|---|---|---|---|
| One land of 10 working | 10 | 410,000 / 152,387, 175,802 / 50,626, 76,462 | 4,100,000 / 1,539,615 / 521,994, 632,860 | 9.11 / 9.90 | 17.3 / 18.8 |
| w(b), 24 lands of 10 | 200 | 630,000 / 246,218, 266,931 / 52,341, 115,058 | 151,200,000 / 56,133,752 / 12,870,997, 15,626,469 | 212.2 / 207.4 | 16.5 / 16.1 |
| guard-raid, a tick a block | 23 | 800,000 / 55,337, 273,530 / 18,967, 245,451 | 18,400,000 / 1,275,066 / 439,742, 907,988 | 9.32 / 8.90 | 21.2 / 20.2 |

The worst run of the joined pair (guard-raid, lands 2 and 7) spent 490,902 for its two regions
on a reservation of 1,600,000.

**The runs that plan each tick are not in that table** (the check's finding; measured by
`node blockchain/study/fuel/7-attacks.mjs --part plan`, about 12 s, Node, one run). Each block
also runs `chain.game plan` 11 times (twice for guard-raid's one tick), each on 10,000,000:

| Case | Plan runs: fuel a block, median (worst) | Against the group runs' fuel | Plan ms / group ms a block |
|---|---|---|---|
| One land of 10 | 114,540 (114,754) | + 22 % | 3.44 / 11.3 |
| w(b) | 166,563 (171,169) | + 1.3 % | 3.62 / 211.7 |
| guard-raid | 22,461 (22,552) | + 5 % | 0.52 / 9.65 |

Who runs the plan, and on what share, is the regions' design. Section 7 counts it as spent, for
each of the four regions.

**The table that adds up** (derived by `6-steps.mjs` from the first table; Node; Chromium is
within 8 %). It counts how many regions like the case a node holds in a second, group runs only.
"By time" is 1,000 ms / (2 times the block's ms). "By the margin" is the fuel a second holds at
the factor 10 on the case's own unit, divided by the fuel the block reserves. Each line divides
the line above, and the last two agree exactly.

| Step | One land of 10 | w(b), its 24 regions together | guard-raid, its 23 groups |
|---|---|---|---|
| By time, doubled for safety | 54.9 | 2.36 | 53.7 |
| (a) the factor 10, where the time test only doubles: divide by 5 | 11.0 | 0.47 | 10.7 |
| (b1) each run kept back what writing back and one item may cost at the most: counted / spent | divide by 2.93: 3.75 | divide by 4.36: 0.11 | divide by 2.90: 3.70 |
| (b2) the share is the floor of a whole tick, above what any run counted: reserved / counted | divide by 2.66: 1.41 | divide by 2.69: 0.04 | divide by 14.4: 0.26 |
| = by the margin | 1.41 (5,768,987 / 4,100,000) | 0.04 (6,066,107 / 151,200,000) | 0.26 (4,720,246 / 18,400,000) |

One small inconsistency the check found: line (b1) divides by the spent fuel of the blocks that
were timed (525,530, from block 21 on), and the first table prints the median from block 2 on
(521,994, which would give 2.95). The difference is 0.7 %.

So for one land the gap between "fits by time" and "fits by the margin" is 39 times: 5 from the
factor, 7.8 from reserving before starting. Own region plus a jury of 3 needs room for 4 and the
margin holds 1.41.

**(c) Prices that overcharge cheap work: not a cause.** The margin above is taken on the case's
own unit. That unit is 1.24 to 1.59 times the ordinary unit (derived: 16.5 to 21.2 ns against
13.3). The game's work is slightly *under*charged, not overcharged. Where its fuel and time go
(measured, Node only, the box counting each kind of work, `1-waste.mjs`; a browser's clock is too
coarse for single calls), w(b) and one land:

| Kind of work | Share of the fuel | Share of the time | ns a unit |
|---|---|---|---|
| Instructions, and the extra fuel of keys looked up in records (25.5 % and 21.3 % of all fuel are that extra) | 54.3 % / 48.0 % | 51.8 % / 47.4 % | 15.6 / 19.4 |
| Store: read | 25.5 % / 34.4 % | 30.9 % / 37.3 % | 19.8 / 21.2 |
| Store: write | 12.1 % / 9.9 % | 7.3 % / 5.8 % | 9.8 / 11.5 |
| Text and sort | 3.6 % / 3.8 % | 2.3 % / 2.3 % | 10.6 / 11.7 |
| The reach filled at the start of every run | 1.9 % / 2.1 % | 0.6 % / 0.8 % | 5.6 / 7.8 |
| Scan, the path search, calls, the input in, the result out | 2.6 % / 1.5 % | 2.8 % / 2.8 % | 16 to 40 |
| The digest of the run and the hand-over of its writes (no fuel of its own: the write's price pays it) | 0 | 4.2 % / 3.6 % | |

Against the case's own unit: writes are overcharged about 1.7 times, the reach 2.5 to 2.9 times,
text 1.5 times; reads are undercharged 1.1 to 1.2 times. They nearly cancel.

**(d) Ten runs a block instead of one** (measured, Node, `1-waste.mjs`: the game as it was before
the regions, commit d35b193, taken out of git and run on the same box, which has not changed; the
check got 2.93 and 3.29 for the fuel, 2.80 and 4.10 for the time):

| Case | Fuel spent a block: before, now | Fuel reserved a block: before, now | ms a block: before, now | By time: before, now | By the margin: before, now |
|---|---|---|---|---|---|
| One land of 10 | 178,195, 521,994 (2.93 times) | 400,000, 4,100,000 (10.3 times) | 3.10, 9.11 (2.94 times) | 161, 54.9 | 14.2, 1.41 |
| w(b) | 3,914,167, 12,870,997 (3.29 times) | 5,000,000, 151,200,000 (30.2 times) | 51.5, 212.2 (4.12 times) | 9.70, 2.36 | 1.52, 0.04 |

The regions made each tick read and write its region again, and made each of the ten runs
reserve a whole tick. The first is the regions' design. The second is the limit's use, and
section 5c removes it.

## 3. How accurate the prices are

Measured by `node blockchain/study/fuel/2-prices.mjs --all` (about 140 s; every case:
`results/prices-today.txt`). For each kind of work: ordinary cases of the game's own sizes
(`lib/kinds.js`: a unit's record of 524 characters and 33 fields, keys of 14 characters, a walk
grid of 96 by 96 cells) and every worst case of the price test. A whole call is timed. Each case
keeps the smallest of 3 rounds of 30 ms. Between runs a case moves by up to 10 %. The ordinary
unit moved from 12.8 to 16.0 ns between processes across the author's and the check's runs (its
fourth sample, the path search, swings between 7 and 22 ns).

| Kind of work | Ordinary cases, ns a unit: Node / Chromium | Its worst case in the price test: ns a unit (times the ordinary): Node / Chromium | Its cheapest case, ns a unit |
|---|---|---|---|
| Arithmetic, comparisons, jumps, loops | 4.6 to 10.0 / 5.1 to 11.0 | 19.9 (1.44) / 22.9 (1.59): large quotients | 2.6 / 3.2 |
| A call of a function of the same program | 7.6 / 7.3 | 6.8 (0.49) / 7.2 (0.50) | 3.4 / 3.8 |
| List operations | 8.6 to 13.5 / 10.7 to 13.7 | 17.2 (1.24) / 15.6 (1.09) | 4.5 / 5.0 |
| Record operations (a key looked up) | 5.4 to 15.8 / 5.9 to 16.1 | **40.6 (2.93) / 43.3 (3.01)**: a key the host keeps as a slice of a wide text | 3.2 / 2.1 |
| Text (join, slice, compare, ==, sort) | 11.1 to 23.5 / 4.8 to 23.2 | 15.7 (1.13) / 20.0 (1.39) in the price test. **Outside it: 3.5 to 4.3** (below) | **0.2 / 0.2**: a slice of 60,000 characters |
| The store: read and scan | 1.8 to 19.7 / 1.8 to 16.8 | 23.7 (1.71) / 23.2 (1.61): a record of 2,000 keys | 0.9 / 1.2: a key that is not there |
| The store: write and delete | 7.7 to 15.9 / 7.1 to 14.5 | **36.9 (2.66) / 40.5 (2.81)**: 1,000 keys of 1,007 characters outside ASCII | 1.1 / 1.2 |
| The path search | 4.2 to 21.4 / 3.9 to 21.5 | **43.7 (3.15) / 41.0 (2.85)**: the goal walled off, every cell expanded | 5.2 / 4.5 |
| The decimals | 7.1 / 7.7 | 11.6 (0.83) / 14.5 (1.00) | 5.1 / 4.4 |
| The box's door: a run's input in, its result out | 15.5 to 21.1 / 14.3 to 20.0 | 17.6 (1.27) / 15.5 (1.08) | 5.2 / 4.2 |
| A call of another program; who called; allowances | 0.3 to 14.2 / 0.4 to 12.8 | 17.5 (1.26) / 17.3 (1.20) | **0.1 / 0.1**: `caller()` |

**The dearest work is not in the price test** (the check's cases; measured by
`node blockchain/study/fuel/7-attacks.mjs --part prices`, about 160 s for both engines and three
boxes, `--engines node` or `--boxes today` for a part; `results/attack-prices.txt`). The price
test's text cases are all of one width. A slice of a text that holds a character above 255,
compared with a one-byte string, goes the host's slow way and pays almost nothing: `compare`
charges a character in 32, `sort` about 0.4 fuel a compare. Times the ordinary unit, Node /
Chromium, this run (the check's run in brackets):

| Case, today's box | Times the ordinary |
|---|---|
| `compare()` of two slices of 13, 20, 31 characters, one of a wide input | 3.53 / 3.55, 3.57 / 3.81, 3.83 / 3.98 (3.61 to 4.13) |
| `compare()` of two slices of two wide inputs, equal | 3.88 / 3.92 (4.09 / 4.05) |
| `sort()` of 4,000 slices of 13, 16, 31 characters of a wide input | **3.75 / 4.31**, 3.45 / 4.07, 2.77 / 3.30 (3.89 / 4.15, 3.65 / 4.03, 2.94 / 3.23) |
| `sort()`, half slices of a wide input, half of a one-byte input | 3.05 / 3.68 (3.23 / 3.60) |
| `==` of such slices | 1.75 / 1.62 |
| A field read `r.f`, the name of 16 characters, a record of 8,000 keys | 2.22 / 2.58 from a one-byte input, 2.74 / 2.91 from a wide input |

So the dearest work a program of version 4 can do, as far as anyone has found, is **3.5 to 4.3
times the ordinary**, not the 2.9 to 3.6 of the first draft. It is still under 10.

**Far too low** (the cases that set the factor): compare and sort of slices of a wide text (3.5
to 4.3); a record key that the host keeps as a slice of a wide text (2.8 to 3.6); a key outside
ASCII written or deleted (2.6 to 3.5); the path search with its goal walled off (2.4 to 3.5); a
field name of 13 characters or more (2.1 to 3.0).

**Far too high** (room thrown away): `signer()` and `caller()` (0.1 to 0.4 ns a unit, 40 to 100
times too dear), a slice or a join of a long string (0.2 to 2 ns), a store access that finds
nothing (0.9 to 1.9 ns), allowances, and calls that carry large or wide values (0.5 to 0.75 times
the ordinary, the check's measurement). None of them is a large part of the game's fuel.

**The order of work changes the time of a unit.** The same arithmetic loop took 7.2 ns a unit in a
fresh engine and 10.0 after every worst case had run in it (16.4 in another run). A list read:
6.4 and 13.5. A node that runs many programs is the second case. The game's instructions cost
15.6 to 19.4 ns a unit, not the 5 to 8 of a small loop alone.

**A run of a few hundred units is the host's cold code.** "A program that fails at once" (108
fuel) took 334 ns a unit the first time and 15 after. No price covers a first run.

**A program of an older version keeps the older prices.** The price test's worst over every
version is 7.67 (Node) and 4.17 (Chromium); the check got 7.19 and 3.76. It is a long literal key
against a key of an input outside Latin-1, at the price of versions 1 to 3. Version 4 repriced it.
A chain of version 4 admits programs of Era 2, 3 and 4 (`CONTRACT.md` "Versions of the box"), so
on it the dearest work is 7.2 to 7.7 times the ordinary. The old versions also keep the lower
fixed price of a key compared (32), so a field name of 13 characters or more there costs about
4.7 times the ordinary (derived by the check from the candidate's figures below, which use that
same 32).

### A candidate price list, its hole, and the hole closed

`blockchain/study/fuel/candidate.mjs`: copies of the box with other prices, applied to every
version of the copy so that the price test's cases and the game's programs run on them as they
are. Nothing in `blockchain/src` is edited. Prices of versions 1 to 4 are frozen: this would be
version 5. What changes (was, would be):

| | Was | Candidate | Why |
|---|---|---|---|
| Every store access | 20 | 10 | a read that finds nothing: 1 to 2 ns a unit |
| `signer()`, `caller()` | 24 + characters / 2 | 2 + characters / 16 | 0.1 to 0.4 ns a unit |
| A value read (an input, a store read, a call's copy) | 4 | 6 | a unit's record read: 17 to 20 ns a unit |
| `join`, a character of the new string | 1 for 4 | 1 for 8 | 0.5 to 2 ns a unit on long strings |
| `slice`, a character | 1 for 8 | 1 for 2 | the string is now made again (below) |
| A cell the path search expands | 6 | 12 | 33 to 44 ns a unit walled off |
| The fixed part of a key compared | 80 | 32 (version 3's) | only safe when no key is a slice: see the hole |
| `fadd`, `fsub` | 5 | 8 | 12 to 26 ns a unit at the worst |
| **Made again** (not a number) | | A string is made again as a string of its own, so that the host never keeps it as a view of another text | A view compares the slow way. That one case set the price of every lookup in version 4. |
| **The key as written** (not a number) | its characters | its length as the result writer writes it (6 for a character outside ASCII) | the digest and the store take it in that form |

There are three copies. They differ only in which strings are made again:

| Copy | Strings made again |
|---|---|
| `cand` (the first draft's) | those made by `slice()`, and those of an input that holds a character above 255 |
| `cand2` | and the names and strings of the program itself (the compiler keeps them as slices of the source) |
| `cand3` | and every string the box reads in: an input, a store read, a call's copy |

**The hole in `cand`** (the check's finding, measured again by `7-attacks.mjs --part prices`).
A field name of 13 characters or more is a slice of the program's source. `cand` lowered the
price of a key compare and did not make those names again. Times the ordinary, Node / Chromium:

| Case | Today | `cand` | `cand2` | `cand3` |
|---|---|---|---|---|
| `r.f`, a name of 16, a record of 8,000 keys from a one-byte input | 2.22 / 2.58 | **4.75 / 5.24** | 3.97 / 3.94 | 1.25 / 1.07 |
| the same, the record from an input with a wide character | 2.74 / 2.91 | 4.00 / 4.07 | 1.23 / 1.06 | 1.25 / 1.09 |
| the same, the record built by the program | 1.78 / 1.88 | 3.95 / 4.05 | 1.14 / 0.96 | 1.23 / 1.02 |
| `r["..."]`, a string literal of 16, 8,000 keys | 2.10 / 2.42 | 4.11 / 4.55 | 3.38 / 3.39 | 1.12 / 1.00 |
| `r.f`, a name of 12 | 0.49 / 0.48 | 0.97 / 0.98 | 0.96 / 0.94 | 1.00 / 1.01 |
| `compare()` of slices of 31 of a wide input | 3.83 / 3.98 | 0.99 / 1.20 | 0.98 / 1.17 | 1.04 / 1.23 |
| `sort()` of 4,000 slices of 13 of a wide input | 3.75 / 4.31 | 1.83 / 1.71 | 1.77 / 1.71 | 1.73 / 1.69 |

`cand2` is not enough: a record read from a one-byte text keeps its keys as slices of that text.
Only `cand3` closes it. (`cand3`: `node blockchain/study/fuel/7-attacks.mjs --part prices --boxes
cand3`, about 55 s, `results/attack-prices-cand3.txt`.)

Measured on the copies (`node blockchain/study/fuel/2-prices.mjs --box cand --all --game`, and
`--box cand3`, about 160 s each; `results/prices-cand.txt`, `prices-cand3.txt`, `game-cand3.txt`):

| | Today | `cand` | `cand3` |
|---|---|---|---|
| The dearest of the price test's cases, times the ordinary: Node / Chromium | 3.15 / 3.01 | 1.79 / 1.52 (the check: 1.68 / 1.67) | 2.08 / 1.72 (one run) |
| The dearest of the check's cases | 3.75 / 4.31 | **4.75 / 5.24** | 1.73 / 1.69 |
| The game's fuel a block: one land / w(b) / guard-raid | 520,538 / 12,870,997 / 439,742 | 452,013 / 11,236,754 / 419,907 (0.87 / 0.87 / 0.95 of today's) | the same as `cand` |
| What the game holds at the end (every unit, node and stock), on the share it needs and on 10,000,000 | | the same in all six runs | the same in all six runs |
| The game's time a block, w(b), Node, on 10,000,000 | 210.6 to 216.0 ms | 240.0 (10 to 14 % slower; the check: 11 to 12 %) | 217.3 (within 2 % of today's, one run) |

On `cand3` the dearest case becomes a read of one value of 65,536 characters (2.08 in Node):
making a long string again takes time that its price does not yet pay. `cand3` is faster than
`cand` on the game because it no longer looks over every text for a wide character first.

**What it is worth, as it stands.** The game's fuel falls 13 %. The dearest work found falls from
4.3 times the ordinary to about 2.1. But `cand3` was built after the check and nobody attacked it:
"at most 2.1" is the author's cases and the check's cases, one run each. The first list also
looked safe on its own cases. The numbers themselves belong to this interpreter: an engine that
makes instructions 11 times faster (the WebAssembly engine, row 13) needs its own list. The
changes that are not numbers do not depend on the engine. One change was tried and taken out:
half the price of filling a reach made its worst case 2.4 to 2.5 times the ordinary.

## 4. The factor on slower machines

There is one machine. Each line is a stand-in and says what it is. Measured by
`node blockchain/study/fuel/3-slow.mjs` (about 9 minutes; `--lines throttle`, `engine`, `node`,
`memory` run a part: 4, 4, 4 and 1 minutes; the full output: `results/slow-today.txt`). In each:
the ordinary unit, the 17 worst cases of today's box that the full run found above 1.5 times the
ordinary (the check's dearer cases of section 3 are not among them), and the one-land case of the
game. One run each; the game's figure moved 52.6 to 71.8 ns between runs of the memory line, the
others by a few per cent. The check ran the throttle and memory lines again and got the same
picture. It could not run the lines without compilers (over 2 minutes each).

| The machine | Ordinary unit, ns | Times slower | The dearest of the 17 cases, times the ordinary | The game's unit, ns (times the ordinary) | Checked |
|---|---|---|---|---|---|
| Chromium as it is (main thread) | 13.6 | 1 | 3.34 | 23.6 (1.74) | 3.38 |
| Chromium, CPU throttle 2 | 26.6 | 1.96 | 3.26 | 47.3 (1.77) | 3.22 |
| Chromium, CPU throttle 4 | 54.1 | 3.98 | 3.18 | 99.1 (1.83) | 3.38 |
| Chromium, CPU throttle 6 | 75.4 | 5.55 | 3.49 | 137.2 (1.82) | 3.32 |
| Chromium, no optimizing compiler | 167.3 | 12.3 | **7.16** | 128.1 (0.77) | not run |
| Chromium, no compiler at all | 379.0 | 27.9 | **6.11** | 286.6 (0.76) | not run |
| Node as it is | 13.3 | 1 | 2.99 | 20.5 (1.54) | |
| Node, no optimizing compiler | 159.7 | 12.0 | **4.73** | 123.8 (0.78) | not run |
| Node, no compiler at all | 272.2 | 20.4 | **4.48** | 244.2 (0.90) | not run |
| Node beside 20 processes that keep 256 MB busy each | 23.7 | 1.77 | 2.79 | 56.6 (**2.39**) | 25.8 ns, 1.96 times slower; 2.92; 71.8 (**2.79**) |

What each stand-in is, and what it shows:

- **The DevTools throttle is not evidence.** It stops the thread for a part of every stretch of
  time. Every kind of work is stretched alike, so the ratio cannot move, and it did not. The line
  checks that the harness works. It says nothing about a slower processor, whose balance of
  compute, cache and memory is different.
- **No compilers** (`--no-opt --no-maglev`, `--jitless`) is the same machine with a weaker engine.
  It changes which work is slow. The dearest case becomes the keys outside ASCII written out: 4.5
  to 7.2 times. Not reproduced by the check.
- **Busy memory is the line that shows something.** A machine whose caches are shared keeps the
  price cases' ratio (2.8 to 2.9). The game does not: its unit goes from 1.5 to 1.6 times the
  ordinary to 2.4 to 2.8 times. In the check's run the ordinary unit slowed 1.96 times and the
  game 3.4 times. The game's work is more bound by memory than the five samples that define
  "ordinary".

**Does the ratio stay the same on a slower machine?** Not known. No line here is a slower
machine. What is known: a weaker engine moves it up to 7.2, and shared memory moves the game's
own unit by 1.6 to 1.7 times against the ordinary. The candidate `cand` held better without
compilers (measured by the author on 18 cases, `3-slow.mjs --box cand --lines engine,node`: 1.91 and 1.32
without the optimizing compiler, 1.62 and 1.28 with none, Chromium and Node); those 18 cases do
not hold the check's cases, and `cand3` was not run there.

**What the factor 10 buys today** (derived: 10 / 4.3 and 10 / 2.1): with today's prices, a machine
2.3 times slower than this desktop at the dearest work found. With prices like `cand3`'s, 4.8
times slower. That is what corrected prices are worth: not a lower factor, but slower machines
admitted under the same factor.

**Proposal: two numbers in place of one.** It survives the check as a form. Its values change.

| Number | What it says | Its test | Value proposed |
|---|---|---|---|
| **The price ratio** | The dearest work of a unit of fuel takes at most this many times the ordinary unit, in an engine with its compilers. | The price test, with the check's cases added to it (`lib/attacks.js`). | **5** (measured 3.5 to 4.3; the first draft's 4 has no margin left). 2.5 only for a list like `cand3`, after it has been attacked. |
| **The slowest machine admitted** | The ordinary unit, and the game's own unit, take at most this many nanoseconds on a node. A node measures it when it starts (the five samples: 0.52 to 0.65 s, the check's measurement) and knows whether it may produce or judge. | A node's own start. | **28 ns** for the ordinary unit: 2 times this desktop's 14 |

Their product is the 10 that was decided (D9). Nothing is loosened. What changes: each number
has something that measures it. When a second machine is measured, the second number is what it
tells. The decision "not below 5" stays as it is; with a price ratio of 5 it could not be passed
anyway.

Three things the measurements add:
- The slowest machine must be measured on the game's own work too, not only on the five samples
  (the busy-memory line).
- An engine without its compilers is 12 to 28 times slower: outside any such number. The contract
  should say that such a browser is not a node.
- The price ratio is of the versions a chain admits for new programs: 7.2 to 7.7 while Era 2 and
  3 are admitted (section 3).

## 5. Better ways to apply the limit

Measured by `node blockchain/study/fuel/4-apply.mjs` (about 50 s; `results/apply.txt`; the check
got every count the same) and by `7-attacks.mjs` where named.

### a. Reserve less: the box's checkpoint

`soft.mjs`: one new built-in in a copy of the box. `commit()` keeps every write the run made so
far, whatever ends the run later. A run that ends out of fuel or memory after a commit ends "cut":
its writes are those up to its last commit, it has no result, and the digest covers them. Only
the outermost program may commit. Price here: 11 fuel.

A program then works in pieces: write what the piece changed and where the work stands, commit,
go on. It keeps back nothing. A piece the fuel cannot pay is undone by the box and done again by
the next run.

**A toy tick** (measured: 64 items, most light, every 16th heavy; the heaviest costs 4,655 fuel
and its stated most is 13,000, as the game's stated bounds are above its real items):

| The share of a run | Today's form (begin an item only when its most fits): runs, fuel | The checkpoint's form: runs, fuel |
|---|---|---|
| 5,000 | never ends: no item may begin | 12, 58,745 |
| 12,000 | never ends | 4, 47,162 |
| 14,000 | 32, 49,859 | 4, 50,445 |
| 20,000 | 5, 44,018 | 3, 48,445 |
| 50,000 | 2, 43,419 | 1, 46,015 |
| 100,000 | 1, 43,222 | 1, 46,015 |

The same state at the end in every row. Every run's digest is the same in Node and Chromium. One
run of the whole tick costs 6.5 % more with a commit an item.

**The roll-back under attack** (the check's probes; `7-attacks.mjs --part soft`, 1 s). No piece
that was undone left a trace: not a store write, not a callee's write, not an allowance consumed.
`fuel()` read before the roll-back is the same on every machine. Two limits to know:

- "Too deep" (more than 200 calls inside one another) after a commit keeps nothing, although it
  is a limit like fuel and memory. A fault keeps nothing either, which is meant.
- A program whose first piece costs more than the share never moves, on any number of runs.

**On the game** (derived, not run: the game's programs were not rewritten. The box counted the
fuel left at every `fuel()` of every run; the work between two readings is taken as a piece, the
writing back is spread over the pieces, 80 fuel a piece is added for the commit and the progress
written):

| Case | Runs traced | Today: the share a region needs (measured) | The checkpoint: the share on which every tick ends in one run | The smallest share on which every tick still ends |
|---|---|---|---|---|
| One land of 10 | 190 | 410,000 | 67,037 | 44,000 (2.0 runs a tick, 1.43 times the fuel) |
| w(b) | 3,493 | 630,000 | 116,059 | 96,000 |
| guard-raid | 9,200 | 800,000 | 245,931 | 240,000 (one piece of 240,000: the raiders' first searches) |

**These three shares are optimistic** (the check). A real piece writes the units it changed each
time, where the derivation spreads the writing back over the pieces. And pieces cut and done
again are not in the "no room kept" figures of section 7.

### b. Carry-over as a service of the box

`resume.mjs`: a copy of the box whose run is given its whole budget (the most it may ever use;
`fuel()` still tells what is left of it) and is run a slice at a time. A slice ends before the
first instruction it cannot pay in full. The machine puts back what that instruction began with,
so it is begun again whole. The program does nothing for it.

**The check broke the first copy, and it is fixed.** The first copy (`resume0`) recorded the path
search's window inside the path instruction, after that instruction's unit was charged. A slice
that ended exactly on that unit kept a stale window, and the run paid for the window twice.
Measured by `node blockchain/study/fuel/7-attacks.mjs --part resume` (about 70 s for both
engines; counts only; `results/attack-resume.txt`): 11 hostile programs, each in one run and in
slices of 1, 2, 3, 5, 7, 13, 64, 257, 1,000 and 4,096.

| Copy | Programs that give the same ending, fuel, result, digest, writes and memory in every slicing | The path program (50,914 fuel and 496,850 of memory in one run) |
|---|---|---|
| `resume0`, Node and Chromium | 9 of 11 | fuel 49,387 to 51,119 in slices of 1 to 7; memory 821,682 to 1,667,410. Both engines give the same wrong answer. |
| `resume` (the window recorded at the start of every instruction), Node and Chromium | **11 of 11** | the same as in one run |

The other programs: `attempt()` of a callee that writes, consumes and fails; calls 200 deep
within and between programs; records, `keys`, `sort`, `join`, `slice`, store reads and writes;
decimals; out of memory; out of fuel; a loop driven by `fuel()`. The lesson stands as a rule:
everything the box keeps outside the registers is recorded at the start of every instruction.
Three such things were missed while building it (the reach not filled, the window not paid, the
window recorded late). A fourth may exist: hostile path grids beyond these were not tried.

**Measured on the game's own group ticks, not changed** (each tick twice: in one run, and in
slices; on the fixed copy, `node blockchain/study/fuel/4-apply.mjs --part b`, 14 s,
`results/apply-b-fixed.txt`; every count is the same as on the first copy):

| Case | Slice | Runs | The same fuel and result as in one run | Suspensions | The two worlds at the end | A suspended run holds: characters, median / worst | Its writes so far, worst |
|---|---|---|---|---|---|---|---|
| One land of 10 | 1,000 | 100 | 100 | 5,323 | equal | 16,268 / 32,192 | 6,449 |
| One land of 10 | 7,000 | 100 | 100 | 726 | equal | 16,337 / 32,042 | 6,312 |
| One land of 10 | 50,000 | 100 | 100 | 75 | equal | 16,824 / 31,898 | 5,686 |
| guard-raid | 5,000 | 2,760 | 2,760 | 9,080 | equal | 10,307 / 40,931 | 15,921 |
| w(b), 3 blocks | 20,000 | 439 | 439 | 1,914 | equal | 53,331 / 263,422 | 132,611 |

In Chromium, one land in slices of 1,000: 100 of 100 the same, the worlds equal. The game's
slices hit the broken case only rarely, so these 3,499 runs were never evidence that the copy was
right in general; the hostile programs are. The machine that can be suspended costs nothing that
could be measured: 9.81 and 9.06 ms a block against 9.98 and 9.39 for today's (Node, two runs
each, in turn; the fixed copy).

What a suspended run is: the machine's registers and return stack, the values they reach (up to
699 lists and records for one land, 63 of them reached by two paths), and its writes so far. For
one land that is 1.2 to 2.4 times the region's own state (13,397 characters). Here it stays in
memory. To hand it to a juror or to a node that joins, it must be a text that every engine writes
the same and that keeps which values are one and the same. **That text was not built.**

### c. A limit that follows the work

`lib/game-run.js schedule`: no change of the box or of the game's programs. **A budget of fuel a
block for each region** (a number of the chain). A group of k regions has k of them. A run begins
only when what the group's regions spent in this block and the run's whole share are within the
budget. It is charged what it spent. A tick the budget cannot end goes on at the next block.

**Measured, one region of one land of 10** (20 blocks; group runs only, the plan runs are not
charged):

| The region's budget a block | A run is charged | Ticks a block it ends | The game's speed |
|---|---|---|---|
| 4,100,000 | its whole share (today's reading) | 10 of 10 | 100 % |
| 1,500,000 | its whole share | 3 | 30 % |
| 1,500,000 | what it spent | 10 | 100 % |
| 1,000,000 | what it spent | 10 | 100 % |
| 800,000 | what it spent | 8 (8 to 9) | 81 % |
| 600,000 | what it spent | 4 | 40 % |
| 450,000 | what it spent | 1 | 11 % |

The smallest budget on which it ends its 10 ticks in every block but the first: **920,000**
(steps of 10,000), against 4,100,000. The check got the same.

**The budget a fuller land needs** (measured by `node blockchain/study/fuel/7-attacks.mjs --part
slow`, 10 s, counts only; the share of each is one on which every tick ends in one run, not the
smallest):

| Land | Share | Fuel spent a block | The smallest budget for 10 ticks in every block |
|---|---|---|---|
| 10 settlers working | 410,000 | 512,412 | 920,000 |
| 12 settlers working (the most a land may own, `UNITS.MAX_PER_LAND`) | 450,000 | 585,659 | **1,030,000** |
| 15 settlers working (more than a land may own; the check's attack) | 500,000 | 698,020 | 1,180,000 |

**When a region goes over its budget, the whole World slows** (the check's finding, measured
again by the same command: land 0 with N settlers, land 13 with 1 settler, two groups, 10 blocks
of 10 ticks):

| Land 0 | Budget a region | The World's ticks | Region 0: its tick, fuel a block | Region 13 (1 settler): its tick, fuel a block |
|---|---|---|---|---|
| 10 settlers | 2,000,000 | 100 | 100, 517,291 | 100, 154,438 |
| 10 settlers | 920,000 | 100 | 100, 517,291 | 100, 154,438 |
| 10 settlers | 600,000 | 40 | 40, 209,657 | **41**, 63,983 |
| 12 settlers | 920,000 | 85 | 85, 508,309 | **86**, 133,304 |
| 15 settlers | 920,000 | 64 | 64, 457,187 | **65**, 101,586 |

Region 13 spends 64,000 of its 600,000 and still runs at 40 %. The cause is in the game as
delivered, not in the budget: the World's plan (`chain.game plan`) gives one tick to every group,
and a group that is done waits until every group has ended that tick. So:

- **The first draft's "the other groups do not see it" is false of what was built.** Every
  player's game time is the slowest region's.
- **One player can slow all the others** by filling his land past what the budget holds. On
  920,000 a land of 12 slows the World to 85 %, at the cost of 2 settlers, and his own game slows
  as much. Units of other lands walking in were not measured.
- **The condition that makes the budget safe:** it holds the worst block of the fullest land the
  World admits. Then no land can go over it by what it owns, and the slow-down is a net that is
  never meant to be reached. 1,030,000 holds 12 settlers working. The worst of a full land is not
  known: building, the market and a fight at 10 ticks a block were not measured.
- **A region that slows alone** needs a clock of its own, and two regions with different clocks
  must agree a tick before they join. That is the regions' design. This study stops here.

**Measured, w(b) on one node, one budget for all 24 regions** (a node running a whole World; not
what a juror checks). Its first 10 ticks are one group of 18 to 22 regions whose share is the cap,
8,000,000:

| The node's budget a block | Charged its whole share: ticks a block, speed | Charged what it spent: ticks a block, speed |
|---|---|---|
| 6,000,000 | stopped: the group's share is above the budget | stopped, the same |
| 9,000,000 | 1, 7 % | 4, 22 % |
| 12,000,000 | 1, 9 % | 4 (3 to 8), 50 % |
| 20,000,000 | 1 (1 to 2), 14 % | 10, 99 % |

**What stays deterministic.** How many ticks the World ends in a block is a function of fuel
counts only. Measured: the schedule on 600,000 run twice in Node and once in Chromium: the same
state, 80 ticks of 200. The check got the same.

**"Slower is not different" holds only under a condition.** The world after 80 ticks at 4 a block
is the world after 80 ticks at 10 a block, key for key but the rule's note of the tick it has
planned (`game/w`). But in this measurement each land's orders are given at fixed ticks of its
game time. On a chain orders arrive at blocks. A slowed World gets them at other ticks, so it is
a different game from there on. It is still the same game on every node.

**What a juror re-runs.** The group's block: the state of its regions when the block began, its
orders, the budget. That is enough only while no group is over its budget. Once one is, whether
region 13 runs tick t + 1 depends on whether every other group ended tick t: the juror needs the
other groups' fuel counts, or a statement of the World's tick that it trusts. With the budget
sized as above this is the rare case, but it must be defined. It is the regions' design.

### d. Limits by time measured on the machine

Tried (`4-apply.mjs --part d`): each block runs one land's ticks until 8 ms have passed on the
machine's own clock.

    Node, first run:   128 ticks in 20 blocks, state 1218b6a37cce
    Node, second run:  125 ticks in 20 blocks, state dc6b33ed7dda
    Chromium:           66 ticks in 20 blocks, state 966b0d487256

The check: 123, 130 and 67 ticks. The same honest machine disagrees with itself. No juror could
ever confirm such a block. Out.

### e. Other things found

- **A node measures itself.** The ordinary unit takes 0.52 to 0.65 s to measure (the check). With
  "the slowest machine admitted" as a number (section 4), a node knows before it joins whether it
  holds.
- **New programs in the newest version only** closes the 7.2 to 7.7 of section 3 at no cost.
- **Charge the block what its rules spent.** The common chain sets 4,000,000 aside for rules
  whether they use it or not. Charged what they spend, orders keep up to 4,000,000 more a block
  (derived: 25 % of their 16,000,000).
- **The reach filled once.** Every run of `chain.region` fills its 53 patterns again: 1,341 fuel
  and 4.2 microseconds a run (section 6), 1.9 to 6.6 % of the game's fuel.

**What real systems of this kind do** (from memory, not checked):
- Ethereum prices each instruction in gas, caps the gas of a block, and has repriced instructions
  by a change of the whole network after underpriced ones were used to slow it. A call out of gas
  is undone and its gas is spent. A call hands on at most 63/64 of the gas left.
- Solana gives a transaction a budget of compute units and has it name the accounts it reads and
  writes before it runs, so that transactions that touch different accounts run side by side.
- The Internet Computer suspends a long execution at a limit of instructions a round and resumes
  it in the next round ("deterministic time slicing"). That is 5b.
- Polkadot measures the weight of each kind of call by benchmarks on a named reference machine
  and fills a block to a part of its time; validators are asked to meet that machine. That is the
  second number of section 4.
- Lockstep strategy games slow the game for everyone when a machine cannot keep up, by a rule the
  players' machines agree on. That is 5c as it was measured: for everyone.

### The comparison

| | Room gained on the game's cases | What a program's author must do | What could go wrong | What changes in the contract |
|---|---|---|---|---|
| **a. Checkpoint** | The share a region needs: 410,000 to 67,037, 630,000 to 116,059, 800,000 to 245,931 (derived, optimistic). With c: one land's budget 920,000 to about 633,000 at best (derived: its worst block; work done twice not counted). | Work in pieces; write what a piece changed and where the work stands; `commit()`. No bound of any piece. | A piece too large for any share never ends. A commit in the wrong place keeps half a change. "Too deep" after a commit keeps nothing. 6.5 % more fuel on the toy. Work cut is paid twice. | A seventh ending ("cut"); a built-in; a new version of the language. |
| **b. Carry-over by the box** | The same as a, without the 6.5 % and without paying twice. A run may be larger than a block. | Nothing. The reserves can be taken out of the programs. | One missed piece of the box's state gives a wrong fuel that every engine agrees on (it happened three times here). The text of a suspended run does not exist; every engine must write the same one; whoever takes a region over must take its suspended run too; an order must not change what a suspended run has read. | A run that spans blocks; the suspended run as part of the state and of its digest; a new version. |
| **c. A budget for each region, charged what is spent, slower when over** | One land: 4,100,000 to 920,000 a block (measured); 1,030,000 for a land of 12. Own region and a jury of 3: section 7. w(b) on one node at a budget of 12,000,000: 9 % to 50 % speed. | Nothing. | **One region over its budget slows the whole World** (measured). The budget must hold the fullest land. A group whose share is above its budget never runs (w(b) on 6,000,000): the budget must hold the largest share, until a or b. | The fuel of a block is charged what runs spend; a region's budget; a tick that does not fit goes on at the next block. No new version. |
| **d. By time** | | | Honest machines disagree. | Out. |

## 6. Calls between programs under the limit

Measured by `node blockchain/study/fuel/5-calls.mjs` (about 20 s; the check's run was within
7 %). The fuel of one call is exact (two runs that make a different number of calls). Its time is
the difference of two loops, the best of 3 rounds of 40 ms: it moves by about 10 %. "By value" is
`door.mjs`: a copy of the box in which a value crosses as a value, every list and record made
anew (the callee cannot change what its caller holds, as today), with no canonical text. Node /
Chromium:

| The call | Fuel today | Time today, microseconds | By value, microseconds | The fuel that time is worth at the ordinary unit |
|---|---|---|---|---|
| The smallest: an integer in, an integer back | 141 | 1.03 / 0.81 | 0.60 / 0.45 | 43 / 34 |
| A group's input in (61 characters), an integer back | 265 | 2.88 / 2.43 | 0.74 / 0.57 | 52 / 43 |
| The same, the callee declaring `chain.region`'s reach (53 patterns) | 1,606 | 7.05 / 6.04 | 4.90 / 4.22 | 349 / 323 |
| A unit in (524 characters), an integer back | 1,280 | 16.5 / 16.1 | 1.41 / 1.16 | 101 / 88 |
| A unit in, the unit back | 2,418 | 31.9 / 29.8 | 2.02 / 1.75 | 144 / 134 |
| 10 units in and back (5,251 characters) | 23,088 | 326.5 / 296.3 | 14.4 / 13.4 | 1,028 / 1,026 |
| 100 units in and back (52,501 characters) | 229,638 | 2,566 / 2,925 | 177 / 148 | 12,644 / 11,310 |
| A chain of 200 programs, each calling the next: one call of it | 140 | 1.87 / 1.45 | 1.39 / 0.99 | 99 / 76 |

The same work as a function of the caller's own program: 4 to 5 fuel, 0.02 to 0.03 microseconds.

- **Today's price of a call is right for today's work**: 11 to 14 ns a unit for calls that carry
  values, the ordinary unit. Calls with large or wide values are overcharged (0.5 to 0.75 times
  the ordinary; the check, and here 0.54 to 0.77 in Node:
  `7-attacks.mjs --part prices --engines node --boxes today --sets calls`, 15 s).
- **The parts.** The door's fixed price is 120 and the name. The copy of a value is priced as a
  result written and an input read. The declared reach is filled at every call: 1,341 fuel and
  4.2 microseconds for 53 patterns. The depth costs nothing by itself.
- **What is real work and what is the limit's.** The name looked up, the check that the program
  is not already running, the reach filled and two frames are the isolation of programs: 0.6
  microseconds, real work. The canonical text is 42 % of the smallest call and 94 % of a unit
  there and back. The text is written once and read twice: once only to count it before anything
  is kept, which is the memory limit's bookkeeping. That pass was not timed apart. The fuel
  counting itself is a subtraction a charge: not measurable.
- **Without the text** a value's crossing is worth 16 to 22 times less fuel: a unit there and back
  134 to 144 where it costs 2,418. A price that fits what was measured: about 40 a call, 2 a value,
  1 for 8 characters, and the reach as now.

**The game's calls today** (measured, the rule's one run on one chain, a share of 10,000,000):

| Case | Ticks a block the run ends | Fuel of the run: median, worst | Of it the calls themselves | Calls a block | Memory of the run, worst (limit 33,554,432) |
|---|---|---|---|---|---|
| One land of 10 | 10 | 580,408, 692,183 | 18,461 (3.10 %) | 10 | 4,941,484 |
| w(b), its first 8 blocks | 1 | 1,579,261, 1,747,052 | 6,146 (0.38 %) | 2 | 10,197,936 |

**Is any limit on calls binding on the game today?**
- Depth: no. The game calls 1 deep of 200.
- Count: there is none but fuel.
- Size of values: no. The largest value kept is 7,496 characters of 65,536; a call's input and
  result are under 1,000 of 1,048,576.
- **The fuel of one call: yes.** A rule's share cannot pass 10,000,000, so a group's share is
  capped at 8,000,000, and the rule begins a group only when all of it is left. w(b)'s first group
  spends 1,600,000 and the run ends there: 1 tick a block. It is the reservation that binds, not
  the call.
- Memory: close. A run's memory is its calls' together and is never given back: 10,197,936 for two
  calls of w(b)'s large group, of the game's own 14,000,000 for a run.

## 7. Recommendation: the best use of the limit that can be built now

In order. "Own region and a jury of 3" is four regions of one land on one node. The second holds
5,768,987 (Node) and 5,308,384 (Chromium) units at the factor 10 on the one-land case's own unit;
6,066,107 and 6,205,881 on w(b)'s (derived, `6-steps.mjs`). Every figure below is derived from
measured numbers, and the arithmetic is shown. Each region is counted with its plan runs (114,540
a block, worst 114,754; section 2). `6-steps.mjs` and `results/steps.txt` still print the first
draft's figures, without the plan runs.

| Step | Own region and a jury of 3: fuel a second that must fit | Of the second at the factor 10, Node / Chromium (at 5: half) | w(b) on one node: the game's speed at 10 / at 5 |
|---|---|---|---|
| 0. Today | 16,858,160 = 4 × (4,100,000 + 114,540) | 292 % / 318 % | stopped / 9 % (measured on 6,000,000 and 12,000,000) |
| **1. Count what is spent.** A budget a block for each region; a run begins when its whole share still fits and is charged what it spent. Land of 10. | 4,138,160 = 4 × (920,000 + 114,540) | **72 % / 78 %** | stopped / 50 % (measured; its first ticks need 8,000,000 of room) |
| 1, with the budget that holds a land of 12 | 4,578,160 = 4 × (1,030,000 + 114,540) | **79 % / 86 %** | the same |
| **2. The factor as two numbers**, the check's cases in the price test, new programs in the newest version only. | the same | the same today | the same |
| **3. No room kept: carry-over by the box or the checkpoint**, and values that cross a call without the text. In the next version of the language. | 2,990,456 = 4 × (632,860 + 114,754), at best | **52 % / 56 %**, at best | 38 % / 77 %, at best (6,066,107 / (15,626,469 + 171,169)) |
| **4. The corrected prices** (`cand3`'s), in that same version. | 2,582,464 = 4 × (530,862 + 114,754), at best | **45 % / 49 %**, at best | 46 % / 91 %, at best (6,066,107 / (13,152,380 + 171,169)) |
| (The regions' design, not this study: one run a block of 10 ticks when nothing reaches the region.) | 807,080 | 14 % / 15 % | 100 % / 100 % |

Notes on the table:
- Step 1 is where almost all of the room is: 4.1 times (16,858,160 / 4,138,160). It needs no new
  version of the language and no change of the game's programs. The check reproduced its 920,000.
- The plan runs of a land of 12 were not measured; the land of 10's are used. Whether the budget
  of 920,000 still holds when the plan runs are charged to it was not measured: the table adds
  them on top.
- "At best" in steps 3 and 4: the worst block's spending with nothing kept back and nothing done
  twice. The check calls the derivation optimistic (section 5a). Step 4 takes the plan runs at
  today's prices.
- Step 1 is safe only with its condition: **the budget holds the fullest land the World admits**
  (section 5c). Otherwise one land slows every land.
- Step 3: carry-over (5b) asks nothing of the programs, which is what the maintainer asked for.
  The checkpoint asks the game to be rewritten in pieces. Carry-over needs the text of a
  suspended run and binds every later engine. Question 5 below.

w(b), 24 regions on one node, does not fit the second at the factor 10 under any use of the limit
while each tick is a run of its own: it spends 12,870,997 a block and the second holds 6,070,000.
It comes near at the factor 5 with steps 1, 3 and 4 (91 % speed at best), or fits at 10 with one
run a block.

**The test that would prove each step:**

| Step | Test |
|---|---|
| 1 | The schedule of 5c as a test of the game: 10 ticks a block on the budget for a full land; fewer on a smaller one; the same state in Node and Chromium (all three ran here and in the check). And the check's attack as a test: a land filled to the most it may own stays at 10 ticks a block on the chain's budget. |
| 2 | The price test with the cases of `lib/attacks.js`, against the price ratio; a node's start against the slowest machine; a chain that refuses a new program of an older version. |
| 3 | Carry-over: the 11 hostile programs of `lib/attack-resume.js` and the game's ticks, in slices of every size, as vectors; more hostile path grids. Checkpoint: the toy of 5a as vectors; the game's tick rewritten in pieces gives the game's results on a small share. A call's fuel by value. |
| 4 | The price test, with the check's cases, on the new list; a new attack on it by someone who did not write it; the changes that are not numbers as vectors. |

## 8. The decisions that are the maintainer's

Each as a question. The first option is the one this study recommends.

1. **What is counted against a second?** (This sets a budget a block for each region. D8 says
   "no limits on what fits inside a land": the budget is such a limit unless it holds a full
   land.)
   - (a) What the runs spend, with a budget a block for each region that holds the fullest land
     the World admits, and room for one share. Cost: one rule to build in the regions' block and
     one line in the chain; the worst block of a full land must be measured first (1,030,000 for
     12 settlers working; building, market and fights not measured). Own region and a jury of 3
     takes 79 to 86 % of the second.
   - (b) The same, with the budget of a land of 10 (920,000). Cost: 72 to 78 %, but a land of 12
     slows every land to 85 % (measured).
   - (c) Every run's whole share, as now. Cost: nothing to build. Own region and a jury of 3 does
     not fit (292 to 318 %).

2. **When a region's work still does not fit its budget, what happens?**
   - (a) The World's game time runs slower until it fits, by fuel alone, as the game's plan does
     today. Cost: every player sees slow motion, not only that region's; with question 1 (a) it
     should never be reached by what a land owns. A juror then needs the World's tick, not only
     the group's block.
   - (b) That region alone runs slower. Cost: a clock for each region and a rule for regions that
     join with different clocks: the regions' design, not built, not measured.
   - (c) Orders that would add work wait, as the ceiling does today. Cost: a refusal the player
     sees; work that is already there can still be too much.

3. **The factor: one number or two?**
   - (a) Two: the price ratio 5 and the slowest machine admitted at 28 ns for the ordinary unit
     (2 times this desktop), product 10 as decided (D9). Cost: a node's start measures itself; a
     machine more than 2 times slower than this desktop cannot produce or judge; the price test
     gains the check's cases.
   - (b) One number, 10, as now. Cost: no test tells a slow machine from a wrong price, and a
     second machine's measurement has nothing to set. The room for a slower machine is the same
     2.3 times, unsaid.
   - (c) Lower the factor now. Cost: against D9; one machine measured; the dearest work found is
     already 4.3.

4. **May a new program on the World's chain be written in an older version of the language?**
   - (a) No: the newest only; programs already in force keep theirs. Cost: none found.
   - (b) Yes, as now. Cost: the dearest work is 7.2 to 7.7 times the ordinary, so the price ratio
     is 8 and nothing is left for a slower machine.

5. **How does a run that does not fit go on?**
   - (a) Carry-over by the box, designed together with the WebAssembly engine, since both fix
     what a machine's state is. Until then programs keep their reserves. Cost: the text of a
     suspended run to design and attack; every later engine must write the same text; 16,000 to
     32,000 characters more to hand over for a land in the middle of a tick; the check already
     broke one copy. Gain: programs never see the limit, a run may be larger than a block, and at
     best 1.4 times the room of step 1.
   - (b) The checkpoint now (`commit()`, in the next version). Cost: the game's tick is rewritten
     in pieces; 6.5 % more fuel measured on a toy; a first piece above the share never moves; the
     gain on the game is derived only.
   - (c) Neither: programs keep their reserves. Cost: the 1.4 times, and a share below a region's
     floor stays refused.

   (The first draft recommended the checkpoint first. The check showed its gain on the game is
   the least certain figure here, and the maintainer asked for the least limit on programs.)

6. **What ties the fuel of a block to the second?**
   - (a) A rule in the contract: a block's fuel times the ordinary unit times the factor is at
     most the block's time; the call's limit follows from it or a call may span blocks (question
     5 a). Cost: today's 20,000,000 becomes about 7,000,000 on this machine at the factor 10,
     below one call's limit.
   - (b) Keep 20,000,000 and say that a full block of the dearest work takes up to 2.8 s. Cost:
     P3 is given up for the common chain; what a late block does must be defined.
   - (c) Leave it open until "who orders the blocks" is settled. Cost: the numbers stay as they
     were chosen.

7. **When are the corrected prices taken?**
   - (a) In the version of the language that the WebAssembly engine brings: every string made
     again, the key as written, values across a call without text, and numbers measured on that
     engine and attacked by someone who did not write them. Cost: the 13 % and the lower ratio
     wait.
   - (b) Now, as version 5 on the interpreter, from `cand3`. Cost: a version, its vectors, the
     game's programs moved to it; a new attack first; the numbers measured again when the engine
     changes.
   - (c) Never. Cost: the price ratio stays near 4.3.

## 9. What changes in CONTRACT.md, named

Nothing is changed by this study. If the steps are taken:

| Step | Section of `blockchain/CONTRACT.md` | What is added or changed |
|---|---|---|
| 1 | "The chain", rules that run by themselves | Each rule runs within its share; the block is charged what the rules spent, not the whole 4,000,000. |
| 1 | "The World in regions", a region's block | A region's budget a block; a run begins when its whole share fits and is charged what it spent; a tick that does not fit goes on at the next block; the budget holds the fullest land admitted; what a juror needs when the World's tick slows. |
| 1 | The numbers of `fuelShape` (`src/rules.js`) and "The chain" | A region's budget as a number of the chain. |
| 2 | "Fuel" (in "The box") | The factor as two numbers: the price ratio and the slowest machine admitted; the price test's cases. |
| 2 | "Versions of the box" | Which versions a new program may be written in. |
| 2 | "The World in regions", the margin; browsers | The slowest machine as a rule a node checks at its start; an engine without its compilers is not a node. |
| 3 | "The box", how a run ends | Carry-over: a run that spans blocks; the suspended run as part of the state and of its digest. Or the checkpoint: a seventh ending ("cut"), `commit()`. |
| 3 | "What the language gains", "Versions of the box" | Version 5; the copy of a call without the text. |
| 4 | "Fuel"; "Versions of the box" | The new price list; every string made again; the key as written. |
| question 6 | "The chain" | The rule that ties a block's fuel to its time. |

D9 (the factor stays 10, then not below 5) is kept: the two numbers multiply to 10. D8 ("no
limits on what fits inside a land") is kept only with question 1 (a). D1 and D2 (own region and a
jury of 3, every block) are used as decided. Question 4 changes "a chain admits Era 2, 3, 4" for
new programs, and asks it openly.

## 10. Claims the checker refuted or limited

The check is `CHECK.md`. Its probes are kept here as `7-attacks.mjs` so that each runs again.
Every fuel count of the first draft came out the same in the check. These claims did not:

**Refuted**

1. **"A slowed group's game time runs slower; the other groups do not see it" (5c).** False of
   what was built. A land of 1 settler, spending 64,000 of a budget of 600,000, ended 41 ticks in
   10 blocks against 40 for the slow land. The World's plan gives every group the same tick. A
   land of 15 settlers slowed every land to 64 % on 920,000. Measured again here: the same, and a
   land of 12, the most a land may own, slows every land to 85 %. *What changed:* the budget is
   now recommended only at a size that holds the fullest land (1,030,000 measured for 12 working);
   "slower" is described as slowing the World; a region slowing alone is left to the regions'
   design; a juror is said to need the World's tick.
2. **"The candidate list brings the dearest work to 1.5 to 2.0 times the ordinary" (3).** False.
   On it a field read with a name of 13 characters or more cost 4.65 to 5.23 times the ordinary,
   with no wide character anywhere (here: 4.56 to 5.24). The price test's own cases miss it.
   *What changed:* the claim is withdrawn for `cand`. A third copy, `cand3`, makes every string
   the box takes in again: the check's cases are at most 1.73 on it and the price test's at most
   2.08. It has not been attacked, and the report says so. The price ratio of 2.5 for the
   candidate is withdrawn until it has.
3. **"Today's dearest work is 2.9 to 3.6 times the ordinary; text at most 1.13 / 1.39" (3).**
   False as an upper bound. `compare()` of slices of a wide input: 3.61 to 4.13. `sort()` of such
   slices: 2.94 to 4.15 (here: up to 4.31). *What changed:* the dearest work is given as 3.5 to
   4.3; the proposed price ratio is 5, not 4; the slowest machine admitted is 2 times this
   desktop, not 2.5.
4. **"Carry-over by the box gives the same fuel, result and state" (5b).** True of the game's
   runs, false in general. A program that calls `path()` got another fuel (49,387 to 51,119
   against 50,914), result and memory when a slice ended on the path instruction's own unit, the
   same wrong answer in Node and Chromium. *What changed:* `resume.mjs` now records the window at
   the start of every instruction; 11 of 11 hostile programs match in both engines; the first copy
   is kept as `resume0`. The 3,499 game runs are no longer offered as evidence that it is right in
   general.

**Limited**

5. **"920,000 a region; own region plus a jury of 3 takes 64 % / 69 %."** Reproduced exactly, but
   the plan runs were left out: 114,540 more fuel a block for one land (+ 22 %) and 3.3 ms.
   *What changed:* section 7 counts them: 72 % / 78 %, and 79 % / 86 % with the budget for a land
   of 12.
6. **"Slower is not different."** Reproduced, but only because orders are given at fixed ticks of
   game time. On a chain they arrive at blocks. *What changed:* 5c states the condition.
7. **The checkpoint's shares for the game (67,037 / 116,059 / 245,931).** Derived, and optimistic:
   the writing back is spread over the pieces, and pieces done twice are left out of the "no room
   kept" figure. *What changed:* steps 3 and 4 say "at best"; the checkpoint is no longer the
   first option of question 5.
8. **The checkpoint itself.** No undone piece left a trace. But "too deep" after a commit keeps
   nothing, and a first piece above the share never moves. *What changed:* both are in 5a.
9. **"Throttle 2, 4 and 6 left the ratio at 3.2 to 3.5."** Reproduced (3.22 to 3.38), and it says
   nothing: the throttle stretches all work alike. *What changed:* it is out of the opening lines
   and called a check of the harness. The busy-memory line is the one that shows something.
10. **The price ratio of 4.** No margin left after point 3. *What changed:* 5.
11. **"The table multiplies out exactly."** It does (39 = 5 × 2.93 × 2.66), with one figure taken
    from another window of blocks: 525,530 in the division, 521,994 printed (0.7 %). *What
    changed:* section 2 says so.
12. **Settled decisions.** No recommendation changed one silently, but a budget for each region
    is a new limit on a land's work against D8. *What changed:* question 1 names D8.

**Held:** prices do not overcharge the game (16.0 to 20.8 ns); old versions keep old prices (7.19
and 3.76); the candidate's game fuel (0.87, 0.95) with the same end state; the speeds on 800,000
and 600,000 (81 % and 40 %); w(b) on one node; a time limit gives three states; the costs of
calls; ten runs a block against one; a block of 20,000,000 is 2.8 s at the factor 10; a node
measures itself in 0.52 to 0.65 s; the checkpoint's toy; the arithmetic of every table.

## 11. Not measured

- **A second machine.** No phone, no slower processor, no other operating system. Every figure of
  section 4 is a stand-in on one desktop, and none of them is a slower machine.
- **The lines without compilers, by anyone but the author.** They take about 4 minutes each, over
  the 2 minutes asked of a command; the check did not run them.
- **`cand3` under attack.** It was built after the check. Its lines without compilers were not
  run either.
- **The worst block of a full land.** 12 settlers gathering is measured. Building, the market, a
  fight at 10 ticks a block, units of other lands walking in, lands of 30: not.
- **The budget with the plan runs charged to it.** Section 7 adds them on top of 920,000 and
  1,030,000. The plan runs of a land of 12, and on the candidate's prices: not measured.
- **A region with a clock of its own.** That is the regions' design.
- **A slowed World with orders arriving at blocks.**
- **The game rewritten for the checkpoint.** Its figures in 5a are derived from the fuel left at
  each `fuel()`.
- **The text of a suspended run** (5b): its size was counted, not its writing, its reading, or a
  juror taking it over.
- **Hostile path grids** beyond the price test's walled-off cases and the one path program of the
  carry-over attack.
- **The time of each kind of work in Chromium**: its clock is too coarse for single calls. The
  split of section 2 is Node only. The time of key lookups apart from instructions: in no engine.
- **The count-first pass of a copy** (section 6) apart from the rest of the text.
- **The share a region needs on the candidate prices**: the search was not run. Its worst run
  counted 161,988 against 168,030 today, so about the same (derived).
- **The pool with real jurors**: one process ran every region. No network, no late juror.
- **Prices on the WebAssembly engine.**

## How to run it again

From the repository root. Each writes nothing outside `blockchain/study/fuel/` (`gen/` holds the
copies of the box, made again when needed; it is ignored by git). One at a time: they time things.

| Command | Section | About |
|---|---|---|
| `node blockchain/study/fuel/1-waste.mjs --out blockchain/study/fuel/results/waste.json` | 2 | 100 s |
| `node blockchain/study/fuel/2-prices.mjs --all --out blockchain/study/fuel/results/prices-today.json` | 3 | 140 s |
| `node blockchain/study/fuel/2-prices.mjs --box cand --all --game --out blockchain/study/fuel/results/prices-cand.json` (and `--box cand3`) | 3 | 160 s; `--engines none --game` for the game alone, 15 s |
| `node blockchain/study/fuel/3-slow.mjs --out blockchain/study/fuel/results/slow-today.json` | 4 | 9 minutes; `--lines throttle` (4), `engine` (4), `node` (4), `memory` (1) for a part |
| `node blockchain/study/fuel/3-slow.mjs --box cand --lines engine,node --out blockchain/study/fuel/results/slow-cand.json` | 4 | 9 minutes |
| `node blockchain/study/fuel/4-apply.mjs --out blockchain/study/fuel/results/apply.json` | 5 | 50 s; `--part a`, `b`, `c`, `d` for a part |
| `node blockchain/study/fuel/5-calls.mjs --out blockchain/study/fuel/results/calls.json` | 6 | 20 s |
| `node blockchain/study/fuel/6-steps.mjs` | 1, 2 (derived, from `results/`; its step table is the first draft's, without the plan runs) | 1 s |
| `node blockchain/study/fuel/7-attacks.mjs --part prices` | 3, 10 | 160 s; `--engines node`, `--boxes today,cand`, `--sets names,text,calls` for a part (55 s an engine pair and box) |
| `node blockchain/study/fuel/7-attacks.mjs --part resume` | 5b, 10 | 70 s; `--engines node` 35 s |
| `node blockchain/study/fuel/7-attacks.mjs --part slow` | 5c, 10 | 10 s; `--big 10,12,15` |
| `node blockchain/study/fuel/7-attacks.mjs --part plan` | 2, 7 | 12 s |
| `node blockchain/study/fuel/7-attacks.mjs --part soft` | 5a | 1 s |

`results/*.txt` is what each printed in the run this report quotes (`attack-*.txt`,
`apply-b-fixed.txt`, `prices-cand3.txt` and `game-cand3.txt` are from after the check;
`apply.txt`'s part b is the first copy's, with the same counts). Three commands are over the two
minutes asked: the two of `3-slow.mjs` (the box is 12 to 28 times slower without compilers and
each case still runs its rounds) and the full `7-attacks.mjs --part prices` (three boxes in two
engines); each has a shorter part.

The files: `lib/make-box.mjs` (the copies of the box and what each changes), `candidate.mjs`
(the price lists `cand`, `cand2`, `cand3`), `soft.mjs` (the checkpoint), `resume.mjs` (carry-over:
`resume` and the first copy `resume0`), `door.mjs` (a call by value), `lib/game-run.js` (the
game's cases, the schedule of 5c), `lib/game-cases.mjs`, `lib/before.mjs` (the game before the
regions, out of git), `lib/bench.js`, `lib/kinds.js`, `lib/calls.js`, `lib/toy.js`,
`lib/browser.mjs`, `lib/attacks.js` and `lib/attack-resume.js` (the check's cases), `CHECK.md`
(the independent check).
