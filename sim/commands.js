// What a player (or their AI) can do to the world, as data: the WebSocket commands of SPEC.md and
// the tool calls of sim/tools.js. GameHost applies them directly when it runs without a chain (the
// Node development host); with a chain (sim/chain.js) each one becomes a signed command of the
// land, recorded in a block with the tick at which it took effect, and every node that re-runs the
// block applies it through applyLandCommand(), exactly as the keeper did.
//
// Portable: no Node, no DOM, no clock. Errors are thrown as Error with a message for the player.
import { callTool } from './tools.js';

const str = (v, max = 64) => (typeof v === 'string' && v.length <= max ? v : null);
const need = (v, what) => { if (v == null) throw new Error(`Invalid field: ${what}.`); return v; };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The WebSocket commands (SPEC.md "WebSocket protocol"): shape checks here, values in the World. */
export const COMMANDS = {
  order: (world, p, m) => {
    if (!Array.isArray(m.unitIds) || m.unitIds.length > 100 || !m.unitIds.every((x) => typeof x === 'string' || typeof x === 'number')) throw new Error('Invalid field: unitIds.');
    if (!isObj(m.order)) throw new Error('Invalid field: order.');
    world.orderUnits(p.id, m.unitIds, m.order);
  },
  craft: (world, p, m) => {
    const times = m.times === undefined ? 1 : m.times;
    if (!Number.isInteger(times) || times < 1 || times > 1000) throw new Error('Invalid quantity.');
    world.craft(p.id, need(str(m.recipe), 'recipe'), times);
  },
  recruit: (world, p, m) => { world.recruit(p.id, need(str(m.kind), 'kind')); },
  equip: (world, p, m) => {
    if (m.weapon !== null && str(m.weapon) === null) throw new Error('Invalid field: weapon.');
    world.equipUnit(p.id, need(m.unitId, 'unitId'), m.weapon);
  },
  station: (world, p, m) => {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.z)) throw new Error('Invalid position.');
    const o = { type: need(str(m.type), 'type'), x: m.x, z: m.z, rot: Number.isFinite(m.rot) ? m.rot : 0 };
    if (typeof m.text === 'string') o.text = m.text.slice(0, 200);
    world.buildStation(p.id, o);
  },
  removeStation: (world, p, m) => { world.removeStation(p.id, need(m.id, 'id')); },
  dismiss: (world, p, m) => { world.dismissUnit(p.id, need(m.unitId, 'unitId')); },
  market: (world, p, m) => {
    if (m.op === 'offer') {
      if (!isObj(m.give) && !isObj(m.want)) throw new Error('The offer is empty.');
      const o = { give: isObj(m.give) ? m.give : {}, want: isObj(m.want) ? m.want : {} };
      if (typeof m.to === 'string' && m.to) o.to = m.to.slice(0, 40);
      world.market.createOffer(p.id, o);
    } else if (m.op === 'accept') world.market.acceptOffer(p.id, need(str(m.offerId ?? m.id), 'offerId'));
    else if (m.op === 'cancel') world.market.cancelOffer(p.id, need(str(m.offerId ?? m.id), 'offerId'));
    else throw new Error('Invalid market operation.');
  },
};

/** The fields of each WebSocket command that go into a signed command (the rest of a message is dropped). */
export const COMMAND_FIELDS = {
  order: ['unitIds', 'order'],
  craft: ['recipe', 'times'],
  recruit: ['kind'],
  equip: ['unitId', 'weapon'],
  station: ['type', 'x', 'z', 'rot', 'text'],
  removeStation: ['id'],
  dismiss: ['unitId'],
  market: ['op', 'give', 'want', 'to', 'offerId', 'id'],
};

/** A WebSocket command message → the arguments of a 'cmd' command ({t, ...its fields}). */
export function commandArgs(msg) {
  const fields = Object.hasOwn(COMMAND_FIELDS, msg.t) ? COMMAND_FIELDS[msg.t] : [];
  const a = { t: msg.t };
  for (const f of fields) if (msg[f] !== undefined) a[f] = msg[f];
  return a;
}

/**
 * Tools that change nothing but the caller's presence (callTool marks the player as present with
 * world.touch). Through a chain they are recorded as a 'touch' command and answered locally. A tool
 * missing from this list is recorded whole, which is always safe.
 */
export const READ_ONLY_TOOLS = new Set(['get_land', 'get_rules', 'get_world', 'list_blueprints', 'market_list']);
export const isReadOnlyTool = (name, args) => READ_ONLY_TOOLS.has(name)
  || ((name === 'place_parts' || name === 'place_blueprint') && isObj(args) && args.dry_run === true);

/**
 * Kinds of land commands (signed by the land's key). `claim` and `beat` exist only in the World
 * (sim/world-chain.js applies them: a new land by lot, a heartbeat); elsewhere they fail.
 */
export const LAND_KINDS = ['join', 'cmd', 'tool', 'touch', 'claim', 'beat'];
/** Kinds of keeper inputs (covered by the keeper's block signature; no land signs them). */
export const KEEPER_KINDS = ['offline'];

/**
 * Applies one land command to the world at its current tick. → the result (the player for a
 * join, the tool result for a tool, undefined otherwise); throws an Error for the player.
 *   join  {name}           claim a land (or rename it) and go online; name already canonical-ish
 *   cmd   {t, ...fields}   a WebSocket command (COMMANDS)
 *   tool  {name, args}     an MCP tool call (sim/tools.js callTool)
 *   touch {}               a read-only tool call: only marks the player as present
 * The World's own kinds (claim, beat) and its join are sim/world-chain.js's; here they fail.
 */
export function applyLandCommand(world, pub, k, a) {
  if (!isObj(a)) throw new Error('Invalid command.');
  if (k === 'join') {
    const name = typeof a.name === 'string' ? a.name : '';
    return world.join(name, pub);   // join() also sets the player online
  }
  const p = world.getPlayerByPub(pub);
  if (!p) throw new Error('This key has no land in this world.');
  switch (k) {
    case 'cmd': {
      if (typeof a.t !== 'string' || !Object.hasOwn(COMMANDS, a.t)) throw new Error('Unknown command.');
      return COMMANDS[a.t](world, p, a);
    }
    case 'tool': return callTool(world, p.id, a.name, a.args);
    case 'touch': world.touch(p.id); return undefined;
    default: throw new Error('Unknown command.');   // claim and beat outside the World included
  }
}

/** Applies one keeper input. offline {id}: the player's connection went away. */
export function applyKeeperInput(world, k, a) {
  if (k === 'offline') {
    const p = isObj(a) && typeof a.id === 'string' ? world.players.get(a.id) : null;
    if (p) world.setOnline(p.id, false);
    return;
  }
  throw new Error('Unknown keeper input.');
}
