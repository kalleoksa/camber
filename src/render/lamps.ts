import * as THREE from 'three';

/**
 * Night's pools of light (`light.night`): a lit slope at night is bright where a lamp reaches
 * and dark between. The game's one light stays what lights everything — the rider, a rail, a
 * hut are always seen — and the snow, the trees and what stands on the land round the park take
 * it only where a lamp is near: their colour is scaled by the lamps' reach at each point, down to
 * `light.lampDark` where none reaches. By day (`night` 0) nothing changes.
 *
 * A lamp is a place on the ground, how far its light goes, and how warm it is: 0 the white of a
 * slope's floodlight, 1 the orange of a rail yard's sodium.
 */
export type Lamp = { x: number; z: number; reach: number; warm: number };

const MAX = 80;
const slots = Array.from({ length: MAX }, () => new THREE.Vector4());
const POOLS = { poolNight: { value: 0 }, poolDark: { value: 0.05 }, poolCount: { value: 0 }, poolLamps: { value: slots } };

/** The lamps that light the ground, the first `MAX` of them: list the nearest to the riding first. */
export function setLamps(lamps: readonly Lamp[]): void {
  const n = Math.min(MAX, lamps.length);
  for (let i = 0; i < n; i++) {
    const l = lamps[i];
    if (l) slots[i]?.set(l.x, l.z, l.reach, l.warm);
  }
  POOLS.poolCount.value = n;
}

/** How much of a night it is (0 day .. 1), and what the snow keeps where no lamp reaches. */
export function setNight(night: number, dark: number): void {
  POOLS.poolNight.value = Math.min(1, Math.max(0, night));
  POOLS.poolDark.value = dark;
}

/** `material`, lit at night only where a lamp reaches. Keeps whatever the material already does to its shader. */
export function pooled<T extends THREE.Material>(material: T): T {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, POOLS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPoolP;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 poolW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          poolW = instanceMatrix * poolW;
        #endif
        vPoolP = (modelMatrix * poolW).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float poolNight;
        uniform float poolDark;
        uniform int poolCount;
        uniform vec4 poolLamps[${MAX}];
        varying vec3 vPoolP;
        // The lamps' light at a point: each one full to a third of its reach, gone at its end.
        vec3 poolLight(vec3 p) {
          vec3 lit = vec3(0.0);
          for (int i = 0; i < ${MAX}; i++) {
            if (i >= poolCount) break;
            float d = distance(p.xz, poolLamps[i].xy) / max(poolLamps[i].z, 1.0);
            lit += (1.0 - smoothstep(0.33, 1.0, d)) * mix(vec3(1.0), vec3(1.0, 0.66, 0.36), poolLamps[i].w);
          }
          return mix(vec3(1.0), max(vec3(poolDark), min(lit, vec3(1.0))), poolNight);
        }`,
      )
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= poolLight(vPoolP);');
  };
  material.customProgramCacheKey = () => `${key.call(material)}|pooled`;
  return material;
}

/**
 * Lamps as seen from far off: a soft point of light at each of `at` (x, y, z, …), `size` m
 * across, always facing the eye and never hazed — the stars a lit slope's lamps make in a photo.
 * They fade with `light.night`: none by day.
 */
export function glow(at: readonly number[], color: number, size: number): THREE.Points {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  const material = new THREE.PointsMaterial({ color, size, map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false, toneMapped: false });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  // Lit only as far as it is night: by day a lamp is its pole and its head.
  points.onBeforeRender = () => {
    material.opacity = POOLS.poolNight.value;
  };
  return points;
}
