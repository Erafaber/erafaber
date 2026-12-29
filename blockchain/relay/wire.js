// What is said between a player and the relay's shelf (blockchain/CONTRACT.md, "Row 12c5a"), and the shape of it. A message is a list; `id` is a number of the asker's, and every answer brings it back.
//
//   to the shelf                                      what it answers
//   ['read', id, part]                                ['line', id, L]. part: 1 when who asks takes part in the World with a land, or is about to
//   ['here', id, key, sig, stated]                    ['line', id, L]: this connection is that key's, which signed thereText of the number L.you. stated: [transport key, since, signature], how the players' rooms know it (tab/players.js `here`), or null
//   ['who', id]                                       ['who', id, [[key, ...stated], ...]]: of the others that take part over connections proved to be theirs; the holders of the last copy first
//   ['get', id, hash, i, n]                           for each of the pieces i to i + n - 1 of the last copy: ['part', id, i, of, text, marks (with piece 0, else null)]; ['gone', id] when it is not the last copy
//   ['marks', id, hash, marks]                        ['line', id, L]: marks of a copy that is in the line
//   ['put', id, head, sig]                            ['go', id, i, n]: send these pieces of the blocks; at the end ['line', id, L] (taken, or in the line already), or ['no', id, why, L] (L: null when it asks too much)
//   ['piece', id, i, text]                            (the next 'go', or the end)
//   ['fill', id, statement, sig, {bytes, chars}]      as a put: a lost shelf filled again (THE STATEMENT, below)
//   L: {genesis, line, nonce, number, others, second, up, you}: the hash of the genesis of the World this shelf is of, the line and its number (src/shelf.js), the shelf's own second, and a number to sign the next put over: of this connection, once.
//      others: how many other lands take part now over connections that are proved to be theirs (by the last copy; while that names none, whoever takes part); who: the first NICK characters of the signatures that `who` would give, one after the other (another statement of the same key, on the same computer too, has another one); up: seconds since this relay began; you: the number of this
//      connection
//      Whoever asked is of the World of that genesis or has nothing to do with this shelf (client.js): neither a block nor a state says of which World it is.
//
// A PUT's head: {at, by, chars, from: [height, hash], groups: [[blocks, characters, bytes], ...], hash, height, marks, nonce, writer, written}. from: the newest copy of the line its chain holds (the genesis when nothing is in the line). The blocks after it,
// up to the copy's own, are packed in groups: each the texts one after the other with a new line between, and all groups are one row of bytes. writer: who wrote the copy's block, with its signature `written`. by: the key that puts it; it signs putText of the head.
// A COPY's bytes: its block's text, a new line, its state's, packed. No text of the chain has a new line in it (src/canon.js).
// THE STATEMENT: {hash, height, number}, signed by the genesis's author: the copy with which an empty line of that number may begin.
import { canon, hasFields, isRecord } from '../src/canon.js';
import { hash, isHash, isParticipant, isSignature } from '../src/crypto.js';
import { marksShape } from '../src/keepers.js';
import { SHELF } from './bounds.js';

/** Is this for the shelf? The players' own messages, on the same connection, begin with capitals (sim/relay-proto.js). */
export const isAsked = (text) => typeof text === 'string' && /^\["[a-z]/.test(text);
/** The rooms of a World's players (client/relay-link.js), named after its genesis: all: what a land says to everybody; open: where anybody may knock, with a proof of work; to(key): what is for one alone. */
export const roomsOf = (chain) => ({ all: 'erafaber-chain:' + chain + ':all', open: 'erafaber-chain:' + chain + ':open', to: (key) => 'erafaber-chain:' + chain + ':to:' + key });
const whole = (x) => Number.isSafeInteger(x) && x >= 0;
export const isNumber = whole;

export const putText = (chain, head) => 'erafaber-chain-put:v1\n' + chain + '\n' + hash(canon(head));
export const NICK = 8;
/** What a land says of its place in the rooms, by its shape alone: whoever uses it looks at the signature. */
export const isStated = (x) => Array.isArray(x) && x.length === 3 && isHash(x[0]) && whole(x[1]) && isSignature(x[2]);
export const thereText = (chain, you) => 'erafaber-chain-there:v1\n' + chain + '\n' + you;
export const fillText = (chain, { hash: h, height, number }) => 'erafaber-chain-fill:v1\n' + chain + '\n' + height + '\n' + h + '\n' + number;

export const isMarks = (x) => Array.isArray(x) && x.length <= SHELF.marks && (x.length === 0 || marksShape(x) === '');
/** A statement as it may be used, or null. */
export const isStatement = (x) => hasFields(x, ['hash', 'height', 'number']) && isHash(x.hash) && whole(x.height) && whole(x.number);
/** Why a put's head is none, or ''. What it says is bounded here, before a byte of its blocks is asked for. */
export function headShape(x) {
  if (!isRecord(x) || !hasFields(x, ['at', 'by', 'chars', 'from', 'groups', 'hash', 'height', 'marks', 'nonce', 'writer', 'written'])) return 'shape';
  if (!whole(x.at) || !whole(x.chars) || !whole(x.height) || !isHash(x.hash) || !isParticipant(x.by) || !isParticipant(x.writer) || !isSignature(x.written) || typeof x.nonce !== 'string' || !isMarks(x.marks)) return 'shape';
  if (!Array.isArray(x.from) || x.from.length !== 2 || !whole(x.from[0]) || !isHash(x.from[1]) || !Array.isArray(x.groups) || x.groups.length > SHELF.blocks) return 'shape';
  let blocks = 0, chars = 0, bytes = 0;
  for (const g of x.groups) { if (!Array.isArray(g) || g.length !== 3 || !g.every((n) => whole(n) && n > 0) || g[1] > SHELF.group || g[2] > packedMost(g[1])) return 'too long'; blocks += g[0]; chars += g[1]; bytes += g[2]; }
  if (blocks !== x.height - x.from[0] || blocks > SHELF.blocks || blocks === 0) return 'shape';
  return chars !== x.chars || chars > SHELF.chars || bytes > SHELF.bytes ? 'too long' : '';
}
/** The bytes that `chars` characters pack to, at most: they are ASCII, and what does not pack is kept as it is, with a few bytes for each part. */
const packedMost = (chars) => chars + (chars >> 10) + 64;
export const bytesOfHead = (head) => head.groups.reduce((n, g) => n + g[2], 0);

export function toBase64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); }
/** The bytes of a piece, or null. */
/** most: characters that are read at all: of the shelf's messages, or of what else travels so. */
export function fromBase64(text, most = SHELF.message) {
  if (typeof text !== 'string' || text.length > most) return null;
  let s; try { s = atob(text); } catch { return null; }
  const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
export const piecesOf = (bytes) => Math.ceil(bytes / SHELF.piece);
export const pieceAt = (body, i) => body.subarray(i * SHELF.piece, Math.min(body.length, (i + 1) * SHELF.piece));

/** What one sender's pieces make: rows of bytes of the lengths `sizes`, one after the other. put(i, bytes): '' when it is the next one and of its length, else why not. */
export class Gathered {
  #sizes; #rows = []; #at = 0; #fill = 0;
  got = 0; bytes = 0;
  constructor(sizes) { this.#sizes = sizes; this.total = sizes.reduce((a, b) => a + b, 0); this.of = piecesOf(this.total); }
  get done() { return this.got === this.of; }
  put(i, b) {
    if (i !== this.got || this.done || b === null || b.length !== Math.min(SHELF.piece, this.total - i * SHELF.piece)) return 'piece';
    // (a row's room is made when its first bytes come, never for all that the head says will come)
    for (let k = 0; k < b.length;) {
      const size = this.#sizes[this.#at], n = Math.min(b.length - k, size - this.#fill);
      if (this.#fill === 0) this.#rows.push(new Uint8Array(size));
      this.#rows[this.#at].set(b.subarray(k, k + n), this.#fill); this.#fill += n; k += n;
      if (this.#fill === size) { this.#at++; this.#fill = 0; }
    }
    this.got++; this.bytes += b.length;
    return '';
  }
  /** Row k, which goes from here. */
  take(k) { const r = this.#rows[k]; this.#rows[k] = null; return r; }
}
