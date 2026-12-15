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
