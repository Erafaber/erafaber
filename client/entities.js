// Entidades dinâmicas: jogadores, NPCs, tiros, partículas, efeitos e rótulos.
// Interpola entre snapshots de 20 Hz com um pequeno atraso fixo.
import * as THREE from 'three';
import { buildCharacter, buildNpc, disposeModel } from './models.js';

const INTERP_DELAY = 110; // ms
const SHOT_Y = 0.9;
const TELEPORT_DIST = 3.5;

const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
// Convenção de ângulo (ver NOTES.md): direção = (cos(angle), sin(angle)) no plano x/z.
export const yawFromAngle = (angle) => Math.PI / 2 - angle;

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function trailTexture() {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 16, 128);
  const side = g.createLinearGradient(0, 0, 16, 0);
  side.addColorStop(0, 'rgba(0,0,0,1)'); side.addColorStop(0.5, 'rgba(0,0,0,0)'); side.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = side;
  g.fillRect(0, 0, 16, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- partículas (um único InstancedMesh) ----------
class Particles {
  constructor(scene, max = 700) {
    this.max = max;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.13, 0.13),
      new THREE.MeshBasicMaterial({ toneMapped: false }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.p = [];
    for (let i = 0; i < max; i++) this.p.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, s: 1, rot: 0 });
    this.next = 0;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.v = new THREE.Vector3();
    this.sc = new THREE.Vector3();
    this.c = new THREE.Color();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) { this.mesh.setMatrixAt(i, zero); this.mesh.setColorAt(i, this.c.set(1, 1, 1)); }
    scene.add(this.mesh);
  }
  emit(x, y, z, color, count, { speed = 4, up = 3, life = 0.6, gravity = 12, size = 1 } = {}) {
    const col = this.c.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.next; this.next = (this.next + 1) % this.max;
      const p = this.p[i];
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.3 + Math.random() * 0.7);
      Object.assign(p, { x, y, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: up * (0.4 + Math.random()),
        life: life * (0.6 + Math.random() * 0.6), g: gravity, s: size * (0.6 + Math.random() * 0.8), rot: Math.random() * 6 });
      p.max = p.life;
      this.mesh.setColorAt(i, col);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i];
      if (p.life <= 0) continue;
      any = true;
      p.life -= dt;
      p.vy -= p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.07) { p.y = 0.07; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; }
      p.rot += dt * 8;
      const k = Math.max(0, p.life / p.max);
      const s = p.life > 0 ? p.s * (0.3 + 0.7 * k) : 0;
      this.q.setFromEuler(this.e.set(p.rot, p.rot * 0.7, 0));
      this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.sc.set(s, s, s));
      this.mesh.setMatrixAt(i, this.m);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------- anéis / colunas de luz ----------
class Rings {
  constructor(scene, glowTex) {
    this.scene = scene;
    this.list = [];
    this.ringGeo = new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2);
    this.pillarGeo = new THREE.CylinderGeometry(0.7, 0.7, 4, 24, 1, true).translate(0, 2, 0);
    this.glowTex = glowTex;
  }
  ring(x, z, color, { life = 0.5, from = 0.3, to = 2.5, y = 0.06 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(this.ringGeo, mat);
    m.position.set(x, y, z);
    this.scene.add(m);
    this.list.push({ m, mat, t: 0, life, from, to, type: 'ring' });
  }
  pillar(x, z, color, life = 0.9) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(this.pillarGeo, mat);
    m.position.set(x, 0, z);
    this.scene.add(m);
    this.list.push({ m, mat, t: 0, life, type: 'pillar' });
  }
  flash(x, y, z, color, size = 2.2, life = 0.18) {
    const mat = new THREE.SpriteMaterial({ map: this.glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true });
    const s = new THREE.Sprite(mat);
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    this.scene.add(s);
    this.list.push({ m: s, mat, t: 0, life, size, type: 'flash' });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i];
      r.t += dt;
      const k = Math.min(1, r.t / r.life);
      if (r.type === 'ring') {
        const s = lerp(r.from, r.to, 1 - (1 - k) ** 3);
        r.m.scale.set(s, 1, s);
        r.mat.opacity = 0.9 * (1 - k);
      } else if (r.type === 'pillar') {
        r.m.scale.set(1 - k * 0.6, 1 + k * 0.5, 1 - k * 0.6);
        r.mat.opacity = 0.6 * (1 - k);
      } else {
        r.m.scale.setScalar(r.size * (1 + k * 0.5));
        r.mat.opacity = 1 - k;
      }
      if (k >= 1) {
        this.scene.remove(r.m);
        r.mat.dispose();
        this.list.splice(i, 1);
      }
    }
  }
}

// ---------- rótulos HTML ----------
class Label {
  constructor(root, cls) {
    this.el = document.createElement('div');
    this.el.className = 'tag ' + cls;
    this.name = document.createElement('div');
    this.name.className = 'tag-name';
    this.hpWrap = document.createElement('div');
    this.hpWrap.className = 'tag-hp';
    this.hp = document.createElement('div');
    this.hpWrap.appendChild(this.hp);
    this.el.append(this.name, this.hpWrap);
    root.appendChild(this.el);
    this._text = null; this._frac = -1; this._vis = true;
  }
  set(text, frac) {
    if (text !== this._text) { this.name.textContent = text; this._text = text; }
    frac = Math.max(0, Math.min(1, frac));
    if (Math.abs(frac - this._frac) > 0.001) {
      this._frac = frac;
      this.hp.style.width = (frac * 100).toFixed(1) + '%';
      this.hpWrap.className = 'tag-hp' + (frac < 0.3 ? ' low' : frac < 0.6 ? ' mid' : '');
    }
  }
  place(x, y, visible) {
    if (visible !== this._vis) { this.el.style.display = visible ? '' : 'none'; this._vis = visible; }
    if (visible) {
      this.sx = x; this.sy = y; // posição na tela (base do rótulo), usada pelos números de dano
      this.el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }
  say(text, ms = 4500) {
    if (!this.bubble) {
      this.bubble = document.createElement('div');
      this.bubble.className = 'bubble';
      this.el.prepend(this.bubble);
    }
    this.bubble.textContent = text;
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = setTimeout(() => { this.bubble?.remove(); this.bubble = null; }, ms);
  }
  remove() { clearTimeout(this.bubbleTimer); this.el.remove(); }
}

// ---------- entidade (jogador ou NPC) ----------
class Avatar {
  constructor(scene, labels, model, sig, isNpc, cls) {
    this.scene = scene;
    this.model = model;
    this.sig = sig;
    this.isNpc = isNpc;
    this.flash = 0;
    this.walk = 0;
    this.x = 0; this.z = 0; this.angle = 0;
    this.prevX = null; this.prevZ = null;
    this.alive = true;
    this.invuln = false;
    this.lastShot = 0;
    scene.add(model.root);
    this.label = new Label(labels, cls);
    this.bubble = null;
    // anel no chão: identifica o personagem visto de cima
    this.ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false });
    this.ring = new THREE.Mesh(_ringGeo || (_ringGeo = new THREE.RingGeometry(0.5, 0.64, 36).rotateX(-Math.PI / 2)), this.ringMat);
    this.ring.renderOrder = 3;
    scene.add(this.ring);
  }
  setRing(color, opacity = 0.75) {
    if (this._ringColor !== color) { this.ringMat.color.set(color); this._ringColor = color; }
    this.ringMat.opacity = opacity;
  }
  setModel(model, sig) {
    this.scene.remove(this.model.root);
    disposeModel(this.model);
    this.model = model;
    this.sig = sig;
    this.scene.add(model.root);
    if (this.shield) model.root.add(this.shield);
  }
  dispose() {
    this.scene.remove(this.model.root);
    this.scene.remove(this.ring);
    this.ringMat.dispose();
    this.shield?.material.dispose();
    disposeModel(this.model);
    this.label.remove();
  }
}

export class Entities {
  constructor(world3d, labelsEl) {
    this.w = world3d;
    this.scene = world3d.scene;
    this.labelsEl = labelsEl;
    this.snaps = [];
    this.players = new Map();
    this.npcs = new Map();
    this.shots = new Map();
    this.config = null;
    this.meId = null;
    this.delayed = [];
    this.floaters = [];
    this.glowTex = glowTexture();
    this.trailTex = trailTexture();
    this.particles = new Particles(this.scene);
    this.rings = new Rings(this.scene, this.glowTex);
    this.shotCore = new THREE.SphereGeometry(0.13, 12, 8);
    this.trailGeo = new THREE.PlaneGeometry(0.28, 1.6).rotateX(-Math.PI / 2).translate(0, 0, -0.8);
    this.shotMats = new Map();
    this.shieldGeo = new THREE.SphereGeometry(0.85, 24, 16);
    this.v = new THREE.Vector3();
    this.listeners = {};
    this.latest = null; // último snapshot recebido

    // retícula de mira no chão
    const ret = new THREE.Group();
    const retMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
    ret.add(new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 32).rotateX(-Math.PI / 2), retMat));
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12).rotateX(-Math.PI / 2), retMat);
    ret.add(dot);
    ret.renderOrder = 5;
    ret.visible = false;
    this.reticle = ret;
    this.scene.add(ret);
    // linha de mira
    const lineGeo = new THREE.PlaneGeometry(0.06, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    this.aimLine = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }));
    this.aimLine.visible = false;
    this.scene.add(this.aimLine);
  }

  on(name, fn) { this.listeners[name] = fn; }
  emit(name, ...args) { this.listeners[name]?.(...args); }

  setConfig(config) { this.config = config; }
  setMe(id) { this.meId = id; }

  reset() {
    for (const a of this.players.values()) a.dispose();
    for (const a of this.npcs.values()) a.dispose();
    for (const s of this.shots.values()) this.scene.remove(s.group);
    this.players.clear(); this.npcs.clear(); this.shots.clear();
    this.snaps = [];
    this.latest = null;
  }

  pushSnapshot(msg) {
    const now = performance.now();
    const last = this.snaps[this.snaps.length - 1];
    const time = last ? Math.max(now, last.time + 10) : now;
    const snap = {
      time,
      players: new Map((msg.players || []).map((p) => [p.id, p])),
      npcs: new Map((msg.npcs || []).map((n) => [`${n.plotId}:${n.id}`, n])),
      shots: new Map((msg.shots || []).map((s) => [s.id, s])),
    };
    this.snaps.push(snap);
    while (this.snaps.length > 2 && this.snaps[1].time < now - INTERP_DELAY - 400) this.snaps.shift();
    this.latest = snap;
  }

  later(fn) { this.delayed.push({ at: performance.now() + INTERP_DELAY, fn }); }

  _npcDef(plotId, id) {
    const p = this.w.plots.get(plotId);
    return p?.plot.npcs?.find((n) => n.id === id) || null;
  }

  // ----- eventos -----
  onHit(evt) {
    this.later(() => {
      const isMe = evt.targetType === 'player' && evt.targetId === this.meId;
      let ent = null;
      if (evt.targetType === 'player') ent = this.players.get(evt.targetId);
      else {
        let best = Infinity;
        for (const a of this.npcs.values()) {
          if (a.npcId !== evt.targetId) continue;
          const d = (a.x - evt.x) ** 2 + (a.z - evt.z) ** 2;
          if (d < best) { best = d; ent = a; }
        }
      }
      if (ent) ent.flash = 1;
      const y = ent ? Math.min(1.1, ent.model.headY * 0.55) : SHOT_Y;
      this.particles.emit(evt.x, y, evt.z, '#ffd36b', 9, { speed: 4.5, up: 3, life: 0.4, size: 0.8 });
      this.particles.emit(evt.x, y, evt.z, '#ff5a3a', 5, { speed: 3, up: 2, life: 0.5, size: 0.9 });
      this.rings.flash(evt.x, y, evt.z, '#ffb347', 1.8, 0.16);
      if (evt.amount) this._floater(evt.x, (ent?.model.headY || 1.6) - 0.2, evt.z, `-${Math.round(evt.amount)}`, isMe, ent);
      if (isMe) this.emit('meHit', evt.amount);
    });
  }

  // Número de dano. Com alvo conhecido ele nasce acima do rótulo (nome + barra de vida) do
  // alvo, para não cobrir os dois; sem alvo, flutua a partir do ponto do impacto.
  _floater(x, y, z, text, isMe, ent = null) {
    const el = document.createElement('div');
    el.className = 'dmg';
    el.textContent = text;
    if (isMe) el.style.color = '#ff7a7a';
    this.labelsEl.appendChild(el);
    this.floaters.push({ el, x: x + (Math.random() - 0.5) * 0.6, y, z, t: 0, ent, dx: (Math.random() - 0.5) * 28 });
  }

  // ----- interpolação -----
  _sample(rt) {
    const s = this.snaps;
    if (!s.length) return null;
    let k = -1;
    for (let i = s.length - 1; i >= 0; i--) if (s[i].time <= rt) { k = i; break; }
    if (k === -1) return { a: s[0], b: s[0], t: 0 };
    if (k === s.length - 1) return { a: s[k], b: s[k], t: 0 };
    const a = s[k], b = s[k + 1];
    return { a, b, t: (rt - a.time) / Math.max(1, b.time - a.time) };
  }

  _interp(pa, pb, t) {
    if (!pa) return { x: pb.x, z: pb.z, angle: pb.angle || 0 };
    if ((pa.x - pb.x) ** 2 + (pa.z - pb.z) ** 2 > TELEPORT_DIST ** 2) return { x: pb.x, z: pb.z, angle: pb.angle || 0 };
    return { x: lerp(pa.x, pb.x, t), z: lerp(pa.z, pb.z, t), angle: lerpAngle(pa.angle || 0, pb.angle || 0, t) };
  }

  getMe() {
    const a = this.players.get(this.meId);
    return a ? { x: a.x, z: a.z, alive: a.alive, data: a.data } : null;
  }

  setAim(point, from) {
    if (!point || !from) { this.reticle.visible = false; this.aimLine.visible = false; return; }
    this.reticle.visible = true;
    this.reticle.position.set(point.x, 0.04, point.z);
    const dx = point.x - from.x, dz = point.z - from.z;
    const len = Math.min(Math.hypot(dx, dz), this.config?.SHOT?.RANGE || 18);
    this.aimLine.visible = from.alive !== false && len > 0.8;
    this.aimLine.position.set(from.x, 0.03, from.z);
    this.aimLine.rotation.y = Math.atan2(dx, dz);
    this.aimLine.scale.set(1, 1, Math.max(0.01, len - 0.4));
  }

  _shotMat(color) {
    let m = this.shotMats.get(color);
    if (!m) {
      const c = new THREE.Color(color);
      m = {
        core: new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color('#ffffff'), 0.65), toneMapped: false }),
        glow: new THREE.SpriteMaterial({ map: this.glowTex, color: c, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }),
        trail: new THREE.MeshBasicMaterial({ map: this.trailTex, color: c, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, side: THREE.DoubleSide }),
      };
      this.shotMats.set(color, m);
    }
    return m;
  }

  _shotColor(ownerId) {
    const p = this.latest?.players.get(ownerId);
    if (p) {
      const c = new THREE.Color(p.appearance?.color || '#ffd36b');
      const hsl = {}; c.getHSL(hsl);
      c.setHSL(hsl.h, Math.min(1, hsl.s + 0.2), 0.62);
      return '#' + c.getHexString();
    }
    return '#ff4a3a'; // tiros de NPC
  }

  update(dt, t, camera) {
    const now = performance.now();
    for (let i = this.delayed.length - 1; i >= 0; i--) {
      if (this.delayed[i].at <= now) { const d = this.delayed[i]; this.delayed.splice(i, 1); d.fn(); }
    }
    const smp = this._sample(now - INTERP_DELAY);
    if (smp && this.config) {
      this._updatePlayers(smp, dt, t);
      this._updateNpcs(smp, dt, t);
      this._updateShots(smp, dt, t);
    }
    this.particles.update(dt);
    this.rings.update(dt);
    this._updateLabels(camera, dt);
  }

  _animate(a, dt, t, moved) {
    const m = a.model;
    const speed = moved / Math.max(dt, 1e-3);
    const moving = speed > 0.5;
    a.walk += moved * 2.4;
    a.moveBlend = lerp(a.moveBlend || 0, moving ? 1 : 0, 1 - Math.exp(-dt * 10));
    const sw = Math.sin(a.walk) * 0.7 * a.moveBlend;
    m.parts.legs.forEach((l, i) => { l.rotation.x = (i % 2 ? sw : -sw) * (m.parts.legs.length === 4 ? (i < 2 ? 1 : -1) : 1); });
    if (m.parts.arms[0]) m.parts.arms[0].rotation.x = sw * 0.8;
    const idle = Math.sin(t * 2.2 + (a.phase || 0));
    if (m.parts.blob) {
      const hop = Math.abs(Math.sin(a.walk * 0.8)) * a.moveBlend;
      m.body.position.y = hop * 0.25;
      const sq = 1 + idle * 0.03 - hop * 0.08;
      m.parts.blob.scale.set(1 / Math.sqrt(sq), (m.kind === 'slime' ? 1.1 : 0.88) * sq, 1 / Math.sqrt(sq));
    } else {
      m.body.position.y = Math.abs(Math.sin(a.walk)) * 0.06 * a.moveBlend + idle * 0.01;
    }
    if (m.parts.tail) m.parts.tail.rotation.z = Math.sin(t * 6) * 0.4;
    // brilho de acerto
    if (a.flash > 0 || a.flashOn) {
      a.flash = Math.max(0, a.flash - dt * 6);
      const k = a.flash;
      for (const mat of m.mats) {
        mat.emissive.copy(mat.userData.baseEmissive).lerp(_white, k);
        mat.emissiveIntensity = lerp(mat.userData.baseIntensity, 1.6, k);
      }
      a.flashOn = k > 0;
    }
  }

  _applyLife(a, d, isPlayer) {
    const alive = d.alive !== false;
    if (a.alive && !alive) {
      // morte: explosão de partículas na cor do personagem
      const col = isPlayer ? (d.appearance?.color || '#ffffff') : (a.def?.color || '#ffffff');
      this.particles.emit(a.x, 0.8, a.z, col, 26, { speed: 5, up: 5, life: 0.9, size: 1.3 });
      this.particles.emit(a.x, 0.8, a.z, '#ffffff', 10, { speed: 3, up: 4, life: 0.6, size: 0.8 });
      this.rings.ring(a.x, a.z, '#ff5a5f', { life: 0.6, to: 3 });
      this.rings.flash(a.x, 0.9, a.z, '#ff8a5c', 3.5, 0.3);
      if (isPlayer && d.id === this.meId) this.w.shake = 0.6;
    } else if (!a.alive && alive && a.seen) {
      // renascimento
      const col = isPlayer ? (d.appearance?.color || '#39f0c8') : '#ffffff';
      this.rings.pillar(a.x, a.z, col, 0.9);
      this.rings.ring(a.x, a.z, col, { life: 0.7, to: 2.2 });
      this.particles.emit(a.x, 0.3, a.z, col, 14, { speed: 2, up: 6, life: 0.8, gravity: 4, size: 0.7 });
    }
    a.alive = alive;
    a.seen = true;
    a.model.root.visible = alive;
    a.ring.visible = alive;
    a.ring.position.set(a.x, 0.025, a.z);
  }

  _updatePlayers(smp, dt, t) {
    const seen = new Set();
    for (const [id, pb] of smp.b.players) {
      seen.add(id);
      const sig = JSON.stringify(pb.appearance || {});
      let a = this.players.get(id);
      const isMe = id === this.meId;
      if (!a) {
        a = new Avatar(this.scene, this.labelsEl, buildCharacter(pb.appearance), sig, false, isMe ? 'me' : 'player');
        a.phase = Math.random() * 6;
        this.players.set(id, a);
      } else if (a.sig !== sig) {
        a.setModel(buildCharacter(pb.appearance), sig);
        a.flash = 1;
      }
      const pos = this._interp(smp.a.players.get(id), pb, smp.t);
      const moved = a.prevX === null ? 0 : Math.hypot(pos.x - a.prevX, pos.z - a.prevZ);
      a.x = pos.x; a.z = pos.z; a.angle = pos.angle;
      a.prevX = pos.x; a.prevZ = pos.z;
      a.data = pb;
      if (!a.alive || pb.alive === false) a.prevX = null;
      this._applyLife(a, pb, true);
      a.setRing(isMe ? '#5cffe0' : (pb.appearance?.color || '#ffffff'), isMe ? 1 : 0.7);
      if (isMe) a.ring.scale.setScalar(1.45 + 0.08 * Math.sin(t * 4)); // marcador maior e pulsante
      a.model.root.position.set(pos.x, 0, pos.z);
      a.model.root.rotation.y = yawFromAngle(pos.angle);
      this._animate(a, dt, t, moved > 3 ? 0 : moved);
      this._shield(a, !!pb.invuln && a.alive, t);
      a.label.set(pb.name || '?', (pb.hp ?? 100) / (this.config.PLAYER?.MAX_HP || 100));
    }
    for (const [id, a] of this.players) if (!seen.has(id)) { a.dispose(); this.players.delete(id); }
  }

  _shield(a, on, t) {
    if (on && !a.shield) {
      a.shield = new THREE.Mesh(this.shieldGeo, new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      a.shield.position.y = 0.75;
      a.model.root.add(a.shield);
    }
    if (a.shield) {
      a.shield.visible = on;
      if (on) {
        a.shield.material.opacity = 0.14 + 0.1 * Math.sin(t * 10);
        a.model.body.visible = Math.sin(t * 22) > -0.6;
      } else a.model.body.visible = true;
    }
  }

  _updateNpcs(smp, dt, t) {
    const seen = new Set();
    for (const [key, nb] of smp.b.npcs) {
      seen.add(key);
      const def = this._npcDef(nb.plotId, nb.id) || { kind: 'slime', color: '#9aa0a8', name: 'NPC' };
      const sig = `${def.kind}|${def.color}|${def.hostile ? 1 : 0}`;
      let a = this.npcs.get(key);
      if (!a) {
        a = new Avatar(this.scene, this.labelsEl, buildNpc(def), sig, true, 'npc' + (def.hostile ? ' hostile' : ''));
        a.npcId = nb.id;
        a.phase = Math.random() * 6;
        this.npcs.set(key, a);
      } else if (a.sig !== sig) {
        a.setModel(buildNpc(def), sig);
        a.label.el.className = 'tag npc' + (def.hostile ? ' hostile' : '');
      }
      a.def = def;
      const pos = this._interp(smp.a.npcs.get(key), nb, smp.t);
      const moved = a.prevX === null ? 0 : Math.hypot(pos.x - a.prevX, pos.z - a.prevZ);
      a.x = pos.x; a.z = pos.z; a.angle = pos.angle;
      a.prevX = pos.x; a.prevZ = pos.z;
      a.data = nb;
      this._applyLife(a, nb, false);
      a.setRing(def.hostile ? '#ff4b4b' : '#ffd36b', 0.55);
      a.model.root.position.set(pos.x, 0, pos.z);
      if (a.model.parts.turretHead) a.model.parts.turretHead.rotation.y = yawFromAngle(pos.angle);
      else a.model.root.rotation.y = yawFromAngle(pos.angle);
      this._animate(a, dt, t, moved > 3 ? 0 : moved);
      a.label.set(def.name || 'NPC', (nb.hp ?? 1) / Math.max(1, nb.maxHp || def.hp || 1));
    }
    for (const [key, a] of this.npcs) if (!seen.has(key)) { a.dispose(); this.npcs.delete(key); }
  }

  _updateShots(smp, dt, t) {
    const seen = new Set();
    for (const [id, sb] of smp.b.shots) {
      seen.add(id);
      let s = this.shots.get(id);
      const sa = smp.a.shots.get(id);
      if (!s) {
        const color = this._shotColor(sb.ownerId);
        const mats = this._shotMat(color);
        const group = new THREE.Group();
        const core = new THREE.Mesh(this.shotCore, mats.core);
        const glow = new THREE.Sprite(mats.glow);
        glow.scale.setScalar(1.1);
        const trail = new THREE.Mesh(this.trailGeo, mats.trail);
        group.add(trail, core, glow);
        group.position.set(sb.x, SHOT_Y, sb.z);
        this.scene.add(group);
        s = { group, trail, color, dir: null, age: 0 };
        // direção inicial: ângulo do dono, se for jogador
        const owner = this.players.get(sb.ownerId);
        if (owner) {
          s.dir = Math.atan2(Math.cos(owner.angle), Math.sin(owner.angle));
          this.rings.flash(sb.x, SHOT_Y, sb.z, color, 1.4, 0.1);
          this.particles.emit(sb.x, SHOT_Y, sb.z, color, 3, { speed: 2, up: 1, life: 0.2, size: 0.5 });
          if (sb.ownerId === this.meId) this.emit('meShot');
        }
        this.shots.set(id, s);
      }
      const pos = sa ? { x: lerp(sa.x, sb.x, smp.t), z: lerp(sa.z, sb.z, smp.t) } : { x: sb.x, z: sb.z };
      const px = s.group.position.x, pz = s.group.position.z;
      const dx = pos.x - px, dz = pos.z - pz;
      if (dx * dx + dz * dz > 1e-5) s.dir = Math.atan2(dx, dz);
      else if (sa) s.dir = Math.atan2(sb.x - sa.x, sb.z - sa.z);
      s.group.position.set(pos.x, SHOT_Y, pos.z);
      s.age += dt;
      s.trail.visible = s.dir !== null;
      if (s.dir !== null) s.trail.rotation.y = s.dir;
      s.trail.scale.z = Math.min(1, 0.3 + s.age * 6);
    }
    for (const [id, s] of this.shots) {
      if (!seen.has(id)) {
        this.particles.emit(s.group.position.x, SHOT_Y, s.group.position.z, s.color, 4, { speed: 2, up: 1.5, life: 0.25, size: 0.5 });
        this.scene.remove(s.group);
        this.shots.delete(id);
      }
    }
  }

  _updateLabels(camera, dt) {
    const w = window.innerWidth, h = window.innerHeight;
    const v = this.v;
    // Projeta todos os rótulos e resolve sobreposição: o seu rótulo tem prioridade (fica no
    // lugar e por cima), os demais sobem até não cobrir um rótulo já posicionado.
    const items = [];
    const collect = (a, prio) => {
      if (!a.alive) { a.label.place(0, 0, false); return; }
      v.set(a.x, a.model.headY, a.z).project(camera);
      const vis = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1;
      if (!vis) { a.label.place(0, 0, false); return; }
      const lw = Math.max(48, (a.label._text?.length || 1) * 7 + 16);
      items.push({ a, prio, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, lw });
    };
    for (const [id, a] of this.players) collect(a, id === this.meId ? 0 : 1);
    for (const a of this.npcs.values()) collect(a, 2);
    items.sort((p, q) => p.prio - q.prio || p.y - q.y);
    const LH = 26; // altura aproximada de nome + barra de vida
    // Um rótulo sobe no máximo MAX_BUMP acima do próprio modelo (mais longe ele parece ser de
    // outro personagem). Rótulo de NPC não pula por cima do rótulo de quem está mais acima na
    // tela (ficaria em cima do nome errado): se colidir, some até haver espaço (com fala na
    // tela ele fica, no limite). Rótulo de jogador fica no limite mesmo se ainda colidir.
    const MAX_BUMP = 2 * LH;
    const placed = [];
    for (const it of items) {
      let y = it.y;
      let free = false;
      for (let tries = 0; tries < 6; tries++) {
        const hit = placed.find((r) => Math.abs(r.x - it.x) < (r.lw + it.lw) / 2 && Math.abs(r.y - y) < LH);
        if (!hit) { free = true; break; }
        const ny = hit.y - LH;
        if (it.y - ny > MAX_BUMP || (it.prio === 2 && hit.y0 < it.y)) break;
        y = ny;
      }
      if (!free && it.prio === 2 && !it.a.label.bubble) { it.a.label.place(0, 0, false); continue; }
      placed.push({ x: it.x, y, y0: it.y, lw: it.lw });
      it.a.label.place(it.x, y, true);
    }
    // retângulos (na tela) dos rótulos visíveis, com a bolha de fala quando houver: os
    // números de dano desviam deles para não cobrir o nome nem a fala de outro personagem
    const rects = items.map((it) => {
      const lab = it.a.label;
      if (!lab._vis) return null;
      const hasB = !!lab.bubble;
      const lh = hasB ? lab.el.offsetHeight : LH;
      const hw = (hasB ? Math.max(it.lw, lab.el.offsetWidth) : it.lw) / 2;
      return { l: lab.sx - hw, r: lab.sx + hw, t: lab.sy - lh, b: lab.sy };
    }).filter(Boolean);
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      const lab = f.ent?.alive && f.ent.label?._vis && f.ent.label.sx !== undefined ? f.ent.label : null;
      let sx, sy;
      if (lab) {
        // acima do rótulo do alvo (o rótulo tem ~26 px de altura; mais a bolha de fala, se houver)
        const lh = lab.bubble ? lab.el.offsetHeight : LH;
        sx = lab.sx + f.dx;
        let base = lab.sy - lh - 14;
        // e acima de qualquer outro rótulo/bolha que ficaria por baixo do número
        for (let tries = 0; tries < 6; tries++) {
          const hit = rects.find((r) => sx + 16 > r.l && sx - 16 < r.r && base + 12 > r.t && base - 12 < r.b);
          if (!hit) break;
          base = hit.t - 14;
        }
        sy = base - f.t * 40;
      } else {
        v.set(f.x, f.y + f.t * 1.4, f.z).project(camera);
        sx = (v.x * 0.5 + 0.5) * w; sy = (-v.y * 0.5 + 0.5) * h;
      }
      f.el.style.transform = `translate(-50%, -50%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${1 + Math.max(0, 0.3 - f.t)})`;
      f.el.style.opacity = String(Math.max(0, 1 - f.t / 0.9));
      if (f.t > 0.9) { f.el.remove(); this.floaters.splice(i, 1); }
    }
  }

  // Fala de NPC: o servidor manda npcId/plotId junto da mensagem. Sem npcId (gatilho)
  // não é fala de NPC → false (vira toast). Se o NPC não está à vista, também false.
  speakNpc(evt) {
    if (!evt?.npcId) return false;
    const a = this.npcs.get(`${evt.plotId}:${evt.npcId}`);
    if (!a || !a.alive || !a.def?.dialogue) return false;
    a.label.say(a.def.dialogue);
    return true;
  }

  // Chat: balão sobre o jogador com esse nome.
  speakPlayer(name, text) {
    for (const a of this.players.values()) {
      if (a.data?.name === name) { a.label.say(text, 5000); return true; }
    }
    return false;
  }
}

const _white = new THREE.Color(1, 1, 1);
let _ringGeo = null;
