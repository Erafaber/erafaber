# The measurement: does today's interpreter hold the game?

**For the maintainer, in plain words.** Two tests are used below. "By the time measured": a block's measured time,
doubled for safety, fits in the time a block has. "By the margin": the chain's price test (`prices.js`) allows work up
to 10 times slower than ordinary, so the share a rule needs must fit even at 10 times the measured time of a unit of
fuel.
- **Is the WebAssembly engine (row 8) needed for the game as measured so far?** By the time measured, no: with
  movement, combat, gathering, hauling, needs and crafting, 24 lands of 3 or of 10 settlers fit one block a second of
  10 ticks in all three engines (Node, Chromium, Firefox). By the margin, yes for lands of 10 settlers, in every engine,
  and in Firefox even for lands of 3. A land holds at most 12 units, so lands of 10 are today's game.
- **Can row 9 (the game on the chain) start without it?** Only with lands of a few settlers, and only within the margin
  in Node and Chromium: one block a second of 10 ticks with lands of 3 needs a share of 3,000,000 fuel for the game's
  rule. Lands of 10 need 8,500,000, which is more than the margin allows in any engine. A genesis that gives a rule a share S must
  also give the rules at least 8 S (`ruleFuel`) and a block at least 8 S + 16,000,000 (`blockFuel`): 24,000,000 and
  40,000,000 for lands of 3 (today's block is 20,000,000), 68,000,000 and 84,000,000 for lands of 10. A full block of
  40,000,000 takes about 0.6 s of ordinary work in Node and Chromium and 2.6 s in Firefox (derived: fuel times the
  measured time of a unit); today's 20,000,000 about 0.3 s and 1.3 s.
- **What would change the answer:** a tighter count. A run stops at its own count of its work, about 2 to 2.5 times the
  fuel it really spends; a count close to the spending would bring the share lands of 10 need near 4,000,000, within
  the margin in Node and Chromium (not measured). A tick a block (10 blocks a second) does not fit by the margin in any
  engine: the game's results need a share of 1,000,000, and the margin allows 599,000 (271,000 in Firefox).
- **Not measured yet:** building and the market (the third part of delivery 7), recruits, wanderers, more than 12 units
  a land. They only add work. The detail is below.

## By region (delivery chain-game-regions, 2026-12-17)

The game's state by region (README.md "Regions"), one node running every region: each tick planned (`chain.game
plan`), then each group's tick a run of its own on k shares of a region. `npm run chain:measure-regions` (Node v26.13.1
and Chromium 159, one machine, load about 1); fuel, bytes and digests are the same in both engines. The working worlds of
the sections below at 10 ticks a block, 20 blocks (the first block, where every settler is ordered, is left out of the
medians); w(b) cut to land 0 as the scale study's region; guard-raid a tick a block. The tables of the sections below are
of before the regions (one run of the World a block) and were not run again: `measure.mjs --quick` runs on the new
programs (3.6 s); its full run in Node did not end within 590 s (each tick is now 24 runs and more; it took 240 s
before the regions), so it was not made (since 2026-12-22 it ends, in 7 min 41 s: NOTES.md "The measurements, faster";
the tables below are still the old ones). Measured again after the review's fixes (a copied window's price, copies
shared and cut to a frame, a group's share and memory fixed numbers), the same day; the numbers of the first
measurement in brackets where they changed.

| | before (one World, Era version 4) | by region | the scale study |
|---|---|---|---|
| a region of one land of 10 working, 10 ticks a block: fuel of a block, median / worst | 185,472 / 240,959 | **520,548 / 632,177** (10 runs; [520,011 / 631,596]) | 162,369 / 205,689 |
| the same: the share it needs | 400,000 a block | **410,000 a run of a tick** (a block: 10 runs) | 570,000 |
| w(a), 24 lands of 3 working, as 24 regions: fuel of a block, median / worst | (one run) | 5,999,814 / 6,333,507 | |
| w(a): the share a region needs | 2,000,000 the World a block | **400,000** a region a tick | |
| w(b), 24 lands of 10 working, as 24 regions: fuel of a block, median / worst | 3,933,024 / 4,604,237 | **12,870,997 / 15,626,469** | 3,453,883 / 3,909,584 (24 lands, one run) |
| w(b): the share a region needs | 5,000,000 the World a block | **630,000** a region a tick | |
| w(b): the largest group | the World | 22 regions (the first block: 240 settlers ordered at once, their searches' windows) | |
| the worst tick of a joined pair | | **490,902** (guard-raid, land 2 + land 7: the raiders' first searches across both frames, on copied grids); 230,116 (w(b), lands 22 + 23) | 83,266 (guard-raid, the checker) |
| the region's share on which guard-raid gives the game's results (replayed by region against the game's fixture) | 410,000 and 500,000 the World a block give them | **800,000** (a pair: 1,600,000; [1,600,000] before copies were priced as measured and shared); 500,000 to 700,000: 36 of 1,468 unit-snaps differ from tick 60, the kills too (a copy not paid, the search cut to a frame) | |
| a region's state, one land of 10 | 99,290 (13,680 deflated), of it its own 12,099, the World's walk grid 73,729 | **13,397** (2,809 deflated): its own 10,780, its frame's walk grid 95 keys, 2,617 | 12,099 its own |
| the same, guard-raid's land 7 (3 units, a wall) | | 5,822 (1,353 deflated) | |
| what a block reads for that region (10 runs) | 44 keys, 18,735 / 20,230 (the study) | **240 keys, 119,610 / 124,370** | 18,735 |
| what it writes | 5 keys, 9,509 | **122 keys, 56,073 / 57,240** | 9,509 |
| the time to take the region's state in and hash it (a store of its pairs, its digest), the juror's start | 40.7 ms Node, 28.6 Chromium (the study: 3,136 keys, the World's grid in it) | **2.87 ms Node, 2.50 Chromium** (153 keys) | |
| a block of the region, ms median / worst | | 14.7 / 25.3 Node, 22.5 / 36.0 Chromium | 3.25 Node, 4.10 Chromium |
| the memory of a run, worst | | 1,174,427 (one land); 7,248,328 (w(b), a group of 22) | |

**Where it is worse, and why.** A region of one land costs 2.8 times its fuel of before a block and 3.2 times the
study's: each tick is a run of its own (in the study and before, one run a block of 10 ticks), so a block reads the
region's numbers (`game/tn`, about 5,000 fuel), its frame, progress and summary, every unit (a key each), and writes back
every unit (its needs change every tick), its progress and summary ten times, not once; a unit's needs worked out for the
joining add their part. So a block reads 6.4 times and writes 5.9 times the bytes the study measured. What a juror is
handed is smaller than anything before: 13,397 characters, 0.14 of the study's prototype, taken in and hashed in 3 ms
instead of 30 to 40. The share a region needs (410,000 a tick) is above what a run of a block needed (400,000), since a
run keeps room for one item, which does not shrink with ten runs; the floors (setup's) are 128,226 to 452,226 a region
(README.md "The fuel of a run"). The joined pair's worst tick (490,902) is 5.9 times the checker's: the raiders' first
searches have windows across two frames and run on a grid copied row by row from them. Those copies are why guard-raid
needs 800,000 a region (twice the share the one World's run needed for the whole World) to give the game's results:
410,000, the share every tick ends on, is not the share the results hold on, and the chain's default 500,000 is below it.
On one chain (the rule's one run) a group is begun only when the fuel left holds its whole share (at most
`num.region.cap`, 8,000,000) and the memory left its stated bound and `num.region.grid`: a block of the test chain's
10,000,000 holds 3 ticks of the working day as one group (about 9 before the fix), and on a region's share of 10,000,000
few groups of the World a block, so the chain's tests run on 500,000 or 800,000 a region.
What would buy back most: the needs computed when read (row 10: an idle unit not written every tick), a region running
its ticks of a block in one run when nothing reaches it (not built), and the WebAssembly engine (row 13).

## Era version 4: measured again (delivery chain-era-v4, 2026-12-17)

The bullets above and the sections below are the measurement of delivery chain-game-work (Era version 3, three
engines). Since then the tick reads the fuel it has left (`fuel()`) instead of counting its work by stated bounds, and
the game's doubles are the box's decimals (`fcmp`, `fadd`, `fsub`); Firefox is no longer measured (the World on the
chain supports the Chromium family only: `blockchain/study/scale/DECISIONS.md` D10). Version 4 also prices a key
looked up in a record otherwise: a larger fixed part for each key compared (`lookupPad` 80, not 32) and a key's
characters past 32 four times (`prices.js` PRICES_V4). The fix pass of the delivery found that a short key the host keeps
as a slice of a two-byte string, in a record of many keys sharing its prefix, cost 5.3 to 6.0 times the ordinary unit at
version 3's price whatever its length (every compare goes the host's slow way); the long-key price alone did not cover
it. The fixed part makes every lookup of version 4 dearer, and the game's fuel rose with it (the column "first
measured" is the delivery's first run, before the fix pass). One full run (`npm run chain:measure`, Node v26.13.1, then
Chromium 159, one machine, nothing else running); fuel is the same in both engines.

| | before (Era version 3) | first measured (version 4, lookupPad 32) | now (version 4) | the scale study said |
|---|---|---|---|---|
| w(a), 24 lands of 3 working, 10 ticks a block: the share every block needs to end its ticks | 3,000,000 | 1,500,000 | **2,000,000** | 1,500,000 (both changes; 1,750,000 for the same world as Era 3's) |
| w(b), 24 lands of 10 working, the same | 8,500,000 | 3,750,000 | **5,000,000** | 3,750,000 (both; 4,000,000 for the same world), at most 4,250,000 with the count alone |
| w(c), 24 lands of 30 working, the same | more than 10,000,000 | 9,250,000 | **more than 10,000,000** (7 or 8 of its 10 ticks a block) | did not end on 10,000,000 with the count alone (its checker) |
| w(b): fuel of a block, median / worst | 3,453,885 / 3,909,586 | 2,759,739 / 3,247,699 | 3,933,024 / 4,604,237 | 2,769,347 / 3,257,307 (the decimals built in) |
| a region of one land of 10 working (w(b) cut to land 0), 10 ticks a block: fuel median / worst | 162,369 / 205,689 (the regions front) | 134,222 / 178,129 | 185,472 / 240,959 | |
| the same region: the share every block needs (steps of 10,000) | 570,000 (the regions front) | 340,000 | **400,000** | 225,000 to 270,000, a guess |
| the 24-land start replayed: fuel of a tick, median / worst | 137,790 / 241,536 | 120,759 / 221,088 | 148,914 / 264,333 | |
| the price test: the worst of what a program of version 4 can do, times the ordinary unit | 7.7 (Node, the long key) | 2.9 Node, 3.3 Chromium; but 6.0 for a short sliced key, a case the test did not have | **3.2 Node** (the walled-off path search; the short sliced keys 2.0 to 3.1), **3.3 Node and 3.5 Chromium** in engines.mjs's shorter test (a loop over an empty record; a store write of keys outside ASCII, at version 2's price) | 3.2 |

**Where a number differs from the study's.** Every share is above the study's: the study measured the count and the
decimals at version 3's price of a lookup, and version 4's price of a lookup is higher (above). The region of one land
needs 400,000, not 225,000 to 270,000: the study guessed by the ratio of share to worst fuel of 24 lands (1.09 to 1.31),
but a run keeps room for the writing back and for the most one unit may do, which does not shrink with the region (the
ratio is 1.66 here). It is 30 % less than the 570,000 of the regions front. setup's floors did not change (they are
stated bounds, not prices). The worst of the price test is about the study's 3.2 in Node and 3.5 in Chromium's shorter
run, on cases version 4 does not reprice (one machine).

**What it says.** By the margin of the price test (the share times the rule's time a unit times 10 within a second),
one block a second of 10 ticks allows a share of about 8,250,000 in Node and in Chromium (the rule's 12.1 ns a unit for
w(b) in both, this run with nothing beside it; the delivery's first run, beside other tests, measured 18.7 and 17.4 and
so about 5,350,000 and 5,750,000): w(b), 24 lands of 10, fits in both on 5,000,000 (it did not before version 4), w(c)
does not. A region of one land needs 400,000, so a node runs its own region and three it is drawn to check with
1,600,000, about a fifth of the margin; by the time measured a region's block of 10 ticks took 2.8 ms in Node and 2.4 ms
in Chromium. A genesis whose rule has a share S needs ruleFuel of at least 8 S and blockFuel of at least 8 S +
16,000,000 (below).

Words used below: **fuel** is the chain's count of the work a program does (the same on every node and engine);
**the box** is the interpreter that runs a program within a budget of fuel; **a rule's share** is the fuel the box
gives a rule that runs at every block (the chain's default 500,000; a genesis may name another); **the count** is the
run's own count of its work by stated bounds (README.md, "The fuel of a run"): the run stops where the count would pass
the share, so a share must hold the count, not only the fuel spent; **the digest** is the hash of the whole state a
block ends with; **the price test's factor** (`prices.js` PRICE_FACTOR, 10) is how much slower than ordinary work the
costliest work of a unit of fuel may be; **row 8, row 9** are the deliveries of `blockchain/CONTRACT.md`'s table (8 the
WebAssembly engine, 9 the game on the chain); **moving** the first part's cases (every unit walks); **working** the
second part's (every settler gathers and hauls, the lands craft, the needs spread so that settlers eat, drink and sleep
within the 200 ticks); **p99** the time 99 % of the blocks of a case stay below.

Everything here was measured by `npm run chain:measure` on 2026-12-16, one full run (Node, then Chromium and Firefox,
one engine at a time), a 24-core Linux machine (WSL2), Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0, each
engine's box in a worker of its own in the browsers. Nothing here is estimated unless the line says "derived" and from
what. **The worst milliseconds are single samples**: in the measurement of delivery chain-box-paths the worst block
of a case moved by 5 to 10 times between two runs. This document gives the p99 beside the worst and bases no verdict
on one block alone. At 10 ticks a block a case has 20 blocks, so its p99 is its worst. **Firefox moves between runs**:
two full runs of this delivery on this machine differed by about 15 to 20 % in Firefox's milliseconds and time of a
unit (w(c) at 10 ticks a block: 54.0 ns in one, 63.8 ns in this one); Node and Chromium by a few per cent.

## What was measured

- **The box as the chain runs it.** `load.js GameWorld` runs the tick of `game.era` (Era version 3) with the options
  of `rules.js blockStart`: entry main, input {height}, signer and caller `chain`, the rule's share as its budget, and
  the chain's state store. The time of a block is three things: the box's run (the interpreter with its reads and
  writes of the store, and the box's path search), applying its writes, and bringing the state digest up to date
  (`state-store.js`), as a block does. The `chain` row does the same work on a node of a chain of version 3, every
  block authored and timed whole. The lands' orders and crafts are calls the lands pay, not the rule: they are
  counted apart.
- **The share.** Every case runs on the game test chain's share, 10,000,000 (`chain-game.js` GAME_FUEL, the box's
  limit of a call), unless the line says otherwise. The share each N-ticks case needs was found apart, by running it
  again on smaller shares (below).
- **The situations.** First, the cases of the first part, moving: (a) 24 lands of 3 settlers (72 units), (b) 10 and
  (c) 30 settlers a land (240 and 720). Second, the second part's cases, working, on the world with its goods: w(a),
  w(b) and w(c) with the same counts. A land sends its idle settlers to gather at its trees, rocks, bushes and reeds
  in turn, and crafts stone tools every 50 ticks. Their hunger, thirst and tiredness start between 31 and 45, 33 and
  45, and 17 and 27. "Idle" is the same world with no order: only the needs, their care and the writing back. The
  recorded situations were replayed with their orders. The **costliest orders** send settlers again every 30 ticks
  into a walled enclosure whose gate lets only its own land in (the `gate` situation's plot 8). The game holds at
  most 12 units a land: (c) and w(c) are beyond today's game.
- **Three ways of writing the tick:** a tick a block; N ticks a block (the same rule, `game/cfg` n); and movement as
  an event (`move.era`, a block of 10 ticks). The event form has no needs and no work: its rows are the first part's.
- **Fuel is the same in every engine**: only the milliseconds differ. Firefox's clock in a worker counts whole
  milliseconds.

## A tick a block (10 blocks a second of game time)

| Case | units | fuel a block, median / p99 / worst | Node ms, median / p99 / worst | Chromium ms | Firefox ms |
|---|---|---|---|---|---|
| (a) 3 a land, moving | 72 | 181,857 / 207,269 / 219,875 | 4.00 / 16.1 / 16.7 | 3.8 / 10.3 / 17.2 | 6 / 12 / 16 |
| (b) 10 a land, moving | 240 | 572,632 / 608,846 / 610,283 | 10.2 / 12.8 / 18.8 | 9.7 / 11.9 / 13.1 | 17 / 22 / 31 |
| (c) 30 a land, moving | 720 | 1,611,971 / 1,644,720 / 1,651,729 | 27.6 / 31.9 / 44.2 | 26.4 / 30.6 / 39.5 | 49 / 57 / 94 |
| w(a) 3 a land, working | 72 | 283,232 / 339,693 / 344,445 | 6.99 / 15.8 / 18.7 | 6.7 / 14.1 / 15.1 | 13 / 20 / 51 |
| w(b) 10 a land, working | 240 | 716,402 / 789,055 / 808,549 | 14.3 / 19.2 / 29.2 | 14.3 / 17.3 / 26.8 | 27 / 47 / 49 |
| w(c) 30 a land, working | 720 | 1,912,709 / 1,976,970 / 2,050,149 | 35.2 / 40.3 / 49.0 | 35.0 / 49.0 / 54.6 | 66 / 117 / 122 |
| w(a) 3 a land, idle | 72 | 166,651 / 206,791 / 216,047 | 3.43 / 5.28 / 7.46 | 3.5 / 6.0 / 6.5 | 10 / 12 / 12 |
| w(c) 30 a land, idle | 720 | 1,506,625 / 1,686,072 / 1,825,014 | 26.6 / 32.0 / 43.7 | 25.9 / 58.6 / 78.5 | 84 / 114 / 131 |
| replay `start` (300 ticks) | 72 | 137,790 / 230,578 / 241,536 | 3.13 / 5.56 / 6.88 | 2.8 / 4.4 / 5.4 | 9 / 12 / 19 |
| replay `guard-raid` (400) | 73 | 141,476 / 160,014 / 200,892 | 2.83 / 6.69 / 8.24 | 2.8 / 4.2 / 7.0 | 9 / 11 / 16 |
| replay `ballista` (320) | 73 | 141,008 / 164,704 / 165,802 | 3.08 / 7.77 / 12.0 | 2.9 / 4.7 / 6.6 | 9 / 11 / 12 |
| replay `gate` (500) | 72 | 138,730 / 161,638 / 197,347 | 2.89 / 5.34 / 7.47 | 2.7 / 3.7 / 5.8 | 8 / 10 / 12 |
| replay `dying` (300) | 72 | 134,030 / 156,049 / 174,618 | 2.91 / 5.62 / 10.7 | 2.7 / 4.0 / 23.9 | 8 / 10 / 11 |
| replay `busy` (300) | 72 | 202,594 / 278,734 / 325,421 | 4.03 / 7.28 / 10.6 | 3.9 / 5.6 / 6.3 | 13 / 16 / 17 |
| costliest orders, one land | 72 | 138,488 / 311,810 / 326,956 | 2.79 / 7.11 / 8.38 | 2.9 / 7.2 / 8.0 | 9 / 15 / 17 |
| costliest orders, every land | 72 | 184,371 / 835,801 / 868,508 | 3.60 / 19.1 / 20.8 | 3.6 / 18.7 / 19.4 | 11 / 51 / 59 |
| (a) on a node of the chain (100) | 72 | 181,993 / 212,178 / 220,576 | 4.88 / 12.0 / 35.8 | 4.5 / 12.5 / 17.6 | 12 / 15 / 34 |

Every block of this table ended its tick. Before the second part, the same rows of the first part cost about 0.6 of
this: (a) moving had a median of 105,337 and the replays 51,000 to 127,000. The difference is the needs, in every
world: every unit's hunger, thirst and tiredness decay every tick as the game's own doubles, so every land's units are
written back every tick. A unit's record is also larger: its health and needs as doubles, its care and what it carries.
Of a block (Node) the box's run is 75 to 91 %; the digest takes 0.6 to 3.6 ms; applying the writes 0.04 ms or less.

The time of a unit of fuel (ns, the box's run over its fuel), the tick cases: Node 14 to 23, Chromium 14 to 22,
**Firefox 27 to 69** (the first part measured 31.7 for (c) in Firefox). Firefox is 2 to 4.5 times slower than Node a
unit, and slowest at N ticks a block (60 to 69 ns). Why is not measured. The new work is mostly arithmetic on integers
above 32 bits (the doubles' mantissas, up to 2^53).

## The share a replay needs to give the game's results

The recorded situations replayed a tick a block on smaller shares. Fuel and results are the same in every engine:
computed in Node. **The first part's six**: "the game's" means every unit alive and dead as in the game at every
snapshot, the same kills at the same ticks and positions within 0.01. Otherwise the cell says from which tick a
position differs, and by how much at most.

| Situation | 250,000 | 350,000 | 500,000 (the chain's) | 1,000,000 | 2,000,000 and more |
|---|---|---|---|---|---|
| start | refused at setup | from 25, up to 8.05 | from 25, up to 8.40 | the game's | the game's |
| guard-raid | refused at setup | from 20, up to 4.50, kills differ | the game's | the game's | the game's |
| ballista | refused at setup | refused at setup | the game's | the game's | the game's |
| gate | refused at setup | refused at setup | the game's | the game's | the game's |
| dying | refused at setup | from 20, up to 0.41, kills differ | the game's | the game's | the game's |
| busy | refused at setup | from 25, up to 24.40, kills differ | from 25, a unit missing, kills differ | the game's | the game's |

**The second part's five short ones** were replayed beside the game, tick by tick (`blockchain/test/
game-lockstep.js`). "The game's" means every land equal to the game at every tick: its units' positions within 0.01;
their state, order, care, load, health and needs, exactly; its stock, storage and stations, its nodes' goods and the
loot, exactly. The test allows a land to part from the comparison at its first difference only for a cause README.md
lists, and checks that cause. The causes are a path chosen otherwise at an exactly equal cost ("path"), or an arrival
decided within the position error ("reach").

| Situation | 500,000 | 1,000,000 | 2,000,000 | 10,000,000 |
|---|---|---|---|---|
| gather (24 lands, 900 ticks) | its first tick does not fit one run (72 paths at once): the units start later | 2 lands parted (24 at tick 6, 21 at 625: path) | the same | the same |
| craft (600 ticks) | refused at setup (one run may need 541,528) | the game's | the game's | the game's |
| hunger (1,100 ticks) | refused at setup (509,248) | the game's | the game's | the game's |
| raid-work (700 ticks) | the game's | the game's | the game's | the game's |
| ruin (700 ticks) | refused at setup (549,258) | the game's | the game's | the game's |

The long run (`long`, 24 lands working for 3,000 ticks, `game-long.test.js`, on 10,000,000) parts 2 lands of 24
(land 17 at tick 402: path; land 23 at tick 581: reach). All the others equal the game at every one of the 3,000
ticks. So the share that gives the game's results a tick a block is 1,000,000 for all eleven recorded situations. The
chain's default of 500,000 gives them for guard-raid, ballista, gate, dying and raid-work.

`setup` refuses a share below what one run of the world may need (README.md, "The fuel of a run"). The six worlds of
the first part may need 280,278 to 459,288 (before this part, 227,888 to 406,598). The worlds with goods may need
472,878 (gather, long, w(a)) to 549,258 (ruin), w(b) 1,043,742 and w(c) 2,755,748. The moving crowds (b) and (c) may
need 778,308 and 2,236,548.

## N ticks a block

| Case | ticks a block | fuel a block, median / worst | ticks ended a block (least) | Node ms, median / worst | Chromium ms | Firefox ms |
|---|---|---|---|---|---|---|
| (a) 3 a land, moving | 5 | 539,667 / 630,538 | 5 | 9.02 / 10.8 | 8.2 / 9.4 | 33 / 37 |
| (b) 10 a land, moving | 5 | 1,735,424 / 1,914,082 | 5 | 26.9 / 30.1 | 24.7 / 27.9 | 108 / 171 |
| (c) 30 a land, moving | 5 | 4,931,729 / 5,086,598 | 5 | 73.0 / 83.0 | 71.2 / 75.3 | 316 / 418 |
| (a) 3 a land, moving | 10 | 970,856 / 1,083,264 | 10 | 14.7 / 17.3 | 13.9 / 15.4 | 66 / 87 |
| (b) 10 a land, moving | 10 | 3,130,615 / 3,387,877 | 10 | 46.5 / 59.6 | 43.9 / 53.4 | 198 / 218 |
| (c) 30 a land, moving | 10 | 5,212,592 / 5,397,795 | 5 | 81.1 / 90.1 | 73.9 / 78.4 | 329 / 337 |
| w(a) 3 a land, working | 10 | 1,096,339 / 1,342,899 | 10 | 20.9 / 24.0 | 21.6 / 38.4 | 75 / 88 |
| w(b) 10 a land, working | 10 | 3,453,885 / 3,909,586 | 10 | 58.2 / 63.5 | 58.8 / 66.5 | 230 / 254 |
| w(c) 30 a land, working | 10 | 4,817,152 / 4,876,715 | 4 | 78.0 / 81.4 | 81.0 / 84.9 | 309 / 346 |
| replay `guard-raid` | 10 | 741,905 / 867,085 | 10 | 11.1 / 15.6 | 11.1 / 13.5 | 49 / 55 |
| replay `busy` | 10 | 1,307,327 / 1,720,520 | 10 | 19.6 / 25.9 | 20.5 / 25.4 | 85 / 112 |
| costliest orders, one land | 10 | 681,668 / 869,885 | 10 | 10.4 / 18.1 | 10.4 / 14.4 | 45 / 53 |
| costliest orders, every land | 10 | 961,741 / 5,131,858 | 10 | 16.4 / 111.8 | 14.5 / 105.4 | 63 / 209 |

A run's budget here is the box's limit of a call, 10,000,000. Every run ended ok. (c) and w(c) end 5 and 4 of their
10 ticks a block: the count of ten ticks of 720 units is more than the box's limit.

**The share an N-ticks case needs.** A run stops where its count would pass the share, and the count is about 2 to
2.5 times the fuel spent (1.0 for the costliest orders, whose path searches spend what they are given). So on a share
of the fuel spent the world ends fewer ticks than asked and falls behind the clock (the verifiers measured w(b) on
6,410,000 ending 7 to 9 of 10 a block). Each case was run again on shares in steps of 250,000; the
share needed is the smallest on which every block ended its n ticks (Node; the same in every engine):

| Case | ticks a block | fuel spent, worst | share needed |
|---|---|---|---|
| (a) 3 a land, moving | 5 | 630,538 | 1,250,000 |
| (b) 10 a land, moving | 5 | 1,914,082 | 3,750,000 |
| (c) 30 a land, moving | 5 | 5,086,598 | 9,750,000 |
| (a) 3 a land, moving | 10 | 1,083,264 | 2,250,000 |
| (b) 10 a land, moving | 10 | 3,387,877 | 6,750,000 |
| (c) 30 a land, moving | 10 | 5,397,795 | more than 10,000,000 (the box's limit) |
| w(a) 3 a land, working | 10 | 1,342,899 | 3,000,000 |
| w(b) 10 a land, working | 10 | 3,909,586 | 8,500,000 |
| w(c) 30 a land, working | 10 | 4,876,715 | more than 10,000,000 (the box's limit) |
| replay `guard-raid` | 10 | 867,085 | 2,000,000 |
| replay `busy` | 10 | 1,720,520 | 3,500,000 |
| costliest orders, one land | 10 | 869,885 | 1,750,000 |
| costliest orders, every land | 10 | 5,131,858 | 5,250,000 |

## Movement as an event (`move.era`, 10 ticks a block)

| Case | rule's fuel a block: median / worst | Node ms / Chromium / Firefox (median / worst) | a land's order: fuel; Node / Chromium / Firefox ms | orders in 20 blocks |
|---|---|---|---|---|
| (a) 3 a land | 11,939 / 27,060 | 1.58 / 2.75; 1.50 / 5.40; 2 / 3 | 37,735; 0.96 / 0.84 / 1.70 | 219 |
| (b) 10 a land | 82,407 / 125,557 | 3.24 / 4.64; 2.50 / 3.40; 5 / 6 | 64,088; 1.33 / 1.12 / 2.79 | 366 |
| (c) 30 a land | 265,535 / 922,711 | 6.23 / 14.1; 5.80 / 13.6; 11 / 30 | 169,449; 3.23 / 2.83 / 6.94 | 382 |

The rule is the first part's, unchanged: the event form has no needs and no work (README.md). Its order now costs more
than in the first part (23,008 for (a)). Probably because the route it asks of `chain.game:route` reads the larger
`game/num`: not measured apart.

## Where the fuel goes

w(c), 30 settlers a land working, a tick a block, median 1,912,709 fuel:

| Part | fuel a tick | of the median | how it is known |
|---|---|---|---|
| reading every land's units (and the rest of the run's fixed state) | 365,083 | 19 % | measured: a run of no tick (`game/cfg` n = 0) on the same world |
| writing every unit back, its needs' decay and care, and the units' own tick when idle | 1,141,542 | 60 % | measured: the idle case (1,506,625) less the reading |
| of it, the needs' decay | at least 204,873 | 10.7 % | measured: the decay done twice in every unit's tick, the difference over 200 ticks |
| of it, writing every unit back | about 349,920 | 18 % | derived: 720 units of 46 values and 348 characters at the price of a write (3 a value, 1 a character) |
| gathering, hauling, walking to the nodes and home | 406,084 | 21 % | measured: the working case less the idle case |
| of it, the path searches | at least 35,450 | 1.9 % | measured: every search done twice, the difference over 200 ticks |
| crafting | (not the rule's) | | crafts are calls of the lands: in w(c), 46,318 fuel a call on average, gather orders and crafts together |
| combat | (not in these cases) | | the replay `busy` (raids and attacks) costs 202,594 a tick against 137,790 for `start` |

On w(a) the needs' decay done twice gave a negative difference (-4.6 %). Needs that decay twice as fast reach their
care sooner, and the walks the care replaces cost more than the decay: the method is not good for w(a), and no figure
is given for it. The first part's moving (c) gives the path searches at least 2.2 % and reading the units 365,048
(507 a unit, before 298). Reading and writing the stock and the nodes is part of the units' own tick: not measured
apart.

## The block rate each way holds

Two tests, in each engine. **By the work measured**: the block's time, doubled (a safety factor of 2 for what a run
did not show), within the block's time: 1,000 / (2 x ms) blocks a second, by the p99 and by the worst. The times were
measured on the share of 10,000,000, on which every block of these cases ended its ticks (but w(c), which ended 4).
**By the limits**: a run may cost its whole share, and a share can be filled with the worst work the price test
allows, 10 times the ordinary time a unit. That time was measured here (w(c)): a tick a block, Node 16.7 ns, Chromium
16.7 ns, Firefox 36.9 ns; at 10 ticks a block, Node 15.3 ns, Chromium 16.0 ns, Firefox 63.8 ns. A share S holds
1 / (S x ns x 10) blocks a second, and S is **the share the case needs** (above), not the fuel it spent. The game
needs 10 ticks a second; a way whose blocks end fewer ticks than asked needs more blocks.

| Way, case | needs (blocks a second) | by the work, p99: Node / Chromium / Firefox | by the work, worst | verdict |
|---|---|---|---|---|
| a tick a block, w(a) working | 10 | 31.6 / 35.5 / 25.0 | 26.7 / 33.1 / 9.8 | holds (Firefox's worst is one block) |
| a tick a block, w(b) working | 10 | 26.0 / 28.9 / 10.6 | 17.1 / 18.7 / 10.2 | holds; Firefox with almost no room |
| a tick a block, w(c) working | 10 | 12.4 / 10.2 / 4.3 | 10.2 / 9.2 / 4.1 | Node and Chromium by the p99; not Firefox |
| a tick a block, (c) moving | 10 | 15.7 / 16.3 / 8.8 | 11.3 / 12.7 / 5.3 | Node and Chromium; not Firefox |
| a tick a block, costliest orders, every land | 10 | 26.2 / 26.7 / 9.8 | 24.0 / 25.8 / 8.5 | Node and Chromium; Firefox just short |
| 10 ticks a block, w(a) working | 1 | 20.8 / 13.0 / 5.7 | the same | holds |
| 10 ticks a block, w(b) working | 1 | 7.9 / 7.5 / 2.0 | the same | holds |
| 10 ticks a block, w(c) working: 4 ticks ended | 2.5 | 6.1 / 5.9 / 1.4 | the same | Node and Chromium; not Firefox |
| 10 ticks a block, (b) moving | 1 | 8.4 / 9.4 / 2.3 | the same | holds |
| 10 ticks a block, replay `busy` | 1 | 19.3 / 19.7 / 4.5 | the same | holds |
| 10 ticks a block, costliest orders, every land | 1 | 4.5 / 4.7 / 2.4 | the same | holds |

| By the limits | Node | Chromium | Firefox |
|---|---|---|---|
| the largest share at 10 blocks a second of a tick | 599,000 | 599,000 | 271,000 |
| the share that gives the game's results a tick a block, 1,000,000: blocks a second | 6.0 | 6.0 | 2.7 |
| the chain's default share, 500,000: blocks a second | 12.0 | 12.0 | 5.4 |
| the largest share at 1 block a second of 10 ticks | 6,540,000 | 6,250,000 | 1,570,000 |
| w(a) at 10 ticks a block (needs 3,000,000): blocks a second | 2.2: holds | 2.1: holds | 0.52: no |
| w(b) at 10 ticks a block (needs 8,500,000): blocks a second | 0.77: no | 0.74: no | 0.18: no |
| (b) moving at 10 ticks a block (needs 6,750,000) | 0.97: no | 0.93: no | 0.23: no |
| `busy` (3,500,000), costliest orders every land (5,250,000), `guard-raid` (2,000,000) at 10 ticks a block | holds | holds | no |

So, by the time measured, one block a second of 10 ticks holds every case of today's game in the three engines (lands
of 3 and of 10 settlers, working or fighting). By the margin it holds lands of 3 settlers and the recorded battles in
Node and Chromium only, and lands of 10 in no engine. A tick a block at 10 blocks a second fails by the margin in every
engine: it holds the chain's default share in Node and Chromium, but that share gives the game's results for five of
the eleven situations only. The Firefox column moves by about 15 to 20 % between runs; no verdict above changes within
that.

## What would buy the most now (not built)

1. **A tighter count.** The share a case needs is 2 to 2.5 times the fuel it spends: the count's bounds are the most a
   piece of work may cost (`itemMax`, the world's largest sizes), charged before the work. A count closer to the
   spending (bounds by the unit's own sizes, or charging after the work with a smaller reserve) would bring the share
   of lands of 10 near the fuel spent, 3.9 million, within the margin in Node and Chromium. Not measured.
2. **A faster engine** (row 8): every row above scales with the time of a unit of fuel. Most of a block is ordinary
   interpreted work: the units' own tick, their needs as doubles, writing them back. The study measured its
   WebAssembly candidate at 1.25 times (a needs tick) to 11 times (a path search) the speed of the interpreter's
   prototype (`blockchain/study/REPORT.md`; not measured here). Firefox needs it most: it misses the margin even for
   lands of 3, and its time a unit grew most with the new work.
3. **Fewer characters in a unit's record.** Every unit is written back every tick, since its needs change every tick.
   A unit of 46 values and 348 characters costs about 486 fuel to write: about 18 % of w(c) (derived above). A shorter
   record would save part of it. Not measured.
4. **A larger budget for a rule that runs at every block** than the box's limit of a call (10,000,000, a constant of
   the box: a new version, not a genesis parameter). With it, w(c) would end its 10 ticks a block. Today's game (12
   units a land at most) needs it only if the count stays as it is and lands reach 12.

## The recommendation

With movement, combat, gathering, hauling, needs and crafting, 24 lands of today's game (3 settlers each at the
start, at most 12 units) give the game's results on a share of 1,000,000 fuel a tick (500,000, the chain's default,
for five of the eleven recorded situations). At one block a second of 10 ticks they fit the time measured in the three
engines. By the price test's margin, lands of 3 fit in Node and Chromium on a genesis that gives the rule 3,000,000
(ruleFuel at least 24,000,000, blockFuel at least 40,000,000); lands of 10 need 8,500,000 and fit in no engine; Firefox
fits neither. So **row 9 can start without row 8 only for small lands in Node and Chromium; lands of 10 settlers need a
tighter count or a faster engine (row 8), and Firefox needs row 8**. The tighter count is the cheaper step and should
be measured first. Building and the market (the third part of delivery 7) only add work.
