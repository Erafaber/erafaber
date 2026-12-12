// Free-form parts: one unit geometry per shape (bounding box 1x1x1, origin at bottom centre)
// and one material per construction material, textured in world scale so a long wall shows
// many bricks instead of one stretched brick. Gates use a door texture mapped per face.
import * as THREE from 'three';
import { materialTexture, doorTexture, MATERIAL_TILE } from './textures.js';

// Builds a non-indexed geometry from faces; winding is fixed from the outward normal.
function facesGeometry(faces) {
  const pos = [], nor = [], uv = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const f of faces) {
    const tris = f.v.length === 4 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]];
    const out = new THREE.Vector3(...f.n).normalize();
    for (let [i, j, k] of tris) {
      a.set(...f.v[i]); b.set(...f.v[j]); c.set(...f.v[k]);
      n.subVectors(b, a).cross(c.clone().sub(a));
      if (n.dot(out) < 0) [j, k] = [k, j];
      for (const idx of [i, j, k]) { pos.push(...f.v[idx]); nor.push(out.x, out.y, out.z); uv.push(...f.uv[idx]); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// Ramp: full height at the -z edge, zero at the +z edge (rules.js SHAPES.wedge).
function wedgeGeometry() {
  const q = [[0, 0], [1, 0], [1, 1], [0, 1]];
  return facesGeometry([
    { n: [0, -1, 0], v: [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]], uv: q },
    { n: [0, 0, -1], v: [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5]], uv: q },
    { n: [0, 1, 1], v: [[-0.5, 1, -0.5], [0.5, 1, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]], uv: q },
    { n: [-1, 0, 0], v: [[-0.5, 0, -0.5], [-0.5, 1, -0.5], [-0.5, 0, 0.5]], uv: [[0, 0], [0, 1], [1, 0]] },
    { n: [1, 0, 0], v: [[0.5, 0, -0.5], [0.5, 1, -0.5], [0.5, 0, 0.5]], uv: [[1, 0], [1, 1], [0, 0]] },
  ]);
}

// Seen from above a wide, low wedge (a roof) has an almost vertical normal and shaded like a flat
// slab. Bend the slope's normals: steeper at the eave than at the ridge, so light runs across
// the slope in a gradient and the ridge and eave read clearly.
function wedgeShaded() {
  const g = wedgeGeometry();
  const pos = g.attributes.position, nor = g.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (!(nor.getY(i) > 0.1 && nor.getZ(i) > 0.1)) continue;   // slope vertices only
    const y = pos.getY(i);                                     // 1 at the ridge, 0 at the eave
    v.set(0, 1, 0.9 + (1 - y) * 2.6).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  nor.needsUpdate = true;
  return g;
}

const GEOS = {};
export function shapeGeometry(shape) {
  if (GEOS[shape]) return GEOS[shape];
  let g;
  switch (shape) {
    case 'cylinder': g = new THREE.CylinderGeometry(0.5, 0.5, 1, 28, 1).translate(0, 0.5, 0); break;
    case 'cone': g = new THREE.ConeGeometry(0.5, 1, 28, 1).translate(0, 0.5, 0); break;
    case 'sphere': g = new THREE.SphereGeometry(0.5, 24, 16).translate(0, 0.5, 0); break;
    case 'wedge': g = wedgeShaded(); break;
    case 'pyramid': g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0); break;
    default: g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  }
  if (shape === 'pyramid') { g = g.toNonIndexed(); g.computeVertexNormals(); }
  GEOS[shape] = g;
  return g;
}

// Replace the map UV with a box projection of the *scaled* local position, so the texture
// keeps its real-world size whatever the part's dimensions.
function worldScaleUV(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_MAP
        vec3 wsScale = vec3(1.0);
        #ifdef USE_INSTANCING
          wsScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        #endif
        vec3 wsP = position * wsScale;
        vec3 wsN = abs(normal / wsScale);   // normal of the scaled shape picks the projection (sloped roofs use top-down)
        vec2 wsUv = (wsN.y > wsN.x && wsN.y > wsN.z) ? wsP.xz : (wsN.x > wsN.z ? vec2(wsP.z, wsP.y) : wsP.xy);
        vMapUv = (mapTransform * vec3(wsUv, 1.0)).xy;
      #endif`);
  };
  mat.customProgramCacheKey = () => 'worldScaleUV';
}

const LOOK = {
  wood:    { roughness: 0.92 },
  plank:   { roughness: 0.8 },
  stone:   { roughness: 0.95 },
  brick:   { roughness: 0.88 },
  glass:   { roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.6, depthWrite: false, emissive: '#2a6a80', emissiveIntensity: 0.3 },
  fiber:   { roughness: 1 },
  clay:    { roughness: 0.9 },
  iron:    { roughness: 0.38, metalness: 0.78 },
  gold:    { roughness: 0.22, metalness: 1, emissive: '#7a5200', emissiveIntensity: 0.35 },
  crystal: { roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.78, emissive: '#2fd6c2', emissiveIntensity: 0.55 },
};

// Roofs: light from above alone leaves a low wedge reading as a flat plank deck. Paint the
// slope so it is obvious from the default camera: a ridge-to-eave gradient, a dark ridge cap and
// eave strip, boards (grooves) running down the slope, and darker gable ends and back face.
function roofShading(mat) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base?.(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRoofP;
        varying vec3 vRoofN;
        varying vec3 vRoofS;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRoofP = position;
        vRoofN = normal;
        vRoofS = vec3(1.0);
        #ifdef USE_INSTANCING
          vRoofS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        #endif
        #ifdef USE_MAP
          // boards/logs/tiles run down the slope instead of across it
          if (normal.y > 0.1 && normal.z > 0.1) vMapUv = (mapTransform * vec3(wsP.z, wsP.x, 1.0)).xy;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRoofP;
        varying vec3 vRoofN;
        varying vec3 vRoofS;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float k = 1.0;
          if (vRoofN.y > 0.1 && vRoofN.z > 0.1) {                 // the slope
            float h = clamp(vRoofP.y, 0.0, 1.0);                   // 1 ridge .. 0 eave
            // Darker towards the eave. Tone mapping squeezes albedo contrast a lot (a 2.3x albedo
            // ramp showed as ~20% on screen), so the ramp is wide and eased: the lower half of the
            // slope reads as turned away from the light.
            k = mix(0.3, 1.0, smoothstep(0.0, 1.0, h)) * mix(0.85, 1.0, h);
            float board = fract(vRoofP.x * vRoofS.x / 0.42);       // board seams run down the slope
            k *= mix(0.55, 1.0, smoothstep(0.0, 0.12, board) * (1.0 - smoothstep(0.88, 1.0, board)));
            float toRidge = (1.0 - h) * vRoofS.y, toEave = h * vRoofS.y;
            if (toRidge < 0.08 + 0.06 * vRoofS.y) k *= 0.42;     // ridge cap
            if (toEave < 0.05 + 0.04 * vRoofS.y) k *= 0.45;      // eave strip
          } else if (abs(vRoofN.x) > 0.5) {
            k = 0.62;                                              // gable ends
          } else if (vRoofN.z < -0.5) {
            k = 0.78;                                              // the tall back face
          }
          diffuseColor.rgb *= k;
        }`);
  };
  mat.customProgramCacheKey = () => 'worldScaleUV-roof';
}

const MATS = {};
export function partMaterial(material, gate = false, shape = 'box') {
  const roof = shape === 'wedge' && !gate;
  const key = material + (gate ? ':gate' : '') + (roof ? ':roof' : '');
  if (MATS[key]) return MATS[key];
  let m;
  if (gate) {
    const look = LOOK[material] || {};
    m = new THREE.MeshStandardMaterial({ map: doorTexture(), roughness: 0.75, metalness: Math.min(0.5, look.metalness || 0) });
  } else {
    const tex = materialTexture(material).clone();
    tex.needsUpdate = true;
    const tile = MATERIAL_TILE[material] || 2;
    tex.repeat.set(1 / tile, 1 / tile);
    m = new THREE.MeshStandardMaterial({ map: tex, ...(LOOK[material] || { roughness: 0.9 }) });
    worldScaleUV(m);
    if (roof) roofShading(m);
  }
  MATS[key] = m;
  return m;
}

export function isTranslucent(material) { return material === 'glass' || material === 'crystal'; }

// Door tint per material (the door texture is light; instance colour tints it).
export const GATE_TINT = {
  wood: '#9a6a40', plank: '#c79a62', stone: '#9ea3ab', brick: '#b8664f', glass: '#bfe6f2', fiber: '#c8b86a',
  clay: '#c08466', iron: '#7c8591', gold: '#f2c230', crystal: '#8ff4e6',
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
/** Instance matrix of a part in land-local space (land group is at the plot origin). */
export function partMatrix(part, yaw, out = _m) {
  _q.setFromAxisAngle(_up, yaw);
  _p.set(part.x, part.y, part.z);
  _s.set(Math.max(0.02, part.sx), Math.max(0.02, part.sy), Math.max(0.02, part.sz));
  return out.compose(_p, _q, _s);
}
