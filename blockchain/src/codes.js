// The endings of a run and their reason codes, Era version 1. The numbers are consensus: they are
// what the digest covers. The English text is for the reader only and travels beside them.

export const ENDING = Object.freeze({
  ok: 0,
  fault: 1,
  outOfFuel: 2,
  outOfMemory: 3,
  tooDeep: 4,
  refused: 5,
});

export const ENDING_NAMES = Object.freeze(['ok', 'fault', 'out of fuel', 'out of memory', 'too deep', 'refused']);

/** Reason codes: 0 for endings that have only one cause (ok, out of fuel, out of memory, too deep). */
export const REASON = Object.freeze({
  none: 0,
  // refused: the program, the input or the budget breaks a rule before anything runs
  sourceNotText: 101,
  sourceTooLong: 102,
  sourceTooNested: 103,
  syntax: 104, // a character, a token or a construction the language does not have
  numberTooLarge: 105, // an integer literal outside -9007199254740991 .. 9007199254740991
  unknownName: 106, // a variable or a function that is not defined
  nameTaken: 107, // a name defined twice, a reserved word or a built-in used as a name, a field twice in a literal
  argumentCount: 108, // a call with the wrong number of arguments
  noMain: 109, // no fn main(input)
  functionTooLarge: 110, // more registers or parameters in one function than the limits allow
  inputNotText: 121,
  inputTooLong: 122,
  inputTooNested: 123,
  inputInvalid: 124, // not JSON as the box reads it (also: a key twice in one record)
  inputNumber: 125, // a number of the input that is not an integer in range
  budget: 131, // a budget that is not a whole number from 0 to the chain's limit
  // fault: a mistake of the program
  noField: 201,
  indexRange: 202,
  divisionByZero: 203,
  overflow: 204,
  wrongKind: 205,
  resultTooDeep: 206,
  resultTooLarge: 207,
  badArgument: 208, // list(n, v) with n below 0, or v a list or a record
});

export const REASON_TEXT = Object.freeze({
  0: '',
  101: 'the source is not text',
  102: 'the source is longer than the limit',
  103: 'the source is nested deeper than the limit',
  104: 'syntax error',
  105: 'a number is too large',
  106: 'unknown name',
  107: 'a name is defined twice or reserved',
  108: 'wrong number of arguments',
  109: 'a program needs fn main(input)',
  110: 'a function is too large',
  121: 'the input is not text',
  122: 'the input is longer than the limit',
  123: 'the input is nested deeper than the limit',
  124: 'the input is not valid',
  125: 'the input holds a number that is not an integer in range',
  131: 'the budget is not a whole number from 0 to the limit',
  201: 'no such field',
  202: 'index out of range',
  203: 'division by zero',
  204: 'integer overflow',
  205: 'wrong kind of value',
  206: 'the result is nested deeper than the limit',
  207: 'the result is longer than the limit',
  208: 'bad argument',
});

/** The reasons Era version 2 adds (version 1 programs never end with them). */
export const REASON_V2 = Object.freeze({
  ...REASON,
  // refused
  entryShape: 111, // an entry beside main that does not take exactly one parameter
  viewWrites: 112, // a reading entry (view fn) that reaches write or delete
  noEntry: 113, // the host asked for an entry the program does not have
  reachInvalid: 114, // a declaration of reach that is not valid
  versionUnknown: 115, // a language version the box does not have, or not the program's
  contextInvalid: 116, // the call's store, table of programs, signer, caller, owner, name or allowances is not of the right shape
  // fault
  outsideReach: 209, // a read, write, delete or scan of a key outside the declared reach
  readOnly: 210, // a write, delete or call of a writing entry where only reading is allowed
  noProgram: 211, // a call whose name, version or entry does not resolve (or does not compile)
  reentry: 212, // a call of a program that is already running in this run
  storeValue: 213, // a value in the store that is not the text of an Era value
  failed: 214, // the program ended itself with fail(text)
  beyondAllowance: 215, // consume(thing, n) of more than the signer allowed the program that asks
  hiddenKey: 216, // a read, write, delete or scan of a key the host keeps for itself (options.hidden: on the chain, its records under ~)
  retired: 217, // a call of a version that the host's table says is retired (on the chain: replaced and not kept, or withdrawn by its owner)
  homeOnly: 218, // a call of a version that the host's table runs for another signer only (on the chain: a thing "home only", for its author)
  noLink: 219, // Era version 5: a call that may write, of another program: refused (version 6: unless a live link stands)
  slotOnly: 220, // Era version 6: a slot entry that sends, links or calls an entry that may write: it writes its caller's slot alone
});

export const REASON_TEXT_V2 = Object.freeze({
  ...REASON_TEXT,
  111: 'an entry takes exactly one parameter',
  112: 'a reading entry reaches write or delete',
  113: 'the program has no such entry',
  114: 'the declaration of reach is not valid',
  115: 'the box has no such language version',
  116: 'the context of the call is not valid',
  209: 'outside the declared reach',
  210: 'only reading is allowed here',
  211: 'no such program',
  212: 'the program is already running in this run',
  213: 'a value in the store is not an Era value',
  214: 'the program failed',
  215: 'more than the signer allowed',
  216: 'a key the host keeps for itself: no program reaches it',
  217: 'that version is retired',
  218: 'that version is in force for its author only (home only)',
  219: 'a call that may write is refused between two programs that no live link joins: send a message',
  220: 'a slot entry writes its caller\'s slot and nothing else',
});
