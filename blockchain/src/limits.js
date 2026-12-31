// The limits of the box: fixed numbers of the chain, Era version 1. The caller of the box cannot
// raise any of them: a budget above a limit is refused, a program or an input over a limit is
// refused before it runs, with the same reason code in every engine. A change of any number here
// is a new version of the box, never an edit of this one (blockchain/CONTRACT.md).
//
// No budget reaches a host limit: with the memory prices of prices.js the largest list the
// memory limit allows is about one million elements (the host allows 4,294,967,295); the box
// makes no strings of its own (the longest strings are the input and the result, each at most
// 1,048,576 characters; V8 holds 536,870,888); records are the box's own sorted arrays, not host
// Maps (V8 holds about 16.7 million entries); and nothing of the box recurses on the host's stack
// deeper than NESTING levels (the machine keeps its own stack of DEPTH frames).

export const LIMITS = Object.freeze({
  version: 1,
  source: 65536, // characters of a program's source
  nesting: 64, // nesting of the source (expressions and blocks), and of input and result values
  depth: 200, // calls inside one another; one more is the ending "too deep"
  slots: 256, // registers of one function: variables, hidden loop slots and temporaries
  params: 16, // parameters of one function
  fuel: 10000000, // fuel of one call, in units of prices.js
  memory: 33554432, // memory of one call, in units of prices.js (one unit bounds one byte)
  input: 1048576, // characters of the input text
  result: 1048576, // characters (ASCII bytes) of the result text
});

/**
 * The limits of Era version 2: every limit of version 1, unchanged, and those of the store, of
 * declared reach and of calls between programs. Version 1 programs keep LIMITS.
 */
export const LIMITS_V2 = Object.freeze({
  ...LIMITS,
  version: 2,
  key: 1024, // characters of a key of the store (and of a prefix given to scan)
  value: 65536, // characters of a value kept in the store, in its canonical text
  string: 1048576, // characters of a string the box makes (join, slice)
  reach: 32, // patterns in each list of a declaration of reach (read, write)
  target: 256, // characters of the name of a call: name, @version, :entry
  allowances: 16, // allowances a run is given (the signer's, in the order): program, thing, amount
  thing: 256, // characters of the name of a thing in an allowance
});

/**
 * The limits of Era version 3: every limit of version 2, unchanged, and those of the path search built
 * into the box (path(grid, ask), paths.js). Version 1 and 2 programs keep theirs.
 */
export const LIMITS_V3 = Object.freeze({
  ...LIMITS_V2,
  version: 3,
  window: 262144, // cells of a search window (and the most cells a search expands)
  grid: 1048576, // cells of a grid (columns x rows), at most 4,096 a side
  side: 4096, // columns or rows of a grid
  // units of a cell side, for the points of a path. A line of sight decides each step by bx * adz - bz * adx
  // (paths.js line), where bx and bz are at most cols * unit and rows * unit, and adx and adz below them: with
  // cols * rows <= grid (2^20) and unit <= 2^16, each product is below 2^20 * 2^32 = 2^52, so the decision is exact
  // (it was 1,048,576 until delivery chain-game-work, where a product could pass 2^53 and round)
  unit: 65536,
  pass: 16, // cell values a walker passes besides none
  smooth: 64, // waypoints a smoothing looks ahead
  cost: 4194304, // the cost of a straight step, and of a diagonal one
  weight: 4000, // the weight of the estimate, in thousandths
});

/**
 * The limits of Era version 4: every limit of version 3, unchanged, and the bound of the exponent of a decimal of the
 * built-ins fcmp, fadd and fsub (doubles.js): [m, k] stands for m / 2^k, |k| at most `exponent`, so k + 1 and k - 1
 * stay exact integers. Version 1 to 3 programs keep theirs.
 */
export const LIMITS_V4 = Object.freeze({
  ...LIMITS_V3,
  version: 4,
  exponent: 1099511627776, // 2^40
});

/**
 * The chain's numbers for proposals and validators (blockchain/CONTRACT.md, delivery 4): fixed
 * numbers of the chain, not of the box (no program sees them). A change of any of them is a new
 * version of the chain, never an edit of this one.
 */
export const JUDGE = Object.freeze({
  day: 86400, // a day in blocks (a block a second): a drawn validator silent this long may be replaced
  jury: 3, // validators drawn for a new thing when three or more are eligible besides its author
  numbers: 16, // numbers a proposal declares (and a vote corrects)
  depends: 16, // programs a proposal names as those it depends on
  text: 1024, // characters of what a refusing vote says is missing
  pending: 8, // proposals of one author waiting for their jury at once
  validators: 65536, // participants enrolled as validators at once (a draw reads every one of them)
});

/**
 * The chain's numbers for a rule of all (blockchain/CONTRACT.md, delivery 5; chain version 2). The
 * length of a day is the genesis's own (`day`, RULES.day when none is given): every length of time
 * below is a number of days of that chain, so a test chain with a short day runs a vote of three
 * days in a few dozen blocks. A change of any of them is a new version of the chain.
 */
export const RULES = Object.freeze({
  day: 86400, // a day in blocks (a block a second): the genesis's day when it names none
  maxDay: 4294967296, // the longest day a genesis may name (so 7 days of it stay an exact integer)
  activeDays: 7, // a participant is active while one of its orders is in the last 7 days of blocks
  voteDays: 3, // a vote of all lasts at most 3 days of blocks
  delayDays: 1, // an approved rule comes into force 1 day after the vote ended
  openPer: 2, // votes of all one participant has proposed that are open at once
  open: 16, // votes of all open at once, in all (from the proposal until refused or in force)
  every: 8, // rules that run by themselves at every block, in force or proposed, at most
  fuel: 4000000, // the fuel of a block set aside for the rules that run by themselves
  share: 500000, // each one's share of it: fuel / every
  charter: 16384, // characters of the charter
  proposeFuel: 1000, // a proposal of a rule or of the charter: the vote's records
  decideFuel: 1000, // the ballot that approves: the count and the vote's records
});

/**
 * The chain's numbers for review, the cut and planted proposals (blockchain/CONTRACT.md, delivery 6,
 * second half; a chain with $FABER). A change of any of them is a new version of the chain.
 */
export const REVIEW = Object.freeze({
  per: 2, // reviews one participant asked that are open at once
  open: 64, // reviews open at once, in all (one a thing)
  planted: 16, // planted judgements open at once, in all
  confirmed: 4096, // proposals whose outcome a review confirmed that are kept to be planted (the first ones)
  fuel: 1000, // a review asked, or a cancel: its records
  plantFuel: 1000, // a proposal whose draw may plant a judgement: the chance drawn, the copy written
  days: 3, // a review nobody decides ends by itself at the start of the block 3 days (the chain's) after it was asked
});

/**
 * The chain's numbers for improving what exists (blockchain/CONTRACT.md, "A new version"; upgrade.js; a chain
 * with $FABER): the bounds of the test cases of a same-behaviour proposal and the fuel of both checks. A change
 * of any of them is a new version of the chain.
 */
export const UPGRADE = Object.freeze({
  cases: 16, // test cases a same-behaviour proposal carries, at most
  input: 4096, // characters of a case's input text
  keys: 32, // keys of a case's starting state
  value: 4096, // characters of the canonical text of a starting value
  text: 65536, // characters of the canonical text of all the cases
  output: 4096, // characters of a case's result and of its written keys, on each version
  fuel: 50000, // fuel of one case on one version: a run that needs more is beyond the bounds
  caseFuel: 1000, // a case on one version: its closed store made, its ending compared
  checkFuel: 1000, // either check: the version in force read and its record compared
  sourceChar: 4, // a character of the version in force's source (compiled again) and, for a view, of the new one's (compared)
});

/**
 * The limits of Era version 5: every limit of version 4, unchanged, and those of what a program sends another
 * (send(name, value, carry)). Version 1 to 4 programs keep theirs.
 */
export const LIMITS_V5 = Object.freeze({
  ...LIMITS_V4,
  version: 5,
  message: 65536, // characters of a message's value, in its canonical text (a value kept in the store)
  deliver: 4096, // messages one run applies
});

/**
 * The chain's numbers for messages between programs (messages.js; chain version 5, blockchain/CONTRACT.md row 9a). A
 * change of any of them is a new version of the chain.
 */
export const MESSAGES = Object.freeze({
  fuel: 4000000, // the fuel of a block set aside for applying messages (a genesis may name another: messageFuel)
  most: 240000, // the most fuel an inbox may ask for one message: eight of them, each run twice, fit in `fuel`
  share: 16, // one program's messages take at most 1/share of a block's fuel for messages (or one message) before the next program's turn
  each: 300, // what the chain's own work for one message counts in that fuel, whatever applying it uses: its keys taken out;
  // beside it, half its record's characters, as an input is read (messages.js ownOf)
  record: 2 * LIMITS_V5.message + LIMITS_V5.allowances * (6 * LIMITS_V5.thing + 64) + 2048, // characters of the longest record of a waiting message
  queue: 65536, // the most messages an inbox may let wait
  sender: 65536, // the most an inbox may take from one sender a block
  run: LIMITS_V5.deliver, // messages of one run, at most
  chars: 262144, // characters of the records of one run's messages: a quarter of the box's limit of an input
  fates: 4096, // a program's last messages whose fate the chain can tell (sent(n)): older ones are forgotten
});

/** The limits of Era version 6: every limit of version 5, unchanged, and those of slots (reach.js {slot}). */
export const LIMITS_V6 = Object.freeze({
  ...LIMITS_V5,
  version: 6,
  slots: 4, // places in a program's keys where it keeps slots ("{self}/<place>/{slot}/..."), at most
});

/** The chain's numbers for messages on chain version 6: those of version 5, and what each run that applies some counts. */
export const MESSAGES_V6 = Object.freeze({
  ...MESSAGES,
  turn: 600, // each run that applies messages, whatever it uses: the program found, the run made, its record in the block
});

/**
 * Chain version 8 (row 9d3): the two parts of a block's fuel for messages (messages.js THE TWO PARTS). A constant and not a field
 * of the genesis: half is the one share that favours neither side, and a genesis that gave the rules nearly all or nearly nothing
 * would let one side wait on the other again. What a genesis does name, messageFuel, must hold the dearest message in each part (chain.js fuelShape).
 */
export const PARTS = Object.freeze({
  chain: 8, // the version of the chain from which there are two
  rules: 2, // 1/rules of messageFuel goes first to the rules of all and their copies; the rest, at least, to all other programs
});

/**
 * Chain version 8 (row 9d2): the list `from` of an inbox, the programs whose messages it takes (declare.js). Both bound what
 * looking for one sender in it takes, at most three times a message (state.js send; messages.js admit, and startMeeting when it
 * is applied, which its receiver's queue bounds): `from` * `name` characters compared each time, within what a send pays for the chain's own work (prices.js PRICES_V6 send).
 */
export const SENDERS = Object.freeze({
  from: 16, // items of the list, at most
  name: 135, // characters of an item, at most: the longest name a program has, "chain.<64>.<64>"
});

/**
 * The chain's numbers for live links, groups and their budgets (links.js, groups.js; chain version 6,
 * blockchain/CONTRACT.md row 9b). A change of any of them is a new version of the chain.
 */
export const LINKS = Object.freeze({
  per: 16, // links a program may have, those that stand and those that wait for room
  waits: 2, // of them, those that wait for room
  asks: 64, // asks that wait for one program, at most (one asker has one at a time to one program)
  most: 20000, // the most fuel a program may ask for deciding one
  each: 7000, // what the chain's own work for deciding one counts in the block's fuel for messages, whatever deciding uses
  idle: 8, // a link closes by itself after this many blocks without a writing call along it
  looks: 500, // links whose disuse a block looks at, at most, the oldest due first (the others in the next one)
});
export const GROUPS = Object.freeze({
  programs: 16, // the ceiling of programs
  own: 500000, // the budget each program brings (a genesis may name another: programFuel): the share a rule at every block always had
  fuel: 1500000, // the ceiling of a group's budget (groupFuel): four groups, a node's own and three it checks, in its second at the factor 10
  // of a group's budget in a block, at most: 1/16 to decide asks, 1/2 to apply messages, 1/4 to the orders of who owns none of its programs
  asks: 16,
  mail: 2,
  others: 4,
  patience: 8, // blocks an author holds back an order that is the first of its group and still finds too little left, before it lets it end
  tries: 2, // orders of one group an author finds do not fit before it leaves the group's others for the next block
});

/**
 * Who writes the blocks (keepers.js, branches.js, past.js, node.js; chain version 9, blockchain/CONTRACT.md row 12c2). The first
 * group is what every node checks: a change of any of it is a new version of the chain. The second is what a node keeps and
 * how it chooses between branches.
 */
export const KEEPERS = Object.freeze({
  chain: 9, // the version of the chain from which lands write the blocks by turns
  term: 60, // blocks a writer writes before the lot's first takes over
  awake: 90, // the lot of a term: the lands with an order in this many blocks before it (a term and a half: keepers.js)
  silence: 3, // seconds without a block after which another land may write; one more for each before it in line
  nobody: 10, // seconds after which anyone may write while nobody holds a land; and, when somebody does, after the last land's place: the genesis's author, then anyone
  milestone: 30, // every so many blocks lands sign what they hold
  lands: 256, // keys of the lands' register read, at most: a World's lands are 24
  prefix: 128, // characters of the beginning of those keys
  ahead: 60, // seconds a block may be ahead of a node's clock
  block: 262144, // characters of a block's text, unless it holds no order and no mark: some three times the longest of a World of 24 lands that all build, save plans, trade and fight (83,960: game/MEASURE.md)
  order: 196608, // characters of an order a node takes into its queue: with its receipt and what may become of the messages it can pay for (some 35,000) it fits a block
  close: 60, // two branches whose ends lie within so many seconds of each other are compared up to the last second both reach
  back: 1200, // blocks a node goes back for a better branch by itself
  kept: 3600, // blocks a node's storage holds
  keptChars: 67108864, // and their characters, whichever is less
  point: 60, // every so many blocks the state is kept whole, in memory and in the storage (a multiple of `milestone`)
  line: 8, // copies of the World its line names (shelf.js), and points of its own chain a state names
  above: 120, // blocks a chain may be written above the newest copy it holds, and a copy lie above the one it goes on from
  contest: 120, // seconds, by the shelf's clock, in which the place of the copies after another can be taken by one that goes on from it too
  depth: 120, // blocks below the last copy from which on nobody goes back behind the line (branches.js)
  far: 600, // and of those in the storage, the ones at every so many blocks stay as long as a branch may begin there
  undo: 64, // blocks whose changes are kept to be undone
  undoChars: 33554432, // and the characters of what they changed
  texts: 64, // blocks whose text stays in memory
  textChars: 8388608, // and their characters
  compiled: 512, // programs a node keeps compiled
  verified: 16384, // orders whose signature a node remembers having checked
  own: 1024, // of its signer's own orders in blocks, whose hashes a node remembers
  marks: 40, // milestones whose marks a node keeps, the last ones (as far as it goes back): a branch is weighed, and a copy given to the shelf, with them
});

/**
 * What the box keeps of the texts of the store it has read (values.js reading()), for the whole process, whatever the nodes and the runs in it. No limit of
 * a program and nothing of the chain's: a node with other numbers here computes the same World, sooner or later. Each is of all that is kept.
 */
export const READINGS = Object.freeze({
  chars: 524288, // characters of the texts: a block of 24 lands reads some 240,000 at work and 660,000 when all of them build, most of them again and again (game/MEASURE.md)
  entries: 4096, // texts
  memory: 8388608, // of the values and their texts, in the box's units of memory (prices.js: one bounds a byte)
});

/** The numbers of the driver that makes a node live (keeper.js). None of them is the chain's: two nodes with others of them agree all the same. */
export const LIVE = Object.freeze({
  step: 250, // ms between two looks at the clock
  listen: 8000, // ms a node that comes back listens before it may write
  frozen: 30000, // ms its timers stood still after which it counts as coming back
  hello: 2000, // ms between two calls of who comes back
  resend: 3000, // ms after which an order no block holds is sent again
  resave: 5000, // and one the storage did not keep is written again
  steady: 60000, // ms without a failure of the storage, everything written, after which it is said to be right again
  trouble: 600000, // ms after which a trouble that goes on is said again
  mark: 6000, // and a mark no block holds, `marks` times in all
  marks: 3,
  loosen: 300, // ms a block that does not follow may wait for the ones before it, before they are asked for
  answer: 5000, // ms a question may take
  unasked: 40000, // ms the next page of an answer may wait for a link that lets this node say little (the open room lets a key without a land say one thing in 31 s)
  pull: 10000, // ms all the answers of one branch may keep this node waiting while somebody else could be asked; twice as long each time the same sender was too slow
  pullBlock: 25, // and ms more for each block that came, when nobody else can be
  pullChars: 65536, // or a second for so many characters
  heard: 60000, // ms a land counts as heard
  offs: 180000, // ms the last thing heard of a land's clock counts, from the last word of that land
  stone: 15000, // ms after a milestone within which a mark of it can say that the two clocks agree
  claim: 5000, // ms between two blocks of one land beyond this node's clock whose signature is looked at
  slack: 5, // s the clocks and the way of a block may add to a silence read from the chain's seconds
  rewrite: 10, // s more before a node writes a height it wrote before on a branch it left
  lead: 55, // s ahead of its clock beyond which a node does not write
  wrong: 60, // s between a clock and what is heard for the clock to be called wrong
  page: 64, // blocks of an answer
  pageChars: 1048576, // and their characters (one block at least)
  run: 32, // blocks run in one piece of work
  asks: 64, // blocks a question names
  block: 1048576, // characters of a block that is sent (one without orders and marks may pass KEEPERS.block)
  orders: KEEPERS.block, // characters of the orders of a block this node writes; the node leaves out what makes the whole longer
  order: KEEPERS.order, // characters of an order that is passed on
  own: 512, // of the player's own last orders that are kept, to be sent again when the blocks that held them are left behind
  ownChars: 4194304, // and their characters
  perLand: 64, // orders of one participant in the queue
  strangers: 64, // orders in the queue of participants with no land, all together
  queue: 4096, // orders in the queue
  perLandChars: 4194304, // characters of the orders of one participant in the queue
  strangersChars: 4194304, // of those of all who hold no land
  queueChars: 67108864, // and of all
  early: 8, // orders of a participant kept while the one before them is on its way
  earlyOwn: 2097152, // and their characters
  earlyChars: 16777216, // those of all lands together
  earlyStrangers: 2097152, // and of all who hold no land
  peers: 32, // senders without a land that are remembered
  loose: 16, // blocks kept while the one before them is on its way
  looseChars: 16777216, // and their characters; of one sender, half of them
  inbox: 1024, // messages waiting to be looked at
  inboxChars: 33554432,
  burst: 80, // messages of one sender at once (all who hold no land count as one)
  rate: 30, // and a second
  charsBurst: 16777216, // the same of their characters
  charsRate: 2097152,
  answers: 8, // questions of one sender answered at once
  answerRate: 4, // and a second
  allAnswers: 48, // of all together at once
  allAnswerRate: 24, // and a second
  ban: 60000, // ms a sender of a branch that failed is not asked again; twice as long each time
  banMost: 3600000,
  fresh: 3000, // ms a head this node does not know may still be on its way as blocks
  poll: 10000, // ms between two readings of the shelf's line
  read: 10000, // ms a reading of it may take, after which another is asked for
  copy: 20000, // ms a copy may take to go to the shelf or to come from it, after which it is given or asked for again
  away: 25000, // ms without a word of the shelf after which it is said to be away, once this node may not write any more
  alone: 150000, // ms who comes waits, when the shelf says that other lands are there and none of them is heard, before it goes on alone
  young: 45000, // the same while the last copy names no land: any key counts there, and costs nothing
  back: 45, // s after the shelf began in which those who were there before may not have found it again (a page tries every 30 s at most, and reads every `poll`)
  weighed: 35000, // ms after another branch was looked at in which nobody has to wait for whoever holds it (it is asked for again every 30 s at most)
  recent: 900, // s since the last copy after which nobody who was there before is waited for: 120 blocks above it, and an outage of some ten minutes
  unheard: 20000, // ms a living node hears none of the lands that are there before that is said
  stay: 90000, // ms a living node goes on beside a last copy its chain does not hold, before it goes to it
  put: 5000, // ms between the places of those who may put a copy, and between two tries of one
  putMost: 40000, // and between two tries of one that is refused, twice as long each time
  gather: 3000, // ms marks are waited for before a copy is put with fewer than all
  give: 8000, // ms without one more block on the way to a copy after which the copy itself is taken
  giveMost: 20000, // ms that way may take in all, but for the running of blocks that lead there
  broken: 60000, // ms a copy that was not whole counts as none
});
