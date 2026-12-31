# The World organized by programs: a simulation of every kind of program and interaction

> The scripts of this study are not here any more: they were written on `src/state.js` and `box.js` as they stood then. They ran at commit `8055c8d`, where they can be read and run (`git show 8055c8d:blockchain/study/programs/run.mjs`). Its results are kept as they were measured, and so is what it says of files that are gone.

A study, 2026-12-17. This is the final report: written by the author, then checked by an independent
agent (`CHECK.md`, the checker's own file), then rewritten here. Where the checker's measurement
contradicts the author's, the checker's stands. A rule that an attack broke is withdrawn, or
restated with the condition that makes it safe, and what was run again to decide is said (section
11). The study changes nothing outside this folder.

Every number is **measured** (a script here printed it; the command is in the last section; each
runs in under 2 minutes and has a `--quick` form) or **derived** (from which measured numbers is
said). One machine: AMD Ryzen 9 5900X, WSL2, Node v26.13.1, Chromium 159.0.8154.6 (the cached
Playwright build). No Firefox.

What was asked: not a prototype with a few real programs, but a simulation with all the kinds of
programs and all the interactions possible, to measure how to make the idea better. The idea under
test: every piece of data has one owner and only the owner's program writes it; a program meets
another in one of three ways: it **reads** the other's data as the last block left it, it sends a
**message** the other applies in the next block, or it holds a **live link** and both run in one
run. Only live links make groups. Groups run apart, at the same time, on different nodes.

**How far each kind of number can be trusted.** Fuel, digests, bytes and group sizes are exact:
they were the same in the author's run, in the checker's run (5,633 cells, 0 different) and in a
third run made after the simulation was changed for this report (4,995 cells of the Node tables,
0 different), and in Node and Chromium (420 runs of 420). Milliseconds are not. Between those
three runs on this machine the time of a whole block moved by up to 9 % in Node (one row: 77.6,
84.3 and 82.6 ms). The time of one small call moved by more than its own size (a pure call: 7.5,
13.8 and 9.8 microseconds; today's writing call: 20.6, 4.7 and 12.4). So times of whole blocks
and of large values are good to about 10 %, and times of single small interactions are not given
here at all. The tables below show the author's timings; where a verdict rests on a time, the
checker's is beside it.

## For the maintainer, in plain words

1. **What was built.** A generator that makes, from a seed, a population of real programs in Era
   (the newest version), with their data and a plan of who reads, calls and messages whom. Twelve
   kinds of work, four kinds of interaction, nine shapes of graph, hostile programs, 10 to 10,000
   programs. Every program runs in the real box, or in a copy changed only as section 2 says. The
   same population is run under 16 ways of scheduling. The checker reran everything: every fuel,
   count and digest came out the same.
2. **The core of the idea holds.** Reading and messaging never join programs. With only those,
   1,000 programs are 1,000 groups on every shape of graph. Joining by geography (what touches
   joins) makes 1 to 500 groups of the same programs, and one single group on every mix that
   stands for a game.
3. **The idea exactly as stated does not scale.** A live link is contagious. On the mix that
   stands for today's game, one group holds 246 of 303 programs, 843 of 1,003 and 8,960 of
   10,003. At 1,000 programs the node that runs it has more than twice its second (213 % in one
   run, 229 % in another). The causes: a program many others call, and neighbours with about one
   live link each.
4. **Three changes fix the size of groups.** (a) Asking another program for a value runs on the
   last block's data and is no link: the largest group falls from 246 to 91. (b) A program many
   write to takes those writes as messages: 91 to 12. (c) A group holds at most 16 programs: no
   larger group on any mix. Links that close by themselves help only when calls are rare.
5. **With them, a node's work stops growing with the World, on today's-game mix.** 10,000
   programs: 5,370 groups, the largest of 16, the busiest node at 1.09 million units of fuel,
   17 % of its second with the safety factor 10 (16 % at 1,000). Today's way: 313 % at 1,000 and
   3,108 % at 10,000.
6. **It does not hold for one popular market.** A program everyone writes to does work in
   proportion to its users, whatever the scheduler. Applied safely, one market on one node stops
   near 30,000 small messages a block, or 20,000 of 275 characters (measured at 30,000 small
   ones: 98 % of its second). The first report said "about 17,000" from fuel alone and missed
   that the rule it recommended lost every message past about 14,000. Past its limit a market
   must be split into several.
7. **Three rules of the first report were broken by the checker and are restated.** One bad
   message a block shut down a market that applied a block's messages in one run: now a run that
   faults is done again one message at a time, and only the bad message is lost. A stranger who
   linked to one member of each of 15 groups changed what 105 other programs computed: links now
   stand oldest first, so a newcomer changes nobody (0 of 105), but a program that accepts a
   stranger first still gives its own group's places away. "The sender pays" did not protect a
   flooded program's node: what does is a queue with a size and a limit for each sender (the
   victim's work rises 6 % instead of 5.9 times).
8. **What one interaction costs, in fuel** (today, then the recommended way): a read 109, then
   91. A message 549, then 515, and one block of delay. A pure call 566, then 376. A writing call
   606, then 435. A value of 10,000 characters there and back: 35,566, then 7,876, and about 280
   then 60 microseconds. A read is the cheapest and joins nobody.
9. **What each box change buys.** Opening a group's data once a block: 10 % of the fuel on
   today's-game mix, 33 % on the trade mix, 10 times fewer bytes read. It costs 7 % more for a
   program that runs once a block. Values across a call without text: 2 % on today's-game mix,
   4.5 times on large values.
10. **What it costs the player.** A value read from another program is one block old. A message
    is applied one block after it is sent, so an order acts on a state two blocks newer than the
    one its sender saw: it must carry its own limit ("at most 130"). Goods that change hands must
    be kept by one program, never carried in a message: a toy of the rules made 2 swords from 1.
    Two programs that must change each other in the same turn need a live link, and both then run
    on one node.
11. **Over its budget, only that group slows.** Every program outside kept all its turns. This is
    true by the way groups are built, not a surprise of the measurement. With carry-over a run 2.5
    times too large still ends; its whole group waits behind it.
12. **What a simulation cannot show.** These programs are synthetic and no network, jury or
    second machine was used. Two conclusions flip with the mix (section 8). Twelve decisions are
    yours (section 9); the first six shape everything else.

Words used: **fuel** the chain's count of work, the same on every machine; **the box** what runs
a program; **a block** one step of the chain, one a second; **a turn** one run of a program's own
work, 10 a block here; **a group** the programs that must run in one run; **live link** what joins
two programs into a group; **a node** a player's machine; **a juror** a node drawn to run a group
again; **the second at the factor 10** what a node may be given: a second divided by ten times
the time of a unit (6.25 million units at 16 ns); **a hub** a program many others use.

## 1. The parameter space

`lib/gen.js` (the generator), `lib/era.js` (the programs), `lib/mixes.js` (three worlds). A seed
gives the same population, the same calls and the same fuel every time (measured three times over:
see above; the checker also ran 6 cases twice in one process, 6 of 6 the same).

| Dimension | Values swept | Which of today's game's behaviours it stands for | Sweep |
|---|---|---|---|
| Kind of work: arithmetic | `arith` (linear), `quad` (quadratic), `const` (constant) | counting, needs, timers | `work` |
| Lists, records | `list` (built, sorted, summed), `record` (keys made, looked up, walked) | stock, units of a land, recipes | `work` |
| Text | `text` (join, slice, compare, sort) | keys built, names | `work` |
| Store reads | `storeR`: 8 or 256 keys; values of 30 or 16,000 characters | reading units, nodes, the walk grid | `work` |
| Store writes | `storeW`: 8 or 256 keys; small or 16,000 characters; a public value of 4,000 integers | writing a unit every tick, a building | `work` |
| Path search | `path`: the built-in on a 32 by 32 grid with a wall | walking | `work` |
| Decimals | `dec`: `fadd`, `fsub`, `fcmp` | positions | `work` |
| Dearest work | `dear`: slices of a wide text sorted (the fuel study's worst) | an attack on the prices | `work`, `hostile` |
| Size of the work | constant, linear (40, 160), quadratic (13 by 13, 26 by 26) | a land of 3, 10, 30 settlers | `work` |
| Idle | `idle`: reads its state and returns | a land where nothing happens | `work` |
| Trigger | every turn, once a block, once in 16 blocks, only when called or messaged | ticked work; needs read when asked; a market | `work`, all mixes |
| Interaction: none | `isolated` | a land alone | `shapes` |
| Read another's data | `read` edges: the other's public value | seeing a neighbour, the clock, prices | `calls`, `shapes` |
| Pure call | `pure` edges: `ask()`, a reading entry | a recipe, a price, a look | `calls`, `shapes` |
| Writing call | `write` edges: `put()`, one slot a caller; hubs that keep one count for all | a fight, a trade | `calls`, `shapes` |
| Message | `msg` edges: `recv()`, applied next block | goods sent, a unit crossing a border | `calls`, `shapes` |
| Chains of calls | depth 2, 5, 20, 60, 150, 250 (the limit is 200) | rules calling items calling materials | `calls` |
| Fan-out, fan-in | cliques of 4, 16, 64; 63 calling one hub | a battle; a market | `calls` |
| Cycles | A calls B calls A, with `call` and with `attempt` | two things that react to each other | `calls` |
| Size of what crosses | 0; 100; 10,000; 400,000 characters | an order; a unit; a land's state | `calls` |
| A program everyone uses | clock (read), price list (pure call), market (writing call, one count for all, or a slot a caller, or by message), registry | climate, ground, market, names | `improve` A, mixes |
| Data made by one, owned by another | a message that makes a key in the receiver (`mk`) | crafting for someone, loot | generator; not swept alone |
| Receiver away or slow | 3 nodes in 10 away; a receiver over its budget | a player offline | `hostile` |
| Shape of the graph | isolated, pairs, chains of 8, one hub, 10 hubs, cliques of 4 and 16, grid of neighbours, random with 0.5, 1, 2, 8 edges a program, power law with 1 and 2 | the old lands (grid); trade (hubs) | `shapes` |
| Graphs that change | a link wanted in 5, 20, 50 % of the blocks; closing 0, 3, 15 blocks after use, or never | a fight that starts and ends | `improve` B |
| Size | 10, 100, 1,000, 10,000 programs | players | `scale` |
| Programs a node owns | 1, 4, 20, 100 | things on a land | `nodes` |
| Hostile | pulls others in; floods messages; dearest work; largest values; always over its budget | attacks | `hostile`, `budget` |
| Mix | `village`, `bazaar`, `workshop`; seeds 1, 2, 3 | section 7 | `mix` |
| After the check: a hub's messages | 5,000 to 30,000 a block; of 75 and 275 characters; applied four ways | a market everyone trades on | `recheck hub`, `recheck bigmarket` |
| After the check: a bad message | one a block that faults in the receiver, two kinds | an attack on a market | `recheck poison` |
| After the check: a stranger and a ceiling | links older or newer than the groups' own | an attack on a group's places | `recheck squat` |

Where each measurement stopped. 10,000 programs: `scale` only (a block of 10 turns takes 2.4 to
3.1 s to simulate; two blocks). The digests: 120 programs, 5 blocks, 30 populations. The shapes:
1,000 programs. Not swept past 10,000: a population of 100,000 would take minutes a block here.

**A program** is a text with four doors: `step` (its own turn), `ask` (a pure call), `put` (a
writing call), `recv` (a message; `recvAll` takes several). It owns the keys under
`d/<its name>/` and its declared reach lets it write nothing else. Each turn it does its kind's
work, then what the plan of that turn asks: reads, calls, messages. Its result carries the
messages it sends.

The kinds are what they say, with one limit the checker measured: about a third of a turn of a
store program (`storeR`, `storeW`) is building the text of its keys, not the store (2,272 of
4,992 units are the loop and the keys). So "opened once" saves 29 % of the reads themselves, and
the 14 to 16 % of the `work` table is of the whole turn.

Three gaps found in Era while writing the programs, each a line for the language:
- `read(k) == null` is a fault (205) when the key holds a record or a list (confirmed by the
  checker). A program cannot ask whether such a key exists.
- No built-in gives a program its own name. Every door must be told (`x.me`, `x.to`). This is
  what made the checker's bad message trivial: a receiver must trust a field the sender wrote.
- A reach is declared for a program, not for an entry. A hub cannot have a `put` that reaches
  only its caller's slot and a `step` that writes its own state.

## 2. The schedulers, and where they give the same World

`lib/sim.js`. A block, under every scheduler: (1) the groups are found from the links that stand;
(2) each group applies the messages waiting for its programs, then gives 10 rounds of turns to
its programs in name order; (3) what the groups wrote reaches the store, and messages sent reach
their receivers' queues.

| # | Scheduler | Box | What it is |
|---|---|---|---|
| 1 | today | `blockchain/src` | one order holds everything; a read is live; a message is a call made at once |
| 2 | by geography | `blockchain/src` | the same meaning; a land is a unit; anything that touches another program joins the two |
| 3 | the proposal | the copy `live` | own data live, others' data as the last block left it, messages next block, groups by live links (pure and writing calls); data opened once a block, written once; values across calls without text; charged what is spent; carry-over |
| 4a | without stale reads | `live` | a read is live, so a read is a link |
| 4b | without messages | `live` | a message is a call made at once, so it is a link |
| 4c | the text kept at calls | `live` | values cross a call as canonical text, as today |
| 4d | data opened every run | `live` | every run reads and writes text, as today |
| 4e | the share reserved; room for the share; no carry-over | `live` | three ways to count a budget (the sweep `budget`) |
| 5a | pure calls on the last block's data | `live` | `ask()` of another program is never a link |
| 5b | and hubs split by key | `live` | a `put()` that reaches only its caller's slot is no link |
| 5c | and messages in one run | `live` | a block's messages for a program are applied in one run |
| 5d | and shared hubs written by message | `live` | the programs change: a hub that keeps one count for all is written to by message |
| 5e | 5c and a group holds at most 16 | `live` | a link that would pass 16 does not stand; a writing call along it goes as a message |
| 5f | 5e made safe (after the check) | `live` | a block's messages in runs of at most 262,144 characters, a run that faults done again a message at a time; links stand oldest first; a refused writing call is seen by the program (`attempt()`), which sends the message itself |

**The copy `live` of the box** (`lib/box-live.mjs`, made from `blockchain/src` by exact
replacements; nothing in `src` is edited): a group's data kept as values for a block; a read of
another's key from the last block's store; a call that may write refused without a live link
(211); values copied without text at the price the fuel study proposed (2 a value, 1 for 8
characters). Carry-over is the fuel study's copy `resume`, run here on the generated programs: 214
turns of 61 programs, each in one run and again in slices of 1, 7, 64, 1,000 and 4,096 units,
give the same ending, fuel, memory, result and writes in 214 of 214, and the same store (measured,
`--sweep resume`, 6 s).

**"Today" here is kinder than the real today.** It is one ordered sequence of runs, one a turn of
a program. The real game is one run a tick that holds a whole region, on a limit of 10,000,000. So
the gains below are against a baseline that already avoids that limit.

**"By geography" stands for the principle, not for the last delivery as built.** That delivery
kept the market on the common chain and joined lands only when units were near. Here every
interaction joins. The checker tested whether this makes the baseline unfairly bad: with the
clock, the price list and the market kept on the common chain, geography is still one group of
303 and of 1,003, with the same digest. The grid of neighbours who read each other joins
everything by itself. The comparison is fair on this point.

**The same final state where the model says it must** (measured, `--sweep equal`, 101 s: 10
populations, seeds 1, 2, 3, 120 programs, 5 blocks; a digest is SHA-256 of every key and value,
every message waiting and every program's count of turns):

| Claim | Result |
|---|---|
| Today, by geography, and the box `live` told to read live and call at once: one World | equal on 30 of 30 |
| The proposal; the same with everything in one run; with the text kept; with data opened every run; with its groups run in reverse order: one World | equal on 30 of 30 |
| Today and the proposal, when programs only call each other (no reads, no messages) | equal on 6 of 6 |
| Today and the proposal, when programs read or message each other | differ on 24 of 24: a read is one block old, a message one block late |
| 5a and 5b; 5b and the same in one run | equal on 30 of 30 |
| A ceiling of 6 programs a group, and the same with everything in one run | equal on 30 of 30; the largest group is 6 |
| A hub split by key and the same hub joined to its callers | equal on 30 of 30; no key written by two groups |
| Node and Chromium: state, turns and fuel | equal in 420 of 420 runs |
| 5f in groups, and 5f with everything in one run (`recheck safe`: 3 mixes, 3 seeds, 300 programs) | equal on 9 of 9 |

The row "today and the proposal, 6 of 6" rests on 3 real cases: the other 3 are the population
with no interaction at all.

Where two models legitimately differ: (1) a read of another program's data: live today, one block
old in the proposal; (2) a message: applied at once today, in the next block in the proposal; (3)
a pure call under 5a: the callee's data is one block old; (4) under a ceiling, which calls were
refused. One thing found on the way: when a pure call was "live if the two happen to be in one
group, else stale", 5a and 5b gave different Worlds on a slotted market, because what a program
computed depended on who else was linked. The rule became: a pure call of another program always
runs on the last block's data.

## 3. The comparison of schedulers, and what each ingredient buys

### On the mix that stands for today's game

Measured, `--sweep models`, 12 s. The mix `village`: 300 programs on a grid of neighbours, 4 a
node; edges are reads (4 in 8), messages (2), pure calls (1), writing calls (1), each used in 2
turns of 10; a clock all read; a price list 3 in 10 ask by a pure call; a market 1 in 10 write to,
which keeps one count for all. Timed: the median block of 5 after one of warm-up. The row 5f is
from `recheck safe` (24 s; fuel and structure only, not timed).

| Scheduler | Fuel a block | ms a block, Node / Chromium | Groups | Largest | Groups at once (all fuel / the largest group's) | Busiest node, fuel | Of its second at 10, Node / Chromium | Bytes read / written a block | A juror is handed: median / most |
|---|---|---|---|---|---|---|---|---|---|
| 1 today | 4,421,459 | 82.0 / 71.9 | 1 | 303 | 1 | 4,437,983 | 82 % / 72 % | 410,428 / 190,358 | all: 653,113 |
| 2 by geography | 4,421,459 | 78.6 / 68.9 | 1 | 303 | 1 | 4,437,983 | 79 % / 69 % | the same | the same |
| 3 the proposal | 3,916,926 | 64.2 / 58.0 | 38 | 246 | 1.31 | 3,132,399 | 51 % / 46 % | 40,242 / 30,401 | 1,408 / 253,428 |
| 4a without stale reads | 3,912,131 | 60.4 / 54.8 | 1 | 303 | 1 | 3,923,974 | 61 % / 55 % | 31,651 / 30,408 | 296,751 / 299,970 |
| 4b without messages | 3,866,257 | 59.0 / 51.8 | 5 | 297 | 1.05 | 3,718,148 | 57 % / 50 % | 38,119 / 30,399 | 1,252 / 271,086 |
| 4c the text kept at calls | 4,001,891 | 65.3 / 57.7 | 38 | 246 | 1.30 | 3,215,311 | 52 % / 46 % | 40,242 / 30,401 | 1,408 / 253,428 |
| 4d data opened every run | 4,327,836 | 77.6 / 69.1 | 38 | 246 | 1.31 | 3,454,156 | 62 % / 55 % | 409,529 / 30,401 | 1,827 / 551,634 |
| 5a pure calls on the last block's data | 3,931,714 | 61.7 / 56.1 | 143 | 91 | 3.83 | 1,392,969 | 22 % / 20 % | 58,518 / 30,400 | 1,471 / 94,623 |
| 5b and hubs split by key | the same as 5a: this market keeps one count for all and cannot be split | | | | | | | | |
| 5c and messages in one run | 3,905,501 | 64.7 / 56.1 | 143 | 91 | 3.83 | 1,382,347 | 23 % / 20 % | 58,518 / 30,400 | 1,499 / 95,573 |
| 5d and shared hubs written by message | 3,906,015 | 62.9 / 55.2 | 169 | 12 | 18.2 | 695,830 | 11 % / 9.8 % | 63,229 / 30,403 | 1,559 / 17,255 |
| 5e 5c and a group holds at most 16 | 3,906,356 | 63.4 / 55.1 | 167 | 16 | 18.5 | 697,218 | 11 % / 9.8 % | 62,890 / 30,413 | 1,559 / 17,255 |
| 5f 5e made safe | 3,923,982 | not timed | 167 | 16 | 18.6 | 699,904 | 11 % (derived at 16 ns) | 62,893 / 30,418 | 1,570 / 17,726 |

"A node" is the groups it produces (it owns the lowest program of the group) and the three it is
drawn to run again (a seeded draw among the nodes). The median node of the proposal has 34,293
units; of 5d, 178,052. Under today every node has all of it. In 5e and 5f, 29 calls a block were
refused and went as messages.

The checker's times for the rows it disputes: today 78.7 ms, the proposal 61.3, 4c 69.0, 4d 84.3.
The order of the rows does not change, but 4c against the proposal (the text at calls) is inside
the noise on this mix.

What the table says:
- **The proposal's fuel is 11 % under today's**, and its time about a fifth under (19 to 22 %
  in the author's run, 22 % in the checker's). That is the box's part (4c, 4d), not the grouping.
- **Its grouping barely helps here**: one group of 246. The node that runs it has 3.1 million
  units, 71 % of what every node has today. A median node has almost nothing. The work is not
  spread.
- **Stale reads and messages are both needed**: without either, one group of 297 to 303.
- **5a, 5d and 5e spread the work**: the busiest node falls to 11 % of its second, and 18 groups'
  worth of work runs at the same time.
- **5f costs 0.5 % more fuel than 5e** (3,923,982 against 3,906,356) and gives the same groups.
  It is the price of programs that look after refused calls themselves.
- **Staleness, measured**: a public value read from another group was 1.00 blocks old, the mean
  and the most, when its owner writes it every turn. A message waited 1 block.

### Sizes: where one node no longer fits its second

Measured, `--sweep scale`, 81 s; the mix `village`, 4 programs a node; Node (Chromium is 9 to 14 %
faster on these rows and reaches the same verdicts). At 10,000 the timing is the second block of
two, one run. "Fits": the busiest node's fuel times the model's own time of a unit, against the
second at the factor 10 ("by time only": under a second doubled, over the factor).

| Programs | Scheduler | Fuel a block | ms a block | Groups | Largest | Groups at once | Busiest node, fuel | Of its second at 10 | Fits | A juror is handed at most |
|---|---|---|---|---|---|---|---|---|---|---|
| 100 | 1 today | 1,416,629 | 24.3 | 1 | 103 | 1 | 1,435,385 | 25 % | yes | 186,773 |
| 100 | 3 the proposal | 1,259,968 | 20.4 | 15 | 82 | 1.18 | 1,160,922 | 19 % | yes | 71,452 |
| 100 | 5e | 1,257,111 | 20.3 | 60 | 16 | 5.76 | 589,488 | 9.5 % | yes | 19,302 |
| 1,000 | 1 today | 17,066,453 | 312.8 | 1 | 1,003 | 1 | 17,099,019 | 313 % | by time only | 2,697,919 |
| 1,000 | 2 by geography | 17,066,453 | 313.1 | 1 | 1,003 | 1 | 17,099,019 | 313 % | by time only | 2,697,919 |
| 1,000 | 3 the proposal | 15,103,471 | 245.4 | 109 | 843 | 1.17 | 13,136,077 | 213 % | by time only | 924,547 |
| 1,000 | 5b | 15,160,922 | 243.2 | 460 | 279 | 3.30 | 5,114,602 | 82 % | yes | 328,126 |
| 1,000 | 5d | 15,050,504 | 240.2 | 558 | 22 | 46.4 | 980,549 | 16 % | yes | 26,718 |
| 1,000 | 5e | 15,051,907 | 242.4 | 553 | 16 | 49.2 | 980,549 | 16 % | yes | 31,566 |
| 10,000 | 1 today | 174,811,056 | 3,108 | 1 | 10,003 | 1 | 174,811,056 | 3,108 % | no | 26,734,458 |
| 10,000 | 3 the proposal | 154,634,531 | 2,544 | 797 | 8,960 | 1.11 | 138,905,791 | 2,285 % | no | 9,593,647 |
| 10,000 | 5b | 155,251,247 | 2,573 | 4,462 | 2,854 | 3.40 | 46,068,307 | 763 % | no | 3,240,676 |
| 10,000 | 5d | 154,164,224 | 2,436 | 5,372 | 24 | 211 | 1,100,025 | 17 % | yes | 112,023 |
| 10,000 | 5e | 154,165,819 | 2,482 | 5,370 | 16 | 219 | 1,086,535 | 17 % | yes | 131,693 |

The same sizes under 5f (measured, `recheck scale`, 13 s; fuel only; the second taken at 16 ns a
unit):

| Programs | Scheduler | Fuel a block | Groups | Largest | Busiest node, fuel | Of its second at 10 | Refused calls sent as messages, a block | A juror is handed at most |
|---|---|---|---|---|---|---|---|---|
| 100 | 5f | 1,260,319 | 60 | 16 | 590,809 | 9.5 % | 1 | 19,627 |
| 1,000 | 5f | 15,119,157 | 553 | 16 | 984,416 | 16 % | 133 | 32,107 |
| 10,000 | 5f | 154,838,292 | 5,370 | 16 | 1,088,500 | 17 % | 1,299 | 132,533 |

- **Today stops between 100 and 1,000 programs** of this mix: 313 % of the second at 1,000. By
  time alone it stops between 1,000 and 10,000 (3.1 s a block).
- **The proposal stops in the same place**: its largest group grows with the World (82, 843,
  8,960), so one node's work does too. At 1,000 its block took 245 ms in the author's run, 263 in
  the checker's and 241 in a third: 213 to 229 % of the second. The verdict is the same.
- **5d, 5e and 5f do not stop in this sweep**: the busiest node has 16 % at 1,000 and 17 % at
  10,000. The largest group stays at 16 to 24.
- **What still grows is a hub's own work.** The most a juror is handed grows from 26,718 to
  112,023 characters: it is the market's group, which is handed every message sent to it. Only 1
  program in 10 uses this market. If every program did, the market would be handed about 1.1
  million characters a block at 10,000 programs (derived by the checker from 112,023). Section 7
  measures where a hub stops.

**Programs a node owns** (measured, `--sweep nodes`, 10 s; 1,000 programs of `village` with its
hub by message; a land is what a node owns; the second taken at 14 ns a unit):

| Programs a node | Nodes | 2 by geography: busiest node | 3 the proposal | 5d with 5c | Of the second at 10, 5d |
|---|---|---|---|---|---|
| 1 | 1,003 | 17,077,566 | 12,571,466 | 673,363 | 9.4 % |
| 4 | 251 | 17,077,566 | 12,695,085 | 847,245 | 12 % |
| 20 | 51 | 17,077,566 | 12,904,517 | 2,129,387 | 30 % |
| 100 | 11 | 17,077,566 | 13,741,827 | 6,812,047 | 95 % |

So under the recommended model a node's limit is what it owns: about 100 programs of this mix
(15,000 units a program a block), with the jury work of three other groups.

### What each ingredient buys

| Ingredient | What it buys | Measured where | After the check |
|---|---|---|---|
| One owner a key | Groups may write at the same time: no key was written by two groups in any run | `equal`, `improve` A | Holds |
| Stale reads | Without them `village` is one group of 303; with them a read costs 91 units and joins nobody | `models` 4a, `shapes`, `calls` | Holds, by construction |
| Stale pure calls | The largest group from 246 to 91 of 303; a hub all ask: from one group of 301 to 301 groups | `models` 5a, `improve` A, `shapes` | Holds |
| Messages | Without them one group of 297 of 303 | `models` 4b | Holds. Goods must not travel in them (section 5 G) |
| Shared hubs written by message | The largest group from 91 to 12 on `village` | `models` 5d | Holds for size. The hub's own work has a limit (section 7) |
| A program split by key | A market all write to: from one group of 301 to 301 groups, the same World | `improve` A, `equal` | Holds, only for a hub with no shared count |
| A block's messages in runs of bounded size, with retry | 204 units a message against 355 for a run each; nothing lost at 30,000 a block; one bad message loses only itself | `recheck hub`, `recheck poison` | New. Replaces "all in one run", which the checker broke |
| A queue with a size and a limit a sender | A flooded program's work rises 6 %, not 5.9 times | `recheck flood` | New as the main defence. "The sender pays" alone leaves the work on the victim's node |
| A link must be accepted | A program that pulls others in slows only itself | `hostile` | Holds |
| A group holds at most G, links oldest first | The largest group 16 on every mix; the busiest node of `bazaar` from 32.9 to 4.7 million units; 17 % of the second at 10,000 programs of `village`; a newcomer changes nobody (0 of 105) | `mix`, `scale`, `improve` E, `recheck squat` | Restated. Not safe against a stranger a member accepted first (section 5 E) |
| Data opened once, written once | 10 % of the fuel (`village`), 33 % (`bazaar`), up to 39 % on large values; 10 times fewer bytes read. 7 % more for a program run once a block | `models` 4d, `mix`, `work` | Holds |
| Values across a call without text | 2 % of the fuel on `village`; 28 to 34 % of a small call; 4.5 times on 10,000 characters | `models` 4c, `calls` | Holds in fuel |
| Charged what is spent | 51 % speed against 40 % for a program twice over (with perfect shares; the fuel study measured 4.1 times with real ones) | `budget` | Holds |
| Carry-over | A run of 2.5 budgets ends (4.2 % speed) where it never does otherwise | `budget`, `resume` | Holds. In `budget` it is modelled as a debt |
| Each program counts its own turns | No program outside a slow group lost a turn | `budget`, `hostile` | Holds, by construction |

## 4. The sweeps

### Kinds of work inside a program

Measured, `--sweep work`, 52 s: 30 programs of one kind, alone, 10 turns a block; Node (Chromium
within 20 %; the first two rows of a process run on colder code).

| Kind of work | Fuel a turn: today | The proposal | Ratio | ns a unit: today / proposal | Microseconds a turn: today / proposal | Bytes read a block: today / proposal |
|---|---|---|---|---|---|---|
| `const` | 520 | 476 | 0.92 | 22.7 / 19.9 | 11.8 / 9.5 | 9,258 / 918 |
| `idle` | 324 | 315 | 0.97 | 21.9 / 23.0 | 7.1 / 7.2 | 7,500 / 750 |
| `arith` | 684 | 640 | 0.94 | 19.8 / 17.4 | 13.5 / 11.1 | 9,276 / 930 |
| `arith`, 4 times the work | 1,165 | 1,120 | 0.96 | 16.2 / 14.0 | 18.9 / 15.6 | |
| `quad` | 1,447 | 1,403 | 0.97 | 15.3 / 13.7 | 22.1 / 19.3 | |
| `quad`, 4 times the size | 4,060 | 4,016 | 0.99 | 12.8 / 12.1 | 51.9 / 48.4 | |
| `list` | 1,031 | 987 | 0.96 | 17.0 / 16.0 | 17.5 / 15.8 | |
| `record` | 2,183 | 2,139 | 0.98 | 12.5 / 11.6 | 27.2 / 24.9 | |
| `text` | 2,763 | 2,719 | 0.98 | 12.2 / 11.3 | 33.7 / 30.8 | |
| `dec` | 1,258 | 1,214 | 0.97 | 15.0 / 13.0 | 18.9 / 15.8 | |
| `storeR`: 40 reads of 8 small keys | 5,562 | 4,773 | 0.86 | 14.0 / 9.8 | 77.8 / 46.9 | 405,282 / 8,838 |
| `storeR`: 256 small keys | 5,723 | 4,907 | 0.86 | 13.9 / 10.3 | 79.2 / 50.4 | 477,288 / 58,260 |
| `storeR`: 8 keys of 16,000 characters | 804,764 | 490,688 | 0.61 | 10.4 / 3.2 | 8,397 / 1,577 | 96,309,264 / 1,926,912 |
| `storeW`: 40 writes of 8 small keys | 6,495 | 5,482 | 0.84 | 11.8 / 9.0 | 76.5 / 49.6 | written: 130,956 / 13,086 |
| `storeW`: 8 keys of 16,000 characters | 206,229 | 132,024 | 0.64 | 8.1 / 3.6 | 1,667 / 474 | written: 37,508,766 / 3,681,312 |
| A public value of 4,000 integers written every turn | 22,511 | 16,469 | 0.73 | 8.5 / 3.8 | 190.9 / 62.3 | |
| `path`: 2 searches | 9,917 | 8,789 | 0.89 | 21.9 / 22.6 | 217.6 / 199.1 | 487,530 / 27,060 |
| `dear`: slices of a wide text sorted | 13,839 | 13,661 | 0.99 | 29.1 / 29.0 | 403.1 / 395.6 | |
| `arith`, run once a block | 681 | 727 | 1.07 | 18.0 / 18.4 | 12.3 / 13.4 | 900 / 900 |

- **Opening the data once a block pays where a program touches the store often**: 14 to 16 % of
  the fuel of the whole turn for small values (29 % of the reads themselves), 36 to 39 % for
  large ones. The bytes read fall 8 to 50 times.
- **It costs 7 % more for a program that runs once a block** (727 against 681): the value is
  copied when written and written as text again at the block's end. A program run rarely gains
  nothing from it.
- **An idle program is not free**: 315 units a turn, 3,150 a block, to read its state and
  return. A program that is not run at all costs nothing (the last row of the sweep). This is the
  measured case for "computed when read" (D7).
- **The time of a unit runs from 3.2 to 29 ns** across kinds. The cheapest is a large value
  copied; the dearest is `dear`, 1.3 to 2.6 times the other kinds of small values here.

### One interaction of each kind, then calls

Measured, `--sweep calls`, 55 s: 64 programs in pairs (or as said), each using its edge every
turn; a row is the block's fuel less the same population using no edge, a turn that interacts.
**Read the fuel columns.** The time columns are differences of two medians. For the first five
rows they did not reproduce (see the top of this report) and must not be used. From 10,000
characters down the table they held within roughly 10 % in three runs.

| The interaction | Fuel more than a turn without it: today | Text kept | The proposal | Microseconds, Node: today / proposal | Chromium: today / proposal |
|---|---|---|---|---|---|
| A read of the other's public value | 109 | 91 | 91 | under the noise / 1.0 | under the noise |
| A message (sent in the result, applied in a run of its own) | 549 | 515 | 515 | 10.3 / 12.0 | 10.9 / 9.4 |
| A pure call, nothing carried | 566 | 545 | 376 | 11.8 / 7.5 | 9.0 / 7.4 |
| A writing call, nothing carried | 606 | 603 | 435 | 20.6 / 7.7 | 9.8 / 7.4 |
| A pure call, 100 characters there and back | 916 | 895 | 450 | 15.8 / 9.9 | 16.0 / 7.0 |
| 10,000 characters there and back | 35,566 | 35,545 | 7,876 | 283.8 / 60.3 | 254.3 / 42.6 |
| 400,000 characters there and back | 1,400,566 | 1,400,545 | 300,376 | 10,138 / 2,129 | 15,206 / 1,397 |
| A chain of 2 calls inside one another | 1,164 | 1,151 | 782 | 23.3 / 13.8 | 27.7 / 10.5 |
| A chain of 5 | 3,031 | 2,992 | 1,851 | 51.3 / 24.7 | 40.2 / 19.5 |
| A chain of 20 | 15,035 | 14,879 | 6,973 | 211.3 / 95.2 | 166.0 / 66.8 |
| A chain of 60 | 42,554 | 42,253 | 15,105 | 491.0 / 171.1 | 404.7 / 185.9 |
| A chain of 150 | 268,600 | 267,716 | 65,263 | 2,675 / 649 | 2,242 / 573 |
| Cliques of 4: each calls 3 | 1,820 | 1,812 | 1,306 | 31.7 / 18.5 | 27.0 / 18.8 |
| Cliques of 16: each calls 15 | 9,120 | 9,084 | 6,552 | 138.0 / 89.3 | 119.9 / 75.8 |
| Cliques of 64: each calls 63 | 38,389 | 38,241 | 27,605 | 582.7 / 372.4 | 493.8 / 322.3 |
| 63 call one hub | 597 | 594 | 428 | 10.1 / 6.9 | 9.0 / 5.5 |

- **A read is 4 to 5 times cheaper in fuel than any call and joins nobody.** It is the
  interaction to prefer.
- **Without the text a call costs 28 to 34 % less fuel when nothing is carried**, and 4.5 times
  less with 10,000 characters (about 280 against 60 microseconds in all three runs).
- **A chain carries its route here** (a list of names in every call), so its cost grows with the
  square of its depth. The fuel study measured a fixed call 200 deep at 140 units a call.
- **Past 200 inside one another the run ends "too deep" (ending 4)** and changes nothing: 400 of
  400 such runs, in both boxes.
- **A cycle (A calls B calls A) is a fault (212)**: the run ends and changes nothing, 1,024 of
  1,024, after spending 329 to 456 units. With `attempt()` the caller gets the refusal as a value
  and goes on (0 faults). So two programs that must react to each other in one turn cannot call
  each other back: one of them must do the whole exchange.
- **Fan-in to a hub costs the caller no more than a pair** (428 against 435). It costs the World
  one group of 64.

### How groups grow with each shape and each kind of interaction

Measured, `--sweep shapes`, 26 s: 1,000 programs, every edge of one kind (or the four mixed),
used in half the turns. "At once" is all the fuel divided by the largest group's.

| Shape | Interaction | By geography: groups, largest | The proposal: groups, largest, at once | 5a: groups, largest, at once |
|---|---|---|---|---|
| any shape with edges | read only | 1 to 500 groups | 1,000, 1, 734 to 878 | the same |
| any shape but hubs | message only | 1 to 500 groups | 1,000, 1, 399 to 724 | the same |
| one hub | message only | 1, 1,000 | 1,000, 1, **4.6** | the same |
| power law, 2 | message only | 1, 1,000 | 1,000, 1, **16.9** | the same |
| pairs | pure or writing call | 500, 2 | 500, 2, 367 to 372 | pure: 1,000, 1 |
| chains of 8 | pure or writing call | 125, 8 | 125, 8, 105 | pure: 1,000, 1 |
| cliques of 16 | pure or writing call | 63, 16 | 63, 16, 57 | pure: 1,000, 1 |
| one hub | pure or writing call | 1, 1,000 | **1, 1,000, 1** | pure: 1,000, 1; writing: 1, 1,000 |
| 10 hubs | pure or writing call | 10, 100 | 10, 100, 9.7 | pure: 1,000, 1 |
| grid of neighbours | pure or writing call | 1, 1,000 | **1, 1,000, 1** | pure: 1,000, 1; writing: 1, 1,000 |
| random, 0.5 edges a program | writing call | 487, 15 | 487, 15, 55 | the same |
| random, 1 | writing call | 5, 884 | **5, 884, 1.13** | the same |
| random, 2 or 8 | writing call | 1, 1,000 | **1, 1,000, 1** | the same |
| power law, 1 | writing call | 4, 868 | **4, 868, 1.15** | the same |
| grid | the four mixed | 1, 1,000 | 12, 986, 1.01 | 228, 131, 7.4 |
| random, 1 | the four mixed | 5, 884 | 488, 20, 45 | 746, 14, 65 |
| random, 2 | the four mixed | 1, 1,000 | 101, 859, 1.14 | 490, 28, 36 |
| random, 8 | the four mixed | 1, 1,000 | 1, 1,000, 1 | 18, 981, 1.02 |
| power law, 2 | the four mixed | 1, 1,000 | 170, 796, 1.2 | 517, 270, 3.2 |

What makes groups merge:
- **Reads and messages never do**, on any shape. (This is how the scheduler is built, so it is a
  property of the rule, not a finding.)
- **Live links merge like a spreading fire.** Under about one live link for every two programs,
  groups stay small (random 0.5: the largest is 15). At one a program, one group holds 88 %. At
  two, everything. A grid of neighbours who all call each other is one group.
- **One hub that is called merges everyone who calls it.**
- **Messages to a hub do not merge anyone, but the hub's group does the work of all its
  senders**: with one hub, only 4.6 groups' worth of work runs at once.
- By geography is worse on every row where programs read or message; it is the same as the
  proposal where they only call.

### Over the budget

Measured, `--sweep budget`, 7 s: 40 programs that share nothing live, 40,000 units a block each;
one more whose work does not fit; 12 blocks. Speed is turns had of turns due. A group has the sum
of its programs' budgets. The share of a run, where one is used, is the dearest run that program
ever made (found in a first pass): kinder than any real stated bound.

| Case | Spent, carried over (the proposal) | Spent, a run that does not fit is cut and starts again | Room for the share first, charged what it spent | The share reserved and charged (today) | Slowest program of any other group |
|---|---|---|---|---|---|
| Every turn 5 % too much | 96 % | 90 % | 90 % | 90 % | 100 % |
| Every turn twice too much | 51 % | 50 % | 50 % | 40 % | 100 % |
| One turn of 2.5 budgets | **4.2 %** | 0 % | 0 % | 0 % | 100 % |
| In a group of 9, twice its own budget | 100 %, its group 100 % | the same | the same | the same | 100 % |
| In a group of 9, 12 budgets a block | 46 %, its group 46 % | 40 %, its group 50 % | 40 %, 50 % | 40 %, 50 % | 100 % |
| In a group of 9, one turn of 2.5 of the group's budgets | 3.3 %, its group **3.3 %** | 0 %, its group 10 % | 0 %, 10 % | 0 %, 10 % | 100 % |

- **No other group ever notices** (100 % in all 28 runs). The checker's limit on this: it holds
  by construction. Groups touch each other only through last block's values and messages, so no
  other group can wait. It is what the rule gives, and what the fuel study could not get from
  regions that share one tick.
- **Carry-over is the only way a run larger than a block's budget ends at all.** In this sweep
  carry-over is modelled as a debt: the run ends at once with its whole fuel and the debt is paid
  in later blocks, so its writes show when it starts. The real carry-over was checked apart
  (`resume`, 214 of 214).
- **Its price: the group waits behind the suspended run.** Cut and start again lets the others of
  the group go on (10 % against 3.3 %) but the large run never ends.
- **A group's budgets are shared**: a program twice over its own budget runs at 100 % inside a
  group of 9 that has room. Those who accept a live link accept to pay for each other.
- With a perfect share, reserving costs little (40 % against 51 %). The fuel study measured real
  stated bounds at 2.9 to 7.8 times what runs spend; that loss is not measured again here.

### Hostile programs

Measured, `--sweep hostile`, 4 s: 100 programs of `village` (hub by message) under 5b, 150,000
units a block each, 10 blocks.

| The hostile program | The rule | Its speed | Those in its group, or its victim | Slowest program outside | Busiest node | Messages waiting at the end |
|---|---|---|---|---|---|---|
| Asks 50 for a live link, then works 2.5 budgets a turn | they all accept | 100 % | 100 % (62 programs pay for it) | 100 % | 4,805,876 | |
| | nobody accepts a stranger | 4 % (its 4 calls a fault, 211) | | 100 % | 724,132 | |
| | they accept; a group has at most 8 budgets | 26 % | 26 % | 100 % | 1,589,183 | |
| | they accept; a group holds at most 16 programs | 61 % | 61 % | 100 % | 3,109,482 | |
| Floods one program with 400 messages a block | nothing done | 100 % | **38 %** | 38 % | 529,235 | 494 |
| | at most 4 of one sender applied a block | 100 % | 100 % | 100 % | 518,678 | 4,066 and growing |
| | the sender pays the applying | 60 % | 100 % | 100 % | 517,963 | 178 |
| | all of a block's messages in one run | 100 % | 100 % | 100 % | 514,353 | 498 |
| | 4 a sender, at most 64 waiting, the sender pays | 100 % | 100 % | 100 % | 518,678 | 164; 3,902 dropped |
| The dearest work (slices of a wide text sorted) | | 74 % | | 100 % | 571,349 | |
| Largest values: 36,000 characters kept, 400,000 in a call | | 5 % | | 100 % | 1,063,639; a juror is handed 400,131 | |
| 3 nodes in 10 away | nothing done | | | 100 % | | 205 after 10 blocks; a read of an away program is 10 blocks old |
| | at most 64 waiting for a program | | | 100 % | | 193; 12 dropped |

- **Pulling others in works only on those who accept.** Refused, the hostile program's calls
  fault and only it slows. Accepted, the group it made (63 programs) puts 4.8 million units on
  one node: a ceiling on a group is what protects the node that runs it and its jurors.
- **Large values and dear work hurt their owner only**, here. A juror of the large one is handed
  400,131 characters.
- **Away programs**: nothing breaks, but queues grow and readers see old values.
- **Flooding**: this table shows the victim's turns only, and the first report read too much
  into it. Section 5 F has the flood again with the fuel of both sides.

### The bookkeeping

Measured, `--sweep book`, 2 s. Finding the groups is written as an Era program and run in the
real box (union and find over the links that stand):

| Programs | Which links | Links | Fuel | Fuel a program | ms |
|---|---|---|---|---|---|
| 1,003 | every interaction (by geography) | 5,270 | 255,046 | 254 | 9.7 |
| 1,003 | live links (the proposal) | 1,338 | 74,487 | 74 | 1.3 |
| 1,003 | 5b | 589 | 39,769 | 40 | 0.6 |
| 10,003 | by geography | 53,624 | 2,638,168 | 264 | 42.9 |
| 10,003 | 5b | 6,022 | 407,975 | 41 | 4.6 |
| 30,003 | by geography | 161,144 | refused: the input is over 1,048,576 characters | | |
| 30,003 | 5b | 17,892 | 1,227,906 | 41 | 8.2 |

Found from nothing every block, it is 0.3 % of the work at 1,000 programs (39,769 of 15,051,702;
derived) but every node would do it, and it grows with the World. Kept between blocks, only a
changed link is paid: 365 units for a link opened (measured, the worst of 100). A message costs
512 units more than no message in this sweep (515 in `calls`, on other programs); a program's own
count of turns is in the state it already reads. Under a ceiling the list of links that stand is
needed by every juror (section 5 E), so it must be chain state and not a node's own note.

## 5. The interactions that hurt most, and what fixes each

| What hurts | What it does | The fix | Measured | The condition after the check |
|---|---|---|---|---|
| A program many ask for a value (a price list) | One group of 301 | The call runs on the last block's data | 301 groups | None found |
| A program many write to (a market) | One group of 301 | Its writes come as messages | 301 groups | Its own work grows with its users: section 7 |
| The same, with one slot a caller and no count for all | One group of 301 | Split by key | 301 groups, the same World | Only without a shared count; a real market keeps stock |
| Neighbours who call each other | One group once each has about one link | A ceiling of 16 a group | Largest 16 on every mix | A member who accepts a stranger first gives places away (E) |
| Many messages to one program | Its turns fall to 38 % | A queue with a size; a limit a sender | Work up 6 % | The sender is refused: what it learns is not designed |
| One bad message | A market applies nothing | A run that faults is done again a message at a time | Only the bad one is lost | Costs the receiver 2.6 times that block's applying |
| Goods carried in a message | 2 swords from 1 (toy) | Goods are keys of one program | 1 sword, 1 refusal (toy) | That program is a hub: section 7 |
| A price read, then an order | Seen 130, paid 140 (toy) | The order carries its limit | Not measured | A rule for programs, not for the chain |

Measured, `--sweep improve`, 30 s: 300 programs with no other interaction than the one tested.
The parts marked "after the check" are `recheck` (last section).

**A. A program everyone uses.**

| The hub | How it is used | Groups | Largest | Groups at once | Busiest node | Runs not ok |
|---|---|---|---|---|---|---|
| A clock or price list | read as the last block left it | 301 | 1 | 158 | 149,872 | 0 |
| | asked by a pure call: a live link (the proposal) | **1** | **301** | 1 | 3,926,388 | 0 |
| | a pure call run on the last block's data (5a) | 301 | 1 | 159 | 162,721 | 0 |
| A market | a writing call, one count for all (the proposal) | **1** | **301** | 1 | 4,147,792 | 0 |
| | a writing call into the caller's own slot (the proposal) | **1** | **301** | 1 | 4,042,890 | 0 |
| | the same, the hub split by key (5b) | 301 | 1 | 159 | 167,151 | 0 |
| | split by key, but it keeps one count for all | 301 | 1 | | | 7,469 faults (209) |
| | by message, one run a message | 301 | 1 | 7.6 | 608,076 | 0 |
| | by message, one run a block (5c) | 301 | 1 | 12.3 | 383,637 | 0 |

- A pure call on the last block's data makes a price list free to ask.
- A hub split by key needs a hub whose `put` reaches only its caller's slot. One count for all
  cannot be split: the box refuses the write (209). The split World equals the joined one
  (section 2) and no key was written by two groups. Inside `put` such a hub sees its own shared
  keys as the last block left them, so splitting works only for a hub with no shared state.
- By message nobody is joined, and the hub's own group does all the applying: 12 groups' worth at
  once. How the applying is done is part F.

**B. Links that close by themselves** (neighbours on a grid who make a writing call in some
blocks):

| A call wanted in | A link closes at once | 3 blocks after its last use | 15 blocks after | Never |
|---|---|---|---|---|
| 5 % of the blocks | 242 groups, largest 11 | 109, 52 | 2, 300 | 2, 300 |
| 20 % | 108, 37 | 1, 300 | 1, 300 | 1, 300 |
| 50 % | 3, 300 | 1, 300 | 1, 300 | 1, 300 |

Closing helps only when calls are rare and the link closes almost at once. It is not a defence.

**C. Messages in one run a block**: with one message every other turn to 8 others, 7,730,369
units a block against 9,497,946 (19 % less) and 3,300 runs against 14,780. With one other: 5 %
less. This gain is real, but the rule as first written ("all of a block's messages for a program
in one run") was broken twice by the checker. Part F restates it.

**D. A ceiling that slows** (cliques with live links; a group has at most 8 budgets):

| Cliques of | No ceiling: speed, busiest node | At most 8 budgets: speed, slowest, busiest node |
|---|---|---|
| 4 | 100 %, 226,111 | 100 %, 100 %, 226,111 |
| 16 | 100 %, 893,332 | 99 %, 88 %, 865,465 |
| 64 | 100 %, 5,055,727 | **13 %, 10 %**, 675,013 |

Nobody is refused and the node is protected, but everyone in a large group is slow.

**E. A ceiling that refuses** (a group holds at most G programs; a link that would pass it does
not stand, and a writing call along it is refused and goes as a message):

| The graph, writing calls only | No ceiling: largest, busiest node | At most 4 | At most 16 | At most 64 |
|---|---|---|---|---|
| Random, 2 a program | 300, 4,656,418 | 4, 278,061; 1,966 calls a block as messages | 16, 705,224; 1,653 | 64, 1,831,625; 1,360 |
| Random, 8 | 300, 8,471,823 | 4, 556,609; 10,581 | 16, 923,884; 9,912 | 64, 2,833,545; 8,293 |
| Power law, 2 | 300, 4,610,924 | 4, 368,334; 2,099 | 16, 728,805; 1,827 | 64, 1,451,107; 1,600 |

Every program keeps 100 % of its turns and the World is the same whether run in groups or in one
run (section 2). The cost is the delay: those calls are applied one block late.

*After the check.* The checker found two things wrong here.

First, in 5e the **host** turned a refused call into a message by rewriting the program's plan.
A real program writes `let v = call(...)` and uses `v`; a message has no value to give back. So
"nothing faults" was true only because the host cheated. In 5f the programs do it themselves:
every call is made with `attempt()`, and a writing call that comes back refused (211) is sent as
a message by the program, in the same turn. Measured (`recheck safe`, 3 mixes, 3 seeds): the same
calls are refused (29 to 50 a block on `village`, 388 to 451 on `bazaar`), no run faults, at most
0.5 % more fuel, and the World is the same in groups and in one run on 9 of 9.

Second, **a stranger can take a group's places.** The checker's case: 16 groups of 8 programs
that make writing calls to each other; one more program asks one member of each of 15 groups for
a live link, and those 15 accept. The other 7 of each group never deal with it. Measured again
(`recheck squat`, 2 s, 5 blocks):

| Model | Largest group: without / with the stranger | Refused calls in 5 blocks: without / with | Mates who never linked to it whose final state differs | Slowest mate | Busiest node, with |
|---|---|---|---|---|---|
| 5b, no ceiling | 8 / 121 | 0 / 0 | 0 of 105 | 100 % | 2,575,278 |
| 5e, at most 16; the stranger's links are the oldest | 8 / 16 | 0 / 5,260 | **105 of 105** | 100 % | 593,797 |
| 5f, at most 16; the stranger's links are the oldest | 8 / 16 | 0 / 5,260 | **105 of 105** | 100 % | 728,279 |
| 5f, at most 16; the stranger's links are the newest | 8 / 9 | 0 / 352 | **0 of 105** | 100 % | 525,914 |
| 5b and a group has at most 16 budgets | 8 / 121 | 0 / 0 | 105 of 105 | **20 %** | 824,859 |

- **Links oldest first protects groups that stand.** When the groups' own links are older, the
  stranger gets one group (9 programs), its other 14 links do not stand, and the 352 refused
  calls are its own. Nobody else computes anything different.
- **It does not protect a group whose member accepted the stranger first.** The stranger and its
  15 hosts fill a group of 16. Every later link from a mate to its host passes the ceiling, so
  the mate's calls arrive one block late: 105 programs that accepted nothing compute something
  else. This is the flaw the first report used to reject option 2 (b), back for writing calls.
- **No option escapes it.** With no ceiling the mates compute the same but are pulled into one
  group of 121 on one node (2.6 million units). With a ceiling on the budget they fall to 20 %
  of their turns. A group is a shared thing: what one member accepts, all its mates carry.
- **What follows for the rule.** The one who can repair it is the host: it closes the link with
  the stranger. So accepting a link must be a decision that sees the room left in the group, and
  closing must be open to either side at any block. Neither was measured.
- **What follows for the jury.** Whether a mate's call is refused depends on links in another
  group. The list of links that stand, with their age, is chain state every juror is handed.

**F. How a block's messages are applied** (after the check; measured, `recheck hub`, 16 s, and
`recheck poison`, 2 s). The first report recommended one run for all of a block's messages. The
checker broke it twice. The input of a run is limited to 1,048,576 characters: past that the run
is refused and every message of the block is lost. And one message that faults voids the whole
run. Four ways were measured on a hub every program messages every turn:

| Messages a block | Characters each | One run a block (5c, withdrawn) | Runs of at most 262,144 characters, with retry (5f) | The same, each message under `attempt()` | One run a message |
|---|---|---|---|---|---|
| 5,000 | 75 | all applied, 205 a message | all, 204 | all, 397 | all, 355 |
| 10,000 | 75 | all, 205 | all, 204 | all, 397 | all, 355 |
| 14,000 | 75 | **half lost** (one block of two over the limit) | all, 204 | all, 397 | all, 355 |
| 30,000 | 75 | **all lost** | all, 204: 6,133,287 a block, 98 % of a second at the factor 10 | all, 397: 191 % | all, 355: 170 % |
| 3,000 | 275 | all, 304 | all, 303 | all, 521 | all, 455 |
| 5,000 | 275 | **all lost** | all, 303 | all, 521 | all, 455 |
| 10,000 | 275 | **all lost** | all, 303: 48 % | all, 521: 83 % | all, 455: 73 % |

And with one bad message a block sent to the market of `village` (100 programs, 8 blocks; two
kinds of bad message, with the same result):

| How messages are applied | Honest messages applied, no bad message | With one bad message a block | Lost | Fuel of the applying: without / with |
|---|---|---|---|---|
| One run a block (5c, withdrawn) | 112 | **0** | 120 | 24,079 / 19,109 |
| One run a message | 112 | 112 | 8 (the bad ones) | 40,108 / 42,660 |
| Runs with each message under `attempt()` | 112 | 112 | 8 | 45,407 / 48,531 |
| Runs with retry (5f) | 112 | 112 | 8 | 24,079 / **61,815** |

- **"Retry" means**: a run that faults has changed nothing, so its messages are applied again,
  each in a run of its own. Only the bad one is lost.
- **It is the cheapest safe way when nobody attacks** (204 units a message, the same as the
  unsafe run) and it has no limit of input. Under one bad message a block the receiver pays 2.6
  times (61,815 against 24,079), which is 1.4 times what "one run a message" pays under the same
  attack.
- **One run a message is the simple safe way**: 355 units a message, always, and nothing new to
  build.
- **Doing the undo inside one run with `attempt()` is the dearest** (397): a call for each
  message costs more than a run for each. A cheaper undo inside the box was not built.
- **A bad message costs its sender nothing here.** Charging the sender of a message that faults
  for the wasted run was not measured.

A flood (one program sends 400 messages a block to one other; 100 programs of `village`, 150,000
units a block each, 10 blocks; measured, `recheck flood`, 3 s). The victim spends 232,801 units
in 10 blocks with no flood (231,165 where messages share runs).

| The rule | Victim's fuel, flooded | Against no flood | Attacker's own fuel | Billed to the attacker | Victim's turns | Attacker's turns | Waiting at the end | Dropped |
|---|---|---|---|---|---|---|---|---|
| Nothing | 1,374,035 | 5.9 times | 665,094 | 0 | **38 %** | 100 % | 494 | 0 |
| One run a block (withdrawn) | 949,610 | 4.1 times | 665,094 | 0 | 100 % | 100 % | 498 | 0 |
| One run a block; the sender pays its share | 949,610 | 4.1 times | 665,094 | 719,731 | 100 % | 100 % | 498 | 0 |
| One run a message; the sender pays | 1,058,303 | 4.5 times | 399,295 | 825,269 | 100 % | 60 % | 178 | 0 |
| 4 a sender a block, at most 64 waiting; the sender pays | 245,825 | **1.06 times** | 665,094 | 12,791 | 100 % | 100 % | 164 | 3,902 |
| 40 a sender a block, at most 256 waiting; the sender pays | 360,912 | 1.55 times | 665,094 | 127,878 | 100 % | 100 % | 352 | 3,386 |
| 4 a sender, at most 64 waiting; the receiver pays | 245,825 | 1.06 times | 665,094 | 0 | 100 % | 100 % | 164 | 3,902 |
| Runs with retry; 4 a sender, at most 64 waiting; the sender pays its share (5f) | 238,776 | **1.03 times** | 665,094 | 8,342 | 100 % | 100 % | 164 | 3,902 |

- **"The sender pays" protects the victim's turns, not its node.** The victim's group still does
  4.1 to 4.5 times its normal work, and so do its producer and its three jurors. The checker
  found this; these rows confirm it.
- **A flood costs the victim more than the attacker** when nothing bounds it: the victim's extra
  work is 1.1 to 2.1 times the attacker's own fuel. (The checker's table gives 1.07 for the row
  "one run a message; the sender pays"; the same two fuels give 2.07. The finding is the same.)
- **What bounds the node's work is the queue**: a size, and a limit for each sender a block. With
  4 a sender and 64 waiting the victim's work rises 3 to 6 %. Who pays then changes almost
  nothing (245,825 either way).
- **The price is refusal**: 3,902 of 4,000 messages were dropped. A quota without a size leaves a
  queue that grows without end (4,066 waiting after 10 blocks in `hostile`).
- **"The sender pays its share of a run" is now defined and measured**: each sender is billed the
  run's fuel in proportion to its count of messages. In the first report the switch did nothing
  when messages shared a run; the checker found that.
- Many senders of 4 messages each are bounded by the size alone: at most 64 applied a block,
  about 18,000 units at 286 a message, 12 % of this victim's budget (derived).

**G. Goods and prices across a block** (the checker's toy of the rules in plain JavaScript, not
the box; `recheck toy` prints it again):

- **Goods carried in a message can be spent twice.** A hostile seller with 1 sword sends "a
  sword" to two buyers in one block. Each buyer checks the seller's stock by a read, which is one
  block old and shows 1. Result: 2 swords made, and the seller still has 1.
- **Safe when one program owns the goods.** With an items program that owns every sword, a
  transfer is a message to it, applied in order: buyer 1 gets it, buyer 2 is refused, the seller
  has none.
- **A price read, then an order.** The buyer saw 130; 140 was in force when the order was
  applied. An order acts on a state two blocks after the one it was based on.

**Not tried: a price on opening a link.** Nothing here can measure what players would pay. The
fuel of opening one is 365 units.

## 6. The model recommended

Rules short enough for a contract. Each is as it stands after the check.

1. **Every key has one owner, a program. Only that program's code writes it.** Goods that change
   hands are keys of one program that keeps them (an items program, a market). A message never
   carries goods; it asks their keeper to move them.
2. **The block is the World's only clock.** Each program counts its own turns.
3. **A program reads another program's data as the last block left it.** A read never joins.
4. **A reading entry of another program runs on the last block's data, always.** It never joins.
5. **A message is applied by its receiver in the next block**, before its turns, in the order
   (block sent, sender, number). The chain, not the sender, says who sent it and to whom. A
   message that faults is undone alone: the others of the block are applied. A message states
   its own conditions (a limit price), because the state it meets is two blocks newer than the
   one its sender read.
6. **A program states the size of its queue and the most it takes from one sender a block.** What
   is past either is refused. This is what bounds the work a stranger can put on a node. The
   sender pays for the applying.
7. **A live link is the only way two programs run together.** One asks, a rule of the other
   accepts, it stands from the next block. Either side closes it at any block. A call that may
   write, along no link that stands, is refused, and the caller sees the refusal and decides
   (most will send a message). The chain never turns a call into a message by itself.
8. **A group is the programs joined by links that stand. It holds at most G programs.** Links
   are taken oldest first; one that would pass G does not stand. A newcomer cannot take a place
   from a link that stands. A program that accepts a link shares its group's places with whoever
   it accepted.
9. **An entry whose reach names only a key of its caller is no link** (a program split by key).
10. **A program meant for many takes its writes by message.** It has a limit of its own (section
    7) and is split into several programs before it reaches it.
11. **A group's data is opened once a block and written once. Values cross a call as values.**
12. **A group has a budget of fuel a block**, the sum of its programs' up to a ceiling. It is
    charged what it spends. Work that does not fit is carried over by the box. Only that group's
    turns slow.
13. **A group is run by the node of one of its programs and again by a jury of 3.** A juror is
    handed the group's own data, the other programs' values it reads, its messages, and the
    World's list of links that stand.

What was measured for each rule, and what was not:

| Rule | Measured | Not measured |
|---|---|---|
| 1 | No key written by two groups in any run; the toy of goods | A real items program; its load |
| 3, 4 | Section 3, `shapes`, `improve` A | |
| 5 | Order and delay; "undone alone" as runs with retry and as a run a message (section 5 F) | The chain stamping sender and receiver; a cheap undo inside the box; limits in orders |
| 6 | The flood, four ways (section 5 F) | What a refused sender learns; a queue's size as a program's own statement (a switch of the model here) |
| 7 | Refusal (211) and the program's own fallback (5f) | Acceptance as a program's rule (a switch of the generator here); closing by either side |
| 8 | Oldest first, both orders (section 5 E) | An accepting rule that sees the group's room |
| 9 | `improve` A, `equal` | A reach for each entry does not exist in Era |
| 10 | Section 7 | Splitting a market in several |
| 11, 12 | `models`, `work`, `calls`, `budget`, `resume` | A suspended run when its group changes |
| 13 | The characters handed (data, values, messages) | Program texts, proofs of values, the list of links, a real jury |

**What real systems of this kind do** (from memory, not checked):
- Solana has a transaction name the accounts it reads and writes before it runs; transactions
  that write no account in common run side by side. That is rule 9 and "one owner a key".
- Sui tells objects one account owns from shared ones; work on owned objects needs no common
  ordering. That is rule 1.
- NEAR and the Internet Computer make a call between contracts a message applied later, never
  inside the caller's run; each contract's state is its own. That is rule 5 without rule 7.
- Aptos runs a block's transactions side by side in hope and runs again those that met. Nothing
  here does that: a group is known before it runs.
- Ethereum runs everything in one order, with calls inside one another. That is "today".

## 7. Where the recommended model stops working

**One program most of the World writes to.** By message nobody is joined, but the hub applies
every message itself, and its producer and three jurors each do it.

- Applying alone, with runs and retry: 204 units for a message of 75 characters, 303 for one of
  275 (measured, `recheck hub`). 30,000 small messages a block take 98 % of a node's second at
  the factor 10 (measured). For messages of 275 characters the same second is full near 20,000 a
  block (derived: 6,250,000 / 303; measured to 10,000: 48 %).
- With a run for each message: 355 and 455 units, so about 17,600 and 13,700 a block (derived).
- Each juror is also handed the messages: 30,000 of 75 characters are 2.25 million characters a
  block (derived).
- Under attack by bad messages the applying costs up to 2.6 times (section 5 F), so a market
  that must stay safe plans for less than half of those figures (derived).

On the trade mix, with the market used by more and more programs (measured, `recheck
bigmarket`, 49 s, 3 blocks; `bazaar`, 2 programs a node):

| Programs | Share that use the market | Model | Largest group | Busiest node, fuel | Messages the market applied | Lost | The market's group, fuel in its dearest block | Of a second at 10 |
|---|---|---|---|---|---|---|---|---|
| 300 | half | 5e | 16 | 5,056,673 | 545 | 0 | 2,794,329 | 45 % |
| 300 | half | 5f, the market by message | 16 | 4,219,389 | 594 | 0 | 97,071 | 1.6 % |
| 3,000 | half | 5d (no ceiling) | **1,423** | **156,698,169** | 5,718 | 0 | 904,194 | 14 % |
| 3,000 | half | 5e | 16 | 6,571,456 | 5,690 | 0 | 3,173,748 | 51 % |
| 3,000 | half | 5f, the market by message | 16 | 6,286,024 | 5,718 | 0 | 902,594 | 14 % |
| 3,000 | all | 5e | 16 | 5,909,853 | **0** | **11,311** | 2,246,120 | 36 % |
| 3,000 | all | 5f | 16 | 7,468,701 | 11,311 | 0 | 4,031,001 | 64 % |
| 3,000 | all | 5f, the market by message | 16 | 6,298,166 | 11,359 | 0 | 1,794,913 | 29 % |

- **5e lost every message to the market** once all 3,000 programs used it (the checker's
  finding). Its busiest-node figure hid this, because a refused run costs little.
- **5f loses none.** The market's work is then visible and it grows with its users: 1.6 %, 14 %,
  29 % of a second. At this rate one market holds about 10,000 programs of this mix that all
  trade on it (derived: 3,000 programs take 29 %).
- **Without a ceiling the trade mix does not scale at all**: a group of 1,423 and 157 million
  units on one node at 3,000 programs.

**Heavy programs under a ceiling that counts programs.** On `bazaar` the busiest node has 4.2 to
5.5 million units at 300 programs and 6.3 to 7.5 million at 3,000 under 5f: 68 to 119 % of its
second at the factor 10. It is not the World's size that does it. A program of this mix spends about
110,000 units a block (derived: 33.4 million for 302), a full group of 16 about 1.8 million, and
a node runs its own group and three it is drawn for (derived: 7.1 million). So 16 is too many
for programs this heavy with a jury of 3. The ceiling should count work, or G should follow the
budget. That was not measured.

**A dense fight** is one group on one node, up to G. Past G the calls are a block late.

**A group's members carry each other**: its budget (section 4), its places (section 5 E), its
waiting behind a carried run.

**Trade is slower than a call.** Goods live in one program, so a swap is two messages and two
blocks through it, or a live link with it.

**Nodes that are away.** With 3 nodes in 10 away, queues grew (205 waiting after 10 blocks) and
their values were read 10 blocks old. A queue's size bounds the first; nothing here bounds the
second.

## 8. How much the conclusions depend on the mix

Synthetic programs are not what players and their AIs will write. The main table was run again on
three mixes and three seeds (measured, `--sweep mix`, 80 s; 300 programs; Node):
`village` (above); `bazaar`: few hubs and many leaves, store work, values of 800 characters, a
market half of them write to, edges 3 messages, 3 writing calls, 2 pure calls, 1 read; `workshop`:
path searches, quadratic and decimal work, 0.3 edges a program, mostly reads.

| Mix (seeds 1, 2, 3) | Fuel: proposal / today | Largest group of 300: proposal | 5a | 5d | 5e | Busiest node against today's: proposal | 5d | 5e | Bytes read against today |
|---|---|---|---|---|---|---|---|---|---|
| `village` | 0.89, 0.88, 0.89 | 246, 261, 264 | 91, 77, 111 | 12, 12, 15 | 16, 16, 16 | 0.71, 0.82, 0.79 | 0.16, 0.13, 0.15 | 0.16, 0.17, 0.15 | 0.10, 0.08, 0.08 |
| `bazaar` | 0.66, 0.66, 0.66 | 292, 294, 295 | 256, 236, 258 | **171, 161, 161** | 16, 16, 16 | 0.65, 0.65, 0.65 | **0.40, 0.46, 0.38** | 0.09, 0.11, 0.11 | 0.10, 0.10, 0.10 |
| `workshop` | 0.89, 0.90, 0.90 | **2, 3, 2** | 1, 1, 1 | 1, 1, 1 | 1, 1, 1 | **0.06, 0.06, 0.06** | 0.06 | 0.06 | 0.03, 0.03, 0.03 |

5f on the same nine populations (measured, `recheck safe`, 24 s): the largest group is 16, 16, 16
on `village` and `bazaar` and 1 on `workshop`; its fuel is at most 0.5 % above 5e's; its busiest
node is within 0.4 % of 5e's; no message is lost and no run faults.

Conclusions that **hold** on every mix and seed:
- By geography, and today, give one group.
- The proposal's fuel is 10 to 34 % under today's, and it reads 10 to 30 times fewer bytes.
- Without stale reads `village` and `workshop` are one group (all nine runs) and `bazaar`, which
  has few reads, is one group of 296 to 299 of 302.
- A ceiling of 16 gives a largest group of 16 and a busiest node at 6 to 17 % of today's.
- The seed moves no conclusion. It moves the numbers: the proposal's largest group by 7 %, 5a's
  by up to 44 % (77 to 111), the fuel by up to a quarter.

Conclusions that **flip** with the mix:
- **Is the proposal alone enough?** Yes on `workshop` (groups of 2 or 3, the busiest node at 6 %
  of today's). No on `village` and `bazaar` (one group of 81 to 98 %).
- **Do stale pure calls and hubs by message suffice without a ceiling?** Yes on `village`
  (largest 12 to 15). No on `bazaar` (161 to 171 at 300 programs, 1,423 at 3,000): there the
  leaves themselves make writing calls to popular programs. Only the ceiling bounds it.
- **Does a node's work stay flat as the World grows?** Yes on `village` with 1 program in 10 on
  the market. No once most programs trade on one market (section 7; found by the checker).
- **How much "opened once" buys**: 10 % on `village` and `workshop`, 33 % on `bazaar`.
- **Whether messages matter**: on `workshop` almost nothing changes without them (largest 3).
- **Whether the text at calls matters**: 2 % on these mixes; 4.5 times where values are large.

What no mix here holds: programs written to defeat the rules together (two hostile programs that
accept each other), programs whose plan changes with what they read, and real game logic.

## 9. The decisions that are the maintainer's

Each as a question. The first option is the one this study recommends.

1. **Is the program the unit, and the land gone from the chain?**
   - (a) Yes: a program and the keys it owns. A player's land is programs he links as he likes.
     Cost: D1, D6, D12 and D14 are rewritten; rows 14 to 18 and 22 of the contract change; the
     game's state by region (built) is cut again by program.
   - (b) A player's programs are always one group. Cost: a land of 100 programs is one group that
     takes 95 % of a second with its jury work (measured, `nodes`), whether or not they touch.
   - (c) Regions of one land, as decided. Cost: by geography everything that reads a neighbour
     joins it: one group on every mix measured.

2. **A pure call of another program: on which data?**
   - (a) Always the last block's. Cost: a program never sees what another did in this block
     without a live link and a writing entry.
   - (b) Live when the two are in one group, else the last block's. Cost: what a program computes
     depends on who else is linked (measured: two schedulers that must agree gave two Worlds).
   - (c) Always live: a pure call is a link. Cost: one program many ask joins them all (one group
     of 301; 246 of 303 on `village`).

3. **What happens when a group would grow past its ceiling?**
   - (a) The link does not stand, oldest links first; the call is refused and the program
     decides. Cost: those calls go a block late as messages (29 to 50 a block on `village`, 388
     to 451 on `bazaar`); up to 0.5 % more fuel; a member who accepted a stranger first leaves its
     later mates a block late until it closes that link (105 of 105 measured); the links that
     stand become chain state every juror is handed; G counts programs, not work (16 heavy
     programs put up to 7.5 million units on a node).
   - (b) The group shares a capped budget and slows. Cost: 13 % speed for all 64 of a group of
     64; under the same stranger 105 mates fall to 20 % of their turns. Nobody is delayed or
     refused.
   - (c) No ceiling. Cost: one node runs a group of any size: 32.9 million units on `bazaar`
     (157 million at 3,000), 139 million at 10,000 programs of `village`; under the stranger one
     group of 121. Nobody's result changes.

4. **How are a block's messages for one program applied?**
   - (a) In runs of bounded size; a run that faults is done again a message at a time. Cost: 204
     units a message; a program needs an entry that takes several; one bad message a block costs
     the receiver 2.6 times that block's applying.
   - (b) One run a message. Cost: 355 units a message, always (1.7 times); nothing new to build;
     a hub's limit falls from about 30,000 to about 17,600 small messages a block.
   - (c) One run for all of a block. Withdrawn: one bad message voids them all, and past
     1,048,576 characters all are lost.

5. **What bounds the work a stranger's messages put on a node?**
   - (a) The receiver states a queue size and a limit a sender; the sender pays. Cost: what is
     past is refused (3,902 of 4,000 in the flood measured); what the sender learns is not
     designed; a busy market must state a large queue and then carries that work.
   - (b) The sender pays, no queue size. Cost: the victim's node, and its jurors, still do 4.1
     to 4.5 times the work; only its turns are kept.
   - (c) A limit a sender, no queue size. Cost: the queue grows without end (4,066 after 10
     blocks).

6. **Where do goods that change hands live?**
   - (a) In one program that keeps them; a transfer is a message to it. Cost: that program is a
     hub every trade messages, so its limit (about 20,000 trades a block on one node) bounds its
     trade; a swap takes two blocks, or a live link.
   - (b) One keeper for each kind of thing or each market. Cost: the same rule with the load
     spread; a swap across two keepers needs both. Not measured.
   - (c) Carried in messages and checked by a read. Not safe: 2 swords from 1.

7. **A group's budget.**
   - (a) Each program brings its own; the group has their sum, up to a ceiling. Cost: a heavy
     member spends the others' room (100 % speed while there is room; all at 46 % when not).
   - (b) Each program keeps its own inside the group. Cost: not measured; a run in a group may
     call the others, so whose fuel a call spends must be defined.
   - (c) One fixed budget a group. Cost: large groups slow in proportion (13 % at 64).

8. **A run that does not fit its block.**
   - (a) Carried over by the box (the fuel study's question 5). Cost: its group waits behind it
     (3.3 % for all 9 measured); the text of a suspended run is not built.
   - (b) Cut and started again. Cost: a run larger than the budget never ends (0 %).
   - (c) A share reserved before it begins. Cost: the same, and the fuel study's 4.1 times.

9. **Who keeps popular programs from taking live writing calls from everyone?**
   - (a) The charter: the AIs that judge a new thing refuse a program meant for many that takes
     writes otherwise than by message or by a slot for each caller; the ceiling is the net. Cost:
     one more thing a validator judges.
   - (b) The ceiling alone. Cost: the 15 oldest callers are live and the rest a block late; on
     `bazaar` the market's group then does 2.8 to 4.0 million units a block against 0.1 to 1.8
     by message.
   - (c) Nothing. Cost: decision 3 (c).

10. **How long does an unused link stand?**
    - (a) It closes after a few blocks without use. Cost: 365 units to open it again and a block
      of waiting; it frees places in a group, and it shrinks groups only when calls are rare
      (largest 11 against 300 at 5 % of the blocks; nothing at 20 %).
    - (b) Until one side closes it. Cost: groups only grow, and a stranger keeps the places it
      took.

11. **Where do messages travel?** (Not measured: reasoning only.)
    - (a) Node to node, with one digest of each group's sent messages on the common chain. Cost:
      not built; a receiver must be able to prove a message was sent.
    - (b) Whole on the common chain. Cost: every node carries them: about 107,000 characters a
      second at 1,000 programs of `village` (derived: 1,376 messages a block of 78 characters).

12. **Whose digest?** (Reasoning only.)
    - (a) One digest for each program's own keys; a group's block signs its programs' digests.
      Cost: more digests; a tree of them by program.
    - (b) One for each group. Cost: groups change every block, so a digest has no lasting name.

## 10. What it would change, named

In `blockchain/CONTRACT.md` (nothing is rewritten here):

| Section | What changes |
|---|---|
| "The box", **State** | A read of another program's key gives the last block's value; a group's data is opened once a block and written once |
| "The box", **What the language gains**; `LANGUAGE.md` CALLS | Values cross a call without the canonical text; a call that may write needs a live link (a new fault, seen by `attempt()`); a reading entry of another program runs on the last block's data; a reach for each entry; a program's own name, and the sender of a message, given by the box; a test for a key that is not there |
| "The box", how a run ends | Carry-over (the fuel study's row) |
| "The chain", rules that run by themselves | A program's turns, a group's budget charged as spent, in place of a fixed order and a share |
| "The World in regions", **Regions of one land**; **A region's block**; **The jury of runs** | A group of programs in place of a region; its producer; its jury; what a juror is handed, with the links that stand |
| "The World in regions", **The state digest** | Decision 12 |
| "The World in regions", **A fight across a border joins the regions** | A live link, accepted, closed by either side; the ceiling of a group, links oldest first, and what happens past it (decision 3) |
| "The World in regions", "Peaceful crossings are messages between regions" | Messages between programs: their order; a message that faults undone alone (decision 4); a queue's size and a limit a sender (decision 5); who pays |
| "The World in regions", **A region whose only player is away** | A program whose node is away: its queue, what readers see |
| "The World in regions", **New things of the chain, not built** | Links asked, accepted and closed, kept as chain state with their age; messages; the hand-over to a juror of a group |
| The game's programs (items, market) | Goods kept by one program each; an order carries its limit (decision 6) |
| Limits: "the fuel of a call (10,000,000) bounds how many lands one run may join" | No longer: a group is many runs; the ceiling G bounds it. New limits named: a hub's messages a block; the characters of one run of messages |
| Deliveries, rows 9, 11, 12, 14 to 18, 22 | By program in place of by region; the market as a program written to by message, not "on the common chain" |

In `blockchain/study/scale/DECISIONS.md`:

| Decision | What changes |
|---|---|
| D1 (regions of one land) | The unit is the program (decision 1) |
| D2 (3 jurors on every block of a region) | Kept, of a group. It is also why 16 heavy programs a group is too many (section 7) |
| D6 (a fight joins the regions; a ceiling on lands joined) | A live link; the ceiling counts programs; past it a call is refused and goes as a message (decision 3) |
| D7 (needs and timers computed when read) | Kept, and measured: an idle program costs 315 units a turn, one not run costs nothing |
| D8 ("no limits on what fits inside a land") | The budget is a group's (decision 7) |
| D11 (the delay of an order) | One more block wherever an order's effect crosses by message; two for a trade through a keeper of goods |
| D12 (the far view's summary of a region) | Of a program or a place: not studied |
| D14 (a region whose only player is away) | A program whose node is away (decision 5 for its queue) |
| D15 (the order of construction) | "The game's state by region" and "the split" are by program |

D3, D4, D5, D9, D10 and D13 are untouched.

## 11. Claims the checker refuted or limited

The checker reran all 13 sweeps and probed the study (`CHECK.md`). Its reruns matched every exact
number. These claims of the first report did not stand. For each: what the checker measured, what
was run again here, and what the report says now.

1. **"A hub by message holds to about 17,000 messages a block." Refuted.** The figure was derived
   from fuel alone. The box's input limit stops one run a block at about 14,000 messages of 75
   characters or 3,800 of 275, and then every message of the block is lost. With 3,000 `bazaar`
   programs on one market, the market applied 0 of 11,311. *Run again*: `recheck hub`, `recheck
   bigmarket`. *Now*: the rule "one run a block" is withdrawn. Messages go in runs of bounded
   size. Nothing is lost at 30,000 a block. The limit is about 30,000 small messages a block
   (measured: 98 % of a second) or 20,000 of 275 characters (derived) (section 7). "A node's
   work stays flat" is said only for `village`; for one popular market it is said not to hold.
2. **One bad message shut down a hub that applied a block's messages in one run. Confirmed** (0
   of 112 honest messages applied; a second kind of bad message does the same). *Run again*:
   `recheck poison`. *Now*: a run that faults is done again a message at a time: 112 of 112
   applied, only the 8 bad ones lost, at 2.6 times the fuel in the attacked blocks. The sim no
   longer counts the messages of a faulted run as delivered. That the chain should stamp sender
   and receiver is stated as a rule, not measured.
3. **The ceiling changed programs that accepted nothing. Confirmed** (105 of 105). *Run again*:
   `recheck squat`. *Now*: links stand oldest first, which protects groups that stand (0 of 105)
   and does not protect a group whose member accepted the stranger first (still 105 of 105). The
   report says so in the rule, in section 5 E and in decision 3, with the cost of the two other
   options under the same attack.
4. **The host, not the program, turned a refused call into a message. Confirmed by reading the
   code.** *Run again*: `recheck safe`, `recheck scale`. *Now*: in 5f the programs do it with
   `attempt()`; the same groups, the same refused calls, at most 0.5 % more fuel, no fault, the same
   World in groups and in one run (9 of 9). A demoted call still loses its chain of further
   calls.
5. **"The sender pays" was never applied when messages shared a run, and does not protect the
   victim's node. Confirmed.** *Run again*: `recheck flood`. *Now*: the share is defined and
   charged (719,731 units billed in the case measured). The report no longer offers it as the
   defence: the queue's size and a limit a sender are (the victim's work up 3 to 6 %).
6. **Times of single small calls did not reproduce, and the noise was understated. Confirmed.**
   A third run moved them again (pure call 7.5, 13.8, 9.8 microseconds). *Now*: those times are
   withdrawn; the noise is stated as up to 9 % for whole blocks; the 213 % of the proposal at
   1,000 programs is given as 213 to 229 %.
7. **Goods and prices under stale reads and late messages** (a toy of the rules). Goods carried
   in a message are spent twice; an order acts two blocks after what its sender saw. *Run
   again*: `recheck toy` prints the checker's toy. *Now*: rules 1 and 5 say it, decision 6 asks
   it, and the keeper of goods is named as a hub with the limit of section 7.
8. **Smaller limits, each now said where the claim is made.** "Over budget, only the group
   slows" holds by construction, and carry-over there is a debt (section 4). "Today equals the
   proposal, 6 of 6" rests on 3 real cases (section 2). A third of a store program's turn is
   building key text (section 1). The bookkeeping's message costs 512, not 515 (section 4). What
   a juror is handed leaves out program texts, proofs and the links that stand (section 6).

What the checker confirmed and this report keeps unchanged: the exact reruns; the same World
where the model says so; reads and messages never join; the proposal as stated does not scale on
`village`; the baseline "by geography" is fair; the sizes and fuel of 5a, 5d and 5e; the scale
table on `village`; the ingredient gains; the mix table; the Era gap of `read(k) == null`.

## 12. What a simulation cannot show, and what was not measured

- **Real programs.** Every conclusion on group sizes rests on a graph the generator drew. Real
  programs call, read and trade as their authors and their AIs choose.
- **A network, a real jury, a late or lying node.** A node's work here is a sum of fuel; the draw
  of jurors is a hash. Nothing was sent anywhere.
- **A second machine**, a phone, a slower processor. All timings are one desktop.
- **Timings of the rechecks.** `recheck` is Node only and untimed. 5f has fuel and structure, no
  milliseconds and no Chromium run.
- **The copy `live` of the box under attack.** It was built for this study. On a key opened for
  the first time its copy is not charged; its limits of size count a character outside ASCII
  once; it has no `scan` over keys made in the same block (no program here scans). Its prices are
  the fuel study's proposal and were not attacked. The checker did not attack it either.
- **A cheap undo of one message inside a run.** The box has none; `attempt()` costs more than a
  run each. Whether one can be built is open.
- **Charging the sender of a message that faults**, and what a refused sender learns.
- **The chain stamping a message's sender and receiver.** Here the sender writes both fields.
- **Links as chain state.** A link stands here in the block it is wanted, not the next. Who
  accepts is a switch of the generator, not a program's rule. Ages were given by hand in one
  case; everywhere else all links have one age and stand in the order of names.
- **An accepting rule that sees the group's room, and a link closed by either side.**
- **A ceiling that counts work instead of programs.**
- **A market split in several, or one keeper for each kind of goods.**
- **A suspended run** when its group changes, and its writes showing only when it ends.
- **Each program with its own budget inside a group** (decision 7 b).
- **Messages that expire.**
- **Data made by one program and owned by another** as a sweep of its own (it is in the
  generator, `mk`, and was run only at 0).
- **Allowances, `consume`, versions of programs, views for the screen.**
- **Past 10,000 programs**, and populations that grow or shrink.
- **"By geography" as the last delivery built it.** Here it is the principle "what touches
  joins"; the checker's probe with the market on the common chain gave the same single group.
- **What players would pay for a link.**
- **Goods and prices in the box.** Section 5 G is a toy of the rules in plain JavaScript.

## How to run it again

From the repository root, one at a time (the sweeps time things). Each sweep writes only
`blockchain/study/programs/results/NAME.txt` and the box copies under `gen/` (ignored by git).
`--quick` runs a smaller form; `--engines node` leaves Chromium out; `--json` also writes every
figure of every run.

| Command | Section | About |
|---|---|---|
| `node blockchain/study/programs/run.mjs --sweep equal` | 2 | 101 s (`--quick` 13 s) |
| `node blockchain/study/programs/run.mjs --sweep models` | 3 | 12 s |
| `node blockchain/study/programs/run.mjs --sweep scale` | 3 | 81 s (`--quick`, to 1,000: 15 s) |
| `node blockchain/study/programs/run.mjs --sweep nodes` | 3 | 10 s |
| `node blockchain/study/programs/run.mjs --sweep work` | 4 | 52 s |
| `node blockchain/study/programs/run.mjs --sweep calls` | 4 | 55 s |
| `node blockchain/study/programs/run.mjs --sweep shapes` | 4 | 26 s |
| `node blockchain/study/programs/run.mjs --sweep budget` | 4 | 7 s |
| `node blockchain/study/programs/run.mjs --sweep hostile` | 4 | 4 s |
| `node blockchain/study/programs/run.mjs --sweep book` | 4 | 2 s |
| `node blockchain/study/programs/run.mjs --sweep improve` | 5 | 30 s |
| `node blockchain/study/programs/run.mjs --sweep mix` | 7 | 80 s (`--quick` 11 s) |
| `node blockchain/study/programs/run.mjs --sweep resume` | 2 | 6 s |

`results/NAME.txt` is what each sweep printed in the author's run, which the tables here quote.
A rerun overwrites it with new timings; the exact columns will be the same.

After the check (Node only, fuel and counts only, so nothing in them is noisy; each writes
`results/recheck-NAME.txt`; `--quick` runs a smaller form of `hub`, `bigmarket`, `safe` and
`scale`):

| Command | Section | About |
|---|---|---|
| `node blockchain/study/programs/recheck.mjs hub` | 5 F, 7 | 16 s (`--quick` 4 s) |
| `node blockchain/study/programs/recheck.mjs poison` | 5 F | 2 s |
| `node blockchain/study/programs/recheck.mjs flood` | 5 F | 3 s |
| `node blockchain/study/programs/recheck.mjs squat` | 5 E | 2 s |
| `node blockchain/study/programs/recheck.mjs bigmarket` | 7 | 49 s |
| `node blockchain/study/programs/recheck.mjs safe` | 2, 3, 8 | 24 s |
| `node blockchain/study/programs/recheck.mjs scale` | 3 | 13 s |
| `node blockchain/study/programs/recheck.mjs toy` | 5 G | under 1 s |

What changed in the simulation after the check, all in `lib/sim.js` and `lib/era.js`, each a
switch that is off in the 13 sweeps: runs of messages of bounded size (`batchChars`), a faulted
run done again a message at a time (`retry`), each message under `attempt()` by a program of the
chain (`isolate`), the sender's share of a shared run (`senderPays` with `batch`), a quota inside
shared runs, links taken oldest first under a ceiling (`edge.age`), programs that send a refused
call as a message themselves (`tryCall`), and the models `safe` (5f) and `safe-one-run`. One fix
touches every model: the messages of a run that did not end ok are counted as lost, not as
delivered. The 13 sweeps were then run again in Node: 4,995 exact cells, 0 different.

The files: `run.mjs` (the sweeps and their tables); `recheck.mjs` (what was run after the check);
`lib/gen.js` (the generator: populations, graphs, plans, hostile programs); `lib/era.js` (the Era
texts: the kinds of work, the four doors, the bookkeeping programs); `lib/mixes.js` (the three
mixes); `lib/sim.js` (the schedulers, the budgets, the figures); `lib/job.js` (one job, in Node
or in a browser worker); `lib/box-live.mjs` (the copy `live` of the box); `lib/box-resume.mjs`
(the fuel study's carry-over); `lib/make-box.mjs` (how a copy is made); `lib/browser.mjs`,
`lib/worker.js` (Chromium); `CHECK.md` (the checker's report, with its probes in full).
