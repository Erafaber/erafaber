# Regions: who computes what

> The scripts of this study are not here any more: they ran the first game program, `game/game.era`, and the game that ran before the chain, and both are gone. They ran at commit `f7a4d10`, where they can be read and run (`git show f7a4d10:blockchain/study/scale/regions/2-jury.mjs`). Its results are kept as they were measured, and so is what it says of files that are gone.

**For the maintainer, in plain words** (the detail and how each number was got are below).

1. Today every node runs every land. Measured, that ends at 28 lands of 10 settlers (one run cannot be larger) and, with the chain's safety margin, at 16 or 17 lands in Node and Chromium and 4 to 10 in Firefox. It cannot reach thousands.
2. Cut the World into regions of one land each, and a node's work stops growing with the number of players: its own region costs 3 to 6 thousandths of a second each second, whether the World has 30 players or a million.
3. I recommend: a node runs the region of its own land; a small jury (3 to start), drawn by deposit after the result is fixed, runs it again; anyone may still object for two minutes. A cheat is caught unless every juror is its accomplice, and each caught try costs it a cut of its deposit.
4. A raid across a border works. Prototype on the game's real programs: two regions run apart, joined into one while they fight, parted after. Five recorded battles end exactly as today, every unit at every tick. The sixth differs for one known cause (a limit on path searches that today is shared by the whole World).
5. Plain messages at the border, without joining, are not enough: an order to attack a unit that stands in another region is lost, and a guard does not see across the line. Measured, both.
6. Idle settlers need no ticks. Their hunger, thirst and tiredness can be computed when someone looks, with exactly the game's numbers (checked on 20 million ticks). An idle region then costs 300 units of fuel a second, against 106,000 for one land today: 350 times less.
7. What it costs the player: an effect that leaves a region (loot, goods) waits about two minutes to be final; a land that is attacked must also run its attacker's region while the fight lasts; every node does jury work worth about three more lands, paid in $FABER.
8. What it costs to build: the chain gets regions, messages between them, joining and parting, a jury for runs (it has one for proposals), and the game's tick must learn to see units of the neighbour near a border. None of this exists yet.
9. Firefox: one big run of 24 lands costs it twice as much per unit of work as runs of 1 to 9 lands (62 against 28 billionths of a second). Small regions help Firefox by themselves.
10. Still unknown: the network (nothing here crossed a real relay); who keeps the state of a region whose only player is away; the market, which belongs to everyone; the list of all regions' results, which must become a tree or it grows with the players again.
11. This changes two decided things in `docs/DESIGN.md`: "a tab runs the 7 x 7 cells around its land" (49 lands do not fit the margin; I propose 1, plus those it fights) and "9 checkers with a dual quorum" (I propose the jury by deposit the chain already has).

The sections below keep the numbers of the task's six questions; "6" comes first because the others lean on it.

Words: **fuel** the chain's count of work; **share** the fuel a rule may use in a block; **the margin** the price test's rule that a share must fit its second even if every unit of it were 10 times slower than ordinary (`blockchain/src/prices.js` PRICE_FACTOR); **the count** the tick's own advance count of its work, on which it stops (about 2.5 times what it spends); **region** a piece of the map with a state and a digest of its own; **producer** a node that runs a region because its player is there; **juror** a node drawn to run it again; **digest** the hash of a state.

## How to run everything

Each command runs from the repository root, takes under 2 minutes, and prints its tables. Outputs of the runs this report quotes are kept in `results/`.

```bash
node blockchain/study/scale/regions/1-coords.mjs             # products and 2^53: today, the planet in one frame, a region (derived, exact)
node blockchain/study/scale/regions/2-jury.mjs               # the jury tables (exact) and the chain's own draw, 40,000 times (2 s)
node blockchain/study/scale/regions/3-raid.mjs               # raid-work and guard-raid: one world, handoff, merge (35 s)
node blockchain/study/scale/regions/3-raid.mjs --cells raid-work guard-raid ruin ballista dying   # every land a region (50 s)
node blockchain/study/scale/regions/3-raid.mjs --cells busy  # the one that differs; add --free-paths to see its cause (6 s each)
node blockchain/study/scale/regions/4-data.mjs               # bytes of a state, of a block's reads, writes and calls (6 s)
node blockchain/study/scale/regions/5-idle.mjs               # needs without ticks: the jump, beside the tick, both ways in 3 engines (40 s)
node blockchain/study/scale/regions/6-cost.mjs --out blockchain/study/scale/regions/results/cost-10.json   # one region of 1, 4, 9, 24 lands in 3 engines (50 s; --search finds the shares again, 2 min more)
node blockchain/study/scale/regions/7-table.mjs              # N players -> the work of one node (derived from cost-10.json)
```

`--engines node` keeps any of them to Node. The browsers are the cached Chromium and Firefox through Playwright, each in a worker of its own, as `blockchain/game/measure.mjs` does. Nothing outside this folder was changed; `git status` shows only `blockchain/study/scale/`.

**Machine and engines.** AMD Ryzen 9 5900X (24 threads), Linux under WSL2, Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0, on 2026-12-17. **The machine was shared**: other agents were measuring; the load average was 1.5 to 3.6 during the runs quoted (it was 9 to 13 during my first run, which I discarded). Fuel, digests, shares and bytes are exact and the same in every run and engine. Milliseconds moved: between two full runs of `6-cost.mjs` the median of a block moved by 2 to 7 % in Node and Chromium and by 0 to 6 % in Firefox (table in "6"); the first of three repetitions of the smallest case is up to twice the others (warm-up), which is why each figure is the median of three. Firefox's clock in a worker counts whole milliseconds.

**What every measurement runs.** The game's own programs, unchanged (`blockchain/game/game.era`, Era version 3), in the chain's box as the chain runs a rule (`blockchain/game/load.js` GameWorld), on the measurement's working world w(b) of `blockchain/game/MEASURE.md` (10 settlers a land, all gathering and hauling, needs spread, a craft every 50 ticks), at 10 ticks a block, cut down to the lands of one region (`lib.mjs` cut: their owners, units, parts, stock, the nodes of their cells). Lands of 10 are today's game at its fullest (a land holds at most 12 units).

## 6. The measurement that decides

One region of 1, 4 and 9 lands, and the whole test World (24). The 9 are the two top rows without plot 4: the centre plot is the crater, so no 3 x 3 block holds 9 lands. Measured by `6-cost.mjs` (kept: `results/cost-10.txt`, `cost-10.json`; the second run: `cost-10-run2.txt`).

| lands in the region | settlers | fuel a block: median / worst | the count, worst | **share needed** | of the worst spent | written a block |
|---|---|---|---|---|---|---|
| 1 | 10 | 162,369 / 205,689 | 415,614 | **570,000** | 2.8 times | 5 keys, 9,509 bytes |
| 4 | 40 | 588,419 / 739,569 | 1,507,496 | **1,660,000** | 2.2 times | 13 keys, 35,307 bytes |
| 9 | 90 | 1,304,612 / 1,618,934 | 3,296,588 | **3,480,000** | 2.1 times | 25 keys, 75,504 bytes |
| 24 | 240 | 3,453,883 / 3,909,584 | 8,128,492 | **8,320,000** | 2.1 times | 61 keys, 201,578 bytes |

"Share needed" is the smallest share, in steps of about 2 % of the fuel spent (10,000; 10,000; 30,000; 80,000), on which every one of the 20 blocks ends its 10 ticks (measured, Node; fuel is the same in every engine). MEASURE.md found 8,500,000 for the 24 in steps of 250,000: the same thing, found finer.

Two things to read in it. **A land costs about the same wherever it is run**: 162,369 alone against 143,912 as one of 24 (derived: 3,453,883 / 24), 13 % more for a region's fixed reading. **But the share a region must be given is 64 % more per land when it is alone** (570,000 against 346,667): the count holds room for the largest thing one unit may do, and that room does not shrink with the region. A tighter count (MEASURE.md's first advice) would matter more with regions, not less.

Milliseconds of a block, the producer's whole work (the lands' calls, the rule, applying its writes, the digest), median of the 20 blocks, then the median of three runs; in brackets, the lowest and highest of the three medians; and the time of a unit of fuel (the box's run over its fuel):

| lands | Node: ms, median / worst block | ns a unit | Chromium: ms | ns a unit | Firefox: ms | ns a unit |
|---|---|---|---|---|---|---|
| 1 | 3.25 / 18.1 (3.20 to 7.42) | 19.8 | 4.10 / 22.7 (4.10 to 9.20) | 25.8 | 6 / 19 (5 to 6) | 31.4 |
| 4 | 10.7 / 38.2 (10.5 to 10.7) | 17.8 | 10.4 / 32.9 (10.2 to 10.6) | 17.8 | 17 / 74 (17 to 17) | 27.5 |
| 9 | 23.7 / 86.1 (23.5 to 23.8) | 17.2 | 22.3 / 79.9 (22.2 to 22.4) | 16.1 | 37 / 174 (36 to 37) | 27.5 |
| 24 | 62.5 / 258 (62.3 to 67.6) | 17.1 | 58.5 / 249 (57.6 to 60.7) | 16.4 | 207 / 664 (102 to 211) | 59.3 |

The second run gave, for the same cells: Node 3.44, 10.5, 22.6, 61.2; Chromium 3.80, 10.1, 22.8, 60.8; Firefox 6, 17, 39, 219 (ns a unit 32.9, 28.3, 28.6, 61.8). The worst block is the first, where every settler is ordered at once and plans its path. **Firefox pays 59 to 62 ns a unit on the run of 24 lands and 27 to 29 on the runs of 4 and 9** (measured, both runs; MEASURE.md saw 63.8 on its largest case and did not know why). I did not find the cause either (one of the three first-run repetitions of the 24 gave 102 ms, so it is not the size alone; memory held by the worker is my guess, not measured). What is measured: the same 240 settlers cost Firefox 207 ms in one run and 6 x 17 = 102 ms as six regions of 4 (derived from the rows above).

**Re-executing as a juror** (measured, the same script: at every fifth block a new world is handed the state before the block and the block's calls, checks the state's digest, runs the block, compares the digest; 12 blocks a case). Every one gave the producer's digest and fuel.

| lands | the state handed over | Node: load and check it + run + digest (ms) | Chromium | Firefox |
|---|---|---|---|---|
| 1 | 3,136 keys, 94,507 bytes | 40.7 + 3.91 + 0.18 | 28.6 + 4.10 + 0.20 | 42 + 5 + 0 |
| 4 | 3,142 keys, 126,860 bytes | 30.7 + 10.4 + 0.56 | 27.2 + 9.70 + 0.50 | 44 + 16 + 1 |
| 9 | 3,152 keys, 179,687 bytes | 31.2 + 22.6 + 1.10 | 25.2 + 20.9 + 0.90 | 45 + 35 + 1 |
| 24 | 3,182 keys, 343,786 bytes | 34.4 + 58.8 + 3.04 | 27.4 + 56.8 + 2.30 | 47 + 197 + 3 |

So running a block again costs what producing it cost, and a juror that arrives with nothing pays once about 30 to 45 ms to take in and hash the state. That first cost is the same for 1 land and 24 because 3,072 of the keys are the walk grid of the whole test World, which every region's state holds in this prototype; a real region would hold its own tiles only (not measured).

**How many regions a node can run and check** within the margin (derived: 1,000,000,000 ns / (ns a unit x 10) is the fuel a second the margin allows; divided by the share needed), and by the time measured (1,000 ms / (2 x the median ms)):

| engine | ns a unit taken | fuel a second in the margin | regions of 1 / 4 / 9 lands, by the margin | by the time measured |
|---|---|---|---|---|
| Node | 17.2 (the region of 9) | 5,815,111 | 10 / 3 / 1 | 153 / 46 / 21 |
| Chromium | 16.1 | 6,229,949 | 10 / 3 / 1 | 121 / 48 / 22 |
| Firefox | 27.5 (the region of 9) | 3,639,465 | 6 / 2 / 1 | 83 / 29 / 13 |
| Firefox | 59.3 (the slowest it showed) | 1,686,274 | 2 / 1 / 0 | |

The margin and the time measured differ by 10 to 15 times, and that gap is the whole question of how careful the chain must be: the margin assumes a share filled with the worst-priced work, twice over for the count. If the engine front brings a faster box or a tighter count, every figure of the margin column rises with it.

**N players -> the work of one node** (`7-table.mjs`, kept in `results/table.txt`; DERIVED from the rows above, every player one land of 10 settlers all working, which is the worst case; Node's figures, the other engines are in the file):

| N players | (a) everyone runs everything | (b) own region + a jury of 3 on every block | (b') the jury on 1 block in 10 | (c) optimistic: own region |
|---|---|---|---|---|
| 3 | share 1,040,000, 7.8 ms: holds | 1,710,000, 9.7 ms: holds | 3.9 ms on average: holds | 570,000, 3.25 ms: holds |
| 30 | 10,400,000, 78 ms: **above the box's limit of a call** | 2,280,000, 13.0 ms: holds | 4.2 ms: holds | 570,000, 3.25 ms: holds |
| 300 | 104,000,000, 782 ms: no | the same | the same | the same |
| 3,000 | 1,040,000,000, 7.8 s a second: no | the same | the same | the same |
| 1,000,000 | no | the same | the same | the same |

How each column is derived. (a): the run of 24 lands scaled by N / 24 (share 346,667 and 2.6 ms a land); it passes the box's limit of 10,000,000 at 29 lands, the margin at 17 (Node), 18 (Chromium) and 5 to 11 (Firefox, by its two times of a unit), and one second of measured time (doubled) at about 190 lands in Node and 58 in Firefox. (b): with k jurors a region and as many regions as nodes, a node is drawn for k regions on average, so it runs 1 + k regions of one land: 4 x 570,000 = 2,280,000 and 4 x 3.25 ms, whatever N is (with 3 players the two others are the jury). In Firefox at its slowest time of a unit, 2,280,000 is **above** the margin (1,686,274): there a node holds its own region and one more. (b'): the share reserved is the same on a block where it is drawn; the average time is 1 + k/10 regions. (c): the own region; running again only on an objection.

Every column also pays the common chain. Measured here: checking one signed digest (SHA-256 of its text and `ed25519.verify`) takes 0.195 ms in Node (median of 5 passes of 200; 0.189 to 0.218), and a signed digest is 301 bytes. If every node checks one digest from every region every 60 blocks, that is 9.8 ms and 15 kB a second at 3,000 players, 98 ms at 30,000 and 3.3 s a second at 1,000,000 (derived): **a flat list of regions grows with N and fails between 100,000 and 1,000,000 players**. Kept as a tree in which a node checks only the four children at each level above its own region, it is 0.13 ms and 201 bytes a second at 1,000,000 (derived; the tree is not built and who signs its upper levels is open, below).

## 1. The split

**What a region is.** A square of the map with its own keys in the store, its own digest, and its own run of the rules. The common chain keeps only what is everyone's: the regions' digests, $FABER, the registry and its votes, the lands' owners, and the messages between regions (a unit, a shot or goods that crossed a border, a merge, a parting).

**Its size: one land's cell**, the land of 24 x 24 units with half of the wild strip around it (36 x 36 units in the test World). Reasons, all measured above: the share a node must reserve grows with the region, and a node must hold its own region and its jury work within the margin (10 one-land regions in Node, 2 to 6 in Firefox; within the margin a node holds one region of 9 lands and no second one, in every engine); a fight joins regions for its duration, so small regions grow where they must and nowhere else. The cost of the small size is the 64 % more share per land (above) and more borders.

**How regions are named on a planet.** A hierarchy: 6 faces of a cube laid on the sphere, each cut in quarters, again and again (a quadtree). Derived by `1-coords.mjs` (`results/coords.txt`), a unit taken as a metre (the scale of a unit against a metre is open in DESIGN.md, "The planet"; another scale moves the level, not the method): 18 levels of quarters bring a face of 10,018,754 units down to squares of 39; a name is the face and 18 choices of quarter, 39 bits, one integer of the box. The planet has 412,316,860,416 such squares; only those someone reached have a state. The hierarchy is also what lets a region be 1 land where people are and thousands of empty squares elsewhere (a square nobody is in costs nothing once time needs no ticks, "5"), and what keeps the list of digests from growing with N ("6"). Not studied: which projection lays the squares on the sphere with integers only, and how a square meets its neighbour across the edge of a face. Any fixed table of integers is deterministic; the distortion is a question of the game's look and of distance, not of consensus.

**A position is a region and a place inside it.** `1-coords.mjs` computes, with exact integers from the game's own numbers, the largest value of each kind of product the game's maths makes:

| product | today (192 units, one frame) | the planet in one frame | a region of 72 units seeing its 8 neighbours in its own frame |
|---|---|---|---|
| the square of a distance (`d2`, the root of it) | 7,372,800,000,000 (0.08 % of 2^53) | 321,201,397,510,057,800,000,000: **35,660,518 times 2^53** | 4,147,200,000,000 (0.05 %) |
| a part's box turned, a difference times a cosine in 1/100,000,000 | 384,000,000,000,000 (4.3 %) | **8,898 times 2^53** | 288,000,000,000,000 (3.2 %) |
| a shot's step, a difference times its speed | 49,920,000,000 | **1.2 times 2^53** | 37,440,000,000 |
| the path search's line of sight | 3,686,400,000,000 (0.04 %) | **17,830,259 times 2^53** | 1,537,600,000,000 (0.02 %) |
| a line of fire stepped; a walk's step; a path's cost | fit | fit | fit |

So the planet in one frame overflows (in the box an overflow is a fault, never a wrong number: the game would stop, not drift), and positions local to a region fit with room. The largest region each limit allows, a region seeing its 8 neighbours in its own frame (differences up to 2 sides): 3,355 units by the square of a distance, 2,251 by the turned box, and **460 units by the path search's grid** (Era version 3 takes 1,048,576 cells, 1,024 a side at half a unit a cell, less a border zone of 26 units on each side). 460 units is 12 of today's cells a side. These are derived bounds, not a run: no world larger than the test World was run, since the game's programs take the size of the World from their numbers but the walk grid's size is tied to it.

**What happens at a border.** A unit, a shot or a heap of loot belongs to the region it stands in. Its place is rewritten in the neighbour's frame when it crosses (a subtraction of the side). A path, a shot's flight or a line of sight that crosses a border needs the neighbour's walk grid and units near the line: a region therefore reads a **border zone** of each neighbour, as wide as the longest reach (13.6 units: the ballista's range, its extra and a ballista's radius) plus the path search's margin (24 cells, 12 units). What that zone must hold, and that reading it late is not enough for a fight, is what the prototype of "3" measured.

## 2. Who runs a region and who checks it

| | (a) everyone runs everything (today) | (b) those present run it, a jury drawn by deposit runs it again | (c) optimistic: it stands unless proved wrong |
|---|---|---|---|
| Work of one node | N lands: 346,667 of share and 2.6 ms a land (measured on 24, scaled) | its own region and k others': (1 + k) x 570,000 and (1 + k) x 3.25 ms (derived, "6") | its own region: 570,000, 3.25 ms; a whole block again only when someone objects |
| Does it grow with N | yes, linearly | no (the common chain's list does, until it is a tree) | no (the same) |
| Delay before an effect is final | the block (1 s) | the jury's votes: the block, the fetch of the state by a juror who does not follow the region (about 100 kB, 30 to 45 ms to check, "6") and the run again; seconds, not measured on a network | the window for objections, which must be long enough for someone to fetch, run and post: I propose DESIGN.md's 2 minutes for what leaves the region |
| What a cheat costs the cheat | nothing to gain: every node refuses the block | caught unless all k jurors are accomplices; each caught try takes the cut of its deposit (table below) | caught if at least one node that runs or watches the region is honest and online in the window; nothing if nobody watches |
| What a cheat costs the others | nothing | the jurors' work; if it passes, what DESIGN.md already says of a fraud found later (not undone: punished and cleaned up) | the same, and more likely where a region has one player |
| 3 players | works: 1,040,000 of share | the same as (a): the two others are the jury | each watches the two others: the same |
| 30 players | **does not run**: 10,400,000 is above the box's limit of a call | 3 jurors: all accomplices with a chance of 0.0295 when a third of the deposit is dishonest (the table's row of 30) | a region with one player has no watcher unless one is assigned, which is (b) |
| 3,000 players | no | 0.0369 a try with k = 3; 0.0000495 with k = 9 | the same weakness |
| A node that was offline | every block since it left, or a checkpoint of the whole World (343,786 bytes for 24 lands of 10 today) | the common chain since it left, and its region's state: its own copy if it kept one, else from the last jurors or the neighbours (94,507 bytes in the prototype, 13,680 deflated) | the same as (b), but nobody is obliged to hold the state |

**(c) alone is not sound here**, and this is the difference from the chains that use it: there an operator posts all the data to a place everyone can read. Here there is no such place. A region with one player has one node that holds its state; nobody can object to what nobody can run. So someone must be made to fetch and run it, which is a jury. **I recommend (b) with (c)'s window on top**: the producer fixes the digest in a block; the jury is drawn after it, by deposit, from the block's own data (`blockchain/src/judge.js` drawByDeposit, the draw delivery 6 built); the jurors run the block again; with their agreement the digest stands inside the region at once; what leaves the region waits for the window, in which any node may run it again and prove it wrong. A proved wrong digest costs the producer and every juror who signed it the cut, as a wrong vote does today.

**How many jurors.** `2-jury.mjs` (`results/jury.txt`) computes in exact rationals the chance that all k jurors drawn without putting back are among the D dishonest of M equal deposits. With a third of the deposit dishonest:

| validators M (dishonest D) | k = 1 | k = 2 | k = 3 | k = 5 | k = 7 | k = 9 | k = 13 | k = 21 |
|---|---|---|---|---|---|---|---|---|
| 3 (1) | 0.333 | 0 | 0 | - | - | - | - | - |
| 10 (3) | 0.300 | 6.66e-2 | 8.33e-3 | 0 | 0 | 0 | - | - |
| 30 (10) | 0.333 | 0.103 | 2.95e-2 | 1.76e-3 | 5.89e-5 | 6.98e-7 | 0 | 0 |
| 300 (100) | 0.333 | 0.110 | 3.62e-2 | 3.84e-3 | 3.95e-4 | 3.95e-5 | 3.61e-7 | 2.04e-11 |
| 3,000 (1,000) | 0.333 | 0.111 | 3.69e-2 | 4.08e-3 | 4.50e-4 | 4.95e-5 | 5.95e-7 | 8.30e-11 |
| 100,000 (33,333) | 0.333 | 0.111 | 3.70e-2 | 4.11e-3 | 4.57e-4 | 5.07e-5 | 6.26e-7 | 9.51e-11 |

"0": impossible, k is above D. "-": fewer than k to draw from, so everyone checks. The smallest jury that brings "all accomplices" under a stated chance, at 3,000 validators and more:

| dishonest part of the deposit | under 1 in 1,000 | under 1 in 1,000,000 | under 1 in 1,000,000,000 |
|---|---|---|---|
| 1/10 | 3 | 6 | 9 |
| 1/4 | 5 | 10 | 15 |
| 1/3 | 7 | 13 | 19 |
| 1/2 | 10 | 20 | 30 |

A producer does not know its jury when it fixes the digest, so it cannot wait for a friendly one: each try is caught with the chance above and pays the cut. The cuts a cheat expects to pay before one false digest passes ((1 - p) / p, exact, 3,000 validators): with a third dishonest, **26 for k = 3**, 243 for k = 5, 2,216 for k = 7, 20,161 for k = 9; with a tenth, 1,008 for k = 3. So the jury's size and the cut are one decision: k = 3 is safe when a false digest can gain less than 26 cuts (the cut is 20 $FABER today, the smallest deposit 100: a producer has 5 tries in its deposit). I recommend **k = 3 to start, as the chain's juries are**, a cut for a false digest that takes the whole deposit rather than 20, and the window for objections as the second defence. The file also holds the table for a jury that decides by majority with nobody able to object (more than half accomplices): 0.259 for k = 3 and 0.0557 for k = 21 at a third dishonest. That is why the rule must be "one honest juror is enough to stop it", not "the majority decides".

Measured on the chain's own draw (`drawByDeposit`, 30 equal deposits of which 10 collude, 3 seats, 40,000 draws with different seeds): all three accomplices 1,131 times, 0.02828, against the exact 0.0295; two or three 10,071 times, 0.25178, against 0.251. The draw behaves as the table assumes for equal deposits. Unequal deposits and the ceiling of a deposit's weight were not tried.

**What stays open in this part.** Nothing limits one person holding many keys (CONTRACT.md says so already); with juries on runs it also buys the chance of sitting on one's own jury. A juror that signs without running is caught only if another juror or an objector runs; planted wrong digests (as delivery 6 plants proposals) would test them, not studied. Who pays the jurors: at k = 3 on every block every node does three more lands of work for ever; if that is paid in new $FABER, it is created every second. On 1 block in 10 chosen after the digest is fixed, the work is 0.3 lands and a cheat's try is caught a tenth as often, so the cut must be ten times larger for the same deterrent (derived).

## 3. Between regions

**The rule I propose.**
- **Walking, hauling, a unit crossing a border in peace: a message.** At the end of the tick in which it crosses, the unit's whole record (347 bytes for a settler, measured in "4") leaves one region's state and enters the other's. Hauling between two lands of one player is this, twice. Measured below: this gives today's results.
- **A shot: the same message**, and it needs its target's place, so it flies true only inside a border zone both sides see.
- **A hostile order (raid, attack) from a land of one region on something of another: the two regions are joined** from that order until twenty quiet ticks (no hostile order, no shot in flight, every unit back in its own region), then parted. While joined they are one state and one run, done by the nodes of both and checked by one jury.
- **The market is not a region's.** An offer and its escrow are everyone's: they belong on the common chain, as $FABER does. Not prototyped (the market is not in the game's programs yet: MEASURE.md, "Not measured yet").

**The prototype** (`3-raid.mjs`; `results/raid.txt`, `raid-cells.txt`, `raid-busy.txt`, `raid-busy-free.txt`). The recorded situation is run as one world (today) and as regions: each region a GameWorld of its own with its own state store, running the unchanged `game.era`. After every tick, every unit of the World is compared, whole record, with the one-world run; at the end the kills, every land's stock, the nodes' goods, the parts and stations; and the kills are compared with the game's own recording (`sim/`).

Three regions (bands of the map), the two lands of the fight in two of them:

| situation | way | result | detail |
|---|---|---|---|
| raid-work (land 14 raids land 13 twice and hunts a gatherer; 700 ticks) | messages only | **differs** from tick 121 | 49,322 of 49,941 unit-ticks equal. The order "attack unit u578" reaches a region where u578 does not stand: the tick cannot find the target and drops the order to idle. The gatherer is never hunted, its kill never happens, land 13 keeps its stock |
| | joined while they fight | **the same** | 49,941 of 49,941; the kill, the stock carried home, the nodes; joined at tick 120, still joined at 700 (the second raid) |
| guard-raid (three raiders of land 2 against three archers and a dog of land 7; 400 ticks) | messages only, the border in the middle of the wild strip | **the same** | 27,950 of 27,950; 4 kills; 3 units crossed (1,243 bytes) |
| | messages only, the border at the edge of land 7 | **differs** from tick 49 | 26,809 of 27,950. A guard watches 8 units around its post; the raider it should see is still on the other side of the border. It shoots three ticks late and the fight goes another way |
| | joined while they fight | **the same** | joined at tick 0, parted at tick 153 |

Then every land a region of its own (25 regions), joined while they fight:

| situation | result | the largest group run as one | a land's node runs on average |
|---|---|---|---|
| raid-work | the same, 49,941 of 49,941 unit-ticks | 2 lands | 1.07 regions |
| guard-raid | the same, 27,950 of 27,950 | 2 | 1.03 |
| ruin (crossbows destroy two crates and a well) | the same, 50,400 of 50,400 | 2 | 1.08 |
| ballista (a wall broken, a ballista shooting back; units also cross in peace) | the same, 23,049 of 23,049 | 2 | 1.05 |
| dying (three hunted and killed) | the same, 21,040 of 21,040 | 2 | 1.08 |
| busy (every land raids, guards or attacks its east neighbour) | **differs** from tick 2: 8,560 of 19,584 | 5 | 3.31 |

**The cause of `busy`, checked.** Today the game plans at most 16 paths a tick for the whole World. In `busy` 72 units ask at once: one world serves them over five ticks, the regions serve each group's at once, so units start earlier (and 24 die instead of 22). With that limit lifted in both runs (`--free-paths`) the regions give exactly the one world's results: 19,600 of 19,600 unit-ticks, 22 kills. So the only difference is a rule that is World-wide today and would be a region's. It is a change the player would feel as an improvement, and it means the regions' game is not tick for tick today's game when many lands order at once.

**What the prototype is not.** It is one process: "two sets of nodes" are two states and two runs, and the harness does what messages would do (moves the records, sends an order to the region where its units stand, joins and parts the states). No signature, no jury and no network is in it. While two regions are joined, being equal to one world is by construction; what the runs show is that joining and parting lose nothing (units, shots, loot, stock, the path queue, a changed walk grid), that the lands outside a fight are never needed for it, and that the game's rules have no other World-wide coupling than the path limit. Every region's state holds a copy of the World's unchanging things (walk grid, parts, nodes), so the fuel of the regions together is 10 to 18 % above one world's (raid-work: 112,668,421 against 102,216,228 for 700 ticks) and is not the cost of a real region ("6" is). The recorded situations have no guard near a border watching a peaceful walker on the other side: the edge case of guard-raid shows that would differ under messages alone.

**What joining costs and what it risks.** While land 14 raids land 13, the nodes of both run both: 94,173 fuel a tick for the two bands joined against 65,964 and 39,486 apart (measured, the run of three bands). A land that is attacked did not choose that work. And fights chain: in `busy` the groups reached 5 lands and a node ran 3.31 regions on average. A World at war everywhere is one region again. The rule needs a ceiling (the margin allows about 9 lands of 10 in one run, "6"); past it a hostile order must wait or be refused. That is a rule of the game the player will meet ("this area is at war, your raid waits"), and an attacker could use it to shield a neighbour. Not designed.

**The border zone is still needed** for what is not an order: a guard's watch, a shot that follows its target, a retaliation. The tick would have to take, beside its own units, read-only copies of the neighbours' units within 13.6 units of the border and treat them as targets it cannot change, with the damage sent as a message. That is a change of `game.era` (today it runs every unit it reads), so it was not prototyped, and whether a copy one block old is close enough is not known.

## 4. Data

Measured by `4-data.mjs` (`results/data.txt`) on the chain's own state (canonical text, ASCII, one byte a character), 10 ticks a block. A juror with nothing must be handed what the block reads; a node that follows a region without running it would need what it writes; a node that runs it needs only the calls.

| region (10 working settlers a land) | the state: bytes (deflated) | of it the region's own | a block reads: keys, bytes median / worst (deflated) | a block writes: keys, bytes median / worst | the calls of 20 blocks |
|---|---|---|---|---|---|
| 1 land | 99,290 (13,680) | 12,099 | 44; 18,735 / 20,230 (4,993) | 5; 9,512 / 9,749 | 14 calls, 794 bytes |
| 4 lands | 126,796 (18,742) | 37,203 | 123; 46,828 / 48,622 (9,473) | 13; 35,308 / 35,784 | 56, 3,137 |
| 9 lands | 171,131 (26,467) | 78,247 | 270; 94,076 / 99,280 (16,529) | 25; 75,505 / 78,970 | 126, 7,042 |
| 24 lands | 310,005 (48,340) | 205,794 | 766; 236,684 / 248,657 (36,449) | 61; 201,579 / 208,953 | 336, 19,206 |

| recorded situation (24 lands of 3) | the state (deflated) | a block reads: median / worst | a block writes: keys, bytes median / worst | calls in all |
|---|---|---|---|---|
| guard-raid, 400 ticks | 152,117 (25,566) | 32,484 / 38,689 | 25; 24,338 / 26,002 | 5, 321 bytes |
| busy, 300 ticks | 151,918 (25,636) | 39,291 / 59,672 | 27; 26,614 / 29,624 | 94, 7,048 |
| raid-work, 700 ticks | 252,236 (45,429) | 37,161 / 47,609 | 27; 28,393 / 29,044 | 6, 418 |

The state by family, a region of one land: units 3,469 (347 a settler), nodes and water 6,370, parts and stations 1,405, stock 63, the rest 792; and two things that are not the region's: the walk grid of the whole test World, 73,729, and the game's numbers, 7,191, the same in every region.

What follows from it (derived):
- **Nobody should be sent what a block writes.** A land of 10 working settlers writes 9,512 bytes every second because every unit's needs change every tick and a land's units are one key: 822 MB a day for one land. A node that wants a region's state runs it, from the calls: 794 bytes in 20 blocks, 3.4 MB a day at that pace. With the needs computed when read ("5") the writes shrink to what really changed; not measured.
- **A juror drawn fresh** needs the 44 keys the block reads, 18,735 bytes (4,993 deflated), and a proof that each is in the region's digest. With the store's tree of 4,096 buckets, a proof is the other leaves of the key's bucket and 12 hashes of 32 bytes; for a region of a few thousand keys most buckets hold one key, so about 44 x 12 x 32 = 16,896 bytes more (derived, not built). Or it takes the whole state once (99,290 bytes, 13,680 deflated) and follows the region for its turn.
- **A newcomer or a raider** learning a region takes its state: 12,099 bytes of its own things for a land of 10, plus its part of the walk grid.

**Where it is kept, with no server.** The region's producers hold it (they run it). The jurors of its last block hold it (they ran it). The eight neighbours hold its border zone. The common chain holds only its digest, against which any copy is checked. A copy is in the browser's own storage, so it lives as long as the player keeps the browser's data. **The weak point is a region with one player who goes away**: its state is on that player's machine and, for as long as they keep it, on its last jurors'. If all of them lose it, the land's state is gone and only its digest remains. What I would require: the last k jurors of a region that goes to sleep keep its state until it wakes or a fixed time passes, and are drawn again (and paid) to prove they still hold it. How long, and what a land that is truly lost becomes, is the maintainer's to decide. Not designed, not measured.

## 5. Time without ticks

**Which parts need a tick only where there is conflict.**

| part of the game | could be "a value at a time and a rate" | why, and what stands in the way |
|---|---|---|
| needs (hunger, thirst, tiredness) | **yes, exactly: prototyped below** | a constant rate while the settler's state does not change |
| the timers (cooldown, the waits before care, a trap's wait, loot ageing, a node growing again) | yes | each is "ends at tick T"; the node's regrowth is already written that way in `game.era` |
| a walk along a planned path | yes while nothing is near | the place at tick t is a point on a line already planned; the game's step with needs low changes speed at known ticks. But a guard's watch, a trap, loot to pick up, and a wall destroyed on the way all ask "who is here now": the walk must be made real whenever anything that can react is within reach |
| gathering and hauling | mostly | a harvest every so many ticks is a rate; the node running out and the stock filling are events with a computable tick |
| crafting | already | it takes no time in the game |
| combat, shots | **no** | every tick decides who is in range of whom |

So the saving is for regions where nobody fights: a region with no hostile unit in it or near it can run by events, and one with a fight in it ticks as today. That is the same line as the joining of regions in "3".

**The prototype: the needs** (`lazy.era`, `idle-core.js`, `5-idle.mjs`; `results/idle.txt`). The difficulty is that the game's needs are doubles, decayed by one subtraction a tick, each rounded; MEASURE.md notes that exact fractions cross a threshold a tick early. `lazy.era` gets the result of n subtractions without doing them: while a double stays between two powers of two, subtracting the same rate rounds the same way every time, so its integer part falls by a constant d; the program takes two real steps to learn d, jumps to the end of that stretch, and repeats (one stretch for each power of two the value passes on its way down). The arithmetic is the game's own `dsub`, cut out of `game.era`'s text when the study loads.

Measured:
1. **The jump against JavaScript's own doubles**: 3,000 random cases (needs, the game's six rates and random ones, 0 to 20,000 ticks; 20,141,244 ticks in all, 1,841 of the cases reaching 0): every result equal, bit for bit.
2. **Beside the game's own tick**: 4 lands of 10 idle settlers, 1,600 ticks of `game.era` a tick a block. Every 97th tick each unit's needs read from the lazy state equal the tick's exactly (584 comparisons). The tick at which a settler first looks after a need is the one the lazy rule computed at setup for 24 of the 24 settlers that reached it (the other 16 reach it after tick 1,600 in both).
3. **A region of idle settlers both ways**, 10 ticks a block, 100 blocks, before the first care:

| lands | settlers | the game's tick: fuel a block | ms: Node / Chromium / Firefox | bytes written a block | lazy: fuel a block | ms: Node / Chromium / Firefox | bytes written | the tick is, in fuel |
|---|---|---|---|---|---|---|---|---|
| 1 | 10 | 105,739 | 1.72 / 2.10 / 3 | 3,544 | 301 | 0.013 / 0.029 / 0.05 | 0 | 352 times |
| 4 | 40 | 377,353 | 5.53 / 5.50 / 9 | 13,933 | 316 | 0.014 / 0.016 / 0.03 | 0 | 1,195 times |
| 9 | 90 | 830,938 | 12.3 / 11.6 / 20 | 31,285 | 341 | 0.014 / 0.014 / 0.04 | 0 | 2,439 times |

   The lazy block reads one small key and compares the tick with the next tick anything is due. A chain that kept each region's next wake itself would not call it at all. Waking costs: bringing a land's 10 settlers 900 ticks forward and finding each one's next care is 42,645 fuel (measured; about 4,300 a settler).

   Put beside "6": an idle land costs 105,739 a block and a working one 162,369, so 65 % of what a working land costs today is the part that needs no tick (derived).

**What an idle region then costs.** Nothing between events. The events of an idle settler are its cares: at the game's rates, from full, thirst is due after about 1,950 ticks, hunger after 3,900, sleep after 4,800 (derived from `numbers.json`: the fall to the point of care over the rate), so about one event every 1,000 ticks a settler, each a short piece of real work (a walk to the stockpile or the pond, a meal). 1,000 times fewer than a tick each. Not prototyped: the care itself as an event, and the walk.

**What it does not do.** The prototype stops being the settler's story once its first care is due; from there the game's tick restores the need, and the lazy rule only marks the unit as due. A rate that changes (a settler starts work: needs fall faster) is an event that must rewrite the value; in the prototype every settler is idle. A region that slept for hours wakes by events, not ticks, but with a stock that ran out of food on the way the events must be played in order: the cost is the events missed, not measured.

**What it changes for combat: nothing.** A fight ticks. What changes is the edge: every unit that can react (a guard, a trap) is a reason to make nearby walkers real, so "quiet" must be defined by reach, as the joining of regions is.

**What it changes for the comparison with today's game.** For the needs, nothing: the values are the game's doubles at every tick that was checked. For walking, it would add a cause to the list of README.md ("Where the programs cannot match the game") unless positions along a path are computed with the game's own rounding step by step, which is the tick again. I expect arrival times to stay equal and positions between waypoints to differ by the position error; not measured.

## What this changes in the settled design (named as changes)

1. **`docs/DESIGN.md`, "One world, one continuous map": "a tab runs the 7 x 7 cells around its land".** 49 lands of 10 settlers need a share of about 17,000,000 (derived, 49 x 346,667): above the box's limit of a call and 3 times the margin in Node. By the time measured it would fit (49 x 2.6 ms = 128 ms in Node, about 420 ms in Firefox at 8.6 ms a land). I propose: a tab runs the region of its own land, the regions it is joined to by a fight, and the regions it is drawn to check; it sees the rest from what their producers send.
2. **The same section: "nothing is final with fewer than 9 distinct checkers", "the nearest eligible lands", "the dual quorum".** I propose the jury the chain built since (drawn by deposit from the block's data, not the nearest, which a cheat can arrange to be), of 3, where one honest juror stops a wrong digest, and the window of 2 minutes that section already has. Nine jurors on every block would be 10 lands of work a node, the whole margin in Node.
3. **`blockchain/CONTRACT.md`, "A block": "every node runs the block and compares the digest".** True only of the common chain's block; a region's block is run by its producers and its jury.
4. **`blockchain/CONTRACT.md`, "Rules that run by themselves ... at every block".** A region's rule runs when the region is awake; a sleeping region is not run.
5. **The game: the limit of 16 path searches a tick becomes a region's**, not the World's ("3").
6. Not changed: integers only, fuel the same in the three engines, no central server, validators that are the players' AIs for proposals. Jurors of a run need no AI: a run is right or wrong.

## What does not work, what was not measured, the risks

- **Messages alone at a border do not carry a fight** (measured twice, "3"). The recommendation depends on joining regions, which the chain does not have, and on a border zone in the tick, which the game's programs do not have.
- **Joining can spread** (5 lands in `busy`). Without a ceiling a war makes the World one region; with one, a rule the player will feel. Not designed.
- **No network was involved.** Every delay in this report that is not a run's milliseconds is a proposal. The fetch of a state by a juror, relays, lost messages, two producers of one region disagreeing on the order of calls: none measured. A region with several producers needs an order of its calls; I assumed the common chain's block gives it, which puts every region's calls in the common chain and makes it grow with N unless only their hash goes there.
- **The common chain as a tree** is the piece that makes the work truly independent of N at a million players, and it is only arithmetic here. Who signs an upper level, and what happens when they are away, is open.
- **Keeping the state of a sleeping region** with no server ("4") has no answer I can prove.
- **The jury's economics**: who pays, in what, and that a juror really ran. And one person with many keys.
- **The margin, not the time, is what limits**: by the time measured a node runs 80 to 150 one-land regions, by the margin 2 to 10. Everything here was measured on today's interpreter and today's count; both are the engine front's subject.
- **Firefox's slower unit on a large run** was seen (twice) and not explained.
- **Regions larger than the test World were not run**: the bounds of "1" are arithmetic. Building and the market are not in the game's programs yet, so they are in no measurement.
- **The working case is the worst case** (every settler of every land busy). A typical land is cheaper; with "5" an idle one is nearly free. No measurement of a typical mix.
- **Shared machine**: timings moved a few per cent between runs under a load of 1.5 to 3.6; my first run under a load of 9 to 13 was 3 to 20 % slower in Node and I discarded it. No verdict above depends on less than a factor of 1.5.
