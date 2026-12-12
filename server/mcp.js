// The HTTP MCP endpoint of the Node development host (Streamable HTTP, stateless): the portable
// tool handlers (sim/tools.js) behind the zod argument schemas (server/tool-schemas.js). The
// bearer token is the player's aiSecret (sent only to that player, in welcome.you.aiSecret).
import { McpServer } from '@modelcontextprotocol/server';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { TOOLS, INSTRUCTIONS, callTool } from '../sim/tools.js';
import { inputSchema } from './tool-schemas.js';

// kept for the tests and older imports
export { analyze, worldOverview, needsReport, INSTRUCTIONS } from '../sim/tools.js';

const text = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj) }] });
const fail = (msg) => ({ isError: true, content: [{ type: 'text', text: String(msg) }] });

function buildServer(world, player) {
  const server = new McpServer({ name: 'erafaber', version: '2.0.0' }, { instructions: INSTRUCTIONS });
  for (const t of TOOLS) {
    // strictObject: unknown fields (e.g. plotId) are validation errors
    server.registerTool(t.name, { description: t.description, inputSchema: inputSchema(t.name) }, async (args) => {
      try { return text(await callTool(world, player.id, t.name, args ?? {})); } catch (e) { return fail(e?.message || e); }
    });
  }
  return server;
}

function getSecret(req) {
  const h = req.headers?.authorization;
  const m = typeof h === 'string' && /^Bearer\s+(.+)$/i.exec(h);
  if (m) return m[1].trim();
  const q = req.query?.token ?? new URL(req.url, 'http://x').searchParams.get('token');
  return typeof q === 'string' ? q : null;
}

// Per-player rate limit (token bucket): every edit is rebroadcast to all clients, so looping calls must not flood the server.
const RATE_BURST = 20;
const RATE_PER_S = 10;
const buckets = new Map(); // playerId -> { tokens, at }
function takeToken(playerId, cost = 1, now = Date.now()) {
  let b = buckets.get(playerId);
  if (!b) { b = { tokens: RATE_BURST, at: now }; buckets.set(playerId, b); }
  b.tokens = Math.min(RATE_BURST, b.tokens + ((now - b.at) / 1000) * RATE_PER_S);
  b.at = now;
  if (buckets.size > 1000) for (const [id, x] of buckets) if (now - x.at > 10000) buckets.delete(id);
  if (b.tokens < cost) return false;
  b.tokens -= cost;
  return true;
}

const UNAUTHORIZED = { error: 'Missing or invalid AI secret. Send "Authorization: Bearer <secret>" (the secret is shown in the game under "Connect my AI").' };
function playerFor(world, req) {
  const secret = getSecret(req);
  return secret ? world.getPlayerBySecret(secret) : null;
}

// Middleware to run before express.json: rejects without a valid secret without reading or parsing the body.
export function requireMcpToken(world) {
  return (req, res, next) => {
    if (playerFor(world, req)) return next();
    res.status(401).json(UNAUTHORIZED);
  };
}

export async function handleMcpRequest(world, req, res) {
  const player = playerFor(world, req);
  if (!player) {
    res.status(401).json(UNAUTHORIZED);
    return;
  }
  // A JSON-RPC batch costs one token per message, otherwise a single POST could make 100 edits.
  const cost = Array.isArray(req.body) ? Math.max(1, req.body.length) : 1;
  if (cost > RATE_BURST) {
    res.status(400).json({ jsonrpc: '2.0', error: { code: -32600, message: `JSON-RPC batch too large: at most ${RATE_BURST} messages per request (each one counts against the rate limit of ${RATE_PER_S} per second).` }, id: null });
    return;
  }
  if (!takeToken(player.id, cost)) {
    res.status(429).set('Retry-After', String(Math.ceil(cost / RATE_PER_S))).json({ jsonrpc: '2.0', error: { code: -32000, message: `Rate limit: at most ${RATE_PER_S} requests (or batch messages) per second per player. Wait a moment, then use fewer, larger calls (place_parts takes up to 200 parts).` }, id: Array.isArray(req.body) ? null : (req.body?.id ?? null) });
    return;
  }
  const server = buildServer(world, player);
  const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close?.(); server.close?.(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
  }
}
