# The measurement: does today's interpreter hold the game?

**For the maintainer, in plain words.** Two tests are used below. "By the time measured": a block's measured time,
doubled for safety, fits in the time a block has. "By the margin": the chain's price test (`prices.js`) allows work up
to 10 times slower than ordinary, so the fuel a node must keep room for has to fit even at 10 times the measured time of
a unit of fuel. In Node and Chromium.
- **Does one computer run the whole World in time?** Yes, by the time measured: one block a second of 10 ticks, 24 lands of 10 settlers working, take 39 ms in Node and 56 in Chromium (worst 57 and 118; 2026-12-23). A land holds at most 12 units.
  **With lands that see and fight each other** (row 9d): 39 ms in Node, 39 in Chromium and 2,843,000 fuel at work; all 24 lands of 3 at war,
  20 and 22 ms. Full lands (10 to 12 settlers) fighting do 1 to 5 of their ten ticks a block: their fight is slower, not cut ("Lands at war").
  **With needs computed when read** (row 10, 2026-12-24): 36 and 34 ms and 2,395,000 fuel at work; lands that rest, 12 settlers each, 1.4 ms and 74,000 fuel instead of 1,801,000.
  **With building** (row 11a, 2026-12-24): a land that builds nothing pays under 1 % more; 25 parts on a land of 575 cost 165,000 fuel in one order.
  **With the market** (row 11b, 2026-12-25): a land that has nothing there pays under 1 % more; the dearest request costs its land 73,897 fuel and the keeper 8,978 to 21,027 of the 24,000 a message has.
- **Not measured yet:** Firefox (no node of the World on the chain).

## A block, faster (delivery chain-faster, 2026-12-31)

Row 12d (`blockchain/CONTRACT.md`). `node blockchain/test/replay-measure.mjs --from W,B --code DIR`: the blocks after a copy of a World of 24 lands, 120 of lands at work and 40 of lands that build, save plans and trade all the time, run by a node opened from
the copy; "before" is commit `4ca5ce8` on the same blocks, taking turns with this tree. One computer (AMD Ryzen 9 5900X, WSL2), nothing beside it, three passes, one run; ms a block of the second and third pass. Every head is the recorded one.

| ms a block | before: median, mean, worst | now | times | heap before, now |
| - | - | - | - | - |
| at work, Node 26 | 25.3, 25.8, 56 | **15.4**, 15.7, 64 | 1.64 | 39, 26 MB |
| at work, Chromium 159 | 22.9, 22.9, 37 | **13.2**, 13.2, 26 | 1.73 | 20, 12 MB |
| building all the time, Node 26 | 69.1, 70.4, 102 | **39.0**, 40.0, 92 | 1.77 | 65, 37 MB |
| building all the time, Chromium 159 | 60.1, 60.4, 81 | **35.0**, 35.5, 55 | 1.72 | 36, 19 MB |

**The bound of the row holds**: the median at most 1/1.3 of the commit's, in both engines and on both. In the first pass, while the engine still compiles: 16.1 and 14.7 ms at work (27.7 and 22.7), 41.6 and 39.4 building (72.7 and 67.5). The heap is the node, its blocks and what the box keeps, after its garbage was collected.
**An hour away** (computed, 3,600 blocks): 48 s of running blocks in Chromium for lands at work instead of 82, 2.1 minutes instead of 3.6 for lands that build all the time. A page in use took 50 ms a block where this replay took 23 ("Several people in one World"); were that to shrink alike, its hour takes some 1.7 minutes instead of 3. The bound of 10 s for coming back does not hold yet.
**What is kept** (`src/limits.js` `READINGS`: 524,288 characters, 4,096 texts, 8,388,608 units of memory): a block at work reads 680 values, 238,000 characters, and finds 88 of 100 of them; a block of building 1,375 values, 662,000 characters, and finds 74. With a bound in characters alone these would be 89 and 76, with eight times as many 90 and 78, with a quarter 87 and 64.
Full of these Worlds' values it holds 2.4 and 2.3 MB (Node); full of the values that take the most for what they count, **3.7 MB** (short lists of small integers; empty records 3.4), 0.7 of the shortest texts.
**The least heap these blocks run in** (Node, `--max-old-space-size` in steps of 4 MB): 28 MB instead of 44 at work, 44 instead of 68 building. The relay's check took 56 and 72 MB before ("The relay runs the blocks", below), so it has more to spare within Cloudflare's 128; there it was not measured again.
**The price test** holds: the worst of a read that is never found again is 1.1 times an ordinary unit of fuel (a value read again and again but thrown out in between), the worst of all 4.1 in Node and 6.0 in Chromium, of the 10 allowed.
**What a block is made of now** (its own time, at work and building): the machine 25 and 24 of 100; values 20 and 24, of them the search for a field 8 and 5, handing out what was read 6 and 6, writing 2 and 3; SHA-256 9 and 11, the state digest 6 and 7 of them; the box around a run 8 and 6; the chain's canonical texts, wherever they are asked for, 7 and 9; the language's compiler, the signatures and the reach 3 each.

## Several people in one World (delivery chain-world, 2026-12-29)

Row 12c5b (`blockchain/CONTRACT.md`). `node blockchain/test/shared-measure.mjs --out DIR --away 60,200`: two pages in Chromium without a window and 22 more players as nodes without a page, all on one computer (AMD Ryzen 9 5900X, WSL2) with the Node relay; 24 lands at work, every one ordering; stamps of 8 bits; the scene drawn by the processor. Wall clock, one run (the brackets: another run of the same day).

| | measured | bound |
| - | - | - |
| From the click to the World on the screen, two pages | 5.1 and 7.2 s (4.3 and 5.0) | 20 s |
| From the click to a land of one's own | 11.3 and 14.2 s (11.5 and 11.8) | none |
| From an order to its effect in another page, ten orders: median, most | 0.83 s, 1.18 s | 3 s |
| Back after 60 s, from opening the page to the World on the screen | 9.0 s | 10 s |
| Back after 200 s | **14.8 s** (10.7) | 10 s |
| Back after an hour (computed: 3,600 blocks at 50 ms) | **some 3 minutes** | 10 s |
| The worker's time a block: median, 95 of 100, most | 50, 73, 107 ms | |
| The worker's memory, before and after its garbage was collected | 50 and 25 MB | |
| One page: characters a minute in and out, of the players | 3.27 and 0.12 million | |
| The same of the shelf | 52 and 0.1 thousand; the page whose copy is taken sends it, some 0.2 MB | |
| 22 people who come at once: all have a land after | 119 s (95) | none |

**The bound that does not hold** is coming back within the hour: whoever was away for less runs each block it missed, which is what makes its state its own and not the word of others. It holds to somewhat over a minute away; the page says how far it is. In a World of four lands a block takes 7.6 ms, and an hour some half a minute (computed). Since row 12d a block takes some 1.7 times less ("A block, faster", above), and the hour of 24 lands some 1.7 minutes (computed). The WebAssembly engine (row 13) alone does not bring it under the bound, for running instructions is a quarter of a block; a way that does not wait for the missed blocks is in `BACKLOG.md`.
**With real stamps** (21 bits, a World of players, three pages): shown after 2.7 to 4.5 s, the first land after 20 s; the relay killed: told after 4.5 s; started again: all as one within 40 s.
**On Cloudflare's local engine** (`test/real/chain-world.test.js`, nodes without a page): shown in 4 to 12 s, a land after 11 to 31 s, an order at another node in 0.2 s, the relay stopped: told in 4.6 to 4.9 s, back 9.5 to 10.8 s after it started.
**What a newcomer is given** (`test/shared-long.test.js`, by the paces of the link and the relay): the last 120 blocks of 24 lands at work are 1.84 million characters and take 1.8 s; of lands that build and trade all the time 6.3 million, 9.9 s; were every block as long as one may be, 31.5 million, 55 s.
**What a day costs is more than the table below says**: there a land sends an order every 8 s; a page signs its land's turn in every block. 22 lands with pages sent 1,425 messages a minute through the relay (simulated), so 24 all day are some 2.2 million messages, with the shelf's some 130,000 requests: **over the Free plan's 100,000**. About 17 lands all day fit; on the Paid plan a month of 24 is some 4 million requests, 45 cents beyond what it includes.

## The relay runs the blocks (delivery chain-shelf, 2026-12-28)

Row 12c5a (`blockchain/CONTRACT.md`). `node blockchain/relay/measure.mjs`: Cloudflare's own engine on this computer (`wrangler dev --local`, workerd; AMD Ryzen 9 5900X, WSL2), wall clock, one run. A copy of 60 blocks put and run; "waits": the longest a player's message took to come back meanwhile; memory: the isolate with both objects in it, after its garbage was collected.

| 60 blocks of | a block | the copy | characters | waits | memory |
| - | - | - | - | - | - |
| 24 lands, quiet | 19 ms | 1.1 s | 0.72 M | 164 ms | 25 MB |
| 24 lands at work | 38 ms | 2.3 s | 0.77 M | 216 ms | 29 MB |
| 24 lands that build, save plans and trade all the time | 105 ms | 6.3 s | 3.20 M | 424 ms | 50 MB |
| blocks as long as they may be | 37 ms | 2.2 s | 15.6 M | 138 ms | 25 MB |
| blocks of a whole block's fuel | 131 ms | 7.8 s | 0.78 M | 278 ms | 10 MB |

At rest 4 MB. With the garbage not yet collected up to 239 MB (the third line): the local engine sets no bound, so the least a check runs in was sought in Node with a smaller and smaller heap: 56 MB for lands at work, 72 for the third line. How it adds up below 128 MB: `relay/worker.js`, its header.
The largest honest block, of 24 lands: 12,037 characters quiet, 15,348 at work, **83,960** in the third World (median 52,814); a block may have 262,144. The states: 1.10, 1.12 and 5.48 million characters. The fuel of a block, median and most: 251,000 and 353,000; 1.03 and 1.34 million; 3.02 and 3.50 million, of 24.

**What a day costs** (`--day`: twenty minutes in simulated time, a player's order every 8 s, times 72; a message that comes in over a WebSocket counts as a twentieth of a request):

| lands, all day | players' messages | messages to the shelf | calls between the objects | requests | rows written |
| - | - | - | - | - | - |
| 1 | 99,864 | 11,520 | 5,760 | 11,329 | 4,320 |
| 10 | 223,416 | 92,088 | 5,760 | 21,535 | 4,320 |
| 24 | 416,304 | 213,048 | 5,760 | 37,228 | 4,320 |

Blocks of the real World are longer than the simulation's and take three or four more calls a copy, some 5,000 requests a day more. Computed, not measured: the relay's object is awake as long as anybody plays, 10,800 GB-s a day; the shelf's some 2.5 s for each of 1,440 copies, 450 GB-s.
- **Free plan** (a day: 100,000 requests, 13,000 GB-s, 100,000 rows written): under half of the requests, 4 % of the rows, but **87 % of the seconds**. A second relay awake all day in the same account, such as today's, would pass them. Whether an object may compute for more than 10 ms there is not known.
- **Paid plan** (5 dollars a month with 1 million requests, 400,000 GB-s, 50 million rows): a month of 24 lands is some 1.3 million requests (4 cents beyond), 337,500 GB-s and 130,000 rows. A second relay awake all month brings 324,000 GB-s more, some 3 dollars.

## The World in a tab (delivery chain-tab, 2026-12-28)

Row 12c4 (`blockchain/CONTRACT.md`). Chromium 159 without a window on the same computer (AMD Ryzen 9 5900X, WSL2), a World of one land, the worker of the page; the 3D scene drawn by the processor, but only every 5 s. Wall clock, one run of each line.

| | measured | bound |
| - | - | - |
| From the click to watching, and to the land (the first time, two Worlds) | 5.7 s, 7.7 s | 20 s |
| From opening the page to playing, a World of 600 blocks (five times) | 1.9 to 2.3 s, of which the World 0.44 to 0.49 s | 5 s |
| The same before the worker began ahead of the scene | 4.4 to 5.1 s | 5 s |
| From a move ordered to the unit that moves (six orders) | 1.3 to 1.5 s | none |
| A unit's walk of 9 m, frame by frame, six times: longest stop, longest step back | none, 1 mm (1 cm once, just after the land came) | no jump back |
| The worker's time a block, 62 blocks from block 598: median, 95 of 100, most | 14.0, 17.7, 47.1 ms | |
| `place_parts` of 4 parts and of 200, by the helper | 0.9 to 1.0 s, 6.3 to 7.0 s | 45 s |
| Saved after 660 blocks | 4.2 MB | |

In simulated time (`test/tab-world.test.js`): 200 parts in 5 s, a blueprint of 600 in 28 s; a call with no end is answered after 45 s. With the scene drawn at every frame by the processor, 4 frames a second, everything on the page comes up to 2 s later; a graphics card was not measured.

## The page and the player's AI (delivery chain-page, 2026-12-27)

Row 12c3 (`blockchain/CONTRACT.md`). 24 lands that all take a turn in every block, 60 blocks, one thread of Node 26 on the same computer (`node blockchain/test/lands-page-measure.mjs`; wall clock, one run). The bound: reading the 24 lands after a block and making all messages of one player takes no more than a third of the block's own check, 31 to 34 ms in the median, so 10 ms.

| 24 lands | turns of the block, ms, median / worst | all messages of one player | all a seat does: the same messages, and what to sign | thousand characters of messages | who comes: ms, thousand characters |
|---|---|---|---|---|---|
| 3 settlers each, at work | 20.36 / 50.53 | 1.92 / 4.66 | 2.03 / 4.56 | 17.7 / 27.9 | 1.65, 142.3 |
| 12 settlers each, at work | 43.28 / 64.7 | 4.4 / 6.5 | 4.93 / 7.09 | 63.9 / 110.5 | 2.81, 211 |
| the recorded war `busy` (2026-12-30) | 13.16 / 32.29 | 1.28 / 3.12 | 1.52 / 2.56 | 8.3 / 29.7 | 1.53, 136.1 |

| Asking first, and what reads at once | ms, median / worst of 25 |
|---|---|
| `get_land` | 0.46 / 5.85 |
| `get_world` | 0.37 / 2.36 |
| a dry run of one part | 1.74 / 3.99 |
| a dry run of 40 parts | 3.83 / 5.57 |
| a dry run of 150 parts | 12.4 / 14.03 |
| orders to three units | 0.6 / 2.1 |
| an offer | 0.58 / 0.93 |
| a craft | 0.51 / 2 |

The messages are made in the tab's worker and go to its page, not over the net; most of them are the ten `state` of the units that walk. One who comes, or comes back after a break, is sent everything once. `get_land` and `get_world` read what the page keeps already.

## Who writes the blocks (delivery chain-keepers, 2026-12-27)

Row 12c2 (`blockchain/CONTRACT.md`). A World of `worldGenesis` whose 24 lands all take a turn in every block and gather, real signatures, one thread of Node 26 on an AMD Ryzen 9 5900X (`node --expose-gc blockchain/test/keepers-measure.mjs`, with `--no-live` for all but the last line; times by wall clock, one run):

| What | measured |
|---|---|
| checking a block on chain version 8, and the same orders on version 9 | 29.7 ms and 29.4 ms (29.4 and 28.8 in a run before: no difference that can be told); no fuel |
| its text | 12,877 and 13,327 characters: two in 30 blocks carry the 24 marks, 5,113 characters when all are in one |
| going back 1 block to a branch of 2; 5 to 5; 60 to 60; 1,200 to 1,200, from the first look to the new head | 0.15 s; 0.30 s; 2.1 s; 39 s (weighing it 4, 5, 47 and 820 ms; then 32 ms a block, the longest piece of work 84 ms, and the node goes on meanwhile) |
| coming back after 10 minutes: 600 blocks | 17.8 s |
| after an hour: 3,600 blocks, reckoned from those 600 | 107 s |
| a copy of the World: its size; making it; what the shelf does to take it (`shelfTakes`: the state's digest, the block, the marks); checking and taking it in a node | 1,132,686 characters, 209,983 bytes deflated; 10 ms; 60 ms; 90 ms, then at most some 120 blocks to run |
| the storage after 1,290 blocks | 15.4 M characters of blocks (so 43 M for the 3,600 kept), 3.36 M of states, 0.34 M beside them |
| what the last 64 blocks changed, kept to be undone | 1.3 to 5.8 M characters |
| marks a land receives with 24 awake | 46 messages, 13,950 characters a minute |

**Why both ways of going back.** What a block changed (some 20,000 to 90,000 characters here, up to 137,000 in the recorded scenarios) is undone at once, but for 1,200 blocks it would be up to 150 MB. A whole state every 60 blocks costs only what changed between two: opening one takes 41 ms, then at most 59 of the node's own blocks are run again. So the last 64 blocks are undone, and from there on the states serve.
**Memory does not grow**: on a cheap World the heap is 24.2, 23.6, 24.6 and 23.8 MB after 3,600, 7,200, 10,800 and 14,400 blocks; with blocks of 600,000 characters 22.4, 23.3 and 24.5 MB while 200 million characters pass (`keepers-memory.test.js`).

## A World makes itself (delivery chain-terrain, 2026-12-26)

Row 12c1 (README.md, "A World makes itself"). Fuel, in the box; 3,000 Worlds of other seeds than the tests' for the runs and the blocks, 300 of them for the pieces:

| What | fuel, or blocks |
|---|---|
| blocks until a land can be claimed | 5, in every World |
| the dearest run of the making | 400,289 (it may use 440,000 of 500,000) |
| the dearest plot of `chain.world` (its walk grid and ponds), of that what `chain.terrain` takes to answer | 80,673, of that 13,084 |
| the dearest plot of `chain.wild` (its nodes), of that what `chain.terrain` takes to answer | 26,273, of that 18,284 |
| the World's numbers, with their reading | 45,355 |
| `chain.claims` sealing itself | 8,356 |
| a block in which nothing is due: `chain.claims`, `chain.wild`, `chain.world` | 486 + 303 + 324 = 1,113 |

By block, the dearest of the 3,000: `chain.world` 362,135, 400,289, 372,841 and 267,312 in blocks 1 to 4; `chain.wild` 342,654 and 22,324 in blocks 2 and 3.

**The turns of lands** are as they were: a quiet turn 2,932, at home 38,702, 99,488 and 114,173 for 3, 10 and 12 settlers (median), at war (`busy`) 56,133, the worst 158,128. `land.era` did not change. Fuel, ticks and bytes are the same in Node and in Chromium, and so are the two recorded heads; twenty Worlds made in both have the same state and the same genesis.

## A land given up (delivery chain-absent, 2026-12-26)

Row 12b (README.md, "A land is given up"). Fuel, in the box:

| What | fuel, or blocks |
|---|---|
| `chain.claims` in a block in which nothing is due | 486 |
| its look at 24 lands, once in 60 blocks, none past the limit | 8,908 |
| its dearest run with one plot closing; with 24; with 24 whose every key is there | 101,793; 273,141; 387,549 (it allows itself 440,000 of 500,000) |
| all its runs of one closing | 288,745 in 23 blocks |
| its messages of one closing | 5: to the land 21,638, to `chain.wild` 15,888, to `chain.market` 5,833 at the dearest |
| the dearest message found | 22,007 of 24,000 |
| a closing: one; 24 at once; 24 with every key; one with nineteen offers of twenty kinds addressed to it | 23 blocks; 41; 92; 56 |
| a land's beginning beside neighbours with palisades along the border; with twelve loads to take for each plot as well | 131,722 (row 12a: 201,465); 226,504 (275,881) |

**The turns of other lands**, blocks of ten ticks, the same Worlds with the text of row 12a (31ee358) and with today's: at home at most 0.02 % more, a quiet turn the same (2,932 fuel). At war (`busy`) the median turn goes from 55,100 to 56,133 (1.9 %) and the worst from 157,087 to 158,128, the median of a block of all 24 from 1,460,967 to 1,460,988. Any message to a land costs 1 fuel more.
Characters: README.md, "One budget". Fuel, ticks and bytes are the same in Node and in Chromium, and so are the two recorded heads.

## Lands claimed (delivery chain-claims, 2026-12-26)

Row 12a (README.md, "A land is claimed", "Names"). Fuel; a World of 24 lands given by claims alone, other seeds and names:

| What | fuel |
|---|---|
| a claim, with the message it sends | 125,800 |
| a claim refused | 3,000 to 3,400 |
| the message that draws the plot and lays the land | 23,000 to 31,500; the dearest there can be, places and names chosen for it, 55,800 (bound 60,000) |
| the land's first turn, which only calls for its nodes | 9,000 |
| its second, which takes them over and does ten ticks | 102,000 to 164,000; beside neighbours with palisades along the border 201,465, with twelve grants to take for each plot as well 275,881 (a program has 500,000 a block) |
| a change of names | 3,000 to 30,000; refused for its texts up to 27,000 |

**The turns of other lands**, blocks of ten ticks, the same Worlds with the text of row 11c (bdf8649) and with today's: every turn does the same ticks and writes the same characters.

| 24 lands | fuel of a turn, median: before | today | all turns together |
|---|---|---|---|
| 3 settlers working | 38,717 | 38,702 | -0.03 % |
| 10 working | 99,526 | 99,485 | -0.03 % |
| 12 working | 114,173 | 114,173 | -0.02 % |
| 12 idle, needs full | 2,930 | 2,930 | -0.15 % |
| 12 gathering at home | 119,055 | 119,055 | -0.01 % |
| at war (`busy`) | 55,098 | 55,100 | -0.06 % |

A land beside a claimed one pays 0.2 % more. Less is paid because a program's own keys, which it may read since it may write them, are no longer named again in its reach (`lands.js`): each pattern costs at every key. Characters: README.md, "One budget". Fuel, ticks and bytes are the same in Node and in Chromium, and so are the two recorded heads.

## A fair part for the visitor and the raider (delivery chain-fair, 2026-12-25)

Row 11c (README.md, "The work", "Rivals at one node", "Raids"). **A grove of full trees** (8 items each), 30 blocks, nine matches (three grounds, three starts): items of the keeper and a visitor, and the visitor's part (`lands-rivals-many.test.js`):

| Units a side | The game | Before (cb770fe) | Today |
|---|---|---|---|
| 1 | 225, 104 (32 %) | 227, 92 (29 %) | 217, 92 (30 %) |
| 3 | 253, 235 (48 %) | 323, 181 (36 %) | 257, 231 (47 %) |
| 6 | 253, 235 (48 %) | 37 % | 267, 221 (45 %) |
| 12 | 259, 229 (47 %) | 26 % | 262, 242 (48 %) |

Turns cut short with 12 a side: 3 where 46 were. In a grove of trees of 4, 12 blocks, 3, 6 and 12 a side together: 60, 64 at the keeper's own, 59, 57 at another land's, 52, 48 at nobody's (before: 78, 44 at the keeper's own). Every other match of "Rivals at one node" below keeps its limit.

**What it costs**, blocks of ten ticks, the same Worlds:

| 24 lands | fuel of a turn, median / worst: before | today | all turns together |
|---|---|---|---|
| 12 settlers idle, needs full | 2,998 / 53,565 | 2,998 / 53,618 | +0.02 % |
| 12 idle, needs low | 67,001 / 147,776 | 67,160 / 147,820 | |
| 12 gathering at home | 101,361 / 241,345 | 100,730 / 242,522 | -1.3 % |
| 3 gathering at home | 45,627 / 86,082 | 45,083 / 80,975 | -1.1 % |
| the recorded war (`busy`) | 55,018 / 157,100 | 55,056 / 157,027 | +0.01 % |
| 3 at work | 38,696 / 66,750 | 38,707 / 66,843 | +0.03 % |
| 10 at work | 99,316 / 180,652 | 99,432 / 179,460 | |
| 12 at work | 114,105 / 212,772 | 114,087 / 210,152 | -0.2 % |
| 3 abroad | 60,894 / 214,998 | 59,831 / 195,274 | |
| 3 abroad, two lands at a node | 63,293 / 247,315 | 58,923 / 260,603 | |
| 12 abroad | 142,548 / 346,457 | 140,766 / 341,185 | |
| 12 abroad, two lands at a node | 147,201 / 330,848 | 142,347 / 340,156 | |

**Turns of fewer than ten ticks**, 12 abroad, of 1,080: alone at the node 13 (17 before), two lands at a node 52 (61 before). Units that walk on with their ask out, without the rule that makes them wait when the turn is dear: 51 and 107, some with no tick done. Tried for that rule: 155,000, 200,000 and 250,000 fuel, with 0 to 30,000 more for each unit that left before; kept 250,000 and 20,000.
**An owner of 12 at its own nodes**: 132,634 a turn in the median alone, 142,912 beside 12 units of one land, 186,872 beside 264 of 22, with 8 turns of 27 short.
**A message that asks** (at most 24,000): one unit's 19,626 at a land and 15,365 at `chain.wild`; four 22,242 and 17,522; for nodes emptied in the same block 22,372 and 17,611; **the dearest found, 23,512**: eight asks wait and four more come, all to empty nodes (`lands-grounds-budget.test.js`; 23,531 before). Longer names cost more: eight asks waiting take 23,566 with 61 nodes and names of 5 characters, 23,876 with 55 and 9, 23,944 with 52 and 11.

**Raids** (`lands-market-bounds.test.js`, `lands-market-attacks.test.js`), of 24,000 fuel:

| Four raiders at a seller with twenty offers | before | today |
|---|---|---|
| of every good | 22,113, 8 goods | 20,383, 12 goods |
| of three goods | 16,448, all 40 | 18,044, all 40 |
| of one good | 20,385, 13 goods | 19,412, 14 goods |
| raids and requests in one message, 160 at random with full lists | 23,411 | 22,976; none fails |
| raids at twenty offers of 1 to 99,999 of every good, requests of the seller waiting or not, one land raided or two, 288 cases | not measured so | 23,106; none fails |
| nine gold behind nineteen offers of every other good: 1, 4, 8 raiders | none of it | all 9: 13,656, 20,946, 19,844; not opened yet 11,988, 19,315, 19,779 |

The keeper's dearest run of each kind: an offer 10,801, an accept 21,741, one of an offer that is gone 9,342, a cancel 10,456, a decline 16,570.
**Time** of the block of 24 lands, median / worst: 12 abroad with two lands at a node 49 / 86 ms in Node, 47 / 78 in Chromium; 12 at work 43 / 49 and 38 / 45. Fuel, ticks and bytes are the same in both in every turn, and so are both recorded heads.
**The source**: `land.era` 65,024 characters (512 left), `world.era` 61,119 (4,417), `market.era` 28,248 (37,288); the others as below.

## The market (delivery chain-market, 2026-12-25)

The figures of row 11b's text; what row 11c changed is above.

Row 11b (README.md, "The market", "Blueprints"). **A land that has nothing at the keeper pays under 1 % for it.** The text of the commit before (4843430) and today's, in the same Worlds, blocks of ten ticks:

| 24 lands | fuel of a turn, median / worst: before | today | the change |
|---|---|---|---|
| 12 settlers idle, needs full | 3,136 / 53,666 | 2,998 / 53,565 | -4.4 / -0.2 % |
| 12 idle, needs low | 67,113 / 147,888 | 67,001 / 147,776 | -0.2 / -0.1 % |
| 12 gathering at home | 101,942 / 241,928 | 101,361 / 241,345 | -0.6 / -0.2 % |
| 3 gathering at home | 45,850 / 86,287 | 45,627 / 86,082 | -0.5 / -0.2 % |
| the recorded war (`busy`) | 55,120 / 157,012 | 55,018 / 157,100 | -0.2 / +0.1 % |
| 3 at work | 38,839 / 66,893 | 38,696 / 66,750 | -0.4 / -0.2 % |
| 10 at work | 99,484 / 180,875 | 99,316 / 180,652 | -0.2 / -0.1 % |
| 12 at work | 114,361 / 213,035 | 114,105 / 212,772 | -0.2 / -0.1 % |
| 3 abroad | 61,098 / 214,059 | 60,894 / 214,998 | -0.3 / +0.4 % |
| 3 abroad, two lands at a node | 63,447 / 246,306 | 63,293 / 247,315 | -0.2 / +0.4 % |
| 12 abroad | 143,069 / 343,064 | 142,548 / 346,457 | -0.4 / +1.0 % (0.99) |
| 12 abroad, two lands at a node | 147,726 / 330,904 | 147,201 / 330,848 | -0.4 / 0 % |

A land besieged ("Lands at war" below), 1 to 8 attackers of 3 to 12: its median turn moves by -0.6 to +0.4 %, and it does as many ticks as before. A message costs 30 to 290 fuel less: a blow 6,747 for 6,997, a wall broken 15,086 for 15,367.

**A trade** (`lands-market-bounds.test.js`, each at the dearest that could be made: 20 kinds for 20, three blueprints; for the keeper also twenty offers open on both sides, 24 records listed of each, twelve of the longest lines said, 44 blueprints, a height of eight digits):

| | the order, with its message | the keeper's run (at most 24,000) |
|---|---|---|
| offer | 73,897 | 10,417 |
| accept | 64,983 | 21,027 (12,934 with short lists) |
| accept of an offer that is gone | | 8,978 |
| cancel its own; decline another's | 59,137 | 10,106; 15,860 |
| any order after a long silence, with all that waited taken in | 72,291 | |
| four raiders at 20 offers of every good | | 22,113, and 8 goods brought; 4 to 6 when all lists are full |
| four raiders at 20 offers of three goods; of one | | 16,448, 10 each; 20,385, 13 |
| raids and requests in one message, 160 at random with full lists | | 23,411; none fails |

**A quiet turn** with offers open: 3,536 fuel; without: 2,976; of every other land 2,980, as when nobody trades. The turn that takes in a payment: 19,120.
**On a chain** (`lands-market-chain.test.js`): 24 lands that each send two of the dearest offers in one block: all 48 are open in the next. 16 blocks of orders by chance, three nodes: 286 orders taken, 98 refused, 87 offers accepted, 31 blueprints bought, at most 105,551 fuel of messages to the keeper in a block, of 250,000.
**Building among other lands' units** (`lands-crowd.test.js`): one part with 276 units of 23 lands in the quarter of the very spot 97,085, a station 100,294; with the 276 elsewhere on the ground 35,985; with nobody 17,224. **Moving the stockpile**: at most 20,112.
**Blueprints**: saving 600 of the dearest parts 455,997 fuel of the participant's own budget. Placing 600 parts: 16 blocks (low tiles), 18 (walls of 20 courses), 21 (posts and floors).
**What falls**, since the corrections of that day (README.md, "What falls"): 79,000 messages with blows on 2,000 silent lands of houses, towers and random parts, none out of fuel, the dearest 23,224 (with the text of row 11a 17 % of such messages ran out); a turn gives a fall at most 115,000, and does a tick beside it. A besieged owner of 600 parts, eight sieges of 31 blocks with a blow and an order in each: 90 orders found something still falling where 107 did, 530 parts were placed where 540 were, and every turn did its ten ticks.
**The source**: `land.era` 64,526 characters (1,010 left), `world.era` 61,857 (3,679), `build.era` 54,790 (10,746), `works.era` 38,048 (27,488), `market.era` 24,009 (41,527), `plans.era` 12,577 (52,959), `wild.era` 4,025.

| ms, median / worst | a turn, Node | a turn, Chromium | the block of 24 lands, Node | Chromium |
|---|---|---|---|---|
| 12 idle, needs full | 0.06 / 0.89 | 0.10 / 0.60 | 1.55 / 3.02 | 1.20 / 2.50 |
| 3 at work | 0.78 / 1.76 | 0.90 / 4.00 | 19.4 / 32.4 | 22.9 / 51.8 |
| 10 at work | 1.54 / 5.65 | 1.50 / 6.00 | 37.2 / 112.3 | 36.2 / 105.9 |
| 12 at work | 1.67 / 2.98 | 1.60 / 2.70 | 40.5 / 48.1 | 38.6 / 45.8 |
| the recorded war | 0.83 / 4.35 | 0.90 / 4.90 | 19.9 / 35.8 | 20.5 / 39.0 |

Machine: AMD Ryzen 9 5900X, 24 threads, load 2.7; Node 26 and Chromium 159; the same fuel, ticks and bytes in both.

## Building (delivery chain-building, 2026-12-24)

Row 11a (README.md, "Building"). **A land that builds nothing pays under 1 % for it.** The text of the commit before (d054976) and today's, side by side in the same Worlds, blocks of ten ticks; `npm run chain:measure-lands` prints today's column.

| 24 lands | fuel of a turn, median / worst: before | today | the change |
|---|---|---|---|
| 12 settlers idle, needs full | 3,093 / 53,415 | 3,093 / 53,590 | 0 / +0.3 % |
| 12 idle, needs low | 66,794 / 147,525 | 66,975 / 147,456 | +0.3 / 0 % |
| 12 gathering at home | 101,624 / 241,648 | 101,907 / 241,469 | +0.3 / -0.1 % |
| 3 gathering at home | 45,603 / 86,089 | 45,786 / 86,145 | +0.4 / +0.1 % |
| the recorded war (`busy`) | 54,783 / 156,056 | 55,028 / 156,774 | +0.4 / +0.4 % |
| 3 at work | 38,612 / 66,642 | 38,751 / 66,699 | +0.4 / +0.1 % |
| 10 at work | 99,099 / 180,514 | 99,317 / 180,400 | +0.2 / -0.1 % |
| 12 at work | 113,967 / 212,669 | 114,200 / 212,503 | +0.2 / -0.1 % |
| 3 abroad | 60,836 / 214,598 | 60,997 / 213,713 | +0.3 / -0.4 % |
| 12 abroad | 142,710 / 345,695 | 142,966 / 342,244 | +0.2 / -1.0 % |
| 12 abroad, two lands at a node | 147,104 / 330,087 | 147,615 / 330,205 | +0.3 / 0 % |

These are medians and worsts of a case. A single turn of the recorded war is at most 1.3 % dearer (some 280 fuel of 23,000).
**A siege of a land of 600 walls is dearer**: 1.2 % in the median, 5 % in the worst, single turns by up to two thirds, because the bolts now arrive. With the text before, a line of fire that came by 40 walls was closed (README.md, "A line of fire"), so the attackers stood and did nothing. Measured before that was mended, building alone cost the same siege 0.2 % in the median and 0.5 % in the worst turn. So "under 1 %" does not hold for that siege, and a land in it has one tick in five blocks for certain where others have one in three (accepted by the maintainer: `CONTRACT.md`, "Row 11a").
**In a fight**, eight villages of 600 parts under fire of three lands, an order in each of 32 blocks: at most 116,427 fuel an order; 60 parts removed in 19 of 26 tries, 5 placed in 29 of 43, 20 in 10 of 32; most refusals because a blow of the same block had just let something fall.

**What an order costs** (the land's whole run; 9 lands of 60, 300 and 560 parts, orders by chance, and the largest made on purpose):

| Order | Fuel |
|---|---|
| one part | 40,000 to 55,000 |
| a house, a tower, a wall, a stair (6 to 14 parts) | 54,000 to 67,000 |
| **25 parts on a land of 575** | **164,900**; the plan of the same some 84,000 |
| one part removed, nothing or little falls | 34,000 to 61,000 |
| one part removed under 440 slabs | 240,800, and eight blocks |
| 60 parts by chance removed at once, on 300 to 560 parts | 238,000 to 240,600, and 18 to 32 blocks, whose turns use 195,000 at most |
| a station; a plant; a recruit; a dismissal | 28,000; 33,000; 20,000; 15,000 |
| refused | 7,000 to 17,000; for want of the block's fuel at most 16,990 |
| all orders of one block, sixty asked | 236,500 taken by them, then a turn with a tick at least |

An order may pass what it counts for itself by up to 4,000 (what the land writes), so 255,000 in all at the most, and with the turn of the same block it stays under 500,000.
**The turn after 25 parts**, in the same block: 16,200 fuel, whole. **A land besieged by 60 settlers whose owner builds and takes down in every block** does ten ticks in the same 23 of 25 blocks as one whose owner does nothing, but for one block of 5 ticks.
**What falls**: README.md, "What falls". A message uses 22,300 of its 24,000 at the most for it; a turn at most 90,000, and at least one tick is done beside it.
**The new fields in a key of their own**: a key of five parts costs 560 fuel to read, 756 with y, height, shape, material, turn and colour in it, for everybody who walks or shoots there: 112 keys on a land of 560 parts.
**The source**: `land.era` 63,513 characters (2,023 left), `world.era` 61,011 (4,525), `build.era` 65,454 (82), `wild.era` 4,025.

| ms, median / worst | a turn, Node | a turn, Chromium | the block of 24 lands, Node | Chromium |
|---|---|---|---|---|
| 12 idle, needs full | 0.05 / 0.64 | 0.10 / 0.80 | 1.33 / 2.60 | 1.20 / 2.60 |
| 3 at work | 0.74 / 2.09 | 0.90 / 7.20 | 18.1 / 26.0 | 25.3 / 38.7 |
| 10 at work | 1.44 / 4.99 | 1.50 / 11.5 | 35.0 / 57.9 | 36.0 / 100.0 |
| 12 at work | 1.62 / 3.35 | 1.60 / 3.00 | 39.8 / 50.2 | 39.0 / 47.7 |
| the recorded war | 0.92 / 6.86 | 1.00 / 5.00 | 21.7 / 58.2 | 25.8 / 47.4 |

Machine: AMD Ryzen 9 5900X, 24 threads, load 2.6; Node 26 and Chromium 159; the same fuel, ticks and bytes in both.

## Needs computed when read, and quiet turns (delivery chain-needs, 2026-12-24)

Row 10. The text of the commit before (650a458) and today's, side by side in the same Worlds: 24 lands, blocks of ten ticks, fuel of a land's turn and the characters it writes with their keys. `npm run chain:measure-lands` prints today's column; ticks, fuel and bytes are the same in Node and Chromium.

| 24 lands | fuel of a turn, median / worst: before | today | the median's change | characters written a land and block, median / worst: before | today |
|---|---|---|---|---|---|
| 12 settlers idle, needs full (40 blocks) | 75,057 / 82,627 | **3,093 / 53,415** | -96 % | 5,699 / 5,708 | 351 / 6,043 |
| 12 idle, needs low | 100,605 / **167,378** | 66,794 / **147,525** | -34 % | 6,903 / 7,446 | 7,356 / 7,998 |
| 12 gathering at home, needs full | 123,016 / 249,410 | 101,624 / 241,648 | -17 % | 10,025 / 11,461 | 10,471 / 12,135 |
| 3 gathering at home, needs full | 49,019 / 87,037 | 45,603 / 86,089 | -7 % | 5,904 / 7,053 | 6,063 / 7,295 |
| the recorded war (`busy`, 30 blocks) | 57,802 / 157,740 | 54,783 / 156,056 | -5 % | 1,974 / 2,494 | 2,131 / 2,682 |
| 3 at work, sent again when idle (20 blocks) | 45,816 / 70,354 | 38,612 / 66,642 | -16 % | 2,552 / 7,295 | 2,796 / 7,538 |
| 10 at work | 120,310 / **192,022** | 99,099 / **180,514** | -18 % | 10,638 / 11,744 | 11,091 / 12,232 |
| 12 at work | 139,947 / 226,420 | 113,967 / 212,669 | -19 % | 11,787 / 12,934 | 12,316 / 13,482 |
| 3 abroad (45 blocks) | 64,441 / 215,262 | 60,836 / 214,598 | -6 % | 2,245 / 7,448 | 2,351 / 7,540 |
| 12 abroad | 163,902 / 345,502, 22 turns short | 142,710 / 345,695, 17 short | -13 % | 6,790 / 12,339 | 7,258 / 12,837 |
| 12 abroad, two lands at a node | 168,554 / 341,551, 66 short | 147,104 / 330,087, 59 short | -13 % | 6,953 / 12,452 | 7,352 / 12,807 |

**Characters**: the keys `units` and `seen` were written again in every block; now a quiet turn writes `turn` and `pace` alone. A turn that is not quiet writes 2 to 9 % more: `at`, `due` and `low` of each unit, ticks where there were small counts, and the track.
**A quiet turn** of 12 idle settlers costs 3,093 fuel, 9,019 in the one block of four that looks round, 11,496 with 23 lands of twelve near it, 20,410 when all twelve guard its edge (`lands-quiet.test.js`). The aim was 15,000. With needs full only a land's first turn was not quiet, which finds when each need is due. With needs low nearly none is: some unit always eats, drinks or walks to it.

**The worst turn** is a land's first, in which all settlers look at their needs at once, a call of `chain.world:care` each. It is 12 % cheaper for idle settlers and 3 to 6 % for those at work. Against row 9d's text (66,038 for 3 settlers, 174,794 for 10, 205,922 for 12) the worst turn at work is still 1 %, 3 % and 3 % dearer, where row 9e2's was 7 %, 10 % and 10 %.
**Dearer than before**: no case of the table in its median, and in its worst only 12 abroad (+0.06 %, another turn). Of the 19 recorded situations at ten ticks, `hunger`'s worst turn is 1.0 % dearer (89,581 for 88,681: units starving, whose needs at zero are looked at every tick). With lands that do one tick a turn, which no World here has, a land's first turn costs up to 11 % more (`crater`, 23,408 for 21,109).
**What needs could save at the most**: with a text whose needs do nothing these cases were 52,497 (12 idle), 100,336 (12 gathering), 43,373 (3) and 46,923 (the war). Idle lands are far below that, since the rest of the turn is saved too.

**The track** (README.md, "The track"), measured by leaving it out: 0 to 1 % of a turn, up to 870 fuel in the median and 430 to 1,540 in the worst; 0 to 185 characters a block in the median, 351 at most. In each unit's record in `seen` it would cost the same to write within 0.5 %, and every land that looks at this one would pay for it.
**`chain.world:needs`** for 12 settlers: 14,500 fuel at the tick their needs were written at, 16,400 to 20,600 ten to some thousand ticks later, at most 38,500 beyond while they are awake. 12 asleep: 16,700 at that tick, 81,000 at 2^40 ticks, 96,000 at 2^52.

| ms, median / worst | a turn, Node | a turn, Chromium | the block of 24 lands, Node | Chromium |
|---|---|---|---|---|
| 12 idle, needs full | 0.05 / 0.84 | 0.10 / 3.00 | 1.39 / 3.05 | 1.20 / 6.10 |
| 12 idle, needs low | 0.99 / 2.88 | 0.90 / 3.60 | 23.9 / 37.8 | 21.8 / 32.7 |
| 3 at work | 0.77 / 2.76 | 0.80 / 4.40 | 19.0 / 27.9 | 19.7 / 25.1 |
| 10 at work | 1.50 / 5.03 | 1.40 / 3.40 | 36.1 / 57.9 | 33.6 / 45.0 |
| 12 at work | 1.69 / 4.21 | 1.60 / 2.90 | 40.4 / 51.1 | 37.7 / 46.7 |
| the recorded war | 0.90 / 4.34 | 1.00 / 6.00 | 20.8 / 51.1 | 25.7 / 47.5 |

Machine: AMD Ryzen 9 5900X, 24 threads, load 2.8; Node 26 and Chromium 159. **The source**: `land.era` 63,008 characters (2,528 left), `world.era` 61,148, `wild.era` 4,025. The sections below are of the texts of their days.

## Rivals at one node (delivery chain-rivals, 2026-12-23)

Units of several lands at one node (README.md, "Rivals at one node"), with the text of row 9e2. First the game itself, then the same match in the lands with row 9e's text (commit f483cd1) and with today's, at ten ticks a block: what each side had of the node. Today's column holds every result over four blocks to begin in and the two names both ways round (three lands: four beginnings). Iron tools but where said.
The first side is the one named first; at "a keeper's own" that is the keeper. `lands-grounds-rivals.test.js` holds today's within one item of the game's. These are matches of one unit a land, or one against three; many a side are below.

| Node | Match | The game | Row 9e | Today |
|---|---|---|---|---|
| nobody's: a gold vein of 6 | two equal rivals | 3, 3 | 6, 0 | 3, 3 |
| | 5 items | 3, 2 | 5, 0 | 3, 2 or 2, 3 |
| | 1 item | 1, 0 | 1, 0 | 1, 0 or 0, 1 |
| | one unit against three | 2, 4 | 0, 6 | 2, 4 or 1, 5 |
| | the second 20 ticks later | 4, 2 | 6, 0 | 4, 2 |
| | the second 50 ticks later | 5, 1 | 6, 0 | 4, 2 |
| | three lands | 2, 2, 2 | 6, 0, 0 | 2, 2, 2 |
| an iron vein of 10 | iron tools against stone tools | 6, 4 | 10, 0 | 6, 4 |
| another land's: a tree of 8 | two equal rivals | 4, 4 | 8, 0 | 4, 4 |
| | 7 items | 4, 3 | 7, 0 | 4, 3 or 3, 4 |
| | one unit against three | 2, 6 | 0, 8 | 2, 6 |
| | the second 20 ticks later | 6, 2 | 8, 0 | 5, 3 or 6, 2 |
| | three lands | 3, 3, 2 | 8, 0, 0 | 3, 2, 3 or 2, 3, 3 |
| a keeper's own: a tree of 8 | the keeper and a visitor | 4, 4 | 5, 3 | 4, 4 |
| | 7 items | 3, 4 | 5, 2 | 3, 4 or 4, 3 |
| | one of the keeper's against three | 2, 6 | 4, 4 | 2, 6 |
| | three of the keeper's against one | 6, 2 | 8, 0 | 6, 2 |
| | the visitor 20 ticks later | 5, 3 | 7, 1 | 5, 3 or 6, 2 |
| | the keeper 20 ticks later | 2, 6 | 4, 4 | 3, 5 or 2, 6 |
| | the keeper 50 ticks later | 0, 8 | | 1, 7 |
| | 1 item | 0, 1 | 1, 0 | 1, 0 or 0, 1 |
| a rock of 10 | the keeper and a visitor, stone tools | 5, 5 | 6, 4 | 5, 5 |

**Many units a side** at a tree that holds less than they all dig in a block, so that the draw parts it: items of the two sides over four blocks to begin in (`lands-rivals-many.test.js`). In the game one match goes to whoever strikes first: 0, 2 for two units a side at 2 items, 1, 3 for three at 4, 5, 3 for twelve at 8. With the names turned round every share is the same. "Nobody's" is a plot nobody holds, kept by `chain.wild`.

| Units a side, items | the keeper and a visitor | two visitors at another land's | two at nobody's |
|---|---|---|---|
| 2, 2 | 5, 3 | 3, 5 | 6, 2 |
| 2, 3 | 6, 6 | 6, 6 | 7, 5 |
| 3, 3 | 6, 6 | 7, 5 | 5, 7 |
| 3, 4 | 10, 6 | 7, 9 | 9, 7 |
| 6, 8 | 15, 17 | 16, 16 | 16, 16 |
| 12, 4 | 11, 5 | 7, 9 | 11, 5 |
| 12, 8 | 16, 16 | 15, 17 | 17, 15 |
| all | 69, 59 | 61, 67 | 71, 57 |
| a grove, every tree of 4, 12 blocks; 3, 6 and 12 units a side together | 78, 44 | 50, 50 | 40, 44 |

In that grove the game gives about as many to each. With **full trees** the keeper's lead is larger. Items of the keeper and a visitor in a grove of trees of 8, 30 blocks, nine matches (three grounds, three starts); in brackets the visitor's part:

| Units a side | The game | Row 9e | Row 9e2 (row 11c: above) |
|---|---|---|---|
| 1 | 225, 104 (32 %) | 227, 90 (28 %) | 227, 92 (29 %) |
| 3 | 253, 235 (48 %) | 394, 94 (19 %) | 323, 181 (36 %) |
| 6 | 253, 235 (48 %) | 469, 19 (4 %) | 310, 184 (37 %) |
| 12 | 259, 229 (47 %) | 480, 8 (2 %) | 380, 124 (25 %) |

Row 11c mended it ("A fair part", above). In row 9e2 two short remedies were tried on a copy, neither kept: a visitor's units walk on while their ask is out (306, 192 with 3 a side, 295, 193 with 6, but 408, 80 with 12), and the keeper's units stand one to three blocks at a tree they emptied beside a rival (367, 137 at best with 12, nothing with 6).

| A bush that grows again, 900 blocks, one unit each | The game | Row 9e | Today |
|---|---|---|---|
| nobody's | 30, 30 | 54, 6 | 30, 24 |
| another land's | 33, 27 | 54, 6 | 33, 27 |
| a keeper's own | 32, 28 | 34, 26 | 30, 30 |

**By name**: 40 nodes of 1 to 8 items, trees and rocks of four keepers (one of them `chain.wild`), each with the names both ways round: the lower name has 192 items and the higher 192. With row 9e's text the lower had all. One item dug by two in the same block, 24 times: 9 and 15 at another land's, 11 and 13 at nobody's, 10 and 14 for the keeper and a visitor; by three: 11, 7 and 6.
**A load is still one ask**: in every match above a visitor asks once at most for what it dug at the node (held by the same test).

| 24 lands of 12, all abroad, 45 blocks of 10 ticks | a turn's fuel, median / worst | turns of fewer than 10 ticks, of 1,080 | ticks done, of 10,800 |
|---|---|---|---|
| each alone at its node, row 9e | 156,742 / 322,334 | 13 | |
| the same, today | 163,902 / 345,502 | 22 | 10,711 |
| two lands at a node (244 of 288 units), row 9e | 157,005 / 315,208 | 18 | 10,732 |
| the same, today | 168,554 / 341,551 | 66 | 10,411 |
| 3 settlers each: alone, two at a node, today | 64,441 / 215,262, 66,793 / 247,467 | 0, 0 | 10,800 |

**Why 66 turns stop short** where nearly every unit has a rival: both units of a pair empty their node in the same block, so a land's units look for the next node together, each through up to four keepers' nodes, in a turn that has also read its rivals' claims (40,539 to begin a turn in the mean, 33,898 without rivals). Most such turns are careful ones (244,000). What does not fit is done in the next turn: 3 % fewer ticks over 45 blocks.
**A land that is alone** goes through the same states at every block as with row 9e's text wherever its turns do their ten ticks: the two recorded scenarios, and 24 lands of 3 abroad for 45 blocks, each unit alone at its node. Where turns are cut short the states move, for a dearer turn is cut elsewhere: 24 lands of 12 abroad, 22 short turns for 13, 10,711 ticks for 10,749. Its turns use 0.3 to 0.5 % more fuel at home and 3 to 4 % more abroad (3.0 % for lands of 3, 3.8 % for lands of 12), where it tells what it digs and looks who is beside its nodes before it asks.
**An owner of 12 at its own nodes**: 144,688 a turn in the median alone, 156,554 beside 12 units of one land, 196,454 beside 264 of 22, with 10 turns of 27 short (`lands-rivals-attacks.test.js`).
**A message that asks**: 19,277 (one unit) and 21,815 (four) at 61 nodes; for nodes emptied in the same block 21,890 at a land and 17,553 at `chain.wild`, of 24,000.
**The source**: `land.era` 63,032 characters, `world.era` 55,885, `wild.era` 4,025. The figures of lands at home and at war with today's text, in Node and Chromium the same in every turn: 45,816 / 70,354 for a turn of 3 settlers, 120,310 / 192,022 for 10, 139,947 / 226,420 for 12, 57,802 / 157,740 in `busy`. The block of 24 lands of 12, two lands at a node: 57 ms in Node and 52 in Chromium in the median, 81 and 74 at most.

## Lands that gather on each other's ground (delivery chain-grounds, 2026-12-23)

The figures of row 9e's text; today's are above. 24 lands whose every settler works at a node that another land or `chain.wild` keeps, for 45 blocks of ten ticks (`npm run chain:measure-lands`), beside the cases of row 9d on the same text. Fuel, ticks and bytes are the same in Node and Chromium, turn by turn, and so are both recorded heads.
Measured again after the delivery's fixes (turns to ask in rounds of 1 to 12 blocks, messages of their own for asks).

| 24 lands, a turn of 10 ticks | 3 settlers, all abroad | 12, all abroad | 3, at home | 10, at home | 12, at home | `busy`: all at war |
|---|---|---|---|---|---|---|
| fuel of a turn, median / worst | 63,683 / 200,781 | **156,742 / 322,334** | 45,638 / 69,664 | 119,298 / 190,181 | 138,386 / 224,249 | 57,647 / 157,656 |
| fuel of the block of 24 | 1,540,358 / 3,332,193 | 3,775,426 / 5,989,937 | 1,083,611 / 1,585,229 | 2,894,120 / 4,358,142 | 3,312,999 / 5,134,623 | 1,583,899 / 2,411,822 |
| turns of fewer than 10 ticks | 0 of 1,080 | 13 of 1,080, the fewest 2 | 0 of 480 | 0 of 480 | 0 of 480 | 0 of 720 |
| ms of the block in Chromium | 22.4 / 41.2 | 47.0 / 66.3 | 22.6 / 34.6 | 40.1 / 50.9 | 46.1 / 72.0 | 31.7 / 63.3 |
| ms of the block in Node | 24.8 / 60.5 | 51.5 / 69.2 | 19.1 / 32.9 | 39.9 / 52.0 | 45.6 / 50.8 | 27.2 / 54.1 |

**Beside row 9d's text**, at work and at war ("Lands at war" below): the median turn uses 0.2 to 1.1 % more. The worst turn of a land at work uses more: 6 % with 3 settlers, 9 % with 10 (174,794 before), 9 % with 12: in a land's first block all its settlers look at their needs at once, and what each does for one is now decided in `chain.world`, some 1,400 a call.

| A message that asks for what was dug (it may use 24,000) | to a land | to `chain.wild` |
|---|---|---|
| of one unit | 10,629 | 7,534 |
| of four units, at four nodes | 13,589 | 10,289 |
| the dearest the tests find, 61 nodes and everything owed there may be: one, four (`lands-grounds-budget.test.js`) | 19,438, 22,670 | 15,722, 18,493 |
| the same with eight asks of other lands waiting there already: any message | 23,919 | none wait there |

**A turn attacked by all at once** (`lands-war.test.js`), with 24 draws of the inboxes' places (each another comment at the end of `world.era`): with the inbox lands have, the owner's turn is in every block of all 24, and every block has a whole tick in 23 (in 11 with row 9d4's text); 76 ticks of 160 at the least. With `from` taken out of it, which no land has, the owner's turn is missing in one or two blocks of 16 in 11 of the 24 (12 with row 9d4's text), never in two in a row; 59 ticks at the least. Row 11c, 200 draws of twelve blocks: a block without a whole tick in 11 of them (8 with row 11b's text), never two in a row; over 80 draws of 16 blocks 56 ticks of 160 at the least with either.

## Lands at war (delivery chain-fights, 2026-12-23)

The figures of row 9d's text; today's are above, and `npm run chain:measure-lands` prints them all.

Rows 9c and 9d together: lands that see each other, fight and raid by message (README.md, "Lands that meet"). `npm run chain:measure-lands`, Node v26.13.1 and Chromium 159, one machine.
Fuel, ticks and bytes are the same in both engines, turn by turn; the two recorded scenarios of 24 participants on a chain (work, and war) give one head each in both.
Measured again the same day on chain version 8 (row 9d2: a land hears lands alone): every figure of fuel, ticks, keys and characters below is the same, since neither text changed. The times are those of the first run; the second shared the machine with other work.

| 24 lands, a turn of 10 ticks | 3 settlers, working | 10 | 12 | `busy`: all at war, 3 each | by region (row 9), 10 working |
|---|---|---|---|---|---|
| fuel of a turn, median / worst | 45,608 / 66,038 | **118,835 / 174,794** | 138,128 / 205,922 | **57,015 / 152,497** | 520,548 / 632,177 |
| fuel of the block of 24 | 1,074,331 / 1,499,657 | 2,842,897 / 3,988,565 | 3,316,306 / 4,693,473 | 1,538,476 / 2,357,603 | 12,870,997 / 15,626,469 |
| keys and characters read, median | 20, 8,011 | 50, 15,859 | 56, 17,695 | 11, 3,019 | 240, 119,610 |
| keys and characters written | 5, 2,525 | 6, 10,542 | 6, 11,674 | 5, 1,947 | 122, 56,073 |
| ms of the block in Node | 19.0 / 24.8 | 38.7 / 59.2 | 44.3 / 48.6 | 19.6 / 45.9 | 222 / 267 |
| ms of the block in Chromium | 25.5 / 39.1 | 38.9 / 45.8 | 43.3 / 51.0 | 22.2 / 50.7 | 218 / 245 |
| turns of fewer than 10 ticks | 0 of 480 | 0 of 480 | 0 of 480 | 0 of 720 | |

`busy` with row 9's program by region, 10 ticks a block: 4,802,017 / 9,192,824 fuel, 85.4 / 111.7 ms in Node ("Before the lands" below). The messages are not in the turn's figures; they have a lane of their own.
A land at peace pays 1 to 7 % more (the median; the worst turn 2 to 13 %) than row 9c's text ("A land as a program" below): it looks at who is near and its units are two keys; the ticks of its units were made cheaper to pay for that.

**A land attacked, and one that attacks.** All settlers on the attacked land's ground from the first block, with crossbows, and so much health that nobody dies in the 20 blocks: a fight as large at its end as at its beginning.

| Lands that attack, settlers of each land | The attacked: fuel of a turn, median / worst | its ticks a turn, median / fewest | messages a block, median / most | their fuel | An attacker: fuel of a turn | its ticks |
|---|---|---|---|---|---|---|
| 1 of 3 | 162,367 / 178,275 | 10 / 10 | 1 / 1 | 4,492 / 4,740 | 172,301 / 192,144 | 10 / 10 |
| 3 of 3 | 190,596 / 201,668 | 10 / 10 | 3 / 3 | 13,928 / 14,423 | 157,675 / 192,907 | 10 / 10 |
| 8 of 3 | 193,782 / 204,851 | 10 / 10 | 5 / 5 | 24,028 / 25,275 | 188,932 / 264,543 | 10 / 2 |
| 1 of 10 | 309,141 / 322,092 | **5 / 1** | 1 / 2 | 6,408 / 13,645 | 310,094 / 318,823 | 4 / 1 |
| 3 of 10 | 288,536 / 313,744 | 4 / 1 | 3 / 4 | 21,459 / 27,714 | 313,999 / 329,887 | 5 / 1 |
| 8 of 10 | 267,567 / 314,895 | 2 / 1 | 5 / 5 | 37,953 / 41,504 | 317,566 / 334,218 | 5 / 1 |
| 1 of 12 | 312,891 / 341,611 | 3 / 1 | 1 / 1 | 7,260 / 8,509 | 303,713 / 324,608 | 3 / 1 |
| 3 of 12 | 288,363 / 321,311 | 2 / 0 | 3 / 4 | 22,590 / 30,554 | 318,201 / 332,338 | 3 / 0 |
| 8 of 12 | 265,870 / 305,597 | 1 / 0 | 5 / 5 | 40,449 / 44,717 | 316,520 / 342,959 | 3 / 0 |
| 8 of 12, 600 walls | 218,689 / 312,415 | 6 / 0 | 4 / 5 | 33,550 / 41,390 | 263,596 / 347,457 | 8 / 0 |

An inbox takes five messages a block (README.md, "What a turn may use"): with eight lands at one, three are refused each block and say theirs again.

So a fight of today's usual lands (3 settlers) runs at full speed, and one of full lands (10 to 12, all fighting at once) at half of it or less: the clocks of the lands in it go slower, both sides alike, and nothing is lost. 0 ticks is a turn that
did part of a tick.

| A message to a land of 12 with 600 walls and 37 stations (it may use 24,000) | Fuel |
|---|---|
| of a copy that has no land (a program of another name is refused by the chain: nothing) | 502 |
| that asks for nothing | 2,756 |
| a blow | 6,194 |
| 12 blows, each at another settler | 9,985 |
| a settler killed, 24 heaps there | 7,317 |
| a wall hit | 4,605 |
| a wall broken (0.6 by 0.6 units, turned) | 13,422, and a message more of 9,289 to clear its ground |
| a station hit | 13,225 |
| a bed broken | 13,457, and 3 messages more of up to 15,600 |
| a seizure | 6,978 |
| 4 seizures, all kinds of goods in stock | 13,960 |
| goods of a heap, 24 there (measured by itself: a land with more than 15 leaves it to its next turn) | 11,666 |
| the dearest the tests find: 4 seizures and 8 settlers killed (`lands-siege.test.js`) | 21,629 |
| the largest solid part (12 by 12 units) broken | 14,158 at most a message, and 28 to 34 messages to clear its ground |

**An enemy's turn** (105,000 at most, in the strangers' 125,000): of a land of 3, 1 to 10 ticks for 60,547 at the most; of 10 and of 12, none, for 85,168 and 90,418 (`lands-siege.test.js`).
**The worst on a chain** (`lands-war.test.js`): 23 lands of 12 on one with 600 walls, sixteen programs sending it long values (8,000, all sent, all refused), strangers' long orders: 1 10 10 10 1 1 4 6 1 9 1 1 10 1 8 2 ticks in 16 blocks, 76, five
messages of lands in each after the second, its participant's own turn in every one, 3 of its 12 settlers dead (1 when its inbox took anyone's). **A land of 12 at peace** under three such programs and three such strangers: 291 of the 300 ticks of 30 blocks, no fuel spent on messages.
**Who cannot delay a blow, and who can**: one land of 3 kills a settler in block 1 whatever 20, 80, 200 or 300 programs of as many owners send it. Lands of 12 that strike the attacked land's walls with bare hands so as to fill its inbox: the kill, in block 8 with none, comes in block 8 with 3 and with 4 of them, in 8 to 13 with 8 (six fights), in
8 to 22 with all 22, 14 in the mean (18 fights, each with another chain's draws).
**Programs that write to themselves** (an inbox of 240,000: 16 such messages fill a block's 4,000,000 for messages), measured again with half of that fuel first for the rules of all (row 9d3). One land of 3 attacks the settlers of another of 3; the blocks in which it hears:

| Programs, owners, blocks fed before the fight | Heard in blocks | Settlers left | Before row 9d3 |
|---|---|---|---|
| none | 1, 2, 4, 5, 7, 8, 11, 12 | 0 after block 11 | the same |
| 600, one owner, 45 | 1, 2, 4, 5, 7, 8, 11, 12 | 0 after block 11, fed 30 orders a block or 17 | 34, 71; 1 after 90 blocks |
| 1,200, one owner, 60 | 1, 2, 4, 5, 7, 8, 11, 12 | 0 after block 11 | not measured |
| 300 and 600, as many owners, 25 and 45 | the settler attacked dies in block 1 | | in block 17 with 300 |
| 96 and 192, one owner; 192, as many owners, fed by other programs, over 10 blocks (`lands-inbox.test.js`, another chain's draws) | 1, 2, 4, 5, 7, 8, as with none | 0 after block 7, as with none | 2, 8, 14 and 12, 23 |
| 200 and 400 participants' copies of a rule of all, dear and open to anyone, 20 and 30 | 1, 2, 4, 5, 7, 8, as with none | 0 after block 7, as with none | without turns by rule: 5, 17, 30 and 8, 33 |

The flood is real: in every one of those blocks the others' messages take at least 3,808,048 of the 4,000,000. On chain version 7, which has no parts, 96 let the land hear in blocks 5, 11 and 17, 192 in 12 and 24.
In the rows of 300, 600 and 1,200 and in that of 200 and 400 copies the programs are fed by others of the same owners. Told by orders to write to themselves, their owner's orders pile up too, and measured again with orders in turns (row 9d4) nothing moves: with 200 so fed for 20 blocks and 600 for 45 the land hears and its settlers die in the blocks they do with none;
with the 96 and 192 of the table, which the test feeds so, both lands are the same key by key. Before row 9d4 200 delayed the first blow to block 4, and with 192 the second settler died in block 7 and not in block 4: blocks 2 to 4 held 15,928,440 fuel of orders and more, none of a land.
**Orders of 480,000 fuel sent before the lands' turns** (row 9d4; 14 blocks, one land of 3 attacking another of 3):

| Orders a block, keys | The attacked land hears in blocks | Settlers left after each block | Blocks with no order of the two lands | Blocks built twice |
|---|---|---|---|---|
| none | 2, 3, 5, 6, 10, 11 | 33222111111111 | 0 | 0 |
| 40 of one key | the same | the same | 0 | 1 |
| 60 of four keys | the same | the same | 0 | 1 |
| 50 of 200 keys | 2, 7, 9 | 33222221111111 | 3 | 0: each key's one order is its first |
| 100 of 200 keys, 20 blocks | 4, 13 | 3333, then 2 to the end | 12 | 0 |

First in, first out, 40 of one key gave 33222211111111 and 60 of four 33222222111111. **A block built twice** (`src/node.js` THE TURNS), a full one of 16,000,000, the median of 5 beside 10 built once, Node: plain loops 107 and 214 ms; the dearest case of the price test, a key of 60,000 characters looked for again and again, 465 and 901 ms;
with 12 to 16 messages of 240,000 applied as well, 93 and 174, 324 and 566 ms (some of the orders are then sends, which pay fuel and take little time). An owner can have it once in nine blocks.
**The lands' own messages** take at most 96,225 of the rules' 2,000,000 in a block of the recorded war (24 lands, 16 messages applied), the characters of their records apart.
**A player's own program** that is sent a small message in every block, beside 200 programs of another owner kept busy: heard in blocks 13, 25, 38, 50; when a rule of all fills the rules' half as well, 21 and 46. On chain version 7, as in the first.
**The source** then: `land.era` 65,401 characters and `world.era` 33,169, of the 65,536 a rule holds. Since row 9e 62,532 and 47,307, and `wild.era` 4,025.

## A land as a program (delivery chain-lands, 2026-12-23)

The figures of row 9c's text (commit 6057a62), before lands met; today's are above. Each land a copy of `chain.land` (README.md, "A land as a program"), its ten ticks in one run. `npm run chain:measure-lands`: 24 lands
working in the box, 20 blocks of 10 ticks, Node v26.13.1 and Chromium 159, one machine, load about 1. Every settler that is idle is sent to gather, and each land makes
tools every 50 ticks. Fuel, ticks and bytes are the same in both engines, turn by turn; the recorded scenario of 24 participants on a chain gives one head in both.

| A turn (a land's block of 10 ticks) | 3 settlers | 10 settlers | 12, the game's most | by region (row 9), 10 settlers (ten runs) |
|---|---|---|---|---|
| fuel, median / worst | 42,637 / 58,521 | **116,524 / 170,356** | 136,271 / 202,544 | 520,548 / 632,177 |
| keys and characters read, median | 19, 11,595 | 49, 19,058 | 55, 20,785 | 240, 119,610 |
| keys and characters written, median | 3, 2,123 | 3, 9,697 | 4, 10,718 | 122, 56,073 |
| a land's state: keys, characters (its walk grid's) | 74, 8,272 (66, 1,949) | 74, 11,845 | 74, 13,195 | 153, 13,397 (95, 2,617) |
| ms in Node, median / worst | 0.78 / 3.15 | 1.62 / 5.78 | 1.74 / 2.44 | 14.7 / 25.3 |
| ms in Chromium | 1.10 / 6.40 | 2.30 / 9.90 | 1.80 / 11.0 | 22.5 / 36.0 |
| turns that did fewer than 10 ticks | 0 of 480 | 0 of 480 | 0 of 480 | |

| The block of 24 lands on one computer | lands of 3 | lands of 10 | lands of 12 | by region (row 9), lands of 10 |
|---|---|---|---|---|
| fuel, median / worst | 1,028,861 / 1,319,755 | 2,783,768 / 3,886,498 | 3,273,094 / 4,615,747 | 12,870,997 / 15,626,469 |
| ms in Node | 18.8 / 35.2 | 38.7 / 57.3 | 41.9 / 45.4 | 222 / 267 |
| ms in Chromium | 32.2 / 43.1 | 55.5 / 117.5 | 43.6 / 67.9 | 218 / 245 |

The aim was a median below 250,000 and a worst turn below 450,000 for 10 settlers. It is also below the one run a block of before row 9 (185,472 / 240,959).

| What a turn's fuel goes to, mean | 3 settlers | 10 | 12 |
|---|---|---|---|
| the units' ticks | 28,141 | 88,861 | 105,999 |
| reading the land | 7,726 | 11,533 | 12,561 |
| writing it | 4,384 | 10,045 | 11,103 |
| path searches | 1,559 | 6,285 | 7,594 |
| taking orders | 124 | 171 | 184 |

Four fifths is the units' ticks, about 890 fuel a unit a tick, needs, walking and work together. Row 10 (needs computed when read) is where more is to be saved.
Besides a turn: an order 12,466 to 16,653 (it reads the land and checks each unit), a craft 3,520, a land's first turn 34,094 to 41,235. With the game's most parts, 600, its walls are a
turn of their own before it: 127,753 for small ones, 200,001 for the largest, turned (`lands-budget.test.js` holds each under 240,000).
The times are of the box alone: no signature, digest or block is in them, nor in row 9's.

## Before the lands (2026-12-16 to 22; that program is gone)

The game was first tried on the chain as one program that ticked the whole World (`game.era`), then as the same program run by region, a land each. The lands took its place. Its text, its measurement and all its tables
can be read at the commits named here (`git show c346372:blockchain/game/MEASURE.md` has the last whole run); what is kept is what a decision that stands was made on. Every figure is measured, on the machine and engines above, unless it says derived.
**The World** below is 24 lands working, of 3 or of 10 settlers (a settler gathers and hauls, the lands craft, needs are looked after), 10 ticks a block; **the share** is the fuel the chain gives a rule that runs at every block.

| Decision | The figures it was made on | Commit |
|---|---|---|
| The path search is built into the box (Era version 3) | written in Era, the searches took 39 % of the fuel of units that walk and nearly all of the worst blocks, and the game's results needed a share of 10,000,000 a tick; with the box's search 1,000,000 | `9055cfb`, `bc1ba18` |
| A program may read the fuel it has left, and doubles are built in (Era version 4) | lands of 3 needed a share of 3,000,000 and lands of 10 one of 8,500,000, twice what they spent, since a run stops at its own count of the most it may need; with `fuel()`, `fadd`, `fsub` and `fcmp` 1,500,000 and 3,750,000 | `183b9eb`, `d35b193` |
| A key looked up in a record costs more in version 4 (`lookupPad` 80, a key's characters past 32 four times) | a short key that the host keeps as a slice of a two-byte string cost 5.3 to 6.0 times the ordinary unit; priced so, the worst a program of version 4 can do is 3.2 to 3.5 times. The World's shares rose to 2,000,000 and 5,000,000 | `d35b193` |
| Ten ticks are one run, not ten | one run for the ten ticks cost 0.4 to 0.5 times the fuel of ten runs; by region, a run a tick, a land of 10 spent 520,548 fuel a block where one run had spent 185,472, read 240 keys and not 44, and wrote 122 and not 5 | `c20e26f` |
| Needs are computed when read (row 10) | 90 % of the fuel of a working tick was spent by an idle one too: every unit was read, stepped and written back at every tick | `c346372` |
| Movement is not an event on the chain (ordered, worked out whole, arriving at its block) | the cheapest rule by far (6,553 fuel a block for lands of 3) and the dearest order: 318,197 fuel for lands of 3, 6,099,008 for lands of 30; and it has no needs and no work | `c346372` |
| A land is a program with a copy for each player (row 9c) | 24 lands of 10: 12,870,997 fuel a block and 222 ms in Node by region, 2,783,768 and 38.7 ms as lands ("A land as a program", above) | `c20e26f`, `6057a62` |
| The room a run reserves, not its work, is what does not fit | one region of a land of 10 reserved 4,100,000 fuel a second and spent 521,000; by the margin a node held its own (0.89 of the second) and not three more to check. The study of the fuel limit says what to do (`blockchain/study/fuel/REPORT.md`, its opening lines) | `c346372` |
| The WebAssembly engine waits (row 13) | by the time measured, today's interpreter held one block a second of 24 lands of 10 with twice the time to spare; it is 12 to 25 ns a unit of fuel, the less the longer a run | `c346372` |

A genesis whose rule has a share S needs a `ruleFuel` of at least 8 S and a `blockFuel` of at least 8 S + 16,000,000.
