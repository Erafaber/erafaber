// Who else is at the door of the AI helper (scenarios/helper.mjs): local programs that hold its places, sockets with other headers, the page of another site; and what the player's page itself sends there.
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import WebSocket from 'ws';
import { RANGE } from './ai-helper.mjs';
import { until, visible } from './chain-tab-browser.mjs';

/** A socket opened from Node with these headers. → 'open' | 'closed <code>' | 'HTTP <status>' | an error's code */
export const knock = (port, headers) => new Promise((done) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers }), end = (x) => { ws.terminate(); done(x); };
  ws.on('open', () => { ws.once('close', (code) => done(`closed ${code}`)); setTimeout(end, 1500, 'open'); }); ws.on('unexpected-response', (q, a) => end(`HTTP ${a.statusCode}`)); ws.on('error', (e) => done(e.code || e.message));
});
/** `count` silent sockets of a local program that gives the game's origin: {codes(): how each was closed, null while it is open, close()}. */
export async function squat(port, origin, count) {
  const all = []; for (let i = 0; i < count; i++) { const s = { code: null, ws: new WebSocket(`ws://127.0.0.1:${port}`, { headers: { Origin: origin } }) }; all.push(s); s.ws.on('close', (code) => { s.code = code; }); s.ws.on('error', () => {}); await new Promise((done) => { s.ws.once('open', done); s.ws.once('error', done); }); }
  return { close() { for (const s of all) s.ws.terminate(); }, codes: () => all.map((s) => s.code) };
}
/** Another site, on 127.0.0.2: {base, close()}. */
export const otherSite = () => new Promise((done, fail) => {
  const s = http.createServer((q, a) => { a.writeHead(200, { 'content-type': 'text/html' }); a.end('<!doctype html><title>not the game</title><p>other site</p>'); }); s.once('error', fail);
  s.listen(0, '127.0.0.2', () => done({ base: `http://127.0.0.2:${s.address().port}`, close: () => s.close() }));
});
/** A page's own try at a helper's port: {code, messages, opened}. */
export const tryFrom = (page, port) => page.evaluate((port) => new Promise((done) => {
  const out = { code: null, messages: [], opened: false }, ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.onopen = () => { out.opened = true; ws.send(JSON.stringify({ salt: 'AAAAAAAAAAAAAAAAAAAAAA', t: 'offer' })); }; ws.onmessage = (e) => out.messages.push(String(e.data).slice(0, 100)); ws.onclose = (e) => { out.code = e.code; done(out); }; setTimeout(done, 4000, out);
}), port);
/** Does this machine answer at `port` on its address in the network? → {address, said}, or null when it has none. */
export async function onNetwork(port) {
  const address = Object.values(os.networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address; if (!address) return null;
  return { address, said: await new Promise((done) => { const s = net.connect({ host: address, port }), end = (x) => { s.destroy(); done(x); }; s.once('connect', () => end('connected')); s.once('error', (e) => end(e.code)); setTimeout(end, 2000, 'no answer'); }) };
}

/** From now on, every frame that the pages of this context send to a port of the helpers: [{kind, port, text}]. */
export function framesOf(context) {
  const out = []; context.on('page', (page) => page.on('websocket', (s) => { const port = Number(new URL(s.url()).port); if (RANGE.includes(port)) s.on('framesent', (f) => { const text = String(f.payload); let kind = 'not JSON'; try { kind = JSON.parse(text).t; } catch { /* that is what it is */ } out.push({ kind, port, text }); }); }));
  return out;
}
export const linkState = (page) => page.getByTestId('ai-link-state').getAttribute('data-state').catch(() => null);
export const linkIs = (page, state, ms) => until(page, (s) => document.querySelector('[data-testid="ai-link-state"]')?.dataset.state === s, state, ms);
/** The code on the page, once it is there. */
export async function codeOf(page) { await until(page, () => /\S/.test(document.querySelector('[data-testid="ai-pair-code"]')?.textContent ?? ''), null, 3000); return (await visible(page, 'ai-pair-code').first().textContent().catch(() => '')).trim(); }
/** Is one of these codes in the text, however it is written? */
export const holds = (text, ...codes) => codes.some((c) => c !== '' && text.toUpperCase().replace(/-/g, '').includes(c.replace('-', '')));
