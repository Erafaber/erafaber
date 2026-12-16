# Era, version 2: the language of programs (what an AI is given to write or to judge one)

FIRST: lists and records are held by reference, as in JavaScript or Python. `let b = a;` gives the
same list two names; a function that is given a list or a record can change it for its caller.

A program is a text of functions run in a closed box (no clock, chance, network or files). It sees
one input, the store within its own declared reach (whoever calls it), the programs it calls, who
signed and who called, and what the signer allowed it. The host runs one entry:
`fn main(input)`, `entry fn name(x)` (may write), `view fn name(x)` (only reads). (v1: ...): how version 1 differs.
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
    call(name, v)  attempt(name, v)  signer()  caller()  allowance(thing)  consume(thing, n)   (below)
    numbers()       a new record of the numbers approved for this program ({} for any but a new thing)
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
run: {owner} the program's owner, {input.NAME} the string in field NAME of the input; there is none
of the caller or the signer. A value not a non-empty string without `/`, or a pattern longer than a
key (1,024) once filled, leaves its pattern out. A placeholder is a whole segment, after the start or
`/`, before the end or `/`: `{x}/*`, never `{x}*`, `{x}_y` or `{a}{b}` (refused), so "al" never reaches
"alice". What may be written may be read; scan(p) needs p inside a `*` pattern. Any access outside: a
fault (209). At most 32 patterns a list. A PROGRAM TOUCHES ONLY WHAT ITS REACH NAMES, WHOEVER CALLS IT.
CALLS. call("trade", v) runs the version in force of the program named trade on a copy of v, and
gives back a copy of its result; "trade@3" is its version 3; "trade:view", "trade@3:view" another
entry. The callee acts within its own declared reach: a call neither narrows nor widens it. Fuel,
memory and the 200 levels of depth are shared: what the callee uses is the caller's. A program
already running in this run cannot be called again (212). If the callee faults, call ends the whole
run with that fault; attempt gives {ok: false, ending: 1, reason} back instead and undoes the
callee's writes ({ok: true, value} when it ends ok); no fuel, memory or depth left always ends the
whole run. A name, version or entry that does not resolve is a fault (211), or that value under attempt.
    let r = attempt("trade", input); if not r.ok { return {traded: false}; } return r.value;
ENTRIES. `view fn view(state) { return {shape: "box", size: read("size/x")}; }`: a reading entry.
One that can reach write, delete or consume through any of its functions is refused when compiled
(112); its calls may go only to other reading entries (else a fault, 210). Every entry has one parameter.
WHO, AND WHAT IS ALLOWED. signer(): the participant who signed the order, the same at every depth.
caller(): who called this program: the signer when the order did, else the calling program's name
(on the chain "<owner>.<name>", with a dot, which a participant never has; nothing can forge it);
outside a chain the host gives both (null: none). An order may carry allow [{program, thing, amount}]:
during that order's run only, allowance(thing) is what is left of what the signer allowed THIS
program (0 when nothing); consume(thing, n) takes n and gives what is left; more is a fault (215) that
takes nothing; a failed attempt gives back what its calls consumed; the rest vanishes with the run.
DECIDE BY caller(), NEVER signer() ALONE: signer() is the same in a program another's program calls
in your order. An entry only its owner may use checks caller() == x.owner ({owner}/ reach proves it).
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
reading, 211 no such program, 212 already running, 213 a store value not Era, 214 fail(), 215 beyond
the allowance, 216 a key the host keeps, 217 retired, 218 home only (for its author). Nodes agree on
codes, fuel, result and writes.
LIMITS, fixed by the chain (no caller can ask for more): source 65,536 characters; nesting 64 (the
source, the input, the result); 200 calls deep; 256 variables and temporaries a function; input and
result 1,048,576 characters each; 10,000,000 fuel and 33,554,432 memory units (bytes, about) a
call; keys 1,024, kept values 65,536, joined strings 1,048,576; 32 patterns a list; a name 256.
FUEL IN SHORT: 100 for the call; 4 a value of the input and 1 for 2 of its characters; 1 an
instruction; 3 a value of the result and 1 a character written. Comparing strings, finding a key,
keys(r), list(n, v), join, slice grow with size, sort with n log n. A store access 20 + key/4 + the
reach's patterns (write, delete: + the key's length); a read pays its value as an input, a write
as a result; scan 4 + key/4 a key; call 120 + its copies; signer(), caller() 24 + characters/2;
allowance, consume 20 + the order's allowances + thing/4; numbers() 20 + a read of its value.
GUARANTEED TO END (`bounded`): a program with no `while` and no function that calls itself, directly
or through others; every `for` counts its turns before it starts. A call ends if its callee is bounded.
ON THE CHAIN. A participant is a public key (64 lowercase hex digits) signing orders for one chain:
signOrder(signer, genesisHash, seq, fields) (src/chain.js), seq its next, from 1. The fields, by kind:
    install  {kind: "install", name, size: "mine", era: 2, source, reach?, keep?: true}     a program of mine
    retire   {kind: "retire", name, version: N}       a kept version of the signer's, for ever
    call     {kind: "call", program: "<owner>.<name>", id?, entry?, input: "<JSON text>", allow?}
    enrol    {kind: "enrol", on: true | false}        become (or stop being) an eligible validator ($FABER: below)
    delegate {kind: "delegate", key, consent}   revoke {kind: "revoke"}               (votes, below)
    propose  {kind: "propose", name, era: 2, source, reach?, numbers?, depends?}       (a new thing, below)
    vote     {kind: "vote", proposal: N, verdict, numbers?, missing?, for?}   replace {kind: "replace", proposal: N}
A name of theirs is 1 to 64 of A-Z a-z 0-9 _ -. An id is SHA-256 of a program's content (era, source and
reach), not of its name: an owner cannot hold one program under two names (307), and a retired id is
never installed again (217). An ORDER FIXES A VERSION BY id; name@N is for calls between programs. An
install REPLACES AND RETIRES the version in force unless keep: true. A view is no order: node.view()
answers it (its input the JSON text). A program of mine reaches its owner's keys only: each pattern
begins with {owner}/ or the owner's key and / (else 303); keys beginning with ~ are the chain's own,
reached by no program (216). Seed programs of the genesis, owned by "chain", keep what is held in
common. chain.ledger: move {from?, to, thing, amount} (from: caller() when absent), make {word,
amount, to?} (of "<caller()>:<word>"), claim {} (1,000 "chain:coin", once), view balance {holder,
thing}; it moves the caller's own, and the signer's within the order's allowance to "chain.ledger",
which ANY program of the order that calls the ledger may spend: allow only what you accept to lose.
So an order costs its signer at most its allowances, of what programs that decide by caller() keep.
By name: the version in force; by id or "<key>.shop@1:quote": that version, or nothing if retired
(217). Refused (5): 301 size not built, 302 name, 303 reach not mine, 304 no such name, 305 no such
id, 306 language version, 307 already installed, 308 a retire of the version in force.
A NEW THING is "thing.<name>", judged by validators. propose: numbers: [{name, value, favours: "higher"
| "lower"}] (which direction favours you, its author; at most 16); depends: ["<owner>.<name>"] (at most
16, each in force for everyone: a seed, a thing in force, a program of mine; else 315). Its reach may
name any keys but ~ (216): the jury judges it. Refused at once besides: not compiling, 8 of yours waiting
(316). Not callable until decided. Its jury: three drawn among the enrolled but you (2 of 3, decided in
the block where two agree; votes later in that block still count); exactly two eligible: both, both must
approve; fewer: HOME ONLY, only your orders call it, directly or through programs (else 218), and it runs
as a program of yours (its {owner} is you, only its patterns under your part kept; its caller() name
to the programs it calls is "home.<you>.<name>", never thing.<name>, and no allowance names it); propose it again
later. In force, its {owner} is "thing.<name>" (its own keys) and numbers() gives the approved numbers.
Anyone may propose a new version of thing.<name>: approved, it replaces and retires the one in force; pin
what you call with name@N to keep what your jury read. A VOTE is "approve"; "correct" with numbers:
[{name, value}] of declared names only (else 322); or "refuse" with missing: what is missing (1 to 1,024
characters, kept for the author). Each number: the median of the approving votes (approve: the proposed
value); of two, the one least favourable to the author. Refused: not on the jury 318, the author 319, a
second vote 320, after the deciding block 321. A seat silent a day (the chain's: below) is drawn again by
replace, sent by anyone, if another is eligible (else 324). delegate: key may sign your votes, as
{..., for: you}, and nothing else (312); consent: key's signature of consentText(genesisHash, you, this
order's seq); one key at a time (311); revoke withdraws it. A node answers waiting(pub), proposal(N),
versions("<owner>.<name>"), validator(pub); runValidator(node, signer, judge) (src/validator.js) sends
judge(proposal)'s vote for each waiting one. Refused (5), 309-325: src/registry.js CHAIN_REASON.
Proposals are numbered 1, 2, ... in the order blocks take them (one refused at once takes none): proposalsBy(pub)
gives yours. TO START: a signer is ed25519.generate() or ed25519.signer(seed: 64 lowercase hex digits) (src/crypto.js);
a chain, makeGenesis(name, author.pub, seeds, {chain: 2, day, charter}) (chain.js; day: blocks a day, 86,400 unless
said; version 1, without the options, has no rules of all). seeds: [seed(name, source, reach)] (src/registry.js), each
"chain.<name>"; there are none unless given: [] has no chain.ledger (the ledger of these examples is LEDGER of
test/chain-ledger.js). Its node, Node.create({genesis, signer: author}); submit orders, author() blocks.
A RULE OF ALL (version 2). You are ACTIVE while one of your orders, whatever its receipt but 312 (or your delegated key's), is in the 7 days of
blocks before this one. Any active participant proposes a rule "chain.<name>" (new, or a new version of one in
force, a seed such as chain.ledger included), or the charter (the text validators judge by, 1 to 16,384, no control character but newline and tab):
    propose  {kind: "propose", size: "rule", name, era: 2, source, reach?, every?: true, depends?}
    propose  {kind: "propose", size: "charter", text}      ballot {kind: "ballot", proposal: N, choice: "yes" | "no", for?}
Refused at once: not active 326, a vote open on that name 327 (one a name, until refused or in force), two of
yours open 328, 16 open in all 329, a 9th rule that runs at every block 330, the name charter 334, not compiling,
a reach of ~ keys, a program another vote holds under another name 307. THE ELECTORATE is who was active at the proposal's block, fixed there: one who becomes active
later neither votes nor counts. One ballot each, final (320); outside the electorate 333; a ballot for a jury's
proposal 331, a jury's vote for a vote of all 332, after the end 321. Approved at the first block where yes is
MORE than 2/3 of the electorate (exactly 2/3 is not), else refused 3 days after the proposal. IN FORCE one day
after the approval: until then calls take the version before; then that one is retired, and what it wrote stays
for the new version to read. every: true, the chain calls it at the start of every block, before the orders, in
the order of names: entry main, input {height}, signer() and caller() "chain" (no one signs as chain: check
signer() == "chain"), 500,000 fuel; a run not ok changes nothing, and the block's `rules` lists each ending. A
node answers active(pub?), activeList(), ballots(pub) (what you have to answer), ballot(N, pub), charter(), rules().
$FABER, the game's one currency (worth nothing outside it), on a chain whose genesis lists the seed FABER (src/faber.js;
makeGenesis(..., {chain: 2, day, charter, grants?: [{to, amount}]}): free $FABER given at block 0). You hold FREE (it moves
and pays), LOCKED and a DEPOSIT. When your first order is in a block (whatever its receipt) the chain creates your starting
amount, 100, LOCKED, before that order runs: it can only go into your deposit, never be transferred, spent or taken by an
allowance; it becomes free all at once after 10 valid votes of yours counted in concluded judgements. SO YOUR FIRST
PROPOSAL NEEDS FREE $FABER EARNED BY JUDGING OR RECEIVED FROM ANOTHER.
    deposit  {kind: "deposit", amount, from: "free" | "locked"}   into your deposit; it enrols you once it reaches 100
    withdraw {kind: "withdraw", amount}   asked back: paid at the start of the block 7 days later, what is left then
transfer: a call of chain.faber, entry transfer, input {to, amount}: your free $FABER to a participant; a program takes yours
by {to, amount, from: signer()} within allow [{program: "chain.faber", thing: "$FABER", amount}]. node.balance(pub) {free,
locked, deposit, depositLocked, withdrawing, due, weight, earned, judged, freed, toFree}, node.supply(), node.amounts(); any
program may read faber/<free|locked|deposit|dlocked|out|due>/<key> (view chain.faber:balance {holder}); only chain.faber writes.
THE DRAW: your weight is your deposit less what you asked back, at most 1,000, none below 100; each seat's chance is k x your
weight / all the weight (more keys buy nothing; at a k-th of all of it you sit for sure). enrol {on: false} leaves the draw,
the deposit kept; on again needs 100 in deposit (339). A NEW THING COSTS 10 A SEAT DRAWN (30; 20 for a jury of two; nothing at
home) of your free $FABER, destroyed (336 if short); each valid vote counted in its judgement (a late one of its deciding block
too) creates 10, free, for the seat's participant, never its delegated key; a silent or replaced seat earns nothing. A vote
of all costs 30; ballots earn nothing. propose {kind: "propose", size: "amounts", amounts: {ceiling, deposit, judgements, seat,
start, vote, waitDays}} replaces them as a rule; a judgement pays by the amounts of its proposal's block. Refused: 335 a write
reach that could reach faber/, 334 the names faber and amounts, 336 not enough, 337 more than the deposit, 338 a withdrawal
waits already, 339 a deposit below 100.
