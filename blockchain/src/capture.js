// The host functions the box uses, captured when this module is first evaluated. A page's script
// that later replaces String.prototype.slice, Array.prototype.join, Function.prototype.call and
// the like cannot change what the box computes. The box uses no Set, JSON, sort, RegExp and of Math
// only clz32, and a Map (captured here like the rest) only to find again what it has read (values.js
// READINGS), never for a value: records are its own sorted arrays, the input reader and the result writer are
// its own, and SHA-256 is its own (the writer makes its text with String.fromCharCode or a
// TextDecoder). In a browser the box also runs in a worker of its own
// (box-worker.js), where no page script runs.

const FunctionCall = Function.prototype.call;
const bindCall = Function.prototype.bind.bind(FunctionCall);

/** charCodeAt(s, i) */
export const charCodeAt = bindCall(String.prototype.charCodeAt);
/** sliceText(s, from, to) */
export const sliceText = bindCall(String.prototype.slice);
/** copyArray(list): a copy of exactly its length (Array.prototype.slice). */
export const copyArray = bindCall(Array.prototype.slice);
/** joinParts(list, separator) */
export const joinParts = bindCall(Array.prototype.join);
/** fromCharCode(code): a static function, called without a receiver. */
export const fromCharCode = String.fromCharCode;
export const isArray = Array.isArray;
/** The host's Array constructor: new ArrayOf(n) is an array of length n, filled by index. */
export const ArrayOf = Array;
export const Int32 = Int32Array;
export const Float64 = Float64Array;
export const Bytes = Uint8Array;
/** textOfBytes(bytes): the text whose character i is bytes[i] (String.fromCharCode applied to them). */
const applyFn = bindCall(Function.prototype.apply);
const fromCodes = String.fromCharCode;
export const textOfBytes = (bytes) => applyFn(fromCodes, null, bytes);
/** subBytes(bytes, from, to): a view of part of the bytes (TypedArray.prototype.subarray). */
export const subBytes = bindCall(Uint8Array.prototype.subarray);
/** decodeBytes(bytes): the same text as textOfBytes for bytes below 128, made at once (TextDecoder). */
const decoder = new TextDecoder('latin1');
const decode = bindCall(TextDecoder.prototype.decode);
export const decodeBytes = (bytes) => decode(decoder, bytes);
export const freeze = Object.freeze;
/** hasOwn(o, key): o has its own property key (Object.prototype.hasOwnProperty), for data the host hands in. */
export const hasOwn = bindCall(Object.prototype.hasOwnProperty);
/** ownKeys(o): the own enumerable string keys of a plain object (Object.keys), for data the host hands in. */
export const ownKeys = Object.keys;
/** new MapOf(), mapGet(map, key), mapSet(map, key, value), mapSize(map): the host's Map. */
export const MapOf = Map;
export const mapGet = bindCall(Map.prototype.get);
export const mapSet = bindCall(Map.prototype.set);
export const mapSize = bindCall(Object.getOwnPropertyDescriptor(Map.prototype, 'size').get);
/** clz32(n): leading zero bits of a 32-bit integer (exact, no float). */
export const clz32 = Math.clz32;
/** dict(): an object with no prototype, for the compiler's tables of names. */
const create = Object.create;
export const dict = () => create(null);
