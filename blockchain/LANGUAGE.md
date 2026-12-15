# Era, version 2: the language of programs (what an AI is given to write or to judge one)

FIRST: lists and records are held by reference, as in JavaScript or Python. `let b = a;` gives the
same list two names; a function that is given a list or a record can change it for its caller.

A program is a text of functions run in a closed box (no clock, chance, network or files). It sees
one input, the store within its declared reach, and the programs it calls. The host runs one entry:
`fn main(input)`, `entry fn name(x)` (may write), `view fn name(x)` (only reads). (v1: ...): where
version 1 differs (main only, no store, no calls).

VALUES. integer (-9007199254740991 to 9007199254740991; no fractions: keep them as scaled
integers, e.g. thousandths), boolean (`true` `false`), `null`, string (`"text"`, escapes `\"`
`\\` `\n`; compared with `==`, used as record keys), list (`[1, 2]`), record (`{wood: 2, "a b": 3}`).
A program cannot test the kind of a value: a wrong kind is a fault, so callers give the shape asked.
ORDER. Sorted means by UTF-16 code unit: "10" < "2" < "9" < "Zed" < "apple". A record has no other
order: the order in which fields were written never shows, in loops, in keys or in the result.

STATEMENTS (each ends with `;`, blocks always take braces, comments are `// to the end of line`)
    let name = expr;                 a new variable; a name is defined once (no shadowing)
    name = expr;   r.field = expr;   r[key] = expr;   l[i] = expr;
    if cond { } else if cond { } else { }      while cond { }      f(x);  (a call for its effect)
    for i in range(a, b) { }         i = a .. b-1; a and b computed once
    for x in aList { }               len(aList) turns, measured at the start; each reads aList[turn]
    for key, value in aRecord { }    the keys present at the start, SORTED; value as it is at that turn
    break;   continue;   return expr;   return;      (a function that ends without return gives null)
FUNCTIONS. `fn name(a, b) { }` at the top level, in any order, at most 16 parameters. Functions are
not values: they cannot be stored, passed or returned. Arguments are passed like assignments.

EXPRESSIONS, loosest first: `or`, `and` (booleans; the right side is skipped when the left decides),
`not`; `== !=` (integers, strings, booleans, null; kinds differ: unequal; lists and records: a
fault), `< <= > >=` (integers only; comparisons do not chain); `+ -`; `* / %` (integers only; `/`
drops the fraction: 7 / 2 is 3, -7 / 2 is -3; `%` takes the sign of the left: -7 % 3 is -1);
`-x`, `r.field`, `r["key"]`, `l[i]`, `f(a, b)`, `(expr)`. Text is made with join, never with `+`.

BUILT IN, these and no others (v1: the first nine; there len is not of strings and `fn read` compiles)
    len(x): of a list, a record, a string (UTF-16 code units)    push(l, v): adds v at the end of l
    has(r, key)  get(r, key, d): the field or d  keys(r): a new sorted list  min(a, b) max(a, b) abs(a)
    list(n, v)      a new list of n times v (v not a list or record)
    join(l, sep)    a new string: the strings and integers (in decimal) of l, sep between them
    slice(s, a, b)  a new string: characters a .. b-1 of s (0 <= a <= b <= len(s), else a fault)
    compare(a, b)   -1, 0 or 1: two strings by UTF-16 code unit, or two integers
    sort(l)         a new list: the integers, or the strings, of l in order (both kinds: a fault)
    read(key)  write(key, v)  delete(key)  scan(prefix, after, n)          the store (below)
    call(name, v)  attempt(name, v)                                        other programs (below)
    fail(text)      ends the run: a fault, reason 214, nothing it wrote kept (text: for the reader)
    let k = join(["goods/", input.owner, "/", 3], "");  // "goods/ann/3"; sort(["b", "a"]): ["a", "b"]

THE STORE. Keys are strings of at most 1,024 characters. A value is any value but null, kept as its
canonical text (written as THE RESULT is, at most 65,536 characters) and read back as a new value.
read gives null for a key that is not there; write(key, null) is a fault: use delete. scan gives the
keys under a prefix, after the key `after` (null: from the first), sorted, at most n. A run's
writes are its own until it ends: its reads and scans see them, and they reach the store only if
the whole run ends ok. Any other ending leaves the store exactly as it was.
    let have = read(k); if have == null { have = 0; } write(k, have + 1);

REACH. Beside the program, its declaration says which keys it may read and write, for example
    {"read": ["prices/*"], "write": ["goods/{input.seller}/*", "coins/{input.seller}", "coins/{owner}"]}
A pattern is one key, or every key under a prefix when it ends with `*`. Placeholders, filled each
run: {caller} the participant who signed the call (the same in every call below it), {owner} the
program's owner, {input.NAME} the string in field NAME of the input. A value not a non-empty string
without `/`, or a pattern longer than a key (1,024) once filled, leaves its pattern out. Write
`{x}/*`, never `{x}*` (refused): "al" never reaches "alice". What may be written may be read;
scan(p) needs p inside a `*` pattern. Any access outside: a fault (209). At most 32 patterns a list.

CALLS. call("trade", v) runs the version in force of the program named trade on a copy of v, and
gives back a copy of its result; "trade@3" is its version 3; "trade:view", "trade@3:view" another
entry. The callee acts within its own declared reach, and
only where the caller may act (reading within the caller's reading, writing within its writing):
calling never gains reach and never lends it. Fuel, memory and the 200 levels of depth are shared:
what the callee uses is the caller's. A program already running in this run cannot be called
again (212). If the callee faults, call ends the whole run with that fault; attempt gives
{ok: false, ending: 1, reason} back instead and undoes the callee's writes ({ok: true, value} when
it ends ok); no fuel, memory or depth left always ends the whole run. A name, version or entry
that does not resolve is a fault (211), or that value under attempt.
    let r = attempt("trade", input); if not r.ok { return {traded: false}; } return r.value;
ENTRIES. `view fn view(state) { return {shape: "box", size: read("size/x")}; }`: a reading entry.
One that can reach write or delete through any of its functions is refused when compiled (112);
its calls may go only to other reading entries (else a fault, 210). Every entry has one parameter.

THE RESULT is written as JSON: keys sorted, no spaces, `"` and `\` as `\"` `\\`, every character
outside 0x20 .. 0x7e as \uXXXX (lowercase hex; so a newline is \u000a).
HOW A RUN ENDS: in exactly one of ok 0 (the entry's value); fault 1 (a mistake: a field that is not
there, `r.x`: use has or get; an index outside 0 .. len-1; division by zero; overflow, never rounded
or wrapped; a wrong kind, `"1" + 1`, `if 1`; a value nested deeper than 64 or too long to write);
out of fuel 2; out of memory 3 (memory is never given back during a run); too deep 4 (more than
200 calls inside one another, in a program and between programs); refused 5 (nothing ran: the
program, input, budget or context breaks a rule). Only ok has a result and changes the store.
REASONS (0 when the ending has one cause). Refused: 101 source not text, 102 too long, 103 too
nested, 104 syntax, 105 number too large, 106 unknown name, 107 name taken, 108 argument count,
109 no fn main(input), 110 function too large, 111 an entry without one parameter, 112 a view that
writes, 113 no such entry, 114 reach not valid, 115 no such version, 116 context not valid,
121-125 input not text, too long, too nested, not JSON (or a key twice), a number not an integer
in range, 131 budget. Fault: 201 no field, 202 index, 203 division by zero, 204 overflow, 205
wrong kind, 206 too deep to write, 207 too long (result, kept value, joined string), 208 bad
argument (list(-1, v), a key over 1,024, scan n < 0, write of null), 209 outside reach, 210 only
reading, 211 no such program, 212 already running, 213 a store value not Era, 214 fail(). Nodes
agree on the numbers, the fuel, the result's bytes and the keys written with their values.
LIMITS, fixed by the chain (no caller can ask for more): source 65,536 characters; nesting 64 (the
source, the input, the result); 200 calls deep; 256 variables and temporaries a function; input and
result 1,048,576 characters each; 10,000,000 fuel and 33,554,432 memory units (bytes, about) a
call; keys 1,024, kept values 65,536, joined strings 1,048,576; 32 patterns a list; a name 256.
FUEL IN SHORT: 100 for the call; 4 a value of the input and 1 for 2 of its characters; 1 an
instruction; 3 a value of the result and 1 a character written. Comparing strings, finding a key,
keys(r), list(n, v), join, slice grow with size, sort with n log n. A store access 20 + key/4 + the
reach's patterns (write, delete: + the key's length); a read pays its value as an input, a write
as a result; scan 4 + key/4 a key; call 120 + its copies.
GUARANTEED TO END. A program with no `while` and no function that calls itself (directly or through
others) always ends: every `for` runs over a range or a collection measured before the loop, and
assigning to the loop variable does not change the count. The compiler reports this as `bounded`.
A call of another program ends if that program is bounded (no program can be re-entered).
