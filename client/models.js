// Primitive-built models: stations, stockpile, units (settler, dog, ballista), loot, projectiles.
// Geometries and materials are cached and shared; never dispose them per model.
import * as THREE from 'three';
import { materialTexture, MATERIAL_TILE, glowTexture } from './textures.js';

const G = {};
export function geo(key, make) { return G[key] || (G[key] = make()); }
const M = {};
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!M[key]) M[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });
  return M[key];
}
// Textured material (world-ish scale via plain repeat) for station bodies.
export function texMat(material, repeat = 1, opts = {}) {
  const key = `tex:${material}:${repeat}:${JSON.stringify(opts)}`;
  if (!M[key]) {
    const t = materialTexture(material).clone();
    t.needsUpdate = true;
    t.repeat.set(repeat / (MATERIAL_TILE[material] || 2), repeat / (MATERIAL_TILE[material] || 2));
    M[key] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, ...opts });
  }
  return M[key];
}
export function glowMat(color, opacity = 0.9) {
  const key = `glow:${color}:${opacity}`;
  if (!M[key]) M[key] = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false });
  return M[key];
}

const box = (w, h, d) => geo(`box${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, s = 12) => geo(`cyl${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const sph = (r, ws = 14, hs = 10) => geo(`sph${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
const cone = (r, h, s = 12) => geo(`cone${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const dodeca = (r) => geo(`dod${r}`, () => new THREE.DodecahedronGeometry(r, 0));

function add(parent, g, m, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, shadow = true } = {}) {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const C = {
  wood: '#7a4f2c', woodDark: '#4e321c', plank: '#c59a5b', plankDark: '#8f6a3a', stone: '#8d9199', stoneDark: '#5d6168',
  brick: '#a9503e', iron: '#5d6672', ironLight: '#9aa3ad', skin: '#e2b48c', straw: '#d8c46a', cloth: '#efe7d6',
  ember: '#ff7a1a', flame: '#ffc94a', burlap: '#b49a6a', leaf: '#3f7d3a',
};

// ---------- stations (local frame: footprint centred at 0,0; +z = front) ----------
function workbench(root) {
  const top = texMat('plank', 1);
  add(root, box(2, 0.12, 1), top, 0, 0.82, 0);
  for (const [x, z] of [[-0.88, -0.4], [0.88, -0.4], [-0.88, 0.4], [0.88, 0.4]]) add(root, box(0.12, 0.8, 0.12), mat(C.woodDark), x, 0.4, z);
  add(root, box(1.8, 0.06, 0.8), mat(C.plankDark), 0, 0.25, 0);
  add(root, box(0.3, 0.22, 0.26), mat(C.iron, { metalness: 0.6, roughness: 0.4 }), -0.7, 0.99, -0.2);          // vise
  add(root, box(0.7, 0.02, 0.16), mat(C.ironLight, { metalness: 0.7, roughness: 0.3 }), 0.25, 0.9, 0.15, { ry: 0.3 });   // saw blade
  add(root, box(0.16, 0.05, 0.08), mat(C.woodDark), -0.12, 0.91, 0.05, { ry: 0.3 });
  add(root, cyl(0.025, 0.025, 0.36), mat(C.wood), 0.5, 0.9, -0.25, { rz: Math.PI / 2 });                        // hammer
  add(root, box(0.08, 0.08, 0.16), mat(C.iron, { metalness: 0.6 }), 0.68, 0.9, -0.25);
  add(root, box(0.5, 0.1, 0.25), texMat('plank', 0.5), 0.1, 0.93, -0.25);                                     // plank pile
}
function kiln(root) {
  add(root, box(2, 0.35, 2), texMat('stone', 1), 0, 0.175, 0);
  const dome = add(root, sph(0.9, 20, 14), texMat('clay', 1), 0, 0.35, 0);
  dome.scale.set(1, 1.5, 1);
  add(root, cyl(0.2, 0.24, 0.6), texMat('brick', 0.5), 0.35, 1.75, -0.35);
  add(root, box(0.6, 0.55, 0.3), mat('#1a1210'), 0, 0.65, 0.78);
  add(root, box(0.46, 0.38, 0.05), glowMat(C.ember, 0.95), 0, 0.62, 0.94, { shadow: false });
}
function furnace(root) {
  add(root, box(1.8, 1.5, 1.8), texMat('brick', 1), 0, 0.75, 0);
  add(root, cyl(0.45, 0.9, 0.6, 4), texMat('brick', 1), 0, 1.8, 0, { ry: Math.PI / 4 });
  add(root, cyl(0.22, 0.22, 0.7), mat(C.iron, { metalness: 0.6, roughness: 0.45 }), 0, 2.4, 0);
  add(root, box(0.7, 0.6, 0.12), mat('#140c08'), 0, 0.5, 0.86);
  add(root, box(0.56, 0.44, 0.05), glowMat('#ff9a2a', 1), 0, 0.48, 0.93, { shadow: false });
  add(root, box(1.9, 0.08, 1.9), mat(C.stoneDark), 0, 1.5, 0);
  add(root, box(0.35, 0.25, 0.2), mat(C.iron, { metalness: 0.7, roughness: 0.35 }), 0.75, 0.12, 0.85);           // anvil
}
function crate(root) {
  add(root, box(1.4, 1.1, 1.4), texMat('plank', 0.8), 0, 0.55, 0);
  const fr = mat(C.woodDark);
  for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) add(root, box(0.12, 1.14, 0.12), fr, x, 0.57, z);
  for (const y of [0.06, 1.08]) { add(root, box(1.5, 0.1, 0.1), fr, 0, y, 0.7); add(root, box(1.5, 0.1, 0.1), fr, 0, y, -0.7); add(root, box(0.1, 0.1, 1.5), fr, 0.7, y, 0); add(root, box(0.1, 0.1, 1.5), fr, -0.7, y, 0); }
  add(root, box(1.6, 0.08, 0.1), fr, 0, 0.55, 0.71, { rz: 0.62 });
}
function bed(root, color) {
  add(root, box(1, 0.28, 2), texMat('plank', 0.6), 0, 0.14, 0);
  add(root, box(1, 0.6, 0.1), mat(C.woodDark), 0, 0.3, -0.98);
  add(root, box(0.9, 0.14, 1.85), mat(C.straw, { roughness: 1 }), 0, 0.35, 0.02);
  add(root, box(0.6, 0.1, 0.3), mat(C.cloth), 0, 0.46, -0.72);
  add(root, box(0.94, 0.08, 1.15), mat(color, { roughness: 0.95 }), 0, 0.45, 0.35);
}
function campfire(root) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    add(root, dodeca(0.12), mat(C.stone), Math.cos(a) * 0.38, 0.08, Math.sin(a) * 0.38, { ry: a });
  }
  for (let i = 0; i < 3; i++) add(root, cyl(0.05, 0.05, 0.6), mat(C.wood), 0, 0.12, 0, { rz: Math.PI / 2 - 0.35, ry: (i / 3) * Math.PI });
  const f1 = add(root, cone(0.18, 0.45, 8), glowMat(C.ember, 0.95), 0, 0.32, 0, { shadow: false });
  const f2 = add(root, cone(0.1, 0.32, 8), glowMat(C.flame, 1), 0, 0.3, 0, { shadow: false });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ff9a3a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7, toneMapped: false }));
  glow.position.set(0, 0.35, 0); glow.scale.setScalar(1.6);
  root.add(glow);
  root.userData.flames = [f1, f2, glow];
}
function spikeTrap(root) {
  add(root, box(0.95, 0.06, 0.95), mat(C.iron, { metalness: 0.6, roughness: 0.5 }), 0, 0.03, 0, { shadow: false });
  const sm = mat(C.ironLight, { metalness: 0.8, roughness: 0.3 });
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) add(root, cone(0.06, 0.2, 6), sm, i * 0.3, 0.16, j * 0.3, { shadow: false });
}
function signModel(root, text) {
  add(root, box(0.1, 1.4, 0.1), mat(C.woodDark), 0, 0.7, 0);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#c59a5b'; g.fillRect(0, 0, 256, 160);
  g.strokeStyle = '#6b4a28'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 152);
  g.fillStyle = '#2a1a0c'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const words = String(text || '').split(/\s+/);
  const lines = []; let cur = '';
  g.font = '700 26px system-ui, sans-serif';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > 230 && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  lines.slice(0, 4).forEach((l, i, arr) => g.fillText(l, 128, 80 + (i - (arr.length - 1) / 2) * 30));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
  const side = mat(C.plank);
  const m = add(root, box(0.08, 0.62, 1), [side, side, side, side, board, board], 0, 1.05, 0, {});
  m.material = [board, board, side, side, side, side];   // ±x faces carry the text
  root.userData.ownMaterials = [board];
  root.userData.ownTextures = [tex];
}

function well(root) {
  // stone ring (a thick-walled tube) with dark water inside
  const ring = geo('wellRing', () => new THREE.LatheGeometry([
    new THREE.Vector2(0.47, 0), new THREE.Vector2(0.66, 0), new THREE.Vector2(0.66, 0.62), new THREE.Vector2(0.62, 0.7),
    new THREE.Vector2(0.5, 0.7), new THREE.Vector2(0.47, 0.64), new THREE.Vector2(0.47, 0),
  ], 18));
  add(root, ring, texMat('stone', 1.2, { side: THREE.DoubleSide }), 0, 0, 0);
  for (let i = 0; i < 9; i++) {   // a few rim stones break the smooth silhouette
    const a = (i / 9) * Math.PI * 2 + 0.2;
    add(root, dodeca(0.09), mat(i % 2 ? C.stone : C.stoneDark), Math.cos(a) * 0.57, 0.72, Math.sin(a) * 0.57, { ry: a, rx: 0.4 * i });
  }
  add(root, cyl(0.47, 0.47, 0.02, 18), mat('#1b3a4e', { roughness: 0.1, metalness: 0.2 }), 0, 0.42, 0, { shadow: false });
  // posts, gable roof, crank axle with the rope and a bucket
  const post = mat(C.woodDark);
  for (const s of [-1, 1]) add(root, box(0.1, 1.1, 0.1), post, s * 0.6, 1.0, 0);
  add(root, box(1.36, 0.08, 0.08), post, 0, 1.56, 0);
  const roof = texMat('plank', 0.6);
  for (const s of [-1, 1]) add(root, box(1.4, 0.05, 0.52), roof, 0, 1.7, s * 0.19, { rx: s * 0.78 });
  add(root, box(1.46, 0.06, 0.06), mat(C.wood), 0, 1.88, 0);
  add(root, cyl(0.04, 0.04, 1.3, 8), mat(C.wood), 0, 1.12, 0, { rz: Math.PI / 2 });
  add(root, cyl(0.075, 0.075, 0.36, 10), mat('#c8b07a', { roughness: 1 }), 0, 1.12, 0, { rz: Math.PI / 2 });   // rope coil
  add(root, box(0.04, 0.26, 0.04), mat(C.wood), 0.7, 1.0, 0);                                                   // crank
  add(root, cyl(0.02, 0.02, 0.14, 6), mat(C.wood), 0.76, 0.88, 0, { rz: Math.PI / 2 });
  add(root, cyl(0.012, 0.012, 0.3, 4), mat('#c8b07a'), 0, 0.94, 0, { shadow: false });                           // rope
  add(root, cyl(0.12, 0.095, 0.17, 10), texMat('plank', 0.3), 0, 0.72, 0);                                      // bucket
  add(root, cyl(0.125, 0.125, 0.02, 10), mat(C.iron, { metalness: 0.6 }), 0, 0.78, 0, { shadow: false });
}

export function buildStation(type, { color = '#cccccc', text = '' } = {}) {
  const root = new THREE.Group();
  switch (type) {
    case 'workbench': workbench(root); break;
    case 'kiln': kiln(root); break;
    case 'furnace': furnace(root); break;
    case 'crate': crate(root); break;
    case 'bed': bed(root, color); break;
    case 'campfire': campfire(root); break;
    case 'spike_trap': spikeTrap(root); break;
    case 'sign': signModel(root, text); break;
    case 'well': well(root); break;
    default: add(root, box(1, 1, 1), mat('#888')); break;
  }
  return root;
}

// ---------- stockpile ----------
export function buildStockpile(color, level = 0.5) {
  const root = new THREE.Group();
  const ground = add(root, cyl(1.45, 1.5, 0.05, 28), mat('#7b6145', { roughness: 1 }), 0, 0.02, 0, { shadow: false });
  ground.receiveShadow = true;
  // pallet
  for (let i = -2; i <= 2; i++) add(root, box(1.5, 0.06, 0.22), texMat('plank', 0.5), 0, 0.09, i * 0.3);
  const items = [
    () => { for (let i = 0; i < 3; i++) add(root, cyl(0.11, 0.11, 1.1, 10), texMat('wood', 0.6), -0.25, 0.23 + 0, -0.4 + i * 0.23, { rz: Math.PI / 2 }); },
    () => { for (let i = 0; i < 2; i++) add(root, cyl(0.11, 0.11, 1.1, 10), texMat('wood', 0.6), -0.25, 0.43, -0.29 + i * 0.23, { rz: Math.PI / 2 }); },
    () => { for (let i = 0; i < 4; i++) add(root, dodeca(0.15), mat(C.stone), 0.45 + (i % 2) * 0.22, 0.2 + Math.floor(i / 2) * 0.16, 0.35 + (i % 3) * 0.08); },
    () => { const s = add(root, sph(0.22, 12, 8), mat(C.burlap, { roughness: 1 }), 0.45, 0.3, -0.3); s.scale.set(1, 1.2, 1); },
    () => { add(root, box(0.45, 0.4, 0.45), texMat('plank', 0.4), -0.55, 0.32, 0.5); },
    () => { const s = add(root, sph(0.2, 12, 8), mat('#c8473f', { roughness: 0.9 }), 0.05, 0.3, 0.55); s.scale.set(1, 0.8, 1); },
    () => { add(root, box(0.4, 0.3, 0.3), texMat('brick', 0.3), 0.0, 0.62, -0.2); },
  ];
  const n = Math.max(1, Math.round(level * items.length));
  for (let i = 0; i < n; i++) items[i]();
  // flag in the land colour
  add(root, cyl(0.035, 0.035, 2.4, 6), mat(C.woodDark), -1.25, 1.2, -1.0);
  const flag = add(root, box(0.04, 0.45, 0.7), mat(color, { roughness: 0.9, side: THREE.DoubleSide }), -1.25, 2.15, -0.63);
  root.userData.flag = flag;
  return root;
}

// ---------- units ----------
// Every unit model: { root, kind, parts, headY, setCarry(color, frac), setTool(kind) }
export function buildSettler(color, weapon = null) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const team = mat(color, { roughness: 0.75 });
  const teamDark = mat(new THREE.Color(color).multiplyScalar(0.7).getStyle(), { roughness: 0.8 });
  const legGeo = box(0.11, 0.36, 0.12);
  const legL = add(body, legGeo, mat('#4a3a2c'), -0.08, 0.18, 0);
  const legR = add(body, legGeo, mat('#4a3a2c'), 0.08, 0.18, 0);
  legL.geometry = geo('legPiv', () => new THREE.BoxGeometry(0.11, 0.36, 0.12).translate(0, -0.18, 0));
  legR.geometry = legL.geometry;
  legL.position.y = legR.position.y = 0.36;
  add(body, cyl(0.17, 0.21, 0.42, 12), team, 0, 0.56, 0);
  add(body, cyl(0.215, 0.215, 0.06, 12), mat('#3b2a1c'), 0, 0.4, 0);
  const armGeo = geo('armPiv', () => new THREE.BoxGeometry(0.09, 0.36, 0.1).translate(0, -0.16, 0));
  const armL = add(body, armGeo, teamDark, -0.24, 0.74, 0);
  const armR = add(body, armGeo, teamDark, 0.24, 0.74, 0);
  add(armL, sph(0.055, 8, 6), mat(C.skin), 0, -0.34, 0);
  add(armR, sph(0.055, 8, 6), mat(C.skin), 0, -0.34, 0);
  add(body, sph(0.15, 14, 10), mat(C.skin), 0, 0.92, 0);
  add(body, box(0.05, 0.03, 0.02), mat('#2a1c12'), 0, 0.95, 0.145);
  // headgear: straw hat with a band in the land colour, or a helmet with a crest
  if (weapon) {
    add(body, sph(0.165, 14, 8), mat(C.iron, { metalness: 0.7, roughness: 0.35 }), 0, 0.97, 0).scale.set(1, 0.75, 1);
    add(body, box(0.05, 0.12, 0.3), team, 0, 1.12, 0);
  } else {
    add(body, cyl(0.29, 0.29, 0.04, 16), team, 0, 1.0, 0);
    add(body, cyl(0.12, 0.15, 0.14, 12), team, 0, 1.08, 0);
    add(body, cyl(0.152, 0.152, 0.04, 12), mat('#2b2118'), 0, 1.04, 0);
  }
  // pack on the back (carried goods)
  const pack = add(body, box(0.3, 0.3, 0.2), mat('#ffffff'), 0, 0.68, -0.22);
  pack.visible = false;
  const packMats = {};
  // tools/weapons
  const tools = {};
  const handle = mat(C.wood);
  const steel = mat(C.ironLight, { metalness: 0.7, roughness: 0.35 });
  tools.axe = new THREE.Group();
  add(tools.axe, cyl(0.02, 0.02, 0.5, 6), handle, 0, 0, 0);
  add(tools.axe, box(0.03, 0.12, 0.14), steel, 0, 0.2, 0.07);
  tools.pick = new THREE.Group();
  add(tools.pick, cyl(0.02, 0.02, 0.5, 6), handle, 0, 0, 0);
  add(tools.pick, box(0.03, 0.04, 0.34), steel, 0, 0.22, 0, { rx: 0.15 });
  tools.bow = new THREE.Group();
  const arc = new THREE.Mesh(geo('bowArc', () => new THREE.TorusGeometry(0.32, 0.018, 5, 16, Math.PI * 0.9)), mat('#8a5a2a'));
  arc.rotation.set(0, Math.PI / 2, Math.PI / 2 - Math.PI * 0.45);
  tools.bow.add(arc);
  add(tools.bow, cyl(0.004, 0.004, 0.62, 3), mat('#eeeeee'), 0, 0, -0.1);
  tools.crossbow = new THREE.Group();
  add(tools.crossbow, box(0.06, 0.06, 0.5), mat(C.woodDark), 0, 0, 0.1);
  add(tools.crossbow, box(0.5, 0.04, 0.05), steel, 0, 0.02, 0.32);
  add(tools.crossbow, cyl(0.012, 0.012, 0.36, 5), mat('#ddd'), 0, 0.05, 0.18, { rx: Math.PI / 2 });
  for (const k in tools) { tools[k].visible = false; armR.add(tools[k]); tools[k].position.set(0, -0.34, 0.08); tools[k].rotation.x = Math.PI / 2; }
  tools.bow.position.set(0, -0.32, 0.1); tools.bow.rotation.set(0, 0, 0);
  armL.add(tools.bow);
  tools.crossbow.rotation.set(0, 0, 0); tools.crossbow.position.set(-0.04, -0.3, 0.15);

  const model = {
    root, kind: 'settler', headY: 1.25, body, parts: { legL, legR, armL, armR }, tools, pack,
    setTool(kind) { for (const k in tools) tools[k].visible = k === kind; this.tool = kind; },
    setCarry(color, frac) {
      if (!color || frac <= 0) { pack.visible = false; return; }
      pack.visible = true;
      pack.material = packMats[color] || (packMats[color] = mat(color, { roughness: 0.9 }));
      const s = 0.55 + 0.75 * Math.min(1, frac);
      pack.scale.set(s, s, s);
      pack.position.y = 0.6 + 0.12 * s;
    },
  };
  model.setTool(weapon || null);
  return model;
}

export function buildDog(color) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fur = mat('#8a6136', { roughness: 1 });
  const furDark = mat('#5a3d22', { roughness: 1 });
  add(body, box(0.26, 0.26, 0.62), fur, 0, 0.42, 0);
  add(body, box(0.28, 0.06, 0.4), mat(color, { roughness: 0.8 }), 0, 0.57, -0.02);   // vest in the land colour
  const head = add(body, box(0.22, 0.22, 0.24), fur, 0, 0.58, 0.38);
  add(head, box(0.12, 0.1, 0.14), furDark, 0, -0.04, 0.16);
  add(head, box(0.05, 0.05, 0.03), mat('#111'), 0, -0.01, 0.235);
  add(head, box(0.06, 0.1, 0.04), furDark, -0.08, 0.14, -0.04);
  add(head, box(0.06, 0.1, 0.04), furDark, 0.08, 0.14, -0.04);
  add(body, cyl(0.13, 0.13, 0.05, 10), mat(color), 0, 0.5, 0.27, { rx: Math.PI / 2 });
  const legGeo = geo('dogLeg', () => new THREE.BoxGeometry(0.07, 0.3, 0.07).translate(0, -0.15, 0));
  const legs = [];
  for (const [x, z] of [[-0.09, 0.22], [0.09, 0.22], [-0.09, -0.22], [0.09, -0.22]]) legs.push(add(body, legGeo, furDark, x, 0.3, z));
  const tail = add(body, geo('dogTail', () => new THREE.BoxGeometry(0.05, 0.05, 0.25).translate(0, 0, -0.12)), fur, 0, 0.5, -0.31, { rx: -0.6 });
  return { root, kind: 'animal', headY: 0.95, body, parts: { legs, tail, head }, tools: {}, setTool() {}, setCarry() {} };
}

export function buildBallista(color) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  add(body, box(1.2, 0.18, 1.2), texMat('plank', 0.8), 0, 0.09, 0);
  add(body, cyl(0.35, 0.4, 0.25, 12), mat(C.woodDark), 0, 0.3, 0);
  const top = new THREE.Group();
  top.position.y = 0.45;
  body.add(top);
  add(top, box(0.18, 0.16, 1.5), mat(C.wood), 0, 0.08, 0.05);
  add(top, box(0.1, 0.5, 0.1), mat(C.woodDark), 0, -0.1, -0.1);
  for (const s of [-1, 1]) add(top, box(0.75, 0.08, 0.1), mat(C.wood), s * 0.38, 0.12, 0.62, { ry: s * 0.45 });
  add(top, cyl(0.006, 0.006, 1.25, 3), mat('#e8e2d0'), 0, 0.12, 0.38, { rz: Math.PI / 2 });
  add(top, cyl(0.025, 0.025, 1.1, 6), mat(C.wood), 0, 0.2, 0.2, { rx: Math.PI / 2 });
  add(top, cone(0.05, 0.14, 6), mat(C.ironLight, { metalness: 0.7 }), 0, 0.2, 0.8, { rx: Math.PI / 2 });
  add(top, box(0.5, 0.36, 0.05), mat(color, { roughness: 0.7 }), 0, 0.12, 0.9);       // shield plate
  add(top, cyl(0.05, 0.05, 0.4, 8), mat(C.iron, { metalness: 0.6 }), 0, 0.05, -0.62, { rz: Math.PI / 2 });
  return { root, kind: 'ballista', headY: 1.2, body, parts: { top }, tools: {}, setTool() {}, setCarry() {} };
}

export function buildUnit(kind, color, weapon) {
  if (kind === 'animal') return buildDog(color);
  if (kind === 'ballista') return buildBallista(color);
  return buildSettler(color, weapon);
}

export function disposeUnitModel(model) {
  // geometries/materials are shared; only detach
  model.root.parent?.remove(model.root);
}

// ---------- loot and projectiles ----------
export function buildLoot() {
  const root = new THREE.Group();
  const s = add(root, sph(0.2, 12, 8), mat(C.burlap, { roughness: 1 }), 0, 0.18, 0);
  s.scale.set(1, 0.9, 1);
  add(root, cyl(0.06, 0.1, 0.1, 8), mat(C.burlap), 0, 0.38, 0);
  add(root, cyl(0.07, 0.07, 0.03, 8), mat('#6b4a28'), 0, 0.35, 0);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffe08a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55, toneMapped: false }));
  glow.position.y = 0.25; glow.scale.setScalar(1.1);
  root.add(glow);
  root.userData.glow = glow;
  return root;
}

export function buildArrow() {
  const root = new THREE.Group();
  add(root, cyl(0.02, 0.02, 0.7, 5), mat('#d9c08a'), 0, 0, 0, { rx: Math.PI / 2, shadow: false });
  add(root, cone(0.045, 0.12, 6), mat(C.ironLight, { metalness: 0.6 }), 0, 0, 0.4, { rx: Math.PI / 2, shadow: false });
  add(root, box(0.12, 0.01, 0.12), mat('#f4f1ea'), 0, 0, -0.3, { ry: Math.PI / 4, shadow: false });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#fff2c0', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6, toneMapped: false }));
  glow.scale.setScalar(0.6);
  root.add(glow);
  return root;
}
