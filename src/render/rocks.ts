import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { demField } from '../sim/dem.ts';
import { sampleField, type FieldSample } from '../sim/heightfield.ts';
import type { Params } from '../sim/params.ts';
import { rockAt } from '../sim/rock.ts';
import { groomedAt, type SlopeConfig, type Terrain } from '../sim/terrain.ts';
import { lcg } from './fabric.ts';

/**
 * Rock as blocks standing out of the ground, where the sim has rock (sim/rock.ts): the heightfield
 * alone can only paint a steep face grey. Each block is level-topped and buried into the slope on
 * its uphill side, so a face reads as steps of granite with snow on every ledge. Only where the
 * whole block stands on rock past `rock.bail` — ground that is a crash anyway — so a block never
 * covers snow the rider could reach. Render only; placement is seeded, the same every load.
 */
export type Rocks = { group: THREE.Group; key: string; dispose(): void };

const VARIANTS = 8;
const MAX = 30000; // blocks at most, whatever the sliders say

const SNOW = { from: { value: 0.5 }, to: { value: 0.7 } };

/** A slab one metre across: a chamfered box with its corners and faces knocked off true. */
function block(rnd: () => number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        const c = new THREE.Vector3(sx * 0.5, sy * 0.5, sz * 0.5).add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.12));
        // Each corner cut off by three points pulled in along the box's edges.
        for (let a = 0; a < 3; a++) {
          const p = c.clone();
          const cut = 0.06 + rnd() * 0.22;
          if (a === 0) p.x -= sx * cut;
          if (a === 1) p.y -= sy * cut;
          if (a === 2) p.z -= sz * cut;
          pts.push(p);
        }
      }
  // A few points proud of the side faces, so no side is one flat plane.
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const p = new THREE.Vector3((rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7);
    if (i < 2) p.x = side * (0.52 + rnd() * 0.06);
    else if (i < 4) p.z = side * (0.52 + rnd() * 0.06);
    else p.y = side * 0.5;
    pts.push(p);
  }
  return new ConvexGeometry(pts);
}

/** Granite with snow on whatever faces up: the world normal's height, broken up in blocks of noise. */
function material(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x66615a, roughness: 0.92, metalness: 0, flatShading: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.snowFrom = SNOW.from;
    shader.uniforms.snowTo = SNOW.to;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vUp;\nvarying vec3 vWorld;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        mat4 rockModel = modelMatrix;
        #ifdef USE_INSTANCING
          rockModel = modelMatrix * instanceMatrix;
        #endif
        vUp = normalize(mat3(rockModel) * objectNormal).y;
        vWorld = (rockModel * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vUp;\nvarying vec3 vWorld;\nuniform float snowFrom;\nuniform float snowTo;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float rockN = sin(vWorld.x * 0.9 + sin(vWorld.z * 0.7)) * sin(vWorld.z * 1.1 + vWorld.y * 0.8); // smooth, so no checkerboard
        float rockSnow = smoothstep(snowFrom, snowTo, vUp + rockN * 0.08);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), rockSnow);`,
      );
  };
  return m;
}

/** The sliders that change where blocks stand: a change to any of them rebuilds the rocks. */
export function rocksKey(p: Params): string {
  const r = p.rockBlocks;
  return `${r.on},${r.spacing},${r.density},${r.size},${r.from},${r.proud},${r.follow},${r.tower},${r.seed},${r.cap}`;
}

/** Snow on the blocks follows its sliders without a rebuild. */
export function snowRocks(p: Params): void {
  SNOW.from.value = p.rockBlocks.snowFrom;
  SNOW.to.value = p.rockBlocks.snowTo;
}

export function createRocks(cfg: SlopeConfig, terrain: Terrain, params: Params): Rocks | undefined {
  const field = terrain.field;
  const R = params.rockBlocks;
  if (!field?.real || R.on <= 0) return undefined;
  const dem = cfg.field?.dem ? demField(cfg.field.dem) : undefined;
  const untracked = cfg.field?.untracked === true;
  const around = cfg.field?.around !== undefined;
  // Rock as the sim has it, less what is groomed (as terrainMesh.ts draws it).
  const rock = (x: number, z: number): number => {
    const groomed = untracked || !dem ? 0 : around ? groomedAt(dem, x, z) : 1;
    return rockAt(field, x, z, params) * (1 - groomed);
  };
  const s: FieldSample = { h: 0, dx: 0, dz: 0 };
  const rnd = lcg(R.seed);
  const geometries = Array.from({ length: VARIANTS }, () => block(rnd));
  const placed: THREE.Matrix4[][] = geometries.map(() => []);
  const tints: THREE.Color[][] = geometries.map(() => []);
  const up = new THREE.Vector3(0, 1, 0);
  const tilt = new THREE.Vector3();
  const yaw = new THREE.Quaternion();
  const lean = new THREE.Quaternion();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  let count = 0;
  const pillows: THREE.Matrix4[] = [];
  const lift = new THREE.Vector3();
  const put = (v: number, x: number, y: number, z: number, w: number, hgt: number, d: number, turn: number, tip: THREE.Quaternion): void => {
    yaw.setFromAxisAngle(up, turn);
    q.copy(tip).multiply(yaw);
    pos.set(x, y, z);
    scl.set(w, hgt, d);
    placed[v]?.push(new THREE.Matrix4().compose(pos, q, scl));
    // A pillow of snow on its top, rounded over the edges: what a ledge holds.
    if (R.cap > 0 && rnd() < 0.85) {
      const t = Math.min(R.cap * (0.6 + rnd() * 0.6), hgt * 0.5);
      lift.set(0, hgt / 2 + t * 0.2, 0).applyQuaternion(q);
      pillows.push(new THREE.Matrix4().compose(lift.add(pos), q, scl.set(w * (1.06 + rnd() * 0.12), t, d * (1.06 + rnd() * 0.12))));
    }
    const g = 0.82 + rnd() * 0.3;
    tints[v]?.push(new THREE.Color(g * (1 + (rnd() - 0.5) * 0.08), g, g * (1 + (rnd() - 0.5) * 0.1)));
    count++;
  };

  const step = Math.max(1, R.spacing);
  const x0 = field.x0 + field.cell * 2;
  const x1 = field.x0 + field.cell * (field.cols - 3);
  const z0 = field.z0 - field.cell * 2;
  const z1 = field.z0 - field.cell * (field.rows - 3);
  for (let z = z0; z > z1 && count < MAX; z -= step) {
    for (let x = x0; x < x1 && count < MAX; x += step) {
      const px = x + (rnd() - 0.5) * step;
      const pz = z + (rnd() - 0.5) * step;
      const chance = rnd();
      const r = rock(px, pz);
      if (r < R.from || chance > R.density * r) continue;
      // Mostly small blocks, a few big ones.
      let size = R.size * (0.45 + rnd() * rnd() * 1.8);
      const half = size / 2;
      // The whole footprint on rock you'd crash on, or a smaller block, or none.
      const clear = (h: number): boolean => rock(px + h, pz) >= params.rock.bail && rock(px - h, pz) >= params.rock.bail && rock(px, pz + h) >= params.rock.bail && rock(px, pz - h) >= params.rock.bail;
      if (!clear(half)) {
        size *= 0.5;
        if (!clear(size / 2)) continue;
      }
      sampleField(field, px, pz, s);
      const h = s.h;
      const grad = Math.sqrt(s.dx * s.dx + s.dz * s.dz);
      // Fall line: the blocks' depth runs down it, their width along the contour.
      const turn = Math.atan2(-s.dx, -s.dz) + (rnd() - 0.5) * 0.5;
      // Long along the contour, short down the fall line: a band of ledges, not a field of posts.
      const w = size * (1.2 + rnd() * 1.4);
      const d = size * (0.6 + rnd() * 0.4);
      const drop = (d / 2) * grad; // how far the ground falls from the block's middle to its downhill edge
      // Level-ish top, leaning `follow` of the way to the slope.
      tilt.set(-s.dx, 1, -s.dz).normalize();
      lean.setFromUnitVectors(up, tilt.lerp(up, 1 - R.follow).normalize());
      // Higher than its surroundings: a tower out of the ridge.
      const ring = (sampleField(field, px + 12, pz, s).h + sampleField(field, px - 12, pz, s).h + sampleField(field, px, pz + 12, s).h + sampleField(field, px, pz - 12, s).h) / 4;
      const towering = R.tower > 0 && h - ring > R.tower && rnd() < 0.6;
      const top = h + drop * R.proud + (towering ? size * (1 + rnd() * 1.5) : rnd() * 0.3 * size);
      // Down past the ground at its downhill edge, so it never floats.
      const bottom = h - drop - 0.6;
      const hgt = Math.max(size * 0.4, top - bottom);
      const v = Math.floor(rnd() * VARIANTS);
      put(v, px, top - hgt / 2, pz, w * (towering ? 0.7 : 1), hgt, d * (towering ? 0.7 : 1), turn, lean);
      if (towering) {
        // A smaller block on top, off centre: the stacked look of a gendarme.
        const cap = size * (0.5 + rnd() * 0.4);
        put((v + 3) % VARIANTS, px + (rnd() - 0.5) * size * 0.3, top + cap * 0.35, pz + (rnd() - 0.5) * size * 0.3, cap, cap * 0.9, cap, turn + rnd(), lean);
      }
    }
  }

  const group = new THREE.Group();
  const mat = material();
  geometries.forEach((g, v) => {
    const list = placed[v] ?? [];
    if (list.length === 0) return;
    const mesh = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach((m, k) => {
      mesh.setMatrixAt(k, m);
      const t = tints[v]?.[k];
      if (t) mesh.setColorAt(k, t);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  // Smooth white, a flattened ball: its lower half is inside the block, the rest bulges over.
  const pillowGeometry = new THREE.SphereGeometry(0.5, 12, 6);
  const pillowMaterial = new THREE.MeshStandardMaterial({ color: 0xf0f3f8, roughness: 1, metalness: 0 });
  if (pillows.length > 0) {
    const mesh = new THREE.InstancedMesh(pillowGeometry, pillowMaterial, pillows.length);
    pillows.forEach((m, k) => mesh.setMatrixAt(k, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  group.userData.count = count;
  return {
    group,
    key: rocksKey(params),
    dispose() {
      group.removeFromParent();
      for (const g of geometries) g.dispose();
      mat.dispose();
      pillowGeometry.dispose();
      pillowMaterial.dispose();
      group.children.forEach((c) => (c as THREE.InstancedMesh).dispose());
    },
  };
}
