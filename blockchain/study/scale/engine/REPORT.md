# Front 2, the engine: what runs an Era program, and what the safety margin has to be

> The scripts of this study are not here any more: they ran the first game program, `game/game.era`, and the game that ran before the chain, and both are gone. They ran at commit `f7a4d10`, where they can be read and run (`git show f7a4d10:blockchain/study/scale/engine/conform.mjs`). Its results are kept as they were measured, and so is what it says of files that are gone.

**For the maintainer, in plain words** (2026-12-17; every number below is measured unless it says "derived").

1. **A faster engine is not the answer to N players.** The game's rule for 24 lands of 10 settlers spends 28 % (10 ticks a block) to 54 % (a tick a block) of its time in the store, the path search and text, which no engine changes. The best engine measured on the whole rule makes a block 1.5 times faster in Node and Chromium and 3.6 times in Firefox. A thousand lands would need 40 times.
2. **Two cheap changes buy more than any engine, and should come first.** (a) Let a program read the fuel it has left: the share lands of 10 need falls from 8,500,000 to 4,250,000, and the world stays the same after every block. (b) One price is wrong (a very long key looked up in a record): corrected, the costliest work is 3.2 times the ordinary, not 10, so the allowed factor can be 4.
3. **The game's doubles built into the box** (the health and needs it adds and subtracts as integers) take another 20 % off the fuel, the world again the same.
4. With 2 and 3, **24 lands of 10 settlers fit one block a second by the margin in the three engines**, Firefox with almost no room (derived: it allows 4,050,000 and they need 4,000,000). Without them they fit in no engine.
5. **WebAssembly (candidate A)** ran the arithmetic of the game 11 to 12 times faster than today's box, with the same results and the same fuel on every budget tried. The prototype covers only a part of the language. A whole engine is the largest piece of work here and would make the rule at most 2.8 times faster (derived). It needs one word added to the site's security policy.
6. **JavaScript made by the compiler (candidate B)** covers the whole language and gave identical results on all 10,355 conformance runs in the three engines. I do not recommend it for a tab: the site's security policy forbids it, a program's first run costs 500 to 800 times the ordinary, and the first version made the engine's own compiler take 15 GB.
7. **Both compiled candidates pay on a program's first run** (7,000 to 12,000 ns a unit of fuel against 13 ordinary). So today's interpreter must stay as the engine every program runs on first. Since results and fuel are identical, each node may choose its engine for each program: that is not consensus.
8. **What it costs the player**: a Firefox tab is 4 times slower than Chrome on today's box (64.6 ns a unit against 15.4). Candidate B used 395 MB more memory.
9. **Still unknown**: WebAssembly on the whole rule (the store's values would have to live in its memory: not built); Safari; whether today's interpreter can be made fast in Firefox without a new engine (candidate B's result says the work itself can be 2.9 times faster there).
10. **Order I recommend**: the tighter count; the price and the factor; the doubles built in; then the state (another front); a WebAssembly engine only after those, for the rules that run at every block.

Words: **fuel** the chain's count of a program's work; **a unit** one unit of fuel; **the box** what runs a program within a budget of fuel; **a share** the fuel a rule that runs at every block is given; **the count** the rule's own count of its work (it stops where the count would pass the share); **the margin** how much slower than ordinary the costliest work of a unit may be (the price test's factor, 10 today); **w(a), w(b)** the cases of `blockchain/game/MEASURE.md`: 24 lands of 3 and of 10 settlers working; **the kernel** the functions of `game.era` that add, subtract and compare the game's doubles, driven as the needs' decay drives them (`lib/kernel.js`); **first run** a program run for the first time since the page loaded.

## How it was measured

One 24-core Linux machine (WSL2), Node v26.13.1, Chromium 159.0.8154.6, Firefox 155.0, the browsers through Playwright, each measurement in a worker of its own, one engine at a time. Other agents were measuring on the same machine: times moved. Between runs of the same command: today's box on w(b) 15.8 to 16.5 ns a unit in Node within one run and 15.9 to 21.4 between runs; candidate B 10.4 to 13.4; w(a), a shorter case, 16 to 31; the kernel within 5 %; Firefox within 3 % in one run. Firefox's clock in a worker counts whole milliseconds. Fuel, results and digests never moved. Every command below is run from the repository's root; `run.mjs TASK` runs in Node, Chromium and Firefox (`--engines node,chromium,firefox`), and its raw answers of this study's runs are in `results/`.

| File | What |
|---|---|
| `lib/boxx.js` | the box of `blockchain/src/box.js` with the engine as a parameter: the reader, the World, the writer and the digest are the box's own, imported |
| `lib/jsgen.js` | candidate B: the compiled program to JavaScript source |
| `lib/wasmgen.js` | candidate A: the compiled program to WebAssembly (a part of the language) |
| `lib/make-c.mjs`, `lib/doubles.js`, `lib/variants.js` | candidate C and the tighter count: the study's "Era version 4" made from the box's sources, the doubles, the variants of `game.era` made from its text |
| `lib/world.js`, `lib/tasks.js`, `lib/browsers.mjs`, `run.mjs` | the game's rule run as the chain runs it; the measurements; the browsers |
| `conform.mjs`, `sweep.mjs` | exactness: the conformance vectors; every fuel budget |
| `profile.mjs`, `split.mjs`, `count.mjs`, `tick.mjs` | where the fuel and the time go; the shares; the rule in Node |

Nothing outside this folder was changed. `lib/compile-c.js`, `lib/machine-c.js` and `lib/machine-count.js` are copies of `blockchain/src/compile.js` and `machine.js` with the additions named in their first lines (`node blockchain/study/scale/engine/lib/make-c.mjs` writes the first two again).

## The table: candidate by engine

Speed on the rule is w(b), 10 ticks a block, the box's run (the median of 5 runs of 200 ticks; `node blockchain/study/scale/engine/run.mjs tick --lands 3,10 --n 10 --candidates today,js,c:doubles,js-c:both --reps 5`). The kernel is `run.mjs kernel`. The margin's rows are `run.mjs price --candidates today,js,wasm`.

| | Node | Chromium | Firefox |
|---|---|---|---|
| **Today's box**: the rule, ns a unit (ms a block of 3,453,885 fuel) | 15.9 (55.6) | 15.4 (53.2) | 64.6 (221) |
| today: the kernel, ns a unit | 8.00 | 8.44 | 11.1 |
| today: ordinary by the price test's samples, ns a unit | 13.8 | 12.9 | 29.2 |
| today: the costliest work found, ns a unit (times the ordinary) | 106 (7.7) | 60.0 (4.7) | 71.5 (2.4) |
| today: the same without the one case of the long key | 43.1 (3.1) | 41.0 (3.2) | 62.2 (2.1) |
| today: a program's first run, ns a unit | 8.7 to 13.7 | 8.9 to 14.5 | 29 to 55 |
| **B, JavaScript source**: the rule, ns a unit (ms a block) | 12.4 (37.7) | 11.0 (35.2) | 22.6 (61.0) |
| B: against today on the rule, by the ms of a block (by the ns of a unit) | 1.5 times (1.3) | 1.5 times (1.4) | 3.6 times (2.9) |
| B: the kernel, ns a unit (against today) | 2.41 (3.3) | 2.12 (4.0) | 2.85 (3.9) |
| B: ordinary by the samples | 11.5 | 11.2 | 24.7 |
| B: the costliest work found, warm (times its ordinary) | 53.6 (4.6) | 53.6 (4.8) | 97.5 (4.0) |
| B: a program's first run, ns a unit (times its ordinary) | 3,480 to 9,715 (842) | 2,728 to 7,350 (659) | 4,228 to 12,155 (493) |
| B: results and fuel against today | the same: 10,355 vector runs, 145,543 budget runs, every block of w(a) and w(b) | the same: vectors, w(a), w(b) | the same: vectors, w(a), w(b) |
| **A, WebAssembly** (a part of the language): the kernel, ns a unit (against today) | 0.72 (11.1) | 0.70 (12.1) | 0.95 (11.7) |
| A: the rule | not covered | not covered | not covered |
| A: the costliest work found in the 27 cases it covers, warm (times the kernel) | 29.1 (41) | 4.76 (6.8) | 17.5 (18) |
| A: a program's first run, ns a unit | 2,951 to 9,056 | 2,780 to 7,030 | 3,446 to 11,255 |
| A: results and fuel against today | the same: 145,543 budget runs of 12 programs | the kernel's digest | the kernel's digest |
| **C, the doubles built in** (today's interpreter): fuel of a block | 2,769,347 (80 %) | the same | the same |
| C: the rule, ns a unit (ms a block) | 17.2 (48.0) | 16.9 (46.5) | 61.8 (171) |
| C: the price of the three built-ins, ns a unit | 3.5 to 11.2 | 3.3 to 10.6 | 7.3 to 9.3 |
| **B with C and the tighter count**: ns a unit (ms a block of 2,759,737 fuel) | 13.4 (33.1) | 11.7 (30.8) | 26.5 (58.0) |
| The site's policy lets it run in a tab | today yes | B no; A no | B no; A no |
| With `'wasm-unsafe-eval'` added to the policy | | A yes; B no | A yes; B no |

The same trace (every run's digest and the state digest after every block) came out of Node, Chromium and Firefox for each row of the rule: `80820c6dcd35` for game.era on w(b) on today's box and on B; `7aa18ed3ae48` with the doubles built in, on the interpreter and on B.

## Where the fuel and the time of the rule go

By instruction, w(b), 200 ticks, the rule's runs only (`node blockchain/study/scale/engine/profile.mjs --lands 10 --n 10`, and `--n 1`):

| What | 10 ticks a block: fuel | of the rule | a tick a block: of the rule |
|---|---|---|---|
| a record's field read (`r.f`) | 19,890,153 | 28.6 % | 15.9 % |
| comparisons and jumps | 10,678,740 | 15.4 % | 7.6 % |
| moves and constants | 10,265,422 | 14.8 % | 7.4 % |
| a list or a key indexed | 8,124,086 | 11.7 % | 6.7 % |
| the store read | 5,119,082 | 7.4 % | 32.6 % |
| the store written | 4,263,613 | 6.1 % | 20.0 % |
| arithmetic | 3,874,698 | 5.6 % | 3.3 % |
| calls | 2,880,736 | 4.1 % | 2.0 % |
| the path search | 1,487,789 | 2.1 % | 1.1 % |
| the rest (loops, a field set, literals, text) | 2,970,472 | 4.3 % | 3.3 % |

By function at 10 ticks a block: `dcmp` 10.9 %, `decay` 9.1 %, `dsub` 7.4 %, `recheck` 7.3 %, `act` 6.5 %, `save` 6.2 %, `tickUnit` 5.4 %, `tick` 4.9 %, `loadRun` 4.5 %. At a tick a block `loadRun`, `save` and `region` are 55 %: the state read and written at every run.

By time (`node blockchain/study/scale/engine/split.mjs --lands 10 --n 10`, and `--n 1`; Node; the lands' orders are in it):

| | instructions | the World (store, paths, text) | the walls and the run's digest |
|---|---|---|---|
| today, 10 ticks a block | 71 % | 28 % | 1 % |
| B, 10 ticks a block | 56 % | 43 % | 1 % |
| today, a tick a block | 41 % | 54 % | 5 % |
| B, a tick a block | 29 % | 65 % | 6 % |

What this says. First, one target stands out: the doubles (`dcmp`, `dsub`, `dadd`, `dnorm`, and the callers' share of them), about a fifth of the fuel. Second, after it nothing is above 9 %: 70 % of the fuel at 10 ticks a block is plain field reads, jumps, moves and indexing, spread over the whole rule. More built-ins cannot reach that; only a faster engine or a cheaper state can. Third, the engine's part of the time is 41 to 71 %: an engine that ran instructions in no time at all would make the rule 1.7 to 3.4 times faster (derived from the table above).

## Candidate B: Era compiled to JavaScript source

`lib/jsgen.js` takes the compiled program of `compile.js` (the instructions today's machine runs, so the fuel is the contract's by construction) and writes one JavaScript function for each Era function. Each instruction becomes the JavaScript that `machine.js` runs for it, with the registers as local variables. It covers every instruction of Era versions 1 to 3, calls between programs and `attempt` included.

**How fuel is charged so that it equals today's count.** A segment is a straight run of at most 32 instructions of which only the last may jump, call, return, enter the store or charge fuel that depends on its data. A segment of n instructions starts with `if (fuel < n) cold(...); fuel -= n`. The cold path is the same instructions with one unit charged before each, and then out of fuel: when the fuel does not hold a segment the run ends inside it, and it must end exactly where the machine ends it (a fault of an instruction that still had its unit comes before out of fuel). A fault in the middle of a segment gives back the units of the instructions after it. Charges that depend on data use the formulas of `prices.js` on the same values in the same order.

**Proof of exactness.** `node blockchain/study/scale/engine/conform.mjs js` (also `js-array`, `js-c`, `c`): 10,355 runs of the conformance vectors, in order and in reverse, none differs in ending, reason, fuel, result, digest or store. `run.mjs vectors`: the same in Chromium and Firefox. `node blockchain/study/scale/engine/sweep.mjs`: 12 programs on every fuel budget from 0 to what they need, 145,543 runs an engine, none differs in ending, reason, fuel, memory or digest. Not the same: the line number of a fault (always 0; it is not in the digest).

**What broke, and what was done.**
- **The engine's own compiler is unmetered work.** The first version put a whole Era function in one JavaScript function. The conformance vector "02 loop body of 15,000 calls `abs(n);`" (63 KB of source) then made Node use 15 GB and more than 100 seconds after the run had ended (measured with `/usr/bin/time`; with `--no-maglev` 0.45 s and 151 MB, so it is V8's middle compiler). A function of 506 instructions took 605 MB. In a tab that is a crash a player's program can cause. Now every JavaScript function is bounded: a function above 400 instructions or 48 registers is cut into chunks of about 96 instructions with its registers in a shared array. That removed the explosion, but it rests on how today's engines behave, not on a rule they promise.
- **The host's stack**, the earlier study's finding again. With every register a local, 199 calls of a function of about 250 registers end in "Maximum call stack size exceeded" in Node and in a Chromium worker, and end ok in Firefox: a different answer per engine (`run.mjs stack`, the rows `js-locals`). A JavaScript function of 256 locals calls itself about 436 deep in Node, 222 in a Chromium worker, 2,121 in Firefox; of 48 locals about 2,121, 2,091 and 4,288. The language needs 200. With the cap of 48 the three engines give today's answer at 199 and at 200.
- **Large functions stay slow.** A loop of 3,800 statements in one function costs 97.5 ns a unit in Firefox, more than anything today's box does there.
- **Registers all in the shared array** (`js-array`) is slower than today's box on the rule (19.9 against 16.7 ns a unit, Node).
- **One host string per key** (`lib/intern.js`, the keys of everything read from the store replaced by the engine's own copy) bought nothing (Node: 12.0 against 11.9 ns a unit).

**The sandbox.** The text that is evaluated holds nothing a player wrote but string constants written with `JSON.stringify`; registers, functions and labels are numbers. It is given the host functions it uses and names nothing else. That is safety by the compiler being right: a mistake in it could be a way out, which is not true of WebAssembly.

**The site's policy.** `scripts/build-site.mjs` publishes `script-src 'self'` and hashes, without `'unsafe-eval'`. Measured with that policy on the page and on the worker (`run.mjs policy`): `new Function` is forbidden (EvalError) in the page and in a worker, in Chromium and in Firefox. Candidate B would need `'unsafe-eval'`, which lets any script of the page evaluate text: a change of the published site's policy that I do not recommend.

**Cost.** The rule's JavaScript is 1,882,716 characters (from 62,109 of Era), written in 42 to 56 ms; a source of 60,025 characters gives 3,872,837 (`run.mjs compiling`). The process that runs w(b) peaks at 697 MB against 302 MB on today's box (`/usr/bin/time node blockchain/study/scale/engine/tick.mjs --engines js --lands 10 --n 10`, Node only). A program's first run costs 2,728 to 12,155 ns a unit.

## Candidate A: Era compiled to WebAssembly

`lib/wasmgen.js`, from the same compiled program. **Covered**: integers, booleans, null, string constants (compared, never made), lists (literals, push, index, len, for), records made by a literal (a field read, a field set that exists), all arithmetic and comparisons, `and`, `or`, `not`, `if`, `while`, `for` over a range and a list, calls, `min`, `max`, `abs`. **Not covered**: the store and every built-in of versions 2 and 3, calls between programs, a record indexed by a value, `has`, `get`, `keys`, `for` over a record, a new field, `list(n, v)`, literals of more than 32, strings of 32 characters or more, an input or a result that is not an integer or null. So it runs the kernel and 27 of the price test's 135 cases, not the rule. The same kernel was measured on today's box and on B (the table).

**Values.** A 64-bit word. In the prototype an integer is the double itself, so `+`, `-`, `*` and the overflow test are bit for bit the JavaScript box's; `/` and `%` go through i64. Everything else is a NaN with a tag and a 32-bit payload. A kind test comes before any float operation, so no engine's NaN bits can show; a value never crosses to the host as a float.

**Integers as i64, and what the check costs** (`run.mjs integers`, a loop of `+ * / %`): as doubles with the overflow faults 11.8 / 12.0 / 11.2 ns a turn (Node / Chromium / Firefox); as i64 with the same faults 4.59 / 4.42 / 4.85; as i64 with no check 4.55 / 4.37 / 4.35. So an engine should keep integers as i64, and the faults cost 1 to 11 %. The mapping: operands are below 2^53, so a sum cannot leave i64 and its range is one unsigned comparison (`r + MAX > 2 MAX`); a product is tested on the product of the two doubles first (below 2^53 it is exact, at or above it rounds to at least 2^53, so the decision is exact) and then made in i64; `/` is `i64.div_s` and `%` is `i64.rem_s`, which truncate and take the dividend's sign as Era does; there is no -0.

**Fuel**: the segments of candidate B. **Memory**: counted in the box's units and never above the linear memory (a unit bounds a byte: a list is 16 bytes and 8 an element, its room doubled when full, against 192 and 32 units). One linear memory for every program; with one a program the first run of a small program cost 12,973 ns a unit instead of 2,951.

**The site's policy.** WebAssembly is forbidden too under `script-src 'self'` (CompileError, page and worker, both browsers). With `'wasm-unsafe-eval'` added it is allowed and `new Function` stays forbidden. That is a change of the published site's policy, a narrow one.

**What broke or is thin.**
- **The host's stack**: a WebAssembly function of 256 locals calls itself about 474 deep in Node, **237 in a Chromium worker**, 481 in Firefox; of 8 locals 8,254, 4,227 and 86,120. The prototype passed 199 calls of about 250 registers in the three engines, with 18 % of room in Chromium: not enough to promise. An engine must keep large frames in its own memory, as today's machine does.
- **Large functions**: a loop of 1,300 comparisons in one function costs 29.1 ns a unit in Node (41 times the kernel), 4.76 in Chromium, 3.75 in Firefox; 3,800 statements 17.5 in Firefox, and in Node 17.6 in one run and 0.54 in the next (the engine's better compiler arrives or not). In absolute time that is today's ordinary, not worse.
- **A program's first run**: 2,780 to 11,255 ns a unit; a source of 60,025 characters becomes 1,101,216 bytes, made and compiled in 80 to 143 ms against 7 to 17 ms for Era's compiler. Part of that is the prototype writing bytes one at a time in JavaScript; how much a careful compiler saves is not measured.
- **Not built, and the larger part of the work**: strings, records with keys that are values, and the store. The store's values are text read by the box's reader into host values; in WebAssembly they must be read into linear memory instead, and written back from it. Until that exists the time of the World (28 to 54 % of the rule) is not touched, and whether it gets faster or slower is unknown.

## Candidate C: more work built into the box

The profile names the candidates. **Built and measured**: the doubles (`fcmp`, `fadd`, `fsub`: `lib/doubles.js`, a line of JavaScript for a line of the Era functions, integers only, no float operation that rounds) and `fuel()` (the next section). They are instructions 87 to 90 of a copy of the compiler and the machine, "Era version 4": version 3 and these four. Proposed prices: `fuel()` 1; `fcmp` 3; `fadd` and `fsub` 6 and the memory of a list of two.

`node blockchain/study/scale/engine/count.mjs --lands 10 --n 10` (and `--lands 3`), fuel the same in every engine:

| The rule | fuel a block, median / worst | of today's | the world against game.era's |
|---|---|---|---|
| game.era as it is, w(b) | 3,453,885 / 3,909,586 | 100 % | |
| the doubles built in, w(b) | 2,769,347 / 3,257,307 | 80 % | the same after every block |
| game.era as it is, w(a) | 1,096,339 / 1,342,899 | 100 % | |
| the doubles built in, w(a) | 887,804 / 1,143,134 | 81 % | the same after every block |

"The same" compares every unit, stock, node, part, shot and loot after each of 20 blocks. The built-ins' time a unit is 3.3 to 11.2 ns (`run.mjs doubles`), at or below the ordinary: the prices hold with room. On time, the interpreter with the doubles built in runs a block of w(b) in 48.0 / 46.5 / 171 ms against 55.6 / 53.2 / 221.

**Not built, with what the profile allows at the most.** The needs' decay of every unit of a land in one call: `decay` is 9.1 % of the fuel, and it calls the game's own functions (a death, a care ended), so a built-in could take only its loops; it would also put a rule of the game inside the box, which the contract's rules of the folder forbid. Reading and writing a part of a stored value: the rule reads every unit and changes every unit at every tick (the needs), so there is no part it could skip; at 10 ticks a block reading and writing are 13.5 % of the fuel, at a tick a block 52.6 %. Running more ticks a run is what cuts it, and how the state is kept is another front's question. Operations over a whole list of records: no loop of the rule is above 3 % of the fuel.

## The safety margin

The price test asks: how much slower than ordinary can the costliest work of a unit be? Today the allowed factor is 10. `run.mjs price` runs the test's 129 worst cases, six the study added (a loop over the largest function a source holds, kinds that change at every turn, 400 functions called in turn) and two first-run cases, on each candidate; "ordinary" is the median of the test's samples, as in the test.

**Today's box** (the table): the costliest work is `has(r, key)` with a literal key of 60,000 characters against a key outside Latin-1: 106 ns a unit in Node (107 in a second run), 60.0 in Chromium, 71.5 in Firefox; 7.7, 4.7 and 2.4 times the ordinary. Every other case is at most 3.1, 3.2 and 2.1 times: the store written and deleted with 1,000 long keys outside ASCII (37 to 54 ns), the path search with its goal walled off (33 to 61 ns), a record of 2,000 keys read (23 ns).

**The price that would have to change**: the search of a key in a record (`lookupFuel`, `(bits(n) x (length + 32)) >> 7`) charges a 60,000-character key 469 units and takes 50 microseconds. Charging the key's characters above the first 64 four times as much (or `>> 5` for them) brings the case under 3. It is a new version of the price list, as the contract says. Then the measured worst is 3.2 and **the factor can be 4**, with a quarter of room.

**Candidate B, warm**: the same cases lead, because they are in the store, the walls and the path search, which are the box's own code under any engine: 53.6 ns in Node and Chromium (4.6 and 4.8 times its ordinary), and in Firefox its own case, the large function, 97.5 (4.0 times). Its ordinary by the samples hardly moves (11.5 against 13.8 in Node) because the samples are mostly text read in and written out. So on the margin for any program, **a faster engine buys nothing**: the costliest work is not the engine's.

**Candidates A and B, a first run**: 2,728 to 12,155 ns a unit, 170 to 840 times B's ordinary. A program of 6,112 fuel costs 45 to 74 ms the first time. No factor covers that. Either the price of an install pays for the compiling (today an install pays 4 units a character, about 264,000 for the largest source, and Era's compiler takes 7 to 17 ms for it; the candidates add 80 to 145 ms, so the price would have to be about 8 times today's: derived), or a node compiles ahead and runs a program it has not compiled yet on the interpreter. The second costs nothing in the contract, and is why the interpreter stays.

## The largest share that holds one block a second

Three readings, derived from the table. S is the share, ns the time of a unit.

- **MEASURE.md's**: S x (the rule's own ns on that engine) x 10 within a second.
- **The same with the factor measured**: 4 once the one price is corrected.
- **By the test's own words**: S x (the ordinary of the samples) x the factor. MEASURE.md multiplies the rule's own time by 10, but in Firefox the rule is already 2.2 times the ordinary (64.6 against 29.2): the factor is applied to work that is itself among the costliest. This reading is a proposal to the maintainer, not a measurement.

| Largest share (the box's limit of a call is 10,000,000) | Node | Chromium | Firefox |
|---|---|---|---|
| today, MEASURE.md's reading, factor 10 | 6,290,000 | 6,490,000 | 1,550,000 |
| today, factor 4 | 15,700,000 | 16,200,000 | 3,870,000 |
| today, the doubles built in, factor 4 | 14,500,000 | 14,800,000 | 4,050,000 |
| today, by the samples' ordinary, factor 10 | 7,250,000 | 7,750,000 | 3,420,000 |
| B, MEASURE.md's reading, factor 10 (warm only) | 8,060,000 | 9,090,000 | 4,420,000 |
| B, factor 4 (warm only) | 20,200,000 | 22,700,000 | 11,100,000 |

**In lands of 10 settlers** (derived: 24 lands need the share of the next section, and the need is taken to grow with the lands; w(a) to w(b) grew 2.8 times for 3.3 times the settlers):

| Lands of 10 settlers at one block a second of 10 ticks | need for 24 | Node | Chromium | Firefox |
|---|---|---|---|---|
| today, the count as it is, factor 10 | 8,500,000 | 17 | 18 | 4 |
| today, the tighter count, factor 10 | 4,250,000 | 35 | 36 | 8 |
| today, the tighter count, factor 4 | 4,250,000 | 56 (the box's limit) | 56 (the box's limit) | 21 |
| today, the tighter count, the doubles, factor 4 | 4,000,000 | 60 (the box's limit) | 60 (the box's limit) | 24 |
| B, the tighter count, the doubles, factor 4 (warm only) | 4,000,000 | 60 (the box's limit) | 60 (the box's limit) | 56 |

By the time measured alone (a block's time doubled, within a second; derived from the ms of the table, and it leaves nothing for the digest, the orders and the network): today 216 lands of 10 in Node, 225 in Chromium, 54 in Firefox; B with the doubles 362, 389 and 207. **No row reaches a thousand lands.** Every node runs every land on one thread; that is what bounds the world, not the engine.

## The tighter count

Today the rule counts its own work by stated bounds, because the box gives it no way to read the fuel it has left, and it stops where the count would pass its share. The count is 2 to 2.5 times what is spent.

**Can the box give a program its fuel?** Yes: `fuel()` returns the units the run has left once that instruction is paid. Fuel is consensus already, the same on every node and engine, so the answer is too. It is one instruction with no extra price. On a compiled engine it reads the counter and adds the units of its segment that are not yet spent, which the compiler knows (built in candidate B: `js-c`, same trace as the interpreter).

**What changes in the rule** (`lib/variants.js withFuel`, six replacements in the text of `game.era`): where the tick asked "my count, the writing back and this item's most: within my share?" it asks "the writing back and this item's most: within the fuel I have left?". The tick's own fixed work is held with the writing back until the tick ends.

**Liveness.** The run still ends ok and saves where it stands, on the same two promises as today: an item never costs more than its stated most, and writing the state back never costs more than what is kept for it. It no longer needs the third, that every other piece of work is below its bound. Measured: every block of w(a) and w(b) ended ok on every share tried. Not done: the liveness cases of `game-needs.test.js` (the farthest node, the enclosure, the crafts) on the variant.

| The rule (`count.mjs`) | worst fuel of a block | smallest share that ends every tick | share over worst fuel | the world against game.era's on the largest share |
|---|---|---|---|---|
| w(b), game.era as it is | 3,909,586 | 8,500,000 | 2.17 | |
| w(b), the tighter count | 3,899,976 | 4,250,000 | 1.09 | the same after every block |
| w(b), the tighter count and the doubles | 3,247,697 | 3,750,000 | 1.15 | paths later on this share; the same from 4,000,000 |
| w(a), game.era as it is | 1,342,899 | 3,000,000 | 2.23 | |
| w(a), the tighter count | 1,340,009 | 1,750,000 | 1.31 | the same after every block |
| w(a), the tighter count and the doubles | 1,140,243 | 1,500,000 | 1.32 | paths later on this share; the same from 1,750,000 |

Shares were tried in steps of 250,000. So **w(b) needs 4,250,000 instead of 8,500,000**, and MEASURE.md's estimate ("near 4,000,000, not measured") is now measured.

## A frame's load

A view-like program: where and how an item is drawn at a tick (position, a bob, a size, a colour shaded by health), integers only, nothing written (`lib/tasks.js VIEW`; `run.mjs frame`; the median of 7 frames; a frame has 16 ms).

| ms a frame | | 500 items | 2,000 | 10,000 |
|---|---|---|---|---|
| a call of the box an item (196 fuel) | today, Node / Chromium / Firefox | 2.0 / 1.5 / 3 | 4.6 / 11.5 / 9 | 21.5 / 21.7 / 34 |
| | B | 0.8 / 0.7 / 1 | 2.9 / 3.0 / 5 | 13.9 / 13.8 / 24 |
| | A | 0.7 / 0.7 / 1 | 3.2 / 2.9 / 5 | 15.4 / 15.6 / 25 |
| one call a frame, the items numbers (76 fuel an item) | today | 0.5 / 1.8 / 1 | 1.3 / 1.3 / 1 | 6.2 / 6.8 / 7 |
| | B | 0.1 / 0.1 / below 1 | 0.2 / 0.2 / below 1 | 0.7 / 0.7 / 1 |
| | A | 0.1 / 0.1 / below 1 | 0.1 / 0.1 / below 1 | 0.6 / 0.7 / 1 |
| one call a frame, records in and records out (176 fuel an item) | today | 1.6 / 2.6 / 2 | 4.0 / 6.5 / 8 | 20.2 / 20.5 / 39 |
| | B | 1.1 / 0.9 / 2 | 2.8 / 2.9 / 6 | 13.8 / 14.6 / 32 |
| | A | not covered | | |

A call of the box an item is the wrong shape at any engine: each call reads its input, writes its result and hashes it, about 1.4 to 3.4 microseconds whatever the program does. One call a frame with records is bound by text in and text out: 10,000 items take 14 to 39 ms (within a frame only on candidate B in Node and Chromium, with nothing left to draw them), 2,000 take 3 to 8. Only when the items do not cross as text does the engine decide: 10,000 items in 6 to 7 ms today and under 1 ms compiled.

## The recommendation

**Which engine**: today's interpreter stays the engine every program runs on first. If a compiled engine is built, WebAssembly, not JavaScript source: it is the faster (11 to 12 times on the kernel against 3.3 to 4), it cannot reach the page even if its compiler is wrong, and it asks for the narrower change of the site's policy. It must keep integers as i64, large frames in its own memory, one linear memory for every program, and its results and fuel must be the interpreter's on every vector and every budget (`sweep.mjs` is that test).

**In which order.**
1. **The tighter count** (`fuel()`, an Era version 4): halves the share w(b) needs, 8,500,000 to 4,250,000. Small, exact, the same on every engine.
2. **The one price and the factor**: a new price for a long key searched in a record; `PRICE_FACTOR` 4 instead of 10. No code gets faster and the margin's share is 2.5 times larger.
3. **The doubles built into the box** (the same Era version 4): 20 % off the fuel of the rule.
4. **The state** (not this front): at a tick a block 53 % of the fuel is reading and writing it.
5. **Firefox**: before any new engine, find out why today's interpreter costs 64.6 ns a unit there against 15.4 in Chromium. Candidate B runs the same work at 22.6, so it is not the work. Not measured here.
6. **A WebAssembly engine**, for the rules that run at every block, once 1 to 4 are in: at most 2.8 times on the rule at 10 ticks a block (derived: 71 % of the time is instructions, and they ran 11 times faster on the kernel).

**Changes to settled things, named as changes.** An Era version 4 (two additions; the contract allows a new version). A new version of the price list and a lower factor of the price test. `'wasm-unsafe-eval'` in the published site's policy, if step 6 is taken. The reading of the margin by the samples' ordinary instead of the rule's own time, if the maintainer takes it. "Each node chooses its engine for each program" is new but changes no result.

**What it does NOT solve.**
- **N players.** With every step above, a node holds a few dozen lands of 10 settlers by the margin and a few hundred by the time measured. Thousands need a world that no single node runs whole.
- **The state's cost**: reading and writing every unit at every run.
- **The costliest work of a unit**, which is in the store, the walls and the path search under every engine.
- **A slow machine or a phone**: everything here is one desktop.
- **Building and the market**, which are not in the rule yet and only add work.

**Not measured, or not done.** WebAssembly on the rule, on strings, on the store. The memory a WebAssembly engine takes. Safari. Candidate B at a tick a block in the browsers. The liveness cases of the game's tests on the tighter count. w(c), 30 settlers a land. A decay built into the box. Whether a careful WebAssembly compiler brings the first run within the price of an install.
