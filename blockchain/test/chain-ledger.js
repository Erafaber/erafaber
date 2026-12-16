// The seed program of the proof (blockchain/CONTRACT.md, "What a program may do with what is
// another's"): a ledger written in Era, installed at block 0 by the genesis of the tests' chains,
// owned by the chain ("chain.ledger"), with a reach of its own over chain/ledger/ and chain/claimed/.
// What several participants hold in common is kept here, and taken only by its rules (in the source,
// for a judge to read). The same module in Node and in a browser.

import { seed } from '../src/registry.js';

export const LEDGER_SOURCE = `// ledger: the balances of named things, held by participants and by programs. A seed program of
// the chain, owned by the chain ("chain.ledger"), the same for everyone. Its rules, for a judge:
// R1. A balance is the key chain/ledger/<length of the holder>/<holder>/<thing>: a whole number
//     above 0, absent when 0. The holder's length written before it gives every (holder, thing) a
//     key of its own ("a/b" with "c" and "a" with "b/c" are two keys). A holder and a thing are 1 to
//     256 characters. A holder is a participant (64 hex digits) or a program ("<owner>.<name>").
// R2. Only move takes from a balance, and it takes from "from" only when
//     (a) from is the immediate caller, caller(): a participant calling the ledger directly moves
//         their own; a program moves its own balance; or
//     (b) from is the signer, signer(), and the caller is a program: the amount is consumed from
//         the allowance the signer gave this ledger for that thing in the order; consume faults when
//         more than is left, and then nothing of the run is kept.
//     Anything else ends the run with fail. So no sequence of calls in one order takes from a
//     participant more than they moved by calling the ledger directly or allowed it in the order.
// R3. Things are made only by make, named after their maker, "<caller()>:<word>", into any holder;
//     and by claim: 1,000 "chain:coin" once to each participant, who calls the ledger directly.
// R4. A move or a make of less than 1, or a balance that would fall below 0, ends the run with fail.
fn key(holder, thing) {
  if len(holder) < 1 or len(holder) > 256 or len(thing) < 1 or len(thing) > 256 { fail("a holder and a thing are 1 to 256 characters"); }
  return join(["chain/ledger/", len(holder), "/", holder, "/", thing], "");
}
fn held(holder, thing) {
  let b = read(key(holder, thing));
  if b == null { return 0; }
  return b;
}
fn add(holder, thing, n) {
  let k = key(holder, thing);
  let b = read(k);
  if b == null { b = 0; }
  if b + n < 0 { fail("not enough"); }
  if b + n == 0 { delete(k); } else { write(k, b + n); }
  return b + n;
}
view fn main(x) { return held(x.holder, x.thing); }
view fn balance(x) { return held(x.holder, x.thing); }
entry fn move(x) {
  if x.amount < 1 { fail("move 1 or more"); }
  let from = get(x, "from", caller());
  if from != caller() {
    if from != signer() { fail("the ledger takes only the caller's own, or the signer's within the allowance"); }
    consume(x.thing, x.amount);
  }
  add(from, x.thing, 0 - x.amount);
  return add(x.to, x.thing, x.amount);
}
entry fn make(x) {
  if x.amount < 1 { fail("make 1 or more"); }
  let maker = caller();
  return add(get(x, "to", maker), join([maker, ":", x.word], ""), x.amount);
}
entry fn claim(x) {
  if caller() != signer() { fail("a participant claims calling the ledger directly"); }
  let k = join(["chain/claimed/", signer()], "");
  if read(k) != null { fail("claimed already"); }
  write(k, 1);
  return add(signer(), "chain:coin", 1000);
}
`;

export const LEDGER_REACH = { write: ['chain/claimed/*', 'chain/ledger/*'] };
/** The ledger as the genesis lists it. */
export const LEDGER = seed('ledger', LEDGER_SOURCE, LEDGER_REACH);
/** Its full name, as orders, allowances and programs name it. */
export const LEDGER_NAME = 'chain.ledger';
/** The common coin of the tests' chains: claimed from the ledger. */
export const COIN = 'chain:coin';
/** The key of a balance (rule R1). */
export const balanceKey = (holder, thing) => 'chain/ledger/' + holder.length + '/' + holder + '/' + thing;
/** An allowance to the ledger of `amount` coins, as an order carries it. */
export const allowCoins = (amount) => [{ amount, program: LEDGER_NAME, thing: COIN }];
