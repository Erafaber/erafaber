# The measurement: does today's interpreter hold the game?

**In short.** Movement and combat of 24 lands, written in Era and run by today's interpreter, keep the game's own
results only when the tick is given a share of 10 million fuel a run, and a run of that size, priced at the worst
work the price test allows, takes 1.5 s in Node and 2.6 s in Firefox: so no block rate holds the game's results with
that margin, and **the WebAssembly engine of delivery 8 (or a path search built into the box) is needed before the game
moves onto the chain**. By the work actually measured (not by the margin), one block a second of 10 ticks holds every
case measured, even the costliest orders a land can give, in the three engines (30 settlers a land, beyond today's
game, ends 7 or 8 of its 10 ticks a block there, and the next block carries the tick on). Crafting, gathering, needs,
building and the market are not measured yet; they only add to this.

Words used below: **fuel** is the chain's count of the work a program does (the same on every node and engine);
**the box** is the interpreter that runs a program within a budget of fuel; **a rule's share** is the fuel the box
gives a rule that runs at every block (the chain's default 500,000; a genesis may name another); **the digest** is the
hash of the whole state a block ends with; **the price test's factor** (`prices.js` PRICE_FACTOR, 10) is how much
slower than ordinary work the costliest work of a unit of fuel may be, so a share must be safe at 10 times the
ordinary time a unit; **row 8, row 9** are the deliveries of `blockchain/CONTRACT.md`'s table (8 the WebAssembly
engine, 9 the game on the chain).

Everything below was measured by `npm run chain:measure` on 2026-12-16, one run, a 24-core Linux machine (WSL2),
Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0, each engine's box in a worker of its own in the browsers.
Nothing here is estimated unless the line says "derived" and from what.

## What was measured

- **The box as the chain runs it.** `load.js GameWorld` runs `game.era` with the options of `rules.js blockStart`
  (version 2, entry main, input {height}, signer and caller `chain`, the rule's share as its budget, the chain's state
  store); the time of a block is the box's run (the interpreter with its reads and writes of the store), applying its
  writes to the state, and bringing the state digest up to date (`state-store.js`), as a block does. The `chain` row
  is the same work on a node of the chain, every block authored and timed whole (the rule, the digest, the block's
  hash and signature: not apart).
- **The share.** Every case runs on the game test chain's share, 10,000,000 (`chain-game.js` GAME_FUEL, the box's
  limit of a call), unless the line says otherwise. A run counts all its work by stated bounds above what it spends,
  and begins a unit's or a shot's tick only when its share holds it (README.md, "The fuel of a run"), so no order
  makes it run out of fuel; it spends on paths at most 80 % of its share. A run that cannot hold all its ticks ends
  fewer, and the next block carries the tick on: the column "ticks ended" below says when that happened.
- **The situations.** (a) the 24 lands of the game's start, their 3 settlers each (72 units); (b) 10 and (c) 30
  settlers a land (240 and 720), the extra ones put by the game's own walk grid; all moving: at every block each land
  orders its idle units to a point of its land (one call a land, timed and counted apart: the lands pay for orders).
  The six recorded situations replayed with their orders (`start`, `guard-raid`, `ballista`, `gate`, `dying`, `busy`).
  The **costliest orders**: settlers ordered, again every 30 ticks, into a walled enclosure whose gate lets only its
  land in (the `gate` situation's plot 8), by one land and by every other land: each search ends only when the run's
  path work is spent. 200 ticks unless said. The game holds at most 12 units a land (`UNITS.MAX_PER_LAND`): (c) is
  beyond today's game, measured to see the slope.
- **Three ways of writing movement.** A tick a block (`game/cfg` n = 1); N ticks a block (n = 5 or 10: the same rule
  advances N ticks in one run, every order of the game included, and a client would animate between blocks); and
  movement as an event (`move.era`, the move order only: a unit keeps where it left, its path and the tick it arrives;
  the rule at every block only finds the arrivals; a block is 10 ticks).
- **Fuel is the same in every engine** (it is part of consensus); only the milliseconds differ.
- Firefox's clock in a worker counts whole milliseconds: its numbers are whole.

## A tick a block (10 blocks a second of game time)

| Case | units | fuel a block: median / worst | Node ms: median / worst | Chromium ms | Firefox ms |
|---|---|---|---|---|---|
| (a) 3 a land | 72 | 127,215 / 919,981 | 3.10 / 40.8 | 2.90 / 54.5 | 5 / 36 |
| (b) 10 a land | 240 | 516,678 / 2,900,690 | 9.35 / 42.2 | 8.30 / 33.4 | 14 / 58 |
| (c) 30 a land | 720 | 1,332,813 / 4,244,339 | 22.8 / 53.8 | 21.9 / 54.5 | 39 / 89 |
| replay `start` (300 ticks) | 72 | 55,038 / 1,999,169 | 1.24 / 24.5 | 1.20 / 23.6 | 3 / 37 |
| replay `guard-raid` (400) | 73 | 53,243 / 1,012,790 | 1.05 / 11.5 | 1.00 / 11.8 | 2 / 18 |
| replay `ballista` (320) | 73 | 54,774 / 440,063 | 1.19 / 32.1 | 1.20 / 23.2 | 2 / 8 |
| replay `gate` (500) | 72 | 54,062 / 4,330,083 | 1.08 / 44.0 | 1.10 / 48.0 | 2 / 72 |
| replay `dying` (300) | 72 | 51,154 / 1,030,591 | 1.09 / 11.8 | 1.00 / 11.8 | 2 / 20 |
| replay `busy` (300) | 72 | 127,484 / 4,260,633 | 2.56 / 46.9 | 2.60 / 49.4 | 5 / 76 |
| costliest orders, one land | 72 | 53,329 / 6,528,486 | 1.06 / 64.5 | 1.10 / 67.0 | 2 / 105 |
| costliest orders, every land | 72 | 5,793,000 / 6,817,790 | 60.8 / 74.2 | 62.5 / 74.9 | 96 / 109 |
| (a) on a node of the chain (100) | 72 | 139,742 / 920,682 | 4.02 / 23.6 | 3.70 / 18.8 | 6 / 39 |

Every block of this table ended its tick. The worst blocks are the ticks that plan paths: 16 searches a tick at most
(`PATHS_PER_TICK`), as in the game. The generated walk (a) peaks at 919,981; the recorded `start`, the same 24 lands
walking round their trees and rocks, peaks at 1,999,169, and `gate` and `busy` above 4.2 million. A tick is bounded
only by its share: the costliest orders fill the path work of every run (8 of the 10 million counted, 6.8 million
spent: the bounds are stated above what a search spends). The tick the wall of `ballista` falls costs 118,806 fuel
(it was 403,784 when a part destroyed read and put again every node of the world: now only the land's own shapes and
the nodes near it, kept with its parts). The run's own count of its work adds about 10 % to a block of the start's
walk ((a) 127,215 against 115,949 before it) and 20 % to a replay's median (`start` 55,038 against 45,945). Of the block's time the box's run is 79
to 97 %; the digest 0.07 to 2.5 ms; applying the writes 0.03 ms or less.

## The share a replay needs to give the game's results

The recorded situations replayed a tick a block on smaller shares (fuel and results are the same in every engine;
computed in Node): "the game's" means every unit alive and dead as in the game at every snapshot, the same kills at
the same ticks and positions within 0.01; otherwise from which tick a position differs, and by how much at most.

| Situation | 500,000 (the chain's) | 1,000,000 | 2,000,000 | 3,000,000 | 4,000,000 | 6,000,000 | 10,000,000 |
|---|---|---|---|---|---|---|---|
| start | from 25, up to 21.08 | from 25, up to 12.95 | from 25, up to 3.82 | from 175, up to 10.50 | from 175, up to 0.57 | the game's | the game's |
| guard-raid | from 20, up to 10.66, kills differ | from 20, up to 4.50, kills differ | from 60, up to 3.50, kills differ | the game's | the game's | the game's | the game's |
| ballista | from 20, up to 0.70 | the game's | the game's | the game's | the game's | the game's | the game's |
| gate | from 25, up to 12.45 | from 25, up to 12.43 | from 25, up to 0.78 | from 25, up to 1.07 | from 25, up to 1.02 | from 25, up to 0.46 | the game's |
| dying | from 20, up to 3.03, kills differ | from 20, up to 0.41, kills differ | the game's | the game's | the game's | the game's | the game's |
| busy | from 25, a unit missing, kills differ | the same | the same | from 25, up to 10.40, kills differ | from 25, up to 4.12, kills differ | from 25, a unit missing, kills differ | the game's |

Every run ended ok on every share, and ended its tick but in `busy` on 500,000, where 8 of the 300 runs ended mid-tick
and the next block carried the tick on (292 ticks in 300 blocks). Below what a tick's searches need, they wait for
later runs: the world goes on, but units start late and fights turn out otherwise. On the smaller shares the paths
now get less than before the count of the whole run (only what the share leaves once the run's other work, the
writing back and one item's margin are kept, where they had 80 % of it), so most rows below 10,000,000 differ from
the game more than they did; the shares the game's results need are the same. At 10 ticks a
block a run's path work is shared by its 10 ticks,
so the share that gives the game's results there is at least the one of a tick a block (derived: a run must pay the
costliest tick's searches and the rest); it was not measured further, since orders taken at block boundaries differ
from the game's anyway.

## N ticks a block

| Case | ticks a block | fuel a block: median / worst | Node ms: median / worst | Chromium ms | Firefox ms |
|---|---|---|---|---|---|
| (a) 3 a land | 5 | 601,969 / 2,123,432 | 8.60 / 26.9 | 8.50 / 25.3 | 14 / 41 |
| (b) 10 a land | 5 | 1,839,790 / 4,738,977 | 25.5 / 60.1 | 25.7 / 58.5 | 44 / 89 |
| (c) 30 a land | 5 | 3,682,624 / 4,202,033 | 52.3 / 56.9 | 51.8 / 56.7 | 88 / 98 |
| (a) 3 a land | 10 | 1,125,093 / 2,535,187 | 16.1 / 31.4 | 15.0 / 30.6 | 25 / 49 |
| (b) 10 a land | 10 | 3,832,539 / 4,535,374 | 49.6 / 57.1 | 49.2 / 58.5 | 79 / 139 |
| (c) 30 a land: 8 ticks ended a block (median), 7 at the least | 10 | 3,509,707 / 3,771,308 | 53.9 / 57.3 | 50.7 / 53.3 | 89 / 93 |
| replay `guard-raid` | 10 | 272,133 / 1,275,117 | 4.17 / 20.8 | 4.10 / 17.8 | 8 / 26 |
| replay `busy` | 10 | 1,627,463 / 5,328,211 | 21.4 / 63.3 | 21.4 / 63.5 | 33 / 96 |
| costliest orders, one land | 10 | 4,756,160 / 6,725,738 | 47.8 / 68.8 | 49.4 / 68.9 | 77 / 107 |
| costliest orders, every land | 10 | 6,307,931 / 6,907,590 | 65.8 / 77.8 | 65.8 / 72.7 | 103 / 110 |

A run's budget is the box's limit of a call, 10,000,000 (`LIMITS_V2.fuel`), whatever the chain's genesis says. Every
run above ended ok, and every one ended all its ticks but (c) at 10 ticks a block: its run counts the work of ten ticks
of 720 units at more than the share holds beside the least path work a run keeps (20 % of its share), so it ends 7 or
8 ticks and the next block carries the tick on (before the count of the whole run, 19 of its 20 blocks ran out of
fuel). Its searches and those of `busy` at 10 ticks a block are cut to the run's path work: they do not give the
game's paths. (c) at 5 ticks a block costs less than it did (3.7 million against 4.7): a run now keeps room for the
ticks still to come before its paths take their part, so it searches less.

## Movement as an event (`move.era`, 10 ticks a block)

| Case | rule's fuel a block: median / worst | Node ms: median / worst | Chromium ms | Firefox ms | a land's order: fuel, Node / Chromium / Firefox ms | orders in 20 blocks |
|---|---|---|---|---|---|---|
| (a) 3 a land | 11,939 / 27,060 | 1.67 / 3.08 | 1.60 / 2.60 | 1 / 3 | 104,372; 1.82 / 2.00 / 2.42 | 219 |
| (b) 10 a land | 82,407 / 125,557 | 3.39 / 4.20 | 2.90 / 4.00 | 5 / 6 | 215,062; 2.60 / 2.49 / 4.27 | 366 |
| (c) 30 a land | 265,535 / 922,711 | 6.65 / 14.3 | 6.00 / 13.1 | 11 / 28 | 575,532; 6.84 / 6.55 / 11.4 | 382 |

The rule is cheap: a block costs only the units arriving in it. The cost moves to the orders: every new trip is a
path planned when it is ordered (game.era's view, called by `move.era`), paid by the land, so an event order costs
104,372 fuel against 7,536 for an order of the tick, which only sets the order and lets the tick plan. **The whole
block, rule and orders** (derived: the rule's median plus the orders' fuel over 20 blocks): (a) event 1.15 million
against 1.20 million at 10 ticks a block (1,125,093 plus 194 orders of 7,527); (b) event 4.02 million against 4.02
(3,832,539 plus 316 of 11,773); (c) event 11.3 million against 3.64 (3,509,707 plus 107 of 23,841, with (c)'s ticks
and searches cut). With every unit always on the move the event form saves little or nothing; it saves only when
units move rarely.

## The tick's other costs

| What | fuel | time (Node / Chromium / Firefox) |
|---|---|---|
| a path a settler plans to a point of its land (120 of them, the view `path`, each a whole run) | median 9,579, worst 169,576; 78 of 120 a straight line (no search), 143 cells expanded at most | median 0.17 / 0.20 / 1 ms, worst 1.82 / 1.80 / 4 ms |
| the same 120 paths in the game's own JavaScript (`sim/nav.js` findPath, Node, quick experiment before the path bound) | | 3.8 microseconds a search |
| reading the units of 24 lands of 30 and writing back the tick alone (game/cfg n = 0) | 214,383 (298 a unit) | 4.29 / 4.00 / 12 ms |
| reading and writing back every land's units, no tick (quick experiment, before the path bound) | 3 a land 43,563 (605 a unit); 10 a land 126,298 (526); 30 a land 363,054 (504) | |
| the path searches of 200 ticks, all moving (quick experiment before the path bound, which adds under 2 % to the fuel of these cases: every search done twice, the difference) | (a) at least 13.7 million of 33.4 million (41 %); (c) at least 100.2 million of 258.9 million (39 %) | |

The state: 3,130 keys (3,072 of them the walk grid's tiles), 127,000 to 316,000 characters ((a) 134,943, (c)
315,555); the event form adds 49 to 59 keys (356,933 characters for (c)).

## The block rate each way holds

Two tests, in each engine. **By the work measured**: the worst block measured, doubled (a safety factor of 2 for what
a run did not show), within the block's time. **By the limits**: a run may cost its whole share (the costliest orders
come close: 6.8 of 10 million), and a share can be filled with the worst work the price test allows, 10 times the
ordinary time a unit; the ordinary time a unit of the game's work, measured here ((c), a tick a block): Node 15.1 ns,
Chromium 14.6, Firefox 26.2. So a share S holds 1 / (S x ns x 10) blocks a second. The game needs 10 ticks a second
(`CONFIG.TICK_HZ`); a way whose blocks end fewer ticks than asked needs more blocks a second (10 over the least ticks
a block ended).

| Way, case | needs (blocks a second) | by the work measured (Node / Chromium / Firefox) |
|---|---|---|
| a tick a block, (a) | 10 | 12.3 / 9.2 / 13.9: not in Chromium |
| a tick a block, (b) | 10 | 11.8 / 15.0 / 8.6: not in Firefox |
| a tick a block, (c) | 10 | 9.3 / 9.2 / 5.6: no |
| a tick a block, replay `gate` | 10 | 11.4 / 10.4 / 6.9: not in Firefox |
| a tick a block, replay `busy` | 10 | 10.7 / 10.1 / 6.6: not in Firefox |
| a tick a block, costliest orders, every land | 10 | 6.7 / 6.7 / 4.6: no |
| 5 ticks a block, (a) | 2 | 18.6 / 19.8 / 12.2: holds |
| 5 ticks a block, (b) | 2 | 8.3 / 8.5 / 5.6: holds |
| 5 ticks a block, (c) | 2 | 8.8 / 8.8 / 5.1: holds |
| 10 ticks a block, (a) | 1 | 15.9 / 16.3 / 10.2: holds |
| 10 ticks a block, (b) | 1 | 8.8 / 8.5 / 3.6: holds |
| 10 ticks a block, (c): 7 ticks ended at the least | 1.43 | 8.7 / 9.4 / 5.4: holds (its ticks and paths cut) |
| 10 ticks a block, replay `busy` | 1 | 7.9 / 7.9 / 5.2: holds |
| 10 ticks a block, costliest orders, every land | 1 | 6.4 / 6.9 / 4.5: holds |
| event, (c), the rule | 1 | 35 / 38 / 18: holds |

| By the limits | Node | Chromium | Firefox |
|---|---|---|---|
| the share that gives the game's results a tick a block (10,000,000): blocks a second | 0.66 | 0.68 | 0.38 |
| the largest share at 10 blocks a second of a tick | 662,000 | 685,000 | 382,000 |
| the largest share at 1 block a second of 10 ticks | 6,620,000 | 6,850,000 | 3,820,000 |

By the limits no way holds the game's results: a tick a block would need 10 blocks a second on a share of 382,000 at
most in Firefox, where even the start's paths come late (the table above: on 500,000 the start differs from tick 25,
by up to 21.1 units); one block a second of 10 ticks allows 3.82 million in Firefox, where the start, `gate` and
`busy` already differ a tick a block. Derived from the tables above and the price test's factor.

**What the limits would have to be.** On the chain's constants (a block 20,000,000, the rules 4,000,000, a rule's
share 500,000) the tick never stops: every run ends ok within the share and every land's orders are taken; a run
counts its whole work and a tick it cannot hold goes on at the next block (`busy`: 292 ticks in 300 blocks), and
`setup` refuses a world one of whose runs the share could not hold (README.md: the six recorded worlds may need
227,888 to 399,598 a run, so they fit; (b) 10 settlers a land may need 625,668 and (c) 1,781,508, so neither is
accepted on the default share); but the paths of the 24-land start come later than the game's. A chain that gives the
game's results a tick a block names
a share of 10,000,000 in its genesis (`makeGenesis(..., {blockFuel, ruleFuel, ruleShare})`, the defaults unchanged; the
replayed battle runs on one with a share of 10,000,000, rules of 80,000,000, a block of 100,000,000): 100 million fuel a
second of rule at 10 blocks a second. At 10 ticks a block a run must hold ten ticks within the box's limit of a call
(10,000,000): (c) ends 7 or 8 of them, and `busy` fits only with its paths cut.

**What each way changes for the player and for combat.**
- *A tick a block* is the game as it is: an order acts at the next tick, combat unchanged; it needs 10 blocks a
  second, so every node runs and checks a block every 100 ms.
- *N ticks a block*: the rule is the same, so combat and every result are the same once orders are taken at block
  boundaries; an order waits for the next block (up to 0.5 s at 5, 1 s at 10, against 0.1 s today), and the client
  animates between the states of two blocks (or runs the same rule itself to show the ticks between). A run carries N
  ticks, so the box's limit of a call bounds N times the tick (a run that cannot hold them ends fewer, and the world
  falls behind the clock), and the run's path work is shared by its N ticks.
- *An event*: a walk costs nothing between its order and its arrival, and the client draws a unit exactly from its
  path and the time; but a path is planned once, at the order, so a wall built after it does not stop the walk until
  something plans again, there is no blocked unit trying again, and the arrival is the end of the path (a tick or two
  from the game's 0.3). Combat cannot be an event: a guard, a defender, a chase and a shot ask every tick who is near,
  so a unit near a foe must be ticked again, and asking where a walking unit is costs a walk along its path. It fits
  peace, not war, and with every unit moving it costs as much as the tick (above).

## Where the time goes

- **The interpreter, not the store's host work or the digest.** The box's run is 79 to 97 % of a block; the digest is
  0.07 to 2.5 ms; applying the writes nothing. Firefox is 1.7 to 1.8 times slower than Node and Chromium a unit of
  fuel (26.2 against 15.1 and 14.6 ns).
- **Inside the run, in fuel** ((c), a tick a block, all moving): path searches at least 39 % (quick experiment);
  reading and writing the units back about 28 % (504 of the mean 1,797 fuel a unit a tick: quick experiment); the rest,
  about a third, the steps, the timers, `plotAt`, the checks of combat and of what changed.
- **Paths** are the worst blocks and set the share: a search is 0.36 ms in the box (Node, the mean of a whole run of
  the view, before the path bound) against 3.8 microseconds in the game's JavaScript, about 95 times (each view run
  also pays the run's fixed cost, so the search alone is less: `BACKLOG.md`); 16 of them make a 0.9 to 4.3 million fuel
  tick in the recorded situations, and the costliest orders fill a run's path work.

## What would buy the most (not built)

1. **A path search built into the box**, priced by the cells it expands, over the walk grid kept as a value of the
   store: the game's own search is about 95 times faster than the same search in Era (3.8 microseconds against 0.36
   ms a whole view run, both measured); it is at least 39 to 41 % of the fuel of all moving units, nearly all of the
   worst blocks, what sets the share the game's results need, and what makes the event form's orders dear.
2. **Reading and writing a value by part** (a field of a record, an element of a list, kept in the store), so a tick
   rewrites only what moved: reading and writing every unit is about 500 fuel a unit a run (measured), 28 % of a
   tick of (c); half of it is the rewrite of the units that did not move.
3. **A larger budget for a rule that runs at every block** than the box's limit of a call (10,000,000, a constant of
   the box: a new version, not a genesis parameter): with it N ticks a block holds (c) and `busy` at 10 ticks with
   the game's paths; without it, a run of 10 ticks shares 8 million of path work, and (c) ends 7 or 8 ticks a block.
4. **A faster engine** (delivery 8): every row above scales with the time of a unit of fuel; the study measured its
   WebAssembly candidate from 1.25 times (a needs tick) to 11 times (a path search a land) faster than the
   interpreter's prototype (`blockchain/study/REPORT.md`, "What the speed means"; not measured here).

## The recommendation

Today's interpreter keeps the game's results for movement and combat of 24 lands only on a share of 10 million fuel a
run, a tick a block, and that share priced at the price test's margin holds 0.38 to 0.68 blocks a second against the
10 the game needs. By the work measured, without that margin, one block a second of 10 ticks holds every case in the
three engines, the costliest orders included (4.5 blocks a second in Firefox; (c), beyond today's game, ends 7 or 8
ticks a block and holds at the 1.43 blocks a second that needs), and a tick a block holds neither (c) nor the
costliest orders, and (b), `gate` and `busy` not in Firefox. So the verdict "needed" rests on the price test's margin and on the families not yet
measured (crafting, gathering, needs, building, the market), not on the measured speed alone: **the WebAssembly
engine of delivery 8 is needed before the game moves onto the chain (row 9)**, the game should run at one block a
second of 10 ticks on a genesis that names its fuel, and a path search built into the box would buy more than the
engine alone and is worth its own proposal before delivery 9.
