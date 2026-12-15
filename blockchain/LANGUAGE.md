# Era, version 1: the language of programs (what an AI is given to write or to judge one)

FIRST: lists and records are held by reference, as in JavaScript or Python. `let b = a;` gives the
same list two names; a function that is given a list or a record can change it for its caller.

A program is a text of functions. The node calls `fn main(input)` with one value and takes the
one value it returns. A program sees nothing else: no clock, no chance, no network, no files.

VALUES. integer (-9007199254740991 to 9007199254740991; no fractions: keep them as scaled
integers, e.g. thousandths), boolean (`true` `false`), `null`, string (`"text"`, escapes `\"`
`\\` `\n`; compared with `==`, used as record keys), list (`[1, 2]`), record (`{wood: 2, "a b": 3}`).

STATEMENTS (each ends with `;`, blocks always take braces, comments are `// to the end of line`)
    let name = expr;                 a new variable; a name is defined once (no shadowing)
    name = expr;   r.field = expr;   r[key] = expr;   l[i] = expr;
    if cond { } else if cond { } else { }      while cond { }      f(x);  (a call for its effect)
    for i in range(a, b) { }         i = a .. b-1; a and b computed once
    for x in aList { }               len(aList) turns, measured at the start; each reads aList[turn]
    for key, value in aRecord { }    the keys present at the start, SORTED; value as it is at that turn
    break;   continue;   return expr;   return;      (a function that ends without return gives null)

EXPRESSIONS, loosest first: `or`, `and` (booleans; the right side is skipped when the left decides),
`not`; `== !=` (integers, strings, booleans, null; kinds differ: unequal; lists and records: a
fault), `< <= > >=` (integers only; comparisons do not chain); `+ -`; `* / %` (integers only; `/`
drops the fraction: 7 / 2 is 3, -7 / 2 is -3; `%` takes the sign of the left: -7 % 3 is -1);
`-x`, `r.field`, `r["key"]`, `l[i]`, `f(a, b)`, `(expr)`.

FUNCTIONS. `fn name(a, b) { }` at the top level, in any order, at most 16 parameters. Functions are
not values: they cannot be stored, passed or returned. Arguments are passed like assignments.

BUILT IN (these nine and no others)
    len(x)          elements of a list, fields of a record        push(l, v)    adds v at the end of l
    has(r, key)     true if r has the field                        get(r, key, d)  the field, or d
    keys(r)         the keys of r, a new list, sorted              list(n, v)    a new list of n times v (v not a list or record)
    min(a, b)   max(a, b)   abs(a)

ORDER. Sorted means by UTF-16 code unit: "10" < "2" < "9" < "Zed" < "apple". A record has no other
order: the order in which fields were written never shows, in loops, in keys or in the result.

THE RESULT is written as JSON: keys sorted, no spaces, every character outside ASCII as \uXXXX.

HOW A RUN ENDS: in exactly one of these. Only `ok` has a result; any other ending changes nothing.
    ok              the value main returned
    fault           a mistake of the program: a field that is not there (`r.x`, `r[k]`: use has or get),
                    an index outside 0 .. len-1, division by zero, a result outside the integer range
                    (overflow: never rounded, never wrapped), a wrong kind of value (`"1" + 1`; `if 1`:
                    a condition must be a boolean), list(n, v) with n < 0, a result nested deeper
                    than 64 or longer than 1,048,576 characters
    out of fuel     every instruction costs fuel; so does work that grows with its data
    out of memory   every value made costs memory, and none is given back during the run
    too deep        more than 200 calls inside one another
    refused         the program cannot be compiled, or the input or the budget breaks a limit; nothing ran
Each ending has a number (and a fault or a refusal a reason number); the numbers, the fuel used and
the result's bytes are what every node agrees on. The text that explains them is for the reader.

LIMITS, fixed by the chain (no caller can ask for more): a source of 65,536 characters, nesting of
64 (in the source, the input and the result), 200 calls deep, 256 variables and temporaries in
one function, an input and a result of 1,048,576 characters each, 10,000,000 fuel and 33,554,432
memory units (bytes, about) per call. A literal list costs 32 units an element, a record 48 a field.

FUEL IN SHORT: 100 for the call; 4 for every value of the input and 1 for every 2 of its characters;
1 for every instruction; 3 for every value of the result and 1 for every character written. Comparing
equal-length strings, finding a key, keys(r), list(n, v), new fields of a large record grow with size.

GUARANTEED TO END. A program with no `while` and no function that calls itself (directly or
through others) always ends: every `for` runs over a range or a collection measured before the
loop, and assigning to the loop variable does not change the count. The compiler reports this as
`bounded`. Write bounded programs whenever the task allows it.
