// Estado autoritativo do mundo: jogadores, terrenos, NPCs, gatilhos, tiros e persistência.
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG, WORLD_SIZE, plotOrigin } from './config.js';

const PS = CONFIG.PLOT_SIZE;
const MH = CONFIG.MAX_HEIGHT;
const PLOT_COUNT = CONFIG.GRID * CONFIG.GRID;
const MAX_BLOCKS_PER_CALL = 2000;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const NPC_RADIUS = 0.4;
const NPC_ATTACK_COOLDOWN_S = 1;
const NPC_TALK_RADIUS = 2.5;
const NPC_TALK_COOLDOWN_S = 8;
const GUARD_LEASH = 6;
const LAVA_DPS = 15;
const PLOT_DEBOUNCE_MS = 100;
const MOVE_SUBSTEP = 0.1;     // passo máximo da colisão (porta de 1 tile tem folga de 0.2)
const CORNER_ASSIST = 0.75;   // alcance do empurrão lateral até o centro de uma porta (corpo cobre ≥0.15 dela)
const CORNER_BACK = 0.3;      // idem, contra o comando lateral (diagonal que passou um pouco da porta)
const CORNER_BACK_DOOR = 0.55; // idem, porta de 1 tile (parede dos dois lados): chegou à parede até 0.45 além do centro + 1 subpasso

const NPC_KINDS = ['humanoid', 'slime', 'turret', 'animal'];
const NPC_BEHAVIORS = ['idle', 'wander', 'patrol', 'guard'];
const NPC_FIELDS = ['name', 'kind', 'color', 'x', 'z', 'behavior', 'patrol', 'hp', 'damage',
  'speed', 'range', 'hostile', 'dialogue'];
const NPC_DEFAULT_COLORS = { humanoid: '#d9a066', slime: '#6fd36a', turret: '#7a7f8a', animal: '#c9a27a' };
const TRIGGER_FIELDS = ['name', 'x', 'z', 'w', 'd', 'color', 'appliesTo', 'cooldownS', 'effects'];
const APPLIES_TO = ['everyone', 'owner', 'visitors'];
const SHAPES = ['humanoid', 'robot', 'blob'];
const HATS = ['none', 'cone', 'crown', 'horns'];
const PLAYER_COLORS = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4',
  '#46f0f0', '#f032e6', '#bcf60c', '#fabebe', '#008080', '#e6beff'];

// ---------- validação ----------

function fail(msg) { throw new Error(msg); }
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const given = (v) => v !== undefined && v !== null;

function intIn(v, min, max, label) {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    fail(`${label} must be an integer from ${min} to ${max} (got ${JSON.stringify(v)}).`);
  }
  return v;
}
function numIn(v, min, max, label) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
    fail(`${label} must be a number from ${min} to ${max} (got ${JSON.stringify(v)}).`);
  }
  return v;
}
function bool(v, label) {
  if (typeof v !== 'boolean') fail(`${label} must be true or false (got ${JSON.stringify(v)}).`);
  return v;
}
function str(v, maxLen, label, { allowEmpty = true } = {}) {
  if (typeof v !== 'string') fail(`${label} must be a string.`);
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (s.length > maxLen) fail(`${label} is too long (${s.length} chars, max ${maxLen}).`);
  if (!allowEmpty && !s.length) fail(`${label} must not be empty.`);
  return s;
}
function oneOf(v, list, label) {
  if (!list.includes(v)) fail(`${label} must be one of: ${list.join(', ')} (got ${JSON.stringify(v)}).`);
  return v;
}
function color(v, label) {
  if (typeof v !== 'string' || !HEX_RE.test(v)) fail(`${label} must be a hex color like '#ff8800' (got ${JSON.stringify(v)}).`);
  return v.toLowerCase();
}
function blockKind(v, label) {
  if (typeof v === 'string' && Object.hasOwn(CONFIG.BLOCK_TYPES, v)) return v;
  if (typeof v === 'string' && HEX_RE.test(v)) return v.toLowerCase();
  fail(`${label} must be a block type (${Object.keys(CONFIG.BLOCK_TYPES).join(', ')}) or a hex color like '#ff8800' (got ${JSON.stringify(v)}).`);
}
function rejectUnknown(obj, allowed, what) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k) && given(obj[k])) fail(`Unknown ${what} field '${k}'. Allowed fields: ${allowed.join(', ')}.`);
  }
}
function cleanName(name) {
  if (typeof name !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
}
const blockKey = (x, y, z) => (y * PS + z) * PS + x;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------- World ----------

export class World extends EventEmitter {
  constructor({ dataFile = null } = {}) {
    super();
    this.dataFile = dataFile;
    this.time = 0;
    this.nextId = 1;
    this.origins = Array.from({ length: PLOT_COUNT }, (_, i) => plotOrigin(i));
    this.plots = [];
    this.plotIdx = [];      // por terreno: { map: Map<key,kind>, solid: Uint8Array, lava: Uint8Array }
    this.players = new Map(); // id -> player (com campos internos _*)
    this.byToken = new Map();
    this.npcRt = new Map();   // npcId -> estado dinâmico do NPC
    this.shots = [];
    this.plotTimers = new Map();
    this._resetPlots();
  }

  _id(prefix) { return `${prefix}${this.nextId++}`; }

  _emptyPlot(id) {
    return { id, ownerId: null, ownerName: null, title: '', description: '',
      spawn: { x: 12, z: 12 }, blocks: [], npcs: [], triggers: [] };
  }

  _resetPlots() {
    this.plots = Array.from({ length: PLOT_COUNT }, (_, i) => this._emptyPlot(i));
    this.plotIdx = this.plots.map(() => ({ map: new Map(), solid: new Uint8Array(PS * PS), lava: new Uint8Array(PS * PS),
      reach: new Uint8Array(PS * PS).fill(1), escape: new Uint8Array(PS * PS).fill(1) }));
    this.npcRt.clear();
  }

  // ---------- persistência ----------

  load() {
    if (!this.dataFile || !fs.existsSync(this.dataFile)) return false;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(this.dataFile, 'utf8'));
    } catch (err) {
      const bad = `${this.dataFile}.corrupt-${Date.now()}`;
      try { fs.renameSync(this.dataFile, bad); } catch { /* ignore */ }
      console.error(`[world] could not read ${this.dataFile} (${err.message}); moved to ${bad}, starting fresh`);
      return false;
    }
    this._resetPlots();
    this.players.clear();
    this.byToken.clear();
    this.shots = [];
    let maxId = 0;
    const seeId = (id) => { const n = parseInt(String(id).replace(/^\D+/, ''), 10); if (n > maxId) maxId = n; };

    for (const p of Array.isArray(data.plots) ? data.plots : []) {
      if (!isObj(p) || !Number.isInteger(p.id) || p.id < 0 || p.id >= PLOT_COUNT) continue;
      const plot = this.plots[p.id];
      plot.ownerId = p.ownerId ?? null;
      plot.ownerName = p.ownerName ?? null;
      plot.title = typeof p.title === 'string' ? p.title : '';
      plot.description = typeof p.description === 'string' ? p.description : '';
      if (isObj(p.spawn) && Number.isFinite(p.spawn.x) && Number.isFinite(p.spawn.z)) {
        plot.spawn = { x: clamp(p.spawn.x, 0, PS), z: clamp(p.spawn.z, 0, PS) };
      }
      const map = this.plotIdx[p.id].map;
      for (const b of Array.isArray(p.blocks) ? p.blocks : []) {
        if (!Array.isArray(b) || b.length < 4) continue;
        const [x, y, z, kind] = b;
        if (![x, y, z].every(Number.isInteger) || x < 0 || x >= PS || z < 0 || z >= PS || y < 0 || y >= MH) continue;
        if (!(Object.hasOwn(CONFIG.BLOCK_TYPES, kind) || (typeof kind === 'string' && HEX_RE.test(kind)))) continue;
        if (map.size >= CONFIG.MAX_BLOCKS) break;
        map.set(blockKey(x, y, z), kind);
      }
      // NPCs e gatilhos passam pela mesma validação da edição; inválidos são descartados
      const revalidate = (list, fn, max) => (Array.isArray(list) ? list : []).flatMap((item) => {
        if (!isObj(item) || typeof item.id !== 'string') return [];
        const { id, ...rest } = item;
        try { const out = fn(rest); out.id = id; return [out]; } catch { return []; }
      }).slice(0, max);
      plot.npcs = revalidate(p.npcs, (x) => this._validNpc(x), CONFIG.MAX_NPCS);
      plot.triggers = revalidate(p.triggers, (x) => this._validTrigger(x), CONFIG.MAX_TRIGGERS);
      plot.npcs.forEach((n) => seeId(n.id));
      plot.triggers.forEach((t) => seeId(t.id));
      this._rebuildPlot(p.id, false);
    }
    for (const s of Array.isArray(data.players) ? data.players : []) {
      if (!isObj(s) || typeof s.id !== 'string' || typeof s.token !== 'string') continue;
      if (!Number.isInteger(s.plotId) || s.plotId < 0 || s.plotId >= PLOT_COUNT) continue;
      if (this.plots[s.plotId].ownerId !== s.id) continue;
      const player = this._newPlayer(s.id, s.token, cleanName(s.name) || 'Jogador', s.plotId);
      player.kills = Number.isFinite(s.kills) ? s.kills : 0;
      player.deaths = Number.isFinite(s.deaths) ? s.deaths : 0;
      player.score = Number.isFinite(s.score) ? s.score : 0;
      if (isObj(s.appearance)) {
        try { player.appearance = { ...player.appearance, ...this._validAppearance(s.appearance) }; } catch { /* keep default */ }
      }
      this.players.set(player.id, player);
      this.byToken.set(player.token, player);
      seeId(player.id);
    }
    // terreno com dono inexistente volta a ficar livre (mantém as construções)
    for (const plot of this.plots) {
      if (plot.ownerId && !this.players.has(plot.ownerId)) { plot.ownerId = null; plot.ownerName = null; }
    }
    this.nextId = Math.max(Number.isInteger(data.nextId) ? data.nextId : 1, maxId + 1);
    return true;
  }

  save() {
    if (!this.dataFile) return;
    const data = {
      version: 1,
      nextId: this.nextId,
      plots: this.plots,
      players: [...this.players.values()].map((p) => ({
        id: p.id, token: p.token, name: p.name, plotId: p.plotId,
        kills: p.kills, deaths: p.deaths, score: p.score, appearance: p.appearance,
      })),
    };
    fs.mkdirSync(path.dirname(path.resolve(this.dataFile)), { recursive: true });
    const tmp = `${this.dataFile}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, this.dataFile);
  }

  // ---------- índices de terreno ----------

  // Reconstrói plot.blocks e as tabelas de tiles sólidos/lava a partir do mapa de blocos.
  _rebuildPlot(plotId, notify = true) {
    const plot = this.plots[plotId];
    const idx = this.plotIdx[plotId];
    idx.solid.fill(0);
    idx.lava.fill(0);
    const blocks = [];
    for (const [key, kind] of idx.map) {
      const x = key % PS;
      const z = Math.floor(key / PS) % PS;
      const y = Math.floor(key / (PS * PS));
      blocks.push([x, y, z, kind]);
      if (y <= 1) {
        if (kind === 'lava') idx.lava[z * PS + x] = 1;
        else if (kind !== 'water') idx.solid[z * PS + x] = 1;
      }
    }
    plot.blocks = blocks;
    this._computeReach(plotId);
    idx.escape = this._computeEscape(plotId, plot.triggers);
    this._syncNpcs(plotId);
    this._freeTrapped(plotId);
    if (notify) this._plotChanged(plotId);
  }

  // reach[i] = 1 se o tile local i é livre e dá para sair andando até a borda do terreno
  // (ruas são sempre livres). 4-vizinhos: uma passagem de 1 tile cabe o jogador (0.8).
  _computeReach(plotId) {
    const { solid, reach } = this.plotIdx[plotId];
    reach.fill(0);
    const queue = [];
    for (let i = 0; i < PS; i++) {
      for (const [x, z] of [[i, 0], [i, PS - 1], [0, i], [PS - 1, i]]) {
        const k = z * PS + x;
        if (!solid[k] && !reach[k]) { reach[k] = 1; queue.push(k); }
      }
    }
    while (queue.length) {
      const k = queue.pop();
      const x = k % PS;
      const z = (k - x) / PS;
      for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
        if (nx < 0 || nz < 0 || nx >= PS || nz >= PS) continue;
        const n = nz * PS + nx;
        if (!solid[n] && !reach[n]) { reach[n] = 1; queue.push(n); }
      }
    }
  }

  // escape[i] = 1 se de i dá para chegar à borda do terreno levando em conta os gatilhos de
  // teleporte que afetam visitantes: pisar num deles leva ao destino, então um gatilho na
  // única saída que manda de volta para dentro é uma prisão. Ponto fixo mínimo: começa pela
  // borda (tiles de teleporte contam como parede) e um tile de teleporte entra em escape
  // quando algum destino dele já está em escape (no jogo só se teleporta para destinos em
  // escape, então quem pisa nele termina num lugar com saída).
  _computeEscape(plotId, triggers) {
    const { solid } = this.plotIdx[plotId];
    const o = this.origins[plotId];
    const tp = new Map(); // tile → [tile de destino | -1 (fora do terreno)]
    for (const t of triggers) {
      if (t.appliesTo === 'owner') continue;
      const dests = [];
      for (const e of t.effects) {
        if (e.type !== 'teleport') continue;
        const pos = this._freeSpot(plotId, e.x + 0.5, e.z + 0.5);
        const lx = Math.floor(pos.x) - o.x;
        const lz = Math.floor(pos.z) - o.z;
        dests.push(lx < 0 || lz < 0 || lx >= PS || lz >= PS ? -1 : lz * PS + lx);
      }
      if (!dests.length) continue;
      for (let z = t.z; z < t.z + t.d; z++) {
        for (let x = t.x; x < t.x + t.w; x++) {
          const k = z * PS + x;
          if (solid[k]) continue;
          if (!tp.has(k)) tp.set(k, []);
          tp.get(k).push(...dests);
        }
      }
    }
    const esc = new Uint8Array(PS * PS);
    const queue = [];
    const mark = (k) => { esc[k] = 1; queue.push(k); };
    for (let i = 0; i < PS; i++) {
      for (const [x, z] of [[i, 0], [i, PS - 1], [0, i], [PS - 1, i]]) {
        const k = z * PS + x;
        if (!solid[k] && !tp.has(k) && !esc[k]) mark(k);
      }
    }
    for (;;) {
      while (queue.length) {
        const k = queue.pop();
        const x = k % PS;
        const z = (k - x) / PS;
        for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
          if (nx < 0 || nz < 0 || nx >= PS || nz >= PS) continue;
          const n = nz * PS + nx;
          if (!solid[n] && !tp.has(n) && !esc[n]) mark(n);
        }
      }
      for (const [k, dests] of tp) {
        if (!esc[k] && dests.some((d) => d < 0 || esc[d])) mark(k);
      }
      if (!queue.length) return esc;
    }
  }

  // Tile do mundo (dentro do terreno) é livre e tem saída até a rua?
  // grid: 'reach' (só paredes) ou 'escape' (paredes + gatilhos de teleporte), ou um Uint8Array.
  _reachable(plotId, wx, wz, grid = 'reach') {
    const o = this.origins[plotId];
    const lx = Math.floor(wx) - o.x;
    const lz = Math.floor(wz) - o.z;
    if (lx < 0 || lz < 0 || lx >= PS || lz >= PS) return true;
    const g = typeof grid === 'string' ? this.plotIdx[plotId][grid] : grid;
    return g[lz * PS + lx] === 1;
  }

  // Visitante fechado num espaço sem saída (o dono murou em volta) volta ao próprio spawn.
  _freeTrapped(plotId) {
    const ownerId = this.plots[plotId].ownerId;
    for (const p of this.players.values()) {
      if (p.id === ownerId || !p.alive || this._plotAtTile(Math.floor(p.x), Math.floor(p.z)) !== plotId) continue;
      if (!this._reachable(plotId, p.x, p.z)) this._placeAtSpawn(p);
    }
  }

  _plotChanged(plotId) {
    if (this.plotTimers.has(plotId)) return;
    const t = setTimeout(() => {
      this.plotTimers.delete(plotId);
      this.emit('plot', this.plots[plotId]);
    }, PLOT_DEBOUNCE_MS);
    t.unref?.();
    this.plotTimers.set(plotId, t);
  }

  _plotAtTile(tx, tz) {
    const step = PS + CONFIG.ROAD;
    const cx = tx - CONFIG.ROAD;
    const cz = tz - CONFIG.ROAD;
    if (cx < 0 || cz < 0) return -1;
    const col = Math.floor(cx / step);
    const row = Math.floor(cz / step);
    if (col >= CONFIG.GRID || row >= CONFIG.GRID) return -1;
    if (cx - col * step >= PS || cz - row * step >= PS) return -1;
    return row * CONFIG.GRID + col;
  }
  plotAt(x, z) { return this._plotAtTile(Math.floor(x), Math.floor(z)); }

  _tileFlag(tx, tz, which) {
    const p = this._plotAtTile(tx, tz);
    if (p < 0) return false;
    const o = this.origins[p];
    return this.plotIdx[p][which][(tz - o.z) * PS + (tx - o.x)] === 1;
  }
  _solidTile(tx, tz) {
    if (tx < 0 || tz < 0 || tx >= WORLD_SIZE || tz >= WORLD_SIZE) return true;
    return this._tileFlag(tx, tz, 'solid');
  }
  _overlapsSolid(x, z, r) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      for (let tz = Math.floor(z - r); tz <= Math.floor(z + r); tz++) {
        if (!this._solidTile(tx, tz)) continue;
        const dx = x - clamp(x, tx, tx + 1);
        const dz = z - clamp(z, tz, tz + 1);
        if (dx * dx + dz * dz < r * r - 1e-9) return true;
      }
    }
    return false;
  }

  // Move uma entidade com colisão por eixo (desliza nas paredes). bounds = [minX,maxX,minZ,maxZ].
  // Com "corner assist": se um eixo bate na parede e há uma abertura (porta) a até
  // CORNER_ASSIST do centro do tile, empurra a entidade de lado até alinhar com ela.
  _move(ent, dx, dz, r, bounds) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / MOVE_SUBSTEP));
    const sx = dx / steps;
    const sz = dz / steps;
    const free = (x, z) => !this._overlapsSolid(x, z, r);
    for (let i = 0; i < steps; i++) {
      if (this._overlapsSolid(ent.x, ent.z, r)) { // preso (bloco posto em cima): deixa sair
        ent.x = clamp(ent.x + sx, bounds[0], bounds[1]);
        ent.z = clamp(ent.z + sz, bounds[2], bounds[3]);
        continue;
      }
      const nx = clamp(ent.x + sx, bounds[0], bounds[1]);
      const nz = clamp(ent.z + sz, bounds[2], bounds[3]);
      // tenta as duas ordens (x→z e z→x) e fica com a que avança nos dois eixos,
      // para não "passar reto" por uma porta numa diagonal
      // empate (cada ordem só avança um eixo): prefere o eixo que vinha batendo na
      // parede, ou seja, entra na abertura em vez de continuar deslizando
      let movedX = false;
      let movedZ = false;
      const zFirst = sz && free(ent.x, nz) && (!sx || free(nx, nz) || !free(nx, ent.z) || ent._blocked === 'z');
      if (zFirst) {
        ent.z = nz; movedZ = true;
        if (sx && free(nx, ent.z)) { ent.x = nx; movedX = true; }
      } else {
        if (sx && free(nx, ent.z)) { ent.x = nx; movedX = true; }
        if (sz && free(ent.x, nz)) { ent.z = nz; movedZ = true; }
      }
      const blockedZ = sz && !movedZ;
      const blockedX = sx && !movedX;
      // canto (os dois eixos bloqueados): aplica só um empurrão — o que leva para dentro de
      // uma porta de 1 tile (o outro tiraria da porta quem bate no batente), senão o mais curto
      const ax = blockedZ ? this._cornerAssist(ent, 'x', 'z', sz, blockedX ? 0 : sx, r, bounds) : null;
      const az = blockedX ? this._cornerAssist(ent, 'z', 'x', sx, blockedZ ? 0 : sz, r, bounds) : null;
      let nudge = ax || az;
      if (ax && az) {
        if (ax.door !== az.door) nudge = ax.door ? ax : az;
        else nudge = Math.abs(ax.d) <= Math.abs(az.d) ? ax : az;
      }
      if (nudge) ent[nudge.axis] = nudge.to;
      if (blockedZ !== blockedX) ent._blocked = blockedZ ? 'z' : 'x';
      else if (!blockedZ) ent._blocked = null;
    }
  }

  // Eixo `along` bloqueado ao andar `step`: procura um centro de tile próximo em `axis`
  // (≤ CORNER_ASSIST) onde o passo fica livre → { axis, to, d } (desliza ≤ |step|) ou null.
  // Só empurra na direção do outro comando (other), ou para qualquer lado se ele for 0;
  // contra ele só se a abertura estiver a ≤ CORNER_BACK (acabou de passar do centro dela),
  // ou a ≤ CORNER_BACK_DOOR se ela for uma porta de 1 tile.
  _cornerAssist(ent, axis, along, step, other, r, bounds) {
    const p = ent[axis];
    const lo = axis === 'x' ? bounds[0] : bounds[2];
    const hi = axis === 'x' ? bounds[1] : bounds[3];
    const pos = (a, b) => (axis === 'x' ? [a, b] : [b, a]);
    // Largura da passagem livre que contém c no tile à frente (fileira `ahead`), até 3:
    // 1 ou 2 = porta numa parede; 3 = chão aberto (ponta de parede, não porta).
    const ahead = Math.floor(ent[along] + step + Math.sign(step) * r);
    const doorWidth = (c) => {
      const ct = Math.floor(c);
      const solidAt = (a) => this._solidTile(...pos(a, ahead));
      if (solidAt(ct)) return 0;
      let w = 1;
      for (let i = ct - 1; w < 3 && !solidAt(i); i--) w++;
      for (let i = ct + 1; w < 3 && !solidAt(i); i++) w++;
      return w;
    };
    let best = null;
    for (const c of [Math.floor(p) + 0.5, Math.floor(p) - 0.5, Math.floor(p) + 1.5]) {
      const d = c - p;
      if (Math.abs(d) > CORNER_ASSIST || Math.abs(d) < 1e-9 || c < lo || c > hi) continue;
      if (other && Math.sign(d) !== Math.sign(other)) {
        // contra o comando lateral (diagonal que passou do centro da porta): só para uma porta
        // de verdade (passagem de 1-2 tiles na parede). Na ponta de uma parede esse empurrão
        // puxaria de volta para fora quem já está entrando e raspa no batente.
        const wd = doorWidth(c);
        if (wd < 1 || wd > 2 || Math.abs(d) > (wd === 1 ? CORNER_BACK_DOOR : CORNER_BACK)) continue;
      }
      if (this._overlapsSolid(...pos(c, ent[along] + step), r)) continue;
      if (best === null || Math.abs(d) < Math.abs(best - p)) best = c;
    }
    if (best === null) return null;
    const d = best - p;
    // contra o comando lateral: desfaz também o avanço lateral deste passo (senão empata)
    const back = other && Math.sign(d) !== Math.sign(other) ? Math.abs(other) : 0;
    const to = p + Math.sign(d) * Math.min(Math.abs(step) + back, Math.abs(d));
    return this._overlapsSolid(...pos(to, ent[along]), r) ? null : { axis, to, d, door: doorWidth(best) >= 1 && doorWidth(best) <= 2 };
  }

  // Posição de mundo livre mais próxima do tile local (lx,lz) do terreno.
  _freeSpot(plotId, lx, lz, r = CONFIG.PLAYER.RADIUS) {
    const o = this.origins[plotId];
    const bx = clamp(Math.floor(lx), 0, PS - 1);
    const bz = clamp(Math.floor(lz), 0, PS - 1);
    const fx = Number.isFinite(lx) ? lx - Math.floor(lx) : 0.5;
    const fz = Number.isFinite(lz) ? lz - Math.floor(lz) : 0.5;
    const first = { x: o.x + bx + fx, z: o.z + bz + fz };
    if (!this._overlapsSolid(first.x, first.z, r)) return first;
    for (let rad = 0; rad < PS; rad++) {
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad) continue;
          const tx = bx + dx;
          const tz = bz + dz;
          if (tx < 0 || tz < 0 || tx >= PS || tz >= PS) continue;
          const c = { x: o.x + tx + 0.5, z: o.z + tz + 0.5 };
          if (!this._overlapsSolid(c.x, c.z, r)) return c;
        }
      }
    }
    return { x: o.x + PS / 2, z: o.z - CONFIG.ROAD / 2 }; // terreno lotado: rua ao norte
  }

  // ---------- jogadores ----------

  _newPlayer(id, token, name, plotId) {
    const n = parseInt(id.replace(/^\D+/, ''), 10) || 0;
    const player = {
      id, token, name, plotId, x: 0, z: 0, angle: 0,
      hp: CONFIG.PLAYER.MAX_HP, alive: true, kills: 0, deaths: 0, score: 0,
      appearance: { color: PLAYER_COLORS[n % PLAYER_COLORS.length], shape: 'humanoid', hat: 'none', scale: 1 },
      online: false,
      _offlineSince: Date.now(),
      _input: { mx: 0, mz: 0, angle: 0, fire: false },
      _fireCd: 0, _respawnT: 0, _invulnT: 0, _speedMul: 1, _speedT: 0,
      _trigCd: new Map(),
    };
    this._placeAtSpawn(player);
    return player;
  }

  _placeAtSpawn(player) {
    const plot = this.plots[player.plotId];
    const pos = this._freeSpot(player.plotId, plot.spawn.x + 0.5, plot.spawn.z + 0.5);
    player.x = pos.x;
    player.z = pos.z;
  }

  _freePlotId() {
    const c = (CONFIG.GRID - 1) / 2;
    let best = -1;
    let bestD = Infinity;
    for (const plot of this.plots) {
      if (plot.ownerId) continue;
      const col = plot.id % CONFIG.GRID;
      const row = Math.floor(plot.id / CONFIG.GRID);
      const d = (col - c) ** 2 + (row - c) ** 2;
      if (d < bestD) { bestD = d; best = plot.id; }
    }
    return best;
  }

  join(name, token = null) {
    const clean = cleanName(name);
    let player = token ? this.byToken.get(token) : null;
    if (player) {
      if (clean && clean !== player.name) {
        player.name = clean;
        this.plots[player.plotId].ownerName = clean;
        this._plotChanged(player.plotId);
      }
    } else {
      const plotId = this._freePlotId();
      if (plotId < 0) throw new Error('WORLD_FULL');
      const id = this._id('p');
      player = this._newPlayer(id, crypto.randomUUID(), clean || `Jogador ${id.slice(1)}`, plotId);
      this.players.set(id, player);
      this.byToken.set(player.token, player);
      const plot = this.plots[plotId];
      plot.ownerId = id;
      plot.ownerName = player.name;
      this._plotChanged(plotId);
    }
    this.setOnline(player.id, true);
    return player;
  }

  getPlayerByToken(token) {
    if (typeof token !== 'string') return null;
    return this.byToken.get(token) || null;
  }

  setOnline(playerId, online) {
    const p = this.players.get(playerId);
    if (!p || p.online === !!online) return;
    p.online = !!online;
    p._input = { mx: 0, mz: 0, angle: p.angle, fire: false };
    if (p.online) {
      // volta ao jogo descansado, no próprio terreno
      p.hp = CONFIG.PLAYER.MAX_HP;
      p.alive = true;
      p._respawnT = 0;
      p._invulnT = CONFIG.PLAYER.INVULN_S;
      p._speedMul = 1;
      p._speedT = 0;
      this._placeAtSpawn(p);
    } else {
      p._offlineSince = Date.now();
      this.shots = this.shots.filter((s) => s.ownerId !== p.id);
      for (const rt of this.npcRt.values()) rt.talked.delete(p.id);
    }
    this.emit('event', { kind: p.online ? 'join' : 'leave', playerId: p.id, name: p.name });
  }

  setInput(playerId, { mx, mz, angle, fire } = {}) {
    const p = this.players.get(playerId);
    if (!p) return;
    let x = Number.isFinite(mx) ? clamp(mx, -1, 1) : 0;
    let z = Number.isFinite(mz) ? clamp(mz, -1, 1) : 0;
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    p._input = { mx: x, mz: z, angle: Number.isFinite(angle) ? angle : p._input.angle, fire: fire === true };
  }

  _ownerInOwnPlot(player, plotId) {
    return player.plotId === plotId && this.plotAt(player.x, player.z) === plotId;
  }

  // source: { type:'player'|'npc'|'trigger'|'lava', id?, name?, plotId? }
  _damagePlayer(target, amount, source, emitHit = true) {
    if (!target.alive || !target.online || target._invulnT > 0 || amount <= 0) return false;
    if ((source.type === 'npc' || source.type === 'trigger') && this._ownerInOwnPlot(target, source.plotId)) return false;
    target.hp -= amount;
    if (emitHit) {
      this.emit('event', { kind: 'hit', targetType: 'player', targetId: target.id, x: target.x, z: target.z, amount });
    }
    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      target.deaths += 1;
      target._respawnT = CONFIG.PLAYER.RESPAWN_S;
      target._input.fire = false;
      let killerId = source.id ?? null;
      let killerName = source.name ?? null;
      if (source.type === 'player') {
        const k = this.players.get(source.id);
        if (k && k.id !== target.id) k.kills += 1;
        killerName = k ? k.name : killerName;
      }
      if (source.type === 'lava') { killerId = null; killerName = 'Lava'; }
      this.emit('event', { kind: 'kill', killerId, killerName, killerType: source.type,
        victimId: target.id, victimName: target.name, victimType: 'player' });
    }
    return true;
  }

  _damageNpc(rt, amount, attacker) {
    if (!rt.alive || amount <= 0) return;
    rt.hp -= amount;
    this.emit('event', { kind: 'hit', targetType: 'npc', targetId: rt.id, x: rt.x, z: rt.z, amount });
    if (rt.hp <= 0) {
      rt.hp = 0;
      rt.alive = false;
      rt.respawnT = CONFIG.NPC.RESPAWN_S;
      this.emit('event', { kind: 'kill', killerId: attacker.id, killerName: attacker.name, killerType: 'player',
        victimId: rt.id, victimName: rt.def.name, victimType: 'npc' });
    }
  }

  // ---------- simulação ----------

  tick(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.25);
    this.time += dt;
    if (this.time >= (this._pruneAt ?? 0)) { this._pruneAt = this.time + 5; this._prune(); }
    for (const p of this.players.values()) if (p.online) this._tickPlayer(p, dt);
    for (const rt of this.npcRt.values()) this._tickNpc(rt, dt);
    this._tickShots(dt);
  }

  // Remove entradas vencidas dos mapas por entidade (cooldowns de gatilho e falas de NPC):
  // uma entrada vencida equivale a não ter entrada, então apagar não muda o comportamento.
  _prune() {
    for (const p of this.players.values()) {
      for (const [id, ready] of p._trigCd) if (this.time >= ready) p._trigCd.delete(id);
    }
    for (const rt of this.npcRt.values()) {
      for (const [pid, st] of rt.talked) {
        const p = this.players.get(pid);
        if (!p || !p.online || (!st.near && this.time >= st.next)) rt.talked.delete(pid);
      }
    }
  }

  // Libera terrenos de jogadores offline há mais de maxOfflineMs cujo terreno está vazio
  // (sem blocos, NPCs nem gatilhos): apaga o jogador e o token. → lista de plotIds liberados.
  reclaimIdlePlots(maxOfflineMs, now = Date.now()) {
    const freed = [];
    for (const p of [...this.players.values()]) {
      if (p.online || now - p._offlineSince < maxOfflineMs) continue;
      const plot = this.plots[p.plotId];
      if (plot.ownerId !== p.id) continue;
      if (plot.blocks.length || plot.npcs.length || plot.triggers.length) continue;
      this.players.delete(p.id);
      this.byToken.delete(p.token);
      for (const rt of this.npcRt.values()) rt.talked.delete(p.id);
      this.plots[p.plotId] = this._emptyPlot(p.plotId);
      this._plotChanged(p.plotId);
      freed.push(p.plotId);
    }
    return freed;
  }

  _tickPlayer(p, dt) {
    if (!p.alive) {
      p._respawnT -= dt;
      if (p._respawnT <= 0) {
        p.alive = true;
        p.hp = CONFIG.PLAYER.MAX_HP;
        p._invulnT = CONFIG.PLAYER.INVULN_S;
        p._speedMul = 1;
        p._speedT = 0;
        this._placeAtSpawn(p);
      }
      return;
    }
    if (p._invulnT > 0) p._invulnT = Math.max(0, p._invulnT - dt);
    if (p._speedT > 0) { p._speedT -= dt; if (p._speedT <= 0) { p._speedT = 0; p._speedMul = 1; } }
    if (p._fireCd > 0) p._fireCd -= dt;

    const inp = p._input;
    p.angle = inp.angle;
    if (inp.mx || inp.mz) {
      const v = CONFIG.PLAYER.SPEED * p._speedMul * dt;
      const r = CONFIG.PLAYER.RADIUS;
      this._move(p, inp.mx * v, inp.mz * v, r, [r, WORLD_SIZE - r, r, WORLD_SIZE - r]);
    }
    if (inp.fire && p._fireCd <= 0) {
      p._fireCd = CONFIG.SHOT.COOLDOWN_S;
      this._spawnShot(p.x, p.z, p.angle, CONFIG.PLAYER.RADIUS, {
        ownerId: p.id, ownerType: 'player', damage: CONFIG.SHOT.DAMAGE, range: CONFIG.SHOT.RANGE,
      });
    }

    const tx = Math.floor(p.x);
    const tz = Math.floor(p.z);
    if (this._tileFlag(tx, tz, 'lava')) {
      this._damagePlayer(p, LAVA_DPS * dt, { type: 'lava', plotId: this._plotAtTile(tx, tz) }, false);
      if (!p.alive) return;
    }
    this._checkTriggers(p, tx, tz);
  }

  _checkTriggers(p, tx, tz) {
    const plotId = this._plotAtTile(tx, tz);
    if (plotId < 0) return;
    const plot = this.plots[plotId];
    if (!plot.triggers.length) return;
    const o = this.origins[plotId];
    const lx = tx - o.x;
    const lz = tz - o.z;
    const isOwner = plot.ownerId === p.id;
    for (const t of plot.triggers) {
      if (lx < t.x || lx >= t.x + t.w || lz < t.z || lz >= t.z + t.d) continue;
      if (t.appliesTo === 'owner' && !isOwner) continue;
      if (t.appliesTo === 'visitors' && isOwner) continue;
      const ready = p._trigCd.get(t.id) ?? 0;
      if (this.time < ready) continue;
      p._trigCd.set(t.id, this.time + t.cooldownS);
      this._applyEffects(p, plotId, t);
      if (!p.alive) return;
    }
  }

  _applyEffects(p, plotId, t) {
    for (const e of t.effects) {
      if (!p.alive) return;
      switch (e.type) {
        case 'heal': p.hp = Math.min(CONFIG.PLAYER.MAX_HP, p.hp + e.amount); break;
        case 'damage': this._damagePlayer(p, e.amount, { type: 'trigger', id: t.id, name: t.name, plotId }); break;
        case 'teleport': {
          const pos = this._freeSpot(plotId, e.x + 0.5, e.z + 0.5);
          // destino sem saída (paredes, ou só sai pisando num gatilho de teleporte que
          // devolve o jogador) viraria prisão: não teleporta
          if (!this._reachable(plotId, pos.x, pos.z, 'escape')) break;
          p.x = pos.x; p.z = pos.z;
          break;
        }
        case 'message': this.emit('event', { kind: 'message', playerId: p.id, text: e.text }); break;
        case 'score': p.score += e.amount; break;
        case 'speed': p._speedMul = e.multiplier; p._speedT = e.seconds; break;
        default: break;
      }
    }
  }

  _spawnShot(x, z, angle, offset, props) {
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    this.shots.push({
      id: this._id('s'), x: x + dx * (offset + 0.05), z: z + dz * (offset + 0.05),
      dx, dz, traveled: 0, ...props,
    });
  }

  _tickShots(dt) {
    if (!this.shots.length) return;
    const hitR = CONFIG.PLAYER.RADIUS + CONFIG.SHOT.RADIUS;
    const npcHitR = NPC_RADIUS + CONFIG.SHOT.RADIUS;
    const dist = CONFIG.SHOT.SPEED * dt;
    const steps = Math.max(1, Math.ceil(dist / 0.2));
    const step = dist / steps;
    const keep = [];
    for (const s of this.shots) {
      let dead = false;
      for (let i = 0; i < steps && !dead; i++) {
        s.x += s.dx * step;
        s.z += s.dz * step;
        s.traveled += step;
        if (s.traveled > s.range || this._solidTile(Math.floor(s.x), Math.floor(s.z))) { dead = true; break; }
        // tiro de NPC/torre nunca sai do terreno dele (NPCs só atacam visitantes dentro do terreno)
        if (s.ownerType === 'npc' && this.plotAt(s.x, s.z) !== s.plotId) { dead = true; break; }
        for (const p of this.players.values()) {
          if (!p.online || !p.alive || p.id === s.ownerId) continue;
          if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 > hitR * hitR) continue;
          dead = true;
          if (s.ownerType === 'player') {
            const owner = this.players.get(s.ownerId);
            this._damagePlayer(p, s.damage, { type: 'player', id: s.ownerId, name: owner?.name ?? null });
          } else {
            this._damagePlayer(p, s.damage, { type: 'npc', id: s.ownerId, name: s.ownerName, plotId: s.plotId });
          }
          break;
        }
        if (dead || s.ownerType !== 'player') continue;
        for (const rt of this.npcRt.values()) {
          if (!rt.alive || (rt.x - s.x) ** 2 + (rt.z - s.z) ** 2 > npcHitR * npcHitR) continue;
          dead = true;
          const owner = this.players.get(s.ownerId);
          this._damageNpc(rt, s.damage, { id: s.ownerId, name: owner?.name ?? null });
          break;
        }
      }
      if (!dead) keep.push(s);
    }
    this.shots = keep;
  }

  // ---------- NPCs ----------

  _syncNpcs(plotId) {
    const plot = this.plots[plotId];
    const ids = new Set(plot.npcs.map((n) => n.id));
    for (const [id, rt] of this.npcRt) if (rt.plotId === plotId && !ids.has(id)) this.npcRt.delete(id);
    for (const def of plot.npcs) {
      const rt = this.npcRt.get(def.id);
      if (!rt || rt.def !== def) this.npcRt.set(def.id, this._newNpcRt(plotId, def));
    }
  }

  _newNpcRt(plotId, def) {
    const home = this._freeSpot(plotId, def.x + 0.5, def.z + 0.5, NPC_RADIUS);
    const o = this.origins[plotId];
    return {
      id: def.id, plotId, def, x: home.x, z: home.z, homeX: home.x, homeZ: home.z, angle: 0,
      hp: def.hp, alive: true, respawnT: 0, attackCd: 0,
      bounds: [o.x + NPC_RADIUS, o.x + PS - NPC_RADIUS, o.z + NPC_RADIUS, o.z + PS - NPC_RADIUS],
      goal: null, waitT: Math.random() * 2, patrolIdx: 0, talked: new Map(),
    };
  }

  _walkTo(rt, gx, gz, dt) {
    const def = rt.def;
    if (def.kind === 'turret' || def.speed <= 0) return true;
    const dx = gx - rt.x;
    const dz = gz - rt.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.15) return true;
    rt.angle = Math.atan2(dz, dx);
    const v = Math.min(d, def.speed * dt);
    const bx = rt.x;
    const bz = rt.z;
    this._move(rt, (dx / d) * v, (dz / d) * v, NPC_RADIUS, rt.bounds);
    if (rt.x === bx && rt.z === bz) return true; // bloqueado: desiste do alvo
    return false;
  }

  _tickNpc(rt, dt) {
    const def = rt.def;
    const plot = this.plots[rt.plotId];
    if (!rt.alive) {
      rt.respawnT -= dt;
      if (rt.respawnT <= 0) {
        const n = this._newNpcRt(rt.plotId, def);
        Object.assign(rt, n);
      }
      return;
    }
    if (rt.attackCd > 0) rt.attackCd -= dt;

    // fala quando um jogador chega perto
    if (def.dialogue) {
      for (const p of this.players.values()) {
        if (!p.online || !p.alive) continue;
        const near = (p.x - rt.x) ** 2 + (p.z - rt.z) ** 2 <= NPC_TALK_RADIUS * NPC_TALK_RADIUS;
        const st = rt.talked.get(p.id);
        if (near && !st?.near && this.time >= (st?.next ?? 0)) {
          rt.talked.set(p.id, { near: true, next: this.time + NPC_TALK_COOLDOWN_S });
          this.emit('event', { kind: 'message', playerId: p.id, text: `${def.name}: ${def.dialogue}`, npcId: def.id, plotId: rt.plotId });
        } else if (st && st.near !== near) {
          st.near = near;
        }
      }
    }

    // alvo: visitante vivo dentro do terreno
    let target = null;
    if (def.hostile && def.damage > 0) {
      let best = Infinity;
      for (const p of this.players.values()) {
        if (!p.online || !p.alive || p._invulnT > 0 || p.id === plot.ownerId) continue;
        if (this.plotAt(p.x, p.z) !== rt.plotId) continue;
        const d2 = (p.x - rt.x) ** 2 + (p.z - rt.z) ** 2;
        if (def.behavior === 'guard' && def.range <= 2
          && (p.x - rt.homeX) ** 2 + (p.z - rt.homeZ) ** 2 > GUARD_LEASH * GUARD_LEASH) continue;
        if (d2 < best) { best = d2; target = p; }
      }
    }

    if (target) {
      const dx = target.x - rt.x;
      const dz = target.z - rt.z;
      const d = Math.hypot(dx, dz);
      rt.angle = Math.atan2(dz, dx);
      const ranged = def.range > 2;
      const reach = ranged ? def.range : def.range + CONFIG.PLAYER.RADIUS;
      const canMove = def.kind !== 'turret' && !(def.behavior === 'guard' && ranged);
      if (canMove && d > (ranged ? def.range * 0.8 : reach * 0.8)) this._walkTo(rt, target.x, target.z, dt);
      if (d <= reach && rt.attackCd <= 0) {
        rt.attackCd = NPC_ATTACK_COOLDOWN_S;
        if (ranged) {
          this._spawnShot(rt.x, rt.z, rt.angle, NPC_RADIUS, {
            ownerId: rt.id, ownerType: 'npc', ownerName: def.name, plotId: rt.plotId,
            damage: def.damage, range: def.range + 0.5,
          });
        } else {
          this._damagePlayer(target, def.damage, { type: 'npc', id: rt.id, name: def.name, plotId: rt.plotId });
        }
      }
      rt.goal = null;
      return;
    }

    switch (def.behavior) {
      case 'wander': {
        if (rt.waitT > 0) { rt.waitT -= dt; break; }
        if (!rt.goal) {
          const a = Math.random() * Math.PI * 2;
          const r = 1 + Math.random() * 4;
          rt.goal = { x: clamp(rt.homeX + Math.cos(a) * r, rt.bounds[0], rt.bounds[1]),
            z: clamp(rt.homeZ + Math.sin(a) * r, rt.bounds[2], rt.bounds[3]) };
        }
        if (this._walkTo(rt, rt.goal.x, rt.goal.z, dt)) { rt.goal = null; rt.waitT = 1 + Math.random() * 2; }
        break;
      }
      case 'patrol': {
        const pts = def.patrol;
        if (!pts.length) break;
        const o = this.origins[rt.plotId];
        const pt = pts[rt.patrolIdx % pts.length];
        if (this._walkTo(rt, o.x + pt.x + 0.5, o.z + pt.z + 0.5, dt)) rt.patrolIdx = (rt.patrolIdx + 1) % pts.length;
        break;
      }
      case 'guard':
        this._walkTo(rt, rt.homeX, rt.homeZ, dt);
        break;
      default: break; // idle
    }
  }

  // ---------- leitura ----------

  staticState() {
    return { config: CONFIG, worldSize: WORLD_SIZE, plots: this.plots };
  }

  dynamicState() {
    const players = [];
    for (const p of this.players.values()) {
      if (!p.online) continue;
      players.push({ id: p.id, name: p.name, plotId: p.plotId, x: p.x, z: p.z, angle: p.angle,
        hp: Math.ceil(p.hp), alive: p.alive, invuln: p._invulnT > 0, kills: p.kills, deaths: p.deaths,
        score: p.score, appearance: p.appearance });
    }
    const npcs = [];
    for (const rt of this.npcRt.values()) {
      npcs.push({ id: rt.id, plotId: rt.plotId, x: rt.x, z: rt.z, angle: rt.angle,
        hp: Math.ceil(rt.hp), maxHp: rt.def.hp, alive: rt.alive });
    }
    const shots = this.shots.map((s) => ({ id: s.id, x: s.x, z: s.z, ownerId: s.ownerId }));
    return { players, npcs, shots };
  }

  getPlot(plotId) {
    return Number.isInteger(plotId) && plotId >= 0 && plotId < PLOT_COUNT ? this.plots[plotId] : null;
  }

  // ---------- edição ----------

  _ownPlot(playerId) {
    const p = this.players.get(playerId);
    if (!p) fail('Unknown player.');
    const plot = this.plots[p.plotId];
    if (!plot || plot.ownerId !== p.id) fail('You do not own a plot.');
    return plot;
  }

  _box(b, needKind) {
    if (!isObj(b)) fail('Box arguments must be an object.');
    const c = {};
    for (const k of ['x1', 'x2', 'z1', 'z2']) c[k] = intIn(b[k], 0, PS - 1, k);
    for (const k of ['y1', 'y2']) c[k] = intIn(b[k], 0, MH - 1, k);
    const box = {
      x1: Math.min(c.x1, c.x2), x2: Math.max(c.x1, c.x2),
      y1: Math.min(c.y1, c.y2), y2: Math.max(c.y1, c.y2),
      z1: Math.min(c.z1, c.z2), z2: Math.max(c.z1, c.z2),
    };
    if (needKind) box.kind = blockKind(b.kind, 'kind');
    return box;
  }

  _commitBlocks(plot, writes) {
    const map = this.plotIdx[plot.id].map;
    let added = 0;
    for (const [key] of writes) if (!map.has(key)) added++;
    const total = map.size + added;
    if (total > CONFIG.MAX_BLOCKS) {
      fail(`Block limit exceeded: the plot would have ${total} blocks (max ${CONFIG.MAX_BLOCKS}, currently ${map.size}). Remove some blocks first.`);
    }
    for (const [key, kind] of writes) map.set(key, kind);
    this._rebuildPlot(plot.id);
    return { placed: writes.size, total: map.size };
  }

  placeBlocks(playerId, blocks) {
    const plot = this._ownPlot(playerId);
    if (!Array.isArray(blocks) || blocks.length === 0) fail('blocks must be a non-empty array of {x,y,z,kind}.');
    if (blocks.length > MAX_BLOCKS_PER_CALL) fail(`Too many blocks in one call (${blocks.length}, max ${MAX_BLOCKS_PER_CALL}).`);
    const writes = new Map();
    blocks.forEach((b, i) => {
      if (!isObj(b)) fail(`blocks[${i}] must be an object {x,y,z,kind}.`);
      const x = intIn(b.x, 0, PS - 1, `blocks[${i}].x`);
      const y = intIn(b.y, 0, MH - 1, `blocks[${i}].y`);
      const z = intIn(b.z, 0, PS - 1, `blocks[${i}].z`);
      writes.set(blockKey(x, y, z), blockKind(b.kind, `blocks[${i}].kind`));
    });
    return this._commitBlocks(plot, writes);
  }

  fillBox(playerId, args) {
    const plot = this._ownPlot(playerId);
    const b = this._box(args, true);
    const hollow = given(args.hollow) ? bool(args.hollow, 'hollow') : false;
    const writes = new Map();
    for (let y = b.y1; y <= b.y2; y++) {
      for (let z = b.z1; z <= b.z2; z++) {
        for (let x = b.x1; x <= b.x2; x++) {
          // oco = paredes + teto, sem a face de baixo: o chão do mundo é o piso, e um bloco em
          // y=0/1 dentro do prédio seria sólido e impediria entrar.
          if (hollow && x > b.x1 && x < b.x2 && z > b.z1 && z < b.z2 && y < b.y2) continue;
          writes.set(blockKey(x, y, z), b.kind);
        }
      }
    }
    return this._commitBlocks(plot, writes);
  }

  removeBox(playerId, args) {
    const plot = this._ownPlot(playerId);
    const b = this._box(args, false);
    const map = this.plotIdx[plot.id].map;
    let removed = 0;
    for (const key of [...map.keys()]) {
      const x = key % PS;
      const z = Math.floor(key / PS) % PS;
      const y = Math.floor(key / (PS * PS));
      if (x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2 && z >= b.z1 && z <= b.z2) {
        map.delete(key);
        removed++;
      }
    }
    if (removed) this._rebuildPlot(plot.id);
    return { removed, total: map.size };
  }

  clearPlot(playerId, opts = {}) {
    const plot = this._ownPlot(playerId);
    if (!isObj(opts)) fail('clear_plot options must be an object.');
    const blocks = given(opts.blocks) ? bool(opts.blocks, 'blocks') : true;
    const npcs = given(opts.npcs) ? bool(opts.npcs, 'npcs') : true;
    const triggers = given(opts.triggers) ? bool(opts.triggers, 'triggers') : true;
    if (blocks) this.plotIdx[plot.id].map.clear();
    if (npcs) plot.npcs = [];
    if (triggers) { plot.triggers.forEach((t) => this._forgetTrigger(t.id)); plot.triggers = []; }
    this._rebuildPlot(plot.id);
    return { ok: true };
  }

  _validNpc(input, base = null) {
    if (!isObj(input)) fail('NPC data must be an object.');
    rejectUnknown(input, base ? [...NPC_FIELDS, 'id'] : NPC_FIELDS, 'NPC');
    const v = (k) => (given(input[k]) ? input[k] : undefined);
    const kind = v('kind') !== undefined ? oneOf(v('kind'), NPC_KINDS, 'kind') : (base?.kind ?? 'humanoid');
    const n = {
      id: base?.id,
      name: v('name') !== undefined ? str(v('name'), 40, 'name', { allowEmpty: false }) : (base?.name ?? 'NPC'),
      kind,
      color: v('color') !== undefined ? color(v('color'), 'color') : (base?.color ?? NPC_DEFAULT_COLORS[kind]),
      x: v('x') !== undefined ? numIn(v('x'), 0, PS, 'x') : base?.x,
      z: v('z') !== undefined ? numIn(v('z'), 0, PS, 'z') : base?.z,
      behavior: v('behavior') !== undefined ? oneOf(v('behavior'), NPC_BEHAVIORS, 'behavior') : (base?.behavior ?? 'idle'),
      patrol: base?.patrol ?? [],
      hp: v('hp') !== undefined ? intIn(v('hp'), 1, CONFIG.NPC.MAX_HP, 'hp') : (base?.hp ?? 100),
      damage: v('damage') !== undefined ? numIn(v('damage'), 0, CONFIG.NPC.MAX_DAMAGE, 'damage') : (base?.damage ?? 10),
      speed: v('speed') !== undefined ? numIn(v('speed'), 0, CONFIG.NPC.MAX_SPEED, 'speed') : (base?.speed ?? 2.5),
      range: v('range') !== undefined ? numIn(v('range'), 1, CONFIG.SHOT.RANGE, 'range') : (base?.range ?? 1.2),
      hostile: v('hostile') !== undefined ? bool(v('hostile'), 'hostile') : (base?.hostile ?? false),
      dialogue: v('dialogue') !== undefined ? str(v('dialogue'), 140, 'dialogue') : (base?.dialogue ?? ''),
    };
    if (n.x === undefined) n.x = 12;
    if (n.z === undefined) n.z = 12;
    if (v('patrol') !== undefined) {
      const pts = v('patrol');
      if (!Array.isArray(pts) || pts.length > 8) fail('patrol must be an array of at most 8 points {x,z}.');
      n.patrol = pts.map((pt, i) => {
        if (!isObj(pt)) fail(`patrol[${i}] must be an object {x,z}.`);
        return { x: numIn(pt.x, 0, PS, `patrol[${i}].x`), z: numIn(pt.z, 0, PS, `patrol[${i}].z`) };
      });
    }
    if (n.behavior === 'patrol' && n.patrol.length < 2) fail("behavior 'patrol' needs at least 2 patrol points {x,z}.");
    return n;
  }

  spawnNpc(playerId, npcInput) {
    const plot = this._ownPlot(playerId);
    if (plot.npcs.length >= CONFIG.MAX_NPCS) fail(`NPC limit reached (${CONFIG.MAX_NPCS} per plot). Remove an NPC first.`);
    const def = this._validNpc(npcInput);
    def.id = this._id('n');
    plot.npcs.push(def);
    this._rebuildPlot(plot.id);
    return def;
  }

  _findNpc(plot, npcId) {
    const i = plot.npcs.findIndex((n) => n.id === npcId);
    if (i < 0) fail(`No NPC with id '${npcId}' on your plot.`);
    return i;
  }

  updateNpc(playerId, npcId, patch) {
    const plot = this._ownPlot(playerId);
    const i = this._findNpc(plot, npcId);
    const def = this._validNpc(patch ?? {}, plot.npcs[i]);
    plot.npcs[i] = def; // novo objeto: _syncNpcs recria o estado dinâmico
    this._rebuildPlot(plot.id);
    return def;
  }

  removeNpc(playerId, npcId) {
    const plot = this._ownPlot(playerId);
    plot.npcs.splice(this._findNpc(plot, npcId), 1);
    this._rebuildPlot(plot.id);
    return { ok: true };
  }

  _validEffect(e, i) {
    const l = `effects[${i}]`;
    if (!isObj(e)) fail(`${l} must be an object with a 'type'.`);
    const only = (keys) => rejectUnknown(e, ['type', ...keys], `${l} (${e.type})`);
    switch (e.type) {
      case 'heal':
      case 'damage':
        only(['amount']);
        return { type: e.type, amount: numIn(e.amount, 1, 100, `${l}.amount`) };
      case 'score':
        only(['amount']);
        return { type: e.type, amount: intIn(e.amount, 1, 100, `${l}.amount`) };
      case 'teleport':
        only(['x', 'z']);
        return { type: 'teleport', x: numIn(e.x, 0, PS, `${l}.x`), z: numIn(e.z, 0, PS, `${l}.z`) };
      case 'message':
        only(['text']);
        return { type: 'message', text: str(e.text, 200, `${l}.text`, { allowEmpty: false }) };
      case 'speed':
        only(['multiplier', 'seconds']);
        return { type: 'speed', multiplier: numIn(e.multiplier, 0.5, 2, `${l}.multiplier`),
          seconds: numIn(e.seconds, 0.1, 10, `${l}.seconds`) };
      default:
        fail(`${l}.type must be one of: heal, damage, teleport, message, score, speed (got ${JSON.stringify(e.type)}).`);
    }
    return null;
  }

  _validTrigger(input) {
    if (!isObj(input)) fail('Trigger data must be an object.');
    rejectUnknown(input, TRIGGER_FIELDS, 'trigger');
    const v = (k) => (given(input[k]) ? input[k] : undefined);
    const t = {
      id: null,
      name: v('name') !== undefined ? str(v('name'), 40, 'name') : '',
      x: intIn(input.x, 0, PS - 1, 'x'),
      z: intIn(input.z, 0, PS - 1, 'z'),
      w: v('w') !== undefined ? intIn(v('w'), 1, PS, 'w') : 1,
      d: v('d') !== undefined ? intIn(v('d'), 1, PS, 'd') : 1,
      color: v('color') !== undefined ? color(v('color'), 'color') : '#ffd23f',
      appliesTo: v('appliesTo') !== undefined ? oneOf(v('appliesTo'), APPLIES_TO, 'appliesTo') : 'everyone',
      cooldownS: v('cooldownS') !== undefined ? numIn(v('cooldownS'), 0.5, 3600, 'cooldownS') : 2,
      effects: [],
    };
    if (t.x + t.w > PS) fail(`Trigger does not fit in the plot: x + w must be <= ${PS} (got ${t.x + t.w}).`);
    if (t.z + t.d > PS) fail(`Trigger does not fit in the plot: z + d must be <= ${PS} (got ${t.z + t.d}).`);
    const effects = input.effects;
    if (!Array.isArray(effects) || effects.length < 1 || effects.length > 8) fail('effects must be an array of 1 to 8 effects.');
    t.effects = effects.map((e, i) => this._validEffect(e, i));
    return t;
  }

  createTrigger(playerId, input) {
    const plot = this._ownPlot(playerId);
    if (plot.triggers.length >= CONFIG.MAX_TRIGGERS) fail(`Trigger limit reached (${CONFIG.MAX_TRIGGERS} per plot). Remove a trigger first.`);
    const t = this._validTrigger(input);
    t.effects.forEach((e, i) => {
      if (e.type !== 'teleport') return;
      const pos = this._freeSpot(plot.id, e.x + 0.5, e.z + 0.5);
      if (!this._reachable(plot.id, pos.x, pos.z)) {
        fail(`effects[${i}]: teleport target (${e.x}, ${e.z}) is enclosed by walls with no way out to the plot edge; `
          + 'players would be trapped. Open a doorway (remove_box at y=0..1) or pick another target.');
      }
    });
    // Gatilhos de teleporte não podem prender: do destino de cada teleporte do novo gatilho tem
    // que dar para chegar à borda sem ser mandado de volta (ver _computeEscape). Basta checar o
    // novo: se os destinos dele têm saída, os tiles dele também têm (levam a um lugar com
    // saída), então nenhum destino que já tinha saída a perde.
    const after = this._computeEscape(plot.id, [...plot.triggers, t]);
    t.effects.forEach((e, i) => {
      if (e.type !== 'teleport') return;
      const pos = this._freeSpot(plot.id, e.x + 0.5, e.z + 0.5);
      if (this._reachable(plot.id, pos.x, pos.z, after)) return;
      fail(`effects[${i}]: teleport target (${e.x}, ${e.z}) has no way out to the plot edge: every path out `
        + 'crosses a teleport trigger that sends players back inside, so they would be trapped. Leave at least '
        + 'one path from the target to the plot edge without such a teleport trigger, or pick another target/rectangle.');
    });
    t.id = this._id('t');
    if (!t.name) t.name = `Gatilho ${t.id.slice(1)}`;
    plot.triggers.push(t);
    this._rebuildPlot(plot.id);
    return t;
  }

  _forgetTrigger(triggerId) {
    for (const p of this.players.values()) p._trigCd.delete(triggerId);
  }

  removeTrigger(playerId, triggerId) {
    const plot = this._ownPlot(playerId);
    const i = plot.triggers.findIndex((t) => t.id === triggerId);
    if (i < 0) fail(`No trigger with id '${triggerId}' on your plot.`);
    plot.triggers.splice(i, 1);
    this._forgetTrigger(triggerId);
    this._rebuildPlot(plot.id);
    return { ok: true };
  }

  setPlotInfo(playerId, info = {}) {
    const plot = this._ownPlot(playerId);
    if (!isObj(info)) fail('Plot info must be an object.');
    rejectUnknown(info, ['title', 'description', 'spawn'], 'plot info');
    const title = given(info.title) ? str(info.title, 60, 'title') : plot.title;
    const description = given(info.description) ? str(info.description, 300, 'description') : plot.description;
    let spawn = plot.spawn;
    if (given(info.spawn)) {
      if (!isObj(info.spawn)) fail('spawn must be an object {x,z}.');
      spawn = { x: numIn(info.spawn.x, 0, PS, 'spawn.x'), z: numIn(info.spawn.z, 0, PS, 'spawn.z') };
    }
    Object.assign(plot, { title, description, spawn });
    this._plotChanged(plot.id);
    const { blocks, ...rest } = plot;
    return { ...rest, blockCount: blocks.length };
  }

  _validAppearance(patch) {
    if (!isObj(patch)) fail('Appearance must be an object.');
    rejectUnknown(patch, ['color', 'shape', 'hat', 'scale'], 'appearance');
    const out = {};
    if (given(patch.color)) out.color = color(patch.color, 'color');
    if (given(patch.shape)) out.shape = oneOf(patch.shape, SHAPES, 'shape');
    if (given(patch.hat)) out.hat = oneOf(patch.hat, HATS, 'hat');
    if (given(patch.scale)) out.scale = numIn(patch.scale, 0.8, 1.3, 'scale');
    return out;
  }

  setAppearance(playerId, patch) {
    const p = this.players.get(playerId);
    if (!p) fail('Unknown player.');
    p.appearance = { ...p.appearance, ...this._validAppearance(patch ?? {}) };
    return p.appearance;
  }
}
