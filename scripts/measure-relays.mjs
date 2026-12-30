// Measures relays with the game's own link (client/relay-link.js): a measurement, never a gate
// (it always exits 0). For each relay, separately and at the same time: two links (two lands, two
// transport keys) join one fresh room through that relay alone; one sends at the rates the game
// needs, the other receives.
//   - connect time (WebSocket open) and whether the subscription was accepted;
//   - commands: 200-byte messages, --rate per second (default 4) for --seconds (default 15);
//   - blocks: 4 KB messages, one per second, at the same time;
//   - echo latency of the sender's own events (median, worst), one-way delivery latency (median,
//     worst; one clock, both links run here), delivered / sent, refusals (OK false) and their text;
//   - with --snapshot: a 1.4 MB payload (86 events), its delivery time or the missing pieces.
//
//   node scripts/measure-relays.mjs [--relay wss://... ...] [--seconds 15] [--rate 4] [--snapshot] [--json]
// Without --relay: the own and reserve relays of client/old-relays.js DEFAULT_RELAYS (or of
// dist/site-config.js when it exists).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RelayLink, relayProvider } from '../client/relay-link.js';
import { DEFAULT_RELAYS } from '../client/old-relays.js';
import { newTransportKey } from '../client/relay-crypto.js';
import { toHex } from '../net/relay-proto.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const SECONDS = Number(arg('--seconds', 15));
const RATE = Number(arg('--rate', 4));
const SNAPSHOT = args.includes('--snapshot');
const JSON_OUT = args.includes('--json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function relayList() {
  const given = args.flatMap((a, i) => (a === '--relay' && args[i + 1] ? [args[i + 1]] : []));
  if (given.length) return given.map((url) => ({ url, role: 'given' }));
  let cfg = DEFAULT_RELAYS;
  const dist = path.join(ROOT, 'dist', 'site-config.js');
  if (fs.existsSync(dist)) {
    try { const { SITE } = await import(pathToFileURL(dist).href); if (SITE.relays) cfg = SITE.relays; } catch { /* the defaults */ }
  }
  return [...cfg.own.map((url) => ({ url, role: 'own' })), ...cfg.reserve.map((url) => ({ url, role: 'reserve' }))];
}

async function party() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
  const pub = toHex(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  return { land: { pub, sign: async (bytes) => toHex(new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, bytes))) }, transport: await newTransportKey() };
}
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]); };

async function measure({ url, role }) {
  const out = { url, role, reachable: false, connectMs: null, subscribed: false };
  const genesis = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const room = `measure:${toHex(crypto.getRandomValues(new Uint8Array(16)))}`;
  const A = await party(), B = await party();
  const got = { cmd: [], block: [], snap: null, incomplete: [] };
  const timing = { reserveAfterMs: 1e9, connectTimeoutMs: 10000 };
  const sender = new RelayLink({ provider: relayProvider({ own: [url], timing }), genesis, land: A.land, transport: A.transport,
    accept: [{ land: B.land.pub, transport: B.transport.pub }] });
  const receiver = new RelayLink({ provider: relayProvider({ own: [url], timing }), genesis, land: B.land, transport: B.transport,
    accept: [{ land: A.land.pub, transport: A.transport.pub }],
    onMessage: (m) => {
      const at = Date.now();
      const k = /^\{"k":"(\w+)","at":(\d+)/.exec(m.data);
      if (!k) return;
      if (k[1] === 'snap') got.snap = at; else got[k[1]]?.push(at - Number(k[2]));
    },
    onIncomplete: (x) => got.incomplete.push(x.missing.length) });
  try {
    await sender.join(room);
    await receiver.join(room);
    const t0 = Date.now();
    while (Date.now() - t0 < 12000) {
      const a = sender.stats().relays[0], b = receiver.stats().relays[0];
      if (a.subscribed && b.subscribed) break;
      await sleep(100);
    }
    const a0 = sender.stats().relays[0];
    out.connectMs = a0.connectMs;
    out.reachable = a0.connectMs !== null;
    out.subscribed = a0.subscribed && receiver.stats().relays[0].subscribed;
    if (!out.reachable) { out.error = 'could not connect'; return out; }
    if (!out.subscribed) out.error = `subscription not confirmed${a0.lastRefusal ? `: ${a0.lastRefusal}` : ''}`;
    const pad = (n) => 'x'.repeat(Math.max(0, n));
    let sent = { cmd: 0, block: 0 };
    const end = Date.now() + SECONDS * 1000;
    const cmdEvery = 1000 / RATE;
    let nextCmd = Date.now(), nextBlock = Date.now();
    while (Date.now() < end) {
      const t = Date.now();
      if (t >= nextCmd) { const head = `{"k":"cmd","at":${t},"p":"`; sender.send(room, head + pad(200 - head.length - 2) + '"}'); sent.cmd++; nextCmd += cmdEvery; }
      if (t >= nextBlock) { const head = `{"k":"block","at":${t},"p":"`; sender.send(room, head + pad(4096 - head.length - 2) + '"}'); sent.block++; nextBlock += 1000; }
      await sleep(10);
    }
    await sleep(3000);
    if (SNAPSHOT) {
      const t = Date.now();
      await sender.send(room, `{"k":"snap","at":${t},"p":"${'y'.repeat(1400000)}"}`);
      const until = Date.now() + 30000;
      while (!got.snap && !got.incomplete.length && Date.now() < until) await sleep(100);
      out.snapshot = got.snap ? { ms: got.snap - t } : { ms: null, missingPieces: got.incomplete[0] ?? 'not delivered in 30 s' };
      await sleep(1000);
    }
    const a = sender.stats().relays[0];
    out.echo = { medianMs: a.echoMedianMs, worstMs: a.echoWorstMs, samples: a.echoSamples };
    out.commands = { sent: sent.cmd, delivered: got.cmd.length, medianMs: pct(got.cmd, 0.5), worstMs: pct(got.cmd, 1) };
    out.blocks = { sent: sent.block, delivered: got.block.length, medianMs: pct(got.block, 0.5), worstMs: pct(got.block, 1) };
    out.accepted = a.accepted;
    out.refused = a.refused;
    out.rateLimited = a.rateLimited;
    out.noAnswer = a.noAnswer;
    out.reconnects = a.reconnects + receiver.stats().relays[0].reconnects;
    out.lastRefusal = a.lastRefusal;
    out.notice = a.lastNotice || receiver.stats().relays[0].lastNotice;
    out.authAsked = a.authAsked;
    out.drops = Object.fromEntries(Object.entries(receiver.stats().dropped).filter(([, n]) => n));
  } catch (err) {
    out.error = err.message;
  } finally {
    sender.close();
    receiver.close();
  }
  return out;
}

const list = await relayList();
console.error(`measure-relays: ${list.length} relays, ${SECONDS} s each (all at once): ${RATE} commands of 200 bytes and 1 block of 4 KB per second${SNAPSHOT ? ', then a 1.4 MB snapshot' : ''}. A measurement, not a gate.`);
const results = await Promise.all(list.map(measure));
if (JSON_OUT) console.log(JSON.stringify(results, null, 2));
else {
  for (const r of results) {
    console.log(`\n${r.url} (${r.role})`);
    if (!r.reachable) { console.log(`  CANNOT BE REACHED: ${r.error || 'no connection'}`); continue; }
    console.log(`  connect ${r.connectMs} ms, subscription ${r.subscribed ? 'accepted' : 'NOT accepted'}`);
    if (r.error) console.log(`  problem: ${r.error}`);
    if (!r.commands) continue;
    const f = (x) => (x === null || x === undefined ? '-' : `${x} ms`);
    console.log(`  echo of own events: median ${f(r.echo.medianMs)}, worst ${f(r.echo.worstMs)} (${r.echo.samples})`);
    console.log(`  commands: ${r.commands.delivered}/${r.commands.sent} delivered, median ${f(r.commands.medianMs)}, worst ${f(r.commands.worstMs)}`);
    console.log(`  blocks:   ${r.blocks.delivered}/${r.blocks.sent} delivered, median ${f(r.blocks.medianMs)}, worst ${f(r.blocks.worstMs)}`);
    if (r.snapshot) console.log(`  snapshot 1.4 MB: ${r.snapshot.ms !== null ? `${r.snapshot.ms} ms` : `FAILED (${r.snapshot.missingPieces} missing)`}`);
    console.log(`  events accepted ${r.accepted}, refused ${r.refused} (rate-limited ${r.rateLimited}), unanswered ${r.noAnswer}, reconnects ${r.reconnects}`);
    if (r.lastRefusal) console.log(`  last refusal: ${r.lastRefusal}`);
    if (r.notice) console.log(`  notice: ${r.notice}`);
    if (r.authAsked) console.log('  the relay asked for NIP-42 AUTH (not answered by the link)');
    if (Object.keys(r.drops).length) console.log(`  dropped by the receiving link: ${JSON.stringify(r.drops)}`);
  }
}
process.exit(0);
