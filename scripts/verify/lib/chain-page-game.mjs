// The play of chain-page-play.mjs in the game of today: a World of sim/ behind its own GameHost, ten ticks a block (chain-page.mjs, Node alone). What it sends is what the chain's messages and answers are compared with.
//
//   gamePlay(stock) -> {log, marks, rules, shapes, tops}   stock: the goods each land begins with, as the chain's lands do. The fields are chain-page-probe.mjs's
import { World } from '../../../sim/world.js';
import { GameHost } from '../../../sim/host.js';
import { NAMES, PLAYERS, Shapes, Shown, pagePlay, strangers } from './chain-page-play.mjs';

const copy = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v))), NO_LIMITS = { floodPerSecond: 1e9, joinsPerMinutePerKey: 1e9, maxMsgPerSecond: 1e9, toolBurst: 1e9 };

export async function gamePlay(stock) {
  const W = new World({ seed: 12 }), host = new GameHost({ limits: NO_LIMITS, world: W }), log = [], marks = [], out = { rules: {} };
  const players = NAMES.slice(0, PLAYERS).map((name, i) => ({ conn: null, i, name, reply: null, shown: new Shown() })); let shapes = null;
  const hear = (p, m) => {
    if (m.t === 'toolResult' || m.t === 'error') { p.reply = m; return; } if (m.t === 'hello') return;
    if (m.t === 'welcome') { out.rules.welcome = m.rules; shapes ||= new Shapes(Object.keys(m.rules.MATERIALS), ['welcome.rules', 'answer get_rules']); }
    shapes.add(m.t === 'event' ? 'event ' + m.kind : m.t, m); p.shown.take([m]);
  };
  const open = async (p) => { p.conn = host.open({ close() {}, send: (m) => hear(p, copy(m)) }); await host.receive(p.conn, { name: p.name, pub: 'player-' + p.i, t: 'join' }); };
  const T = {
    chain: false, players, begun: () => true, present: (i) => players[i].conn !== null,
    async join(list) { for (const [i] of list) await open(players[i]); for (const p of players) { const pl = W.players.get(p.shown.you.id); pl.stock = { ...stock }; W._landChanged(pl.id); } return list.map(() => ({ ok: true })); },
    async ask(calls) {
      const got = calls.map(([i, step, call]) => {
        const p = players[i]; p.reply = null; host.receive(p.conn, 'tool' in call ? { args: copy(call.args), id: step, name: call.tool, t: 'tool' } : copy(call));
        const m = p.reply, r = m === null ? { ok: true, result: null } : m.t === 'error' ? { error: m.message, ok: false } : m.ok ? { ok: true, result: copy(m.result) } : { error: m.error, ok: false };
        log.push({ error: r.error ?? null, i, name: call.tool || '/' + call.t, ok: r.ok, step }); if (r.ok && call.tool === 'get_rules') out.rules.answer = r.result; if (r.ok && 'tool' in call) { shapes.add('answer ' + call.tool, r.result); for (const s of strangers(r.result, i)) marks.push({ ...s, tool: call.tool }); }
        return r;
      });
      await T.block(); return got;
    },
    async block() { for (let k = 0; k < 10; k++) host.advance(1); },
    leave(i) { host.closed(players[i].conn); players[i].conn = null; W.players.get(players[i].shown.you.id).lastTouch = -1e9; /* (a tool's call keeps a land of the game present for five minutes) */ }, back: (i) => open(players[i]),
  };
  const roles = await pagePlay(T); return { ...out, ...roles, log, marks, seconds: Math.round(W.time), shapes: shapes.at };
}
