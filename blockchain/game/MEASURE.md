# The measurement: does today's interpreter hold the game?

**In short.** Since the path search is built into the box (Era version 3, `path`: delivery chain-box-paths), the path
searches are at least 4 % of the fuel of moving units instead of 39 to 41 %, the worst blocks of the recorded situations
fell from 0.44 to 4.3 million fuel to 81,000 to 248,000, and the replays give the game's results on a share of 1,000,000
fuel a run (500,000, the chain's default share, for five of the six) instead of 10,000,000. By the work measured, a tick a
block at 10 blocks a second now holds every case in Node and Chromium (the costliest orders and 30 settlers a land
included) and in Firefox all but 30 settlers a land (beyond today's game) and one block of `gate`; one block a second of 10
ticks holds every case in the three engines. By the limits (the price test's margin), one block a second of 10 ticks holds
every case of today's game in the three engines, and the costliest orders in Node and Chromium only. So **for movement and
combat the WebAssembly engine of delivery 8 is no longer needed in Node and Chromium; in Firefox it is needed for the
costliest orders by the margin, and for a tick a block at 10 blocks a second**. The largest cost is now the units' own tick
and reading and writing every land's units (24 % of a block of 30 settlers a land). Crafting, gathering, needs, building
and the market are not measured yet; they only add to this.

Words used below: **fuel** is the chain's count of the work a program does (the same on every node and engine);
**the box** is the interpreter that runs a program within a budget of fuel; **a rule's share** is the fuel the box
gives a rule that runs at every block (the chain's default 500,000; a genesis may name another); **the digest** is the
hash of the whole state a block ends with; **the price test's factor** (`prices.js` PRICE_FACTOR, 10) is how much
slower than ordinary work the costliest work of a unit of fuel may be, so a share must be safe at 10 times the
ordinary time a unit; **row 8, row 9** are the deliveries of `blockchain/CONTRACT.md`'s table (8 the WebAssembly
engine, 9 the game on the chain); **before** is the measurement of delivery chain-game-move (the search written in Era,
2026-12-16, the same machine and engines), **after** this one.

Everything "after" was measured by `npm run chain:measure` on 2026-12-16, one run, a 24-core Linux machine (WSL2),
Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0, each engine's box in a worker of its own in the browsers. The two
lines marked "quick experiment" were measured apart, in Node. Nothing here is estimated unless the line says "derived"
and from what.

## What was measured

- **The box as the chain runs it.** `load.js GameWorld` runs `game.era` (Era version 3) with the options of
  `rules.js blockStart` (entry main, input {height}, signer and caller `chain`, the rule's share as its budget, the
  chain's state store); the time of a block is the box's run (the interpreter with its reads and writes of the store,
  and the box's path search), applying its writes to the state, and bringing the state digest up to date
  (`state-store.js`), as a block does. The `chain` row is the same work on a node of a chain of version 3, every block
  authored and timed whole (the rule, the digest, the block's hash and signature: not apart).
- **The share.** Every case runs on the game test chain's share, 10,000,000 (`chain-game.js` GAME_FUEL, the box's
  limit of a call), unless the line says otherwise. A run counts all its work by stated bounds above what it spends
  (README.md, "The fuel of a run"); the box's search spends at most what the run's path work gives it.
- **The situations.** (a) the 24 lands of the game's start, their 3 settlers each (72 units); (b) 10 and (c) 30
  settlers a land (240 and 720); all moving: at every block each land orders its idle units to a point of its land.
  The six recorded situations replayed with their orders. The **costliest orders**: settlers ordered, again every 30
  ticks, into a walled enclosure whose gate lets only its land in (the `gate` situation's plot 8), by one land and by
  every other land. 200 ticks unless said. The game holds at most 12 units a land: (c) is beyond today's game.
- **Three ways of writing movement**: a tick a block; N ticks a block (the same rule, `game/cfg` n); movement as an
  event (`move.era`, a block of 10 ticks).
- **Fuel is the same in every engine**; only the milliseconds differ. Firefox's clock in a worker counts whole
  milliseconds.

## A tick a block (10 blocks a second of game time)

| Case | units | fuel a block, median / worst: before | after | Node ms after (before) | Chromium ms after (before) | Firefox ms after (before) |
|---|---|---|---|---|---|---|
| (a) 3 a land | 72 | 127,215 / 919,981 | 105,337 / 143,142 | 2.54 / 12.4 (3.10 / 40.8) | 2.50 / 11.3 (2.90 / 54.5) | 4 / 12 (5 / 36) |
| (b) 10 a land | 240 | 516,678 / 2,900,690 | 328,859 / 367,391 | 6.39 / 12.9 (9.35 / 42.2) | 6.10 / 7.90 (8.30 / 33.4) | 11 / 20 (14 / 58) |
| (c) 30 a land | 720 | 1,332,813 / 4,244,339 | 894,895 / 931,757 | 16.4 / 22.8 (22.8 / 53.8) | 16.3 / 21.6 (21.9 / 54.5) | 31 / 77 (39 / 89) |
| replay `start` (300 ticks) | 72 | 55,038 / 1,999,169 | 54,997 / 164,804 | 1.22 / 5.18 (1.24 / 24.5) | 1.20 / 4.00 (1.20 / 23.6) | 3 / 6 (3 / 37) |
| replay `guard-raid` (400) | 73 | 53,243 / 1,012,790 | 53,202 / 114,524 | 1.04 / 7.93 (1.05 / 11.5) | 1.00 / 3.50 (1.00 / 11.8) | 2 / 5 (2 / 18) |
| replay `ballista` (320) | 73 | 54,774 / 440,063 | 54,743 / 81,323 | 1.27 / 6.28 (1.19 / 32.1) | 1.20 / 4.90 (1.20 / 23.2) | 2 / 5 (2 / 8) |
| replay `gate` (500) | 72 | 54,062 / 4,330,083 | 54,023 / 112,437 | 1.10 / 4.49 (1.08 / 44.0) | 1.00 / 6.00 (1.10 / 48.0) | 2 / 53 (2 / 72) |
| replay `dying` (300) | 72 | 51,154 / 1,030,591 | 51,117 / 89,383 | 1.06 / 4.15 (1.09 / 11.8) | 1.00 / 3.70 (1.00 / 11.8) | 2 / 4 (2 / 20) |
| replay `busy` (300) | 72 | 127,484 / 4,260,633 | 127,071 / 248,345 | 2.65 / 6.65 (2.56 / 46.9) | 2.50 / 4.50 (2.60 / 49.4) | 5 / 8 (5 / 76) |
| costliest orders, one land | 72 | 53,329 / 6,528,486 | 52,927 / 241,316 | 1.08 / 6.92 (1.06 / 64.5) | 1.00 / 5.60 (1.10 / 67.0) | 2 / 10 (2 / 105) |
| costliest orders, every land | 72 | 5,793,000 / 6,817,790 | 108,849 / 791,219 | 2.43 / 28.9 (60.8 / 74.2) | 2.40 / 18.3 (62.5 / 74.9) | 5 / 29 (96 / 109) |
| (a) on a node of the chain (100) | 72 | 139,742 / 920,682 | 105,440 / 143,843 | 3.44 / 26.9 (4.02 / 23.6) | 3.10 / 23.7 (3.70 / 18.8) | 6 / 40 (6 / 39) |

Every block of this table ended its tick. The medians of the replays did not move (most of their blocks plan no path);
their worst blocks, the ticks that plan up to 16 paths (`PATHS_PER_TICK`), fell 5 to 39 times. The costliest orders no
longer fill a run's path work: every search is cut at its 4,000 cells (`nav.cap`) long before. Of a tick's block (Node)
the box's run is 74 to 98 %; the digest 0.07 to 2.3 ms; applying the writes 0.02 ms or less.

## The share a replay needs to give the game's results

The recorded situations replayed a tick a block on smaller shares (fuel and results are the same in every engine;
computed in Node): "the game's" means every unit alive and dead as in the game at every snapshot, the same kills at
the same ticks and positions within 0.01; otherwise from which tick a position differs, and by how much at most.
Before: the Era search; after: the box's. "Refused at setup": a share below what one run of that world may need
(README.md, "The fuel of a run": 227,888 to 406,598 for the six).

| Situation | 250,000 | 350,000 | 500,000 (the chain's) | 1,000,000 | 2,000,000 | 3,000,000 | 4,000,000 | 6,000,000 | 10,000,000 |
|---|---|---|---|---|---|---|---|---|---|
| start, before | | | from 25, up to 21.08 | from 25, up to 12.95 | from 25, up to 3.82 | from 175, up to 10.50 | from 175, up to 0.57 | the game's | the game's |
| start, after | from 25, up to 15.33 | from 25, up to 7.28 | the game's | the game's | the game's | the game's | the game's | the game's | the game's |
| guard-raid, before | | | from 20, up to 10.66, kills differ | from 20, up to 4.50, kills differ | from 60, up to 3.50, kills differ | the game's | the game's | the game's | the game's |
| guard-raid, after | from 20, up to 2.10, kills differ | the game's | the game's | the game's | the game's | the game's | the game's | the game's | the game's |
| ballista, before | | | from 20, up to 0.70 | the game's | the game's | the game's | the game's | the game's | the game's |
| ballista, after | refused at setup | the game's | the game's | the game's | the game's | the game's | the game's | the game's | the game's |
| gate, before | | | from 25, up to 12.45 | from 25, up to 12.43 | from 25, up to 0.78 | from 25, up to 1.07 | from 25, up to 1.02 | from 25, up to 0.46 | the game's |
| gate, after | refused at setup | refused at setup | the game's | the game's | the game's | the game's | the game's | the game's | the game's |
| dying, before | | | from 20, up to 3.03, kills differ | from 20, up to 0.41, kills differ | the game's | the game's | the game's | the game's | the game's |
| dying, after | from 20, up to 0.41, kills differ | the game's | the game's | the game's | the game's | the game's | the game's | the game's | the game's |
| busy, before | | | from 25, a unit missing, kills differ | the same | the same | from 25, up to 10.40, kills differ | from 25, up to 4.12, kills differ | from 25, a unit missing, kills differ | the game's |
| busy, after | refused at setup | from 25, up to 31.95, kills differ | from 25, up to 4.30, kills differ | the game's | the game's | the game's | the game's | the game's | the game's |

So the share that gives the game's results for all six is 1,000,000 a tick a block (before: 10,000,000), and the chain's
default share of 500,000 gives them for every situation but `busy`. At 10 ticks a block a run's path work is shared by its
10 ticks, so the share that gives the game's results there is at least the one of a tick a block (derived); not measured
further, since orders taken at block boundaries differ from the game's anyway.

## N ticks a block

| Case | ticks a block | fuel a block, median / worst: before | after | Node ms after (before) | Chromium ms after (before) | Firefox ms after (before) |
|---|---|---|---|---|---|---|
| (a) 3 a land | 5 | 601,969 / 2,123,432 | 282,025 / 371,532 | 5.19 / 12.2 (8.60 / 26.9) | 4.90 / 6.80 (8.50 / 25.3) | 8 / 12 (14 / 41) |
| (b) 10 a land | 5 | 1,839,790 / 4,738,977 | 883,345 / 1,058,853 | 14.9 / 19.6 (25.5 / 60.1) | 14.3 / 16.7 (25.7 / 58.5) | 25 / 32 (44 / 89) |
| (c) 30 a land | 5 | 3,682,624 / 4,202,033 | 2,401,620 / 2,543,648 | 39.9 / 42.5 (52.3 / 56.9) | 39.0 / 43.8 (51.8 / 56.7) | 67 / 71 (88 / 98) |
| (a) 3 a land | 10 | 1,125,093 / 2,535,187 | 487,678 / 593,808 | 8.08 / 9.79 (16.1 / 31.4) | 8.00 / 9.20 (15.0 / 30.6) | 13 / 16 (25 / 49) |
| (b) 10 a land | 10 | 3,832,539 / 4,535,374 | 1,524,160 / 1,766,497 | 25.0 / 38.9 (49.6 / 57.1) | 23.9 / 28.2 (49.2 / 58.5) | 40 / 46 (79 / 139) |
| (c) 30 a land: 8 ticks ended a block (median), 7 at the least, before and after | 10 | 3,509,707 / 3,771,308 | 3,479,187 / 3,533,308 | 55.7 / 57.4 (53.9 / 57.3) | 54.2 / 59.4 (50.7 / 53.3) | 92 / 116 (89 / 93) |
| replay `guard-raid` | 10 | 272,133 / 1,275,117 | 272,209 / 432,646 | 4.36 / 10.8 (4.17 / 20.8) | 4.20 / 6.80 (4.10 / 17.8) | 8 / 12 (8 / 26) |
| replay `busy` | 10 | 1,627,463 / 5,328,211 | 814,505 / 1,268,321 | 12.6 / 21.8 (21.4 / 63.3) | 12.0 / 19.8 (21.4 / 63.5) | 20 / 31 (33 / 96) |
| costliest orders, one land | 10 | 4,756,160 / 6,725,738 | 253,387 / 441,253 | 4.29 / 12.5 (47.8 / 68.8) | 4.20 / 10.0 (49.4 / 68.9) | 8 / 14 (77 / 107) |
| costliest orders, every land | 10 | 6,307,931 / 6,907,590 | 477,080 / 4,645,589 | 8.24 / 105 (65.8 / 77.8) | 8.20 / 101 (65.8 / 72.7) | 14 / 153 (103 / 110) |

A run's budget is the box's limit of a call, 10,000,000. Every run above ended ok and every one ended all its ticks
but (c) at 10 ticks a block, as before: its run counts the work of ten ticks of 720 units at more than the share holds
beside the least path work a run keeps, which is not path work, so the box's search does not change it. `busy` at 10
ticks a block costs half what it did (its worst block 1.27 million against 5.33).

## Movement as an event (`move.era`, 10 ticks a block)

| Case | rule's fuel a block: median / worst | Node ms / Chromium / Firefox (median / worst) | a land's order: fuel before → after; Node / Chromium / Firefox ms after (before) | orders in 20 blocks |
|---|---|---|---|---|
| (a) 3 a land | 11,939 / 27,060 | 1.41 / 3.02; 1.30 / 1.80; 2 / 3 | 104,372 → 23,008; 0.52 / 0.47 / 0.92 (1.82 / 2.00 / 2.42) | 219 |
| (b) 10 a land | 82,407 / 125,557 | 2.59 / 4.12; 2.70 / 3.60; 4 / 6 | 215,062 → 40,809; 0.69 / 0.62 / 1.33 (2.60 / 2.49 / 4.27) | 366 |
| (c) 30 a land | 265,535 / 922,711 | 6.32 / 13.9; 5.60 / 13.9; 10 / 28 | 575,532 → 110,252; 1.72 / 1.59 / 3.37 (6.84 / 6.55 / 11.4) | 382 |

The rule is the same as before (a block costs only the units arriving in it); every trip's path is planned when it is
ordered, and that is what the box's search made cheaper. **The whole block, rule and orders** (derived: the rule's median
plus the orders' fuel over 20 blocks): (a) event 0.26 million against 0.56 million at 10 ticks a block (487,678 plus 194
orders of 7,473; before 1.15 against 1.20); (b) event 0.83 million against 1.71 (before 4.02 against 4.02); (c) event 2.37
million against 3.87, with (c)'s ticks cut (before 11.3 against 3.64). With every unit always on the move the event form
now costs half of the tick; what it changes for the game is below ("What each way changes").

## The tick's other costs

| What | fuel | time (Node / Chromium / Firefox) |
|---|---|---|
| a path a settler plans to a point of its land (120 of them, the view `route`, each a whole run) | after: median 8,178, worst 13,315 (before 9,579 and 169,576); 78 of 120 a straight line, 143 cells expanded at most | median 0.14 / 0.10 / 0 ms, worst 1.20 / 0.30 / 4 ms (before 0.17 / 0.20 / 1, worst 1.82 / 1.80 / 4) |
| one search of those 120 alone, the Era work around it and the box's search (quick experiment: the view with its search done 21 times against once) | 1,766 on average | 23.7 microseconds (Node) |
| the same 120 paths in the game's own JavaScript (`sim/nav.js` findPath, Node, quick experiment of delivery chain-game-move) | | 3.8 microseconds a search |
| reading the units of 24 lands of 30 and writing back the tick alone (game/cfg n = 0) | 214,329 (298 a unit; before 214,383) | 4.36 / 5.00 / 13 ms |
| the path searches of 200 ticks, all moving (every search done twice, the difference: a lower bound) | (a) at least 986,657 of 21,325,325 (4.6 %; before 41 %); (c) at least 7,020,252 of 177,448,831 (4.0 %; before 39 %) | |

A whole view run costs 160 microseconds in Node, most of it the run's own reading of `game/num` and the rest of the
world (`BACKLOG.md`); one search alone is about 6 times the game's own (23.7 against 3.8 microseconds: before, about 95
times a whole view run). The state: 3,130 keys (3,072 of them the walk grid's tiles), 127,000 to 316,000 characters;
the event form adds 49 to 59 keys (356,902 characters for (c)).

## The block rate each way holds

Two tests, in each engine. **By the work measured**: the worst block measured, doubled (a safety factor of 2 for what
a run did not show), within the block's time: 1,000 / (2 x the worst ms) blocks a second. **By the limits**: a run may
cost its whole share, and a share can be filled with the worst work the price test allows, 10 times the ordinary time a
unit; the ordinary time a unit of the game's work, measured here ((c), a tick a block): Node 16.3 ns, Chromium 16.4,
Firefox 31.7 (before 15.1, 14.6, 26.2: the mix of work changed, paths are no longer most of it, and the machine's load
differs between runs). So a share S holds 1 / (S x ns x 10) blocks a second. The game needs 10 ticks a second; a way
whose blocks end fewer ticks than asked needs more blocks a second.

| Way, case | needs (blocks a second) | by the work measured after (Node / Chromium / Firefox) | before |
|---|---|---|---|
| a tick a block, (a) | 10 | 40.3 / 44.2 / 41.7: holds | 12.3 / 9.2 / 13.9: not in Chromium |
| a tick a block, (b) | 10 | 38.8 / 63.3 / 25.0: holds | 11.8 / 15.0 / 8.6: not in Firefox |
| a tick a block, (c) | 10 | 21.9 / 23.1 / 6.5: not in Firefox | 9.3 / 9.2 / 5.6: no |
| a tick a block, replay `gate` | 10 | 111 / 83 / 9.4: not in Firefox (one block of 53 ms; its median 2) | 11.4 / 10.4 / 6.9: not in Firefox |
| a tick a block, replay `busy` | 10 | 75 / 111 / 62.5: holds | 10.7 / 10.1 / 6.6: not in Firefox |
| a tick a block, costliest orders, every land | 10 | 17.3 / 27.3 / 17.2: holds | 6.7 / 6.7 / 4.6: no |
| 5 ticks a block, (a) | 2 | 41.0 / 73.5 / 41.7: holds | 18.6 / 19.8 / 12.2: holds |
| 5 ticks a block, (b) | 2 | 25.5 / 29.9 / 15.6: holds | 8.3 / 8.5 / 5.6: holds |
| 5 ticks a block, (c) | 2 | 11.8 / 11.4 / 7.0: holds | 8.8 / 8.8 / 5.1: holds |
| 10 ticks a block, (a) | 1 | 51.1 / 54.3 / 31.3: holds | 15.9 / 16.3 / 10.2: holds |
| 10 ticks a block, (b) | 1 | 12.9 / 17.7 / 10.9: holds | 8.8 / 8.5 / 3.6: holds |
| 10 ticks a block, (c): 7 ticks ended at the least | 1.43 | 8.7 / 8.4 / 4.3: holds (its ticks cut) | 8.7 / 9.4 / 5.4: holds |
| 10 ticks a block, replay `busy` | 1 | 22.9 / 25.3 / 16.1: holds | 7.9 / 7.9 / 5.2: holds |
| 10 ticks a block, costliest orders, every land | 1 | 4.7 / 4.9 / 3.3: holds | 6.4 / 6.9 / 4.5: holds |
| event, (c), the rule | 1 | 36 / 36 / 17.9: holds | 35 / 38 / 18: holds |

| By the limits | Node | Chromium | Firefox | before (Node / Chromium / Firefox) |
|---|---|---|---|---|
| the share that gives the game's results a tick a block (after 1,000,000; before 10,000,000): blocks a second | 6.13 | 6.10 | 3.15 | 0.66 / 0.68 / 0.38 |
| the chain's default share, 500,000 (the game's results for five of the six): blocks a second | 12.3 | 12.2 | 6.3 | (no situation gave them on it) |
| the largest share at 10 blocks a second of a tick | 613,000 | 610,000 | 315,000 | 662,000 / 685,000 / 382,000 |
| the largest share at 1 block a second of 10 ticks | 6,130,000 | 6,100,000 | 3,150,000 | 6,620,000 / 6,850,000 / 3,820,000 |

By the limits (derived from the tables above and the price test's factor): a tick a block at 10 blocks a second holds the
chain's default share in Node and Chromium, where five of the six replays give the game's results, and in no engine the
1,000,000 `busy` needs; in Firefox it allows 315,000, where the start already differs. One block a second of 10 ticks
allows 6.1 million in Node and Chromium and 3.15 million in Firefox: every case of today's game fits it in the three
engines ((b) at most 1.77 million, `busy` 1.27, the replays 0.43), the costliest orders (4.65 million) only in Node and
Chromium, and (c) (3.53 million, beyond today's game) only in Node and Chromium.

**What the limits would have to be.** On the chain's constants (a block 20,000,000, the rules 4,000,000, a rule's share
500,000) the tick never stops, and since the box searches, five of the six recorded situations give the game's results
on them a tick a block; `busy` needs a share of 1,000,000 (a genesis that names its fuel). `setup` refuses a world one
of whose runs the share could not hold: the six recorded worlds may need 227,888 to 406,598 a run, (b) 10 settlers a land
625,668 and (c) 1,781,508 (README.md).

**What each way changes for the player and for combat.**
- *A tick a block* is the game as it is: an order acts at the next tick, combat unchanged; it needs 10 blocks a
  second, so every node runs and checks a block every 100 ms.
- *N ticks a block*: the rule is the same, so combat and every result are the same once orders are taken at block
  boundaries; an order waits for the next block (up to 0.5 s at 5, 1 s at 10, against 0.1 s today), and the client
  animates between the states of two blocks. A run carries N ticks, so the box's limit of a call bounds N times the tick.
- *An event*: a walk costs nothing between its order and its arrival; but a path is planned once, at the order, so a
  wall built after it does not stop the walk until something plans again, and combat cannot be an event (a guard, a
  defender, a chase and a shot ask every tick who is near). It fits peace, not war.

## Where the time goes now

- **The interpreter, not the store's host work or the digest.** The box's run is 74 to 98 % of a tick's block; the
  digest is 0.07 to 2.3 ms; applying the writes nothing. Firefox is about twice as slow as Node and Chromium a unit of fuel (31.7
  against 16.3 and 16.4 ns).
- **Inside the run, in fuel** ((c), a tick a block, all moving): reading every land's units and writing them back,
  214,329 of the median block's 894,895 (24 %, measured); the path searches at least 4.0 % (measured, a lower bound);
  the rest, about 72 % (derived: what is left), the units' own tick: the steps of a walk, the timers, `plotAt`, the
  checks of combat and of what changed. Before the built-in: paths at least 39 %, reading and writing about 28 %.
- **Paths** are no longer the worst blocks: the worst block of every replay is now 81,000 to 248,000 fuel, and a search
  of the start's settlers is 1,766 fuel and 23.7 microseconds on average (6 times the game's JavaScript).

## What would buy the most now (not built)

1. **Reading and writing a value by part** (a field of a record, an element of a list, kept in the store), so a tick
   rewrites only what moved: reading and writing every unit is 298 fuel a unit a run (measured), 24 % of a block of (c);
   half of it is the rewrite of the units that did not move. It is now the largest single part that is not the tick's
   own work.
2. **A faster engine** (delivery 8): every row above scales with the time of a unit of fuel, and the units' own tick,
   about 72 % of a block, is ordinary interpreted work that only a faster engine makes cheaper (the study measured its
   WebAssembly candidate from 1.25 times, a needs tick, to 11 times, a path search, faster than the interpreter's
   prototype: `blockchain/study/REPORT.md`; not measured here). Firefox needs it most: it is the engine that misses a tick a
   block at 10 blocks a second and the costliest orders at 10 ticks a block by the limits.
3. **A larger budget for a rule that runs at every block** than the box's limit of a call (10,000,000, a constant of
   the box: a new version, not a genesis parameter): with it (c) would end its 10 ticks a block; today's game (12 units
   a land at most) does not need it.

## The recommendation

With the path search built into the box, movement and combat of 24 lands give the game's results a tick a block on a
share of 1,000,000 fuel a run (500,000, the chain's default, for five of the six recorded situations), against 10,000,000
with the search in Era. By the work measured, one block a second of 10 ticks holds every case in the three engines, and a
tick a block at 10 blocks a second every case in Node and Chromium and all but (c) (beyond today's game) and one block of
`gate` in Firefox. By the limits, one block a second of 10 ticks holds every case of today's game in the three engines and
the costliest orders in Node and Chromium; a tick a block at 10 blocks a second holds the chain's default share in Node
and Chromium only. So, for movement and combat, the condition of row 8 ("if it does not fit one block a second with 24
lands") is no longer met in Node and Chromium; in Firefox it is met by the price test's margin for the costliest orders
only. **The WebAssembly engine of delivery 8 is no longer needed for movement and combat at one block a second of 10
ticks on a genesis that names its fuel; it is still needed for Firefox to hold the costliest orders by the margin and a
tick a block at 10 blocks a second**, and whether it comes before row 9 should be decided on the families not yet
measured (crafting, gathering, needs, building, the market), measured with this built-in. The largest cost is now the
units' own tick (about 72 %) and reading and writing every land's units (24 %): reading and writing by part is the next
thing worth its own proposal.
