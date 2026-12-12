// Ponto de entrada do cliente: liga rede, cena, entidades, entrada do usuário e HUD.
import * as THREE from 'three';
import { World3D } from './scene.js';
import { Entities } from './entities.js';
import { Hud } from './hud.js';
import { Net, storage } from './net.js';

const world = new World3D(document.getElementById('game'));
const entities = new Entities(world, document.getElementById('labels'));
const hud = new Hud();

let me = { id: null, plotId: null };

// Mundo de fundo para a tela de entrada (antes do welcome), com as constantes padrão da SPEC.
const PREVIEW_CONFIG = {
  GRID: 5, PLOT_SIZE: 24, ROAD: 6, MAX_HEIGHT: 12,
  PLAYER: { MAX_HP: 100, RESPAWN_S: 3 }, SHOT: { RANGE: 18 },
  BLOCK_TYPES: { grass: '#5a9e4b', stone: '#8d9199', wood: '#a9773f', brick: '#b5523f', glass: '#bfe6f2', leaves: '#3f7d3a', neon: '#39f0c8', water: '#3f8fd8' },
};
world.init({
  config: PREVIEW_CONFIG, worldSize: 156,
  plots: Array.from({ length: 25 }, (_, id) => ({ id, ownerId: null, ownerName: null, title: '', blocks: [], npcs: [], triggers: [] })),
});
let joined = false;
let lastKiller = null;

// ---------- rede ----------
const net = new Net({
  welcome(msg) {
    me = { id: msg.you.id, plotId: msg.you.plotId };
    world.setMyPlot(me.plotId);
    world.init(msg.world);
    entities.reset();
    entities.setConfig(msg.world.config);
    entities.setMe(me.id);
    hud.setWorld(msg.world, msg.you);
    if (!joined) {
      joined = true;
      hud.hideLogin();
      hud.toast('Bem-vindo ao Mundo IA! Clique em “Conectar minha IA” para construir no seu terreno.');
      // começa a câmera sobre o próprio terreno
      const o = myPlotCenter(msg.world);
      if (o) { world.camTarget.set(o.x, 0, o.z); }
    }
  },
  state(msg) {
    entities.pushSnapshot(msg);
    const mine = msg.players?.find((p) => p.id === me.id);
    if (mine) hud.updateMe(mine);
    hud.updateScoreboard(msg.players || []);
  },
  plot(plot) {
    if (!plot || plot.id == null) return;
    world.updatePlot(plot);
    hud.setPlot(plot);
  },
  event(evt) {
    switch (evt.kind) {
      case 'kill':
        hud.killFeed(evt);
        if (evt.victimId === me.id) { lastKiller = evt.killerName || null; hud.setKiller(lastKiller); }
        if (evt.killerId === me.id && evt.victimId !== me.id) hud.toast(`Você abateu ${evt.victimName}!`);
        break;
      case 'hit':
        entities.onHit(evt);
        break;
      case 'message':
        if (!evt.playerId || evt.playerId === me.id) {
          if (!entities.speakNpc(evt)) hud.toast(evt.text);
        }
        break;
      case 'chat':
        hud.chatLine(evt.name, evt.text);
        entities.speakPlayer(evt.name, evt.text);
        break;
      case 'join':
        if (evt.playerId !== me.id) hud.chatLine(null, `${evt.name} entrou no mundo.`, true);
        break;
      case 'leave':
        hud.chatLine(null, `${evt.name} saiu.`, true);
        break;
    }
  },
  error(message) {
    const text = message === 'WORLD_FULL' ? 'O mundo está cheio: não há terrenos livres.' : message;
    if (!joined) { hud.lastLoginError = text; hud.loginError(text); }
    else hud.toast(text, 'err');
  },
  status(ok) { if (joined) hud.setConnected(ok); },
  closed(code) {
    if (code === 4000) hud.showBanner('Conexão encerrada: você entrou em outra aba. Recarregue a página para jogar aqui.');
    else if (!joined) hud.loginError(hud.lastLoginError || 'Não foi possível entrar.');
    else hud.showBanner('Conexão recusada pelo servidor. Recarregue a página.');
  },
});

function myPlotCenter(w) {
  const p = w.plots.find((q) => q.id === me.plotId);
  if (!p) return null;
  const C = w.config;
  const col = p.id % C.GRID, row = Math.floor(p.id / C.GRID);
  const ox = C.ROAD + col * (C.PLOT_SIZE + C.ROAD), oz = C.ROAD + row * (C.PLOT_SIZE + C.ROAD);
  return { x: ox + (p.spawn?.x ?? C.PLOT_SIZE / 2) + 0.5, z: oz + (p.spawn?.z ?? C.PLOT_SIZE / 2) + 0.5 };
}

entities.on('meHit', () => { hud.hurt(); world.shake = Math.max(world.shake, 0.25); });
hud.setupChat((text) => net.sendChat(text));

const startGame = (name) => {
  storage.name = name;
  net.connect(name);
};
hud.showLogin(storage.name, !!storage.token, startGame);
// Já jogou neste navegador: entra direto com o token salvo.
if (storage.name && storage.token) {
  hud.loginError('Conectando…');
  startGame(storage.name);
}

// ---------- entrada ----------
const keys = new Set();
const mouse = { x: 0, y: 0, ndcX: 0, ndcY: 0, down: false, inside: false };
const canvas = world.renderer.domElement;

const typing = () => hud.chatOpen || hud.loginVisible || document.activeElement?.tagName === 'INPUT';

window.addEventListener('keydown', (e) => {
  if (hud.loginVisible) return;
  if (e.key === 'Escape' && hud.aiOpen) { hud.toggleAi(false); return; }
  if (typing()) return;
  if (e.key === 'Enter') { e.preventDefault(); keys.clear(); hud.openChat(); return; }
  keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); mouse.down = false; });

canvas.addEventListener('pointermove', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true;
  mouse.ndcX = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
});
canvas.addEventListener('pointerleave', () => { mouse.inside = false; });
canvas.addEventListener('pointerdown', (e) => {
  if (e.button === 0) { mouse.down = true; canvas.setPointerCapture?.(e.pointerId); }
  if (hud.chatOpen) hud.closeChat();
});
window.addEventListener('pointerup', (e) => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  world.addZoom(Math.sign(e.deltaY) * 0.12);
}, { passive: false });

const aim = new THREE.Vector3();
let lastAngle = 0;

function readInput(myPos) {
  let mx = 0, mz = 0;
  if (!typing() && !hud.aiOpen) {
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  }
  const len = Math.hypot(mx, mz);
  if (len > 0) { mx /= len; mz /= len; }
  let hasAim = false;
  if (myPos && world.aimPoint(mouse.ndcX, mouse.ndcY, aim)) {
    hasAim = true;
    const dx = aim.x - myPos.x, dz = aim.z - myPos.z;
    if (dx * dx + dz * dz > 0.04) lastAngle = Math.atan2(dz, dx); // direção = (cos, sin) em x/z
  }
  const fire = (mouse.down || keys.has('Space')) && !hud.aiOpen && !typing();
  return { mx, mz, angle: lastAngle, fire, hasAim };
}

// ---------- laço principal ----------
let prev = performance.now();
const camTarget = new THREE.Vector3();
const helpEl = document.getElementById('help');
let helpHideAt = null;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - prev) / 1000);
  prev = now;
  const t = now / 1000;

  entities.update(dt, t, world.camera);
  const myPos = entities.getMe();

  if (joined) {
    const input = readInput(myPos);
    net.sendInput(input);
    // dica de controles: some ~6 s depois do primeiro movimento ou após 1 min de jogo
    if (helpHideAt === null) helpHideAt = t + 60;
    if ((input.mx || input.mz) && helpHideAt > t + 6) helpHideAt = t + 6;
    if (t >= helpHideAt && helpEl && !helpEl.classList.contains('faded')) helpEl.classList.add('faded');
    entities.setAim(input.hasAim && mouse.inside && !hud.aiOpen ? aim : null, myPos);
    world.updateCutaway(dt, myPos && myPos.alive !== false ? myPos : null);
    if (myPos) {
      camTarget.set(myPos.x, 0, myPos.z);
      world.updateCamera(dt, camTarget);
    } else world.updateCamera(dt, null);

    const npcList = [];
    for (const a of entities.npcs.values()) npcList.push({ x: a.x, z: a.z, alive: a.alive, hostile: a.def?.hostile });
    const plist = [];
    for (const [id, a] of entities.players) plist.push({ id, x: a.x, z: a.z, angle: a.angle, alive: a.alive, appearance: a.data?.appearance });
    if ((frame.mm = (frame.mm || 0) + 1) % 2 === 0) hud.drawMinimap(plist, npcList, me.id, world.camTarget, t);
  } else {
    // tela de entrada: câmera girando devagar sobre o mundo vazio
    world.camTarget.set(78 + Math.cos(t * 0.1) * 20, 0, 78 + Math.sin(t * 0.1) * 20);
    world.updateCamera(dt, null);
  }

  world.animate(dt, t);
  world.render();
}
requestAnimationFrame(frame);
