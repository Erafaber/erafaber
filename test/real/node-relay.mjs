// The relay in Node that players use (blockchain/relay/node-relay.mjs), one for each call, for the tests of test/real/relay.test.js: the same shape as
// cloud/test/relay-fixture.mjs, which gives the Worker's. Its shelf is empty and in memory; its limits are RELAY_LIMITS and what the test gives, in place of the World's own.
//   const relay = await startTestRelay({ port, limits, delayMs, refuse })     relay.url, relay.port, relay.core, relay.connections, relay.dropClients(), await relay.close()
//     delayMs: every frame to a client is held that long (a slow relay); refuse: every EVENT is answered with OK false and this reason
import { startShelfRelay } from '../../blockchain/relay/node-relay.mjs';
import { MemoryStorage } from '../../blockchain/src/node.js';
import { RELAY_LIMITS } from '../../net/relay-proto.js';

export async function startTestRelay({ delayMs = 0, limits = {}, port = 0, refuse = null } = {}) {
  const relay = await startShelfRelay({ genesis: { name: 'a World for the tests of its relay' }, limits: { ...RELAY_LIMITS, ...limits }, port, storage: new MemoryStorage() }), { core } = relay, sends = new Map();
  const { open, receive } = { open: core.open.bind(core), receive: core.receive.bind(core) };
  core.open = (send, close, from) => { const out = delayMs > 0 ? (text) => setTimeout(() => send(text), delayMs) : send, id = open(out, close, from); sends.set(id, out); return id; };
  core.receive = (id, text) => {
    if (refuse !== null) { let m = null; try { m = JSON.parse(text); } catch { /* the core answers */ } if (Array.isArray(m) && m[0] === 'EVENT') { sends.get(id)(JSON.stringify(['OK', m[1]?.id ?? '', false, refuse])); return Promise.resolve(); } }
    return receive(id, text);
  };
  return { close: relay.close, core, dropClients: relay.dropClients, port: relay.port, url: relay.url, get connections() { return core.conns.size; } };
}
