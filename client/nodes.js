// Resource nodes: small instanced models (one InstancedMesh per piece kind) that shrink as
// they deplete and turn into stumps / rubble at amount 0.
import * as THREE from 'three';
import { strHash, mulberry, rules } from './util.js';

const PIECES = {
  trunk:   () => [new THREE.CylinderGeometry(0.42, 0.5, 1, 7).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 })],
  stumpTop:() => [new THREE.CylinderGeometry(0.5, 0.5, 0.02, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })],
  leafy:   () => [new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true })],
  pine:    () => [new THREE.ConeGeometry(0.5, 1, 8).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true })],
  rock:    () => [new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true })],
  ball:    () => [new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })],
  disc:    () => [new THREE.CylinderGeometry(0.5, 0.5, 1, 20).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 })],
  blade:   () => [new THREE.ConeGeometry(0.5, 1, 4).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true })],
  nugget:  () => [new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, metalness: 1, emissive: '#a87000', emissiveIntensity: 0.9, flatShading: true })],
  shard:   () => [new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.1, transparent: true, opacity: 0.85, emissive: '#2fd6c2', emissiveIntensity: 1.0, flatShading: true })],
};

const COL = {
  bark: '#6b4a2e', cut: '#d9b27a', leaf: ['#3f7d3a', '#4f8f3c', '#356f35', '#5c9a45'], pine: ['#2f6b3a', '#3a7a42'],
  rock: ['#8d9199', '#7c8088', '#9a9ea5'], bush: '#3d7a35', berry: '#d23a3a', reed: ['#a9b85a', '#8fa64a', '#c2c56e'],
  clay: '#9c5a3e', clayWet: '#b0735a', sand: '#e3d39a', sandDark: '#cbb97c', coal: '#26282d', iron: '#b0603a', gold: '#f2c230',
  crystal: '#6ff3ff', twig: '#6b5030',
};

// ---------- water (ponds): flat discs a little below the ground look, soft muddy bank ----------
function canvasTex(size, draw, { repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
let WATER = null;
function waterKit() {
  if (WATER) return WATER;
  // bank: wet dark mud by the water fading to nothing over the grass (soft edge)
  const bank = canvasTex(128, (g, S) => {
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(58,44,28,1)'); gr.addColorStop(0.62, 'rgba(66,50,32,1)');
    gr.addColorStop(0.8, 'rgba(104,86,56,0.75)'); gr.addColorStop(1, 'rgba(110,96,60,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
  // water body: deep blue centre, darker sunk edge with a shadowed far side and a lit near lip
  const water = canvasTex(256, (g, S) => {
    const r = S / 2;
    const gr = g.createRadialGradient(r * 0.92, r * 1.08, r * 0.1, r, r, r);
    gr.addColorStop(0, '#4a9cc9'); gr.addColorStop(0.55, '#357fae'); gr.addColorStop(0.86, '#25607f'); gr.addColorStop(0.96, '#1e4659'); gr.addColorStop(1, 'rgba(30,60,72,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(r, r, r, 0, 7); g.fill();
    // the bank's shadow on the far (-z, top of the texture) side: the water sits below the ground
    const sh = g.createLinearGradient(0, 0, 0, S);
    sh.addColorStop(0, 'rgba(8,22,30,0.55)'); sh.addColorStop(0.35, 'rgba(8,22,30,0)');
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = sh; g.fillRect(0, 0, S, S);
    // sky reflection
    const sky = g.createRadialGradient(r * 1.15, r * 1.25, 0, r * 1.15, r * 1.25, r * 0.55);
    sky.addColorStop(0, 'rgba(200,235,255,0.35)'); sky.addColorStop(1, 'rgba(200,235,255,0)');
    g.fillStyle = sky; g.fillRect(0, 0, S, S);
  });
  // shimmer: thin wavy light streaks, tiled and scrolled
  const streaks = canvasTex(128, (g, S) => {
    g.clearRect(0, 0, S, S);
    const rnd = mulberry(77);
    for (let i = 0; i < 16; i++) {
      const x = rnd() * S, y = rnd() * S, w = 6 + rnd() * 12;
      g.strokeStyle = `rgba(255,255,255,${0.3 + rnd() * 0.5})`;
      g.lineWidth = 1 + rnd() * 0.8;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 2.5, x + w, y); g.stroke();
    }
  }, { repeat: true });
  // soft circular mask for the shimmer (alphaMap reads the green channel)
  const mask = canvasTex(128, (g, S) => {
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.7, '#fff'); gr.addColorStop(0.9, '#555'); gr.addColorStop(1, '#000');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
  mask.colorSpace = THREE.NoColorSpace;
  const streaks2 = streaks.clone();
  streaks2.needsUpdate = true;
  const disc = new THREE.CircleGeometry(0.5, 40).rotateX(-Math.PI / 2);
  const flat = { transparent: true, depthWrite: false, polygonOffset: true };
  WATER = {
    disc, streaks, streaks2,
    bankMat: new THREE.MeshStandardMaterial({ map: bank, roughness: 1, ...flat, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    waterMat: new THREE.MeshStandardMaterial({ map: water, roughness: 0.15, metalness: 0.1, ...flat, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    shimmerMats: [streaks, streaks2].map((t) => new THREE.MeshBasicMaterial({ map: t, alphaMap: mask, color: '#cfefff', blending: THREE.AdditiveBlending, opacity: 0.4, toneMapped: false, ...flat, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })),
  };
  streaks.repeat.set(2.2, 2.2); streaks2.repeat.set(1.6, 1.6); streaks2.rotation = 0.9; streaks2.center.set(0.5, 0.5);
  return WATER;
}

export class NodeLayer {
  constructor(scene) {
    this.scene = scene;
    this.nodes = new Map();
    this.meshes = {};   // piece -> InstancedMesh
    this.caps = {};
    this.dirty = true;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.ponds = new Map();   // node id -> Group (water is drawn apart from the instanced pieces)
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
  }

  setAll(list) { this.nodes.clear(); for (const n of list || []) this.nodes.set(n.id, n); this.dirty = true; }
  apply(list) {
    for (const n of list || []) {
      if (n.removed) this.nodes.delete(n.id);
      else this.nodes.set(n.id, { ...(this.nodes.get(n.id) || {}), ...n });
    }
    this.dirty = true;
  }
  get(id) { return this.nodes.get(id); }

  /** Animated water shimmer. */
  animate(t) {
    if (!WATER || !this.ponds.size) return;
    WATER.streaks.offset.set((t * 0.035) % 1, (t * 0.02) % 1);
    WATER.streaks2.offset.set((-t * 0.025) % 1, (t * 0.03) % 1);
    WATER.shimmerMats[0].opacity = 0.2 + 0.1 * Math.sin(t * 1.3);
    WATER.shimmerMats[1].opacity = 0.16 + 0.1 * Math.sin(t * 1.7 + 2);
  }

  _syncPonds() {
    const R = rules();
    const seen = new Set();
    for (const n of this.nodes.values()) {
      const def = R?.NODES?.[n.type];
      if (!def?.water) continue;
      seen.add(n.id);
      let g = this.ponds.get(n.id);
      if (!g) {
        const W = waterKit();
        g = new THREE.Group();
        const size = def.size || 1.6;
        const bank = new THREE.Mesh(W.disc, W.bankMat); bank.scale.setScalar(size + 0.9); bank.position.y = 0.012; bank.renderOrder = 1;
        const water = new THREE.Mesh(W.disc, W.waterMat); water.scale.setScalar(size); water.position.y = 0.016; water.renderOrder = 2;
        water.receiveShadow = true;
        g.add(bank, water);
        W.shimmerMats.forEach((m, i) => { const s = new THREE.Mesh(W.disc, m); s.scale.setScalar(size * 0.94); s.position.y = 0.02 + i * 0.002; s.renderOrder = 3; g.add(s); });
        this.group.add(g);
        this.ponds.set(n.id, g);
      }
      // wild strips are drawn 3 cm below the lands' floor
      g.position.set(n.x, n.plotId == null ? -0.03 : 0, n.z);
      g.userData.pick = { kind: 'node', id: n.id, node: n };
    }
    for (const [id, g] of this.ponds) if (!seen.has(id)) { this.group.remove(g); this.ponds.delete(id); }
  }

  update() {
    if (!this.dirty) return;
    this.dirty = false;
    this._syncPonds();
    const out = {};
    for (const n of this.nodes.values()) this._pieces(n, out);
    for (const key of Object.keys(PIECES)) {
      const list = out[key] || [];
      let mesh = this.meshes[key];
      if (!mesh || this.caps[key] < list.length) {
        if (mesh) { this.group.remove(mesh); mesh.dispose(); }
        const cap = Math.max(16, Math.ceil(list.length * 1.3));
        const [g, m] = (PIECES[key].made ||= PIECES[key]());
        mesh = new THREE.InstancedMesh(g, m, cap);
        mesh.castShadow = key !== 'disc' && key !== 'stumpTop';
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        if (key === 'shard') mesh.renderOrder = 2;
        this.meshes[key] = mesh; this.caps[key] = cap;
        this.group.add(mesh);
      }
      const ids = [];
      list.forEach((pc, i) => {
        this._e.set(pc.rx || 0, pc.ry || 0, pc.rz || 0);
        this._q.setFromEuler(this._e);
        this._m.compose(this._p.set(pc.x, pc.y, pc.z), this._q, this._s.set(pc.sx, pc.sy, pc.sz));
        mesh.setMatrixAt(i, this._m);
        mesh.setColorAt(i, this._c.set(pc.c));
        ids.push(pc.id);
      });
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.userData.instNode = ids;
      mesh.computeBoundingSphere();
    }
  }

  pickables() { return [...Object.values(this.meshes), ...this.ponds.values()]; }

  _pieces(n, out) {
    const push = (key, o) => { (out[key] ||= []).push({ id: n.id, ...o }); };
    const rnd = mulberry(strHash(String(n.id)));
    const k = n.max > 0 ? Math.max(0, Math.min(1, n.amount / n.max)) : 1;
    const empty = n.amount <= 0;
    const s = 0.45 + 0.55 * k;     // depletion scale
    const x = n.x, z = n.z, ry = rnd() * 6.28;
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    switch (n.type) {
      case 'tree': {
        const planted = !!n.planted;
        const size = (planted ? 0.85 : 1) * (0.9 + rnd() * 0.3);
        if (empty && planted) {   // a sapling: planted trees grow from nothing
          push('trunk', { x, y: 0, z, sx: 0.1, sy: 0.45, sz: 0.1, c: COL.bark });
          push('leafy', { x, y: 0.55, z, sx: 0.45, sy: 0.4, sz: 0.45, c: '#6cae4a', ry });
          break;
        }
        if (empty) {
          push('trunk', { x, y: 0, z, sx: 0.32 * size, sy: 0.28, sz: 0.32 * size, c: COL.bark });
          push('stumpTop', { x, y: 0.29, z, sx: 0.28 * size, sy: 1, sz: 0.28 * size, c: COL.cut });
          break;
        }
        const h = 1.1 * size;
        push('trunk', { x, y: 0, z, sx: 0.28 * size, sy: h, sz: 0.28 * size, c: COL.bark, ry });
        if (rnd() < 0.4) {
          const c = pick(COL.pine);
          for (let i = 0; i < 3; i++) {
            const w = (1.5 - i * 0.38) * size * s;
            push('pine', { x, y: h * 0.7 + i * 0.55 * size * s, z, sx: w, sy: 0.95 * size * s, sz: w, c, ry });
          }
        } else {
          const c = pick(COL.leaf);
          push('leafy', { x, y: h + 0.45 * size * s, z, sx: 1.6 * size * s, sy: 1.35 * size * s, sz: 1.6 * size * s, c, ry });
          for (let i = 0; i < 2; i++) {
            const a = ry + i * 2.6;
            push('leafy', { x: x + Math.cos(a) * 0.35 * s, y: h + (0.2 + i * 0.4) * size * s, z: z + Math.sin(a) * 0.35 * s, sx: 1.0 * size * s, sy: 0.9 * size * s, sz: 1.0 * size * s, c: pick(COL.leaf), ry: a });
          }
        }
        break;
      }
      case 'rock': case 'coal_vein': case 'iron_vein': case 'gold_vein': {
        const base = n.type === 'coal_vein' ? '#5a5c62' : n.type === 'iron_vein' ? '#7f7268' : n.type === 'gold_vein' ? '#80776a' : pick(COL.rock);
        if (empty) {
          for (let i = 0; i < 4; i++) push('rock', { x: x + (rnd() - 0.5) * 0.8, y: 0.04, z: z + (rnd() - 0.5) * 0.8, sx: 0.22, sy: 0.12, sz: 0.2, c: base, ry: rnd() * 6 });
          break;
        }
        push('rock', { x, y: 0.32 * s, z, sx: 1.25 * s, sy: 0.85 * s, sz: 1.1 * s, c: base, ry, rx: rnd() * 0.3 });
        push('rock', { x: x + 0.4 * s, y: 0.2 * s, z: z + 0.25 * s, sx: 0.7 * s, sy: 0.5 * s, sz: 0.65 * s, c: base, ry: ry + 1 });
        if (n.type !== 'rock') {
          const spots = 3 + Math.round(5 * k);
          for (let i = 0; i < spots; i++) {
            const a = (i / spots) * 6.28 + rnd() * 0.6, r = 0.32 + rnd() * 0.22;
            const o = { x: x + Math.cos(a) * r * s, y: (0.4 + rnd() * 0.4) * s, z: z + Math.sin(a) * r * s, ry: rnd() * 6, rx: rnd() * 2 };
            if (n.type === 'gold_vein') push('nugget', { ...o, c: COL.gold, sx: 0.3, sy: 0.24, sz: 0.3 });
            else push('rock', { ...o, c: n.type === 'coal_vein' ? COL.coal : COL.iron, sx: 0.32, sy: 0.26, sz: 0.32 });
          }
        }
        break;
      }
      case 'bush': {
        if (empty) {
          for (let i = 0; i < 4; i++) push('blade', { x: x + (rnd() - 0.5) * 0.3, y: 0, z: z + (rnd() - 0.5) * 0.3, sx: 0.04, sy: 0.4, sz: 0.04, c: COL.twig, rx: (rnd() - 0.5) * 0.6, rz: (rnd() - 0.5) * 0.6 });
          break;
        }
        push('ball', { x, y: 0.35, z, sx: 0.95, sy: 0.7, sz: 0.95, c: COL.bush });
        push('ball', { x: x + 0.22, y: 0.3, z: z - 0.15, sx: 0.6, sy: 0.5, sz: 0.6, c: '#4a8a3c' });
        const berries = Math.round(3 + 7 * k);
        for (let i = 0; i < berries; i++) {
          const a = rnd() * 6.28, r = 0.3 + rnd() * 0.15;
          push('ball', { x: x + Math.cos(a) * r, y: 0.3 + rnd() * 0.35, z: z + Math.sin(a) * r, sx: 0.12, sy: 0.12, sz: 0.12, c: COL.berry });
        }
        break;
      }
      case 'reeds': {
        const count = 9;
        for (let i = 0; i < count; i++) {
          const a = rnd() * 6.28, r = rnd() * 0.45;
          const h = empty ? 0.12 : (0.6 + rnd() * 0.5) * (0.35 + 0.65 * k);
          push('blade', { x: x + Math.cos(a) * r, y: 0, z: z + Math.sin(a) * r, sx: 0.07, sy: h, sz: 0.07, c: empty ? '#9c8f5a' : pick(COL.reed), rx: (rnd() - 0.5) * 0.4, rz: (rnd() - 0.5) * 0.4 });
        }
        break;
      }
      case 'clay_pit': case 'sand_patch': {
        const clay = n.type === 'clay_pit';
        push('disc', { x, y: 0, z, sx: 1.6, sy: 0.03, sz: 1.4, c: clay ? COL.clay : COL.sandDark, ry });
        if (!empty) {
          push('ball', { x, y: 0.02, z, sx: 1.1 * s, sy: 0.45 * s, sz: 0.9 * s, c: clay ? COL.clayWet : COL.sand, ry });
          push('ball', { x: x + 0.45, y: 0.02, z: z + 0.2, sx: 0.5 * s, sy: 0.25 * s, sz: 0.5 * s, c: clay ? COL.clayWet : COL.sand });
        }
        break;
      }
      case 'crystal_node': {
        push('rock', { x, y: 0.1, z, sx: 1.0, sy: 0.35, sz: 0.9, c: '#5d6370', ry });
        const count = empty ? 3 : 5;
        for (let i = 0; i < count; i++) {
          const a = ry + i * 1.3, r = i ? 0.25 : 0;
          const h = empty ? 0.2 : (1.1 + rnd() * 0.6) * s;
          push('shard', { x: x + Math.cos(a) * r, y: 0.15 + h * 0.4, z: z + Math.sin(a) * r, sx: 0.32 * (empty ? 0.8 : s + 0.2), sy: h, sz: 0.32 * (empty ? 0.8 : s + 0.2), c: COL.crystal, rx: Math.cos(a) * 0.35 * (i ? 1 : 0), rz: Math.sin(a) * 0.35 * (i ? 1 : 0) });
        }
        break;
      }
      case 'pond': {   // the water itself is drawn by _syncPonds; here only pebbles and reeds on the bank
        const r0 = (rules()?.NODES?.pond?.size || 1.6) / 2 + 0.12;
        for (let i = 0; i < 5; i++) {
          const a = ry + i * 1.25 + rnd() * 0.5, r = r0 + rnd() * 0.15;
          push('rock', { x: x + Math.cos(a) * r, y: 0.03, z: z + Math.sin(a) * r, sx: 0.16 + rnd() * 0.12, sy: 0.09, sz: 0.14 + rnd() * 0.1, c: pick(COL.rock), ry: rnd() * 6 });
        }
        for (let c = 0; c < 2; c++) {
          const a = ry + 3.6 + c * 1.1;
          for (let i = 0; i < 5; i++) {
            const b = a + (rnd() - 0.5) * 0.35, r = r0 - 0.08 + rnd() * 0.2;
            push('blade', { x: x + Math.cos(b) * r, y: 0, z: z + Math.sin(b) * r, sx: 0.06, sy: 0.45 + rnd() * 0.4, sz: 0.06, c: pick(COL.reed), rx: (rnd() - 0.5) * 0.4, rz: (rnd() - 0.5) * 0.4 });
          }
        }
        break;
      }
      default:
        push('rock', { x, y: 0.3, z, sx: 0.6, sy: 0.6, sz: 0.6, c: '#aa66cc' });
    }
  }
}
