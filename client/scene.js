// Cena: renderer, luzes, chão, ruas, terrenos (blocos instanciados, gatilhos, placas) e câmera.
import * as THREE from 'three';

export const PALETTE = {
  sky: 0xa9cde8,
  fog: 0xb4d2ea,
  road: '#4a505b',
  roadLine: '#e8d9a0',
  curb: '#cfc8b8',
  plotOwned: '#79b35f',
  plotFree: '#94a283',
  outside: '#3d5a3a',
};

const GLOW_KINDS = new Set(['lava', 'neon']);
const CLEAR_KINDS = new Set(['water', 'glass']);
const LIQUID_KINDS = new Set(['water', 'lava']);
const LIQUID_H = 0.2;    // altura da laje de água/lava em y=0
const LIQUID_Y = 0.04;   // centro da laje (topo em 0.14: um pouco acima do piso, base rebaixada)

export function plotOrigin(config, index) {
  const col = index % config.GRID;
  const row = Math.floor(index / config.GRID);
  return {
    x: config.ROAD + col * (config.PLOT_SIZE + config.ROAD),
    z: config.ROAD + row * (config.PLOT_SIZE + config.ROAD),
  };
}

export function plotAt(config, x, z) {
  const step = config.PLOT_SIZE + config.ROAD;
  const col = Math.floor((x - config.ROAD) / step);
  const row = Math.floor((z - config.ROAD) / step);
  if (col < 0 || row < 0 || col >= config.GRID || row >= config.GRID) return -1;
  const lx = x - (config.ROAD + col * step);
  const lz = z - (config.ROAD + row * step);
  if (lx < 0 || lz < 0 || lx >= config.PLOT_SIZE || lz >= config.PLOT_SIZE) return -1;
  return row * config.GRID + col;
}

export function blockColor(config, kind) {
  return config.BLOCK_TYPES?.[kind] || (/^#[0-9a-f]{6}$/i.test(kind) ? kind : '#ff00ff');
}

// ---------- texturas procedurais ----------
function noiseCanvas(size, base, spread, extra) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * spread;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  extra?.(g, size);
  return c;
}

function makeTexture(canvas, repeat = 1) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

// Textura branca com borda escurecida: dá o aspecto de "bloco" multiplicando a cor da instância.
function blockTexture() {
  const s = 64;
  const c = noiseCanvas(s, '#f2f2f2', 18, (g) => {
    const grad = (x0, y0, x1, y1) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(0,0,0,0.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); return gr; };
    g.fillStyle = grad(0, 0, 7, 0); g.fillRect(0, 0, 7, s);
    g.fillStyle = grad(s, 0, s - 7, 0); g.fillRect(s - 7, 0, 7, s);
    g.fillStyle = grad(0, 0, 0, 7); g.fillRect(0, 0, s, 7);
    g.fillStyle = grad(0, s, 0, s - 7); g.fillRect(0, s - 7, s, 7);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; g.strokeRect(1, 1, s - 2, s - 2);
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1; g.strokeRect(3.5, 3.5, s - 7, s - 7);
  });
  const t = makeTexture(c);
  t.anisotropy = 4;
  return t;
}

function grassTexture() {
  return makeTexture(noiseCanvas(128, '#ffffff', 26, (g, s) => {
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '30,60,20' : '255,255,220'},${0.05 + Math.random() * 0.08})`;
      g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 2 + Math.random() * 4);
    }
  }), 6);
}

function asphaltTexture() {
  return makeTexture(noiseCanvas(128, '#ffffff', 34, (g, s) => {
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.08})`;
      g.beginPath(); g.arc(Math.random() * s, Math.random() * s, Math.random() * 2.2, 0, Math.PI * 2); g.fill();
    }
  }), 20);
}

// ---------- classe principal ----------
export class World3D {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(PALETTE.sky);
    this.scene.fog = new THREE.Fog(PALETTE.fog, 70, 170);

    this.camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 400);
    this.camTarget = new THREE.Vector3(78, 0, 78);
    this.camPos = new THREE.Vector3();
    this.zoom = 42; // distância da câmera
    this.zoomTarget = 42;
    this.elev = THREE.MathUtils.degToRad(60);
    this.shake = 0;

    this._setupLights();

    this.blockGeo = new THREE.BoxGeometry(1, 1, 1);
    const map = blockTexture();
    this.matSolid = new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0.0 });
    this.matGlow = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    this.matClear = new THREE.MeshStandardMaterial({ map, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false });
    // Corte "raio-x": quando o jogador está sob um teto ou atrás de paredes altas, some com os
    // blocos acima da cabeça num círculo ao redor dele (só na renderização; sombras continuam).
    this.cutU = { uCutCenter: { value: new THREE.Vector2() }, uCutR: { value: 0 }, uCutY: { value: 1.15 }, uCutSlope: { value: 0.577 } };
    for (const m of [this.matSolid, this.matGlow, this.matClear]) this._addCutaway(m);
    // água/lava no chão (y=0) são piso que se atravessa: laje fina e rebaixada, superfície viva
    this.matWaterSurf = new THREE.MeshStandardMaterial({ map, roughness: 0.05, metalness: 0.2, transparent: true,
      opacity: 0.8, depthWrite: false, emissive: '#1d5f9e', emissiveIntensity: 0.35 });
    this.matLavaSurf = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    this.cutTarget = 0;

    this.plots = new Map(); // id -> { group, meshes, triggerGroup, sign, ... }
    this.triggerMats = [];
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.9);

    window.addEventListener('resize', () => this.resize());
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xdcecff, 0x5a4a3a, 1.1);
    this.scene.add(hemi);
    const amb = new THREE.AmbientLight(0xffffff, 0.25);
    this.scene.add(amb);

    const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 4;
    const s = 42;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 160 });
    this.sunOffset = new THREE.Vector3(-30, 60, 22);
    this.sun = sun;
    this.scene.add(sun, sun.target);
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  // Monta o mundo estático (chão, ruas, terrenos) a partir do welcome.
  init(world) {
    this.config = world.config;
    this.worldSize = world.worldSize;
    if (this.staticGroup) {
      this.scene.remove(this.staticGroup);
      this.staticGroup.traverse((o) => { o.geometry?.dispose?.(); });
    }
    for (const p of this.plots.values()) this._disposePlot(p);
    this.plots.clear();

    this.staticGroup = new THREE.Group();
    this.scene.add(this.staticGroup);
    this._buildGround();
    for (const plot of world.plots) this.updatePlot(plot);
  }

  _buildGround() {
    const W = this.worldSize, C = this.config;
    const g = this.staticGroup;

    // gramado além das bordas
    const outside = new THREE.Mesh(new THREE.PlaneGeometry(W * 4, W * 4),
      new THREE.MeshStandardMaterial({ color: PALETTE.outside, map: grassTexture(), roughness: 1 }));
    outside.material.map.repeat.set(60, 60);
    outside.rotation.x = -Math.PI / 2;
    outside.position.set(W / 2, -0.06, W / 2);
    outside.receiveShadow = true;
    g.add(outside);

    // asfalto (área pública)
    const road = new THREE.Mesh(new THREE.PlaneGeometry(W, W),
      new THREE.MeshStandardMaterial({ color: PALETTE.road, map: asphaltTexture(), roughness: 0.95 }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(W / 2, -0.02, W / 2);
    road.receiveShadow = true;
    g.add(road);

    // faixas tracejadas no meio das ruas
    const dashGeo = new THREE.PlaneGeometry(1.4, 0.16);
    const dashMat = new THREE.MeshStandardMaterial({ color: PALETTE.roadLine, roughness: 0.7 });
    const dashes = [];
    for (let i = 0; i <= C.GRID; i++) {
      const c = i * (C.PLOT_SIZE + C.ROAD) + C.ROAD / 2;
      for (let t = 1.5; t < W - 1; t += 3) {
        dashes.push([t, c, 0]);
        dashes.push([c, t, Math.PI / 2]);
      }
    }
    const dashMesh = new THREE.InstancedMesh(dashGeo, dashMat, dashes.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    dashes.forEach(([x, z, r], i) => {
      e.set(-Math.PI / 2, 0, r);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(x, 0.0, z), q, new THREE.Vector3(1, 1, 1));
      dashMesh.setMatrixAt(i, m);
    });
    dashMesh.receiveShadow = true;
    g.add(dashMesh);

    // muro baixo na borda do mundo
    const wallMat = new THREE.MeshStandardMaterial({ color: '#7d756a', roughness: 0.9 });
    const wallH = 1.2;
    const walls = [
      [W / 2, -0.25, W + 0.5, 0.5], [W / 2, W + 0.25, W + 0.5, 0.5],
      [-0.25, W / 2, 0.5, W + 0.5], [W + 0.25, W / 2, 0.5, W + 0.5],
    ];
    for (const [x, z, w, d] of walls) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
      wall.position.set(x, wallH / 2, z);
      wall.castShadow = wall.receiveShadow = true;
      g.add(wall);
    }

    // postes de luz nos cruzamentos
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 3.2, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#2b3038', roughness: 0.5, metalness: 0.6 });
    const bulbGeo = new THREE.SphereGeometry(0.26, 12, 8);
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffe8a8', toneMapped: false });
    const n = (C.GRID + 1) ** 2;
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, n);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, n);
    let k = 0;
    for (let i = 0; i <= C.GRID; i++) for (let j = 0; j <= C.GRID; j++) {
      const x = i * (C.PLOT_SIZE + C.ROAD) + 0.7, z = j * (C.PLOT_SIZE + C.ROAD) + 0.7;
      m.makeTranslation(x, 1.6, z); poles.setMatrixAt(k, m);
      m.makeTranslation(x, 3.3, z); bulbs.setMatrixAt(k, m);
      k++;
    }
    poles.castShadow = true;
    g.add(poles, bulbs);

    this.grassTex = grassTexture();
    this.grassTex.repeat.set(3, 3);
  }

  _disposePlot(p) {
    this.scene.remove(p.group);
    for (const mesh of p.blockMeshes) mesh.dispose();
    const geos = new Set();
    p.group.traverse((o) => {
      if (!o.isInstancedMesh && o.geometry && o.geometry !== this.blockGeo) geos.add(o.geometry);
    });
    for (const geo of geos) geo.dispose();
    for (const m of p.ownMats) m.dispose();
    for (const t of p.ownTex) t.dispose();
  }

  // Reconstrói um terreno inteiro (só quando ele muda).
  updatePlot(plot) {
    const old = this.plots.get(plot.id);
    if (old) this._disposePlot(old);
    const C = this.config;
    const o = plotOrigin(C, plot.id);
    const S = C.PLOT_SIZE;
    const group = new THREE.Group();
    group.position.set(o.x, 0, o.z);
    const entry = { plot, group, blockMeshes: [], origin: o, triggers: [], ownMats: [], ownTex: [] };
    const own = (m) => { entry.ownMats.push(m); return m; };
    const mine = plot.id === this.myPlotId;

    // piso do terreno
    const floorMat = own(new THREE.MeshStandardMaterial({
      color: plot.ownerId ? PALETTE.plotOwned : PALETTE.plotFree, map: this.grassTex, roughness: 1,
    }));
    const floor = new THREE.Mesh(new THREE.BoxGeometry(S, 0.1, S), floorMat);
    floor.position.set(S / 2, -0.04, S / 2);
    floor.receiveShadow = true;
    group.add(floor);
    entry.floorMat = floorMat;

    // meio-fio
    const curbColor = mine ? '#39f0c8' : PALETTE.curb;
    const curbMat = own(new THREE.MeshStandardMaterial({ color: curbColor, roughness: 0.8,
      emissive: mine ? '#1a8f78' : '#000000', emissiveIntensity: mine ? 0.6 : 0 }));
    const curbGeoH = new THREE.BoxGeometry(S + 0.5, 0.18, 0.25);
    const curbGeoV = new THREE.BoxGeometry(0.25, 0.18, S + 0.5);
    for (const [geo, x, z] of [[curbGeoH, S / 2, -0.125], [curbGeoH, S / 2, S + 0.125], [curbGeoV, -0.125, S / 2], [curbGeoV, S + 0.125, S / 2]]) {
      const c = new THREE.Mesh(geo, curbMat);
      c.position.set(x, 0.05, z);
      c.receiveShadow = true;
      group.add(c);
    }
    entry.curbMat = curbMat;

    // blocos instanciados, divididos por material
    const buckets = { solid: [], glow: [], clear: [], water: [], lava: [] };
    entry.heights = new Map(); // "x,z" -> maior y
    const ground = new Map(); // "x,z" -> tipo do bloco em y=0
    for (const b of plot.blocks || []) if (b[1] === 0) ground.set(b[0] + ',' + b[2], b[3]);
    for (const b of plot.blocks || []) {
      const hk = b[0] + ',' + b[2];
      const kind = b[3];
      // água/lava na altura de andar (y=0, ou y=1 sem nada embaixo) não bloqueia: vira lâmina
      // no chão, senão pareceria uma parede. y=1 sobre líquido em y=0 já está desenhado.
      let bucket = GLOW_KINDS.has(kind) ? 'glow' : CLEAR_KINDS.has(kind) ? 'clear' : 'solid';
      if (LIQUID_KINDS.has(kind) && b[1] <= 1) {
        const below = b[1] === 1 ? ground.get(hk) : undefined;
        if (below === undefined) bucket = kind;
        else if (LIQUID_KINDS.has(below)) continue;
      }
      buckets[bucket].push(b);
      if (bucket !== kind && (entry.heights.get(hk) ?? -1) < b[1]) entry.heights.set(hk, b[1]); // lâmina não cobre
    }
    const mat4 = new THREE.Matrix4();
    const col = new THREE.Color();
    const mats = { solid: this.matSolid, glow: this.matGlow, clear: this.matClear, water: this.matWaterSurf, lava: this.matLavaSurf };
    const slab = new THREE.Matrix4().makeScale(1, LIQUID_H, 1);
    for (const key of Object.keys(buckets)) {
      const list = buckets[key];
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(this.blockGeo, mats[key], list.length);
      list.forEach(([x, y, z, kind], i) => {
        if (key === 'water' || key === 'lava') mat4.copy(slab).setPosition(x + 0.5, LIQUID_Y, z + 0.5);
        else mat4.makeTranslation(x + 0.5, y + 0.5, z + 0.5);
        mesh.setMatrixAt(i, mat4);
        col.set(blockColor(C, kind));
        if (key === 'lava') {
          col.multiplyScalar(1.35);
        } else if (key !== 'glow') {
          // leve variação por posição para não ficar chapado
          const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
          const v = 0.93 + (h - Math.floor(h)) * 0.1;
          col.multiplyScalar(v);
        } else {
          col.multiplyScalar(1.35);
        }
        mesh.setColorAt(i, col);
      });
      mesh.castShadow = key === 'solid' || key === 'glow';
      mesh.receiveShadow = true;
      if (key === 'clear' || key === 'water') mesh.renderOrder = 2;
      mesh.computeBoundingSphere();
      group.add(mesh);
      entry.blockMeshes.push(mesh);
    }

    // gatilhos: retângulos translúcidos pulsantes com contorno
    for (const t of plot.triggers || []) {
      const color = new THREE.Color(t.color || '#39f0c8');
      const fillMat = own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }));
      const fill = new THREE.Mesh(new THREE.PlaneGeometry(t.w, t.d), fillMat);
      fill.rotation.x = -Math.PI / 2;
      fill.position.set(t.x + t.w / 2, 0.035, t.z + t.d / 2);
      fill.renderOrder = 1;
      const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(t.w, 0.01, t.d));
      const edgeMat = own(new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false }));
      const edge = new THREE.LineSegments(edgeGeo, edgeMat);
      edge.position.set(t.x + t.w / 2, 0.05, t.z + t.d / 2);
      // pilares de luz nos cantos
      const beamMat = own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      const beamGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6);
      for (const [cx, cz] of [[t.x, t.z], [t.x + t.w, t.z], [t.x, t.z + t.d], [t.x + t.w, t.z + t.d]]) {
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.set(cx, 0.6, cz);
        group.add(beam);
      }
      group.add(fill, edge);
      entry.triggers.push({ fillMat, edgeMat, beamMat, phase: Math.random() * 6 });
    }

    // ponto de nascimento
    if (plot.ownerId && plot.spawn) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32),
        own(new THREE.MeshBasicMaterial({ color: mine ? '#39f0c8' : '#ffffff', transparent: true, opacity: 0.45, depthWrite: false })));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(plot.spawn.x + 0.5, 0.03, plot.spawn.z + 0.5);
      group.add(ring);
    }

    // placa com dono/título na frente do terreno (lado +z, voltado para a câmera)
    group.add(this._makeSign(plot, S, mine, entry));

    this.scene.add(group);
    this.plots.set(plot.id, entry);
    return entry;
  }

  _makeSign(plot, S, mine, entry) {
    const own = (m) => { entry.ownMats.push(m); return m; };
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 160);
    grd.addColorStop(0, mine ? '#0f3b35' : '#2a2f3a');
    grd.addColorStop(1, mine ? '#0a2723' : '#1b1f27');
    g.fillStyle = grd;
    g.beginPath(); g.roundRect(4, 4, 504, 152, 22); g.fill();
    g.lineWidth = 6; g.strokeStyle = mine ? '#39f0c8' : '#c9a66b'; g.stroke();
    g.textAlign = 'center';
    const title = plot.title || (plot.ownerId ? `Terreno de ${plot.ownerName || '?'}` : 'Terreno livre');
    g.fillStyle = '#ffffff';
    g.font = '800 46px system-ui, sans-serif';
    let size = 46;
    while (g.measureText(title).width > 470 && size > 20) { size -= 2; g.font = `800 ${size}px system-ui, sans-serif`; }
    g.fillText(title, 256, 72);
    g.font = '600 30px system-ui, sans-serif';
    g.fillStyle = mine ? '#9ff7e4' : '#d9c39a';
    const sub = plot.ownerId ? `${mine ? 'Seu terreno' : 'Dono: ' + (plot.ownerName || '?')}  ·  #${plot.id + 1}` : `#${plot.id + 1} · aguardando dono`;
    g.fillText(sub, 256, 122);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const sign = new THREE.Group();
    entry.ownTex.push(tex);
    const boardMat = own(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    const board = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.5), boardMat);
    board.position.set(0, 1.55, 0.04);
    board.rotation.x = -0.35;
    const back = new THREE.Mesh(new THREE.BoxGeometry(5.0, 1.7, 0.08), own(new THREE.MeshStandardMaterial({ color: '#3a2c20', roughness: 0.8 })));
    back.position.set(0, 1.55, -0.02);
    back.rotation.x = -0.35;
    back.castShadow = true;
    const postGeo = new THREE.BoxGeometry(0.14, 1.2, 0.14);
    const postMat = own(new THREE.MeshStandardMaterial({ color: '#3a2c20', roughness: 0.8 }));
    for (const px of [-2, 2]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(px, 0.6, -0.1);
      post.castShadow = true;
      sign.add(post);
    }
    sign.add(back, board);
    sign.position.set(S / 2, 0, S + 1.3);
    return sign;
  }

  setMyPlot(id) { this.myPlotId = id; }

  animate(dt, t) {
    for (const p of this.plots.values()) {
      for (const tr of p.triggers) {
        const k = 0.5 + 0.5 * Math.sin(t * 2.4 + tr.phase);
        tr.fillMat.opacity = 0.16 + 0.18 * k;
        tr.edgeMat.opacity = 0.6 + 0.4 * k;
        tr.beamMat.opacity = 0.2 + 0.3 * k;
      }
    }
    this.matGlow.color.setScalar(0.9 + 0.1 * Math.sin(t * 3));
    this.matLavaSurf.color.setScalar(0.85 + 0.15 * Math.sin(t * 2.2));
    this.matWaterSurf.emissiveIntensity = 0.3 + 0.15 * Math.sin(t * 1.7);
  }

  // Segue o alvo com suavização e mantém a sombra centrada nele.
  updateCamera(dt, target) {
    if (target) this.camTarget.lerp(target, 1 - Math.exp(-dt * 6));
    this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-dt * 8));
    const d = this.zoom;
    this.camPos.set(this.camTarget.x, this.camTarget.y + d * Math.sin(this.elev), this.camTarget.z + d * Math.cos(this.elev));
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.z += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.lookAt(this.camTarget);

    // sombra: centraliza no alvo, alinhada aos texels para não tremer
    const texel = (this.sun.shadow.camera.right * 2) / this.sun.shadow.mapSize.x;
    const cx = Math.round(this.camTarget.x / texel) * texel;
    const cz = Math.round(this.camTarget.z / texel) * texel;
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(cx + this.sunOffset.x, this.sunOffset.y, cz + this.sunOffset.z);
    const s = Math.max(30, this.zoom * 1.25);
    const cam = this.sun.shadow.camera;
    if (Math.abs(cam.right - s) > 2) {
      cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s;
      cam.updateProjectionMatrix();
    }
    this.scene.fog.near = this.zoom + 25;
    this.scene.fog.far = this.zoom * 2.6 + 90;
  }

  addZoom(delta) {
    this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget * (1 + delta), 16, 95);
  }

  // Ponto do mundo sob o cursor, na altura do tronco dos personagens.
  aimPoint(ndcX, ndcY, out) {
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    return this.raycaster.ray.intersectPlane(this.groundPlane, out);
  }

  _addCutaway(mat) {
    const U = this.cutU;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, U);
      shader.vertexShader = 'varying vec3 vCutWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 cutW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cutW = instanceMatrix * cutW;
        #endif
        vCutWorld = (modelMatrix * cutW).xyz;`);
      shader.fragmentShader = 'varying vec3 vCutWorld;\nuniform vec2 uCutCenter;\nuniform float uCutR;\nuniform float uCutY;\nuniform float uCutSlope;\n' +
        shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        // o centro do corte segue o raio jogador -> câmera: quanto mais alto, mais para +z
        if (uCutR > 0.01 && vCutWorld.y > uCutY &&
            distance(vCutWorld.xz, uCutCenter + vec2(0.0, max(0.0, vCutWorld.y - 1.0) * uCutSlope)) < uCutR) discard;`);
    };
    mat.customProgramCacheKey = () => 'cutaway';
  }

  // Maior y de bloco na coluna do mundo (wx, wz), ou undefined.
  _columnHeight(wx, wz) {
    const pid = plotAt(this.config, wx, wz);
    const entry = pid >= 0 ? this.plots.get(pid) : null;
    if (!entry?.heights?.size) return undefined;
    return entry.heights.get(Math.floor(wx - entry.origin.x) + ',' + Math.floor(wz - entry.origin.z));
  }

  // Liga o corte se houver bloco alto entre o jogador e a câmera. A câmera olha de cima a
  // this.elev graus, vinda de +z: um telhado na altura h cobre o jogador quando está cerca de
  // (h - 1) / tan(elev) tiles à frente dele (lado da câmera), não exatamente em cima.
  updateCutaway(dt, pos) {
    let covered = false;
    const slope = 1 / Math.tan(this.elev);
    if (pos && this.config) {
      const maxDz = Math.ceil((this.config.MAX_HEIGHT ?? 12) * slope) + 2;
      for (let dz = 0; dz <= maxDz && !covered; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const h = this._columnHeight(pos.x + dx, pos.z + dz);
          // h é o y do bloco mais alto; o topo dele fica em h + 1
          if (h !== undefined && h >= 2 && dz <= h * slope + 2) { covered = true; break; }
        }
      }
      this.cutU.uCutCenter.value.set(pos.x, pos.z + 0.4);
    }
    this.cutU.uCutSlope.value = slope;
    const target = covered ? 4.2 : 0;
    const u = this.cutU.uCutR;
    u.value += (target - u.value) * (1 - Math.exp(-dt * 10));
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
