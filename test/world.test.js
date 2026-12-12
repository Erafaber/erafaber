import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { World } from '../server/world.js';
import { CONFIG, WORLD_SIZE, plotOrigin } from '../server/config.js';

function step(w, seconds, dt = 0.05) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) w.tick(dt);
}
function mk() {
  const w = new World();
  const a = w.join('Ana');
  const b = w.join('Beto');
  step(w, 2.2); // invulnerabilidade acaba
  return { w, a, b };
}
function put(p, x, z) { p.x = x; p.z = z; }
function events(w) {
  const list = [];
  w.on('event', (e) => list.push(e));
  return list;
}
const throwsMsg = (fn, re) => assert.throws(fn, (e) => e instanceof Error && re.test(e.message));

test('config: tamanho do mundo e origem dos terrenos', () => {
  assert.equal(WORLD_SIZE, 156);
  assert.deepEqual(plotOrigin(0), { x: 6, z: 6 });
  assert.deepEqual(plotOrigin(6), { x: 36, z: 36 });
});

test('join: terrenos distintos, centro primeiro, retomada por token', () => {
  const w = new World();
  const a = w.join('Ana');
  const b = w.join('Beto');
  assert.equal(a.plotId, 12);
  assert.notEqual(a.plotId, b.plotId);
  assert.equal(w.getPlot(a.plotId).ownerId, a.id);
  assert.match(a.token, /[0-9a-f-]{36}/);
  const again = w.join('Ana', a.token);
  assert.equal(again.id, a.id);
  assert.equal(w.getPlayerByToken(a.token).id, a.id);
  assert.equal(w.getPlayerByToken('nope'), null);
  assert.equal(w.getPlot(99), null);
});

test('join: 26o jogador recebe WORLD_FULL', () => {
  const w = new World();
  for (let i = 0; i < 25; i++) w.join(`J${i}`);
  throwsMsg(() => w.join('Extra'), /WORLD_FULL/);
});

test('movimento: colisao com parede, desliza e respeita borda', () => {
  const { w, a } = mk();
  const o = plotOrigin(a.plotId);
  w.fillBox(a.id, { x1: 10, y1: 0, z1: 0, x2: 10, y2: 1, z2: 23, kind: 'stone' });
  put(a, o.x + 5.5, o.z + 5.5);
  w.setInput(a.id, { mx: 1, mz: 0, angle: 0, fire: false });
  step(w, 3);
  assert.ok(a.x <= o.x + 10 - CONFIG.PLAYER.RADIUS + 1e-6, `x=${a.x}`);
  assert.ok(a.x > o.x + 9, 'chegou perto da parede');
  const z0 = a.z;
  w.setInput(a.id, { mx: 1, mz: 1, angle: 0, fire: false });
  step(w, 0.5);
  assert.ok(a.z > z0 + 1, 'desliza ao longo da parede');
  // borda do mundo
  put(a, 1, 1);
  w.setInput(a.id, { mx: -1, mz: -1, angle: 0, fire: false });
  step(w, 3);
  assert.ok(a.x >= 0 && a.z >= 0);
});

test('agua nao bloqueia, bloco alto (y>=2) tambem nao', () => {
  const { w, a } = mk();
  const o = plotOrigin(a.plotId);
  w.fillBox(a.id, { x1: 10, y1: 0, z1: 0, x2: 10, y2: 0, z2: 23, kind: 'water' });
  put(a, o.x + 5.5, o.z + 5.5);
  w.setInput(a.id, { mx: 1, mz: 0, angle: 0, fire: false });
  step(w, 2);
  assert.ok(a.x > o.x + 11);
});

test('tiro: dano de PvP, kill, evento e respawn invulneravel', () => {
  const { w, a, b } = mk();
  const ev = events(w);
  put(a, 3, 3);
  put(b, 8, 3);
  w.setInput(a.id, { mx: 0, mz: 0, angle: 0, fire: true });
  step(w, 0.1);
  step(w, 0.3);
  assert.equal(b.hp, 100 - CONFIG.SHOT.DAMAGE);
  assert.ok(ev.some((e) => e.kind === 'hit' && e.targetId === b.id && e.amount === 20));
  step(w, 2); // mais tiros ate matar
  assert.equal(b.alive, false);
  assert.equal(a.kills, 1);
  assert.equal(b.deaths, 1);
  const k = ev.find((e) => e.kind === 'kill');
  assert.equal(k.killerId, a.id);
  assert.equal(k.victimId, b.id);
  w.setInput(a.id, { mx: 0, mz: 0, angle: 0, fire: false });
  step(w, CONFIG.PLAYER.RESPAWN_S + 0.2);
  assert.equal(b.alive, true);
  assert.equal(b.hp, 100);
  assert.equal(w.plotAt(b.x, b.z), b.plotId);
  const dyn = w.dynamicState().players.find((p) => p.id === b.id);
  assert.equal(dyn.invuln, true);
});

test('tiro: parede solida para o projetil e alcance maximo', () => {
  const { w, a, b } = mk();
  put(a, 3, 3);
  put(b, 10, 3);
  w.setInput(a.id, { mx: 0, mz: 0, angle: 0, fire: false });
  // parede no terreno de qualquer um: usa terreno do dono a, bloco em coordenada de mundo
  const o = plotOrigin(a.plotId);
  put(a, o.x + 2.5, o.z + 5.5);
  put(b, o.x + 10.5, o.z + 5.5);
  w.placeBlocks(a.id, [{ x: 6, y: 0, z: 5, kind: 'stone' }]);
  w.setInput(a.id, { mx: 0, mz: 0, angle: 0, fire: true });
  step(w, 1.5);
  assert.equal(b.hp, 100);
});

test('invulneravel nao sofre dano', () => {
  const w = new World();
  const a = w.join('Ana');
  const b = w.join('Beto');
  put(a, 3, 3);
  put(b, 8, 3);
  w.setInput(a.id, { mx: 0, mz: 0, angle: 0, fire: true });
  step(w, 0.5);
  assert.equal(b.hp, 100);
});

test('NPC hostil ataca visitante e nunca o dono', () => {
  const { w, a, b } = mk();
  const o = plotOrigin(a.plotId);
  w.spawnNpc(a.id, { name: 'Guarda', behavior: 'guard', hostile: true, x: 12, z: 12, damage: 10, range: 1.5, hp: 100 });
  put(a, o.x + 12.5, o.z + 13);
  put(b, WORLD_SIZE - 3, WORLD_SIZE - 3);
  step(w, 3);
  assert.equal(a.hp, 100, 'dono imune');
  // visitante fora do terreno nao e atacado
  assert.equal(b.hp, 100);
  put(b, o.x + 12.5, o.z + 13);
  step(w, 3);
  assert.ok(b.hp < 100, `visitante deveria sofrer dano, hp=${b.hp}`);
});

test('NPC nao hostil nao ataca; jogador mata NPC e ele renasce', () => {
  const { w, a, b } = mk();
  const o = plotOrigin(a.plotId);
  const ev = events(w);
  const npc = w.spawnNpc(a.id, { name: 'Alvo', behavior: 'idle', x: 12, z: 12, hp: 40 });
  put(a, 3, 3); // dono fora da linha de tiro
  put(b, o.x + 12.5, o.z + 13);
  step(w, 2);
  assert.equal(b.hp, 100);
  put(b, o.x + 8.5, o.z + 12.5);
  w.setInput(b.id, { mx: 0, mz: 0, angle: 0, fire: true });
  step(w, 1.5);
  w.setInput(b.id, { mx: 0, mz: 0, angle: 0, fire: false });
  assert.ok(ev.some((e) => e.kind === 'kill' && e.victimId === npc.id && e.victimType === 'npc'));
  let st = w.dynamicState().npcs.find((n) => n.id === npc.id);
  assert.equal(st.alive, false);
  step(w, CONFIG.NPC.RESPAWN_S + 0.5);
  st = w.dynamicState().npcs.find((n) => n.id === npc.id);
  assert.equal(st.alive, true);
});

test('torreta atira sem se mover; patrulha e wander ficam no terreno', () => {
  const { w, a, b } = mk();
  const o = plotOrigin(a.plotId);
  const t = w.spawnNpc(a.id, { kind: 'turret', behavior: 'guard', hostile: true, x: 5, z: 12, range: 10, damage: 10 });
  const p = w.spawnNpc(a.id, { behavior: 'patrol', x: 2, z: 2, patrol: [{ x: 2, z: 2 }, { x: 8, z: 2 }], speed: 3 });
  const wd = w.spawnNpc(a.id, { behavior: 'wander', x: 12, z: 20, speed: 4 });
  put(a, 3, 3); // dono fora da linha de tiro
  put(b, o.x + 12.5, o.z + 12.5);
  step(w, 3);
  assert.ok(b.hp < 100, 'torreta acertou');
  const s = w.dynamicState().npcs;
  const nt = s.find((n) => n.id === t.id);
  assert.ok(Math.abs(nt.x - (o.x + 5.5)) < 1e-6 && Math.abs(nt.z - (o.z + 12.5)) < 1e-6);
  const np = s.find((n) => n.id === p.id);
  assert.ok(np.x > o.x + 5, `patrulha andou: ${np.x - o.x}`);
  step(w, 20);
  for (const n of w.dynamicState().npcs) {
    assert.equal(w.plotAt(n.x, n.z), a.plotId);
  }
  assert.ok(wd.id);
});

test('gatilho: cooldown, appliesTo, efeitos', () => {
  const { w, a, b } = mk();
  const o = plotOrigin(a.plotId);
  const ev = events(w);
  w.createTrigger(a.id, { name: 'cura', x: 4, z: 4, w: 2, d: 2, appliesTo: 'visitors', cooldownS: 2,
    effects: [{ type: 'damage', amount: 10 }, { type: 'message', text: 'oi' }, { type: 'score', amount: 5 }] });
  put(a, o.x + 4.5, o.z + 4.5);
  step(w, 0.5);
  assert.equal(a.hp, 100, 'dono ignorado por visitors');
  put(b, o.x + 4.5, o.z + 4.5);
  step(w, 0.2);
  assert.equal(b.hp, 90);
  assert.equal(b.score, 5);
  assert.ok(ev.some((e) => e.kind === 'message' && e.playerId === b.id && e.text === 'oi'));
  step(w, 1.0);
  assert.equal(b.hp, 90, 'em cooldown');
  step(w, 1.5);
  assert.equal(b.hp, 80, 'disparou de novo apos cooldown');
});

test('gatilho: dono nao sofre dano do proprio gatilho; teleporte e velocidade', () => {
  const { w, a } = mk();
  const o = plotOrigin(a.plotId);
  w.createTrigger(a.id, { x: 4, z: 4, appliesTo: 'everyone', effects: [{ type: 'damage', amount: 30 }] });
  put(a, o.x + 4.5, o.z + 4.5);
  step(w, 0.3);
  assert.equal(a.hp, 100);
  w.createTrigger(a.id, { x: 8, z: 8, effects: [{ type: 'teleport', x: 20, z: 20 }] });
  put(a, o.x + 8.5, o.z + 8.5);
  step(w, 0.2);
  assert.ok(Math.abs(a.x - (o.x + 20.5)) < 0.6 && Math.abs(a.z - (o.z + 20.5)) < 0.6, `${a.x},${a.z}`);
  w.createTrigger(a.id, { x: 0, z: 20, effects: [{ type: 'speed', multiplier: 2, seconds: 3 }] });
  put(a, o.x + 0.5, o.z + 20.5);
  step(w, 0.1);
  const x0 = a.x;
  w.setInput(a.id, { mx: 1, mz: 0, angle: 0, fire: false });
  step(w, 0.5);
  assert.ok(a.x - x0 > CONFIG.PLAYER.SPEED * 0.5 * 1.5, `deslocamento ${a.x - x0}`);
});

test('anti-prisao: teleporte para sala fechada e recusado; visitante murado volta ao spawn', () => {
  const { w, a, b } = mk();
  const o = plotOrigin(a.plotId);
  w.fillBox(a.id, { x1: 2, y1: 0, z1: 2, x2: 6, y2: 2, z2: 6, kind: 'stone', hollow: true });
  throwsMsg(() => w.createTrigger(a.id, { x: 10, z: 10, appliesTo: 'visitors',
    effects: [{ type: 'teleport', x: 4, z: 4 }] }), /enclosed/);
  // com porta o teleporte e aceito
  w.removeBox(a.id, { x1: 4, y1: 0, z1: 6, x2: 4, y2: 1, z2: 6 });
  w.createTrigger(a.id, { x: 10, z: 10, appliesTo: 'visitors', effects: [{ type: 'teleport', x: 4, z: 4 }] });
  put(b, o.x + 10.5, o.z + 10.5);
  step(w, 0.1);
  assert.ok(Math.floor(b.x - o.x) === 4 && Math.floor(b.z - o.z) === 4, `teleportado ${b.x - o.x},${b.z - o.z}`);
  // o dono fecha a porta com o visitante dentro: visitante volta ao proprio spawn
  w.placeBlocks(a.id, [{ x: 4, y: 0, z: 6, kind: 'stone' }]);
  assert.equal(w.plotAt(b.x, b.z), b.plotId, 'visitante preso foi mandado para o proprio terreno');
  // e o teleporte que ja existia, agora para dentro de sala fechada, nao prende ninguem
  put(b, o.x + 10.5, o.z + 10.5);
  step(w, 3);
  assert.ok(Math.floor(b.x - o.x) === 10 && Math.floor(b.z - o.z) === 10, `nao teleportou: ${b.x - o.x},${b.z - o.z}`);
});

test('anti-prisao: gatilhos de teleporte nao podem prender visitantes', () => {
  const { w, a, b } = mk();
  const o = plotOrigin(a.plotId);
  // 1) sala com porta; gatilho na porta manda de volta para dentro: recusado
  w.fillBox(a.id, { x1: 2, y1: 0, z1: 2, x2: 10, y2: 2, z2: 10, kind: 'stone', hollow: true });
  w.removeBox(a.id, { x1: 6, y1: 0, z1: 10, x2: 6, y2: 1, z2: 10 });
  throwsMsg(() => w.createTrigger(a.id, { x: 6, z: 10, appliesTo: 'visitors', cooldownS: 0.5,
    effects: [{ type: 'teleport', x: 6, z: 3 }] }), /no way out/);
  // ...mas so para o dono (visitante nunca e mandado de volta) e aceito
  w.createTrigger(a.id, { x: 6, z: 10, appliesTo: 'owner', effects: [{ type: 'teleport', x: 6, z: 3 }] });
  // 2) gatilhos em todas as bordas mandando para o centro: o que fecharia o cerco e recusado
  w.clearPlot(a.id);
  w.createTrigger(a.id, { x: 0, z: 0, w: 24, d: 1, appliesTo: 'visitors', effects: [{ type: 'teleport', x: 12, z: 12 }] });
  w.createTrigger(a.id, { x: 0, z: 23, w: 24, d: 1, appliesTo: 'visitors', effects: [{ type: 'teleport', x: 12, z: 12 }] });
  w.createTrigger(a.id, { x: 0, z: 0, w: 1, d: 24, appliesTo: 'visitors', effects: [{ type: 'teleport', x: 12, z: 12 }] });
  throwsMsg(() => w.createTrigger(a.id, { x: 23, z: 0, w: 1, d: 24, appliesTo: 'visitors',
    effects: [{ type: 'teleport', x: 12, z: 12 }, { type: 'speed', multiplier: 0.5, seconds: 10 }] }), /effects\[0\]: teleport target \(12, 12\) has no way out/);
  // outro destino tambem fica sem saida se a ultima borda livre virar teleporte: recusado
  throwsMsg(() => w.createTrigger(a.id, { x: 23, z: 0, w: 1, d: 24, appliesTo: 'everyone',
    effects: [{ type: 'teleport', x: 20, z: 20 }] }), /no way out/);
  // visitante consegue sair pela borda livre (leste)
  put(b, o.x + 12.5, o.z + 12.5);
  w.setInput(b.id, { mx: 1, mz: 0, angle: 0, fire: false });
  step(w, 3);
  assert.notEqual(w.plotAt(b.x, b.z), a.plotId, `visitante saiu: ${b.x - o.x},${b.z - o.z}`);
  w.setInput(b.id, { mx: 0, mz: 0, angle: 0, fire: false });
  // 3) portal de saida na porta (manda para fora) nao conta como prisao
  w.clearPlot(a.id);
  w.fillBox(a.id, { x1: 2, y1: 0, z1: 2, x2: 10, y2: 2, z2: 10, kind: 'stone', hollow: true });
  w.removeBox(a.id, { x1: 6, y1: 0, z1: 10, x2: 6, y2: 1, z2: 10 });
  w.createTrigger(a.id, { x: 6, z: 10, appliesTo: 'visitors', effects: [{ type: 'teleport', x: 20, z: 20 }] });
  w.createTrigger(a.id, { x: 15, z: 15, appliesTo: 'visitors', effects: [{ type: 'teleport', x: 6, z: 3 }] });
  // 4) gatilho criado antes das paredes: a prisao montada depois nao teleporta (vira chao)
  w.clearPlot(a.id);
  w.createTrigger(a.id, { x: 6, z: 10, appliesTo: 'visitors', cooldownS: 0.5, effects: [{ type: 'teleport', x: 6, z: 3 }] });
  w.fillBox(a.id, { x1: 2, y1: 0, z1: 2, x2: 10, y2: 2, z2: 10, kind: 'stone', hollow: true });
  w.removeBox(a.id, { x1: 6, y1: 0, z1: 10, x2: 6, y2: 1, z2: 10 });
  put(b, o.x + 6.5, o.z + 5.5);
  w.setInput(b.id, { mx: 0, mz: 1, angle: 0, fire: false });
  step(w, 4);
  assert.ok(b.z - o.z > 11, `visitante saiu pela porta com gatilho: ${b.x - o.x},${b.z - o.z}`);
});

test('teleporte/spawn/NPC: destino local x fica em origem + x + 0.5', () => {
  const { w, a } = mk();
  const o = plotOrigin(a.plotId);
  for (const [tx, want] of [[11, 11.5], [11.4, 11.9], [11.5, 12], [11.6, 12.1], [0, 0.5]]) {
    const pos = w._freeSpot(a.plotId, tx + 0.5, 5.5);
    assert.ok(Math.abs(pos.x - o.x - want) < 1e-9, `x=${tx}: ${pos.x - o.x} (esperado ${want})`);
  }
  w.createTrigger(a.id, { x: 3, z: 3, effects: [{ type: 'teleport', x: 11.5, z: 7 }] });
  put(a, o.x + 3.5, o.z + 3.5);
  step(w, 0.1);
  assert.ok(Math.abs(a.x - o.x - 12) < 1e-9 && Math.abs(a.z - o.z - 7.5) < 1e-9, `${a.x - o.x},${a.z - o.z}`);
  const npc = w.spawnNpc(a.id, { name: 'n', x: 4.5, z: 4 });
  const st = w.dynamicState().npcs.find((n) => n.id === npc.id);
  assert.ok(Math.abs(st.x - o.x - 5) < 1e-9 && Math.abs(st.z - o.z - 4.5) < 1e-9, `npc ${st.x - o.x},${st.z - o.z}`);
});

test('lava causa dano', () => {
  const { w, a } = mk();
  const o = plotOrigin(a.plotId);
  w.placeBlocks(a.id, [{ x: 3, y: 0, z: 3, kind: 'lava' }]);
  put(a, o.x + 3.5, o.z + 3.5);
  step(w, 1);
  assert.ok(a.hp <= 100 - 14 && a.hp >= 100 - 17, `hp=${a.hp}`);
});

test('edicao: contagens, oco, remocao, limpar', () => {
  const { w, a } = mk();
  assert.deepEqual(w.fillBox(a.id, { x1: 0, y1: 0, z1: 0, x2: 4, y2: 4, z2: 4, kind: 'brick' }), { placed: 125, total: 125 });
  assert.deepEqual(w.fillBox(a.id, { x1: 0, y1: 0, z1: 0, x2: 4, y2: 4, z2: 4, kind: 'wood', hollow: true }), { placed: 125 - 27 - 9, total: 125 }); // oco: paredes + teto, sem fundo
  assert.deepEqual(w.removeBox(a.id, { x1: 0, y1: 0, z1: 0, x2: 4, y2: 0, z2: 4 }), { removed: 25, total: 100 });
  assert.deepEqual(w.placeBlocks(a.id, [{ x: 20, y: 11, z: 20, kind: '#aabbcc' }]), { placed: 1, total: 101 });
  assert.equal(w.getPlot(a.plotId).blocks.length, 101);
  w.spawnNpc(a.id, { name: 'x' });
  w.clearPlot(a.id, { blocks: true, npcs: false, triggers: false });
  assert.equal(w.getPlot(a.plotId).blocks.length, 0);
  assert.equal(w.getPlot(a.plotId).npcs.length, 1);
  w.clearPlot(a.id, {});
  assert.equal(w.getPlot(a.plotId).npcs.length, 0);
});

test('validacao: erros claros', () => {
  const { w, a } = mk();
  throwsMsg(() => w.placeBlocks(a.id, [{ x: 24, y: 0, z: 0, kind: 'stone' }]), /x/);
  throwsMsg(() => w.placeBlocks(a.id, [{ x: 0, y: 12, z: 0, kind: 'stone' }]), /y/);
  throwsMsg(() => w.placeBlocks(a.id, [{ x: 0, y: 0, z: 0, kind: 'unobtainium' }]), /kind/);
  throwsMsg(() => w.placeBlocks(a.id, []), /non-empty/);
  throwsMsg(() => w.placeBlocks('p999', [{ x: 0, y: 0, z: 0, kind: 'stone' }]), /Unknown player/);
  throwsMsg(() => w.fillBox(a.id, { x1: 0, y1: 0, z1: 0, x2: 1, y2: 1, z2: 1 }), /kind/);
  throwsMsg(() => w.spawnNpc(a.id, { foo: 1 }), /foo|unknown/i);
  throwsMsg(() => w.spawnNpc(a.id, { behavior: 'patrol', patrol: [{ x: 1, z: 1 }] }), /patrol/);
  throwsMsg(() => w.spawnNpc(a.id, { hp: 99999 }), /hp/);
  throwsMsg(() => w.updateNpc(a.id, 'n9999', {}), /No NPC/);
  throwsMsg(() => w.createTrigger(a.id, { x: 0, z: 0, effects: [{ type: 'bogus' }] }), /type/);
  throwsMsg(() => w.createTrigger(a.id, { x: 0, z: 0, effects: [] }), /effects/);
  throwsMsg(() => w.createTrigger(a.id, { x: 22, z: 0, w: 5, effects: [{ type: 'heal', amount: 5 }] }), /fit/);
  throwsMsg(() => w.setPlotInfo(a.id, { title: 'x'.repeat(61) }), /title/);
  throwsMsg(() => w.setAppearance(a.id, { scale: 2 }), /scale/);
  throwsMsg(() => w.setAppearance(a.id, { color: 'red' }), /color/);
  assert.equal(w.setAppearance(a.id, { shape: 'robot', hat: 'crown', scale: 1.2, color: '#112233' }).shape, 'robot');
  assert.equal(w.setPlotInfo(a.id, { title: 'Casa', spawn: { x: 3, z: 3 } }).title, 'Casa');
  assert.equal(w.setPlotInfo(a.id, {}).blocks, undefined);
});

test('limites: blocos (nada gravado ao falhar), NPCs, gatilhos', () => {
  const { w, a } = mk();
  for (let y = 0; y < 10; y++) w.fillBox(a.id, { x1: 0, y1: y, z1: 0, x2: 23, y2: y, z2: 23, kind: 'stone' });
  // 10*576 = 5760; mais uma camada passa de 6000
  assert.ok(w.getPlot(a.plotId).blocks.length <= CONFIG.MAX_BLOCKS);
  const before = w.getPlot(a.plotId).blocks.length;
  throwsMsg(() => w.fillBox(a.id, { x1: 0, y1: 11, z1: 0, x2: 23, y2: 11, z2: 23, kind: 'gold' }), /limit/i);
  assert.equal(w.getPlot(a.plotId).blocks.length, before);
  const { w: w2, a: a2 } = mk();
  for (let i = 0; i < CONFIG.MAX_NPCS; i++) w2.spawnNpc(a2.id, { name: `n${i}` });
  throwsMsg(() => w2.spawnNpc(a2.id, {}), /limit/i);
  for (let i = 0; i < CONFIG.MAX_TRIGGERS; i++) w2.createTrigger(a2.id, { x: i, z: 0, effects: [{ type: 'heal', amount: 1 }] });
  throwsMsg(() => w2.createTrigger(a2.id, { x: 0, z: 1, effects: [{ type: 'heal', amount: 1 }] }), /limit/i);
});

test("evento 'plot' com debounce", async () => {
  const { w, a } = mk();
  await new Promise((r) => setTimeout(r, 150));
  const got = [];
  w.on('plot', (p) => got.push(p));
  w.placeBlocks(a.id, [{ x: 0, y: 0, z: 0, kind: 'stone' }]);
  w.placeBlocks(a.id, [{ x: 1, y: 0, z: 0, kind: 'stone' }]);
  w.placeBlocks(a.id, [{ x: 2, y: 0, z: 0, kind: 'stone' }]);
  assert.equal(got.length, 0);
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(got.length, 1);
  assert.equal(got[0].blocks.length, 3);
});

test('save/load preserva terrenos, jogadores e NPCs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mundo-w-'));
  const file = path.join(dir, 'world.json');
  try {
    const w = new World({ dataFile: file });
    const a = w.join('Ana');
    w.fillBox(a.id, { x1: 0, y1: 0, z1: 0, x2: 2, y2: 2, z2: 2, kind: 'gold' });
    const npc = w.spawnNpc(a.id, { name: 'Bob', x: 5, z: 5 });
    w.setAppearance(a.id, { shape: 'blob' });
    a.kills = 7;
    w.save();
    assert.ok(fs.existsSync(file));
    const w2 = new World({ dataFile: file });
    w2.load();
    const a2 = w2.getPlayerByToken(a.token);
    assert.equal(a2.id, a.id);
    assert.equal(a2.kills, 7);
    assert.equal(a2.appearance.shape, 'blob');
    assert.equal(w2.getPlot(a.plotId).blocks.length, 27);
    assert.equal(w2.getPlot(a.plotId).npcs[0].id, npc.id);
    const b2 = w2.join('Novo');
    assert.notEqual(b2.id, a.id);
    const n2 = w2.spawnNpc(b2.id, {});
    assert.notEqual(n2.id, npc.id);
    // carregar arquivo inexistente nao falha
    new World({ dataFile: path.join(dir, 'nao-existe.json') }).load();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('predio oco: jogador entra pela porta (chao interno livre)', () => {
  const { w, a } = mk();
  const o = plotOrigin(a.plotId);
  w.fillBox(a.id, { x1: 4, y1: 0, z1: 2, x2: 10, y2: 4, z2: 8, kind: 'stone', hollow: true });
  w.removeBox(a.id, { x1: 7, y1: 0, z1: 8, x2: 7, y2: 1, z2: 8 });
  put(a, o.x + 7.5, o.z + 11.5);
  w.setInput(a.id, { mx: 0, mz: -1, angle: 0, fire: false });
  step(w, 1.5);
  const lz = a.z - o.z;
  assert.ok(lz < 4, `jogador deveria estar dentro do predio, z local=${lz}`);
  assert.ok(lz > 3, `parede do fundo (z=2) deve bloquear, z local=${lz}`);
  // paredes continuam solidas: sem porta nao entra
  put(a, o.x + 5.5, o.z + 11.5);
  step(w, 1.5);
  assert.ok(a.z - o.z > 8.5, `parede sem porta bloqueia, z local=${a.z - o.z}`);
});

test('porta de 1 tile: corner assist alinha quem chega fora do centro', () => {
  const { w, a } = mk();
  const o = plotOrigin(a.plotId);
  w.fillBox(a.id, { x1: 3, y1: 0, z1: 3, x2: 9, y2: 4, z2: 9, kind: 'brick', hollow: true });
  w.removeBox(a.id, { x1: 6, y1: 0, z1: 9, x2: 6, y2: 1, z2: 9 });
  const inside = () => a.z - o.z < 9 && a.x - o.x > 4 && a.x - o.x < 9;
  // so 'norte', 0.3 tile fora do centro da porta (dos dois lados): entra em 1 s
  for (const off of [0.3, -0.3]) {
    put(a, o.x + 6.5 + off, o.z + 11);
    w.setInput(a.id, { mx: 0, mz: -1, angle: 0, fire: false });
    step(w, 1);
    assert.ok(inside(), `offset ${off}: deveria entrar, local=(${a.x - o.x}, ${a.z - o.z})`);
  }
  // diagonal (W+D) mirando a parede a esquerda da porta: desliza e entra
  put(a, o.x + 4.5, o.z + 11.5);
  w.setInput(a.id, { mx: Math.SQRT1_2, mz: -Math.SQRT1_2, angle: 0, fire: false });
  let entered = false;
  for (let i = 0; i < 30; i++) { w.tick(0.05); entered ||= inside(); }
  assert.ok(entered, 'diagonal rumo a porta deveria entrar');
  // diagonal que chega a parede ate ~0.45 alem do centro da porta (dos dois lados): entra
  for (const dir of [-1, 1]) {
    for (const past of [0.35, 0.4, 0.45]) {
      const xAt = 6.5 + dir * past; // x local ao tocar a face da parede (z = 10.4)
      put(a, o.x + xAt - dir * 2.4, o.z + 12.8);
      w.setInput(a.id, { mx: dir * Math.SQRT1_2, mz: -Math.SQRT1_2, angle: 0, fire: false });
      let inn = false;
      for (let i = 0; i < 40; i++) { w.tick(0.05); inn ||= inside(); }
      assert.ok(inn, `diagonal ${dir} passando ${past} do centro deveria entrar, local=(${a.x - o.x}, ${a.z - o.z})`);
    }
  }
  // quem ja esta entrando e raspa no batente nao e puxado de volta para fora
  put(a, o.x + 6.26, o.z + 10.408);
  w.setInput(a.id, { mx: -Math.SQRT1_2, mz: -Math.SQRT1_2, angle: 0, fire: false });
  let inn2 = false;
  for (let i = 0; i < 40; i++) { w.tick(0.05); inn2 ||= inside(); }
  assert.ok(inn2, `no batente deveria entrar, local=(${a.x - o.x}, ${a.z - o.z})`);
  // longe da porta (> CORNER_ASSIST do centro) a parede continua bloqueando
  put(a, o.x + 7.5, o.z + 11);
  w.setInput(a.id, { mx: 0, mz: -1, angle: 0, fire: false });
  step(w, 1);
  assert.ok(a.z - o.z > 10, `sem porta perto nao entra, z local=${a.z - o.z}`);
});

test('tiro de NPC nao sai do terreno do NPC', () => {
  const { w, a, b } = mk();
  const o = plotOrigin(a.plotId);
  put(b, o.x + 12.5, o.z - 3); // na rua, logo ao norte do terreno de a
  w._spawnShot(o.x + 12.5, o.z + 1.5, -Math.PI / 2, 0.4, {
    ownerId: 'n999', ownerType: 'npc', ownerName: 'Torre', plotId: a.plotId, damage: 10, range: 18.5,
  });
  step(w, 1);
  assert.equal(b.hp, 100);
  assert.equal(w.shots.length, 0);
});

test('terrenos vazios de jogadores offline sao liberados; com construcao nao', () => {
  const { w, a, b } = mk();
  w.placeBlocks(a.id, [{ x: 1, y: 0, z: 1, kind: 'stone' }]);
  w.setOnline(a.id, false);
  w.setOnline(b.id, false);
  assert.deepEqual(w.reclaimIdlePlots(60000), []); // ainda dentro do prazo
  const freed = w.reclaimIdlePlots(60000, Date.now() + 61000);
  assert.deepEqual(freed, [b.plotId]);
  assert.equal(w.getPlot(b.plotId).ownerId, null);
  assert.equal(w.getPlayerByToken(b.token), null);
  assert.equal(w.getPlot(a.plotId).ownerId, a.id);
  assert.ok(w.getPlayerByToken(a.token));
  const c = w.join('Caio');
  assert.ok(c.plotId === b.plotId || w.getPlot(b.plotId).ownerId === null);
});

test('mapas por entidade sao podados (cooldown de gatilho, falas de NPC)', () => {
  const { w, a, b } = mk();
  const o = plotOrigin(a.plotId);
  const t = w.createTrigger(a.id, { x: 2, z: 2, cooldownS: 1, effects: [{ type: 'score', amount: 1 }] });
  const n = w.spawnNpc(a.id, { name: 'Vovo', x: 6, z: 6, dialogue: 'Oi' });
  put(b, o.x + 2.5, o.z + 2.5);
  step(w, 0.1);
  assert.ok(b._trigCd.has(t.id));
  w.removeTrigger(a.id, t.id);
  assert.equal(b._trigCd.has(t.id), false);
  put(b, o.x + 6.5, o.z + 6.5);
  step(w, 0.1);
  assert.ok(w.npcRt.get(n.id).talked.has(b.id));
  w.setOnline(b.id, false);
  assert.equal(w.npcRt.get(n.id).talked.has(b.id), false);
});
