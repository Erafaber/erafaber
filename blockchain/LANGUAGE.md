# Era, versions 2 to 5: the language of programs (what an AI is given to write or to judge one)

FIRST: lists and records are held by reference, as in JavaScript or Python. After `let b = a;` both name one list; a function given one can change it for its caller.
A program is a text of functions run in a closed box (no clock, chance, network or files). It sees one input, the store within its own declared reach (whoever calls it),
the programs it calls, who signed and who called, and what the signer allowed it. The host runs one entry: `fn main(input)` (every program has one, even one called by
entries only), `entry fn name(x)` (may write), `view fn name(x)` (only reads). A note "v1:" says how version 1 differs; version 3 is version 2 and path(); version 4 is
version 3 and fuel(), fcmp, fadd, fsub; version 5, the only one a chain of version 5 takes, is version 4 and VERSION 5 below.
VALUES. integer (-9007199254740991 to 9007199254740991; no fractions: keep them as scaled integers, e.g. thousandths), boolean (`true` `false`), `null`, string (`"text"`,
escapes `\"` `\\` `\n`; compared with `==`, used as record keys), list (`[1, 2]`), record (`{wood: 2, "a b": 3}`). A program cannot test the kind of a value: a wrong kind
is a fault, so callers give the shape asked.
ORDER. Sorted means by UTF-16 code unit: "10" < "2" < "9" < "Zed" < "apple". A record has no other order: the order in which fields were written never shows, in loops, in
keys or in the result.
STATEMENTS (each ends with `;`, blocks always take braces, comments are `// to the end of line`)
    let name = expr;                 a new variable; a name is defined once (no shadowing)
    name = expr;   r.field = expr;   r[key] = expr;   l[i] = expr;
    if cond { } else if cond { } else { }      while cond { }      f(x);  (a call for its effect)
    for i in range(a, b) { }         i = a .. b-1; a and b computed once
    for x in aList { }               len(aList) turns, measured at the start; each reads aList[turn]
    for key, value in aRecord { }    the keys present at the start, SORTED; value as it is at that turn
    break;   continue;   return expr;   return;      (a function that ends without return gives null)
FUNCTIONS. `fn name(a, b) { }` at the top level, in any order, at most 16 parameters. Functions are not values: they cannot be stored, passed or returned. Arguments are
passed like assignments.
EXPRESSIONS, loosest first: `or`, `and` (booleans; the right side is skipped when the left decides), `not`; `== !=` (integers, strings, booleans, null; kinds differ:
unequal; lists and records: a fault), `< <= > >=` (integers only; comparisons do not chain); `+ -`; `* / %` (integers only; `/` drops the fraction: 7 / 2 is 3, -7 / 2 is
-3; `%` takes the sign of the left: -7 % 3 is -1); `-x`, `r.field`, `r["key"]`, `l[i]`, `f(a, b)`, `(expr)`. Text is made with join, never with `+`.
BUILT IN, these and no others (v1: the first nine; there len is not of strings and `fn read` compiles)
    len(x): of a list, a record, a string (UTF-16 code units)    push(l, v): adds v at the end of l
    has(r, key)  get(r, key, d): the field or d  keys(r): a new sorted list  min(a, b) max(a, b) abs(a)  list(n, v): n times v (v no list or record)
    fuel()          (version 4) the fuel this run has left, this call's unit paid: the same on every machine at every point; begin a piece of
      work only when fuel() holds what it may cost. fcmp(a, b), fadd(a, b), fsub(a, b) (version 4): decimals [m, k] = m / 2^k (m 0 or
      2^52 <= m < 2^53, k from -2^40 to 2^40, else a fault, 205 or 208): -1, 0 or 1; a NEW decimal, a + b or max(0, a - b), rounded as IEEE 754 doubles round
    join(l, sep)    a new string: the strings and integers (in decimal) of l, sep between them: join(["goods/", "ann", "/", 3], "") "goods/ann/3"
    slice(s, a, b)  a new string: characters a .. b-1 of s (0 <= a <= b <= len(s), else a fault)
    compare(a, b)   -1, 0 or 1: two strings by UTF-16 code unit, or two integers    sort(l): a new list: the integers, or the strings, of l in order (both kinds: a fault)
    read(key)  write(key, v)  delete(key)  scan(prefix, after, n)  (the store, below)  call(name, v)  attempt(name, v)  signer()  caller()  allowance(thing)  consume(thing, n)   (below)
    numbers()       a new record of the numbers approved for this program ({} for any but a new thing)
    fail(text)      ends the run: a fault, reason 214, nothing it wrote kept (text: for the reader)
    path(grid, ask) (version 3) a path on a grid of the store, its keys read as read() reads them (a grid under {owner}/ takes the owner's
      key from the input: no built-in gives it). grid {key, cols, rows, tile, per, bits; per x bits at most 52}: tile k = z * (cols / tile)
      + x / tile is key + k, a list of tile / per integers of per cells of bits bits, the first lowest (absent: zeros). ask {from, to: [x, z]
      in 1/unit of a cell, unit (at most 65,536), win: [x0, z0, x1, z1] the cells looked at, max: cells expanded; start, goal: cells; pass:
      values walked ([0]); cost: [straight, diagonal, weight in 1/1000] ([1000000, 1414214, 1000]); line: straight line first; smooth: n ahead;
      fuel: most beyond its 200} -> {cut, exp, found, fuel, line, pts: [x, z, ...] after from: cell centres in 1/unit, the last `to` when found; not found: to the nearest cell reached; no cost}. A* (8 neighbours, no corner cut; ties: the game's binary heap); cut: max or fuel.
THE STORE. Keys are strings of at most 1,024 characters. A value is any value but null, kept as its canonical text (written as THE RESULT is, at most 65,536 characters) and
read back as a new value. read gives null for a key that is not there; write(key, null) is a fault: use delete. scan gives the keys under a prefix, after the key `after`
(null: from the first), sorted, at most n. A run's writes are its own until it ends: its reads and scans see them, and they reach the store only if the whole run ends ok.
Any other ending leaves the store exactly as it was.
    let have = read(k); if have == null { have = 0; } write(k, have + 1);
REACH. Beside the program, its declaration says which keys it may read and write, for example
    {"read": ["prices/*"], "write": ["goods/{input.seller}/*", "coins/{input.seller}", "coins/{owner}"]}
A pattern is one key, or every key under a prefix when it ends with `*`. Placeholders, filled each run: {owner} the program's owner, {input.NAME} the string in field NAME
of the input; there is none of the caller or the signer. A value not a non-empty string without `/`, or a pattern longer than a key (1,024) once filled, leaves its pattern
out. A placeholder is a whole segment, after the start or `/`, before the end or `/`: `{x}/*`, never `{x}*`, `{x}_y` or `{a}{b}` (refused), so "al" never reaches "alice".
What may be written may be read; scan(p) needs p inside a `*` pattern. Any access outside: a fault (209). At most 32 patterns a list. A PROGRAM
TOUCHES ONLY WHAT ITS REACH NAMES, WHOEVER CALLS IT.
CALLS. call("trade", v) runs the version in force of the program named trade on a copy of v, and gives back a copy of its result; "trade@3" is its version 3; "trade:view",
"trade@3:view" another entry. The callee acts within its own declared reach: a call neither narrows nor widens it. Fuel, memory and the 200 levels of depth are shared: what
the callee uses is the caller's. A program already running in this run cannot be called again (212). If the callee faults, call ends the whole run with that fault; attempt
gives {ok: false, ending: 1, reason} back instead and undoes the callee's writes ({ok: true, value} when it ends ok); no fuel, memory or depth left always ends the whole
run. A name, version or entry that does not resolve is a fault (211), or that value under attempt.
    let r = attempt("trade", input); if not r.ok { return {traded: false}; } return r.value;
ENTRIES. `view fn view(state) { return {shape: "box", size: read("size/x")}; }`: a reading entry. One that can reach write, delete or consume through any of its functions
is refused when compiled (112); its calls may go only to other reading entries (else a fault, 210). Every entry has one parameter. A change of the view alone (CHAIN.md) may
differ only in `view fn` bodies and functions only views call, never in what an entry runs; an order, and a program it runs that calls that view, still gets the view
before: the new one is only what is drawn (node.view).
WHO, AND WHAT IS ALLOWED. signer(): the participant who signed the order, the same at every depth. caller(): who called this program: the signer when the order did, else
the calling program's name (on the chain "<owner>.<name>", with a dot, which a participant never has; nothing can forge it); outside a chain the host gives both (null:
none). An order may carry allow [{program, thing, amount}]: during that order's run only, allowance(thing) is what is left of what the signer allowed THIS program (0 when
nothing); consume(thing, n) takes n and gives what is left; more is a fault (215) that takes nothing; a failed attempt gives back what its calls consumed; the rest vanishes
with the run.
DECIDE BY caller(), NEVER signer() ALONE: signer() is the same in a program another's program calls in your order. An entry only its owner may use checks caller() ==
x.owner (versions 2 to 4 only, where a write under {owner}/ proves x.owner; version 5: below).
VERSION 5: PROGRAMS MEET BY READING AND BY MESSAGE (what differs from the above).
ONE WRITER A KEY. A program writes only keys under its own full name, "<owner>.<name>" (thing.<name>, chain.<name>): every write pattern begins with `{self}/`, the
placeholder of that name (any other: refused, 359; a write outside: 209), and self() gives it. It may read any key but ~, "*" too.
    fn at(item) { return join([self(), "/stock/", item], ""); }      with the reach {"read": ["thing.market/*"], "write": ["{self}/stock/*"]}
THE OWNER: here x.owner proves nothing, whoever calls writes it. An entry only the owner of a program of mine may use checks caller() == slice(self(), 0, 64).
exists(key): is there a value, of any kind (read(k) == null is a fault, 205, when k holds a list or a record: ask exists first).
WHAT IT SEES. Its own keys live; every other program's as THE LAST BLOCK left them, in read, exists, scan and path. A call of another program's reading entry runs whole on
what the last block left (your own keys too). A call of another program's entry that may write is a fault, 219: send it a message.
    send(name, v, carry)  the message v to the program name ("<owner>.<name>", no @N, no :entry); gives its number, 1, 2, ... of all this program sends.
      It exists only if the run ends ok; a view fn cannot send (112). carry: null, or {thing: amount} out of what the signer allowed THAT program (215)
    sent(n)   {state, reason} of this program's message n as the last block left it: "waiting", "applied", "refused" (no inbox 363, more than the
      receiver takes of one sender a block 364, its queue full 365), "lost" (its fault's reason, or fuel 366, memory 367, depth 368, inbox gone 369), "unknown"
    stamp()   {block, from, number, payer}: the chain's word on the message being applied; from null when none is
THE INBOX, declared beside the reach: {"entry": "take", "fuel": 1500, "queue": 1000, "sender": 10}; without one a program takes no message. In the next block, before
anything else the receiver runs, `take` runs once for each message, its input v, in the order (block, sender, number), each seeing what the one before wrote. There signer()
is null, caller() and stamp().from the sender (believe them, never a field of v; an order may call `take` too: then from is null), allowance and consume what the message
carries, payer who allowed it (null: it carries nothing). A message that faults, or uses more than `fuel`, is lost alone. What a block cannot apply waits. THE SENDER PAYS:
400 + the value as a write + 2 * (100 + the receiver's `fuel`): ask for what the longest message needs (its value read, about 100, the work, the whole price of each send).
WHAT IS CARRIED IS A PERMISSION, NOT A PAYMENT: carry and consume move no goods and no money, applied or lost: only chain.faber moves $FABER, by a message sent to it that
carries what the signer allowed "chain.faber". A receiver cannot pass on what it was carried (215). So a program that sells sends that payment itself, in the buyer's order.
NOTHING IS TOLD: keep n, and in a later run act by sent(n).state; never give before it is "applied". A price read is the last block's: send your limit with the order, and
let the receiver fail() above it. What can change hands is held by ONE program, which every buyer asks. An entry can have a reach of its own, narrower: entries {"take":
{"write": ["{self}/stock/*"]}} (360 when it is not inside the program's).
THE RESULT is written as JSON: keys sorted, no spaces, `"` and `\` as `\"` `\\`, every character outside 0x20 .. 0x7e as \uXXXX (lowercase hex; so a newline is \u000a).
HOW A RUN ENDS: in exactly one of ok 0 (the entry's value); fault 1 (a mistake: a field that is not there, `r.x`: use has or get; an index outside 0 .. len-1; division by
zero; overflow, never rounded or wrapped; a wrong kind, `"1" + 1`, `if 1`; a value nested deeper than 64 or too long to write); out of fuel 2; out of memory 3 (memory is
never given back during a run); too deep 4 (more than 200 calls inside one another, in a program and between programs); refused 5 (nothing ran: the program, input, budget
or context breaks a rule). Only ok has a result and changes the store.
REASONS (0 when the ending has one cause). Refused: 101 source not text, 102 too long, 103 too nested, 104 syntax, 105 number too large, 106 unknown name, 107 name taken,
108 argument count, 109 no fn main(input), 110 function too large, 111 an entry without one parameter, 112 a view that writes, 113 no such entry, 114 reach not valid, 115
no such version, 116 context not valid, 121-125 input not text, too long, too nested, not JSON (or a key twice), a number not an integer in range, 131 budget. Fault: 201 no
field, 202 index, 203 division by zero, 204 overflow, 205 wrong kind, 206 too deep to write, 207 too long (result, kept value, joined string), 208 bad argument (list(-1,
v), a key over 1,024, scan n < 0, write of null), 209 outside reach, 210 only reading, 211 no such program, 212 already running, 213 a store value not Era, 214 fail(), 215
beyond the allowance, 216 a key the host keeps, 217 retired, 218 home only (for its author), 219 a call that may write (version 5). Nodes agree on codes, fuel, result and
writes.
LIMITS, fixed by the chain (no caller can ask for more): source 65,536 characters; nesting 64 (the source, the input, the result); 200 calls deep; 256 variables and
temporaries a function; input and result 1,048,576 characters each; 10,000,000 fuel and 33,554,432 memory units (bytes, about) a call; keys 1,024, kept values 65,536,
joined strings 1,048,576; 32 patterns a list; a name 256; path: a grid of 1,048,576 cells (4,096 a side), a window of 262,144.
FUEL IN SHORT: 100 for the call; 4 a value of the input and 1 for 2 of its characters; 1 an instruction; 3 a value of the result and 1 a character written. Comparing
strings, finding a key (version 4: 80 not 32 a key compared, characters past 32 four times), keys(r), list(n, v), join, slice grow with size, sort with n log n. A store
access 20 + key/4 + the reach's patterns (write, delete: + the key's length); a read pays its value as an input, a write as a result; scan 4 + key/4 a key; call 120 + its
copies; signer(), caller() 24 + characters/2; allowance, consume 20 + the order's allowances + thing/4; numbers() 20 + a read of its value; path 200 (16 values passed, 64
ahead, costs 4,194,304), a tile as a read, 1 a cell taken from the open set, 6 a cell expanded, 4 a line of sight and 2 a cell it steps into, 2 a waypoint, 1 for 4 cells
the run's largest window grows by (its memory, 80 a cell, and 32 an entry of the open set, once a run); fuel() 1; fcmp 3; fadd, fsub 6 and the memory of a list of two;
self(), sent, stamp as signer(); exists as a read of nothing; a message applied 30.
GUARANTEED TO END (`bounded`): a program with no `while` and no function that calls itself, directly or through others; every `for` counts its turns before it starts. A
call ends if its callee is bounded. ON THE CHAIN: blockchain/CHAIN.md (chain 3: Era 3; chain 4: Era 4; chain 5: Era 5 alone).
