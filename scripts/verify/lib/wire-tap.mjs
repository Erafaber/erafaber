// A way of its own from one player's computer to a host, page and /relay, that keeps what goes over it: the relay counts by address, and each way comes to it from its own, as another computer does. The page and its workers speak to the relay over sockets of
// their own, so what a player's computer really says is seen here and nowhere else.
//   const t = await tap(port, '127.0.1.1')     t.url: the address for the page; t.said: [{at, conn, to: 'relay' | 'page', text}], the players' messages, and of those for the shelf, which begin with a small letter, the ones that say whose the connection is; t.sockets: how many sockets to /relay were asked for
//     t.twice = true     a relay that gives everything twice: each event goes to the page two times
//     t.give(conn, text)     a message that no honest relay would give, on a socket to the page
//     t.close()
// The bytes go as they came: only the offer to compress is taken out of the upgrade, and what goes to the page goes frame by frame.
import net from 'node:net';
import { isAsked } from '../../../blockchain/relay/wire.js';

/** The frames in a row of bytes: take(chunk) -> [{raw, text: a whole message that ended with it, else null}]. */
export class Frames {
  #rest = Buffer.alloc(0); #parts = [];
  take(chunk) {
    this.#rest = this.#rest.length === 0 ? chunk : Buffer.concat([this.#rest, chunk]); const out = [];
    for (;;) {
      const b = this.#rest; if (b.length < 2) return out;
      const short = b[1] & 127, at = short === 126 ? 4 : short === 127 ? 10 : 2, mask = b[1] & 128 ? 4 : 0; if (b.length < at + mask) return out;
      const n = short === 126 ? b.readUInt16BE(2) : short === 127 ? Number(b.readBigUInt64BE(2)) : short, end = at + mask + n; if (b.length < end) return out;
      const raw = b.subarray(0, end), kind = b[0] & 15; let text = null; this.#rest = b.subarray(end);
      if (kind < 3) { const body = Buffer.from(raw.subarray(at + mask)); if (mask) for (let i = 0; i < n; i++) body[i] ^= raw[at + (i & 3)]; this.#parts.push(body); if (b[0] & 128) text = Buffer.concat(this.#parts.splice(0)).toString('utf8'); }
      out.push({ raw, text });
    }
  }
}

/** A whole message as a server frames it. */
const framed = (text) => { const b = Buffer.from(text), n = b.length, head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.alloc(10); if (n >= 65536) { head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); } return Buffer.concat([head, b]); };

export async function tap(port, address) {
  const t = { said: [], sockets: 0, twice: false }, open = new Set(), pages = new Map(), keep = (s) => { open.add(s); s.on('close', () => open.delete(s)); s.on('error', () => s.destroy()); };
  const note = (conn, to, { text }) => { if (text === null || (isAsked(text) && !/^\["(here|line)"/.test(text))) return; t.said.push({ at: Date.now(), conn, text, to }); };
  const server = net.createServer((page) => {
    const host = net.connect({ host: '127.0.0.1', localAddress: address, port }); keep(page); keep(host); page.on('close', () => host.destroy()); host.on('close', () => page.destroy());
    let head = Buffer.alloc(0);
    const first = (chunk) => {
      head = Buffer.concat([head, chunk]); const end = head.indexOf('\r\n\r\n'); if (end < 0) return; page.off('data', first); const text = head.subarray(0, end).toString('latin1'), rest = head.subarray(end + 4);
      if (!/^upgrade: *websocket/im.test(text)) { host.write(head); page.pipe(host); host.pipe(page); return; }
      const conn = ++t.sockets; pages.set(conn, page); page.on('close', () => pages.delete(conn)); const up = new Frames(), down = new Frames(); host.write(text.replace(/\r\nsec-websocket-extensions:[^\r]*/i, '') + '\r\n\r\n', 'latin1');
      const say = (b) => { for (const f of up.take(b)) note(conn, 'relay', f); host.write(b); }; if (rest.length > 0) say(rest); page.on('data', say);
      let began = null, answer = Buffer.alloc(0); const give = (b) => { for (const f of down.take(b)) { note(conn, 'page', f); page.write(f.raw); if (t.twice && f.text?.startsWith('["EVENT"')) page.write(f.raw); } };
      host.on('data', (b) => {
        if (began === true) { give(b); return; } if (began === false) { page.write(b); return; }
        answer = Buffer.concat([answer, b]); const cut = answer.indexOf('\r\n\r\n'); if (cut < 0) return; began = / 101 /.test(answer.subarray(0, answer.indexOf('\r\n')).toString('latin1')); if (!began) { page.write(answer); return; } page.write(answer.subarray(0, cut + 4)); if (answer.length > cut + 4) give(answer.subarray(cut + 4));
      });
    };
    page.on('data', first);
  });
  await new Promise((done, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', done); });
  return Object.assign(t, { give: (conn, text) => { pages.get(conn)?.write(framed(text)); }, close: () => new Promise((done) => { server.close(() => done()); for (const s of open) s.destroy(); }), url: `http://127.0.0.1:${server.address().port}/` });
}
/** The messages of one side, by their name: [[name, ...]], each with its socket as `conn`. */
export const messages = (t, to, name) => t.said.filter((x) => x.to === to).map((x) => { try { return Object.assign(JSON.parse(x.text), { conn: x.conn }); } catch { return []; } }).filter((m) => m[0] === name);
