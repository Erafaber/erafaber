// The validator agent's own key, good only for votes (docs/DESIGN.md, "The validator is an agent of
// its own"): made on the first start in the directory the player names, never the land's key. The
// land delegates its votes to it with a delegate order the land signs; the chain then lets this key
// sign votes for the land and nothing else (blockchain/LANGUAGE.md, delegate).
//
//   await loadKey(dir, {crypto?})       -> {signer, created, file}: the key of DIR/validator-key.json,
//                                          made when there is none (the file 0600, the directory 0700);
//                                          refused when the file may be read by others (or is not one)
//   await delegationRequest(signer, chain, land, seq)   -> {chain, land, seq, fields}: the delegate order
//                                          the land must sign, at its sequence number seq (the key's
//                                          consent is for that number: another one needs a new request)
//   await signDelegation(landSigner, request)           -> the signed order, to send to the chain
//   await signRevocation(landSigner, chain, seq)        -> the order that withdraws the delegation

import fs from 'node:fs';
import path from 'node:path';
import { ed25519, isParticipant } from '../src/crypto.js';
import { signOrder, consentText } from '../src/chain.js';

export const KEY_FILE = 'validator-key.json';
const HEX = '0123456789abcdef';
const hex = (b) => { let s = ''; for (const x of b) s += HEX[x >> 4] + HEX[x & 15]; return s; };

/** May anyone but the owner read or write this file (POSIX modes; not checked on Windows)? */
export const openToOthers = (st) => process.platform !== 'win32' && (st.mode & 0o077) !== 0;

export async function loadKey(dir, { crypto = ed25519 } = {}) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, KEY_FILE);
  let created = false;
  if (!fs.existsSync(file)) {
    const seed = hex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
    const s = await crypto.signer(seed);
    const fd = fs.openSync(file, 'wx', 0o600);
    try { fs.writeSync(fd, JSON.stringify({ what: 'the vote-only key of an Erafaber validator agent: keep it to yourself', pub: s.pub, seed }, null, 2) + '\n'); } finally { fs.closeSync(fd); }
    fs.chmodSync(file, 0o600);
    created = true;
  }
  const st = fs.lstatSync(file);
  if (!st.isFile()) throw new Error('the key ' + file + ' is not a plain file');
  if (openToOthers(st)) throw new Error('the key ' + file + ' may be read by others: make it readable by you only (chmod 600 ' + file + ')');
  let k;
  try { k = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error('the key ' + file + ' is damaged'); }
  if (!k || typeof k.seed !== 'string' || !/^[0-9a-f]{64}$/.test(k.seed)) throw new Error('the key ' + file + ' is damaged');
  const signer = await crypto.signer(k.seed);
  if (k.pub !== signer.pub) throw new Error('the key ' + file + ' is damaged');
  return { signer, created, file };
}

export async function delegationRequest(signer, chain, land, seq) {
  if (!isParticipant(land)) throw new Error('the land is a public key (64 hex digits)');
  return { chain, land, seq, fields: { kind: 'delegate', key: signer.pub, consent: await signer.sign(consentText(chain, land, seq)) } };
}

export async function signDelegation(landSigner, request) {
  if (landSigner.pub !== request.land) throw new Error('this delegation is for the land ' + request.land.slice(0, 12) + '..., not this one');
  return signOrder(landSigner, request.chain, request.seq, request.fields);
}

export const signRevocation = (landSigner, chain, seq) => signOrder(landSigner, chain, seq, { kind: 'revoke' });
