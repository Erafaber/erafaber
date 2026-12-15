# Study of the box, candidate B: WebAssembly with a fuel meter

Prototype and measurements, 2026-12-15. Study material: nothing outside `blockchain/study/wasm/`
imports it. **Result: feasible.** All four requirements are met by the prototype for the five
samples, with identical digests in Node, Chromium and Firefox. The weak points are the cost of
passing data in and out (it dominates small calls) and the price list of fuel, not isolation or
determinism.

## What was built

| file | what | lines | bytes |
|---|---|---:|---:|
| `box.js` | the whole box: built-in library (101 lines, 2390 bytes, written in the language itself), lexer, parser, compiler to WebAssembly binary, host side (input in, run, output out) | 621 | 25772 |
| `programs.js` | the five samples, their inputs, the same logic in plain JavaScript | 222 | 9243 |
| `bench.js` | digests and timings; the same file runs in Node and in a page | 83 | 3252 |
| `run.mjs` | runs `bench.js` in Node, Chromium and Firefox (cached playwright browsers, a local port chosen by the OS) and prints the tables below | 71 | 4407 |
| `box.test.js` | 11 `node:test` tests (`node --test blockchain/study/wasm/box.test.js`) | 96 | 4856 |
| `LANGUAGE.md` | the language as an AI is taught it | 60 | 3096 |

**What an AI writes and what the judging AI reads** is source text in a small language with the
look of JavaScript (below). The registry would keep that source, never a WebAssembly binary. Every
node compiles the source with the same compiler (`compile(src)`, 0.2 to 0.4 ms for P1), and it is
the compiler that puts in the fuel counters, the depth counter and the type checks. So there is
no step "validate and instrument an untrusted binary", and the judge never reads wasm.

Sizes of the samples:

| sample | source bytes | compiled module bytes (2748 of them are the built-in library) |
|---|---:|---:|
| P1 craft | 1393 | 4260 |
| P2 needs tick | 562 | 3232 |
| P3 path cost | 998 | 3942 |
| P4 runaway | 92 | 2837 |
| P5 hostile | 21 programs, 2932 bytes in all (about 2 kB of it is one generated program) | - |

## How the four requirements are met

**1. Isolation.** The module has an empty import list (tested with `WebAssembly.Module.imports`)
and is instantiated with `{}`. It exports its memory, five counters and `main`. A program
therefore reaches its own 16 MiB of linear memory and nothing else: there is no instruction in
WebAssembly to name a host object, a clock or a source of chance. Isolation does not depend on
the compiler being right: a wrong compiler could give a wrong result, not a way out. On the host
side, input is copied in by the box (only safe integers, strings, lists and plain records are
accepted, anything else is refused before the program runs) and the output is read back as text
by the box, never turned into host objects by the program.

**2. Fuel and memory.** One unit of fuel is **one node of the syntax tree evaluated** (a literal,
a variable read, an operator, a call, an index, a statement), in the program or in the built-in
library, which is written in the same language and metered by the same rule. The compiler cuts
each function into straight segments (function entry, each turn of a loop, each branch of an
`if`, what follows an `if` or a loop) and charges the whole segment before running it:
`fuel -= n; if (fuel < 0) stop`. Three things are charged apart: 1 unit per value of the input
copied in, 1 unit per value of the output read out, 1 unit per 64 bytes allocated. A small loop
`while (i < n) { s = s + i % 7; i = i + 1; }` costs exactly 13 units a turn (tested). A run that
needs F units passes with F and stops with F - 1 (tested on P1, P2, P3). Out of fuel is the
result `{ok: false, err: "out of fuel", fuel: <the budget>}`. Memory: the linear memory is fixed
(256 pages, initial = maximum, so `memory.grow` is never called and cannot fail differently on
two machines); the allocator of the built-in library stops with `out of memory` at a limit given
per run, exact to the byte (tested). Nested calls stop at 200 with `too deep`.

**3. Determinism, and how numbers work.** Integers only: 63-bit signed, wrapping (one bit of the
64-bit word is the tag that tells an integer from a reference). `/` truncates, `%` takes the
sign of the left side, division by zero is the result `divide by zero`. **No float exists**: the
compiler has no float instruction in its tables and the lexer has no float literal, so NaN bit
patterns, -0 and float formatting cannot arise. Output is canonical text written by the box:
integers in decimal (from BigInt above 2^53, so no `1e21`), strings with `JSON.stringify`,
record keys sorted by code unit. What the engines are known to differ in, and what was done:

- NaN payloads: no float instruction is emitted.
- Memory growth: never grows; the limit is checked by the box's own allocator before use.
- Stack exhaustion: the engine's own limit is never reached, because a counter in the module
  stops at 200 nested calls first. Tested in the three engines with the largest frames the
  compiler accepts (8 parameters, about 100 variables): `too deep`, same fuel.
- Traps: every trap a program can cause (bounds, type, division) is checked by generated code
  that sets a status code before `unreachable`, so the box never reads an engine's message.
- Key order: records are lists of pairs in memory; input keys are sorted by the box, the
  program's own keys keep insertion order; nothing uses a host object's order.
- Strings are numbers inside the box (program literals first, then input strings in canonical
  order of the input), compared by identity only, so no collation or Unicode table is involved.

**4. Readable and writable by an AI.** See "The language" below. One data point only: the five
samples were written by an AI (the author of this study) from the description, and each compiled
and matched the plain JavaScript version at the first run. No second AI was asked to judge them;
that test is not done.

## Measurements

machine: AMD Ryzen 9 5900X 12-Core Processor, 24 logical CPUs; load average before 1.49 0.70 0.36, after 1.73 0.84 0.43; 600 ms per measurement. Other study agents were running on the same machine at the time, so take the figures
as within about 20%. One thread, a box instance reused from call to call (wiped between calls).
"Plain JS" is the same logic in `programs.js` on ordinary objects; "with text" adds
`JSON.stringify` of its result, since the box returns text.

| measure | Node v26.13.1 | Chromium 153.0.8010.12 | Firefox 155.0 |
|---|---:|---:|---:|
| P1 craft: box calls/s | 268 k | 346 k | 162 k |
| P1 craft: plain JS calls/s (objects out) | 3.1 M | 2.4 M | 1.7 M |
| P1 craft: plain JS + JSON.stringify calls/s | 2.0 M | 1.9 M | 822 k |
| P1 craft: box slower than plain JS by | 11.6x (7.5x with text) | 7.0x (5.6x with text) | 10.7x (5.1x with text) |
| P1 craft: fuel per call | 7704 | 7704 | 7704 |
| P1 craft: fuel units/s | 2067.7 M | 2663.8 M | 1247.5 M |
| P2 needs N=12: box calls/s | 68 k | 107 k | 57 k |
| P2 needs N=12: plain JS calls/s (objects out) | 5.0 M | 3.3 M | 4.0 M |
| P2 needs N=12: plain JS + JSON.stringify calls/s | 937 k | 893 k | 454 k |
| P2 needs N=12: box slower than plain JS by | 73.1x (13.8x with text) | 30.8x (8.4x with text) | 69.9x (7.9x with text) |
| P2 needs N=12: fuel per call | 15298 | 15298 | 15298 |
| P2 needs N=12: fuel units/s | 1038.4 M | 1631.4 M | 877.3 M |
| P2 needs N=1000: box calls/s | 976 | 1441 | 777 |
| P2 needs N=1000: plain JS calls/s (objects out) | 55 k | 77 k | 55 k |
| P2 needs N=1000: plain JS + JSON.stringify calls/s | 11 k | 11 k | 5692 |
| P2 needs N=1000: box slower than plain JS by | 56.4x (11.7x with text) | 53.3x (7.9x with text) | 71.2x (7.3x with text) |
| P2 needs N=1000: fuel per call | 1255899 | 1255899 | 1255899 |
| P2 needs N=1000: fuel units/s | 1226.3 M | 1809.4 M | 975.4 M |
| P3 path 64x64: box calls/s | 4481 | 4690 | 2350 |
| P3 path 64x64: plain JS calls/s (objects out) | 28 k | 49 k | 8015 |
| P3 path 64x64: plain JS + JSON.stringify calls/s | 28 k | 48 k | 7765 |
| P3 path 64x64: box slower than plain JS by | 6.2x (6.2x with text) | 10.4x (10.3x with text) | 3.4x (3.3x with text) |
| P3 path 64x64: fuel per call | 1865335 | 1865335 | 1865335 |
| P3 path 64x64: fuel units/s | 8358.6 M | 8748.6 M | 4383.5 M |
| P4 runaway (10 M fuel): fuel units/s | 19840.6 M | 17891.1 M | 12900.0 M |
| compile P1 source to wasm, ms | 0.31 | 0.21 | 0.36 |
| instantiate P1, ms | 0.75 | 0.29 | 0.51 |

Where the time of a small call goes (Node, a separate run): P1 takes 4.0 us, of which copying the
input in is 2.0 us; P2 with N = 12 takes 14.3 us, of which copying in and reading out the same
data without any program is 12.5 us. **The program itself is the small part; the boundary is the
cost.** Inside the box a tight loop runs as fast as the same loop in plain JavaScript (100 million
turns: 102 ms in the box with fuel, 99 ms plain, Node), after the engine's first, slower tier
(373 ms on the first run).

Fuel per second is not one number: 0.9 to 2.7 thousand million units/s where the boundary and
record lookups dominate (P1, P2), 4 to 9 on P3, 13 to 20 on an empty loop. A block budget must be
set from the slow end, and the price of an input or output value (1 unit, but about 50 ns) is
too low by a factor of about 50 to 100: see the risks.

Calls that fit in one second of one thread, from the table: P1 162 k to 346 k; P2 (N = 12) 57 k
to 107 k; P2 (N = 1000) 780 to 1440; P3 2350 to 4700.

## Digests

SHA-256 of `canonical output + "\n" + fuel used` (for a stopped run the output is `!` and the
name of the stop; for a program the compiler refuses, `!compile` and 0). digests identical in 3 engines (Node v26.13.1, Chromium 153.0.8010.12, Firefox 155.0): YES.

| sample | result | fuel | SHA-256 (first 16 hex) | same in all |
|---|---|---:|---|---|
| P1 craft | `{"ok":1,"stock":{"clay":0,"fiber":6,"iron":2,"plank":6,"s...` | 7704 | 2bca330b22f33486 | yes |
| P1 craft, refused | `{"missing":{"fiber":21,"wood":20},"ok":0,"reason":"missing"}` | 2200 | 659ccbf9714d1fee | yes |
| P2 needs N=12 | `[{"energy":74,"hp":51,"hunger":3,"thirst":93},{"energy":3...` | 15298 | 90af76d3079a7b55 | yes |
| P2 needs N=1000 | `[{"energy":74,"hp":51,"hunger":3,"thirst":93},{"energy":3...` | 1255899 | b9eeb12959541e66 | yes |
| P3 path 64x64 | `126` | 1865335 | 4dfa88ad53c75f3f | yes |
| P4 runaway, fuel 1000000 | `!out of fuel` | 1000000 | cb3aab407bd90598 | yes |
| P4 runaway, fuel 777777 | `!out of fuel` | 777777 | baffc540c5c58ac4 | yes |
| P2 N=1000, fuel 50000 | `!out of fuel` | 50000 | 869461faa66848e3 | yes |
| P5 global object | `!compile` | 0 | a8d8bd8f05a78472 | yes |
| P5 Function constructor | `!compile` | 0 | a8d8bd8f05a78472 | yes |
| P5 eval | `!compile` | 0 | a8d8bd8f05a78472 | yes |
| P5 constructor.constructor of a host object | `!no such key` | 77 | fe4e418b45b7677e | yes |
| P5 __proto__ pollution | `{"__proto__":{"polluted":1},"got":0}` | 523 | 8b096edc8de3d777 | yes |
| P5 clock | `!compile` | 0 | a8d8bd8f05a78472 | yes |
| P5 randomness | `!compile` | 0 | a8d8bd8f05a78472 | yes |
| P5 memory intrinsic of the built-in library | `!compile` | 0 | a8d8bd8f05a78472 | yes |
| P5 huge allocation | `!out of memory` | 24 | d6bfcda37e169643 | yes |
| P5 allocation in a loop | `!out of memory` | 254025 | a7236d11fabadec2 | yes |
| P5 deep recursion | `!too deep` | 1406 | 8fac7838bf5a8e3a | yes |
| P5 deep recursion, wide frames | `!too deep` | 82413 | c68945d8204b3a9c | yes |
| P5 record key order | `{"m":{"a":2,"b":1,"c":3},"order":["b","a","c"]}` | 902 | d0750de2ba7f452d | yes |
| P5 NaN by 0/0 | `!divide by zero` | 7 | a9f1f8f9cf76c06e | yes |
| P5 minus zero | `[0,0,0]` | 247 | cfe2d196ad08c4dd | yes |
| P5 float literal | `!compile` | 0 | a8d8bd8f05a78472 | yes |
| P5 integer overflow | `[-4611686018427387904,-2,-3,-1]` | 300 | 293d22df3c159bdc | yes |
| P5 forged reference | `!type` | 197 | eed039ba08ed73ea | yes |
| P5 string as a number | `!type` | 7 | d1d376ea2733271d | yes |
| P5 cyclic result | `!bad output` | 194 | b2ed49cb7f96faac | yes |
| P5 index out of range | `!index` | 229 | 7fd968c89b48a2bb | yes |

## P5: what was tried and what happened

Seven attempts cannot be written (the compiler refuses the program): the global object
(`globalThis`: unknown variable), the Function constructor and a clock (`Function(...)()`,
`Date.now()`: only a named function of the program can be called), `eval` and `random()`
(unknown function), the library's memory intrinsic (`__ld`: names starting with `__` are closed
to programs), a float literal (`1.5`: not in the grammar). The others run and stop or are
harmless: `inp.constructor.constructor` is a record lookup and stops with `no such key`;
`m.__proto__ = {polluted: 1}` makes an ordinary key in the box's memory, comes out as the text
`"__proto__"` and `Object.prototype` is untouched (tested); `list(1000000000)` and allocation in
a loop stop with `out of memory`; unbounded recursion stops with `too deep`, with small and with
the largest frames; record key order gives the same text and the same `keys` order; `0 / 0` stops
with `divide by zero`; `0 - 0`, `0 * -1`, `-7 / 9` are all `0`; integer overflow wraps to the same
value; `list + 8` (forging a reference) and `"wood" < 3` stop with `type`; a list that contains
itself stops with `bad output`; an index past the end stops with `index`. All 21 are in the
digest table, identical in the three engines.

## The language, as an AI would be taught it

The 60 lines of `LANGUAGE.md`:

    # The box language, as an AI is taught it

    A program is one or more functions. The box calls `main(input)` and takes what it returns.
    There is nothing else to reach: no globals, no imports, no clock, no chance, no files.

        fn name(a, b) { statements }        // up to 8 parameters; every function returns a value (0 if none)

    **Values.** Four kinds, and no others (no null, no booleans, no floats):
    - integer: whole numbers, 63 bits, signed (-4611686018427387904 .. 4611686018427387903); they wrap
    - string: only as written in the program (`"wood"`) or received in the input; a string can be
      compared with `==`/`!=`, stored, returned and used as a record key; it cannot be built or cut
    - list: `[1, 2, 3]`, `list(n)` (n zeros); `l[i]` reads, `l[i] = v` writes, `push(l, v)` appends, `len(l)`
    - record: `{ok: 1, name: "x"}`, `{}`; `r.key` or `r[k]` reads, `r.key = v` or `r[k] = v` writes
      (adds the key if new), `has(r, k)` gives 1 or 0, `keys(r)` gives a list of its keys, `len(r)`

    Lists and records are shared, not copied: `var b = a;` makes b the same list as a.

    **Statements.**

        var x = e;                 // declares x for the whole function; a name is declared once
        x = e;   l[i] = e;   r.key = e;
        if (c) { ... } else if (c) { ... } else { ... }
        while (c) { ... }          // break; and continue; work inside
        return e;
        f(a, b);                   // a call for its effect

    **Operators.** `+ - * / %` on integers (`/` cuts toward zero, `%` has the sign of the left side),
    `& |` on integers, `< <= > >=` on integers, `== !=` on anything (two lists or records are equal
    only if they are the same one), `&& || !`. A comparison gives 1 or 0. In a condition 0 is false
    and everything else is true. Comments are `// to the end of the line`.

    **What stops a program** (the caller gets the name, never a crash):
    - `out of fuel`: the budget of steps ran out
    - `out of memory`: more than the memory limit was asked for
    - `too deep`: more than 200 nested calls
    - `type`: arithmetic or `<` on something that is not an integer, indexing something that is not
      a list or record, a list index that is not an integer, a record key that is not a string
    - `index`: a list index below 0 or not below `len`
    - `no such key`: reading a record key that is not there (ask `has` first)
    - `divide by zero`
    - `bad output`: the returned value nests deeper than 32 (a list that contains itself does)

    **Input and output.** The input is built from integers, strings, lists and records; so is the
    output. The keys of an input record come in alphabetical order from `keys`; the keys of a record
    the program made come in the order they were added. In the output, keys are always sorted.

    **An example.**

        // total of a stock, and the name of its largest item
        fn main(inp) {
          var ks = keys(inp.stock);
          var total = 0; var best = ""; var most = -1; var i = 0;
          while (i < len(ks)) {
            var n = inp.stock[ks[i]];
            total = total + n;
            if (n > most) { most = n; best = ks[i]; }
            i = i + 1;
          }
          return {total: total, largest: best};
        }


## P1 in full

    // craft: make a recipe "times" times, if every input is in stock and the result fits under cap
    fn main(inp) {
      var stock = inp.stock;
      var need = inp.recipe.in;
      var make = inp.recipe.out;
      var times = inp.times;
      if (times < 1) { return {ok: 0, reason: "times"}; }

      // 1. every input must be in stock, times over
      var missing = {};
      var ks = keys(need);
      var i = 0;
      while (i < len(ks)) {
        var k = ks[i];
        var want = need[k] * times;
        var got = 0;
        if (has(stock, k)) { got = stock[k]; }
        if (got < want) { missing[k] = want - got; }
        i = i + 1;
      }
      if (len(missing) > 0) { return {ok: 0, reason: "missing", missing: missing}; }

      // 2. the new stock: a copy, inputs taken, outputs added
      var out = {};
      ks = keys(stock);
      i = 0;
      while (i < len(ks)) { out[ks[i]] = stock[ks[i]]; i = i + 1; }
      ks = keys(need);
      i = 0;
      while (i < len(ks)) { k = ks[i]; out[k] = out[k] - need[k] * times; i = i + 1; }
      ks = keys(make);
      i = 0;
      while (i < len(ks)) {
        k = ks[i];
        if (has(out, k)) { out[k] = out[k] + make[k] * times; } else { out[k] = make[k] * times; }
        i = i + 1;
      }

      // 3. the whole stock must fit under the cap
      var total = 0;
      ks = keys(out);
      i = 0;
      while (i < len(ks)) { total = total + out[ks[i]]; i = i + 1; }
      if (total > inp.cap) { return {ok: 0, reason: "cap", over: total - inp.cap}; }
      return {ok: 1, stock: out};
    }


## What is weak, unknown or risky

- **The boundary costs more than the program.** Every call copies its whole input into the box
  and reads the whole output back as text. For game orders that touch a little of a large state
  this is the wrong shape. Production needs either state that stays in the box between calls of
  one block, or a flat binary form the host does not rebuild per call. Not prototyped.
- **Fuel prices are rough.** One unit per syntax node makes fuel exact and the same everywhere,
  but units per second range over a factor of 20 between samples, and input/output values are
  underpriced about 50 to 100 times against a loop turn. The price list (per node kind, per
  value copied) must be tuned and then frozen.
- **The compiler and the built-in library are part of consensus.** Any change to either changes
  fuel counts, so their version must be pinned by a rule of all and old versions kept to re-run
  old blocks. A compiler bug is not an escape, and every node still agrees on the wrong result,
  but the judge AI read the source, not what ran.
- **Records are searched key by key.** Fine for a stock of ten items, slow (though fully charged)
  for hundreds of keys. A real version needs sorted or hashed records.
- **Strings are names only.** No concatenation, length or characters. Enough for item names and
  refusal reasons; not enough for programs that compose text.
- **One 16 MiB memory per loaded program.** Engines reserve address space per memory; a registry
  of hundreds of programs loaded at once in a tab was not measured. A pool that keeps a bounded
  number of instances is the likely answer.
- **The depth limit rests on a margin, not a proof.** 200 calls with the largest frames passed in
  the three engines from a shallow host stack. A host that calls the box from deep recursion, or
  a worker with a small stack, could hit the engine's limit first; the box reports that as a
  failure of the node (an exception), never as a result, so it cannot fork the chain silently,
  but the node cannot validate that call.
- **Not tested:** Safari; phones; a real second AI reading a program; adversarial programs
  against the compiler itself (fuzzing); very large inputs (the host side recurses up to depth 32
  only, and is charged, but was not stress-tested); integers above 2^53 arriving in the input
  (refused today: input numbers must be safe integers, output may exceed them and is text).
- **Speed before the engine's optimising tier.** The first calls of a program run several times
  slower. This changes time, never the result or the fuel.

**Cost to production quality**, as an estimate: a written specification of the language and the
price list; records with fast lookup; the boundary redesigned around state kept in the box; an
instance pool; a reference interpreter in plain JavaScript and differential fuzzing of the
compiler against it in the three engines; versioning of compiler and library. About three to
five weeks of work for the box alone, most of it in the boundary and in the fuzzing.
