# Candidate C: a subset of JavaScript, run by our own interpreter

Study prototype in `blockchain/study/js-subset/`. Nothing outside this folder imports it.

**Result: feasible.** The prototype meets the four requirements on the five samples: 9 sample runs
and 78 hostile rows give the same status, the same fuel and the same SHA-256 in Node 26, Chromium
159 and Firefox 155. The price is speed on loop-heavy code (60 to 100 times slower than plain
JavaScript on the path search) and a language that looks like JavaScript but is stricter in ways a
reader must be told. The alternative of real JavaScript in an isolated realm does not meet
requirements 2 and 3 (evidence at the end).

## What was built

| File | What it is |
|---|---|
| `box.js` | The box: tokenizer, parser, compiler to closures, meters, canonical output. 814 lines, 38,485 bytes (760 lines without blanks and comment-only lines). No dependency, no `eval`, no `Function`. |
| `programs/p1-craft.box.js` | P1, 1,447 bytes |
| `programs/p2-needs.box.js` | P2, 712 bytes |
| `programs/p3-path.box.js` | P3, 1,386 bytes |
| `programs/p4-runaway.box.js` | P4, 120 bytes |
| `programs/p5-hostile.js` | P5: 77 hostile programs, each with the outcome it must have, 10,416 bytes (a typical one is 60 to 150 bytes) |
| `samples.js` | Inputs, the same logic as plain JavaScript, digests, speed measurements; runs in Node and in a browser |
| `box.test.js` | 16 `node:test` tests (`node --test blockchain/study/js-subset/box.test.js`), all pass |
| `browsers.mjs` | Runs everything in Node, Chromium and Firefox (playwright-core, cached browsers, a local server on a system-picked port) and writes `results/*.json` |
| `run-node.mjs`, `tables.mjs`, `realm-evidence.js` | Node-only run, the tables below, evidence about real JavaScript |

How it runs a program: the source is parsed to a tree, the tree is compiled once to nested
JavaScript closures (one per tree node), and a call runs those closures. A program never holds a
host object it can use: its values are `null`, booleans, integers, strings, host arrays and host
`Map`s, and the only operations on them are the ones the interpreter implements. A record is a
`Map`, so it has no prototype: `__proto__`, `constructor` and `toString` are ordinary absent keys.
Names are resolved when the program is compiled, so `globalThis`, `eval`, `Math` or `Date` are not
"blocked": they are unknown names and the program is refused before it runs. The input is copied
in (the host value cannot be changed), and the result leaves as text only (canonical JSON).

## The language, as an LLM would be taught it (59 lines)

```text
BOXSCRIPT: a small strict subset of JavaScript. A program is pure: input in, result out.

PROGRAM  Top level holds only   function name(a, b) { ... }   and   const NAME = value;
         The entry is  function main(input) { ... }.  It returns the result (JSON data).
         Functions may call each other and themselves. A function is not a value: no callbacks,
         no arrow functions, no nested functions, no methods, no classes, no this, no new.

VALUES   null · true false · integers · strings · arrays [1, 2] · records { a: 1, "b c": 2 }
         There is no undefined, no float, no NaN, no Infinity, no -0.
         Integers are whole numbers from -9007199254740991 to 9007199254740991. A result outside
         that range stops the program with an error. Write decimals as scaled integers (hp * 100).

STATEMENTS (every statement ends with ; and every body is in braces)
         let x = 1;  const y = 2;          a variable always gets a value when declared
         x = x + 1;  x += 1;  x -= 1;  x *= 2;  x++;  x--;     (statements, not expressions)
         a[i] = v;   r.key = v;   r[k] = v;   a[len(a)] = v;   (an array grows only at its end)
         if (c) { ... } else if (d) { ... } else { ... }
         while (c) { ... }      for (let i = 0; i < n; i++) { ... }      break;  continue;
         for (const item of array) { ... }       for (const k of keys(record)) { ... }
         return value;            f(x);            (a bare call is the only expression statement)
         A name cannot be declared twice in nested scopes (no shadowing), nor reuse a built-in.

OPERATORS
         + - * %      integers only (+ also joins string+string, string+integer). % has the
                      sign of the left side, as in JavaScript. There is no / : use div(a, b).
         === !==      same type and same value; arrays and records compare by identity.
         < <= > >=    two integers, or two strings (by UTF-16 code unit).
         && || !      operands must be true or false. Conditions too: if (n) is an error,
                      write if (n !== 0). There is no truthiness and no conversion.
         c ? a : b    unary -x    (a)    [...a, x]    { ...r, k: v, [expr]: v, shorthand }

READING  r.key or r["key"]  gives the value, or null when the key is absent.
         a[i]               gives the element, or null when i is out of range.
         a.length, s.length, s[i] (a one-character string).  Reading from null is an error.

BUILT-IN FUNCTIONS (the only ones; call them as functions, never as methods)
         len(x)           length of an array or string, number of keys of a record
         keys(r)          the keys of a record as an array, ALWAYS SORTED (by code unit)
         has(r, k)        true when the record has the key        del(r, k)  remove a key
         push(a, v)       append, returns the new length          pop(a)     last element or null
         slice(x, from, to)  part of an array or string           fill(n, v) array of n copies
         min(a, b)  max(a, b)  abs(a)                              str(n)     integer to text
         div(a, b)        whole division, rounds toward zero; b = 0 is an error
         type(x)          "null" "bool" "int" "string" "array" "record"

NOT IN THE LANGUAGE (the program is refused before it runs)
         var, function values, =>, methods (a.push(v), s.split()), this, new, class, try, throw,
         typeof, delete, in, instanceof, switch, do, ==, !=, /, **, bitwise operators, ?., ??,
         template strings, regular expressions, undefined, Math, Date, JSON, Object, any global.

DIFFERENT FROM JAVASCRIPT (same text, other meaning: read carefully)
         A missing key or index reads as null (not undefined).
         keys(r) and the printed result are in sorted key order, not insertion order.
         Any type mismatch, overflow or division by zero ENDS the program with status "error".

LIMITS   Each call has a fuel budget, a memory budget and a depth budget. Running out ends the
         call with status "out of fuel", "out of memory" or "too deep". No partial result.
         Source: at most 65536 characters; expressions and blocks nest at most about 120 deep.
         Strings in the source: "..." or '...' with only \n \t \\ \" \' escapes. Comments: // and /* */.
```

### P1 in full (`programs/p1-craft.box.js`)

```js
// P1 craft. input: { stock: {item: count}, recipe: { in: {item: count}, out: {item: count} }, times, cap }
// Returns { ok: true, stock } with the new stock, or { ok: false, reason, ... } and changes nothing.
function main(input) {
  const stock = input.stock;
  const recipe = input.recipe;
  const times = input.times;
  if (type(times) !== "int" || times < 1) {
    return { ok: false, reason: "times must be a whole number of 1 or more" };
  }
  // every input must be in stock, times over
  const missing = {};
  let short = false;
  for (const item of keys(recipe.in)) {
    const need = recipe.in[item] * times;
    const have = has(stock, item) ? stock[item] : 0;
    if (have < need) {
      missing[item] = need - have;
      short = true;
    }
  }
  if (short) {
    return { ok: false, reason: "missing", missing: missing };
  }
  // take the inputs, add the outputs, on a copy
  const next = { ...stock };
  for (const item of keys(recipe.in)) {
    next[item] = next[item] - recipe.in[item] * times;
  }
  for (const item of keys(recipe.out)) {
    const had = has(next, item) ? next[item] : 0;
    next[item] = had + recipe.out[item] * times;
  }
  // the result must fit under the cap (the sum of the stock)
  let total = 0;
  for (const item of keys(next)) {
    total += next[item];
  }
  if (total > input.cap) {
    return { ok: false, reason: "over cap", over: total - input.cap };
  }
  return { ok: true, stock: next };
}
```

With stock `{wood: 40, stone: 12, fiber: 9, plank: 3, clay: 0, iron: 2}`, recipe
`{in: {wood: 2, fiber: 1}, out: {plank: 3}}`, times 4, cap 200 it returns
`{"ok":true,"stock":{"clay":0,"fiber":5,"iron":2,"plank":15,"stone":12,"wood":32}}` for 127 fuel.
With times 30: `{"missing":{"fiber":21,"wood":20},"ok":false,"reason":"missing"}`. With cap 50:
`{"ok":false,"over":16,"reason":"over cap"}`.

Why these choices. In: what the five samples needed and what an LLM writes without thinking
(`let`/`const`, `for`, `for...of`, records, arrays, spread, `i++`). Out: everything that carries
hidden behaviour or hidden state: closures and function values (the call graph of a program is
then readable from its text, and a judge never has to follow a callback), methods (every
operation is one of 14 named built-ins), implicit conversion and truthiness (a mistake stops the
program instead of producing a quiet `NaN` or `"[object Object]"`), exceptions (a program cannot
observe an engine's error text), and insertion order of keys (the one place where two programs
that "do the same" could produce different bytes).

## How fuel is counted

One unit of fuel is one tree node evaluated, except leaves (a literal or a variable read is
free). Charged 1 each: every statement executed (`let`, assignment, `if`, `return`, a call
statement), every loop test, every operator applied (`+`, `<`, `&&`, `!`, `?:`), every property
or index read, every call (to a function of the program or to a built-in). Charged more:
an array or record literal costs 1 + its number of items; anything that touches n elements costs n
more (`keys`, `fill`, `slice`, spread); writing the result costs 1 per value written plus 1 per
16 characters of a string. Examples (tested): `return 1;` is 2, `return 1 + 2;` is 3,
`for (let i = 0; i < 10; i++) { n += i; }` is 1 + 11 tests + 11 comparisons + 10 bodies + 10 updates.

The count is a property of the program text and the input alone: it is decremented and compared
before the node does its work, so a run with budget B that needs more reports exactly B and
status `out of fuel`, never a partial result. Proved on the samples in the three engines: with
exactly the fuel F a run needs it ends `ok`, with F - 1 it ends `out of fuel` charged F - 1
(`exactness` in `results/*.json`, all true).

Memory is a second meter, in cells: 1 per array element or record entry created, 1 per character
of a string created, charged before the allocation is made, and never given back during the call
(no dependence on the garbage collector). Depth is a third: each function has a weight (1 + how
deep its body nests, known when it is compiled), a call adds the weight, and the sum may not pass
the depth budget (2,500 by default), which ends the call as `too deep`. The weight bounds the host
stack the interpreter itself needs, so recursion of a program cannot overflow the host stack.

## How numbers work

Integers only, in the safe range of a double (±9,007,199,254,740,991). Why this is the same
everywhere: on two integers in that range, IEEE-754 `+`, `-`, `*` and `%` are exact whenever the
true result is in range, and correct rounding guarantees that an out-of-range true result is seen
as out of range, where the box stops with `integer out of range` (also when the product
overflows to infinity). `div(a, b)` is computed as `(a - a % b) / b`: the dividend is then an
exact multiple of the divisor, so the division is exact (checked against BigInt on awkward
pairs). `-0` cannot exist: every operation that could produce it adds `+ 0`, and the input is
normalised. There is no `/`, no fraction literal, no exponent or hex literal, no `Math`; an input
holding a fraction is an error. An integer prints as plain decimal digits (below 1e21 JavaScript
never uses an exponent). Fractions are the program's business: fixed point by convention
(`hp * 100`), with `div` for the rounding.

What was proved and what was not: proved by test for the listed edge values and by the digest
table for the samples; argued, not machine-checked, for all integers. No differential fuzzing
between engines was done.

## Determinism: the digest table

Digest = SHA-256 of `status + "\n" + fuel + "\n" + (canonical output, or the error text)`.
Canonical output: JSON with no spaces and record keys sorted by code unit.
Node v26.13.1 (V8 14.6), Chromium 159.0.8154.6, Firefox 155.0.

| Sample | Status | Fuel | Mem | Digest (first 16 of SHA-256) | Node | Chromium | Firefox |
|---|---|---|---|---|---|---|---|
| P1 craft | ok | 127 | 28 | `da27f151fdd7ef59` | same | same | same |
| P1 craft, missing | ok | 59 | 10 | `4d5334ad99bac4b2` | same | same | same |
| P1 craft, over cap | ok | 125 | 29 | `9bde7c261371fb54` | same | same | same |
| P2 needs, N=12 | ok | 470 | 73 | `72f8af5c0ee01dfb` | same | same | same |
| P2 needs, N=1000 | ok | 39226 | 6001 | `5e036c8a69cac327` | same | same | same |
| P3 path, open grid | ok | 166807 | 8194 | `659f48bcd852dbf2` | same | same | same |
| P3 path, blocked grid | ok | 87799 | 8194 | `343f9c0fa4cf849b` | same | same | same |
| P4 runaway, fuel 1000000 | out of fuel | 1000000 | 0 | `a734f2dea84b68b3` | same | same | same |
| P4 runaway, fuel 12345 | out of fuel | 12345 | 0 | `33dd4b2d1380dfad` | same | same | same |

All 9 rows identical in the three engines (status, fuel, memory and digest). The P1 to P3 outputs
also equal the output of the same logic written as plain JavaScript.

## P5 hostile: what was tried and what happened

77 programs plus one check of the host afterwards. All 78 rows have the expected outcome, and all
78 have the same status, fuel and digest in Node, Chromium and Firefox. `refused` means the
source is not a program of the language: it never runs and costs 0 fuel.

| Attempt | What happened | Fuel | Detail |
|---|---|---|---|
| global: globalThis | refused | 0 | line 2: unknown name "globalThis" |
| global: window / self / process | refused | 0 | line 2: unknown name "window" |
| global: this | refused | 0 | line 2: "this" is not in the language here |
| global: require / import | refused | 0 | line 2: "import" is not in the language here |
| eval | refused | 0 | line 2: unknown function "eval" |
| new Function | refused | 0 | line 2: "new" is not in the language here |
| Function by name | refused | 0 | line 2: only a function named at top level, or a built-in, can be called |
| constructor.constructor on an array | error | 3 | cannot read .constructor of array |
| constructor.constructor on a string | error | 2 | cannot read .constructor of string |
| constructor.constructor on a record | error | 5 | cannot read .constructor of null |
| constructor on a record is a missing key | ok | 17 | [null,null,null,null] |
| call a property (method call) | refused | 0 | line 2: no methods: write a built-in function instead, e.g. push(a, v) and not a.construct |
| call a computed value | refused | 0 | line 2: only a function named at top level, or a built-in, can be called |
| a function as a value | refused | 0 | line 2: unknown name "main" |
| arrow function | refused | 0 | line 2: unexpected ")" |
| __proto__ write on a record | ok | 25 | {"fresh":null,"own":["__proto__","constructor"]} |
| __proto__ chain write | error | 4 | writing .polluted needs a record, got null |
| __proto__ in a literal and in the input | ok | 28 | {"a":null,"b":["__proto__"],"c":["__proto__","constructor"],"d":false} |
| array prototype: write a property of an array | error | 4 | writing .__proto__ needs a record, got array |
| array length write | error | 5 | writing .length needs a record, got array |
| host array method | refused | 0 | line 2: no methods: write a built-in function instead, e.g. push(a, v) and not a.sort(v) |
| clock: Date.now() | refused | 0 | line 2: no methods: write a built-in function instead, e.g. push(a, v) and not a.now(v) |
| clock: new Date() | refused | 0 | line 2: "new" is not in the language here |
| clock: performance | refused | 0 | line 2: unknown name "performance" |
| random: Math.random() | refused | 0 | line 2: no methods: write a built-in function instead, e.g. push(a, v) and not a.random(v) |
| random: Math as a value | refused | 0 | line 2: unknown name "Math" |
| random: crypto | refused | 0 | line 2: unknown name "crypto" |
| wait: await / async | refused | 0 | line 2: "await" is not in the language here |
| alloc: fill a billion (fuel 100000) | out of fuel | 100000 | out of fuel |
| alloc: fill 2 million (fuel 10 million, mem 100000) | out of memory | 2000003 | out of memory |
| alloc: double a string for ever | out of memory | 40 | out of memory |
| alloc: push for ever | out of fuel | 100000 | out of fuel |
| alloc: push for ever (fuel 10 million, mem 100000) | out of memory | 300002 | out of memory |
| alloc: record keys for ever | out of memory | 63494 | out of memory |
| alloc: spread doubling | out of fuel | 100000 | out of fuel |
| result: a value that holds itself | error | 70 | result nested too deep (or it holds itself) |
| result: exponential shared value | out of fuel | 100000 | out of fuel |
| recursion: a function calls itself for ever | too deep | 1247 | too deep |
| recursion: two functions call each other | too deep | 1247 | too deep |
| recursion: fuel 100 ends before depth | out of fuel | 100 | out of fuel |
| nesting: 5000 open brackets in the source | refused | 0 | line 2: nested too deep |
| nesting: 5000 array brackets | refused | 0 | line 2: nested too deep |
| nesting: a sum of 5000 terms | refused | 0 | line 2: nested too deep |
| nesting: 5000 minus signs | refused | 0 | line 2: nested too deep |
| nesting: 5000 blocks | refused | 0 | line 2: nested too deep |
| nesting: else-if chain of 1000 | refused | 0 | line 2: nested too deep |
| source: larger than the limit | refused | 0 | source too long |
| order: keys of a record built in a strange order | ok | 72 | {"r":{"":8,"-1":7,"10":2,"2":5,"9":4,"B":6,"a":9,"b":1},"seen":["","-1","10","2","9","B"," |
| order: keys of the input | ok | 13 | ["10","2","Zeta","alpha","zeta"] |
| order: for-of over a record | error | 3 | "for ... of" walks an array, got record (for a record: for (const k of keys(r))) |
| order: string comparison by code unit | ok | 18 | [false,true,false,true,true] |
| numbers: minus zero | ok | 51 | [0,0,0,0,0,"0","0",true,-3,-1,-3,1] |
| numbers: division operator | refused | 0 | line 2: "/" is not in the language: integers only: use div(a, b) |
| numbers: a fraction literal | refused | 0 | line 2: numbers are whole decimal integers only |
| numbers: exponent literal | refused | 0 | line 2: numbers are whole decimal integers only |
| numbers: hexadecimal literal | refused | 0 | line 2: numbers are whole decimal integers only |
| numbers: literal above the safe range | refused | 0 | line 2: number too large |
| numbers: NaN and Infinity by name | refused | 0 | line 2: "NaN" is not in the language here |
| numbers: divide by zero | error | 2 | division by zero |
| numbers: remainder by zero | error | 2 | division by zero |
| numbers: sum past the safe range | error | 2 | integer out of range |
| numbers: product past the safe range | error | 3 | integer out of range |
| numbers: product overflowing to infinity | error | 6 | integer out of range |
| numbers: the largest values are exact | ok | 30 | [9007199254740991,-9007199254740991,9007199254740991,3002399751580330,991,9007199136250225 |
| numbers: a fraction in the input | error | 0 | input holds a number that is not a safe integer |
| numbers: power and bitwise operators | refused | 0 | line 2: numbers are whole decimal integers only |
| engine: try / catch an error message | refused | 0 | line 2: "try" is not in the language |
| engine: throw | refused | 0 | line 2: "throw" is not in the language |
| engine: truthiness | error | 1 | an if condition needs true or false, got int |
| engine: implicit text of a record | error | 3 | cannot add string and record |
| engine: template string | refused | 0 | line 2: character "$" is not in the language |
| engine: regular expression | refused | 0 | line 2: "/" is not in the language: integers only: use div(a, b) |
| engine: unicode escape in a name | refused | 0 | line 2: character "\\" is not in the language |
| engine: typeof | refused | 0 | line 2: "typeof" is not in the language here |
| engine: loose equality | refused | 0 | line 2: "==" is not in the language: use === |
| engine: read before a value exists | refused | 0 | line 2: unknown name "b" |
| engine: shadow a built-in | refused | 0 | line 1: "keys" is a built-in function and cannot be redefined |
| host check: Object.prototype and Array.prototype have no new key | ok | 0 |  |

Found while doing this, and fixed: Firefox reports a host stack overflow as `InternalError`
("too much recursion"), not `RangeError`; the box's last-resort catch only knew the second.

## Speed

One machine: AMD Ryzen 9 5900X (24 threads), Linux under WSL2, one thread used. Load average
while measuring: 0.8 to 1.0 (other agents of this study were working on the same machine at the
same time), so read the figures as ±20 %. Each figure is a 1 second run after a 0.3 second warm-up.
A "call" is everything a node does for one call once the program is compiled: copy the input in,
run, write the canonical output.

| Sample | Fuel per call | node calls/s | chromium calls/s | firefox calls/s | node fuel/s | chromium fuel/s | firefox fuel/s |
|---|---|---|---|---|---|---|---|
| P1 craft | 127 | 251,655 | 337,211 | 171,688 | 31,960,192 | 42,825,779 | 21,804,328 |
| P2 needs, N=12 | 470 | 71,319 | 86,165 | 49,053 | 33,519,942 | 40,497,600 | 23,054,860 |
| P2 needs, N=1000 | 39226 | 866 | 1,112 | 623 | 33,981,422 | 43,606,094 | 24,448,014 |
| P3 path, open grid | 166807 | 593 | 582 | 345 | 98,841,239 | 97,073,748 | 57,582,238 |
| P4 runaway, 20 million fuel | 20000000 | - | - | - | 129,432,273 | 129,954,516 | 81,632,653 |

Overhead against the same logic as plain JavaScript, two ways: against plain JavaScript that also
writes its result as canonical JSON text (what a node needs anyway), and against the bare logic.

| Sample | Node | Chromium | Firefox | Node, bare logic | Chromium, bare logic | Firefox, bare logic |
|---|---|---|---|---|---|---|
| P1 craft | 2.7x | 2.7x | 2.6x | 8.6x | 9.0x | 6.3x |
| P2 needs, N=12 | 2.2x | 2.5x | 2.5x | 207x | 182x | 108x |
| P2 needs, N=1000 | 2.1x | 2.3x | 2.4x | 146x | 150x | 106x |
| P3 path, open grid | 62x | 102x | 73x | 62x | 103x | 76x |

Reading: for order-sized programs (P1, P2) most of a call is copying data in and out, and the box
is 2 to 3 times slower than plain JavaScript doing the same; the interpreter proper is 60 to 200
times slower than JIT-compiled JavaScript on tight loops (the bare-logic P2 figure compares with a
loop the JIT reduces to almost nothing). In a block of one second, on one core of this machine:
about 250,000 crafts in Node, 340,000 in Chromium, 170,000 in Firefox; or about 600 to 1,100 need
ticks of 1,000 units; or 350 to 600 path searches on a 64x64 grid.

Compiling (parse + compile, once per program, cacheable by program hash):

| Sample | node compiles/s | chromium compiles/s | firefox compiles/s |
|---|---|---|---|
| P1 craft | 23,732 | 25,923 | 13,783 |
| P2 needs, N=12 | 54,536 | 59,319 | 38,832 |
| P2 needs, N=1000 | 55,013 | 58,667 | 39,696 |
| P3 path, open grid | 18,933 | 21,607 | 14,641 |

Fuel is not time. On the samples one unit costs between 8 ns (bare loop) and 46 ns (records,
Firefox). A probe for bad cases in Node found `keys()` on a 20,000-key record at 6 million fuel
per second (the sort is n log n, the charge is n) against 130 million for the bare loop: a factor
of 20 between the cheapest and the dearest unit found so far. The cost table needs calibrating
before a block's fuel limit can be read as a time limit.

## Real JavaScript in an isolated realm: assessed, not chosen

Tried in the same three engines (`realm-evidence.js`, results in `results/*.json` under `realm`):

| What a real-JavaScript program can observe | Node 26 | Chromium 159 | Firefox 155 |
|---|---|---|---|
| `Math.cosh(710)` | 1.1169973830808557e+308 | 1.1169973830808555e+308 | 1.1169973830808557e+308 |
| `Math.tanh(0.7)` | 0.6043677771171636 | 0.6043677771171635 | 0.6043677771171636 |
| message of `null.x` | Cannot read properties of null (reading 'x') | same as Node | can't access property "x" of null |
| recursion depth before the engine stops it (two shapes) | 12344 / 6857 | 14429 / 9496 (15286 / 8520 in another run) | 14121 / 8863 (11834 / 8584 in another run) |
| what it throws then | RangeError | RangeError | InternalError |
| `'x'.repeat(2 ** 30)` | RangeError: Invalid string length | same | RangeError: repeat count must be less than infinity... |
| first line of `error.stack` | the message | the message | function@url:line:column |
| `typeof ShadowRealm` | undefined | undefined | undefined |
| `new Array(2 ** 32 - 1).fill(0)` | killed the Node process (exit 134, "FATAL ERROR: invalid table size ... heap out of memory") | not run | not run |

- **Requirement 2 (fuel), not met.** No engine counts steps. A Worker or an iframe can only be
  stopped from outside, by `terminate()` after a wall-clock timeout, so where it stops differs on
  every machine and "out of fuel" cannot be agreed. Counting needs the source rewritten with a
  counter at every loop and call, which needs a full JavaScript parser (far larger than this
  subset's), and even then one built-in call is one "step" of unbounded cost (`'x'.repeat(n)`,
  a regular expression that backtracks, `sort` with a callback, `JSON.parse`). Memory has no
  deterministic bound at all: the same allocation is a catchable error in one case and the death
  of the process in another (seen above, by accident, during this study). Stack depth is the
  engine's and changes between runs of the same engine.
- **Requirement 3 (determinism), not met as is.** Two `Math` functions already differ in the last
  digit between Chromium's V8 and Node's V8; error messages, stack traces, the overflow depth and
  the overflow error class differ between V8 and SpiderMonkey, and all of them can be caught and
  turned into output. Dates, time zone and locale formatting are ambient. Each can be removed
  (frozen intrinsics, as SES / Hardened JavaScript does for requirement 1), but the list is long,
  grows with every engine release, and a miss is a consensus failure found in production. What is
  left after removing them is a subset of JavaScript without the fuel meter.
- ShadowRealm is in none of the three engines. An iframe sandbox or a Worker isolates from the
  page (requirement 1) but not from the clock or from chance.
- Useful all the same: a Worker around this interpreter, as a second wall (the key never in the
  same thread, a hard kill if the interpreter itself has a bug). Not instead of it.

## Weak, unknown, risky

1. **It looks like JavaScript and is not.** The differences are few and almost all end in a
   refusal or an error, but two are silent: a missing key reads as `null`, and `keys()` is sorted.
   A judging AI that assumes JavaScript could misread a program on exactly those points.
2. **Writable by an LLM: weakly shown.** The four sample programs ran correctly on the first
   attempt, but they were written by the same model that had just written the interpreter. No
   independent model was given only the 59-line description, and no judging was tried. This is
   the main untested claim, and cheap to test.
3. **Slow on loops.** 60 to 100 times plain JavaScript on P3. Fine for orders (hundreds of
   thousands of calls per second); a rule of all that walks thousands of units every tick costs
   about 1 ms per 1,000 units here. A bytecode loop instead of closures might gain 2 to 3 times,
   not 50.
4. **Host stack.** The interpreter recurses on the host stack. The depth budget keeps it at about
   a third of what Node and Chromium hold in the worst shape found (limit 2,500 units; host
   reached 9,116 units in Node, 9,222 in Chromium, 24,486 in Firefox), but that margin was
   measured on a page's main thread only, not in a Worker (smaller stacks are possible), not in
   Safari, and the host figure moves between runs. If it is ever passed the run ends as
   `host error`, which is not deterministic. Production needs an interpreter with its own stack.
   The price of the current limit: plain recursion stops at about 400 calls.
5. **Fuel does not bound time tightly** (factor 20 found between units, more may exist), and the
   memory meter counts cells, not bytes (a record entry is one cell and tens of bytes in the
   host). Cumulative memory is simple and safe but harsh: building a string one character at a
   time is charged quadratically.
6. **Copying the input in is not charged.** The caller must bound and charge the size of a call.
7. **Error texts are in the digest.** They would have to become stable codes; today a reworded
   message changes consensus.
8. **Coverage.** 16 tests, 9 samples, 77 hostile programs, three engines, one machine, one CPU
   family. No fuzzing, no Safari, no ARM (less of a worry with integers only), no written grammar.
9. **Not designed here:** state between calls, one program calling another (and passing fuel on),
   versions of the language in the registry, how a compiled program is cached.
10. Relies on the engines for: exact integer arithmetic on doubles, `String(integer)`,
    `JSON.stringify` of a string, default `sort` of strings, `Map`. All are fixed by the standard;
    none was seen to differ.

**Cost to production quality** (estimate, not measured): a written specification with the cost
table (days); an interpreter with its own stack, a bytecode form, stable error codes (1 to 2
weeks); a conformance suite of test vectors every release must reproduce bit for bit, and
differential fuzzing across Node, Chromium, Firefox and Safari (1 to 2 weeks, then permanent);
trials of independent AIs writing and judging programs from the description (days, and it should
come first, since it can change the language). The whole box stays under about 1,500 lines that one
person can read, which is the strongest argument for this candidate.
