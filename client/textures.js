// Procedural canvas textures: one per construction material, doors, and ground types.
import * as THREE from 'three';
import { mulberry } from './util.js';

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function noise(g, w, h, spread, rnd) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * spread;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

function shadeHex(hex, f) {
  const c = new THREE.Color(hex);
  if (f >= 1) c.lerp(new THREE.Color(1, 1, 1), f - 1); else c.multiplyScalar(f);
  return '#' + c.getHexString();
}

export function toTexture(c, { repeat = 1, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  return t;
}

// ---------- materials (world-scale: one texture tile spans MATERIAL_TILE units) ----------
const MAKERS = {
  // raw wood: horizontal round logs with bark and dark gaps
  wood(g, s, rnd) {
    const rows = 4, rh = s / rows;
    g.fillStyle = '#3a2414'; g.fillRect(0, 0, s, s);
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const base = shadeHex('#8a5a33', 0.85 + rnd() * 0.3);
      const grd = g.createLinearGradient(0, y, 0, y + rh);
      grd.addColorStop(0, shadeHex(base, 0.55)); grd.addColorStop(0.3, shadeHex(base, 1.12));
      grd.addColorStop(0.65, base); grd.addColorStop(1, shadeHex(base, 0.45));
      g.fillStyle = grd;
      g.beginPath(); g.roundRect(-4, y + 2, s + 8, rh - 4, rh / 2); g.fill();
      for (let i = 0; i < 60; i++) {   // bark streaks
        g.strokeStyle = `rgba(30,18,8,${0.15 + rnd() * 0.25})`; g.lineWidth = 1 + rnd() * 1.5;
        const x = rnd() * s, yy = y + 6 + rnd() * (rh - 12);
        g.beginPath(); g.moveTo(x, yy); g.lineTo(x + 8 + rnd() * 26, yy + (rnd() - 0.5) * 3); g.stroke();
      }
      // a knot or two
      for (let k = 0; k < 2; k++) {
        g.fillStyle = 'rgba(40,22,10,.55)';
        g.beginPath(); g.ellipse(rnd() * s, y + rh / 2, 5 + rnd() * 4, 3 + rnd() * 2, 0, 0, 7); g.fill();
      }
    }
  },
  // sawn planks: straight light boards, seams, staggered butt joints, nails
  plank(g, s, rnd) {
    const rows = 8, rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      g.fillStyle = shadeHex('#c59a5b', 0.85 + rnd() * 0.25);
      g.fillRect(0, y, s, rh);
      for (let i = 0; i < 14; i++) {   // grain
        g.strokeStyle = `rgba(110,70,30,${0.12 + rnd() * 0.18})`; g.lineWidth = 1;
        const yy = y + 2 + rnd() * (rh - 4);
        g.beginPath(); g.moveTo(0, yy);
        for (let x = 0; x <= s; x += 32) g.lineTo(x, yy + Math.sin(x * 0.05 + r) * 1.2);
        g.stroke();
      }
      g.fillStyle = 'rgba(60,35,15,.75)'; g.fillRect(0, y, s, 2);                 // seam
      const jx = (r % 2 ? 0.25 : 0.75) * s + (rnd() - 0.5) * 30;
      g.fillRect(jx, y, 2, rh);                                                    // butt joint
      // nails: small, faint, one above the other near the board edges on each side of the joint
      // (a side-by-side pair at mid-height read as cabinet handles on big roofs)
      g.fillStyle = 'rgba(55,50,48,.45)';
      for (const nx of [jx - 5, jx + 7]) for (const f of [0.28, 0.72]) { g.beginPath(); g.arc(nx, y + rh * f, 1, 0, 7); g.fill(); }
    }
  },
  // stone: irregular ashlar courses with dark mortar
  stone(g, s, rnd) {
    g.fillStyle = '#4c4f55'; g.fillRect(0, 0, s, s);
    let y = 0;
    while (y < s) {
      const h = Math.min(s - y, 40 + rnd() * 26);
      let x = -rnd() * 40;
      while (x < s) {
        const w = 44 + rnd() * 52;
        const c = shadeHex('#8d9199', 0.8 + rnd() * 0.35);
        g.fillStyle = c;
        g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 6, y + 5, w - 14, 3);     // top light
        g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x + 6, y + h - 8, w - 12, 3);        // bottom shade
        x += w;
      }
      y += h;
    }
  },
  // brick: running bond, light mortar
  brick(g, s, rnd) {
    g.fillStyle = '#b3a795'; g.fillRect(0, 0, s, s);
    const rows = 8, rh = s / rows, bw = s / 4;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let i = -1; i < 5; i++) {
        const x = i * bw + off;
        g.fillStyle = shadeHex('#a8472f', 0.75 + rnd() * 0.3);
        g.fillRect(x + 2, r * rh + 2, bw - 4, rh - 4);
        g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x + 2, r * rh + rh - 5, bw - 4, 3);
      }
    }
  },
  // glass: pale cyan panes with a thin frame and glints
  glass(g, s, rnd) {
    g.fillStyle = '#cfeefa'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 6;
    for (let i = 0; i < 3; i++) {
      const x = rnd() * s;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x - s * 0.5, s); g.stroke();
    }
    g.strokeStyle = '#7f9aa6'; g.lineWidth = 6;
    g.strokeRect(0, 0, s, s);
    g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke();
  },
  // fiber: thatch, dense straw strokes running down
  fiber(g, s, rnd) {
    g.fillStyle = '#9c8f42'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1600; i++) {
      const x = rnd() * s, y = rnd() * s, len = 10 + rnd() * 26;
      g.strokeStyle = shadeHex('#d2c46a', 0.6 + rnd() * 0.6); g.lineWidth = 1 + rnd() * 1.4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 4, y + len); g.stroke();
    }
    for (let r = 0; r < 4; r++) { g.fillStyle = 'rgba(60,50,10,.25)'; g.fillRect(0, r * s / 4, s, 3); }
  },
  // clay: smooth adobe with cracks
  clay(g, s, rnd) {
    g.fillStyle = '#b97a5c'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '90,50,30' : '230,180,140'},${0.05 + rnd() * 0.08})`;
      g.beginPath(); g.arc(rnd() * s, rnd() * s, 8 + rnd() * 30, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(70,35,20,.45)'; g.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) {
      let x = rnd() * s, y = rnd() * s;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 30; g.lineTo(x, y); }
      g.stroke();
    }
  },
  // iron: riveted plates, brushed
  iron(g, s, rnd) {
    const n = 2, ps = s / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = shadeHex('#7d8793', 0.85 + rnd() * 0.25);
      g.fillRect(i * ps, j * ps, ps, ps);
      for (let k = 0; k < 40; k++) {
        g.fillStyle = `rgba(255,255,255,${rnd() * 0.06})`;
        g.fillRect(i * ps, j * ps + rnd() * ps, ps, 1);
      }
      g.strokeStyle = 'rgba(20,24,30,.8)'; g.lineWidth = 3; g.strokeRect(i * ps + 1.5, j * ps + 1.5, ps - 3, ps - 3);
      g.fillStyle = '#3a4048';
      for (const [rx, ry] of [[10, 10], [ps - 10, 10], [10, ps - 10], [ps - 10, ps - 10], [ps / 2, 10], [ps / 2, ps - 10]]) {
        g.beginPath(); g.arc(i * ps + rx, j * ps + ry, 3.4, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(i * ps + rx - 1, j * ps + ry - 1, 1.2, 0, 7); g.fill();
        g.fillStyle = '#3a4048';
      }
    }
  },
  gold(g, s, rnd) {
    g.fillStyle = '#e8b62a'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 30; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '255,240,170' : '150,100,10'},${0.1 + rnd() * 0.15})`;
      g.beginPath(); g.arc(rnd() * s, rnd() * s, 6 + rnd() * 24, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(120,80,10,.5)'; g.lineWidth = 2; g.strokeRect(1, 1, s - 2, s - 2);
  },
  crystal(g, s, rnd) {
    g.fillStyle = '#7df0e0'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = `rgba(255,255,255,${0.2 + rnd() * 0.4})`; g.lineWidth = 1 + rnd() * 2;
      g.beginPath(); g.moveTo(rnd() * s, rnd() * s); g.lineTo(rnd() * s, rnd() * s); g.stroke();
    }
  },
};

// world units covered by one texture tile
export const MATERIAL_TILE = { wood: 1.4, plank: 1.8, stone: 2, brick: 1.1, glass: 1.2, fiber: 1.5, clay: 2, iron: 2, gold: 1.2, crystal: 1.2 };

const cache = new Map();
export function materialTexture(id) {
  if (cache.has(id)) return cache.get(id);
  const make = MAKERS[id] || MAKERS.stone;
  const s = 256;
  const [c, g] = canvas(s);
  const rnd = mulberry(id.length * 977 + id.charCodeAt(0));
  make(g, s, rnd);
  noise(g, s, s, id === 'glass' || id === 'crystal' ? 6 : 16, rnd);
  const t = toTexture(c);
  cache.set(id, t);
  return t;
}

// Door: light, greyscale-ish so the material colour tints it. UVs 0..1 per face.
export function doorTexture() {
  if (cache.has('door')) return cache.get('door');
  const [c, g] = canvas(128, 256);
  g.fillStyle = '#5a4a3a'; g.fillRect(0, 0, 128, 256);            // frame
  const n = 5, bw = (128 - 16) / n;
  const rnd = mulberry(77);
  for (let i = 0; i < n; i++) {
    g.fillStyle = shadeHex('#e6dccd', 0.85 + rnd() * 0.15);
    g.fillRect(8 + i * bw + 1, 8, bw - 2, 248);
    g.fillStyle = 'rgba(0,0,0,.08)';
    for (let k = 0; k < 8; k++) g.fillRect(8 + i * bw + 2 + rnd() * (bw - 6), 8, 1, 248);
  }
  g.fillStyle = '#3b3f46';                                          // iron bands
  for (const y of [40, 200]) { g.fillRect(8, y, 112, 12); for (let x = 16; x < 120; x += 20) { g.fillStyle = '#9aa1aa'; g.beginPath(); g.arc(x, y + 6, 2.2, 0, 7); g.fill(); g.fillStyle = '#3b3f46'; } }
  g.fillStyle = '#2b2f35'; g.beginPath(); g.arc(98, 128, 7, 0, 7); g.fill();          // ring handle
  g.strokeStyle = '#c9a54a'; g.lineWidth = 3; g.beginPath(); g.arc(98, 136, 7, 0, 7); g.stroke();
  noise(g, 128, 256, 10, rnd);
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  cache.set('door', t);
  return t;
}

// ---------- ground ----------
export function groundTexture(kind) {
  const key = 'ground:' + kind;
  if (cache.has(key)) return cache.get(key);
  const s = 256;
  const [c, g] = canvas(s);
  const rnd = mulberry(kind.length * 31 + 7);
  if (kind === 'land') {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 14; i++) {   // soft mottling
      g.fillStyle = `rgba(${rnd() < 0.5 ? '60,90,30' : '255,255,220'},${0.04 + rnd() * 0.05})`;
      g.beginPath(); g.ellipse(rnd() * s, rnd() * s, 20 + rnd() * 40, 14 + rnd() * 30, rnd() * 3, 0, 7); g.fill();
    }
    for (let i = 0; i < 2200; i++) {
      g.fillStyle = `rgba(${rnd() < 0.55 ? '30,70,15' : '250,255,200'},${0.08 + rnd() * 0.12})`;
      g.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 1.5, 3 + rnd() * 5);
    }
    noise(g, s, s, 18, rnd);
  } else if (kind === 'wild') {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 10; i++) {   // dirt patches
      g.fillStyle = `rgba(150,120,70,${0.07 + rnd() * 0.08})`;
      g.beginPath(); g.ellipse(rnd() * s, rnd() * s, 12 + rnd() * 26, 8 + rnd() * 16, rnd() * 3, 0, 7); g.fill();
    }
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgba(${rnd() < 0.6 ? '30,55,15' : '220,230,160'},${0.05 + rnd() * 0.1})`;
      g.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 2, 2 + rnd() * 6);
    }
    for (let i = 0; i < 70; i++) {   // pebbles
      g.fillStyle = `rgba(${rnd() < 0.5 ? '200,200,190' : '70,65,60'},.5)`;
      g.beginPath(); g.arc(rnd() * s, rnd() * s, 1 + rnd() * 2, 0, 7); g.fill();
    }
    noise(g, s, s, 26, rnd);
  } else if (kind === 'crater') {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '60,50,45' : '200,190,170'},${0.1 + rnd() * 0.15})`;
      g.beginPath(); g.ellipse(rnd() * s, rnd() * s, 6 + rnd() * 26, 5 + rnd() * 16, rnd() * 3, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(40,30,25,.35)';
    for (let i = 0; i < 18; i++) {
      let x = rnd() * s, y = rnd() * s;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += (rnd() - 0.5) * 40; y += (rnd() - 0.5) * 40; g.lineTo(x, y); }
      g.stroke();
    }
    noise(g, s, s, 30, rnd);
  } else if (kind === 'dirt') {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 200; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '80,60,40' : '255,240,210'},${0.06 + rnd() * 0.1})`;
      g.beginPath(); g.arc(rnd() * s, rnd() * s, 1 + rnd() * 5, 0, 7); g.fill();
    }
    noise(g, s, s, 20, rnd);
  }
  const t = toTexture(c);
  cache.set(key, t);
  return t;
}

export function glowTexture() {
  if (cache.has('glow')) return cache.get('glow');
  const [c, g] = canvas(64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set('glow', t);
  return t;
}

// Soft round contact shadow (blob) for units and nodes.
export function blobTexture() {
  if (cache.has('blob')) return cache.get('blob');
  const [c, g] = canvas(64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0.25)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  cache.set('blob', t);
  return t;
}
