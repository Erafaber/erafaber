// How a text of the chain is packed (raw deflate), with the streams every browser has; codec-node.js says what is asked of it.
const latin = new TextDecoder('latin1'), CUT = 4096;
const bytesOf = (text) => { const b = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) b[i] = text.charCodeAt(i); return b; };

export const codec = Object.freeze({
  async pack(text) { return new Uint8Array(await new Response(new Blob([bytesOf(text)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); },
  async unpack(bytes, most) {
    // fed a little at a time and read as it goes: what unpacks to more than `most` is left where it passes it
    const s = new DecompressionStream('deflate-raw'), w = s.writable.getWriter(), r = s.readable.getReader(), parts = [];
    let n = 0, at = 0, over = false;
    const feed = (async () => { while (at < bytes.length && !over) { const from = at; at += CUT; await w.write(bytes.slice(from, at)); } if (!over) await w.close(); })().catch(() => {});
    try {
      for (;;) { const x = await r.read(); if (x.done) break; n += x.value.length; if (n > most) { over = true; r.cancel().catch(() => {}); w.abort().catch(() => {}); return null; } parts.push(latin.decode(x.value)); }
      await feed;
      return parts.join('');
    } catch { over = true; return null; }
  },
});
