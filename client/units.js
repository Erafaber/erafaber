// Dynamic entities: units, shots and loot interpolated between 10 Hz snapshots, plus
// selection rings, health bars, carried goods, order lines, markers and hit effects.
import * as THREE from 'three';
import { buildUnit, buildLoot, buildArrow, disposeUnitModel } from './models.js';
import { glowTexture } from './textures.js';
import { yawFromAngle, itemColor, bagTotal, rules, needKinds, needLevel, NEED_ICON } from './util.js';

const INTERP_DELAY = 150;   // ms behind the newest snapshot (10 Hz → one and a half intervals)
// A tab that follows the World gets one frame a block (its world moves by a block of ticks a second: the
// keeper's tab gets one a tick). Shown at INTERP_DELAY units would stand still most of the second, then
// step: frames that come about a block apart are shown that much later, so a unit walks from where it was
// at one block to where it is at the next over the second between (the state at each block is the chain's;
// only the drawing between is interpolated). NOTES.md "The AI in the World" (pre-publish-fixes).
const SLOW_FRAMES_MS = 400;  // frames this far apart on average: a follower's
const MAX_DELAY = 1400;      // ... shown at most this far behind
const TELEPORT = 4;          // a move longer than this between two frames 100 ms apart is a jump, not a walk (scaled by the gap)
const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// ---------- particles (one InstancedMesh) ----------
class Particles {
  constructor(scene, max = 600) {
    this.max = max;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial({ toneMapped: false }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.p = Array.from({ length: max }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, s: 1, rot: 0 }));
    this.next = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.sc = new THREE.Vector3(); this.c = new THREE.Color();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) { this.mesh.setMatrixAt(i, zero); this.mesh.setColorAt(i, this.c.set(1, 1, 1)); }
    scene.add(this.mesh);
  }
  emit(x, y, z, color, count, { speed = 4, up = 3, life = 0.6, gravity = 12, size = 1 } = {}) {
    const col = this.c.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.next; this.next = (this.next + 1) % this.max;
      const p = this.p[i];
      const a = Math.random() * Math.PI * 2, sp = speed * (0.3 + Math.random() * 0.7);
      Object.assign(p, { x, y, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: up * (0.4 + Math.random()), life: life * (0.6 + Math.random() * 0.6), g: gravity, s: size * (0.6 + Math.random() * 0.8), rot: Math.random() * 6 });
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
      p.life -= dt; p.vy -= p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.06) { p.y = 0.06; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; }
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

// ---------- transient rings / flashes ----------
class Fx {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.ringGeo = new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2);
    this.glow = glowTexture();
  }
  ring(x, z, color, { life = 0.6, from = 0.3, to = 1.6, y = 0.05 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, toneMapped: false });
    const m = new THREE.Mesh(this.ringGeo, mat);
    m.position.set(x, y, z);
    m.renderOrder = 9;
    this.scene.add(m);
    this.list.push({ m, mat, t: 0, life, from, to, type: 'ring' });
  }
  flash(x, y, z, color, size = 1.6, life = 0.18) {
    const mat = new THREE.SpriteMaterial({ map: this.glow, color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true });
    const s = new THREE.Sprite(mat);
    s.position.set(x, y, z); s.scale.setScalar(size);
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
        r.mat.opacity = 0.95 * (1 - k);
      } else {
        r.m.scale.setScalar(r.size * (1 + k * 0.5));
        r.mat.opacity = 1 - k;
      }
      if (k >= 1) { this.scene.remove(r.m); r.mat.dispose(); this.list.splice(i, 1); }
    }
  }
}

// ---------- HTML label: name, health bar, state badge ----------
class Label {
  constructor(root) {
    this.el = document.createElement('div');
    this.el.className = 'tag';
    this.name = document.createElement('div');
    this.name.className = 'tag-name';
    this.badge = document.createElement('div');
    this.badge.className = 'tag-badge';
    this.hpWrap = document.createElement('div');
    this.hpWrap.className = 'tag-hp';
    this.hp = document.createElement('div');
    this.hpWrap.appendChild(this.hp);
    this.needs = document.createElement('div');
    this.needs.className = 'tag-needs';
    this.z = document.createElement('div');
    this.z.className = 'tag-z';
    this.z.innerHTML = '<i>z</i><i>z</i><i>z</i>';
    this.z.style.display = 'none';
    this.el.append(this.z, this.needs, this.badge, this.name, this.hpWrap);
    root.appendChild(this.el);
    this._t = null; this._f = -1; this._vis = null; this._b = null; this._show = null; this._n = ''; this._z = false;
  }
  /** Need icons (list of [kind, level]) and the sleeping "z". */
  setNeeds(icons, sleeping) {
    const key = icons.map((i) => i.join(':')).join(',');
    if (key !== this._n) {
      this._n = key;
      this.needs.innerHTML = icons.map(([k, lvl]) => `<span class="ni ${lvl} ni-${k}" title="${rules()?.NEEDS?.[k]?.name || k}">${NEED_ICON[k] || ''}</span>`).join('');
    }
    if (sleeping !== this._z) { this._z = sleeping; this.z.style.display = sleeping ? '' : 'none'; }
  }
  set(text, frac, badge, show) {
    if (text !== this._t) { this.name.textContent = text; this._t = text; }
    frac = Math.max(0, Math.min(1, frac));
    if (Math.abs(frac - this._f) > 0.002) {
      this._f = frac;
      this.hp.style.width = (frac * 100).toFixed(1) + '%';
      this.hpWrap.className = 'tag-hp' + (frac < 0.3 ? ' low' : frac < 0.6 ? ' mid' : '');
    }
    const b = badge || '';
    if (b !== this._b) { this.badge.textContent = b; this.badge.style.display = b ? '' : 'none'; this._b = b; }
    if (show !== this._show) {
      this._show = show;
      this.name.style.display = show.includes('n') ? '' : 'none';
      this.hpWrap.style.display = show.includes('h') ? '' : 'none';
    }
  }
  place(x, y, visible) {
    if (visible !== this._vis) { this.el.style.display = visible ? '' : 'none'; this._vis = visible; }
    if (visible) { this.sx = x; this.sy = y; this.el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; }
  }
  say(text, ms = 5000) {
    if (!this.bubble) { this.bubble = document.createElement('div'); this.bubble.className = 'bubble'; this.el.prepend(this.bubble); }
    this.bubble.textContent = text;
    clearTimeout(this.bt);
    this.bt = setTimeout(() => { this.bubble?.remove(); this.bubble = null; }, ms);
  }
  remove() { clearTimeout(this.bt); this.el.remove(); }
}

// ---------- unit view ----------
const discGeo = new THREE.CircleGeometry(0.42, 24).rotateX(-Math.PI / 2);
const ringGeo = new THREE.RingGeometry(0.5, 0.62, 36).rotateX(-Math.PI / 2);
const selGeo = new THREE.RingGeometry(0.62, 0.78, 40).rotateX(-Math.PI / 2);

class UnitView {
  constructor(layer, u) {
    this.layer = layer;
    this.id = u.id;
    this.x = u.x; this.z = u.z; this.angle = u.angle || 0;
    this.walk = 0; this.work = 0; this.flash = 0;
    this.data = u;
    this.label = new Label(layer.labelsEl);
    const color = layer.colorOf(u.plotId);
    this.discMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
    this.ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, toneMapped: false });
    this.disc = new THREE.Mesh(discGeo, this.discMat);
    this.ring = new THREE.Mesh(ringGeo, this.ringMat);
    this.ring.renderOrder = 6;
    this.disc.renderOrder = 1;
    this.sel = new THREE.Mesh(selGeo, layer.selMat);
    this.sel.renderOrder = 7;
    this.sel.visible = false;
    layer.scene.add(this.disc, this.ring, this.sel);
    this._build(u, color);
  }
  _build(u, color) {
    if (this.model) disposeUnitModel(this.model);
    this.sig = `${u.kind}|${u.weapon || ''}|${color}`;
    this.color = color;
    this.model = buildUnit(u.kind, color, u.weapon);
    this.layer.scene.add(this.model.root);
    const big = u.kind === 'ballista';
    const s = big ? 1.6 : u.kind === 'animal' ? 0.85 : 1;
    this.disc.scale.setScalar(s); this.ring.scale.setScalar(s); this.sel.scale.setScalar(s);
    this.discMat.color.set(color); this.ringMat.color.set(color);
  }
  sync(u) {
    this.data = u;
    const color = this.layer.colorOf(u.plotId);
    if (`${u.kind}|${u.weapon || ''}|${color}` !== this.sig) this._build(u, color);
  }
  dispose() {
    disposeUnitModel(this.model);
    this.layer.scene.remove(this.disc, this.ring, this.sel);
    this.discMat.dispose(); this.ringMat.dispose();
    this.label.remove();
  }
}

/** Previous Map(id → unit) + state message → new Map (same rules as sim/state-delta.js applyState). */
function mergeUnits(prev, msg) {
  const out = msg.full ? new Map() : new Map(prev);
  for (const id of msg.gone || []) out.delete(id);
  for (const u of msg.units || []) out.set(u.id, u);
  // a 7th element is sent by servers with hunger/thirst/tiredness when needs changed: only the
  // needs that changed, merged into the unit's needs
  for (const [id, x, z, angle, hp, state, needs] of msg.moves || []) {
    const u = out.get(id);
    if (u) out.set(id, needs ? { ...u, x, z, angle, hp, state, needs: { ...u.needs, ...needs } } : { ...u, x, z, angle, hp, state });
  }
  return out;
}

export class UnitLayer {
  constructor(scene, labelsEl, ctx) {
    this.scene = scene;
    this.labelsEl = labelsEl;
    this.ctx = ctx;   // { colorOf(plotId), nodeType(nodeId), targetPos(order, unit) }
    this.snaps = [];
    this.delay = INTERP_DELAY;   // how far behind the newest frame the scene is drawn (push)
    this.viewAt = null;          // the time drawn ([wall ms, frame-clock ms]): never goes back, catches up at most twice as fast
    this.units = new Map();
    this.shots = new Map();
    this.loot = new Map();
    this.latest = { units: new Map(), shots: new Map(), loot: new Map() };
    this.selected = new Set();
    this.hoverId = null;
    this.myId = null;
    this.selMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, toneMapped: false });
    this.particles = new Particles(scene);
    this.fx = new Fx(scene);
    this.floaters = [];
    this.v = new THREE.Vector3();
    // order lines from selected units to their targets
    const MAXL = 64;
    this.lineGeo = new THREE.BufferGeometry();
    this.linePos = new Float32Array(MAXL * 2 * 3);
    this.lineCol = new Float32Array(MAXL * 2 * 3);
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3).setUsage(THREE.DynamicDrawUsage));
    this.lineGeo.setAttribute('color', new THREE.BufferAttribute(this.lineCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(this.lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, depthTest: false, toneMapped: false }));
    this.lines.renderOrder = 8;
    this.lines.frustumCulled = false;
    this.maxLines = MAXL;
    scene.add(this.lines);
    // persistent target markers for selected units
    this.targetMarks = [];
  }

  colorOf(plotId) { return this.ctx.colorOf(plotId); }
  setMe(id) { this.myId = id; }
  isMine(u) { return u && u.ownerId === this.myId; }

  reset() {
    for (const u of this.units.values()) u.dispose();
    for (const s of this.shots.values()) this.scene.remove(s.obj);
    for (const l of this.loot.values()) this.scene.remove(l.obj);
    this.units.clear(); this.shots.clear(); this.loot.clear();
    this.snaps = [];
    this.viewAt = null;
    this.selected.clear();
  }

  /** The frame-clock time to draw: now - delay, but never back in time (the delay grew) and at most twice real speed forward (it shrank). */
  _viewTime(now) {
    const want = now - this.delay;
    if (!this.viewAt || now - this.viewAt[0] > 2000) { this.viewAt = [now, want]; return want; }
    const dt = Math.max(0, now - this.viewAt[0]);
    const rt = Math.min(Math.max(want, this.viewAt[1]), this.viewAt[1] + 2 * dt);
    this.viewAt = [now, rt];
    return rt;
  }

  // `msg` is a delta (see sim/state-delta.js): full unit objects for new/changed units,
  // [id, x, z, angle, hp, state, needs?] tuples for units that only moved, ids of units that are gone;
  // `full: true` replaces everything.
  push(msg) {
    const now = performance.now();
    const last = this.snaps[this.snaps.length - 1];
    const time = last ? Math.max(now, last.time + 20) : now;
    // how far apart frames come (rises at once, falls slowly), and from it how far behind they are shown
    if (this._pushedAt !== undefined) {
      const gap = Math.min(5000, now - this._pushedAt);
      this.gap = this.gap === undefined ? gap : gap > this.gap ? 0.5 * this.gap + 0.5 * gap : 0.9 * this.gap + 0.1 * gap;
      this.delay = this.gap > SLOW_FRAMES_MS ? Math.min(MAX_DELAY, this.gap + INTERP_DELAY) : INTERP_DELAY;
    }
    this._pushedAt = now;
    const snap = {
      time,
      units: mergeUnits(this.latest.units, msg),
      shots: new Map((msg.shots || []).map((s) => [s.id, s])),
      loot: new Map((msg.loot || []).map((l) => [l.id, l])),
    };
    this.snaps.push(snap);
    while (this.snaps.length > 3 && this.snaps[1].time < now - this.delay - 300) this.snaps.shift();
    this.latest = snap;
    for (const id of this.selected) if (!snap.units.has(id)) this.selected.delete(id);
  }

  _sample(rt) {
    const s = this.snaps;
    if (!s.length) return null;
    let k = -1;
    for (let i = s.length - 1; i >= 0; i--) if (s[i].time <= rt) { k = i; break; }
    if (k === -1) return { a: s[0], b: s[0], t: 0 };
    if (k === s.length - 1) return { a: s[k], b: s[k], t: 0 };
    const a = s[k], b = s[k + 1];
    return { a, b, t: Math.min(1, (rt - a.time) / Math.max(1, b.time - a.time)) };
  }

  // ---------- effects ----------
  marker(x, z, color) { this.fx.ring(x, z, color, { life: 0.7, from: 1.4, to: 0.25 }); this.fx.ring(x, z, color, { life: 0.5, from: 0.2, to: 1.0 }); }
  hit(evt) {
    setTimeout(() => {
      let best = null, bd = 1.6 ** 2;
      for (const u of this.units.values()) { const d = (u.x - evt.x) ** 2 + (u.z - evt.z) ** 2; if (d < bd) { bd = d; best = u; } }
      if (best) best.flash = 1;
      const y = best ? best.model.headY * 0.6 : 0.8;
      this.particles.emit(evt.x, y, evt.z, '#ffd36b', 8, { speed: 4, up: 3, life: 0.4, size: 0.8 });
      this.particles.emit(evt.x, y, evt.z, '#ff5a3a', 5, { speed: 3, up: 2, life: 0.5, size: 0.9 });
      this.fx.flash(evt.x, y, evt.z, '#ffb347', 1.5, 0.16);
      if (evt.amount) this._floater(evt.x, (best?.model.headY || 1.2) + 0.2, evt.z, `-${Math.round(evt.amount)}`);
    }, this.delay);
  }
  poof(x, z, color = '#d8d2c4', n = 14) {
    this.particles.emit(x, 0.5, z, color, n, { speed: 3, up: 3.5, life: 0.7, size: 1.1 });
  }
  _floater(x, y, z, text) {
    const el = document.createElement('div');
    el.className = 'dmg';
    el.textContent = text;
    this.labelsEl.appendChild(el);
    this.floaters.push({ el, x: x + (Math.random() - 0.5) * 0.5, y, z, t: 0 });
  }

  // ---------- picking ----------
  /** Unit closest to a screen point (within `r` px of its body). */
  pickScreen(sx, sy, w3d, r = 22) {
    let best = null, bd = r * r;
    for (const u of this.units.values()) {
      const p = w3d.toScreen(u.x, u.model.headY * 0.5, u.z, this.v);
      if (!p.front) continue;
      const d = (p.x - sx) ** 2 + (p.y - sy) ** 2;
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  inRect(x0, y0, x1, y1, w3d, filter) {
    const out = [];
    const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0];
    const [ay, by] = y0 < y1 ? [y0, y1] : [y1, y0];
    for (const u of this.units.values()) {
      if (filter && !filter(u.data)) continue;
      const p = w3d.toScreen(u.x, 0.4, u.z, this.v);
      if (p.front && p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by) out.push(u.id);
    }
    return out;
  }

  // ---------- per frame ----------
  update(dt, t, w3d) {
    const smp = this._sample(this._viewTime(performance.now()));
    if (smp) {
      this._units(smp, dt, t);
      this._shots(smp, dt);
      this._loot(smp, t);
    }
    this.particles.update(dt);
    this.fx.update(dt);
    this._orderLines(t);
    this._labels(w3d, dt);
  }

  _units(smp, dt, t) {
    const { a, b } = smp;
    const seen = new Set();
    const jump = TELEPORT * Math.max(1, (b.time - a.time) / 100);
    for (const [id, ub] of b.units) {
      seen.add(id);
      const ua = a.units.get(id);
      let view = this.units.get(id);
      if (!view) { view = new UnitView(this, ub); this.units.set(id, view); }
      view.sync(ub);
      let x = ub.x, z = ub.z, ang = ub.angle || 0;
      if (ua && (ua.x - ub.x) ** 2 + (ua.z - ub.z) ** 2 < jump ** 2) {
        x = lerp(ua.x, ub.x, smp.t); z = lerp(ua.z, ub.z, smp.t);
        ang = lerpAngle(ua.angle || 0, ub.angle || 0, smp.t);
      }
      view.bx = x; view.bz = z;
      const moved = Math.hypot(x + (view.ox || 0) - view.x, z + (view.oz || 0) - view.z);
      view.x = x + (view.ox || 0); view.z = z + (view.oz || 0);
      view.angle = lerpAngle(view.angle, ang, 1 - Math.exp(-dt * 14));
      this._animate(view, dt, t, moved / Math.max(dt, 1e-3));
    }
    this._separate(dt);
    for (const [id, view] of this.units) {
      if (seen.has(id)) continue;
      this.poof(view.x, view.z, '#cfc6b4', 18);
      view.dispose();
      this.units.delete(id);
      this.selected.delete(id);
    }
  }

  // Units do not collide on the server and often stand on the same spot (stockpile, node):
  // spread their *drawn* positions a little so each one stays visible and clickable.
  _separate(dt) {
    const list = [...this.units.values()];
    const R = 0.95;
    for (const a of list) { a.tx = 0; a.tz = 0; }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        let dx = b.bx - a.bx, dz = b.bz - a.bz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= R * R) continue;
        let d = Math.sqrt(d2);
        if (d < 1e-3) { const h = (i * 7 + j * 13) % 12; dx = Math.cos(h); dz = Math.sin(h); d = 1; }
        const push = (R - Math.min(d, R)) * 0.5;
        a.tx -= (dx / d) * push; a.tz -= (dz / d) * push;
        b.tx += (dx / d) * push; b.tz += (dz / d) * push;
      }
    }
    const k = 1 - Math.exp(-dt * 6);
    for (const a of list) {
      const m = Math.hypot(a.tx, a.tz), max = 0.75;
      if (m > max) { a.tx *= max / m; a.tz *= max / m; }
      a.ox = (a.ox || 0) + (a.tx - (a.ox || 0)) * k;
      a.oz = (a.oz || 0) + (a.tz - (a.oz || 0)) * k;
    }
  }

  _animate(v, dt, t, speed) {
    const u = v.data, m = v.model;
    // a settler asleep on a bed lies on the mattress, head on the pillow
    const bed = u.state === 'sleeping' && m.kind === 'settler' ? this.ctx.bedAt?.(u.plotId, v.x, v.z) : null;
    v.bed = bed;
    const by = bed ? bed.y : 0;
    m.root.position.set(bed ? bed.x : v.x, 0, bed ? bed.z : v.z);
    m.root.rotation.y = bed ? bed.yaw : yawFromAngle(v.angle);
    v.disc.position.set(v.x, 0.02 + by, v.z);
    v.ring.position.set(v.x, 0.03 + by, v.z);
    v.sel.position.set(v.x, 0.035 + by, v.z);
    v.disc.visible = !bed;
    const selected = this.selected.has(v.id);
    v.sel.visible = selected;
    v.ringMat.opacity = selected ? 1 : this.hoverId === v.id ? 0.95 : 0.7;
    const walking = speed > 0.4;
    v.walk = walking ? v.walk + dt * speed * 3.2 : v.walk * Math.pow(0.001, dt);
    const sw = Math.sin(v.walk) * (walking ? 0.7 : 0);
    const st = u.state || 'idle';
    const working = !walking && (st === 'harvesting' || st === 'gathering');
    const fighting = st === 'fighting' || st === 'attacking';
    v.work += dt;
    const sleeping = st === 'sleeping', eating = st === 'eating', drinking = st === 'drinking';
    if (m.kind === 'settler' && sleeping) {
      // lying on its back, head toward -z, centred on the spot; slow breathing
      const P = m.parts;
      m.body.rotation.x = -Math.PI / 2;
      m.body.position.set(0, (bed ? bed.y + 0.2 : 0.22) + Math.sin(t * 1.8 + v.x) * 0.006, bed ? 0.25 : 0.45);
      P.legL.rotation.x = P.legR.rotation.x = 0;
      P.armL.rotation.x = P.armR.rotation.x = 0;
      if (m.tool !== null) m.setTool(null);
      m.setCarry(null, 0);
    } else if (m.kind === 'settler') {
      const P = m.parts;
      m.body.rotation.x = drinking ? 0.42 : 0;
      m.body.position.z = 0;
      P.legL.rotation.x = sw; P.legR.rotation.x = -sw;
      // tool: weapon if armed, else the tool for the node being harvested
      let tool = u.weapon || null;
      if (!tool && (working || (u.order?.type === 'gather' && st !== 'hauling'))) {
        const nt = this.ctx.nodeType(u.order?.nodeId);
        tool = nt === 'tree' ? 'axe' : (nt === 'rock' || /vein|crystal/.test(nt || '')) ? 'pick' : null;
      }
      if (m.tool !== tool) m.setTool(tool);
      if (working) {
        const k = Math.sin(v.work * 7);
        P.armR.rotation.x = -1.2 - k * 0.9; P.armL.rotation.x = -0.4;
      } else if (fighting && u.weapon) {
        P.armL.rotation.x = -1.5; P.armR.rotation.x = -1.4 + Math.sin(v.work * 5) * 0.15;
      } else if (fighting) {
        P.armR.rotation.x = -1.2 - Math.max(0, Math.sin(v.work * 9)) * 1.0; P.armL.rotation.x = -0.6;
      } else if (eating && !walking) {
        P.armR.rotation.x = -2.5 + Math.max(0, Math.sin(v.work * 6)) * 0.35; P.armL.rotation.x = -0.5;   // hand to mouth
      } else if (drinking && !walking) {
        P.armL.rotation.x = P.armR.rotation.x = -0.9 + Math.sin(v.work * 3) * 0.08;   // cupped hands to the water
      } else {
        P.armL.rotation.x = -sw * 0.8; P.armR.rotation.x = sw * 0.8;
      }
      m.body.position.y = walking ? Math.abs(Math.sin(v.walk)) * 0.05 : 0;
      const carry = u.carry || {};
      const total = bagTotal(carry);
      let top = null;
      for (const k in carry) if (!top || carry[k] > carry[top]) top = k;
      m.setCarry(top ? itemColor(top) : null, total / (rules()?.UNITS?.settler?.carry || 10));
    } else if (m.kind === 'animal') {
      const L = m.parts.legs;
      if (sleeping) {
        // curled up on the ground: legs folded, head down, tail still
        L[0].rotation.x = L[1].rotation.x = -1.35; L[2].rotation.x = L[3].rotation.x = 1.35;
        m.body.position.y = -0.24; m.body.rotation.x = 0;
        m.parts.head.rotation.x = 0.35; m.parts.tail.rotation.y = 0.9;
      } else {
        L[0].rotation.x = sw; L[3].rotation.x = sw; L[1].rotation.x = -sw; L[2].rotation.x = -sw;
        m.parts.tail.rotation.y = Math.sin(t * (walking ? 14 : 5)) * 0.5;
        m.body.position.y = walking ? Math.abs(Math.sin(v.walk)) * 0.06 : 0;
        m.body.rotation.x = drinking && !walking ? 0.3 : 0;
        m.parts.head.rotation.x = fighting ? Math.sin(v.work * 12) * 0.2
          : (drinking || eating) && !walking ? 0.55 + Math.sin(v.work * (drinking ? 9 : 5)) * 0.1 : 0;
      }
    }
    // hit flash: a quick squash
    if (v.flash > 0) {
      v.flash = Math.max(0, v.flash - dt * 4);
      const k = 1 + v.flash * 0.18;
      m.root.scale.set(k, 2 - k, k);
    } else m.root.scale.set(1, 1, 1);
  }

  _shots(smp, dt) {
    const { a, b } = smp;
    const seen = new Set();
    for (const [id, sb] of b.shots) {
      seen.add(id);
      let s = this.shots.get(id);
      if (!s) { s = { obj: buildArrow(), x: sb.x, z: sb.z, dir: 0 }; this.scene.add(s.obj); this.shots.set(id, s); }
      const sa = a.shots.get(id);
      let x = sb.x, z = sb.z;
      if (sa) { x = lerp(sa.x, sb.x, smp.t); z = lerp(sa.z, sb.z, smp.t); }
      const dx = x - s.x, dz = z - s.z;
      if (dx * dx + dz * dz > 1e-4) s.dir = Math.atan2(dx, dz);
      else if (sa && (sb.x - sa.x) ** 2 + (sb.z - sa.z) ** 2 > 1e-4) s.dir = Math.atan2(sb.x - sa.x, sb.z - sa.z);
      s.x = x; s.z = z;
      s.obj.position.set(x, 0.9, z);
      s.obj.rotation.y = s.dir;
    }
    for (const [id, s] of this.shots) {
      if (seen.has(id)) continue;
      this.particles.emit(s.x, 0.8, s.z, '#e8d8b0', 5, { speed: 2, up: 2, life: 0.3, size: 0.6 });
      this.scene.remove(s.obj);
      this.shots.delete(id);
    }
  }

  _loot(smp, t) {
    const { b } = smp;
    for (const [id, l] of b.loot) {
      let v = this.loot.get(id);
      if (!v) { v = { obj: buildLoot(), data: l }; v.obj.position.set(l.x, 0, l.z); this.scene.add(v.obj); this.loot.set(id, v); this.fx.ring(l.x, l.z, '#ffe08a'); }
      v.data = l;
      v.obj.position.y = Math.abs(Math.sin(t * 2 + l.x)) * 0.08;
      v.obj.userData.glow.material.opacity = 0.35 + 0.25 * Math.sin(t * 3 + l.z);
    }
    for (const [id, v] of this.loot) {
      if (b.loot.has(id)) continue;
      this.scene.remove(v.obj);
      this.loot.delete(id);
    }
  }

  _orderLines(t) {
    let n = 0;
    const P = this.linePos, Cc = this.lineCol;
    const col = new THREE.Color();
    for (const id of this.selected) {
      if (n >= this.maxLines) break;
      const v = this.units.get(id);
      if (!v) continue;
      const tgt = this.ctx.targetPos(v.data.order, v.data);
      if (!tgt) continue;
      col.set(ORDER_COLORS[v.data.order?.type] || '#ffffff');
      const i = n * 6;
      P[i] = v.x; P[i + 1] = 0.08; P[i + 2] = v.z;
      P[i + 3] = tgt.x; P[i + 4] = 0.08; P[i + 5] = tgt.z;
      for (let k = 0; k < 2; k++) { Cc[i + k * 3] = col.r; Cc[i + k * 3 + 1] = col.g; Cc[i + k * 3 + 2] = col.b; }
      n++;
    }
    this.lineGeo.setDrawRange(0, n * 2);
    this.lineGeo.attributes.position.needsUpdate = true;
    this.lineGeo.attributes.color.needsUpdate = true;
    this.lines.material.opacity = 0.55 + 0.25 * Math.sin(t * 4);
    this.selMat.opacity = 0.75 + 0.25 * Math.sin(t * 5);
  }

  _labels(w3d, dt) {
    const H = window.innerHeight, W = window.innerWidth;
    const items = [];
    for (const v of this.units.values()) {
      const u = v.data;
      const mine = this.isMine(u);
      const sel = this.selected.has(v.id), hov = this.hoverId === v.id;
      const hurt = u.maxHp && u.hp < u.maxHp;
      let show = '';
      if (sel || hov) show += 'n';
      if (sel || hov || hurt) show += 'h';
      // needs: an icon for each need below LOW_AT (own units only) and "z" over sleeping units
      const sleeping = u.state === 'sleeping';
      const icons = [];
      const N = rules()?.NEEDS;
      if (mine && N) for (const k of needKinds(u)) {
        if (u.needs[k] < N.LOW_AT && !(k === 'energy' && sleeping)) icons.push([k, needLevel(k, u.needs[k])]);
      }
      v.label.setNeeds(icons, sleeping);
      let badge = '';
      if (mine) {
        if (u.state === 'blocked') badge = '! blocked';
        else if (u.state === 'full') badge = 'stockpile full';
      } else if (u.state === 'raiding') badge = 'raider';
      if (!show && !badge && !icons.length && !sleeping) { v.label.place(0, 0, false); continue; }
      const lying = sleeping && (v.model.kind === 'settler' || v.model.kind === 'animal');
      const p = w3d.toScreen(v.x, (lying ? 0.8 + (v.bed?.y || 0) : v.model.headY) + 0.15, v.z, this.v);
      if (!p.front || p.x < -40 || p.x > W + 40 || p.y < -40 || p.y > H + 40) { v.label.place(0, 0, false); continue; }
      v.label.set(u.name || '', u.maxHp ? u.hp / u.maxHp : 1, badge, show);
      v.label.el.classList.toggle('foe', !mine);
      const lh = (show.includes('n') ? 16 : 0) + (show.includes('h') ? 7 : 0) + (badge ? 14 : 0) + (icons.length ? 19 : 0) + (sleeping ? 24 : 0);
      const lw = Math.max(icons.length ? icons.length * 19 : 26, (show.includes('n') ? (u.name || '').length * 6.5 + 14 : 0), badge ? badge.length * 6 + 10 : 0, show ? 40 : 0);
      items.push({ v, x: p.x, y: p.y, lw, lh, prio: sel ? 0 : hov ? 1 : 2 });
    }
    // stack overlapping labels upward instead of drawing them on top of each other
    items.sort((a, b) => a.prio - b.prio || b.y - a.y);
    const placed = [];
    for (const it of items) {
      let y = it.y;
      for (let k = 0; k < 6; k++) {
        const hit = placed.find((r) => Math.abs(r.x - it.x) < (r.lw + it.lw) / 2 && y > r.y - r.lh + 1 && y - it.lh < r.y - 1);
        if (!hit) break;
        y = hit.y - hit.lh - 1;
      }
      placed.push({ x: it.x, y, lw: it.lw, lh: it.lh });
      it.v.label.place(it.x, y, true);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      const p = w3d.toScreen(f.x, f.y + f.t * 1.2, f.z, this.v);
      f.el.style.transform = `translate(-50%, -50%) translate(${p.x.toFixed(1)}px, ${(p.y - 18).toFixed(1)}px) scale(${1 + Math.max(0, 0.3 - f.t)})`;
      f.el.style.opacity = String(Math.max(0, 1 - f.t / 0.9));
      if (f.t > 0.9) { f.el.remove(); this.floaters.splice(i, 1); }
    }
  }
}

export const ORDER_COLORS = { move: '#7ee0ff', gather: '#ffe36b', guard: '#9b8cff', attack: '#ff5a5f', raid: '#ff9a3c', home: '#6bff9e', idle: '#ffffff' };
