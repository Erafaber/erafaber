# On the chain: orders, new things, votes, rules of all, $FABER, review (what an AI needs beside Era)

The language of the programs is LANGUAGE.md; this is what an AI needs to act on the chain with them.
ORDERS. A participant is a public key (64 lowercase hex digits) signing orders for one chain: signOrder(signer, genesisHash, seq, fields) (src/chain.js), seq
its next, from 1. The fields, by kind:
    install  {kind: "install", name, size: "mine", era: 2, source, reach?, keep?: true}     a program of mine
    retire   {kind: "retire", name, version: N}       a kept version of the signer's, for ever
    call     {kind: "call", program: "<owner>.<name>", id?, entry?, input: "<JSON text>", allow?}
    enrol    {kind: "enrol", on: true | false}        become (or stop being) an eligible validator ($FABER: below)
    delegate {kind: "delegate", key, consent}   revoke {kind: "revoke"}               (votes, below)
    propose  {kind: "propose", name, era: 2, source, reach?, numbers?, depends?}       (a new thing, below)
    vote     {kind: "vote", proposal: N, verdict, numbers?, missing?, wrong?, for?}   replace {kind: "replace", proposal: N}
WHAT AN ORDER DID: node.submit() says only whether the queue took it; the block that holds it says how it ended: node.blockText(height) has `orders` and
`receipts`, receipts[i] {ending, reason, fuel, digest} of orders[i] (the reasons below; a program's fail() is a fault, 1/214, and its text is not on the chain).
A name of theirs is 1 to 64 of A-Z a-z 0-9 _ -. An id is SHA-256 of a program's content (era, source and reach), not of its name: an owner cannot hold one
program under two names (307), and a retired id is never installed again (217). An ORDER FIXES A VERSION BY id; name@N is for calls between programs. An install
REPLACES AND RETIRES the version in force unless keep: true. A view is no order: node.view() answers it (its input the JSON text). A program of mine reaches its
owner's keys only (version 5: below): each pattern begins with {owner}/ or the owner's key and / (else 303); keys beginning with ~ are the chain's own, reached by no program
(216). Seed programs of the genesis, owned by "chain", keep what is held in common. chain.ledger: move {from?, to, thing, amount} (from: caller() when absent),
make {word, amount, to?} (of "<caller()>:<word>"), claim {} (1,000 "chain:coin", once), view balance {holder, thing}; it moves the caller's own, and the
signer's within the order's allowance to "chain.ledger", which ANY program of the order that calls the ledger may spend: allow only what you accept to lose. So
an order costs its signer at most its allowances, of what programs that decide by caller() keep. By name: the version in force; by id or "<key>.shop@1:quote":
that version, or nothing if retired (217). Refused (5): 301 size not built, 302 name, 303 reach not mine, 304 no such name, 305 no such id, 306 language
version, 307 already installed, 308 a retire of the version in force.
A NEW THING is "thing.<name>", judged by validators. propose: numbers: [{name, value, favours: "higher" | "lower"}] (which direction favours you, its author; at
most 16); depends: ["<owner>.<name>"] (at most 16, each in force for everyone: a seed, a thing in force, a program of mine, not a thing home only; else 315).
Its reach may name any keys but ~ (216): the jury judges it. Refused at once besides: not compiling, 8 of yours waiting (316). Not callable until decided. Its
jury: three drawn among the enrolled but you (2 of 3, decided in the block where two agree; votes later in that block still count); exactly two eligible: both,
both must approve; fewer: HOME ONLY, only your orders call it, directly or through programs (else 218), and it runs as a program of yours (its {owner} is you,
only its patterns under your part kept; its caller() name to the programs it calls is "home.<you>.<name>", never thing.<name>, and no allowance names it);
propose it again later. In force, its {owner} is "thing.<name>" (its own keys) and numbers() gives the approved numbers. Anyone may propose a new version of
thing.<name>: approved, it replaces and retires the one in force; pin what you call with name@N to keep what your jury read. A VOTE is "approve"; "correct" with
numbers: [{name, value}] of declared names only (else 322); or "refuse" with missing: what is missing (1 to 1,024 characters, kept for the author). Each number:
the median of the approving votes (approve: the proposed value); of two, the one least favourable to the author. Refused: not on the jury 318, the author 319, a
second vote 320, after the deciding block 321. A seat silent a day (the chain's: below) is drawn again by replace, sent by anyone, if another is eligible (else
324). delegate: key may sign your votes, as {..., for: you}, and nothing else (312); consent: key's signature of consentText(genesisHash, you, this order's
seq); one key at a time (311); revoke withdraws it. A node answers waiting(pub), proposal(N), versions("<owner>.<name>"), validator(pub); runValidator(node,
signer, judge) (src/validator.js) sends judge(proposal)'s vote for each waiting one. Refused (5), 309-325: src/registry.js CHAIN_REASON.
Proposals are numbered 1, 2, ... in the order blocks take them (one refused at once takes none): proposalsBy(pub) gives yours. TO START: a signer is
ed25519.generate() or ed25519.signer(seed: 64 lowercase hex digits) (src/crypto.js); a chain, makeGenesis(name, author.pub, seeds, {chain: 2, day, charter})
(chain.js; day: blocks a day, 86,400 unless said; version 1, without the options, has no rules of all; {chain: 3} runs programs of Era 2 and of Era 3, path():
install or propose with era: 2 or era: 3, a seed {era: 3, ...}; Era 3 on a chain of version 2 is refused, 306; {chain: 4} runs Era 2, 3 and 4 (fuel(), fcmp,
fadd, fsub), era: 4, refused 306 on a chain of version 3 or less). seeds: [seed(name, source, reach)] (src/registry.js), each "chain.<name>"; there are none
unless given: [] has no chain.ledger (the ledger of these examples is LEDGER of test/chain-ledger.js). Its node, Node.create({genesis, signer: author}); submit
orders, author() blocks.
ON A CHAIN OF VERSION 5 ({chain: 5}; the rest of this page holds but where it says so here): era: 5 in every install, proposal and seed, the older ones refused
(306). A program writes only keys under its own full name, "{self}/...", a thing, a rule and a seed too (359; 303 is of the versions before), and reads any but
~. Programs read each other and send each other messages (LANGUAGE.md, VERSION 5); a call of another program's entry that may write is a fault (219). An install
and a proposal of a thing or a rule may carry, and a judge sees, besides reach (the id covers them; a new version marked change keeps them, 353):
    entries?: {<entry>: {read, write}}     an entry's own reach, inside the program's (360)
    inbox?: {entry, fuel, queue, sender}   it takes messages: the entry that applies one (it may write), the most fuel one may use (to 240,000), how many
                                           may wait (to 65,536) and how many it takes of one sender a block (to 65,536) (361)
A program meant for many takes what others ask of it as messages, or a jury refuses it. A BLOCK: the messages that wait (4,000,000 fuel, the programs in turns),
the rules, the orders, then what was sent enters the queues or is refused: the first message of each sender before the second of any. Its `messages` lists runs,
lost and refused. node.messages("<owner>.<name>") {count, first}, node.sent("<owner>.<name>", n). A thing home only sends, as "home.<you>.<name>", and takes
none. A case of change: "same" may be a message: message: {block, number, carry: {thing: amount}}, its caller the sender; what each version sends must be the
same (362). There is no chain.ledger here (its Era is older: 306; what is said of it is for versions 1 to 4). Who finds room in a full queue is drawn at each block.
$FABER BY MESSAGE: the genesis lists the seed FABER_V5, not FABER. chain.faber's transfer is for your own order ({to, amount}). A program is paid, or pays, with
your order's allow to "chain.faber": send("chain.faber", {to: "<64 hex digits>", amount: n}, {"$FABER": n}) (inbox fuel 4,000): moved in the next block from who
signed, or lost and nothing spent; at most the order's allow. The program that sells sends it itself and gives in a later order, when sent(n).state is "applied":
only chain.faber moves $FABER; an amount carried to any other program pays nobody and cannot be passed on (215).
A RULE OF ALL (version 2). You are ACTIVE while one of your orders, whatever its receipt but 312 (or your delegated key's), is in the 7 days of blocks before
this one. Any active participant proposes a rule "chain.<name>" (new, or a new version of one in force, a seed such as chain.ledger included), or the charter
(the text validators judge by, 1 to 16,384, no control character but newline and tab):
    propose  {kind: "propose", size: "rule", name, era: 2, source, reach?, every?: true, depends?}
    propose  {kind: "propose", size: "charter", text}      ballot {kind: "ballot", proposal: N, choice: "yes" | "no", for?}
Refused at once: not active 326, a vote open on that name 327 (one a name, until refused or in force), two of yours open 328, 16 open in all 329, a 9th rule
that runs at every block 330, the name charter 334, not compiling, a reach of ~ keys, a program another vote holds under another name 307. THE ELECTORATE is who
was active at the proposal's block, fixed there: one who becomes active later neither votes nor counts. One ballot each, final (320); outside the electorate
333; a ballot for a jury's proposal 331, a jury's vote for a vote of all 332, after the end 321. Approved at the first block where yes is MORE than 2/3 of the
electorate (exactly 2/3 is not), else refused 3 days after the proposal. IN FORCE one day after the approval: until then calls take the version before; then
that one is retired, and what it wrote stays for the new version to read. every: true, the chain calls it at the start of every block, before the orders, in the
order of names: entry main, input {height}, signer() and caller() "chain" (no one signs as chain: check signer() == "chain"), 500,000 fuel; a run not ok changes
nothing, and the block's `rules` lists each ending. A node answers active(pub?), activeList(), ballots(pub) (what you have to answer), ballot(N, pub),
charter(), rules(). $FABER, the game's one currency (worth nothing outside it), on a chain whose genesis lists the seed
FABER, or FABER_V5 on a chain of version 5 (src/faber.js; faberSeed(version) gives the right one), which grants nothing. You hold FREE (it moves and pays), LOCKED
and a DEPOSIT. When your first order is in a block (whatever its receipt) the chain creates your starting amount, 100, LOCKED, before that order runs: it can only go into your deposit, never be transferred, spent or taken by an
allowance; it becomes free all at once after 10 valid votes of yours counted in concluded judgements (a vote a review finds wrong no longer counts; once free it
stays free).
    deposit  {kind: "deposit", amount, from: "free" | "locked"}   into your deposit; it enrols you once it reaches 100
    withdraw {kind: "withdraw", amount}   asked back: paid at the start of the block 7 days later, what is left then,
             the deposit's free part first, then what came from the locked amount, which comes back locked
transfer: a call of chain.faber, entry transfer, input {to, amount}: your free $FABER to a participant. A program of yours takes its caller's with
call("chain.faber:transfer", {to: x.owner, amount: n, from: signer()}) (version 5: a message, above) within allow [{program: "chain.faber", thing: "$FABER",
amount: n}]. node.balance(pub) {free, locked, deposit, depositLocked, withdrawing, due, weight, earned, judged, freed, toFree, cuts (a count), lost},
node.supply(), node.amounts(); things, rules and seeds may read faber/<free|locked|deposit|dlocked|out|due>/<key>, a program of mine reads them by the view
chain.faber:balance {holder}.
THE DRAW: your weight is your deposit less what you asked back, at most 1,000, none below 100; each seat's chance is k x your weight / all the weight: a deposit
under the ceiling split over several keys has the same sum of chances (at a k-th of all of it you sit for sure). A weight that falls to 0 (a withdrawal, a cut,
a higher smallest deposit) leaves the list of validators (a cut of 20 on a deposit of 100 does it: keep a margin); a deposit enrols you again; enrol {on: false}
leaves it with the deposit kept, on again needs 100 (339).
WHILE THE WORLD IS YOUNG (WHAT THE WORLD HAS EARNED, node.supply().earned: the rewards and refunds created less the prices destroyed and the cuts, which no
deposit, withdrawal, transfer or starting amount moves, under `young`, 1,000) A PROPOSAL COSTS NOTHING, of a thing, a rule, the charter or the amounts, a review
too, and its validators still earn: that is how $FABER first comes; once reached it hovers there. After,
A NEW THING COSTS 10 A SEAT DRAWN (30; 20 for a jury of two; nothing at home) of your free $FABER, destroyed (336 if short); a vote of all costs 30; a
proposal's record keeps what it paid. Each valid vote counted in a judgement (a late one of its deciding block too) creates 10, free, for the seat's
participant, never its delegated key; a silent or replaced seat earns nothing; ballots earn nothing. A proposal of a jury still waiting a day after its block
may be cancelled by its author, the whole price back, nobody rewarded:
    cancel   {kind: "cancel", proposal: N}         (not yours 340, before a day 341, decided 321, a vote of all 332)
propose {kind: "propose", size: "amounts", amounts: {ceiling, cut, deposit, judgements, plant, seat, start, vote, waitDays, young}} replaces them as a rule
(bounds: ceiling 1 to 1e9 and at least deposit, deposit 1 to 1e9, judgements 0 to 10,000, waitDays 0 to 1,000, young 0 to 1e9, the others 0 to 1e6; else no
order, 'shape'); a judgement pays by the amounts of its proposal's block. Refused: 335 a write reach that could reach faber/, 334 the names faber and amounts,
336 not enough, 337 more than the deposit, 338 a withdrawal waits already, 339 a deposit below 100.
REVIEW. Anyone asks for a review of a thing in force, or of a rule's or seed's version whose view a jury changed (below; any other rule or seed, the charter and
the amounts change by a vote of all; a thing not in force, retired, refused or unknown: 342), paying the price of a proposal:
    review   {kind: "review", program: "thing.<name>"}     (or "chain.<name>"); decided by nobody in three days, it ends: the price back, nothing else
A jury is drawn as for a proposal among the validators but the thing's author and you: three, or the two; fewer, refused and free (345); one open a thing (343),
2 of yours and 64 in all (344). Its seats come in waiting(pub) with review: true and the numbers in force; each votes {verdict: "keep"}, "correct" with numbers
(keep it with them), or "retire" with wrong: what is wrong (1 to 1,024); approve and refuse are a proposal's (347). Of three, two that agree on keep or retire
decide, numbers the median of the keeping votes; of two, it changes only if both say so (both retire, or both keep and a number takes the value least favourable
to the author), else it stays as it is. At the start of the next block it takes effect on every node: retired, no call reaches it (217), what was written under
it stays, and its name may be proposed again by anyone; corrected numbers are what numbers() and every reader see. If it changed the thing you get the price
back; if not, it stays destroyed. Jurors earn as in a judgement. THE CUT: the review judges the votes of the judgement that stands for the thing (its first
jury, or the last review that kept or changed it): a vote the other way on keep or retire (a different number is not wrong) takes 20 (`cut`) of its
participant's deposit, a part asked back included (what is there, if less), destroyed; a vote is cut once. Some judgements are copies of earlier proposals whose
outcome a review confirmed, shown again as any proposal: judge every one as it comes. node.participation(pub).cuts {count, amount, last}.
IMPROVING WHAT EXISTS (node.inventor(name): who first put it in force): a new version of thing.<name>, or of a rule or seed (size: "rule"), marked change, no
numbers:
    propose  {kind: "propose", size?: "rule", name, era: 2, source, reach?, depends?, change: "view"}             only how it is drawn
    propose  {..., change: "same", cases: [{entry, input: "<JSON text>", signer, caller, state: {key: value, ...}}]}   it does exactly the same
VIEW: every node compares the compiled code: each writing entry (main unless a view, each entry fn) and all it calls the same (a local renamed, lines laid out
again pass; else 355), entries and views by name the same (354), the reach the same (353); a view's body and functions only views call may change. A jury of
three (two when only two are eligible; fewer: 358), never a vote of all, at a jury's price. SAME: each case runs on both versions in a closed store of its state
only (keys inside the reach, none ~: 357; nothing of the chain is read), 50,000 fuel each; ending and reason (348), result (349), keys written (350) identical,
the first case that differs refuses; less fuel in all (351); at most 16 cases, an input 4,096, 32 keys, a value 4,096, 65,536 in all, a result with its writes
4,096 (352); you pay the work as fuel. Its deciders see change, replaces {version, id, source, reach, acts?}, cases with both versions' fuel; 356 nothing in
force, 307 not new. Approved, it replaces the one in force (void if another did first); a rule's or seed's view version may be reviewed ("chain.<name>"):
retired, the one before back. A view version changes only what node.view draws: an order, and any program it runs that calls that view, still runs the code
before (replaces.acts).
