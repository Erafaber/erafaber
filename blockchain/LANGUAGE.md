# Era, version 6: the language of programs

FIRST: lists and records are held by reference: after `let b = a;` both name one list; a function given one can change it for its caller.
A program is a text of functions run in a closed box (no clock, chance, network or files). The host runs one entry: `fn main(input)` (every program has one), `entry fn name(x)`
(may write), `view fn name(x)` (only reads). Chains of versions 6 and 7 take no older one.
VALUES. integer (-9007199254740991 .. 9007199254740991; no fractions: scale them), boolean (`true` `false`), `null`, string (`"text"`, escapes `\"` `\\`
`\n`), list (`[1, 2]`), record (`{wood: 2, "a b": 3}`). A program cannot test a value's kind: a wrong one is a fault.
ORDER. Sorted means by UTF-16 code unit: "10" < "2" < "9" < "Zed" < "apple".
STATEMENTS (each ends with `;`; a block always has braces; `// a comment`)
  let name = expr;   a new variable; a name is defined once
  name = expr;   r.field = expr;   r[key] = expr;   l[i] = expr;
  if cond { } else if cond { } else { }   while cond { }   f(x);
  for i in range(a, b) { }   i = a .. b-1; a and b computed once
  for x in aList { }   len(aList) turns, measured at the start; each reads aList[turn]
  for key, value in aRecord { }   the keys present at the start, SORTED; value as it is at that turn
  break;   continue;   return expr;   return;   (a function that ends without return gives null)
FUNCTIONS. `fn name(a, b) { }` at the top level, in any order, at most 16 parameters; they are not values.
EXPRESSIONS, loosest first: `or`, `and` (booleans; the right side is skipped when the left decides), `not`; `== !=` (integers, strings, booleans, null; kinds differ: unequal;
lists and records: a fault), `< <= > >=` (integers only; no chains); `+ -`; `* / %` (integers only; `/` drops the fraction: -7 / 2 is -3; `%` takes the sign of
the left: -7 % 3 is -1); `-x`, `r.field`, `r["key"]`, `l[i]`, `f(a, b)`, `(expr)`. Text is made with join, never with `+`.
BUILT IN, these and no others
  len(x): of a list, a record, a string (UTF-16 code units)   push(l, v): adds v at the end of l
  has(r, key)  get(r, key, d): the field or d  keys(r): a new sorted list  min(a, b) max(a, b) abs(a)  list(n, v): n times v (v no list or record)
  fuel(): what this run has left. An order's counts from 1,500,000 WHATEVER ITS GROUP HAS: keep a reserve by what you USED. let f = fuel(); first, then
    begin a piece of work only while f - fuel() and its cost are under 500,000 for each program of your group, less the reserve.
  fcmp(a, b), fadd(a, b), fsub(a, b): decimals [m, k] = m / 2^k (m 0 or 2^52 <= m < 2^53, k from -2^40 to 2^40): -1, 0 or 1; a NEW decimal, a + b or max(0, a - b),
    rounded as IEEE 754 doubles round
  join(l, sep): a new string: the strings and integers (in decimal) of l, sep between them: join(["goods/", "ann", "/", 3], "") "goods/ann/3"
  slice(s, a, b): a new string: characters a .. b-1 of s (0 <= a <= b <= len(s), else a fault)
  compare(a, b): -1, 0 or 1: two strings by UTF-16 code unit, or two integers   sort(l): a new list: the integers, or the strings, of l in order (both kinds: a fault)
  read(key)  exists(key)  write(key, v)  delete(key)  scan(prefix, after, n)   self(): this program's full name   height(): the block's number
  call(name, v)  attempt(name, v)  send(name, v, carry)  sent(n)  stamp()  link(name)  unlink(name)  linked(name)  signer()  caller()  allowance(thing)  consume(thing, n)
  numbers(): a new record of the numbers approved for this program ({} for any but a new thing)
  fail(text): ends the run: fault 214
  path(grid, ask): a path on a grid of the store, its keys read as read() reads them. grid {key, cols, rows, tile, per, bits; per x bits at most 52}: tile
    k = z * (cols / tile) + x / tile is key + k, a list of tile / per integers of per cells of bits bits, the first lowest (absent: zeros). ask {from, to: [x, z]
    in 1/unit of a cell, unit (at most 65,536), win: [x0, z0, x1, z1] the cells looked at, max: cells expanded; start, goal: cells; pass:
    values walked ([0]); cost: [straight, diagonal, weight in 1/1000] ([1000000, 1414214, 1000]); line: straight line first; smooth: n ahead;
    fuel: most beyond its 200} -> {cut, exp, found, fuel, line, pts: [x, z, ...] after from: cell centres in 1/unit, the last `to` when found; not found: to the
    nearest cell reached; no cost}. A* (8 neighbours, no corner cut; ties: the game's binary heap); cut: max or fuel.
THE STORE. Keys are strings. A value is any value but null, kept as its canonical text (written as THE RESULT is) and read back as a new value. read gives null for a key that
is not there (ask exists first: null == a list is a fault); write(key, null) is a fault: use delete. scan gives the keys under a prefix, after the key `after` (null: from the
first), sorted, at most n. A run's writes are its own until it ends: its reads and scans see them, and they reach the store only if the whole run ends ok.
REACH. Beside the source a program declares the keys it may touch, whoever calls it: {"read": ["thing.market/*"], "write": ["{self}/stock/*"]}. A pattern is one key, or
all under a prefix when it ends with `*` ("*": every key but ~). ONE WRITER A KEY: every write pattern begins with `{self}/`, the program's full name "<owner>.<name>" (thing.<name>, chain.<name>)
(else 359); what may be written may be read. {owner}: its owner; {input.NAME}: the string in field NAME of the input (not a non-empty string without `/`: its pattern is left
out). A placeholder is a whole segment: `{self}/*`, never `{self}*`. Any access outside: a fault (209). At most 32 patterns a list. `entries` {"take": {"write":
["{self}/stock/*"]}} gives an entry a narrower reach (360 when it is not inside the program's).
WHAT A RUN SEES: its own keys live; every other program's as THE LAST BLOCK left them, in read, exists, scan, path and in a call of a reading entry, which runs whole on what
the last block left (your own keys too).
CALLS. call("a.trade:quote", v) runs entry quote (none: main) of a program, the version in force when the block began, on a copy of v, and gives a copy of its result;
"trade@3" is its version 3, "trade@3:view" an entry of it. Fuel, memory and the 200 levels of depth are shared: what it uses is yours. One already running cannot
be called (212). If the callee faults, call ends the run with that fault; attempt gives {ok: false, ending: 1, reason} instead and undoes what the callee wrote and sent
({ok: true, value} when it ends ok); no fuel, memory or depth left always ends the whole run.
A READING entry always runs. One that MAY WRITE runs only along a LINK that stands between the two (else 219), or if it is a SLOT entry.
    let r = attempt("thing.mill:grind", 3); if not r.ok { if r.reason == 219 { send("thing.mill", 3, null); } }      // no link: by message, a block later
MESSAGES. send(name, v, carry): v to the program of that full name; gives its number, 1, 2, ... of all this program sends, asks and closes. It exists only if the run ends ok.
carry: null, or {thing: amount} out of what the signer allowed THAT program (215). To take messages declare the inbox {"entry": "take", "fuel": 1500, "queue": 1000, "sender":
10}: in the next block, before the orders, `take` runs once a message, its input v; signer() is null, caller() and stamp().from the sender (believe
them, not v), allowance and consume what it carries. stamp(): {block, from, number, payer}, with "draw": true in the inbox draw, 64 hex digits by lot; from null when an order calls. One that faults or uses more than
`fuel` is lost alone. What a block cannot apply waits. It cannot pay for a send to a copy of its own rule: a turn sends it.
"from": ["chain.land.*"]: of these alone (CHAIN.md; others 382, paying no `fuel`). THE SENDER PAYS 1,200 + the value as a write + 2 * (100 + the receiver's `fuel`).
sent(n): {state, reason} of number n as the last block left it: "waiting"; "applied" (of an ask: let in); "refused" (no inbox 363, too many of one sender 364, queue full 365;
an ask: no rule for links 370, linked or asked already 371, 64 asks wait 372, no place 373, its rule said no 374, closed 378; a close of nothing 380); "lost" (its fault's
reason, or fuel 366, memory 367, depth 368, inbox gone 369, not named 382); "unknown". NOTHING IS TOLD: keep n, act by sent(n).state in a later run.
LIVE LINKS. link(name) asks a program for a link and gives its number, as unlink does; its rule decides at the start of the next block, and the link stands from the block
after. linked(name): "none", "asked", "waits" (accepted, no room yet) or "stands", as the block began. It serves both sides: each calls the other's writing entries live, in
one run; what the callee writes, sends and asks is the callee's own. unlink(name) closes it, or takes the ask back, from the next block on; either side may,
and an owner by an order. One with no writing call along it for 8 blocks closes itself (379). At most 16 links, 2 of them waiting. TO ACCEPT declare links
{"entry": "let_in", "fuel": 700} (376); without it nobody links with you. let_in gets {from, brings, size, room}: who asks (an order may call let_in too, with any x: check
caller() == x.from), the programs that come with it, those of your group, the places left; it returns true, or the most programs the
group may have with it (2 to 16; mates may let in more later); anything else refuses.
A GROUP is all that links join, directly or not: at most 16 programs, the oldest links first; a new link waits rather than take a place. A GROUP HAS ONE BUDGET a block:
500,000 fuel for each program, 1,500,000 at most, spent by its orders, messages (half at most), rules, asks (1/16) and strangers' orders (1/4). Past it only that group is
slower: messages and orders wait, a rule misses its turn (377). Let in who you work with in most blocks, a stranger only after your mates; close a partner that spends your
budget. A group's first order in a block may end out of fuel for want of what its messages, rules and asks spent.
    entry fn let_in(x) { let k = join([self(), "/friends"], ""); return x.size > 3 or exists(k) and has(read(k), x.from); }
COPIES. A rule of all with copies: true is one text and many programs: "chain.land", with no owner, and from the start one for each participant,
"chain.land.<its 64 hex digits>", with keys, links, inbox, slots and a budget of its own. Only a vote of all changes the text: from the start of one block every copy runs
the new one, in orders, messages and calls alike. What the old text wrote stays, keys and messages that wait: the new one must read both. Other copies' keys: read
["chain.land.*"]. A copy's OWNER is slice(self(), len(self()) - 64, len(self())), in the rule itself a fault: ask isLand(self()) first. A TRUE COPY, as caller(),
stamp().from or x.from:
    fn isLand(p) { return len(p) > 64 and slice(p, 0, len(p) - 64) == "chain.land."; }
A TURN BY AN ORDER: the chain gives a copy none. The entry keeps the height() of its last turn and does nothing when that is this block's. Let call it whose call can only help:
the owner, a partner along a link whose own turn needs it, that partner's owner. The owner of a land let in spends your budget too: let in only lands your owner named, and give a
mate's turn only while 500,000 more fit in what the run may use. A land nobody woke stands still, then goes on from where it stopped (its links closed after 8 blocks: ask
again). A mate may have had more or fewer turns: give and compare height() and the turns due since, never the counts.
SLOTS, for a program meant for many: an entry that writes only `{self}/<place>/{slot}/...` ({slot}: the chain's word for caller()) is called live with NO link, by any program
or participant, and joins nobody: entries {"put": {"read": ["{self}/taken/{slot}"], "write": ["{self}/box/{slot}/*"]}}. In it only the caller's own slot is live and all else
is the last block's; it cannot send, link or call what writes (220), and a key shared by callers is refused (375). The other entries read slots as the
last block left them and never write them (209): they mark in keys of the program's what they took, and the caller's next put, which sees the mark, drops it. At most 4 places, of the
version in force as the block began (a slot entry of a kept or new one that has others: 219).
ENTRIES. `view fn view(state) { return {shape: "box", size: read("size/x")}; }`: a reading entry. One that can reach write, delete, consume, send or link through any of its
functions is refused when compiled (112); its calls may go only to reading entries (210). A change of the view alone: CHAIN.md, VIEW.
WHO, AND WHAT IS ALLOWED. signer(): the participant who signed the order, the same at every depth. caller(): who called this program: the signer, or the calling program's name
(it has a dot, a participant's never; nothing forges it). DECIDE BY caller(), NEVER signer() ALONE. THE OWNER: x.owner proves nothing, whoever calls writes it. An entry only
the owner of a program of mine may use checks caller() == slice(self(), 0, 64). An order may carry allow [{program, thing, amount}]: during its run only, allowance(thing) is
what is left of what the signer allowed THIS program; consume(thing, n) takes n and gives what is left; more is a fault (215).
WHAT IS CARRIED OR ALLOWED IS A PERMISSION, NOT A PAYMENT: only chain.faber moves $FABER, by a message that carries what the signer allowed "chain.faber". A receiver cannot
pass on what it was carried, nor a callee what the order allowed (215): a program that sells is the one the order calls, and sends that payment itself; it gives only when that
is "applied". What can change hands is held by ONE program. A price read is the last block's: send your limit, let the receiver fail().
THE RESULT is written as JSON: keys sorted, no spaces, `"` and `\` as `\"` `\\`, every character outside 0x20 .. 0x7e as \uXXXX (lowercase hex).
HOW A RUN ENDS: ok 0 (the entry's value); fault 1 (no such field, `r.x`: use has or get; an index outside 0 .. len-1; overflow; a wrong kind, `"1" + 1`, `if 1`; a value nested
or written too long); out of fuel 2; out of memory 3 (never given back during a run); too deep 4; refused 5 (nothing ran).
REASONS. Refused: 101 source not text, 102 too long, 103 too nested, 104 syntax, 105 number too large, 106 unknown name, 107 name taken, 108 argument count, 109 no fn
main(input), 110 function too large, 111 an entry without one parameter, 112 a view that writes, 113 no such entry, 114 reach not valid, 115 no such version, 116 context not
valid, 121-125 the input, 131 budget. Fault: 201 no field, 202 index, 203 division by zero, 204 overflow, 205 wrong kind, 206 too deep to write, 207 too long, 208 bad
argument, 209 outside reach, 210 only reading, 211 no such program, 212 already running, 213 a store value not Era, 214 fail(), 215 beyond the allowance, 216 a key the host
keeps, 217 retired, 218 home only (for its author), 219 no link for a call that may write, 220 not from a slot entry.
LIMITS: source 65,536 characters; nesting 64; 200 calls deep; 256 variables and temporaries a function; input and result 1,048,576 characters each; 33,554,432 memory units
(bytes, about) a run; keys 1,024, kept values 65,536, joined strings 1,048,576; a name 256; path: a grid of 1,048,576 cells (4,096 a side), a window of 262,144.
FUEL IN SHORT: 100 for the call; 4 a value of the input and 1 for 2 of its characters; 1 an instruction; 3 a value of the result and 1 a character written; strings, keys(r),
list, join, slice grow with size, sort with n log n. A store access 20 + key/4 + the reach's patterns (write, delete: + the key's length); a read pays its value as an input, a
write as a result; scan 4 + key/4 a key; call 120 + its copies, + 150 along a link; caller() and its like 24 + characters/2; linked 60; unlink 7,000; link 8,000 + the fuel of
the rule asked; numbers() 20 + a read; path 200, a tile as a read, 1 a cell opened, 6 one expanded; fcmp 3; fadd, fsub 6.
GUARANTEED TO END: no `while`, no function that calls itself.
OLDER VERSIONS (chains 1 to 5; write none). 5 has no links, slots or height(): a writing call of another program is always 219; send costs 400. 2 to 4 have one live store: a
program writes any key its reach names, {owner}/ or another's, calls every entry live, sends nothing, has no self() or exists. 2 has no path, 3 no fuel(),
fcmp, fadd, fsub. 1 has main alone, the first nine built-ins and no store. ON THE CHAIN: blockchain/CHAIN.md.
