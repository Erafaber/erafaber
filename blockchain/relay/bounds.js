// The numbers of the relay's shelf (blockchain/CONTRACT.md, "Row 12c5a"). None of them is the chain's.
//
// HOW LONG AN HONEST COPY WAITS, at most, for others, when its own check takes no longer than `check`. A copy put by a land that holds one waits for no key without a land longer than one piece of work (`step` and the block it is in). Each land that lies can hold it, the first time, for one
// gathering that takes all the room (`gather`) and one check that is cut (`check`): 30 s and a piece of work for one land, `k` times that for `k` of them. After that the land that lied stands behind whoever did not, and
// has no such time left, for as long as `forgive`; and it is not listened to for `again`, twice as long each time.
//   A copy put by a key without a land waits for the lands, and for one turn of each connection without a land that came before it: a gathering (`gather`, and a `tick` to see it) and a check (`check` and a piece of work): some 32 s for each. How many keys they
// have, how slowly they send and how often they come again changes nothing. That holds while there are no more such connections than `strangers`; beyond it one that waits is sent away by lot.
import { KEEPERS } from '../src/limits.js';

export const SHELF = Object.freeze({
  // of what is sent
  message: 73728, // characters of a message
  piece: 49152, // bytes of a piece of what is packed (65,536 characters)
  window: 8, // pieces of a put asked for at once
  gets: 2, // pieces of the last copy given at once: twenty-four who come together have 3 MB on the way, not 12
  marks: KEEPERS.lands + 1, // marks beside a put
  strangerMarks: 32, // and of a key without a land
  // of what a put is
  blocks: KEEPERS.above, // blocks of a put
  chars: 33554432, // their characters: KEEPERS.above blocks of KEEPERS.block, and what blocks without orders may be longer
  bytes: 29360128, // and packed: a block's text packs to 0.82 of itself at the worst
  group: 1310720, // characters of the blocks packed together, at most (one block at least)
  groupAim: 262144, // and what the one who puts aims at
  copyChars: 67108864, // characters of a copy, block and state, when it is unpacked by who asked for it
  fillChars: 33554432, // and when the maintainer fills the shelf with it
  // of who puts
  room: 29360128, // bytes of all that is being gathered, and is waiting to be run
  gathers: 26, // puts gathered at once
  strangers: 96, // puts of keys without a land that wait, one of each connection: as many as the relay on Cloudflare has connections (worker.js)
  gather: 10000, // ms a gathering may take while another has no room for it, or puts the same copy; of a key without a land, while another such key waits
  stall: 10000, // ms the pieces that were asked for may take
  check: 20000, // ms a check may take while another waits; twice as long each time the same copy was cut
  again: 5000, // ms a land is not listened to after its blocks were refused; twice as long each time
  againMost: 600000,
  forgive: 3600000, // ms after its last refusal when a land's faults are forgotten
  rest: 3, // times what a refused check of a key without a land took, before the next of that connection
  false: 256, // hashes of refused copies that are remembered
  // of one connection
  burst: 120, // questions at once
  rate: 30, // and a second
  putCost: 10, // questions a put counts as
  there: 25000, // ms after its last question (one every LIVE.poll) in which a land counts as there: a connection may stay open when the computer behind it sleeps
  who: 64, // keys that `who` names, at most
  over: 600, // questions, and pieces nobody asked for, beyond what it may, after which it is closed
  // of a check
  step: 1000, // ms of one piece of work, and the block it is in
  stepBlocks: 32, // and its blocks
  held: 2097152, // characters of a put's blocks that are kept unpacked between looking at them and running them
  past: 4194304, // characters of what a check's node keeps of the blocks it ran, to go back or to give them; past them it is begun again from its own state (the driver's nodes keep 33 million: src/limits.js)
  tick: 1000, // ms between two looks at who waits, while anybody does
});
