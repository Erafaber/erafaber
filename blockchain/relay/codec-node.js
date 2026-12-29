// How a text of the chain is packed (raw deflate), with node:zlib: in Node and on Cloudflare (nodejs_compat). The same bytes as codec-web.js reads and writes. The chain's texts are ASCII.
//   pack(text) -> Promise<Uint8Array>;  unpack(bytes, most) -> Promise<text, or null when it does not read or is longer than `most`>: nothing past `most` is ever unpacked
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { Buffer } from 'node:buffer';

export const codec = Object.freeze({
  async pack(text) { const b = deflateRawSync(Buffer.from(text, 'latin1')); return new Uint8Array(b.buffer, b.byteOffset, b.byteLength).slice(); },
  async unpack(bytes, most) { try { return inflateRawSync(bytes, { maxOutputLength: Math.max(1, most) }).toString('latin1'); } catch { return null; } },
});
