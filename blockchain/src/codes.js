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
