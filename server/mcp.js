import { McpServer } from '@modelcontextprotocol/server';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import * as z from 'zod/v4';
import { CONFIG } from './config.js';

const KINDS = Object.keys(CONFIG.BLOCK_TYPES);
const MAXC = CONFIG.PLOT_SIZE - 1;
const MAXY = CONFIG.MAX_HEIGHT - 1;

const INSTRUCTIONS = `You are the builder AI of one player in "Mundo IA", a browser open-world PvP game. Every player owns one plot (${CONFIG.PLOT_SIZE}x${CONFIG.PLOT_SIZE} tiles) and you build on it through these tools. Other players walk in, explore, fight and play inside what you build, so make it fun and visually rich.

COORDINATES (local to your plot): x and z are 0..${MAXC} (horizontal), y is 0..${MAXY} (up, y=0 is the ground layer). All tools use local coordinates. You can only edit your own plot.
LIMITS: ${CONFIG.MAX_BLOCKS} blocks, ${CONFIG.MAX_NPCS} NPCs, ${CONFIG.MAX_TRIGGERS} triggers per plot. place_blocks accepts up to 2000 blocks per call.
BLOCK KINDS: ${KINDS.join(', ')}, or any hex color like "#ff8800". lava hurts (15 dmg/s) and water/lava do not block movement; put pools/lava at y=0 (they are drawn as a flat surface on the ground).
COLLISION (important): the ground is implicit and always walkable. ANY block at y=0 or y=1 (except water and lava) makes that tile a WALL for players, NPCs and shots. So never place floors, paths or carpets as blocks where players must walk: leave those tiles empty (the grass ground is the floor). Blocks at y>=2 are decoration only (roofs, lintels, banners, treetops) and never block. Players move on the ground only; there are no stairs or upper floors to walk on.

WORKFLOW: 1) call get_plot first (add include_blocks=true to see existing blocks). 2) Build in big batches: fill_box for walls and towers; fill_box with hollow=true for rooms and buildings (it builds walls and roof with an empty inside and no bottom face, so the inside is walkable); place_blocks only for details. 3) Cut a doorway in every building (remove_box a 2-wide gap from y=0 to y=1 in a wall; 2 wide is much easier to walk through than 1) so players can enter, and keep the spawn point (default x=12,z=12) free of blocks at y=0..1. 4) Add life: spawn_npc for guards, animals, turrets; create_trigger for healing pads, traps, teleporters, score zones (trigger zones are also the way to color a walkable floor area). 5) set_plot_info to give the plot a title and description.
TIPS: mix block kinds for style (stone walls, glass windows, gold/neon accents, colored roofs), vary heights, use water tiles for walkable pools or lava for walkable hazards, trees from a wood trunk (y=0..2) plus leaves above. Prefer a few large calls over many small ones. Errors are returned as tool errors with a clear message; fix the input and retry.`;

const kindSchema = z.string().describe(`Block kind: one of ${KINDS.join(', ')}, or a hex color like "#aa33cc".`);
const cx = z.number().int().min(0).max(MAXC);
const cz = z.number().int().min(0).max(MAXC);
const cy = z.number().int().min(0).max(MAXY);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const box = {
  x1: cx.describe('Local x of first corner (0..23)'), y1: cy.describe('Local y of first corner (0..11)'), z1: cz.describe('Local z of first corner (0..23)'),
  x2: cx.describe('Local x of opposite corner'), y2: cy.describe('Local y of opposite corner'), z2: cz.describe('Local z of opposite corner'),
};
const effect = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('heal'), amount: z.number().min(1).max(100) }),
  z.strictObject({ type: z.literal('damage'), amount: z.number().min(1).max(100) }),
  z.strictObject({ type: z.literal('teleport'), x: z.number().min(0).max(MAXC + 1), z: z.number().min(0).max(MAXC + 1) }).describe('teleport to local x,z in this plot'),
  z.strictObject({ type: z.literal('message'), text: z.string().min(1).max(200) }),
  z.strictObject({ type: z.literal('score'), amount: z.number().int().min(1).max(100) }),
  z.strictObject({ type: z.literal('speed'), multiplier: z.number().min(0.5).max(2), seconds: z.number().min(0.1).max(10) }),
]);
const npcFields = {
  name: z.string().min(1).max(40).optional().describe("Display name (default 'NPC')"),
  kind: z.enum(['humanoid', 'slime', 'turret', 'animal']).optional().describe("Look and type (default 'humanoid'). turret never moves."),
  color: hex.optional().describe('Hex color like #44aa55'),
  x: z.number().min(0).max(MAXC + 1).optional().describe('Start x (local, default 12)'),
  z: z.number().min(0).max(MAXC + 1).optional().describe('Start z (local, default 12)'),
  behavior: z.enum(['idle', 'wander', 'patrol', 'guard']).optional().describe('idle: stands; wander: random walk; patrol: follows patrol points; guard: stays and attacks'),
  patrol: z.array(z.strictObject({ x: z.number().min(0).max(MAXC + 1), z: z.number().min(0).max(MAXC + 1) })).max(8).optional()
    .describe("Up to 8 local waypoints {x,z}; behavior 'patrol' needs at least 2"),
  hp: z.number().int().min(1).max(CONFIG.NPC.MAX_HP).optional().describe('Integer hit points (default 100)'),
  damage: z.number().min(0).max(CONFIG.NPC.MAX_DAMAGE).optional(),
  speed: z.number().min(0).max(CONFIG.NPC.MAX_SPEED).optional(),
  range: z.number().min(1).max(CONFIG.SHOT.RANGE).optional().describe(`Attack range 1..${CONFIG.SHOT.RANGE}: 1.2 = melee (default), >2 = shoots`),
  hostile: z.boolean().optional().describe('true: attacks visitors (never the owner) inside the plot'),
  dialogue: z.string().max(140).optional().describe('Line shown when a player comes near'),
};
const triggerFields = {
  name: z.string().max(40).optional(),
  x: z.number().int().min(0).max(MAXC).describe('Local x of rectangle corner (integer)'),
  z: z.number().int().min(0).max(MAXC).describe('Local z of rectangle corner (integer)'),
  w: z.number().int().min(1).max(CONFIG.PLOT_SIZE).optional().describe('Width along x (integer, default 1; x + w <= 24)'),
  d: z.number().int().min(1).max(CONFIG.PLOT_SIZE).optional().describe('Depth along z (integer, default 1; z + d <= 24)'),
  color: hex.optional(),
  appliesTo: z.enum(['everyone', 'owner', 'visitors']).optional(),
  cooldownS: z.number().min(0.5).max(3600).optional().describe('Seconds before it can hit the same player again (0.5..3600, default 2)'),
  effects: z.array(effect).min(1).max(8).describe('1 to 8 effects applied when a player steps on the zone'),
};

const text = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj) }] });
const fail = (msg) => ({ isError: true, content: [{ type: 'text', text: String(msg) }] });

function strip(plot) {
  const { blocks, ...rest } = plot;
  return rest;
}

function buildServer(world, player) {
  const server = new McpServer({ name: 'mundo-ia', version: '1.0.0' }, { instructions: INSTRUCTIONS });
  const pid = player.id;
  const tool = (name, description, shape, fn) => {
    // strictObject: campos desconhecidos (ex.: plotId) viram erro de validação, como no World
    server.registerTool(name, { description, inputSchema: z.strictObject(shape) }, async (args) => {
      try { return text(await fn(args ?? {})); } catch (e) { return fail(e?.message || e); }
    });
  };

  tool('get_plot',
    `Inspect your plot: bounds (x,z 0..${MAXC}, y 0..${MAXY}), block kinds, counts vs limits, spawn, NPCs, triggers, title. Call this before building. Set include_blocks=true to also list every block as [x,y,z,kind] (can be large).`,
    { include_blocks: z.boolean().optional() },
    ({ include_blocks }) => {
      const plot = world.getPlot(player.plotId);
      const out = {
        plotId: plot.id, title: plot.title, description: plot.description, spawn: plot.spawn,
        bounds: { x: [0, MAXC], z: [0, MAXC], y: [0, MAXY] },
        blockKinds: KINDS, colorHexAllowed: true,
        counts: { blocks: plot.blocks.length, npcs: plot.npcs.length, triggers: plot.triggers.length },
        limits: { blocks: CONFIG.MAX_BLOCKS, npcs: CONFIG.MAX_NPCS, triggers: CONFIG.MAX_TRIGGERS, placeBlocksPerCall: 2000 },
        npcs: plot.npcs, triggers: plot.triggers,
        tips: 'Blocks at y=0..1 are walls (the ground is the floor); use fill_box hollow=true for rooms, cut a doorway 2 wide and 2 tall (y=0..1), keep spawn free.',
      };
      if (include_blocks) out.blocks = plot.blocks;
      return out;
    });

  tool('place_blocks',
    'Place or replace individual blocks (up to 2000 per call). Use for details; prefer fill_box for large areas. Local coords x,z 0..23, y 0..11.',
    { blocks: z.array(z.object({ x: cx, y: cy, z: cz, kind: kindSchema })).min(1).max(2000) },
    ({ blocks }) => world.placeBlocks(pid, blocks));

  tool('fill_box',
    'Fill the box between two opposite corners (inclusive) with one block kind. Use for walls (thin boxes), towers, roofs (y>=2). Any block at y=0 or y=1 is a solid wall, so do not use it for walkable floors (the ground is implicit). hollow=true builds walls and roof with an empty, walkable inside and no bottom face: a room/building. Then cut a doorway with remove_box (2 wide, y=0..1) so players can enter.',
    { ...box, kind: kindSchema, hollow: z.boolean().optional() },
    (a) => world.fillBox(pid, a));

  tool('remove_box',
    'Remove all blocks inside the box between two corners (inclusive). Use to cut doors/windows (e.g. 2 wide, 2 tall) or clear areas.',
    box, (a) => world.removeBox(pid, a));

  tool('clear_plot',
    'Clear your plot. By default clears blocks, NPCs and triggers; pass false for those you want to keep. Destructive.',
    { blocks: z.boolean().optional(), npcs: z.boolean().optional(), triggers: z.boolean().optional() },
    (a) => world.clearPlot(pid, a));

  tool('spawn_npc',
    `Create an NPC (max ${CONFIG.MAX_NPCS} per plot) with a predefined behavior. Hostile NPCs attack visitors inside your plot but never you. Place them on free floor (not inside solid blocks). Turrets shoot when range>2.`,
    npcFields, (a) => world.spawnNpc(pid, a));

  tool('update_npc', 'Modify fields of an existing NPC by id (any spawn_npc field).',
    { id: z.string(), ...Object.fromEntries(Object.entries(npcFields).map(([k, v]) => [k, v.optional()])) },
    ({ id, ...patch }) => world.updateNpc(pid, id, patch));

  tool('remove_npc', 'Remove an NPC by id.', { id: z.string() }, ({ id }) => world.removeNpc(pid, id));

  tool('create_trigger',
    `Create a floor zone (local rectangle x,z,w,d) that applies effects to players who step on it: heal, damage, teleport (to local x,z in your plot), message, score (1..100), speed (multiplier 0.5..2 for <=10s). Max ${CONFIG.MAX_TRIGGERS} per plot. Use for healing pads, traps, goals, teleporters. A teleport target must keep a way out to the plot edge that does not cross a teleport trigger sending players back (no teleport prisons); otherwise the trigger is rejected.`,
    triggerFields, (a) => world.createTrigger(pid, a));

  tool('remove_trigger', 'Remove a trigger by id.', { id: z.string() }, ({ id }) => world.removeTrigger(pid, id));

  tool('set_plot_info',
    'Set the plot title (<=60 chars), description (<=300 chars) and/or spawn point (local x,z; where you and visitors respawn; keep it free of solid blocks).',
    { title: z.string().max(60).optional(), description: z.string().max(300).optional(),
      spawn: z.object({ x: z.number().min(0).max(MAXC + 1), z: z.number().min(0).max(MAXC + 1) }).optional() },
    (a) => strip(world.setPlotInfo(pid, a)));

  tool('set_appearance', 'Customize your player character.',
    { color: hex.optional(), shape: z.enum(['humanoid', 'robot', 'blob']).optional(),
      hat: z.enum(['none', 'cone', 'crown', 'horns']).optional(), scale: z.number().min(0.8).max(1.3).optional() },
    (a) => world.setAppearance(pid, a));

  tool('get_world', 'Read-only overview of the world: all plots (owner, title) and the scoreboard.', {}, () => {
    const st = world.staticState();
    const plots = st.plots.map((p) => ({ id: p.id, owner: p.ownerName, title: p.title, blocks: p.blocks?.length ?? 0 }));
    const dyn = world.dynamicState();
    const scoreboard = dyn.players.map((p) => ({ name: p.name, kills: p.kills, deaths: p.deaths, score: p.score }))
      .sort((a, b) => (b.kills + b.score) - (a.kills + a.score));
    return { plots, scoreboard, you: { plotId: player.plotId } };
  });

  return server;
}

function getToken(req) {
  const h = req.headers?.authorization;
  const m = typeof h === 'string' && /^Bearer\s+(.+)$/i.exec(h);
  if (m) return m[1].trim();
  const q = req.query?.token ?? new URL(req.url, 'http://x').searchParams.get('token');
  return typeof q === 'string' ? q : null;
}

// Limite por token (balde de fichas): cada edição retransmite o terreno inteiro a todos os
// clientes, então chamadas em laço não podem inundar o servidor.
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

const UNAUTHORIZED = { error: 'Missing or invalid token. Send "Authorization: Bearer <token>" (the token is shown in the game under "Conectar minha IA").' };
function playerFor(world, req) {
  const token = getToken(req);
  return token ? world.getPlayerByToken(token) : null;
}

// Middleware para antes do express.json: recusa sem token válido sem ler/parsear o corpo.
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
  // Um lote JSON-RPC conta uma ficha por mensagem, senão um único POST faria 100 edições.
  const cost = Array.isArray(req.body) ? Math.max(1, req.body.length) : 1;
  if (cost > RATE_BURST) {
    res.status(400).json({ jsonrpc: '2.0', error: { code: -32600, message: `JSON-RPC batch too large: at most ${RATE_BURST} messages per request (each one counts against the rate limit of ${RATE_PER_S} per second).` }, id: null });
    return;
  }
  if (!takeToken(player.id, cost)) {
    res.status(429).set('Retry-After', String(Math.ceil(cost / RATE_PER_S))).json({ jsonrpc: '2.0', error: { code: -32000, message: `Rate limit: at most ${RATE_PER_S} requests (or batch messages) per second per token. Wait a moment, then use fewer, larger calls (fill_box, place_blocks with many blocks).` }, id: Array.isArray(req.body) ? null : (req.body?.id ?? null) });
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
