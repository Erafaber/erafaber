# Era: the language of programs (what an AI is given to write or to judge one)

A program is a text of functions. The node calls `fn main(input)` with one value and takes what it
returns. A program sees nothing else: no clock, no chance, no network, no files, no globals.

VALUES. integer (whole numbers from -9007199254740991 to 9007199254740991; there are no fractions:
keep fractions as scaled integers, e.g. thousandths), boolean (`true`, `false`), `null`, string
(`"text"`, escapes `\"` `\\` `\n`; a string can only be compared with `==` and used as a record
key), list (`[1, 2, 3]`), record (`{wood: 2, "any key": 3}`). Lists and records are held by
reference, as in JavaScript or Python: `let b = a;` gives the same list two names.

STATEMENTS (each ends with `;`, blocks always take braces, comments are `// to the end of line`)
    let name = expr;                 new variable; a name is defined once (no shadowing)
    name = expr;   r.field = expr;   r[key] = expr;   l[i] = expr;
    if cond { ... } else if cond { ... } else { ... }
    while cond { ... }
    for i in range(a, b) { ... }     i = a, a+1, ... b-1; a and b are computed once
    for x in aList { ... }           the elements present when the loop starts, in order
    for key, value in aRecord { ... }   the keys present when the loop starts, in SORTED order
    break;   continue;   return expr;   return;      (a function that ends without return gives null)
    f(x);                            a call for its effect

EXPRESSIONS, from loosest to tightest
    or   and   not                   booleans only; `and` / `or` skip the right side when decided
    ==  !=  <  <=  >  >=             do not chain. == and != take integers, strings, booleans, null
                                     (different kinds are unequal); < <= > >= take integers only
    +  -                             integers only
    *  /  %                          integers only; / drops the fraction (7 / 2 is 3, -7 / 2 is -3);
                                     % has the sign of the left side (-7 % 3 is -1)
    -x     r.field     r["key"]     l[i]     f(a, b)     (expr)

FUNCTIONS. `fn name(a, b) { ... }` at the top level only, in any order. Functions are not values:
they cannot be stored, passed or returned. Arguments are passed like assignments.

BUILT IN (these nine and no others)
    len(x)          number of elements of a list or of fields of a record
    push(l, v)      adds v at the end of the list l
    has(r, key)     true if the record has the field
    get(r, key, d)  the field, or d if the record does not have it
    keys(r)         the keys of the record, a new list, sorted
    list(n, v)      a new list of n times v (v not a list or record)
    min(a, b)   max(a, b)   abs(a)

WHAT STOPS A PROGRAM. Each of these ends the run with a result that says so; nothing is changed:
    fault           a mistake: reading a field that is not there (`r.x`, `r[k]`; use has or get),
                    a list index outside 0 .. len-1, division by zero, a number outside the integer
                    range (overflow), a wrong kind of value (`"1" + 1`, `if 1 { }`: a condition
                    must be a boolean, there is no truthiness), a result nested deeper than 64 or
                    longer than 1048576 characters
    out of fuel     every step costs fuel and the caller sets the budget
    out of memory   every list element and record field made costs one cell of a budget
    too deep        more than 200 calls inside one another

ORDER. Sorted means by UTF-16 code unit: "10" < "2" < "9" < "Zed" < "apple". A record has no
other order: the order in which fields were written never shows.

GUARANTEED TO END. A program with no `while` and no function that calls itself (directly or
through others) always ends: every `for` runs over a range or a collection measured before the
loop, and assigning to the loop variable does not change the count. The compiler reports this
as `bounded`. Write bounded programs whenever the task allows it.
