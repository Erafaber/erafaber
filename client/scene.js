// Renderer, lights, wild ground, free strategy camera and picking.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GEO, plotOrigin, mulberry } from './util.js';
import { groundTexture } from './textures.js';

const SKY = 0xa9cde8;

export class World3D {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 80, 200);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.22;

    this.camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.5, 500);
    this.camTarget = new THREE.Vector3(96, 0, 96);
    this.camGoal = this.camTarget.clone();
    this.zoom = 32;
    this.zoomTarget = 32;
    this.elev = THREE.MathUtils.degToRad(55);
    this.shake = 0;

    this._lights();
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.staticGroup = null;
    window.addEventListener('resize', () => this.resize());
  }

  _lights() {
    this.scene.add(new THREE.HemisphereLight(0xd6e8ff, 0x5a5236, 0.78));
    const sun = new THREE.DirectionalLight(0xfff0d6, 2.15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3;
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 200 });
    this.sunOffset = new THREE.Vector3(-34, 64, 26);
    this.sun = sun;
    this.scene.add(sun, sun.target);
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  /** Wild ground, world edge and scattered decoration (built once per welcome). */
  buildGround() {
    if (this.staticGroup) {
      this.scene.remove(this.staticGroup);
      this.staticGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
    }
    const g = this.staticGroup = new THREE.Group();
    this.scene.add(g);
    const W = GEO.SIZE;

    const far = new THREE.Mesh(new THREE.PlaneGeometry(W * 5, W * 5),
      new THREE.MeshStandardMaterial({ color: '#3f5b39', roughness: 1 }));
    far.rotation.x = -Math.PI / 2;
    far.position.set(W / 2, -0.3, W / 2);
    g.add(far);

    const wildTex = groundTexture('wild');
    wildTex.repeat.set(W / 10, W / 10);
    const wild = new THREE.Mesh(new THREE.PlaneGeometry(W, W), new THREE.MeshStandardMaterial({ color: '#67864a', map: wildTex, roughness: 1 }));
    wild.rotation.x = -Math.PI / 2;
    wild.position.set(W / 2, -0.03, W / 2);
    wild.receiveShadow = true;
    g.add(wild);

    // a dark earthen bank at the world edge
    const bankMat = new THREE.MeshStandardMaterial({ color: '#5b4a36', roughness: 1 });
    for (const [x, z, w, d] of [[W / 2, -0.6, W + 2.4, 1.2], [W / 2, W + 0.6, W + 2.4, 1.2], [-0.6, W / 2, 1.2, W], [W + 0.6, W / 2, 1.2, W]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, d), bankMat);
      b.position.set(x, 0.2, z);
      b.receiveShadow = b.castShadow = true;
      g.add(b);
    }

    // scattered tufts, pebbles and flowers in the wild strips
    const rnd = mulberry(1234);
    const inWild = (x, z) => {
      for (let i = 0; i < GEO.GRID * GEO.GRID; i++) {
        const o = plotOrigin(i);
        if (x > o.x - 0.6 && x < o.x + GEO.PLOT_SIZE + 0.6 && z > o.z - 0.6 && z < o.z + GEO.PLOT_SIZE + 2.8) return false;
      }
      return true;
    };
    const tuftGeo = new THREE.ConeGeometry(0.12, 0.45, 4).translate(0, 0.2, 0);
    const pebbleGeo = new THREE.DodecahedronGeometry(0.16, 0);
    const flowerGeo = new THREE.SphereGeometry(0.07, 6, 4);
    const tufts = new THREE.InstancedMesh(tuftGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }), 2600);
    const pebbles = new THREE.InstancedMesh(pebbleGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }), 700);
    const flowers = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }), 500);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const fill = (mesh, n, place) => {
      let i = 0, guard = 0;
      while (i < n && guard++ < n * 20) {
        const x = rnd() * W, z = rnd() * W;
        if (!inWild(x, z)) continue;
        place(x, z, i);
        mesh.setMatrixAt(i, m4);
        mesh.setColorAt(i, c);
        i++;
      }
      mesh.count = i;
      mesh.receiveShadow = true;
      g.add(mesh);
    };
    fill(tufts, 2600, (x, z) => {
      q.setFromEuler(e.set((rnd() - 0.5) * 0.4, rnd() * 6, (rnd() - 0.5) * 0.4));
      const k = 0.6 + rnd() * 0.9;
      m4.compose(p.set(x, -0.03, z), q, s.set(k, k, k));
      c.set(rnd() < 0.5 ? '#5f8a3e' : rnd() < 0.5 ? '#76a04a' : '#8a9a4a');
    });
    fill(pebbles, 700, (x, z) => {
      q.setFromEuler(e.set(rnd() * 3, rnd() * 3, rnd() * 3));
      const k = 0.5 + rnd() * 1.2;
      m4.compose(p.set(x, -0.08, z), q, s.set(k, k * 0.6, k));
      c.set(rnd() < 0.5 ? '#8c8a84' : '#a39e92');
    });
    pebbles.castShadow = true;
    fill(flowers, 500, (x, z) => {
      m4.compose(p.set(x, 0.05, z), q.identity(), s.set(1, 1, 1));
      c.set(['#f4e04d', '#ffffff', '#e87ad1', '#7aa8f0'][Math.floor(rnd() * 4)]);
    });
  }

  // ---------- camera ----------
  pan(dx, dz) {
    this.camGoal.x = THREE.MathUtils.clamp(this.camGoal.x + dx, -10, GEO.SIZE + 10);
    this.camGoal.z = THREE.MathUtils.clamp(this.camGoal.z + dz, -10, GEO.SIZE + 10);
  }
  lookAt(x, z, instant = false) {
    this.camGoal.set(x, 0, z);
    if (instant) this.camTarget.copy(this.camGoal);
  }
  addZoom(delta) { this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget * (1 + delta), 12, 120); }

  updateCamera(dt) {
    this.camTarget.lerp(this.camGoal, 1 - Math.exp(-dt * 10));
    this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-dt * 9));
    const d = this.zoom;
    this.camera.position.set(this.camTarget.x, d * Math.sin(this.elev), this.camTarget.z + d * Math.cos(this.elev));
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.z += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.lookAt(this.camTarget);
    this.camera.updateMatrixWorld();

    // shadow box follows the view; snapped to texels to avoid shimmering
    const sz = Math.max(26, this.zoom * 1.05);
    const cam = this.sun.shadow.camera;
    if (Math.abs(cam.right - sz) > 2) {
      cam.left = -sz; cam.right = sz; cam.top = sz; cam.bottom = -sz;
      cam.updateProjectionMatrix();
    }
    const texel = (cam.right * 2) / this.sun.shadow.mapSize.x;
    const cx = Math.round(this.camTarget.x / texel) * texel;
    const cz = Math.round((this.camTarget.z - this.zoom * 0.08) / texel) * texel;
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(cx + this.sunOffset.x, this.sunOffset.y, cz + this.sunOffset.z);
    this.scene.fog.near = this.zoom + 40;
    this.scene.fog.far = this.zoom * 2.8 + 110;
  }

  // ---------- picking ----------
  ndc(clientX, clientY) {
    return { x: (clientX / window.innerWidth) * 2 - 1, y: -(clientY / window.innerHeight) * 2 + 1 };
  }
  groundAt(clientX, clientY, out = new THREE.Vector3()) {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    return this.raycaster.ray.intersectPlane(this.groundPlane, out);
  }
  /** First hit among objects: → { object, instanceId, point } */
  raycast(clientX, clientY, objects) {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const hits = this.raycaster.intersectObjects(objects, true);
    for (const h of hits) {
      if (h.object.isSprite) continue;
      return h;
    }
    return null;
  }
  toScreen(x, y, z, v = new THREE.Vector3()) {
    v.set(x, y, z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight, front: v.z < 1 && v.z > -1 };
  }
  /** Ground quad visible on screen (for the minimap). */
  viewQuad() {
    const W = window.innerWidth, H = window.innerHeight;
    const pts = [];
    for (const [x, y] of [[0, 0], [W, 0], [W, H], [0, H]]) {
      const p = this.groundAt(x, y);
      if (p) pts.push(p);
    }
    return pts;
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
