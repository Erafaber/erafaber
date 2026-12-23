# On the chain: orders, new things, votes, rules of all, $FABER, review (what an AI needs beside Era)

The language of the programs is LANGUAGE.md; this is the newest chain version, 8 (older: OLDER CHAINS). TO START (paths from blockchain/):
    import { ed25519 } from './src/crypto.js'; import { makeGenesis, genesisHash, signOrder } from './src/chain.js';
    import { Node } from './src/node.js'; import { faberSeed } from './src/faber.js'; import fs from 'node:fs';
    const me = await ed25519.generate(), charter = fs.readFileSync('CHARTER.md', 'utf8');
    const genesis = makeGenesis('my chain', me.pub, [faberSeed(6)], { chain: 8, day: 86400, charter });
    const node = await Node.create({ genesis, signer: me }), chain = genesisHash(genesis);
    const send = async (fields) => node.submit(await signOrder(me, chain, await node.nextSeq(me.pub), fields));
    await send({ kind: 'install', name: 'box', size: 'mine', era: 6, reach: { write: ['{self}/*'] },
      source: 'entry fn put(x) { write(join([self(), "/x"], ""), x); return x; } view fn got(x) { return read(join([self(), "/x"], "")); } fn main(x) { return 0; }' });
    await node.author(); await send({ kind: 'call', program: me.pub + '.box', entry: 'put', input: '7' }); await node.author();
    (await node.view(me.pub + '.box', 'got', 'null')).result     // '7'
ORDERS. A participant is a public key (64 lowercase hex digits; ed25519.signer(seed) gives a promise of one from such a seed) signing orders for one chain, seq its next,
from 1. The fields, by kind:
    install  {kind: "install", name, size: "mine", era: 6, source, reach?, entries?, inbox?, links?, keep?: true}   a program of mine
    unlink   {kind: "unlink", name, with: "<owner>.<name>"}   closes the live link of your program `name` ("chain.<rule>": of your copy of it), or takes back its ask (380: none)
    retire   {kind: "retire", name, version: N}   a kept version of the signer's, for ever
    call     {kind: "call", program: "<owner>.<name>", id?, entry?, input: "<JSON text>", allow?}
    enrol    {kind: "enrol", on: true | false}   become (or stop being) an eligible validator ($FABER: below)
    delegate {kind: "delegate", key, consent}   revoke {kind: "revoke"}   (votes, below)
    propose  {kind: "propose", name, era: 6, source, reach?, entries?, inbox?, links?, numbers?, depends?}   (a new thing, below)
    vote     {kind: "vote", proposal: N, verdict, numbers?, missing?, wrong?, for?}   replace {kind: "replace", proposal: N}
WHAT AN ORDER DID: node.submit() says only whether the queue took it; node.blockText(height) how it ended: receipts[i] {ending, reason, fuel, digest} of orders[i] (a
program's fail() is a fault, 1/214, and its text is not on the chain). A name of theirs is 1 to 64 of A-Z a-z 0-9 _ -. An id is
SHA-256 of all a program declares (era, source, reach, entries, inbox, links, copies), not of its name: an owner cannot hold one program under two names (307), and a
retired id is never installed again (217). An ORDER FIXES A VERSION BY id; name@N is for calls between programs. An install REPLACES AND RETIRES the version in force unless
keep: true; its links are its name's, and stay. A view is no order: node.view() answers it. A program writes only keys under its own full name (359) and reads any but ~,
the chain's own (216). WHAT IT DECLARES beside reach, all shown to a judge:
    entries: {<entry>: {read, write}}   an entry's own reach, inside the program's (360); with {slot}, a slot entry (375)
    inbox: {entry, fuel, queue, sender, from?}   it takes messages: the entry that applies one, the most fuel one may use (to 240,000), how many may wait and how many
      it takes of one sender a block (to 65,536 each) (361). from: whose, 1 to 16 full names or beginnings up to a dot and * (["chain.land.*"]), {self} and, if it has
      an owner, {owner} for the key (none: anyone's); others are refused (382) before they take a place or fuel of its. A key is free and has a copy
      of each rule with copies: "chain.land.*" is as safe as what that text sends
    links: {entry, fuel}   it accepts live links: the entry that decides, and its fuel (to 20,000) (376); none: none
A BLOCK: asks for links are decided and messages applied, a group at a time (4,000,000 fuel: half first for groups made only of rules and their copies, the rest for
all others; each has what the other leaves); the rules; the orders; then what was sent queues or is refused (the first of each owner before the second of any; a full
queue's room is drawn each block), and links stand, wait or close. It tells `messages` {runs, lost, refused}, `links` {answers, stand, wait, refused, closed}. Ask (await)
node.messages(name) {count, first}, node.sent(name, n), node.link(a, b) {state, used, ...}, node.links(name) {group, stands, waits, asks}. Each group of linked programs
has its own budget (LANGUAGE.md): an order past it waits in the queue, with all you signed after it, so sign an unlink before more work; one that a whole budget cannot
hold ends out of fuel, and so may the first of its group when messages, rules and asks left it too little for 8 blocks. A genesis may name others: programFuel (500,000 a
program), groupFuel (1,500,000 a group). Refused (5): 301 size not built, 302 name, 304 no such name, 305 no such id, 306 language version, 307 already installed, 308 a
retire of the version in force. A program meant for many takes what others ask of it by message or by a slot for each caller, or a jury refuses it.
$FABER BY MESSAGE: the genesis lists faberSeed(6) (on 5, FABER_V5). chain.faber's transfer is for your own order ({to, amount}). A program is paid, or pays, with your
order's allow to "chain.faber": send("chain.faber", {to: "<64 hex digits>", amount: n}, {"$FABER": n}) (inbox fuel 4,000): moved in the next block from who signed, or lost
and nothing spent. The program that sells sends it itself and gives in a later order, when sent(n).state is "applied": only chain.faber moves $FABER, so an order that
allows it to another program is no order ("shape").
A NEW THING is "thing.<name>", judged by validators. propose: numbers: [{name, value, favours: "higher" | "lower"}] (which direction favours you, its author; at most 16);
depends: ["<owner>.<name>"] (at most 16, each in force for everyone: a seed, a thing in force, a program of mine, not a thing home only; else 315). Refused at once besides:
not compiling, 8 of yours waiting (316). Not callable until decided. Its jury: three drawn among the enrolled but you (2 of 3, decided in the block where two agree; votes
later in that block still count); two eligible: both must approve; fewer: HOME ONLY, only your orders call it, directly or through programs (else 218); it
runs as "home.<you>.<name>", sends as that, takes no message and no link, and no allowance names it; propose it again later. In force, its {owner} is "thing.<name>" and
numbers() gives the approved numbers. Anyone may propose a new version of thing.<name>: approved, it replaces and retires the one in force; pin what you call with name@N to
keep what your jury read. A VOTE is "approve"; "correct" with numbers: [{name, value}] of declared names only (else 322); or "refuse" with missing: what is missing (1 to
1,024 characters). Each number: the median of the approving votes (approve: the proposed value); of two, the one least favourable to the author. Refused: not on the jury
318, the author 319, a second vote 320, after the deciding block 321. A seat silent a day (genesis `day`, in blocks) is drawn again by replace, sent by anyone, if another is
eligible (else 324). delegate: key may sign your votes, as {..., for: you}, and nothing else (312); consent: key's signature of consentText(genesisHash, you, this order's
seq); one key at a time (311); revoke withdraws it. A node answers waiting(pub), proposal(N), proposalsBy(pub), versions("<owner>.<name>"), validator(pub);
runValidator(node, signer, judge) (src/validator.js) sends judge(proposal)'s vote for each waiting one. Refused (5), 309-325: src/registry.js CHAIN_REASON.
OLDER CHAINS run only programs of their own time (306): {chain: 7} has no from; {chain: 6} no copies; {chain: 5} Era 5, no links, groups or slots; {chain: 4}
Era 2 to 4, {chain: 3} Era 2 and
3, {chain: 2} Era 2: no messages, a program of mine reaches its owner's keys, {owner}/... (303), a thing any the jury lets it; version 1, without options, has no charter
and no rules of all. Seeds are [seed(name, source, reach)] (src/registry.js; a 4th and 5th argument: era, {entries, inbox, links, copies}), each "chain.<name>";
[] has no chain.ledger, the ledger of goods of versions 2 to 4 (test/chain-ledger.js), whose allowance any program of the order may spend.
A RULE OF ALL. You are ACTIVE while one of your orders, whatever its receipt but 312 (or your delegated key's), is in the 7 days of blocks before this one. Any active
participant proposes a rule "chain.<name>" (new, or a new version of one in force, a seed too), or the charter (the text validators judge by, 1 to 16,384, no control
character but newline and tab):
    propose  {kind: "propose", size: "rule", name, era: 6, source, reach?, entries?, inbox?, links?, copies?: true, every?: true, depends?}
    propose  {kind: "propose", size: "charter", text}   ballot {kind: "ballot", proposal: N, choice: "yes" | "no", for?}
Refused at once: not active 326, a vote open on that name 327 (one a name), two of yours open 328, 16 open in all 329, a 9th rule that runs at every block 330, the name
charter 334, not compiling, a reach of ~ keys, a program another vote holds under another name 307. THE ELECTORATE is who was active at the proposal's block.
One ballot each, final (320); outside the electorate 333; a ballot for a jury's proposal 331, a jury's vote for a vote of all 332, after the end 321. Approved at the first
block where yes is MORE than 2/3 of the electorate, else refused 3 days after the proposal. IN FORCE one day after the approval, in orders, messages and calls alike;
then the one before is retired; what it wrote stays. every: true, the chain calls it at the start of every block, in the order of names: entry main, input {height},
signer() and caller() "chain" (no one signs as chain: check signer() == "chain"), 500,000 fuel; a run not ok changes nothing, and the block's `rules` lists each ending.
copies: true (a seed's too, never with every): each participant has a copy (LANGUAGE.md, COPIES), "chain.<name>.<its 64 hex digits>", from the start; nothing is stored or
paid for it until someone makes it act. Nobody installs, retires, proposes, depends on or reviews a copy, only the rule; all else, node's reads too, takes that name. A new
version says copies as the one in force does (381). A node answers active(pub?), activeList(), ballots(pub) (what you have to answer), ballot(N, pub), charter(), rules().
$FABER, the game's one currency (worth nothing outside it), is on a chain whose genesis lists its seed (above) and grants nothing. You hold FREE (it moves and pays), LOCKED
and a DEPOSIT. When your first order is in a block (whatever its receipt) the chain creates your starting amount, 100, LOCKED, before that order runs: good only for
your deposit, it becomes free all at once after 10 valid votes of yours counted in concluded judgements (a vote a review finds wrong no longer
counts).
    deposit  {kind: "deposit", amount, from: "free" | "locked"}   into your deposit; it enrols you once it reaches 100
    withdraw {kind: "withdraw", amount}   asked back: paid at the start of the block 7 days later, what is left then,
      the deposit's free part first, then the locked part, which comes back locked
transfer: a call of chain.faber, entry transfer, input {to, amount}: your free $FABER to a participant. (On chains 2 to 4 a program takes its caller's live, by
call("chain.faber:transfer", {to, amount: n, from: signer()}) within allow [{program: "chain.faber", thing: "$FABER", amount: n}].) node.balance(pub) {free, locked,
deposit, depositLocked, withdrawing, due, weight, earned, judged, freed, toFree, cuts (a count), lost}, node.supply(), node.amounts(); a program reads
faber/<free|locked|deposit|dlocked|out|due>/<key>, or calls the view chain.faber:balance {holder}.
THE DRAW: your weight is your deposit less what you asked back, at most 1,000, none below 100; each seat's chance is k x your weight / all the weight: a deposit under the
ceiling split over several keys has the same sum of chances. A weight that falls to 0 (a withdrawal, a cut, a higher smallest deposit) leaves the list of validators (a cut
of 20 on a deposit of 100 does it: keep a margin); a deposit enrols you again; enrol {on: false} leaves it with the deposit kept, on again needs 100 (339).
WHILE THE WORLD IS YOUNG (WHAT THE WORLD HAS EARNED, node.supply().earned: the rewards and refunds created less the prices destroyed and the cuts, under `young`, 1,000) A
PROPOSAL COSTS NOTHING, of any kind, a review too, and its validators still earn. After, A NEW THING COSTS 10 A SEAT DRAWN (30; 20 for a
jury of two; nothing at home) of your free $FABER, destroyed (336 if short); a vote of all costs 30; a proposal's record keeps what it paid. Each valid vote counted in a
judgement (a late one of its deciding block too) creates 10, free, for the seat's participant, never its delegated key; a silent or replaced seat and ballots
earn nothing. A proposal of a jury still waiting a day after its block may be cancelled by its author, the whole price back, nobody rewarded:
    cancel   {kind: "cancel", proposal: N}   (not yours 340, before a day 341, decided 321, a vote of all 332)
propose {kind: "propose", size: "amounts", amounts: {ceiling, cut, deposit, judgements, plant, seat, start, vote, waitDays, young}} replaces them as a rule (bounds: ceiling
1 to 1e9 and at least deposit, deposit 1 to 1e9, judgements 0 to 10,000, waitDays 0 to 1,000, young 0 to 1e9, the others 0 to 1e6; else no order, 'shape'); a judgement pays
by the amounts of its proposal's block. Refused: 335 a write reach that could reach faber/, 334 the names faber and amounts, 336 not enough, 337 more than the deposit, 338
a withdrawal waits already, 339 a deposit below 100.
REVIEW. Anyone asks for a review of a thing in force, or of a rule's or seed's version whose view a jury changed (below; any other rule or seed, the charter and the amounts
change by a vote of all; a thing not in force: 342), paying the price of a proposal:
    review   {kind: "review", program: "thing.<name>"}   (or "chain.<name>"); undecided in three days, it ends: the price back, nothing else
A jury is drawn as for a proposal among the validators but the thing's author and you: three, or the two; fewer, refused and free (345); one open a thing (343), 2 of yours
and 64 in all (344). Its seats come in waiting(pub) with review: true and the numbers in force; each votes {verdict: "keep"}, "correct" with numbers (keep it with them), or
"retire" with wrong: what is wrong (1 to 1,024); approve and refuse are a proposal's (347). Of three, two that agree on keep or retire decide, numbers the median of the
keeping votes; of two, it changes only if both say so (both retire, or both keep and a number takes the value least favourable to the author). It takes
effect at the start of the next block: retired, no call reaches it (217), what was written under it stays, and its name may be proposed again by anyone;
corrected numbers are what numbers() and every reader see. The price is back if the thing changed, else destroyed. Jurors earn as in a judgement.
THE CUT: the review judges the votes of the judgement that stands for the thing (its first jury, or the last review that kept or changed it): a vote the other way on keep or
retire (a different number is not wrong) takes 20 (`cut`) of its participant's deposit, a part asked back included (what is there, if less), destroyed; a vote is cut once.
Some judgements are copies of earlier proposals whose outcome a review confirmed, shown again as new: judge every one as it comes. node.participation(pub).cuts
{count, amount, last}.
IMPROVING WHAT EXISTS (node.inventor(name): who first put it in force): a new version of thing.<name>, or of a rule or seed (size: "rule"), marked change, no numbers:
    propose  {kind: "propose", size?: "rule", name, era: 6, source, reach?, ..., change: "view"}   only how it is drawn
    propose  {..., change: "same", cases: [{entry, input: "<JSON text>", signer, caller, state: {key: value, ...}}]}   it does exactly the same
VIEW, of the compiled code: each writing entry (main unless a view, each entry fn) and all it calls the same (else 355; a renamed local passes), entries
and views by name the same (354), all it declares the same (353); a view's body and functions only views call may change. A jury of three (two when only two are eligible;
fewer: 358), never a vote of all, at a jury's price. SAME: each case runs on both versions in a closed store of its state only (keys inside the reach, none ~: 357; nothing
of the chain is read; it may name height, links: {<name>: "stands" | "waits" | "asked"} and, for a message, message: {block, number, carry}; copy: a participant, whose copy
of the rule it runs as), 50,000 fuel each; what each sends, asks and closes (362), ending and reason (348), result (349), keys written (350) identical, the first case that
differs refuses; less fuel in all (351); at most 16 cases, an input 4,096, 32 keys, a value 4,096, 65,536 in all, a result with its writes 4,096 (352); you pay the work.
Its deciders see change, replaces {version, id, source, reach, acts?}, cases with both versions' fuel; 356 nothing in force, 307 not new. Approved, it replaces the one in
force (void if another did first); a rule's or seed's view version may be reviewed ("chain.<name>"): retired, the one before back. A view version changes only what
node.view draws: an order, and any program it runs that calls that view, still runs the code before (replaces.acts).
