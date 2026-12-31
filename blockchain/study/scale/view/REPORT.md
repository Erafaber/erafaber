# What the view needs from the regions and from the engine (study, front 3)

> The scripts of this study are not here any more: they ran the first game program, `game/game.era`, and the game that ran before the chain, and both are gone. They ran at commit `f7a4d10`, where they can be read and run (`git show f7a4d10:blockchain/study/scale/view/frame.mjs`). Its results are kept as they were measured, and so is what it says of files that are gone.

**For the maintainer, in plain words** (2026-12-17; everything below this block is the detail and how to rerun it).

1. **A look that runs at every frame does not fit today's box, and a faster engine alone will not fix it.** Drawing 10,000 things that way takes 0.25 s a frame (0.43 s in Firefox) against the 0.017 s a frame has. Two thirds of that time (almost nine tenths in Firefox) is not the program running: it is the state going in and the drawing coming out as text.
2. **Recommended: a look runs only when the thing's appearance changes, and it describes its own motion** ("legs swing, smoke rises") for the screen to play. Then the screen plays 10,000 settlers in 3.5 to 6 ms a frame and the programs run a little once a second. This is what `docs/DESIGN.md` already leaves open ("on change, not every frame"): no decision changes.
3. **For that to work, a look must be handed only what it reads.** Today every settler's record changes at every block (its hunger moves), so "run when the state changes" would run every look every second. Counting only what is drawn, 2 % to 55 % of the settlers change a block.
4. **Between two blocks, the rule should write where each walker turned** (about 15 to 20 characters a walking unit a block). The screen then shows the game's own positions to within 0.005 of a unit. A plain straight line between two blocks is off by up to 2.4 units (a settler is 0.6 wide) and cuts corners through walls.
5. **What it costs the player:** the screen is one block behind the chain, and an order shows its first movement 1 to 2 seconds after the click (today's design promised 0.5 to 1 s). **This is a change to what `docs/DESIGN.md` tells the player** and needs the maintainer's word. Guessing ahead on the screen was wrong by more than a unit in up to 17 % of the unit-seconds of a busy scene: not recommended.
6. **Whoever only looks needs half the state or less**: not the walk grid (37 % to 66 % of it). To load one land: about 4,500 characters (1,100 compressed); to follow it, 100 to 300 characters a second if only what is drawn is sent, against 4,200 to 4,500 if the chain's keys are sent whole (a land of three settlers).
7. **Seen from far**, each region gives a summary of about 130 characters (3 % of its state), made by its own look program on a machine that holds it, costing the chain nothing; and above it one record of 9 characters a region. A summary can lie to whoever looks, never to the World; the cure proposed (signed, checkable in 0.2 ms by anyone holding the region) is designed here, not built.
8. **The ground as a program works for drawing without a faster engine** if it answers a whole region in one run: 8 ms for a region's mesh, 37 ms at walking detail. A rule must not ask it point by point (one point costs as much as a settler's whole tick): the answer is kept in the state when a region is first opened.
9. **Still unknown:** how looks written by AIs will really cost (these four are stand-ins), the cost of handing drawings from the box's worker to the page, phones, the drawing side itself (out of this front), and how fast a WebAssembly engine runs a look (the engine front measures it; the need is stated at the end).

## How to rerun

All in `blockchain/study/scale/view/`, nothing outside it changed, no dependency added. Machine of every number below: AMD Ryzen 9 5900X (24 threads), Linux 6.18 under WSL2, Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0, each browser's box in a worker of its own (Playwright, the cached browsers).

```bash
node blockchain/study/scale/view/frame.mjs     # part 1: the views of 100 to 10,000 items, three engines (~45 s); --engines node --quick
node blockchain/study/scale/view/between.mjs guard-raid raid-work busy gather   # part 2 (~12 s, Node; counts and lengths, no timing)
node blockchain/study/scale/view/reach.mjs raid-work gather busy                 # part 3 (~8 s, Node; sizes, no timing)
node blockchain/study/scale/view/far.mjs gather raid-work busy                   # part 4 (~8 s, Node)
node blockchain/study/scale/view/ground.mjs    # part 5: the ground of a region's grid, three engines (~15 s)
```

| File | What it is |
|---|---|
| `views.era` | four view programs in Era (settler, tree, wall part, station) and two floors (`empty`, `echo`) |
| `ground.era` | the ground as a program: a coarse tile of data in the store and three octaves of integer noise |
| `far.era` | a region's summary as a reading entry over the game's own state |
| `core.js`, `worker.js`, `engines.mjs` | the measurements that run in every engine, and the launcher (as `blockchain/game/measure.mjs` launches) |
| `replay.mjs` | the real game tick by tick (the reference) and the Era programs at N ticks a block, on the recorded situations |

**"Measured"** means: printed by the command named, on the machine above. **"Derived"** names the measured numbers it comes from. Sizes are characters of the chain's canonical text (ASCII, so bytes); "deflated" is `node:zlib` level 6. Timings are the median of 5 repetitions. **How much they moved:** three full runs of `frame.mjs` gave, for 10,000 settler views, 257 / 259 / 266 ms in Node, 241 / 238 / 253 in Chromium, 445 / 418 / 430 in Firefox (within 4 %, 6 %, 6 %); two runs of `ground.mjs` within 3 % (Firefox 56 and 55 ms). Another agent was measuring during part of the session (load average up to 14): the timing runs reported here were made after it ended (load average 1.5 to 3.4 at their start, falling), and the first run, made at 0.4, agrees with them. Firefox's clock in a worker counts whole milliseconds: its figures below 10 ms are coarse. Parts 2 to 4 are counts and sizes of deterministic runs: they do not move.

**What the stand-ins are.** The four views are plausible, not the game's look: a settler is 6.5 records on average (body, head, legs and arms that swing, a box for each kind carried, a weapon, a health bar), a tree 3, a wall part 2.2 (cracks by damage), a station 4.7 (smoke and a glow while it works). A look an AI writes may be several times larger; every per-item figure scales with it.

## 1. The load of a frame

Measured, `node blockchain/study/scale/view/frame.mjs`: each item's view is one run of the box as a node's `view` would run it (the compiled program, the chain's limits, the state as canonical text in, the scene as canonical text out), engines warm.

| View (Node) | fuel an item | characters in / out | 100 items | 500 | 2,000 | 10,000 | microseconds an item |
|---|---|---|---|---|---|---|---|
| settler, pose computed for a phase (must run every frame) | 1,581 | 398 / 481 | 3.0 ms | 13.2 | 56.0 | 266 | 26.6 |
| settler, motion described for the screen (runs on change) | 1,719 | 398 / 625 | 2.8 | 14.3 | 55.5 | 273 | 27.3 |
| settler, pose, handed only the 9 fields it reads | 1,303 | 149 / 481 | 1.9 | 9.5 | 36.5 | 192 | 19.2 |
| tree (on change) | 842 | 82 / 302 | 1.2 | 6.1 | 23.8 | 125 | 12.5 |
| wall part (on change) | 583 | 83 / 179 | 0.8 | 4.3 | 16.2 | 90 | 9.0 |
| station, smoke placed for a phase (every frame) | 748 | 72 / 372 | 1.1 | 5.4 | 21.3 | 109 | 10.9 |
| station, smoke described (on change) | 925 | 72 / 537 | 1.3 | 6.5 | 26.0 | 133 | 13.3 |
| floor: a settler's state in, nothing out, no work | 539 | 398 / 2 | 1.1 | 4.9 | 21.7 | 114 | 11.4 |
| floor: a settler's state in, a record of its size out | 945 | 398 / 373 | 1.8 | 8.8 | 34.0 | 180 | 18.0 |

| 10,000 items, ms | Node | Chromium | Firefox |
|---|---|---|---|
| settler, every frame | 266 | 253 | 430 |
| settler, on change | 273 | 262 | 488 |
| tree | 125 | 120 | 230 |
| wall part | 90 | 80 | 146 |
| station, every frame | 109 | 104 | 200 |
| floor, state in and a record out | 180 | 169 | 377 |
| the settler's view in plain JavaScript, canonical text in and out (`src/canon.js`) | 227 | 196 | 322 |
| the same with the engine's own `JSON.parse` / `JSON.stringify` | 41 | 38 | 49 |
| the same on values (no text at all) | 4.5 | 2.9 | 7 |
| 100 settlers a run (`settler:many`), 10,000 | 208 | 196 | 408 |
| the screen playing 10,000 settlers' scenes made on change (65,167 parts, plain JavaScript) | 3.5 | 3.9 | 6 |
| a cache of 10,000 looked up by id, the state's text compared | 1.8 | 1.8 | 1 |

The plain JavaScript twin gives the box's values exactly (checked on 2,000 items, both entries, in the three engines). Time grows in a straight line with the items: the per-item cost is the whole story.

**Where the time goes** (derived from the rows above, Node): of a settler's 26.6 microseconds, 11.4 is taking its 398 characters in (the first floor), about 6.6 is writing the scene out (the second floor less the first), and about 8.6 is the program itself (636 fuel at 13.5 ns). In Firefox: 26.4 in, 11.3 out, about 5 the program, of 43.0. So **the text at the box's door is 68 % of a view's run in Node and Chromium and 88 % in Firefox**, and an engine of any speed that keeps that door gains at most 1.5 times (1.14 in Firefox). The same view on values, with no text, runs 60 to 90 times faster (plain JavaScript, the best a compiled engine could reach).

**Against a frame of 16.7 ms**, giving the views half of it (8.3 ms), every-frame views (derived from the table; settler's cost):

| Items in sight | Node / Chromium today | Firefox today | speed-up needed, Node / Firefox |
|---|---|---|---|
| 100 | 2.5 to 3 ms: fits | 5 ms: fits | none |
| 500 | 13 ms: does not | 24 ms | 1.6 / 2.9 |
| 2,000 | 50 to 56 ms | 86 ms | 6.7 / 10.3 |
| 10,000 | 240 to 270 ms | 420 to 490 ms | 32 / 52 to 59 |

That is: **at most 0.83 microseconds an item, door included, for 10,000 items** (today 26.6; Firefox 43). It needs a value interface for views (below) and an engine 10 to 20 times faster on the program itself (8.6 microseconds to under 0.5); the engine front measures whether a candidate reaches it.

**Which must run every frame, which on change.** Nothing needs to, if the scene carries its motion. Of the four: the tree and the wall part depend on the state alone. The settler and the station depend on time only through a cycle (a swing, smoke rising, a glow beating): `settler:scene` and `station:scene` return the same parts with the cycle described (`a: {k: "swing", amp, per, at}`), 9 % and 24 % more fuel once, and then the screen plays them: measured 3.5 to 6 ms a frame for 10,000 settlers in a plain loop. `docs/DESIGN.md` already lists "how a part moves over time" among the primitives. What cannot be described as a cycle or a track (a look that depends on the exact tick in an irregular way) is the only case for an every-frame view; none of the four needed one.

**"On change" of what: the finding that matters.** Measured, `reach.mjs`, 10 ticks a block, 72 units on 24 lands:

| Situation | units whose record changed a block | whose drawn fields changed (place, state, load, weapon, health in tenths) | whose shape changed (place and facing left to the screen) |
|---|---|---|---|
| `raid-work` (most lands idle) | 71 of 72 | 2.8 (4 %) | 1.7 (2 %) |
| `busy` (walks, raids, fights) | 64 of 72 | 38 (53 %) | 15 (21 %) |
| `gather` (every land gathering) | 72 of 72 | 40 (55 %) | 35 (48 %) |

Every unit's record changes at every block because its needs decay at every tick. A cache keyed by the item's state, its digest or a version of its key therefore misses for every unit every second: 10,000 units cost 273 ms a second in Node and 488 in Firefox (derived: the on-change row), a quarter to a half of one core for nothing. Keyed by what the view reads it is 2 % to 55 % of that; with the item's place and facing applied by the screen from the state (the scene in the item's own coordinates), 2 % to 48 %. The remaining half in `gather` is the load a settler carries growing at each harvest: a view that draws "carrying" in three sizes and not by the exact count would cut it again (not measured).

**The frame cost both ways, 10,000 units in sight** (derived): every frame, 266 ms a frame in Node, 430 in Firefox: impossible. On change, the screen's own playing, 3.5 to 6 ms a frame (measured, plain JavaScript; a drawing layer that moves instances on the graphics card would do better: out of this front), and once a block 0.02 to 0.55 x 10,000 x 27.3 microseconds = 5 to 150 ms in Node (9 to 270 in Firefox), in the box's worker, off the frame. At 150 ms a second the worker is busy 15 % (27 % in Firefox): it holds, with a view of today's size, and it does not hold a look ten times larger for 10,000 units without the value interface.

**Batching** many items in one run saves 22 % (208 against 266 ms): the per-run overhead is small, the text is the cost.

## 2. Between blocks

Measured, `node blockchain/study/scale/view/between.mjs guard-raid raid-work busy gather`. The reference is the real game run tick by tick (`sim/`, read through `blockchain/game/situations.mjs`): the fixtures of `blockchain/test/game/` keep a snapshot every 20 or 25 ticks only, so the study records every tick itself. The Era programs run at 10 ticks a block on a share of 10,000,000; at the blocks themselves their positions are the game's within 0.0044 of a unit (measured; `gather` has two lands that part, as `game/README.md` lists, up to 0.76). The rule at 10 ticks a block and at a tick a block gave the same positions at every block (0 differences). The errors below are on the 9 ticks between two blocks, over the unit-blocks in which the unit moved, in world units (a settler's radius is 0.3; it walks 3.5 units a block).

| What the screen draws between blocks | `guard-raid` (34 moving unit-blocks): mean / p99 / largest | `raid-work` (122) | `busy` (1,021) | `gather` (1,518) | added to the state |
|---|---|---|---|---|---|
| nothing: the last block's position | 1.55 / 3.15 / 3.15 | 1.49 / 3.15 / 3.15 | 1.53 / 3.15 / 3.15 | 1.22 / 3.15 / 3.60 | 0 |
| (a) a straight line between two block states | 0.11 / 0.70 / 0.88 | 0.14 / 1.08 / 1.40 | 0.14 / 0.88 / 1.68 (2.45 over all units) | 0.28 / 1.19 / 1.40 | 0 |
| (b') walked on along the path the state holds, ahead of the chain | 0.31 / 2.80 / 2.80 | 0.32 / 3.07 / 3.77 | 0.23 / 2.80 / 5.60 | 0.45 / 2.84 / 3.90 | 0 |
| (c) a track written by the rule, exact to the rounding | 0.0003 / 0.0013 / 0.0013 | 0.0011 / 0.0044 / 0.0045 | 0.0008 / 0.0030 / 0.0043 | (0.0047 / 0.14 / 0.76: the two parted lands) | 19.6, 13.0, 14.8, 18.5 characters a moving unit a block |

**(a) Interpolating.** Needs nothing from the chain. It is wrong where a unit turns a corner, starts or stops inside the block: up to 1.4 to 2.45 units, which draws a settler through the corner of a wall. And the screen is one block late by construction: it can only draw the walk from block h to h + 1 after h + 1 arrived. **What the player feels when ordering** (derived from `blockchain/CONTRACT.md`: the rules run at the start of a block, before its orders, one block a second): the order waits 0 to 1 s for its block, the unit first moves in the next block's run, and that block's state is the first to show it: **the first movement appears 1 to 2 s after the click** (1.5 on average), plus the network, and ends one block after the chain says it ended. `docs/DESIGN.md` ("One world, one continuous map") told the player 0.5 to 1 s. The cheap cure is a mark the screen draws at once (the order's target, the unit acknowledging): a view of mine, no chain work.

**(b) Running the rule ahead on the screen.** Not built in full. What was measured is its cheapest form, (b'): the screen walks each unit on along the path its state already holds (`pa`, `pi`, the speed by its needs), with no walls, no fights, no new paths. When the next block arrived the guess was off by more than 0.1 of a unit in 0.5 % (`guard-raid`), 1.1 % (`raid-work`), 17.3 % (`gather`) and 23.2 % (`busy`) of the unit-blocks, and by more than a whole unit in 12 % to 17 % of them in the last two: the unit visibly jumps back or sideways once a second. The full form, the same Era rule run locally, would be right about everything but other players' orders, and costs what a node of those regions costs (derived from `game/MEASURE.md`: 21 ms a block in Node and 75 in Firefox for 72 working units, in the box's worker), plus the walk grid and the neighbours' state that a looker otherwise does not need (part 3: 3,650 characters a region more). A wrong guess then looks the same: a snap when the block disagrees. It buys back the 1 to 2 s only for the player's own units.

**(c) The rule writes enough to animate exactly.** Prototyped as data, not as a changed rule (`game.era` is not this study's to change and is near its 65,536 characters): the track is built from the rule's own tick-by-tick positions (the same rule run a tick a block) as the ticks of the block at which the straight walk changed, each `[tick, dx, dz]` from the block's start, and its canonical text is counted as the unit's record would grow. A unit that stands or walks straight adds nothing. Measured: 13 to 20 characters a moving unit a block; over all units 17 to 503 characters a block, 0.07 % to 2 % of the units' own records (24,000 to 29,000 characters a block for 72 units); writing it would cost 28 to 792 fuel a block (derived: 3 a value and 1 a character, `LANGUAGE.md`) against 724,000 to 1,330,000 the rule spends. Allowing 0.01 of error saves a fifth of it, 0.1 two fifths. With it the screen draws the game's own positions (error 0.0045, which is the programs' own distance from the game), still one block late.

**Not prototyped for (c):** the tick of an attack, of a shot's flight, of a harvest's swing and of a death. A unit that dies inside a block was still drawn for 8 to 102 ticks in all over a replay (measured): the death's tick belongs in the same track. Each is a tick number or two beside the unit; the measurement here is of movement only.

**Recommended:** (c) for what moves, with (a) as what a screen does when a track is absent; the order acknowledged at once by the screen; (b) not built.

## 3. What must reach whoever looks

Measured, `node blockchain/study/scale/view/reach.mjs raid-work gather busy`: the state of the recorded worlds as the chain keeps it (24 lands of 3 settlers; a region is a plot with the wild strips beside it, 36 units a side).

| Keys (`raid-work`, the world with its goods) | keys | characters | of the state | whoever looks needs it |
|---|---|---|---|---|
| the walk grid `game/n/<k>` | 3,072 | 91,270 | 37.1 % | no: it is made from the parts and the nodes, and only a path search reads it |
| a region's nodes with their goods `game/r/<k>` | 25 | 87,634 | 35.7 % | yes |
| a land's units `game/u/<plot>` | 24 | 24,893 | 10.1 % | yes |
| parts and stations `game/b/<plot>`, stock `game/s/<plot>` | 49 | 2,932 | 1.2 % | yes (small: building is not in these programs yet) |
| the blocking nodes, node -> region | 2 | 28,607 | 11.6 % | no: copies and indexes for the rule |
| the numbers, owners, water | 3 | 10,045 | 4.1 % | once |
| shots, loot, the rule's own | 7 | 322 | 0.1 % | shots and loot yes |

Whoever looks needs 51 % of the state (`gather` 52 %; `busy`, a world without goods, 21 %: there the walk grid is 66 %). **The walk grid is most of the keys (3,072 of 3,182) and the looker does not need it**, unless the screen guesses ahead (2b).

**To load** (measured): one region, median 4,467 characters (4,225 to 5,647), 1,032 deflated; 9 regions 38,274 (6,893 deflated); 25 regions 115,459 (19,162); once for the world 10,045 (3,655). A region's nodes are 78 % of it: some 50 trees, rocks, bushes and veins with their goods.

**To follow, a block (a second)**, median / most:

| Regions followed | units | the changed keys whole, as the chain keeps them | deflated | only the changed fields of changed units and nodes | deflated | only the fields that are drawn | deflated |
|---|---|---|---|---|---|---|---|
| 1, `raid-work` | 2 | 4,179 / 4,677 | 1,093 / 1,256 | 374 / 646 | 204 / 342 | 149 / 307 | 116 / 201 |
| 9 | 23 | 11,551 / 12,207 | 1,646 / 1,915 | 2,243 / 2,688 | 388 / 567 | 197 / 507 | 132 / 250 |
| 25 | 71 | 28,312 / 28,968 | 2,556 / 2,832 | 6,437 / 6,882 | 551 / 735 | 197 / 507 | 132 / 250 |
| 1, `gather` | 3 | 4,457 / 4,577 | 1,126 / 1,179 | 399 / 669 | 196 / 319 | 102 / 323 | 74 / 189 |
| 9 | 24 | 29,425 / 36,243 | 5,855 / 7,225 | 3,258 / 5,397 | 1,005 / 1,228 | 774 / 1,984 | 288 / 576 |
| 25 | 72 | 93,102 / 114,776 | 17,261 / 21,400 | 9,841 / 16,240 | 2,418 / 2,874 | 2,392 / 5,990 | 625 / 1,436 |
| 25, `busy` | 48 | 26,320 / 29,540 | 3,189 / 3,601 | 8,002 / 16,519 | 1,410 / 2,654 | 1,972 / 6,089 | 665 / 1,559 |

Three things make the whole keys dear, each a matter of how a region keeps its state:
- **One key holds all of a land's units**, and each unit's needs change every tick: every land's units are sent whole every second (345 characters a unit) though 4 % to 55 % of them changed anything that is drawn.
- **One key holds all of a region's nodes** (3,500 characters): one tree harvested sends them all.
- **Shots and loot are one key for the world.**

Sent as changed fields the units cost about 137 characters a unit a second (derived: 9,841 / 72), almost all of it the three needs and the health as doubles; sent as what is drawn, 3 to 33.

**For lands of 10 settlers** (today's limit is 12), derived by the units' share: 25 regions followed cost about 90,000 to 310,000 characters a second whole, and about 8,000 as what is drawn. The first is too much for a relay to carry to every looker; the second is not.

**The cost of the saving, stated plainly:** a key sent whole can be checked against the chain's state digest; a field or "what is drawn" cannot, by itself. A looker who follows by changed fields trusts whoever sends them until it loads the keys again, unless the region's state is laid out so that what is drawn is its own keys (below, requirements).

## 4. Seeing from far

**Proposed levels** (a region of 36 units; sizes measured by `far.mjs` where marked):

| Level | What is drawn | What reaches the looker | Size |
|---|---|---|---|
| 0, near (up to about 25 regions) | every item by its own view | the region's drawn state, then its changes | 4,500 characters to load (1,000 deflated), 100 to 2,400 a second for 25 (measured, part 3) |
| 1, a region as 6 x 6 cells (hundreds of regions) | per cell: bare, trees, rock, water, other, built, and how dense; the cells with units | the region's summary | 131 characters (82 deflated alone, 26 among 25): 2.8 % of its state (measured) |
| 2, a region as one mark (tens of thousands) | its dominant kind, how much is built, how many units, owned or not | one record a region, made from level 1 by whoever looks or relays | 9 characters; 25 deflate to 29 to 48, so 1 to 2 bytes a region (measured) |
| 3, the planet | the ground alone, and where lands are | nothing of the state: the ground program at a coarse step (part 5), and an index of owned regions | derived: 1 bit a region |

**Prototype of level 1** (measured, `node blockchain/study/scale/view/far.mjs gather raid-work busy`, Node): `far.era` is a reading entry over the game's own keys. A run costs 8,673 fuel (most 10,665) and 0.16 ms (p99 0.39); in `busy`, a world without goods, 3,914 fuel and 0.06 ms. Its result changed in 0.5 (`raid-work`), 8.0 (`gather`) and 8.3 (`busy`) of 25 regions a block, almost always because a unit crossed a cell; without the units' cells, 0.1, 2.4 and 0. The level-2 record changed in 0, 0.014 and 0.83 of 25 regions a block. So following 400 regions at level 1 costs, at the worst measured rate, 400 x 0.33 x 131 = 17,000 characters a second with the units, 5,000 without (derived): the units' cells should be sent less often than the ground (every tenth block), or left to level 0.

**Who makes the summary, who pays, can it lie.**

| Where it lives | Who pays | Can it lie | Verdict |
|---|---|---|---|
| in the consensus state, written by the region's rule | every node, every block: 25 x 8,673 = 217,000 fuel a block for today's world, 17 % to 30 % on top of the rule's 724,000 to 1,270,000 (derived from the measured run and `between.mjs`'s fuel a block), unless the rule keeps it up piece by piece | no | too dear as measured; possible only for level 2 and only kept up as things change |
| **a view of the region's program, run by a machine that holds the region, when asked** | the machine asked: 0.16 ms; the chain nothing | yes, to whoever looks: it is not under the state digest | **recommended**, with the check below |
| computed by whoever looks | the looker: it must load and follow every region it sees (400 regions: 1.8 million characters, then 0.4 to 1.5 million a second: derived from part 3) | no | does not scale past level 0 |

Being a view, the summary is a fixed function of the region's state at a block: the program is in the registry, improved by a jury like any view. **The check proposed, not built:** whoever serves a summary signs it with the block's height and the region's digest; anyone who holds the region reruns the view (0.16 ms) and a signed summary that differs is a proof against its signer. A looker asks two holders when it matters. A lie changes only what one looker sees from far; before a unit acts on a region the node loads it at level 0, under the digest. This needs each region to have a digest of its own (a requirement on the region design) and something to lose for the signer (the validators' deposit exists; binding it to served summaries is a new rule, named here as open).

## 5. The ground as a program on a real-size Earth

`ground.era` is a stand-in of plausible cost: a tile of 17 x 17 heights of coarse data in the store for each region, interpolated, plus three octaves of noise on integers for the detail below the data ("generated the same way in every tab"), and a kind (water, sand, grass, forest, rock, snow) from the height and two more noises. It runs at planet coordinates near 4e11 (the Earth's 40,075 km in 1/10,000 of a metre is below 2^53; the scale of a unit against a metre is open in `docs/DESIGN.md`, a unit is taken as a metre here). Measured, `node blockchain/study/scale/view/ground.mjs`:

| One run for a region's grid | points | fuel | Era ms: Node / Chromium / Firefox | plain JavaScript, the same values | characters out |
|---|---|---|---|---|---|
| 17 x 17 (the data's own points) | 289 | 160,822 | 2.1 / 2.1 / 2 | 0.32 / 0.33 / 0.2 | 1,861 |
| 33 x 33 (a mesh) | 1,089 | 601,783 | 7.8 / 7.9 / 7 | 1.1 / 1.1 / 0.6 | 6,990 |
| 73 x 73 (the walk grid's cells of 0.5) | 5,329 | 2,940,993 | 36.5 / 36.6 / 31 | 5.2 / 5.3 / 2.8 | 34,187 |
| 97 x 97 | 9,409 | 5,192,713 | 63.6 / 66.0 / 56 | 9.0 / 9.7 / 4.9 | 60,340 |
| a point a run, 1,000 points | 1,000 | 2,428 each | 32 / 30 / 52 | | |

552 fuel and about 7 microseconds a point inside a grid run; 2,428 fuel and 30 to 52 microseconds for a point asked alone (the tile is read again each time). Plain JavaScript on the same integers gives the same values 7 times faster (11 in Firefox).

**What a view of the ground needs.** Per frame: nothing. The ground of a region does not change (what players did is state laid over it), so its mesh is made once when the region comes into sight and kept. Per region: one grid run, 7.8 ms for a 33 x 33 mesh in today's box. Coming to a place with 25 regions in sight is 195 ms of the worker's time (derived), spread over the first second; walking the camera brings 5 new regions a region's width, 39 ms. **Today's interpreter is enough for the near ground**, on one condition: the entry answers a grid in one run (a point a run is 4.4 times dearer a point, and 1,089 runs for a mesh would be 35 ms).

**From far it is not enough as written.** Pulled back over 400 regions, even the coarsest grid a region is 400 runs of 2.1 ms = 0.84 s (derived), and each reads another tile. The ground program must take a step as large as the looker wants and have its data in levels (a tile that covers 2, 4, 8 ... regions a side), so that a far view is one run of 1,089 points (7.8 ms) whatever the area. This is a requirement on how the ground's data is kept, not on the engine.

**Must it be an Era program?** Yes where a rule reads it (is this point walkable, what does this ground hold): then every node must get the same answer, and it is consensus work. The measurement says how: a rule must not ask per unit per tick (552 to 2,428 fuel a point, against about 2,000 to 2,700 for a unit's whole working tick: derived from `MEASURE.md`'s 1,912,709 for 720 units). It asks once, when a region is first used: 2,940,993 fuel for the walk grid's 5,329 cells (29 % of a call's limit; 37 ms), written into the state (3,650 characters a region, measured in part 3) and from then on read like today's walk grid. On an Earth of land regions (derived: 149 million km2 of land / 1,296 m2 a region = 1.15e11 regions) only the regions someone reached are ever kept, which is the design's own "explored little by little".

**A native fast path for drawing?** The twin in plain JavaScript shows what one buys (7 to 11 times) and what is wrong with it: it is a second program that must give the first one's values for ever, and the ground is a rule of all that players improve by vote. Drawn ground that differs from the ground the rules use is worse than slow ground (a unit walks through a drawn rock). So: no hand-written twin; the screen's ground comes from the same program through the same engine, one grid a run, and gains whatever the engine front's candidate gains. The need is modest: the near ground works today; a faster engine only shortens the 195 ms of arriving somewhere.

## What does not work, and what was not measured

- **Every-frame views of more than about 500 items** do not fit today, in any engine, and no engine speed fixes it alone (part 1).
- **A cache by the item's state** is useless for units as the game's programs keep them (part 1).
- **Following regions by whole keys** costs 4,000 characters a second for one land with three settlers (part 3).
- **The track (2c)** was built by the study's own code from the rule's positions, not written by a changed rule; its bytes are measured, its fuel derived. Attacks, shots, harvests and deaths were not prototyped.
- **The full (2b)**, the rule run ahead on the screen, was not built; only its cheapest form was measured.
- **The far view's check** (signed summaries) is a design; only the summary itself and the cost of rerunning it were measured. Levels 2 and 3 are sizes, not drawings.
- **Not measured at all:** the cost of handing scenes from the box's worker to the page; the drawing itself (out of scope); phones and Safari; a WebAssembly engine on these views (the engine front); views written by AIs; real relief data (the tile here is made up); building with free-form parts (not yet in the game's programs: a land with 600 parts will weigh far more than the 1,400 characters of parts measured here: derived from the limit of 600 parts a land and about 80 characters a part, some 48,000 characters to load).
- **The scenes have no agreed shape**: the records here (`s`, `p`, `d`, `c`, `f`, `a`) are the study's own. The list of drawing pieces is another front's.

## Requirements this front puts on the region design and on the engine

**On the region design (how a region keeps its state)**

1. **What is drawn changes apart from what only the rules read.** A view is handed only the fields it reads (a declaration beside the view, or state laid out so). Measured gain: the units a block whose look must be made again fall from 100 % to 2 % - 55 %; a view's run from 26.6 to 19.2 microseconds.
2. **A thing's needs must not rewrite its record every tick** (kept as a value at a tick and a rate, read when needed), or sit in a key of their own. They are why every unit changes every block; they are also 137 characters a unit a second to whoever follows. (The same change removes most of the tick's writing, which `MEASURE.md` puts at 18 % of a block: the engine and region fronts own that side.)
3. **A moving thing's record carries its track of the block**: the ticks at which its straight walk changed, with the offsets: 13 to 20 characters a moving unit a block, at most 9 knots; and the tick of its attack, harvest or death (not measured; a few characters each). Error then 0.0045 of a unit against 2.45 for a straight line.
4. **The scene is in the item's own coordinates**; where it is and faces comes from the state by a fixed convention, applied by the screen. (Units whose view must run again in a busy block: 53 % to 21 %.)
5. **One key a thing, or a few things**, not one key a land's units or a region's nodes: a tree harvested sends 3,500 characters today. And shots and loot belong to their region.
6. **A looker's load of a region is at most about 5,000 characters (1,300 deflated) and its following at most about 100 characters a unit that changed a second**; the walk grid and the rule's indexes (49 % to 79 % of the state) are never part of it and should be keys a looker can leave out.
7. **Every region has a digest of its own**, so that a region can be loaded, followed and its summary checked without the rest of the World.
8. **Every region's program has a far view**: a reading entry that returns a summary of at most about 150 characters (measured 131; 8,673 fuel; 0.16 ms), with its unmoving part (ground, buildings) apart from its units, and a level above of about 10 characters a region. It is not consensus state. Served signed with the block's height and the region's digest.
9. **The ground program answers a grid in one run, at any step**, with its data in levels (a tile for 1, 2, 4, ... regions a side); a rule reads the ground once a region (about 2,900,000 fuel for 5,329 cells, 3,650 characters kept) and never per unit per tick. The budget of a call (10,000,000) holds a grid of at most about 18,000 points at this cost.
10. **Named change to `docs/DESIGN.md`:** the player is told that an order shows its first movement 1 to 2 s after the click and that the screen runs one block behind the chain (it says 0.5 to 1 s today). Nothing else here changes a decision.

**On the engine (the box as it runs views; the consensus box is not asked to change)**

1. **A door for views that passes values, not canonical text.** A view never enters a block: its result needs no digest and no canonical text. Today the text is 18.0 of 26.6 microseconds a settler (Node), 37.7 of 43.0 (Firefox). Target: under 0.5 microseconds in and out for a state of 400 characters and a scene of 6 records.
2. **Views on change, at today's item counts, need no speed-up**: 10,000 units, half of them changing a block, are 150 ms a second of the worker in Node and 270 in Firefox. They need (1) to carry looks ten times larger.
3. **Views at every frame, if they are ever wanted:** at most 0.83 microseconds an item, door included, for 10,000 items in half a frame; that is 32 times today's run in Node, 30 in Chromium, 52 to 59 in Firefox; for 2,000 items 6.7 and 10.3 times; for 500 items 1.6 and 2.9. Of the program itself (8.6 microseconds for 636 fuel): 10 to 20 times. This front recommends not depending on it.
4. **Many items in one run** must stay possible and cheap (measured: 100 units a run saves 22 %), and a view's fuel stays bounded as any run's is: a look that loops for ever must end the same way on every screen, though its fuel is no one's cost but the looker's.
5. **The ground: no speed-up needed for the near view** (7.8 ms a region's mesh; 195 ms to arrive among 25 regions). Any gain of the engine on integer arithmetic (plain JavaScript is 7 to 11 times faster here) shortens arrival; a second, hand-written ground for drawing is refused (two programs that must agree for ever).
6. **Firefox is 1.7 to 1.9 times slower than Node and Chromium on views** (not on the ground's arithmetic, where it is the fastest): the door costs it most (26.4 microseconds to take a settler's state in, against 11.4). The value door matters most there.
