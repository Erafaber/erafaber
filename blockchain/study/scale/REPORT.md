# The World for N players on a planet: the joint report of the study

> The scripts of this study are not here any more: they ran the first game program, `game/game.era`, and the game that ran before the chain, and both are gone. They ran at commit `f7a4d10`, where they can be read and run (`git show f7a4d10:blockchain/study/scale/engine/conform.mjs`). Its results are kept as they were measured, and so is what it says of files that are gone.

**For the maintainer, in plain words** (2026-12-17). Three fronts were studied, each checked by an independent agent: `regions/` (who computes what), `engine/` (what runs a program), `view/` (how the screen is fed). Where a checker's measurement contradicted an author, the checker's stands here.

1. **What makes the World hold N players is cutting it into regions of one land each, not a faster engine.** Today every node runs every land: that stops at 28 lands of 10 settlers, and at 17 inside the chain's safety margin (derived from the measured run of 24 lands). The best complete engine measured makes a block 1.5 times faster; a thousand lands would need 40 times (measured and derived).
2. **Who computes a region:** the node of the player who lives there. Two regions that fight are run as one while the fight lasts, then parted (measured: five recorded battles end exactly as today, unit by unit).
3. **Who checks it:** a jury of 3 other nodes, drawn by deposit after the result is fixed, runs it again; one honest juror is enough to stop a false result; anyone may still object for two minutes to what leaves the region.
4. **What the common chain keeps:** one fingerprint for each region (arranged as a tree), $FABER, the registry and its votes, who owns which land, the market, and the messages between regions. Nothing else.
5. **Which engine:** today's interpreter stays. Three small changes come first: a program may read the fuel it has left (the room a run must reserve falls by half, measured), one wrong price is corrected so the safety margin can go from 10 to about 5, and the game's decimal arithmetic is built in. WebAssembly only later, if a measurement asks for it. Programs turned into JavaScript are rejected.
6. **How the screen is fed:** a thing's look runs only when its appearance changes and describes its own motion; the rule writes where each walker turned; whoever only looks receives only what is drawn. Looks run at every frame do not fit (measured: 0.25 s a frame for 10,000 things, a frame has 0.017 s).
7. **A node's work each second** (derived from the measured run of one region of 10 working settlers, the worst case):

| Players | Today: every node runs every land | Recommended: own region and a jury of 3 (Node / Chrome) | The same in a Firefox tab open more than 5 minutes | Checking the list of all regions' results |
|---|---|---|---|---|
| 3 | 8 ms, works | 10 / 12 ms | about 29 ms | under 0.1 ms |
| 30 | does not run: above the limit of one run | 13 / 16 ms | about 40 ms, and above the safety margin until the changes of line 5 are in | 0.1 ms |
| 3,000 | no (7.8 s of work each second) | 13 / 16 ms | the same | 9.5 ms as a plain list; 0.1 ms as a tree |
| 300,000 | no | 13 / 16 ms | the same | 0.95 s each second as a plain list: fails; 0.13 ms as a tree (not built) |

8. **What it costs the player.** An order shows its first movement 1 to 2 seconds after the click and the screen runs one block behind (the design promised 0.5 to 1 s). Loot and goods that leave a region wait about two minutes to be final. A land that is attacked must also run its attacker's region during the fight. Every node does jury work worth three more lands, for ever.
9. **What can be undone.** Nothing goes back in time. During the two minutes a proven false result cancels only what was still waiting; found later, it is punished and cleaned up, as the design already says.
10. **What a cheat can do.** With a third of the deposits dishonest, a false result passes a jury of 3 in 3 to 4 tries of 100 (exact arithmetic), each failed try costing a cut. **But only if the cheat cannot steer the draw.** With the draw the chain has today, a producer who writes the block finds an all-friendly jury in a tenth of a second (measured by the checker). The draw must change before any of this is safe.
11. **Still unknown.** Nothing here crossed a real network. Nobody built the jury of runs, the messages, the joining over two machines, the tree of fingerprints, or the part of the game that sees across a border (required: a raid sent as a plain "move" dodges the joining, measured). Who keeps the state of a region whose only player is away. Who pays the jurors. One person with many keys. Phones, Safari, slower machines. Why Firefox becomes twice as slow after about 5 minutes.

Words used below: **fuel** the chain's count of a program's work, the same on every machine; **the box** what runs a program within a budget of fuel; **a block** one step of the chain, one a second, 10 ticks of the game; **share** the fuel a rule may use in a block; **the count** the rule's own advance count of its work, on which it stops (about 2 to 2.5 times what it spends); **the margin** the price test's rule that a share must fit its second even if every unit were 10 times slower than ordinary (`blockchain/src/prices.js`, PRICE_FACTOR); **region** a square of the map with its own state and digest; **digest** the hash (fingerprint) of a state; **producer** a node that runs a region because its player is there; **juror** a node drawn to run it again; **w(a), w(b), w(c)** the working cases of `blockchain/game/MEASURE.md`: 24 lands of 3, 10 and 30 settlers.

Every number below says **measured** (with the command that reruns it in section 6) or **derived** (from which measured numbers). One machine for everything: AMD Ryzen 9 5900X, 24 threads, Linux under WSL2, Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0, browsers through Playwright, each box in a worker. The machine was shared between the fronts; timings moved 2 to 8 % between runs in Node and Chromium (up to 30 % for the engine front under load); fuel, digests and bytes never moved. **Every Firefox timing has two values**, fresh and after about 300 blocks (section 6, refuted claim 1); this report plans on the slow one.

## 1. What the three fronts say together

Findings that only appear when the fronts are read side by side. Each is derived from the fronts' measured numbers unless marked.

- **The limit is the margin, not the time.** By time measured a node could run 83 to 153 one-land regions (derived: 1,000 ms / twice the median ms); by the margin 10 in Node and Chromium, 6 in fresh Firefox, 2 in a long-open Firefox tab (derived from the measured share of 570,000 and the measured time of a unit). The gap is 10 to 15 times. So the two cheap changes of the engine front (the tighter count, the factor) move the regions design more than any engine would.
- **The tighter count matters more with regions than without.** A land alone needs 64 % more share than as one of 24 (570,000 against 346,667, measured and derived), because the count reserves room for the largest thing one unit may do. `fuel()` removes that reserve on 24 lands (8,500,000 to 4,250,000, measured). **Nobody measured it on a one-land region**: if the measured ratio of share to worst fuel (1.09 to 1.31) held there, a land would need about 225,000 to 270,000 instead of 570,000 (derived, a guess until measured).
- **Firefox fits the recommended design only after an engine change.** Own region and a jury of 3 need 2,280,000 fuel a second (derived). A long-open Firefox tab is allowed 1,686,274 at factor 10 (derived from 59.3 ns measured), 3,372,000 at factor 5 and 4,216,000 at factor 4 (derived). So either the factor or the tighter count must land before Firefox can be a juror.
- **One change of the game serves three fronts: needs that do not rewrite a settler every tick.** For regions it makes an idle land cost 301 fuel a block instead of 105,739 (measured). For the data it removes most of the 9,512 bytes a land writes every second (measured; the saving itself not measured). For the screen it is what makes "run the look when something changed" true: today 64 to 72 of 72 settlers change every block (measured) though only 2 % to 55 % changed anything that is drawn (measured).
- **Every front asks for a digest of each region**: the jury (to know what it re-runs), the looker (to check what it loads), the far view (to check a summary), the common chain (it keeps nothing else of a region).
- **The walk grid must be a region's own.** In the prototypes each region's state carries the whole test World's grid: 3,072 of 3,182 keys, 73,729 of a one-land region's 99,290 bytes (measured). It is most of what a new juror is handed and nothing a looker needs.
- **Two recommendations collide.** The engine front lets each node choose its engine for each program (results are identical, so it is not consensus); the regions front asks that a false digest cost the whole deposit. Together, a fault in one node's compiled engine would cost an honest player the whole deposit. If a compiled engine is ever built, this must be decided with it.
- **A node back after a week** replays its own working land from its calls in 33 minutes in Node and about 98 minutes in a slow Firefox tab (derived by the regions checker: 604,800 blocks at 3.2 and 9.7 ms). With everyone running everything it would be 9 hours to 37 hours (derived by the engine checker). No engine makes this short: a region's state must be handed over under its digest, not replayed.

## 2. The decisions the maintainer must take

Each as a question. The first option is the one the study recommends. Decisions 5, 13 and 14 have no measurement behind them: the recommendation there is reasoning only, and says so.

**D1. How is the World computed?**
- A. *(recommended)* Regions of one land; the player's node runs its own region; a jury of 3 runs it again; two minutes for objections on what leaves it. Cost: the largest construction of the study (section 5); goods leaving a region wait two minutes; changes two decided things in `docs/DESIGN.md` and one in the contract (section 3).
- B. Everyone runs everything, with the cheap engine changes. Cost: the World stops at about 24 lands of 10 settlers in Firefox and 60 in Node and Chrome (derived, with the factor at 4); no planet.
- C. Own region only, no jury, objections only. Cost: the least work (3.25 ms a second, measured), but a land with one player has nobody who can run it again, so nobody can object.

**D2. How many jurors for a region's block?**
- A. *(recommended)* 3 on every block. Cost: three more lands of work for every node (13 ms a second in Node, derived); a false result passes 3 to 4 times in 100 tries when a third of the deposits is dishonest (exact).
- B. 7 on every block. Cost: under 1 in 1,000, but eight lands of work: 4,560,000 fuel a second (derived), inside the margin in Node and Chrome only.
- C. 3 on one block in ten, chosen after the result is fixed. Cost: 0.3 lands of work, but a cheat is caught a tenth as often, so the cut must be ten times larger (derived).

**D3. Where does the jury's draw come from?**
- A. *(recommended)* From something the producer can neither choose nor know when it fixes its result (for example a later block of the common chain written by someone drawn apart). Cost: not designed yet; it must be designed and attacked before the jury is built; probably one more block of waiting.
- B. The draw the chain has today (the block author's signature). Cost: a producer who writes the block gets an all-friendly jury of 3 after 32 to 40 tries, 2 to 118 ms (measured), and pays no cut: the jury then protects nothing against it.
- C. Today's draw with a jury of 7. Cost: the same weakness, 1,150 tries and 6.4 s (measured).

**D4. What does a proven false result cost its producer and the jurors who signed it?**
- A. *(recommended)* The whole deposit. Cost: an honest player whose machine or engine is at fault loses everything it deposited; a new amount in the contract.
- B. 20, the cut of a wrong vote today. Cost: with a jury of 3 a cheat expects 26 cuts before one false result passes (exact), and a deposit of 100 holds 5: cheating pays whenever a false result is worth more than 520 (derived).
- C. Half the deposit. Cost: between the two; no measurement prefers it.

**D5. Who are the jurors of a run, and who pays them?** (reasoning only)
- A. *(recommended)* Every node with a deposit, with no AI needed (a run is right or wrong); a duty that goes with the deposit, unpaid: each node checks three regions and is checked by three. Cost: "the validators are AIs" stops being true of this kind of jury; a node that does not do its duty needs a consequence, and the contract says today that nobody is punished for an absence.
- B. Paid in new $FABER for each run checked. Cost: money is created every second by every region, for ever; a new point of creation in the contract.
- C. Paid by the region's producer. Cost: playing costs $FABER every second.

**D6. How does a fight cross a border?**
- A. *(recommended)* The two regions are run as one while they fight, **and** the game's tick sees the neighbour's units near the border, with a ceiling on how many lands may be joined. Cost: the tick must be changed (not prototyped); the ceiling is a rule the player meets ("this area is at war, your raid waits") and an attacker could use it to shield a neighbour; a land attacked runs its attacker's region too. One run holds about 9 lands of 10 by the margin in Node and Chrome (derived).
- B. Joining without a ceiling. Cost: in the `busy` test the groups reached 5 lands and a node ran 3.3 regions (measured); a war everywhere makes the World one region again.
- C. Messages only at the border. Cost: measured to change fights: an attack order is lost when its target stands in another region, and a guard sees a raider three ticks late.

**D7. What stops being computed tick by tick?**
- A. *(recommended)* Needs and timers are computed when read: exactly the game's numbers (measured on 20,141,244 ticks and on 147,840 cases built to break it). Walking and work stay ticked for now. Cost: a rewrite of that part of the game's programs; the saving on a land that is working was not measured.
- B. Also quiet walks and gathering as events. Cost: larger saving, not measured; positions between two waypoints may differ from today's game.
- C. Ticks everywhere, as today. Cost: an idle land costs 105,739 fuel a block instead of 301 (measured), every settler is rewritten every second, and the screen's looks rerun for nothing.

**D8. Which engine work comes now?**
- A. *(recommended)* A new version of the language with two additions (reading the fuel left; the game's decimal arithmetic), and a corrected price list. WebAssembly is deferred until a measurement asks for it. Cost: small; the needed share of 24 lands of 10 falls from 8,500,000 to 4,000,000 (measured).
- B. The WebAssembly engine now, as row 8 of the contract says. Cost: the largest engine work; 11 to 12 times on arithmetic alone (measured) but the prototype does not run the game's rule; one word added to the site's security policy; does not lift the limit of players.
- C. Nothing. Cost: lands of 10 fit the margin in no engine (measured by `MEASURE.md`).

**D9. How large is the safety margin?**
- A. *(recommended)* Correct the price of every lookup with a long key now; keep the factor at 10 until the worst case is measured on more than one machine; then set it, not below 5. Cost: until then a long-open Firefox tab holds its own region and one more (derived).
- B. Factor 4 now, as the engine front proposed. Cost: the checker measured a worst case of 3.2 times in Firefox, 25 % of room, less than the difference between two runs.
- C. Keep 10 for good. Cost: Firefox cannot be a juror under D2 A without the tighter count.

**D10. Is Firefox a full node?**
- A. *(recommended)* Yes, and every plan uses its slow figure (about 60 billionths of a second a unit, against 16 in Chrome, measured); a short delivery looks for the cause. Cost: Firefox decides every limit of the World.
- B. Firefox is a light client, like phones, until the cause is found. Cost: its players do not compute or judge runs.
- C. Plan on the fresh figure (27 to 30). Cost: wrong after 5 minutes of play (measured).

**D11. What is the player told about the delay of an order?**
- A. *(recommended)* 1 to 2 seconds before the first movement shows, the screen one block behind the chain; the screen marks the order at once. Cost: a change of what `docs/DESIGN.md` promises (0.5 to 1 s).
- B. The screen runs the rule ahead for the player's own units. Cost: a node's work again for those regions, and a visible snap when the guess was wrong; the cheapest form was off by more than a unit in 12 % to 17 % of the unit-seconds of a busy scene (measured).
- C. Change the order of a block so that orders run before the rules. Cost: not studied; a change of the contract.

**D12. Is a region's summary for the far view part of what is checked?**
- A. *(recommended)* Yes for the ground and the buildings, kept in the region's state and remade only when they change: 0.1 % to 1.7 % of the rule's fuel (derived by the checker, not measured); where the units are stays a look, sent less often. Cost: that fuel, in the region's own run and its jury's.
- B. No: a look made by whoever holds the region, signed, checkable by anyone who holds it. Cost: nothing for the chain, but it can lie to whoever looks, and its check and the rule tying it to a deposit are designed, not built.
- C. Computed by whoever looks. Cost: 400 regions in sight are 1.8 million characters to load (derived): does not scale.

**D13. Is there a fuel limit for one look?** (the limit's value is reasoning from two measurements)
- A. *(recommended)* Yes, 100,000 for one thing. A look of 600 parts measured 52,898. Cost: a new limit of the chain.
- B. Yes, 50,000. Cost: the 600-part look does not fit.
- C. None below a call's 10,000,000, as today. Cost: one bad look approved by a jury of two costs every viewer 6 to 8 s of work each second for 100 such things (measured).

**D14. Who keeps the state of a region whose only player is away?** (reasoning only; nothing measured or designed)
- A. *(recommended)* Its last jurors, for a fixed time, drawn again now and then to prove they still hold it; after that time the land returns to the draw, as the design says of an abandoned plot. Cost: a new duty and its reward; the time is the maintainer's to choose.
- B. The player's own browser only. Cost: browser data cleared means the land is lost; only its fingerprint remains.
- C. The common chain keeps a compressed copy when a region goes to sleep. Cost: 13,680 bytes a land (measured) on every node: grows with the players.

**D15. Does the game move onto the chain before the World is split?**
- A. *(recommended)* Yes: engine changes, then the game's state reshaped by region while one node still runs all 24 lands, then the move, then the split. Cost: until the split, a long-open Firefox tab is inside the margin for lands of 3 and not for lands of 10 once the factor is 5 (derived: they need 1,750,000 and 4,000,000, measured; allowed 3,372,000 at factor 5). While the factor stays 10 it is allowed 1,686,000 and neither fits; by time measured both fit.
- B. Split first, move after. Cost: no playable step for a long time.
- C. Move now, as it is. Cost: lands of 3 only, in Node and Chrome only (measured by `MEASURE.md`).

## 3. What changes in the settled texts if the recommendation is taken

Named, not rewritten. Line numbers are of the files on 2026-12-17.

**`blockchain/CONTRACT.md`**

| # | Where | What changes |
|---|---|---|
| C1 | "The chain", "A block ... Every node runs the block and compares the digest" (lines 130-131) | True only of the common chain's block. A region's block is run by its producers and its jury |
| C2 | "Rules that run by themselves ... the chain calls at every block" (lines 132-134) | A region's rule runs while the region is awake, on a share of its own; a sleeping region is not run |
| C3 | The opening, decision 2's cost: "if it does not fit ... the WebAssembly engine (delivery 8) comes before the game moves (delivery 9)" (lines 17-22), and rows 7 to 9 of the table | The order of section 5 replaces it: Era version 4 and the regions come before; the WebAssembly engine is deferred |
| C4 | "Versions of the box" (lines 113-118) | Era version 4: version 3 with `fuel()`, `fcmp`, `fadd`, `fsub`; `LIMITS_V4`, `PRICES_V4`; a chain version that allows it |
| C5 | "Fuel" (lines 59-64): the factor, "at most 20" | A new price for every lookup of a long key; the factor as decided in D9 |
| C6 | "Fuel", unstated today | With `fuel()` a program's result depends on the count at every point it reads it: any future engine must equal the interpreter's fuel inside a run, not only at its end (named by the engine checker, not by the author) |
| C7 | "Proposals and validators": the draw; and "whoever orders a block has some power over a draw", accepted for now (delivery 6) | A second kind of jury, of runs. Its seed must be out of the producer's reach (D3): what is accepted today for proposals is not acceptable for runs |
| C8 | "The validator's AI is behind an interface"; "nobody is punished for an absence" | A juror of a run needs no AI; whether its absence has a cost (D5) |
| C9 | "$FABER": "the cut for a wrong vote 20"; "the points of creation and destruction of $FABER, the only ones" | A new amount, the cut for a false digest (D4); a new point of creation if jurors are paid (D5 B) |
| C10 | Delivery 3, settled: "the state digest is a tree of SHA-256 over 4,096 buckets" | A digest for each region, and a tree of the regions' digests on the common chain |
| C11 | "Limits are fixed numbers of the chain" | New: a fuel limit for a view (D13). Stated: the path grid of version 3 (1,048,576 cells) bounds a region at 460 units a side (derived); the fuel of a call (10,000,000) bounds how many lands may be joined |
| C12 | "The chain", nothing today | New things of the chain: messages between regions, joining and parting, a region asleep and awake, the hand-over of a region's state to a juror |
| C13 | Delivery 6, open: "nothing limits one person holding many keys" | Becomes urgent: with juries of runs, many keys also buy seats on one's own jury |

**`docs/DESIGN.md`**

| # | Where | What changes |
|---|---|---|
| G1 | "One world, one continuous map", "A tab runs the 7x7 cells around its land" (line 96) | A tab runs the region of its own land, those it is joined to by a fight, and those it is drawn to check. 49 lands need about 17,000,000 of share (derived): above the limit of one run |
| G2 | The same, "Every fact has one deciding cell ... for a raid, the defender's" (lines 97-99) | For a fight the regions are joined into one run; numbered receipts stay for peaceful crossings |
| G3 | "Who checks": nearest eligible lands, dual quorum, 9 distinct checkers (lines 101-104); and "Architecture", "Validators and quorum" (lines 46-50) | A jury of 3 drawn by deposit, where one honest juror stops a false result. The nearest lands are something a cheat can arrange; nine checkers would be ten lands of work a node (derived) |
| G4 | "What the player will notice": "Every order starts 0.5 to 1 s later" (line 106) | 1 to 2 s, and the screen one block behind (derived from the contract's order of a block). "What crosses a cell line arrives up to 0.2 s later" was not measured by anyone |
| G5 | "Fraud": "the signers of the wrong result lose their weight" | They lose the deposit, as decided in D4 |
| G6 | "The network", "What crosses the relays. Signed commands and blocks, not the state of the world: every tab re-runs the world from the commands" | A juror with nothing, a newcomer and a looker are sent state: a region's state (13,680 bytes deflated for a land of 10, measured) or its drawn fields |
| G7 | "The World is its programs", "The validators are AIs" | True of proposals; a juror of a run is any node with a deposit |
| G8 | "What is seen is made by programs too": "it is handed the state of what it draws"; "runs in the same box"; open: "how often a view runs ... and its fuel" | A view is handed only the fields it declares; it runs on change and its scene describes its motion; it has a fuel limit; its values cross the box without the chain's canonical text |
| G9 | "The planet", open: the scale of a step against a metre | Not settled by the study: every planet figure takes one unit as one metre. Proposed and not built: regions named by a tree of quarters over six faces, 39 bits (derived) |
| G10 | "The ground is a program too" | Stays. Added: it answers a whole grid in one run at any step; a rule reads it once when a region is first used and keeps the answer |
| G11 | "Architecture", "Browsers ... Firefox on desktop ... full nodes" | Stays, with D10: Firefox's slow figure sets the limits |

**The game's programs** (`blockchain/game/`, not a settled text but a named change of behaviour): the limit of 16 path searches a tick becomes a region's, not the World's. With it the `busy` test differs from today's game from tick 2 (measured: units start earlier, 24 deaths instead of 22); with the limit lifted on both sides the results are equal, 19,600 of 19,600 unit-ticks (measured).

## 4. What is kept of the work done, and what is rebuilt

**Kept as it is**
- **Era, versions 1 to 3, and the interpreter.** It stays the engine every program runs on first, and for now the only one. Its conformance vectors and the price test stay.
- **The box's rules**: integers only, endings, memory unit, limits; the path search built into the box.
- **The chain of deliveries 3 to 6**: registry, signed calls, blocks, proposals judged by AIs, review, planted proposals, $FABER, deposits, the validator agent. It becomes the common chain.
- **The draw by deposit** (`drawByDeposit`): it behaves as the arithmetic says (all three accomplices 1,131 times in 40,000 draws, 0.02828 against the exact 0.0295, measured). It is reused for juries of runs; its seed is not (D3).
- **The logic of the game's programs**: movement, combat, work, needs, and their integer arithmetic of the game's decimals. The study's regions ran `game.era` unchanged.
- **The liveness idea**: a run begins a piece of work only if what is left holds it, so no order stops a tick. The mechanism changes (below).
- **The study's tests of exactness** (`engine/conform.mjs`, `engine/sweep.mjs`) as the gate for any future engine.

**Rebuilt or changed**
- **The count of the tick**: reads `fuel()` instead of adding stated bounds (six replacements in the text of `game.era`, measured to give the same world after every block).
- **The game's decimal arithmetic**: from Era functions to three built-ins (same world after every block, measured).
- **How the game keeps its state**: positions local to a region; one key a thing, not one a land's units or a region's nodes; needs as a value and a rate; a track of a walker's turns in its record; the walk grid, shots and loot belonging to their region.
- **The tick at a border**: it must see the neighbour's units near the line (not prototyped).
- **The state digest**: one for each region, and a tree above.
- **"Every node runs the block"**: becomes producers and a jury, for regions.
- **The seed of a draw**, for juries of runs.

**New**
- Messages between regions; joining and parting; regions asleep and awake; the hand-over of a state; the cut for a false digest.
- The runner of views: values instead of text, on change, declared fields, a fuel limit, scenes sent to the page in pieces.
- The far view's summaries; the ground program with a grid entry and data in levels.

**Not built, set aside**
- The WebAssembly engine (deferred; conditions in section 5, step 15).
- JavaScript made by a compiler (rejected: forbidden by the site's policy, 640 to 680 MB of host memory from one program, measured).
- Looks run at every frame; guessing ahead on the screen; a hand-written second ground for drawing; messages alone at a border; a plain list of all regions' digests.

## 5. The order of construction

Small deliveries, each with a test that proves it and a measurement to compare with the study's. "Replaces" names the row of the present table: rows 7 to 9 of `blockchain/CONTRACT.md`, the visuals (`docs/DESIGN.md`, "What is seen is made by programs too"; `ROADMAP.md` 3h), the planet (`ROADMAP.md` stage 4).

| # | Delivery | Proved by (test) | Measured against | Replaces |
|---|---|---|---|---|
| 1 | **Era version 4 and prices version 4**: `fuel()`, the three decimal built-ins, every long-key lookup repriced | The vectors in the three engines; every fuel budget in the three engines (the study swept budgets in Node only); the price test with the checker's two cases added; the game's own liveness tests on the new count (not run by the study) | Share of w(b) at most 4,250,000, and 4,000,000 with the built-ins (measured); worst work at most 3.2 times ordinary (measured, one machine) | Row 8 as the next step |
| 2 | **Firefox over a long run**, as a case of the measurement suite; the cause looked for | A run of 2,000 blocks in one worker | 27 to 35 then 50 to 63 ns a unit from about block 300 (measured) | New |
| 3 | **The game's state by region**: local positions, one key a thing, a digest a region, the walk grid a region's own. One node still runs all 24 lands | The recorded situations against `sim/`, as today | Fuel and share of a one-land region with the new count (not measured by the study); bytes of a region's state (99,290 today, 12,099 its own, measured) | Part of row 7 |
| 4 | **Needs and timers computed when read**; a walker's track in its record | Needs equal to the game's at every tick checked, in the three engines (the study compared values in Node only); track error at most 0.0045 of a unit | Idle land 301 fuel a block (measured); bytes written a block (9,512 today, measured); the saving on a working land (unknown) | Part of row 7 |
| 5 | **Building and the market as programs**, the market on the common chain | Their recorded games against `sim/` | First measurement of both: they are in no number of this study | The third part of row 7 |
| 6 | **The game moves onto the chain**, the test World of 24 lands, every node running every region | The game's verification suite | A block of 24 lands in the three engines, Firefox after 300 blocks | Row 9, first half |
| 7 | **A region's run checked by a jury**: the hand-over of a state under its digest, the re-run, the draw with its new seed, the cut | Nodes in memory: a planted false digest is stopped by one honest juror; the checker's seed-grinding probe finds no friendly jury | Own region and 3 others: 13 ms in Node, 16 in Chromium, about 40 in slow Firefox (derived); hand-over 13,680 bytes deflated (measured) | Row 9, second half; `ROADMAP.md` 4d |
| 8 | **The common chain as a tree of digests** | A node checks its own branch only; a false child is refused | 0.13 ms and 201 bytes a second at 1,000,000 regions (derived) | New |
| 9 | **Crossing a border in peace**: a unit, goods, a shot as messages | The study's peaceful crossings, equal unit by unit | 347 bytes a settler (measured) | `ROADMAP.md` 4d |
| 10 | **Fights across a border**: the border zone in the tick, joining and parting, the ceiling | The study's five battles equal at every tick; the checker's raid sent as a plain move gives the one-world result; `busy` against a new reference with the path limit a region's | Worst tick of a joined pair 83,266 fuel (measured) | `ROADMAP.md` 4d |
| 11 | **Regions asleep and awake**; who keeps a sleeping region's state | A region sleeps, its player's node is lost, it wakes from its jurors' copy under its digest | Waking 10 settlers after 900 ticks: 42,645 fuel (measured) | New |
| 12 | **Over the real relay** | `npm run test:real`: two machines' regions, a jury, a join, a lost message | Every delay: none was measured by the study | `docs/DESIGN.md`, "Not designed yet: the network at this scale" |
| 13 | **Views**: values in and out, run on change, declared fields, the fuel limit, scenes to the page in pieces | One look gives one scene in the three engines; a look that loops ends at its limit | 10,000 settlers played in 3.5 to 6 ms a frame; one message of 10,000 scenes 39 to 147 ms (measured: to be cut) | The visuals |
| 14 | **Lookers and the far view**: following by drawn fields, a region's summary | A looker's picture equals the state under the region's digest | 100 to 2,400 characters a second for 25 regions; a summary of 131 characters, 8,673 fuel (measured) | The visuals; `ROADMAP.md` 3h in part |
| 15 | **The planet**: regions named by the tree of quarters, the ground program answering a grid, a region opened when first reached | Positions never leave a region's frame; the ground the same in the three engines | A region's walk grid 2,940,993 fuel and 37 ms once (measured on a stand-in ground) | `ROADMAP.md` 4a to 4e (4b's "a hash and a save per cell" is step 3) |
| 16 | **A WebAssembly engine**, only if steps 1 to 10 leave a measured need | The interpreter's result, ending and fuel on every vector and every budget, in the three engines | 11 to 12 times on arithmetic (measured); the whole rule unknown | Row 8 |

Steps 1 and 2 can start now and change no design. Step 7 must not start before D3 is designed.

## 6. The evidence

### The main measured numbers

Commands run from the repository root, each under about 2 minutes. Add `--engines node` to keep one to Node.

**Front regions** (`blockchain/study/scale/regions/`)

| Number | How got | Rerun with |
|---|---|---|
| A region of 1 / 4 / 9 / 24 lands of 10: fuel a block 162,369 / 588,419 / 1,304,612 / 3,453,883; share needed 570,000 / 1,660,000 / 3,480,000 / 8,320,000; the same in the three engines | measured, reproduced by the checker | `node blockchain/study/scale/regions/6-cost.mjs --out /tmp/cost.json` (add `--search` for the shares) |
| Milliseconds a block, median of 3: Node 3.25 / 10.7 / 23.7 / 62.5; Chromium 4.10 / 10.4 / 22.3 / 58.5; Firefox fresh 6 / 17 / 37 and 96 for the 24 alone | measured; the checker within 2 to 8 % | the same; `--engines firefox --lands 24` for the last |
| A juror's re-run: the producer's digest and fuel on 12 of 12 blocks a case, three engines; 26 to 46 ms once to load and hash the state | measured, reproduced | the same |
| One-land regions inside the margin: 10 Node, 10 Chromium, 6 fresh Firefox, 2 slow Firefox | derived from the two rows above | `node blockchain/study/scale/regions/7-table.mjs` |
| One signed digest checked: 0.185 to 0.195 ms, 301 bytes | measured, Node | the same |
| Jury of 3, a third dishonest: all accomplices 0.0295 (30 validators) to 0.0370 (100,000); 7 / 13 / 19 jurors for under 1 in 1,000 / 1,000,000 / 1,000,000,000 | derived, exact | `node blockchain/study/scale/regions/2-jury.mjs` |
| The chain's own draw: 1,131 of 40,000 all accomplices | measured, reproduced | the same |
| Five battles, every land a region, joined while they fight: equal on 21,040 to 50,400 unit-ticks each | measured, reproduced | `node blockchain/study/scale/regions/3-raid.mjs --cells raid-work guard-raid ruin ballista dying` |
| `busy`: 8,560 of 19,584 equal; with the path limit lifted on both sides 19,600 of 19,600 | measured, reproduced | `node blockchain/study/scale/regions/3-raid.mjs --cells busy` and `--cells busy --free-paths` |
| Messages only: raid-work differs from tick 121; guard-raid from tick 49 with the border at the land's edge | measured, reproduced | `node blockchain/study/scale/regions/3-raid.mjs` |
| A land of 10: state 99,290 bytes (13,680 deflated, 12,099 its own); a block reads 18,735, writes 9,512; calls 794 bytes in 20 blocks | measured, reproduced | `node blockchain/study/scale/regions/4-data.mjs` |
| Needs without ticks: equal to JavaScript's own on 3,000 cases (20,141,244 ticks) and to the game's tick on 584 comparisons, in Node; idle land 301 fuel a block against 105,739; waking 10 settlers 42,645 | measured, reproduced; the checker added 147,840 hostile cases, 0 differ | `node blockchain/study/scale/regions/5-idle.mjs` |
| The planet in one frame passes 2^53 by 35,660,518 times; a region's own frame fits; largest region 460 units a side | derived, exact | `node blockchain/study/scale/regions/1-coords.mjs` |

**Front engine** (`blockchain/study/scale/engine/`)

| Number | How got | Rerun with |
|---|---|---|
| Today's box on w(b), ns a unit: Node 15.9 to 16.2, Chromium 15.4 to 17.4, Firefox 26.2 to 30.1 fresh and 53.5 to 64.9 after another world ran in the worker | measured by author and checker | `node blockchain/study/scale/engine/run.mjs tick --lands 3,10 --n 10 --candidates today,js,c:doubles,js-c:both --reps 5` (`--lands 10` alone for fresh Firefox) |
| JavaScript made by a compiler: 12.4 to 12.8 / 11.0 to 11.5 / 22.6 ns a unit; same results and fuel on 10,355 vector runs (three engines) and 145,543 budget runs (Node) | measured, reproduced | the same; `node blockchain/study/scale/engine/conform.mjs js`; `node blockchain/study/scale/engine/sweep.mjs` |
| WebAssembly on the arithmetic kernel: 0.72 / 0.70 / 0.95 ns a unit, 11 to 12 times today's; does not run the rule | measured, reproduced (Firefox ± 33 %, a 1 ms clock) | `node blockchain/study/scale/engine/run.mjs kernel` |
| The site's policy forbids both; with `'wasm-unsafe-eval'` only WebAssembly runs | measured, reproduced | `node blockchain/study/scale/engine/run.mjs policy` |
| The tighter count: w(b) 8,500,000 to 4,250,000; with the built-ins 4,000,000; w(a) 3,000,000 to 1,750,000; the world the same after every block | measured, reproduced row for row | `node blockchain/study/scale/engine/count.mjs --lands 10 --n 10` (and `--lands 3`) |
| The decimal built-ins: fuel of a block 3,453,885 to 2,769,347 | measured, reproduced | the same |
| Where the time goes, Node: instructions 71 %, store and paths and text 28 % at 10 ticks a block; 41 % and 54 % at a tick a block | measured, reproduced, Node only | `node blockchain/study/scale/engine/split.mjs --lands 10 --n 10` (and `--n 1`) |
| Costliest work against ordinary: Node 7.7 to 7.9 times, Chromium 4.7 (a 60,000-character key); without it 3.1 / 3.2 and, in Firefox, 2.1 (author) or 3.2 (checker) | measured twice; Firefox disagrees between runs | `node blockchain/study/scale/engine/run.mjs price --candidates today,js,wasm` |
| A program's first run on a compiled engine: 2,728 to 12,155 ns a unit | measured | the same |
| Peak memory of the process on w(b): 302 to 323 MB today, 679 to 697 MB with compiled JavaScript | measured twice, Node | `/usr/bin/time node blockchain/study/scale/engine/tick.mjs --engines js --lands 10 --n 10` |
| 24 lands of 30 settlers: do not end on the box's 10,000,000 with the tighter count (9.3M fuel); end at 8.0M with the built-ins too | measured by the checker, Node | `node blockchain/study/scale/engine/run.mjs tick --engines node --lands 30` |
| Lands of 10 inside the margin with every cheap change: 60 / 60 / 24 (Node / Chromium / slow Firefox, factor 4) | derived from the rows above | arithmetic in `engine/REPORT.md`, "The largest share" |

**Front view** (`blockchain/study/scale/view/`)

| Number | How got | Rerun with |
|---|---|---|
| 10,000 settler looks run in the box: 261 to 266 / 236 to 253 / 409 to 430 ms; 1,581 fuel each, the same in the three engines | measured, reproduced | `node blockchain/study/scale/view/frame.mjs` |
| The same look in plain JavaScript on values: 3.6 to 4.5 / 2.9 / 7 ms; the screen playing 10,000 described scenes 3.5 to 6 ms a frame | measured (the second is noisy: 2.1 to 10 in the checker's run) | the same |
| Settlers whose record changes a block: 64 to 72 of 72; whose drawn fields change: 4 % to 55 % | measured, reproduced; robust to two other looks (checker) | `node blockchain/study/scale/view/reach.mjs raid-work gather busy` |
| Between blocks: a straight line is off by up to 1.4 to 2.45 units; a track of turns by 0.0045, for 13 to 20 characters a moving unit a block | measured, reproduced; three more situations by the checker | `node blockchain/study/scale/view/between.mjs guard-raid raid-work busy gather` |
| A looker needs 21 % to 52 % of the state; loads a region in about 4,500 characters (853 in a world without goods); follows 25 regions in 200 to 2,400 characters a second by drawn fields against 26,000 to 93,000 by whole keys | measured, reproduced | `node blockchain/study/scale/view/reach.mjs raid-work gather busy` |
| A region's summary: 131 characters, 8,673 fuel, 0.16 ms | measured, reproduced | `node blockchain/study/scale/view/far.mjs gather raid-work busy` |
| The ground: 552 fuel and about 7 microseconds a point in a grid run; a 33 x 33 mesh 7.2 to 7.9 ms; a point alone 2,428 fuel | measured, reproduced, three engines | `node blockchain/study/scale/view/ground.mjs` |
| An order's first movement shows 1 to 2 s after the click | derived from the contract's order of a block | none |

**Measured by the checkers only.** Their probes are throwaway files under `/tmp/claude-1000/s/369626842398/scratchpad/scale-regions/`, `scale-engine/` and `scale-view/`; the two decisive ones are written out in full at the end of `regions/CHECK.md`. They are not kept in the repository: the first deliveries of section 5 turn them into tests.

| Number | Probe |
|---|---|
| Firefox, one land for 2,000 blocks: 27 to 35 ns a unit, then 50 to 63 from about block 300; Chromium and Node stay at 15 to 17 | `probe-long.mjs --ticks 20000 --engines firefox` (source in `regions/CHECK.md`) |
| Seeds tried until a jury is all accomplices (a third colluding): 40 for 3 of 30 (2 ms), 32 for 3 of 3,000 (118 ms), 1,150 for 7 of 3,000 (6.4 s) | `probe-grind.mjs` (source in `regions/CHECK.md`) |
| A raid sent as a plain move, guards 2.5 units nearer the edge: no joining, differs from tick 42 (26,782 of 27,922 unit-ticks) | `probe-raid.mjs --cells guard-raid --guard-shift 25000 --move` |
| `has(r, x)` and `r[x]` with a long two-byte key: 4.0 times ordinary, in no case of the price test | `adv-price.mjs` |
| One program just under the compiled-JavaScript cut: 640 to 680 MB of the process against 80 MB today | `jit-attack.mjs` |
| A look that loops to the call's limit: 58 to 96 ms for one thing, in the three engines; a 600-part look 52,898 fuel | the view checker's probe |
| 10,000 scenes handed from the worker to the page in one message: 39 to 43 ms in Chromium, 133 to 147 in Firefox | `clone.mjs` |
| Every look on 2,000 inputs and three ground grids: one digest and one fuel total in the three engines | `det.mjs` |

### Claims the checkers refuted or limited

1. **"Small regions help Firefox by themselves" (regions) and "Firefox costs 64.6 ns a unit, stable" (engine): both wrong.** Firefox's cost depends on how long the worker has run and what ran before, not on the size of the run: 26 to 30 ns fresh, 50 to 65 after about 300 blocks or after a second world. So "Firefox is 4 times slower than Chrome" is 1.6 to 1.9 times when fresh, and "compiled JavaScript is 3.6 times faster in Firefox" is 1.45 times against a fresh interpreter. Every Firefox share and land count of the fronts moves about 2 times with this.
2. **"A cheat expects 26 cuts before a false result passes a jury of 3" holds only if the producer cannot choose the seed.** With the chain's present draw it can (probe above).
3. **"Join on a hostile order" is not enough.** A plain move order dodges it. The border zone the regions report left as future work is required.
4. **"65 % of what a working land costs is the part that needs no tick" does not follow.** The figure is the tick of idle settlers; what a working land saves was not measured.
5. **"Own region and a jury of 3 holds" (regions, the Firefox table) does not hold in a long-open Firefox tab**: 2,280,000 needed, 1,686,274 allowed (derived). The author's plain line "3 to 6 thousandths of a second" left the jury's work out.
6. **"A cut for a false digest of the whole deposit" and "jurors of a run need no AI" were not named as changes of the contract.** They are (C8, C9).
7. **"An engine with free instructions gives at most 1.7 to 3.4 times; WebAssembly at most 2.8 times"** rests on a split measured in Node only. It is not a ceiling in Firefox, where there is no split.
8. **"The built-in decimals take another 20 % off"** is true of fuel. Of the share needed it is 6 % (4,250,000 to 4,000,000), and alone they leave it at 8,500,000.
9. **"The factor can be 4 with a quarter of room"**: in Firefox the room is 25 % on a number that moved from 2.1 to 3.2 between two runs. And the new price must cover every lookup, not `has` alone.
10. **"24 lands of 10 fit the margin in the three engines"** holds for that case only: 24 lands of 30 settlers do not end on the largest share the box has.
11. **"The text at the box's door is 68 % of a look's run"**: about 61 %. The bound "a faster interpreter alone gains at most 1.5 times" stands.
12. **"Looks run on change need no speed-up"** holds only with a fuel limit for a look, which nothing sets today.
13. **"The far summary is too dear as checked state (17 % to 30 % of the rule)"** assumed every region remade every block. Remade on change it is 0.1 % to 5.5 % (derived). The measurements do not force it out of the checked state.
14. **"A door of 0.5 microseconds for looks"** stops at the worker's edge: handing scenes to the page costs 4 to 15 microseconds a thing (probe above).
15. Small errors of text: dead units drawn 0 to 102 ticks too long, not 8 to 102; a track is 13 to 20 characters, not 15 to 20; the engine report's first-run figures in its plain lines do not match its table.

Everything else in the three reports reproduced: identical fuel, digests, bytes and counts, timings within the spreads named at the top.

### Risks nobody measured

- **The network.** One process played every message, joining and parting. No relay, no lost message, no delay of a jury's votes, no two producers of one region disagreeing on the order of its calls.
- **The pieces the recommendation stands on and nobody built**: the jury of runs and its seed; the border zone in the tick, and whether a copy of the neighbour one block old is close enough; the ceiling of a joining; the tree of digests and who signs its upper levels; sleeping regions and who keeps them; the signed far view.
- **Money and people**: who pays jurors; one person with many keys sitting on its own jury; a juror who signs without running.
- **Machines**: one desktop. No phone, no Safari, no slower machine. The cause of Firefox's slow state is not found; whether restarting the box's worker avoids it was not tried.
- **Size**: no world larger than the test World of 24 lands was run; the planet's figures are arithmetic, with one unit taken as one metre. How the squares meet at the edge of a face of the cube, with integers only, was not studied.
- **The game**: building and the market are in no measurement. Only the worst case (every settler working) was measured, no typical mix. The share of a one-land region with the tighter count. The saving of needs-when-read on a working land. The game's liveness tests on the new count.
- **Engines**: WebAssembly on the whole rule, on strings and on the store; its memory; every fuel budget in the browsers; a compiled engine's first run against the price of an install (about 8 times short, derived).
- **The screen**: looks written by AIs (the four measured are stand-ins); the drawing itself; real relief data; a land of 600 parts (about 48,000 characters to load, derived); the tick of an attack, a shot, a harvest and a death in the track.
