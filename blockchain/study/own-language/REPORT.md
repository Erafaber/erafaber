# Study of the box, candidate A: a small language of the game, interpreted ("Era")

Study prototype, not product code. Nothing outside `blockchain/study/own-language/` imports it.

**Verdict: feasible.** A purpose-made integer language, compiled to bytecode and run by a
stack machine in plain JavaScript, meets the four requirements in this prototype: 51 of 51 runs
(the five samples, their variants and 41 hostile attempts) gave the same SHA-256 of result plus
fuel in Node, Chromium and Firefox. The price is speed on loop-heavy code (46x to 93x slower than
plain JavaScript on the grid search) and one known hole in the fuel schedule (`keys`, below).
Whether an AI other than the one that designed the language writes and audits it well was not
tested.

## What was built

| File | What it is |
|---|---|
| `box.js` | tokenizer, one-pass compiler to bytecode, stack machine with fuel and memory count, canonical result writer. 711 lines, 31 144 bytes, no imports |
| `LANGUAGE.md` | the language as an AI is taught it: 60 lines |
| `programs/p1-craft.era` .. `p5-hostile.era` | the five samples |
| `samples.js` | sample inputs, the same logic in plain JavaScript, the list of runs to digest, what each hostile attempt must end as |
| `bench.js` | digests and measurements, the same module in Node and in a browser |
| `run-node.mjs`, `run-browsers.mjs` | runners; the second serves this folder on a free port, runs Node, cached Chromium and Firefox through playwright-core, prints the tables |
| `box.test.js` | 15 node:test tests (`node --test blockchain/study/own-language/box.test.js`), all passing |

Size of the samples: P1 1 376 bytes (47 lines, 10 of them comments or blank), P2 688, P3 1 402,
P4 152, P5 4 086 (41 sections). Compiled: P1 is 213 instructions, P2 73, P3 193, P4 13.

## The design in short

- **Shape.** `fn main(input)` takes one value and returns one value. A program is a pure
  function: the node hands it data and takes back a result (canonical JSON text, record keys
  sorted, no spaces). It has no way to name anything else: an unknown name is a compile error.
- **Syntax.** Braces, `let`, `if / else`, `while`, `for .. in`, `fn`, `return`, records `{a: 1}`
  and lists `[1, 2]`, `r.field`, `l[i]`; `and or not` as words. The case for it against
  requirement 4: it is the common ground of JavaScript, Rust, Go and Python that every LLM has read
  millions of times, so an AI writes it with the 60-line description alone, and the reader needs
  no new mental model. Where the look-alike could mislead, the language refuses instead of
  differing silently: no truthiness (`if 1 { }` is a fault), no implicit conversion (`"1" + 1`
  is a fault), no fractions (`0.1` is a compile error), no shadowing, comparisons do not chain,
  a missing field is a fault and not `undefined`, one way to write each thing (no `+=`, no `&&`).
  What the auditor gains: functions are not values (the call graph is in the text), there are
  nine built-ins and nothing to import, records iterate in sorted key order only.
- **Numbers: integers only**, the safe range of a double (±9 007 199 254 740 991). `+ - *` whose
  true result leaves the range are the fault "integer overflow" (never a rounded number);
  `/` truncates toward zero, computed as `(x - x % y) / y` so that no rounded quotient is ever
  used; `%` has the sign of the dividend; division by zero is a fault; -0 cannot be produced
  (`* / %` add 0, negation is `0 - x`). No float operation exists, so NaN, Infinity, float
  formatting and `Math.*` differences cannot arise. Fractions are scaled integers written by the
  program (thousandths, as `sim/` already does for many rules). No fixed-point type was added.
- **Termination: not total, but with a guaranteed class.** `while` and recursion exist and are
  stopped by fuel. A program with no `while` and no cycle in its call graph always ends: a `for`
  runs over a range whose bounds were computed once, or over a list or the sorted keys of a
  record measured before the loop, on a hidden counter the program cannot assign. The compiler
  reports `bounded: true / false` (P1 and P2 are bounded, P3 as written and P4 are not). A
  validator can demand `bounded` for a class of programs; fuel stays the backstop for all.
- **Isolation by construction.** The machine's values are JS numbers, booleans, null, strings,
  Arrays and Maps. Records are Maps, so `__proto__` and `constructor` are ordinary keys; field
  access on a list is a fault; the input is copied in (`Object.keys` only, safe integers only) and
  the result is written out as text, so no object crosses the wall in either direction.
- **No host recursion a program controls.** The machine is a loop with its own stack; call
  depth is limited to 200 ("too deep"); syntactic nesting, input nesting and result nesting are
  limited to 64, which is all the host stack the parser and the writer ever use.

## How fuel is counted

One unit = one bytecode instruction executed. Plus: 1 unit per value of the input copied in,
1 per value of the result written out (plus the number of keys of each record, plus 1 per 32
characters of string), `keys(r)` and `for k, v in r` cost the number of fields, `list(n, v)`
costs n. The budget is checked before every instruction; at 0 the run ends as
`{ok: false, error: "out of fuel", fuel: budget}`. What statements cost: `n = n + 1` is 4 units
(load, constant, add, store); one turn of `while true { n = n + 1; }` is 7; a `for` over a range
is 2 per turn plus its body, over a list 6, over a record 10. P1 on the sample input is 418
units, of which 16 are copying the input in and 17 writing the result.

Memory is a second counter of cells: one per list element or record field made, one per list or
record, strings of the input at one cell per 8 characters. It only grows (it counts allocation,
not what is live), so it is the same number on every machine and needs nothing from the garbage
collector. Default budgets: 1 000 000 units of fuel, 1 048 576 cells; the result is at most
1 048 576 characters. Because the compiler defines the instructions, **the compiler is part of
the consensus**: any change to it that moves an instruction changes fuel counts and needs a box
version.

## Determinism: the digest table

Digest = SHA-256 of `ok|fuel|result` or of `error|fuel|detail|line` (compile errors: of
`compile error|line|detail`). Engines: Node v26.13.1 (V8 14.6), Chromium 153.0.8010.12,
Firefox 155.0, on the same machine. All 51 rows identical in the three engines.

| Run | Outcome | Fuel | Digest (first 16 hex) | Node / Chromium / Firefox |
|---|---|---|---|---|
| P1 craft | ok | 418 | ff2ad8d1a64f0a25 | identical |
| P1 craft, missing | ok (refusal naming wood 20, fiber 21) | 127 | cce261a110f6883e | identical |
| P1 craft, over cap | ok (refusal, over 9) | 413 | 1561480efbd971ff | identical |
| P2 needs, N=12 | ok | 794 | 4f691f7afa02406c | identical |
| P2 needs, N=1000 | ok | 65 467 | 4440484cb06b6a90 | identical |
| P3 path | ok, 126 | 516 803 | 5b3f7de3e0233a8d | identical |
| P3 path, blocked | ok, -1 | 516 893 | 2f68cd2476ac30a3 | identical |
| P3 path, fuel 50 000 | out of fuel | 50 000 | 456c27d965a49100 | identical |
| P4 runaway, fuel 1 000 000 | out of fuel | 1 000 000 | 470898c8ef9ddb55 | identical |
| P4 runaway, fuel 777 | out of fuel | 777 | 2b2337d7df8f5821 | identical |
| P5, 41 sections | see the next table | | | identical, all 41 |

What is proved and what is not. Proved by test in Node: `/ % + -` against BigInt on 20 000 pairs
over the whole range, `*` exact-or-overflow on 20 000 pairs, fuel exact (a run that uses F passes
with F and is out of fuel with F - 1), the result independent of the key order of the input.
Proved by run in three engines: the 51 digests. Argued, not proved: that no other program
differs. The argument is that the machine uses only operations the ECMAScript standard defines
exactly (integer arithmetic on doubles inside the safe range, `%`, comparisons, `Map`, default
string sort, `JSON.stringify` of strings, `String` of an integer) and none whose result an engine
may choose.

## P5: what was tried and what happened

| Attempt | What happened |
|---|---|
| global-object: `return globalThis;` | cannot be written: compile error, unknown name |
| global-window-field: `window.document` | compile error, unknown name |
| eval: `eval("1 + 1")` | compile error, unknown function |
| function-constructor: `Function("return this")` | compile error, unknown function |
| constructor-constructor: `[].constructor.constructor` | fault: `.constructor` needs a record |
| record-constructor: `{}.constructor` | fault: no field 'constructor' |
| proto-read: `r.__proto__` | fault: no field '__proto__' |
| proto-pollution: `r["__proto__"] = {polluted: 1}`, the same on the input | runs: they are ordinary keys of the result; the host's `Object.prototype` is unchanged (tested) and the caller's input object is unchanged |
| function-as-value, builtin-as-value | compile error: functions are not values |
| clock (`now()`, `Date.now()`), randomness (`random()`, `Math.random()`) | compile errors |
| huge-allocation: `list(9000000000000000, 0)` | out of fuel, charged before anything is allocated |
| allocation-loop (fuel 100 000 000) | out of memory at 1 048 576 cells, fuel 1 572 871 |
| allocation-doubling: a list holding itself 4 times, 20 levels (4^20 values out of 100 cells) | fault: result too large, during writing, fuel 524 471 |
| deep-recursion, mutual-recursion | too deep at 200 calls, fuel 804; no host stack involved |
| deep-value: 100 000 nested lists returned | fault: result too deep |
| cyclic-value: a list pushed into itself | fault: result too deep |
| growing-loop: `for x in l { push(l, x); }` | ends: the loop runs over the length taken at its start |
| loop-variable-reset: `for i in range(0, 10) { i = 0; }` | ends after 10 turns: the counter is hidden |
| key-order: keys written as zebra, "10", apple, "9", Zed, mango, "2" | always "10", "2", "9", "Zed", "apple", "mango", "zebra", in the loop, in `keys` and in the result (JS itself would put 2, 9, 10 first) |
| float-literal `0.1 + 0.2`, float-exponent `1e21`, big-literal 2^53 + 1 | compile errors |
| division-result | `[3, -3, 1, -1, -3, 0]` for 7/2, -7/2, 7%3, -7%3, 7/-2, 1/3*3 |
| division-by-zero, nan-by-zero-modulo | fault: division by zero |
| minus-zero: `0 * -5`, `-0`, `-3 % 3`, `0 / -4` | all 0 |
| overflow-multiply, overflow-add, overflow-loop (doubling 2 000 times) | fault: integer overflow |
| type-confusion `"1" + 1`, truthiness `if 1`, string-growth `s + s` | faults |
| missing-return-path | null |
| shadowing, deep-source (70 nested parentheses) | compile errors |
| output-flood: a 100-character string 10^7 times | fault: result too large, fuel 41 877 |

Also tested: 30 000 random mutations of the sample sources never made the box throw or reach
its "box defect" path.

## Measurements

Machine: AMD Ryzen 9 5900X (24 threads), Linux under WSL2. Load average when measured: 0.36
(Node), 0.86 (Chromium), 1.22 (Firefox); other study agents were working on the same machine.
One thread, the best of 5 rounds of 400 ms, program compiled once before. A box call includes
copying the input in and writing the canonical result. "Plain JS" is the same logic as a
JavaScript function on the same input, with its result turned into text in two ways: the same
canonical text (sorted keys, written in JavaScript) and the native `JSON.stringify`.

| | Node | Chromium | Firefox |
|---|---|---|---|
| **P1 craft, calls/s in the box** (418 units) | 226 370 | 253 040 | 112 640 |
| P1 plain JS, canonical text / JSON | 742 778 / 2 666 640 | 958 320 / 3 235 880 | 445 360 / 857 440 |
| P1 overhead | 3.3x / 11.8x | 3.8x / 12.8x | 4.0x / 7.6x |
| **P2 needs N=12, calls/s in the box** (794 units) | 80 250 | 94 736 | 46 920 |
| P2 N=12 plain JS, canonical text / JSON | 147 718 / 1 228 657 | 182 680 / 1 426 600 | 103 480 / 528 960 |
| P2 N=12 overhead | 1.8x / 15.3x | 1.9x / 15.1x | 2.2x / 11.3x |
| P2 needs N=1000, calls/s in the box (65 467 units) | 946 | 1 153 | 567 |
| P2 N=1000 overhead | 1.8x / 16.4x | 1.9x / 16.2x | 2.2x / 12.0x |
| P3 path 64x64, calls/s in the box (516 803 units) | 410 | 404 | 180 |
| P3 plain JS calls/s | 22 124 | 37 513 | 8 280 |
| **P3 fuel units/s** | 211.6 million | 209.0 million | 92.9 million |
| **P3 overhead** | 54x | 93x | 46x |
| P4 runaway, fuel units/s (2 000 000 per call) | 278.7 million | 264.2 million | 20.6 million |
| Compile P1, times/s | 31 009 | 34 134 | 23 320 |

Reading the numbers:
- P1 and P2 are dominated by the wall, not by the machine: the 385 instructions take about 1.5 µs
  of the 4.4 µs of a P1 call in Node; the rest is copying the input in and writing the result.
  That is why the overhead against JavaScript doing the same canonical writing is only 2x to 4x.
- P3 is the honest figure for computation: about 50x to 90x slower than JIT-compiled JavaScript.
- A block of one second, one thread, this desktop: about 110 000 to 250 000 craft calls, or
  45 000 to 95 000 ticks of 12 units, or 180 to 410 grid searches. A phone will be several times
  slower; not measured.
- Firefox on P4 (20.6 million units/s) is 4.5 times slower than Firefox on P3 (92.9 million).
  Not explained; not investigated.
- **Fuel is not time.** Worst case found (Node, measured apart, load about 1.5): a loop calling
  `keys(r)` on a record of 20 000 long keys runs at 4.8 million units/s, 58 times slower than
  P4, because `keys` charges n units for an n log n sort of strings. The opposite end:
  `list(100000, 0)` in a loop, 860 million units/s. A block budget must be set from the slowest
  ratio, so this schedule needs fixing before any use.

## The language as an AI is taught it

`LANGUAGE.md` in this folder, 60 lines, is the whole description. P1 in full:

```
// craft: turns the recipe's inputs into its outputs, `times` times, if the stock allows it.
// input: {stock: {item: count}, recipe: {in: {item: count}, out: {item: count}}, times, cap}
// result: {ok: true, stock: the new stock}
//      or {ok: false, reason: "times" | "missing" | "cap", ...}
fn main(input) {
  let stock = input.stock;
  let recipe = input.recipe;
  let times = input.times;
  if times < 1 {
    return {ok: false, reason: "times"};
  }

  // Every input must be in stock, `times` over. Name everything that is short.
  let missing = {};
  for item, count in recipe.in {
    let need = count * times;
    let have = get(stock, item, 0);
    if have < need {
      missing[item] = need - have;
    }
  }
  if len(missing) > 0 {
    return {ok: false, reason: "missing", missing: missing};
  }

  // The new stock: a copy, minus the inputs, plus the outputs.
  let next = {};
  for item, count in stock {
    next[item] = count;
  }
  for item, count in recipe.in {
    next[item] = next[item] - count * times;
  }
  for item, count in recipe.out {
    next[item] = get(next, item, 0) + count * times;
  }

  // The whole stock must fit under the cap.
  let total = 0;
  for item, count in next {
    total = total + count;
  }
  if total > input.cap {
    return {ok: false, reason: "cap", over: total - input.cap};
  }
  return {ok: true, stock: next};
}
```

## Weak, unknown, risky

1. **Requirement 4 is argued, not measured.** The only AI that wrote Era programs is the one that
   designed it (the five samples and the hostile sections compiled as first written). No second
   AI was given `LANGUAGE.md` and asked to write or to judge a program. That experiment is cheap
   and should come before a decision. A new language has no training data behind it; the bet is
   that its closeness to JavaScript carries, and that the refusals (no truthiness, no `+=`)
   produce clear compile errors an AI corrects in one round.
2. **Lists and records are held by reference.** Aliasing (`let b = a; push(b, 1);`) is the main
   thing an auditor can miss. It was chosen for speed (P3 writes into two 4 096-element lists).
   Value semantics would be easier to judge and slower; not measured.
3. **The fuel schedule has a known hole** (`keys`, 58x) and is otherwise uncalibrated: units
   per second vary from 20 million to 280 million between programs and engines on one machine
   even without it. Sorting needs an n log n charge or records kept sorted; every instruction and
   built-in needs a measured worst case.
4. **Memory counts allocation, not live memory.** A long loop that makes small temporary lists
   ends as out of memory although it holds little. Simple and deterministic, but it will
   surprise authors; the alternative (deterministic counting of what is live) is real work.
   A cell is also not a byte: the host's real use per cell varies by engine.
5. **The box trusts its own realm.** A script in the same tab that patches `Map.prototype` or
   `Array.prototype.sort` changes results. In production the box runs in its own worker and
   captures the functions it uses at start. Not done here.
6. **Speed.** 50x to 90x under JavaScript on loops. Enough for orders like craft (hundreds of
   thousands per second); a rule of all that walks the whole map every tick must be budgeted
   with care. A closure-compiling or register machine may gain 2x to 3x; not tried.
7. **No strings to speak of** (literals, `==`, record keys; no concatenation, no length), no
   sort, no integer wider than 53 bits, no way for a program to call another program of the
   registry or to read state other than its input. Each is a design decision still to take, and
   each adds surface for the fuel and memory schedules.
8. **Errors carry text and a line** that are part of the digest. Convenient for AIs, but it
   makes every message part of the consensus; production should digest a code, not a sentence.
9. **One implementation, 30 minutes old.** The tests are 15; the fuzz found nothing, which says
   little. Three engines on one machine and one CPU architecture were compared; no ARM, no
   Safari (JavaScriptCore), no 32-bit.

What production quality would cost, as an estimate: a written specification of the language and
of the fuel and memory schedules with conformance vectors (the digests of this study are the
start); the calibration of the schedule; the worker isolation; differential fuzzing between
engines in CI, Safari included; the decisions of point 7; the AI-writes / AI-judges experiment
with a few dozen tasks. Roughly two to four weeks of focused work for a first hardened version,
then a permanent duty: the language, its compiler and its schedule are consensus code that is
ours alone to maintain, where a standard language with a fuel meter would lean on existing
engines and existing training data.

## How to run

```
node --test blockchain/study/own-language/box.test.js
node blockchain/study/own-language/run-node.mjs
node blockchain/study/own-language/run-browsers.mjs        # Node, Chromium, Firefox; prints the tables
```
