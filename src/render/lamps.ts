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
export type Lamp = { x: number; z: number; reach: number; warm: number; y?: number }; // `y`: the lit head's height, where it is known — such a lamp can cast shadows

const MAX = 80;
const slots = Array.from({ length: MAX }, () => new THREE.Vector4());
// The lamps nearest the riding cast shadows (createLampShadows): the first `CAST` slots each have
// a depth map seen from the lamp's head, straight down. `poolCast[i]`: the head, and in w how far
// its shadows have faded in (0 none).
const CAST = 6;
const CAST_PX = 1024;
const CAST_FAR = 90; // m a lamp's map sees
const CAST_FOV = 156; // degrees: ~40 m out from a 9 m pole
const castAt = Array.from({ length: CAST }, () => new THREE.Vector4());
const castMatrix = Array.from({ length: CAST }, () => new THREE.Matrix4());
const castMaps: Record<string, { value: THREE.Texture | null }> = {};
for (let i = 0; i < CAST; i++) castMaps[`poolCastMap${i}`] = { value: null };
const POOLS = { poolNight: { value: 0 }, poolDark: { value: 0.05 }, poolCount: { value: 0 }, poolLamps: { value: slots }, poolCast: { value: castAt }, poolCastMatrix: { value: castMatrix }, ...castMaps };
let all: readonly Lamp[] = [];
let listed = 0; // bumped when the lamps change

/** The lamps that light the ground, the first `MAX` of them: list the nearest to the riding first. */
export function setLamps(lamps: readonly Lamp[]): void {
  all = lamps.slice(0, MAX);
  listed++;
  write(all, all.length);
}

function write(lamps: readonly Lamp[], n: number): void {
  for (let i = 0; i < n; i++) {
    const l = lamps[i];
    if (l) slots[i]?.set(l.x, l.z, l.reach, l.warm);
  }
  POOLS.poolCount.value = n;
}

const weight = (l: Lamp, x: number, z: number): number => {
  const d = Math.hypot(l.x - x, l.z - z) / Math.max(l.reach, 1);
  const t = Math.min(1, Math.max(0, (d - 0.33) / 0.67));
  return 1 - t * t * (3 - 2 * t); // the shader's falloff
};

const toLamp = new THREE.Vector3();
/**
 * Where the light comes from at `at` at night: toward the lamps that reach it, by how much each
 * does; `fallback` (unit) where none does or by day. For the rider's own shadow.
 */
export function lampDirection(out: THREE.Vector3, at: THREE.Vector3, fallback: THREE.Vector3): THREE.Vector3 {
  out.copy(fallback).multiplyScalar(0.05);
  if (POOLS.poolNight.value < 0.5) return out.copy(fallback);
  for (const l of all) {
    if (l.y === undefined) continue;
    const w = weight(l, at.x, at.z);
    if (w > 0) out.addScaledVector(toLamp.set(l.x - at.x, l.y - at.y, l.z - at.z).normalize(), w);
  }
  return out.normalize();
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
        '#include <packing>', // after it: the lamps' shadow maps are packed depth
        `#include <packing>
        uniform float poolNight;
        uniform float poolDark;
        uniform int poolCount;
        uniform vec4 poolLamps[${MAX}];
        uniform vec4 poolCast[${CAST}];
        uniform mat4 poolCastMatrix[${CAST}];
        ${Array.from({ length: CAST }, (_, i) => `uniform sampler2D poolCastMap${i};`).join('\n')}
        varying vec3 vPoolP;
        float poolCastDepth(int i, vec2 uv) {
          ${Array.from({ length: CAST }, (_, i) => `if (i == ${i}) return unpackRGBAToDepth(texture2D(poolCastMap${i}, uv));`).join('\n')}
          return 1.0;
        }
        // 1 where lamp i reaches p, 0 where something stands between: its map holds the distance
        // from its head to the first thing it lights, in each direction.
        float poolCastLit(int i, vec3 p) {
          vec4 c = poolCastMatrix[i] * vec4(p, 1.0);
          if (c.w <= 0.0) return 1.0;
          vec2 uv = c.xy / c.w * 0.5 + 0.5;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 1.0;
          float d = distance(p, poolCast[i].xyz);
          // The lamp grazes the far snow, where a texel of the map spans more depth.
          float edge = (d - 0.15 - 0.012 * d) / ${CAST_FAR.toFixed(1)};
          float lit = 0.0;
          for (int a = -1; a <= 1; a++) {
            for (int b = -1; b <= 1; b++) lit += step(edge, poolCastDepth(i, uv + vec2(float(a), float(b)) * ${(1 / CAST_PX).toFixed(6)}));
          }
          return mix(1.0, lit / 9.0, poolCast[i].w);
        }
        // The lamps' light at a point: each one full to a third of its reach, gone at its end.
        vec3 poolLight(vec3 p) {
          vec3 lit = vec3(0.0);
          for (int i = 0; i < ${MAX}; i++) {
            if (i >= poolCount) break;
            float d = distance(p.xz, poolLamps[i].xy) / max(poolLamps[i].z, 1.0);
            float w = 1.0 - smoothstep(0.33, 1.0, d);
            if (w <= 0.0) continue;
            if (i < ${CAST} && poolCast[i].w > 0.0) w *= poolCastLit(i, p);
            lit += w * mix(vec3(1.0), vec3(1.0, 0.66, 0.36), poolLamps[i].w);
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

export type LampShadows = {
  /**
   * Sort the lamps nearest `focus` first, at most `count` of them lit, and with `cast` give the
   * nearest their shadows: `scene` drawn once from each lamp's head, a map a frame at most.
   */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, focus: THREE.Vector3, cast: boolean, count: number): void;
  /** The ground or what stands on it changed: every map is drawn again. */
  reset(): void;
};

/**
 * Shadows from the lamps themselves. Nothing a lamp lights moves (the rider has a shadow map of
 * their own, render/riderShadow.ts), so a lamp's map is drawn once, when it comes near, and kept.
 */
export function createLampShadows(): LampShadows {
  const targets = Array.from({ length: CAST }, () => new THREE.WebGLRenderTarget(CAST_PX, CAST_PX, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  const owner: (Lamp | undefined)[] = targets.map(() => undefined);
  const matrix = targets.map(() => new THREE.Matrix4());
  const born = targets.map(() => 0);
  const camera = new THREE.PerspectiveCamera(CAST_FOV, 1, 3, CAST_FAR); // from 3 m: past the lamp's own pole, which stands right under it
  camera.up.set(0, 0, -1);
  const depth = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { lampAt: { value: new THREE.Vector3() } },
    vertexShader: `
      #include <common>
      varying vec3 vLampP;
      void main() {
        #include <begin_vertex>
        #include <project_vertex>
        vec4 w = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        vLampP = (modelMatrix * w).xyz;
      }`,
    fragmentShader: `
      #include <packing>
      uniform vec3 lampAt;
      varying vec3 vLampP;
      void main() {
        gl_FragColor = packDepthToRGBA(min(distance(vLampP, lampAt) / ${CAST_FAR.toFixed(1)}, 0.9999));
      }`,
  });
  const hidden: THREE.Object3D[] = [];
  const clear = new THREE.Color();
  const sortedAt = new THREE.Vector3(Infinity, 0, 0);
  let sorted: Lamp[] = [];
  let seen = -1;
  let shown = -1;

  const draw = (renderer: THREE.WebGLRenderer, scene: THREE.Scene, lamp: Lamp, slot: number): void => {
    const target = targets[slot];
    if (!target) return;
    camera.position.set(lamp.x, lamp.y ?? 0, lamp.z);
    camera.lookAt(lamp.x, (lamp.y ?? 0) - 1, lamp.z);
    camera.updateMatrixWorld();
    matrix[slot]?.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    (depth.uniforms.lampAt?.value as THREE.Vector3).copy(camera.position);
    // Only what casts a shadow: not the rider, the spray, the lines or the lamps' own glow.
    scene.traverse((o) => {
      const drawn = (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine;
      if (drawn && o.visible && !o.castShadow) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const background = scene.background;
    const auto = renderer.shadowMap.autoUpdate;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    scene.background = null;
    scene.overrideMaterial = depth;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(0xffffff, 1);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
    renderer.shadowMap.autoUpdate = auto;
    scene.overrideMaterial = null;
    scene.background = background;
    for (const o of hidden) o.visible = true;
    hidden.length = 0;
    owner[slot] = lamp;
    born[slot] = performance.now();
  };

  return {
    update(renderer, scene, focus, cast, count) {
      if (seen !== listed || shown !== count || sortedAt.distanceToSquared(focus) > 16) {
        seen = listed;
        shown = count;
        sortedAt.copy(focus);
        sorted = all.slice().sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z));
        write(sorted, Math.min(sorted.length, count));
      }
      const night = POOLS.poolNight.value >= 0.5;
      let drew = false;
      for (let i = 0; i < CAST; i++) {
        const lamp = sorted[i];
        const at = castAt[i];
        const map = castMaps[`poolCastMap${i}`];
        if (!at || !map) continue;
        at.w = 0;
        if (!cast || !night || !lamp || lamp.y === undefined || i >= count) continue;
        let slot = owner.indexOf(lamp);
        if (slot < 0 && !drew) {
          // A map whose lamp is no longer among the nearest.
          slot = owner.findIndex((o) => !o || !sorted.slice(0, CAST).includes(o));
          if (slot >= 0) {
            draw(renderer, scene, lamp, slot);
            drew = true;
          }
        }
        if (slot < 0) continue;
        map.value = targets[slot]?.texture ?? null;
        const m = matrix[slot];
        if (m) castMatrix[i]?.copy(m);
        at.set(lamp.x, lamp.y, lamp.z, Math.min(1, (performance.now() - (born[slot] ?? 0)) / 600)); // faded in, not popped
      }
    },
    reset() {
      owner.fill(undefined);
    },
  };
}
