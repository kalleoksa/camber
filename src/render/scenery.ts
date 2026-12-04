import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Params } from '../sim/params.ts';
import { createContact, type Terrain } from '../sim/terrain.ts';
import type { Light } from './light.ts';

/**
 * What stands round a park on real ground (parks/scenery/, scripts/import-scenery.ts): the
 * mountains out to the horizon and the trees near the park. Render only.
 *
 * The mountains are drawn in a pass of its own before the park, with a camera that reaches tens of
 * kilometres; then the depth is cleared and the park is drawn over it as before. The park's own
 * camera keeps its short range and its depth precision, and the ridden ground always draws over the
 * mountains, which it is in front of anyway: the camera is over it. The trees go in the park's own
 * scene (`near`), as they stand on the ridden ground.
 */
export type BackdropGrid = { cols: number; rows: number; x0: number; z0: number; cell: number; base: number; step: number; none: number; heights: string; forest: string };
export type SceneryFile = {
  name: string;
  source: string;
  backdrop: BackdropGrid[]; // coarse first, then finer ones over the middle of it
  trees: { count: number; xz: string; xzStep: number; height: string; heightStep: number };
};

export type Scenery = {
  /** What stands where it is ridden among (the trees): for the park's own scene, drawn with it. */
  near: THREE.Object3D;
  /** The far pass from `camera`; the caller then clears depth and draws the park. */
  drawFar(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, params: Params): void;
  dispose(): void;
};

const SNOW = new THREE.Color(0xf3f6fb);
const ROCK = new THREE.Color(0x7f8798);
const FOREST = new THREE.Color(0x22332b);
const ROCK_FROM = 35; // ° of slope where snow starts giving way to rock
const ROCK_TO = 48; // ° where it is all rock
const SINK = 0.6; // m a tree stands into the ground, so a coarse mesh's error doesn't leave it floating

type Grid = { g: BackdropGrid; h: Float32Array }; // h: NaN where there is no data

function decode(g: BackdropGrid): Grid {
  const bytes = Uint8Array.from(atob(g.heights), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const h = new Float32Array(g.cols * g.rows);
  for (let i = 0; i < h.length; i++) {
    const v = view.getUint16(2 * i, true);
    h[i] = v === g.none ? NaN : g.base + v * g.step;
  }
  return { g, h };
}

function heightOn(grid: Grid, x: number, z: number): number {
  const { g, h } = grid;
  const u = (x - g.x0) / g.cell;
  const v = (g.z0 - z) / g.cell;
  const i = Math.floor(u);
  const j = Math.floor(v);
  if (i < 0 || j < 0 || i + 1 >= g.cols || j + 1 >= g.rows) return NaN;
  const fu = u - i;
  const fv = v - j;
  const at = (a: number, b: number): number => h[(j + b) * g.cols + i + a] ?? NaN;
  return at(0, 0) * (1 - fu) * (1 - fv) + at(1, 0) * fu * (1 - fv) + at(0, 1) * (1 - fu) * fv + at(1, 1) * fu * fv;
}

/**
 * One grid as a mesh, coloured by what's on the ground: snow, rock where it is too steep to hold
 * snow, forest as the data has it. `hole`: a square (half-side, m) round the origin left out,
 * where a finer grid is drawn.
 */
function gridMesh(grid: Grid, hole: number, material: THREE.Material): THREE.Mesh {
  const { g, h } = grid;
  const forest = Uint8Array.from(atob(g.forest), (c) => c.charCodeAt(0));
  const pos = new Float32Array(g.cols * g.rows * 3);
  const col = new Float32Array(g.cols * g.rows * 3);
  const c = new THREE.Color();
  for (let j = 0; j < g.rows; j++) {
    for (let i = 0; i < g.cols; i++) {
      const k = j * g.cols + i;
      const y = h[k] ?? NaN;
      pos[3 * k] = g.x0 + i * g.cell;
      pos[3 * k + 1] = Number.isFinite(y) ? y : 0;
      pos[3 * k + 2] = g.z0 - j * g.cell;
      // Slope from the neighbours.
      const hx = (h[j * g.cols + Math.min(g.cols - 1, i + 1)] ?? y) - (h[j * g.cols + Math.max(0, i - 1)] ?? y);
      const hz = (h[Math.min(g.rows - 1, j + 1) * g.cols + i] ?? y) - (h[Math.max(0, j - 1) * g.cols + i] ?? y);
      const slope = Number.isFinite(hx + hz) ? (Math.atan(Math.hypot(hx, hz) / (2 * g.cell)) * 180) / Math.PI : 0;
      const t = THREE.MathUtils.smoothstep(slope, ROCK_FROM, ROCK_TO);
      c.copy(SNOW).lerp(ROCK, t);
      c.lerp(FOREST, Math.min(1, ((forest[k] ?? 0) / 255) * 1.4) * (1 - t * 0.5));
      c.toArray(col, 3 * k);
    }
  }
  const index: number[] = [];
  const inHole = (i: number, j: number): boolean => Math.abs(g.x0 + i * g.cell) < hole && Math.abs(g.z0 - j * g.cell) < hole;
  for (let j = 0; j + 1 < g.rows; j++) {
    for (let i = 0; i + 1 < g.cols; i++) {
      const a = j * g.cols + i;
      const b = a + 1;
      const d = a + g.cols;
      const e = d + 1;
      if (![a, b, d, e].every((k) => Number.isFinite(h[k] ?? NaN))) continue;
      if (hole > 0 && inHole(i, j) && inHole(i + 1, j + 1)) continue;
      index.push(a, b, d, b, e, d); // counter-clockwise from above
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** A spruce one metre tall: three tiers, narrow, the way they grow up here. */
function spruce(): THREE.BufferGeometry {
  const tiers = [
    [0.4, 0.55, 0.3],
    [0.3, 0.45, 0.58],
    [0.18, 0.36, 0.82],
  ].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 7).translate(0, y ?? 0, 0));
  const trunk = new THREE.CylinderGeometry(0.035, 0.05, 0.2, 5).translate(0, 0.1, 0);
  const merged = mergeGeometries([...tiers, trunk].map((g) => g.toNonIndexed()));
  if (!merged) throw new Error('tree geometry did not merge');
  return merged;
}

export function createScenery(file: SceneryFile, terrain: Terrain, light: Light): Scenery {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 1, 20000);
  const fog = new THREE.Fog(light.fog.color, 600, 26000);
  scene.fog = fog;
  // The sky moves here, behind the mountains.
  scene.add(light.sky);
  const sun = new THREE.DirectionalLight();
  const fill = new THREE.HemisphereLight();
  scene.add(sun, sun.target, fill);

  const grids = file.backdrop.map(decode);
  const ground = new THREE.MeshLambertMaterial({ vertexColors: true });
  grids.forEach((grid, i) => {
    const finer = grids[i + 1];
    const hole = finer ? finer.g.cols * 0.5 * finer.g.cell - grid.g.cell : 0;
    scene.add(gridMesh(grid, hole, ground));
  });

  // Trees, each on the ground under it: the ridden ground (the sim's) where that reaches, the finest
  // grid else. They are drawn with the park, not in the far pass: the rider is among them.
  const t = file.trees;
  const xz = new DataView(Uint8Array.from(atob(t.xz), (c) => c.charCodeAt(0)).buffer);
  const th = Uint8Array.from(atob(t.height), (c) => c.charCodeAt(0));
  const trees = new THREE.InstancedMesh(spruce(), new THREE.MeshLambertMaterial({ color: 0xffffff }), t.count);
  const contact = createContact();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const tint = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const ridden = terrain.field?.beyond ?? terrain.field;
  const onField = (x: number, z: number): boolean =>
    !!ridden && x > ridden.x0 + ridden.cell && x < ridden.x0 + (ridden.cols - 2) * ridden.cell && z < ridden.z0 - ridden.cell && z > ridden.z0 - (ridden.rows - 2) * ridden.cell;
  let n = 0;
  for (let k = 0; k < t.count; k++) {
    const x = xz.getInt16(4 * k, true) * t.xzStep;
    const z = xz.getInt16(4 * k + 2, true) * t.xzStep;
    const h = (th[k] ?? 0) * t.heightStep;
    let y = onField(x, z) ? terrain.sample(x, z, contact).height : NaN;
    for (let g = grids.length - 1; g >= 0 && !Number.isFinite(y); g--) {
      const grid = grids[g];
      if (grid) y = heightOn(grid, x, z);
    }
    if (!Number.isFinite(y)) continue;
    // A fixed spread per tree (not random: the same trees every load).
    const r = Math.sin(k * 12.9898) * 43758.5453;
    const f = r - Math.floor(r);
    q.setFromAxisAngle(up, f * Math.PI * 2);
    s.set(h * (0.85 + 0.3 * f), h, h * (0.85 + 0.3 * f));
    p.set(x, y - SINK, z);
    trees.setMatrixAt(n, m.compose(p, q, s));
    trees.setColorAt(n, tint.setRGB(0.13 + 0.05 * f, 0.22 + 0.06 * f, 0.17 + 0.03 * f));
    n++;
  }
  trees.count = n;
  trees.instanceMatrix.needsUpdate = true;
  if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
  trees.frustumCulled = false;
  trees.castShadow = true;
  trees.receiveShadow = true;

  return {
    near: trees,
    drawFar(renderer, from, params) {
      camera.position.copy(from.position);
      camera.quaternion.copy(from.quaternion);
      if (camera.fov !== from.fov || camera.aspect !== from.aspect) {
        camera.fov = from.fov;
        camera.aspect = from.aspect;
        camera.updateProjectionMatrix();
      }
      fog.near = params.light.hazeNear;
      fog.far = params.light.hazeFar;
      sun.color.copy(light.sun.color);
      sun.intensity = light.sun.intensity;
      sun.position.copy(light.sun.position).sub(light.sun.target.position);
      fill.color.copy(light.fill.color);
      fill.groundColor.copy(light.fill.groundColor);
      fill.intensity = light.fill.intensity;
      light.sky.position.copy(from.position);
      light.sky.scale.setScalar(camera.far * 0.95);
      renderer.render(scene, camera);
    },
    dispose() {
      trees.removeFromParent();
      trees.geometry.dispose();
      (trees.material as THREE.Material).dispose();
      trees.dispose();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh && o !== light.sky) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    },
  };
}
