// Modelos de personagens e NPCs feitos de primitivas. Todos olham para +Z local, pés em y=0.
import * as THREE from 'three';

const G = {}; // geometrias compartilhadas (criadas sob demanda)
function geo(key, make) { return G[key] || (G[key] = make()); }

function shade(hex, f) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, THREE.MathUtils.clamp(hsl.l * f, 0, 1));
  return c;
}

class Kit {
  constructor() { this.mats = []; }
  mat(color, opts = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...opts });
    m.userData.baseEmissive = m.emissive.clone();
    m.userData.baseIntensity = m.emissiveIntensity;
    this.mats.push(m);
    return m;
  }
  mesh(g, m, x = 0, y = 0, z = 0, parent) {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = false;
    parent?.add(o);
    return o;
  }
}

function addEyes(kit, parent, y, z, spread, r, pupil = true) {
  const white = kit.mat('#ffffff', { roughness: 0.3 });
  const black = kit.mat('#141821', { roughness: 0.2 });
  for (const s of [-1, 1]) {
    const e = kit.mesh(geo('eye' + r, () => new THREE.SphereGeometry(r, 12, 8)), white, s * spread, y, z, parent);
    e.castShadow = false;
    if (pupil) {
      const p = kit.mesh(geo('pupil' + r, () => new THREE.SphereGeometry(r * 0.55, 10, 6)), black, 0, 0, r * 0.62, e);
      p.castShadow = false;
    }
  }
}

function addGun(kit, parent, x, y, z) {
  const metal = kit.mat('#2a2f38', { roughness: 0.35, metalness: 0.7 });
  const gun = new THREE.Group();
  gun.position.set(x, y, z);
  kit.mesh(geo('gunBody', () => new THREE.BoxGeometry(0.1, 0.12, 0.32)), metal, 0, 0, 0.1, gun);
  kit.mesh(geo('gunBarrel', () => new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8).rotateX(Math.PI / 2)), metal, 0, 0.02, 0.33, gun);
  const tip = new THREE.Object3D();
  tip.position.set(0, 0.02, 0.46);
  gun.add(tip);
  parent.add(gun);
  return { gun, tip };
}

function addHat(kit, parent, hat, y) {
  if (!hat || hat === 'none') return;
  const g = new THREE.Group();
  g.position.y = y;
  if (hat === 'cone') {
    const m = kit.mat('#ff5fa2', { roughness: 0.5 });
    const c = kit.mesh(geo('hatCone', () => new THREE.ConeGeometry(0.17, 0.46, 18)), m, 0, 0.21, 0, g);
    c.rotation.z = 0.12;
    const band = kit.mat('#ffe066');
    kit.mesh(geo('hatBand', () => new THREE.TorusGeometry(0.15, 0.03, 6, 18).rotateX(Math.PI / 2)), band, 0, 0.04, 0, g);
    kit.mesh(geo('hatPom', () => new THREE.SphereGeometry(0.06, 10, 8)), band, -0.03, 0.45, 0, g);
  } else if (hat === 'crown') {
    const gold = kit.mat('#f2c230', { roughness: 0.25, metalness: 0.85, emissive: '#5a3c00', emissiveIntensity: 0.4 });
    kit.mesh(geo('crownBase', () => new THREE.CylinderGeometry(0.2, 0.18, 0.13, 16, 1, true)), gold, 0, 0.06, 0, g).material.side = THREE.DoubleSide;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      kit.mesh(geo('crownSpike', () => new THREE.ConeGeometry(0.045, 0.14, 6)), gold, Math.sin(a) * 0.18, 0.19, Math.cos(a) * 0.18, g);
    }
    const gem = kit.mat('#ff3b6b', { roughness: 0.1, emissive: '#ff1a4a', emissiveIntensity: 0.6 });
    kit.mesh(geo('crownGem', () => new THREE.OctahedronGeometry(0.05)), gem, 0, 0.07, 0.19, g);
  } else if (hat === 'horns') {
    const ivory = kit.mat('#f1e6cf', { roughness: 0.4 });
    for (const s of [-1, 1]) {
      const h = kit.mesh(geo('horn', () => new THREE.ConeGeometry(0.07, 0.34, 10)), ivory, s * 0.15, 0.08, 0, g);
      h.rotation.z = -s * 0.65;
      const tip = kit.mesh(geo('hornTip', () => new THREE.ConeGeometry(0.035, 0.14, 8)), ivory, 0, 0.2, 0, h);
      tip.rotation.z = s * 0.5;
    }
  }
  parent.add(g);
}

// ---------------- jogadores ----------------
export function buildCharacter(appearance = {}) {
  const shape = appearance.shape || 'humanoid';
  const color = appearance.color || '#4aa3ff';
  const kit = new Kit();
  const root = new THREE.Group();
  const body = new THREE.Group(); // parte que balança/pula
  root.add(body);
  const parts = { legs: [], arms: [] };
  let headY = 1.5;
  let gunRef;

  if (shape === 'robot') {
    const main = kit.mat(color, { roughness: 0.35, metalness: 0.55 });
    const metal = kit.mat('#7b8594', { roughness: 0.3, metalness: 0.8 });
    const dark = kit.mat('#2a2f38', { roughness: 0.4, metalness: 0.6 });
    for (const s of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(s * 0.15, 0.5, 0); body.add(hip);
      kit.mesh(geo('robLeg', () => new THREE.BoxGeometry(0.16, 0.48, 0.18)), metal, 0, -0.24, 0, hip);
      kit.mesh(geo('robFoot', () => new THREE.BoxGeometry(0.2, 0.08, 0.28)), dark, 0, -0.46, 0.04, hip);
      parts.legs.push(hip);
    }
    kit.mesh(geo('robTorso', () => new THREE.BoxGeometry(0.62, 0.55, 0.42)), main, 0, 0.82, 0, body);
    kit.mesh(geo('robChest', () => new THREE.BoxGeometry(0.3, 0.18, 0.04)), dark, 0, 0.88, 0.22, body);
    const head = new THREE.Group(); head.position.y = 1.28; body.add(head);
    kit.mesh(geo('robHead', () => new THREE.BoxGeometry(0.44, 0.36, 0.4)), metal, 0, 0, 0, head);
    const visor = kit.mat('#39f0c8', { emissive: '#39f0c8', emissiveIntensity: 1.6, roughness: 0.2 });
    kit.mesh(geo('robVisor', () => new THREE.BoxGeometry(0.36, 0.1, 0.03)), visor, 0, 0.03, 0.205, head).castShadow = false;
    kit.mesh(geo('robAnt', () => new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6)), dark, 0.12, 0.29, 0, head);
    const bulb = kit.mat('#ff4d6d', { emissive: '#ff4d6d', emissiveIntensity: 1.5 });
    kit.mesh(geo('robBulb', () => new THREE.SphereGeometry(0.045, 8, 6)), bulb, 0.12, 0.41, 0, head);
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.4, 1.0, 0); body.add(sh);
      kit.mesh(geo('robArm', () => new THREE.BoxGeometry(0.14, 0.45, 0.14)), metal, 0, -0.2, 0, sh);
      parts.arms.push(sh);
    }
    gunRef = addGun(kit, parts.arms[1], 0, -0.4, 0.08);
    headY = 1.46;
    addHat(kit, head, appearance.hat, 0.18);
  } else if (shape === 'blob') {
    const main = kit.mat(color, { roughness: 0.25, metalness: 0.0 });
    const blob = kit.mesh(geo('blob', () => new THREE.SphereGeometry(0.5, 28, 20)), main, 0, 0.45, 0, body);
    blob.scale.set(1, 0.88, 1);
    parts.blob = blob;
    const belly = kit.mat(shade(color, 1.35), { roughness: 0.3 });
    const b = kit.mesh(geo('belly', () => new THREE.SphereGeometry(0.3, 18, 12)), belly, 0, 0.33, 0.27, body);
    b.scale.set(1, 0.8, 0.4);
    addEyes(kit, body, 0.62, 0.36, 0.15, 0.1);
    gunRef = addGun(kit, body, 0.42, 0.4, 0.1);
    headY = 0.92;
    addHat(kit, body, appearance.hat, 0.86);
  } else { // humanoid
    const main = kit.mat(color, { roughness: 0.6 });
    const pants = kit.mat(shade(color, 0.45), { roughness: 0.8 });
    const skin = kit.mat('#f0c9a4', { roughness: 0.6 });
    const shoe = kit.mat('#2a2522', { roughness: 0.8 });
    for (const s of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(s * 0.12, 0.52, 0); body.add(hip);
      kit.mesh(geo('humLeg', () => new THREE.CapsuleGeometry(0.085, 0.32, 4, 8)), pants, 0, -0.24, 0, hip);
      kit.mesh(geo('humShoe', () => new THREE.BoxGeometry(0.14, 0.08, 0.24)), shoe, 0, -0.48, 0.04, hip);
      parts.legs.push(hip);
    }
    kit.mesh(geo('humTorso', () => new THREE.CapsuleGeometry(0.24, 0.3, 6, 14)), main, 0, 0.86, 0, body).scale.set(1, 1, 0.78);
    kit.mesh(geo('humBelt', () => new THREE.CylinderGeometry(0.235, 0.235, 0.06, 14)), pants, 0, 0.62, 0, body).scale.set(1, 1, 0.78);
    const head = new THREE.Group(); head.position.y = 1.36; body.add(head);
    kit.mesh(geo('humHead', () => new THREE.SphereGeometry(0.21, 20, 16)), skin, 0, 0, 0, head);
    const hair = kit.mat(shade(color, 0.3), { roughness: 0.9 });
    const hr = kit.mesh(geo('humHair', () => new THREE.SphereGeometry(0.22, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), hair, 0, 0.02, -0.02, head);
    hr.rotation.x = -0.25;
    addEyes(kit, head, 0.02, 0.17, 0.075, 0.045);
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.32, 1.06, 0); body.add(sh);
      kit.mesh(geo('humArm', () => new THREE.CapsuleGeometry(0.07, 0.3, 4, 8)), main, 0, -0.2, 0, sh);
      kit.mesh(geo('humHand', () => new THREE.SphereGeometry(0.07, 8, 6)), skin, 0, -0.42, 0, sh);
      parts.arms.push(sh);
    }
    parts.arms[1].rotation.x = -1.2; // braço da arma apontando para frente
    gunRef = addGun(kit, parts.arms[1], 0, -0.42, 0.02);
    gunRef.gun.rotation.x = 1.2;
    headY = 1.6;
    addHat(kit, head, appearance.hat, 0.17);
  }

  if (shape !== 'humanoid' && parts.arms[1]) {
    parts.arms[1].rotation.x = -1.3;
    gunRef.gun.rotation.x = 1.3;
  }

  const scale = THREE.MathUtils.clamp(appearance.scale || 1, 0.6, 1.6);
  root.scale.setScalar(scale);
  return { root, body, parts, mats: kit.mats, gunTip: gunRef?.tip, headY: headY * scale + 0.35, kind: shape };
}

// ---------------- NPCs ----------------
export function buildNpc(def = {}) {
  const kind = def.kind || 'humanoid';
  const color = def.color || '#c0c0c0';
  if (kind === 'humanoid') {
    const c = buildCharacter({ shape: 'humanoid', color, hat: def.hostile ? 'horns' : 'none', scale: 1 });
    c.kind = 'humanoid';
    return c;
  }
  const kit = new Kit();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const parts = { legs: [], arms: [] };
  let headY = 1.2;
  let gunTip;

  if (kind === 'slime') {
    const m = kit.mat(color, { roughness: 0.15, transparent: true, opacity: 0.82 });
    const s = kit.mesh(geo('slime', () => new THREE.SphereGeometry(0.5, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.62)), m, 0, 0, 0, body);
    s.scale.set(1, 1.1, 1);
    const core = kit.mat(shade(color, 0.6), { roughness: 0.4 });
    kit.mesh(geo('slimeCore', () => new THREE.SphereGeometry(0.16, 12, 10)), core, 0.05, 0.22, -0.05, body).castShadow = false;
    addEyes(kit, body, 0.36, 0.34, 0.13, 0.08);
    parts.blob = s;
    headY = 0.95;
    gunTip = new THREE.Object3D(); gunTip.position.set(0, 0.3, 0.5); body.add(gunTip);
  } else if (kind === 'turret') {
    const dark = kit.mat('#2f353f', { roughness: 0.4, metalness: 0.7 });
    const main = kit.mat(color, { roughness: 0.35, metalness: 0.5 });
    kit.mesh(geo('turBase', () => new THREE.CylinderGeometry(0.45, 0.55, 0.35, 16)), dark, 0, 0.175, 0, root);
    kit.mesh(geo('turNeck', () => new THREE.CylinderGeometry(0.16, 0.2, 0.4, 10)), dark, 0, 0.5, 0, root);
    const head = new THREE.Group(); head.position.y = 0.85; body.add(head);
    kit.mesh(geo('turHead', () => new THREE.BoxGeometry(0.55, 0.35, 0.55)), main, 0, 0, 0, head);
    for (const s of [-1, 1]) kit.mesh(geo('turBarrel', () => new THREE.CylinderGeometry(0.05, 0.06, 0.55, 10).rotateX(Math.PI / 2)), dark, s * 0.12, 0, 0.45, head);
    const eye = kit.mat('#ff3b3b', { emissive: '#ff2020', emissiveIntensity: 2.2 });
    kit.mesh(geo('turEye', () => new THREE.SphereGeometry(0.07, 10, 8)), eye, 0, 0.1, 0.28, head).castShadow = false;
    gunTip = new THREE.Object3D(); gunTip.position.set(0, 0, 0.75); head.add(gunTip);
    parts.turretHead = head;
    headY = 1.4;
  } else { // animal (quadrúpede)
    const fur = kit.mat(color, { roughness: 0.9 });
    const darker = kit.mat(shade(color, 0.6), { roughness: 0.9 });
    kit.mesh(geo('aniBody', () => new THREE.BoxGeometry(0.46, 0.4, 0.82)), fur, 0, 0.55, 0, body);
    const head = new THREE.Group(); head.position.set(0, 0.82, 0.48); body.add(head);
    kit.mesh(geo('aniHead', () => new THREE.BoxGeometry(0.36, 0.34, 0.34)), fur, 0, 0, 0, head);
    kit.mesh(geo('aniSnout', () => new THREE.BoxGeometry(0.2, 0.14, 0.14)), darker, 0, -0.06, 0.22, head);
    for (const s of [-1, 1]) {
      kit.mesh(geo('aniEar', () => new THREE.ConeGeometry(0.07, 0.16, 6)), darker, s * 0.12, 0.23, -0.04, head);
    }
    addEyes(kit, head, 0.06, 0.17, 0.1, 0.045);
    for (const [x, z] of [[-0.15, 0.3], [0.15, 0.3], [-0.15, -0.3], [0.15, -0.3]]) {
      const hip = new THREE.Group(); hip.position.set(x, 0.38, z); body.add(hip);
      kit.mesh(geo('aniLeg', () => new THREE.BoxGeometry(0.12, 0.38, 0.12)), darker, 0, -0.19, 0, hip);
      parts.legs.push(hip);
    }
    const tail = kit.mesh(geo('aniTail', () => new THREE.CylinderGeometry(0.03, 0.05, 0.3, 6)), darker, 0, 0.66, -0.48, body);
    tail.rotation.x = -0.8;
    parts.tail = tail;
    gunTip = new THREE.Object3D(); gunTip.position.set(0, 0.8, 0.8); body.add(gunTip);
    headY = 1.25;
  }
  return { root, body, parts, mats: kit.mats, gunTip, headY, kind };
}

export function disposeModel(model) {
  for (const m of model.mats) m.dispose();
}
