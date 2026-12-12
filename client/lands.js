// Lands: floor, border in the owner's colour, name sign, free-form parts (instanced per
// shape+material), stations and the stockpile. A land is rebuilt only when its plot changes.
import * as THREE from 'three';
import { GEO, plotOrigin, yawFromRot, rules, stationName } from './util.js';
import { shapeGeometry, partMaterial, partMatrix, isTranslucent, GATE_TINT } from './parts.js';
import { buildStation, buildStockpile, mat } from './models.js';
import { groundTexture, glowTexture } from './textures.js';

const FREE_COLOR = '#b9b4a6';
const WHITE = new THREE.Color(1, 1, 1);

/** Instance colour of a part: gate tint or paint, darkened by damage. */
function partTint(p, isGate, material, col) {
  if (isGate) col.set(p.color || GATE_TINT[material] || '#a07040');
  else if (p.color) col.copy(WHITE).lerp(new THREE.Color(p.color), 0.85);
  else col.copy(WHITE);
  const f = p.maxHp > 0 ? Math.max(0, Math.min(1, p.hp / p.maxHp)) : 1;
  return col.multiplyScalar(0.35 + 0.65 * f);
}

export class LandLayer {
  constructor(scene) {
    this.scene = scene;
    this.lands = new Map();   // plotId -> entry
    this.myPlotId = null;
    this.pileLevel = new Map();
    this.landTex = groundTexture('land');
    this.landTex.repeat.set(4, 4);
    this.craterTex = groundTexture('crater');
    this.craterTex.repeat.set(3, 3);
    this.floorGeo = new THREE.BoxGeometry(GEO.PLOT_SIZE, 0.12, GEO.PLOT_SIZE);
  }

  setMyPlot(id) { this.myPlotId = id; }

  clear() {
    for (const e of this.lands.values()) this._dispose(e);
    this.lands.clear();
  }

  _dispose(e) {
    this.scene.remove(e.group);
    for (const m of e.instanced) m.dispose();
    for (const m of e.ownMats) m.dispose();
    for (const t of e.ownTex) t.dispose();
    for (const g of e.ownGeos) g.dispose();
  }

  build(plot) {
    const old = this.lands.get(plot.id);
    if (old) this._dispose(old);
    const S = GEO.PLOT_SIZE;
    const o = plotOrigin(plot.id);
    const group = new THREE.Group();
    group.position.set(o.x, 0, o.z);
    const e = { plot, group, origin: o, instanced: [], ownMats: [], ownTex: [], ownGeos: [], pickables: [], stations: new Map(), anim: [],
      partInst: new Map() };
    const own = (m) => { e.ownMats.push(m); return m; };
    const mine = plot.id === this.myPlotId;
    const crater = plot.public || plot.id === GEO.CRATER;
    const color = plot.ownerId ? (plot.color || '#d0d0d0') : FREE_COLOR;
    e.color = color;

    // floor
    const floorMat = own(new THREE.MeshStandardMaterial({
      color: crater ? '#8b7f72' : plot.ownerId ? '#79ad55' : '#8a9866',
      map: crater ? this.craterTex : this.landTex, roughness: 1,
    }));
    const floor = new THREE.Mesh(this.floorGeo, floorMat);
    floor.position.set(S / 2, -0.06, S / 2);
    floor.receiveShadow = true;
    group.add(floor);

    if (crater) this._craterRim(e, S);
    else this._border(e, S, color, mine, plot);

    // parts, instanced per shape + material (+ gate)
    const buckets = new Map();
    for (const p of plot.parts || []) {
      const key = `${p.shape}|${p.material}|${p.gate ? 1 : 0}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(p);
    }
    const m4 = new THREE.Matrix4();
    const col = new THREE.Color();
    for (const [key, list] of buckets) {
      const [shape, material, gate] = key.split('|');
      const isGate = gate === '1';
      const mesh = new THREE.InstancedMesh(shapeGeometry(shape), partMaterial(material, isGate, shape), list.length);
      list.forEach((p, i) => {
        mesh.setMatrixAt(i, partMatrix(p, yawFromRot(p.rot), m4));
        mesh.setColorAt(i, partTint(p, isGate, material, col));
        e.partInst.set(p.id, { mesh, i, part: p, isGate, material });
      });
      const clear = isTranslucent(material) && !isGate;
      mesh.castShadow = !clear;
      mesh.receiveShadow = true;
      if (clear) mesh.renderOrder = 2;
      mesh.computeBoundingSphere();
      mesh.computeBoundingBox?.();
      mesh.userData.pickInst = list.map((p) => ({ kind: 'part', id: p.id, plotId: plot.id, part: p }));
      group.add(mesh);
      e.instanced.push(mesh);
      e.pickables.push(mesh);
    }

    // stations
    for (const s of plot.stations || []) {
      const root = buildStation(s.type, { color, text: s.text });
      root.position.set(s.x, 0, s.z);
      root.rotation.y = yawFromRot(s.rot);
      const def = rules()?.STATIONS?.[s.type];
      const f = def?.hp ? Math.max(0, Math.min(1, s.hp / def.hp)) : 1;
      if (f < 0.6) this._smoke(root, def, e);
      root.userData.pick = { kind: 'station', id: s.id, plotId: plot.id, station: s };
      if (root.userData.ownMaterials) e.ownMats.push(...root.userData.ownMaterials);
      if (root.userData.ownTextures) e.ownTex.push(...root.userData.ownTextures);
      if (root.userData.flames) e.anim.push({ type: 'flames', list: root.userData.flames, phase: Math.random() * 6 });
      group.add(root);
      e.pickables.push(root);
      e.stations.set(s.id, root);
    }

    // stockpile (claimed lands only)
    if (plot.ownerId && plot.stockpile) {
      e.stockpile = { x: plot.stockpile.x, z: plot.stockpile.z };
      this._buildPile(e);
    }

    this.scene.add(group);
    this.lands.set(plot.id, e);
    return e;
  }

  /** A hit lowered the HP of a part or station ({t:'hp'}): darken it in place, no rebuild. */
  setHp(plotId, id, hp) {
    const e = this.lands.get(plotId);
    if (!e) return false;
    const pi = e.partInst.get(id);
    if (pi) {
      pi.part.hp = hp;
      pi.mesh.setColorAt(pi.i, partTint(pi.part, pi.isGate, pi.material, new THREE.Color()));
      if (pi.mesh.instanceColor) pi.mesh.instanceColor.needsUpdate = true;
      return true;
    }
    const root = e.stations.get(id);
    const st = root?.userData.pick?.station;
    if (!st) return false;
    const def = rules()?.STATIONS?.[st.type];
    const before = def?.hp ? st.hp / def.hp : 1;
    st.hp = hp;
    const f = def?.hp ? hp / def.hp : 1;
    if (before >= 0.6 && f < 0.6) this._smoke(root, def, e);
    return true;
  }

  _buildPile(e) {
    if (e.pile) { e.group.remove(e.pile); }
    const level = e.plot.id === this.myPlotId ? (this.pileLevel.get(e.plot.id) ?? 0.5) : 0.6;
    const pile = buildStockpile(e.color, level);
    pile.position.set(e.stockpile.x, 0, e.stockpile.z);
    pile.userData.pick = { kind: 'stockpile', plotId: e.plot.id };
    e.group.add(pile);
    e.pickables = e.pickables.filter((p) => p !== e.pile);
    e.pickables.push(pile);
    e.pile = pile;
    if (pile.userData.flag) e.anim.push({ type: 'flag', obj: pile.userData.flag, phase: Math.random() * 6 });
  }

  /** Own pile grows with the stock (bucketed so it is rebuilt rarely). */
  setPileLevel(plotId, frac) {
    const lvl = Math.round(Math.max(0.05, Math.min(1, frac)) * 7) / 7;
    if (this.pileLevel.get(plotId) === lvl) return;
    this.pileLevel.set(plotId, lvl);
    const e = this.lands.get(plotId);
    if (e?.stockpile) { e.anim = e.anim.filter((a) => a.type !== 'flag'); this._buildPile(e); }
  }

  _smoke(root, def, e) {
    const m = new THREE.SpriteMaterial({ color: '#4a4440', transparent: true, opacity: 0.45, depthWrite: false, map: glowTexture() });
    e.ownMats.push(m);
    const s = new THREE.Sprite(m);
    s.position.set(0, (def?.size?.[1] || 1) + 0.3, 0);
    s.scale.setScalar(0.7);
    root.add(s);
    e.anim.push({ type: 'smoke', obj: s, base: s.position.y, phase: Math.random() * 6 });
  }

  _border(e, S, color, mine, plot) {
    const own = (m) => { e.ownMats.push(m); return m; };
    const c = new THREE.Color(color);
    const borderMat = own(new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: mine ? 0.55 : plot.ownerId ? 0.25 : 0 }));
    const w = mine ? 0.32 : 0.22;
    const h = mine ? 0.22 : 0.14;
    const geoH = new THREE.BoxGeometry(S + w, h, w), geoV = new THREE.BoxGeometry(w, h, S + w);
    e.ownGeos.push(geoH, geoV);
    for (const [g, x, z] of [[geoH, S / 2, 0], [geoH, S / 2, S], [geoV, 0, S / 2], [geoV, S, S / 2]]) {
      const b = new THREE.Mesh(g, borderMat);
      b.position.set(x, h / 2 - 0.02, z);
      b.receiveShadow = true;
      e.group.add(b);
    }
    // corner posts with pennants
    const postMat = mat('#4e321c');
    const flagMat = own(new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, side: THREE.DoubleSide }));
    const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 1.5, 6);
    const flagGeo = new THREE.PlaneGeometry(0.6, 0.36);
    e.ownGeos.push(postGeo, flagGeo);
    if (plot.ownerId) {
      for (const [x, z] of [[0, 0], [S, 0], [0, S], [S, S]]) {
        const p = new THREE.Mesh(postGeo, postMat);
        p.position.set(x, 0.75, z);
        p.castShadow = true;
        const f = new THREE.Mesh(flagGeo, flagMat);
        f.position.set(x + 0.32, 1.3, z);
        f.castShadow = true;
        e.group.add(p, f);
        e.anim.push({ type: 'flag', obj: f, phase: x * 0.3 + z * 0.7 });
      }
    }
    // truce: a soft pale-blue curtain around the land
    if (plot.truce) {
      const tm = own(new THREE.MeshBasicMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
      const tg = new THREE.CylinderGeometry(S * 0.72, S * 0.72, 2.2, 4, 1, true);
      e.ownGeos.push(tg);
      const t = new THREE.Mesh(tg, tm);
      t.rotation.y = Math.PI / 4;
      t.scale.set(1, 1, 1);
      t.position.set(S / 2, 1.1, S / 2);
      e.group.add(t);
      e.anim.push({ type: 'truce', mat: tm });
    }
    e.group.add(this._sign(e, S, color, mine, plot));
  }

  _craterRim(e, S) {
    const rimMat = mat('#6b6158', { roughness: 1, flatShading: true });
    const rnd = (i) => { const h = Math.sin(i * 91.7) * 43758.5; return h - Math.floor(h); };
    const g = new THREE.DodecahedronGeometry(0.6, 0);
    e.ownGeos.push(g);
    const n = 64;
    const inst = new THREE.InstancedMesh(g, rimMat, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
    for (let i = 0; i < n; i++) {
      const side = i % 4, t = (Math.floor(i / 4) + 0.5) / (n / 4);
      const x = side === 0 ? t * S : side === 1 ? S : side === 2 ? (1 - t) * S : 0;
      const z = side === 0 ? 0 : side === 1 ? t * S : side === 2 ? S : (1 - t) * S;
      const s = 0.8 + rnd(i) * 0.9;
      q.setFromEuler(eu.set(rnd(i + 1) * 3, rnd(i + 2) * 3, rnd(i + 3) * 3));
      m4.compose(new THREE.Vector3(x, 0.15, z), q, new THREE.Vector3(s, s * 0.6, s));
      inst.setMatrixAt(i, m4);
    }
    inst.castShadow = inst.receiveShadow = true;
    e.group.add(inst);
    e.instanced.push(inst);
    // a faint glow in the middle hints at the treasure
    const glowMat = new THREE.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false });
    e.ownMats.push(glowMat);
    const cg = new THREE.CircleGeometry(S * 0.42, 40).rotateX(-Math.PI / 2);
    e.ownGeos.push(cg);
    const c = new THREE.Mesh(cg, glowMat);
    c.position.set(S / 2, 0.01, S / 2);
    e.group.add(c);
    e.group.add(this._sign(e, S, '#ffd76a', false, { ownerId: null, name: 'Cratera', ownerName: null, id: GEO.CRATER, crater: true }));
  }

  _sign(e, S, color, mine, plot) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 160);
    grd.addColorStop(0, '#2a2f3a'); grd.addColorStop(1, '#171a21');
    g.fillStyle = grd;
    g.beginPath(); g.roundRect(4, 4, 504, 152, 22); g.fill();
    g.lineWidth = mine ? 9 : 6; g.strokeStyle = color; g.stroke();
    g.fillStyle = color;
    g.beginPath(); g.roundRect(22, 26, 18, 108, 9); g.fill();
    g.textAlign = 'center';
    const title = plot.crater ? 'Cratera' : plot.name || (plot.ownerId ? `Terra de ${plot.ownerName || '?'}` : 'Terra livre');
    g.fillStyle = '#ffffff';
    let size = 46;
    g.font = `800 ${size}px system-ui, sans-serif`;
    while (g.measureText(title).width > 420 && size > 20) { size -= 2; g.font = `800 ${size}px system-ui, sans-serif`; }
    g.fillText(title, 270, 72);
    g.fillStyle = '#d9d2c3';
    let sub;
    if (plot.crater) sub = 'pública · ouro e cristal';
    else if (!plot.ownerId) sub = 'aguardando dono';
    else sub = `${mine ? 'Sua terra' : plot.ownerName || '?'}${plot.era ? ' · ' + plot.era : ''}${plot.truce ? ' · trégua' : ''}`;
    // shrink the subtitle to fit before cutting it (and then cut with an ellipsis)
    let subSize = 27;
    g.font = `600 ${subSize}px system-ui, sans-serif`;
    while (g.measureText(sub).width > 440 && subSize > 17) { subSize -= 1; g.font = `600 ${subSize}px system-ui, sans-serif`; }
    if (g.measureText(sub).width > 440) {
      while (sub.length > 1 && g.measureText(`${sub}…`).width > 440) sub = sub.slice(0, -1);
      sub = `${sub.trimEnd()}…`;
    }
    g.fillText(sub, 270, 122);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    e.ownTex.push(tex);
    const sign = new THREE.Group();
    // drawn over the wild-strip trees and rocks in front of it, so the name is always readable
    const boardMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, depthTest: false, depthWrite: false, transparent: true });
    e.ownMats.push(boardMat);
    const bg = new THREE.PlaneGeometry(4.8, 1.5);
    e.ownGeos.push(bg);
    const board = new THREE.Mesh(bg, boardMat);
    board.position.set(0, 1.45, 0.05);
    board.rotation.x = -0.5;
    board.renderOrder = 20;
    const back = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.7, 0.08), mat('#3a2c20'));
    e.ownGeos.push(back.geometry);
    back.position.set(0, 1.45, -0.01);
    back.rotation.x = -0.5;
    back.castShadow = true;
    for (const px of [-2, 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.1, 0.14), mat('#3a2c20'));
      e.ownGeos.push(post.geometry);
      post.position.set(px, 0.55, -0.25);
      post.castShadow = true;
      sign.add(post);
    }
    sign.add(back, board);
    sign.position.set(S / 2, 0, S + 0.9);   // wild nodes start 1.2 into the strip
    return sign;
  }

  animate(dt, t) {
    for (const e of this.lands.values()) {
      for (const a of e.anim) {
        if (a.type === 'flag') a.obj.rotation.y = Math.sin(t * 2.2 + a.phase) * 0.35;
        else if (a.type === 'flames') {
          const k = 0.85 + 0.2 * Math.sin(t * 13 + a.phase) + 0.1 * Math.sin(t * 23 + a.phase);
          a.list[0].scale.set(1, k, 1); a.list[1].scale.set(1, 2 - k, 1);
          a.list[2].material.opacity = 0.55 + 0.2 * Math.sin(t * 9 + a.phase);
        } else if (a.type === 'smoke') {
          const k = (t * 0.5 + a.phase) % 1;
          a.obj.position.y = a.base + k * 1.2;
          a.obj.material.opacity = 0.45 * (1 - k);
          a.obj.scale.setScalar(0.5 + k * 0.9);
        } else if (a.type === 'truce') a.mat.opacity = 0.16 + 0.07 * Math.sin(t * 1.5);
      }
    }
  }

  allPickables() {
    const out = [];
    for (const e of this.lands.values()) out.push(...e.pickables);
    return out;
  }

  /** World position of a part / station / stockpile. */
  partWorld(plotId, partId) {
    const e = this.lands.get(plotId);
    const p = e?.plot.parts?.find((q) => q.id === partId);
    return p ? { x: e.origin.x + p.x, z: e.origin.z + p.z, y: p.y + p.sy / 2 } : null;
  }
  stationWorld(plotId, id) {
    const e = this.lands.get(plotId);
    const s = e?.plot.stations?.find((q) => q.id === id);
    return s ? { x: e.origin.x + s.x, z: e.origin.z + s.z, y: 0.5 } : null;
  }
  stockpileWorld(plotId) {
    const e = this.lands.get(plotId);
    if (!e?.plot.stockpile) return null;
    return { x: e.origin.x + e.plot.stockpile.x, z: e.origin.z + e.plot.stockpile.z };
  }
  stationLabel(type) { return stationName(type); }
}
